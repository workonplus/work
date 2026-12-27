// DAY-열고닫기(고른 안 docs/design/approved/day-open-close.md, 사용자 결정 2026-12-24 '추천안 전부'): 시작 전 준비·퇴근 전 정리의 계산 한 곳.
// 순수 함수(DOM·네트워크 없음). 홈 맨 위 줄·펼친 준비·펼친 정리가 모두 이 계산을 쓴다.
// 읽기는 홈이 이미 받은 하루 카드(journal-data.js dayCard().tasks) 한 벌 + 화면 기억 view_prefs.day_plan + 그날 하루 기록 줄뿐이다(Google을 따로 읽지 않는다).
// 저장 값 day_plan = {open?: {day, picks?}, close?: {day, at?, first?, moved?}} — 가장 최근 하루치만 덮어쓴다(쌓이지 않음: 며칠 했는지 셀 재료가 없다).
//   picks·first·moved는 할 일 id의 짧은 해시(taskKey)뿐이다. 제목·id 원문은 저장하지 않는다. 모양은 DB 검사(migration 20261226140000)와 같다.
// 탓하지 않기: 연속 날짜·점수·달성률·'어제 안 했어요'가 없다. 건너뛴 날은 그 칸(어제 남긴 한 줄·어제 넘김)이 그냥 없다.
import {lineKey} from './family-remind-model.mjs';
import {dueDay} from './task-due.mjs';
import {daysLate, lateText} from './home-urgent-model.mjs';

export const PICKS_MAX = 3, MOVED_MAX = 20;
export const OPEN_UNTIL_HOUR = 12, CLOSE_FROM_HOUR = 17; // C①: 정오 전 '시작 전 준비', 17시 뒤 '퇴근 전 정리'
export const NOTE_HEAD = '내일의 나에게:';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/, KEY_RE = /^[0-9a-z]{8}$/, AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (v, keys) => Object.keys(v).every(k => keys.includes(k));
const keyList = (v, min, max) => Array.isArray(v) && v.length >= min && v.length <= max && v.every(k => typeof k === 'string' && KEY_RE.test(k));

