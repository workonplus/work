// BIZ-기록하나로 B-3(설계 docs/design/record-one.md 2-3·2-4·2-7·3-1·4절): 2. 1) 사업요약 '창' 순수 규칙 한 곳 — 화면·네트워크 없음.
// - 칸 = 그 사업의 '지금 상황'·담당(app_business_now). 그 주에 보이는 값 = 같은 사업의 week_start ≤ 그 주인 가장 나중 행(이어 쓰기).
//   그 주에 고치면 그 주 행을 만들거나 고친다(지난 주 행은 그대로 → 지난 주 표는 그때 글 그대로). 행은 통째로 이기므로 새 행은 앞 행의 다른 칸을 복사한다.
// - 처음 한 번 채우기: 지금 상황 행이 하나도 없는 사업만, 전환 주(RECORD_ONE_FROM) 행으로 한 번 넣는다(사람이 쓴 값은 덮지 않음).
// - 칸 아래 '이번 주 기록 n' = 그 주(월~일)에 걸친 사업 기록(app_business_records) + 그 주 사업 보고 줄(읽기만).
// 주 경계·전환 주·줄 날짜 모양은 조직보고 창 규칙(record-window-model.mjs)을 그대로 쓴다(새로 계산하지 않음).
import {RECORD_ONE_FROM, isOldWeek, shiftWeek, mondayOf, dayText, overlaps, cleanBody, dropLineDay} from './record-window-model.mjs';
import {oneLine, recordOneLine} from './record-oneline.mjs';

export {RECORD_ONE_FROM, isOldWeek, shiftWeek, mondayOf, dayText, oneLine};
export const NOW_BODY_MAX = 1000;   // 지금 상황(DB 검사와 같음, 줄바꿈 허용)
export const OWNER_MAX = 100;       // 담당 글자(DB 검사와 같음)
export const RECORD_BODY_MAX = 300; // 사업 기록 한 줄(DB 검사와 같음)
export const RECORD_READ_BACK_DAYS = 90; // 그 주보다 이만큼 앞서 시작한 기간 기록까지 읽는다(조직 창 LONG_SPAN_DAYS와 같은 생각)

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const chars = s => [...String(s ?? '')].length;
const cut = (s, n) => [...String(s ?? '')].slice(0, n).join('');
// 줄바꿈만 남기고 제어문자(탭 포함)·보이지 않는 방향 글자는 띄어쓰기로. 줄마다 앞뒤 공백을 걷고 빈 줄은 뺀다.
const cleanLines = text => String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
  .map(l => l.replace(/[\p{Cc}​-‏‪-‮⁠-⁩]/gu, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);

// 그 주(월~일) 범위 [from, to)(to 제외 — overlaps 모양).
export const weekRange = week => (DAY.test(String(week)) ? {from: week, to: addDays(week, 7)} : null);
export const sundayOf = week => addDays(week, 6);

// ---- 지금 상황 이어 쓰기 ----
// rows = app_business_now 행들. 그 주에 보이는 행 = 같은 사업의 week_start ≤ week인 가장 나중 행(없으면 null).
export function nowOf(rows, spaceId, week) {
  let best = null;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || String(r.space_id) !== String(spaceId) || !DAY.test(String(r.week_start)) || !(r.week_start <= week)) continue;
    if (!best || r.week_start > best.week_start) best = r;
  }
  return best;
}
// 보이는 값 {body, owner, from(그 행의 주, 없으면 ''), carried(지난 주에서 이어 온 값인가)}.
// V93-BR6: 지난 주 행을 이어 보일 때는 그 주에 저절로 들어간 줄 중 손대지 않은 줄을 빼고 보인다(carryBody — 아래 '자동 줄 = 바탕 글').
export function nowView(rows, spaceId, week) {
  const r = nowOf(rows, spaceId, week);
  const carried = !!r && r.week_start !== week;
  return {body: carried ? carryBody(r) : String(r?.body ?? ''), owner: String(r?.owner_text ?? ''), from: r?.week_start ?? '', carried};
}

