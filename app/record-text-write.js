// V90-BR1 사업 보고 서식 저장(이슈 3757): a 사업 보고 text box ('결과 원문'·특이사항, 만들기·고치기 창) is the note's editor in a small
// shape — the same editor part as the note (ed-editor.js createDocEditor) with its own button row kept small, and [⤢ 크게] beside the
// box's name opens the one write window (ed-window.js) on the same saved form. What the window shows is what the box shows and what the
// 사업 보고 view draws (ed-render.mjs), because the saved form itself ({v:'ed1', doc}) is kept: transcript_doc / notes_doc.
// Before (MTG-결과마크다운) the box was a letters box and the window's saved form came back as markdown letters, so a table cell's lines
// were joined with spaces and empty lines came back as "&nbsp;" — marks showed in the box and the view broke.
//
// One owner of the text: this field. The textarea stays in the form (moved out of its label, hidden) as the field's letters face, so
// every reader and writer of the form (save, dirty checks, the leave guard, AI·전사 fills, a dropped file's text) keeps using .value:
//  - reading .value gives the letters of the saved form (meeting-doc.mjs lettersOf = the same markdown letters as before), which the
//    save stores in transcript_text / notes for every other reader (검색·AI·주간 보고 — unchanged).
//  - writing .value (any code: open the edit, AI 초안, 파일 글 붙이기) puts those letters in the editor: letters that are what the
//    current saved form writes keep it; other letters are opened as before (markdown marks converted, plain letters as written).
//  - setRecordDoc(box, {text, doc}) opens a stored row: its saved form when its letters still match (meeting-doc.mjs liveDoc), else the letters.
//  - recordDocOf(box) is the saved form to store with the letters (null for plain text, which reads back the same from its letters).
// mountRecordDoc(textarea, {title, placeholder}) once per box. Nothing here saves to the server: the form's own [저장] does.
import {hasMarkdownMarks} from './note-preview.mjs';
import {lettersOf, keptDoc} from './meeting-doc.mjs';
import {lettersToDoc} from './ed-markdown-out.mjs';
import {cleanDoc} from './ed-schema.mjs';

const BIG_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const VALUE = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
const fields = new WeakMap();

let md = null, mdFlight = null;
const loadMd = () => mdFlight ||= import('./ed-editor.js').then(m => m.loadMarkdownIt()).then(lib => (md = lib), () => { mdFlight = null; return null; });
const docOfLetters = text => cleanDoc(lettersToDoc(text, hasMarkdownMarks(text) ? md : null));

// Letters put in (by .value or setRecordDoc): keep the saved form that writes exactly these letters, else open the letters.
function takeLetters(field, text, doc) {
  field.touched = false;
  const own = cleanDoc(doc);
  if (own && lettersOf(own) === text) field.doc = own;
  else if (!(field.doc && lettersOf(field.doc) === text)) field.doc = field.editor || md || !hasMarkdownMarks(text) ? docOfLetters(text) : null;
  else return;
  if (field.editor) field.editor.setValue(field.doc);
}
// The editor changed: its letters go to the box (and an input event, as typing in the box did).
function giveLetters(field, value) {
  field.doc = cleanDoc(value); field.touched = true;
  VALUE.set.call(field.box, field.doc ? lettersOf(field.doc) : '');
  field.box.dispatchEvent(new Event('input', {bubbles: true}));
}

async function build(field, {placeholder, label}) {
  const [{createDocEditor}, {ensureEdStyles}] = await Promise.all([import('./ed-editor.js'), import('./ed-window.js'), loadMd()]);
  await ensureEdStyles();
  if (!field.host.isConnected && !field.box.isConnected) return;
  const text = VALUE.get.call(field.box);
  if (!(field.doc && lettersOf(field.doc) === text)) field.doc = docOfLetters(text);
  field.editor = await createDocEditor({host: field.host, value: field.doc, label, placeholder, shortcuts: true,
    onChange: value => giveLetters(field, value)});
  field.host.dataset.recordDocReady = '1';
}

async function openBig(field, {title, trigger}) {
  const [{openEdWindow}, {bigWindowOpen}] = await Promise.all([import('./ed-window.js'), import('./big-window-open.js'), loadMd(),
    window.KPTUViewLoader?.prepare?.('basket')]);
  if (!field.box.isConnected || field.box.disabled || bigWindowOpen()) return;
  const text = VALUE.get.call(field.box), now = field.doc && lettersOf(field.doc) === text ? field.doc : null;
  openEdWindow({title, doc: now, text, convert: docOfLetters, shortcuts: true, placeholder: field.placeholder, label: title,
    save: {aria: '칸에 넣기', run: async ({value}) => {
      if (!field.box.isConnected) return {ok: false, message: '입력 창이 닫혔어요. 글을 복사해 두세요.'};
      field.editor?.setValue(value);
      giveLetters(field, value);
      return {ok: true};
    }},
    onClose: () => { if (trigger?.isConnected) trigger.focus({preventScroll: true}); }});
}

