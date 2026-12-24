// MTG-사업보고 6단계: 사업 보고 ↔ 프로젝트·담당조직 연결 읽기/쓰기의 한 곳(규칙은 report-links-model.mjs).
// 서버: 연결 표 app_record_links 의 '출처 회의' 줄 + 저장 함수 app_meeting_set_links(INVOKER, 소유자 RLS, 전부 아니면 전무).
// 연결 표·저장 함수(DB-2, 20261023023500)는 운영에 적용돼 있다. '적용 전' 옛 방식(app_meetings.project_id 한 곳으로 읽고 쓰기)은 앱 점검 10에서 걷었다.
import {targetsFromLinkRows,rpcTargets,targetList,linkedReportRows,setLinksErrorText,KIND_PROJECT} from './report-links-model.mjs';
import {word} from './brand/brand.mjs';
import {readPages} from './page-reads.mjs';

const enc=encodeURIComponent;
// 공용 실행기(KPTURuntime)에 로그인 맥락이 아직 안 깔렸으면 화면이 정한 맥락(__KPTU_BOOT_CONTEXT__)을 쓴다(workplace-detail.js wdCtx와 같은 기준).
// 화면 편의일 뿐이고, 같은 업무공간·소유자 확인은 서버(RLS·함수)가 한다.
export function reportRuntime(rt=window.KPTURuntime){
  if(!rt)return rt;
  const read=()=>rt.context?.read?.()||window.__KPTU_BOOT_CONTEXT__||null;
  return {...rt,context:{...(rt.context||{}),read}};
}
const rtOf=()=>reportRuntime();
const workspaceOf=rt=>{const id=rt.context?.read?.()?.workspace?.id;if(!id)throw new Error('로그인 상태를 확인하지 못했어요.');return id};
export const REPORT_FIELDS='id,title,series_name,round_no,meeting_at,created_at,updated_at,activity_kind,project_id';
const FK='app_record_links_source_meeting_id_fkey';

// 앱 점검 10(2026-12-24): 아래 칸·표가 서버에 있는지 접속마다 묻던 요청을 걷었다. 해당 DB 변경은 모두 운영에 적용돼 있다
// (docs/migration-history.md: 20261023023500 연결 줄 · 20261028191500 사업영역·다음 할 일 · 20261030090000 사업영역 없음 ·
// 20261110231000 참석인원, 장소 칸 포함). 서버에 묻지 않는다: 이미 읽은 사업 보고 줄이 있으면 그 줄에 칸이 있는지로 답하고(전과 같음),
// 읽은 줄이 없으면 '있음'으로 답한다(전에는 이때만 서버에 물었다). 연결 표(links)는 늘 '있음'이다.
// 부르는 곳(team.js·meeting-round-detail.js·business-area-fields.js)의 '없을 때' 가지와 읽은 줄로 정하는 길은 그 파일을 고치는 다음 PR에서 걷는다.
const noted=new Map();
const keyOf=(key,rt)=>(rt.context?.read?.()?.user?.id||'')+'|'+key;
const answer=(key,rt=rtOf())=>noted.get(keyOf(key,rt))??Promise.resolve(true);
export const resetProbes=()=>noted.clear();
// 이미 select=* 로 읽은 사업 보고 줄이 있으면 그 줄에 칸이 있는지로 답을 정해 둔다. 줄이 없으면 정하지 않는다(처음 정한 답을 지킨다).
export function noteColumnFromRows(key,column,rows,rt=rtOf()){
  const row=Array.isArray(rows)?rows.find(r=>r&&typeof r==='object'):null;if(!row)return;
  const k=keyOf(key,rt);
  if(!noted.has(k))noted.set(k,Promise.resolve(Object.hasOwn(row,column)));
}
export const linksAvailable=()=>Promise.resolve(true);
export const locationAvailable=(rt)=>answer('location',rt);
export const areaAvailable=(rt)=>answer('area',rt);
export const noteAreaFromMeetings=(rows,rt)=>noteColumnFromRows('area','business_area_id',rows,rt);
export const areaNoneAvailable=(rt)=>answer('areaNone',rt);
export const noteAreaNoneFromMeetings=(rows,rt)=>noteColumnFromRows('areaNone','business_area_none',rows,rt);
export const noteLocationFromMeetings=(rows,rt)=>noteColumnFromRows('location','location',rows,rt);
export const noteAttendeesFromMeetings=(rows,rt)=>noteColumnFromRows('attendees','attendees',rows,rt);
export const attendeesAvailable=(rt)=>answer('attendees',rt);

