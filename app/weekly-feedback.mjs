// WEEKLY-환류학습 (docs/design/weekly-draft-feedback.md 9~13절): 주간보고 제안이 점점 나아지는 환류 구조의 화면 없는 부분.
// 같은 코드를 node 시험이 그대로 부른다. 화면·네트워크 없음. 글은 업무 글이므로 로그·오류 보고에 넣지 않는다.
//
//   pickBase(자료 목록, 보고일)         → 다음 주 바탕: 보고일 앞의 최신 '주간보고 개인본', 없으면 지금처럼 최신 팀 '주간보고 확정본'
//   teamChanges(개인본 칸, 확정본 칸)    → 팀 확정본에서 내 칸 글이 바뀐 곳(참고용 '확정본에서 바뀜' 표시)
//   diffLines / diffCells / feedbackRecord → [확정] 때 처음 초안(proposed) ↔ 내 최종 개인본 줄 비교(남김·고침·뺌·더함)
//   compareTest(AI 초안 칸, 이번 주 개인본 칸) → [학습 시험] 줄마다 같음·비슷·다름·빠짐·AI만, '그대로 쓸 수 있는 줄 n/m'
//   feedbackTrend(이번 주, 지난 주들)    → 환류 보고 ① 숫자(지난 주들과 비교)
//   readExtras / mergeExtras             → 그 주 draft 의 proposed·feedback·rules 칸 모양 검사·합치기(weekly-draft-store.js 가 씀)
//   withRule* / readRules                → '주간보고 규칙' 확정 목록 고치기·지우기·더하기(20줄까지)
//   takeCandidate / dropCandidate      → 규칙 후보 [ㅇ]·[고쳐서 확정]·[×](WEEKLY-규칙합의). 폐기 줄을 다시 후보로 돌리는 길은 없다(사용자 11/13)
//   규칙 칸 모양(v2): {v:2, at, week, lines:[확정 {text, from}], candidates:[후보 {text}], retired:[폐기 {text}]}.
//   AI 초안이 보는 것은 확정(lines)뿐. 옛 모양(v 없음)의 줄은 모두 후보로 읽는다(사용자가 확인하지 않은 자동 정리 규칙).
//   learnInput(행들, 보고 주)            → 학습 재료: 보고 주 '앞' 주들의 고침 기록·규칙만(이번 주 개인본·이번 주 기록은 넣지 않음)
import {squashLine} from './weekly-lines.mjs';
import {readPicks, mergePicks} from './weekly-picks.mjs';
import {readLayout, layoutHabit} from './weekly-layout.mjs';
import {word} from './brand/brand.mjs';

export const EXTRA_KEYS = Object.freeze(['proposed', 'feedback', 'rules', 'picks', 'places', 'org_text']); // picks: S46-22 제안 [×]·받음 기록(weekly-picks.mjs), places: 아래 readPlaces, org_text: 아래 readOrgText
export const FEEDBACK_LINE_CHARS = 300;
export const FEEDBACK_LIST_MAX = 60;      // 고침·뺌·더함 목록마다(넘으면 숫자만 맞고 줄은 앞 60개)
export const PROPOSED_CELLS_MAX = 200;
export const RULES_MAX = 20;            // 확정 규칙
export const CANDIDATES_MAX = 20;       // 후보(넘으면 오래된 것부터, 서버 WL_CANDIDATES_MAX 와 같음)
export const RETIRED_MAX = 40;          // 폐기(서버 WL_RETIRED_MAX 와 같음)
export const RULE_CHARS = 120;
export const SUGGESTIONS_MAX = 4;       // 입력창 1~3 + 재료·흐름(서버 WL_SUGGESTIONS 와 같음)
export const CELL_STATS_MAX = 120;      // 고침 기록의 칸별 숫자(입력창 모양 제안 재료)
// 개선 제안 분류(서버 weekly-learn.ts SUGGESTION_AREAS 와 같음). 꼬리표는 쉬운 말(WEEKLY-개발후보연결 3·5): input = 한글 파일 상자 칸 모양·칸 구성,
// material = AI가 읽는 자료, flow = 화면·버튼 순서.
export const SUGGESTION_AREA = Object.freeze({input:'입력 화면', material:'AI 자료', flow:'일 순서'});
export const SUGGESTION_HOW_MAX = 120; // '어떻게' 엷은 줄(서버 WL_HOW_CHARS 와 같음)
export const EXTRA_MAX_BYTES = 60000;     // 칸 하나 상한(draft 전체 200 KiB 안에서)
export const LEARN_WEEKS = 4;             // 학습 재료로 보는 지난 주 수
export const SIMILAR = 0.75;              // 이 이상이면 '비슷'(그대로 쓸 수 있는 줄로 셈)
export const PAIR = 0.4;                  // 이 이상이면 같은 줄을 고친 것('고침'·'다름'), 아래면 뺀 줄 + 새 줄

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SECTIONS = ['summary', 'orgs', 'sites'];
export const SECTION_LABEL = Object.freeze({summary:'요약', orgs:word('산하조직'), sites:word('투쟁 사업장')});
const bytes = v => new TextEncoder().encode(JSON.stringify(v)).length;
const line = s => [...String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, FEEDBACK_LINE_CHARS).join('');
const at40 = v => (typeof v === 'string' && v.length <= 40 ? v : '');
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const cellIdOf = (section, key, n) => `${section}\u0000${key}\u0000${n}`;
const parseId = id => { const [section, key, n] = String(id).split('\u0000'); return {section, key, n:Number(n)}; };
export const whereOf = id => { const {section, key, n} = parseId(id); return `${SECTION_LABEL[section] ?? section} · ${String(key).replace('›', ' › ')}${n ? ` (${n + 1}번째)` : ''}`; };

