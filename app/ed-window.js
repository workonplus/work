// ED③-창: the new write window (설계 docs/design/unified-editor.md 11.2). A whole-screen window around the new editor (ed-editor.js);
// the shell (head line, bottom [취소][저장] row, export sheet, phone bottom tabs, PC menu beside, back button, leave check) was moved here from the old markdown window
// (deleted in ED③ 순서 6); the letters box and markdown buttons of that window are replaced by the editor. It is the only big write window.
//
// openEdWindow({...}) → handle {ready, close({silent}), say(message), changed, closed, editor}. The window does not save by itself:
// it hands the opener's own save {value, text} (the saved form and the letters taken out of it) and the opener writes them.
//   title        — the window's name for screen readers (default 크게 쓰기)
//   doc          — the row's saved form {v:'ed1', doc} (null for a row written before this editor)
//   text         — the old letters, used when doc is null: converted with convert(text) → saved form (default plainToDocKeep: the letters
//                  and their line breaks come back unchanged when nothing is edited; 노트 passes its markdown conversion)
//   save         — {run({value, text, textOnly}) → Promise<{ok, message?, outcome?}>, aria?}. outcome 'unknown' = 됐는지 모름(닫힌 창의 알림이 가른다). ok closes the window (or says 저장했어요 with keepOpen).
//                  No save → no [취소][저장] row (a read-only look is not the job of this window).
//   limit        — most letters of the taken-out text the opener's field holds (note 100000 · update 20000 · project record 500); 0 = none.
//                  A function is asked at each save (the opener's chosen place may change the limit).
//                  Over it the window says so and does not call save. The saved form is also kept under 1 MiB (the database check).
//   textOnly     — the opener keeps letters only (연결 업데이트 요약): save gets value = null and the window says formats are not kept.
//   draft        — a new text: anything written counts as a change (an old row opened to edit counts only what the person changed).
//   saveUnchanged — ED③ 업데이트: the text was handed in by the opener's input (not yet saved anywhere), so [저장] sends it even when nothing was edited.
//   keepOpen     — after a good save the window stays and says 저장했어요 (노트 큰 창). 창이 남으므로 [저장]은 공용 상태(SAVE1, save-guard.mjs)로 켜지고 꺼진다.
//                  [저장] 오른쪽에 [저장 후 닫기]가 하나 더 있다(SAVE2, runSave({andClose})): 같은 저장 길로 저장하고 다 된 뒤에만 닫는다. 고친 것이 없으면 바로 닫는다.
//   server       — keepOpen에서 '서버에 있는 글'이 열린 글과 다를 때: {value, unsaved()}. value = 저장된 글(열린 글 doc이 작은 칸에서 고치던 안 저장된 글이면), unsaved() = 글 말고
//                  아직 저장 안 된 것(제목·꼬리표·폴더·고른 파일). 이것으로 [저장]의 켜짐만 정한다 — 닫을 때 묻는 것(dirty)은 열린 뒤 바뀐 것만 그대로 본다.
//   placeholder, label — the editor's hint and accessible name.
//   head, foot   — ED③ 노트: the opener's own nodes above the text (a title row with [폴더 ▾]) and under it (the [📎 첨부] row). The opener owns them.
//   dirty()      — ED③ 노트: the opener's own fields changed (title, chosen files). Counts as a change for saving and for the leave check.
//   photos, files, shortcuts, forms — passed to the editor (ed-editor.js createDocEditor): [사진]·[파일] for this text, and the markdown line shortcuts.
//   keep(value) — INPUT-쓰던글임시저장(요청 5020번): what to leave on the server while writing ({kind, target, base, body}, null = nothing); resume = the draft
//                  taken over from an earlier window (input-draft.js). No keep → nothing is left there.
//   backKeeps — 뒤로가기로 닫혀도 여는 곳이 onClose에서 쓴 글을 받아 제 칸에 둔다(줄 수정 칸에서 연 큰 창). keep도 backKeeps도 없는 창은 글을 맡길 곳이 없으므로
//          고친 글이 있으면 뒤로가기(폰 옆으로 밀기)에서도 [✕]와 같은 물음을 연다(기능 점검 12/28: 묻지 않고 사라지던 글).
//   auto — 습관 근력 운동 내용(habit-note.js): 쓰는 대로 저장한다. 멈추면 save.run을 부르고(한 번에 하나씩 차례로), 닫을 때는 묻지 않고 남은 글까지 저장한다.
//          아래 줄에 [취소]가 없다. onClose의 done = 마지막 저장이 끝나는 약속({ok, value, text}) — 창이 닫힌 뒤라 저장 못 한 것은 여는 곳이 알린다.
//          올라가는 사진이 있으면 글부터 저장하고, 창 뒤에서 다 올린 다음 한 번 더 저장한 뒤 끝난다.
//   finish({removed}) — auto: 창이 닫히는 순간 한 번 부른다. 여는 곳이 창 안에서 하던 저장(넣는 중인 운동)의 약속을 돌려주면, 창은 바로 닫히고 뒤에서 그것을 기다려
//          그동안 글에 들어온 것까지 한 번 더 저장한 뒤 done이 끝난다. 그때까지 글은 handle.late(닫힌 창의 편집기)로 고친다.
//   remove — {aria}: 아래 줄 왼쪽 [삭제]. 누르면 남은 글까지 저장하고(되돌리면 지우기 바로 전 글) onClose({removed: true})로 알린다(지우기는 여는 곳의 일).
//   spot — where to start (read-spot.js: the cursor and the scroll go to these letters); onClose gives back the place the cursor was at.
//   onClose({saved, changed, value, text, spot}) — when it closes (not when silent): saved = the last save is still the latest, changed = there
//                  are edits not saved, value/text = what was written, so the opener can keep an unsaved draft in this tab's memory.
//                  left = 묻지 않고 닫혀 서버에 '쓰던 글'로 남긴 것(없으면 null, input-draft.js leave): 저장 중에 닫혔으면 이 창이 그 저장의 끝에 지우거나 알린다.
//                  여는 곳이 닫힌 뒤에도 이어 저장하면 onClose에서 바로 left.own()을 부르고, 끝에 drop()(저장됨) 또는 keep()(못 함)을 부른다.
// Opening and closing without a change never calls save (설계 결정 D). One check for "a big window is open": big-window-open.js.
import './enter-save.js';
import {createChoiceSheet} from './choice-sheet.js';
import {isWide} from './anchored-popup.js';
import {createDocEditor} from './ed-editor.js';
import {toTelegram, toHangul, toPlain} from './ed-text.mjs';
import {emptyDoc} from './ed-schema.mjs';
import {copyText} from './copy-text.js';
import {flashDone} from './press-feedback.js';
import {bigWindowOpen} from './big-window-open.js';
import {startDoc, isChanged, prepareSave} from './ed-window-model.mjs';
import {createAutoSave} from './ed-auto-save.js';
import {saveLook, paintSave} from './save-guard.mjs';
import {watchDraft, PRIOR_SAVING} from './input-draft.js';

