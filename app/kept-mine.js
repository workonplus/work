// 앱 점검 03 나머지: 화면부터 바꾸는 칸(보드 상자·식사·운동 기록)에서 '다른 곳에서 바뀌었어요' 물음에 그대로 두기로 하면 쓴 것이 화면에서 다른 곳의 것으로 바뀐다.
// 예전에는 10초짜리 작은 알림에서만 되찾을 수 있었다 — 쓴 것을 이 탭 메모리에 들고 맨 위 알림 줄로 남겨, 고를 때까지 되찾을 수 있게 한다(새로 고치면 사라진다. 기기에 저장하지 않는다).
//   keepMine(key, name, run): 줄 '[name] — 다른 곳에서 바뀌어 저장하지 않은 내 글이 있어요 [내 글로 저장] [버리기]'. 같은 대상(key)은 줄 하나. run() = 내 것을 다시 저장(걸지 못했으면 false → 줄을 남긴다).
//     gone = [버리기]를 고른 뒤 할 일(그 글과 함께 넣던 것을 치우기).
//   hasMine(key): 그 줄이 아직 남아 있나.  dropMine(key): 그 대상이 저장됐거나 없어졌다 — 줄을 거둔다.
// 알림 줄 자리(notice-bar.js)는 화면에서만 불러온다 — 데이터 모듈이 이 파일을 불러도 node 시험에서 돌 수 있게.
import {askConfirm} from './small-notice.js';

const uid = () => globalThis.window?.KPTURuntime?.session?.read?.()?.user?.id || '';
const kept = new Map(); let owner = '', bar = null;
const noticeBar = () => (bar ||= import('./notice-bar.js'));
const id = key => `kept-mine-${key}`;
function drop(key) { if (!kept.delete(key)) return; void noticeBar().then(m => { if (!kept.has(key)) m.removeNotice(id(key)); }); }
export const hasMine = key => kept.has(String(key));
export const dropMine = key => drop(String(key));
export function keepMine(key, name, run, {why = '다른 곳에서 바뀌어', gone = null} = {}) {
  key = String(key); owner = uid();
  const doc = globalThis.document; if (!doc) return;
  const el = doc.createElement('aside'), say = doc.createElement('span'), item = {el};
  const button = (text, look, act) => { const b = doc.createElement('button'); b.type = 'button'; b.textContent = text; b.className = look; b.onclick = () => act(b); return b; };
  el.className = 'kptu-notice-line'; el.dataset.notice = 'kept-mine'; el.setAttribute('aria-label', '저장하지 않은 내 글 알림');
  say.setAttribute('role', 'status'); say.textContent = `${name} — ${why} 저장하지 않은 내 글이 있어요`;
  // [내 글로 저장]: 줄이 남아 있는 동안 다시 저장을 건다(부르는 쪽이 hasMine으로 '그때 본 글 위에만'을 가린다) → 그다음 줄을 거둔다.
  el.append(say, button('내 글로 저장', 'kptu-notice-line-action', () => { if (kept.get(key) !== item || run() === false) return; if (kept.get(key) === item) drop(key); }),
    button('버리기', '', async b => { if (await askConfirm(b, {text: '저장하지 못한 글을 버릴까요?', ok: '버리기', danger: true}) && kept.get(key) === item) { drop(key); gone?.(); } })); // ui-words-ok 아직 저장한 적 없는 글(쓰던 글 줄과 같은 말)
  kept.set(key, item);
  void noticeBar().then(m => { if (kept.get(key) === item) m.putNotice(id(key), {priority: 20, element: el}); });
}
// 로그인한 사람이 바뀌면 버린다(토큰만 새로 받은 것은 그대로).
globalThis.window?.addEventListener?.('kptu:session-changed', () => { if (uid() !== owner) for (const key of [...kept.keys()]) drop(key); });
globalThis.window?.addEventListener?.('kptu:before-reload', event => { if (event?.detail && kept.size) event.detail.otherDraft = true; });
