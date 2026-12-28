// 돌아보기(요청 4182)의 기간 계산·노트 표시·본문 마디 지문 한 곳. 화면·서버 없음(Node 시험이 돈다).
// 보고서 화면은 review-report.js·review-report-model.mjs. 옛 규칙 나열(타임라인·흐름·더 쓸 거리)은 2026-12-20에 지웠다(설계 docs/design/my-week-month.md 11절).
import {seoulDateKey, seoulParts, addSeoulDays, weekStartKey, VIEW_WEEK_START} from './meeting-time.js';
import {daySpan} from './business-area-model.mjs';
import {noteSig} from './summary-note-model.mjs';

export const REVIEW_ROOT = '돌아보기';
export const REVIEW_MINE = '내가 덧붙인 것';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isDay = v => typeof v === 'string' && DAY_RE.test(v) && seoulDateKey(v) === v;
const addDays = (day, n) => seoulDateKey(addSeoulDays(day, n));

// ---- 주 ----
// 한 주 = 일요일~토요일(홈 [하루]·달력과 같은 주, weekStartKey 한 곳). 이름은 그 주 토요일이 든 달의 몇째 주: ceil(토요일 날짜 / 7).
// 예: 11/29(일)~12/5(토) = '12월 1주', 12/6~12/12 = '12월 2주'. 폴더(연·월)도 토요일을 따른다.
export function reviewWeek(day) {
  if (!isDay(day)) throw new RangeError('day');
  const from = weekStartKey(day, VIEW_WEEK_START), to = addDays(from, 6);
  const sat = seoulParts(to), year = sat.year, month = sat.month + 1, nth = Math.ceil(sat.day / 7);
  const md = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  const name = `${month}월 ${nth}주`, range = daySpan(from, to); // 화면 글자(LOOK-다섯가지 ②). 노트 제목은 이미 쌓인 노트와 같은 꼴 그대로.
  return {kind:'week', from, to, year, month, nth, name, range, title:`${name} (${md(from)}–${md(to)})`, yearFolder:`${year}년`, monthFolder:`${month}월`};
}
export const shiftReviewWeek = (from, step) => reviewWeek(addDays(from, step * 7));
// ---- 달 ----
// 한 달 = 달력 그대로 1일~말일('12월 한 달' = 12/1~12/31). 본문의 주 묶음은 일요일 시작 주를 달 경계에서 잘라 그 달 날짜만 담는다(weeks: [{from, to, week}] —
// week는 그 날짜가 든 실제 주 노트의 시작 일요일). 잘린 주는 주 노트 이름(토요일 달 기준)과 헷갈리지 않게 이름 없이 날짜만 적는다.
export function reviewMonth(day) {
  if (!isDay(day)) throw new RangeError('day');
  const p = seoulParts(day), year = p.year, month = p.month + 1;
  const from = `${year}-${String(month).padStart(2, '0')}-01`;
  let to = from; while (addDays(to, 1).slice(0, 7) === from.slice(0, 7)) to = addDays(to, 1);
  const weeks = [];
  for (let d = from; d <= to; d = addDays(weekStartKey(d, VIEW_WEEK_START), 7)) {
    const w = reviewWeek(d);
    weeks.push({from:d, to:w.to < to ? w.to : to, week:w.from});
  }
  const range = daySpan(from, to);
  const name = `${month}월 한 달`;
  return {kind:'month', from, to, year, month, name, range, title:name, yearFolder:`${year}년`, monthFolder:`${month}월`, weeks:weeks.map(w => ({...w, range:daySpan(w.from, w.to)})), days:Number(to.slice(8, 10))};
}
export const shiftReviewMonth = (from, step) => reviewMonth(addDays(step < 0 ? from : reviewMonth(from).to, step < 0 ? -1 : 1));
export const lastMonthOf = today => shiftReviewMonth(reviewMonth(today).from, -1);
export const reviewPeriod = (kind, day) => (kind === 'month' ? reviewMonth(day) : reviewWeek(day));
export const shiftReviewPeriod = (kind, from, step) => (kind === 'month' ? shiftReviewMonth(from, step) : shiftReviewWeek(from, step));
export const periodOver = (period, today) => isDay(today) && today > period.to;
// 달 첫 사흘(그 달 1~3일)만 홈 [하루]에 '지난달 돌아보기' 한 줄.
export const homeMonthLineDay = today => isDay(today) && seoulParts(today).day <= 3;
// 달에서 주로: 오늘이 든 주(달 안일 때) · 지난 달이면 마지막 날이 든 주 · 앞날이면 첫 날이 든 주.
export function weekForMonth(month, today) {
  if (isDay(today) && today >= month.from && today <= month.to) return reviewWeek(today);
  return reviewWeek(isDay(today) && today < month.from ? month.from : month.to);
}