export {bigWindowOpen};
const ID = 'edWindow';
const WIDE = window.matchMedia('(min-width:761px)');
const PHONE = window.matchMedia('(max-width:760px)');
// The app's tabs: the phone bottom tabs, and on wider screens the shell's own menu (side column or top row).
const NAV = '#appView>.app-nav';
const TABS = `.mobile-tabs button, ${NAV} :is(button, a[href])`;
const NAV_GAP = 12;
// The body column of every screen on a wide window: the top line (back · search · add) spans it (desktop-ui.css).
const COLUMN = '#appView>.app-topline';
const STYLES = ['./choice-sheet.css', './ed-doc.css', './ed-window.css'];
const EXPORTS = [['telegram', '텔레그램용 복사'], ['hangul', '한글용 복사'], ['hwp', 'HWP 파일로 받기']];
const CLOSE_CHOICES = [['stay', '계속 쓰기'], ['close', '저장하지 않고 닫기']];
const SVG_NS = 'http://www.w3.org/2000/svg';

let current = null;
let exportSheet = null, closeSheet = null;

// The stylesheets are put in once (a screen's own list may have them already: matched by file name, not the full address).
function ensureStyles() {
  const have = new Set([...document.querySelectorAll('link[rel="stylesheet"]')].map(l => (l.getAttribute('href') || '').split('?')[0].split('/').at(-1)));
  const waits = [];
  for (const path of STYLES) {
    if (have.has(path.split('?')[0].split('/').at(-1))) continue;
    waits.push(new Promise(resolve => {
      const link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = path; link.dataset.kptuViewStyle = '1';
      link.onload = () => resolve(true); link.onerror = () => resolve(false);
      document.head.append(link);
    }));
  }
  return Promise.all(waits);
}

export {ensureStyles as ensureEdStyles}; // 작은 노트 창(note-quick.js)도 같은 글꼴·단추 모양 파일을 쓴다

function icon(d) {
  const svg = document.createElementNS(SVG_NS, 'svg'), path = document.createElementNS(SVG_NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  path.setAttribute('d', d); svg.append(path);
  return svg;
}
const shareIcon = () => icon('M12 3v12M7 8l5-5 5 5M5 13v7h14v-7');

function button(label, data = {}, aria) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label;
  for (const [k, v] of Object.entries(data)) if (v != null) b.dataset[k] = v;
  if (aria) b.setAttribute('aria-label', aria);
  return b;
}

