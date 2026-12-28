// ED③ 업데이트 (설계 docs/design/unified-editor.md 11.4 순서 3): the update's big window in the new editor (ed-window.js), for a new update
// (the phone app's home widget [업데이트] through KPTUQuickWrite — QUICK-입력정리 2026-11-28 removed the PC [+ 추가] row and the home and basket
// inputs' [크게]) and for the basket update's [큰 창에서 수정]. An organization's
// or a project's own record input ([크게] there) opens it too (ED③ 기록, 순서 5); the old window is gone (순서 6).
// The window saves nothing by itself: openUpdateWindow saves through the same existing owner-RLS paths the old window used (update-places.js saveUpdate / saveUpdateFilesBehind, the basket upload).
//   - [기록할 곳 ▾] above the text: nothing chosen is the basket (미분류); one or more places as before (update-places.js).
//   - [📎 첨부] under the text: the opener's own file batch (an organization's record input) or this window's.
//   - The saved form (doc) goes with the letters: onto the basket update, or (ED③ 기록, 순서 5) onto one organization's or project's own
//     record. One project's record is a one-line summary, so its letters stop at 500 (textLimitFor).
//   - There is no [업데이트 | 노트] switch here: a note is written from the note input / [+ 추가] → [노트] (note-window.js).
import {holdToast as kptuHoldToast} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import {openEdWindow} from './ed-window.js';
import {createChoiceSheet} from './choice-sheet.js';
import {validateNoteText} from './basket-data.js';
import {createUploadBatch} from './basket-upload.js';
import {attachRow} from './note-window.js';
import {readPlaces, placeSources, placeSheetHtml, placeWriteIn, bindPlaceWriteIn, placeValue, keepPlaces, samePlace, placeList, togglePlace, choiceCountText, placesLabel, PLACE_LIMIT, saveUpdate, saveUpdateFilesBehind, rememberPlace, linkFailText, textLimitFor} from './update-places.js';
import {word} from './brand/brand.mjs';
import {toPlain} from './ed-text.mjs';
import {oneLine, saveOutcome} from './input-draft-model.mjs';
import {takeKept, PRIOR_SAVING} from './input-draft.js';

export const UPDATE_TEXT_MAX = 20000;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
function toast(message) {
  const box = document.querySelector('#toast'); if (!box) return;
  box.textContent = message; kptuHoldToast(box);
}
export const savedMessage = saved => saved.places?.length || saved.place ? `${saved.name || '선택한 곳'} 기록에 저장했어요.` : '잊지 말기에 저장했어요.';
// BIZ-저장먼저닫기 2차: the files are still going up when the window closes (the line above the bottom bar shows them to the end).
// UX-알림하나로(S59-21): 그 진행·끝은 하단바 위 한 줄 하나가 말한다 — 저장 알림은 글을 저장한 것만(글 없이 파일만이면 '' = 띄우지 않음).
export const sendingMessage = (saved, letters) => letters.trim() ? savedMessage(saved) : '';
let sheet = null, active = null;
function placeSheet() {
  sheet ||= createChoiceSheet({id:'edwPlaceSheet', titleId:'edwPlaceSheetTitle', historyKey:'kptuEdwPlace',
    canOpen:() => !!active && !active.closed(), choices:() => active.load(),
    // UPD-여러곳고르기: a press only marks (pending); [저장] keeps the marks, every other close drops them.
    render:() => { if (active) { active.pending = [...active.chosen]; active.writeIn = placeWriteIn(active.places); } return {title:'기록할 곳 선택', search:word('조직·사업영역 이름 검색'), searchAlways:true, split:true, html:placeSheetHtml(active?.places, active?.pending, esc, {writeIn:active?.writeIn})}; },
    multi:() => active ? {pressed:value => value === 'basket' ? !active.pending.length : active.pending.some(p => placeValue(p) === value), label:choiceCountText(active.pending)} : null,
    onSelect:(kind, value) => active?.toggle(value), onCommit:() => active?.choose(),
    onError:error => active?.say(error?.message || '기록할 곳을 불러오지 못했어요.')});
  // S61-52: 담당조직 맨 아래 [직접 쓰기](update-places.js, 모든 조직 고르기 창과 같은 부품).
  bindPlaceWriteIn(sheet, 'edwPlaceSheet', () => active && {places:active.places, writeIn:active.writeIn, toggle:value => active.toggle(value)});
  return sheet;
}
function placeRow() {
  const row = document.createElement('div'); row.className = 'edw-place-row';
  const label = document.createElement('span'); label.className = 'edw-place-label'; label.textContent = '기록할 곳';
  const button = document.createElement('button'); button.type = 'button'; button.dataset.edwPlace = ''; button.setAttribute('aria-haspopup', 'dialog');
  row.append(label, button);
  return {row, button};
}