// ---- 바탕 고르기 ----
// personal·confirmed: 자료실 행 [{id, title, file_name, document_date, created_at}] (최신순이 아니어도 됨). day: 이번 초안의 보고일(YYYY-MM-DD).
// 개인본은 보고일 '앞'(document_date < day, 날짜가 없으면 올린 날 < day)인 것만 — 이번 주 개인본은 바탕이 아니다(학습 시험에서 답을 보지 않게).
const dayOf = d => (DAY.test(String(d?.document_date ?? '')) ? d.document_date : String(d?.created_at ?? '').slice(0, 10));
const newest = list => [...list].sort((a, b) => (dayOf(b) > dayOf(a) ? 1 : dayOf(b) < dayOf(a) ? -1 : String(b.created_at ?? '') > String(a.created_at ?? '') ? 1 : -1))[0] ?? null;
export function pickBase({personal = [], confirmed = []} = {}, day = '') {
  const mine = newest((personal ?? []).filter(d => d && d.id && (!DAY.test(day) || dayOf(d) < day)));
  if (mine) return {doc:mine, from:'personal', team:newest((confirmed ?? []).filter(d => d && d.id)) };
  const team = newest((confirmed ?? []).filter(d => d && d.id));
  return team ? {doc:team, from:'confirmed', team:null} : null;
}
// 팀 확정본이 개인본보다 나중 것일 때만 '확정본에서 바뀜'을 본다(앞선 확정본은 이미 개인본에 들어 있던 것).
export const teamIsNewer = (personal, team) => !!personal && !!team && (dayOf(team) > dayOf(personal) || (dayOf(team) === dayOf(personal) && String(team.created_at ?? '') > String(personal.created_at ?? '')));

// ---- 칸 ----
// cells: Map(cellId → 줄 배열) 또는 [{section, key, n, lines}] → Map. 빈 줄은 뺀다.
export function toCells(cells) {
  const out = new Map();
  const put = (id, lines) => { const clean = (Array.isArray(lines) ? lines : []).map(line).filter(Boolean); out.set(id, clean); };
  if (cells instanceof Map) for (const [id, lines] of cells) put(id, lines);
  else for (const c of Array.isArray(cells) ? cells : []) if (c && SECTIONS.includes(c.section) && typeof c.key === 'string' && Number.isInteger(c.n) && c.n >= 0) put(cellIdOf(c.section, c.key, c.n), c.lines);
  return out;
}
export const cellList = cells => [...toCells(cells)].slice(0, PROPOSED_CELLS_MAX).map(([id, lines]) => { const {section, key, n} = parseId(id); return {section, key, n, lines}; });

// 개인본 칸 ↔ 팀 확정본 칸: 확정본에 같은 칸이 있고 글이 다를 때만(정리한 글자로 비교) → Map(cellId → 확정본 줄).
export function teamChanges(personal, team) {
  const mine = toCells(personal), theirs = toCells(team), out = new Map();
  const flat = lines => lines.map(squashLine).filter(Boolean).join('\n');
  for (const [id, lines] of theirs) if (mine.has(id) && flat(mine.get(id)) !== flat(lines)) out.set(id, lines);
  return out;
}

