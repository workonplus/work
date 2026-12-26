// S46-27 주간보고 '1. 요청사항 › 3) 상집 논의 요청' 표(요청함 10/31 00:24, 시안 확정 10/31 21:15): 줄마다 '안건 한 줄 + 짧은 설명 + 관련 조직 고르기',
// 제목 줄 오른쪽 [+ 추가]·줄 끝 ⋯([고치기]·[빼기])·⠿로 끌어 순서(WEEKLY-화면디자인정리 11/01)(폰은 길게 눌러 끌기, 키보드는 ⠿에서 위·아래 — reorder-drag.js). 2) 주요 일정 표(weekly-hq-schedule.js)와
// 같은 모양·같은 부품·같은 저장(그 주 주간보고 행 draft.discuss, weekly-draft-store.js changeWeekDocs: 다시 읽고 그 칸만 바꿔 조건부 쓰기).
// 두 자리 — [주간 정리](place 'weekly')와 한글 파일 상자 1. 요청사항(place 'box') — 를 이 모듈 하나가 그린다. 고치기 상태는 자리마다, 자료는 하나.
// 관련 조직은 내 담당조직(my-organizations.js 규칙)에서 고른다. 브라우저 저장소에 아무것도 두지 않는다(조직 이름 목록은 이 화면 메모리에만).
// S67-29(요청함 11/20 13:00·13:02): 줄 입력 칸에 [한글 파일 올리기](끌어 놓기도). 원본은 자료실로(discuss-doc.js), 줄에는 연결만(file {id, name}).
// 올린 문서의 제목·첫 문단은 안건·설명이 비어 있을 때만 채운다(사람이 수정). 한글 파일을 만들면 그 문서 본문이 이 안건 아래에 그대로 들어간다.
import {changeWeekDocs, withDiscuss, draftDiscuss, withLinePick} from './weekly-draft-store.js';
import {withDiscussRow, withoutDiscussRow, movedDiscussRow, discussText, cleanDiscussRow, DISCUSS_MAX, DISCUSS_LIMITS} from './weekly-discuss.mjs';
import {newId} from './weekly-exec-requests.js';
import {pickMyOrganizations} from './my-organizations.js';
import {mountReorder} from './reorder-drag.js';
import {emptyEl, waitHtml} from './wait-state.js';
import {rowMore, partAdd} from './row-more.js'; // WEEKLY-화면디자인정리: 줄 끝 ⋯ · 제목 줄 오른쪽 [+ 추가]
import {colGripHtml} from './weekly-cols.js'; // WEEKLY-조직이름한줄 덧붙임: 칸 폭 끌기 손잡이
import {CELL, cellField, holdCell, serial, pendingEdits, offerCellUndo} from './weekly-cell-edit.js'; // WEEKLY-표칸직접고치기: 칸을 눌러 그 자리에서 고침
import {fitAll} from './auto-grow.js'; // UI-줄입력늘어나기: 글만큼 늘어나는 공용 칸
import {word} from './brand/brand.mjs';

// ⑤-3b: 절 이름은 '내 양식' 제목(model.titles.discuss, weekly-screen-titles.mjs) — 코드에 박지 않는다.
const named = (title, rest) => `${title ? `${title} ` : ''}${rest}`;
const TEXT = Object.freeze({
  missing:title => named(title, '저장 칸이 아직 준비되지 않았어요(서버 적용 전).'),
  failed:title => named(title, '줄을 불러오지 못했어요.'),
  saveFailed:'저장하지 못했어요. 잠시 뒤 다시 해 주세요.',
  noTitle:'안건을 적어 주세요.',
  full:`줄은 ${DISCUSS_MAX}개까지예요.`,
});
const encode = encodeURIComponent;
// place → {ui, drag, run, pending, at, redraw, weeks} — 뜻은 weekly-hq-schedule.js 와 같다(같은 저장 순서).
const places = new Map();
const makeId = () => newId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
function fresh(start) { return {start, editing:null, draft:{}, saving:false, fileBusy:false, status:'', error:false, invalid:'', focus:''}; }
const DOC_ACCEPT = '.hwp,.hwpx,application/x-hwp,application/haansofthwp,application/vnd.hancom.hwp,application/hwp+zip,application/vnd.hancom.hwpx';
const fileDrag = e => Array.from(e.dataTransfer?.types || []).includes('Files');

