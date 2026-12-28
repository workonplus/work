// ORGNOW ④ (요청 #4511): 조직 상세 맨 위 '지금' 문단의 판정·재료 지문 규칙(순수 함수, 화면·네트워크 없음).
// 설계 docs/design/org-now-summary.md 2-3~2-5절, 고른 안 docs/design/approved/org-now.md.
// 재료 지문(now_key)은 서버 supabase/functions/ai-assist/org-now.ts orgNowKey와 같은 규칙이다 — 같은 입력에서 같은 값을 내는지
// tests/fixtures/org-now-key-cases.json 한 자료로 양쪽을 같은 시험에 묶는다(tests/org-now-model.test.mjs, 서버 쪽 시험).
// 그리는 곳은 org-now-ui.js 하나(한 칸 한 renderer).
import {daySpan} from './business-area-model.mjs'; // LOOK-다섯가지 ②: 기간 적는 법 하나

export const ORG_NOW_KEY_VERSION = 'v1';
export const ORG_NOW_ORG_DAILY = 6;       // 같은 조직 하루 다시 만들기 횟수(Q3, 서버 ORG_NOW_ORG_DAILY와 같음)
export const ORG_NOW_QUIET_MS = 3000;     // 기록 저장 뒤 조용해야 하는 시간(설계 2-4절)
export const ORG_NOW_MAX_UPDATES = 60;    // 지문용 읽기 상한(서버와 같음)
export const ORG_NOW_MAX_LINKED = 30;
export const ORG_NOW_MAX_PROMISES = 20;
export const ORG_NOW_IN_CHUNK = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isUuid = v => typeof v === 'string' && UUID.test(v);
export const validDay = d => typeof d === 'string' && DAY.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

