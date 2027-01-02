// MCP-Claude읽기 M-5(설계 docs/design/mcp-claude-read.md 2판 4.6·6절): Claude 연결 화면의 판정만 모은 곳(화면 없음, 시험이 직접 부른다).
// 쓰는 곳: 설정 'Claude 연결' 칸(mcp-read-settings.js), 동의 화면(oauth-consent/consent.js).
// 화면 판정은 편의일 뿐이다. 실제 차단은 DB 문지기(private.app_mcp_gate)가 한다(설계 7.2).

// 되돌아갈 곳: claude.ai 커넥터의 되돌아올 주소 하나만(설계 4.5 표). 그 밖의 주소로는 보내지 않는다.
import {word, APP_NAME} from './brand/brand.mjs';
export const CLAUDE_ORIGIN = 'https://claude.ai';
export const CLAUDE_CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

// Supabase Auth OAuth 2.1 서버의 동의 화면 입구(supabase/auth #2107: GET /oauth/authorizations/{id}, POST …/consent).
// 몸통 {action:'approve'|'deny'}와 응답 칸(redirect_url·client·redirect_uri·scope)은 supabase-js auth.oauth 구현에서 본 모양(추정, 설계 9절 M-7에서 확인).
export const authorizationPath = id => `/auth/v1/oauth/authorizations/${encodeURIComponent(id)}`;
export const consentPath = id => `${authorizationPath(id)}/consent`;

export const validAuthorizationId = id => typeof id === 'string' && /^[A-Za-z0-9._~-]{8,200}$/.test(id);

/** claude.ai로 가는 주소만 그대로 돌려준다. 그 밖(다른 사이트·http·javascript:)은 ''. */
export function safeClaudeRedirect(raw) {
  if (typeof raw !== 'string' || !raw) return '';
  try {
    const u = new URL(raw);
    if (u.origin !== CLAUDE_ORIGIN || u.username || u.password) return '';
    return u.href;
  } catch { return ''; }
}

// TGBOT(설계 docs/design/tg-bot-commands.md 4절, tg-bot-build.md 1절): 텔레그램 봇 연결도 같은 동의 화면을 쓴다.
// 봇 연결은 연결 표(app_mcp_clients)의 kind 'bot' 줄이다. 화면은 그 줄의 client_id·redirect_uri와 글자 하나까지 같을 때만 봇 연결로 받는다.
// 줄은 SQL로만 생기고(화면·API로 못 넣음) 주인 읽기 정책으로 읽으므로, 여기서 비교하는 값은 내 작업공간에 등록된 값뿐이다.
export const BOT_KIND = 'bot';
/** 이 PC 안을 가리키는 이름·번호인지(localhost·127.*·0.0.0.0·::1). URL이 정리한 hostname을 받는다. */
export const isLocalHost = host => /^(?:.+\.)?localhost\.?$|^127(?:\.\d+){3}$|^0\.0\.0\.0$|^\[::1?\]$|^\[::ffff:7f/i.test(String(host || ''));
// 등록된 되돌아올 주소 모양: https, 이 PC 안이 아님, 사용자·비밀번호·# 없음, 글자 그대로(고쳐 쓴 흔적 없음).
export const plainHttps = raw => {
  if (typeof raw !== 'string' || !raw || /[\s\u0000-\u001f]/.test(raw)) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !isLocalHost(u.hostname) && !u.username && !u.password && !u.hash && u.href === raw ? u : null;
  } catch { return null; }
};
/** 연결 표 줄 → 동의 화면이 믿을 봇 연결 목록. 모양이 틀린 줄(다른 종류·https 아님·# 뒤가 있는 주소)은 뺀다. */
export function botClients(rows) {
  return (Array.isArray(rows) ? rows : []).filter(r => r && typeof r === 'object' && r.kind === BOT_KIND
    && typeof r.client_id === 'string' && r.client_id && plainHttps(r.redirect_uri))
    .map(r => ({clientId: r.client_id, name: String(r.name || '').slice(0, 40), redirectUri: r.redirect_uri}));
}
/** 동의 요청이 등록된 봇 연결이면 그 줄, 아니면 null. client_id가 정확히 같을 때만(이름·주소로 짐작하지 않는다). */
export const botClientFor = (details, bots) => (details?.kind === 'ask' && details.clientId
  ? (Array.isArray(bots) ? bots : []).find(b => b.clientId === details.clientId) || null : null);
