import {seoulDateKey} from './meeting-time.js';
import {announceRecordSaved, projectUpdateDetail, orgUpdateDetail} from './record-saved.js';
import {word} from './brand/brand.mjs';
import {createOnce} from './create-once.mjs'; // 앱 점검 04: 답이 끊긴 새로 만들기를 다시 눌러도 하나만
// 화면이 정한 id로 새 줄을 넣고, '이미 있음'이면 그 id를 내 권한으로 다시 읽는다. 돌려주는 모양은 전처럼 줄 묶음.
const insertOnce=(rt,table,key,body)=>createOnce(`${table}:${key}`,body,{
  post:id=>rt.api('/rest/v1/'+table,{method:'POST',prefer:'return=representation',body:{id,...body}}),
  read:async id=>{const rows=await rt.api('/rest/v1/'+table+'?id=eq.'+encodeURIComponent(id),{singleFlight:false});return Array.isArray(rows)&&rows.length===1?rows:null}});
// Existing authenticated runtime remains responsible for session, RLS and save events.
// 만들기 답의 할 일은 목록 다시 읽기를 기다리지 않고 바로 알린다(task-new.mjs). quick: 빠른 입력은 누른 때 이미 줄이 있어 여기서 또 알리지 않는다.
export async function createGoogleTask({title,due=null,links=[],notes='',expectedSessionEpoch=null,quick=false}, rt=window.KPTURuntime) {
  const made=await rt.api('/functions/v1/google-tasks?action=create', {method:'POST',...(quick?{keepalive:true}:{}),...(expectedSessionEpoch==null?{}:{expectedSessionEpoch}),body:{action:'create',task_id:null,title,notes,due,links}});
  // 알린 뒤에 돌려준다(부른 쪽이 창을 닫을 때는 목록에 이미 있게). 첫 화면 무게를 늘리지 않게 쓸 때 부른다.
  if(!quick&&made?.ok===true){try{(await import('./task-new.mjs')).noteTaskMade(made.task,{links})}catch{/* 목록은 다음 읽기에서 */}}
  return made;
}
// ED③ 기록: doc (optional) is the new editor's saved form, written with the letters in the same insert (설계 3.1·11.3).
// MTG-기록겹침거르기: 저장된 행(id)을 돌려받아(return=representation) 저장이 끝난 뒤 겹침 확인에 알린다. 알림은 저장 결과를 바꾸지 않는다.
// ORG-기록하나로 O-4(설계 record-one.md 2-2): 어디서 넣었나(source_kind user·update·feed·memorable)와 원래 줄 번호(source_id)를 함께 남긴다.
// user는 원래 줄이 없다(DB 검사: user·null ↔ source_id null). 안 주면 칸을 보내지 않는다(null = 직접 쓰기로 봄). 기록 날짜(occurred_at)·기간 끝 날(end_day)은 주면 넣고, 안 주면 서버 기본값(지금).
// ORG-기록입력날짜: day_none=true(날짜 없음 기록)는 고른 때만 보낸다(DB 적용 전 서버에 없는 칸이라 기본은 보내지 않음).
export async function saveOrganizationUpdate({organization_id,raw_text,created_by,doc=null,occurred_at=null,end_day=null,day_none=false,source_kind=null,source_id=null}, rt=window.KPTURuntime) {
  const kind=['update','feed','memorable'].includes(source_kind)&&source_id?source_kind:source_kind==='user'?'user':null;
  const body={organization_id,raw_text,created_by,...(doc?{doc}:{}),...(occurred_at?{occurred_at}:{}),...(end_day?{end_day}:{}),...(day_none===true?{day_none:true}:{}),...(kind?{source_kind:kind}:{}),...(kind&&kind!=='user'?{source_id}:{})};
  let rows;
  // 같은 원래 줄을 같은 조직에 두 번 넣으면 DB 고유 색인이 거절한다(409) — 이미 들어간 것이므로 저장된 것으로 본다.
  // 원래 줄이 있는 기록은 위 고유 색인이 막는다. 직접 쓴 기록은 화면이 정한 id로 보내 다시 눌러도 하나만 생긴다(앱 점검 04).
  try{rows=kind&&kind!=='user'?await rt.api('/rest/v1/app_suborganization_updates', {method:'POST',prefer:'return=representation',body}):await insertOnce(rt,'app_suborganization_updates',`${created_by}:${organization_id}`,body);}
  catch(e){if(kind&&kind!=='user'&&e?.status===409)return [];throw e;}
  announceRecordSaved(orgUpdateDetail(rows,{organization_id,raw_text}));
  // RECORD-한줄AI요약: 긴 글이면 서버 AI 한 줄을 부탁한다(기다리지 않음, 실패해도 저장은 그대로 — 화면은 임시 한 줄).
  const savedId=Array.isArray(rows)?rows[0]?.id:null;
  if(savedId)void import('./record-one-line-ai.js').then(m=>m.requestRecordOneLine(String(savedId),raw_text,{rt})).catch(()=>{});
  return rows;
}
// 일정 만들기에서 프로젝트를 고른 경우: 프로젝트 화면의 주요 일정과 같은 표·같은 행 모양으로 저장.
// 같은 google_event_id가 이미 있으면 새로 만들지 않아 재시도·연타에도 한 번만 생긴다.
export async function saveProjectMilestone({id,project_id,title,start_at,notes=null,google_calendar_id,google_event_id,created_by,expectedSessionEpoch=null}, rt=window.KPTURuntime) {
  if(!project_id||!google_calendar_id||!google_event_id)throw new Error(word('사업영역 연결 정보가 부족합니다.'));
  const epoch=expectedSessionEpoch==null?{}:{expectedSessionEpoch};
  const rows=await rt.api('/rest/v1/app_project_milestones?project_id=eq.'+encodeURIComponent(project_id)+'&select=id,google_event_id', {singleFlight:false,...epoch});
  if(!Array.isArray(rows))throw new Error('주요 일정 목록을 확인하지 못했어요.');
  const found=rows.find(x=>x.google_event_id===google_event_id);
  if(found)return {id:found.id,existing:true};
  const body={id,project_id,workstream_id:null,title,milestone_type:'action',status:'planned',start_at,end_at:null,notes,event_id:null,child_project_id:null,sort_order:(rows.length+1)*10,created_by,google_calendar_id,google_event_id};
  await rt.api('/rest/v1/app_project_milestones', {method:'POST',body,prefer:'return=representation',...epoch});
  return {id,existing:false};
}
// CAL-일정사업영역: 일정의 사업영역은 따로 저장하지 않고 위와 같은 '사업영역 주요 일정' 행(같은 google_event_id, 사업영역마다 한 행)이다.
// 일정 창은 열 때 이 행들을 읽어 고른 사업영역으로 보이고(eventAreaRows), 저장 때 고른 것과 맞춘다(syncEventAreas).
// seriesId(요청 5206번) = 반복 일정의 묶음 id. 묶음 전체에 건 사업영역(새 반복 일정을 만들 때 고른 것)도 그 회차에 보인다.
export async function eventAreaRows(google_event_id, rt=window.KPTURuntime, {expectedSessionEpoch=null,seriesId=null}={}) {
  if(!google_event_id)return [];
  const rows=await rt.api('/rest/v1/app_project_milestones?google_event_id='+(seriesId&&seriesId!==google_event_id?'in.('+[google_event_id,seriesId].map(v=>'"'+String(v).replace(/["\\]/g,'')+'"').map(encodeURIComponent).join(',')+')':'eq.'+encodeURIComponent(google_event_id))+'&select=id,project_id', {singleFlight:false,...(expectedSessionEpoch==null?{}:{expectedSessionEpoch})});
  if(!Array.isArray(rows))throw new Error(word('사업영역 연결을 확인하지 못했어요.'));
  return rows.filter(r=>r?.id&&r?.project_id).map(r=>({id:String(r.id),project_id:String(r.project_id)}));
}
// had: the rows read on open (kept up to date here, so a retry after a half-done save only does what is left).
// next: every project id that should stay linked (chosen ones plus ones the window did not offer, e.g. an archived area).
// A newly chosen area gets a milestone row (saveProjectMilestone, never twice); an area taken off loses its row only (the Google event stays).
export async function syncEventAreas({had,next,title,start_at,notes=null,google_calendar_id,google_event_id,created_by,expectedSessionEpoch=null}, rt=window.KPTURuntime) {
  const want=new Set([...(next||[])].map(String)),have=new Set(had.map(r=>r.project_id)),epoch=expectedSessionEpoch==null?{}:{expectedSessionEpoch};
  for(const project_id of want){
    if(have.has(project_id))continue;
    const r=await saveProjectMilestone({id:crypto.randomUUID(),project_id,title,start_at,notes,google_calendar_id,google_event_id,created_by,expectedSessionEpoch},rt);
    had.push({id:String(r.id),project_id});have.add(project_id);
  }
  const drop=had.filter(r=>!want.has(r.project_id));
  if(drop.length){
    await rt.api('/rest/v1/app_project_milestones?google_event_id=eq.'+encodeURIComponent(google_event_id)+'&id=in.('+drop.map(r=>encodeURIComponent(r.id)).join(',')+')', {method:'DELETE',...epoch});
    for(const r of drop)had.splice(had.indexOf(r),1);
  }
  return had;
}
// UI-홈업데이트선택: same table and row shape as the project screen's progress input (project-system-v3.js saveRecordInput).
// ED③ 기록: doc (optional) is the new editor's saved form, kept with the letters (summary) in the same insert.
export async function saveProjectProgress({project_id,raw_text,created_by,doc=null}, rt=window.KPTURuntime) {
  const body={project_id,workstream_id:null,author_id:created_by,status_label:null,summary:raw_text,next_step:null,effective_on:seoulDateKey(),metadata:{},...(doc?{doc}:{})};
  const rows=await insertOnce(rt,'app_project_progress_updates',`${created_by}:${project_id}`,body);
  announceRecordSaved(projectUpdateDetail(rows,{project_id,summary:raw_text,effective_on:body.effective_on}));
  return rows;
}