// ---- V93-BR6(이슈 3881, 사용자 2026-12-09 "요약표는 자유롭게 내가 수기 수정하는 편이 나음"): 자동 줄 = 바탕 글 ----
// 12/5 결정('글이 비면 그 주 기록을 칸에 읽기만으로 펼침, 진행 글로 복사하지 않음')을 바꾼다: 그 주 사업 보고 줄·사업 기록 줄은 한 번 칸 글(body) 끝에
// 덧붙고(바탕 글), 그 뒤로는 사람이 쓴 글과 똑같이 칸 편집기에서 고치고 지운다. 덧붙인 줄은 그 주 행의 auto_lines([{k, t}], k = 'm:보고 id'·'r:기록 id',
// t = 덧붙인 글 그대로)에 남겨, 지운 줄이 다시 덧붙지 않는다(그 주에 처음 보는 줄만 덧붙음). auto_lines = null은 '한 번도 덧붙인 적 없는 행'.
// 다음 주로 이어 보일 때는 손대지 않은 자동 줄(글이 t와 똑같은 줄)을 뺀다 — 지난 주 보고 제목이 이번 주 칸에 남지 않게(전과 같은 '그 주 것만').
// 사람이 고친 줄은 사람 글이라 이어진다. 화면·네트워크 없음.
export const AUTO_LINES_MAX = 200; // 한 행 auto_lines 개수(DB 검사와 같음)
export const autoList = row => (Array.isArray(row?.auto_lines) ? row.auto_lines.filter(a => a && typeof a.k === 'string' && a.k) : []);
const tidyBody = (lines, gapEnd) => cleanKeepGaps(lines.join('\n'), gapEnd).join('\n');
// 행 글에서 그 행에 덧붙인 자동 줄 중 손대지 않은 줄(같은 글 한 번씩)을 뺀 글.
export function carryBody(row) {
  const body = String(row?.body ?? '');
  const auto = autoList(row).flatMap(a => String(a.t ?? '').split('\n')).filter(l => l.trim());
  if (!body || !auto.length) return body;
  const left = new Map();
  for (const l of auto) left.set(l, (left.get(l) || 0) + 1);
  const out = [];
  for (const l of body.split('\n')) { const n = left.get(l) || 0; if (n) { left.set(l, n - 1); continue; } out.push(l); }
  return tidyBody(out, /\n$/.test(body));
}
// 그 주 그 사업 칸에 이미 덧붙인(또는 지워서 다시 넣지 않을) 자동 줄 열쇠. 그 주 행이 없으면 빈 Set.
export function autoKeys(rows, spaceId, week) {
  const r = nowOf(rows, spaceId, week);
  return new Set(r && r.week_start === week ? autoList(r).map(a => a.k) : []);
}
// 칸에 덧붙일 자동 줄(화면 표 줄 하나의 재료): reports = 그 칸 사업 보고 줄 [{meeting, text, label, issue, requests, oneline}],
// records = 그 칸 사업 기록 줄(bizRecordItem 모양). 돌려주는 값 [{k, lines}] — 보이던 차례(한 줄 업데이트 → 보고 → 기록).
// 보고 줄 = '- [사안: ]글'(+ 다음 할 일이 있으면 '→ 이후: …' 줄), 기록 줄 = recordLine.
export function autoItems({reports = [], records = []} = {}) {
  const rep = (Array.isArray(reports) ? reports : []).filter(r => r?.meeting);
  const line = r => `- ${r.label && r.issue ? `${String(r.label).split(' › ').at(-1)}: ` : ''}${r.text ?? ''}`;
  const plan = r => (Array.isArray(r.requests) && r.requests.length ? [`→ 이후: ${r.requests.join(' / ')}`] : []);
  return [...rep.filter(r => r.oneline), ...rep.filter(r => !r.oneline)].map(r => ({k: `m:${r.meeting}`, lines: [line(r), ...plan(r)]}))
    .concat((Array.isArray(records) ? records : []).filter(r => r?.key).map(r => ({k: `r:${r.key}`, lines: [recordLine(r)]})));
}
// 그 주 그 사업 칸에 처음 보는 자동 줄을 덧붙이는 바꿈({body, auto_lines} 또는 {auto_lines}), 덧붙일 것이 없으면 null.
// first = 이 작업공간에서 아직 한 번도 덧붙인 적이 없음(전환): 이미 글이 있는 칸은 그 주 줄을 덧붙이지 않고 '본 것'으로만 남긴다
//   (전에는 글이 있는 칸의 기록은 접힘 '이번 주 기록 n' 안에만 있었다 — 사람이 쓴 글과 겹치지 않게). 빈 칸은 보이던 줄 그대로 칸 글이 된다.
// 1000자를 넘으면 들어가는 줄까지만 덧붙이고, 못 넣은 줄은 '본 것'으로 남기지 않는다(칸 아래 접힘에 그대로 보임).
export function seedChange({rows, spaceId, week, items = [], first = false} = {}) {
  const cur = nowOf(rows, spaceId, week), mine = !!cur && cur.week_start === week;
  const have = mine ? autoList(cur) : [], seen = new Set(have.map(a => a.k)), fresh = [];
  for (const it of Array.isArray(items) ? items : []) {
    const k = String(it?.k ?? ''), lines = cleanLines((Array.isArray(it?.lines) ? it.lines : []).join('\n'));
    if (!k || seen.has(k) || !lines.length) continue;
    seen.add(k); fresh.push({k, t: lines.join('\n')});
  }
  if (!fresh.length || have.length + fresh.length > AUTO_LINES_MAX) return null;
  const body = mine ? String(cur.body ?? '') : carryBody(cur);
  if (first && body.trim()) return {auto_lines: [...have, ...fresh.map(f => ({k: f.k, t: ''}))]};
  const gap = /\n$/.test(body), added = [];
  let text = body.replace(/\n+$/, '');
  for (const f of fresh) {
    const next = text ? `${text}\n${f.t}` : f.t;
    if (chars(next) + (gap ? 1 : 0) > NOW_BODY_MAX) break;
    text = next; added.push(f);
  }
  if (!added.length) return null;
  return {body: gap ? `${text}\n` : text, auto_lines: [...have, ...added]};
}
// 지금 상황 글 검사(DB와 같은 규칙: 0~1000자, 앞뒤 공백 없음, 줄바꿈 말고 제어문자 없음). 빈 글 = '—'(허용).
// V91-BR2(이슈 3763): 사이 빈 줄은 그대로 둔다(묶음 사이 빈 줄 — 칸 글 규칙 cell-format.mjs). 맨 앞·맨 뒤 빈 줄은 뺀다.
// gapEnd: 맨 뒤 빈 줄 하나는 남긴다(묶음 칸에서 다음 '◦ 세부 과제' 앞 빈 줄 — weekly-area-cell.mjs splitCellText). 굵게 표기(**글**)는 글자 그대로.
const cleanKeepGaps = (text, gapEnd) => {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
    .map(l => l.replace(/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2060-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim());
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1] && (!gapEnd || !lines[lines.length - 2])) lines.pop();
  return lines;
};
export function checkNowBody(text, {gapEnd = false} = {}) {
  const v = cleanKeepGaps(text, gapEnd).join('\n');
  if (chars(v) > NOW_BODY_MAX) return {ok: false, field: 'body', max: NOW_BODY_MAX};
  return {ok: true, value: v};
}
// 담당 검사(한 줄, 0~100자).
export function checkOwner(text) {
  const v = cleanBody(text);
  if (chars(v) > OWNER_MAX) return {ok: false, field: 'owner', max: OWNER_MAX};
  return {ok: true, value: v};
}
// 그 주에서 지금 상황·담당을 바꾼다. change = {body?, owner_text?}(바꾼 칸만, 검사한 값).
// 돌려주는 값: {op:'none'} | {op:'insert', row:{space_id, week_start, body, owner_text}} | {op:'update', id, row:{body?, owner_text?}}.
// 그 주 행이 있으면 그 행만 고치고(지난 주 행은 그대로), 없으면 앞 행 값을 복사해 그 주 행을 새로 만든다.
// V93-BR6: 앞 주 행을 이어 받을 때 글은 보이던 글 그대로(carryBody — 손대지 않은 자동 줄은 빠짐). change.auto_lines가 있으면 그 주 행에 함께 쓴다.
export function nextNow(rows, {spaceId, week}, change) {
  const cur = nowOf(rows, spaceId, week), mine = !!cur && cur.week_start === week;
  const base = {body: mine ? String(cur?.body ?? '') : carryBody(cur), owner_text: String(cur?.owner_text ?? '')};
  const next = {...base, ...('body' in (change || {}) ? {body: String(change.body ?? '')} : {}), ...('owner_text' in (change || {}) ? {owner_text: String(change.owner_text ?? '')} : {})};
  const auto = Array.isArray(change?.auto_lines) ? {auto_lines: change.auto_lines} : null;
  if (next.body === base.body && next.owner_text === base.owner_text && !auto) return {op: 'none'};
  if (mine) {
    const row = {};
    if (next.body !== base.body) row.body = next.body;
    if (next.owner_text !== base.owner_text) row.owner_text = next.owner_text;
    return {op: 'update', id: cur.id, row: {...row, ...auto}};
  }
  return {op: 'insert', row: {space_id: String(spaceId), week_start: week, ...next, ...auto}};
}

