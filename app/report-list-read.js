// APP-낭비줄이기 ①: 사업 보고·자료실 목록은 화면이 쓰는 열만 받는다(select=*는 회의록 전문·자료 본문 글자까지 딸려 왔다).
// 목록 열은 코드에서 쓰는 열을 전수 확인해 고른 것이다(PR 본문 표). 본문이 필요한 곳은 따로 받는다:
//  - 회의 상세(meeting-round-detail.js)·AI 창(workflow-ai-v3.js)은 열 때 한 건을 select=*로 읽는다.
//  - 사업영역 달기 AI 추천(report-area-tag.js)은 추천 직전 그 줄의 글을 읽는다.
//  - 목록의 '일시'는 저장 시각이 직접 고른 값이 아닐 때만 전문 앞부분에서 시각을 읽으므로(meeting-when.js) 그런 줄의 전문만 더 받는다.
//  - 자료 글자(extracted_text)는 서버(검색·AI)만 읽는다.
// 열이 서버에 없어 읽기가 거절되면(칸이 늘어나기 전 서버) 예전처럼 select=*로 한 번 더 읽는다.
// 나가는 데이터 04(요청 4954): 자료·사업 보고·사업 나무 목록은 앱에 한 벌(list-sync.mjs, 약속 docs/design/list-sync.md)이다. 처음만 전부 받고, 그다음부터는
// 바뀐 것이 있는지만 물어 바뀐 줄만 받는다. 이 파일의 읽기 함수를 부르는 화면은 모두 그 한 벌을 쓴다. 판을 모르는 서버면 아래 예전 길로 통째로 읽는다.
import {storedTimeIsSet} from './meeting-when.js';
import {readPages,listOf} from './page-reads.mjs';
import {addLists,listHeld,listInfo,markField,readList,saveCount} from './list-sync.mjs';

export const MEETING_LIST_FIELDS='id,workspace_id,title,series_name,round_no,meeting_at,activity_kind,project_id,business_area_id,business_area_none,location,attendees,next_plan,result_status,finalized_at,created_by,created_at,updated_at';
export const DOCUMENT_LIST_FIELDS='id,workspace_id,project_id,meeting_id,organization_id,title,category,source,document_date,description,tags,drive_url,file_id,file_name,mime_type,file_size,auto_classified,classification_note,field_origin,previous_files,reclassify_needed,extraction_status,created_at,updated_at';
const MEETING_ORDER='order=meeting_at.desc';
const DOCUMENT_ORDER='order=document_date.desc.nullslast,created_at.desc';
const SPACE_ORDER='order=sort_order.asc,created_at.asc';
const TEXT_CHUNK=40;
// 사업 보고는 번호(id)까지 순서에 넣어 1,000줄씩 이어 읽는다(같은 일시가 쪽 경계에서 겹치거나 빠지지 않게).
const paged=(table,fields,order)=>(ws,offset)=>`/rest/v1/${table}?workspace_id=eq.${encodeURIComponent(ws)}&select=${fields},${markField(table)}&${order},id.asc&limit=1000&offset=${offset}`;
addLists({
  documents:{table:'app_documents',key:'id',page:1000,first:paged('app_documents',DOCUMENT_LIST_FIELDS,DOCUMENT_ORDER),order:[['document_date','time','desc.nullslast'],['created_at','time','desc'],['id','text']]},
  meetings:{table:'app_meetings',key:'id',page:1000,first:paged('app_meetings',MEETING_LIST_FIELDS,MEETING_ORDER),order:[['meeting_at','time','desc'],['id','text']]},
  spaces:{table:'app_spaces',key:'id',first:ws=>`/rest/v1/app_spaces?workspace_id=eq.${encodeURIComponent(ws)}&select=*,${markField('app_spaces')}&${SPACE_ORDER}`,order:[['sort_order','number'],['created_at','time']]},
});
// 지금 앱이 연 작업공간의 목록일 때만 한 벌을 쓴다. null = 예전 길.
const readShared=(name,workspaceId,onFresh)=>{const rt=globalThis.window?.KPTURuntime;return rt?.context?.read?.()?.workspace?.id===workspaceId?readList(name,{rt,onFresh}):null};

export const isColumnRefused=error=>{
  if(Number(error?.status)===400)return true;
  return /column|schema cache|PGRST204|42703/i.test(String(error?.message||error?.code||''));
};

async function readWithFallback(api,base,fields,order){
  try{return await api(`${base}&select=${fields}&${order}`)}
  catch(error){if(!isColumnRefused(error))throw error;return api(`${base}&select=*&${order}`)}
}

// LIB-연결줄다읽기(11/24): 서버는 한 번에 1000줄까지만 돌려준다(Supabase max rows). 자료가 1000개를 넘으면 나머지가 화면에서 빠지므로
// 1000줄씩 이어 읽는다(같은 순서 + id로 끊김 없이). 열이 거절되면 처음 한 번만 select=*로 바꿔 같은 방식으로 읽는다.
export const DOCUMENT_PAGE=1000;
// onFresh: 화면을 처음 열 때 — 다른 화면이 이미 받아 둔 한 벌이 있으면 기다리지 않고 그것을 주고, 뒤에서 맞춰 달라졌을 때만 새 줄로 부른다(list-sync.mjs readList).
export async function readDocuments(api,workspaceId,{page=DOCUMENT_PAGE,max=100000,onFresh=null}={}){
  const shared=await readShared('documents',workspaceId,onFresh);if(shared)return shared;
  const base='/rest/v1/app_documents?workspace_id=eq.'+workspaceId,order=DOCUMENT_ORDER+',id.asc';
  const all=fields=>readPages(async from=>listOf(await api(`${base}&select=${fields}&${order}&limit=${page}&offset=${from}`)),{size:page,max,key:'documents'});
  try{return await all(DOCUMENT_LIST_FIELDS)}
  catch(error){if(!isColumnRefused(error))throw error;return all('*')}
}

