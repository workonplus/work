// WEEKLY-임시저장 (docs/design/weekly-draft-feedback.md 2절): 주간보고 한글 파일 상자에서 고치던 값(줄 글·일정 제목·이름·일시)을
// 그 주 요청 표 행(app_weekly_exec_requests, 주마다 1행)의 draft 칸에 서버 저장한다. 화면 없는 부분 — 칸 열쇠·고친 칸만 고르기·
// 다시 넣기·3자 비교·읽기·조건부 쓰기(같은 코드를 node 시험이 부른다).
// - 칸 열쇠는 줄 번호가 아니라 칸 이름: 요약은 '사업영역›세부 과제', 산하조직·투쟁 사업장은 조직 이름. 같은 이름이 두 번이면 n(몇 번째, 0부터).
// - 쓰기는 draft_saved_at 조건 PATCH(처음이면 is.null). 0행이면 그사이 다른 기기가 저장한 것 → {conflict, row}(다시 읽은 서버 판).
//   임시저장은 updated_at을 보내지 않는다(요청 표를 고치는 다른 기기가 헛충돌을 겪지 않게). 행이 없으면 items=[]로 만든다(409면 충돌로 봄).
// - 칸이 아직 없으면(표 404, 칸 400 42703/PGRST204) {missing:true} — 화면은 "임시저장은 준비 중" 한 줄로 지금처럼 동작한다.
// - 내용은 업무 글이다. 로그·오류 보고에 내용을 쓰지 않는다. 브라우저 저장소에 아무것도 두지 않는다.

import {readIssued, newerIssued} from './weekly-lines.mjs';
import {readExtras, mergeExtras, EXTRA_KEYS, readProposed, readPlaces, readOrgText, withOrgText, FEEDBACK_LINE_CHARS} from './weekly-feedback.mjs';
import {withPick, pickKey, readPicks, PICK_KIND, ANSWER_ACTS, LINE_ACTS, HAVE_ACT} from './weekly-picks.mjs';
import {cleanTitleEdit, titleFields, readHq, readSiteLayout} from './weekly-schedule-rows.mjs';
import {readDiscuss} from './weekly-discuss.mjs';
import {readHand} from './weekly-hand.mjs';
import {readOwners} from './weekly-summary-hand.mjs';
import {requestLine} from './weekly-exec-requests.js';
import {foldCells, foldTargetKey} from './weekly-cell-names.mjs';

const TABLE = '/rest/v1/app_weekly_exec_requests';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const encode = encodeURIComponent;
export const DRAFT_VERSION = 1;
export const DRAFT_MAX_BYTES = 204800; // 서버 CHECK와 같은 상한(글자로 200 KiB)
export const SECTIONS = Object.freeze(['summary', 'orgs', 'sites']);
// WEEKLY-자료요약 화면 ②(docs/design/weekly-file-summary.md 6절): [주간 정리] 자료 줄 [빼기]·[고치기]·[넣기]는 같은 draft의 docs 칸.
//   docs: [{id, drop?:true, text?:'고친 줄'(한 줄·200자), keep?:true(기록과 같아 접힌 자료를 넣음)}]. 쓰는 곳은 [주간 정리](changeWeekDocs)뿐이고,
//   한글 파일 상자는 읽은 docs를 그대로 다시 실어 보낸다(3자 비교 칸 열쇠 doc:<자료 id>).
export const DOC_TEXT_MAX = 200;
// WEEKLY-개인본대조 W-2(docs/design/ledger-sources.md 4.1): 한글 파일 상자가 파일을 내줄 때(받기·확정) 그 초안의 1~4절 글 줄을 draft.issued 에 적는다
//   issued: {at, from:'generated', lines:[{section, text}]} (weekly-lines.mjs). 원장 자동 기록(ai-assist, W-3)이 자료실 개인본을 이 줄과 견줘 바뀐 줄만 읽는다.
//   임시저장은 draft 를 통째로 쓰므로 makeDraft·readDraft·merge3·keepDocsOnly 가 issued 를 다시 실어 보낸다(안 그러면 다음 저장에 지워진다).
//   '고친 칸'이 아니라 사본 기록이라 hasContent·3자 비교 칸에는 넣지 않고(이어 쓰기·충돌 질문 없음), 합칠 때는 더 나중에 낸 것을 쓴다.
// MTG-프로젝트합치기 사업영역 AI(docs/design/project-into-report.md 12.2·13절): 예전에 사업요약표 '진행' 한 줄 요약을 같은 draft의 area_summaries 칸에 두었다.
//   area_summaries: {"<사업영역 id>": {text, hash, edited, at}}. S49-39(사용자 11/04 16:45 "아예 지우자")로 쓰고 보여 주는 길은 모두 없앴다 — 이 칸은 이미 저장된 값을
//   지우지 않고(요청 없으면 데이터 보존) 읽은 그대로 다시 실어 보낼 뿐이다. 새로 쓰는 곳은 없다. 사업요약표 직접 쓰기는 rows(summary 칸)·owners 에 둔다(weekly-summary-hand.mjs).
//   3자 비교 칸은 고친 줄만(area:<id>). AI 줄은 합칠 때 더 나중에 쓴 것(at)을 둔다. hasContent에는 넣지 않는다(상자에서 고친 것이 아님).

// WEEKLY-환류학습(docs/design/weekly-draft-feedback.md 9절): 같은 draft의 proposed(그 주 처음 만든 초안 칸 글)·feedback(확정 때 초안 ↔ 최종 줄 비교와
//   환류 보고)·rules(주간보고 규칙 목록) 칸. issued 와 같은 '사본 기록'이라 hasContent·3자 비교 칸에는 넣지 않고, 합칠 때는 칸마다 더 나중(at)의 것을 쓴다.
//   모양 검사는 weekly-feedback.mjs readExtras(모르는 것·틀린 것은 버림). 읽은 그대로 다시 실어 보낸다(안 그러면 다음 임시저장에 지워진다).
// WEEKLY-주요일정칸(weekly-schedule-rows.mjs): titles 항목은 칸별(title·place 늘, day·time·who는 고쳤을 때만), hq = [주간 정리] 2) 주요 일정 줄,
//   site_layout = 3. 2) 투쟁 사업장 현황 구성. hq·site_layout은 '고친 칸'이 아니라 hasContent에 넣지 않고(이어 쓰기 질문 없음), [처음부터]에도 남는다.
//   3자 비교 칸은 hq(줄 목록 통째)·sites_layout(구성 통째). 상자·[주간 정리] 모두 읽은 그대로 다시 실어 보낸다.
// S46-27(weekly-discuss.mjs): discuss = 1. 3) 상집 논의 요청 줄. hq와 같은 대접(hasContent 밖, [처음부터]에도 남음, 3자 비교 칸 discuss 통째).

// ---- 칸 열쇠 ----
const oneLine = s => String(s ?? '').replace(/\s+/g, ' ').trim();
export const summaryKey = row => `${oneLine(row.area)}›${oneLine(row.task)}`;
export const orgKey = row => oneLine(row.org);
// rows → 같은 순서의 [{key, n}] (같은 이름이 앞에 몇 번 나왔는지가 n).
export function cellKeys(rows, keyOf) {
  const seen = new Map();
  return rows.map(row => { const key = keyOf(row), n = seen.get(key) ?? 0; seen.set(key, n + 1); return {key, n}; });
}
export const cellId = (section, key, n) => `${section}\u0000${key}\u0000${n}`;
export const parseCellId = id => { const [section, key, n] = String(id).split('\u0000'); return {section, key, n:Number(n)}; };

