// 텔레그램 봇 core(TGBOT PR3, 설계 docs/design/tg-bot-commands.md 4·5·10절, 약속 docs/design/tg-bot-build.md 3절).
// 문지기(웹훅 비밀 머리글·1:1 방·보낸 이 = 방 = 묶인 값·받은 묶음 번호 한 번)·위임 열쇠(OAuth PKCE, 짝짓기 코드, 줄 잠금 회전)·
// 보내기(나누기·단추·[열기]·[되돌리기])·단추 열쇠·기다리는 답·예약(tick)을 맡는다.
//
// 지키는 것(설계 10절, 보안 검토 반영):
// - 서버 키는 봇 상태를 다루는 서버 전용 DB 함수(SERVER_FNS 고정 목록)와 구글 연결 읽기(SERVICE_READS, 문지기 통과 뒤)에만 쓴다.
//   기록은 늘 그 사용자의 위임 열쇠로 기존 읽기 함수와 app_mcp_write만 부른다(tests/tg-bot-core.test.mjs 정적 시험).
// - 접근 열쇠는 저장하지 않는다(요청 안에서만). 갱신 열쇠는 AES-256-GCM 암호문만 DB에(열쇠 TG_BOT_SESSION_KEY — tg-send와 다른 열쇠,
//   덧붙임 자료 = 작업공간 + 용도). 갱신은 줄 잠금을 잡은 요청 하나만, 새 값 저장까지 한 묶음. 안 되면 연결을 끄고 '다시 연결'.
// - 로그에는 단계 코드와 숫자만. 주소(봇 토큰이 들어 있다)·받은 몸통·텔레그램 답 원문·본문·이름·번호를 남기지 않는다.
// - AI를 부르지 않는다. 전달된 글·고친 글은 명령으로 풀지 않는다.
import { findTool, validateArguments, mapRpcFailure, dbToolName, scrub, CLOSED_TOOLS } from '../../mcp-read/core.mjs';
import { isDelegatedToken } from '../delegated-token-guard.mjs';

export const LIMITS = Object.freeze({
  webhookBytes: 256 * 1024, // 텔레그램 update 하나(글 4,096자 + 꾸밈 정보)보다 넉넉한 상한
  screenBytes: 4 * 1024,
  textChars: 4096,
  // DB는 단추·기다리는 답 자료를 jsonb 글자 길이 2,048바이트까지 받는다(jsonb 글자는 띄어쓰기가 붙어 JSON보다 길다) — 넉넉히 아래에서 자른다.
  buttonDataBytes: 1500,
  taskListBytes: 900, // 메시지 자리표는 1,024바이트(jsonb 글자)까지 — 할 일 번호 목록은 이보다 작을 때만 적는다
  expectInlineBytes: 1200, // 이보다 큰 기다리는 답 자료는 맡긴 글 표(64 KB)에 두고 번호만 싣는다
  buttonTtlMs: 10 * 60 * 1000,
  expectTtlMs: 10 * 60 * 1000,
  holdBytes: 48 * 1024, // DB 상한 65,536(jsonb 글자 길이)보다 넉넉히 작게
  tokenTimeoutMs: 10 * 1000, // 열쇠 갱신 요청은 10초 안에 답이 없으면 잠깐의 실패로 본다
  toolArgsBytes: 64 * 1024,
  fileBytes: 8 * 1024 * 1024,
  links: 20, // 전달된 글 하나에서 받는 주소 수
  linkChars: 2000,
});
export const SECRET_HEADER = 'X-Telegram-Bot-Api-Secret-Token';
export const TICK_HEADER = 'X-Tg-Bot-Tick';
// 서버 키로 부르는 DB 함수(고정 목록, 봇 상태만 다룬다 — 기록 표를 읽거나 쓰는 함수는 없다). 이름은 2-db 약속(docs/design/tg-bot-db.md).
export const SERVER_FNS = Object.freeze([
  'app_tg_bot_code_take', 'app_tg_bot_link_save', 'app_tg_bot_pair_claim', 'app_tg_bot_link_find', 'app_tg_bot_links_active',
  'app_tg_bot_key_take', 'app_tg_bot_key_save', 'app_tg_bot_key_release', 'app_tg_bot_key_broken',
  'app_tg_bot_update_claim', 'app_tg_bot_update_done', 'app_tg_bot_create_claim', 'app_tg_bot_create_release',
  'app_tg_bot_buttons_make', 'app_tg_bot_button_use', 'app_tg_bot_expect_set', 'app_tg_bot_expect_take', 'app_tg_bot_expect_clear',
  'app_tg_bot_hold_put', 'app_tg_bot_hold_take', 'app_tg_bot_message_save', 'app_tg_bot_message_find',
  'app_tg_bot_alerts_wake', // 6-alerts: 알림 장부에서 깰 시각이 된 작업공간 번호만(기록 표는 읽지 않는다)
]);
// 화면의 일반 로그인 열쇠를 그대로 실어 부르는 DB 함수(서버 키 아님. 주인·봇 줄 확인과 코드 만들기는 DB가 한다).
export const SCREEN_FNS = Object.freeze(['app_tg_bot_status', 'app_tg_bot_code_start', 'app_tg_bot_unlink']);
// ctx.serviceFetch가 서버 키로 읽을 수 있는 곳(GET만, 그 사용자·그 작업공간 한 줄만, DB 문지기를 지난 뒤에만 — 설계 10절 9·10번).
// 구글 연결(할 일·일정): tgb_google_gate(read)를 지난 요청에서, user_id(또는 id) = 이 연결의 사용자인 줄만.
export const SERVICE_READS = Object.freeze(['app_google_calendar_connections', 'app_profiles', 'public_policy_drive_config']);
// 드라이브 연결(파일 받기·올리기): 이 요청에서 tgb_library_* 도구가 문지기를 지나 ok였을 때만, workspace_id = 이 연결의 작업공간인 줄만.
export const DRIVE_READS = Object.freeze(['app_drive_connections', 'app_drive_connection_clients', 'app_drive_settings']);
// 표마다 읽을 수 있는 칸(select= 값 그대로). 지금 부르는 곳(google-api.mjs·files.mjs와 공용 열쇠 도우미)이 쓰는 것뿐이고, 그 밖의 칸·딸린 표는 거절한다.
export const SERVICE_SELECTS = Object.freeze({
  app_google_calendar_connections: Object.freeze(['user_id,access_token,refresh_token,token_expires_at', 'user_id,calendar_ids']),
  app_profiles: Object.freeze(['report_calendar:view_prefs->report_calendar']),
  public_policy_drive_config: Object.freeze(['google_client_id,google_client_secret']),
  app_drive_connections: Object.freeze(['google_refresh_token']),
  app_drive_connection_clients: Object.freeze(['oauth_client']),
  app_drive_settings: Object.freeze(['library_folder_id']),
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY_RE = /^[A-Za-z0-9_-]{16,64}$/;
// '가장 최근 할 일 목록'의 메시지 번호를 두는 자리(메시지 자리표의 0번 — 텔레그램 메시지 번호는 1부터라 겹치지 않는다).
const TASKS_LATEST = 0;
const TASKS_FRESH_MS = 24 * 60 * 60 * 1000; // 답장이 아닌 글은 하루 안에 온 목록만 본다(목록 단추의 수명과 같다)
const HOLD_KEY = '_hold'; // 기다리는 답 자료가 커서 맡긴 글 표에 둔 번호
// DB(app_tg_bot_buttons_make)가 받는 동작 이름 모양과 같다: 기능.동작 — 점 하나.
const ACTION_RE = /^[a-z][a-z0-9_]{0,30}\.[a-zA-Z][a-zA-Z0-9_]{0,30}$/;
// 봇이 위임 열쇠로 부르지 않는 도구: 파일 첨부·텔레그램 보내기 묶음(남에게 보내기는 만들지 않는다, build.md 4절).
const BLOCKED_TOOL = (tool) => !tool || tool.attach || tool.edge || tool.tgSend || tool.tgDb || !tool.rpc;
// 봇이 실제로 쓰는 도구만 연다(쓰지 않는 도구 — 원장 쓰기·통화 고치기·정리함 읽기·가족 줄 바꾸기 등 — 는 Edge에서도 닫는다. DB 문지기도 따로 막는다).
// 기능이 새 도구를 쓰려면 여기에 이름을 더한다(tests/tg-bot-core.test.mjs가 기능 파일의 도구 이름이 모두 여기에 있는지 본다).
export const BOT_TOOLS = Object.freeze([
  'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash', 'web2_work_line_add',
  'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_edit', 'web2_record_get',
  'web2_notes_search', 'web2_org_status', 'web2_project_status', 'web2_bargaining_cases', 'ledger_search', 'web2_day_get',
  'web2_family_list', 'web2_calls_list', 'web2_call_get', 'web2_recordings_list', 'web2_recording_get', 'web2_tg_search',
  'tgb_names_find', 'tgb_recent_targets', 'tgb_undo', 'tgb_google_gate',
  'tgb_alerts_get', 'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alerts_due', 'tgb_alert_mark', 'tgb_waiting_list', 'tgb_commitment_close', 'tgb_meeting_brief',
  'tgb_library_list', 'tgb_library_find', 'tgb_library_file', 'tgb_library_file_add', 'tgb_note_folders', 'tgb_notes_list', 'tgb_note_open',
  'tgb_reading_add', 'tgb_habits_week', 'tgb_habit_set', 'tgb_plants_list', 'tgb_plant_add', 'tgb_plant_record_add', 'tgb_report_add',
]);
// 봇 명령 '텔레'의 찾기(요청 #5557, 설계 docs/design/tg-search-d1.md 7절). AI 연결 도구에는 없고 봇의 이 길에만 있다.
// 글은 Supabase가 아니라 텔레그램 찾기 Worker에서 온다. DB 함수 app_mcp_tg_search는 문지기로만 부른다: 주인·끊김·영역 스위치·상한·호출 기록은 전과 같고,
// 기간을 자료가 없는 하루로 못 박아 옛 표의 글은 읽지 않는다. 문지기가 거절하면 Worker를 부르지 않는다.
const BOT_ONLY_TOOLS = Object.freeze({
  web2_tg_search: Object.freeze({ name: 'tg_search', dbName: 'web2_tg_search', rpc: 'app_mcp_tg_search', gate: Object.freeze({ from: '2000-01-01', to: '2000-01-01', limit: 1 }),
    inputSchema: { type: 'object', additionalProperties: false, required: ['query'], properties: { query: { type: 'string', minLength: 1, maxLength: 100 } } } }),
});
const TG_FIND_CODES = Object.freeze({ BAD_QUERY: 'SHORT_QUERY', DAY_FULL: 'RATE_LIMITED', UNAUTHORIZED: 'NOT_ALLOWED', NOT_READY: 'NOT_READY' });
// 첨부 길(basket-files)로 넘기는 도구도 쓰는 것만.
export const BOT_ATTACH_TOOLS = Object.freeze(['web2_attach_file']);

// ---- 작은 도구
const enc = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (text) => {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function sha256Hex(text) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(String(text))));
}
// 같은 시간 비교: 두 값의 SHA-256(64자)을 끝까지 비교한다(길이가 달라도 걸리는 시간이 같다).
export async function sameSecret(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || expected.length < 16) return false;
  const [a, b] = await Promise.all([sha256Hex(given), sha256Hex(expected)]);
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
const jsonRes = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
});
async function readCapped(req, max) {
  if (Number(req.headers.get('Content-Length') || 0) > max) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > max) { try { await reader.cancel(); } catch { /* 이미 끊김 */ } return null; }
    parts.push(chunk.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return new TextDecoder().decode(all);
}
const byteLength = (value) => enc.encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length;

