// 앱 점검 03: 수정하던 큰 창에서 [저장]을 누르고 답이 오기 전에 창을 닫았는데(Esc·✕·뒤로가기) 그 저장이 되지 않은 글을 잃지 않게 한다.
// 새로 쓰는 창은 '쓰던 글'(input-draft.js)이 서버에 남겨 두지만, 있는 글을 고치는 창은 그 길이 없어 이 탭 메모리에 들고 맨 위 알림 줄로 알린다(새로 고치면 사라진다 — 저절로 다시 여는 것은 막는다).
//   watchLate(놓친 글) → {open: 창이 아직 열려 있나, closed(): 창의 onClose에서 부름, run(쓴 것, 저장)}: 창이 닫힌 뒤 저장이 되지 않았으면 놓친 글(쓴 것, 결과)을 부른다.
//   keepLateEdit({name, value, text, base, changed, put, open, done}): 알림 줄 [이어 쓰기] [버리기].
//     put({value, text, base}) = 그 글 하나의 저장(화면과 상관없이 돈다), base = 고치기를 시작할 때의 글. open(창 값) = 그 글의 수정 창을 여는 함수(창 손잡이를 돌려준다). done(저장된 줄) = 화면 맞추기.
import {putNotice, removeNotice} from './notice-bar.js';
import {askConfirm, notify} from './small-notice.js';
import {bigWindowOpen} from './big-window-open.js';
import {saveAsking} from './save-guard.mjs';

const uid = () => globalThis.window?.KPTURuntime?.session?.read?.()?.user?.id || '';
const kept = new Map(); let seq = 0, owner = '';
export function watchLate(onLate) {
  let closed = false;
  return {
    get open() { return !closed; },
    closed() { closed = true; },
    async run(input, save) { const result = await save(); if (closed && result?.ok === false) onLate(input, result); return result; },
  };
}
function drop(key) { kept.delete(key); removeNotice(key); }
export function keepLateEdit(item, key = `late-edit-${++seq}`) {
  kept.set(key, item); owner = uid();
  const el = document.createElement('aside'), say = document.createElement('span');
  el.className = 'kptu-notice-line'; el.dataset.notice = 'late-edit'; el.setAttribute('aria-label', '저장하지 못한 글 알림');
  say.setAttribute('role', 'status'); say.textContent = `${item.name} — ${item.changed ? '그 사이 다른 곳에서 바뀌어 저장하지 않은 글이 있어요' : '저장하지 못한 글이 있어요'}`;
  const button = (text, look, run) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = look; b.onclick = () => run(b); return b; };
  el.append(say, button('이어 쓰기', 'kptu-notice-line-action', () => reopen(key)),
    button('버리기', '', async b => { if (await askConfirm(b, {text: '저장하지 못한 글을 버릴까요?', ok: '버리기', danger: true})) drop(key); })); // ui-words-ok 아직 저장한 적 없는 글(쓰던 글 줄과 같은 말)
  putNotice(key, {priority: 20, element: el});
}
function reopen(key) {
  const item = kept.get(key);
  if (!item || bigWindowOpen()) return;
  const keep = (input, more = {}) => keepLateEdit({...item, value: input.value, text: input.text, ...more}, key);
  const late = watchLate((input, result) => keep(input, {changed: !!result.changed}));
  const handle = item.open({doc: item.value, text: item.text, draft: true,
    save: input => late.run(input, async () => {
      try {
        const row = await saveAsking(base => item.put({value: input.value, text: input.text, base}), item.base, () => document.querySelector('#edWindow [data-edw-save]'), () => late.open);
        drop(key); item.done?.(row); notify('저장했어요', {record: false}); return {ok: true};
      } catch (error) { return {ok: false, changed: !!error?.fresh, message: error?.message || '저장하지 못했어요. 다시 눌러 주세요.'}; }
    }),
    // 뒤로가기는 묻지 않고 닫으므로 줄을 남긴다. 물음에서 닫기를 골랐으면 버린 것이다.
    onClose: r => { late.closed(); if (r.saved || r.saving) return; if (r.back) keep(r); else drop(key); }});
  if (!handle) notify('큰 창을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false});
}
globalThis.window?.addEventListener?.('kptu:before-reload', event => { if (event?.detail && kept.size) event.detail.otherDraft = true; });
// 로그인한 사람이 바뀌면 버린다(토큰만 새로 받은 것은 그대로).
globalThis.window?.addEventListener?.('kptu:session-changed', () => { if (uid() !== owner) for (const key of [...kept.keys()]) drop(key); });