// ---- 줄 비교 ----
const grams = s => { const k = squashLine(s), out = new Map(); if ([...k].length < 2) { if (k) out.set(k, 1); return out; } const c = [...k]; for (let i = 0; i < c.length - 1; i++) { const g = c[i] + c[i + 1]; out.set(g, (out.get(g) ?? 0) + 1); } return out; };
// 두 줄이 얼마나 같은가(0~1, 글자 두 개씩 묶음의 Dice). 공백·문장부호는 보지 않는다.
export function similarity(a, b) {
  const x = grams(a), y = grams(b);
  if (!x.size || !y.size) return 0;
  let both = 0, nx = 0, ny = 0;
  for (const v of x.values()) nx += v;
  for (const v of y.values()) ny += v;
  for (const [g, v] of x) both += Math.min(v, y.get(g) ?? 0);
  return (2 * both) / (nx + ny);
}
// before(초안 줄) → after(최종 줄): 정리한 글자가 같으면 kept, 비슷한 짝(PAIR 이상, 높은 것부터)은 changed, 남은 초안 줄은 dropped, 남은 최종 줄은 added.
export function diffLines(before = [], after = []) {
  const b = before.map(line).filter(Boolean), a = after.map(line).filter(Boolean);
  const usedA = new Set(), usedB = new Set(), kept = [];
  const keptOrder = []; // 남긴 줄마다 최종본에서의 자리(초안 차례대로)
  b.forEach((x, i) => { const k = squashLine(x); const j = a.findIndex((y, jj) => !usedA.has(jj) && squashLine(y) === k); if (j >= 0) { usedA.add(j); usedB.add(i); kept.push(a[j]); keptOrder.push(j); } });
  const pairs = [];
  b.forEach((x, i) => { if (usedB.has(i)) return; a.forEach((y, j) => { if (usedA.has(j)) return; const score = similarity(x, y); if (score >= PAIR) pairs.push({i, j, score}); }); });
  pairs.sort((p, q) => q.score - p.score || p.i - q.i || p.j - q.j);
  const changed = [];
  for (const p of pairs) if (!usedB.has(p.i) && !usedA.has(p.j)) { usedB.add(p.i); usedA.add(p.j); changed.push({before:b[p.i], after:a[p.j], score:Math.round(p.score * 100) / 100, i:p.i}); }
  changed.sort((p, q) => p.i - q.i);
  // S53-16 WEEKLY-환류정교화: 고친 '꼴'(글 없이 숫자) — 순서(남긴 줄 가운데 자리가 바뀐 줄 수 = 남긴 줄 − 가장 긴 같은 차례)·다듬기(닮음 SIMILAR 이상인 고침 = 표현만 손봄).
  return {kept, changed:changed.map(({i, ...rest}) => rest), dropped:b.filter((_, i) => !usedB.has(i)), added:a.filter((_, j) => !usedA.has(j)),
    moved:keptOrder.length - longestRun(keptOrder), reworded:changed.filter(c => c.score >= SIMILAR).length};
}
// 늘어나는 차례의 가장 긴 길이(남긴 줄이 최종본에서 놓인 자리 차례). 길지 않은 칸이라 단순하게.
function longestRun(xs) {
  const tails = [];
  for (const x of xs) { let lo = 0, hi = tails.length; while (lo < hi) { const m = (lo + hi) >> 1; if (tails[m] < x) lo = m + 1; else hi = m; } tails[lo] = x; }
  return tails.length;
}
// 칸 단위로 비교해 모은다. 초안에만 있는 칸은 뺀 줄, 최종에만 있는 칸은 새 줄.
export function diffCells(proposed, final) {
  const p = toCells(proposed), f = toCells(final), out = {kept:0, changed:[], dropped:[], added:[], proposed:0, final:0, moved:0, reworded:0, cells:[]};
  for (const id of [...new Set([...p.keys(), ...f.keys()])]) {
    const before = p.get(id) ?? [], after = f.get(id) ?? [], d = diffLines(before, after), where = whereOf(id);
    out.proposed += before.length; out.final += after.length; out.kept += d.kept.length; out.moved += d.moved; out.reworded += d.reworded;
    // 칸마다 숫자만(글 없음): 매번 비워 두는 칸·늘 손으로 다시 쓰는 칸·늘 지우는 줄을 환류 보고가 여러 주에 걸쳐 센다.
    out.cells.push({where, proposed:before.length, final:after.length, kept:d.kept.length, changed:d.changed.length, dropped:d.dropped.length, added:d.added.length, moved:d.moved, reworded:d.reworded});
    for (const c of d.changed) out.changed.push({where, before:c.before, after:c.after});
    for (const t of d.dropped) out.dropped.push({where, text:t});
    for (const t of d.added) out.added.push({where, text:t});
  }
  return out;
}
// [확정] 때 서버(그 주 행의 draft.feedback)에 남길 기록. 사람이 확정한 최종 글만 '배울 값'이다.
// from: 'confirm'(앱 [확정]) | 'library'(자료실에 올린 개인 확정본 — 앱 밖에서 손으로 다듬은 판, doc = 그 자료 id) | 'test'.
export function feedbackRecord({week, at, proposed, final, from = 'confirm', doc = '', layout = null}) {
  const d = diffCells(proposed, final);
  const counts = {kept:d.kept, changed:d.changed.length, dropped:d.dropped.length, added:d.added.length, proposed:d.proposed, final:d.final, moved:d.moved, reworded:d.reworded};
  const trim = list => list.slice(0, FEEDBACK_LIST_MAX);
  return readFeedback({at, week, from, ...(doc ? {doc} : {}), ...(layout ? {layout} : {}), counts, cells:d.cells.slice(0, CELL_STATS_MAX), changed:trim(d.changed), dropped:trim(d.dropped), added:trim(d.added)});
}
// S53-16 WEEKLY-환류정교화: 자료실의 개인 확정본(그 주 최종)이 앱 [확정] 뒤에 한글에서 더 다듬어 올린 판이면, 그 판을 '최종'으로 고침 기록을 다시 만든다.
// 같은 주 처음 초안(proposed)이 있어야 하고, 이미 그 자료로 만든 기록이면 그대로(null). 글은 그 주 행(owner 전용)에만, 로그 없음.
// extras: 그 주 draft 의 readExtras, final: 그 개인 확정본에서 뽑은 칸 글(Map). 새 기록 또는 null.
export function libraryFeedback({extras, week, at, final, doc, layout = null}) {
  const proposed = extras?.proposed, had = extras?.feedback;
  if (!proposed?.cells?.length || !doc || !(final instanceof Map ? final.size : Array.isArray(final) && final.length)) return null;
  if (had?.from === 'library' && had.doc === String(doc)) return null;
  const next = feedbackRecord({week, at, proposed:proposed.cells, final, from:'library', doc:String(doc), layout});
  if (!next) return null;
  // 앞 기록의 환류 보고(review — 규칙 후보·개선 제안과 그 답)는 잃지 않는다(정리는 다음 보고 때 새 숫자로).
  return had?.review ? {...next, review:had.review} : next;
}
// 초안 줄 가운데 그대로 남은 비율(0~100, 초안 줄이 없으면 null).
export const keptRate = counts => (counts && counts.proposed > 0 ? Math.round((counts.kept / counts.proposed) * 100) : null);
// 환류 보고 ①: 이번 주 숫자 + 지난 주들(오래된 것부터 최대 LEARN_WEEKS) 남김 비율.
export function feedbackTrend(current, previous = []) {
  const now = readFeedback(current);
  if (!now) return null;
  const prev = previous.map(readFeedback).filter(f => f && f.week < now.week).sort((a, b) => (a.week < b.week ? -1 : 1)).slice(-LEARN_WEEKS)
    .map(f => ({week:f.week, rate:keptRate(f.counts)}));
  const rate = keptRate(now.counts), known = prev.filter(p => p.rate != null);
  const avg = known.length ? Math.round(known.reduce((n, p) => n + p.rate, 0) / known.length) : null;
  return {counts:now.counts, rate, prev, avg, better:rate != null && avg != null ? rate - avg : null};
}

