import {waitHtml, emptyHtml, failHtml} from './wait-state.js';
import {holdToast as kptuHoldToast,askConfirm,notify} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import './enter-save.js'; // UI-엔터저장: shared Enter-to-save rule for the data-enter-save roots below
import {fileAttrs,menuItemsHtml,httpUrl} from './file-actions.js';
import { renameHostAttrs, renameMenuAttrs } from './file-rename.js'; // ATT-이름고치기 · FILE-이름고치기연필먹통: 보이는 이름이 파일 이름인 자료 줄만 그 자리에서 고치기(✎ 없이 ⋯ 안 [이름 수정])
import { splitFileName } from './file-rename-name.mjs';
import {syncRecordFold,bindRecordFold} from './text-clamp.js';
import {markFound} from './found-mark.js';
import {recordLines,markdownSource,writtenText} from './note-preview.mjs';
import {recordOneLine} from './record-oneline.mjs'; // RECORD-한줄: 기록 목록도 날짜 + 한 줄(저장된 AI 한 줄 one_line이 있으면 그 값)
import {formatSeoulTime,seoulParts,seoulDateKey} from './meeting-time.js';
import {openLinkMemo,readLinkRecords,readRecordPages,LIGHT_PAGE,linkRecordHtml,mountLinkSummaryEditor,linkMenuFollower,linkRowAction,recordMenuHtml} from './basket-link-records.js';
import {recordFilesHtml,paintRecordFiles,bindRecordFiles,renameInRecordRows,applyRenamedLines,recordPhotosOpen} from './record-files.js'; // ORG-기록첨부: 기록 줄 아래 그림·파일 · ORG-기록첨부이름반영: 이름 바뀜 반영
import {isPictureDoc,splitPictures} from './photo-fold-model.mjs'; // LIB-사진숨김: 사진은 [자료] 줄에서 빼고 칩 줄 끝 '사진 n'
import {docKindHtml,photoTilesHtml,bindPhotoTileMenus} from './photo-fold.js';
import {hydrateLibraryThumbs} from './library-photo.js';
import {createAnchoredMenu,keepMenus} from './anchored-menu.js';
import {bindRowSwipe,EDIT,DELETE} from './row-swipe.js';
import {followPane} from './follow-pane.js';
import {SPLIT_QUERY} from './screen-width.mjs'; // FOLD-넓은화면 2차: '목록 | 상세' 칸 나누기 폭은 공용 판정 한 곳(600px~)
let wdFollowed=null; // UI-칸안스크롤하나로: 상세 칸이 마지막으로 머리부터 보여 준 조직
import {openRecordSheet} from './record-sheet.js';
import {takeBasketReturn} from './basket-note-tasks.js';
import {categoryTag,categoryOf,topDocumentCategories,loadDocumentCategories} from './document-categories.js';
import {renderKindPick,kindPickState,hiddenCategories,KIND_ALL} from './category-chips.js';
import {lastSeen} from './split-last.js';
import {isWrite} from './seen-cache.mjs'; // 무엇이 '저장'인지의 판정 한 곳
import {bigWindowOpen} from './big-window-open.js';
import {hasDoc,sameRecord} from './record-doc.mjs';
import {watchLate,keepLateEdit} from './late-edit.js'; // 앱 점검 03: 저장하는 중에 닫은 수정 창의 글을 잃지 않게
import {saveIfSame,versionGuard,paintConflict,askShowNew,saveColumns,saveAsking,changedOnly,lostText} from './save-guard.mjs'; // 앱 점검 03: 그사이 바뀐 기록이면 저장하지 않고 고르게
import {fillDocViews} from './record-view.js';
import {mountSplitResize} from './split-resize.js';
import {bindDropTarget} from './meeting-compact.js';
import {createDropQueue} from './meeting-drop-queue.mjs'; // UI-PC손맛묶음 ⑥: 기록 칸에 놓은 파일의 뒤처리 줄(사업 보고 결과 칸 놓기와 같은 부품)
import {readLinkedReports,readAllReports,changeOneTarget} from './report-links.js';
import {readReportPhotos,reportPhotosHtml,mountReportPhotos} from './report-photos.js';
import {reportTitle,reportKindTag} from './report-links-model.mjs';
import {deleteOrgRowToTrash} from './org-row-delete.js'; // ORG-뺀줄지난줄메뉴 + TRASH-조직기록 ②: 조직 한 줄 삭제(휴지통으로) 서버 길 하나(조직보고 창 줄 ⋯ [기록 삭제]와 같이 씀)
import {paintStageLine} from './org-dispute-stage-ui.js';
import {paintNow,clearNow,readNowRow,nowRecordsTouched,nowDirty} from './org-now-ui.js'; // ORGNOW ④(요청 4511): 맨 위 '지금' 문단 #wdNow의 유일한 renderer
import {recordsSig,hasOldSummary} from './org-now-model.mjs';
import {pickFoldHtml,readPickState,bindPickFold} from './pick-fold.mjs'; // UI-고른것접기: 소속 고르기 = 고른 것 + 접힌 '그 외'(맨 위 찾기)
import {paintKeyPeople} from './org-key-people.js'; // ORG-주요인물: 맨 아래 작은 탭의 [주요 인물] 칸 renderer
import {dayCell,splitRecent} from './org-record-rows.mjs'; // ORG-기록하나로 O-5: '날짜 | 기록' 한 표
import {mountDayField,readOptional,colsOf,mountDayPick} from './record-day-edit.js';
import {checkNewDay,newRecordFields} from './record-window-model.mjs'; // ORG-기록입력날짜: 새 기록 날짜 검사·서버 칸(조직보고 표 [+ 쓰기]와 같은 규칙) // RECORD-기록하나로: 기록 [수정] 칸 안 날짜 = 조직보고 표와 같은 칸
import {word} from './brand/brand.mjs';
import {uploadJobs,watchUploads,paintUploadLine} from './upload-progress.js'; // RECATT-A(요청 4422번): 올리는 중 줄의 막대·%·✕는 공용 올리기 표시
import {fallbackFileLine} from './record-file-line.mjs';
import {readPlaceWorkNotes,placeNoteRowHtml,bindPlaceNotes,mixByDate} from './work-notes-place.js'; // WORKNOTE PR-4(요청 4393): 자료 칸의 업무 메모 노트
import {readBargainCases,paintBargainSection,resetBargain,bargainDirty} from './bargaining-cases.js'; // BARGAIN ②(요청 4399번): 기록 아래 '교섭' 칸(기능 bargaining 켠 작업공간만)
import {createInlineEditBack} from './edit-back-inline.js';
import {memosNow,loadMemos} from './memo-store.js'; // S69-95: 기록 ⋯ [메모 n]
const wdRt=window.KPTURuntime;
let wdEpoch=0,wdSessionEpoch=0,wdTargetId=null,wdLinks=[],wdLinkError=false,wdLinkEditor=null,wdLinkRun=0,wdLinkPending=false,wdDocs=[],wdNotes=[],wdDocsError=false,wdDocsRun=0,wdDocBusy=false,wdDocNote={text:'',error:false};
const wdCurrent=(id,epoch=wdEpoch)=>epoch===wdEpoch&&wdTargetId===id&&!document.querySelector('#wdModal')?.classList.contains('hidden');
const wdRecordCurrent=(id,epoch=wdEpoch)=>wdCurrent(id,epoch)&&wdOrg?.id===id&&document.querySelector('#wdModal')?.dataset.orgId===id;
// ORG-주요인물: 상세 맨 아래 작은 탭 [주요 인물][기본 정보][소속][이전 요약]. 고른 탭은 이번 화면 동안 유지(조직을 바꿔도).
let wdTabKey='people';
function wdTab(key,focus=false){const box=document.querySelector('#wdMore');if(!box)return;const tabs=[...box.querySelectorAll('[data-wd-tab]')];if(!tabs.some(t=>t.dataset.wdTab===key))key='people';wdTabKey=key;tabs.forEach(t=>{const on=t.dataset.wdTab===key;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1;if(on&&focus)t.focus({preventScroll:true})});box.querySelectorAll('[data-wd-panel]').forEach(p=>{p.hidden=p.dataset.wdPanel!==key})}
function wdTabKeys(e){const t=e.target.closest?.('[data-wd-tab]');if(!t)return;const tabs=[...t.parentElement.querySelectorAll('[data-wd-tab]')],i=tabs.indexOf(t);let n=-1;if(e.key==='ArrowRight')n=(i+1)%tabs.length;else if(e.key==='ArrowLeft')n=(i-1+tabs.length)%tabs.length;else if(e.key==='Home')n=0;else if(e.key==='End')n=tabs.length-1;if(n<0)return;e.preventDefault();wdTab(tabs[n].dataset.wdTab,true)}
function wdFlushLinks(){if(wdLinkPending&&wdRecordCurrent(wdTargetId))void wdRefreshLinks()}
function wdDisposeLinks(){wdLinkEditor?.dispose();wdLinkEditor=null;wdLinkRun++}
// INPUT-묻지않고버림(앱 점검 02, docs/design/app-audit/02): 이 창에서 쓰던 것을 버리는 길은 모두 여기 한 곳에서 묻는다. 쓴 것이 없으면 묻지 않고, 여러 칸에 써 두었어도
// 물음은 한 번이다. 새 기록 칸(글·첨부)은 '어느 조직에 쓰던 것인지'(wdInboxFor)를 함께 기억한다: 다른 메뉴에 다녀올 때는 묻지 않고 그대로 두고, 다른 조직을 열거나 창을 닫을 때만 묻는다.
let wdInboxFor=null,wdInboxName='',wdInboxRun=0,wdInboxSaving=null,wdReloadAsked=false,wdTimeInitial='';const wdInboxLost=new Map(); // 조직 → 저장을 누르고 떠난 뒤 저장이 실패한 글·첨부
function wdInboxDirty(){if(!wdInboxFor)return false;const text=document.querySelector('#wdInboxText')?.value.trim()||'',going=wdInboxSaving?.run===wdInboxRun?wdInboxSaving:null;return !!text&&text!==going?.text||!going&&!!wdAttach?.pending()}
function wdInboxClear(){wdInboxRun++;const box=document.querySelector('#wdInboxText');if(box)box.value='';wdAttach?.reset();wdDayPick?.reset()}
function wdBasicDirty(){const e=wdBasicEditor,form=document.querySelector('#wdBasicForm');if(!e||e.view!==wdEpoch||e.id!==wdOrg?.id||!form||form.classList.contains('hidden'))return false;const draft=wdSaveDraft('basic');return draft!==e.initial&&!(e.request?.pending&&e.request.draft===draft)}
const wdTimeDraft=()=>JSON.stringify(['Year','Date','Cat','Count','Name','Body'].map(k=>document.querySelector('#wdTime'+k)?.value??''));
const wdTimeDirty=()=>document.querySelector('#wdTimeModal')?.classList.contains('hidden')===false&&wdTimeDraft()!==wdTimeInitial;
function wdUnsaved({inbox=true}={}){const names=[];if(wdLinkEditor?.hasDraft())names.push('기록 요약');if(wdUpDirty())names.push('기록 수정');if(nowDirty())names.push("'지금' 수정");if(wdBasicDirty())names.push('기본 정보 수정');if(wdTimeDirty())names.push('타임라인 일정');if(bargainDirty())names.push(word('교섭 건'));
 if(inbox&&wdInboxDirty())names.push((document.querySelector('#wdInboxText')?.value.trim()?'새 기록':'첨부 파일')+(wdTargetId!==wdInboxFor&&wdInboxName?`(${wdInboxName})`:''));return names}
function wdConfirmDiscard({inbox=true}={}){const names=wdUnsaved({inbox});return !names.length||confirm(`저장하지 않은 ${names.join('·')}이 있습니다. 저장하지 않고 이동할까요?`)}
const wdHasUnsaved=()=>!!(wdUnsaved().length||wdInboxSaving||wdInboxLost.size);
// 조직이 바뀌거나 상세가 닫히면(위에서 물은 뒤) 그 조직의 타임라인 창도 함께 닫는다 — 남겨 두면 다른 조직 위에 떠 있는다.
function wdTimeHide(){if(document.querySelector('#wdTimeModal')?.classList.contains('hidden')===false)wdModal('wdTimeModal',false);wdTimeOrg=null}
// INPUT-묻지않고버림(앱 점검 02 남은 줄): 소속 창의 새 이름 칸에 쓰던 이름이 있으면 닫기(✕·취소·Esc·뒤로가기) 전에 묻는다.
const wdAffDirty=()=>!document.querySelector('#wdAffModal')?.classList.contains('hidden')&&!!document.querySelector('#wdAffNewName')?.value.trim();let wdAffAsking=false;
async function wdAffClose(){if(wdAffAsking)return;if(wdAffDirty()){const seq=wdAffSequence;let yes=false;wdAffAsking=true;try{yes=await askConfirm(document.querySelector('#wdAffNewName'),{text:'쓰던 내용을 저장하지 않고 닫을까요?',ok:'닫기',cancel:'계속 쓰기',danger:true})}finally{wdAffAsking=false}if(!yes||seq!==wdAffSequence)return}wdModal('wdAffModal',false)}
function wdTimeClose(){if(wdTimeDirty()&&!confirm('저장하지 않은 타임라인 일정이 있습니다. 저장하지 않고 닫을까요?'))return false;wdModal('wdTimeModal',false);return true}
// NAV-새로고침제자리: the organization open (?view=team&org=<id>) is written to the address (no history entry of its own; a phone window
// keeps its own entry), so a reload opens it again. The address is read once when this module loads and applied when the list is drawn.
let wdPlaced=(()=>{const q=new URLSearchParams(globalThis.location?.search||''),id=q.get('org')||'';return q.get('view')==='team'&&/^[A-Za-z0-9_.:-]{1,80}$/.test(id)?id:null})();
function wdClose(force=false,{keepInbox=false}={}){if(!force&&!wdConfirmDiscard({inbox:!keepInbox}))return false;if(!keepInbox)wdInboxClear();wdTimeHide();wdEpoch++;resetBargain();wdUpEditClear();clearNow();wdSaveRetire();wdTargetId=null;wdLinkPending=false;wdDocsRun++;wdDisposeLinks();wdModal('wdModal',false);wdBasicBack.sync();wdPaintSelection();wdResetTasks();return true}
let wdUser=null,wdWorkspace=null,wdRole=null,wdOrg=null,wdItems=[],wdUpdates=[],wdTimeline=[],wdTags=[],wdAffiliations=[],wdTimeEdit=null,wdTimeOrg=null; // wdTimeOrg = 타임라인 창을 연 조직(저장은 늘 이 조직에)
const wdE=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const wdApi=(p,o={})=>wdRt.api(p,o);
let wdBasicSequence=0,wdAffSequence=0,wdBasicEditor=null,wdAffEditor=null,wdSaveObservedScope=null;const wdSaveAttempts=new Map();
const wdBasicInputs=['Name','Type','Aliases','Description','Rep','Contact','Members'];
function wdSaveScope(){const epoch=wdRt.session?.epoch?.(),ctx=wdRt.context?.read?.(),owner=wdRt.session?.read?.()?.user?.id;return Number.isInteger(epoch)&&epoch>=0&&owner===wdUser?.id&&ctx?.user?.id===owner&&ctx?.workspace?.id===wdWorkspace?{owner,workspace:wdWorkspace,epoch}:null}
function wdSaveSameScope(s){const now=wdSaveScope();return !!s&&!!now&&['owner','workspace','epoch'].every(k=>now[k]===s[k])}
function wdSaveKey(e){return [e.kind,e.scope.owner,e.scope.workspace,e.scope.epoch,e.id].join(':')}
function wdSaveDraft(kind){return kind==='basic'?JSON.stringify(wdBasicInputs.map(k=>document.querySelector('#wd'+k)?.value??'')):JSON.stringify([...new Set(wdAffSelectedFromDom())].sort())}
function wdSaveCurrent(e){return (e.kind==='basic'?wdBasicEditor===e&&e.sequence===wdBasicSequence:wdAffEditor===e&&e.sequence===wdAffSequence)&&e.view===wdEpoch&&wdRecordCurrent(e.id,e.view)&&wdSaveSameScope(e.scope)&&!document.querySelector(e.kind==='basic'?'#wdBasicForm':'#wdAffModal')?.classList.contains('hidden')}
function wdSaveNotice(e,text,check=false){if(!wdSaveCurrent(e))return;const st=document.querySelector(e.kind==='basic'?'#wdState':'#wdAffStatus');st.textContent=text;st.className='status';if(check){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='저장 결과 확인';b.onclick=()=>e.kind==='basic'?wdCheckBasic(e):wdCheckAff(e);st.append(document.createTextNode(' '),b)}}
function wdSaveNewEditor(kind){const e={kind,id:wdOrg.id,scope:wdSaveScope(),view:wdEpoch,sequence:kind==='basic'?++wdBasicSequence:++wdAffSequence};if(e.scope)wdSaveObservedScope={...e.scope};if(kind==='basic'){wdBasicEditor=e;e.initial=wdSaveDraft('basic');e.base={...wdOrg}/* 고치기 시작할 때 본 값 — 저장 때 그사이 바뀌었는지 견준다 */}else wdAffEditor=e;const b=document.querySelector(kind==='basic'?'#wdSave':'#wdAffSave'),a=e.scope&&wdSaveAttempts.get(wdSaveKey(e));b.disabled=!!a?.pending;if(a?.pending){a.done.then(()=>{if(wdSaveCurrent(e)){b.disabled=false;wdSaveNotice(e,'앞선 요청이 끝났습니다. 현재 입력은 유지했습니다.',Object.values(a.stages).includes('unknown'))}})}return e}
function wdSaveMatches(row,body){return Object.entries(body).every(([k,v])=>k==='updated_at'?Number.isFinite(Date.parse(row?.[k])):JSON.stringify(row?.[k])===JSON.stringify(v))}
function wdSaveOrgRow(e,rows,body){const r=Array.isArray(rows)&&rows.length===1&&rows[0];if(!r||r.id!==e.id||r.workspace_id!==e.scope.workspace||!wdSaveMatches(r,body))throw new Error(word('조직의 저장 결과를 확인하지 못했어요.'));return r}
function wdSavePath(e){return `/rest/v1/app_suborganizations?id=eq.${encodeURIComponent(e.id)}&workspace_id=eq.${encodeURIComponent(e.scope.workspace)}&select=*`}
async function wdSaveReadPages(path,e){const all=[],limit=200;for(let offset=0;;offset+=limit){const rows=await wdApi(path+`&limit=${limit}&offset=${offset}`,{expectedSessionEpoch:e.scope.epoch,singleFlight:false});if(!wdSaveCurrent(e))throw new Error('수정 대상이 바뀌었습니다.');if(!Array.isArray(rows))throw new Error('조회 결과를 확인하지 못했어요.');all.push(...rows);if(rows.length<limit)return all}}
function wdSaveStart(e,a){a.pending=true;a.done=new Promise(resolve=>a.finish=resolve);e.request=a;wdSaveAttempts.set(wdSaveKey(e),a);document.querySelector(e.kind==='basic'?'#wdSave':'#wdAffSave').disabled=true;wdSaveNotice(e,'저장 중…')}
function wdSaveFinish(e,a){a.pending=false;a.finish();if(e.request===a&&wdSaveCurrent(e))document.querySelector(e.kind==='basic'?'#wdSave':'#wdAffSave').disabled=false}
function wdSaveRetire(){wdBasicSequence++;wdBasicEditor=null;wdAffSequence++;wdAffEditor=null;wdModal('wdAffModal',false)}

