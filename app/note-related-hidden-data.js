// NOTE-관련숨기기(요청 3639번 ③ 가안, 사용자 결정 2026-12-11): 노트 읽기 '관련' 칸에서 ✕로 뺀 줄을 서버 표 app_note_related_hidden
// (migration 20261211091000)에 읽고 쓰는 한 곳. 기존 owner-RLS REST 길(rt.api)만 쓴다. 기기 저장 없음.
// - 서버가 막는 것: 남의 작업공간, 다른 작업공간 노트·자료, 고치기(권한 없음). 한 노트·한 대상은 한 줄(같은 줄을 또 넣으면 이미 숨긴 것으로 본다).
// - 표가 아직 없으면(DB 적용 전·되돌린 뒤, PostgREST 404/PGRST205) ready=false: 관련 칸은 지금처럼 그리고 ✕만 두지 않는다.
import {readRows} from './page-reads.mjs';
const TABLE = '/rest/v1/app_note_related_hidden';
const enc = encodeURIComponent;
const ws = rt => { const id = rt?.context?.read?.()?.workspace?.id; if (!id) throw new Error('작업공간을 확인하지 못했어요.'); return id; };
const errText = error => `${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`;

// 이 작업공간에서 숨긴 줄 모두(노트 하나에 몇 줄이라 작다) → {ready, rows}.
export async function readRelatedHidden(rt = globalThis.window?.KPTURuntime) {
  try {
    const rows = await readRows(rt, `${TABLE}?workspace_id=eq.${enc(ws(rt))}&select=note_id,target_kind,target_id&order=id.asc`, {soft: true});
    return {ready: true, rows};
  } catch (error) {
    return {ready: false, rows: [], missing: /404|PGRST205|42P01|app_note_related_hidden/.test(errText(error))};
  }
}
export async function addRelatedHidden(noteId, kind, targetId, rt = globalThis.window?.KPTURuntime) {
  const body = {workspace_id: ws(rt), note_id: noteId, target_kind: kind, target_id: targetId};
  try { await rt.api(TABLE, {method: 'POST', prefer: 'return=minimal', body, singleFlight: false}); }
  catch (error) { if (!/409|23505/.test(errText(error))) throw error; }
  return true;
}
export async function removeRelatedHidden(noteId, kind, targetId, rt = globalThis.window?.KPTURuntime) {
  await rt.api(`${TABLE}?workspace_id=eq.${enc(ws(rt))}&note_id=eq.${enc(noteId)}&target_kind=eq.${enc(kind)}&target_id=eq.${enc(targetId)}`, {method: 'DELETE', prefer: 'return=minimal', singleFlight: false});
  return true;
}
