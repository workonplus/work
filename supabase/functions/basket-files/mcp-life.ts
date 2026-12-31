// AI 연결로 식사·식물·입은 옷 사진 기록 올리기(설계 docs/design/mcp-claude-write.md 16·19절, 요청 #5407·#5408).
// mcp-attach.ts가 ① 위임 열쇠만 ② Auth userinfo 확인까지 끝낸 뒤에만 부른다(이 파일은 스스로 요청을 받지 않는다). 업무 자료 올리기(mcp-library.ts)와 같은 순서:
//   (가) 입력 확인: 비었거나 틀린 칸이 있으면 저장하지 않고 무엇이 모자란지 모두 답한다(need). 날짜·끼니·음식을 짐작해 채우지 않는다.
//   ③ 같은 열쇠로 DB 쓰기 입구 app_mcp_write — 문지기·대상(식사 습관·식물)·두 번 올림·상한 + 기록 1행. 하나로 정해지지 않으면 후보만. 거절이면 서버 키·Drive 요청 0건.
//   ④ 서버 키로 owner 확인 → 그 작업공간 Drive 연결 → 앱과 같은 폴더(식사 = 일기 사진 자리, 식물·입은 옷 = '노트 첨부')에 올리기.
//   사진은 두 길: photos(base64 글자) 또는 photo_ids(PC 봇이 mcp-photo.ts로 먼저 보낸 파일의 번호, 17절). 번호 길은 ③ 앞에서 같은 열쇠로 사진 상태·지문을 묻고,
//     ③을 지난 기록 행으로만 서버 키로 사진을 받아 온다. 그 뒤는 똑같다(같은 폴더·이름·모양, 저장은 app_mcp_life_commit_uploads가 같은 저장 함수를 부름).
//   ⑤ 서버 키로 app_mcp_life_commit(같은 기록 행으로만 사진 붙이기 + 기록 한 줄). 확실히 거절되면 올린 사진을 지운다.
// 사진 크기 규칙은 앱과 같다(app/diary-data.js shrinkPhoto: 긴 변 1280px JPEG). 이 함수는 그림을 다시 그리지 못하므로 큰 사진은 줄여 달라고 답한다.
import { UploadError } from "../_shared/drive-upload.ts";
import { readJpegMeta } from "../_shared/jpeg-exif.ts";
import { FOOD_NAME_MAX, foodName, MEAL_ITEMS_MAX, ONE } from "../_shared/tg-bot/life-app-copies.mjs";
import { attachmentFolder } from "./attach-common.ts";
import type { LibraryContext } from "./mcp-library.ts";

export const LIFE_TOOLS = new Set(["web2_meal_add", "web2_plant_record_add", "web2_outfit_add"]);
export const PHOTO_EDGE = 1280;
export const PHOTOS_MAX = 4;
const MEMO_MAX = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DB_CODES = ["RATE_LIMITED", "DISCONNECTED", "WRITE_OFF", "NOT_FOUND", "CHANGED", "LOCKED", "TOO_LARGE", "TOO_MANY", "BAD_INPUT", "NOT_ALLOWED"];
const SLOTS: Record<string, string> = { breakfast: "아침", lunch: "점심", dinner: "저녁", snack: "간식" };
const MACROS = [["kcal", 5000], ["carb_g", 1000], ["protein_g", 1000], ["fat_g", 1000]] as const;
const KEYS: Record<string, string[]> = {
  web2_meal_add: ["day", "slot", "items", "photos", "photo_ids", "estimated", "habit", "add_to_full_day"],
  web2_plant_record_add: ["plant", "photos", "photo_ids", "memo", "day"],
  web2_outfit_add: ["photos", "photo_ids", "day"],
};

const LOWER_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PHOTO_GONE = { field: "photo_ids", why: "이미 다른 기록에 썼거나 시간이 지난 사진입니다. photo_upload부터 다시 하세요(사용자에게 물을 일 아님)." };

type Need = { field: string; why: string };
type Photo = { bytes: Uint8Array<ArrayBuffer> | null; size: number; sum: string; taken: string | null };
const seoulDay = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const realDay = (v: unknown, today: string): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v < "2000-01-01" || v > today) return false;
  const ms = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === v;
};
const sha256 = async (data: Uint8Array<ArrayBuffer>) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (b) => b.toString(16).padStart(2, "0")).join("");