// text: the input's letters (kept as written), or doc: a saved form kept in this tab's memory from an earlier unsaved close.
// place: null (basket), {kind, id} or a list.
// fileRecord (ORG-기록첨부): true only for an organization's record input — files without letters still make that record (update-places.js).
// own: {place, name} the opener's own record, kept chosen. upload: {getBatch(), isBusy(), onChange(), reset()} the opener's file batch.
// onSaved({kind:'update', place, places, name}) after a save.
// onClose(text, {saved, places, value, saving}) when it closes (saving = its save is still going): text/value = what was written (letters / saved form), saved = it was saved.
export function openUpdateWindow({text = '', doc = null, title = '쓰기', draft = true, place = null, rt = window.KPTURuntime,
  own = null, upload = null, fileRecord = false, resume = null, onSaved = () => {}, onClose = () => {}} = {}) {
  const owner = rt.session.read()?.user?.id;
  // INPUT-쓰던글임시저장: 이 탭 메모리에 둔 글이 '쓰던 글'로도 남아 있으면 같은 글로 이어 쓴다. 그 줄에서 이미 이어 썼거나 버린 글은 다시 꺼내지 않는다.
  const kept = own || upload || !draft || resume ? null : takeKept('update', text);
  if (kept?.gone) { text = ''; doc = null; } // 이미 저장된 글, 또는 저장이 아직 도는 글(saving): 빈 창으로 연다
  else if (kept) { resume = kept.resume; place ||= resume.body?.places || null; }
  let handle = null, saved = null, flight = null, closed = false, busy = false, ownBatch = upload ? null : createUploadBatch();
  const batch = () => upload ? upload.getBatch() : ownBatch;
  const ownPlace = own?.place || null;
  const say = message => { if (!closed) handle?.say(message); };
  const head = placeRow();
  const files = attachRow({id:'edwUpdateAttach', getBatch:batch, isBusy:() => busy || !!upload?.isBusy?.(), say:message => { upload?.onChange?.(); say(message); paint(); }});
  const state = {
    places:null, chosen:placeList(place), pending:[],
    closed:() => closed,
    say,
    load() {
      if (state.places) return Promise.resolve(state.places);
      flight ||= (async () => {
        await Promise.all([import('./organization-order.js'), import('./project-catalog.js')]);
        const read = await readPlaces(placeSources(rt), {rt, isCurrent:() => !closed && rt.session.read()?.user?.id === owner});
        if (!read) throw new Error('기록할 곳을 불러오지 못했어요.');
        state.places = read; state.chosen = state.chosen.filter(p => (ownPlace && samePlace(p, ownPlace)) || keepPlaces(read, [p]).length); paint();
        return read;
      })().catch(error => { flight = null; throw error; });
      return flight;
    },
    toggle(value) {
      const next = togglePlace(state.pending, value);
      if (next) state.pending = next; else say(`한 번에 ${PLACE_LIMIT}곳까지 선택할 수 있어요.`);
    },
    choose() { state.chosen = [...state.pending]; paint(); say(state.chosen.length ? `${name()} 기록에 저장돼요.` : '잊지 말기에 저장돼요.'); },
  };
  const name = () => placesLabel(state.places, state.chosen, p => ownPlace && samePlace(p, ownPlace) ? own.name || '' : '');
  function paint() {
    const label = state.chosen.length ? name() || '선택한 곳' : '잊지 말기(미분류)';
    head.button.textContent = label + ' ▾'; head.button.title = '기록할 곳: ' + label;
    head.button.setAttribute('aria-label', state.chosen.length && name() ? '기록할 곳 선택: ' + name() : '기록할 곳 선택');
  }
  head.button.addEventListener('click', () => void placeSheet().open('place', head.button));
  paint();

  // The window's own save: the basket update with the text, its files and the saved form.
  // BIZ-저장먼저닫기 2차(S59-10): with files, only the letters (and the form) are saved and linked here — the window closes on that — and
  // the files go up behind on the update's line (update-places.js saveUpdateFilesBehind); the batch is handed over and this one emptied.
  async function saveOwn(letters, target, doc1, label) {
    const list = batch();
    if (!list.entries.length) return saveUpdate({places:target, text:letters, owner, doc:doc1}, rt);
    const result = await saveUpdateFilesBehind({places:target, text:letters, batch:list, doc:doc1, where:target.length ? `${label || '선택한 곳'} 기록` : '잊지 말기', ...(fileRecord ? {fileRecord} : {})}, rt);
    if (upload) upload.reset?.(); else ownBatch = createUploadBatch();
    return {...result, sending:true};
  }
  async function run({value, text: letters}) {
    if (rt.session.read()?.user?.id !== owner) return {ok:false, message:'로그인 정보가 바뀌었어요. 다시 열어 주세요.'};
    const count = files.pending(), target = [...state.chosen], label = name();
    busy = true; files.picker.render();
    let warning = '', sending = false;
    try {
      if (!count) { if (!letters.trim()) return {ok:false, message:'글을 입력해 주세요.'}; if (!target.length || target.length > 1) validateNoteText(letters); }
      const doc1 = letters.trim() ? value : null;
      const result = await saveOwn(letters, target, doc1, label);
      if (result?.ok === false) return result;
      if (result?.stale) return {ok:false, message:'로그인 정보가 바뀌었어요. 다시 열어 주세요.'};
      if (result?.linkError) warning = linkFailText;
      sending = !!result?.sending;
      saved = {kind:'update', place:target.length === 1 ? target[0] : null, places:target, name:label};
      // UI-기록할곳되돌리기: places picked here (not the opener's own record alone) come first on the 최근 line next time.
      if (!(target.length === 1 && ownPlace && samePlace(target[0], ownPlace))) rememberPlace(target);
      if (!target.length) window.dispatchEvent(new CustomEvent('kptu:basket-note-created'));
    } catch (error) { return {ok:false, outcome:saveOutcome(error), message:error?.message || '저장하지 못했어요. 다시 눌러 주세요.'}; }
    finally { busy = false; if (!closed) files.picker.render(); }
    { const said = warning || (sending ? sendingMessage(saved, letters) : savedMessage(saved)); if (said) toast(said); } onSaved(saved);
    return {ok:true};
  }
  // INPUT-쓰던글임시저장(요청 5020번): 잊지 말기 새 글 창만(조직·사업 기록 칸이 연 창은 그 칸의 글이라 2단계에서).
  const keep = own || upload || !draft ? null : value => ({kind:'update', body:{label:oneLine(toPlain(value)), doc:value, places:[...state.chosen], files:files.pending()}});
  handle = openEdWindow({title, doc, text, draft, keep, resume, saveUnchanged:true, limit:() => files.pending() ? UPDATE_TEXT_MAX : textLimitFor(state.chosen), head:head.row, foot:files.node, onFiles:list => files.picker.add(list),
    dirty:() => files.pending() > 0, placeholder:'남길 것을 입력하세요', save:{aria:'잊지 말기에 저장', run},
    onClose:({text: letters, value, saving}) => { closed = true; if (active === state) active = null; sheet?.dismiss(); onClose(letters, {saved, places:[...state.chosen], value, saving}); }});
  if (!handle) return null;
  if (kept?.saving) handle.prior(PRIOR_SAVING); // 앞 저장이 끝나면 input-draft.js가 지우거나 바꾼다
  active = state;
  if (state.chosen.length && !state.places) void state.load().catch(() => {});
  return handle;
}

// [큰 창에서 수정] on the basket update: doc (its saved form) or text (old letters, converted in memory; nothing is written by opening).
// save({value, text}) → Promise<{ok, message?}> is the basket screen's own save (an ok closes the window). attach: {getBatch, isBusy} for [📎 첨부].
export function openUpdateEditWindow({doc = null, text = '', draft = false, backKeeps = false, save, attach = null, onClose = () => {}} = {}) {
  let handle = null;
  const files = attach ? attachRow({id:'edwUpdateEditAttach', getBatch:attach.getBatch, isBusy:attach.isBusy, say:message => handle?.say(message)}) : null;
  handle = openEdWindow({title:'큰 창에서 수정', doc, text, draft, backKeeps, limit:UPDATE_TEXT_MAX, foot:files?.node || null, onFiles:files ? list => files.picker.add(list) : null,
    dirty:() => (files?.pending() || 0) > 0, placeholder:'잊지 말기에 남길 것',
    save:{aria:'저장', run:({value, text: letters}) => save({value, text:letters})}, onClose});
  if (handle && files) handle.renderFiles = () => files.picker.render();
  return handle;
}