// 관련 조직 이름(내 담당조직, 가나다순). 작업공간마다 한 번 읽고 화면 메모리에만 둔다. 못 읽으면 빈 목록(고른 이름은 그대로 보임).
let orgCache = {workspace:'', names:null, flight:null};
function orgNames(rt, onReady) {
  const c = rt?.context?.read?.(), workspace = c?.workspace?.id, user = c?.user?.id;
  if (!workspace || !user) return [];
  if (orgCache.workspace !== workspace) orgCache = {workspace, names:null, flight:null};
  if (orgCache.names) return orgCache.names;
  if (!orgCache.flight) {
    const mine = orgCache;
    mine.flight = Promise.all([
      rt.api(`/rest/v1/app_suborganizations?workspace_id=eq.${encode(workspace)}&select=id,name,active&order=name.asc&limit=1000`),
      rt.api(`/rest/v1/app_suborganization_assignees?user_id=eq.${encode(user)}&select=organization_id`).catch(() => []),
    ]).then(([orgs, assignees]) => pickMyOrganizations(Array.isArray(orgs) ? orgs : [], Array.isArray(assignees) ? assignees : []).map(o => String(o.name ?? '').trim()).filter(Boolean))
      .catch(() => []).then(names => { if (orgCache === mine) { mine.names = [...new Set(names)].sort((a, b) => a.localeCompare(b, 'ko')); onReady(); } });
  }
  return [];
}