const cleanLines = lines => (Array.isArray(lines) ? lines.map(s => String(s ?? '')) : []);
const sameLines = (a, b) => JSON.stringify(cleanLines(a)) === JSON.stringify(cleanLines(b));

// ---- 고친 값 → draft ----
// cells: Map cellId → 지금 줄 글, initial: Map cellId → 바탕(처음) 줄 글. 바탕과 같은 칸은 저장하지 않는다.
// me는 고친 이름일 때만(meFrom='typed'), date는 바탕(보고일)과 다를 때만 넘긴다(아니면 '').
// keep: 이번 바탕에 넣지 못한 저장 칸(버리지 않고 다시 저장). titles: Map event → {title, place}.
// drops(WEEKLY-환류, 설계 3.4): Map event → 'drop'(이번 주에 뺀 일정) | 'keep'(기억으로 빠지는 일정을 이번 주만 넣음) → dropped·kept.
export function makeDraft({base = null, me = '', meFrom = '', date = '', cells = new Map(), initial = new Map(), keep = [], titles = new Map(), drops = new Map(), docs = [], areas = null, confirmed = null, issued = null, extras = null, hq = null, siteLayout = null, discuss = null, hand = null, owners = null} = {}) {
  const rows = [];
  for (const [id, lines] of cells) {
    if (initial.has(id) && sameLines(lines, initial.get(id))) continue;
    const {section, key, n} = parseCellId(id);
    rows.push({section, key, n, lines:cleanLines(lines)});
  }
  const placed = new Set(rows.map(r => cellId(r.section, r.key, r.n)));
  for (const r of keep) if (!placed.has(cellId(r.section, r.key, r.n)) && !cells.has(cellId(r.section, r.key, r.n))) rows.push({section:r.section, key:r.key, n:r.n, lines:cleanLines(r.lines)});
  const out = {v:DRAFT_VERSION, base, me:String(me ?? ''), me_from:String(meFrom ?? ''), date:String(date ?? ''), rows,
    titles:[...titles].map(([event, t]) => cleanTitleEdit({...t, event:String(event)})).filter(Boolean)};
  putDrops(out, drops);
  putDocs(out, docs);
  putHq(out, hq);
  putDiscuss(out, discuss);
  putHand(out, hand);
  putOwners(out, owners);
  putSiteLayout(out, siteLayout);
  putAreas(out, areas);
  putExtras(out, extras);
  if (confirmed) out.confirmed = confirmed;
  return putIssued(out, issued);
}
// proposed·feedback·rules 칸을 모양대로 붙인다(없으면 칸을 두지 않음).
export function putExtras(out, extras) {
  for (const key of EXTRA_KEYS) delete out[key];
  Object.assign(out, readExtras(extras));
  return out;
}
export const draftExtras = draft => readExtras(draft);
// issued 를 덧붙인 draft(원본은 건드리지 않음). 없으면 칸을 두지 않는다. 크기 상한(DRAFT_MAX_BYTES)을 넘기면 issued 를 뺀다 — 기록 때문에 고친 칸 저장이 막히면 안 된다.
export function putIssued(draft, issued) {
  const { issued: _old, ...rest } = draft ?? {v:DRAFT_VERSION, base:null, me:'', me_from:'', date:'', rows:[], titles:[]};
  const clean = readIssued(issued);
  if (!clean) return rest;
  const withIt = {...rest, issued:clean};
  // jsonb 글자 모양(DB CHECK 가 재는 값)은 쉼표·쌍점 뒤 공백 때문에 JSON.stringify 보다 조금 길다 → 8 KB 여유를 둔다.
  return draftBytes(withIt) > DRAFT_MAX_BYTES - 8192 ? rest : withIt;
}
// ---- 자료 줄 고침(docs) ----
const oneDocLine = s => String(s ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
// 항목 하나를 모양대로(모르는 칸·틀린 값은 버림). 빈 항목이면 null.
export function cleanDocEdit(e) {
  if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !e.id || e.id.length > 100) return null;
  const out = {id:e.id};
  if (e.drop === true) out.drop = true;
  const text = oneDocLine(e.text);
  if (text && [...text].length <= DOC_TEXT_MAX) out.text = text;
  if (e.keep === true) out.keep = true;
  return Object.keys(out).length > 1 ? out : null;
}
// ---- 한 벌 칸 줄 (WEEKLY-한흐름확정 ①, docs/design/weekly-one-flow.md 2·3절) ----
// 보고서 칸 줄은 그 주 draft 하나: 칸 글 = rows 에 고친 칸이 있으면 그것, 없으면 proposed(그 주 처음 연 바탕 칸 글)의 그 칸.
// 누름 한 번(제안 [수용]·[고쳐서 수용]·[빼기], 줄 ⋯ [고치기]·[빼기], [+ 추가], 되돌리기) = withCellLine 한 번 = rows + picks 를 한 draft 로 → changeWeekCell 이 PATCH 한 번.
// AI 를 부르지 않는다. 글은 로그에 쓰지 않는다.
export const CELL_LINE_MAX = FEEDBACK_LINE_CHARS; // 줄 하나 길이(환류 비교가 자르는 길이와 같음)
const proposedOf = draft => readProposed(draft?.proposed);
// draft → Map(cellId → 줄 배열): proposed 칸 위에 rows(고친 칸)를 덮는다.
// S52-24 WEEKLY-칸합치기: 같은 주제인데 이름의 부호만 달라 둘로 나뉘어 저장된 요약 칸(뒤에 더해진 '주제·A › —')은 앞의 같은 주제 칸에 묶어 보인다
// (weekly-cell-names.mjs foldCells — 저장된 값은 그대로, 그 칸을 다음에 저장할 때 한 칸으로: putCellLines).
function rawWeekCells(draft) {
  const out = new Map();
  for (const c of proposedOf(draft)?.cells ?? []) out.set(cellId(c.section, c.key, c.n), [...c.lines]);
  for (const r of draft?.rows ?? []) if (SECTIONS.includes(r?.section)) out.set(cellId(r.section, r.key, r.n), cleanLines(r.lines));
  return out;
}
const foldIdOf = key => cellId('summary', key, 0);
export const foldedWeekCells = draft => foldCells(rawWeekCells(draft), parseCellId, foldIdOf);
export function weekCells(draft) { return foldedWeekCells(draft).cells; }
export const cellLinesOf = (draft, {section, key, n = 0}) => weekCells(draft).get(cellId(section, key, n)) ?? [];
// 화면에 보이는 줄(빈 줄 뺌). [주간 정리] 칸 줄의 번호(index)는 늘 이 목록의 번호다 — 고치기·빼기·끌기·아래에 줄 추가가 모두 이것을 쓴다.
// WEEKLY-줄끌기·지우기버그(요청함 11/01 23:39): 전에는 화면은 빈 줄을 뺀 번호, 저장은 빈 줄을 포함한 번호를 써서, 칸에 빈 줄(상자에서 고친 칸 등)이
// 앞에 있으면 [빼기]가 보이는 줄 대신 빈 줄을 지워 '지워도 안 없어지는' 일이 생겼다.
export const visibleLines = lines => (Array.isArray(lines) ? lines : []).map(l => String(l ?? '')).filter(l => l.trim());
export const cellVisibleLines = (draft, cell) => visibleLines(cellLinesOf(draft, cell));
// 그 칸의 바탕(proposed) 줄. proposed 가 없으면 null(바탕을 모름).
const proposedCell = (draft, id) => { const p = proposedOf(draft); if (!p) return null; const c = p.cells.find(x => cellId(x.section, x.key, x.n) === id); return c ? [...c.lines] : []; };
// 이 주 처음 연 바탕 칸 글을 싣는다(이미 있으면 그대로 — 처음 것이 환류 비교의 기준).
export function withProposed(draft, proposed) {
  const out = draft ? {...draft} : emptyDraft();
  const extras = readExtras(out);
  if (extras.proposed) return out;
  const p = readProposed(proposed);
  if (!p) throw Object.assign(new Error('proposed'), {code:'proposed'});
  return putExtras(out, {...extras, proposed:p});
}
const lineText = s => String(s ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
const badLine = code => Object.assign(new Error(code === 'too_long' ? `한 줄은 ${CELL_LINE_MAX}자까지예요.` : 'line'), {code});
// 누름 하나를 draft 에 반영한다(원본은 건드리지 않음). op:
//   {section, key, n=0, act, index?, text?, item?, lines?, at}
//   act 'take'·'edit'·'add': 칸 끝에 text 한 줄을 더함(edit 은 item.text = 제안 글 → before). take·edit 에 index 를 주면 그 줄을 바꿈(줄 제안, item.line = 바꾸기 전 줄). 'fix': index 줄을 text 로. 'cut': index 줄을 뺌.
//   'drop': 칸은 그대로, 제안 거절 표시만. 'have'(S52-24 [이미 있음]): 칸은 그대로, '이미 쓴 내용' 표시만(학습 거절 셈 밖). 'none': 앞 동작 지움 — lines 를 주면 칸을 그 줄들로 되돌린다(5초 [되돌리기]).
//   item: 제안 동작(take·edit·drop)의 제안 {key?, kind, from, cell, org, text}. 보고서 줄 동작(fix·cut·add)은 item 없이 kind 'line'으로 남긴다.
//   'none'(되돌리기)은 앞 동작의 기록 항목(제안이면 그 제안, 줄 동작이면 lineDone 이 돌려준 항목)을 item 으로 넘겨 그 기록을 지운다.
// 반환 draft. 칸 글이 바탕(proposed)과 같아지면 rows 에서 그 칸을 뺀다(바탕을 모르면 빈 칸이라도 남김 — 상자가 바탕 글로 되살리지 않게).
export function withCellLine(draft, {section, key, n = 0, act, index = -1, insertAt = -1, text = '', item = null, lines = null, at = new Date().toISOString()} = {}) {
  if (!SECTIONS.includes(section) || typeof key !== 'string' || !Number.isInteger(n) || n < 0) throw badLine('cell');
  if (!['take', 'edit', 'add', 'fix', 'cut', 'drop', 'none', HAVE_ACT].includes(act)) throw badLine('act');
  // 번호는 보이는 줄(빈 줄 뺌) 기준 — 화면과 같은 목록(visibleLines). 고쳐 쓰면 빈 줄은 없어진다(한글 파일 칸에도 빈 줄이 들어가지 않음).
  const id = cellId(section, key, n), now = cellVisibleLines(draft, {section, key, n}), line = lineText(text);
  if (['take', 'edit', 'add', 'fix'].includes(act)) { if (!line) throw badLine('empty'); if ([...line].length > CELL_LINE_MAX) throw badLine('too_long'); }
  if (['fix', 'cut'].includes(act) && !(Number.isInteger(index) && index >= 0 && index < now.length)) throw badLine('index');
  if ([...ANSWER_ACTS, HAVE_ACT].includes(act) && !(item && PICK_KIND[item.kind])) throw badLine('item');
  let next = now;
  // 줄 제안(ai_line) [수용]·[고쳐서 수용]은 index 줄을 바꾼다(그새 줄이 바뀌었으면 거절 — 엉뚱한 줄을 바꾸지 않음).
  if ((act === 'take' || act === 'edit') && index >= 0) {
    if (!(Number.isInteger(index) && index < now.length) || (item?.line != null && lineText(now[index]) !== lineText(item.line))) throw badLine('index');
    next = now.map((x, i) => (i === index ? line : x));
  } else if (act === 'add' && Number.isInteger(insertAt) && insertAt >= 0 && insertAt <= now.length) next = [...now.slice(0, insertAt), line, ...now.slice(insertAt)]; // ⋯ [아래에 줄 추가]
  else if (act === 'take' || act === 'edit' || act === 'add') next = [...now, line];
  else if (act === 'fix') next = now.map((x, i) => (i === index ? line : x));
  else if (act === 'cut') next = now.filter((_, i) => i !== index);
  else if (act === 'none' && Array.isArray(lines)) next = cleanLines(lines).map(lineText).filter(Boolean);
  const out = putCellLines(draft ? {...draft} : emptyDraft(), {section, key, n}, next);
  // 동작 기록(picks) — 같은 draft 안이라 한 PATCH 로 함께 저장된다.
  const where = `${section}:${key}${n ? `#${n}` : ''}`;
  let pick;
  if (item) pick = act === 'edit' ? {...item, key:item.key ?? pickKey(item), text:line, before:item.text ?? ''} : {...item, ...(act === 'take' ? {text:line || item.text} : {})};
  else pick = {kind:'line', from:act === 'add' ? 'hand' : '', cell:where, org:section === 'summary' ? '' : key,
    text:act === 'cut' ? now[index] : act === 'none' ? '' : line, ...(act === 'fix' ? {before:now[index]} : {}),
    key:lineKey({section, key, n, text:act === 'fix' || act === 'cut' ? now[index] : line})};
  if (act === 'none' && !item && !pick.text) return out; // 되돌릴 기록이 없는 줄 되돌리기 — 칸만
  const extras = readExtras(out);
  return putExtras(out, {...extras, picks:withPick(extras.picks ?? null, pick, act, at)});
}
// 칸 하나의 줄을 next 로 둔다(바탕과 같아지면 rows 에서 그 칸을 뺌 — 바탕을 모르면 빈 칸이라도 남김). out 을 바꿔 돌려준다.
// S52-24: 이 칸에 묶여 보이던 칸(foldedWeekCells into)의 고친 줄은 이 칸 줄에 이미 들어 있으므로 rows 에서 뺀다 — 다음 저장부터 한 칸.
function putCellLines(out, {section, key, n}, next) {
  const id = cellId(section, key, n), base = proposedCell(out, id), folded = new Set([...foldedWeekCells(out).into].filter(([, to]) => to === id).map(([from]) => from));
  const rows = (Array.isArray(out.rows) ? out.rows : []).filter(r => { const x = cellId(r.section, r.key, r.n); return x !== id && !folded.has(x); });
  out.rows = base && sameLines(next, base) ? rows : [...rows, {section, key, n, lines:next}];
  return out;
}
// WEEKLY-줄끌기(요청함 11/01 23:39 할 것 2): 줄 하나를 끌어 같은 칸 안 다른 자리, 또는 같은 묶음(section)의 다른 칸으로 옮긴다.
// from·to: {section, key, n, index} — index 는 보이는 줄 번호(to.index 는 옮기는 줄을 뺀 뒤의 자리, reorder-drag.js onDrop 과 같은 약속).
// 묶음이 다르면 거절(사업영역 줄을 조직 칸으로 옮기지 않음). 반환 draft(같은 자리면 그대로). 동작 기록은 남기지 않는다(줄 글이 바뀌지 않음).
export function withLineMove(draft, {from, to} = {}) {
  const ok = c => c && SECTIONS.includes(c.section) && typeof c.key === 'string' && Number.isInteger(c.n ?? 0) && (c.n ?? 0) >= 0;
  if (!ok(from) || !ok(to) || from.section !== to.section) throw badLine('cell');
  const a = {section:from.section, key:from.key, n:from.n ?? 0}, b = {section:to.section, key:to.key, n:to.n ?? 0};
  const src = cellVisibleLines(draft, a);
  if (!(Number.isInteger(from.index) && from.index >= 0 && from.index < src.length)) throw badLine('index');
  const line = src[from.index], rest = src.filter((_, i) => i !== from.index);
  const same = cellId(a.section, a.key, a.n) === cellId(b.section, b.key, b.n);
  const dst = same ? rest : cellVisibleLines(draft, b);
  const at = Math.max(0, Math.min(Number.isInteger(to.index) ? to.index : dst.length, dst.length));
  if (same && at === from.index) return draft;
  const out = draft ? {...draft} : emptyDraft();
  if (same) return putCellLines(out, a, [...rest.slice(0, at), line, ...rest.slice(at)]);
  putCellLines(out, a, rest);
  return putCellLines(out, b, [...dst.slice(0, at), line, ...dst.slice(at)]);
}
export const changeWeekMove = ({start, known = null, from, to}, rt = window.KPTURuntime) => changeWeekDocs({start, known, change:draft => withLineMove(draft, {from, to})}, rt);
// [주간 정리] 누름 하나 쓰기: 그 주 행을 다시 읽고 withCellLine 한 번(rows + picks)을 draft_saved_at 조건 PATCH 한 번으로. 반환 changeWeekDocs 결과.
// 줄 동작(fix·cut·add) 하나가 남긴 기록 항목(되돌리기 때 item 으로 넘김). draft 는 동작 뒤 판.
export const lineDone = (draft, key) => readExtras(draft).picks?.items.find(x => x.key === key) ?? null;
export const lineKey = ({section, key, n = 0, text}) => pickKey({kind:'line', cell:`${section}:${key}${n ? `#${n}` : ''}`, text});
export const changeWeekCell = ({start, known = null, ...op}, rt = window.KPTURuntime) => changeWeekDocs({start, known, change:draft => withCellLine(draft, op)}, rt);

// ---- 2) 주요 일정 줄(hq)·투쟁 사업장 구성(site_layout) ----
export const draftHq = draft => readHq(draft?.hq);
function putHq(out, hq) { const list = readHq(hq); if (list.length) out.hq = list; else delete out.hq; }
export const draftSiteLayout = draft => readSiteLayout(draft?.site_layout);
function putSiteLayout(out, layout) { const l = readSiteLayout(layout); if (l) out.site_layout = l; else delete out.site_layout; }
const emptyDraft = () => ({v:DRAFT_VERSION, base:null, me:'', me_from:'', date:'', rows:[], titles:[]});
// [주간 정리]가 쓰는 바꾸기(draft가 없으면 빈 임시저장으로 시작).
export function withHq(draft, list) { const out = draft ? {...draft} : emptyDraft(); putHq(out, list); return out; }
// ---- 3) 상집 논의 요청 줄(discuss) ----
export const draftDiscuss = draft => readDiscuss(draft?.discuss);
function putDiscuss(out, list) { const rows = readDiscuss(list); if (rows.length) out.discuss = rows; else delete out.discuss; }
export function withDiscuss(draft, list) { const out = draft ? {...draft} : emptyDraft(); putDiscuss(out, list); return out; }
// ---- 손으로 더한 줄(hand — 5. 주요 일정·참고, weekly-hand.mjs) ----
export const draftHand = draft => readHand(draft?.hand);
function putHand(out, hand) { const h = readHand(hand); if (h) out.hand = h; else delete out.hand; }
export function withHand(draft, hand) { const out = draft ? {...draft} : emptyDraft(); putHand(out, hand); return out; }
// ---- 사업요약표 담당 칸 직접 쓰기(owners — weekly-summary-hand.mjs) ----
export const draftOwners = draft => readOwners(draft?.owners);
function putOwners(out, owners) { const clean = readOwners(owners); if (Object.keys(clean).length) out.owners = clean; else delete out.owners; }
// 옛 주 사업요약표(읽기 전용, weekly-summary-table.js)가 그 주 임시저장의 summary 칸 이름을 맞출 때 쓴다(summaryCellKey).
export const summaryKeys = draft => [...weekCells(draft).keys()].map(parseCellId).filter(c => c.section === 'summary' && !c.n).map(c => c.key);
// WEEKLY-한흐름확정 ⑤ 남은 부분: 칸 줄(rows) 밖 줄 — 1. 요청사항 1)2)3)·5. 주요 일정·참고 — 의 동작도 동작 기록(picks)에 남긴다.
//   cell: 'requests:ask' | 'requests:hq' | 'requests:discuss' | 'calendar' | 'notes'. text = 지금 줄(지운 것이면 지운 줄), before = 고치기 전 줄.
//   kind 'line'(기본): 보고서 줄 동작 act 'add'(손으로 더함) | 'fix' | 'cut'.
//   kind 'carried'(1) 지난주에서 가져온 줄)·'calendar'(2) [달력에서] 골라 넣은 일정): 제안에 대한 답 act 'take' | 'edit'(before = 제안 글) | 'drop' — 학습 셈에 들어감.
//   'none'(되돌리기): 같은 text 로 남긴 앞 기록을 지운 표시(같은 열쇠, 더 나중 것이 이김).
//   같은 쓰기(changeWeekDocs)에 실어 한 PATCH 로 저장한다. 모양 밖(빈 글·모르는 칸)이면 draft 그대로.
// 'details' = 2) 세부 내용 — 회의·활동 결과 줄(WEEKLY-사업영역세부줄).
export const LINE_PICK_CELLS = Object.freeze(['requests:ask', 'requests:hq', 'requests:discuss', 'calendar', 'notes', 'details']);
export function withLinePick(draft, {cell, act, text = '', before = '', kind = 'line', from = '', at = new Date().toISOString()} = {}) {
  const answer = kind !== 'line';
  if (!LINE_PICK_CELLS.includes(cell) || !PICK_KIND[kind] || ![...(answer ? [...ANSWER_ACTS, HAVE_ACT] : LINE_ACTS), 'none'].includes(act) || !lineText(text)) return draft;
  if ((act === 'fix' || act === 'edit') && lineText(before) === lineText(text)) return draft;
  const out = draft ? {...draft} : emptyDraft(), extras = readExtras(out);
  const keyText = act === 'fix' || act === 'edit' ? before : text;
  const pick = {kind, from:answer ? from : act === 'add' ? 'hand' : '', cell, org:'', text:act === 'none' ? '' : text, ...((act === 'fix' || act === 'edit') && before ? {before} : {}), key:pickKey({kind, cell, text:keyText})};
  return putExtras(out, {...extras, picks:withPick(extras.picks ?? null, pick, act, at)});
}
// WEEKLY-환류전칸(S48-35): 2) 세부 내용 — 원래 기록(회의·사업 보고)에서 끌어온 줄은 시스템이 낸 '제안'이라 답(take·edit·drop)으로 남긴다.
//   item: weekly 모델의 세부 줄 {text, ref, original?, edited?, hand?}. 열쇠 글은 늘 원래 기록 글(고친 줄이면 original)이라
//   한 줄의 고침·뺌·그대로 넣음이 한 열쇠에 모인다. 손으로 더한 줄(hand)은 보고서 줄 동작 그대로라 여기서 다루지 않는다.
//   act: 'take' | 'edit'(text = 고친 글) | 'drop' | 'none'(되돌림). 반환은 withLinePick 에 cell 'details' 와 함께 넘길 동작.
export const DETAIL_PICK = Object.freeze({kind:'material', from:'record'});
export function detailPick(act, item, text = '') {
  const original = String(item?.original ?? item?.text ?? '');
  return act === 'edit' ? {...DETAIL_PICK, act, text, before:original} : {...DETAIL_PICK, act, text:original};
}
// [확정하고 한글 파일 받기] 때: 고치지도 빼지도 않고 남은 원래 기록 줄을 '그대로 넣음'(take)으로 남긴다 — 칸별 '그대로 쓴 비율'의 분자.
//   이미 그 열쇠에 답(edit·drop·take)이 있으면 그대로 둔다(되돌림 'none' 은 덮어씀). items: 세부 줄 목록(뺀 줄은 이미 빠져 있음).
export function withDetailTakes(picks, items, at = new Date().toISOString()) {
  const have = new Map((readPicks(picks)?.items ?? []).map(x => [x.key, x.act]));
  let out = picks ?? null;
  for (const it of Array.isArray(items) ? items : []) {
    if (!it?.ref || it.hand || it.edited || !lineText(it.text)) continue;
    const p = detailPick('take', it), key = pickKey({kind:p.kind, cell:'details', text:p.text}), was = have.get(key);
    if (was && was !== 'none') continue;
    out = withPick(out, {...p, cell:'details', org:'', key}, 'take', at); have.set(key, 'take');
  }
  return out;
}
// WEEKLY-환류전칸(S48-43): 1) 임원 배정 요청 — 지난주에서 가져온 줄(carried)은 시스템이 낸 '제안'이다. 고치면 'carried' edit(그때 carried 표시가
//   빠짐), 지우면 'carried' drop 이 이미 남는다(journal.js recordExecPick). [확정하고 한글 파일 받기] 때 아직 carried 로 남은 줄 = 손대지 않고
//   그대로 넣은 줄이라 'carried' take 로 남긴다 — 칸별 '그대로 쓴 비율'(1. 요청사항)의 분자. 열쇠 글은 journal.js 와 같은 줄 글(앞 '- ' 뺌).
//   이미 그 열쇠에 답(edit·drop·take)이 있으면 그대로 둔다(되돌림 'none' 은 덮어씀). items: 그 주 요청 표 줄(weekly-exec-requests.js 모양).
export const requestPickText = item => requestLine(item).replace(/^-\s*/, '');
export function withRequestTakes(picks, items, at = new Date().toISOString()) {
  const have = new Map((readPicks(picks)?.items ?? []).map(x => [x.key, x.act]));
  let out = picks ?? null;
  for (const it of Array.isArray(items) ? items : []) {
    if (it?.carried !== true) continue;
    const text = requestPickText(it);
    if (!lineText(text)) continue;
    const key = pickKey({kind:'carried', cell:'requests:ask', text}), was = have.get(key);
    if (was && was !== 'none') continue;
    out = withPick(out, {kind:'carried', from:'', cell:'requests:ask', org:'', text, key}, 'take', at); have.set(key, 'take');
  }
  return out;
}
export function withSiteLayout(draft, layout) { const out = draft ? {...draft} : emptyDraft(); putSiteLayout(out, layout); return out; }
// 일정 하나의 칸별 고침을 바꾼다(fields가 null이면 지움 = 바탕 그대로).
export function withTitleEdit(draft, event, fields) {
  const out = draft ? {...draft} : emptyDraft();
  const list = (Array.isArray(out.titles) ? out.titles : []).filter(t => t?.event !== event);
  const c = fields ? cleanTitleEdit({...fields, event}) : null;
  out.titles = c ? [...list, c] : list;
  return out;
}
export const draftDocs = draft => { const seen = new Set(), out = []; for (const e of Array.isArray(draft?.docs) ? draft.docs : []) { const c = cleanDocEdit(e); if (c && !seen.has(c.id)) { seen.add(c.id); out.push(c); } } return out; };
function putDocs(out, docs) { const list = draftDocs({docs}); if (list.length) out.docs = list; }
// draft → Map(자료 id → {drop?, text?, keep?}).
export const docEdits = draft => new Map(draftDocs(draft).map(({id, ...rest}) => [id, rest]));
// 자료 하나의 고침을 바꾼 draft(draft가 없으면 빈 임시저장으로 시작). patch = {drop?, text?, keep?}의 새 값(null·false = 그 칸 지움).
export function withDocEdit(draft, id, patch) {
  const base = draft ? {...draft} : {v:DRAFT_VERSION, base:null, me:'', me_from:'', date:'', rows:[], titles:[]};
  const list = draftDocs(base), at = list.findIndex(e => e.id === id), cur = at >= 0 ? list[at] : {id};
  const next = {...cur};
  for (const [k, v] of Object.entries(patch ?? {})) { if (v === null || v === false || v === '' || v === undefined) delete next[k]; else next[k] = v; }
  const clean = cleanDocEdit(next);
  if (at >= 0) list.splice(at, 1);
  if (clean) list.push(clean);
  delete base.docs;
  putDocs(base, list);
  return base;
}
// [처음부터]: 상자에서 고친 것은 비우되 [주간 정리]의 자료 줄 고침은 남긴다(없으면 null = 임시저장 비움).
// 받은 초안 기록(issued)·사업영역 한 줄 요약(area_summaries)도 남긴다 — 상자에서 고친 것이 아니다.
export const keepDocsOnly = draft => {
  const docs = draftDocs(draft), issued = readIssued(draft?.issued), areas = draftAreaSummaries(draft), extras = readExtras(draft), hq = draftHq(draft), layout = draftSiteLayout(draft), discuss = draftDiscuss(draft), hand = draftHand(draft), owners = draftOwners(draft);
  if (!docs.length && !issued && !Object.keys(areas).length && !Object.keys(extras).length && !hq.length && !discuss.length && !hand && !layout && !Object.keys(owners).length) return null;
  const out = {v:DRAFT_VERSION, base:null, me:'', me_from:'', date:'', rows:[], titles:[], ...(docs.length ? {docs} : {})};
  putHq(out, hq);
  putDiscuss(out, discuss);
  putHand(out, hand);
  putOwners(out, owners);
  putSiteLayout(out, layout);
  putAreas(out, areas);
  putExtras(out, extras);
  return putIssued(out, issued);
};
// ---- 사업영역 한 줄 요약(area_summaries) ----
export const AREA_TEXT_MAX = 200; // 서버 readAreaSummaries 가 고친 줄을 자르는 길이와 같다
const AREA_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AREA_HASH = /^a1:[0-9a-f]{32}$/;
// 한 항목을 모양대로(틀리면 null). 고친 줄은 hash 없음.
export function cleanAreaSummary(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const text = oneDocLine(e.text);
  if (!text || [...text].length > AREA_TEXT_MAX) return null;
  const edited = e.edited === true;
  return {text, hash:!edited && typeof e.hash === 'string' && AREA_HASH.test(e.hash) ? e.hash : '', edited, at:typeof e.at === 'string' ? e.at.slice(0, 40) : ''};
}
// draft → {id: 항목}(모르는·틀린 것은 버림, 200개까지).
export function draftAreaSummaries(draft) {
  const raw = draft?.area_summaries, out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, e] of Object.entries(raw)) {
    if (!AREA_ID.test(id) || Object.keys(out).length >= 200) continue;
    const c = cleanAreaSummary(e);
    if (c) out[id.toLowerCase()] = c;
  }
  return out;
}
function putAreas(out, areas) { const clean = draftAreaSummaries({area_summaries:areas}); if (Object.keys(clean).length) out.area_summaries = clean; else delete out.area_summaries; }
// 뺀 일정·이번 주만 넣은 일정(있을 때만 칸을 둔다 — 없으면 옛 모양 그대로).
function putDrops(out, drops) {
  const dropped = [], kept = [];
  for (const [event, how] of drops ?? []) (how === 'drop' ? dropped : how === 'keep' ? kept : []).push(String(event));
  if (dropped.length) out.dropped = dropped;
  if (kept.length) out.kept = kept;
}
const eventList = list => (Array.isArray(list) ? [...new Set(list.filter(e => typeof e === 'string' && e))] : []);
// 저장할 만한 내용: 고친 칸·일정, 고친 이름·일시, [확정] 표시.
export const hasContent = d => !!d && !!(d.rows?.length || d.titles?.length || d.dropped?.length || d.kept?.length || (d.me_from === 'typed' && d.me) || d.date || d.confirmed);

// 서버에서 읽은 draft를 모양대로만 받아들인다(모르는 것·틀린 것은 버림 — 서버는 형태·크기만 본다).
export function readDraft(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== DRAFT_VERSION) return null;
  const rows = (Array.isArray(raw.rows) ? raw.rows : []).filter(r => r && SECTIONS.includes(r.section) && typeof r.key === 'string' && Number.isInteger(r.n) && r.n >= 0 && Array.isArray(r.lines))
    .map(r => ({section:r.section, key:r.key, n:r.n, lines:cleanLines(r.lines)}));
  const titles = (Array.isArray(raw.titles) ? raw.titles : []).map(cleanTitleEdit).filter(Boolean);
  const base = raw.base && typeof raw.base === 'object' ? {from:raw.base.from === 'file' ? 'file' : 'library', ...(typeof raw.base.document_id === 'string' ? {document_id:raw.base.document_id} : {}),
    file_name:String(raw.base.file_name ?? ''), title:String(raw.base.title ?? ''), digest:String(raw.base.digest ?? '')} : null;
  const out = {v:DRAFT_VERSION, base, me:String(raw.me ?? ''), me_from:String(raw.me_from ?? ''), date:String(raw.date ?? ''), rows, titles};
  const dropped = eventList(raw.dropped), kept = eventList(raw.kept).filter(e => !dropped.includes(e));
  if (dropped.length) out.dropped = dropped;
  if (kept.length) out.kept = kept;
  putDocs(out, raw.docs);
  putHq(out, raw.hq);
  putDiscuss(out, raw.discuss);
  putHand(out, raw.hand);
  putOwners(out, raw.owners);
  putSiteLayout(out, raw.site_layout);
  if (raw.confirmed && typeof raw.confirmed === 'object') {
    out.confirmed = {document_id:String(raw.confirmed.document_id ?? ''), at:String(raw.confirmed.at ?? '')};
    // WEEKLY-주간정리다듬기 ⑥: 확정 뒤 '내가 고친 최종본'을 올렸으면 {at, file_name}(그 판이 그 주 자료실 개인 확정본). 비교·학습은 서버(S61-43)가 이 칸을 본다.
    const f = raw.confirmed.final;
    if (f && typeof f === 'object' && String(f.at ?? '') && String(f.file_name ?? '')) out.confirmed.final = {at:String(f.at).slice(0, 40), file_name:String(f.file_name).slice(0, 200)};
  }
  putAreas(out, raw.area_summaries);
  putExtras(out, raw);
  const issued = readIssued(raw.issued);
  if (issued) out.issued = issued;
  return out;
}

