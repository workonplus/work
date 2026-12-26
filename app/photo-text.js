// PHOTO-더하기 ⑤ 사진 속 글자 꺼내기(요청 4180번 ①-5, 설계 docs/design/photo-more-features.md 5절): 크게 보기 [메뉴] '글자 꺼내기'가 여는 아래 판 하나.
// 글자는 폰 앱이 폰 안에서 읽는다(phone-photos.js readText → 앱 PhotoText.kt). 사진도 글도 서버로 보내지 않고 저장하지 않는다 — [노트로]를 누를 때만 노트가 된다.
// [노트로] = 새 노트 하나(읽은 글 + 그 사진 한 장, 9절 Q5). 새 저장 길은 없다: 글은 basket-data.js createNoteDoc, 사진은 basket-upload.js sendNoteBehind(폰 공유로 만든 노트와 같은 길).
import {openBottomSheet, closeBottomSheet} from './bottom-sheet.js';
import {notify} from './small-notice.js';
import {copyText} from './copy-text.js';
import {ownerScope} from './journal-data.js';
import {TEXT_WORD as W, textWhy} from './photo-text-model.mjs';

const ID = 'photoTextSheet';
let openedAt = '', saving = false;

// opts: {rt, read() → {ok, text, error}, fileOf() → File(그 사진 한 장), leave()(노트를 열기 전 크게 보기 닫기)}
export function openPhotoText(trigger, {rt = window.KPTURuntime, read, fileOf, leave = () => {}}) {
  openedAt = window.KPTURouter?.current || '';
  const scope = ownerScope(rt); let text = '', run = 0;
  // 자리는 처음부터 다 있다(머리 · 글 칸 · 아래 두 단추). 읽는 동안에는 글 칸에 한 줄, 단추는 흐리게.
  const html = `<div class="bottom-sheet-head ptr-head"><b>${W.title}</b><button type="button" class="icon-btn" data-ptx-close aria-label="닫기">✕</button></div>`
    + '<div class="ptx-text" data-ptx-text role="status"></div>'
    + `<div class="ptr-foot"><button type="button" class="secondary" data-ptx-copy disabled>${W.copy}</button><button type="button" class="secondary" data-ptx-note disabled>${W.note}</button></div>`;
  const sheet = openBottomSheet({id: ID, className: 'ptx-sheet', label: W.title, html, trigger, host: document.querySelector('#appView') || document.body, onClick: click});
  const q = s => sheet.panel.querySelector(s), box = q('[data-ptx-text]'), live = () => sheet.panel.isConnected && scope === ownerScope(rt);
  const say = (line, why = '') => { box.dataset.state = 'say'; box.textContent = why ? `${line} · ${why}` : line; };
  async function load() {
    const mine = ++run; say(W.wait); text = '';
    let got; try { got = await read(); } catch { got = null; }
    if (mine !== run || !live()) return;
    if (!got?.ok) {
      say(W.fail, textWhy(got?.error));
      const again = Object.assign(document.createElement('button'), {type: 'button', className: 'row-act', textContent: W.retry}); again.dataset.ptxRetry = ''; box.append(' ', again); return;
    }
    text = got.text.trim();
    if (!text) { say(W.none); return; }
    box.dataset.state = 'text'; box.removeAttribute('role'); box.textContent = text; // 글자로만 그린다(사진 속 글은 외부 입력)
    for (const b of sheet.panel.querySelectorAll('.ptr-foot button')) b.disabled = false;
  }
  function click(b) {
    if (b.matches('[data-ptx-close]')) void sheet.close();
    else if (b.matches('[data-ptx-retry]')) void load();
    else if (b.matches('[data-ptx-copy]')) void copyText(text).then(ok => notify(ok ? W.copied : W.copyFail, {error: !ok, record: false}));
    else if (b.matches('[data-ptx-note]') && !saving) { const t = text; void sheet.close({focus: false}).then(() => toNote(t, {rt, scope, fileOf, leave})); }
  }
  void load();
  return sheet;
}

// 판이 닫힌 뒤 뒤에서. 저장 답만 끊겨 [다시]를 눌러도 노트가 둘 생기지 않는다(createNoteDoc가 같은 글은 같은 번호로 보냄).
async function toNote(text, ctx) {
  const {rt, scope, fileOf, leave} = ctx, still = () => scope === ownerScope(rt);
  if (saving || !still()) return;
  saving = true;
  const wait = notify(W.saving, {ms: 30000, record: false});
  try {
    const [{createNoteDoc, noteTitleFromText}, {createUploadBatch, sendNoteBehind}, {linkedNoteDoc}] = await Promise.all([import('./basket-data.js'), import('./basket-upload.js'), import('./share-target-model.mjs')]);
    const file = await Promise.resolve().then(fileOf).catch(() => null);
    if (!still()) return;
    const note = await createNoteDoc({title: noteTitleFromText(text), raw_text: text, doc: linkedNoteDoc(text)}, rt);
    if (!note?.id) throw new Error('note');
    if (!still()) return;
    if (file) { const batch = createUploadBatch(); batch.entries = [{file, kind: 'pending', label: '대기'}]; void sendNoteBehind(note.id, batch, {rt}); }
    wait?.close?.();
    notify(W.saved, {ms: 5000, record: false, ...(file ? {} : {note: W.noPhoto}), actions: [{label: W.open, run: ({close}) => { close(); leave(); void import('./source-open.js').then(m => m.openNote(note.id, {rt})).catch(() => {}); }}]});
  } catch {
    if (still()) notify(W.saveFail, {error: true, record: false, actions: [{label: W.retry, run: ({close}) => { close(); void toNote(text, ctx); }}]});
  } finally { saving = false; if (!still()) wait?.close?.(); }
}
// 다른 화면으로 옮기면 판을 닫는다(업무 기록에 넣기 판과 같은 규칙).
window.addEventListener('kptu:view-changed', e => {
  if (!document.querySelector(`#${ID}`)) return;
  const view = e.detail?.view; if (!openedAt) openedAt = view; else if (view !== openedAt) void closeBottomSheet({focus: false});
});