// ---- 갱신 열쇠 암호문: tg-send/handler.ts와 같은 AES-256-GCM 모양(v1.<iv>.<암호문>). 열쇠는 TG_BOT_SESSION_KEY(tg-send 열쇠와 다른 값).
// 덧붙임 자료 = 작업공간 + 용도: 다른 작업공간 줄에 옮겨 붙인 암호문은 풀리지 않는다.
const aad = (scope) => enc.encode(`workonplus:tg-bot:${scope}:v1`);
export const refreshScope = (workspaceId) => `${workspaceId}:refresh`;
export async function sessionKeyOf(raw) {
  const text = String(raw || '').trim();
  let bytes = null;
  if (/^[0-9a-fA-F]{64}$/.test(text)) {
    bytes = new Uint8Array(32);
    for (let i = 0; i < 32; i++) bytes[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  } else if (/^[A-Za-z0-9+/_-]{43}={0,1}$/.test(text)) {
    try { bytes = unb64u(text.replace(/=+$/, '')); } catch { bytes = null; }
  }
  if (!bytes || bytes.length !== 32) return null;
  return await crypto.subtle.importKey('raw', bytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
export async function seal(key, purpose, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(purpose) }, key, enc.encode(plain)));
  return `v1.${b64u(iv)}.${b64u(ct)}`;
}
export async function unseal(key, purpose, text) {
  const m = /^v1\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{22,})$/.exec(String(text || ''));
  if (!m) return null;
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(m[1]), additionalData: aad(purpose) }, key, unb64u(m[2])));
  } catch {
    return null;
  }
}

// ---- 글 나누기(4,096자). commands.mjs의 splitText가 오면 그것을 쓰고, 없으면 줄 경계에서 자른다.
export function splitPlain(text, max = LIMITS.textChars) {
  const out = [];
  let rest = String(text ?? '');
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max / 2) cut = rest.lastIndexOf(' ', max);
    if (cut < max / 2) cut = max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n/, '');
  }
  if (rest.length || !out.length) out.push(rest);
  return out;
}

// ---- 텔레그램 메시지 → cmd 재료
function filesOf(message) {
  const files = [];
  const doc = message.document;
  if (doc && typeof doc.file_id === 'string') {
    files.push({ fileId: doc.file_id, name: String(doc.file_name || '파일'), mime: String(doc.mime_type || 'application/octet-stream'), size: Number(doc.file_size) || 0, kind: 'document' });
  }
  if (Array.isArray(message.photo) && message.photo.length) {
    const best = message.photo.reduce((a, b) => ((Number(b.file_size) || 0) >= (Number(a.file_size) || 0) ? b : a));
    if (best && typeof best.file_id === 'string') files.push({ fileId: best.file_id, name: '사진.jpg', mime: 'image/jpeg', size: Number(best.file_size) || 0, kind: 'photo' });
  }
  return files;
}
function forwardedOf(message) {
  const origin = message.forward_origin;
  if (!origin && !message.forward_date && !message.forward_from && !message.forward_sender_name && !message.forward_from_chat) return null;
  const user = (origin && origin.sender_user) || message.forward_from;
  const chat = (origin && (origin.sender_chat || origin.chat)) || message.forward_from_chat;
  const name = user ? [user.first_name, user.last_name].filter(Boolean).join(' ')
    : chat ? String(chat.title || '')
      : String((origin && origin.sender_user_name) || message.forward_sender_name || '');
  const at = Number((origin && origin.date) || message.forward_date) || 0;
  return { from: name.trim() || '이름 숨김', at: at ? new Date(at * 1000).toISOString() : null };
}

// 전달된 글의 링크만 뽑는다(글자로 보이는 주소·글자에 걸린 주소·미리보기 주소). 글·사진 설명의 순서대로, http·https만, 개수·길이 상한.
// 서버가 이 주소를 열지 않는다. 안쪽 주소 거절은 저장하는 기능(news-url.ts)과 DB가 한 번 더 본다.
export function linksOf(message) {
  const text = String(message.text ?? message.caption ?? '');
  const marks = message.text != null ? message.entities : message.caption_entities;
  const found = [];
  for (const m of (Array.isArray(marks) ? marks : []).slice(0, 200)) {
    if (m && m.type === 'text_link') found.push(m.url);
    else if (m && m.type === 'url' && Number.isInteger(m.offset) && Number.isInteger(m.length)) {
      const shown = text.slice(m.offset, m.offset + m.length);
      // 앞머리 없이 쓴 주소는 길이 있는 것만(텔레그램은 'a.md' 같은 글자도 주소로 표시한다).
      found.push(/^[a-z][a-z0-9+.-]*:/i.test(shown) ? shown : /^[^\s/]+\/\S/.test(shown) ? `https://${shown}` : null);
    }
  }
  found.push(message.link_preview_options && message.link_preview_options.url);
  const out = [];
  for (const raw of found) {
    if (typeof raw !== 'string' || raw.length > LIMITS.linkChars || !/^https?:\/\/[^\s\u0000-\u001f\u007f]+$/i.test(raw) || out.includes(raw)) continue;
    out.push(raw);
    if (out.length >= LIMITS.links) break;
  }
  return out;
}

const FAIL_TEXT = Object.freeze({
  LOCKED: '잠긴 기록이라 봇으로는 할 수 없어요.',
  CHANGED: '그사이 앱에서 바뀌었어요. 덮지 않았어요.',
  AMBIGUOUS: '같은 이름이 여럿이에요.',
  RATE_LIMITED: '잠깐만요. 너무 자주 불렀어요.',
  NOT_ALLOWED: '이 연결로는 할 수 없어요.',
  NOT_READY: '아직 준비 중인 기능이에요.',
  NOT_FOUND: '찾는 기록이 없어요.',
  TOO_LATE: '시간이 지나 되돌릴 수 없어요. 앱에서 해 주세요.',
  AREA_OFF: '앱 설정에서 이 영역이 꺼져 있어요.',
  WRITE_OFF: '아직 켜지지 않았어요(쓰기가 꺼져 있어요).',
  BAD_INPUT: '글 모양이 맞지 않아요(너무 길거나 쓸 수 없는 글자).',
  DISCONNECTED: '연결이 끊겼어요. 앱 설정에서 다시 연결하세요.',
  UNKNOWN: '확인 못 했어요. 저장됐는지 앱에서 확인하세요.',
});
export const failText = (code) => FAIL_TEXT[code] || FAIL_TEXT.UNKNOWN;

// ---- 되돌리기가 잠깐 안 됐을 때(요청: 다시 누를 수 있게). 답을 못 받은 것은 '저장됐는지'가 아니라 '되돌렸는지'로 말한다.
export const UNDO_TEXT = Object.freeze({
  done: '되돌렸어요.',
  unsure: '되돌렸는지 확인하지 못했어요. 다시 눌러 주세요.',
  rate: '잠깐만요. 너무 자주 불렀어요. 조금 뒤에 다시 눌러 주세요.',
  check: '되돌렸는지 확인하지 못했어요. 앱에서 확인해 주세요.',
});
// [다시 되돌리기]를 붙인 답. 단추는 다른 단추와 같은 길(서버에 해시로, 한 번 쓰기, 10분)이고, 되돌릴 수 있는 시간은 DB가 정한 그대로다.
// textNoButtons = 단추를 만들지 못했을 때 대신 보낼 글(없는 단추를 누르라고 하지 않는다).
export const undoRetry = (text, action, data) => ({
  text, textNoButtons: UNDO_TEXT.check, buttons: [[{ label: '다시 되돌리기', action, data }]],
});
// 지금 기록이 남아 있는지 읽어 본다(읽기 도구가 있는 종류만). 'gone'(없음 = 휴지통) · 'there' · 'unknown'(못 읽음·읽을 수 없는 종류).
// 노트와 빠른 메모는 앱에서 서로 바뀔 수 있어, 둘 다 없을 때만 없다고 본다.
const UNDO_READ_KINDS = Object.freeze({ note: ['note', 'update'], update: ['update', 'note'], org_record: ['org_record'], business_record: ['business_record'] });
async function recordState(ctx, args) {
  const kinds = Object.hasOwn(UNDO_READ_KINDS, args.kind) ? UNDO_READ_KINDS[args.kind] : null;
  if (!kinds || !UUID.test(String(args.id || ''))) return 'unknown';
  for (const kind of kinds) {
    const got = await ctx.tool('web2_record_get', { kind, id: args.id });
    if (got.ok || got.code === 'LOCKED') return 'there';
    if (got.code !== 'NOT_FOUND') return 'unknown';
  }
  return 'gone';
}

// PKCE 확인 값: state마다 서버 비밀값에서 다시 만들어 낸다(저장하지 않는다). 암호화 열쇠와는 다른 쓰임으로 갈라 쓴다.
export async function pkceVerifier(rawKey, state) {
  const seed = await crypto.subtle.digest('SHA-256', enc.encode(`workonplus:tg-bot:pkce:v1:${String(rawKey || '').trim()}`));
  const key = await crypto.subtle.importKey('raw', seed, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(String(state)))));
}

// 로그에 실을 수 있는 값: 숫자와 짧은 고정 낱말만(주소·본문·이름·번호가 섞여 들어가지 못하게 여기서 거른다).
export function safeDetail(detail) {
  const out = {};
  for (const [k, v] of Object.entries(detail && typeof detail === 'object' ? detail : {})) {
    if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 100000) out[k] = v;
    else if (typeof v === 'string' && /^[A-Za-z][A-Za-z0-9_.]{0,40}$/.test(v)) out[k] = v;
  }
  return out;
}