// ---- 처음 한 번 채우기(설계 3-1) ----
// 줄 여러 개 → 지금 상황 글(1000자 안에서 줄 단위로 자르고, 첫 줄이 넘치면 그 줄만 자름).
export function bodyFromLines(lines) {
  const out = [];
  let n = 0;
  for (const l of cleanLines((Array.isArray(lines) ? lines : []).join('\n'))) {
    const add = chars(l) + (out.length ? 1 : 0);
    if (n + add > NOW_BODY_MAX) { if (!out.length) out.push(cut(l, NOW_BODY_MAX)); break; }
    out.push(l); n += add;
  }
  return out.join('\n');
}
// spaces = [{id, area, task}] 표의 줄. rows = 읽은 지금 상황 행 전부(모든 주). cellOf({area, task}) → {lines, owner}(화면이 임시저장에서 찾음).
// 지금 상황 행이 하나도 없는 사업만 전환 주 행을 만든다. 같은 사업이 두 번 나오면 한 번만.
export function fillRows({spaces = [], rows = [], cellOf = () => null, week = RECORD_ONE_FROM} = {}) {
  const have = new Set((Array.isArray(rows) ? rows : []).map(r => String(r?.space_id)));
  const out = [], seen = new Set();
  for (const s of Array.isArray(spaces) ? spaces : []) {
    const id = String(s?.id ?? '');
    if (!id || have.has(id) || seen.has(id)) continue;
    seen.add(id);
    const c = cellOf(s) || {};
    out.push({space_id: id, week_start: week, body: bodyFromLines(c.lines), owner_text: cut(cleanBody(c.owner), OWNER_MAX)});
  }
  return out;
}

