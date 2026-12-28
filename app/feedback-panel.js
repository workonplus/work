import {failHtml} from './wait-state.js';
import {notify} from './small-notice.js';
import {openBottomSheet, sheetWide} from './bottom-sheet.js';
import {loadNotes, addNote, setNoteActive, deleteNote} from './feedback-data.js';
import {freshRead} from './quick-act.js';
import {fitAll} from './auto-grow.js'; // UI-줄입력늘어나기: 여러 줄 입력칸은 모두 공용 늘어나는 칸
import {TEXT, NOTE_MAX, UNDO_MS, noteBody, noteTree, activeCount, shortDate} from './feedback-panel-model.mjs';
// 공용 의견 칸(설계 docs/design/reading-recommend.md 11절, 승인 시안 docs/design/mockups/reading-recommend.html 4·5·6번): 이 파일이 그리기 주인 하나.
//   createFeedbackPanel({place, button, aside}) — button = 머리 줄 '의견 n' 단추, aside = PC 옆 칸 자리(폰은 아래 판을 쓴다).
// - 폭 1100px 이상(PC)은 옆 칸을 늘 펼쳐 두고, 미만(폰·폴드)은 '의견 n'을 누르면 하단바 위에서 끝나는 아래 판(bottom-sheet.js, 뒤로가기 = 닫기).
// - 의견 = 글(1~300자) + 답글(덧붙이기, 한 단계) + 끄기/켜기 + 삭제(5초 안 [되돌리기]). 끈 의견은 흐리게 두고 AI가 안 읽는다(서버가 active만 읽음).
// - 저장은 모두 서버(feedback-data.js, app_ai_feedback). 이 기기에는 아무것도 저장하지 않는다(입력 중인 글은 이 화면 메모리에만).
// - 열 때 한 번에: 의견 수를 받기 전에는 숫자 자리 폭만 잡아 두고 비워 둔다(0 → n 깜박임 없음). 판 안 목록은 받은 뒤 한 번에 그린다.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const WIDE = '(min-width:1100px)'; // screen-width.mjs SHEET_WIDE_QUERY와 같은 값(bottom-sheet.js sheetWide)

