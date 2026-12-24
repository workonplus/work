// MIND-TAB ③(2026-12-24 사용자 결정 B '어디서나', docs/design/approved/mind-tab.md): 모든 화면 머리 줄의 ‖ 단추(이름표 '잠깐 멈춤')와
// 다시 볼 때 앱 안 알림. 누르면 어느 화면에서나 같은 잠깐 멈춤 겹(mind.js)이 열리고, 닫으면 보던 화면 그 자리다.
// - 전체 기능 키(full_app)가 있는 작업공간에만 단추를 만든다. 없으면 단추·표시·읽기 모두 없다(숨김이 아니라 만들지 않음). 자료는 서버 정책이 같은 키로 막는다.
// - 자리: 폰·폴드는 화면 이름 줄(.mobile-shell-header)의 이름(과 그 옆 작은 글) 바로 뒤(맨 끝은 화면마다 정해 둔 ＋·⋯ 자리라 비켜 둔다, 좁은 칸 24px), PC는 위 줄([data-app-topline])의 [+ 추가] 앞. 기능 답은 첫 그리기 전에 받아 둔 것이라
//   (menu-layout.js) 화면이 처음 보일 때 이미 자리에 있다(늦게 끼어들지 않음). 다른 단추의 폭은 바뀌지 않는다.
// - 표가 아직 없으면(DB 적용 전) 첫 읽기에서 알고 단추를 뗀다.
// - 알림: 기본 꺼짐(서버 설정 한 줄). 켠 사람만 다시 볼 때가 된 글이 있으면 단추에 점 하나 + 알림 한 줄. 글자는 고정 문장 하나뿐이고
//   받은 말·답은 읽지도 싣지도 않는다(읽는 것은 줄 id와 다시 볼 때뿐). 폰 알림(푸시)은 보내지 않는다 — 앱이 열려 있을 때만 보인다.
// 기기 저장 없음. 이 파일은 마음챙김 화면 프로그램(mind.js)을 미리 받지 않는다(누를 때·알림을 켠 사람만 받는다).
import {currentFeatures} from './menu-layout.js';

