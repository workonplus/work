import {MENU_WORDS} from './menu-words.mjs';
import {mountLibraryDriveLine} from './library-drive-line.js'; // S69-20 ①: 자료실 저장 위치 한 줄(구글 드라이브 폴더 열기)
import {readDocuments,DOCUMENT_LIST_FIELDS} from './report-list-read.js'; // APP-낭비줄이기 ①: 자료 목록은 쓰는 열만(글자 본문 열 제외). 나가는 데이터 09: 한 건 읽기·저장 답도 같은 칸(파일 속 글자 제외)
import './enter-save.js'; // UI-엔터저장: shared Enter-to-save rule for the data-enter-save roots below
import {placeMenuBox,bottomInset} from './anchored-popup.js'; // STD-C12: 메뉴 위아래 자리 공용
import {renderFilterChips} from './filter-chips.js';
import {uploadTimeoutMs} from './upload-budget.mjs';
import {floatingWindowOpen} from './open-window.mjs'; // ★LIB-바깥파일놓기안됨: 칸에 붙인 창(사업 보고 결과 등)은 열린 창으로 치지 않는다
import {sendUpload} from './upload-send.mjs';
import {trackUpload,setUploadRetry,mountUploadRows,paintUploadLine,watchUploads,announceDock,DOCK_DONE_MS} from './upload-progress.js';
import {createMeetingSend,createAppHandoff,bindAppJobs,sendDoneLine,sendFailLine,sendHandedLine,sendHandingLine} from './meeting-send.mjs'; // BIZ-저장먼저닫기: 사업 보고 사진·자료 한 묶음 올리기(뒤 줄)
import {appUpload,uploadReasonText} from './app-upload.js'; // APP-뒤에서올리기 PR-2: 폰 앱 다리(있으면 넘긴다)
import {openReport} from './report-open.js';
import {readView,saveView,orderedGroups} from './library-view-pref.js';
import {readReceiveFolder,saveReceiveFolder,liveReceiveFolder,outsideDocuments,RECEIVE_MARK} from './library-receive.js'; // LIB-받는폴더(S59-11)
import {recentFolded,toggleRecentFolded} from './recent-fold.js';
import {FOLDER_EMPTY_TEXT} from './folder-tree-ui.mjs';
import {rowDotsShown,mouseOnly} from './input-kind.mjs'; // UI-PC줄⋯없앰(S73-137): 마우스 기기는 자료 줄·폴더 줄 ⋯ 없이 우클릭
import {appMenuPoint} from './row-menu.js';
import {walkTo,walkUp,walkUpLabel} from './folder-walk.mjs';
import {bindEdgeBack} from './edge-back-swipe.js';
import {chevHtml} from './fold-chevron.mjs';
import {isNewUpload,rememberFolder,cleanRecentFolders} from './library-move.mjs';
import {recentHtml,recentSettled} from './library-recent.js';
import {readFirstDocs,stubMeetings,markPart,holdPresses} from './library-first.mjs'; // 요청 5422: 첫 화면에 보이는 몫만 먼저
import {listHeld} from './list-sync.mjs';
import {waitHtml,failHtml} from './wait-state.js';
import {hiddenCategories,activeSubcategory,chipOrder,categoryCounts} from './category-chips.js';
import {createChoiceSheet} from './choice-sheet.js';
// S52-01 ③c UI-사업영역조직고르기창: 자료 올리기·정보 수정의 사업영역, 여러 개 바꾸기의 사업영역·담당조직은 모든 화면과 같은 고르기 창.
import {openAreaOrgPicker,usedKeysNow,warmUsedKeys,catalogAreas,orderedOrgGroups,areaTree,areaChipText} from './area-org-picker.js';
import {pickedFrom,offFrom,togglePick,isPicked,pickLabel,pickValue,pickCount} from './library-category-pick.mjs';
import {nodeDocumentIds,toggleAll,allSelected,someSelected,pruneSelected,rangeIds} from './library-select.js';
import {readTrashKind} from './trash-rpc.js'; // TRASH-자료실자료 ③: '휴지통 N' 건수만 여기서 읽는다(휴지통 창·지우기 길 library-trash.js는 누를 때 부른다)
import {DOCUMENT_TRASH_KIND,DOCUMENT_TRASH_KEY,TRASH_STATE} from './project-trash-model.mjs';
import {isLibraryPhoto,hydrateLibraryThumbs} from './library-photo.js';
import {isPictureDoc} from './photo-fold-model.mjs'; // LIB-사진숨김: 묶음 안 사진은 줄에서 빼고 끝에 '사진 n'
import {photoToggleHtml,photoTilesHtml,bindPhotoTileMenus} from './photo-fold.js';
import {createLibraryNotes,workFolderRows} from './library-notes.js'; // WORKNOTE PR-3(요청 4393): 업무 메모 노트 줄(읽기·줄·메뉴·동작 — 그리기는 여기 하나)
import {GOTO_FOLDER_LABEL,flashRow} from './goto-folder.mjs'; // LIB-최근폴더로가기(S61-12): 메뉴 맨 위 [폴더로 가기]
import {foldPhotoSets,isPhotoSet,photoMeetingChunks} from './library-photoset.mjs';
import {twinPlan,withTwins} from './library-twins.mjs';
import {folderPick,isFolderPick,splitPicks,topPicked,pickCountLabel,looseDocs} from './library-pick-folders.mjs';
import {reportPhotosHtml,mountReportPhotos} from './report-photos.js';
import {OUTSIDE_KEY as OUT_KEY,GROUP_BY,GROUP_LABELS,fileKindOf,buildTree,treeHtml,folderCountOf,folderSuggestions,keys as luTreeKeys,walk as luTreeWalk,matchedKeys,pathTo,documentsInTrashedFolders,nextSortOrder,folderDepth,FOLDER_DEPTH} from './library-tree.js';
import {mountLibraryFolders} from './library-folders.js';
import {createReceiveSort,sortButtonHtml,createTidySuggest,TIDY_LABEL} from './library-sort.js'; // LIB-받는폴더나누기(S60-18)·LIB-정돈제안(S61-13)
import {readLibraryFolders,readLibraryFolderItems,createLibraryFolder} from './library-folder-data.js';
import {createSelectMode} from './select-mode.js';
import {bindMarquee,onGrip} from './marquee-select.js';
import {bindRowSwipe,PICK,RENAME,DELETE} from './row-swipe.js';
import {announceUploaded,openInLibrary} from './upload-done.js';
import {folderTrail,folderPathHtml,collapseSteps,moreStepHtml} from './folder-path.mjs';import './folder-path-more.js';
import {bindFolderPinch} from './folder-pinch.js';
import {fillGestureArea,settleGestureAreas} from './gesture-fill.js';
import {SPLIT_QUERY,NARROW_QUERY} from './screen-width.mjs';
import {viewPrefs} from './view-prefs.js';
import {mountLibraryCardSize} from './library-pane-size.js'; // S69-29 한 칸 탐색기: 나무 폭·카드 높이 끌기
import {createLibraryTwo} from './library-two-pane.js';
import {iconHtml,treeIconHtml} from './tree-icons.js';
import {patchHtml} from './dom-patch.mjs';
import {ftBindTreeArrows,ftKeepPlace,ftExplorePress} from './folder-tree-press.mjs'; // UI-폴더누르기한규칙: 폴더 누르기 = 그 자리 펼치기·접기(들어가지 않음), ←/→
import {ftFolderRowHtml,ftTrashRowHtml} from './folder-tree-ui.mjs'; // 공용 폴더 줄(노트·파일·사진과 같은 부품)
import {createAnchoredMenu,moveMenuTrigger} from './anchored-menu.js';
import {notify,NOTICE_UNDO_MS,askConfirm,askActions,recordUndo,dropUndo} from './small-notice.js';
// UI-알림창정리(자료실): 파일 열기·내려받기·Drive 열기 실패는 브라우저 기본 알림창 대신 위쪽 작은 알림(오류 5초).
const luErrorNotice=message=>notify(message,{error:true});
import {takeLibraryDocumentRequest,takeLibrarySelectionRequest,takeLibraryFolderRequest} from './basket-library-send.js';
import {isHwpName,requestHwpEdit} from './hwp-drive.js';
import {pressFile,downloadFile,documentBlob,openInDrive,canOpenInDrive,fileAttrs,driveOpenUrl} from './file-actions.js';
import {registerScreenFind,refreshScreenFind,toolsBox,findFor} from './screen-find.js'; // S70-54 UI-검색창하나로
import {takeLibraryUploadRequest} from './library-upload-request.js';
import {normalizeUploadMeeting,uploadMeetingLabel} from './library-upload-meeting.mjs';
import {isPhotoFile,photoUploadFields} from './activity-photo-model.mjs';
import {normalizeUploadOrganization,uploadOrganizationLabel,linkUploadedDocument} from './library-upload-organization.js';
import {pickMyOrganizations} from './my-organizations.js';
import {fileLine,bindDropTarget} from './meeting-compact.js';
import {visibleEntries,entryState,deleteLabel,isKept} from './library-prev-model.mjs';
import {isInside,hasChildFolders} from './weekly-save-folder-model.mjs'; // S70-11: 주간보고 저장 폴더 메뉴 줄을 보일 곳
import {weeklyRoleOf,documentCategories,topDocumentCategories,orderedDocumentCategories,categoryOf,topCategoryOf,categoryLabel,categoryOptions,categoryTag,loadDocumentCategories,subcategoriesOf,categoryParent,categoryLeaf} from './document-categories.js';
import {renameBody,undoSnapshot,undoBody,rowMatches,fileNameShown} from './library-rename.js';
import {markRenameHost,openRenameEditor} from './file-rename.js';
import {mountCategoryEditor} from './document-category-editor.js';
import {startAutoTextRead} from './document-text-read.js';
import {fillLibraryDocument,keptFields,originAfterEdit,autoTidyLibrary,reclassifyLibraryDocument} from './library-ai-fill.js';
import {memosNow,loadMemos} from './memo-store.js';
import {readDroppedEntries,readPickedFiles,planFolderUpload,isBigFolder,skippedCount,skippedText,takenRoots,buildFolders,folderIdOf} from './library-folder-upload.mjs'; // S69-23 폴더째 올리기
import {bindLibraryDrop,groupDropTarget,paneDropAt,placeDropTarget,runDropUpload,resultText as luDropResultText,DROP_HINT} from './library-drop.js';
import {word} from './brand/brand.mjs';
import {fullApp} from './my-features.js';
import {aiOn} from './ai-on.mjs';
import {bindSelectKeys,bindEscClear,renameTarget,confirmDelete} from './select-keys.js'; // UI-목록공용키(S70-18)·K1 지우기 한 규칙(I-6)
import {fitSelectBar, paintSelectAll, bindSelectBarMenu, isBarMenuEvent} from './select-bar.js'; // UI-고르기막대(S69-85): 선택 막대 한 줄 맞추기 · PCM3 막대 [메뉴]
import {createDriveAuto,changedLine as luAutoChangedLine} from './library-drive-auto.mjs'; // S70-73 LIB-드라이브자동등록
import {onResume} from './load-deadline.js';
const LU_SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const LU_KEY='sb_publishable_X-0lXJztIQUriUidBZ1PLQ_QemTRSpA';
let luSession=null,luUser=null,luWorkspace=null,luRole=null,luDocuments=[],luUploadEntries=[],luCategoryOff=new Set(),luCategorySub='',luOrganization=null,luCategoryEditor=null,luEditOriginal=null,luEditBaseline=null;
let luEditSequence=0,luEditView=0,luEditor=null,luEditObservedScope=null;const luEditAttempts=new Map();
// These tokens own only the lifetime of in-flight UI work, not deletion authority.
// 뒤에서 올리는 중(luBackSending)에도 묻는다: 예전에는 올리는 동안 등록 창이 열려 있어 같은 물음이 떴다. 새로 고치면 줄에 선 파일은 알림 없이 사라진다(줄은 메모리뿐).
window.addEventListener('kptu:before-reload',event=>{if((luUploadEntries.length&&!document.querySelector('#documentModal')?.classList.contains('hidden'))||luBackSending.size)event.detail.otherDraft=true});
// 로그인 세션은 runtime-client.js(KPTURuntime.session) 한 곳에서 읽고 갱신한다.
// 이용자 기능 줄이기(이슈 5071): 전체 기능이 아닌 계정의 업무 자료는 보기 전용(목록·찾기·열어 보기·내려받기·드라이브에서 열기). 쓰는 단추·메뉴·끌기·고르기·자동 정리는
// 그리지 않고 부르지도 않는다 — 판정은 이 한 줄. 회의·조직 화면이 부르는 첨부 올리기(KPTULibrary)는 남기는 기능이라 막지 않는다.
const luWrite=()=>fullApp(window.KPTURuntime);
function luRead(){return window.KPTURuntime?.session?.read?.()||null}
async function luEnsure(){if(window.KPTURuntime?.session){const ok=await window.KPTURuntime.session.ensure();luSession=window.KPTURuntime.session.read();return ok}luSession=luRead();return !!luSession}
async function luApi(path,{method='GET',body=null,prefer='',expectedSessionEpoch=null,singleFlight=true,refreshSession=true,timeoutMs,keepalive=false}={}){if(window.KPTURuntime?.api)return window.KPTURuntime.api(path,{method,body,prefer,expectedSessionEpoch,singleFlight,refreshSession,...(timeoutMs?{timeoutMs}:{}),...(keepalive?{keepalive}:{})});if(!(await luEnsure()))throw new Error('로그인이 필요합니다.');const form=body instanceof FormData,h={apikey:LU_KEY,Authorization:'Bearer '+luSession.access_token};if(!form)h['Content-Type']='application/json';if(prefer)h.Prefer=prefer;const r=await fetch(LU_SB+path,{method,headers:h,body:body===null?null:(form?body:JSON.stringify(body)),cache:'no-store'});const t=await r.text();let d;try{d=t?JSON.parse(t):null}catch{d=t}if(!r.ok)throw new Error(d?.message||d?.error_description||d?.hint||('요청 실패 '+r.status));return d}
function luEsc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function luSize(n){n=Number(n)||0;if(!n)return'';if(n<1024)return n+'B';if(n<1048576)return(n/1024).toFixed(1)+'KB';return(n/1048576).toFixed(1)+'MB'}
function luCatalog(){const s=window.KPTUProjectCatalog?.snapshot?.();return s?.loaded&&s.workspaceId===luWorkspace&&s.userId===luUser?.id?s:null}
async function luLoadProjects(force=false){const c=window.KPTUProjectCatalog;if(!c||!luWorkspace||!luUser?.id)return null;try{return await c.load({workspaceId:luWorkspace,userId:luUser.id,force})}catch(e){console.error('library project catalog load failed',e);return null}}
function luProjectRows(){const c=window.KPTUProjectCatalog;return (luCatalog()?.tree||[]).map(({project,depth})=>({value:project.id,label:c.label(project.name||word('이름 없는 사업영역'),depth),depth}))}
// PRJ-3단 (사용자 결정 2, 추천안): a project chosen in the filter shows its own documents and those of every project under it
// (a 1st level → its 2nd and 3rd levels; a 2nd level → its 3rd level). A stale id (not in the tree) matches itself only.
function luProjectScope(pid){if(!pid||pid==='all')return null;const rows=luProjectRows(),i=rows.findIndex(r=>r.value===pid),out=new Set([pid]);if(i>=0)for(let j=i+1;j<rows.length&&rows[j].depth>rows[i].depth;j++)out.add(rows[j].value);return out}
function luIsSelectableProject(id){return !id||luProjectRows().some(r=>r.value===id)}
function luProjectName(id){if(!id)return'';if(!luCatalog())return word('사업영역 연결');const d=window.KPTUProjectCatalog.describe(id);if(d.kind==='active')return d.name||word('이름 없는 사업영역');if(d.kind==='archived')return '[보관됨] '+(d.name||word('이름 없는 사업영역'));if(d.kind==='legacy')return '[이전 공간] '+(d.name||'이름 없음');return word('[확인할 수 없는 사업영역]')}
function luOption(value,label,selected,attrs=''){return `<option value="${luEsc(value)}"${value===selected?' selected':''}${attrs}>${luEsc(label)}</option>`}
function luIsDriveAuthError(e){return e?.status===424||/token has been expired or revoked|invalid_grant|Google Drive 토큰 갱신/i.test(String(e?.message||''))}
async function luReconnectDrive(scope){const isCurrent=scope?.isCurrent||(()=>true);if(!isCurrent())return false;if(!['owner','admin'].includes(luRole)){notify('Google Drive 연결이 만료됐어요. 관리자에게 Drive 재연결을 요청해 주세요.',{error:true});return false}try{const {googlePlatform}=await import('./google-link.js');if(!isCurrent())return false;const d=await luApi('/functions/v1/public-policy-drive',{method:'POST',body:{action:'drive-start',platform:googlePlatform()},...(scope?{expectedSessionEpoch:scope.expectedSessionEpoch}:{})});if(!isCurrent())return false;const url=d?.url||d?.auth_url;if(!url)throw new Error('Google Drive 연결 주소를 받지 못했어요.');location.href=url;return true}catch(e){if(isCurrent())notify(e.message||String(e),{error:true});return false}}
async function luMaybeReconnectDrive(e,scope){const isCurrent=scope?.isCurrent||(()=>true);if(!isCurrent()||!luIsDriveAuthError(e))return false;if(!['owner','admin'].includes(luRole))return false;const next=scope?'재연결 후 자료 목록과 원본 상태를 먼저 확인해 주세요.':'재연결 후 같은 작업을 다시 실행하면 됩니다.';if(!(await askConfirm(document.activeElement,{text:'Google Drive 연결이 만료됐습니다. 지금 관리자 계정을 다시 연결할까요?',note:next,ok:'다시 연결'}))||!isCurrent())return false;return await luReconnectDrive(scope)}
function luHandleDriveReturn(){const u=new URL(location.href),result=u.searchParams.get('drive');if(!result)return;const photos=u.searchParams.get('photos');if(result==='connected'&&photos==='scope_missing')setTimeout(()=>notify('Google Drive를 다시 연결했어요. 사진 권한 칸이 빠져 사진 메뉴 구글 드라이브만 권한 없음이에요(다시 연결 때 모두 체크).',{error:true}),0);else if(result==='connected')setTimeout(()=>notify('Google Drive를 다시 연결했어요. 업로드·삭제를 다시 해 주세요.'),0);else{const reason=u.searchParams.get('reason')||'';void import('./google-connect-return.js').then(m=>m.googleReturnText(reason)).catch(()=>'').then(text=>notify(text||'Google Drive를 다시 연결하지 못했어요. 다시 시도해 주세요.',{error:true}))}u.searchParams.delete('drive');u.searchParams.delete('reason');u.searchParams.delete('photos');history.replaceState({},'',u.pathname+(u.searchParams.toString()?'?'+u.searchParams.toString():'')+u.hash)}

async function luContext(){if(!(await luEnsure()))return false;const shared=window.KPTURuntime?.context?.read?.()||window.__KPTU_BOOT_CONTEXT__;if(shared?.user?.id&&shared?.workspace?.id){luUser=shared.user;luWorkspace=shared.workspace.id;luRole=shared.membership?.role||null}else{luUser=await luApi('/auth/v1/user');if(!luUser?.id)return false;const ms=await luApi('/rest/v1/app_workspace_members?user_id=eq.'+luUser.id+'&select=workspace_id,role&limit=1');if(!ms?.length)return false;luWorkspace=ms[0].workspace_id;luRole=ms[0].role||null}return true}
function luProjectOptions(selected='',{keepStale=false}={}){const rows=luProjectRows(),stale=keepStale&&selected&&!rows.some(r=>r.value===selected);return luOption('',word('사업영역 없음'),selected)+(stale?luOption(selected,luProjectName(selected),selected,' data-lu-stale-project="1"'):'')+rows.map(r=>luOption(r.value,r.label,selected,` data-depth="${r.depth}"`)).join('')}
function luRenderUploadProject(selected){const s=document.querySelector('#docProject');if(!s)return;const current=selected??s.value??'';s.innerHTML=luProjectOptions(current);s.value=luIsSelectableProject(current)?current:'';luAreaButton(s)}
// S52-01 ③c: 사업영역 칸(#docProject·#libraryEditProject)은 값을 가진 <select>가 그대로 주인이고(다른 화면이 option을 넣고 change를 보냄),
// 화면에는 그 옆의 칸 모양 단추 하나만 보인다. 단추를 누르면 공용 고르기 창(하나만, 맨 위 '사업영역 없음')이 뜨고, 고르면 <select> 값을 바꾸고
// change를 보낸다. 단추 글자는 고른 사업영역('상위 › 하위') 또는 '사업영역 없음'. 값을 바꾸는 곳은 모두 luAreaButton/luPaintAreaButton을 부른다.
const luAreaPath=id=>{const rows=luCatalog()?.tree||[];return id&&rows.length?areaChipText(areaTree(catalogAreas(rows)),'p:'+id):''};
function luPaintAreaButton(select){const b=select?._luAreaBtn;if(!b)return;const v=select.value||'',name=v?(luAreaPath(v)||select.selectedOptions?.[0]?.textContent||luProjectName(v)):word('사업영역 없음');b.textContent=name;b.title=v?name:'';b.classList.toggle('is-empty',!v);b.setAttribute('aria-label',word('사업영역: ')+name);b.disabled=!!select.disabled}
function luAreaButton(select){
  if(!select)return;
  if(!select._luAreaBtn){const b=document.createElement('button');b.type='button';b.className='secondary field-btn lu-area-pick';b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-expanded','false');select.hidden=true;select.after(b);select._luAreaBtn=b;
    select.addEventListener('change',()=>luPaintAreaButton(select));b.addEventListener('click',()=>void luOpenAreaPick(select,b))}
  luPaintAreaButton(select);
}
async function luOpenAreaPick(select,button){
  if(button.disabled)return;
  if(!luCatalog())await luLoadProjects();
  const rows=luCatalog()?.tree||[],used=await usedKeysNow().catch(()=>[]);
  if(!button.isConnected||!select.isConnected)return;
  const v=select.value||'';
  await openAreaOrgPicker({kind:'area',trigger:button,areas:catalogAreas(rows),selected:v?['p:'+v]:[],used,multi:false,none:true,
    onCommit:keys=>{if(!select.isConnected)return;const k=[...keys][0]||'',id=k.startsWith('p:')?k.slice(2):'';if(id&&![...select.options].some(o=>o.value===id))select.add(new Option(luProjectName(id),id));select.value=id;select.dispatchEvent(new Event('change',{bubbles:true}))}});
}
// LIB-토글트리: 프로젝트 칩 줄([프로젝트]·[세부])은 트리가 대신한다. #documentProject는 다른 화면(프로젝트 상세의 자료 "전체 보기")이
// 프로젝트 하나로 걸러 열 때만 보이는 한 줄 [전체 | 그 프로젝트]이다(담당조직 거르기와 같은 모양). 값(host.value)은 그대로 프로젝트 id다.
function luRenderProjectFilter(){
  const host=document.querySelector('#documentProject');if(!host)return;
  if(!host._luChips){const s=document.createElement('span');s.className='lu-filter-label';s.setAttribute('aria-hidden','true');s.textContent=word('사업영역');host._luChips=document.createElement('div');host.replaceChildren(s,host._luChips)}
  const pid=host.value&&host.value!=='all'?host.value:'';
  if(!pid){host.value='all';host.hidden=true;return}
  host.hidden=false;
  const d=window.KPTUProjectCatalog?.describe?.(pid),parent=d?.kind==='active'&&d.project?.parent_id?window.KPTUProjectCatalog.describe(d.project.parent_id):null;
  const name=d?.kind==='active'?(parent?.name?parent.name+' › ':'')+(d.name||word('이름 없는 사업영역')):luProjectName(pid);
  renderFilterChips(host._luChips,{label:word('사업영역 필터'),controls:'documentList',small:true,value:pid,options:[{value:'all',label:'전체'},{value:pid,label:name}],onChange:value=>{host.value=value;luRenderLibrary()}});
  host.value=pid;
}
// UI-바구니첨부메모 ⑪: 거르는 칩은 분류 7개(저장 값은 그대로, 화면에서 7개로 대응).
// UI-PC자료실 C: 자료 분류 칩은 여러 개를 함께 켜고 끈다(aria-pressed). 자료실에 들어올 때마다 기본 상태 = [회의]만 꺼짐.
// [전체]는 모두 켜졌을 때 눌림으로 보이고, 누르면 모두 켬 ↔ 기본 상태. 꺼 둔 분류는 이름으로 기억해 새로 만든 분류는 켜진 채로 보인다.
const LU_DEFAULT_OFF=Object.freeze(['회의']);
// 다른 화면이 담당조직으로 걸러 자료실을 열 때는 모든 분류를 켠 채 들어온다(들어올 때의 기본 상태 대신).
let luEnterAllOn=false;
let luBooted=false; // STAB110a: luInit이 처음 자료를 다 받았는지(아래 luRenderLibrary 설명)
// LIB-보기기억(2026-10-23 사용자 요청 11:47): 들어올 때의 기본 상태 = 서버에 기억해 둔 종류 칩(없으면 [회의]만 꺼짐). 묶기도 같다.
// luRemembered = 마지막으로 읽거나 저장한 {groupBy?, categoriesOff?}. luViewHold = 이번 방문에서 사용자가 고르거나 다른 화면이 정해 준 뒤라 서버 값으로 덮지 않는다.
let luRemembered=null,luViewHold=false,luViewOwner='',luViewTimer=0,luViewChain=Promise.resolve();const luViewPending=new Set();
const luDefaultOff=()=>new Set(luRemembered?.categoriesOff??LU_DEFAULT_OFF);
// LIB-폴더로옮기기: '최근 넣은 폴더'(맨 앞이 가장 최근, 최대 5). 서버(app_profiles.library_view.recent_folders)에 기억하고, 서버가 아직 그 칸을 받지 못하면(DB 적용 전) 이번 방문 동안만 화면에 둔다.
let luRecentFolders=[],luRecentRejected=false;
// LIB-폴더보기 칩 순서(08:25 ②, 11:53 결정 ①): 묶기 칩 순서. 처음은 [폴더] 맨 앞. 꾹 눌러(PC는 끌어) 옮기면 서버(library_view.group_order)에 기억하고,
// 서버가 아직 그 칸을 받지 못하면(DB 적용 전) 이번 방문 동안만 화면에 둔다. null = 고른 적 없음(기본 순서).
let luGroupOrder=null,luOrderRejected=false;
let luQuery='';// S70-54 UI-검색창하나로: 자료실 찾기 글자(맨 위 칸이 겸함, 화면 메모리만). 옛 #documentSearch 칸 자리.
// S70-54: 맨 위 칸 = '자료실에서 찾기'(치면 luQuery → luRenderLibrary, 옛 칸이 하던 그대로). 위 줄 오른쪽 [한 칸|두 칸]·[+]·⋯(.lu-head-actions)와
// [결과 n개 모두 선택]은 맨 위 줄 단추 자리(screen-find.js 상자)에 산다. 본문 첫 줄(.lu-search-row)은 [사업영역 ▾][분류 ▾] 고르기만.
const luTools=toolsBox('library','library');
{const actions=document.querySelector('#libraryView .lu-head-actions');if(actions)luTools.append(actions)}
// S70-67 SEARCH-비슷한것찾기: 자료 거르기(luRenderLibraryNow)는 공용 판정(findFor — 띄어쓰기 무시·오타·초성·앞부분, 비슷한 말·기간), 맞은 부분 굵게.
registerScreenFind('library',{label:'업무 자료에서 찾기',active:()=>window.KPTURouter?.current==='library',value:()=>luQuery,marks:'#documentList [data-lu-document]',
  apply:(raw,{again}={})=>{const next=String(raw??'');if(next===luQuery&&!again)return;luQuery=next;luRenderLibrary()}});
function luPushRecentFolder(id){luRecentFolders=rememberFolder(luRecentFolders,id);luViewPending.add('recent');clearTimeout(luViewTimer);luViewTimer=setTimeout(luFlushView,400)}
// 걸러 보는 중인지 가를 때 비교하는 '들어올 때의 칩 상태'(고른 칩이 이것과 다르면 맞는 자료가 든 토글을 펼친다).
let luBaselineOff=new Set(LU_DEFAULT_OFF);
function luResetCategories(){luCategorySub='';luCategoryOff=luEnterAllOn?new Set():luDefaultOff();luBaselineOff=luDefaultOff();luEnterAllOn=false}
luResetCategories();
// 분류 칩 기본 상태는 다른 화면에서 자료실로 들어올 때만 되돌린다. 로그인 정보 갱신 등으로 자료실을 그대로 다시 그릴 때는 고른 칩을 지킨다.
let luEntering=false;
// LIB-소분류: 칩 줄은 큰 분류만이고, 큰 분류 하나만 켜면 그 아래 소분류 줄(category-chips.js). 고른 소분류(luCategorySub)는 자료실을 보는 동안만 기억한다
// (서버에 기억하는 건 큰 분류 칩 상태뿐). 자료는 '숨길 분류 모음'(전체 이름)으로 거른다.
const luHiddenCategories=()=>hiddenCategories(topDocumentCategories(),luCategoryOff,luCategorySub);
const luCategoryShown=(name,hidden=luHiddenCategories())=>!hidden.has(name);
// LIB-거르기전체(2026-10-23 사용자 확정 11:46): [전체]는 맨 앞 칩. 모두 켜졌으면 누르면 모두 끄고, 일부만 켜졌거나 모두 꺼졌으면 누르면 모두 켠다.
// 일부만 켜진 상태는 칩이 반쯤 찬 모양(aria-pressed="mixed"). 모두 끄면 목록 자리에 '고른 분류 없음' 한 줄.
// 사용자가 묶기·종류 칩을 고르면 0.4초 뒤 서버에 기억한다(바꾼 칸만 새로 쓰고 나머지는 기억해 둔 값 그대로). 못 쓰면(칸이 아직 없음 등) 화면은 그대로 동작한다.
function luUserChangedView(field){luViewHold=true;luViewPending.add(field);clearTimeout(luViewTimer);luViewTimer=setTimeout(luFlushView,400)}
function luFlushView(){
  clearTimeout(luViewTimer);luViewTimer=0;
  if(!luViewPending.size||!luViewOwner)return;
  const fields=new Set(luViewPending);luViewPending.clear();
  const next={};
  // LIB-폴더묶기기억(2026-10-26 사용자 결정 '기억'): 폴더 묶기도 다른 묶기와 똑같이 서버에 저장한다.
  const previous=luRemembered;
  const group=fields.has('groupBy')?luGroupBy:luRemembered?.groupBy;if(group!==undefined)next.groupBy=group;
  const off=fields.has('categories')?topDocumentCategories().filter(n=>luCategoryOff.has(n)):luRemembered?.categoriesOff;if(off!==undefined)next.categoriesOff=off;
  if(!luRecentRejected&&(luRecentFolders.length||luRemembered?.recentFolders!==undefined))next.recentFolders=[...luRecentFolders];
  if(!luOrderRejected&&luGroupOrder)next.groupOrder=[...luGroupOrder];
  luRemembered=next;
  luViewChain=luViewChain.then(async()=>{
    let sent=next,result=await saveView(sent);
    // DB 검사가 아직 recent_folders를 받지 않는 서버(적용 전)면 400이다. 그 칸만 빼고 다시 보내 묶기·종류 칩 기억은 지키고, 최근 폴더는 이번 방문 동안만 화면에 둔다.
    // group_order도 같다(20261028140000 적용 전): 그 칸만 빼고 다시 보내고 칩 순서는 이번 방문 동안만.
    if(result.status==='pending'&&sent.groupOrder!==undefined){luOrderRejected=true;sent={...sent};delete sent.groupOrder;luRemembered=sent;result=await saveView(sent)}
    if(result.status==='pending'&&sent.recentFolders!==undefined){luRecentRejected=true;sent={...sent};delete sent.recentFolders;luRemembered=sent;result=await saveView(sent)}
    // DB 검사가 아직 '폴더'를 받지 않는 서버(적용 전)면 400이다. 폴더만 빼고(앞서 기억한 묶기 그대로) 다시 보내 종류 칩 기억은 지키고, 폴더는 이번 방문 동안만 유지한다(luSessionFolder).
    if(result.status==='pending'&&sent.groupBy==='folder'){
      const fallback={...sent};if(previous?.groupBy!==undefined)fallback.groupBy=previous.groupBy;else delete fallback.groupBy;
      luRemembered=fallback;result=await saveView(fallback);
    }
    if(result.status==='error')console.warn('library view not saved');
  }).catch(()=>{});
}
// 자료실에 들어올 때(그리고 처음 열 때) 서버의 기억을 다시 읽어, 그 사이 다른 기기에서 바꾼 것을 맞춘다. 읽는 동안 사용자가 이미 골랐으면 그대로 둔다.
// 서버에 기억된 묶기가 폴더인가. 폴더 표를 읽기 전에 기억이 먼저 도착해도 읽은 뒤 맞춘다(luApplyRememberedFolder).
let luWantFolder=false;
function luApplyRememberedFolder(){
  if(!luWantFolder||!luFoldersReady||luViewHold||luGroupBy==='folder')return;
  luGroupBy='folder';luSessionFolder=true;luOpened.clear();luFilterOpen.clear();luShowAll.clear();
}
async function luRefreshView(rt){
  const owner=luUser?.id;if(!owner)return;
  if(luViewOwner&&luViewOwner!==owner){luRemembered=null;luRecentFolders=[];luRecentRejected=false;luGroupOrder=null;luOrderRejected=false}
  luViewOwner=owner;
  // 아직 보내지 못한 고른 값이 있으면 먼저 보내고 끝나길 기다린 뒤 읽는다(방금 고른 값을 옛 서버 값으로 덮지 않게).
  luFlushView();await luViewChain;
  const result=await readView(rt);
  if(result.status!=='ok'||luUser?.id!==owner||luViewHold||luViewPending.size)return;
  luRemembered=result.view;luBaselineOff=luDefaultOff();
  if(result.view.recentFolders!==undefined)luRecentFolders=cleanRecentFolders(result.view.recentFolders);
  let changed=false;
  if(result.view.groupOrder!==undefined&&!luViewPending.has('groupOrder')){const next=orderedGroups(result.view.groupOrder);if(JSON.stringify(next)!==JSON.stringify(orderedGroups(luGroupOrder))){luGroupOrder=next;changed=true}}
  luWantFolder=result.view.groupBy==='folder';
  // 폴더 표가 아직 없거나 못 읽었으면 폴더 묶기는 열 수 없어 프로젝트로 연다.
  const group=luFoldersReady&&(luSessionFolder||luWantFolder)?'folder':(luWantFolder?'project':(result.view.groupBy||'project'));
  if(group!==luGroupBy){luGroupBy=group;luOpened.clear();luFilterOpen.clear();luShowAll.clear();if(group==='organization')luLoadOrganizations();changed=true}
  if(!luOrganization){const next=luDefaultOff(),same=next.size===luCategoryOff.size&&[...next].every(n=>luCategoryOff.has(n));if(!same){luCategoryOff=next;changed=true}}
  if(changed)luRenderLibrary();
}
// LIB-받는폴더(S59-11, 시안 docs/design/mockups/lib-receive-folder.html): 폴더를 정하지 않고 들어오는 자료가 들어갈 폴더(하나뿐).
// 서버 프로필 칸(library-receive.js) 값을 자료실에 들어올 때마다 다시 읽는다(다른 기기에서 바꾼 것 맞춤). 기기 저장 없음.
// luReceive.status: 'idle'(아직 안 읽음) | 'ok' | 'pending'(서버 칸이 아직 없음 → 메뉴 줄 숨김). 자료를 그 폴더에 넣는 일은 서버 트리거가 한다.
let luReceive={status:'idle',id:null,owner:''};
// 지금 보이는 받는 폴더 {id,name}(휴지통에 넣었거나 지워진 폴더면 null — 서버도 그 폴더는 무시한다).
const luReceiveFolder=()=>luReceive.status==='ok'&&luReceive.owner===(luUser?.id||'')?liveReceiveFolder(luReceive.id,luFolders_):null;
async function luRefreshReceive(rt){
  const owner=luUser?.id;if(!owner)return;
  const r=await readReceiveFolder(rt);
  if(luUser?.id!==owner)return;
  if(r.status==='ok'){const changed=luReceive.status!=='ok'||luReceive.id!==r.id||luReceive.owner!==owner;luReceive={status:'ok',id:r.id,owner};if(changed)luRenderLibrary()}
  else if(r.status==='pending')luReceive={status:'pending',id:null,owner};
}
async function luSetReceive(id){
  const owner=luUser?.id||'';const r=await saveReceiveFolder(id);
  if(r.status==='ok'){luReceive={status:'ok',id,owner};luRenderLibrary();return true}
  if(r.status==='pending'){luReceive={status:'pending',id:null,owner};luRenderLibrary()}
  return false;
}
// S70-11 WEEKLY-저장폴더나누기: 폴더 ⋯ 메뉴의 [내 주간 보고 저장 폴더]·[팀 보고 취합 저장 폴더] 두 줄(받는 폴더 줄과 같은 자리·같은 켜고 끄기).
// 값은 내 프로필 두 칸(weekly-save-folder.js, 서버). 팀 칸이 없는 서버(legacy)·못 읽음이면 줄을 보이지 않는다. 메뉴를 어지럽히지 않게
// 이미 정한 저장 폴더와 그 곁(내 주간 보고 폴더 아래, 하위 폴더가 없으면 그 부모 아래)의 폴더에서만 보인다(처음 정하기는 저장할 때 묻기).
let luWeekly={status:'idle',personal:null,team:null,owner:''};
async function luRefreshWeekly(rt){
  const owner=luUser?.id;if(!owner)return;
  try{const m=await import('./weekly-save-folder.js'),r=await m.readWeeklyFolders(rt,{fallback:false});if(luUser?.id!==owner)return;
    luWeekly=r.status==='ok'&&!r.legacy?{status:'ok',personal:r.personal,team:r.team,owner}:{status:r.status==='ok'?'legacy':r.status,personal:null,team:null,owner};}
  catch{luWeekly={status:'error',personal:null,team:null,owner}}
}
const luCells=()=>import('./profile-cells.mjs');
async function luRefreshProfile(){let rt;try{luFlushView();rt=(await luCells()).libraryCells(luViewChain)}catch{}return Promise.all([loadDocumentCategories(rt&&{rt}),luRefreshView(rt),luRefreshReceive(rt),luRefreshWeekly(rt)])}
const luWeeklyReady=()=>luWeekly.status==='ok'&&luWeekly.owner===(luUser?.id||'');
const luWeeklyGet=kind=>{if(!luWeeklyReady())return null;const id=kind==='personal'?luWeekly.personal:luWeekly.team;return luFolders_.some(f=>f.id===id)?id:null};
function luWeeklyShow(fid){
  if(!luWeeklyReady()||!fid)return false;
  const mine=luWeeklyGet('personal'),team=luWeeklyGet('confirmed');
  if(fid===mine||fid===team)return true;
  const roots=[mine&&hasChildFolders(mine,luFolders_)?mine:luFolders_.find(f=>f.id===mine)?.parent_id,luFolders_.find(f=>f.id===team)?.parent_id].filter(Boolean);
  return roots.some(r=>r===fid||isInside(fid,r,luFolders_));
}
async function luWeeklySet(kind,id){
  const owner=luUser?.id||'';
  try{const m=await import('./weekly-save-folder.js');if(!(await m.saveWeeklyFolder(id,undefined,kind)))return false;}catch{return false}
  if(luUser?.id!==owner)return false;
  luWeekly={...luWeekly,[kind==='personal'?'personal':'team']:id};return true;
}
// LIB-위쪽한줄(11/09 사용자 B·가안): 자료실 분류는 폰·폴드·PC 모두 위 줄 [분류: … ▾] 하나다(칩 줄·줄 끝 '✎ 분류 수정'은 없앴다).
// 단추 글자는 지금 상태(luCategoryOff·luCategorySub)에서 만들고(FILES-머리한줄: 보이는 글자는 '분류:' 없이 실제 걸린 값 — '전체'·'정책'·'회의 빼고', 읽기 이름은 '분류: …'), 분류마다 자료 수(LIB-맨위다듬기 S53-18: 찾기·사업영역·담당조직으로 거른 자료 중
// 그 큰 분류(소분류 포함)의 수, 분류로 거르기 전 숫자라 꺼 둔 분류도 켜면 몇 개가 보일지 안다. 0도 보인다)는 [분류 ▾] 창 줄 끝에 작게 보인다.
let luCatCounts=null;
function luRenderCategoryFilter(counts=null){
  luCatCounts=counts;
  const pick=document.querySelector('#libraryCategoryPick');
  if(pick){const names=topDocumentCategories(),sub=activeSubcategory(names,luCategoryOff,luCategorySub);const text=pickLabel(names,luCategoryOff,sub?categoryLabel(sub):'');if(pick.dataset.label!==text){pick.dataset.label=text;pick.setAttribute('aria-label',text);pick.innerHTML=`<span class="lu-cat-pick-text">${luEsc(pickValue(text))}</span>`;}}
}
// [분류 ▾] 고르기 창: 공용 고르기 창(choice-sheet.js — 폰은 아래에서 올라오는 판, 폴드 펼침·PC 폭은 단추 아래 작은 창) 하나.
// 줄을 누르면 창 안에서만 바뀌고 [적용]을 눌러야 자료실에 걸린다(기억은 지금처럼 서버 library_view.categories_off). [✎ 분류 수정]은 분류 수정 창.
let luCatSheet=null,luCatPending=null;
function luCategorySheet(){
  if(luCatSheet)return luCatSheet;
  const parentOf=name=>categoryParent(name);
  luCatSheet=createChoiceSheet({id:'libraryCategorySheet',titleId:'libraryCategorySheetTitle',historyKey:'kptuLibraryCategory',
    canOpen:()=>window.KPTURouter?.current==='library',choices:async()=>{},
    render:()=>{
      const count=value=>{const n=value==='all'?(luCatCounts?[...luCatCounts.values()].reduce((x,y)=>x+y,0):null):luCatCounts?.get(value);return n==null?'':`<span class="lu-cat-sheet-count" data-lu-cat-count>${n}</span>`};
      const row=(value,label,depth=0)=>`<button type="button" class="home-choice-row home-choice-pick" style="--home-choice-depth:${depth}" data-depth="${depth}" data-sheet-value="${luEsc(value)}" aria-pressed="false"><span class="home-choice-check" aria-hidden="true"></span><span class="home-choice-name">${luEsc(label)}</span>${depth?'':count(value)}</button>`;
      const rows=[row('all','전체'),...chipOrder(topDocumentCategories()).flatMap(name=>[row(name,name),...subcategoriesOf(name).map(s=>row('sub:'+s,categoryLeaf(s),1))])];
      return {title:'분류 선택',html:`<div class="lu-cat-sheet-tools"><button type="button" class="lu-cat-sheet-clear" data-lu-cat-clear>모두 풀기</button></div><div class="lu-cat-sheet-list">${rows.join('')}</div>`};
    },
    onSelect:(_kind,value)=>{if(luCatPending)luCatPending=togglePick(luCatPending,value,parentOf)},
    multi:()=>luCatPending&&{pressed:value=>isPicked(luCatPending,value),label:pickCount(luCatPending)},
    onCommit:()=>{
      if(!luCatPending)return;const names=topDocumentCategories(),next=offFrom(names,luCatPending.picked),sub=luCatPending.sub||'';
      luCatPending=null;luUserChangedView('categories');luCategoryOff=next;luCategorySub=sub;luRenderLibrary();
    }});
  const el=document.getElementById('libraryCategorySheet');el.classList.add('lu-cat-sheet');
  const save=el.querySelector('[data-sheet-save]');if(save)save.textContent='적용';
  const foot=el.querySelector('[data-sheet-foot]');
  if(foot&&!foot.querySelector('[data-lu-cat-edit]'))foot.insertAdjacentHTML('afterbegin','<button type="button" class="secondary lu-cat-sheet-edit" data-lu-cat-edit aria-label="분류 수정"><span aria-hidden="true">✎ </span>분류 수정</button>');
  el.addEventListener('click',e=>{
    if(e.target.closest('[data-lu-cat-clear]')){if(luCatPending){luCatPending={picked:[],sub:''};luCatSheet.sync()}return}
    if(e.target.closest('[data-lu-cat-edit]')){luCatPending=null;void luCatSheet.close().then(()=>luManage())}
  });
  return luCatSheet;
}
function luOpenCategorySheet(trigger){
  const names=topDocumentCategories(),sub=activeSubcategory(names,luCategoryOff,luCategorySub);
  luCatPending={picked:sub?[categoryParent(sub)]:pickedFrom(names,luCategoryOff),sub};
  void luCategorySheet().open('category',trigger);
}
// UI-바구니첨부메모 PR 3 ⑩: 담당조직 상세의 "전체 N개 보기"로 열면 자료실을 그 조직으로 거른다(새 화면 없음). [전체]를 누르면 거르기를 푼다.
function luRenderOrganizationFilter(){
  const host=document.querySelector('#libraryOrganizationFilter');if(!host)return;
  host.hidden=!luOrganization;if(!luOrganization)return;
  renderFilterChips(host,{label:word('담당조직 필터'),controls:'documentList',small:true,value:luOrganization.id,options:[{value:'all',label:'전체'},{value:luOrganization.id,label:luOrganization.name||word('담당조직')}],onChange:value=>{if(value==='all')luOrganization=null;luRenderLibrary()}});
}
// 다른 화면에서 자료실을 한 조직으로 걸러 연다. 검색·프로젝트·분류 거르기는 비우고 보여 준다.
function luShowOrganization(id,name){
  luOrganization=typeof id==='string'&&id?{id,name:String(name||'')}:null;luCategoryOff=new Set();luCategorySub='';luViewHold=true;luEnterAllOn=window.KPTURouter?.current!=='library';
  const project=document.querySelector('#documentProject');luQuery='';refreshScreenFind();if(project)project.value='all';
  luRenderLibrary();
}
// PRESS-자료실편입: 옛 성명·보도자료 주소(?view=media)로 들어오면 종류 하나만 켠 모아보기로 연다(라우터가 건넨 요청을 한 번만 받는다). 검색·프로젝트·담당조직 거르기는 비운다.
function luApplyEntry(){
  const entry=window.KPTURouter?.takeEntry?.('library');if(!entry?.category)return;
  luOrganization=null;luCategorySub='';luCategoryOff=new Set(topDocumentCategories().filter(name=>name!==topCategoryOf(entry.category)));luViewHold=true;
  const project=document.querySelector('#documentProject');luQuery='';refreshScreenFind();if(project)project.value='all';
  luRenderLibrary();
}
// 분류 목록이 바뀌면(추가·이름 바꾸기·삭제, 다른 화면에서 읽어 옴): 등록·수정 창의 고르기 목록을 새로 그린다. 꺼 둔 분류는 이름으로 기억하므로 따로 맞추지 않는다.
function luRenderUploadCategory(){const s=document.querySelector('#docCategory');if(!s)return;const keep=s.value;s.innerHTML=categoryOptions('',{empty:'자동 분류'});s.value=documentCategories().includes(keep)?keep:'';}
function luOnCategoriesChanged(){
  luRenderUploadCategory();
  const edit=document.querySelector('#libraryEditCategory'),modal=document.querySelector('#libraryEditModal');
  if(edit&&modal&&!modal.classList.contains('hidden')){const keep=edit.value;edit.innerHTML=categoryOptions(keep);}
  else if(edit)edit.innerHTML=categoryOptions('');
  luRenderLibrary();
}
function luRenderEditProject(){const s=document.querySelector('#libraryEditProject'),m=document.querySelector('#libraryEditModal');if(!s||!m||m.classList.contains('hidden'))return;s.innerHTML=luProjectOptions(s.value||'',{keepStale:true});luAreaButton(s)}
function luOnProjectsChanged(){luRenderUploadProject();luRenderEditProject();luRenderLibrary()}
// UI-회의결과창정리: 고른 파일은 한 줄씩(종류·이름·크기·상태·×).
function luRenderSelectedFiles(){const box=document.querySelector('#librarySelectedFiles');if(!box)return;if(!luUploadEntries.length){box.innerHTML='';return}box.innerHTML=luUploadEntries.map((entry,index)=>{const file=entry.file,state=entry.kind||'pending',label=entry.label||'선택됨';return fileLine({name:file?.name||'파일',meta:luSize(file?.size||0),state,label,attrs:` data-lu-upload-file="${index}"`,stateAttr:'data-lu-upload-state',end:state==='success'?'':`<button class="icon-btn file-line-x" type="button" data-lu-remove-file="${index}" aria-label="${luEsc(file?.name||'파일')} 선택 취소">×</button>`})}).join('');luPaintUploadLines()}
// ORG-자료올리기: 담당조직 상세의 자료 [+]가 같은 올리기 창을 열 때만 값이 있다(창을 새로 열면 지워진다). 올라온 자료는 그 조직에 바로 붙는다.
let luUploadOrg=null;
function luRenderUploadOrg(){const picker=document.querySelector('#documentModal .library-file-block');if(!picker)return;let p=picker.querySelector('#libraryUploadOrg');if(!luUploadOrg){p?.remove();return}if(!p){p=document.createElement('p');p.id='libraryUploadOrg';p.className='status ok';picker.querySelector('#librarySelectedFiles')?.insertAdjacentElement('beforebegin',p)}p.textContent=uploadOrganizationLabel(luUploadOrg)}
function luSetUploadOrg(org){luUploadOrg=normalizeUploadOrganization(org);luRenderUploadOrg()}
// MEET-파일AI분류: 사업 보고 상세의 자료 [+]·끌어다 놓기도 같은 올리기 창을 연다. 올라온 자료는 library-files의 meeting_id 칸으로 그 사업 보고에 바로 붙는다
// (기존 서버 기능, 서버 변경 없음). 창을 새로 열면 지워진다. 분류·제목·날짜는 AI 자동 채우기(luAiFill)가 프로젝트·담당조직 올리기와 똑같이 채운다.
// ORG-자료더하기먹통: 자료 등록 창을 여는 한 길. 다른 화면 버튼(#newDocumentBtn)을 .click()으로 대신 누르지 않고, 그 버튼이 쓰는 같은 열기 함수(team.js)를 직접 부른다.
// 창을 새로 열 때 지우는 값(고른 파일·사업영역·담당조직·사업 보고)은 버튼을 눌렀을 때와 똑같이 지운다. 창이 열렸으면 true.
function luOpenUploadWindow(){const open=window.KPTUDocumentModal?.open;if(typeof open!=='function')return false;warmUsedKeys();luResetUploadSelection();luRenderUploadProject('');luSetUploadOrg(null);luSetUploadMeeting(null);luSetUploadFolder(null);open();return true}
let luUploadMeeting=null;
function luRenderUploadMeeting(){const picker=document.querySelector('#documentModal .library-file-block');if(!picker)return;let p=picker.querySelector('#libraryUploadMeeting');if(!luUploadMeeting){p?.remove();return}if(!p){p=document.createElement('p');p.id='libraryUploadMeeting';p.className='status ok';picker.querySelector('#librarySelectedFiles')?.insertAdjacentElement('beforebegin',p)}p.textContent=uploadMeetingLabel(luUploadMeeting)}
function luSetUploadMeeting(meeting){luUploadMeeting=normalizeUploadMeeting(meeting);luRenderUploadMeeting()}
// S55-15 LIB-두칸보기 남은 것(11/09 결정 '빈 자리 우클릭 [새 폴더][자료 등록]은 그 칸의 지금 폴더'): 빈 자리 우클릭·맨 위 [＋]로 연 [자료 등록] 창은
// 연 자리의 폴더(두 칸이면 그 칸의 지금 폴더, 한 칸이면 들어가 있는 폴더)로 넣는다. 폴더 모델은 자료실 폴더 표 하나(luFolders_ · 폴더 부품 putUploaded —
// 끌어다 놓아 올리기와 같은 소유자 쓰기). 새 상태 저장소 없음: 담당조직·사업 보고처럼 이 창이 열려 있는 동안만 값이 있고, 창을 새로 열면 지워진다.
let luUploadFolder=null;
function luRenderUploadFolder(){const picker=document.querySelector('#documentModal .library-file-block');if(!picker)return;let p=picker.querySelector('#libraryUploadFolder');if(!luUploadFolder){p?.remove();return}if(!p){p=document.createElement('p');p.id='libraryUploadFolder';p.className='status ok';picker.querySelector('#librarySelectedFiles')?.insertAdjacentElement('beforebegin',p)}p.textContent=`‘${luUploadFolder.name}’ 폴더에 넣어요`}
// LIB-받는폴더: 연 폴더가 없으면 받는 폴더(켜져 있을 때)를 같은 한 줄로 보인다('‘잡동사니’ 폴더에 넣어요', 시안 ②). receive=true면 서버 트리거가 넣으므로
// 올린 뒤 화면이 따로 넣지 않는다(연 폴더가 받는 폴더와 같을 때도 같다).
function luSetUploadFolder(id){const f=id?luFolders_.find(x=>x.id===id):null,r=luReceiveFolder(),pick=f?{id:f.id,name:String(f.name||'폴더')}:r;luUploadFolder=pick?{...pick,receive:!!r&&pick.id===r.id}:null;luRenderUploadFolder()}
// 지금 연 자리의 폴더(폴더 보기가 아니거나 폴더 밖·자료실 전체면 null). el이 두 칸 중 한 칸 안이면 그 칸, 아니면 지금 칸.
function luOpenedFolder(el=null){if(luGroupBy!=='folder'||!luFoldersReady)return null;return (luTwoActive()?luTwo.folderAt(el):luInFolder)||null}
function luStartUploadForMeeting(meeting,files=[]){if(!normalizeUploadMeeting(meeting)||!luOpenUploadWindow())return false;luSetUploadMeeting(meeting);const list=Array.from(files||[]);if(list.length)luSetSelectedFiles(list);return true}
// 창 없이 올리기(새 사업 보고를 저장한 뒤 고른 파일, 사업 보고 사진 줄): 같은 library-files 요청 + 같은 AI 채우기. 실패하면 던진다(호출한 쪽이 개수를 센다).
// ACT-사진 3단계: 사진은 AI에 보내지 않는다. 제목(파일 이름)·종류(사업 보고 칸을 따라감)·날짜(사업 보고 날짜)를 요청에 실어 AI 채우기를 건너뛴다. 서버(library-files)는 이미 이 값을 받는다.
// opts(BIZ-저장먼저닫기): 뒤 줄 한 묶음이 미리 만든 올리는 중 표시(job)와 계정 바뀜 확인(gone)을 그대로 넘긴다. 없으면 예전과 같다.
async function luUploadFileForMeeting(meeting,file,opts=null){const target=normalizeUploadMeeting(meeting);if(!target)throw new Error(word('사업 보고를 확인하지 못했어요.'));const fd=new FormData();try{fd.append('file',await window.KPTURuntime.copyUploadFile(file));fd.append('meeting_id',target.id);if(target.projectId)fd.append('project_id',target.projectId);const photo=isPhotoFile(file);if(photo)for(const [key,value] of Object.entries(photoUploadFields(file,target,documentCategories())))fd.append(key,value);const d=await luUploadRequest(fd,file,{job:opts?.job||null,gone:opts?.gone||null,why:luMeetingFailure});if(d?.error||!d?.document)throw new Error(d?.error||'자료 업로드 응답을 확인하지 못했어요.');if(!photo)luAiFill(d.document.id,fd,file.name);return d.document}finally{fd.delete('file')}}
// BARGAIN ③(요청 4399번): 창 없이 담당조직 자료로 올리기(교섭 건 파일 칸) = 끌어 놓기와 같은 길(luUploadDropped: library-files 요청 + 조직 연결 + AI 채우기). 결과 {doc,linked}, 실패하면 던진다.
// 담당조직 상세의 자료 [+]·끌어다 놓기: 프로젝트 상세의 [+]처럼 이 올리기 창을 열고, 올라온 자료를 그 조직에 붙인다. 파일이 있으면 미리 골라 둔다.
function luStartUploadForOrganization(org,files=[]){if(!normalizeUploadOrganization(org)||!luOpenUploadWindow())return false;luSetUploadOrg(org);const list=Array.from(files||[]);if(list.length)luSetSelectedFiles(list);return true}
// 프로젝트 상세의 자료 [+]: 같은 올리기 창을 열고 그 사업영역을 미리 고른다.
function luStartUploadForProject(project){const id=project?.id;if(!id||!luOpenUploadWindow())return false;const s=document.querySelector('#docProject');if(!s)return true;if(![...s.options].some(o=>o.value===id))s.add(new Option(project.name||'',id));s.value=id;s.dispatchEvent(new Event('change',{bubbles:true}));return true}
// ---- FILES-자료실로보내기(S52-26, 시안 docs/design/mockups/files-to-library.html, 사용자 11/07 11:41 '(가) 연결만') ----
// [파일]의 파일을 이 자료 등록 창(같은 칸·같은 [등록])으로 받는다. 원드라이브·이 폰·내 PC 파일은 자료실 Drive 폴더에 사본으로 올리고
// (보통 올리기와 같은 길·같은 막대·%), 구글 드라이브 파일은 {link:{source:'gd',id}}로 넘겨 사본 없이 연결만 한다
// (document-actions register-drive-file: 서버가 그 사람 작업공간 [파일] 색인·Drive 원본을 확인하고 같은 원본을 가리키는 자료 행 하나).
// 연결한 뒤 창에 쓴 칸(제목·분류·사업영역·출처·날짜·태그·설명)은 자기 로그인(owner RLS)으로 그 자료에 적고, 빈 칸은 AI가 채운다(luAiFill).
// 같은 파일 두 번: 구글은 같은 원본 자료(서버도 exists), 사본은 이름·크기가 같은 자료가 있으면 넣지 않고 '이미 자료실에 있어요'.
const LU_LINK_LABEL='연결만(사본 없음)';
const LU_LINK_FIELDS={title:'#docTitle',category:'#docCategory',source:'#docSource',document_date:'#docDate',tags:'#docTags',project_id:'#docProject',description:'#docDescription'};
async function luLinkDriveEntry(entry,{many=false,fields=null,meeting=luUploadMeeting}={}){
  luSetFileStatus(entry,'uploading','연결하는 중');
  let data;
  try{data=await luApi('/functions/v1/document-actions',{method:'POST',body:{action:'register-drive-file',drive_file_id:entry.link.id},singleFlight:false,refreshSession:false})}
  catch(e){
    const status=Number(e?.status)||0;
    if(status===401||e?.code==='session_required')return {ok:false,failure:{type:'session',retry:true,...LU_UPLOAD_FAILURES.session}};
    // 400: 서버가 아무것도 쓰기 전에 거절(문구는 서버의 짧은 한국어). 그 밖(503·끊김): 연결됐을 수 있어 다시 보내지 않는다.
    if(status===400)return {ok:false,failure:{type:'invalid',kind:'error',label:'실패',retry:false,message:/[가-힣]/.test(e?.message||'')?e.message:LU_UPLOAD_FAILURES.invalid.message}};
    return {ok:false,failure:{type:'unknown_network',retry:true,...LU_UPLOAD_FAILURES.unknown_network,message:'업무 자료에 연결했는지 확인하지 못했어요. 다시 보내지 말고 업무 자료 목록에서 먼저 확인해 주세요.'}};
  }
  const id=typeof data?.document?.id==='string'?data.document.id:'';
  if(data?.ok!==true||!id||!['created','exists'].includes(data.result))return {ok:false,failure:{type:'unknown_network',retry:true,...LU_UPLOAD_FAILURES.unknown_network,message:'업무 자료에 연결했는지 확인하지 못했어요. 업무 자료 목록에서 먼저 확인해 주세요.'}};
  if(data.result==='exists'){entry.failure=null;luSetFileStatus(entry,'success','이미 업무 자료에 있어요');return {ok:true,created:false,id}}
  // 창에 쓴 칸만 그 자료에 적는다(올리기의 FormData 칸과 같은 이름·같은 규칙: 여러 개면 제목은 비움).
  const fd=new FormData(),body={};
  for(const [k,sel] of Object.entries(LU_LINK_FIELDS)){if(k==='title'&&many)continue;const raw=fields?(fields[k]??''):(document.querySelector(sel)?.value??''),v=typeof raw==='string'?raw.trim():raw;if(!v)continue;fd.append(k,v);body[k]=k==='tags'?v.split(',').map(x=>x.trim()).filter(Boolean):v}
  if(meeting){body.meeting_id=meeting.id;if(!body.project_id&&meeting.projectId)body.project_id=meeting.projectId}
  let projectId=body.project_id||null,noted=true;
  if(Object.keys(body).length){
    try{const rows=await luApi(`/rest/v1/app_documents?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(luWorkspace)}&select=id,project_id`,{method:'PATCH',body:{...body,updated_at:new Date().toISOString()},prefer:'return=representation',singleFlight:false});noted=Array.isArray(rows)&&rows.length===1&&rows[0]?.id===id}
    catch{noted=false}
  }
  const file=entry.file;luAiFill(id,fd,file.name);
  entry.failure=null;luSetFileStatus(entry,'success',noted?'연결함':'연결함 · 칸은 [정보 수정]에서');
  return {ok:true,created:true,id,projectId};
}
// 다른 화면([파일])이 고른 파일들로 자료 등록 창을 연다. 이미 자료실에 있는 것은 넣지 않고 돌려준다(부른 곳이 '이미 자료실에 있어요 · 보기').
// 돌려줌 {opened, already:[{name,id}]}. 앞 올리기가 뒤에서 도는 중이어도 연다(저장하면 그 뒤에 줄 선다).
// 등록 창 먼저(S57-1, 2026-11-11 결정 — UX-먼저묻고뒤에처리): [파일]은 바이트 대신 '나중에 받는 파일'({name,size,type,load()})을 넘긴다. 고른 파일 줄에는
// 이름·크기만 보이고, 바이트는 [저장] 뒤 올릴 차례에 받는다(luLoadLazy). ×로 닫으면 load()를 부르지 않으므로 아무것도 받지 않는다.
const luIsLazy=file=>!!file&&typeof file.load==='function'&&!(typeof Blob==='function'&&file instanceof Blob);
// 받는 동안에도 공용 올리는 줄에 그 파일이 보인다(0%에서 시작, ✕ = 그만 — 받던 것은 버린다). 받은 뒤 같은 줄(shown)로 이어서 올린다.
// 돌려줌 {file,shown} | {cancelled:true} | {failure}. 받기 실패는 그 파일의 실패(알림 + [다시] — 다시는 받기부터). 부른 쪽이 멈춘 까닭(retry:false)을 주면 다시 하지 않는다.
async function luLoadLazy(entry){
  const stub=entry.file,shown=trackUpload({file:stub,name:stub.name,size:stub.size});
  try{
    const file=await stub.load();
    if(shown.cancelled())return {cancelled:true};
    if(!(typeof Blob==='function'&&file instanceof Blob))throw new Error('file_fetch_failed');
    return {file,shown};
  }catch(e){
    if(shown.cancelled())return {cancelled:true};
    const text=typeof e?.text==='string'&&/[가-힣]/.test(e.text)?e.text:`${stub.name||'파일'}: 가져오지 못했어요`;
    const failure={type:'fetch',kind:'error',label:'실패 · 다시 시도',retry:e?.retry!==false,message:text};
    console.warn('library lazy file fetch failed',{code:e?.code||'',message:e?.message||String(e)});
    shown.fail(failure.message);
    return {failure};
  }
}
function luStartUploadFromFiles(items=[]){
  const list=Array.from(items||[]).filter(Boolean),already=[],take=[];
  for(const item of list){
    const hit=item.link?luDocuments.find(d=>d.file_id===item.link.id):luDocuments.find(d=>d.file_name===item.name&&Number(d.file_size)===Number(item.size));
    if(hit)already.push({name:String(item.name||''),id:hit.id});else take.push(item);
  }
  if(!take.length||!luOpenUploadWindow())return {opened:false,already};
  luSetSelectedFiles(take);
  luSetStatus(document.querySelector('#documentStatus'),take.some(x=>x.link)?'[파일]에서 넣었어요. 구글 드라이브 파일은 사본 없이 연결만 해요.':'[파일]에서 넣었어요.');
  return {opened:true,already};
}
// UI-올리기진행표시 ②: 고른 파일 줄은 그대로 두고, 올리는 동안 그 줄 안에 공용 막대 + % + ✕(paintUploadLine). 위 합계 줄·'느려요'는 공용 올리는 줄(compact).
function luPaintUploadLines(){const box=document.querySelector('#librarySelectedFiles');if(!box||typeof box.querySelectorAll!=='function')return;box.querySelectorAll('[data-lu-upload-file]').forEach(row=>{const entry=luUploadEntries[Number(row.dataset.luUploadFile)];paintUploadLine(row,entry?.kind==='uploading'?entry.file:null)})}
function luMountUploadProgress(picker){const host=picker.querySelector('[data-lu-upload-progress]');if(!host||host.dataset.mounted)return;host.dataset.mounted='1';mountUploadRows(host,{compact:true,failed:false,has:job=>luUploadEntries.some(entry=>entry.file===job.file)});watchUploads(()=>{if(host.isConnected)luPaintUploadLines()})}
function luSetSelectedFiles(files){luUploadEntries=Array.from(files||[]).map(file=>file?.link?{file:{name:String(file.name||'파일'),size:Number(file.size)||0,type:String(file.type||'')},link:file.link,kind:'pending',label:LU_LINK_LABEL}:{file,kind:'pending',label:'선택됨'});const input=document.querySelector('#libraryFileInput');if(input)input.value='';luRenderSelectedFiles();void luSameCheck(luUploadEntries.slice())}
// UX-이미있는파일알림: 고른 직후 같은 이름·크기 파일이 내 작업공간에 있는지 뒤에서 보고(same-file.js 공용) 있으면 묻는다. [올리지 않기]면 아직 고른 채인 그 줄만 뺀다.
async function luSameCheck(entries){try{const files=entries.filter(e=>e.kind==='pending'&&e.file instanceof Blob).map(e=>e.file);if(!files.length)return;const {screenSameFiles}=await import('./same-file.js');const still=file=>luUploadEntries.some(e=>e.kind==='pending'&&e.file===file);const r=await screenSameFiles(files,{anchor:document.querySelector('#libraryDropzone'),still});if(!r.skipped.length)return;const drop=new Set(r.skipped),before=luUploadEntries.length;luUploadEntries=luUploadEntries.filter(e=>!(e.kind==='pending'&&drop.has(e.file)));if(luUploadEntries.length!==before)luRenderSelectedFiles()}catch{}}
// LIB-화면끌어놓기 (2026-10-26): 자료실을 연 PC 화면 어디에 놓아도 [+ 자료 등록]을 아무것도 지정하지 않고 누른 것과 같게 바로 올린다
// (library-files 같은 요청, 제목은 파일 이름, 분류는 AI 자동 정리 luAiFill). 등록 창·수정 창이 열려 있으면 그 창의 놓기 칸이 먼저라서 여기서는 받지 않는다. 모바일은 그대로.
// S53-19: 받는 폭은 칸 나누기 공용 판정(600px~, screen-width.mjs)과 같게. 옛 '760px 이하 = 폰'은 펼친 폴드(약 673~707px)의 두 칸 보기에서 놓기를 꺼 두었다.
let luDropRun=null,luDropNote=null;
const LU_NARROW=typeof matchMedia==='function'?matchMedia(NARROW_QUERY):null;
const luDropActive=()=>luWrite()&&window.KPTURouter?.current==='library'&&!LU_NARROW?.matches&&!floatingWindowOpen(document);
// UX-알림하나로(S59-21): 끌어 놓기의 진행은 목록 위 올리는 줄(파일마다 막대·%), 끝·실패는 하단바 위 한 줄 하나 — 목록 위 상태 글줄(옛 #libraryDropStatus)은 없앴다.
// S46-25: value({field,value})가 있으면 그 값을 달아 올린다. 사업영역·분류는 [+ 자료 등록]과 같은 요청 칸(project_id·category, 서버가 사업영역 권한을 다시 봄),
// 담당조직은 담당조직 상세 [+]와 같은 연결(linkUploadedDocument, DB가 같은 작업공간 조직만 받음). AI 채우기는 그 뒤에 시작해 사람이 놓은 값을 덮지 않는다
// (분류는 keep, 사업영역·담당조직은 이미 차 있어 AI가 비어 있는 연결만 채우는 규칙에 걸리지 않음). 결과 {doc,linked}.
async function luUploadDropped(file,value=null,label=''){let fd=null;try{fd=new FormData();fd.append('file',await window.KPTURuntime.copyUploadFile(file));if(value&&value.field!=='organization_id')fd.append(value.field,value.value);const d=await luUploadRequest(fd,file,{label});if(d?.error||!d?.document)throw new Error(d?.error||'자료 업로드 응답을 확인하지 못했어요.');let linked=true;if(value?.field==='organization_id')linked=await linkUploadedDocument(window.KPTURuntime,{documentId:d.document.id,workspaceId:luWorkspace,organizationId:value.value});luAiFill(d.document.id,fd,file.name);return {doc:d.document,linked}}finally{fd?.delete('file');fd=null}}
// S46-25: 묶음 머리 값 확인. 사업영역은 고를 수 있는 사업영역(보관·옛 공간·확인 불가 제외), 담당조직은 읽어 온 내 작업공간 조직, 분류는 내 분류 목록에 있는 이름만.
function luDropValue(raw){
  if(luGroupBy==='project')return raw&&luCatalog()&&luIsSelectableProject(raw)?{name:luProjectName(raw)}:null;
  if(luGroupBy==='organization'){const o=(luOrganizations||[]).find(x=>x.id===raw);return o?{name:String(o.name||word('이름 없는 조직'))}:null}
  if(luGroupBy==='category')return documentCategories().includes(raw)?{name:categoryLabel(raw)}:null;
  return null;
}
// S53-19 LIB-화면끌어놓기 이어서: 폴더 묶기면 ① 왼쪽 나무 줄·위치 줄 → ② 오른쪽 목록의 폴더 줄 → ③ 들어간 폴더 안 빈 곳(그 폴더) → 그 밖은 폴더 밖(placeDropTarget).
// 폴더 상태는 한 곳(luFolders_ — 폴더 부품 state().folders와 같은 배열)만 본다. 만들기·이름 바꾸기·옮기기 뒤 reload가 이 배열을 바꾸고 나무·목록을 다시 그린다.
function luDropFolderOf(id){const f=luFolders_.find(x=>x.id===id);return f?{id:f.id,name:String(f.name||'폴더')}:null}
function luDropTarget(e){
  if(luGroupBy!=='folder')return groupDropTarget(e,luGroupBy,{resolve:luDropValue});
  if(!luFoldersReady)return null;
  // LIB-두칸보기: 두 칸이면 놓은 칸의 폴더 줄(그 폴더) 또는 그 칸의 지금 폴더(맨 위면 폴더 밖)로.
  if(luTwoActive()){
    const at=e?.target,nav=at?.closest?.('#documentList [data-lu-pane-i] [data-lu-nav]');
    if(nav){if(nav.dataset.luNav===OUT_KEY)return {out:true,place:nav.closest('.ft-row')||nav}; /* LIB-두칸폴더밖: 맨 위 '폴더 밖' 줄 = 폴더 밖 */const f=luDropFolderOf(nav.dataset.luNav);return f?{ok:true,kind:'into',target:f.id,name:f.name,place:nav.closest('.ft-row')||nav}:{ok:false,place:nav}}
    // LIB-펼친폴더안놓기(S59-9): 펼친 폴더 안 자료 줄·그 묶음 안 빈 틈이면 그 폴더(표시는 그 폴더 줄) — 자료 옮기기와 같은 판정(paneDropAt).
    const spot=paneDropAt(at);
    if(spot){if(spot.out)return {out:true,place:spot.place,group:spot.group||null};const f=luDropFolderOf(spot.id);return f?{ok:true,kind:'into',target:f.id,name:f.name,place:spot.place,group:spot.group||null}:spot.sub?{ok:false,place:spot.place}:{out:true,place:spot.place}}
  }
  const el=e?.target,opt={inFolder:luInFolder,folderOf:luDropFolderOf};
  const step=placeDropTarget(el,{...opt,step:true});if(step)return step;
  const row=luFolders().fileTarget(e);if(row)return row;
  const here=placeDropTarget(el,{...opt,step:false});if(!here)return null;
  // 들어간 폴더 머리 줄(오른쪽 목록 맨 위)에 옮기기와 같은 놓을 곳 표시.
  const head=[...document.querySelectorAll('#documentList details.lu-node')].find(n=>n.dataset.luNode==='f:'+here.target)?.querySelector(':scope > summary.lu-node-head');
  if(head)return {...here,head};
  // S69-28 LIB-한칸탐색기: 탐색기 칸에는 들어간 폴더 머리 줄이 없으므로 왼쪽 나무의 그 폴더 줄에 놓을 곳 표시.
  const navRow=document.querySelector(`#libraryFolderNav [data-lu-nav="${CSS.escape(here.target)}"]`)?.closest('.ft-row');
  return navRow?{...here,place:navRow}:here;
}
// 나무 줄·위치 칸 표시(오른쪽 목록 줄 표시는 폴더 부품 markFile). 한 번에 한 줄.
let luDropPlaceEl=null;
function luMarkDrop(t){
  const el=t?.ok===false?null:t?.place||null;if(el!==luDropPlaceEl){luDropPlaceEl?.classList.remove('lu-drop-place');luDropPlaceEl=el;el?.classList.add('lu-drop-place')}
  if(t?.head)luFolders().markFile(t);else if(luFolderUi)luFolderUi.markFile(null);
  // UI-펼친폴더안놓기전체(S60-13): 두 칸 펼친 폴더 묶음이면 묶음 전체 옅은 바탕(자료 옮기기와 같은 표시).
  const g=t?.ok!==false&&t?.group?t.group:[];for(const el of document.querySelectorAll('#documentList [data-lu-pane-i] .lu-drop-group'))if(!g.includes(el))el.classList.remove('lu-drop-group');for(const el of g)el.classList.add('lu-drop-group');
}
// LIB-폴더로올리기 (2026-10-30): 폴더 묶기에서 폴더 줄에 놓았으면(target) 올린 자료마다 그 폴더에 넣는다(옮기기와 같은 자료 연결 표, 폴더 부품 putUploaded).
// 다른 곳에 놓은 파일은 지금처럼 폴더 밖. 올리기 중 또 놓으면 그 파일은 놓은 곳(폴더 또는 밖) 그대로 줄 뒤에 이어 올린다.
// S46-25: 사업영역·담당조직·분류 묶음 머리에 놓았으면(target.field) 그 값을 달아 올린다('공공기관사업본부로 2개 올렸어요').
// UX-이미있는파일알림: 놓은 파일 중 같은 이름·크기가 내 작업공간에 있으면 올리기 전에 묻는다(same-file.js 공용). 나머지는 바로 올린다.
async function luDropFiles(files,target=null){await luWhole;const list=Array.from(files||[]);let keep=list;luDropNote?.close();luDropNote=null;try{const {screenSameFiles}=await import('./same-file.js');keep=(await screenSameFiles(list,{anchor:target?.place||null})).files}catch{keep=list}if(keep.length)return luDropFilesNow(keep,target)}
// S69-23 폴더째 올리기: pre = {entries:[{file,folder,value:null,batch}], title(맨 위 폴더 이름), made(만든 폴더 수), skipped(건너뛴 수)}.
//   파일마다 넣을 폴더가 다르다(앱에 만든 구조). 진행 글은 batch('교섭 · n/전체'), 끝 알림 [다시 올리기]는 못 올린 것과 멈춰서 시도하지 못한 것을 같은 폴더로.
async function luDropFilesNow(files,target=null,pre=null){
  const folder=pre?null:target?.target?{id:target.target,name:target.name||'폴더'}:null;
  const value=!pre&&!folder&&target?.field?{field:target.field,value:target.value,name:target.name||'',key:target.key}:null;
  const entries=pre?pre.entries:Array.from(files||[]).map(file=>({file,folder,value}));for(const x of entries)luDropSending.add(x.file);
  luDropNote?.close();luDropNote=null; // 새로 놓으면 앞 끝 알림은 닫는다(진행은 목록 위 올리는 줄 — 옛 끝 글이 새 진행과 같이 보이지 않게)
  // 이미 올리는 중이면 새로 놓은 파일은 그 줄 뒤에 이어 올린다(순서대로, 동시에 보내지 않음).
  if(luDropRun){luDropRun.queue.push(...entries);return}
  const run=luDropRun={queue:[...entries]};// 줄은 복사본(올리며 비우므로, 결과 문구는 처음 놓은 entries로 본다)
  
  const total={done:0,failed:[],rest:0,unfiled:0,unlinked:0},okDocs=[],okFiles=new Set();let stopped=null;const places=new Set(),filed=new Set(),valued=new Set();
  // LIB-받는폴더: 폴더가 아닌 곳에 놓은 파일은 서버가 받는 폴더에 넣는다(켜져 있을 때). 결과 문구에 그 이름('잡동사니에 2개 올렸어요').
  const recv=luReceiveFolder();
  try{
    while(run.queue.length){
      const batch=run.queue.splice(0,run.queue.length),where=new Map(batch.map(x=>[x.file,x]));
      for(const x of batch)places.add(x.folder?'f:'+x.folder.id:x.value?'v:'+x.value.key:'');
      const upload=async file=>{const x=where.get(file),f=x?.folder,v=x?.value,b=x?.batch;const label=b?`${b.name} · ${++b.n}/${b.total}`:'';const {doc,linked}=await luUploadDropped(file,v,label);okFiles.add(file);if(v){if(linked)valued.add(v.key);else total.unlinked++}if(f){if(await luFolders().putUploaded(doc?.id,f.id))filed.add(f.id);else total.unfiled++}if(doc)okDocs.push({id:doc.id,name:file.name});return doc};
      const r=await runDropUpload(batch.map(x=>x.file),{upload,preflight:luPreflightFailure,classify:e=>{const f=luUploadFailure(e);return {message:f.message,kind:f.kind,stop:!!f.stop}}});
      total.done+=r.done;total.failed.push(...r.failed);total.rest+=r.rest;
      if(r.stopped){stopped=r.stopped;break}
    }
    if(filed.size){try{await luLoadFolders()}catch(e){console.error('library folders refresh after drop upload failed',e)}if(filed.size===1)luFolders().revealFolder([...filed][0])}
    if(total.done||total.failed.some(f=>f.kind==='unknown')){try{await (recv&&places.has('')?luLoadAll():luLoadDocuments());luRenderLibrary()}catch(e){console.error('library list refresh after drop upload failed',e)}}
    if(valued.size===1)luRevealKeys([...valued]);
    if(total.done)window.dispatchEvent(new CustomEvent('kptu:documents-changed',{detail:{project_id:null}}));
    // 한 폴더에만 놓았으면 결과 문구에 그 폴더 이름('주간보고에 2개 올렸어요').
    const one=places.size===1&&(!places.has('')||!!recv),only=one&&folder?folder.name:one&&places.has('')?recv.name:'',onlyValue=one&&value?value.name:'';
    // 끝 알림은 하단바 위 한 줄 하나: 끌어 놓기 결과 글('주간보고에 2개 올렸어요', 못 올렸으면 '… · 1개 못 올렸어요' + 둘째 줄 까닭 + [다시 올리기]).
    // 놓은 파일을 맡아(files) 목록 위 올리는 줄은 그 파일의 '실패 [다시]'·'✓ 완료'를 따로 그리지 않는다. 한 개만 올렸으면 [열기].
    const badNames=new Set(total.failed.map(f=>f.name)),badFiles=entries.filter(x=>badNames.has(x.file?.name)).map(x=>x.file);
    const why=total.failed[0]?.message||'',full=luDropResultText({...total,folder:pre?pre.title:only,value:onlyValue});let head=why&&full.endsWith('. '+why)?full.slice(0,-(why.length+2)):full;
    if(pre?.made)head+=` · 폴더 ${pre.made}개 만들었어요`;
    const note=[why,pre?.skipped?`숨김·빈 파일 ${pre.skipped}개는 건너뛰었어요`:''].filter(Boolean).join(' · ');
    const bad=!!(total.failed.length||total.rest||total.unfiled||total.unlinked),actions=[];
    if(total.done&&okDocs.length===1){const id=okDocs[0].id;actions.push({label:'열기',aria:'올린 자료 열기',run:async()=>{if(window.KPTURouter?.current!=='library')await window.KPTURouter?.go?.('library');window.KPTULibrary?.reveal?.(id)}})}
    if(pre){const left=entries.filter(x=>!okFiles.has(x.file));if(left.length){const batch={name:pre.title,n:0,total:left.length};actions.push({label:'다시 올리기',aria:'못 올린 파일 다시 올리기',run:()=>{void luDropFilesNow(null,target,{title:pre.title,made:0,skipped:0,entries:left.map(x=>({...x,batch}))})}})}}
    else if(badFiles.length)actions.push({label:'다시 올리기',aria:'못 올린 파일 다시 올리기',run:()=>{void luDropFilesNow(badFiles,target)}});
    luDropNote?.close();luDropNote=head?announceDock({text:head,note,error:bad,ms:bad?0:DOCK_DONE_MS,actions,files:entries.map(x=>x.file)}):null; // 새로 놓은 것의 끝이 앞 끝 알림을 갈아 끼운다
    if(stopped&&luIsDriveAuthError(stopped.error))await luMaybeReconnectDrive(stopped.error);
  }catch(e){console.error('library drop upload failed',e);luDropNote?.close();luDropNote=announceDock({text:'올리지 못했어요',note:'잠시 후 다시 놓아 주세요.',error:true,ms:0,files:entries.map(x=>x.file)})}
  finally{luDropRun=null;luDropSending.clear()}
}
function luEnhanceDrop(){
  const list=document.querySelector('#documentList'),view=document.querySelector('#libraryView');if(!list||!view||document.querySelector('#libraryDropOverlay'))return;
  const up=document.createElement('div');up.id='libraryUploadRows';up.hidden=true;list.before(up);mountUploadRows(up,{has:job=>luDropSending.has(job.file)||luBackSending.has(job.file)});
  const overlay=document.createElement('div');overlay.id='libraryDropOverlay';overlay.className='lu-drop-overlay';overlay.hidden=true;overlay.setAttribute('aria-hidden','true');overlay.innerHTML='<span class="lu-drop-hint"></span>';overlay.firstChild.textContent=DROP_HINT;document.body.append(overlay);
  // 왼쪽 메뉴를 뺀 화면 전체(자료실 칸의 가로 범위, 세로는 창 전체).
  const place=()=>{const r=view.getBoundingClientRect();overlay.style.left=Math.max(0,Math.round(r.left))+'px';overlay.style.right=Math.max(0,Math.round(window.innerWidth-r.right))+'px'};
  bindLibraryDrop({overlay,active:luDropActive,onFiles:luDropFiles,onFolders:luDropFolders,place,pick:luDropTarget,mark:luMarkDrop});
}
// S69-23 LIB-폴더째올리기: 놓은 폴더(항목)를 읽어 앱 폴더 구조를 만들고 파일을 그 폴더들에 올린다. 놓을 곳 판정은 파일 놓기와 같다(luDropTarget):
// 폴더 줄·나무 줄·들어간 폴더·두 칸의 칸 → 그 폴더 안, 그 밖 → 맨 위. 사업영역·분류 묶음 머리는 폴더가 아니라 맨 위에 만든다.
async function luDropFolders(entries,target=null){await luWhole;
  luDropNote?.close();luDropNote=null;
  let read;try{read=await readDroppedEntries(entries)}catch(e){console.error('library folder read failed',e);luDropNote=announceDock({text:'폴더를 읽지 못했어요',note:'폴더를 다시 놓아 주세요.',error:true,ms:0});return}
  return luUploadFolderPlan(planFolderUpload(read),target?.target?target:null);
}
const luFolderAnnounce=(text,note='',error=true)=>{luDropNote?.close();luDropNote=announceDock({text,note,error,ms:error?0:DOCK_DONE_MS})};
async function luUploadFolderPlan(plan,target=null,anchor=target?.place||null){
  if(!plan.count&&!plan.dirs.length){luFolderAnnounce('올릴 파일이 없어요',skippedText(plan));return false}
  if(!luFoldersReady)await luLoadFolders();
  if(!luFoldersReady){luFolderAnnounce('폴더 목록을 읽지 못해 폴더째 올리지 못했어요','잠시 뒤 다시 해 주세요.');return false}
  const parent=target?.target&&luDropFolderOf(target.target)?target.target:null;
  if((parent?folderDepth(luFolders_,parent):0)+plan.depth>FOLDER_DEPTH){luFolderAnnounce('폴더가 너무 깊어 올리지 못했어요',`폴더는 ${FOLDER_DEPTH}단까지 만들 수 있어요.`);return false}
  if(isBigFolder(plan)&&!(await askConfirm(anchor,{text:`파일 ${plan.count}개 · ${luSize(plan.bytes)}예요. 모두 올릴까요?`,note:'한 파일씩 차례로 올려 시간이 걸려요.',ok:'업로드'})))return false;
  const taken=takenRoots(plan,luFolders_,parent);let mode='merge';
  if(taken.length){
    const pick=await askActions(anchor,{text:`같은 이름 폴더가 이미 있어요 · ‘${taken[0]}’${taken.length>1?` 외 ${taken.length-1}개`:''}`,note:'합치면 있는 폴더 안에 이어서 넣어요.',actions:[{value:'cancel',label:'취소',kind:'row-act'},{value:'new',label:'새로 만들기',kind:'secondary'},{value:'merge',label:'합치기',kind:'primary'}]});
    if(pick!=='merge'&&pick!=='new')return false;mode=pick;
  }
  // 같은 이름·크기 파일이 이미 있으면 지금 올리기처럼 한 번 묻는다(same-file.js 공용).
  let files=plan.files;
  try{const {screenSameFiles}=await import('./same-file.js');const keep=new Set((await screenSameFiles(files.map(x=>x.file),{anchor})).files);files=files.filter(x=>keep.has(x.file))}catch{}
  const built=await buildFolders(plan,{folders:luFolders_,parentId:parent,mode,create:({parentId,projectId,name,siblings})=>createLibraryFolder(luApi,{workspace:luWorkspace,project_id:projectId,parent_id:parentId,name,sort_order:nextSortOrder(siblings)})});
  if(built.made){try{await luLoadFolders();luRenderLibrary()}catch(e){console.error('library folders refresh after folder create failed',e)}}
  if(built.failed.length){luFolderAnnounce(built.made?`폴더 ${built.made}개는 만들었지만 다 만들지 못했어요`:'폴더를 만들지 못했어요','다시 놓으면 [합치기]로 이어서 만들어요.');return false}
  const root=plan.roots[0]?folderIdOf(built.ids,[plan.roots[0]]):null,title=(root&&luDropFolderOf(root)?.name)||plan.roots[0]||'폴더';
  if(plan.roots.length===1&&root)luFolders().revealFolder(root);
  if(!files.length){luFolderAnnounce(built.made?`폴더 ${built.made}개를 만들었어요`:'올릴 파일이 없어요',skippedText(plan),false);return true}
  const batch={name:plan.roots.length>1?`${title} 외 ${plan.roots.length-1}개 폴더`:title,n:0,total:files.length};
  const entries=files.map(({dir,file})=>{const id=folderIdOf(built.ids,dir,parent),f=id?luDropFolderOf(id):null;return {file,folder:f,value:null,batch}});
  await luDropFilesNow(null,target,{entries,title:batch.name,made:built.made,skipped:skippedCount(plan)});
  return true;
}
// [폴더 올리기](자료실 ⋯·빈 자리 우클릭): 탐색기 폴더 고르기(input webkitdirectory). 고른 폴더는 지금 들어가 있는(또는 누른 칸의) 폴더 안에 만든다.
const LU_DIR_PICK=typeof document!=='undefined'&&'webkitdirectory' in document.createElement('input');
const luCanPickFolder=()=>LU_DIR_PICK&&!LU_NARROW?.matches;
function luPickFolderUpload(folderId=null,anchor=null){
  let input=document.querySelector('#libraryFolderInput');
  if(!input){input=document.createElement('input');input.type='file';input.id='libraryFolderInput';input.hidden=true;input.multiple=true;input.webkitdirectory=true;input.setAttribute('webkitdirectory','');input.setAttribute('aria-hidden','true');document.body.append(input)}
  input.onchange=()=>{const picked=Array.from(input.files||[]);input.value='';if(!picked.length)return;const f=folderId?luDropFolderOf(folderId):null;void luUploadFolderPlan(planFolderUpload(readPickedFiles(picked)),f?{target:f.id,name:f.name,place:anchor}:null,anchor)};
  input.click();
}
function luSetFileStatus(entry,kind,label){entry.kind=kind;entry.label=label;luRenderSelectedFiles()}
function luResetUploadSelection({clearStatus=true}={}){luUploadEntries=[];const input=document.querySelector('#libraryFileInput');if(input)input.value='';luRenderSelectedFiles();if(clearStatus)luSetStatus(document.querySelector('#documentStatus'),'')}
function luEnhanceUpload(){const modal=document.querySelector('#documentModal .modal-card');const title=document.querySelector('#docTitle');if(!modal||!title||document.querySelector('#libraryFileInput'))return;const picker=document.createElement('div');picker.className='library-file-block';picker.innerHTML='<input id="libraryFileInput" class="library-file-input" type="file" multiple><div class="library-pick-line"><label id="libraryDropzone" class="library-pick-button" for="libraryFileInput" tabindex="0" role="button" aria-label="자료 파일 선택(여러 개 가능)">'+iconHtml('clip')+' 파일 선택</label><span class="library-picker-hint">여러 개 · 파일당 100MB<span class="library-drop-hint"> · 끌어다 놓기</span></span></div><div data-lu-upload-progress hidden></div><div id="librarySelectedFiles" class="library-selected-files" aria-live="polite"></div>';title.closest('label')?.insertAdjacentElement('beforebegin',picker);const lab=title.closest('label');if(lab&&lab.firstChild?.nodeType===3)lab.firstChild.nodeValue='자료명';/* UI-전수디자인점검 F20: 위 두 줄 설명 대신 칸 안 글자 */title.placeholder='비우면 파일명으로';const input=picker.querySelector('#libraryFileInput'),zone=picker.querySelector('#libraryDropzone');zone.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click()}});
  // PC: 창 전체가 끌어다 놓는 자리(놓을 때만 테두리).
  bindDropTarget(modal,luSetSelectedFiles,()=>true);input.addEventListener('change',()=>luSetSelectedFiles(input.files));picker.querySelector('#librarySelectedFiles').addEventListener('click',e=>{const b=e.target.closest('[data-lu-remove-file]');if(!b)return;const index=Number(b.dataset.luRemoveFile);if(luUploadEntries[index]?.kind==='success')return;luUploadEntries.splice(index,1);input.value='';luRenderSelectedFiles();const next=picker.querySelectorAll('[data-lu-remove-file]');(next[Math.min(index,next.length-1)]||zone).focus()});luMountUploadProgress(picker);luRenderSelectedFiles()}
function luSetStatus(st,msg,error=false){if(!st)return;st.textContent=msg||'';st.className='status'+(error?' error':msg?' ok':'');if(error){st.setAttribute('role','alert');st.removeAttribute('aria-live')}else{st.setAttribute('role','status');st.setAttribute('aria-live','polite')}}

// 업로드 전용 timeout: 공용 올리기 한도(upload-budget.mjs, 파일 크기 기준). 공용 runtime의 15초 기본값은 다른 API에 그대로 둔다.
const LU_MAX_FILE_BYTES=100*1024*1024;
function luUploadTimeoutMs(file){return uploadTimeoutMs(file?.size)}
// UI-올리기진행표시 ②: 보내기는 공용 길(upload-send.mjs, XMLHttpRequest가 실제로 보낸 양)이고 올리는 중 표시는 공용 부품(upload-progress.js)이다.
// job: 부른 곳이 미리 만든 표시(없으면 여기서 만든다). ✕(취소)는 다 보내기 전만 — 서버는 다 받지 못한 요청을 저장하지 않는다(code upload_cancelled).
// 다 보낸 뒤 끊김·시간 초과는 지금처럼 결과 불명(timeout·network_error): 자료가 이미 생겼을 수 있어 같은 파일을 저절로 다시 보내지 않는다.
// why(e): 실패 줄에 적을 까닭을 고르는 길(없으면 공용 luUploadFailure). 보내는 동안 화면이 뒤로 갔었는지(away)·다 보내기 전에 끊겼는지(unsent)를 오류에 적어 둔다
// (APP-뒤에서올리기 요청 3·4: 화면을 벗어나 끊긴 것을 인터넷 탓으로 알리지 않고, 서버가 받지 못한 것은 돌아와 다시 보낼 수 있게 — 지금은 사업 보고 올리기만 본다).
async function luUploadRequest(fd,file,{job=null,gone=null,why=null,label=''}={}){
  const runtime=window.KPTURuntime,path='/functions/v1/library-files';
  const error=(message,options)=>runtime?.RuntimeError?new runtime.RuntimeError(message,options):Object.assign(new Error(message),{status:0,retryable:false,...options});
  const sessionRequired=()=>error('로그인이 필요합니다.',{status:401,code:'session_required'});
  if(!(await luEnsure()))throw sessionRequired();
  const requestEpoch=runtime?.session?.epoch?.()??0,url=(runtime?.config?.url||LU_SB)+path;
  async function request(){
    // 뒤 줄 올리기(gone): 파일을 읽거나 로그인을 확인하는 사이 계정·작업공간이 바뀌었으면 보내지 않는다(바뀐 계정의 로그인으로 올라가지 않게).
    if(gone?.())throw error('로그인 계정이 바뀌어 올리지 않았어요.',{status:401,code:'session_changed'});
    const session=luRead();
    if(!session?.access_token)throw sessionRequired();
    const headers={apikey:runtime?.config?.key||LU_KEY,Authorization:'Bearer '+session.access_token};
    const started=performance.now();
    let timer,away=document.visibilityState==='hidden';
    const seeAway=()=>{if(document.visibilityState==='hidden')away=true};
    document.addEventListener('visibilitychange',seeAway);
    // The upload deadline (upload-budget.mjs) reports an unknown outcome without
    // aborting or retrying the upload, as before; only ✕ stops it, and only before everything is sent.
    const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(error('요청 시간이 초과되었습니다. 다시 시도해 주세요.',{code:'timeout',retryable:true})),luUploadTimeoutMs(file))});
    try{
      const response=await Promise.race([sendUpload(url,{headers,body:fd,size:file?.size||0,timeoutMs:0,signal:shown.signal,onProgress:shown.progress}),deadline]);
      window.__KPTU_STARTUP__?.request?.(url,performance.now()-started,response.status);
      return response;
    }catch(cause){
      window.__KPTU_STARTUP__?.request?.(url,performance.now()-started,0);
      if(cause?.code==='timeout')throw Object.assign(cause,{away});
      if(cause?.code==='upload_cancelled')throw error('업로드를 취소했어요.',{code:'upload_cancelled',retryable:true,cause});
      // unsent: 다 보내기 전에 끊김·시간 한도(upload-send.mjs) — 서버는 다 받지 못한 요청을 저장하지 않는다.
      const mark={away,unsent:cause?.code==='upload_not_sent'||cause?.code==='upload_timeout_sending'};
      if(cause?.via==='timeout')throw Object.assign(error('요청 시간이 초과되었습니다. 다시 시도해 주세요.',{code:'timeout',retryable:true,cause}),mark);
      throw Object.assign(error('네트워크 연결을 확인한 뒤 다시 시도해 주세요.',{code:'network_error',retryable:true,cause}),mark);
    }finally{clearTimeout(timer);document.removeEventListener('visibilitychange',seeAway)}
  }
  const shown=job||trackUpload({file,name:file?.name,size:file?.size,label});
  try{
  let response=await request();
  // Keep the existing authenticated 401 recovery; network/timeout failures are
  // never retried. Session refresh remains owned by the shared runtime.
  if(response.status===401){
    if(!(await runtime?.session?.refresh?.()))throw sessionRequired();
    response=await request();
    if(response.status===401){runtime.session.write(null);throw sessionRequired()}
  }
  const text=response.text;
  let data;try{data=text?JSON.parse(text):null}catch{data=text}
  // LIB-자료등록실패: 서버가 실어 보낸 멈춘 단계(stage, 우리 글자 코드만)를 오류에 남겨 화면 문구에 짧게 붙인다(원인을 운영 로그 없이도 가르기). 원문 오류는 싣지 않는다.
  if(!response.ok)throw Object.assign(error(data?.message||data?.error_description||data?.hint||data?.error||('요청 실패 '+response.status),{status:response.status,code:'http_'+response.status,retryable:[408,425,429].includes(response.status)||response.status>=500}),luServerStage(data));
  // Match runtime save metadata and its stale-account guard; never publish
  // file contents, titles, or response data in the shared notification.
  if(requestEpoch===(runtime?.session?.epoch?.()??0)&&data?.ok!==false&&!data?.error){
    try{window.dispatchEvent(new CustomEvent('kptu:api-saved',{detail:{path,method:'POST',fields:[],action:'',projectLinked:!!(fd.get('project_id')||data?.document?.project_id),epoch:requestEpoch}}))}catch{}
  }
  // UX-올림보기그자료(S64-12): 자료가 생기거나 바뀌었으면 하단 한 줄 [보기] = 자료실에서 그 자료(시작할 때 back을 정한 사업 보고 묶음은 그대로).
  const savedId=typeof data?.document?.id==='string'?data.document.id:'';
  shown.done(savedId?{back:()=>{void openInLibrary(savedId).catch(()=>{})}}:undefined);
  return data;
  }catch(e){
    if(e?.code!=='upload_cancelled')shown.fail((why||luUploadFailure)(e).message);
    throw e;
  }
}
const LU_UPLOAD_FAILURES={
  unknown_timeout:{kind:'unknown',label:'결과 확인 필요',stop:true,message:'업로드 시간이 오래 걸려 결과를 확인하지 못했어요. 업무 자료 목록에서 등록 여부를 확인한 뒤 다시 시도해 주세요.'},
  unknown_network:{kind:'unknown',label:'결과 확인 필요',stop:true,message:'네트워크 연결이 끊겨 업로드 결과를 확인하지 못했어요. 네트워크 연결을 확인하고 업무 자료 목록에서 등록 여부를 확인한 뒤 다시 시도해 주세요.'},
  session:{kind:'error',label:'실패 · 다시 시도',stop:true,message:'로그인 세션이 만료됐습니다. 다시 로그인한 뒤 업로드해 주세요.'},
  session_refresh:{kind:'error',label:'실패 · 다시 시도',stop:true,message:'로그인 세션을 갱신하지 못했어요. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.'},
  drive_auth:{kind:'error',label:'실패 · 다시 시도',stop:true,message:'Google Drive 연결이 만료됐습니다. 다시 연결한 뒤 시도해 주세요.'},
  too_large:{kind:'error',label:'100MB 초과',retry:false,message:'현재 업무 자료는 파일당 100MB까지 지원합니다.'},
  file_read:{kind:'error',label:'파일을 읽지 못했어요. 파일을 다시 선택해 주세요.',retry:false,message:'파일을 읽지 못했어요. 파일을 다시 선택해 주세요.'},
  empty:{kind:'error',label:'빈 파일',retry:false,message:'빈 파일은 업로드할 수 없어요.'},
  project:{kind:'error',label:'실패 · 다시 시도',stop:true,message:word('선택한 사업영역을 더 이상 사용할 수 없어요. 사업영역을 다시 선택해 주세요.')},
  forbidden:{kind:'error',label:'실패 · 다시 시도',stop:true,message:'자료를 업로드할 권한이 없어요.'},
  invalid:{kind:'error',label:'실패 · 다시 시도',message:'파일을 업로드하지 못했어요. 파일과 입력값을 확인한 뒤 다시 시도해 주세요.'},
  server:{kind:'error',label:'실패 · 다시 시도',message:'파일을 업로드하지 못했어요. 잠시 후 다시 시도해 주세요.'},
  cancelled:{kind:'pending',label:'취소함',message:'업로드를 취소했어요.'}
};
// LIB-자료등록실패: library-files 실패 응답의 stage(서버 고정 글자)만 받아 사람이 읽는 짧은 이름으로 바꾼다. 모르는 값은 버린다.
const LU_STAGE_LABELS={auth:'로그인 확인',authorize:'권한 확인',project:word('사업영역 확인'),validate:'파일 확인',request:'요청 읽기',drive_token:'Drive 연결 확인',drive_folder:'Drive 폴더',drive_upload_init:'Drive 저장 시작',drive_upload:'Drive 저장',db_insert:'자료 기록',db_update:'자료 기록',unknown:'서버'};
function luServerStage(data){const stage=typeof data?.stage==='string'&&Object.hasOwn(LU_STAGE_LABELS,data.stage)?data.stage:'';const serverCode=typeof data?.code==='string'&&/^[a-z_]{1,40}$/.test(data.code)?data.code:'';return {...(stage?{stage}:{}),...(serverCode?{serverCode}:{})}}
const luStageNote=e=>{const label=Object.hasOwn(LU_STAGE_LABELS,e?.stage||'')?LU_STAGE_LABELS[e.stage]:'';return label?` (멈춘 곳: ${label})`:''};
// timeout·네트워크 단절·gateway 중단(502/504/546)은 서버가 이미 저장했을 수 있으므로 실패가 아니라 결과 불명으로 둔다.
function luUploadFailure(e,{project=false}={}){const status=Number(e?.status)||0,code=e?.code||'';let type='server';if(code==='upload_cancelled')type='cancelled';else if(code==='file_read_failed')type='file_read';else if(code==='timeout')type='unknown_timeout';else if(code==='network_error')type='unknown_network';else if(code==='session_required'||status===401)type='session';else if(code==='session_refresh_failed')type='session_refresh';else if(luIsDriveAuthError(e))type='drive_auth';else if(status===413)type='too_large';else if([502,504,546].includes(status))type='unknown_timeout';else if(project&&(status===404||status===409))type='project';else if(status===403)type='forbidden';else if(status>=400&&status<500)type='invalid';const base=LU_UPLOAD_FAILURES[type];return {type,retry:true,...base,...(type==='server'&&luStageNote(e)?{message:base.message.replace(/\. 잠시 후/,luStageNote(e)+'. 잠시 후')}:{})}}
function luPreflightFailure(file){if(!(Number(file?.size)>0))return {type:'empty',retry:true,...LU_UPLOAD_FAILURES.empty};if(file.size>LU_MAX_FILE_BYTES)return {type:'too_large',retry:true,...LU_UPLOAD_FAILURES.too_large};return null}
const LU_FAILURE_PRIORITY=['drive_auth','session','session_refresh','project','forbidden','unknown_timeout','unknown_network'];
// 끌어 놓아 올리는 파일(올리는 중 표시가 자료실 위 놓기 줄 아래에 그 파일들만 그린다). 한 번의 놓기 흐름이 끝나면 비운다.
const luDropSending=new Set();
// LIB-AI자동분류: 등록된 자료의 빈 칸을 버튼 없이 AI가 채운다(기다리지 않음, 화면에 AI 표시 없음). 실패해도 등록 결과는 그대로다.
// 올리기 창에서 사용자가 직접 넣은 칸(keep)은 AI가 쓰지 않는다. 채워지면 kptu:documents-changed로 목록을 새로 읽는다.
// LIB-파일이름그대로: 올린 파일 이름도 넘긴다(뜻 있는 이름이면 제목, 이름에 날짜가 있으면 자료 날짜를 AI가 바꾸지 않음 — library-file-name.mjs 한 곳).
function luAiFill(id,fd,fileName){const keep=keptFields({title:fd.get('title'),document_date:fd.get('document_date'),source:fd.get('source'),category:fd.get('category')});void fillLibraryDocument(id,{keep,fileName:String(fileName||'')}).catch(()=>{})}
async function luUploadOrOriginal(original){const projectId=document.querySelector('#docProject')?.value||'';if(!luIsSelectableProject(projectId)){luSetStatus(document.querySelector('#documentStatus'),word('선택한 사업영역을 더 이상 사용할 수 없어요. 사업영역을 다시 선택해 주세요.'),true);luRenderUploadProject('');return}if(!luUploadEntries.length)return original?.();const st=document.querySelector('#documentStatus');
// 창에서 바로 알 수 있는 것(빈 파일·100MB 초과)은 닫기 전에 그 줄에 표시하고 아무것도 보내지 않는다(결정·입력 먼저 — 창이 닫힌 뒤에는 파일을 바꿀 수 없다).
const bad=luUploadEntries.map(entry=>[entry,entry.file instanceof Blob?luPreflightFailure(entry.file):null]).filter(([,failure])=>failure);
if(bad.length){for(const[entry,failure]of bad){entry.failure=failure;entry.retry=false;luSetFileStatus(entry,failure.kind,failure.label)}luSetStatus(st,`${bad[0][1].message} 그 파일을 빼고 다시 저장해 주세요.`,true);return}
// UX-먼저묻고뒤에처리 3차(S56-56·S57-1): 정할 것(칸·사업영역)은 다 받았다 → 칸 값을 떼어 두고 창은 바로 닫는다. 올리기·AI 채우기는 뒤 줄(luBackUpload)에서, 다른 화면으로 옮겨도 끝까지.
const many=luUploadEntries.length>1,fields={};for(const[k,sel]of Object.entries(LU_LINK_FIELDS)){const raw=document.querySelector(sel)?.value??'',v=typeof raw==='string'?raw.trim():raw;if(v)fields[k]=v}
const job={entries:luUploadEntries.slice(),many,fields,projectId,org:luUploadOrg,meeting:luUploadMeeting,folder:luUploadFolder,scope:luBackScope()};
luResetUploadSelection();luSetUploadOrg(null);luSetUploadMeeting(null);luSetUploadFolder(null);luCloseUploadWindow();
void luBackUpload(job)}
function luCloseUploadWindow(){const close=window.KPTUDocumentModal?.close;if(typeof close==='function')close();else document.querySelector('#documentModal')?.classList.add('hidden')}
// 자료 등록 창 [저장] 뒤 올리기 줄(메모리뿐, 새 저장소 없음). 창이 올리는 중에 또 [저장]하거나 조직·프로젝트 상세 [자료 +]로 연 창에서 저장해도 거절하지 않고 이 줄 뒤에 선다.
// 진행은 공용 올리기 줄(upload-progress.js — 창이 닫혔으니 하단바 위 한 줄), 끝·실패도 그 한 줄 하나(UX-알림하나로, upload-done.js, 실패는 [다시 올리기]).
// 줄에 선 일은 [저장]한 사람·작업공간의 것이다(scope). 다른 계정으로 바뀌었거나 작업공간이 달라지면 남은 파일을 보내지 않고 알림도 띄우지 않는다
// (로그아웃만 된 때는 올리기가 '로그인 세션 만료'로 멈추고 알림 + [다시]).
const LU_BACK_FAIL_MS=18000;
const luBackScope=()=>({owner:window.KPTURuntime?.session?.read?.()?.user?.id||'',workspace:luWorkspace||''});
const luBackGone=scope=>{const now=window.KPTURuntime?.session?.read?.()?.user?.id||'';return !scope||(!!now&&!!scope.owner&&now!==scope.owner)||(luWorkspace||'')!==scope.workspace};
// 뒤 줄에 선 파일(luBackSending): 자료실 화면에 있으면 목록 위 올리는 줄(끌어 놓기와 같은 자리)에 그 파일의 막대·%·✕(취소)가 보이고, 다른 화면이면 하단바 위 한 줄.
const luBackSending=new Set();
let luBackTail=Promise.resolve();
function luBackUpload(job){for(const entry of job.entries)luBackSending.add(entry.file);const run=luBackTail.then(()=>luRunBackUpload(job)).catch(e=>{console.error('library background upload failed',e);announceDock({text:'자료를 올리지 못했어요',note:'잠시 후 다시 올려 주세요.',error:true,ms:0,files:job.entries.map(entry=>entry.file)})}).finally(()=>{for(const entry of job.entries)luBackSending.delete(entry.file)});luBackTail=run;return run}
async function luRunBackUpload(job){const {entries,many,fields,projectId,org,meeting,folder,scope}=job;if(luBackGone(scope))return;let succeeded=0,linkFailed=0,lastProjectId=null,unfiled=0,filedId='',stopped=null;const failures=[],okDocIds=[],okNames=[],retryEntries=[];const putFolder=async id=>{if(!folder||folder.receive||luBackGone(scope))return;if(await luFolders().putUploaded(id,folder.id))filedId=folder.id;else unfiled++};const linkOrg=async id=>{if(org&&!luBackGone(scope)&&!(await linkUploadedDocument(window.KPTURuntime,{documentId:id,workspaceId:scope.workspace,organizationId:org.id})))linkFailed++};const fail=(entry,failure)=>{failures.push({...failure,name:entry.file?.name||''});entry.retry=failure.retry;entry.failure=failure;entry.kind=failure.kind||'error';if(failure.retry!==false&&failure.kind!=='unknown')retryEntries.push(entry)};
for(let index=0;index<entries.length;index++){const entry=entries[index];let file=entry.file,shown=null;if(stopped){entry.kind='waiting';retryEntries.push(entry);continue}
if(luBackGone(scope))return; // 계정·작업공간이 바뀌면 남은 파일을 보내지 않는다
if(entry.link){const linked=await luLinkDriveEntry(entry,{many,fields,meeting});if(linked.ok){if(linked.created){succeeded++;okDocIds.push(linked.id);okNames.push(file.name);await putFolder(linked.id);await linkOrg(linked.id);lastProjectId=linked.projectId||lastProjectId}}else{fail(entry,linked.failure);if(linked.failure.stop)stopped=linked.failure}continue}
// S57-1: [파일]에서 온 '나중에 받는 파일'은 여기(올릴 차례)에서 받는다. 받은 뒤는 보통 파일과 같은 길(크기 확인 → 올리기). 받는 사이 계정·작업공간이 바뀌었으면 올리지 않는다.
if(luIsLazy(file)){const got=await luLoadLazy(entry);if(got.cancelled){entry.failure=null;entry.kind='cancelled';retryEntries.push(entry);continue}if(got.failure){fail(entry,got.failure);continue}if(luBackGone(scope)){got.shown.cancel();return}file=got.file;shown=got.shown}
const preflight=luPreflightFailure(file);if(preflight){shown?.fail(preflight.message);fail(entry,{...preflight,retry:false});continue}
let fd=null;try{fd=new FormData();fd.append('file',await window.KPTURuntime.copyUploadFile(file));for(const[k,v]of Object.entries(fields)){if(k==='title'&&many)continue;fd.append(k,v)}if(meeting){fd.append('meeting_id',meeting.id);if(!fd.get('project_id')&&meeting.projectId)fd.append('project_id',meeting.projectId)}const d=await luUploadRequest(fd,file,{job:shown||null,gone:()=>luBackGone(scope)});if(d?.error||!d?.document)throw new Error(d?.error||'자료 업로드 응답을 확인하지 못했어요.');succeeded++;okDocIds.push(d.document.id);okNames.push(file.name);await putFolder(d.document.id);await linkOrg(d.document.id);if(!luBackGone(scope))luAiFill(d.document.id,fd,file.name);lastProjectId=d.document.project_id||lastProjectId;entry.failure=null;entry.kind='success'}
catch(e){if(e?.code==='upload_cancelled'){entry.failure=null;entry.kind='cancelled';retryEntries.push(entry);continue}const failure=luUploadFailure(e,{project:!!projectId});if(shown&&shown.phase!=='failed'&&shown.phase!=='done')shown.fail(failure.message);console.warn('library upload failed',{type:failure.type,status:e?.status||0,code:e?.code||'',serverCode:e?.serverCode||'',stage:e?.stage||'',message:e?.message||String(e)});fail(entry,failure);if(failure.stop)stopped={...failure,error:e}}
finally{fd?.delete('file');fd=null}}
if(luBackGone(scope))return;
if(stopped?.type==='project'){try{await luLoadProjects(true);luRenderUploadProject()}catch{}}
if(filedId){try{await luLoadFolders()}catch(e){console.error('library folders refresh after upload failed',e)}}
const unknown=failures.some(f=>f.kind==='unknown');
if(succeeded&&!luDrive().place())void luDrive().refresh(); // S69-20: 첫 자료를 올려 드라이브 폴더가 막 생겼으면 저장 위치를 읽는다(⋯ [Drive에서 열기] 주소, LIB-경로줄없앰)
if(succeeded||unknown){try{await (folder?.receive?luLoadAll():luLoadDocuments());luRenderLibrary()}catch(e){console.error('library list refresh after upload failed',e)}if(filedId)luFolders().revealFolder(filedId)}
if(succeeded)window.dispatchEvent(new CustomEvent('kptu:documents-changed',{detail:{project_id:lastProjectId,...(org?{organization_id:org.id}:{}),...(meeting?{meeting_id:meeting.id}:{})}}));
// ORG-기록자료폴더: 담당조직 자료로 올렸고 폴더를 따로 고르지 않았으면(받는 폴더 포함) 모으는 폴더 › 그 조직 폴더로(org-files-folder.js, 첫 사용 때 한 줄로 묻는다).
if(succeeded&&org&&(!folder||folder.receive)&&okDocIds.length)void import('./org-files-folder.js').then(m=>m.fileIntoOrgFolder({docIds:okDocIds,org})).catch(()=>{});
// MTG-정기회의자료폴더: 사업 보고 자료로 올렸고 폴더를 따로 고르지 않았으면 그 회의명과 짝인(없으면 이름이 같은) 자료실 폴더로(meeting-folder.js). 없으면 지금처럼.
else if(succeeded&&meeting&&(!folder||folder.receive)&&okDocIds.length)void import('./meeting-folder.js').then(m=>m.fileIntoMeetingFolder({docIds:okDocIds,meetingId:meeting.id})).catch(()=>{});
// S70-11 WEEKLY-저장폴더나누기: 주간보고 분류(팀 확정본 = 팀 보고 취합, 개인 확정본 = 내 주간 보고)를 골라 올렸고 폴더를 따로 고르지 않았으면(받는 폴더 포함)
// 담당조직·사업 보고 자료가 아닐 때만(그 둘은 위 else-if 줄이 맡는다) 그 종류의 저장 폴더로(weekly-save-folder.js — 처음 한 번 묻기, 칸이 없는 서버면 지금처럼). 분류를 AI 자동 분류에 맡긴 자료는 넣지 않는다.
if(succeeded&&!org&&!meeting&&(!folder||folder.receive)&&okDocIds.length){const kind=weeklyRoleOf(String(fields.category||''));if(kind)void import('./weekly-save-folder.js').then(async m=>{for(const id of okDocIds)await m.fileWeeklyReport({docId:id,kind})}).catch(()=>{})}
// 올라갔지만 폴더·담당조직에 못 넣은 것: 끝 알림이 이 한 줄을 덮지 않게 끝 알림 자리에 같이 싣는다(성공뿐이면 이 글이 끝 알림).
const warn=[unfiled?`자료 ${unfiled}개는 올라갔지만 ‘${folder.name}’ 폴더에 넣지 못해 폴더 밖에 있어요. 그 자료를 폴더로 옮겨 주세요.`:'',linkFailed?word`자료 ${linkFailed}개는 올라갔지만 담당조직에 붙이지 못했어요. 그 자료의 [정보 수정]에서 담당조직을 선택해 주세요.`:''].filter(Boolean).join(' ');
// 끝 알림(UX-알림하나로 S59-21: 하단바 위 한 줄 하나, upload-done.js). 다 올렸으면 '○○ 올렸어요 · [열기]'. 못 올린 것이 있으면
// 'n개 완료 · m개 미완료' + 작은 둘째 줄에 까닭 + [다시 올리기](누를 때까지 남음). 자료실 목록 위 올리는 줄은 이 파일들의 실패를 따로 그리지 않는다(files).
// [다시]는 그 단계부터: 못 올린 파일만(올라간 것은 다시 보내지 않는다) 같은 칸 값으로 뒤 줄에 다시 세운다. 결과를 확인하지 못한 파일(저장됐을 수 있음)은
// 저절로 다시 보내지 않고, [다시] 때 '중복 등록' 확인을 받은 것만 보낸다. 서버가 사업영역을 거절했으면 같은 값으로는 또 거절되므로 등록 창을 다시 열어 사업영역 고르기부터.
const unknownEntries=entries.filter(e=>e.kind==='unknown'),missed=entries.filter(e=>e.kind!=='success').length;
const fresh=list=>entries.filter(e=>list.includes(e)).map(e=>({...e,kind:'pending',label:e.link?LU_LINK_LABEL:'선택됨',failure:null,retry:undefined}));
const canRetry=retryEntries.length>0||unknownEntries.length>0;
const files=entries.map(e=>e.file);
const offer=(text,{error=true,note=''}={})=>announceDock({text,note,error,ms:0,files,actions:canRetry?[{label:'다시 올리기',aria:'못 올린 파일 다시 올리기',run:()=>{void again()}}]:[]});
const again=async()=>{if(luBackGone(scope))return;let include=false;
if(unknownEntries.length)include=await askConfirm(null,{text:`업로드 결과를 확인하지 못한 파일 ${unknownEntries.length}개가 있습니다.`,note:'이미 업무 자료에 등록됐다면 다시 업로드할 때 같은 자료가 중복 등록됩니다. 업무 자료 목록에 없는 것을 확인했다면 [다시 올리기]를 눌러 다시 업로드하세요.',ok:'다시 올리기'});
if(luBackGone(scope))return;const list=fresh([...retryEntries,...(include?unknownEntries:[])]);
if(!list.length){offer('결과를 확인하지 못한 파일은 다시 업로드하지 않았어요. 업무 자료 목록에서 등록 여부를 확인한 뒤 다시 올려 주세요.');return}
if(stopped?.type==='project'&&luReopenUpload(job,list))return;
void luBackUpload({...job,entries:list})};
const main=failures.slice().sort((a,b)=>{const pa=LU_FAILURE_PRIORITY.indexOf(a.type),pb=LU_FAILURE_PRIORITY.indexOf(b.type);return (pa<0?99:pa)-(pb<0?99:pb)})[0];
if(missed)offer((entries.length>1?`${succeeded}개 완료 · ${missed}개 미완료. `:'')+(main?.message||LU_UPLOAD_FAILURES.cancelled.message),{error:failures.length>0,note:warn});
else if(warn)announceDock({text:`${succeeded}개 올렸어요`,note:warn,error:true,ms:0,files});
else announceUploaded({done:succeeded,names:okNames,openId:okDocIds.length===1?okDocIds[0]:'',files});
if(stopped?.type==='drive_auth')await luMaybeReconnectDrive(stopped.error)}
// 서버가 사업영역을 거절한 뒤 [다시]: 못 올린 파일과 쓴 칸을 넣은 등록 창을 다시 연다(사업영역만 비움 — 고르는 단계부터).
function luReopenUpload(job,list){if(!luOpenUploadWindow())return false;luUploadEntries=list;luRenderSelectedFiles();
for(const[k,sel]of Object.entries(LU_LINK_FIELDS)){if(k==='project_id')continue;const el=document.querySelector(sel),v=job.fields[k];if(!el||v==null)continue;el.value=v;if(el.tagName==='SELECT')el.dispatchEvent(new Event('change',{bubbles:true}))}
luSetUploadOrg(job.org);luSetUploadMeeting(job.meeting);luSetUploadFolder(job.folder?.receive?null:job.folder?.id||null);luSetStatus(document.querySelector('#documentStatus'),LU_UPLOAD_FAILURES.project.message,true);return true}
// BIZ-저장먼저닫기(S58-1, 요청함 11/11 07:01): 사업 보고에 사진·자료 '한 묶음 올리기' 들머리(창 없이). 새 사업 보고 [저장]은 글 저장이 끝나면 창을 닫고
// 고른 파일을 여기로 넘긴다. 묶음은 위 자료 등록 창과 같은 뒤 줄(luBackTail) 끝에 서서 하나씩 올라간다(meeting-send.mjs — 놓은 그 사업 보고 id로, 화면을 옮겨도
// 끝까지, 줄은 메모리뿐). 차례를 기다리는 파일도 처음부터 올리는 중 표시에 있어, 다른 화면에서는 하단바 위 한 줄이 묶음 전체의 %로 끝까지 가고 그 보고를 다시 열면
// 사진·회의자료 칸에 올리는 줄이 보인다(meetingSending이 열쇠). 끝은 그 한 줄에 '사진 n장·자료 n개 올렸어요', 못 올렸으면 까닭 + [다시 올리기](못 올린 파일만).
// 폰 앱 뒤에서 올리기(APP-뒤에서올리기 PR-2)는 여기 createMeetingSend에 handoff 한 칸(app-upload.js appUpload().send)을 더하면 된다 — fields가 사진 칸을 만든다.
// APP-뒤에서올리기 PR-2(S58-12, 요청함 11/11 06:56 · 앱 쪽 PR 2346 본문 '웹 연결' 1~5번):
// ① 폰 앱이면 이 들머리에서 묶음을 앱 다리(app-upload.js)에 넘긴다 — 앱이 앱 전용 폴더에 두고 뒤에서 끝까지 올린다(다른 앱으로 가도·앱을 닫아도). 다리가 없거나(PC·폰 브라우저)
//    옛 앱·위젯 로그인 없음·넘기다 실패({ok:false})면 지금 길 그대로 화면 안에서 올린다. 넘기는 것은 파일·사업 보고 id·사진 칸뿐(로그인 정보 없음), 서버 입구·인증은 그대로다.
// ② 앱이 끝을 알려 오면(bindAppJobs → handedJob) 그 줄을 올림·못 올림으로 옮기고 목록을 새로 읽는다. 앱이 멈췄으면 '멈춤 · 까닭 · 앱을 열면 이어 올려요'.
// ③ 브라우저(앱 다리 없음): 화면을 벗어난 사이 다 보내기 전에 끊긴 파일은 돌아오면 그 자리에서 한 번 저절로 다시 보낸다. 그래도 안 되면 그 줄에 [다시](고른 파일은 탭 메모리에만).
// ④ 문구: 화면(앱)을 벗어나 끊긴 것은 인터넷 탓이 아니다 → '앱을 벗어나 멈췄어요 · 다시 올리는 중'. 다 보낸 뒤 끊긴 것은 결과 불명(저절로 다시 보내지 않음 — 두 번 붙지 않게).
const luAppUp=appUpload();
const luAwayWord=()=>/KPTUAndroid/i.test(navigator.userAgent||'')?'앱을':'화면을';
function luMeetingFailure(e){
  const f=luUploadFailure(e);
  if(!e?.away||(f.type!=='unknown_network'&&f.type!=='unknown_timeout'))return f;
  const unsure=word`${luAwayWord()} 벗어난 사이 업로드가 끊겨 올렸는지 확인하지 못했어요. 사업 보고를 열어 붙었는지 확인한 뒤 다시 올려 주세요.`;
  if(e.unsent)return {...f,type:'away',kind:'error',label:'멈춤',away:true,stop:true,message:`${luAwayWord()} 벗어나 업로드가 멈췄어요.`,unsure};
  return {...f,type:'unknown_away',message:unsure};
}
// 돌아와 다시 보내기 전에: 그 사업 보고에 같은 이름·같은 크기의 자료가 이미 붙어 있는지 본다(서버는 올린 파일의 이름·크기를 그대로 적는다).
// 화면이 멈춘 사이 마지막 조각까지 나가 서버가 이미 저장했을 수 있다 — 그때 다시 보내면 같은 자료가 두 번 붙는다. 자기 로그인(owner RLS)으로 읽기만 한다.
// skip: 같은 묶음에서 방금 올린 자료(같은 파일을 두 번 고른 때 앞의 것을 이것으로 보지 않게). 못 읽으면 던진다(부른 곳이 결과 불명으로 둔다).
async function luMeetingHas(target,file,skip=[]){
  const m=normalizeUploadMeeting(target);if(!m||!file?.name)return null;
  const rows=await luApi(`/rest/v1/app_documents?meeting_id=eq.${encodeURIComponent(m.id)}&workspace_id=eq.${encodeURIComponent(luWorkspace)}&file_name=eq.${encodeURIComponent(file.name)}&file_size=eq.${Number(file.size)||0}&select=id,project_id&order=created_at.desc&limit=20`,{singleFlight:false});
  if(!Array.isArray(rows))throw new Error('자료 목록을 확인하지 못했어요.');
  return rows.find(row=>row?.id&&!skip.includes(row.id))||null;
}
// 화면이 다시 보이면 풀린다(이미 보이면 곧). 돌아온 직후 연결이 다시 붙을 틈을 조금 둔다.
const LU_BACK_SETTLE_MS=600;
const luScreenBack=()=>new Promise(done=>{const go=()=>setTimeout(done,LU_BACK_SETTLE_MS);if(document.visibilityState!=='hidden'){go();return}const on=()=>{if(document.visibilityState==='hidden')return;document.removeEventListener('visibilitychange',on);go()};document.addEventListener('visibilitychange',on)});
const luStoppedLine=reason=>`멈춤 · ${uploadReasonText(reason)} · 앱을 열면 이어 올려요`;
const luMeetingGroups=new WeakMap(),luMeetingNotes=new WeakMap();
// 묶음의 끝 알림은 하나만: 다시 줄 서면(하단 [다시 올리기]든 상세 줄의 [다시]든) 떠 있던 알림을 닫는다(다 올라간 뒤에도 '못 올렸어요'가 남지 않게).
// UX-알림하나로(S59-21): 묶음의 알림은 그 묶음의 파일을 맡는다(files) — 보고 상세의 사진·회의자료 올리는 줄이 '실패 [다시]'·'✓ 완료'를 따로 그리지 않게.
const luMeetingNote=(batch,options)=>{luMeetingNotes.get(batch)?.close();if(options)luMeetingNotes.set(batch,announceDock({files:batch.entries.map(e=>e.file),...options}));else luMeetingNotes.delete(batch)};
const luShowReport=id=>{void openReport(id).catch(e=>console.warn('report open failed',e))};
const luAppHandoff=createAppHandoff(luAppUp,{ids:target=>{const m=normalizeUploadMeeting(target);return {meeting:m?.id||'',project:m?.projectId||''}}});
const luMeetingHandoff=(target,items,opts)=>typeof target?.send==='function'?Promise.resolve({ok:false,error:'off'}):luAppHandoff(target,items,opts);
const luMeetingSend=createMeetingSend({
  line:work=>{const run=luBackTail.then(work).catch(e=>{console.error('report background upload failed',e)});luBackTail=run;return run},
  // BIZ-저장먼저닫기 3차(S59-18): 대상이 제 보내기(target.send)를 들고 오면 그것으로 올린다 — [파일·글로 만들기]의 회의자료는 예전 서버 입구 그대로
  // (meeting-from-files.js가 보냄). 줄·차례·표시·끝 알림·[다시 올리기]는 같은 묶음 길이다.
  upload:(target,file,opts)=>typeof target?.send==='function'?target.send(file,opts):luUploadFileForMeeting(target,file,opts),
  isPhoto:isPhotoFile,
  track:(file,batch)=>{let group=luMeetingGroups.get(batch);if(!group){group={sent:0};luMeetingGroups.set(batch,group)}return trackUpload({file,waiting:true,group,back:()=>luShowReport(batch.target.id)})},
  classify:luMeetingFailure,
  scope:luBackScope,gone:luBackGone,
  // 제 보내기(send)를 들고 온 묶음은 앱에 넘기지 않는다: 앱은 자료실 길로 올리므로 서버 입구가 달라진다 — 화면 안에서 같은 뒤 줄로 올린다.
  handoff:luMeetingHandoff,
  handedText:uploadReasonText,back:luScreenBack,verify:luMeetingHas,
  fields:(file,target)=>photoUploadFields(file,normalizeUploadMeeting(target)||{},documentCategories()),
  confirmUnknown:count=>askConfirm(null,{text:`올렸는지 확인하지 못한 파일이 ${count}개 있어요.`,note:word('이미 사업 보고에 붙었다면 다시 올릴 때 같은 자료가 두 번 붙어요. 사업 보고를 열어 없는 것을 확인했다면 [다시 올리기]를 눌러 주세요.'),ok:'다시 올리기'}),
  report:luMeetingSendReport});
// MTG-정기회의자료폴더: 사업 보고에 올라간 회의자료(사진 제외)를 그 회의명과 짝인(없으면 이름이 같은) 자료실 폴더로(meeting-folder.js). 없으면 지금처럼.
// 묶음이 [다시 올리기]로 또 끝나도 이미 넣은 자료는 다시 넣지 않는다(묶음마다 넣은 자료 id를 메모리에만 둔다).
const luMeetingFiled=new WeakMap();
function luFileMeetingDocs(batch){
  const seen=luMeetingFiled.get(batch)||new Set(),ids=batch.entries.filter(e=>e.state==='done'&&!e.photo&&e.doc?.id&&!seen.has(e.doc.id)).map(e=>e.doc.id);
  if(!ids.length||!batch.target?.id||luBackGone(batch.scope))return;
  for(const id of ids)seen.add(id);luMeetingFiled.set(batch,seen);
  void import('./meeting-folder.js').then(m=>m.fileIntoMeetingFolder({docIds:ids,meetingId:batch.target.id})).catch(()=>{});
}
function luMeetingSendReport(ev){
  const {batch}=ev,t=batch.target,back=()=>luShowReport(t.id),retry=()=>{void luMeetingSend.retry(batch)};
  if(ev.type==='done')luFileMeetingDocs(batch);
  // 올라간 파일 하나: 그 보고를 보고 있으면 사진·회의자료 칸이 바로 채워지게 가볍게 알린다(목록 전체를 다시 읽는 kptu:documents-changed는 묶음이 끝날 때 한 번).
  // 앱이 올린 자료(사진 아님)는 화면이 그 파일을 아직 들고 있을 때 여기서 저절로 채운다(화면 안 올리기는 올린 자리에서 이미 한다).
  // 돌아와 보니 서버에 이미 붙어 있던 자료(found)도 같다(올린 자리에서 채우지 못했다).
  if(ev.type==='file'){if(ev.entry?.state==='done'){const file=ev.entry.file;if((ev.entry.byApp||ev.entry.found)&&!ev.entry.photo&&ev.entry.doc?.id&&file){const id=ev.entry.doc.id,fd=new FormData();luAiFill(id,fd,file.name)}window.dispatchEvent(new CustomEvent('kptu:meeting-file-sent',{detail:{meeting_id:t.id}}))}return}
  // 회의자료 놓기 줄이 부른 한 개짜리 묶음(quiet): 진행·끝 알림·[다시]는 놓기 줄이 맡는다(앱에도 넘기지 않는다 — meeting-send.mjs).
  if(batch.quiet)return;
  if(ev.type==='queued'){luMeetingNote(batch,null);return}
  // 앱에 넘기는 동안(몇 초)은 이 화면이 살아 있어야 한다: 넘기는 중임을 알린다. 못 넘기면 지금 길로 올리므로 그 알림을 닫는다.
  if(ev.type==='handing'){luMeetingNote(batch,{text:sendHandingLine({photos:ev.openPhotos,files:ev.openFiles}),note:'다 넘기면 다른 앱으로 가도 끝까지 올려요',back,ms:0});return}
  if(ev.type==='handing-failed'){luMeetingNote(batch,null);return}
  // 앱에 넘김: 화면은 보내지 않는다. 한 줄로 알리고(다른 앱으로 가도 된다), 끝은 앱이 알려 올 때 아래 done이 맡는다.
  if(ev.type==='handed'){luMeetingNote(batch,{text:sendHandedLine({photos:ev.handedPhotos,files:ev.handedFiles}),back});return}
  if(ev.type==='handed-stopped'){luMeetingNote(batch,{text:luStoppedLine(ev.job?.reason),error:true,back,ms:LU_BACK_FAIL_MS});return}
  // 화면을 벗어나 끊긴 파일을 돌아와 다시 보내는 중(까닭대로 — 인터넷 탓이 아니다).
  if(ev.type==='resumed'){luMeetingNote(batch,{text:`${luAwayWord()} 벗어나 멈췄어요 · 다시 올리는 중`,back});return}
  if(ev.type==='kept'){luMeetingNote(batch,{text:'확인하지 못한 파일은 다시 올리지 않았어요',note:word('사업 보고를 열어 붙었는지 확인한 뒤 다시 올려 주세요.'),error:true,back,ms:0,actions:[{label:'다시 올리기',aria:'못 올린 파일 다시 올리기',run:retry}]});return}
  if(ev.type!=='done')return;
  if(ev.sent){if(t.project_id)window.KPTUDriveSummary?.saved?.();window.dispatchEvent(new CustomEvent('kptu:documents-changed',{detail:{project_id:t.project_id||null,meeting_id:t.id}}))}
  // 못 올린 줄의 [다시]도 같은 길(못 올린 것만). 다시 골라야 하는 파일·결과 불명에는 붙이지 않는다.
  if(ev.retry)for(const e of batch.entries)if((e.state==='failed'||e.state==='held')&&!e.fixed)setUploadRetry(e.file,retry);
  const bad=ev.badPhotos+ev.badFiles,ok=ev.okPhotos+ev.okFiles,again=ev.retry?[{label:'다시 올리기',aria:bad?'못 올린 파일 다시 올리기':'취소한 파일 다시 올리기',run:retry}]:[];
  // 못 올린 것이 있으면 한 줄은 짧게('사진 2장 못 올렸어요'), 작은 둘째 줄에 올라간 것과 까닭. 누를 때까지 남는다(저절로 사라지면 못 올린 줄 모르고 지나간다).
  if(bad)luMeetingNote(batch,{text:sendFailLine({badPhotos:ev.badPhotos,badFiles:ev.badFiles}),note:[sendDoneLine({photos:ev.okPhotos,files:ev.okFiles}),ev.message].filter(Boolean).join(' · '),error:true,back,ms:0,actions:again});
  // 화면 쪽은 끝났지만(올림·✕ 취소) 앱이 맡은 파일이 남아 있으면 그 줄을 다시 보인다(다 올렸거나 취소한 것처럼 알리지 않는다). 끝은 앱이 알려 올 때 한 번 더 온다.
  else if(ev.handedPhotos+ev.handedFiles)luMeetingNote(batch,{text:sendHandedLine({photos:ev.handedPhotos,files:ev.handedFiles})+(ev.cancelled?` · ${ev.cancelled}개 취소`:''),back});
  else if(ev.cancelled)luMeetingNote(batch,{text:ok?`${sendDoneLine({photos:ev.okPhotos,files:ev.okFiles})} · ${ev.cancelled}개 취소`:'업로드를 취소했어요',back,ms:LU_BACK_FAIL_MS,actions:again});
  else if(ok)luMeetingNote(batch,{text:sendDoneLine({photos:ev.okPhotos,files:ev.okFiles}),back});
  if(ev.stopped?.type==='drive_auth')void luMaybeReconnectDrive(ev.stopped.error);
}
// 새로 고치면 줄에 선 파일이 알림 없이 사라지므로 올리는 동안은 자료 등록 줄과 같이 먼저 묻는다. 계정·작업공간이 바뀌면 못 올린 파일을 놓는다(meeting-send.mjs watch).
luMeetingSend.watch(window);
// 앱이 알려 오는 묶음을 듣는다. 이 화면이 넘기지 않은 묶음(화면을 닫았다 연 사이 끝났거나 멈춘 것)은 목록을 새로 읽고 한 줄로 알린다(파일은 화면에 없다 — 못 올린 것은 다시 골라야 한다).
function luAppOrphan(job){
  const id=job.target,back=id?()=>luShowReport(id):null,ok=job.docs.filter(Boolean).length,bad=job.errors.filter(Boolean);
  if(job.state==='stopped'){announceDock({text:luStoppedLine(job.reason),error:true,back,ms:LU_BACK_FAIL_MS});return}
  if(ok)window.dispatchEvent(new CustomEvent('kptu:documents-changed',{detail:{project_id:null,meeting_id:id||null}}));
  if(bad.length)announceDock({text:`앱이 올리던 파일 ${bad.length}개를 못 올렸어요`,note:[ok?`${ok}개는 올렸어요`:'',uploadReasonText(bad[0]),'그 파일을 다시 선택해 올려 주세요.'].filter(Boolean).join(' · '),error:true,back,ms:0});
}
bindAppJobs(luAppUp,luMeetingSend,{orphan:luAppOrphan});
// 회의자료 놓기 줄(meeting-drop-queue.mjs)이 파일 하나를 같은 들머리로 올린다: 같은 뒤 줄에 서고(한 번에 하나), 화면을 벗어나 끊기면 돌아와 다시 보낸다.
// 앱에는 넘기지 않는다(끌어 놓기는 PC 길 — 다리가 없다. 놓기 줄이 '올렸어요'를 스스로 알리므로 넘기기만 한 것을 올렸다고 하지 않게).
// 돌려줌: 올린 자료 · 못 올렸으면 던진다(놓기 줄이 [다시]를 맡으므로 이 묶음은 놓는다).
async function luSendOneForMeeting(meeting,file){
  const batch=luMeetingSend.send(meeting,[file],{quiet:true});
  await batch.settled;
  const entry=batch.entries[0];
  if(entry?.state==='done')return entry.doc;
  luMeetingSend.forget(batch);
  throw Object.assign(new Error(entry?.state==='cancelled'?'업로드를 취소했어요.':entry?.state==='gone'?'로그인 계정이 바뀌어 올리지 않았어요.':entry?.message||'파일을 올리지 못했어요.'),{code:entry?.state==='cancelled'?'upload_cancelled':'upload_failed'});
}
function luEnsureManageUi(){if(document.querySelector('#libraryManageModal'))return;document.body.insertAdjacentHTML('beforeend',word`<div id="libraryManageModal" class="modal le-modal hidden" aria-hidden="true"><div class="modal-card medium-card"><div class="modal-head"><div><h2>분류 수정<span class="le-count" data-le-count></span></h2></div><button id="libraryManageClose" class="icon-btn" type="button">×</button></div><div id="libraryCategoryEditor" class="library-category-editor"></div></div></div><div id="libraryEditModal" class="modal hidden" data-enter-save aria-hidden="true"><div class="modal-card small-card"><div class="modal-head"><div><h2>자료 수정</h2></div><button id="libraryEditClose" class="icon-btn" type="button">×</button></div><input id="libraryEditId" type="hidden"><div id="libraryEditFile" class="library-edit-file" hidden><div id="libraryEditFileLine" aria-live="polite"></div><details id="libraryEditPrev" class="library-edit-prev" hidden><summary>이전 파일${chevHtml(false)}</summary><div id="libraryEditPrevList"></div></details><input id="libraryEditReplaceInput" class="library-file-input" type="file" tabindex="-1" aria-label="교체할 파일"></div><label>자료명<input id="libraryEditTitle" type="text"></label><div class="library-edit-grid"><label>분류<select id="libraryEditCategory">${categoryOptions('')}</select></label><label>사업영역<select id="libraryEditProject"></select></label><label>사업 보고<select id="libraryEditMeeting"></select></label><label>출처<input id="libraryEditSource" type="text"></label><label>문서 날짜<input id="libraryEditDate" type="date"></label></div><label>태그<input id="libraryEditTags" type="text" placeholder="쉼표로 구분"></label><label>설명<textarea data-autogrow id="libraryEditDescription" rows="4"></textarea></label><div class="modal-action-footer"><div id="libraryEditStatus" class="status"></div><button id="libraryEditSave" data-enter-save-submit class="primary wide" type="button">수정 저장</button></div></div></div>`);document.querySelector('#libraryManageClose').onclick=()=>luClose('libraryManageModal');document.querySelector('#libraryEditClose').onclick=()=>luClose('libraryEditModal');document.querySelector('#libraryEditSave').onclick=luSaveEdit;luBindReplaceFile()}
// UI-Esc로창닫기: 분류 수정·파일 고치기 창도 공용 창 규칙(accessibility-dialog.js)으로 연다 — Esc = 그 창의 ✕.
// activate·deactivate가 kptu:dialog-opened·closed 알림도 보낸다(전에 여기서 직접 보내던 것과 같은 알림).
const LU_CLOSE={libraryManageModal:'#libraryManageClose',libraryEditModal:'#libraryEditClose'};
function luOpen(id){const m=document.querySelector('#'+id);if(!m)return;const was=m.classList.contains('hidden');m.classList.remove('hidden');m.setAttribute('aria-hidden','false');if(!was)return;const a11y=window.KPTUA11y?.dialog;if(a11y?.activate)a11y.activate(m,{trigger:document.activeElement,initialFocus:m.querySelector(LU_CLOSE[id]),onRequestClose:()=>m.querySelector(LU_CLOSE[id])?.click()});else window.dispatchEvent(new CustomEvent('kptu:dialog-opened',{detail:{modal:m}}))}
function luClose(id){if(id==='libraryEditModal'){luEditSequence++;luEditor=null}const m=document.querySelector('#'+id);if(!m)return;m.classList.add('hidden');m.setAttribute('aria-hidden','true');const a11y=window.KPTUA11y?.dialog;if(a11y?.deactivate)a11y.deactivate(m);else window.dispatchEvent(new CustomEvent('kptu:dialog-closed',{detail:{modal:m}}))}
async function luLoadDocuments(options){if(!luWorkspace)return;await luTakeDocuments(await readDocuments(luApi,luWorkspace,options))}
async function luTakeDocuments(rows){luDocuments=rows;if(luGone.size&&Array.isArray(luDocuments))luDocuments=luDocuments.filter(d=>!luGone.has(d.id));await luLoadPhotoMeetings()}
// ACT-사진 4단계: 사업 보고에 붙은 사진을 사업 보고마다 한 줄로 묶으려면 그 사업 보고의 제목·일시·칸이 필요하다. 사업 보고 표는 읽기만 한다(소유자 RLS, 휴지통 사업 보고는 서버가 숨김).
// 번호 → 사업 보고 행. 물어봤는데 안 돌아온 번호(휴지통)는 null 로 둔다. 읽지 못하면 null: 묶지 않고 사진을 한 장 한 줄로 그대로 보인다.
let luPhotoMeetings=null;
async function luLoadPhotoMeetings(){
  const chunks=photoMeetingChunks(luDocuments);
  if(!chunks.length){luPhotoMeetings=new Map();return}
  try{
    const pages=await Promise.all(chunks.map(ids=>luApi('/rest/v1/app_meetings?workspace_id=eq.'+encodeURIComponent(luWorkspace)+'&id=in.('+ids.map(encodeURIComponent).join(',')+')&select=id,title,series_name,round_no,meeting_at,activity_kind')));
    const found=new Map(pages.flat().map(m=>[m.id,m]));
    luPhotoMeetings=new Map(chunks.flat().map(id=>[id,found.get(id)||null]));
  }catch(e){luPhotoMeetings=null;console.warn('library photo meetings read failed',e?.message||e)}
}
const luListDocs=()=>foldPhotoSets(luDocuments,luPhotoMeetings);
// LIB-정리보충 ②: 사진 묶음 줄(사업 보고 하나)의 실제 사진 자료 행들. 묶음은 계산된 줄이라 옮길 때는 이 행들을 한 번에 옮긴다(사업 보고 연결은 그대로).
function luPhotoSetMembers(meetingId){const set=luListDocs().find(d=>isPhotoSet(d)&&d.meeting_id===meetingId);if(!set)return [];const ids=new Set((set.photos||[]).map(p=>p.id));return luDocuments.filter(d=>ids.has(d.id))}
// 묶음 줄: 사업 보고 하나 = 한 줄. 누르면 그 사업 보고(사진 보기는 사업 보고 화면 쪽 단계에서 이어 붙는다). 사진은 자료실에서 고르거나 옮기거나 지울 수 없다(사업 보고에서 다룸).
function luPhotoSetRowHtml(d){
  const label=luEsc(d.title),date=luDisplayName(d).date,mid=luEsc(d.meeting_id);
  return `<article class="lu-row lu-row-set" role="button" tabindex="0" data-lu-photoset="${mid}" aria-label="사진 보기: ${label}"><span class="lu-file-kind" data-lu-kind="img">그림</span><span class="lu-row-tag">${categoryTag(d.category)}</span><h3 class="lu-row-title">${label}</h3>${reportPhotosHtml(d.meeting_id,new Map([[d.meeting_id,d.photos]]),{more:false})}${date?`<span class="lu-row-date">${luEsc(date)}</span>`:''}${luPhotoSetMenu()?`<button class="icon-btn lu-more-trigger" type="button" aria-label="사진 묶음 관리: ${label}" aria-expanded="false" aria-controls="luMorePanel" data-lu-menu="photoset:${mid}"><span class="more-dots" aria-hidden="true">⋯</span></button>`:''}</article>`;
}
// LIB-정리보충: 사진 묶음 줄 ⋯(우클릭·폰 꾹 눌렀다 떼기)는 폴더 보기에서만 [폴더로 옮기기 ›] 하나(묶음 안 사진 모두 함께, 끌어 놓기와 같은 길).
const luPhotoSetMenu=()=>luGroupBy==='folder'&&luFoldersReady;
const luPhotoSetKey=id=>typeof id==='string'&&id.startsWith('photoset:')?id.slice(9):null;
// ACT-사진 6단계: 사진 묶음 줄을 누르면 사업 보고 화면의 [사진] 보기로 바로 가서 그 사업 보고 묶음 자리에 선다(도착점은 이 함수 하나).
// 사업 보고 화면을 불러오지 못하면 예전처럼 그 사업 보고 결과 창을 연다.
async function luOpenPhotoSet(meetingId){try{await window.KPTUViewLoader?.load?.('meetings');const cols=window.KPTUMeetingColumns;if(cols?.showPhotos&&window.KPTURouter?.go?.('meetings',{source:'delegated'})){cols.showPhotos(meetingId);return}const {openReport}=await import('./report-open.js');await openReport(meetingId)}catch(e){console.error('library photo set open',e);notify(word('사업 보고를 열지 못했어요.'),{error:true})}}
// UI-디자인기준 3/3: the kind comes from the file extension; a name without a known extension uses the type Drive reported (mime_type).
const luFileKind=fileKindOf;
// UI-PC자료실: 줄 오른쪽의 짧은 날짜(월.일). 분류 꼬리표는 자료명 왼쪽으로 옮겼다.
// 자료 날짜가 없는 자료는 올린 날(created_at, 사용자 시간대)을 흐리게 "10.21 올림"으로 보인다.
function luUploadDate(d){const t=new Date(d.created_at||'');if(Number.isNaN(t.getTime()))return '';return String(t.getMonth()+1).padStart(2,'0')+'.'+String(t.getDate()).padStart(2,'0')}
function luRowDate(d){const date=/^\d{4}-(\d{2})-(\d{2})/.exec(d.document_date||'');return date?date[1]+'.'+date[2]:''}
// UI-바구니첨부메모 ⑩: 최신 위, 달별 묶음. 문서 날짜가 없으면 등록한 날로 본다.
const luSortKey=d=>String((d.note?d.updated_at:d.document_date||d.created_at)||'').slice(0,10); // WORKNOTE PR-3: 노트 줄은 고친 날
// FOLDSORT2: '정한 순서' 폴더 안 줄의 순서 값 — 파일 = 연결 줄 sort_order, 노트 = 노트 metadata.order(노트 화면과 같은 칸), 사진 묶음 = 안 사진 값 중 가장 작은 것.
function luOrderOf(order){return d=>{if(d.note)return d.order??null;if(d.photoset){const v=(d.photos||[]).map(p=>order.get(p.id)).filter(x=>typeof x==='number');return v.length?Math.min(...v):null}const v=order.get(d.id);return typeof v==='number'?v:null}}
function luMonthLabel(key){const m=/^(\d{4})-(\d{2})/.exec(key);return m?`${m[1]}년 ${Number(m[2])}월`:'날짜 없음'}
// UI-PC자료실: PC(761px 이상)는 파일 종류 → 분류 꼬리표 → 자료명 한 줄(…) → 날짜 → [펼치기] → ⋯. 줄을 누르면 지금처럼 연다.
// 폰(760px 이하, M2)은 같은 줄을 두 단으로: 다듬은 이름(2줄까지)·오른쪽 날짜 / 아래 작은 줄에 종류·분류. 펼치기는 쓰지 않는다.
const LU_PHONE=typeof matchMedia==='function'?matchMedia('(max-width:760px)'):null;
const luPhone=()=>!!LU_PHONE?.matches;
const LU_EXT=/\.(hwpx?|pdf|xlsx?|xlsm|docx?|pptx?|zip|txt|csv|jpe?g|png)$/i;
// 폰 이름 다듬기(보이는 것만, 저장 이름과 검색 대상은 그대로): 앞의 날짜(YYMMDD·YYYYMMDD + 구분자)는 떼어 오른쪽 날짜로,
// 밑줄은 띄어쓰기로, 끝의 확장자는 뺀다. 날짜 앞머리가 없으면 이름은 밑줄·확장자만 다듬는다. 자료 날짜가 있으면 그 날짜를 보인다.
// 날짜 우선순위(폰·PC 같음): 자료 날짜 → 이름 앞 날짜(luDisplayName().date) → 올린 날 + 올림. PC는 이름은 그대로 두고 날짜만 이 규칙을 쓴다.
function luDisplayName(d){const raw=String(d.title||d.file_name||'파일');let name=raw.replace(LU_EXT,''),date='';const m=/^(?:20)?(\d{2})(\d{2})(\d{2})[_\-\s.]+(.+)$/.exec(name);if(m&&+m[2]>=1&&+m[2]<=12&&+m[3]>=1&&+m[3]<=31){date=m[2]+'.'+m[3];name=m[4]}name=name.replace(/_+/g,' ').replace(/\s+/g,' ').trim();return {name:name||raw,date:luRowDate(d)||date}}
// LIB-종류표잘림: '종류'로 묶은 토글 안에서는 묶음 제목과 같은 분류 표를 줄마다 또 보이지 않는다(데이터는 그대로).
// 추천 칩은 줄 끝 ⋯ 바로 앞 자리(<!--lu-tail-->). 마우스 기기는 ⋯가 없어도(S73-137 C11) 같은 자리.
function luAddSuggest(html,d,node){const s=luSuggestHtml(d,node);return s?html.replace('<!--lu-tail-->',s):html}
// LIB-사진숨김(S60-10, 시안 photo-hide-thumbs.html ⑤): 묶음(폴더·프로젝트·분류 …) 안 사진 자료는 줄에서 빼고 그 묶음 맨 아래 [사진 n] 하나.
// 누르면 그 자리에 작은 그림(누르면 크게 보기, ⋯·우클릭·꾹 누르기 = 그 자료 메뉴). 펼친 묶음(luPhotoOpen)은 화면 메모리만이고
// 자료실에 들어올 때마다 비운다(늘 숨김으로 시작).
// S61-12(커맨드센터 결정 11/13, [파일] 찾기와 같은 규칙): 검색 결과에서도 사진은 줄로 보이지 않고 그 묶음 맨 아래 [사진 n](개수 그대로, 누르면 작은 그림).
// LIB-사진숨김나머지(S61-1, 사용자 결정 11/13 "모두 숨김"): 사업 보고 사진 묶음 줄(ACT-사진 4단계, '사진 n · 보고 제목')도 줄에서 빼고
// 같은 묶음의 [사진 n]에 합친다(n = 직접 올린 사진 + 묶음 안 사진 수). 펼치면 묶음 줄을 그대로(누르기 = 사업 보고 사진 보기, ⋯·끌기 = 폴더로 옮기기)
// 먼저 보이고 이어서 직접 올린 사진의 작은 그림. 묶음은 계산된 줄이라 자료는 바뀌지 않는다.
const luPhotoOpen=new Set();
const luIsPhotoRow=d=>isPhotoSet(d)||isPictureDoc(d);
const luPhotoCount=photos=>photos.reduce((n,d)=>n+(isPhotoSet(d)?(d.count|0):1),0);
function luPhotoTail(node,photos){
  const key=node?.key||'top',open=luPhotoOpen.has(key),sets=photos.filter(isPhotoSet),singles=photos.filter(d=>!isPhotoSet(d));
  const tiles=open?singles.map(d=>({id:d.id,title:d.title||d.file_name||'사진'})):[];
  // S69-14(사용자 11/24): 선택 모드에서도 ⋯를 두고(우클릭·⋯ = 고른 것 모두 메뉴, 문서 줄과 같음) 그림 왼쪽 위에 고르기 칸(보이는 표시는 공용 동그란 배지, S69-24).
  const pick=t=>luPick.items?`<input type="checkbox" class="lu-pick lu-pick-tile photo-pick" data-lu-pick="${luEsc(t.id)}" aria-label="선택: ${luEsc(t.title)}"${luPick.items.has(t.id)?' checked':''}><span class="photo-pick-mark" aria-hidden="true"></span>`:'';
  const menu=t=>`<button class="icon-btn lu-more-trigger" type="button" aria-label="자료 관리: ${luEsc(t.title)}" aria-expanded="false" aria-controls="luMorePanel" data-lu-menu="${luEsc(t.id)}"><span class="more-dots" aria-hidden="true">⋯</span></button>`;
  const setRows=open&&sets.length?`<div class="lu-photo-sets">${sets.map(d=>luDragRowHtml(d,node)).join('')}</div>`:'';
  return `<div class="lu-photo-fold" data-lu-photo-fold="${luEsc(key)}">${photoToggleHtml(luPhotoCount(photos),{open,attrs:` data-lu-photos="${luEsc(key)}"`})}${setRows}${open&&tiles.length?photoTilesHtml(tiles,t=>({attrs:` data-lu-document="${luEsc(t.id)}"`,menu:menu(t),lead:pick(t)}),{label:'사진'}):''}</div>`;
}
function luRowHtml(d,node){if(isPhotoSet(d))return luPhotoSetRowHtml(d);const sameTag=luGroupBy==='category'&&node?.category!==undefined&&node.category===categoryOf(d.category),raw=luEsc(d.title||d.file_name||'파일'),view=luPhone()?luDisplayName(d):{name:d.title||d.file_name||'파일',date:luDisplayName(d).date},date=luEsc(view.date),upload=view.date?'':luEsc(luUploadDate(d));return `<article class="lu-row${luPick.items?' lu-row-picking':''}${isLibraryPhoto(d)?' lu-row-photo':''}" role="button" tabindex="0"${luPick.items?' data-press="off"':''} data-lu-document="${luEsc(d.id)}"${sameTag?' data-lu-notag':''}${isNewUpload(d)?' data-lu-new':''}>${luPick.items?`<input type="checkbox" class="lu-pick" data-lu-pick="${luEsc(d.id)}" aria-label="선택: ${raw}"${luPick.items.has(d.id)?' checked':''}>`:''}${(k=>`<span class="lu-file-kind" data-lu-kind="${luKindKey(k)}">${k}</span>`)(luFileKind(d.file_name,d.mime_type))}${isLibraryPhoto(d)?`<span class="lu-thumb" data-lu-thumb="${luEsc(d.id)}" aria-hidden="true"></span>`:''}${sameTag?'':`<span class="lu-row-tag">${categoryTag(d.category)}</span>`}<h3 class="lu-row-title">${luEsc(view.name)}</h3>${date?`<span class="lu-row-date">${date}</span>`:upload?`<span class="lu-row-date lu-row-date-upload">${upload}<small> 올림</small></span>`:''}<button class="icon-btn lu-expand" type="button" hidden aria-expanded="false" aria-label="전체 이름 보기" data-lu-expand="${luEsc(d.id)}"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button><!--lu-tail-->${rowDotsShown({touchPath:true})?`<button class="icon-btn lu-more-trigger" type="button" aria-label="자료 관리: ${raw}" aria-expanded="false" aria-controls="luMorePanel" data-lu-menu="${luEsc(d.id)}"><span class="more-dots" aria-hidden="true">⋯</span></button>`:''}</article>`}
// UI-PC자료실 C: 검색어가 있을 때 꺼 둔 분류에 걸린 자료 수를 목록 아래에 작게 알리고, [켜기]로 그 분류만 켠다.
function luOffHint(hidden){if(!hidden.length)return '';const names=[...new Set(hidden.map(d=>topCategoryOf(d.category)))];return `<p class="lu-off-hint" role="status">${luEsc(names.join('·'))} 분류 ${hidden.length}건은 꺼져 있어요 <button type="button" class="lu-off-show" data-lu-show-off="${luEsc(JSON.stringify(names))}">켜기</button></p>`}
// LIB-토글트리 ②(docs/design/library-tree.md 5절): 목록은 토글 안 토글. 상태 주인은 이 모듈, 그리기는 luRenderLibrary 하나.
// 펼침: 거르지 않을 때는 사용자가 연 토글(luOpen), 거를 때(검색·담당조직·프로젝트·기본과 다른 종류 칩)는 맞는 자료가 든 토글을 펼치고
// 그 동안 사용자가 여닫은 것은 따로(luFilterOpen) 기억한다. 거르기를 풀면 직전 펼침으로 돌아간다. 자료실에 들어올 때는 맨 위 단만(결정 D13).
let luGroupBy='project',luSessionFolder=false,luFolders_=[],luFolderItems=[],luOrganizations=null,luMyOrganizations=[],luOrganizationsLoading=null,luLastTree=[],luFilterSignature='';
const luOpened=new Set(),luFilterOpen=new Map(),luShowAll=new Set();
// S69-68 UI-오른쪽목록펼치기: 탐색기 오른쪽 칸 폴더 줄 펼침(화면 메모리) — 나무 펼침(luOpened)과 따로, 들어가기·나무 펼치기가 바꾸지 않는다.
const luXOpen=new Set();
// WORKNOTE PR-3: 업무 메모 노트(폴더 읽기와 함께 읽고 다 받은 뒤 한 번에 그림 — luLoadFolders). 노트 줄은 폴더 묶기에서만 섞인다.
let luNotesUi=null;
function luNotes(){if(!luNotesUi)luNotesUi=createLibraryNotes({api:luApi,esc:luEsc,workspace:()=>luWorkspace,render:()=>luRenderLibrary(),folders:()=>luFolders_});return luNotesUi}
function luResetTree(){luXOpen.clear();luOpened.clear();luFilterOpen.clear();luShowAll.clear();luFilterSignature='';luTwo?.reset?.()}
// 폴더 표(app_library_folders·_items, 소유자 RLS)는 읽기만 한다. 표가 없거나 읽기에 실패하면 폴더 없이 그대로 그린다.
async function luLoadFolders(){if(!luWorkspace)return;const w=encodeURIComponent(luWorkspace);try{const [folders,items]=await(read=>luFolderUi?luFolderUi.fresh(read):read())(()=>Promise.all([readLibraryFolders(luApi,luWorkspace),readLibraryFolderItems(luApi,luWorkspace),luNotesFirst?luNotesFirst():luNotes().load()]));/* 요청 3885: 방금 옮긴 것이 서버에 들어간 뒤의 목록만 받는다 */luFolders_=Array.isArray(folders)?folders:[];luFolderItems=Array.isArray(items)?items:[];luFoldersReady=true;if(window.KPTURouter?.current==='library')luDrive().changed(luDriveSign())}catch{luFolders_=[];luFolderItems=[];luFoldersReady=false}}
// SUMMARY-자료요약노트 ①: 이미 요약 노트가 있는 자료(노트 표시 metadata.summary.doc)를 뒤에서 읽어 메뉴 글자를 정한다(library-summary-marks.mjs). 못 읽으면 비워 두고 누를 때 다시 확인한다.
let luSummaryDocs=new Set();
async function luLoadSummaryDocs(){if(!luWorkspace)return;try{luSummaryDocs=await(await import('./library-summary-marks.mjs')).readSummaryMarks(luWorkspace)}catch{luSummaryDocs=new Set()}luSummaryLate()}
// 답보다 먼저 연 메뉴의 [요약…]은 그 줄만 [요약 보기]로 맞춘다.
function luSummaryLate(){const b=luActiveMenu&&luMenuPanel.querySelector('[data-lu-sum-open][aria-expanded="false"]'),id=b?.dataset.luSumOpen;if(!luSummaryDocs.has(id))return;const on=b===document.activeElement;b.outerHTML=luSummaryEntryHtml(id);if(on)luMenuPanel.querySelector('[data-lu-summary]').focus()}
// [요약 ›] › [직접 쓰기]·[요약 보기]: 그 자료를 원문으로 연결한 요약 노트를 '자료 요약' 폴더에 만들거나(없을 때) 있는 노트를 연다. 자료 자체는 건드리지 않는다.
// SUMMARY-자료요약노트 ④: [요약 ›] › [받기] — AI가 요약을 노트 '자료 요약' 폴더에 만든다(서버가 쓰고, 고친 요약이 있으면 먼저 묻는다). 만드는 중 n건 줄은 summary-ai-start.js가 맡는다.
async function luAiSummary(id,anchor){const d=luDocuments.find(x=>x.id===id);if(!d)return;try{const m=await import('./summary-ai-start.js');await m.startAiSummary({id:d.id,name:d.title||d.file_name||''},anchor,window.KPTURuntime)}catch(err){notify(err?.message||'요약을 시작하지 못했어요.',{error:true})}}
async function luOpenSummary(id){const d=luDocuments.find(x=>x.id===id);if(!d)return;try{const m=await import('./summary-note-create.js');const r=await m.startSummaryNote({id:d.id,name:d.title||d.file_name||''},window.KPTURuntime);if(r.created)luSummaryDocs.add(String(d.id).toLowerCase());m.openSummaryNote(r.id,window.KPTURuntime)}catch(err){notify(err?.message||'요약 노트를 열지 못했어요.',{error:true})}}
// SUMMARY-요약메뉴합치기(2026-12-04 사용자 결정 B): 요약 입구는 메뉴 한 줄. 요약 노트가 있으면 [요약 보기], 없으면 [요약 ›] → 옆 목록 [받기]·[직접 쓰기].
// 자료 줄 메뉴(⋯·우클릭·폰 꾹 누르기)는 모두 luOpenMenu 한 곳에서 이 줄을 그린다. 옆 목록은 공용 고르기 창(library-move-picker.js, 찾기 칸 없이)이다.
const luSummaryChoices=()=>[...(aiOn(window.KPTURuntime)?[{id:'ai',label:'받기',name:'받기',enabled:true}]:[]),{id:'write',label:'직접 쓰기',name:'직접 쓰기',enabled:true}];
const luSummaryEntryHtml=id=>luSummaryDocs.has(id)?`<button type="button" data-lu-summary="${luEsc(id)}">요약 보기</button>`:`<button type="button" data-lu-sum-open="${luEsc(id)}" aria-haspopup="dialog" aria-expanded="false">요약…</button>`;
let luSumPicker=null,luSumLoading=null;
function luSumPickerGet(){return luSumPicker?Promise.resolve(luSumPicker):(luSumLoading??=import('./library-move-picker.js').then(m=>(luSumPicker=m.createMovePicker({esc:luEsc,id:'luSummaryPicker',label:'요약',foot:false,folderIcons:false,find:false}))))}
async function luToggleSummary(button,forceOpen=false){
  const picker=await luSumPickerGet();
  if(picker.isOpen){const same=button.getAttribute('aria-expanded')==='true';void picker.close();button.setAttribute('aria-expanded','false');if(same&&!forceOpen)return}
  if(!luActiveMenu||!button.isConnected)return;
  void luFolderUi?.closeMove();
  const id=button.dataset.luSumOpen,anchor=luActiveMenu.trigger;
  picker.open({anchor:button,place:'side',rows:()=>({recent:[],all:luSummaryChoices()}),onClosed:()=>button.setAttribute('aria-expanded','false'),
    onPick:choice=>{luCloseMenu(()=>{if(choice==='ai')void luAiSummary(id,anchor);else void luOpenSummary(id)})}});
  button.setAttribute('aria-expanded','true');
}
async function luLoadAll(options){void loadMemos();void luLoadSummaryDocs();await Promise.all([luLoadDocuments(options),luLoadFolders(),luLoadTrashCount()]);if(aiOn(window.KPTURuntime))void import('./summary-ai-start.js').then(m=>m.resumeSummaryJobs()).catch(()=>{})} // S69-95: 자료 ⋯ [메모 n]
// TRASH-다른삭제 3단계: 보관 창 휴지통에서 폴더를 되돌리거나 영구 삭제하면 이미 열려 있는 자료실도 폴더 표를 다시 읽는다(안 열렸으면 처음 열 때 읽는다).
window.addEventListener('kptu:library-folders-changed',()=>{if(!luWorkspace)return;void luLoadFolders().then(()=>luRenderLibrary()).catch(()=>{})});
// WORKNOTE PR-3: 노트를 휴지통에서 되돌리거나(노트 화면·되돌리기 알림) 노트 폴더 잠금이 바뀌면 노트 줄을 다시 맞춘다(같은 읽기·같은 그리기 주인).
window.addEventListener('kptu:basket-notes-restored',()=>{if(!luWorkspace||!luNotesUi)return;void luNotes().load().then(()=>luRenderLibrary()).catch(()=>{})});
window.addEventListener('kptu:feature-lock-changed',()=>{if(luNotesUi?.ready())luRenderLibrary()});
// 담당조직 묶기·일괄 바꾸기를 처음 고를 때 한 번 읽는다(조직 순서는 organization-order.js). 실패하면 조직 이름 없이 묶는다.
// 묶기(이미 붙은 자료 보여 주기)는 모든 조직 이름을 쓰고, 일괄 바꾸기(고르기 칸)는 내 담당조직만 쓴다(my-organizations.js, ORG-고르기통일).
function luLoadOrganizations(){if(luOrganizations||luOrganizationsLoading||!luWorkspace)return luOrganizationsLoading;const user=luUser?.id||'';luOrganizationsLoading=Promise.all([luApi('/rest/v1/app_suborganizations?workspace_id=eq.'+encodeURIComponent(luWorkspace)+'&select=id,name,active&order=id.asc'),user?luApi('/rest/v1/app_suborganization_assignees?user_id=eq.'+encodeURIComponent(user)+'&select=organization_id').catch(()=>[]):[],import('./organization-order.js')]).then(([rows,assignees])=>{const sort=list=>window.KPTUOrganizationOrder?.sort?.(list)||list;luOrganizations=sort(rows||[]);luMyOrganizations=sort(pickMyOrganizations(rows||[],Array.isArray(assignees)?assignees:[]))}).catch(()=>{luOrganizations=[];luMyOrganizations=[]}).finally(()=>{luOrganizationsLoading=null;luRenderLibrary()});return luOrganizationsLoading}
// 일괄 바꾸기의 담당조직 칸: 내 담당조직만. 고른 자료가 모두 이미 붙어 있는 조직(지금 값)이 담당 밖이면 그 한 곳만 함께 보여 지금 값을 알 수 있게 한다.
function luBulkOrganizations(cur){const order=window.KPTUOrganizationOrder,mine=luMyOrganizations||[];const now=cur&&!mine.some(o=>o.id===cur)?(luOrganizations||[]).find(o=>o.id===cur):null;const list=now?(order?.sort?order.sort([...mine,now]):[...mine,now]):mine;return order?.forPicker?order.forPicker(list,cur?[cur]:[]):list}
const luKindKey=k=>k==='파일'?'other':k==='그림'?'img':k==='웹'?'web':k.toLowerCase();
// LIB-위쪽한줄(11/09 사용자 B·가안): 묶기(폴더·사업영역·담당조직·분류·월별)는 폰·폴드·PC 모두 위 줄 고르기 상자 [폴더 ▾] 하나다(아래 알약·칩 줄은 없앴다).
// 보이는 순서는 서버에 기억한 묶기 순서(library_view.group_order) 그대로이고, 폴더 표를 못 읽으면 [폴더]는 없다. 고른 값 기억은 지금처럼 groupBy.
function luGroupOptions(){return orderedGroups(luGroupOrder).filter(value=>value!=='folder'||luFoldersReady)}
function luRenderGroupBy(){
  const host=document.querySelector('#libraryGroupBy');if(!host)return;
  const options=luGroupOptions(),sig=options.join(',');
  if(host.dataset.luOptions!==sig){host.dataset.luOptions=sig;host.innerHTML=options.map(value=>`<option value="${value}">${luEsc(GROUP_LABELS[value])}</option>`).join('')}
  if(host.value!==luGroupBy)host.value=luGroupBy;
  if(!host.dataset.luBound){host.dataset.luBound='1';host.addEventListener('change',()=>luChooseGroup(host.value))}
}
function luChooseGroup(value){if(value===luGroupBy||!luGroupOptions().includes(value))return;luGroupBy=value;luInFolder=null;luOutOnly=false;luSessionFolder=value==='folder';luUserChangedView('groupBy');luOpened.clear();luFilterOpen.clear();luShowAll.clear();if(value==='organization')luLoadOrganizations();luRenderLibrary()}
function luFiltering(q,pid){const names=topDocumentCategories(),off=names.filter(n=>luCategoryOff.has(n)),base=names.filter(n=>luBaselineOff.has(n)),categories=off.length>0&&!(off.length===base.length&&off.every(n=>base.includes(n)));return !!(q||luOrganization||(pid&&pid!=='all')||categories||activeSubcategory(names,luCategoryOff,luCategorySub))}
function luIsOpen(key,filtering,matched){return filtering?(luFilterOpen.has(key)?luFilterOpen.get(key):matched.has(key)):luOpened.has(key)}
// LIB-맨위메뉴하나(빠짐9, 요청 10/28 08:25 ①): [모두 펴기·접기]는 자료실 칸 맨 위 ⋯ 메뉴 한 줄. 지금 상태(토글 수·모두 열림)는 메모리에만 둔다.
let luExpandNow={count:0,open:false};
function luRenderExpandAll(filtering,matched){const all=luTreeKeys(luLastTree),two=luTwoActive();luExpandNow={count:all.length,open:all.length>0&&all.every(k=>two?luTwo.openNow(k):luExplorerNow?luXOpen.has(k):luIsOpen(k,filtering,matched))}}
function luExpandAll(){const all=luTreeKeys(luLastTree),open=!luExpandNow.open;if(luTwoActive()){luTwo.setAll(all,open);return}if(luExplorerNow){luXOpen.clear();if(open)all.forEach(k=>luXOpen.add(k));luRenderLibrary();return}if(luFilterSignature&&luFilterSignature!=='-')for(const k of all)luFilterOpen.set(k,open);else{luOpened.clear();if(open)all.forEach(k=>luOpened.add(k))}luRenderLibrary()}
// LIB-폴더100단 ②(2026-10-28 10:34): 깊은 폴더는 '들어가기'로 그 폴더만 본다(탐색기 방식, PC·폰 같게). 상태 주인은 luInFolder(폴더 id, 화면 메모리만).
// 들어가면 목록은 그 폴더 하나(열린 채, 들여쓰기는 그 폴더 기준 0단부터)이고, 목록 위 위치 줄 '자료실 › 조직 › 민자도시철도'의 칸을 누르면 그 단계로 간다.
// 폴더 묶기에서만 쓰고, 묶기를 바꾸거나 폴더가 사라지면(지움·휴지통) 저절로 '자료실'로 돌아온다. 검색·분류 칩 거르기는 들어간 폴더 안에서 그대로 걸린다.
let luInFolder=null;
// FILES-폰폴더위로 ⑤: 폰 '그 폴더만'에서 하위 폴더로 한 단계씩 내려온 길(folder-walk.mjs, 파일·노트·사진과 같은 규칙). 화면 메모리만.
let luWalk=[];
// S55-08 LIB-나무폴더밖: 왼쪽 나무 '폴더 밖' 줄을 누르면 오른쪽은 폴더 밖 자료만(luOutOnly, 화면 메모리만). 폴더로 들어가거나 '자료실 전체'를 누르면 풀린다.
// 뒤로가기는 폴더로 들어갈 때와 같은 라우터 한 겹(library-out)으로 한 단계 위(자료실 전체).
let luOutOnly=false,luOutLayer=null;
const luRebase=(n,base)=>({...n,depth:n.depth-base,children:n.children.map(c=>luRebase(c,base))});
// NAV-새로고침제자리: the folder entered is written to the address (?view=library&folder=<id>, no history entry of its own), so a reload
// enters it again. The address is read when the screen loads (luTakePlace) and applied when the list is drawn after the folders are read.
// A folder can only be entered in 폴더 묶기, so the address also says the 묶기: once the folders are read, a folder written in the address
// opens 폴더 묶기 for this visit (like luSessionFolder; nothing new is saved) unless the person already chose another 묶기 on this visit.
// The server's remembered 묶기 may not be saved yet when the page is reloaded right after choosing 폴더, so it is not waited for.
let luPlaceFolder=null;
function luApplyPlaceFolder(){
  if(!luPlaceFolder||!luFoldersReady)return;
  const id=luPlaceFolder;luPlaceFolder=null;
  if(!luFolders_.some(f=>f.id===id)||(luGroupBy!=='folder'&&luViewPending.has('groupBy')))return;
  if(luGroupBy!=='folder'){luGroupBy='folder';luSessionFolder=true;luOpened.clear();luFilterOpen.clear();luShowAll.clear()}
  luInFolder=id;luOpened.add('f:'+id);
}
function luTakePlace(){const q=new URLSearchParams(globalThis.location?.search||''),id=q.get('folder')||'';luPlaceFolder=q.get('view')==='library'&&/^[A-Za-z0-9_.:-]{1,80}$/.test(id)?id:null}
function luFolderScope(tree){
  if(luInFolder&&(luGroupBy!=='folder'||!luFolders_.some(f=>f.id===luInFolder)))luInFolder=null;
  // 폴더 밖 겹을 먼저 맞춘 뒤(닫힐 것은 닫고) 폴더 겹을 맞춘다 — 두 겹이 동시에 열려 있지 않게.
  const outNode=luOutOnly&&!luInFolder&&luGroupBy==='folder'?tree.find(n=>n.key===OUT_KEY):null;
  if(!outNode)luOutOnly=false;
  luSyncOutLayer();
  luSyncFolderLayer();
  if(!luPlaceFolder)window.KPTURouter?.setPlace?.('library',{folder:luInFolder});
  if(outNode)return [outNode];
  if(!luInFolder)return tree;
  let found=null;luTreeWalk(tree,n=>{if(!found&&n.key==='f:'+luInFolder)found=n});
  return found?[luRebase(found,found.depth)]:[];
}
// LIB-폴더100단(10:34): 들어간 폴더는 라우터 한 겹(BUG-뒤로가기 공용 규칙 KPTURouter.layer). 폰 뒤로가기(갤럭시 뒤로)·브라우저 뒤로 = 한 단계 위.
// 뒤로로 겹이 닫히면 위 폴더로 올라가고, 위 폴더가 남아 있으면 그 폴더의 겹을 새로 연다(라우터가 닫힌 겹을 정리한 뒤, 같은 주소 기록 1개).
// 맨 위(자료실)에 닿으면 겹 없음. 위치 줄·묶기 바꾸기로 '자료실'에 돌아오면 겹을 스스로 닫는다. 선택 모드·메뉴 겹이 위에 있으면 그것부터 닫힌다.
// 다른 화면으로 가면 라우터가 겹을 잊는다(luBindList).
let luFolderLayer=null,luFolderStepping=false;
function luSyncFolderLayer(){
  if(luFolderStepping)return;
  // NAV-PC앞뒤통일: › (or the browser's forward) over the folder's entry enters the same folder again (reopen).
  const reopenId=luInFolder;
  // NAV-PC뒤로직전2: 겹은 폰(≤760)만. 넓은 화면은 들어간 폴더마다 라우터 pick 한 칸(luEnterFolder) — 노트 폴더와 같은 규칙.
  if(luInFolder&&!luFolderLayer&&luPhone()&&window.KPTURouter?.current==='library')luFolderLayer=window.KPTURouter?.layer?.open('library-folder',{reopen:()=>luEnterFolder(reopenId),close:()=>{
    // FILES-폰폴더위로 ⑤: '그 폴더만'에서 한 단계씩 내려왔으면 [‹]와 같이 한 단계 위(돌아올 나무 자리는 그대로).
    // FOLDER-나무새기준 ④: 들어온 폴더(두 손가락)에서는 뒤로 키 한 번에 펼친 자리 그대로 나무로.
    const step=LU_PHONE?.matches?walkUp(luWalk):{to:null,walk:[]};
    const back=step.to?null:luTreeBack;if(!step.to)luTreeBack=null;
    const up=step.to||(back?null:luFolders_.find(f=>f.id===luInFolder)?.parent_id||null);luWalk=step.walk;
    if(back)queueMicrotask(()=>luRestoreTree(back));
    luInFolder=up&&luFolders_.some(f=>f.id===up)?up:null;luFolderLayer=null;
    if(luInFolder)luOpened.add('f:'+luInFolder);
    luFolderStepping=true;try{luRenderLibrary()}finally{luFolderStepping=false}
    if(luInFolder)queueMicrotask(luSyncFolderLayer);
    return true;
  }})||null;
  else if(!luInFolder&&luFolderLayer){const l=luFolderLayer;luFolderLayer=null;l.close()}
}
// FOLDER-나무새기준 ④(S51-12): 폴더 묶기에서 ⋯ [이 폴더로 들어가기] = 그 폴더만(들어가기와 같은 화면, [‹] 위치 줄),
// [‹]·뒤로 키 = 펼친 자리·화면 위치 그대로 나무로. 돌아올 자리는 화면 메모리만(luTreeBack).
let luTreeBack=null;
// 폰 ⋯ [이 폴더로 들어가기] = 그 폴더 열기: 맨 위 목록에서는 돌아올 자리를 기억하고, 폴더 안에서는 한 단계 안으로.
function luPressEnter(id){if(!id)return;if(!luInFolder&&!luOutOnly)luFocusFolder(id);else{luEnterFolder(id)}}
function luFocusFolder(id){if(luGroupBy!=='folder'||luInFolder||!id||!luFolders_.some(f=>f.id===id))return;luTreeBack={y:window.scrollY,id};luOpened.add('f:'+id);luEnterFolder(id)}
function luRestoreTree(back){if(!back)return;settleGestureAreas();window.scrollTo({top:back.y,behavior:'instant'});const head=[...document.querySelectorAll('#documentList summary.lu-node-head')].find(h=>h.parentElement?.dataset.luNode==='f:'+back.id);head?.focus?.({preventScroll:true})}
// FILES-폰폴더위로 ①④⑤: [‹]·화면 왼쪽 끝 밀기(뒤로 키도 같은 규칙) = 내려온 길이면 한 단계 위, 들어온 폴더면 나무로. '자료실'은 늘 나무(luLeaveFocus).
function luFocusUp(){if(!luInFolder)return;const step=LU_PHONE?.matches?walkUp(luWalk).to:null;if(step){luEnterFolder(step);return}
  // S69-28 LIB-한칸탐색기: 넓은 화면 탐색기는 [‹] = 위 폴더(맨 위 폴더면 자료실 전체). 왼쪽 나무가 늘 보이므로 '나무 자리 되살리기'가 따로 없다.
  if(luExplorerNow&&LU_SPLIT?.matches){luTreeBack=null;const up=luFolders_.find(f=>f.id===luInFolder)?.parent_id||null;luEnterFolder(up&&luFolders_.some(f=>f.id===up)?up:null);return}
  luLeaveFocus()}
function luLeaveFocus(){if(!luInFolder)return;const back=luTreeBack;luTreeBack=null;luEnterFolder(null);luRestoreTree(back)}
document.addEventListener('click',e=>{const b=e.target.closest?.('#libraryPath [data-lu-path-back]');if(!b)return;e.preventDefault();luFocusUp()});
// S69-19: 폰 위치 줄(지금 폴더 위 단계들)도 길면 가운데를 '…' 하나로(누르면 가려진 단계 목록, folder-path-more.js).
function luPhoneAncHtml(steps){const sep='<span class="ft-focus-sep" aria-hidden="true">›</span>',one=f=>`<button type="button" class="ft-btn ft-focus-step" data-lu-path="${luEsc(f.id)}">${luEsc(f.name)}</button>`;const c=collapseSteps(steps,{max:3,tail:1});return(c.hidden.length?[one(c.head[0]),moreStepHtml(c.hidden,{cls:'ft-btn ft-focus-step',attr:'data-lu-path',esc:luEsc,sep:''}),...c.tail.map(one)]:steps.map(one)).map(x=>x+sep).join('')}
// UI-자료실파일모양(S69-85 ②, 살릴 것 7): 주소 줄은 하나 — 폴더 안이면 위치 줄 끝에 작은 [드라이브 ↗]만 두고, 맨 위 저장 위치 줄(#libraryDriveLine)은 LIB-경로줄없앰(2026-11-29)부터 밀렸을 때 상태 글만(library-drive-line.js render).
function luRenderPath(box){luRenderPathNow(box);luDrive().render()} // S69-20: 저장 위치 줄도 지금 자리(폴더 안·밖)에 맞춘다
function luRenderPathNow(box){
  let nav=document.querySelector('#libraryPath');
  if(luTwoActive()){nav?.remove();return} // LIB-두칸보기: 두 칸은 칸마다 위치 줄
  if(!luInFolder){nav?.remove();return}
  // NOTE-탐색기 후속 ⑧: 위치 줄은 노트와 같은 공용 부품(folder-path.mjs, 모양 base-ui.css .fp-path).
  if(!nav){nav=document.createElement('nav');nav.id='libraryPath';nav.setAttribute('aria-label','지금 위치');box.before(nav)}
  // S51-24 FOLDER-그폴더만같은모양: 폰 '그 폴더만'은 나무와 같은 상자 — 위치 줄을 목록 상자 맨 위 작은 회색 줄(공용 .ft-focus-anc)로,
  // 바로 아래 그 폴더 줄(열린 폴더 그림 + 굵은 이름 + 개수)이 상자 머리. 맨 앞 '자료실'은 [‹]처럼 펼친 자리 그대로 나무로. 넓은 화면은 지금 위치 줄 그대로.
  const phone=!!LU_PHONE?.matches,trail=folderTrail(luFolders_,luInFolder);
  nav.className=phone?'ft-focus-anc lu-focus-anc':'fp-path';
  nav.innerHTML=phone?`<button type="button" class="ft-btn ft-focus-back" data-lu-path-back aria-label="${walkUpLabel(luWalk)}" title="${walkUpLabel(luWalk)}">‹</button>`+luPhoneAncHtml([{id:'',name:'업무 자료'},...trail.slice(0,-1)])
      // S69-28: 탐색기 칸에는 지금 폴더 줄(상자 머리)이 없으므로 위치 줄 끝에 지금 폴더 이름(굵게) — 한 번만 보인다.
      +(luExplorerNow&&trail.length?`<b class="lu-focus-here" aria-current="location">${luEsc(trail.at(-1).name)}</b>`:'')
    :`<button type="button" class="icon-btn fp-up" data-lu-path-back aria-label="${luExplorerNow&&LU_SPLIT?.matches?'위 폴더로':'폴더 나무로'}">‹</button>`+folderPathHtml({rootLabel:'업무 자료',trail:luExplorerNow&&LU_SPLIT?.matches?trail.slice(0,-1):trail,linkAll:!!(luExplorerNow&&LU_SPLIT?.matches),attr:'data-lu-path',esc:luEsc});// UI-중복제목(요청 4515): 넓은 탐색기의 지금 폴더는 왼쪽 나무에서 강조돼 있으므로 위치 줄 끝에 같은 이름을 또 그리지 않는다.
  // LIB-받는폴더나누기(S60-18, 시안 ①): 받는 폴더를 연 화면이고 그 안에 자료가 있으면 위치 줄 끝에 작은 [폴더로 나누기].
  if(luSortReady(luInFolder))nav.insertAdjacentHTML('beforeend',sortButtonHtml());
  nav.hidden=false;
}
// LIB-받는폴더나누기: 창·제안·옮기기는 library-sort.js 하나. 여기서는 단추 자리(한 칸 위치 줄·두 칸 칸 머리·폴더 메뉴)와 상태만 건넨다.
let luSortUi=null;
function luSort(){if(!luSortUi)luSortUi=createReceiveSort({api:luApi,esc:luEsc,state:()=>({workspace:luWorkspace,folders:luFolders_,items:luFolderItems,docs:luDocuments,listDocs:luListDocs(),receiveId:luReceiveFolder()?.id||null,categoryOf:name=>categoryOf(name)}),reload:async()=>{await luLoadFolders();luRenderLibrary()},say:luRenameNotice});return luSortUi}
// LIB-정돈제안(S61-13): 자료실 전체(또는 고른 폴더 안)의 흩어진 같은 종류 자료 묶음 — 같은 창 부품·옮기기 길(library-sort.js createTidySuggest).
// 단추 자리: 자료실 맨 위 ⋯(폴더 보기, 들어간 폴더가 있으면 그 안)·PC 빈 자리 우클릭(그 칸의 지금 폴더)·폴더 메뉴(그 폴더 안).
let luTidyUi=null;
function luTidy(){if(!luTidyUi)luTidyUi=createTidySuggest({api:luApi,esc:luEsc,state:()=>({workspace:luWorkspace,folders:luFolders_,items:luFolderItems,docs:luDocuments,listDocs:luListDocs(),receiveId:luReceiveFolder()?.id||null}),reload:async()=>{await luLoadFolders();luRenderLibrary()},say:luRenameNotice});return luTidyUi}
const luSortReady=id=>luWrite()&&!!id&&luFoldersReady&&luReceiveFolder()?.id===id&&luSort().count()>0;
document.addEventListener('click',e=>{const b=e.target.closest?.('[data-lu-sort]');if(!b)return;e.preventDefault();void luSort().open(b)});
// FILES-폴드나무목록 ⑦(S51-20 ④, 시안 docs/design/mockups/files-fold-tree-list.html '같은 종류'): 펼친 폴드·PC(600px~, 공용 판정 screen-width.mjs)에서
// 폴더 묶기면 왼쪽 폴더 나무 | 오른쪽 목록. 나무 줄을 누르면 그 폴더로 들어간다(상태 주인은 그대로 luInFolder — 위치 줄·뒤로가기·주소 같은 길).
// 나무는 같은 묶기 계산(buildTree) 결과의 폴더만 그린다(거르기·순서·색 같음). 펼침: 들어간 폴더까지의 길 + 들어간 폴더 + 사람이 펼친 폴더(화면 메모리만).
// 줄 모양은 공용 폴더 줄(folder-tree-ui.mjs). 폰(600px 미만)은 지금처럼 목록 안 토글 나무 하나.
const LU_SPLIT=typeof matchMedia==='function'?matchMedia(SPLIT_QUERY):null;
// LIB-두칸보기(S55-11, 시안 library-two-pane.html): [▥ 두 칸] 켬(서버 view_prefs.library_two, 없으면 켬)이고 PC·펼친 폴드(600px~)·폴더 묶기면
// 왼쪽 나무 대신 두 칸(양쪽 다 폴더 줄 + 자료 줄, 칸마다 위치·정렬). 폰·다른 묶기는 지금 한 칸 목록. 두 칸 부품은 library-two-pane.js(틀은 [파일]과 같은 two-pane.js).
let luTwo=null;
const luTwoActive=()=>!!luTwo&&!!LU_SPLIT?.matches&&luGroupBy==='folder'&&luFoldersReady&&viewPrefs.getLibraryTwo?.()!==false;
function luMakeTwo(){
  if(luTwo||!document.querySelector('#libraryListCard'))return;
  luTwo=createLibraryTwo({on:luTwoActive,trashRow:()=>luTrashRowHtml(false),ready:()=>luFoldersReady,folders:()=>luFolders_,rightFolder:()=>luInFolder,enterRight:id=>luEnterFolder(id),render:()=>luRenderLibrary(),
    rowHtml:(d,node)=>luDragRowHtml(d,node),isPhoto:luIsPhotoRow,photoTail:(node,photos)=>luPhotoTail(node,photos),canDrag:()=>luCanDrag(),ui:()=>luFolders(),picked:()=>luPick.items?[...luPick.items].filter(id=>luDocuments.some(d=>d.id===id)):[],
    sortBtn:id=>luSortReady(id)?sortButtonHtml('lu-pane-sort-btn'):'',outIcon:()=>treeIconHtml('outside',{className:'ft-ico'}),busy:()=>luSelBusy||!!luFolderUi?.busy,say:text=>notify(text,{record:false}),esc:luEsc});
  luTwo.bind();
}
// 위쪽 줄 [▥ 두 칸] 켬/끔: 두 칸을 쓸 수 있는 폭·묶기에서만 단추가 있다(없는 곳에서는 지운다 — 숨김 아님).
function luRenderTwoToggle(){
  const host=document.querySelector('.lu-head-actions');if(!host)return;
  // S69-28 LIB-보기두칸(사용자 11/24): 누를 때마다 바뀌던 [▥ 두 칸] 하나 → 붙은 [한 칸 | 두 칸](공용 ⑤ 보기 바꾸기 ds-seg).
  // 지금 보기 쪽이 눌린 표시. 저장은 그대로 서버 view_prefs.library_two(viewPrefs.setLibraryTwo) 하나.
  let g=host.querySelector('#libraryViewSeg');
  if(!(LU_SPLIT?.matches&&luGroupBy==='folder'&&luFoldersReady)){g?.remove();return}
  if(!g){host.insertAdjacentHTML('afterbegin',`<span id="libraryViewSeg" class="ds-seg lu-view-seg" role="group" aria-label="업무 자료 보기"><button id="libraryOneBtn" class="ds-seg-btn" type="button" data-lu-two-set="0" aria-pressed="false" aria-controls="documentList">${LU_ONE_SVG}한 칸</button><button id="libraryTwoBtn" class="ds-seg-btn" type="button" data-lu-two-set="1" aria-pressed="false" aria-controls="documentList">${LU_TWO_SVG}두 칸</button></span>`);g=host.querySelector('#libraryViewSeg');
    g.addEventListener('click',e=>{const b=e.target.closest('[data-lu-two-set]');if(!b)return;const want=b.dataset.luTwoSet==='1';if((viewPrefs.getLibraryTwo?.()!==false)===want)return;viewPrefs.setLibraryTwo?.(want);luRenderLibrary();document.querySelector(want?'#libraryTwoBtn':'#libraryOneBtn')?.focus({preventScroll:true})})}
  const two=viewPrefs.getLibraryTwo?.()!==false;
  g.querySelector('#libraryOneBtn').setAttribute('aria-pressed',String(!two));g.querySelector('#libraryTwoBtn').setAttribute('aria-pressed',String(two));
}
// 보기 단추 아이콘(14px, 글자색): 한 칸 = 네모 하나, 두 칸 = 가운데 세로 선으로 나눈 네모([파일] 두 칸 그림과 같은 모양).
const LU_ONE_SVG='<svg class="lu-view-ic" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
const LU_TWO_SVG='<svg class="lu-view-ic" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 2v12" stroke="currentColor" stroke-width="1.4"/></svg>';
// S69-28 LIB-한칸탐색기(사용자 11/24):
// 폴더 묶기 한 칸(두 칸 아님)·거르기 없음이면 목록(#documentList)은 탐색기 오른쪽 칸 — 지금 자리(luInFolder·폴더 밖·맨 위) 바로 안의 하위 폴더 줄(누르면 들어감)
// 다음에 그 자리 자료 줄. 폴더 나무를 목록에 다시 그리지 않고, 지금 폴더 줄(위치 줄과 겹치는 제목)도 없다. 넓은 화면(600px~)은 늘 왼쪽 나무 | 오른쪽 이 칸,
// 폰은 맨 위 = 지금 나무(폴더 이름·그림 누르기 = 그 자리 펼치기·접기, UI-폴더이름펼치기 11/24 — 들어가기는 ⋯), 폴더 안 = 이 칸(뒤로가기 = 한 단계 위·나무).
// 상태 주인은 그대로 luInFolder·luOutOnly 하나(왼쪽 나무·위치 줄·[‹]·뒤로가기·주소가 같은 값을 본다). 검색·분류 거르기 중에는 예전 나무 목록(찾은 것을 펼쳐 보임).
let luExplorerNow=false;
function luExplorerOn(filtering,inKey){return luGroupBy==='folder'&&luFoldersReady&&!luTwoActive()&&!filtering&&(!!LU_SPLIT?.matches||!!inKey)}
function luExplorerHtml(tree,shown,opts){
  const here=luInFolder||luOutOnly?shown[0]||null:null;
  const folders=(luInFolder?here?.children||[]:luOutOnly?[]:tree).filter(n=>n.kind==='folder');
  const node=luInFolder||luOutOnly?here:tree.find(n=>n.key===OUT_KEY)||null;
  const html=treeHtml(folders,{...opts,flat:{node}});
  return html||(globalThis.KPTUWait?.emptyHtml?.(FOLDER_EMPTY_TEXT)||'');
}
// 탐색기 칸 지금 자리의 자료 id(하위 폴더 안 자료는 빼고 — 화면에 보이는 줄만). 맨 위·폴더 밖 = 폴더 밖 자료.
function luExplorerFileIds(){const here=luInFolder?(luLastTree||[]).find(n=>n.key==='f:'+luInFolder):(luLastTree||[]).find(n=>n.key===OUT_KEY);return (here?.files||[]).filter(d=>!d.note).map(d=>d.id)}
const luNavOpen=new Set(),luNavShut=new Set(); // S51-25: 아이콘으로 접은 폴더(들어간 폴더의 길이어도 접힌 채)
function luNavPath(){const out=new Set();let f=luFolders_.find(x=>x.id===luInFolder),n=0;while(f&&n<120){out.add(f.id);f=f.parent_id?luFolders_.find(x=>x.id===f.parent_id):null;n++}return out}
// TREE-펼치기먼저 ④(S70-81): 끄는 중 왼쪽 나무 폴더에 머무르면 펼침 — 나무 칸만 마지막 나무로 다시 그린다(오른쪽 목록·끌던 줄은 그대로).
let luNavTreeLast=null;
function luNavHoverOpen(id){if(!id||luNavOpen.has(id)&&!luNavShut.has(id))return;luNavShut.delete(id);luNavOpen.add(id);const card=document.querySelector('#libraryListCard');if(card&&luNavTreeLast)ftKeepPlace(card,()=>luRenderFolderNav(luNavTreeLast))}
function luRenderFolderNav(tree){
  luNavTreeLast=tree;
  const card=document.querySelector('#libraryListCard');if(!card)return;
  const on=!!LU_SPLIT?.matches&&luGroupBy==='folder'&&luFoldersReady&&!luTwoActive(); // LIB-두칸보기: 두 칸이면 왼쪽 나무 자리에 왼쪽 칸
  let nav=card.querySelector(':scope > #libraryFolderNav');
  const size=()=>mountLibraryCardSize(card,{split:()=>!!LU_SPLIT?.matches&&luGroupBy==='folder'&&luFoldersReady&&!luTwoActive()});
  if(!on){if(nav)nav.remove();delete card.dataset.luSplit;size();return}
  if(!nav){nav=document.createElement('nav');nav.id='libraryFolderNav';nav.className='lu-fnav';nav.setAttribute('aria-label','업무 자료 폴더');card.prepend(nav)}
  card.dataset.luSplit='1';
  const path=luNavPath(),rows=[];
  const walk=(list,depth)=>{for(const n of list||[]){if(n.kind!=='folder')continue;const kids=(n.children||[]).filter(c=>c.kind==='folder'),open=kids.length>0&&!luNavShut.has(n.id)&&(path.has(n.id)||luNavOpen.has(n.id));
    const cnt=folderCountOf(n);rows.push(ftFolderRowHtml({name:n.label,count:cnt.text,countLabel:cnt.label,depth,open,hasContent:kids.length>0,color:n.fc,current:n.id===luInFolder,tree:true,tag:n.rc?RECEIVE_MARK:'',mainAttrs:luCanDrag()?{'data-lu-nav':n.id,draggable:'true'}:{'data-lu-nav':n.id},toggle:{attrs:{'data-lu-nav-tog':n.id},label:`${n.label} ${open?'접기':'펼치기'}`},...(luWrite()?{more:{rightClick:true,touchPath:true,attrs:{'data-lu-nav-more':n.id},label:`${n.label} 폴더 메뉴`}}:{})}));
    if(open)walk(kids,depth+1)}};
  walk(tree,0);
  const all=!luInFolder&&!luOutOnly;
  const top=`<div class="ft-row ft-folder ft-top lu-fnav-root${all?' ft-current':''}" role="treeitem"><button type="button" class="ft-btn ft-main" data-lu-nav=""${all?' aria-current="true"':''}><span class="ft-name">업무 자료 전체</span></button></div>`;
  // S55-08 LIB-나무폴더밖: '자료실 전체' 바로 아래(폴더들 위) '폴더 밖 n' — 오른쪽 목록의 '폴더 밖' 묶음과 같은 그림·같은 개수·같은 규칙(비면 줄 없음, LIB-정리보충).
  const outNode=(tree||[]).find(n=>n.key===OUT_KEY);
  const out=outNode?ftFolderRowHtml({name:outNode.label,count:outNode.part?'':outNode.count,countLabel:outNode.part?'':`${outNode.count}건`,depth:0,hasContent:false,current:luOutOnly,tree:true,className:'lu-fnav-out',icon:treeIconHtml('outside',{className:'ft-ico'}),mainAttrs:{'data-lu-nav':OUT_KEY}}):'';
  // UI-폴더펼치면위로(S61-7): 스크롤 상자(.lu-fnav-in)는 그대로 두고 안쪽 줄만 바꾼다 — 통째로 바꾸면 새 상자가 맨 위부터 보였다.
  let inner=nav.querySelector(':scope > .lu-fnav-in');
  if(!inner){nav.innerHTML='<div class="lu-fnav-in" role="tree" aria-label="업무 자료 폴더 나무"></div>';inner=nav.firstElementChild}
  // FILES-기억목록(요청 4266): 같은 줄은 같은 노드로 두고 바뀐 줄만 고친다(공용 dom-patch.mjs) — 다시 그려도 누르던 줄·펼침·초점이 튀지 않게.
  patchHtml(inner,`${top}${out}${rows.join('')}${luTrashRowHtml(true)}`); // 맨 아래 '휴지통 N'(trash-standard 3-1 — 나무가 있는 화면은 나무 맨 아래)
  size();
}
// S51-25 FOLDER-PC나무 → UI-폴더누르기한규칙(S57-5): 줄(이름·아이콘) 누르기 = 오른쪽은 그대로 두고 그 자리에서 펼치기·접기만(세모 없음). 들어가기 = 우클릭 [이 폴더로 들어가기].
document.addEventListener('click',e=>{
  const t=e.target.closest?.('#libraryFolderNav [data-lu-nav-tog]');
  if(t){e.preventDefault();const id=t.dataset.luNavTog;if(t.getAttribute('aria-expanded')==='true'){luNavShut.add(id);luNavOpen.delete(id)}else{luNavShut.delete(id);luNavOpen.add(id)}luRenderLibrary();document.querySelector(`#libraryFolderNav [data-lu-nav-tog="${CSS.escape(id)}"]`)?.focus({preventScroll:true});return}
  const b=e.target.closest?.('#libraryFolderNav [data-lu-nav]');if(!b)return;
  e.preventDefault();
  // S69-28 LIB-한칸탐색기(사용자 11/24): 폴더 줄 이름 누르기 = 그 폴더를 오른쪽에 연다(그 폴더까지 펼침·강조).
  // 펼치기·접기는 줄 앞 폴더 그림(data-lu-nav-tog). 예전 규칙(UI-폴더누르기한규칙: 이름 누르기 = 펼치기만)은 이 나무에서 이 요청으로 바뀌었다.
const id=b.dataset.luNav||null;
  if(id===OUT_KEY){luTreeBack=null;luShowOut();document.querySelector(`#libraryFolderNav [data-lu-nav="${OUT_KEY}"]`)?.focus({preventScroll:true});return}
  // S69-38 UI-탐색기나무누르기: 공용 부품 ftExplorePress(오른쪽 = 그 폴더, 접혀 있으면 펼침) — [파일]·노트·사진 나무가 같은 부품.
  // TREE-펼치기먼저(S70-81): 폴더 줄은 처음 누르면 펼치기만, 다시 누르면 오른쪽 그 폴더(ftExplorePress). 맨 위 '자료실 전체' 줄은 폴더가 아니라 한 번에 연다.
  luTreeBack=null;if(!id){luEnterFolder(null);return}ftExplorePress(b,()=>luEnterFolder(id,{openSelf:false}));
});
ftBindTreeArrows();
LU_SPLIT?.addEventListener?.('change',()=>{if(document.querySelector('#libraryListCard'))luRenderLibrary()});
// ‹ › over an entered folder (wide screen) enters it again; a folder no longer there, or the "자료실" step, shows the top.
window.KPTURouter?.pick?.on?.('library',({folder=null}={})=>{
  if(luPhone()||!luFoldersReady||luGroupBy!=='folder')return true;
  const id=folder&&luFolders_.some(f=>f.id===folder)?folder:null;
  if(id!==luInFolder||luOutOnly){luTreeBack=null;luEnterFolder(id,{picked:false})}
  return true;
});
function luShowOut(){if(luGroupBy!=='folder')return;luInFolder=null;luOutOnly=true;luRenderLibrary();document.querySelector('#documentList')?.scrollIntoView?.({block:'nearest'})}
function luSyncOutLayer(){
  if(luOutOnly&&!luOutLayer&&window.KPTURouter?.current==='library')luOutLayer=window.KPTURouter?.layer?.open('library-out',{reopen:()=>luShowOut(),close:()=>{luOutLayer=null;if(!luOutOnly)return true;luOutOnly=false;luRenderLibrary();return true}})||null;
  else if(!luOutOnly&&luOutLayer){const l=luOutLayer;luOutLayer=null;l.close()}
}
// NAV-PC뒤로직전2(사용자 결정 11/11 '직전 화면'): 넓은 화면(폰 아님)에서 사람이 들어간 폴더 = 뒤로 한 칸(router pick, 한 주인).
// A폴더 → B폴더 → ‹ = A폴더 → ‹ = 자료실(맨 위) → ‹ = 앞 화면. › 도 같은 기록. picked:false = ‹ ›로 다시 보여 줄 때(기록 안 함).
// 폰은 지금처럼 겹 하나(luSyncFolderLayer, 뒤로 = 한 단계 위).
function luEnterFolder(id,{picked=true,openSelf=true}={}){
  if(luGroupBy!=='folder'||(id&&!luFolders_.some(f=>f.id===id)))return;
  const from=luInFolder;
  // FILES-폰폴더위로 ⑤: 지금 폴더의 하위 폴더로 들어가면 한 단계 내려옴(길에 더함), 위 단계면 길을 거기까지.
  luWalk=walkTo(luWalk,id||'',{down:!!luInFolder&&!!id&&luFolders_.find(f=>f.id===id)?.parent_id===luInFolder});
  // S69-28 LIB-한칸탐색기: 들어간 폴더의 위 폴더들은 왼쪽 나무에서 펼쳐 보이고, 나와도 펼친 채 남는다(탐색기처럼, 화면 메모리만).
  // TREE-탐색기꺾쇠(T10): 나무 이름 누르기(openSelf:false)로 들어간 폴더 자신은 펼치지 않는다(접힌 채 — 펼치기는 꺾쇠·두 번 누르기·→). 위 폴더들은 펼친다.
  luOutOnly=false;luInFolder=id||null;if(luInFolder){luOpened.add('f:'+luInFolder);for(const x of luNavPath()){if(x===luInFolder&&!openSelf){if(!luNavOpen.has(x))luNavShut.add(x);continue}luNavShut.delete(x);luNavOpen.add(x)}}luRenderLibrary();
  if(picked&&!luPhone()&&from!==luInFolder)window.KPTURouter?.pick?.record?.('library',luInFolder?{folder:luInFolder}:{},{fromNone:from===null});
  const list=document.querySelector('#documentList');list?.scrollIntoView?.({block:'nearest'});
  const head=luInFolder?[...document.querySelectorAll('#documentList summary.lu-node-head')].find(h=>h.parentElement?.dataset.luNode==='f:'+luInFolder):null;
  (head||document.querySelector('#libraryPath [data-lu-path]'))?.focus?.({preventScroll:true});
}
// S69-19(사용자 11/24): 폴더 안에서 Backspace = 한 단계 위 폴더(두 칸이면 지금 칸). 글 쓰는 칸·창·메뉴가 열려 있을 때는 그대로 둔다.
// Alt+←·폰 뒤로 키는 이미 있는 뒤로 규칙(넓은 화면 = 직전 폴더, 폰 = 한 단계 위)이 맡는다.
document.addEventListener('keydown',e=>{
  if(e.key!=='Backspace'||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
  if(window.KPTURouter?.current!=='library'||luGroupBy!=='folder')return;
  const t=e.target;if(t instanceof Element&&t.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),dialog,.modal:not(.hidden),[role="dialog"],[popover]'))return;
  if([...document.querySelectorAll('.modal:not(.hidden),[role="dialog"],dialog[open]')].some(el=>el.checkVisibility?.()??el.getClientRects().length>0))return;
  if(luTwoActive()){const i=luTwo.cur,here=i===1?luInFolder:luTwo.left;if(!here)return;e.preventDefault();luTwo.up(document.querySelector(`#documentList [data-lu-pane-i="${i}"]`));return}
  if(!luInFolder)return;e.preventDefault();
  if(luPhone()){luFocusUp();return}
  const up=luFolders_.find(f=>f.id===luInFolder)?.parent_id||null;
  if(!up&&luTreeBack)luLeaveFocus();else luEnterFolder(up);
});
document.addEventListener('click',e=>{const b=e.target.closest?.('#libraryPath [data-lu-path]');if(!b)return;e.preventDefault();if(!b.dataset.luPath&&luTreeBack)luLeaveFocus();else luEnterFolder(b.dataset.luPath||null)});
// S69-76 UI-두번누르기없앰(사용자 11/24 21:30):
// 폴더 줄 두 번 누르기(PC 더블클릭·폰 두 번 탭)로 들어가던 처리를 지웠다 — 두 번 누르면 한 번 누르기 두 번(펼치기·접기)과 같다.
// 들어가기는 ⋯ 첫 줄 [이 폴더로 들어가기](PC 우클릭 같은 메뉴)만. 자료 줄 누르기·두 번 누르기는 그대로.
// UI-폴더펼치면위로(S61-7): 다시 그리는 앞뒤를 공용 부품(ftKeepPlace)으로 감싼다 — 왼쪽 나무·두 칸 칸 안을 내려 둔 자리가 그대로 남는다.
// STAB110a(이슈 4292·4297): 자료실은 처음 열 때 필요한 자료(자료·폴더·분류 목록·화면 기억·받는 폴더)를 다 받은 뒤 한 번에 그린다(luInit).
// 전에는 그 사이 먼저 끝난 읽기(화면 기억·받는 폴더)가 목록·[분류 ▾] 단추를 미리 그려, 단추 글자는 보이는데 누르기는 아직 붙지 않은
// 순간이 있었다(그때 누르면 창이 안 열림). 다 받기 전에 온 그리기 부탁은 버리고, luInit 끝의 그리기 한 번이 최종 모양을 그린다.
// 이름 칸(자료·노트·폴더)을 쓰는 동안 뒤에서 온 다시 그리기는 그 칸이 닫힐 때까지 미룬다 — 목록을 새로 쓰면 쓰던 이름이 말없이 사라졌다. 이 칸들은 바깥을 누르면 닫히므로 사람이 하는 일은 막지 않는다.
let luHeldRender=false;
const luNaming=card=>!!card?.querySelector('.lu-rename-input,.lu-folder-rename');
window.addEventListener('kptu:library-name-closed',()=>{if(!luHeldRender)return;luHeldRender=false;queueMicrotask(luRenderLibrary)}); // 이름 칸 셋(자료·노트·폴더)의 finish가 알린다
function luRenderLibrary(){if(!luBooted)return;const card=document.querySelector('#libraryListCard');if(luNaming(card)){luHeldRender=true;return}return card?ftKeepPlace(card,luRenderLibraryNow):luRenderLibraryNow()}
// 요청 5422: luPart = 첫 화면에 보이는 몫만 먼저 받은 동안의 자료(library-first.mjs) — {loose, recent, items, failed}. 다 오면 null. 그리기는 여기 하나 그대로이고, 이 값이 있으면 개수를 비우고
// 펼친 폴더 안은 기다림 줄로 둔다. 찾기·거르기·들어가기처럼 전부가 있어야 맞는 모양은 다 올 때까지 기다림이다(덜 온 목록을 전부로 보이지 않게).
let luPart=null,luWhole=Promise.resolve();
function luRenderLibraryNow(){const box=document.querySelector('#documentList');if(!box)return;luRenderTwoToggle();const focusId=box.contains(document.activeElement)&&document.activeElement.matches('[data-lu-document],[data-lu-note]')?document.activeElement.dataset.luDocument||document.activeElement.dataset.luNote:'';const menuSpots=[luMenuSpot(luActiveMenu?.trigger),luMenuSpot(luFolderUi?.menuTrigger)];luApplyPlaceFolder();luRenderGroupBy();luRenderProjectFilter();luRenderOrganizationFilter();const q=luQuery.trim().toLowerCase(),luFind=findFor('library',luQuery),pid=document.querySelector('#documentProject')?.value||'all',scope=luProjectScope(pid);const luItems=luPart?luPart.items:luFolderItems,inTrash=documentsInTrashedFolders(luFolders_,luItems,luFoldersReady);const fits=d=>!inTrash.has(d.id)&&(!scope||scope.has(d.project_id))&&(!luOrganization||d.organization_id===luOrganization.id)&&(!q||!!luFind.hitAt(String(d.document_date||d.created_at||'').slice(0,10),d.title,d.file_name,d.source,d.category,categoryOf(d.category),(d.tags||[]).join(' ')));const found=(luPart?luFoldPart(luPart.loose):luListDocs()).filter(fits);luRenderCategoryFilter(luPart?null:categoryCounts(topDocumentCategories(),found));const hiddenNow=luHiddenCategories(),shownKind=d=>luCategoryShown(categoryOf(d.category),hiddenNow),matches=found.filter(shownKind);// UI-바구니거르기: the [일반 자료|회의자료만] row is gone; meeting documents show with the rest; the [회의] chip turns them on/off (UI-PC자료실 C: off by default).
luSyncSearchPickAll(q,matches);
const filtering=luFiltering(q,pid),signature=filtering?JSON.stringify([q,[...luCategoryOff].sort(),luCategorySub,luOrganization?.id||'',pid,luGroupBy]):'-';if(signature!==luFilterSignature){luFilterOpen.clear();luFilterSignature=signature}
if(luGroupBy==='organization'&&!luOrganizations)luLoadOrganizations();
const nr=luGroupBy==='folder'&&luFoldersReady&&!scope&&!luOrganization?luNotes().rows(luFolders_,n=>!q||!!luFind.hitAt(n.title,n.tags.join(' '))):null;if(luPart&&nr)nr.docs=nr.docs.filter(d=>!d.libFolderId); // WORKNOTE PR-3: 업무 메모 노트는 그 업무 자료 폴더 자리에 파일과 섞어(같은 정렬)
const tree=buildTree({groupBy:luGroupBy,docs:nr?.docs.length?[...matches,...nr.docs]:matches,filtering,receiveId:luPart?'':luReceiveFolder()?.id||'',tree:luCatalog()?.tree||[],folders:luFolders_,items:nr?.items.length?[...luItems,...nr.items]:luItems,organizations:luOrganizations||[],categories:orderedDocumentCategories(),categoryOf,categoryLabel,projectName:luProjectName,sortKey:luSortKey,orderOf:luOrderOf(new Map(luFolderItems.map(x=>[x.document_id,x.sort_order==null?null:Number(x.sort_order)]))),monthLabel:luMonthLabel});
if(luPart)markPart(tree);
if(luTwoActive())luOutOnly=false;const shown=luFolderScope(tree),inKey=luInFolder?'f:'+luInFolder:luOutOnly?OUT_KEY:'';
luLastTree=shown;const matched=filtering?matchedKeys(luTwoActive()?tree:shown):new Set();luTwins=twinPlan(luTwoActive()?luTwo.shownNodes(tree,k=>filtering&&luIsOpen(k,filtering,matched)):shown);
// LIB-정리보충 ③: 폴더 묶기의 '폴더 밖' 자료마다 작게 '📁 ○○?' 추천(AI 없음, 고르는 중에는 숨김). 누르면 그 폴더로 옮기고 '옮겼어요 · 되돌리기'.
luSuggest=!luPart&&luGroupBy==='folder'&&!luPick.items?folderSuggestions((tree.find(n=>n.key==='x:out')?.files||[]).filter(d=>!d.note),{docs:luDocuments,items:luFolderItems,folders:luFolders_,categoryOf}):new Map();
luExplorerNow=luExplorerOn(filtering,inKey);const luLazy=!!luPart||luVisibleIds().length>LU_LAZY;const treeOpts={isOpen:k=>k===inKey||luIsOpen(k,filtering,matched),showAll:k=>luShowAll.has(k),fileHtml:luDragRowHtml,esc:luEsc,menu:luNodeMenuLabel,canDrag:n=>luCanDrag()&&n.kind==='folder',pick:luNodePick,emoji:luGroupBy==='folder',isPhoto:luIsPhotoRow,photoTail:luPhotoTail};
const html=luPart&&(luPart.failed||filtering||inKey||luGroupBy!=='folder')?luPart.failed?failHtml({retry:'data-lu-first-retry',text:'업무 자료를 불러오지 못했어요'}):waitHtml({rows:6}):luTwoActive()?luTwo.html(tree):luExplorerNow?luExplorerHtml(tree,shown,{...treeOpts,isOpen:k=>luXOpen.has(k)}):((inKey?shown.length>0:(matches.length||tree.some(n=>n.children.length)||(luGroupBy==='folder'&&!filtering)))?treeHtml(shown,{...treeOpts,lazy:luLazy}):'');luFillFrom=!luLazy||luTwoActive()||luExplorerNow?null:{list:shown,opts:{...treeOpts,lazy:true}};
luRenderPath(box);luRenderFolderNav(tree);box.innerHTML=(html||(globalThis.KPTUWait?.emptyHtml?.(!inKey&&topDocumentCategories().every(n=>luCategoryOff.has(n))?'선택한 분류 없음':'없음',/* 요청 4513번: 거르지 않은 맨 위가 비었으면 다음 할 일 한 줄 */!inKey&&!filtering&&!luDocuments.length?{hint:globalThis.matchMedia?.('(max-width:760px)').matches===false?'[+ 자료 등록]으로 자료를 올려요':'[+]로 자료를 올려요'}:{})||''))+(q?luOffHint(found.filter(d=>!luCategoryShown(categoryOf(d.category),hiddenNow))):'')+(!inKey&&!filtering&&!luTwoActive()&&!document.querySelector('#libraryFolderNav')?luTrashRowHtml(false):'');/* TRASH-자료실자료 ③: 왼쪽 나무가 없는 모양(폰·다른 묶기)은 맨 위 목록 맨 아래에 '휴지통 N'(두 칸은 칸마다 — library-two-pane.js) */// 다시 그려도 초점이 있던 자료 줄에 초점을 돌려준다(다른 화면이 짚어 연 줄이 늦게 끝난 읽기의 다시 그리기로 초점을 잃지 않게).
{const reading=luNotes().placeRead(box,{two:luTwoActive(),folder:luInFolder||null,loose:!luTwoActive()&&!luInFolder&&!(luExplorerNow&&LU_SPLIT?.matches)});document.querySelector('#libraryPath')?.toggleAttribute('hidden',!!reading)} // 요청 4420 LIBNOTE: 읽는 노트가 있으면 내용 칸(두 칸이면 그 폴더 칸)을 그 노트 읽기로 바꾼다(그리기 끝 한 곳). 읽는 동안 칸 맨 위 폴더 길 줄은 읽기 머리의 길 한 줄로 합쳐 숨긴다(FIX111: 두 겹 없음)
if(focusId)box.querySelector(`[data-lu-document="${CSS.escape(focusId)}"],[data-lu-note="${CSS.escape(focusId)}"]`)?.focus({preventScroll:true});luRenderExpandAll(filtering,matched);luMarkLongNames(box);if(luTwoActive())luTwo.after(SPLIT_QUERY);hydrateLibraryThumbs(box);mountReportPhotos(box,{isCurrent:()=>box.isConnected});luRenderRecent(luPart?luFoldPart(luPart.recent).filter(d=>!isPhotoSet(d)&&fits(d)&&shownKind(d)):matches);luFollowMenus(...menuSpots);luAfterRender()}
// LIB-최근올린파일 (2026-10-27 17:01 요청): 묶기 칩 바로 아래 작은 칸. 서버에 있는 올린 시각(created_at) 기준 최근 5개(더보기 15개)를 줄마다
// 종류·제목·들어간 묶음·올린 시각으로 보이고, 줄을 누르면 아래 목록에서 그 파일이 든 묶음을 펴고 그 줄로 가서 잠깐 강조한다.
// 지금 목록에 보이는 자료(검색·종류 칩·담당조직·프로젝트 거르기 적용)만 대상이라 눌렀을 때 줄이 반드시 있다. 펼침 상태는 화면 메모리만(저장 안 함).
let luRecentMore=false,luRecentPhotos=false,luFlashTimer=0;
function luRenderRecent(rows){
  const box=document.querySelector('#libraryRecent');if(!box)return;
  const where=d=>{if(luPart){const id=luPart.items.find(x=>x.document_id===d.id)?.folder_id;return id?String(luFolders_.find(f=>f.id===id)?.name||'이름 없는 폴더'):'폴더 밖'}const key=pathTo(luLastTree,d.id).at(-1);return key?luTreeNode(key)?.label||'':''};
  const html=recentHtml(rows,{esc:luEsc,where,nameOf:d=>luPhone()?luDisplayName(d).name:(d.title||d.file_name||'파일'),kindOf:d=>{const kind=luFileKind(d.file_name,d.mime_type);return {kind,key:luKindKey(kind)}},more:luRecentMore,photosOpen:luRecentPhotos,shut:recentFolded('library')});
  box.hidden=!html;box.innerHTML=html;
  if(luRecentPhotos)hydrateLibraryThumbs(box);
}
// 최근 칸의 줄: 그 파일이 든 묶음을 위 단까지 펴고 그 줄로 가서 잠깐 강조한다(눈에 띄는 움직임은 prefers-reduced-motion이면 색만 잠깐).
function luGoToRecent(id){
  // S69-28 LIB-한칸탐색기: 탐색기 칸은 폴더를 펼치지 않으므로 그 자료가 든 폴더(폴더 밖이면 '폴더 밖')로 들어가 그 줄을 강조한다([폴더로 가기]와 같은 길).
  if(luExplorerNow&&LU_SPLIT?.matches){luGoFolder(id);return}
  luRevealInTree(id);
  const row=[...document.querySelectorAll('#documentList [data-lu-document]')].find(x=>x.dataset.luDocument===id);if(!row)return;
  row.scrollIntoView({block:'center'});row.focus({preventScroll:true});
  document.querySelectorAll('#documentList .lu-flash').forEach(x=>x.classList.remove('lu-flash'));void row.offsetWidth;row.classList.add('lu-flash');
  clearTimeout(luFlashTimer);luFlashTimer=setTimeout(()=>row.classList.remove('lu-flash'),1900);
}
// LIB-최근폴더로가기(S61-12, 요청함 V28 11/13 04:40 사용자 ㅇ + 요청함 방 추천): 자료 메뉴 맨 위 [폴더로 가기] = 그 자료가 든 폴더로 들어가(그 폴더만 보이는 화면)
// 그 줄을 잠깐 강조. 폴더 밖 자료면 '폴더 밖'으로. 최근 올린 파일 줄·검색 결과(어느 묶기든)·폴더 묶기 '자료실 전체' 자료 줄 메뉴에 보이고, 이미 그 폴더 안에서 연 메뉴에는 없다.
// 폴더 묶기가 아니면 이번 방문 동안 폴더 묶기로 바꾼다(주소의 폴더로 들어올 때와 같음, 서버에 새로 저장하지 않음).
// 뒤로: 폰 = 들어오기 전 자리(두 손가락 '그 폴더만'과 같은 돌아올 자리 luTreeBack), PC = 폴더마다 라우터 한 칸(luEnterFolder). 줄 그냥 누르기는 그대로(luGoToRecent).
function luDocFolder(id){const fid=(luNotes().has(id)?luNotes().libFolderOf(id):luFolderItems.find(x=>x.document_id===id)?.folder_id)||null;return fid&&luFolders_.some(f=>f.id===fid)?fid:null}
function luCanGoFolder(trigger,doc){
  if(!luFoldersReady||!doc||luPick.items||!trigger)return false;
  if(trigger.closest?.('#libraryRecent'))return true;
  // 다른 묶기(프로젝트·분류 …)는 검색 결과 줄만(폴더 보기의 '자료실 전체'는 아래).
  if(luGroupBy!=='folder')return !!luQuery.trim();
  const fid=luDocFolder(doc.id);
  if(luTwoActive())return (luTwo.folderAt(trigger)||null)!==fid;
  if(luOutOnly)return !!fid;
  return luInFolder?luInFolder!==fid:true;
}
function luGoFolder(id){
  if(!luFoldersReady||!(luDocuments.some(d=>d.id===id)||luNotes().has(id)))return;
  const fid=luDocFolder(id);
  if(luGroupBy!=='folder'){luGroupBy='folder';luSessionFolder=true;luInFolder=null;luOutOnly=false;luOpened.clear();luFilterOpen.clear();luShowAll.clear()}
  const top=!luInFolder&&!luOutOnly;
  if(luTwoActive())luEnterFolder(fid);
  else if(fid){if(top)luTreeBack={y:window.scrollY,id:fid};else luTreeBack=null;luOpened.add('f:'+fid);luEnterFolder(fid)}
  else{luTreeBack=null;luShowOut()}
  luFlashDoc(id);
}
// 들어간 자리에서 그 자료를 보이게(묶음 펴기·'더 보기'·사진이면 [사진 n] 펼치기) 하고 잠깐 강조.
function luFlashDoc(id){
  const path=pathTo(luLastTree,id),doc=luDocuments.find(d=>d.id===id);
  // S69-68 UI-두칸따로: 두 칸이면 그 자료가 보일 오른쪽 칸(luInFolder 칸)만 펼친다.
  if(luTwoActive())luTwo.openIn(1,path);else for(const k of path){if(luFilterSignature!=='-')luFilterOpen.set(k,true);else luOpened.add(k)}
  if(path.length)luShowAll.add(path.at(-1));
  if(doc&&isPictureDoc(doc))luPhotoOpen.add(path.at(-1)||'top');
  luRenderLibrary();
  const scope=(luTwoActive()&&document.querySelector('#documentList [data-lu-pane-i="1"]'))||document.querySelector('#documentList');if(!scope)return;
  const esc=CSS.escape(id),el=scope.querySelector(`[data-photo-tile="${esc}"]`)||scope.querySelector(`.lu-row[data-lu-document="${esc}"],.lu-row[data-lu-note="${esc}"]`);
  document.querySelectorAll('#documentList .lu-flash').forEach(x=>x.classList.remove('lu-flash'));
  flashRow(el,{cls:'lu-flash'});
}
function luBindRecent(){
  const box=document.querySelector('#libraryRecent');if(!box||box.dataset.luBound)return;box.dataset.luBound='1';
  bindPhotoTileMenus(box); // LIB-사진숨김나머지: 폰 꾹 누르기로 최근 사진 작은 그림 칸의 ⋯
  // LIB-후속1 ②: 최근 올린 파일 줄도 우클릭(폰은 꾹 누르기 = 브라우저 contextmenu)하면 자료 줄과 같은 메뉴를 누른 자리에 연다.
  box.addEventListener('contextmenu',e=>{
    const row=e.target.closest?.('[data-lu-recent]');if(!row||e.shiftKey)return;
    e.preventDefault();e.stopPropagation();
    // 메뉴는 그 줄을 누른 자리(⋯ 대신 줄 자체)에 붙인다. 줄 표시(data-lu-menu)는 이 메뉴를 여는 동안만 단다(목록 다시 그리면 사라짐).
    row.dataset.luMenu=row.dataset.luRecent;row.setAttribute('aria-controls','luMorePanel');
    window.KPTUContextMenu?.pinAt?.(row,e.clientX,e.clientY);luOpenMenu(row);
  });
  box.addEventListener('click',e=>{
    if(e.target.closest('[data-lu-recent-fold]')){toggleRecentFolded('library');luRenderLibrary();document.querySelector('#libraryRecent [data-lu-recent-fold]')?.focus({preventScroll:true});return}
    if(e.target.closest('[data-lu-recent-more]')){luRecentMore=!luRecentMore;luRenderLibrary();document.querySelector('#libraryRecent [data-lu-recent-more]')?.focus({preventScroll:true});return}
    // LIB-사진숨김나머지: [사진 n] = 최근 사진 펼치기·접기, 작은 그림 = 크게 보기(자료 열기와 같은 길), ⋯ = 자료 줄과 같은 메뉴.
    if(e.target.closest('[data-lu-recent-photos]')){luRecentPhotos=!luRecentPhotos;luRenderLibrary();document.querySelector('#libraryRecent [data-lu-recent-photos]')?.focus({preventScroll:true});return}
    const menu=e.target.closest('#libraryRecent [data-lu-menu]');if(menu){e.stopPropagation();luOpenMenu(menu);return}
    const pic=e.target.closest('[data-lu-recent-open]');if(pic){void luOpenDocument(pic.dataset.luRecentOpen);return}
    const row=e.target.closest('[data-lu-recent]');if(row)luGoToRecent(row.dataset.luRecent);
  });
  box.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches?.('[data-lu-recent]')){e.preventDefault();luGoToRecent(e.target.dataset.luRecent)}});
}
// LIB-폴더로옮기기: 자료 ⋯·우클릭 메뉴의 [폴더로 옮기기 ›]. 선택 모드에서 이 줄이 고른 자료 가운데 하나면 고른 자료 모두, 아니면 이 줄만 옮긴다.
function luMoveDocs(id){const set=luPhotoSetKey(id);if(set!==null)return luPhotoSetMembers(set);const d=luDocuments.find(x=>x.id===id);if(!d)return [];return luPick.items&&luPick.items.size>1&&luPick.items.has(id)?luSelectedDocs():(luTwinDocs(id)||[d])}
function luToggleMove(button,forceOpen=false){
  if(luSumPicker?.isOpen)void luSumPicker.close();
  const ui=luFolders(),same=ui.moveOpen&&button.getAttribute('aria-expanded')==='true';
  if(ui.moveOpen){void ui.closeMove();button.setAttribute('aria-expanded','false');if(same&&!forceOpen)return}
  // S69-69: 고른 것 가운데 이 줄이 있으면 폴더째 고른 폴더도 함께 옮긴다(위 막대 [폴더로 옮기기]와 같다).
  const id=button.dataset.luMoveOpen,withPick=!!luPick.items?.has(id)&&luPick.items.size>1,fids=withPick?luPickedFolderIds():[];
  const opened=ui.openMove(luMoveDocs(id),button,{place:'side',closeOuter:()=>new Promise(resolve=>luCloseMenu(resolve)),trigger:luActiveMenu?.trigger||button,all:luPhotoSetKey(id)!==null,onClosed:()=>button.setAttribute('aria-expanded','false'),folders:fids,done:ok=>{if(ok&&luPick.items&&!luSelBusy){luPick.items=null;luRenderLibrary()}}});
  if(opened)button.setAttribute('aria-expanded','true');
}
// 사용자가 토글을 여닫으면 그 상태만 기억한다(다시 그려도 유지). 그리기 중 생기는 toggle 이벤트도 같은 값이라 무해하다.
// 앱 점검 07(이슈 4488): 그 자리 펼치는 나무는 접힌 묶음의 속을 만들어 두지 않는다(library-tree.js lazy). 펼치기 직전에 그 묶음 속만 채운다 —
// 머리 누르기(luOnHeadClick, 기본 동작으로 펼쳐지기 전 같은 일 안)·⋯ [펼치기](luToggleNode)가 부르고, 다른 길로 열린 것은 toggle 알림(luOnToggle)이 받는다.
// 속은 마지막 그리기와 같은 나무·같은 옵션으로 만든다(줄 모양·[더 보기]·[사진 n]이 통째 그리기와 같다). 채운 뒤 일은 통째 그리기의 줄 뒤처리와 같다.
// 켜는 때: 지금 나무의 자료가 LU_LAZY건을 넘을 때만(아주 많은 줄 기준 LU_MANY와 같은 300). 그보다 적으면 전처럼 접힌 속도 만들어 둔다 —
// 요소가 적어 얻을 것이 없고, 브라우저 찾기(Ctrl+F)가 접힌 묶음 속 이름을 찾아 펼쳐 주는 동작이 그대로 남는다.
const LU_LAZY=300;
let luFillFrom=null;
function luFillNode(d){const body=d?.querySelector(':scope > .lu-node-body[data-lu-unfilled]');if(!body||!luFillFrom)return false;body.removeAttribute('data-lu-unfilled');body.innerHTML=treeHtml(luFillFrom.list,{...luFillFrom.opts,only:d.dataset.luNode});hydrateLibraryThumbs(body);mountReportPhotos(body,{isCurrent:()=>body.isConnected});luSyncPicks();return true}
function luOnToggle(e){const d=e.target;if(!(d instanceof HTMLDetailsElement)||!d.dataset.luNode)return;if(d.open){luFillNode(d);luMarkRows(luShownRows(d))}const key=d.dataset.luNode;if(luFilterSignature!=='-')luFilterOpen.set(key,d.open);else if(d.open)luOpened.add(key);else luOpened.delete(key);const all=luTreeKeys(luLastTree);if(all.length)luExpandNow={count:all.length,open:[...document.querySelectorAll('#documentList details[data-lu-node]')].every(x=>x.open)}}
// LIB-토글트리 ③: 폴더 편집은 프로젝트 묶기에서만, 폴더 표를 읽었을 때만(표가 없으면 편집 없음). 활성 프로젝트(1~3단 모두)·'프로젝트 없음'·폴더 머리에 ⋯.
// 보관·옛 공간·확인 불가 연결 토글에는 두지 않는다(그 프로젝트는 프로젝트 화면에서 정리). 프로젝트 자체의 추가·이름·순서는 자료실에서 못 바꾼다(요구 ②).
let luFoldersReady=false,luFolderUi=null;
function luNodeMenuLabel(n){if(!luWrite()||(luGroupBy!=='project'&&luGroupBy!=='folder')||!luFoldersReady)return null;if(n.kind==='folder')return '폴더 관리: '+n.label;if(luGroupBy==='folder')return n.key==='x:out'?'폴더 만들기: 폴더 밖':null;if(n.kind==='group'&&!n.stale&&(n.projectId===null||luCatalog()?.tree?.some(x=>x.project.id===n.projectId)))return '폴더 만들기: '+n.label;return null}
// ④ PC 끌어 놓기: 마우스가 있는 넓은 화면(761px 이상)·폴더 표를 읽었을 때만. 폰·터치는 ⋯ 메뉴로 같은 일을 한다.
const LU_FINE=typeof matchMedia==='function'?matchMedia('(hover:hover) and (pointer:fine) and (min-width:761px)'):null;
const luFolderViews=()=>(luGroupBy==='project'||luGroupBy==='folder')&&luFoldersReady;
// LIB-폴더로옮기기 ③: 끌기는 어느 묶기에서나(종류·담당조직·월별은 왼쪽에 뜨는 놓을 곳 목록으로). 폰 길게 누르기는 폴더 토글이 보이는 묶기에서만(luFolderViews).
const luCanDrag=()=>!luPart&&luWrite()&&!!LU_FINE?.matches&&luFoldersReady;
// 파일 줄은 그 프로젝트 틀에 폴더가 있을 때만 끌 수 있다(놓을 곳이 없으면 끌지 않음). 줄 HTML은 luRowHtml 그대로에 draggable만 붙인다.
let luSuggest=new Map();
// LIB-정리보충 ③: '🗂 폴더 밖' ⋯(꾹 누르기·우클릭) [전체 고르기] → 선택 모드로 그 안의 자료 모두 골라짐(접힌 것 포함). 몇 개 풀고 한꺼번에 [폴더로 옮기기].
// 반환: 고를 자료 수(0이면 메뉴에 항목을 내지 않음). go=true면 실제로 고른다.
function luSelectNode(key,go=false){const ids=nodeDocumentIds(luTreeNode(key));if(!go||!ids.length||luSelBusy)return ids.length;luPick.stop();luPick.start(ids);luRenderLibrary();return ids.length}
function luSuggestHtml(d,node){const fid=node?.key==='x:out'?luSuggest.get(d.id):null,f=fid&&luFolders_.find(x=>x.id===fid);if(!f||!luWrite())return '';return `<button type="button" class="lu-suggest" data-lu-suggest="${luEsc(d.id)}" data-lu-suggest-folder="${luEsc(f.id)}" aria-label="${luEsc(f.name)} 폴더로 옮기기">${iconHtml('folder')} ${luEsc(f.name)}?</button>`}
document.addEventListener('click',e=>{const b=e.target.closest?.('#documentList [data-lu-suggest]');if(!b)return;e.preventDefault();e.stopPropagation();void luFolders().moveDocsTo([b.dataset.luSuggest],b.dataset.luSuggestFolder,{open:false})},true);
// 빠짐10(LIB-정리보충 ⑤): 같은 글의 원본 두 개(웹 + PDF/HWP)는 한 줄(대표 = 웹이 아닌 원본)로 묶고 줄 오른쪽 작은 [원본 n]으로 펼친다.
// 화면에서만 묶는다(자료 행은 그대로). 상태 주인: luTwins(이번 그리기의 묶음 계획)·luTwinOpen(펼친 대표 id, 화면 메모리만).
let luTwins=new Map();const luTwinOpen=new Set();
const luTwinFolded=id=>{const t=luTwins.get(id);return !!t&&!luTwinOpen.has(t.primary)};
const luTwinIds=ids=>withTwins(ids,luTwins,id=>luTwinOpen.has(id));
function luTwinDocs(id){const t=luTwins.get(id);if(!t||!t.isPrimary||luTwinOpen.has(t.primary))return null;return t.members.map(m=>luDocuments.find(x=>x.id===m)).filter(Boolean)}
function luDragRowHtml(d,node){if(d.note)return luNotes().rowHtml(d,{picking:!!luPick.items,drag:luCanDrag()&&luGroupBy==='folder'}); /* LIBDRAG112: 노트 줄도 폴더 보기에서 파일 줄처럼 끈다(놓기·저장은 library-folders.js → library-notes.js moveTo) */const t=luTwins.get(d.id);if(t&&!t.isPrimary&&!luTwinOpen.has(t.primary))return '';let html=luDragRowHtml0(d,node);if(!t)return html;
  if(!t.isPrimary)return html.replace(/^<article (draggable="true" )?class="lu-row/,(m,drag)=>`<article ${drag||''}class="lu-row lu-row-twin`);
  const open=luTwinOpen.has(d.id),n=t.members.length,paste=t.kind==='paste'; // LIB-같은시각그림묶기: 같은 시각 그림 묶음은 [그림 n]
  return html.replace('<button class="icon-btn lu-expand"',`<button type="button" class="lu-twin-btn" data-lu-twin="${luEsc(d.id)}" aria-expanded="${open}" aria-label="${paste?`같은 시각 그림 ${n}장`:`같은 글 원본 ${n}개`} ${open?'접기':'펼치기'}">${paste?'그림':'원본'} ${n}</button><button class="icon-btn lu-expand"`);
}
function luDragRowHtml0(d,node){const html=luAddSuggest(luRowHtml(d,node),d,node);if((isPhotoSet(d)&&luGroupBy!=='folder')||!luCanDrag()||!(luGroupBy==='folder'||luGroupBy==='category'||luFolders_.some(f=>(f.project_id||null)===(d.project_id||null))))return html;return html.replace('<article class="lu-row','<article draggable="true" class="lu-row')}
// LIB-줄안이름바꾸기: 줄 우클릭·⋯ 메뉴의 [이름 바꾸기] 또는 줄을 고른 채 F2 → 창 없이 그 줄 제목이 입력칸이 된다(글자 전체 선택).
// Enter·바깥 누르기=저장, Esc=취소. 저장하면 줄 위 한 줄에 '이름을 바꿨어요 · 되돌리기'. 바꾸는 것은 Web2 제목뿐(Drive 원본 파일 이름 그대로).
// 저장은 [수정] 창과 같은 서버 길(app_documents PATCH)이고 제목 칸을 사용자 값('user')으로 남긴다(library-rename.js). 브라우저 저장소는 쓰지 않는다.
let luRename=null,luRenameBusy=false,luRenameNoticeToken=0,luKeepFocus=null;
// UI-목록공용키(S70-18, N2·N3·N4): 목록 칸 Ctrl+A·Delete·F2는 공용 키 부품(select-keys.js)이 정하고, 할 일은 이 화면 길 그대로 —
// Ctrl+A = [전체]와 같은 보이는 자료 모두(선택 모드가 아니면 켜면서), Delete = 고른 것이 있으면 선택 막대 [삭제], 없으면 커서 줄 ⋯ [삭제] — 둘 다 바로 빠지고 [되돌리기](K1 한 규칙, 묻지 않음),
// F2 = 고른 자료 하나, 없으면 커서 줄 이름 바꾸기(폴더 머리 줄 F2는 폴더 부품 bindKeys). Esc = 고르기 풀기는 luBindSelEscape(문서 전체, 공용 bindEscClear)가 맡는다.
const luNoteIdOf=e=>{const id=e.target.closest?.('[data-lu-note]')?.dataset.luNote||null;return id&&luNotes().has(id)?id:null};
const luDocIdOf=e=>{const id=e.target.closest?.('[data-lu-document]')?.dataset.luDocument||null;return id&&luDocuments.some(d=>d.id===id)?id:null};
function luBindRename(list){if(!luWrite())return;bindSelectKeys(list,{
  all:()=>{if(luSelBusy||luRenameBusy)return false;const ids=luTwinIds(luVisibleIds());if(!ids.length)return false;const was=!!luPick.items;luPick.start(ids);if(was)luSyncPicks();else luRenderLibrary();return true},
  delete:e=>{if(luSelBusy||luRenameBusy)return false;if(luPick.items?.size){void luSelDelete();return true}const nid=luNoteIdOf(e);if(nid){luNotes().remove(nid);return true}const id=luDocIdOf(e);if(!id)return false;luDeleteDocument(id);return true},
  rename:e=>{if(luSelBusy||luRenameBusy||e.target.closest?.('summary.lu-node-head'))return false;const nid=!luPick.items&&luNoteIdOf(e);if(nid){luNotes().rename(nid);return true}const picked=luPick.items?splitPicks(luPick.items).docs.filter(id=>luDocuments.some(d=>d.id===id)):[];const id=renameTarget(picked,luDocIdOf(e));if(!id)return false;if(luPick.items){luPick.stop();luRenderLibrary()}luStartRename(id);return true},
},{active:()=>window.KPTURouter?.current==='library',blocked:()=>!!(luActiveMenu||luFolderUi?.moveOpen||luBulkUi?.active)})}
function luRenameNotice(text,{error=false,undo=null}={}){
  const token=++luRenameNoticeToken;luFolderStatus(text,error);
  const el=document.querySelector('#libraryFolderStatusLine');if(!el||!text)return null;let record=0;
  // S60-27: 줄의 [되돌리기]와 Ctrl+Z(UI-작은알림자리)는 같은 기록 하나 — 어느 쪽으로든 한 번만 되돌린다.
  if(undo){let ran=false;const once=()=>{if(ran)return {silent:true};ran=true;return undo()};const id=record=recordUndo({label:String(text).replace(/\s*·\s*$/,''),undo:once});
    const b=document.createElement('button');b.type='button';b.className='lu-undo';b.textContent='되돌리기';b.addEventListener('click',()=>{if(token!==luRenameNoticeToken)return;dropUndo(id);void once()},{once:true});el.append(' ',b)}
  if(!error)setTimeout(()=>{if(token===luRenameNoticeToken)luFolderStatus('')},10000);
  return ()=>{if(record)dropUndo(record);if(token===luRenameNoticeToken)luFolderStatus('')}; // 이 줄과 되돌리기 기록을 거둔다(뒤에서 하던 저장이 거절됨)
}
function luStartRename(id){
  if(!luWrite())return;
  if(luPick.items||luRenameBusy)return;
  if(luRename){if(luRename.id===id){luRename.input.focus();return}luRename.finish(true)}
  const d=luDocuments.find(x=>x.id===id),row=[...document.querySelectorAll('#documentList [data-lu-document]')].find(x=>x.dataset.luDocument===id),title=row?.querySelector('.lu-row-title');
  if(!d||!title)return;
  // 빠짐12: 보이는 이름이 파일 이름이면 첨부 공용 부품(Drive 원본 이름도 같이·[AI 이름]). 저장되면 kptu:documents-changed로 목록을 다시 읽는다.
  if(fileNameShown(d)){row.removeAttribute('draggable');markRenameHost(title,{target:'document',id:d.id,driveId:d.file_id,name:d.file_name});openRenameEditor(title);for(const k of ['frHost','frTarget','frId','frDrive','frName'])delete title.dataset[k];return}
  const before=d.title||d.file_name||'',input=document.createElement('input'),wasDraggable=row.getAttribute('draggable');
  input.type='text';input.className='lu-rename-input';input.value=before;input.setAttribute('aria-label','자료 이름');input.autocomplete='off';
  let done=false;
  const state={id,input,finish(save,refocus=false){
    if(done)return;done=true;if(luRename===state)luRename=null;
    const value=input.value.trim();
    if(input.isConnected)input.replaceWith(title);if(wasDraggable!==null&&row.isConnected)row.setAttribute('draggable',wasDraggable);
    window.dispatchEvent(new Event('kptu:library-name-closed'));
    if(refocus&&row.isConnected)row.focus({preventScroll:true});
    if(save&&value&&value!==before)void luRenameSave(d,value,refocus);
  }};
  // 줄을 누르면 자료가 열리므로 입력칸 안의 누르기·키는 줄까지 올라가지 않게 한다.
  for(const type of ['click','dblclick','pointerdown','mousedown'])input.addEventListener(type,e=>e.stopPropagation());
  input.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.isComposing||e.keyCode===229)return;
    if(e.key==='Enter'){e.preventDefault();state.finish(true,true)}
    else if(e.key==='Escape'){e.preventDefault();state.finish(false,true)}
  });
  input.addEventListener('blur',()=>state.finish(input.isConnected));
  row.removeAttribute('draggable');title.replaceWith(input);luRename=state;
  input.focus({preventScroll:true});input.select();
}
async function luRenameSave(d,value,refocus=false){
  const scope=luEditScope();
  if(!scope){luRenameNotice('로그인 상태를 확인하지 못해 이름을 바꾸지 않았어요.',{error:true});return}
  luRenameBusy=true;
  const snapshot=undoSnapshot(d),body=renameBody(d,value);
  try{
    const row=await luRenamePatch(d.id,scope,body);
    if(refocus)luKeepFocus={id:d.id,until:Date.now()+3000};
    luDocuments=luDocuments.map(x=>x.id===row.id?structuredClone(row):x);luRenderLibrary();
    luRenameNotice('이름을 바꿨어요 ·',{undo:()=>luRenameUndo(d.id,value,snapshot)});
    window.dispatchEvent(new CustomEvent('kptu:documents-changed'));
  }catch(error){
    const rejected=[401,403].includes(error?.status);
    luRenameNotice(rejected?'자료를 수정할 권한을 확인해 주세요. 이름을 바꾸지 않았어요.':'저장 결과를 확인하지 못했어요. 목록을 다시 불러옵니다.',{error:true});
    if(!rejected)window.dispatchEvent(new CustomEvent('kptu:documents-changed'));
  }finally{luRenameBusy=false}
}
async function luRenamePatch(id,scope,body){
  const rows=await luApi(`/rest/v1/app_documents?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(scope.workspace)}&select=${DOCUMENT_LIST_FIELDS}`,{method:'PATCH',body,prefer:'return=representation',expectedSessionEpoch:scope.epoch});
  if(!Array.isArray(rows)||rows.length!==1||rows[0]?.id!==id||rows[0]?.workspace_id!==scope.workspace||!rowMatches(rows[0],body))throw new Error('자료의 저장 결과를 확인하지 못했어요.');
  return rows[0];
}
// 되돌리기: 그 사이 같은 자료가 다른 값으로 바뀌었으면 덮어쓰지 않는다.
async function luRenameUndo(id,renamed,snapshot){
  const scope=luEditScope(),current=luDocuments.find(x=>x.id===id);
  if(!scope||!current){luRenameNotice('되돌리지 못했어요.',{error:true});return}
  if((current.title||'')!==renamed){luRenameNotice('그 사이 이름이 또 바뀌어 되돌리지 않았어요.');return}
  luRenameBusy=true;
  try{
    const row=await luRenamePatch(id,scope,undoBody(snapshot));
    luDocuments=luDocuments.map(x=>x.id===row.id?structuredClone(row):x);luRenderLibrary();
    luRenameNotice('이름을 되돌렸어요.');
    window.dispatchEvent(new CustomEvent('kptu:documents-changed'));
  }catch{luRenameNotice('되돌리기 결과를 확인하지 못했어요. 목록을 다시 불러옵니다.',{error:true});window.dispatchEvent(new CustomEvent('kptu:documents-changed'))}
  finally{luRenameBusy=false}
}
function luFolderStatus(text,error=false){const el=document.querySelector('#libraryFolderStatusLine');if(!el)return;el.textContent=text||'';el.hidden=!text;el.classList.toggle('error',!!error)}
function luFolders(){if(!luFolderUi)luFolderUi=mountLibraryFolders({selectNode:luSelectNode,enter:(id,trigger)=>luTwoActive()?luTwo.enter(id,trigger):LU_SPLIT?.matches?luEnterFolder(id):luPressEnter(id),photoSetDocs:luPhotoSetMembers,twinDocs:luTwinDocs,api:luApi,esc:luEsc,state:()=>({workspace:luWorkspace,folders:luFolders_,items:luFolderItems,docs:luDocuments,projectName:luProjectName,free:luGroupBy==='folder',inFolder:!!luInFolder,treeView:luGroupBy==='project'||luGroupBy==='folder',isOpen:luNodeOpen,explorer:luExplorerNow}),reload:async()=>{await luLoadFolders();luFolderUi.keepFocus(luRenderLibrary)},/* 요청 3885: 뒤에서 옮긴 것을 맞춰 읽은 뒤 — 이미 그린 것과 같으면 다시 그리지 않는다(잡으려던 줄이 새로 만들어져 끌기가 끊기지 않게) */reread:async()=>{const was=luShownSign();await luLoadFolders();if(luShownSign()!==was)luFolderUi.calmDraw(luRenderLibrary)},render:()=>luRenderLibrary(),status:luFolderStatus,notify:luRenameNotice,reveal:luRevealKeys,toggleNode:luToggleNode,selected:()=>luPick.items?splitPicks(luPick.items).docs:[],pickedFolders:luPickedFolderIds,onPickedMoved:()=>{if(luPick.items&&!luSelBusy){luPick.items=null;luRenderLibrary()}},touchOk:()=>luFolderViews()||(luGroupBy==='category'&&luFoldersReady),categoryOf:name=>categoryOf(name),changeCategory:(docs,name)=>{const ids=docs.map(d=>d.id);if(!ids.length)return;const many=!!luPick.items&&ids.every(id=>luPick.items.has(id));return luBulkApply('category',name,many?null:ids)},onMoved:({done,failed})=>{const fromSel=!!luPick.items&&([...done,...failed].some(id=>luPick.items.has(id))||!luPick.items.size)/* S69-28: 들어간 폴더(탐색기 칸)에서 고른 것을 다른 폴더로 옮기면 다시 그릴 때 보이지 않는 고른 것이 먼저 빠져 빈 선택이 된다 — 그것도 선택에서 옮긴 것 */;luAfterBulk([...done,...failed],failed,fromSel)},recent:{get:()=>luRecentFolders,push:luPushRecentFolder},receive:{ready:()=>luReceive.status==='ok'&&luReceive.owner===(luUser?.id||''),get:()=>luReceiveFolder()?.id||null,set:luSetReceive,outside:()=>outsideDocuments(luDocuments,luFolderItems),sortCount:()=>luSort().count(),sort:trigger=>luSort().open(trigger)},weekly:{show:luWeeklyShow,get:luWeeklyGet,set:luWeeklySet},tidy:{open:(trigger,id)=>luTidy().open(trigger,id)},notes:luNotes(),onHold:el=>luRowHold(el),onDragState:v=>{luDragNow=v;luSyncPicks()},navOpen:luNavHoverOpen});return luFolderUi}
// 토글 하나를 접거나 편다(폴더 ⋯ 메뉴의 [접기·펼치기]). 상태는 머리를 눌렀을 때와 같은 곳(luOpened·luFilterOpen)에 적는다.
const luNodeEl=key=>[...document.querySelectorAll('#documentList details[data-lu-node]')].find(x=>x.dataset.luNode===key);
// LIB-두칸폴더펼치기(S56-40): 두 칸은 details가 없고 칸 안 나무 줄이다. S69-68 UI-두칸따로: 펼침은 칸마다 따로(library-two-pane.js own[i]) —
// ⋯ 메뉴 [접기·펼치기]는 메뉴를 연 칸(지금 칸)에서만 바뀐다.
const luNodeOpen=key=>luTwoActive()?!!luTwo.openNow(key):!!luNodeEl(key)?.open;
function luToggleNode(key){if(luTwoActive()){luTwo.toggle(key);return}const d=luNodeEl(key);if(!d)return;if(d.closest('[data-lu-enter]')){if(d.open)luXOpen.delete(key);else luXOpen.add(key);luRenderLibrary();return}const next=!d.open;if(luFilterSignature!=='-')luFilterOpen.set(key,next);else if(next)luOpened.add(key);else luOpened.delete(key);if(next)luFillNode(d);d.open=next}
// 토글 몇 개를 위 단부터 연다(폴더를 만들거나 옮긴 뒤 그 자리가 보이게). 프로젝트 토글의 위 단(1·2단)도 함께.
// S69-68(사용자 11/24 20:15): 두 칸·PC 탐색기 칸에서는 옮긴 뒤에도 펼침을 바꾸지 않는다(다시 그리기만).
function luRevealKeys(keys){if(luTwoActive()||(luExplorerNow&&LU_SPLIT?.matches)){luRenderLibrary();return}const all=new Set(luTreeKeys(luLastTree)),out=[];for(const k of keys){const path=k.startsWith('p:')&&k!=='p:none'?luProjectPath(k.slice(2)):[k];for(const x of path)if(all.has(x))out.push(x)}for(const k of out){if(luFilterSignature!=='-')luFilterOpen.set(k,true);else luOpened.add(k)}luRenderLibrary()}
function luProjectPath(id){const rows=luCatalog()?.projects||[],out=[];let p=rows.find(x=>x.id===id),guard=0;while(p&&guard++<5){out.unshift('p:'+p.id);p=p.parent_id?rows.find(x=>x.id===p.parent_id):null}return out.length?out:['p:'+id]}
// 토글 머리를 누르면(마우스·터치·키보드 Enter/Space 모두 click) 바뀔 상태를 바로 적는다. toggle 이벤트는 늦게 와서, 그 사이 다시 그리면 잃을 수 있다.
function luOnHeadClick(e){const head=e.target.closest('summary.lu-node-head');if(!head||e.defaultPrevented||e.target.closest('button,input'))return;const d=head.parentElement;if(!(d instanceof HTMLDetailsElement)||!d.dataset.luNode)return;const key=d.dataset.luNode,next=!d.open;
  // S69-68 UI-오른쪽목록펼치기(사용자 11/24 20:09):
  //  탐색기 칸의 폴더 줄(data-lu-enter)도 이제 그 자리 펼치기·접기(전의 S69-28 '누르면 그 폴더로 들어감'을 대신함). 펼침은 luOpened — 왼쪽 나무(luNavOpen)와 따로.
  // UI-폴더이름펼치기(사용자 11/24 18:09):
  //  그 자리 펼치는 나무 목록(폰 맨 위 나무·거르기 중 나무)의 폴더 줄은 이름·그림 어디를 눌러도 펼치기·접기만(빈 폴더도 펼쳐 '빈 폴더' 한 줄 — library-tree.js).
  //  들어가기는 ⋯ 첫 줄 [이 폴더로 들어가기]만. 전의 'S69-28 폰 이름 누르기 = 그 폴더 내용'·'OPS-빠진일2차 1 하위 없는 폴더 = 한 번에 열기'는 없앴다.
  // 탐색기 칸은 접힌 폴더 안을 그려 두지 않으므로(library-tree.js lazy) 펼침·접힘을 칸 펼침(luXOpen — 나무 luOpened·luNavOpen과 따로)에 적고 다시 그린다
  // (자리는 공용 ftKeepPlace가 지킨다). 이름 바꾸는 중(입력칸)에는 손대지 않는다.
  if(d.closest('[data-lu-enter]')){if(head.querySelector('input'))return;e.preventDefault();if(next)luXOpen.add(key);else luXOpen.delete(key);luRenderLibrary();document.querySelector(`#documentList details[data-lu-node="${CSS.escape(key)}"] > summary`)?.focus({preventScroll:true});return}
  if(next)luFillNode(d);if(luFilterSignature!=='-')luFilterOpen.set(key,next);else if(next)luOpened.add(key);else luOpened.delete(key);}
// 한 자료가 든 토글을 위 단까지 펼치고 그 토글의 자료를 모두 보인다(다른 화면에서 그 자료로 올 때).
function luRevealInTree(id){if(luInFolder&&!luVisibleIds().includes(id)){luInFolder=null;luRenderLibrary()}const path=pathTo(luLastTree,id);if(!path.length)return;if(luTwoActive()){luTwo.reveal(path);return}for(const k of path){if(luFilterSignature!=='-')luFilterOpen.set(k,true);else luOpened.add(k)}luShowAll.add(path.at(-1));luRenderLibrary()}
// Account-menu pattern: consume the menu history entry before opening a successor.
let luActiveMenu=null,luMenuPanel=null,luMenuPopover=false,luMenuClosing=null;
function luCloseMenu(then,fromBack=false){
  luFolderUi?.closeMove();
  if(luSumPicker?.isOpen)void luSumPicker.close();
  const active=luActiveMenu;if(!active){if(then){if(luMenuClosing)luMenuClosing.then(then);else then()}return}
  luActiveMenu=null;if(luMenuPopover)luMenuPanel.hidePopover();luMenuPanel.hidden=true;active.trigger.setAttribute('aria-expanded','false');
  let release;const pending=new Promise(resolve=>{release=resolve});luMenuClosing=pending;
  const finish=()=>queueMicrotask(()=>{if(luMenuClosing===pending)luMenuClosing=null;release();if(then)then();else if(active.trigger.isConnected)active.trigger.focus({preventScroll:true})});
  if(!fromBack&&history.state?.kptuLibraryMenu===active.id){window.addEventListener('popstate',finish,{once:true});history.back()}else finish();
}
// LIB-다시그리기메뉴닫힘: 목록을 다시 그려도(저장 뒤 다시 읽기·AI 빈 칸 채우기 끝·폴더 바뀜 등) 사용자가 연 ⋯ 메뉴는 그대로 둔다.
// 그리기 주인(luRenderLibrary)이 그리기 전에 메뉴를 연 칸의 자리를 적고, 그린 뒤 같은 자리의 새 칸에 메뉴를 옮겨 붙인다.
// 그 줄이 사라졌거나(지워짐·걸러짐) 접힌 토글 안이라 안 보이면 그때만 닫는다. 자료 줄 메뉴(luActiveMenu)와 폴더 메뉴(library-folders.js) 둘 다.
const LU_MENU_ROOTS='#documentList,#libraryFolderNav,#libraryRecent',LU_MENU_KEYS=[['luRecent','data-lu-recent'],['luNodeMenu','data-lu-node-menu'],['luNavMore','data-lu-nav-more'],['luNav','data-lu-nav'],['luMenu','data-lu-menu'],['luHeadMenu','data-lu-head-menu'],['luDocument','data-lu-document'],['luNote','data-lu-note']]; // 뒤 둘: ⋯ 없는 줄(마우스 기기)의 우클릭 메뉴 자리
function luMenuSpot(trigger){
  if(!trigger?.isConnected)return null;const root=trigger.closest(LU_MENU_ROOTS),hit=LU_MENU_KEYS.find(([k])=>trigger.dataset[k]!==undefined);if(!root||!hit)return null;
  return {trigger,root:root.id,key:hit[0],attr:hit[1],value:trigger.dataset[hit[0]],pane:trigger.closest('[data-lu-pane-i]')?.dataset.luPaneI??'',node:trigger.parentElement?.closest('[data-lu-node]')?.dataset.luNode??''};
}
function luMenuFind(spot){
  const root=document.getElementById(spot.root);if(!root)return null;
  const all=[...root.querySelectorAll(`[${spot.attr}]`)].filter(x=>x.dataset[spot.key]===spot.value),pane=x=>(x.closest('[data-lu-pane-i]')?.dataset.luPaneI??'')===spot.pane;
  const next=all.find(x=>pane(x)&&(x.parentElement?.closest('[data-lu-node]')?.dataset.luNode??'')===spot.node)||all.find(pane)||all[0]||null;
  // 최근 올린 파일 줄은 우클릭으로 연 동안만 메뉴 표시를 단다(luBindRecent) — 새 줄에도 같은 표시를 단다.
  if(next&&spot.key==='luRecent'){next.dataset.luMenu=spot.value;next.setAttribute('aria-controls','luMorePanel')}
  return next;
}
function luFollowMenus(doc,folder){
  if(folder&&luFolderUi?.menuTrigger===folder.trigger)luFolderUi.follow(()=>luMenuFind(folder));
  // STAB-main간헐 1129: 빈 자리 메뉴를 연 두 칸 중 한 칸(data-lu-pane-i)이 다시 그려지면(올린 뒤 다시 읽기 등) 메뉴는 남는데 주인 칸이 떨어져,
  // [파일 업로드]·[새 폴더]를 눌러도 아무 일이 없었다(공용 메뉴는 떨어진 주인의 항목을 실행하지 않는다). 같은 번호의 새 칸으로 옮긴다(없으면 닫힘).
  luAreaMenu?.follow((id,old)=>{const i=old?.dataset?.luPaneI;return i!==undefined?document.querySelector(`#documentList [data-lu-pane-i="${CSS.escape(i)}"]`):(old?.id?document.getElementById(old.id):null)});
  const active=luActiveMenu;if(!doc||!active||active.trigger!==doc.trigger||active.trigger.isConnected)return;
  const next=luMenuFind(doc);
  if(!next||!next.getClientRects().length){luCloseMenu();return}
  moveMenuTrigger(active.trigger,next);active.trigger=next;luPositionMenu();
}
function luPositionMenu(){
  if(!luActiveMenu)return;
  // 폭을 먼저 정하고 나서 칸 자리를 잰다: 우클릭 자리에 붙인 칸(context-menu.js pinAt)은 메뉴 폭으로 오른쪽 끝을 정하므로,
  // 폭을 정하기 전에 재면 처음 열 때만 메뉴의 원래 폭으로 재어 왼쪽으로 어긋났다가 다음 틀에서 제자리로 뛰었다(STAB-흔들림 3654).
  const panel=luMenuPanel,margin=12,gap=8,width=Math.min(200,innerWidth-margin*2);
  panel.style.width=width+'px';
  const rect=luActiveMenu.trigger.getBoundingClientRect();
  panel.style.left=Math.max(margin,Math.min(rect.right-width,innerWidth-width-margin))+'px';
  placeMenuBox(panel,rect,{margin,gap,floor:innerHeight-bottomInset()-8}); // STD-C12: 스크롤 없이 한 번에(공용 부품)
}
function luOpenMenu(trigger){
  if(luMenuClosing){luMenuClosing.then(()=>{if(trigger.isConnected)luOpenMenu(trigger)});return}
  if(luActiveMenu){luCloseMenu(luActiveMenu.trigger===trigger?null:()=>luOpenMenu(trigger));return}
  const id=trigger.dataset.luMenu??trigger.dataset.luDocument??trigger.dataset.luNote;luActiveMenu={trigger,id};
  // WORKNOTE PR-3: 노트 줄 메뉴 — 노트에 맞는 항목만(파일 전용 항목은 목록에 처음부터 없음, library-notes.js menuHtml 한 곳).
  if(luNotes().has(id)){luMenuPanel.innerHTML=luNotes().menuHtml(id,{goFolder:luCanGoFolder(trigger,{id})});luShowMenu(trigger,id);return}
  if(!luWrite()){const html=luReadMenuHtml(id,trigger);if(!html){luActiveMenu=null;return}luMenuPanel.innerHTML=html;luShowMenu(trigger,id);return}
  const set=luPhotoSetKey(id);
  if(set!==null){const docs=luPhotoSetMembers(set);luMenuPanel.innerHTML=luFoldersReady&&docs.length?luFolders().moveMenuHtml({id},1):'<button type="button" disabled>옮길 사진이 없어요</button>';luShowMenu(trigger,id);return}
  const hwp=luDocuments.find(x=>x.id===id);
  // LIB-후속1 ②: 선택 모드에서 연 메뉴는 고른 것 모두에 대한 메뉴(누른 줄이 아직 안 골라졌으면 더한다).
  if(luPick.items&&!luSelBusy&&hwp&&!luPick.items.has(id)){luPick.items=new Set([...luPick.items,id]);luSyncPicks()}
  // PCM3(1개 = 그 줄 메뉴): 고른 것이 이 자료 하나뿐이면 고르기 중에도 그 자료의 메뉴(고르기 막대 [메뉴]와 같은 규칙 — select-bar-model.mjs sbMenuPlan).
  if(luPick.items&&luPick.items.size&&hwp&&!(luPick.items.size===1&&luPick.items.has(id))){luMenuPanel.innerHTML=luManyMenuHtml(hwp);luShowMenu(trigger,id);return}
  luMenuPanel.innerHTML=`${luCanGoFolder(trigger,hwp)?`<button type="button" data-lu-goto-folder="${luEsc(id)}">${GOTO_FOLDER_LABEL}</button>`:''}${hwp?`<button type="button" data-lu-pick-start="${luEsc(id)}">선택</button>`:''}<button type="button" data-lu-rename="${luEsc(id)}" aria-keyshortcuts="F2">이름 바꾸기<span class="lu-menu-key" aria-hidden="true">F2</span></button>${luFoldersReady&&hwp?luFolders().moveMenuHtml(hwp,1):''}${hwp&&!luCanShare(hwp)?`<button type="button" data-lu-cat-open="${luEsc(id)}" aria-haspopup="true">분류 바꾸기…</button>`:''}${hwp?.file_id&&isHwpName(hwp.file_name)?`<button type="button" data-lu-hwp-edit="${luEsc(id)}">수정</button>`:''}${hwp&&canOpenInDrive(luFileOf(hwp))?`<button type="button" data-lu-drive-open="${luEsc(id)}">Drive에서 열기</button>`:''}${hwp?.file_id?luSummaryEntryHtml(id):''}${[['data-lu-download',MENU_WORDS.download],...(luCanShare(hwp)?[['data-lu-share','공유']]:[]),...(hwp?[['data-lu-memo',luMemoLabel(id)]]:[])].map(([a,t])=>`<button type="button" ${a}="${luEsc(id)}">${luEsc(t)}</button>`).join('')}<button type="button" data-lu-edit="${luEsc(id)}">정보 수정…</button><hr class="lu-menu-sep" role="separator"><button type="button" class="lu-menu-danger" data-lu-delete="${luEsc(id)}">삭제</button>`;
  luShowMenu(trigger,id);
}
// 보기 전용 계정의 자료 메뉴(이슈 5071): [폴더로 가기]·[Drive에서 열기]·[다운로드](폰이면 [공유]도)만.
function luReadMenuHtml(id,trigger){
  const d=luDocuments.find(x=>x.id===id);if(!d)return '';
  return (luCanGoFolder(trigger,d)?`<button type="button" class="row-act" data-lu-goto-folder="${luEsc(id)}">${GOTO_FOLDER_LABEL}</button>`:'')+(canOpenInDrive(luFileOf(d))?`<button type="button" class="row-act" data-lu-drive-open="${luEsc(id)}">Drive에서 열기</button>`:'')+`<button type="button" class="row-act" data-lu-download="${luEsc(id)}">${MENU_WORDS.download}</button>`+(luCanShare(d)?`<button type="button" class="row-act" data-lu-share="${luEsc(id)}">공유</button>`:'');
}
function luShowMenu(trigger,id){
  luMenuPanel.hidden=false;if(luMenuPopover){try{luMenuPanel.showPopover()}catch{luMenuPopover=false;luMenuPanel.removeAttribute('popover')}}
  luPositionMenu();trigger.setAttribute('aria-expanded','true');history.pushState({...history.state,kptuLibraryMenu:id},'',location.href);luMenuPanel.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
}
// 선택 모드 메뉴: 'n개 골랐음' 한 줄 + 고른 것 모두에 [폴더로 옮기기 ›][분류 바꾸기 ›][선택 풀기] + [n개 삭제]. 항목 이름·차례는 한 자료 메뉴와 같은 부품.
function luManyMenuHtml(doc){
  const n=luPick.items.size,id=luEsc(doc.id),pk=splitPicks(luPick.items);
  return `<p class="lu-menu-head">${luEsc(pickCountLabel(pk.folders.length,pk.docs.length))}</p>${luFoldersReady?luFolders().moveMenuHtml(doc,n):''}<button type="button" data-lu-cat-open="${id}" aria-haspopup="true">분류 바꾸기…</button><button type="button" data-lu-pick-stop="1">선택 끝내기<span class="lu-menu-key" aria-hidden="true">Esc</span></button><hr class="lu-menu-sep" role="separator"><button type="button" class="lu-menu-danger" data-lu-delete-many="1">${pk.folders.length?'선택한 것 삭제':`${n}개 삭제`}</button>`;
}
function luBindMenu(){
  luMenuPanel=document.createElement('div');luMenuPanel.id='luMorePanel';luMenuPanel.className='lu-more-panel';luMenuPanel.hidden=true;luMenuPanel.setAttribute('role','group');luMenuPanel.setAttribute('aria-label','자료 관리');
  luMenuPopover=typeof luMenuPanel.showPopover==='function'&&typeof luMenuPanel.hidePopover==='function'&&'popover' in luMenuPanel;if(luMenuPopover)luMenuPanel.setAttribute('popover','manual');document.body.append(luMenuPanel);
  luMenuPanel.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.luSumOpen){e.stopPropagation();void luToggleSummary(b);return}if(b.dataset.luMoveOpen){e.stopPropagation();luToggleMove(b);return}const anchor=luActiveMenu?.trigger;luCloseMenu(()=>{if(b.dataset.luNoteAct)luNotes().act(b.dataset.luNoteAct,b.dataset.luNoteId,anchor);else if(b.dataset.luGotoFolder)luGoFolder(b.dataset.luGotoFolder);else if(b.dataset.luPickStart)luSelStartWith(b.dataset.luPickStart);else if(b.dataset.luPickStop)luSelStop();else if(b.dataset.luDeleteMany)void luSelDelete(anchor);else if(b.dataset.luCatOpen)luOpenCategoryFor(b.dataset.luCatOpen,anchor);else if(b.dataset.luRename)luStartRename(b.dataset.luRename);else if(b.dataset.luHwpEdit)luHwpEdit(b.dataset.luHwpEdit);else if(b.dataset.luDriveOpen)luDriveOpen(b.dataset.luDriveOpen);else if(b.dataset.luAiSummary)void luAiSummary(b.dataset.luAiSummary,anchor);else if(b.dataset.luSummary)void luOpenSummary(b.dataset.luSummary);else if(b.dataset.luDownload)luDownload(b.dataset.luDownload);else if(b.dataset.luShare)void luShare(b.dataset.luShare);else if(b.dataset.luMemo)void luOpenMemo(b.dataset.luMemo,anchor);else if(b.dataset.luEdit)luOpenEditById(b.dataset.luEdit);else if(b.dataset.luDelete)luDeleteDocument(b.dataset.luDelete)})});
  luMenuPanel.addEventListener('keydown',e=>{if(e.key==='ArrowRight'&&e.target.matches?.('[data-lu-move-open]')){e.preventDefault();luToggleMove(e.target,true)}else if(e.key==='ArrowRight'&&e.target.matches?.('[data-lu-sum-open]')){e.preventDefault();void luToggleSummary(e.target,true)}});
  document.addEventListener('click',e=>{if((!luActiveMenu&&!luMenuClosing)||luMenuPanel.contains(e.target)||luActiveMenu?.trigger.contains(e.target)||luFolderUi?.moveContains(e.target)||luSumPicker?.contains(e.target))return;const target=e.target,forward=new MouseEvent('click',e);e.preventDefault();e.stopImmediatePropagation();luCloseMenu(()=>{if(target.isConnected)target.dispatchEvent(forward)})},true);
  // 폴더 목록(자료 ⋯의 [폴더로 옮기기 ›])에서 Esc는 목록만 닫고 메뉴로 돌아간다(library-move-picker.js). 한 번 더 누르면 메뉴가 닫힌다.
  document.addEventListener('keydown',e=>{if(luActiveMenu&&e.key==='Escape'&&!luFolderUi?.moveContains(e.target)&&!luSumPicker?.contains(e.target)){e.preventDefault();e.stopImmediatePropagation();luCloseMenu()}},true);
  window.addEventListener('popstate',e=>{if(luActiveMenu&&e.state?.kptuLibraryMenu!==luActiveMenu.id)luCloseMenu(null,true)});
  window.addEventListener('resize',luPositionMenu);window.addEventListener('scroll',luPositionMenu,true);
  new ResizeObserver(luPositionMenu).observe(luMenuPanel);
}

// FILE-누르면동작: 자료실 줄을 누르면 종류별 동작(file-actions.js). 자료 한 건을 공용 파일 모양으로 바꾼다.
function luFileOf(d){return {name:d.file_name||d.title||'',mime:d.mime_type||'',documentId:d.file_id?d.id:'',driveId:d.file_id||'',driveUrl:d.drive_url||'',size:d.file_size||0}}
async function luOpenDocument(id){const d=luDocuments.find(x=>x.id===id)||await luFetchOne(id);if(!d){notify('열 수 있는 파일 링크가 없어요.',{error:true});return}await pressFile(luFileOf(d),{api:luApi,onError:luErrorNotice,viewHtml:file=>void import('./library-html-view.js').then(m=>m.openLibraryHtmlView(file,{title:d.title||d.file_name||''})).catch(()=>notify('자료를 열지 못했어요. 다시 눌러 주세요.',{error:true}))})}
// HWP-편집기 2단계: HWP·HWPX 자료를 편집기 화면(hwp-lab.js)으로 넘긴다. 열기·저장은 그 화면이 한다.
// LIB-편집열기느림(S55-15): 자료실에 HWP·HWPX 자료가 있으면 한가할 때 HWP 편집기 부품을 미리 받는다(hwp-warm.js, 이 창에서 한 번).
// 실측(tests/app-e2e/hwp-editor-warm.spec.mjs): 첫 [HWP 편집]의 편집기 준비가 폰 1MB/s 약 13.5초 → 0.6초. 데이터 절약·휴대폰 데이터면 하지 않는다.
function luWarmHwp(){if(!luWrite()||!luDocuments.some(d=>isHwpName(d.file_name||d.title||'')))return;import('./hwp-warm.js').then(m=>m.warmHwpEditorWhenIdle()).catch(err=>console.warn('hwp warm',err?.name||'Error'))}
function luHwpEdit(id){const d=luDocuments.find(x=>x.id===id);if(!d)return;if(!requestHwpEdit({kind:'library',document:{id:d.id,title:d.title,file_name:d.file_name,category:d.category,source:d.source,document_date:d.document_date,project_id:d.project_id,meeting_id:d.meeting_id,tags:d.tags}})){notify('로그인 정보를 확인하지 못했어요. 다시 시도해 주세요.',{error:true});return}window.KPTURouter.go('hwp-lab',{source:'delegated'})}
// [공유](요청 5274): 파일 자체를 기기 공유 창(다른 앱)으로 — file-share.js(드라이브 [공유]와 같은 길, 누를 때 부른다). 바이트는 [다운로드]와 같은 서버 길로 받는다.
// 폰·폰 앱만(마우스 PC는 없음). 메뉴 줄은 늘리지 않는다(MN1): [공유]가 있으면 [분류 바꾸기…]는 빠지고 [정보 수정…] 창의 '분류' 칸에서 바꾼다.
const luCanShare=d=>!!d?.file_id&&!mouseOnly()&&(typeof navigator.share==='function'||(/KPTUAndroid/i.test(navigator.userAgent)&&!!window.KPTUAppShell));
async function luShare(id){
  const d=luDocuments.find(x=>x.id===id)||await luFetchOne(id);if(!d)return;
  const f=luFileOf(d);let line=null;const say=(text,wait)=>{line?.close();line=text?notify(text,{record:false,ms:wait?60000:5000}):null};
  try{const {shareFile}=await import('./file-share.js');await shareFile({key:id,name:f.name,mime:f.mime,size:f.size},()=>documentBlob(id,{api:luApi}),say)}
  catch{say('');luErrorNotice('공유하지 못했어요. 잠시 뒤 다시 해 주세요.')}
}
async function luDownload(id){const d=luDocuments.find(x=>x.id===id)||await luFetchOne(id);if(!d)return;await downloadFile(luFileOf(d),{api:luApi,onError:luErrorNotice})}
function luDriveOpen(id){const d=luDocuments.find(x=>x.id===id);if(d)openInDrive(luFileOf(d),{onError:luErrorNotice})}
// S69-95 NOTE-메모넓히기: 자료 ⋯ [메모] = 자료 창(library-memo.js — 이름·종류·날짜·설명 + 노트와 같은 메모 칸). 메모가 있으면 [메모 n].
function luMemoLabel(id){const n=memosNow().filter(m=>m.target_type==='document'&&m.target_id===id).length;return n?`메모 ${n}`:'메모'}
async function luOpenMemo(id,trigger){const d=luDocuments.find(x=>x.id===id)||null;if(!(await (await import('./library-memo.js')).openDocumentMemo(id,{doc:d,trigger})))notify('자료를 찾지 못했어요.',{error:true})}
async function luFetchOne(id){const rows=await luApi('/rest/v1/app_documents?id=eq.'+encodeURIComponent(id)+'&select='+DOCUMENT_LIST_FIELDS+'&limit=1');return rows?.[0]||null}
async function luOpenEditById(id){
  if(!luWrite())return;
  const sequence=++luEditSequence,view=luEditView,scope=luEditScope();
  let d=luDocuments.find(x=>x.id===id);
  if(!d){const rows=await luApi('/rest/v1/app_documents?id=eq.'+encodeURIComponent(id)+'&workspace_id=eq.'+encodeURIComponent(luWorkspace)+'&select='+DOCUMENT_LIST_FIELDS+'&limit=1',{expectedSessionEpoch:scope?.epoch??null,singleFlight:false});d=rows?.[0]}
  if(sequence!==luEditSequence||view!==luEditView||(scope&&!luEditSameScope(scope))||d?.id!==id||d.workspace_id!==luWorkspace)return;
  await luEdit(d);
}
// LIB-수정파일교체 (docs/design/library-replace-file.md): [수정] 창에서 파일 자체를 바꾼다. 같은 자료 한 줄의 파일만 새 파일로 바뀌고(제목·날짜·종류·프로젝트·담당조직 연결 그대로),
// 옛 파일은 Drive에 남아 [이전 파일 ▾]로 본다. 고른 파일은 [수정 저장]을 누를 때 서버(library-files replace_document_id)로 올라간다. DB 칸(previous_files)이 없는 행이면 이 줄을 숨긴다.
// 저장 순서(BIZ-저장먼저닫기 3차): (고친 칸이 있으면) 정보 저장 → 창 닫기 → 뒤 줄에서 파일 교체 → 뒤에서 AI가 빈 칸만 한 번 다시 채움(손으로 고친 칸은 그대로). 브라우저 저장소는 쓰지 않는다.
function luReplaceReady(d){return !!d&&Object.hasOwn(d,'previous_files')}
function luReplaceDate(v){const t=Date.parse(v||'');return Number.isFinite(t)?new Date(t+9*3600000).toISOString().slice(0,10):''}
function luRenderEditFile(){
  const box=document.querySelector('#libraryEditFile');if(!box)return;
  const editor=luEditor,d=editor?.original;
  if(!editor||!luReplaceReady(d)){box.hidden=true;return}
  box.hidden=false;
  const staged=editor.replaceFile,busy=!!editor.replacing,name=d.file_name||d.title||'파일';
  box.querySelector('#libraryEditFileLine').innerHTML=staged
    ?fileLine({name:staged.name,meta:luSize(staged.size),label:'교체 예정',end:`<button class="icon-btn file-line-x" type="button" data-lu-replace-clear aria-label="파일 교체 취소"${busy?' disabled':''}>×</button>`})+`<p class="library-edit-file-note">지금 파일(${luEsc(name)})은 삭제하지 않고 이전 파일에 남깁니다.</p>`
    :fileLine({name,meta:luSize(d.file_size),end:`<button class="library-pick-button" type="button" data-lu-replace-pick${busy?' disabled':''}>파일 교체</button>`});
  // LIB-이전파일정리: 정리된(Drive 휴지통으로 간) 항목은 목록에서 뺀다. 줄 끝: 'N일 뒤 삭제' + 작은 [계속 보관], 보관한 줄은 '보관' + [해제].
  const now=Date.now(),prev=visibleEntries(d.previous_files).slice().reverse(),det=box.querySelector('#libraryEditPrev'),busyKeep=!!editor.keeping;
  det.hidden=!prev.length;
  box.querySelector('#libraryEditPrevList').innerHTML=prev.map(f=>{const file={name:f.file_name||'이전 파일',mime:f.mime_type||'',driveId:f.file_id||'',driveUrl:f.drive_url||''},href=driveOpenUrl({driveUrl:file.driveUrl,driveId:file.driveId}),day=luReplaceDate(f.replaced_at),kept=isKept(f),label=deleteLabel(f,now),canKeep=entryState(f,now).state!=='unknown'||kept;
    return `<div class="library-edit-prev-row"><a class="library-edit-prev-file" ${href?`href="${luEsc(href)}" `:''}target="_blank" rel="noopener noreferrer"${fileAttrs(file,{press:true})}>${luEsc(file.name)}</a><small>${[luSize(f.file_size),day?day+' 교체':''].filter(Boolean).join(' · ')}</small>${canKeep?`<span class="library-edit-prev-end">${label?`<small class="library-edit-prev-del${kept?' kept':''}">${luEsc(label)}</small>`:''}<button class="library-edit-prev-keep" type="button" data-lu-prev-keep="${luEsc(f.file_id)}" data-keep="${kept?'0':'1'}"${busyKeep?' disabled':''}>${kept?'해제':'계속 보관'}</button></span>`:''}</div>`}).join('');
}
// [계속 보관]/[해제]: 서버(library-files previous-keep)에 저장한다. 브라우저 저장소는 쓰지 않는다. 응답의 목록으로 그 줄만 바꾼다.
async function luPrevKeep(editor,fileId,keep){
  if(!editor||editor.keeping||editor.replacing)return;
  const st=document.querySelector('#libraryEditStatus'),say=(message,error)=>{if(luEditCurrent(editor))luSetStatus(st,message,error)};
  editor.keeping=true;luRenderEditFile();
  try{
    const data=await luApi('/functions/v1/library-files',{method:'POST',body:{action:'previous-keep',document_id:editor.id,file_id:fileId,keep},expectedSessionEpoch:editor.scope.epoch,singleFlight:false,refreshSession:false});
    if(data?.ok!==true||!Array.isArray(data.previous_files))throw new Error('keep not confirmed');
    luDocuments=luDocuments.map(old=>old.id===editor.id?{...old,previous_files:structuredClone(data.previous_files)}:old);
    editor.original={...editor.original,previous_files:structuredClone(data.previous_files)};
    if(luEditor===editor)luEditOriginal={...luEditOriginal,previous_files:structuredClone(data.previous_files)};
    say('',false);
  }catch(e){
    say(/[가-힣]/.test(e?.message||'')&&[404,409,503].includes(e?.status)?e.message:'보관 표시를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.',true);
  }finally{editor.keeping=false;if(luEditCurrent(editor))luRenderEditFile()}
}
function luStageReplace(files){
  const editor=luEditor;if(!editor||!luReplaceReady(editor.original)||editor.replacing)return;
  const list=Array.from(files||[]),file=list[0],st=document.querySelector('#libraryEditStatus'),input=document.querySelector('#libraryEditReplaceInput');
  if(input)input.value='';
  if(!file)return;
  const bad=luPreflightFailure(file);
  if(bad){luSetStatus(st,bad.message,true);return}
  editor.replaceFile=file;
  luSetStatus(st,list.length>1?'파일은 하나만 바꿀 수 있어 첫 번째 파일을 선택했습니다.':'');
  luRenderEditFile();
}
function luBindReplaceFile(){
  const box=document.querySelector('#libraryEditFile'),input=document.querySelector('#libraryEditReplaceInput'),card=document.querySelector('#libraryEditModal .modal-card');
  if(!box||!input||!card)return;
  box.addEventListener('click',e=>{const keepButton=e.target.closest('[data-lu-prev-keep]');if(keepButton){void luPrevKeep(luEditor,keepButton.dataset.luPrevKeep,keepButton.dataset.keep==='1');return}if(e.target.closest('[data-lu-replace-pick]'))input.click();else if(e.target.closest('[data-lu-replace-clear]')&&luEditor&&!luEditor.replacing){luEditor.replaceFile=null;luRenderEditFile()}});
  input.addEventListener('change',()=>luStageReplace(input.files));
  bindDropTarget(card,luStageReplace,()=>!!luEditor&&luReplaceReady(luEditor.original)&&!luEditor.replacing&&!document.querySelector('#libraryEditModal').classList.contains('hidden'));
}
// BIZ-저장먼저닫기 3차(S59-18): [파일 교체] 뒤 [저장]. 정보는 이미 저장됐고 창은 닫혔다. 고른 파일 하나를 자료 등록 창·사업 보고 묶음과 같은
// 뒤 줄(luBackTail) 끝에 세워 그 자료의 파일로 바꾼다(library-files replace_document_id — 서버 길·요청 모양 그대로). 화면을 옮겨도 끝까지 가고,
// 멈추는 것은 계정·작업공간이 바뀔 때뿐(그때는 알리지도 않는다). 파일은 탭 메모리에만 둔다. 끝은 하단바 위 한 줄(announceDock) 하나:
// '‘제목’ 파일을 바꿨어요', 못 바꿨으면 까닭 + [다시 올리기]. [다시 올리기]는 보내기 전에 끊긴 것만 — 결과를 확인하지 못한 것(이미 바뀌었을 수 있음)과
// 서버가 거절한 것(그사이 파일이 바뀜·자료 없음)은 저절로도, 단추로도 다시 보내지 않는다. 바뀐 뒤 AI가 빈 칸만 다시 채우는 일(luReclassify)은 예전 그대로.
function luReplaceBehind(editor,file){
  const id=editor.id,scope=luBackScope(),label=String(editor.original?.title||editor.original?.file_name||'자료');
  let note=null;const say=options=>{note?.close();note=options?announceDock({files:[file],...options}):null};
  const why=e=>{const f=luUploadFailure(e),server=/[가-힣]/.test(e?.message||'')&&[404,409,503].includes(e?.status);
    return {message:server?e.message:f.kind==='unknown'?f.message.replace('업로드','파일 교체'):f.message,retry:!server&&f.kind!=='unknown'&&f.retry!==false,type:f.type}};
  const run=()=>{
    luBackSending.add(file);
    const job=trackUpload({file,name:file.name,size:file.size,waiting:true});
    const again=()=>{say(null);job.cancel();run()};
    const go=luBackTail.then(async()=>{
      if(luBackGone(scope)){job.cancel();return}
      if(job.cancelled()){say({text:'파일 교체를 취소했어요',ms:LU_BACK_FAIL_MS,actions:[{label:'다시 올리기',aria:'취소한 파일 다시 올리기',run:again}]});return}
      job.start();
      const fd=new FormData();
      try{
        fd.append('file',await window.KPTURuntime.copyUploadFile(file));fd.append('replace_document_id',id);
        const data=await luUploadRequest(fd,file,{job,gone:()=>luBackGone(scope),why}),row=data?.document;
        if(data?.ok!==true||row?.id!==id||row.workspace_id!==scope.workspace)throw Object.assign(new Error('replace not confirmed'),{code:'timeout'});
        if(luBackGone(scope))return;
        luDocuments=luDocuments.map(old=>old.id===row.id?structuredClone(row):old);
        if(luEditor?.id===id){luEditor.original=structuredClone(row);if(luEditor===editor)luEditOriginal={...luEditOriginal,...row};if(luEditCurrent(luEditor))luRenderEditFile()}
        luRenderLibrary();
        window.dispatchEvent(new CustomEvent('kptu:documents-changed'));
        luReclassify(id);
        say({text:`‘${label}’ 파일을 바꿨어요`});
      }catch(e){
        if(luBackGone(scope))return;
        if(e?.code==='upload_cancelled'){say({text:'파일 교체를 취소했어요',ms:LU_BACK_FAIL_MS,actions:[{label:'다시 올리기',aria:'취소한 파일 다시 올리기',run:again}]});return}
        const w=why(e);
        if(job.phase!=='failed')job.fail(w.message);
        if(w.retry)setUploadRetry(file,again);
        say({text:`‘${label}’ 파일을 바꾸지 못했어요`,note:w.message,error:true,ms:0,actions:w.retry?[{label:'다시 올리기',aria:'바꾸지 못한 파일 다시 올리기',run:again}]:[]});
        if(w.type==='drive_auth')await luMaybeReconnectDrive(e);
      }finally{fd.delete('file');luBackSending.delete(file)}
    }).catch(e=>console.error('library replace failed',e));
    luBackTail=go;return go;
  };
  return run();
}
function luReclassify(id){void reclassifyLibraryDocument(id).catch(()=>{})}
function luEditFields(){return {title:document.querySelector('#libraryEditTitle').value.trim(),category:document.querySelector('#libraryEditCategory').value.trim()||'기타',project_id:document.querySelector('#libraryEditProject').value||null,meeting_id:document.querySelector('#libraryEditMeeting').value||null,source:document.querySelector('#libraryEditSource').value.trim()||null,document_date:document.querySelector('#libraryEditDate').value||null,tags:document.querySelector('#libraryEditTags').value.split(',').map(x=>x.trim()).filter(Boolean),description:document.querySelector('#libraryEditDescription').value.trim()||null}}
const luEditSelectors=['Title','Category','Project','Meeting','Source','Date','Tags','Description'];
function luEditDraft(){return luEditSelectors.map(key=>document.querySelector('#libraryEdit'+key)?.value??'')}
function luEditScope(){const rt=window.KPTURuntime;if(typeof rt?.session?.epoch!=='function')return null;const epoch=rt.session.epoch(),context=rt.context?.read?.(),owner=rt.session.read()?.user?.id;if(!Number.isInteger(epoch)||epoch<0||!owner||owner!==luUser?.id||context?.user?.id!==owner||context?.workspace?.id!==luWorkspace)return null;return {owner,workspace:luWorkspace,epoch}}
function luEditSameScope(scope){const now=luEditScope();return !!scope&&!!now&&['owner','workspace','epoch'].every(key=>scope[key]===now[key])}
function luEditCurrent(editor){return luEditor===editor&&editor.sequence===luEditSequence&&editor.view===luEditView&&luEditSameScope(editor.scope)&&!document.querySelector('#libraryEditModal')?.classList.contains('hidden')&&document.querySelector('#libraryEditId')?.value===editor.id}
function luEditKey(editor){return [editor.scope.owner,editor.scope.workspace,editor.scope.epoch,editor.id].join(':')}
function luEditMatches(row,body){return Object.entries(body).every(([key,value])=>key==='updated_at'||value===undefined||JSON.stringify(row?.[key])===JSON.stringify(value))}
function luEditRow(editor,rows,body){if(!Array.isArray(rows)||rows.length!==1||rows[0]?.id!==editor.id||rows[0]?.workspace_id!==editor.scope.workspace||!luEditMatches(rows[0],body))throw new Error('자료의 저장 결과를 확인하지 못했어요.');return rows[0]}
function luEditNotice(editor,text,check=false){if(!luEditCurrent(editor))return;const status=document.querySelector('#libraryEditStatus');status.textContent=text;status.className='status';if(check){const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='저장 결과 확인';button.onclick=()=>luCheckEdit(editor);status.append(document.createTextNode(' '),button)}}
async function luCheckEdit(editor){
  const key=luEditKey(editor),attempt=luEditAttempts.get(key);if(!attempt||attempt.pending||attempt.reading||!luEditCurrent(editor))return;
  attempt.reading=true;const current=()=>luEditCurrent(editor)&&luEditAttempts.get(key)===attempt;
  try{const rows=await luApi(`/rest/v1/app_documents?id=eq.${encodeURIComponent(editor.id)}&workspace_id=eq.${encodeURIComponent(editor.scope.workspace)}&select=${DOCUMENT_LIST_FIELDS}`,{expectedSessionEpoch:editor.scope.epoch,singleFlight:false});if(!current())return;const row=luEditRow(editor,rows,attempt.body);editor.original=structuredClone(row);editor.baseline=structuredClone(attempt.values);luDocuments=luDocuments.map(old=>old.id===row.id?structuredClone(row):old);luEditAttempts.delete(key);luEditNotice(editor,'제출한 자료 정보는 확인했습니다. 현재 입력은 남겨두었습니다.')}catch{if(current())luEditNotice(editor,'저장 결과를 아직 확인하지 못했어요. 입력을 유지했으며 다시 저장하지 않았어요.',true)}finally{attempt.reading=false}
}
async function luEdit(d){const editor={id:d.id,original:structuredClone(d),scope:luEditScope(),sequence:++luEditSequence,view:luEditView};luEditor=editor;if(editor.scope)luEditObservedScope={...editor.scope};try{await window.__KPTU_START_TEAM_VIEW__?.('meetings');if(luEditor!==editor||editor.sequence!==luEditSequence||editor.view!==luEditView||(editor.scope&&!luEditSameScope(editor.scope)))return;const meetings=[...(window.KPTUTeamData?.meetings?.()||[])].sort((a,b)=>new Date(b.meeting_at)-new Date(a.meeting_at));if(d.meeting_id&&!meetings.some(m=>m.id===d.meeting_id))throw new Error(word('연결된 사업 보고를 확인하지 못했어요. 사업 보고 목록을 다시 연 뒤 수정해 주세요.'));document.querySelector('#libraryEditMeeting').innerHTML=luOption('','연결 안 함',d.meeting_id||'')+meetings.map(m=>luOption(m.id,window.KPTUMeetingNames.label(m),d.meeting_id||'')).join('');document.querySelector('#libraryEditId').value=d.id;document.querySelector('#libraryEditTitle').value=d.title||'';document.querySelector('#libraryEditCategory').innerHTML=categoryOptions(d.category);document.querySelector('#libraryEditProject').innerHTML=luProjectOptions(d.project_id||'',{keepStale:true});luAreaButton(document.querySelector('#libraryEditProject'));document.querySelector('#libraryEditSource').value=d.source||'';document.querySelector('#libraryEditDate').value=d.document_date||'';document.querySelector('#libraryEditTags').value=(d.tags||[]).join(', ');document.querySelector('#libraryEditDescription').value=d.description||'';document.querySelector('#libraryEditStatus').textContent='';luEditOriginal={...d};luEditBaseline=luEditFields();editor.baseline??=structuredClone(luEditBaseline);editor.replaceFile=null;editor.replacing=false;luRenderEditFile();luOpen('libraryEditModal');const button=document.querySelector('#libraryEditSave'),attempt=editor.scope&&luEditAttempts.get(luEditKey(editor));button.disabled=!!attempt?.pending;if(attempt?.pending){if(luEditCurrent(editor))document.querySelector('#libraryEditStatus').innerHTML=globalThis.KPTUWait?.waitInlineHtml?.()||'';attempt.done.then(()=>{if(luEditCurrent(editor)){button.disabled=false;luEditNotice(editor,'앞선 요청이 끝났습니다. 현재 입력은 유지했습니다.',attempt.state==='unknown')}})}else if(attempt)luEditNotice(editor,'앞선 저장 결과를 먼저 확인해 주세요.',true)}catch(e){if(luEditor===editor)notify(e.message||word('사업 보고 목록을 불러오지 못했어요. 다시 시도해 주세요.'),{error:true})}}
const LU_EDIT_SOURCE='library-edit'; // 자료실 [정보 수정] 저장이 보낸 'kptu:documents-changed'(자료실 목록은 이미 그 줄로 그렸다)
async function luSaveEdit(){
  const editor=luEditor,st=document.querySelector('#libraryEditStatus');
  if(!editor||editor.sequence!==luEditSequence)return;
  if(!editor.scope||!luEditSameScope(editor.scope)){st.textContent='로그인 상태를 확인하지 못했어요. 입력은 남겨두었습니다. 화면을 다시 연 뒤 확인해 주세요.';st.className='status error';return}
  if(!luEditCurrent(editor))return;
  const key=luEditKey(editor),previous=luEditAttempts.get(key);
  if(previous?.pending||previous?.state==='unknown'){luEditNotice(editor,'앞선 저장 결과를 먼저 확인해 주세요.',!previous.pending);return}
  const values=luEditFields(),changed=Object.keys(values).filter(key=>JSON.stringify(values[key])!==JSON.stringify(editor.baseline[key]));
  // BIZ-저장먼저닫기 3차(S59-18): 정보(글) 먼저 저장하고 창을 닫는다. 고른 파일은 그 뒤 자료 등록 창과 같은 뒤 줄(luBackTail)에서 바꾼다(luReplaceBehind).
  // 정보를 고치지 않았으면 기다릴 글이 없어 창을 바로 닫는다. 보내기 전에 알 수 있는 것(빈 파일·100MB 초과)은 창에서 알리고 아무것도 보내지 않는다.
  const replaceFile=editor.replaceFile||null;
  if(replaceFile){
    const pre=luPreflightFailure(replaceFile);if(pre){luSetStatus(st,pre.message,true);return}
    if(!changed.length){editor.replaceFile=null;luClose('libraryEditModal');luReplaceBehind(editor,replaceFile);return}
  }
  const body={meeting_id:values.meeting_id,updated_at:new Date().toISOString()};
  if(changed.some(key=>key!=='meeting_id')){for(const [key,value]of Object.entries(values))if(key!=='meeting_id')body[key]=changed.includes(key)?value:editor.original[key];body.auto_classified=false;body.classification_note='사용자 수정';const origin=originAfterEdit(editor.original,changed);if(origin)body.field_origin=origin}
  const request={body:JSON.parse(JSON.stringify(body)),values:Object.freeze({...values,tags:Object.freeze([...values.tags])}),draft:JSON.stringify(luEditDraft()),pending:true,state:'pending'};
  request.done=new Promise(resolve=>request.finish=resolve);editor.request=request;luEditAttempts.set(key,request);
  const button=document.querySelector('#libraryEditSave');button.disabled=true;
  st.textContent='저장 중…';st.className='status';
  try{
    const rows=await luApi(`/rest/v1/app_documents?id=eq.${encodeURIComponent(editor.id)}&workspace_id=eq.${encodeURIComponent(editor.scope.workspace)}&select=${DOCUMENT_LIST_FIELDS}`,{method:'PATCH',body:request.body,prefer:'return=representation',expectedSessionEpoch:editor.scope.epoch});
    const row=luEditRow(editor,rows,request.body);request.state='confirmed';
    if(!luEditSameScope(editor.scope))return;
    if(luEditAttempts.get(key)===request)luEditAttempts.delete(key);
    // Confirmed metadata belongs to the target; only this editor may render or close.
    luDocuments=luDocuments.map(old=>old.id===row.id?structuredClone(row):old);
    const current=luEditor;
    if(current?.scope&&luEditKey(current)===key){current.original=structuredClone(row);current.baseline=structuredClone(request.values)}
    // 정보가 저장됐다: 고른 파일은 창과 상관없이 뒤에서 바꾼다(그사이 창을 닫았거나 화면을 옮겼어도).
    if(replaceFile){if(editor.replaceFile===replaceFile)editor.replaceFile=null;luReplaceBehind(editor,replaceFile)}
    if(!luEditCurrent(editor))return;
    luRenderLibrary();
    if(replaceFile)luRenderEditFile();
    if(JSON.stringify(luEditDraft())===request.draft){st.textContent='수정했습니다.';st.className='status ok';luClose('libraryEditModal')}else luEditNotice(editor,'제출한 정보는 저장했습니다. 추가 입력은 남겨두었습니다.');
    // STAB-저장먼저닫기흔들림: 다른 화면(사업 보고 자료·검색 등)에 알린다. 자료실 목록은 방금 서버가 돌려준 줄로 이미 다시 그렸으므로
    // 자료실은 이 알림으로 다시 읽어 또 그리지 않는다(source) — 또 그리면 저장 직후 연 ⋯ 메뉴가 그 그리기에 닫혔다.
    if(luEditSameScope(editor.scope)&&editor.view===luEditView)window.dispatchEvent(new CustomEvent('kptu:documents-changed',{detail:{source:LU_EDIT_SOURCE}}));
  }catch(error){request.state=[401,403].includes(error?.status)?'rejected':'unknown';if(luEditSameScope(editor.scope)&&request.state==='rejected'&&luEditAttempts.get(key)===request)luEditAttempts.delete(key);luEditNotice(editor,request.state==='rejected'?'자료를 수정할 권한을 확인해 주세요. 입력은 유지했습니다.':'저장 결과를 확인하지 못했어요. 입력을 유지했어요.',request.state==='unknown')}
  finally{request.pending=false;request.finish();if(editor.request===request&&luEditCurrent(editor))button.disabled=false}
}
window.addEventListener('kptu:view-changed',()=>{luEditView++;if(luEditor)luClose('libraryEditModal')});
window.addEventListener('kptu:dialog-closed',event=>{if(event.detail?.modal?.id==='libraryEditModal'&&luEditor){luEditSequence++;luEditor=null}});
window.addEventListener('kptu:session-changed',()=>{if(luEditSameScope(luEditObservedScope))return;luEditObservedScope=null;luEditAttempts.clear();luEditSequence++;luEditor=null;luEditOriginal=null;luEditBaseline=null;luClose('libraryEditModal');luEditSelectors.forEach(key=>{const input=document.querySelector('#libraryEdit'+key);if(input)input.value=''})});
function luDeleteScope(){const rt=window.KPTURuntime;if(typeof rt?.api!=='function'||typeof rt.session?.read!=='function'||typeof rt.context?.read!=='function')return null;const scope=luEditScope(),session=rt.session.read();return scope&&typeof scope.owner==='string'&&scope.owner.trim()&&typeof scope.workspace==='string'&&scope.workspace.trim()&&typeof session?.access_token==='string'&&session.access_token.trim()?scope:null}
// TRASH-자료실자료 ③(이슈 3636): 자료 [삭제]는 묻지 않고 휴지통으로 — 줄은 누르는 순간 빠지고 '자료를 휴지통으로 옮겼어요 · 되돌리기', 서버는 뒤에서(library-trash.js → 공용 trash-actions.js).
// 전에는 서버에 되살리기 길이 없어 6초 기다렸다가 자료 행을 영구로 지웠다(LIB-바로지우기). 이제 되돌리기는 휴지통에서 꺼내기라 기다리지 않고, 놓쳐도 '휴지통 N'에서 되살린다.
// 서버가 거절하면 줄이 다시 보이고 '저장하지 못했어요 [다시 시도]'. 로그인·업무공간이 바뀐 뒤의 답은 화면에 반영하지 않는다(luSameScope). 넣는 중인 줄(luGone)은 목록을 다시 읽어도 보이지 않는다.
const luGone=new Set();
function luRestoreRows(rows){const have=new Set(luDocuments.map(d=>d.id));const back=rows.filter(d=>!have.has(d.id));if(back.length){luDocuments=[...luDocuments,...back].sort((a,b)=>String(b.document_date||'').localeCompare(String(a.document_date||''))||String(b.created_at||'').localeCompare(String(a.created_at||'')));}luRenderLibrary()}
function luSameScope(a){const b=luDeleteScope();return !!b&&['owner','workspace','epoch'].every(k=>a[k]===b[k])}
function luQueueDelete(ids){
  if(!luWrite())return;
  const scope=luDeleteScope();
  if(!scope){notify('로그인 세션을 확인하지 못했어요. 다시 로그인한 뒤 자료 목록을 먼저 확인해 주세요.',{error:true});return false}
  // 화면이 들고 있는 자료(같은 업무공간)만 지운다. 붙잡을 때의 사본을 고정해 뒤에 목록 값이 바뀌어도 보낼 ID는 그대로.
  const rows=ids.map(id=>luDocuments.find(d=>d.id===id)).filter(d=>d&&!luGone.has(d.id)&&!isPhotoSet(d)&&d.workspace_id===scope.workspace).map(d=>Object.freeze({...d}));
  if(!rows.length)return false;
  for(const d of rows)luGone.add(d.id); // 같은 자료를 두 번 보내지 않는다
  const release=()=>{for(const d of rows)luGone.delete(d.id)};
  const hide=()=>{
    for(const d of rows)luGone.add(d.id);
    if(!luSameScope(scope))return;
    luDocuments=luDocuments.filter(d=>!luGone.has(d.id));
    if(luPick.items){for(const d of rows)luPick.items.delete(d.id);if(!luPick.items.size)luPick.items=null}
    luRenderLibrary();
  };
  const show=list=>{const back=new Set(list);for(const id of back)luGone.delete(id);if(luSameScope(scope))luRestoreRows(rows.filter(d=>back.has(d.id)))};
  // 서버 일이 끝났거나 되돌린 뒤: 다른 화면(사업 보고 자료 등)과 이 화면이 같은 알림으로 목록을 다시 읽는다.
  const afterChange=async()=>{release();if(luSameScope(scope))window.dispatchEvent(new CustomEvent('kptu:documents-changed',{detail:{project_id:null,meeting_id:null}}))};
  void luTrashMod().then(m=>m.trashDocuments(rows.map(d=>d.id),{hide,show,afterChange,epoch:scope.epoch,isCurrent:()=>luSameScope(scope)}))
    .then(r=>{if(r?.status!=='moved')release()})
    .catch(()=>{release();notify('삭제하지 못했어요 · 잠시 뒤 다시',{error:true,record:false})});
  return true;
}
// '휴지통 N' 건수(서버 답, 화면 메모리만). null = 서버가 이 종류를 모름(DB 적용 전 — 줄 없음), '' = 못 읽음(건수 없이 줄만). 목록과 함께 읽어 한 번에 그린다(luLoadAll).
let luTrashN=null,luTrashReady=false;
async function luLoadTrashCount(){if(!luWorkspace||!luWrite())return;const r=await readTrashKind(DOCUMENT_TRASH_KIND).catch(()=>({state:TRASH_STATE.FAILED,rows:[]}));luTrashN=r.state===TRASH_STATE.READY?r.rows.length:r.state===TRASH_STATE.MISSING?null:''}
// 휴지통 창·지우기 길은 누를 때 부른다(첫 그림이 창 모양 파일을 기다리지 않게).
const luTrashClosed=()=>{void luLoadTrashCount().then(()=>luRenderLibrary())};
const luTrashMod=()=>import('./library-trash.js').then(m=>{if(!luTrashReady){luTrashReady=true;m.setLibraryTrashClosed(luTrashClosed)}return m});
const luTrashRowHtml=tree=>luTrashN===null||!luWrite()?'':ftTrashRowHtml({label:'휴지통',count:luTrashN===''?'':luTrashN,countLabel:luTrashN===''?'':`휴지통 자료 ${luTrashN}개`,tree,emptyKey:DOCUMENT_TRASH_KEY,attrs:{'data-lu-trash':'','aria-haspopup':'dialog'}});
const luTrashFail=()=>notify('휴지통을 불러오지 못했어요.',{error:true,record:false});
document.addEventListener('click',e=>{const b=e.target.closest?.('#libraryListCard [data-lu-trash]');if(!b)return;e.preventDefault();void luTrashMod().then(m=>m.openLibraryTrash({trigger:b})).catch(luTrashFail)});
// C15 우클릭 [휴지통 비우기]: 휴지통 창 모듈이 받는다 — 아직 부르지 않았으면 불러서 같은 요청을 다시 보낸다(저장한 글과 같음).
document.addEventListener('kptu:trash-empty',e=>{if(e.detail?.key!==DOCUMENT_TRASH_KEY||luTrashReady)return;void luTrashMod().then(()=>document.dispatchEvent(new CustomEvent('kptu:trash-empty',{detail:e.detail}))).catch(luTrashFail)});
function luDeleteDocument(id){if(typeof id!=='string'||!id.trim())return;luQueueDelete([id])}
// LIB-여러개삭제: [선택] → 자료 줄 왼쪽 네모 칸 → 위쪽 줄 '[전체] n개 골랐음 [삭제] [취소]'. 상태 주인은 luPick.items(null이면 선택 모드 아님, 화면 기억만).
// 삭제는 하나든 여럿이든 휴지통으로(luQueueDelete, 묻지 않고 [되돌리기]).
// NOTE-탐색기 후속 ⑦: 선택 상태 코드는 노트와 같은 공용 부품(select-mode.js). luPick.items(null = 선택 모드 아님)·luPick.anchor(Shift 시작 줄).
// 폰 뒤로가기(갤럭시 뒤로) = 선택 풀기(노트와 같은 규칙, 요청 2026-10-28). 옮기거나 지우는 중에는 풀지 않고 그대로 둔다.
const luPick=createSelectMode({layer:'library-select',canStart:luWrite,onBack:()=>luRenderLibrary(),canLeave:()=>!luSelBusy});let luSelBusy=false;
const luTreeNode=key=>{let found=null;const walk=list=>{for(const n of list||[]){if(found)return;if(n.key===key){found=n;return}walk(n.children)}};walk(luLastTree);return found};
const luVisibleIds=()=>[...new Set((luLastTree||[]).flatMap(nodeDocumentIds))];
// S69-69 LIB-사각형폴더: 고른 것 중 남길 것 = 보이는 자료 + 아직 있는 폴더(폴더 열쇠 'F:폴더 id', library-pick-folders.mjs).
const luPickKeep=()=>[...luVisibleIds(),...luFolders_.map(f=>folderPick(f.id))];
const luPickedFolderIds=()=>luPick.items?topPicked(luFolders_,splitPicks(luPick.items).folders):[];
// 고른 폴더 안 자료(분류·사업영역·담당조직 바꾸기처럼 폴더에 맞지 않는 일은 그 안 자료에 — 폴더 칸 네모 고르기와 같은 묶음).
// FOLDMOVE112: 자료 id들 가운데 폴더째 고른 폴더 아래에 든 것을 뺀다(그 자료는 폴더에 딸려 옮겨지고 지워진다).
const luLooseIds=(ids,fids)=>looseDocs(luFolders_,fids,ids,id=>luFolderItems.find(x=>x.document_id===id)?.folder_id||null);
const luPickedFolderDocIds=()=>luPickedFolderIds().flatMap(id=>nodeDocumentIds(luTreeNode('f:'+id)));
function luNodePick(n){if(!luPick.items)return '';const ids=nodeDocumentIds(n);if(!ids.length)return '';return `<input type="checkbox" class="lu-pick lu-pick-node" data-lu-pick-node="${luEsc(n.key)}" aria-label="${luEsc(n.label)} 안 자료 모두 선택"${allSelected(luPick.items,ids)?' checked':''}>`}
function luAfterRender(){
  // LIB-줄안이름바꾸기: 키보드로 이름을 바꾼 직후 3초 안에 목록이 다시 그려져 초점이 사라지면 같은 줄에 초점을 돌려준다(F2를 계속 쓸 수 있게).
  if(luKeepFocus){const a=document.activeElement;if(Date.now()>luKeepFocus.until||(a&&a!==document.body&&!(a.dataset?.luDocument===luKeepFocus.id)))luKeepFocus=null;else [...document.querySelectorAll('#documentList [data-lu-document]')].find(x=>x.dataset.luDocument===luKeepFocus.id)?.focus({preventScroll:true})}
  luPick.prune(luPickKeep());
  luSyncPicks();
}
// LIB-끄는중막대: 고르기 막대 단추 줄. 평소 = index.html의 단추들, 끄는 중 = '옮기는 중 N개' 글만(S70-64b: [✕] 없음, Esc·뒤로가기로 끝) — 단추는 막대에서 떼어 두었다가(숨김 아님) 끝나면 제자리에 다시 붙인다.
// 단추 누르기는 막대 하나에 건 위임 듣기라 떼었다 붙여도 그대로 동작한다.
let luDragNow=null,luParkedActs=null;
function luPaintSelectActs(barEl,dragging){
  const acts=barEl?.querySelector('.lu-select-acts');if(!acts)return;
  if(dragging&&!luParkedActs){luParkedActs=[...acts.children];for(const b of luParkedActs)b.remove()}
  else if(!dragging&&luParkedActs){acts.append(...luParkedActs);luParkedActs=null}
}
// UI-고르기막대(S69-85): 막대를 고친 뒤 한 줄 맞추기(공용 select-bar.js — 좁으면 아이콘만, 그래도 모자라면 ⋯로 접음).
function luSyncPicks(){luSyncPicksNow();const bar=document.querySelector('#librarySelectBar');bindSelectBarMenu(bar,{count:luBarCount,rows:luBarRows});fitSelectBar(bar)}
// PCM3(2026-12-09 사용자 결정, 대안 ①): 막대 [메뉴] = 고른 줄의 우클릭 메뉴(여러 개면 막대 동작만 — 공용 select-bar.js). 여기서는 '고른 줄'과 개수만.
// 고른 줄 = 목록의 자료 줄·폴더 머리 줄·탐색기·왼쪽 나무의 폴더 줄 이름 단추(우클릭이 받는 자리 — 두 곳이면 마지막으로 누른 쪽). 옮기는 중·끄는 중은 0개.
function luBarCount(){return luSelBusy||luDragNow?0:(luPick.items?.size||0)}
function luBarRows(){return [...document.querySelectorAll('#documentList .lu-row.lu-picked[data-lu-document],#documentList summary.lu-node-head.lu-folder-picked,#documentList [data-lu-pane-i] .ft-row.lu-folder-picked [data-lu-nav],#libraryFolderNav .ft-row.lu-folder-picked [data-lu-nav]')]}
function luSyncPicksNow(){
  const bar=document.querySelector('#librarySelectBar'),on=!!luPick.items;
  if(bar)bar.hidden=!on;
  // LIB-선택모드(08:29~08:30 ②): 들어갈 때 줄들이 한 번 아주 짧게(0.2초) 살짝 흔들리고 멈춤(계속 흔들지 않음, 움직임 줄이기면 없음),
  // 위 줄은 강조색 띠, 목록 칸 테두리는 연한 강조색(CSS .lu-selecting). 나올 때는 조용히 원래대로.
  const card=document.querySelector('#libraryListCard');
  if(card){const was=card.classList.contains('lu-selecting');card.classList.toggle('lu-selecting',on);
    if(on&&!was){card.classList.remove('lu-sel-enter');void card.offsetWidth;card.classList.add('lu-sel-enter')}else if(!on)card.classList.remove('lu-sel-enter')}
  const barEl=document.querySelector('#librarySelectBar');
  if(!on){luPaintSelectActs(barEl,false);for(const x of document.querySelectorAll('#documentList :is(.lu-picked,.lu-node-picked)'))x.classList.remove('lu-picked','lu-node-picked');return}
  // LIB-끄는중막대(S69, 사용자 11/24 16:17):
  // 끄는 동안·놓은 뒤 옮기는 동안(luDragNow, 폴더 부품이 알림)은 '옮기는 중 N개 · 취소'만 그린다. 끝나면 원래 막대. 그리는 곳은 여기 하나.
  const dragging=!!luDragNow;luPaintSelectActs(barEl,dragging);
  // S70-64b: 평소 개수('N개 선택됨')는 화면 읽기에만(kptu-sb-sr), 끄는 중·옮기는 중 글은 눈에 보이게.
  const countEl=document.querySelector('#librarySelectCount');countEl?.classList.toggle('kptu-sb-sr',!dragging&&!(luSelBusy&&countEl.textContent.startsWith('옮기는 중')));
  if(dragging){if(countEl)countEl.textContent=`옮기는 중 ${luDragNow.count}개`;return}
  const ids=luVisibleIds(),list=document.querySelector('#documentList');
  for(const c of list?.querySelectorAll('[data-lu-pick]')||[]){const ids=luTwinIds([c.dataset.luPick]);c.checked=ids.every(x=>luPick.items.has(x));c.indeterminate=ids.length>1&&!c.checked&&ids.some(x=>luPick.items.has(x));c.closest('.lu-row')?.classList.toggle('lu-picked',c.checked)}
  for(const c of list?.querySelectorAll('[data-lu-pick-node]')||[]){const key=c.dataset.luPickNode,whole=key.startsWith('f:')&&luPick.items.has(folderPick(key.slice(2))),nodeIds=nodeDocumentIds(luTreeNode(key));c.checked=whole||allSelected(luPick.items,nodeIds);c.indeterminate=!c.checked&&someSelected(luPick.items,nodeIds);c.parentElement?.classList.toggle('lu-node-picked',c.checked)}
  // S69-69: 폴더째 고른 폴더 줄(탐색기 칸·두 칸)은 고른 줄 표시(lu-folder-picked + aria-selected).
  // S69-84: 왼쪽 나무(#libraryFolderNav) 폴더 줄도 같은 표시(폴드·PC 꾹 누르기·선택 모드 누르기로 폴더째 고름).
  for(const el of document.querySelectorAll('#documentList details[data-lu-node] > summary,#documentList [data-lu-pane-i] .ft-row,#libraryFolderNav .ft-row')){const id=luMqFolderId(el),on=!!id&&luPick.items.has(folderPick(id));el.classList.toggle('lu-folder-picked',on);if(on)el.setAttribute('aria-selected','true');else el.removeAttribute('aria-selected')}
  const all=document.querySelector('#librarySelectAll'),count=document.querySelector('#librarySelectCount'),del=document.querySelector('#librarySelectDelete');
  if(all){paintSelectAll(all,allSelected(luPick.items,ids));all.disabled=luSelBusy||!ids.length} // S70-64: [전체 선택] 켜짐 = 네모 안 체크
  // 빠짐10: 고른 것 중 지금 줄로 보이지 않는 것(접힌 토글·'n건 더'·접힌 같은 글)이 있으면 '— 접힌 n개 포함'.
  if(count&&!luSelBusy){const seen=new Set([...(list?.querySelectorAll('[data-lu-document]')||[])].filter(x=>x.checkVisibility?.()!==false).map(x=>x.dataset.luDocument));const pk=splitPicks(luPick.items);let hidden=0;for(const id of pk.docs)if(!seen.has(id))hidden++;
    // UI-자료실파일모양(S69-85 ②, 살릴 것 5): '— 접힌 n개 포함' 같은 덧말은 개수 옆 작은 흐린 글씨(글은 그대로).
    const [head,...rest]=pickCountLabel(pk.folders.length,pk.docs.length,hidden).split(' — ');count.innerHTML=luEsc(head)+(rest.length?`<small class="kptu-sb-note"> — ${luEsc(rest.join(' — '))}</small>`:'')}
  if(del)del.disabled=luSelBusy||!luPick.items.size;
  for(const b of barEl.querySelectorAll('[data-lu-bulk],#librarySelectFolder'))b.disabled=luSelBusy||!luPick.items.size;
  const fb=barEl.querySelector('#librarySelectFolder');if(fb)fb.hidden=!luFoldersReady;
}
// SEARCH-선택옮기기 ⑤(10/28 10:44): 자료실 검색칸에 글자가 있고 걸러진 자료가 있으면 작은 [결과 n개 모두 고르기].
// 폴더·묶음과 상관없이 걸러진 자료 전부를 선택 모드로 고른다(접힌 폴더 안 것 포함). 그 뒤 옮기기·분류 바꾸기·지우기는 같은 선택 모드가 맡는다.
// S71-07 SEARCH-누른자리그대로(Q3): 단추는 맨 위 검색칸 옆(칸이 그만큼 좁아짐)이 아니라 본문 첫 줄 [폴더 ▾][분류 ▾] 끝에 둔다 — 치는 동안 칸 자리·크기가 그대로.
let luSearchPickIds=[];
function luSyncSearchPickAll(q,matches){
  const row=document.querySelector('#libraryView .lu-pick-row')||luTools;
  let button=row.querySelector('#luSearchPickAll');
  luSearchPickIds=q?matches.filter(d=>!d.photoset&&!isPhotoSet(d)).map(d=>d.id):[];
  if(!luSearchPickIds.length){button?.remove();return}
  if(!button){
    button=document.createElement('button');button.type='button';button.id='luSearchPickAll';button.className='secondary lu-search-pick-all';
    button.addEventListener('click',()=>{if(luSelBusy||!luSearchPickIds.length)return;luPick.stop();luPick.start([...luSearchPickIds]);luRenderLibrary()});
    row.append(button);
  }
  button.textContent=`결과 ${luSearchPickIds.length}개 모두 선택`;
}
function luSelStart(){if(luPick.active)return;luPick.start();luRenderLibrary()}
// LIB-맨위메뉴하나(빠짐9): 자료실 칸 맨 위 오른쪽 ⋯ 하나에 [새 폴더](폴더 묶기일 때)·[여러 개 고르기]·[모두 펴기·접기]를 모은다.
// 따로 떠 있던 '선택' 글자와 '모두 펴기' 글자는 이 메뉴로 합쳤다. 폴더마다 이름 바꾸기·지우기는 지금처럼 그 폴더 줄 우클릭·꾹 누르기.
let luTopMenu=null;
// 자료실 작은 메뉴(맨 위 ⋯·빈 자리 우클릭)의 글자 줄 하나 — 모양은 공용 메뉴 부품(anchored-menu.js)이 정한다.
// LIB-메뉴정리(S70-74, 사용자 11/26): 메뉴 줄은 글자만 — 클립 같은 그림은 단추에만 붙인다(docs/design/ui-words.md).
// 폴더를 통째로 고르는 줄은 '폴더째 업로드'(파일은 머리 [+] 자료 등록 창·빈 자리 메뉴 [파일 업로드]).
const LU_FOLDER_UPLOAD='폴더째 업로드';
const LU_DRIVE_OPEN='Drive에서 열기'; // LIB-경로줄없앰(2026-11-29): 지금 자리 드라이브 폴더를 새 창으로(폴더 안이면 위치 줄 끝 [드라이브 ↗]가 있어 메뉴에는 없음)
function luMenuRow(attrs,label){return `<button type="button" ${attrs}>${label}</button>`}
// 요청 3791 MU2-6(사용자 확정 12/08 '모두 ㅇ', 조사 나-4 '자료실 머리 ⋯ = 빈 자리 우클릭 하나로'): 맨 위 ⋯와 PC 빈 자리 우클릭은 **같은 메뉴 한 벌**이다.
// 항목 표·실행은 여기 한 곳(luScreenMenuHtml·luScreenAct)이고, 두 입구는 여는 자리(⋯ 아래 / 누른 자리)와 대상 폴더(지금 들어간 폴더 / 누른 칸의 폴더)만 다르다.
// 항목(있는 것만, 구분선 빼고 8줄 안쪽 — MN1): 새 노트 · 새 폴더 · 파일 업로드 · 폴더째 업로드 · 정돈 제안 · 모두 선택(한 칸 탐색기에 자료가 있을 때) ·
// 여러 개 선택/선택 끝내기 · 모두 펴기/접기(탐색기 아님) · Drive에서 열기(맨 위 경로 줄 대신, 열 주소가 있을 때). 옛 두 벌(⋯ 6줄·빈 자리 5줄)의 합집합.
function luScreenMenuHtml(){
  const folder=luFoldersReady&&luGroupBy==='folder';
  return (folder&&luNotes().canCreate()?luMenuRow('data-lu-top="note"',luNotes().newLabel):'')+(folder?luMenuRow('data-lu-top="folder"','새 폴더'):'')
    +luMenuRow('data-lu-top="add"','파일 업로드')
    +(folder&&luCanPickFolder()?luMenuRow('data-lu-top="folder-upload"',LU_FOLDER_UPLOAD):'') // S69-23: 탐색기 폴더째 올리기
    +(folder?luMenuRow('data-lu-top="tidy"',TIDY_LABEL):'')
    // S70-29(2026-11-25 사용자 '다 없애 1회용 기능'): [같은 내용 자료 정리]·[드라이브 폴더 맞추기]·[드라이브와 맞는지 보기]·[맨 위 파일 정리]는 한 번 정리라 지웠다.
    // S70-73(2026-11-26 사용자 "자동으로 들어오게해야지 메뉴 없애고"): [드라이브에서 가져오기]도 지웠다 — 자료실을 열 때 서버가 저절로 등록(luStartDriveAuto).
    // S69-28 LIB-한칸탐색기·S70-09(사용자 11/25 탐색기처럼): 한 칸 탐색기에 자료가 있으면 [모두 선택](지금 자리 자료 모두).
    +(luExplorerNow&&!luTwoActive()&&luExplorerFileIds().length?luMenuRow('data-lu-top="select-all"','모두 선택'):'')
    +(luPick.active?luMenuRow('data-lu-top="select-stop"','선택 끝내기'):luMenuRow('data-lu-top="select"','여러 개 선택'))
    +(luExplorerNow?'':luMenuRow(`data-lu-top="expand"${luExpandNow.count?'':' disabled'}`,luExpandNow.open?'모두 접기':'모두 펴기')) // S69-28: 탐색기 칸은 펼칠 묶음이 없다
    +(luDriveLine?.openUrl()?luMenuRow('data-lu-top="drive-open"',LU_DRIVE_OPEN):''); // LIB-경로줄없앰: 맨 위 경로 줄 대신 여기 하나
}
// 실행 한 곳. folder = 대상 폴더(⋯는 지금 들어간 폴더, 빈 자리는 누른 칸의 지금 폴더 — 자리 밖이면 맨 위).
function luScreenAct(act,trigger,folder){
  if(act==='drive-open'){openInDrive({driveUrl:luDriveLine?.openUrl()||''},{onError:luErrorNotice});return}
  if(act==='select-all'){const ids=luExplorerFileIds();if(ids.length&&!luSelBusy){luPick.stop();luPick.start(ids);luRenderLibrary()}return}
  if(act==='select')luSelStart();else if(act==='select-stop')luSelStop();else if(act==='expand')luExpandAll();
  else if(act==='note')void luNotes().create(folder||null,trigger);
  else if(act==='folder')luFolders().createIn(folder||null,trigger);
  else if(act==='folder-upload')luPickFolderUpload(folder||null,trigger);
  else if(act==='tidy')void luTidy().open(trigger,folder||null);
  else if(act==='add'){if(luOpenUploadWindow())luSetUploadFolder(folder||null);else notify('자료 업로드를 열지 못했어요.',{error:true})}
}
function luTopMenuOpen(trigger){
  if(!luWrite())return;
  luTopMenu||=createAnchoredMenu({id:'luTopMenu',className:'lu-folder-menu lu-top-menu',label:'업무 자료 메뉴',historyKey:'kptuLibraryTopMenu',key:()=>'top',render:luScreenMenuHtml,
    onAction:(b,active)=>luScreenAct(b.dataset.luTop,active.trigger,luInFolder||null)});
  luTopMenu.open(trigger);
}
// S55-08 LIB-우클릭메뉴 (2026-11-09 사용자 결정): PC(761px~) 폴더 보기에서 빈 자리(왼쪽 나무 빈 곳·'자료실 전체'·'폴더 밖' 줄, 오른쪽 목록의 어느 폴더도 아닌 바탕,
// 목록 상자 빈 곳)를 우클릭하면 누른 자리에 작은 메뉴 — 요청 3791 MU2-6부터 맨 위 ⋯와 같은 메뉴(luScreenMenuHtml). 새 폴더·올리기는 그 칸의 지금 폴더(자료실 전체·폴더 밖이면 맨 위).
// 왼쪽 나무 폴더 줄 우클릭은 그 폴더의 ⋯ 메뉴(오른쪽 폴더 줄과 같은 메뉴·같은 실행). 자료 줄·폴더 줄·글자 칸·링크·글 고른 상태·Shift는 지금처럼(공용 우클릭·브라우저 메뉴). 폰은 그대로.
let luAreaMenu=null;
let luAreaFolder=null;
function luAreaMenuOpen(owner,x,y,folder=luInFolder){if(!luWrite())return;luAreaFolder=folder||null;
  luAreaMenu||=createAnchoredMenu({id:'luAreaMenu',className:'lu-folder-menu lu-area-menu',label:'업무 자료 빈 자리 메뉴',historyKey:'kptuLibraryAreaMenu',key:()=>'area',
    render:luScreenMenuHtml,
    onClose:()=>document.querySelectorAll('#libraryListCard[aria-expanded],#libraryFolderNav[aria-expanded],#documentList[aria-expanded]').forEach(el=>el.removeAttribute('aria-expanded')),
    onAction:(b,active)=>luScreenAct(b.dataset.luTop,active.trigger,luAreaFolder)});
  luCloseMenu(()=>luAreaMenu.open(owner,{at:{x,y}}));
}
// S70-09: 위치 줄(#libraryPath)의 빈 곳·지금 폴더 이름도 지금 자리 빈 자리 메뉴(위치 줄 단추 ‹·위 단계는 단추라 브라우저 메뉴 그대로).
const LU_CTX_SKIP='input,textarea,select,[contenteditable],a[href],.lu-row,summary,.lu-node,#librarySelectBar,#libraryFolderStatusLine';
// UI-PC줄⋯없앰(S73-137, 기준표 C11): 마우스 기기는 자료 줄·나무 폴더 머리 줄에 ⋯를 그리지 않는다(input-kind.mjs) — 그 줄의 우클릭·Shift+F10·메뉴 키가
// ⋯와 같은 메뉴(자료 줄 = luOpenMenu, 폴더 머리 = 폴더 메뉴)를 누른 자리에 연다. ⋯가 있는 줄(손가락 기기)은 공용 우클릭(context-menu.js)이 그 ⋯를 누른다.
// 앞에 붙여(목록 칸) 다른 우클릭(빈 자리 메뉴·폴더 칸)보다 먼저 본다. 입력칸·링크 위는 브라우저 메뉴 그대로(appMenuPoint).
function luOnRowContext(e){
  if(e.defaultPrevented||luSelBusy||luRenameBusy)return;
  const t=e.target;if(!(t instanceof Element)||t.closest('a[href],[data-lu-expand]'))return;
  const row=t.closest('#documentList .lu-row[data-lu-document],#documentList .lu-row[data-lu-note]'),head=!row&&t.closest('#documentList summary.lu-node-head[data-lu-head-menu]'),own=row||head;
  if(!own||own.querySelector(row?'[data-lu-menu]':'[data-lu-node-menu]'))return;
  const at=appMenuPoint(e,own,{rowOnly:true});if(!at)return;
  e.preventDefault();
  if(head){luCloseMenu(()=>luFolders().openAt(own,at.x,at.y));return}
  own.setAttribute('aria-controls','luMorePanel');window.KPTUContextMenu?.pinAt?.(own,at.x,at.y);luOpenMenu(own);
}
function luOnCardContext(e){
  if(e.defaultPrevented||e.shiftKey||e.ctrlKey||e.altKey||e.metaKey||e.pointerType==='touch'||!LU_SPLIT?.matches||!(LU_FINE?.matches||mouseOnly()||isBarMenuEvent(e)))return; // PCM3: 막대 [메뉴]가 보낸 우클릭은 손가락 기기에서도 그 폴더 메뉴
  if(!luWrite()||luGroupBy!=='folder'||!luFoldersReady)return;
  const t=e.target;if(!(t instanceof Element))return;
  const sel=window.getSelection?.();if(sel&&!sel.isCollapsed&&sel.toString().trim())return;
  const navRow=t.closest('#libraryFolderNav .ft-row, #documentList [data-lu-pane-i] .ft-row'),navBtn=navRow?.querySelector('[data-lu-nav]');
  const id=navBtn?.dataset.luNav||'';
  if(navBtn&&id&&id!==OUT_KEY){if(!luFolders_.some(f=>f.id===id))return;e.preventDefault();luCloseMenu(()=>luFolders().openAt(navBtn,e.clientX,e.clientY));return}
  if(!navRow&&(t.closest(LU_CTX_SKIP)||t.closest('button')))return;
  e.preventDefault();
  // LIB-두칸보기: 두 칸이면 [새 폴더]는 누른 칸의 지금 폴더 안.
  luAreaMenuOpen(t.closest('[data-lu-pane-i]')||t.closest('#libraryFolderNav')||t.closest('#documentList')||t.closest('#libraryListCard'),e.clientX,e.clientY,luTwoActive()?luTwo.folderAt(t):luInFolder);
}
// S70-09 LIB-PC우클릭: 목록 상자 밖 자료실 화면 빈 곳(목록 상자 아래 남는 자리·상자 사이 틈)도 같은 빈 자리 메뉴. 전에는 상자 안에서만 받아
// 목록이 짧으면 그 아래 넓은 빈 곳에서 크롬 메뉴가 떴다. 자료실 화면 폭 안·화면 위쪽 끝 아래의 바탕(화면 칸 자신·그 바깥 틀)만 받는다 —
// 옆 메뉴·위 막대·창·카드·단추·입력칸은 그대로(공용 우클릭·브라우저 메뉴). 두 칸이면 누른 가로 자리의 칸(그 칸의 지금 폴더).
const LU_PAGE_BLANK='.shell,main,#appView,body';
function luOnPageContext(e){
  if(e.defaultPrevented||e.shiftKey||e.ctrlKey||e.altKey||e.metaKey||e.pointerType==='touch'||!LU_SPLIT?.matches||!LU_FINE?.matches)return;
  if(!luWrite()||window.KPTURouter?.current!=='library'||luGroupBy!=='folder'||!luFoldersReady)return;
  const t=e.target,view=document.querySelector('#libraryView'),card=document.querySelector('#libraryListCard');
  if(!(t instanceof Element)||!view||!card||!view.checkVisibility?.())return;
  if(!(t===view||(!view.contains(t)&&t.matches(LU_PAGE_BLANK))))return;
  const r=view.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top)return;
  const sel=window.getSelection?.();if(sel&&!sel.isCollapsed&&sel.toString().trim())return;
  e.preventDefault();
  const pane=luTwoActive()?[...card.querySelectorAll('[data-lu-pane-i]')].find(p=>{const b=p.getBoundingClientRect();return e.clientX>=b.left&&e.clientX<=b.right}):null;
  luAreaMenuOpen(pane||card,e.clientX,e.clientY,luTwoActive()?luTwo.folderAt(pane||card):luInFolder);
}
// 모듈은 한 번만 실린다 — 화면 판정(자료실·폴더 보기)은 위 함수가 누를 때마다 한다.
document.addEventListener('contextmenu',luOnPageContext);
// S69-74: 자료실 메뉴(줄 ⋯·폴더·맨 위·빈 자리·일괄)는 닫을 때 제 기록 한 칸을 history.back()으로 뺀다. 그 뒤로가기가 오기 전에
// 선택 모드 겹을 닫으면(⋯ Esc 바로 뒤 Esc·[취소]) 라우터는 아직 메뉴 칸에 서 있다고 보고 두 칸을 더 물러나, 둘이 겹쳐 자료실 밖(앞 화면)까지 갔다.
// 그래서 메뉴의 뒤로가기가 도착한 뒤에 선택 모드를 끈다(기다릴 것이 없으면 바로).
function luMenuBackPending(){return [luMenuClosing,luFolderUi?.menuClosing,luTopMenu?.closing,luAreaMenu?.closing,luBulkUi?.closing].filter(Boolean)}
function luSelStop(){if(!luPick.active||luSelBusy)return;const wait=luMenuBackPending();if(wait.length){Promise.all(wait).then(luSelStop);return}luPick.stop();luRenderLibrary()}
// 메뉴 맨 위 [선택]: 선택 모드를 켜고 그 자료를 고른 채로(최근 올린 파일 칸에서 눌러도 아래 목록과 한 선택 모드).
function luSelStartWith(id){if(luSelBusy||!luDocuments.some(d=>d.id===id))return;luPick.start([id],id);luRenderLibrary()}
// Esc = 선택 모드 풀기(열린 메뉴·창이 Esc를 먼저 가져가면 그쪽이 닫힌다).
// STD-Esc풀기(S71-45): 문서 전체 Esc = 고른 것 모두 풀기 — [파일]·노트와 같은 공용 bindEscClear 하나(글 쓰는 칸·창·열린 메뉴가 먼저).
let luSelEscBound=false;
function luBindSelEscape(){if(luSelEscBound)return;luSelEscBound=true;bindEscClear(()=>{if(!luPick.items)return false;luSelStop();return true},{
  active:()=>!!luPick.items&&!luSelBusy&&window.KPTURouter?.current==='library',
  blocked:()=>!!(luActiveMenu||luFolderUi?.moveOpen||luBulkUi?.active)||[...document.querySelectorAll('.modal,[role="dialog"]')].some(el=>!el.classList.contains('hidden')&&el.checkVisibility?.())})}
function luPickToggle(ids){luPick.toggle(luTwinIds(ids),{anchor:false});luSyncPicks()}
// S69(사용자 11/24): 폴더 칸·폴더 줄 누르기 — 안의 자료가 하나라도 골라져 있으면(✓ 또는 '−' 일부) 그 폴더 안 것을 모두 풀고,
// 하나도 없으면 모두 고른다(윈도우·구글 드라이브처럼 '일부' → 해제). 고른 수·'접힌 n개 포함'은 같은 상태(luPick.items)에서 luSyncPicks가 다시 센다.
function luPickNode(key){
  // S69-69: 사각형으로 폴더째 고른 폴더를 누르면 폴더째 풀린다(그 안 자료도 함께).
  if(key.startsWith('f:')&&luPick.items?.has(folderPick(key.slice(2)))){const next=new Set(luPick.items);next.delete(folderPick(key.slice(2)));for(const id of luTwinIds(nodeDocumentIds(luTreeNode(key))))next.delete(id);luPick.items=next;luSyncPicks();return}
  const ids=luTwinIds(nodeDocumentIds(luTreeNode(key)));
  // FOLDMOVE112(2026-12-15 사용자 "폴더를 옮기면 안에 파일이 따라가야 하는데 못 따라가고 파일이 폴더 밖으로 튕겨나옴"): 폴더 머리 고르기 = 폴더째(열쇠 'F:폴더 id')
  //  + 그 안 자료(표시·개수). 원인(사실): 전에는 안 자료만 골라서 [폴더로 옮기기]가 자료만 받는 곳으로 옮겼고, 폴더는 제자리에 남았다(하위 폴더 안 자료까지 빠져나옴).
  //  왼쪽 나무·두 칸 칸 폴더 줄(.ft-row)과 사각형 고르기는 이미 폴더째였다 — 이제 폴더를 고르는 길이 모두 같다. 일부만 고른 폴더('−')는 그대로 모두 풀기(S1).
  if(key.startsWith('f:')&&luFolders_.some(f=>f.id===key.slice(2))&&ids.length){const next=new Set(luPick.items);
    if(ids.some(id=>next.has(id))){for(const id of ids)next.delete(id)}else{next.add(folderPick(key.slice(2)));for(const id of ids)next.add(id)}
    luPick.items=next;luSyncPicks();return}
  // S70-08: 안에 자료가 없는 폴더는 폴더째 더하기/빼기(S69-89 '안에 자료가 없는 폴더 줄은 폴더째'와 같은 규칙 — 전에는 앞 네모가 있으면 아무 일도 없었다).
  if(!ids.length){if(key.startsWith('f:')&&luFolders_.some(f=>f.id===key.slice(2))){luPick.toggle([folderPick(key.slice(2))]);if(!luPick.size){luPick.stop();luRenderLibrary();return}}luSyncPicks();return}
  const next=new Set(luPick.items);
  if(ids.some(id=>next.has(id)))for(const id of ids)next.delete(id);else for(const id of ids)next.add(id);
  luPick.items=next;luSyncPicks();
}
// PC: Ctrl/Cmd+클릭 = 그 줄만 더하고 빼기(선택 모드가 아니면 켜면서), Shift+클릭 = 마지막으로 고른 줄부터 이 줄까지 보이는 줄을 모두 더하기.
function luPickAt(e,id){
  if(e.shiftKey&&luPick.anchor!=null){
    const order=[...document.querySelectorAll('#documentList [data-lu-document]')].filter(x=>x.checkVisibility?.()!==false).map(x=>x.dataset.luDocument);
    luPick.range(order,id);const extra=luTwinIds(order).filter(x=>!order.includes(x)&&!luPick.items.has(x)&&luPick.items.has(luTwins.get(x)?.primary));if(extra.length)luPick.toggle(extra,{anchor:false});luSyncPicks();return;
  }
  const ids=luTwinIds([id]);if(ids.length>1){luPick.toggle(ids,{anchor:false});luPick.anchor=id}else luPick.toggle([id]);luSyncPicks();
}
// S69-84: 왼쪽 나무·두 칸 칸의 폴더 줄 ⋯ = 그 폴더 메뉴(PC 우클릭과 같은 메뉴·같은 실행). 손가락 기기는 꾹 누르기가 고르기라 메뉴는 ⋯로만(P4).
function luOnNavMore(e){const b=e.target.closest?.('[data-lu-nav-more]');if(!b)return;e.preventDefault();e.stopPropagation();luCloseMenu(()=>luFolders().open(b))}
// S69-84: 선택 모드에서 손가락으로 왼쪽 나무·두 칸 칸의 폴더 줄 누르기 = 그 폴더째 더하기/빼기(들어가기·펼치기 없음 — 폰 나무와 같은 규칙).
// 마우스 누르기는 그대로 들어가기·펼치기(마우스 고르기는 Ctrl·Shift·사각형). ⋯·펼침 아이콘은 그대로. 목록 상자(나무 + 목록) 캡처 단계에서 먼저 받는다.
// S70-08(기준표 S3 'Ctrl+클릭 = 하나씩 더하거나 빼기, 폴더 줄 포함'): PC 마우스 Ctrl(⌘)+클릭도 같은 폴더째 더하기/빼기(고르기 중이 아니어도 켜면서).
// 원인(사실): 손가락만 받아서 두 칸 칸·왼쪽 나무 폴더 줄은 Ctrl+클릭해도 고른 것이 바뀌지 않았다(상자로 고른 뒤 하나 빼기가 안 됨).
function luOnNavPickClick(e){
  const ctrl=(e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&!!LU_FINE?.matches;
  if(!ctrl&&(!luPick.items||(e.pointerType!=='touch'&&e.pointerType!=='pen')))return;
  const t=e.target,navRow=t.closest?.('#libraryFolderNav .ft-row,#documentList [data-lu-pane-i] .ft-row');
  if(!navRow||t.closest('[data-lu-node-menu],[data-lu-nav-more],[data-lu-nav-tog],.ft-dots,.ft-tog,input'))return;
  const id=luMqFolderId(navRow);if(!id)return;
  e.stopPropagation();e.preventDefault();if(luSelBusy)return;
  if(!luPick.items){luSelStart();luPick.toggle([folderPick(id)]);luRenderLibrary();return}
  luPick.toggle([folderPick(id)]);if(!luPick.size)luPick.stop();luRenderLibrary();
}
// 목록 안 클릭·키보드: 선택 모드에서는 줄을 눌러도 자료를 열지 않고 고르기만 한다(캡처 단계에서 먼저 처리).
function luOnPickClick(e){
  if(e.target.closest?.('[data-lu-twin]'))return; // 빠짐10: [원본 n]은 펼치기만(고르기·열기 없음)
  if(!luPick.items){
    if(!(e.ctrlKey||e.metaKey||e.shiftKey)||!LU_FINE?.matches)return;
    const row=e.target.closest?.('[data-lu-document]');if(!row||e.target.closest('button,input,a,[contenteditable]'))return;
    e.stopPropagation();e.preventDefault();luSelStart();luPickAt(e,row.dataset.luDocument);return;
  }
  const t=e.target;
  const node=t.closest?.('[data-lu-pick-node]');
  if(node){e.stopPropagation();if(!luSelBusy)luPickNode(node.dataset.luPickNode);else luSyncPicks();return}
  // S69: 탐색기 칸의 0단 폴더 줄(data-lu-enter)은 고르는 중에 줄 본문을 눌러도 폴더 칸과 같이 고르기·풀기(펼치기·들어가기 없음 — 들어가기는 왼쪽 나무).
  // S69-89 UI-고르기모드통일(사용자 11/25): 폰 나무·거르기 나무의
  //  모든 폴더 머리 줄도 같다 — 이름·그림·빈 곳 어디를 눌러도 앞 네모와 같은 고르기·풀기, 펼치기·접기 없음(⋯만 예외). 안에 자료가 없는 폴더 줄은 폴더째(왼쪽 나무 줄과 같은 열쇠).
  const head=t.closest?.('#documentList details[data-lu-node] > summary');
  if(head&&!t.closest('[data-lu-node-menu],button,a,input:not(.lu-pick)')){e.stopPropagation();e.preventDefault();if(luSelBusy)return;const key=head.parentElement.dataset.luNode;
    if(head.querySelector('[data-lu-pick-node]'))luPickNode(key);else if(key.startsWith('f:')&&luFolders_.some(f=>f.id===key.slice(2))){luPick.toggle([folderPick(key.slice(2))]);luSyncPicks()}return}
  const pick=t.closest?.('[data-lu-pick]');
  if(pick){e.stopPropagation();if(!luSelBusy)luPickAt(e,pick.dataset.luPick);else luSyncPicks();return}
  const row=t.closest?.('[data-lu-document]');
  if(row&&!t.closest('[data-lu-menu]')){e.stopPropagation();e.preventDefault();if(!luSelBusy)luPickAt(e,row.dataset.luDocument)}
}
// S69 LONGPRESS-선택(2026-11-24 사용자 "꾹 누르면 선택이 활성화 … 우클릭 메뉴는 옆에 점점점으로"): 폰에서 줄을 꾹 눌렀다 움직이지 않고 떼면
// 선택 모드를 켜고 그 줄을 고른다(이미 선택 모드면 더하기, 풀지 않음 — 공용 규칙 select-mode.js holdPick). 폴더 줄은 그 폴더 안 자료 모두(폴더 칸 네모와 같은 묶음),
// 사진 묶음 줄은 묶음 안 사진 모두. 메뉴는 줄 오른쪽 ⋯로만. 상태 주인은 그대로 luPick.
function luHoldIds(ids){
  if(!luWrite()||luSelBusy||luRenameBusy)return false;
  const was=!!luPick.items;
  if(luActiveMenu)luCloseMenu();
  luPick.hold(ids);
  if(was)luSyncPicks();else luRenderLibrary();
  return true;
}
function luRowHold(el){
  // S69-84 목록 엔진 통일 ①(사용자 11/24 23:57): 왼쪽 나무·두 칸 칸의 폴더 줄(.ft-row)은
  // 폴더째 고른다(열쇠 'F:폴더 id' — 사각형 고르기 luMqKey와 같음). '자료실 전체'·'폴더 밖' 줄은 폴더가 아니라 고르지 않는다.
  if(el.matches?.('.ft-row')){const id=luMqFolderId(el);return id?luHoldIds([folderPick(id)]):false}
  // S70-08: 안에 자료가 없는 폴더 머리는 폴더째(누르기 S69-89와 같은 규칙 — 전에는 0개가 골라져 꾹 눌러 고르기가 시작되지 않았다).
  // FOLDMOVE112: 진짜 폴더 머리는 자료가 있어도 폴더째(+ 안 자료 표시) — 누르기(luPickNode)와 같은 규칙. 사업영역·분류·월 묶음 머리는 그대로 안 자료만.
  if(el.matches?.('summary')){const key=el.parentElement?.dataset.luNode;if(!key)return false;const ids=nodeDocumentIds(luTreeNode(key));if(key.startsWith('f:')&&luFolders_.some(f=>f.id===key.slice(2)))return luHoldIds([folderPick(key.slice(2)),...luTwinIds(ids)]);return luHoldIds(ids)}
  const set=el.dataset?.luPhotoset;if(set)return luHoldIds(luPhotoSetMembers(set).map(d=>d.id));
  const id=el.dataset?.luDocument;if(!id||!luDocuments.some(d=>d.id===id))return false;
  return luHoldIds(luTwinIds([id]));
}
// S69-14: 폰에서 폴더 안 사진 작은 그림을 꾹 누르면 그 사진이 골라진 채로 선택 모드(이미 선택 모드면 더하기 — 줄과 같은 규칙). ⋯는 그대로 메뉴.
function luTileLongPress(tile,e){
  if(luSelBusy||luRenameBusy||luActiveMenu||e.target.closest?.('[data-lu-menu]'))return false;
  const id=tile.querySelector('[data-lu-document]')?.dataset.luDocument;if(!id||!luDocuments.some(d=>d.id===id))return false;
  return luHoldIds(luTwinIds([id]));
}
function luOnPickKey(e){if(!luPick.items||(e.key!=='Enter'&&e.key!==' ')||!e.target.matches?.('[data-lu-document]'))return;e.stopPropagation();e.preventDefault();if(!luSelBusy)luPickToggle([e.target.dataset.luDocument])}
// LIB-폴더탐색기 ③: 일괄 수정. [프로젝트|담당조직|종류 바꾸기]는 작은 목록을 열고, 고르면 고른 자료 모두에 같은 서버 길(자료 정보 수정과 같은 PATCH)로 차례로 적용한다.
// 바꾼 칸은 칸별 기록 'user'로 남아 AI 자동 정리가 되돌리지 않고, 끝나면 '… 바꿨어요 · 되돌리기'(그 사이 또 바뀐 자료는 건드리지 않음).
let luBulkEd=null,luBulkUi=null;
// 일괄 바꾸기 규칙(library-bulk.js)은 첫 화면에 쓰지 않아 처음 누를 때 받는다. 못 받으면 다음에 누를 때 다시 받는다.
let luBulkKit=null,luBulkAsked=null;
const luLoadBulk=()=>luBulkAsked??=import('./library-bulk.js').then(m=>luBulkKit=m,()=>{luBulkAsked=null;luFolderStatus('바꾸기 메뉴를 열지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.',true);return null});
let luBulkTarget=null;
const luSelectedDocs=()=>luPick.items?[...luPick.items].map(id=>luDocuments.find(d=>d.id===id)).filter(Boolean):[];
const luBulkDocs=()=>{if(luBulkTarget)return luBulkTarget.map(id=>luDocuments.find(d=>d.id===id)).filter(Boolean);const own=luSelectedDocs(),seen=new Set(own.map(d=>d.id));return [...own,...luPickedFolderDocIds().filter(id=>!seen.has(id)&&seen.add(id)).map(id=>luDocuments.find(d=>d.id===id)).filter(Boolean)]};
// 자료 메뉴의 [분류 바꾸기 ›]: 메뉴를 열었던 자리(⋯·우클릭·꾹 누른 줄)에 분류 목록을 연다. 선택 모드면 고른 것 모두.
async function luOpenCategoryFor(id,anchor){
  if(!luWrite()||!await luLoadBulk())return;
  if(luSelBusy||!luDocuments.some(d=>d.id===id))return;
  luBulkTarget=luPick.items&&luPick.items.has(id)?null:[id];
  const at=anchor?.isConnected?anchor:[...document.querySelectorAll('#documentList [data-lu-menu]')].find(x=>x.dataset.luMenu===id)||[...document.querySelectorAll('#documentList .lu-row[data-lu-document]')].find(x=>x.dataset.luDocument===id);
  if(!at){luBulkTarget=null;return}
  luBulkMenu().open(at);
}
function luBulk(){
  if(!luBulkEd)luBulkEd=luBulkKit.createBulkEditor({api:luApi,scope:luDeleteScope,docs:()=>luDocuments,replaceRow:row=>{luDocuments=luDocuments.map(old=>old.id===row.id?structuredClone(row):old)},isCurrent:()=>window.KPTURouter?.current==='library',onProgress:({index,total})=>{const c=document.querySelector('#librarySelectCount');if(c)c.textContent=`바꾸는 중 ${index}/${total}`}});
  return luBulkEd;
}
function luBulkMenu(){
  if(luBulkUi)return luBulkUi;
  luBulkUi=createAnchoredMenu({id:'luBulkMenu',className:'lu-folder-menu lu-bulk-menu',label:'선택한 자료 일괄 바꾸기',historyKey:'kptuLibraryBulkMenu',key:t=>t.dataset.luBulk||'category',onClose:()=>{luBulkTarget=null},
    render:kind=>{
      const cur=luBulkKit.commonValue(luBulkDocs(),kind);
      return luBulkKit.bulkChoices(kind,{projects:luProjectRows(),organizations:kind==='organization'?luBulkOrganizations(cur):[],categories:orderedDocumentCategories()}).map(c=>`<button type="button" data-lu-bulk-value="${luEsc(c.value)}"${cur!==undefined&&(cur??'')===c.value?' aria-current="true"':''}${c.depth?` style="--lu-depth:${Number(c.depth)||0}"`:''}>${luEsc(c.label)}${cur!==undefined&&(cur??'')===c.value?'<span class="lu-menu-key" aria-hidden="true">✓</span>':''}</button>`).join('')||'<button type="button" disabled>선택할 수 있는 값이 없어요</button>';
    },
    onAction:(button,active)=>{if(button.disabled)return;const ids=luBulkTarget;void luBulkApply(active.id,button.dataset.luBulkValue??'',ids)}});
  return luBulkUi;
}
async function luOpenBulkMenu(button){
  if(!await luLoadBulk()||!luPick.items||!button.isConnected)return;
  if(button.dataset.luBulk==='organization'&&!luOrganizations){await luLoadOrganizations();if(!luPick.items)return}
  // S52-01 ③c: 사업영역·담당조직은 공용 고르기 창(하나만, 맨 위 '사업영역 없음'·'담당조직 없음'). 고른 자료가 모두 같은 값이면 그 줄이 눌린 채.
  // 고르면 지금과 같은 일괄 바꾸기(luBulkApply). 분류는 그대로 작은 메뉴.
  const kind=button.dataset.luBulk;
  if(kind==='project'||kind==='organization'){
    const cur=luBulkKit.commonValue(luBulkDocs(),kind),used=await usedKeysNow().catch(()=>[]),prefix=kind==='project'?'p:':'o:';
    if(!luPick.items||!button.isConnected)return;
    const groups=kind==='organization'?orderedOrgGroups(window.KPTUOrganizationOrder?.groups?window.KPTUOrganizationOrder.groups(luBulkOrganizations(cur)):[luBulkOrganizations(cur)]):[];
    // S61-52(CALL-상대표시정리 ④): 담당조직 창 맨 아래 [직접 쓰기] — 다른 조직 고르기 창과 같은 부품·같은 만들기 경로(feed-link.js orgWriteInFor).
    // 새 조직은 자료실 조직 목록·내 담당 목록에 더하고 그 조직으로 일괄 바꾼다.
    const create=kind==='organization'?(await import('./feed-link.js')).orgWriteInFor({orgs:()=>luOrganizations,onOrg:org=>{if(!luMyOrganizations.some(o=>o.id===org.id))luMyOrganizations=[...luMyOrganizations,org]}}):null;
    if(!luPick.items||!button.isConnected)return;
    await openAreaOrgPicker({kind:kind==='project'?'area':'org',trigger:button,used,multi:false,none:luBulkKit.BULK_FIELDS[kind].none,title:luBulkKit.BULK_FIELDS[kind].label+' 바꾸기',create,
      areas:kind==='project'?catalogAreas(luCatalog()?.tree||[]):[],orgGroups:groups,selected:cur?[prefix+cur]:[],
      onCommit:keys=>{const k=[...keys][0]||'';if(!luPick.items)return;void luBulkApply(kind,k.startsWith(prefix)?k.slice(2):'')}});
    return;
  }
  luBulkMenu().open(button);
}
async function luBulkApply(kind,value,only=null){
  if(!await luLoadBulk())return;const {BULK_FIELDS,bulkResultText}=luBulkKit;
  const pool=only||(luPick.items?[...luPick.items]:[]);
  if(luSelBusy||!pool.length||!BULK_FIELDS[kind])return;
  if(kind==='project'&&!luIsSelectableProject(value)){luFolderStatus(word('선택한 사업영역을 더 이상 사용할 수 없어요. 목록을 다시 열어 주세요.'),true);return}
  if(!luDeleteScope()){luFolderStatus('로그인 세션을 확인하지 못했어요. 다시 로그인한 뒤 시도해 주세요.',true);return}
  const ids=pool.filter(id=>luDocuments.some(d=>d.id===id)),label=BULK_FIELDS[kind].label;
  if(!ids.length)return;
  luSelBusy=true;luSyncPicks();
  let r=null;
  try{r=await luBulk().apply(ids,kind,value)}catch{r=null}finally{luSelBusy=false}
  if(window.KPTURouter?.current!=='library')return;
  if(!r||r.error){luSyncPicks();luFolderStatus('바꾸지 못했어요. 로그인 상태를 확인한 뒤 다시 시도해 주세요.',true);return}
  luAfterBulk(ids,[...r.failed,...r.skipped],!only);
  if(r.changed)window.dispatchEvent(new CustomEvent('kptu:documents-changed'));
  const bad=r.failed.length+r.skipped.length;
  luRenameNotice(bulkResultText({label,changed:r.changed,same:r.same,failed:r.failed.length,skipped:r.skipped.length}),{error:bad>0,undo:r.changed?async()=>{
    const u=await luBulk().undo(r.before,kind,value);
    if(window.KPTURouter?.current!=='library')return;
    luRenderLibrary();window.dispatchEvent(new CustomEvent('kptu:documents-changed'));
    luFolderStatus(u?.error?'되돌리지 못했어요.':u.kept?`${u.back}개를 되돌렸고 ${u.kept}개는 그 사이 바뀌어 그대로 뒀어요.`:`${u.back}개를 되돌렸어요.`,!!u?.error);
  }:null});
}
// LIB-후속1 ③: 일괄 작업(옮기기·분류 바꾸기)이 끝나면 선택 모드는 저절로 풀고, 실패한 것만 고른 채로 남긴다. 바뀐 줄은 잠깐 강조색으로 반짝.
function luAfterBulk(ids,failed,fromSelection=true){
  const bad=new Set((failed||[]).map(x=>typeof x==='string'?x:x?.id).filter(Boolean));
  if(fromSelection&&luPick.items){luPick.items=bad.size?new Set([...bad]):null}
  luRenderLibrary();
  const ok=new Set(ids.filter(id=>!bad.has(id)));if(!ok.size)return;
  for(const row of document.querySelectorAll('#documentList .lu-row[data-lu-document]'))if(ok.has(row.dataset.luDocument)){row.classList.remove('lu-flash');void row.offsetWidth;row.classList.add('lu-flash')}
}
function luSelAll(){if(!luPick.items||luSelBusy)return;luPickToggle(luVisibleIds())}
// S70 LIB-묶음삭제: 여러 개 삭제는 한 번 확인한다('N개를 삭제할까요?' + 드라이브에서 가져온 원본은 그대로 둔다는 한 줄). 하나 삭제는 지금처럼 바로.
async function luSelDelete(anchor=document.querySelector('#librarySelectDelete')){
  if(!luPick.items||luSelBusy||!luPick.items.size)return;
  const shown=luVisibleIds(),at=new Map(shown.map((id,i)=>[id,i])),have=new Map(luDocuments.map(d=>[d.id,d]));
  // S69-69 LIB-사각형폴더: 폴더째 고른 폴더는 폴더째 휴지통으로(폴더 하나 [폴더 삭제]와 같은 길 — 안의 자료는 폴더와 함께 숨고 휴지통에서 되살린다).
  const fids=luPickedFolderIds();
  // FOLDMOVE112: 폴더째 고른 폴더 안 자료는 폴더와 함께 휴지통으로 간다 — 따로 지우지 않는다(따로 지우면 폴더를 되살려도 그 자료는 돌아오지 않았다).
  const ids=luLooseIds([...luPick.items].filter(id=>have.has(id)),fids).sort((a,b)=>(at.get(a)??1e9)-(at.get(b)??1e9));// 화면에 보이는 차례로
  if(!ids.length&&!fids.length)return;
  // K1 한 규칙(I-6, select-keys.js confirmDelete): 자료는 줄이 바로 빠지고 휴지통 + '· 되돌리기'(luQueueDelete), 폴더는 휴지통 + '· 되돌리기'(trashFolders) —
  // 둘 다 [되돌리기]가 있으니 여럿·폴더여도 묻지 않는다(되돌리기가 없어지면 아래 확인 창이 다시 나온다).
  const ok=await confirmDelete({undo:true,ask:()=>{
    const what=fids.length?[`폴더 ${fids.length}개`,ids.length?`자료 ${ids.length}개`:''].filter(Boolean).join('·'):`${ids.length}개`;
    const note=[fids.length?'폴더는 안의 것과 함께 휴지통으로 가요(휴지통에서 되살릴 수 있어요).':'',ids.length?'자료는 휴지통에서 되살릴 수 있어요.':''].filter(Boolean).join(' ');
    return askConfirm(anchor?.isConnected?anchor:null,{text:`${what}를 삭제할까요?`,note,ok:'삭제',danger:true});
  }});
  if(!ok||!luPick.items||luSelBusy)return;
  if(ids.length)luQueueDelete(ids);
  if(fids.length){
    const r=await luFolders().trashFolders(fids);
    if(luPick.items){for(const id of r?.moved||[])luPick.items.delete(folderPick(id));if(!luPick.items.size)luPick.items=null}
    luRenderLibrary();
  }
}
// UI-줄밀기 Raindrop식(S68-26 2/2, 사용자 11/22 21:31): 폰 자료실 자료 줄 — 왼쪽으로 밀면 [옮기기](⋯ [폴더로 옮기기]와 같은 폴더 고르기, 폴더 표를 읽었을 때만)·[삭제]
// (⋯ [삭제]와 같은 길: 줄이 바로 빠지고 '휴지통으로 옮겼어요 [되돌리기]', 끝까지 밀어도 바로 지우지 않고 칸만 열림). 오른쪽으로 밀면 [선택] → 자료실에 이미 있는 선택 모드(luPick)가 그 줄이 골라진 채로 열린다.
// 사진 묶음 줄은 묶음 메뉴가 따로라 밀지 않는다. 공유 길은 자료 줄에 없어 칸을 두지 않는다. PC·중간 폭은 ⋯·우클릭 그대로(공용 부품이 폰 폭만 본다).
// S70-65 UI-밀기메뉴통일(사용자 11/26 08:16 가안): [옮기기][이름 바꾸기][삭제] — [이름 바꾸기] = ⋯ [이름 바꾸기](F2)와 같은 그 자리 이름 칸.
function luBindRowSwipe(list){
  bindRowSwipe(list,{row:'.lu-row[data-lu-document]',enabled:()=>luWrite()&&!luPick.items&&!luSelBusy&&!luRenameBusy&&!luActiveMenu,
    actions:el=>{const d=luDocuments.find(x=>x.id===el.dataset.luDocument);if(!d||isPhotoSet(d))return null;return {start:PICK,end:[...(luFoldersReady?[{key:'move',label:'옮기기',tone:'move'}]:[]),RENAME,DELETE]}},
    run:(key,el)=>{const id=el.dataset.luDocument;if(!luDocuments.some(d=>d.id===id))return;
      if(key==='delete')luDeleteDocument(id);
      else if(key==='rename')luStartRename(id);
      else if(key==='move'&&luFoldersReady){const at=el.querySelector('[data-lu-menu]')||el;luFolders().openMove(luMoveDocs(id),at,{place:'below',trigger:at})}},
    select:{attr:'data-lu-document',open:el=>luSelStartWith(el.dataset.luDocument)}});
}
// S69-17 UI-끌어고르기(사용자 11/24 08:30): PC 마우스로 빈 곳에서 끌면
// 반투명 사각형이 그려지고 닿은 자료 줄·사진이 골라진다(윈도우 탐색기처럼). 사각형·닿은 줄 계산은 공용 부품(marquee-select.js), 고른 상태 주인은 선택 모드 luPick 하나.
// S69(사용자 11/24 "창 밖에서도 창 안으로 드래그" · "이 드래그가 어느곳에서든 자유롭게"): 시작 자리는 자료실 화면 본문 전체의 빈 곳 —
// 카드 밖 바탕(아래·옆·위 빈 띠), 카드 여백·테두리, 왼쪽 나무 칸의 줄 없는 곳, 목록·칸 아래 빈 곳, 폴더 사이, 들여 쓴 줄의 왼쪽 여백, 사진 사이.
// 사각형은 창 기준으로 자유롭게 그려지고 목록(#documentList)의 자료 줄과 폴더 줄(폴더째 — S69-69)에 닿은 것을 고른다.
// 자료 줄 위(이름·빈칸·날짜·⋯·사진)에서 시작한 끌기는 지금처럼 폴더로 끌어 옮기기, 폴더 줄·폴더 나무 줄·위 검색줄·최근 올린 파일·단추·입력칸·두 칸 위 줄은 건드리지 않는다. Ctrl·Shift와 끌면 더하기.
const LU_MQ_SKIP='input,textarea,select,button,a,label,[contenteditable],summary,.ft-row,[data-lu-nav],[data-lu-photoset],.lu-pane-head,.lu-renaming,.lu-two-bar,.lu-search-row,.lu-filter-row,#libraryRecent,.lu-select-row,#libraryUploadRows,[popover],[role="menu"],[role="dialog"],.modal';
// 끌기를 받는 곳은 앱 바탕 전체(.shell — 자료실 화면이 아닐 때는 enabled가 끈다). 빈 곳은 ① 자료실 화면(#libraryView) 안의 빈 곳,
// ② 자료실 화면 바깥의 맨 바탕(화면 아래·옆 빈 띠 — 앱 바탕 상자 자신만. 사이드 메뉴·위 검색줄 같은 다른 부분은 아님).
const luMqView=()=>document.querySelector('#libraryView');
const luMqArea=()=>{const v=luMqView();return v?.closest('.shell')||v?.closest('main')||v};
function luMqBlank(t,x,y){
  const area=luMqArea(),view=luMqView();
  if(!area||!view||!area.contains(t))return false;
  if(!view.contains(t)){let e=view.parentElement;while(e&&e!==area.parentElement){if(e===t)return true;e=e.parentElement}return false}
  // STD-끌기시작(S71-45, 2026-11-26 사용자 "파일 이름 바로 위 아니고 나머지에서는 드래그 가능하게" · "폴더 모양, 폴더명 위에서만 드래그가 안돼"):
  // 자료 줄·한 칸 목록 폴더 머리 줄은 아이콘 + 이름 글자 위만 '잡아 폴더로 옮기기', 같은 줄의 나머지(이름 오른쪽 빈칸·분류·날짜·줄 왼쪽 띠·오른쪽 여백)는 빈 곳 = 사각형.
  // 판정은 공용 onGrip 하나([파일]과 같음). 전에는 자료 줄 위 어디든 옮기기였다(들여 쓴 왼쪽 여백만 빈 곳). 단추(⋯·이름 펼치기)·사진 칸은 그대로.
  const head=t.closest('#documentList details[data-lu-node^="f:"] > summary.lu-node-head');
  if(head&&!t.closest('button,input,textarea,select,a,[contenteditable],.lu-renaming'))return !onGrip(head,x,y,LU_HEAD_GRIP);
  if(t.closest(LU_MQ_SKIP))return false;
  const row=t.closest('[data-lu-document]');if(!row)return true;
  if(!row.matches('.lu-row')||t.closest('.lu-thumb,.lu-row-photos,[data-lu-photos]'))return false;
  return !onGrip(row,x,y,LU_ROW_GRIP);
}
const LU_ROW_GRIP={icon:'.lu-file-kind,.lu-thumb',name:'.lu-row-title'},LU_HEAD_GRIP={icon:'.lu-folder-shape',name:'.lu-node-name'};
// 고르는 동안 선택 모드가 켜지면 목록이 다시 그려진다: 누른 요소가 문서에서 빠져도 그 칸 번호(두 칸)로 지금 칸을 다시 찾는다.
const luMqPane=el=>{const i=el?.closest?.('[data-lu-pane-i]')?.dataset.luPaneI;return i==null?null:document.querySelector(`#documentList [data-lu-pane-i="${i}"]`)};
// 고를 수 있는 줄: 자료 줄 + 폴더 줄(탐색기 칸의 하위 폴더 줄·두 칸 칸의 폴더 줄, 폴더째). 두 칸 안에서 시작하면 그 칸만.
// S69-69 LIB-사각형폴더(사용자 11/24 20:18): 원인(사실) — 두 칸 칸의 폴더 줄(.ft-row, data-lu-nav)은 고를 수 있는 줄 목록에
// 없어서 폴더 줄만 덮으면 아무것도 골라지지 않았고, 한 칸 탐색기 폴더 줄은 그 안 자료로 바꿔 골라 빈 폴더는 0개였다.
// 이제 두 칸·한 칸 모두 폴더 줄은 폴더째 고른다(열쇠 'F:폴더 id'). '폴더 밖' 줄(x:out)은 폴더가 아니라 고르지 않는다.
function luMqFolderId(el){
  if(el.matches?.('summary')){const k=el.parentElement?.dataset.luNode||'';return k.startsWith('f:')?k.slice(2):''}
  const id=el.querySelector?.('[data-lu-nav]')?.dataset.luNav||'';return id&&id!==OUT_KEY&&luFolders_.some(f=>f.id===id)?id:'';
}
// S70-08b LIB-여러폴더끌기 이어서(사용자 11/25 09:47): 원인(사실) — 한 칸 목록의 폴더 줄은
// 탐색기 칸 0단 줄(details[data-lu-enter] > summary)만 모아서, 그 줄을 펼친 안쪽(1단 이상) 폴더 줄은 덮어도 고를 수 있는 줄이 아니었다.
// 이제 한 칸 목록은 어느 단이든 폴더 줄(details[data-lu-node^="f:"] > summary — 접힌 폴더 안 줄은 크기 0이라 닿지 않음), 두 칸 칸은 지금처럼 칸 안 .ft-row 모두(펼친 안쪽 포함).
// 폴더째 열쇠는 luMqFolderId 그대로(위 폴더와 아래 폴더를 함께 덮으면 빼는 것은 부르는 쪽 규칙 그대로).
function luMqItems(start){const root=luMqPane(start)||document.querySelector('#documentList');return root?[...root.querySelectorAll('[data-lu-document]'),...root.querySelectorAll('details[data-lu-node^="f:"] > summary'),...root.querySelectorAll('[data-lu-pane-i] .ft-row')].filter(el=>el.matches('[data-lu-document]')||luMqFolderId(el)):[]}
const luMqKey=el=>el.dataset.luDocument||(luMqFolderId(el)?folderPick(luMqFolderId(el)):null);
function luMqLive(old){if(old.matches?.('.lu-pane-list'))return luMqPane(old)?.querySelector('.lu-pane-list')||null;if(old.id)return document.getElementById(old.id);return null}
function luMqApply(set){
  const pk=splitPicks(set),ids=[...luTwinIds(pk.docs),...pk.folders.map(folderPick)];
  if(!luPick.items){if(!ids.length)return;luPick.start(ids);luRenderLibrary();return}
  luPick.items=new Set(ids);luSyncPicks();
}
function luBindMarquee(){
  const area=luMqArea();if(!area||area.dataset.luMqBound)return;area.dataset.luMqBound='1';
  bindMarquee(area,{
    enabled:()=>luWrite()&&!!LU_FINE?.matches&&window.KPTURouter?.current==='library'&&!luSelBusy&&!luRenameBusy&&!luRename&&!luActiveMenu&&!luBulkUi?.active&&!luFolderUi?.busy&&!luFolderUi?.moveOpen,
    blank:luMqBlank,items:luMqItems,live:luMqLive,anchor:()=>document.querySelector('#documentList'),keyOf:luMqKey,
    begin:additive=>additive&&luPick.items?[...luPick.items]:[],
    onChange:set=>{if(!luSelBusy)luMqApply(set)},
  });
}
function luBindSelect(){
  const list=document.querySelector('#documentList');
  if(!list||list.dataset.luSelBound)return;list.dataset.luSelBound='1';
  list.addEventListener('click',luOnPickClick,true);(list.closest('#libraryListCard')||list).addEventListener('click',luOnNavPickClick,true);(list.closest('#libraryListCard')||list).addEventListener('click',luOnNavMore);list.addEventListener('keydown',luOnPickKey,true);
  luBindRowSwipe(list);
  luBindMarquee();
  document.querySelector('#libraryTopMenuBtn')?.addEventListener('click',e=>luTopMenuOpen(e.currentTarget));
  document.querySelector('#librarySelectBar')?.addEventListener('click',e=>{if(e.target.closest('#librarySelectAll'))luSelAll()});
  document.querySelector('#librarySelectBar')?.addEventListener('click',e=>{{const b=e.target.closest('#librarySelectDelete');if(b)void luSelDelete(b)}}); // LIB-끄는중막대: 단추 줄을 다시 그려도 되게 막대에 위임
  document.querySelector('#librarySelectBar')?.addEventListener('click',e=>{
    const bulk=e.target.closest('[data-lu-bulk]');
    if(bulk){if(luPick.items&&!luSelBusy&&luPick.items.size)void luOpenBulkMenu(bulk);return}
    const folder=e.target.closest('#librarySelectFolder');
    if(folder&&luPick.items&&!luSelBusy&&luPick.items.size){const ui=luFolders();if(ui.moveOpen)void ui.closeMove();else ui.openMove(luSelectedDocs(),folder,{place:'below',history:true,folders:luPickedFolderIds(),done:ok=>{if(ok&&luPick.items&&!luSelBusy){luPick.items=null;luRenderLibrary()}}})}
  });
  list.addEventListener('mousedown',e=>{if(e.shiftKey&&LU_FINE?.matches&&e.target.closest?.('[data-lu-document]'))e.preventDefault()});
  luBindSelEscape();
  // Shift+클릭으로 여러 줄을 고를 때 화면 글자가 파랗게 칠해지지 않게(선택 모드 중 목록 칸 전체).
  document.querySelector('#libraryListCard')?.addEventListener('mousedown',e=>{if(e.shiftKey&&luPick.items&&LU_FINE?.matches&&!e.target.closest?.('input:not([type=checkbox]),textarea,[contenteditable]'))e.preventDefault()});
  window.addEventListener('kptu:view-changed',event=>{if(luPick?.items&&!luSelBusy&&event.detail?.view!=='library'){luPick.items=null;luSyncPicks()}});
  window.addEventListener('kptu:session-changed',()=>{if(luPick?.items&&!luSelBusy){luPick.items=null;luSyncPicks()}});
}
// LIB-자동정리: 자료실을 열 때(목록을 읽은 뒤) 정리 안 된 기존 자료를 조용히 소량씩 서버에 채우기 요청한다. 버튼·표시·안내문 없음.
// 목록 열기는 이것을 기다리지 않는다. 한 번에 하나만 돌고, 로그인·업무공간이 바뀌거나 자료실을 떠나면 다음 요청을 보내지 않는다.
// 한도·준비 안 됨으로 멈추면 이 로그인 동안(화면 메모리만) 다시 부르지 않는다. 새로 고치거나 다시 로그인하면 서버가 다시 판단한다.
const LU_TIDY_HALT=new Set(['daily_limit','monthly_limit','ai_monthly_cap','library_not_ready','not_ready','unsupported_kind','invalid_request','ai_not_configured','forbidden','session_required']);
let luTidyRun=null,luTidyHalted='';
function luTidyScope(){const rt=window.KPTURuntime;const epoch=rt?.session?.epoch?.();return Number.isInteger(epoch)&&luWorkspace&&luUser?.id?{epoch,workspace:luWorkspace,user:luUser.id}:null}
function luStartAutoTidy(){
  if(luTidyRun||!luWrite()||!aiOn(window.KPTURuntime))return;
  const scope=luTidyScope();if(!scope)return;
  const key=[scope.epoch,scope.workspace,scope.user].join(':');if(luTidyHalted===key)return;
  const rt=window.KPTURuntime;
  const isCurrent=()=>{const now=luTidyScope();return !!now&&now.epoch===scope.epoch&&now.workspace===scope.workspace&&now.user===scope.user&&window.KPTURouter?.current==='library'};
  if(!isCurrent())return;
  const onChanged=()=>{luLoadDocuments().then(()=>{if(isCurrent())luRenderLibrary()}).catch(()=>{})};
  luTidyRun=autoTidyLibrary(luDocuments,{rt,workspace:scope.workspace,categories:documentCategories(),isCurrent,onChanged}).then(r=>{if(LU_TIDY_HALT.has(r?.stop))luTidyHalted=key}).catch(()=>{}).finally(()=>{luTidyRun=null});
}
// S70-73 LIB-드라이브자동등록: 자료실을 열 때(목록을 읽은 뒤) 드라이브 'WORK ON+ › 자료실' 폴더에 앱을 거치지 않고 생긴 파일을 서버가 자료로 등록한다
// (library-drive-auto.mjs → library-files drive-auto). 버튼·창 없음. 열어 둔 동안에도 다시 보일 때·폴더를 열 때 같은 부탁(아래). 새로 들어온 게 있을 때만 목록을 다시 읽고 한 줄('새 자료 n개').
// S70-73c: 드라이브에서 다른 폴더로 옮긴 등록 자료는 서버가 자료실 폴더도 따라 옮기고(followed), 그때도 목록을 다시 읽고 한 줄.
let luAuto=null;
function luStartDriveAuto(){
  if(!luWrite())return;
  const scope=luTidyScope();if(!scope||window.KPTURouter?.current!=='library')return;
  const key=[scope.epoch,scope.workspace,scope.user].join(':');
  const isCurrent=()=>{const now=luTidyScope();return !!now&&now.epoch===scope.epoch&&now.workspace===scope.workspace&&now.user===scope.user&&window.KPTURouter?.current==='library'};
  if(!luAuto){
    luAuto=createDriveAuto({api:luApi,isAwake:()=>document.visibilityState!=='hidden',onAdded:(n,m)=>luHandsFree().then(luLoadAll).then(()=>{luRenderLibrary();if(n||m)luRenameNotice(luAutoChangedLine(n,m))})});
    // DRIVEIN126(요청 4719): 열어 둔 채 드라이브에 넣은 것도 들어오게 — 화면이 다시 보일 때·다른 창에서 돌아올 때(PC 탐색기 옆에 띄운 창)·폴더를 열 때도
    // 같은 부탁. 간격·이어 부르기·기다렸다 다시 부르기는 library-drive-auto.mjs 한 곳이 정한다.
    onResume(luStartDriveAuto);window.addEventListener('focus',luStartDriveAuto);
    document.querySelector('#libraryListCard')?.addEventListener('click',e=>{if(e.target.closest?.(LU_FOLDER_OPEN))luStartDriveAuto()},true);
  }
  void luAuto.start(key,isCurrent);
}
// 폴더를 여는 자리(왼쪽 나무·두 칸 줄 / 한 칸 목록의 폴더 머리 / 두 칸 위치 줄).
const LU_FOLDER_OPEN='[data-lu-nav],[data-lu-node]>summary,[data-lu-pane-go],[data-lu-pane-up]';
// 뒤에서 온 새 자료로 목록을 다시 그릴 때, 이름을 쓰는 중이거나 끄는 중이면 그 손이 끝난 뒤에(쓰던 글자·끌던 줄을 빼앗지 않게).
function luHandsFree(){
  const busy=()=>!!document.querySelector('#libraryListCard .lu-dragging')||!!document.activeElement?.matches?.('#libraryListCard input[type=text],#libraryListCard textarea');
  if(!busy())return Promise.resolve();
  const ends=['focusout','dragend','pointerup'];
  return new Promise(done=>{const look=()=>setTimeout(()=>{if(busy())return;ends.forEach(t=>document.removeEventListener(t,look,true));done()},0);ends.forEach(t=>document.addEventListener(t,look,true))});
}
// SEARCH-전체검색 ② 기존 자료 글자 채우기: 같은 자리에서, 한 번에 소수만 뒤에서 읽는다(document-text-read.js). 버튼·표시 없음.
function luStartTextRead(){
  if(luTidyRun){luTidyRun.then(luStartTextRead);return}// 정리 요청이 끝난 뒤 시작(같은 자료를 동시에 읽지 않게)
  const scope=luTidyScope();if(!scope)return;
  const isCurrent=()=>{const now=luTidyScope();return !!now&&now.epoch===scope.epoch&&now.workspace===scope.workspace&&now.user===scope.user&&window.KPTURouter?.current==='library'};
  startAutoTextRead({rt:window.KPTURuntime,scopeKey:[scope.epoch,scope.workspace,scope.user].join(':'),isCurrent});
}
function luManage(options){if(!luWrite())return;const addSubTo=typeof options?.addSubTo==='string'?options.addSubTo:'';luEnsureManageUi();luOpen('libraryManageModal');if(!luCategoryEditor)luCategoryEditor=mountCategoryEditor(document.querySelector('#libraryCategoryEditor'),{onCount:n=>{const c=document.querySelector('#libraryManageModal [data-le-count]');if(c)c.textContent=Number.isInteger(n)?`${n}개`:''},documents:()=>luDocuments,refresh:async()=>{await luLoadDocuments();return luDocuments},onChanged:()=>{luRenderLibrary()}});void luCategoryEditor.open({addSubTo})}
// A basket attachment's [자료실에서 보기] (BASKET-4b-1): once the list has loaded,
// show that document's row. Filters are cleared only when they hide it.
// HWP-편집기 메뉴 입구: [자료실에 올리기]로 넘어온 파일을 기존 [+ 자료 등록] 창에 채워 연다. 프로젝트·분류와 [등록]은 사용자가 한다.
function luOpenRequestedUpload(){if(!luWrite()||window.KPTURouter?.current!=='library')return;const file=takeLibraryUploadRequest();if(!file)return;if(!luOpenUploadWindow()){luSetStatus(document.querySelector('#documentStatus'),'자료 등록 창을 열지 못했어요. 잠시 후 다시 시도해 주세요.',true);return}luSetSelectedFiles([file]);luSetStatus(document.querySelector('#documentStatus'),word('HWP 편집에서 수정한 파일을 넣었어요. 사업영역·분류를 선택한 뒤 [등록]을 누르세요.'))}
// SEARCH-선택옮기기(1차): 전체 검색에서 넘겨받은 자료들을 고른 채로 선택 모드를 켠다. 가리는 거르기(검색·프로젝트·분류 칩·담당조직)는 풀고, 첫 자료로 간다.
function luSelectRequested(){
  const ids=takeLibrarySelectionRequest();if(!ids||window.KPTURouter?.current!=='library'||luSelBusy)return false;
  const have=ids.filter(id=>luDocuments.some(d=>d.id===id));if(!have.length)return false;
  const project=document.querySelector('#documentProject');luQuery='';refreshScreenFind();if(project)project.value='all';
  luCategoryOff=new Set();luCategorySub='';luViewHold=true;luOrganization=null;luPick.stop();luPick.start(have,have[0]);luRenderLibrary();
  for(const id of have)luRevealInTree(id);
  const row=document.querySelector(`#documentList [data-lu-document="${CSS.escape(have[0])}"]`);if(row){row.scrollIntoView({block:'center'});row.focus({preventScroll:true})}
  const miss=ids.length-have.length;if(miss)luFolderStatus(`${miss}개는 업무 자료 목록에 없어 선택하지 못했어요.`,true);
  return true;
}
// WORKNOTE PR-2: 노트 화면 [업무 자료에서 열기]가 넘긴 폴더로 들어간다(주소 ?folder=와 같은 길 luApplyPlaceFolder 하나).
function luFolderRequested(){const id=takeLibraryFolderRequest();if(!id||window.KPTURouter?.current!=='library')return false;luPlaceFolder=id;luApplyPlaceFolder();luRenderLibrary();return true}
function luRevealRequested(){if(luFolderRequested())return;if(luSelectRequested())return;const id=takeLibraryDocumentRequest();if(!id||window.KPTURouter?.current!=='library')return;const doc=luDocuments.find(d=>d.id===id);if(!doc)return;const find=()=>document.querySelector(`#documentList [data-lu-document="${CSS.escape(id)}"]`);let row=find();/* 거르기에 가려졌는지는 자료(지금 나무)로 본다 — 접힌 묶음 속 줄은 문서에 없을 뿐 가려진 것이 아니다(앱 점검 07) */if(!row&&!luVisibleIds().includes(id)){const project=document.querySelector('#documentProject');luQuery='';refreshScreenFind();if(project)project.value='all';luCategoryOff=new Set();luViewHold=true;luOrganization=null;luRenderLibrary();row=find()}if(!row||!row.checkVisibility?.()){luRevealInTree(id);row=find()}if(row){row.scrollIntoView({block:'center'});row.focus({preventScroll:true})}}
// UI-PC자료실 B안: 이름이 잘린 줄에만 ⋯ 왼쪽 작은 펼치기 버튼. 누르면 그 줄만 전체 이름을 펼치고(다시 누르면 접기), 자료는 열지 않는다.
// 잘림 여부는 그린 뒤와 목록 폭이 바뀔 때 다시 잰다. 펼친 줄의 버튼은 접을 수 있게 남긴다.
const luTruncated=el=>!!el&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1);
// SPEEDNAV: 먼저 모든 줄을 재고 그다음에 모두 고친다 — 줄마다 재고 고치면 줄 수만큼 화면 배치를 다시 계산해 자료가 많으면 1초 가까이 멈췄다.
// SPEEDNAV: 지금 보이는 줄만 잰다 — 접힌 묶음(닫힌 <details>) 안 줄까지 재면 브라우저가 안 보이는 줄을 모두 배치해야 해서 자료가 많으면 크게 멈췄다.
// 묶음을 펼치면(luOnToggle) 그 안의 줄을 그때 잰다. 펼친 줄이 아주 많으면(LU_MANY, library-upload.css 'data-lu-many' — 화면 밖 줄은 브라우저가 그리지 않음)
// 화면 가까운 줄만 재고, 나머지는 굴려서 보이게 될 때 잰다.
const LU_MANY=300;
const luShownRows=box=>[...(box?.querySelectorAll('.lu-row')||[])].filter(row=>row.checkVisibility?.()!==false);
function luMarkLongNames(box){if(!box)return;let rows=luShownRows(box);if(box.id==='documentList'){const many=rows.length>LU_MANY;box.toggleAttribute('data-lu-many',many);
  if(many){if(!box.dataset.luManyBound){box.dataset.luManyBound='1';box.addEventListener('contentvisibilityautostatechange',e=>{if(!e.skipped&&e.target.matches?.('.lu-row'))luMarkRows([e.target])},true)}const end=innerHeight+200;rows=rows.filter(row=>{const r=row.getBoundingClientRect();return r.bottom>-200&&r.top<end})}}luMarkRows(rows)}
function luMarkRows(rows){const phone=luPhone();if(phone)rows.forEach(row=>row.classList.remove('lu-expanded'));const plan=rows.map(row=>{const button=row.querySelector('[data-lu-expand]');return button&&[button,phone||!row.classList.contains('lu-expanded')&&!luTruncated(row.querySelector('.lu-row-title'))]});for(const item of plan)if(item){const [button,hide]=item;if(button.hidden!==hide)button.hidden=hide;if(hide)button.setAttribute('aria-expanded','false')}}
function luToggleName(button){const row=button.closest('.lu-row'),open=!row.classList.contains('lu-expanded');row.classList.toggle('lu-expanded',open);button.setAttribute('aria-expanded',String(open));button.setAttribute('aria-label',open?'이름 접기':'전체 이름 보기');if(!open)luMarkLongNames(row.parentElement)}
function luBindList(){luBindRecent();const list=document.querySelector('#documentList');if(!list||list.dataset.luBound)return;list.dataset.luBound='1';luMakeTwo();window.addEventListener('kptu:view-changed',e=>{if(e.detail?.view!=='library'){luFolderLayer=null;luOutLayer=null;luPhotoOpen.clear();luRecentPhotos=false}});
// LIB-사진숨김: [사진 n] 누르기 = 그 묶음 사진 펼치기·접기(화면 메모리). 다시 그린 뒤 같은 단추에 초점을 돌려준다.
list.addEventListener('click',e=>{const b=e.target.closest('[data-lu-photos]');if(!b||!list.contains(b))return;e.stopPropagation();const key=b.dataset.luPhotos;if(luPhotoOpen.has(key))luPhotoOpen.delete(key);else luPhotoOpen.add(key);luRenderLibrary();list.querySelector(`[data-lu-photos="${CSS.escape(key)}"]`)?.focus({preventScroll:true})},true);
bindPhotoTileMenus(list,{longPress:luTileLongPress});document.querySelector('#libraryListCard')?.addEventListener('animationend',e=>{if(e.animationName==='lu-sel-nudge')e.currentTarget.classList.remove('lu-sel-enter')});luBindSelect();luBindMenu();luBindRename(list);if(luWrite())luFolders().bindKeys(list);document.querySelector('#libraryListCard')?.addEventListener('contextmenu',luOnRowContext,true);document.querySelector('#libraryListCard')?.addEventListener('contextmenu',luOnCardContext);list.addEventListener('toggle',luOnToggle,true);/* S51-24 UI-빈칸손짓: 손짓 칸 = 자료실 화면 전체(테두리 있는 목록 상자는 늘이지 않고 그 바깥 빈 곳까지, 아래 바 바로 위까지) */const luGestureArea=list.closest('.view-panel')||list;fillGestureArea(luGestureArea);/* UI-폴더줄크기(S69-99): 두 손가락 벌리기·오므리기(PC Ctrl+휠) = 줄 크기 한 단계(row-size.js), 들어가기는 ⋯ [이 폴더로 들어가기]로만 */bindFolderPinch(luGestureArea,{enabled:()=>!luPick.items});/* FILES-폰폴더위로 ④⑤: 폰 '그 폴더만'에서 화면 왼쪽 끝에서 오른쪽으로 밀기 = [‹]와 같은 곳 */bindEdgeBack(luGestureArea,{enabled:()=>!!LU_PHONE?.matches&&!!luInFolder&&!luTwoActive()&&!luPick.items,onBack:()=>luFocusUp()});list.addEventListener('click',luOnHeadClick);if(luWrite())luFolders().bindDrag(list);LU_FINE?.addEventListener?.('change',luRenderLibrary);list.addEventListener('click',e=>{const b=e.target.closest('[data-lu-node-menu]');if(!b)return;e.preventDefault();e.stopPropagation();luCloseMenu(()=>luFolders().open(b))});list.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches?.('[data-lu-node-menu]')){e.preventDefault();e.stopPropagation();luCloseMenu(()=>luFolders().open(e.target))}},true);list.addEventListener('click',e=>{const more=e.target.closest('[data-lu-more]');if(!more)return;e.stopPropagation();const key=more.dataset.luMore;luShowAll.add(key);luRenderLibrary();const node=[...list.querySelectorAll('[data-lu-node]')].find(n=>n.dataset.luNode===key);const rows=node?.querySelectorAll(':scope > .lu-node-body > .lu-row');rows?.[Math.min(rows.length-1,20)]?.focus({preventScroll:true})});list.addEventListener('click',e=>{const show=e.target.closest('[data-lu-show-off]');if(!show)return;let names=[];try{names=JSON.parse(show.dataset.luShowOff)}catch{}names.forEach(n=>luCategoryOff.delete(n));luCategorySub='';luRenderLibrary()});if(typeof ResizeObserver==='function')new ResizeObserver(()=>luMarkLongNames(list)).observe(list);LU_PHONE?.addEventListener?.('change',luRenderLibrary);list.addEventListener('click',e=>{const tw=e.target.closest('[data-lu-twin]');if(!tw)return;e.stopPropagation();e.preventDefault();const id=tw.dataset.luTwin;if(luTwinOpen.has(id))luTwinOpen.delete(id);else luTwinOpen.add(id);luRenderLibrary();list.querySelector(`[data-lu-twin="${CSS.escape(id)}"]`)?.focus({preventScroll:true})},true);list.addEventListener('click',async e=>{const expand=e.target.closest('[data-lu-expand]');if(expand){e.stopPropagation();luToggleName(expand);return}const menu=e.target.closest('[data-lu-menu]');if(menu){e.stopPropagation();luOpenMenu(menu);return}const set=e.target.closest('[data-lu-photoset]');if(set){if(!luPick.items)await luOpenPhotoSet(set.dataset.luPhotoset);return}const nr=e.target.closest('[data-lu-note]');if(nr){if(!e.target.closest('input'))luNotes().open(nr.dataset.luNote);return}const card=e.target.closest('[data-lu-document]');if(card)await luOpenDocument(card.dataset.luDocument)});list.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches?.('[data-lu-photoset]')){e.preventDefault();if(!luPick.items)void luOpenPhotoSet(e.target.dataset.luPhotoset);return}if((e.key==='Enter'||e.key===' ')&&e.target.matches?.('[data-lu-note]')){e.preventDefault();luNotes().open(e.target.dataset.luNote);return}if((e.key==='Enter'||e.key===' ')&&e.target.matches?.('[data-lu-document]')){e.preventDefault();luOpenDocument(e.target.dataset.luDocument)}})}
// LIB-위쪽한줄 가안(폰 ~760px): 첫 줄은 제목 '자료실' + ⌕·+·⋯ 작은 아이콘. ⌕를 누르면 첫 줄이 찾기 칸 + ✕로 바뀌고, 쓰는 글자는 지금처럼 목록을 거른다.
// ✕는 찾는 글자를 비우고 닫는다(보이지 않는 거르기가 남지 않게). 글자가 들어 있으면(다른 화면이 채운 경우 포함) 찾기 칸은 열린 채다. PC 폭은 찾기 칸이 늘 보인다(CSS).
let luDriveLine=null;
// S69-20 ③: 폴더 안이면 그 폴더의 짝 드라이브 폴더로 연다(at). 앱 폴더·자료 연결이 바뀌면 서버에 '앞으로 같게'를 부탁한다(luLoadFolders 뒤 changed).
function luDrive(){if(!luDriveLine)luDriveLine=mountLibraryDriveLine({api:luApi,esc:luEsc,enabled:luWrite,at:()=>luInFolder&&!luTwoActive()?{folderId:luInFolder,trail:folderTrail(luFolders_,luInFolder).map(f=>f.name)}:{},onAppChanged:async()=>{await luLoadFolders();luRenderLibrary()}});return luDriveLine}
const luShownSign=()=>JSON.stringify([[...luFolders_].sort((a,b)=>a.id<b.id?-1:1),luFolderItems.map(i=>[i.document_id,i.folder_id,i.sort_order??null].join()).sort()]);
function luDriveSign(){return JSON.stringify([luFolders_.map(f=>[f.id,f.parent_id||'',f.name]),luFolderItems.map(i=>[i.document_id,i.folder_id]),(luDocuments||[]).length])}
// SPEED117(요청 4488): 프로젝트 목록 읽기는 자료·폴더 읽기와 나란히(전에는 목록을 받은 뒤에야 자료 읽기 시작). 그리기는 모두 받은 뒤 한 번 그대로.
// 첫 열기에 방금 다 읽었으면 곧이은 들어오기(라우터 on 'library')는 같은 읽기를 다시 보내지 않는다(KPTUViewLoader.justLoaded — 불러오기 바로 뒤 차례만).
// 요청 5422(켜자마자 누른 업무 자료): 첫 그림에 보이는 몫 — 폴더 목록·폴더 밖 자료·최근 올린 파일 — 만 먼저 받는다(물음·판정은 library-first.mjs). 미리 열기, 다른 화면이 기능만 쓰려고 부른 때,
// 주소가 폴더 안을 가리킬 때, 이미 받아 둔 목록이 있을 때는 쓰지 않는다(null).
let luNotesFirst=null; // 첫 화면 몫으로 이미 묻고 있는 노트 읽기(전체 읽기가 또 묻지 않게 한 번만 넘겨준다)
function luStartFirst(){
  if(window.KPTURuntime?.turns?.frontNow?.()!=='library'||new URLSearchParams(location.search).get('folder')||listHeld('documents'))return null;
  const mirror=workFolderRows(luApi,luWorkspace).then(rows=>Array.isArray(rows)&&rows.length>0,()=>false),notes=luNotes().load({turn:false}).catch(()=>{});luNotesFirst=()=>{luNotesFirst=null;return notes};
  return {docs:readFirstDocs(luApi,luWorkspace),folders:readLibraryFolders(luApi,luWorkspace).catch(()=>null),mirror,notes};
}
const luFoldPart=docs=>foldPhotoSets(docs,stubMeetings(docs));
// 먼저 그려도 되는가: 폴더 묶기로 열리고, 폴더가 있고, 최근 줄과 '폴더 밖' 줄이 있는지가 이 몫만으로 정해질 때만. 아니면 null(다 받은 뒤 한 번에).
async function luFirstPart(first,profile){
  const [docs,folders]=await Promise.all([first.docs,first.folders,profile]);
  if(!docs||!folders?.length||!(luWantFolder||luSessionFolder))return null;
  const hidden=luHiddenCategories(),trashed=documentsInTrashedFolders(folders,docs.items,true),seen=d=>!trashed.has(d.id)&&luCategoryShown(categoryOf(d.category),hidden);
  if(!docs.recentAll&&!recentFolded('library')&&!recentSettled(luFoldPart(docs.recent).filter(seen)))return null;
  // 업무 메모 노트도 '폴더 밖'에 섞인다: 자료 줄을 바로 보이는 모양(넓은 화면 한 칸)이거나 폴더 밖 자료가 없으면 노트까지 기다려 정한다.
  const lists=!!LU_SPLIT?.matches&&viewPrefs.getLibraryTwo?.()===false;
  if((lists||!luFoldPart(docs.loose).some(seen))&&await first.mirror)await first.notes;
  luFolders_=folders;luFoldersReady=true;
  return {...docs,failed:false};
}
function luHoldPart(part,rest,again){
  luPart=part;
  const here=()=>window.KPTURouter?.current==='library',retry=e=>{if(!luPart?.failed||!e.target.closest?.('[data-lu-first-retry]'))return;e.preventDefault();e.stopImmediatePropagation();luPart.failed=false;luRenderLibrary();run(again())};
  let done;luWhole=new Promise(go=>{done=go});
  window.addEventListener('click',retry,true); // 아래 누름 맡기보다 먼저 받는다
  const release=holdPresses({here});
  const run=job=>job.then(()=>{
    // 폴더 줄에 있던 초점은 다시 그린 같은 줄로(자료 줄 초점은 그리기가 스스로 지킨다).
    const at=document.activeElement?.closest?.('#documentList [data-lu-nav]'),pane=at?.closest('[data-lu-pane-i]')?.dataset.luPaneI,key=at?.dataset.luNav;
    luPart=null;window.removeEventListener('click',retry,true);luApplyRememberedFolder();if(here())luRenderLibrary();
    if(at&&pane!==undefined)document.querySelector(`#documentList [data-lu-pane-i="${pane}"] [data-lu-nav="${CSS.escape(key)}"]`)?.focus({preventScroll:true});
    release();done();
  }).catch(err=>{console.error('library rest read failed',err?.name||'Error');if(luPart){luPart.failed=true;if(here())luRenderLibrary()}});
  void run(rest);
}
async function luInit(){if(!(await luContext()))return;const luFirstRead=luStartFirst();const luProjectsRead=luLoadProjects();luTakePlace();luHandleDriveReturn();luEnhanceUpload();luEnhanceDrop();luEnsureManageUi();luBindList();luViewOwner=luUser?.id||'';/* 나가는 데이터 04: 사업 관리가 받아 둔 자료 목록이 있으면 기다리지 않고 쓰고, 뒤에서 맞춰 달라졌을 때만 바꾼다(첫 그림 전이면 첫 그림에, 뒤면 한 번 다시) */let luLate=null,luFirst=true;const onFresh=rows=>{if(luFirst){luLate=rows;return}void luHandsFree().then(()=>luLoadDocuments()).then(()=>{if(window.KPTURouter?.current==='library')luRenderLibrary()}).catch(()=>{})};const luProfileRead=luRefreshProfile();
/* 요청 5422: 메뉴를 눌러 처음 여는 길이면 보이는 몫을 먼저 묻고(luFirstRead), 전체 읽기는 그 물음들 바로 뒤에 잇는다. 다 오면 finish가 한 번 더 그린다 */
const readRest=()=>Promise.all([luProjectsRead,luLoadAll({onFresh}),luProfileRead]).then(async()=>{if(luLate)await luTakeDocuments(luLate);luFirst=false});
let rest=luFirstRead?luCells().then(()=>new Promise(go=>setTimeout(go,0))).then(readRest):readRest();
const part=luFirstRead?await Promise.race([luFirstPart(luFirstRead,luProfileRead),rest.then(()=>null,()=>new Promise(()=>{}))]):null;if(!part)await rest;else luHoldPart(part,rest,readRest);
luBooted=true;luApplyRememberedFolder();luRenderUploadCategory();if(window.KPTURouter?.current==='library'){luRenderLibrary();/* 아직 안 보이는 화면이면 들어올 때(아래 on 'library') 한 번만 그린다 */void luDrive().refresh();luDrive().entered()}window.KPTULibrary={render:luRenderLibrary,reveal:id=>void luWhole.then(()=>luGoToRecent(id)),showOrganization:luShowOrganization,startUploadForOrganization:luStartUploadForOrganization,startUploadForProject:luStartUploadForProject,startUploadForMeeting:luStartUploadForMeeting,uploadFileForMeeting:luUploadFileForMeeting,uploadFileForOrganization:(org,file)=>luUploadDropped(file,{field:'organization_id',value:org.id}),sendForMeeting:(meeting,files)=>luMeetingSend.send(meeting,files),sendFileForMeeting:luSendOneForMeeting,meetingSending:(id,file)=>luMeetingSend.has(id,file),startUploadFromFiles:luStartUploadFromFiles};const save=document.querySelector('#saveDocumentBtn');if(save){const original=save.onclick;save.onclick=()=>luUploadOrOriginal(original)}const newDocument=document.querySelector('#newDocumentBtn');if(newDocument)newDocument.addEventListener('click',()=>{luResetUploadSelection();luRenderUploadProject('');luSetUploadOrg(null);luSetUploadMeeting(null);luSetUploadFolder(window.KPTURouter?.current==='library'?luOpenedFolder():null)},true);luRenderUploadProject('');const catPick=document.querySelector('#libraryCategoryPick');if(catPick)catPick.onclick=e=>luOpenCategorySheet(e.currentTarget);window.addEventListener('kptu:before-view-change',e=>{if(e.detail?.view==='library')luEntering=window.KPTURouter?.current!=='library'});window.KPTURouter?.on('library',()=>{luOpenRequestedUpload();if(luEntering){luViewHold=false;luResetCategories();luResetTree()}luEntering=false;luApplyEntry();const fresh=!!window.KPTUViewLoader?.justLoaded?.('library');if(!fresh)luRenderLibrary();/* 방금 다 읽었으면 바로 아래 after가 한 번 그린다 */void luDrive().refresh();luDrive().entered();const later=()=>{luRevealRequested();luStartAutoTidy();luStartTextRead();luWarmHwp();luStartDriveAuto()},after=()=>{luRenderLibrary();later()};if(luPart){luRenderLibrary();void luWhole.then(later);return}if(fresh){after();return}void luRefreshProfile();luLoadAll().then(after).catch(err=>console.error('library entry refresh failed',err))});window.addEventListener('kptu:edit-document',e=>{const id=e.detail?.id;if(id)luOpenEditById(id)});window.addEventListener('kptu:documents-changed',async e=>{if(e.detail?.source===LU_EDIT_SOURCE)return;await luLoadAll();luRenderLibrary()});window.addEventListener('kptu:project-catalog-updated',luOnProjectsChanged);window.addEventListener('kptu:document-categories-changed',luOnCategoriesChanged);window.addEventListener('kptu:view-changed',event=>{if(event.detail?.view!=='library'){luFlushView();if(luOrganization){luOrganization=null;luRenderLibrary()}}});document.addEventListener('visibilitychange',()=>{if(document.hidden)luFlushView()});if(window.KPTURouter?.current==='library')luApplyEntry();if(luPart)return;luStartAutoTidy();luStartTextRead();luWarmHwp();luStartDriveAuto()}
window.__KPTU_LIBRARY_UPLOAD_READY__=Promise.resolve().then(luInit).then(()=>true).catch(err=>{console.error('library upload init',err);return false});
