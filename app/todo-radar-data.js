// JOURNAL-챙길것 1단계 + AI-서버연동 S5 (docs/design/todo-radar.md 10·11절, docs/design/ai-server.md 5.2).
// Data side of "챙길 것": the owner-RLS candidate table app_todo_candidates (20261021075034_todo_radar_candidates), read and
// changed with the signed-in token through the shared runtime. The find state table belongs to the server (ai-assist).
// The screen no longer asks the server to find (RADAR-AI없앰, 2026-12-12): rows already found stay and are handled here.
// One path adds rows from the screen: the follow-up tasks the
// recording summary (meeting-ai-draft / server job) already found are added as open candidates of the saved report (addMeetingCandidates,
// MTG-할일자동생성금지) instead of becoming Google tasks. [할 일로] uses the existing Google task create path
// (quick-save.js createGoogleTask) and then marks the candidate; [무시] marks it.
// When the table or the function is not deployed yet, every read reports {missing:true} and the screen hides quietly.
import {callAiAssist, AI_SUMMARY_TEXT} from './basket-ai-summary.js';
import {createGoogleTask} from './quick-save.js';
import {newTaskDue} from './task-due.mjs';
import {dueInText} from './when-in-text.mjs';
import {recordNoteTask, noteTaskEntry} from './basket-note-tasks.js';
import {word, APP_NAME} from './brand/brand.mjs';
import {readRows} from './page-reads.mjs';

export const RADAR_KIND_LABEL = Object.freeze({request:'요청', my_task:'내 할 일', deadline:'마감', prepare:'준비', attend:'참석'});
export const RADAR_SOURCE_LABEL = Object.freeze({basket:'잊지 말기', note:'노트', work:'오늘 한 일', meeting:word('사업 보고'), org_update:word('조직 기록'), project_update:word('사업영역 기록'), telegram:'텔레그램'});
// JOURNAL-챙길것화면 ⑥: the first 4 open rows, the rest behind 'N건 더 ›' (home and journal alike).
export const HOME_ROWS = 4;
export const TASK_TITLE_MAX = 200;
// The server waits for OpenAI up to 30 s and may try once more; finding reads several tables first.
export const RADAR_TIMEOUT_MS = 90000;
const FIELDS = 'id,kind,summary,due,source_kind,source_id,source_day,evidence,project_id,organization_id,status,task_id,task_due,created_at,decided_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const encode = encodeURIComponent;

export const RADAR_TEXT = Object.freeze({
  ...AI_SUMMARY_TEXT,
  not_ready: '잊지 말기 찾기는 아직 준비 중이에요.',
  daily_limit: '오늘 잊지 말기를 찾을 수 있는 횟수를 다 썼어요. 내일 다시 찾아요.',
  monthly_limit: '이번 달 AI 한도에 닿았어요. 잊지 말기 찾기는 다음 달에 다시 돼요.',
  ai_monthly_cap: '이번 달 AI 사용 한도(3,000원)를 다 썼어요. 다음 달 1일에 다시 쓸 수 있어요.',
  in_progress: '잊지 말기를 찾는 중이에요. 잠시 뒤 다시 확인해 주세요.',
  radar_unavailable: '잊지 말기 기록을 읽거나 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
});

