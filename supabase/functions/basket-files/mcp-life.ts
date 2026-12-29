// AI 연결로 식사·식물 사진 기록 올리기(설계 docs/design/mcp-claude-write.md 16절, 요청 #5407·#5408).
// mcp-attach.ts가 ① 위임 열쇠만 ② Auth userinfo 확인까지 끝낸 뒤에만 부른다(이 파일은 스스로 요청을 받지 않는다). 업무 자료 올리기(mcp-library.ts)와 같은 순서:
//   (가) 입력 확인: 비었거나 틀린 칸이 있으면 저장하지 않고 무엇이 모자란지 모두 답한다(need). 날짜·끼니·음식을 짐작해 채우지 않는다.
//   ③ 같은 열쇠로 DB 쓰기 입구 app_mcp_write — 문지기·대상(식사 습관·식물)·두 번 올림·상한 + 기록 1행. 하나로 정해지지 않으면 후보만. 거절이면 서버 키·Drive 요청 0건.
//   ④ 서버 키로 owner 확인 → 그 작업공간 Drive 연결 → 앱과 같은 폴더(식사 = 일기 사진 자리, 식물 = '노트 첨부')에 올리기.
//   ⑤ 서버 키로 app_mcp_life_commit(같은 기록 행으로만 사진 붙이기 + 기록 한 줄). 확실히 거절되면 올린 사진을 지운다.
// 사진 크기 규칙은 앱과 같다(app/diary-data.js shrinkPhoto: 긴 변 1280px JPEG). 이 함수는 그림을 다시 그리지 못하므로 큰 사진은 줄여 달라고 답한다.
import { UploadError } from "../_shared/drive-upload.ts";
import { readJpegMeta } from "../_shared/jpeg-exif.ts";
import { FOOD_NAME_MAX, foodName, MEAL_ITEMS_MAX, ONE } from "../_shared/tg-bot/life-app-copies.mjs";
import { attachmentFolder } from "./attach-common.ts";
import type { LibraryContext } from "./mcp-library.ts";

export const LIFE_TOOLS = new Set(["web2_meal_add", "web2_plant_record_add"]);
export const PHOTO_EDGE = 1280;
export const PHOTOS_MAX = 4;
const MEMO_MAX = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DB_CODES = ["RATE_LIMITED", "DISCONNECTED", "WRITE_OFF", "NOT_FOUND", "CHANGED", "LOCKED", "TOO_LARGE", "TOO_MANY", "BAD_INPUT", "NOT_ALLOWED"];
const SLOTS: Record<string, string> = { breakfast: "아침", lunch: "점심", dinner: "저녁", snack: "간식" };
const MACROS = [["kcal", 5000], ["carb_g", 1000], ["protein_g", 1000], ["fat_g", 1000]] as const;
const KEYS: Record<string, string[]> = {
  web2_meal_add: ["day", "slot", "items", "photos", "estimated", "habit", "add_to_full_day"],
  web2_plant_record_add: ["plant", "photos", "memo", "day"],
};

type Need = { field: string; why: string };
type Photo = { bytes: Uint8Array<ArrayBuffer>; sum: string; taken: string | null };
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
    const meta = readJpegMeta(bytes), ms = meta.ok && meta.meta.taken ? Date.parse(meta.meta.taken) : NaN;
    // 찍은 때는 화면 올리기(handler.ts takenTimes)와 같은 범위만 믿는다.
    out.push({ bytes, sum: await sha256(bytes), taken: ms >= Date.UTC(1990, 0, 1) && ms <= now ? new Date(ms).toISOString() : null });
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