// 할 일 id → 저장 열쇠(소문자 영문·숫자 8자). 다가오는 것 표시(forget-upcoming-model.mjs idKey)와 같은 방식.
export const taskKey = id => lineKey(`t:${id}`).padEnd(8, '0').slice(0, 8);
const prevDay = day => new Date(Date.parse(`${day}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

// DB 검사와 같은 규칙(view-prefs.js changeOk·tests/day-plan-model.test.mjs가 DB 시험과 같은 표로 본다).
export function dayPlanOk(value) {
  if (!isObj(value) || !Object.keys(value).length || !onlyKeys(value, ['open', 'close'])) return false;
  if ('open' in value) {
    const o = value.open;
    if (!isObj(o) || !onlyKeys(o, ['day', 'picks']) || typeof o.day !== 'string' || !DAY_RE.test(o.day)) return false;
    if ('picks' in o && !keyList(o.picks, 0, PICKS_MAX)) return false;
  }
  if ('close' in value) {
    const c = value.close;
    if (!isObj(c) || !onlyKeys(c, ['day', 'at', 'first', 'moved']) || typeof c.day !== 'string' || !DAY_RE.test(c.day)) return false;
    if ('at' in c && !(typeof c.at === 'string' && AT_RE.test(c.at))) return false;
    if ('first' in c && !(typeof c.first === 'string' && KEY_RE.test(c.first))) return false;
    if ('moved' in c && !keyList(c.moved, 1, MOVED_MAX)) return false;
  }
  return true;
}
// 서버 값 → 믿을 수 있는 값(모양이 다르면 없는 것으로 본다).
export const readPlan = value => (dayPlanOk(value) ? value : null);

// 오늘 고른 꼭 할 것(오늘 [시작]한 값만. 다른 날 값은 없는 것).
export const picksToday = (plan, today) => (plan?.open?.day === today ? [...(plan.open.picks || [])] : null);
// 오늘 하루를 닫았나.
export const shutToday = (plan, today) => plan?.close?.day === today && !!plan.close.at;
// 어제 닫으며 남긴 것(어제가 아니면 없음 — 건너뛴 날은 칸이 없다).
const fromYesterday = (plan, today) => (plan?.close?.day === prevDay(today) ? plan.close : null);

// [꼭] 누르기: 셋까지. 넷째는 받지 않고 full:true(화면이 '셋까지 선택할 수 있어요' 한 줄).
export function togglePick(picks, key) {
  const now = [...(picks || [])];
  if (now.includes(key)) return {picks: now.filter(k => k !== key), full: false};
  if (now.length >= PICKS_MAX) return {picks: now, full: true};
  return {picks: [...now, key], full: false};
}

// 저장 값 만들기(가장 최근 하루치만 — 지난 날 open·close는 버린다. 다만 어제 닫은 값은 오늘 아침 준비가 읽으므로 오늘 닫기 전까지 둔다).
const keepClose = (plan, today) => (plan?.close && (plan.close.day === today || plan.close.day === prevDay(today)) ? {close: plan.close} : {});
const keepOpen = (plan, today) => (plan?.open?.day === today ? {open: plan.open} : {});
// [시작]: 오늘 고른 것(0~3개)을 적는다.
export function withStart(plan, today, picks) {
  return {open: {day: today, picks: [...new Set(picks || [])].filter(k => KEY_RE.test(k)).slice(0, PICKS_MAX)}, ...keepClose(plan, today)};
}
// 정리에서 넘긴 일 하나를 적는다(내일로·기한 바꾸기). 겹침 없이 MOVED_MAX개까지(넘치면 오래된 것부터 버림).
export function withMoved(plan, today, key) {
  const mine = plan?.close?.day === today ? plan.close : {day: today};
  const moved = [...(mine.moved || []).filter(k => k !== key), key].slice(-MOVED_MAX);
  return {...keepOpen(plan, today), close: {...mine, moved}};
}
// 넘긴 일 표시 빼기([되돌리기]).
export function withoutMoved(plan, today, key) {
  if (plan?.close?.day !== today) return plan || null;
  const {moved = [], ...rest} = plan.close, left = moved.filter(k => k !== key);
  return {...keepOpen(plan, today), close: left.length ? {...rest, moved: left} : rest};
}
// [첫 일]: 내일 첫 일 하나(같은 것을 다시 누르면 뺀다).
export function withFirst(plan, today, key) {
  const mine = plan?.close?.day === today ? plan.close : {day: today};
  const {first, ...rest} = mine;
  return {...keepOpen(plan, today), close: first === key || !key ? rest : {...rest, first: key}};
}
// [하루 닫기]: 닫은 때를 적는다. [다시 열기]: 닫은 때만 뺀다(넘긴 일·첫 일은 그대로).
export function withShut(plan, today, at) {
  const mine = plan?.close?.day === today ? plan.close : {day: today};
  return {...keepOpen(plan, today), close: {...mine, at: new Date(at).toISOString()}};
}
export function withReopen(plan, today) {
  if (plan?.close?.day !== today) return plan || null;
  const {at, ...rest} = plan.close;
  return {...keepOpen(plan, today), close: rest};
}

// 하루 기록 줄에서 '내일의 나에게:' 머리말 줄(마지막 것)의 글. 없으면 ''.
export const isNoteLine = line => String(line ?? '').trim().startsWith(NOTE_HEAD);
export const noteLine = text => `${NOTE_HEAD} ${String(text ?? '').replace(/\s+/g, ' ').trim()}`;
export function noteFrom(lines) {
  const found = [...(lines || [])].reverse().find(isNoteLine);
  return found ? String(found).trim().slice(NOTE_HEAD.length).trim() : '';
}
// 주간 정리 재료에서 머리말 줄을 뺀다(한 일이 아니다).
export const withoutNoteLines = lines => (lines || []).filter(line => !isNoteLine(line));

// 줄 끝 입구(C①): 정한 시각에 글자만 바뀐다. 창·알림 없음. allowed가 아니면(서버가 허용하지 않거나 DB 적용 전) 입구가 없다.
//   → null | {key:'open', label:'시작 전 준비'} | {key:'close', label:'퇴근 전 정리'} | {key:'reopen', label:'다시 열기'}
export function entryFor({allowed, hour, plan, today} = {}) {
  if (!allowed) return null;
  if (shutToday(plan, today)) return {key: 'reopen', label: '다시 열기'};
  if (hour < OPEN_UNTIL_HOUR) return {key: 'open', label: '시작 전 준비'};
  if (hour >= CLOSE_FROM_HOUR) return {key: 'close', label: '퇴근 전 정리'};
  return null;
}

// 홈 맨 위 줄의 '꼭 할 것 n/m' 칸. 고른 것이 없으면 null. done = 고른 것 가운데 오늘 끝낸 것.
export function picksPart({plan, tasks, today} = {}) {
  const picks = picksToday(plan, today);
  if (!picks?.length) return null;
  const done = new Set((tasks?.done || []).map(item => taskKey(item.id)));
  const count = picks.filter(k => done.has(k)).length;
  return {key: 'picks', label: '꼭 할 것', count, total: picks.length, text: `${count}/${picks.length}`, late: false};
}

// 준비 한 장. tasks = dayCard().tasks, lastLines = 어제(닫은 날) 하루 기록 줄(없으면 []), picks = 화면이 지금 들고 있는 고름(null이면 저장 값·첫 일에서 정함).
//   → {ready:false} | {ready:true, note, picks:[key], items:[{key, id, text, task, open, late, dayText, moved, picked}], full}
export function openSheet({tasks, plan, today, lastLines = [], picks = null} = {}) {
  if (!tasks || tasks.loading) return {ready: false};
  const last = fromYesterday(plan, today), movedKeys = new Set(last?.moved || []);
  const rows = [
    ...(tasks.overdue || []).map(item => { const days = daysLate(dueDay(item.task), today); return {...item, late: true, dayText: lateText(days)}; }),
    ...(tasks.todo || []).map(item => ({...item, late: false, dayText: '오늘'})),
  ].map(item => ({key: taskKey(item.id), id: item.id, text: item.text, task: item.task, open: item.open, late: item.late, dayText: item.dayText}));
  const have = new Set(rows.map(r => r.key));
  // 처음 값: 오늘 이미 [시작]했으면 그 고름, 아니면 어제 정한 첫 일 하나(끌 수 있음).
  const start = picks || picksToday(plan, today) || (last?.first && have.has(last.first) ? [last.first] : []);
  const chosen = start.filter(k => have.has(k)).slice(0, PICKS_MAX);
  // 고른 것이 맨 위(고른 차례), 그다음 지남(오래된 것 먼저) → 오늘 마감. 줄 차례는 고를 때마다 튀지 않게 화면이 처음 차례를 쓴다(아래 order).
  return {ready: true, note: last ? noteFrom(lastLines) : '', picks: chosen,
    items: rows.map(r => ({...r, moved: movedKeys.has(r.key), picked: chosen.includes(r.key)})), full: chosen.length >= PICKS_MAX};
}

// 정리 한 장. lines = 오늘 하루 기록 줄, reports = 오늘 조직·사업 기록 글 목록(있는 사실만), all = 홈이 받은 할 일 전체(첫 일·넘긴 일 이름 찾기).
//   → {ready:false} | {ready:true, done:[{kind:'task'|'line'|'report', text}], left:[{key,id,text,task,open,late,dayText}], moved:[{key,text}], first, firstText, note}
export function closeSheet({tasks, plan, today, lines = [], reports = [], all = []} = {}) {
  if (!tasks || tasks.loading) return {ready: false};
  const mine = plan?.close?.day === today ? plan.close : null;
  const done = [
    ...(tasks.done || []).map(item => ({kind: 'task', text: item.text})),
    ...withoutNoteLines(lines).map(text => ({kind: 'line', text: String(text)})),
    ...(reports || []).filter(Boolean).map(text => ({kind: 'report', text: String(text)})),
  ];
  const left = [
    ...(tasks.overdue || []).map(item => { const days = daysLate(dueDay(item.task), today); return {...item, late: true, dayText: lateText(days)}; }),
    ...(tasks.todo || []).map(item => ({...item, late: false, dayText: '오늘'})),
  ].map(item => ({key: taskKey(item.id), id: item.id, text: item.text, task: item.task, open: item.open, late: item.late, dayText: item.dayText}));
  const names = new Map((all || []).filter(t => t?.id).map(t => [taskKey(t.id), String(t.title || '(제목 없음)')]));
  const moved = (mine?.moved || []).filter(k => names.has(k)).map(k => ({key: k, text: names.get(k)}));
  const first = mine?.first && names.has(mine.first) ? mine.first : '';
  return {ready: true, done, left, moved, first, firstText: first ? names.get(first) : '', note: noteFrom(lines)};
}

// 닫은 뒤 맨 위 줄 글(E 조용히): '오늘은 닫았어요' + 첫 일이 있으면 ' · 내일 첫 일 ○○'.
export function shutText({plan, today, all = []} = {}) {
  if (!shutToday(plan, today)) return '';
  const key = plan.close.first, task = key ? (all || []).find(t => t?.id && taskKey(t.id) === key) : null;
  return task ? `오늘은 닫았어요 · 내일 첫 일 ${String(task.title || '(제목 없음)')}` : '오늘은 닫았어요';
}
