// WEEKLY-주요일정칸 B(요청함 10/30 13:17, 사용자 결정 "ㅇㅋ"): [주간 정리] 1. 요청사항 › 2) 주요 일정(본부 주요 일정) 수기 표.
// 1) 요청사항 표와 같은 모양·부품: '일 | 시간 / 내용 / 장소 | [고치기]' + [+ 줄 추가], 날짜는 공용 날짜 칸(date-field.js가 붙음), ⠿로 끌어 순서(폰은 길게
// 눌러 끌기, 키보드는 ⠿에서 위·아래 — reorder-drag.js), 고치기 줄의 [빼기]. 작은 [달력에서 골라 넣기]: 한글 파일 상자 5. 주요 일정과 같은 달력·기억 읽기
// (journal-weekly.js weeklySummary의 calendar)에서 체크한 일정만 넣는다. 넣은 줄은 그 일정의 칸별 고침(draft.titles)을 보고 고치므로, 상자 5번에서
// 고친 값과 늘 같다(한 곳만 고치면 두 곳 같음). 저장은 그 주 주간보고 행(app_weekly_exec_requests.draft — hq·titles 칸, weekly-draft-store.js
// changeWeekDocs: 다시 읽고 그 칸만 바꿔 조건부 쓰기). 한글 파일 1. 2) 주요 일정 칸에도 같은 줄('- 11.6.(금) 13:00 / 내용 / 장소')이 들어간다.
// 이 자리(data-journal-weekly-hq-slot)는 이 모듈 하나가 그린다. 브라우저 저장소에 아무것도 두지 않는다.
// S46-27: 같은 표를 한글 파일 상자 1. 요청사항 안에도 그린다(place 'weekly' | 'box'). 고치기 상태·끌기는 자리마다 따로, 자료는 같은 그 주 행 하나.
import {autoLink} from './video-embed.mjs'; // 이슈 4956 ④: 표 속 주소도 누르면 열린다(칸·줄 누름은 링크를 비켜 간다)
import {dayFormHtml} from './record-day-edit.js';
import {changeWeekDocs, withHq, withTitleEdit, draftHq, withLinePick} from './weekly-draft-store.js';
import {withHqRow, withoutHqRow, movedHqRow, withPicked, eventFields, editFrom, titleFields, cleanTime, hqLine, HQ_MAX, TITLE_MAX, PLACE_MAX, WHO_MAX} from './weekly-schedule-rows.mjs';
import {timeCell, TIME_HINT} from './time-input.js';
import {scheduleItems, isWeekendLabel} from './weekly-hwpx/schedule.mjs';
import {formDay, splitWhat, newId} from './weekly-exec-requests.js';
import {CELL, cellField, holdCell, serial, pendingEdits, offerCellUndo} from './weekly-cell-edit.js'; // WEEKLY-표칸직접고치기: 칸을 눌러 그 자리에서 고침(공용 칸 부품)
import {mountReorder} from './reorder-drag.js';
import {emptyEl, waitHtml} from './wait-state.js';
import {rowMore, partAdd} from './row-more.js'; // WEEKLY-화면디자인정리: 줄 끝 ⋯ · 제목 줄 오른쪽 [+ 추가]
import {majorRule} from './weekly-major-schedule.mjs'; // WEEKLY-주요일정기준: 넣을 일정의 기준(한 곳)
import {wordsOf} from './journal-meeting-kinds.js'; // WEEKLY-내부회의사람별: 내 '빼기' 단어
import {sortPicks, droppedOf, keptOf, hadTexts, HAVE_ACT} from './weekly-picks.mjs';
import {lineIn} from './weekly-cell-names.mjs';
import {learnFor} from './weekly-picks.js';
import {colGripHtml} from './weekly-cols.js'; // WEEKLY-조직이름한줄 덧붙임: 칸 폭 끌기 손잡이
import {lineField, fitAll} from './auto-grow.js'; // UI-줄입력늘어나기
import {fitWidthField} from './fit-width.js'; // WEEKLY-일정수정한줄: 글만큼 옆으로 늘어나는 칸

