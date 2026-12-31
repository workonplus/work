// FORGETWORK ①-c(요청 4411): 잊지 말기 '기다리는 것' 표(app_waiting_items)를 부르는 화면 쪽 유일한 파일. 그리는 곳은 forget-list.js 하나(유일한 renderer).
// 로그인 토큰 그대로 PostgREST를 부른다. 서버가 소유자 RLS + 운영자 기능(telegram|calls, restrictive 정책)으로 막고, 화면은 상태 칸(status·remind_at·decided_at·updated_at)만 고친다.
// 운영자 기능이 없으면 읽지 않는다(화면 숨김은 보안이 아님 — 서버가 어차피 막음). 표가 아직 없으면(DB 적용 전) 빈 목록. 기기 저장 없음.
import {hasFeature} from './my-features.js';
import {WAIT_SELECT, cleanWaiting, isLate, waitingPatch, waitingSource} from './forget-waiting-model.mjs';

const TABLE = 'app_waiting_items';
const enc = encodeURIComponent;
const wsOf = rt => rt.context?.read?.()?.workspace?.id || '';
export async function hasWaiting(rt) {
  const [t, c] = await Promise.all([hasFeature(rt, 'telegram').catch(() => false), hasFeature(rt, 'calls').catch(() => false)]);
  return !!(t || c);
}
export async function readWaiting(rt = window.KPTURuntime, state) {
  const ws = wsOf(rt);
  if (!ws || !(await hasWaiting(rt))) return [];
  try { return cleanWaiting(await rt.api(`/rest/v1/${TABLE}?workspace_id=eq.${enc(ws)}&status=eq.waiting&select=${WAIT_SELECT}&order=said_day.desc&limit=100`, {singleFlight: false})); }
  catch { if (state) state.failed = true; return []; }
}
// 새 텔레그램 줄의 방 이름(잊지 말기 목록에서만 — 원문이 앱에 없어 어느 방·언제인지 줄에 보인다). Map(방 → 이름). 못 읽었거나 텔레그램을 잠갔으면 빈 Map.
export async function readWaitingRooms(items, rt = window.KPTURuntime) {
  const keys = [...new Set((items || []).map(it => waitingSource(it.ref)?.room).filter(Boolean))], ws = wsOf(rt);
  if (!ws || !keys.length || window.KPTUFeatureLock?.hides?.('telegram')) return new Map();
  try {
    const rows = await rt.api(`/rest/v1/app_feed_rooms?workspace_id=eq.${enc(ws)}&room_key=in.(${keys.map(enc).join(',')})&select=room_key,room_label&limit=${keys.length}`, {singleFlight: false});
    return new Map((Array.isArray(rows) ? rows : []).map(r => [r.room_key, String(r.room_label || '')]));
  } catch { return new Map(); }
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
