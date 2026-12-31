// APP-다시열림(요청함 11/01 13:43): 폰 앱이 웹2 화면을 통째로 다시 여는(첫 화면 '업무 공간을 확인하고 있습니다.'가 다시 뜨는) 일을 줄인다.
// 폰 앱(KPTUAndroid)에서만 붙는다. 웹 브라우저에서는 기록 하나를 가리키는 주소로 새로 열 때(openStartAddress)만 쓴다.
// 1) KPTUAppNav.open(질의): 폰 알림·웹2 링크로 들어올 때 앱(MainActivity.openInPlace)이 먼저 이것을 부른다. 화면이 준비돼 있고
//    알아듣는 주소(?view=…&pane=… 또는 빈 주소=홈)면 기존 화면 이동(KPTURouter.go)으로 자리만 옮기고 true. 아니면 false → 앱이 지금처럼 통째로 연다.
//    기록 하나의 주소(요청 5180: 텔레그램 봇 [열기]의 ?view=basket&note=… 등)는 phone-link-open.js가 앱 안 여는 길로 그 기록을 연다.
//    질의 글 모양은 앱(ShellRules.inPlaceQuery)과 여기에서 두 번 거른다. 로그인 확인·권한은 그대로다(이미 열린 같은 사람 화면 안에서만 옮긴다).
// 2) 다시 연 기록: 앱은 다시 연 까닭을 종류·시각만 앱 메모리에 남긴다(ReopenRules.kt). 화면에는 보여 주지 않는다(요청함 11/04: 프로필 '다시 연 기록' 칸 삭제). 앱이 'reopen:list'로 묻는 답을 줄 수 있는 길만 앱에 남아 있다.
//    주소·내용·사람 정보는 없다. 기기에도 서버에도 저장하지 않는다(앱을 끄면 비고, 그 다음 첫 줄이 '앱 켬' 또는 '밖에서 꺼졌다 복원').
const BRIDGE = 'KPTUAppShell';
const QUERY = /^(\?[A-Za-z0-9_=&%.-]{0,200})?$/;
const NAME = /^[a-z][a-z0-9-]{0,31}$/;
const RECORD_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
// 기록 하나를 가리키는 칸 → 그 칸을 쓰는 화면. 앱 ShellRules.ITEM_VIEWS와 같다(tests/fixtures/app-link-cases.tsv를 두 쪽 시험이 읽음).
// rec = 그 화면에 있는 기록 하나(조직 기록·사업 기록·저장한 글·식물·자료실 파일), task·event = 구글 할 일·일정, day = 업무일지 그날.
const ITEMS = {rec: ['team', 'meetings', 'reports', 'reading', 'plants', 'library'], task: ['tasks'], event: ['calendar'], day: ['home'], note: ['basket'], doc: ['basket'], org: ['team'], meeting: ['meetings', 'reports'], report: ['meetings', 'reports'], folder: ['library'], date: ['calendar']};
// 둘이 함께 와도 되는 짝: 앞의 것이 열 기록, 뒤의 것은 그것이 든 조직·폴더·날.
const PAIRS = {rec: ['org', 'folder'], event: ['date']};
const TOKEN = /^[A-Za-z0-9_.-]{1,80}$/;
const SHAPE = {date: DAY, day: DAY, task: TOKEN, event: TOKEN};
const fits = (kind, id, view) => ITEMS[kind].includes(view) && (SHAPE[kind] || RECORD_ID).test(id);
const KEYS = new Set(['view', 'pane', ...Object.keys(ITEMS)]);

/** 질의 글 → {view, sub} (기록 하나의 주소면 item: {kind, id}도) 또는 null(이 길로 옮길 수 없음). 빈 질의는 홈. */
export function navTarget(query) {
  if (typeof query !== 'string' || !QUERY.test(query)) return null;
  let params;
  try { params = new URLSearchParams(query); } catch { return null; }
  for (const key of params.keys()) if (!KEYS.has(key)) return null;
  if ([...KEYS].some(key => params.getAll(key).length > 1)) return null;
  const view = params.get('view') || 'home';
  const sub = params.get('pane');
  if (!NAME.test(view) || (sub !== null && !NAME.test(sub))) return null;
  if (sub !== null && !params.has('view')) return null;
  const kinds = Object.keys(ITEMS).filter(key => params.has(key));
  if (!kinds.length) return {view, sub};
  const [kind] = kinds, id = params.get(kind);
  if (kinds.some(key => !fits(key, params.get(key), view))) return null;
  if (kinds.length > 2 || (kinds.length === 2 && !PAIRS[kind]?.includes(kinds[1]))) return null;
  if (sub !== null && !(kind === 'doc' && sub === 'note')) return null;
  return {view, sub, item: {kind, id, ...(kind === 'rec' ? {view} : {}), ...(kind === 'event' && kinds[1] ? {day: params.get('date')} : {})}};
}

/** 앱이 다시 연 까닭(종류) → 화면에 보일 말. */
export const KIND_LABEL = {
  start: '앱 켬',
  restore: '밖에서 꺼졌다 복원',
  recreate: '화면만 다시 만듦',
  engine: '화면 엔진 다시 시작',
  push: '알림으로 열기',
  link: '링크로 열기',
  widget: '위젯으로 열기',
  share: '공유 받기',
  signin: '로그인·연결 복귀',
  login: '로그인 화면으로 감',
  pull: '당겨서 최신화',
  version: '새 버전 최신화',
  session: '로그인한 사람 바뀜',
  bfcache: '뒤로 돌아온 화면 확인',
  retry: '[다시 시도]',
  web: '화면이 스스로 다시 엶',
};

