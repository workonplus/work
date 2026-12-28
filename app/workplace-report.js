(()=>{
'use strict';
const rt=window.KPTURuntime;if(!rt)return;
let currentOrgId=null,reports=[],editingReport=null,reportSequence=0,reportView=0,reportRead=0,reportEditor=null,reportObservedScope=null;const reportAttempts=new Map();
const api=(path,options={})=>rt.api(path,options);
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function modal(open){
  if(!open){reportSequence++;reportEditor=null}
  const element=document.querySelector('#warDraftModal');
  if(!element)return;
  const wasHidden=element.classList.contains('hidden'),trigger=document.activeElement;
  element.classList.toggle('hidden',!open);
  element.setAttribute('aria-hidden',open?'false':'true');
  if(open&&wasHidden)window.KPTUA11y?.dialog.activate(element,{trigger,initialFocus:'#warSummary',onRequestClose:()=>modal(false)});
  else if(!open&&!wasHidden)window.KPTUA11y?.dialog.deactivate(element,{restoreFocus:true});
}

function install(){
  const slot=document.querySelector('#wdReportSlot');
  if(!slot||document.querySelector('#warPanel'))return;
  slot.insertAdjacentHTML('beforeend','<div id="warPanel"><div class="wd-head"><h4>주간 보고 기록</h4></div><div id="warReports"></div></div>');
  document.body.insertAdjacentHTML('beforeend',`<div id="warDraftModal" class="modal hidden" data-enter-save role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="warDraftTitle"><div class="modal-card medium-card"><div class="modal-head"><h2 id="warDraftTitle">주간 보고 수정</h2><button id="warDraftClose" class="icon-btn" type="button" aria-label="닫기">×</button></div><label>요약 · 주간 보고 본문<textarea data-autogrow id="warSummary" rows="7"></textarea></label><label>상세보고<textarea data-autogrow id="warDetail" rows="12"></textarea></label><div class="modal-action-footer"><div id="warDraftState" class="status"></div><div class="save-row"><button id="warSaveDraft" data-enter-save-submit class="secondary" type="button">수정 저장</button><button id="warFinalize" class="primary" type="button">검수 후 확정</button></div></div></div></div>`);
  document.querySelector('#warDraftClose').onclick=()=>modal(false);
  document.querySelector('#warSaveDraft').onclick=()=>saveReport(false);
  document.querySelector('#warFinalize').onclick=()=>saveReport(true);
  const style=document.createElement('style');
  style.id='warStyle';
  // DESIGN-단추정리 ①(조사표 #11 '줄 누르기'): 보고 줄마다 붙던 [열기] 테두리 단추를 없애고 줄 전체가 여는 단추(native button — 키보드 Enter·Space 그대로).
  style.textContent='.war-report{display:block;width:100%;box-sizing:border-box;text-align:left;font:inherit;color:inherit;border:1px solid var(--kptu-border);border-radius:10px;padding:9px;margin-top:7px;background:var(--kptu-surface-subtle);cursor:pointer}.war-report small{display:block;color:var(--kptu-muted)}.war-report .war-report-sum{display:block;white-space:pre-wrap;margin:5px 0 0;font-size:11px;line-height:1.5}';
  document.head.appendChild(style);
}

function render(){
  const box=document.querySelector('#warReports');
  if(!box)return;
  box.innerHTML=reports.length?reports.map(report=>`<button type="button" class="war-report" data-war-detail="${esc(report.id)}" aria-label="${esc(report.week_of)} 보고 열기"><small>${esc(report.week_of)} · ${report.status==='final'?'확정':'초안'}</small><span class="war-report-sum"><b>${esc(report.summary||'요약 없음')}</b></span></button>`).join(''):(globalThis.KPTUWait?.emptyHtml?.()||'');
}

function reportScope(){const epoch=rt.session?.epoch?.(),context=rt.context?.read?.(),owner=rt.session?.read?.()?.user?.id;return Number.isInteger(epoch)&&epoch>=0&&owner&&context?.user?.id===owner&&context?.workspace?.id?{owner,workspace:context.workspace.id,epoch}:null}
function reportSameScope(scope){const now=reportScope();return !!scope&&!!now&&['owner','workspace','epoch'].every(k=>scope[k]===now[k])}
function reportCurrent(e){return reportEditor===e&&e.sequence===reportSequence&&e.view===reportView&&currentOrgId===e.orgId&&editingReport?.id===e.id&&reportSameScope(e.scope)&&!document.querySelector('#warDraftModal')?.classList.contains('hidden')}
function reportKey(e){return [e.scope.owner,e.scope.workspace,e.scope.epoch,e.orgId,e.id].join(':')}
function reportDraft(){return JSON.stringify([document.querySelector('#warSummary')?.value??'',document.querySelector('#warDetail')?.value??''])}
function reportPath(e){return `/rest/v1/app_suborganization_weekly_reports?id=eq.${encodeURIComponent(e.id)}&organization_id=eq.${encodeURIComponent(e.orgId)}&select=*`}
function reportRow(e,rows,body){const row=Array.isArray(rows)&&rows.length===1&&rows[0];if(!row||row.id!==e.id||row.organization_id!==e.orgId||!Object.entries(body).every(([k,v])=>k==='updated_at'?Number.isFinite(Date.parse(row[k])):k==='finalized_at'?Date.parse(row[k])===Date.parse(v):JSON.stringify(row[k])===JSON.stringify(v)))throw new Error('주간 보고의 저장 결과를 확인하지 못했어요.');return row}
function reportNotice(e,text,check=false){if(!reportCurrent(e))return;const st=document.querySelector('#warDraftState');st.textContent=text;st.className='status';if(check){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='저장 결과 확인';b.onclick=()=>checkReport(e);st.append(document.createTextNode(' '),b)}}
function reportBusy(on){document.querySelector('#warSaveDraft').disabled=on;document.querySelector('#warFinalize').disabled=on}
async function checkReport(e){const key=reportKey(e),a=reportAttempts.get(key);if(!a||a.pending||a.reading||!reportCurrent(e))return;a.reading=true;const current=()=>reportCurrent(e)&&reportAttempts.get(key)===a;try{const rows=await api(reportPath(e),{expectedSessionEpoch:e.scope.epoch,singleFlight:false});if(!current())return;const row=reportRow(e,rows,a.body);Object.assign(editingReport,row);reports=reports.map(r=>r.id===row.id&&r.organization_id===e.orgId?structuredClone(row):r);reportAttempts.delete(key);reportNotice(e,'제출한 주간 보고는 확인했습니다. 현재 입력은 남겨두었습니다.')}catch{if(current())reportNotice(e,'저장 결과를 아직 확인하지 못했어요. 입력을 유지했으며 다시 저장하지 않았어요.',true)}finally{a.reading=false}}
async function load(){
  const orgId=currentOrgId,scope=reportScope(),read=++reportRead;if(!orgId)return;
  const rows=await api(`/rest/v1/app_suborganization_weekly_reports?organization_id=eq.${encodeURIComponent(orgId)}&select=*&order=week_of.desc&limit=30`,{expectedSessionEpoch:scope?.epoch??null,singleFlight:false});
  /* 읽는 사이 화면만 옮겼다 온 것(reportView)은 거르지 않는다 — 같은 조직의 목록이고, 거르면 기다림이 남는다 */if(read!==reportRead||orgId!==currentOrgId||(scope&&!reportSameScope(scope)))return;
  if(!Array.isArray(rows)||rows.some(r=>r.organization_id!==orgId))throw new Error('주간 보고 목록을 확인하지 못했어요.');reports=rows;render();
}

function detail(id){
  editingReport=reports.find(report=>report.id===id)||null;
  if(!editingReport||editingReport.organization_id!==currentOrgId)return;
  document.querySelector('#warSummary').value=editingReport.summary||'';
  document.querySelector('#warDetail').value=editingReport.detail||'';
  document.querySelector('#warDraftState').textContent='';
  const e={id:editingReport.id,orgId:editingReport.organization_id,scope:reportScope(),sequence:++reportSequence,view:reportView};reportEditor=e;if(e.scope)reportObservedScope={...e.scope};modal(true);
  const a=e.scope&&reportAttempts.get(reportKey(e));reportBusy(!!a?.pending);
  if(a?.pending){if(reportCurrent(e))document.querySelector('#warDraftState').innerHTML=globalThis.KPTUWait?.waitInlineHtml?.()||'';a.done.then(()=>{if(reportCurrent(e)){reportBusy(false);reportNotice(e,'앞선 요청이 끝났습니다. 현재 입력은 유지했습니다.',a.state==='unknown')}})}else if(a)reportNotice(e,'앞선 저장 결과를 먼저 확인해 주세요.',true);
}

async function saveReport(finalize){
  const e=reportEditor;if(!editingReport||!e)return;
  if(!e.scope||!reportSameScope(e.scope)){const st=document.querySelector('#warDraftState');st.textContent='로그인 상태를 확인하지 못했어요. 입력은 남겨두었습니다.';st.className='status error';return}if(!reportCurrent(e))return;
  const key=reportKey(e),old=reportAttempts.get(key);if(old?.pending||old?.state==='unknown'){reportNotice(e,'앞선 저장 결과를 먼저 확인해 주세요.',!old.pending);return}
  const summary=document.querySelector('#warSummary').value.trim(),detailText=document.querySelector('#warDetail').value.trim();if(!summary){reportNotice(e,'요약을 입력해 주세요.');return}
  const body={summary,detail:detailText||null,updated_at:new Date().toISOString()};if(finalize){body.status='final';body.finalized_at=editingReport.finalized_at||new Date().toISOString()}
  const a={body,draft:reportDraft(),pending:true,state:'pending'};a.done=new Promise(resolve=>a.finish=resolve);e.request=a;reportAttempts.set(key,a);reportBusy(true);reportNotice(e,'저장 중…');
  try{
    const rows=await api(reportPath(e),{method:'PATCH',body,prefer:'return=representation',expectedSessionEpoch:e.scope.epoch});const row=reportRow(e,rows,body);a.state='confirmed';
    if(!reportSameScope(e.scope))return;if(reportAttempts.get(key)===a)reportAttempts.delete(key);
    // The first confirmed finalization remains the baseline across editor lifetimes.
    if(currentOrgId===e.orgId){
      reports=reports.map(r=>r.id===row.id?structuredClone(row):r);
      if(editingReport?.id===e.id&&editingReport.organization_id===e.orgId)Object.assign(editingReport,row);
    }
    if(!reportCurrent(e))return;
    render();
    if(reportDraft()===a.draft){reportBusy(false);modal(false)}else reportNotice(e,'제출한 주간 보고는 저장했습니다. 추가 입력은 남겨두었습니다.');
  }catch(err){a.state=[401,403].includes(err?.status)?'rejected':'unknown';if(a.state==='rejected'&&reportSameScope(e.scope)&&reportAttempts.get(key)===a)reportAttempts.delete(key);reportNotice(e,a.state==='rejected'?'주간 보고 수정 권한을 확인해 주세요. 입력은 유지했습니다.':'저장 결과를 확인하지 못했어요. 입력을 유지했어요.',a.state==='unknown')}
  finally{a.pending=false;a.finish();if(e.request===a&&reportCurrent(e))reportBusy(false)}
}

// CC151-B: 이 목록은 조직 상세 맨 아래 작은 탭 [이전 요약] 안이라, 그 자리가 화면 가까이 왔을 때 읽는다. 그 전에는 앞 조직의 목록을 남기지 않는 빈 칸이고, 기다림은 읽기 시작할 때 그린다(미리 그리면 맨 위 진행 선이 끝없이 돈다).
function select(id){
  if(!id)return;
  if(id!==currentOrgId){reportView++;reportRead++;modal(false);reports=[];install();document.querySelector('#warReports')?.replaceChildren()}
  currentOrgId=id;install();
  const read=()=>{if(id!==currentOrgId)return;const box=document.querySelector('#warReports');if(box&&!box.childElementCount)box.innerHTML=globalThis.KPTUWait?.waitHtml?.({rows:2})||'';load().catch(err=>{console.error(err);if(id===currentOrgId&&!reports.length)failed()})};
  import('./photo-queue.mjs').then(({whenNear})=>whenNear(document.querySelector('#wdMoreSec'),read,'600px 0px')).catch(read);
}
function failed(){const box=document.querySelector('#warReports');if(box)box.innerHTML=globalThis.KPTUWait?.failHtml?.({retry:'data-war-retry'})||'주간 보고를 불러오지 못했어요.'}
function bind(){
  window.addEventListener('kptu:session-changed',()=>{if(reportSameScope(reportObservedScope))return;reportObservedScope=null;reportAttempts.clear();reportView++;reportRead++;modal(false);editingReport=null;reports=[];currentOrgId=null;document.querySelector('#warSummary').value='';document.querySelector('#warDetail').value=''});
  window.addEventListener('kptu:view-changed',()=>{reportView++;modal(false)});
  window.addEventListener('kptu:dialog-closed',event=>{if(['warDraftModal','wdModal'].includes(event.detail?.modal?.id)){reportSequence++;reportEditor=null}});

  window.addEventListener('kptu:workplace-detail-rendered',event=>select(event.detail?.id));
  document.addEventListener('click',event=>{const button=event.target.closest?.('[data-war-detail]');if(button)detail(button.dataset.warDetail);else if(event.target.closest?.('[data-war-retry]'))load().catch(err=>{console.error(err);failed()})});
}
async function init(){
  if(!(await rt.session.ensure()))return;
  install();bind();
  const modalElement=document.querySelector('#wdModal');
  if(modalElement?.dataset.orgId)select(modalElement.dataset.orgId);
}
init();
})();