// 지난주(오늘이 든 주의 바로 앞 주)와 '주가 끝났나'.
export const lastWeekOf = today => shiftReviewWeek(reviewWeek(today).from, -1);
export const weekOver = (week, today) => isDay(today) && today > week.to;
// 홈 [하루] 한 줄은 일요일·월요일만(설계 5절 B).
export const homeLineDay = today => isDay(today) && [0, 1].includes(seoulParts(today).weekday);
export const dayLabel = day => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))} ${WEEKDAYS[seoulParts(day).weekday]}`;

// ---- 본문 마디 ----
// 노드 지문: 종류 + 제목 단계 + 글자만(색·굵기·문단 모양은 보지 않는다 — 편집기가 저장하며 칸을 채워도 같은 값).
export function nodeText(n) {
  if (!plain(n)) return '';
  if (n.type === 'text') return String(n.text ?? '');
  return Array.isArray(n.content) ? n.content.map(nodeText).join('') : '';
}
export const nodeSig = n => noteSig(`${n?.type || ''}:${n?.type === 'heading' ? n?.attrs?.level || '' : ''}:${nodeText(n)}`);

// 저장된 본문(ed1)의 맨 위 노드 목록. 본문 서식이 없는 옛 글이면 null.
export function docContent(value) {
  const root = plain(value) && value.v === 'ed1' ? value.doc : (plain(value) && value.type === 'doc' ? value : null);
  return plain(root) && Array.isArray(root.content) ? root.content : null;
}
// 서식 없이 글자만 있는 노트(다른 길로 고쳐진 노트): 줄마다 문단 — 만든 지문과 맞지 않으면 모두 사람 글로 지켜진다.
export function textContent(raw) {
  const s = String(raw ?? '');
  if (!s.trim()) return [];
  return s.split(/\r?\n/).map(line => ({type:'paragraph', attrs:{style:'body2'}, ...(line ? {content:[{type:'text', text:line}]} : {})}));
}

// ---- 노트 metadata.review ----
// {v:1, kind:'week'|'month', from, to, made_at, final, blocks:[[키, 지문]]} + 보고서 화면이 쓰는 runs·report(review-report-data.js).
// blocks = 만든 마디의 지문. 지금 본문에서 이것에 없는 마디가 사람이 쓴 글이다. 키는 새것이 'rep', 옛 나열 노트는 'd:날짜'·'w:날짜'·'flow'·'mine'.
const SIG_RE = /^[0-9a-f]{14}$/;
const KEY_RE = /^(rep|d:\d{4}-\d{2}-\d{2}|w:\d{4}-\d{2}-\d{2}|flow|mine)$/;
export function buildReviewMeta(input) {
  if (!plain(input) || !['week', 'month'].includes(input.kind) || !isDay(input.from) || !isDay(input.to)) return null;
  const period = reviewPeriod(input.kind, input.from);
  if (period.from !== input.from || period.to !== input.to) return null;
  const out = {v:1, kind:input.kind, from:input.from, to:input.to};
  if (typeof input.made_at === 'string' && Number.isFinite(Date.parse(input.made_at))) out.made_at = new Date(input.made_at).toISOString();
  out.final = input.final === true;
  out.blocks = (Array.isArray(input.blocks) ? input.blocks : []).filter(b => Array.isArray(b) && KEY_RE.test(b[0]) && SIG_RE.test(b[1])).slice(0, 2000).map(b => [b[0], b[1]]);
  return out;
}
export function reviewOf(note) {
  const raw = plain(note?.metadata) ? note.metadata.review : null;
  return plain(raw) ? buildReviewMeta(raw) : null;
}
// 돌아보기 노트(주·달)는 보고서 화면(review-report.js)으로 열린다.
export const isReviewReport = note => !!reviewOf(note);