// 사업 보고 하나에 연결된 곳(프로젝트·조직) 목록.
export async function readReportTargets(meeting,rt=rtOf()){
  const id=typeof meeting==='string'?meeting:meeting?.id,ws=workspaceOf(rt);
  const rows=await rt.api(`/rest/v1/app_record_links?workspace_id=eq.${enc(ws)}&source_meeting_id=eq.${enc(id)}&status=eq.confirmed&select=id,project_id,organization_id,summary&order=id.asc`);
  return targetsFromLinkRows(rows);
}
// 모든 사업 보고의 연결 한 번에(화면 목록·결과의 '연결' 줄용): {meetingId: [target…]}.
// 둘째 인자(목록 또는 그 약속)는 옛 방식 때 쓰던 것이라 받기만 한다(부르는 곳 모양 그대로).
export async function readAllReportTargets(_meetings,rt=rtOf()){
  const map=new Map(),ws=workspaceOf(rt);
  const rows=await readPages(offset=>rt.api(`/rest/v1/app_record_links?workspace_id=eq.${enc(ws)}&source_meeting_id=not.is.null&status=eq.confirmed&select=id,source_meeting_id,project_id,organization_id,summary&order=id.asc&limit=1000&offset=${offset}`),{size:1000});
  for(const row of rows){const list=map.get(row.source_meeting_id)||[];list.push(row);map.set(row.source_meeting_id,list)}
  return new Map([...map].map(([id,rows])=>[id,targetsFromLinkRows(rows)]));
}
// 프로젝트·조직 화면: 이 곳에 연결된 사업 보고(모든 종류), 최근 순. 연결 줄 + 옛 project_id(프로젝트만)를 합친다.
export async function readLinkedReports(target,rt=rtOf()){
  const ws=workspaceOf(rt),col=target.kind===KIND_PROJECT?'project_id':'organization_id';
  // 연결 줄과 옛 project_id 읽기는 서로 기다리지 않는다(상세 화면 다시 읽기가 한 번 왕복으로 끝나게).
  const readLinked=rt.api(`/rest/v1/app_record_links?workspace_id=eq.${enc(ws)}&source_meeting_id=not.is.null&status=eq.confirmed&${col}=eq.${enc(target.id)}&select=id,summary,report:app_meetings!${FK}(${REPORT_FIELDS})&order=id.asc`);
  const readLegacy=target.kind===KIND_PROJECT?rt.api(`/rest/v1/app_meetings?workspace_id=eq.${enc(ws)}&project_id=eq.${enc(target.id)}&select=${REPORT_FIELDS}&order=meeting_at.desc.nullslast,created_at.desc`):Promise.resolve([]);
  const [linked,legacy]=await Promise.all([readLinked,readLegacy]);
  return {rows:linkedReportRows((linked||[]).filter(l=>l.report),legacy),available:true};
}
// 연결 고르기 창에 보일 모든 사업 보고(종류 무관), 최근 순 200건.
export async function readAllReports(rt=rtOf()){
  return rt.api(`/rest/v1/app_meetings?workspace_id=eq.${enc(workspaceOf(rt))}&select=${REPORT_FIELDS}&order=meeting_at.desc.nullslast,created_at.desc&limit=200`);
}
// 고른 곳으로 '그대로 맞추기'. meeting: {id, updated_at}. 반환 {ok, updated_at?, legacy?, skippedOrgs?, error?, message?}.
export async function saveReportTargets(meeting,targets,rt=rtOf(),summaries=null){
  const list=targetList(targets);
  let body;try{body=rpcTargets(list,summaries)}catch(e){return {ok:false,error:'INVALID_TARGETS',message:e.message}}
  try{
    const r=await rt.api('/rest/v1/rpc/app_meeting_set_links',{method:'POST',body:{p_meeting_id:meeting.id,p_meeting_updated_at:meeting.updated_at,p_targets:body}});
    if(r?.ok===true)return {ok:true,updated_at:r.updated_at||null,created:r.created,removed:r.removed};
    if(r?.ok===false)return {ok:false,error:r.error,message:setLinksErrorText(r.error)};
    return {ok:false,error:'RESULT_UNKNOWN',message:setLinksErrorText('RESULT_UNKNOWN')};
  }catch{return {ok:false,error:'RESULT_UNKNOWN',message:setLinksErrorText('RESULT_UNKNOWN')}}
}
// 옛 방식(서버 준비 전) 안내 글. 서버가 다 갖춰져 이제 쓰이지 않지만 부르는 곳이 이름을 가져가므로 남긴다(부르는 곳 정리 때 함께 지운다).
export const LEGACY_NOTE=word('담당조직과 둘째 사업영역 연결은 서버 준비가 끝난 뒤에 저장돼요. 첫 사업영역만 저장했어요.');

// 한 곳을 더하거나 빼기(프로젝트·조직 화면용): 지금 연결을 읽어 한 곳만 바꿔 다시 저장한다. 버전은 방금 읽은 것.
export async function changeOneTarget(meetingId,target,mode,rt=rtOf(),summaries=null){
  const ws=workspaceOf(rt);
  const row=(await rt.api(`/rest/v1/app_meetings?id=eq.${enc(meetingId)}&workspace_id=eq.${enc(ws)}&select=id,updated_at,project_id`))?.[0];
  if(!row)return {ok:false,error:'MEETING_MISSING',message:setLinksErrorText('MEETING_MISSING')};
  const current=await readReportTargets(row,rt);
  const same=t=>t.kind===target.kind&&t.id===target.id;
  const next=mode==='add'?(current.some(same)?current:[...current,{kind:target.kind,id:target.id}]):current.filter(t=>!same(t));
  if(next.length>20)return {ok:false,error:'INVALID_TARGETS',message:setLinksErrorText('INVALID_TARGETS')};
  return saveReportTargets(row,next,rt,summaries);
}