// JPEG 머리 구간(SOF)의 그림 크기. JPEG가 아니거나 읽지 못하면 null.
export function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 3 < b.length;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (m === 0xd9 || m === 0xda) return null; // 크기를 보기 전에 그림이 시작되거나 끝남
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const height = (b[i + 5] << 8) | b[i + 6], width = (b[i + 7] << 8) | b[i + 8];
      return len >= 8 && width > 0 && height > 0 ? { width, height } : null;
    }
    i += 2 + len;
  }
  return null;
}

// 사진에 적힌 찍은 때. 화면 올리기(handler.ts takenTimes)와 같은 범위만 믿는다.
export function takenOf(bytes: Uint8Array, now: number): string | null {
  const meta = readJpegMeta(bytes), ms = meta.ok && meta.meta.taken ? Date.parse(meta.meta.taken) : NaN;
  return ms >= Date.UTC(1990, 0, 1) && ms <= now ? new Date(ms).toISOString() : null;
}

async function readPhotos(ctx: LibraryContext, value: unknown, need: Need[], now: number): Promise<Photo[] | "TOO_LARGE"> {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > PHOTOS_MAX) {
    need.push({ field: "photos", why: `사진은 base64 글자 목록으로 ${PHOTOS_MAX}장까지입니다. 더 많으면 나눠서 부르세요.` });
    return [];
  }
  const out: Photo[] = [];
  let total = 0;
  for (const [i, text] of value.entries()) {
    const bytes = typeof text === "string" ? ctx.decodeBase64(text) : null;
    const size = bytes && jpegSize(bytes);
    if (!bytes || !size) {
      need.push({ field: "photos", why: `사진 ${i + 1}: JPEG 사진을 base64로(줄바꿈·머리말 없이) 넣으세요.` });
      continue;
    }
    if (Math.max(size.width, size.height) > PHOTO_EDGE) {
      need.push({ field: "photos", why: `사진 ${i + 1}: ${size.width}×${size.height}px입니다. 긴 변 ${PHOTO_EDGE}px 이하 JPEG로 줄여서 다시 보내세요(사용자에게 물을 일 아님).` });
      continue;
    }
    total += bytes.length;
    if (total > ctx.limits.direct) return "TOO_LARGE";
    out.push({ bytes, size: bytes.length, sum: await sha256(bytes), taken: takenOf(bytes, now) });
  }
  if (new Set(out.map((p) => p.sum)).size !== out.length) need.push({ field: "photos", why: "같은 사진이 두 번 들어 있습니다." });
  return out;
}

// 음식 줄 → 앱이 저장하는 모양(repeat-meal-model.mjs cleanItems와 같은 반올림, 양은 이름에). 틀린 줄을 버리지 않고 무엇이 틀렸는지 답한다.
function readItems(value: unknown, need: Need[]) {
  if (!Array.isArray(value) || !value.length || value.length > MEAL_ITEMS_MAX) {
    need.push({ field: "items", why: `무슨 음식인지 없습니다(1~${MEAL_ITEMS_MAX}가지).` });
    return [];
  }
  return value.map((it, i) => {
    const row = it && typeof it === "object" && !Array.isArray(it) ? it as Record<string, unknown> : {};
    const name = typeof row.name === "string" ? row.name.replace(/\s+/g, " ").trim() : "";
    const out: Record<string, unknown> = { name: foodName(name), amount: ONE };
    if (!name || out.name !== name) need.push({ field: `items[${i}].name`, why: `음식 이름이 비었거나 ${FOOD_NAME_MAX}자를 넘습니다.` });
    for (const [key, max] of MACROS) {
      const v = row[key];
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) need.push({ field: `items[${i}].${key}`, why: `0~${max} 사이 숫자를 어림해 넣으세요.` });
      else out[key] = key === "kcal" ? Math.round(v) : Math.round(v * 10) / 10;
    }
    const extra = Object.keys(row).filter((k) => k !== "name" && !MACROS.some(([m]) => m === k));
    if (extra.length) need.push({ field: `items[${i}]`, why: "name·kcal·carb_g·protein_g·fat_g 말고 다른 칸은 없습니다(양은 이름에)." });
    return out;
  });
}