// ⑤-3b: 절 이름은 '내 양식' 제목(model.titles.hq, weekly-screen-titles.mjs) — 코드에 박지 않는다.
const named = (title, rest) => `${title ? `${title} ` : ''}${rest}`;
const TEXT = Object.freeze({
  missing:title => named(title, '저장 칸이 아직 준비되지 않았어요(서버 적용 전).'),
  failed:title => named(title, '줄을 불러오지 못했어요.'),
  saveFailed:'저장하지 못했어요. 잠시 뒤 다시 해 주세요.',
  noTitle:'내용을 적어 주세요.',
  badTime:TIME_HINT,
  full:`줄은 ${HQ_MAX}개까지예요.`,
  noEvents:'이 2주 달력 일정이 없어요.',
});
// place → {ui, drag, run, pending(저장을 기다리는 칸 글), at(지금 그린 주), redraw(가장 최근 재료로 다시 그리기), weeks(주 → 마지막으로 안 그 주 줄 {row, rows, titles})}
const places = new Map();
const makeId = () => newId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
// 저장을 기다리는 2) 표 칸이 있으면 그 저장이 끝날 때(화면 재료까지 새 판) 끝나는 약속, 없으면 null.
// 5. 주요 일정 [수정]은 같은 일정 값을 채워 여니, 저장이 끝나기 전에 열면 옛 값이 채워져 그 상자를 저장할 때 방금 쓴 글을 덮는다(journal.js 가 기다렸다 연다).
export const hqSettled = (place = 'weekly') => { const own = places.get(place); return own?.pending.any() ? own.run(() => {}) : null; };
// 동작 기록에 남길 줄 글(한글 파일 줄과 같은 모양, 앞 '- ' 뺌).
const lineOf = f => hqLine({day:f.day ?? '', time:f.time ?? '', title:f.title ?? '', place:f.place ?? ''}).replace(/^-\s*/, '');
function fresh(start) { return {start, editing:null, draft:{}, picking:false, picked:new Set(), saving:false, status:'', error:false, undo:null}; }
// WEEKLY-주요일정기준 ①: 2주 달력 일정 가운데 기준(weekly-major-schedule.mjs)에 맞고 아직 표에 없는 것 → 제안(사용자가 [넣기]를 눌러야 들어감).
// 제안 열쇠·학습은 [달력에서] 고르기와 같은 동작 기록(kind 'calendar', 칸 'requests:hq') — 뺀 제안은 다시 보이지 않고(목록 없음), 받은/뺀 셈이 다음 제안 순서·거르기에 쓰인다.
// S52-24: 손으로 적은 줄·[이미 있음]으로 치운 일정과 부호·띄어쓰기만 다른 일정도 이미 있는 것으로 본다(weekly-cell-names.mjs lineIn).
// skipWords: 내가 정한 '이 말이 들어간 회의는 빼기' 단어(내 프로필 목록의 '*단어*', journal-meeting-kinds.js wordsOf). 기본 없음.
export function hqSuggestions(events, rows, titles, picks, learn, skipWords = []) {
  const have = new Set((rows ?? []).map(r => r.event).filter(Boolean));
  const lines = [...(rows ?? []).map(r => lineOf(r)), ...(hadTexts(picks).get('requests:hq') ?? [])];
  const list = (events ?? []).filter(item => !have.has(item.key)).map(item => ({item, f:eventFields(item, titles?.get?.(item.key))})).filter(x => majorRule(x.f.title, skipWords) && !lineIn(lines, lineOf(x.f)));
  const opts = {dropped:droppedOf(picks), kept:keptOf(picks), ...(learn ? {learn} : {})};
  return sortPicks(list, x => ({kind:'calendar', from:'calendar', cell:'requests:hq', org:'', text:lineOf(x.f)}), opts).shown;
}

