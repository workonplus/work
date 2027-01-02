// S71-62 PHOTO-설명(사용자 결정 2026-11-26: 설명과 태그를 나누지 않고 '설명' 하나로).
// - 크게 보기 [수정 ▾] '설명' = 그 한 장의 설명 바꾸기(지금 설명이 칸에 채워짐). 고르기 [메뉴] '설명 붙이기' = 고른 사진마다 있던 설명 뒤에 더하기.
// - 칸 하나에 문장이든 낱말이든 자유롭게. 칸 아래 자주 쓴 낱말 칩(서버 desc-words)을 누르면 칸 끝에 한 번 넣는다. 따로 '태그' 칸·목록 관리는 없다.
// - 모든 사진(원드라이브·폰·구글 드라이브)이 같은 창이다. 어디에 저장하는지는 photo-desc-store.js 한 곳이 정한다(이슈 5643번). 기기 저장 없음. 글은 그릴 때 늘 글자(textContent)로만 넣는다.
// - 크게 보기 [정보] 칸에서는 이 창 없이 그 자리에서 적는다(photos-desc-link.js).
import {createDescStore, descErrorText, savedText, whyText} from './photo-desc-store.js';
import {DESC_MAX, tidyDesc, descLength as len, addWord, canSave} from './photo-desc-model.mjs';
import {notify} from './small-notice.js';
import {waitInlineHtml} from './wait-state.js';
import {dialogLeave} from './sheet-written.js';

