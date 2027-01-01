import {createSeen} from './seen-cache.mjs';
import { markRenameHost, renameMenuAttrs } from './file-rename.js'; // ATT-이름고치기 · FILE-이름고치기연필먹통: ⋯가 있는 줄은 ✎ 대신 ⋯ 안 [이름 수정]
import {waitHtml, waitInlineHtml, failHtml} from './wait-state.js';
import {createMemoThread} from './memo-thread.js'; // S69-95 NOTE-메모넓히기: 보고 창 맨 아래 메모 칸
const mrdMemoThread=createMemoThread();
// LINK-서로연결(요청 4325): 메모 칸 위 '연결' 줄(공용 link-line.js). 못 받아도 보고 본문·첨부는 그대로.
// 연결 줄(link-line.js)은 창을 막지 않는다: 머리 줄은 창과 함께 뜨고, 줄은 답이 온 뒤 그 칸 안에만 채운다. 열 때마다 새로 읽는다.
import {mountLinkLine,detachLinkLine} from './link-line.js';
import {MEETING_LINKS} from './link-store.js'; // 연결된 노트 줄은 보고 읽기에 함께(요청 하나)
function mrdPaintLinks(m,links,reuse){const host=document.querySelector('#mrdLinks');if(!host)return;const back=(opts)=>mrdOpenMeeting(m.id,{reuse:true,...opts});document.querySelector('#meetingRoundDetailModal').kptuReopen=back;detachLinkLine(host);mountLinkLine(host,{me:{type:'meeting',ref:m.id},title:m.title||'',from:{kind:'meeting',back},links,reuse})}
import {taskLineHtml} from './task-due.mjs'; // LOOK-다섯가지 ①: 할 일 한 줄 부품
import {noteTaskMade} from './task-new.mjs'; // TASK-넣자마자보임: 여기서 만든 할 일도 할 일 화면·홈·달력에 바로
import {notify,askConfirm} from './small-notice.js'; // UI-알림창정리: 브라우저 기본 알림창 대신 공용 작은 알림
import './enter-save.js'; // UI-엔터저장: shared Enter-to-save rule for the data-enter-save roots below
import {meetingInputValue,toMeetingISO,seoulDateKey} from './meeting-time.js';
import {formatMeetingWhen} from './meeting-when.js';
import {bindDateTimeFields} from './time-input.js';
import {createAnchoredMenu,keepMenus} from './anchored-menu.js';
import {pressFile} from './file-actions.js';
import {checkPopAttr,applyCheckPop} from './check-motion.js'; // UI-누름움직임: 방금 끝낸 할 일의 체크 움직임
import {fileMoreHtml,meetingFileFile} from './meeting-columns.js';
import {fileLine,bindDue,paintDue,bindDropTarget} from './meeting-compact.js';
import {reportKindOf,reportKindLabel} from './report-kinds.mjs';
import {reportWords,isMeetingKind,showRoundRows} from './report-words.mjs';
import {createFieldRows} from './report-entry-rows.js'; // MTG-보고창정리: [차수]·[짧은 이름] 줄을 칸에 따라 창에 두거나 뺀다
import {pickReportKind,saveReportKind} from './report-kind-sheet.js';
import {targetList,targetsLabel,firstProjectId,withFirstProject,sameTarget,summariesChanged} from './report-links-model.mjs';
import {createReportSummaries} from './report-link-summaries.js'; // UPD-요약부품통일 ①: 곳마다 요약 칸 + [AI 요약]
import {readReportTargets,saveReportTargets,locationAvailable,LEGACY_NOTE} from './report-links.js';
import {splitPhotoFiles,splitPhotoDocs,isPhotoFile} from './activity-photo-model.mjs'; // ACT-사진 3단계: 사진 줄(그림 판단은 자료실과 같은 함수 하나)
import {mountPhotoGrid} from './report-photo-row.js';
import {detachAsk,detachDone} from './report-library-pick-model.mjs'; // S67-39: [빼기] 묻는 글·끝 글(사진·자료)
import {offerUndoNotice} from './basket-record-delete.js'; // S67-39: [빼기] 뒤 [되돌리기] 작은 알림(연결 해제와 같은 공용)
import {mountAreaFields,paintAreaView,saveReportArea} from './business-area-fields.js';
import {AREA_NONE,areaIdOf,isAreaNone,hasAreaNone,isOneline} from './business-area-model.mjs'; // MU3(요청 3873): ⋯ [사업영역 바꾸기] // MTG-프로젝트합치기 2단계: 사업영역 꼬리표·다음 할 일
import {mountMeetingTodos} from './meeting-todo-candidates.js'; // MTG-후속할일후보: 이 보고의 후보 줄(잊지 말기와 같은 부품). AI 후보 찾기 단추는 RADAR-AI없앰(2026-12-12)으로 없앴다
import {paintRecordText} from './record-text-view.js'; // MTG-결과마크다운: 결과·특이사항을 노트·정리함과 같은 마크다운 보기로(S62-02: 오른쪽 [원문] 버튼은 뺐다, 주소는 눌러 열리는 링크)
import {mountRecordDocsLater,setRecordDoc,recordDocOf,recordDocTouched} from './record-text-write.js'; // V90-BR1: 고치기 칸 = 노트와 같은 편집기(작은 서식 줄) + [⤢] 같은 쓰기 창
import {liveDoc,docPatch,sameJson,DOC_COLUMN} from './meeting-doc.mjs'; // V90-BR1: 서식 문서(transcript_doc·notes_doc)는 글자와 맞을 때만 쓴다
import {dropZoneOf,askDropped,readResultText,appendResult,bindDropZones} from './meeting-drop-attach.js';
import {createDropQueue} from './meeting-drop-queue.mjs'; // UX-먼저묻고뒤에처리: 놓은 파일의 뒤처리 줄(올리기 → 본문 읽기 → 결과 칸 더하기)
import {mountUploadRows,watchUploads,setUploadRetry,announceDock} from './upload-progress.js';
import {sameVersionFilter} from './meeting-join-model.mjs'; // REC-한회의로잇기 PR-3: 두 글 칸을 쓰는 저장은 '읽었을 때 그대로일 때만'(설계 3-5절)
import {word} from './brand/brand.mjs';
let mrdTodos=null,mrdUser=null,mrdWorkspace=null,mrdRole=null,mrdProjects=[],mrdCurrent=null,mrdTasks=[],mrdEditingTask=null,mrdRequestEpoch=0,mrdSavingTask=false,mrdSavingEdit=false;const mrdTaskToggleSeq=new Map();
let mrdEditSequence=0,mrdEditor=null,mrdEditObservedScope=null;const mrdEditAttempts=new Map();
// These tokens own only the lifetime of in-flight UI work, not deletion authority.
const mrdDeleteTokens=new Set();
async function mrdApi(path,options={}){const rt=window.KPTURuntime;if(!rt?.api)throw new Error('공용 런타임을 불러오지 못했어요.');return rt.api(path,options)}
function mrdEsc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
const mrdDateValue=meetingInputValue;
function mrdDueDateValue(v){if(!v)return'';const s=String(v),m=s.match(/^(\d{4}-\d{2}-\d{2})/);if(m)return m[1];const d=new Date(v);if(Number.isNaN(d.getTime()))return'';const p=n=>String(n).padStart(2,'0');return seoulDateKey(d)}
const mrdTaskEndpoint=action=>'/functions/v1/google-tasks?action='+encodeURIComponent(action);
const mrdTaskLinks=meeting=>[{meeting_id:meeting.id},...(meeting.project_id?[{project_id:meeting.project_id}]:[])];
async function mrdReadTasks(meetingId){
  // The task screen shows completion before its Google save finishes.
  await window.KPTUGoogleTasks?.waitForPendingToggles?.();
  return mrdApi(mrdTaskEndpoint('linked')+'&meeting_id='+encodeURIComponent(meetingId));
}
function mrdCanEdit(m){return !!m&&(m.created_by===mrdUser?.id||['owner','admin','editor'].includes(mrdRole))}
// V93-RM1(2026-12-09 사용자 결정 '녹음 기능 전체 삭제, 녹음은 앱 밖에서만'): 머리 줄 [녹음](S61-36 REC-상세녹음)은 없앴다. 고치는 중 머리 줄은 [취소][저장]만.
function mrdCanDelete(m){return !!m&&(m.created_by===mrdUser?.id||['owner','admin'].includes(mrdRole))}
function mrdProjectOptions(selected=''){return window.KPTUProjectCatalog?.options(selected)||word('<option value="">사업영역 없음</option>')}
function mrdMeetingName(m){return String(m?.series_name||m?.title||'').trim()}
// 수정 창 짧은 이름 칸의 처음 값: 차수가 없는 회의만 종류 이름과 다른 제목을 짧은 이름으로 본다(차수가 있으면 예전 제목은 "기존 제목"으로만 보인다).
function mrdShortNameStart(m){const r=m?.round_no;return r!=null&&r!==''&&Number.isFinite(Number(r))?'':mrdLegacyTitle(m)}
function mrdLegacyTitle(m){const name=mrdMeetingName(m),title=String(m?.title||'').trim();return title&&name&&title!==name?title:''}
// MTG-참석인원칸(S56-31): 참석인원 줄은 [회의] 칸 기록이고 서버에 칸이 있을 때만. 상세는 한 건을 select=*로 읽으므로(mrdLoadMeeting)
// 그 행에 attendees 키가 있으면 칸이 있다 — 따로 묻는 요청을 보내지 않는다(쓰기 창은 report-links.js attendeesAvailable로 묻는다).
const mrdAttendeesOn=m=>!!m&&Object.hasOwn(m,'attendees')&&isMeetingKind(reportKindOf(m));
function mrdResultText(m){if(m?.transcript_text!=null&&String(m.transcript_text).length)return String(m.transcript_text);if(String(m?.decisions||'').trim())return `[기존 회의결과 기록]\n${m.decisions}`;return ''}
function mrdInstallModal(){if(document.querySelector('#meetingRoundDetailModal'))return;document.body.insertAdjacentHTML('beforeend',word(`<div id="meetingRoundDetailModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="mrdTitle"><div class="modal-card medium-card meeting-round-detail-card"><div class="modal-head"><div><h2 id="mrdTitle">사업 보고</h2><p id="mrdMeta" class="muted"></p></div><div class="mrd-head-ends head-btns"><button id="mrdMore" class="icon-btn" type="button" data-ctx="area" aria-haspopup="true" aria-expanded="false" aria-label="사업 보고 관리"><span class="more-dots" aria-hidden="true">⋯</span></button><button class="icon-btn" id="mrdClose" type="button" aria-label="닫기">×</button></div></div><div id="mrdLoading" class="mtg-note hidden" aria-live="polite"></div><div id="mrdLeave" class="mrd-leave hidden" role="alert"><span>수정한 내용을 저장할까요?</span><button id="mrdLeaveSave" class="mini" type="button">저장</button><button id="mrdLeaveDiscard" class="mini" type="button">저장 안 함</button></div><div id="mrdView"><section id="mrdResultSection" class="mrd-result-section hidden" data-drop-zone="result"><div class="mrd-text-head"><h3 id="mrdTextHead">회의 결과</h3><span id="mrdJoinTools" class="mrd-join-tools" hidden></span></div><div id="mrdResult" class="mrd-text mrd-result-text"></div></section><div id="mrdAreaView" class="mrd-area-view" hidden></div><section id="mrdSpecialSection" class="mrd-special-section hidden"><details id="mrdSpecialFold" class="mrd-special-fold" open><summary class="mrd-text-head"><h3 id="mrdSpecialHead">특이사항</h3></summary><div id="mrdSpecial" class="mrd-text mrd-special-text"></div></details></section><section class="mrd-followup-section mtg-group" aria-labelledby="mrdTasksHead"><div class="mtg-group-head"><h3 id="mrdTasksHead">후속 할 일</h3><button id="mrdAddTask" class="mtg-add-plus icon-btn" type="button" aria-label="후속 할 일 추가" aria-expanded="false" aria-controls="mrdTaskForm">+</button></div><div id="mrdTaskForm" class="mtg-task-line hidden" data-enter-save><input id="mrdTaskTitle" type="text" placeholder="후속 할 일" aria-label="후속 할 일"><span class="due-chip"><input id="mrdTaskDue" class="due-chip-input" type="date" aria-label="기한"><span class="due-chip-label" aria-hidden="true">기한 ▾</span></span><button id="mrdTaskSave" data-enter-save-submit class="mtg-line-add secondary" type="button">추가</button><button id="mrdTaskCancel" class="mtg-line-cancel secondary hidden" type="button">취소</button><div id="mrdTaskStatus" class="status"></div></div><div id="mrdTodoCand" class="inbox-todo-host mrd-todo-cand" hidden></div><div id="mrdTasks" class="gt-linked gt-list mtg-task-list"></div></section></div><div id="mrdEditor" class="hidden" data-enter-save="#mrdSaveEdit"><fieldset class="meeting-entry-section has-cols"><legend>기본정보</legend><label><span id="mrdEditTitleLabel">회의명</span><input id="mrdEditTitle" type="text"></label><div class="two-col"><label>차수<input id="mrdEditRound" type="number" min="1" placeholder="예: 8"></label><label><span>짧은 이름 <span class="optional">차수가 없을 때</span></span><input id="mrdEditShortName" type="text" maxlength="40" placeholder="예: 파생 간담회"></label></div><div class="two-col"><label>일시<input id="mrdEditAt" type="hidden" data-datetime-input="일시"></label><label id="mrdEditLocationRow" hidden>장소<input id="mrdEditLocation" type="text" maxlength="200"></label></div><label>연결할 곳<button id="mrdEditPlaces" class="secondary field-btn" type="button" aria-haspopup="dialog">연결 안 함</button></label><select id="mrdEditProject" hidden aria-hidden="true" tabindex="-1"></select><div id="mrdEditArea" hidden></div><div id="mrdEditSummaries" class="report-link-summaries" hidden></div></fieldset><fieldset class="meeting-entry-section"><legend data-rw="mrdEditLegend">회의 결과</legend><label id="mrdEditAttendeesRow" hidden>참석인원<input id="mrdEditAttendees" type="text" maxlength="200" placeholder="예: 12명 (위원장 외 11명)"></label><label data-drop-zone="result"><span><span id="mrdEditTextLabel">회의 결과</span></span><textarea data-autogrow id="mrdEditTranscript" rows="10"></textarea></label>
<label id="mrdEditNotesRow"><span><span id="mrdEditNotesLabel">특이사항</span></span><textarea data-autogrow id="mrdEditNotes" rows="4"></textarea></label></fieldset><div id="mrdEditFoot" class="modal-action-footer"><div id="mrdEditStatus" class="status"></div><div id="mrdEditActions" class="mrd-editor-actions"><button id="mrdCancelEdit" class="secondary" type="button">취소</button><button id="mrdSaveEdit" data-enter-save-submit class="primary" type="button">수정 저장</button></div></div></div><div id="mrdAttach" class="mrd-attach"><section class="mrd-photo-section mtg-group" id="mrdPhotoSection" data-drop-zone="photo" aria-labelledby="mrdPhotosHead"><div class="mtg-group-head"><h3 id="mrdPhotosHead">사진</h3><button id="mrdPickPhotos" class="mtg-add-plus icon-btn" type="button" aria-label="사진 선택">+</button><input id="mrdPhotoInput" type="file" accept="image/*" multiple hidden></div><div id="mrdTimePhotos" hidden></div><div id="mrdPhotos" class="act-photo-grid" hidden></div><div id="mrdPhotoRows" hidden></div><div id="mrdPhotoStatus" class="status" role="status" aria-live="polite"></div></section><section class="mrd-material-section mtg-group" data-drop-zone="material" aria-labelledby="mrdMaterialsHead"><div class="mtg-group-head"><h3 id="mrdMaterialsHead">회의자료</h3><button id="mrdPickFiles" class="mtg-add-plus icon-btn" type="button" aria-label="회의자료 파일 선택">+</button></div><div id="mrdMaterials" class="mtg-file-list"></div><div id="mrdDropRows" hidden></div><div id="mrdStatus" class="status" role="status" aria-live="polite"></div></section><section id="mrdLinks" class="link-box mrd-links" aria-label="연결" hidden></section><section id="mrdMemos" class="memo-th mrd-memos" data-mrd-memos aria-label="댓글"></section></div></div></div>`));bindDateTimeFields(document.querySelector('#meetingRoundDetailModal'));mrdRoundRows=createFieldRows(['mrdEditRound','mrdEditShortName']);document.querySelector('#mrdClose').onclick=mrdClose;document.querySelector('#mrdMore').onclick=e=>mrdEnsureMoreMenu().open(e.currentTarget);document.querySelector('#mrdPickFiles').onclick=e=>void mrdOpenAddMenu(e.currentTarget);document.querySelector('#mrdPickPhotos').onclick=()=>document.querySelector('#mrdPhotoInput').click();document.querySelector('#mrdPhotoInput').onchange=e=>{const input=e.currentTarget,files=Array.from(input.files||[]);input.value='';void mrdAddPhotos(files)};document.querySelector('#mrdEditPlaces').onclick=e=>void mrdChoosePlaces(e.currentTarget);document.querySelector('#mrdCancelEdit').onclick=()=>mrdSetEdit(false);document.querySelector('#mrdSaveEdit').onclick=mrdSaveEdit;document.querySelector('#mrdLeaveSave').onclick=async()=>{const next=mrdLeaveNext;mrdLeaveClear();await mrdSaveEdit();if(!mrdEditor&&next)next()};document.querySelector('#mrdLeaveDiscard').onclick=()=>{const next=mrdLeaveNext;mrdLeaveClear();mrdSetEdit(false);if(next)next()};document.querySelector('#mrdAddTask').onclick=mrdToggleTaskForm;bindDue(document.querySelector('#mrdTaskDue'));{const card=document.querySelector('#meetingRoundDetailModal .meeting-round-detail-card');bindDropTarget(card,(files,e)=>void mrdDropFiles(files,e),()=>!!mrdCurrent&&mrdCanEdit(mrdCurrent));bindDropZones(card,{face:mrdDropFace})}document.querySelector('#mrdTaskCancel').onclick=mrdResetTaskForm;document.querySelector('#mrdTaskSave').onclick=mrdSaveTask;document.querySelector('#mrdTasks').addEventListener('click',mrdTaskClick);mrdTodos=mountMeetingTodos({host:document.querySelector('#mrdTodoCand'),meetingId:()=>mrdCurrent?.id||'',onTasksChanged:mrdRefreshTasks});mrdMountEditDocs=mountRecordDocsLater('meetings',[['#mrdEditTranscript',{title:'결과 원문 크게 쓰기'}],['#mrdEditNotes',{title:'특이사항 크게 쓰기'}]])}
// V93-PF1(요청 3880): 고치기 칸의 두 편집기는 사업 관리 첫 그림 앞에서 만들지 않는다 — 화면이 보인 뒤 쉬는 틈에, 또는 [수정]을 누를 때(mrdStartEdit) 붙인다.
let mrdMountEditDocs=()=>{};
// MTG-프로젝트합치기 3단계: 창은 이 모듈을 불러올 때 body 끝에 붙는다. 사업 보고 화면을 먼저 열고 사업영역 관리로 가면 프로젝트 창(같은 z-index)이 뒤에 붙어
// 그 위에서 연 이 창을 덮었다. 팝업으로 새로 열 때 body 끝으로 옮겨, 연 순서대로 위에 오게 한다(칸에 앉은 상태는 mrdOpenMeeting이 먼저 mrdUndock으로 내린다).
function mrdOpen(){const m=document.querySelector('#meetingRoundDetailModal'),wasHidden=m.classList.contains('hidden'),trigger=document.activeElement;if(wasHidden&&!mrdDocked&&m.parentElement===document.body&&m!==document.body.lastElementChild)document.body.append(m);m.classList.remove('hidden');m.setAttribute('aria-hidden','false');if(wasHidden)window.KPTUA11y?.dialog.activate(m,{trigger,initialFocus:'#mrdClose',onRequestClose:mrdClose})}
function mrdClose(){const m=document.querySelector('#meetingRoundDetailModal');if(m.kptuStep&&!mrdDocked){void mrdLeaveEdit().then(()=>m.kptuStep?.());return}/* 앞 기록 위에 담은 것이면 닫기 = 그 기록으로(link-open.js) */mrdRequestEpoch++;if(!mrdDocked){m.classList.add('hidden');m.setAttribute('aria-hidden','true');window.KPTUA11y?.dialog.deactivate(m,{restoreFocus:true,fallbackFocus:'#newMeetingBtn'})}m.dataset.meetingId='';mrdCurrent=null;mrdTodos?.close();mrdMoreMenu?.close();mrdTasks=[];mrdResetTaskForm();mrdSetEdit(false);if(mrdDocked)mrdShowLoading(true);else window.dispatchEvent(new CustomEvent('kptu:report-pane-free'))}
// MTG-보고창정리: 제목 줄 오른쪽 ⋯ 하나가 [수정]·[종류 바꾸기]·[삭제]를 가진다. 우클릭은 공용 context-menu.js가 이 ⋯(data-ctx="area")를 눌러 같은 메뉴를 연다.
// 메뉴 부품은 후속 할 일 ⋯와 같은 공용 앵커 메뉴(anchored-menu.js). 삭제는 기존 휴지통 흐름(mrdDeleteMeeting)을 그대로 쓴다.
let mrdRoundRows=null,mrdMoreMenu=null;
// MTG-고치기바로: 이 창(#meetingRoundDetailModal) 요소 하나가 두 곳에 앉는다. ① 팝업(폰·다른 화면 위) ② PC 사업 보고 화면의 세 번째 칸(붙임, dock).
// 프로젝트(project-system-v3.js)·할 일(google-tasks.js) 화면의 붙임과 같은 방식이다: 요소를 옮기고 겉모양만 칸에 맞춘다. 두 벌을 그리지 않는다.
// 옮기는 곳은 mrdDock·mrdUndock 둘뿐이고, 칸을 그리는 team.js가 다시 그릴 때마다 내렸다가 다시 앉힌다.
let mrdDocked=false,mrdActionsTop=false,mrdEditBase='',mrdLeaveNext=null,mrdEditHistory=false,mrdSkipPop=0,mrdMemo=null,mrdSeating=false; // mrdSeating = 창으로 보던 그 보고를 칸에 앉히는 중(닫는 것이 아님 — 고치던 글을 지킨다)
const mrdModalEl=()=>document.querySelector('#meetingRoundDetailModal');
const mrdSaveLabel=()=>mrdDocked?'저장':'수정 저장';
function mrdPaintMore(editing=false){const b=document.querySelector('#mrdMore');if(b)b.classList.toggle('hidden',editing||!mrdCurrent||!(mrdCanEdit(mrdCurrent)||mrdCanDelete(mrdCurrent)))}
// BIZ-달력우클릭창뜸(S58-16): 같은 메뉴를 창 밖 줄(달력 칸 안 제목·그날 목록 줄·'+n' 그날 창 줄·[사진] 보기 머리)에서도 연다(mrdMenuAt).
// 메뉴의 주인 보고: 창 안 ⋯(#mrdMore)면 창에 뜬 보고(mrdCurrent), 창 밖 줄이면 그 줄을 누를 때 한 줄 읽은 보고(mrdOutside — 창·mrdCurrent는 건드리지 않음).
// 항목·순서·동작은 하나다. 상자는 누른 것이 든 창 안(보고 창·그날 창), 창 밖이면 body에 둔다(row-menu.js와 같은 규칙).
let mrdOutside=null,mrdOutsideSeq=0;
// STAB113b: 창 밖 줄을 누른 뒤 그 보고 한 줄을 읽는 동안(mrdMenuAt)의 '열 메뉴'(mrdOutsidePending = {id, trigger}). 읽는 사이 그 줄을 그린 쪽이 다시 그리면
// (저장 뒤 달력 다시 그리기 등) 누른 줄이 떨어지는데, 열린 메뉴와 같은 길(keepMenus → follow)로 같은 보고의 새 줄로 옮겨 그 줄에 연다(새 줄이 없으면 열지 않음).
let mrdOutsidePending=null;
const mrdMenuOut=trigger=>trigger&&mrdOutside?.trigger===trigger?mrdOutside:null;
const mrdMenuMeeting=trigger=>mrdMenuOut(trigger)?.meeting||mrdCurrent;
// MENU-자리나머지: 창 밖 줄에서 연 메뉴(mrdOutside)를, 그 줄을 그린 쪽(team.js 사업 보고 목록·달력·사진, 그날 창)이 다시 그린 뒤 같은 보고의 새 줄로 옮긴다(anchored-menu keepMenus에 넘김).
// 메뉴 주인 판단(mrdMenuOut — trigger 동일성)이 새 줄에서도 맞도록 mrdOutside.trigger도 함께 바꾼다. 창 안 ⋯(#mrdMore)로 연 메뉴는 건드리지 않는다.
const mrdOutsideFollower={
  get active(){const a=mrdMoreMenu?.active;return a&&mrdMenuOut(a.trigger)?a:mrdOutsidePending},
  follow(find){const a=mrdMoreMenu?.active,out=a&&mrdMenuOut(a.trigger);
    if(!out){const p=mrdOutsidePending;if(!p||p.trigger?.isConnected)return;const next=find(p.id,p.trigger);p.trigger=next?.isConnected&&next.getClientRects().length?next:null;return}
    if(a.trigger.isConnected)return;
    mrdMoreMenu.follow((id,old)=>{const next=find(id,old);if(next&&mrdOutside===out)out.trigger=next;return next})}
};
function mrdEnsureMoreMenu(){
  if(mrdMoreMenu)return mrdMoreMenu;
  const can=m=>!!m&&(mrdCanEdit(m)||mrdCanDelete(m));
  mrdMoreMenu=createAnchoredMenu({id:'mrdMoreMenu',className:'gt-task-menu mrd-more-menu',label:word('사업 보고 관리'),historyKey:'kptuMeetingDetailMenu',parent:trigger=>trigger.closest('#meetingRoundDetailModal,[role="dialog"]')||document.body,key:trigger=>mrdMenuMeeting(trigger)?.id||'',
    canOpen:trigger=>can(mrdMenuMeeting(trigger)),
    // REC-한회의로잇기 PR-4(시안 ④): [회의] 보고면 [다른 보고에 합치기], 마지막 적용이 합치기인 보고면 [두 보고로 되돌리기](설계 3-5 '합친 보고 ⋯').
    // 그릴지·고르기·시작·되돌리기는 meeting-join.js 하나(서버가 잇기를 모르면 그리지 않음). 여기 한 곳에 더하면 목록·달력·상세 세 곳에 뜬다.
    // 항목은 공용 작은 메뉴(gt-task-menu)의 줄 하나씩 — 같은 모양을 한 함수로 그린다.
    // MU3(요청 3873): [종류 바꾸기] 바로 아래 [사업영역 바꾸기] — 서버에 꼬리표 칸이 있는 보고(읽은 줄에 business_area_id 키)만(쓰기·수정 창 칸과 같은 판단).
    render:()=>{const m=mrdMenuMeeting(mrdMoreMenu.active?.trigger),join=window.KPTUMeetingJoin,edit=mrdCanEdit(m),item=(act,label,cls='')=>`<button type="button"${cls?` class="${cls}"`:''} data-mrd-more="${act}">${label}</button>`;
      return [edit?item('edit','수정')+item('kind','종류 바꾸기'):'',edit&&mrdAreaOn(m)?item('area',word('사업영역 바꾸기')):'',edit&&join?.canMerge?.(m)?item('merge','다른 보고에 합치기'):'',edit&&join?.unmergeRow?.(m)?item('unmerge','두 보고로 되돌리기'):'',mrdCanDelete(m)?item('delete','삭제','gt-menu-danger'):''].join('')},
    // PRESS-성명초안삭제(11/09 사용자 결정): [성명 초안 만들기]는 기능째 삭제했다. MTG-종류바꾸기이름(11/09): [칸 바꾸기] → [종류 바꾸기].
    onAction:(button,active)=>{const act=button.dataset.mrdMore,out=mrdMenuOut(active.trigger);if(act==='edit'){if(out)void mrdOutsideEdit(out);else mrdStartEdit()}else if(act==='kind')mrdChangeKind(active.trigger,out);else if(act==='area')void mrdChangeArea(active.trigger,out);else if(act==='delete')void mrdDeleteMeeting(out);else if(act==='merge'||act==='unmerge'){const m=out?out.meeting:mrdCurrent,join=window.KPTUMeetingJoin;if(m)void (act==='merge'?join?.merge?.(m,active.trigger):join?.unmerge?.(m,active.trigger))}}});
  return mrdMoreMenu;
}
function mrdSetEdit(on){if(!on){mrdEditSequence++;mrdEditor=null;mrdSummaries?.clear();mrdLeaveClear();mrdEditHistoryEnd()}document.querySelector('#mrdView')?.classList.toggle('hidden',on);document.querySelector('#mrdEditor')?.classList.toggle('hidden',!on);mrdPaintMore(on);mrdPlaceActions(on)}
// HOTFIX2-회의칸깨짐(S48-63): 사진·회의자료(첨부) 칸은 보기(#mrdView)·고치기(#mrdEditor) 옆의 #mrdAttach 한 곳에 항상 있다(한 영역 한 주인).
// 예전(HOTFIX-회의첨부칸)에는 [수정]을 누를 때마다 요소를 #mrdEditAttach 틀로 옮겨 틀이 빈 채 어긋났다. 이제 옮기지 않고, 불러오는 중에만 감춘다.
function mrdResetTaskForm(){mrdEditingTask=null;const f=document.querySelector('#mrdTaskForm');f?.classList.add('hidden');document.querySelector('#mrdAddTask')?.setAttribute('aria-expanded','false');const title=document.querySelector('#mrdTaskTitle'),due=document.querySelector('#mrdTaskDue'),save=document.querySelector('#mrdTaskSave'),st=document.querySelector('#mrdTaskStatus');if(title)title.value='';if(due){due.value='';paintDue(due)}if(save){save.textContent='추가';save.disabled=mrdSavingTask}document.querySelector('#mrdTaskCancel')?.classList.add('hidden');document.querySelector('#mrdMakeTodos')?.removeAttribute('hidden');if(st){st.textContent='';st.className='status'}}
function mrdOpenTaskForm(task=null){if(!mrdCurrent||!mrdCanEdit(mrdCurrent))return;mrdEditingTask=task;const f=document.querySelector('#mrdTaskForm');f?.classList.remove('hidden');document.querySelector('#mrdAddTask')?.setAttribute('aria-expanded','true');document.querySelector('#mrdTaskTitle').value=task?.title||'';const due=document.querySelector('#mrdTaskDue');due.value=mrdDueDateValue(task?.due);paintDue(due);document.querySelector('#mrdTaskSave').textContent=task?'저장':'추가';document.querySelector('#mrdTaskCancel')?.classList.toggle('hidden',!task);const st=document.querySelector('#mrdTaskStatus');st.textContent='';st.className='status';queueMicrotask(()=>document.querySelector('#mrdTaskTitle')?.focus())}
// UI-회의결과창정리: 제목 옆 작은 +는 입력 한 줄을 열고 닫는다(수정 중이면 새 할 일 입력으로 바꾼다).
function mrdToggleTaskForm(){const open=!document.querySelector('#mrdTaskForm')?.classList.contains('hidden');if(open&&!mrdEditingTask){mrdResetTaskForm();document.querySelector('#mrdAddTask')?.focus();return}mrdOpenTaskForm()}
// 같은 목록을 다시 그리지 않는다: 완료 동그라미는 먼저 그리고 저장 뒤 다시 읽는데, 결과가 같으면 그 사이 연 ⋯ 메뉴를 닫지 않는다(한 구역 한 번 그리기).
// STAB(S57-19): '같음'은 방금 끝낸 줄의 체크 움직임 속성(data-check-pop — 지난 시간이 값에 들어가 그릴 때마다 다르다)을 뺀 내용으로 본다.
// 그 속성 때문에 저장 뒤 다시 읽은 목록이 늘 '다름'이 되어 줄을 통째로 다시 그리며 그 사이 연 ⋯ 메뉴를 닫았다. 같은 내용이면 줄은 그대로 두고 움직임만 그 자리에 건다.
let mrdTasksDrawn=null;
function mrdRenderTasks(){const box=document.querySelector('#mrdTasks');if(!box)return;const editable=mrdCanEdit(mrdCurrent);const draw=pop=>mrdTasks.length?mrdTasks.map(t=>{const id=mrdEsc(t.id),done=t.status==='completed';return taskLineHtml({cls:'gt-side-row',attrs:`data-mrd-task="${id}" data-task-inline-row${pop&&done?checkPopAttr(t.id):''}`,title:t.title,day:mrdDueDateValue(t.due),done,openCls:'mrd-task-main',
    check:`data-mrd-task-toggle="${id}"`,open:editable?`data-mrd-task-edit="${id}"`:'',more:editable?`data-mrd-task-menu="${id}" aria-controls="mrdTaskMenu"`:''})}).join(''):'',html=draw(false); // S59-20: 후속 할 일이 하나도 없으면 칸 제목 [+]만 둔다('없음' 글자를 따로 붙이지 않음 — 사진 칸과 같은 빈 칸 규칙)
  document.querySelector('#mrdAddTask')?.classList.toggle('hidden',!editable);if(mrdTasksDrawn?.box===box&&mrdTasksDrawn.html===html&&!box.querySelector('[disabled]')){for(const t of mrdTasks)if(t.status==='completed')applyCheckPop(box.querySelector(`[data-mrd-task="${CSS.escape(t.id)}"]`),t.id);return}keepMenus(mrdTaskMenu?[mrdTaskMenu]:[],{attrs:['data-mrd-task-menu'],root:box},()=>{box.innerHTML=draw(true)});mrdTasksDrawn={box,html}} // MENU-자리나머지: 연 ⋯ 메뉴는 닫지 않고 같은 할 일의 새 ⋯에 붙인다(없어지면 닫힘, 공용 keepMenus)