const ENTRY = /^([a-z]{1,16})@(\d{10,15})$/;

/** 'reopen:list:<종류>@<ms>,…' → [{kind, at}] (새것이 위). 모양이 다르면 null. */
export function parseReopenList(data) {
  if (typeof data !== 'string' || !data.startsWith('reopen:list:')) return null;
  const body = data.slice('reopen:list:'.length);
  if (!body) return [];
  const out = [];
  for (const part of body.split(',')) {
    const m = ENTRY.exec(part);
    if (!m || !(m[1] in KIND_LABEL)) continue;
    out.push({kind: m[1], at: Number(m[2])});
  }
  return out.reverse();
}

const pad = n => String(n).padStart(2, '0');
export function entryText({kind, at}) {
  const d = new Date(at);
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} · ${KIND_LABEL[kind] || kind}`;
}

const openRecord = item => import('./phone-link-open.js').then(m => m.openAppLink(item));

export function startReopen(win = window, {openItem = openRecord} = {}) {
  if (win.__KPTU_PHONE_REOPEN__) return false;
  if (!/KPTUAndroid/i.test(win.navigator?.userAgent || '')) return false;
  win.__KPTU_PHONE_REOPEN__ = true;
  const run = item => { void Promise.resolve().then(() => openItem(item)).catch(err => console.warn('app link open', err?.name || 'Error')); };
  // 잠금 화면(PIN)이 앱 전체를 가렸거나 쓰던 화면을 붙들고 있으면(feature-lock.js held) 풀린 뒤에 간다 — 붙든 화면으로 먼저 돌아오고, 거기서
  // 쓰던 글 물음을 거친다. 통째로 다시 열면 붙들어 둔 글이 사라진다. 기다리는 것은 마지막에 누른 하나.
  let waiting = null;
  const shut = () => { const lock = win.KPTUFeatureLock; return !!(lock?.appLocked?.() || lock?.held?.()); };
  const LOCK_EVENTS = ['kptu:feature-lock-changed', 'kptu:view-changed'];
  const unlocked = () => queueMicrotask(() => { // 푸는 쪽이 붙든 화면으로 돌려보낸 다음에
    if (!waiting || shut()) return;
    const query = waiting; waiting = null;
    for (const type of LOCK_EVENTS) win.removeEventListener(type, unlocked);
    win.KPTUAppNav.open(query);
  });
  win.KPTUAppNav = {
    open(query) {
      const target = navTarget(query);
      if (!target) return false;
      if (win.__KPTU_TEAM_READY_STATE__ !== 'workspace') return false;
      const router = win.KPTURouter;
      if (typeof router?.go !== 'function') return false;
      if (shut()) {
        if (waiting === null) for (const type of LOCK_EVENTS) win.addEventListener(type, unlocked);
        waiting = query;
        return true;
      }
      if (target.item) { run(target.item); return true; }
      const {view, sub} = router.placeOf?.(target.view, target.sub) || target; // 옮긴 장의 옛 주소(요청 5505번)는 새 화면으로 — 아래 '아직 받지 않은 화면' 판정도 새 화면으로 본다
      // 열린 창·쓰던 글 확인은 화면 이동의 기존 길(kptu:before-view-change)이 맡는다. 거기서 멈추면 그 자리에 그대로 둔다(다시 열지 않음 = true).
      let held = false;
      const watch = event => { if (event.defaultPrevented) held = true; };
      win.addEventListener?.('kptu:before-view-change', watch);
      try {
        if (router.go(view, {source: 'delegated', sub}) !== false || held) return true;
        if (router.current === 'lock') return true; // 잠근 기능: 라우터가 잠금 화면으로 보냈고, 풀면 그 화면으로 간다
        // 아직 받지 않은 화면은 받은 뒤 옮긴다(go가 받기를 시작하고 false를 돌려줌).
        const lazy = win.KPTUViewLoader;
        return typeof lazy?.isLoaded === 'function' && !lazy.isLoaded(view);
      } catch {
        return false;
      } finally {
        win.removeEventListener?.('kptu:before-view-change', watch);
      }
    },
  };
  return true;
}

// 이 주소로 새로 열었을 때(폰 앱·웹 브라우저 모두): 화면이 주소에서 스스로 읽지 않는 기록(사업 보고 meeting·기록 하나 rec·일정 event)은 여기서 연다.
// 새로고침에 다시 열리지 않게 주소에서 지운다. loader-v2.js가 첫 화면을 띄운 뒤에 부른다.
const START = ['rec', 'event', 'meeting'];
export function openStartAddress(win = window, {openItem = openRecord} = {}) {
  try {
    const url = new URL(win.location.href), at = url.searchParams, kind = START.find(key => at.has(key));
    if (!kind) return false;
    const date = kind === 'event' && at.has('date') ? `&date=${at.get('date')}` : '';
    const target = navTarget(`?view=${at.get('view')}&${kind}=${at.get(kind)}${date}`);
    START.forEach(key => at.delete(key));
    if (at.get('view') === 'meetings') at.set('view', 'reports'); // 라우터가 쓰는 이름으로 — 같은 화면의 빈 뒤로가기 칸이 생기지 않게
    win.history.replaceState(win.history.state, '', url);
    if (!target?.item) return false;
    void Promise.resolve().then(() => openItem(target.item)).catch(err => console.warn('app link open', err?.name || 'Error'));
    return true;
  } catch { return false; /* 주소를 못 읽으면 목록 그대로 */ }
}

if (typeof window !== 'undefined' && window.document) { startReopen(); openStartAddress(); }