// slot: 자리, model: weeklySummary 결과(discuss), start: 그 주 월요일, onSaved(row): 서버에 쓴 뒤(journal.js가 재료를 바꾸고 두 자리를 다시 그림).
export function paintDiscuss(slot, {model, start, rt = window.KPTURuntime, onSaved = () => {}, redraw = () => {}, notify = () => {}, place = 'weekly'}) {
  if (!slot) return;
  if (!places.has(place)) places.set(place, {ui:fresh(''), drag:null, run:serial(), pending:pendingEdits(), at:'', redraw, weeks:new Map()});
  const own = places.get(place), run = own.run;
  let ui = own.ui;
  if (ui.start !== start) ui = own.ui = fresh(start);
  own.at = start; own.redraw = redraw;
  // 저장이 끝날 때쯤에는 다른 주를 보고 있거나 새 재료로 다시 그렸을 수 있다: 상태는 지금 것으로(sync), 그리기는 그 주를 보고 있을 때만 최근 재료로(repaint).
  const setUi = next => { ui = next; if (own.at === start) own.ui = next; };
  const sync = () => { if (own.ui.start === start) ui = own.ui; };
  const repaint = () => { if (own.at === start) own.redraw(); };
  own.drag?.destroy(); own.drag = null;
  const doc = slot.ownerDocument;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (text, data, cls = 'mini') => { const b = el('button', cls, text); b.type = 'button'; b.dataset[data] = ''; return b; };
  const d = model?.discuss, title = model?.titles?.discuss ?? '';
  if (!d || d.loading) { slot.innerHTML = waitHtml({rows:1}); return; }
  if (d.missing) { const p = el('p', 'journal-muted', TEXT.missing(title)); p.dataset.journalDiscussMissing = ''; slot.replaceChildren(p); return; }
  if (d.failed || !d.editable) { const p = el('p', 'wait-fail journal-failed', TEXT.failed(title)); slot.replaceChildren(p); return; }
  const rows = d.rows, busy = ui.saving;
  own.weeks.set(start, {row:d.row, rows});

  const table = el('table', 'journal-weekly-table journal-exec-table journal-discuss-table'); table.dataset.journalDiscussTable = ''; table.dataset.wkCols = 'discuss';
  // WEEKLY-손잡이왼쪽(요청함 11/08 00:18): ⠿는 줄 맨 왼쪽 칸, ⋯는 줄 맨 오른쪽 칸.
  table.innerHTML = word`<thead><tr><th scope="col" class="journal-grip-head" aria-label="순서"></th><th scope="col">안건${colGripHtml('discuss', 2)}</th><th scope="col">설명</th><th scope="col">관련 조직${colGripHtml('discuss', 4)}</th><th scope="col" class="journal-exec-tools-head" aria-label="수정"></th></tr></thead>`;
  const body = el('tbody'); body.dataset.reorderList = 'discuss';
  for (const row of rows) body.append(dataRow(row));
  if (ui.editing === 'new') body.append(dataRow(null));
  table.append(body);
  const parts = [table];
  if (!rows.length && ui.editing !== 'new') parts.push(emptyEl('없음', {attrs:'data-journal-discuss-empty'}));
  if (!ui.editing) {
    const add = btn('+ 추가', 'journalDiscussAdd', 'journal-part-add-button'); add.setAttribute('aria-label', named(title, '줄 추가')); add.disabled = busy || rows.length >= DISCUSS_MAX;
    parts.unshift(partAdd(doc, [add]));
  }
  const say = el('p', 'journal-line-status', ui.status || ''); say.dataset.journalDiscussStatus = ''; say.setAttribute('role', 'status'); say.setAttribute('aria-live', 'polite');
  if (ui.error) say.classList.add('journal-failed');
  parts.push(say);
  const restoreCell = holdCell(slot); // 쓰던 칸(초점·글·커서)은 다시 그려도 그대로
  const fileIn = el('input'); fileIn.type = 'file'; fileIn.accept = DOC_ACCEPT; fileIn.hidden = true; fileIn.dataset.journalDiscussFileInput = ''; fileIn.tabIndex = -1; if (rows.length || ui.editing === 'new') parts.push(fileIn); // 줄이 없으면 올릴 곳도 없다
  slot.replaceChildren(...parts);
  slot.onclick = onClick; slot.oninput = onInput; slot.onchange = onInput;
  // S67-29: 줄에 한글 파일을 끌어 놓으면 그 줄에 올린다(줄 위가 아니면 받지 않음).
  const rowAt = e => e.target.closest?.('tr[data-journal-discuss-row]') ?? null;
  slot.ondragover = e => { const r = rowAt(e); if (!r || !fileDrag(e) || busy || ui.fileBusy) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; r.classList.add('journal-discuss-dropping'); };
  slot.ondragleave = e => { if (!e.relatedTarget || !slot.contains(e.relatedTarget)) slot.querySelectorAll('.journal-discuss-dropping').forEach(n => n.classList.remove('journal-discuss-dropping')); };
  slot.ondrop = e => { const r = rowAt(e); if (!r || !fileDrag(e)) return; e.preventDefault(); r.classList.remove('journal-discuss-dropping'); if (busy || ui.fileBusy) return; void takeFiles([...(e.dataTransfer?.files || [])], r.dataset.journalDiscussRow); };
  if (!ui.editing && !busy) own.drag = mountReorder(slot, {listSelector:'[data-reorder-list="discuss"]', itemSelector:'tr[data-reorder-id]',
    onDrop:({id, index}) => save(list => movedDiscussRow(list, id, index), '순서를 바꿨어요.'),
    onStep:(id, dir) => { const at = rows.findIndex(r => r.id === id); if (at >= 0) save(list => movedDiscussRow(list, id, Math.max(0, at + dir)), '순서를 바꿨어요.', `tr[data-reorder-id="${id}"] [data-reorder-handle]`); }});
  fitAll(slot); // UI-줄입력늘어나기: 여러 줄 글상자를 글만큼(한 줄에서 시작, 화면 높이 절반 넘으면 칸 안 스크롤) — 공용 auto-grow.js
  restoreCell();
  if (ui.focus) { slot.querySelector(ui.focus)?.focus(); ui.focus = ''; }
  // 새 줄을 연 채 다른 이유로 다시 그려져(조직 목록 도착 등) 초점이 빠졌으면 새 줄 첫 칸으로 돌려준다.
  else if (ui.editing === 'new' && !busy && (!doc.activeElement || doc.activeElement === doc.body)) slot.querySelector('[data-journal-discuss-draft] [data-journal-discuss-field="title"]')?.focus({preventScroll:true});
  return;

  // WEEKLY-표칸직접고치기: 안건·설명 = 눌러서 고치는 글상자, 관련 조직 = 고르는 칸. 칸을 떠나거나 Enter(Shift+Enter 줄바꿈) 저장, Esc 취소. 새 줄(row null)은 안건을 쓰면 저장된다.
  function dataRow(row) {
    // key = 줄 id(새 줄도 열 때 받은 id) — 새 줄이 저장돼 표의 줄이 되어도 같은 칸으로 이어져 쓰던 글·초점이 남는다.
    const id = row?.id ?? 'new', key = row?.id ?? ui.draft.id, cur = own.pending.over(key, row ?? ui.draft);
    const tr = el('tr'); tr.dataset.journalDiscussRow = id; if (row) tr.dataset.reorderId = row.id; else tr.dataset.journalDiscussDraft = '';
    const field = (name, label, max, cls) => { const c = cellField(doc, {value:cur[name] ?? '', key:`discuss-${place}-${key}-${name}`, label, max, single:false, cls,
      onCommit:value => { void commit(row, {[name]:value}); }}); c.dataset.journalDiscussField = name; return c; };
    const th = el('th', 'journal-weekly-what journal-discuss-title'); th.scope = 'row'; th.append(field('title', '안건', DISCUSS_LIMITS.title, 'wce-title'));
    const noteCell = el('td', 'journal-discuss-note'); noteCell.append(field('note', '설명', DISCUSS_LIMITS.note, 'wce-note'));
    if (cur.file) { const f = el('span', 'journal-discuss-doc', `한글 파일: ${cur.file.name}`); f.dataset.journalDiscussDoc = id; noteCell.append(f); }
    const orgCell = el('td', 'journal-discuss-org');
    const select = el('select', 'wce-select'); select.dataset.journalDiscussField = 'org'; select.dataset.wceKey = `discuss-${place}-${key}-org`; select.id = `wce-discuss-${place}-${key}-org`; select.setAttribute('aria-label', word('관련 조직'));
    const names = orgNames(rt, repaint), now = String(cur.org ?? '');
    const none = el('option', null, ''); none.value = ''; select.append(none);
    for (const name of now && !names.includes(now) ? [now, ...names] : names) { const o = el('option', null, name); o.value = name; select.append(o); }
    select.value = now; select.addEventListener('change', () => { void commit(row, {org:select.value}); });
    orgCell.append(select);
    const gripCell = el('td', 'journal-grip-cell'), tools = el('td', 'journal-exec-tools');
    if (!row) {
      // 새 줄: 한글 파일은 ⋯ 에서(저장 전에도 붙일 수 있게), [취소]는 새 줄을 접는다.
      tools.append(btn('취소', 'journalDiscussDraftCancel', 'row-act'), rowMore(doc, {label:'새 줄 한글 파일', data:{journalDiscussMore:'new'}, items:[
        {text:'한글 파일 업로드', data:{journalDiscussFilePick:'new'}, aria:'새 줄에 한글 파일 업로드(.hwp·.hwpx, 줄에 끌어 놓아도 돼요)', disabled:ui.fileBusy}]}));
      tr.append(gripCell, th, noteCell, orgCell, tools); return tr;
    }
    const grip = el('button', 'mini journal-hwpx-grip', '⠿'); grip.type = 'button'; grip.dataset.reorderHandle = ''; grip.setAttribute('aria-label', `${row.title} 순서 옮기기(위·아래 화살표)`);
    gripCell.append(grip);
    if (busy || ui.editing) grip.disabled = true;
    // 줄 끝 ⋯ = [한글 파일 업로드]([연결 빼기])·[빼기](고치기는 칸을 눌러서).
    else tools.append(rowMore(doc, {label:`${row.title} 한글 파일·빼기`, data:{journalDiscussMore:row.id}, items:[
      row.file ? {text:'연결 해제', data:{journalDiscussFileOut:row.id}, aria:`${row.title} 한글 파일 연결 해제`}
        : {text:'한글 파일 업로드', data:{journalDiscussFilePick:row.id}, aria:`${row.title} 한글 파일 업로드(.hwp·.hwpx, 줄에 끌어 놓아도 돼요)`, disabled:ui.fileBusy},
      {text:'빼기', data:{journalDiscussDelete:row.id}, aria:`줄 빼기: ${row.title}`, danger:true}]}));
    tr.append(gripCell, th, noteCell, orgCell, tools);
    return tr;
  }
  function onInput(event) {
    const t = event.target;
    if (t.matches?.('[data-journal-discuss-file-input]') && event.type === 'change') { const files = [...(t.files || [])], rowId = t.dataset.row || ''; t.value = ''; void takeFiles(files, rowId); }
  }
  function onClick(event) {
    const b = event.target.closest?.('button');
    if (!b || !slot.contains(b) || b.disabled) return;
    if (b.matches('[data-journal-discuss-add]')) { setUi({...fresh(start), editing:'new', draft:{id:makeId(), title:'', note:'', org:'', file:null}, focus:'[data-journal-discuss-draft] [data-journal-discuss-field="title"]'}); redraw(); }
    else if (b.matches('[data-journal-discuss-draft-cancel]')) { setUi(fresh(start)); ui.focus = '[data-journal-discuss-add]'; redraw(); }
    else if (b.matches('[data-journal-discuss-file-pick]')) { const input = slot.querySelector('[data-journal-discuss-file-input]'); if (input) { input.dataset.row = b.dataset.journalDiscussFilePick; input.click(); } }
    else if (b.matches('[data-journal-discuss-file-out]')) { const row = rows.find(r => r.id === b.dataset.journalDiscussFileOut); if (row) void commit(row, {file:null}, '한글 파일 연결을 뺐어요(업무 자료 원본은 그대로).'); }
    else if (b.matches('[data-journal-discuss-delete]')) { const id = b.dataset.journalDiscussDelete, row = rows.find(r => r.id === id); void save(list => withoutDiscussRow(list, id), '줄을 뺐어요.', '[data-journal-discuss-add]', row ? [{act:'cut', text:discussText(row)}] : []); }
  }
  // 한글 파일 받기: 한 개만. 올린 뒤 안건·설명이 비어 있으면 문서 제목·첫 문단으로 채운다. 줄(rowId, 새 줄 초안이면 'new')에 붙인다. 다른 주로 옮겼으면 결과를 버린다(자료실에는 남음).
  async function takeFiles(files, rowId) {
    if (!files.length || ui.fileBusy || busy) return;
    const mine = ui, row = rowId && rowId !== 'new' ? rows.find(r => r.id === rowId) : null;
    if (rowId !== 'new' && !row) return;
    if (files.length > 1) { ui.status = '한글 파일은 한 개만 붙일 수 있어요.'; ui.error = true; redraw(); return; }
    const {attachDiscussFile, discussFileProblem, DOC_TEXT} = await import('./discuss-doc.js');
    const problem = await discussFileProblem(files[0]);
    if (own.ui !== mine) return;
    if (problem) { ui.status = problem; ui.error = true; redraw(); return; }
    ui.fileBusy = true; ui.status = DOC_TEXT.uploading; ui.error = false; redraw();
    let r;
    try { r = await attachDiscussFile(files[0], {rt}); } catch { r = {file:null, message:DOC_TEXT.failed, error:true}; }
    if (own.ui !== mine) return;
    ui.fileBusy = false;
    if (!r.file) { ui.status = r.message || DOC_TEXT.failed; ui.error = true; redraw(); return; }
    const cur = row ?? ui.draft ?? {}, patch = {file:r.file};
    let filled = false;
    if (r.preview?.title && !String(cur.title ?? '').trim()) { patch.title = r.preview.title; filled = true; }
    if (r.preview?.note && !String(cur.note ?? '').trim()) { patch.note = r.preview.note; filled = true; }
    await commit(row, patch, filled ? DOC_TEXT.filled : r.preview ? DOC_TEXT.attached : DOC_TEXT.unread);
  }
  // 칸 하나가 바뀌었다: 그 줄(새 줄이면 초안)에 patch(바뀐 칸만)를 얹어 저장한다. 새 줄은 안건이 생기면 저장, 그 전에는 초안에만 둔다.
  // 차례가 왔을 때의 줄을 다시 본다 — 앞 저장이 그 줄의 다른 칸을 바꿨거나 이 새 줄을 이미 저장했을 수 있다(누를 때의 줄로 쓰면 그 글을 덮는다).
  function commit(row, patch, done = '저장했어요.') {
    const draft = row ? null : ui.draft, id = (row ?? draft).id, settle = own.pending.add(id, patch);
    const stop = (text, error) => { settle(); const missed = !text && own.pending.missed(); ui.status = missed ? CELL.missed : text; ui.error = error || missed; repaint(); };
    return run(async () => {
      sync();
      const saved = own.weeks.get(start).rows.find(r => r.id === id) ?? row, cur = saved ?? draft;
      const fields = {title:cur.title ?? '', note:cur.note ?? '', org:cur.org ?? '', file:cur.file ?? null, ...patch}, keys = Object.keys(patch);
      const now = cleanDiscussRow({id:'x', ...fields});
      if (!saved) {
        Object.assign(draft, fields);
        if (!String(fields.title).trim()) return stop(patch.title !== undefined ? TEXT.noTitle : patch.file ? '한글 파일을 붙였어요. 안건을 쓰면 저장돼요.' : '', patch.title !== undefined);
        await save(list => withDiscussRow(list, {id, ...fields}), done, '', now ? [{act:'add', text:discussText(now)}] : [], settle);
        return;
      }
      if (!String(fields.title).trim()) return stop(TEXT.noTitle, true);
      // only: 이번에 바뀐 칸만 서버의 지금 줄에 얹는다(그 줄의 다른 칸·다른 기기가 고친 칸은 그대로).
      const only = from => list => withDiscussRow(list, {...(list.find(r => r.id === id) ?? saved), ...Object.fromEntries(keys.map(k => [k, from[k] ?? null]))});
      await save(only(fields), done, '', now ? [{act:'fix', text:discussText(now), before:discussText(saved)}] : [], settle);
      offerCellUndo('논의 요청 수정', () => save(only(saved), '되돌렸어요.', '', now ? [{act:'fix', text:discussText(saved), before:discussText(now)}] : []));
    });
  }
  // change(list) → 새 줄 목록(null이면 넘침). picks: 같은 쓰기에 실을 동작 기록(칸 'requests:discuss', weekly-draft-store.js withLinePick). 순서 바꾸기는 남기지 않는다.
  async function save(change, done, focus = '', picks = [], settle = () => {}) {
    let full = false;
    sync(); ui.saving = true; ui.status = '저장하는 중…'; ui.error = false; repaint();
    try {
      const r = await changeWeekDocs({start, known:own.weeks.get(start)?.row ?? d.row, change:draft => { const next = change(draftDiscuss(draft)); if (!next) { full = true; return draft; } full = false; let out = withDiscuss(draft, next); for (const p of picks) out = withLinePick(out, {cell:'requests:discuss', ...p}); return out; }}, rt);
      settle(); sync();
      if (r.missing) { setUi({...fresh(start), status:TEXT.missing(title), error:true}); repaint(); return; }
      const saved = draftDiscuss(r.row.draft);
      own.weeks.set(start, {row:r.row, rows:saved});
      const missed = own.at === start && own.pending.missed(); // 줄 선 앞 칸이 저장되지 않았으면 이 칸이 저장돼도 그 안내를 남긴다
      // 쓰다 둔 새 줄(이번에 저장된 줄이 아님)은 다른 줄 저장이 끝나도 닫지 않는다.
      const open = ui.editing === 'new' && !saved.some(x => x.id === ui.draft.id) ? {editing:'new', draft:ui.draft} : {};
      setUi({...fresh(start), ...open, status:full ? TEXT.full : missed ? CELL.missed : done, error:full || missed});
      ui.focus = focus;
      onSaved(r.row);
    } catch {
      const here = own.at === start; settle(here); sync(); ui.saving = false; ui.status = TEXT.saveFailed; ui.error = true; repaint();
      if (!here) notify(TEXT.saveFailed, {error:true}); // 다른 주로 넘어갔으면 이 표의 안내 줄이 안 보인다
    }
  }
}
