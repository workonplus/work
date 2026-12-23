// SHARE-저장하나(요청 4992): 폰 [공유]로 앱이 새로 열릴 때 첫 화면을 공유한 것이 들어가는 화면으로 정한다(loader-v2.js가 첫 화면을 고르기 전에 부름).
// 새 앱은 처음부터 맞는 주소로 연다(ShellRules.shareHome). 이미 깔린 옛 앱은 무엇을 공유하든 ?view=basket(잊지 말기)로 여므로,
// 첫 화면을 그리기 전에 앱 다리로 공유한 칸(target)을 한 번 물어 주소만 고쳐 쓴다 — 잊지 말기를 그렸다가 바꾸지 않는다.
// 로그인하고 돌아온 때(?handoff=)는 주소에 번호가 없으므로 앱이 들고 있는 공유가 있는지 빈 번호로 묻는다.
// 앱이 답하지 않으면(ASK_MS) 받은 주소 그대로 연다. 받기·저장은 basket-share.js가 그대로 한다. 기기 저장 없음.
import {isShareId, parseShareList} from './share-intake-model.mjs';

export const ASK_MS = 1200;
/** 공유 칸 → 화면. 기본 공유(basket = '노트로 보내기')도 노트로 들어간다. 옛 앱의 '저장'(news)은 저장한 글. */
export const SHARE_PLACES = Object.freeze({
  news: Object.freeze({view: 'reading', sub: null}), reading: Object.freeze({view: 'reading', sub: null}),
  note: Object.freeze({view: 'basket', sub: 'note'}), basket: Object.freeze({view: 'basket', sub: 'note'}), task: Object.freeze({view: 'tasks', sub: null}),
});
export const sharePlace = target => SHARE_PLACES[target] || SHARE_PLACES.basket;

/** 시작 주소의 물음표 뒤 → 다시 물어야 하나. {id}('' = 앱이 든 것) 또는 null(묻지 않음). */
export function startAsk(search) {
  const q = new URLSearchParams(search || '');
  if (isShareId(q.get('share'))) return {id: q.get('share'), known: q.get('view') !== 'basket' || q.get('pane') === 'note'};
  return q.has('handoff') ? {id: '', known: false} : null;
}
/** 화면 칸만 바꾼 물음표 뒤(번호·다른 칸은 그대로). */
export function placedSearch(search, target) {
  const q = new URLSearchParams(search || ''), place = sharePlace(target);
  q.set('view', place.view);
  if (place.sub) q.set('pane', place.sub); else q.delete('pane');
  return '?' + q;
}
/** 앱에 묻고 {target} 또는 null. 주소가 이미 맞으면(새 앱) 묻지 않고 {target:null}. */
export function askShareStart(win = window, search = win.location.search, ms = ASK_MS) {
  const ask = startAsk(search);
  if (!ask) return Promise.resolve(null);
  if (ask.known) return Promise.resolve({target: null});
  const bridge = win.KPTUAppShell;
  if (typeof bridge?.postMessage !== 'function' || typeof bridge.addEventListener !== 'function') return Promise.resolve(null);
  return new Promise(resolve => {
    let timer = 0;
    const hear = event => {
      const data = typeof event?.data === 'string' ? event.data : '';
      if (data === 'share:none') return end(null);
      if (!data.startsWith('share:list:')) return;
      const list = parseShareList(data.slice('share:list:'.length));
      if (list && (!ask.id || list.id === ask.id)) end({target: list.target});
    };
    const end = value => { clearTimeout(timer); try { bridge.removeEventListener?.('message', hear); } catch { /* 옛 다리 */ } resolve(value); };
    timer = setTimeout(() => end(null), ms);
    bridge.addEventListener('message', hear);
    try { bridge.postMessage('share:get:' + ask.id); } catch { end(null); }
  });
}
/** 로그인이 확인된 뒤, 라우터가 주소를 읽기 전에: 답대로 주소를 고친다. __KPTU_SHARE_START__ = 이 화면은 공유로 새로 열렸다(basket-share.js가 뒤로 가기를 정함). */
export function placeShareStart(win, answer) {
  if (!answer) return false;
  win.__KPTU_SHARE_START__ = true;
  if (!answer.target) return true;
  win.history.replaceState(win.history.state, '', win.location.pathname + placedSearch(win.location.search, answer.target) + win.location.hash);
  return true;
}
