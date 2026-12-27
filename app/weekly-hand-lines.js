// WEEKLY-한흐름확정 ⑤ 남은 부분(요청함 11/01 01:20·01:24 — "모든 묶음에 [+ 추가]"): [주간 정리] '5. 주요 일정'과 '참고'의 손으로 더한 줄.
// 다른 묶음과 같은 모양: 묶음 제목 줄 오른쪽 작은 [+ 추가], 줄 끝 작은 ⋯([고치기]·[지우기]) — row-more.js.
// - 5. 주요 일정: 표 줄은 journal-weekly.js 가 달력 일정과 함께 그린다(⋯, data-journal-hand-fix·delete="calendar:id").
//   이 자리는 [+ 추가]·고치기 칸(2) 주요 일정 줄과 같은 부품 dayRowForm — 날짜·시간·내용·장소)·결과 한 줄만 그린다. 날짜는 그 표의 2주 안.
//   요청 4729: 날짜는 [하루 | 기간](조직 기록 줄과 같은 부품). 줄 [수정] 상자는 표의 그 줄 자리(data-journal-hand-edit-slot, journal-weekly.js가 자리만 둠)에, [+ 추가] 상자는 이 자리에.
// - 참고: 이 자리가 '내 메모' 줄(⋯)·[+ 추가]·한 줄 칸을 모두 그린다.
// - 저장: 그 주 주간보고 행 draft.hand(weekly-hand.mjs) — 누름 한 번 = changeWeekDocs 한 번(다시 읽고 그 칸만, 동작 기록 picks 를 같은 쓰기에).
// 자리 하나의 그리기 주인은 이 모듈 하나(journal.js 는 자리만 찾아 부른다). 브라우저 저장소에 아무것도 두지 않는다. 글은 로그에 쓰지 않는다.
import {changeWeekDocs, draftHand, withHand, withLinePick} from './weekly-draft-store.js';
import {withHandRow, withoutHandRow, handText, HAND_CALENDAR_MAX, HAND_NOTES_MAX, HAND_NOTE_MAX} from './weekly-hand.mjs';
import {cleanTime} from './weekly-schedule-rows.mjs';
import {dayRowForm} from './weekly-hq-schedule.js';
import {lineField, fitAll} from './auto-grow.js'; // UI-줄입력늘어나기
import {rangeDay} from './weekly-exec-requests.js';
import {TIME_HINT} from './time-input.js';
import {rowMore, partAdd} from './row-more.js';
import {watchLeave} from './leave-save.js';
import {waitHtml} from './wait-state.js';
import {autoLink} from './video-embed.mjs'; // 이슈 4956 ④: 표 속 주소도 누르면 열린다(칸·줄 누름은 링크를 비켜 간다)
import {notify} from './small-notice.js'; // WEEKLY-주간정리다듬기 ⑤: 더했어요·삭제했어요·수정했어요는 화면 아래 5초 알림 하나(표 아래에 쌓지 않음)

const TEXT = Object.freeze({
  missing:'저장 칸이 아직 준비되지 않았어요(서버 적용 전).',
  failed:'불러오지 못했어요.',
  saveFailed:'저장하지 못했어요. 잠시 뒤 다시 해 주세요.',
  noTitle:'내용을 적어 주세요.',
  noDay:'날짜를 선택해 주세요(표의 2주 안).',
  badEnd:'끝나는 날은 시작일과 같거나 뒤여야 해요.',
  badTime:TIME_HINT,
  full:part => `줄은 ${part === 'calendar' ? HAND_CALENDAR_MAX : HAND_NOTES_MAX}개까지예요.`,
});
// ⑤-3b: 5번 절 이름은 '내 양식' 제목(model.titles.calendar). 참고는 화면 묶음(양식 항목 아님).
const LABEL = Object.freeze({calendar:model => model?.titles?.calendar ?? '', notes:() => '참고 내 메모'});
const states = new Map(); // part → ui
const fresh = start => ({start, editing:null, draft:{}, saving:false, status:'', error:false, invalid:'', focus:''});

// 그 묶음에서 지금 고치는 줄 id(새 줄·없음이면 '') — 표를 그리는 journal-weekly.js 가 그 줄에 자리를 둔다.
export const handEditing = (part, start) => { const ui = states.get(part); return ui && ui.start === start && ui.editing && ui.editing !== 'new' ? ui.editing : ''; };

