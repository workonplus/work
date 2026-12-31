// TGSEND2 PR4(요청 4636): 앱이 열려 있을 때 기다리는 텔레그램 확인을 맨 위 알림 줄(notice-bar.js)로 저절로 보인다 — 휴대폰 알림이 없어도.
// - 서버 허용 표(tg_send)에 있는 사람만 묻는다. 없으면 요청도 줄도 없다(막는 것은 서버).
// - 새 주기 확인은 없다: 시작할 때, 앱·탭이 다시 보일 때(공용 onResume), PC 창으로 돌아올 때만 읽는다.
// - 확인 칸이 열려 있는 장에서는 줄을 내린다(같은 안내 두 곳 금지). ✕는 그 초안만(초안은 10분이면 끝나므로 메모리에만).
import {putNotice, removeNotice} from './notice-bar.js';
import {makeLine} from './notice-lines.js';
import {onResume} from './load-deadline.js';
import {myFeatures} from './my-features.js';
import {onWaiting, refreshWaiting, waitingNow} from './tg-confirm-data.js';

const KEY = 'tg-confirm', AGAIN_MS = 3000;

export async function startTgConfirmNotice({rt = window.KPTURuntime, win = window} = {}) {
  if (!(await myFeatures(rt)).includes('tg_send')) return null;
  const closed = new Set();
  let asked = 0, expiry = 0;
  const onPage = () => win.KPTURouter?.current === 'settings' && win.KPTURouter.sub === 'tgsend';
  function paint() {
    clearTimeout(expiry);
    const d = waitingNow()?.drafts.find(x => !closed.has(x.id) && Date.parse(x.until) > Date.now());
    if (!d || onPage()) { removeNotice(KEY); return; }
    const el = makeLine(KEY, '보낼 글 확인 안내', '보기');
    el.querySelector('[role="status"]').textContent = `텔레그램 보낼 글 확인 · ${d.people[0]?.name || ''}${d.people.length > 1 ? ` 외 ${d.people.length - 1}명` : ''}`;
    el.querySelector('[data-notice-act]').onclick = () => win.KPTURouter?.go?.('settings', {source: 'delegated', sub: 'tgsend'});
    el.querySelector('[data-notice-close]').onclick = () => { closed.add(d.id); paint(); };
    putNotice(KEY, {priority: 5, element: el});
    expiry = setTimeout(paint, Math.max(0, Date.parse(d.until) - Date.now()) + 500);
  }
  function ask() {
    if (Date.now() - asked < AGAIN_MS) return;
    asked = Date.now();
    void refreshWaiting(rt).catch(() => {}); // 못 읽으면 앞 줄 그대로
  }
  const off = [onWaiting(paint), onResume(ask)];
  win.addEventListener('focus', ask);
  win.addEventListener('kptu:view-changed', paint);
  win.addEventListener('kptu:sub-changed', paint);
  const owner = rt?.session?.read?.()?.user?.id;
  win.addEventListener('kptu:session-changed', function changed(event) {
    if (owner && event.detail?.session?.user?.id === owner) return;
    for (const fn of off) fn();
    clearTimeout(expiry); removeNotice(KEY);
    win.removeEventListener('focus', ask); win.removeEventListener('kptu:view-changed', paint);
    win.removeEventListener('kptu:sub-changed', paint); win.removeEventListener('kptu:session-changed', changed);
  });
  paint(); ask();
  return {ask};
}