// ---- 학습 시험 ----
// AI 초안 칸 ↔ 이번 주 개인본 칸. 줄마다: same(같음) · similar(비슷, SIMILAR 이상) · differ(다름, 짝은 있으나 많이 고침) · ai_only(AI만, 개인본에 없음) · missing(빠짐, AI가 못 씀).
// usable = 같음 + 비슷, total = 개인본 줄 수.
export function compareTest(ai, mine) {
  const a = toCells(ai), m = toCells(mine), rows = [];
  let usable = 0, total = 0;
  for (const id of [...new Set([...m.keys(), ...a.keys()])]) {
    const d = diffLines(a.get(id) ?? [], m.get(id) ?? []), where = whereOf(id);
    total += (m.get(id) ?? []).length;
    for (const t of d.kept) { rows.push({where, status:'same', ai:t, mine:t}); usable++; }
    for (const c of d.changed) { const status = c.score >= SIMILAR ? 'similar' : 'differ'; if (status === 'similar') usable++; rows.push({where, status, ai:c.before, mine:c.after}); }
    for (const t of d.added) rows.push({where, status:'missing', ai:'', mine:t});
    for (const t of d.dropped) rows.push({where, status:'ai_only', ai:t, mine:''});
  }
  return {rows, usable, total, pct:total ? Math.round((usable / total) * 100) : 0};
}
export const TEST_STATUS = Object.freeze({same:'같음', similar:'비슷', differ:'다름', missing:'빠짐', ai_only:'AI만'});

// ---- 학습 재료 ----
// rows: 요청 표 행 [{week_start, draft}] (서버에서 읽은 것). week: 초안을 만드는 주(월요일).
// 보고 주 '앞' 주의 고침 기록만(최근 LEARN_WEEKS개), 규칙은 앞 주들 가운데 가장 나중 것. 이번 주 행은 아무것도 쓰지 않는다(학습 시험이 답을 보지 않게).
export function learnInput(rows, week) {
  const before = (Array.isArray(rows) ? rows : []).filter(r => r && DAY.test(String(r.week_start)) && r.week_start < week).sort((x, y) => (x.week_start < y.week_start ? 1 : -1));
  const feedback = before.map(r => readFeedback(r.draft?.feedback)).filter(Boolean).slice(0, LEARN_WEEKS);
  const rules = before.map(r => readRules(r.draft?.rules)).find(Boolean) ?? null;
  return {feedback, rules, weeks:feedback.length};
}