// ---- draft → 지금 바탕 칸 ----
// ids: 지금 바탕에 있는 cellId 집합. 이름이 맞는 칸만 넣고, 못 넣은 칸은 unplaced(접어서 보여 주고 다시 저장할 때 그대로 둠).
// initial(선택): 바탕 칸 글(Map cellId → 줄). S52-24: 바탕에 없는 요약 칸이 같은 주제 칸(weekly-cell-names.mjs foldTargetKey)에 묶이면
// 버리지 않고 그 칸 줄 뒤에 붙인다(한글 파일·확정본에도 한 칸). 묶을 칸이 없으면 전처럼 unplaced.
export function placeDraft(draft, ids, initial = null) {
  const cells = new Map(), unplaced = [], later = [];
  for (const r of draft?.rows ?? []) {
    const id = cellId(r.section, r.key, r.n);
    if (ids.has(id)) cells.set(id, cleanLines(r.lines)); else later.push(r);
  }
  const summaryKeys = [...ids].map(parseCellId).filter(c => c.section === 'summary').map(c => c.key);
  for (const r of later) {
    const target = r.section === 'summary' && !r.n ? foldTargetKey(r.key, [...summaryKeys, r.key]) : null;
    const to = target != null ? [...ids].find(id => { const c = parseCellId(id); return c.section === 'summary' && c.key === target; }) : null;
    if (!to) { unplaced.push(r); continue; }
    const have = cells.has(to) ? cells.get(to) : [...(initial?.get(to) ?? [])];
    const {cells:merged} = foldCells([[to, have], [cellId('summary', r.key, 0), cleanLines(r.lines)]], parseCellId, foldIdOf);
    cells.set(to, merged.get(to) ?? have);
  }
  return {cells, unplaced, titles:new Map((draft?.titles ?? []).map(t => [t.event, titleFields(t)])), drops:draftDrops(draft)};
}

