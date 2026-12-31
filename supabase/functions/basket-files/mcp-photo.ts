// PC에서 도는 봇이 식사·식물·입은 옷 사진 파일을 그대로 보내는 길(설계 docs/design/mcp-claude-write.md 17절).
// basket-files?action=mcp-photo — 로그인 열쇠 대신 올리기 표(머리글 X-Upload-Ticket)만 받는다. 표는 AI 연결의 photo_upload 도구가 DB 문지기를 지나 준 것으로,
//   그 연결·그 사람·그 용도에 묶이고 5분 안에 한 번만 쓴다. DB에는 해시만 있다. 표로 할 수 있는 일은 사진 한 장을 잠깐 두는 것뿐이다(읽기·기록 저장 없음).
// 순서: 표 모양 → 크기 머리글 → DB에서 표를 쓴 것으로(연결 켜짐·끊김·쓰기 스위치 다시 봄) → 몸통을 상한까지만 읽기 → 실제 JPEG인지 끝까지 보기 → DB에 잠깐 두기(스위치·상한 다시 봄).
// Google Drive에는 가지 않는다. 저장은 meal_add·plant_record_add·outfit_add가 지금과 같은 길(mcp-life.ts)로 한다. 주소로 파일을 받아 오는 길은 없다.
import type { UploadAdmin, UploadLog } from "../_shared/drive-upload.ts";
import { jpegSize, PHOTO_EDGE, takenOf } from "./mcp-life.ts";

export const PHOTO_MAX = 8 * 1024 * 1024;
const TICKET = /^[0-9a-f]{64}$/;
const NEW_TICKET = "photo_upload로 새 표를 받아 다시 보내세요.";
// 답은 봇이 그대로 읽으므로 코드와 할 일을 함께 적는다.
const WORDS: Record<string, [number, string]> = {
  BAD_REQUEST: [400, "POST로, 머리글 X-Upload-Ticket에 표를 넣고 몸통에 사진 파일을 그대로 담아 보내세요."],
  TICKET_BAD: [401, `모르는 표입니다. ${NEW_TICKET}`],
  TICKET_USED: [409, `이미 쓴 표입니다(한 표에 한 번). 앞서 받은 답이 ok가 아니었다면 ${NEW_TICKET}`],
  TICKET_EXPIRED: [410, `시간이 지난 표입니다(5분). ${NEW_TICKET}`],
  TOO_LARGE: [413, `사진이 8 MB를 넘습니다. 긴 변 ${PHOTO_EDGE}px JPEG로 줄인 뒤 다시 보내세요.`],
  BAD_IMAGE: [415, `JPEG 사진이 아닙니다. 긴 변 ${PHOTO_EDGE}px 이하 JPEG로 바꾼 뒤 ${NEW_TICKET}`],
  TOO_WIDE: [422, `사진이 너무 큽니다. 긴 변 ${PHOTO_EDGE}px 이하 JPEG로 줄인 뒤 ${NEW_TICKET}`],
  CUT_OFF: [400, `사진이 끝까지 오지 않았습니다. ${NEW_TICKET}`],
  NOT_ALLOWED: [403, "이 연결로는 사진을 보낼 수 없습니다."],
  DISCONNECTED: [403, "앱에서 이 연결이 꺼져 있거나 끊겼습니다."],
  WRITE_OFF: [403, "앱 설정에서 이 연결의 쓰기가 꺼져 있습니다."],
  RATE_LIMITED: [429, "사진 상한에 닿았습니다. 잠시 뒤(하루 상한이면 내일) 다시 하세요."],
  UPSTREAM_UNAVAILABLE: [503, `지금 받을 수 없습니다. 잠시 뒤 ${NEW_TICKET}`],
};
const DB_CODES = ["TICKET_BAD", "TICKET_USED", "TICKET_EXPIRED", "TOO_LARGE", "BAD_IMAGE", "NOT_ALLOWED", "DISCONNECTED", "WRITE_OFF", "RATE_LIMITED"];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const refuse = (code: string) => json({ ok: false, code, message: WORDS[code][1] }, WORDS[code][0]);

