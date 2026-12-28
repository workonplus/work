// MULTI-처음쓰는사람 ①(docs/design/new-user-start.md 2-2): 홈 그날 일정·할 일 칸이 읽기에 실패했을 때, 그 까닭이 '구글 연결이 아직 없음'
// 인지 '진짜 고장'인지를 서버 답으로 가른다. 읽기 실패 뒤에만 같은 Edge의 status(쓰기 없음, 소유자 JWT)를 한 번 묻는다 — 연결된 사람(운영자
// 포함)은 읽기가 성공하므로 이 묻기가 일어나지 않고 화면도 그대로다.
// - google-calendar ?action=status: 연결 행이 없으면 {connected:false}.
// - google-tasks ?action=status: 연결이 없으면 {connected:false}, 할 일 권한이 없으면 {needs_reconnect:true}.
// 연결 버튼은 일정 화면·할 일 화면과 같은 흐름이다(같은 Edge의 action=start가 준 주소로 이동). 새 저장소·새 Edge 없음.
import {connectText} from './connect-note.mjs';
const FN = {events:'google-calendar', tasks:'google-tasks'};

// 'none' = 연결한 적 없음, 'reconnect' = 연결은 있으나 권한을 다시 받아야 함, '' = 알 수 없음(진짜 고장으로 둔다).
export function linkFromStatus(kind, data) {
  if (!FN[kind] || !data || typeof data !== 'object') return '';
  if (data.connected === false) return 'none';
  if (kind === 'tasks' && data.needs_reconnect === true) return 'reconnect';
  return '';
}

// 서버가 답하지 않은 실패(시간 초과·끊김)는 '연결 없음'이 아니므로 묻지 않고 바로 고장으로 둔다 — 이미 다 기다린 칸을 또 기다리게 하지 않는다(요청 4823).
// 답이 온 실패도 묻기는 LINK_WAIT_MS까지만.
const NO_ANSWER = new Set(['timeout', 'network_error', 'aborted']);
export const LINK_WAIT_MS = 5000;
export async function googleLinkState(kind, rt = window.KPTURuntime, error = null) {
  if (!FN[kind] || !rt?.api || NO_ANSWER.has(error?.code)) return '';
  let timer = 0;
  const late = new Promise(done => { timer = setTimeout(() => done(null), LINK_WAIT_MS); });
  try { return linkFromStatus(kind, await Promise.race([rt.api(`/functions/v1/${FN[kind]}?action=status`), late])); } catch { return ''; } finally { clearTimeout(timer); }
}

// 폰 앱에서 시작했는지(끝난 뒤 앱으로 돌아오게 서버에 알린다). 구글 연결을 시작하는 모든 곳이 이 판정을 쓴다.
export const googlePlatform = () => /KPTUAndroid/i.test(navigator.userAgent) || new URLSearchParams(location.search).get('native') === 'android' ? 'android' : 'web';

// 구글 연결 화면으로 이동한다. 주소를 받지 못하면 오류를 던진다(부르는 쪽이 한 줄로 알린다).
export async function startGoogleLink(kind, rt = window.KPTURuntime) {
  if (!FN[kind]) throw new Error('kind');
  const data = await rt.api(`/functions/v1/${FN[kind]}?action=start&platform=${googlePlatform()}`);
  if (!data?.url) throw new Error('연결 주소를 받지 못했어요.');
  location.href = data.url;
}

// 다른 화면(노트 달력 칸)의 [연결]: 일정 화면으로 옮긴 뒤(쓰던 글은 라우터가 늘 하던 대로 저장) 바로 구글 연결을 시작한다.
// 예전에는 일정 화면만 열려, 연결 단추가 접힌 [구글 캘린더 ▾] 칸 안에 있어 보이지 않았다. 시작하지 못하면 그 칸을 펼쳐 단추를 보인다.
const ARRIVE_MS = 30000; // 옮기지 않기로 했으면(저장 물음에 [머물기]) 나중에 연 일정 화면에서 갑자기 시작하지 않는다
export function connectCalendarFromAway(rt = window.KPTURuntime, win = window) {
  const start = () => startGoogleLink('events', rt).catch(async () => (await import('./calendar-google-panel.js')).setGooglePanelOpen(true));
  if (win.KPTURouter?.current === 'calendar') return void start();
  const until = Date.now() + ARRIVE_MS;
  const arrived = event => { win.removeEventListener('kptu:view-changed', arrived); if (event.detail?.view === 'calendar' && Date.now() < until) void start(); };
  win.addEventListener('kptu:view-changed', arrived);
  win.KPTURouter?.go?.('calendar');
}

// 화면 글(사용자 11/13: "~하면 ~가 여기 보여요"). 버튼 글은 연결 안내 공용 부품(connect-note.mjs) 규칙 그대로 —
// S62-16 TASK-구글할일연결문구: 처음 = '연결', 권한만 빠짐 = '구글 할 일 다시 연결'('다시'만 있는 버튼 없음).
export const LINK_TEXT = Object.freeze({
  events:{none:{line:'구글 캘린더를 연결하면 그날 일정이 여기 보여요.', button:connectText('calendar', 'none').button}},
  tasks:{
    none:{line:'구글 할 일을 연결하면 할 일이 여기 보여요.', button:connectText('tasks', 'none').button},
    reconnect:{line:'구글 할 일 권한이 빠졌어요. 다시 연결하면 할 일이 여기 보여요.', button:connectText('tasks', 'reconnect').button},
  },
});
export const linkText = (kind, link) => LINK_TEXT[kind]?.[link] || null;