// ---- 칸 모양(서버 draft 안) ----
const cleanCells = list => cellList(Array.isArray(list) ? list : []);
export function readProposed(raw) {
  if (!isObj(raw) || !at40(raw.at)) return null;
  const out = {at:raw.at, cells:cleanCells(raw.cells)};
  if (isObj(raw.base)) out.base = {from:raw.base.from === 'personal' ? 'personal' : raw.base.from === 'file' ? 'file' : 'confirmed', ...(typeof raw.base.document_id === 'string' && raw.base.document_id.length <= 64 ? {document_id:raw.base.document_id} : {})};
  if (raw.ai === true) out.ai = true;
  return bytes(out) > EXTRA_MAX_BYTES ? null : out;
}
const cleanPairs = list => (Array.isArray(list) ? list : []).slice(0, FEEDBACK_LIST_MAX).map(c => (isObj(c) ? {where:line(c.where).slice(0, 80), before:line(c.before), after:line(c.after)} : null)).filter(c => c && c.before && c.after);
const cleanTexts = list => (Array.isArray(list) ? list : []).slice(0, FEEDBACK_LIST_MAX).map(c => (isObj(c) ? {where:line(c.where).slice(0, 80), text:line(c.text)} : null)).filter(c => c && c.text);
const count = v => (Number.isInteger(v) && v >= 0 && v < 100000 ? v : 0);
const shapeCounts = c => ({...(Number.isInteger(c.moved) && c.moved > 0 ? {moved:count(c.moved)} : {}), ...(Number.isInteger(c.reworded) && c.reworded > 0 ? {reworded:count(c.reworded)} : {})}); // S53-16 꼴(순서·다듬기), 0이면 칸 없음
const cleanStats = list => (Array.isArray(list) ? list : []).slice(0, CELL_STATS_MAX).map(c => (isObj(c) && line(c.where) ? {where:line(c.where).slice(0, 80), proposed:count(c.proposed), final:count(c.final), kept:count(c.kept), changed:count(c.changed), dropped:count(c.dropped), added:count(c.added), ...shapeCounts(c)} : null)).filter(Boolean);
export function readReview(raw) {
  if (!isObj(raw) || !at40(raw.at)) return null;
  const candidates = (Array.isArray(raw.candidates) ? raw.candidates : []).map(t => line(t).slice(0, RULE_CHARS)).filter(Boolean).slice(0, 10);
  const suggestions = (Array.isArray(raw.suggestions) ? raw.suggestions : []).slice(0, SUGGESTIONS_MAX).map((s, i) => (isObj(s) && line(s.text) ? {id:typeof s.id === 'string' && /^s[1-4]$/.test(s.id) ? s.id : `s${i + 1}`, ...(Object.hasOwn(SUGGESTION_AREA, s.area) ? {area:s.area} : {}), text:line(s.text).slice(0, 200), ...(line(s.how) ? {how:line(s.how).slice(0, SUGGESTION_HOW_MAX)} : {}), ...(s.answer === 'yes' || s.answer === 'no' ? {answer:s.answer} : {}),
    ...(s.answer === 'yes' && line(s.before) ? {before:line(s.before).slice(0, 200)} : {}), ...(s.answer === 'no' && line(s.why) ? {why:line(s.why).slice(0, 100)} : {}),
    ...(s.answer === 'yes' && madeOf(s.made) ? {made:madeOf(s.made)} : {}), ...(at40(s.sent) ? {sent:s.sent} : {})} : null)).filter(Boolean);
  return {at:raw.at, candidates, suggestions, ...(raw.ai === false ? {ai:false} : {})};
}
export function readFeedback(raw) {
  if (!isObj(raw) || !at40(raw.at) || !DAY.test(String(raw.week ?? ''))) return null;
  const c = isObj(raw.counts) ? raw.counts : {};
  const from = raw.from === 'test' ? 'test' : raw.from === 'library' ? 'library' : 'confirm';
  const out = {at:raw.at, week:raw.week, from, ...(from === 'library' && typeof raw.doc === 'string' && /^[^\u0000-\u001f]{1,200}$/.test(raw.doc) ? {doc:raw.doc} : {}),
    counts:{kept:count(c.kept), changed:count(c.changed), dropped:count(c.dropped), added:count(c.added), proposed:count(c.proposed), final:count(c.final), ...shapeCounts(c)},
    changed:cleanPairs(raw.changed), dropped:cleanTexts(raw.dropped), added:cleanTexts(raw.added)};
  const stats = cleanStats(raw.cells);
  if (stats.length) out.cells = stats;
  const review = readReview(raw.review);
  if (review) out.review = review;
  // WEEKLY-자동화 ②(사용자 결정 3): Web2 판 ↔ 고친 판 모양(빈 줄·줄머리·들여쓰기) 숫자. 글 없음, weekly-layout.mjs 모양 검사.
  const layout = readLayout(raw.layout);
  if (layout) out.layout = layout;
  return bytes(out) > EXTRA_MAX_BYTES ? null : out;
}
// 따를 한글 파일 모양: 보고 주 '앞' 주들의 고침 기록(최근 LEARN_WEEKS개, learnInput 과 같은 범위)의 layout 에서 되풀이된 것만(weekly-layout.mjs layoutHabit).
export const layoutInput = (rows, week) => layoutHabit(learnInput(rows, week).feedback.map(f => f.layout));
// 규칙 칸 읽기(항상 v2 모양으로 돌려줌). 같은 줄은 확정 → 폐기 → 후보 순으로 하나만.
export function readRules(raw) {
  if (!isObj(raw) || !at40(raw.at)) return null;
  const v2 = raw.v === 2, seen = new Set();
  const textOf = r => line(isObj(r) ? r.text : r).slice(0, RULE_CHARS);
  const fresh = t => { const k = squashLine(t); if (!t || seen.has(k)) return false; seen.add(k); return true; };
  const lines = [], retired = [], candidates = [];
  if (v2) for (const r of Array.isArray(raw.lines) ? raw.lines : []) { const text = textOf(r); if (lines.length < RULES_MAX && fresh(text)) lines.push({text, from:isObj(r) && (r.from === 'edited' || r.from === 'added') ? r.from : 'auto'}); }
  if (v2) for (const r of Array.isArray(raw.retired) ? raw.retired : []) { const text = textOf(r); if (retired.length < RETIRED_MAX && fresh(text)) retired.push({text}); }
  const pool = v2 ? raw.candidates : raw.lines;
  for (const r of Array.isArray(pool) ? pool : []) { const text = textOf(r); if (fresh(text)) candidates.push({text}); }
  return {v:2, at:raw.at, ...(DAY.test(String(raw.week ?? '')) ? {week:raw.week} : {}), lines, candidates:candidates.slice(-CANDIDATES_MAX), retired};
}
export function readExtras(draft) {
  const out = {};
  if (!isObj(draft)) return out;
  const p = readProposed(draft.proposed), f = readFeedback(draft.feedback), r = readRules(draft.rules);
  if (p) out.proposed = p;
  if (f) out.feedback = f;
  if (r) out.rules = r;
  const k = readPicks(draft.picks);
  if (k) out.picks = k;
  const pl = readPlaces(draft.places);
  if (pl) out.places = pl;
  const ot = readOrgText(draft.org_text);
  if (ot) out.org_text = ot;
  return out;
}
// 조직 보고 줄을 [요약|원문] 가운데 무엇으로 쓰나(요청 4728, 2026-12-18) — 그 주 draft 칸(서버). 글은 담지 않고 '원문을 쓴다'는 표시만 둔다(기록을 고치면 따라감).
//   org_text = {at, all: 그 주 전체(참 = 원문), lines: {'<조직 기록 id>': 'full'|'short'}(전체와 다르게 고른 줄만)}.
//   그 주에 없으면 가장 가까운 지난주 값을 이어 쓴다(weekly-draft-store.js readOrgTextFor). 어느 글로 보일지는 record-window-model.mjs(wantsWhole) 한 곳.
export const ORG_TEXT_LINES_MAX = 300;
const ORG_TEXT_KEY = /^[A-Za-z0-9_-]{1,64}$/;
export function readOrgText(raw) {
  if (!isObj(raw) || typeof raw.all !== 'boolean') return null;
  const lines = {};
  for (const [k, v] of Object.entries(isObj(raw.lines) ? raw.lines : {}).slice(-ORG_TEXT_LINES_MAX)) if (ORG_TEXT_KEY.test(k) && (v === 'full' || v === 'short') && (v === 'full') !== raw.all) lines[k] = v;
  return {at: typeof raw.at === 'string' ? raw.at.slice(0, 40) : '', all: raw.all, lines};
}
// 고르기 한 번. change = {all: 참|거짓}(그 주 전체 — 줄마다 고른 것은 비움) | {key, whole: 참|거짓}(그 줄만).
export function withOrgText(orgText, change, at) {
  const was = readOrgText(orgText) ?? {at: '', all: false, lines: {}};
  if (typeof change?.all === 'boolean') return readOrgText({at: stamp(was.at, at), all: change.all, lines: {}});
  const {[change.key]: _old, ...rest} = was.lines;
  return readOrgText({at: stamp(was.at, at), all: was.all, lines: {...rest, [change.key]: change.whole ? 'full' : 'short'}});
}
// WEEKLY-사업영역묶음 ①-b(시안 docs/design/mockups/weekly-tidy.html ②): 양식(지난주 확정본)에 자리가 없는 내 사업영역을 한 번 고른 자리.
//   places = {at, map:{'<사업영역 이름>': {area:'양식 첫 칸 이름', task:'양식 둘째 칸 이름'} | {area:'', task:''}(= 새 줄로 둠)}}.
//   그 주 draft 칸(서버) — 다음 주는 가장 가까운 지난주 값을 이어 쓴다(weekly-draft-store.js readCarriedPlaces). 칸마다 더 나중(at)의 것.
export const PLACES_MAX = 40, PLACE_NAME_CHARS = 60;
const placeName = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
export function readPlaces(raw) {
  if (!isObj(raw) || !isObj(raw.map)) return null;
  const map = {};
  for (const [k, v] of Object.entries(raw.map).slice(0, PLACES_MAX)) {
    const key = placeName(k), area = placeName(v?.area), task = placeName(v?.task), into = placeName(v?.into);
    if (!key || [...key].length > PLACE_NAME_CHARS || [...area].length > PLACE_NAME_CHARS || [...task].length > PLACE_NAME_CHARS || [...into].length > PLACE_NAME_CHARS || !isObj(v)) continue;
    if (!!area !== !!task) continue; // 자리는 두 이름 모두, '새 줄로 둠'은 둘 다 빈칸
    // S67-30(weekly-area-layout.mjs): hide = 주간보고에서 뺀 칸, into = 다른 사업영역 칸 안으로 넣음(둘 중 하나, 고른 자리는 그대로 둔다).
    map[key] = {area, task, ...(v.hide === true ? {hide: true} : into && into !== key ? {into} : {})};
  }
  if (!Object.keys(map).length) return null;
  return {at:typeof raw.at === 'string' ? raw.at : '', map};
}
// 고른 자리 하나를 바꾼 places(at = 지금).
export function withPlace(places, name, place, at) {
  const map = {...(readPlaces(places)?.map ?? {})}, key = placeName(name);
  if (!key) return readPlaces(places);
  map[key] = {area:placeName(place?.area), task:placeName(place?.task)};
  return readPlaces({at, map});
}
// S67-30: 한 사업영역의 주간보고 모양 바꾸기 — change = {hide:true} | {into:'이름'} | {}(다시 넣기·따로 두기 = 표시만 지움). 고른 자리(area·task)는 그대로.
export function withAreaChange(places, name, change, at) {
  const map = {...(readPlaces(places)?.map ?? {})}, key = placeName(name);
  if (!key) return readPlaces(places);
  const was = map[key] ?? {area: '', task: ''};
  map[key] = {area: was.area, task: was.task, ...(change?.hide === true ? {hide: true} : placeName(change?.into) ? {into: placeName(change.into)} : {})};
  return readPlaces({at, map});
}
// 칸마다 더 나중(at)의 것(같으면 앞). 없는 쪽은 무시.
export function mergeExtras(a = {}, b = {}) {
  const out = {};
  for (const key of EXTRA_KEYS) {
    const x = a?.[key], y = b?.[key];
    if (key === 'picks') { const m = mergePicks(x, y); if (m) out.picks = m; continue; } // 제안 표시는 열쇠마다 합친다(두 기기가 서로 다른 것을 빼도 둘 다 남게)
    const tx = Date.parse(x?.at ?? ''), ty = Date.parse(y?.at ?? '');
    const pick = !x ? y : !y ? x : Number.isFinite(ty) && !(Number.isFinite(tx) && tx >= ty) ? y : x;
    if (pick) out[key] = pick;
  }
  return out;
}