// Keep the existing session/auth fallback available when a shared boot context is not installed.
const wdRecordRt={api:wdApi,session:wdRt.session,config:wdRt.config,context:{read:()=>typeof wdRt.context?.read==='function'?(wdRt.context.read()||{}):{user:wdUser,workspace:{id:wdWorkspace}}}};
function wdModal(id,on=true){if(id==='wdAffModal'&&!on){wdAffSequence++;wdAffEditor=null}const el=document.querySelector('#'+id);if(!el)return;const fresh=el.classList.contains('hidden');el.classList.toggle('hidden',!on);el.setAttribute('aria-hidden',on?'false':'true');wdDialog(el,on&&!(id==='wdModal'&&wdDocked()),{fresh})}
// UI-Esc로창닫기: 조직 창(폰·다른 화면 위에 뜬 창)과 소속·타임라인 작은 창은 공용 창 규칙(accessibility-dialog.js)으로 연다 —
// Esc = 그 창의 ✕(저장 안 한 기록이 있으면 ✕처럼 묻는다). PC 담당조직 화면 오른쪽 칸에 붙은 조직 상세는 창이 아니라 칸이라 Esc로 닫지 않는다.
const wdActive=new Set();
function wdDialog(el,want,{restoreFocus=true,fresh=false}={}){const a=window.KPTUA11y?.dialog;if(!a)return;const x=()=>el.querySelector(`[data-wd-close="${el.id}"]`);if(want&&(fresh||!wdActive.has(el))){wdActive.add(el);a.activate(el,{trigger:document.activeElement,initialFocus:x(),onRequestClose:()=>x()?.click()})}else if(!want&&wdActive.has(el)){wdActive.delete(el);a.deactivate(el,{restoreFocus})}}
function wdToast(s){const t=document.querySelector('#toast');if(!t)return;t.textContent=s;kptuHoldToast(t)}
async function wdCtx(){const epoch=wdSessionEpoch;if(!wdRt||!(await wdRt.session.ensure())||epoch!==wdSessionEpoch)return false;const shared=wdRt.context?.read?.()||window.__KPTU_BOOT_CONTEXT__;if(shared?.user?.id&&shared?.workspace?.id){wdUser=shared.user;wdWorkspace=shared.workspace.id;wdRole=shared.membership?.role||null;return true}const user=await wdApi('/auth/v1/user');if(epoch!==wdSessionEpoch)return false;const m=await wdApi(`/rest/v1/app_workspace_members?user_id=eq.${user.id}&select=workspace_id,role&limit=1`);if(epoch!==wdSessionEpoch||!m?.length)return false;wdUser=user;wdWorkspace=m[0].workspace_id;wdRole=m[0].role;return true}
// MTG-사업보고 6단계: 이 조직에 연결된 사업 보고(모든 종류) 묶음. 연결은 연결 표의 '출처 회의' 줄(report-links.js) 하나라, 사업 보고 쪽에서 연결해도
// 여기서 [연결]로 골라도 같은 줄이다. 줄은 [종류] 이름·차수·날짜, 누르면 사업 보고 결과 창이 겹쳐 열린다.
// S71-73(사용자 결정 2026-11-26): 줄에 ⋯를 두지 않는다(연결 해제만 있던 메뉴) — 그 자리는 사진·'외 n장'. 연결은 사업 보고를 열고 [수정] › [연결할 곳]에서 뺀다.
let wdReports=[],wdReportsFor='',wdReportRun=0,wdReportsFailed=false,wdReportPhotos=new Map(); // ACT-사진 5단계: 사업 보고 번호 → 그림 자료(줄 오른쪽 작은 그림 3장 + 외 n장)
function wdReportRow(m){const t=reportTitle(m),strip=reportPhotosHtml(m.id,wdReportPhotos);return `<div class="wd-doc-row" data-wd-report="${wdE(m.id)}"><button type="button" class="wd-doc-main wd-report-main${strip?' has-report-photos':''}" data-wd-report-open="${wdE(m.id)}"><b><span class="report-kind-tag" data-report-kind-tag>${wdE(reportKindTag(m))}</span>${wdE(t)}</b><small>${m.meeting_at?wdE(formatSeoulTime(m.meeting_at,{year:'numeric',month:'numeric',day:'numeric'})):''}</small>${m.linkSummary?`<small class="report-link-summary-line" data-report-link-summary>${wdE(m.linkSummary)}</small>`:''}${strip}</button></div>`}
function wdPaintReports(){const box=document.querySelector('#wdReportBody'),n=document.querySelector('#wdReports [data-wd-report-count]');if(!box)return;if(n){n.textContent=wdReports.length;n.hidden=!wdReports.length}
  box.innerHTML=wdReportsFailed?word('<div class="status error" role="status">사업 보고를 불러오지 못했어요. <button type="button" data-wd-report-retry>다시</button></div>'):wdReports.length?`<div class="wd-doc-lines">${wdReports.map(m=>wdReportRow(m)).join('')}</div>`:'';mountReportPhotos(box,{isCurrent:()=>wdReportsFor===wdOrg?.id})}
