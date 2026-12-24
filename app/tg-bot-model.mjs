// TGBOT PR4(설계 docs/design/tg-bot-commands.md 4·5절 B3, tg-bot-build.md 1절): 내 프로필 '텔레그램 봇 연결' 장의 글자·판단(화면 없이 시험).
// 화면 주인은 tg-bot-settings.js 하나. 여기에는 서버 답 → 화면 상태, 거절 코드 → 일상어, 열어도 되는 주소 판정만 둔다.
// 화면 판정은 편의일 뿐이다. 실제로 막는 것은 서버(tg-bot 함수의 허용 확인·DB 문지기)다.
import {AREAS} from './mcp-read-model.mjs';

/** 서버 허용 표(app_operator_features)의 기능 이름. 이 이름이 있는 작업공간에만 줄을 그리고 서버에 묻는다. */
export const BOT_FEATURE = 'tg_bot';
/** 연결 표(app_mcp_clients)에서 봇 줄을 가리는 종류. */
export const BOT_KIND = 'bot';
/** 서버 state: off 연결 없음 · linked 동의 끝·텔레그램 짝짓기 전 · ready 쓰는 중 · broken 열쇠가 못 쓰게 됨. */
export const STATES = Object.freeze(['off', 'linked', 'ready', 'broken']);

const BOT_NAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;

/** tg-bot status 답 → 화면 상태. 모르는 값·빈 답은 null(장 없음). 사람 번호·방 번호·열쇠는 서버가 주지 않고 화면도 담지 않는다. */
export function botState(answer) {
  if (!answer || answer.ok !== true || !STATES.includes(answer.state)) return null;
  return {
    state: answer.state,
    ready: answer.ready === true,
    botName: typeof answer.bot_username === 'string' && BOT_NAME.test(answer.bot_username) ? answer.bot_username : '',
    linkedAt: typeof answer.linked_at === 'string' ? answer.linked_at : '',
    pairedAt: typeof answer.paired_at === 'string' ? answer.paired_at : '',
    tgName: accountName(answer.tg_name),
  };
}

