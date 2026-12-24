// GOALS-TAB: '생활 › 준비' 칸의 서버 길(표 app_goals, migration 20261226150000 — 주인만·전체 기능 작업공간만, 서버가 거절).
// 저장은 모두 서버다(기기 저장 없음). 고칠 때는 '내가 본 판(rev)'을 조건으로 보내 다른 기기가 먼저 고쳤으면 0줄 = 덮어쓰지 않는다.
// 삭제는 휴지통 표시(deleted_at)이고, 영구 삭제는 휴지통에 든 줄만 된다(서버 정책). 할 일·일정은 Google이 원본이라 여기서는 읽기만 한다.
import {cleanBody, cleanName, bodyFits} from './goal-model.mjs';

const TABLE = '/rest/v1/app_goals', COLS = 'id,name,template,preset,status,body,rev,deleted_at,created_at,updated_at', enc = encodeURIComponent;
const wsOf = rt => rt.context?.read?.()?.workspace?.id || '';
export class GoalStale extends Error { constructor() { super('GOAL_STALE'); this.name = 'GoalStale'; } }
// 표가 아직 없거나(DB 적용 전) 서버가 거절: 화면은 '불러오지 못했어요'로 멈춘다(빈 목록처럼 보이지 않게).
export async function listGoals(rt = window.KPTURuntime) {
  const ws = wsOf(rt); if (!ws) return [];
  const rows = await rt.api(`${TABLE}?workspace_id=eq.${enc(ws)}&select=${COLS}&order=created_at.asc,id.asc&limit=250`, {singleFlight: false});
  return Array.isArray(rows) ? rows : [];
}
export async function createGoal({name, template, preset, body}, rt = window.KPTURuntime) {
  const ws = wsOf(rt), clean = cleanBody(body);
  if (!ws || !cleanName(name) || !bodyFits(clean)) throw new Error('GOAL_INVALID');
  const rows = await rt.api(`${TABLE}?select=${COLS}`, {method: 'POST', prefer: 'return=representation', body: {workspace_id: ws, name: cleanName(name), template, preset: preset || null, status: 'active', body: clean}, singleFlight: false});
  if (!Array.isArray(rows) || !rows[0]) throw new Error('GOAL_NOT_SAVED');
  return rows[0];
}
// 한 줄 고치기. patch = {name?, status?, body?, deleted_at?}. 돌려줌: 서버의 새 줄. 다른 기기가 먼저 고쳤으면 GoalStale.
export async function patchGoal(g, patch, rt = window.KPTURuntime) {
  const send = {rev: g.rev + 1};
  if ('name' in patch) { send.name = cleanName(patch.name); if (!send.name) throw new Error('GOAL_INVALID'); }
  if ('status' in patch) send.status = patch.status;
  if ('body' in patch) { send.body = cleanBody(patch.body); if (!bodyFits(send.body)) throw new Error('GOAL_TOO_BIG'); }
  if ('deleted_at' in patch) send.deleted_at = patch.deleted_at;
  const rows = await rt.api(`${TABLE}?id=eq.${enc(g.id)}&rev=eq.${g.rev}&select=${COLS}`, {method: 'PATCH', prefer: 'return=representation', body: send, singleFlight: false});
  if (!Array.isArray(rows) || !rows[0]) throw new GoalStale();
  return rows[0];
}
// 휴지통에서 영구 삭제(휴지통에 든 줄만 지워진다 — 살아 있는 줄이면 0줄).
export async function purgeGoal(g, rt = window.KPTURuntime) {
  const rows = await rt.api(`${TABLE}?id=eq.${enc(g.id)}&deleted_at=not.is.null&select=id`, {method: 'DELETE', prefer: 'return=representation', singleFlight: false});
  if (!Array.isArray(rows) || !rows[0]) throw new GoalStale();
}

// 자격시험 틀의 공식 날짜 자료(앱 파일). 못 읽으면 null — 화면은 모두 '공고 확인'.
let datesFile = null;
export function readExamDates(fetchImpl = globalThis.fetch) {
  datesFile ||= (async () => {
    try { const res = await fetchImpl(new URL('./goal-exam-dates.json', import.meta.url).href, {cache: 'no-cache', credentials: 'omit'}); return res.ok ? await res.json() : null; }
    catch { return null; }
  })();
  return datesFile;
}
// 이어 둔 Google 할 일의 지금 상태(id → 'needsAction' | 'completed'). 이미 있는 읽기 길 그대로. 못 읽으면 null(이 칸의 값으로 보인다).
export async function readTaskStates(rt = window.KPTURuntime) {
  try {
    const data = await rt.api('/functions/v1/google-tasks?action=tasks&pending_scope=all');
    if (!Array.isArray(data?.tasks) || data?.needs_reconnect || data?.error) return null;
    return new Map(data.tasks.map(t => [t.id, t.status === 'completed' ? 'completed' : 'needsAction']));
  } catch { return null; }
}
// 이은 노트의 제목(지금 이름을 읽는다 — 목표 줄에는 id만 있다). 지워졌거나 못 읽은 노트는 빠진다.
export async function readNoteTitles(ids, rt = window.KPTURuntime) {
  const ws = wsOf(rt), list = [...new Set(ids)].filter(id => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 60);
  if (!ws || !list.length) return new Map();
  try {
    const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${enc(ws)}&id=in.(${list.join(',')})&select=id,title,raw_text&limit=60`, {singleFlight: false});
    return new Map((Array.isArray(rows) ? rows : []).map(n => [n.id, String(n.title || '').trim() || String(n.raw_text || '').trim().split('\n')[0].slice(0, 60) || '제목 없는 노트']));
  } catch { return new Map(); }
}