// 앱에서 봇을 연결하는 장(설정 › 텔레그램 봇 연결). 잠김 안내의 [앱에서 열기]와 동의 뒤 되돌아가는 주소가 함께 쓴다.
const BOT_PLACE = '?view=settings&pane=tgbot';
// env: { supabaseUrl, anonKey, serviceKey, botToken, webhookSecret, sessionKey, tickSecret, oauthClientId, oauthClientSecret, botUsername, appUrl, functionUrl }
// commands: { parseMessage, splitText? }(commands.mjs), features: registry의 FEATURES, engine: { runTick, tickFailed? }(alert-engine.mjs, 없으면 null)
// waitUntil: 200을 먼저 돌려주고 뒤에서 처리하게 하는 길(없으면 그 자리에서 기다린다).
/** @param {any} deps — Edge(Deno) 형 검사용. 값은 아래에서 하나씩 확인한다. */
export function createTgBot({ env, fetchImpl = fetch, now = () => new Date(), features = [], commands = {}, engine = null, tickKeyOk = null, log: rawLog = () => {}, waitUntil = null, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), random = (n) => crypto.getRandomValues(new Uint8Array(n)) }) {
  const sb = String(env.supabaseUrl || '').replace(/\/+$/, '');
  const appBase = String(env.appUrl || 'https://bokdoong.com/work/app/');
  const functionUrl = String(env.functionUrl || `${sb}/functions/v1/tg-bot`);
  const redirectUri = `${functionUrl}?action=oauth-callback`;
  const log = (code, detail) => { try { rawLog(String(code).replace(/[^a-z0-9_]/gi, '').slice(0, 40), safeDetail(detail)); } catch { /* 로그 실패는 무시 */ } };
  const newKey = (bytes = 16) => b64u(random(bytes));
  const split = (text) => {
    try {
      const parts = typeof commands.splitText === 'function' ? commands.splitText(text, LIMITS.textChars) : null;
      if (Array.isArray(parts) && parts.length && parts.every((p) => typeof p === 'string' && p.length > 0 && p.length <= LIMITS.textChars)) return parts;
    } catch { /* 아래 기본 나누기 */ }
    return splitPlain(text);
  };

  // 명령·동작 표(고정). 같은 이름이 두 기능에 있으면 먼저 온 것만 쓴다.
  const commandTable = new Map();
  const actionTable = new Map();
  const answerTable = new Map(); // 기다리는 답 동작 → 이 글이 그 답인지(명령 이름과 같은 낱말일 때만 묻는다)
  for (const feature of features) {
    for (const [name, def] of Object.entries((feature && feature.commands) || {})) if (!commandTable.has(name) && def && typeof def.run === 'function') commandTable.set(name, def);
    for (const [name, fn] of Object.entries((feature && feature.actions) || {})) if (!actionTable.has(name) && typeof fn === 'function') actionTable.set(name, fn);
    for (const [name, fn] of Object.entries((feature && feature.answers) || {})) if (!answerTable.has(name) && typeof fn === 'function') answerTable.set(name, fn);
  }

  const lockedSeen = new Set(); // 자동 잠금 안내를 보낸 묶음 번호(최근 500개)
  // 사진 여러 장을 한꺼번에 보내면 텔레그램은 메시지를 따로따로 보낸다(같은 묶음 표시). 그 묶음은 차례로 처리하고,
  // 둘째 장부터는 새 물음을 쌓지 않고 첫 물음을 고쳐 쓴다(물음은 한 번). 묶음 표시와 봇 메시지 번호만 이 실행 환경 안에서 잠깐 기억한다.
  const albums = new Map(); // 묶음 표시 → { chain: Promise, askId: 봇이 보낸 물음 메시지 번호 }
  function albumOf(id) {
    if (typeof id !== 'string' || !/^[0-9A-Za-z_-]{1,64}$/.test(id)) return null;
    if (!albums.has(id)) {
      albums.set(id, { chain: Promise.resolve(), askId: null });
      if (albums.size > 200) albums.delete(albums.keys().next().value);
    }
    return albums.get(id);
  }
  const ready = () => Boolean(env.serviceKey && env.botToken && String(env.webhookSecret || '').length >= 16 && env.sessionKey && env.oauthClientId && /^https:\/\//.test(sb));
  const botName = () => (/^[A-Za-z0-9_]{3,40}$/.test(String(env.botUsername || '')) ? String(env.botUsername) : null);

  // ---- 봇 상태(서버 키). SERVER_FNS에 적힌 함수만 부를 수 있다. 답은 { status, … } — 모르는 답은 실패로 본다.
  async function db(name, args) {
    if (!SERVER_FNS.includes(name)) throw new Error('server_fn_not_allowed');
    const res = await fetchImpl(`${sb}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {}),
    });
    if (!res.ok) { try { await res.body?.cancel(); } catch { /* 무시 */ } throw new Error('server_fn_failed'); }
    const data = await res.json().catch(() => null);
    if (data === null || typeof data !== 'object') throw new Error('server_fn_bad_answer');
    return data;
  }
  const dbQuiet = async (name, args) => { try { return await db(name, args); } catch { log('db_failed', { fn: name }); return { status: 'ERROR' }; } };

  // ---- 위임 열쇠
  async function tokenRequest(form) {
    const body = new URLSearchParams({ ...form, client_id: env.oauthClientId });
    if (env.oauthClientSecret) body.set('client_secret', env.oauthClientSecret);
    let res;
    try {
      res = await fetchImpl(`${sb}/auth/v1/oauth/token`, {
        method: 'POST', headers: { apikey: env.anonKey, 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString(),
        signal: AbortSignal.timeout(LIMITS.tokenTimeoutMs),
      });
    } catch {
      return { ok: false, final: false };
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || typeof data.access_token !== 'string' || typeof data.refresh_token !== 'string') {
      // 4xx(갱신 열쇠가 버려짐·끊김)는 다시 해도 안 된다. 5xx·연결 실패, 그리고 '너무 자주'(429)·시간 넘김(408)은 잠깐의 문제로 본다
      // — 횟수 상한에 걸렸다고 연결을 비우면 안 된다.
      return { ok: false, final: res.status >= 400 && res.status < 500 && res.status !== 429 && res.status !== 408 };
    }
    return { ok: true, access: data.access_token, refresh: data.refresh_token };
  }
  async function verifyDelegated(token, userId) {
    if (!isDelegatedToken(token)) return false;
    try {
      const res = await fetchImpl(`${sb}/auth/v1/oauth/userinfo`, { headers: { apikey: env.anonKey, Authorization: `Bearer ${token}` } });
      if (!res.ok) return false;
      const info = await res.json().catch(() => null);
      return Boolean(info && typeof info.sub === 'string' && info.sub === userId);
    } catch {
      return false;
    }
  }
  // 이 요청에서 쓸 접근 열쇠를 얻는다. 저장하지 않으므로 요청마다 한 번 갱신한다.
  // 줄 잠금을 잡은 요청 하나만 갱신하고(겹치면 갱신 열쇠가 버려져 세션이 통째로 끊긴다), 새 갱신 열쇠 저장까지 끝내야 잠금이 풀린다.
  async function accessFor(ws) {
    const key = await sessionKeyOf(env.sessionKey);
    if (!key) return { ok: false, code: 'NOT_READY' };
    for (let attempt = 0; attempt < 40; attempt++) {
      let lock;
      try { lock = await db('app_tg_bot_key_take', { p_workspace_id: ws }); } catch { return { ok: false, code: 'UNKNOWN' }; }
      if (lock.status === 'BUSY') { await sleep(300); continue; }
      if (lock.status !== 'ok' || typeof lock.refresh_ct !== 'string' || typeof lock.lock !== 'string') return { ok: false, code: 'DISCONNECTED' };
      const held = { p_workspace_id: ws, p_lock: lock.lock };
      const refresh = await unseal(key, refreshScope(ws), lock.refresh_ct);
      if (!refresh) { await dbQuiet('app_tg_bot_key_broken', { p_workspace_id: ws }); log('refresh_unreadable'); return { ok: false, code: 'DISCONNECTED' }; }
      const got = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh });
      if (!got.ok) {
        // Auth가 거절(4xx) = 갱신 열쇠가 더는 안 듣는다 → 열쇠 줄을 비우고 '다시 연결'. 잠깐의 통신 실패면 값은 그대로 두고 놓는다.
        if (got.final) { await dbQuiet('app_tg_bot_key_broken', { p_workspace_id: ws }); log('refresh_refused'); return { ok: false, code: 'DISCONNECTED' }; }
        await dbQuiet('app_tg_bot_key_release', held);
        log('refresh_unavailable');
        return { ok: false, code: 'UNKNOWN' };
      }
      const ct = await seal(key, refreshScope(ws), got.refresh);
      let saved = { status: 'ERROR' };
      for (let i = 0; i < 3 && saved.status === 'ERROR'; i++) {
        saved = await dbQuiet('app_tg_bot_key_save', { ...held, p_refresh_ct: ct });
        if (saved.status === 'ERROR') await sleep(200);
      }
      if (saved.status !== 'ok') {
        // 새 갱신 열쇠를 저장하지 못했다(잡은 것을 잃었거나 DB가 안 닿음) = 옛 값으로는 다시 못 쓴다.
        // 조용히 망가진 채 두지 않고 열쇠 줄을 비운다(다시 연결). 이번 요청도 이 접근 열쇠를 쓰지 않는다.
        await dbQuiet('app_tg_bot_key_broken', { p_workspace_id: ws });
        log('refresh_save_failed');
        return { ok: false, code: 'DISCONNECTED' };
      }
      return { ok: true, token: got.access };
    }
    return { ok: false, code: 'UNKNOWN' };
  }

  // ---- ctx.tool: 위임 열쇠로 기존 읽기 함수와 app_mcp_write만. 허용 도구·상한·영역·끊기는 DB 문지기가 본다.
  function makeCalls(link) {
    const state = { stopped: false, access: null, googleGate: null, gateRead: null, libraryOk: false };
    async function token() {
      if (state.stopped) return { ok: false, code: 'DISCONNECTED' };
      if (!state.access) {
        const got = await accessFor(link.workspace_id);
        if (!got.ok) { if (got.code === 'DISCONNECTED') state.stopped = true; return got; }
        state.access = got.token;
      }
      return { ok: true, token: state.access };
    }
    const userHeaders = (t) => ({ apikey: env.anonKey, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });
    async function tool(name, args = {}) {
      try {
        if (typeof name !== 'string' || CLOSED_TOOLS.includes(name) || !BOT_TOOLS.includes(name)) return { ok: false, code: 'NOT_ALLOWED' };
        const input = args && typeof args === 'object' && !Array.isArray(args) ? args : null;
        if (!input || byteLength(input) > LIMITS.toolArgsBytes) return { ok: false, code: 'BAD_INPUT' };
        let rpc; let body; let write;
        if (/^tgb_[a-z0-9_]{1,40}$/.test(name)) {
          // 봇 전용 도구(build.md 2절): 모두 쓰기 입구 하나로.
          rpc = 'app_mcp_write'; write = true; body = { p_tool: name, p_args: input };
        } else {
          const def = Object.hasOwn(BOT_ONLY_TOOLS, name) ? BOT_ONLY_TOOLS[name] : findTool(name);
          if (BLOCKED_TOOL(def)) return { ok: false, code: 'NOT_ALLOWED' };
          if (validateArguments(def, input)) return { ok: false, code: 'BAD_INPUT' };
          rpc = def.rpc; write = def.write === true;
          if (write) body = { p_tool: dbToolName(def), p_args: input };
          else {
            body = {};
            for (const [k, v] of Object.entries({ ...(def.defaults || {}), ...input, ...(def.gate || {}) })) body[`p_${k}`] = typeof v === 'string' ? v.trim() : v;
          }
        }
        if (!/^app_mcp_[a-z0-9_]{1,60}$/.test(rpc)) return { ok: false, code: 'NOT_ALLOWED' };
        // 구글 읽기 문지기는 한 메시지에 한 번만 센다(모듈과 serviceFetch가 따로 불러도 통과 결과를 그 메시지 동안 다시 쓴다).
        const gateRead = name === 'tgb_google_gate' && input.mode === 'read' && Object.keys(input).length === 1;
        if (gateRead && state.gateRead) return state.gateRead;
        const access = await token();
        if (!access.ok) return { ok: false, code: access.code };
        let res;
        try {
          res = await fetchImpl(`${sb}/rest/v1/rpc/${rpc}`, { method: 'POST', headers: userHeaders(access.token), body: JSON.stringify(body) });
        } catch {
          return { ok: false, code: 'UNKNOWN' };
        }
        const payload = await res.json().catch(() => null);
        if (!res.ok) {
          const message = String((payload && payload.message) || '');
          if (/TOO_LATE/.test(message)) return { ok: false, code: 'TOO_LATE' };
          if (/NOT_READY/.test(message) && !/LEDGER_NOT_READY/.test(message)) return { ok: false, code: 'NOT_READY' };
          const [code] = mapRpcFailure(res.status, payload);
          if (code === 'DISCONNECTED') { state.stopped = true; log('gate_disconnected'); }
          return { ok: false, code: code === 'UPSTREAM_UNAVAILABLE' ? 'UNKNOWN' : code };
        }
        if (name === 'web2_tg_search') return await tgFind(String(input.query).trim(), access.token);
        const data = write && payload && typeof payload.result === 'object' && payload.result && !Array.isArray(payload.records) ? payload.result : payload;
        const out = { ok: true, data: scrub(data) };
        if (gateRead) state.gateRead = out;
        if (/^tgb_library_[a-z_]+$/.test(name)) state.libraryOk = true;
        return out;
      } catch {
        return { ok: false, code: 'UNKNOWN' };
      }
    }
    // 텔레그램 찾기 Worker(cloudflare/tg-search): 봇의 위임 열쇠를 그대로 보내고, Worker가 서명·만료·주인·봇 연결 번호를 다시 확인한다. 따로 두는 비밀값은 없다.
    async function tgFind(query, token) {
      if (!/^https:\/\/[a-z0-9.-]+$/.test(String(env.tgSearchUrl || ''))) return { ok: false, code: 'NOT_READY' };
      let res;
      try {
        res = await fetchImpl(`${env.tgSearchUrl}/find`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, limit: 8 }), redirect: 'error', signal: AbortSignal.timeout(LIMITS.tokenTimeoutMs) });
      } catch { return { ok: false, code: 'UNKNOWN' }; }
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload || !Array.isArray(payload.items)) return { ok: false, code: TG_FIND_CODES[payload && payload.error] || 'UNKNOWN' };
      return { ok: true, data: scrub({ records: payload.items, truncated: payload.more === true || payload.total > payload.items.length }) };
    }
    // 노트에 파일 붙이기: 같은 위임 열쇠를 basket-files의 첨부 길에 넘긴다(그 함수가 열쇠·문지기·드라이브를 다시 확인한다 — mcp-read와 같은 길).
    async function attach(name, args = {}) {
      try {
        const def = findTool(name);
        if (!def || !def.attach || !BOT_ATTACH_TOOLS.includes(dbToolName(def))) return { ok: false, code: 'NOT_ALLOWED' };
        const access = await token();
        if (!access.ok) return { ok: false, code: access.code };
        const res = await fetchImpl(`${sb}/functions/v1/basket-files?action=mcp-attach`, { method: 'POST', headers: userHeaders(access.token), body: JSON.stringify({ tool: dbToolName(def), arguments: args }) });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload || payload.ok !== true) {
          const [code] = mapRpcFailure(res.status === 401 ? 403 : res.status, { message: String((payload && payload.code) || '') });
          return { ok: false, code: code === 'UPSTREAM_UNAVAILABLE' ? 'UNKNOWN' : code };
        }
        // 붙인 파일 번호·이름(payload.file)도 함께 준다.
        const file = payload.file && typeof payload.file === 'object' ? { file: payload.file } : {};
        return { ok: true, data: scrub({ ...(payload.result || {}), ...file }) };
      } catch {
        return { ok: false, code: 'UNKNOWN' };
      }
    }
    // 서버 키 읽기(google-api.mjs·files.mjs만): DB 문지기를 지난 뒤에만, GET만, 정한 표의 그 사용자·그 작업공간 한 줄만.
    async function serviceFetch(path, init = {}) {
      const refuse = (status) => new Response(JSON.stringify({ message: 'NOT_ALLOWED' }), { status, headers: { 'Content-Type': 'application/json' } });
      const m = /^\/rest\/v1\/([a-z_]{3,60})\?([A-Za-z0-9=&_.,>():*%-]{1,400})$/.exec(String(path || ''));
      if (!m || String((init && init.method) || 'GET').toUpperCase() !== 'GET') return refuse(403);
      const has = (pair) => m[2].split('&').includes(pair);
      // or=·and= 같은 묶음 조건은 받지 않는다(한 줄 조건을 넓히지 못하게).
      if (/(^|&)(or|and|not\.[a-z]+)=/.test(m[2])) return refuse(403);
      const picks = m[2].split('&').filter((p) => p.startsWith('select='));
      if (picks.length !== 1 || !Object.hasOwn(SERVICE_SELECTS, m[1]) || !SERVICE_SELECTS[m[1]].includes(picks[0].slice(7))) return refuse(403);
      if (DRIVE_READS.includes(m[1])) {
        if (!has(`workspace_id=eq.${link.workspace_id}`) || !state.libraryOk) return refuse(403);
      } else if (SERVICE_READS.includes(m[1])) {
        const own = m[1] === 'public_policy_drive_config' ? has('id=eq.1') : has(`user_id=eq.${link.user_id}`) || has(`id=eq.${link.user_id}`);
        if (!own) return refuse(403);
        if (m[1] === 'public_policy_drive_config' && state.libraryOk) {
          // 드라이브 길에서 읽는 앱 값: 자료실 도구가 이미 문지기를 지났다.
        } else {
          if (state.googleGate === null) {
            const gate = await tool('tgb_google_gate', { mode: 'read' });
            state.googleGate = Boolean(gate.ok && gate.data && gate.data.user_id === link.user_id);
          }
          if (!state.googleGate) return refuse(403);
        }
      } else return refuse(403);
      return await fetchImpl(`${sb}${m[0]}`, { method: 'GET', headers: { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}`, Accept: 'application/json' } });
    }
    return { tool, attach, serviceFetch, stopped: () => state.stopped };
  }

  // ---- 텔레그램 API. 주소에 봇 토큰이 들어 있으므로 주소·답 원문은 어디에도 남기지 않는다(오류 이름만).
  async function tg(method, body, form = null) {
    try {
      const res = await fetchImpl(`https://api.telegram.org/bot${env.botToken}/${method}`, form
        ? { method: 'POST', body: form }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.ok !== true) { log('tg_failed', { method, status: res.status }); return null; }
      return data.result ?? true;
    } catch {
      log('tg_failed', { method });
      return null;
    }
  }
  async function fileOf(fileId, maxBytes = LIMITS.fileBytes) {
    const max = Math.min(Number(maxBytes) || LIMITS.fileBytes, LIMITS.fileBytes);
    if (typeof fileId !== 'string' || !/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) return { ok: false, code: 'BAD_INPUT' };
    const info = await tg('getFile', { file_id: fileId });
    if (!info || typeof info.file_path !== 'string' || !/^[A-Za-z0-9_./-]{1,200}$/.test(info.file_path) || info.file_path.includes('..')) return { ok: false, code: 'UNKNOWN' };
    if ((Number(info.file_size) || 0) > max) return { ok: false, code: 'TOO_LARGE' };
    try {
      const res = await fetchImpl(`https://api.telegram.org/file/bot${env.botToken}/${info.file_path}`);
      if (!res.ok || !res.body) return { ok: false, code: 'UNKNOWN' };
      const reader = res.body.getReader();
      const parts = [];
      let size = 0;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > max) { try { await reader.cancel(); } catch { /* 무시 */ } return { ok: false, code: 'TOO_LARGE' }; }
        parts.push(chunk.value);
      }
      const bytes = new Uint8Array(size);
      let at = 0;
      for (const part of parts) { bytes.set(part, at); at += part.length; }
      return { ok: true, bytes, name: info.file_path.split('/').pop() || '파일', mime: res.headers.get('Content-Type') || 'application/octet-stream' };
    } catch {
      return { ok: false, code: 'UNKNOWN' };
    }
  }

  // ---- 답 보내기
  function appUrl(path = '') {
    try {
      const url = new URL(String(path || ''), appBase);
      return url.origin === new URL(appBase).origin ? url.href : appBase;
    } catch {
      return appBase;
    }
  }
  const safeUrl = (value) => { try { const u = new URL(String(value)); return u.protocol === 'https:' ? u.href : null; } catch { return null; } };
  // 단추: 텔레그램에는 뜻 없는 한 번 쓰는 값만 보내고, 동작·자료·만료는 서버 표에 둔다(누른 사람의 작업공간으로만 찾는다).
  async function keyboardOf(ws, reply) {
    const rows = [];
    const made = [];
    const all = (Array.isArray(reply.buttons) ? reply.buttons.slice(0, 12) : []).map((row) => (Array.isArray(row) ? row : [row]));
    const record = reply.record && typeof reply.record === 'object' ? reply.record : null;
    if (record) {
      const extra = [];
      const url = safeUrl(record.url);
      if (url) extra.push({ label: '열기', url });
      const undo = record.undo;
      if (undo && typeof undo.tool === 'string') extra.push({ label: '되돌리기', action: 'core.undo', data: { tool: undo.tool, args: undo.args || {} } });
      else if (undo && typeof undo.action === 'string') extra.push({ label: '되돌리기', action: undo.action, data: undo.data || {} });
      if (extra.length) all.push(extra);
    }
    for (const row of all) {
      const line = [];
      for (const cell of row.slice(0, 8)) {
        if (!cell || typeof cell.label !== 'string' || !cell.label.trim()) continue;
        const text = cell.label.trim().slice(0, 40);
        if (cell.url) { const url = safeUrl(cell.url); if (url) line.push({ text, url }); continue; }
        if (typeof cell.action !== 'string' || !ACTION_RE.test(cell.action)) continue;
        const data = cell.data && typeof cell.data === 'object' ? cell.data : {};
        if (byteLength(data) > LIMITS.buttonDataBytes) { log('button_too_large'); continue; }
        const key = newKey();
        const ttl = Number.isInteger(cell.ttl) && cell.ttl > 0 ? Math.min(cell.ttl, 86400) : Math.round(LIMITS.buttonTtlMs / 1000);
        made.push({ key_hash: await sha256Hex(key), action: cell.action, data, reuse: cell.reuse === true, ttl_seconds: ttl });
        line.push({ text, callback_data: key });
      }
      if (line.length) rows.push(line);
    }
    if (made.length) {
      const saved = await db('app_tg_bot_buttons_make', { p_workspace_id: ws, p_buttons: made.slice(0, 40) });
      if (saved.status !== 'ok') throw new Error('buttons_refused');
    }
    return rows.length ? { inline_keyboard: rows } : null;
  }
  // target: { chatId, editMessageId?, userMessageId? }. 보낸 수를 돌려준다.
  async function deliver(link, target, reply) {
    if (!reply) return 0;
    if (Array.isArray(reply)) { let n = 0; for (const one of reply.slice(0, 10)) n += await deliver(link, target, one); return n; }
    if (typeof reply !== 'object') return 0;
    const ws = link.workspace_id;
    let markup = null;
    let unmade = false;
    // 다시 누를 단추가 꼭 있어야 하는 답(textNoButtons)은 잠깐 쉬고 한 번 더 만들어 본다.
    for (let i = 0; i < (reply.textNoButtons ? 2 : 1); i++) {
      if (i) await sleep(500);
      try { markup = await keyboardOf(ws, reply); unmade = false; break; } catch { unmade = true; log('buttons_failed'); }
    }
    let lastId = null;
    let sent = 0;
    const said = unmade && typeof reply.textNoButtons === 'string' ? reply.textNoButtons : reply.text;
    const text = typeof said === 'string' ? said : '';
    if (!markup && Array.isArray(reply.keyboard)) {
      // 입력칸 아래 단추 줄: 누르면 그 낱말이 글로 온다(보통 명령과 같은 길로 처리된다).
      const rows = reply.keyboard.slice(0, 4).map((row) => (Array.isArray(row) ? row : []).filter((t) => typeof t === 'string' && t.trim()).slice(0, 6).map((t) => ({ text: t.trim().slice(0, 20) }))).filter((row) => row.length);
      if (rows.length) markup = { keyboard: rows, resize_keyboard: true, is_persistent: true };
    }
    if (reply.edit === true && target.editMessageId && text) {
      const edited = await tg('editMessageText', { chat_id: target.chatId, message_id: target.editMessageId, text: split(text)[0], ...(markup ? { reply_markup: markup } : {}) });
      if (edited) { lastId = target.editMessageId; sent += 1; }
    } else if (text) {
      const parts = split(text);
      for (let i = 0; i < parts.length; i++) {
        const last = i === parts.length - 1;
        const message = await tg('sendMessage', { chat_id: target.chatId, text: parts[i], link_preview_options: { is_disabled: true }, ...(last && markup ? { reply_markup: markup } : {}) });
        if (!message) break;
        sent += 1;
        if (last) lastId = message.message_id;
      }
    }
    const doc = reply.document;
    if (doc && doc.bytes instanceof Uint8Array && doc.bytes.length <= 50 * 1024 * 1024) {
      const form = new FormData();
      form.set('chat_id', String(target.chatId));
      form.set('document', new Blob([doc.bytes], { type: String(doc.mime || 'application/octet-stream') }), String(doc.name || '파일').replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 120));
      if (await tg('sendDocument', null, form)) sent += 1;
    }
    if (lastId) target.lastMessageId = lastId;
    const record = reply.record && typeof reply.record === 'object' ? reply.record : null;
    if (record && lastId && typeof record.kind === 'string' && typeof record.id === 'string') {
      // 답장 대상·고친 글 대상은 이 서버 표로만 찾는다(메시지 번호 → 기록 종류·ID·판. 글은 담지 않는다).
      const slot = { kind: record.kind, id: record.id, version: record.version == null ? null : String(record.version), day: record.day || null };
      await dbQuiet('app_tg_bot_message_save', { p_workspace_id: ws, p_message_id: lastId, p_record: slot });
      for (const id of [target.userMessageId, target.repliedMessageId]) if (Number.isSafeInteger(id)) await dbQuiet('app_tg_bot_message_save', { p_workspace_id: ws, p_message_id: id, p_record: slot });
    }
    if (lastId) await taskListSave(ws, lastId, reply, record);
    if (reply.expect === null) {
      // 기다리던 답 비우기(기능이 "이제 안 기다린다"고 할 때).
      await dbQuiet('app_tg_bot_expect_clear', { p_workspace_id: ws });
    } else if (reply.expect && typeof reply.expect.action === 'string' && ACTION_RE.test(reply.expect.action)) {
      let data = reply.expect.data && typeof reply.expect.data === 'object' ? reply.expect.data : {};
      const max = Math.round(LIMITS.expectTtlMs / 1000);
      const ttl = Number.isInteger(reply.expect.ttl) && reply.expect.ttl > 0 ? Math.min(reply.expect.ttl, max) : max;
      // 기다리는 답 자리는 작다(DB 2,048바이트). 전달한 글·사진 묶음처럼 큰 자료는 맡긴 글 표에 두고 그 번호만 싣는다.
      if (byteLength(data) > LIMITS.expectInlineBytes) {
        const hold = await holdPut(ws, data);
        data = hold ? { [HOLD_KEY]: hold } : null;
      }
      const set = data ? await dbQuiet('app_tg_bot_expect_set', { p_workspace_id: ws, p_action: reply.expect.action, p_data: data, p_ttl_seconds: ttl }) : { status: 'ERROR' };
      if (set.status !== 'ok') {
        // 맡기지 못했으면 고를 수 없다 — 조용히 넘어가지 않고 알린다(저장된 것은 없다).
        log('expect_save_failed');
        await tg('sendMessage', { chat_id: target.chatId, text: '지금은 맡아 둘 수 없어요(너무 크거나 잠깐의 문제). 저장하지 않았어요. 나눠서 다시 보내 주세요.' });
      }
    }
    return sent;
  }
  // ---- 할 일이 보인 봇 메시지(말로 옮기기·끝내기의 대상). 할 일 번호·딸린 알림 번호와 시각만 적고 제목은 적지 않는다.
  // reply.tasks = { list: [{ id, item?, hm? }], numbered?, more?, latest? }. latest: false면 답장으로만 찾는다.
  // 방금 만든 할 일(record.kind 'google_task')은 이미 적은 자리표를 그대로 쓴다(번호 없는 하나).
  async function taskListSave(ws, messageId, reply, record) {
    const one = record && record.kind === 'google_task';
    const t = !one && reply.tasks && Array.isArray(reply.tasks.list) && reply.tasks.list.length ? reply.tasks : null;
    if (!one && !t) return;
    if (one || t.latest !== false) {
      // 자리를 먼저 옮긴다: 목록을 못 적어도 옛 목록이 '가장 최근'으로 남지 않게(그때는 못 찾은 것으로 답한다).
      // 번호 없는 글(방금 만든 할 일 등)이면 번호 붙은 목록의 자리는 앞 것을 그대로 둔다.
      let numbered = messageId;
      if (one || t.numbered !== true) {
        const before = await dbQuiet('app_tg_bot_message_find', { p_workspace_id: ws, p_message_id: TASKS_LATEST });
        numbered = Number.isSafeInteger(before.record?.numbered) ? before.record.numbered : null;
      }
      await dbQuiet('app_tg_bot_message_save', { p_workspace_id: ws, p_message_id: TASKS_LATEST, p_record: { kind: 'task_latest', any: messageId, numbered } });
    }
    if (!t) return;
    const tasks = t.list.map((x) => ({ id: String(x.id), ...(x.item && x.hm ? { item: String(x.item), hm: String(x.hm) } : {}) }));
    const slot = { kind: 'task_list', tasks, numbered: t.numbered === true, more: Number(t.more) > 0 ? Number(t.more) : 0 };
    if (byteLength(slot) > LIMITS.taskListBytes) { log('task_list_too_large'); return; }
    await dbQuiet('app_tg_bot_message_save', { p_workspace_id: ws, p_message_id: messageId, p_record: slot });
  }
  // 어느 목록인가: 답장이면 그 메시지(자리표가 남은 30일), 아니면 하루 안에 온 가장 최근 것.
  // 번호나 '다'를 쓴 글은 번호가 붙은 가장 최근 목록을 본다(그 뒤에 번호 없는 할 일 하나가 와도 번호가 다른 할 일을 가리키지 않게).
  // 답: { failed } 지금 못 읽음 | { list: null } 없음 | { list }
  async function taskListFind(ws, message, word) {
    const find = (id) => dbQuiet('app_tg_bot_message_find', { p_workspace_id: ws, p_message_id: id });
    const replied = message.reply_to_message || message.external_reply || message.quote;
    let id = message.external_reply || message.quote ? null : message.reply_to_message?.message_id;
    if (!replied) {
      const latest = await find(TASKS_LATEST);
      if (latest.status === 'ERROR') return { failed: true };
      id = latest.record?.kind === 'task_latest' ? latest.record[word.numbers || word.all ? 'numbered' : 'any'] : null;
    }
    if (!Number.isSafeInteger(id) || id <= 0) return { list: null };
    const found = await find(id);
    if (found.status === 'ERROR') return { failed: true };
    const r = found.status === 'ok' && found.record && typeof found.record === 'object' ? found.record : null;
    // 나이는 서버 시각 둘로 잰다. 모르면 쓰지 않는다.
    if (!r || (!replied && !(Date.parse(found.now) - Date.parse(found.created_at) <= TASKS_FRESH_MS))) return { list: null };
    if (r.kind === 'google_task' && typeof r.id === 'string') return { list: { tasks: [{ id: r.id }], numbered: false, more: 0 } };
    return { list: r.kind === 'task_list' && Array.isArray(r.tasks) ? r : null };
  }
  const taskWordOf = (cmd) => {
    if (cmd.forwarded || cmd.files.length || typeof commands.parseTaskWord !== 'function' || !actionTable.has('google.taskWord')) return null;
    try { return commands.parseTaskWord(cmd.raw, now()); } catch { return null; }
  };
  async function runTaskWord(ctx, ws, message, cmd, word) {
    const { failed, list } = await taskListFind(ws, message, word);
    if (failed) return { text: '어느 할 일인지 지금은 확인하지 못했어요. 바뀐 것은 없어요. 잠시 뒤 다시 보내 주세요.' };
    if (list) return runAction(ctx, 'google.taskWord', { word, list });
    // 대상 목록이 없으면 보통 글로 다루고, 쓰는 법 한 줄만 덧붙인다.
    const asked = await runAction(ctx, 'records.ask', { input: cmd });
    return { ...asked, text: `${asked.text}\n할 일을 ${word.op === 'done' ? '끝내려면' : '옮기려면'} \`할일\`로 목록을 연 뒤 ${word.op === 'done' ? '1번 끝냄' : '2번 금요일로'}처럼 쓰거나, 그 글에 답장으로 쓰세요.` };
  }
  // 기다리는 답을 꺼낸다. 큰 자료를 맡긴 표에 두었으면 거기서 찾아 돌려준다(한 번 꺼내면 지운다).
  async function expectTake(ws) {
    const took = await dbQuiet('app_tg_bot_expect_take', { p_workspace_id: ws });
    if (took.status !== 'ok' || typeof took.action !== 'string' || !ACTION_RE.test(took.action)) return null;
    let data = took.data && typeof took.data === 'object' ? took.data : {};
    if (typeof data[HOLD_KEY] === 'string') {
      data = await holdTake(ws, data[HOLD_KEY], false);
      if (!data) return null; // 10분이 지나 버려졌다
    }
    return { action: took.action, data };
  }
  // 되돌리기용: 자리표가 없는 것(null)과 지금 못 읽은 것(failed)을 가른다. 못 읽으면 한 번 더 읽는다.
  async function slotLookup(ws, messageId) {
    if (!Number.isSafeInteger(messageId)) return { failed: false, slot: null };
    let found = await dbQuiet('app_tg_bot_message_find', { p_workspace_id: ws, p_message_id: messageId });
    if (found.status === 'ERROR') { await sleep(500); found = await dbQuiet('app_tg_bot_message_find', { p_workspace_id: ws, p_message_id: messageId }); }
    return { failed: found.status === 'ERROR', slot: slotFrom(found) };
  }
  async function slotOf(ws, messageId) {
    if (!Number.isSafeInteger(messageId)) return null;
    return slotFrom(await dbQuiet('app_tg_bot_message_find', { p_workspace_id: ws, p_message_id: messageId }));
  }
  function slotFrom(found) {
    const r = found.status === 'ok' && found.record && typeof found.record === 'object' ? found.record : null;
    if (!r || typeof r.kind !== 'string' || typeof r.id !== 'string') return null;
    return { kind: r.kind, id: r.id, version: r.version ?? null, day: r.day ?? null };
  }
  // 고르기 전 글·파일 번호를 10분 맡긴다(단추·기다리는 답에는 맡긴 번호만 싣는다 — 설계 10절 8번).
  async function holdPut(ws, body) {
    if (!body || typeof body !== 'object' || byteLength(body) > LIMITS.holdBytes) return null;
    const put = await dbQuiet('app_tg_bot_hold_put', { p_workspace_id: ws, p_body: body });
    return put.status === 'ok' && UUID.test(String(put.hold_id || '')) ? put.hold_id : null;
  }
  async function holdTake(ws, id, keep = false) {
    if (!UUID.test(String(id || ''))) return null;
    const took = await dbQuiet('app_tg_bot_hold_take', { p_workspace_id: ws, p_hold_id: id, p_keep: keep === true });
    return took.status === 'ok' && took.body && typeof took.body === 'object' ? took.body : null;
  }

  function makeCtx(link, chatId) {
    const calls = makeCalls(link);
    const ctx = {
      userId: link.user_id,
      workspaceId: link.workspace_id,
      chatId,
      now,
      appUrl,
      tool: calls.tool,
      attach: calls.attach,
      serviceFetch: calls.serviceFetch,
      file: fileOf,
      hold: (body) => holdPut(link.workspace_id, body),
      held: (id, keep) => holdTake(link.workspace_id, id, keep),
      // 다른 기능의 동작을 이어 부른다(바로 넣기가 [할 일]·[식물]로 넘길 때). 이름은 등록된 동작만.
      act: (action, data) => runAction(ctx, String(action), data),
      commandList: () => [...commandTable.entries()].map(([name, def]) => ({ name, help: String((def && def.help) || '') })),
      stopped: calls.stopped,
    };
    return Object.freeze(ctx);
  }

  const coreActions = {
    // [되돌리기]: 봇 전용 좁은 길(tgb_undo — 이 연결이 방금 만든 것만, 10분 안, 그 뒤 고쳤으면 DB가 거절). 그 밖의 되돌리기는 앱에서.
    'core.undo': async (ctx, data) => {
      const name = String(data.tool || '');
      if (name !== 'tgb_undo') return { text: '이 기록은 앱에서 되돌릴 수 있어요.' };
      const args = data.args && typeof data.args === 'object' ? data.args : {};
      // unsure = 앞선 누름의 답을 못 받았다(서버에서는 이미 되돌렸을 수 있다).
      const unsure = data.unsure === true;
      const done = await ctx.tool(name, args);
      if (done.ok) return { text: UNDO_TEXT.done };
      const { code } = done;
      const again = (text, mark) => undoRetry(text, 'core.undo', { tool: name, args, ...(mark ? { unsure: true } : {}) });
      if (code === 'RATE_LIMITED') return again(UNDO_TEXT.rate, unsure);
      // 답을 못 받았거나, 앞선 누름 뒤의 '바뀜·없음'(DB는 이미 되돌린 것도 이 코드로 답한다)이면 기록이 남아 있는지 읽어 가른다.
      const twice = unsure && (code === 'CHANGED' || code === 'NOT_FOUND');
      if (code === 'UNKNOWN' || twice) {
        const state = await recordState(ctx, args);
        if (state === 'gone') return { text: UNDO_TEXT.done };
        if (code === 'UNKNOWN') return again(UNDO_TEXT.unsure, true);
        if (state === 'unknown') {
          // 읽을 수 있는 종류면 다시 눌러 확인할 수 있고, 아니면(습관·식물 기록·사업 보고) 앱에서 본다.
          return Object.hasOwn(UNDO_READ_KINDS, args.kind) ? again(UNDO_TEXT.unsure, true) : { text: UNDO_TEXT.check };
        }
      }
      return { text: `되돌리지 못했어요. ${failText(code)}` };
    },
  };
  async function runAction(ctx, name, data) {
    const fn = coreActions[name] || actionTable.get(name);
    if (!fn) return { text: '지금은 쓸 수 없는 단추예요.' };
    try { return await fn(ctx, data && typeof data === 'object' ? data : {}); } catch { log('action_failed'); return { text: failText('UNKNOWN') }; }
  }

  // 전달된 글은 parseMessage에 forwarded로 넘긴다 — 늘 명령이 아닌 글로 돌아온다(설계 B4).
  function cmdOf(message, { forwarded = null, noCommand = false } = {}) {
    const raw = String(message.text ?? message.caption ?? '');
    let parsed = null;
    try {
      parsed = typeof commands.parseMessage === 'function' ? commands.parseMessage(raw, { now: now(), forwarded: Boolean(forwarded) }) : null;
    } catch { parsed = null; }
    if (!parsed || typeof parsed !== 'object') parsed = { name: null, title: '', body: raw, prefix: '' };
    const reply = message.reply_to_message;
    return {
      name: !forwarded && !noCommand && typeof parsed.name === 'string' ? parsed.name : null,
      title: typeof parsed.title === 'string' ? parsed.title : '',
      body: typeof parsed.body === 'string' ? parsed.body : '',
      raw,
      messageId: message.message_id,
      replyTo: reply && Number.isSafeInteger(reply.message_id) ? reply.message_id : null,
      forwarded,
      ...(forwarded ? { links: linksOf(message) } : {}),
      files: filesOf(message),
      date: parsed.date || null,
      prefix: typeof parsed.prefix === 'string' ? parsed.prefix : '',
      ...(typeof parsed.old === 'string' ? { old: parsed.old } : {}), // 이름이 바뀐 명령의 옛 이름(새 이름을 알려 주는 답에만 쓴다)
    };
  }

  // 1:1 방인지 + 보낸 이 = 방. 봇·채널 이름으로 온 글(sender_chat)·다른 봇을 거친 글(via_bot)은 받지 않는다(설계 10절 4번).
  function personOf(from, chat, message) {
    if (!from || !chat || chat.type !== 'private' || from.is_bot === true) return null;
    if (!Number.isSafeInteger(from.id) || from.id <= 0 || from.id !== chat.id) return null;
    if (message && (message.sender_chat || message.via_bot || message.is_automatic_forward)) return null;
    return { userId: from.id, chatId: chat.id };
  }
  // 묶인 값과 같은지는 DB가 본다(사람 번호·방 번호 둘 다 연결 줄과 같아야 ok).
  // LOCKED = 묶인 사람이지만 오래 안 써서 보관 열쇠를 비운 연결(자동 잠금) — 안내 한 줄만 답하고 아무 기록도 읽지 않는다.
  async function linkOf(person) {
    const found = await db('app_tg_bot_link_find', { p_tg_user_id: person.userId, p_tg_chat_id: person.chatId });
    if (found.status === 'LOCKED') return { locked: true }; // 2-db가 자동 잠금을 따로 알려 줄 때(지금 초안은 OFF에 섞여 있다)
    if (found.status !== 'ok' || !UUID.test(String(found.workspace_id || '')) || !UUID.test(String(found.user_id || ''))) return null;
    return { workspace_id: found.workspace_id, user_id: found.user_id, tg_chat_id: person.chatId };
  }

  // ---- 짝짓기: /start <코드>. 코드는 앱(일반 로그인)에서 DB가 만든 한 번 쓰는 10분짜리 값뿐이다(서버 키로는 못 만든다).
  async function pair(message, person) {
    const m = /^\/start(?:@[A-Za-z0-9_]{3,40})?\s+([A-Za-z0-9_-]{16,64})\s*$/.exec(String(message.text || ''));
    if (!m) return false;
    const done = await db('app_tg_bot_pair_claim', { p_code_hash: await sha256Hex(m[1]), p_tg_user_id: person.userId, p_tg_chat_id: person.chatId });
    if (done.status !== 'ok' || !UUID.test(String(done.workspace_id || ''))) { log('pair_refused'); return true; }
    await tg('sendMessage', { chat_id: person.chatId, text: '연결됐어요. 명령이라고 쓰면 쓸 수 있는 명령을 보여 드려요.\n이 방의 글은 텔레그램 서버와 로그인한 기기에 남아요(끝에서 끝까지 암호화되지 않음). 텔레그램 2단계 인증과 앱 잠금을 켜 두세요.' });
    log('paired');
    return true;
  }

  async function onMessage(link, message, edited) {
    const chatId = message.chat.id;
    const ws = link.workspace_id;
    const ctx = makeCtx(link, chatId);
    const target = { chatId, userMessageId: message.message_id };
    const forwarded = forwardedOf(message);
    // 전달된 글·고친 글은 명령으로 돌지 않는다.
    const cmd = cmdOf(message, { forwarded, noCommand: edited });

    if (edited) {
      // 고친 글: 기록은 그대로 두고 [기록도 고치기]만 묻는다. 기록을 만든 적 없는 글이면 아무 일도 하지 않는다(새 명령으로 돌지 않는다).
      const slot = await slotOf(ws, message.message_id);
      if (!slot || !actionTable.has('records.edited')) return 'edited_ignored';
      // 고친 글은 맡긴 표에 10분 두고, 단추에는 맡긴 번호와 메시지 번호만 싣는다. 누를 때 서버 표에서 기록을 다시 찾는다.
      const hold = await holdPut(ws, { title: cmd.title, body: cmd.body });
      if (!hold) { await deliver(link, { chatId }, { text: '글을 고쳤네요. 기록은 그대로예요. 기록도 고치려면 봇 답장에 답장으로 수정이라고 쓰고 다음 줄부터 새 글을 쓰세요.' }); return 'edited_asked'; }
      await deliver(link, { chatId }, { text: '글을 고쳤네요. 기록은 그대로예요.', buttons: [[{ label: '기록도 고치기', action: 'core.edited', data: { messageId: message.message_id, hold } }]] });
      return 'edited_asked';
    }

    // 만들기는 메시지 번호로 한 번: 같은 메시지로는 다시 돌지 않는다(받은 묶음 번호가 달라도).
    const first = await dbQuiet('app_tg_bot_create_claim', { p_workspace_id: ws, p_message_id: message.message_id });
    if (first.status !== 'ok') return 'already_made';

    let known = Boolean(cmd.name && commandTable.has(cmd.name));
    // 기다리는 답(10분). 명령으로 시작한 글이면 기다리던 것은 버리고 명령을 따른다.
    // 다만 뒤에 아무것도 없는 낱말 하나('노트'·'저장')가 물음에 적힌 답이면 명령이 아니라 답이다 — 그 기능에 물어본다.
    let waiting = null;
    if (known && answerTable.size && !cmd.title && !cmd.body && !cmd.files.length) {
      const took = await expectTake(ws);
      const isAnswer = took && answerTable.get(took.action);
      try { if (isAnswer && isAnswer(cmd, took.data) === true) { waiting = took; known = false; } } catch { /* 명령으로 본다 */ }
    } else if (known) await dbQuiet('app_tg_bot_expect_clear', { p_workspace_id: ws });
    else {
      waiting = await expectTake(ws);
    }
    let reply;
    let word = null;
    let kind = 'other';
    const replyWord = /^\/?(추가|수정|삭제)(\s|$)/.exec(cmd.raw.trim());
    if (forwarded) {
      // 전달된 글은 명령으로 돌지 않는다. 기다리는 답이 있으면 그 동작으로(잇달아 전달한 글 한 묶음), 없으면 바로 넣기의 묻기로.
      if (waiting) reply = await runAction(ctx, waiting.action, { ...(waiting.data && typeof waiting.data === 'object' ? waiting.data : {}), input: cmd });
      else reply = await runAction(ctx, actionTable.has('capture.forward') ? 'capture.forward' : 'records.ask', { input: cmd });
      kind = 'forwarded';
    } else if (cmd.replyTo && replyWord && actionTable.has('records.reply')) {
      // 답장 대상은 서버 표(봇이 보낸 메시지 번호 → 기록)로만. 표에 없으면(전달 글·남의 글·옛 글) 대상이 아니다.
      const slot = message.external_reply || message.quote ? null : await slotOf(ws, cmd.replyTo);
      reply = await runAction(ctx, 'records.reply', { input: cmd, word: replyWord[1], slot });
      if (slot) target.repliedMessageId = cmd.replyTo; // 고친 뒤의 새 판을 그 답장 자리에도 적는다
      kind = 'reply';
    } else if (known) {
      try { reply = await commandTable.get(cmd.name).run(ctx, cmd); } catch { log('command_failed'); reply = { text: failText('UNKNOWN') }; }
      kind = 'command';
    } else if (waiting) {
      reply = await runAction(ctx, waiting.action, { ...(waiting.data && typeof waiting.data === 'object' ? waiting.data : {}), input: cmd });
      kind = 'expected';
    } else if ((word = taskWordOf(cmd))) {
      // 할 일 알림·목록 뒤에 직접 친 `다음주 월요일로`·`2번 금요일로`·`1번 끝냄`(전달한 글·파일 설명·고친 글은 여기로 오지 않는다).
      reply = await runTaskWord(ctx, ws, message, cmd, word);
      kind = 'task_word';
    } else if (cmd.files.some((f) => f.kind === 'photo') && actionTable.has('capture.photos')) {
      reply = await runAction(ctx, 'capture.photos', { input: cmd });
    } else if (cmd.files.length && (actionTable.has('capture.files') || actionTable.has('browse.files'))) {
      // 설명(명령) 없는 파일: 넣을 곳을 묻는다(고르기 전에는 저장하지 않는다).
      reply = await runAction(ctx, actionTable.has('capture.files') ? 'capture.files' : 'browse.files', { input: cmd });
    } else if (/^https:\/\/\S+/.test(cmd.raw.trim()) && actionTable.has('capture.link')) {
      reply = await runAction(ctx, 'capture.link', { input: cmd });
    } else {
      reply = await runAction(ctx, 'records.ask', { input: cmd });
    }
    if (ctx.stopped()) { await tg('sendMessage', { chat_id: chatId, text: failText('DISCONNECTED') }); return 'disconnected'; }
    const album = albumOf(message.media_group_id);
    if (album && album.askId && reply && !Array.isArray(reply) && typeof reply.text === 'string' && !reply.record && !reply.document) {
      // 같은 묶음의 둘째 장부터: 앞 물음을 고쳐 쓴다.
      await deliver(link, { ...target, editMessageId: album.askId }, { ...reply, edit: true });
    } else {
      await deliver(link, target, reply);
      if (album && target.lastMessageId && reply && !Array.isArray(reply) && !reply.record) album.askId = target.lastMessageId;
    }
    return kind;
  }

  async function onCallback(link, query) {
    const chatId = query.message.chat.id;
    const ws = link.workspace_id;
    const answer = (text) => tg('answerCallbackQuery', { callback_query_id: String(query.id), ...(text ? { text } : {}) });
    const key = String(query.data || '');
    // 누른 사람·방·만료를 DB가 한 번에 본다(뜻 없는 값의 해시만 넘긴다).
    const used = KEY_RE.test(key) ? await dbQuiet('app_tg_bot_button_use', { p_tg_user_id: query.from.id, p_tg_chat_id: chatId, p_key_hash: await sha256Hex(key) }) : { status: 'NONE' };
    // 확인 자체를 못 한 것은 '지난 단추'가 아니다(단추가 아직 살아 있을 수 있다). 실행하지 않고 다시 누르게 한다.
    if (used.status === 'ERROR') { await answer('잠깐 안 됐어요. 한 번 더 눌러 주세요.'); return 'button_error'; }
    if (used.status !== 'ok' || used.workspace_id !== ws || typeof used.action !== 'string' || !ACTION_RE.test(used.action)) {
      await answer('지난 단추예요. 다시 해 주세요.');
      return 'button_stale';
    }
    await answer('');
    const ctx = makeCtx(link, chatId);
    let data = used.data && typeof used.data === 'object' ? used.data : {};
    let action = used.action;
    if (action === 'core.edited') {
      const slot = await slotOf(ws, Number(data.messageId));
      const input = await holdTake(ws, data.hold, false);
      if (!slot || !input) { await deliver(link, { chatId }, { text: slot ? '시간이 지났어요. 봇 답장에 답장으로 수정이라고 써 주세요.' : failText('NOT_FOUND') }); return 'button'; }
      action = 'records.edited';
      data = { slot, input };
    }
    if (action !== 'core.undo' && /\.undo$/.test(action)) {
      // 기능의 되돌리기 단추(예: google.undo): 누른 봇 메시지의 자리표(기록 종류·번호·판)를 서버 표에서 찾아 함께 넘긴다.
      // [다시 되돌리기]는 처음 누른 메시지 번호(slotMessageId, 서버에 둔 단추 자료)로 찾는다.
      const slotMessageId = Number.isSafeInteger(data.slotMessageId) ? data.slotMessageId : query.message.message_id;
      const { failed, slot } = await slotLookup(ws, slotMessageId);
      if (failed) {
        // 자리표를 지금 못 읽었다 — 기능을 부르지 않고(지우지 않음) 같은 자료로 다시 누를 단추를 준다.
        const text = data.unsure === true ? UNDO_TEXT.unsure : '지금은 확인하지 못해 되돌리지 않았어요. 다시 눌러 주세요.';
        await deliver(link, { chatId }, undoRetry(text, action, { ...data, slotMessageId }));
        return 'button';
      }
      data = { ...data, slotMessageId, slot };
    }
    if (action === 'capture.pick' || data.withHeld === true) {
      // 고르기 단추: 서버에 맡아 둔 묶음(기다리는 답)을 꺼내 함께 넘긴다. 단추에는 묶음을 싣지 않는다(설계 10절 8번).
      data = { ...data, held: await expectTake(ws) };
    }
    const reply = await runAction(ctx, action, data);
    if (ctx.stopped()) { await tg('sendMessage', { chat_id: chatId, text: failText('DISCONNECTED') }); return 'disconnected'; }
    await deliver(link, { chatId, editMessageId: query.message.message_id }, reply);
    return 'button';
  }

  async function webhook(req) {
    // ① 텔레그램 비밀 머리글(같은 시간 비교). 틀리면 401 — 몸통은 읽지 않는다.
    if (!(await sameSecret(req.headers.get(SECRET_HEADER) || '', String(env.webhookSecret || '')))) return jsonRes(401, { ok: false });
    const text = await readCapped(req, LIMITS.webhookBytes);
    if (text === null) return jsonRes(413, { ok: false });
    // 여기부터는 무슨 일이 있어도 같은 200(남에게는 아무 답도 안 보이고, 텔레그램이 같은 것을 다시 보내지 않게).
    const quiet = () => jsonRes(200, { ok: true });
    if (!ready()) { log('not_ready'); return quiet(); }
    let update;
    try { update = JSON.parse(text); } catch { return quiet(); }
    if (!update || typeof update !== 'object' || !Number.isSafeInteger(update.update_id)) return quiet();
    try {
      // 받는 종류는 셋뿐: 글·고친 글·단추(채널 글·단체방 초대·그 밖은 버린다).
      const message = update.message || update.edited_message || null;
      const query = message ? null : update.callback_query || null;
      if (!message && !query) { log('dropped', { why: 'kind' }); return quiet(); }
      if (message && !Number.isSafeInteger(message.message_id)) return quiet();
      if (query && (!query.message || !Number.isSafeInteger(query.message.message_id))) return quiet();
      const person = message ? personOf(message.from, message.chat, message) : personOf(query.from, query.message.chat, null);
      if (!person) { log('dropped', { why: 'person' }); return quiet(); }
      if (update.message && /^\/start\s+\S/.test(String(message.text || '')) && !forwardedOf(message)) {
        if (await pair(message, person)) return quiet();
      }
      const link = await linkOf(person);
      if (!link) { log('dropped', { why: 'link' }); return quiet(); }
      if (link.locked) {
        // 자동 잠금: 등록된 사람에게만 안내 한 줄 + [앱에서 열기]. 기록·열쇠는 건드리지 않는다.
        // 잠긴 연결은 받은 번호를 DB에 적을 수 없어(연결이 꺼짐) 같은 묶음이 다시 와도 안내가 두 번 나가지 않게 여기서 잠깐 기억한다(번호만, 이 실행 환경 안에서만).
        if (lockedSeen.has(update.update_id)) { log('duplicate'); return quiet(); }
        lockedSeen.add(update.update_id);
        if (lockedSeen.size > 500) lockedSeen.delete(lockedSeen.values().next().value);
        if (query) await tg('answerCallbackQuery', { callback_query_id: String(query.id) });
        await tg('sendMessage', { chat_id: person.chatId, text: '오래 안 써서 잠갔어요. 앱에서 다시 연결해 주세요.', reply_markup: { inline_keyboard: [[{ text: '앱에서 열기', url: appUrl(BOT_PLACE) }]] } });
        log('locked');
        return quiet();
      }
      // 먼저 적고(받은 묶음 번호마다 한 번) 처리한다. 마지막 사용 시각은 이 함수가 적는다(직접 보낸 글·단추만 — 예약은 이 길을 지나지 않는다).
      const claim = await db('app_tg_bot_update_claim', { p_workspace_id: link.workspace_id, p_update_id: update.update_id, p_direct: true });
      if (claim.status !== 'ok') { log('duplicate'); return quiet(); }
      const work = (async () => {
        let status = 'done';
        try {
          let kind;
          const album = message && !update.edited_message ? albumOf(message.media_group_id) : null;
          if (album) {
            const run = album.chain.then(() => onMessage(link, message, false));
            album.chain = run.catch(() => {});
            kind = await run;
          } else kind = message ? await onMessage(link, message, Boolean(update.edited_message)) : await onCallback(link, query);
          log('handled', { kind });
        } catch {
          status = 'failed';
          log('handle_failed');
        }
        await dbQuiet('app_tg_bot_update_done', { p_workspace_id: link.workspace_id, p_update_id: update.update_id, p_status: status });
      })();
      // 빨리 200: 처리는 뒤에서 한다(런타임이 뒤 처리를 못 맡으면 그 자리에서 기다린다).
      if (typeof waitUntil === 'function') waitUntil(work); else await work;
    } catch {
      log('webhook_failed');
    }
    return quiet();
  }

  // 예약·등록 길의 열쇠: Edge 비밀값과 같거나, 금고 값의 지문(app_cron_keys 'web2_tgb_tick', cron-key.ts — 값은 DB 밖으로 나오지 않는다)과 맞아야 한다.
  // 지문을 못 읽으면 닫힌다(거절).
  async function tickAllowed(req) {
    const given = req.headers.get(TICK_HEADER) || '';
    if (!given) return false;
    if (await sameSecret(given, String(env.tickSecret || ''))) return true;
    if (typeof tickKeyOk !== 'function') return false;
    try { return (await tickKeyOk(given)) === true; } catch { return false; }
  }

  // ---- 예약(5분마다): 공유 비밀값 확인 뒤 연결마다 alert-engine의 runTick. 읽기만 한다(바뀌는 것은 단추를 눌렀을 때뿐).
  async function tick(req) {
    if (!(await tickAllowed(req))) return jsonRes(401, { ok: false });
    if (!ready()) return jsonRes(503, { ok: false, code: 'NOT_READY' });
    if (!engine || typeof engine.runTick !== 'function') return jsonRes(200, { ok: true, links: 0, sent: 0 });
    let rows;
    try { rows = await db('app_tg_bot_links_active', {}); } catch { return jsonRes(503, { ok: false, code: 'UPSTREAM_UNAVAILABLE' }); }
    // 깰 시각이 된 사람만 돌린다(그 밖의 연결은 열쇠 갱신도 하지 않는다 — 읽기 몫을 아끼고 웹훅과 겹칠 일도 줄인다).
    let wake;
    try { wake = await db('app_tg_bot_alerts_wake', {}); } catch { return jsonRes(503, { ok: false, code: 'UPSTREAM_UNAVAILABLE' }); }
    const due = new Set((Array.isArray(wake) ? wake : []).map((w) => (typeof w === 'string' ? w : w && w.workspace_id)).filter((w) => UUID.test(String(w || ''))));
    const links = (Array.isArray(rows) ? rows : []).filter((r) => r && due.has(r.workspace_id) && UUID.test(String(r.user_id || '')) && Number.isSafeInteger(r.tg_chat_id)).slice(0, 500);
    let sent = 0;
    for (const link of links) {
      try {
        const ctx = makeCtx(link, link.tg_chat_id);
        const replies = await engine.runTick(ctx);
        const failed = [];
        for (const reply of (Array.isArray(replies) ? replies : (replies ? [replies] : [])).slice(0, 20)) {
          const n = await deliver(link, { chatId: link.tg_chat_id }, reply);
          sent += n;
          if (!n && reply && typeof reply.alert === 'string') failed.push(reply.alert);
        }
        if (failed.length && typeof engine.tickFailed === 'function') await engine.tickFailed(ctx, failed);
      } catch { log('tick_failed'); }
    }
    return jsonRes(200, { ok: true, links: links.length, sent });
  }

  // ---- 처음 한 번 하는 등록(action=setup): 예약 공유 비밀값으로 지킨다. 텔레그램에 웹훅(받는 종류 셋만·밀린 것 버리기·비밀 머리글)과
  // 명령 목록을 함께 등록한다. 비밀값·봇 토큰은 주소 줄·로그·답 어디에도 싣지 않는다(텔레그램에 보내는 몸통에만).
  async function setup(req) {
    if (!(await tickAllowed(req))) return jsonRes(401, { ok: false });
    if (!ready() || !/^https:\/\//.test(functionUrl)) return jsonRes(401, { ok: false });
    const hook = await tg('setWebhook', {
      url: functionUrl, secret_token: env.webhookSecret, allowed_updates: ['message', 'edited_message', 'callback_query'], drop_pending_updates: true, max_connections: 4,
    });
    let list = [];
    try { list = typeof commands.botCommandList === 'function' ? commands.botCommandList() : []; } catch { list = []; }
    list = (Array.isArray(list) ? list : []).filter((c) => c && /^[a-z][a-z0-9_]{0,31}$/.test(String(c.command)) && typeof c.description === 'string' && c.description.trim())
      .slice(0, 100).map((c) => ({ command: c.command, description: c.description.slice(0, 256) }));
    const menu = list.length ? await tg('setMyCommands', { commands: list, scope: { type: 'all_private_chats' } }) : null;
    if (hook && menu) log('setup_done'); else log('setup_failed');
    // 실패는 비밀값이 틀렸을 때와 같은 답(무엇이 틀렸는지 밖에서 가를 수 없게). 무엇이 안 됐는지는 로그의 단계 코드로 본다.
    if (!hook || !menu) return jsonRes(401, { ok: false });
    return jsonRes(200, { ok: true, webhook: true, commands: list.length });
  }

  // ---- 화면 길(일반 로그인만, 위임 열쇠 401). 주인·봇 줄 확인은 DB가 한다(화면이 보낸 작업공간 값은 받지 않는다).
  class Refusal extends Error {
    constructor(status, code) { super(code); this.status = status; this.code = code; }
  }
  async function screenUser(req) {
    const m = /^Bearer ([A-Za-z0-9._~+/=-]{20,4096})$/.exec(req.headers.get('Authorization') || '');
    if (!m) throw new Refusal(401, 'NOT_ALLOWED');
    const token = m[1];
    if (isDelegatedToken(token)) throw new Refusal(401, 'NOT_ALLOWED');
    let user = null;
    try {
      const res = await fetchImpl(`${sb}/auth/v1/user`, { headers: { apikey: env.anonKey, Authorization: `Bearer ${token}` } });
      if (res.status >= 500) throw new Refusal(503, 'UPSTREAM_UNAVAILABLE');
      user = res.ok ? await res.json().catch(() => null) : null;
    } catch (e) {
      if (e instanceof Refusal) throw e;
      throw new Refusal(503, 'UPSTREAM_UNAVAILABLE');
    }
    if (!user || typeof user.id !== 'string' || !UUID.test(user.id)) throw new Refusal(401, 'NOT_ALLOWED');
    return { userId: user.id, token };
  }
  async function userRpc(token, name, args = {}) {
    if (!SCREEN_FNS.includes(name)) throw new Refusal(403, 'NOT_ALLOWED');
    let res;
    try {
      res = await fetchImpl(`${sb}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: env.anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    } catch {
      throw new Refusal(503, 'UPSTREAM_UNAVAILABLE');
    }
    const data = await res.json().catch(() => null);
    const denied = res.status === 401 || res.status === 403;
    if (!res.ok || !data || typeof data !== 'object') throw new Refusal(denied ? 403 : 503, denied ? 'NOT_ALLOWED' : 'UPSTREAM_UNAVAILABLE');
    return data;
  }
  // 한 번 쓰는 코드(동의의 state·짝짓기 코드)는 DB가 그 사람 로그인으로 만든다. 주인 작업공간·봇 줄이 없으면 DB가 거절한다.
  async function codeStart(token, kind) {
    const made = await userRpc(token, 'app_tg_bot_code_start', { p_kind: kind });
    if (made.status === 'NOT_ALLOWED') throw new Refusal(403, 'NOT_ALLOWED');
    if (made.status === 'NOT_LINKED') throw new Refusal(409, 'NOT_LINKED');
    if (made.status !== 'ok' || typeof made.code !== 'string' || !KEY_RE.test(made.code)) throw new Refusal(503, 'UPSTREAM_UNAVAILABLE');
    return { code: made.code, expires: Number.isInteger(made.expires_in) ? made.expires_in : 600 };
  }

  // 로그인한 그 사람의 묶인 방을 서버 전용 목록(켜진 연결의 번호만)에서 찾아 텔레그램에 이름을 묻는다. 못 찾거나 안 되면 null(화면은 이름 줄을 뺀다).
  async function linkedName(userId) {
    try {
      const rows = await db('app_tg_bot_links_active', {});
      const mine = (Array.isArray(rows) ? rows : []).filter((r) => r && r.user_id === userId && Number.isSafeInteger(r.tg_chat_id));
      if (mine.length !== 1) return null;
      const chat = await tg('getChat', { chat_id: mine[0].tg_chat_id });
      if (!chat || chat.type !== 'private') return null;
      const name = scrub([chat.first_name, chat.last_name].filter((v) => typeof v === 'string').join(' ')).replace(/\s+/g, ' ').trim();
      const user = typeof chat.username === 'string' && /^[A-Za-z0-9_]{3,40}$/.test(chat.username) ? `@${chat.username}` : '';
      const out = [name.slice(0, 60), user].filter(Boolean).join(' · ');
      return out || null;
    } catch {
      return null;
    }
  }

  async function screen(req, action) {
    const text = await readCapped(req, LIMITS.screenBytes);
    if (text === null) throw new Refusal(413, 'TOO_LARGE');
    const who = await screenUser(req);
    if (action === 'status') {
      const s = await userRpc(who.token, 'app_tg_bot_status');
      const state = ['off', 'linked', 'ready', 'broken'].includes(s.state) ? s.state : 'off';
      // 연결된 텔레그램 계정 이름 한 줄(쓰는 중일 때만). 번호는 화면에 주지 않고, 이름은 로그에 남기지 않는다.
      const tgName = state === 'ready' && ready() ? await linkedName(who.userId) : null;
      return jsonRes(200, {
        ok: true, ready: ready(), available: s.available === true, enabled: s.enabled === true, state, bot_username: botName(),
        linked_at: typeof s.linked_at === 'string' ? s.linked_at : null, paired_at: typeof s.paired_at === 'string' ? s.paired_at : null,
        locked: s.locked === true, tg_name: tgName,
      });
    }
    if (action === 'disconnect') {
      // 보관 줄을 실제로 비웠다고 DB가 답했을 때만 off라고 답한다. 아니면 실패로 답한다(끊겼다고 짐작하지 않는다).
      const done = await userRpc(who.token, 'app_tg_bot_unlink');
      if (done.ok !== true || done.state !== 'off') throw new Refusal(503, 'UPSTREAM_UNAVAILABLE');
      log('disconnected');
      return jsonRes(200, { ok: true, state: 'off', cleared: true });
    }
    if (!ready() || !botName() || !(await sessionKeyOf(env.sessionKey))) throw new Refusal(503, 'NOT_READY');
    // 봇 줄은 SQL로만 켠다. 줄이 없거나 꺼져 있으면 시작하지 않는다('아직 켜지지 않았어요').
    const row = await userRpc(who.token, 'app_tg_bot_status');
    if (row.available !== true || row.enabled !== true) throw new Refusal(403, 'NOT_ENABLED');
    if (action === 'pair-code') {
      const made = await codeStart(who.token, 'pair');
      return jsonRes(200, { ok: true, code: made.code, url: `https://t.me/${botName()}?start=${made.code}`, expires_in: made.expires });
    }
    // oauth-start: state는 DB가 만든 한 번 쓰는 값(10분). PKCE 확인 값은 서버 비밀값으로 state에서 다시 만들어 낸다.
    const { code: state } = await codeStart(who.token, 'oauth');
    const challenge = b64u(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(await pkceVerifier(env.sessionKey, state)))));
    const url = new URL(`${sb}/auth/v1/oauth/authorize`);
    for (const [k, v] of Object.entries({ response_type: 'code', client_id: env.oauthClientId, redirect_uri: redirectUri, state, code_challenge: challenge, code_challenge_method: 'S256' })) url.searchParams.set(k, v);
    return jsonRes(200, { ok: true, authorize_url: url.href });
  }

  // 되돌아오기: 브라우저가 동의 뒤에 온다(로그인 머리글이 없어 GET — 이 길 하나만 POST가 아니다).
  // state 한 번 쓰기 + PKCE + 받은 열쇠의 사람이 시작한 사람인지 확인한 뒤에만 갱신 열쇠를 암호문으로 저장한다.
  async function oauthCallback(url) {
    const back = (result) => {
      const to = new URL(appBase);
      to.search = BOT_PLACE; // 출처·경로는 정해 둔 앱 주소 그대로, 장만 가리킨다
      to.searchParams.set('tgbot', result);
      return new Response(null, { status: 302, headers: { Location: to.href, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
    };
    try {
      const key = await sessionKeyOf(env.sessionKey);
      const state = url.searchParams.get('state') || '';
      if (!ready() || !key || !KEY_RE.test(state)) return back('failed');
      const took = await db('app_tg_bot_code_take', { p_kind: 'oauth', p_code_hash: await sha256Hex(state) });
      if (took.status !== 'ok' || !UUID.test(String(took.user_id || '')) || !UUID.test(String(took.workspace_id || ''))) return back('failed');
      if (url.searchParams.get('error')) return back('denied');
      const code = url.searchParams.get('code') || '';
      if (!/^[A-Za-z0-9._~+/=-]{8,2048}$/.test(code)) return back('failed');
      const got = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: await pkceVerifier(env.sessionKey, state) });
      if (!got.ok) return back('failed');
      // 받은 열쇠의 사람(Auth가 확인) = 동의를 시작한 사람이어야 한다.
      if (!(await verifyDelegated(got.access, took.user_id))) { log('oauth_user_mismatch'); return back('failed'); }
      const saved = await db('app_tg_bot_link_save', { p_user_id: took.user_id, p_client_id: env.oauthClientId, p_refresh_ct: await seal(key, refreshScope(took.workspace_id), got.refresh) });
      if (saved.status !== 'ok' || saved.workspace_id !== took.workspace_id) return back('failed');
      log('linked');
      return back('linked');
    } catch {
      log('oauth_failed');
      return back('failed');
    }
  }

  async function handle(req) {
    const url = new URL(req.url);
    const action = url.searchParams.get('action') || '';
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Max-Age': '600' } });
    }
    if (req.method === 'GET' && action === 'oauth-callback') return oauthCallback(url);
    if (req.method !== 'POST') return jsonRes(405, { ok: false }, { Allow: 'POST, OPTIONS' });
    if (action === '') return webhook(req);
    if (action === 'tick') return tick(req);
    if (action === 'setup') return setup(req);
    if (!['status', 'oauth-start', 'pair-code', 'disconnect'].includes(action)) return jsonRes(401, { ok: false });
    try {
      return await screen(req, action);
    } catch (e) {
      // 거절 답: code와 같은 이름을 error 칸에도 싣는다(화면 쪽 약속).
      if (e instanceof Refusal) return jsonRes(e.status, { ok: false, code: e.code, error: e.code });
      log('screen_failed');
      return jsonRes(503, { ok: false, code: 'UPSTREAM_UNAVAILABLE', error: 'UPSTREAM_UNAVAILABLE' });
    }
  }

  return { handle };
}