/** 연결된 텔레그램 계정 이름 한 줄(서버가 텔레그램에 물어 준 값). 보이지 않는 글자·줄바꿈을 지우고 80자까지. 없으면 빈 글자(줄을 그리지 않는다). */
export function accountName(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

/** 서버 함수가 아직 없을 때(봇 첫 배포 전, 404)의 화면 상태: 연결 없음·준비 전. 연결 줄이 있는 작업공간에서만 쓴다(읽을 영역은 미리 고를 수 있다). */
export const ABSENT_STATE = Object.freeze({state: 'off', ready: false, botName: '', linkedAt: '', pairedAt: '', tgName: ''});
export const isAbsent = err => err?.status === 404;
/** 끊기 답 확인: 서버가 보관 줄(열쇠·짝)까지 비웠다고 답했을 때만 참. state가 off가 아니거나 cleared가 거짓이면 끊었다고 하지 않는다. */
export const disconnectDone = answer => !!answer && answer.ok === true && answer.state === 'off' && answer.cleared !== false;

/** 첫 화면 줄 오른쪽 요약(텔레그램 보내기 줄과 같은 말). */
export const summaryText = s => (!s ? '' : s.state === 'off' && !s.ready ? '준비 중' : s.state === 'ready' ? '연결됨' : s.state === 'off' ? '꺼짐' : s.state === 'broken' ? '다시 연결 필요' : '연결하는 중');
/** 장 안 '연결' 줄 오른쪽 글. */
export const stateText = s => (!s ? '' : s.state === 'ready' ? (s.botName ? `연결됨 · @${s.botName}` : '연결됨')
  : s.state === 'off' ? (s.ready ? '연결 안 됨' : '준비 중') : s.state === 'broken' ? '다시 연결 필요' : '연결하는 중');

/** 연결 표의 봇 줄 → 화면이 쓰는 값. 줄이 없거나 종류가 다르면 null(읽을 영역 묶음 없음). */
export function botRow(rows) {
  const row = (Array.isArray(rows) ? rows : []).find(r => r && typeof r === 'object' && r.kind === BOT_KIND);
  if (!row || typeof row.workspace_id !== 'string' || typeof row.client_id !== 'string' || !row.workspace_id || !row.client_id) return null;
  return {
    workspaceId: row.workspace_id,
    clientId: row.client_id,
    revokedBefore: row.revoked_before || null,
    // 봇 연결은 읽기 영역을 모두 켜고 시작한다(D-B4). 꺼 둔 칸(false)만 꺼짐.
    areas: Object.fromEntries(AREAS.map(a => [a.key, row[`area_${a.key}`] !== false])),
  };
}
export const isArea = key => AREAS.some(a => a.key === key);

/** 동의를 시작할 주소: 우리 서버(Supabase)의 OAuth 입구일 때만 그대로. 그 밖은 ''(브라우저를 보내지 않는다). */
export function safeAuthorizeUrl(raw, serverUrl) {
  if (typeof raw !== 'string' || !raw || typeof serverUrl !== 'string') return '';
  try {
    const u = new URL(raw), base = new URL(serverUrl);
    if (u.protocol !== 'https:' || u.username || u.password || u.origin !== base.origin || u.pathname !== '/auth/v1/oauth/authorize') return '';
    return u.href;
  } catch { return ''; }
}

/** 텔레그램 방을 여는 주소: https://t.me/<봇 이름>(뒤에 start 값 하나까지)일 때만 그대로. */
export function safeTelegramUrl(raw) {
  if (typeof raw !== 'string' || !raw) return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.hostname !== 't.me' || u.port || u.username || u.password || u.hash) return '';
    if (!BOT_NAME.test(u.pathname.slice(1))) return '';
    const keys = [...u.searchParams.keys()];
    if (keys.some(k => k !== 'start') || keys.length > 1) return '';
    if (keys.length && !/^[A-Za-z0-9_-]{1,64}$/.test(u.searchParams.get('start'))) return '';
    return u.href;
  } catch { return ''; }
}
export const botChatUrl = s => (s?.botName ? `https://t.me/${s.botName}` : '');

// 동의하고 돌아왔을 때 주소에 붙는 값(?tgbot=linked|failed|denied) → 장 안 한 줄. 모르는 값은 말하지 않는다.
const BACK = Object.freeze({
  linked: {text: '', error: false},
  failed: {text: '연결하지 못했어요. 다시 해 주세요.', error: true},
  denied: {text: '허락하지 않아 연결하지 않았어요.', error: true},
});
export const backResult = value => (Object.hasOwn(BACK, String(value)) ? {key: String(value), ...BACK[String(value)]} : null);

// 서버 거절 코드(tg-bot 함수) → 일상어. 모르는 코드는 한 가지 말로.
const ERRORS = Object.freeze({
  NOT_ALLOWED: '이 계정에서는 쓸 수 없어요.',
  NOT_READY: '서버 준비가 아직 안 됐어요(관리자 설정 필요).',
  NOT_LINKED: '먼저 연결을 시작해 주세요.',
  RATE_LIMITED: '너무 자주 눌렀어요. 잠시 뒤 다시 해 주세요.',
  UPSTREAM_UNAVAILABLE: '텔레그램에 닿지 못했어요. 잠시 뒤 다시 해 주세요.',
  BAD_URL: '열 주소가 올바르지 않아 열지 않았어요.',
  DISCONNECT: '끊지 못했어요. 한 번 더 눌러 주세요.',
});
// 서버가 짧은 이름(error 칸)을 주면 그 이름으로, 없으면 HTTP 상태로 가른다(503은 준비 전과 텔레그램 불통이 같아 한 가지 말로).
const BY_STATUS = Object.freeze({401: 'NOT_ALLOWED', 403: 'NOT_ALLOWED', 409: 'NOT_LINKED', 429: 'RATE_LIMITED'});
export const errorText = err => ERRORS[String(err?.serverCode || '')] || ERRORS[String(err?.code || '')] || ERRORS[BY_STATUS[err?.status]]
  || '하지 못했어요. 잠시 뒤 다시 해 주세요.';