function workspace(rt) {
  const id = rt.context.read()?.workspace?.id;
  if (!id) throw new Error('업무 공간을 확인할 수 없어요.');
  return id;
}
export const radarScope = rt => { const c = rt.context.read(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
// A table that does not exist yet answers 404 (PostgREST PGRST205 / 42P01).
export const isMissing = error => error?.status === 404 || /PGRST205|42P01|does not exist|schema cache/i.test(String(error?.message || ''));

// Only well-formed rows are shown; anything else from the database is skipped, never rendered raw.
export function validCandidate(row) {
  return !!row && typeof row === 'object' && UUID.test(String(row.id)) && Object.hasOwn(RADAR_KIND_LABEL, row.kind)
    && Object.hasOwn(RADAR_SOURCE_LABEL, row.source_kind) && UUID.test(String(row.source_id)) && DAY.test(String(row.source_day))
    && typeof row.summary === 'string' && row.summary.trim() !== '' && CANDIDATE_STATUSES.includes(row.status)
    && (row.due == null || DAY.test(String(row.due))) && (row.task_due == null || DAY.test(String(row.task_due)));
}
// TODO-이미함·환류: 'done' = [이미 함] (migration 20261101180000).
export const CANDIDATE_STATUSES = Object.freeze(['open', 'tasked', 'dismissed', 'done']);
const clean = rows => (Array.isArray(rows) ? rows : []).filter(validCandidate);

// FEAT-1029 ⑤: a telegram candidate (server collector-feed, migration 20261029120000) points at one telegram news row (app_feed_items,
// owner read). One read per list adds the room (key + name) so the row shows '텔레그램 · 방 이름' and opens that room·day. A failed
// or missing read only leaves the room out ('텔레그램'); the candidate itself is still shown.
export const ROOM_KEY = /^[A-Za-z0-9_.:-]{1,100}$/;
async function withTelegramPlaces(rows, rt) {
  const ids = [...new Set(rows.filter(r => r.source_kind === 'telegram').map(r => String(r.source_id).toLowerCase()))].slice(0, 100);
  if (!ids.length) return rows;
  try {
    const found = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encode(workspace(rt))}&source=eq.telegram&id=in.(${ids.map(encode).join(',')})&select=id,room_key,room_label&limit=100`, {singleFlight:false});
    const byId = new Map((Array.isArray(found) ? found : []).filter(f => UUID.test(String(f?.id)) && ROOM_KEY.test(String(f?.room_key || '')))
      .map(f => [String(f.id).toLowerCase(), {room_key:String(f.room_key), room_label:typeof f.room_label === 'string' ? f.room_label.trim().slice(0, 60) : ''}]));
    for (const r of rows) if (r.source_kind === 'telegram') { const place = byId.get(String(r.source_id).toLowerCase()); if (place) r.tg = place; }
  } catch { /* room names are extra; the rows stay */ }
  return rows;
}
// The source words on a row: '텔레그램 · 가지부 간부방' for a telegram candidate whose room is known, else the plain label.
export function sourceText(c) {
  const label = RADAR_SOURCE_LABEL[c?.source_kind] || '기록';
  return c?.source_kind === 'telegram' && c.tg?.room_label ? `${label} · ${c.tg.room_label}` : label;
}

// places:false = 텔레그램 방 이름을 쓰지 않는 화면([주요 인물])은 그 읽기를 하지 않는다.
export async function readOpenCandidates(rt = window.KPTURuntime, {places = true} = {}) {
  try {
    const rows = await rt.api(`/rest/v1/app_todo_candidates?workspace_id=eq.${encode(workspace(rt))}&status=eq.open&select=${FIELDS}&order=created_at.desc,id.asc&limit=100`, {singleFlight:false});
    return {ok:true, rows:places ? await withTelegramPlaces(clean(rows), rt) : clean(rows)};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}
// TODO-쌓인후보건수: 내 프로필 '챙길 것 기준'의 '쌓인 후보 n건' 줄. 대기 중(open) 후보의 id만 읽어 센다(1000건까지, 넘으면 more).
export const OPEN_COUNT_LIMIT = 1000;
export async function countOpenCandidates(rt = window.KPTURuntime) {
  try {
    const rows = await rt.api(`/rest/v1/app_todo_candidates?workspace_id=eq.${encode(workspace(rt))}&status=eq.open&select=id&limit=${OPEN_COUNT_LIMIT + 1}`, {singleFlight:false});
    const n = Array.isArray(rows) ? rows.length : 0;
    return {ok:true, count:Math.min(n, OPEN_COUNT_LIMIT), more:n > OPEN_COUNT_LIMIT};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}
// TG-요청강조: the 텔레그램 소식 list marks the room·day rows that hold an open "나한테 온 요청" (the same ask_me result the collector
// server saved as a candidate; no new AI judgement). One read of the open telegram candidates plus the room lookup above.
export async function readTelegramAsks(rt = window.KPTURuntime) {
  try {
    const rows = await rt.api(`/rest/v1/app_todo_candidates?workspace_id=eq.${encode(workspace(rt))}&source_kind=eq.telegram&status=eq.open&select=${FIELDS}&order=created_at.desc,id.asc&limit=100`, {singleFlight:false});
    return {ok:true, rows:await withTelegramPlaces(clean(rows), rt)};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}
// BASKET-정리함이름: the 정리함's [챙길 것] side shows what is still open and, under its other chips, what was sent to a task or
// ignored (newest decision first). Two reads so a long history of handled rows never pushes an open row out of the list.
// FORGET-이미한일빼기(S70-20): 서버가 '이미 함(저절로)'으로 옮긴 텔레그램 요청은 auto_done='replied'와 그 시각을 함께 읽어 '답장함' 꼬리표를 단다.
// 두 칸은 migration 20261125120000 뒤에 생긴다. 적용 전 서버는 이 칸 읽기를 400(42703)으로 거절하므로 두 칸 없이 다시 읽는다(꼬리표만 없음).
// FORGET-기본이미함(S70-20b): ask_direct(직접 부름, ★)는 migration 20261125160000 뒤에 생긴다. 칸이 없으면 한 단계씩 줄여 다시 읽는다.
const AUTO_FIELDS = `${FIELDS},auto_done,auto_done_at`;
const INBOX_FIELD_SETS = [`${AUTO_FIELDS},ask_direct`, AUTO_FIELDS, FIELDS];
const autoColumnMissing = error => /42703|PGRST204|auto_done|ask_direct|column .* does not exist/.test(`${error?.code || ''} ${error?.message || ''}`)
  && !/PGRST205|42P01/.test(`${error?.code || ''} ${error?.message || ''}`) && error?.status !== 404;
let inboxFields = INBOX_FIELD_SETS[0];
export async function readInboxCandidates(rt = window.KPTURuntime) {
  try {
    const base = `/rest/v1/app_todo_candidates?workspace_id=eq.${encode(workspace(rt))}`;
    const read = fields => Promise.all([
      rt.api(`${base}&status=eq.open&select=${fields}&order=created_at.desc,id.asc&limit=100`, {singleFlight:false}),
      rt.api(`${base}&status=in.(tasked,dismissed,done)&select=${fields}&order=decided_at.desc.nullslast,id.asc&limit=100`, {singleFlight:false}),
    ]);
    let got;
    for (;;) {
      try { got = await read(inboxFields); break; }
      catch (error) {
        const next = INBOX_FIELD_SETS[INBOX_FIELD_SETS.indexOf(inboxFields) + 1];
        if (!next || !autoColumnMissing(error)) throw error;
        inboxFields = next;
      }
    }
    const [open, handled] = got;
    const rows = await withTelegramPlaces([...clean(open), ...clean(handled)], rt);
    return {ok:true, rows:await withOutcomes(rows, rt)};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}
// '답장함' 꼬리표: 서버가 저절로 옮긴 그대로인 줄만(사람이 되돌렸다가 다시 [이미 함]을 누르면 처리한 때가 달라져 꼬리표 없음).
// FORGET-기본이미함: 서버가 저절로 옮긴 까닭 — 'replied'(답장함, 텔레그램만) · 'expired'(지남, 하루 지나도 손대지 않은 업무 제안).
// 서버가 옮긴 그대로인 줄만(처리한 때 = 옮긴 때). 아니면 ''.
export const AUTO_DONE_LABEL = Object.freeze({replied: '답장함', expired: '지남'});
export function autoDone(c) {
  if (c?.status !== 'done' || !Object.hasOwn(AUTO_DONE_LABEL, c?.auto_done)) return '';
  if (c.auto_done === 'replied' && c.source_kind !== 'telegram') return '';
  const a = Date.parse(c.decided_at), b = Date.parse(c.auto_done_at);
  return Number.isFinite(a) && Number.isFinite(b) && a === b ? c.auto_done : '';
}
export const autoReplied = c => autoDone(c) === 'replied';
// ③ 중요 ★: 마감 날짜가 있거나 사용자를 직접 부른(1:1 방·내 메시지에 답장·내 이름) 처리 전 업무 제안. 서버가 하루 지나도 옮기지 않는다
// (migration 20261125160000 app_forget_auto_expire와 같은 기준). 화면은 묶음 맨 위에 ★로 둔다.
export const starredCandidate = c => c?.status === 'open' && (DAY.test(String(c?.due || '')) || c?.ask_direct === true);
// ① 하루 묶음: 서울 기준 어제 들어온, ★ 아닌 처리 전 줄. 오늘 줄은 그대로 한 줄씩, 어제 줄은 '어제 들어온 요청 n개' 한 줄로 접는다.
// 그보다 앞선 줄은 서버가 이미 옮겼어야 한다(적용 전이면 지금처럼 한 줄씩 보인다).
export function bundleDay(c, todayKey, dayKeyOf) {
  if (c?.status !== 'open' || starredCandidate(c) || !DAY.test(String(todayKey || ''))) return '';
  const at = Date.parse(c.created_at); if (!Number.isFinite(at)) return '';
  const day = dayKeyOf(new Date(at)), y = new Date(`${todayKey}T00:00:00Z`); y.setUTCDate(y.getUTCDate() - 1);
  return day === y.toISOString().slice(0, 10) ? day : '';
}
// JOURNAL-챙길것화면 ⑤: home shows what is still open and, folded below, what was handled since `since` (today's start).
export async function readHomeCandidates(since, rt = window.KPTURuntime) {
  if (!Number.isFinite(Date.parse(since))) return {ok:false};
  try {
    const rows = await rt.api(`/rest/v1/app_todo_candidates?workspace_id=eq.${encode(workspace(rt))}&or=${encode(`(status.eq.open,decided_at.gte."${new Date(since).toISOString()}")`)}&select=${FIELDS}&order=created_at.desc,id.asc&limit=150`, {singleFlight:false});
    return {ok:true, rows:await withTelegramPlaces(clean(rows), rt)};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}
// The journal shows, for each day of the week, the candidates found in that day's records and what became of them.
export async function readWeekCandidates(from, to, rt = window.KPTURuntime) {
  if (!DAY.test(from) || !DAY.test(to)) return {ok:false};
  try {
    const rows = await rt.api(`/rest/v1/app_todo_candidates?workspace_id=eq.${encode(workspace(rt))}&source_day=gte.${from}&source_day=lte.${to}&select=${FIELDS}&order=created_at.asc,id.asc&limit=300`, {singleFlight:false});
    return {ok:true, rows:await withTelegramPlaces(clean(rows), rt)};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}

// RADAR-AI없앰(2026-12-12 사용자 결정): 화면이 서버 찾기(ai-assist kind=todo_radar)를 부르던 길(홈 첫 열기 자동 찾기·잊지 말기 ↻·
// 사업 보고 [할 일 후보 찾기])은 없앴다. 이미 쌓인 후보 줄(app_todo_candidates)은 그대로 읽고 처리한다.

// MTG-후속할일후보: the candidates of ONE 사업 보고 (same table, same rows as the 정리함 [챙길 것]); open and handled both come back so a
// handled one is never shown as new. Without a meeting id nothing is read.
export async function readMeetingCandidates(meetingId, rt = window.KPTURuntime) {
  if (!UUID.test(String(meetingId || ''))) return {ok:true, rows:[]};
  try {
    const rows = await rt.api(`/rest/v1/app_todo_candidates?workspace_id=eq.${encode(workspace(rt))}&source_kind=eq.meeting&source_id=eq.${encode(String(meetingId).toLowerCase())}&select=${FIELDS}&order=created_at.desc,id.asc&limit=100`, {singleFlight:false});
    return {ok:true, rows:clean(rows)};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}
// MTG-할일자동생성금지(요청함 11/11 15:25): 녹음 요약(meeting-ai-draft·서버 정리)이 찾은 후속 할 일은 Google 할 일로 만들지 않고,
// 저장한 그 사업 보고의 챙길 것 후보로만 올린다. 같은 표(app_todo_candidates)·같은 칸 권한(insert는 내용 칸만, 상태는 늘 open)·같은
// 열쇠 꼴(서버 todo_radar dedupeKey = 'meeting:<회의 id>:<요약 정규화>')이다.
// 할 일은 사람이 [할 일로]를 눌러야 생긴다(candidateToTask). 글은 AI에 보내지 않고, 기기에 남기지 않는다.
export const MEETING_CANDIDATE_MAX = 30;
const SUMMARY_MAX = 100;
export function meetingCandidateSummary(title) {
  const text = String(title ?? '').replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim();
  const chars = [...text];
  return chars.length > SUMMARY_MAX ? chars.slice(0, SUMMARY_MAX - 1).join('') + '…' : text;
}
// items: [{title, due}] (meeting-transcript-model.mjs actionRows). 빈 줄·같은 요약은 한 번만, 많아도 MEETING_CANDIDATE_MAX개까지.
export function meetingCandidateRows(meetingId, items, {workspaceId, day, projectId = null} = {}) {
  const id = String(meetingId || '').toLowerCase();
  if (!UUID.test(id) || !workspaceId || !DAY.test(String(day || ''))) return [];
  const seen = new Set(), rows = [];
  for (const item of Array.isArray(items) ? items : []) {
    const summary = meetingCandidateSummary(item?.title);
    const key = normalizeTitle(summary);
    if (!summary || seen.has(key)) continue;
    seen.add(key);
    rows.push({workspace_id:workspaceId, kind:'my_task', summary, due:DAY.test(String(item?.due || '')) ? item.due : null,
      source_kind:'meeting', source_id:id, source_day:day, evidence:'', dedupe_key:`meeting:${id}:${key || '-'}`,
      project_id:UUID.test(String(projectId || '')) ? String(projectId).toLowerCase() : null, organization_id:null});
    if (rows.length >= MEETING_CANDIDATE_MAX) break;
  }
  return rows;
}
// 사업 보고 저장 뒤(kptu:record-saved) 한 번. 반환: {ok:true, added} | {missing:true}(표 없음) | {ok:false}.
export async function addMeetingCandidates(meetingId, items, {day, projectId = null, rt = window.KPTURuntime} = {}) {
  let rows;
  try { rows = meetingCandidateRows(meetingId, items, {workspaceId:workspace(rt), day, projectId}); } catch { return {ok:false}; }
  if (!rows.length) return {ok:true, added:0};
  try {
    const made = await rt.api('/rest/v1/app_todo_candidates?on_conflict=workspace_id,dedupe_key&select=id', {method:'POST', prefer:'resolution=ignore-duplicates,return=representation', body:rows, singleFlight:false});
    return {ok:true, added:Array.isArray(made) ? made.length : 0};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}

// ---- TODO-이미함·환류: 누른 결과 기록(app_todo_feedback, migration 20261101180000, 소유자 RLS) ---------------------------
// 후보마다 결과 한 줄(할 일로·이미 함·무시·내 일 아님)과 제안 당시 문장·고친 문장. 다음 찾기의 예시와 주간 비율에 쓰인다.
// 기록은 덧붙이는 것이라 실패해도 후보 처리는 그대로다(표가 없으면 조용히 건너뜀). 기기에는 아무것도 남기지 않는다.
// noted = [참고함](FORGET-참고함: 옮기진 않지만 도움이 됨 — 무시와 다른 신호, migration 20261129120000). 후보 상태는 dismissed.
export const FEEDBACK_OUTCOMES = Object.freeze(['tasked', 'already_tasked', 'done', 'dismissed', 'not_mine', 'noted']);
const oneLine = (v, n) => { const t = String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim(); return t && [...t].length <= n ? t : ''; };
export function feedbackBody(candidate, outcome, edited, ws) {
  if (!candidate || !UUID.test(String(candidate.id)) || !FEEDBACK_OUTCOMES.includes(outcome)) return null;
  const summary = oneLine(candidate.summary, 100);
  if (!summary || !Object.hasOwn(RADAR_KIND_LABEL, candidate.kind) || !Object.hasOwn(RADAR_SOURCE_LABEL, candidate.source_kind)) return null;
  const fixed = outcome === 'tasked' ? oneLine(edited, 200) : '';
  return {workspace_id:ws, candidate_id:candidate.id, outcome, kind:candidate.kind, source_kind:candidate.source_kind, summary,
    edited:fixed && normalizeTitle(fixed) !== normalizeTitle(summary) ? fixed : null};
}
// Returns the new row id, or null when nothing was kept.
export async function logFeedback(candidate, outcome, {rt = window.KPTURuntime, edited = ''} = {}) {
  let body;
  try { body = feedbackBody(candidate, outcome, edited, workspace(rt)); } catch { return null; }
  if (!body) return null;
  try {
    const rows = await rt.api('/rest/v1/app_todo_feedback?select=id', {method:'POST', prefer:'return=representation', body});
    return Array.isArray(rows) && UUID.test(String(rows[0]?.id)) ? rows[0].id : null;
  } catch { return null; }
}
export async function dropFeedback(feedbackId, rt = window.KPTURuntime) {
  if (!UUID.test(String(feedbackId || ''))) return false;
  try { await rt.api(`/rest/v1/app_todo_feedback?id=eq.${encode(feedbackId)}&workspace_id=eq.${encode(workspace(rt))}`, {method:'DELETE', prefer:'return=minimal'}); return true; }
  catch { return false; }
}
// 처리한 줄의 결과(무시 / 내 일 아님 구분용). 표가 없거나 못 읽으면 그대로 둔다.
async function withOutcomes(rows, rt) {
  const ids = rows.filter(r => r.status !== 'open').map(r => String(r.id).toLowerCase()).slice(0, 100);
  if (!ids.length) return rows;
  try {
    const found = await rt.api(`/rest/v1/app_todo_feedback?workspace_id=eq.${encode(workspace(rt))}&candidate_id=in.(${ids.map(encode).join(',')})&select=candidate_id,outcome&limit=100`, {singleFlight:false});
    const byId = new Map((Array.isArray(found) ? found : []).filter(f => UUID.test(String(f?.candidate_id)) && FEEDBACK_OUTCOMES.includes(f?.outcome))
      .map(f => [String(f.candidate_id).toLowerCase(), f.outcome]));
    for (const r of rows) { const o = byId.get(String(r.id).toLowerCase()); if (o) r.outcome = o; }
  } catch { /* labels only */ }
  return rows;
}
// 주간 비율(설계 5절): 최근 두 주의 결과 기록(결과·문장·때)만 읽는다. since = ISO 시각.
export const FEEDBACK_READ_MAX = 2000;
export async function readFeedbackSince(since, rt = window.KPTURuntime) {
  if (!Number.isFinite(Date.parse(since))) return {ok:false};
  try {
    const rows = await readRows(rt, `/rest/v1/app_todo_feedback?workspace_id=eq.${encode(workspace(rt))}&created_at=gte.${encode(new Date(since).toISOString())}&select=outcome,summary,edited,created_at&order=created_at.desc,id.desc`, {options:{singleFlight:false}, max:FEEDBACK_READ_MAX, soft:true});
    return {ok:true, rows:rows.filter(r => FEEDBACK_OUTCOMES.includes(r?.outcome) && Number.isFinite(Date.parse(r?.created_at)))};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}

// Each change is guarded by the current status, so a candidate already handled elsewhere is not changed twice.
async function patch(id, from, body, rt) {
  const rows = await rt.api(`/rest/v1/app_todo_candidates?id=eq.${encode(id)}&workspace_id=eq.${encode(workspace(rt))}&status=eq.${from}&select=id,status,task_id,decided_at`, {method:'PATCH', prefer:'return=representation', body});
  return Array.isArray(rows) && rows.length === 1 && rows[0].status === body.status;
}
export const dismissCandidate = (id, rt = window.KPTURuntime, now = new Date()) => patch(id, 'open', {status:'dismissed', decided_at:now.toISOString()}, rt);
export const reopenCandidate = (id, rt = window.KPTURuntime, from = 'dismissed') => patch(id, from, {status:'open', decided_at:null}, rt);
// TODO-이미함: [이미 함] — 할 일을 만들지 않고 챙길 것에서 뺀다(되돌리기 = reopenCandidate(id, rt, 'done')).
export const markDone = (id, rt = window.KPTURuntime, now = new Date()) => patch(id, 'open', {status:'done', decided_at:now.toISOString()}, rt);
// JOURNAL-챙길것화면 후속: the due the task was put in with is saved on the candidate (task_due; null = no due), so the handled row can always show it.
export const markTasked = (id, taskId, rt = window.KPTURuntime, now = new Date(), due = null) =>
  patch(id, 'open', {status:'tasked', task_id:String(taskId), decided_at:now.toISOString(), task_due:due && DAY.test(String(due)) ? String(due) : null}, rt);

// TODO-이미할일있음: [이미 할 일에 있음] — 새 할 일은 만들지 않는다. 고른 기존 할 일(taskId)과 이어 두면 후보는 'tasked'(task_id = 그 할 일)로 챙길 것에서 빠지고,
// 고를 게 없으면 'dismissed'로만 뺀다. 어느 쪽이든 결과 기록은 'already_tasked'(다음 찾기에서 같은 일을 다시 올리지 않고 AI 예시로 씀).
export const linkCandidateToTask = (id, taskId, due, rt = window.KPTURuntime, now = new Date()) => markTasked(id, taskId, rt, now, due);
export const unlinkCandidate = (id, rt = window.KPTURuntime) => patch(id, 'tasked', {status:'open', task_id:null, task_due:null, decided_at:null}, rt);
export const dropCandidateOnly = (id, rt = window.KPTURuntime, now = new Date()) => dismissCandidate(id, rt, now);

// The same targets the Google task create path takes (google-tasks Edge parseTargets): the candidate's project or
// organization, and the meeting when the source is a meeting result.
export function taskLinks(candidate) {
  const links = [];
  if (UUID.test(String(candidate?.project_id || ''))) links.push({project_id:candidate.project_id});
  if (UUID.test(String(candidate?.organization_id || ''))) links.push({organization_id:candidate.organization_id});
  if (candidate?.source_kind === 'meeting' && UUID.test(String(candidate.source_id))) links.push({meeting_id:candidate.source_id});
  return links;
}
export function validateTaskDraft({title, due}) {
  const t = String(title ?? '').trim();
  if (!t) return '할 일 제목을 써 주세요.';
  if ([...t].length > TASK_TITLE_MAX) return `할 일 제목은 ${TASK_TITLE_MAX}자까지 쓸 수 있어요.`;
  if (due && !DAY.test(due)) return '기한 날짜를 확인해 주세요.';
  return '';
}
// [할 일로]: one Google task through the existing create path, then the candidate is marked. The Google task is never
// created twice: a lost answer is 'unknown', and a failed mark only offers marking again.
// Returns {status:'done'|'marked_failed'|'failed'|'unknown', task?, recorded?}.
export async function candidateToTask(candidate, draft, {rt = window.KPTURuntime, now = () => new Date()} = {}) {
  const body = {title:String(draft.title).trim(), notes:'', due:draft.due || null, links:taskLinks(candidate)};
  const epoch = rt.session?.epoch?.();
  let result;
  try { result = await createGoogleTask({...body, expectedSessionEpoch:epoch ?? null}, rt); }
  catch (error) { return {status:error?.status ? 'failed' : 'unknown', code:error?.status === 401 ? 'session_required' : ''}; }
  if (result?.ok !== true || !result.task?.id) return {status:'failed'};
  let marked = false;
  try { marked = await markTasked(candidate.id, result.task.id, rt, now(), draft.due || null); } catch { marked = false; }
  // TODO-환류: 할 일로 보낸 결과 + 고친 제목(제안 문장과 다를 때만). 실패해도 할 일·표시는 그대로.
  if (marked) await logFeedback(candidate, 'tasked', {rt, edited:body.title});
  // BASKET-할일출처: a task made from an update is also listed on that update (existing feature). Failure is only reported.
  let recorded = null;
  if (candidate.source_kind === 'basket') {
    try { recorded = (await recordNoteTask(candidate.source_id, noteTaskEntry(result.task, now()), {rt, expectedSessionEpoch:epoch ?? null})).ok; } catch { recorded = false; }
  }
  return {status:marked ? 'done' : 'marked_failed', task:result.task, recorded, linkError:!!result.link_error};
}

// JOURNAL-챙길것화면 ③: [✓ 바로 할 일로] takes the AI's suggested due when there is one, else today.
// 요청 4814: 서버가 준 기한 먼저, 없으면 문장 속 날짜(기준 날 = 그 기록의 날), 그것도 없으면 오늘.
export const quickDue = (candidate, today) => newTaskDue(candidate?.due || dueInText([candidate?.summary], {base:candidate?.source_day, ...(today ? {today} : {})}), today); // S50-36: 기본값 규칙 한 곳(task-due.mjs)
// '10.23' from a date-only value or a Google due ('2026-10-23T00:00:00.000Z'); '' when it is not a date.
export function dotDay(value) {
  const m = String(value ?? '').match(/^\d{4}-(\d{2})-(\d{2})/);
  return m ? `${Number(m[1])}.${Number(m[2])}` : '';
}
// [✎ 고쳐서 넣기] due choices: 오늘 / 내일 / 제안 기한(only when the AI suggested one) / 기한 없음.
export function dueChoices(candidate, today, tomorrow) {
  const list = [{key:'today', label:'오늘', due:today}, {key:'tomorrow', label:'내일', due:tomorrow}];
  if (candidate?.due && DAY.test(String(candidate.due))) list.push({key:'suggested', label:`제안 기한 ${dotDay(candidate.due)}`, due:candidate.due});
  list.push({key:'none', label:'기한 없음', due:''});
  return list;
}

// todo-radar 결정 5: what is already a task is not shown again (title match after removing spaces and marks).
export const normalizeTitle = value => String(value ?? '').toLowerCase().normalize('NFKC').replace(/[\s\p{P}\p{S}]+/gu, '').slice(0, 80);
export function notPlanned(rows, taskTitles = []) {
  const known = new Set(taskTitles.map(normalizeTitle).filter(Boolean));
  return rows.filter(row => !known.has(normalizeTitle(row.summary)));
}

// 결정 6: a counterpart promise goes to the ledger by the user's own paste ("쓰기요청" text), never stored here.
export function ledgerRequestText(p) {
  return ['쓰기요청', '- 종류: 약속(상대·제3자)', `- 내용: ${p.summary}`, `- 기한: ${p.due || '없음'}`,
    `- 근거: ${p.evidence || '없음'}`, `- 출처: ${APP_NAME} ${RADAR_SOURCE_LABEL[p.source_kind] || '기록'} ${p.source_day}`].join('\n');
}

// ---- TODO-내일만: [내 일 아님]·예외 방·쌓인 후보 다시 거르기 (migration 20261029210000, 소유자 RLS) ----------------------
// [내 일 아님]: the candidate is dismissed (same guarded change as [무시]) and its source kind + one-line summary are kept in
// app_todo_not_mine, which the server shows the AI as "not mine" examples next time. Nothing is kept in browser storage.
// Returns {ok:false} when the candidate could not be dismissed, else {ok:true, saved} (saved=false: the example was not kept).
export async function markNotMine(candidate, rt = window.KPTURuntime, now = new Date()) {
  if (!candidate || !UUID.test(String(candidate.id))) return {ok:false};
  if (!(await dismissCandidate(candidate.id, rt, now))) return {ok:false};
  const summary = String(candidate.summary || '').trim();
  if (!summary || [...summary].length > 100 || !Object.hasOwn(RADAR_SOURCE_LABEL, candidate.source_kind)) return {ok:true, saved:false};
  let result;
  try {
    const rows = await rt.api('/rest/v1/app_todo_not_mine?select=id', {method:'POST', prefer:'return=representation', body:{workspace_id:workspace(rt), source_kind:candidate.source_kind, summary}});
    const id = Array.isArray(rows) && UUID.test(String(rows[0]?.id)) ? rows[0].id : null;
    result = {ok:true, saved:true, exampleId:id};
  } catch { result = {ok:true, saved:false}; }
  // TODO-이미함·환류: 결과 기록(내 일 아님)도 한 줄. 남겼을 때만 feedbackId가 붙는다(되돌리기가 지움).
  const feedbackId = await logFeedback(candidate, 'not_mine', {rt});
  return feedbackId ? {...result, feedbackId} : result;
}
// [되돌리기] after [내 일 아님]: the candidate comes back (reopenCandidate) and the example is removed again.
export async function undoNotMine(candidateId, exampleId, rt = window.KPTURuntime, feedbackId = null) {
  if (!(await reopenCandidate(candidateId, rt))) return false;
  if (feedbackId) await dropFeedback(feedbackId, rt);
  if (UUID.test(String(exampleId || ''))) {
    try { await rt.api(`/rest/v1/app_todo_not_mine?id=eq.${encode(exampleId)}&workspace_id=eq.${encode(workspace(rt))}`, {method:'DELETE', prefer:'return=minimal'}); } catch { /* the candidate is back; the example stays */ }
  }
  return true;
}

// The rooms whose group-wide asks ('다들 ~해 주세요') still become candidates. Stored by room key; the name comes from the room list.
export async function readAskRooms(rt = window.KPTURuntime) {
  try {
    const rows = await rt.api(`/rest/v1/app_todo_ask_rooms?workspace_id=eq.${encode(workspace(rt))}&select=room_key&order=created_at.asc&limit=500`, {singleFlight:false});
    return {ok:true, keys:(Array.isArray(rows) ? rows : []).map(r => r?.room_key).filter(k => typeof k === 'string' && ROOM_KEY.test(k))};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}
export async function addAskRoom(roomKey, rt = window.KPTURuntime) {
  if (!ROOM_KEY.test(String(roomKey || ''))) return false;
  try { await rt.api('/rest/v1/app_todo_ask_rooms?on_conflict=workspace_id,room_key', {method:'POST', prefer:'resolution=ignore-duplicates,return=minimal', body:{workspace_id:workspace(rt), room_key:roomKey}}); return true; }
  catch { return false; }
}
export async function removeAskRoom(roomKey, rt = window.KPTURuntime) {
  if (!ROOM_KEY.test(String(roomKey || ''))) return false;
  try { await rt.api(`/rest/v1/app_todo_ask_rooms?workspace_id=eq.${encode(workspace(rt))}&room_key=eq.${encode(roomKey)}`, {method:'DELETE', prefer:'return=minimal'}); return true; }
  catch { return false; }
}

// One run of "filter the waiting candidates again with the new rule" (ai-assist kind=todo_recheck). Only {kind} is sent.
// Returns {ok:true, checked, dismissed, more} or {ok:false, code, message}.
export async function recheckTodos(options = {}) {
  const r = await callAiAssist({kind:'todo_recheck'}, {timeoutMs:RADAR_TIMEOUT_MS, ...options}, RADAR_TEXT);
  if (!r.ok) return {ok:false, code:r.code, message:RADAR_TEXT[r.code] || RADAR_TEXT.internal_error};
  const d = r.data;
  if (!Number.isSafeInteger(d.checked) || !Number.isSafeInteger(d.dismissed) || d.checked < 0 || d.dismissed < 0 || d.dismissed > d.checked)
    return {ok:false, code:'ai_invalid_response', message:RADAR_TEXT.ai_invalid_response};
  return {ok:true, checked:d.checked, dismissed:d.dismissed, more:d.more === true};
}

// ---- TODO-이미함·환류 4.3: 챙길 것 거르기 규칙(app_todo_rules, 소유자 RLS) — AI 후보 → 사용자 [ㅇ]·[×]·[고쳐서 확정] ----------
// 찾기(ai-assist todo_radar)는 확정(confirmed)만 쓴다. [×]는 지우지 않고 뺀 것(retired)으로, 뺀 것은 [다시 후보로].
export const RULE_STATES = Object.freeze(['candidate', 'confirmed', 'retired']);
export const RULE_CHARS = 120;
export const cleanRule = v => { const t = String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim(); return t && [...t].length <= RULE_CHARS ? t : ''; };
export async function readRules(rt = window.KPTURuntime) {
  try {
    const rows = await rt.api(`/rest/v1/app_todo_rules?workspace_id=eq.${encode(workspace(rt))}&select=id,text,state,created_at,decided_at&order=created_at.asc,id.asc&limit=200`, {singleFlight:false});
    return {ok:true, rules:(Array.isArray(rows) ? rows : []).filter(r => UUID.test(String(r?.id)) && RULE_STATES.includes(r?.state) && cleanRule(r?.text))};
  } catch (error) { return isMissing(error) ? {missing:true} : {ok:false}; }
}
// state 바꾸기(+ 고친 글). from = 지금 상태(다른 기기가 먼저 바꿨으면 0줄 → false).
export async function setRule(id, from, to, rt = window.KPTURuntime, {text = null, now = new Date()} = {}) {
  if (!UUID.test(String(id || '')) || !RULE_STATES.includes(from) || !RULE_STATES.includes(to)) return false;
  const body = {state:to, decided_at:to === 'candidate' ? null : now.toISOString()};
  if (text != null) { const t = cleanRule(text); if (!t) return false; body.text = t; }
  try {
    const rows = await rt.api(`/rest/v1/app_todo_rules?id=eq.${encode(id)}&workspace_id=eq.${encode(workspace(rt))}&state=eq.${from}&select=id,state`, {method:'PATCH', prefer:'return=representation', body});
    return Array.isArray(rows) && rows.length === 1 && rows[0].state === to;
  } catch { return false; }
}
// [규칙 후보 보기]: 서버가 최근 결과 기록을 읽어 후보를 더한다(ai-assist kind=todo_rules_review). {kind}만 보낸다.
export async function reviewRules(options = {}) {
  const r = await callAiAssist({kind:'todo_rules_review'}, {timeoutMs:RADAR_TIMEOUT_MS, ...options}, RADAR_TEXT);
  if (!r.ok) return {ok:false, code:r.code, message:RADAR_TEXT[r.code] || RADAR_TEXT.internal_error};
  if (!Number.isSafeInteger(r.data.added) || r.data.added < 0) return {ok:false, code:'ai_invalid_response', message:RADAR_TEXT.ai_invalid_response};
  return {ok:true, added:r.data.added, reason:['few_results', 'full'].includes(r.data.reason) ? r.data.reason : ''};
}
