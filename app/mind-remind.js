// MIND-TAB: 다시 볼 때 앱 안 알림. 기본 꺼짐(서버 설정 한 줄, 마음챙김 첫 화면의 [알림 켜기]). 켠 사람만 다시 볼 때가 된 글이 있으면 어느 화면에서나 알림 한 줄.
// - 글자는 고정 문장 하나뿐이고 받은 말·답은 읽지도 싣지도 않는다(읽는 것은 줄 id와 다시 볼 때뿐). [보기]는 마음챙김 화면으로 가서 그 글을 연다.
// - 머리 줄에는 아무것도 만들지 않는다(잠깐 멈춤은 마음챙김 화면 안에만 — 2026-12-25 사용자 결정). 폰 알림(푸시)은 보내지 않는다.
// - 전체 기능 키(full_app)가 있는 작업공간만. 표가 아직 없으면(DB 적용 전) 첫 읽기에서 알고 멈춘다. 기기 저장 없음. 마음챙김 화면 프로그램(mind.js)은 [보기]를 누를 때만 받는다.
import {currentFeatures} from './menu-layout.js';

export const REMIND_FEATURE = 'full_app', REMIND_TEXT = '다시 볼 글이 있어요';
const st = {gone: false, asked: false, remind: false, told: new Set(), timer: 0, scope: ''};
const allowed = () => { const f = currentFeatures(); return Array.isArray(f) && f.includes(REMIND_FEATURE) && !st.gone; };
const scopeNow = () => { const c = window.KPTURuntime?.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; };
// 앱 잠금 중에는 알리지도 열지도 않는다(잠금 화면 위로 적은 글이 보이지 않게).
const shutByLock = () => window.KPTUFeatureLock?.appLocked?.() === true;
const start = () => { if (allowed() && (!st.asked || st.scope !== scopeNow())) void ask(); };
// 알림 설정 한 줄만 읽는다. 켜져 있을 때만 다시 볼 때를 본다.
async function ask() {
  st.asked = true; st.scope = scopeNow();
  if (!st.scope.replace(':', '')) { st.asked = false; return; }
  try {
    // 앱 전체 잠금(앱 PIN)이 풀리기 전에는 자료를 한 줄도 부르지 않는다. 풀리면 아래 잠금 알림에서 다시 온다.
    const lock = await import('./feature-lock.js');
    await lock.ready();
    if (lock.appLocked()) { st.asked = false; return; }
    const got = await (await import('./mind-data.js')).readRemind();
    if (got === null) { st.gone = true; return; }
    st.remind = got; await watch();
  } catch (error) { console.error('mind remind', error?.name || 'Error'); }
}
async function watch() {
  clearTimeout(st.timer); st.timer = 0;
  if (!st.remind || !allowed() || shutByLock()) return;
  let rows;
  try { rows = await (await import('./mind-data.js')).readWaitTimes(); } catch (error) { console.error('mind remind', error?.name || 'Error'); return; }
  if (!rows) return;
  const now = Date.now(), at = r => new Date(r.review_at).getTime(), fresh = rows.filter(r => at(r) <= now && !st.told.has(r.id));
  if (fresh.length) {
    fresh.forEach(r => st.told.add(r.id));
    const {notify} = await import('./small-notice.js');
    notify(REMIND_TEXT, {record: false, ms: 8000, actions: [{label: '보기', run: ({close}) => { close?.(); openDue(fresh[0].id); }}]});
  }
  const next = rows.map(at).filter(t => t > now).sort((a, b) => a - b)[0];
  if (next) st.timer = setTimeout(() => void watch(), Math.min(next - now + 500, 2147000000));
}
// 마음챙김 화면으로 간 뒤 그 글을 연다(이미 그 화면이면 바로).
function openDue(id) {
  if (shutByLock()) return;
  const open = () => import('./mind.js').then(mind => mind.openReview(id)).catch(error => console.error('mind open', error?.name || 'Error'));
  if (window.KPTURouter?.current === 'mind') { void open(); return; }
  window.addEventListener('kptu:view-changed', event => { if (event.detail?.view === 'mind') void open(); }, {once: true});
  window.KPTURouter?.go?.('mind');
}
if (typeof document !== 'undefined') {
  window.addEventListener('kptu:menu-features', start);
  window.addEventListener('kptu:menu-layout-applied', start);
  window.addEventListener('kptu:feature-lock-changed', () => { if (shutByLock()) return; if (st.asked) void watch(); else start(); });
  window.addEventListener('kptu:mind-changed', () => void watch());
  window.addEventListener('kptu:mind-remind', event => { st.remind = !!event.detail?.on; void watch(); });
  // 같은 사람의 로그인 이어 가기(약 1시간마다)에도 오는 알림이다 — 사람·작업공간이 바뀐 때만 처음부터(같은 알림을 되풀이하지 않게).
  window.addEventListener('kptu:session-changed', () => { if (st.asked && st.scope === scopeNow()) return; clearTimeout(st.timer); Object.assign(st, {gone: false, asked: false, remind: false, timer: 0, scope: ''}); st.told.clear(); start(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && st.remind) void watch(); });
  start();
}
