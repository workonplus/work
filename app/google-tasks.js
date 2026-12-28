import {waitHtml, waitInlineHtml, emptyHtml} from './wait-state.js';
import {fitHeight} from './auto-grow.js'; // UI-줄입력늘어나기: 할 일 제목 칸은 열자마자 글 전체가 보이게
import {reportLink} from './link-state.js'; // UI-앱안알림 2단계: Google 연결 끊김을 맨 위 알림 줄로
import {holdToast as kptuHoldToast,askConfirm,notify} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import './enter-save.js'; // UI-엔터저장: shared Enter-to-save rule for the data-enter-save roots below
import {formatSeoulTime} from './meeting-time.js';
import {dueGroup, dueLabel} from './task-due.mjs'; // TASK-내일칸: 기한 묶음(지남·오늘·내일·일주일 안·나중·기한 없음) 하나
import {QUICK_DUES, moveTaskToDay, tomorrowKey, todayDueKey, dueDay, shortDay, newTaskDue, nextWeekDays} from './task-due.mjs'; // S46-30 빠른 기한 줄 하나 + S49-6 기한 빠른 버튼 알림
import {offerUndoNotice} from './basket-record-delete.js';
import {openWeekPick} from './task-week-pick.js'; // S46-30 [다음주] 요일 목록
import { createAnchoredMenu ,keepMenus} from './anchored-menu.js';
import { dayKey } from './home-read-model.js';
import { pickMyOrganizations } from './my-organizations.js';
import { createGoogleTask } from './quick-save.js';
// TASK-넣자마자보임(2026-12-25 사용자 지적): 방금 만든 할 일은 구글 목록을 다시 읽기 전에 이 목록에 바로 넣는다(임시 번호·실패·옛 답 규칙은 task-new.mjs 한 곳).
import {onNewTask, applyNew, withNew, readMark, isNewId, currentTaskId, newTaskState, patchNewTask, hideNewTask, retryNewTask, dropNewTask, savedTask, forgetNewTasks} from './task-new.mjs';
import { readTaskSourceNotes, takeTaskOpenRequest, basketNoteHref } from './basket-note-tasks.js';
import { readTaskFiles, fileLinksHtml, mountTaskAttach, applyTaskAttachPlan, taskAttachNotice, splitTaskNotes, joinTaskNotes, taskAttachments, openTaskFilesDialog, taskFilesAvailable, taskFilesKnown, mountNewTaskFilePick, sendTaskFilesBehind, taskFileLine } from './task-files.js';
import { paintFreshness } from './data-freshness.js';
import { mountSplitResize } from './split-resize.js';
import { followPane } from './follow-pane.js';
import { createTaskInline, taskMenuItems, taskIsLate, moreButtonHtml, openTaskDue, closeTaskDue, readyTaskDue, shortName, objectParticle, toast as inlineToast } from './task-inline.js';
import {quickAct} from './quick-act.js';
import { connectNoteFor, connectText } from './connect-note.mjs'; // S62-16 TASK-구글할일연결문구: 처음 = '연결', 권한 빠짐 = '다시 연결'(글 한 줄 → 아래 버튼 공용 부품)
import { noteChecked, noteUnchecked, checkPopAttr } from './check-motion.js'; // UI-누름움직임: 방금 끝낸 할 일의 체크 움직임(모든 목록 공용)
import { bindRowSwipe, PICK, EDIT, DELETE } from './row-swipe.js';
import { selectKeyAction, renameTarget, TYPING } from './select-keys.js'; // 요청 4386 C: 할 일 PC 여러 개 고르기(표준 S2~S5·K1·K2)
import { anyMouse } from './input-kind.mjs';
import { mountAreaOrgLines, loadUsedKeys } from './area-org-picker.js';
import { orgWriteInFor } from './feed-link.js'; // S61-52: 조직 줄 [직접 쓰기] // S52-01: 사업영역·조직 두 줄 + 누르면 고르기 창
import { SPLIT_QUERY } from './screen-width.mjs'; // FILES-폴드나무목록 ⑥: 칸 나누기 폭은 공용 판정 한 곳
import { chevHtml } from './fold-chevron.mjs';
import {word} from './brand/brand.mjs';
import {partStyles} from './part-styles.js';
// S70-57 UI-검색창하나로(사용자 11/26): 맨 위 칸 '할 일에서 찾기' = 할 일 제목 거르기(renderTasks 안, 서버 검색 없음, 메모리만).
import {registerScreenFind,findFor} from './screen-find.js';
import {mountQuick} from './home-quick.js'; // S71-74: 입력칸은 화면이 보이기 전에 한 번(늦은 끼어들기 없음)
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
await partStyles('google-tasks');
(()=>{
'use strict';
if(window.__KPTU_GOOGLE_TASKS__)return;
window.__KPTU_GOOGLE_TASKS__=true;
const rt=window.KPTURuntime;const RECENT_COMPLETED_MS=3*24*60*60*1000;let loadingEpoch=-1,loadSeq=0,lastTasks=[],cacheOwnerId='',shownOwner='',fetchedOwner='',overviewUnsupported=false,allPendingConfirmed=false,sessionEpoch=0,editing=null,editorReturn='',editorSaving=false,editorDraft=null,editorReady=false,toggleSeq=0;let unlinkedOnly=false;const stateListeners=new Set();let checkedAt=0,verifiedOwner='',editorGone=false;const notifyState=()=>{for(const fn of stateListeners)fn()};const pendingToggles=new Map(),savedToggles=new Map(),settling=new Map(),arriving=new Map(),pendingDeletes=new Map(),deletedTombstones=new Set();
// FIX-잊지말기할일기한(2026-11-18) → S67-41: the editor's look (google-tasks.css) is the shared part table's (part-styles.js),
// awaited at the top of this module, so whatever screen opens the editor (e.g. the 잊지 말기 screen) draws it styled.
// Web2 reads and creates tasks in the Google default list ("내 할 일") only (TASK-구현 PR 3), so the editor has no list choice (PR 4).
const SCOPE_NOTE='Google "내 할 일"만 표시합니다. 다른 목록은 표시하지 않으며, 다른 목록으로 옮기면 연결이 끊길 수 있습니다.';
// Links (TASK-구현 PR 4): a task may be linked to any number of projects and organizations (up to the Edge limit), or to none.
let editorRuntimeEpoch=rt.session.epoch();
const MAX_LINKS=20;let editorSeq=0,editorLinks=null,editorPreset=[],linkTargets=null,editorRequest=null,createAttempt=null;const uncertainTasks=new Map(),pendingEditors=new Map();
// Last result per owner on this device, shown first while a fresh copy loads. KPTURuntime drops it on sign-out or owner change.
// v2 (묶음C-4): results now include overdue pending tasks, so a v1 copy is ignored and removed.
// CAL-저장본먼저(2026-10-22): no age limit on this device's copy; every visit reads Google again at once.
const GT_CACHE_NAME='google-tasks-v2',GT_CACHE_OLD_NAMES=['google-tasks-v1'];
const gtCacheKey=(owner,name=GT_CACHE_NAME)=>rt?.ownerCache?.prefix&&owner?`${rt.ownerCache.prefix}${name}:${owner}`:'';
const cacheRead=owner=>{const k=gtCacheKey(owner);if(!k)return null;try{const v=JSON.parse(localStorage.getItem(k)||'null');return v&&v.owner===owner&&Array.isArray(v.tasks)?v.tasks:null}catch{return null}}
const cacheSavedAt=owner=>{const k=gtCacheKey(owner);if(!k)return 0;try{return Number(JSON.parse(localStorage.getItem(k)||'null')?.savedAt||0)}catch{return 0}};
const cacheWrite=(owner,tasks)=>{const k=gtCacheKey(owner);if(!k)return;try{localStorage.setItem(k,JSON.stringify({owner,savedAt:Date.now(),tasks:tasks.filter(t=>!isNewId(t.id))}))}catch{}};
const cacheDrop=owner=>{const k=gtCacheKey(owner);if(!k)return;try{localStorage.removeItem(k)}catch{}};
const cacheDropOld=owner=>{for(const name of GT_CACHE_OLD_NAMES){const k=gtCacheKey(owner,name);if(!k)continue;try{localStorage.removeItem(k)}catch{}}};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const endpoint=action=>`/functions/v1/google-tasks?action=${encodeURIComponent(action)}`;
const currentOwner=()=>rt?.session?.read()?.user?.id||'';
const stillCurrent=(epoch,owner)=>epoch===sessionEpoch&&owner&&currentOwner()===owner;
const completedRecently=(task,now=Date.now())=>{if(task?.status!=='completed')return true;const completedAt=Date.parse(task?.completed||'');return Number.isFinite(completedAt)&&completedAt>=now-RECENT_COMPLETED_MS};
// Dates follow Korean time whatever the device time zone (same rule as the google-tasks Edge).
const DAY_MS=24*60*60*1000;
const kstDateKey=(offset=0,now=Date.now())=>dayKey(now+offset*DAY_MS);
const dueDateKey=v=>{const m=String(v||'').match(/^(\d{4})-(\d{2})-(\d{2})/);if(!m)return'';const y=Number(m[1]),mo=Number(m[2]),day=Number(m[3]),d=new Date(Date.UTC(y,mo-1,day));return d.getUTCFullYear()===y&&d.getUTCMonth()===mo-1&&d.getUTCDate()===day?m[0]:''};
const isOverdue=(task,now=Date.now())=>{if(task?.status==='completed')return false;const key=dueDateKey(task?.due);return Boolean(key)&&key<kstDateKey(0,now)};
const byDue=(a,b)=>dueDateKey(a.due).localeCompare(dueDateKey(b.due));
const due=v=>{const raw=dueDateKey(v);if(!raw)return'기한 미정';return formatSeoulTime(raw,{month:'numeric',day:'numeric',weekday:'short'})};
let taskMenu=null,taskRenderPending=false;
function section(){
  let sec=document.querySelector('#gtTaskSection');if(sec)return sec;
  const taskList=document.querySelector('#taskList');if(!taskList)return null;
  taskList.replaceChildren();taskList.classList.remove('tl-task-list');
  sec=document.createElement('section');sec.id='gtTaskSection';sec.className='tl-task-section gt-wide';
  sec.innerHTML='<div class="gt-head"><div class="gt-head-left"><span class="gt-count" data-gt-count tabindex="-1">할 일 0개</span><button type="button" class="icon-btn gt-info" data-gt-info aria-label="할 일 목록 안내">ⓘ</button><span class="gt-note gt-sync" data-gt-sync role="status" aria-live="polite"></span><span class="gt-fresh" data-gt-fresh role="status" aria-live="polite" hidden></span></div></div><div id="gtTaskBody" class="gt-status">'+waitHtml({rows:5})+'</div><div id="gtUndoDeletes" role="status" aria-live="polite"></div><aside id="gtDetailPane" class="gt-pane" aria-label="할 일 상세" hidden><p class="gt-pane-empty">할 일을 선택하면 여기에 나와요</p></aside>';
  taskList.insertAdjacentElement('afterend',sec);
  sec.querySelector('[data-gt-info]').onclick=openScope;
  if(!taskMenu)taskMenu=createAnchoredMenu({id:'gtTaskMenu',className:'gt-task-menu',label:'할 일 관리',historyKey:'kptuTaskMenu',key:trigger=>trigger.dataset.gtMenu,onClose:()=>{if(taskRenderPending){taskRenderPending=false;renderTasks(lastTasks)}},
    // TASK-파일붙이기: "파일 붙이기" only once the server and table answered action=files for this owner.
    // 첨부 목록 답이 오기 전에 연 메뉴는 자리를 흐리게 잡아 두고, 답이 오면 열린 채로 바꾼다(loadTaskFiles → refresh). 전에는 다시 열 때까지 항목이 없었다(이슈 3383).
    // S69-18(사용자 11/24): [수정] 바로 아래 [기한 바꾸기] — 메뉴 자리에 작은 기한 고르기(task-inline.js 날짜 칸), 고르면 바로 저장·5초 [되돌리기]. 끝낸 할 일에는 없다.
    render:raw=>{readyTaskDue();const id=currentTaskId(raw),task=lastTasks.find(t=>t.id===id),failed=newTaskState(id)==='failed';
      const items=failed?[['retry','다시 시도'],['delete','삭제',true]]:taskMenuItems({done:task?.status==='completed',late:taskIsLate(task),files:isNewId(id)?false:filesUnknown()?'wait':filesSupported()});
      return items.map(([key,text,danger,off])=>`<button type="button"${danger?' class="gt-menu-danger"':''} data-gt-menu-action="${key}"${off?' disabled':''}>${text}</button>`).join('')},
    onAction:(button,active)=>{active.trigger.focus({preventScroll:true});const action=button.dataset.gtMenuAction,id=currentTaskId(active.id),task=lastTasks.find(t=>t.id===id);if(action==='retry')retryNewTask(id);else if(action==='edit'){if(task)openEditor(task,{docked:true,picked:true})}else if(action==='due'){chooseTaskDue(id,active.trigger)}else if(action==='today')void pickTaskDue(id,todayDueKey());else if(action==='tomorrow')void pickTaskDue(id,tomorrowKey());else if(action==='reopen'){if(task)void completeTask(task)}else if(action==='files'){if(task)openFiles(task)}else queueDelete(active.id)}
  });
  return sec;
}
function closeScope(){const modal=document.querySelector('#gtScopeModal');if(!modal)return;modal.classList.add('hidden');modal.setAttribute('aria-hidden','true');window.KPTUA11y?.dialog.deactivate(modal,{restoreFocus:true})}
function openScope(){
  let modal=document.querySelector('#gtScopeModal');
  if(!modal){document.body.insertAdjacentHTML('beforeend',`<div id="gtScopeModal" data-kptu-history-all="1" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="gtScopeTitle"><div class="modal-card small-card"><div class="modal-head"><h2 id="gtScopeTitle">할 일 목록 안내</h2><button type="button" class="icon-btn" data-gt-scope-close data-close="gtScopeModal" aria-label="닫기">×</button></div><p class="gt-scope-note">${esc(SCOPE_NOTE)}</p></div></div>`);modal=document.querySelector('#gtScopeModal');modal.querySelector('[data-gt-scope-close]').onclick=closeScope;}
  modal.classList.remove('hidden');modal.setAttribute('aria-hidden','false');window.KPTUA11y?.dialog.activate(modal,{trigger:document.activeElement,initialFocus:'[data-gt-scope-close]',onRequestClose:closeScope});
}

function ensureModal(){let m=document.querySelector('#gtTaskModal');if(m)return m;document.body.insertAdjacentHTML('beforeend',word`<div id="gtTaskModal" class="modal hidden" data-enter-save role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="gtTaskHeading"><div class="modal-card small-card"><div class="modal-head"><div><h2 id="gtTaskHeading">Google 할 일</h2></div><button class="icon-btn" data-gt-close type="button" aria-label="닫기">×</button></div><label>할 일<textarea id="gtEditTitle" rows="1" data-autogrow data-enter-field="single"></textarea></label><div id="gtEditAttach" class="gt-att hidden"><span class="gt-att-label">첨부</span><div class="gt-att-list" data-gt-att-list></div></div><div class="gt-due-row"><label>기한<input id="gtEditDue" type="date"></label><div class="gt-due-quick" role="group" aria-label="기한 빠른 선택">${QUICK_DUES.map(([k,label])=>`<button type="button" class="ghost" data-gt-due-quick="${k}">${label}</button>`).join('')}</div></div><label>메모<textarea data-autogrow id="gtEditNotes" rows="4"></textarea></label><div id="gtNewFiles"></div><p class="gt-scope-note hidden" id="gtMeetingLinks"></p><p class="gt-scope-note hidden" id="gtSourceNote"></p><div class="gt-links" role="group" aria-label="연결할 사업영역·조직"><div id="gtEditLinkBody" class="gt-link-body"></div></div><div class="modal-action-footer"><div id="gtEditStatus" class="status"></div><div class="gt-modal-actions"><button id="gtDeleteBtn" class="ghost tl-danger hidden" type="button">삭제</button><button id="gtToggleBtn" class="ghost hidden" type="button">완료</button><button id="gtSaveBtn" data-enter-save-submit class="primary" type="button">저장</button></div></div></div></div>`);m=document.querySelector('#gtTaskModal');m.querySelector('[data-gt-close]').onclick=()=>{if(isDocked())void closeDocked();else closeEditor()};document.querySelector('#gtSaveBtn').onclick=()=>saveEditor();bindAutoSave(m);m.querySelectorAll('[data-gt-due-quick]').forEach(q=>q.onclick=()=>{if(!editorReady||(editorSaving&&!isDocked()))return;const n=q.dataset.gtDueQuick,field=document.querySelector('#gtEditDue'),put=day=>{if(!editorReady)return;/* FIX-잊지말기할일기한(2026-11-18): 새 할 일 창은 고친 할 일이 없으므로(editing=null) 빠른 버튼이 기한 칸만 바꾸고 [저장]이 그 날로 만든다. 예전에는 editing이 없으면 그냥 돌아가 버튼이 먹지 않았다. */if(!editing){if(editorSaving)return;field.value=day;paintQuick();return}if(isDocked()){dockQuick(day);return}if(editorSaving)return;const prev=dueDay(editing);field.value=day;saveEditor({quick:{day,prev}})};
  // S46-30: [다음주]는 다음 주 월~일 작은 목록(task-week-pick.js)을 열고, 고른 날로 바로 저장한다. 목록 밖·뒤로가기는 저장 없이 닫힘.
  if(n==='week')return openWeekPick(q,{selected:field.value,onPick:put});put(n===''?'':kstDateKey(Number(n)))});document.querySelector('#gtDeleteBtn').onclick=deleteEditor;document.querySelector('#gtToggleBtn').onclick=toggleEditor;newFiles=mountNewTaskFilePick(m.querySelector('#gtNewFiles'),{isBusy:()=>editorSaving,onError:text=>{document.querySelector('#gtEditStatus').textContent=text}});attach=mountTaskAttach(m.querySelector('#gtEditAttach'),{isBusy:()=>editorSaving,onError:text=>{document.querySelector('#gtEditStatus').textContent=text},onChange:()=>autoSave('attach',ATTACH_WAIT_MS),autoSave:()=>isDocked()});return m}
// TASK-추가창파일: [파일 붙이기] in the editor while it adds a new task, once the link table answers (as ⋯ → 파일 붙이기).
let newFiles=null;
// TASK-첨부교체: the 첨부 box of the edit window (교체·빼기·붙이기 held until [저장], task-files.js mountTaskAttach).
let attach=null;
// TEST-홈빠른입력안정화: a known yes shows the row at once; otherwise its place is kept (unseen) until the answer.
function paintNewFiles(task){if(!newFiles)return;newFiles.show(false);if(task)return;if(taskFilesKnown({rt})){newFiles.show(true);return}newFiles.wait();const seq=editorSeq;void taskFilesAvailable({rt}).then(on=>{if(seq===editorSeq&&!editing)newFiles.show(on)})}
// 주간 점검 12/13 9번과 같은 종류(요청 4386 B, 사용자 결정 12/14 (가)): 새 할 일 창에 글을 쓴 채 Esc = '닫을까요?' 한 번(일정 등록 창과 같은 말).
// 있는 할 일 수정은 닫을 때 저절로 저장되므로 묻지 않는다. × 단추는 그대로.
let escAsking=false;
async function requestEscClose(){
  const m=document.querySelector('#gtTaskModal');if(!m||m.classList.contains('hidden')||escAsking)return;
  if(!editing&&!editorSaving&&editorDirty()&&[document.querySelector('#gtEditTitle')?.value,document.querySelector('#gtEditNotes')?.value].some(v=>String(v||'').trim())){
    escAsking=true;let yes=false;const seq=editorSeq;
    try{yes=await askConfirm(m.querySelector('[data-gt-close]')||document.querySelector('#gtEditTitle'),{text:'쓰던 내용을 저장하지 않고 닫을까요?',ok:'닫기',cancel:'계속 쓰기',danger:true})}finally{escAsking=false}
    if(!yes||seq!==editorSeq||m.classList.contains('hidden'))return;
  }
  closeEditor();
}
function closeEditor(){editorSeq++;editorRequest=null;editorSaving=false;const m=document.querySelector('#gtTaskModal');if(!m)return;delete m.dataset.gtShown;const target=editorReturn?document.querySelector(editorReturn):null;clearTimeout(autoTimer);autoTimer=0;autoAgain=false;autoQuick=null;if(isDocked()){const hadFocus=m.contains(document.activeElement);m.classList.add('hidden');m.setAttribute('aria-hidden','true');placeEditor(false);taskPlace(null);editing=null;editorReturn='';paintSelection();if(hadFocus)(target?.getClientRects().length?target:focusFallback())?.focus({preventScroll:true});return}m.classList.add('hidden');m.setAttribute('aria-hidden','true');window.KPTUA11y?.dialog.deactivate(m,{restoreFocus:true,fallbackFocus:target?.getClientRects().length?target:focusFallback()});/* 주간 점검 12/13 1번(요청 4386 A): 주소의 task= 지우기는 창 층을 닫기 시작한 뒤에 — 라우터가 층의 뒤로가기가 끝난 자리(바닥 기록)에 적는다. 전에는 닫기 전에 지워 곧 버려질 층 기록만 고쳐, 폰에서 닫아도 바닥 주소에 task=가 남아 새로고침하면 창이 다시 열렸다. */taskPlace(null);editing=null;editorReturn=''}
// UI-PC할일: on a wide screen the [할 일] screen shows the same editor docked in the right pane instead of as a popup.
// It is the same element (it keeps its .modal look: buttons, labels) and the same save, complete and delete functions; only its place
// changes, and it is not a modal dialog there (no focus trap). Phones keep the popup.
// S51-13 TODO-폴드목록상세(2026-11-06 사용자 'ㅇ', docs/design/mockups/todo-fold-list-detail.html): the unfolded Fold (600px~, phone
// frame below 761) shows the same '왼쪽 목록 | 오른쪽 상세' as the PC. In the pane every change is saved at once (no [저장]; see
// autoSave below), ✕·Esc·Back close the pane (one history step, router layer 'task-detail'), and with nothing chosen there is no
// pane: the list takes the whole width (TASK-넓게쓰기, 2026-11-10; paintPane below). The folded phone keeps the popup and its [저장].
const PC=window.matchMedia?.(SPLIT_QUERY);
const FRAME_PC=window.matchMedia?.('(min-width:761px)');
const pcColumns=()=>!!PC?.matches;
// UI-칸폭조절: the boundary between the columns and the detail pane can be dragged (split-resize.js, remembered per screen).
function syncSplit(){const sec=document.querySelector('#gtTaskSection');if(sec)mountSplitResize({container:sec,name:'tasks',query:SPLIT_QUERY,label:'할 일 목록과 상세 칸 폭 조절',list:()=>sec.querySelector('.gt-cols'),pane:()=>sec.querySelector('#gtDetailPane'),active:()=>sec.classList.contains('gt-pc')&&!sec.classList.contains('gt-wide')&&pcColumns()&&tasksViewShown()})}
const isDocked=()=>document.querySelector('#gtTaskModal')?.dataset.gtDocked==='1';
// UI-저장자리(2026-10-27): [저장]과 상태 글은 팝업이든 PC 상세 칸이든 아래 줄(.modal-action-footer) 오른쪽 아래에 둔다. 예전에는 PC 상세 칸에서 제목 줄로 옮겨 있었다(2026-10-20).
// UI-칸안스크롤하나로(시안 A): PC 상세 칸은 따로 스크롤 없이 화면에 붙어 따라오고(follow-pane.js), 할 일을 열 때마다 칸 머리부터 보인다.
// S51-13: the pane is not a window of mobile-modal-history.js (data-kptu-history-off); its Back step is the router layer below.
// TASK-넓게쓰기(2026-11-10 사용자 B안, docs/design/mockups/task-wide-list.html): with nothing chosen there is no right pane — the
// list takes the whole width (every bucket stacked, titles not cut). Choosing a task opens '왼쪽 목록 | 오른쪽 상세' as before and
// closing it (✕·Esc·Back) widens the list again. This is the one place that decides it: the pane's hidden attribute and the
// section's gt-wide class follow whether the editor is docked in the pane; the drag boundary shows only with the pane.
function paintPane(open){const sec=document.querySelector('#gtTaskSection'),pane=document.querySelector('#gtDetailPane');const show=!!open||!!sec?.classList.contains('gt-pc');if(pane)pane.hidden=!show;if(sec){sec.classList.toggle('gt-wide',!show);syncSplit()}}
const paintPaneNow=()=>paintPane(!!document.querySelector('#gtDetailPane')?.classList.contains('has-task'));
function placeEditor(docked){const m=ensureModal(),pane=document.querySelector('#gtDetailPane');if(docked&&pane){m.dataset.kptuHistoryOff='1';if(m.parentElement!==pane)pane.append(m);m.classList.add('gt-docked');m.setAttribute('role','region');m.removeAttribute('aria-modal');m.dataset.gtDocked='1';pane.classList.add('has-task');paintPane(true);followPane(pane,FRAME_PC?.matches?{}:{narrow:true,bottom:bottomDock});return}if(m.parentElement!==document.body)document.body.append(m);m.classList.remove('gt-docked');m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');delete m.dataset.gtDocked;delete m.dataset.kptuHistoryOff;pane?.classList.remove('has-task');paintPane(false)}
// Unfolded Fold (phone frame): the quick input, the [달력|할 일|일기] row and the bottom bar float under the pane (shared height variables).
function bottomDock(){const cs=getComputedStyle(document.documentElement),v=n=>parseFloat(cs.getPropertyValue(n))||0;return v('--kptu-mobile-tab-height')+v('--kptu-switch-dock')+v('--kptu-quick-dock')}
// NAV-PC뒤로직전(옛 'task-detail' 한 겹을 대신함): the pane (PC and the unfolded Fold) is not a layer: each task the person picks is a back
// step of its own (router pick). The first pick from the summary keeps the summary as one step, so ‹ goes to the task picked before,
// then the summary (list only), then the screen before. ‹ › over a picked task opens it again; one no longer in the list leaves the list only.
function showPickedTask({task:id}={}){if(!pcColumns()||!tasksViewShown())return true;const open=isDocked()&&!document.querySelector('#gtTaskModal')?.classList.contains('hidden');if(!id){if(open)void closeDocked();return true}if(open&&editing?.id===id)return true;const task=lastTasks.find(t=>t.id===id);if(task)void openEditor(task,{docked:true});else if(open)void closeDocked();return true}
window.KPTURouter?.pick?.on?.('tasks',showPickedTask);
// S51-13 ②: in the pane every field saves by itself through the same saveEditor (update·link·unlink·attach), the pane stays open.
// Title: on leaving the field or Enter. 기한: the date field or a quick button. Memo: a moment after typing stops, and on leaving.
// Links: each tick. Attachments: a moment after the change (time for [되돌리기]). One save at a time; a change made during a save is
// saved right after it. A failure is said under the field it came from (and in the bottom line), the input stays.
const MEMO_WAIT_MS=800,ATTACH_WAIT_MS=1500;
let autoTimer=0,autoAgain=false,autoField='';
// S51-21 TODO-칸기한닫기(S49-6 되살림): in the pane a 기한 chosen by a quick button or the date field ('다른 날로 옮기기') is saved, then the
// pane closes and the small notice '○○ 기한을 …로 바꿨어요 [되돌리기]' shows (announceQuickDue, same as the phone window). Title·memo·links·
// attachments keep the pane open. autoQuick holds the pick until its save is confirmed; the same day again only closes.
let autoQuick=null;
function dockQuick(day,{fromField=false}={}){
  if(!isDocked()||!editing||!editorReady||editorGone)return;
  const field=document.querySelector('#gtEditDue'),prev=autoQuick?.id===editing.id?autoQuick.prev:dueDay(editing);
  if(!fromField){field.value=day;paintQuick()}
  if(!fromField&&!editorSaving&&!autoTimer&&!editorDirty()){autoQuick=null;void closeDocked();return}
  autoQuick={id:editing.id,day,prev};autoSave('due');
}
// A date typed by keys passes through half dates (year 0002…); only a whole date closes. Clearing the field saves and keeps the pane.
const WHOLE_DAY=/^(19|20)\d\d-\d\d-\d\d$/;
function autoSave(field,wait=0){if(!isDocked()||!editing||editorGone)return;autoField=field;clearTimeout(autoTimer);autoTimer=setTimeout(runAuto,wait)}
function runAuto(){autoTimer=0;if(!isDocked()||!editing||editorGone)return;if(editorSaving||!editorReady){autoAgain=true;return}if(editorDirty())void saveEditor({field:autoField})}
// Save what is waiting now (switching task, ✕, Back, 완료). True when nothing is left unsaved.
async function flushAuto(){
  // A 기한 move waiting here is saved as part of leaving (switch·✕·완료), so it does not close the pane on its own (S51-21).
  const was=editing;clearTimeout(autoTimer);autoTimer=0;autoQuick=null;
  for(let i=0;i<2;i++){
    if(editorRequest)await editorRequest.done;
    if(!isDocked()||editing!==was&&editing?.id!==was?.id)return false;
    if(!editorReady||editorGone)return !editorDirty();
    if(!editorDirty())return true;
    await saveEditor({field:autoField});
  }
  return !editorDirty();
}
async function closeDocked({fromBack=false}={}){
  const was=editing,seq=editorSeq;
  if(was&&editorReady&&(editorSaving||autoTimer||editorDirty())&&!(await flushAuto()))return false;
  if(editorSeq!==seq&&editing!==was)return false;
  closeEditor();return true;
}
function bindAutoSave(m){
  const title=m.querySelector('#gtEditTitle'),dueField=m.querySelector('#gtEditDue'),notes=m.querySelector('#gtEditNotes');
  title.addEventListener('change',()=>autoSave('title'));
  title.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing||e.keyCode===229||!isDocked())return;e.preventDefault();e.stopPropagation();autoSave('title')});
  dueField.addEventListener('change',()=>{paintQuick();if(isDocked()&&WHOLE_DAY.test(dueField.value))dockQuick(dueField.value,{fromField:true});else{if(autoQuick?.id===editing?.id)autoQuick=null;autoSave('due')}});
  notes.addEventListener('input',()=>autoSave('notes',MEMO_WAIT_MS));
  notes.addEventListener('change',()=>autoSave('notes'));
}
// The quick 기한 button that matches the date field is shown chosen (aria-pressed): pane, phone window and new-task window alike.
function paintQuick(){const m=document.querySelector('#gtTaskModal');if(!m)return;const value=document.querySelector('#gtEditDue')?.value||'',week=new Set(nextWeekDays().map(d=>d.day));m.querySelectorAll('[data-gt-due-quick]').forEach(q=>{const n=q.dataset.gtDueQuick,on=n==='week'?week.has(value):n===''?!value:value===kstDateKey(Number(n));q.setAttribute('aria-pressed',String(on))})}
// A failed save is said under the field it came from; a later good save clears it.
const FIELD_OF={title:'#gtEditTitle',due:'.gt-due-row',notes:'#gtEditNotes',links:'.gt-links',attach:'#gtEditAttach'};
function clearFieldNotice(){document.querySelectorAll('#gtTaskModal [data-gt-field-error]').forEach(el=>el.remove())}
function fieldNotice(field,text){clearFieldNotice();const m=document.querySelector('#gtTaskModal'),at=m?.querySelector(FIELD_OF[field]||'');const box=at?.closest('label')||at;if(!box||!text)return;const p=document.createElement('p');p.className='gt-field-error';p.dataset.gtFieldError=field;p.setAttribute('role','alert');p.textContent=text;box.after(p)}
// The card whose task is open in the pane is marked (one place, after every render and every open or close).
function paintSelection(){const id=isDocked()&&!document.querySelector('#gtTaskModal').classList.contains('hidden')?editing?.id:'';document.querySelectorAll('#gtTaskBody [data-gt-edit]').forEach(b=>{const on=!!id&&b.dataset.gtEdit===id;b.closest('.gt-row')?.classList.toggle('is-selected',on);if(on)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')})}
const linkKey=l=>l?.project_id?'p:'+l.project_id:l?.meeting_id?'m:'+l.meeting_id:'o:'+(l?.organization_id||'');
const keyLink=k=>k.startsWith('p:')?{project_id:k.slice(2)}:k.startsWith('m:')?{meeting_id:k.slice(2)}:{organization_id:k.slice(2)};
const workspaceOf=()=>rt?.context?.read?.()?.workspace?.id||window.__KPTU_BOOT_CONTEXT__?.workspace?.id||'';
const tasksViewShown=()=>{const v=document.querySelector('#tasksView');return !!v&&!v.classList.contains('hidden')};
// 맨 위 칸 '할 일에서 찾기': 친 글자(앞뒤 빈칸 뺀 소문자)가 제목에 든 할 일만 그린다. 목록 칸(#gtTaskSection)이 보일 때만 쓰인다.
// S70-67 SEARCH-비슷한것찾기: 판정은 공용 부품(screen-find.js findFor — 띄어쓰기 무시·오타·초성·앞부분, 비슷한 말·기간), 묶음(기한) 안은 맞은 정도 순, 제목 굵게.
let findQuery='',findText='',taskFind=null;
const findHit=t=>!findQuery||!!taskFind?.hitAt(String(t?.due||'').slice(0,10),t?.title);
const findScore=t=>findQuery&&taskFind?taskFind.best(t?.title)?.score??0:0;
registerScreenFind('tasks',{label:'할 일에서 찾기',marks:'#gtTaskSection .gt-main > b',active:()=>tasksViewShown()&&!!document.querySelector('#gtTaskSection'),value:()=>findQuery?findText:'',
  apply:(raw,{again}={})=>{findText=String(raw??'');const next=findText.trim().toLowerCase();if(next===findQuery&&!again)return;if(next!==findQuery)justAdded.clear();findQuery=next;renderTasks(lastTasks)}});
function toast(msg){const t=document.querySelector('#toast');if(!t){setSync(msg,true);return}t.textContent=msg;kptuHoldToast(t)}
function errorText(e){const msg=String(e?.message||e);if(/TASKS_SCOPE_REQUIRED|권한/.test(msg))return '구글 할 일 권한이 빠졌어요. 할 일 탭에서 다시 연결해 주세요.';if(/연결되지/.test(msg))return '구글 할 일을 연결하면 같이 볼 수 있어요(할 일 탭).';return msg}
// Link choices: active projects in the shared catalog's tree order, and my organizations (my-organizations.js, ORG-고르기통일;
// none when nothing is assigned, as before) in the shared organization order (TASK-조직순서), split into its groups.
// The Edge validates every target again. Existing links to targets not offered here are preserved by chosenLinks().
async function loadTargets(){const owner=currentOwner(),ws=workspaceOf(),cat=window.KPTUProjectCatalog,order=window.KPTUOrganizationOrder;if(linkTargets?.owner===owner)return linkTargets;if(!owner||!ws)throw new Error('작업공간 정보를 확인할 수 없어요.');const [snap,assignments,orgs]=await Promise.all([cat?.load?cat.load({workspaceId:ws,userId:owner}):null,rt.api(`/rest/v1/app_suborganization_assignees?user_id=eq.${encodeURIComponent(owner)}&select=organization_id`),rt.api(`/rest/v1/app_suborganizations?workspace_id=eq.${encodeURIComponent(ws)}&active=eq.true&select=id,name`)]);const assignedOrgs=order.forPicker(pickMyOrganizations(orgs||[],assignments||[],{whenNone:'none'}));const unlisted=order.hasGroups?.()===false?0:order.unlisted(assignedOrgs);if(unlisted)console.warn(`[Google Tasks] 조직 순서표 미등록: ${unlisted}개. 이름 일치 여부를 확인하세요.`);const out={owner,projects:(snap?.tree||[]).map(x=>({key:'p:'+x.project.id,label:cat.label(x.project.name,x.depth),name:x.project.name,depth:x.depth})),orgGroups:order.groups(assignedOrgs).map(g=>g.map(o=>({key:'o:'+o.id,label:o.name||'(이름 없음)',group:order.groupName(o)}))),allOrgs:(orgs||[]).filter(o=>o?.id)};if(currentOwner()===owner)linkTargets=out;return out}
// S52-01 UI-사업영역조직고르기창: the editor shows two lines (사업영역 · 조직) with the chosen ones as tags; [+ 고르기] opens the shared
// picker (area-org-picker.js). The keys ('p:'/'o:') and the save path below are unchanged. linkLines is the lines of the open editor.
let linkLines=null;
function mountLinkLines(box,targets,selected){
  box.innerHTML='';const host=document.createElement('div');box.append(host);
  // S61-52(CALL-상대표시정리 ④): 조직 줄 창 맨 아래 [직접 쓰기] — 모든 조직 고르기 창과 같은 부품·만들기 경로(feed-link.js orgWriteInFor).
  // 담당을 정해 둔 사람만(이 창이 내 담당 조직만 내놓으므로). 새 조직은 이 창 목록(linkTargets)에도 더한다.
  linkLines=mountAreaOrgLines(host,{onChange:()=>autoSave('links'),create:()=>{const t=linkTargets;return t?.orgGroups?.flat().length?orgWriteInFor({orgs:()=>t.allOrgs||(t.allOrgs=[]),onOrg:org=>{if(!t.orgGroups.flat().some(o=>o.key==='o:'+org.id))(t.orgGroups.at(-1)||(t.orgGroups[0]=[])).push({key:'o:'+org.id,label:org.name||'(이름 없음)',group:''})}}):null}});
  linkLines.set({areas:targets.projects.map(x=>({key:x.key,name:x.name,depth:x.depth})),orgGroups:targets.orgGroups.map(g=>g.map(o=>({key:o.key,name:o.label,group:o.group}))),selected});
  const lines=linkLines;void loadUsedKeys(rt,workspaceOf()).then(keys=>{if(linkLines===lines)lines.used(keys)});
}
// Links chosen in the editor. Links to targets that are not offered (e.g. an archived project) are kept as they are.
function chosenLinks(){if(!editorLinks)return null;if(!linkLines)return new Set(editorLinks);const shown=linkLines.known(),out=linkLines.value();for(const k of editorLinks)if(!shown.has(k))out.add(k);return out}
// FAMILY-잊지말기: 새 할 일 창에 제목·메모를 미리 채우고(title·memo, 글 속 날짜는 due — 없으면 오늘), 그 창에서 새로 만들어지면 한 번 알린다(onCreated). 기존 할 일 열기에는 쓰지 않는다.
let editorCreated=null;
// 방금 넣어 아직 저장 중인 할 일(임시 번호)은 저장이 끝나는 대로 연다. 그 사이 다른 할 일을 열거나 화면을 옮겼으면 열지 않는다.
const NOT_SAVED='아직 저장되지 않은 할 일이에요. 먼저 [다시 시도]를 눌러 주세요.';
let openAsk=0;
function openEditor(task=null,opts={}){
  const ask=++openAsk;if(!isNewId(task?.id))return openEditorNow(task,opts);
  const seq=editorSeq,owner=currentOwner(),view=window.KPTURouter?.current;
  return savedTask(task).then(made=>{if(ask!==openAsk||seq!==editorSeq||owner!==currentOwner()||view!==window.KPTURouter?.current)return;if(!made){toast(NOT_SAVED);return}return openEditorNow(lastTasks.find(t=>t.id===made.id)||made,opts)});
}
async function openEditorNow(task=null,{links=[],focusLinks=false,docked=false,picked=false,title:presetTitle='',memo:presetMemo='',due:presetDue='',onCreated=null,history:ownStep=false}={}){docked=docked&&!!task&&pcColumns()&&tasksViewShown()&&!!document.querySelector('#gtDetailPane');if(docked&&isDocked()&&editing&&editing.id!==task.id&&editorReady&&!document.querySelector('#gtTaskModal').classList.contains('hidden')&&(editorSaving||autoTimer||editorDirty())){/* S51-13: the pane saves what is waiting first; only a failed save asks. */const was=editing,askSeq=editorSeq;if(!(await flushAuto())){if(editing?.id!==was.id||editorSeq!==askSeq)return;if(!(await askConfirm(document.activeElement,{text:'저장하지 못한 수정이 있습니다. 다른 할 일을 열까요?',ok:'열기'}))||editing?.id!==was.id||editorSeq!==askSeq||editorSaving)return}else if(editorSeq!==askSeq)return}const pending=task?.id?pendingEditors.get(taskUncertaintyKey(task.id)):null;editorRequest=null;editorSaving=false;const trigger=document.activeElement,kind=trigger?.dataset?.gtMenu?'menu':trigger?.dataset?.gtEdit?'edit':'';editorReturn=kind&&task?.id?`[data-gt-${kind}="${CSS.escape(task.id)}"]`:'';const m=ensureModal(),seq=++editorSeq;editorGone=false;clearTimeout(autoTimer);autoTimer=0;autoAgain=false;autoQuick=null;const paneWasOpen=isDocked()&&!m.classList.contains('hidden');placeEditor(docked);if(docked&&picked)window.KPTURouter?.pick?.record?.('tasks',{task:task.id},{fromNone:!paneWasOpen});/* history: 다른 화면(홈) 위에 띄운 창은 PC에서도 뒤로 한 번 = 닫기(일정 창과 같음) */if(ownStep&&!docked)m.dataset.kptuHistoryAll='1';else delete m.dataset.kptuHistoryAll;clearFieldNotice();m.querySelectorAll('input,textarea,.aop-lines button,#gtSaveBtn,#gtDeleteBtn,#gtToggleBtn').forEach(el=>el.disabled=false);editing=task;editorReady=false;editorLinks=null;editorPreset=links;document.querySelector('#gtTaskHeading').textContent=task?'Google 할 일 수정':'Google 할 일 추가';editorCreated=!task&&typeof onCreated==='function'?onCreated:null;document.querySelector('#gtEditTitle').value=task?task.title||'':String(presetTitle||'');/* S50-36: 새로 쓰는 할 일은 기한 칸에 오늘(한국 날짜)을 미리 채운다(task-due.mjs newTaskDue 한 곳). 지우면 기한 없음, 고칠 때는 그 할 일의 기한 그대로. */document.querySelector('#gtEditDue').value=task?(task.due?String(task.due).slice(0,10):''):newTaskDue(presetDue);document.querySelector('#gtEditNotes').value=task?splitTaskNotes(task.notes).memo:String(presetMemo||'');paintQuick();paintAttach(task);document.querySelector('#gtDeleteBtn').classList.toggle('hidden',!task);m.classList.toggle('gt-has-task',!!task);const toggle=document.querySelector('#gtToggleBtn');toggle.classList.toggle('hidden',!task);toggle.textContent=task?.status==='completed'?'완료 취소':'완료';toggle.disabled=true;document.querySelector('#gtSaveBtn').disabled=true;/* S67-01: 빠른 기한 버튼도 연결 정보를 다 읽을 때까지 [완료]·[저장]처럼 잠근다. 전에는 눌리는 모양인데 눌러도 아무 일이 없었다(editorReady 전). */m.querySelectorAll('[data-gt-due-quick]').forEach(q=>q.disabled=true);editorDraft=readEditorDraft();document.querySelector('#gtEditStatus').textContent='';paintSourceNote(task);paintNewFiles(task);void readEditorFiles(task);const box=document.querySelector('#gtEditLinkBody'),meetingBox=document.querySelector('#gtMeetingLinks');linkLines=null;box.innerHTML=waitInlineHtml();meetingBox.textContent='';meetingBox.classList.add('hidden');m.classList.remove('hidden');m.setAttribute('aria-hidden','false');m.dataset.gtShown='1';if(docked)paintSelection();else window.KPTUA11y?.dialog.activate(m,{trigger:document.activeElement,initialFocus:'#gtEditTitle',onRequestClose:()=>void requestEscClose()});taskPlace(task);fitHeight(document.querySelector('#gtEditTitle'));document.querySelector('#gtEditTitle').focus();if(task?.id&&verifiedOwner!==currentOwner()&&(cacheRead(currentOwner())||[]).some(t=>t.id===task.id))void recheckOpened(task.id,seq);
  try{const [targets,cur]=await Promise.all([loadTargets(),task?rt.api(endpoint('links')+'&task_id='+encodeURIComponent(task.id)):{links,meeting_links:[]}]);if(seq!==editorSeq)return;const projectOrg=cur?.links||[],meetingLinks=cur?.meeting_links||[],selected=new Set([...projectOrg,...meetingLinks].filter(l=>!l.status||l.status==='confirmed').map(linkKey));editorLinks=selected;mountLinkLines(box,targets,selected);if(meetingLinks.length){const known=new Map((window.KPTUTeamData?.meetings?.()||[]).map(row=>[row.id,row.series_name||row.title]));meetingBox.textContent=word('사업 보고: ')+meetingLinks.map(link=>known.get(link.meeting_id)||word('사업 보고 연결')).join(', ');meetingBox.classList.remove('hidden');const missing=meetingLinks.filter(link=>!known.has(link.meeting_id));if(missing.length){const rows=await Promise.all(missing.map(link=>rt.api('/rest/v1/app_meetings?id=eq.'+encodeURIComponent(link.meeting_id)+'&select=id,title,series_name&limit=1').catch(()=>[])));if(seq===editorSeq){rows.flat().forEach(row=>known.set(row.id,row.series_name||row.title));meetingBox.textContent=word('사업 보고: ')+meetingLinks.map(link=>known.get(link.meeting_id)||word('사업 보고 연결')).join(', ')}}}if(pending){document.querySelector('#gtEditStatus').innerHTML=waitInlineHtml();await pending.done;if(seq!==editorSeq||pending.epoch!==editorSession()||pending.owner!==currentOwner())return;const latest=await rt.api(endpoint('links')+'&task_id='+encodeURIComponent(task.id),{singleFlight:false});if(seq!==editorSeq||pending.epoch!==editorSession()||pending.owner!==currentOwner())return;editorLinks=confirmedKeys(latest);if(pending.savedText)editorDraft=pending.savedText;document.querySelector('#gtEditStatus').textContent='앞선 저장 처리가 끝났습니다. 현재 입력을 확인한 뒤 저장해 주세요.';}if(focusLinks)linkLines?.focus()}catch{if(seq!==editorSeq)return;editorLinks=null;box.innerHTML='<span class="gt-error">연결 정보를 불러오지 못했어요. 연결은 그대로 두고 할 일만 저장합니다.</span>'}finally{if(seq===editorSeq){editorReady=true;toggle.disabled=editorSaving||editorGone;document.querySelector('#gtSaveBtn').disabled=editorSaving||editorGone;m.querySelectorAll('[data-gt-due-quick]').forEach(q=>q.disabled=editorGone)}}}
// CAL-저장본먼저: a task opened from this device's saved copy (before any fresh read this visit) is looked up in Google's latest list.
// Only tasks that are in the saved copy: a task handed in from elsewhere (e.g. a project list) is not judged by this list.
// When it is no longer there it was deleted elsewhere: say so, keep the editor from saving, and drop it from every list and the copy.
async function recheckOpened(id,seq){
  const owner=currentOwner();let r;try{r=await listTasks()}catch{return}
  if(seq!==editorSeq||r.owner!==owner||currentOwner()!==owner||r.status!=='ok'||r.tasks.some(t=>t.id===id)||pendingDeletes.has(id))return;
  editorGone=true;dropGone(id,owner);
  const st=document.querySelector('#gtEditStatus');if(st)st.textContent='삭제된 항목입니다. 다른 곳에서 삭제돼 목록에서 뺐습니다.';
  ['#gtSaveBtn','#gtDeleteBtn','#gtToggleBtn'].forEach(sel=>{const b=document.querySelector(sel);if(b)b.disabled=true});
}
function dropGone(id,owner){lastTasks=lastTasks.filter(t=>t.id!==id);if(cacheOwnerId===owner)cacheWrite(owner,lastTasks);if(tasksViewShown())renderTasks(lastTasks);notifyState();window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed',{detail:{source:'gone'}}))}
// Compare the draft exactly, including whitespace and retained links. Never save a draft as a side effect of completion.
function readEditorDraft(){return JSON.stringify(['#gtEditTitle','#gtEditDue','#gtEditNotes'].map(selector=>document.querySelector(selector).value))}
function editorDirty(){const chosen=chosenLinks();return readEditorDraft()!==editorDraft||!!attach?.dirty()||Boolean(chosen&&editorLinks&&(chosen.size!==editorLinks.size||[...chosen].some(key=>!editorLinks.has(key))))}
async function toggleEditor(){
  // S51-13: in the pane what is waiting is saved first (same as switching task), then 완료.
  if(isDocked()&&editing&&editorReady&&(editorSaving||autoTimer||editorDirty())){const was=editing.id;if(!(await flushAuto())||editing?.id!==was)return}
  if(editorSaving||!editing||!editorReady)return;
  const task=editing,m=ensureModal(),st=document.querySelector('#gtEditStatus'),seq=editorSeq,epoch=sessionEpoch,owner=currentOwner();
  if(editorDirty()){st.textContent='수정한 내용을 먼저 저장하세요. 완료 상태는 바꾸지 않았어요.';return}
  if(pendingToggles.has(task.id)){st.textContent='완료 상태를 저장 중입니다. 잠시 후 다시 눌러 주세요.';return}
  const controls=[...m.querySelectorAll('input,textarea,.aop-lines button,#gtSaveBtn,#gtDeleteBtn,#gtToggleBtn')].map(el=>({el,disabled:el.disabled}));
  editorSaving=true;controls.forEach(({el})=>{el.disabled=true});st.textContent='';
  try{
    const finishing=task.status!=='completed',result=await toggleTask(task);
    if(seq!==editorSeq||!stillCurrent(epoch,owner)||editing?.id!==task.id||m.classList.contains('hidden'))return;
    if(result?.ok){closeEditor();if(finishing)announceDone(task,result)}else if(result?.message)st.textContent=result.message;
  }finally{if(seq===editorSeq&&stillCurrent(epoch,owner)){editorSaving=false;controls.forEach(({el,disabled})=>{el.disabled=disabled})}}
}
const editorSession=()=>rt.session.epoch();
const editorCall=(r,path,options={})=>rt.api(path,{...options,expectedSessionEpoch:r.epoch});
const sameKeys=(a,b)=>a.size===b.size&&[...a].every(k=>b.has(k));
const confirmedKeys=d=>{
  if(!Array.isArray(d?.links)||(d.meeting_links!=null&&!Array.isArray(d.meeting_links)))throw new Error('연결 저장 결과를 확인하지 못했어요.');
  return new Set([...d.links,...(d.meeting_links||[])].filter(l=>!l.status||l.status==='confirmed').map(linkKey));
};
const confirmedTask=(d,id=null)=>d?.ok===true&&typeof d.task?.id==='string'&&d.task.id&&(!id||d.task.id===id);
const editorActive=r=>editorRequest===r&&r.seq===editorSeq&&r.epoch===editorSession()&&r.owner===currentOwner()&&editing?.id===r.task?.id&&!document.querySelector('#gtTaskModal').classList.contains('hidden');
const taskUncertaintyKey=id=>`${editorSession()}:${currentOwner()}:${id}`;
function editorNotice(text,{recover=false,reconnect=false}={}){
  const st=document.querySelector('#gtEditStatus');st.textContent=text;
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='mini';b.textContent=label;b.onclick=fn;st.append(document.createTextNode(' '),b)};
  if(reconnect)button(connectText('tasks','reconnect').button,()=>connect());
  if(recover)button('목록에서 저장 결과 확인',()=>recoverCreatedTask());
}
async function recoverCreatedTask(){
  const attempt=createAttempt,seq=editorSeq,epoch=editorSession(),owner=currentOwner();
  const active=()=>seq===editorSeq&&epoch===editorSession()&&owner===currentOwner()&&!document.querySelector('#gtTaskModal').classList.contains('hidden');
  if(!attempt||attempt.owner!==owner||attempt.epoch!==epoch||attempt.pending)return;
  editorNotice('저장된 할 일을 직접 선택해 주세요. 새 할 일은 다시 만들지 않습니다.');
  try{
    const d=await fetchOverview(true,epoch);if(!active())return;
    if(!Array.isArray(d?.tasks)||d.authorized===false||d.connected===false)throw new Error('Google 할 일 목록을 확인하지 못했어요.');
    const rows=attempt.task?d.tasks.filter(t=>t.id===attempt.task.id):d.tasks;
    const st=document.querySelector('#gtEditStatus');
    if(!rows.length)return editorNotice('목록에서 결과를 찾지 못했어요. Google 할 일에서 먼저 확인해 주세요.',{recover:true});
    for(const t of rows.filter(t=>typeof t.id==='string'&&t.id)){
      const b=document.createElement('button');b.type='button';b.className='mini';b.textContent=(t.title||'제목 없음')+' · 이 할 일에 이어서 저장';
      b.onclick=async()=>{b.disabled=true;try{
        const links=await rt.api(endpoint('links')+'&task_id='+encodeURIComponent(t.id),{singleFlight:false,expectedSessionEpoch:epoch});if(!active())return;
        const keys=confirmedKeys(links);editing={...t};editorLinks=keys;editorDraft=JSON.stringify([t.title||'',t.due?String(t.due).slice(0,10):'',splitTaskNotes(t.notes).memo]);createAttempt=null;
        document.querySelector('#gtTaskHeading').textContent='Google 할 일 수정';document.querySelector('#gtDeleteBtn').classList.remove('hidden');document.querySelector('#gtToggleBtn').classList.remove('hidden');
        editorNotice('선택한 할 일에 이어서 저장합니다. 입력과 연결을 확인한 뒤 저장해 주세요.');
      }catch(e){if(active())editorNotice('연결을 확인하지 못했어요. '+errorText(e),{recover:true})}};
      st.append(document.createTextNode(' '),b);
    }
  }catch(e){if(active())editorNotice(errorText(e),{recover:true})}
}
// BIZ-저장먼저닫기 3차(S59-18): 할 일(글)이 저장된 뒤 고른 파일은 이 할 일의 뒤 줄로 넘기고 창은 기다리지 않는다(task-files.js sendTaskFilesBehind —
// 진행·끝·못 올림·[다시 올리기]는 하단바 위 한 줄). 같은 계정·세션일 때만 넘긴다(그사이 창을 닫았어도 — 할 일은 이미 저장됐다).
function sendChosenFiles(r){
  if(r.owner!==currentOwner()||r.epoch!==editorSession()||!r.task?.id)return;
  const files=r.files;r.files=[];
  if(files.length){if(editorActive(r))newFiles?.show(false);sendTaskFilesBehind({task:r.task,files,count:r.fresh?0:null,rt})}
  const behind=r.behind;r.behind=null;
  if(behind&&(behind.swaps.length||behind.add.length))sendTaskFilesBehind({task:r.task,files:behind.add,swaps:behind.swaps,count:behind.count,rt});
}
// TASK-첨부교체 + BIZ-저장먼저닫기 3차: 수정 창 [저장]의 첨부 계획. 메모 줄에만 있는 파일(첨부 표에 없음)의 빼기·교체 원래 줄은 앞의 글 저장에서 같이 정리한다(서버 일 없음).
function planNotes(r){
  const plan=r.att,drop=new Set([...plan.remove,...plan.swap.map(s=>s.from)].filter(f=>!f.inTable).map(f=>f.drive_file_id));
  const keep=splitTaskNotes(r.task.notes).attachments.filter(f=>!drop.has(f.drive_file_id));
  return {noteOnly:drop.size>0,notes:joinTaskNotes(JSON.parse(r.text)[2],keep)};
}
// 글 저장 뒤: 빼기(파일을 올리지 않는 짧은 요청)는 여기서 — 같은 할 일의 뒤 줄이 돌고 있으면 그 뒤에 서서(서버가 메모 줄을 한 번에 하나씩 고치게).
// 교체·붙이기의 새 파일은 r.behind로 남겨 sendChosenFiles가 뒤 줄에 넘긴다(새 파일을 올린 뒤 원래 것을 뺌, 차 있으면 먼저 뺌).
async function applyAttachEdits(r){
  const plan=r.att;r.att=null;
  const remove=plan.remove.filter(f=>f.inTable);
  let result={failed:[],gone:new Set(),files:null,task:null};
  if(remove.length)await taskFileLine.add(r.task.id,{note_id:r.task.id,entries:[]},async()=>{result=await applyTaskAttachPlan(r.task.id,{remove,swap:[],add:[],tableCount:plan.tableCount},{rt,onProgress:(i,n,name,doing)=>{if(editorActive(r))editorNotice(`${name} ${doing}… (${i+1}/${n})`)}})});
  if(r.owner===currentOwner()&&result.files)keepFilesOf(r.owner,r.task.id,result.files);
  const gone=remove.filter(f=>result.gone.has(f.drive_file_id)).length;
  r.behind={swaps:plan.swap.map(s=>({from:s.from.inTable?s.from:null,file:s.file})),add:plan.add,count:result.files?result.files.length:Math.max(0,(Number(plan.tableCount)||0)-gone)};
  if(result.task?.id===r.task.id&&typeof result.task.notes==='string')r.task={...r.task,notes:result.task.notes};
  // 잡아 둔 변경은 넘겼으니 칸은 저장된 파일로 다시 그린다(교체·붙이기의 새 파일은 뒤 줄이 붙인 뒤 kptu:task-files-sent로 채워진다).
  if(editorActive(r)){editing=r.task;paintAttach(editing)}
  return taskAttachNotice(result);
}
// S49-6 TODO-기한버튼닫기: [오늘][내일][모레][다음주 ▾][기한 없음]으로 저장되면(수정 중이던 제목·메모·연결도 같은 저장에 함께 실림) PC에 붙인 칸이든 폰 창이든
// 상세를 닫고 고른 줄 표시를 푼다(closeEditor). 결과는 위쪽 작은 알림 '○○ 기한을 11월 5일(목)로 바꿨어요 [되돌리기]'. 다시 눌러 같은 날이면 닫기만 한다.
function announceQuickDue(task,{day,prev}){
  if(!task?.id||day===prev)return;
  const title=String(task.title||'제목 없음').trim(),name=title.length>14?title.slice(0,14)+'…':title;
  const text=!day?`'${name}' 기한을 없앴어요.`:day===tomorrowKey()?`'${name}' 기한을 내일로 옮겼어요.`:`'${name}' 기한을 ${shortDay(day)}로 바꿨어요.`;
  const owner=currentOwner();
  offerUndoNotice({text,onUndo:async()=>{
    if(owner!==currentOwner())return {status:'stale'};
    try{const next=await moveTaskToDay(task,prev);if(owner===currentOwner()){taskSaved(next)}return {status:'restored',message:'기한을 되돌려 놨어요.'}}
    catch{return {status:'failed',message:'기한을 되돌리지 못했어요.'}}
  }});
}
// S69-18 TASK-메뉴기한: 할 일 화면 ⋯·우클릭 [기한 바꾸기]. 날짜 칸은 다른 할 일 줄과 같은 task-inline.js 것([오늘][내일][모레][다음주][기한 없음] + 달력),
// 저장은 수정 창의 빠른 기한과 같은 google-tasks action=update(task-due.mjs moveTaskToDay), 알림은 수정 창과 같은 announceQuickDue('… [되돌리기]').
// 그 할 일이 PC 상세 칸에 열려 있으면 칸의 빠른 기한(dockQuick)으로 넘겨 칸에서 고치던 내용과 한 번에 저장한다.
const dueMoving=new Set();
function chooseTaskDue(id,anchor){const task=lastTasks.find(t=>t.id===id);if(!task||task.status==='completed'||!anchor?.isConnected)return;openTaskDue(anchor,{name:shortName(task.title),value:dueDay(task),onPick:day=>void pickTaskDue(id,day)})}
async function pickTaskDue(id,day){
  const task=lastTasks.find(t=>t.id===id);if(!task||pendingDeletes.has(id)||dueMoving.has(id))return;
  const prev=dueDay(task);if(day===prev)return;
  const m=document.querySelector('#gtTaskModal');
  if(editing?.id===id&&m&&!m.classList.contains('hidden')){if(isDocked()&&editorReady){dockQuick(day);return}inlineToast('할 일을 저장하는 중이에요. 잠시 뒤 다시 눌러 주세요.');return}
  const owner=currentOwner();dueMoving.add(id);
  try{const next=await moveTaskToDay(task,day,rt);if(owner!==currentOwner())return;taskSaved(next);announceQuickDue(next,{day,prev})}
  catch(error){if(owner===currentOwner())inlineToast(error?.message&&!error.status?error.message:'기한을 바꾸지 못했어요. 다시 시도해 주세요.')}
  finally{dueMoving.delete(id)}
}
async function saveEditor(opt){
  const quick=opt&&typeof opt==='object'&&opt.quick&&typeof opt.quick==='object'?opt.quick:null;
  // S51-13: in the pane (docked) a save keeps it open, except a 기한 move (S51-21 autoQuick); a change made while one is running is saved right after it.
  const docked=isDocked()&&!!editing;let field=opt&&typeof opt==='object'&&opt.field||autoField||'title';
  if(editorSaving||!editorReady){if(docked)autoAgain=true;return}
  {const w=[newFiles?.settled?.(),attach?.settled?.()].filter(Boolean);if(w.length)await Promise.all(w)} // STAB-갈래4흔들림: 고른 파일의 같은 파일 찾기가 끝난 뒤에 파일을 읽는다
  if(editorSaving||!editorReady){if(docked)autoAgain=true;return}
  const title=document.querySelector('#gtEditTitle').value.trim();if(!title){editorNotice('할 일을 입력해 주세요.');if(docked)fieldNotice('title','할 일을 입력해 주세요.');return}
  const chosen=chosenLinks();if(chosen&&[...chosen].filter(k=>!k.startsWith('m:')).length>MAX_LINKS)return editorNotice(`연결은 ${MAX_LINKS}개까지 선택할 수 있습니다.`);
  const owner=currentOwner(),epoch=editorSession();if(!owner)return editorNotice('로그인이 필요합니다.');
  if(!editing&&createAttempt?.owner===owner&&createAttempt.epoch===epoch){editorNotice(createAttempt.pending?'앞선 할 일을 저장 중입니다. 결과가 확인될 때까지 새로 만들지 않습니다.':'앞선 할 일의 저장 결과를 확인해 주세요. 새로 만들지 않았어요.',{recover:!createAttempt.pending});return}
  const r={owner,epoch,seq:editorSeq,task:editing,text:readEditorDraft(),chosen:chosen?new Set(chosen):null,files:newFiles?.files()||[],att:editing&&attach?.dirty()?attach.plan():null},b=document.querySelector('#gtSaveBtn'),toggle=document.querySelector('#gtToggleBtn');
  const body={action:r.task?'update':'create',task_id:r.task?.id||null,title,notes:joinTaskNotes(document.querySelector('#gtEditNotes').value,splitTaskNotes(r.task?.notes).attachments),due:document.querySelector('#gtEditDue').value||null};
  if(r.task)body.task_list_id=r.task.taskListId||null;else body.links=[...(r.chosen||new Set(editorPreset.map(linkKey)))].map(keyLink);
  r.done=new Promise(resolve=>{r.finish=resolve});if(r.task)pendingEditors.set(taskUncertaintyKey(r.task.id),r);editorRequest=r;editorSaving=true;b.disabled=true;toggle.disabled=true;newFiles?.render();attach?.render();editorNotice('저장 중…');
  let stage='body',attempt=null,filesNotice='';
  try{
    if(r.task&&uncertainTasks.has(taskUncertaintyKey(r.task.id))){
      const kind=uncertainTasks.get(taskUncertaintyKey(r.task.id));
      if(kind==='body'){
        const d=await fetchOverview(true,r.epoch);if(!editorActive(r))return;
        const t=d?.tasks?.find(t=>t.id===r.task.id);if(!t)throw new Error('앞선 저장 결과를 확인하지 못했어요. Google 할 일에서 확인해 주세요.');
        editorDraft=JSON.stringify([t.title||'',t.due?String(t.due).slice(0,10):'',splitTaskNotes(t.notes).memo]);
      }
      const d=await editorCall(r,endpoint('links')+'&task_id='+encodeURIComponent(r.task.id),{singleFlight:false});if(!editorActive(r))return;
      editorLinks=confirmedKeys(d);uncertainTasks.delete(taskUncertaintyKey(r.task.id));
    }
    // BIZ-저장먼저닫기 3차(S59-18): 글(제목·메모) 먼저 저장한다. 첨부 계획 가운데 메모 줄에만 있는 파일의 줄 정리는 이 저장에 같이 싣고,
    // 첨부 표의 빼기는 글 저장 뒤(applyAttachEdits), 교체·붙이기의 새 파일은 창을 닫은 뒤 뒤 줄에서(서버 update는 표에서 첨부 줄을 다시 만든다).
    if(r.task&&r.att){const pre=planNotes(r);body.notes=pre.notes;if(pre.noteOnly)r.notesChanged=true}
    if(!r.task||r.text!==editorDraft||r.notesChanged){
      if(!editorActive(r))return;
      if(!r.task){attempt={owner,epoch,pending:true,task:null};createAttempt=attempt}
      const d=r.task?await editorCall(r,endpoint('update'),{method:'POST',body}):await createGoogleTask(body,{api:(path,options)=>editorCall(r,path,options)});
      if(attempt){attempt.pending=false;if(confirmedTask(d))attempt.task=d.task}
      if(!editorActive(r)){
        if(attempt&&owner===currentOwner()&&epoch===editorSession()&&confirmedTask(d)&&!d.link_error)createAttempt=null;
        // The window was closed while Google made the task: its chosen files still go up behind (the bottom line says how it went).
        if(!r.task&&r.files.length&&confirmedTask(d)&&owner===currentOwner()&&epoch===editorSession()){r.task={...d.task};r.fresh=true;sendChosenFiles(r);tasksChanged()}
        return;
      }
      if(!confirmedTask(d,r.task?.id))throw new Error('저장 결과를 확인하지 못했어요.') ;
      if(!r.task){r.task=editing={...d.task};r.fresh=true;editorLinks=confirmedKeys(d);document.querySelector('#gtTaskHeading').textContent='Google 할 일 수정';const created=editorCreated;editorCreated=null;if(created)try{created(d.task.id)}catch{}}
      editing=r.task={...r.task,...d.task};paintAttach(editing);
      // STAB-저장먼저닫기흔들림: 서버가 확인한 할 일을 목록에도 바로 넣는다(다시 읽기를 기다리지 않음). 빠른 기한으로 칸이 닫힌 뒤 곧바로
      // 같은 할 일을 다시 열어도 옛 기한이 아니라 저장한 기한으로 열린다.
      if(owner===currentOwner()&&lastTasks.some(t=>t.id===r.task.id)){const shown=lastTasks.find(t=>t.id===r.task.id),want=pendingToggles.get(r.task.id);putTask(want?withStatus({...shown,...d.task},want.want):{...shown,...d.task},owner)}
      editorDraft=r.text;r.savedText=r.text;pendingEditors.set(taskUncertaintyKey(r.task.id),r);
      sendChosenFiles(r); // 새 할 일의 고른 파일은 할 일이 생긴 바로 뒤 줄로(연결 저장을 기다리지 않음). 수정 창의 첨부 계획은 아래 빼기 뒤에.

      if(d.link_error){
        stage='links';
        const actual=await editorCall(r,endpoint('links')+'&task_id='+encodeURIComponent(r.task.id),{singleFlight:false});if(!editorActive(r))return;
        editorLinks=confirmedKeys(actual);editorNotice('할 일은 저장했습니다. 연결은 일부만 저장됐을 수 있습니다. 확인한 뒤 저장해 주세요.'+(filesNotice?' '+filesNotice:''));r.failed=true;if(docked)field='links';tasksChanged();return;
      }
    }
    // 글이 저장된 뒤 창을 닫았어도(같은 계정·세션) 잡아 둔 첨부 변경과 고른 파일은 끝까지 보낸다 — 할 일은 이미 저장됐다.
    if(!editorActive(r)){if(r.task&&r.att&&r.owner===currentOwner()&&r.epoch===editorSession())await applyAttachEdits(r);sendChosenFiles(r);return}
    // 첨부 표의 빼기(글 저장 뒤). 교체·붙이기의 새 파일과 새 할 일의 고른 파일(목록에서 고른 할 일 포함)은 뒤 줄로 — 창은 기다리지 않는다.
    if(r.task&&r.att){stage='files';filesNotice=await applyAttachEdits(r);stage='body';if(!editorActive(r)){sendChosenFiles(r);tasksChanged();return}}
    sendChosenFiles(r);
    if(r.chosen&&editorLinks){
      stage='links';
      const add=[...r.chosen].filter(k=>!editorLinks.has(k));
      if(add.length){const d=await editorCall(r,endpoint('link'),{method:'POST',body:{action:'link',task_id:r.task.id,links:add.map(keyLink)}});if(!editorActive(r))return;if(d?.ok!==true)throw new Error('연결 저장 결과를 확인하지 못했어요.');editorLinks=confirmedKeys(d)}
      const del=[...editorLinks].filter(k=>!r.chosen.has(k));
      if(del.length){const d=await editorCall(r,endpoint('unlink'),{method:'POST',body:{action:'unlink',task_id:r.task.id,links:del.map(keyLink)}});if(!editorActive(r))return;if(d?.ok!==true)throw new Error('연결 저장 결과를 확인하지 못했어요.');editorLinks=confirmedKeys(d)}
      if(!sameKeys(editorLinks,r.chosen))throw new Error('연결 저장 결과가 선택과 다릅니다.');
    }
    if(!editorActive(r))return;
    if(createAttempt===attempt||(createAttempt?.task?.id===r.task?.id))createAttempt=null;
    const current=chosenLinks(),unchanged=readEditorDraft()===r.text&&(!r.chosen||!!current&&sameKeys(current,r.chosen));
    const moved=docked&&!filesNotice&&unchanged&&autoQuick?.id===r.task?.id&&(body.due||'')===autoQuick.day?autoQuick:null;
    if(moved){autoQuick=null;const saved=r.task;closeEditor();announceQuickDue(saved,moved)}
    else if(docked){clearFieldNotice();editorNotice(filesNotice||'저장했어요.');if(filesNotice)r.failed=true,field='attach';if(!unchanged)autoAgain=true}
    else if(filesNotice)editorNotice(filesNotice);
    else if(unchanged){if(quick){const saved=r.task;closeEditor();announceQuickDue(saved,quick)}else{const wasDocked=isDocked();closeEditor();if(wasDocked)notify('저장했어요.')}}else editorNotice('보낸 내용은 저장했어요. 이후 수정한 내용은 아직 저장하지 않았어요.');
    tasksChanged();
  }catch(e){
    if(attempt)attempt.pending=false;
    r.failed=true;
    if(!editorActive(r)){if(r.task&&r.epoch===editorSession()&&r.owner===currentOwner())uncertainTasks.set(taskUncertaintyKey(r.task.id),stage);return}
    const scope=/TASKS_SCOPE_REQUIRED|권한/.test(String(e?.message||''));
    if(stage==='links'&&r.task){
      uncertainTasks.set(taskUncertaintyKey(r.task.id),'links');
      try{const d=await editorCall(r,endpoint('links')+'&task_id='+encodeURIComponent(r.task.id),{singleFlight:false});if(!editorActive(r))return;editorLinks=confirmedKeys(d);uncertainTasks.delete(taskUncertaintyKey(r.task.id))}catch{}
      if(!editorActive(r))return;
      editorNotice('할 일은 저장했습니다. 연결 저장을 확인해 주세요. '+errorText(e)+(filesNotice?' '+filesNotice:''),{reconnect:scope});
    }else if(scope){if(createAttempt===attempt)createAttempt=null;editorNotice(errorText(e),{reconnect:true})}
    else{if(r.task)uncertainTasks.set(taskUncertaintyKey(r.task.id),'body');editorNotice('저장 결과를 확인하지 못했어요. 입력은 유지했어요. '+errorText(e),{recover:!r.task})}
  }finally{
    for(const [key,pending] of pendingEditors)if(pending===r)pendingEditors.delete(key);r.finish();
    if(r.failed&&docked&&autoQuick?.id===r.task?.id)autoQuick=null;
    if(editorRequest===r){editorRequest=null;editorSaving=false;newFiles?.render();attach?.render();if(r.seq===editorSeq&&r.epoch===editorSession()&&r.owner===currentOwner()){b.disabled=false;toggle.disabled=!editorReady;if(docked&&isDocked()&&editing?.id===r.task?.id){if(r.failed)fieldNotice(field,document.querySelector('#gtEditStatus').textContent);else if(autoAgain){autoAgain=false;setTimeout(runAuto,0)}}}}
  }
}
async function deleteEditor(){if(editorSaving||!editing)return;{const was=editing,askSeq=editorSeq;if(!(await askConfirm(document.querySelector('#gtDeleteBtn'),{text:'이 Google 할 일을 삭제할까요?',ok:'삭제',danger:true}))||editorSaving||editing!==was||editorSeq!==askSeq||document.querySelector('#gtTaskModal').classList.contains('hidden'))return}const task=editing,seq=editorSeq,epoch=editorSession(),owner=currentOwner(),toggle=document.querySelector('#gtToggleBtn');const active=()=>seq===editorSeq&&epoch===editorSession()&&owner===currentOwner()&&editing?.id===task.id&&!document.querySelector('#gtTaskModal').classList.contains('hidden');editorSaving=true;toggle.disabled=true;try{await rt.api(endpoint('delete'),{method:'POST',expectedSessionEpoch:epoch,body:{action:'delete',task_list_id:task.taskListId,task_id:task.id}});if(!active())return;closeEditor();tasksChanged()}catch(e){if(active())document.querySelector('#gtEditStatus').textContent=String(e?.message||e)}finally{if(seq===editorSeq&&epoch===editorSession()&&owner===currentOwner()){editorSaving=false;toggle.disabled=!editorReady}}}
// After a change from the editor: the task view reloads only while it is shown (it reloads on every visit anyway), and open link views refetch.
function tasksChanged(){changeSeq++;linkedCache.clear();refreshLinked();if(tasksViewShown())load(true);else fetchedOwner='';selfTold=true;try{window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed'))}finally{selfTold=false}}
let selfTold=false;
// Completing or reopening shows at once and saves to Google in the background, without reloading the whole list.
// Per task: base is the state Google last confirmed, want is the state last tapped. One save at a time per task; repeated taps
// save only the last wish. A failed save goes back to base. A list load that started before a save finished keeps the saved state.
const withStatus=(t,completed)=>completed?{...t,status:'completed',completed:t.status==='completed'&&t.completed?t.completed:new Date().toISOString()}:{...t,status:'needsAction',completed:null};
// PR 1-보완: a changed row first changes in place (circle fills, check draws, title struck; or the reverse), then fades and moves
// to its new group. While it settles it keeps the place it had before the tap. The save is not delayed by this. A tap during the
// effect stops it. Reduced motion keeps the delay without animation. --gt-t (a negative delay) keeps an effect running when the list re-renders.
const SETTLE_MS=3000,UNDO_SETTLE_MS=600,ARRIVE_MS=200,IN_PLACE_MS=400,isDone=t=>t?.status==='completed';
function stopEffects(){for(const s of settling.values())clearTimeout(s.timer);settling.clear();arriving.clear()}
function showChange(id,before,after,stop=false){const s=settling.get(id);if(s){clearTimeout(s.timer);settling.delete(id)}arriving.delete(id);const from=s?s.before:before,dir=isDone(after)?'on':'off';
if(isDone(from)===isDone(after)){if(!stop&&s)settling.set(id,{before:from,dir,start:Date.now(),stay:true,timer:setTimeout(()=>settling.delete(currentTaskId(id)),IN_PLACE_MS)});return}
const entry={before:from,dir,start:Date.now()};entry.timer=setTimeout(()=>{id=currentTaskId(id);if(settling.get(id)!==entry)return;settling.delete(id);notifyState();if(!section()?.querySelector(`#gtTaskBody [data-google-task="${CSS.escape(id)}"]`))return;arriving.set(id,Date.now());renderTasks(lastTasks)},dir==='on'?SETTLE_MS:UNDO_SETTLE_MS);settling.set(id,entry)}
function effectOf(id,now){const s=settling.get(id);if(s)return {cls:s.stay?` gt-anim-${s.dir}`:` gt-settle gt-anim-${s.dir}`,t:now-s.start};const a=arriving.get(id);if(a===undefined)return null;if(now-a>=ARRIVE_MS){arriving.delete(id);return null}return {cls:' gt-arrive',t:now-a}}
function putTask(task,owner){patchNewTask(task);lastTasks=lastTasks.map(t=>t.id===task.id?task:t);const deleting=pendingDeletes.get(task.id);if(deleting)deleting.task=task;if(cacheOwnerId===owner)cacheWrite(owner,lastTasks);renderTasks(lastTasks);notifyState()}
function mergeToggles(tasks,since){for(const [id,s] of savedToggles)if(s.seq<=since)savedToggles.delete(id);return tasks.map(t=>{const p=pendingToggles.get(t.id);if(p)return withStatus(t,p.want);const s=savedToggles.get(t.id);return s?{...s.task,unlinked:t.unlinked}:t})}
// An editor opened during a list toggle follows the confirmed status (including rollback), without touching its draft.
function syncEditorTask(task){if(editing?.id!==task.id)return;editing={...editing,status:task.status,completed:task.completed};document.querySelector('#gtToggleBtn').textContent=task.status==='completed'?'완료 취소':'완료'}
// 주간 점검 12/13 2·13번(요청 4386 B, 사용자 결정 12/14 (나) '[완료] 이름은 그대로, 끝냄 알림·[되돌리기]만 더함'): 할 일 화면의 동그라미·밀기 [완료]·수정 칸 [완료]도
// 달력·홈 할 일 줄(task-inline.js setDone)과 같은 '…을 끝냈어요. [되돌리기]'. 되돌리기는 같은 toggleTask 한 번. 그 사이 다시 눌러 끝냄이 풀렸으면 알리지 않는다.
function announceDone(task,result){
  if(result?.ok!==true||!task?.id)return;
  const owner=currentOwner(),name=shortName(task.title),now=()=>lastTasks.find(t=>t.id===task.id);
  if(now()?.status!=='completed')return;
  offerUndoNotice({text:`'${name}'${objectParticle(name)} 끝냈어요.`,onUndo:async()=>{
    const t=now();if(owner!==currentOwner()||!t||t.status!=='completed')return {status:'stale'};
    const r=await toggleTask(t);return r?.ok?{status:'restored',message:'다시 할 일로 돌려놨어요.'}:{status:'failed',message:'되돌리지 못했어요.'};
  }});
}
async function completeTask(task){if(!task)return;const finishing=task.status!=='completed',r=await toggleTask(task);if(finishing)announceDone(task,r);return r}
function toggleTask(task){const owner=currentOwner();if(!task||!owner)return;if(isNewId(task.id)){const id=currentTaskId(task.id);task={...(lastTasks.find(t=>t.id===id)||task),id,status:task.status}}const p=pendingToggles.get(task.id)||{base:task,want:task.status==='completed',busy:false};p.want=task.status!=='completed';if(p.want)noteChecked(task.id);else noteUnchecked(task.id);pendingToggles.set(task.id,p);setSync('');const next=withStatus(task,p.want);showChange(task.id,task,next,true);putTask(next,owner);syncLinkedTask(next);if(!p.busy)p.saving=saveToggle(task.id,p,sessionEpoch,owner);return p.saving}
async function saveToggle(id,p,epoch,owner){p.busy=true;let failed=null;
  if(isNewId(id)){const made=await savedTask({...p.base,id});if(!stillCurrent(epoch,owner))return;if(!made){pendingToggles.delete(id);const shown=lastTasks.find(t=>t.id===id);if(shown){showChange(id,shown,p.base);putTask(p.base,owner)}toast(NOT_SAVED);return {ok:false,message:NOT_SAVED}}id=made.id;p.base={...p.base,id,taskListId:made.taskListId,taskListTitle:made.taskListTitle}}
  while((p.base.status==='completed')!==p.want){const want=p.want;try{const d=await rt.api(endpoint('toggle'),{method:'POST',body:{action:'toggle',task_list_id:p.base.taskListId,task_id:id,task_list_title:p.base.taskListTitle,completed:want}});if(!stillCurrent(epoch,owner))return;p.base=d?.task?.id===id?{...d.task,unlinked:p.base.unlinked}:withStatus(p.base,want)}catch(e){if(!stillCurrent(epoch,owner))return;failed=e;break}}pendingToggles.delete(id);savedToggles.set(id,{task:p.base,seq:++toggleSeq});const shown=lastTasks.find(t=>t.id===id);if(shown&&isDone(shown)!==isDone(p.base))showChange(id,shown,p.base);putTask(p.base,owner);syncLinkedTask(p.base);syncEditorTask(p.base);fetchedOwner='';if(!failed){window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed',{detail:{source:'toggle',task:p.base}}));return {ok:true}};const msg=String(failed?.message||failed),notice=(p.want?'완료를 저장하지 못해 되돌렸습니다':'완료 취소를 저장하지 못해 되돌렸습니다');if(/TASKS_SCOPE_REQUIRED|권한/.test(msg))renderConnect('reconnect');else setSync(notice,true);for(const box of linkedBoxes.keys())if(box.isConnected&&box.querySelector(`[data-gt-linked-toggle="${CSS.escape(id)}"]`))linkedMessage(box,notice+' '+errorText(failed));return {ok:false,message:notice+' '+errorText(failed)}}
// Overdue pending tasks (묶음C-4) come first in their own group, oldest due first; then today and tomorrow..+7 days; then every task completed
// in the last 3 days whatever its due date (2026-09-27 decision: completing an overdue or undated task keeps it visible).
// TASK-제목날짜만(2026-11-09 사용자 결정): 할 일 줄은 '○ 제목… 날짜 ⋯' 한 줄. 연결 조직·사업 이름은 줄에 쓰지 않는다(연결은 상세·담당조직·사업 화면에서 본다).
const taskMeta=t=>dueDateKey(t.due)?`<span class="gt-meta"><span class="gt-due">${esc(due(t.due))}</span></span>`:'';
// 저장하지 못한 새 할 일: 쓴 글은 줄에 그대로 있고 그 줄에서 다시 보낸다(ui-words '저장 안 됨 [다시 시도]').
const newFail=t=>newTaskState(t.id)==='failed'?`<span class="kptu-unsaved gt-new-fail" role="status">저장 안 됨 <button type="button" class="row-act" data-gt-new-retry="${esc(t.id)}">다시 시도</button></span>`:'';
const taskRow=(t,overdue=false,fx=null)=>`<div class="gt-row ${t.status==='completed'?'completed':'pending'}${overdue?' overdue':''}${fx?fx.cls:''}" data-google-task="${esc(t.id)}"${fx?` style="--gt-t:-${Math.max(0,Math.round(fx.t))}ms"`:''}><button class="gt-check" type="button" data-gt-toggle="${esc(t.id)}" aria-label="${t.status==='completed'?'완료 취소':'완료'}"></button><button class="gt-main" type="button" data-gt-edit="${esc(t.id)}" title="${esc(t.title||'제목 없음')}"><b>${esc(t.title||'제목 없음')}</b>${taskMeta(t)}</button><button class="icon-btn gt-menu-trigger" type="button" data-gt-menu="${esc(t.id)}" aria-label="할 일 관리: ${esc(t.title||'제목 없음')}" aria-expanded="false" aria-controls="gtTaskMenu"><span class="more-dots" aria-hidden="true">⋯</span></button>${newFail(t)}${sourceLink(t.id)}${fileLinks(t)}</div>`;
// UI-PC할일: PC(≥761) card in a due-date column. Same controls and data attributes as taskRow (completion circle, open, ⋯),
// so toggling, the tap effect, the menu and the source link work unchanged; the meta is the due date only.
const taskCard=(t,overdue=false,fx=null)=>{const date=dueDateKey(t.due)?`<span class="gt-due">${esc(due(t.due))}</span>`:'';return `<li class="gt-row gt-card ${t.status==='completed'?'completed':'pending'}${overdue?' overdue':''}${fx?fx.cls:''}" data-google-task="${esc(t.id)}"${fx?` style="--gt-t:-${Math.max(0,Math.round(fx.t))}ms"`:''}><button class="gt-check" type="button" data-gt-toggle="${esc(t.id)}" aria-label="${t.status==='completed'?'완료 취소':'완료'}"></button><button class="gt-main" type="button" data-gt-edit="${esc(t.id)}" title="${esc(t.title||'제목 없음')}"><b>${esc(t.title||'제목 없음')}</b>${date?`<span class="gt-meta">${date}</span>`:''}</button><button class="icon-btn gt-menu-trigger" type="button" data-gt-menu="${esc(t.id)}" aria-label="할 일 관리: ${esc(t.title||'제목 없음')}" aria-expanded="false" aria-controls="gtTaskMenu"><span class="more-dots" aria-hidden="true">⋯</span></button>${newFail(t)}${sourceLink(t.id)}${fileLinks(t)}</li>`};
// The two columns. "지남·오늘" joins overdue and today; "일주일 안" holds 내일 (its own small heading on top) and 모레~7일 (the home "오늘 할 일" card uses the same due ≤ today rule). "일주일 안" ends with two
// fold rows: "나중 N ▸" (later tasks, with the undated ones under their own small heading) and "완료 N ▸" (recent completed). Nothing is dropped.
function columnsHtml({overdue,today,tomorrow=[],week,later,undated,completed},row,{completedOpen=false,laterOpen=false}={}){
  const cards=(rows,isOverdue=false)=>rows.map(x=>row(x,isOverdue)).join('');
  const col=(id,title,count,inner,extra='')=>`<section class="gt-col" data-gt-col="${id}" aria-labelledby="gt-col-${id}-head"><h3 class="gt-col-head" id="gt-col-${id}-head"><span class="gt-col-name">${title}</span><span class="gt-col-count" aria-label="${count}건">${count}</span></h3><div class="gt-col-body">${inner||emptyHtml()}${extra}</div></section>`;
  // Each bucket keeps its list hook (data-gt-overdue/today/week/later/undated), as in the phone list.
  const list=(id,html)=>html?`<ul class="gt-cards"${id?` data-gt-${id}`:''}>${html}</ul>`:'';
  const now=list('overdue',cards(overdue,true))+list('today',cards(today));
  const undatedCards=undated.length?`<h4 class="gt-col-sub">기한 없음 ${undated.length}</h4>${list('undated',cards(undated))}`:'';
  const laterFold=later.length+undated.length?`<details id="gtLater" class="gt-col-fold gt-later"${laterOpen?' open':''}><summary class="gt-group-head">나중 ${later.length+undated.length}${chevHtml(false, 'gt-disclosure')}</summary>${list('later',cards(later))+undatedCards}</details>`:'';
  const doneFold=completed.length?`<details id="gtCompleted" class="gt-completed gt-col-fold gt-col-done"${completedOpen?' open':''}><summary class="gt-group-head">완료 ${completed.length}${chevHtml(false, 'gt-disclosure')}</summary>${list('',cards(completed))}</details>`:'';
  // TASK-내일칸: 내일 기한이 있으면 "일주일 안" 열 맨 위에 '내일 N' 소제목과 그 카드, 그 아래 '모레 이후 N'(모레~7일). 열 건수는 둘을 더한 수.
  const soon=tomorrow.length?`<h4 class="gt-col-sub gt-col-sub-top">내일 ${tomorrow.length}</h4>${list('tomorrow',cards(tomorrow))}${week.length?`<h4 class="gt-col-sub">모레 이후 ${week.length}</h4>`:''}`:'';
  return `<div class="gt-cols">${col('now','지남·오늘',overdue.length+today.length,now)+col('week','일주일 안',tomorrow.length+week.length,soon+list('week',cards(week)),laterFold+doneFold)}</div>`;
}
// BASKET-할일출처: task id -> source note id, read once per list load for the signed-in owner.
let sourceNotes={owner:'',map:new Map()};
const sourceNoteOf=id=>sourceNotes.owner&&sourceNotes.owner===currentOwner()?sourceNotes.map.get(id)||'':'';
const sourceLink=id=>{const note=sourceNoteOf(id);return note?`<a class="gt-source" href="${esc(basketNoteHref(note))}" data-gt-source-note="${esc(note)}">출처 글</a>`:''};
// In-app hand-off to the basket; a modified click or a new tab follows the ?note= address.
function openSourceNote(event){
  const id=event.currentTarget.dataset.gtSourceNote;
  if(!id||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  if(!document.querySelector('#gtTaskModal')?.classList.contains('hidden'))closeEditor();
  void import('./source-open.js').then(m=>m.openNote(id,{rt})).catch(()=>{}); // NAV-원문열기나머지: 뒤로가기 한 번 = 할 일 그 자리
}
function paintSourceNote(task){
  const box=document.querySelector('#gtSourceNote');if(!box)return;
  const note=task?.id?sourceNoteOf(task.id):'';
  box.classList.toggle('hidden',!note);box.innerHTML=note?`이 할 일은 잊지 말기 글에서 만들었습니다. <a href="${esc(basketNoteHref(note))}" data-gt-source-note="${esc(note)}">출처 글</a>`:'';
  box.querySelector('[data-gt-source-note]')?.addEventListener('click',openSourceNote);
}
// TASK-파일붙이기: task id -> attached files, read once per list load. A failure (older Edge, no table) hides the menu item and names.
let taskFiles={owner:'',supported:false,map:new Map()};
const filesSupported=()=>taskFiles.supported&&taskFiles.owner===currentOwner();
const filesUnknown=()=>taskFiles.owner!==currentOwner(); // 이 사용자의 첨부 목록 답이 아직 없다
// 홈 등 다른 화면 위에 띄운 수정 창(할 일 화면이 목록 첨부를 읽은 적 없음)은 그 할 일의 첨부만 읽는다. 전체 답(taskFiles)이 있으면 그것이 먼저.
let oneFiles={files:[]};
const oneOf=id=>filesUnknown()&&id&&oneFiles.id===id&&oneFiles.owner===currentOwner()?oneFiles:null;
function keepFilesOf(owner,id,files){
  if(taskFiles.owner===owner){const map=new Map(taskFiles.map);if(files.length)map.set(id,files);else map.delete(id);taskFiles={...taskFiles,map}}
  else oneFiles={owner,id,files};
}
async function readEditorFiles(task){
  if(!task?.id||isNewId(task.id)||tasksViewShown())return;
  const id=task.id,owner=currentOwner(),epoch=sessionEpoch,seq=editorSeq;
  if(filesUnknown()&&!oneOf(id))attach?.wait();
  const map=await readTaskFiles([id],{rt,fresh:true}).catch(()=>null);
  if(!stillCurrent(epoch,owner))return;
  if(map)keepFilesOf(owner,id,map.get(id)||[]);
  if(seq===editorSeq&&editing?.id===id&&!editorSaving&&!attach?.dirty())paintAttach(editing);
}
const filesOf=id=>taskFiles.owner&&taskFiles.owner===currentOwner()?taskFiles.map.get(id)||[]:[];
const fileLinks=t=>{const table=filesOf(t.id);return fileLinksHtml(taskAttachments(t.notes,table),{taskId:t.id,tableIds:filesSupported()?new Set(table.map(f=>f.drive_file_id)):null})};
// ATT-이름고치기: 첨부 이름을 고치면(서버가 Drive 원본·할 일 첨부 표를 함께 바꿈) 들고 있는 파일 목록을 고쳐 다시 그린다. 잡아 둔 수정 창 변경은 그대로.
window.addEventListener('kptu:file-renamed',e=>{const d=e.detail;if(!d?.drive_file_id)return;if(oneFiles.files.some(f=>f.drive_file_id===d.drive_file_id)){oneFiles={...oneFiles,files:oneFiles.files.map(f=>f.drive_file_id===d.drive_file_id?{...f,file_name:d.name}:f)};attach?.renamed?.(d)}if(!taskFiles.owner)return;let hit=false;const map=new Map();for(const [id,files] of taskFiles.map)map.set(id,files.map(f=>f.drive_file_id===d.drive_file_id&&f.file_name!==d.name?(hit=true,{...f,file_name:d.name}):f));if(!hit)return;taskFiles={...taskFiles,map};if(tasksViewShown())renderTasks(lastTasks);attach?.renamed?.(d)});
// BIZ-저장먼저닫기 3차(S59-18): 뒤 줄이 할 일에 파일을 붙였다(task-files.js sendTaskFilesBehind) — ⋯ [파일 붙이기] 창의 onChange처럼 파일 이름·메모 줄을 맞춘다.
// 열린 수정 창에 잡아 둔 첨부 변경이 있으면 그 칸은 다시 그리지 않는다(변경을 잃지 않게).
window.addEventListener('kptu:task-files-sent',e=>{const d=e.detail;if(!d?.id||!d.owner||d.owner!==currentOwner()||taskFiles.owner!==d.owner&&!oneOf(d.id))return;
  if(Array.isArray(d.files))keepFilesOf(d.owner,d.id,d.files);
  const shown=lastTasks.find(t=>t.id===d.id);
  if(shown&&d.task?.id===d.id)putTask({...shown,notes:d.task.notes??shown.notes,updated:d.task.updated??shown.updated},d.owner);else if(tasksViewShown())renderTasks(lastTasks);
  if(editing?.id===d.id&&!editorSaving&&!attach?.dirty()){editing={...editing,notes:d.task?.id===d.id?d.task.notes??editing.notes:editing.notes};paintAttach(editing)}
  // 목록을 읽는 중이었다면 그 읽기는 붙이기 전 것일 수 있다 — 붙인 뒤 한 번 더 읽는다(늦게 온 옛 읽기는 버린다).
  if(tasksViewShown()&&lastTasks.length){const epoch=sessionEpoch;void loadTaskFiles(d.owner,epoch,lastTasks).then(changed=>{if(changed){renderTasks(lastTasks);if(editing?.id&&!editorSaving&&!attach?.dirty())paintAttach(editing)}},()=>{})}});
// TASK-첨부열기: the edit window's 첨부 row (same merged list as the card). Hidden when the task has none.
// TASK-첨부교체: every paint starts from the saved files, so closing the window or opening another task forgets held changes.
function paintAttach(task){if(!attach)return;const one=oneOf(task?.id),table=one?one.files:task?filesOf(task.id):[],ids=new Set(table.map(f=>f.drive_file_id));attach.set(task?taskAttachments(task.notes,table).map(f=>({...f,inTable:ids.has(f.drive_file_id)})):[],{editable:!!task?.id&&(filesSupported()||!!one),shown:!!task,taskId:task?.id||''})}
// 마지막에 보낸 읽기만 쓴다(뒤 줄이 파일을 붙인 뒤 다시 읽으면, 그 전에 나간 읽기가 늦게 와도 새 파일을 지우지 않게 — S59-18).
// 읽기마다 새 요청이다(fresh): 같은 주소의 읽기가 붙이기 전에 나가 아직 오는 중이면 기본 동작은 그 답을 나눠 받아, '마지막 읽기'도 옛 답(파일 없음)이
// 되어 방금 그린 파일 이름을 지웠다(STAB-할일첨부시험).
let filesSeq=0;
async function loadTaskFiles(owner,epoch,tasks){
  const mine=++filesSeq;
  let map=null;try{map=await readTaskFiles(tasks.map(t=>t.id).filter(id=>!isNewId(id)),{rt,fresh:true})}catch{map=null}
  if(!stillCurrent(epoch,owner)||mine!==filesSeq)return false;
  const before=taskFiles.supported+':'+JSON.stringify([...taskFiles.map]);
  taskFiles=map?{owner,supported:true,map}:{owner,supported:false,map:new Map()};
  taskMenu?.refresh();
  return before!==taskFiles.supported+':'+JSON.stringify([...taskFiles.map]);
}
function openFiles(task){
  const owner=currentOwner(),epoch=sessionEpoch;if(!owner||!filesSupported())return;
  openTaskFilesDialog({task,files:filesOf(task.id),rt,isCurrent:()=>stillCurrent(epoch,owner),onChange:(files,fresh)=>{
    if(!stillCurrent(epoch,owner))return;
    const map=new Map(taskFiles.map);if(files.length)map.set(task.id,files);else map.delete(task.id);taskFiles={...taskFiles,map};
    // The answer carries the task with its rebuilt notes (one link line per file). Keep this list's decorations.
    const shown=lastTasks.find(t=>t.id===task.id);
    if(shown&&fresh?.id===task.id)putTask({...shown,notes:fresh.notes??shown.notes,updated:fresh.updated??shown.updated},owner);else renderTasks(lastTasks);
    if(editing?.id===task.id){editing={...editing,notes:fresh?.notes??editing.notes};paintAttach(editing)}
  }});
}
// 다른 화면(홈·달력·조직)의 할 일 줄 ⋯ [파일 붙이기]: 이 사람의 첨부 표가 답하는지(true·false, 묻는 중 'wait' — 답이 오면 ready로 알린다)와 창 열기.
function canAttach(id,ready){if(isNewId(id))return false;if(taskFilesKnown({rt}))return true;const owner=currentOwner();if(attachNo===owner)return false;
  if(attachAsk!==owner){attachAsk=owner;void taskFilesAvailable({rt}).then(yes=>{attachAsk='';if(!yes)attachNo=owner;setTimeout(()=>{attachNo=''},30000);ready?.()})}return 'wait'}
let attachAsk='',attachNo='';
async function attachFiles(task){
  const owner=currentOwner(),epoch=sessionEpoch;if(!owner||!task)return;
  let files;try{files=(await readTaskFiles([task.id],{rt,fresh:true})).get(task.id)||[]}catch{toast('파일 창을 열지 못했어요. 다시 눌러 주세요.');return}
  if(!stillCurrent(epoch,owner))return;
  openTaskFilesDialog({task,files,rt,isCurrent:()=>stillCurrent(epoch,owner),onChange:(files,fresh)=>{
    if(!stillCurrent(epoch,owner))return;
    if(taskFiles.owner===owner){const map=new Map(taskFiles.map);if(files.length)map.set(task.id,files);else map.delete(task.id);taskFiles={...taskFiles,map}}
    if(fresh?.id===task.id)taskSaved({...task,...fresh});
  }});
}
async function loadSourceNotes(owner,epoch){
  const map=await readTaskSourceNotes({rt});
  if(!stillCurrent(epoch,owner))return false;
  sourceNotes={owner,map};return true;
}
// A task opened from its source note's list: open its editor once this load has the task.
// NAV-새로고침제자리(S48-30): 열린 할 일 상세는 주소 ?task=로 적고(라우터 setPlace, 할 일 화면일 때만), 새로고침 뒤 처음 읽기에서 한 번 다시 연다.
// 되살릴 값은 이 모듈을 처음 읽을 때의 주소에서 한 번만 잡는다(이번 방문 중 사용자가 연 할 일이 적은 값을 다시 열지 않게).
const TASK_AT_LOAD=(()=>{try{const q=new URLSearchParams(location.search);const id=q.get('view')==='tasks'?q.get('task'):null;return id&&/^[A-Za-z0-9_.:-]{1,80}$/.test(id)?id:null}catch{return null}})();
let taskPlaceRead=false;
function taskPlace(task){if(task)taskPlaceRead=true;if(window.KPTURouter?.current!=='tasks'||!tasksViewShown())return;window.KPTURouter.setPlace?.('tasks',{task:task?.id||null})}
function openRequestedTask(){
  const asked=takeTaskOpenRequest(rt),placed=taskPlaceRead||!tasksViewShown()?null:TASK_AT_LOAD;if(tasksViewShown())taskPlaceRead=true;const id=asked||placed;if(!id||!tasksViewShown())return;
  const task=lastTasks.find(t=>t.id===id);
  if(task){openEditor(task,{docked:true});return}
  // 목록을 새로 다 읽은 뒤에만 온다(연결 끊김·읽기 실패면 여기까지 오지 않는다). 말은 다른 기록의 직접 주소(phone-link-open.js LINK_TEXT)와 같은 틀.
  if(!asked)taskPlace(null);
  notify('할 일을 찾을 수 없어요. 이미 삭제했거나 완료한 지 오래됐을 수 있어요.',{record:false});
}
// "나중 N ▸" open state survives the fold vanishing for a moment (delete, then undo): remembered here, reset when the screen is entered again
// from a menu or tab. PERF-첫로딩 '연 화면 유지'(first-load.md 12절): coming back with the back button keeps the folds and the filter as they were.
let laterWasOpen=false;
// Settling rows keep their previous bucket for the existing three-second effect.
// TEST-우클릭시험안정화: one load renders the list up to four times (overview, then source notes, files and link names). A render
// whose markup is unchanged keeps the rows already on screen instead of replacing them with identical copies, so a tap, long press
// or right-click that lands between two renders still hits the same row. The open state of a fold is read from the screen and
// written back into the markup, so it is left out of the comparison. Any other writer of the body (loading, error, connect) ends
// the match because it replaces the first child.
let painted={html:'',cls:'',first:null};
const foldKey=html=>html.replace(/(<details\b[^>]*?) open>/g,'$1>');
function paintBody(body,cls,html){const key=foldKey(html);if(painted.first&&body.firstChild===painted.first&&body.className===cls&&painted.html===key){const open=new Set([...html.matchAll(/<details id="([^"]+)"[^>]*? open>/g)].map(m=>m[1]));body.querySelectorAll('details[id]').forEach(d=>{if(d.open!==open.has(d.id))d.open=open.has(d.id)});return}body.className=cls;body.innerHTML=html;painted={html:key,cls,first:body.firstChild}}
// 넣은 줄이 찾기·접힌 묶음 때문에 숨지 않게: 찾기 글자를 바꿀 때까지 방금 넣은 것은 걸러 내지 않는다.
const justAdded=new Set();
// 목록을 아직 못 읽었을 때 방금 넣은 줄 아래에 보일 것(기다림·읽기 실패). null = 구글 연결 안내가 떠 있다(줄을 그리지 않는다).
let unreadTail=waitHtml({rows:5});
const listUnread=()=>shownOwner!==currentOwner();
function newTaskChanged(e){
  const owner=currentOwner();if(!e.owner||e.owner!==owner)return;
  const id=e.task.id,moved=e.type==='saved'&&e.key!==id,picked=moved&&taskSwipe?.picking()?taskSwipe.picked().map(currentTaskId):null;
  if(moved){ // 임시 번호로 하던 일(끝냄·삭제 대기·움직임)을 진짜 번호로 잇는다
    const real={id,taskListId:e.task.taskListId,taskListTitle:e.task.taskListTitle};
    for(const map of [settling,arriving])if(map.has(e.key)){map.set(id,map.get(e.key));map.delete(e.key)}
    const p=pendingToggles.get(e.key);if(p){pendingToggles.delete(e.key);p.base={...p.base,...real};pendingToggles.set(id,p)}
    const d=pendingDeletes.get(e.key);if(d){pendingDeletes.delete(e.key);d.task={...d.task,...real};pendingDeletes.set(id,d);renderUndo()}
    if(justAdded.delete(e.key))justAdded.add(id);
  }
  if(e.type==='add')justAdded.add(e.key);
  lastTasks=applyNew(lastTasks,e,{failed:true});if(cacheOwnerId===owner)cacheWrite(owner,lastTasks);
  if(unreadTail===null&&listUnread())return;
  // 넣은 줄이 접힌 '나중'(기한 없음·일주일 뒤)에 들어가면 그 묶음을 연다.
  if(e.type==='add'&&['later','undated'].includes(dueGroup(dueDateKey(e.task.due),dayKey(Date.now())))){laterWasOpen=true;const fold=document.querySelector('#gtLater');if(fold)fold.open=true}
  renderTasks(lastTasks);if(picked)taskSwipe.setPicked(picked);notifyState();
  if(e.type==='add'&&tasksViewShown())document.querySelector(`#gtTaskBody [data-google-task="${CSS.escape(id)}"]`)?.scrollIntoView({block:'nearest'});
}
onNewTask(newTaskChanged);
function renderTasks(tasks){
  const body=section()?.querySelector('#gtTaskBody');if(!body)return;
  if(taskMenu?.active){taskRenderPending=true;return;}
  const focused=key=>currentTaskId(body.contains(document.activeElement)?document.activeElement.dataset?.[key]:''),focusId=focused('gtToggle'),focusEdit=focused('gtEdit'),focusMenu=focused('gtMenu'),completedOpen=body.querySelector('#gtCompleted')?.open===true,laterFold=body.querySelector('#gtLater'),laterOpen=laterFold?laterFold.open===true:laterWasOpen;
  taskFind=findQuery?findFor('tasks',findText):null;
  const now=Date.now(),items=tasks.filter(t=>!pendingDeletes.has(t.id)&&!deletedTombstones.has(t.id)&&(findHit(t)||justAdded.has(t.id))).map(t=>({t,p:settling.get(t?.id)?.before||t})),row=(x,overdue=false)=>taskRow(x.t,overdue,effectOf(x.t.id,now)),pending=items.filter(x=>!isDone(x.p)),todayKey=dayKey(now),inGroup=g=>pending.filter(x=>dueGroup(dueDateKey(x.p.due),todayKey)===g).sort((a,b)=>findScore(b.t)-findScore(a.t)||byDue(a.p,b.p)),overdue=inGroup('overdue'),today=inGroup('today'),tomorrow=inGroup('tomorrow'),week=inGroup('week'),known=rows=>allPendingConfirmed?rows:rows.filter(x=>justAdded.has(x.t.id)),later=known(inGroup('later')),undated=known(inGroup('undated')),tail=listUnread()?unreadTail||'':'',completed=items.filter(x=>isDone(x.p)&&completedRecently(x.p,now)).sort((a,b)=>(Date.parse(b.p.completed||'')||0)-(Date.parse(a.p.completed||'')||0));
  const count=items.filter(x=>!isDone(x.t)).length;document.querySelector('[data-gt-count]').textContent=`할 일 ${count}개`;document.querySelector('#gtTaskSection .gt-head-left').classList.toggle('hidden',pending.length===0);
  const pc=pcColumns()&&!unlinkedOnly;section()?.classList.toggle('gt-pc',pc);paintPaneNow();
  if(pc){const openId=isDocked()&&!document.querySelector('#gtTaskModal').classList.contains('hidden')?editing?.id:'',has=rows=>!!openId&&rows.some(x=>x.t.id===openId);paintBody(body,'gt-list gt-board',columnsHtml({overdue,today,tomorrow,week,later,undated,completed},(x,overdue=false)=>taskCard(x.t,overdue,effectOf(x.t.id,now)),{completedOpen:completedOpen||has(completed),laterOpen:laterOpen||has(later)||has(undated)})+tail);laterWasOpen=!!body.querySelector('#gtLater')?.open||(!body.querySelector('#gtLater')&&laterOpen)}else{
  const group=(id,title,rows)=>rows.length?`<div class="gt-group${id==='overdue'?' gt-overdue':''}" data-gt-${id} role="group" aria-labelledby="gt-${id}-head"><h4 id="gt-${id}-head" class="gt-group-head">${title} ${rows.length}</h4>${rows.map(x=>row(x,id==='overdue')).join('')}</div>`:'';
  if(!unlinkedOnly)paintBody(body,'gt-list',(pending.length?'':findQuery?emptyHtml('맞는 할 일 없음'):emptyHtml())+group('overdue','기한 지남',overdue)+group('today','오늘',today)+group('tomorrow','내일',tomorrow)+group('week','일주일 안',week)+group('later','나중',later)+group('undated','기한 없음',undated)+(completed.length?`<details id="gtCompleted" class="gt-group gt-completed"${completedOpen?' open':''}><summary class="gt-group-head">완료 ${completed.length}${chevHtml(false, 'gt-disclosure')}</summary>${completed.map(x=>row(x)).join('')}</details>`:'')+tail);}
  if(unlinkedOnly){section()?.classList.remove('gt-pc');paintPaneNow();const unlinked=pending.filter(x=>x.t.unlinked);paintBody(body,'gt-list',`<div class="gt-group-head" tabindex="-1" data-gt-unlinked-heading>연결 안 된 할 일 ${unlinked.filter(x=>!isDone(x.t)).length} <button type="button" data-gt-show-all>전체 보기 ›</button></div>${unlinked.map(x=>row(x,isOverdue(x.p,now))).join('')}`);body.querySelector('[data-gt-show-all]').onclick=()=>{unlinkedOnly=false;renderTasks(lastTasks)}}
  body.querySelectorAll('[data-gt-new-retry]').forEach(b=>b.onclick=()=>{retryNewTask(b.dataset.gtNewRetry)});
  body.querySelectorAll('[data-gt-retry]').forEach(b=>b.onclick=()=>load(true));
  body.querySelectorAll('[data-gt-toggle]').forEach(b=>b.onclick=()=>void completeTask(lastTasks.find(t=>t.id===b.dataset.gtToggle)));
  // UI-목록밀기 → UI-줄밀기 Raindrop식(S68-26): 폰 할 일 줄 — 왼쪽으로 밀기 [완료]/[완료 취소](✓와 같은 길, 다시 밀면 되돌아감).
  // S68-31(사용자 11/23 02:24): 맨 끝에 [삭제] — ⋯ [삭제]와 같은 queueDelete(5초 '삭제 대기 [되돌리기]' 뒤에 지움). 삭제가 맨 끝이라 끝까지 밀어도 칸만 열린다.
  // 오른쪽으로 밀기 = 여러 개 선택(막대 '[전체 선택][삭제]' 두 칸, S70-64b — 완료는 줄 밀기·✓로).
  if(!body.dataset.rowSwipe){taskSwipe=bindRowSwipe(body,{row:'.gt-row[data-google-task]',actions:el=>{const t=lastTasks.find(x=>x.id===el.dataset.googleTask);return t?{start:PICK,end:[{key:'toggle',label:t.status==='completed'?'완료 취소':'완료',tone:'info'},EDIT,DELETE]}:null},
    run:(key,el)=>{const t=lastTasks.find(x=>x.id===el.dataset.googleTask);if(!t)return;if(key==='toggle')void completeTask(t);else if(key==='edit')openEditor(t,{docked:false,picked:false});else if(key==='delete')queueDelete(t.id)},
    // S70-64 UI-오른쪽밀기고르기: 고르기 막대 [삭제] = 고른 할 일을 한꺼번에 줄 [삭제]와 같은 길(queueDelete — 5초 '삭제 대기 [되돌리기]', 확인 없음).
    // 요청 4386 C(주간 점검 3·12·14번): PC는 Ctrl·Shift+누름·Ctrl+A·빈 곳 사각형·Delete·F2, 손가락은 꾹 누르기로도 같은 고르기(막대·[삭제] 길 하나).
    select:{attr:'data-google-task',label:'선택한 할 일',pc:true,hold:true,shown:el=>el.checkVisibility?.()??el.getClientRects().length>0,acts:()=>[{key:'delete',label:'삭제',danger:true}],run:async(key,ids)=>{if(key!=='delete')return;for(const id of ids)if(lastTasks.some(t=>t.id===id))queueDelete(id)}}});bindTaskPick(body)}
  else if(taskSwipe?.picking())taskSwipe.setPicked(taskSwipe.picked()); // 목록에서 빠진 줄은 고른 것에서도 뺀다
  body.querySelectorAll('[data-gt-edit]').forEach(b=>b.onclick=()=>{const task=lastTasks.find(t=>t.id===b.dataset.gtEdit);if(task)openEditor(task,{docked:pc,picked:pc})});
  body.querySelectorAll('[data-gt-menu]').forEach(b=>b.onclick=()=>taskMenu.open(b));
  body.querySelectorAll('[data-gt-source-note]').forEach(a=>a.onclick=openSourceNote);
  if(focusMenu){const target=body.querySelector(`[data-gt-menu="${CSS.escape(focusMenu)}"]`);(target?.getClientRects().length?target:focusFallback())?.focus({preventScroll:true});}
  if(focusId)body.querySelector(`[data-gt-toggle="${CSS.escape(focusId)}"]`)?.focus({preventScroll:true});
  if(focusEdit)body.querySelector(`[data-gt-edit="${CSS.escape(focusEdit)}"]`)?.focus({preventScroll:true});
  // A task open in the pane that is no longer listed (deleted elsewhere, or older than the 3-day completed window) closes the pane.
  if(isDocked()&&editing?.id&&!document.querySelector('#gtTaskModal').classList.contains('hidden')&&(!pc||!body.querySelector(`[data-gt-edit="${CSS.escape(editing.id)}"]`)))closeEditor();
  paintSelection();
}

// 요청 4386 C: 할 일 목록의 PC 고르기 길. 고르기 상태·막대·[삭제]는 줄 밀기 공용 부품(row-swipe.js select) 하나가 주인이고, 여기서는 키와 사각형만 잇는다.
// 오른쪽 수정 칸(붙은 창)은 .modal이라 공용 bindSelectKeys의 '창이 열려 있으면 안 받음'에 걸린다 — 같은 키 표(selectKeyAction)를 쓰되 붙은 창은 창으로 세지 않는다.
let taskSwipe=null;
function bindTaskPick(body){
  const rowId=el=>el?.closest?.('.gt-row[data-google-task]')?.dataset.googleTask||null,shown=el=>el.checkVisibility?.()??el.getClientRects().length>0;
  const boxOpen=()=>[...document.querySelectorAll('.modal:not(.hidden):not(.gt-docked),[aria-modal="true"],dialog[open],.kptu-ask')].some(shown);
  document.addEventListener('keydown',e=>{
    const t=e.target instanceof Element?e.target:null;if(e.defaultPrevented||!taskSwipe||!tasksViewShown()||!body.isConnected||taskMenu?.active)return;
    if(t&&t!==document.body&&!body.contains(t)&&!t.closest('.row-swipe-pickbar'))return; // 목록(또는 아무 데도 없는 초점)에서만
    const action=selectKeyAction({key:e.key,ctrlKey:e.ctrlKey,metaKey:e.metaKey,altKey:e.altKey,shiftKey:e.shiftKey,isComposing:e.isComposing,typing:!!t?.closest(TYPING),boxOpen:boxOpen()});
    if(action==='all'){if(taskSwipe.pickAll())e.preventDefault();return}
    const cursor=rowId(document.activeElement);
    if(action==='delete'){if(taskSwipe.picking())taskSwipe.setPicked(taskSwipe.picked());/* 고른 뒤 접은 묶음 안 줄은 지우지 않는다(막대 [삭제]와 같이 보이는 줄만) */const ids=taskSwipe.picking()?taskSwipe.picked():[cursor].filter(Boolean);if(!ids.length)return;e.preventDefault();taskSwipe.stopPicking();for(const id of ids)if(lastTasks.some(x=>x.id===id))queueDelete(id);return}
    if(action==='rename'){const id=renameTarget(taskSwipe.picked(),cursor),task=id&&lastTasks.find(x=>x.id===id);if(!task)return;e.preventDefault();taskSwipe.stopPicking();const pc=pcColumns()&&!unlinkedOnly;void Promise.resolve(openEditor(task,{docked:pc,picked:pc})).then(()=>{const f=document.querySelector('#gtEditTitle');f?.focus({preventScroll:true});f?.select?.()})}
  });
  const area=document.querySelector('#tasksView');
  // 사각형 부품(과 그 모양 파일)은 마우스가 있는 넓은 화면에서만 받는다 — 할 일 줄을 쓰는 다른 화면(사업·회의)의 첫 그리기에 싣지 않는다.
  if(anyMouse())void import('./marquee-select.js').then(({bindMarquee})=>bindMarquee(area,{enabled:()=>tasksViewShown()&&pcColumns()&&!unlinkedOnly&&anyMouse(),blank:t=>!t.closest('button,input,select,textarea,a,summary,label,[contenteditable],.gt-row,#gtDetailPane,#gtTaskModal,.row-swipe-pickbar,.split-resize,[data-split-resize]'),
    items:()=>[...body.querySelectorAll('.gt-row[data-google-task]')].filter(shown),keyOf:el=>el.dataset.googleTask,live:()=>body,anchor:()=>body,begin:add=>(add?taskSwipe.picked():[]),onChange:set=>taskSwipe.setPicked([...set])})).catch(()=>{});
}

const DELETE_DELAY_MS=5000;
function renderUndo(){const box=document.querySelector('#gtUndoDeletes');if(!box)return;box.innerHTML=[...pendingDeletes].filter(([,s])=>!s.committing).map(([id,s])=>`<div class="gt-undo-item"><span>${esc(s.task.title||'제목 없음')} 삭제 대기</span><button type="button" data-gt-undo="${esc(id)}">되돌리기</button></div>`).join('');box.querySelectorAll('[data-gt-undo]').forEach(b=>b.onclick=()=>undoDelete(b.dataset.gtUndo))}
function keepDeletingTasks(tasks){const next=[...tasks];for(const [id,s] of [...pendingDeletes].sort((a,b)=>a[1].index-b[1].index)){const at=next.findIndex(t=>t.id===id);if(at>=0)next[at]=s.task;else next.splice(Math.min(s.index,next.length),0,s.task)}return next}
function undoDelete(id){const s=pendingDeletes.get(id);if(!s||s.committing)return;clearTimeout(s.timer);pendingDeletes.delete(id);renderTasks(lastTasks);renderUndo();document.querySelector(`#gtTaskBody [data-gt-menu="${CSS.escape(id)}"]`)?.focus({preventScroll:true})}
function cancelPendingDeletes(){for(const [id,s] of pendingDeletes){if(s.committing)continue;clearTimeout(s.timer);pendingDeletes.delete(id)}renderUndo()}
function queueDelete(id){id=currentTaskId(id);const task=lastTasks.find(t=>t.id===id),owner=currentOwner();if(!task||!owner||pendingDeletes.has(id))return;const effect=settling.get(id);if(effect)clearTimeout(effect.timer);settling.delete(id);arriving.delete(id);const state={task,index:lastTasks.findIndex(t=>t.id===id),owner,epoch:sessionEpoch,committing:false,timer:null};pendingDeletes.set(id,state);state.timer=setTimeout(()=>void finishDelete(id,state),DELETE_DELAY_MS);renderTasks(lastTasks);renderUndo();document.querySelector(`#gtUndoDeletes [data-gt-undo="${CSS.escape(id)}"]`)?.focus({preventScroll:true})}
// TASK-삭제유지: the wait runs to the end on any screen or tab; only [되돌리기] (or another account) cancels it.
// Closing the page drops the wait (pagehide below): a delete sent from a closing page cannot be confirmed, so the task stays.
async function finishDelete(id,state){id=currentTaskId(id);if(pendingDeletes.get(id)!==state)return;state.committing=true;renderUndo();
  if(isNewId(id)){const made=await savedTask(state.task);if(!stillCurrent(state.epoch,state.owner))return;if(!made){pendingDeletes.delete(id);dropNewTask(id);renderUndo();return}id=made.id} // 저장 중이던 새 할 일: 저장이 끝난 뒤 지우고, 저장 안 된 것은 줄만 뺀다
  await pendingToggles.get(id)?.saving;if(pendingDeletes.get(id)!==state||!stillCurrent(state.epoch,state.owner)){pendingDeletes.delete(id);return}try{await rt.api(endpoint('delete'),{method:'POST',body:{action:'delete',task_list_id:state.task.taskListId,task_id:id}});if(!stillCurrent(state.epoch,state.owner))return;deletedTombstones.add(id);hideNewTask(id);lastTasks=lastTasks.filter(t=>t.id!==id);cacheWrite(state.owner,lastTasks);linkedCache.clear();refreshLinked()}catch{if(stillCurrent(state.epoch,state.owner)){if(tasksViewShown())setSync('삭제하지 못해 되돌렸습니다',true);else toast('할 일을 삭제하지 못해 되돌렸습니다.')}}finally{if(pendingDeletes.get(id)===state)pendingDeletes.delete(id);if(stillCurrent(state.epoch,state.owner)){renderTasks(lastTasks);notifyState()}}}
// S62-16 TASK-구글할일연결문구: mode 'none' = 한 번도 연결 안 함([구글 할 일 연결]), 'reconnect' = 연결은 있는데 권한만 빠짐([구글 할 일 다시 연결]).
// 글·모양은 connect-note.mjs 한 곳(안내 한 줄 → 아래 버튼). 서버 오류 원문은 화면에 옮기지 않는다.
function renderConnect(mode='reconnect'){unreadTail=null;const body=section()?.querySelector('#gtTaskBody');if(!body)return;section().classList.remove('gt-pc');paintPaneNow();if(isDocked())closeEditor();body.className='gt-status';body.innerHTML=connectNoteFor('tasks',mode==='none'?'none':'reconnect',{attrs:{'data-gt-connect':''}});body.querySelector('[data-gt-connect]').onclick=connect}
function appendRetry(el){const button=document.createElement('button');button.type='button';button.className='mini gt-retry';button.dataset.gtRetry='';button.textContent='다시 시도';button.onclick=()=>load(true);el.append(button)}
function renderError(message,retry=false){unreadTail=`<p class="gt-status"><span class="gt-error" role="status">${esc(message)}</span>${retry?'<button type="button" class="row-act gt-retry" data-gt-retry>다시 시도</button>':''}</p>`;if(listUnread()&&lastTasks.length){renderTasks(lastTasks);return}const body=section()?.querySelector('#gtTaskBody');if(body){section().classList.remove('gt-pc');paintPaneNow();if(isDocked())closeEditor();body.className='gt-status';body.innerHTML=`<span class="gt-error" role="status">${esc(message)}</span>`;if(retry)appendRetry(body)}}
async function connect(){const epoch=sessionEpoch;let owner='';try{if(!rt?.session||!(await rt.session.ensure())||epoch!==sessionEpoch)return;owner=currentOwner();if(!owner)return;const params=new URLSearchParams(location.search),platform=/KPTUAndroid/i.test(navigator.userAgent)||params.get('native')==='android'?'android':'web',d=await rt.api(endpoint('start')+'&platform='+platform);if(!stillCurrent(epoch,owner))return;if(d?.url)location.href=d.url;else throw new Error('구글 할 일 연결 주소를 받지 못했어요.')}catch(e){if(stillCurrent(epoch,owner))renderError(e.message||String(e))}}
// CAL-저장본먼저: 새로 불러오는 중 / 최신 아님 · 마지막 확인 HH:MM [다시 시도] while this device's copy is shown (data-freshness.js).
function setFresh(state=''){const el=document.querySelector('#gtTaskSection [data-gt-fresh]');if(state)el?.closest('.gt-head-left')?.classList.remove('hidden');paintFreshness(el,{state,checkedAt:checkedAt||cacheSavedAt(currentOwner()),onRetry:()=>load(true)})}
function setSync(text='',failed=false,retry=false){const el=document.querySelector('#gtTaskSection [data-gt-sync]');if(!el)return;el.textContent=text;if(text)el.closest('.gt-head-left')?.classList.remove('hidden');el.style.color=failed?'var(--kptu-danger)':'';if(retry)appendRetry(el)}
// action=overview combines status and tasks. An older google-tasks Edge answers "Unknown action", so fall back to status then tasks.
// UI-앱안알림 2단계: 할 일 읽기가 끝날 때마다 Google 연결 상태를 맨 위 알림 줄에 알린다(link-state.js, 새 요청 없음).
// needs_reconnect면 끊김, 권한이 확인되면(authorized) 풀림. 연결한 적 없음(connected:false)은 끊김이 아니다.
async function fetchOverview(fresh=false,expectedSessionEpoch=null){const d=await fetchOverviewRaw(fresh,expectedSessionEpoch);if(d?.needs_reconnect===true)reportLink('google',true);else if(d?.authorized===true||d?.connected===false)reportLink('google',false);return d}
async function fetchOverviewRaw(fresh=false,expectedSessionEpoch=null){const options={...(fresh?{singleFlight:false}:{}),...(expectedSessionEpoch==null?{}:{expectedSessionEpoch})};if(!overviewUnsupported){try{return await rt.api(endpoint('overview')+'&pending_scope=all',options)}catch(e){if(!(e?.status===400&&/Unknown action/i.test(String(e?.message||''))))throw e;overviewUnsupported=true}}const status=await rt.api(endpoint('status'),options);if(status?.needs_reconnect||status?.authorized===false)return {...status,tasks:[]};const d=await rt.api(endpoint('tasks')+'&pending_scope=all',options);return d?.needs_reconnect?{connected:true,authorized:false,needs_reconnect:true,warning:d.warning,tasks:[]}:{connected:true,authorized:true,needs_reconnect:false,error:d?.error,tasks:d?.tasks||[],pending_scope:d?.pending_scope}}
// The overview contains Google task data but no link rows. Read only confirmed project/organization links through the existing owner-scoped RLS endpoint.
async function readLinks(tasks){const ids=[...new Set(tasks.map(t=>t.id).filter(Boolean))],rows=[];for(let i=0;i<ids.length;i+=50){const query=ids.slice(i,i+50).map(encodeURIComponent).join(',');rows.push(...await rt.api(`/rest/v1/app_record_links?google_task_id=in.(${query})&status=eq.confirmed&select=google_task_id,project_id,organization_id,meeting_id,status`))}return rows}
// STAB-분할시험: the overview carries no link data (연결 안 됨). A task already shown keeps the link state it has until describeTasks answers,
// so a fresh list (a refresh on entering, or the home publishing its read) does not paint the 연결 안 됨 heading twice.
function withShownLinks(tasks,owner){
  const shown=shownOwner===owner?new Map(lastTasks.map(t=>[t.id,t])):new Map();
  return tasks.map(t=>{const p=shown.get(t.id);return p?{...t,unlinked:!!p.unlinked}:{...t,unlinked:false}});
}
// 연결 안 됨 marking for this screen: a task is linked when a confirmed project or organization link exists. The names are not drawn on the row.
async function describeTasks(tasks){
  const epoch=sessionEpoch,owner=currentOwner(),rows=await readLinks(tasks),linked=new Set(rows.filter(row=>row.project_id||row.organization_id).map(row=>row.google_task_id));
  if(!stillCurrent(epoch,owner))throw new Error('session changed');
  return tasks.map(t=>({...t,unlinked:!linked.has(t.id)}));
}

// Reserve this session's load before awaiting readiness so rapid route changes share one fetch.
// STAB-저장먼저닫기흔들림: 읽는 동안 수정 창 등에서 바꾼 것이 저장되면(tasksChanged — 그때 부른 다시 읽기는 이 읽기에 합쳐져 버려진다)
// 이 읽기의 답은 그 저장보다 옛것일 수 있다. 이미 목록이 보이면 그 답으로 다시 그리지 않고, 이 읽기가 끝나면 한 번 더 읽는다(changeSeq).
let changeSeq=0,loadAgain=-1;
function loadDone(seq){if(seq!==loadSeq)return;loadingEpoch=-1;const again=loadAgain===sessionEpoch;loadAgain=-1;if(again)void load(true)}
async function load(force=false){
  const epoch=sessionEpoch;
  if(loadingEpoch===epoch)return;
  const seq=++loadSeq;
  const sec=section();if(!sec)return;
  loadingEpoch=epoch;
  let owner=currentOwner(),prev=!!owner&&shownOwner===owner;
  try{
    if(!rt?.session||!(await rt.session.ensure())||epoch!==sessionEpoch)return;
    owner=currentOwner();if(!owner)return;
    rt.ownerCache?.clear?.(owner);cacheDropOld(owner);
    if(!force&&fetchedOwner===owner){renderTasks(lastTasks);return}
    if(shownOwner!==owner){const cached=cacheRead(owner);if(cached){lastTasks=withNew(cached,{owner,since:0,failed:true});cacheOwnerId=owner;shownOwner=owner}}
    prev=shownOwner===owner;
    const body=sec.querySelector('#gtTaskBody');
    if(prev){renderTasks(lastTasks);setSync('');setFresh('refresh')}
    else if(body){setSync('');setFresh('');unreadTail=waitHtml({rows:5});lastTasks=withNew([],{owner,since:0,failed:true});if(lastTasks.length)renderTasks(lastTasks);else{body.className='gt-status';body.innerHTML=unreadTail}}
    const mark=readMark(),since=toggleSeq,changes=changeSeq,d=await fetchOverview();
    if(!stillCurrent(epoch,owner))return;
    if(changes!==changeSeq&&prev){loadAgain=epoch;return} // 읽는 사이 저장이 있었다: 이 답은 그리지 않고 끝(finally)에서 다시 읽는다
    if(d?.connected===false||d?.needs_reconnect||d?.authorized===false){
      lastTasks=[];cacheOwnerId=owner;shownOwner='';fetchedOwner='';cacheDrop(owner);setSync('');setFresh('');
      renderConnect(d?.connected===false?'none':'reconnect');return
    }
    if(d?.error)throw new Error(d.error);
    const fresh=d?.tasks||[];for(const id of deletedTombstones)if(!fresh.some(t=>t.id===id))deletedTombstones.delete(id);
    allPendingConfirmed=d?.pending_scope==='all';
    lastTasks=keepDeletingTasks(mergeToggles(withNew(withShownLinks(fresh.filter(t=>!deletedTombstones.has(t.id)),owner),{owner,since:mark,failed:true}),since));cacheOwnerId=owner;shownOwner=owner;fetchedOwner=owner;
    checkedAt=Date.now();verifiedOwner=owner;cacheWrite(owner,lastTasks);setSync('');setFresh('');renderTasks(lastTasks);
    loadDone(seq);
    // Source notes: one owner-scoped query per load. A failure only hides the links.
    void loadSourceNotes(owner,epoch).then(changed=>{if(changed&&seq===loadSeq)renderTasks(lastTasks)},()=>{}).finally(()=>{if(seq===loadSeq&&stillCurrent(epoch,owner))openRequestedTask()});
    void loadTaskFiles(owner,epoch,lastTasks).then(changed=>{if(changed&&seq===loadSeq){renderTasks(lastTasks);if(editing?.id&&!editorSaving&&!attach?.dirty())paintAttach(editing)}},()=>{});
    try{const decorated=await describeTasks(fresh);if(seq!==loadSeq||!stillCurrent(epoch,owner))return;lastTasks=lastTasks.map(t=>{const d=decorated.find(x=>x.id===t.id);return d?{...t,unlinked:!!d.unlinked}:t});cacheWrite(owner,lastTasks);renderTasks(lastTasks)}catch{if(seq===loadSeq&&stillCurrent(epoch,owner))setSync('연결 표시를 확인하지 못했어요.',true)}
  }catch(e){
    if(seq!==loadSeq||!stillCurrent(epoch,owner))return;
    const msg=String(e?.message||e);
    if(/연결되지|재인증|TASKS_SCOPE_REQUIRED|권한/i.test(msg)){shownOwner='';fetchedOwner='';cacheDrop(owner);setSync('');setFresh('');renderConnect(/연결되지/.test(msg)?'none':'reconnect')}
    else if(prev){setSync('');setFresh('stale')}
    else renderError('Google 할 일을 불러오지 못했어요.',true)
  }finally{loadDone(seq)}
}
// Tasks linked to one project (plan 4.1-5, decision 3): every pending one and those completed in the last 3 days, which the Edge reads
// from Google by id. A result is reused for a minute, so re-rendering the project detail does not ask Google again.
const LINKED_FRESH_MS=60*1000,linkedCache=new Map(),linkedBoxes=new Map();
function syncLinkedTask(task){for(const hit of linkedCache.values())if(hit.owner===currentOwner())hit.tasks=hit.tasks.map(t=>t.id===task.id?{...task,unlinked:t.unlinked}:t);for(const [box,s] of linkedBoxes)if(box.isConnected&&linkedCache.get(linkKey(s.target))?.tasks.some(t=>t.id===task.id))renderLinked(box)}
const linkedQuery=t=>t.project_id?'&project_id='+encodeURIComponent(t.project_id):'&organization_id='+encodeURIComponent(t.organization_id);
async function mountLinked(box,target,opts={}){if(!box||!target)return;for(const b of linkedBoxes.keys())if(!b.isConnected)linkedBoxes.delete(b);const key=linkKey(target),owner=currentOwner(),epoch=sessionEpoch,seq=(linkedBoxes.get(box)?.seq||0)+1;linkedBoxes.set(box,{target,opts,seq});const hit=linkedCache.get(key);if(hit&&hit.owner===owner&&Date.now()-hit.at<LINKED_FRESH_MS){renderLinked(box);return}box.className='gt-linked gt-status';box.innerHTML=waitHtml({rows:3});try{const d=await rt.api(endpoint('linked')+linkedQuery(target));if(linkedBoxes.get(box)?.seq!==seq||!stillCurrent(epoch,owner))return;linkedCache.set(key,{owner,at:Date.now(),tasks:d?.tasks||[]});renderLinked(box)}catch(e){if(linkedBoxes.get(box)?.seq!==seq||!stillCurrent(epoch,owner))return;box.className='gt-linked gt-status';box.innerHTML=`<span class="gt-error">${esc(errorText(e))}</span>`}}
function refreshLinked(){for(const [b,s] of linkedBoxes){if(!b.isConnected){linkedBoxes.delete(b);continue}mountLinked(b,s.target,s.opts)}}
// MENU-자리나머지: 연결 할 일 ⋯ 메뉴를 연 채 그 목록이 다시 그려져도 열린 메뉴는 같은 목록의 같은 할 일 새 ⋯에 붙고, 없어지면 닫힌다(공용 keepMenus).
function renderLinked(box){return keepMenus([linkedLine.menuFollower],{attrs:['data-gt-linked-more'],root:box},()=>renderLinkedNow(box))}
function renderLinkedNow(box){const s=linkedBoxes.get(box);if(!s)return;const tasks=linkedCache.get(linkKey(s.target))?.tasks||[],focusId=box.contains(document.activeElement)?document.activeElement.dataset?.gtLinkedToggle||document.activeElement.dataset?.gtLinkedMore:'';s.opts.onCount?.(tasks.filter(t=>!isDone(t)).length);if(!tasks.length){box.className='gt-linked';box.innerHTML=emptyHtml();return}box.className='gt-linked gt-list';box.innerHTML=tasks.map(t=>{const title=esc(t.title||'제목 없음');return `<div class="gt-row ${isDone(t)?'completed':'pending'} gt-side-row${isOverdue(t)?' overdue':''}" data-google-task="${esc(t.id)}" data-task-inline-row${isDone(t)?checkPopAttr(t.id):''}><button class="gt-check" type="button" data-gt-linked-toggle="${esc(t.id)}" aria-label="${isDone(t)?'완료 취소':'완료'}"></button><button class="gt-main" type="button" data-gt-linked-edit="${esc(t.id)}"><b>${title}</b>${dueLabel(dueDateKey(t.due))?`<span class="gt-meta"><span class="task-due-text" data-gt-linked-due>${esc(dueLabel(dueDateKey(t.due)))}</span></span>`:''}</button>${moreButtonHtml({id:t.id,name:t.title||'제목 없음',attr:'gtLinkedMore',menuId:'gtLinkedMenu',className:'gt-linked-more'})}</div>`}).join('')+'<div class="gt-linked-msg" data-gt-linked-msg role="status" aria-live="polite"></div>';const find=id=>tasks.find(t=>t.id===id);box.querySelectorAll('[data-gt-linked-toggle]').forEach(b=>b.onclick=()=>void linkedLine.toggle(b.dataset.gtLinkedToggle,b));box.querySelectorAll('[data-gt-linked-edit]').forEach(b=>b.onclick=()=>openEditor(find(b.dataset.gtLinkedEdit)));box.querySelectorAll('[data-gt-linked-more]').forEach(b=>b.onclick=()=>linkedLine.openMenu(b));if(focusId)box.querySelector(`[data-gt-linked-toggle="${CSS.escape(focusId)}"],[data-gt-linked-more="${CSS.escape(focusId)}"]`)?.focus({preventScroll:true})}
// TASK-바로처리통일: every linked row (organization and project detail) is the shared task line (task-inline.js): the circle completes
// with a 5-second [되돌리기] (a finished row's circle reopens it), and ⋯ holds 내일로 · 기한 바꾸기 · 고치기 · 연결 해제 · 지우기 (finished:
// 다시 할 일로 · 고치기 · 연결 해제). [연결 해제] — the row's own action, the same unlinkFrom — lives in the ⋯ now on every width (it was
// a row button, and inside ⋯ only on the organization PC pane, ORG-PC상세정리 ③). The rows are drawn from linkedCache, which
// toggleTask / taskSaved / tasksChanged keep current, so the shared line needs no drawing hooks.
const linkedBoxOf=el=>el?.closest?.('.gt-linked');
const linkedTask=(id,el)=>{const box=linkedBoxOf(el)||[...linkedBoxes.keys()].find(b=>b.isConnected&&b.querySelector(`[data-google-task="${CSS.escape(id)}"]`));const s=box&&linkedBoxes.get(box);return s?(linkedCache.get(linkKey(s.target))?.tasks||[]).find(t=>t.id===id)||null:null};
const linkedLine=createTaskInline({menuId:'gtLinkedMenu',historyKey:'kptuLinkedTaskMenu',menuAttr:'gtLinkedMore',find:linkedTask,
  edit:(id,task)=>openEditor(task),
  extras:(task,el)=>{const box=linkedBoxOf(el);return box?[{key:'unlink',label:'연결 해제',danger:true,run:()=>{const t=linkedTask(task.id,el);if(t)void unlinkFrom(box,t)}}]:[]}});
function linkedMessage(box,text){const el=box.querySelector('[data-gt-linked-msg]');if(el)el.innerHTML=`<span class="gt-error">${esc(text)}</span>`}
// 요청 3885: 누르면 줄이 바로 빠지고 서버는 뒤에서. 거절되면 제자리로 돌아오고 까닭·[다시 시도]를 알린다.
function unlinkFrom(box,t){const s=linkedBoxes.get(box);if(!s||!t)return;const key=linkKey(s.target),at=Math.max(0,(linkedCache.get(key)?.tasks||[]).findIndex(x=>x.id===t.id));
  const put=on=>{const hit=linkedCache.get(key);if(hit){hit.tasks=hit.tasks.filter(x=>x.id!==t.id);if(on)hit.tasks.splice(at,0,t)}for(const [b,x] of linkedBoxes)if(b.isConnected&&linkKey(x.target)===key)renderLinked(b)};
  return quickAct({key:`task-unlink:${t.id}:${key}`,apply:()=>put(false),revert:()=>put(true),fail:e=>'연결을 해제하지 못했어요. '+errorText(e),
    send:()=>rt.api(endpoint('unlink'),{method:'POST',body:{action:'unlink',task_id:t.id,links:[s.target]}})}).then(r=>{if(r.ok){put(false);if(tasksViewShown())load(true)}})}
// Linking an existing task from a project (decision 6): the picker offers the unlinked pending tasks. A task already linked elsewhere
// gets more links from its editor.
let pickTarget=null,pickSeq=0,pickTasks=[];const pickDone=new Set();
function ensurePicker(){let m=document.querySelector('#gtPickModal');if(m)return m;document.body.insertAdjacentHTML('beforeend','<div id="gtPickModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="gtPickHeading"><div class="modal-card small-card"><div class="modal-head"><div><h2 id="gtPickHeading">기존 할 일 연결</h2></div><button class="icon-btn" data-gt-pick-close type="button" aria-label="닫기">×</button></div><div id="gtPickBody" class="gt-status"></div><div class="gt-linked-msg" data-gt-pick-msg role="status" aria-live="polite"></div></div></div>');m=document.querySelector('#gtPickModal');m.querySelector('[data-gt-pick-close]').onclick=closePicker;return m}
function closePicker(){const m=document.querySelector('#gtPickModal');if(!m||m.classList.contains('hidden'))return;pickSeq++;m.classList.add('hidden');m.setAttribute('aria-hidden','true');window.KPTUA11y?.dialog.deactivate(m,{restoreFocus:true});pickTarget=null}
async function openLinkPicker(target){if(!target)return;const m=ensurePicker(),seq=++pickSeq,epoch=sessionEpoch,owner=currentOwner(),body=m.querySelector('#gtPickBody');pickTarget=target;pickTasks=[];pickDone.clear();m.querySelector('[data-gt-pick-msg]').textContent='';body.className='gt-status';body.innerHTML=waitHtml({rows:4});m.classList.remove('hidden');m.setAttribute('aria-hidden','false');window.KPTUA11y?.dialog.activate(m,{trigger:document.activeElement,initialFocus:'[data-gt-pick-close]',onRequestClose:closePicker});try{const d=await rt.api(endpoint('unlinked'));if(seq!==pickSeq||!stillCurrent(epoch,owner))return;pickTasks=d?.tasks||[];renderPicker()}catch(e){if(seq!==pickSeq)return;body.innerHTML=`<span class="gt-error">${esc(errorText(e))}</span>`}}
function renderPicker(){const body=document.querySelector('#gtPickBody');if(!body)return;if(!pickTasks.length){body.className='';body.innerHTML=emptyHtml();return}body.className='gt-list';body.innerHTML=pickTasks.map(t=>{const done=pickDone.has(t.id);return `<div class="gt-row pending gt-side-row${isOverdue(t)?' overdue':''}"><div class="gt-main"><b>${esc(t.title||'제목 없음')}</b><div class="gt-meta"><span class="gt-due">${esc(due(t.due))}</span></div></div><button class="mini" type="button" data-gt-pick="${esc(t.id)}"${done?' disabled':''} aria-label="${esc(t.title||'제목 없음')} ${done?'연결됨':'연결'}">${done?'연결됨':'연결'}</button></div>`}).join('');body.querySelectorAll('[data-gt-pick]').forEach(b=>b.onclick=()=>pickLink(b))}
async function pickLink(btn){const target=pickTarget,id=btn.dataset.gtPick,seq=pickSeq;if(!target||!id||pickDone.has(id))return;btn.disabled=true;try{await rt.api(endpoint('link'),{method:'POST',body:{action:'link',task_id:id,links:[target]}});pickDone.add(id);linkedCache.delete(linkKey(target));refreshLinked();if(tasksViewShown())load(true);if(seq===pickSeq)renderPicker()}catch(e){btn.disabled=false;const msg=document.querySelector('#gtPickModal [data-gt-pick-msg]');if(msg&&seq===pickSeq)msg.innerHTML=`<span class="gt-error">연결하지 못했어요. ${esc(errorText(e))}</span>`}}
// UI-할일입력: the [할 일] screen adds tasks through its always-visible input (no [+]). It is the shared quick input
// (home-quick.js, the same box as the basket memo input) in its [할 일] mode: same Google create path, due today, no DB change.
// Mounted the first time the screen is shown, so other screens that load this module do not load the input.
// With no [+] to return to, focus goes to the count (or the input's [추가]); never the text box, which would open the phone keyboard.
let quickMount=null;
// 빠른 입력이 '들어갔는지 모르는' 저장을 다시 보내기 전에 구글 목록을 새로 읽는다(합쳐진 옛 읽기를 받지 않음).
async function readNow(){const d=await fetchOverview(true);if(!Array.isArray(d?.tasks)||d.connected===false||d.needs_reconnect||d.authorized===false||d.error)throw new Error('Google 할 일 목록을 확인하지 못했어요.');return d.tasks}
function focusFallback(){const count=document.querySelector('#gtTaskSection [data-gt-count]');return count?.getClientRects().length?count:document.querySelector('#tasksView [data-quick-input]')}
function mountQuickInput(){
  if(quickMount||!document.querySelector('#tasksView > .home-quick-placeholder'))return quickMount;
  // S71-74 UI-덮어쓰기땜질없애기: 정적 불러오기로 화면이 보이기 전(라우터 처리 안)에 입력칸을 그린다. 전에는 늦은 import라 PC에서
  // 할 일 목록이 먼저 보이고 입력칸이 위에 끼어들어 목록이 한 줄(약 58px) 밀렸다.
  try{quickMount=Promise.resolve(mountQuick({root:document.querySelector('#tasksView'),readTasks:readNow,knownIds:()=>lastTasks.map(t=>t.id),rowShown:id=>!!document.querySelector(`#gtTaskBody [data-google-task="${CSS.escape(id)}"]`),idPrefix:'tasks'}))}catch(e){quickMount=null;console.error(e)}
  return quickMount;
}
async function boot(){section();ensureModal();window.addEventListener('kptu:project-catalog-updated',()=>{linkTargets=null});window.KPTURouter?.on?.('tasks',detail=>{void mountQuickInput();if(!['popstate','back'].includes(detail?.source)){unlinkedOnly=false;document.querySelector('#gtCompleted')?.removeAttribute('open');document.querySelector('#gtLater')?.removeAttribute('open');laterWasOpen=false}load(true)});window.addEventListener('kptu:view-changed',e=>{if(e.detail?.view!=='tasks'){taskMenu?.close();closeScope();if(isDocked())closeEditor()}});PC?.addEventListener?.('change',()=>{if(isDocked())closeEditor();if(tasksViewShown())renderTasks(lastTasks)});FRAME_PC?.addEventListener?.('change',()=>{const pane=document.querySelector('#gtDetailPane');if(isDocked()&&pane)followPane(pane,FRAME_PC.matches?{reset:false}:{narrow:true,bottom:bottomDock,reset:false})});document.addEventListener('keydown',e=>{if(e.key!=='Escape'||e.defaultPrevented||!isDocked())return;const m=document.querySelector('#gtTaskModal');if(m.classList.contains('hidden')||!m.contains(e.target))return;e.preventDefault();void closeDocked()});window.addEventListener('pagehide',cancelPendingDeletes);/* 주간 점검 12/13 1번(요청 4386 A): 폰 뒤로가기는 공용 창 기록(mobile-modal-history.js)이 창을 숨기기만 한다 — 수정 창이 그렇게 닫혔으면 같은 닫기(closeEditor)를 마저 돌려 주소의 task=·고친 할 일 상태를 지운다. */window.addEventListener('popstate',()=>queueMicrotask(()=>{const m=document.querySelector('#gtTaskModal');if(m&&!isDocked()&&m.classList.contains('hidden')&&m.dataset.gtShown==='1')closeEditor()}));document.addEventListener('visibilitychange',()=>{if(!document.hidden&&tasksViewShown()){renderTasks(lastTasks);void load(true)}});/* 폰 앱 위젯의 빠른 쓰기처럼 웹 밖에서 넣고 돌아온 때도 새로 읽는다(focus가 오지 않는 앱 화면 포함) */window.addEventListener('kptu:google-tasks-changed',e=>{/* 다른 창([+ 추가]·⤢ 할 일 등록·노트)이 할 일을 바꿨다: 이 화면이 보이면 새로 읽는다. 바뀐 할 일이 실려 온 알림은 이미 목록에 있다. */if(selfTold||e.detail?.task||e.detail?.source==='gone')return;changeSeq++;if(tasksViewShown())void load(true);else fetchedOwner=''});window.addEventListener('focus',()=>{if(tasksViewShown())load(true)});window.addEventListener('kptu:session-changed',e=>{if(editorRuntimeEpoch===rt.session.epoch())return;checkedAt=0;verifiedOwner='';editorGone=false;setFresh('');editorRuntimeEpoch=rt.session.epoch();sessionEpoch++;editorSeq++;editorRequest=null;editorSaving=false;createAttempt=null;uncertainTasks.clear();pendingEditors.clear();closeEditor();document.querySelector('#gtSaveBtn').disabled=false;taskMenu?.close();closeScope();cancelPendingDeletes();pendingDeletes.clear();deletedTombstones.clear();forgetNewTasks(currentOwner());justAdded.clear();unreadTail=waitHtml({rows:5});lastTasks=[];pendingToggles.clear();savedToggles.clear();stopEffects();cacheOwnerId='';shownOwner='';fetchedOwner='';allPendingConfirmed=false;linkTargets=null;editorSeq++;linkedCache.clear();closePicker();document.querySelector('#gtTaskSection')?.remove();if(e.detail?.session&&tasksViewShown())queueMicrotask(()=>load(true))});window.addEventListener('kptu:project-catalog-updated',()=>{linkTargets=null});
  // The project view loads this module too (PR 4), so the task list is read only while the task view is shown; the route hook reads it on each visit.
  if(tasksViewShown()){void mountQuickInput();await load(false)}}
// Read-only task list for other screens (CAL-할일 calendar; later the new home, D-4). Neither call changes this view's list, its
// Google. The home opts into publish to share the current task state and device copy. peekTasks() returns this device's last task-view copy; listTasks() reads the same overview as this view
// (every pending task, completed in the last 3 days). Taps not yet saved and deletes waiting for undo show as this view shows them.
// status is 'ok', or 'disconnected' when Google is not connected or lacks the Tasks permission; other failures throw.
const shownState=tasks=>tasks.filter(t=>!pendingDeletes.has(t.id)&&!deletedTombstones.has(t.id)).map(t=>{const p=pendingToggles.get(t.id);return p?withStatus(t,p.want):{...t}});
function peekTasks(){const owner=currentOwner(),k=gtCacheKey(owner);if(!k)return null;try{const v=JSON.parse(localStorage.getItem(k)||'null'),tasks=cacheRead(owner);return tasks?{owner,savedAt:Number(v?.savedAt||0),tasks:shownState(withNew(tasks,{owner,since:0}))}:null}catch{return null}}
let publishedReadSeq=0;
async function listTasks({publish=false,fresh=false}={}){const owner=currentOwner(),epoch=sessionEpoch,since=toggleSeq,mark=readMark(),readSeq=publish?++publishedReadSeq:0;if(!owner)return {owner:'',status:'disconnected',tasks:[]};let d;try{d=await fetchOverview(fresh)}catch(e){if(/연결되지|재인증|TASKS_SCOPE_REQUIRED|권한/i.test(String(e?.message||e))&&stillCurrent(epoch,owner))return {owner,status:'disconnected',tasks:[]};throw e}if(!stillCurrent(epoch,owner))throw new Error('session changed');if(d?.connected===false||d?.needs_reconnect||d?.authorized===false)return {owner,status:'disconnected',tasks:[]};if(d?.error)throw new Error(d.error);const tasks=shownState(mergeToggles(withNew(d?.tasks||[],{owner,since:mark}),since));checkedAt=Date.now();verifiedOwner=owner;if(publish&&readSeq===publishedReadSeq){const shown=withNew(withShownLinks(tasks,owner),{owner,since:0,failed:true})/* tasks에 이미 얹었다: 저장 못 한 줄만 더한다 */;lastTasks=shown;cacheOwnerId=shownOwner=owner;allPendingConfirmed=d?.pending_scope==='all';cacheWrite(owner,shown);renderTasks(shown)}return {owner,status:'ok',tasks}}
// Used by the project detail (TASK-구현 PR 4) and the calendar (CAL-할일). The date rules are shared so other screens judge dates as this view does.
// UI-할일조작통일: delete from another screen (the calendar date list) with the same Edge call as the editor's [삭제]. The caller asks first.
// It waits for a toggle still being saved, and answers {ok:true} or {ok:false,message} so the caller can keep or restore its row.
// TASK-바로처리통일: a task saved elsewhere through the editor's own update action (task-inline.js [내일로]·[기한 바꾸기]): this
// view's copy and the linked lists show it at once, and every listening screen hears kptu:google-tasks-changed (detail.task = the saved task;
// a confirmed toggle sends the same detail with source 'toggle', so a screen that keeps its own list can show it without reading again).
function taskSaved(task){const owner=currentOwner();if(!task?.id||!owner)return;const shown=lastTasks.find(t=>t.id===task.id);changeSeq++;/* 고치기 전에 떠난 읽기의 답은 그리지 않는다 */if(shown)putTask({...shown,...task},owner);else patchNewTask(task);syncLinkedTask(task);fetchedOwner='';window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed',{detail:{source:'saved',task}}))}
async function deleteTask(task){
  const owner=currentOwner(),epoch=sessionEpoch;let id=currentTaskId(task?.id);
  if(!id||!owner||pendingDeletes.has(id))return {ok:false,message:'할 일을 삭제하지 못했어요.'};
  hideNewTask(id); // 지우는 동안 다른 화면의 읽기가 새 할 일을 다시 얹지 않게
  try{
    if(isNewId(id)){const made=await savedTask(task);if(!stillCurrent(epoch,owner))return {ok:false,message:'로그인 정보가 바뀌어 삭제하지 않았어요.'};if(!made){dropNewTask(id);return {ok:true}}id=made.id}
    await pendingToggles.get(id)?.saving;
    if(!stillCurrent(epoch,owner))return {ok:false,message:'로그인 정보가 바뀌어 삭제하지 않았어요.'};
    await rt.api(endpoint('delete'),{method:'POST',body:{action:'delete',task_list_id:(isNewId(task.id)?'':task.taskListId)||lastTasks.find(t=>t.id===id)?.taskListId,task_id:id}});
  }catch(e){hideNewTask(id,false);return {ok:false,message:'할 일을 삭제하지 못했어요.'}}
  if(stillCurrent(epoch,owner)){deletedTombstones.add(id);lastTasks=lastTasks.filter(t=>t.id!==id);cacheWrite(owner,lastTasks);tasksChanged()}
  return {ok:true};
}
window.KPTUGoogleTasks={connect,taskSaved,deleteTask,canAttach,attachFiles,invalidateAfterCreate:()=>{linkedCache.clear();fetchedOwner='';},openEditor:(task=null,opts={})=>openEditor(task,opts),mountLinked,openLinkPicker,toggleTask,waitForPendingToggles:()=>Promise.allSettled([...pendingToggles.values()].map(p=>p.saving).filter(Boolean)),peekTasks,listTasks,readLinks,taskMeta,subscribe:fn=>{stateListeners.add(fn);return()=>stateListeners.delete(fn)},taskState:id=>({task:lastTasks.find(t=>t.id===id),place:settling.get(id)?.before}),showUnlinked:()=>{unlinkedOnly=true;renderTasks(lastTasks);const heading=document.querySelector('[data-gt-unlinked-heading]');heading?.focus({preventScroll:true});heading?.scrollIntoView({block:'start'})},dueDateKey,completedRecently,isOverdue};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>boot().catch(console.error),{once:true});else boot().catch(console.error);
})();
