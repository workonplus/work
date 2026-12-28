// TGSEND PR3 (요청 #4380, 설계 docs/design/tg-send.md 2·4·5·6·8절) — 텔레그램 보내기 Edge 함수의 판단 부분.
// 텔레그램 라이브러리(GramJS)는 telegram.ts에만 있고, 여기서는 주입받은 TgConnect만 쓴다(시험은 가짜 클라이언트로).
//
// 길(action, 그 밖은 404):
//   위임 열쇠(Claude 연결)만: mcp-find(받는 사람 찾기),
//     mcp-prepare(초안 + 미리 보기 — 보내지 않음), mcp-confirm(대화 확인 — 보통 등급 초안만, DB가 정함),
//     mcp-send(1단계 바로 보내기)는 TGSEND2 PR7에서 닫음 — 위임 열쇠 확인 뒤 USE_PREPARE로만 답한다(몸통·DB·서버 키·텔레그램 0건)
//   일반 로그인 열쇠(WORK ON+ 화면)만: status, login-start, login-code, login-password, disconnect,
//     app-confirm('보낼 글 확인' [보내기] — 엄격·보통 모두, 사람 단추. 위임 열쇠 401 + DB 함수도 위임 열쇠 거절),
//     app-file(확인 칸의 첨부 그림 작은 보기 — 본인의 열린 초안에 서버가 적어 둔 파일만, 읽기만),
//     app-find·app-find-groups(주소록 [+ 사람]·[+ 단체방] 찾기 — 보내지 않음),
//     app-import-preview(주소록 [텔레그램 연락처 모두 가져오기] 미리 보기 — 숫자만 돌려주고, 저장은 화면이 DB 함수로 따로)
//   예약 열쇠(머리글 X-Tg-Contacts-Tick, 금고 값의 지문 비교)만: contacts-tick(하루 한 번 연락처의 새 사람을 주소록에 — 설계 3.7절).
//     이 열쇠로는 다른 길이 열리지 않고, 로그인·위임 열쇠로는 이 길이 열리지 않는다. 몸통은 읽지 않는다(작업공간은 DB가 정함). 아무 글도 보내지 않는다.
// TGSEND2 PR4: WORK ON+에서만 확인되는 초안(strict)이 만들어지면 휴대폰 알림 하나(notify.ts — 받는 사람 수만, 이름·글 없음).
// TGSEND2(요청 #4636, 설계 docs/design/tg-send-2.md 2·8.2절): 초안·확인·등급·해시·만료는 DB가 강제하고, 여기서는 초안 받는 사람을
//   텔레그램에서 다시 확인해 미리 보기를 채우고(이름만, 해시는 그대로), 확인된 일만 1단계와 같은 길(잡기 → 사람마다 보내기)로 보낸다.
// TGSEND2 PR5(같은 요청, 4절): 단체방(peer_kind chat·channel). 받는 곳은 주소록의 단체방 줄뿐이고, DB가 늘 strict(WORK ON+ [보내기]만)·한 초안에 방 하나·하루 10통을 정한다.
//   초안 때 텔레그램에서 방 이름·지금 인원수를 읽어 미리 보기에 채우고(못 읽으면 초안을 안 보냄으로), 보내기 직전 다시 읽어 방이 없거나 인원이 20% 넘게 늘었으면 보내지 않는다.
//   방송 채널·나간 방은 방으로 치지 않는다(telegram.ts). 화면 [+ 단체방] 찾기는 app-find-groups(일반 로그인만) — 찾기만 하고 아무 글도 보내지 않는다.
// TGSEND2-FILE(같은 요청, 5절): 1:1 첨부. 초안 때 DB 확인 뒤에만 본인 드라이브에서 파일 정보를 읽어 서버 키로 초안에 채우고(해시에 들어감),
//   확인 뒤 보낼 때 같은 파일인지 다시 보고 → 텔레그램에 모두 올린 다음 → 사람마다 보낸다. 올리기까지 실패하면 아무에게도 가지 않는다.
//   보내는 도중 실패는 사실대로 적고(일부만 감 PARTIAL_·갔는지 모름 UNCERTAIN) 저절로 다시 보내지 않는다.
// 순서(바꾸지 않는다):
//   ① 열쇠 모양 → Auth 확인(위임: /auth/v1/oauth/userinfo sub 일치 / 일반: /auth/v1/user + 위임 열쇠 401)
//   ② 같은 열쇠로 DB 확인(위임: app_mcp_write 문지기 + 받는 사람 확인·상한·줄 세우기 / 일반: app_tg_send_login_check)
//   ③ 그 뒤에만 서버 키 함수(app_tg_send_*)와 텔레그램 연결. ①②가 거절하면 서버 키 요청·텔레그램 연결은 0건(시험으로 지킴).
// 작업공간·사용자 값은 요청에서 받지 않는다(사용자 = Auth가 확인한 id, 작업공간 = DB가 찾기 기록·일·사용자에서 고름).
// 세션 문자열·로그인 중 값은 AES-256-GCM 암호문으로만 DB에 둔다(열쇠 TG_SEND_SESSION_KEY는 Edge 비밀값).
// 인증 코드·2단계 비밀번호·전화번호·세션은 응답·기록(console)·DB 기록 칸 어디에도 쓰지 않는다. 텔레그램 오류는 이름만 코드로 바꾼다.
import { cronKeyMatches } from "../_shared/cron-key.ts";
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { createDrivePhoto, PHOTO_IMAGE, PhotoError } from "../_shared/drive-photo.ts";
import type { UploadAdmin } from "../_shared/drive-upload.ts";
import { notifyPhones } from "./notify.ts";
import { createTgFiles, type FileAsk, FileRefusal, parseFileAsks, TG_FILE_LIMITS, type TgFile } from "./files.ts";

export type TgUser = {
  id: string;
  accessHash: string | null;
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  bot?: boolean;
  deleted?: boolean;
  self?: boolean;
  contact?: boolean;
};
// 단체방(일반 단체방 chat·큰 단체방 channel). members는 텔레그램이 알려 준 지금 인원수(모르면 null).
export type TgGroup = { kind: "chat" | "channel"; id: string; accessHash: string | null; title: string; members: number | null; admin: boolean; slow: boolean };
export type TgPeer = TgUser | TgGroup;
export interface TgClient {
  save(): string;
  sendCode(phone: string): Promise<string>;
  signIn(phone: string, phoneCodeHash: string, code: string): Promise<TgUser>;
  checkPassword(password: string): Promise<TgUser>;
  me(): Promise<TgUser>;
  logOut(): Promise<void>;
  contacts(): Promise<TgUser[]>;
  // 연락처 전체(모두 가져오기용). 텔레그램이 목록 대신 '바뀐 것 없음'이라고만 답하면 null — 0명과 가린다.
  contactList(): Promise<TgUser[] | null>;
  search(query: string, limit: number): Promise<TgUser[]>;
  lastChats(users: TgUser[]): Promise<Record<string, number>>;
  getUser(id: string, accessHash: string | null): Promise<TgUser | null>;
  // 내 대화 목록의 단체방(방송 채널·나간 방 제외). 찾는 말이 있으면 내 대화에서 찾은 방도 더한다(전체 공개 찾기 결과는 버림).
  groups(query: string): Promise<TgGroup[]>;
  // 단체방 하나를 지금 다시 읽는다(인원수 포함). 보낼 수 없는 방(방송 채널·나간 방·없어진 방)이면 null.
  getGroup(kind: "chat" | "channel", id: string, accessHash: string | null): Promise<TgGroup | null>;
  send(user: TgPeer, text: string, randomId: bigint): Promise<number>;
  // 첨부 하나를 텔레그램에 올려 여러 사람에게 다시 쓸 참조를 받는다(아직 아무에게도 가지 않음).
  uploadMedia(file: { name: string; mime: string; size: number; photo: boolean }, parts: AsyncIterable<Uint8Array>): Promise<unknown>;
  // 올린 첨부를 한 통(둘 이상이면 묶음)으로 보낸다. 설명 글은 첫 파일에.
  sendMedia(user: TgPeer, media: unknown[], caption: string, randomIds: bigint[]): Promise<number>;
  close(): Promise<void>;
}
export type TgConnect = (session: string, creds: { apiId: number; apiHash: string }) => Promise<TgClient>;
export type TgSendEnv = {
  supabaseUrl: string;
  anonKey: string;
  serviceKey: string;
  apiId: string;
  apiHash: string;
  sessionKey: string;
  fcm?: string; // 폰 알림 비밀값(없으면 알림만 꺼짐)
};
export type TgSendDeps = {
  env: TgSendEnv;
  connect: TgConnect;
  fetch?: typeof fetch;
  waitUntil?: (p: Promise<unknown>) => void;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  log?: (code: string) => void;
};