// deno-lint-ignore no-explicit-any
export async function addLifeRecord(ctx: LibraryContext, tool: string, args: any): Promise<Response> {
  const { refuse, admin, drive } = ctx;
  const meal = tool === "web2_meal_add";
  if (Object.keys(args).some((k) => !KEYS[tool].includes(k))) return refuse(400, "BAD_INPUT");
  const reply = (result: Record<string, unknown>) => ctx.json({ ok: true, result });
  const notSaved = (reason: string, more: Record<string, unknown> = {}) => reply({ ok: false, saved: false, kind: meal ? "meal" : "plant_record", reason, ...more });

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
  const photos = await readPhotos(ctx, args.photos, need, now);
  if (photos === "TOO_LARGE") return refuse(413, "TOO_LARGE");
  if (!meal) {
    if (!photos.length && !memo && !need.some((n) => n.field === "photos" || n.field === "memo")) need.push({ field: "photos", why: "사진이나 글 중 하나는 있어야 합니다." });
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
  const size = photos.reduce((sum, p) => sum + p.bytes.length, 0);
  const source = "sha256:" + await sha256(new TextEncoder().encode(JSON.stringify([tool, args.day || null, slot, items, meal && estimated, habit, plant, memo, photos.map((p) => p.sum)])));
  const target = meal ? { day, slot, ...(habit ? { habit } : {}), ...(args.add_to_full_day === true ? { add_to_full_day: true } : {}) } : { ...(day ? { day } : {}), ...(plant ? { plant } : {}) };
  // deno-lint-ignore no-explicit-any
  const ask = async (): Promise<{ check?: any; code?: string; status?: number }> => {
    try {
      const res = await ctx.request(`${ctx.env.supabaseUrl}/rest/v1/rpc/app_mcp_write`, {
        method: "POST",
        headers: { apikey: ctx.env.anonKey, Authorization: `Bearer ${ctx.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_tool: tool, p_args: { source, photos: photos.length, size_bytes: size, ...target } }),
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
  // deno-lint-ignore no-explicit-any
  const saved = (row: any, again: boolean) =>
    reply({
      ok: true, saved: true, again, kind: meal ? "meal" : "plant_record", id: row.id, version: row.version, day: row.day, photos: row.photos,
      ...(meal ? { slot: row.slot, slot_name: SLOTS[row.slot] || null, items: row.items, total: row.total, estimated: row.estimated, habit: row.habit }
        : { plant: row.plant, action: again ? "none" : row.action }),
    });
  const { check, code: refused, status } = await ask();
  if (refused) return refuse(status!, refused);
  if (typeof check?.need === "string") return notSaved(check.need, { candidates: Array.isArray(check.candidates) ? check.candidates : [] });
  if (check?.again === true && UUID.test(String(check.row?.id || ""))) return saved(check.row, true);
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
    const files: Record<string, unknown>[] = [];
    if (photos.length) {
      stage = "drive_token";
      driveToken = await drive.driveToken(member.workspace_id);
      stage = "drive_folder";
      const folder = await attachmentFolder(drive, member.workspace_id, driveToken, meal ? "diary" : "note");
      stage = "drive_upload";
      for (const [i, p] of photos.entries()) {
        const name = `${meal ? `식사_${check.day}_${SLOTS[slot]}` : `식물_${check.day}`}_${i + 1}.jpg`;
        const id = await drive.upload(new File([p.bytes], name, { type: "image/jpeg" }), folder, driveToken);
        if (made.includes(id)) throw new UploadError(503, "drive_upload_failed", stage);
        made.push(id);
        files.push({ drive_file_id: id, file_name: name, mime_type: "image/jpeg", size_bytes: p.bytes.length, ...(p.taken ? { taken_at: p.taken } : {}) });
      }
    }
    // ⑤ 같은 기록 행으로만 저장(서버 키 전용 함수).
    stage = "record_save";
    const { data: row, error } = await admin.rpc("app_mcp_life_commit", {
      p_log_id: check.log_id, p_user_id: ctx.userId, p_files: files, p_data: meal ? { items, estimated } : memo ? { memo } : {},
    });
    if (error) {
      const message = String(error.message || "");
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
    return saved(row, row.again === true);
  } catch (error) {
    if (stage !== "record_save") await discard();
    const e = error instanceof UploadError ? error : new UploadError(500, "internal_error", stage);
    ctx.log(e.code);
    return e.status === 424 ? refuse(424, "DRIVE_NOT_CONNECTED") : refuse(503, "UPSTREAM_UNAVAILABLE");
  }
}