// draft → Map(event → 'drop' | 'keep').
export const draftDrops = draft => new Map([...(draft?.kept ?? []).map(e => [e, 'keep']), ...(draft?.dropped ?? []).map(e => [e, 'drop'])]);

// ---- 3자 비교 (마지막으로 같았던 판 · 이 기기 · 서버) ----
// 칸 단위 값: 고친 이름(me, me_from='typed'일 때만), 고친 일시(date, 비어 있지 않을 때만), 줄 칸(row:…), 일정(title:…).
// 없는 칸 = 바탕 그대로(null). 일시는 바탕(보고일)과 같으면 화면이 ''로 넘긴다.
export function draftCells(draft) {
  const out = new Map();
  if (!draft) return out;
  if (draft.me_from === 'typed' && draft.me) out.set('me', draft.me);
  if (draft.date) out.set('date', draft.date);
  for (const r of draft.rows ?? []) out.set(`row:${cellId(r.section, r.key, r.n)}`, cleanLines(r.lines));
  for (const t of draft.titles ?? []) out.set(`title:${t.event}`, titleFields(t));
  const hq = draftHq(draft), layout = draftSiteLayout(draft);
  if (hq.length) out.set('hq', hq);
  const discuss = draftDiscuss(draft);
  if (discuss.length) out.set('discuss', discuss);
  const hand = draftHand(draft);
  if (hand) out.set('hand', hand);
  for (const [key, text] of Object.entries(draftOwners(draft))) out.set(`owner:${key}`, text);
  if (layout) out.set('sites_layout', {order:layout.order, hidden:layout.hidden});
  for (const [event, how] of draftDrops(draft)) out.set(`drop:${event}`, how);
  for (const {id, ...rest} of draftDocs(draft)) out.set(`doc:${id}`, rest);
  for (const [id, e] of Object.entries(draftAreaSummaries(draft))) if (e.edited) out.set(`area:${id}`, e.text);
  return out;
}
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export const sameDraft = (a, b) => { const x = draftCells(a), y = draftCells(b); return x.size === y.size && [...x].every(([k, v]) => same(v, y.get(k))); };
// mine·theirs·base: draft(또는 null). 한쪽만 고친 칸은 합치고, 양쪽이 다르게 고친 칸은 conflicts(합친 판에는 서버 값을 둔다 —
// 사람이 고를 때까지). 반환 {draft(합친 판), conflicts:[{cell, mine, theirs}]} (값 null = 바탕 그대로).
export function merge3(base, mine, theirs) {
  const b = draftCells(base), m = draftCells(mine), t = draftCells(theirs);
  const keys = [...new Set([...b.keys(), ...m.keys(), ...t.keys()])].sort();
  const merged = new Map(), conflicts = [];
  for (const k of keys) {
    const bv = b.get(k) ?? null, mv = m.get(k) ?? null, tv = t.get(k) ?? null;
    let v;
    if (same(mv, tv) || same(tv, bv)) v = mv;
    else if (same(mv, bv)) v = tv;
    else { conflicts.push({cell:k, mine:mv, theirs:tv}); v = tv; }
    if (v != null) merged.set(k, v);
  }
  const out = {v:DRAFT_VERSION, base:mine?.base ?? theirs?.base ?? base?.base ?? null,
    me:merged.get('me') ?? '', me_from:merged.has('me') ? 'typed' : '', date:merged.get('date') ?? '', rows:[], titles:[]};
  for (const [k, v] of merged) {
    if (k.startsWith('row:')) { const {section, key, n} = parseCellId(k.slice(4)); out.rows.push({section, key, n, lines:v}); }
    else if (k.startsWith('title:')) { const t = cleanTitleEdit({...v, event:k.slice(6)}); if (t) out.titles.push(t); }
    else if (k === 'hq') putHq(out, v);
    else if (k === 'discuss') putDiscuss(out, v);
    else if (k === 'hand') putHand(out, v);
    else if (k === 'sites_layout') putSiteLayout(out, {...v, at:[base, mine, theirs].map(d => draftSiteLayout(d)?.at ?? '').sort().at(-1)});
  }
  putOwners(out, Object.fromEntries([...merged].filter(([k]) => k.startsWith('owner:')).map(([k, v]) => [k.slice(6), v])));
  putDrops(out, new Map([...merged].filter(([k]) => k.startsWith('drop:')).map(([k, v]) => [k.slice(5), v])));
  putDocs(out, [...merged].filter(([k]) => k.startsWith('doc:')).map(([k, v]) => ({id:k.slice(4), ...v})));
  putAreas(out, mergeAreas(base, mine, theirs, merged));
  putExtras(out, mergeExtras(mergeExtras(readExtras(base), readExtras(mine)), readExtras(theirs)));
  const confirmed = mine?.confirmed ?? theirs?.confirmed;
  if (confirmed) out.confirmed = confirmed;
  return {draft:putIssued(out, newerIssued(newerIssued(base?.issued ?? null, mine?.issued ?? null), theirs?.issued ?? null)), conflicts};
}

