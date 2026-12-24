import {isProject,select,active,archived,tops,kids,tree,basketProjects} from './project-catalog-model.mjs';
import {compareOrder,ordered,siblings,reorderPlan} from './project-order.mjs';
import {foldedSet,partitionTree} from './project-fold.mjs';
import {word} from './brand/brand.mjs';
import {readSpaces} from './report-list-read.js';
(()=>{
'use strict';
if(window.KPTUProjectCatalog)return;
// Canonical Web2 project catalog: one project rule and one hierarchy, shared by the project screen and the library.
// PRJ-순서바꾸기: every list keeps the one project order (project-order.mjs), whatever order its rows came in.
const selectOrdered=spaces=>ordered(select(spaces));
const topsOrdered=projects=>tops(ordered(projects));
const kidsOrdered=(projects,p)=>kids(ordered(projects),p);
// PRJ-목록접어두기: 접힌 프로젝트(스스로 접었거나 상위가 접힘)는 어느 목록에서나 맨 아래로 가고 folded 표시가 붙는다. 빠지지는 않는다.
const treeOrdered=projects=>{const rows=ordered(projects),folded=foldedSet(rows),parts=partitionTree(tree(rows),folded);return [...parts.open,...parts.folded.map(r=>({...r,folded:true}))]};
const basketOrdered=projects=>{const rows=ordered(projects),folded=foldedSet(rows),all=basketProjects(rows);return [...all.filter(x=>!folded.has(x.id)),...all.filter(x=>folded.has(x.id)).map(x=>({...x,folded:true}))]};
const label=(name,depth)=>depth>0?'　'.repeat(depth)+'↳ '+name:name;
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let state={workspaceId:null,userId:null,spaces:[],projects:[],loaded:false},key='',epoch=0,version=0,flight=null;
function publish({workspaceId,userId,spaces}){
  if(!workspaceId||!userId)return snapshot();
  const rows=Array.isArray(spaces)?spaces:[];
  version+=1;
  state={workspaceId,userId,spaces:rows,projects:selectOrdered(rows),loaded:true};
  const next=JSON.stringify([workspaceId,userId,rows.map(p=>[p.id,p.name,p.parent_id,p.status,p.sort_order,p.updated_at,isProject(p),p.metadata?.folded===true,p.metadata?.weekly_summary===false])]); // V93-BR5: 요약표 넣기·빼기가 바뀌어도 알린다(사업요약표가 다시 그림)
  if(next!==key){key=next;window.dispatchEvent(new CustomEvent('kptu:project-catalog-updated',{detail:{workspaceId,userId}}))}
  return snapshot()
}
async function fetchSpaces(workspaceId,userId){
  const api=window.KPTURuntime?.api;
  if(typeof api!=='function')throw new Error('앱이 아직 준비되지 않았어요.');
  // 나가는 데이터 04: 사업 나무도 한 벌(report-list-read.js readSpaces). force로 다시 읽어도 바뀐 것이 없으면 판만 묻는다. 내 줄만 거르기는 받은 줄에서 한다.
  let old=false;
  const rows=await readSpaces(api,workspaceId,()=>{old=true;return api(`/rest/v1/app_spaces?workspace_id=eq.${encodeURIComponent(workspaceId)}&owner_id=eq.${encodeURIComponent(userId)}&select=*&order=sort_order.asc,created_at.asc`)});
  return old?rows||[]:rows.filter(p=>p.owner_id===userId)
}
async function load({workspaceId,userId,force=false}={}){
  if(!workspaceId||!userId)return snapshot();
  const same=state.loaded&&state.workspaceId===workspaceId&&state.userId===userId;
  if(same&&!force)return snapshot();
  if(flight&&flight.workspaceId===workspaceId&&flight.userId===userId&&!force)return flight.promise;
  const started=epoch,seen=version;
  // A newer publish (e.g. the project screen after a mutation) wins over this slower read.
  const promise=fetchSpaces(workspaceId,userId).then(rows=>started===epoch&&seen===version?publish({workspaceId,userId,spaces:rows}):snapshot()).finally(()=>{if(flight?.promise===promise)flight=null});
  flight={workspaceId,userId,promise};
  return promise
}
function snapshot(){
  const {spaces,projects}=state;
  return {workspaceId:state.workspaceId,userId:state.userId,loaded:state.loaded,spaces,projects,active:active(projects),archived:archived(projects),tops:topsOrdered(projects),tree:treeOrdered(projects)}
}
// Classifies any project_id reference: visible project, hidden by archive, non-project space, or unknown.
function describe(id){
  if(!id)return {kind:'none',id:null,name:''};
  const visible=treeOrdered(state.projects).find(x=>x.project.id===id);
  if(visible)return {kind:'active',id,name:visible.project.name||'',depth:visible.depth,project:visible.project};
  const project=state.projects.find(p=>p.id===id);
  if(project)return {kind:'archived',id,name:project.name||'',project};
  const space=state.spaces.find(p=>p.id===id);
  if(space)return {kind:'legacy',id,name:space.name||'',project:space};
  return {kind:'missing',id,name:''}
}
function options(selected='',includeBlank=true){
  const rows=treeOrdered(state.projects);
  const current=selected?describe(selected):null;
  const retained=current&&current.kind!=='active'?`<option value="${escape(selected)}" selected disabled>[현재 연결·선택 불가] ${escape(current.name||selected)}</option>`:'';
  return (includeBlank?word('<option value="">사업영역 없음</option>'):'')+retained+rows.map(({project,depth,folded})=>`<option value="${escape(project.id)}"${folded?' class="kptu-folded-option" data-folded="1"':''}${project.id===selected?' selected':''}>${escape(label(project.name||word('이름 없는 사업영역'),depth))}</option>`).join('')
}
function reset(){epoch+=1;flight=null;key='';state={workspaceId:null,userId:null,spaces:[],projects:[],loaded:false}}
// A token refresh writes the session again for the same owner: keep the catalog and a read in flight for that owner (before
// the first publish state.userId is still empty, so it must not count as another owner). A new owner or sign-out resets.
window.addEventListener('kptu:session-changed',e=>{const next=e.detail?.session?.user?.id||'';if(next&&[state.userId,flight?.userId].every(id=>!id||id===next))return;reset()});
window.KPTUProjectCatalog={isProject,select:selectOrdered,active,archived,tops:topsOrdered,kids:kidsOrdered,tree:treeOrdered,basketProjects:basketOrdered,compareOrder,ordered,siblings,reorderPlan,label,options,publish,fetchSpaces,load,snapshot,describe,reset};
})();