// [할 일로]로 Google 할 일이 생기면 이 창의 후속 할 일 목록만 다시 읽는다(창을 다시 열지 않음).
async function mrdRefreshTasks(){const meeting=mrdCurrent,epoch=mrdRequestEpoch;if(!meeting)return;try{const r=await mrdReadTasks(meeting.id);if(epoch!==mrdRequestEpoch||mrdCurrent?.id!==meeting.id)return;mrdTasks=r?.tasks||[];mrdRenderTasks()}catch(e){console.warn('meeting task refresh failed',e)}}
// 할 일 화면과 같은 ⋯ 메뉴(수정·삭제). 창 안에 붙여 포커스가 창을 벗어나지 않게 한다.
let mrdTaskMenu=null;
function mrdEnsureTaskMenu(){if(mrdTaskMenu)return mrdTaskMenu;mrdTaskMenu=createAnchoredMenu({id:'mrdTaskMenu',className:'gt-task-menu',label:'후속 할 일 관리',historyKey:'kptuMeetingTaskMenu',parent:document.querySelector('#meetingRoundDetailModal'),key:trigger=>trigger.dataset.mrdTaskMenu,canOpen:()=>mrdCanEdit(mrdCurrent),render:()=>'<button type="button" data-mrd-menu-action="edit">수정</button><button type="button" class="gt-menu-danger" data-mrd-menu-action="delete">삭제</button>',onAction:(button,active)=>{const t=mrdTasks.find(x=>x.id===active.id);if(!t)return;if(button.dataset.mrdMenuAction==='edit')mrdOpenTaskForm(t);else mrdDeleteTask(t,active.trigger)}});return mrdTaskMenu}
async function mrdSaveTask(){if(mrdSavingTask||!mrdCurrent)return;const meeting=mrdCurrent,task=mrdEditingTask,epoch=mrdRequestEpoch;const title=document.querySelector('#mrdTaskTitle')?.value.trim()||'',due=document.querySelector('#mrdTaskDue')?.value||'',st=document.querySelector('#mrdTaskStatus'),btn=document.querySelector('#mrdTaskSave');if(!title){st.textContent='할 일을 입력해 주세요.';st.className='status error';return}mrdSavingTask=true;btn.disabled=true;st.textContent=task?'수정 중…':'등록 중…';st.className='status';const stillCurrent=()=>epoch===mrdRequestEpoch&&mrdCurrent?.id===meeting.id;try{const action=task?'update':'create',body=task?{action,task_id:task.id,task_list_id:task.taskListId||null,title,due:due||null,notes:task.notes||''}:{action,title,due:due||null,notes:'',links:mrdTaskLinks(meeting)};const result=await mrdApi(mrdTaskEndpoint(action),{method:'POST',body});if(!task)noteTaskMade(result?.task,{links:body.links||[]});if(result?.link_error)throw new Error(word('Google 할 일은 만들었지만 사업 보고 연결을 저장하지 못했어요.'));window.dispatchEvent(new CustomEvent('kptu:tasks-changed'));if(!stillCurrent())return;mrdResetTaskForm();await mrdReload(meeting.id)}catch(e){if(stillCurrent()){st.textContent=e.message||String(e);st.className='status error'}}finally{mrdSavingTask=false;btn.disabled=false}}
async function mrdTaskClick(e){
  const mb=e.target.closest('[data-mrd-task-menu]');
  if(mb){mrdEnsureTaskMenu().open(mb);return}
  const eb=e.target.closest('[data-mrd-task-edit]');
  if(eb){const t=mrdTasks.find(x=>x.id===eb.dataset.mrdTaskEdit);if(t)mrdOpenTaskForm(t);return}
  const tb=e.target.closest('[data-mrd-task-toggle]');
  if(tb){
    const t=mrdTasks.find(x=>x.id===tb.dataset.mrdTaskToggle),meeting=mrdCurrent,epoch=mrdRequestEpoch,g=window.KPTUGoogleTasks;
    if(!t||!meeting||!g?.toggleTask)return;
    const want=t.status!=='completed',seq=(mrdTaskToggleSeq.get(t.id)||0)+1;
    mrdTaskToggleSeq.set(t.id,seq);
    mrdTasks=mrdTasks.map(x=>x.id===t.id?{...x,status:want?'completed':'needsAction',completed:want?new Date().toISOString():null}:x);
    mrdRenderTasks();
    try{
      await g.toggleTask(t);
      if(epoch!==mrdRequestEpoch||mrdCurrent?.id!==meeting.id||mrdTaskToggleSeq.get(t.id)!==seq)return;
      await mrdReload(meeting.id);
      const saved=mrdTasks.find(x=>x.id===t.id);
      if(saved&&(saved.status==='completed')!==want)notify(want?'완료를 저장하지 못해 되돌렸습니다':'완료 취소를 저장하지 못해 되돌렸습니다',{error:true});
      else window.dispatchEvent(new CustomEvent('kptu:tasks-changed'));
    }catch(err){if(epoch===mrdRequestEpoch&&mrdCurrent?.id===meeting.id)notify(err.message||String(err),{error:true})}
    return;
  }
}
async function mrdDeleteTask(t,trigger){const meeting=mrdCurrent,epoch=mrdRequestEpoch;if(!t||!meeting)return;if(!(await askConfirm(trigger||document.activeElement,{text:`“${t.title}” Google 할 일을 삭제할까요?`,ok:'삭제',danger:true}))||epoch!==mrdRequestEpoch||mrdCurrent?.id!==meeting.id||trigger?.disabled)return;if(trigger)trigger.disabled=true;try{await mrdApi(mrdTaskEndpoint('delete'),{method:'POST',body:{action:'delete',task_id:t.id,task_list_id:t.taskListId||null}});window.dispatchEvent(new CustomEvent('kptu:tasks-changed'));if(epoch===mrdRequestEpoch&&mrdCurrent?.id===meeting.id)await mrdReload(meeting.id)}catch(err){if(epoch===mrdRequestEpoch&&mrdCurrent?.id===meeting.id){notify(err.message||String(err),{error:true});if(trigger)trigger.disabled=false}}}
// FILE-누르면동작: 자료 줄을 누르면 종류별 동작(file-actions.js). docs는 이 창이 그린 자료 목록.
async function mrdDownload(id,docs=[]){const d=docs.find(x=>x.id===id);if(!d)return;await pressFile(meetingFileFile(d),{api:mrdApi,onError:m=>notify(m,{error:true})})}
const mrdRename=d=>d?.file_id&&d.file_name?renameMenuAttrs({target:'document',id:d.id,driveId:d.file_id,name:d.file_name}):'';
function mrdRenderMaterials(allDocs){
    // ACT-사진 3단계: 그림은 '사진' 줄(작은 그림), 나머지는 아래 자료 줄. 같은 자료 목록을 그리는 곳만 둘로 나눈다.
    const {photos,files:docs}=splitPhotoDocs(allDocs);mrdRenderPhotos(photos,allDocs);
    // UI-회의결과창정리: 파일 한 줄(종류·이름·크기). 이름을 누르면 종류별 동작, ⋯는 [Drive에서 열기]·[내려받기](FILE-사업보고⋯)·[이름 수정](FILE-이름고치기연필먹통)·[빼기]·[삭제](FILE-첨부삭제 결정 3).
    document.querySelector('#mrdMaterials').innerHTML=(docs||[]).length?docs.map(d=>{const name=d.file_name||d.title;return fileLine({name,meta:[d.title&&d.title!==name?d.title:'',d.file_size?Math.max(1,Math.round(d.file_size/1024))+'KB':''].filter(Boolean).join(' · '),cls:'mrd-file-row',attrs:` data-fr-row data-mrd-doc-row="${mrdEsc(d.id)}"`,end:`<button class="file-line-open" type="button" data-mrd-download="${mrdEsc(d.id)}" aria-label="${mrdEsc(name)} 열기"></button>${fileMoreHtml(d,name,'',mrdRename(d),mrdFileOwn(d,name))}`})}).join(''):''; // S59-20: 회의자료가 하나도 없으면 칸 제목 [+]만 둔다(후속 할 일·사진 칸과 같은 빈 칸 규칙)
    // ATT-이름고치기: 이름 글자(두 번 누르기·꾹 누르기)와 ⋯ [이름 수정]으로 파일 이름을 그 자리에서 고친다(file-rename.js, ✎는 따로 두지 않는다). 자료는 고친 뒤 kptu:documents-changed로 다시 읽는다.
    document.querySelectorAll('#mrdMaterials [data-mrd-doc-row]').forEach(row=>{const d=(docs||[]).find(x=>x.id===row.dataset.mrdDocRow);if(d?.file_id&&d.file_name)markRenameHost(row.querySelector('.file-line-main b'),{target:'document',id:d.id,driveId:d.file_id,name:d.file_name})});
    document.querySelectorAll('#mrdMaterials [data-mrd-delete-document]').forEach(b=>b.onclick=e=>{e.stopPropagation();const box=b.closest('details');box?.removeAttribute('open');return mrdDeleteMaterial(b,allDocs)});
    document.querySelectorAll('#mrdMaterials [data-mrd-detach-document]').forEach(b=>b.onclick=e=>{e.stopPropagation();const box=b.closest('details');box?.removeAttribute('open');return mrdDetachMaterial(b,allDocs,box?.querySelector('summary'))});
    document.querySelectorAll('[data-mrd-download]').forEach(b=>b.onclick=e=>{e.stopPropagation();mrdDownload(b.dataset.mrdDownload,docs)});
}
// FILE-첨부삭제 ② 뒤 결정 3(2026-11-11 사용자 '추천대로'): 자료 줄 끝 ×(지우기)를 없애고 같은 줄 ⋯ 안에 [빼기]·[삭제]로 나눈다.
// [빼기] = 이 회의(사업 보고)에서만 떼기 — 자료실 자료·Drive 파일은 그대로. 담당조직 자료 [조직에서 빼기]와 같은 서버 길(app_documents PATCH,
// 내 작업공간·이 회의에 붙은 줄만, 소유자 확인은 DB RLS). [삭제] = 업무 자료 휴지통으로(library-trash.js, 묻지 않고 되돌리기 알림 — Drive 원본은 그대로).
// V91-MU1 ②(파일 줄 ⋯ 한 표, file-actions.js FILE_ROW_ORDER): [빼기]·[삭제]는 공용 표가 [열기]·[내려받기]·[이름 바꾸기] 뒤 가는 선 아래에 그린다.
// 열기·내려받기가 없는 옛 자료도 [빼기]·[삭제]가 있어 ⋯가 생긴다. 누르기는 위 data-mrd-detach-document·data-mrd-delete-document 처리 그대로.
function mrdFileOwn(d,name){return d?.id?{remove:`data-mrd-detach-document="${mrdEsc(d.id)}"`,del:`data-mrd-delete-document="${mrdEsc(d.id)}"`,removeAria:`${name} 이 보고에서 빼기`,delAria:`${name} 삭제`}:{}}
async function mrdDeleteMaterial(button,docs){
  if(button.disabled)return false;
  return mrdDeleteDocumentById(button.dataset.mrdDeleteDocument,docs,button);
}
let mrdDetaching=false;
function mrdDetachMaterial(button,docs,anchor=null){return mrdDetachDocumentById(button.dataset.mrdDetachDocument,docs,{button,anchor})}
// [빼기] 한 길: 자료 줄 ⋯ [빼기]와 사진 크게 보기 ⋯ [빼기](S67-39 요청 B)가 같이 쓴다. 이 보고 칸(meeting_id)만 비우고(내 작업공간·이 보고에 붙은 줄만, 소유자 확인은 DB RLS),
// 자료실 자료·Drive 원본·사진 메뉴의 사진은 그대로. 끝나면 [되돌리기] 작은 알림(공용 offerUndoNotice — 연결 해제와 같은 모양) = 아직 어느 보고에도 안 붙은 그 줄만 다시 이 보고에.
async function mrdDetachDocumentById(id,docs,{button=null,anchor=null}={}){
  const meeting=mrdCurrent,epoch=mrdRequestEpoch,scope=mrdDeleteScope();
  if(button?.disabled||mrdDetaching||!id||!meeting?.id)return false;
  if(!scope){notify('로그인 세션을 확인하지 못했어요.',{error:true,note:'다시 로그인한 뒤 자료 목록을 확인해 주세요.'});return false}
  const d=docs.find(x=>x.id===id);if(!d||d.workspace_id!==scope.workspace)return false;
  const name=d.file_name||d.title||'자료',kind=splitPhotoDocs([d]).photos.length?'photo':'file';
  if(!(await askConfirm(anchor||button||document.activeElement,detachAsk(name,kind)))||epoch!==mrdRequestEpoch||mrdCurrent?.id!==meeting.id)return false;
  mrdDetaching=true;if(button)button.disabled=true;
  const at=(meetingId,filter)=>`/rest/v1/app_documents?id=eq.${encodeURIComponent(id)}&workspace_id=eq.${encodeURIComponent(scope.workspace)}&meeting_id=${filter}&select=id,meeting_id`;
  const changed=()=>window.dispatchEvent(new CustomEvent('kptu:documents-changed',{detail:{project_id:meeting.project_id||null,meeting_id:meeting.id}}));
  try{
    const rows=await mrdApi(at(meeting.id,'eq.'+encodeURIComponent(meeting.id)),{method:'PATCH',body:{meeting_id:null,updated_at:new Date().toISOString()},prefer:'return=representation'});
    if(!Array.isArray(rows)||rows.length!==1||rows[0]?.id!==id||rows[0]?.meeting_id!==null)throw new Error('뺀 결과를 확인하지 못했어요. 업무 자료에서 확인해 주세요.');
    changed();
    offerUndoNotice({text:detachDone(kind),onUndo:async()=>{
      if(mrdDeleteScope()?.workspace!==scope.workspace)return {status:'stale'};
      try{const back=await mrdApi(at(meeting.id,'is.null'),{method:'PATCH',body:{meeting_id:meeting.id,updated_at:new Date().toISOString()},prefer:'return=representation'});
        if(!Array.isArray(back)||back[0]?.meeting_id!==meeting.id)return {status:'failed',message:'그사이 다른 보고에 붙어 되돌리지 못했어요.'};
        changed();return {status:'restored',message:'다시 붙였어요.'}}
      catch{return {status:'failed',message:'되돌리지 못했어요. 보고를 다시 열어 확인해 주세요.'}}
    }});
    return true;
  }catch(e){notify(e?.message||'자료를 빼지 못했어요.',{error:true,note:'아무것도 바뀌지 않았을 수 있어요. 업무 자료에서 확인해 주세요.'});return false}
  finally{mrdDetaching=false;if(button)button.disabled=false}
}
// S67-39 요청 A: 자료 칸 [+] = 작은 메뉴 [기기에서 올리기](지금까지의 자료실 올리기 창)·[자료실에서 선택](이미 있는 자료를 이 보고에 붙임, 다시 올리기 없음).
async function mrdOpenAddMenu(btn){
  const m=mrdCurrent;if(!m||!btn||!mrdCanEdit(m))return;
  let pick;try{pick=await import('./report-library-pick.js')}catch{void mrdAddFiles([]);return}
  if(mrdCurrent?.id!==m.id)return;
  pick.openAddMenu(btn,{device:()=>void mrdAddFiles([]),library:()=>void pick.pickFromLibrary(btn,{meetingId:m.id,onPick:docs=>{if(mrdCurrent?.id!==m.id||!mrdCanEdit(mrdCurrent))return;void pick.attachToReport(m,docs.map(d=>d.id))}})});
}
// 자료 줄 ×와 사진 크게 보기 ⋯ [지우기]가 같은 삭제 길 하나를 쓴다. 지웠으면 true.
async function mrdDeleteDocumentById(id,docs,button=null){
  const scope=mrdDeleteScope(),meetingId=mrdCurrent?.id;
  if(typeof id!=='string'||!id.trim())return false;
  if(!scope){notify('로그인 세션을 확인하지 못했어요.',{error:true,note:'다시 로그인한 뒤 자료 목록과 원본 상태를 먼저 확인해 주세요.'});return false}
  const token=Object.freeze({id,scope:Object.freeze(scope),meetingId,requestEpoch:mrdRequestEpoch});
  mrdDeleteTokens.add(token);
  const isCurrent=()=>mrdDeleteCurrent(token);
  if(button)button.disabled=true;
  try{
    const d=docs.find(d=>d.id===token.id);
    if(!isCurrent()||d?.id!==token.id||d.workspace_id!==scope.workspace)return false;
    // TRASH-자료실자료 ③: 묻지 않고 휴지통으로(되돌리기 알림) — 업무 자료 화면의 [삭제]와 같은 길. Drive 원본은 그대로다.
    const detail={project_id:d.project_id||null,meeting_id:d.meeting_id||null};
    let trash;
    try{trash=await import('./library-trash.js')}
    catch{if(isCurrent())notify('자료를 삭제하지 못했어요 · 잠시 뒤 다시',{error:true});return false}
    if(!isCurrent())return false;
    const r=await trash.trashDocuments([token.id],{epoch:scope.epoch,isCurrent:()=>{const now=mrdDeleteScope();return !!now&&['owner','workspace','epoch'].every(key=>now[key]===scope[key])},afterChange:async()=>{window.dispatchEvent(new CustomEvent('kptu:documents-changed',{detail}))}});
    if(r.status==='failed'&&isCurrent())notify('자료를 삭제하지 못했어요 · 잠시 뒤 다시',{error:true});
    return r.status==='moved'||r.status==='partial';
  }finally{mrdDeleteTokens.delete(token);if(button)button.disabled=false}
}
// ACT-사진 3단계: 사진 줄. 편집할 수 없는 사람은 사진이 없으면 줄을 감춘다. 크게 보기 ⋯ [지우기]는 자료 줄 ×와 같은 삭제 길이다.
function mrdRenderPhotos(photos,allDocs){
  const section=document.querySelector('#mrdPhotoSection'),box=document.querySelector('#mrdPhotos'),head=document.querySelector('#mrdPhotosHead');if(!section||!box)return;
  const canEdit=!!mrdCurrent&&mrdCanEdit(mrdCurrent);
  section.hidden=!canEdit&&!photos.length;head.textContent=photos.length?`사진 ${photos.length}`:'사진';
  document.querySelector('#mrdPickPhotos').hidden=!canEdit;
  mrdTimePhotosFor(canEdit?mrdCurrent:null);
  mountPhotoGrid(box,photos,{api:mrdApi,onError:m=>notify(m,{error:true}),extraActions:(file,doc)=>doc?[...(canEdit?[{label:'빼기',run:()=>mrdDetachDocumentById(doc.id,allDocs)}]:[]),{label:'삭제',run:()=>mrdDeleteDocumentById(doc.id,allDocs)}]:[]});
  mrdPaintDropRows(); // BIZ-저장먼저닫기: 이 보고로 올라가는 중인 사진·자료 줄을 지금 보이는 보고에 맞춘다
}
async function mrdEnsureLibrary(fail){
  const loader=window.KPTUViewLoader;
  try{if(!loader?.load)throw new Error('no loader');if(!loader.isLoaded?.('library'))await loader.load('library');if(!(await window.__KPTU_LIBRARY_UPLOAD_READY__))throw new Error('not ready')}catch{fail('업무 자료를 불러오지 못했어요.');return false}
  return true;
}
let mrdPhotoBusy=false,mrdPhotoChain=Promise.resolve();
// S46-20 사진 정리 ⑥(사용자 11/01 01:04): 사진 줄 안 '그 시각 사진 [골라 붙이기]'(time-photos.js). 고른 사진만 위 [+]와 같은 길(mrdAddPhotos, 바로 올림)로 붙인다.
// 고칠 수 있는 보고에서만 보이고, 다른 보고를 열면 접고 다시 맞춘다.
let mrdTimePhotos=null,mrdTimePhotosFor_=null,mrdTimePhotosLoading=false;
function mrdTimePhotosFor(m){
  const host=document.querySelector('#mrdTimePhotos');if(!host)return;
  if(!m){mrdTimePhotosFor_=null;host.hidden=true;return}
  if(mrdTimePhotosFor_===m.id&&mrdTimePhotos)return;
  mrdTimePhotosFor_=m.id;
  if(mrdTimePhotos){void mrdTimePhotos();return}
  if(mrdTimePhotosLoading)return;mrdTimePhotosLoading=true;
  import('./time-photos.js').then(mod=>{if(!mrdTimePhotosFor_){host.hidden=true;return}mrdTimePhotos=mod.mountTimePhotos(host,{at:()=>mrdCurrent?.meeting_at||'',onPick:files=>mrdAddPhotos(files),busy:()=>mrdPhotoBusy,allowed:()=>!!mrdTimePhotosFor_})},e=>console.warn('time photos load failed',e)).finally(()=>{mrdTimePhotosLoading=false});
}
// 사진은 자료실 올리기 창을 거치지 않고 바로 올린다(같은 library-files 요청, AI 분류 없음). 종류는 이 사업 보고의 칸을 따라가고 날짜는 사업 보고 날짜다.
// APP-뒤에서올리기 PR-2(S58-12): 올리기는 새 보고 저장과 같은 들머리(library-upload.js sendForMeeting — 공용 뒤 줄 한 묶음, meeting-send.mjs)로 한다.
// 폰 앱이면 그 들머리가 묶음을 앱에 넘겨 다른 앱으로 가도 끝까지 올리고, 브라우저면 화면을 벗어나 끊긴 사진을 돌아와 다시 보낸다. 진행은 사진 칸의 올리는 줄(#mrdPhotoRows),
// 못 올린 것은 그 줄의 [다시]와 하단 한 줄의 [다시 올리기]가 맡는다(여기 상태 줄은 다 올렸을 때만 쓴다 — 다시 올린 뒤에도 옛 실패 글이 남지 않게).
// UX-이미있는파일알림: 같은 이름·크기 파일이 내 작업공간에 있으면 올리기 전에 묻는다(same-file.js 공용). 이미 물은 파일(checked)은 다시 묻지 않는다.
async function mrdSameFiles(files,anchor=null){try{const {screenSameFiles}=await import('./same-file.js');return (await screenSameFiles(files,{anchor})).files}catch{return Array.from(files||[])}}
async function mrdAddPhotos(files,{checked=false}={}){
  const m=mrdCurrent;if(!m||!mrdCanEdit(m))return;
  const st=document.querySelector('#mrdPhotoStatus'),say=(text,cls='status')=>{if(mrdCurrent?.id===m.id){st.textContent=text;st.className=cls}};
  let {photos}=splitPhotoFiles(files);
  if(!photos.length){if((files||[]).length)say('사진 파일만 올릴 수 있어요.','status error');return}
  if(!checked){photos=await mrdSameFiles(photos,document.querySelector('#mrdPhotoStatus'));if(!photos.length||mrdCurrent?.id!==m.id)return}
  // UX-먼저묻고뒤에처리 ④: 올리는 중에 또 고르거나 놓아도 거절하지 않고 앞 사진 다음에 올린다(놓은 그 사업 보고로, 화면을 옮겨도 끝까지).
  let release;const mine=new Promise(r=>release=r),turn=mrdPhotoChain;mrdPhotoChain=turn.then(()=>mine);
  if(mrdPhotoBusy)say('앞 사진 다음에 올려요.');
  await turn;mrdPhotoBusy=true;
  try{
    if(!(await mrdEnsureLibrary(t=>say(t,'status error'))))return;
    say('');
    const batch=window.KPTULibrary.sendForMeeting({id:m.id,project_id:m.project_id||'',kind:reportKindOf(m),day:seoulDateKey(m.meeting_at)},photos);
    await batch.settled;
    const done=batch.entries.filter(e=>e.state==='done').length;
    if(done===photos.length)say(`사진 ${done}장을 올렸어요.`,'status ok');
  }finally{mrdPhotoBusy=false;release()}
}
let mrdMaterialsRefreshing=false,mrdMaterialsDirty=false;
async function mrdRefreshMaterials(){
  mrdMaterialsDirty=true;
  if(mrdMaterialsRefreshing)return;
  mrdMaterialsRefreshing=true;
  try{
    // A second change during the shared GET must get a fresh read after it settles.
    while(mrdMaterialsDirty){
      mrdMaterialsDirty=false;
      const id=mrdCurrent?.id,epoch=mrdRequestEpoch;
      if(!id)break;
      try{
        const docs=await mrdApi('/rest/v1/app_documents?meeting_id=eq.'+encodeURIComponent(id)+'&select=*&order=created_at.asc');
        if(!mrdMaterialsDirty&&epoch===mrdRequestEpoch&&mrdCurrent?.id===id)mrdRenderMaterials(docs);
      }catch(e){if(epoch===mrdRequestEpoch&&mrdCurrent?.id===id){const st=document.querySelector('#mrdStatus');st.textContent=e.message||String(e);st.className='status error'}}
    }
  }finally{mrdMaterialsRefreshing=false}
}
window.addEventListener('kptu:documents-changed',mrdRefreshMaterials);
window.addEventListener('kptu:meeting-file-sent',event=>{if(event.detail?.meeting_id&&event.detail.meeting_id===mrdCurrent?.id)void mrdRefreshMaterials()}); // BIZ-저장먼저닫기: 뒤 줄에서 올라간 파일 하나
// MTG-사업보고 6단계: 연결(프로젝트·담당조직)은 연결 표의 '출처 회의' 줄(report-links.js). 머리 줄은 '연결 첫 곳 외 N', 고치기는 [연결할 곳].
const mrdLinkRefreshed=new Set();
let mrdEditTargets=[],mrdEditTargetsStart=[],mrdEditTargetsTouched=false;const mrdNames=new Map();
const mrdTkey=t=>t.kind+':'+t.id;
function mrdTargetName(t){return window.KPTUTeamData?.targetName?.(t)||mrdNames.get(mrdTkey(t))||(t.kind==='project'?mrdProjects.find(x=>x.id===t.id)?.name:'')||(t.kind==='project'?word('사업영역'):word('담당조직'))}
function mrdLinkText(m){const label=window.KPTUTeamData?.reportLabel?.(m)||(m.project_id?mrdProjects.find(x=>x.id===m.project_id)?.name:'');return label?`연결 ${label}`:null}
let mrdSummaries=null,mrdAreaFields=null;
function mrdArea(){const host=document.querySelector('#mrdEditArea');if(!host)return null;if(!mrdAreaFields||!host.isConnected||!host.childElementCount)mrdAreaFields=mountAreaFields(host,{onMessage:msg=>{const st=document.querySelector('#mrdEditStatus');if(st){st.textContent=msg;st.className='status error'}},material:()=>({title:document.querySelector('#mrdEditTitle')?.value||'',text:document.querySelector('#mrdEditTranscript')?.value||''})});return mrdAreaFields}
function mrdSummaryBox(){if(!mrdSummaries){const host=document.querySelector('#mrdEditSummaries');if(!host)return null;mrdSummaries=createReportSummaries({host,nameOf:mrdTargetName,meetingId:()=>mrdEditor?.id||null,rt:window.KPTURuntime})}return mrdSummaries}
function mrdPaintPlaces(){document.querySelector('#mrdEditNameSelect')?._paintAdhoc?.();const b=document.querySelector('#mrdEditPlaces');if(b)b.textContent=targetsLabel(mrdEditTargets,mrdTargetName,'연결 안 함')}
async function mrdChoosePlaces(trigger){
  const st=document.querySelector('#mrdEditStatus');
  try{const sheet=await import('./report-places-sheet.js');
    await sheet.pickReportPlaces(trigger,{chosen:mrdEditTargets,onMessage:msg=>{st.textContent=msg;st.className='status error'},onCommit:async list=>{
      const places=await sheet.loadReportPlaces().catch(()=>null);mrdEditTargets=targetList(list);mrdEditTargetsTouched=true;
      if(places)mrdEditTargets.forEach(t=>mrdNames.set(mrdTkey(t),sheet.targetName(places,t)));mrdPaintPlaces();mrdSummaryBox()?.setTargets(mrdEditTargets);mrdArea()?.suggest(firstProjectId(mrdEditTargets))}})}
  catch(err){st.textContent=err.message||'연결할 곳을 불러오지 못했어요.';st.className='status error'}
}
// MTG-사업보고말바꾸기: 칸에 따라 창 글자가 바뀐다([회의] 칸만 회의 말, 나머지는 제목·원문·자료). 정하는 곳은 report-words.mjs 하나.
function mrdPaintWords(m){
  const kind=reportKindOf(m),w=reportWords(kind),set=(sel,text)=>{const el=document.querySelector(sel);if(el)el.textContent=text};
  const modal=document.querySelector('#meetingRoundDetailModal');if(modal)modal.dataset.reportKind=kind;
  set('#mrdTextHead',w.textLabel);set('#mrdMaterialsHead',w.materials);set('#mrdEditTitleLabel',w.nameLabel);set('[data-rw="mrdEditLegend"]',w.resultLegend);set('#mrdEditTextLabel',w.textLabel);set('#mrdSpecialHead',w.notesLabel);set('#mrdEditNotesLabel',w.notesLabel);{const row=document.querySelector('#mrdEditNotesRow');if(row)row.hidden=w.meeting} // MTGFULL111: [회의] 칸의 '회의록 전문' 칸은 화면에 없다(값은 서버에 그대로). 다른 칸의 특이사항만 그린다.
  
  document.querySelector('#mrdPickFiles')?.setAttribute('aria-label',w.pickFiles);
}
// 머리 아랫줄. 칸에서는 목록이 이미 보이는 차수를 뺀다 — 칸 ↔ 창으로 옮겨 앉을 때(mrdPaintDocked)도 다시 쓴다.
function mrdPaintMeta(m){
    const legacyTitle=mrdLegacyTitle(m);
    document.querySelector('#mrdMeta').textContent=[reportKindLabel(reportKindOf(m)),legacyTitle?(m.round_no?`기존 제목: ${legacyTitle}`:legacyTitle):null,(mrdDocked||!m.round_no)?null:`${m.round_no}차`,formatMeetingWhen(m,{year:'numeric'}),m.location&&String(m.location).trim()?`장소 ${String(m.location).trim()}`:null,m.attendees&&String(m.attendees).trim()?`참석 ${String(m.attendees).trim()}`:null,mrdLinkText(m)].filter(Boolean).join(' · ');
}
function mrdRenderMeetingInfo(m){
    const name=mrdMeetingName(m)||word('사업 보고');
    document.querySelector('#mrdTitle').textContent=name;if(mrdDocked)mrdModalEl()?.setAttribute('aria-label',name);mrdPaintWords(m);
    mrdPaintMeta(m);
    if(!mrdLinkRefreshed.has(m.id)){mrdLinkRefreshed.add(m.id);Promise.resolve(window.KPTUTeamData?.refreshReportLinks?.()).then(()=>{if(mrdCurrent?.id===m.id)mrdRenderMeetingInfo(mrdCurrent)},()=>{})}
    {const text=mrdResultText(m),same=()=>mrdCurrent?.id===m.id;document.querySelector('#mrdResultSection').classList.toggle('hidden',!text);paintRecordText(document.querySelector('#mrdResult'),text,{isCurrent:same,doc:liveDoc(m,'transcript_text')})}
    paintAreaView(document.querySelector('#mrdAreaView'),m,{tasks:mrdTasks,onMessage:msg=>notify(msg,{error:true})});
    // MTGFULL111: [회의] 칸의 notes(회의록 전문)는 화면에 그리지 않는다. 다른 칸의 특이사항만 그린다(이전 보고의 글은 빈 글로 지운다).
    const special=isMeetingKind(reportKindOf(m))?'':String(m.notes||''),specialSection=document.querySelector('#mrdSpecialSection');specialSection.classList.toggle('hidden',!special.trim());
    {const fold=document.querySelector('#mrdSpecialFold');if(fold)fold.open=true}paintRecordText(document.querySelector('#mrdSpecial'),special,{isCurrent:()=>mrdCurrent?.id===m.id,doc:special?liveDoc(m,'notes'):null});
    // REC-한회의로잇기 PR-3: '회의 결과' 머리 옆 [합치기 전 글로 되돌리기]·[이은 글로 다시] — 자리(#mrdJoinTools)만 여기 두고 그리는 것은 meeting-join.js 하나.
    void window.KPTUMeetingJoin?.paintDetail?.(document.querySelector('#mrdJoinTools'),m);
}
// 사업 보고 한 건을 읽어 창 안(보기 면)에 채운다. 팝업으로 열든 세 번째 칸에 붙이든 같은 길이다.
// CC149: 한 번 읽은 보고는 이 탭 메모리에 두었다가(20건까지) 다시 열 때 그 내용으로 바로 열고, 뒤에서 새로 읽어 다를 때만 고친다.
// 무엇이든 저장되면 모두 버린다 — 저장 뒤 옛 내용이 되살아나지 않게. 기기에는 두지 않는다.
const mrdHeld=createSeen({max:20});
async function mrdLoadMeeting(id,epoch,{still=null,reuse=false,held=null}={}){
  const turn=mrdHeld.turn();
  const [mr,docs,tasks]=await Promise.all([
    mrdApi('/rest/v1/app_meetings?id=eq.'+encodeURIComponent(id)+'&select=*,'+MEETING_LINKS+'&limit=1'),
    mrdApi('/rest/v1/app_documents?meeting_id=eq.'+encodeURIComponent(id)+'&select=*&order=created_at.asc'),
    mrdReadTasks(id)
  ]);
  if(epoch!==mrdRequestEpoch||still&&!still())return false;
  const {note_links:links,...m}=mr?.[0]||{};if(!m.id)throw new Error(word('사업 보고를 찾을 수 없어요.'));
  const got={m,links,docs,tasks:tasks?.tasks||[]},sign=JSON.stringify(got);
  if(held){ // 받아 둔 것을 이미 보이는 중: 같으면 그대로, 고치는 중이면 건드리지 않는다
    if(String(mrdCurrent?.id)===String(id)&&!mrdEditing()&&mrdHeld.get(id)===held&&held.sign===sign){mrdPaintLinks(mrdCurrent,links,false);return true} // 연결 줄은 늘 새로 읽는다
    if(mrdEditing()||String(mrdCurrent?.id)!==String(id))return true;
  }
  mrdFill(id,got,reuse);
  mrdHeld.keep(id,{...got,sign},turn); // 읽는 사이 저장이 끝났으면 두지 않는다
  return true;
}
function mrdFill(id,{m,links,docs,tasks},reuse){
  mrdCurrent=m;mrdTasks=tasks;{const ps=document.querySelector('#mrdPhotoStatus');if(ps){ps.textContent='';ps.className='status'}}
  const modal=document.querySelector('#meetingRoundDetailModal');modal.dataset.meetingId=id;
  mrdRenderMeetingInfo(m);
  mrdRenderTasks();
  mrdRenderMaterials(docs);
  // S69-95 NOTE-메모넓히기: 보고 창 맨 아래 메모 칸(노트·저장한 글과 같은 부품). 원문 제목 사본은 보고 이름 · 날짜.
  mrdMemoThread.attach(document.querySelector('#mrdMemos'),{type:'meeting',id:m.id,title:[mrdMeetingName(m)||word('사업 보고'),formatMeetingWhen(m,{year:'numeric'})].filter(Boolean).join(' · ')});
  mrdPaintLinks(m,links,reuse);
  document.querySelector('#mrdStatus').textContent='';
  mrdResetTaskForm();mrdSetEdit(false);
}
// still() = 받는 사이 떠났으면 거짓 → 늦은 답으로 창을 띄우지 않는다. reuse = 뒤로 와서 다시 여는 것(연결 줄은 읽어 둔 것으로).
// instant = 사업 관리 목록의 줄을 바로 누른 것(CC149): 아래에서 답을 기다리지 않고 연다. 연결 줄로 건너오거나 뒤로 와서 여는 길(still·reuse, link-open.js)은 앞 기록을 덮고 되짚는 차례가 있어 전처럼 다 받은 뒤 연다.
async function mrdOpenMeeting(id,{still=null,reuse=false,instant=false}={}){
  // PC 사업 보고 화면(세 칸·두 칸)이 떠 있으면 팝업을 열지 않고 그 칸에서 고른다(team.js reveal). 다른 화면 위·폰은 지금처럼 팝업.
  if(window.KPTUMeetingColumns?.reveal?.(id))return;
  const epoch=++mrdRequestEpoch,view=window.KPTURouter?.current;
  mrdUndock();mrdEditSequence++;mrdEditor=null;delete mrdModalEl()?.kptuBack;
  try{
    mrdInstallModal();
    // CC149: 서버 답을 기다린 뒤에야 창을 열지 않는다. 읽은 적이 있으면 그 내용으로, 처음이면 목록이 가진 이름과 회색 빈 줄로 바로 열고 나머지를 채운다.
    const m=mrdModalEl();delete m.dataset.mrdWait;const now=instant&&!still&&m.classList.contains('hidden'),held=now?mrdHeld.get(id):null;
    if(held){mrdFill(id,held,true);mrdShowLoading('')}
    else if(now){
      mrdCurrent=null;mrdTasks=[];mrdTodos?.close();mrdSetEdit(false);m.dataset.meetingId=id;
      const row=(window.KPTUTeamData?.meetings?.()||[]).find(x=>String(x.id)===String(id));
      document.querySelector('#mrdTitle').textContent=mrdMeetingName(row)||word('사업 보고');document.querySelector('#mrdStatus').textContent='';mrdShowLoading(true);m.dataset.mrdWait='';
    }
    if(now)mrdOpen();
    const shown=!still&&!m.classList.contains('hidden'); // 이미 떠 있는 창을 채우는 중
    if(!(await mrdLoadMeeting(id,epoch,{still,reuse,held}).catch(e=>{
      if(!now||epoch!==mrdRequestEpoch)throw e;
      if(held&&e?.retryable)return true; // 인터넷이 끊긴 것이면 받아 둔 내용을 그대로 보인다
      mrdShowLoading('');delete m.dataset.mrdWait;mrdClose();mrdRequestEpoch=epoch; // 못 읽었으면 빈 창을 두지 않는다(알림은 아래)
      throw e})))return;
    if(now){mrdShowLoading('');delete m.dataset.mrdWait}
    if(shown?m.classList.contains('hidden'):window.KPTURouter?.current!==view)return; // 받는 사이 뒤로가기로 닫았거나 다른 화면으로 갔다: 늦은 답으로 띄우지 않는다
    mrdOpen();mrdTodos?.open();
    // BIZ-주간보고접기: 창(팝업)으로 보고 하나를 열었음을 알린다 — 사업 보고 화면이면 위 '이번 주 주간보고' 칸이 접힌다(닫으면 kptu:report-pane-free로 다시 펼침).
    window.dispatchEvent(new CustomEvent('kptu:report-open',{detail:{meeting_id:id}}));
  }catch(e){if(epoch===mrdRequestEpoch&&(!still||still()))notify(e.message||String(e),{error:true})}
}
// 열려 있는 사업 보고를 다시 읽는다(할 일 완료·삭제 뒤). 칸에 붙어 있으면 창을 다시 열지 않고 칸 안에서만 다시 채운다.
async function mrdReload(id){
  if(!mrdDocked)return mrdOpenMeeting(id);
  const epoch=++mrdRequestEpoch;
  try{await mrdLoadMeeting(id,epoch)}catch(e){if(epoch===mrdRequestEpoch)notify(e.message||String(e),{error:true})}
}
// S58-16 BIZ-달력우클릭창뜸: 창 밖 줄(달력 칸 안 제목·그날 목록 줄·'+n' 그날 창 줄·[사진] 보기 머리)을 우클릭·메뉴 키·Shift+F10 하면 창은 열지 않고
// 이 창 ⋯와 같은 메뉴(mrdEnsureMoreMenu — 부품·항목·동작 하나)를 누른 자리(at)에 연다. 그 보고 한 줄만 읽어 메뉴 주인으로 두고(mrdOutside), 창·mrdCurrent는 그대로다.
// before = [수정]으로 창을 열기 전에 부르는 쪽이 할 일(그날 창 닫기 — 그날 창 줄을 왼쪽으로 누를 때와 같은 순서). 메뉴를 열었으면 true.
async function mrdMenuAt(id,trigger,at,{before=null}={}){
  const seq=++mrdOutsideSeq;id=String(id||'');if(!id||!trigger?.isConnected)return false;
  const pending={id,trigger};mrdOutsidePending=pending;
  const here=()=>seq===mrdOutsideSeq&&!!pending.trigger?.isConnected; // 다시 그려졌으면 pending.trigger = 같은 보고의 새 줄(mrdOutsideFollower.follow)
  try{
    await window.__KPTU_MEETING_ROUND_DETAIL_READY__;
    const m=(await mrdApi('/rest/v1/app_meetings?id=eq.'+encodeURIComponent(id)+'&select=*&limit=1'))?.[0];
    if(!here())return false;
    if(!m)throw new Error(word('사업 보고를 찾을 수 없어요.'));
    await window.KPTUMeetingJoin?.prepareMenu?.(m); // REC-한회의로잇기 PR-4: 합친 보고면 [두 보고로 되돌리기]를 그릴 수 있게 마지막 잇기 행을 읽어 둔다
    if(!here())return false;
    trigger=pending.trigger;mrdOutside={meeting:m,trigger,before:typeof before==='function'?before:null};
    mrdEnsureMoreMenu().open(trigger,{at});return true;
  }catch(e){if(seq===mrdOutsideSeq)notify(e.message||String(e),{error:true});return false}
  finally{if(mrdOutsidePending===pending)mrdOutsidePending=null}
}
// 창 밖 메뉴 [수정]: 그때 창을 열고(왼쪽 누름과 같은 열기 길 mrdOpenMeeting) 바로 수정 면. 창을 닫으면 초점은 누른 줄로 돌아간다(그날 창 줄이면 그 창이 돌려주는 '+n').
async function mrdOutsideEdit({meeting,trigger,before}){
  before?.();if(trigger?.isConnected)trigger.focus({preventScroll:true});
  const id=String(meeting.id);await mrdOpenMeeting(id);
  for(let i=0;i<40&&String(mrdCurrent?.id)!==id;i++)await new Promise(r=>setTimeout(r,50));
  if(String(mrdCurrent?.id)===id&&!mrdEditing())mrdStartEdit();
}
const mrdEditInputs=['Title','Round','ShortName','At','Project','Transcript','Notes'];
function mrdEditDraft(){return JSON.stringify([...mrdEditInputs.map(key=>document.querySelector('#mrdEdit'+key)?.value??''),mrdSummaries?.draft()||'',mrdAreaFields?.draft()||''])}
function mrdEditScope(){const rt=window.KPTURuntime,epoch=rt?.session?.epoch?.(),ctx=rt?.context?.read?.(),owner=rt?.session?.read?.()?.user?.id;return Number.isInteger(epoch)&&epoch>=0&&owner===mrdUser?.id&&ctx?.user?.id===owner&&ctx?.workspace?.id===mrdWorkspace?{owner,workspace:mrdWorkspace,epoch}:null}
function mrdEditSameScope(scope){const now=mrdEditScope();return !!scope&&!!now&&['owner','workspace','epoch'].every(k=>now[k]===scope[k])}
function mrdDeleteScope(){const rt=window.KPTURuntime;if(typeof rt?.api!=='function'||typeof rt.session?.read!=='function'||typeof rt.session?.epoch!=='function'||typeof rt.context?.read!=='function')return null;const scope=mrdEditScope(),session=rt.session.read();return scope&&typeof scope.owner==='string'&&scope.owner.trim()&&typeof scope.workspace==='string'&&scope.workspace.trim()&&typeof session?.access_token==='string'&&session.access_token.trim()?scope:null}
function mrdDeleteCurrent(token){const scope=mrdDeleteScope(),modal=document.querySelector('#meetingRoundDetailModal');if(!mrdDeleteTokens.has(token)||!scope||!['owner','workspace','epoch'].every(key=>scope[key]===token.scope[key])||window.KPTURouter?.current!=='meetings'||!token.meetingId||mrdCurrent?.id!==token.meetingId||mrdCurrent.workspace_id!==token.scope.workspace||token.requestEpoch!==mrdRequestEpoch||!modal||modal.classList.contains('hidden')||modal.getAttribute('aria-hidden')!=='false'||modal.dataset.meetingId!==token.meetingId){mrdDeleteTokens.delete(token);return false}return true}
window.addEventListener('kptu:session-changed',event=>{for(const token of mrdDeleteTokens){const detail=event.detail,session=detail?.session;if(!mrdDeleteCurrent(token)||(detail&&Object.prototype.hasOwnProperty.call(detail,'session')&&(!session?.access_token?.trim?.()||session.user?.id!==token.scope.owner))||(detail&&Object.prototype.hasOwnProperty.call(detail,'epoch')&&detail.epoch!==token.scope.epoch))mrdDeleteTokens.delete(token)}});
window.addEventListener('kptu:view-changed',event=>{for(const token of mrdDeleteTokens)if(event.detail?.view!=='meetings'||event.detail?.source!=='session'||!mrdDeleteCurrent(token))mrdDeleteTokens.delete(token)});
for(const name of ['kptu:dialog-closed','kptu:dialog-opened'])window.addEventListener(name,event=>{if(event.detail?.modal?.id==='meetingRoundDetailModal')mrdDeleteTokens.clear()});
function mrdEditCurrent(e){return mrdEditor===e&&e.sequence===mrdEditSequence&&e.view===mrdRequestEpoch&&mrdCurrent?.id===e.id&&mrdEditSameScope(e.scope)&&!document.querySelector('#mrdEditor')?.classList.contains('hidden')}
function mrdEditKey(e){return [e.scope.owner,e.scope.workspace,e.scope.epoch,e.id].join(':')}
function mrdEditRow(e,rows,body){const row=Array.isArray(rows)&&rows.length===1&&rows[0];if(!row||row.id!==e.id||row.workspace_id!==e.scope.workspace||!Object.entries(body).every(([k,v])=>k==='updated_at'||(k==='meeting_at'?Number.isFinite(Date.parse(row[k]))&&Date.parse(row[k])===Date.parse(v):sameJson(row[k],v))))throw new Error(word('사업 보고의 저장 결과를 확인하지 못했어요.'));return row}
function mrdEditNotice(e,text,check=false){if(!mrdEditCurrent(e))return;const st=document.querySelector('#mrdEditStatus');st.textContent=text;st.className='status';if(check){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='저장 결과 확인';b.onclick=()=>mrdCheckEdit(e);st.append(document.createTextNode(' '),b)}}
async function mrdCheckEdit(e){const a=mrdEditAttempts.get(mrdEditKey(e));if(!a||a.pending||a.reading||!mrdEditCurrent(e))return;a.reading=true;const current=()=>mrdEditCurrent(e)&&mrdEditAttempts.get(mrdEditKey(e))===a;try{const rows=await mrdApi(`/rest/v1/app_meetings?id=eq.${encodeURIComponent(e.id)}&workspace_id=eq.${encodeURIComponent(e.scope.workspace)}&select=*`,{expectedSessionEpoch:e.scope.epoch,singleFlight:false});if(!current())return;const row=mrdEditRow(e,rows,a.body);mrdOwnVersion(e,row);Object.assign(mrdCurrent,row);mrdEditAttempts.delete(mrdEditKey(e));mrdEditNotice(e,'제출한 내용은 확인했습니다. 현재 입력은 남겨두었습니다.')}catch{if(current())mrdEditNotice(e,'저장 결과를 아직 확인하지 못했어요. 입력을 유지했으며 다시 저장하지 않았어요.',true)}finally{a.reading=false}}
function mrdStartEdit(){if(!mrdCurrent||!mrdCanEdit(mrdCurrent))return;mrdMountEditDocs();const editor={id:mrdCurrent.id,scope:mrdEditScope(),view:mrdRequestEpoch,sequence:++mrdEditSequence,base:mrdCurrent.updated_at};mrdEditor=editor;if(editor.scope)mrdEditObservedScope={...editor.scope};const button=document.querySelector('#mrdSaveEdit');button.disabled=false;button.textContent=mrdSaveLabel();const input=document.querySelector('#mrdEditTitle');window.KPTUMeetingNames.installPicker(input,'mrdEdit');window.KPTUMeetingNames.setupPicker(document.querySelector('#mrdEditNameSelect'),input,document.querySelector('#mrdEditNameMatch'),document.querySelector('#mrdEditNameUseMatch'),{current:mrdMeetingName(mrdCurrent),names:isMeetingKind(reportKindOf(mrdCurrent))?window.KPTUMeetingNames.choices('meeting'):[],area:{get:()=>firstProjectId(mrdEditTargets)||'',set:id=>{mrdEditTargets=withFirstProject(mrdEditTargets,id);mrdEditTargetsTouched=true;mrdPaintPlaces();mrdSummaryBox()?.setTargets(mrdEditTargets);mrdArea()?.suggest(firstProjectId(mrdEditTargets))}}});{const start=mrdShortNameStart(mrdCurrent);mrdRoundRows?.paint(showRoundRows(reportKindOf(mrdCurrent),{round:mrdCurrent.round_no,shortName:start}));const round=document.querySelector('#mrdEditRound'),short=document.querySelector('#mrdEditShortName');if(round)round.value=mrdCurrent.round_no??'';if(short)short.value=start}document.querySelector('#mrdEditAt').value=mrdDateValue(mrdCurrent.meeting_at);document.querySelector('#mrdEditProject').innerHTML=mrdProjectOptions(mrdCurrent.project_id||'');{const start=targetList(window.KPTUTeamData?.reportTargetsOf?.(mrdCurrent)||(mrdCurrent.project_id?[{kind:'project',id:mrdCurrent.project_id}]:[]));mrdEditTargets=start;mrdEditTargetsStart=start;mrdEditTargetsTouched=false;mrdPaintPlaces();mrdSummaryBox()?.start(start);mrdArea()?.start({meeting:mrdCurrent});const startId=mrdCurrent.id;readReportTargets(mrdCurrent).then(list=>{if(mrdCurrent?.id!==startId||!mrdEditor)return;if(!mrdEditTargetsTouched){mrdEditTargets=targetList(list);mrdEditTargetsStart=mrdEditTargets;mrdPaintPlaces();mrdSummaryBox()?.start(list)}else mrdSummaryBox()?.loadSaved(list)},()=>{});document.querySelector('#mrdEditLocation').value=mrdCurrent.location||'';locationAvailable().then(ok=>{const row=document.querySelector('#mrdEditLocationRow');if(row)row.hidden=!ok},()=>{})}{const row=document.querySelector('#mrdEditAttendeesRow');document.querySelector('#mrdEditAttendees').value=mrdCurrent.attendees||'';if(row)row.hidden=!mrdAttendeesOn(mrdCurrent)}setRecordDoc(document.querySelector('#mrdEditTranscript'),{text:mrdCurrent.transcript_text??'',doc:liveDoc(mrdCurrent,'transcript_text')});{const notesOn=!isMeetingKind(reportKindOf(mrdCurrent));setRecordDoc(document.querySelector('#mrdEditNotes'),{text:notesOn?(mrdCurrent.notes||''):'',doc:notesOn?liveDoc(mrdCurrent,'notes'):null})}document.querySelector('#mrdEditStatus').textContent='';mrdEditBase=mrdEditFields();mrdSetEdit(true);mrdEditHistoryStart(editor);mrdFocusEdit();const attempt=editor.scope&&mrdEditAttempts.get(mrdEditKey(editor));if(attempt?.pending){button.disabled=true;button.textContent='앞선 저장 확인 중…';mrdEditCurrent(editor)&&(document.querySelector('#mrdEditStatus').innerHTML=waitInlineHtml());attempt.done.then(()=>{if(mrdEditCurrent(editor)){button.disabled=false;button.textContent=mrdSaveLabel();mrdEditNotice(editor,'앞선 요청이 끝났습니다. 현재 입력은 유지했습니다.',attempt.state==='unknown')}})}else if(attempt)mrdEditNotice(editor,'앞선 저장 결과를 먼저 확인해 주세요.',true)}
// MTG-사업보고 4단계: [종류 바꾸기](MTG-종류바꾸기이름, 옛 [칸 바꾸기]) → 종류 선택 창 → activity_kind PATCH(report-kind-sheet.js). 고친 행으로 머리 줄을 다시 그린다.
// S58-16 BIZ-달력우클릭창뜸: out = 창 밖 줄에서 연 메뉴(mrdMenuAt)의 보고. 창 없이 그 자리에서 바꾸고 결과는 알림 한 줄이며, 보던 화면(달력·사진)에 그대로 둔다
// (목록 보기로 옮겨 그 보고를 고르지 않음 — saveReportKind reveal:false). 창 안 ⋯에서 바꿀 때는 지금처럼 창 머리 줄을 다시 그리고 창 안 상태 줄에 적는다.
function mrdChangeKind(trigger,out=null){const m=out?out.meeting:mrdCurrent,epoch=mrdRequestEpoch,live=()=>!!out||(epoch===mrdRequestEpoch&&mrdCurrent?.id===m.id);if(!m||!mrdCanEdit(m))return;pickReportKind(trigger,{title:'종류 바꾸기',current:reportKindOf(m),onPick:async kind=>{if(!live()||(kind===reportKindOf(m)&&m.activity_kind===kind))return;const st=document.querySelector('#mrdStatus'),say=(text,error=false)=>{if(out){notify(text,{error});return}st.textContent=text;st.className=error?'status error':'status ok'};try{const row=await saveReportKind(m.id,kind,{reveal:!out});if(!live())return;Object.assign(out?m:mrdCurrent,row);if(!out)mrdRenderMeetingInfo(mrdCurrent);say(`종류를 '${reportKindLabel(kind)}'(으)로 바꿨습니다.`)}catch(err){if(live())say(err.message||'종류를 바꾸지 못했어요.',true)}}})}
// MU3(요청 3873): ⋯·우클릭 [사업영역 바꾸기] → 쓰기·수정 창 [사업영역] 칸과 같은 고르기 창(pickBusinessArea — '없음' 포함, 한 줄 업데이트는 '없음' 없이)
// → 고르면 바로 서버 저장(saveReportArea — '사업영역 달기' 창과 같은 PATCH 한 길). 저장된 답으로 메뉴 주인 줄·보던 창을 바꾸고 목록·사업영역 화면을 다시 읽는다.
// 실패하면 화면 줄은 그대로 두고 안내 한 줄(다시 메뉴에서 고르면 다시 저장). 창 밖 줄(out)은 [종류 바꾸기]처럼 창 없이 그 자리에서, 결과는 작은 알림.
const mrdAreaOn=m=>!!m&&Object.hasOwn(m,'business_area_id');
const mrdAreaSaving=new Set();
async function mrdChangeArea(trigger,out=null){
  const m=out?out.meeting:mrdCurrent;if(!m||!mrdCanEdit(m)||!mrdAreaOn(m))return;
  const id=String(m.id),oneline=isOneline(m),withNone=hasAreaNone(m)&&!oneline,chosen=withNone&&isAreaNone(m)?AREA_NONE:areaIdOf(m);
  const say=(text,error=false)=>{const st=document.querySelector('#mrdStatus');if(out||!st||mrdCurrent?.id!==m.id){notify(text,{error});return}st.textContent=text;st.className=error?'status error':'status ok'};
  let sheet;try{sheet=await import('./report-places-sheet.js')}catch(err){say(err?.message||word('사업영역을 불러오지 못했어요.'),true);return}
  await sheet.pickBusinessArea(trigger,{chosen,allowNone:withNone,onMessage:msg=>say(msg,true),onPick:async value=>{
    value=String(value||'');if(value===chosen)return; // 같은 것을 다시 고르면 저장하지 않는다
    if(oneline&&!value){say(word('한 줄 업데이트는 사업영역을 선택해야 해요.'),true);return}
    if(mrdAreaSaving.has(id))return;
    const rt=window.KPTURuntime,workspace=rt?.context?.read?.()?.workspace?.id;
    if(!rt?.api||!workspace||(m.workspace_id&&m.workspace_id!==workspace)){say('로그인 상태를 확인하지 못했어요.',true);return}
    mrdAreaSaving.add(id);
    try{
      const row=await saveReportArea(rt,workspace,id,value,withNone);
      Object.assign(m,row);if(mrdCurrent&&mrdCurrent!==m&&String(mrdCurrent.id)===id)Object.assign(mrdCurrent,row);
      if(String(mrdCurrent?.id)===id&&!mrdEditing())mrdRenderMeetingInfo(mrdCurrent);
      const name=value===AREA_NONE?'없음':value?(await sheet.loadReportPlaces().then(p=>sheet.areaNameIn(p,value),()=>'')||word('사업영역')):'';
      say(name?word`사업영역을 '${name}'(으)로 바꿨어요.`:word('사업영역 꼬리표를 뺐어요.'));
      await window.__KPTU_RELOAD_MEETINGS__?.();window.dispatchEvent(new CustomEvent('kptu:meetings-changed',{detail:{meeting_id:id}}));
    }catch(err){say((err?.message||word('사업영역을 바꾸지 못했어요.'))+' 다시 선택해 주세요.',true)}
    finally{mrdAreaSaving.delete(id)}}});
}
async function mrdRefreshMeetingList(){await window.__KPTU_RELOAD_MEETINGS__?.();window.dispatchEvent(new CustomEvent('kptu:meetings-changed'))}
// REC-한회의로잇기 PR-3(설계 3-5절): 글 칸(회의 결과, 다른 칸은 특이사항)을 통째로 쓰는 저장이라 '읽었을 때 그대로일 때만'(수정을 시작할 때 읽은 updated_at) 덮는다.
// 그 사이 녹음 잇기 등으로 바뀌었으면(0행) 덮지 않고 묻는다 — [이은 글 보기] / [내 글로 저장](opts.overwrite: 지금 판을 다시 읽어 그 위에 저장).
async function mrdSaveEdit(opts){
  const e=mrdEditor,st=document.querySelector('#mrdEditStatus'),overwrite=opts?.overwrite===true;if(!e)return;
  if(!e.scope||!mrdEditSameScope(e.scope)){st.textContent='로그인 상태를 확인하지 못했어요. 입력은 남겨두었습니다.';st.className='status error';return}
  if(!mrdEditCurrent(e))return;
  const key=mrdEditKey(e),prior=mrdEditAttempts.get(key);if(prior?.pending||prior?.state==='unknown'){mrdEditNotice(e,'앞선 저장 결과를 먼저 확인해 주세요.',!prior.pending);return}
  const name=document.querySelector('#mrdEditTitle').value.trim(),at=document.querySelector('#mrdEditAt').value,transcript=document.querySelector('#mrdEditTranscript').value,notes=document.querySelector('#mrdEditNotes').value,notesOn=!isMeetingKind(reportKindOf(mrdCurrent));
  if(!name||!at){st.textContent=`${reportWords(reportKindOf(mrdCurrent)).nameLabel}과 일시를 입력해 주세요.`;st.className='status error';return}
  let meetingAt;try{meetingAt=toMeetingISO(at);mrdArea()?.check()}catch(err){st.textContent=err.message;st.className='status error';return}
  // MTG-보고창정리: 차수 줄이 창에 있을 때만 차수를 보낸다(다른 칸 기록의 옛 차수는 줄이 없으면 건드리지 않는다). 원문은 비어도 저장한다.
  const roundEl=document.querySelector('#mrdEditRound'),roundRaw=roundEl?roundEl.value:'',body={meeting_at:meetingAt,...(roundEl?{round_no:roundRaw?Number(roundRaw):null}:{}),transcript_text:transcript,...(notesOn?{notes:notes.trim()?notes:''}:{}),...docPatch(mrdCurrent,'transcript_text',recordDocOf(document.querySelector('#mrdEditTranscript'))),...(notesOn?docPatch(mrdCurrent,'notes',notes.trim()?recordDocOf(document.querySelector('#mrdEditNotes')):null):{}),updated_at:new Date().toISOString()};
  // MEET-결과정리 ③: 회의 종류 이름은 series_name, 차수 없는 회의의 짧은 이름은 title(기존 칸). 짧은 이름을 비우면 title은 종류 이름과 같게.
  // 회의명도 짧은 이름도 그대로면 예전 이름 칸(title·series_name)은 건드리지 않는다. 회의명을 바꾸면 지금처럼 두 칸을 그 이름으로 맞추되, 짧은 이름이 있으면 title은 짧은 이름.
  const shortEl=document.querySelector('#mrdEditShortName'),shortName=shortEl?shortEl.value.trim():mrdShortNameStart(mrdCurrent),renamed=name!==mrdMeetingName(mrdCurrent),shortChanged=shortName!==mrdShortNameStart(mrdCurrent);
  if(renamed||shortChanged){const wantTitle=shortName&&shortName!==name?shortName:name;if(renamed||wantTitle!==String(mrdCurrent.title||'').trim())body.title=wantTitle;if(renamed||name!==String(mrdCurrent.series_name||'').trim())body.series_name=name}
  const locNow=document.querySelector('#mrdEditLocation').value.trim(),locStart=String(mrdCurrent.location||'').trim();
  // MTG-참석인원칸(S56-31): [회의] 칸 기록의 참석인원 한 줄. 다른 칸 기록은 줄이 없으므로 건드리지 않는다.
  const whoNow=document.querySelector('#mrdEditAttendees').value.trim(),whoStart=String(mrdCurrent.attendees||'').trim();
  if(mrdAttendeesOn(mrdCurrent)&&whoNow!==whoStart)body.attendees=whoNow||null;
  const a={body,draft:mrdEditDraft(),pending:true,state:'pending'};a.done=new Promise(resolve=>a.finish=resolve);e.request=a;mrdEditAttempts.set(key,a);
  const btn=document.querySelector('#mrdSaveEdit'),label=btn.textContent;btn.disabled=true;btn.textContent='저장 중…';mrdEditNotice(e,'저장 중…');
  // 장소 칸이 서버에 있는지 확인하는 기다림은 반드시 위의 저장 잠금(pending) 뒤에 둔다. 앞에 두면 그 사이 두 번째 누름이 잠금을 통과해 두 번 저장된다.
  if(await locationAvailable().catch(()=>false)&&locNow!==locStart)body.location=locNow||null;
  try{Object.assign(body,await (mrdAreaFields?.body({only:true})??{}))}catch{}
  try{
    if(overwrite){const cur=(await mrdApi(`/rest/v1/app_meetings?id=eq.${encodeURIComponent(e.id)}&workspace_id=eq.${encodeURIComponent(e.scope.workspace)}&select=id,updated_at`,{expectedSessionEpoch:e.scope.epoch,singleFlight:false}))?.[0];if(!cur)throw new Error(word('사업 보고를 찾지 못했어요.'));e.base=cur.updated_at}
    const rows=await mrdApi(`/rest/v1/app_meetings?id=eq.${encodeURIComponent(e.id)}&workspace_id=eq.${encodeURIComponent(e.scope.workspace)}&select=*${sameVersionFilter(e.base)}`,{method:'PATCH',body,prefer:'return=representation',expectedSessionEpoch:e.scope.epoch});
    if(Array.isArray(rows)&&!rows.length&&e.base!==undefined){a.state='conflict';if(mrdEditAttempts.get(key)===a)mrdEditAttempts.delete(key);mrdEditConflict(e);return}
    const row=mrdEditRow(e,rows,body);mrdOwnVersion(e,row);a.state='confirmed';if(renamed&&isMeetingKind(reportKindOf(mrdCurrent)))void window.KPTUMeetingNames?.commitSort?.('mrdEdit',name);if(!mrdEditSameScope(e.scope))return;if(mrdEditAttempts.get(key)===a)mrdEditAttempts.delete(key);
    // Keep the same-target saved model current without touching a replacement draft.
    let linkMsg='';
    {const {next,same,box,summaries,changedText}=mrdLinksChange();
      if(!same||changedText){const r=await saveReportTargets({id:e.id,updated_at:row.updated_at},next,undefined,summaries);if(r.ok&&!r.legacy)box?.afterSave();
        if(!r.ok)linkMsg='연결은 저장하지 못했어요. '+(r.message||'');else{if(r.legacy&&r.skippedOrgs)linkMsg=LEGACY_NOTE;row.project_id=firstProjectId(next);if(r.updated_at)row.updated_at=r.updated_at;mrdEditTargetsStart=next;await window.KPTUTeamData?.refreshReportLinks?.()}}}
    mrdOwnVersion(e,row);if(mrdCurrent?.id===e.id&&mrdCurrent.workspace_id===e.scope.workspace)Object.assign(mrdCurrent,row);
    // STAB-V92: 답을 받기 전에 [취소]·창 닫기·다른 보고로 옮겨 수정 창이 닫혔어도 저장은 서버에 들어갔다(다른 화면으로 떠난 때는 빼고 — 그 화면에 늦게 그리지 않음). 입력 칸은 건드리지 않고,
    // 보던 머리 줄(같은 보고를 보고 있고 새 수정 중이 아닐 때)과 목록은 저장된 판으로 다시 그린다(전에는 목록이 옛 이름에 머묾).
    if(!mrdEditCurrent(e)){if(e.left)return;const shown=()=>mrdEditSameScope(e.scope)&&e.view===mrdRequestEpoch&&mrdCurrent?.id===e.id&&!mrdEditor;if(shown())mrdRenderMeetingInfo(mrdCurrent);await window.__KPTU_RELOAD_MEETINGS__?.();if(shown())window.dispatchEvent(new CustomEvent('kptu:meetings-changed'));return}
    if(mrdEditDraft()!==a.draft){mrdEditNotice(e,'제출한 내용은 저장했습니다. 추가 입력은 남겨두었습니다.');return}
    mrdRenderMeetingInfo(mrdCurrent);btn.disabled=false;btn.textContent=label;mrdSetEdit(false);if(linkMsg){const ms=document.querySelector('#mrdStatus');if(ms){ms.textContent=linkMsg;ms.className='status error'}}
    const sequence=mrdEditSequence;await window.__KPTU_RELOAD_MEETINGS__?.();
    if(mrdEditSameScope(e.scope)&&e.view===mrdRequestEpoch&&sequence===mrdEditSequence&&mrdCurrent?.id===e.id)window.dispatchEvent(new CustomEvent('kptu:meetings-changed'));
  }catch(err){if(a.state==='confirmed')return;a.state=[401,403].includes(err?.status)?'rejected':'unknown';if(mrdEditSameScope(e.scope)&&a.state==='rejected'&&mrdEditAttempts.get(key)===a)mrdEditAttempts.delete(key);mrdEditNotice(e,a.state==='rejected'?'수정 권한을 확인해 주세요. 입력은 유지했습니다.':'저장 결과를 확인하지 못했어요. 입력을 유지했어요.',a.state==='unknown')}
  finally{a.pending=false;a.finish();if(e.request===a&&mrdEditCurrent(e)){btn.disabled=false;btn.textContent=label}}
}
// 내 저장이 서버에 들어갔으면(답을 받았거나, 답을 놓쳤다가 다시 읽어 확인함) 그 판을 '읽은 판'으로 삼는다 — 같은 보고를 다시 연 수정 창도(저장 중에 닫고 다시 연 경우).
// 내 쓰기를 '그 사이 바뀜'으로 잡지 않게.
function mrdOwnVersion(e,row){if(!row||!Object.hasOwn(row,'updated_at'))return;e.base=row.updated_at;if(mrdEditor&&mrdEditor!==e&&mrdEditor.id===e.id)mrdEditor.base=row.updated_at}
// 저장하지 않은 까닭 한 줄 + [이은 글 보기](수정을 접고 지금 글을 다시 읽음) [내 글로 저장](지금 판 위에 내 글로). 잇기가 끝났을 때 수정 중이면 저장 전에도 같은 줄.
function mrdEditConflict(e){
  if(!mrdEditCurrent(e))return;
  const st=document.querySelector('#mrdEditStatus'),joined=!!window.KPTUMeetingJoin?.joinedRecently?.(e.id);
  st.className='status error';
  st.textContent=joined?'그 사이 이 보고에 녹음을 이어 붙였어요. 입력은 남겨 뒀어요.':'그 사이 다른 곳에서 이 보고가 바뀌어 저장하지 않았어요. 입력은 남겨 뒀어요.';
  const make=(text,run)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=text;b.onclick=run;return b};
  st.append(document.createTextNode(' '),make(joined?'이은 글 보기':'바뀐 글 보기',()=>{const id=e.id;mrdSetEdit(false);void mrdReload(id)}),document.createTextNode(' '),make('내 글로 저장',()=>void mrdSaveEdit({overwrite:true})));
}
// REC-한회의로잇기 PR-3: 이 보고에 잇기가 끝나거나 되돌렸으면(meeting-join.js) 보고 있는 창은 다시 읽고, 수정 중이면 덮기 전에 바로 알린다(3-5절 ②).
// PR-4: 보고 있던 보고를 다른 보고에 합쳤으면(reason merged — 그 보고는 휴지통) 창을 닫는다. 수정 중이면 입력을 지우지 않고 한 줄로 알린다.
window.addEventListener('kptu:meeting-join-changed',event=>{
  const id=String(event.detail?.meeting_id||''),reason=event.detail?.reason;if(!id||String(mrdCurrent?.id||'')!==id)return;
  if(reason==='merged'){if(mrdEditor&&mrdEditing())mrdEditGone(mrdEditor);else mrdClose();return}
  if(mrdEditor&&mrdEditing()){if(reason==='joined')mrdEditConflict(mrdEditor);return}
  void mrdReload(id);
});
function mrdEditGone(e){if(!mrdEditCurrent(e))return;const st=document.querySelector('#mrdEditStatus');st.className='status error';st.textContent='이 보고는 다른 보고에 합쳐 휴지통으로 옮겼어요. 입력은 남겨 뒀어요.'}
window.addEventListener('kptu:view-changed',()=>{if(mrdEditor){mrdEditor.left=true;mrdSetEdit(false)}});// left: 화면을 떠나 접힌 수정 — 늦은 저장 답이 그리거나 다시 읽지 않는다(mrdSaveEdit)
window.addEventListener('kptu:session-changed',()=>{if(mrdEditSameScope(mrdEditObservedScope))return;mrdEditObservedScope=null;mrdEditAttempts.clear();mrdEditSequence++;mrdEditor=null;mrdEditInputs.forEach(k=>{const input=document.querySelector('#mrdEdit'+k);if(input)input.value=''})});
window.addEventListener('kptu:dialog-closed',event=>{if(event.detail?.modal?.id==='meetingRoundDetailModal'&&!mrdSeating)mrdSetEdit(false)});
// S58-16: out = 창 밖 줄에서 연 메뉴의 보고 — 창 없이 같은 휴지통 흐름(한 번 묻기 → 지우기 → 목록 다시 읽기 → 되돌리기 알림). 묻는 상자는 누른 줄 옆에 둔다.
async function mrdDeleteMeeting(out=null){const meeting=out?out.meeting:mrdCurrent,epoch=mrdRequestEpoch;if(!meeting||!mrdCanDelete(meeting))return;const {deleteToTrash}=await import('./trash-actions.js');/* 요청 3885(UI-바로반영): 확인 뒤 목록·달력의 그 보고 줄을 곧바로 빼고 서버 일은 뒤에서(거절하면 다시 보임) */const rows=()=>[...document.querySelectorAll(`[data-mrd-meeting="${CSS.escape(meeting.id)}"]`)];let hid=[];const r=await deleteToTrash({kind:'report',id:meeting.id,name:mrdMeetingName(meeting)||meeting.title||'회의',hide:()=>{hid=rows().filter(el=>!el.hidden);hid.forEach(el=>{el.hidden=true})},show:()=>{hid.forEach(el=>{if(el.isConnected)el.hidden=false});hid=[]},remove:()=>mrdApi('/rest/v1/app_meetings?id=eq.'+encodeURIComponent(meeting.id),{method:'DELETE'}),closeBefore:()=>{if(epoch===mrdRequestEpoch&&mrdCurrent?.id===meeting.id)mrdClose()},afterChange:mrdRefreshMeetingList,notify:msg=>notify(msg),...(out?.trigger?.isConnected?{anchor:out.trigger}:{})});if(r.status==='failed'&&(out||(epoch===mrdRequestEpoch&&mrdCurrent?.id===meeting.id)))notify(r.error?.message||String(r.error),{error:true})}
// UI-회의결과창정리: 파일을 고르면 바로 올라간다([업로드] 버튼 없음). 아직 차례가 오지 않은 파일은 ×로 뺄 수 있다.
// MEET-파일AI분류: 파일 올리기는 담당조직·프로젝트 상세와 같은 자료실 올리기 창(library-upload.js)을 연다.
// 파일 올리기·AI 자동 분류는 그 창이 하고, 올라온 자료는 library-files의 meeting_id로 이 사업 보고에 붙는다. 올리기가 끝나면 kptu:documents-changed로 아래 자료 목록이 다시 읽힌다.
async function mrdAddFiles(files){
  const m=mrdCurrent;if(!m||!mrdCanEdit(m))return;
  // ACT-사진 3단계: 끌어다 놓은 파일 중 사진은 사진 줄로 바로 올리고, 나머지만 기존 자료 올리기 창으로 보낸다.
  const {photos,others}=splitPhotoFiles(files);
  if(photos.length)void mrdAddPhotos(photos);
  if(photos.length&&!others.length)return;
  const st=document.querySelector('#mrdStatus'),fail=message=>{st.textContent=message;st.className='status error'};
  if(!(await mrdEnsureLibrary(fail)))return;
  if(mrdCurrent?.id!==m.id)return;
  st.textContent='';st.className='status';
  if(!window.KPTULibrary?.startUploadForMeeting?.({id:m.id,name:`${mrdMeetingName(m)||m.title||word('사업 보고')}${m.round_no?` ${m.round_no}차`:''}`,project_id:m.project_id||''},others))fail('자료 업로드를 열지 못했어요. 잠시 후 다시 눌러 주세요.');
}
// HOTFIX-회의첨부칸 ②(S48-53): PC에서 보기·고치기 면 어디에 파일을 놓아도 이 사업 보고에 붙는다(예전에는 보기 면에서만).
// 사진은 사진 줄로 바로, 나머지는 [+]와 같은 자료실 올리기 창(library-files, meeting_id)으로. 결과 파일(놓은 자리가 결과 칸이거나 이름이 결과)은
// '파일·글로 만들기'와 같은 읽기로 본문을 읽어 결과 칸에 넣을지 묻는다 — 고치는 중이면 고치기 칸 글에 더하고(저장은 [수정 저장]), 보는 중이면 바로 저장한다.
function mrdEditing(){return !document.querySelector('#mrdEditor')?.classList.contains('hidden')}
function mrdDropFace(){return document.querySelector(mrdEditing()?'#mrdEditor':'#mrdView')}
// UX-먼저묻고뒤에처리(요청함 11/09 18:04, 사용자 원칙 "화면 표시 먼저 → 결정·입력 먼저 → 처리는 뒤에서(화면 옮겨도 끝까지)", docs/design-decisions.md):
// 놓자마자 묻고(결과/회의자료를 이름으로 못 정하면 그때, 결과 파일이면 '본문도 결과 칸에 넣을까요? [파일만][넣기]' — 읽기 전에), 고른 뒤에는 뒤처리 줄
// (meeting-drop-queue.mjs)이 파일 올리기 → 본문 읽기 → 결과 칸 더하기를 순서대로 한다. 놓은 그 사업 보고 id로 하므로 다른 보고·다른 화면으로 옮겨도 끝까지 하고,
// 처리 중에 또 놓으면 줄 끝에 선다. 올리기는 창 없이 같은 자료실 올리기 길(library-files, meeting_id, AI 채우기 — 사진 줄과 같은 uploadFileForMeeting).
// 진행: 이 창의 회의자료 칸 아래 올리기 줄(파일마다 막대·%) · 다른 화면이면 하단바 위 한 줄(upload-progress.js).
// 끝·실패·[다시 올리기]는 하단바 위 한 줄 하나(UX-알림하나로 S59-21 — 창 상태 줄·작은 알림·올리기 줄의 '실패 [다시]'로 같은 말을 또 하지 않는다).
let mrdDropQ=null,mrdAskChain=Promise.resolve(),mrdDropRowsView=null;
const mrdDropOwner=new Map(); // 올리는 파일 → 놓은 사업 보고 id(올리기 줄은 지금 보이는 보고 것만 그린다)
const mrdDropTarget=m=>({id:m.id,workspace_id:m.workspace_id,project_id:m.project_id||'',kind:reportKindOf(m),day:seoulDateKey(m.meeting_at),name:`${mrdMeetingName(m)||m.title||word('사업 보고')}${m.round_no?` ${m.round_no}차`:''}`});
function mrdDropStatus(t,text,cls='status',html=''){if(mrdCurrent?.id!==t.id)return;const st=document.querySelector('#mrdStatus');if(st){if(html)st.innerHTML=html;else st.textContent=text;st.className=cls}}
// BIZ-저장먼저닫기(S58-1): 새 사업 보고 [저장] 뒤 뒤 줄에서 올라가는 사진·자료(library-upload.js meetingSending)도, 그 보고를 다시 열면 제 칸에 올리는 줄로 보인다 —
// 사진은 사진 칸(#mrdPhotoRows), 그 밖은 회의자료 칸(#mrdDropRows). 올라간 파일마다 kptu:meeting-file-sent로 칸이 저절로 채워진다(아래 듣는 줄).
const mrdSending=job=>!!mrdCurrent&&!!window.KPTULibrary?.meetingSending?.(mrdCurrent.id,job.file);
let mrdPhotoRowsView=null;
function mrdPaintDropRows(){const host=document.querySelector('#mrdDropRows');if(!host)return;if(!mrdDropRowsView){mrdDropRowsView=mountUploadRows(host,{compact:false,has:job=>!!mrdCurrent&&(mrdDropOwner.get(job.file)===mrdCurrent.id||(mrdSending(job)&&!isPhotoFile(job.file)))});const photoHost=document.querySelector('#mrdPhotoRows');if(photoHost)mrdPhotoRowsView=mountUploadRows(photoHost,{compact:false,has:job=>mrdSending(job)&&isPhotoFile(job.file)});watchUploads(()=>mrdDropRowsView?.paint())}mrdDropRowsView.paint();mrdPhotoRowsView?.paint()}
// 결과 칸 더하기: 놓은 보고를 지금 고치는 중이면 고치기 칸 글에 더하고(저장은 [수정 저장]), 아니면 서버의 지금 글 뒤에 더해 저장한다.
async function mrdDropAddText(t,text){if(mrdCurrent?.id===t.id&&mrdEditing()){const ta=document.querySelector('#mrdEditTranscript');if(ta){ta.value=appendResult(ta.value,text);ta.dispatchEvent(new Event('input',{bubbles:true}));return true}}return mrdAppendResult(t,text)}
// 놓기 한 번(job)의 끝 알림은 하나: 다시 줄 서면 떠 있던 알림을 닫는다. 놓은 파일을 맡아(files) 회의자료 칸 올리기 줄이 '실패 [다시]'를 따로 그리지 않는다.
const mrdDropNotes=new WeakMap();
function mrdDropNote(job,options){mrdDropNotes.get(job)?.close();if(options)mrdDropNotes.set(job,announceDock({files:job.files,...options}));else mrdDropNotes.delete(job)}
function mrdDropReport(ev){
  const {job}=ev,t=job.meeting;
  if(ev.type==='queued'){mrdDropNote(job,null);for(const f of job.files)mrdDropOwner.set(f,t.id);mrdPaintDropRows();mrdDropStatus(t,ev.ahead?`앞서 놓은 파일 다음에 올려요(${job.files.length}개).`:'');return}
  if(ev.type==='uploading'){mrdDropStatus(t,'');return} // 진행은 회의자료 칸 올리기 줄(막대·%) 하나
  if(ev.type==='reading'){mrdDropStatus(t,'','status',`결과 파일 본문 ${waitInlineHtml()}`);return}
  if(ev.type==='blocked'){mrdDropNote(job,{text:`파일 ${job.files.length}개 못 올렸어요`,note:'업무 자료를 불러오지 못했어요. 잠시 후 다시 올려 주세요.',error:true,ms:0,actions:[{label:'다시 올리기',aria:'못 올린 파일 다시 올리기',run:()=>mrdDropQueue().retry(job)}]});mrdDropStatus(t,'');return}
  if(ev.type!=='done')return;
  if(ev.sent){if(t.project_id)window.KPTUDriveSummary?.saved?.();window.dispatchEvent(new CustomEvent('kptu:documents-changed',{detail:{project_id:t.project_id||null,meeting_id:t.id}}))}
  for(const f of job.failed.keys())setUploadRetry(f,()=>mrdDropQueue().retry(job));
  const textLine=ev.text==='added'?' · 결과 칸에 본문을 더했어요':ev.text==='unread'?' · 본문은 읽지 못해 파일만 붙였어요':ev.text==='failed'?' · 결과 칸에 본문을 넣지 못했어요':'';
  const bad=ev.failed>0||ev.text==='failed',retry=bad?()=>mrdDropQueue().retry(job):null;
  const line=ev.failed?`${t.name}: 파일 ${ev.sent}개 올림 · ${ev.failed}개 못 올림${textLine}`:`${t.name}: 파일 ${ev.sent}개를 올렸어요${textLine}`;
  mrdDropNote(job,{text:line,error:bad,ms:bad?0:undefined,actions:retry?[{label:'다시 올리기',aria:'못 올린 파일 다시 올리기',run:retry}]:[]});
  mrdDropStatus(t,'');
  if(!job.failed.size)for(const f of job.files)mrdDropOwner.delete(f);
  mrdPaintDropRows();
}
function mrdDropQueue(){
  return mrdDropQ||=createDropQueue({
    ready:()=>mrdEnsureLibrary(()=>{}),
    upload:(t,file)=>window.KPTULibrary.sendFileForMeeting({id:t.id,project_id:t.project_id,kind:t.kind,day:t.day},file), // 같은 들머리(공용 뒤 줄에서 하나씩 · 화면을 벗어나 끊기면 돌아와 다시 — 끌어 놓기는 PC 길이라 앱에는 넘기지 않는다)
    read:files=>readResultText(files),
    append:mrdDropAddText,
    report:mrdDropReport});
}
async function mrdDropFiles(files,e){
  const m=mrdCurrent;if(!m||!mrdCanEdit(m))return;
  const zone=dropZoneOf(e?.target),anchor=(e?.target?.closest?.('[data-drop-zone]'))||mrdDropFace();
  // 묻는 사이 다른 보고로 옮겨도 놓은 그 보고(m)에 붙인다(회의자료). 사진 줄은 지금 보는 보고에 붙는 길이라 같은 보고일 때만.
  const kept=await mrdSameFiles(files,anchor);if(!kept.length)return;
  const {photos,others}=splitPhotoFiles(kept);
  if(photos.length&&mrdCurrent?.id===m.id)void mrdAddPhotos(photos,{checked:true});
  if(!others.length)return;
  const target=mrdDropTarget(m);
  // 묻기는 한 번에 하나씩(앞 질문이 열려 있으면 그 뒤에), 묻는 데는 읽기·올리기를 기다리지 않는다.
  const asked=mrdAskChain.then(()=>askDropped(others,{zone:zone==='photo'?'':zone,anchor}));
  mrdAskChain=asked.then(()=>{},()=>{});
  const {readFiles}=await asked.catch(()=>({readFiles:[]}));
  mrdDropQueue().add(target,others,readFiles);
}
// 보는 중에 놓은 결과 본문: 서버의 지금 글 뒤에 더해 저장한다('파일·글로 만들기'의 기존 회의 더하기와 같은 PATCH, owner RLS).
// REC-한회의로잇기 PR-3: 읽은 판 그대로일 때만 쓴다(그 사이 녹음 잇기 등으로 바뀌었으면 새 글을 다시 읽어 그 뒤에 더한다, 세 번까지).
async function mrdAppendResult(m,body){
  const st=document.querySelector('#mrdStatus'),ws=m.workspace_id;
  try{
    for(let i=0;i<3;i++){
      const cur=(await mrdApi(`/rest/v1/app_meetings?id=eq.${encodeURIComponent(m.id)}&workspace_id=eq.${encodeURIComponent(ws)}&select=*`))?.[0];
      if(!cur)throw new Error(word('사업 보고를 찾지 못했어요.'));
      const next=appendResult(mrdResultText(cur),body);
      if(next===mrdResultText(cur))return true;
      const rows=await mrdApi(`/rest/v1/app_meetings?id=eq.${encodeURIComponent(m.id)}&workspace_id=eq.${encodeURIComponent(ws)}&select=*${sameVersionFilter(cur.updated_at)}`,{method:'PATCH',prefer:'return=representation',body:{transcript_text:next,updated_at:new Date().toISOString()}});
      if(Array.isArray(rows)&&!rows.length&&cur.updated_at!==undefined)continue;
      if(!Array.isArray(rows)||rows.length!==1)throw new Error(word('사업 보고 저장을 확인하지 못했어요.'));
      if(mrdCurrent?.id===m.id){Object.assign(mrdCurrent,rows[0]);mrdRenderMeetingInfo(mrdCurrent)}
      void mrdRefreshMeetingList();
      return true;
    }
    throw new Error('그 사이 보고가 계속 바뀌었어요. 잠시 뒤 다시 놓아 주세요.');
  }catch(err){if(mrdCurrent?.id===m.id){st.textContent='결과 본문을 넣지 못했어요. '+(err?.message||'');st.className='status error'}return false}
}
// ---- MTG-고치기바로: 세 번째 칸에 붙이기 · 고친 내용 지키기 · 폰 뒤로가기 ----
// 붙임 여부에 따른 겉모양: 붙으면 제목(h2)과 닫기(×)는 없다(상단 줄이 이름·차수를 이미 보이고, 칸은 닫지 않는다). 역할은 창(dialog)이 아니라 영역(region).
function mrdPaintDocked(){
  const m=mrdModalEl();if(!m)return;
  m.classList.toggle('mrd-docked',mrdDocked);
  if(mrdDocked){m.classList.remove('hidden');m.setAttribute('aria-hidden','false');m.setAttribute('role','region');m.removeAttribute('aria-modal');m.removeAttribute('aria-labelledby');m.setAttribute('aria-label',mrdMeetingName(mrdCurrent)||word('사업 보고'));m.dataset.mrdDocked='1'}
  else{m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.setAttribute('aria-labelledby','mrdTitle');m.removeAttribute('aria-label');delete m.dataset.mrdDocked}
  document.querySelector('#mrdTitle')?.classList.toggle('hidden',mrdDocked);
  document.querySelector('#mrdClose')?.classList.toggle('hidden',mrdDocked);
  if(mrdCurrent)mrdPaintMeta(mrdCurrent);
}
// 한 줄 안내(불러오는 중·불러오지 못함). 글이 있으면 보기·고치기 면은 감춘다(다른 사업 보고의 내용이 남아 보이지 않게).
// PHOTO-폰사진못읽음 전수: 실패 이유(err.message)가 있으면 공용 실패 글 뒤에 붙인다(예전에는 만들어 놓고 버렸다).
const MRD_LOAD_FAIL=word('사업 보고를 불러오지 못했어요.');
function mrdShowLoading(text,bad=false){
  const line=document.querySelector('#mrdLoading');if(!line)return;
  if(text===true)line.innerHTML=waitHtml({rows:4});else if(bad)line.innerHTML=failHtml({reason:typeof text==='string'&&text!==MRD_LOAD_FAIL?text:''});else line.textContent=text||'';line.classList.toggle('hidden',!text);line.classList.toggle('error',!!bad);document.querySelector('#mrdAttach')?.classList.toggle('hidden',!!text);
  if(text){document.querySelector('#mrdView')?.classList.add('hidden');document.querySelector('#mrdEditor')?.classList.add('hidden');const meta=document.querySelector('#mrdMeta');if(meta)meta.textContent='';mrdPaintMore(false)}
}
// 고치는 동안 [취소][저장]은 칸에서는 맨 위 오른쪽(제목 줄), 안내 글은 그 아래 줄로 올린다. 팝업과 고치지 않을 때는 아래 줄(footer). 옮길 때만 건드린다.
function mrdPlaceActions(on){
  const want=!!(on&&mrdDocked);if(want===mrdActionsTop)return;mrdActionsTop=want;
  const head=document.querySelector('#meetingRoundDetailModal .modal-head'),ends=head?.querySelector('.mrd-head-ends'),actions=document.querySelector('#mrdEditActions'),st=document.querySelector('#mrdEditStatus'),foot=document.querySelector('#mrdEditFoot');
  if(!head||!ends||!actions||!st||!foot)return;
  if(want){ends.prepend(actions);head.append(st)}else{foot.prepend(st);foot.append(actions)}
}
function mrdFocusEdit(){
  if(!mrdDocked)return;
  const pick=document.querySelector('#mrdEditNameSelect:not(.hidden)')||document.querySelector('#mrdEditTitle');
  queueMicrotask(()=>pick?.focus({preventScroll:true}));
}
// 칸에 앉힌다. 같은 사업 보고가 이미 들어 있으면(칸을 다시 그린 뒤) 다시 읽지 않고, 고치던 내용·스크롤·초점을 그대로 둔다.
async function mrdDock(slot,id){
  const key=String(id??'');if(!slot||!key)return false;
  mrdInstallModal();
  const m=mrdModalEl(),wasDialog=!mrdDocked&&!m.classList.contains('hidden');
  const same=!!mrdCurrent&&String(mrdCurrent.id)===key;
  if(wasDialog){mrdSeating=same;window.KPTUA11y?.dialog.deactivate(m,{restoreFocus:false});mrdSeating=false;if(same)mrdEditHistoryEnd()} // 폰에서 고치기 시작하며 쌓은 기록 한 칸도 거둔다
  delete m.kptuBack;
  if(m.parentElement!==slot)slot.replaceChildren(m);
  mrdDocked=true;mrdPaintDocked();mrdPlaceActions(!!mrdEditor);
  // 같은 보고를 다시 앉힘: 칸 안에서 내려 둔 자리와 열어 둔 ⋯ 메뉴도 그대로(전에는 다시 그릴 때마다 맨 위로 가고 메뉴가 닫혔다).
  if(same){mrdSyncFromList();mrdRestoreView(key);mrdMoreMenu?.reshow();return true}
  mrdMemo=null;
  const epoch=++mrdRequestEpoch;
  mrdEditSequence++;mrdEditor=null;mrdCurrent=null;mrdTodos?.close();mrdMoreMenu?.close();mrdTasks=[];
  const held=mrdHeld.get(key);
  if(held){mrdFill(key,held,true);mrdShowLoading('');mrdTodos?.open()}else mrdShowLoading(true);
  try{
    if(!(await mrdLoadMeeting(key,epoch,{held})))return false;
    if(!held){mrdShowLoading('');mrdTodos?.open()}return true;
  }catch(err){
    if(epoch===mrdRequestEpoch&&!(held&&err?.retryable))mrdShowLoading(err.message||MRD_LOAD_FAIL,true);
    return false;
  }
}
// 칸을 다시 그리기 전에 창을 몸통(body)으로 내려 둔다(칸 안쪽이 지워져도 창과 고치던 내용이 살아 있게). 스크롤·초점은 기억했다가 다시 앉을 때 돌려준다.
function mrdUndock(){
  if(!mrdDocked)return;
  const m=mrdModalEl(),a=document.activeElement;
  mrdMemo={id:String(mrdCurrent?.id??''),top:m.scrollTop,pane:m.parentElement?.scrollTop||0,page:window.scrollY||0,focus:a&&a.id&&m.contains(a)?{id:a.id,start:a.selectionStart??null,end:a.selectionEnd??null}:null};
  // ⋯ 메뉴는 같은 보고로 곧바로 다시 앉으면 그대로 둔다(mrdDock의 reshow). 다시 앉지 않으면(다른 보기·팝업으로 열기) 닫는다.
  mrdTaskMenu?.close();queueMicrotask(()=>{if(!mrdDocked)mrdMoreMenu?.close()});
  document.body.append(m);
  mrdDocked=false;mrdPaintDocked();mrdPlaceActions(false);
  m.classList.add('hidden');m.setAttribute('aria-hidden','true');
}
// 요청 5553번: 펼친 폴드의 칸에서 보던 보고를 접으면(칸이 없어짐) 그 내용·고치던 글 그대로 창으로 잇는다(조직 상세 wdPlace와 같은 길). 아직 받는 중이던 보고는 창으로 새로 연다.
// 뒤로가기는 창 한 겹: 고치는 중이면 읽는 화면으로(고친 글이 있으면 먼저 묻고), 아니면 창을 닫는다.
function mrdFloat(id){
  const m=mrdModalEl();if(!m||mrdDocked)return;
  if(String(mrdCurrent?.id??'')!==String(id)){void mrdOpenMeeting(id,{instant:true});return}
  const memo=mrdMemo;mrdMemo=null;
  const over=[...document.querySelectorAll('body>.modal:not(.hidden)')].find(x=>x!==m)||null;
  document.body.insertBefore(m,over);if(over)m.dataset.kptuHistoryUnder='1';else delete m.dataset.kptuHistoryUnder; // 위에 떠 있던 창은 그대로 위에
  m.kptuBack=()=>{if(!mrdEditor){mrdClose();return true}mrdGuardLeave(()=>mrdSetEdit(false));return false};
  m.classList.remove('hidden');m.setAttribute('aria-hidden','false');
  if(!over)window.KPTUA11y?.dialog.activate(m,{trigger:null,initialFocus:memo?.focus?'#'+CSS.escape(memo.focus.id):'#mrdClose',onRequestClose:mrdClose});
  mrdTodos?.open();
}
// 지금 창(팝업)으로 떠 있는 보고의 id(칸에 앉았거나 닫혀 있으면 '').
function mrdShown(){const m=mrdModalEl();return !m||mrdDocked||m.classList.contains('hidden')?'':String(m.dataset.meetingId||'')}
function mrdRestoreView(key){
  const memo=mrdMemo;mrdMemo=null;if(!memo||memo.id!==key)return;
  // UI-칸안스크롤하나로: PC 칸은 화면 스크롤 하나라 화면 자리(page)도 돌려준다(칸이 잠깐 비어 화면이 짧아졌다가 다시 길어짐).
  const m=mrdModalEl(),set=()=>{if(m)m.scrollTop=memo.top;if(mrdDocked&&memo.pane&&m?.parentElement)m.parentElement.scrollTop=memo.pane;if(mrdDocked&&Math.abs((window.scrollY||0)-memo.page)>1)window.scrollTo({top:memo.page,behavior:'instant'})};set();requestAnimationFrame(set);
  if(memo.focus){const el=document.getElementById(memo.focus.id);if(el&&!el.disabled){el.focus({preventScroll:true});try{if(memo.focus.start!=null)el.setSelectionRange(memo.focus.start,memo.focus.end)}catch{}}}
}
// 목록이 더 새로운 기록을 갖고 있으면(다른 곳에서 연결·칸이 바뀜) 칸에 붙은 창도 맞춘다. 고치는 중에는 입력을 건드리지 않는다.
function mrdSyncFromList(){
  const row=(window.KPTUTeamData?.meetings?.()||[]).find(x=>String(x.id)===String(mrdCurrent?.id));
  if(!row||mrdEditor||!(Date.parse(row.updated_at)>Date.parse(mrdCurrent.updated_at||0)))return;
  Object.assign(mrdCurrent,row);mrdRenderMeetingInfo(mrdCurrent);
}
// 고친 내용이 있는지: 입력 칸이 처음 값과 다르거나 연결할 곳·요약이 바뀌었으면 참(저장 때 보낼 것과 같은 기준).
const mrdEditFieldKeys=['Title','Round','ShortName','At','Transcript','Notes','Location','Attendees'];
// V90-BR1: 글자가 같아도 서식(색·정렬 등)만 바꾼 것도 고친 내용이다 — 결과 원문·특이사항은 편집기에서 고쳤는지도 함께 본다.
function mrdEditFields(){return JSON.stringify([...mrdEditFieldKeys.map(k=>document.querySelector('#mrdEdit'+k)?.value??''),...['Transcript','Notes'].map(k=>recordDocTouched(document.querySelector('#mrdEdit'+k)))])}
function mrdLinksChange(){
  const next=targetList(mrdEditTargets),same=next.length===mrdEditTargetsStart.length&&next.every(t=>mrdEditTargetsStart.some(x=>sameTarget(x,t)));
  const box=mrdSummaryBox(),summaries=box?.summaries()||null;
  return {next,same,box,summaries,changedText:summariesChanged(next,summaries,box?.saved())};
}
function mrdEditDirty(){if(!mrdEditor)return false;if(mrdEditFields()!==mrdEditBase||mrdAreaFields?.changed())return true;const c=mrdLinksChange();return !c.same||c.changedText}
function mrdLeaveClear(){mrdLeaveNext=null;document.querySelector('#mrdLeave')?.classList.add('hidden')}
// 다른 줄을 누르는 것처럼 고치던 화면을 떠나는 일의 문지기: 고친 내용이 없으면 바로 proceed, 있으면 그 자리에 '고친 내용을 저장할까요? [저장] [버리기]' 한 줄을 띄우고 고른 뒤에 proceed.
function mrdGuardLeave(proceed){
  if(!mrdEditor||!mrdEditDirty()){proceed();return true}
  mrdLeaveNext=proceed;
  document.querySelector('#mrdLeave')?.classList.remove('hidden');document.querySelector('#mrdLeaveSave')?.focus({preventScroll:true});
  return false;
}
// 고치는 화면을 떠나 읽는 화면으로(고친 것이 있으면 위 한 줄로 묻고, 고른 뒤 기록 한 칸까지 정리되면 끝난다). 연결 줄로 다른 기록을 열기 전에.
async function mrdLeaveEdit(){
  await new Promise(done=>mrdGuardLeave(done));
  if(mrdEditor)mrdSetEdit(false);
  if(mrdSkipPop>0)await new Promise(done=>window.addEventListener('popstate',()=>queueMicrotask(done),{once:true}));
}
// 폰(팝업): 고치는 화면에 들어갈 때 기록 한 칸을 쌓아, 뒤로가기가 창을 닫지 않고 고치는 화면 → 읽는 화면으로 돌아가게 한다.
const mrdPhone=()=>!!window.matchMedia?.('(max-width:760px)').matches;
function mrdEditHistoryStart(editor){
  if(mrdDocked||mrdEditHistory||!mrdPhone())return;
  window.history.pushState({...window.history.state,kptuMrdEdit:editor.id},'',window.location.href);mrdEditHistory=true;
}
function mrdEditHistoryEnd(){if(!mrdEditHistory)return;mrdEditHistory=false;mrdSkipPop++;window.history.back()}
window.addEventListener('popstate',e=>{
  if(mrdSkipPop>0){mrdSkipPop--;return}
  if(!mrdEditHistory||e.state?.kptuMrdEdit)return;
  mrdEditHistory=false;
  // 고친 내용이 있으면 뒤로가기로 버리지 않는다: 기록 한 칸을 다시 쌓고 같은 한 줄로 묻는다.
  if(mrdEditor&&mrdEditDirty()){mrdEditHistoryStart(mrdEditor);mrdGuardLeave(()=>{});return}
  mrdSetEdit(false);
});
window.addEventListener('kptu:tasks-changed',()=>{if(mrdDocked&&mrdCurrent&&!mrdEditor)void mrdRefreshTasks()});
// 사업 관리가 사업영역 목록을 이미 받았고 0개면 '아직 모름'이 아니라 '없음'이다. 전에는 빈 목록을 모름으로 보고 같은 목록을 한 번 더 기다려,
// 사업영역이 없는 계정은 화면이 두 번째 답이 올 때까지 열리지 않았다(느린 망에서 두 배, 이슈 4454).
function mrdNoProjects(){const c=window.KPTUProjectCatalog?.snapshot?.();return !!c?.loaded&&c.workspaceId===mrdWorkspace&&c.userId===mrdUser?.id&&!c.spaces.length}
async function mrdInit(){const shared=window.KPTURuntime?.context?.read?.()||window.__KPTU_BOOT_CONTEXT__;if(shared?.user?.id&&shared?.workspace?.id){mrdUser=shared.user;mrdWorkspace=shared.workspace.id;mrdRole=shared.membership?.role||null}else{try{mrdUser=await mrdApi('/auth/v1/user')}catch{return false}const ms=await mrdApi('/rest/v1/app_workspace_members?user_id=eq.'+mrdUser.id+'&select=workspace_id,user_id,role&limit=1');if(!ms?.length)return false;mrdWorkspace=ms[0].workspace_id;mrdRole=ms[0].role}const loadedProjects=window.KPTUTeamData?.spaces?.();mrdProjects=Array.isArray(loadedProjects)&&(loadedProjects.length||mrdNoProjects())?loadedProjects:await mrdApi('/rest/v1/app_spaces?workspace_id=eq.'+mrdWorkspace+'&select=id,name,status,parent_id');mrdInstallModal();const list=document.querySelector('#meetingList');if(list){list.addEventListener('click',e=>{if(e.target.closest('button,a,input,select,textarea,label'))return;const card=e.target.closest('[data-mrd-meeting]');if(card)mrdOpenMeeting(card.dataset.mrdMeeting,{instant:true})});list.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-mrd-meeting]')){e.preventDefault();mrdOpenMeeting(e.target.dataset.mrdMeeting,{instant:true})}})}return true}
// PRJ-회의표시: the project detail's 회의 rows open this same meeting result dialog over the projects screen.
// S61-5 REC-전사삭제(사용자 11/13): 회의자료 소리 파일 ⋯ [녹음 글로 옮기기·요약]와 결과를 [수정] 창에 넣는 길은 뺐다. 소리 파일은 다른 자료처럼 열기·내려받기만.
window.KPTUMeetingRoundDetail={open:mrdOpenMeeting,menuAt:mrdMenuAt,outsideMenu:mrdOutsideFollower,dock:mrdDock,undock:mrdUndock,guardLeave:mrdGuardLeave,leaveEdit:mrdLeaveEdit,float:mrdFloat,editing:()=>!!mrdEditor,shown:mrdShown};
window.__KPTU_MEETING_ROUND_DETAIL_READY__=mrdInit().then(ok=>{if(ok)window.dispatchEvent(new CustomEvent('kptu:report-detail-ready'));return ok}).catch(err=>{console.error('meeting detail init',err);return false});