// 사업영역 줄 합치기: 고친 줄은 3자 비교 결과(merged의 area:<id>), AI 줄은 세 판 중 더 나중에 쓴 것(고친 줄이 남은 사업영역은 그대로).
function mergeAreas(base, mine, theirs, merged) {
  const out = {}, sides = [base, mine, theirs].map(draftAreaSummaries);
  for (const side of sides) for (const [id, e] of Object.entries(side)) if (!e.edited && !(out[id] && out[id].at >= e.at)) out[id] = e;
  for (const id of Object.keys(out)) {
    // 한쪽에서 고친 줄을 지웠으면(되돌리기) 옛 AI 줄도 두지 않는다 — 다음 요청 때 새로 만든다.
    if (sides.some(side => side[id]?.edited) && !merged.has(`area:${id}`)) delete out[id];
  }
  for (const [k, text] of merged) if (k.startsWith('area:')) { const id = k.slice(5), at = sides.map(side => side[id]).filter(e => e?.edited && e.text === text).map(e => e.at).sort().at(-1) ?? ''; out[id] = {text, hash:'', edited:true, at}; }
  return out;
}

// ---- 바탕 지문 ----
// 바탕 내 줄 글의 SHA-256 앞 16자(같은 바탕인지 알아보는 데만 씀).
export async function baseDigest(initial) {
  const text = JSON.stringify([...initial].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const bytes = new TextEncoder().encode(text);
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  return [...hash].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
}
export const draftBytes = draft => new TextEncoder().encode(JSON.stringify(draft)).length;

// ---- 서버 ----
const workspaceOf = rt => {
  const id = rt.context.read()?.workspace?.id;
  if (!id) throw new Error('업무 공간을 확인할 수 없어요.');
  return id;
};
const SELECT = 'select=id,draft,draft_saved_at';
// 표가 없거나(404) 칸이 없을 때(400: 42703 없는 칸 / PGRST204 schema cache).
export const missingDraft = e => e?.status === 404 || (e?.status === 400 && /draft|42703|PGRST204|schema cache|does not exist/i.test(String(e?.message)));
const rowOf = row => (row && typeof row === 'object' ? {exists:true, draft:readDraft(row.draft), saved_at:row.draft_saved_at ?? null} : {exists:false, draft:null, saved_at:null});

// 그 주 행의 임시저장: {missing:false, row:{exists, draft, saved_at}}, 칸 준비 전이면 {missing:true}.
export async function readWeekDraft(start, rt = window.KPTURuntime) {
  if (!DAY.test(String(start))) throw new Error('week');
  let rows;
  try { rows = await rt.api(`${TABLE}?workspace_id=eq.${encode(workspaceOf(rt))}&week_start=eq.${start}&${SELECT}&limit=1`, {singleFlight:false}); }
  catch (error) { if (missingDraft(error)) return {missing:true, row:null}; throw error; }
  if (!Array.isArray(rows)) throw new Error('read');
  return {missing:false, row:rowOf(rows[0])};
}

// 조건부 쓰기. known: 마지막으로 읽은/쓴 서버 판 {exists, saved_at}. draft가 null이면 임시저장을 비운다.
// 반환: {ok:true, row} | {conflict:true, row(다시 읽은 서버 판)} | {missing:true}. 크기 초과는 {code:'too_big'} 오류.
// 모든 임시저장 쓰기(한글 파일 상자·칸 바로 쓰기·표·일정 고치기)가 지나는 한 길. 화면(journal-hwpx.js 아래 칸 초안 줄)이
// 어느 길로 저장했든 같은 소식을 받아 '저장 중…'·저장 시각·'저장하지 못했어요'를 정직하게 보이게 한다(CC-V83 주간 자동 저장).
const writeListeners = new Set();
export function watchDraftWrites(listener) { writeListeners.add(listener); return () => writeListeners.delete(listener); }
const tellWrite = event => { for (const fn of [...writeListeners]) { try { fn(event); } catch { /* 듣는 쪽 오류는 저장에 영향 없음 */ } } };
export async function writeWeekDraft(args, rt = window.KPTURuntime) {
  const start = args?.start;
  tellWrite({start, state:'saving'});
  try {
    const r = await writeWeekDraftNow(args, rt);
    tellWrite(r?.ok ? {start, state:'saved', row:r.row} : {start, state:r?.missing ? 'missing' : 'settled'});
    return r;
  } catch (error) { tellWrite({start, state:'failed'}); throw error; }
}
async function writeWeekDraftNow({start, known, draft, now = () => new Date().toISOString()}, rt = window.KPTURuntime) {
  if (!DAY.test(String(start))) throw new Error('week');
  if (draft && draftBytes(draft) > DRAFT_MAX_BYTES) throw Object.assign(new Error('임시저장이 너무 커요(200KB까지).'), {code:'too_big'});
  // 판 번호는 늘 앞 판보다 뒤(기기 시계가 같거나 늦어도 같은 값이 두 번 나오지 않게).
  const workspace = workspaceOf(rt), at = now(), prev = Date.parse(known?.saved_at ?? '');
  const saved_at = Number.isFinite(prev) && !(Date.parse(at) > prev) ? new Date(prev + 1).toISOString() : at;
  const body = {draft:draft ?? null, draft_saved_at:saved_at};
  try {
    if (!known?.exists) {
      const rows = await rt.api(`${TABLE}?${SELECT}`, {method:'POST', prefer:'return=representation', body:{workspace_id:workspace, week_start:start, items:[], ...body}});
      if (Array.isArray(rows) && rows.length === 1) return {ok:true, row:rowOf(rows[0])};
    } else {
      const guard = known.saved_at ? `draft_saved_at=eq.${encode(known.saved_at)}` : 'draft_saved_at=is.null';
      const rows = await rt.api(`${TABLE}?workspace_id=eq.${encode(workspace)}&week_start=eq.${start}&${guard}&${SELECT}`, {method:'PATCH', prefer:'return=representation', body});
      if (Array.isArray(rows) && rows.length === 1) return {ok:true, row:rowOf(rows[0])};
    }
  } catch (error) {
    if (missingDraft(error)) return {missing:true};
    if (known?.exists || error?.status !== 409) throw error;
  }
  const again = await readWeekDraft(start, rt);
  if (again.missing) return {missing:true};
  return {conflict:true, row:again.row};
}

// [주간 정리] 자료 줄 고침 쓰기: 그 주 행을 다시 읽고 docs만 바꿔 draft_saved_at 조건으로 쓴다(다른 칸은 서버 것 그대로).
// 그사이 다른 기기·한글 파일 상자가 저장했으면 다시 읽어 같은 바꿈을 한 번 더(세 번까지). known: 마지막으로 읽은 그 주 행({exists, draft, saved_at}).
// 반환 {ok:true, row} | {missing:true}. 끝내 못 쓰면 오류.
export async function changeWeekDocs({start, known = null, change}, rt = window.KPTURuntime) {
  let row = known;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!row) { const read = await readWeekDraft(start, rt); if (read.missing) return {missing:true}; row = read.row; }
    const draft = change(row.draft);
    const r = await writeWeekDraft({start, known:row, draft}, rt);
    if (r.missing) return {missing:true};
    if (r.ok) return {ok:true, row:{...r.row, draft:r.row.draft ?? readDraft(draft)}};
    row = r.row;
  }
  throw Object.assign(new Error('changed'), {code:'changed'});
}