export function createFeedbackPanel({place, button, aside}) {
  let rows = [], loaded = false, failed = false, busy = false;
  let draft = '', replyTo = '', replyDraft = '', sheet = null;
  const hidden = new Set(), timers = new Map();
  const nSlot = () => button?.querySelector('[data-fb-n]');

  function noteHtml(n) {
    const on = n.active;
    const menu = (r, top) => `<details class="fb-menu"><summary data-ctx="off" aria-label="${TEXT.menu}" title="${TEXT.menu}"><span class="more-dots" aria-hidden="true">⋯</span></summary><div class="fb-menu-list">`
      + (top ? `<button type="button" class="row-act fb-act" data-fb-act="reply" data-fb-id="${esc(r.id)}">${TEXT.reply}</button>` : '')
      + `<button type="button" class="row-act fb-act" data-fb-act="toggle" data-fb-id="${esc(r.id)}">${r.active ? TEXT.off : TEXT.on}</button>`
      + `<button type="button" class="row-act fb-act" data-fb-act="delete" data-fb-id="${esc(r.id)}">${TEXT.del}</button></div></details>`;
    const reply = r => `<div class="fb-reply${r.active ? '' : ' is-off'}" data-fb-note="${esc(r.id)}"><p class="fb-text">${esc(r.body)}</p>${menu(r, false)}`
      + `<p class="fb-meta">${esc(shortDate(r.at))}${r.active ? '' : ` · ${TEXT.offTag}`}</p></div>`;
    const form = replyTo === n.id ? `<form class="fb-form fb-reply-form" data-fb-form="reply"><label class="a11y-only" for="fbReply">${TEXT.replyPlaceholder}</label>`
      + `<textarea id="fbReply" class="fb-input" rows="2" maxlength="${NOTE_MAX}" placeholder="${TEXT.replyPlaceholder}" data-fb-input="reply" data-autogrow="5">${esc(replyDraft)}</textarea>`
      + `<button type="submit" class="row-act fb-send">${TEXT.send}</button></form>` : '';
    return `<div class="fb-note${on ? '' : ' is-off'}" data-fb-note="${esc(n.id)}"><p class="fb-text">${esc(n.body)}</p>${menu(n, true)}`
      + `<p class="fb-meta">${esc(shortDate(n.at))}${on ? '' : ` · ${TEXT.offTag}`}</p>`
      + (on && n.applied ? `<p class="fb-applied" data-fb-applied>${TEXT.applied}${esc(n.applied)}</p>` : '')
      + n.replies.map(reply).join('') + form + `</div>`;
  }
  function bodyHtml({inSheet}) {
    const head = `<div class="fb-head"><h3 class="fb-title">${TEXT.head}</h3>${inSheet ? `<button type="button" class="row-act fb-close" data-fb-close>${TEXT.close}</button>` : ''}</div>`;
    let list;
    if (!loaded && !failed) list = '<div class="fb-wait" aria-busy="true"></div>'; // 받기 전에는 빈 자리만(기다림 줄을 그리지 않고, 받은 뒤 한 번에 그림)
    else if (failed) list = failHtml({retry: 'data-fb-retry', text: TEXT.failLoad});
    else {
      const tree = noteTree(rows, hidden);
      list = tree.length ? tree.map(noteHtml).join('') : `<p class="fb-empty" data-fb-empty>${TEXT.empty}</p>`;
    }
    const form = `<form class="fb-form" data-fb-form="new"><label class="a11y-only" for="fbNew${inSheet ? 'S' : 'A'}">${TEXT.head}</label>`
      + `<textarea id="fbNew${inSheet ? 'S' : 'A'}" class="fb-input" rows="2" maxlength="${NOTE_MAX}" placeholder="${TEXT.placeholder}" data-fb-input="new" data-autogrow="5">${esc(draft)}</textarea>`
      + `<button type="submit" class="row-act fb-send"${busy ? ' disabled' : ''}>${TEXT.send}</button></form>`;
    return `${head}<div class="fb-list" data-fb-list>${list}</div>${loaded ? form : ''}`;
  }
  function hostsNow() {
    const out = [];
    if (aside && sheetWide()) out.push([aside, false]);
    if (sheet?.panel?.isConnected) out.push([sheet.panel.querySelector('[data-fb-host]'), true]);
    return out.filter(([h]) => h);
  }
  function paint() {
    const slot = nSlot();
    if (slot) slot.textContent = loaded ? String(activeCount(rows, hidden)) : '';
    for (const [host, inSheet] of hostsNow()) {
      const keep = host.querySelector('[data-fb-list]')?.scrollTop || 0, hadFocus = host.contains(document.activeElement) ? document.activeElement?.dataset?.fbInput : '';
      host.innerHTML = bodyHtml({inSheet});
      const list = host.querySelector('[data-fb-list]'); if (list) list.scrollTop = keep;
      fitAll(host); // 되살린 글이 한 번에 맞는 높이로 보이게
      if (replyTo && hadFocus !== 'new') host.querySelector('[data-fb-input="reply"]')?.focus({preventScroll: true});
    }
  }

  async function load() {
    try { rows = await freshRead(() => loadNotes(place), {on: /\/app_ai_feedback$/}); loaded = true; failed = false; }
    catch { if (!loaded) failed = true; }
    paint();
  }
  function reset() {
    for (const [id, t] of timers) { clearTimeout(t); void commitDelete(id, {quiet: true}); }
    timers.clear(); hidden.clear();
    rows = []; loaded = false; failed = false; busy = false; draft = ''; replyTo = ''; replyDraft = '';
    paint();
  }

  async function commitDelete(id, {quiet = false} = {}) {
    timers.delete(id);
    try {
      await deleteNote(id);
      rows = rows.filter(r => r.id !== id && r.parent !== id);
    } catch {
      if (!quiet) notify(TEXT.failSave, {record: false});
    }
    hidden.delete(id); paint();
  }
  function startDelete(id) {
    hidden.add(id); if (replyTo === id) { replyTo = ''; replyDraft = ''; }
    timers.set(id, setTimeout(() => void commitDelete(id), UNDO_MS));
    paint();
    notify(TEXT.deleted, {deleted: true, label: '의견 삭제', undo: () => {
      if (!timers.has(id)) return {status: 'stale'};
      clearTimeout(timers.get(id)); timers.delete(id); hidden.delete(id); paint();
      return {status: 'restored'};
    }});
  }
  async function submit(kind, textarea) {
    const parent = kind === 'reply' ? replyTo : null;
    const got = noteBody(textarea.value);
    if (!got.ok) { notify(got.code === 'too_long' ? TEXT.tooLong : TEXT.blank, {record: false}); return; }
    if (busy) return;
    busy = true; paint();
    try {
      const made = await addNote(place, got.body, parent);
      rows = [made, ...rows];
      if (kind === 'reply') { replyTo = ''; replyDraft = ''; } else draft = '';
    } catch { notify(TEXT.failSave, {record: false}); }
    busy = false; paint();
  }
  async function toggle(id) {
    const cur = rows.find(r => r.id === id);
    if (!cur) return;
    try { const row = await setNoteActive(id, !cur.active); rows = rows.map(r => (r.id === id ? row : r)); }
    catch { notify(TEXT.failSave, {record: false}); }
    paint();
  }

  function wire(host) {
    host.addEventListener('input', e => {
      const t = e.target.closest('[data-fb-input]');
      if (!t) return;
      if (t.dataset.fbInput === 'new') draft = t.value; else replyDraft = t.value;
    });
    host.addEventListener('submit', e => {
      const form = e.target.closest('[data-fb-form]');
      if (!form) return;
      e.preventDefault();
      void submit(form.dataset.fbForm, form.querySelector('textarea'));
    });
    host.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || !host.contains(b)) return;
      if (b.matches('[data-fb-retry]')) { failed = false; paint(); void load(); return; }
      if (b.matches('[data-fb-close]')) { void sheet?.close(); return; }
      const id = b.dataset.fbId;
      b.closest('details')?.removeAttribute('open');
      if (b.dataset.fbAct === 'reply') { replyTo = id; replyDraft = ''; paint(); }
      else if (b.dataset.fbAct === 'toggle') void toggle(id);
      else if (b.dataset.fbAct === 'delete') startDelete(id);
    });
  }
  if (aside) wire(aside);

  function open() {
    if (sheetWide()) { aside?.querySelector('[data-fb-input="new"]')?.focus(); return; }
    if (sheet?.panel?.isConnected) return;
    button?.setAttribute('aria-expanded', 'true');
    sheet = openBottomSheet({id: 'fbSheet', className: 'fb-sheet', label: TEXT.head, html: '<div class="fb-host" data-fb-host></div>', trigger: button,
      onClose: () => { sheet = null; button?.setAttribute('aria-expanded', 'false'); }});
    const host = sheet.panel.querySelector('[data-fb-host]');
    // 판의 '어디서든 아래로 밀면 닫힘'은 목록 스크롤·글 선택과 겹치므로, 내용 칸에서 시작한 누름은 판에 넘기지 않는다(손잡이에서만 밀어 닫음).
    host.addEventListener('pointerdown', e => e.stopPropagation());
    wire(host);
    paint();
  }
  button?.addEventListener('click', open);
  window.matchMedia(WIDE).addEventListener?.('change', () => paint());
  return {load, reset, open, paint, count: () => activeCount(rows, hidden), isLoaded: () => loaded};
}