/** Auth가 준 되돌아갈 주소가 등록된 봇 주소(같은 곳·같은 길, 등록된 물음표 값도 그대로, 뒤에 code·state가 더 붙음)일 때만 그대로. 아니면 ''. */
export function safeBotRedirect(raw, bots) {
  if (typeof raw !== 'string' || !raw) return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    for (const b of Array.isArray(bots) ? bots : []) {
      const reg = plainHttps(b?.redirectUri);
      if (reg && u.origin === reg.origin && u.pathname === reg.pathname
        && [...reg.searchParams].every(([k, v]) => u.searchParams.getAll(k).length === 1 && u.searchParams.get(k) === v)) return u.href;
    }
    return '';
  } catch { return ''; }
}
// 이 PC에서 도는 Codex(설계 docs/design/mcp-other-ai.md 10절)가 되돌아올 주소. 이 PC 안(http 127.0.0.1)으로 돌아가는 길은 이 한 줄뿐이고 번호·길까지 글자 그대로 견준다.
// 같은 값이 Auth 등록·연결 표 검사(20270129000000_mcp_codex_local)에도 있다 — 바꾸려면 셋을 함께 바꾼다.
export const CODEX_KEY = 'codex';
export const CODEX_CALLBACK = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA';
/** 그 주소가 Codex의 이 PC 안 주소로 돌아가려는 것인지(허락해도 되는지는 아래 safeConsentRedirect). */
export const toCodexCallback = raw => typeof raw === 'string' && raw.startsWith(CODEX_CALLBACK + '?');
// Codex 연결 줄이 내 작업공간에 등록돼 있고 켜져 있을 때만, state 하나와 code·error 중 하나만 붙은 주소를 그대로 돌려준다.
function safeCodexRedirect(raw, registered) {
  if (!(Array.isArray(registered) ? registered : []).some(c => c?.key === CODEX_KEY && c.enabled === true && c.clientId && c.redirectUri === CODEX_CALLBACK)) return '';
  if (/[\s\u0000-\u001f#]/.test(raw)) return '';
  const u = new URL(raw);
  const one = k => u.searchParams.getAll(k).length === 1 && !!u.searchParams.get(k);
  if (!one('state') || u.href !== raw) return '';
  return (one('code') && !u.searchParams.has('error')) || (one('error') && !u.searchParams.has('code')) ? raw : '';
}
/** 되돌아갈 주소 한 곳 판정: claude.ai이거나 등록된 주소(봇·다른 AI). 이 PC 안 주소는 켜진 Codex 줄만. */
export const safeConsentRedirect = (raw, bots) => (toCodexCallback(raw) ? safeCodexRedirect(raw, bots) : safeClaudeRedirect(raw) || safeBotRedirect(raw, bots));

/** 열쇠 몸통 읽기(서명 검사는 Auth 몫). 동의 화면은 일반 로그인 열쇠로만 연다 — 위임 열쇠(client_id 있음)면 거절. */
export function tokenClaims(token) {
  try {
    const part = String(token || '').split('.')[1] || '';
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
  } catch { return null; }
}
export const isDelegatedToken = token => {
  const c = tokenClaims(token);
  return !!c && c.client_id !== undefined && c.client_id !== null && c.client_id !== '';
};

// 3판(설계 15.2): 읽을 영역 스위치. 칸은 설정 행의 area_* 여섯 개. 실제 판정은 DB 문지기가 한다.
// MCX 열기(2026-12-12 사용자 결정 "다 열어"): 가족 방 칸도 새 설정 행부터 기본 켜짐(DB 기본값). 이미 있는 행은 그 값대로 그린다.
// 텔레그램 수집함(칸 area_telegram)은 봇 설정에만 줄이 있다: AI 연결의 찾기 도구를 내려(요청 5420번) 아래 READ_AREAS에서 뺐다. 봇 명령 '텔레'가 아직 그 칸을 본다.
// 운영자 기능 telegram이 있는 계정에만 그린다(feature).
export const AREAS = Object.freeze([
  {key: 'diary', label: '일기', desc: '그날 쓴 글(오늘 한 일 포함)·사진 이름'},
  {key: 'calls', label: '통화', desc: '요약·전사'},
  {key: 'recordings', label: '녹음', desc: '회의록 전문·회의 결과'},
  {key: 'basket', label: '잊지 말기 원문', desc: '글·첨부 이름'},
  {key: 'family', label: '가족 방', desc: '잊지 말기 줄·가족 노트'},
  {key: 'telegram', label: '텔레그램 수집함', desc: '단체방 메시지·첨부 이름', feature: 'telegram'},
]);
// 저장한 글(요청 #4994, 설계 18절): AI 연결 칸에만 있는 영역. 칸 area_reading은 DB 20261228100000이 더한다. 화면이 DB보다 먼저 나가도 연결 칸 전체가
// 사라지지 않게, 늦게 생기는 칸(late)은 설정 행에 그 칸이 있을 때만 줄을 그린다(화면은 그 칸을 뺀 모양으로 한 번 더 읽는다 — mcp-read-settings.js).
// AREAS·AREA_COLUMNS(여섯)는 그대로 둔다: 텔레그램 봇 설정(tg-bot-settings.js)이 연결 표에서 이 칸들을 읽으므로, 늦게 생기는 칸을 거기에 섞으면
// DB 적용 전에 봇 설정의 '읽을 영역'이 통째로 사라진다. 봇은 저장한 글 도구를 부르지 않아 그 화면에는 이 줄이 없다.
export const READ_AREAS = Object.freeze([...AREAS.filter(a => a.key !== 'telegram'), Object.freeze({key: 'reading', label: '저장한 글', desc: '받아 둔 본문·내 밑줄·댓글', late: true})]);
/** 이 계정에 그릴 영역 줄(features: 서버 허용 표의 기능 이름 목록, has: Claude 연결 설정 행에 있는 영역 칸 — 주면 늦게 생기는 칸까지 본다). 기능이 필요한 영역은 그 기능이 있을 때만. */
export const shownAreas = (features, has = null) => (has ? READ_AREAS : AREAS).filter(a => (!a.feature || (Array.isArray(features) && features.includes(a.feature)))
  && (!a.late || has[a.key] === true));
export const AREA_COLUMNS = AREAS.map(a => `area_${a.key}`);
export const READ_AREA_COLUMNS = READ_AREAS.map(a => `area_${a.key}`);
const areaOn = (row, key) => key === 'family' ? row[`area_${key}`] === true : row[`area_${key}`] !== false;

// 내 프로필 칸에서 쓰는 설정 행. 행이 없으면(운영자 작업공간 말고는 SQL로 넣지 않음, 설계 7.6) 칸을 보이지 않는다.
export function settingsState(rows) {
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || typeof row !== 'object') return null;
  return {
    workspaceId: String(row.workspace_id || ''),
    enabled: row.enabled === true,
    revokedBefore: row.revoked_before || null,
    allowedClientId: typeof row.allowed_client_id === 'string' ? row.allowed_client_id : null,
    areas: Object.fromEntries(READ_AREAS.map(a => [a.key, areaOn(row, a.key)])),
    has: Object.fromEntries(READ_AREAS.map(a => [a.key, typeof row[`area_${a.key}`] === 'boolean'])),
  };
}

/** 동의 요청 정보(GET 응답) 정리. 이미 허락한 연결이면 Auth가 redirect_url만 준다. */
export function readDetails(data, bots) {
  if (!data || typeof data !== 'object') return {kind: 'bad'};
  if (typeof data.authorization_id !== 'string' && typeof data.redirect_url === 'string') return {kind: 'redirect', url: safeConsentRedirect(data.redirect_url, bots)};
  const client = data.client && typeof data.client === 'object' ? data.client : {};
  return {
    kind: 'ask',
    clientId: String(client.client_id || client.id || ''),
    clientName: String(client.name || client.client_name || '').slice(0, 80),
    redirectUri: String(data.redirect_uri || ''),
    scope: String(data.scope || '').slice(0, 200),
  };
}

// 화면이 먼저 거절하는 경우(설계 4.6). 스위치가 꺼져 있는 것은 거절하지 않는다:
// 설계 9.1 순서가 '연결(허락) → 그다음 스위치 켜기'라서, 꺼진 채 허락하고 켜기 전까지는 DB가 모든 읽기를 거절한다.
export const REFUSE = Object.freeze({
  framed: '다른 화면 안에서는 열 수 없어요. 주소를 브라우저에서 직접 열어 주세요.',
  delegated: word`이 로그인으로는 허락할 수 없어요. ${APP_NAME}에 다시 로그인해 주세요.`,
  not_owner: '내 작업공간이 있는 계정에서만 허락할 수 있어요.',
  not_ready: '이 계정은 Claude 연결을 쓰지 않아요.',
  client: '등록된 Claude 연결이 아니에요. 허락하지 마세요.',
  redirect: '되돌아갈 곳이 claude.ai가 아니에요. 허락하지 마세요.',
  bot_redirect: '되돌아갈 곳이 등록된 텔레그램 봇 주소가 아니에요. 허락하지 마세요.',
});

// 거절 화면의 글. app = 지금 연결하는 앱(연결 표의 이름, Claude면 claude.ai). 아직 어느 앱인지 모르면 비운다. 글만 고른다 — 판정은 부르는 쪽 그대로.
const AGAIN = Object.freeze({bad_request: '연결 요청이 올바르지 않아요.', failed: '연결 요청을 읽지 못했어요.'});
export const refuseText = (code, app = '') => (AGAIN[code] ? `${AGAIN[code]} ${app || '연결을 시작한 앱'}에서 다시 연결해 주세요.` : REFUSE[code] || '');

export function consentRefusal({details, owner, settings, bots}) {
  if (!details || details.kind !== 'ask') return 'bad_request';
  if (!owner) return 'not_owner';
  // 등록된 봇 연결(client_id 정확히 같음): 되돌아갈 곳도 등록된 주소와 정확히 같아야 한다. 봇은 Claude 설정 행이 없어도 된다(연결 줄이 따로).
  const bot = botClientFor(details, bots);
  if (bot) return details.redirectUri === bot.redirectUri ? '' : 'bot_redirect';
  // 그 밖은 모두 Claude 검사 그대로(봇 주소로 돌아가려는 다른 클라이언트도 여기서 거절된다).
  if (!settings) return 'not_ready';
  if (details.redirectUri !== CLAUDE_CALLBACK) return 'redirect';
  if (settings.allowedClientId) { if (details.clientId !== settings.allowedClientId) return 'client'; }
  else if (!/^claude\b/i.test(details.clientName.trim())) return 'client';
  return '';
}

// 최근 읽은 기록 한 줄(도구 이름·결과만, 내용은 기록에 없다 — 설계 7.1).
export const TOOL_LABELS = Object.freeze({
  web2_org_status: word('조직 현황'), web2_business_reports: word('사업 보고'), web2_project_status: '프로젝트 현황',
  ledger_search: '원장 검색', ledger_get: '원장 한 건', web2_notes_search: '노트 검색', google_where: '할 일·일정 찾는 길',
  web2_day_list: '일기 목록', web2_day_get: '일기', web2_calls_list: '통화 목록', web2_call_get: '통화 한 건',
  web2_recordings_list: '녹음 목록', web2_recording_get: '녹음 한 건', web2_basket_search: '잊지 말기 검색', web2_basket_get: '잊지 말기 한 건',
  web2_family_list: '가족 방 목록', web2_family_get: '가족 노트',
  web2_tg_search: '텔레그램 수집함 찾기', web2_tg_get: '텔레그램 메시지 앞뒤',
  web2_bargaining_cases: '교섭 건 찾기', web2_bargaining_case_get: '교섭 건 한 건',
  reading_list: '저장한 글 목록', reading_get: '저장한 글 한 건',
  web2_agreement_outline: '합의서 목록', web2_agreement_clauses_find: '합의서 조항 찾기', web2_agreement_clause_get: '합의서 조항 전문',
  web2_tg_recipients_find: '텔레그램 받는 사람 찾기', web2_tg_contacts_resolve: '텔레그램 주소록 확인',
});
export const STATUS_LABELS = Object.freeze({ok: '읽음', limited: '잠깐 멈춤', denied: '막음', error: '오류'});
// MCP-Claude쓰기(설계 docs/design/mcp-claude-write.md 5.2): 최근 Claude가 수정한 것 한 줄(종류·동작·글자 수만, 내용은 기록에 없다).
export const WRITE_KIND_LABELS = Object.freeze({note: '노트', update: '잊지 말기', work: '오늘 한 일', org_record: word('담당조직 기록'), business_record: '사업 기록', report: word('사업 보고'),
  ledger: '원장', call: '통화', family_line: '가족 줄', cloth: '옷', document: '업무 자료', meal: '식사 기록', marks: '형광펜·댓글'});
export const WRITE_ACTION_LABELS = Object.freeze({create: '새로 씀', edit: '수정', trash: '휴지통으로', append: '한 줄 더함', attach: '파일 첨부', supersede: '대체'});
// MCX 열기(설계 13절)·옷장 관리법(14절): 원장·통화·가족 줄·옷 줄의 되돌리기는 app_mcp_write_undo_ext(화면 전용)로 간다.
export const EXT_UNDO_KINDS = Object.freeze(['ledger', 'call', 'family_line', 'cloth', 'document', 'meal', 'marks']);
// 식사·식물 기록(16절)·입은 옷 사진(19절) 올리기: 같은 종류 이름을 텔레그램 봇 기록도 쓰므로 동작(attach)까지 본다. 사진 없이 올린 줄은 files가 빈 목록, 저장 못 한 시도는 null.
const LIFE_LABELS = Object.freeze({habit: '식사 기록 올림', plant_record: '식물 기록 올림', outfit: '입은 옷 사진 올림'});
export const isLifeRow = r => r?.action === 'attach' && Object.hasOwn(LIFE_LABELS, r?.kind || '');
export const isExtRow = r => EXT_UNDO_KINDS.includes(r?.kind) || isLifeRow(r);
export const writeLabel = r => isLifeRow(r) ? LIFE_LABELS[r.kind] : r?.kind === 'document' && r.action === 'attach' ? '업무 자료 올림' : `${WRITE_KIND_LABELS[r?.kind] || '기록'} ${WRITE_ACTION_LABELS[r?.action] || ''}`.trim();
// ③ 첨부 줄(설계 11.6): 파일 수·크기만(이름은 기록에 없다). 붙이지 못한 시도는 '첨부 못 함'.
export const isAttachRow = r => r?.action === 'attach';
export const attachDone = r => isAttachRow(r) && Array.isArray(r?.files) && (r.files.length > 0 || isLifeRow(r));
export function fileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${n.toLocaleString('ko-KR')} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024).toLocaleString('ko-KR')} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
export function writeFiles(r) {
  if (!attachDone(r)) return isLifeRow(r) ? '저장 못 함' : '첨부 못 함';
  if (!r.files.length) return '사진 없음';
  const size = fileSize(r.file_bytes ?? r.files.reduce((sum, f) => sum + Number(f?.size_bytes || 0), 0));
  return `${isLifeRow(r) ? `사진 ${r.files.length}장` : `${r.files.length.toLocaleString('ko-KR')}개`}${size ? ` · ${size}` : ''}`;
}
const CHARS_CAP = 1000000;
export function writeChars(r) {
  if (isAttachRow(r)) return writeFiles(r);
  // 글자 수가 없는 줄(식사·형광펜·통화·가족 줄 — 글이 아닌 것을 고침)은 빈칸. 빈 값은 0자로 보이지 않게, CHARS_CAP은
  // 기록 함수(DB app_mcp_write_note의 least)가 빈 값 대신 적은 상한 숫자라 글자 수로 읽지 않는다.
  const num = v => v == null || Number(v) >= CHARS_CAP ? NaN : Number(v);
  const b = num(r?.chars_before), a = num(r?.chars_after);
  if (!Number.isFinite(a)) return '';
  if (r?.action === 'create' || !Number.isFinite(b)) return `${a.toLocaleString('ko-KR')}자`;
  return `${b.toLocaleString('ko-KR')}→${a.toLocaleString('ko-KR')}자`;
}
// 되돌리기 실패 문구(DB 거절 코드 → 일상어).
export function undoError(err) {
  const text = String(err?.message || err?.body?.message || err?.payload?.message || err || '');
  if (/STILL_ATTACHED/.test(text)) return '파일을 아직 떼지 못했어요. 잠시 뒤 다시 해 주세요.';
  if (/CHANGED|TRASH_NOT_FOUND/.test(text)) return '그 뒤에 또 바뀌어서 되돌리지 않았어요.';
  if (/NOT_FOUND/.test(text)) return '이미 되돌렸거나 찾을 수 없어요.';
  return '되돌리지 못했어요. 잠시 뒤 다시 해 주세요.';
}
export const toolLabel = t => TOOL_LABELS[t] || TOOL_LABELS[String(t || '').replace(/^app_mcp_/, '')] || String(t || '도구');
export const statusLabel = s => STATUS_LABELS[s] || String(s || '');

/** 이번 달 1일 0시(서울)를 UTC ISO로. 호출 수 세기의 시작점. */
export function monthStartIso(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600000);
  return new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), 1) - 9 * 3600000).toISOString();
}
export const COUNT_CAP = 10000;
export const countText = n => n >= COUNT_CAP ? `${COUNT_CAP.toLocaleString('ko-KR')}번 넘음` : `${Number(n || 0).toLocaleString('ko-KR')}번`;