export const PAUSE_FEATURE = 'full_app', PAUSE_LABEL = '잠깐 멈춤', REMIND_TEXT = '다시 볼 글이 있어요';
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>';
const st = {gone: false, asked: false, remind: false, due: [], told: new Set(), timer: 0, scope: ''};
const allowed = () => { const f = currentFeatures(); return Array.isArray(f) && f.includes(PAUSE_FEATURE) && !st.gone; };
const scopeNow = () => { const c = window.KPTURuntime?.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; };
function make(kind) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = (kind === 'top' ? 'topline-btn' : 'icon-btn') + ' mind-pause-btn'; b.dataset.mindPause = kind; b.innerHTML = ICON;
  return b;
}
function paint() {
  const due = st.remind && st.due.length > 0;
  for (const b of document.querySelectorAll('[data-mind-pause]')) {
    b.title = PAUSE_LABEL; b.setAttribute('aria-label', due ? `${PAUSE_LABEL} · ${REMIND_TEXT}` : PAUSE_LABEL);
    if (due) b.dataset.due = '1'; else delete b.dataset.due;
  }
}
/** 단추를 있어야 할 모양으로 맞춘다(있으면 그대로, 없어야 하면 뗀다). */
export function syncPauseButton() {
  const on = allowed(), head = document.querySelector('#appView > .mobile-shell-header'), topline = document.querySelector('[data-app-topline]');
  for (const [host, kind] of [[head, 'head'], [topline, 'top']]) {
    if (!host) continue;
    const have = host.querySelector(':scope > [data-mind-pause]');
    if (on && !have) { const b = make(kind), name = kind === 'head' && (host.querySelector(':scope > [data-screen-note]') || host.querySelector(':scope > [data-mobile-view-name]')), add = kind === 'top' && host.querySelector(':scope > [data-quick-add]'); if (name) name.after(b); else if (add) add.before(b); else host.append(b); }
    else if (!on && have) have.remove();
  }
  paint();
  if (on && (!st.asked || st.scope !== scopeNow())) void ask();
}
// 알림 설정 한 줄만 읽는다(표가 없으면 단추를 뗀다). 켜져 있을 때만 다시 볼 때를 본다.
async function ask() {
  st.asked = true; st.scope = scopeNow();
  if (!st.scope.replace(':', '')) { st.asked = false; return; }
  try {
    // 앱 전체 잠금(앱 PIN)이 풀리기 전에는 자료를 한 줄도 부르지 않는다. 풀리면 아래 잠금 알림에서 다시 온다.
    const lock = await import('./feature-lock.js');
    await lock.ready();
    if (lock.appLocked()) { st.asked = false; return; }
    const data = await import('./mind-data.js'), got = await data.readRemind();
    if (got === null) { st.gone = true; syncPauseButton(); return; }
    st.remind = got; await watch();
  } catch (error) { console.error('mind remind', error?.name || 'Error'); }
}
async function watch() {
  clearTimeout(st.timer); st.timer = 0;
  if (!st.remind || !allowed() || shutByLock()) { st.due = []; paint(); return; }
  let rows;
  try { rows = await (await import('./mind-data.js')).readWaitTimes(); } catch (error) { console.error('mind remind', error?.name || 'Error'); return; }
  if (!rows) return;
  const now = Date.now(), at = r => new Date(r.review_at).getTime();
  st.due = rows.filter(r => at(r) <= now).map(r => r.id);
  paint();
  const fresh = st.due.filter(id => !st.told.has(id));
  if (fresh.length) {
    fresh.forEach(id => st.told.add(id));
    const {notify} = await import('./small-notice.js');
    notify(REMIND_TEXT, {record: false, ms: 8000, actions: [{label: '보기', run: ({close}) => { close?.(); void openDue(fresh[0]); }}]});
  }
  const next = rows.map(at).filter(t => t > now).sort((a, b) => a - b)[0];
  if (next) st.timer = setTimeout(() => void watch(), Math.min(next - now + 500, 2147000000));
}
// 앱 잠금 중에는 겹을 열지 않는다(잠금 화면 위로 적은 글이 보이지 않게).
const shutByLock = () => window.KPTUFeatureLock?.appLocked?.() === true;
async function mindModule() { return import('./mind.js'); }
async function openDue(id) {
  if (shutByLock()) return;
  try { await (await mindModule()).openReview(id); } catch (error) { console.error('mind open', error?.name || 'Error'); } }
async function openPause() {
  if (shutByLock()) return;
  try {
    const mind = await mindModule(), ok = await mind.openPause();
    if (!ok && mind.mindState().state === 'missing') { st.gone = true; syncPauseButton(); }
  } catch (error) { console.error('mind open', error?.name || 'Error'); }
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', event => { const b = event.target.closest?.('[data-mind-pause]'); if (b) { event.preventDefault(); void openPause(); } });
  window.addEventListener('kptu:menu-features', syncPauseButton);
  window.addEventListener('kptu:menu-layout-applied', syncPauseButton);
  window.addEventListener('kptu:feature-lock-changed', () => { if (shutByLock()) return; if (st.asked) void watch(); else syncPauseButton(); });
  window.addEventListener('kptu:mind-changed', () => void watch());
  window.addEventListener('kptu:mind-remind', event => { st.remind = !!event.detail?.on; void watch(); });
  // 같은 사람의 로그인 이어 가기(약 1시간마다)에도 오는 알림이다 — 사람·작업공간이 바뀐 때만 처음부터(같은 알림을 되풀이하지 않게).
  window.addEventListener('kptu:session-changed', () => { if (st.asked && st.scope === scopeNow()) return; clearTimeout(st.timer); Object.assign(st, {gone: false, asked: false, remind: false, due: [], timer: 0, scope: ''}); st.told.clear(); syncPauseButton(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && st.remind) void watch(); });
  syncPauseButton();
}