let wdBargain=null;
let wdNowRow=null; // ORGNOW ④: wdLoad가 다른 값과 함께 읽은 저장된 '지금' 문단 행(첫 그리기에 한 번에 그림)
// BARGAIN ②: 교섭 칸은 wdLoad가 다른 자료와 함께 읽은 값으로 첫 그리기에 한 번에 그린다. [다시]는 그 조직만 다시 읽는다.
function wdPaintBargain(){if(!wdOrg)return;const id=wdOrg.id;paintBargainSection({host:document.querySelector('#wdBargain'),orgId:id,orgName:wdOrg.name,workspaceId:wdWorkspace,canEdit:!!wdOrg.canEdit,rt:wdRt,state:wdBargain,retry:()=>void readBargainCases({rt:wdRt,workspaceId:wdWorkspace,orgId:id}).then(s=>{if(wdOrg?.id!==id)return;wdBargain=s;wdPaintBargain()})})}
async function wdLoadReports(){const id=wdTargetId,run=++wdReportRun;try{const r=await readLinkedReports({kind:'organization',id});if(run!==wdReportRun||wdTargetId!==id)return;const photos=await readReportPhotos(r.rows).catch(e=>{console.warn('org report photos read failed',e);return new Map()});if(run!==wdReportRun||wdTargetId!==id)return;wdReports=r.rows;wdReportPhotos=photos;wdReportsFor=id;wdReportsFailed=false}catch(e){if(run!==wdReportRun||wdTargetId!==id)return;console.warn('org reports read failed',e);wdReports=[];wdReportPhotos=new Map();wdReportsFor=id;wdReportsFailed=true}wdPaintReports()}
async function wdReportLinkPick(trigger){
  const id=wdTargetId;if(!id||!wdOrg?.canEdit)return;
  try{const all=await readAllReports();const picker=await import('./report-places-sheet.js');
    await picker.pickReport(trigger,{reports:all,linkedIds:new Set(wdReports.map(m=>m.id)),title:word('이 조직에 연결할 사업 보고'),onPick:async mid=>{
      const r=await changeOneTarget(mid,{kind:'organization',id},'add');
      if(!r.ok){wdToast(r.message||'연결하지 못했어요.');return}
      if(r.legacy){wdToast(word('담당조직 연결은 서버 준비가 끝난 뒤에 저장돼요.'));return}
      wdToast(word('사업 보고를 연결했습니다.'));window.dispatchEvent(new CustomEvent('kptu:meetings-changed',{detail:{meeting_id:mid}}))}})}
  catch(e){wdToast(e.message||word('사업 보고 목록을 불러오지 못했어요.'))}
}
async function wdReportOpen(mid){try{const {openReport}=await import('./report-open.js');await openReport(mid)}catch(e){console.error('org report open',e);wdToast(word('사업 보고를 열지 못했어요.'))}}
async function wdReportAddNew(){const id=wdTargetId;if(!id||!wdOrg?.canEdit)return;try{const loader=window.KPTUViewLoader;if(!loader?.isLoaded?.('meetings'))await loader?.load?.('meetings');if(!window.KPTUReportEntry)throw new Error('x');await window.KPTUReportEntry.open({targets:[{kind:'organization',id}],trigger:document.activeElement})}catch{wdToast('기능을 불러오지 못했어요.')}}
function wdReportClick(e){
  const b=e.target.closest?.('#wdReports button');if(!b)return;
  if(b.id==='wdReportLink'){void wdReportLinkPick(b);return}
  if(b.id==='wdReportAdd'){void wdReportAddNew();return}
  if(b.dataset.wdReportOpen){void wdReportOpen(b.dataset.wdReportOpen);return}
  if('wdReportRetry' in b.dataset)void wdLoadReports();
}
window.addEventListener('kptu:meetings-changed',()=>{if(wdTargetId&&wdOrg?.id===wdTargetId)void wdLoadReports()});
function wdInstall(){if(document.querySelector('#wdModal'))return;document.body.insertAdjacentHTML('beforeend',word(`<div id="wdModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="wdTitle"><div class="modal-card medium-card wd-card"><div class="modal-head"><div><h2 id="wdTitle">조직 상세</h2></div><button class="icon-btn" data-wd-close="wdModal" type="button" aria-label="닫기">×</button></div><div id="wdWait" hidden></div><div class="wd-top"><div id="wdStage" class="wd-stage"></div><button id="wdOrgMore" class="icon-btn wd-org-more" type="button" aria-haspopup="true" aria-expanded="false" aria-label="조직 메뉴" hidden><span class="more-dots" aria-hidden="true">⋯</span></button></div><div class="wd-body"><section id="wdNow" class="wd-now" aria-label="지금 상태" hidden></section><div id="wdInbox" class="wd-inbox hidden" data-enter-save><textarea data-autogrow id="wdInboxText" rows="4" aria-label="기록 입력" placeholder="통화·회의·교섭 내용을 그냥 적으세요"></textarea><div class="wd-inbox-actions"><span id="wdInboxDayChip" class="wd-inbox-day"></span><div id="wdInboxState" class="status" role="status"></div><button id="wdInboxBig" class="secondary wd-inbox-big" type="button" aria-haspopup="dialog" aria-label="크게" title="큰 창에서 쓰기"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="wd-inbox-big-label">크게</span></button><div id="wdInboxClip" class="wd-inbox-clip"></div><button id="wdInboxSave" data-enter-save-submit class="primary" type="button">저장</button></div><div id="wdInboxDay" class="wd-inbox-day-panel" hidden></div><div id="wdInboxFiles" class="wd-inbox-files" hidden></div><div id="wdTimePhotos" class="wd-inbox-timephotos" hidden></div></div><section class="wd-sec" id="wdLog"><div class="wd-head"><div><h3>기록</h3></div></div><div id="wdUpdates"></div><div id="wdLogState" class="status" role="status" aria-live="polite"></div></section><section class="wd-sec wd-bargain" id="wdBargain" hidden></section><section class="wd-sec" id="wdTasks"><div class="wd-head"><div><h3>할 일 <span class="wd-count" data-wd-task-count hidden></span></h3></div><div class="wd-task-actions"><button id="wdTaskLink" class="wd-text-btn" type="button">기존 할 일 연결</button><button id="wdTaskAdd" class="wd-add-plus" type="button" aria-label="할 일 추가">+</button></div></div><div id="wdTaskBody" class="gt-linked gt-status"></div></section><section class="wd-sec" id="wdDocs"><div class="wd-head"><div><h3>자료 <span class="wd-count" data-wd-doc-count hidden></span></h3></div><div class="wd-task-actions"><button id="wdDocAdd" class="wd-add-plus" type="button" aria-label="자료 추가" data-wd-doc-add hidden>+</button></div></div><div id="wdDocKinds" class="doc-kind-pick" hidden></div><div id="wdDocBody" class="wd-doc-body"></div></section><section class="wd-sec" id="wdReports"><div class="wd-head"><div><h3>사업 보고 <span class="wd-count" data-wd-report-count hidden></span></h3></div><div class="wd-task-actions"><button id="wdReportLink" class="wd-text-btn" type="button">연결</button><button id="wdReportAdd" class="wd-add-plus" type="button" aria-label="사업 보고 추가">+</button></div></div><div id="wdReportBody" class="wd-doc-body"></div></section><section class="wd-sec"><details id="wdTime"><summary><div><h3>연도별 타임라인</h3><small>중요 일정만 기록. 반복 교섭·회의는 횟수로 통합</small></div></summary><div class="wd-right"><button id="wdAddTime" class="secondary" type="button">+ 일정</button></div><div id="wdTimeline"></div></details></section><section class="wd-sec" id="wdMoreSec"><div id="wdMore" class="wd-tabs-box"><div class="wd-tabs ds-seg" role="tablist" aria-label="조직 정보"><button type="button" role="tab" id="wdTab_people" class="wd-tab ds-seg-btn" data-wd-tab="people" aria-controls="wdPanel_people" aria-selected="true" tabindex="0">주요 인물<span class="wd-tab-n" data-wd-tab-count></span></button><button type="button" role="tab" id="wdTab_basic" class="wd-tab ds-seg-btn" data-wd-tab="basic" aria-controls="wdPanel_basic" aria-selected="false" tabindex="-1">기본 정보</button><button type="button" role="tab" id="wdTab_aff" class="wd-tab ds-seg-btn" data-wd-tab="aff" aria-controls="wdPanel_aff" aria-selected="false" tabindex="-1">소속</button><button type="button" role="tab" id="wdTab_recent" class="wd-tab ds-seg-btn" data-wd-tab="recent" aria-controls="wdPanel_recent" aria-selected="false" tabindex="-1">이전 요약</button></div><div role="tabpanel" id="wdPanel_people" class="wd-tabpanel" data-wd-panel="people" aria-labelledby="wdTab_people"><div id="wdPeople" class="okp"></div></div><div role="tabpanel" id="wdPanel_basic" class="wd-tabpanel" data-wd-panel="basic" aria-labelledby="wdTab_basic" hidden><div class="wd-sub" id="wdBasic"><div class="wd-head"><div><small>기본값은 읽기전용이며 필요할 때만 수정합니다.</small></div><button id="wdEditBasic" class="secondary" type="button">수정</button></div><div id="wdBasicView" class="wd-basic-view"></div><div id="wdBasicForm" class="hidden" data-enter-save><div class="two-col"><label>조직 명칭<input id="wdName"></label><label>조직 유형<input id="wdType"></label><label>다른 이름(보고서 표기 등)<input id="wdAliases" placeholder="쉼표로 구분"></label><label>대표자명<input id="wdRep"></label><label>대표자 연락처<input id="wdContact"></label><label>총조합원수<input id="wdMembers" type="number" min="0"></label></div><label>설명<textarea data-autogrow id="wdDescription" rows="3"></textarea></label><div class="wd-basic-actions"><button id="wdCancelBasic" class="ghost" type="button">취소</button><button id="wdSave" data-enter-save-submit class="primary" type="button">저장</button></div></div><div class="wd-updated">정보 최종 수정 <b id="wdUpdated">-</b></div></div></div><div role="tabpanel" id="wdPanel_aff" class="wd-tabpanel" data-wd-panel="aff" aria-labelledby="wdTab_aff" hidden><div class="wd-sub"><div class="wd-head"><div><h4>협의회·사업단</h4></div><button id="wdAffManage" class="secondary" type="button">소속 관리</button></div><div id="wdAffChips" class="wd-aff-chips"></div></div></div><div role="tabpanel" id="wdPanel_recent" class="wd-tabpanel" data-wd-panel="recent" aria-labelledby="wdTab_recent" hidden><div class="wd-sub" id="wdRecent"><div class="wd-head"><div><small>이전 요약·메모입니다. 읽기 전용이며 메모는 삭제만 할 수 있습니다.</small></div></div><div id="wdOldSummary"></div><div id="wdItems"></div></div><div class="wd-sub" id="wdReportSlot"></div></div></div></section></div><div id="wdState" class="status"></div></div></div><div id="wdAffModal" class="modal hidden"><div class="modal-card small-card"><div class="modal-head"><div><h2>협의회·사업단 소속</h2></div><button class="icon-btn" data-wd-close="wdAffModal">×</button></div><div id="wdAffChoices"></div><div class="wd-aff-create" data-enter-save><select id="wdAffNewKind"><option value="council">협의회</option><option value="taskforce">사업단</option></select><input id="wdAffNewName" type="text" maxlength="100" placeholder="새 협의회·사업단 이름"><button id="wdAffCreate" data-enter-save-submit class="secondary" type="button">추가</button></div><div class="modal-action-footer"><div id="wdAffStatus" class="status"></div><button id="wdAffSave" class="primary wide" type="button">소속 저장</button></div></div></div><div id="wdTimeModal" class="modal hidden" data-enter-save><div class="modal-card small-card"><div class="modal-head"><h2 id="wdTimeTitle">타임라인 추가</h2><button class="icon-btn" data-wd-close="wdTimeModal">×</button></div><div class="two-col"><label>연도<input id="wdTimeYear" type="number" min="2000" max="2100"></label><label>날짜<input id="wdTimeDate" type="date"></label></div><div class="two-col"><label>구분<select id="wdTimeCat"><option>협약체결</option><option>집회</option><option>교섭</option><option>회의</option><option>교육</option><option>파업</option><option>기타</option></select></label><label>반복 횟수<input id="wdTimeCount" type="number" min="1" value="1"></label></div><label>제목<input id="wdTimeName"></label><label>설명<textarea data-autogrow id="wdTimeBody" rows="4"></textarea></label><div class="modal-action-footer"><button id="wdTimeSave" data-enter-save-submit class="primary wide">저장</button></div></div></div>`))}
// 한 번 연 조직의 읽은 답을 이 탭 메모리에 둔다(기기 저장 없음). 다시 열면 그것으로 곧바로 그리고 뒤에서 새로 읽어, 달라졌을 때만 다시 그린다.
// 무엇이든 저장되면 모두 버린다(옛 기록이 다시 보이지 않게). POST로 가는 읽기(연결·드라이브 목록·사진 주소 등)와 AI 부탁·화면 기억 저장은 저장이 아니다(seen-cache.mjs isWrite)
// — 다른 화면을 미리 여는 읽기 하나에 미리 받아 둔 상세가 버려지지 않게.
const wdSeen=new Map(),WD_SEEN_MAX=40;let wdSeenRun=0;
const wdSeenKey=id=>`${wdUser?.id||''}|${wdWorkspace||''}|${id}`;
function wdForget(){wdSeen.clear();wdSeenRun++}
window.addEventListener('kptu:api-saved',e=>{if(isWrite(e.detail?.path)&&!/\/functions\/v1\/weather-feed|\/rpc\/app_(view_prefs|profile)/.test(e.detail?.path||''))wdForget()});
window.addEventListener('kptu:session-changed',wdForget);
function wdTake(id,[o,i,t,a,tags,aff,up,links,docs,bargain,nowRow],linkRun){wdBargain=bargain;wdNowRow=nowRow;const org=o?.[0];if(org?.id!==id)throw new Error(word('조직 정보를 찾지 못했어요.'));wdOrg=org;if(linkRun===wdLinkRun){wdLinks=links.rows||[];wdLinkError=!!links.error}wdDocsRun++;wdDocs=docs.rows||[];wdNotes=docs.notes||[];wdDocsError=!!docs.error;wdOrg.canEdit=['owner','admin'].includes(wdRole)||wdOrg.created_by===wdUser.id||!!a?.length;wdItems=i||[];wdTimeline=t||[];wdTags=tags||[];wdAffiliations=aff||[];wdUpdates=up||[];wdRender()}
function wdShowSeen(id){const text=wdSeen.get(wdSeenKey(id));if(!text)return '';try{wdTake(id,JSON.parse(text),wdLinkRun);return text}catch(e){console.warn('org seen',e?.name||'Error');wdSeen.delete(wdSeenKey(id));return ''}}
// shown: 이미 그려 둔 답(wdShowSeen). 새 답이 그것과 같고 그사이 바꾼 것이 없으면 다시 그리지 않는다.
// 상세 첫 읽기 한 벌(서로 기다리지 않고 함께 보냄) → 답과 그 글. 실패한 칸이 없으면 이 탭 메모리(wdSeen)에 둔다.
async function wdRead(id){const seenRun=wdSeenRun,key=wdSeenKey(id);const got=await Promise.all([wdApi(`/rest/v1/app_suborganizations?id=eq.${id}&workspace_id=eq.${wdWorkspace}&select=id,name,aliases,description,organization_type,representative_name,contact,member_count,recent_month_summary,year_summary,created_by,updated_at&limit=1`),wdApi(`/rest/v1/app_suborganization_status_items?organization_id=eq.${id}&select=*&order=updated_at.desc,created_at.desc`),wdApi(`/rest/v1/app_suborganization_timeline?organization_id=eq.${id}&select=*&order=event_year.desc,event_date.desc.nullslast,sort_order.asc`),wdApi(`/rest/v1/app_suborganization_assignees?organization_id=eq.${id}&user_id=eq.${wdUser.id}&select=user_id&limit=1`),wdApi(`/rest/v1/app_org_affiliation_tags?workspace_id=eq.${wdWorkspace}&active=eq.true&select=id,name,kind,created_by&order=kind.asc,name.asc`),wdApi(`/rest/v1/app_suborganization_affiliations?organization_id=eq.${id}&select=tag_id,created_at`),wdReadUpdates(id),readLinkRecords({kind:'organization',targetIds:[id],noteKinds:['basket','note'],withFiles:true},wdRecordRt).then(rows=>({rows}),()=>({error:true})),wdReadPlace(id).then(r=>({rows:r.docs,notes:r.notes}),()=>({error:true})),readBargainCases({rt:wdRt,workspaceId:wdWorkspace,orgId:id}),readNowRow(wdRt,id)]);const text=JSON.stringify(got);if(seenRun===wdSeenRun&&!got[7]?.error&&!got[8]?.error&&!got[9]?.error&&!got[10]?.error){wdSeen.delete(key);wdSeen.set(key,text);if(wdSeen.size>WD_SEEN_MAX)wdSeen.delete(wdSeen.keys().next().value)}return {got,text,seenRun}}
// 미리 열기(open-ahead.mjs firstReads): 들어오면 오른쪽에 저절로 열 조직(wdOpenFirst와 같은 고르기)의 답을 미리 받아 둔다. 그리지 않는다 — 들어올 때 wdShowSeen이 바로 그리고 뒤에서 새로 읽는다.
async function wdAhead(){if(wdTargetId||wdPlaced||!wdUser&&!(await wdCtx()))return;const id=wdFirstId();if(id&&!wdSeen.has(wdSeenKey(id)))await wdRead(id)}
async function wdLoad(id,epoch=wdEpoch,shown=''){const linkRun=wdLinkRun;const {got,text,seenRun}=await wdRead(id);if(!wdCurrent(id,epoch))return false;/* 그려 둔 것과 같거나 그 위에서 고치는 중이면 다시 그리지 않는다 */if(!(shown&&(shown===text&&seenRun===wdSeenRun||wdUnsaved({inbox:false}).length)))wdTake(id,got,linkRun);wdFlushLinks();return true}
function wdRenderAff(){const box=document.querySelector('#wdAffChips');if(!box)return;const ids=new Set(wdAffiliations.map(x=>x.tag_id));const selected=wdTags.filter(x=>ids.has(x.id));box.innerHTML=selected.length?selected.map(x=>`<span class="wd-aff-chip ${x.kind==='taskforce'?'taskforce':''}">${wdE(x.name)}</span>`).join(''):'<span class="updated">소속 협의회·사업단 없음</span>'}
function wdRenderBasicView(){const box=document.querySelector('#wdBasicView');if(!box)return;const aliases=(wdOrg.aliases||[]).join(', ')||'없음';box.innerHTML=word`<dl class="wd-basic-grid"><div><dt>조직 명칭</dt><dd>${wdE(wdOrg.name||'-')}</dd></div><div><dt>조직 유형</dt><dd>${wdE(wdOrg.organization_type||'미분류')}</dd></div><div><dt>대표자</dt><dd>${wdE(wdOrg.representative_name||'미입력')}</dd></div><div><dt>조합원수</dt><dd>${wdOrg.member_count==null?'미입력':Number(wdOrg.member_count).toLocaleString('ko-KR')+'명'}</dd></div><div><dt>대표자 연락처</dt><dd>${wdE(wdOrg.contact||'미입력')}</dd></div><div><dt>다른 이름(보고서 표기 등)</dt><dd>${wdE(aliases)}</dd></div><div class="wide"><dt>설명</dt><dd>${wdE(wdOrg.description||'미입력')}</dd></div></dl>`}
// 이슈 4877번: 수정 칸(기본 정보·기록 줄)이 열려 있으면 뒤로가기는 그 칸만 닫고 조직 창은 그대로 둔다(edit-back.js 한 겹).
const wdBasicBack=createInlineEditBack({editing:()=>!!wdTargetId&&document.querySelector('#wdBasicForm')?.classList.contains('hidden')===false,dirty:()=>wdBasicDirty(),end:()=>wdSetBasicEditing(false)});
const wdUpBack=createInlineEditBack({editing:()=>wdUpForms().length>0,busy:()=>wdUpForms().some(f=>f.dataset.busy==='1'),dirty:()=>wdUpDirty(),end:()=>wdUpForms().forEach(f=>wdUpEditEnd(f))});
function wdSetBasicEditing(on){if(on&&wdOrg?.canEdit)wdSaveNewEditor('basic');else if(!on){wdBasicSequence++;wdBasicEditor=null}const form=document.querySelector('#wdBasicForm'),view=document.querySelector('#wdBasicView'),edit=document.querySelector('#wdEditBasic');form?.classList.toggle('hidden',!on);view?.classList.toggle('hidden',on);if(edit)edit.classList.toggle('hidden',on||!wdOrg?.canEdit);if(on)document.querySelector('#wdName')?.focus();wdBasicBack.sync()}
// ORGNOW ④: '지금' 문단. 근거 번호 → 그 기록(조직 기록은 기록 창, 연결 노트는 연결 기록 창). 못 찾으면 번호를 그리지 않는다(canOpen).
const wdNowRecord=(kind,id)=>kind==='org_update'?wdUpdates.find(u=>u.id===id):kind==='note'?wdLinks.find(l=>l.note_id===id):null;
function wdNowOpen(kind,id,trigger){const x=wdNowRecord(kind,id);if(!x||!wdOrg)return false;if(kind==='org_update')return wdRecordMemo(id,trigger);return openLinkMemo(x,{place:wdOrg.name,trigger,openRecordSheet})}
const wdNowSig=()=>recordsSig(wdUpdates,wdLinks);
function wdPaintNow(can){if(!wdOrg)return;paintNow({host:document.querySelector('#wdNow'),orgId:wdOrg.id,workspaceId:wdWorkspace,canEdit:!!can,rt:wdRt,now:wdNowRow,sig:wdNowSig(),canOpen:(k,i)=>!!wdNowRecord(k,i),openEvidence:wdNowOpen})}
// ORGNOW ④ Q4: 옛 '이전 요약' 두 칸이 모두 비면 두 칸을 그리지 않는다(탭 이름·메모 목록은 그대로). 손으로 넣었던 옛 글이 하나라도 있으면 그대로 둘 다.
function wdPaintOldSummary(){const box=document.querySelector('#wdOldSummary');if(!box)return;box.innerHTML=hasOldSummary(wdOrg)?`<div class="wd-summary-grid"><article class="wd-summary-card"><span>최근 1달</span><p id="wdMonthSummary">${wdE(wdOrg.recent_month_summary||'없음')}</p></article><article class="wd-summary-card"><span>올해 요약</span><p id="wdYearSummary">${wdE(wdOrg.year_summary||'없음')}</p></article></div>`:''}
function wdRender(){if(wdOrg?.id!==wdTargetId)return;wdWaiting(false);if(wdReportsFor!==wdOrg.id)void wdLoadReports();else wdPaintReports();document.querySelector('#wdModal').dataset.orgId=wdOrg.id;const can=wdOrg.canEdit,keepBasic=wdBasicDirty()/* 뒤에서 온 다시 읽기가 쓰던 기본 정보를 지우지 않게 */;if(wdInboxFor===wdOrg.id)wdInboxName=wdOrg.name||'';document.querySelector('#wdTitle').textContent=wdOrg.name;if(!keepBasic){document.querySelector('#wdName').value=wdOrg.name||'';document.querySelector('#wdType').value=wdOrg.organization_type||'';document.querySelector('#wdAliases').value=(wdOrg.aliases||[]).join(', ');document.querySelector('#wdDescription').value=wdOrg.description||'';document.querySelector('#wdRep').value=wdOrg.representative_name||'';document.querySelector('#wdContact').value=wdOrg.contact||'';document.querySelector('#wdMembers').value=wdOrg.member_count??''}wdPaintOldSummary();document.querySelector('#wdUpdated').textContent=wdOrg.updated_at?formatSeoulTime(wdOrg.updated_at,{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'}):'-';['wdInbox','wdTaskAdd','wdTaskLink','wdReportLink','wdReportAdd','wdEditBasic','wdAffManage','wdAddTime'].forEach(x=>document.querySelector('#'+x)?.classList.toggle('hidden',!can));wdAttach?.render();wdTimePhotos?.refresh?.();if(keepBasic)document.querySelector('#wdEditBasic')?.classList.add('hidden');else wdSetBasicEditing(false);wdRenderBasicView();wdRenderAff();wdRenderUpdates();wdRenderDocs();wdPaintBargain();wdRenderItems();paintStageLine({host:document.querySelector('#wdStage'),orgId:wdOrg.id,orgName:wdOrg.name,workspaceId:wdWorkspace,canEdit:can,rt:wdRt});wdPaintNow(can);paintKeyPeople({host:document.querySelector('#wdPeople'),orgId:wdOrg.id,orgName:wdOrg.name,workspaceId:wdWorkspace,canEdit:can,rt:wdRt});wdTab(wdTabKey);const by={};wdTimeline.forEach(x=>(by[x.event_year]??=[]).push(x));document.querySelector('#wdTimeline').innerHTML=wdTimeline.length?Object.keys(by).sort((a,b)=>b-a).map(y=>`<div class="wd-year">${y}년</div>${by[y].map(x=>`<div class="wd-time" data-wd-time="${wdE(x.id)}"><small>${wdE(x.event_date||x.event_year)}<br>${wdE(x.category)}</small><div><b>${wdE(x.title)}${x.occurrence_count>1?`<span class="wd-count">${x.occurrence_count}차례</span>`:''}</b>${x.summary?`<p>${wdE(x.summary)}</p>`:''}</div>${can?`<div class="wd-actions"><button data-wd-time-edit="${x.id}">수정</button><button class="wd-danger" data-wd-time-del="${x.id}">삭제</button></div>`:''}</div>`).join('')}`).join(''):emptyHtml();window.dispatchEvent(new CustomEvent('kptu:workplace-detail-rendered',{detail:{id:wdOrg.id,name:wdOrg.name}}));wdPaintWhere();wdPaintOrgMore()}
// ORG-목록줄메뉴없음(S71-08, 2026-11-26 사용자 '필요하면 각 조직 눌러서 들어가서 수정 삭제 등 할게'): 목록 줄 ⋯를 지우고, 그 조직 메뉴
// ([이름 바꾸기]·[담당 조직에서 제외]/[담당 조직으로 추가]·[삭제])는 상세 맨 위 쟁의 단계 줄 오른쪽 ⋯ 하나에서 연다. 메뉴 주인은 조직 목록(suborganizations.js
// KPTUOrgMenu) — 같은 메뉴를 다시 만들지 않는다. 목록이 아직 없는 화면(다른 화면 위에서 연 상세)이나 목록이 모르는 조직이면 ⋯를 그리지 않는다.
function wdPaintOrgMore(){const b=document.querySelector('#wdOrgMore');if(!b)return;const ok=!!wdOrg&&wdOrg.id===wdTargetId&&!!window.KPTUOrgMenu?.has?.(wdOrg.id);b.hidden=!ok;if(ok)b.setAttribute('aria-label',`${wdOrg.name} 메뉴`)}
function wdOrgMoreClick(e){const b=e.target.closest?.('#wdOrgMore');if(!b)return;e.preventDefault();if(!wdOrg||!window.KPTUOrgMenu?.has?.(wdOrg.id)){wdPaintOrgMore();return}void window.KPTUOrgMenu.open(b,wdOrg.id)}
// 메뉴에서 이름을 바꾸면(조직 목록 이름 바꾸기 창) 열린 상세의 제목·기본 정보도 같은 이름으로. 지우면 그 상세를 닫는다(closeGone).
function wdOnOrgRenamed(e){const {id,name}=e.detail||{};if(!id||!name||wdOrg?.id!==id)return;wdOrg.name=name;document.querySelector('#wdTitle').textContent=name;if(document.querySelector('#wdBasicForm')?.classList.contains('hidden'))document.querySelector('#wdName').value=name;wdRenderBasicView();wdPaintWhere();wdPaintOrgMore()}
function wdCloseGone(id){if(!id)return;wdInboxLost.delete(id);if(wdTargetId===id)wdClose(true);else if(wdInboxFor===id)wdInboxClear()}
// RECORD-한줄: 조직 기록 줄 = 한 줄(record-oneline.mjs). 한 줄이 원문과 다르면 [펼치기]가 원문을 그대로(마크다운이면 정리해서) 보인다. 원문은 바꾸지 않는다.
function wdRecordText(raw,saved=null){const line=recordOneLine({raw_text:raw,one_line:saved}),md=markdownSource(raw);if(!line||line===String(raw??'').replace(/\s+/g,' ').trim())return `<p class="kptu-clamp"${md?` data-md-raw="${wdE(md)}"`:''}>${wdE(recordLines(raw))}</p>`;return `<p class="kptu-clamp wd-one" data-oneline="1"${md?` data-md-raw="${wdE(md)}"`:` data-written-raw="${wdE(writtenText(raw))}"`}>${wdE(line)}</p>`}
// ORG-기록하나로 O-5(설계 record-one.md 4절): 조직 기록은 '날짜 | 기록' 한 표. 날짜 칸 = 기록 날짜(기간이면 시작~끝), 최근 10줄 + 그 앞은 '지난 기록 n'(펼침 상태는
// 이 조직을 연 동안만 메모리). RECORD-기록하나로(S71-71): ⋯ = [수정][메모][삭제](recordMenuHtml 한 곳) — 통화·텔레그램·소식·업데이트에서 온 기록도 같고,
// 출처 글을 다시 펼치는 길은 없다(기록이 된 글은 그냥 기록).
let wdOlderOpen='';
function wdLogRow(x,can){return `<div class="wd-row wd-log-row" data-wd-up="${wdE(x.id)}"><div class="wd-rowtop"><span class="wd-log-day">${wdE(dayCell(x))}</span><div class="wd-log-main">${hasDoc(x)?`<div class="wd-doc" data-rec-doc="${wdE(x.id)}"></div>`:wdRecordText(x.raw_text,x.one_line)}${x.detail_text?`<p class="wd-log-detail"><b>상세:</b> ${wdE(recordLines(x.detail_text))}</p>`:''}</div>${can?`<button type="button" class="wd-up-more" data-wd-up-menu="${wdE(x.id)}" aria-label="기록 메뉴" aria-haspopup="true" aria-expanded="false" aria-controls="wdUpMenu"><span class="more-dots" aria-hidden="true">⋯</span></button>`:''}</div></div>`}
// MENU-자리나머지: 기록 ⋯·잊지 말기 기록 ⋯ 메뉴를 연 채 기록 칸이 다시 그려져도(다시 읽기·첨부 이름 바뀜) 열린 메뉴는 같은 기록의 새 ⋯에 붙고, 없어지면 닫힌다(공용 keepMenus).
let wdUpMenu=null; // 기록 ⋯ 메뉴(처음 열 때 만든다)
const wdKeepMenus=paint=>keepMenus([wdUpMenu,linkMenuFollower],{attrs:['data-wd-up-menu','data-basket-link-menu'],root:document.querySelector('#wdUpdates')||document},paint);
function wdRenderUpdates(){return wdKeepMenus(wdRenderUpdatesNow)}
// S70-65 UI-밀기메뉴통일(사용자 11/26 08:16 '조직 관리 기록 = [수정][삭제] 두 칸'): 폰 기록 줄을 왼쪽으로 밀면 [수정][삭제] — 기록 ⋯ [수정]·[삭제]와 같은 길
// (수정 = 그 줄 자리 고쳐 쓰기 칸, 삭제 = 지금처럼 한 번 묻고 지움). 끝까지 밀어도 칸만. 고칠 수 있는 담당조직·고쳐 쓰는 중이 아닐 때만. 기록에는 여러 개 고르기가 없어 오른쪽 밀기는 없다.
// 잊지 말기·업데이트·노트에서 연결된 줄(data-basket-link)도 같은 두 칸: [수정] = 그 줄 ⋯ [수정](글), [삭제] = ⋯ [삭제](이 기록만, 되돌리기 알림 — 원문은 그대로).
function wdBindSwipe(box){bindRowSwipe(box,{row:'[data-wd-up],[data-basket-link]',enabled:()=>!!wdOrg?.canEdit&&!wdUpEditing(box)&&!box.querySelector('[data-link-summary-form]'),
  actions:el=>{if(el.dataset.basketLink)return el.querySelector('[data-basket-link-menu]:not(:disabled)')?{start:null,end:[EDIT,DELETE]}:null;return wdUpdates.some(u=>u.id===el.dataset.wdUp)&&!el.querySelector('[data-wd-up-edit]')?{start:null,end:[EDIT,DELETE]}:null},
  run:(key,el)=>{if(!wdOrg?.canEdit)return;const link=el.dataset.basketLink;if(link){linkRowAction(box,key==='edit'?'edit':'delete',link);return}
    const id=el.dataset.wdUp;if(!wdUpdates.some(u=>u.id===id))return;if(key==='edit')wdUpEdit(id);else if(key==='delete')void wdDelUpdate(id,el.querySelector('[data-wd-up-menu]')||el)}})}
// RECATT-A(요청 4422번): 글 없이 파일만 넣은 기록은 올리기가 끝나야 서버에 기록이 생긴다. [넣기]를 누른 즉시 이 목록 맨 위에 '올리는 중' 줄을 그리고
// (update-places.js가 알리는 kptu:record-pending), 기록이 생기면 그 줄을 같은 자리에서 실제 줄로 바꾼다(같은 노트의 실제 줄이 목록에 있으면 이 줄은 그리지 않는다).
// 줄을 그리는 곳은 이 목록 그리기 하나이고, 올리기 막대·%·실패는 공용 올리기 표시(upload-progress.js)를 제자리에서 갱신할 뿐 다시 그리지 않는다.
let wdPend=[];
const wdPendShown=p=>p.orgId===wdTargetId&&!(p.batch.note_id&&wdLinks.some(l=>l.note_id===p.batch.note_id));
function wdPendHtml(){return wdPend.filter(wdPendShown).map(p=>`<div class="basket-link-record wd-pend" data-wd-pend="${wdE(p.key)}"><div class="basket-link-line"><span class="basket-link-day"><time>${wdE(dayCell({occurred_at:new Date(p.at).toISOString()}))}</time></span><div class="basket-link-main"><div class="basket-link-open"><p>${wdE(p.line)}</p></div><div class="wd-pend-state" data-wd-pend-state role="status"><span data-wd-pend-text></span></div></div></div></div>`).join('')}
function wdPaintPend(box=document.querySelector('#wdUpdates')){if(!box)return;for(const row of box.querySelectorAll('[data-wd-pend]')){const p=wdPend.find(x=>x.key===row.dataset.wdPend);if(!p)continue;const st=row.querySelector('[data-wd-pend-state]'),text=st.querySelector('[data-wd-pend-text]'),jobs=uploadJobs().filter(j=>p.files.includes(j.file)),failed=jobs.find(j=>j.phase==='failed'),open=jobs.filter(j=>j.phase==='sending'||j.phase==='finishing'||j.phase==='waiting'),cur=jobs.find(j=>j.phase==='sending'||j.phase==='finishing');
 text.textContent=failed?'못 올렸어요':open.length?`올리는 중${open.length>1?` ${open.length}개`:''}`:p.batch.note_id?'기록에 연결하는 중…':'올리는 중…';
 row.dataset.state=failed?'failed':'uploading';paintUploadLine(st,cur?.file||null);
 let again=st.querySelector('[data-wd-pend-retry]');const can=!!(failed&&failed.retry);if(can&&!again){again=document.createElement('button');again.type='button';again.className='row-act';again.dataset.wdPendRetry='1';again.textContent='다시';again.setAttribute('aria-label','못 올린 파일 다시 올리기');st.append(again)}else if(!can&&again)again.remove()}}
function wdPendRetry(event){const button=event.target.closest?.('[data-wd-pend-retry]');if(!button)return;const p=wdPend.find(x=>x.key===button.closest('[data-wd-pend]')?.dataset.wdPend),job=p&&uploadJobs().find(j=>p.files.includes(j.file)&&j.phase==='failed'&&j.retry);if(!job)return;const run=job.retry;job.cancel();void Promise.resolve().then(run).catch(()=>{})}
function wdPendStart(event){const d=event.detail||{},org=(d.places||[]).find(x=>x.kind==='organization');if(!org||!d.batch||!Array.isArray(d.files))return;wdPend=[...wdPend.filter(x=>x.key!==d.key),{key:d.key,orgId:org.id,batch:d.batch,files:d.files,line:d.line||fallbackFileLine(d.files),at:Date.now()}];if(org.id===wdTargetId&&wdOrg)wdRenderUpdates()}
async function wdPendEnd(event){const key=event.detail?.key,p=wdPend.find(x=>x.key===key);if(!p)return;const here=p.orgId===wdTargetId;if(here)await wdRefreshLinks();wdPend=wdPend.filter(x=>x!==p);if(here)wdRenderUpdates()}
function wdRenderUpdatesNow(){if(!wdRecordCurrent(wdTargetId))return;nowRecordsTouched(wdOrg.id,wdNowSig());const box=document.querySelector('#wdUpdates');if(!box)return;wdBindSwipe(box);if(wdLinkEditor?.hasDraft()||wdUpEditing(box))return;const can=!!wdOrg?.canEdit,pend=wdPendHtml(),rows=[...wdUpdates,...wdLinks].sort((a,b)=>(Date.parse(b.occurred_at)||0)-(Date.parse(a.occurred_at)||0)||String(a.type||'').localeCompare(String(b.type||''))||String(a.id).localeCompare(String(b.id)));const one=x=>x.type==='basket'?linkRecordHtml(x,{extra:recordFilesHtml(x)}):wdLogRow(x,can),{shown,older}=splitRecent(rows);box.innerHTML=pend+(rows.length?shown.map(one).join('')+(older.length?`<details class="wd-log-older" data-wd-log-older${wdOlderOpen===wdOrg.id?' open':''}><summary>지난 기록 ${older.length}</summary>${older.map(one).join('')}</details>`:''):pend?'':emptyHtml());wdPaintPend(box);if(wdLinkError)box.insertAdjacentHTML('beforeend','<div class="status error" role="status">잊지 말기 연결 기록을 불러오지 못했어요. <button type="button" data-wd-link-retry>다시</button></div>');fillDocViews(box,wdUpdates);paintRecordFiles(box,wdLinks,wdRt);bindRecordFiles(box,()=>wdLinks,{rt:wdRt,onError:wdToast});wdMountLinks();wdClampSync()}
// UI-기록줄균일(S70-85): 기록 줄 = 본문 두 줄 높이 고정 + 펼칠 것이 있는 줄만 ⋯ 아래 꺾쇠, 본문 글자를 누르면 그 자리에서 펴고 접기(text-clamp.js 공용).
// 본문 = 직접 쓴 기록의 첫 글(또는 문서 기록 .wd-doc)·연결 기록의 요약 줄. '상세:' 줄과 파일 이름 띠는 펼친 뒤에만 보인다.
const WD_FOLD={row:'[data-wd-up],[data-basket-link]',text:'.wd-log-main>:is(p,.wd-doc):first-child,[data-link-summary-text]',slot:row=>row.querySelector('.wd-rowtop,.basket-link-line'),extra:row=>!!row.querySelector('.wd-log-detail')};
function wdClampSync(){const box=document.querySelector('#wdUpdates');if(!box)return;bindRecordFold(box,WD_FOLD);syncRecordFold(box,WD_FOLD)}
// ORG-기록첨부이름반영(S60-14): 첨부 이름이 바뀌면(정리함이든 이 창의 띠든) 들고 있는 기록 줄(wdLinks)을 고치고 그 줄만 이 창이 다시 그린다(한 그리기 주인).
// [사진 n] 펼침은 그대로 두고, 요약을 고치는 중인 줄은 건드리지 않는다(저장·취소 뒤 다음 그리기에 반영).
function wdPatchLinks(ids){return wdKeepMenus(()=>wdPatchLinksNow(ids))}
function wdPatchLinksNow(ids){const box=document.querySelector('#wdUpdates');if(!box||!ids.length||!wdRecordCurrent(wdTargetId))return;let hit=false;for(const el of box.querySelectorAll('[data-basket-link]')){if(!ids.includes(el.dataset.basketLink)||el.querySelector('[data-link-summary-form]'))continue;const row=wdLinks.find(r=>r.id===el.dataset.basketLink);if(!row)continue;el.outerHTML=linkRecordHtml(row,{extra:recordFilesHtml(row,{open:recordPhotosOpen(el)})});hit=true}if(hit){paintRecordFiles(box,wdLinks,wdRt);wdClampSync()}}
function wdOnFileRenamed(e){if(e.detail?.drive_file_id)wdPatchLinks(renameInRecordRows(wdLinks,e.detail))}
function wdOnLinesRenamed(e){wdPatchLinks(applyRenamedLines(wdLinks,e.detail?.links))}
function wdMountLinks(){const host=document.querySelector('#wdUpdates'),id=wdTargetId,epoch=wdEpoch;if(!host||!id||wdLinkEditor||!wdRecordCurrent(id,epoch))return;wdLinkEditor=mountLinkSummaryEditor(host,{inlineBack:createInlineEditBack,openRecordSheet,addFiles:args=>import('./update-places.js').then(m=>m.addFilesToRecord(args,wdRecordRt)),getRecord:id=>wdLinks.find(row=>row.id===id),getName:()=>wdOrg?.name||'',onBig:field=>void wdBigSummary(field),isCurrent:()=>wdRecordCurrent(id,epoch),onUpdated:async row=>{if(!wdRecordCurrent(id,epoch))return;wdLinkRun++;const prev=wdLinks.find(old=>old.id===row.id);if(prev?.attachments&&!row.attachments)row={...row,attachments:prev.attachments};wdLinks=wdLinks.map(old=>old.id===row.id?row:old);const el=[...host.querySelectorAll('[data-basket-link]')].find(el=>el.dataset.basketLink===row.id);if(el){el.outerHTML=linkRecordHtml(row,{extra:recordFilesHtml(row)});paintRecordFiles(host,wdLinks,wdRt);wdClampSync()}}},wdRecordRt)}
async function wdRefreshLinks(){const id=wdTargetId,epoch=wdEpoch;if(!id)return;if(!wdRecordCurrent(id,epoch)){wdLinkPending=true;return}const run=++wdLinkRun;wdLinkPending=false;try{const rows=await readLinkRecords({kind:'organization',targetIds:[id],noteKinds:['basket','note'],withFiles:true},wdRecordRt);if(!wdRecordCurrent(id,epoch)||run!==wdLinkRun)return;wdLinks=rows;wdLinkError=false}catch{if(!wdRecordCurrent(id,epoch)||run!==wdLinkRun)return;wdLinkError=true}wdRenderUpdates()}

// UI-바구니첨부메모 PR 3 ⑨⑩: 이 조직에 붙은 자료(app_documents.organization_id). 프로젝트 상세의 [자료] 묶음과 같은 모양: 최근 5개 + "전체 N개 보기 ›".
// 파일은 자료실(Drive)에 하나뿐이고 여기는 붙어 있다는 표시만이다. 줄 ⋯ 의 [조직에서 빼기]는 붙임만 풀고 자료·파일은 그대로 둔다.
const WD_DOC_ROWS=5;
// WORKNOTE PR-4: 자료 칸 = 이 조직 자료 + 업무 메모 노트(확정 연결 + 조직 짝 폴더 거울 안). 둘을 다 받은 뒤 한 번에 그린다. 노트 읽기가 실패하면 노트 없이.
function wdReadPlace(id){return Promise.all([wdReadDocs(id),Promise.resolve().then(()=>readPlaceWorkNotes(wdApi,wdWorkspace,{organizationId:id})).catch(()=>[])]).then(([docs,notes])=>({docs,notes:Array.isArray(notes)?notes:[]}))}
function wdReadDocs(id){return readRecordPages(`/rest/v1/app_documents?organization_id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(wdWorkspace)}&select=id,title,file_name,mime_type,file_id,category,document_date,drive_url,created_at&order=document_date.desc.nullslast,created_at.desc,id.asc`,wdRecordRt,{size:LIGHT_PAGE})}
function wdDocRow(x,can){const fa={name:x.file_name||x.title||'',mime:x.mime_type||'',documentId:x.file_id?x.id:'',driveId:x.file_id||'',driveUrl:x.drive_url||''},title=x.title||x.file_name||'파일',href=httpUrl(x.drive_url),rn=can&&x.file_id&&x.file_name&&(title===x.file_name||title===splitFileName(x.file_name).base)?{target:'document',id:x.id,driveId:x.file_id,name:x.file_name}:null,main=`<b${renameHostAttrs(rn)}>${wdE(title)}</b><small>${docKindHtml(x)}${categoryTag(x.category)}${x.document_date?' '+wdE(x.document_date):''}</small>`;return `<div class="wd-doc-row" data-wd-doc="${wdE(x.id)}" data-fr-row>${href?`<a class="wd-doc-main" href="${wdE(href)}" target="_blank" rel="noopener noreferrer"${fileAttrs(fa,{press:true})}>${main}</a>`:`<div class="wd-doc-main">${main}</div>`}${can?wdDocMenu(x,fa,rn,title):''}</div>`}
const wdDocFile=x=>({name:x.file_name||x.title||'',mime:x.mime_type||'',documentId:x.file_id?x.id:'',driveId:x.file_id||'',driveUrl:x.drive_url||''});
function wdDocMenu(x,fa,rn,title){return word`<details class="wd-doc-more"><summary class="icon-btn" aria-label="자료 관리: ${wdE(title)}"><span class="more-dots" aria-hidden="true">⋯</span></summary><div class="wd-doc-panel" role="group" aria-label="자료 관리">${menuItemsHtml(fa,{attrs:fileAttrs(fa),attr:'data-fa-menu',rename:renameMenuAttrs(rn),remove:`data-wd-doc-remove="${wdE(x.id)}"`,removeAria:`${title} ${word('조직에서 빼기')}`})}</div></details>`} // V91-MU1 ②: 파일 줄 ⋯ 한 표(열기·내려받기·이름 바꾸기 — 빼기). ui-words-ok 읽는 이름(어디서 빼는지)
// LIB-사진숨김: [사진 n]을 켠 동안 사진 자료만 작은 그림 칸으로. 칸을 누르면 크게 보기(file-actions.js 공용 길), ⋯·우클릭·꾹 누르기는 자료 줄과 같은 메뉴.
function wdPhotoTiles(list,can){return photoTilesHtml(list,x=>{const fa=wdDocFile(x);return {attrs:fileAttrs(fa,{press:true}),menu:can?wdDocMenu(x,fa,null,x.title||x.file_name||'사진'):''}},{id:'wdDocPhotoTiles',label:word('이 조직 사진')})}
// LIB-조직프로젝트자료종류 → ORG-자료칩드롭다운: [자료] 위 종류는 고르기 상자 하나. 처음엔 [종류 전체]라 자료가 숨지 않고, 거르는 건 줄 보이기뿐이라
// 위의 자료 수·[전체 N개 보기]는 이 조직의 전체 자료(사진 포함) 기준 그대로다. 목록 건수는 줄로 보이는 자료(사진 뺌) 기준, 사진은 목록의 [사진 n](LIB-사진숨김: 고르면 작은 그림 칸).
// ORG-자료칩드롭다운(요청함 11/14): 종류 칩 줄 → [종류 전체 ▾] 고르기 상자 하나(category-chips.js renderKindPick, 프로젝트 상세와 같은 부품).
// 고른 값(wdDocKind: 'all'·'k:종류'·'s:소분류'·'photo')은 이 조직을 열어 둔 동안만, 다른 조직을 열면 '종류 전체'에서 시작(저장 안 함).
let wdDocKind=KIND_ALL,wdDocKindFor='';
const WD_NOTE_CLS={row:'wd-doc-row',main:'wd-doc-main',more:'wd-doc-more',panel:'wd-doc-panel'};
function wdPickDocKind(value){wdDocKind=value;wdRenderDocs()}
function wdRenderDocs(){
  const box=document.querySelector('#wdDocBody');if(!box||wdOrg?.id!==wdTargetId)return;
  if(wdDocKindFor!==wdOrg.id){wdDocKindFor=wdOrg.id;wdDocKind=KIND_ALL}
  const names=topDocumentCategories(),{rest,pictures}=splitPictures(wdDocs,isPictureDoc),kinds=document.querySelector('#wdDocKinds');
  if(kinds){kinds.hidden=wdDocsError||!wdDocs.length;if(!kinds.hidden)wdDocKind=renderKindPick(kinds,{names,docs:rest,photos:pictures.length,value:wdDocKind,controls:'wdDocBody',onPick:wdPickDocKind})}
  const pick=kindPickState(names,wdDocKind),wdDocPhotos=pick.photos&&pictures.length>0,hidden=hiddenCategories(names,pick.off,pick.sub);
  // WORKNOTE PR-4: 노트는 '종류 전체'일 때만 파일과 날짜로 섞어(최근 5개), 개수·[전체 N개]는 파일 + 노트.
  const can=!!wdOrg?.canEdit,kept=rest.filter(x=>!hidden.has(categoryOf(x.category))),shown=wdNotes.length&&wdDocKind===KIND_ALL?mixByDate(kept,wdNotes):kept,rows=shown.slice(0,WD_DOC_ROWS),total=wdDocs.length+wdNotes.length,count=document.querySelector('#wdDocs [data-wd-doc-count]');
  if(count){count.textContent=wdDocsError?'':total;count.hidden=wdDocsError}
  const add=document.querySelector('#wdDocAdd');if(add)add.hidden=!can;
  if(wdDocsError){box.innerHTML='<div class="status error" role="status">자료를 불러오지 못했어요. <button type="button" data-wd-doc-retry>다시</button></div>';return}
  box.innerHTML=(total?(wdDocPhotos?wdPhotoTiles(pictures,can):rows.length?`<div class="wd-doc-lines">${rows.map(x=>x.note?placeNoteRowHtml(x,wdE,WD_NOTE_CLS,{unlink:can&&!!x.linkId}):wdDocRow(x,can)).join('')}</div>`:rest.length?emptyHtml('선택한 종류 없음',{attrs:'data-wd-doc-nokind'}):'')+`<button type="button" class="wd-doc-all" data-wd-library>전체 ${total}개 보기 <span aria-hidden="true">›</span></button>`:'')+`<div class="status${wdDocNote.text?(wdDocNote.error?' error':' ok'):''}" data-wd-doc-state role="status">${wdE(wdDocNote.text)}</div>`;
  if(wdDocPhotos){hydrateLibraryThumbs(box);bindPhotoTileMenus(box)}
}
async function wdRefreshDocs(){const id=wdTargetId,epoch=wdEpoch;if(!id||!wdRecordCurrent(id,epoch))return;const run=++wdDocsRun;try{const r=await wdReadPlace(id);if(!wdRecordCurrent(id,epoch)||run!==wdDocsRun)return;wdDocs=r.docs;wdNotes=r.notes;wdDocsError=false}catch{if(!wdRecordCurrent(id,epoch)||run!==wdDocsRun)return;wdDocsError=true}wdRenderDocs()}
async function wdRemoveDoc(docId,btn){
  const orgId=wdOrg?.id;if(!wdOrg?.canEdit||!docId||wdDocBusy||!orgId)return;
  if(!(await askConfirm(btn||document.activeElement,{text:word('이 담당조직에서 자료를 뺄까요?'),note:word('자료와 파일은 업무 자료에 그대로 있고, 이 조직에 붙은 표시만 풀려요.'),ok:'빼기'}))||wdDocBusy||wdOrg?.id!==orgId)return;
  const state=()=>document.querySelector('#wdDocBody [data-wd-doc-state]'),say=(text,error=false)=>{wdDocNote={text,error};const el=state();if(el){el.textContent=text;el.className='status'+(error?' error':' ok')}};
  wdDocBusy=true;if(btn)btn.disabled=true;
  try{
    const rows=await wdApi(`/rest/v1/app_documents?id=eq.${encodeURIComponent(docId)}&workspace_id=eq.${encodeURIComponent(wdWorkspace)}&organization_id=eq.${encodeURIComponent(orgId)}&select=id,organization_id`,{method:'PATCH',body:{organization_id:null,updated_at:new Date().toISOString()},prefer:'return=representation'});
    if(!Array.isArray(rows)||rows.length!==1||rows[0]?.id!==docId||rows[0]?.organization_id!==null)throw new Error(word('조직에서 뺀 결과를 확인하지 못했어요. 업무 자료에서 확인해 주세요.'));
    if(wdOrg?.id!==orgId)return;
    wdDocs=wdDocs.filter(x=>x.id!==docId);wdRenderDocs();say(word('조직에서 뺐어요. 자료는 업무 자료에 그대로 있어요.'));
    window.dispatchEvent(new CustomEvent('kptu:documents-changed',{detail:{organization_id:orgId}}));
  }catch(e){if(wdOrg?.id===orgId){if(btn)btn.disabled=false;say(e.message||'자료를 빼지 못했어요. 아무것도 바뀌지 않았을 수 있어요. 업무 자료에서 확인해 주세요.',true)}}
  finally{wdDocBusy=false}
}
// ORG-자료올리기: 자료 줄의 [+]·끌어다 놓기는 프로젝트 상세의 자료 [+]와 같은 자료실 올리기 창을 연다(library-upload.js).
// 파일 올리기·AI 분류는 그 창이 하고, 올라온 자료는 이 조직에 바로 붙는다. 창을 열기 전에 자료실 화면 부품을 불러온다.
async function wdAddDoc(files=[]){
  const org=wdOrg;if(!org?.canEdit||!wdRecordCurrent(org.id))return;
  const loader=window.KPTUViewLoader;
  try{if(!loader?.load)throw new Error('no loader');if(!loader.isLoaded?.('library'))await loader.load('library')}catch{wdToast('업무 자료를 불러오지 못했어요.');return}
  if(!wdRecordCurrent(org.id)||wdOrg?.id!==org.id)return;
  if(!window.KPTULibrary?.startUploadForOrganization?.({id:org.id,name:org.name},files))wdToast('자료 업로드를 열지 못했어요. 잠시 후 다시 눌러 주세요.')
}
// S67-39(사용자 11/20 "자료 + 자료실에서 추가도 가능하게", 같은 종류 맞춤): 자료 칸 [+] = 사업 보고와 같은 작은 메뉴 [기기에서 올리기](위 올리기 창)·
// [자료실에서 선택](이미 있는 자료의 담당조직 칸만 채움, 다시 올리기 없음 — [조직에서 빼기]의 반대 길, report-library-pick.js).
async function wdOpenAddMenu(btn){
  const org=wdOrg;if(!org?.canEdit||!btn||!wdRecordCurrent(org.id))return;
  let pick;try{pick=await import('./report-library-pick.js')}catch{void wdAddDoc();return}
  if(wdOrg?.id!==org.id)return;
  pick.openAddMenu(btn,{device:()=>void wdAddDoc(),library:()=>void pick.pickFromLibrary(btn,{column:'organization_id',targetId:org.id,onPick:docs=>{if(wdOrg?.id!==org.id||!wdOrg?.canEdit)return;void pick.attachTo({column:'organization_id',id:org.id},docs.map(d=>d.id))}})});
}
function wdBindDocDrop(){bindPlaceNotes(document.querySelector('#wdDocBody'),{rt:wdRt,refresh:()=>wdRefreshDocs(),unlinkName:()=>wdOrg?.name||'',organizationId:()=>wdTargetId});const zone=document.querySelector('#wdDocs');if(zone)bindDropTarget(zone,files=>void wdAddDoc(files),()=>!!wdOrg?.canEdit&&wdRecordCurrent(wdTargetId))}
// UI-PC손맛묶음 ⑥(S56-52, 요청함 11/10 "파일 끌어놓기: 조직 보고 기록 칸"): PC에서 기록 표(#wdLog)에 파일을 놓으면 UX-먼저묻고뒤에처리대로
// 놓자마자 '○○ 기록으로 남길까요? [취소][기록 남기기]'를 묻고, 고른 뒤에는 사업 보고 결과 칸 놓기와 같은 뒤처리 줄(meeting-drop-queue.mjs)이
// 파일마다 기록 한 줄을 남긴다. 저장 길은 새로 만들지 않고 기록 입력칸 첨부(ORG-기록첨부)와 같은 saveUpdateWithFiles —
// 파일은 Drive에 올라가 이 조직 기록으로 연결되고 이 조직 자료에도 들어가며, 글이 없으니 기록 줄은 서버 AI 한 줄(못 하면 '그림 1장 · 이름').
// 일은 놓은 그 조직 id·그 로그인으로 하므로 다른 조직·다른 화면으로 옮겨도 끝까지 하고, 처리 중에 또 놓으면 줄 끝에 선다. 실패는 알림 [다시].
let wdLogQ=null,wdLogAsk=Promise.resolve();
const wdLogBatches=new Map(); // 파일 → 그 파일의 올리기 묶음([다시] 때 이미 올라간 파일을 다시 올리지 않게, 결과를 모르면 막힌 채로 둔다)
function wdLogState(t,text='',cls='status'){if(wdOrg?.id!==t.id)return;const st=document.querySelector('#wdLogState');if(st){st.textContent=text;st.className=cls}}
async function wdLogSave(t,file){
  const same=()=>wdRt.session.read()?.user?.id===t.owner;
  if(!same())throw new Error('로그인이 바뀌어 기록을 남기지 않았어요.');
  const [{saveUpdateWithFiles},{createUploadBatch}]=await Promise.all([import('./update-places.js'),import('./basket-upload.js')]);
  let batch=wdLogBatches.get(file);
  if(!batch){batch=createUploadBatch();batch.entries.push({file,kind:'pending',label:'대기'});wdLogBatches.set(file,batch)}
  const r=await saveUpdateWithFiles({places:[{kind:'organization',id:t.id}],text:'',batch,isCurrent:same,sameOwner:same,fileRecord:true},wdRt);
  if(r?.linkError)throw new Error(r.linkError==='STALE'?'로그인이 바뀌어 기록을 남기지 않았어요.':'기록 연결을 확인하지 못했어요.');
  wdLogBatches.delete(file);
}
function wdLogReport(ev){
  const {job}=ev,t=job.meeting,again=()=>wdLogQueue().retry(job);
  if(ev.type==='queued'){wdLogState(t,ev.ahead?`앞서 놓은 파일 다음에 남겨요(${job.files.length}개).`:'');return}
  if(ev.type==='uploading'){wdLogState(t,`기록 남기는 중 ${ev.index}/${ev.total}`);return}
  if(ev.type==='blocked'){notify('로그인을 확인하지 못해 기록을 남기지 못했어요.',{error:true,actions:[{label:'다시',run:({close})=>{close();again()}}]});wdLogState(t,'');return}
  if(ev.type!=='done')return;
  const line=ev.failed?`${t.name}: 기록 ${ev.sent}개 남김 · ${ev.failed}개 못 남김`:`${t.name}: 파일 ${ev.sent}개를 기록으로 남겼어요`;
  notify(line,{error:!ev.sent,actions:ev.failed?[{label:'다시',run:({close})=>{close();again()}}]:[],record:false});
  wdLogState(t,ev.failed?line:'',ev.failed?'status error':'status');
}
function wdLogQueue(){
  return wdLogQ||=createDropQueue({
    ready:async()=>{try{if(typeof wdRt.session.ensure==='function'&&!(await wdRt.session.ensure()))return false;return !!wdRt.session.read()?.user?.id}catch{return false}},
    upload:wdLogSave,
    read:async()=>'',append:async()=>false, // 기록 칸 놓기는 본문 읽기가 없다(readFiles 늘 빈 목록)
    report:wdLogReport});
}
async function wdLogDrop(files){
  const org=wdOrg;if(!org?.canEdit||!wdRecordCurrent(wdTargetId)||!files?.length)return;
  const t={id:org.id,name:org.name||word('조직'),owner:wdUser?.id||''},anchor=document.querySelector('#wdLog');
  // 묻기는 한 번에 하나씩(앞 질문이 열려 있으면 그 뒤에), 묻는 데는 올리기를 기다리지 않는다.
  // UX-이미있는파일알림: 같은 이름·크기 파일이 내 작업공간에 있으면 먼저 묻는다(same-file.js 공용) — [올리지 않기]로 뺀 파일은 기록으로 묻지 않는다.
  const asked=wdLogAsk.then(async()=>{
    let keep=Array.from(files);
    try{const {screenSameFiles}=await import('./same-file.js');keep=(await screenSameFiles(keep,{anchor})).files}catch{}
    if(!keep.length)return null;
    return (await askConfirm(anchor,{text:`${t.name} 기록으로 남길까요?`,note:keep.map(f=>f.name).join(', '),ok:'기록 남기기',cancel:'취소'}))?keep:null;
  });
  wdLogAsk=asked.then(()=>{},()=>{});
  const keep=await asked.catch(()=>null);
  if(!keep?.length)return;
  wdLogQueue().add(t,keep);
}
function wdBindLogDrop(){const zone=document.querySelector('#wdLog');if(zone)bindDropTarget(zone,files=>void wdLogDrop(files),()=>!!wdOrg?.canEdit&&wdRecordCurrent(wdTargetId))}
// 전체 보기: 새 화면 없이 자료실을 이 조직으로 걸러 연다(프로젝트 상세와 같은 방식).
async function wdOpenLibrary(){
  const org=wdOrg;if(!org||!wdClose(false,{keepInbox:true}))return;
  const loader=window.KPTUViewLoader;
  try{if(!loader?.load)throw new Error('no loader');if(!loader.isLoaded?.('library'))await loader.load('library')}catch{wdToast('업무 자료를 불러오지 못했어요.');return}
  window.KPTULibrary?.showOrganization?.(org.id,org.name);window.KPTURouter?.go?.('library');
}
function wdRenderItems(){const box=document.querySelector('#wdItems');if(!box)return;const can=!!wdOrg?.canEdit;box.innerHTML=wdItems.length?wdItems.map(x=>`<div class="wd-row"><div class="wd-rowtop"><div><b>${wdE(x.title)}</b>${x.body?`<p>${wdE(x.body)}</p>`:''}<small>${x.updated_at?formatSeoulTime(x.updated_at,{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'}):''}</small></div>${can?`<div class="wd-actions"><button class="wd-danger" type="button" data-wd-memo-del="${wdE(x.id)}" aria-label="메모 삭제">삭제</button></div>`:''}</div></div>`).join(''):emptyHtml()}
// TRASH-조직기록 ②(이슈 3636번): 조직 기록·메모·타임라인 [삭제] = 휴지통으로(서버 삭제 가로채기) + '…휴지통으로 옮겼어요 · [되돌리기]'. 되돌리기가 있어 묻지 않는다(K1).
// 서버 길은 org-row-delete.js 하나(조직보고 창과 같음). 휴지통에서 확인된 뒤 'kptu:org-records-changed'로 이 창·조직보고 창이 다시 읽는다.
// 요청 3885(UI-바로반영): hide·show를 주면 줄을 곧바로 빼고 서버 일은 뒤에서(거절하면 다시 보임). 주지 않으면 그 줄 요소를 숨겼다 되살린다.
async function wdDelRow(kind,id,btn,{hide=null,show=null}={}){if(!wdOrg?.canEdit||!id||btn?.disabled)return false;const orgId=wdOrg.id;if(btn)btn.disabled=true;const row=btn?.closest('li,tr,.wd-log-row,[data-wd-row]');let r;try{r=await deleteOrgRowToTrash({kind,id,orgId,rt:wdRecordRt,anchor:btn||document.activeElement,notify:t=>wdToast(t),hide:hide||(()=>{if(row)row.hidden=true}),show:show||(()=>{if(row?.isConnected)row.hidden=false})})}catch(e){r={status:'failed',error:e}}if(btn?.isConnected)btn.disabled=false;if(r.status==='failed')wdToast(`삭제하지 못했어요. ${r.error?.message||r.error||''}`.trim());return r.status==='moved'&&wdOrg?.id===orgId}
async function wdDelUpdate(id,btn){const at=wdUpdates.findIndex(x=>x.id===id),keep=wdUpdates[at];if(await wdDelRow('update',id,btn,{hide:()=>{wdUpdates=wdUpdates.filter(x=>x.id!==id);btn?.closest('.wd-log-row')?.remove();wdRenderUpdates()},show:()=>{if(keep&&!wdUpdates.some(x=>x.id===id)){wdUpdates=[...wdUpdates.slice(0,at),keep,...wdUpdates.slice(at)];wdRenderUpdates()}}})){wdUpdates=wdUpdates.filter(x=>x.id!==id);btn?.closest('.wd-log-row')?.remove();wdRenderUpdates()}else if(btn?.isConnected&&btn.dataset.wdUpMenu)btn.focus({preventScroll:true})}
async function wdDelMemo(id,btn){const at=wdItems.findIndex(x=>x.id===id),keep=wdItems[at];if(await wdDelRow('memo',id,btn,{hide:()=>{wdItems=wdItems.filter(x=>x.id!==id);wdRenderItems()},show:()=>{if(keep&&!wdItems.some(x=>x.id===id)){wdItems=[...wdItems.slice(0,at),keep,...wdItems.slice(at)];wdRenderItems()}}})){wdItems=wdItems.filter(x=>x.id!==id);wdRenderItems()}}
// ORG-기록수정삭제: a record written here (app_suborganization_updates) has one ⋯ at its top right, like a basket-linked record
// (PR 773 anchored menu). [수정] edits the text in place in a multi-line box (Enter = new line, Ctrl/Cmd+Enter = save, [저장]·[취소]);
// [삭제] moves it to the trash with an undo notice (wdDelRow, no question — K1). The edit saves raw_text with an owner-RLS PATCH on the same table and row the record input
// writes (quick-save.js saveOrganizationUpdate → POST), limited to this organization; the legacy detail_text stays as it is.
const wdUpRow=id=>[...document.querySelectorAll('#wdUpdates [data-wd-up]')].find(el=>el.dataset.wdUp===id);
const wdUpForms=()=>[...document.querySelectorAll('#wdUpdates [data-wd-up-edit]')];
function wdUpEditing(box){return [...box.querySelectorAll('[data-wd-up-edit]')].some(f=>f.dataset.orgId===wdOrg?.id)}
function wdUpDirty(){return wdUpForms().some(f=>f.dataset.orgId===wdOrg?.id&&(f.querySelector('textarea')?.value!==f.dataset.original||!!wdUpDayFields.get(f)?.check().value))}
function wdUpEditClear(){wdUpForms().forEach(f=>f.remove());wdUpBack.sync();if(wdUpMenu?.active)wdUpMenu.close(()=>{},false)}
// ORG-입력칸⤢통일: the record edit box and the 요약 edit box keep no height-drag handle (resize:none, workplace-detail.css); ⤢ opens
// ED③ 기록 (설계 11.4 순서 5): ⤢ opens the new big window (record-window.js) in place of the old full-screen editor.
//  - A record's edit box (wdBigRecord): the window is this record's own save — letters and saved form in one PATCH (wdSaveRecord), then the
//    edit box closes. Closing without saving hands the letters back to the box. A record that has a saved form is edited only in the window.
//  - A basket link's summary box (wdBigSummary): the summary keeps letters only (결정 E), so the window hands the letters back to the box
//    and the box's own [저장] stays the only save (2000 letters, as the summary RPC). A box that has gone is never written.
const WD_BIG_SVG='<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const WD_SUMMARY_MAX=2000,WD_RECORD_MAX=20000;
async function wdLoadRecordWindow(){try{const [m]=await Promise.all([import('./record-window.js'),window.KPTUViewLoader?.prepare?.('basket')]);return m}catch{wdToast('큰 창을 열지 못했어요. 다시 눌러 주세요.');return null}}
async function wdBigSummary(field){
  if(!field||!field.isConnected||field.disabled||!wdOrg?.canEdit||bigWindowOpen())return;
  const orgId=wdOrg.id,same=()=>field.isConnected&&wdRecordCurrent(orgId),m=await wdLoadRecordWindow();
  if(!m||!same()||bigWindowOpen())return;
  m.openRecordEditWindow({text:field.value,title:'큰 창에서 수정',aria:'요약 저장',textOnly:true,limit:WD_SUMMARY_MAX,
    save:({text})=>{if(!same())return {ok:false,message:'요약 칸이 바뀌어 저장하지 못했어요.'};field.value=text;wdToast('요약 칸에 넣었어요. 칸의 [저장]을 눌러 저장하세요.');return {ok:true}},
    onClose:()=>{if(same())field.focus({preventScroll:true})}})}
async function wdBigRecord(form){
  if(!form||!form.isConnected||!wdOrg?.canEdit||bigWindowOpen())return;
  const id=form.dataset.wdUpEdit,orgId=form.dataset.orgId,input=form.querySelector('textarea'),x=wdUpdates.find(u=>u.id===id);
  if(!x||!input||orgId!==wdOrg.id||form.dataset.busy==='1')return;
  await wdOpenRecordWindow(x,{text:input.value,form,base:wdUpBases.get(form)||x,fieldOnClose:letters=>{input.value=letters;input.focus({preventScroll:true})}})}
// Opens the record's big window. form (optional): the inline edit box the window was opened from (closed after a save).
// base: 고치기를 시작할 때의 기록(뒤에서 목록이 새로 와도 이것과 견준다).
async function wdOpenRecordWindow(x,{text=x.raw_text??'',form=null,base=x,fieldOnClose=null}={}){
  const orgId=wdOrg.id,id=x.id,m=await wdLoadRecordWindow();
  if(!m||!wdRecordCurrent(orgId)||bigWindowOpen())return;
  const same=()=>wdRecordCurrent(orgId)&&(!form||form.isConnected);
  const shape={title:'큰 창에서 수정',aria:'기록 저장',limit:WD_RECORD_MAX},put=({value,text:letters,base:from})=>wdSaveRecord(id,orgId,{text:letters,value,base:from});
  // 저장 답이 오기 전에 창을 닫았는데 저장되지 않았으면 쓴 글을 들고 맨 위 줄로 알린다.
  const late=watchLate((input,r)=>keepLateEdit({name:word('조직 기록'),...input,base,changed:!!r.fresh,put,open:o=>m.openRecordEditWindow({...shape,...o}),done:()=>{if(wdOrg?.id!==orgId)return;if(form?.isConnected)wdUpEditEnd(form,false);else if(!wdUpEditing(document.querySelector('#wdUpdates')||document))wdRenderUpdates()}}));
  m.openRecordEditWindow({...shape,doc:hasDoc(base)?base.doc:null,text,backKeeps:!!fieldOnClose,
    save:input=>late.run(input,async()=>{const {value,text:letters}=input;
      if(!same())return {ok:false,message:'기록 화면이 바뀌어 저장하지 못했어요.'};
      if(!letters.trim())return {ok:false,message:'내용을 입력해 주세요.'};
      try{await saveAsking(from=>put({value,text:letters,base:from}),base,()=>document.querySelector('#edWindow [data-edw-save]'),()=>same()&&late.open);if(!same())return {ok:true};if(form?.isConnected)wdUpEditEnd(form,false);wdRenderUpdates();wdToast('기록을 수정했습니다.');return {ok:true}}
      catch(e){return {ok:false,fresh:e?.fresh,message:e?.message||'기록을 수정하지 못했어요. 다시 눌러 주세요.'}}}),
    onClose:({saved,text:letters})=>{late.closed();if(!same())return;if(!saved&&fieldOnClose)fieldOnClose(letters)}})}
// 앱 점검 03: 조직 기록 고치기 저장 한 곳(글 칸 [저장]·큰 창). 저장 직전 그 기록을 다시 읽어, 고치려는 칸(글·서식 / 날짜)이 고치기를 시작할 때(base)와 같을 때만
// 방금 읽은 판(updated_at)에 저장한다. AI 한 줄·다른 칸만 바뀐 것은 막지 않는다. updated_at도 함께 옮겨 AI 연결의 판 확인이 앱에서 고친 것을 알아본다.
// text를 안 주면 날짜(days)만 고친다. 바뀌었으면 code note_changed(error.fresh).
const wdDayKey=x=>[Date.parse(x?.occurred_at)||0,x?.end_day||'',x?.day_none===true].join('|');
async function wdPutRecord(id,orgId,{text,value=null,days=null,base}){
  const at=`/rest/v1/app_suborganization_updates?id=eq.${encodeURIComponent(id)}&organization_id=eq.${encodeURIComponent(orgId)}`,cols=colsOf(WD_UP_COLS,wdUpCols)+',updated_at';
  return saveIfSame({
    read:async()=>{const rows=await wdApi(`${at}&select=${cols}`,{singleFlight:false});return Array.isArray(rows)?rows.find(r=>r.id===id)||null:null},
    same:f=>(text===undefined||sameRecord(f,base,'raw_text')||sameRecord(f,{raw_text:text,doc:value},'raw_text'))&&(!days||wdDayKey(f)===wdDayKey(base)||wdDayKey(f)===wdDayKey({...base,...days})),
    write:async f=>{const rows=await wdApi(`${at}${versionGuard(f.updated_at)}${text!==undefined&&!f.doc?'&doc=is.null':''}&select=${cols}`,{method:'PATCH',body:{...(text===undefined?{}:{raw_text:text,...(value||f.doc?{doc:value}:{})}),...(days||{}),updated_at:new Date().toISOString()},prefer:'return=representation'});return Array.isArray(rows)?rows[0]||null:null}})}
async function wdSaveRecord(id,orgId,{text,value,base}){
  const row=await wdPutRecord(id,orgId,{text,value,base});
  if(wdOrg?.id===orgId)wdUpdates=wdUpdates.map(u=>u.id===id?{...u,...row,one_line:null}:u); // 원문이 바뀌면 DB가 AI 한 줄을 비운다 — 새로 부탁
  void import('./record-one-line-ai.js').then(m=>m.requestRecordOneLine(id,row.raw_text)).catch(()=>{});
  return row}
// S69-95 NOTE-메모넓히기: 기록 ⋯ [메모] = 기록 창(record-sheet.js — 기록 글 그대로 + 노트와 같은 메모 칸). 메모가 있으면 [메모 n].
// 노트 › 메모 모아 보기에서 담당조직 메모 줄을 누르면(memo-open.js) 그 조직을 열고(wdOpenMemo) 같은 창으로 그 메모까지 내려간다.
function wdMemoLabel(id){const n=memosNow().filter(m=>m.target_type==='org_record'&&m.target_id===id).length;return n?`댓글 ${n}`:'댓글'}
function wdRecordMemo(id,trigger=null){const x=wdUpdates.find(u=>u.id===id);if(!x||!wdOrg)return false;const line=recordOneLine({raw_text:x.raw_text,one_line:x.one_line})||'기록';return openRecordSheet({row:{raw_text:String(x.raw_text??''),summary:null},title:'기록',meta:[wdOrg.name,dayCell(x)].filter(Boolean).join(' · '),trigger,history:true,memo:{type:'org_record',id:x.id,title:[wdOrg.name,line].filter(Boolean).join(' · ')}})}
// SEARCH-결과원문으로(S71-15): 전체 검색 결과(조직 기록·타임라인 한 줄)를 누르면 그 조직을 열고 그 기록 하나로 간다 — 접힌 '지난 기록'·타임라인을 펴고,
// 잘린 글은 [펼치기]와 같은 길로 펴고(한 줄 기록은 원문), 화면 가운데에 맞추고 찾은 낱말을 칠한다(found-mark.js). 기록이 없으면 false(조직은 열린 채).
async function wdOpenRecord(orgId,rec,find={}){await wdOpen(orgId);const has=()=>wdOrg?.id===orgId&&(rec?.kind==='timeline'?wdTimeline:wdUpdates).some(u=>u.id===rec?.id);for(let i=0;i<80&&!has();i++)await new Promise(r=>setTimeout(r,50));if(!has())return false;await new Promise(r=>requestAnimationFrame(()=>r()));let row;if(rec.kind==='timeline'){const d=document.querySelector('#wdTime');if(d)d.open=true;row=document.querySelector(`#wdTimeline [data-wd-time="${CSS.escape(rec.id)}"]`)}else{row=document.querySelector(`#wdUpdates [data-wd-up="${CSS.escape(rec.id)}"]`);const older=row?.closest('[data-wd-log-older]');if(older){older.open=true;wdOlderOpen=orgId}wdClampSync();row?.querySelectorAll('[data-rec-fold][aria-expanded="false"]').forEach(b=>b.click())}if(!row)return false;await new Promise(r=>requestAnimationFrame(()=>r()));row.scrollIntoView({block:'center'});markFound(row,find.words||[],{also:find.also||[]});return true}
async function wdOpenMemo(orgId,recordId){await wdOpen(orgId);for(let i=0;i<80&&!(wdOrg?.id===orgId&&wdUpdates.some(u=>u.id===recordId));i++)await new Promise(r=>setTimeout(r,50));if(wdOrg?.id!==orgId||!wdUpdates.some(u=>u.id===recordId))return false;const row=document.querySelector(`#wdUpdates [data-wd-up="${CSS.escape(recordId)}"]`);row?.closest('details')?.setAttribute('open','');row?.scrollIntoView({block:'center'});return wdRecordMemo(recordId,row?.querySelector('[data-wd-up-menu]')||null)}
function wdUpMenuInstall(){if(wdUpMenu)return wdUpMenu;wdUpMenu=createAnchoredMenu({id:'wdUpMenu',className:'basket-link-menu wd-up-menu',label:'기록 관리',historyKey:'kptuWdUpMenu',parent:document.querySelector('#wdModal')||document.body,
  key:t=>t.dataset.wdUpMenu,canOpen:t=>!!wdOrg?.canEdit&&!t.disabled&&!t.closest('[data-wd-up]')?.querySelector('[data-wd-up-edit]'),
  render:id=>recordMenuHtml('wd-up-action',{memo:wdMemoLabel(id)}),
  onAction:(button,active)=>{const id=active.id,a=button.dataset.wdUpAction;if(a==='edit')wdUpEdit(id);else if(a==='memo')wdRecordMemo(id,active.trigger);else if(a==='delete')void wdDelUpdate(id,active.trigger)}});return wdUpMenu}
// RECORD-기록하나로(S71-71, 사용자 결정 2026-11-26 "날짜 수정 - 이건 수정에 넣어 같이 수정할 때 날짜랑 내용 다 수정 가능하게"): [수정] 칸 = 날짜(record-day-edit.js
// mountDayField — [하루|기간|없음] + 달력) + 글. [저장] 한 번에 바뀐 것만 같은 owner RLS PATCH 한 번(occurred_at·end_day·day_none·raw_text). 날짜가 바뀌면 같은 탭
// 조직보고 표·주간보고 창은 kptu:record-window-changed로 다시 읽는다. 열린 칸마다 날짜 자리 하나(폼이 지워지면 함께 사라짐).
const wdUpDayFields=new WeakMap(),wdUpBases=new WeakMap(); // wdUpBases: 칸을 열 때의 기록(저장할 때 견줌)
function wdUpEdit(id){
  if(!wdOrg?.canEdit)return;const row=wdUpRow(id),x=wdUpdates.find(u=>u.id===id);if(!row||!x)return;
  if(hasDoc(x)){void wdOpenRecordWindow(x);return}
  const old=row.querySelector('[data-wd-up-edit]');if(old){old.querySelector('textarea')?.focus();return}
  const main=row.querySelector('.wd-log-main'),more=row.querySelector('[data-wd-up-menu]');if(main)main.hidden=true;if(more)more.hidden=true;
  row.insertAdjacentHTML('beforeend',`<form class="wd-up-editor" data-enter-save data-wd-up-edit="${wdE(id)}" data-org-id="${wdE(wdOrg.id)}"><div class="wd-up-day" data-wd-up-day></div><textarea data-autogrow data-wd-up-input rows="4" aria-label="기록 내용 수정" aria-keyshortcuts="Control+Enter" title="Enter는 줄바꿈, Ctrl+Enter로 저장"></textarea><p class="status" data-wd-up-state role="status" aria-live="polite"></p><div class="wd-up-edit-actions"><button type="button" class="secondary wd-field-big" data-wd-field-big aria-haspopup="dialog" aria-label="크게" title="큰 창에서 수정">${WD_BIG_SVG}</button><button type="button" class="ghost" data-wd-up-cancel>취소</button><button type="submit" class="primary" data-wd-up-save>저장</button></div></form>`);
  const form=row.querySelector('[data-wd-up-edit]'),input=form.querySelector('textarea');form.dataset.original=x.raw_text??'';wdUpBases.set(form,x);input.value=x.raw_text??'';
  wdUpDayFields.set(form,mountDayField({host:form.querySelector('[data-wd-up-day]'),item:{...x,organization_id:wdOrg.id},noneOn:wdUpCols.day_none===true,prefix:'wdue'}));
  input.focus();input.setSelectionRange(input.value.length,input.value.length);wdUpBack.sync()}
function wdUpEditEnd(form,focus=true){const row=form.closest('[data-wd-up]');form.remove();wdUpBack.sync();if(!row)return;const main=row.querySelector('.wd-log-main'),more=row.querySelector('[data-wd-up-menu]');if(main)main.hidden=false;if(more)more.hidden=false;if(!wdUpEditing(document.querySelector('#wdUpdates')||document)){const id=row.dataset.wdUp;wdRenderUpdates();if(focus)wdUpRow(id)?.querySelector('[data-wd-up-menu]')?.focus({preventScroll:true})}else if(focus)more?.focus({preventScroll:true})}
async function wdUpSave(form){
  if(!wdOrg?.canEdit||form.dataset.busy==='1')return;const id=form.dataset.wdUpEdit,orgId=form.dataset.orgId,input=form.querySelector('textarea'),st=form.querySelector('[data-wd-up-state]'),text=input.value.trim(),day=wdUpDayFields.get(form);
  if(orgId!==wdOrg.id)return;if(!text){st.textContent='내용을 입력해 주세요.';st.className='status error';input.focus();return}
  const v=day?day.check():{ok:true,value:null};if(!v.ok){st.textContent=v.field==='end_day'?'끝나는 날은 시작일과 같거나 뒤여야 해요.':'날짜를 다시 선택해 주세요.';st.className='status error';day?.showInvalid(v.field);return}
  const textChanged=text!==String(form.dataset.original).trim();if(!textChanged&&!v.value){wdUpEditEnd(form);return}
  form.dataset.busy='1';form.querySelectorAll('button,textarea,input').forEach(el=>el.disabled=true);st.textContent='저장 중…';st.className='status';
  try{const row=await wdPutRecord(id,orgId,{...(textChanged?{text}:{}),days:v.value,base:wdUpBases.get(form)});
    if(wdOrg?.id!==orgId||!form.isConnected)return;
    wdUpdates=wdUpdates.map(u=>u.id===id?{...u,...row,...(textChanged?{one_line:null}:{})}:u);wdUpEditEnd(form);wdToast('기록을 수정했습니다.');
    if(textChanged)void import('./record-one-line-ai.js').then(m=>m.requestRecordOneLine(id,text)).catch(()=>{});
    if(v.value)window.dispatchEvent(new CustomEvent('kptu:record-window-changed',{detail:{source:'org-detail'}}))}
  catch(e){if(!form.isConnected)return;form.dataset.busy='0';form.querySelectorAll('button,textarea,input').forEach(el=>el.disabled=false);st.className='status error';
    if(e?.fresh)paintConflict(st,{onView:b=>void wdUpShowNew(form,b),onMine:()=>{wdUpBases.set(form,e.fresh);void wdUpSave(form)}});else st.textContent=`기록을 수정하지 못했어요. ${e.message||e}`;input.focus()}}
// [바뀐 글 보기]: 쓰던 글을 비워도 되는지 묻고, 칸을 닫은 뒤 기록을 다시 읽는다.
async function wdUpShowNew(form,anchor){
  const orgId=form.dataset.orgId,id=form.dataset.wdUpEdit;
  if(!(await askShowNew(anchor))||!form.isConnected||form.dataset.busy==='1'||wdOrg?.id!==orgId)return;
  wdUpEditEnd(form,false);try{await wdReloadUpdates(orgId);wdUpRow(id)?.querySelector('[data-wd-up-menu]')?.focus({preventScroll:true})}catch{wdToast('기록을 다시 불러오지 못했어요. 다시 시도해 주세요.')}}
// 같은 탭에서 조직 기록이 바뀌면(조직보고 표에서 날짜 고침·AI 한 줄 도착) 열린 조직 상세 기록 목록을 다시 읽는다(쓰는 중이면 그리기만 미룸).
// TRASH-조직기록 ②: 조직 기록·메모·타임라인을 휴지통으로 옮김·되돌리기·휴지통에서 되살리기 → 열린 조직을 다시 읽는다(타임라인·지난 기록 펼침은 그대로).
window.addEventListener('kptu:org-records-changed',()=>{const id=wdOrg?.id;if(!id||document.querySelector('#wdModal')?.classList.contains('hidden'))return;const time=!!document.querySelector('#wdTime')?.open;void wdLoad(id).then(ok=>{if(ok&&time&&wdOrg?.id===id){const d=document.querySelector('#wdTime');if(d)d.open=true}}).catch(()=>{})});
window.addEventListener('kptu:record-window-changed',e=>{if(e.detail?.source==='org-detail'||!wdOrg?.id||document.querySelector('#wdModal')?.classList.contains('hidden'))return;void wdReloadUpdates(wdOrg.id).catch(()=>{})});
function wdUpBind(){const host=document.querySelector('#wdUpdates');if(!host||host.dataset.wdUpBound)return;host.dataset.wdUpBound='1';
  host.addEventListener('toggle',e=>{if(e.target.matches?.('[data-wd-log-older]'))wdOlderOpen=e.target.open?(wdOrg?.id||''):''},true);
  host.addEventListener('click',e=>{const big=e.target.closest?.('[data-wd-up-edit] [data-wd-field-big]');if(big){void wdBigRecord(big.closest('form'));return}const more=e.target.closest?.('[data-wd-up-menu]');if(more){e.preventDefault();wdUpMenuInstall().open(more);return}const cancel=e.target.closest?.('[data-wd-up-cancel]');if(cancel){const form=cancel.closest('[data-wd-up-edit]');if(form&&form.dataset.busy!=='1')wdUpEditEnd(form)}});
  host.addEventListener('submit',e=>{const form=e.target.closest?.('[data-wd-up-edit]');if(!form)return;e.preventDefault();void wdUpSave(form)});
  host.addEventListener('keydown',e=>{const input=e.target.closest?.('[data-wd-up-input]');if(!input)return;const form=input.closest('[data-wd-up-edit]');if(e.key==='Escape'&&form.dataset.busy!=='1'){e.preventDefault();e.stopPropagation();if(input.value===form.dataset.original)wdUpEditEnd(form);else void askConfirm(input,{text:'수정한 내용을 저장하지 않을까요?',ok:'저장 안 함',danger:true}).then(ok=>{if(ok&&form.isConnected&&form.dataset.busy!=='1')wdUpEditEnd(form)})}})}
// UI-크게첨부 → ED③ 기록: [크게] opens the update's new big window (update-window.js) on this input's text with this organization chosen.
// Saving there uses the window's existing saves (this organization → saveOrganizationUpdate with the letters and the saved form, as
// [저장] does for letters; another place, the basket as chosen) and closes; the record list then reloads. Closing without saving hands
// the letters back here, and the saved form is kept in this tab's memory for the next [크게] (never in browser storage).
// ORG-기록날짜고치기·RECORD-한줄AI요약: day_none(날짜 없음, 20261110180000)·one_line(AI 한 줄, 20261110190000)은 DB 적용 뒤 생기는 칸 — 적용 전 서버가 거절하면 그 칸 없이 다시 읽는다(record-day-edit.js readOptional).
const WD_UP_COLS='id,occurred_at,end_day,raw_text,detail_text,doc,source_kind,source_id,created_at',wdUpCols={};
function wdReadUpdates(id){return readOptional(c=>readRecordPages(`/rest/v1/app_suborganization_updates?organization_id=eq.${id}&select=${c}&order=occurred_at.desc,id.desc`,wdRecordRt),WD_UP_COLS,wdUpCols)}
function wdReloadUpdates(orgId){return wdReadUpdates(orgId).then(rows=>{if(wdOrg?.id!==orgId)return;wdUpdates=rows;wdRenderUpdates()})}
let wdBigDraft=null;
async function wdOpenBig(){if(!wdOrg?.canEdit||bigWindowOpen())return;const box=document.querySelector('#wdInboxText'),st=document.querySelector('#wdInboxState'),orgId=wdOrg.id,name=wdOrg.name,owner=wdUser?.id;let uw;try{[uw]=await Promise.all([import('./update-window.js'),window.KPTUViewLoader?.prepare?.('basket')])}catch{st.textContent='큰 창을 열지 못했어요. 다시 눌러 주세요.';st.className='status error';return}if(!wdRecordCurrent(orgId)||wdRt.session.read()?.user?.id!==owner)return;const place={kind:'organization',id:orgId},here=()=>wdRecordCurrent(orgId)&&box.isConnected;st.textContent='';st.className='status';
 const kept=wdBigDraft&&wdBigDraft.orgId===orgId&&wdBigDraft.text===box.value?wdBigDraft.doc:null;wdBigDraft=null;
 const att=wdAttach;
 uw.openUpdateWindow({text:box.value,doc:kept,place,own:{place,name},draft:false,title:'크게 쓰기',...(att?{upload:{getBatch:()=>att.getBatch(),isBusy:()=>false,onChange:()=>att.render(),reset:()=>att.reset()}}:{}),...(att?{fileRecord:true}:{}),
  onSaved:saved=>{if(!here())return;box.value='';wdBigDraft=null;if(saved.kind==='update'&&saved.place?.kind==='organization'&&saved.place.id===orgId)void wdReloadUpdates(orgId).catch(()=>{st.textContent='기록은 저장했어요. 목록을 다시 불러오지 못했어요.';st.className='status error'})},
  onClose:(letters,{saved,value})=>{if(!here())return;if(!saved){box.value=letters;wdBigDraft=letters.trim()&&value?{orgId,text:letters,doc:value}:null}box.focus({preventScroll:true})}})}
// ORG-기록첨부(S50-22): the record input also takes pictures and files (clip, drop, Ctrl+V — record-attach.js on the update input's
// own file part). With files the record is the update-with-files save (update-places.js saveUpdateFilesBehind: the basket update with
// its files, linked to this organization, files also into this organization's 자료). Letters written → they are the record; no
// letters → the server AI's one line about a file (else '그림 1장 · 이름'), which ⋯ [수정] changes later. Without files nothing changed.
// ORG-기록첨부안됨(S60-1b): 📎·끌어 놓기는 그릴 때의 isActive(조직을 다 읽고 고칠 수 있음)로 켜진다. 창을 열 때 reset은 조직을 읽기 전이라 꺼진 채 그리므로,
// 조직을 다 읽은 뒤의 한 그리기(wdRender)가 첨부 부품도 다시 그린다.
let wdAttach=null,wdAttachFlight=null;
// ORG-기록입력날짜(요청함 11/14): 기록 입력 칸 아래 줄 왼쪽 작은 [오늘 ▾] — 누르면 기록 [수정] 칸의 날짜와 같은 [하루|기간|없음] + 달력(record-day-edit.js mountDayPick).
// 맨 위 쟁의 단계 날짜와는 따로다. 고른 날짜는 [저장] 때 occurred_at·end_day·day_none으로 이 조직 기록에 간다(조직을 바꾸거나 저장하면 오늘로).
let wdDayPick=null;
function wdMountDayPick(){if(wdDayPick)return;const chip=document.querySelector('#wdInboxDayChip'),panel=document.querySelector('#wdInboxDay');if(!chip||!panel)return;wdDayPick=mountDayPick({chip,panel,prefix:'wdd',noneOn:()=>wdUpCols.day_none===true,isBusy:()=>!!document.querySelector('#wdInboxSave')?.disabled})}
// PHOTO-더하기 P2(요청 4180번 ①): 기록 입력 칸 아래 '같은 날 사진 n장 · 붙일까요? [보기] [✕]' 한 줄(time-photos.js suggest). 붙이기는 📎와 같은 길(wdAttach.add).
let wdTimePhotos=null,wdTimePhotosFlight=null;
function wdMountTimePhotos(){if(wdTimePhotos||wdTimePhotosFlight)return;const host=document.querySelector('#wdTimePhotos');if(!host)return;
 wdTimePhotosFlight=import('./time-photos.js').then(m=>{wdTimePhotos=m.mountTimePhotos(host,{suggest:true,quiet:true,at:()=>new Date().toISOString(),onPick:files=>wdAttach?.add(files),busy:()=>!!document.querySelector('#wdInboxSave')?.disabled,allowed:()=>!!wdOrg?.canEdit&&wdRecordCurrent(wdTargetId)});if(!document.querySelector('#wdModal')?.classList.contains('hidden'))wdTimePhotos.refresh()}).catch(()=>{wdTimePhotosFlight=null})}
function wdMountAttach(){if(wdAttach||wdAttachFlight)return;const clip=document.querySelector('#wdInboxClip'),files=document.querySelector('#wdInboxFiles'),box=document.querySelector('#wdInbox');if(!clip||!files||!box)return;
 wdAttachFlight=import('./record-attach.js').then(m=>{wdAttach=m.mountRecordAttach({pickerHost:clip,filesHost:files,box,id:'wdInboxAttach',isBusy:()=>!!document.querySelector('#wdInboxSave')?.disabled,isActive:()=>!!wdOrg?.canEdit&&wdRecordCurrent(wdTargetId),onError:message=>{const st=document.querySelector('#wdInboxState');if(st){st.textContent=message;st.className='status error'}}})}).catch(()=>{wdAttachFlight=null})}
// BIZ-저장먼저닫기 2차(S59-10): with files only the letters are saved (and linked to this organization) while [저장] waits; the input is then
// emptied and the files go up behind on the update's line to the end, even to another organization or screen (update-places.js
// saveUpdateFilesBehind: the line above the bottom bar, [다시 올리기] for what did not go up). Files without letters: nothing to wait for —
// the first file makes the update and the record is linked with the AI line behind. A failed letters save keeps the letters and files.
// INPUT-묻지않고버림: [저장]을 누른 직후 다른 조직을 열어도 글은 원래 조직에 저장된다(묻지 않음). 그 저장이 실패하면 글·첨부·날짜를 들고 있다가(wdInboxLost) 알리고, 그 조직을
// 다시 열면 칸에 도로 넣는다. 저장하는 동안 이어 쓴 글은 지우지 않는다.
function wdInboxRestore(id){const lost=wdInboxLost.get(id),box=document.querySelector('#wdInboxText'),st=document.querySelector('#wdInboxState');if(!lost||!box||!wdRecordCurrent(id)||wdInboxFor!==id||!wdOrg.canEdit)return;wdInboxLost.delete(id);if(!wdInboxDirty())wdDayPick?.restore(lost.pick);box.value=[lost.text,box.value].filter(Boolean).join('\n');if(lost.files.length)wdAttach?.add(lost.files);st.textContent='저장하지 못한 글이에요. 다시 저장해 주세요.';st.className='status error'}
async function wdSaveInbox(){if(!wdOrg?.canEdit)return;const box=document.querySelector('#wdInboxText'),st=document.querySelector('#wdInboxState'),btn=document.querySelector('#wdInboxSave'),raw=box.value,text=raw.trim(),orgId=wdOrg.id,count=wdAttach?.pending()||0;if(!text&&!count){st.textContent='내용을 입력해 주세요.';st.className='status error';box.focus();return}if(btn.disabled)return;
 const today=seoulDateKey(Date.now()),pick=wdDayPick?.value()||{mode:'day',day:today},day=checkNewDay(pick,{noneOn:wdUpCols.day_none===true,today});if(!day.ok){st.textContent=day.field==='end_day'?'끝나는 날은 시작일과 같거나 뒤여야 해요.':'날짜를 다시 선택해 주세요.';st.className='status error';wdDayPick?.showInvalid(day.field);return}
 // 파일과 함께 저장하는 길(바구니 업데이트 + 연결)은 날짜를 받지 않는다 — 오늘이 아닌 날짜를 골랐으면 저장하지 않고 알린다.
 if(count&&!(pick.mode==='day'&&pick.day===today)){st.textContent='파일을 넣은 기록은 오늘 날짜로 저장돼요. 날짜를 오늘로 두고 저장해 주세요.';st.className='status error';return}
 const owner=wdUser?.id,name=wdOrg.name||word('담당조직'),batch=wdAttach?.getBatch(),run=wdInboxRun,here=()=>run===wdInboxRun&&wdInboxFor===orgId;let saved=false;
 const clear=()=>{if(!here())return;const v=box.value;box.value=v.trim()===text?'':v.startsWith(raw)?v.slice(raw.length).trimStart():v};
 wdInboxSaving={run,text};btn.disabled=true;wdAttach?.render();wdDayPick?.paint();st.textContent='저장 중…';st.className='status';try{
 if(count){const {saveUpdateFilesBehind,linkFailText}=await import('./update-places.js');
  const result=await saveUpdateFilesBehind({places:[{kind:'organization',id:orgId}],text,batch,fileRecord:true,where:`${name} 기록`},wdRt);
  saved=true;if(wdAttach.getBatch()===batch)wdAttach.reset();if(result.stale||wdRt.session.read()?.user?.id!==owner)return;clear();if(wdOrg?.id!==orgId)return;if(text)await wdRefreshLinks();if(!here())return;
  st.textContent=result.linkError?linkFailText:text?'저장했어요.':''; /* UX-알림하나로: 올리는 진행·끝은 하단바 위 한 줄 하나 */st.className=result.linkError?'status error':'status ok';return}
 const {saveOrganizationUpdate}=await import('./quick-save.js');await saveOrganizationUpdate({organization_id:orgId,raw_text:text,created_by:wdUser.id,...(pick.mode==='day'&&pick.day===today?{}:newRecordFields(day.value))});saved=true;clear();if(here())wdDayPick?.reset();if(wdOrg?.id!==orgId)return;await wdReloadUpdates(orgId);if(here()){st.textContent='저장했습니다.';st.className='status ok'}}
 catch(e){if(here()){st.textContent=saved?'기록은 저장했어요. 목록을 다시 불러오지 못했어요.':e.message||String(e);st.className='status error'}
  else if(!saved&&wdRt.session.read()?.user?.id===owner){wdInboxLost.set(orgId,{text,pick,files:count?batch.entries.filter(x=>x.kind!=='success'&&x.file instanceof Blob).map(x=>x.file):[]});if(wdRecordCurrent(orgId))wdInboxRestore(orgId);else notify(`${name} 기록을 저장하지 못했어요. 쓴 글은 남아 있어요.`,{error:true,actions:[{label:'열기',run:({close})=>{close();void wdOpen(orgId)}}]})}}
 finally{wdInboxSaving=null;btn.disabled=false;wdAttach?.render();wdDayPick?.paint()}}
// TASK-조직상세: Google tasks linked to this organization, drawn by google-tasks.js like the project detail (all pending and
// those completed in the last 3 days). A fresh box per opening, and an emptied one on close, so a closed detail is not refreshed.
function wdResetTasks(text=''){const old=document.querySelector('#wdTaskBody');if(!old)return null;const box=old.cloneNode(false);box.className='gt-linked gt-status';if(text===true)box.innerHTML=waitHtml({rows:3});else box.textContent=text;old.replaceWith(box);const count=document.querySelector('#wdTasks [data-wd-task-count]');if(count){count.textContent='';count.hidden=true}return box}
function wdMountTasks(){const orgId=wdOrg?.id,box=wdResetTasks(true),g=window.KPTUGoogleTasks;if(!box||!orgId)return;if(!g){box.textContent='Google 할 일 기능을 불러오지 못했어요.';return}g.mountLinked(box,{organization_id:orgId},{onCount:n=>{const count=document.querySelector('#wdTasks [data-wd-task-count]');if(count&&wdOrg?.id===orgId){count.textContent=n;count.hidden=false}}})}
function wdTaskAction(kind){const g=window.KPTUGoogleTasks;if(!wdOrg?.canEdit)return;if(!g)return wdToast('할 일 기능을 불러오지 못했어요.');const target={organization_id:wdOrg.id};if(kind==='add')g.openEditor(null,{links:[target]});else g.openLinkPicker(target)}
// still(선택): 다른 화면에서 옮겨 와 여는 길(place-open.js)이 준다 — 기다리는 사이 그 화면을 떠났으면 창을 띄우지 않는다.
// 요청 5426: 처음 여는 조직은 자료가 다 올 때까지 회색 빈 줄 한 덩어리만 둔다 — 쟁의 단계·지금·입력칸·기록이 하나씩 끼어들며 아래 칸을 밀지 않게(앞 조직의 단계 줄이 남아 보이지도 않게).
function wdWaiting(on){const box=document.querySelector('#wdWait');if(!box||(!on&&box.hidden))return;box.innerHTML=on?waitHtml({rows:6,h:44}):'';box.hidden=!on;document.querySelectorAll('#wdModal .wd-card>:is(.wd-top,.wd-body)').forEach(el=>{el.hidden=on})}
async function wdOpen(id,{picked=false,asked=false,still=null}={}){if(still){if(!wdUser&&!(await wdCtx()))return;if(!still())return}wdInstall();void loadMemos();if(wdTargetId===id&&wdUnsaved({inbox:false}).length){wdPlace(true);wdModal('wdModal');wdPaintSelection();return}if(!asked&&!wdConfirmDiscard({inbox:wdInboxFor!==id}))return;if(wdTargetId!==id)wdTimeHide();const epoch=++wdEpoch,previousId=wdOrg?.id;wdSaveRetire();wdDisposeLinks();wdTargetId=id;const view=window.KPTURouter?.current;if(!wdUser&&!(await wdCtx()))return;if(epoch!==wdEpoch)return;if(window.KPTURouter?.current!==view){wdTargetId=null;return}wdOrg=null;clearNow();wdNowRow=null;if(previousId!==id){wdBargain=null;resetBargain();document.querySelector('#wdBargain [data-bg-list]')?.replaceChildren()}document.querySelector('#wdInbox')?.classList.add('hidden');wdLinks=[];wdUpdates=[];wdLinkError=false;wdDocs=[];wdDocsError=false;wdDocNote={text:'',error:false};wdDocsRun++;document.querySelector('#wdDocBody')?.replaceChildren();void loadDocumentCategories();document.querySelector('#wdUpdates').replaceChildren();wdUpBack.sync();if(wdInboxFor!==id){wdInboxClear();wdInboxFor=id;wdInboxName='';wdTimePhotos?.()}document.querySelector('#wdInboxState').textContent='';wdResetTasks();const wasShown=!!previousId&&!document.querySelector('#wdModal')?.classList.contains('hidden'),pane=wdPlace(true),switched=previousId!==id;wdModal('wdModal');wdPaintSelection();if(picked&&pane)window.KPTURouter?.pick?.record?.('team',{org:id},{fromNone:!wasShown});if(pane&&switched)document.querySelector('#wdDetailPane').scrollTop=0;const st=document.querySelector('#wdState'),ready=()=>{st.textContent='';wdInboxRestore(id);wdLastOrg.write(wdUser?.id,id);wdMountTasks()},shown=wdShowSeen(id);if(shown){st.className='status';ready()}else{wdWaiting(true);st.textContent='';st.className='status'}try{if(!await wdLoad(id,epoch,shown))return;if(!shown)ready()}catch(e){if(!wdCurrent(id,epoch))return;if(shown){st.textContent=e.message||String(e);st.className='status error';return}document.querySelector('#wdWait').replaceChildren();st.innerHTML=failHtml({retry:'data-wd-open-retry',reason:e.message||String(e)});st.className='status'}}
function wdBasicBody(){const name=document.querySelector('#wdName').value.trim(),mc=document.querySelector('#wdMembers').value.trim();return {name,aliases:document.querySelector('#wdAliases').value.split(',').map(x=>x.trim()).filter(Boolean),organization_type:document.querySelector('#wdType').value.trim()||'미분류',description:document.querySelector('#wdDescription').value.trim()||null,representative_name:document.querySelector('#wdRep').value.trim()||null,contact:document.querySelector('#wdContact').value.trim()||null,member_count:mc===''?null:Number(mc),updated_at:new Date().toISOString()}}
function wdProfilePath(e,ids=null){return `/rest/v1/app_profile_workplaces?organization_id=eq.${encodeURIComponent(e.id)}&user_id=eq.${encodeURIComponent(e.scope.owner)}${ids?'&id=in.('+ids.map(encodeURIComponent).join(',')+')':''}&select=id,organization_id,user_id,full_name,updated_at`}
function wdProfileRows(e,rows,body,ids=null){if(!Array.isArray(rows)||rows.some(r=>!r.id||r.organization_id!==e.id||r.user_id!==e.scope.owner)||(ids&&(rows.length!==ids.length||new Set(rows.map(r=>r.id)).size!==ids.length||!rows.every(r=>ids.includes(r.id)&&wdSaveMatches(r,body)))))throw new Error('이름 연결의 저장 결과를 확인하지 못했어요.');return rows}
function wdBasicPartial(a){return a.stages.org==='confirmed'?word('조직 정보는 저장했고 이름 연결은 아직 확인하지 못했어요. 입력을 유지했어요.'):word('조직 정보의 저장 결과를 확인하지 못했어요. 입력을 유지했어요.')}
async function wdCheckBasic(e){const a=wdSaveAttempts.get(wdSaveKey(e));if(!a||a.pending||a.reading||!wdSaveCurrent(e))return;a.reading=true;const current=()=>wdSaveCurrent(e)&&wdSaveAttempts.get(wdSaveKey(e))===a;try{if(a.stages.org==='unknown'){const rows=await wdApi(wdSavePath(e),{expectedSessionEpoch:e.scope.epoch,singleFlight:false});if(!current())return;a.org=wdSaveOrgRow(e,rows,a.put||a.body);a.stages.org='confirmed'}if(a.stages.profile==='unknown'){const rows=await wdSaveReadPages(wdProfilePath(e,a.profileIds),e);if(a.profileIds)wdProfileRows(e,rows,a.profileBody,a.profileIds);else{wdProfileRows(e,rows);a.profileIds=rows.map(r=>r.id);a.stages.profile=rows.length?'neverSent':'notRequired'}if(a.stages.profile==='unknown')a.stages.profile='confirmed'}if(!current())return;if(['confirmed','notRequired'].includes(a.stages.profile)&&a.stages.org==='confirmed'){wdSaveAttempts.delete(wdSaveKey(e));wdSaveNotice(e,'제출한 정보는 확인했습니다. 현재 입력은 남겨두었습니다.')}else wdSaveNotice(e,'확인된 단계는 다시 보내지 않습니다. 같은 입력으로 저장하면 남은 이름 연결만 진행합니다.')}catch{if(current())wdSaveNotice(e,wdBasicPartial(a)+' 다시 저장하지 않았어요.',true)}finally{a.reading=false}}
async function wdSave(){
  const e=wdBasicEditor;if(!wdOrg?.canEdit||!e)return;
  if(!e.scope||!wdSaveSameScope(e.scope)){wdToast('로그인 상태를 확인하지 못했어요. 입력은 남겨두었습니다.');return}if(!wdSaveCurrent(e))return;
  const key=wdSaveKey(e),body=wdBasicBody();if(!body.name)return wdToast(word('조직 명칭을 입력해 주세요.'));let a=wdSaveAttempts.get(key);
  if(a?.pending||a?.reading)return;if(a&&Object.values(a.stages).includes('unknown')){wdSaveNotice(e,wdBasicPartial(a),true);return}
  if(a&&a.draft!==wdSaveDraft('basic')){wdSaveNotice(e,'앞선 일부 저장을 같은 입력으로 확인한 뒤 새 입력을 저장해 주세요. 현재 입력은 유지했습니다.',true);return}
  if(!a)a={body,draft:wdSaveDraft('basic'),profileBody:{full_name:body.name,updated_at:body.updated_at},stages:{org:'neverSent',profile:'neverSent'}};
  wdSaveStart(e,a);let stage='org';
  try{
    // 앱 점검 03(다른 곳의 변경을 덮지 않음): 손댄 칸만 보내고, 그 칸이 고치는 사이 다른 곳에서 바뀌었으면 묻는다(조직 이름 바꾸기 창과 같은 길 save-guard).
    // 손대지 않은 칸을 옛 값으로 되쓰지 않는다. 아무 칸도 안 고쳤으면 조직 줄은 쓰지 않는다.
    if(a.stages.org!=='confirmed'){
      const {updated_at,...now}=a.body;a.put=changedOnly(now,e.base);
      if(!Object.keys(a.put).length){a.put=null;a.org={...wdOrg};a.stages.org='confirmed'}
      else{a.put={...a.put,updated_at};a.stages.org='sent';const at=`/rest/v1/app_suborganizations?id=eq.${encodeURIComponent(e.id)}&workspace_id=eq.${encodeURIComponent(e.scope.workspace)}`;
        const row=await saveAsking(from=>saveColumns({api:wdApi,at,base:from,body:a.put,select:'*',options:{expectedSessionEpoch:e.scope.epoch}}),e.base,()=>document.querySelector('#wdSave'),()=>wdSaveCurrent(e));
        a.org=wdSaveOrgRow(e,row?[row]:[],a.put);a.stages.org='confirmed';e.base={...a.org}}
    }
    if(!wdSaveCurrent(e))return;stage='profile';
    // 이름 연결은 이번 저장이 조직 이름을 바꿨을 때만 맞춘다: 이름을 손대지 않았는데 폼의 옛 이름을 쓰면, 그사이 다른 곳에서 바꾼 이름과 어긋난다.
    if(a.stages.profile==='neverSent'&&!(a.put&&Object.hasOwn(a.put,'name')))a.stages.profile='notRequired';
    if(!['confirmed','notRequired'].includes(a.stages.profile)){
      if(!a.profileIds){a.stages.profile='reading';const rows=wdProfileRows(e,await wdSaveReadPages(wdProfilePath(e),e));a.profileIds=rows.map(r=>r.id);a.stages.profile=rows.length?'neverSent':'notRequired'}
      if(!wdSaveCurrent(e))return;
      if(a.stages.profile!=='notRequired'){a.stages.profile='sent';const rows=await wdApi(wdProfilePath(e,a.profileIds),{method:'PATCH',body:a.profileBody,prefer:'return=representation',expectedSessionEpoch:e.scope.epoch});wdProfileRows(e,rows,a.profileBody,a.profileIds);a.stages.profile='confirmed'}
    }
    if(!wdSaveSameScope(e.scope))return;wdSaveAttempts.delete(key);if(!wdSaveCurrent(e))return;
    Object.assign(wdOrg,a.org);wdRenderBasicView();document.querySelector('#wdTitle').textContent=wdOrg.name;wdPaintWhere();document.querySelector('#wdUpdated').textContent=formatSeoulTime(wdOrg.updated_at,{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});
    if(wdSaveDraft('basic')===a.draft){document.querySelector('#wdSave').disabled=false;wdSetBasicEditing(false);wdToast(word('담당조직 정보를 저장했습니다.'))}else wdSaveNotice(e,'제출한 정보는 저장했습니다. 추가 입력은 남겨두었습니다.');
    if(wdSaveSameScope(e.scope)&&e.view===wdEpoch)window.dispatchEvent(new Event('kptu:suborganization-updated'));
  }catch(err){
    // 그사이 바뀌어 저장하지 않기로 했거나 이미 없는 조직: 보낸 것이 없으니 '결과 확인'이 아니라 까닭만 말하고 입력은 그대로 둔다.
    if(stage==='org'&&['note_changed','note_missing'].includes(err?.code)){a.stages.org='neverSent';if(wdSaveSameScope(e.scope))wdSaveAttempts.delete(key);wdSaveNotice(e,err.message);return}
    if(!['confirmed','notRequired'].includes(a.stages[stage]))a.stages[stage]=[401,403].includes(err?.status)?'rejected':'unknown';if(stage==='org'&&a.stages.org==='rejected'&&wdSaveSameScope(e.scope))wdSaveAttempts.delete(key);wdSaveNotice(e,a.stages[stage]==='rejected'?wdBasicPartial(a)+' 수정 권한을 확인해 주세요.':wdBasicPartial(a),a.stages[stage]==='unknown')}
  finally{wdSaveFinish(e,a)}
}
function wdAffSelectedFromDom(){return [...document.querySelectorAll('[data-wd-aff]:checked')].map(x=>x.value)}
// UI-고른것접기(PROFILE-담당사업장접기 전수): 협의회·사업단마다 고른 것은 늘 보이고(체크를 풀면 저장 전까지 흐리게), 나머지는 접힌 '그 외 n'(맨 위 찾기).
function wdAffRow(x,set,saved){const on=set.has(x.id),off=!on&&saved.has(x.id);return `<label class="wd-aff-check${off?' pick-off':''}"><input data-wd-aff type="checkbox" value="${wdE(x.id)}" ${on?'checked':''}><span>${wdE(x.name)}</span></label>`}
function wdRenderAffChoices(selected=wdAffiliations.map(x=>x.tag_id),{fresh=false}={}){const set=new Set(selected),saved=new Set(wdAffiliations.map(x=>x.tag_id)),box=document.querySelector('#wdAffChoices');if(!box)return;const states=fresh?{}:readPickState(box),groups=[['council','협의회'],['taskforce','사업단']];box.innerHTML=groups.map(([kind,label])=>{const list=wdTags.filter(x=>x.kind===kind),picked=list.filter(x=>set.has(x.id)||saved.has(x.id)),rest=list.filter(x=>!set.has(x.id)&&!saved.has(x.id));return `<div class="wd-aff-group"><b>${label}</b><div class="wd-aff-checks">${list.length?pickFoldHtml({key:kind,picked:picked.map(x=>wdAffRow(x,set,saved)).join(''),others:[{label:'',items:rest.map(x=>({name:x.name||'',html:wdAffRow(x,set,saved)}))}],state:states[kind]||null,noneText:'선택한 것 없음'}):emptyHtml()}</div></div>`}).join('');bindPickFold(box)}
function wdOpenAff(){if(!wdOrg?.canEdit)return;document.querySelector('#wdAffModal').kptuBack=()=>{if(!wdAffDirty()){wdModal('wdAffModal',false);return true}void wdAffClose();return false};document.querySelector('#wdAffModal').kptuDrop=()=>wdModal('wdAffModal',false);document.querySelector('#wdAffStatus').textContent='';document.querySelector('#wdAffNewName').value='';wdRenderAffChoices(undefined,{fresh:true});wdModal('wdAffModal');const e=wdSaveNewEditor('aff'),a=e.scope&&wdSaveAttempts.get(wdSaveKey(e));if(a)wdSaveNotice(e,'앞선 소속 저장 결과를 먼저 확인해 주세요.',Object.values(a.stages).includes('unknown'))}
async function wdCreateAffTag(){const btn=document.querySelector('#wdAffCreate');if(btn.dataset.saving==='1')return;const name=document.querySelector('#wdAffNewName').value.trim(),kind=document.querySelector('#wdAffNewKind').value,st=document.querySelector('#wdAffStatus');if(!name){st.textContent='이름을 입력해 주세요.';st.className='status error';return}const selected=wdAffSelectedFromDom();btn.dataset.saving='1';btn.disabled=true;try{const row=await wdApi('/rest/v1/app_org_affiliation_tags',{method:'POST',body:{workspace_id:wdWorkspace,name,kind,created_by:wdUser.id,active:true},prefer:'return=representation'});wdTags=await wdApi(`/rest/v1/app_org_affiliation_tags?workspace_id=eq.${wdWorkspace}&active=eq.true&select=id,name,kind,created_by&order=kind.asc,name.asc`);const id=row?.[0]?.id;if(id)selected.push(id);wdRenderAffChoices(selected);document.querySelector('#wdAffNewName').value='';st.textContent='추가했습니다. 소속 저장을 눌러 적용하세요.';st.className='status ok'}catch(e){st.textContent=e.message||String(e);st.className='status error'}finally{btn.dataset.saving='0';btn.disabled=false}}
function wdAffPath(e){return `/rest/v1/app_suborganization_affiliations?organization_id=eq.${encodeURIComponent(e.id)}&select=organization_id,tag_id,created_at`}
function wdAffSet(rows,e,wanted=null){if(!Array.isArray(rows)||rows.some(r=>r.organization_id!==e.id||typeof r.tag_id!=='string'||!r.tag_id)||new Set(rows.map(r=>r.tag_id)).size!==rows.length)throw new Error('소속 목록을 확인하지 못했어요.');const ids=rows.map(r=>r.tag_id).sort();if(wanted&&JSON.stringify(ids)!==JSON.stringify([...wanted].sort()))throw new Error('제출한 소속과 확인된 목록이 다릅니다.');return ids}
async function wdAffRead(e){const org=await wdApi(wdSavePath(e),{expectedSessionEpoch:e.scope.epoch,singleFlight:false});if(!wdSaveCurrent(e))throw new Error('수정 대상이 바뀌었습니다.');wdSaveOrgRow(e,org,{});return wdSaveReadPages(wdAffPath(e),e)}
function wdAffPartial(a){if(a.stages.delete==='confirmed'&&(a.stages.post==='confirmed'||a.stages.post==='notRequired'))return '소속은 확인했고 수정일은 아직 확인하지 못했어요. 선택을 유지했어요.';if(a.stages.delete==='confirmed')return '기존 소속을 비웠고 새 선택은 아직 확인하지 못했어요. 선택을 유지했어요.';return '소속 저장 결과를 확인하지 못했어요. 선택을 유지했어요.'}
function wdAffTimestamp(e,rows,body){const row=wdSaveOrgRow(e,rows,body);if(Date.parse(row.updated_at)!==Date.parse(body.updated_at))throw new Error('수정일의 저장 결과를 확인하지 못했어요.');return row}
// Saved affiliations belong to the current organization, independent of its editor.
function wdAffAdopt(e,a){
  if(!wdSaveSameScope(e.scope)||!wdRecordCurrent(e.id))return;
  wdAffiliations=a.ids.map(tag_id=>({organization_id:e.id,tag_id}));
  Object.assign(wdOrg,{updated_at:a.org.updated_at});
}
async function wdCheckAff(e){
  const a=wdSaveAttempts.get(wdSaveKey(e));if(!a||a.pending||a.reading||!wdSaveCurrent(e))return;a.reading=true;const current=()=>wdSaveCurrent(e)&&wdSaveAttempts.get(wdSaveKey(e))===a;
  try{
    const rows=await wdAffRead(e);if(!wdSaveCurrent(e))return;
    if(a.stages.delete==='unknown'){wdAffSet(rows,e,[]);a.stages.delete='confirmed'}
    if(a.stages.post==='unknown'){wdAffSet(rows,e,a.ids);a.stages.post='confirmed'}
    if(a.stages.timestamp==='unknown'){const org=await wdApi(wdSavePath(e),{expectedSessionEpoch:e.scope.epoch,singleFlight:false});if(!wdSaveCurrent(e))return;a.org=wdAffTimestamp(e,org,a.timestampBody);a.stages.timestamp='confirmed'}
    if(!current())return;if(a.stages.timestamp==='confirmed'){wdAffSet(rows,e,a.ids);wdAffAdopt(e,a);wdSaveAttempts.delete(wdSaveKey(e));wdSaveNotice(e,'제출한 소속을 확인했습니다. 현재 선택은 남겨두었습니다.')}else wdSaveNotice(e,'확인된 단계는 다시 보내지 않습니다. 같은 선택으로 저장하면 남은 단계만 진행합니다.');
  }catch{if(current())wdSaveNotice(e,wdAffPartial(a)+' 다시 전송하지 않았어요.',true)}finally{a.reading=false}
}
async function wdSaveAff(){
  const e=wdAffEditor;if(!wdOrg?.canEdit||!e)return;
  if(!e.scope||!wdSaveSameScope(e.scope)){document.querySelector('#wdAffStatus').textContent='로그인 상태를 확인하지 못했어요. 선택은 남겨두었습니다.';return}if(!wdSaveCurrent(e))return;
  const key=wdSaveKey(e),ids=[...new Set(wdAffSelectedFromDom())].sort();
  if(ids.some(id=>!wdTags.some(t=>t.id===id&&(!t.workspace_id||t.workspace_id===e.scope.workspace)))){wdSaveNotice(e,'선택한 소속을 현재 업무 공간에서 확인해 주세요.');return}
  let a=wdSaveAttempts.get(key);if(a?.pending||a?.reading)return;
  if(a&&Object.values(a.stages).includes('unknown')){wdSaveNotice(e,wdAffPartial(a),true);return}
  if(a&&a.draft!==wdSaveDraft('aff')){wdSaveNotice(e,'앞선 일부 저장을 같은 선택으로 확인한 뒤 새 선택을 저장해 주세요.',true);return}
  if(!a)a={ids,draft:wdSaveDraft('aff'),stages:{delete:'neverSent',post:ids.length?'neverSent':'notRequired',timestamp:'neverSent'},timestampBody:{updated_at:new Date().toISOString()}};
  wdSaveStart(e,a);let stage='delete';
  try{
    if(a.stages.delete!=='confirmed'){
      a.stages.delete='reading';const before=await wdAffRead(e);a.originalIds=wdAffSet(before,e);if(!wdSaveCurrent(e))return;
      a.stages.delete='sent';const deleted=await wdApi(wdAffPath(e),{method:'DELETE',prefer:'return=representation',expectedSessionEpoch:e.scope.epoch});if(Array.isArray(deleted)){const removed=wdAffSet(deleted,e);if(removed.some(id=>!a.originalIds.includes(id)))throw new Error('삭제된 소속을 확인하지 못했어요.')}else throw new Error('소속을 비운 결과를 확인하지 못했어요.');
      if(!wdSaveCurrent(e)){a.stages.delete='unknown';return}wdAffSet(await wdAffRead(e),e,[]);a.stages.delete='confirmed';
    }
    if(!wdSaveCurrent(e))return;stage='post';
    if(a.stages.post!=='confirmed'&&a.stages.post!=='notRequired'){
      a.stages.post='sent';const rows=await wdApi('/rest/v1/app_suborganization_affiliations?select=organization_id,tag_id,created_at',{method:'POST',body:a.ids.map(tag_id=>({organization_id:e.id,tag_id,created_by:e.scope.owner})),prefer:'return=representation',expectedSessionEpoch:e.scope.epoch});wdAffSet(rows,e,a.ids);
      if(!wdSaveCurrent(e)){a.stages.post='unknown';return}wdAffSet(await wdAffRead(e),e,a.ids);a.stages.post='confirmed';
    }
    if(!wdSaveCurrent(e))return;stage='timestamp';
    if(a.stages.timestamp!=='confirmed'){a.stages.timestamp='sent';const rows=await wdApi(wdSavePath(e),{method:'PATCH',body:a.timestampBody,prefer:'return=representation',expectedSessionEpoch:e.scope.epoch});a.org=wdAffTimestamp(e,rows,a.timestampBody);a.stages.timestamp='confirmed'}
    if(!wdSaveSameScope(e.scope))return;wdAffAdopt(e,a);wdSaveAttempts.delete(key);if(!wdSaveCurrent(e))return;
    wdRenderAff();document.querySelector('#wdUpdated').textContent=formatSeoulTime(wdOrg.updated_at,{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});
    if(wdSaveDraft('aff')===a.draft){document.querySelector('#wdAffSave').disabled=false;wdModal('wdAffModal',false);wdToast('협의회·사업단 소속을 저장했습니다.')}else wdSaveNotice(e,'제출한 소속은 저장했습니다. 추가 선택은 남겨두었습니다.');
    if(wdSaveSameScope(e.scope)&&e.view===wdEpoch)window.dispatchEvent(new Event('kptu:suborganization-updated'));
  }catch(err){if(a.stages[stage]==='reading'){a.stages[stage]='neverSent';wdSaveNotice(e,'소속 목록을 확인하지 못해 저장 요청을 보내지 않았어요. 선택은 유지했어요.');return}if(!['confirmed','notRequired'].includes(a.stages[stage]))a.stages[stage]=[401,403].includes(err?.status)?'rejected':'unknown';wdSaveNotice(e,wdAffPartial(a)+(a.stages[stage]==='rejected'?' 수정 권한을 확인해 주세요.':''),a.stages[stage]==='unknown')}
  finally{wdSaveFinish(e,a)}
}
function wdOpenTime(id){wdTimeOrg=wdOrg?.id||null;wdTimeEdit=id?wdTimeline.find(x=>x.id===id):null;document.querySelector('#wdTimeTitle').textContent=wdTimeEdit?'타임라인 수정':'타임라인 추가';document.querySelector('#wdTimeYear').value=wdTimeEdit?.event_year||seoulParts().year;document.querySelector('#wdTimeDate').value=wdTimeEdit?.event_date||'';document.querySelector('#wdTimeCat').value=wdTimeEdit?.category||'회의';document.querySelector('#wdTimeCount').value=wdTimeEdit?.occurrence_count||1;document.querySelector('#wdTimeName').value=wdTimeEdit?.title||'';document.querySelector('#wdTimeBody').value=wdTimeEdit?.summary||'';wdTimeInitial=wdTimeDraft();wdModal('wdTimeModal')}
// 앱 점검 03: 수정은 바뀐 칸만 보내고, 그 칸이 창을 연 뒤 다른 곳에서 바뀌었으면 묻는다(아니오면 창과 쓴 글이 그대로).
async function wdSaveTime(){const btn=document.querySelector('#wdTimeSave'),creating=!wdTimeEdit,org=wdTimeOrg;if(btn.dataset.saving==='1')return;const year=Number(document.querySelector('#wdTimeYear').value),title=document.querySelector('#wdTimeName').value.trim();if(!year||!title)return wdToast('연도와 제목을 입력해 주세요.');const body={event_year:year,event_date:document.querySelector('#wdTimeDate').value||null,category:document.querySelector('#wdTimeCat').value,title,summary:document.querySelector('#wdTimeBody').value.trim()||null,occurrence_count:Math.max(1,Number(document.querySelector('#wdTimeCount').value)||1),updated_at:new Date().toISOString()};const base=wdTimeEdit,here=()=>wdTimeOrg===org&&wdTimeEdit===base&&!document.querySelector('#wdTimeModal').classList.contains('hidden');btn.dataset.saving='1';btn.disabled=true;try{if(base){const {updated_at,...now}=body,put=changedOnly(now,base);if(Object.keys(put).length){const row=await saveAsking(from=>saveColumns({api:wdApi,at:`/rest/v1/app_suborganization_timeline?id=eq.${base.id}`,base:from,body:{...put,updated_at}}),base,btn,here);wdTimeline=wdTimeline.map(x=>x.id===base.id?{...x,...row}:x)/* 다시 읽기 전에 바로 또 [수정]을 눌러도 방금 저장한 글에서 시작한다(옛 글이면 내 저장을 '다른 곳에서 바뀜'으로 묻는다) */}}else await wdApi('/rest/v1/app_suborganization_timeline',{method:'POST',body:{organization_id:org,...body,sort_order:wdTimeline.length*10,created_by:wdUser.id}});if(wdTimeOrg!==org||wdOrg?.id!==org)return;wdModal('wdTimeModal',false);await wdLoad(org);document.querySelector('#wdTime').open=true}catch(e){wdToast(!base||here()?e.message||String(e):lostText(e))}finally{btn.dataset.saving='0';btn.disabled=false}}
async function wdDelTime(id,btn){await wdDelRow('timeline',id,btn)} // 다시 그리기는 아래 'kptu:org-records-changed' 다시 읽기(타임라인 펼침 그대로)
function wdBind(){document.addEventListener('change',e=>{const box=e.target.closest?.('#wdAffChoices [data-wd-aff]');if(!box)return;const id=box.value;wdRenderAffChoices(wdAffSelectedFromDom());document.querySelector(`#wdAffChoices [data-wd-aff][value="${CSS.escape(id)}"]`)?.focus()});document.addEventListener('keydown',e=>{if(e.target.closest?.('#wdMore [role="tablist"]'))wdTabKeys(e)});document.addEventListener('click',e=>{const b=e.target.closest?.('button,[data-ps-workplace-org]');if(!b)return;if(b.dataset.wdTab&&b.closest('#wdMore')){wdTab(b.dataset.wdTab);return}if(b.dataset.psWorkplaceOrg){if(!(wdDocked()&&wdTargetId===b.dataset.psWorkplaceOrg&&b.closest('#soOrganizationList')))wdOpen(b.dataset.psWorkplaceOrg,{picked:true});return}if(b.hasAttribute('data-wd-link-retry')){void wdRefreshLinks();return}if(b.hasAttribute('data-wd-open-retry')){if(wdTargetId)void wdOpen(wdTargetId);return}if(b.hasAttribute('data-wd-doc-retry')){void wdRefreshDocs();return}if(b.hasAttribute('data-wd-library')){void wdOpenLibrary();return}if(b.hasAttribute('data-wd-doc-add')){void wdOpenAddMenu(b);return}if(b.dataset.wdDocRemove){void wdRemoveDoc(b.dataset.wdDocRemove,b);return}if(b.dataset.wdClose){if(b.dataset.wdClose==='wdModal')wdClose();else if(b.dataset.wdClose==='wdTimeModal')wdTimeClose();else if(b.dataset.wdClose==='wdAffModal')void wdAffClose();else wdModal(b.dataset.wdClose,false);return}if(b.dataset.wdTimeEdit){wdOpenTime(b.dataset.wdTimeEdit);return}if(b.dataset.wdTimeDel){wdDelTime(b.dataset.wdTimeDel,b);return}if(b.dataset.wdUpDel){wdDelUpdate(b.dataset.wdUpDel,b);return}if(b.dataset.wdMemoDel){wdDelMemo(b.dataset.wdMemoDel,b)}});document.querySelector('#wdInboxSave')?.addEventListener('click',wdSaveInbox);document.querySelector('#wdInboxBig')?.addEventListener('click',()=>void wdOpenBig());document.querySelector('#wdTaskAdd')?.addEventListener('click',()=>wdTaskAction('add'));document.querySelector('#wdTaskLink')?.addEventListener('click',()=>wdTaskAction('link'));document.querySelector('#wdEditBasic')?.addEventListener('click',()=>wdSetBasicEditing(true));document.querySelector('#wdCancelBasic')?.addEventListener('click',()=>wdSetBasicEditing(false));document.querySelector('#wdSave')?.addEventListener('click',wdSave);document.querySelector('#wdAffManage')?.addEventListener('click',wdOpenAff);document.querySelector('#wdAffCreate')?.addEventListener('click',wdCreateAffTag);document.querySelector('#wdAffSave')?.addEventListener('click',wdSaveAff);document.querySelector('#wdAddTime')?.addEventListener('click',()=>wdOpenTime());document.querySelector('#wdTimeSave')?.addEventListener('click',wdSaveTime)}
// 폰 뒤로가기: 창 기록의 주인(mobile-modal-history.js)이 닫기 전에 이 창의 닫기를 부른다 — ✕와 같은 물음을 거치고, 읽던 것·쓰던 요약도 함께 정리된다.
wdInstall();document.querySelector('#wdModal').kptuBack=()=>wdClose();document.querySelector('#wdTimeModal').kptuBack=()=>wdTimeClose();document.querySelector('#wdTimeModal').kptuDrop=()=>wdModal('wdTimeModal',false);document.querySelector('#wdModal').kptuHold=()=>{const id=wdTargetId;return id?()=>wdOpen(id):null}; // 이 창 위의 연결 줄로 다른 화면에 갔다 돌아올 때(link-open.js)
wdMountAttach();wdMountTimePhotos();wdMountDayPick();document.addEventListener('click',wdReportClick);document.addEventListener('click',wdOrgMoreClick);window.addEventListener('kptu:organization-renamed',wdOnOrgRenamed);wdBind();wdBindDocDrop();wdBindLogDrop();wdUpBind();wdCtx();document.addEventListener('click',wdPendRetry);window.addEventListener('kptu:record-pending',wdPendStart);window.addEventListener('kptu:record-pending-end',wdPendEnd);watchUploads(()=>wdPaintPend());window.addEventListener('kptu:basket-links-changed',()=>{void wdRefreshLinks()});window.addEventListener('kptu:file-renamed',wdOnFileRenamed);window.addEventListener('kptu:record-lines-renamed',wdOnLinesRenamed);window.addEventListener('kptu:documents-changed',()=>{void wdRefreshDocs()});window.addEventListener('kptu:basket-notes-restored',()=>{void wdRefreshDocs()});window.addEventListener('kptu:document-categories-changed',()=>{wdRenderDocs()});window.addEventListener('kptu:before-reload',event=>{if(!wdHasUnsaved())return;if(!event.detail){event.preventDefault();return}event.detail.otherDraft=true/* 물음은 부른 쪽(version-notice.js)이 한 번만 */});window.addEventListener('kptu:drafts-discard',()=>{wdReloadAsked=true})/* 거기서 '저장 안 함'을 골랐다: 브라우저가 또 묻지 않게 */;window.addEventListener('beforeunload',event=>{if(!wdReloadAsked&&wdHasUnsaved()){event.preventDefault();event.returnValue=''}});for(const type of ['input','focusin'])document.addEventListener(type,event=>{if(event.target.closest?.('#wdModal,#wdTimeModal'))wdReloadAsked=false});let wdLeftAsked=false;/* 떠나기 물음에 [나가기]로 답한 이동: 닫으면서 또 묻지 않는다 */window.addEventListener('kptu:before-view-change',e=>{wdLeftAsked=e.detail?.confirmed===true});window.addEventListener('kptu:view-changed',()=>{const asked=wdLeftAsked;wdLeftAsked=false;if(wdTargetId)wdClose(asked,{keepInbox:true});wdPlace()});window.addEventListener('kptu:session-changed',()=>{if(wdSaveSameScope(wdSaveObservedScope))return;wdSaveObservedScope=null;wdSessionEpoch++;wdSaveAttempts.clear();wdInboxLost.clear();wdClose(true);wdInboxFor=null;wdInboxName='';wdBasicInputs.forEach(k=>{const input=document.querySelector('#wd'+k);if(input)input.value=''}) ;wdUser=null;wdWorkspace=null;wdRole=null;wdOrg=null;wdLinks=[];wdUpdates=[];wdPend=[];wdDocs=[];wdDocsError=false;document.querySelector('#wdUpdates')?.replaceChildren();const inbox=document.querySelector('#wdInboxText');if(inbox)inbox.value='';queueMicrotask(()=>wdCtx().catch(()=>{}))});

// ORG-PC좌우(2026-10-21): on a PC (761px~) the 담당조직 screen is the list on the left (suborganizations.js) and the chosen
// organization's detail on the right, the way the projects screen does it (UI-PC프로젝트좌우, project-system-v3.js placeDetail):
// the same detail element (#wdModal, drawn only by wdRender) moves into #wdDetailPane as a region instead of a dialog.
// Phones and a detail opened over another screen (basket, profile) keep the dialog.
// wdPlace() is the only place that moves it. The pane is laid out only by the split rule of suborganizations.css.
// FOLD-넓은화면 2차(S59-19, 요청함 11/06 01:18 ④): 칸 나누기는 PC 틀(761px~)만이 아니라 공용 판정(screen-width.mjs SPLIT_QUERY, 600px~)부터다.
// 펼친 폴드 기본 화면(약 690px, 폰 틀: 아래 탭·전환 줄)도 884·PC와 같은 '왼쪽 목록 | 오른쪽 상세' — 처음 열면 마지막으로 본 조직(없으면 첫 조직),
// 다른 줄을 누르면 같은 칸에서 바뀐다. 칸(role=region)은 창이 아니므로 뒤로가기 기록을 쌓지 않는다(mobile-modal-history.js): 뒤로가기 = 앞 화면.
// 폰 틀(600~760px)에서 화면에 붙어 따라오는 칸은 아래에 떠 있는 줄만큼 짧게(follow-pane.js narrow). 접은 폰(600px 미만)은 지금처럼 창.
const WD_PC=window.matchMedia?.(SPLIT_QUERY),WD_FRAME_PC=window.matchMedia?.('(min-width:761px)');
const wdLastOrg=lastSeen('organization');
let wdResuming=false;
const wdListIds=()=>[...document.querySelectorAll('#soOrganizationList [data-so-org]')].map(row=>row.dataset.soOrg);
const wdSplitWanted=()=>{const pane=document.querySelector('#wdDetailPane');return !!WD_PC?.matches&&window.KPTURouter?.current==='team'&&!!pane&&getComputedStyle(pane).display!=='none'};
const wdDocked=()=>document.querySelector('#wdModal')?.dataset.wdDocked==='1';
// UI-칸폭조절: the list | detail boundary can be dragged (split-resize.js, remembered per screen).
function wdSplit(){const sec=document.querySelector('#soTeamSection');if(sec)mountSplitResize({container:sec,name:'team',query:SPLIT_QUERY,label:word('담당조직 목록과 상세 칸 폭 조절'),list:()=>document.querySelector('#soOrganizationList'),pane:()=>document.querySelector('#wdDetailPane'),active:wdSplitWanted})}
// 폴드 펼침(이슈 5553): [전체 표]를 보는 동안 목록 옆 상세는 가려진 칸에 그대로 있다. 사람이 열지 않았는데(목록 다시 그림·접기) 표 위에 창으로 뜨지 않는다.
const wdBehindTable=()=>wdDocked()&&window.KPTURouter?.current==='team'&&!!document.querySelector('#soTeamSection.so-view-table');
function wdPlace(want=false){
  const m=document.querySelector('#wdModal'),pane=document.querySelector('#wdDetailPane');if(!m)return false;wdSplit();
  // UI-칸안스크롤하나로: PC는 화면 스크롤 하나. 상세 칸은 화면에 붙어 따라오고, 다른 조직을 열면 머리부터 보인다.
  if(pane&&wdSplitWanted()){followPane(pane,{reset:wdFollowed!==wdTargetId,narrow:!WD_FRAME_PC?.matches});wdFollowed=wdTargetId}
  const dock=wdSplitWanted(),open=!m.classList.contains('hidden');
  if(dock&&wdDocked()&&m.parentElement===pane){pane.classList.toggle('has-org',open);return true}
  if(!dock&&!wdDocked())return false;
  if(!dock&&!want&&WD_PC?.matches&&wdBehindTable())return false;
  if(dock){pane.append(m);m.classList.add('wd-docked');m.setAttribute('role','region');m.removeAttribute('aria-modal');m.dataset.wdDocked='1';pane.classList.toggle('has-org',open)}
  else{const over=[...document.querySelectorAll('body>.modal:not(.hidden)')].find(x=>x!==m)||null;document.body.insertBefore(m,over);/* 위에 떠 있던 창(교섭 건 등)은 그대로 위에 */if(over&&open)m.dataset.kptuHistoryUnder='1';else delete m.dataset.kptuHistoryUnder;m.classList.remove('wd-docked');m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');delete m.dataset.wdDocked;pane?.classList.remove('has-org')}
  wdDialog(m,open&&!dock,{restoreFocus:false});wdRenderDocs();wdPaintSelection();return dock
}
// UI-상세기록맨위(S64-19, 사용자 11/17 '기록이 맨 위로 오게'): 창(폰)과 PC 칸 모두 입력칸 → 기록 → 할 일 → 자료 → 사업 보고.
// 순서는 wdInstall의 HTML 순서 하나뿐이다(옮기는 코드·CSS order 없음) — Tab 순서도 보이는 순서와 같다.
// The list row of the organization shown on the right carries the selection (PC only); the list module paints it.
// ORG-PC상세정리 ①: the pane has no title of its own; the top line's place shows "담당조직 › 조직명" (topbar-actions.js).
function wdPaintSelection(){const m=document.querySelector('#wdModal'),open=!!m&&!m.classList.contains('hidden'),shown=wdDocked()&&open;if(!wdPlaced)window.KPTURouter?.setPlace?.('team',{org:open?wdTargetId:null});document.querySelector('#wdDetailPane')?.classList.toggle('has-org',shown);window.dispatchEvent(new CustomEvent('kptu:workplace-selection',{detail:{id:shown?wdTargetId:null}}));wdPaintWhere()}
function wdPaintWhere(){const m=document.querySelector('#wdModal'),shown=wdDocked()&&!!m&&!m.classList.contains('hidden')&&wdOrg?.id===wdTargetId;window.dispatchEvent(new CustomEvent('kptu:where-item',{detail:{view:'team',name:shown?wdOrg.name:null}}))}
// 주소에 적힌 조직이 목록에 없다(보관한 조직이거나 지운 조직): 있으면 열고, 없으면 다른 조직을 대신 열지 않고 노트와 같은 말로 알린다. 못 읽었으면 없다고 하지 않는다.
let wdLost=false;
async function wdOpenPlaced(id){let rows=null;try{rows=await wdApi(`/rest/v1/app_suborganizations?id=eq.${encodeURIComponent(id)}&select=id&limit=1`)}catch{/* 못 읽음 */}
 if(window.KPTURouter?.current!=='team'||wdTargetId)return;if(rows?.some?.(r=>r.id===id)){void wdOpen(id);return}
 window.KPTURouter?.setPlace?.('team',{org:null});notify(Array.isArray(rows)?word('조직을 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.'):word('조직을 불러오지 못했어요. 목록에서 다시 눌러 주세요.'),{record:false,error:!Array.isArray(rows)})}
// On a PC with nothing chosen: the last organization seen on this device, else the first one in the list.
function wdOpenFirst(){if(wdPlaced){const id=wdPlaced,ids=wdListIds();if(!ids.length||window.KPTURouter?.current!=='team')return;wdPlaced=null;if(ids.includes(id)&&!wdTargetId){void wdOpen(id);return}if(!wdTargetId){wdLost=true;void wdOpenPlaced(id);return}}if(wdLost||wdResuming||!wdSplitWanted()||wdTargetId)return;const id=wdFirstId();if(id)void wdOpen(id)}
// 저절로 여는 길은 묻지 않는다: 쓰던 조직이 있으면 그 조직, 목록에 없으면 열지 않음('').
function wdFirstId(){const ids=wdListIds(),held=wdInboxDirty()?wdInboxFor:null;if(held&&!ids.includes(held))return '';const last=held||wdLastOrg.read(wdUser?.id||wdRt.session?.read?.()?.user?.id);return ids.includes(last)?last:ids[0]||''}
window.addEventListener('kptu:suborganizations-rendered',()=>{wdPlace();wdPaintSelection();wdPaintOrgMore();wdOpenFirst()});
// 표를 보다 접으면 뒤에 있던 상세는 닫는다(쓰던 기록 글은 그 조직 몫으로 남는다). 고치던 기록이 있을 때만 창으로 내보인다(글을 잃지 않게).
WD_PC?.addEventListener?.('change',()=>{if(!WD_PC.matches&&wdTargetId&&wdBehindTable()&&!wdUnsaved({inbox:false}).length)wdClose(true,{keepInbox:true});wdPlace();wdOpenFirst()});
// 폰 틀 ↔ PC 틀(760/761px)을 넘으면 칸이 붙는 모양(아래 떠 있는 줄만큼 짧게)만 다시 맞춘다.
WD_FRAME_PC?.addEventListener?.('change',()=>{wdPlace()});

// UI-PC프로젝트좌우: a 🧺 record opened from the 담당조직 screen comes back to this organization at the same scroll
// (the note's "← (조직)으로 돌아가기", browser or phone back, or the 담당조직 tab).
// A back arrives as popstate: open after its listeners, or the shared phone history (mobile-modal-history.js) takes the
// just-opened dialog for one that back should close.
async function wdResume(){const o=takeBasketReturn('team',wdRecordRt);if(!o){wdPlace();return void wdOpenFirst()}wdResuming=true;try{await new Promise(resolve=>setTimeout(resolve));if(window.KPTURouter?.current!=='team')return;await wdOpen(o.id)}finally{wdResuming=false}if(wdOrg?.id!==o.id||window.KPTURouter?.current!=='team')return;const set=()=>{const m=document.querySelector('#wdModal'),card=m?.querySelector('.modal-card'),pane=document.querySelector('#wdDetailPane'),list=document.querySelector('#soOrganizationList');if(pane)pane.scrollTop=o.scroll?.pane||0;if(list)list.scrollTop=o.scroll?.list||0;if(card)card.scrollTop=o.scroll?.card||0;if(m)m.scrollTop=o.scroll?.modal||0;window.scrollTo({top:o.scroll?.page||0,behavior:'instant'})};set();requestAnimationFrame(set)}
window.KPTURouter?.on?.('team',()=>{wdLost=false;void wdResume()});
// NAV-PC뒤로직전: ‹ › over the 담당조직 picked on the PC pane opens that organization again; one no longer in the list leaves the list only.
function wdShowPicked({org}={}){if(!wdDocked())return true;if(!org)return wdTargetId?wdClose():true;if(wdTargetId===org&&!document.querySelector('#wdModal')?.classList.contains('hidden'))return true;const ids=wdListIds();if(!ids.length){wdPlaced=org;return true}if(!ids.includes(org))return wdTargetId?wdClose():true;if(!wdConfirmDiscard())return false;void wdOpen(org,{asked:true});return true}
window.KPTURouter?.pick?.on?.('team',wdShowPicked,{inPane:()=>!WD_PC||WD_PC.matches});
window.KPTUWorkplace={open:wdOpen,ahead:wdAhead,openMemo:wdOpenMemo,closeGone:wdCloseGone,openRecord:wdOpenRecord};
// NAV-새로고침제자리: on a reload of 담당조직 the screen is shown before this module loads, so its view hook does not run and the list may
// already be drawn: the organization written in the address is opened here. A list drawn later opens it through kptu:suborganizations-rendered.
// PERF-첫로딩 P5: this module now loads after the list is shown (suborganizations.js), so on 담당조직 it also does what the missed
// view hook would have done (PC: the last-seen or first organization on the right).
if(window.KPTURouter?.current==='team'){if(wdPlaced){wdPlace();wdOpenFirst()}else void wdResume()}