// WEEKLY-사업영역묶음 ①-b: 양식에 없는 사업영역의 고른 자리 이어 쓰기 — 이 주보다 앞선 주 가운데 places 가 있는 가장 가까운 주의 값(없거나 읽기 실패면 null).
export async function readCarriedPlaces(start, rt = window.KPTURuntime) {
  if (!DAY.test(String(start))) return null;
  try {
    const rows = await rt.api(`${TABLE}?workspace_id=eq.${encode(workspaceOf(rt))}&week_start=lt.${start}&draft->places=not.is.null&select=week_start,places:draft->places&order=week_start.desc&limit=8`, {singleFlight:false});
    for (const row of Array.isArray(rows) ? rows : []) { const p = readPlaces(row?.places); if (p) return p; }
    return null;
  } catch { return null; }
}
// 3. 2) 투쟁 사업장 구성 이어 쓰기: 이 주보다 앞선 주 가운데 구성이 있는 가장 가까운 주의 구성(없거나 칸 준비 전·읽기 실패면 null).
export async function readCarriedLayout(start, rt = window.KPTURuntime) {
  if (!DAY.test(String(start))) return null;
  try {
    const rows = await rt.api(`${TABLE}?workspace_id=eq.${encode(workspaceOf(rt))}&week_start=lt.${start}&draft->site_layout=not.is.null&select=week_start,layout:draft->site_layout&order=week_start.desc&limit=8`, {singleFlight:false});
    for (const row of Array.isArray(rows) ? rows : []) { const l = readSiteLayout(row?.layout); if (l) return l; }
    return null;
  } catch { return null; }
}
// 조직 보고 [요약|원문](요청 4728): 그 주에 쓰이는 고르기 = 그 주까지 가운데 값이 있는 가장 나중 주의 것('그 주부터' 이어짐 — 보고용 표시와 같은 규칙).
// 반환 {missing, orgText: {week, at, all, lines} | null}. 표·칸이 아직 없으면 missing. 읽기 실패는 던진다(원문으로 고른 주가 조용히 요약으로 나가지 않게).
export async function readOrgTextFor(start, rt = window.KPTURuntime) {
  if (!DAY.test(String(start))) throw new Error('week');
  let rows;
  try { rows = await rt.api(`${TABLE}?workspace_id=eq.${encode(workspaceOf(rt))}&week_start=lte.${start}&draft->org_text=not.is.null&select=week_start,org_text:draft->org_text&order=week_start.desc&limit=8`, {singleFlight:false}); }
  catch (error) { if (missingDraft(error)) return {missing:true, orgText:null}; throw error; }
  for (const row of Array.isArray(rows) ? rows : []) { const value = readOrgText(row?.org_text); if (value) return {missing:false, orgText:{week:String(row.week_start), ...value}}; }
  return {missing:false, orgText:null};
}
// 고르기 한 번 쓰기: 그 주 행을 다시 읽고 org_text 만 바꾼다(carried = 지난주에서 이어 쓰던 값 — 그 주에 처음 고를 때의 바탕).
export async function changeOrgText({start, carried = null, change}, rt = window.KPTURuntime) {
  const at = new Date().toISOString();
  const r = await changeWeekDocs({start, change:draft => { const out = draft ? {...draft} : emptyDraft(), extras = readExtras(out); return putExtras(out, {...extras, org_text:withOrgText(extras.org_text ?? carried, change, at)}); }}, rt);
  if (r.missing) return {missing:true};
  return {missing:false, row:r.row, orgText:{week:start, ...readOrgText(r.row.draft?.org_text)}};
}