// 음식 이름 → 견줄 낱말: 띄어쓰기·대소문자를 빼고, 끝의 양('2그릇'·'한 줄'·'200g')도 뺀다(양만 고쳐 다시 적은 것이 가장 흔한 두 번 쌓임).
const foodKey = (name: unknown) => {
  const all = String(name ?? "").toLowerCase().replace(/\s+/g, "");
  return all.replace(/\(?(?:\d[\d.,]*|½|반|한|두|세|네)(?:인분|그릇|공기|접시|대접|병|캔|잔|컵|조각|개|알|장|줄|마리|봉지|봉|모|쪽|팩|스푼|kg|g|ml|l)(?:반)?\)?$/, "") || all;
};
/** 같은 날·끼니에 있던 기록 가운데 거의 같은 것: 음식 이름(양 빼고)이 많은 쪽의 절반 이상 겹침. */
// deno-lint-ignore no-explicit-any
export function nearSame(rows: any, items: { name?: unknown }[]) {
  const mine = new Set(items.map((it) => foodKey(it.name)));
  // deno-lint-ignore no-explicit-any
  return (Array.isArray(rows) ? rows : []).filter((row: any) => {
    const theirs = new Set((Array.isArray(row?.items) ? row.items : []).map(foodKey));
    const both = [...mine].filter((key) => theirs.has(key)).length;
    return UUID.test(String(row?.id || "")) && both > 0 && both * 2 >= Math.max(mine.size, theirs.size);
    // deno-lint-ignore no-explicit-any
  }).slice(0, 5).map((row: any) => ({ id: row.id, version: row.version, items: row.items, kcal: row.kcal }));
}