// ---- 사업 나무: 세부 과제 아래(3단 사안)는 그 세부 과제 줄로 ----
// tree = [{project:{id}, depth}] 화면 순서. 돌려주는 Map(공간 id → 표 줄의 공간 id = 세부 과제 id, 사업영역 바로 아래면 사업영역 id).
export function rowSpaceMap(tree) {
  const out = new Map();
  let area = null, task = null;
  for (const n of Array.isArray(tree) ? tree : []) {
    const id = n?.project?.id;
    if (id == null) continue;
    if (n.depth === 0) { area = String(id); task = null; out.set(area, area); }
    else if (!area) continue;
    else if (n.depth === 1) { task = String(id); out.set(task, task); }
    else out.set(String(id), task || area);
  }
  return out;
}

// ---- 이번 주 기록 ----
// 사업 기록 행 → 줄 {kind:'biz_record', key, space, day, end_day, text(한 줄), full(원문 그대로)}. 날짜·글이 틀리면 null.
// RECORD-한줄: 표에는 한 줄만(record-oneline.mjs, 저장된 한 줄이 생기면 그 값). 원문은 full에.
export function bizRecordItem(row) {
  const day = String(row?.day ?? ''), text = recordOneLine(row, 'body');
  if (!row?.id || !row?.space_id || !DAY.test(day) || !text) return null;
  const end = DAY.test(String(row.end_day ?? '')) && row.end_day > day ? row.end_day : null;
  // S67-36: 한 줄 맨 앞에 그 기록 날짜와 같은 날짜가 또 있으면 떼고 보인다(원문 full은 그대로).
  return {kind: 'biz_record', key: String(row.id), space: String(row.space_id), day, end_day: end, text: dropLineDay(text, {day, end_day: end}), full: String(row.body ?? ''), source_kind: row.source_kind ?? null};
}
// 그 주에 걸친 사업 기록을 표 줄(공간 id)별로. map = rowSpaceMap 결과(없는 공간은 그 공간 그대로). 날짜 오름차순.
export function weekRecords(items, week, map = null) {
  const range = weekRange(week), out = new Map();
  if (!range) return out;
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || !overlaps(it, range)) continue;
    const row = map?.get?.(it.space) ?? it.space;
    if (!out.has(row)) out.set(row, []);
    out.get(row).push(it);
  }
  for (const list of out.values()) list.sort((a, b) => a.day.localeCompare(b.day) || a.text.localeCompare(b.text, 'ko') || a.key.localeCompare(b.key));
  return out;
}
// 진행 칸 아래 '이번 주 기록'을 보이는 방식(사용자 결정 12/5, docs/design/record-one.md 2-4): 기록이 없으면 'none', 진행 글이 비었으면 칸에 바로 펼침 'inline'(읽기만 — 기록을 진행 글로 복사하지 않음), 글이 있으면 접힘 'fold'.
// V93-BR6: pending = 아직 칸 글로 들어가지 않은 기록 수(못 덧붙인 주·옛 주). 칸에 바로 펼치는 것은 그 줄뿐이다 — 칸 글로 들어간 뒤 사람이 지운 줄은
// 다시 펼치지 않는다(글이 비어도 접힘 '이번 주 기록 n'에서만 원본을 본다). pending을 주지 않으면 전과 같다(모두 기다리는 줄).
export function recsMode(body, n, pending = n) {
  if (!(Number(n) > 0)) return 'none';
  return !String(body ?? '').trim() && Number(pending) > 0 ? 'inline' : 'fold';
}
// 서버에서 읽을 사업 기록 범위(그 주 일요일까지, 기간 기록은 RECORD_READ_BACK_DAYS 앞까지).
export const recordReadRange = week => (DAY.test(String(week)) ? {from: addDays(week, -RECORD_READ_BACK_DAYS), to: sundayOf(week)} : null);
// 사업 기록 한 줄 글(업데이트·소식 [사업]에서 옮겨 적을 때): 한 줄로, 300자를 넘으면 299자 + '…'. 빈 글이면 ''.
export function recordBody(text) {
  const v = cleanBody(text);
  return chars(v) > RECORD_BODY_MAX ? `${cut(v, RECORD_BODY_MAX - 1).trimEnd()}…` : v;
}
// 사업 기록 날짜(서울 날짜 'YYYY-MM-DD'). 틀리면 null.
export const recordDay = day => (DAY.test(String(day ?? '')) ? String(day) : null);
// 줄 글 '- 11.10. 글'(기간이면 '- 11.2.~12.5. 글').
export const recordLine = it => `- ${[dayText(it.day, it.end_day), cleanBody(dropLineDay(it.text, it))].filter(Boolean).join(' ')}`;

// ---- [확정] 사진(설계 2-8, B-4 ④): 2. 1) 한 줄 = 한글 파일에 넣은 그대로(지금 상황 줄 + 담당) ----
// row = weekly-summary-table.js fileRows 한 줄 {space, area, task, lines, owner}. 모양은 조직 사진(record-window-model.mjs snapshotRow)과 맞춘다:
// {section:'biz_summary', ref_kind:'space', ref_key:사업 id, label:'사업영역 › 세부 과제', owner, lines:[{ref_kind:'space', ref_key, day:null, end_day:null, text}]}.
export function summarySnapshotRow(row) {
  const space = String(row?.space ?? '');
  if (!space) return null;
  const label = [cleanBody(row.area), cleanBody(row.task)].filter(Boolean).join(' › ');
  const lines = (Array.isArray(row.lines) ? row.lines : []).map(cleanBody).filter(Boolean)
    .map(text => ({ref_kind: 'space', ref_key: space, day: null, end_day: null, text}));
  return {section: 'biz_summary', ref_kind: 'space', ref_key: space, label, owner: cut(cleanBody(row.owner), OWNER_MAX), lines};
}