export function mountRecordDoc(box, {title = '크게 쓰기', placeholder = ''} = {}) {
  const label = box?.closest('label');
  if (!label || fields.has(box)) return;
  // 칸 이름 줄(HOTFIX2-회의칸깨짐): 글 칸 앞의 이름 글자들을 한 줄(span.record-big-head)로 묶고 그 끝에 글자 높이 [⤢] 하나.
  const kids = [];
  for (let n = label.firstChild; n && n !== box; n = n.nextSibling) kids.push(n);
  let head = kids[0]?.nodeType === 1 && kids[0].tagName === 'SPAN' && kids.slice(1).every(n => n.nodeType === 3 && !n.textContent.trim()) ? kids[0] : null;
  if (!head) {
    head = document.createElement('span');
    label.insertBefore(head, label.firstChild);
    for (const n of kids) head.append(n);
  }
  head.classList.add('record-big-head');
  const name = head.textContent.trim() || title;
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'icon-btn record-big-write';
  button.setAttribute('aria-haspopup', 'dialog'); button.setAttribute('aria-label', '크게 쓰기'); button.title = '큰 창에서 쓰기';
  button.innerHTML = BIG_SVG;
  head.append(button);
  // The editor takes the box's place in the label; the box (letters face) leaves the label. The label's for points at the editor's
  // own box (a div, not a form control), so the label has no control: a press in the text or on its name is not turned into a press
  // on [⤢] (a button is the label's first control otherwise).
  const host = document.createElement('div');
  host.className = 'record-doc'; host.dataset.recordDoc = box.id || '';
  host.id = (box.id || 'record') + 'Doc'; label.htmlFor = host.id;
  label.insertBefore(host, box);
  label.after(box);
  box.hidden = true; box.tabIndex = -1; box.setAttribute('aria-hidden', 'true');
  const field = {box, host, editor: null, doc: null, next: null, placeholder: placeholder || box.placeholder || ''};
  fields.set(box, field);
  Object.defineProperty(box, 'value', {configurable: true, enumerable: true,
    get() { return VALUE.get.call(box); },
    set(v) { VALUE.set.call(box, v); const doc = field.next; field.next = null; takeLetters(field, VALUE.get.call(box), doc); }});
  takeLetters(field, VALUE.get.call(box), null);
  // A placeholder changed by the form (report-words: each kind has its own hint) shows in the editor's empty line.
  new MutationObserver(() => {
    field.placeholder = box.placeholder || '';
    const view = field.editor?.view;
    if (view) view.setProps({attributes: {...view.props.attributes, 'data-placeholder': field.placeholder}});
  })
    .observe(box, {attributes: true, attributeFilter: ['placeholder']});
  button.addEventListener('click', event => {
    event.preventDefault();
    void openBig(field, {title, trigger: button}).catch(() => { button.title = '큰 창을 열지 못했어요. 다시 눌러 주세요.'; });
  });
  field.ready = build(field, {placeholder: field.placeholder, label: name}).catch(() => { host.dataset.recordDocFailed = '1'; box.hidden = false; box.removeAttribute('aria-hidden'); box.tabIndex = 0; });
}

// Open a stored row's text: the saved form when it still writes these letters (else the letters, as before).
export function setRecordDoc(box, {text = '', doc = null} = {}) {
  const field = fields.get(box);
  if (!field) { if (box) box.value = text; return; }
  field.next = doc;
  box.value = String(text ?? '');
}

// 칸의 글이 화면에 보일 때까지(편집기가 실리거나, 못 받아 글자 칸으로 바뀌거나).
export const recordDocReady = box => Promise.resolve(fields.get(box)?.ready);

// The person changed the text in the editor or the big window since it was last put in (a format-only change leaves the letters as they were).
export const recordDocTouched = box => !!fields.get(box)?.touched;

// The saved form to store with the box's letters: null for plain text (its letters read back the same) or a box without the editor.
export function recordDocOf(box) {
  const field = fields.get(box);
  if (!field?.doc || lettersOf(field.doc) !== VALUE.get.call(box)) return null;
  return keptDoc(field.doc);
}

// V93-PF1(요청 3880): 창 안에 숨어 있는 쓰기 칸(사업 보고 입력 창·고치기 칸)의 편집기는 화면 첫 그림 앞에서 만들지 않는다 — 그 화면(view)이
// 보이고 한 번 그려진 뒤 쉬는 틈에 붙인다(편집기 프로그램 받기·실행이 첫 열기 앞에서 빠진다). 돌려준 함수를 부르면 바로 붙인다(창을 먼저 열 때).
// fields: [[칸 선택자, mountRecordDoc 선택값], …]. 붙이는 길은 mountRecordDoc 하나 그대로(두 번 불러도 한 번만 붙음).
export function mountRecordDocsLater(view, fields) {
  let done = false;
  const now = () => { if (done) return; done = true; for (const [selector, options] of fields) { const box = document.querySelector(selector); if (box) mountRecordDoc(box, options); } };
  const idle = () => requestAnimationFrame(() => setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(now, {timeout: 3000}) : now()), 0));
  if (window.KPTURouter?.current === view) idle();
  else { const on = event => { if (event.detail?.view !== view) return; window.removeEventListener('kptu:view-changed', on); idle(); }; window.addEventListener('kptu:view-changed', on); }
  return now;
}