function exportChoices() {
  exportSheet ||= createChoiceSheet({id: 'edwExportSheet', titleId: 'edwExportSheetTitle', historyKey: 'kptuEdwExport',
    canOpen: () => !!current, choices: async () => {},
    render: () => ({title: '내보내기', html: EXPORTS.map(([value, label]) => `<button type="button" class="home-choice-row" data-sheet-value="${value}">${label}</button>`).join('')}),
    onSelect: (kind, value) => current?.exportAs(value)});
  return exportSheet;
}
function closeChoices() {
  // S54-05: 닫기 확인은 ✕ 뿐 아니라 Esc·뒤로가기·탭 누르기로도 열려 누른 버튼이 없을 수 있는 확인 창이라, 폰은 지금처럼 아래 시트로 둔다(PC는 그대로 버튼 아래).
  closeSheet ||= createChoiceSheet({id: 'edwCloseSheet', titleId: 'edwCloseSheetTitle', historyKey: 'kptuEdwClose', anchored: () => isWide(),
    canOpen: () => !!current, choices: async () => {},
    render: () => ({title: '저장하지 않고 닫을까요?', html: CLOSE_CHOICES.map(([value, label]) => `<button type="button" class="home-choice-row" data-sheet-value="${value}">${label}</button>`).join('')}),
    onSelect: (kind, value) => current?.closeChoice(value)});
  return closeSheet;
}