// 그림 자료의 끝(EOI) 바로 뒤 자리. 조각을 차례로 걸어 끝까지 온 JPEG일 때만, 아니면 0(도중에 끊김·깨짐).
export function jpegEnd(b: Uint8Array): number {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return 0;
  let i = 2, drawn = false;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return 0;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd9) return drawn ? i + 2 : 0;
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (m === 0x00 || m === 0xd8 || i + 3 >= b.length) return 0;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2) return 0;
    i += 2 + len;
    if (m !== 0xda) continue;
    // 그림 줄기: 다음 진짜 표식까지(FF00은 값, FFD0~D7은 다시 맞추기 표식).
    drawn = true;
    while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0x00 && b[i + 1] !== 0xff && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++;
  }
  return 0;
}

// 상한까지만 읽는다. 넘으면 "TOO_LARGE", 도중에 끊기면 "CUT_OFF".
async function readBytes(req: Request, said: number | null): Promise<Uint8Array<ArrayBuffer> | "TOO_LARGE" | "CUT_OFF"> {
  const reader = req.body?.getReader();
  if (!reader) return "CUT_OFF";
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > PHOTO_MAX) {
        await reader.cancel().catch(() => {});
        return "TOO_LARGE";
      }
      parts.push(chunk.value);
    }
  } catch {
    return "CUT_OFF";
  }
  if (!size || said !== null && said !== size) return "CUT_OFF";
  const all = new Uint8Array(new ArrayBuffer(size));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

export function base64Of(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 24573) out += btoa(String.fromCharCode(...bytes.subarray(i, i + 24573))); // 3의 배수라 이어 붙여도 같은 base64
  return out;
}

// deno-lint-ignore no-explicit-any
type Rpc = UploadAdmin & { rpc?: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }> };

export function createMcpPhotoHandler(admin: Rpc, options: { log?: UploadLog } = {}) {
  const log = options.log ?? ((code: string) => console.error(code));
  // deno-lint-ignore no-explicit-any
  const call = async (fn: string, args: Record<string, unknown>): Promise<{ data?: any; code?: string }> => {
    try {
      const { data, error } = await admin.rpc!(fn, args);
      if (!error) return { data };
      const message = String(error.message || "");
      const code = DB_CODES.find((c) => message.includes(c));
      if (!code) log("mcp_photo_db_failed");
      return { code: code || "UPSTREAM_UNAVAILABLE" };
    } catch {
      log("mcp_photo_db_failed");
      return { code: "UPSTREAM_UNAVAILABLE" };
    }
  };
  return async (req: Request): Promise<Response> => {
    const ticket = req.headers.get("X-Upload-Ticket") || "";
    if (req.method !== "POST" || !ticket) return refuse("BAD_REQUEST");
    if (!TICKET.test(ticket)) return refuse("TICKET_BAD");
    const length = req.headers.get("Content-Length");
    const said = length !== null && /^\d{1,15}$/.test(length) ? Number(length) : null;
    if (said !== null && said > PHOTO_MAX) return refuse("TOO_LARGE");
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ticket))), (b) => b.toString(16).padStart(2, "0")).join("");
    const claimed = await call("app_mcp_photo_claim", { p_hash: hash });
    if (claimed.code) return refuse(claimed.code);
    const body = await readBytes(req, said);
    if (typeof body === "string") return refuse(body);
    const size = jpegSize(body);
    if (!size) return refuse("BAD_IMAGE");
    if (Math.max(size.width, size.height) > PHOTO_EDGE) return refuse("TOO_WIDE");
    const end = jpegEnd(body);
    if (!end) return refuse("CUT_OFF");
    const photo = body.subarray(0, end); // 그림이 끝난 뒤에 덧붙은 것은 두지 않는다.
    const stored = await call("app_mcp_photo_store", { p_hash: hash, p_data: base64Of(photo), p_taken: takenOf(photo, Date.now()) });
    if (stored.code) return refuse(stored.code);
    return json({ ok: true, photo_id: stored.data?.photo_id, width: size.width, height: size.height, size_bytes: photo.length });
  };
}