let dialog = null, leaving = null, state = null, layer = null, words = null, wordsFor = '';
const $ = sel => dialog.querySelector(sel);

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'photoDescDialog'; dialog.className = 'photo-desc-sheet'; dialog.setAttribute('aria-labelledby', 'photoDescTitle');
  dialog.innerHTML = `<header class="pd-head"><h2 id="photoDescTitle" data-pd-title>설명</h2><button type="button" class="icon-btn" data-pd-close aria-label="닫기">×</button></header>
<div class="pd-body"><textarea data-autogrow id="photoDescText" class="pd-text" data-pd-text aria-labelledby="photoDescTitle" rows="3" maxlength="${DESC_MAX}" placeholder="무엇이 찍혔는지, 어디서·누구와 — 낱말만 써도 돼요" autocomplete="off"></textarea>
<div class="pd-words" data-pd-words role="group" aria-label="자주 쓴 낱말" hidden></div></div>
<footer class="pd-foot"><p class="status" data-pd-status role="status" aria-live="polite"></p><span class="pd-count" data-pd-count aria-hidden="true"></span><button type="button" class="primary" data-pd-save disabled>저장</button></footer>`;
  document.body.append(dialog);
  // 쓰던 글이 있으면 뒤로가기·✕·바깥·Esc 모두 먼저 묻는다(요청 5553번).
  leaving = dialogLeave(dialog, {dirty: () => !!state && tidyDesc($('[data-pd-text]').value) !== state.before, busy: () => !!state?.saving, close});
  dialog.addEventListener('cancel', e => { e.preventDefault(); leaving.leave(); });
  dialog.addEventListener('click', e => {
    if (e.target === dialog) return leaving.onBackdrop();
    if (e.target.closest('[data-pd-close]')) return leaving.leave();
    if (e.target.closest('[data-pd-save]')) return void save();
    const chip = e.target.closest('[data-pd-word]');
    if (chip && state && !state.saving) {
      const box = $('[data-pd-text]');
      box.value = addWord(box.value, chip.dataset.pdWord); paint(); box.focus({preventScroll: true});
    }
  });
  dialog.addEventListener('input', () => paint());
  return dialog;
}
const say = (text, error = false) => { const el = $('[data-pd-status]'); el.textContent = text || ''; el.className = 'status' + (error ? ' error' : ''); };
function paint() {
  if (!state) return;
  const value = tidyDesc($('[data-pd-text]').value), n = len(value);
  $('[data-pd-count]').textContent = `${n}/${DESC_MAX}`;
  $('[data-pd-save]').disabled = state.saving || state.loading || !canSave({mode: state.mode, text: value, before: state.before});
  const used = new Set(value.split(/\s/));
  dialog.querySelectorAll('[data-pd-word]').forEach(b => b.setAttribute('aria-pressed', String(used.has(b.dataset.pdWord))));
}
function paintWords() {
  const box = $('[data-pd-words]');
  const list = Array.isArray(words) ? words.filter(w => typeof w === 'string' && w).slice(0, 12) : [];
  box.replaceChildren(...list.map(w => Object.assign(document.createElement('button'), {type: 'button', className: 'pd-word', textContent: w, title: `'${w}' 넣기`})));
  [...box.children].forEach((b, i) => { b.dataset.pdWord = list[i]; });
  box.hidden = !list.length;
  paint();
}
async function loadWords(store, owner) {
  if (wordsFor === owner && words) return paintWords();
  wordsFor = owner; words = null; paintWords();
  const got = await store.words().catch(() => []); // 못 읽으면 칩만 안 보인다
  if (wordsFor === owner) { words = got; if (state) paintWords(); }
}
function close() {
  const l = layer; layer = null; l?.close();
  if (dialog?.open) dialog.close();
  const t = state?.trigger; state = null;
  if (t?.isConnected) t.focus({preventScroll: true});
}
async function save() {
  if (!state || state.saving) return;
  const text = tidyDesc($('[data-pd-text]').value);
  if (len(text) > DESC_MAX) return say(`${DESC_MAX}자까지 쓸 수 있어요.`, true);
  const s = state;
  s.saving = true; paint(); say('저장하는 중…');
  try {
    const r = await s.store.save(s.items, text, s.mode);
    if (r.done) { wordsFor = ''; words = null; }
    if (!r.done) { if (state !== s) return; s.saving = false; paint(); return say(whyText(r.failed[0]), true); }
    // 창(겹)을 먼저 닫고 화면에 알린다 — 화면이 선택을 풀 때 겹 순서가 섞이지 않게.
    if (state === s) close();
    s.onSaved?.();
    notify(savedText(r, s.mode, text), {deleted: s.mode === 'set' && !text, ...(r.undo ? {undo: async () => { await r.undo(); s.onSaved?.(); }} : {})});
  } catch (error) {
    if (state !== s) return;
    s.saving = false; paint(); say(`저장하지 못했어요: ${descErrorText(error)}`, true);
  }
}
// items = 사진 칸들. mode 'set'(한 장, current = 이미 아는 설명 또는 undefined = 읽어 온다) | 'add'(여러 장). store = 화면의 설명 자리(photos-desc-link.js가 준다).
// onSaved() — 저장·되돌리기 뒤. 화면이 크게 보기·찾기를 다시 맞춘다.
export async function openPhotoDesc(trigger, items, {rt = window.KPTURuntime, store = createDescStore({rt}), mode = 'set', current, owner = '', onSaved = null} = {}) {
  const list = (items || []).filter(store.can);
  if (!list.length || (mode === 'set' && list.length !== 1)) return false;
  ensureDialog();
  state = {trigger, store, mode, items: list, onSaved, before: '', saving: false, loading: false};
  const s = state;
  $('[data-pd-title]').textContent = mode === 'add' ? `설명 붙이기 · ${list.length}장` : '설명';
  const box = $('[data-pd-text]');
  box.value = ''; box.placeholder = mode === 'add' ? '선택한 사진마다 있던 설명 뒤에 붙여요' : '무엇이 찍혔는지, 어디서·누구와 — 낱말만 써도 돼요';
  say('');
  if (mode === 'set') {
    if (typeof current === 'string') { s.before = tidyDesc(current); box.value = current; }
    else {
      s.loading = true; $('[data-pd-status]').innerHTML = waitInlineHtml();
      store.read(list[0]).then(text => {
        if (state !== s) return;
        s.loading = false; s.before = tidyDesc(text || '');
        if (!box.value) box.value = text || '';
        say(''); paint();
      }, error => { if (state !== s) return; s.loading = false; say(`설명을 읽지 못했어요: ${descErrorText(error)}`, true); paint(); });
    }
  }
  paintWords();
  if (!dialog.open) dialog.showModal();
  if (!layer) layer = window.KPTURouter?.layer?.open('photo-desc', {close: o => leaving.byLayer(o, () => { layer = null; })}) || null;
  box.focus({preventScroll: true});
  void loadWords(store, owner);
  return true;
}
export const photoDescOpen = () => !!dialog?.open;
