// FORGETWORK ③-b(요청 4411): 잊지 말기 '교섭 건에 넣을까요?' 표(app_bargaining_hints)를 부르는 화면 쪽 유일한 파일. 그리는 곳은 forget-list.js 하나(유일한 renderer).
// 로그인 토큰 그대로 PostgREST를 부른다. 서버가 소유자 RLS + 기능(bargaining 그리고 telegram|calls, restrictive 정책)으로 막는다.
// [넣기]·되돌리기는 서버 함수(app_bargaining_hint_apply·_undo — 빈 칸에만 넣고, 넣은 값 그대로일 때만 되돌림), [아님]은 상태 칸만 고친다. 화면은 교섭 건 표를 직접 고치지 않는다.
// 기능이 없으면 읽지 않는다(화면 숨김은 보안이 아님 — 서버가 어차피 막음). 표가 아직 없으면(DB 적용 전) 빈 목록. 기기 저장 없음.
import {hasFeature} from './my-features.js';
import {HINT_SELECT, cleanHints} from './forget-bargain-model.mjs';
// forget-list.js는 이 파일 하나만 import()로 받는다(교섭 기능을 켠 작업공간에서만) — 줄 글·버튼 글자도 여기로 함께 건넨다.
export {hintLine, hintRefusal, HINT_ACTS, HINT_TEXT} from './forget-bargain-model.mjs';

const TABLE = 'app_bargaining_hints', RPC = '/rest/v1/rpc/';
const enc = encodeURIComponent;
const wsOf = rt => rt.context?.read?.()?.workspace?.id || '';
const UUID = /^[0-9a-f-]{36}$/i;
export async function readHints(rt = window.KPTURuntime) {
  const ws = wsOf(rt);
  if (!ws || !(await hasFeature(rt, 'bargaining').catch(() => false))) return [];
  try {
    const rows = await rt.api(`/rest/v1/${TABLE}?workspace_id=eq.${enc(ws)}&status=eq.open&select=${HINT_SELECT}&order=created_at.desc&limit=50`, {singleFlight: false});
    const caseIds = [...new Set((Array.isArray(rows) ? rows : []).map(r => r?.case_id).filter(id => UUID.test(String(id))))];
    if (!caseIds.length) return [];
    const cases = await rt.api(`/rest/v1/app_bargaining_cases?workspace_id=eq.${enc(ws)}&id=in.(${caseIds.join(',')})&deleted_at=is.null&select=id,title,organization_id`, {singleFlight: false});
    const orgIds = [...new Set((Array.isArray(cases) ? cases : []).map(c => c?.organization_id).filter(id => UUID.test(String(id))))];
    const orgs = orgIds.length ? await rt.api(`/rest/v1/app_suborganizations?id=in.(${orgIds.join(',')})&select=id,name`, {singleFlight: false}) : [];
    return cleanHints(rows, cases, orgs);
  } catch { return []; }
}
/** [넣기]: {ok:true} 또는 {ok:false, reason}. 못 부르면 던진다. */
export const applyHint = (rt, id) => rt.api(`${RPC}app_bargaining_hint_apply`, {method: 'POST', body: {p_id: id}, singleFlight: false});
export const undoHint = (rt, id) => rt.api(`${RPC}app_bargaining_hint_undo`, {method: 'POST', body: {p_id: id}, singleFlight: false});
/** [아님]·그 되돌리기: 상태 칸만. to = 'rejected' | 'open'. */
export async function setHint(rt, id, to) {
  const ws = wsOf(rt), now = new Date().toISOString();
  if (!ws || (to !== 'rejected' && to !== 'open')) throw new Error('bad');
  const rows = await rt.api(`/rest/v1/${TABLE}?id=eq.${enc(id)}&workspace_id=eq.${enc(ws)}&status=eq.${to === 'open' ? 'rejected' : 'open'}&select=id`,
    {method: 'PATCH', prefer: 'return=representation', body: {status: to, decided_at: to === 'open' ? null : now, updated_at: now}});
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('not saved');
}