export function openEdWindow({title = '크게 쓰기', doc = null, text = '', convert = null, save = null, limit = 0, textOnly = false, draft = false, keepOpen = false, saveUnchanged = false,
  placeholder = '', label = '본문', head: headNode = null, foot = null, dirty = null, server = null, photos = null, files = null, onFiles = null, shortcuts = false, blocks = null, noteLinks = null, calendar = false, tasks = null, forms = null, spot = null, keep = null, resume = null, backKeeps = false, auto = false, finish = null, remove = null, onClose = () => {}} = {}) {
  // One big window at a time: this one is replaced when another opens.
  current?.close({silent: true});
  if (bigWindowOpen()) return null;
  const trigger = document.activeElement;
  const start = startDoc({doc, text, convert});
  const shell = document.createElement('div');
  shell.className = 'modal ed-window'; shell.id = ID;
  shell.setAttribute('role', 'dialog'); shell.setAttribute('aria-modal', 'true'); shell.setAttribute('aria-labelledby', ID + 'Title');
  // Phone and desktop alike: the back button closes the window first (mobile-modal-history.js).
  shell.dataset.kptuHistoryAll = '1';
  if (auto) shell.dataset.edwAuto = '';

  const head = document.createElement('div'), name = document.createElement('h2');
  head.className = 'ed-window-head'; name.id = ID + 'Title'; name.textContent = title;
  const done = button('', {close: ID}, '닫기'), share = button('', {edwExport: ''}, '내보내기');
  const cross = document.createElement('span'); cross.setAttribute('aria-hidden', 'true'); cross.textContent = '×';
  done.append(cross); share.append(shareIcon());
  done.className = 'ed-window-icon ed-window-close'; share.className = 'ed-window-icon';
  share.setAttribute('aria-haspopup', 'dialog'); share.setAttribute('aria-expanded', 'false');
  // UI-저장자리(2026-10-27): [저장]은 위 머리줄의 아이콘이 아니라 창 맨 아래 줄 오른쪽 아래의 [취소][저장]이다(머리줄은 [×]와 [내보내기]만).
  const saveButton = save ? button('저장', {edwSave: ''}, save.aria || '저장') : null;
  // UI-엔터저장: Enter stays a new line; on PC Ctrl+Enter (Cmd+Enter) runs the save (enter-save.js) and the button shows the hint while the cursor is in the text.
  if (saveButton) { saveButton.className = 'primary'; saveButton.dataset.enterSaveSubmit = ''; shell.dataset.enterSave = ''; }
  // auto: '저장 중…'·'저장했어요'는 머리줄 제목 오른쪽 작은 글자다(아래 상태 줄이 저장 때마다 생겼다 사라지며 글이 움직이지 않게). 저장 못 한 말만 아래 상태 줄에.
  const autoSaid = auto ? document.createElement('span') : null;
  if (autoSaid) { autoSaid.className = 'ed-window-auto'; autoSaid.setAttribute('role', 'status'); }
  head.append(name, ...(autoSaid ? [autoSaid] : []), done, share);
  const actions = document.createElement('div');
  actions.className = 'ed-window-actions save-row';
  if (remove) { const gone = button('삭제', {edwRemove: ''}, remove.aria || '삭제'); gone.className = 'danger'; actions.append(gone); }
  // SAVE2: 저장해도 남는 창에만. 주 동작은 [저장] 하나라 이 단추는 줄의 보조 단추 모양이다.
  const looks = keepOpen && saveButton && !auto;
  const saveClose = looks ? button('저장 후 닫기', {edwSaveClose: ''}, save.aria ? `${save.aria} 후 닫기` : null) : null;
  const cancel = saveButton && !auto ? button('취소', {edwCancel: ''}) : null;
  for (const b of [cancel, saveClose]) if (b) b.className = 'secondary'; // 줄 가족(UI-창아래버튼통일): 보조는 테두리 없는 회색 글자
  if (saveButton) actions.append(...[cancel, saveButton, saveClose].filter(Boolean));

  const body = document.createElement('div');
  body.className = 'ed-window-body';
  const note = document.createElement('p');
  note.className = 'ed-window-note'; note.textContent = '이 칸은 글자만 저장돼요. 굵게·색·표 같은 서식은 저장되지 않아요.'; note.hidden = !textOnly;
  const status = document.createElement('p');
  status.className = 'ed-window-status'; status.setAttribute('role', 'status');
  if (foot) foot.classList.add('ed-window-foot');
  shell.append(head, body, ...(foot ? [foot] : []), note, status, ...(saveButton ? [actions] : []));

  let closed = false, saving = false, savedOnce = false, left = null, editor = null, baseline = JSON.stringify(start), asking = false, photoWait = null, leavingTab = null, boxLayer = null;
  // A new text is compared with an empty page, an old row with what it was when it opened (the editor's own first value).
  const baseValue = () => draft ? emptyDoc() : baseline ? JSON.parse(baseline) : emptyDoc();
  const now = () => editor ? editor.getValue() : start;
  const own = () => { try { return !!dirty?.(); } catch { return false; } };
  // STAB-가족노트로시험: 편집기가 아직 실리기 전(now()는 처음 값)에도 같은 답을 낸다. 미리 채운 새 글 창(draft)은 열자마자 ✕를 눌러도 한 번 묻는다
  // (전에는 편집기 실리기 전 ✕가 묻지 않고 닫아 미리 채운 글이 말없이 사라졌다). 고쳐 여는 창은 처음 값끼리 비교라 그대로 '안 바뀜'.
  const changed = () => isChanged(baseValue(), now()) || own();
  const say = message => { if (!closed) status.textContent = message || ''; };
  // SAVE1: 저장 뒤에도 남는 창(keepOpen)의 [저장]. 서버에 있는 글(kept)과 견준다 — 안 저장된 글을 들고 열렸으면 처음부터 켜져 있다.
  let kept = server?.value ? JSON.stringify(server.value) : '', lookTimer = 0;
  const unsaved = () => { if (isChanged(JSON.parse(kept || baseline || 'null') || emptyDoc(), now())) return true; try { return !!(server?.unsaved || dirty)?.(); } catch { return false; } };
  function paintLook() { clearTimeout(lookTimer); lookTimer = 0; if (looks && !closed && editor) paintSave(saveButton, saveLook({changed: unsaved(), busy: saving || !!photoWait, saved: true})); }
  // 치는 동안: 꺼져 있으면 바로 켜고, 이미 켜져 있으면(되돌렸는지만 보면 된다) 긴 글에서 글자마다 견주지 않게 잠깐 모아 본다.
  const touched = () => { if (!looks) return; if (saveButton.dataset.saveState !== 'on') paintLook(); else if (!lookTimer) lookTimer = setTimeout(paintLook, 200); };
  // INPUT-쓰던글임시저장: 폰이 앱을 꺼도 이어 쓰게 쓰던 글을 서버에 맡긴다. 편집기가 실리기 전에는 아직 모르는 것(undefined)이라 건너뛴다.
  // 앞 창의 저장 소식(prior)은 여는 곳이 '저장하는 중'이라고 말해 둔 창(같은 종류를 다시 연 창)에만 이어서 말한다 — 상관없는 새 창에는 적지 않는다(알림과 맨 위 한 줄이 말한다).
  // 이 창이 저장하는 중에는 '저장 중…'을 덮지 않고, 지울 때는 그 소식이 아직 적혀 있을 때만 지운다.
  let priorText = '';
  const prior = text => { if (closed || saving || (text !== PRIOR_SAVING && !priorText) || (!text && status.textContent !== priorText)) return; priorText = text; say(text); };
  const draftKeep = keep ? watchDraft({el: shell, resume, say, prior, look: () => closed || !editor ? undefined : changed() ? keep(editor.getValue()) : null}) : null;

  // 761px~: the app's own menu stays beside the window (side); the window takes only the rest.
  // NOTE-크게쓰기틀(S70-38, 2026-11-25 사용자 "가"): the window sits in the body column's own frame — the same top and bottom as the menu card,
  // the same left and right as the screen's body column (the top line above every screen), and the same rounded card (ed-window.css).
  const FRAME_VARS = ['--ed-window-left', '--ed-window-top', '--ed-window-right', '--ed-window-bottom'];
  // EW-창가장자리(V90-EW1, 2026-12-08): the screen behind lays its cards out at fractional positions (the body column is e.g. 209.67 → 1408.33 wide),
  // and on a 125%/150%/175% screen each edge is painted on the device pixel nearest to it. Rounding the window to whole CSS px put its edge on a
  // different device pixel than the card behind, so one thin line of that card (list card, tool row) showed outside the window's side.
  // The window now spans the column outward — left/top down and right/bottom up to the next whole DEVICE pixel — so it always covers what is behind it.
  const DEV_EPS = 1e-6;
  const devFloor = value => { const dpr = window.devicePixelRatio || 1; return Math.floor(value * dpr + DEV_EPS) / dpr; };
  // Layout keeps CSS lengths in 1/64 px steps, so a length that is whole in device pixels (212.8px at 125% = 266 device px) lands a hair short of it (212.796875px = 265.996),
  // and a window edge that is not on a device pixel is painted blurred next to the screen-colored layer. Lengths are rounded up to the next 1/64 px exactly (0.03 device px at most).
  const px = value => (Math.ceil(value * 64 - 1e-9) / 64) + 'px';
  // EW-창가장자리(V91-EW2): the screen-colored layer right behind the window (ed-window.css .ed-window-edge). It is its own element, not a ::before of the window:
  // inside the window's stacking context even a z-index:-1 pseudo is painted above the window's own background and border (EW1 turned the head line and the
  // bottom row into the page color and hid the border and the rounded corners). A separate layer below the window leaves the window exactly as it was.
  const EDGE_DEVICE_PX = 4;
  const edge = document.createElement('div');
  edge.className = 'ed-window-edge'; edge.setAttribute('aria-hidden', 'true'); edge.hidden = true;
  function placeBesideNav() {
    const nav = PHONE.matches ? null : document.querySelector(NAV);
    const box = nav?.getClientRects().length ? nav.getBoundingClientRect() : null;
    const side = box ? 'side' : null;
    if (side) {
      const line = document.querySelector(COLUMN), col = line?.getClientRects().length ? line.getBoundingClientRect() : null;
      const width = document.documentElement.clientWidth, height = window.innerHeight;
      const left = col && col.left >= box.right ? col.left : box.right + NAV_GAP, right = col ? width - col.right : box.left;
      const frame = {'--ed-window-left': px(devFloor(left)), '--ed-window-right': px(Math.max(0, devFloor(right))), '--ed-window-top': px(Math.max(0, devFloor(box.top))), '--ed-window-bottom': px(Math.max(0, devFloor(height - box.bottom)))};
      shell.dataset.edNav = side;
      for (const [name, value] of Object.entries(frame)) { shell.style.setProperty(name, value); edge.style.setProperty(name, value); }
      edge.style.setProperty('--ed-window-ring', px(EDGE_DEVICE_PX / (window.devicePixelRatio || 1))); // a whole number of device pixels, so the layer's own outer edge is not blurred either
      edge.hidden = false;
    } else {
      delete shell.dataset.edNav;
      for (const name of [...FRAME_VARS, '--ed-window-ring']) { shell.style.removeProperty(name); edge.style.removeProperty(name); }
      edge.hidden = true;
    }
    shell.setAttribute('aria-modal', String(!side));
  }
  const navSize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => placeBesideNav()) : null;
  const navEl = document.querySelector(NAV);
  if (navEl) navSize?.observe(navEl);

  // ── 쓰는 대로 저장(auto) ──
  const autoLine = auto ? createAutoSave({run: args => save.run(args), limit, base: baseValue,
    say: (word, bad) => { if (closed) return; autoSaid.textContent = word; if (bad !== null) status.textContent = bad; },
    saved: value => { baseline = JSON.stringify(value); savedOnce = true; }}) : null;

  // ── saving ──
  // 저장하는 동안 [저장]: 남는 창은 '저장 중'(그 사이 또 고치면 켜짐), 닫히는 창은 전처럼 못 누름.
  const hold = on => {
    if (saveClose) for (const name of ['aria-disabled', 'aria-busy']) if (on) saveClose.setAttribute(name, 'true'); else saveClose.removeAttribute(name);
    if (looks) { if (on) paintSave(saveButton, 'busy'); else paintLook(); } else saveButton.disabled = on;
  };
  // SAVE2 [저장 후 닫기]: 저장하는 사이 더 쓴 글은 이어서 저장하고(몇 번까지만), 올라가는 사진은 글에 자리를 잡은 뒤에 저장한다. 다 담기지 않았으면 닫지 않는다.
  const CLOSE_ROUNDS = 3;
  const allSaved = () => !unsaved() && !changed();
  const stopPhotoWait = () => { if (photoWait) { photoWait = null; hold(false); say(''); } };
  async function photosIn() { // 끝까지 기다렸으면 true. 기다리는 동안에는 저장을 보낸 것이 아니므로 saving이 아니다 — ✕·뒤로가기는 평소처럼 묻고, 그러면 이 기다림은 그만둔다
    if (!editor.photosGoing()) return true;
    const mine = photoWait = {};
    hold(true); say('사진이 다 올라가면 이어서 저장해요…');
    await editor.photosSettled();
    if (closed || photoWait !== mine) return false;
    photoWait = null; hold(false); say('');
    return true;
  }
  function closeSaved() {
    if (editor.pendingCount()) { say('올리지 못한 사진이 있어 창을 닫지 않았어요. 그 사진을 다시 올리거나 삭제해 주세요.'); return; }
    close({saved: true});
  }
  async function runSave({andClose = false, round = 1} = {}) {
    if (!save || saving || photoWait || closed) return;
    if (!editor) { if (andClose && allSaved()) close({saved: true}); return; } // 글 칸이 아직 안 실렸다: 고친 것이 없을 때만 닫는다
    if (andClose && !await photosIn()) return;
    if (auto) { if (editor.settling()) await editor.settle(); if (await autoLine.save({last: true}) && !closed) close({saved: true}); return; }
    // 하위 노트를 만드는 중이면 그 자리가 글에 들어온 뒤의 글을 저장한다(그 사이 창이 닫히면 onClose의 saving으로 여는 곳이 이어받는다).
    if (editor.settling()) {
      saving = true; hold(true); say('저장 중…');
      await editor.settle();
      if (closed) { left?.fail(); return; }
      saving = false; hold(false); say('');
    }
    const value = editor.getValue();
    // A new text (draft) always goes to the opener's save, which says what is missing (제목이나 본문을 써 주세요) rather than closing quietly.
    if (!draft && !saveUnchanged && !isChanged(baseValue(), value) && !own() && !(looks && unsaved())) {
      // Nothing was changed: nothing is written (설계 결정 D). A window that stays open says so; the others just close.
      if (andClose) closeSaved(); else if (keepOpen) say('바뀐 것이 없어요'); else close({saved: true});
      return;
    }
    const prep = prepareSave({value, limit: typeof limit === 'function' ? limit() : limit, textOnly});
    if (!prep.ok) { say(prep.message); return; }
    saving = true; hold(true); say('저장 중…');
    let result;
    try { result = await save.run({value: prep.value, text: prep.text, textOnly}); } catch (error) { result = {ok: false, message: error?.message}; }
    saving = false;
    if (closed) { if (result?.ok) left?.drop(); else left?.fail(result?.outcome); return; } // 저장 중에 닫혀 남겨 둔 글: 저장됐으면 지우고, 못 했으면 줄을 띄우고 알린다
    if (result?.ok && keepOpen) baseline = kept = JSON.stringify(value);
    hold(false);
    if (result?.ok && keepOpen) {
      savedOnce = true; say(result.message || '저장했어요'); if (draft) draft = false;
      if (!andClose) return;
      if (allSaved() && !editor.photosGoing()) closeSaved();
      else if (round < CLOSE_ROUNDS) await runSave({andClose, round: round + 1});
      else say('저장하는 동안 더 쓴 글이 있어 창을 닫지 않았어요. 다시 눌러 주세요.');
    }
    else if (result?.ok) { savedOnce = true; baseline = JSON.stringify(value); draft = false; close({saved: true}); }
    else say(result?.message || '저장하지 못했어요. 다시 눌러 주세요.');
  }

  // ── export ──
  async function exportAs(value) {
    if (closed || !editor) return;
    const doc1 = editor.getValue();
    if (value === 'telegram') {
      const ok = await copyText(toTelegram(doc1));
      say(ok ? '텔레그램용 글을 복사했어요. 텔레그램에 붙여 넣으세요.' : '복사하지 못했어요. 다시 눌러 주세요.');
      if (ok) flashDone(() => shell.querySelector('[data-edw-export]')); // UI-눌림느낌: the sheet is closed, so [내보내기] says '✓ 복사됨'
    } else if (value === 'hangul') {
      const copy = toHangul(doc1);
      const ok = await copyText(copy.text, {html: copy.html});
      say(ok ? '한글용 글을 복사했어요. 한글에 붙여 넣으세요.' : '복사하지 못했어요. 다시 눌러 주세요.');
      if (ok) flashDone(() => shell.querySelector('[data-edw-export]')); // UI-눌림느낌
    } else {
      const found = EXPORTS.find(([v]) => v === value)?.[1];
      if (found) say(`${found}는 준비 중이에요.`);
    }
  }

  // ── leaving: the ✕ button, Escape, the back button or the PC menu ──
  // On a phone the bottom tabs are hidden while the window is open (S48-6b, html.ed-window-open in topbar-actions.css), so a tab press
  // reaches here only from the PC menu (or a tab shown again by another screen). UI-키보드하단바: a tab press closes the window first and
  // then goes on as that tab (the window's own history entry steps back before the tab moves). With changes not saved it asks first; the back button never asks (it hands the text to onClose).
  function leaveTo(tab) {
    if (closed) return;
    const waitBack = history.state?.kptuOverlay === ID;
    close({leaving: true});
    const go = () => { if (tab.isConnected) tab.click(); };
    if (waitBack) window.addEventListener('popstate', () => queueMicrotask(go), {once: true}); else go();
  }
  const askReturn = {setAttribute() {}, hidden: false, get isConnected() { return !closed && !asking; }, focus: () => editor?.focus()};
  function ask(tab = null) {
    stopPhotoWait();
    leavingTab = tab;
    void closeChoices().open('close', askReturn, done);
  }
  function closeChoice(value) {
    const tab = leavingTab; leavingTab = null;
    if (value !== 'close' || closed) return;
    asking = true;
    // The sheet's own history entry steps back first, then the window's.
    void closeSheet.close().then(() => { if (tab) leaveTo(tab); else close(); });
  }
  function requestClose({fromBack = false} = {}) {
    if (closed) return;
    if (fromBack || saving || auto || (resume && !editor) || !changed()) { // 이어 쓸 글을 아직 못 받은 창: 버릴 글이 없으니 묻지 않는다(서버에 그대로)
      close({back: fromBack}); return; }
    ask();
  }
  // 뒤로가기(폰 옆으로 밀기, mobile-modal-history.js kptuBack): 쓰던 글이 서버(keep)나 여는 곳의 칸(backKeeps)에 남는 창은 지금처럼 묻지 않고 닫힌다.
  // 남길 곳이 없는 창은 고친 글이 있으면 닫지 않고(창의 기록 칸은 다시 쌓인다) [✕]와 같은 물음을 그 뒤에 연다. 고친 것이 없으면 묻지 않는다.
  shell.kptuBack = () => {
    if (closed) return true;
    if (asking || leavingTab) return false;
    if (keep || backKeeps || saving || auto || !editor || !changed()) { requestClose({fromBack: true}); return true; }
    queueMicrotask(() => { if (!closed) ask(); });
    return false;
  };
  function onTab(e) {
    const tab = e.target.closest?.(TABS);
    if (!tab || closed) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!saving && !auto && changed()) ask(tab); else leaveTo(tab);
  }
  // Capture on window runs before every document listener (the deferred-view loader stops a click for a view not loaded yet).
  window.addEventListener('click', onTab, true);

  shell.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !shell.contains(b)) return;
    if (b.hasAttribute('data-edw-export')) void exportChoices().open('export', share);
    else if (b.hasAttribute('data-edw-save')) void runSave();
    else if (b.hasAttribute('data-edw-save-close')) void runSave({andClose: true});
    else if (b.hasAttribute('data-edw-remove')) close({removed: true});
    else if (b.dataset.close === ID || b.hasAttribute('data-edw-cancel')) {
      // The app's shared [data-close] handler (team.js) would hide the window at once; this window decides (it may ask first).
      e.stopPropagation();
      requestClose({fromBack: shell.dataset.kptuHistoryClosing === 'pop'});
    }
  });
  // Escape with a small box open closes only the box (it must not reach the dialog's own Escape, which closes the window).
  shell.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !editor?.hasBox()) return;
    e.preventDefault(); e.stopPropagation();
    editor.closeBoxes(); editor.focus();
  }, true);
  const onWide = () => placeBesideNav();
  WIDE.addEventListener('change', onWide); PHONE.addEventListener('change', placeBesideNav); window.addEventListener('resize', placeBesideNav);

  // ── back button: the small boxes (글자색·표 크기·표 칸 메뉴 …) first, then the window ──
  // A box opened inside the editor takes one history entry (KPTURouter.layer, BUG-뒤로가기). Back closes only that box; the next Back
  // reaches the window's own entry. A box closed another way (a choice, a press outside) gives its entry back.
  function onBox(open) {
    if (closed) return;
    if (open) boxLayer ||= window.KPTURouter?.layer?.open('ed-window-box', {close: () => { boxLayer = null; editor?.closeBoxes(); return true; }}) || null;
    else if (boxLayer) { const layer = boxLayer; boxLayer = null; layer.close(); }
  }

  // ── close ──
  // onClose의 saving = [저장]을 누른 뒤 끝나기 전에 닫힘. back: 뒤로가기로 닫힘(묻지 않고 닫는 길) — 여는 곳이 저장 안 된 글을 어떻게 할지 정할 때 쓴다.
  function close({silent = false, saved = false, back = false, leaving = false, removed = false} = {}) {
    if (closed) return;
    // 저장했거나 사람이 물음에서 닫기를 골랐다: 맡긴 글을 지운다. 묻지 않고 닫히는 길(뒤로가기, 저장 중 닫기, 다른 창에 밀려 말없이 닫힘)은
    // 지금 글까지 서버에 남긴다. 창을 치우기 전에 해야 마지막 글이 담긴다.
    if ((silent || back || saving) && !saved && changed()) left = draftKeep?.leave(toPlain(now()), {saving}) || null; else void draftKeep?.end();
    closed = true; clearTimeout(lookTimer);
    WIDE.removeEventListener('change', onWide); PHONE.removeEventListener('change', placeBesideNav); window.removeEventListener('resize', placeBesideNav);
    window.removeEventListener('click', onTab, true); navSize?.disconnect();
    if (share.getAttribute('aria-expanded') === 'true') exportSheet?.dismiss();
    if (leavingTab) { leavingTab = null; closeSheet?.dismiss(); }
    if (!asking && closeSheet && current === handle) closeSheet.dismiss();
    const value = now(), mine = own(), result = {saved: (saved || savedOnce) && !isChanged(baseValue(), value) && !mine, changed: (isChanged(baseValue(), value) && !!editor) || mine, back, saving: saving && !saved, left, value, text: toPlain(value), spot: editor?.caretSpot() || null};
    if (boxLayer) { const layer = boxLayer; boxLayer = null; layer.close(); }
    const work = auto ? finish?.({removed}) || null : null;
    shell.classList.add('hidden'); shell.setAttribute('aria-hidden', 'true');
    window.KPTUA11y?.dialog.deactivate?.(shell, {restoreFocus: false});
    document.documentElement.classList.remove('ed-window-open');
    if (current === handle) current = null;
    if (auto) Object.assign(result, {leaving, removed, silent, done: autoLine.finish({removed, work})});
    else editor?.destroy();
    editor = null;
    // Let mobile-modal-history see the hidden state (and step back) before the node goes.
    edge.remove();
    queueMicrotask(() => shell.remove());
    if (!silent || auto) onClose(result);
    else if (trigger?.isConnected) trigger.focus?.({preventScroll: true});
  }

  const handle = {
    close, say, prior, touched, exportAs, closeChoice,
    saveNow: () => autoLine?.save({force: true}), // auto: 글은 그대로인데 글자가 달라졌을 때(넣은 운동을 고침)
    get changed() { return changed(); }, get closed() { return closed; }, get editor() { return editor; }, get late() { return editor || autoLine?.editor || null; }, get element() { return shell; },
    ready: null,
  };

  document.body.append(edge, shell);
  document.documentElement.classList.add('ed-window-open');
  placeBesideNav();
  window.KPTUA11y?.dialog.activate?.(shell, {trigger, initialFocus: done, onRequestClose: () => { if (editor?.closeBoxes() || asking) return; requestClose(); },
    companions: () => PHONE.matches ? [] : document.querySelectorAll(`${NAV} :is(button, a[href]):not([disabled])`)});
  current = handle;
  handle.ready = (async () => {
    await ensureStyles();
    if (closed) return handle;
    // NOTE-노션편집 ①(나): blocks — the opener's 블록 편집 state and switch (notes), the same as its edit field.
    const made = await createDocEditor({host: body, value: start, label, placeholder, onBox, head: headNode, photos, files, onFiles, shortcuts, lineWidth: true, blocks, noteLinks, calendar, tasks, forms, onChange: auto ? autoLine.touched : looks ? touched : null}); // S71-65 forms: [넣기 ▾] › [서식](새 노트 창만) · S69-98 ⑧ noteLinks: '[[' 노트 연결(노트만) // NOTE-글폭: 큰 창 글 줄도 같은 폭·같은 손잡이
    if (closed) { made.destroy(); return handle; }
    editor = made; autoLine?.attach(made);
    // The editor's own first value is the baseline (its cleaning may differ in small ways from the converted one), so opening alone is "not changed".
    baseline = JSON.stringify(editor.getValue());
    paintLook();
    draftKeep?.touch(); // 이어받은 글이 이제 창에 보인다: 여기서부터 이 창이 그 글의 주인이다
    if (spot) editor.goTo(spot); else editor.focus(); // NRS1: 수정 화면에서 고치던 자리에서 이어서
    return handle;
  })().catch(error => {
    // 글 칸을 받지 못했다. 이어 쓰던 글은 창이 보인 적이 없어 닫아도 서버에 그대로 남는다(input-draft-model.mjs).
    say(resume ? '글 칸을 불러오지 못했어요. 쓰던 글은 그대로 남아 있으니 창을 닫고 최신화한 뒤 이어 써 주세요.' : '글 칸을 불러오지 못했어요. 창을 닫고 최신화한 뒤 다시 열어 주세요.');
    throw error;
  });
  return handle;
}