// 상한(설계 5절). 하루 50통·한 번 20명·중복·바쁨은 DB가 지키고, 여기서는 간격·응답 대기·몸통만.
export const TG_SEND_LIMITS = Object.freeze({
  gapMs: 3000, // 사람 사이 3초 + 0~1초 흔들기
  jitterMs: 1000,
  answerMs: 6000, // 접수 뒤 이만큼만 기다려 끝난 사람 결과를 싣고 답한다(나머지는 뒤에서)
  bodyBytes: 16 * 1024,
  textChars: 4096,
  recipients: 20,
  candidates: 10,
  stepGapMs: 1000, // 한 사람에게 글·사진 묶음·파일 묶음이 나뉘어 갈 때 사이
  importPeople: 10_000, // [텔레그램 연락처 모두 가져오기]가 한 번에 견줄 사람(DB 함수도 같은 수)
  autoRuns: 3, // 예약 한 번에 돌아볼 작업공간(남으면 10분 뒤 예약이 이어서)
  groupCandidates: 30, // 화면 [+ 단체방] 찾기 한 번에 보여 줄 방
  groupGrowth: 1.2, // 보내기 직전 인원이 초안 때의 이 배를 넘으면 보내지 않는다(설계 4절)
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TG_ID = /^[1-9][0-9]{0,15}$/;
const USERNAME = /^[A-Za-z0-9_]{4,32}$/;
const BEARER = /^Bearer ([A-Za-z0-9._~+/=-]{20,4096})$/;
const HIDDEN = /[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
const MCP_ACTIONS = new Set(["mcp-find", "mcp-send", "mcp-prepare", "mcp-confirm"]);
const SCREEN_ACTIONS = new Set(["status", "login-start", "login-code", "login-password", "disconnect", "app-confirm", "app-file", "app-find", "app-find-groups", "app-import-preview"]);
// 예약 입구 하나. 열쇠는 이 일에만 쓰는 금고 값이고 여기서는 지문만 읽는다(_shared/cron-key.ts, 못 읽으면 닫힘).
const TICK_ACTION = "contacts-tick";
export const TICK_HEADER = "X-Tg-Contacts-Tick";
export const TICK_KEY_NAME = "web2_tg_contacts_tick";
// DB 거절 문구 → 코드(DB 오류 원문은 내지 않는다).
const DB_CODES = [
  "USE_PREPARE", "NEEDS_APP_CONFIRM", "DRAFT_EXPIRED", "DRAFT_USED", "DRAFT_CANCELLED", "CHANGED",
  "RATE_LIMITED", "DISCONNECTED", "WRITE_OFF", "TG_NOT_CONNECTED", "NOT_CONFIRMED", "DAILY_LIMIT", "BUSY", "DUPLICATE",
  "LOGIN_LIMIT", "LOGIN_EXPIRED", "ALREADY_CONNECTED", "NOT_FOUND", "BAD_INPUT", "NOT_ALLOWED",
];
const STATUS_OF: Record<string, number> = {
  RATE_LIMITED: 429, TG_NOT_CONNECTED: 409, DAILY_LIMIT: 429, LOGIN_LIMIT: 429, TG_BLOCKED: 429, BUSY: 409, DUPLICATE: 409, ALREADY_CONNECTED: 409,
  LOGIN_EXPIRED: 409, NOT_FOUND: 404, BAD_INPUT: 400, BAD_PHONE: 400, BAD_CODE: 400, CODE_EXPIRED: 409, BAD_PASSWORD: 400,
  TG_NO_LIST: 502, LIST_TOO_BIG: 413,
  UPSTREAM_UNAVAILABLE: 503, TG_NOT_READY: 503, TG_ERROR: 502,
  FILE_TOO_LARGE: 413, NOT_OWNED: 403, BAD_FILE: 400, FILE_NOT_FOUND: 404, DRIVE_NOT_CONNECTED: 424, TEMP_FOLDER: 409,
  USE_PREPARE: 410, NEEDS_APP_CONFIRM: 403, DRAFT_EXPIRED: 409, DRAFT_USED: 409, DRAFT_CANCELLED: 409, CHANGED: 409, GONE: 409, NOT_YET: 400,
};
const HASH = /^[0-9a-f]{64}$/;

// 텔레그램 오류 이름 묶음(설계 5·6절).
const SESSION_DEAD = /^(AUTH_KEY_UNREGISTERED|AUTH_KEY_INVALID|AUTH_KEY_DUPLICATED|SESSION_REVOKED|SESSION_EXPIRED|USER_DEACTIVATED|USER_DEACTIVATED_BAN)$/;
const FLOOD = /^(FLOOD_WAIT(_\d+)?|FLOOD_PREMIUM_WAIT(_\d+)?|PEER_FLOOD|SLOWMODE_WAIT(_\d+)?)$/;
const PRIVACY = /^(USER_PRIVACY_RESTRICTED|USER_IS_BLOCKED|YOU_BLOCKED_USER|PRIVACY_PREMIUM_REQUIRED|USER_RESTRICTED|CHAT_WRITE_FORBIDDEN|CHAT_ADMIN_REQUIRED|CHAT_RESTRICTED|USER_BANNED_IN_CHANNEL|CHAT_GUEST_SEND_FORBIDDEN|CHAT_SEND_[A-Z]+_FORBIDDEN)$/;
const GONE = /^(INPUT_USER_DEACTIVATED|PEER_ID_INVALID|USER_ID_INVALID|USER_INVALID|CHANNEL_PRIVATE|CHANNEL_INVALID|CHAT_ID_INVALID|CHAT_FORBIDDEN|CHANNEL_PUBLIC_GROUP_NA)$/;

class Refusal extends Error {
  status: number;
  code: string;
  extra: Record<string, unknown>;
  constructor(status: number, code: string, extra: Record<string, unknown> = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

// 텔레그램 오류에서 이름(대문자·숫자·밑줄)만 꺼낸다. 다른 글(번호·세션 등)은 버린다.
export function tgErrorName(error: unknown): string {
  const e = error as { errorMessage?: unknown; message?: unknown } | null;
  const raw = String((e && (e.errorMessage ?? e.message)) || "").trim().toUpperCase();
  const first = raw.split(/[\s:(]/)[0] || "";
  return /^[A-Z][A-Z0-9_]{0,63}$/.test(first) ? first : "ERROR";
}
// 연결 실패의 짧은 원인(어댑터가 diag에 담음)을 기록용 글자로 줄인다: 영문자·밑줄·=;: 와 빈칸만, 숫자(주소·번호)는 버림, 120자까지.
export function tgConnectDiag(error: unknown): string {
  const d = (error as { diag?: unknown } | null)?.diag;
  if (typeof d !== "string") return "";
  return d.replace(/[^A-Za-z_=;: ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}
// 연결 시도 한 번(어댑터가 GramJS 클라이언트를 넘김). GramJS connect()는 연결 오류를 스스로 잡아 삼키고(던지지 않음)
// connected=false로 돌아오므로, 라이브러리 공식 오류 고리(onError)로 진짜 오류의 종류·짧은 글을 모아 notes에 남긴다.
// 기록은 하지 않는다(handler의 log 한 곳이 tgConnectDiag로 숫자·기호를 버린 뒤 남김). 연결 단계 오류라 세션·번호는 들어가지 않는다.
export type TgConnectable = {
  connect(): Promise<unknown>;
  destroy(): Promise<unknown>;
  readonly connected?: boolean;
  onError?: (error: unknown) => unknown;
};
export function tgConnectWhy(error: unknown): string {
  const x = error as { constructor?: { name?: unknown }; errorMessage?: unknown; message?: unknown } | null;
  const kind = String((x && typeof x === "object" && x.constructor?.name) || typeof error);
  const msg = String((x && (x.errorMessage ?? x.message)) || error || "");
  return `${kind}:${msg}`.slice(0, 60);
}
export async function tgTryConnect(client: TgConnectable, way: string, notes: string[]): Promise<boolean> {
  const seen: string[] = [];
  try { client.onError = (e) => { if (seen.length < 2) seen.push(tgConnectWhy(e)); }; } catch { /* 고리 없는 판 */ }
  try { await client.connect(); } catch (e) { if (seen.length < 3) seen.push(tgConnectWhy(e)); }
  if (client.connected) return true;
  notes.push(`${way}=${seen.length ? seen.join(" ") : "not_connected"}`);
  try { await client.destroy(); } catch { /* 이미 끊김 */ }
  return false;
}
function waitSeconds(error: unknown, name: string): number | null {
  const s = Number((error as { seconds?: unknown } | null)?.seconds);
  if (Number.isFinite(s) && s >= 0) return Math.min(Math.round(s), 86400);
  const m = /_(\d{1,6})$/.exec(name);
  return m ? Number(m[1]) : null;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
// error 칸은 화면 공용 요청기(runtime-client serverCode)가 읽는 자리, retry_after는 기다릴 초(있을 때만).
const refuse = (r: Refusal) =>
  json({ ok: false, code: r.code, error: r.code, ...r.extra, ...(typeof r.extra.wait_seconds === "number" ? { retry_after: r.extra.wait_seconds } : {}) }, r.status);

function claimsOf(token: string): Record<string, unknown> | null {
  try {
    const part = token.split(".")[1] || "";
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const value = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

async function readCapped(req: Request, max: number): Promise<string | null> {
  const length = Number(req.headers.get("Content-Length") || 0);
  if (length > max) return null;
  const reader = req.body?.getReader();
  if (!reader) return "";
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > max) {
      try { await reader.cancel(); } catch { /* 이미 끊김 */ }
      return null;
    }
    parts.push(chunk.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return new TextDecoder().decode(all);
}

// ---- 세션 암호문(AES-256-GCM). 덧붙임 자료는 용도(세션/로그인 중)만: 화면 길은 작업공간 id를 모르고(DB가 주지 않음),
//      Claude 길은 사용자 id를 모르므로 둘이 함께 아는 값이 용도뿐이다(설계 4.1 차이, PR 본문에 적음). 열쇠는 DB 밖(Edge 비밀값).
const b64u = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (text: string): Uint8Array<ArrayBuffer> => {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
type Purpose = "session" | "pending";
const aad = (purpose: Purpose) => new TextEncoder().encode(`workonplus:tg-send:${purpose}:v1`);

export async function sessionKeyOf(raw: string): Promise<CryptoKey | null> {
  const text = String(raw || "").trim();
  let bytes: Uint8Array<ArrayBuffer> | null = null;
  if (/^[0-9a-fA-F]{64}$/.test(text)) {
    bytes = new Uint8Array(new ArrayBuffer(32));
    for (let i = 0; i < 32; i++) bytes[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  }
  else if (/^[A-Za-z0-9+/_-]{43}={0,1}$/.test(text)) {
    try { bytes = unb64u(text.replace(/=+$/, "")); } catch { bytes = null; }
  }
  if (!bytes || bytes.length !== 32) return null;
  return await crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
export async function seal(key: CryptoKey, purpose: Purpose, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(purpose) }, key, new TextEncoder().encode(plain)));
  return `v1.${b64u(iv)}.${b64u(ct)}`;
}
export async function unseal(key: CryptoKey, purpose: Purpose, text: unknown): Promise<string | null> {
  const m = /^v1\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{22,})$/.exec(String(text || ""));
  if (!m) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(m[1]), additionalData: aad(purpose) }, key, unb64u(m[2]));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

// ---- 사람 칸 다듬기(텔레그램 사용자가 정한 글: 보이지 않는 글자 지움, DB 검사 모양에 맞춤).
const clean = (v: unknown, max: number) => (typeof v === "string" ? [...v.replace(HIDDEN, "").replace(/\s+/g, " ").trim()].slice(0, max).join("") : "");
const nameOrNull = (u: TgUser): string | null => {
  const name = clean([u.firstName, u.lastName].filter(Boolean).join(" "), 128).trim();
  if (name) return name;
  const un = usernameOf(u);
  return un ? `@${un}` : null;
};
export const personName = (u: TgUser): string => nameOrNull(u) ?? "(이름 없음)";
const usernameOf = (u: TgUser) => (typeof u.username === "string" && USERNAME.test(u.username) ? u.username : null);
const seoulDay = (unix: number) => new Date(unix * 1000 + 9 * 3600 * 1000).toISOString().slice(0, 10);

// 찾기: 연락처(글자 포함) + 개인 찾기 결과(my_results — 전체 공개 찾기 결과는 어댑터가 이미 버림)에서 사람만, 연락처 먼저, 10명까지.
export function pickCandidates(query: string, contacts: TgUser[], found: TgUser[]): TgUser[] {
  const q = query.toLowerCase().replace(/^@/, "");
  const hit = (u: TgUser) =>
    personName(u).toLowerCase().includes(q) || (usernameOf(u) || "").toLowerCase().includes(q);
  const out: TgUser[] = [];
  const seen = new Set<string>();
  for (const u of [...contacts.filter(hit), ...found]) {
    if (!u || !TG_ID.test(String(u.id)) || u.bot || u.deleted || seen.has(u.id)) continue;
    seen.add(u.id);
    out.push(u);
    if (out.length >= TG_SEND_LIMITS.candidates) break;
  }
  return out;
}

// 모두 가져오기: 텔레그램 연락처에 있는 사람만(봇·지워진 계정·나·번호가 틀린 줄 제외, 같은 사람은 한 번). 단체방·채널은 연락처 답에 없다.
// 이름은 다른 찾기와 같은 규칙이고, 이름도 @아이디도 없으면 null(DB가 '이름 없음'으로 세고 넣지 않는다).
export function importRows(contacts: TgUser[]) {
  const seen = new Set<string>();
  return contacts.filter((u) => u && TG_ID.test(String(u.id)) && u.contact === true && !u.bot && !u.deleted && !u.self && !seen.has(String(u.id)) && seen.add(String(u.id)))
    .map((u) => ({ user_id: String(u.id), access_hash: hashOf(u.accessHash), name: nameOrNull(u), username: usernameOf(u) }));
}
const hashOf = (v: string | null) => (v && /^-?[0-9]{1,19}$/.test(v) ? v : null);

// 단체방 후보: 모양이 맞는 방만, 같은 방은 한 번, 이름에 찾는 말이 든 것(빈 말이면 모두), 30개까지.
export function pickGroups(query: string, found: TgGroup[]): TgGroup[] {
  const q = query.toLowerCase();
  const out: TgGroup[] = [];
  const seen = new Set<string>();
  for (const g of found) {
    const key = `${g?.kind}:${g?.id}`;
    if (!g || (g.kind !== "chat" && g.kind !== "channel") || !TG_ID.test(String(g.id)) || seen.has(key)) continue;
    const title = clean(g.title, 128);
    if (!title || (q && !title.toLowerCase().includes(q))) continue;
    seen.add(key);
    out.push(g);
    if (out.length >= TG_SEND_LIMITS.groupCandidates) break;
  }
  return out;
}

export function createTgSendHandler(deps: TgSendDeps) {
  const env = deps.env;
  const request = deps.fetch ?? globalThis.fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = deps.random ?? Math.random;
  const log = deps.log ?? ((code: string) => console.error(code));
  const waitUntil = deps.waitUntil ?? ((p: Promise<unknown>) => { p.catch(() => {}); });
  const creds = () => ({ apiId: Number(env.apiId), apiHash: String(env.apiHash || "") });
  const ready = () =>
    Boolean(env.serviceKey && /^[1-9][0-9]{0,11}$/.test(String(env.apiId || "")) && /^[0-9a-f]{32}$/i.test(String(env.apiHash || "")) && env.sessionKey);

  // 같은 열쇠(사용자)로 DB 함수 하나.
  async function userRpc(token: string, fn: string, args: unknown) {
    let res: Response;
    try {
      res = await request(`${env.supabaseUrl}/rest/v1/rpc/${fn}`, {
        method: "POST", redirect: "error",
        headers: { apikey: env.anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
    } catch {
      throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) throw dbRefusal(res.status, body);
    return body;
  }
  // 서버 키 함수 하나(①② 뒤에만 부른다).
  async function svc(fn: string, args: Record<string, unknown>) {
    let res: Response;
    try {
      res = await request(`${env.supabaseUrl}/rest/v1/rpc/${fn}`, {
        method: "POST", redirect: "error",
        headers: { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
    } catch {
      throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) throw dbRefusal(res.status, body);
    return body;
  }
  function dbRefusal(status: number, body: unknown): Refusal {
    const message = String((body as { message?: unknown } | null)?.message || "");
    const code = DB_CODES.find((c) => message.includes(c)) ||
      (status === 401 || status === 403 ? "NOT_ALLOWED" : "UPSTREAM_UNAVAILABLE");
    return new Refusal(STATUS_OF[code] ?? 403, code);
  }

  // 서버 키로 표 읽기(드라이브 연결·앱 폴더 id만 — files.ts). ①② 뒤에만.
  async function svcRest(path: string): Promise<unknown> {
    const res = await request(`${env.supabaseUrl}/rest/v1/${path}`, {
      headers: { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}` }, redirect: "error",
    });
    if (!res.ok) throw new Error("read_failed");
    return await res.json();
  }
  const files = createTgFiles({ fetch: request, rest: svcRest, log });
  const drivePhoto = createDrivePhoto({ rest: svcRest } as unknown as UploadAdmin, { fetch: request, log });

  async function verifyDelegated(token: string): Promise<string> {
    if (!isDelegatedToken(token)) throw new Refusal(401, "NOT_ALLOWED");
    const claims = claimsOf(token);
    const sub = claims && typeof claims.sub === "string" && UUID.test(claims.sub) ? claims.sub : "";
    if (!sub) throw new Refusal(401, "NOT_ALLOWED");
    let info: { sub?: unknown } | null = null;
    try {
      const res = await request(`${env.supabaseUrl}/auth/v1/oauth/userinfo`, {
        headers: { apikey: env.anonKey, Authorization: `Bearer ${token}` }, redirect: "error",
      });
      if (res.status >= 500) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
      info = res.ok ? await res.json().catch(() => null) : null;
    } catch (e) {
      if (e instanceof Refusal) throw e;
      throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    }
    if (!info || info.sub !== sub) throw new Refusal(401, "NOT_ALLOWED");
    return sub;
  }

  async function verifyLogin(token: string): Promise<string> {
    let user: { id?: unknown } | null = null;
    try {
      const res = await request(`${env.supabaseUrl}/auth/v1/user`, {
        headers: { apikey: env.anonKey, Authorization: `Bearer ${token}` }, redirect: "error",
      });
      if (res.status >= 500) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
      user = res.ok ? await res.json().catch(() => null) : null;
    } catch (e) {
      if (e instanceof Refusal) throw e;
      throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    }
    if (!user || typeof user.id !== "string" || !UUID.test(user.id)) throw new Refusal(401, "NOT_ALLOWED");
    // 위임 열쇠(Claude)는 화면 길을 쓰지 못한다(설계 8절, 공통 L3 검사).
    if (isDelegatedToken(token)) throw new Refusal(401, "NOT_ALLOWED");
    const check = await userRpc(token, "app_tg_send_login_check", {});
    if (!check || check.allowed !== true) throw new Refusal(403, "NOT_ALLOWED");
    return user.id;
  }

  async function keyOrFail() {
    const key = await sessionKeyOf(env.sessionKey);
    if (!key) throw new Refusal(503, "TG_NOT_READY");
    return key;
  }
  async function connectWith(session: string) {
    try {
      return await deps.connect(session, creds());
    } catch (e) {
      const name = tgErrorName(e);
      const diag = tgConnectDiag(e);
      log(`tg_connect_${name}${diag ? ` ${diag}` : ""}`);
      throw new Refusal(502, "TG_ERROR", { detail: name });
    }
  }
  const tgRefusal = (e: unknown) => {
    if (e instanceof Refusal) return e;
    const name = tgErrorName(e);
    if (FLOOD.test(name)) return new Refusal(429, "TG_BLOCKED", { wait_seconds: waitSeconds(e, name) });
    if (SESSION_DEAD.test(name)) return new Refusal(409, "TG_NOT_CONNECTED");
    return new Refusal(502, "TG_ERROR", { detail: name });
  };
  const close = async (client: TgClient | null) => {
    if (!client) return;
    try { await client.close(); } catch { /* 이미 끊김 */ }
  };

  // ---------------------------------------------------------------- Claude 길: 받는 사람 찾기 ----
  async function mcpFind(token: string, args: Record<string, unknown>) {
    const keys = Object.keys(args);
    const query = clean(args.query, 64);
    if (keys.length !== 1 || keys[0] !== "query" || typeof args.query !== "string" || !query || /[\u0000-\u001f\u007f]/.test(args.query)) {
      throw new Refusal(400, "BAD_INPUT");
    }
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    const db = await userRpc(token, "app_mcp_write", { p_tool: "web2_tg_recipients_find", p_args: { query } });
    const findId = String(db?.result?.find_id || "");
    if (!UUID.test(findId)) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    // 여기서부터 서버 키·텔레그램.
    const opened = await svc("app_tg_send_find_open", { p_find_id: findId });
    const ws = String(opened?.workspace_id || "");
    const key = await keyOrFail();
    const session = await unseal(key, "session", opened?.session_ct);
    if (!UUID.test(ws)) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    if (!session) {
      await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
      throw new Refusal(409, "TG_NOT_CONNECTED");
    }
    return await findPeople(ws, session, query, (rows) => svc("app_tg_send_candidates_put", { p_find_id: findId, p_rows: rows }));
  }
  // 찾기 한 벌(Claude 찾기·화면 [+ 사람]이 함께 씀): 연락처 + 찾기 결과에서 사람만, 후보 저장(put) 뒤 서버 전용 칸(access_hash)을 뺀 줄을 돌려준다.
  async function findPeople(ws: string, session: string, query: string, put: (rows: unknown[]) => Promise<unknown>) {
    let client: TgClient | null = null;
    try {
      client = await connectWith(session);
      let people: TgUser[];
      if (query === "나") {
        const me = await client.me();
        people = me && TG_ID.test(String(me.id)) ? [{ ...me, self: true }] : [];
      } else {
        const [contacts, found] = await Promise.all([client.contacts(), client.search(query, TG_SEND_LIMITS.candidates)]);
        people = pickCandidates(query, contacts, found);
      }
      const last = people.length ? await client.lastChats(people).catch(() => ({} as Record<string, number>)) : {};
      const rows = people.map((u) => ({
        user_id: String(u.id),
        access_hash: u.accessHash && /^-?[0-9]{1,19}$/.test(u.accessHash) ? u.accessHash : null,
        name: personName(u),
        username: usernameOf(u),
        last_chat_on: Number.isFinite(last[u.id]) && last[u.id] > 0 ? seoulDay(last[u.id]) : null,
        is_contact: Boolean(u.contact),
      }));
      await put(rows);
      return {
        ok: true, kind: "tg_send", action: "find",
        candidates: rows.map((r, i) => ({
          user_id: r.user_id, name: r.name, username: r.username, last_chat_on: r.last_chat_on, is_contact: r.is_contact,
          ...(people[i].self ? { self: true } : {}),
        })),
      };
    } catch (e) {
      const r = tgRefusal(e);
      if (r.code === "TG_NOT_CONNECTED") await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
      throw r;
    } finally {
      await close(client);
    }
  }

  // ---------------------------------------------------------------- 확인된 일 보내기 ----
  type Item = { item_id: string; user_id: string; name: string; access_hash: string | null; peer_kind?: string };
  type Shown = { user_id?: string; item_id?: string; name: string; username: string | null; status: string; reason: string | null; detail?: string };

  // ③ 서버 키로 일을 잡는다(2분 안·줄 선 것만). 허용·연결이 없으면 DB가 멈춘 일로 끝낸다. 6초 안 결과 + 나머지는 뒤에서.
  async function startJob(job: string, shown: Shown[]) {
    const claim = await svc("app_tg_send_claim", { p_job: job });
    if (!claim || claim.ok !== true) {
      for (const s of shown) if (s.status === "sending") { s.status = "skipped"; s.reason = "TG_NOT_CONNECTED"; }
      throw new Refusal(409, String(claim?.reason) === "NOT_ALLOWED" ? "NOT_ALLOWED" : "TG_NOT_CONNECTED");
    }
    const items: Item[] = Array.isArray(claim.items) ? claim.items : [];
    let finished = false;
    const attached: TgFile[] = Array.isArray(claim.files) ? claim.files : [];
    const ws = String(claim.workspace_id || "");
    const run = sendJob(job, ws, String(claim.text || ""), claim.session_ct, items, shown, attached)
      // 대화에서 올린 사본은 보내기가 끝나면(됐든 안 됐든) 드라이브 휴지통으로.
      .finally(() => files.discard(ws, attached.filter((f) => f.src === "temp").map((f) => f.id)))
      .catch(() => log("tg_send_job_failed"))
      .finally(() => { finished = true; });
    waitUntil(run);
    await Promise.race([run, sleep(TG_SEND_LIMITS.answerMs)]);
    return { job_id: job, done: finished, recipients: shown.map((s) => ({ ...s })) };
  }

  // ---------------------------------------------------------------- TGSEND2: 초안·확인 ----
  const TO_ENTRY = (v: unknown) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return false;
    const k = Object.keys(v as object);
    const o = v as Record<string, unknown>;
    return k.length === 1 && ((k[0] === "contact_id" && typeof o.contact_id === "string" && UUID.test(o.contact_id)) ||
      (k[0] === "candidate_user_id" && typeof o.candidate_user_id === "string" && TG_ID.test(o.candidate_user_id)));
  };

  const fileRefusal = (e: unknown) => {
    const code = e instanceof FileRefusal ? e.code : "UPSTREAM_UNAVAILABLE";
    return new Refusal(STATUS_OF[code] ?? 503, code);
  };
  // 초안: DB가 받는 곳 확인·등급·해시·상한(같은 열쇠) → 서버 키로 초안 받는 사람을 텔레그램에서 다시 확인(이름만) → 미리 보기 채움.
  // 텔레그램 확인이 안 되면(연결 오류) 초안은 그대로 두고 checked=false — 보낼 때 다시 확인한다. 사람이 없어졌으면 초안을 안 보냄으로.
  async function mcpPrepare(token: string, args: Record<string, unknown>) {
    const keys = Object.keys(args).sort();
    const text = args.text ?? (args.files === undefined ? undefined : ""), to = args.to;
    if (keys.some((k) => !["files", "text", "to"].includes(k)) || typeof text !== "string" || (!text.trim() && args.files === undefined) || [...text].length > TG_SEND_LIMITS.textChars ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text) || !Array.isArray(to) || to.length < 1 ||
        to.length > TG_SEND_LIMITS.recipients || !to.every(TO_ENTRY)) {
      throw new Refusal(400, "BAD_INPUT");
    }
    let asks: FileAsk[] | null = null;
    if (args.files !== undefined) {
      try { asks = parseFileAsks(args.files); } catch (e) { throw fileRefusal(e); }
      if (!asks) throw new Refusal(400, "BAD_INPUT");
    }
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    // DB에는 첨부 개수만 준다. 이름·크기·md5는 아래에서 서버 키로만 채운다.
    const db = await userRpc(token, "app_mcp_write", {
      p_tool: "web2_tg_send_prepare", p_args: { ...(text.trim() ? { text } : {}), to, ...(asks ? { file_count: asks.length } : {}) },
    });
    const r = db?.result || {};
    const draft = String(r.draft_id || "");
    if (!UUID.test(draft) || !HASH.test(String(r.content_hash || ""))) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    const made: string[] = []; // 이번에 드라이브에 올린 사본(초안을 버리면 함께 치움)
    let ws = "";
    const cancel = async () => {
      await userRpc(token, "app_mcp_write", { p_tool: "web2_tg_send_cancel", p_args: { draft_id: draft } }).catch(() => null);
      await files.discard(ws, made);
    };
    // 단체방 초안인지는 DB가 준 받는 곳 종류로 먼저 안다 — 아래 어느 갈래에서 멈추든 방·인원수를 확인하지 못한 단체방 초안은 남기지 않는다.
    const groupDraft = Array.isArray(r.recipients) && r.recipients.some((x: Record<string, unknown>) => x?.peer_kind === "chat" || x?.peer_kind === "channel");
    // 여기서부터 서버 키·드라이브·텔레그램.
    let opened: Record<string, unknown> | null = null;
    try {
      opened = await svc("app_tg_send_draft_open", { p_job: draft });
    } catch (e) {
      if (groupDraft) await cancel();
      throw e;
    }
    ws = String(opened?.workspace_id || "");
    const items: { item_id: string; peer_kind: string; peer_id: string; access_hash: string | null }[] = Array.isArray(opened?.items) ? opened.items : [];
    // 단체방 초안: DB가 방 하나만·사람과 섞지 않게 만든다. 어긋나면(DB가 달라짐) 보내지 않는 쪽으로 닫는다.
    const hasGroup = items.some((it) => it.peer_kind !== "user");
    if (hasGroup && (items.length !== 1 || !["chat", "channel"].includes(items[0].peer_kind) || r.confirm_level !== "strict")) {
      await cancel();
      throw new Refusal(400, "BAD_INPUT");
    }
    let previewText = String(r.preview_text || "");
    let checked = false;
    let key: Awaited<ReturnType<typeof keyOrFail>>;
    try {
      key = await keyOrFail();
    } catch (e) {
      if (hasGroup || groupDraft) await cancel();
      throw e;
    }
    const session = await unseal(key, "session", opened?.session_ct);
    if (!session) {
      if (UUID.test(ws)) await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
      await cancel();
      throw new Refusal(409, "TG_NOT_CONNECTED");
    }
    let contentHash = String(r.content_hash), recipients = r.recipients;
    if (asks) {
      try {
        if (!UUID.test(ws)) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
        const list = await files.prepare(ws, asks, made);
        const put = await svc("app_tg_send_files_put", { p_job: draft, p_files: list });
        if (!HASH.test(String(put?.content_hash || "")) || typeof put.preview_text !== "string") throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
        contentHash = put.content_hash;
        previewText = put.preview_text;
        if (Array.isArray(put.recipients)) recipients = put.recipients;
        // 앞서 안 보낸 초안에 남은 사본 치우기(DB가 이 작업공간 것만 한 번 알려 줌).
        const stale = (Array.isArray(put.stale) ? put.stale : []).filter((v: unknown) => typeof v === "string").slice(0, 50);
        if (stale.length) waitUntil(files.discard(ws, stale));
      } catch (e) {
        await cancel();
        throw e instanceof FileRefusal ? fileRefusal(e) : e;
      }
    }
    let client: TgClient | null = null;
    const rows: { item_id: string; tg_name: string; member_count?: number; is_admin?: boolean; slow_mode?: boolean }[] = [];
    try {
      client = await deps.connect(session, creds());
      for (const it of items) {
        if (it.peer_kind !== "user") {
          // 방 이름·지금 인원수는 텔레그램에서 읽은 값만 미리 보기에 넣는다(확인 화면이 이 값을 보여 준다).
          const g = await client.getGroup(it.peer_kind as "chat" | "channel", String(it.peer_id), it.access_hash);
          // 인원수는 1명 이상으로 읽혀야 한다(내가 든 방이므로 0은 못 읽은 것으로 본다).
          if (!g || g.id !== String(it.peer_id) || g.kind !== it.peer_kind || g.members == null || g.members < 1) {
            await cancel();
            throw new Refusal(409, "GONE");
          }
          rows.push({ item_id: it.item_id, tg_name: clean(g.title, 128) || "?", member_count: Math.min(g.members, 9999999), is_admin: g.admin, slow_mode: g.slow });
          continue;
        }
        const user = await client.getUser(String(it.peer_id), it.access_hash);
        if (!user || user.deleted || String(user.id) !== String(it.peer_id) || user.bot) {
          await cancel();
          throw new Refusal(409, "GONE");
        }
        rows.push({ item_id: it.item_id, tg_name: personName(user).slice(0, 128) || "?" });
      }
      const put = await svc("app_tg_send_preview_put", { p_job: draft, p_preview: { recipients: rows, notified: false } });
      if (typeof put?.preview_text === "string") previewText = put.preview_text;
      checked = true;
    } catch (e) {
      // 단체방은 방·인원수를 확인해 미리 보기에 적지 못한 초안을 남기지 않는다(사람이 방 이름·인원을 보고 누르는 것이 조건) — 미리 보기 저장이 거절돼도 같다.
      if (e instanceof Refusal) {
        if (hasGroup) await cancel();
        throw e;
      }
      const name = tgErrorName(e);
      if (SESSION_DEAD.test(name)) {
        await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
        await cancel();
        throw new Refusal(409, "TG_NOT_CONNECTED");
      }
      if (hasGroup) await cancel();
      if (FLOOD.test(name)) throw new Refusal(429, "TG_BLOCKED", { wait_seconds: waitSeconds(e, name) });
      log(`tg_prepare_${name}`);
      if (hasGroup) throw GONE.test(name) ? new Refusal(409, "GONE") : new Refusal(502, "TG_ERROR", { detail: name });
    } finally {
      await close(client);
    }
    const strict = r.confirm_level === "strict";
    // 대화의 "예"로는 못 보내는 초안만 휴대폰 알림. 실패해도 초안은 그대로(화면을 열면 보인다).
    const notified = strict && await notifyPhones({ fetch: request, url: env.supabaseUrl, key: env.serviceKey, fcm: env.fcm, log }, ws, items.length, hasGroup);
    if (notified && checked) await svc("app_tg_send_preview_put", { p_job: draft, p_preview: { recipients: rows, notified } }).catch(() => null);
    return {
      ok: true, kind: "tg_send", action: "prepare", draft_id: draft, content_hash: contentHash, confirm_level: strict ? "strict" : "normal",
      expires_at: r.expires_at, checked, notified, preview_text: previewText,
      recipients: Array.isArray(recipients) ? recipients.map((x: Record<string, unknown>) => ({
        name: String(x.name || ""), id_tail: String(x.id_tail || ""), contact_id: typeof x.contact_id === "string" ? x.contact_id : null,
        status: String(x.status || ""), reason: typeof x.reason === "string" ? x.reason : null,
      })) : [],
      next: strict ? "app" : "chat",
    };
  }

  const confirmArgs = (args: Record<string, unknown>) => {
    const keys = Object.keys(args).sort();
    if (keys.join(",") !== "content_hash,draft_id" || typeof args.draft_id !== "string" || !UUID.test(args.draft_id) ||
        typeof args.content_hash !== "string" || !HASH.test(args.content_hash)) throw new Refusal(400, "BAD_INPUT");
    return { draft: args.draft_id, hash: args.content_hash };
  };
  const shownOf = (list: unknown): Shown[] => (Array.isArray(list) ? list : []).map((x: Record<string, unknown>) => ({
    item_id: String(x.item_id || ""), name: String(x.name || ""), username: typeof x.username === "string" ? x.username : null,
    status: String(x.status || "sending"), reason: typeof x.reason === "string" ? x.reason : null,
  }));

  // 대화 확인: DB가 보통 등급·10분·한 번만·해시를 확인하고 줄 세운다(엄격은 NEEDS_APP_CONFIRM). 그 뒤 1단계와 같이 잡고 보낸다.
  async function mcpConfirm(token: string, args: Record<string, unknown>) {
    const { draft, hash } = confirmArgs(args);
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    const db = await userRpc(token, "app_mcp_write", { p_tool: "web2_tg_send_confirm", p_args: { draft_id: draft, content_hash: hash } });
    const job = String(db?.result?.job_id || "");
    if (!UUID.test(job)) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    return { ok: true, kind: "tg_send", action: "send", confirm_via: "chat", ...(await startJob(job, shownOf(db?.result?.recipients))) };
  }

  // 화면 확인('보낼 글 확인' [보내기]): 일반 로그인(①에서 위임 열쇠 401)만. DB 화면 함수도 위임 열쇠를 거절한다(두 겹).
  async function appConfirm(token: string, args: Record<string, unknown>) {
    const { draft, hash } = confirmArgs(args);
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    const db = await userRpc(token, "app_tg_send_app_confirm", { p_job: draft, p_hash: hash });
    if (!db || db.ok !== true) throw new Refusal(409, String(db?.reason) === "DRAFT_EXPIRED" ? "DRAFT_EXPIRED" : "NOT_FOUND");
    const job = String(db.job_id || "");
    if (!UUID.test(job)) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    return { ok: true, kind: "tg_send", action: "send", confirm_via: "app", ...(await startJob(job, shownOf(db.recipients))) };
  }

  // 주소록 [+ 사람](설계 3.5): 일반 로그인을 확인한 사용자의 연결로 찾는다. 글을 보내지 않고, 넣기는 화면이 DB 함수(app_tg_contact_app_add)로 따로 한다.
  async function appFind(userId: string, args: Record<string, unknown>) {
    const query = clean(args.query, 64);
    if (Object.keys(args).join(",") !== "query" || typeof args.query !== "string" || !query || /[\u0000-\u001f\u007f]/.test(args.query)) throw new Refusal(400, "BAD_INPUT");
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    const opened = await svc("app_tg_app_find_open", { p_user: userId });
    const ws = String(opened?.workspace_id || "");
    if (!UUID.test(ws)) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    const session = await unseal(await keyOrFail(), "session", opened?.session_ct);
    if (!session) {
      await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
      throw new Refusal(409, "TG_NOT_CONNECTED");
    }
    const found = await findPeople(ws, session, query, (rows) => svc("app_tg_app_candidates_put", { p_user: userId, p_rows: rows }));
    return { ok: true, candidates: found.candidates };
  }

  // 주소록 [+ 단체방](설계 3.5·4절): 일반 로그인을 확인한 사용자의 연결로 내 대화 목록의 단체방만 찾는다(방송 채널·나간 방 제외, 전체 공개 찾기 없음).
  // 글을 보내지 않고, 넣기는 화면이 DB 함수(app_tg_contact_app_add_group)로 따로 한다. 찾는 말이 비면 최근 대화의 단체방.
  async function appFindGroups(userId: string, args: Record<string, unknown>) {
    if (Object.keys(args).join(",") !== "query" || typeof args.query !== "string" || /[\u0000-\u001f\u007f]/.test(args.query)) throw new Refusal(400, "BAD_INPUT");
    const query = clean(args.query, 64);
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    const opened = await svc("app_tg_app_groups_open", { p_user: userId });
    const ws = String(opened?.workspace_id || "");
    if (!UUID.test(ws)) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    const session = await unseal(await keyOrFail(), "session", opened?.session_ct);
    if (!session) {
      await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
      throw new Refusal(409, "TG_NOT_CONNECTED");
    }
    let client: TgClient | null = null;
    try {
      client = await connectWith(session);
      const rows = pickGroups(query, await client.groups(query)).map((g) => ({
        kind: g.kind, peer_id: g.id, access_hash: g.accessHash && /^-?[0-9]{1,19}$/.test(g.accessHash) ? g.accessHash : null,
        title: clean(g.title, 128), member_count: Number.isInteger(g.members) && (g.members as number) >= 0 ? Math.min(g.members as number, 9999999) : null,
      }));
      await svc("app_tg_app_groups_put", { p_user: userId, p_rows: rows });
      // 이름이 같은 방이 여럿이어도 줄마다 따로 보인다(인원수·종류로 가려 고름). 서버 전용 칸(access_hash)은 싣지 않는다.
      return { ok: true, groups: rows.map((g) => ({ kind: g.kind, peer_id: g.peer_id, title: g.title, member_count: g.member_count })) };
    } catch (e) {
      const r = tgRefusal(e);
      if (r.code === "TG_NOT_CONNECTED") await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
      throw r;
    } finally {
      await close(client);
    }
  }

  // 주소록 [텔레그램 연락처 모두 가져오기] 미리 보기(설계 3.6): 일반 로그인을 확인한 사용자의 연결로 연락처를 읽어 서버 전용 함수에 넘기고 **숫자만** 돌려준다.
  // 이름·번호는 답에도 기록에도 싣지 않는다. 저장은 사람이 숫자를 보고 누른 뒤 화면이 DB 함수(app_tg_contact_app_import)로 따로 한다. 아무 글도 보내지 않는다.
  async function appImportPreview(userId: string, args: Record<string, unknown>) {
    if (Object.keys(args).length) throw new Refusal(400, "BAD_INPUT");
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    const opened = await svc("app_tg_app_import_open", { p_user: userId }); // 횟수 상한은 여기서(텔레그램을 부르기 전)
    const ws = String(opened?.workspace_id || ""), id = String(opened?.import_id || "");
    if (!UUID.test(ws) || !UUID.test(id)) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    const c = await readContacts(ws, opened?.session_ct, (rows) => svc("app_tg_app_import_put", { p_user: userId, p_import: id, p_rows: rows }));
    const n = (v: unknown) => { if (!Number.isInteger(v) || (v as number) < 0) throw new Refusal(503, "UPSTREAM_UNAVAILABLE"); return v as number; };
    return {
      ok: true, import_id: UUID.test(String(c?.import_id || "")) ? String(c.import_id) : null,
      total: n(c?.total), already: n(c?.already), trashed: n(c?.trashed), unnamed: n(c?.unnamed), fresh: n(c?.fresh), room: n(c?.room), max: n(c?.max),
    };
  }
  // 연락처 읽기 한 벌(단추 미리 보기·저절로 넣기가 함께 씀): 연결 → 목록 → 거르기(importRows) → 서버 전용 함수(put). 끊긴 연결은 여기서 표시한다. 다시 부르지 않는다.
  // deno-lint-ignore no-explicit-any
  async function readContacts(ws: string, sessionCt: unknown, put: (rows: unknown[]) => Promise<any>) {
    const session = await unseal(await keyOrFail(), "session", sessionCt);
    if (!session) {
      await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
      throw new Refusal(409, "TG_NOT_CONNECTED");
    }
    let client: TgClient | null = null;
    try {
      client = await connectWith(session);
      const list = await client.contactList();
      if (!list) throw new Refusal(502, "TG_NO_LIST");
      const rows = importRows(list);
      if (rows.length > TG_SEND_LIMITS.importPeople) throw new Refusal(413, "LIST_TOO_BIG");
      return await put(rows);
    } catch (e) {
      const r = tgRefusal(e);
      if (r.code === "TG_NOT_CONNECTED") await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
      throw r;
    } finally {
      await close(client);
    }
  }

  // 예약(설계 3.7): 차례인 작업공간을 DB가 하나씩 정해 준다. 여는 순간 '오늘 해 봄'이 적히므로 실패해도 다음 날까지 다시 부르지 않는다.
  // 답·기록에는 몇 곳을 봤는지와 코드만(이름·번호·작업공간 없음).
  async function contactsTick(given: string | null) {
    if (!(await cronKeyMatches(given, { sb: env.supabaseUrl, serviceKey: env.serviceKey, doFetch: request, log }, TICK_KEY_NAME))) throw new Refusal(401, "NOT_ALLOWED");
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    await keyOrFail(); // 준비가 안 됐으면 오늘 몫을 쓰지 않는다
    let checked = 0, failed = 0;
    while (checked < TG_SEND_LIMITS.autoRuns) {
      const opened = await svc("app_tg_app_auto_open", {});
      const run = String(opened?.run_id || ""), ws = String(opened?.workspace_id || "");
      if (!UUID.test(run) || !UUID.test(ws)) break;
      checked++;
      try {
        await readContacts(ws, opened.session_ct, (rows) => svc("app_tg_app_auto_put", { p_run: run, p_rows: rows }));
      } catch (e) {
        failed++;
        log(`tg_contacts_auto_${e instanceof Refusal ? e.code : "ERROR"}`);
      }
    }
    return { ok: true, checked, failed };
  }

  // 확인 칸의 그림 작은 보기: 같은 로그인으로 읽히는(주인 읽기 정책) 열린 초안의 첨부 자리 번호만 받는다 — 파일 id는 요청에서 받지 않는다.
  async function appFile(token: string, args: Record<string, unknown>) {
    const at = args.index;
    if (Object.keys(args).sort().join(",") !== "draft_id,index" || typeof args.draft_id !== "string" || !UUID.test(args.draft_id) ||
        typeof at !== "number" || !Number.isInteger(at) || at < 0 || at >= TG_FILE_LIMITS.files) throw new Refusal(400, "BAD_INPUT");
    const res = await request(`${env.supabaseUrl}/rest/v1/app_tg_sends?id=eq.${args.draft_id}&status=eq.draft&select=workspace_id,files&limit=1`, {
      headers: { apikey: env.anonKey, Authorization: `Bearer ${token}` }, redirect: "error",
    }).catch(() => null);
    if (!res?.ok) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
    const rows = await res.json().catch(() => null);
    const row = Array.isArray(rows) ? rows[0] : null;
    const file = Array.isArray(row?.files) ? row.files[at] : null;
    if (!UUID.test(String(row?.workspace_id || "")) || typeof file?.id !== "string" || !PHOTO_IMAGE.test(String(file.mime || ""))) throw new Refusal(404, "FILE_NOT_FOUND");
    try {
      return await drivePhoto(file.id, file.mime, "small", row.workspace_id);
    } catch (e) {
      throw e instanceof PhotoError && e.status === 404 ? new Refusal(404, "FILE_NOT_FOUND") : new Refusal(503, "UPSTREAM_UNAVAILABLE");
    }
  }

  async function sendJob(job: string, ws: string, text: string, sessionCt: unknown, items: Item[], shown: Shown[], attached: TgFile[]) {
    const mark = (item: Item, status: string, reason: string | null, detail: string | null = null) => {
      const s = shown.find((x) => (x.item_id ? x.item_id === item.item_id : x.user_id === item.user_id));
      if (s) { s.status = status; s.reason = reason; if (detail && attached.length) s.detail = detail; }
    };
    const stop = async (reason: string) => {
      await svc("app_tg_send_finish", { p_job: job, p_status: "stopped", p_reason: reason }).catch(() => log("tg_send_finish_failed"));
      const left = reason === "TG_NOT_CONNECTED" || reason === "INTERRUPTED" ? reason : "STOPPED";
      for (const s of shown) if (s.status === "sending") { s.status = "skipped"; s.reason = left; }
    };
    // 단체방: 한 일에 방 하나뿐(DB가 정함). 어긋나거나 초안 때 인원수를 못 읽으면 텔레그램에 연결하지 않고 멈춘다.
    const isGroup = (it: Item) => (it.peer_kind ?? "user") !== "user";
    const base = new Map<string, number>(); // 단체방 줄 → 초안 때(사람이 본) 인원수
    if (items.some(isGroup)) {
      const rows = items.length === 1 && ["chat", "channel"].includes(String(items[0].peer_kind))
        ? await svc("app_tg_send_group_base", { p_job: job }).catch(() => null) : null;
      for (const x of Array.isArray(rows) ? rows : []) if (Number.isInteger(x?.member_count) && x.member_count >= 1) base.set(String(x.item_id), x.member_count);
      if (!items.every((it) => base.has(it.item_id))) {
        await stop("ERROR");
        return;
      }
    }
    const key = await sessionKeyOf(env.sessionKey);
    const session = key ? await unseal(key, "session", sessionCt) : null;
    if (!session) {
      if (key) await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
      await stop("TG_NOT_CONNECTED");
      return;
    }
    let client: TgClient | null = null;
    try {
      try {
        client = await deps.connect(session, creds());
      } catch (e) {
        const name = tgErrorName(e);
        const diag = tgConnectDiag(e);
        log(`tg_connect_${name}${diag ? ` ${diag}` : ""}`);
        if (SESSION_DEAD.test(name)) {
          await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
          await stop("TG_NOT_CONNECTED");
        } else await stop("ERROR");
        return;
      }
      // 첨부: 모두 같은 파일인지 확인하고 모두 올린 뒤에만 첫 사람에게 보낸다(여기서 실패하면 아무에게도 가지 않음).
      let media: { as: TgFile["as"]; ref: unknown }[] = [];
      if (attached.length) {
        try {
          media = await loadFiles(client, ws, attached);
        } catch (e) {
          const name = e instanceof FileRefusal ? e.code : tgErrorName(e);
          log(`tg_file_${name}`);
          if (!(e instanceof FileRefusal) && SESSION_DEAD.test(name)) {
            await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
            await stop("TG_NOT_CONNECTED");
            return;
          }
          const blocked = !(e instanceof FileRefusal) && FLOOD.test(name);
          const detail = e instanceof FileRefusal ? name : `FILE_${name}`.slice(0, 64);
          for (const item of items) {
            await svc("app_tg_send_item_done", { p_item: item.item_id, p_status: "skipped", p_reason: "STOPPED", p_detail: detail, p_message_id: null });
            mark(item, "skipped", "STOPPED", detail);
          }
          await stop(blocked ? "TG_BLOCKED" : "ERROR");
          return;
        }
      }
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        let went = 0, sending = false; // 이 사람에게 이미 간 통 수, 지금 보내는 요청 안인지
        if (i > 0) await sleep(TG_SEND_LIMITS.gapMs + Math.floor(random() * TG_SEND_LIMITS.jitterMs));
        let status = "failed", reason: string | null = null, detail: string | null = null, messageId: number | null = null;
        try {
          // 보내기 직전 텔레그램에서 다시 확인: 같은 id·지운 계정 아님·봇 아님. 단체방은 같은 방·보낼 수 있는 방·인원이 크게 늘지 않음.
          let user: TgPeer | null = null;
          if (isGroup(item)) {
            const g = await client.getGroup(item.peer_kind as "chat" | "channel", item.user_id, item.access_hash);
            if (!g || g.members == null || g.members < 1) reason = "GONE";
            else if (g.id !== item.user_id || g.kind !== item.peer_kind) reason = "CHANGED";
            else if (g.members > Math.floor((base.get(item.item_id) ?? -1) * TG_SEND_LIMITS.groupGrowth)) { reason = "CHANGED"; detail = "CHANGED_GROUP"; }
            else user = g;
          } else {
            const u = await client.getUser(item.user_id, item.access_hash);
            if (!u || u.deleted) reason = "GONE";
            else if (String(u.id) !== item.user_id) reason = "CHANGED";
            else if (u.bot) { reason = "ERROR"; detail = "USER_IS_BOT"; }
            else user = u;
          }
          if (user) {
            for (const step of stepsFor(text, media)) {
              if (went > 0) await sleep(TG_SEND_LIMITS.stepGapMs);
              sending = true;
              const id = await step(client, user);
              sending = false;
              messageId ??= id;
              went++;
            }
            status = "sent";
          }
        } catch (e) {
          const name = tgErrorName(e);
          // 첨부 보내기에서만: 일부만 갔거나(PARTIAL_) 텔레그램이 답하지 않아 갔는지 모르면(UNCERTAIN) 그대로 적는다.
          const unsure = attached.length > 0 && sending && typeof (e as { errorMessage?: unknown } | null)?.errorMessage !== "string";
          const told = `${went > 0 ? "PARTIAL_" : ""}${unsure ? "UNCERTAIN" : name}`.slice(0, 64);
          if (unsure || (went > 0 && SESSION_DEAD.test(name))) {
            await svc("app_tg_send_item_done", { p_item: item.item_id, p_status: "failed", p_reason: "ERROR", p_detail: told, p_message_id: null });
            mark(item, "failed", "ERROR", told);
            if (unsure) {
              await stop("ERROR");
              return;
            }
          }
          if (SESSION_DEAD.test(name)) {
            await svc("app_tg_send_session_lost", { p_workspace: ws }).catch(() => null);
            await stop("TG_NOT_CONNECTED");
            return;
          }
          if (FLOOD.test(name)) {
            await svc("app_tg_send_item_done", { p_item: item.item_id, p_status: "failed", p_reason: "TG_BLOCKED", p_detail: told, p_message_id: null });
            mark(item, "failed", "TG_BLOCKED", told);
            await stop("TG_BLOCKED");
            return;
          }
          reason = PRIVACY.test(name) ? "PRIVACY" : GONE.test(name) ? "GONE" : "ERROR";
          detail = told;
          messageId = null;
        }
        await svc("app_tg_send_item_done", {
          p_item: item.item_id, p_status: status, p_reason: status === "sent" ? null : reason,
          p_detail: status === "sent" ? null : detail, p_message_id: status === "sent" ? Math.max(0, Number(messageId) || 0) : null,
        });
        mark(item, status, status === "sent" ? null : reason, status === "sent" ? null : detail);
      }
      await svc("app_tg_send_finish", { p_job: job, p_status: "done", p_reason: null });
    } catch {
      // 기록 실패 등: 남은 사람은 보내지 않고 멈춘다(자동 다시 보내기 없음).
      log("tg_send_record_failed");
      await stop("ERROR");
    } finally {
      await close(client);
    }
  }
  async function loadFiles(client: TgClient, ws: string, attached: TgFile[]) {
    const token = await files.open(ws);
    for (const f of attached) if (!(await files.same(f, token))) throw new FileRefusal("CHANGED_FILE");
    const out: { as: TgFile["as"]; ref: unknown }[] = [];
    for (const f of attached) {
      out.push({ as: f.as, ref: await client.uploadMedia({ name: f.name, mime: f.mime, size: f.size, photo: f.as === "photo" }, files.parts(f, token)) });
    }
    return out;
  }
  // 한 사람에게 보낼 통들: (긴 글) → 사진 묶음 → 파일 묶음. 짧은 글은 첫 묶음의 설명으로. 첨부가 없으면 글 한 통(1단계와 같음).
  function stepsFor(text: string, media: { as: TgFile["as"]; ref: unknown }[]) {
    const steps: ((c: TgClient, u: TgPeer) => Promise<number>)[] = [];
    const groups = (["photo", "file"] as const).map((as) => media.filter((m) => m.as === as).map((m) => m.ref)).filter((g) => g.length);
    const asCaption = groups.length > 0 && [...text].length <= TG_FILE_LIMITS.captionChars;
    if (!asCaption) steps.push((c, u) => c.send(u, text, randomId()));
    groups.forEach((g, i) => steps.push((c, u) => c.sendMedia(u, g, asCaption && i === 0 ? text : "", g.map(() => randomId()))));
    return steps;
  }
  const randomId = () => {
    const b = crypto.getRandomValues(new Uint8Array(8));
    let v = 0n;
    for (const x of b) v = (v << 8n) | BigInt(x);
    return BigInt.asIntN(64, v);
  };

  // ---------------------------------------------------------------- 화면 길: 연결·끊기 ----
  async function status(userId: string) {
    const s = await svc("app_tg_send_session_get", { p_user: userId });
    if (!s || s.allowed !== true) throw new Refusal(403, "NOT_ALLOWED");
    return {
      ok: true, status: String(s.status || "off"), display_name: typeof s.display_name === "string" ? s.display_name : null,
      connected_at: typeof s.connected_at === "string" ? s.connected_at : null, ready: ready(),
    };
  }
  async function finishConnect(userId: string, client: TgClient, me: TgUser, key: CryptoKey) {
    if (!me || !TG_ID.test(String(me.id))) throw new Refusal(502, "TG_ERROR", { detail: "NO_USER" });
    const ct = await seal(key, "session", client.save());
    const name = personName(me);
    const saved = await svc("app_tg_send_connect", { p_user: userId, p_session_ct: ct, p_tg_user_id: String(me.id), p_display_name: name });
    return { ok: true, status: "connected", display_name: name, connected_at: saved?.connected_at ?? null };
  }
  async function loginStart(userId: string, args: Record<string, unknown>) {
    const raw = typeof args.phone === "string" ? args.phone.replace(/[\s()-]/g, "") : "";
    if (Object.keys(args).join(",") !== "phone" || !/^\+?[1-9][0-9]{6,14}$/.test(raw)) throw new Refusal(400, "BAD_PHONE");
    const phone = raw.startsWith("+") ? raw : `+${raw}`;
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    const key = await keyOrFail();
    await svc("app_tg_send_login_start", { p_user: userId });
    let client: TgClient | null = null;
    try {
      client = await connectWith("");
      const hash = await client.sendCode(phone);
      const pending = await seal(key, "pending", JSON.stringify({ s: client.save(), p: phone, h: String(hash || "") }));
      await svc("app_tg_send_login_pending", { p_user: userId, p_status: "pending_code", p_pending_ct: pending });
      return { ok: true, status: "pending_code" };
    } catch (e) {
      throw loginRefusal(e);
    } finally {
      await close(client);
    }
  }
  async function pendingOf(userId: string, want: string, key: CryptoKey) {
    const s = await svc("app_tg_send_session_get", { p_user: userId });
    if (!s || s.allowed !== true) throw new Refusal(403, "NOT_ALLOWED");
    if (s.status !== want) throw new Refusal(409, "LOGIN_EXPIRED");
    const plain = await unseal(key, "pending", s.pending_ct);
    let p: { s?: unknown; p?: unknown; h?: unknown } | null = null;
    try { p = plain ? JSON.parse(plain) : null; } catch { p = null; }
    if (!p || typeof p.s !== "string" || typeof p.p !== "string" || typeof p.h !== "string") throw new Refusal(409, "LOGIN_EXPIRED");
    return { session: p.s, phone: p.p, hash: p.h };
  }
  async function loginCode(userId: string, args: Record<string, unknown>) {
    const code = typeof args.code === "string" ? args.code.replace(/\s/g, "") : "";
    if (Object.keys(args).join(",") !== "code" || !/^[0-9]{4,8}$/.test(code)) throw new Refusal(400, "BAD_CODE");
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    const key = await keyOrFail();
    const p = await pendingOf(userId, "pending_code", key);
    let client: TgClient | null = null;
    try {
      client = await connectWith(p.session);
      try {
        const me = await client.signIn(p.phone, p.hash, code);
        return await finishConnect(userId, client, me, key);
      } catch (e) {
        if (tgErrorName(e) !== "SESSION_PASSWORD_NEEDED") throw e;
        const pending = await seal(key, "pending", JSON.stringify({ s: client.save(), p: p.phone, h: p.hash }));
        await svc("app_tg_send_login_pending", { p_user: userId, p_status: "pending_password", p_pending_ct: pending });
        return { ok: true, status: "pending_password" };
      }
    } catch (e) {
      throw loginRefusal(e);
    } finally {
      await close(client);
    }
  }
  async function loginPassword(userId: string, args: Record<string, unknown>) {
    const password = args.password;
    if (Object.keys(args).join(",") !== "password" || typeof password !== "string" || !password || password.length > 256) {
      throw new Refusal(400, "BAD_PASSWORD");
    }
    if (!ready()) throw new Refusal(503, "TG_NOT_READY");
    const key = await keyOrFail();
    const p = await pendingOf(userId, "pending_password", key);
    let client: TgClient | null = null;
    try {
      client = await connectWith(p.session);
      const me = await client.checkPassword(password);
      return await finishConnect(userId, client, me, key);
    } catch (e) {
      throw loginRefusal(e);
    } finally {
      await close(client);
    }
  }
  async function disconnect(userId: string) {
    const s = await svc("app_tg_send_session_get", { p_user: userId });
    if (!s || s.allowed !== true) throw new Refusal(403, "NOT_ALLOWED");
    // 텔레그램 쪽 세션도 끊는다('기기' 목록에서 'WORK ON+ 서버'가 사라짐). 실패해도 우리 쪽은 끊는다.
    if (s.status === "connected" && ready()) {
      const key = await sessionKeyOf(env.sessionKey);
      const session = key ? await unseal(key, "session", s.session_ct) : null;
      if (session) {
        let client: TgClient | null = null;
        try {
          client = await deps.connect(session, creds());
          await client.logOut();
        } catch (e) {
          log(`tg_logout_${tgErrorName(e)}`);
        } finally {
          await close(client);
        }
      }
    }
    await svc("app_tg_send_disconnect", { p_user: userId });
    return { ok: true, status: "off" };
  }
  function loginRefusal(e: unknown): Refusal {
    if (e instanceof Refusal) return e;
    const name = tgErrorName(e);
    if (FLOOD.test(name)) return new Refusal(429, "TG_BLOCKED", { wait_seconds: waitSeconds(e, name) });
    if (/^PHONE_NUMBER_(INVALID|UNOCCUPIED)$/.test(name)) return new Refusal(400, "BAD_PHONE");
    if (/^PHONE_CODE_(INVALID|EMPTY)$/.test(name)) return new Refusal(400, "BAD_CODE");
    if (name === "PHONE_CODE_EXPIRED") return new Refusal(409, "CODE_EXPIRED");
    if (name === "PASSWORD_HASH_INVALID") return new Refusal(400, "BAD_PASSWORD");
    log(`tg_login_${name}`);
    return new Refusal(502, "TG_ERROR", { detail: name });
  }

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" },
      });
    }
    const action = new URL(req.url).searchParams.get("action") || "";
    const mcp = MCP_ACTIONS.has(action);
    if (req.method !== "POST") return json({ ok: false, code: "BAD_INPUT" }, 405);
    try {
      if (!env.supabaseUrl || !env.anonKey) throw new Refusal(503, "UPSTREAM_UNAVAILABLE");
      if (action === TICK_ACTION) return json(await contactsTick(req.headers.get(TICK_HEADER)));
      const match = BEARER.exec(req.headers.get("Authorization") || "");
      if (!match) throw new Refusal(401, "NOT_ALLOWED");
      const token = match[1];
      // ① 열쇠 확인(몸통은 그 뒤에만 읽는다).
      const userId = mcp ? await verifyDelegated(token) : await verifyLogin(token);
      if (!mcp && !SCREEN_ACTIONS.has(action)) throw new Refusal(404, "NOT_FOUND"); // 모르는 길도 로그인부터 본다(비로그인은 늘 401)
      if (action === "mcp-send") throw new Refusal(410, "USE_PREPARE"); // 닫은 옛 길: 초안(mcp-prepare)부터
      const text = await readCapped(req, action === "mcp-prepare" ? TG_FILE_LIMITS.bodyBytes : TG_SEND_LIMITS.bodyBytes).catch(() => null);
      if (text === null) throw new Refusal(413, "BAD_INPUT");
      let args: unknown = {};
      if (text.trim()) {
        try { args = JSON.parse(text); } catch { throw new Refusal(400, "BAD_INPUT"); }
      }
      if (!args || typeof args !== "object" || Array.isArray(args)) throw new Refusal(400, "BAD_INPUT");
      const a = args as Record<string, unknown>;
      if (action === "mcp-find") return json({ ok: true, result: await mcpFind(token, a) });
      if (action === "mcp-prepare") return json({ ok: true, result: await mcpPrepare(token, a) });
      if (action === "mcp-confirm") return json({ ok: true, result: await mcpConfirm(token, a) });
      if (action === "app-confirm") return json(await appConfirm(token, a));
      if (action === "app-file") return await appFile(token, a);
      if (action === "app-find") return json(await appFind(userId, a));
      if (action === "app-find-groups") return json(await appFindGroups(userId, a));
      if (action === "app-import-preview") return json(await appImportPreview(userId, a));
      if (action === "status") return json(await status(userId));
      if (action === "login-start") return json(await loginStart(userId, a));
      if (action === "login-code") return json(await loginCode(userId, a));
      if (action === "login-password") return json(await loginPassword(userId, a));
      return json(await disconnect(userId));
    } catch (e) {
      const r = e instanceof Refusal ? e : new Refusal(500, "UPSTREAM_UNAVAILABLE");
      if (!(e instanceof Refusal)) log("tg_send_internal");
      return refuse(r);
    }
  };
}
