// FORGETWORK ①-c(요청 4411): 잊지 말기 '기다리는 것' 표(app_waiting_items)를 부르는 화면 쪽 유일한 파일. 그리는 곳은 forget-list.js 하나(유일한 renderer).
// 로그인 토큰 그대로 PostgREST를 부른다. 서버가 소유자 RLS + 운영자 기능(telegram|calls, restrictive 정책)으로 막고, 화면은 상태 칸(status·remind_at·decided_at·updated_at)만 고친다.
// 운영자 기능이 없으면 읽지 않는다(화면 숨김은 보안이 아님 — 서버가 어차피 막음). 표가 아직 없으면(DB 적용 전) 빈 목록. 기기 저장 없음.
import {hasFeature} from './my-features.js';
import {WAIT_SELECT, cleanWaiting, isLate, waitingPatch} from './forget-waiting-model.mjs';

const TABLE = 'app_waiting_items';
const enc = encodeURIComponent;
const wsOf = rt => rt.context?.read?.()?.workspace?.id || '';
export async function hasWaiting(rt) {
  const [t, c] = await Promise.all([hasFeature(rt, 'telegram').catch(() => false), hasFeature(rt, 'calls').catch(() => false)]);
  return !!(t || c);
}
export async function readWaiting(rt = window.KPTURuntime) { return (await readWaitingState(rt)).items; }
// 잊지 말기 목록용(기능 점검 12/28): 못 읽었으면 failed — 목록이 '없음' 대신 못 읽었다고 알린다.
export async function readWaitingState(rt = window.KPTURuntime) {
  const ws = wsOf(rt);
  if (!ws || !(await hasWaiting(rt))) return {items: [], failed: false};
  try { return {items: cleanWaiting(await rt.api(`/rest/v1/${TABLE}?workspace_id=eq.${enc(ws)}&status=eq.waiting&select=${WAIT_SELECT}&order=said_day.desc&limit=100`, {singleFlight: false})), failed: false}; }
  catch { return {items: [], failed: true}; }
}
// 홈 숫자용: 기다림이 끝난(지난) 줄. 못 읽으면 빈 목록. 숫자는 이 줄 가운데 안 본 것만 센다(forget-seen-model.mjs).
export async function readWaitingLate(rt = window.KPTURuntime, now = () => new Date()) {
  const at = now();
  return (await readWaiting(rt)).filter(it => isLate(it, at));
}
export async function setWaiting(rt, id, act, remindAt = null) {
  const ws = wsOf(rt), body = waitingPatch(act, new Date().toISOString(), remindAt);
  if (!ws || !body) throw new Error('bad');
  const rows = await rt.api(`/rest/v1/${TABLE}?id=eq.${enc(id)}&workspace_id=eq.${enc(ws)}&select=id`, {method: 'PATCH', prefer: 'return=representation', body});
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('not saved');
}
