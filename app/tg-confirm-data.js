// TGSEND2 PR4(요청 4636): 텔레그램 '보낼 글 확인'의 서버 읽기·쓰기 한 곳. 확인 칸(tg-confirm.js)과 맨 위 알림 줄(tg-confirm-notice.js)이 같은 값을 본다.
// - 기다리는 초안: app_tg_send_drafts_open(일반 로그인·허용된 작업공간만 — 서버가 정함) + 첨부는 app_tg_sends 주인 읽기 정책으로.
// - 보내기: tg-send ?action=app-confirm — 사람 단추(위임 열쇠 거절). 안 보냄: app_tg_send_app_cancel. 초안은 만들지 않는다.
// - 글 고치기: app_tg_send_app_edit(사람 화면만 — 위임 열쇠 거절). 받는 사람·파일은 보내지 않는다(서버도 받지 않음). 답(글·해시·기한)이 곧 화면 값이다.
// - 값은 메모리에만 둔다(기기 저장 없음). 로그인한 사람이 바뀌면 비운다.
import {draftView} from './tg-confirm-model.mjs';

const FN = '/functions/v1/tg-send', SENDS = '/rest/v1/app_tg_sends', ITEMS = '/rest/v1/app_tg_send_items', RPC = '/rest/v1/rpc/';
const UUID = /^[0-9a-f-]{36}$/i;
const JOB = 'id,status,recipient_count,draft_expires_at,confirmed_at,drafted_at,text,files';
const EMPTY = Object.freeze({allowed: false, always: false, drafts: []});
let value = null, flight = null, turn = 0;
const listeners = new Set();

export const waitingNow = () => value;
export function onWaiting(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function put(next) { value = next; for (const fn of listeners) { try { fn(next); } catch { /* 칸 하나의 실패가 다른 칸을 막지 않게 */ } } }

async function read(rt) {
  // 초안과 첨부를 따로 읽으므로 그사이 바뀌었으면(해시가 다름) 한 번 더 읽는다. 그래도 다르면 첨부 확인 전으로 본다.
  for (let again = 0; ; again++) {
    const out = await rt.api(`${RPC}app_tg_send_drafts_open`, {singleFlight: false});
    if (out?.allowed !== true) return EMPTY;
    const drafts = (Array.isArray(out.drafts) ? out.drafts : []).filter(d => UUID.test(String(d?.draft_id)));
    const rows = drafts.length ? await rt.api(`${SENDS}?select=id,content_hash,files&id=in.(${drafts.map(d => d.draft_id).join(',')})`, {singleFlight: false}) : [];
    const fit = d => (Array.isArray(rows) ? rows : []).find(r => r.id === d.draft_id && r.content_hash === d.content_hash);
    if (again || drafts.every(fit)) return {allowed: true, always: out.always_app === true, drafts: drafts.map(d => draftView(d, fit(d)?.files ?? [{pending: true}]))};
  }
}
/** 다시 읽기. 겹치면 하나로. 못 읽으면 던지고 앞 값은 그대로 둔다. */
export function refreshWaiting(rt = window.KPTURuntime) {
  if (flight) return flight;
  const mine = turn;
  flight = read(rt).then(next => { if (mine === turn) put(next); return next; }).finally(() => { if (mine === turn) flight = null; });
  return flight;
}

export const sendDraft = (rt, d) => rt.api(`${FN}?action=app-confirm`, {method: 'POST', body: {draft_id: d.id, content_hash: d.hash}, singleFlight: false, timeoutMs: 60000});
/** 보낼 글 고치기(글이 같으면 기한만 새로). 서버가 저장한 글·해시·기한으로 값을 바꿔 돌려준다. 거절은 던진다(까닭은 editCode로). */
export async function editDraft(rt, d, text) {
  const who = owner;
  const out = await rt.api(`${RPC}app_tg_send_app_edit`, {method: 'POST', body: {p_job: d.id, p_hash: d.hash, p_text: text}, singleFlight: false});
  if (out?.ok !== true || out.draft_id !== d.id || typeof out.text !== 'string') throw Object.assign(new Error('edit'), {serverCode: String(out?.reason || '')});
  const next = {...d, text: out.text, hash: String(out.content_hash), until: String(out.expires_at)};
  if (who === owner) {
    turn++; flight = null; // 저장보다 먼저 떠난 읽기가 늦게 와서 옛 글을 다시 보이지 않게 버린다
    if (value) put({...value, drafts: value.drafts.map(x => (x.id === d.id && x.hash === d.hash ? next : x))});
  }
  return next;
}
export const cancelDraft = (rt, id) => rt.api(`${RPC}app_tg_send_app_cancel`, {method: 'POST', body: {p_job: id}, singleFlight: false});
export async function setAlways(rt, on) {
  await rt.api(`${RPC}app_tg_send_always_set`, {method: 'POST', body: {p_on: on}, singleFlight: false});
  if (value) put({...value, always: on});
}
/** 보낸 일 하나의 지금 상태(서버 기록). id가 없으면 한 시간 안의 마지막 초안. */
export async function readJob(rt, id = '', now = Date.now()) {
  const where = id ? `id=eq.${id}` : `drafted_at=gte.${encodeURIComponent(new Date(now - 3600000).toISOString())}&order=drafted_at.desc`;
  const job = (await rt.api(`${SENDS}?select=${JOB}&${where}&limit=1`, {singleFlight: false}))?.[0];
  if (!UUID.test(String(job?.id))) return null;
  const items = await rt.api(`${ITEMS}?select=job_id,position,name,status,reason,reason_detail,peer_kind&job_id=eq.${job.id}`, {singleFlight: false});
  return {job, items: Array.isArray(items) ? items : []};
}
/** 첨부 그림 작은 보기(서버가 본인 드라이브에서 읽어 줌). 못 받으면 던진다. */
export async function photoUrl(rt, draftId, index) {
  if (!(await rt.session.ensure())) throw new Error('session');
  const r = await fetch(`${rt.config.url}${FN}?action=app-file`, {
    method: 'POST', cache: 'no-store', body: JSON.stringify({draft_id: draftId, index}),
    headers: {apikey: rt.config.key, Authorization: `Bearer ${rt.session.read()?.access_token}`, 'Content-Type': 'application/json'},
  });
  if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) throw new Error('photo');
  return URL.createObjectURL(await r.blob());
}

let owner = globalThis.window?.KPTURuntime?.session?.read?.()?.user?.id;
globalThis.window?.addEventListener?.('kptu:session-changed', event => {
  const next = event.detail?.session?.user?.id;
  if (next && next === owner) return; // 같은 사람의 열쇠 갱신
  owner = next; turn++; flight = null; put(null);
});