// slot: 자리(journal-part-slot), part: 'calendar' | 'notes', model: weeklySummary 결과(hand·calendar), start: 그 주 월요일.
// lead: 제목 줄 [+ 추가] 앞에 둘 작은 글자 버튼들 [{text, data, aria, disabled}](5. 주요 일정 [AI로 다듬기] — 누르기는 journal.js).
export function paintHandLines(slot, {part, model, start, rt = window.KPTURuntime, onSaved = () => {}, redraw = () => {}, lead = []}) {
  if (!slot) return;
  let ui = states.get(part);
  if (!ui || ui.start !== start) states.set(part, ui = fresh(start));
  const set = next => { ui = next; states.set(part, next); };
  const doc = slot.ownerDocument;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (text, data, cls = 'mini') => { const b = el('button', cls, text); b.type = 'button'; b.dataset[data] = part; return b; };
  const hand = model?.hand;
  if (!hand || hand.loading) { slot.innerHTML = waitHtml({rows:1}); return; }
  if (hand.missing) { const p = el('p', 'journal-muted', TEXT.missing); p.dataset.journalHandMissing = part; slot.replaceChildren(p); return; }
  if (hand.failed || !hand.editable) { const p = el('p', 'wait-fail journal-failed', TEXT.failed); slot.replaceChildren(p); return; }
  const rows = part === 'calendar' ? hand.calendar : hand.notes, busy = ui.saving;
  const days = model.calendar?.days ?? [];
  // 줄 [수정] 상자의 자리 = 표의 그 줄. 없으면(새 줄·표에 안 보이는 줄) 이 자리.
  const box = slot.closest('[data-journal-weekly]') ?? slot;
  const spot = part === 'calendar' ? box.querySelector('[data-journal-hand-edit-slot]') : null;
  const parts = [];
  if (!ui.editing) {
    const add = btn('+ 추가', 'journalHandAdd', 'journal-part-add-button'); add.setAttribute('aria-label', `${LABEL[part](model)} 줄 추가`.trim());
    add.disabled = busy || rows.length >= (part === 'calendar' ? HAND_CALENDAR_MAX : HAND_NOTES_MAX);
    const front = lead.map(x => { const b = el('button', 'journal-part-add-button', x.text); b.type = 'button'; b.dataset[x.data] = ''; if (x.aria) b.setAttribute('aria-label', x.aria); b.disabled = !!x.disabled; return b; });
    parts.push(partAdd(doc, [...front, add]));
  }
  if (part === 'notes') {
    const ul = el('ul', 'journal-weekly-list journal-hand-notes'); ul.dataset.journalHandList = part;
    for (const r of rows) {
      const li = el('li'); li.dataset.journalHandRow = r.id;
      if (ui.editing === r.id) { li.append(noteForm()); ul.append(li); continue; }
      li.append(el('span', 'weekly-flow-text', r.text));
      if (!busy && !ui.editing) li.append(' ', more(r.id, r.text));
      ul.append(li);
    }
    if (ui.editing === 'new') { const li = el('li'); li.append(noteForm()); ul.append(li); }
    if (ul.children.length) parts.push(ul);
  } else if (ui.editing) {
    const row = ui.editing === 'new' ? null : rows.find(r => r.id === ui.editing);
    const form = dayRowForm(doc, {values:ui.draft, busy, invalid:ui.invalid, idBase:`journalHand-${ui.editing}`, field:'journalHandField', cancel:'journalHandCancel', save:'journalHandSave', tag:part, range:ui.draft.mode ?? '', min:ui.draft.mode === 'range' ? '' : days[0] ?? '', max:days.at(-1) ?? ''});
    form.dataset.journalHandForm = row?.id ?? 'new';
    // WEEKLY-줄눌러고치기(이슈 3818): 고치던 줄(새 줄 아님) 상자 밖을 누르면 [저장]과 같은 길로 저장한다(leave-save.js). 상자 안·[취소]는 저장하지 않는다.
    if (row) {
      watchLeave(`hand:${part}`, {box: () => (ui.editing === row.id && !ui.saving && box.isConnected ? box.querySelector('[data-journal-hand-form]') : null), onLeave: () => {
        const live = box.querySelector('[data-journal-hand-form]');
        // 하나도 안 고쳤으면 저장 없이 조용히 닫는다(누르고 바로 나간 것).
        if (part === 'calendar' && (ui.draft.mode === 'range') === !!row.until && ['day', 'until', 'time', 'title', 'place'].every(n => (live?.querySelector(`[data-journal-hand-field="${n}"]`)?.value ?? row[n] ?? '') === (row[n] ?? ''))) { set(fresh(start)); redraw(); return; }
        void saveEdit();
      }});
    }
    if (spot) spot.replaceChildren(form); else parts.push(form);
  }
  const say = el('p', 'journal-line-status', ui.status || ''); say.dataset.journalHandStatus = part; say.setAttribute('role', 'status'); say.setAttribute('aria-live', 'polite');
  if (ui.error) say.classList.add('journal-failed');
  if (spot && ui.editing) spot.append(say); else parts.push(say); // 알림 한 줄은 고치는 상자 바로 아래
  slot.replaceChildren(...parts); autoLink(slot);
  fitAll(slot); if (spot) fitAll(spot); // UI-줄입력늘어나기
  // 5. 주요 일정 표 줄의 ⋯ 는 자리 밖(같은 묶음 안 표)에 있어 묶음에서 받는다.
  box.onclick = onClick; box.oninput = onInput; box.onkeydown = onKey;
  if (ui.focus) { (box.querySelector(ui.focus))?.focus(); ui.focus = ''; }

  function more(id, text) {
    return rowMore(doc, {label:`수정·삭제: ${text}`, data:{journalHandMore:`${part}:${id}`}, items:[
      {text:'수정', data:{journalHandFix:`${part}:${id}`}, aria:`수정: ${text}`},
      {text:'삭제', data:{journalHandDelete:`${part}:${id}`}, aria:`삭제: ${text}`, danger:true}]});
  }
  function noteForm() {
    const f = el('span', 'journal-file-edit weekly-flow-edit');
    const input = lineField(doc, {value: ui.draft.text ?? '', maxLength: HAND_NOTE_MAX}); input.dataset.journalHandField = 'text'; // UI-줄입력늘어나기
    input.setAttribute('aria-label', ui.editing === 'new' ? '메모 줄 추가' : '메모 줄 수정'); input.disabled = busy; input.autocomplete = 'off';
    if (ui.invalid === 'text') input.setAttribute('aria-invalid', 'true');
    const cancel = btn('취소', 'journalHandCancel', 'row-act'), ok = btn('저장', 'journalHandSave', 'mini primary'); cancel.disabled = ok.disabled = busy;
    f.append(input, ' ', cancel, ok); // UI-저장자리: [취소] 왼쪽, [저장] 맨 오른쪽
    return f;
  }
  function onInput(event) {
    const t = event.target;
    if (!t.matches?.('[data-journal-hand-field]') || !ui.editing) return;
    ui.draft[t.dataset.journalHandField] = t.value;
    if (t.dataset.journalHandField === 'day') box.querySelector('[data-journal-hand-field="until"]')?.setAttribute('min', t.value);
    if (ui.invalid === t.dataset.journalHandField) { ui.invalid = ''; t.removeAttribute('aria-invalid'); }
  }
  function onKey(event) {
    const t = event.target;
    if (!t.matches?.('[data-journal-hand-field]') || event.isComposing) return;
    if (event.key === 'Enter' && (t.type === 'text' || t.localName === 'textarea')) { event.preventDefault(); void saveEdit(); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelEdit(); }
  }
  function onClick(event) {
    const b = event.target.closest?.('button');
    if (!b || b.disabled || !box.contains(b)) return;
    const own = v => String(v ?? '').startsWith(`${part}:`) ? String(v).slice(part.length + 1) : null;
    if (b.dataset.journalHandAdd === part) { set({...fresh(start), editing:'new', draft:part === 'calendar' ? {mode:'day', day:'', until:'', time:'', title:'', place:''} : {text:''}, focus:`[data-journal-hand-field="${part === 'calendar' ? 'day' : 'text'}"]`}); redraw(); return; }
    // [하루 | 기간]: 기간으로 바꾸면 끝나는 날을 시작일로 채워 둔다(record-day-edit.js withMode와 같음). 쓰던 글은 그대로.
    if (b.dataset.rowDayMode && ui.editing && part === 'calendar') { const mode = b.dataset.rowDayMode; ui.draft = {...ui.draft, mode, until:mode === 'range' && !ui.draft.until ? ui.draft.day || '' : ui.draft.until}; if (['day', 'until'].includes(ui.invalid)) ui.invalid = ''; ui.focus = `[data-row-day-mode="${mode}"]`; redraw(); return; }
    if (b.dataset.journalHandCancel === part) { cancelEdit(); return; }
    if (b.dataset.journalHandSave === part) { void saveEdit(); return; }
    const fix = own(b.dataset.journalHandFix), del = own(b.dataset.journalHandDelete);
    if (fix) {
      const r = rows.find(x => x.id === fix); if (!r || busy) return;
      set({...fresh(start), editing:r.id, draft:part === 'calendar' ? {mode:r.until ? 'range' : 'day', day:r.day, until:r.until ?? '', time:r.time, title:r.title, place:r.place} : {text:r.text}, focus:`[data-journal-hand-field="${part === 'calendar' ? 'title' : 'text'}"]`});
      redraw(); return;
    }
    if (del) { if (busy) return; void save(h => withoutHandRow(h, part, del), 'cut', '줄을 삭제했어요.', `[data-journal-hand-add="${part}"]`); }
  }
  function cancelEdit() { const id = ui.editing; set(fresh(start)); ui.focus = id && id !== 'new' ? `[data-journal-hand-more="${part}:${id}"] > summary` : `[data-journal-hand-add="${part}"]`; redraw(); }
  async function saveEdit() {
    if (!ui.editing || ui.saving) return;
    for (const input of box.querySelectorAll('[data-journal-hand-field]')) ui.draft[input.dataset.journalHandField] = input.value;
    const id = ui.editing === 'new' ? '' : ui.editing, d = {...ui.draft};
    const bad = (field, text) => { ui.status = text; ui.error = true; ui.invalid = field; ui.focus = `[data-journal-hand-field="${field}"]`; redraw(); };
    let row;
    if (part === 'calendar') {
      const time = cleanTime(d.time);
      if (time === null) return bad('time', TEXT.badTime);
      const range = d.mode === 'range';
      if (range ? !d.day || d.day > (days.at(-1) ?? '') : !days.includes(d.day)) return bad('day', TEXT.noDay);
      if (range && !(d.until >= d.day)) return bad('until', TEXT.badEnd);
      if (range && d.until < (days[0] ?? '')) return bad('until', TEXT.noDay);
      if (!String(d.title ?? '').trim()) return bad('title', TEXT.noTitle);
      // 시간을 비우면 '종일'(한글 파일 칸 규칙과 같게 — 화면과 파일이 같은 글).
      row = {id, day:d.day, ...(range && d.until > d.day ? {until:d.until} : {}), time:time || '종일', title:d.title, place:d.place};
    } else {
      if (!String(d.text ?? '').trim()) return bad('text', TEXT.noTitle);
      row = {id, text:d.text};
    }
    const focus = id ? `[data-journal-hand-more="${part}:${id}"] > summary` : `[data-journal-hand-add="${part}"]`;
    await save(h => withHandRow(h, part, row), id ? 'fix' : 'add', id ? '수정했어요.' : `${part === 'calendar' ? `${rangeDay(d.day, row.until)} ` : ''}줄을 더했어요.`, focus);
  }
  // change(hand) → {hand, row, before?} | null(넘침·빈 줄). 동작 기록(picks)을 같은 쓰기에 싣는다.
  async function save(change, act, done, focus) {
    if (ui.saving) return;
    let full = false;
    const keep = {...ui};
    ui.saving = true; ui.status = '저장하는 중…'; ui.error = false; redraw();
    try {
      const r = await changeWeekDocs({start, known:hand.row, change:draft => {
        const next = change(draftHand(draft));
        if (!next) { full = true; return draft; }
        return withLinePick(withHand(draft, next.hand), {cell:part, act, text:handText(part, next.row), before:next.before ? handText(part, next.before) : ''});
      }}, rt);
      if (r.missing) { set({...fresh(start), status:TEXT.missing, error:true}); redraw(); return; }
      if (full) { set({...keep, saving:false, status:act === 'cut' ? '' : TEXT.full(part), error:act !== 'cut'}); redraw(); return; }
      set({...fresh(start), status:'', focus});
      notify(done, {ms:5000});
      onSaved(r.row);
    } catch {
      set({...keep, saving:false, status:TEXT.saveFailed, error:true}); redraw();
    }
  }
}