// ---- 규칙 목록 고치기(확정·후보·폐기) ----
// 사람이 직접 더하거나 고친 줄, 후보에 [ㅇ]한 줄은 확정이다. 확정 줄 [지우기]는 폐기로 옮긴다(AI가 같은 후보를 다시 내지 않게).
const ruleBase = rules => readRules(rules) ?? {v:2, at:'', lines:[], candidates:[], retired:[]};
// 고친 시각은 늘 앞 시각보다 뒤(기기 시계가 늦거나 같아도 합칠 때 더 나중 것으로 잡히게, mergeExtras).
const stamp = (prev, at) => { const p = Date.parse(prev ?? ''), a = Date.parse(at ?? ''); return Number.isFinite(p) && !(Number.isFinite(a) && a > p) ? new Date(p + 1).toISOString() : at; };
const tooMany = () => Object.assign(new Error(`확정 규칙은 ${RULES_MAX}줄까지예요.`), {code:'too_many'});
const notKey = key => x => squashLine(x.text) !== key;
export function withRuleText(rules, i, text, at) {
  const r = ruleBase(rules), t = line(text).slice(0, RULE_CHARS);
  if (!r.lines[i]) return r;
  if (!t) return withoutRule(rules, i, at);
  const k = squashLine(t), lines = r.lines.map((x, j) => (j === i ? {text:t, from:'edited'} : x));
  return readRules({...r, at:stamp(r.at, at), lines, candidates:r.candidates.filter(notKey(k)), retired:r.retired.filter(notKey(k))});
}
export function withoutRule(rules, i, at) {
  const r = ruleBase(rules), gone = r.lines[i];
  if (!gone) return r;
  return readRules({...r, at:stamp(r.at, at), lines:r.lines.filter((_, j) => j !== i), retired:[{text:gone.text}, ...r.retired]});
}
export function withRule(rules, text, at) {
  const r = ruleBase(rules), t = line(text).slice(0, RULE_CHARS);
  if (!t) return r;
  const k = squashLine(t);
  if (r.lines.some(x => squashLine(x.text) === k)) return r;
  if (r.lines.length >= RULES_MAX) throw tooMany();
  return readRules({...r, at:stamp(r.at, at), lines:[...r.lines, {text:t, from:'added'}], candidates:r.candidates.filter(notKey(k)), retired:r.retired.filter(notKey(k))});
}
// 후보 [ㅇ](text 없음 → 그대로 확정) · [고쳐서 확정](text → 고친 글로 확정). key 는 후보 글(공백 무시로 찾음). 없는 후보면 그대로.
export function takeCandidate(rules, key, at, text = null) {
  const r = ruleBase(rules), k = squashLine(line(key)), found = r.candidates.find(x => squashLine(x.text) === k);
  if (!found) return r;
  const t = text == null ? found.text : line(text).slice(0, RULE_CHARS);
  if (!t) return r;
  const k2 = squashLine(t), same = r.lines.some(x => squashLine(x.text) === k2);
  if (!same && r.lines.length >= RULES_MAX) throw tooMany();
  const lines = same ? r.lines : [...r.lines, {text:t, from:k2 === k ? 'auto' : 'edited'}];
  return readRules({...r, at:stamp(r.at, at), lines, candidates:r.candidates.filter(x => ![k, k2].includes(squashLine(x.text))), retired:r.retired.filter(notKey(k2))});
}
// 후보 [×] → 폐기.
export function dropCandidate(rules, key, at) {
  const r = ruleBase(rules), k = squashLine(line(key)), found = r.candidates.find(x => squashLine(x.text) === k);
  if (!found) return r;
  return readRules({...r, at:stamp(r.at, at), candidates:r.candidates.filter(notKey(k)), retired:[{text:found.text}, ...r.retired]});
}
// 폐기 줄 [다시 후보로]는 없앴다(사용자 11/13 19:03 — 뺀 규칙 접힘·처리 코드째 삭제). 폐기 줄(retired) 데이터는 서버에 그대로 둔다.
// WEEKLY-개발후보연결(S48-49): sent = 서버(document-actions dev-inbox)가 그 제안을 'Web2 요청함' 문서에 더한 시각. 서버만 쓰고 화면은 읽은 그대로 다시 실어 보낸다
//   (같은 제안은 한 번만 — 답을 바꿔도 지우지 않음).
// WEEKLY-개발후보CC(S48-43): [만들기]로 보낸 제안이 실제로 만들어지면 그 PR 번호(made, 양의 정수)를 그 제안에 둔다. 글은 없고 번호만.
//   쓰는 쪽은 서버(docs/design/weekly-draft-feedback.md 25.3 — 요청함 '→ 대조: 완료 #NNN' 줄을 서버가 읽어 남김, 정지 지점)이고 화면은 읽기만 한다.
//   'yes' 답에만 붙고, [빼기]로 바꾸면 지운다.
export const madeOf = v => (Number.isInteger(v) && v > 0 && v < 1e6 ? v : null);
// 답한 제안 줄 끝 작은 상태 글: '만들기로 보냄' · '수정해서 만들기로 보냄' (+ ' · 만듦 #NNN') | '뺌 — 이유'.
export function answerState(s) {
  if (s?.answer === 'yes') return `${s.before ? '수정해서 만들기로 보냄' : '만들기로 보냄'}${madeOf(s.made) ? ` · 만듦 #${s.made}` : ''}`;
  if (s?.answer === 'no') return `뺌${s.why ? ` — ${s.why}` : ''}`;
  return '';
}
// 환류 보고 개선 제안 하나에 답(WEEKLY-환류전칸 ⑤): 'yes'([넣기], text 를 주면 [고쳐서 넣기] — 고친 글이 text, 원래 글은 before) | 'no'([빼기], why = 이유 한 줄, 안 써도 됨).
export function withAnswer(feedback, id, answer, {text = '', why = ''} = {}) {
  const f = readFeedback(feedback);
  if (!f?.review) return f;
  const put = s => {
    const {before: _b, why: _w, ...keep} = s, {made: _m, ...plain} = keep, rest = answer === 'yes' ? keep : plain, fixed = answer === 'yes' ? line(text).slice(0, 200) : '';
    if (answer === 'yes') return fixed && fixed !== s.text ? {...rest, answer, text:fixed, before:s.before ?? s.text} : {...rest, answer, ...(s.before ? {before:s.before} : {})};
    return {...rest, answer, ...(line(why) ? {why:line(why)} : {})};
  };
  return readFeedback({...f, review:{...f.review, suggestions:f.review.suggestions.map(s => (s.id === id ? put(s) : s))}});
}