// 직접 고른 시각이 없는 줄(0시·초가 있는 값)만 전문이 필요하다. 그 줄의 번호만 모아 transcript_text를 더 받아 붙인다.
// 한 벌에서 온 줄이면 한 번 받은 전문을 줄 지문과 함께 들고(탭 메모리, 주인이 바뀌면 함께 버림) 지문이 바뀐 줄만 다시 받는다.
// 전문은 지문에 '크기'로만 들어가 있다. 전문을 고치는 길은 모두 고친 시각(updated_at)도 함께 바꿔 지문이 달라지지만(tests/list-docs-meetings.test.mjs가 지킴),
// 그러지 않는 고침이 생겨도 옛 시각이 오래 남지 않게 TEXT_KEEP_MS가 지나면 지문이 같아도 다시 받는다.
export const TEXT_KEEP_MS=30*60000;
async function addTimeText(api,workspaceId,rows){
  if(!Array.isArray(rows))return rows;
  const info=listInfo(rows),marks=info?.marks(),notes=info?.notes,now=Date.now();
  let need=rows.filter(m=>m&&m.id&&m.transcript_text===undefined&&Number.isFinite(Date.parse(m.meeting_at))&&!storedTimeIsSet(m.meeting_at));
  if(info){
    const ids=new Set(need.map(m=>m.id));for(const id of notes.keys())if(!ids.has(id))notes.delete(id);
    need=need.filter(m=>{const kept=notes.get(m.id);if(!kept||kept.mark!==marks.get(m.id)||now-kept.at>=TEXT_KEEP_MS)return true;m.transcript_text=kept.text;return false});
  }
  if(!need.length)return rows;
  const chunks=[];for(let i=0;i<need.length;i+=TEXT_CHUNK)chunks.push(need.slice(i,i+TEXT_CHUNK).map(m=>m.id));
  const pages=await Promise.all(chunks.map(ids=>api('/rest/v1/app_meetings?workspace_id=eq.'+workspaceId+'&id=in.('+ids.map(encodeURIComponent).join(',')+')&select=id,transcript_text')));
  const text=new Map();for(const page of pages)for(const row of page||[])text.set(row.id,row.transcript_text);
  for(const m of need)if(text.has(m.id)){m.transcript_text=text.get(m.id);notes?.set(m.id,{mark:marks.get(m.id),text:m.transcript_text,at:now})}
  return rows;
}

export async function readMeetings(api,workspaceId){
  const shared=await readShared('meetings',workspaceId);if(shared)return addTimeText(api,workspaceId,shared);
  const rows=await readWithFallback(api,'/rest/v1/app_meetings?workspace_id=eq.'+workspaceId,MEETING_LIST_FIELDS,MEETING_ORDER);
  return addTimeText(api,workspaceId,rows);
}

// 사업 나무(작업공간의 모든 줄). old: 판을 모르는 서버에서 읽는 예전 길(부르는 곳마다 거르기가 달라 부르는 쪽이 줄 수 있다).
export async function readSpaces(api,workspaceId,old=()=>api('/rest/v1/app_spaces?workspace_id=eq.'+workspaceId+'&select=*&'+SPACE_ORDER)){
  return (await readShared('spaces',workspaceId))||old();
}

// 다시 들어온 화면이 이미 보여 주는 두 목록을 뒤에서 맞춘다. 바뀐 것이 없으면 판 요청 하나로 끝나고 null(다시 그리지 않음), 있으면 두 목록의 새 줄.
// 묻는 사이 이 탭이 무엇이든 저장했으면 저장 전 답일 수 있어 버리고 한 번 더 묻는다(상관없는 저장 때문에 다른 기기의 바뀜을 놓치지 않게).
// 그 사이에도 또 저장했으면 null(다음에 들어올 때 다시 묻는다). 아직 안 읽었거나 판을 모르는 서버면 묻지 않고 null.
export async function readChangedReports(api,workspaceId,shown){
  if(!listHeld('meetings')||!listHeld('documents'))return null;
  const same=(now,before)=>listInfo(now)?.stamp===listInfo(before)?.stamp;
  for(let turn=0;turn<2;turn++){
    const started=saveCount();
    const [meetings,documents]=await Promise.all([readShared('meetings',workspaceId),readShared('documents',workspaceId)]);
    if(!meetings||!documents)return null;
    if(saveCount()!==started)continue;
    const meetingsChanged=!same(meetings,shown.meetings);
    if(!meetingsChanged&&same(documents,shown.documents))return null;
    await addTimeText(api,workspaceId,meetings);
    if(saveCount()===started)return {meetings,documents,meetingsChanged};
  }
  return null;
}

// 사업영역 달기 AI 추천 한 줄 분(전문·결정·특이사항). 읽지 못하면 빈 글.
export async function readMeetingBody(api,workspaceId,id){
  try{const rows=await api('/rest/v1/app_meetings?id=eq.'+encodeURIComponent(id)+'&workspace_id=eq.'+encodeURIComponent(workspaceId)+'&select=transcript_text,decisions,notes&limit=1');return rows?.[0]||{}}
  catch{return {}}
}