// slot: 자리, model: weeklySummary 결과(hq·calendar), start: 그 주 월요일, onSaved(row): 서버에 쓴 뒤(journal.js가 재료를 바꾸고 다시 그림).
export function paintHqSchedule(slot, {model, start, rt = window.KPTURuntime, onSaved = () => {}, redraw = () => {}, notify = () => {}, place = 'weekly'}) {
  if (!slot) return;
  if (!places.has(place)) places.set(place, {ui:fresh(''), drag:null, run:serial(), pending:pendingEdits(), at:'', redraw, weeks:new Map()});
  const own = places.get(place), run = own.run;
  let ui = own.ui;
  if (ui.start !== start) ui = own.ui = fresh(start);
  own.at = start; own.redraw = redraw;
  own.drag?.destroy(); own.drag = null;
  // 저장이 끝날 때쯤에는 다른 주를 보고 있거나 새 재료로 다시 그렸을 수 있다: 상태는 지금 것으로(sync), 그리기는 그 주를 보고 있을 때만 최근 재료로(repaint).
  const setUi = next => { ui = next; if (own.at === start) own.ui = next; };
  const sync = () => { if (own.ui.start === start) ui = own.ui; };
  const repaint = () => { if (own.at === start) own.redraw(); };
  const doc = slot.ownerDocument;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (text, data, cls = 'mini') => { const b = el('button', cls, text); b.type = 'button'; b.dataset[data] = ''; return b; };
  const hq = model?.hq, title = model?.titles?.hq ?? '';
  if (!hq || hq.loading) { slot.innerHTML = waitHtml({rows:1}); return; }
  if (hq.missing) { const p = el('p', 'journal-muted', TEXT.missing(title)); p.dataset.journalHqMissing = ''; slot.replaceChildren(p); return; }
  if (hq.failed || !hq.editable) { const p = el('p', 'wait-fail journal-failed', TEXT.failed(title)); slot.replaceChildren(p); return; }
  const rows = hq.rows, busy = ui.saving;
  own.weeks.set(start, {row:hq.row, rows, titles:hq.titles});
  const events = scheduleItems(model.calendar?.allRows ? {...model.calendar, rows:model.calendar.allRows} : model.calendar);
  const eventOf = key => hq.events.get(key);

  const table = el('table', 'journal-weekly-table journal-exec-table journal-hq-table'); table.dataset.journalHqTable = ''; table.dataset.wkCols = 'hq';
  // WEEKLY-손잡이왼쪽(요청함 11/08 00:18): ⠿는 줄 맨 왼쪽 칸(첫 칸 '일' 앞), ⋯는 줄 맨 오른쪽 칸 — 2. 1) 요약 줄과 같은 자리.
  table.innerHTML = `<thead><tr><th scope="col" class="journal-grip-head" aria-label="순서"></th><th scope="col">일${colGripHtml('hq', 2)}</th><th scope="col">시간 / 내용 / 장소</th><th scope="col" class="journal-exec-tools-head" aria-label="수정"></th></tr></thead>`;
  const body = el('tbody'); body.dataset.reorderList = 'hq';
  for (const row of rows) body.append(dataRow(row));
  if (ui.editing === 'new') body.append(dataRow(null));
  table.append(body);
  const parts = [table];
  if (!rows.length && ui.editing !== 'new') parts.push(emptyEl('없음', {attrs:'data-journal-hq-empty'}));
  if (!ui.editing && !ui.picking) {
    // 묶음 제목 줄 오른쪽: 작은 [+ 추가] · [달력에서].
    const add = btn('+ 추가', 'journalHqAdd', 'journal-part-add-button'); add.setAttribute('aria-label', named(title, '줄 추가')); add.disabled = busy || rows.length >= HQ_MAX;
    const pick = btn('달력에서', 'journalHqPick', 'journal-part-add-button'); pick.setAttribute('aria-label', '달력에서 선택해 넣기'); pick.disabled = busy || rows.length >= HQ_MAX || !events.length;
    parts.unshift(partAdd(doc, [pick, add]));
  }
  if (ui.picking) parts.push(picker());
  // 기준에 맞는 달력 일정 제안(흐린 줄, 줄 끝 ⋯ 하나 — [넣기]·[이미 있음]·[빼기]). 고치는 중·고르는 중에는 그리지 않는다.
  const picks = hq.row?.draft?.picks ?? null;
  const suggested = !ui.editing && !ui.picking ? hqSuggestions(events, rows, hq.titles, picks, learnFor(start, picks, {rt, redraw:repaint}).learn, wordsOf(model?.remembered?.kinds)) : [];
  if (suggested.length) {
    const sg = el('ul', 'weekly-flow-lines weekly-flow-suggest journal-hq-suggest'); sg.dataset.journalHqSuggest = '';
    for (const x of suggested) {
      const {item, f} = x.raw, text = x.text;
      const li = el('li'); li.dataset.journalHqSuggestItem = item.key;
      li.append(el('span', 'weekly-flow-tag', '캘린더'), el('span', 'weekly-flow-text', f.day ? text : `${item.label} ${text}`)); // 줄 글에 날짜가 들어 있다(hqLine)
      // S52-25 공용 '제안 줄': 줄 끝 ⋯ 하나 → [넣기][이미 있음][빼기](달력 일정 제안은 [고쳐서 넣기]가 없다 — 넣은 뒤 표 줄 ⋯ [고치기]).
      li.append(rowMore(doc, {label:`제안: ${text}`, data:{journalHqSuggestMore:item.key}, items:[
        {text:'넣기', data:{journalHqSuggestTake:item.key}, disabled:busy || rows.length >= HQ_MAX, aria:`${title ? `${title}에 ` : ''}넣기: ${text}`},
        {text:'이미 있음', data:{journalHqSuggestHave:item.key}, disabled:busy, aria:`이미 있음(이미 적은 일정): ${text}`},
        {text:'빼기', data:{journalHqSuggestDrop:item.key}, disabled:busy, danger:true, aria:`제안 빼기: ${text}`}]}));
      sg.append(li);
    }
    parts.push(sg);
  }
  const say = el('p', 'journal-line-status', ui.status || ''); say.dataset.journalHqStatus = ''; say.setAttribute('role', 'status'); say.setAttribute('aria-live', 'polite');
  if (ui.error) say.classList.add('journal-failed');
  // 뺀 직후에만 작은 [되돌리기](뺀 제안 목록은 두지 않음 — 요청함 11/01 01:16·23:43).
  if (ui.undo && !busy) { const back = el('button', 'mini', '되돌리기'); back.type = 'button'; back.dataset.journalHqSuggestUndo = ''; say.append(' ', back); }
  parts.push(say);
  const restoreCell = holdCell(slot); // 쓰던 칸(초점·글·커서)은 다시 그려도 그대로
  slot.replaceChildren(...parts); autoLink(slot);
  fitAll(slot); // UI-줄입력늘어나기
  restoreCell();
  slot.onclick = onClick; slot.oninput = onInput;
  if (!ui.editing && !busy) own.drag = mountReorder(slot, {listSelector:'[data-reorder-list="hq"]', itemSelector:'tr[data-reorder-id]',
    onDrop:({id, index}) => save(list => movedHqRow(list, id, index), '순서를 바꿨어요.'),
    onStep:(id, dir) => { const at = rows.findIndex(r => r.id === id); if (at >= 0) save(list => movedHqRow(list, id, Math.max(0, at + dir)), '순서를 바꿨어요.', `tr[data-reorder-id="${id}"] [data-reorder-handle]`); }});
  if (ui.focus) { slot.querySelector(ui.focus)?.focus(); ui.focus = ''; }
  else if (ui.editing === 'new' && !busy && (!doc.activeElement || doc.activeElement === doc.body)) slot.querySelector('[data-journal-hq-draft] [data-journal-hq-field="what"]')?.focus({preventScroll:true});
  return;

  // WEEKLY-표칸직접고치기: 줄 = 날짜 칸(달력) · 시간 / 내용 / 장소 한 칸(글) — 눌러서 그 자리에서 고친다(칸을 떠나거나 Enter 저장, Esc 취소). 새 줄(row null)은 내용을 쓰면 저장된다.
  function dataRow(row) {
    // key = 줄 id(새 줄도 열 때 받은 id) — 새 줄이 저장돼 표의 줄이 되어도 같은 칸으로 이어져 쓰던 글·초점이 남는다.
    const id = row?.id ?? 'new', key = row?.id ?? ui.draft.id, cur = own.pending.over(key, row ?? ui.draft);
    const tr = el('tr'); tr.dataset.journalHqRow = id; if (row) tr.dataset.reorderId = row.id; else tr.dataset.journalHqDraft = '';
    const dayText = cur.day ? formDay(cur.day) : '';
    const th = el('th', `journal-weekly-area${isWeekendLabel(dayText) ? ' journal-weekend-day' : ''}`); th.scope = 'row';
    const day = el('input', 'wce-date'); day.type = 'date'; day.value = cur.day || ''; day.dataset.wceKey = `hq-${key}-day`; day.id = `wce-hq-${key}-day`; day.setAttribute('aria-label', '날짜');
    day.dataset.journalHqField = 'day';
    day.addEventListener('change', () => { void commit(row, {day:day.value}); });
    th.append(day);
    const what = el('td', 'journal-weekly-what');
    const text = [cur.time, cur.title, cur.place].filter(Boolean).join(' / ');
    what.append(cellField(doc, {value:text, key:`hq-${key}-what`, label:'시간 / 내용 / 장소', placeholder:'시간 / 내용 / 장소', max:TITLE_MAX + PLACE_MAX + 12, cls:'wce-what',
      onCommit:value => { const f = splitWhat(value); void commit(row, {time:f.time, title:f.what, place:f.place}); }}));
    what.firstChild.dataset.journalHqField = 'what';
    if (row?.linked) { const tag = el('span', 'journal-exec-carried', '달력'); tag.title = `달력에서 넣은 줄 — 한글 파일 상자 ${model?.titles?.calendar ?? ''}과 같은 값`; tag.dataset.journalHqLinked = ''; what.append(tag); }
    if (!row) {
      const cell = el('td', 'journal-grip-cell'), tools = el('td', 'journal-exec-tools');
      const cancel = btn('취소', 'journalHqDraftCancel', 'row-act'); tools.append(cancel);
      tr.append(cell, th, what, tools); return tr;
    }
    const gripCell = el('td', 'journal-grip-cell'), tools = el('td', 'journal-exec-tools');
    const grip = el('button', 'mini journal-hwpx-grip', '⠿'); grip.type = 'button'; grip.dataset.reorderHandle = ''; grip.setAttribute('aria-label', `${row.title} 순서 옮기기(위·아래 화살표)`);
    gripCell.append(grip);
    if (busy || ui.editing || ui.picking) grip.disabled = true;
    // 줄 끝 ⋯ = [빼기]만(고치기는 칸을 눌러서).
    else tools.append(rowMore(doc, {label:`${row.title} 빼기`, data:{journalHqMore:row.id}, items:[
      {text:'빼기', data:{journalHqDelete:row.id}, aria:`줄 빼기: ${row.title}`, danger:true}]}));
    tr.append(gripCell, th, what, tools);
    return tr;
  }
  function picker() {
    const box = el('div', 'journal-hq-picker'); box.dataset.journalHqPicker = '';
    if (!events.length) box.append(el('p', 'journal-muted', TEXT.noEvents));
    const have = new Set(rows.map(r => r.event).filter(Boolean));
    const list = el('ul', 'journal-calref-list');
    for (const item of events) {
      const f = eventFields(item, hq.titles.get(item.key));
      const li = el('li'); li.dataset.journalHqPickRow = item.key;
      const lab = el('label', 'journal-calref-item'); const cb = el('input'); cb.type = 'checkbox'; cb.dataset.journalHqPickCheck = item.key;
      cb.checked = have.has(item.key) || ui.picked.has(item.key); cb.disabled = have.has(item.key) || busy;
      lab.append(cb, el('span', 'journal-weekly-day', `${f.day ? formDay(f.day) : item.label} ${f.time}`), doc.createTextNode(`${f.title}${f.place ? ` / ${f.place}` : ''}${have.has(item.key) ? ' (넣음)' : ''}`));
      li.append(lab); list.append(li);
    }
    box.append(list);
    const actions = el('div', 'journal-edit-actions save-row');
    const cancel = btn('취소', 'journalHqPickCancel', 'row-act'), ok = btn('넣기', 'journalHqPickSave', 'mini primary');
    ok.disabled = busy || !ui.picked.size;
    actions.append(cancel, ok); box.append(actions);
    return box;
  }
  function onInput(event) {
    const t = event.target;
    if (t.matches?.('[data-journal-hq-pick-check]')) { if (t.checked) ui.picked.add(t.dataset.journalHqPickCheck); else ui.picked.delete(t.dataset.journalHqPickCheck); const ok = slot.querySelector('[data-journal-hq-pick-save]'); if (ok) ok.disabled = !ui.picked.size; }
  }
  function onClick(event) {
    const b = event.target.closest?.('button');
    if (!b || !slot.contains(b) || b.disabled) return;
    if (b.matches('[data-journal-hq-add]')) { setUi({...fresh(start), editing:'new', draft:{id:makeId(), day:'', time:'', title:'', place:''}, focus:'[data-journal-hq-draft] [data-journal-hq-field="what"]'}); redraw(); }
    else if (b.matches('[data-journal-hq-draft-cancel]')) { setUi(fresh(start)); ui.focus = '[data-journal-hq-add]'; redraw(); }
    else if (b.matches('[data-journal-hq-delete]')) { const id = b.dataset.journalHqDelete, row = rows.find(r => r.id === id); void save(list => withoutHqRow(list, id), '줄을 뺐어요.', '[data-journal-hq-add]', null, row ? [{act:'cut', text:lineOf(row)}] : []); }
    else if (b.matches('[data-journal-hq-suggest-take]')) {
      const item = events.find(i => i.key === b.dataset.journalHqSuggestTake); if (!item) return;
      void save(list => withPicked(list, [item], {titles:hq.titles}), '넣었어요.', '', null, [{kind:'calendar', from:'calendar', act:'take', text:lineOf(eventFields(item, hq.titles.get(item.key)))}]);
    }
    else if (b.matches('[data-journal-hq-suggest-drop]')) {
      const item = events.find(i => i.key === b.dataset.journalHqSuggestDrop); if (!item) return;
      const text = lineOf(eventFields(item, hq.titles.get(item.key)));
      void save(list => list, '제안을 뺐어요.', '', null, [{kind:'calendar', from:'calendar', act:'drop', text}], {undo:text});
    }
    else if (b.matches('[data-journal-hq-suggest-have]')) {
      const item = events.find(i => i.key === b.dataset.journalHqSuggestHave); if (!item) return;
      const text = lineOf(eventFields(item, hq.titles.get(item.key)));
      void save(list => list, '이미 있는 일정으로 치웠어요.', '', null, [{kind:'calendar', from:'calendar', act:HAVE_ACT, text}], {undo:text});
    }
    else if (b.matches('[data-journal-hq-suggest-undo]')) { const text = ui.undo?.text; if (text) void save(list => list, '되돌렸어요.', '', null, [{kind:'calendar', from:'calendar', act:'none', text}]); }
    else if (b.matches('[data-journal-hq-pick]')) { setUi({...fresh(start), picking:true}); redraw(); }
    else if (b.matches('[data-journal-hq-pick-cancel]')) { setUi(fresh(start)); redraw(); }
    else if (b.matches('[data-journal-hq-pick-save]')) {
      const picked = events.filter(i => ui.picked.has(i.key));
      // 달력 일정 고르기 = 제안 [넣기](kind 'calendar' take) — 동작 기록에 일정마다 한 줄.
      void save(list => withPicked(list, picked, {titles:hq.titles}), `${picked.length}줄을 넣었어요.`, '', null, picked.map(i => ({kind:'calendar', from:'calendar', act:'take', text:lineOf(eventFields(i, hq.titles.get(i.key)))})));
    }
  }
  // 칸 하나가 바뀌었다: 그 줄(새 줄이면 초안)에 patch(바뀐 칸만)를 얹어 저장한다. 새 줄은 내용이 생기면 저장, 그 전에는 초안에만 둔다.
  // 차례가 왔을 때의 줄을 다시 본다 — 앞 저장이 그 줄의 다른 칸을 바꿨거나 이 새 줄을 이미 저장했을 수 있다(누를 때의 줄로 쓰면 그 글을 덮는다).
  function commit(row, patch) {
    const draft = row ? null : ui.draft, id = (row ?? draft).id, settle = own.pending.add(id, patch);
    const stop = text => { settle(); ui.status = text || (own.pending.missed() ? CELL.missed : ''); ui.error = !!ui.status; repaint(); };
    return run(async () => {
      sync();
      const week = own.weeks.get(start), saved = week.rows.find(r => r.id === id) ?? row, cur = saved ?? draft;
      const fields = {day:cur.day ?? '', time:cur.time ?? '', title:cur.title ?? '', place:cur.place ?? '', ...patch};
      const time = cleanTime(fields.time);
      if (time === null && String(fields.time ?? '').trim() !== String(cur.time ?? '').trim()) return stop(TEXT.badTime);
      fields.time = time ?? cur.time ?? '';
      if (!saved) {
        Object.assign(draft, fields);
        if (!String(fields.title ?? '').trim()) return stop(patch.title !== undefined ? TEXT.noTitle : '');
        const next = {...fields, id, title:String(fields.title).trim()};
        await save(list => withHqRow(list, next), '저장했어요.', '', null, [{act:'add', text:lineOf(next)}], {settle});
        return;
      }
      const item = saved.event ? eventOf(saved.event) : null;
      if (!String(fields.title ?? '').trim() && !item) return stop(TEXT.noTitle);
      if (item) {
        // 달력에서 넣은 줄: 그 일정의 칸별 고침을 고친다(한글 파일 상자 5번과 같은 항목). 참석은 상자에서만 고치므로 그대로 둔다.
        const old = week.titles.get(saved.event), cur2 = eventFields(item, old, '');
        let edit = editFrom(item, {...cur2, ...fields, time:fields.time || cur2.time}, '');
        if (old?.who !== undefined) edit = {...(edit ?? {title:cur2.title, place:cur2.place}), who:old.who};
        const snap = eventFields(item, edit ?? undefined, '');
        await save(list => withHqRow(list, {...saved, day:snap.day, time:snap.time, title:snap.title, place:snap.place}), '저장했어요.', '', draft => withTitleEdit(draft, saved.event, edit), [{act:'fix', text:lineOf(snap), before:lineOf(saved)}], {settle});
        return;
      }
      const next = {...fields, title:String(fields.title).trim()}, keys = Object.keys(patch);
      // only: 이번에 바뀐 칸만 서버의 지금 줄에 얹는다(그 줄의 다른 칸·다른 기기가 고친 칸은 그대로).
      const only = from => list => withHqRow(list, {...(list.find(r => r.id === id) ?? saved), ...Object.fromEntries(keys.map(k => [k, from[k]]))});
      await save(only(next), '저장했어요.', '', null, [{act:'fix', text:lineOf(next), before:lineOf(saved)}], {settle});
      offerCellUndo('주요 일정 수정', () => save(only(saved), '되돌렸어요.', '', null, [{act:'fix', text:lineOf(saved), before:lineOf(next)}]));
    });
  }
  // change(list) → 새 줄 목록(null이면 넘침). extra(draft) → 같은 쓰기에 실을 다른 칸 바꿈(일정 칸별 고침).
  // picks: 같은 쓰기에 실을 동작 기록 [{act, text, before?, kind?, from?}](칸 'requests:hq', weekly-draft-store.js withLinePick). 순서 바꾸기는 남기지 않는다.
  async function save(change, done, focus = '', extra = null, picks = [], {undo = '', settle = () => {}} = {}) {
    let full = false;
    sync(); ui.saving = true; ui.status = '저장하는 중…'; ui.error = false; repaint();
    try {
      const r = await changeWeekDocs({start, known:own.weeks.get(start)?.row ?? hq.row, change:draft => { const next = change(draftHq(draft)); if (!next) { full = true; return draft; } full = false; let out = withHq(draft, next); if (extra) out = extra(out); for (const p of picks) out = withLinePick(out, {cell:'requests:hq', ...p}); return out; }}, rt);
      settle(); sync();
      if (r.missing) { setUi({...fresh(start), status:TEXT.missing(title), error:true}); repaint(); return; }
      const saved = draftHq(r.row.draft);
      own.weeks.set(start, {row:r.row, rows:saved, titles:new Map((r.row.draft?.titles ?? []).map(t => [t.event, titleFields(t)]))});
      const missed = own.at === start && own.pending.missed(); // 줄 선 앞 칸이 저장되지 않았으면 이 칸이 저장돼도 그 안내를 남긴다
      // 쓰다 둔 새 줄(이번에 저장된 줄이 아님)은 다른 줄 저장이 끝나도 닫지 않는다.
      const open = ui.editing === 'new' && !saved.some(x => x.id === ui.draft.id) ? {editing:'new', draft:ui.draft} : {};
      setUi({...fresh(start), ...open, status:full ? TEXT.full : missed ? CELL.missed : done, error:full || missed, undo:undo ? {text:undo} : null});
      ui.focus = focus;
      onSaved(r.row);
    } catch {
      const here = own.at === start; settle(here); sync(); ui.saving = false; ui.status = TEXT.saveFailed; ui.error = true; repaint();
      if (!here) notify(TEXT.saveFailed, {error:true}); // 다른 주로 넘어갔으면 이 표의 안내 줄이 안 보인다
    }
  }
}