// deno-lint-ignore no-explicit-any
export async function addLifeRecord(ctx: LibraryContext, tool: string, args: any): Promise<Response> {
  const { refuse, admin, drive } = ctx;
  const meal = tool === "web2_meal_add", outfit = tool === "web2_outfit_add", kind = meal ? "meal" : outfit ? "outfit" : "plant_record";
  if (Object.keys(args).some((k) => !KEYS[tool].includes(k))) return refuse(400, "BAD_INPUT");
  const reply = (result: Record<string, unknown>) => ctx.json({ ok: true, result });
  const notSaved = (reason: string, more: Record<string, unknown> = {}) => reply({ ok: false, saved: false, kind, reason, ...more });

  // (가) 입력 확인.
  const now = Date.now(), today = seoulDay(now), need: Need[] = [];
  const word = (key: string, max: number) => {
    if (args[key] === undefined || args[key] === "") return null;
    const v = ctx.str(args[key], max);
    if (!v) need.push({ field: key, why: `한 줄 ${max}자까지의 글이어야 합니다.` });
    return v;
  };
  for (const key of ["estimated", "add_to_full_day"]) if (args[key] !== undefined && typeof args[key] !== "boolean") need.push({ field: key, why: "참 또는 거짓이어야 합니다." });
  let day: string | null = null;
  if (args.day !== undefined && args.day !== "" || meal) {
    if (realDay(args.day, today)) day = args.day;
    else need.push({ field: "day", why: "날짜가 없거나 틀립니다(YYYY-MM-DD, 오늘까지)." });
  }
  let slot = "";
  if (meal) {
    slot = Object.keys(SLOTS).find((k) => k === args.slot || SLOTS[k] === args.slot) || "";
    if (!slot) need.push({ field: "slot", why: "끼니가 없거나 틀립니다(아침·점심·저녁·간식)." });
  }
  const items = meal ? readItems(args.items, need) : [];
  const habit = word("habit", 40), plant = word("plant", 200);
  let memo: string | null = null;
  if (args.memo !== undefined) {
    memo = typeof args.memo === "string" ? args.memo.replace(/\r\n?/g, "\n").trim() || null : null;
    // deno-lint-ignore no-control-regex
    if (typeof args.memo !== "string" || memo && ([...memo].length > MEMO_MAX || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(memo))) need.push({ field: "memo", why: `글은 ${MEMO_MAX}자까지입니다.` });
  }
  const given = await readPhotos(ctx, args.photos, need, now);
  if (given === "TOO_LARGE") return refuse(413, "TOO_LARGE");
  let photos = given;
  const ids: string[] = Array.isArray(args.photo_ids) ? args.photo_ids : [];
  if (args.photo_ids !== undefined && !Array.isArray(args.photo_ids) || ids.length > PHOTOS_MAX || ids.some((id) => typeof id !== "string" || !LOWER_UUID.test(id)) || new Set(ids).size !== ids.length) {
    need.push({ field: "photo_ids", why: `photo_upload가 준 photo_id 목록입니다(서로 다른 ${PHOTOS_MAX}장까지).` });
  } else if (ids.length && photos.length) need.push({ field: "photo_ids", why: "photos와 photo_ids 중 하나만 쓰세요." });

  // 같은 열쇠로 DB 쓰기 입구를 부른다(문지기).
  // deno-lint-ignore no-explicit-any
  const write = async (p_tool: string, p_args: unknown): Promise<{ check?: any; code?: string; status?: number }> => {
    try {
      const res = await ctx.request(`${ctx.env.supabaseUrl}/rest/v1/rpc/app_mcp_write`, {
        method: "POST",
        headers: { apikey: ctx.env.anonKey, Authorization: `Bearer ${ctx.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_tool, p_args }),
        redirect: "error",
      });
      const check = await res.json().catch(() => null);
      if (res.ok) return { check };
      const message = String(check?.message || "");
      const code = DB_CODES.find((c) => message.includes(c)) || (res.status === 401 || res.status === 403 ? "NOT_ALLOWED" : "UPSTREAM_UNAVAILABLE");
      return { code, status: code === "UPSTREAM_UNAVAILABLE" ? 503 : code === "RATE_LIMITED" ? 429 : 403 };
    } catch {
      return { code: "UPSTREAM_UNAVAILABLE", status: 503 };
    }
  };
  // 먼저 보낸 사진 파일: 다른 칸이 다 맞을 때만 상태·지문·크기를 묻는다(내용은 아직 받지 않는다).
  let spent = false;
  if (ids.length && !need.length) {
    const seen = await write("web2_photo_upload", { use: meal ? "meal" : outfit ? "outfit" : "plant", ids });
    if (seen.code) return refuse(seen.status!, seen.code);
    // deno-lint-ignore no-explicit-any
    const rows: any[] = Array.isArray(seen.check?.photos) ? seen.check.photos : [];
    if (rows.length !== ids.length || rows.some((r, i) => r?.id !== ids[i])) return refuse(503, "UPSTREAM_UNAVAILABLE");
    rows.forEach((r, i) => {
      if (r.state === "waiting") need.push({ field: "photo_ids", why: `사진 ${i + 1}: 파일이 아직 오지 않았습니다. 받은 표로 파일을 먼저 보내세요.` });
      else if (r.state !== "ready" && r.state !== "used" || !/^[0-9a-f]{64}$/.test(String(r.sum)) || !Number.isInteger(r.size_bytes)) need.push({ field: "photo_ids", why: `사진 ${i + 1}: 없거나 시간이 지났거나 다른 용도로 받은 번호입니다. photo_upload부터 다시 하세요(사용자에게 물을 일 아님).` });
    });
    if (!need.length) {
      spent = rows.some((r) => r.state === "used");
      photos = rows.map((r) => ({ bytes: null, size: r.size_bytes, sum: r.sum, taken: typeof r.taken_at === "string" ? r.taken_at : null }));
      if (new Set(photos.map((p) => p.sum)).size !== photos.length) need.push({ field: "photo_ids", why: "같은 사진이 두 번 들어 있습니다." });
      if (photos.reduce((sum, p) => sum + p.size, 0) > ctx.limits.direct) return refuse(413, "TOO_LARGE");
    }
  }
  // 입은 옷: 사진은 꼭 있어야 하고, 날짜가 없으면 DB가 오늘(서울)로 정한다(사진에 적힌 날로 짐작하지 않음).
  if (outfit && !photos.length && !ids.length && !need.some((n) => ["photos", "photo_ids"].includes(n.field))) need.push({ field: "photos", why: "입은 옷 사진이 없습니다." });
  if (!meal && !outfit) {
    if (!photos.length && !ids.length && !memo && !need.some((n) => ["photos", "photo_ids", "memo"].includes(n.field))) need.push({ field: "photos", why: "사진이나 글 중 하나는 있어야 합니다." });
    if (!day && !need.length) {
      // 앱과 같이 사진에 적힌 찍은 날. 서로 다르면 어느 날에 넣을지 짐작하지 않는다.
      const days = [...new Set(photos.map((p) => p.taken && seoulDay(Date.parse(p.taken))).filter((d): d is string => !!d && d <= today))];
      if (days.length > 1) need.push({ field: "day", why: `사진 찍은 날이 서로 다릅니다(${days.sort().join(", ")}). 날짜마다 나눠서 부르거나 날짜를 물어보세요.` });
      else day = days[0] || null;
    }
    if (need.length && !plant && !need.some((n) => n.field === "plant")) need.push({ field: "plant", why: "어느 식물인지 없습니다." });
  }
  if (need.length) return notSaved("NEED_INFO", { need });

  // ③ 같은 열쇠로 DB 확인. 사진 내용·음식·글은 보내지 않는다(같은 요청인지 볼 지문만).
  const estimated = args.estimated !== false;
  const size = photos.reduce((sum, p) => sum + p.size, 0);
  const source = "sha256:" + await sha256(new TextEncoder().encode(JSON.stringify([tool, args.day || null, slot, items, meal && estimated, habit, plant, memo, photos.map((p) => p.sum)])));
  const target = meal ? { day, slot, ...(habit ? { habit } : {}), ...(args.add_to_full_day === true ? { add_to_full_day: true } : {}) } : { ...(day ? { day } : {}), ...(plant ? { plant } : {}), ...(outfit ? { sums: photos.map((p) => p.sum) } : {}) };
  const ask = () => write(tool, { source, photos: photos.length, size_bytes: size, ...target });
  // deno-lint-ignore no-explicit-any
  const saved = (row: any, again: boolean, already: Record<string, unknown>[] = []) =>
    reply({
      ok: true, saved: true, again, kind, id: row.id, version: row.version, day: row.day, photos: row.photos,
      ...(meal ? { slot: row.slot, slot_name: SLOTS[row.slot] || null, items: row.items, total: row.total, estimated: row.estimated, habit: row.habit, ...(already.length ? { already } : {}) }
        : { ...(outfit ? {} : { plant: row.plant }), action: again ? "none" : row.action }),
    });
  const { check, code: refused, status } = await ask();
  if (refused) return refuse(status!, refused);
  if (typeof check?.need === "string") return notSaved(check.need, { candidates: Array.isArray(check.candidates) ? check.candidates : [] });
  if (check?.again === true && UUID.test(String(check.row?.id || ""))) return saved(check.row, true);
  // 이미 쓴 사진은 똑같은 요청을 다시 물은 때(위 again)만 뜻이 있다.
  if (spent) return notSaved("NEED_INFO", { need: [PHOTO_GONE] });
  if (!UUID.test(String(check?.log_id || "")) || typeof check.day !== "string") return refuse(503, "UPSTREAM_UNAVAILABLE");

  // ④ 여기서부터 서버 키·Drive.
  let driveToken = "", stage = "authorize";
  const made: string[] = [];
  const discard = async () => { for (const id of made.splice(0)) await drive.discardUploadedFile(id, driveToken); };
  try {
    const { data: member, error: memberError } = await admin.from("app_workspace_members")
      .select("workspace_id,role").eq("user_id", ctx.userId).maybeSingle();
    if (memberError) throw new UploadError(503, "authorize_unavailable", stage);
    if (member?.role !== "owner") return refuse(403, "NOT_ALLOWED");
    if (ids.length) {
      stage = "photo_take";
      const { data, error } = await admin.rpc("app_mcp_photo_take", { p_log_id: check.log_id, p_user_id: ctx.userId, p_ids: ids });
      if (error) {
        const message = String(error.message || "");
        if (message.includes("PHOTO_GONE")) return notSaved("NEED_INFO", { need: [PHOTO_GONE] });
        const code = DB_CODES.find((c) => message.includes(c));
        return refuse(code ? 409 : 503, code || "UPSTREAM_UNAVAILABLE");
      }
      for (const [i, p] of photos.entries()) {
        const bytes = data?.[i]?.id === ids[i] && typeof data[i].data === "string" ? ctx.decodeBase64(data[i].data) : null;
        if (!bytes || bytes.length !== p.size || await sha256(bytes) !== p.sum) throw new UploadError(503, "photo_take_failed", stage);
        p.bytes = bytes;
      }
    }
    const files: Record<string, unknown>[] = [];
    if (photos.length) {
      stage = "drive_token";
      driveToken = await drive.driveToken(member.workspace_id);
      stage = "drive_folder";
      const folder = await attachmentFolder(drive, member.workspace_id, driveToken, meal ? "diary" : "note");
      stage = "drive_upload";
      for (const [i, p] of photos.entries()) {
        const name = `${meal ? `식사_${check.day}_${SLOTS[slot]}` : `${outfit ? "입은옷" : "식물"}_${check.day}`}_${i + 1}.jpg`;
        const id = await drive.upload(new File([p.bytes!], name, { type: "image/jpeg" }), folder, driveToken);
        if (made.includes(id)) throw new UploadError(503, "drive_upload_failed", stage);
        made.push(id);
        files.push({ drive_file_id: id, file_name: name, mime_type: "image/jpeg", size_bytes: p.size, ...(p.taken ? { taken_at: p.taken } : {}) });
      }
    }
    // ⑤ 같은 기록 행으로만 저장(서버 키 전용 함수).
    stage = "record_save";
    const { data: row, error } = await admin.rpc(ids.length ? "app_mcp_life_commit_uploads" : "app_mcp_life_commit", {
      ...(ids.length ? { p_ids: ids } : {}),
      p_log_id: check.log_id, p_user_id: ctx.userId, p_files: files, p_data: meal ? { items, estimated } : memo ? { memo } : {},
    });
    if (error) {
      const message = String(error.message || "");
      if (message.includes("PHOTO_GONE")) {
        await discard();
        return notSaved("NEED_INFO", { need: [PHOTO_GONE] });
      }
      const code = /REPEAT_ENTRY_DAY_LIMIT|NOTE_TIMELINE_LIMIT/.test(message) ? "TOO_MANY" : DB_CODES.find((c) => message.includes(c));
      if (code || /^[0-9A-Z]{5}$/.test(String(error.code || ""))) {
        await discard();
        return refuse(code === "RATE_LIMITED" ? 429 : 409, code || "UPSTREAM_UNAVAILABLE");
      }
      // 결과를 모름(전송 오류 뒤 저장됐을 수 있음): 같은 요청이 저장돼 있는지 다시 물어 있으면 성공, 아니면 사진을 남기고 알린다.
      const again = photos.length ? await ask() : {};
      if (again.check?.again === true && UUID.test(String(again.check.row?.id || ""))) return saved(again.check.row, true);
      ctx.log("mcp_life_result_unknown");
      return refuse(503, "UPSTREAM_UNAVAILABLE");
    }
    if (!UUID.test(String(row?.id || ""))) {
      ctx.log("mcp_life_result_unknown");
      return refuse(503, "UPSTREAM_UNAVAILABLE");
    }
    // 같은 요청이 거의 함께 와서 앞의 것이 먼저 저장됐다: 방금 올린 사진은 어디에도 붙지 않았으므로 지운다.
    if (row.again === true) await discard();
    // 저장은 했고, 같은 날·끼니에 거의 같은 기록이 이미 있었으면 함께 알린다(막지 않음). DB가 앞 판이면 same_slot이 없어 알리지 않을 뿐이다.
    return saved(row, row.again === true, meal && row.again !== true ? nearSame(check.same_slot, items) : []);
  } catch (error) {
    if (stage !== "record_save") await discard();
    const e = error instanceof UploadError ? error : new UploadError(500, "internal_error", stage);
    ctx.log(e.code);
    return e.status === 424 ? refuse(424, "DRIVE_NOT_CONNECTED") : refuse(503, "UPSTREAM_UNAVAILABLE");
  }
}