// ---- 재료 지문 ------------------------------------------------------------------------------------------------
const chars = s => [...s].length;
const ms = v => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0; };
const lid = v => String(v ?? '').toLowerCase();
export function fnv36(s) {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
const part = (tag, entries) => `${tag}${entries.length}-${fnv36([...entries].sort().join('|'))}`;

export function orgNowKey(input) {
  const updates = input.updates.map(u => `${lid(u.id)}@${(ms(u.updated_at) || ms(u.created_at) || ms(u.occurred_at)).toString(36)}#${typeof u.raw_text === 'string' ? chars(u.raw_text) : 0}`);
  const links = input.links.map(l => `${lid(l.id)}@${Math.max(ms(l.created_at), ms(l.note_updated_at)).toString(36)}`);
  const promises = input.promises.map(p => `${lid(p.id)}@${ms(p.updated_at).toString(36)}`);
  const dispute = input.dispute ? lid(input.dispute.id) : '';
  const passed = Number.isInteger(input.passed) && input.passed > 0 ? input.passed : 0;
  return [ORG_NOW_KEY_VERSION, part('u', updates), part('l', links), part('c', promises), `d${dispute ? fnv36(dispute) : '0'}`, `p${passed}`].join('.');
}

// 저장된 '다음 일정' 중 오늘이 지난 것의 수(서버 passedCount와 같음).
export function passedCount(parts, today) {
  const next = parts && typeof parts === 'object' && Array.isArray(parts.next) ? parts.next : [];
  return next.filter(n => n && typeof n === 'object' && validDay(n.day) && n.day < today).length;
}

// 하루 횟수: 저장 행의 now_day가 오늘이면 now_count, 아니면 0(서버 countToday와 같음).
export const countToday = (row, today) => row && row.now_day === today && Number.isInteger(row.now_count) && row.now_count > 0 ? row.now_count : 0;

// ---- 읽은 줄 거르기(서버 runOrgNow의 거르기와 같은 규칙, 지문이 같은 값을 내려면 같은 줄을 세야 한다) ----------------------
export function keepUpdates(rows, orgId) {
  return (Array.isArray(rows) ? rows : []).filter(u => isUuid(u?.id) && lid(u.organization_id) === lid(orgId));
}
export function keepLinks(rows, workspaceId, orgId) {
  return (Array.isArray(rows) ? rows : []).filter(l => isUuid(l?.id) && lid(l.workspace_id) === lid(workspaceId) && lid(l.organization_id) === lid(orgId)
    && l.note && typeof l.note === 'object' && lid(l.note.workspace_id) === lid(workspaceId) && lid(l.note.id) === lid(l.note_id));
}
export function keepPromises(rows, workspaceId) {
  return (Array.isArray(rows) ? rows : []).filter(r => isUuid(r?.id) && lid(r.workspace_id) === lid(workspaceId) && typeof r.title === 'string').slice(0, ORG_NOW_MAX_PROMISES);
}
export function keepDispute(rows, orgId) {
  return (Array.isArray(rows) ? rows : []).find(d => isUuid(d?.id) && lid(d.organization_id) === lid(orgId) && typeof d.stage_name === 'string' && DAY.test(String(d.stage_date))) || null;
}

// 지문 입력 만들기(읽은 재료 → orgNowKey 입력).
export function keyInput({updates, links, promises, dispute, saved, today}) {
  return {
    updates: updates.map(u => ({id: u.id, updated_at: u.updated_at, created_at: u.created_at, occurred_at: u.occurred_at, raw_text: u.raw_text})),
    links: links.map(l => ({id: l.id, created_at: l.created_at, note_updated_at: l.note?.updated_at})),
    promises: promises.map(p => ({id: p.id, updated_at: p.updated_at})),
    dispute: dispute ? {id: dispute.id} : null,
    passed: passedCount(saved?.now_parts, today),
  };
}

// ---- 저장된 문단 읽기(믿지 않는 입력: 모양이 틀리면 없는 것으로) -----------------------------------------------------
const clip = (v, n) => [...String(v ?? '')].slice(0, n).join('');
const evList = v => (Array.isArray(v) ? v : []).filter(e => e && typeof e === 'object' && ['org_update', 'note', 'ledger', 'dispute'].includes(e.kind) && isUuid(e.id)).slice(0, 10).map(e => ({kind: e.kind, id: lid(e.id)}));
const evNums = (v, n) => [...new Set((Array.isArray(v) ? v : []).filter(i => Number.isInteger(i) && i >= 0 && i < n))];

// 같은 글·같은 근거로 날짜가 하루씩 이어지는 '다음 일정' 줄은 한 줄(시작~끝 기간)로 묶는다(ORGNOWDAYS). 묶음 판단은 여기 한 곳.
// 줄: {day, end, text, ev}. end는 끝 날짜(하루짜리는 day와 같음). 이어지지 않은 날짜·다른 글·다른 근거는 따로 둔다.
const nextDay = d => new Date(Date.parse(d + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
export function groupNext(rows) {
  const sorted = rows.map((r, i) => ({r, i})).sort((a, b) => (a.r.day < b.r.day ? -1 : a.r.day > b.r.day ? 1 : a.i - b.i));
  const out = [];
  for (const {r, i} of sorted) {
    const prev = out.find(o => o.text === r.text && o.ev.join(',') === r.ev.join(',') && (o.end === r.day || nextDay(o.end) === r.day));
    if (prev) { prev.end = r.day; prev.i = Math.min(prev.i, i); }
    else out.push({day: r.day, end: r.day, text: r.text, ev: r.ev, i});
  }
  // 줄 순서는 저장된 순서(묶음은 가장 앞 줄 자리)를 그대로 따른다.
  return out.sort((a, b) => a.i - b.i).map(({i, ...row}) => row);
}

// 저장 행(now_*) → 그릴 문단. 글이 없으면 null.
export function readSaved(row) {
  if (!row || typeof row.now_text !== 'string' || !row.now_text.trim()) return null;
  const evidence = evList(row.now_evidence);
  const p = row.now_parts && typeof row.now_parts === 'object' ? row.now_parts : null;
  const st = p?.state && typeof p.state === 'object' ? p.state : null;
  const stateText = clip(st?.text ?? String(row.now_text).split('\n')[0], 200).trim();
  if (!stateText) return null;
  const next = groupNext((Array.isArray(p?.next) ? p.next : []).filter(n => n && typeof n === 'object' && validDay(n.day) && typeof n.text === 'string' && n.text.trim())
    .slice(0, 3).map(n => ({day: n.day, text: clip(n.text, 120), ev: evNums(n.ev, evidence.length)})));
  const promises = (Array.isArray(p?.promises) ? p.promises : []).filter(n => n && typeof n === 'object' && typeof n.text === 'string' && n.text.trim())
    .slice(0, 3).map(n => ({text: clip(n.text, 120), due: validDay(n.due) ? n.due : '', ev: evNums(n.ev, evidence.length)}));
  return {text: row.now_text, parts: p, state: {text: stateText, ev: evNums(st?.ev, evidence.length)}, next, promises, evidence, key: typeof row.now_key === 'string' ? row.now_key : '', at: typeof row.now_at === 'string' ? row.now_at : ''};
}
export const fromServer = data => data && typeof data.text === 'string' ? readSaved({now_text: data.text, now_parts: data.parts, now_evidence: data.evidence, now_key: data.key, now_at: data.at}) : null;

// ---- 언제 부탁하나(Q3) ------------------------------------------------------------------------------------------
// 재료를 모두 읽었고(complete) 지문이 저장된 것과 다르고 오늘 6번 안쪽일 때만 서버 AI에 부탁한다.
// 재료가 하나도 없으면 AI는 부르지 않는다(기록 없음) — 남아 있던 문단이 있으면 서버가 비우게 한 번 알린다(AI 아님).
export function askPlan({saved, key, complete, materials, today, row}) {
  if (!complete) return 'none';                       // 덜 읽었으면 지문을 믿을 수 없다 — 저장된 것 그대로
  if (!materials) return saved ? 'clear' : 'none';
  if (saved && saved.key === key) return 'none';      // 같은 재료 → 부탁 안 함
  if (countToday(row, today) >= ORG_NOW_ORG_DAILY) return 'none';
  return 'ask';
}

// 다음 일정 줄 흐리게: 날짜가 오늘보다 앞이면 지난 일정.
export const isPast = (day, today) => validDay(day) && day < today;

// 날짜 글 '12.18.'(조직 상세 기록 목록과 같이 끝에 점)
export const md = day => validDay(day) ? `${Number(day.slice(5, 7))}.${Number(day.slice(8, 10))}.` : '';
// 기간 글 '12.21~12.23'(공용 daySpan, 하루짜리는 '12.21.')
export const mdRange = (day, end) => !validDay(end) || end === day ? md(day) : daySpan(day, end);
// 만든 날짜 '12.15. 정리'(KST 날짜는 부르는 쪽이 넘긴다)
export const madeLabel = day => md(day) ? `${md(day)} 정리` : '';

// 근거 번호 ①②… 안내용(그 문단 안에서 처음 나온 순서로 번호, 같은 근거는 같은 번호)
export const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩';
export function numberer() {
  const order = [];
  return idx => { let i = order.indexOf(idx); if (i < 0) { order.push(idx); i = order.length - 1; } return CIRCLED[i] || '·'; };
}

// '이전 요약' 두 칸이 모두 비면 두 칸을 그리지 않는다(Q4). 옛 글이 하나라도 있으면 그대로.
export const hasOldSummary = org => !!(String(org?.recent_month_summary ?? '').trim() || String(org?.year_summary ?? '').trim());

// 조직 상세가 가진 기록 목록의 서명: 새 기록·고침·지움·연결 바뀜이면 달라진다. 지문과 달리 서버 규칙과 맞출 필요 없는 화면 안 비교용
// (다르면 재료를 다시 읽어 진짜 지문으로 판정하므로 서명이 달라도 지문이 같으면 부탁하지 않는다).
export function recordsSig(updates, links) {
  const u = (updates || []).map(x => `${x?.id}@${x?.updated_at || ''}#${String(x?.raw_text ?? '').length}`);
  const l = (links || []).map(x => `${x?.note_id}@${fnv36(String(x?.summary ?? ''))}#${String(x?.raw_text ?? '').length}`);
  return fnv36([...u, ...l].sort().join('|')) + '.' + u.length + '.' + l.length;
}

// ---- 직접 쓴 글(ORGNOW-수정, 요청 4608, 설계 docs/design/org-now-summary.md 3절) ----------------------------------------
// 사용자가 쓴 글은 AI 칸(now_text…)과 따로 now_edited에 둔다. 글이 있으면 그 글이 문단이고(고정), AI가 그 뒤 새로 정리했으면
// (now_at이 now_edited_seen보다 뒤) '새 정리 있음'을 보여 [바꾸기](내 글을 지우고 AI 글로)·[그대로](이번 새 정리는 넘김) 중 고르게 한다.
export const ORG_NOW_MINE_MAX = 600; // DB 검사 app_org_key_people_briefs_now_edited_check와 같음
// 입력 글 다듬기: 줄 끝 \r 없애기, 줄바꿈 말고 제어문자 없애기, 앞뒤 공백 걷기. 600자 넘으면 too_long.
export function cleanMine(v) {
  const text = String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) return {text: '', empty: true};
  if (chars(text) > ORG_NOW_MINE_MAX) return {text, tooLong: true};
  return {text};
}
// 저장 행 → 내 글(없으면 null). 믿지 않는 입력: 모양이 틀리면 없는 것으로.
export function readMine(row) {
  if (!row || typeof row.now_edited !== 'string' || !row.now_edited.trim()) return null;
  return {text: row.now_edited, at: typeof row.now_edited_at === 'string' ? row.now_edited_at : '', seen: typeof row.now_edited_seen === 'string' ? row.now_edited_seen : ''};
}
// 내 글이 있고, AI 정리가 내가 본 것보다 새로우면 '새 정리 있음'.
export function hasNewDraft(row) {
  if (!readMine(row) || !readSaved(row)) return false;
  const at = ms(row.now_at);
  if (!at) return false;
  return !ms(row.now_edited_seen) || at > ms(row.now_edited_seen);
}
// 내 글 머리 '12.17. 수정'
export const editedLabel = day => md(day) ? `${md(day)} 수정` : '';