// 날짜·시간·내용·장소 한 줄 고치기 칸(2) 주요 일정 줄과 5. 주요 일정 손으로 더한 줄이 같은 부품 — weekly-hand-lines.js).
// values: {day, time, title, place}, field·cancel·save: dataset 이름(칸·[취소]·[저장]), tag: [취소]·[저장]의 dataset 값. 날짜 칸은 공용 날짜 칸(date-field.js 가 붙음),
// 시간 칸은 FORM-시간숫자(숫자 자판 + 작은 [종일], time-input.js). min·max: 고를 수 있는 날짜(주지 않으면 제한 없음).
// who: 참석 칸도(5. 주요 일정 줄 제자리 고치기 — WEEKLY-주요일정제자리고치기). note: 아래 단추 줄 왼쪽에 둘 흐린 한 줄(5. 주요 일정 '원래: …'·'기억').
// WEEKLY-일정정돈 B(사용자 11/29 06:52 시안 A, weekly-tidy.md ⑤ B) + WEEKLY-일정수정순서(11/29 18:09, ⑤ B3): 칸 이름 줄 없이 4줄 — 1줄 [날짜][시간 + 종일],
//   2줄 [내용](전체 폭), 3줄 [장소][참석](글만큼 늘어나는 칸, 넘치면 아래로), 4줄 흐린 note(말줄임) + 오른쪽 [취소](글자) [저장](28px). 빈 칸은 흐린 자리표시로 칸 이름, 칸 이름은 읽기 이름(aria-label)으로.
//   세 곳(2) 주요 일정·5. 주요 일정 손 줄·5. 주요 일정 줄 고치기)이 이 부품 하나라 모양도 한 곳(journal.css '.journal-row-edit').
export function dayRowForm(doc, {values = {}, busy = false, invalid = '', idBase, field, cancel, save, tag = '', min = '', max = '', who = false, note = null, range = null}) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const form = el('div', 'journal-exec-form journal-row-edit row-edit-box');
  // WEEKLY-일정수정순서(weekly-tidy.md ⑤ B3): 1줄 [날짜]·[시간]·종일 / 2줄 [내용](전체 폭) / 3줄 [장소]·[참석] / 4줄 '원래: …'·[취소][저장].
  //   마디 순서 = 보이는 순서 = Tab 순서(CSS order로 보이는 순서만 바꾸지 않음).
  const top = el('div', 'journal-row-edit-line journal-row-edit-when');
  const sub = el('div', 'journal-row-edit-line journal-row-edit-where');
  const fields = [['day', '날짜', 'date'], ['time', '시간', 'text', 5], ['title', '내용', 'text', TITLE_MAX], ['place', '장소', 'text', PLACE_MAX], ...(who ? [['who', '참석', 'text', WHO_MAX]] : [])];
  for (const [name, label, type, maxLen] of fields) {
    // range = '' | 'range'(요청 4729, 5. 주요 일정에 직접 쓴 줄): 날짜 자리에 조직 기록 줄과 같은 [하루|기간] + 달력(record-day-edit.js dayFormHtml). 기간이면 끝나는 날 칸(until)도.
    if (name === 'day' && range !== null) {
      const when = el('div', 'journal-row-edit-days');
      when.innerHTML = dayFormHtml({mode:range === 'range' ? 'range' : 'day', day:values.day || '', end_day:values.until || ''}, {prefix:'row-day', noneOn:false, bare:true, busy, invalid:invalid === 'until' ? 'end_day' : invalid});
      for (const input of when.querySelectorAll('input')) {
        const key = input.dataset.rowDayField === 'end_day' ? 'until' : 'day'; input.dataset[field] = key; input.id = `${idBase}-${key}`;
        if (key === 'day') { if (min) input.min = min; if (max) input.max = max; }
      }
      top.append(when); continue;
    }
    const wrap = el('label', `journal-exec-field journal-exec-${name === 'title' ? 'what' : name}`);
    // UI-줄입력늘어나기: 내용·장소·참석(긴 글)은 글만큼 아래로 늘어나는 공용 칸(auto-grow.js), 날짜·시간은 한 줄 그대로.
    // WEEKLY-일정수정한줄(weekly-tidy.md ⑤ B2): 1줄 칸(시간·장소·참석)은 처음엔 자리표시 폭만큼 작게, 글만큼 옆으로 늘어나는 공용 칸(fit-width.js) —
    //   한 줄에 다 안 들어가면 그 칸부터 아래 줄로(줄 배치 journal.css), 상자 폭을 넘으면 장소·참석은 글이 아래로 늘어난다(잘리지 않음).
    const grow = name === 'title' || name === 'who' || name === 'place';
    const input = grow ? lineField(doc, {value: values[name] ?? '', maxLength: maxLen}) : el('input'); if (!grow) { input.type = type; input.value = values[name] ?? ''; } input.dataset[field] = name; input.id = `${idBase}-${name}`;
    input.setAttribute('aria-label', label);
    if (type !== 'date') input.placeholder = label;
    if (maxLen) { input.maxLength = maxLen; input.autocomplete = 'off'; }
    if (type === 'date') { if (min) input.min = min; if (max) input.max = max; }
    if (invalid === name) input.setAttribute('aria-invalid', 'true');
    if (busy) input.disabled = true;
    if (name === 'time' || name === 'place' || name === 'who') fitWidthField(input);
    wrap.append(name === 'time' ? timeCell(input, {label:'시간', allDay:true, kind:'text'}) : input);
    if (name === 'title') form.append(top, wrap); else (name === 'day' || name === 'time' ? top : sub).append(wrap);
  }
  form.append(sub);
  const actions = el('div', 'journal-edit-actions save-row');
  if (note) { note.classList.add('save-row-start', 'journal-row-edit-note'); actions.append(note); }
  const mk = (text, data, cls) => { const b = el('button', cls, text); b.type = 'button'; b.dataset[data] = tag; if (busy) b.disabled = true; return b; };
  actions.append(mk('취소', cancel, 'row-act'), mk('저장', save, 'primary')); // [취소]는 글자 단추(공용 ③ row-act), [저장]은 창 아래 단추 가족(ui-standard.css UI-창아래버튼통일 — 28px·채움) // UI-저장자리: [취소] 왼쪽, [저장] 맨 오른쪽
  form.append(actions);
  return form;
}
