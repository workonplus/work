import {word} from './brand/brand.mjs';
import {registerScreenFind,findFor} from './screen-find.js'; // S70-54 UI-검색창하나로 · S70-67 비슷한 것 찾기(공용 판정)
import {emptyHtml, emptyActionHtml, waitHtml, failHtml} from './wait-state.js';
import {ORG_MENU_WORDS as OW,ORG_FILES_FOLDER_ITEM,ORG_SETTINGS_ITEM} from './menu-words.mjs'; // ORGM1: 화면 ⋯ 항목·'목록 구분' 글자 한 곳
import {saveColumns,saveAsking,changedOnly} from './save-guard.mjs'; // 앱 점검 03: 이름을 고치는 사이 다른 곳에서 바뀌었으면 묻는다
import {dropInviteToken} from './collab-groups-model.mjs'; // ORGM1: 받은 초대 링크(?join=)는 주소에서 지우기만(묶음 칸은 화면에서 내림)
const kptuHoldToast=(el,opt)=>{el.classList.remove('hidden');import('./small-notice.js').then(m=>m.holdToast(el,opt)).catch(()=>{})}; // UI-작은알림자리: 일반 스크립트라 동적 import(#toast 위쪽·2초·올려 두면 멈춤)
(()=>{
'use strict';
const notify=(text,opt)=>import('./small-notice.js').then(m=>m.notify(text,opt)).catch(()=>{}); // UI-알림창정리: 일반 스크립트라 공용 작은 알림을 동적 import로

const rt=window.KPTURuntime;
let summaryRun=0,summaryFlight=null,summaryDirty=false;
let soUser=null,soWorkspace=null,soRole=null,soMembers=[],soProfiles=[],soOrganizations=[],soAssignments=[],soEditing=null,soBound=false;
const api=(path,options={})=>rt.api(path,options);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nameOf=id=>soProfiles.find(x=>x.user_id===id)?.display_name||id?.slice(0,8)||'팀원';
const norm=v=>String(v??'').trim().toLocaleLowerCase('ko-KR');
const isAdmin=()=>['owner','admin'].includes(soRole);
const canEdit=o=>isAdmin()||o?.created_by===soUser?.id;
function toast(msg){const t=document.querySelector('#toast');if(!t)return;t.textContent=msg;kptuHoldToast(t)}
function setStatus(el,msg,type=''){if(!el)return;el.textContent=msg||'';el.className='status'+(type?' '+type:'');if(type==='error'){el.setAttribute('role','alert');el.removeAttribute('aria-live')}else{el.setAttribute('role','status');el.setAttribute('aria-live','polite')}}
function setBusy(btn,busy){if(!btn)return;btn.disabled=!!busy;if(busy)btn.setAttribute('aria-busy','true');else btn.removeAttribute('aria-busy')}
async function context(){if(!rt?.session||!(await rt.session.ensure()))return false;const shared=rt.context?.read?.()||window.__KPTU_BOOT_CONTEXT__;if(shared?.user?.id&&shared?.workspace?.id){soUser=shared.user;soWorkspace=shared.workspace.id;soRole=shared.membership?.role||null}else{soUser=await api('/auth/v1/user');const ms=await api(`/rest/v1/app_workspace_members?user_id=eq.${soUser.id}&select=workspace_id,role&limit=1`);if(!ms?.length)return false;soWorkspace=ms[0].workspace_id;soRole=ms[0].role}soMembers=[];soProfilesRead=api('/rest/v1/app_profiles?select=user_id,display_name').then(rows=>{soProfiles=Array.isArray(rows)?rows:[]});soProfilesRead.catch(()=>{});return true}
// V93-PF1(요청 3880): 담당자 이름(프로필) 읽기는 목록 읽기와 함께 보낸다 — 전에는 이름을 다 받은 뒤에야 목록을 읽어 왕복 한 번이 늘 앞에 섰다. 목록 그리기(load)가 둘 다 기다린다.
let soProfilesRead=Promise.resolve();
async function ensureMembers(){if(soMembers.length)return soMembers;soMembers=await api(`/rest/v1/app_workspace_members?workspace_id=eq.${soWorkspace}&select=user_id,role`);return soMembers}
function assignedIds(id){return soAssignments.filter(x=>x.organization_id===id).map(x=>x.user_id)}
function actualNames(o){return assignedIds(o.id).map(nameOf).filter(Boolean)}
function effectiveNames(o){const actual=actualNames(o);return actual.length?actual:(o.default_assignee_name?[String(o.default_assignee_name).trim()].filter(Boolean):[])}
// ORG-고르기통일: the event and Google event checks are pickers, so they offer my organizations by the app's one rule
// (my-organizations.js; nothing when nothing is assigned, as before). The 담당조직 list itself keeps myOrganizations() below.
let soPickRule=null;
function pickerOrganizations(){return soPickRule?soPickRule(soOrganizations,soAssignments.filter(x=>x.user_id===soUser?.id),{whenNone:'none'}):[]}
function myOrganizations(){const myName=soUser?.id?nameOf(soUser.id):'';return soOrganizations.filter(o=>{const ids=assignedIds(o.id);if(ids.includes(soUser?.id))return true;return !ids.length&&!!myName&&norm(o.default_assignee_name)===norm(myName)})}
function assigneeMarkup(o){const actual=actualNames(o);if(actual.length)return actual.map(n=>`<span class="so-chip">${esc(n)}</span>`).join('');if(o.default_assignee_name)return `<span class="so-chip">${esc(o.default_assignee_name)}</span><span class="so-planned-note">계정 연결 전</span>`;return '<span class="updated">담당자 미지정</span>'}
// ORG-쟁의단계 다듬기 ③(2026-10-24 11:08): 화면 전체 ⋯(담당조직 메뉴)는 첫 묶음 머리줄이 아니라 화면 제목 '담당조직' 줄 오른쪽에 둔다(바구니 머리줄과 같은 방식:
// 폰은 위 머리줄 "담당조직" 오른쪽으로 올라가고, 761px~는 본문 제목 줄 오른쪽). 묶음이 바뀌어도 자리가 그대로다.
// UI-전수디자인점검 F07: 머리줄은 #soTeamSection의 첫 칸이다. PC(761px~)에서는 ⋯ 하나만 담은 빈 줄을 두지 않고, 목록 칸 맨 위 줄(첫 묶음 머리줄 높이)
// 오른쪽 끝에 겹쳐 놓는다(suborganizations.css). 목록 HTML은 다시 그려지므로 ⋯는 목록 안에 넣지 않는다.
// S71-35 ORG-조직관리로모으기(2026-11-26 사용자): 맨 위 [+ 담당조직] 단추는 없앴다 — 추가는 ⋯ 맨 위 '새 담당조직'(머리줄 '… · 찾기 · [+]'의 예외, docs/design-decisions.md).
// ORG-머리줄한줄(S70-53, 2026-11-25 사용자): ⋯(#soTeamTools, 옛 [+ 담당조직] 자리 포함)는 화면 이름 줄 오른쪽 끝(폰·폴드 앱 머리 줄, PC 맨 위 줄 검색 칸 오른쪽)으로 —
// 자리 옮기기는 공용 screen-tools.js. 누름 처리는 지금처럼 document 위임(bind)이라 자리가 바뀌어도 그대로다. 머리줄 안에는 읽기 프로그램용 제목만 남는다.
function installTeamHead(section){if(document.querySelector('#soTeamHead'))return;section.insertAdjacentHTML('afterbegin',word('<div id="soTeamHead" class="so-team-head"><h2 class="so-team-title screen-title">조직 관리</h2><div id="soTeamTools" class="screen-tools so-team-tools">')+word('<button id="soTeamMore" class="icon-btn so-team-more" type="button" data-ctx="screen" aria-haspopup="true" aria-expanded="false" aria-label="조직 관리 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button></div></div>'));
 import('./screen-tools.js').then(m=>m.mountScreenTools('team',document.querySelector('#soTeamTools'))).catch(err=>console.error('screen tools',err))}
// S70-54 UI-검색창하나로: 맨 위 칸이 '조직 관리에서 찾기'를 겸한다 = 담당조직 이름 거르기(renderTeam 안, 서버 검색 없음). 단추 자리는 위 screen-tools.js 그대로.
let soQuery='',soFindText='';
registerScreenFind('team',{label:word('조직 관리에서 찾기'),active:()=>{const v=document.querySelector('#teamView');return !!v&&!v.classList.contains('hidden')&&!!document.querySelector('#soTeamSection')},value:()=>soQuery?soFindText:'',
  marks:'#soOrganizationList [data-so-org]',
  apply:(raw,{again}={})=>{soFindText=String(raw??'');const next=norm(soFindText);if(next===soQuery&&!again)return;soQuery=next;renderTeam()}});
function installTeam(){const team=document.querySelector('#teamView');if(!team)return false;let section=document.querySelector('#soTeamSection');if(!section){section=document.createElement('section');section.id='soTeamSection';section.className='so-team-section';section.innerHTML='<div id="soOrganizationList" class="so-list"></div>';team.appendChild(section)}installTeamHead(section);if(!document.querySelector('#wdDetailPane'))section.insertAdjacentHTML('beforeend',word('<aside id="wdDetailPane" class="so-pane" aria-label="담당조직 상세"></aside>'));return true}
// ORG-PC좌우: on a PC the organization shown on the right (workplace-detail.js, kptu:workplace-selection) is marked in the list.
let soSelected=null;
function paintSelection(){document.querySelectorAll('#soOrganizationList [data-so-org]').forEach(row=>{const on=!!soSelected&&row.dataset.soOrg===soSelected;row.classList.toggle('is-selected',on);if(on)row.setAttribute('aria-current','true');else row.removeAttribute('aria-current')})}
function installModals(){if(document.querySelector('#soEditModal'))return;document.body.insertAdjacentHTML('beforeend',word(`<div id="soGroupModal" class="modal hidden" data-enter-save role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="soGroupHeading"><div class="modal-card small-card"><div class="modal-head"><div><h2 id="soGroupHeading">${OW.newSection}</h2></div><button class="icon-btn" data-so-close="soGroupModal" type="button" aria-label="닫기">×</button></div><label>${OW.section} 이름<input id="soGroupName" type="text" maxlength="20" autocomplete="off" placeholder="예: 병원, 지방공기업"></label><div class="modal-action-footer"><div id="soGroupStatus" class="status"></div><button id="soSaveGroup" data-enter-save-submit class="primary wide" type="button">저장</button></div></div></div><div id="soEditModal" class="modal hidden" data-enter-save role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="soEditHeading"><div class="modal-card small-card"><div class="modal-head"><div><h2 id="soEditHeading">담당조직 추가</h2></div><button class="icon-btn" data-so-close="soEditModal" type="button" aria-label="닫기">×</button></div><label>조직명<input id="soEditName" type="text" maxlength="60" autocomplete="off"></label><label>종류<input id="sofEditType" type="text" maxlength="80" autocomplete="off" placeholder="예: 업종, 지역, 상급단체처럼 내가 나누는 이름"></label><div class="modal-action-footer"><div id="soEditStatus" class="status"></div><button id="soSaveOrg" data-enter-save-submit class="primary wide" type="button">저장</button></div></div></div><div id="soAssignModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="soAssignHeading"><div class="modal-card small-card"><div class="modal-head"><div><h2 id="soAssignHeading">담당자 지정</h2></div><button class="icon-btn" data-so-close="soAssignModal" type="button" aria-label="닫기">×</button></div><div id="soAssignMembers" class="so-admin-members"></div><div class="modal-action-footer"><div id="soAssignStatus" class="status"></div><button id="soSaveAssignees" class="primary wide" type="button">담당자 저장</button></div></div></div>`))}
// TASK-조직순서 / D-4c: one surface box per shared organization group.
// UI-디자인기준 3/3: the list heading is the group name with "N곳" on the right.
// MULTI ②-3: 묶음을 정하지 않은 사람(묶음은 조직 보고 화면 [+ 묶음])은 묶음 이름 없이 가나다순 한 목록.
const ordered=(list,item,headings=false)=>(headings=headings&&window.KPTUOrganizationOrder.hasGroups?.()!==false,window.KPTUOrganizationOrder.groups(list)).map(g=>`<div class="so-org-group">${headings?`<div class="so-group-card"><div class="so-group-heading"><span>${esc(window.KPTUOrganizationOrder.groupName(g[0]))}</span><span class="so-group-count">${g.length}곳</span></div>`:''}${g.map(item).join('')}${headings?'</div>':''}</div>`).join('');
// One renderer for the list. The list is read twice on the way in (module start, then entering team); the same rows are not rebuilt,
// so a row someone is about to tap (or has focus on) is not swapped out under them. Selection, stage tags and dots repaint on top as before.
let soRecency=null,soTeamHtml=null,soTeamBox=null,soGroupsMod=null,soGroupEditing=null;
// HELP-처음안내삭제(2026-12-11 사용자 요청 "이런 안내 흔적 다 없애기로 하지 않았나"): 서버에서 읽은 내 담당조직이 하나도 없으면 목록 자리에 설명·단계·예시 없이
// 만드는 단추 하나만 그린다(읽기 전은 기존 '없음' 빈 줄). 단추는 ⋯ '새 담당조직'과 같은 창을 연다. 조직이 생기면 목록이 대신 그려진다(숨김이 아니라 그리는 조건).
let soLoadedFor=null;
// 요청 4513번(사용자 '빈 조직과 불러오는 중인 조직을 구분'): 다 읽기 전에는 '없음'이 아니라 공용 기다림(움직이는 회색 빈 줄),
// 다 읽은 뒤 0곳이면 '담당조직 없음 [새 담당조직]' 한 줄(공용 emptyActionHtml). 관리자가 아니면 단추 없이 '담당조직 없음'.
let soLoadFailed=null;
const soEmptyHtml=()=>soLoadFailed&&soLoadFailed===soWorkspace&&soLoadedFor!==soWorkspace?failHtml({retry:'data-so-retry'}):soLoadedFor&&soLoadedFor===soWorkspace?(isAdmin()?emptyActionHtml(word('담당조직 없음'),{label:word('새 담당조직'),action:'data-empty-create-action="team"',attrs:'data-empty-create="team"'}):emptyHtml(word('담당조직 없음'))):waitHtml({rows:4});
// S67-53 ORG-여러개삭제(사용자 11/20): 화면 ⋯ [여러 개 선택](ORGM1 전 '여러 개 선택해 삭제') → 공용 선택 모드(select-mode.js, 폰 뒤로가기 = 선택 끝) → [삭제] 한 번 확인으로
// 선택한 담당조직을 휴지통으로(org-bulk-delete.js — 한 개 [삭제]와 같은 서버 길·규칙). 선택 상태 주인은 soPick 하나, 그리기는 renderTeam 하나.
let soPick=null,soPickBusy=false,soPickText=null;
const picking=()=>!!soPick?.active;
const pickableIds=()=>myOrganizations().filter(canEdit).map(o=>o.id);
async function startPick(){if(!isAdmin())return;if(!soPick||!soPickText){const [{createSelectMode},m]=await Promise.all([import('./select-mode.js'),import('./org-bulk-delete-model.mjs')]);soPickText=m;soPick||=createSelectMode({layer:'org-select',onBack:()=>renderTeam(),canLeave:()=>!soPickBusy})}soPick.start();renderTeam();document.querySelector('#soOrganizationList [data-so-pick-all]')?.focus({preventScroll:true})}
function stopPick(){if(soPickBusy||!soPick?.stop())return;renderTeam();document.querySelector('#soTeamMore')?.focus({preventScroll:true})}
function togglePick(ids,focusId=null){if(!picking()||soPickBusy)return;ids=ids.filter(id=>pickableIds().includes(id));if(!ids.length)return;soPick.toggle(ids,{anchor:ids.length===1});renderTeam();if(focusId)document.querySelector(`#soOrganizationList [data-so-pick="${CSS.escape(focusId)}"]`)?.focus({preventScroll:true})}
function pickBarHtml(){const t=soPickText,ids=pickableIds(),n=soPick.size,all=ids.length>0&&ids.every(id=>soPick.has(id));return `<div class="so-pick-bar" role="group" aria-label="${esc(t.ORG_PICK_TEXT.MENU)}"><button type="button" class="ds-chip so-pick-all" data-so-pick-all aria-pressed="${all}"${soPickBusy||!ids.length?' disabled':''}>${esc(t.ORG_PICK_TEXT.ALL)}</button><span class="so-pick-count" role="status" aria-live="polite">${esc(t.orgPickCount(n))}</span><button type="button" class="danger so-pick-delete" data-so-pick-delete${!n||soPickBusy?' disabled':''}>${esc(t.ORG_PICK_TEXT.DELETE)}</button><button type="button" class="secondary so-pick-stop" data-so-pick-stop${soPickBusy?' disabled':''}>${esc(t.ORG_PICK_TEXT.CANCEL)}</button></div>`}
async function deletePicked(trigger){if(!picking()||soPickBusy)return;const ids=[...(soPick.items||[])].filter(id=>pickableIds().includes(id));if(!ids.length)return;soPickBusy=true;trigger.disabled=true;let r=null;
 try{const m=await import('./org-bulk-delete.js');r=await m.deleteOrgsToTrash({ids,rt,anchor:trigger,notify:text=>notify(text),afterChange:async()=>{await load();window.dispatchEvent(new Event('kptu:suborganization-updated'))}})}
 catch(err){console.error('org bulk delete',err);notify('삭제하지 못했어요. 다시 시도해 주세요.',{error:true})}
 finally{soPickBusy=false}
 if(r?.status==='moved'){if(r.left.length)soPick.items=new Set(r.left);else soPick.stop()}
 soTeamHtml=null;renderTeam();(picking()?document.querySelector('#soOrganizationList [data-so-pick-delete]'):document.querySelector('#soTeamMore'))?.focus({preventScroll:true})}
let soArchivedOpen=false;
function renderTeam(){const box=document.querySelector('#soOrganizationList');if(!box)return;const soFind=soQuery?findFor('team',soFindText):null;const mine=myOrganizations().filter(o=>!soFind||!!soFind.hit(o.name,...(o.aliases||[]))),all=soQuery?myOrganizations():mine;const hidden=new Set(window.KPTUOrganizationOrder.PICKER_EXCLUDED||[]),shown=mine.filter(o=>!hidden.has(o.name)),excluded=mine.filter(o=>hidden.has(o.name)).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
 const pk=picking();if(pk)soPick.prune(pickableIds());
 // S67-53 ORG-여러개삭제: 선택 중에는 줄 앞에 선택 칸, 줄을 누르면 열지 않고 선택만(아래 click). 내가 지울 수 없는 조직은 칸이 꺼져 있다.
 const pickBox=o=>{if(!pk)return '';const on=soPick.has(o.id),off=!canEdit(o)||soPickBusy;return `<input type="checkbox" class="so-pick" data-so-pick="${esc(o.id)}" aria-label="${esc(o.name)} 선택"${on?' checked':''}${off?' disabled':''}>`};
 // S71-35: 보관한 조직 줄 끝에 [꺼내기](줄 단추 바깥 — 단추 안에 단추를 두지 않음). 선택 중에는 없다.
 const outBtn=o=>hidden.has(o.name)&&!pk?`<span class="row-acts"><button type="button" class="row-act is-now so-unarchive" data-so-unarchive="${esc(o.id)}" aria-label="${esc(o.name)} 꺼내기">꺼내기</button></span>`:'';
 const row=o=>`<div class="so-row${hidden.has(o.name)?' is-excluded':''}${pk&&soPick.has(o.id)?' is-picked':''}" data-so-row="${esc(o.id)}">${pickBox(o)}<article class="so-card kptu-list-row" data-so-org="${esc(o.id)}" data-ps-workplace-org="${esc(o.id)}" role="button" tabindex="0" aria-label="${esc(o.name)} ${pk?'선택':'상세 열기'}"${pk?` aria-pressed="${soPick.has(o.id)}"`:''}><div class="so-card-main kptu-list-row-main"><span class="so-dot" data-so-dot="${esc(o.id)}" aria-hidden="true"></span><h4 class="kptu-list-name">${esc(o.name)}</h4><span class="so-chevron kptu-list-chevron" aria-hidden="true">›</span></div></article>${outBtn(o)}</div>`;
 // MULTI-다른담당자맞춤 ①: [보관]한 조직(org_order.hidden, 옛 이름 '담당 조직에서 제외')은 원래 묶음에서 빠져 맨 아래 묶음에 흐리게(가나다순).
 // S71-35 ORG-조직관리로모으기(2026-11-26 사용자 "조직관리에서 추가수정 삭제 보관 가능하게"): 그 묶음은 접힌 '보관한 조직 n곳'(<details>, 처음 접힘·펼침은 화면 메모리만).
 // 찾는 중에 보관한 조직이 걸리면 펼친 채 그린다. 줄 [꺼내기] = ⋯ [꺼내기] = 밀기 [꺼내기](같은 toggleExcluded).
 const archOpen=soArchivedOpen||(!!soQuery&&excluded.length>0);
 const excludedHtml=excluded.length?`<div class="so-org-group so-excluded-group"><details class="so-group-card so-archived" data-so-archived${archOpen?' open':''}><summary class="so-group-heading"><span>${word('보관한 조직')}</span><span class="so-group-count">${excluded.length}곳</span></summary>${excluded.map(row).join('')}</details></div>`:'';
 // 묶음 이름 줄이 없는 목록(묶음을 정하지 않은 사람)은 PC에서 맨 위 줄(+ 담당조직·⋯)을 목록 위 따로 한 줄로(첫 조직 줄을 덮지 않게).
 const sec=document.querySelector('#soTeamSection');sec?.classList.toggle('so-none',!mine.length);
 // MULTI-다른담당자맞춤 ②: 묶음이 있거나(값) 빈 묶음을 만들었으면 묶음 칸·손잡이·묶음 ⋯(org-groups-drag.js), 아니면 지금처럼 가나다순 한 목록.
 const grouped=!!soGroupsMod&&(window.KPTUOrganizationOrder.hasGroups?.()||soGroupsMod.hasPending());
 box.classList.toggle('so-picking',pk);
 const html=(pk?pickBarHtml():'')+(mine.length?(grouped?soGroupsMod.sectionsHtml(shown,row):ordered(shown,row,true))+excludedHtml:all.length?emptyHtml(word('맞는 담당조직 없음')):soEmptyHtml());if(html!==soTeamHtml||box!==soTeamBox||!box.firstElementChild){/* STAB109: 줄을 통째로 다시 그려도 열려 있던 밀기 칸·밀던 손가락은 공용 keep(row-swipe.js)이 같은 줄에 다시 이어 붙인다 */(box===soSwipeBox&&soSwipe?soSwipe.keep:paint=>paint())(()=>{box.innerHTML=html});soTeamHtml=html;soTeamBox=box}placeQuiet(box,pk);bindSwipe(box);paintSelection();paintStageTags();repaintRecency();window.dispatchEvent(new CustomEvent('kptu:suborganizations-rendered',{detail:{count:mine.length}}));
 // DESK-전체현황표: 담당조직 맨 위 소탭 [목록|전체 표]. 전체 표(org-overview.js)는 같은 내 담당조직 목록을 받아 묶음별 표로 그린다.
 if(soLoadedFor===soWorkspace&&(mine.length||document.querySelector('#soTeamTabs')))import('./org-overview.js').then(m=>m.syncOverview({orgs:mine,workspaceId:soWorkspace,rt})).catch(err=>console.error('org overview',err))}
// ORG-쟁의단계: 목록 줄 꼬리표(모든 조직의 지금 단계, 색 = 투쟁 중·끝남·평시 — ORG-단계꼬리표전부)와 ⋯ 메뉴 [쟁의 단계 관리]. 판정은 org-dispute-stage-model.mjs 한 곳, 읽기·쓰기는 org-dispute-stage.js.
let stageMod=null,stageMenu=null,expiryMap=null,expiryText=null,bargainOn=false; // BARGAIN ④: 단협 만료 꼬리표(기능 bargaining 켠 작업공간만) — 쟁의 단계 꼬리표와 같은 때 같은 그리기로
async function stageModules(){if(!stageMod){const [data,model,ui]=await Promise.all([import('./org-dispute-stage.js'),import('./org-dispute-stage-model.mjs'),import('./org-dispute-stage-ui.js')]);stageMod={...data,...model,...ui}}return stageMod}
function paintStageTags(){
 document.querySelectorAll('#soOrganizationList :is(.so-stage-tag,.so-expiry-tag)').forEach(el=>el.remove());document.querySelectorAll('#soOrganizationList :is(.has-stage,.has-expiry)').forEach(el=>el.classList.remove('has-stage','has-expiry'));
 const state=stageMod?.peekDisputeState();if(!state||state.status!=='ready')return;
 // ORG-머리줄한줄(S70-53, 2026-11-25 사용자 폴드 사진 '칩이 안 보임'): 꼬리표는 모든 폭에서 그린다. 좁으면 조직 이름이 먼저 '…'로 줄고 칩은 남는다
 // (예전 ORG-담당조직버튼자리폴드 ② '폴드 펼침 600~1023px에서는 그리지 않음'은 이 요청으로 거둠).
 document.querySelectorAll('#soOrganizationList [data-so-org]').forEach(row=>{const tag=stageMod.listTag(stageMod.stageOfOrg(row.dataset.soOrg,state.histories,state.stages)),main=row.querySelector('.kptu-list-row-main');if(!tag||!main)return;
  const span=document.createElement('span');span.className='so-stage-tag'+(tag.kind==='ended'?' is-end':tag.kind==='quiet'?' is-quiet':'');span.dataset.soStage=tag.kind;span.textContent=tag.text;main.querySelector('.kptu-list-chevron')?.before(span);main.classList.add('has-stage')});
 // BARGAIN ④(요청 4399번): 체결된 단협 만료가 6개월 안이면 단계 꼬리표 옆 작은 글씨(목록 읽기와 함께 받아 단계 꼬리표와 같은 그리기에서 — 늦게 따로 끼우지 않음).
 if(expiryMap&&expiryText)document.querySelectorAll('#soOrganizationList [data-so-org]').forEach(row=>{const e=expiryMap.get(row.dataset.soOrg),main=row.querySelector('.kptu-list-row-main');if(!e||e.kind!=='soon'||!main)return;
  const span=document.createElement('span');span.className='so-expiry-tag';span.dataset.soExpiry=e.day;span.textContent=expiryText(e);main.querySelector('.kptu-list-chevron')?.before(span);main.classList.add('has-expiry')});
}
async function refreshStages(force=false){if(!soWorkspace)return;const ws=soWorkspace;try{await stageModules();const [,exp]=await Promise.all([stageMod.loadDisputeState({rt,workspaceId:ws,force}),import('./bargaining-cases.js').then(m=>m.readExpiries({rt,workspaceId:ws}).then(r=>{expiryText=m.expiryText;return r})).catch(()=>null)]);if(ws!==soWorkspace)return;expiryMap=exp?.map||null;paintStageTags()}catch(err){console.error('dispute stages',err)}}
// UI-PC손맛묶음 ⑦(2026-11-11 사용자 결정 B안): PC에서 선택하지 않은 조직 줄을 우클릭하면 같은 화면 메뉴 맨 위에 [열기] 한 줄이 더 붙는다
// ([열기] ─ [쟁의 단계 관리]). [열기] = 그 줄을 왼쪽 누름과 같은 길로 눌러 오른쪽 상세를 그 조직으로. 메뉴를 띄우는 길은 공용 우클릭(context-menu.js openAt)
// 그대로이고, 어느 줄에서 열었는지만 이 화면이 기억한다(⋯를 그냥 누르면 [열기] 없이 지금 메뉴).
// ORG-목록줄메뉴없음(S71-08): 줄 ⋯가 없어진 뒤로는 고른 줄(오른쪽에 열린 조직) 우클릭도 같은 메뉴에서 [열기]만 빠진다(C1: 줄 우클릭 = 그 조직 메뉴).
let ctxOrg=null,menuOrg=null;
const soMenuItem=(attr,label)=>`<button type="button" ${attr}>${label}</button>`; // 메뉴 글자 줄(모양은 .basket-link-menu 공용) 한 틀
// MULTI-다른담당자맞춤 ①: 그 조직 일 — [이름 바꾸기]·[담당 조직에서 제외]/[담당 조직으로 추가]·[삭제]. 어느 조직의 메뉴인지는 이 화면만 기억한다(menuOrg).
// ORG-목록줄메뉴없음(S71-08, 2026-11-26 14:22 사용자 "이거는 안보여도돼 / 필요하면 각 조직 눌러서 들어가서 수정 삭제 등 할게"): 목록 줄에는 ⋯가 없다.
// 그 조직 메뉴는 상세 맨 위 쟁의 단계 줄 오른쪽 ⋯(#wdOrgMore, workplace-detail.js가 그림 → KPTUOrgMenu.open, from='detail')와
// PC 줄 우클릭(맨 위 [열기]가 더 붙음, 화면 메뉴와 함께)에서 연다. 쟁의 단계는 상세의 단계 줄에서 바로 고친다(메뉴 줄 없음).
let menuFrom='screen';
// ORGM1(2026-12-09 사용자 결정, 요청 3940번): 화면 ⋯ = [새 담당조직 · 목록 구분 만들기] ─ [설정…] ─ [여러 개 선택 · 휴지통].
// MNU2(요청 3791번 ⑤): 설정성 세 줄(쟁의 단계 관리·첨부 파일 저장 폴더…·'연락 없는 조직' 기준)은 [설정…] 하위 창(공용 고르기 창 choice-sheet.js — 읽을 거리 [수집 설정…]·자료실 [폴더 설정…]과 같은 부품) 하나에 있다. 글자는 menu-words.mjs ORG_MENU_WORDS 한 곳. 빈 칸 묶음은 구분선 없이 건너뛴다(구분선 두 줄 겹침 없음).
// 옛 [부서 묶음 만들기]·[노조 묶음 만들기]와 목록 아래 접힌 '내 묶음' 칸은 화면에서 내렸다(메뉴 줄·칸·코드째, 서버 app_collab_* 함수·권한·자료는 그대로).
const SEP='<hr class="so-menu-sep" role="separator">';
const joinParts=parts=>parts.filter(Boolean).join(SEP);
function screenMenuHtml(){return joinParts([
 (isAdmin()?soMenuItem('data-so-add-org',word('새 담당조직')):'')+soMenuItem('data-so-add-group',OW.newSection),
 soMenuItem('data-so-settings aria-haspopup="dialog"',ORG_SETTINGS_ITEM)+(bargainOn?soMenuItem('data-so-bargain-report aria-haspopup="dialog"',word('교섭 현황 표'))+soMenuItem('data-so-agreements aria-haspopup="dialog"',word('합의서 모음')):''), // BARGAIN ⑥: 기능 bargaining 켠 작업공간만 — 메뉴 줄 자체가 없다
 (!isAdmin()||!pickableIds().length?'':soMenuItem('data-so-pick-start',OW.pick))+trashItem()])}
// S71-35: '담당 조직에서 제외'/'담당 조직으로 추가'는 이름을 [보관]/[꺼내기]로 맞췄다(용어 기준표 '보관', 같은 값 org_order.hidden·같은 함수).
const isArchived=o=>!!o&&!!window.KPTUOrganizationOrder?.PICKER_EXCLUDED?.includes(o.name);
function orgMenuItems(id){const o=soOrganizations.find(x=>x.id===id);if(!o)return '';const out=isArchived(o);const mine=canEdit(o);return (mine?soMenuItem('data-so-rename','이름 바꾸기'):'')+soMenuItem('data-so-exclude',out?'꺼내기':'보관')+(mine?'<hr class="so-menu-sep" role="separator">'+soMenuItem('data-so-row-delete','삭제'):'')}
// MULTI-다른담당자맞춤 ⑥: '연락 없는 조직' 줄(2026-11-24 홈에서 이 화면 목록 맨 아래로 옮김)의 기준 [2주|3주|4주|6주|끄기]는 내 프로필에서 조직 보고 화면 ⋯로 옮겼다. 값은 그대로
// 서버 화면 기억 view_prefs.quiet_weeks 하나(바꾸면 바로 서버 저장). 통화·텔레그램 수집이 있는 작업공간(서버 운영자 기능)에서만 보인다.
let quietMod=null,quietShown=false;
// 2026-11-24 사용자 요청("홈화면에서 이거 없애고, 이거는 조직 관리 화면 맨 아래로"): 줄의 유일한 renderer는 org-quiet.js, 이 화면은 자리(soQuietEl)만 둔다.
// 목록(renderTeam)이 다시 그려도 같은 자리를 목록 맨 끝에 다시 붙인다. 고르기 중에는 빼 둔다. 무거운 읽기라 조직 관리를 처음 열 때 불러온다.
let soQuietEl=null,soQuietFlight=null;
function placeQuiet(box,pk){if(!soQuietEl)return;if(pk||!box){soQuietEl.remove();return}if(soQuietEl.parentNode!==box||box.lastElementChild!==soQuietEl)box.appendChild(soQuietEl)}
// ORGM1(2026-12-09 사용자 결정): 부서·노조 묶음(COLLAB-묶인사람끼리공유 1단계)은 화면에서 내렸다 — 접힌 '내 묶음' 칸·⋯ 만들기 줄·칸 그리는 모듈(collab-groups.js)째.
// 서버 app_collab_* 함수·권한·이미 만든 묶음 자료는 그대로다. 받은 초대 링크(?view=team&join=…)는 이 화면이 열릴 때 주소에서 지우기만 하고
// 서버에 묻지도(app_collab_invite_peek) 들어가지도 않는다(collab-groups-model.mjs dropInviteToken 한 곳 — 옛 ?view=profile 링크는 내 프로필이 같은 것을 부른다).
// S71-35: 조직 줄 밀기(폰, 공용 row-swipe.js — 결정 장부 W1~W3). 왼쪽 = [보관/꺼내기][이름 바꾸기][삭제](고칠 수 없는 조직은 [보관]만),
// 오른쪽 = 이 화면의 '여러 개 선택'을 그 줄로 연다. 칸을 눌렀을 때 하는 일은 ⋯ 메뉴와 같은 길(toggleExcluded·openEdit·removeOrg).
let soSwipeBox=null,soSwipe=null;
function bindSwipe(box){if(!box||soSwipeBox===box)return;soSwipeBox=box;soSwipe=null;import('./row-swipe.js').then(({bindRowSwipe,PICK,RENAME,DELETE})=>{const h=bindRowSwipe(box,{row:'.so-card[data-so-org]',enabled:()=>!picking()&&!soPickBusy,
 actions:el=>{const o=soOrganizations.find(x=>x.id===el.dataset.soOrg);if(!o)return null;const mine=canEdit(o);return {start:isAdmin()&&mine?PICK:null,end:[isArchived(o)?{key:'restore',label:'꺼내기',tone:'info',icon:'undo'}:{key:'archive',label:'보관',tone:'info',icon:'archive'},mine?RENAME:null,mine?DELETE:null].filter(Boolean)}},
 run:(key,el)=>{const id=el.dataset.soOrg;if(key==='archive'||key==='restore')void toggleExcluded(id);else if(key==='rename')openEdit(id,{trigger:el});else if(key==='delete')void removeOrg(id)},
 select:{attr:'data-so-org',open:el=>{const id=el.dataset.soOrg;void startPick().then(()=>togglePick([id],null)).catch(err=>console.error('org pick',err))}}});if(soSwipeBox===box)soSwipe=h}).catch(err=>{if(soSwipeBox===box)soSwipeBox=null;console.error('org swipe',err)})}
function mountQuiet(){if(soQuietFlight)return;soQuietEl=document.createElement('section');soQuietEl.className='so-quiet';soQuietEl.dataset.teamQuiet='';soQuietEl.setAttribute('aria-labelledby','orgQuietTitle');placeQuiet(document.querySelector('#soOrganizationList'),picking());
 // 목록 맨 아래 한 줄이라 통화·텔레그램·주요 인물을 여러 번 읽는 셈은, 그 자리가 화면 가까이 왔을 때(CC151-B) 보이는 화면의 읽기가 모두 끝난 뒤에 한다(KPTURuntime.quiet).
 // 그때까지 칸은 높이 0인 빈 칸이다(숨기면 가까이 왔는지 알 수 없다). 담당조직은 이 목록이 읽은 것을 넘긴다.
 const near=import('./photo-queue.mjs').then(({whenNear})=>new Promise(go=>whenNear(soQuietEl,go)));
 const mine=()=>soLoadedFor&&soLoadedFor===soWorkspace?{organizations:soOrganizations,assignments:soAssignments.filter(x=>x.user_id===soUser?.id)}:null;
 soQuietFlight=near.then(()=>rt.quiet?.()).then(()=>import('./org-quiet.js').then(({mountOrgQuiet})=>mountOrgQuiet(soQuietEl,{rt,mine})?.refresh())).catch(err=>{soQuietFlight=null;console.warn('org quiet load',err?.message||err)})}
// MNU2: [설정…] 창 안 줄들. 쟁의 단계 관리·첨부 파일 저장 폴더… 는 누르면 창이 닫힌 뒤 예전 메뉴 줄과 같은 길로 그 창을 연다. '연락 없는 조직' 기준 [2주|3주|4주|6주|끄기]는 창 안 한 줄(통화·텔레그램 수집이 있는 작업공간만).
const setRow=(value,label,extra='')=>`<button type="button" class="home-choice-row" style="--home-choice-depth:0" data-depth="0" data-sheet-value="${value}" data-so-set="${value}"${extra}><span class="home-choice-name">${esc(label)}</span></button>`;
function quietSeg(){if(!quietShown||!quietMod)return '';const now=quietMod.weeksOf(window.KPTUViewPrefs?.get?.('quiet_weeks'));return '<div class="so-menu-label" id="soQuietLabel">'+esc(word("'연락 없는 조직' 기준"))+'</div><span class="ds-seg so-quiet-seg" role="group" aria-labelledby="soQuietLabel">'+quietMod.WEEK_CHOICES.map(w=>`<button type="button" class="ds-seg-btn" data-sheet-value="quiet:${w}" data-so-quiet="${w}" aria-pressed="${now===w}">${w?w+'주':'끄기'}</button>`).join('')+'</span>'}
const settingsHtml=()=>setRow('stage',word('쟁의 단계 관리'))+setRow('files',ORG_FILES_FOLDER_ITEM)+quietSeg();
let setSheet=null;
async function openOrgSettings(trigger){
 const {createChoiceSheet}=await import('./choice-sheet.js');
 setSheet||=createChoiceSheet({id:'soSetSheet',titleId:'soSetSheetTitle',historyKey:'kptuOrgSettings',canOpen:()=>!!document.querySelector('#soTeamMore'),choices:async()=>{},
  render:()=>({title:OW.settings,html:settingsHtml()}),
  onSelect:(kind,value)=>{
   if(value.startsWith('quiet:')){setQuiet(Number(value.slice(6)));return}
   const at=trigger?.isConnected?trigger:document.querySelector('#soTeamMore');
   if(value==='stage')queueMicrotask(()=>setSheet.close().then(()=>stageMod?.openStageManager({workspaceId:soWorkspace,rt,trigger:at,orgNames:()=>new Map(soOrganizations.map(o=>[o.id,o.name]))})));
   else if(value==='files')queueMicrotask(()=>setSheet.close().then(()=>import('./org-files-folder.js').then(m=>m.chooseOrgFilesParent(at,rt)).catch(()=>notify('자료를 확인하지 못했어요. 다시 시도해 주세요.',{error:true}))))}});
 return setSheet.open('settings',trigger);
}
// FIXD(RC5): 화면 ⋯의 기능 줄('연락 없는 조직' 기준·[교섭 현황 표])은 기능 목록(app_my_features — 시작 때 이미 받는 값) 하나로 메뉴를 열기 전에 정한다.
// 교섭 표 읽기(단협 만료, refreshStages)가 늦어도 메뉴 구성은 처음부터 같다.
async function quietReady(){try{const [{myFeatures},m,{BARGAIN_FEATURE}]=await Promise.all([import('./my-features.js'),import('./org-quiet-model.mjs'),import('./bargaining-cases.js')]);quietMod=m;const f=await myFeatures(rt);quietShown=f.includes('calls')||f.includes('telegram');bargainOn=f.includes(BARGAIN_FEATURE)}catch{quietShown=false;bargainOn=false}}
function setQuiet(w){const prefs=window.KPTUViewPrefs;if(!prefs?.set||!quietMod)return;prefs.set('quiet_weeks',w,{rejectable:true});void prefs.flush?.();window.dispatchEvent(new CustomEvent('kptu:quiet-weeks-changed'));toast(w?word`'연락 없는 조직' 기준을 ${w}주로 바꿨어요.`:word("'연락 없는 조직' 줄을 껐어요."))}
window.addEventListener('kptu:view-prefs-rejected',e=>{if(!e.detail?.paths?.includes('quiet_weeks'))return;notify('서버가 아직 이 기준을 받지 못해 이전 값으로 되돌렸어요.',{error:true});window.dispatchEvent(new CustomEvent('kptu:quiet-weeks-changed'))});
// TRASH-조직기록 ②(이슈 3636번): 화면 ⋯ 맨 아래 '휴지통 N'(지운 조직 기록·메모·타임라인, trash-standard 3-1). 건수는 메뉴를 열 때마다 서버에서 한 번 읽어
// 메뉴는 그 답을 기다리지 않고 바로 연다(CC149): 지난번에 읽은 수로(처음이면 수 없이 '휴지통') 열고, 답이 오면 그 줄의 수만 고친다 — 줄 수·자리는 그대로다.
// 서버가 아직 이 휴지통을 모르면(DB 적용 전) 다음 열기부터 줄이 없고, 0이면 흐린 줄(빈 휴지통도 열어 '비어 있음'을 본다).
let soTrashN='',trashRead=0;
async function trashRefresh(){const turn=++trashRead;let n=soTrashN;try{const m=await import('./org-record-trash.js');n=await m.orgTrashCount(rt)}catch{}
 if(turn!==trashRead)return;soTrashN=n;
 const b=document.querySelector('#soTeamMenu [data-so-trash]');if(b&&n!==null){b.textContent=trashLabel();b.classList.toggle('so-menu-dim',n===0)}}
const trashLabel=()=>soTrashN===''?OW.trash:`${OW.trash} ${soTrashN}`;
function trashItem(){if(soTrashN===null)return '';return soMenuItem(`data-so-trash${soTrashN===0?' class="so-menu-dim"':''}`,trashLabel())} // ORGM1: 앞 구분선은 screenMenuHtml이 칸 사이에 둔다
async function installStageMenu(trigger,org=null,from=org?'ctx':'screen'){
 await Promise.all([stageModules(),org?null:quietReady()]);if(!org)void trashRefresh();const {createAnchoredMenu}=await import('./anchored-menu.js');
 if(!stageMenu)stageMenu=createAnchoredMenu({id:'soTeamMenu',className:'basket-link-menu so-team-menu',label:word('조직 관리 메뉴'),historyKey:'kptuSoTeamMenu',key:()=>'team',parent:t=>t.closest('#wdModal'),
  render:()=>{if(menuOrg&&menuFrom==='detail')return orgMenuItems(menuOrg);if(!menuOrg)return screenMenuHtml();return (menuOrg!==soSelected?soMenuItem('data-so-open-org','열기')+SEP:'')+orgMenuItems(menuOrg)+SEP+soMenuItem('data-so-stage-manage',word('쟁의 단계 관리'))},
  onAction:(button,active)=>{const id=menuOrg;if(button.matches('[data-so-open-org]')){const row=id&&[...document.querySelectorAll('#soOrganizationList [data-so-org]')].find(r=>r.dataset.soOrg===id);row?.click();return}
   if(button.matches('[data-so-rename]')){openEdit(id,{trigger:active.trigger});return}
   if(button.matches('[data-so-exclude]')){void toggleExcluded(id);return}
   if(button.matches('[data-so-row-delete]')){void removeOrg(id);return}
   if(button.matches('[data-so-pick-start]')){void startPick().catch(err=>console.error('org pick',err));return}
   if(button.matches('[data-so-trash]')){const at=active.trigger;import('./org-record-trash.js').then(m=>m.openOrgRecordTrash({trigger:at,rt})).catch(()=>notify('휴지통을 불러오지 못했어요.',{error:true}));return}
   if(button.matches('[data-so-settings]')){void openOrgSettings(active.trigger);return}
   if(button.matches('[data-so-bargain-report]')){const at=active.trigger,ids=[...document.querySelectorAll('#soOrganizationList [data-so-org]')].map(r=>r.dataset.soOrg),names=new Map(soOrganizations.map(o=>[o.id,o.name]));
    const orgs=[...new Set(ids)].filter(id=>names.has(id)).map(id=>({id,name:names.get(id)})).concat(soOrganizations.filter(o=>!ids.includes(o.id)).map(o=>({id:o.id,name:o.name})).sort((a,b)=>String(a.name).localeCompare(String(b.name),'ko')));
    import('./bargaining-report.js').then(m=>m.openReport({rt,workspaceId:soWorkspace,orgs,trigger:at})).catch(()=>notify(word('교섭 현황 표를 불러오지 못했어요.'),{error:true}));return}
   // AGREEMENT ③: [합의서 모음] — 기능 bargaining 켠 작업공간만(메뉴 줄 자체가 그때만 있다). 조직 순서는 화면 순서 그대로.
   if(button.matches('[data-so-agreements]')){const at=active.trigger,ids=[...document.querySelectorAll('#soOrganizationList [data-so-org]')].map(r=>r.dataset.soOrg),names=new Map(soOrganizations.map(o=>[o.id,o.name]));
    const orgs=[...new Set(ids)].filter(id=>names.has(id)).map(id=>({id,name:names.get(id)})).concat(soOrganizations.filter(o=>!ids.includes(o.id)).map(o=>({id:o.id,name:o.name})).sort((a,b)=>String(a.name).localeCompare(String(b.name),'ko')));
    import('./agreement-library.js').then(m=>m.openAgreements({rt,workspaceId:soWorkspace,orgs,trigger:at})).catch(()=>notify(word('합의서 모음을 불러오지 못했어요.'),{error:true}));return}
   if(button.matches('[data-so-add-group]')){openGroupEdit(null,active.trigger);return}
   if(button.matches('[data-so-add-org]')){openEdit(null,{trigger:active.trigger});return}
   // ORG-기록자료폴더(사용자 11/24): 모으는 폴더 바꾸기 — org-files-folder.js([설정…] 창 줄). 지난 자료 모으기는 처음 정할 때 저절로(S70-29, 메뉴 줄 지움).
   stageMod.openStageManager({workspaceId:soWorkspace,rt,trigger:active.trigger,orgNames:()=>new Map(soOrganizations.map(o=>[o.id,o.name]))})}});
 menuOrg=org;menuFrom=org?from:'screen';stageMenu.open(trigger);
}
function orgRowContext(e){
 const row=e.target instanceof Element?e.target.closest('#soOrganizationList [data-so-org]'):null;
 if(!row||picking()||e.defaultPrevented||e.shiftKey||e.ctrlKey||e.altKey||e.metaKey||e.pointerType==='touch'||!window.matchMedia('(min-width:761px)').matches)return;
 if(!window.KPTUContextMenu?.openAt)return; // S71-08: 줄 ⋯가 없으니 고른 줄도 여기서 — [열기]만 빠진다(이미 오른쪽에 열려 있음)
 const sel=window.getSelection?.();if(sel&&!sel.isCollapsed&&sel.toString().trim()!=='')return;
 const more=document.querySelector('#soTeamMore');if(!more||!more.getClientRects().length)return;
 e.preventDefault();
 const r=row.getBoundingClientRect(),x=e.clientX||Math.round(r.left+r.width/2),y=e.clientY||Math.round(r.bottom),id=row.dataset.soOrg;
 const go=()=>{ctxOrg=id;window.KPTUContextMenu.openAt(more,x,y);ctxOrg=null};
 if(stageMenu?.active)stageMenu.close(go);else go();
}
// ORG-목록줄메뉴없음(S71-08): 상세 ⋯가 여는 그 조직 메뉴. 상세(workplace-detail.js)는 이 목록이 아는 조직일 때만 ⋯를 보인다(has).
window.KPTUOrgMenu={has:id=>soOrganizations.some(o=>o.id===id),open:(trigger,id)=>installStageMenu(trigger,id,'detail')};
// Names render before optional metadata: one batched read of the latest record dates, never one request per organization.
function summaryCurrent(run,user,workspace){const c=rt.context?.read?.();return run===summaryRun&&soUser?.id===user&&soWorkspace===workspace&&(!rt.context?.read||(c?.user?.id===user&&c?.workspace?.id===workspace))&&(!window.KPTURouter||window.KPTURouter.current==='team')}
// UI-디자인기준 3/3: one line per organization (2026-10-16 user decision: no second line, no task count). The dot left of the name
// shows how long ago the last record was (KST days): within 7 days green, 8~20 days orange, 21 days or more (or no record) red.
// Painted only after the read. The same words go into the row's accessible name, so the color is not the only signal.
const kstDay=ms=>new Date(ms+9*3600000).toISOString().slice(0,10);
function recency(at){if(!at)return {level:'stale',text:'기록 없음'};const days=Math.max(0,Math.round((Date.parse(kstDay(Date.now()))-Date.parse(kstDay(Date.parse(at))))/86400000));return {level:days<=7?'fresh':days<=20?'warn':'stale',text:days?`${days}일 전 기록`:'오늘 기록',days}}
// STAB-바구니연결표시시험: 점 색·시각은 마지막으로 읽은 값(soRecency)이 원본이고, 목록을 다시 그리면(묶음 모듈·순서가 늦게 도착) 그 값을 다시 칠한다.
// 읽은 사람·작업공간이 지금과 같을 때만 다시 칠한다(로그인이 바뀌면 clearRecency가 비운다).
function repaintRecency(){if(soRecency&&soRecency.user===soUser?.id&&soRecency.workspace===soWorkspace)paintRecency(soRecency.latest)}
function paintRecency(latest){
 document.querySelectorAll('[data-so-dot]').forEach(dot=>{const id=dot.dataset.soDot,at=latest.get(id),r=recency(at),row=dot.closest('.so-card'),name=row?.querySelector('.kptu-list-name')?.textContent||'';
  dot.dataset.soRecency=r.level;if(at)dot.dataset.soAt=at;else delete dot.dataset.soAt;row?.setAttribute('aria-label',`${name}, ${r.text}, 상세 열기`)});
}
function clearRecency(){soRecency=null;document.querySelectorAll('[data-so-dot]').forEach(dot=>{delete dot.dataset.soRecency;delete dot.dataset.soAt;const row=dot.closest('.so-card'),name=row?.querySelector('.kptu-list-name')?.textContent||'';row?.setAttribute('aria-label',`${name} 상세 열기`)})}
function loadSummaries(){
 if(window.KPTURouter&&window.KPTURouter.current!=='team')return Promise.resolve();
 if(summaryFlight){summaryDirty=true;return summaryFlight;}
 const tracked=readSummaries().finally(()=>{
  if(summaryFlight!==tracked)return;
  summaryFlight=null;
  if(summaryDirty){summaryDirty=false;return loadSummaries();}
 });
 summaryFlight=tracked;return tracked;
}
let soLinkMod=null; // 연결 기록 읽기 부품. 미리 연 뒤에는 이미 있어, 들어온 그 순간 줄의 점(최근 기록)을 다른 읽기보다 먼저 묻는다(CC151-I)
async function readSummaries(){
 if(window.KPTURouter&&window.KPTURouter.current!=='team')return;
 const run=++summaryRun,user=soUser?.id,workspace=soWorkspace,ids=myOrganizations().map(o=>o.id);if(!ids.length)return;
 const current=()=>summaryCurrent(run,user,workspace);
 const updateRead=async()=>{
  // Reuse the owner/workspace-checked confirmed note reader. Both sources
  // must succeed before publishing a latest date; neither write time is used.
  if(!soLinkMod)soLinkMod=await import('./basket-link-records.js');
  const {readLinkRecords}=soLinkMod;
  const latest=new Map();
  const newer=row=>{const at=Date.parse(row.occurred_at);if(ids.includes(row.organization_id)&&Number.isFinite(at)&&(!latest.has(row.organization_id)||at>Date.parse(latest.get(row.organization_id))))latest.set(row.organization_id,row.occurred_at);};
  const legacy=async()=>{
   for(let i=0;i<ids.length;i+=100){
    const batch=ids.slice(i,i+100),found=new Set(),pageSize=1000;
    for(let offset=0;current();offset+=pageSize){
     const rows=await api(`/rest/v1/app_suborganization_updates?organization_id=in.(${batch.map(encodeURIComponent).join(',')})&select=organization_id,occurred_at&order=occurred_at.desc,id.asc&limit=${pageSize}&offset=${offset}`);
     if(!Array.isArray(rows))throw Error('최근 기록을 확인하지 못했어요.');
     for(const row of rows)if(batch.includes(row.organization_id)&&Number.isFinite(Date.parse(row.occurred_at))){newer(row);found.add(row.organization_id);}
     if(rows.length<pageSize||found.size===batch.length)break;
    }
   }
  };
  const [,basket]=await Promise.all([legacy(),readLinkRecords({kind:'organization',targetIds:ids,dateOnly:true},rt)]);
  basket.forEach(newer);
  if(!current())return;
  soRecency={user,workspace,latest};paintRecency(latest);
 };
 await updateRead().catch(()=>{});
}
// S52-01 ③b UI-사업영역조직고르기창: 일정 추가·Google 일정 수정의 '관련 담당조직'은 체크 목록 대신 한 줄(꼬리표 ✕ + [+ 고르기])이고, 누르면 모든 화면과
// 같은 고르기 창(area-org-picker.js: 묶음만 + 펼침, 찾기·자주 쓴 것, 여러 개 + [넣기])이 뜬다. 고를 수 있는 곳(내 담당조직, pickerOrganizations)과
// 저장(app_event_suborganizations, Google 일정 organization_ids)은 그대로. 고른 id는 이 파일의 두 목록(soEventSel·soGoogleSel)이 갖는다(화면 상태, 기기 저장 없음).
// S52-30 CAL-일정사업영역: 같은 칸에 할 일 창과 같은 '사업영역' 줄을 더한다(두 줄 '사업영역 / 관련 담당조직', 같은 고르기 창, 여러 개).
// 고를 수 있는 사업영역은 공용 사업영역 목록(project-catalog.js)의 진행 중인 것(할 일 창과 같음). 고른 id는 soEventAreas·soGoogleAreas가 갖고,
// 저장은 부르는 쪽(calendar-plus.js·calendar-interactions-v2.js)이 '사업영역 주요 일정' 행으로 한다(quick-save.js syncEventAreas).
// 목록에 없는 사업영역(보관한 곳 등)에 이미 걸린 것은 보이지 않아도 그대로 둔다. Google 일정의 연결을 읽지 못했으면 사업영역 줄만 누를 수 없다.
let soEventSel=[],soGoogleSel=[],soEventAreas=[],soGoogleAreas=[],soGoogleAreasKnown=true,soPicker=null,soPickerFlight=null;const soLines=new Map();
let soWriteInFor=null;
// [직접 쓰기] 부품(feed-link.js)은 고르기 창 줄을 그리는 것을 기다리게 하지 않고 따로 불러 둔다(창을 열기 전에는 거의 늘 도착한다;
// 아직이면 그 한 번만 칸 없이 열린다). 같이 기다리면 일정 창 줄이 늦게 그려져 창 자리가 흔들린다.
function pickerModule(){if(!soPickerFlight){soPickerFlight=import('./area-org-picker.js').then(m=>soPicker=m);import('./feed-link.js').then(f=>{soWriteInFor=f.orgWriteInFor}).catch(()=>{})}return soPickerFlight}
// S61-52(CALL-상대표시정리 ④): '관련 담당조직' 창 맨 아래 [직접 쓰기] — 모든 조직 고르기 창과 같은 부품·만들기 경로(feed-link.js orgWriteInFor).
// 담당을 정해 둔 사람만(이 창이 내 담당 조직만 내놓으므로, 만든 조직은 내 담당에도 더해져 다음에도 보인다).
const soWriteIn=()=>soWriteInFor&&pickerOrganizations().length?soWriteInFor({orgs:()=>soOrganizations,onOrg:org=>{if(soUser?.id&&!soAssignments.some(x=>x.organization_id===org.id&&x.user_id===soUser.id))soAssignments.push({organization_id:org.id,user_id:soUser.id})}}):null;
async function areaChoices(){const ctx=rt.context?.read?.(),ws=ctx?.workspace?.id||ctx?.workspaceId,owner=ctx?.user?.id;if(!ws||!owner)return [];if(!window.KPTUProjectCatalog?.load)await import('./project-catalog.js');const snap=await window.KPTUProjectCatalog.load({workspaceId:ws,userId:owner});return (snap?.tree||[]).filter(x=>x?.project?.id&&x.project.status==='active')}
// pick: {orgs(), setOrgs(ids), areas(), setAreas(ids), areasKnown()}.
function orgLine(boxId,pick,{withAreas=true}={}){
 const box=document.querySelector('#'+boxId);if(!box)return;
 const paint=entry=>{const mine=pickerOrganizations(),order=window.KPTUOrganizationOrder,list=order.forPicker(mine,pick.orgs()),lines=entry.lines;lines.set({areas:soPicker.catalogAreas(entry.areaRows||[]),orgGroups:soPicker.orderedOrgGroups(order.groups(list)),selected:[...pick.areas().map(id=>'p:'+id),...pick.orgs().map(id=>'o:'+id)]});lines.disable(false);if(pick.areasKnown()===false)lines.disable(true,'area');/* CC151-B: 창이 아직 안 보이는 첫 그리기에서는 '자주 쓴 것'을 읽지 않는다 — 창을 열 때(사업영역과 함께) 읽는다 */if(withAreas||entry.areaRows)void soPicker.usedKeysNow(rt).then(keys=>{if(soLines.get(boxId)===entry)lines.used(keys)}).catch(()=>{})};
 const areas=entry=>{if(!withAreas&&!entry.areaRows)return;void areaChoices().then(rows=>{if(soLines.get(boxId)!==entry||!entry.host.isConnected)return;entry.areaRows=rows;paint(entry)}).catch(err=>console.error('area choices',err))};
 const have=soLines.get(boxId);if(have&&have.host===box&&soPicker){have.pick=pick;paint(have);areas(have);return}
 void pickerModule().then(()=>{const now=document.querySelector('#'+boxId);if(!now)return;let entry=soLines.get(boxId);
  if(!entry||entry.host!==now){entry={host:now,lines:null,areaRows:null,pick};const e=entry;entry.lines=soPicker.mountAreaOrgLines(now,{kinds:['area','org'],labels:{org:word('관련 담당조직')},create:soWriteIn,onChange:()=>{const keys=[...e.lines.value()],known=e.lines.known(),keep=e.pick.areas().filter(id=>!known.has('p:'+id));e.pick.setOrgs(keys.filter(k=>k.startsWith('o:')).map(k=>k.slice(2)));e.pick.setAreas([...keep,...keys.filter(k=>k.startsWith('p:')).map(k=>k.slice(2))])}});soLines.set(boxId,entry)}
  entry.pick=pick;paint(entry);areas(entry)}).catch(err=>console.error('organization picker',err));
}
const eventPick={orgs:()=>soEventSel,setOrgs:ids=>{soEventSel=ids},areas:()=>soEventAreas,setAreas:ids=>{soEventAreas=ids},areasKnown:()=>true};
const googlePick={orgs:()=>soGoogleSel,setOrgs:ids=>{soGoogleSel=ids},areas:()=>soGoogleAreas,setAreas:ids=>{soGoogleAreas=ids},areasKnown:()=>soGoogleAreasKnown};
// PERF-첫로딩 P5: 첫 화면(load)에서 그릴 때는 사업영역 목록(project-catalog.js)을 받지 않는다 — 새 일정 창을 열 때(resetCreate) 받는다.
function renderEventCreate(selected=[],areas=soEventAreas,{withAreas=true}={}){soEventSel=[...selected];soEventAreas=[...areas];orgLine('soEventOrgChecks',eventPick,{withAreas})}
// MULTI-다른담당자맞춤 ②: 묶음 칸·끌기 모듈. 목록 읽기(load)와 나란히 받아 함께 기다린다(아래 S67-01). 이미 그린 뒤에 오면(첫 load 밖에서 부른 경우) 목록을 한 번 다시 그린다.
let groupsFlight=null;
function loadGroups(){groupsFlight||=import('./org-groups-drag.js').then(m=>{if(!soGroupsMod){soGroupsMod=m;m.install({writeOrder,rerender:()=>renderTeam(),toast,notify,openGroupEdit,menuItem:soMenuItem});if(soOrganizations.length)renderTeam()}return m}).catch(err=>{groupsFlight=null;console.error('org groups',err)});return groupsFlight}
// S67-01: 묶음 손잡이 모듈(org-groups-drag.js)도 함께 기다린 뒤 한 번에 그린다. 따로 늦게 오면 손잡이 없는 목록을 먼저 그렸다가
// 손잡이 있는 목록으로 줄을 통째로 갈아 끼워, 누르려던 줄이 손가락 밑에서 바뀌었다(모듈을 못 읽으면 지금처럼 손잡이 없이 그린다).
// ORN1 조직 폴더 번호(요청 4251): 조직 목록을 읽을 때·순서를 저장할 때 조직 관리 순서를 서버에 보내 업무 자료 조직 폴더·조직 노트 이름 앞 번호를 맞춘다
// (규칙·서버 부름은 org-numbers.mjs 한 곳, 화면 버튼 없음). 이름을 바꾼 조직은 옛 이름을 함께 보내 옛 이름 그대로인 폴더만 새 이름으로 따라가게 한다.
// 화면을 보기만 해서는 쓰지 않는다: 읽은 번호가 이미 이 순서와 같고(numbersState 'same') 바꾼 이름·빠진 조직이 없으면 부르지 않는다. 번호 칸이 없는 서버(적용 전)는 부르지 않는다.
const soRenamed=new Map();let soNumbers=null,soNumbersSeen=null;
function syncNumbers(){if(!soWorkspace||soLoadedFor!==soWorkspace||!isAdmin()||!window.KPTUOrganizationOrder||window.KPTUViewPrefs?.status?.()!=='ok')return; // 순서 값을 못 읽은 때(기본 가나다순)는 번호를 바꾸지 않는다
const O=window.KPTUOrganizationOrder,all=soOrganizations.slice(),list=myOrganizations(),workspace=soWorkspace,renamed=Object.fromEntries(soRenamed),seen=soNumbersSeen?.workspace===workspace?soNumbersSeen.ids:null,gone=!!seen&&[...seen].some(id=>!all.some(o=>o.id===id));soNumbersSeen={workspace,ids:new Set(all.map(o=>o.id))};void import('./org-numbers.mjs').then(async m=>{const ids=m.orgNumberIds(list,{sort:O.sort,hidden:O.PICKER_EXCLUDED||[]}),state=m.numbersState(all,ids);if(state==='absent'||(state==='same'&&!gone&&!Object.keys(renamed).length))return;soNumbers||=m.createOrgNumbersSync({api,askDrive:a=>import('./drive-follow.mjs').then(d=>d.askDriveFollow(a))});const r=await soNumbers.sync({workspace,ids,renamed});if(r)for(const id of Object.keys(renamed))soRenamed.delete(id)}).catch(err=>console.warn('org numbers load failed',err?.name||'Error'))}
async function load(shown=''){if(!soWorkspace)return;let rule;const ws=soWorkspace;/* 요청 4513번: 처음 읽는 동안 목록 자리에 공용 기다림(빈 칸으로 두지 않음), 실패 뒤 다시 읽기도 같음 */if(soLoadFailed===ws||soLoadedFor!==ws){soLoadFailed=null;renderTeam()}[soOrganizations,soAssignments,rule]=await Promise.all([api(`/rest/v1/app_suborganizations?workspace_id=eq.${soWorkspace}&active=eq.true&select=*&order=name.asc`),api('/rest/v1/app_suborganization_assignees?select=organization_id,user_id,assigned_by,created_at'),import('./my-organizations.js'),loadGroups()]).catch(err=>{/* 요청 4513번: 못 읽었으면 기다림을 남기지 않고 공용 실패 한 줄 + [다시] */if(soWorkspace===ws&&soLoadedFor!==ws){soLoadFailed=ws;renderTeam()}throw err});soPickRule=rule.pickMyOrganizations;soLoadedFor=soWorkspace;renderTeam();syncNumbers();if(window.KPTURouter?.current==='team'){if(!shown||shown!==mineKey())enterTeam()}else void loadSummaries();renderEventCreate(undefined,undefined,{withAreas:false});return {organizations:soOrganizations,assignments:soAssignments}}
// 조직 관리 화면에 있을 때 목록을 그린 뒤 하는 일(연락 없는 조직·묶음·최근 기록 표시·쟁의 단계). 처음 들어올 때는 목록을 방금 읽었으므로 이것만 한다(아래 view-changed).
function enterTeam(){dropInviteToken();mountQuiet();void loadSummaries();void refreshStages(soStagesAhead);soStagesAhead=false}
// CC151-I('1초 안'): 이미 받아 둔 목록으로 다시 들어오면 목록 새로 읽기와 줄에 딸린 읽기(최근 기록·단계)를 함께 보낸다 — 전에는 목록 답이 온 뒤에야 보냈다.
// 새 목록에서 내 담당조직이 달라졌으면 load가 그 줄들로 한 번 더 한다(shown = 들어올 때의 담당조직).
const mineKey=()=>myOrganizations().map(o=>o.id).sort().join();
function entered(fresh){const had=!!soWorkspace&&soLoadedFor===soWorkspace;if(had)enterTeam();if(!fresh||!had)load(had?mineKey():'').catch(console.error)}
// 미리 열기(open-ahead.mjs firstReads): 목록 줄의 단계와, 넓은 화면이면 오른쪽에 처음 열 조직의 상세를 받아 둔다. 단계는 들어올 때 한 번 새로 읽는다(soStagesAhead).
let soStagesAhead=false;
async function aheadTeam(){if(!soWorkspace||soLoadedFor!==soWorkspace||!soOrganizations.length||window.KPTURouter?.current==='team')return;const {SPLIT_QUERY}=await import('./screen-width.mjs');soLinkMod||=await import('./basket-link-records.js');soStagesAhead=true;soEntryFresh=false;/* 미리 연 뒤 한참 있다 들어온다 — 그때는 목록을 새로 읽는다 */await Promise.all([refreshStages(),window.matchMedia?.(SPLIT_QUERY)?.matches?loadDetail().then(()=>window.KPTUWorkplace.ahead?.()):null])}
// V93-PF1(요청 3880): 조직 관리에 처음 들어올 때는 화면 불러오기(view-loader)가 이 모듈을 띄우며 목록을 이미 읽었다 — 화면이 보이자마자 같은 목록·담당자를
// 또 읽던 것(같은 요청 두 번, 그 뒤 일들이 한 왕복 늦게 시작)을 하지 않는다. 다른 화면 때문에 먼저 띄워져 있었으면(달력 등) 들어올 때 지금처럼 새로 읽는다.
let soEntryFresh=false;
// 이 화면 창(이름 바꾸기 등)은 조직 상세 창(폰, 같은 z-index) 위에서도 열린다(S71-08 상세 ⋯): 새로 열 때 body 끝으로 옮겨 연 순서대로 위에 오게 한다(meeting-round-detail.js mrdOpen과 같은 방식).
function open(id,{trigger=document.activeElement,initialFocus=null}={}){const m=document.querySelector('#'+id);if(!m)return;if(m.classList.contains('hidden')&&m.parentElement===document.body&&m!==document.body.lastElementChild)document.body.append(m);m.classList.remove('hidden');m.setAttribute('aria-hidden','false');window.KPTUA11y?.dialog.activate(m,{trigger,initialFocus,onRequestClose:()=>close(id)})}
function close(id){const m=document.querySelector('#'+id);if(!m)return;m.classList.add('hidden');m.setAttribute('aria-hidden','true');window.KPTUA11y?.dialog.deactivate(m,{restoreFocus:true,fallbackFocus:'#soTeamMore'})}
// MULTI-다른담당자맞춤 ①: 조직 보고 맨 위 [+ 담당조직]과 줄 ⋯ [이름 바꾸기]가 여는 창. 칸은 이름·종류 둘(다른 이름·설명은 고치지 않고 그대로 둔다).
function openEdit(id=null,{trigger=document.activeElement}={}){soEditing=id?soOrganizations.find(x=>x.id===id):null;if(id&&!soEditing)return;document.querySelector('#soEditHeading').textContent=soEditing?'이름 바꾸기':word('담당조직 추가');document.querySelector('#soEditName').value=soEditing?.name||'';document.querySelector('#sofEditType').value=soEditing?.organization_type&&soEditing.organization_type!=='미분류'?soEditing.organization_type:'';setStatus(document.querySelector('#soEditStatus'),'');open('soEditModal',{trigger,initialFocus:'#soEditName'})}
// 새로 만든 조직은 만든 사람의 담당으로 바로 잇는다(내 담당조직 규칙 my-organizations.js는 담당 행으로 고르므로, 잇지 않으면 목록에 안 보인다).
// 이름을 바꾸면 내 묶음·제외 표시(org_order, 이름으로 맞춤)도 새 이름으로 옮긴다. 같은 작업공간에 같은 이름이 있으면 저장하지 않는다.
async function saveOrg(){const btn=document.querySelector('#soSaveOrg'),creating=!soEditing;if(btn.dataset.saving==='1')return;const name=document.querySelector('#soEditName').value.trim(),organization_type=document.querySelector('#sofEditType').value.trim()||'미분류',st=document.querySelector('#soEditStatus');if(!name){setStatus(st,word('조직명을 입력해 주세요.'),'error');return}if(soOrganizations.some(o=>o.id!==soEditing?.id&&norm(o.name)===norm(name))){setStatus(st,word('같은 이름의 담당조직이 이미 있어요.'),'error');return}const base=soEditing,before=base?.name||'',editId=base?.id||null;btn.dataset.saving='1';setBusy(btn,true);setStatus(st,'저장 중…');try{const body={name,organization_type,updated_at:new Date().toISOString()};if(base){const {updated_at,...now}=body,put=changedOnly(now,base);if(Object.keys(put).length)await saveAsking(from=>saveColumns({api,at:`/rest/v1/app_suborganizations?id=eq.${encodeURIComponent(base.id)}`,base:from,body:{...put,updated_at},select:'id,name,organization_type,updated_at'}),base,btn,()=>soEditing===base&&!document.querySelector('#soEditModal').classList.contains('hidden'));if(before!==name){soRenamed.set(base.id,before);await moveOrderName(before,name)}}else{const rows=await api('/rest/v1/app_suborganizations?select=id',{method:'POST',body:{workspace_id:soWorkspace,...body,aliases:[],description:null,created_by:soUser.id,active:true},prefer:'return=representation'});const id=Array.isArray(rows)?rows[0]?.id:rows?.id;if(id)await api('/rest/v1/app_suborganization_assignees',{method:'POST',body:{organization_id:id,user_id:soUser.id,assigned_by:soUser.id}})}close('soEditModal');await load();window.dispatchEvent(new Event('kptu:suborganization-updated'));if(editId&&before!==name)window.dispatchEvent(new CustomEvent('kptu:organization-renamed',{detail:{id:editId,name}}));toast(creating?word('담당조직을 추가했어요.'):'이름을 바꿨어요.')}catch(e){setStatus(st,e.message||String(e),'error')}finally{btn.dataset.saving='0';setBusy(btn,false)}}
// MULTI-다른담당자맞춤 ②: 화면 ⋯ [목록 구분 만들기](ORGM1 전 '묶음 만들기', name=null)와 목록 구분 ⋯ [이름 바꾸기]가 여는 창. ([+ 묶음]을 맨 위 줄 단추로 두면 PC 900px에서
// 첫 묶음 머리줄(맨 위 줄 단추가 겹쳐 놓이는 줄, F07)의 묶음 이름이 가려져 화면 ⋯ 메뉴 줄로 두었다.) 칸은 묶음 이름 하나(1~20자). 규칙·저장은 org-groups-drag.js.
function openGroupEdit(name=null,trigger=document.activeElement){soGroupEditing=name;document.querySelector('#soGroupHeading').textContent=name?OW.renameSection:OW.newSection;document.querySelector('#soGroupName').value=name||'';setStatus(document.querySelector('#soGroupStatus'),'');open('soGroupModal',{trigger,initialFocus:'#soGroupName'})}
async function saveGroup(){const btn=document.querySelector('#soSaveGroup');if(btn.dataset.saving==='1'||!soGroupsMod)return;const st=document.querySelector('#soGroupStatus'),name=document.querySelector('#soGroupName').value.trim();btn.dataset.saving='1';setBusy(btn,true);try{const problem=soGroupEditing===null?soGroupsMod.addGroup(name):await soGroupsMod.renameGroupNamed(soGroupEditing,name);if(problem){setStatus(st,problem,'error');return}close('soGroupModal')}finally{btn.dataset.saving='0';setBusy(btn,false)}}
// 내 묶음·제외 표시 고치기(org_order 하나, view-prefs.js). 서버가 받지 않으면 값은 되돌아가고 한 줄로 알린다.
let orderEdit=null;const orderEditMod=()=>orderEdit||=import('./org-order-edit.mjs');
// 요청 3885 묶음 7: 순서·묶음·보관 바꿈은 화면 기억(org_order)에 먼저 넣고 목록을 곧바로 다시 그린 뒤, 서버 저장은 공용 quickAct가 뒤에서 한다
// (거절되면 이전 값으로 되돌리고 '저장하지 못했어요 [다시 시도]'). 돌려주는 값: 기억 칸이 없으면 null, 있으면 {done: Promise<저장됐는지>} — 화면은 이미 바뀐 뒤다.
async function writeOrder(next){const prefs=window.KPTUViewPrefs;if(!prefs?.set)return null;const {quickAct}=await import('./quick-act.js');const prev=prefs.get('org_order')??null;
 const job=quickAct({key:'org-order',apply:()=>{prefs.set('org_order',next,{rejectable:true});renderTeam()},revert:()=>{prefs.set('org_order',prev,{rejectable:true});renderTeam()},
  send:async({latest}={})=>{await prefs.flush?.();if(latest&&!latest())return;const ok=JSON.stringify(prefs.get('org_order')??null)===JSON.stringify(next)&&(!prefs.status||prefs.status()==='ok');if(!ok)throw new Error('org_order not saved');window.dispatchEvent(new CustomEvent('kptu:report-settings-changed'));syncNumbers()}});
 return {done:job.then(r=>r.ok)}}
async function moveOrderName(from,to){const m=await orderEditMod(),r=m.renameInOrder(window.KPTUViewPrefs?.get?.('org_order')??null,from,to);if(r.changed){const w=await writeOrder(r.value);if(!w||!(await w.done))notify(word(`${OW.section} 자리를 새 이름으로 옮기지 못했어요. 이 조직은 '그 외'에 보여요.`),{error:true})}}
async function toggleExcluded(id){const o=soOrganizations.find(x=>x.id===id);if(!o)return;const m=await orderEditMod(),cur=window.KPTUViewPrefs?.get?.('org_order')??null,exclude=!m.isExcluded(cur,o.name),r=m.setExcluded(cur,o.name,exclude);if(r.error){notify(r.error,{error:true});return}if(!r.changed)return;if(!(await writeOrder(r.value))){notify('저장하지 못했어요. 잠시 뒤 다시 해 주세요.',{error:true});return}toast(exclude?'보관했어요. 선택 창에 안 나와요.':'꺼냈어요.')}
async function removeOrg(id){const o=soOrganizations.find(x=>x.id===id);if(!o||!canEdit(o))return;const {deleteToTrash}=await import('./trash-actions.js');const at=soOrganizations.indexOf(o);/* 요청 3885: 확인 뒤 목록에서 곧바로 빼고 서버 일은 뒤에서(거절하면 다시 넣음) */const r=await deleteToTrash({kind:'organization',id,name:o.name,hide:()=>{soOrganizations=soOrganizations.filter(x=>x.id!==id);renderTeam()},show:()=>{if(!soOrganizations.some(x=>x.id===id)){soOrganizations=[...soOrganizations.slice(0,at),o,...soOrganizations.slice(at)];renderTeam()}},remove:()=>api(`/rest/v1/app_suborganizations?id=eq.${encodeURIComponent(id)}`,{method:'DELETE'}),closeBefore:()=>window.KPTUWorkplace?.closeGone?.(id),afterChange:async()=>{await load();window.dispatchEvent(new Event('kptu:suborganization-updated'))},notify:toast});if(r.status==='failed')notify(r.error?.message||String(r.error),{error:true})}
async function openAssign(id){if(!isAdmin())return;soEditing=soOrganizations.find(x=>x.id===id);if(!soEditing)return;await ensureMembers();await soProfilesRead.catch(()=>{});const selected=new Set(assignedIds(id));document.querySelector('#soAssignHeading').textContent=soEditing.name+' · 담당자';document.querySelector('#soAssignMembers').innerHTML=soMembers.map(m=>`<label class="so-admin-member"><input type="checkbox" value="${esc(m.user_id)}" ${selected.has(m.user_id)?'checked':''}> <span>${esc(nameOf(m.user_id))}</span></label>`).join('');setStatus(document.querySelector('#soAssignStatus'),'');open('soAssignModal',{initialFocus:'#soAssignMembers input'})}
async function saveAssignees(){const btn=document.querySelector('#soSaveAssignees');if(btn.dataset.saving==='1'||!soEditing||!isAdmin())return;const st=document.querySelector('#soAssignStatus'),ids=[...document.querySelectorAll('#soAssignMembers input:checked')].map(x=>x.value);btn.dataset.saving='1';setBusy(btn,true);setStatus(st,'저장 중…');try{await api(`/rest/v1/app_suborganization_assignees?organization_id=eq.${encodeURIComponent(soEditing.id)}`,{method:'DELETE'});if(ids.length)await api('/rest/v1/app_suborganization_assignees',{method:'POST',body:ids.map(user_id=>({organization_id:soEditing.id,user_id,assigned_by:soUser.id}))});close('soAssignModal');await load();window.dispatchEvent(new Event('kptu:suborganization-updated'));toast('담당자를 저장했습니다.')}catch(e){setStatus(st,e.message||String(e),'error')}finally{btn.dataset.saving='0';setBusy(btn,false)}}
function installEventCreate(){const modal=document.querySelector('#eventModal .modal-card');if(!modal||document.querySelector('#soEventOrganizations'))return;const desc=document.querySelector('#eventDescription')?.closest('label');if(!desc)return;const box=document.createElement('div');box.id='soEventOrganizations';box.className='so-org-box';box.hidden=document.querySelector('#eventModal')?.dataset.mode==='task';box.innerHTML='<div id="soEventOrgChecks"></div>';desc.insertAdjacentElement('afterend',box);renderEventCreate(undefined,undefined,{withAreas:false})}
function selectedCreate(){return [...soEventSel]}
window.__KPTU_SELECTED_EVENT_ORGS__=selectedCreate;
window.__KPTU_SELECTED_EVENT_AREAS__=()=>[...soEventAreas];
async function syncEvent(eventId,ids){await api(`/rest/v1/app_event_suborganizations?event_id=eq.${encodeURIComponent(eventId)}`,{method:'DELETE'});if(ids.length)await api('/rest/v1/app_event_suborganizations',{method:'POST',body:ids.map(organization_id=>({event_id:eventId,organization_id,created_by:soUser.id}))})}
window.__KPTU_SYNC_EVENT_ORGS__=eventId=>syncEvent(eventId,selectedCreate());
function installGoogleEditSelector(){const modal=document.querySelector('#ciGoogleModal .modal-card');if(!modal||document.querySelector('#soGoogleEditOrganizations'))return;const memo=document.querySelector('#ciGoogleMemo')?.closest('label');if(!memo)return;const box=document.createElement('div');box.id='soGoogleEditOrganizations';box.className='so-org-box';box.innerHTML='<div id="soGoogleEditOrgChecks"></div>';(document.querySelector('#ciGoogleFiles')||memo).insertAdjacentElement('afterend',box)} // CAL-일정첨부: [사진·파일] 칸은 [메모] 바로 아래(시안 ①), 담당조직은 그 다음
let soGoogleHiddenOrgIds=[];
// areas: the project ids already linked to this event (its 주요 일정 rows), or null when they could not be read.
window.__KPTU_EDIT_GOOGLE_ORGS__=(selected,{areas=[]}={})=>{installGoogleEditSelector();soGoogleAreasKnown=Array.isArray(areas);soGoogleAreas=soGoogleAreasKnown?[...new Set(areas.map(String))]:[];if(!document.querySelector('#soGoogleEditOrgChecks'))return;const mine=pickerOrganizations();soGoogleHiddenOrgIds=selected.filter(id=>!mine.some(o=>o.id===id));soGoogleSel=selected.filter(id=>mine.some(o=>o.id===id));orgLine('soGoogleEditOrgChecks',googlePick);window.__KPTU_GOOGLE_EDIT_ORGS_FILLED__=window.__KPTU_GOOGLE_EDIT_ORGS_PENDING__};
window.__KPTU_SELECTED_GOOGLE_EDIT_ORGS__=()=>[...soGoogleHiddenOrgIds,...soGoogleSel];
// null: the event's areas were not read, so the save leaves them as they are.
window.__KPTU_SELECTED_GOOGLE_EDIT_AREAS__=()=>soGoogleAreasKnown?[...soGoogleAreas]:null;
function resetCreate(orgs=[],areas=[]){renderEventCreate(orgs,areas)} // orgs·areas: 맡겨 둔 일정을 이어 쓸 때 고른 것(calendar-plus.js cmFillDraft)
window.__KPTU_RESET_EVENT_PICKS__=resetCreate; // CAL-일정사업영역: 새 일정 창마다(calendar-plus.js cmPrepareNewEvent) 고른 사업영역·담당조직을 비운다
function bind(){if(soBound)return;soBound=true;document.addEventListener('click',e=>{if(e.target.closest?.('#soOrganizationList [data-so-retry]'))load().catch(console.error)});window.addEventListener('kptu:workplace-selection',e=>{soSelected=e.detail?.id||null;paintSelection()});window.addEventListener('kptu:basket-links-changed',()=>{void loadSummaries()});window.addEventListener('kptu:dispute-stages-changed',paintStageTags);window.addEventListener('kptu:api-saved',e=>{if(e.detail?.path?.includes('/app_suborganization_updates'))void loadSummaries()});document.querySelector('#soSaveOrg')?.addEventListener('click',saveOrg);document.querySelector('#soSaveGroup')?.addEventListener('click',saveGroup);document.querySelector('#soSaveAssignees')?.addEventListener('click',saveAssignees);document.addEventListener('contextmenu',orgRowContext,true);document.addEventListener('toggle',e=>{if(e.target?.matches?.('[data-so-archived]')&&!soQuery)soArchivedOpen=e.target.open},true);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&picking()&&e.target.closest?.('#soOrganizationList')){e.preventDefault();stopPick();return}const card=e.target.closest?.('[data-ps-workplace-org]');if(card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();card.click()}});document.addEventListener('click',e=>{if(picking()&&e.target.closest?.('#soOrganizationList')){const pb=e.target.closest('[data-so-pick-all],[data-so-pick-stop],[data-so-pick-delete]');if(pb){e.preventDefault();e.stopPropagation();if(pb.disabled)return;if(pb.matches('[data-so-pick-all]'))togglePick(pickableIds());else if(pb.matches('[data-so-pick-stop]'))stopPick();else void deletePicked(pb);return}const card=e.target.closest('[data-so-pick],[data-so-org]');if(card){e.preventDefault();e.stopPropagation();const id=card.dataset.soPick||card.dataset.soOrg;togglePick([id],card.matches('[data-so-pick]')?id:null);return}}const un=e.target.closest('[data-so-unarchive]');if(un){e.preventDefault();e.stopPropagation();void toggleExcluded(un.dataset.soUnarchive);return}const more=e.target.closest('#soTeamMore');if(more){void installStageMenu(more,ctxOrg).catch(err=>console.error('stage menu',err));return}if(e.target.closest('[data-empty-create-action="team"]')){openEdit(null,{trigger:e.target.closest('[data-empty-create-action="team"]')});return}const closeBtn=e.target.closest('[data-so-close]');if(closeBtn){close(closeBtn.dataset.soClose);return}const edit=e.target.closest('[data-so-edit]');if(edit){openEdit(edit.dataset.soEdit);return}const del=e.target.closest('[data-so-delete]');if(del){removeOrg(del.dataset.soDelete);return}const assign=e.target.closest('[data-so-assign]');if(assign){openAssign(assign.dataset.soAssign);return}if(e.target.closest('#newEventBtn,#homeAddEvent,#calendarQuickAdd'))resetCreate();},true);window.addEventListener('kptu:view-changed',e=>{summaryRun++;summaryFlight=null;summaryDirty=false;const fresh=soEntryFresh;soEntryFresh=false;if(e.detail?.view==='team')entered(fresh)});window.addEventListener('kptu:view-ahead',e=>{if(e.detail.view==='team')e.detail.hold(aheadTeam())});window.addEventListener('kptu:session-changed',()=>{summaryRun++;summaryFlight=null;summaryDirty=false;clearRecency();context().then(ok=>ok&&load()).catch(console.error)})}
async function boot(){if(!rt)return false;if(!(await context()))return false;installTeam();installModals();installEventCreate();installGoogleEditSelector();bind();await load();soEntryFresh=!!window.KPTUViewLoader?.loading?.('team');if(document.querySelector('#ciGoogleModal:not(.hidden)'))window.__KPTU_EDIT_GOOGLE_ORGS__(window.__KPTU_GOOGLE_EDIT_ORGS_PENDING__||[],{areas:window.__KPTU_GOOGLE_EDIT_AREAS_PENDING__});window.__KPTU_RELOAD_SUBORGANIZATIONS__=()=>load();return true}
// PERF-첫로딩 P5: 조직 상세(workplace-detail.js)와 그 할 일 칸(project-catalog.js·google-tasks.js)은 목록이 보인 뒤 받는다(첫 화면 앞에 받던 JS 약 40개).
// 순서는 옛 view-loader.js organizations()와 같다. 다 받기 전의 열기 길: KPTUWorkplace.open(다른 화면·검색에서 여는 곳)은 받은 뒤 진짜 open으로 넘기고,
// 목록·프로필의 조직 줄([data-ps-workplace-org]) 클릭은 받은 뒤 같은 줄을 다시 누른다(첫 클릭만 잠깐 늦을 수 있음 — 사용자 결정 11/02).
let detailFlight=null;
function loadDetail(){
 // 이미 받은 것(할 일 화면이 먼저 받은 google-tasks.js 등)은 건너뛴다.
 detailFlight||=(async()=>{if(!window.KPTUProjectCatalog)await import('./project-catalog.js');if(!window.KPTUGoogleTasks)await import('./google-tasks.js');if(!detailLoaded()){await import('./workplace-detail.js');import('./workplace-report.js').catch(console.error)}})();
 detailFlight.catch(()=>{detailFlight=null});
 return detailFlight;
}
const detailLoaded=()=>window.KPTUWorkplace&&window.KPTUWorkplace.open!==openBeforeDetail;
async function openBeforeDetail(...args){await loadDetail();if(!detailLoaded())throw new Error('organization detail did not load');return window.KPTUWorkplace.open(...args)}
if(!window.KPTUWorkplace)window.KPTUWorkplace={open:openBeforeDetail,load:loadDetail}; // workplace-detail.js가 {open:wdOpen}으로 바꾼다
document.addEventListener('click',e=>{
 if(detailLoaded())return;
 const row=e.target.closest?.('[data-ps-workplace-org]');if(!row)return;
 e.preventDefault();e.stopImmediatePropagation();
 row.setAttribute('aria-busy','true');
 loadDetail().then(()=>{row.removeAttribute('aria-busy');if(row.isConnected&&detailLoaded())row.click()}).catch(err=>{row.removeAttribute('aria-busy');console.error('organization detail load',err);notify(word('조직 상세를 불러오지 못했어요. 다시 눌러 주세요.'),{error:true})});
},true);
function afterReveal(){return new Promise(resolve=>{const next=()=>requestAnimationFrame(()=>setTimeout(resolve,0));if(document.querySelector('#appView')?.classList.contains('kptu-ui-ready'))return next();window.addEventListener('kptu:app-ui-ready',next,{once:true})})}
// 담당조직 화면에 들어왔을 때만 미리 받는다(달력 일정 칸 등 목록 모듈만 쓰는 화면에서는 받지 않음). 앱 화면 안에서만(KPTUViewLoader가 있을 때)
// — 상세를 따로 띄운 시험 틀은 자기가 고른 모듈을 그대로 쓴다.
function preloadDetail(){void afterReveal().then(loadDetail).catch(err=>console.error('organization detail load',err))}
if(window.KPTUViewLoader){if(window.KPTURouter?.current==='team')preloadDetail();window.KPTURouter?.on?.('team',preloadDetail)}
window.KPTURouter?.on?.('team',()=>{if(soLoadedFor)mountQuiet()});
window.__KPTU_SUBORGANIZATIONS_READY__=boot().catch(err=>{console.error('suborganizations init',err);return false});
})();
