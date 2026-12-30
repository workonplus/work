// STUDY-TAB: 생활 › 공부의 서버 길(표 app_study, migration 20270131000000 — 주인만·전체 기능 작업공간만, 서버가 거절).
// 저장은 모두 서버다(기기 저장 없음). 고칠 때는 '내가 본 판(rev)'을 조건으로 보내 다른 기기가 먼저 고쳤으면 0줄 = StudyStale.
// AI는 ai-assist의 study_* 넷(받아쓰기·채점·묻기·새 문제). 녹음 소리는 받아쓰기 요청에만 싣고 어디에도 저장하지 않는다.
import {callAiAssist} from './basket-ai-summary.js';
import {AI_OFF_CODE, AI_OFF_TEXT as OFF} from './ai-on.mjs';

const TABLE = '/rest/v1/app_study', COLS = 'item,body,rev,created_at', enc = encodeURIComponent;
const wsOf = rt => rt.context?.read?.()?.workspace?.id || '';
export class StudyStale extends Error { constructor() { super('STUDY_STALE'); this.name = 'StudyStale'; } }
const at = (ws, topic, item) => `${TABLE}?workspace_id=eq.${enc(ws)}&topic=eq.${enc(topic)}&item=eq.${enc(item)}&select=${COLS}`;

export async function readState(topic, rt = window.KPTURuntime) {
  const ws = wsOf(rt); if (!ws) throw new Error('STUDY_NO_WORKSPACE');
  const rows = await rt.api(at(ws, topic, 'state'), {singleFlight: false});
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}
export async function listSpoken(rt = window.KPTURuntime) {
  const ws = wsOf(rt); if (!ws) throw new Error('STUDY_NO_WORKSPACE');
  const rows = await rt.api(`${TABLE}?workspace_id=eq.${enc(ws)}&topic=eq.speaking&item=neq.state&select=${COLS}&order=created_at.desc,item.desc&limit=200`, {singleFlight: false});
  return Array.isArray(rows) ? rows : [];
}
export async function addRow(topic, item, body, rt = window.KPTURuntime) {
  const ws = wsOf(rt); if (!ws) throw new Error('STUDY_NO_WORKSPACE');
  const rows = await rt.api(`${TABLE}?select=${COLS}`, {method: 'POST', prefer: 'return=representation', body: {workspace_id: ws, topic, item, body}, singleFlight: false});
  if (!Array.isArray(rows) || !rows[0]) throw new Error('STUDY_NOT_SAVED');
  return rows[0];
}
export async function putRow(topic, row, body, rt = window.KPTURuntime) {
  const ws = wsOf(rt); if (!ws) throw new Error('STUDY_NO_WORKSPACE');
  const rows = await rt.api(`${at(ws, topic, row.item)}&rev=eq.${row.rev}`, {method: 'PATCH', prefer: 'return=representation', body: {body, rev: row.rev + 1}, singleFlight: false});
  if (!Array.isArray(rows) || !rows[0]) throw new StudyStale();
  return rows[0];
}

/**
 * 과목마다 한 줄(state)을 맡는 저장기. change(고치는 함수)로만 고친다: 화면 값에 바로 적용하고 서버에는 뒤에서 모아 보낸다.
 * 다른 기기가 먼저 고쳤으면 서버 값을 다시 읽어 아직 못 보낸 고침을 그 위에 다시 적용한다(말없이 덮거나 버리지 않는다).
 */
export function stateBox(topic, clean, {rt = window.KPTURuntime, onFail = () => {}, onSaved = () => {}, wait = 600} = {}) {
  let row = null, body = clean({}), ops = [], timer = 0, busy = null;
  const copy = v => JSON.parse(JSON.stringify(v));
  async function send() {
    for (let turn = 0; ops.length && turn < 4; turn++) {
      const count = ops.length, out = copy(body);
      try { row = row ? await putRow(topic, row, out, rt) : await addRow(topic, 'state', out, rt); ops.splice(0, count); turn = -1; }
      catch (error) {
        // 0줄(판이 다름)이나 이미 있는 줄(다른 기기가 먼저 만듦)이면 다시 읽어 겹쳐 적용. 그 밖의 실패는 고침을 남겨 두고 알린다.
        const fresh = await readState(topic, rt);
        if (!(error instanceof StudyStale) && (fresh?.rev ?? 0) === (row?.rev ?? 0)) throw error;
        row = fresh; body = clean(fresh?.body); for (const op of ops) op(body);
      }
    }
  }
  const flush = () => { clearTimeout(timer); timer = 0; busy ||= send().then(() => { if (!ops.length) onSaved(); }, onFail).finally(() => { busy = null; }); return busy; };
  return {
    get value() { return body; },
    get dirty() { return ops.length > 0; },
    async load() { if (ops.length) await flush(); if (ops.length) return body; row = await readState(topic, rt); body = clean(row?.body); return body; },
    change(op, {now = false} = {}) { op(body); ops.push(op); clearTimeout(timer); if (now) void flush(); else timer = setTimeout(flush, wait); },
    flush,
  };
}

const CAP = '이번 달 AI 한도를 다 썼어요', READY = 'AI가 아직 준비되지 않았어요';
const TEXT = Object.freeze({offline: '인터넷이 끊겨 AI를 부르지 못했어요', daily_limit: '오늘 AI를 쓸 수 있는 횟수를 다 썼어요', monthly_limit: CAP, ai_monthly_cap: CAP, [AI_OFF_CODE]: OFF, feature_off: OFF, forbidden: OFF, not_ready: READY, unsupported_kind: READY, invalid_request: READY, ai_not_configured: '지금은 AI를 쓸 수 없어요', session_required: '다시 로그인한 뒤 눌러 주세요', ai_busy: 'AI가 바빠요 · 잠시 뒤 다시 눌러 주세요', ai_timeout: 'AI 답이 늦어 멈췄어요 · 다시 눌러 주세요'});
/** 반환 {ok:true, data} | {ok:false, message}. 던지지 않는다. */
export async function askStudy(body, {call = callAiAssist, rt = window.KPTURuntime} = {}) {
  const got = await call(body, {rt, timeoutMs: 90000}).catch(() => null);
  return got?.ok ? {ok: true, data: got.data} : {ok: false, message: TEXT[got?.code] || 'AI 답을 받지 못했어요 · 다시 눌러 주세요'};
}
