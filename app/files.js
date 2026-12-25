import {MENU_WORDS} from './menu-words.mjs';
import {waitHtml, barHtml, failHtml, emptyHtml} from './wait-state.js';
import {sendUpload} from './upload-send.mjs';
import {readPages, LIST_CAP} from './files-pages.mjs';
import {readView, readAll, complete, PAGE as CLOUD_PAGE} from './files-paged.mjs';
import {appUpload} from './app-upload.js'; // APP-뒤에서받기 ①(요청 4226): 클라우드 → 이 폰 받기를 폰 앱 뒤에서 받기에 맡김
import {downItems, downChunks, downStrip, downDoneText, downReasonText} from './back-down-model.mjs';
import {putItems, putChunks, putHandAll, putMerge, putStrip, putDoneText, putReasonText, PUT_MAX, PUT_HAND_TOTAL} from './back-put-model.mjs';
import {trackUpload, mountUploadRows, announceDock} from './upload-progress.js'; // UI-올리기진행표시 ②: 기기 → 클라우드 올리기의 막대·%
import {requestLibraryDocument} from './basket-library-send.js';
import {slotBox, slotImg, slotFailed} from './img-slot.js';
import {nearOptions} from './photo-queue.mjs'; // 사진 미리 받기 여유 폭 규칙 한 곳
import {lookLayout, lookOf, lookValue, stepLook, lookCols, thumbWanted, FILES_LOOK_KEY} from './files-look-model.mjs';
import {SOURCES, SOURCE_NAME, SHELVES, SHELF_NAME, SYNC_EVERY_MS, SHELF_LIMIT, FIND_LIMIT, FIND_WAIT_MS,
  TEXT_PREVIEW_BYTES, PDF_FIRST_PAGES, SORTS, SORT_KEYS, SORT_NAME, SORT_DESC_FIRST, kindOf, kindLabel, kindIcon, kindSvg, previewKind, sizeText, folderCountText, isLockedItem, dayText, fullTime,
  directUrl, directType, syncDue, syncFailStep, syncOk, applySyncReply, sortRows, validSort, rowKey, applyChanges, touchesCounts, trailNames, trailIds, pathText, folderKey, treeRows,
  placeOf, whereOf, cleanQuery, findSummary, errorText, failReason, moveCheck, pickRange, groupBySource, touchedFolders, moveTargetOk,
  trashAsk, writeDoneText, writeErrorText, twinRows, TWIN_LIMIT, xferPlan, xferBig, sameNameRows, sameNameAsk, bigAsk, destTitle, destButton, destName,
  pushRecentDest, recentDestOf, xferLine, xferPercent, xferDoneText, XFER_BIG_HOW,
  jobsActive, jobReason, jobStatusText, jobLine, jobPercent, jobStrip, jobsTitle, jobAction, jobCancelable, jobsToCancel, dropJobs, mergeJobs, newlyDone, deviceStalled, deviceDroppedText, DEVICE_DROPPED_NOTE,
  UPLOAD_BIG_HOW, upDropText, upStartText, uploadPlan, upBig, upSameName, upPiece, upResultId,
  starWant, starLabel, applyStars, boxRows, MEDIA_PREVIEW_MAX, HWP_PREVIEW_MAX, HWP_PREVIEW_PAGES, mediaMime, stepFile, pathCopyText, treeFileSkipText, treeBigAsk, treeDoneText, TREE_MOVE_NOTE,
  TREE_DEV_MOVE_NOTE, isPieceFolder, PIECE_FOLDER_TEXT, PIECE_SEND_NOTE, treeDevKeptText, treeDevDoneText, LIB_TREE_MAX, LIB_TREE_BYTES, libTreeTooBigText, UPLOAD_MAX_BYTES} from './files-model.mjs';
// FOLDER-나무새기준 ②(S51-12): 폰 나무는 노트·자료실·사진과 같은 공용 줄·상자. 두 손가락은 줄 크기(folder-pinch.js).
import {ftKeepPlace, ftBindTreeArrows, ftExplorePress, ftHoverExpander, FOLDER_ENTER_LABEL} from './folder-tree-press.mjs';
import {destSheetHtml, newFolderProblem} from './folder-dest-sheet.mjs'; // S69-62 폴더 고르기 창 하나(모양 공용)
import {ftFolderRowHtml, ftMoreRowHtml, ftBoxHtml, ftMoreButtonHtml, ftFocusHtml, ftFocusCount, ftTrashRowHtml, ftEmptyRowHtml, ftWaitRowHtml, ftFailRowHtml, FOLDER_EMPTY_TEXT, FT_PREVIEW} from './folder-tree-ui.mjs';
import {boxShut, toggleBoxShut} from './box-fold.js';
import {riseFromRow, sinkToRow, topOf} from './folder-focus-motion.js';
import {followPane} from './follow-pane.js';
import {bindFolderPinch} from './folder-pinch.js';
import {bindEdgeBack} from './edge-back-swipe.js';
import {walkTo, walkUp, walkUpLabel} from './folder-walk.mjs';
import {fillGestureArea, settleGestureAreas} from './gesture-fill.js';
import {bindTouchDrag} from './touch-drag.js';
import {holdPick, createBackLayer} from './select-mode.js';
import {bindMarquee, onGrip} from './marquee-select.js';
import {appShare, docMimeOf, OUT_FILE_MAX} from './app-share.js';
import {mountSplitResize} from './split-resize.js';
import {twoPaneFrame} from './two-pane.js';
import {folderLook} from './folder-prefs.js'; // FOLDER-순서·색 ③-2: 폴더 색·순서 읽기 사본([파일]·사진 폴더가 같이 씀)
import {colorChoiceHtml, createColorMode} from './folder-look.js';
import {folderShapeHtml} from './folder-look-model.mjs';
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import {openRowMenu, appMenuPoint, rowMenuFollower} from './row-menu.js';
import {sbActHtml, sbCloseHtml} from './select-bar-model.mjs';
import {fitSelectBar, bindSelectBarMenu} from './select-bar.js'; // UI-고르기막대(S69-85): 고르기 막대 한 줄 맞추기 · PCM3 막대 [메뉴]
import {treeMenuItems, fileInfoLine} from './files-tree-menu.mjs';
import {flashRow} from './goto-folder.mjs'; // LIB-최근폴더로가기(S61-12): '최근' 줄 [폴더로 가기] 뒤 그 줄 강조
import {lastClean, lastPut, lastStart} from './files-last-model.mjs';
import {zipPlan, zipName, zipBusyText, zipDoneText} from './files-zip-model.mjs';
import {writeZip} from './weekly-hwpx/zip.mjs';
import {FIND_SCOPES, FIND_DIMS, FIND_DIM_NAME, freshFilter, filterSet, dimLabel, baseOf, findFilter} from './files-find-model.mjs';
import {PINS_MAX, pinParse, pinKey, pinsClean, pinHas, pinAdd, pinRemove, pinMove, pinStep, pinView} from './files-pins-model.mjs';
import {mountReorder} from './reorder-drag.js';
import {setDragGhostImage} from './drag-ghost.js'; // S70-79 STD-끌기모양: 끄는 줄은 공용 이름 조각 하나
import {mountColResize, gripHtml} from './col-resize.js';
import {nextSort, headCellHtml, sortSelectHtml, sortOptions, sortValue, parseSortValue, cleanSort, bindHeadSort} from './head-sort.mjs';
import {askConfirm, askText, notify} from './small-notice.js';
import {screenSameFiles} from './same-file.js'; // UX-이미있는파일알림: 기기에서 넣는 파일은 올리기 전에 같은 이름·크기가 내 작업공간에 있는지 묻는다
import {viewPrefs} from './view-prefs.js';
import {registerScreenFind, refreshScreenFind} from './screen-find.js';
import {recentFolded, toggleRecentFolded} from './recent-fold.js';
import {MORE_LABEL} from './fold-chevron.mjs';
import {recentHumanRows} from './files-auto-model.mjs';
import {brandIconSvg} from './brand-icons.js';
import {treeIconHtml, iconSvg} from './tree-icons.js';
import {photoToggleHtml, bindPhotoTileMenus} from './photo-fold.js';
import {recentSplit} from './photo-fold-model.mjs';
import {openFolderAt, paintDropGroup, blankRootAt} from './drop-open-folder.mjs'; // UI-펼친폴더안놓기전체: 놓일 묶음 표시(공용) // LIB-사진숨김: 폴더 안 사진은 줄에서 빼고 끝에 '사진 n'
import {odLinkButtonHtml, paintOdLink} from './od-link.js';
import {cloudNoneHtml, connectNoteFor} from './connect-note.mjs'; // S62-16: 연결 안내 공용 부품(글 한 줄 → 아래 버튼, 처음 = 연결 · 권한 빠짐 = 다시 연결)
import {gdriveLinkMode} from './photo-sources-model.mjs'; // S62-16: 사진 칩과 같은 구글 드라이브 연결 규칙
import {FILES_SOURCES_KEY, FILES_SRC, filesSourcesValue, toggleFilesSource, visibleSources, chipInfo, filesDeviceKind, PHONE_WIDTH_QUERY} from './files-sources-model.mjs';
import {SOURCES_OFF_TEXT} from './source-flags.mjs';
import {checkFileBase, splitFileName, numberedName, FILE_BASE_MAX} from './file-rename-name.mjs';
import {bindPaste} from './paste-files.mjs';
import {createPhoneFiles} from './phone-files.js';
import {PHONE_SOURCE as PH, phoneTrail, phoneParent, phoneWriteText, PHONE_PAGE, PHONE_LIST_MAX, PHONE_OLD_LIST_TEXT, phoneCountOf, phoneRest, PHONE_SAVE_MAX, PHONE_OLD_APP_TEXT, PHONE_MOVE_TEXT, PHONE_ASK_TEXT, PHONE_CANNOT_TEXT, PHONE_TRASH_BATCH, PHONE_FOLDER_LEFT_NOTE, phoneTrashAsk, phoneFolderDoneText, phoneAppTrashAsk, phoneAppTrashDoneText} from './phone-files-model.mjs';
import {createPcFiles} from './pc-files.js';
import {PC_SOURCE as PC, pcTrail, pcStateText, pcOffRowName, pcDeviceOk, pcParent, pcXferWhy, PC_READONLY_TEXT, PC_PREVIEW_TEXT, PC_PREVIEW_BIG_TEXT, PC_PREVIEW_MAX, PC_WRITE_LATER_TEXT, PC_XFER_MAX, PC_FILE_MAX} from './pc-files-model.mjs';
import {NARROW_QUERY, SPLIT_QUERY} from './screen-width.mjs';
import {FILES_TWO_KEY, twoLayout, twoOn, twoValue, paneSide, sendLabel, paneDest, DROP_ASK_TEXT, FILES_PANES_KEY, panesValue, paneStart, paneChoices, paneSourceLabel} from './files-panes-model.mjs';
import {within, isLoadTimeout} from './load-deadline.js';
import {word} from './brand/brand.mjs';
import {installDragEdgeScroll} from './drag-edge-scroll.js';
import {createSelectKeys, bindEscClear, renameTarget, confirmDelete} from './select-keys.js';
import {uploadLabelHtml} from './upload-label.mjs';
import {bindRowSwipe, PICK, RENAME, DELETE} from './row-swipe.js';
import {patchHtml} from './dom-patch.mjs';
import {quickAct, freshRead} from './quick-act.js';
// UI-끌기가장자리스크롤(S69-15): 이 화면의 HTML 끌기도 끄는 동안 포인터 아래 칸 위·아래 가장자리면 저절로 굴린다(공용 부품 하나, 화면마다 계산 없음).
installDragEdgeScroll();
// FILES-클라우드탐색기 ④ 화면(설계 docs/design/files-explorer.md 4·5·6절, 명진 결정 F1~F9 11/02): 메뉴 '파일'(?view=files). #filesView의 유일한 그리기 주인.
// - 목록은 서버 색인(app_cloud_list·app_cloud_find·app_cloud_trail, owner + 운영자 기능 files일 때만 읽힘)에서 바로 그린다. 클라우드는 부르지 않는다.
// - 갱신(명진 결정 F2, 단축키 아님): 들어올 때 + 2분마다 + 창으로 돌아올 때(1분 지났으면) Edge cloud-files sync(서버가 2분 안이면 클라우드를 부르지 않음). 응답의 바뀐 줄만
//   지금 목록에 입힌다(applyChanges). 많이 바뀌면(reload) 지금 목록을 서버에서 다시 읽는다. 밤 한 번은 서버 예약(⑧).
// - 미리보기(오른쪽 칸 / 폰·폴드는 겹친 칸, 뒤로가기 한 번 = 닫힘): 사진 = 큰 썸네일, PDF = 원본, 오피스 = 서버가 PDF로 바꾼 것(F4),
//   PDF는 저장소에 고정한 pdf.js로 쪽마다 그린다. 글 = 앞 200KB. 그 밖은 이름·크기·위치만 + [열기](클라우드 보기 새 창).
// - S50-33(명진 결정, 시안 승인): [최근]·폰 탭 줄은 없앴다. 폰 첫 화면은 나무(맨 위 '★ 별표 (개수)' · '큰 파일' → 저장소 뿌리 → 폴더, 줄 30px·들여쓰기 7px).
//   폴더·별표를 누르면 같은 자리에서 목록 + 위치 줄(원드라이브 › Pictures). 뒤로가기(브라우저·폰)·‹ = 한 단계 위, 맨 위 목록이면 나무(layer 'files-list').
//   위 줄은 찾기 칸 + 출처 단추(같은 줄 오른쪽 작은 정사각). 맞추기 단추·맞춘 때 글자는 없다(S70-26, 저절로만). PC·폴드 첫 화면은 첫 저장소 맨 위.
// - 폰은 보기·찾기·열기·공유.
// - 쓰기(S48-45 ⑤·⑦): 이름 바꾸기·새 폴더·옮기기(같은 클라우드는 200개까지, 원드라이브↔구글은 전송 목록 — S52-43 ②부터 여러 개·폴더째)·휴지통(F1: 그 클라우드
//   휴지통, 확인 창 한 번). 모두 사람이 누른 것만 Edge cloud-files로 보내고(confirm:true), 서버가 로그인·주인·색인을 다시 본다.
//   고르기: PC는 Ctrl·⌘(하나씩)·Shift(이어서) 누르고 고르기, 폰은 꾹 누르기. 고르면 위에 한 줄 막대(옮기기·이름·휴지통·✕).
//   옮기기: [옮기기] → 옮길 폴더를 열고 [여기로 옮기기](잘라 붙이기와 같음). PC는 줄을 폴더(목록·나무)로 끌어 놓아도 된다.
//   PC 단축키: F2 이름 · Delete 휴지통 · Ctrl+A 모두 고르기 · Ctrl+X 옮기기 · Ctrl+V 여기로 옮기기 · Esc 고르기 풀기.
//   결과는 서버가 돌려준 바뀐 줄로 지금 목록을 고친다(sync와 같은 applyChanges, 다시 그리기 주인은 이 파일 하나).
// FILES-출처켜고끄기·두드라이브나무(S49-21, 요청함 11/04 07:34): 위 줄 오른쪽 출처 아이콘 [원드라이브][구글 드라이브](사진 화면과 같은 부품: od-link.js·brand-icons.js·source-chips.css)로
//   켜기/끄기(서버 view_prefs.files_sources의 이 기기 칸 — 폰 앱·폰 브라우저·PC 따로, files-sources-model.mjs). 켜진(연결된 것 중) 출처만 폴더·[별표]·찾기·나무에 보인다. 모두 끄면 '위 출처 아이콘을 켜 주세요' 한 줄.
//   끄기는 보기에서만 빠진다(연결·색인·밤 예약은 그대로). 연결 안 된 출처는 누르면 연결 안내 한 줄.
//   나무: 켜진 드라이브가 맨 위 줄(▸)로 나란히, 아래로 폴더를 펼치고 접는다. 폰(600px 미만)도 첫 화면이 같은 나무(한 화면에 두 드라이브, 여러 단계 펼치기),
//   폴더 이름을 누르면 그 폴더 안 목록(pane 'list'), 목록 맨 위 ‹ 로 나무(pane 'tree')로 돌아온다. 펼친 폴더는 그 폴더를 바로 읽어(Edge folder) 채우고 한 번 읽은 폴더는 다시 부르지 않는다(directDone).
//   펼침 상태는 이 탭 메모리만(서버에 저장하지 않음). 켜기/끄기만 서버에 기억해 다른 기기에서도 같다.
// FILES-통합 2-① 복사(S49-27, 명진 결정 H-3·H-4·H-5, 시안 files-unified-mockup.html ③④⑤): 고르기 막대 'N개 · [복사][옮기기][이름][휴지통] ✕' →
//   받을 곳 창(하단바 위, 최근 보낸 곳 칩 3개는 서버 view_prefs.files_dest_recent, 켜진 저장소 나무, [새 폴더][여기에 복사/옮기기]) → 같은 이름은 한 번 묻기
//   ([그래도 하기] = 서버가 '이름 (2)'로 번호 붙여 둘 다 둠 / [건너뛰기], '남은 것도 모두 같게') → 200MB 넘는 클라우드 사이 파일은 묻고 이 판에서는 다음 판 안내로 건너뜀
//   → 하단바 위 얇은 전송 줄 '2/5 보내는 중'(차례로 하나씩). 폴더째 복사는 S52-43 ②부터 원드라이브↔구글, S53-8부터 내 PC·이 폰과도(treeUp·treeDev). PC Ctrl+C·Ctrl+X → Ctrl+V.
// FILES-통합 2-② 전송 목록(S49-28, 명진 결정 H-4·H-6, 시안 ⑤⑧): 복사와 다른 저장소로 옮기기는 서버 작업표(Edge job_add → app_cloud_jobs)에 한 건 = 한 줄로 넣고
//   서버가 화면을 닫아도 차례로 잇는다(200MB 넘는 것은 [그래도 보내기]를 누른 것만 10MB 조각씩). 같은 저장소 안 옮기기는 지금처럼 move 한 번.
//   하단바 위 전송 줄을 누르면 전송 목록(폰: 하단바 위 칸, PC: 오른쪽 아래 작은 칸) — 줄마다 진행 막대·[멈춤]/[이어 하기]/[다시], '모두 멈춤'.
//   멈춘·실패한 줄은 [취소](확인 한 번, 되돌리기 없음 — 남은 전송만 끝내고 보낸 파일은 그대로), 머리 '멈춘 것 모두 취소'(FILES-전송취소, 클라우드 사이 줄만).
//   기기에서 올리다 멈춘 줄은 목록에 남기지 않는다 — 서버에서 끝내고 한 번만 알림(FILES-기기멈춤줄없앰, deviceStalled).
//   목록은 서버(job_list)에서 읽어 그린다. 보내는 것이 있는 동안만 2초마다 다시 읽고(화면이 보일 때만), 다시 열면 서버 목록으로 이어 보인다. 기기 저장 없음.
// FILES-통합 2-③ 두 칸(S49-30, 명진 결정 H-2, 시안 ⑥⑧): 폴드 펼침(600~1199, S51-18 전에는 761~)·PC(1200~)에서 위 줄 [두 칸]. 폴드 펼침은 기본 두 칸, PC는 기본 한 칸(나무·목록·미리보기),
//   폰(600px 미만)은 늘 한 칸. 켬은 서버 view_prefs.files_two(기기 종류별 · 폭 종류별, files-panes-model.mjs). 상태는 '칸 2개'(state.panes) — 한 칸 화면은 같은 코드로 칸 0 하나만 그린다.
//   칸마다 따로: 저장소·위치 줄·목록·정렬·고르기·찾기. 지금 칸(state.cur)은 칸 위 줄 밑선(fx-cur). 칸을 누르거나 Tab으로 바꾼다.
//   고르기 막대는 '→ 오른쪽에 복사 / → 옮기기'(받을 곳 = 반대 칸의 지금 폴더, 받을 곳 창 없이). 같은 이름·200MB 묻기·전송 목록은 2-①·2-② 그대로(xferRun).
//   칸 사이 끌어 놓기: 놓으면 '복사 · 옮기기' 작은 고르기. PC 키(두 칸일 때): F5 반대 칸에 복사 · F6 옮기기 · Tab 칸 바꾸기(입력 칸 안에서는 안 함). F2·Del은 그대로.
//   폴드 두 칸은 나무 대신 칸 위 줄 ▾(그 칸 위로 나무가 내려옴). 미리보기는 두 칸이면 덮는 칸(뒤로가기 한 번 = 닫힘).
// FILES-통합 3단계 '이 폰'(S49-51, 명진 결정 H-1·H-7, 폰 앱 0.5.0+): 위 줄 출처 아이콘에 [이 폰](폰 앱에서만). 앱 다리(phone-files.js)로 폰 저장 공간을 읽는다 —
//   나무 뿌리 줄에 '이 폰'(폴더 펼치기·목록). 미리보기·받기·공유는 폰 안에서 읽는다.
//   폰 파일 → 클라우드 [복사]는 올리기 길(upload_open, 2-④)을 그대로 쓴다(바이트는 폰 앱 안에서 읽어 클라우드 자리로 바로 보냄, 서버 Edge를 거치지 않음).
//   3-③(앱이 쓰기를 알 때, state.write): 클라우드 → 폰 [복사](받을 곳 창에 '이 폰', Edge media로 받아 앱이 그 폴더에 씀 — 같은 이름은 한 번 묻고 앱이 번호를 붙임, 덮어쓰기 없음),
//   폰 쪽 새 폴더·이름 바꾸기·휴지통(사람이 누른 것만, 휴지통은 확인 한 번 + 안드로이드 휴지통). 폰이 낀 옮기기는 아직 없다(복사 뒤 원본 지우기 안내).
//   [별표]·[큰 파일]·찾기는 클라우드만(폰 별표는 두지 않음, 설계 D-6).
//   폰 파일 목록은 이 화면 메모리에만 있고 서버·기기에 저장하지 않는다. [이 폰] 켜기/끄기는 이번 접속만 기억한다(서버 기억은 DB 한 칸이 더 필요해 다음 PR).
// FILES-내PC드라이브 ②(S50-27, 시안 A, 명진 결정 11/05 D1~D5·시안 A): 윈도우 PC 브라우저에서 바구니 PC 앱(0.3.0+) 문(pc-files.js, 127.0.0.1)이 같은 계정으로 답하면
//   나무 맨 끝 뿌리에 '내 PC'(원드라이브·구글 드라이브 다음 줄) → 드라이브(C:·D: …) → 폴더. 두 칸이면 칸마다 나무에서 '내 PC'를 고른다(왼쪽 내 PC · 오른쪽 원드라이브처럼).
//   이 단계는 보기·열기만: 파일 [이 PC에서 열기]·[탐색기에서 위치](그 PC의 프로그램이 엶, 바이트는 브라우저로 안 옴). 미리보기 그림·복사·옮기기·이름·휴지통·별표·색은 없다(다음 단계).
//   찾기에 PC 파일을 섞지 않는다(D3). 문이 답하지 않으면 '내 PC · 꺼짐' 흐린 줄 + 누르면 켜는 법 한 줄. 크롬 허락 창이 뜰 수 있으면 저절로 두드리지 않는다(누를 때만).
//   PC 목록·이름은 이 화면 메모리에만(서버·주소창·브라우저 저장소에 남기지 않음). 위 줄 [내 PC] 켜기/끄기는 이번 접속만 기억한다.
// FILES-내PC클라우드옮기기(S52-41, 요청함 11/08 1순위, 설계 docs/design/files-manager-audit.md A-1·C-1): 바구니 PC 앱 0.4.0+(문 hello의 can에 read·write·trash)이면
//   내 PC ↔ 원드라이브·구글 드라이브 복사·옮기기 — 칸 사이(·나무·폴더 줄) 끌어 놓기 → [복사][옮기기], 두 칸 F5/F6·'→ 오른쪽에 복사', Ctrl+C·X·V, 고르기 막대·⋯ [복사][옮기기]·받을 곳 창.
//   내 PC 줄도 끌기·놓기 대상(폴더 줄·드라이브 줄, '내 PC' 맨 위 목록은 받을 곳이 아님). 같은 이름은 한 번 묻고([그래도 하기] = '이름 (2)', 덮어쓰기 없음).
//   내 PC → 클라우드: 문에서 4MB씩 읽어(화면 메모리) 지금 올리기 길(upload_open·전송 목록·올리기 진행 표시 그대로). 옮기기면 서버가 올린 파일을 맞춘 뒤(upload_done)에만 원본을 윈도우 휴지통으로.
//   클라우드 → 내 PC: Edge media로 받아 문에 4MB씩 새 파일로 씀(문이 숨긴 조각 파일 → 크기가 맞으면 이름). 옮기기면 다 쓴 것만 클라우드 휴지통으로.
//   한 번에 20개·한 파일 1GB까지(폴더째는 S53-8 treeUp·treeDev — 개수 한도 없음, FILES-옮기기한도없앰 ②). 내 PC와 이 폰 사이는 없음(pcXferWhy가 한 줄로 막음).
//   문 검사(127.0.0.1·허용 출처·매 요청 로그인 토큰)는 그대로. PC 경로·이름은 서버·로그·'최근 보낸 곳'에 남기지 않는다. 쓰기는 사람이 누른 것만.
// FILES-폰보기끌기 ①(S51-20, 시안 files-phone-grid-two-drag.html ①): 목록 위 두 손가락 벌리기 = 목록 → 격자 → 큰 격자, 오므리기 = 반대(폰·두 칸의 칸 3·2칸, 폴드·PC 한 칸 4·3칸).
//   사진은 목록·격자 모두 작은 그림(Edge thumb small · 이 폰은 앱 다리, 화면에 들어온 칸만), 폴더는 큰 폴더. 마지막 보기는 서버 view_prefs.files_look(기기 칸 · 폭 칸).
//   격자 칸은 목록 줄과 같은 단추·같은 data-*라 누르기·꾹 누르기·끌어 놓기 길이 그대로다. 찾는 중 목록은 늘 목록.
// FILES-폰보기끌기 ②(S51-20): 폰도 [두 칸 보기] = 위·아래 두 칸(files_two.<기기>.narrow). 폰 한 칸 흐름(나무 ⇄ 목록·뒤로가기)은 solo() 한 곳.
// FILES-폰보기끌기 ③(S51-20): 꾹 눌러 끌기(touch-drag.js) — 폴더(같은 칸·다른 칸·▾ 나무) 위 보라 점선, 놓으면 [복사][옮기기]. 같은 저장소 옮기기는 알림 [되돌리기].
// FILES-두칸나무접기(S52-41 ③, 명진 결정 (가) 11/08, 시안 files-two-pane-tree.html): 두 칸 보기(폴드 펼침·PC)면 왼쪽 나무를 접어 두고 맨 위 줄 왼쪽 ◫로 열고 닫는다
//   (서버 view_prefs.files_tree.<기기>.<fold|wide>, 없으면 접힘 — 적용 전에는 이번 접속만). 나무에서 누른 폴더는 지금 칸(초록 테두리)에 열린다. 칸 위 [출처 ▾] 맨 위에 별표·큰 파일.
//   나무 폴더 줄도 끌어서 칸·다른 나무 폴더에 놓을 수 있다(칸에 놓으면 [복사][옮기기]). 한 칸 보기·폰은 그대로.
// FILES-폴더고정(S52-41 ④, 시안 files-pinned-folders.html): 나무 맨 위(별표 위) '📌 고정한 폴더' 상자 — 어느 출처 폴더든, 줄 오른쪽 흐린 출처 글자, 누르면 그 폴더(두 칸이면 지금 칸),
//   ⠿(왼쪽, 공용 reorder-drag.js)로 순서. 폴더 ⋯·PC 우클릭 [위에 고정]·[고정 풀기], 나무 이름 옆 작은 📌, 칸 위 [출처 ▾] 맨 위에도.
//   클라우드 고정은 서버 view_prefs.files_pins('od:<id>'·'gd:<id>', 12개까지, 모든 기기 같게, 별표와 따로 — 적용 전에는 이번 접속만).
//   내 PC 고정은 그 PC에만(바구니 PC 앱 문 /v1/pins, 서버·브라우저 저장소·로그에 경로 없음) — 고정한 그 PC에서만 보인다. 출처를 껐거나 연결이 끊기면 흐리게 '연결 안 됨'(지우지 않음).
// FILES-내PC쓰기(S52-43 ①, 바구니 PC 앱 0.5.0+ — 문 hello의 can에 edit): 내 PC 줄도 클라우드와 같은 메뉴 — 고르기 막대 [복사][옮기기][이름][휴지통],
//   ⋯·우클릭(파일 = 열기·복사·옮기기·이름 바꾸기·휴지통, 폴더 = 열기·새 폴더·옮기기·이름 바꾸기·고정·휴지통), 위 줄 [새 폴더], F2·Delete.
//   내 PC 안끼리 옮기기(파일·폴더, 폴더는 같은 드라이브)·복사(파일) — 끌어 놓기(같은 칸은 기본 옮기기, 반대 칸은 [복사][옮기기])·Ctrl+C·X·V·받을 곳 창.
//   같은 이름은 한 번 묻고 [그래도 하기] = '이름 (2)'(문이 덮어쓰지 않음). 휴지통은 확인 한 번 → 윈도우 휴지통(드라이브는 아님).
//   미리보기: 0.4.0+ 문이면 사진·PDF(50MB까지)·글(앞 200KB)을 클라우드와 같은 보기 칸에(문에서 화면 메모리로 읽음). 오피스·한글은 이름·크기만.
//   PC 경로·이름은 서버·로그·브라우저 저장소에 남기지 않는다. 고정한 PC 폴더를 바꾸거나 옮기면 그 PC의 고정 목록 경로도 따라간다.
// FILES-저장소사이·되돌리기(S52-43 ②): 원드라이브 ↔ 구글 드라이브 폴더째 복사·옮기기(받을 곳에 같은 폴더 모양을 mkdir로 만들고 안의 파일을 전송 목록에 펼쳐 넣음,
//   개수 한도 없이 전송 목록에 나눠 넣음, 옮기기면 원래 폴더는 빈 폴더로 남음 — treeAcross). 여러 개 옮기기도 전송 목록(1개 제한 없음).
//   폰 ↔ 클라우드 옮기기(앱 3-③ 판): 복사한 뒤 원본을 휴지통으로(폰 → 클라우드는 서버가 맞춘 뒤 안드로이드 휴지통, 클라우드 → 폰은 다 받은 것만 클라우드 휴지통).
//   이름 바꾸기(클라우드·이 폰·내 PC)·내 PC 안 옮기기도 알림 [되돌리기](같은 저장소 클라우드 옮기기는 앞서 있음). 휴지통은 그 저장소 휴지통에서 되살린다(F1 그대로).
// FILES-관리자마무리(S52-43 ③): 미리보기 머리 줄 ← →(키 ←·→) = 같은 목록의 앞·다음 파일, 동영상·소리는 미리보기 칸에서 재생(200MB까지, blob: 메모리),
//   파일·폴더 ⋯·우클릭 [경로 복사](클립보드에만 — 내 PC는 실제 경로, 그 밖은 '원드라이브 › 문서 › 이름'), 그림·파일 붙여넣기(Ctrl+V) = 지금 클라우드 폴더에 올리기.
// FILES-관리자마무리 ②(S52-44): 칸마다 마지막으로 보던 원드라이브·구글 드라이브 폴더를 서버에 기억(view_prefs.files_last, files-last-model.mjs — 적용 전에는 이번 접속만).
//   PC·폴드 첫 칸·두 칸의 각 칸을 처음 열 때 그 저장소의 마지막 폴더로(폰 한 칸 첫 화면은 그대로 나무). 그 폴더가 없어졌으면 맨 위로 열고 기억을 지운다.
//   이 폰·내 PC 위치·폴더 이름은 서버에 두지 않는다.
// FILES-관리자마무리 ③④⑤(S52-44): 한글(HWP·HWPX) 미리보기 = 저장소 한글 엔진(칸막이 iframe)이 그린 앞 10쪽을 blob: SVG 그림으로(30MB까지).
//   찾기 결과 위 거르기 줄 — [이 폴더|전체](폴더를 연 칸, 서버 위치 글자로) · 종류 · 날짜 · 크기 칩(작은 메뉴). 받은 줄 안에서 화면이 거른다(files-find-model.mjs).
//   여러 개 고른 줄 ⋯·우클릭 [여러 개 받기] = 파일만 zip 하나(압축 없이 담기, 100개·500MB까지, files-zip-model.mjs). 줄 300개가 넘는 폴더는 화면 밖 줄을 그리지 않는다
//   (content-visibility). PC 두 칸(1200px~)도 종류 열을 보인다.
// 저장은 서버만: 목록은 이 탭 메모리(열린 동안만), 받은 그림·PDF는 blob: 주소(메모리)로만 두고 화면을 떠나면 놓는다. 기기 저장 없음.
// 파일 이름은 모두 글자로만 그린다(esc). 로그에 파일 이름·id를 남기지 않는다.

(() => {
if (window.KPTUFiles) return;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// 종류 아이콘 속: 그림 이름이 있으면 공용 SVG, 없으면 짧은 글자(P·한·W 등).
const kindIco = r => (kindSvg(r) ? iconSvg(kindSvg(r), {size: 14}) : esc(kindIcon(r)));
const starFace = on => iconSvg(on ? 'star' : 'starLine', {size: 15});
const STAR_ICO = `<span class="fx-star" aria-label="별표">${iconSvg('star', {size: 11})}</span>`;
const FN = '/functions/v1/cloud-files';
const MEDIA_BIG_TEXT = '200MB가 넘어 여기서는 재생하지 않아요. [열기]로 보세요';
const HWP_BIG_TEXT = '30MB가 넘는 한글 파일은 여기서 보지 않아요. [열기]로 보세요';
// FILES-폴드나무목록 ⑥(S51-18): 폰 한 칸인가는 공용 판정(screen-width.mjs, 600px 미만). 펼친 폴드(약 673~884px)는 폴드 칸(나무 | 목록).
const PHONE = window.matchMedia(NARROW_QUERY);
// 출처 켜기/끄기를 기억하는 기기 칸(폰 앱·폰 브라우저·PC, 명진 결정 H-8). 화면을 연 때 한 번 정한다. 기억 칸은 지금까지처럼 760px 기준(바꾸면 기억한 켜기/끄기가 다른 칸으로 감).
const DEVICE = filesDeviceKind({ua: navigator.userAgent || '', narrow: !!window.matchMedia(PHONE_WIDTH_QUERY).matches});
const WIDE = window.matchMedia('(min-width:1200px)');
// 손가락이 주 입력인 기기(폰·폴드): 줄을 HTML 끌기(draggable)로 두지 않는다 — 안드로이드 크롬은 길게 누르면 그 끌기를 시작해 꾹 눌러 끌기(touch-drag.js)를 끊는다.
const TOUCH = window.matchMedia('(hover: none) and (pointer: coarse)');
const GDRIVE_SVG = brandIconSvg('gdrive', {size: 16, cls: 'fx-src-ic'});
const PDF_LIB = new URL('./pdf-lib/pdfjs-dist-6.3.289/', import.meta.url);
// '이 폰' 다리(폰 앱에서만 usable). phoneOff = 이번 접속에서 [이 폰]을 끔(메모리만).
const phone = createPhoneFiles(window);
// APP-뒤에서받기 ①(요청 4226): 클라우드 → 이 폰 받기(복사·옮기기)는 폰 앱 '뒤에서 올리기' 작업(WorkManager 앞쪽 작업)에 맡긴다.
//   화면은 '무엇을 어디로'만 넘기고, 받는 동안·끝난 뒤 상태는 앱이 알려 준다(appUp.downs — 이 화면이 따로 저장하지 않음, 전송 줄이 그대로 그림).
//   앱을 나가도·화면을 꺼도 이어 받고, 앱으로 돌아오면 전송 줄이 그 상태를 잇는다. 다리가 없으면(PC·폰 브라우저·옛 앱·위젯 로그인 없음) 지금 길(화면 안 받기).
const appUp = appUpload(window);
const downDone = new Set();
// APP-뒤에서올리기 ②(요청 4226 ②): 이 폰 → 클라우드 올리기도 앱에 맡긴다(appUp.puts — 이 화면이 따로 저장하지 않음). 끝난 묶음은 한 번만 알린다.
const putDone = new Set();
// FIX4561: 한 번에 나눠 맡긴 묶음들(한 무리): 묶음 id → {ids:Set, handing}(이 탭 메모리만). 전송 줄은 전체 수로, 끝 알림·옮기기 원본은 무리가 다 끝난 뒤 한 번.
const putGroups = new Map();
const putLinked = id => putGroups.get(id)?.ids || null;
let phoneOff = false;
// '내 PC' 다리(윈도우 PC 브라우저에서만). 문에는 지금 Web2 로그인 토큰을 매 요청 싣는다(문이 같은 계정인지 본다). pcOff = 이번 접속에서 [내 PC]를 끔.
const pc = createPcFiles(window, {enabled: pcDeviceOk({ua: navigator.userAgent || '', kind: DEVICE}), token: async () => {
  const r = window.KPTURuntime;
  if (!r || !(await r.session.ensure())) return '';
  return r.session.read()?.access_token || '';
}});
let pcOff = false;
const PC_SVG = '<svg class="fx-src-ic" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="8.5" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6 14h4M8 11v3" stroke="currentColor" stroke-width="1.4" fill="none"/></svg>';
// S62-40: [두 칸 보기] 아이콘(네모 하나를 가운데 선으로 나눈 그림). 폰은 위·아래 두 칸이라 가로 선, 600px~는 CSS가 돌려 세로 선(왼쪽·오른쪽 두 칸).
// S69-38 FILES-보기두칸(명진 11/24 '오른쪽 위 두 칸 아이콘을 자료실과 같은 붙은 버튼으로'): [한 칸 | 두 칸] 붙은 단추(공용 ⑤ 보기 바꾸기 ds-seg, 자료실과 같은 그림).
const ONE_SVG = '<svg class="fx-one-ic" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
const TWO_SVG = '<svg class="fx-two-ic" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 8h12" stroke="currentColor" stroke-width="1.4"/></svg>';
// FILES-머리한줄(2026-11-29 사용자 결정, docs/design/approved/files-head-one-line.md): 보기 바꾸기는 단추 하나 — 지금 보기의 그림 하나만 보이고 누르면 다른 보기.
// 읽기 이름은 '보기: 한 칸'/'보기: 두 칸'(지금 보기), 모양은 공용 ⑥ 아이콘 단추. 폰·폴드·PC 같은 단추(옛 붙은 [한 칸 | 두 칸] 둘은 없앴다).
// 그림·이름은 칸 배치(data-fx-two)를 정하는 같은 그리기(paintTop)에서 맞춘다 — 보기 단추와 칸 모양이 늘 같은 때 바뀐다.
const viewButtonHtml = on => `<button type="button" class="icon-btn fx-view-tog" data-fx-view="${on ? 'two' : 'one'}" data-sub-tabs-line aria-label="보기: ${on ? '두 칸' : '한 칸'}" title="보기: ${on ? '두 칸' : '한 칸'}">${ONE_SVG}${TWO_SVG}</button>`;
function paintViewButton(on) {
  const b = viewBtn;
  if (!b) return;
  const now = on ? 'two' : 'one', label = `보기: ${on ? '두 칸' : '한 칸'}`;
  if (b.dataset.fxView !== now) b.dataset.fxView = now;
  if (b.getAttribute('aria-label') !== label) { b.setAttribute('aria-label', label); b.title = label; }
}
const PHONE_SVG = '<svg class="fx-src-ic" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="1.5" width="8" height="13" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="12.2" r=".8" fill="currentColor"/></svg>';

// S52-07 칸 머리 출처 그림(위 줄 출처 아이콘과 같은 그림).
const PANE_SRC_SVG = {od: brandIconSvg('onedrive', {size: 16, cls: 'fx-src-ic'}), gd: GDRIVE_SVG, ph: PHONE_SVG, pc: PC_SVG};

// 목록 칸 하나(칸 0 = 한 칸 화면의 그 칸 / 두 칸이면 왼쪽, 칸 1 = 두 칸일 때만 있는 오른쪽). 칸 위 줄(fx-ptop)은 두 칸일 때만 보인다.
const paneHtml = i => `<div class="fx-listcol" data-fx-pane-i="${i}"><div class="fx-ptop" data-fx-ptop hidden></div><nav class="fx-ptree nx-tree" data-fx-ptree aria-label="${i ? '오른쪽' : '왼쪽'} 칸 폴더" hidden></nav>`
  + `<div class="fx-wait" data-fx-wait hidden></div><section class="fx-list" data-fx-list aria-label="${i ? '오른쪽 칸 파일 목록' : '파일 목록'}"></section></div>`;
function install() {
  if (document.getElementById('filesView')) return;
  document.getElementById('appView')?.insertAdjacentHTML('beforeend', `<section id="filesView" class="view-panel hidden" aria-labelledby="fxTitle">
<h2 id="fxTitle" class="screen-title">드라이브</h2>
<div id="filesRoot" class="fx" data-fx-pane="list">
<div class="fx-top" data-sub-tabs-slot><button type="button" class="icon-btn fx-tree-tog" data-fx-tree-tog aria-pressed="false" aria-label="폴더 나무 열기" title="폴더 나무 열기" hidden>◫</button><nav class="fx-crumb" data-fx-crumb aria-label="위치"></nav>${sortSelectHtml({keys: SORTS, names: SORT_NAME, cur: null, className: 'fx-sort', attrs: 'data-fx-sort', descFirst: SORT_DESC_FIRST})}<button type="button" class="fx-btn fx-mkdir" data-fx-mkdir hidden>새 폴더</button><button type="button" class="fx-btn fx-upload up-clip-btn" data-fx-upload hidden>${uploadLabelHtml()}</button><input type="file" multiple hidden data-fx-file aria-hidden="true" tabindex="-1"><span class="fx-srcs src-chips" data-fx-srcs data-sub-tabs-line role="group" aria-label="파일 출처" hidden>${odLinkButtonHtml('data-fx-src="od" data-src-chip aria-pressed="true"')}<button type="button" class="mini fx-src-btn" data-fx-src="gd" data-src-chip aria-pressed="true" aria-label="구글 드라이브" title="구글 드라이브" hidden>${GDRIVE_SVG}</button><button type="button" class="mini fx-src-btn" data-fx-src="ph" data-src-chip aria-pressed="false" aria-label="이 폰" title="이 폰" hidden>${PHONE_SVG}</button><button type="button" class="mini fx-src-btn" data-fx-src="pc" data-src-chip aria-pressed="false" aria-label="내 PC" title="내 PC" hidden>${PC_SVG}</button></span>${viewButtonHtml(false)}</div>
<div class="fx-bar" data-fx-bar role="toolbar" aria-label="선택한 것" hidden></div>
<p class="fx-note" data-fx-note role="status" hidden></p><div class="fx-connect" data-fx-connect-box role="status" hidden></div>
<div class="fx-up" data-fx-uprows hidden></div>
<div class="fx-cols" data-fx-cols><nav class="fx-tree nx-tree" data-fx-tree aria-label="폴더"></nav><div class="fx-main" data-fx-main>${paneHtml(0)}<aside class="fx-prev" data-fx-prev aria-label="미리보기" hidden></aside></div></div>
<div class="fx-dim" data-fx-dim hidden></div><section class="fx-dest" data-fx-dest role="dialog" aria-modal="true" aria-labelledby="fxDestTitle" hidden></section>
<div class="fx-askbox" data-fx-askbox hidden></div><div class="fx-drop-ask" data-fx-dropask role="dialog" aria-label="놓을 때 선택" hidden></div><section class="fx-jobs" data-fx-jobs role="dialog" aria-labelledby="fxJobsTitle" hidden></section><div class="fx-xfer" data-fx-xfer role="status" aria-live="polite" hidden></div>
</div></section>`);
}
install();

const root = document.getElementById('filesRoot');
const $ = sel => root?.querySelector(sel);
// V93-FT1(2026-12-09 사용자 결정, 요청 3879): 폰·폴드(~760px)에서 머리 줄의 출처 그림 단추 묶음·보기 단추는 앱 머리 줄 제목 오른쪽으로 옮겨진다(menu-sub-tabs.js —
// [data-sub-tabs-line]). 그래서 이 둘은 화면 칸 안에서 찾지 않고 처음 만든 요소를 그대로 쥔다. 누름도 그 요소에 직접 붙인다(아래 headPress — 칸 밖에 있어도 같은 처리).
const srcsBox = $('[data-fx-srcs]'), viewBtn = $('[data-fx-view]');
const rt = () => window.KPTURuntime;
const scopeOf = () => { const c = rt()?.context?.read?.(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
// 칸 하나의 상태(S49-30 두 칸): 위치·목록·정렬·찾기·고르기. pane = 폰 칸 0의 나무/목록(첫 화면은 나무), drop = 폴드 두 칸의 ▾ 나무가 내려와 있는가. seq·fseq·ftimer = 늦게 온 응답 거르기.
const freshPane = () => ({where: null, rows: [], loaded: false, failed: '', failedWhy: '', trail: [], sort: 'name', dir: 'asc',
  query: '', findRaw: '', found: null, findFailed: '', findWhy: '', sel: '', picked: new Set(), anchor: '', pane: 'tree', drop: false, srcOpen: false, seq: 0, fseq: 0, ftimer: 0, lastTry: '', ff: freshFilter(),
  // OPS-빠진일2차 1: 목록 칸 안에서 그 자리에 펼친 폴더(folderKey)와, 이번 그리기에서 펼친 폴더 안에 보인 줄(rowByKey가 찾는 곳). 화면 메모리만(위치를 옮기면 비움).
  xopen: new Set(), inline: new Map()});
const fresh = () => ({scope: '', status: null, statusFailed: '', statusWhy: '', panes: [freshPane(), freshPane()], cur: 0,
  // S62-16: 연결 안내를 띄운 출처('od'|'gd', 아이콘을 누름)와 이번 접속에서 구글 드라이브 읽기가 권한 문제로 실패한 코드(gd_scope_missing 등).
  connectAsk: '', gdProblem: '',
  children: new Map(), open: new Set(), stars: null, syncing: false, syncTry: null, syncFails: 0, syncTell: false,
  // FILES-빈폴더줄(S70-70): 나무가 폴더 안을 못 읽은 곳(folderKey → {code, why})과 클라우드에서 바로 읽는 중인 곳(folderKey). 못 읽음을 '빈 폴더'로 보이지 않게. 화면 메모리만.
  childFail: new Map(), reading: new Set(),
  // FILES-기억목록(요청 4266): 읽어 둔 폴더의 위치 줄(folderKey → trail). 화면 메모리만(작업공간이 바뀌면 state째 비움).
  trails: new Map(),
  // FOLDER-나무새기준 ②: 폴더 안 파일(폰 나무 그 자리 펼치기), 접은 저장소 상자, 'n개 더 보기'를 누른 폴더, '최근' 상자(서버 p_shelf 'recent'),
  // 두 손가락으로 그 폴더만 보기 전 나무 화면 위치. 모두 화면 메모리만(기기 저장 없음).
  files: new Map(), more: new Set(), recent: null, recentAll: false, treeBack: null, treeRows: new Map(),
  // LIB-사진숨김: [사진 n]을 펼친 폴더(folderKey). 화면 메모리만, [파일]을 떠나면 비움.
  photoOpen: new Set(),
  // FILES-폰목록전부: 이 폰 폴더마다 받은 쪽 상태 {counts: 전체 개수 {folders, files, images}|null(옛 앱), next: 다음 쪽 자리|null, more, got: 받은 줄 수}. 화면 메모리만.
  phonePages: new Map(),
  // 드라이브 이어 받기(files-paged.mjs): 클라우드 폴더마다 {small: 한 번에 다 받은 벌|null, by: Map(정렬 → 이어 받는 벌)}. extras = 방금 올렸는데 아직 받은 줄 뒤에 있는 것(열쇠 → 줄). 화면 메모리만.
  views: new Map(), extras: new Map(),
  // PHONE-폴더휴지통(폰 앱 0.5.35+): 이 폰 앱 휴지통 목록 {days, items}|null(옛 앱·아직 모름). 실제 휴지통이 원본(앱이 칸 안 기록을 읽어 줌), 화면 메모리만.
  phoneTrash: null,
  // FILES-폰폴더위로: 폰 '그 폴더만'에서 들어온 폴더부터 한 단계씩 내려온 길(folder-walk.mjs). ‹·뒤로 키·왼쪽 끝 밀기가 이 길로 한 단계씩 나온다.
  walk: [],
  // S51-22 나무 ⋯ 메뉴: 색을 바꿀 폴더·올릴 폴더(그 메뉴에서 고른 것, 화면 메모리만).
  lookRow: null, upTo: null,
  preview: null, clip: null, busy: '', hint: '', xfer: null, run: null, ask: null, dropAsk: null,
  jobs: [], jobsBatch: null, jobsOpen: false, jobsBusy: false, jobsWere: false});
const jobsSeen = new Set();
let state = fresh(), syncTimer = 0, layer = null, entering = null, jobTimer = 0, jobsLayer = null;
if (srcsBox) reserveSrcs(srcsBox); // FILES-머리한줄: 출처 단추 자리는 모듈을 불러올 때부터(아래 paintSrcs)
// 지금 칸 · 두 칸인가(폰은 늘 한 칸) · 그려지는 칸들 · 반대 칸 · 칸 번호.
const P = () => state.panes[state.cur];
// S70-57(명진 11/26 "메뉴별 검색창은 '<메뉴>에서 찾기'로 통일 / 검색창은 하나로만"): 화면 안 찾기 칸은 없고 맨 위 칸이 '드라이브에서 찾기'(V93-FT1 보강: 하위 이름 [드라이브]를 따름, 옛 '파일에서 찾기' — 지금 칸의 setQuery 그대로 —
// 이름 + 자료실이 이미 읽은 글자, 치면 잠깐 뒤 서버 찾기). 칸 글자는 칸마다(p.findRaw, 화면 메모리만). 위 줄의 나머지 단추는 화면 위 줄(.fx-top)에 그대로.
registerScreenFind('files', {label: '드라이브에서 찾기', active: () => window.KPTURouter?.current === 'files',
  value: () => { const p = P(); return !p?.query ? '' : cleanQuery(p.findRaw) === p.query ? p.findRaw : p.query; },
  apply: raw => setQuery(P(), raw)});
// S51-20 ②: 폰(600px 미만)도 [두 칸 보기] — 위·아래 두 칸(시안 files-phone-grid-two-drag.html ②). 켬은 files_two의 narrow 칸.
const twoPref = () => twoOn(viewPrefs.getFilesTwo?.(DEVICE), twoLayout(WIDE.matches, PHONE.matches));
const two = () => twoPref();
// 폰 한 칸(나무 화면 ⇄ 폴더 목록, 뒤로가기 = 한 단계 위·나무). 폰 두 칸은 폴드 두 칸처럼 칸마다 ▾ 나무.
const solo = () => PHONE.matches && !two();
// 칸 이름: 폰 두 칸은 위·아래, 그 밖은 왼쪽·오른쪽.
const VERT = () => PHONE.matches && two();
const side = i => paneSide(i, VERT());
const panesOn = () => (two() ? state.panes : [state.panes[0]]);
const idxOf = p => state.panes.indexOf(p);
const otherOf = p => state.panes[idxOf(p) ^ 1];
const paneEl = p => root?.querySelector(`[data-fx-pane-i="${idxOf(p)}"]`);
const inPane = (p, sel) => paneEl(p)?.querySelector(sel) || null;
// LIB-두칸보기 PR-1: 두 칸 틀(칸 찾기·지금 칸 표시·Tab/F5/F6·끌어 놓기 받는 칸)은 공용 부품 two-pane.js — 자료실도 같은 부품을 쓴다.
// 칸 안 그리기·상태(state.panes·state.cur)·복사·옮기기는 이 화면 것 그대로.
const frame = twoPaneFrame({root, attr: 'data-fx-pane-i', rowAttr: 'data-fx-row', curClass: 'fx-cur',
  on: () => two(), cur: () => state.cur, setCur: i => setCur(i), visible: () => visible(), selOf: i => state.panes[i]?.sel || '',
  blocked: () => !!(state.xfer || state.ask || state.jobsOpen || state.dropAsk),
  send: mode => { if (!state.busy && !state.run) sendOpp(mode, $('[data-fx-bar]') || root); }});
const JOB_POLL_MS = 2000;

// ---------- 서버 ----------
// query = 답 줄에 입히는 주소 조건(차례·limit — 쪽으로 나눠 읽는 app_cloud_list만 쓴다).
const rpc = (name, body, query = '') => rt().api(`/rest/v1/rpc/${name}${query ? '?' + query : ''}`, {method: 'POST', body, singleFlight: false});
const edge = (action, body = {}) => rt().api(FN, {method: 'POST', body: {action, ...body}, singleFlight: false, timeoutMs: 30000});
const codeOf = e => String(e?.message || (e?.status ? 'http_' + e.status : '') || '');
// 그림·PDF·글 바이트(썸네일·원본·미리보기 PDF). 응답이 JSON이면 서버 오류 코드.
async function bytes(body, {range = ''} = {}) {
  const r = rt();
  if (!(await r.session.ensure())) throw Object.assign(new Error('session_required'), {status: 401});
  const token = r.session.read()?.access_token;
  if (!token) throw Object.assign(new Error('session_required'), {status: 401});
  const headers = {apikey: r.config.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'};
  if (range) headers.Range = range;
  // LOAD-끝있는불러오기(S51-29): 작은 그림 받기 한 번은 BYTES_MS 안에 끝난다(넘으면 timeout → 칸 ↻·실패 표시).
  const job = async signal => {
    const res = await fetch(r.config.url + FN, {method: 'POST', cache: 'no-store', headers, body: JSON.stringify(body), signal});
    const type = (res.headers.get('content-type') || '').split(';')[0].trim();
    if (!res.ok || /json/.test(type)) {
      let code = ''; try { code = (await res.json())?.error || ''; } catch { /* 본문 없음 */ }
      throw Object.assign(new Error(code || `http_${res.status}`), {status: res.status});
    }
    return res.blob();
  };
  // 작은 그림(thumb)만 끊는다. 원본·미리보기는 크거나 서버 변환이 길 수 있어 그대로.
  return body.action === 'thumb' ? within(job, BYTES_MS).catch(e => { throw isLoadTimeout(e) ? Object.assign(new Error('timeout'), {code: 'timeout'}) : e; }) : job();
}
const BYTES_MS = 60000;
// 원드라이브 원본(요청 4954): 서버는 권한만 보고 짧게 사는 주소를 주고, 바이트는 화면이 원드라이브에서 바로 받는다(전에는 서버 함수를 거쳐 한 달 전송량을 넘김).
// 주소는 이 함수 안에서만 쓰고 어디에도 남기지 않는다. 못 받으면 direct_failed로 알린다 — 서버를 거치는 옛 길로 돌아가지 않는다(다시 새지 않게).
// 원드라이브가 다른 배달 주소로 넘기면 따라간다(photos.js 원본 받기와 같음). 갈 수 있는 곳은 화면 CSP connect-src가 묶는다.
// head = 앞 몇 바이트만(글 미리보기): 그만큼 읽고 끊는다(Range 머리글을 보내지 않아 브라우저 사전 확인이 생기지 않는다).
async function odOriginal(id, head = 0) {
  const d = await edge('media-url', {source: 'od', id}), url = directUrl(d?.url);
  if (!url) throw new Error('direct_unavailable');
  try {
    const res = await fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store'});
    if (!res.ok) { res.body?.cancel().catch(() => {}); throw new Error('direct_failed'); }
    const type = directType(res.headers.get('content-type'));
    if (!head) return new Blob([await res.blob()], {type});
    const reader = res.body.getReader(), parts = [];
    for (let got = 0; got < head;) { const {done, value} = await reader.read(); if (done) break; parts.push(value); got += value.length; }
    reader.cancel().catch(() => {});
    return new Blob(parts, {type}).slice(0, head, type);
  } catch { throw new Error('direct_failed'); }
}

// ---------- 상태·목록 읽기 ----------
function resetIfOwnerChanged() {
  const scope = scopeOf();
  if (state.scope === scope) return;
  dropPreview();
  if (state.ask) state.ask.resolve({choice: 'skip', all: true, closed: true});
  state = fresh(); state.scope = scope; jobsSeen.clear(); clearTimeout(jobTimer);
}
const connected = () => SOURCES.filter(s => state.status?.[s]?.connected);
// 켜진 출처(연결된 것 중 아이콘으로 켠 것). 보기 전부(최근·폴더·별표·찾기·나무)가 이 목록만 본다.
const srcState = () => viewPrefs.getFilesSources?.(DEVICE);
// '이 폰': 폰 앱 다리가 '모든 파일 접근'으로 켜져 있고(phone.state.all) 이번 접속에서 끄지 않았을 때. 클라우드 뒤 맨 끝 줄.
const phoneLinked = () => phone.usable && phone.state.all;
const phoneOn = () => phoneLinked() && !phoneOff;
// '내 PC': 문이 같은 계정으로 답하고(pc.state.ok) 이번 접속에서 끄지 않았을 때. 맨 끝 줄(시안 A).
const pcOn = () => pc.usable && pc.state.ok && !pcOff;
// 내 PC ↔ 클라우드 복사·옮기기를 할 수 있나(문이 0.4.0+ — read·write·trash를 앎).
const pcWrite = () => pcOn() && pc.canXfer;
// FILES-내PC쓰기(S52-43 ①): 내 PC 안 이름 바꾸기·새 폴더·옮기기·복사·휴지통(문이 0.5.0+ — edit를 앎).
const pcEdit = () => pcWrite() && pc.canEdit;
const pcWhy = (rows, dest) => pcXferWhy(rows, dest, {can: pcOn() ? pc.state.can : []});
// 두 칸 보기 왼쪽 나무 열림(◫). 폭 종류(fold·wide)마다 서버에 기억, 서버가 거절하면(DB 적용 전) 이번 접속만(treeMem).
const treeLayout = () => (WIDE.matches ? 'wide' : 'fold');
const treeMem = new Map();
const treeOpen = () => (treeMem.has(treeLayout()) ? treeMem.get(treeLayout()) : viewPrefs.getFilesTree?.(DEVICE)?.[treeLayout()] === true);
const treeShut = () => two() && !PHONE.matches && !treeOpen();
// ---------- 고정한 폴더(S52-41 ④) ----------
let pinsMem = null, pinsPc = [];
const pinNames = new Map(), pinAsked = new Set();
const cloudPins = () => pinsClean(pinsMem ?? viewPrefs.getFilesPins?.());
const pcPinsOn = () => pcOn() && pc.canPins;
const pinOf = (source, id) => (source === PC ? (id ? 'pc:' + id : '') : pinKey(source, id));
const isPinned = (source, id) => (source === PC ? pinsPc.includes(id) : pinHas(cloudPins(), pinKey(source, id)));
// 고정할 수 있는 폴더인가(클라우드 폴더, 또는 바구니 문이 고정을 아는 내 PC 폴더·드라이브). 아니면 메뉴 항목 없음(null).
const pinState = r => (r?.is_folder && (SOURCES.includes(r.source) || (r.source === PC && pcPinsOn())) ? isPinned(r.source, r.item_id) : null);
function pinsChanged() { paintTree(); for (const p of panesOn()) if (p.srcOpen) paintPaneTop(p); }
// ---------- 칸마다 마지막 폴더(S52-44 ②) ----------
let lastMem = null;
const lastNow = () => lastClean(lastMem ?? viewPrefs.getFilesLast?.());
function rememberLast(p, where) {
  const next = lastPut(lastNow(), idxOf(p), where);
  if (!next) return;
  lastMem = next;
  viewPrefs.setFilesLast?.(next);
}
// 칸 p의 첫 자리(맨 위)를 기억한 폴더로. 바꿨으면 그 폴더가 아직 있는지 목록을 읽은 뒤 본다(p.lastTry).
function startAt(p, start) {
  const at = lastStart(start, lastNow(), idxOf(p));
  p.lastTry = at !== start ? at.parent : '';
  return at;
}
function setCloudPins(list) {
  pinsMem = list;
  viewPrefs.setFilesPins?.(list);
  pinsChanged();
}
async function setPcPins(list) {
  try { pinsPc = await pc.setPins(list); } catch (e) { notify(errorText(codeOf(e)), {error: true, record: false}); }
  pinsChanged();
}
async function loadPcPins() {
  if (!pcPinsOn()) { if (pinsPc.length) { pinsPc = []; pinsChanged(); } return; }
  try { pinsPc = await pc.pins(); } catch { pinsPc = []; }
  pinsChanged();
}
function pinToggle(r) {
  if (!r?.is_folder) return;
  if (r.source === PC) {
    const has = pinsPc.includes(r.item_id);
    if (!has && pinsPc.length >= PINS_MAX) { notify(`고정은 ${PINS_MAX}개까지예요. 다른 것을 풀고 다시 해 주세요`, {record: false}); return; }
    void setPcPins(has ? pinsPc.filter(x => x !== r.item_id) : [...pinsPc, r.item_id]);
    return;
  }
  const key = pinKey(r.source, r.item_id);
  if (pinHas(cloudPins(), key)) { setCloudPins(pinRemove(cloudPins(), key)); return; }
  if (r.name) pinNames.set(key, r.name);
  const out = pinAdd(cloudPins(), key);
  if (!out.ok) { notify(out.why, {record: false}); return; }
  setCloudPins(out.list);
}
// 고정한 폴더 이름: 이 화면이 이미 아는 줄에서 찾고, 모르면 색인 위치 줄(app_cloud_trail)에서 한 번 묻는다.
function pinNameOf(source, id) {
  const key = pinKey(source, id);
  if (pinNames.has(key)) return pinNames.get(key);
  for (const list of state.children.values()) { const f = list.find(x => x.source === source && x.item_id === id); if (f) { pinNames.set(key, f.name); return f.name; } }
  for (const p of state.panes) { const t = p.where?.source === source && p.trail.find(x => x.item_id === id); if (t) { pinNames.set(key, t.name); return t.name; } }
  if (!pinAsked.has(key) && connected().includes(source)) {
    pinAsked.add(key);
    rpc('app_cloud_trail', {p_source: source, p_item_id: id}).then(rows => {
      const me = (Array.isArray(rows) ? rows : []).find(x => x.item_id === id) || (Array.isArray(rows) ? rows : []).find(x => Number(x.depth) === 0);
      if (me?.name) { pinNames.set(key, me.name); pinsChanged(); }
    }).catch(() => {});
  }
  return '';
}
function pinRows() {
  const on = onSources();
  const cloud = cloudPins().map(k => { const {source, id} = pinParse(k); return {key: k, list: 'cloud', ...pinView({source, id, name: pinNameOf(source, id), on})}; });
  const local = pcPinsOn() ? pinsPc.map(path => ({key: 'pc:' + path, list: 'pc', ...pinView({source: PC, id: path, on})})) : [];
  return [...cloud, ...local];
}
function pinRowHtml(x, curKey) {
  return `<div class="fx-pin" data-reorder-id="${esc(x.key)}"><button type="button" class="icon-btn fx-pin-grip" data-reorder-handle aria-label="${esc(x.name)} 순서 옮기기(위·아래 화살표)">⠿</button>`
    + ftFolderRowHtml({name: x.name, count: x.tag || SOURCE_NAME[x.source], depth: 0, hasContent: false, current: curKey === pinOf(x.source, x.id) && !!x.live,
      className: x.live ? 'fx-pin-row' : 'fx-pin-row ft-off', mainAttrs: {'data-fx-pin-go': x.key, title: x.live ? '' : `${SOURCE_NAME[x.source]}이(가) 꺼져 있거나 연결이 끊겼어요`},
      rowAttrs: {'data-fx-rpin': x.key},
      more: {attrs: {'data-fx-pin-menu': x.key}, label: `${x.name} 고정 메뉴`, rightClick: true}}) + '</div>';
}
function pinBoxHtml(curKey = '') {
  const rows = pinRows();
  if (!rows.length) return '';
  const part = list => { const r = rows.filter(x => x.list === list); return r.length ? `<div class="fx-pins" data-reorder-list="${list}">${r.map(x => pinRowHtml(x, curKey)).join('')}</div>` : ''; };
  return ftBoxHtml({head: `<span class="ft-box-ico">${iconSvg('pin', {size: 13})}</span>고정한 폴더`, body: part('cloud') + part('pc'), label: '고정한 폴더', attrs: {'data-fx-box': 'pins'}});
}
function pinGo(key, p = P()) {
  const x = pinRows().find(y => y.key === key);
  if (!x) return;
  if (!x.live) { notify(`${SOURCE_NAME[x.source]}이(가) 꺼져 있거나 연결이 끊겼어요. 위 출처 아이콘을 확인해 주세요`, {record: false}); return; }
  state.open.add(folderKey(x.source, null));
  goFolder(x.source, x.id, p);
}
function pinMenu(b, at = null) {
  const key = b.dataset.fxPinMenu ?? b.dataset.fxRpin, x = pinRows().find(y => y.key === key);
  if (!x) return;
  openRowMenu(b, {key: 'pin:' + key, label: x.name, at, items: [{id: 'go', label: '열기'}, {id: 'unpin', label: '고정 풀기', sep: true}],
    run: id => { if (id === 'go') pinGo(key); else if (x.source === PC) void setPcPins(pinsPc.filter(y => y !== x.id)); else setCloudPins(pinRemove(cloudPins(), key)); }});
}
function pinReorder(key, list, index) {
  if (list !== (key.startsWith('pc:') ? 'pc' : 'cloud')) return; // 클라우드 ↔ 내 PC 묶음 사이로는 옮기지 않는다(저장 곳이 다름)
  if (list === 'pc') { const k = key.slice(3); if (pinsPc.includes(k)) void setPcPins(pinMove(pinsPc, k, index)); return; }
  if (pinHas(cloudPins(), key)) setCloudPins(pinMove(cloudPins(), key, index));
}
function pinNudge(key, dir) {
  if (key.startsWith('pc:')) { const k = key.slice(3); void setPcPins(pinStep(pinsPc, k, dir)); }
  else setCloudPins(pinStep(cloudPins(), key, dir));
  requestAnimationFrame(() => root?.querySelector(`[data-reorder-id="${CSS.escape(key)}"] [data-reorder-handle]`)?.focus({preventScroll: true}));
}
function toggleTree() {
  const at = treeLayout(), on = !treeOpen();
  treeMem.set(at, on);
  viewPrefs.setFilesTree?.(DEVICE, {...(viewPrefs.getFilesTree?.(DEVICE) || {}), [at]: on});
  paint();
  $('[data-fx-tree-tog]')?.focus({preventScroll: true});
}
const onSources = () => [...visibleSources(srcState(), connected()), ...(phoneOn() ? [PH] : []), ...(pcOn() ? [PC] : [])];
const cloudOn = () => onSources().filter(s => s !== PH && s !== PC);
// 폰에 쓸 수 있나(앱 3-③ 판 + 허락 + 켜짐).
const phoneWrite = () => phoneOn() && phone.state.write === true;
const anyLinked = () => connected().length > 0 || phoneLinked() || (pc.usable && pc.state.ok);
const nothingOn = () => !!state.status && anyLinked() && !onSources().length;
async function loadStatus() {
  const scope = state.scope;
  try {
    const d = await edge('status');
    if (state.scope !== scope) return;
    state.status = d && typeof d === 'object' ? d : {}; state.statusFailed = '';
  } catch (e) {
    if (state.scope !== scope) return;
    state.statusFailed = codeOf(e); state.statusWhy = failReason(e);
  }
}
function setWhere(p, where, {keepPreview = false, down = false} = {}) {
  const fromShelf = !!p.where?.shelf || !p.where;
  leavePaged(p.where, p);
  p.where = where; p.paged = ''; p.rows = []; p.loaded = false; p.failed = ''; p.trail = []; p.drop = false; p.xopen = new Set(); p.inline = new Map();
  // FILES-기억목록(요청 4266): 이 폴더를 전에 읽었으면(서버 색인 목록·이 폰·내 PC 목록을 이 탭이 받아 둔 것) 그 줄로 바로 그리고, 새로 읽은 뒤 바뀐 줄만 고친다.
  p.stale = '';
  // 묶음은 저마다 기본 정렬(큰 파일 = 크기, 별표 = 이름). 폴더 안에서 고른 정렬은 폴더를 옮겨도 그대로이고 서버에 기억한다(files_sort, 처음 열 때·묶음에서 나올 때 그 값).
  if (where?.shelf) [p.sort, p.dir] = where.shelf === 'big' ? ['size', 'desc'] : ['name', 'asc'];
  else if (fromShelf) ({key: p.sort, dir: p.dir} = savedSort());
  const mem = rememberedRows(where, p);
  if (mem) { p.rows = mem.rows; p.paged = mem.paged || ''; p.trail = mem.trail; p.loaded = true; p.fresh = true; } else p.fresh = false;
  if (!keepPreview) { p.sel = ''; closePreview(); }
  p.picked.clear(); p.anchor = ''; p.pane = 'list'; state.hint = '';
  if (where?.parent !== p.lastTry) p.lastTry = '';
  rememberLast(p, where);
  if (p === state.panes[0]) {
    state.walk = where?.source && !where.shelf ? walkTo(state.walk, folderKey(where.source, where.parent), {down}) : [];
    // 주소 자리는 at·shelf 중 하나만(묶음 → 폴더로 옮겨도 옛 shelf가 남아 새로고침 때 묶음으로 열리지 않게).
    window.KPTURouter?.setPlace?.('files', {at: null, shelf: null, ...placeOf(where)});
    listLayerOpen();
  }
  paint();
  return loadList(p);
}
async function loadList(p, {quiet = false} = {}) {
  const where = p.where, scope = state.scope, seq = ++p.seq;
  if (!where) return;
  p.part = false; // 첫 쪽만 그린 표시는 그 읽기(seq)의 것 — 새 읽기가 시작되면 지운다(다른 폴더로 옮긴 칸에 남지 않게)
  if (p.loaded && !p.fresh) { p.fresh = true; paintTop(); }
  try {
    let rows, trail = [];
    // 묶음(큰 파일·별표)은 켜진 출처를 서버로 넘겨 서버가 거른다(S49-26, 화면이 200줄을 받아 덮어 거르지 않음).
    if (where.shelf) {
      const on = cloudOn();
      rows = on.length ? await rpc('app_cloud_find_in', {p_sources: on, p_query: null, p_shelf: where.shelf, p_limit: SHELF_LIMIT}) : [];
    } else if (where.source === PH) {
      rows = await phoneRead(where.parent, {all: !phonePaged(p)});
      trail = phoneTrail(where.parent);
    } else if (where.source === PC) {
      rows = await pc.list(where.parent);
      trail = pcTrail(where.parent);
    } else {
      // 쪽이 여럿인 큰 폴더를 처음 열 때(기억한 줄 없음): 첫 쪽을 먼저 한 번 그리고, 나머지를 다 받은 뒤 한 번 더 그린다(쪽마다 다시 그리지 않음).
      //   쪽 차례가 '폴더 먼저 · 이름 순(오름)'이라 그 정렬로 보는 칸만 — 다른 정렬은 줄이 뒤섞여 들어오므로 끝까지 받은 뒤 한 번에(이 폰 목록 phonePaged와 같은 규칙).
      //   그동안 [사진 n]은 'n+'. 이미 줄을 보이고 있는 칸(기억한 목록·다시 읽기)은 줄어 보이지 않게 끝까지 받은 뒤에만 바꾼다.
      const trailWait = where.parent ? rpc('app_cloud_trail', {p_source: where.source, p_item_id: where.parent}) : Promise.resolve([]);
      const pk = listKey(where.source, where.parent), sid = sidOf(p);
      let firstShown = false;
      const onPart = p.loaded || !phonePaged(p) ? null : part => {
        if (firstShown || seq !== p.seq || state.scope !== scope) return;
        firstShown = true;
        void trailWait.then(t => {
          if (seq !== p.seq || state.scope !== scope || p.loaded) return;
          p.rows = part; p.trail = Array.isArray(t) ? t : []; p.loaded = true; p.part = true; p.failed = ''; p.failedWhy = '';
          listPart.add(pk);
          paint();
        }).catch(() => {});
      };
      try {
        // 이어 받기 함수가 있으면 첫 쪽 + 전체 개수(다시 읽기면 바뀐 줄만). 없으면(DB 적용 전) 아래 옛 길로 끝까지.
        const [v, t] = await Promise.all([cloudView(where.source, where.parent, {sid, fresh: quiet || p.loaded}), trailWait]);
        trail = t;
        if (v) { rows = rowsOf(v, folderKey(where.source, where.parent)); if (seq === p.seq && state.scope === scope) p.paged = v.paged ? sid : ''; }
        else rows = await oldIndexList(where.source, where.parent, {onPart});
      } catch (e) {
        // 첫 쪽만 그린 채 뒤 쪽을 못 받았다: 받다 만 줄을 그 폴더 전부처럼 두지 않는다(못 읽음으로).
        if (p.part && seq === p.seq) { p.rows = []; p.loaded = false; }
        throw e;
      } finally { listPart.delete(pk); if (seq === p.seq) p.part = false; }
      if (where.parent) state.trails.set(folderKey(where.source, where.parent), Array.isArray(trail) ? trail : []);
    }
    if (seq !== p.seq || state.scope !== scope) return;
    p.rows = Array.isArray(rows) ? rows : []; p.trail = Array.isArray(trail) ? trail : []; p.loaded = true; p.failed = ''; p.failedWhy = ''; p.stale = '';
    if (!directPending(p)) p.fresh = false;
    if (where.source === 'gd') state.gdProblem = '';
    // S52-44 ②: 기억한 마지막 폴더가 없어졌으면(위치를 못 찾음) 그 저장소 맨 위로 열고 기억을 지운다.
    if (p.lastTry && where.parent === p.lastTry && !where.shelf) {
      p.lastTry = '';
      if (!p.trail.length && !p.rows.length) return setWhere(p, {source: where.source, parent: null}, {keepPreview: true});
    }
    if (where.shelf === 'starred') state.stars = starCount(p.rows);
    recordCounts(p, scope);
    if (where.source) {
      state.children.set(folderKey(where.source, where.parent), p.rows.filter(r => r.is_folder));
      // 이름 차례가 아닌 정렬로 이어 받는 중인 줄은 나무(이름 차례)의 줄로 쓰지 않는다 — 나무는 자기 차례로 따로 받는다.
      if (!p.paged || p.paged === NAME_SID) state.files.set(folderKey(where.source, where.parent), p.rows.filter(r => !r.is_folder && !isLockedItem(r)));
      // 위치 줄의 폴더(맨 위부터 지금 폴더까지)는 나무에서 펼쳐 둔다(나무가 칠하는 지금 칸만).
      // TREE-탐색기꺾쇠(T10): 나무 이름 누르기로 들어간 폴더(p.shutSelf) 자신은 펼치지 않는다(펼치기는 꺾쇠·두 번 누르기·→).
      // FILES-빈폴더줄(S70-70): 펼쳐 둔 위 단계 폴더 안도 읽어 둔다(전에는 펼친 그림만 있고 안 줄이 없어 지금 폴더가 나무에 안 보였다 — 읽는 중·못 읽음 줄도 남지 않게).
      if (p === P()) for (const id of [null, ...trailIds(p.trail)]) {
        const k = folderKey(where.source, id);
        if (!id || id !== where.parent || p.shutSelf !== k) state.open.add(k);
        if (id !== where.parent && !state.children.has(k) && !state.childFail.has(k)) void loadChildren(where.source, id);
      }
    }
  } catch (e) {
    if (seq !== p.seq || state.scope !== scope) return;
    // FILES-기억목록: 기억한 줄을 보이고 있으면 그대로 두고 한 줄 안내만(빈 화면·오류 화면으로 바꾸지 않음).
    if (p.loaded) { if (!quiet) p.stale = codeOf(e) || 'failed'; }
    else { p.failed = codeOf(e); p.failedWhy = failReason(e); }
    p.fresh = false;
    if (where.source === 'gd' && gdriveLinkMode(codeOf(e)) === 'reconnect') state.gdProblem = codeOf(e);
  }
  paint();
  if (where.source && !where.shelf) directRead(p, where, scope);
  // OPS-빠진일2차 1: 목록 칸에서 펼쳐 둔 폴더 안도 다시 읽는다(옮기기·지우기 뒤 같은 목록이 낡지 않게).
  if (quiet) for (const fk of p.xopen || []) { const [source, ...rest] = fk.split(':'); void loadChildren(source, rest.join(':') || null); }
}
// ---------- FILES-폰목록전부: 이 폰 폴더는 첫 쪽(전체 개수 함께)만 받아 한 번에 그리고, 아래로 굴려 'n개 더 보기' 줄에 닿으면 다음 쪽을 이어 받는다 ----------
// 쪽 차례는 앱이 정한 '폴더 먼저 · 이름 순(오름)' 하나다. 그 차례가 아닌 정렬로 보는 칸은 쪽을 이어 붙이면 줄이 뒤섞여 들어오므로 끝까지 받은 뒤 한 번에 그린다.
// 다시 읽기(옮기기·삭제 뒤)는 전에 받은 줄 수만큼 다시 받는다(굴려 내려온 자리가 줄지 않게). 폴더째 옮기기·삭제·이름 겹침은 phone.list(끝까지)로 본다.
const phonePaged = p => !p || (p.sort === 'name' && p.dir !== 'desc');
// 받은 줄 수(폴더·사진 따로 — 앱의 images와 같은 기준: image/* 파일).
const phoneTally = rows => ({got: rows.length, gotFolders: rows.filter(r => r.is_folder).length, gotImages: rows.filter(r => !r.is_folder && String(r.mime || '').startsWith('image/')).length});
// [사진 n]을 접어 둔 폴더에서 남은 줄이 모두 사진이면 받아도 화면에 보일 줄이 없다 — 그때는 'n개 더 보기'를 두지 않는다(접힌 채로 끝까지 받지 않게, 펼치면 그 아래에 생김).
const othersRest = m => (m?.counts ? (m.counts.folders - m.gotFolders) + (m.counts.files - m.counts.images - (m.got - m.gotFolders - m.gotImages)) : 0);
function phoneRestShown(key, sid = NAME_SID) {
  const m = phoneMeta(key, sid);
  if (!m || m.next === null) return 0;
  const rest = phoneRest(m, m.got), others = othersRest(m);
  // 클라우드는 서버가 사진을 맨 뒤에 준다: 사진 아닌 줄이 남았으면 그 수만(이어 받기 줄은 [사진 n] 위), 다 받았으면 사진 남은 수.
  if (m.cloud) return others > 0 ? others : state.photoOpen.has(key) ? rest : 0;
  if (!m.counts || state.photoOpen.has(key)) return rest;
  return others > 0 ? rest : 0;
}
const phoneMeta = (key, sid = NAME_SID) => (String(key || '').startsWith(PH + ':') ? state.phonePages.get(key) || null : cloudMeta(key, sid));
// 이어 받기 줄이 [사진 n] 위에 서는가(클라우드에서 사진 아닌 줄이 남았을 때).
const restFirst = (key, sid) => { const m = phoneMeta(key, sid); return !!m?.cloud && othersRest(m) > 0; };
// ---------- 드라이브 이어 받기(DB app_cloud_list_page, 계산은 files-paged.mjs) ----------
// 폴더를 열면 첫 쪽(CLOUD_PAGE줄 + 폴더 전부)과 전체 개수만 받고, 'n개 더 보기' 줄이 보이면 다음 쪽(CLOUD_NEXT줄)을 잇는다. 차례는 서버가 정한다(폴더 → 그 밖 → 사진, 그 안에서 고른 정렬) —
//   덜 받은 폴더는 화면이 다시 정렬하지 않는다(p.paged = 그 정렬). 한 쪽에 다 들어오는 폴더는 지금처럼 화면이 정렬한다.
// 다시 열기·쓴 뒤·맞춘 뒤에는 판을 견주어 바뀐 줄만 받는다. 함수가 아직 없으면(DB 적용 전) pagesOff — 이 탭은 옛 길(oldIndexList, 앞 5,000줄)로 읽는다.
const NAME_SID = 'name.asc', CLOUD_NEXT = 500, CLOUD_ALL = 2000;
let pagesOff = false;
const viewWait = new Map(), viewTally = new WeakMap();
const sidOf = p => (p && SORTS.includes(p.sort) ? `${p.sort}.${p.dir === 'desc' ? 'desc' : 'asc'}` : NAME_SID);
// 칸 p가 그 폴더 줄을 받은 정렬(정렬을 바꾸고 새 줄을 기다리는 동안은 보이고 있는 줄의 정렬).
const sidAt = (p, key) => (p?.paged && paneShows(p, key) ? p.paged : sidOf(p));
const pageCall = body => rpc('app_cloud_list_page', body);
const noFunction = e => e?.status === 404 || /PGRST202|Could not find the function/i.test(String(e?.message || '')) || e?.why === 'shape';
const cloudKey = key => SOURCES.includes(String(key || '').split(':')[0]);
const cloudViewOf = (key, sid = NAME_SID) => { const e = state.views.get(key); return e ? e.small || e.by.get(sid) || null : null; };
function keepView(key, sid, v) {
  const e = state.views.get(key) || {small: null, by: new Map()};
  if (v.paged) { e.small = null; e.by.set(sid, v); } else { e.small = v; e.by.clear(); }
  state.views.set(key, e);
}
// 한 벌의 줄 + 방금 올렸는데 아직 받은 줄 뒤에 있는 것(맨 끝에 보인다 — 그 자리까지 이어 받으면 제자리로).
function rowsOf(v, key) {
  const more = v.paged && state.extras.get(key);
  if (!more?.size) return v.rows;
  const have = new Set(v.rows.map(r => r.item_id));
  return [...v.rows, ...[...more.values()].filter(r => !have.has(r.item_id))];
}
function cloudMeta(key, sid) {
  const v = cloudKey(key) ? cloudViewOf(key, sid) : null;
  if (!v?.paged) return null;
  let t = viewTally.get(v);
  if (!t) { t = {gotFolders: 0, gotImages: 0, got: 0}; for (const r of v.rows) if (!isLockedItem(r)) { t.got++; if (r.is_folder) t.gotFolders++; else if (isFxPhoto(r)) t.gotImages++; } viewTally.set(v, t); }
  const out = {...t, counts: v.n, next: complete(v) ? null : v.rows.length, more: false, cloud: true};
  if (state.extras.get(key)?.size) for (const r of rowsOf(v, key).slice(v.rows.length)) { out.got++; if (isFxPhoto(r)) out.gotImages++; }
  return out;
}
// 폴더 한 벌 읽기. fresh = 바뀐 것이 있는지 꼭 묻는다(쓴 뒤·맞춘 뒤·다시 열 때), 아니면 같은 폴더를 읽는 중인 답을 함께 쓴다. 답 null = 함수가 아직 없음(옛 길로).
async function cloudView(source, parent, {sid = NAME_SID, fresh = false, want = 0} = {}) {
  if (pagesOff) return null;
  const key = folderKey(source, parent), wk = state.scope + '|' + key, scope = state.scope, before = viewWait.get(wk);
  const run = (async () => {
    if (before) { await before.catch(() => {}); if (state.scope !== scope) throw new Error('scope_changed'); if (!fresh && !want) { const have = cloudViewOf(key, sid); if (have) return have; } }
    const [sort, dir] = sid.split('.');
    let have = cloudViewOf(key, sid), v;
    try {
      v = await readView(pageCall, {source, parent}, {view: have, want: have ? want : Math.max(want, CLOUD_PAGE), sort, desc: dir === 'desc', page: CLOUD_ALL});
      // 작던 폴더가 한 쪽을 넘게 커졌고 그 벌의 정렬이 지금 정렬과 다르면 그 정렬로 새로 받는다.
      if (v.paged && `${v.sort}.${v.desc ? 'desc' : 'asc'}` !== sid) v = await readView(pageCall, {source, parent}, {want: CLOUD_PAGE, sort, desc: dir === 'desc'});
    } catch (e) { if (!have && noFunction(e)) { pagesOff = true; return null; } throw e; }
    if (state.scope === scope) keepView(key, sid, v);
    return v;
  })();
  viewWait.set(wk, run);
  try { return await run; } finally { if (viewWait.get(wk) === run) viewWait.delete(wk); }
}
// 큰 폴더에서 나가면 받아 둔 줄을 첫 쪽만 남긴다(다시 열 때 수천 줄을 한꺼번에 그리지 않게 — 앞부분이라 판 견주기는 그대로 맞다). 다른 칸이 보고 있으면 그대로.
function leavePaged(where, p) {
  if (!where?.source || where.shelf) return;
  const key = folderKey(where.source, where.parent), e = state.views.get(key);
  state.extras.delete(key);
  if (!e || e.small || state.panes.some(q => q !== p && q.where?.source && !q.where.shelf && folderKey(q.where.source, q.where.parent) === key)) return;
  for (const [sid, v] of e.by) { const keep = Math.max(CLOUD_PAGE, v.n.folders); if (v.rows.length > keep) e.by.set(sid, {...v, rows: v.rows.slice(0, keep)}); }
  const v = e.by.get(NAME_SID);
  if (v && state.files.has(key)) state.files.set(key, v.rows.filter(r => !r.is_folder && !isLockedItem(r)));
}
// 다음 쪽. all = 끝까지(모두 선택 전) — 사진을 접어 두었으면 사진 앞까지만. 답 true = 바라던 데까지 받음.
async function cloudMore(key, sid, {all = false} = {}) {
  const [source, ...rest] = key.split(':'), parent = rest.join(':') || null, scope = state.scope, had = cloudViewOf(key, sid);
  if (!had?.paged || complete(had)) return true;
  const open = state.photoOpen.has(key), docs = had.n.folders + had.n.files - had.n.images, end = open ? had.total : Math.max(docs, had.rows.length);
  const want = all ? end : Math.min(end, had.rows.length + CLOUD_NEXT);
  if (want <= had.rows.length) return true;
  const v = await cloudView(source, parent, {sid, want});
  if (state.scope !== scope || !v) return false;
  const old = had.rows, added = v.paged && v.rows.length >= old.length && old.every((r, i) => r === v.rows[i]) && !state.extras.get(key)?.size ? v.rows.slice(old.length) : null;
  if (sid === NAME_SID || !v.paged) { state.children.set(key, v.rows.filter(r => r.is_folder)); state.files.set(key, rowsOf(v, key).filter(r => !r.is_folder && !isLockedItem(r))); }
  for (const q of panesOn()) if (paneShows(q, key) && q.loaded && (q.paged || NAME_SID) === sid) { q.rows = rowsOf(v, key); recordCounts(q, scope); }
  if (!added || !appendRows(key, sid, added)) { paintTree(); for (const q of panesOn()) paintListKeep(q); }
  return true;
}
const paneShows = (q, key) => !!q.where?.source && !q.where.shelf && folderKey(q.where.source, q.where.parent) === key;
// 이어 받은 줄만 그 자리에 붙인다(수천 줄을 매번 다시 그리지 않게). 모양·자리가 하나라도 예상과 다르면 false — 부른 쪽이 통째로 다시 그린다.
function appendRows(key, sid, added) {
  if (added.some(r => r.is_folder)) return false;
  const marks = [...(root?.querySelectorAll(`[data-fx-pmore="${CSS.escape(key)}"]`) || [])];
  const {rest, photos} = fxSplit(added.filter(r => !isLockedItem(r))), jobs = [];
  for (const el of marks) {
    const pane = el.closest('[data-fx-pane-i]'), p = pane ? state.panes[Number(pane.dataset.fxPaneI)] : null;
    if ((el.dataset.fxPsort || NAME_SID) !== sid) continue;
    if (p && (!paneShows(p, key) || p.query)) return false; // 펼친 하위 폴더 안은 통째로
    const list = p ? inPane(p, '[data-fx-list]') : null, focus = !!p && focusBox(p), cols = p ? lookCols(lookNow(), roomy()) : 0;
    const depth = Number(el.style.getPropertyValue('--ft-depth')) || 0, at = cols ? el.closest('.fx-pmore-cell') : el;
    const fold = at?.parentElement?.querySelector(`[data-fx-photos="${CSS.escape(key)}"]`)?.closest('.fx-photo-fold') || null;
    if (!at) return false;
    const line = r => (!p ? treeFileHtml(r, depth, key) : cols ? cellHtml(p, r) : focus ? focusFileHtml(p, r, key) : rowHtml(p, r));
    const tail = phoneMoreHtml(key, depth, {grid: !!cols, sid}), first = restFirst(key, sid);
    let box = null, tiles = '';
    if (photos.length && state.photoOpen.has(key)) {
      if (!fold) return false;
      if (cols) tiles = photos.map(line).join('');
      else {
        box = fold.nextElementSibling;
        if (!box?.matches(p && !focus ? '.fx-photo-grid' : '.fx-tphotos')) return false;
        tiles = p && !focus ? photos.map(r => cellHtml(p, r)).join('') : photoTileCells(photos, key, p && focus ? p : null);
      }
    }
    jobs.push(() => {
      const lines = rest.map(line).join(''), above = fold && at.compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (lines) (fold || at).insertAdjacentHTML('beforebegin', lines);
      if (box) { if (tiles) box.insertAdjacentHTML('beforeend', tiles); if (tail && !first) box.insertAdjacentHTML('afterend', tail); }
      else if (cols && !above) { at.insertAdjacentHTML('beforebegin', tiles + (first ? '' : tail)); }
      else if (cols) at.parentElement.insertAdjacentHTML('beforeend', tiles + (first ? '' : tail));
      else if (tail && !first) (fold ? fold.nextElementSibling?.matches('.fx-photo-grid,.fx-tphotos') ? fold.nextElementSibling : fold : at).insertAdjacentHTML('afterend', tail);
      if (tail && first) (fold || at).insertAdjacentHTML('beforebegin', tail);
      at.remove();
      if (list) { list.fxHtml = ''; list.toggleAttribute('data-fx-many', p.rows.length > MANY_ROWS); }
      const host = list || $('[data-fx-tree]'), ids = new Set(added.map(thumbKey));
      // 새 칸은 목록 끝이 아니라 그 폴더 자리에 붙는다(폰 나무는 아래에 다른 폴더의 사진이 펼쳐져 있을 수 있다) — 모두에서 찾는다.
      mountThumbs(host, [...host.querySelectorAll('[data-fx-thumb]')].filter(x => ids.has(x.dataset.fxThumb) && !x.firstElementChild));
      if (p?.picked.size) paintPicks(p);
    });
  }
  if (!jobs.length) return false;
  for (const job of jobs) job();
  watchPhoneMore();
  return true;
}
const moreBusy = new Map();
async function phoneRead(dir, {all = false} = {}) {
  const key = folderKey(PH, dir), upto = state.phonePages.get(key)?.got || 0;
  const pg = all ? await phone.pageAll(dir) : await phone.page(dir, {limit: Math.min(PHONE_LIST_MAX, Math.max(PHONE_PAGE, upto))});
  const rows = [...pg.rows];
  let next = pg.next;
  while (next !== null && rows.length < upto) { const q = await phone.page(dir, {offset: next, limit: PHONE_LIST_MAX}); rows.push(...q.rows); next = q.rows.length ? q.next : null; }
  state.phonePages.set(key, {counts: pg.counts, next, more: pg.more, ...phoneTally(rows), busy: false});
  if (pg.more && !pg.counts) void phoneNewAppCheck();
  return rows;
}
// 받은 쪽 뒤를 이어 받아 그 폴더 줄(나무 state.children·state.files, 그 폴더를 보는 칸의 줄)에 붙인다. all = 끝까지(전체 선택 전).
async function phoneMore(key, {all = false, sid = NAME_SID} = {}) {
  if (cloudKey(key)) {
    const bk = key + '|' + sid;
    if (moreBusy.has(bk)) { await moreBusy.get(bk); if (!all) return true; }
    const run = cloudMore(key, sid, {all}).catch(e => { if (all) notify(errorText(codeOf(e)), {error: true, record: false}); return false; });
    moreBusy.set(bk, run);
    try { return await run; } finally { if (moreBusy.get(bk) === run) moreBusy.delete(bk); }
  }
  const meta = phoneMeta(key);
  if (!meta || meta.next === null || meta.busy) return meta?.busy || null;
  const scope = state.scope, dir = key.slice(PH.length + 1) || null;
  const run = (async () => {
    try {
      do {
        const pg = await phone.page(dir, {offset: meta.next, limit: PHONE_LIST_MAX});
        // 그 사이 폴더를 다시 읽었으면(새 쪽 상태) 이 쪽은 버리고, 아래에서 다시 그려 새 'n개 더 보기' 줄을 다시 지켜본다(보이는 채로 멈추지 않게).
        if (state.scope !== scope || state.phonePages.get(key) !== meta) break;
        meta.next = pg.rows.length ? pg.next : null; meta.counts = pg.counts || meta.counts;
        const t = phoneTally(pg.rows); meta.got += t.got; meta.gotFolders += t.gotFolders; meta.gotImages += t.gotImages;
        const folders = pg.rows.filter(r => r.is_folder), files = pg.rows.filter(r => !r.is_folder && !isLockedItem(r));
        // 같은 줄이 두 번 붙지 않게(나무와 칸이 다른 때 받은 같은 폴더).
        const add = (list, more) => { const have = new Set(list.map(r => r.item_id)); return [...list, ...more.filter(r => !have.has(r.item_id))]; };
        if (state.children.has(key)) state.children.set(key, add(state.children.get(key), folders));
        if (state.files.has(key)) state.files.set(key, add(state.files.get(key), files));
        for (const q of panesOn()) if (q.where?.source === PH && !q.where.shelf && folderKey(PH, q.where.parent) === key && q.loaded) q.rows = add(q.rows, pg.rows);
      } while (all && meta.next !== null);
    } catch { /* 이번엔 받은 데까지. 줄에 다시 닿거나 [n개 더 보기]를 누르면 다시 받는다 */ } finally { meta.busy = false; }
    if (state.scope !== scope) return;
    paintTree();
    for (const q of panesOn()) paintListKeep(q);
  })();
  meta.busy = run;
  return run;
}
// 'n개 더 보기' 줄(공용 ft-more-row — 끌기 중 아래 가장자리에 머물면 drag-edge-scroll이 눌러 준다). 옛 앱(전체 개수 없음)은 새 앱이 있을 때만 한 줄 안내.
function phoneMoreHtml(key, depth = 0, {grid = false, sid = NAME_SID} = {}) {
  const meta = phoneMeta(key, sid);
  if (!meta) return '';
  if (meta.next !== null) {
    const left = phoneRestShown(key, sid);
    if (!left) return '';
    const html = ftMoreRowHtml({rest: left, depth, attrs: {'data-fx-pmore': key, 'data-ft-parent': key, ...(meta.cloud ? {'data-fx-psort': sid} : {})}});
    return grid ? `<div class="fx-pmore-cell" role="listitem">${html}</div>` : html;
  }
  if (meta.more && !meta.counts && state.phoneNewApp) return `<div class="ft-row ft-item fx-xnote fx-pold" style="--ft-depth:${depth};--fx-xdepth:${depth}">${esc(PHONE_OLD_LIST_TEXT)}</div>`;
  return '';
}
const phonePhotoCount = (key, n, sid = NAME_SID) => (phoneMeta(key, sid) ? phoneCountOf(phoneMeta(key, sid), n, 'images') : listOpenEnded(key) ? `${n}+` : n);
// 옛 앱 안내는 새 폰 앱(쪽 나눔을 아는 0.5.34+)이 나와 있을 때만(배포 때 정한 최신 판 phone-app.json과 비교).
const PHONE_PAGE_APP = '0.5.34';
let phoneNewAppAsked = false;
async function phoneNewAppCheck() {
  if (phoneNewAppAsked) return;
  phoneNewAppAsked = true;
  try {
    const [{loadPhoneAppInfo, apkFromInfo}, {shellOf, isNewer}] = await Promise.all([import('./app-download.mjs'), import('./app-info-model.mjs')]);
    const apk = apkFromInfo(await loadPhoneAppInfo()), shell = shellOf(navigator.userAgent || '');
    state.phoneNewApp = !!apk && !isNewer(PHONE_PAGE_APP, apk.version) && (!shell?.version || isNewer(apk.version, shell.version));
  } catch { state.phoneNewApp = false; }
  if (state.phoneNewApp) paint();
}
// 화면에 보이는 'n개 더 보기' 줄(아래 여유 한 화면)에 닿으면 다음 쪽. 그릴 때마다 다시 단다.
let phoneMoreSeen = null;
function watchPhoneMore() {
  if (typeof IntersectionObserver !== 'function') return;
  phoneMoreSeen ||= new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) void phoneMore(e.target.dataset.fxPmore, {sid: e.target.dataset.fxPsort || NAME_SID}); }, {rootMargin: '0px 0px 100% 0px'});
  phoneMoreSeen.disconnect();
  for (const b of root?.querySelectorAll?.('[data-fx-pmore]') || []) phoneMoreSeen.observe(b);
}
// ---------- FILES-기억목록(요청 4266): 기억한 목록 먼저, 새로 읽은 뒤 바뀐 줄만 ----------
// 기억은 서버에 있다 — 원드라이브·구글 드라이브 폴더 목록은 서버 색인(app_cloud_items, 주인만·RLS)이 기억이고, 화면은 그 색인을 읽는다(app_cloud_list).
// 이 탭이 한 번 받은 폴더 줄(state.children·state.files)·위치 줄(state.trails)은 같은 폴더를 다시 열 때 서버 응답을 기다리지 않고 바로 그린다.
// 그다음 색인을 다시 읽고(+ 처음 여는 폴더는 클라우드 바로 읽기 directRead) 바뀐 줄만 제자리에서 고친다(공용 dom-patch.mjs).
// 기기 저장(브라우저 저장소)은 쓰지 않는다. 같은 폴더 색인 읽기가 겹치면 하나로 묶는다(들어오기 전 미리 읽기와 첫 그리기가 같은 응답을 씀).
// FILES-천개넘는폴더: 서버는 답 하나를 1,000줄에서 말없이 자른다 → 한 번만 부르면 그 뒤 줄은 없는 것처럼 보였다. 쪽으로 나눠 끝까지 읽는다(files-pages.mjs).
//   답은 늘 '그 폴더 전부'다(나무·같은 이름 검사·폴더째 보내기도 이 함수 하나). onPart(지금까지 받은 줄) = 뒤에 더 올 때 쪽마다 — 첫 그림을 앞당기려는 칸만 쓴다.
//   DB 함수 상한(5,000줄)에 닿은 폴더는 listCapped에 적는다 — 개수는 'n+'로, 목록 위에 한 줄 안내(개수가 거짓말하지 않게).
const indexWait = new Map(), indexParts = new Map(), listCapped = new Set(), listPart = new Set();
const listKey = (source, parent) => state.scope + '|' + folderKey(source, parent);
// 폴더 줄(나무·미리 읽기): 이어 받기 함수가 있으면 받은 데까지(전체 개수는 cloudMeta), 없으면 옛 길로 끝까지. '전부'가 필요한 곳은 listIn·folderRowsNow만 쓴다.
async function indexList(source, parent, {fresh = false} = {}) {
  const v = await cloudView(source, parent, {fresh});
  return v ? rowsOf(v, folderKey(source, parent)) : oldIndexList(source, parent);
}
function oldIndexList(source, parent, {onPart = null} = {}) {
  const k = state.scope + '|' + folderKey(source, parent);
  if (onPart) { if (!indexParts.has(k)) indexParts.set(k, new Set()); indexParts.get(k).add(onPart); }
  if (indexWait.has(k)) return indexWait.get(k);
  const body = {p_source: source, p_parent_id: parent};
  const run = readPages(q => rpc('app_cloud_list', body, q),
    {onPart: rows => { for (const f of indexParts.get(k) || []) f(rows); }})
    .then(d => { if (d.capped) listCapped.add(k); else listCapped.delete(k); return d.rows; })
    .finally(() => { indexWait.delete(k); indexParts.delete(k); });
  indexWait.set(k, run);
  return run;
}
// 받을 폴더에서 보낼 것과 같은 이름(대소문자 무시, 번호 붙은 것 포함)인 줄 — 같은 이름 묻기·번호 붙이기용. 폴더를 통째로 받지 않고 이름만 서버에 묻는다.
//   함수가 아직 없으면(DB 적용 전) 지금 칸이 다 읽어 둔 줄, 아니면 옛 길로 끝까지 읽은 줄.
async function folderRowsNow(source, parent, rows) {
  if (!pagesOff) {
    try {
      const names = [...new Set((rows || []).map(r => String(r?.name ?? '')))], out = [];
      for (let i = 0; i < names.length; i += 1000) {
        const got = await rpc('app_cloud_names_in', {p_source: source, p_parent_id: parent || null, p_names: names.slice(i, i + 1000)});
        if (!Array.isArray(got)) throw Object.assign(new Error('names_invalid'), {why: 'shape'});
        for (const name of got) out.push({name: String(name)});
      }
      return out;
    } catch (e) { if (!noFunction(e)) throw e; }
  }
  for (const q of panesOn()) if (q.loaded && !q.part && !q.paged && !q.query && !q.where?.shelf && q.where?.source === source && (q.where.parent || null) === (parent || null)) return q.rows;
  return oldIndexList(source, parent);
}
// [사진 n]·'파일 n'의 수: 아직 뒤 쪽을 읽는 중(첫 쪽만 그린 칸)이거나 상한에 닿은 폴더는 'n+'.
const listOpenEnded = key => listPart.has(state.scope + '|' + key) || listCapped.has(state.scope + '|' + key);
const LIST_CAP_TEXT = `이 폴더는 앞 ${LIST_CAP.toLocaleString('ko-KR')}개까지만 보여요`;
// 위치 줄: 읽어 둔 것 → 이 폰·내 PC는 경로로 → 클라우드는 나무가 읽어 둔 줄의 부모를 따라 맨 위까지(하나라도 모르면 모름).
function memTrail(source, parent) {
  if (!parent) return [];
  if (source === PH) return phoneTrail(parent);
  if (source === PC) return pcTrail(parent);
  const known = state.trails.get(folderKey(source, parent));
  if (known) return known;
  const out = [];
  for (let cur = parent, depth = 0; cur; depth++) {
    let hit = null;
    for (const [k, list] of state.children) if (k.startsWith(source + ':')) { hit = list.find(r => r.item_id === cur); if (hit) break; }
    if (!hit) return null;
    out.push({item_id: hit.item_id, name: hit.name, depth});
    cur = hit.parent_id || null;
  }
  return out;
}
// 줄이 없는 폴더의 안내 글: 텔레그램 수집 달 폴더면 '비어 있어요'가 아니라 왜 안 보이는지(DBSIZE130). 이름만 보므로 늦게 바뀌지 않는다.
function emptyTextOf(key) {
  const [source, ...rest] = String(key).split(':'), id = rest.join(':');
  return source === 'gd' && id && isPieceFolder(source, twoNames(source, id)) ? PIECE_FOLDER_TEXT : FOLDER_EMPTY_TEXT;
}
// 그 폴더와 바로 위 폴더 이름(위치 줄 모양, 이 탭이 이미 아는 것만): 읽어 둔 위치 줄 → 나무·목록이 읽어 둔 폴더 줄.
function twoNames(source, id) {
  const at = k => {
    const top = state.trails.get(folderKey(source, k))?.find(t => t?.depth === 0);
    if (top) return {name: top.name};
    for (const [key, list] of state.children) if (key.startsWith(source + ':')) { const hit = list.find(r => r.item_id === k); if (hit) return {name: hit.name, up: hit.parent_id}; }
    return null;
  };
  const known = state.trails.get(folderKey(source, id));
  if (known?.length) return known;
  const me = at(id), up = me?.up ? at(me.up) : null;
  return [{depth: 0, name: me?.name}, {depth: 1, name: up?.name}];
}
function rememberedRows(where, p) {
  if (!where?.source || where.shelf) return null;
  const k = folderKey(where.source, where.parent), e = SOURCES.includes(where.source) ? state.views.get(k) : null;
  // 이어 받는 폴더: 지금 정렬로 받아 둔 첫 쪽만(다른 정렬의 줄을 섞지 않는다).
  if (e && !e.small) {
    const v = e.by.get(sidOf(p)), t = v && memTrail(where.source, where.parent);
    return t ? {rows: rowsOf(v, k), trail: t, paged: sidOf(p)} : null;
  }
  const kids = state.children.get(k), files = state.files.get(k);
  if (!kids || !files) return null;
  const trail = memTrail(where.source, where.parent);
  return trail ? {rows: [...kids, ...files], trail} : null;
}
// 클라우드 바로 읽기 중인 폴더(scope|folderKey). 그동안 칸 머리에 가는 줄.
const directBusy = new Set();
const directPending = p => !!p.where?.source && !p.where.shelf && directBusy.has(state.scope + '|' + folderKey(p.where.source, p.where.parent));
// 들어오기 전(연결 상태를 받는 동안) 칸마다 기억한 마지막 폴더와 그 저장소 맨 위의 색인 목록을 미리 받아 둔다 — 첫 그림이 응답 하나를 덜 기다린다.
function preloadLast() {
  const scope = state.scope;
  const keep = (source, parent) => indexList(source, parent).then(rows => {
    if (state.scope !== scope || !Array.isArray(rows)) return;
    const k = folderKey(source, parent);
    if (!state.children.has(k)) state.children.set(k, rows.filter(r => r.is_folder));
    if (!state.files.has(k)) state.files.set(k, rows.filter(r => !r.is_folder && !isLockedItem(r)));
  }).catch(() => {});
  let last;
  try { last = lastNow(); } catch { last = null; }
  // 기억한 자리가 없으면 켜진 저장소들의 맨 위(PC·폴드 — 목록 칸과 나무가 이어서 묻는 것). 폰은 나무가 첫 화면이라 미리 읽지 않는다.
  if (!solo() && !(Array.isArray(last) && last.some(at => at && Object.keys(at).length))) for (const top of visibleSources(srcState(), SOURCES)) void keep(top, null);
  for (const at of Array.isArray(last) ? last : []) for (const [source, id] of Object.entries(at || {})) {
    if (!SOURCES.includes(source)) continue;
    void keep(source, null);
    if (id && typeof id === 'string') {
      void keep(source, id);
      rpc('app_cloud_trail', {p_source: source, p_item_id: id}).then(t => { if (state.scope === scope && Array.isArray(t)) state.trails.set(folderKey(source, id), t); }).catch(() => {});
    }
  }
}
// 폴더를 열면 그 폴더만 클라우드에서 바로 읽어 색인에 합친다(폴더마다 이 화면이 열려 있는 동안 한 번). 색인이 덜 찼어도 빈 화면이 되지 않게.
const directDone = new Set();
// 폴더 줄 개수: 그 폴더를 클라우드에서 실제로 읽은 뒤(directRead 성공) 보이는 줄로 센 값만 쓴다. 안 읽은 폴더는 비워 둔다(색인 장수는 모름을 0으로 보임).
// pieceN: 목록에 넣지 않은 텔레그램 수집 글 수(바로 읽기 응답 pieces) — 폴더 줄 '파일 n'에는 더해 실제 개수로 보인다.
const readOk = new Set(), counts = new Map(), pieceN = new Map();
const countKey = (scope, source, id) => scope + '|' + folderKey(source, id);
function recordCounts(p, scope) {
  const where = p.where;
  if (!where?.source || where.shelf || !readOk.has(countKey(scope, where.source, where.parent))) return;
  const rows = p.rows.filter(r => !isLockedItem(r));
  if (p.part) return;
  // 이어 받는 폴더는 받은 줄이 아니라 서버가 준 전체 개수로.
  const meta = cloudMeta(folderKey(where.source, where.parent), p.paged || NAME_SID);
  if (meta) { counts.set(countKey(scope, where.source, where.parent), {folders: meta.counts.folders, files: meta.counts.files + (pieceN.get(countKey(scope, where.source, where.parent)) || 0)}); return; }
  const files = rows.filter(r => !r.is_folder).length + (pieceN.get(countKey(scope, where.source, where.parent)) || 0);
  counts.set(countKey(scope, where.source, where.parent), {folders: rows.filter(r => r.is_folder).length, files: listCapped.has(countKey(scope, where.source, where.parent)) ? `${files}+` : files});
}
const countOf = (source, id) => folderCountText(counts.get(countKey(state.scope, source, id)));
// STAB110a(이슈 4130): 바로 읽기가 끝나기 전에 그 폴더를 떠났으면(위 폴더로 가기 등) 그 폴더를 보는 칸이 없어 위에서 개수를 적지 못했고,
// 그 폴더 줄의 '폴더 n · 파일 n'은 다시 들어가기 전까지 비어 있었다(읽기는 끝났는데 개수가 안 나옴). 그때는 색인에서 그 폴더 줄을 읽어
// 같은 셈(recordCounts)으로 적고, 보이는 칸·나무를 다시 그린다(바뀐 곳만 — patchHtml). 개수는 '읽은 뒤에만' 그대로다.
async function countLeftFolder(where, scope) {
  try {
    const rows = await indexList(where.source, where.parent);
    if (state.scope !== scope || counts.has(countKey(scope, where.source, where.parent))) return;
    recordCounts({where, rows: Array.isArray(rows) ? rows : []}, scope);
    for (const q of panesOn()) if (q.loaded) paintPane(q);
    paintTree();
  } catch { /* 이번엔 개수 없이 둔다. 그 폴더를 다시 읽을 때 적는다 */ }
}
async function directRead(p, where, scope) {
  const key = scope + '|' + folderKey(where.source, where.parent);
  if (directDone.has(key) || !connected().includes(where.source)) return;
  directDone.add(key);
  const here = q => q.where?.source === where.source && (q.where.parent || null) === (where.parent || null) && !q.where.shelf;
  directBusy.add(key);
  for (const q of panesOn()) if (here(q) && q.loaded) q.fresh = true;
  paintTop();
  try {
    const d = await edge('folder', {source: where.source, ...(where.parent ? {id: where.parent} : {})});
    readOk.add(key); if (d?.pieces) pieceN.set(key, d.pieces);
    directBusy.delete(key);
    if (state.scope !== scope) return;
    // 두 칸이 같은 폴더를 보고 있으면 둘 다 고친다.
    let shown = false;
    for (const q of panesOn()) {
      if (q.where?.source !== where.source || (q.where.parent || null) !== (where.parent || null) || q.where.shelf) continue;
      shown = true;
      if (d?.added > 0 || d?.reload) await loadList(q, {quiet: true});
      else { recordCounts(q, scope); paintPane(q); }
    }
    if (!shown) await countLeftFolder(where, scope);
    for (const q of panesOn()) if (here(q) && !directPending(q)) q.fresh = false;
    paintTree();
    paintTop();
  } catch (e) {
    // 이번엔 기억한 목록(색인) 그대로 두고 한 줄 안내. 다음 갱신·[다시]가 이어 맞춘다(다시 누르면 바로 읽기도 한 번 더).
    directBusy.delete(key);
    if (state.scope !== scope) return;
    directDone.delete(key);
    for (const q of panesOn()) if (here(q)) { q.fresh = false; if (q.loaded) q.stale = codeOf(e) || 'failed'; paintPane(q); }
    paintTop();
  }
}
async function loadChildren(source, parent, {fresh = state.children.has(folderKey(source, parent))} = {}) {
  const key = folderKey(source, parent), scope = state.scope;
  try {
    // PHONE-폴더휴지통: 이 폰 맨 위를 읽을 때 앱 휴지통 목록도 함께 받아 상자를 한 번에 그린다('휴지통 n' 줄이 늦게 끼어들지 않게).
    const [rows, ptrash] = await Promise.all([source === PH ? phoneRead(parent) : source === PC ? pc.list(parent) : indexList(source, parent, {fresh}),
      source === PH && !parent ? phone.trashList() : null]);
    if (state.scope !== scope) return;
    if (source === PH && !parent) state.phoneTrash = ptrash;
    const all = Array.isArray(rows) ? rows : [];
    state.children.set(key, all.filter(r => r.is_folder));
    state.files.set(key, all.filter(r => !r.is_folder && !isLockedItem(r)));
    state.childFail.delete(key);
  } catch (e) {
    // FILES-빈폴더줄(S70-70): 못 읽었으면 빈 목록으로 두지 않는다(전에는 [] → 나무에 '빈 폴더'). 전에 읽은 줄이 있으면 그대로 두고, 없으면 '불러오지 못했어요 [다시]'.
    if (state.scope === scope && !state.children.has(key)) state.childFail.set(key, {code: codeOf(e), why: failReason(e)});
  }
  paintTree();
  // OPS-빠진일2차 1: 목록 칸에서 그 자리에 펼친 폴더면 그 칸도 다시 그린다(초점은 같은 줄로).
  for (const q of panesOn()) if (q.xopen?.has(key)) paintListKeep(q);
}

// 나무에서 폴더를 펼칠 때: 색인에서 하위 폴더를 읽고(아직 모르면), 그 폴더를 클라우드에서 바로 한 번 읽어 채운다(directRead와 같은 길·같은 directDone — 읽은 폴더는 다시 부르지 않음).
async function fillFolder(source, parent) {
  const key = folderKey(source, parent), scope = state.scope, dk = scope + '|' + key;
  if (!state.children.has(key) || !state.files.has(key)) await loadChildren(source, parent);
  if (state.scope !== scope || directDone.has(dk) || !connected().includes(source)) return;
  directDone.add(dk);
  state.reading.add(key);
  // 바로 읽기가 나무에서 바꾸는 것은 '읽는 중' 뼈대 줄(안이 아직 비어 보일 때만)과 이 폴더 개수 글자뿐이다.
  // 그 둘이 그대로면 다시 그리지 않는다 — 열 때 그린 나무를 같은 모양으로 갈아 끼우면 누르던 줄이 사라졌다 생긴다(화면은 한 번에 최종 모양).
  const look = () => `${state.reading.has(key) && waitShown(key)}|${countOf(source, parent)}`, was = look();
  try {
    const d = await edge('folder', {source, ...(parent ? {id: parent} : {})});
    readOk.add(dk); if (d?.pieces) pieceN.set(dk, d.pieces);
    if (state.scope !== scope) return;
    state.reading.delete(key);
    if (d?.added > 0 || d?.reload) await loadChildren(source, parent); else { recordCountsFor(source, parent, scope); if (look() !== was) paintTree(); }
  } catch { /* 이번엔 색인 그대로. 다음 갱신이 이어 맞춘다 */ }
  finally { if (state.reading.delete(key) && state.scope === scope && look() !== was) paintTree(); }
}
// 이 폴더 안이 아직 아무것도 없어 보이는가(그때만 바로 읽는 동안 뼈대 줄 — rootState·boxRows loading과 같은 판정).
const waitShown = key => !state.children.get(key)?.length && !(state.files.get(key) || []).length;
// FILES-빈폴더줄(S70-70) 원인: 나무의 저장소 맨 위는 색인(app_cloud_list)만 읽고 클라우드를 바로 읽지 않았다 — 칸이 기억한 하위 폴더로 열리면
// 맨 위는 바로 읽기(directRead)를 거치지 않아, 색인이 아직 비었거나 읽기가 실패하면(전에는 실패도 []) 나무 상자에 '빈 폴더'만 남았다([맨 위]를 누르면 바로 읽어 다시 보임).
// 이제 맨 위도 펼친 폴더와 같은 길(fillFolder: 색인 → 클라우드 바로 한 번)로 읽는다.
const fillRoots = sources => { for (const s of sources) void fillFolder(s, null); };
function recordCountsFor(source, parent, scope) {
  for (const p of panesOn()) { const w = p.where; if (w?.source === source && (w.parent || null) === (parent || null)) recordCounts(p, scope); }
}

// '★ 별표 (개수)'(나무 맨 위 줄): 별표 목록을 읽으면 그 줄 수. 들어올 때·출처를 켜고 끌 때·별표를 바꾼 뒤 같은 읽기 함수(app_cloud_find_in)로 센다.
const starCount = rows => { const list = Array.isArray(rows) ? rows : []; return list.length >= SHELF_LIMIT ? `${SHELF_LIMIT}+` : String(list.filter(r => !isLockedItem(r)).length); };
// FOLDER-나무새기준 ① 파일 '최근' 상자: 켜진 클라우드의 최근 바뀐 파일(서버 p_shelf 'recent', 따로 저장 없음). 폰 나무에서만 보인다.
// S51-23 FILES-최근자동제외: Web2 자동화가 되풀이해 만드는 파일(텔레그램 수집·통화 전사·백업 등 시스템 폴더 안)은 '최근'에서만 뺀다
// (규칙은 files-auto-model.mjs 한 곳, 폴더 보기·찾기에는 그대로). 빼고도 15줄이 차도록 서버 한도(300)까지 읽은 뒤 거른다.
const RECENT_BOX = 5, RECENT_BOX_MORE = 15, RECENT_FETCH = 300;
async function loadRecent() {
  const scope = state.scope, on = cloudOn();
  if (!on.length || !solo()) { state.recent = null; return; }
  try {
    const rows = await rpc('app_cloud_find_in', {p_sources: on, p_query: null, p_shelf: 'recent', p_limit: RECENT_FETCH});
    if (state.scope !== scope) return;
    // LIB-사진숨김나머지: 사진은 상자 줄 수에 들지 않으므로(맨 아래 [사진 n]) 받은 줄을 모두 두고 그릴 때 사진 아닌 줄 5·15개를 고른다.
    state.recent = recentHumanRows((Array.isArray(rows) ? rows : []).filter(r => !r.is_folder && !isLockedItem(r)));
  } catch { if (state.scope === scope) state.recent = null; }
  paintTree();
}
async function loadStars() {
  void loadRecent();
  const scope = state.scope, on = cloudOn();
  if (!on.length) { state.stars = null; paintTree(); return; }
  try {
    const rows = await rpc('app_cloud_find_in', {p_sources: on, p_query: null, p_shelf: 'starred', p_limit: SHELF_LIMIT});
    if (state.scope !== scope) return;
    state.stars = starCount(rows);
  } catch { if (state.scope === scope) state.stars = null; }
  paintTree();
}
// 폰: 칸 0이 목록(폴더·별표·큰 파일)이면 뒤로가기 자리 하나(layer 'files-list'). 뒤로가기 = 한 단계 위 폴더(자리는 그대로), 맨 위 목록이면 나무로(자리 닫힘).
let listLayer = null;
let listStepping = false;
function listLayerOpen() {
  if (listStepping || !solo() || listLayer || state.panes[0].pane !== 'list') return;
  listLayer = window.KPTURouter?.layer?.open('files-list', {
    reopen: () => { const p = state.panes[0]; if (p.where) { p.pane = 'list'; state.walk = walkTo([], p.where.source && !p.where.shelf ? folderKey(p.where.source, p.where.parent) : ''); window.KPTURouter?.setPlace?.('files', {at: null, shelf: null, ...placeOf(p.where)}); paint(); } },
    // FILES-폰폴더위로 ①: 뒤로 키 = [‹]·왼쪽 끝 밀기와 같은 곳(focusUp). 한 단계씩 내려온 길이면 한 단계 위(뒤로가기 자리는 위 폴더로 다시 하나),
    // 들어온 폴더면 S51-24대로 그 폴더를 펼친 나무 자리.
    close: () => {
      listLayer = null;
      if (walkUp(state.walk).to && state.panes[0].pane === 'list') {
        listStepping = true;
        try { focusUp(); } finally { listStepping = false; }
        queueMicrotask(listLayerOpen);
        return true;
      }
      const back = treeSpot(), from = focusHeadTop(); toTree(); restoreTreeSpot(back, from); return true;
    }}) || null;
}
// 폰 칸 0을 나무로. release = 화면 안 ‹ 로 돌아옴(뒤로가기 자리도 닫는다). 보던 곳은 나무가 칠해 둔다.
function toTree({release = false} = {}) {
  const p = state.panes[0];
  state.treeBack = null; state.walk = [];
  clearQuery(p);
  p.pane = 'tree'; p.picked.clear(); p.anchor = '';
  closePreview();
  // 나무 화면은 주소 자리가 없다(새로고침하면 나무). 보던 곳(p.where)은 나무 칠하기·앞으로 가기(reopen)용으로 둔다.
  window.KPTURouter?.setPlace?.('files', {at: null, shelf: null});
  if (release) { const l = listLayer; listLayer = null; l?.close(); }
  fillRoots(onSources());
  paint();
}

// ---------- 찾기(F7: 이름 + 자료실이 이미 읽은 글자) — 칸마다 따로(맨 위 칸 '파일에서 찾기'는 지금 칸의 찾기) ----------
function setQuery(p, raw) {
  const q = cleanQuery(raw);
  p.findRaw = String(raw ?? '');
  clearTimeout(p.ftimer);
  if (q === p.query) return;
  p.query = q; p.findSorted = false;
  if (!q) { p.found = null; p.findFailed = ''; p.fseq++; p.ff = freshFilter(); paint(); return; }
  p.ftimer = setTimeout(() => find(p, q), FIND_WAIT_MS);
}
async function find(p, q) {
  const seq = ++p.fseq, scope = state.scope;
  try {
    const on = cloudOn();
    const rows = on.length ? await rpc('app_cloud_find_in', {p_sources: on, p_query: q, p_shelf: null, p_limit: FIND_LIMIT}) : [];
    if (seq !== p.fseq || state.scope !== scope || p.query !== q) return;
    p.found = Array.isArray(rows) ? rows : []; p.findFailed = ''; p.findWhy = '';
  } catch (e) {
    if (seq !== p.fseq || state.scope !== scope) return;
    p.found = []; p.findFailed = codeOf(e); p.findWhy = failReason(e);
  }
  paint();
}
const refind = p => { const q = p.query; p.query = ''; setQuery(p, q); };

// ---------- 갱신(명진 결정 F2 — 저절로만, S70-26) ----------
// reason: 'enter'(들어올 때) · 'timer'(2분마다) · 'back'(창으로 돌아올 때, 1분 지났을 때만) · 'more'(이어 받기) · 'ask'(알림의 [다시]).
async function sync({force = false, reason = 'enter'} = {}) {
  if (state.syncing || !state.status || !connected().length) return;
  if (!syncDue(reason, state.syncTry)) return;
  const scope = state.scope;
  state.syncing = true; state.syncTry = Date.now(); paintTop();
  let ok = false;
  try {
    // SPEEDNAV: 저절로 하는 맞추기는 화면 목록이 다 온 뒤에(runtime-client.js 차례). 바뀐 줄을 입힐 칸은 보낼 때 다시 본다 — 기다리는 사이 폴더를 옮겼을 수 있다.
    if (reason !== 'ask') await rt().quiet?.();
    if (state.scope !== scope) return;
    const seen = panesOn().map(p => [p, p.where]);
    const d = await edge('sync', force ? {force: true} : {});
    if (state.scope !== scope) return;
    state.status = applySyncReply(state.status, d, SOURCES);
    ok = syncOk(state.status, SOURCES);
    if (SOURCES.some(s => d?.[s]?.more)) setTimeout(() => { if (state.scope === scope) sync({reason: 'more'}); }, 1500);
    const changed = Array.isArray(d?.changed) ? d.changed : [], removed = Array.isArray(d?.removed) ? d.removed : [];
    // 칸마다 같은 규칙으로 입힌다(한 칸 화면은 칸 0 하나).
    for (const [p, where] of seen) {
      if (p.where !== where || !p.loaded) continue;
      if (d?.reload || where?.shelf) { if (d?.reload || changed.length || removed.length) await loadList(p, {quiet: true}); continue; }
      if (!changed.length && !removed.length) continue;
      if (p.paged ? [...changed, ...removed].some(x => x?.source === where.source) : touchesCounts(p.rows, where, changed, removed)) { await loadList(p, {quiet: true}); continue; }
      const next = applyChanges(p.rows, where, changed, removed);
      if (next !== p.rows) { p.rows = next; state.children.set(folderKey(where.source, where.parent), next.filter(r => r.is_folder)); recordCounts(p, scope); paintList(p); paintTree(); }
    }
  } catch { /* 맞추기 실패는 다음 차례에 다시. 목록은 색인 그대로 */ }
  finally {
    if (state.scope === scope) {
      state.syncing = false; paintTop(); for (const p of panesOn()) if (!shown(p).length) paintList(p);
      syncFailed(ok, reason === 'ask');
    }
  }
}
// 실패는 평소 아무것도 안 보인다. 연달아 SYNC_ALERT_FAILS번 실패하면 그때만 공용 알림 한 줄 + [다시].
function syncFailed(ok, asked) {
  const step = syncFailStep(state.syncFails, ok, {asked});
  state.syncFails = step.fails;
  if (ok) state.syncTell = false; else if (step.alert) state.syncTell = true;
  tellSync();
}
// 화면이 가려진 사이(앱 전환)에 정해진 알림은 버리지 않고 돌아왔을 때 한 번 알린다.
function tellSync() {
  if (!state.syncTell || !visible()) return;
  state.syncTell = false;
  notify('드라이브 목록을 못 받았어요', {error: true, record: false, actions: [{label: '다시', run: ({close}) => { close(); sync({force: true, reason: 'ask'}); }}]});
}
// FOLDER-순서·색 ③-2: 폴더 색·순서는 들어올 때·2분마다·창으로 돌아올 때 서버에서 다시 읽는다(다른 기기가 바꾼 것도 같아짐). 바뀐 것이 있으면 구독(아래)이 다시 그린다.
const lookLoad = () => { void folderLook.load(rt()); };
function startTimer() { clearInterval(syncTimer); syncTimer = setInterval(() => { if (visible()) { sync({reason: 'timer'}); lookLoad(); } else paintTop(); }, SYNC_EVERY_MS); }
const visible = () => window.KPTURouter?.current === 'files' && document.visibilityState === 'visible';

// ---------- 그리기(이 화면의 유일한 그리기 주인 — 칸 둘도 이 함수들이 칸마다 같은 코드로 그린다) ----------
// 찾기·묶음 줄은 서버가 켜진 출처만 준다(app_cloud_find_in). 폴더 목록은 한 출처 것이고, 그 출처가 꺼지면 sourcesChanged가 최근으로 옮긴다.
// S52-44 ④: 찾기 거르기(이 폴더/전체 · 종류 · 날짜 · 크기)는 받은 줄 안에서 화면이 거른다(files-find-model.mjs). 고르기·키·미리보기 ←→도 이 줄을 쓴다.
const findBase = p => { const w = p.where; return w && !w.shelf && SOURCES.includes(w.source) ? {source: w.source, path: baseOf(trailNames(w.source, p.trail))} : null; };
const foundShown = p => findFilter((p.found || []).filter(r => !isLockedItem(r)), {...p.ff, scope: findBase(p) ? p.ff.scope : 'all'}, {base: findBase(p)});
// 찾기 거르기 줄: [이 폴더|전체](폴더를 연 칸에서만) + 종류·날짜·크기 ▾ 거르기 상자(공용 .ds-pick, 고른 값이면 .is-set — PILL-A, 누르면 작은 메뉴).
function findBarHtml(p) {
  const base = findBase(p), f = p.ff;
  const seg = base ? `<div class="ds-seg fx-find-scope" role="radiogroup" aria-label="찾을 곳">${FIND_SCOPES.map(o => `<button type="button" class="ds-seg-btn" role="radio" aria-checked="${f.scope === o.value}" data-fx-fscope="${o.value}">${esc(o.value === 'here' && base.path ? base.path.split(' › ').at(-1) : o.value === 'here' ? SOURCE_NAME[base.source] : o.label)}</button>`).join('')}</div>` : '';
  const chips = Object.keys(FIND_DIMS).map(d => `<button type="button" class="ds-pick${f[d] !== 'all' ? ' is-set' : ''}" data-fx-fdim="${d}" aria-haspopup="true" aria-label="${esc(FIND_DIM_NAME[d])} 거르기: ${esc(dimLabel(f, d))}"><span class="ds-pick-v">${esc(dimLabel(f, d))}</span></button>`).join('');
  return `<div class="fx-find-bar" data-fx-find-bar>${seg}${chips}</div>`;
}
function findDimMenu(b) {
  const p = P(), dim = b.dataset.fxFdim, list = FIND_DIMS[dim];
  if (!list) return;
  openRowMenu(b, {key: 'find:' + dim, label: FIND_DIM_NAME[dim], items: list.map(o => ({id: o.value, label: (p.ff[dim] === o.value ? '✓ ' : '') + o.label})),
    run: id => { p.ff = filterSet(p.ff, dim, id); paint(); inPane(p, `[data-fx-fdim="${dim}"]`)?.focus({preventScroll: true}); }});
}
// FOLDER-순서·색 ③-2: 한 폴더 안 목록(찾기·묶음 아님)은 폴더 줄만 직접 정한 순서(없으면 이름순 그대로 뒤)로 앞에 둔다.
const orderable = p => !!p?.where?.source && !p.where.shelf && !p.query;
function shown(p) {
  if (p.query) return foundShown(p);
  const live = p.rows.filter(r => !isLockedItem(r)), rows = p.paged ? live : sortRows(live, p.sort, p.dir); // 이어 받는 폴더는 서버 차례 그대로
  if (!orderable(p)) return rows;
  const folders = rows.filter(r => r.is_folder);
  return folders.length > 1 ? [...folderLook.sort(p.where.source, folders, r => r.item_id), ...rows.filter(r => !r.is_folder)] : rows;
}
// 폰 첫 화면은 나무(pane 'tree'), 폴더·별표를 누르면 목록(pane 'list'). 찾는 중이면 늘 목록. PC·폴드는 CSS가 둘 다 보인다.
const treePane = () => solo() && state.panes[0].pane === 'tree' && !state.panes[0].query;
// 칸 1(오른쪽)의 자리는 두 칸일 때만 있다(한 칸이면 지움 — 숨김이 아니라 없음). 그리기 주인은 paint 하나.
function ensurePanes() {
  const on = two(), main = $('[data-fx-main]');
  root.dataset.fxTwo = on ? (WIDE.matches ? 'wide' : PHONE.matches ? 'phone' : 'fold') : '';
  if (!on) delete root.dataset.fxTwo;
  root.toggleAttribute('data-fx-tree-shut', treeShut());
  let el = root.querySelector('[data-fx-pane-i="1"]');
  if (on && !el && main) { main.querySelector('[data-fx-pane-i="0"]')?.insertAdjacentHTML('afterend', paneHtml(1)); el = root.querySelector('[data-fx-pane-i="1"]'); }
  if (!on && el) el.remove();
  markCur();
}
function markCur() { frame.mark(); }
function paint() {
  ensurePanes();
  root.dataset.fxPane = treePane() ? 'tree' : 'list';
  paintTop(); paintBar(); paintTree();
  for (const p of panesOn()) paintPane(p);
  paintPreview(); paintAsk(); paintDropAsk(); paintXfer(); paintJobs();
  paintScroll();
}
function paintPane(p) { paintPaneTop(p); paintList(p); }
// FILES-다시그리기메뉴자리: 나무·목록·칸 머리·고르기 막대를 다시 그려도 열린 ⋯ 메뉴(줄 메뉴·폴더 색)는 닫지 않고 같은 줄의 새 칸에 붙인다.
// 그리기 주인(아래 paint* 함수들)이 그리기 전 자리를 적고 그린 뒤 옮긴다(공용 anchored-menu keepMenus). 그 줄이 사라졌거나 안 보이면 그때만 닫는다.
// data-fx-rmenu·data-fx-rpin: ⋯ 없는 줄(마우스 기기, S73-137)은 줄 자체가 메뉴 자리 — 다시 그려도 새 줄에 붙는다.
// PCM4: 나무·'그 폴더만' 줄은 한 칸 화면이면 꾹 눌러 고른 뒤 막대 [메뉴]가 손가락 길(touchPath). 두 칸 나무 줄·고정 줄은 고를 수 없어 마우스 없는 넓은 화면에서는 ⋯ 그대로.
const FX_MENU_SPOT = {attrs: ['data-fx-tmenu', 'data-fx-pin-menu', 'data-fx-fdim', 'data-fx-look', 'data-fx-row', 'data-fx-rmenu', 'data-fx-rpin'], zones: ['[data-fx-pane-i]', '[data-fx-tree]', '[data-fx-ptree]', '[data-fx-bar]', '[data-fx-box]']};
// 폴더 색 메뉴는 아래(파일 뒤쪽)에서 만들어지므로 그 전의 그리기에서는 줄 메뉴만 본다.
let fxLookMade = false;
function keepFxMenus(paint) { return keepMenus(fxLookMade ? [rowMenuFollower, lookMenu] : [rowMenuFollower], FX_MENU_SPOT, paint); }
// ---------- FILES-칸따로스크롤(S52-41 ②, 요청함 11/08) ----------
// 폴드 펼침·PC(600px~)에서 왼쪽 나무와 오른쪽 목록이 각자 따로 스크롤한다: 맨 위 줄(위치 길·찾기·정렬·출처·두 칸 보기)과 고르기 막대는 화면 위에 고정(sticky),
// 나무는 공용 부품 follow-pane.js로 그 아래에 붙어 화면보다 길면 나무만 스크롤(UI-상세칸고정과 같은 칸 모양). 한 칸 목록은 화면 스크롤 그대로라
// 나무를 끝까지 내려도 목록·위치 길은 제자리. 두 칸이면 칸마다 따로(칸 머리 줄은 칸 안 위에 고정). 폰(600px 미만, 폰 두 칸 위·아래 포함)은 지금대로.
// 명진 요청(11/08)이 C8 'UI-칸안스크롤하나로'(화면 스크롤 하나)보다 우선이다 — [파일]의 나무·목록 칸에서만.
const SPLIT_SCROLL = window.matchMedia('(min-width:600px)'), FOLLOW_WIDE = window.matchMedia('(min-width:761px)');
const dockBelow = () => parseFloat(getComputedStyle(root).getPropertyValue('--kptu-mobile-tab-height')) || 0;
let headWatch = null;
function paintScroll() {
  if (!root) return;
  const on = SPLIT_SCROLL.matches && !PHONE.matches;
  root.classList.toggle('fx-split-scroll', on);
  const tree = $('[data-fx-tree]'), cols = [...root.querySelectorAll('[data-fx-pane-i]')];
  if (!on) { for (const el of [tree, ...cols]) el?.classList.remove('kptu-follow-pane', 'kptu-follow-narrow'); return; }
  const top = $('.fx-top'), bar = $('[data-fx-bar]');
  const topH = top?.offsetHeight || 0, head = topH + (bar && !bar.hidden ? bar.offsetHeight : 0);
  root.style.setProperty('--fx-top-h', `${topH}px`);
  root.style.setProperty('--fx-head-h', `${head}px`);
  // 칸은 맨 위 줄 아래 6px(files.css '.fx-split-scroll > .fx-cols'의 띄움과 같은 값)에 붙는다 — 내려도 칸이 움찔하지 않게.
  const at = {top: head + 6, reset: false, narrow: !FOLLOW_WIDE.matches, bottom: dockBelow};
  if (tree) followPane(tree, at);
  for (const el of cols) { if (two()) followPane(el, at); else el.classList.remove('kptu-follow-pane', 'kptu-follow-narrow'); }
  if (!headWatch && typeof ResizeObserver === 'function') {
    headWatch = new ResizeObserver(() => paintScroll());
    for (const el of [top, bar]) if (el) headWatch.observe(el);
  }
}
// 위치 줄(빵부스러기): 한 칸 화면은 위 줄, 두 칸이면 칸마다 칸 위 줄에 같은 글자.
function crumbHtml(p, {noRoot = false} = {}) {
  const w = p.where;
  if (p.query) return `<span class="fx-crumb-now">${esc(p.found ? findSummary(foundShown(p)) : `'${p.query}' 찾기`)}</span>`;
  // S50-33: 폰 나무 화면에는 위치 줄이 없다(중복 제목 '폴더' 뺌). 폰 목록의 ‹ 는 어느 단계에서든 나무로 돌아온다(S51-24, 위 단계는 위치 줄 글자로).
  if (p === state.panes[0] && treePane()) return '';
  if (!w) return '';
  // S51-24: 폰 '그 폴더만'은 위치 줄이 상자 안(paintFocus)이라 위 막대가 없다.
  if (focusBox(p)) return '';
  const back = solo() && p === state.panes[0];
  if (w.shelf) return (back ? '<button type="button" class="icon-btn fp-up" data-fx-up aria-label="폴더 나무">‹</button>' : '') + `<span class="fx-crumb-now">${esc(SHELF_NAME[w.shelf])}</span>`;
  // S52-07: 두 칸 칸 머리는 출처 이름이 [출처 ▾] 단추에 있어 위치 줄은 출처 다음 단계부터(맨 위면 비움, 맨 위로 = 같은 출처 다시 고르기).
  const all = trailNames(w.source, p.trail), allIds = [null, ...trailIds(p.trail)];
  const names = noRoot ? all.slice(1) : all, ids = noRoot ? allIds.slice(1) : allIds;
  if (!names.length) return '';
  let html = names.map((n, i) => i === names.length - 1
    ? `<span class="fx-crumb-now" aria-current="location">${esc(n)}</span>`
    : `<button type="button" class="fx-crumb-step" data-fx-go="${esc(w.source)}" data-fx-id="${esc(ids[i] || '')}">${esc(n)}</button>`).join('<span class="fx-crumb-sep" aria-hidden="true">›</span>');
  if (names.length > 1 || back || (noRoot && names.length)) html = `<button type="button" class="icon-btn fp-up" data-fx-up aria-label="${back ? '폴더 나무' : '위 폴더'}">‹</button>` + html;
  return html;
}
// ---------- UI-머리눌러정렬(명진 11/24 15:47): 정렬 상태 주인은 칸마다 p.sort·p.dir 하나 ----------
// 머리 칸(fileHeadHtml)과 정렬 고르기(sortHtml)는 그 값을 그리기만 한다. 바꾸는 길은 setSort 하나(머리 누르기·고르기 모두).
// 찾기 결과는 처음엔 맞는 순(서버 순서) — 머리나 고르기로 정렬을 고르면 그때부터 그 정렬(p.findSorted, 새로 찾으면 다시 맞는 순).
// 기억: 폴더 목록에서 고른 정렬만 서버 view_prefs.files_sort(모든 기기 같음). 묶음(큰 파일·별표)·찾기에서 고른 정렬은 그 자리에서만.
const savedSort = () => cleanSort(viewPrefs.getFilesSort?.(), SORTS) || {key: 'name', dir: 'asc'};
const FIND_ORDER = '';
const withPathOf = p => !!p?.query || !!p?.where?.shelf;
const sortKeysOf = p => withPathOf(p) ? SORT_KEYS : SORTS;
const curSort = p => p.query && !p.findSorted ? null : {key: sortKeysOf(p).includes(p.sort) ? p.sort : 'name', dir: p.dir};
const sortOptionsHtml = p => {
  const cur = curSort(p), now = cur ? sortValue(cur) : FIND_ORDER;
  return (p.query ? `<option value="${FIND_ORDER}"${now === FIND_ORDER ? ' selected' : ''}>맞는 순</option>` : '')
    + sortOptions(sortKeysOf(p), SORT_NAME, {descFirst: SORT_DESC_FIRST}).map(o => `<option value="${esc(o.value)}"${o.value === now ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
};
const sortHtml = p => `<select class="fx-sort" data-fx-sort aria-label="${p ? side(idxOf(p)) + ' 칸 ' : ''}정렬">${sortOptionsHtml(p)}</select>`;
// 정렬 고르기를 지금 값에 맞춘다(보기 목록이 달라졌으면 다시 채움).
function syncSortSelect(sel, p) {
  if (!sel) return;
  const html = sortOptionsHtml(p);
  if (sel.fxOpts !== html) { sel.innerHTML = html; sel.fxOpts = html; }
  const cur = curSort(p), want = cur ? sortValue(cur) : FIND_ORDER;
  if (sel.value !== want) sel.value = want;
}
function setSort(p, s, {focusKey = ''} = {}) {
  if (!s) { if (p.query) { p.findSorted = false; paintList(p); syncSorts(p); } return; }
  p.sort = validSort(s.key); p.dir = s.dir === 'desc' ? 'desc' : 'asc';
  if (p.query) p.findSorted = true;
  else if (!p.where?.shelf && SORTS.includes(p.sort)) viewPrefs.setFilesSort?.({key: p.sort, dir: p.dir});
  // FILES-폰목록전부: 이 폰 폴더를 쪽 차례(이름 오름)가 아닌 정렬로 보면 남은 쪽을 끝까지 받아 그 정렬로 한 번에 그린다.
  const pk = p.where?.source === PH && !p.where.shelf && !p.query ? folderKey(PH, p.where.parent) : '';
  if (!phonePaged(p) && phoneMeta(pk)?.next != null) { syncSorts(p); void phoneMore(pk, {all: true}); return; }
  // 이어 받는 클라우드 폴더는 그 정렬의 첫 쪽을 서버에서 새로 받는다(받은 줄만 다시 늘어놓으면 뒤쪽 줄이 빠진 차례가 된다). 올 때까지 지금 줄 그대로.
  if (p.paged && !p.query && !p.where?.shelf && SOURCES.includes(p.where?.source)) { syncSorts(p); void loadList(p).then(() => { if (focusKey) inPane(p, `[data-fx-list] [data-head-sort="${focusKey}"]`)?.focus({preventScroll: true}); }); return; }
  paintList(p); syncSorts(p);
  // 키보드로 누른 머리 칸은 다시 그린 뒤에도 초점이 그 칸에 남는다.
  if (focusKey) inPane(p, `[data-fx-list] [data-head-sort="${focusKey}"]`)?.focus({preventScroll: true});
}
function syncSorts(p) {
  if (p === P()) syncSortSelect($('.fx-top [data-fx-sort]'), p);
  syncSortSelect(inPane(p, '[data-fx-ptop] [data-fx-sort]'), p);
}
// 칸 위 줄(두 칸일 때만): 폴드는 ▾(그 칸 위로 나무) + 위치 줄 + 정렬, PC는 위치 줄 + 정렬(나무는 왼쪽 그대로).
// FILES-폴드한줄(S73-120): 폴드의 칸 폴더 나무 단추는 보기 단추와 같은 작은 아이콘 단추(공용 icon-btn, 모양은 files.css 한 곳) — 칸 이름 바로 앞.
function paintPaneTop(p) { return keepFxMenus(() => paintPaneTopNow(p)); }
function paintPaneTopNow(p) {
  const top = inPane(p, '[data-fx-ptop]'), pt = inPane(p, '[data-fx-ptree]');
  if (!top) return;
  if (!two()) { top.hidden = true; top.innerHTML = ''; if (pt) { pt.hidden = true; pt.innerHTML = ''; } return; }
  top.hidden = false;
  const fold = !WIDE.matches, i = idxOf(p);
  // 같은 단추는 그대로 두고 바뀐 곳만 고친다(patchHtml). 통째로 갈아 끼우면 다른 칸 목록이 늦게 와 다시 그릴 때 칸 머리 단추의 키보드 초점과 펼친 정렬 고르기가 사라졌다(이슈 5218번).
  patchHtml(top, (fold ? `<button type="button" class="icon-btn fx-pdrop" data-fx-pdrop aria-expanded="${p.drop}" aria-label="${side(i)} 칸 폴더 나무">${treeIconHtml('folder', {open: p.drop, className: 'ft-ico'})}</button>` : '')
    + paneSrcHtml(p, i)
    + `<nav class="fx-crumb" aria-label="${side(i)} 칸 위치">${crumbHtml(p, {noRoot: !!p.where?.source && !p.query})}</nav>${sortHtml(p)}`);
  syncSortSelect(top.querySelector('[data-fx-sort]'), p);
  paintPaneTree(p);
}
// S52-07 FILES-칸출처고르기(시안 morning-1107/4 1-A): 칸 머리 '원드라이브 ⌄'(고르기 꺾쇠, 폴더 세모 아님) → 출처 네 줄 목록. 쓸 수 없는 출처는 흐리게 + 이유. 고르면 그 칸만 그 출처 맨 위.
// 목록 열림(srcOpen)은 칸 상태 하나가 주인이고 그리기는 paintPaneTop 한 곳.
function paneSrcHtml(p, i) {
  const src = !p.query && p.where?.source ? p.where.source : '';
  const label = `${src ? PANE_SRC_SVG[src] || '' : ''}<span class="fx-psrc-name">${esc(paneSourceLabel(src ? p.where : null))}</span><span class="fx-psrc-caret" aria-hidden="true"></span>`;
  const btn = `<button type="button" class="row-act fx-psrc" data-fx-psrc aria-haspopup="true" aria-expanded="${p.srcOpen}" aria-label="${side(i)} 칸 출처: ${esc(paneSourceLabel(src ? p.where : null))}">${label}</button>`;
  if (!p.srcOpen) return `<span class="fx-psrc-wrap">${btn}</span>`;
  const items = paneChoices({cur: src, on: onSources(), linked: connected(), phone: {usable: phone.usable, all: phoneLinked()}, pc: {usable: pc.usable, ok: !!pc.state.ok}})
    .map(c => `<button type="button" class="row-act fx-psrc-item${c.cur ? ' on' : ''}" data-fx-psrc-pick="${c.src}"${c.usable ? '' : ' disabled'}${c.cur ? ' aria-current="true"' : ''}>${PANE_SRC_SVG[c.src] || ''}<span class="fx-psrc-name">${esc(c.name)}</span>${c.cur ? '<span class="fx-psrc-on" aria-hidden="true">✓</span>' : ''}${c.why ? `<span class="fx-psrc-why">${esc(c.why)}</span>` : ''}</button>`).join('');
  // S52-41 ③: 두 칸에서 나무를 접어 두므로 칸 위 목록 맨 위에 별표·큰 파일(나무 '모아 보기'와 같은 묶음).
  const shelves = SHELVES.map(sh => `<button type="button" class="row-act fx-psrc-item${p.where?.shelf === sh ? ' on' : ''}" data-fx-psrc-shelf="${sh}">${treeIconHtml(sh, {className: 'ft-ico'})}<span class="fx-psrc-name">${esc(SHELF_NAME[sh])}</span></button>`).join('');
  // S52-41 ④: 고정한 폴더를 맨 위에(흐린 출처 글자, 연결 안 된 것은 흐리게).
  const pins = pinRows().map(x => `<button type="button" class="row-act fx-psrc-item fx-psrc-pin" data-fx-psrc-pin="${esc(x.key)}"${x.live ? '' : ' disabled'}>${treeIconHtml('folder', {className: 'ft-ico'})}<span class="fx-psrc-name">${esc(x.name)}</span><span class="fx-psrc-why">${esc(x.tag || SOURCE_NAME[x.source])}</span></button>`).join('');
  return `<span class="fx-psrc-wrap">${btn}<span class="fx-psrc-menu" data-fx-psrc-menu role="group" aria-label="${side(i)} 칸 출처 선택">${pins}${shelves}${items}</span></span>`;
}
function paneSrcClose(focus = false) {
  let any = false;
  for (const q of state.panes) if (q.srcOpen) { q.srcOpen = false; any = true; if (two()) paintPaneTop(q); if (focus) inPane(q, '[data-fx-psrc]')?.focus({preventScroll: true}); }
  return any;
}
// 칸 i에서 출처를 골랐을 때: 그 칸만 그 출처 맨 위로, 고른 값은 서버에 기억(기기 종류마다). 거절되면 칸은 그대로(이번 접속만).
function paneSrcPick(p, src) {
  const i = idxOf(p);
  p.srcOpen = false;
  if (!onSources().includes(src)) { paintPaneTop(p); return; }
  const other = otherOf(p)?.where?.source || '';
  const value = panesValue(viewPrefs.getFilesPanes?.(DEVICE), i, src, other);
  if (value) viewPrefs.setFilesPanes?.(DEVICE, value);
  state.open.add(folderKey(src, null));
  setWhere(p, {source: src, parent: null}, {keepPreview: i !== state.cur});
  inPane(p, '[data-fx-psrc]')?.focus({preventScroll: true});
}
function paintPaneTree(p) { return keepFxMenus(() => paintPaneTreeNow(p)); }
function paintPaneTreeNow(p) {
  const pt = inPane(p, '[data-fx-ptree]');
  if (!pt) return;
  const on = two() && !WIDE.matches && p.drop;
  ftKeepPlace(pt, () => { pt.hidden = !on; patchHtml(pt, on ? treeHtml(p) : ''); });
}
function paintTop() {
  const crumb = $('[data-fx-crumb]');
  // 두 칸이면 위치 줄·정렬은 칸 위 줄에 있다(위 줄에는 새 폴더·출처·[두 칸], 찾기는 맨 위 칸).
  const twoNow = two(), p = P();
  const crumbNow = twoNow ? '' : crumbHtml(p);
  // STAB108: 같은 위치 줄을 다시 그릴 때(폴더를 읽은 뒤 등) 단추를 통째로 갈아 끼우지 않는다 — 바뀐 곳만 고친다(patchHtml). 갈아 끼우면 누르던 단추가 떨어져 나간다.
  if (crumb) { crumb.hidden = !crumbNow; patchHtml(crumb, crumbNow); }
  const sort = $('.fx-top [data-fx-sort]');
  if (sort) { sort.hidden = twoNow; syncSortSelect(sort, p); }
  refreshScreenFind(); // S70-57: 맨 위 칸 글자는 지금 칸의 찾기(두 칸에서 칸을 옮기면 그 칸 글자)
  // FILES-기억목록: 기억한 줄을 보이며 그 폴더를 새로 읽는 동안(q.fresh)만 목록 칸 맨 위 가는 줄(공용 부품). 뒤에서 드라이브 전체를 맞추는 동안은
  // 이미 목록이 있으므로 알리지 않는다(SPEEDNAV 12/20 — 몇 초씩 '읽는 중'으로 보였다). 보일 줄이 없으면 목록 자리의 회색 빈 줄이 알린다(paintList).
  for (const q of panesOn()) {
    const bar = inPane(q, '[data-fx-wait]');
    if (bar) { const on = !!q.fresh && q.loaded && !q.failed; if (on && bar.hidden) bar.innerHTML = barHtml(); bar.hidden = !on; if (!on) bar.replaceChildren(); }
  }
  const openHere = !!p.where?.source && !p.query && !treePane(), folderHere = openHere && cloudOn().includes(p.where.source);
  // 새 폴더: 클라우드 폴더 · (쓸 수 있으면) 이 폰 · (0.5.0+ 문이면) 내 PC 드라이브·폴더(맨 위 드라이브 목록은 아님).
  const mk = $('[data-fx-mkdir]'), mkHere = folderHere || (openHere && p.where.source === PH && phoneWrite()) || (openHere && p.where.source === PC && !!p.where.parent && pcEdit());
  if (mk) { mk.hidden = !mkHere; mk.disabled = !!state.busy; }
  // 올리기(2-④): 폴더를 연 칸에서만(받을 곳 = 지금 칸의 폴더). PC는 끌어 놓기도 된다.
  const upb = $('[data-fx-upload]');
  if (upb) { upb.hidden = !folderHere; upb.disabled = !!state.busy || !!state.ask; }
  const tt = $('[data-fx-tree-tog]');
  if (tt) {
    const show = twoNow && !PHONE.matches, open = show && treeOpen();
    tt.hidden = !show; tt.setAttribute('aria-pressed', String(open));
    const t = open ? '폴더 나무 닫기' : '폴더 나무 열기'; tt.title = t; tt.setAttribute('aria-label', t);
  }
  // S62-40 UI-파일검색줄 → FILES-머리한줄: 맨 위 줄 [출처 그림 단추][보기 단추 하나](폰은 [파일] 탭 줄과 같은 줄).
  paintViewButton(twoNow);
  paintSrcs();
  // FILES-폴드한줄: 머리 줄 부품(위치 길·정렬·[새 폴더]·[올리기]·◫·보기·출처)이 바뀌었으니 폰 틀에서 탭 줄과 한 줄에 드는지 다시 잰다(같은 일 안 — 그리기 전 최종 모양).
  window.dispatchEvent(new CustomEvent('kptu:sub-tabs-line-changed', {detail: {view: 'files'}}));
  const note = $('[data-fx-note]');
  // S62-16 FILES-구글드라이브아이콘연결전: 연결 안내는 공용 부품(글 한 줄 → 아래 버튼). 둘 다 연결 전이면 두 연결 버튼, 아이콘을 누른 출처면 그 연결 버튼.
  const ask = state.statusFailed ? '' : connectBoxHtml();
  if (note) {
    const t = state.statusFailed ? errorText(state.statusFailed) : ask ? '' : state.hint;
    note.textContent = t; note.hidden = !t;
  }
  const cbox = $('[data-fx-connect-box]');
  if (cbox) { if (cbox.dataset.html !== ask) { cbox.innerHTML = ask; cbox.dataset.html = ask; } cbox.hidden = !ask; }
}
// 출처별 연결 상태: 'none' = 연결 전([○○ 연결]), 'reconnect' = 연결은 있는데 권한 빠짐·풀림([○○ 다시 연결]), '' = 쓸 수 있음.
// 구글 드라이브 규칙은 사진 칩과 같은 gdriveLinkMode(photo-sources-model.mjs) 하나. 연결은 각자 자기 작업공간·자기 드라이브(서버가 본다).
function linkMode(name) {
  if (!state.status) return '';
  if (!state.status[name]?.connected) return 'none';
  if (name === 'gd') return gdriveLinkMode(state.gdProblem || state.status.gd?.error) === 'reconnect' ? 'reconnect' : '';
  return '';
}
const CONNECT_SERVICE = {od: 'onedrive', gd: 'gdrive'};
function connectBoxHtml() {
  if (!state.status) return '';
  if (!anyLinked()) return cloudNoneHtml(SOURCES.map(n => ({service: CONNECT_SERVICE[n], attrs: {'data-fx-connect': n}}))); // S62-36: 사진 화면과 같은 공용 칸
  const n = state.connectAsk, mode = n ? linkMode(n) : '';
  return mode ? connectNoteFor(CONNECT_SERVICE[n], mode, {attrs: {'data-fx-connect': n}}) : '';
}
// [○○ 연결]·[○○ 다시 연결]: 원드라이브는 사진 화면과 같은 마이크로소프트 로그인(돌아오면 사진 화면), 구글 드라이브는 사진·자료실과 같은 drive-start.
async function connectGo(name) {
  try {
    if (name === 'od') { const m = await import('./diary-onedrive.js'); location.assign(m.odAuthUrlBack(await m.odAuthStart(rt()), 'photos')); return; }
    if (name === 'gd') { const m = await import('./gdrive-photos.js'); await m.gdReconnect(rt()); }
  } catch { notify(`${SOURCE_NAME[name] || ''} 연결을 시작하지 못했어요.`, {error: true}); }
}
// 출처 아이콘(사진 화면과 같은 부품). 원드라이브·구글 드라이브 모두 연결 전에도 흐리게 보이고, 누르면 연결 안내 한 줄 + [○○ 연결](S62-16, 사진 칩과 같은 규칙).
// FILES-머리한줄 결정 6(화면 열 때 한 번에 최종 모양): 연결 상태를 받기 전에는 출처 단추 자리만 잡아 둔다(보이지 않는 같은 크기 단추 —
// 원드라이브·구글 드라이브, 폰 앱이면 이 폰, 윈도우 PC면 내 PC). 그래야 [파일] 탭 줄이 같은 줄에 들어가는지(짧은 이름) 처음부터 최종 폭으로 잰다.
function reserveSrcs(box) {
  box.hidden = false;
  for (const b of box.querySelectorAll('[data-src-chip]')) {
    const n = b.dataset.fxSrc, keep = n === 'od' || n === 'gd' || (n === PH && phone.usable) || (n === PC && pc.usable);
    b.hidden = !keep; b.classList.toggle('fx-src-wait', keep);
  }
}
function paintSrcs() {
  const box = srcsBox;
  if (!box) return;
  if (!state.status) { reserveSrcs(box); return; }
  box.hidden = false;
  box.querySelectorAll('.fx-src-wait').forEach(b => b.classList.remove('fx-src-wait'));
  const link = connected();
  for (const name of FILES_SRC) {
    const b = box.querySelector(`[data-fx-src="${name}"]`);
    if (!b) continue;
    const info = chipInfo(srcState(), link, name);
    const mode = linkMode(name);
    if (name === 'od') paintOdLink(b, {configured: !!state.status, connected: info.linked}); else { b.hidden = !state.status; b.classList.toggle('fx-src-off', !!mode); }
    b.setAttribute('aria-pressed', String(info.pressed));
    const t = `${SOURCE_NAME[name]} ${mode === 'reconnect' ? '권한 없음' : info.linked ? (info.on ? '켜짐' : '꺼짐') : '연결 안 됨'}`;
    b.title = t; b.setAttribute('aria-label', t);
  }
  // [이 폰]: 폰 앱(0.5.0+)에서만 보인다. 허락 전에는 흐리게(누르면 설정 안내), 허락 뒤에는 켜기/끄기.
  const pb = box.querySelector('[data-fx-src="ph"]');
  if (pb) {
    pb.hidden = !(phone.usable && phone.state.known);
    pb.setAttribute('aria-pressed', String(phoneOn()));
    pb.classList.toggle('fx-src-off', !phoneLinked());
    const t = `${SOURCE_NAME[PH]} ${phoneLinked() ? (phoneOn() ? '켜짐' : '꺼짐') : '허락 안 됨'}`;
    pb.title = t; pb.setAttribute('aria-label', t);
  }
  // [내 PC]: 윈도우 PC 브라우저에서만. 문이 답하지 않으면 흐리게(누르면 다시 두드림·켜는 법), 답하면 켜기/끄기.
  const cb = box.querySelector('[data-fx-src="pc"]');
  if (cb) {
    cb.hidden = !(pc.usable && pc.state.known);
    cb.setAttribute('aria-pressed', String(pcOn()));
    cb.classList.toggle('fx-src-off', !pc.state.ok);
    const t = `${SOURCE_NAME[PC]} ${pc.state.ok ? (pcOn() ? '켜짐' : '꺼짐') : '연결 안 됨'}`;
    cb.title = t; cb.setAttribute('aria-label', t);
  }
}
function srcClick(name) {
  if (name === PH) { phoneClick(); return; }
  if (name === PC) { if (pc.state.ok) { pcOff = !pcOff; sourcesChanged(); } else pcKnock(); return; }
  if (!FILES_SRC.includes(name)) return;
  const info = chipInfo(srcState(), connected(), name);
  // 연결 전·권한 빠짐: 켜지 않고 그 자리에 연결 안내(글 한 줄 → 아래 [○○ 연결]·[○○ 다시 연결]). 한 번 더 누르면 접는다.
  if (!info.linked || linkMode(name) === 'reconnect') {
    state.hint = ''; state.connectAsk = state.connectAsk === name ? '' : name;
    paintTop();
    return;
  }
  state.connectAsk = '';
  viewPrefs.setFilesSources(DEVICE, filesSourcesValue(toggleFilesSource(srcState(), name)));
  sourcesChanged();
}
// [이 폰] 누름: 허락 전이면 설정 화면(앱이 돌아오면 상태를 다시 보낸다), 허락 뒤면 이번 접속에서 켜기/끄기.
function phoneClick() {
  if (!phone.usable) return;
  if (!phone.state.can) { state.hint = PHONE_CANNOT_TEXT; paintTop(); return; }
  if (!phone.state.all) { state.hint = PHONE_ASK_TEXT; paintTop(); phone.ask(); return; }
  phoneOff = !phoneOff;
  sourcesChanged();
}
// 앱이 상태를 알려 오면(설정에서 돌아옴·열쇠 바뀜): 켜졌으면 나무 맨 위를 읽고 [최근]을 다시 읽는다.
phone.on(() => { if (state.status) { state.hint = ''; phoneChanged(); } });
function phoneChanged() {
  state.children.delete(folderKey(PH, null));
  sourcesChanged();
}
// '내 PC' 문 두드리기(사람이 누름: 크롬 허락 창이 여기서 뜰 수 있다). 되면 '내 PC' 맨 위(드라이브)를 지금 칸에 연다. 안 되면 켜는 법 한 줄.
let pcWasOk = false;
async function pcKnock() {
  if (!pc.usable) return;
  state.hint = ''; paintTop();
  const s = await pc.hello();
  if (s.ok) { pcOff = false; state.open.add(folderKey(PC, null)); goFolder(PC, null); return; }
  state.hint = pcStateText(s.why); paintTop();
}
// 문 상태가 바뀌면(켬·끔·다른 계정): 나무 맨 위를 다시 읽고, 보던 '내 PC'가 사라졌으면 최근으로. 답하던 문이 끊긴 때만 한 줄 알린다.
pc.on(s => {
  state.children.delete(folderKey(PC, null));
  const lost = pcWasOk && !s.ok;
  pcWasOk = s.ok;
  void loadPcPins();
  if (!state.status) return;
  sourcesChanged();
  if (lost) { state.hint = pcStateText(s.why); paintTop(); }
});
// 켜기/끄기가 바뀐 뒤: 보던 출처가 꺼졌으면 첫 화면(폰 = 나무, PC·폴드 = 켜진 첫 저장소 맨 위)으로, 새로 켠 출처의 나무 맨 위를 읽고, 다시 그린다. 끄기는 보기에서만 빠진다(색인·연결은 그대로).
function sourcesChanged() {
  state.hint = '';
  const on = onSources();
  if (panesOn().some(p => p.query) || !on.length) closePreview();
  if (!on.length) { for (const p of state.panes) p.picked.clear(); state.clip = null; paint(); return; }
  let painted = false;
  for (const p of panesOn()) {
    const w = p.where;
    if (w?.source && !on.includes(w.source)) { goHome(p); painted = true; }
    else if (!w && !(solo() && p === state.panes[0])) { goHome(p); painted = true; }
    else if (w?.shelf) loadList(p);
    // 찾는 중이면 켜진 출처로 다시 찾는다(서버가 거름).
    if (p.query) find(p, p.query);
  }
  if (!painted) paint();
  fillRoots(on);
  loadStars();
}
// 첫 화면: 폰 칸 0은 나무, 그 밖(PC·폴드·오른쪽 칸)은 켜진 첫 저장소 맨 위(없으면 빈 칸).
function goHome(p) {
  if (solo() && p === state.panes[0]) {
    p.where = null; p.rows = []; p.loaded = false; p.failed = ''; p.trail = [];
    toTree({release: true});
    return;
  }
  // S52-07: 두 칸이면 그 칸에 기억한 출처(켜져 있을 때)의 맨 위, 아니면 켜진 첫 출처.
  const start = two() ? paneStart(idxOf(p), viewPrefs.getFilesPanes?.(DEVICE), onSources(), otherOf(p)?.where) : null;
  const first = start?.source || onSources()[0];
  if (first) { state.open.add(folderKey(first, null)); return setWhere(p, startAt(p, {source: first, parent: null})); }
  p.where = null; paint();
}
// ---------- S51-25 FOLDER-PC나무: 왼쪽 나무(PC·펼친 폴드 한 칸) · 두 칸의 칸 위 ▾ 나무가 같은 모양 ----------
// 기능은 그대로(나무에서 고르면 지금 칸에 열기, 끌어 놓기, 정렬·두 칸), 모양은 자료실(공용 folder-tree-ui.mjs):
// 왼쪽 위 '최근' 상자 · 묶음(별표·큰 파일) 상자 · 저장소마다 상자(머리 = 상자째 접기), 줄 넉넉히·맨 위 단계만 구분선·굵은 이름, 줄마다 오른쪽 ⋯.
// 세모(▸▾) 없음: 열린 폴더 그림 = 펼침, 닫힌 폴더 그림 = 접힘. 줄 누르기 = 지금 칸에 그 폴더 열기 + 펼침, 아이콘만 누르기 = 접기·펼치기만.
// p = 지금 위치를 칠할 칸.
const lookOrder = (source, rows) => folderLook.sort(source, rows, r => r.item_id);
function pcFolderRowHtml(r, curKey) {
  const cnt = countOf(r.source, r.id), full = (state.children.get(folderKey(r.source, r.parentId)) || []).find(x => x.item_id === r.id);
  if (full) state.treeRows.set(r.key, full);
  return ftFolderRowHtml({name: r.name, count: cnt || null, depth: r.depth - 1, open: r.open, hasContent: r.hasKids, color: folderLook.color(r.source, r.id),
    current: r.key === curKey, className: [/^0개$/.test(cnt || '') ? 'fx-zero' : '', r.id && isPinned(r.source, r.id) ? 'fx-pinned' : ''].filter(Boolean).join(' '),
    rowAttrs: {'data-fx-fold': r.key, 'data-fx-drop': r.source === PC && (!pcWrite() || !r.id) ? null : r.key,
      draggable: full && !PHONE.matches && !TOUCH.matches && (r.source !== PC || pcWrite()) ? 'true' : null, ...rowMenuAttrs(full && r.key, folderKey(r.source, r.parentId))},
    mainAttrs: {'data-fx-go': r.source, 'data-fx-id': r.id || ''},
    toggle: {attrs: {'data-fx-twist': r.key}, label: `${r.name} ${r.open && r.hasKids ? '접기' : '펼치기'}`},
    more: full ? {attrs: {'data-fx-tmenu': r.key, 'data-fx-tin': folderKey(r.source, r.parentId)}, label: `${r.name} 폴더 메뉴`, rightClick: true, touchPath: !two()} : null});
}
// S69-62 휴지통 보기: 구글 드라이브·원드라이브 상자 맨 아래 회색 '휴지통' 줄(공용 ftTrashRowHtml). 누르면 그 클라우드 휴지통 창(files-trash.js).
// PHONE-폴더휴지통: 이 폰 상자 맨 아래 '휴지통 n'(앱 휴지통, 비어 있으면 줄 없음). 누르면 이 폰 휴지통 창(files-trash.js openPhoneTrash).
const phoneTrashN = () => (state.phoneTrash?.items || []).length;
// C15(이슈 3636번, 사용자 결정 2026-12-13): 클라우드 휴지통 줄도 우클릭 [휴지통 비우기] 한 줄(emptyKey 'cloud-trash-gd'·'cloud-trash-od' → 아래 kptu:trash-empty).
const trashRowHtml = source => (SOURCES.includes(source) ? ftTrashRowHtml({attrs: {'data-fx-cloud-trash': source, 'aria-haspopup': 'dialog'}, label: '휴지통', emptyKey: `cloud-trash-${source}`})
  : source === PH && phoneTrashN() ? ftTrashRowHtml({attrs: {'data-fx-phone-trash': '', 'aria-haspopup': 'dialog'}, label: '휴지통', count: phoneTrashN(), countLabel: `${phoneTrashN()}개`}) : '');
// 앱 휴지통 목록을 다시 받아 나무를 다시 그린다(폴더 [삭제]·복구·영구 삭제 뒤).
async function reloadPhoneTrash() {
  const scope = state.scope, d = await phone.trashList();
  if (state.scope !== scope) return d;
  state.phoneTrash = d;
  paintTree();
  return d;
}
async function openPhoneTrashSheet(anchor) {
  let mod;
  try { mod = await import('./files-trash.js'); } catch { notify('휴지통을 열지 못했어요. 다시 해 주세요.', {error: true, record: false}); return; }
  mod.openPhoneTrash({anchor, phone, data: state.phoneTrash, errorText: code => phoneWriteText(code),
    onChanged: async ({restored = [], list = null} = {}) => {
      if (list) { state.phoneTrash = list; paintTree(); } else await reloadPhoneTrash();
      if (restored.length) await phoneRefresh([...new Set(restored.map(p => phoneParent(p)))]);
    }});
}
// 휴지통 줄 우클릭 [휴지통 비우기]: 확인·서버 일은 files-trash.js emptyCloudTrashAll 한 곳(필요할 때만 불러옴).
document.addEventListener('kptu:trash-empty', async e => {
  const source = /^cloud-trash-(gd|od)$/.exec(e.detail?.key || '')?.[1];
  if (!source) return;
  let mod;
  try { mod = await import('./files-trash.js'); } catch { notify('휴지통을 열지 못했어요. 다시 해 주세요.', {error: true, record: false}); return; }
  await mod.emptyCloudTrashAll({source, anchor: e.detail?.anchor || null, errorText: err => errorText(codeOf(err))});
});
async function openTrash(source, anchor) {
  let mod;
  try { mod = await import('./files-trash.js'); } catch { notify('휴지통을 열지 못했어요. 다시 해 주세요.', {error: true, record: false}); return; }
  const top = (state.children.get(folderKey('od', null)) || []).find(r => r.is_folder && r.name === mod.OD_PHOTO_TRASH);
  mod.openCloudTrash({source, anchor, errorText: e => errorText(codeOf(e)), odPhotoTrash: source === 'od' ? top?.item_id || null : null,
    openFolder: id => goFolder('od', id),
    // 되살린 파일은 원래 폴더로 돌아온다: 그 폴더(읽어 둔 곳만)와 지금 보는 목록을 다시 그린다.
    onRestored: d => applyWrite(d, [...new Set((d?.changed || []).map(x => folderKey(x.source, x.parent_id || null)))])});
}
// FILES-빈폴더줄(S70-70): 저장소 상자 맨 위 상태 — 'wait'(읽는 중: 색인을 아직 못 받았거나, 색인이 비어 클라우드를 바로 읽는 중) · 'fail'(못 읽음) · 'ok'.
// 빈 폴더 안내는 'ok'이고 정말 비었을 때만. 접힌 상자는 'ok'(안을 그리지 않음).
function rootState(source, shut) {
  if (shut) return 'ok';
  const key = folderKey(source, null), kids = state.children.get(key);
  if (!kids) return state.childFail.has(key) ? 'fail' : 'wait';
  if (!kids.length && !(state.files.get(key) || []).length && state.reading.has(key)) return 'wait';
  return 'ok';
}
const treeFailText = key => { const f = state.childFail.get(key); return {text: errorText(f?.code), reason: f?.why || ''}; };
const rootFailHtml = source => { const key = folderKey(source, null); return ftFailRowHtml({depth: 0, attrs: {'data-fx-fail-key': key}, retry: 'data-fx-tree-retry', ...treeFailText(key)}); };
// 펼친 하위 폴더를 못 읽었을 때 그 아래 한 줄(PC 나무 depth는 r.depth - 1, 폰 나무는 boxRows의 depth).
const subFailHtml = (key, open, depth) => (open && state.childFail.has(key)
  ? ftFailRowHtml({depth, attrs: {'data-fx-fail-key': key}, retry: 'data-fx-tree-retry', ...treeFailText(key)}) : '');
// 상자 머리 위치: 칸 p가 이 저장소의 하위 폴더를 보고 있으면 '› 지금 폴더'(위 단계가 있으면 '› … › 지금 폴더', 전체 경로는 title, 누르면 그 폴더). 맨 위·다른 저장소·묶음·찾기면 없음.
const BOX_PATH_STEPS = 1;
function boxPathHtml(p, source) {
  const w = p?.where;
  if (!w || w.shelf || p.query || w.source !== source || !w.parent) return '';
  const {names, ids} = focusTrail(p);
  const steps = names.slice(1).map((name, i) => ({name, id: ids[i + 1] || ''}));
  if (!steps.length) return '';
  const shown = steps.slice(-BOX_PATH_STEPS), cut = steps.length > shown.length;
  const full = [SOURCE_NAME[source] || '', ...steps.map(t => t.name)].join(' › ');
  const step = (t, last) => `<button type="button" class="fx-box-step" data-fx-box-go="${esc(source)}" data-fx-box-id="${esc(t.id)}"${last ? ' aria-current="location"' : ''} title="${esc(full)}">${esc(t.name)}</button>`;
  // 줄인 앞 단계는 '…' 단추 하나 = 바로 위 폴더(누르면 한 단계 위).
  const up = cut ? steps[steps.length - shown.length - 1] : null;
  const upHtml = up ? `<span class="fx-box-sep" aria-hidden="true">›</span><button type="button" class="fx-box-step fx-box-cut" data-fx-box-go="${esc(source)}" data-fx-box-id="${esc(up.id)}" aria-label="위 폴더 ${esc(up.name)}" title="${esc(full)}">…</button>` : '';
  return `<span class="fx-box-path" data-fx-box-path="${esc(source)}" aria-label="지금 위치 ${esc(full)}">${upHtml}`
    + shown.map((t, i) => `<span class="fx-box-sep" aria-hidden="true">›</span>${step(t, i === shown.length - 1)}`).join('') + '</span>';
}
function treeHtml(p) {
  state.treeRows = new Map();
  const w = p.where, curKey = !p.query && w ? (w.shelf ? 'shelf:' + w.shelf : folderKey(w.source, w.parent)) : '';
  let html = '';
  html += recentBoxHtml();
  html += pinBoxHtml(curKey); // S52-41 ④: 별표 위 '고정한 폴더'
  const shelves = SHELVES.map(shelf => ftFolderRowHtml({name: SHELF_NAME[shelf], count: shelf === 'starred' && state.stars !== null ? `${state.stars}개` : null, depth: 0, hasContent: false,
    current: curKey === 'shelf:' + shelf, icon: treeIconHtml(shelf, {className: 'ft-ico'}), className: 'fx-shelf', mainAttrs: {'data-fx-shelf': shelf}})).join('');
  html += ftBoxHtml({body: shelves, label: '모아 보기', attrs: {'data-fx-box': 'shelves'}});
  const sources = onSources();
  // 상자가 열린 저장소는 맨 위 폴더들이 늘 보인다(옛 '뿌리 줄 펼치기'가 상자 머리 접기로 바뀜).
  const open = new Set([...state.open, ...sources.filter(s => !boxShut('files', s)).map(s => folderKey(s, null))]);
  const rows = treeRows({sources: onSources(), children: state.children, open, order: lookOrder});
  const parents = [];
  for (const source of sources) {
    const shut = boxShut('files', source);
    const mine = shut ? [] : rows.filter(r => r.type === 'folder' && r.source === source).map(r => { parents[r.depth] = r.id; return {...r, parentId: r.depth > 1 ? parents[r.depth - 1] : null}; });
    const state0 = rootState(source, shut);
    const body = (state0 === 'wait' ? waitHtml({rows: 2}) : state0 === 'fail' ? rootFailHtml(source)
      : mine.length ? mine.map(r => pcFolderRowHtml(r, curKey) + subFailHtml(r.key, r.open, r.depth)).join('') : ftEmptyRowHtml({depth: 0, attrs: {'data-ft-parent': folderKey(source, null)}}))
      + (shut || state0 !== 'ok' ? '' : trashRowHtml(source));
    // FILES-빈폴더줄(S70-70): 상자 머리 = 저장소 이름 + 지금 칸이 그 저장소 하위 폴더면 위치(› 폴더 이름, 누르면 그 단계) + [맨 위].
    // [맨 위]는 지금 맨 위면 흐린 '여기'(aria-current), 아니면 누를 수 있는 색(전에는 맨 위일 때 굵게 — 거꾸로 보였다).
    const here = curKey === folderKey(source, null);
    const top = `<button type="button" class="ft-btn ft-box-more fx-box-top${here ? ' fx-here' : ''}" data-fx-go="${esc(source)}" data-fx-id=""${here ? ' aria-current="true"' : ''} aria-label="${esc(SOURCE_NAME[source])} 맨 위 열기">맨 위</button>`;
    html += ftBoxHtml({head: `${treeIconHtml(source, {className: 'ft-box-ico'})}<span>${esc(SOURCE_NAME[source])}</span>`, collapsible: true, open: !shut,
      tail: `<span class="fx-box-tail">${boxPathHtml(p, source)}${top}</span>`,
      toggleAttrs: {'data-fx-box-tog': source}, attrs: {'data-fx-box': source, 'data-fx-drop': source === PC ? null : folderKey(source, null)}, label: SOURCE_NAME[source], body});
  }
  return html + pcOffRowHtml();
}
// 시안 공통 '꺼져 있을 때': 나무 맨 끝 '내 PC · 꺼짐' 흐린 줄(누르면 다시 두드림). 윈도우 PC 브라우저에서 문이 답하지 않을 때만. [내 PC]를 끈 때는 없다.
const pcOffRowHtml = () => (pc.usable && pc.state.known && !pc.state.ok
  ? ftBoxHtml({attrs: {'data-fx-box': 'pc-off'}, body: `<div class="ft-row ft-top fx-pc-off"><button type="button" class="ft-btn ft-main" data-fx-pc-knock title="${esc(pcStateText(pc.state.why))}">${treeIconHtml('pc', {className: 'ft-ico'})}<span class="ft-name">${esc(pcOffRowName(pc.state.why))}</span></button></div>`}) : '');
function paintTree() {
  paintMainTree();
  for (const p of panesOn()) paintPaneTree(p);
  // 받을 곳 창의 나무도 같은 하위 폴더 목록(state.children)을 쓴다: 새로 읽으면 함께 다시 그린다.
  if (state.xfer) paintDest();
  watchPhoneMore();
}
// S70-65 UI-밀기메뉴통일(명진 11/26 08:16 가안, [파일] 화면에도 붙임): 폰 나무의 파일 줄을 왼쪽으로 밀면 [옮기기][이름 바꾸기][삭제] — 자료실 자료 줄과 같은 칸.
// 칸마다 그 줄 ⋯ 메뉴의 같은 항목(treeMenuItems 옮기기·이름 바꾸기·휴지통으로)이 있을 때만, 누르면 ⋯ 메뉴와 같은 treeAct 길(옮길 곳 창·이름 칸·휴지통 확인).
// 폴더 줄은 밀지 않는다(누르면 그 자리 펼치기). 오른쪽으로 밀면 꾹 누르기와 같은 고르기(holdPickRow, 그 줄이 골라진 채 고르기 막대).
// 끝까지 밀어도 칸만 열린다(공용 row-swipe.js). 폰 폭·손가락만(PC·폴드는 ⋯·우클릭 그대로).
let treeSwipeBound = false;
const swipeTreeRow = el => { const k = el?.querySelector?.('[data-fx-tfile]')?.dataset.fxTfile; return k ? {key: k, r: state.treeRows.get(k), inKey: el.dataset.ftParent || ''} : null; };
function bindTreeSwipe(tree) {
  if (treeSwipeBound) return; treeSwipeBound = true;
  bindRowSwipe(tree, {row: '.ft-row.fx-titem', enabled: () => !state.busy && !state.run && !state.ask && !P().picked.size && !two(),
    actions: el => {
      const x = swipeTreeRow(el); if (!x?.r || x.r.is_folder) return null;
      const items = treeMenuItems(x.r, {phoneWrite: phoneWrite(), pcWrite: pcWrite(), pcEdit: pcEdit()}), on = id => items.some(it => it.id === id && !it.off);
      const end = [on('move') ? {key: 'move', label: '옮기기', tone: 'move'} : null, on('rename') ? RENAME : null, on('trash') ? DELETE : null];
      return end.some(Boolean) ? {start: PICK, end} : null;
    },
    run: (key, el) => {
      const x = swipeTreeRow(el); if (!x?.r) return;
      const id = key === 'delete' ? 'trash' : key, anchor = el.querySelector('[data-fx-tmenu]') || el;
      if (['move', 'rename', 'trash'].includes(id)) void treeAct(id, x.r, x.inKey, anchor);
    },
    select: {attr: 'data-ft-parent', open: el => { const k = treePickKey(el.querySelector('[data-fx-tfile]')); if (k) holdPickRow(k); }}});
}
// 왼쪽 나무(한 칸·PC 두 칸). 지금 칸의 위치를 칠한다. 폴드 두 칸은 CSS가 숨기고 칸 위 ▾ 나무를 쓴다.
function paintMainTree() { return keepFxMenus(() => paintMainTreeNow()); }
function paintMainTreeNow() {
  const tree = $('[data-fx-tree]');
  if (!tree) return;
  bindTreeSwipe(tree);
  ftKeepPlace(tree, () => paintMainTreeBody(tree));
}
function paintMainTreeBody(tree) {
  // 폰 첫 화면 나무: 상태를 읽는 동안 회색 빈 줄, 못 읽으면 까닭 + [다시], 켜진 출처가 없으면 안내 한 줄(연결된 클라우드가 없음은 위 알림 줄)
  // (PC·폴드는 목록 칸이 같은 것을 보인다 — 폰 나무 화면에서는 목록 칸이 없으므로 나무 칸이 대신 보인다).
  if (treePane() && !state.status) { patchHtml(tree, state.statusFailed ? failHtml({retry: 'data-fx-retry', text: errorText(state.statusFailed), reason: state.statusWhy}) : waitHtml({rows: 4})); return; }
  if (nothingOn() && treePane()) { patchHtml(tree, emptyHtml(SOURCES_OFF_TEXT)); return; }
  patchHtml(tree, treePane() ? phoneTreeHtml() : treeHtml(P()));
  if (!two()) paintTreePicks(); // S69-75·S69-84: 다시 그린 나무(폰·폴드·PC 한 칸)에도 고름 표시
  if (state.photoOpen.size) mountThumbs(tree); // LIB-사진숨김: 펼친 [사진 n]의 작은 그림
}
// ---------- FOLDER-나무새기준 ②(S51-12): 폰 나무 = '최근' 상자 + 묶음(별표·큰 파일) + 저장소마다 상자 ----------
// 폴더를 누르면 화면이 바뀌지 않고 그 자리에서 하위 폴더·파일까지 펼침(처음 5개 + 'n개 더 보기'), 상자 머리를 누르면 그 저장소 접기.
// ⋯ [이 폴더로 들어가기] = 그 폴더만(지금의 폴더 목록 화면), [‹]·뒤로 키 = 펼친 자리 그대로 나무.
// 파일 줄을 누르면 미리보기, ⋯는 화면을 그대로 두고 그 줄 바로 옆 작은 메뉴(S51-22·S51-31, row-menu.js — 폰·폴드·PC 같은 상자, 누른 줄 연보라)를 연다.
const fileDay = r => dayText(r.modified_at);
function treeFileHtml(r, depth, parent) {
  const key = rowKey(r), kind = kindOf(r);
  state.treeRows.set(key, r);
  return `<div class="ft-row ft-item fx-titem" style="--ft-depth:${depth}" data-ft-parent="${esc(parent)}" data-fx-rmenu="${esc(key)}" data-fx-rin="${esc(parent)}"${depth ? dropIn(parent) : ''}><button type="button" class="ft-btn ft-main" data-fx-tfile="${esc(key)}">`
    + `<span class="fx-tkind" data-kind="${kind}" aria-hidden="true">${esc(kindLabel(r))}</span><span class="ft-name">${esc(r.name)}</span>${r.starred ? STAR_ICO : ''}<span class="ft-num fx-tday">${esc(fileDay(r))}</span></button>`
    + ftMoreButtonHtml({attrs: {'data-fx-tmenu': key, 'data-fx-tin': parent}, label: `${r.name} 메뉴`, rightClick: true, touchPath: !two()}) + '</div>';
}
function treeFolderHtml(r) {
  const cnt = countOf(r.source, r.id), full = (state.children.get(r.parent) || []).find(x => x.item_id === r.id);
  if (full) state.treeRows.set(r.key, full);
  return ftFolderRowHtml({name: r.name, count: cnt || null, depth: r.depth, open: r.open, hasContent: r.hasContent || r.open, color: folderLook.color(r.source, r.id), // 펼친 빈 폴더도 펼친 표시(안에 '빈 폴더' 한 줄)
    rowAttrs: {'data-fx-fold': r.key, 'data-fx-drop': r.source === PC && (!pcWrite() || !r.id) ? null : r.key, ...rowMenuAttrs(full && r.key, r.parent)}, mainAttrs: {'data-fx-tog': r.key},
    more: full ? {attrs: {'data-fx-tmenu': r.key, 'data-fx-tin': r.parent}, label: `${r.name} 폴더 메뉴`, rightClick: true, touchPath: !two()} : null});
}
// '최근' 상자(자료실 '최근 올린 파일'과 같은 상자, [더보기]면 15개) — 폰 나무·PC 나무가 같은 상자 하나(S51-25).
function recentBoxHtml() {
  const recent = state.recent || [];
  if (recent.length) {
    // LIB-사진숨김나머지: 사진 아닌 줄 5개([더보기]면 15개) + 그 사이에 있던 사진은 상자 맨 아래 [사진 n] 하나(누르면 그 자리에 작은 그림).
    const {rest, pictures: photos} = recentSplit(recent, isFxPhoto, state.recentAll ? RECENT_BOX_MORE : RECENT_BOX);
    const more = recentSplit(recent, isFxPhoto, RECENT_BOX).more || state.recentAll ? `<button type="button" class="ft-btn ft-box-more" data-fx-recent-more aria-expanded="${state.recentAll}">${state.recentAll ? '접기' : MORE_LABEL}</button>` : '';
    // S51-22: 머리 줄을 누르면 접기(서버 view_prefs.recent_folded, recent-fold.js).
    const shut = recentFolded('files');
    const body = shut ? '' : rest.map(r => treeFileHtml(r, 0, 'recent')).join('') + (photos.length
      ? `<div class="ft-row ft-item fx-photo-fold" style="--ft-depth:0" data-ft-parent="recent">${photoToggleHtml(photos.length, {open: state.photoOpen.has(RECENT_PHOTO_KEY), attrs: ` data-fx-photos="${RECENT_PHOTO_KEY}"`})}</div>` + fxTreePhotosHtml(photos, RECENT_PHOTO_KEY, 0, 'recent') : '');
    return ftBoxHtml({head: '최근', tail: more, collapsible: true, caret: true, open: !shut, toggleAttrs: {'data-fx-recent-fold': ''}, label: '최근 파일', attrs: {'data-fx-box': 'recent'}, body});
  }
  return '';
}
function phoneTreeHtml() {
  state.treeRows = new Map();
  let html = '';
  html += recentBoxHtml();
  html += pinBoxHtml(); // S52-41 ④: 별표 위 '고정한 폴더'
  // 묶음(별표·큰 파일): 작은 상자 하나.
  const shelves = SHELVES.map(shelf => ftFolderRowHtml({name: SHELF_NAME[shelf], count: shelf === 'starred' && state.stars !== null ? `${state.stars}개` : null, depth: 0, hasContent: false,
    icon: treeIconHtml(shelf, {className: 'ft-ico'}), className: 'fx-shelf', mainAttrs: {'data-fx-shelf': shelf}})).join('');
  html += ftBoxHtml({body: shelves, label: '모아 보기', attrs: {'data-fx-box': 'shelves'}});
  for (const source of onSources()) {
    const shut = boxShut('files', source);
    const rows = shut ? [] : boxRows({source, children: state.children, files: state.files, open: state.open, more: state.more, order: lookOrder, limit: FT_PREVIEW, isPhoto: isFxPhoto,
      waiting: key => (restFirst(key) ? phoneRestShown(key) : 0), photoAny: key => hasPhotos(key, []),
      pending: source !== PC ? key => { const m = phoneMeta(key); return !m ? 0 : m.next !== null ? phoneRestShown(key) : m.more && !m.counts && state.phoneNewApp ? 'old' : 0; } : null,
      loading: true, failed: new Set(state.childFail.keys())});
    const state0 = rootState(source, shut);
    const body = (state0 === 'wait' ? waitHtml({rows: 2}) : state0 === 'fail' ? rootFailHtml(source) : rows.length ? rows.map(r => r.type === 'folder' ? treeFolderHtml(r) : r.type === 'photos'
      ? `<div class="ft-row ft-item fx-photo-fold" style="--ft-depth:${r.depth}" data-ft-parent="${esc(r.parent)}"${r.depth ? dropIn(r.parent) : ''}>${photoToggleHtml(phonePhotoCount(r.key, r.rows.length), {open: state.photoOpen.has(r.key), attrs: ` data-fx-photos="${esc(r.key)}"`})}</div>` + fxTreePhotosHtml(r.rows, r.key, r.depth, r.parent)
      : r.type === 'pending' ? phoneMoreHtml(r.key, r.depth)
      : r.type === 'empty' ? ftEmptyRowHtml({depth: r.depth, text: emptyTextOf(r.parent), attrs: {'data-ft-parent': r.parent, 'data-fx-drop': destOf(r.parent) ? r.parent : null}})
      : r.type === 'wait' ? ftWaitRowHtml({depth: r.depth, attrs: {'data-ft-parent': r.parent}})
      : r.type === 'fail' ? subFailHtml(r.key, true, r.depth)
      : r.type === 'more'
      ? ftMoreRowHtml({rest: r.rest, depth: r.depth, attrs: {'data-fx-tmore': r.key, 'data-ft-parent': r.key}}) : treeFileHtml(r.row, r.depth, r.parent)).join('') : ftEmptyRowHtml({depth: 0, attrs: {'data-ft-parent': folderKey(source, null)}}))
      + (shut || state0 !== 'ok' ? '' : trashRowHtml(source));
    // UI-폴더줄크기(S69-99): 저장소 맨 위로 들어가기(전의 상자 머리 위 두 손가락 벌리기)는 상자 머리 ⋯ 첫 줄 [이 폴더로 들어가기].
    const boxMore = ftMoreButtonHtml({attrs: {'data-fx-boxmenu': source}, label: `${SOURCE_NAME[source]} 메뉴`});
    html += ftBoxHtml({head: `${treeIconHtml(source, {className: 'ft-box-ico'})}<span>${esc(SOURCE_NAME[source])}</span>`, collapsible: true, open: !shut, tail: `<span class="fx-box-tail">${boxMore}</span>`,
      toggleAttrs: {'data-fx-box-tog': source}, attrs: {'data-fx-box': source}, label: SOURCE_NAME[source], body});
  }
  return html + pcOffRowHtml();
}
// ⋯ [이 폴더로 들어가기] → 그 폴더만(폴더 목록 화면). 돌아올 자리(화면 위치)를 기억해 두고, [‹]·뒤로 키는 한 단계 위가 아니라 나무로.
function focusTreeFolder(key) {
  if (!treePane() || !key || key === 'recent' || key === 'shelves') return;
  const [source, ...rest] = key.split(':'), id = rest.join(':') || null;
  state.treeBack = {y: window.scrollY, key};
  state.open.add(key);
  // S51-24 ④: 그 줄 자리에서 상자 머리로 올라오는 0.2초(folder-focus-motion.js). 그 폴더만은 화면 맨 위부터.
  const from = topOf(root?.querySelector(`[data-fx-fold="${CSS.escape(key)}"]`) || root?.querySelector(`[data-fx-box="${CSS.escape(source)}"]`));
  const done = goFolder(source, id);
  window.scrollTo({top: 0, behavior: 'instant'});
  riseFromRow(from, inPane(state.panes[0], '.ft-focus'));
  return done;
}
// LIB-최근폴더로가기(S61-12, 요청함 V28 11/13 04:40 명진 ㅇ): '최근' 상자 파일 줄 ⋯·우클릭 맨 위 [폴더로 가기] = 그 파일이 든 폴더로 들어가 그 줄을 잠깐 강조.
// 폰 나무 = 두 손가락 '그 폴더만'과 같은 길(뒤로·[‹] = 들어오기 전 나무 자리), PC = 지금 칸에 그 폴더 열기(뒤로 = 앞 화면, 폴더 열기와 같은 기록).
// 사진이면 그 폴더의 [사진 n]을 펴고 그 칸을 강조한다. 줄 그냥 누르기(미리보기)는 그대로.
async function gotoFolder(r) {
  if (!r || r.is_folder) return;
  const key = rowKey(r), parent = r.parent_id || null;
  await (treePane() ? focusTreeFolder(folderKey(r.source, parent)) : goFolder(r.source, parent));
  const p = P(), find = () => inPane(p, `[data-photo-tile="${CSS.escape(key)}"]`) || inPane(p, `[data-fx-row="${CSS.escape(key)}"]`);
  let el = find();
  if (!el && isFxPhoto(r)) {
    const fold = inPane(p, '[data-fx-photos][aria-expanded="false"]');
    if (fold) { state.photoOpen.add(fold.dataset.fxPhotos); paintLists(); el = find(); }
  }
  // 큰 폴더라 아직 받은 줄 뒤에 있으면: 그 줄만 받은 줄 끝에 먼저 보인다(그 자리까지 다 받지 않는다).
  const fk = folderKey(r.source, parent);
  if (!el && p.paged && paneShows(p, fk) && !r.is_folder) {
    if (!state.extras.has(fk)) state.extras.set(fk, new Map());
    state.extras.get(fk).set(r.item_id, r);
    p.rows = rowsOf(cloudViewOf(fk, p.paged), fk);
    paintLists(); el = find();
  }
  flashRow(el, {cls: 'fx-flash'});
}
// S51-24 FILES-핀치돌아오기(요청함 11/06 20:27): 폰 '그 폴더만'(칸 0 목록)에서 나무로 돌아올 자리 한 곳.
// 두 손가락으로 들어왔으면 그때 화면 위치(treeBack), 다른 길(두 칸 → 한 칸·새로고침·⋯ 등)로 들어왔으면 그 폴더 줄 자리.
// 그 폴더까지의 위 폴더는 loadList가 나무에서 펼쳐 두고(state.open), goFolder가 그 폴더도 펼쳐 둔다.
function treeSpot() {
  const back = state.treeBack, w = state.panes[0].where; state.treeBack = null;
  if (back) return back;
  return w?.source && !w.shelf ? {y: null, key: folderKey(w.source, w.parent)} : null;
}
// from: '그 폴더만' 상자 머리가 있던 화면 위치(있으면 그 줄이 거기서 제자리로 내려오는 0.2초, S51-24 ④).
function restoreTreeSpot(back, from = null) {
  if (!back) return;
  requestAnimationFrame(() => {
    const [source] = back.key.split(':');
    const row = root?.querySelector(`[data-fx-fold="${CSS.escape(back.key)}"]`) || root?.querySelector(`[data-fx-box="${CSS.escape(source)}"]`);
    settleGestureAreas();
    if (typeof back.y === 'number') window.scrollTo({top: back.y, behavior: 'instant'});
    else row?.scrollIntoView({block: 'center', behavior: 'instant'});
    row?.querySelector('.ft-main, .ft-box-toggle')?.focus({preventScroll: true});
    sinkToRow(from, row, root?.querySelectorAll('[data-fx-tree] .ft-box'));
  });
}
const focusHeadTop = () => topOf(inPane(state.panes[0], '.ft-focus-head'));
// [‹]: 나무로(뒤로가기 자리도 닫는다).
function backToTree() {
  const back = treeSpot(), from = focusHeadTop();
  toTree({release: true});
  restoreTreeSpot(back, from);
}
// S51-22 ⋯(요청함 11/06 19:51): 화면·펼친 자리·스크롤은 그대로, 그 줄 하나의 메뉴(예전 고르기 줄에 있던 기능 그대로 — files-tree-menu.mjs).
// 폰 나무 저장소 상자 머리 ⋯: [이 폴더로 들어가기] = 그 저장소 맨 위 목록(돌아올 나무 자리 기억, focusTreeFolder).
function boxMenu(b) {
  const source = b.dataset.fxBoxmenu;
  if (!source || !SOURCE_NAME[source]) return;
  openRowMenu(b, {key: 'box:' + source, label: SOURCE_NAME[source], items: [{id: 'only', label: FOLDER_ENTER_LABEL}], run: id => { if (id === 'only') focusTreeFolder(folderKey(source, null)); }});
}
// 같은 부모 안 폴더 순서(위로·아래로): 나무가 그리는 순서(lookOrder) 그대로.
const treeSibs = (source, parentKey) => lookOrder(source, state.children.get(parentKey) || []).map(x => x.item_id);
function treeMenu(b, at = null) {
  const key = b.dataset.fxTmenu ?? b.dataset.fxRmenu, inKey = (b.dataset.fxTin ?? b.dataset.fxRin) || '', r = state.treeRows.get(key);
  if (!r) return;
  const sib = r.is_folder && SOURCES.includes(r.source) ? treeSibs(r.source, inKey) : [];
  // S70-30: 고를 수 있는 나무 줄(한 칸 화면의 나무 — 꾹 누르기·Ctrl+클릭으로 고르는 그 줄)이면 [선택] = 그 줄을 고른 채 고르기 막대.
  const pick = treePickKey(b.closest('.ft-row')?.querySelector('[data-fx-tog], [data-fx-tfile], .ft-main[data-fx-go]'));
  const items = treeMenuItems(r, {phoneWrite: phoneWrite(), pcWrite: pcWrite(), pcEdit: pcEdit(), copyPath: canCopyPath(), sibIndex: sib.indexOf(r.item_id), sibCount: sib.length, pinned: pinState(r), goto: inKey === 'recent', select: !!pick, detail: true, direct: menuDirect(), share: canShare()});
  openRowMenu(b, {key, label: r.name, info: rowInfo(r), items, at, note: r.source === PC && !pcWrite() ? PC_READONLY_TEXT : '', run: id => { if (id === 'select') { holdPickRow(pick); return; } if (!offStop(items, id)) treeAct(id, r, inKey, liveMenuButton(key, b)); }});
}
// S53-10 메뉴 모양 통일: 흐린 항목(off — 지금은 지울 수 없는 줄의 [휴지통])을 누르면 지우지 않고 이유·할 일 한 줄만.
function offText(code) {
  if (code === 'pc') return pcWrite() ? PC_WRITE_LATER_TEXT : PC_READONLY_TEXT;
  if (code === 'ph') return phoneOn() && phone.state.all ? PHONE_OLD_APP_TEXT : phoneWriteText('permission');
  if (code === 'drive') return '드라이브는 휴지통으로 보내지 않아요. 드라이브를 열고 안의 파일·폴더를 선택해 보내 주세요';
  return '';
}
function offStop(items, id) {
  const code = (items || []).find(x => x.id === id)?.off;
  if (!code) return false;
  notify(offText(code) || '지금은 할 수 없어요', {record: false});
  return true;
}
// [경로 복사](S52-43 ③): 클립보드에 위치 글자만(내 PC는 실제 경로 — 그 PC 화면 안에서만, 서버·로그로 가지 않음).
const canCopyPath = () => typeof navigator.clipboard?.writeText === 'function';
async function copyPath(r) {
  const text = pathCopyText(r, pathText(r.source, r.folder_path));
  try { await navigator.clipboard.writeText(text); notify('경로를 복사했어요', {record: false}); }
  catch { notify('경로를 복사하지 못했어요', {error: true, record: false}); }
}
// 메뉴가 열린 동안 나무가 다시 그려졌으면 같은 줄의 새 ⋯를 묻는 창의 자리로 쓴다.
const liveMenuButton = (key, b) => (b?.isConnected ? b : root?.querySelector(`[data-fx-tmenu="${CSS.escape(key)}"]`) || root?.querySelector(`[data-fx-rmenu="${CSS.escape(key)}"]`) || b);
// UI-PC줄⋯없앰(S73-137, 기준표 C11): 마우스 기기는 나무 줄 ⋯를 그리지 않는다 — 줄 자체(.ft-row)가 그 메뉴의 자리(우클릭·Shift+F10·메뉴 키).
// 줄에는 ⋯와 같은 열쇠(data-fx-rmenu = 그 줄, data-fx-rin = 부모)를 늘 둔다(누르기 처리는 단추만 보므로 줄 div의 이 표시는 누르기에 닿지 않는다).
const rowMenuAttrs = (key, parent) => (key ? {'data-fx-rmenu': key, 'data-fx-rin': parent || ''} : {});
async function treeAct(id, r, inKey, anchor) {
  const key = rowKey(r), here = {source: r.source, parent: r.item_id};
  if (id === 'open') { openFile(r); return; }
  if (id === 'goto') { await gotoFolder(r); return; }
  // S70-72: PC 넓은 폭 상세 칸에서 옮겨 온 동작(상세 칸의 [열기]·[이 PC에서 열기]·[탐색기에서 위치]·[받기]·[공유]와 같은 함수).
  if (id === 'ext' || id === 'pcopen') { await openCloud(r); return; }
  if (id === 'reveal') { if (r.source === PC) await pcOpen(r, {reveal: true}); return; }
  if (id === 'save') { await download(r); return; }
  if (id === 'share') { await download(r, {share: true}); return; }
  // '그 폴더만'(S51-24) 안 하위 폴더의 ⋯ '이 폴더만' = 한 단계 더 안으로(같은 상자 모양).
  // S69-68: 줄 누르기가 그 자리 펼치기가 되어 '그 폴더만' 안 한 단계 들어가기는 이 메뉴 길 — 뒤로가기·[‹]가 한 단계 위로 오도록 내려온 길(down)에 적는다.
  if (id === 'only') { if (treePane()) focusTreeFolder(key); else goFolder(r.source, r.item_id, P(), {down: focusBox(P())}); return; }
  if (id === 'mkdir') { await makeFolder(anchor, here); return; }
  if (id === 'upload') { const inp = $('[data-fx-file]'); if (inp) { state.upTo = here; inp.value = ''; inp.click(); } return; }
  if (id === 'tolib') { await sendToLibrary([r]); return; }
  if (id === 'libview') { openLibraryDoc(r.library_doc_id); return; }
  if (id === 'copy' || id === 'tocloud') { openDest('copy', [r]); return; }
  if (id === 'move') { openDest('move', [r]); return; }
  if (id === 'rename') { await renameRow(r, anchor); void loadRecent(); return; }
  if (id === 'color') { state.lookRow = r; lookMode.begin('x', anchor, lookMenu); return; }
  if (id === 'up' || id === 'down') { lookSave(() => folderLook.step(rt(), r.source, treeSibs(r.source, inKey), r.item_id, id === 'up' ? -1 : 1), '폴더 순서를 저장하지 못했어요.'); return; }
  if (id === 'star' || id === 'unstar') { await starRows([r]); return; }
  if (id === 'pin' || id === 'unpin') { pinToggle(r); return; }
  if (id === 'path') { await copyPath(r); return; }
  if (id === 'trash') { await trashRows([r], anchor); void loadRecent(); }
}
// ---------- S51-20 FILES-폰보기끌기 ①: 목록 보기 크기(목록 → 격자 → 큰 격자) + 사진 작은 그림 ----------
// 보기는 서버 view_prefs.files_look(이 기기 칸 · 이 폭 종류, files-look-model.mjs). 한 줄 칸 수는 폭이 정한다(폰·두 칸의 칸 3·2, 폴드·PC 한 칸 4·3).
// 찾는 중(위치 칸이 있는 목록)은 늘 목록. 작은 그림은 사진 파일만, 화면에 들어온 칸만 받는다(Edge cloud-files thumb small · 이 폰은 앱 다리).
// 받은 그림은 이 탭 메모리(blob:)에만 두고 화면을 떠나면 놓는다. 기기 저장 없음.
const lookLay = () => lookLayout({narrow: PHONE.matches, wide: WIDE.matches});
const lookNow = () => lookOf(viewPrefs.getFilesLook?.(DEVICE), lookLay());
const roomy = () => !PHONE.matches && !two();
function setLook(next) {
  if (!next || next === lookNow()) return;
  viewPrefs.setFilesLook?.(DEVICE, lookValue(viewPrefs.getFilesLook?.(DEVICE), lookLay(), next));
  paintLists();
}
const THUMB_KEEP = 400, THUMB_AT_ONCE = 4;
const thumbs = new Map(), thumbWait = new Set();
let thumbQueue = [], thumbBusy = 0;
const thumbKey = r => rowKey(r) + '|' + (r.modified_at || '');
function dropThumbs() {
  for (const v of thumbs.values()) if (v.url) URL.revokeObjectURL(v.url);
  thumbs.clear(); thumbWait.clear(); thumbQueue = [];
}
async function smallThumb(r) {
  if (r.source === PH) return phone.thumb(r.item_id, false);
  if (r.source === PC) throw new Error('pc_read');
  return bytes({action: 'thumb', source: r.source, id: r.item_id, size: 'small'});
}
function thumbShow(box, v) {
  if (v.url) { const img = document.createElement('img'); img.alt = ''; img.decoding = 'async'; slotImg(box, img, v.url); }
  else slotFailed(box, null, v.fail, {passive: true});
}
function thumbPump() {
  while (thumbBusy < THUMB_AT_ONCE && thumbQueue.length) {
    const {k, r} = thumbQueue.shift(), scope = state.scope;
    thumbBusy++;
    smallThumb(r).then(b => ({url: URL.createObjectURL(b)}), e => ({fail: codeOf(e) || 'thumb'})).then(v => {
      thumbBusy--; thumbWait.delete(k);
      if (scope !== state.scope) { if (v.url) URL.revokeObjectURL(v.url); return; }
      thumbs.set(k, v);
      while (thumbs.size > THUMB_KEEP) { const [old, ov] = thumbs.entries().next().value; thumbs.delete(old); if (ov.url) URL.revokeObjectURL(ov.url); }
      for (const box of root?.querySelectorAll(`[data-fx-thumb="${CSS.escape(k)}"]`) || []) if (!box.querySelector('img')) thumbShow(box, v);
      thumbPump();
    });
  }
}
function wantThumb(box) {
  const k = box.dataset.fxThumb, b = box.closest('[data-fx-row]'), i = paneOfEl(box);
  // LIB-사진숨김: 폰 나무의 [사진 n] 작은 그림 칸은 나무 줄(state.treeRows)에서 찾는다.
  const t = !b ? box.closest('[data-fx-tfile]') : null;
  if (!k || (!b && !t) || (b && i < 0) || thumbs.has(k) || box.querySelector('img')) return;
  if (thumbWait.has(k)) { thumbQueue.find(q => q.k === k)?.boxes.add(box); return; }
  const r = t ? state.treeRows.get(t.dataset.fxTfile) : rowByKey(b.dataset.fxRow, state.panes[i]);
  if (!r) return;
  thumbWait.add(k); thumbQueue.push({k, r, boxes: new Set([box])}); thumbPump();
}
// 빠르게 지나간 칸은 받기 전이면 줄에서 뺀다(큰 폴더를 쭉 내리면 지나온 수백 장을 다 받은 뒤에야 지금 보는 칸 차례가 왔다). 다시 보이면 다시 줄을 선다.
function dropThumb(box) {
  const at = thumbQueue.findIndex(q => q.k === box.dataset.fxThumb);
  if (at < 0) return;
  thumbQueue[at].boxes.delete(box);
  if (!thumbQueue[at].boxes.size) { thumbWait.delete(thumbQueue[at].k); thumbQueue.splice(at, 1); }
}
// 다시 그려 없어진 칸(다른 폴더로 감·정렬 바꿈)은 줄에서 뺀다. 지켜보던 관찰기를 끊으면 '화면에서 나감'을 못 받아, 앞 폴더의 그림을 다 받은 뒤에야 지금 폴더 차례가 왔다.
function dropGoneThumbs() {
  thumbQueue = thumbQueue.filter(q => {
    for (const box of q.boxes) if (!box.isConnected) q.boxes.delete(box);
    if (!q.boxes.size) thumbWait.delete(q.k);
    return q.boxes.size > 0;
  });
}
// added = 이어 받아 붙인 줄의 칸만(앞서 지켜보던 수천 칸은 그대로 두고 새 칸만 더한다).
function mountThumbs(list, added = null) {
  if (!added) { list._fxIo?.disconnect(); list._fxIo = null; dropGoneThumbs(); }
  const boxes = added || list.querySelectorAll('[data-fx-thumb]');
  if (!boxes.length) return;
  const io = added && list._fxIo ? list._fxIo : typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) wantThumb(e.target); else dropThumb(e.target); }, nearOptions('240px')) : null;
  list._fxIo = io;
  for (const box of boxes) {
    slotBox(box);
    const v = thumbs.get(box.dataset.fxThumb);
    if (v) thumbShow(box, v); else if (io) io.observe(box); else wantThumb(box);
  }
}
const thumbHtml = (r, cls) => `<span class="${cls} fx-th" data-kind="image" data-fx-thumb="${esc(thumbKey(r))}" aria-hidden="true"></span>`;
const wantsThumb = r => r.source !== PC && thumbWanted(kindOf(r), r.is_folder);
// ---------- LIB-사진숨김(S60-10, 명진 결정 11/12, 시안 photo-hide-thumbs.html ⑤) ----------
// 폴더 안을 보이는 곳(목록 칸 목록·격자·'그 폴더만', 펼친 하위 폴더, 폰 나무)에서 사진(공용 판정 kindOf === 'image')은 줄에서 빼고
// 그 폴더 맨 아래 [사진 n] 하나. 누르면 그 자리에 작은 그림 칸(같은 줄 단추·같은 data-* — 누르기 = 미리보기, 꾹 누르기·우클릭·⋯ = 지금 메뉴).
// LIB-사진숨김나머지(S61-1, 명진 결정 11/13 "모두 숨김"): '최근' 상자·묶음(별표·큰 파일)·찾기 결과도 같은 규칙 — 목록 맨 아래 [사진 n] 하나.
// 찾기는 종류 거르기에서 '사진'을 고른 때만 사진을 줄로 보인다(사진만 보려고 고른 것). 펼친 곳(state.photoOpen)은 화면 메모리만이고 [파일]을 떠나면 비운다(늘 숨김으로 시작).
const isFxPhoto = r => !r.is_folder && kindOf(r) === 'image';
const fxSplit = rows => ({rest: rows.filter(r => !isFxPhoto(r)), photos: rows.filter(isFxPhoto)});
// 펼침 열쇠: 펼친 하위 폴더면 그 폴더, 찾기면 'find:', 묶음이면 'shelf:별표' 같은 이름, 아니면 연 폴더.
const fxPhotoKey = (p, xof) => xof || (p.query ? 'find:' : p.where?.shelf ? 'shelf:' + p.where.shelf : p.where ? folderKey(p.where.source, p.where.parent) : '');
const RECENT_PHOTO_KEY = 'recent:';
// UI-펼친폴더안놓기전체(S60-13): 펼친 폴더 묶음 안 줄이 아닌 것([사진 n]·작은 그림·빈 폴더/기다림 줄·폰 나무 파일 줄)도 그 폴더로 놓는 자리.
// 판정은 공용 규칙 하나(drop-open-folder.mjs — 가장 가까운 묶음 = 그 폴더)이고 [파일]의 묶음 표시는 data-fx-drop(그 폴더 키)이다. 받을 수 없는 곳(옛 바구니 문 내 PC 등)은 붙이지 않는다.
const dropIn = key => (key && destOf(key) ? ` data-fx-drop="${esc(key)}"` : '');
function fxPhotoToggle(key, n, depth = 0, xof = '', sid = NAME_SID) {
  return `<div class="fx-photo-fold" role="listitem" style="--fx-xdepth:${depth};--ft-depth:${depth}"${dropIn(xof)}>${photoToggleHtml(phonePhotoCount(key, n, sid), {open: state.photoOpen.has(key), attrs: ` data-fx-photos="${esc(key)}"`})}</div>`;
}
// 그 폴더에 사진이 있는가(이어 받는 폴더는 아직 안 받은 사진도 — [사진 n]은 처음부터 전체 수로).
const hasPhotos = (key, photos, sid) => photos.length > 0 || (phoneMeta(key, sid)?.cloud ? phoneMeta(key, sid).counts.images > 0 : false);
// 목록 칸: 펼치면 작은 격자(격자 보기 칸과 같은 cellHtml — 그림 칸이 곧 작은 그림).
function fxPhotoGridHtml(p, photos, key, depth, xof) {
  if (!state.photoOpen.has(key)) return '';
  for (const r of photos) if (depth) p.inline.set(rowKey(r), r);
  return `<div class="fx-rows fx-grid fx-photo-grid" role="list" aria-label="사진" style="--fx-xdepth:${depth}"${dropIn(xof)}>${photos.map(r => cellHtml(p, r, {xof})).join('')}</div>`;
}
// 폰 나무·'그 폴더만': 작은 그림 칸 = 그림 단추(누르기 = 미리보기) + 그 줄 ⋯(지금 메뉴).
function fxTreePhotosHtml(photos, key, depth, parent, {focus = null} = {}) {
  if (!state.photoOpen.has(key)) return '';
  return `<div class="photo-fold-tiles fx-tphotos" role="group" aria-label="사진" style="--ft-depth:${depth}" data-ft-parent="${esc(parent)}"${depth ? dropIn(parent) : ''}>${photoTileCells(photos, parent, focus)}</div>`;
}
function photoTileCells(photos, parent, focus = null) {
  return photos.map(r => {
    const k = rowKey(r);
    state.treeRows.set(k, r);
    const press = focus ? ` data-fx-row="${esc(k)}" aria-selected="${focus.sel === k || focus.picked.has(k)}"` : ` data-fx-tfile="${esc(k)}"`;
    return `<div class="photo-fold-tile fx-tphoto" data-photo-tile="${esc(k)}"><button type="button" class="icon-btn photo-fold-thumb"${press} aria-label="${esc(r.name)} 보기" title="${esc(r.name)}">${thumbHtml(r, 'fx-tphoto-pic')}</button>`
      + ftMoreButtonHtml({attrs: {'data-fx-tmenu': k, 'data-fx-tin': parent}, label: `${r.name} 메뉴`}) + '</div>';
  }).join('');
}
// 격자 칸 하나: 줄과 같은 단추·같은 data-*(누르기·꾹 누르기·끌기·놓기 길 그대로), 그림은 사진 = 작은 그림, 폴더 = 큰 폴더, 그 밖 = 종류 글자.
function cellHtml(p, r, {open = null, xof = ''} = {}) {
  const key = rowKey(r), sel = p.sel === key || p.picked.has(key), kind = kindOf(r);
  const picked = p.picked.has(key) ? ' fx-picked' : '', cut = state.clip?.keys.includes(key) ? ' fx-cut' : '';
  const local = r.source === PC && !pcWrite(); // 옛 바구니 문(보기·열기만)이면 내 PC 줄은 끌기·놓기 없음
  const drag = PHONE.matches || TOUCH.matches || local ? '' : ' draggable="true"', drop = r.is_folder && !local ? ` data-fx-drop="${esc(folderKey(r.source, r.item_id))}"` : '';
  const fc = r.is_folder ? folderLook.color(r.source, r.item_id) : '';
  const pic = wantsThumb(r) ? thumbHtml(r, 'fx-cell-pic')
    : r.is_folder ? `<span class="fx-cell-pic fx-cell-fold fl-ico" data-kind="folder"${fc ? ` data-fc="${fc}"` : ''} aria-hidden="true">${folderShapeHtml(open ? 'open' : 'closed')}</span>`
      : `<span class="fx-cell-pic fx-cell-ic" data-kind="${kind}" aria-hidden="true">${kindIco(r)}</span>`;
  const star = r.starred ? STAR_ICO : '';
  const sub = r.is_folder ? countOf(r.source, r.item_id) : sizeText(r.size_bytes);
  return `<button type="button" class="fx-row fx-cell${r.is_folder ? ' fx-folder' : ''}${picked}${cut}" data-fx-row="${esc(key)}" aria-selected="${sel}"${xAttrs(r, open, xof)}${drag}${drop} title="${esc([r.name, sub].filter(Boolean).join(' · '))}">`
    + `${pic}<span class="fx-nm"><span class="fx-name">${esc(r.name)}</span>${star}</span></button>`;
}
function rowHtml(p, r, {withPath = false, depth = 0, open = null, xof = ''} = {}) {
  const key = rowKey(r), sel = p.sel === key || p.picked.has(key), kind = kindOf(r);
  const picked = p.picked.has(key) ? ' fx-picked' : '', cut = state.clip?.keys.includes(key) ? ' fx-cut' : '';
  const local = r.source === PC && !pcWrite(); // 옛 바구니 문(보기·열기만)이면 내 PC 줄은 끌기·놓기 없음
  // OPS-빠진일2차 1: 펼친 폴더 안 파일 줄에 놓으면 그 폴더로(LIB-펼친폴더안놓기와 같은 규칙).
  const drag = PHONE.matches || TOUCH.matches || local ? '' : ' draggable="true"', drop = !local && (r.is_folder || xof) ? ` data-fx-drop="${esc(r.is_folder ? folderKey(r.source, r.item_id) : xof)}"` : '';
  const tags = [r.library_doc_id ? '업무 자료' : '', r.match_in === 'text' ? '글자 맞음' : ''].filter(Boolean).join(' · ');
  const tag = tags ? `<span class="fx-tag">${tags}</span>` : '';
  const star = r.starred ? STAR_ICO : '';
  const where = withPath ? pathText(r.source, r.folder_path) : '';
  const size = r.is_folder ? countOf(r.source, r.item_id) : sizeText(r.size_bytes);
  const day = dayText(r.modified_at);
  return `<button type="button" class="fx-row${r.is_folder ? ' fx-folder' : ''}${depth ? ' fx-xin' : ''}${picked}${cut}" data-fx-row="${esc(key)}" aria-selected="${sel}"${xAttrs(r, open, xof)}${depth ? ` style="--fx-xdepth:${depth}"` : ''}${drag}${drop}>`
    + (wantsThumb(r) ? thumbHtml(r, 'fx-ico')
      : r.is_folder
        ? `<span class="fx-ico fl-ico" data-kind="${kind}"${folderLook.color(r.source, r.item_id) ? ` data-fc="${folderLook.color(r.source, r.item_id)}"` : ''} aria-hidden="true">${folderShapeHtml(open ? 'open' : 'closed')}</span>`
        : `<span class="fx-ico" data-kind="${kind}" aria-hidden="true">${kindIco(r)}</span>`)
    + `<span class="fx-nm">${withPath ? `<span class="fx-dot" data-src="${esc(r.source)}" title="${esc(SOURCE_NAME[r.source] || '')}" aria-label="${esc(SOURCE_NAME[r.source] || '')}"></span>` : ''}<span class="fx-name">${esc(r.name)}</span>${star}${tag}</span>`
    + (withPath ? `<span class="fx-path">${esc(where)}</span>` : '')
    + `<span class="fx-day">${esc(day)}</span><span class="fx-size">${esc(size)}</span><span class="fx-kind">${esc(kindLabel(r))}</span>`
    + `<span class="fx-sub">${esc([withPath ? where : day, size].filter(Boolean).join(' · '))}</span></button>`;
}
// S49-4 FILES-칸폭: 폴더 나무 | 목록 경계(split_ratio.files)와 표 머리 칸(col_widths.files)을 끌어 조절 — 둘 다 서버에 기억.
// 나무 | 목록 경계는 나무가 보이는 동안만(폰·폴드 두 칸은 나무 칸이 없다).
// S51-33 UI-칸너비끌기(요청함 11/06 22:33): 머리줄 칸 사이 금(이름|위치|바뀐 날|크기|종류)을 끌면 금 왼쪽 칸 너비가 바뀐다 — 이름 칸 포함.
// 폰·폴드 펼침·PC 따로 기억(col-resize.js). 폴더 목록·큰 파일·별표·찾기 결과·두 칸 각 칸이 같은 머리줄(fileHeadHtml) 하나를 쓴다.
const COL_VARS = {name: '--fx-w-name', path: '--fx-w-path', day: '--fx-w-day', size: '--fx-w-size', kind: '--fx-w-kind'};
const COL_CELL = {name: '.fx-nm', path: '.fx-path', day: '.fx-day', size: '.fx-size', kind: '.fx-kind'};
// 칸 안 글자 길이: 이름 칸은 점·이름·별·꼬리표를 더한 길이(이름은 잘려 있어 scrollWidth로 잰다).
const cellFit = el => el.matches('.fx-nm')
  ? [...el.children].reduce((w, c, i) => w + (i ? 6 : 0) + (c.classList.contains('fx-name') ? c.scrollWidth : c.getBoundingClientRect().width), 0)
  : el.scrollWidth;
// UI-머리눌러정렬: 머리 칸 = 공용 head-sort.mjs headCellHtml(누르면 그 칸 정렬, 다시 누르면 반대, ▲/▼·aria-sort). 너비 손잡이는 버튼 밖이라 끌어도 정렬되지 않는다.
const HEAD_COLS = [['name', 'name'], ['path', 'path'], ['modified', 'day'], ['size', 'size'], ['kind', '']];
const fileHeadHtml = (withPath, p) => `<div class="fx-head${withPath ? ' fx-with-path' : ''}" role="row" aria-label="정렬 머리"><span aria-hidden="true"></span>`
  + HEAD_COLS.filter(([key]) => withPath || key !== 'path').map(([key, grip]) => headCellHtml({key, label: SORT_NAME[key], cur: p ? curSort(p) : null, extra: grip ? gripHtml(grip, SORT_NAME[key]) : ''})).join('') + '</div>';
function mountWidths(list) {
  const cols = $('[data-fx-cols]');
  if (cols) {
    mountSplitResize({container: cols, name: 'files', label: '폴더와 목록 칸 폭 조절', columns: [
      {el: () => $('[data-fx-tree]'), varName: '--ds-split-files-tree', minVar: '--ds-split-files-tree-min', minFallback: 160, share: 22},
      {el: () => $('[data-fx-main]'), varName: '--ds-split-files-main', minVar: '--ds-split-files-main-min', minFallback: 440, share: 78},
    ], query: SPLIT_QUERY, active: () => !PHONE.matches && !(two() && (!WIDE.matches || treeShut()))});
  }
  mountColResize({host: list, name: 'files', vars: COL_VARS,
    fit: key => Math.ceil(Math.max(0, ...[...list.querySelectorAll(`.fx-rows:not(.fx-grid) .fx-row ${COL_CELL[key]}`)].map(cellFit))) });
}
const MANY_ROWS = 300;
const scanningNow = () => state.syncing || SOURCES.some(x => state.status?.[x]?.scanning);
function paintList(p) { const v = keepFxMenus(() => paintListNow(p)); watchPhoneMore(); return v; }
// FILES-기억목록: 새로 읽기에 실패했을 때 기억한 목록 위 한 줄(목록은 그대로). [다시] = 지금 칸 다시 읽기(data-fx-retry).
const STALE_TEXT = '새로 불러오지 못해 전에 본 목록을 보여요';
const capHtml = p => (p.loaded && !p.query && p.where?.source && !p.where.shelf && listCapped.has(listKey(p.where.source, p.where.parent)) ? `<p class="fx-stale" role="status" data-fx-capped>${esc(LIST_CAP_TEXT)}</p>` : '');
const staleHtml = p => capHtml(p) + (p.stale && p.loaded && !p.failed ? `<p class="fx-stale" role="status" data-fx-stale>${esc(STALE_TEXT)} <button type="button" class="mini" data-fx-retry>다시</button></p>` : '');
function paintListNow(p) {
  const list = inPane(p, '[data-fx-list]');
  if (!list) return;
  const drawn = list.fxHtml; list.fxHtml = '';
  mountWidths(list);
  if (state.statusFailed && !state.status) { patchHtml(list, failHtml({retry: 'data-fx-retry', text: errorText(state.statusFailed), reason: state.statusWhy})); return; }
  if (nothingOn()) { patchHtml(list, emptyHtml(SOURCES_OFF_TEXT)); delete list.dataset.fxMode; return; }
  if (p.query) {
    if (p.findFailed) { patchHtml(list, failHtml({retry: 'data-fx-retry', text: errorText(p.findFailed), reason: p.findWhy})); return; }
    if (!p.found) { patchHtml(list, waitHtml({rows: 4})); return; }
    const found = p.findSorted ? sortRows(foundShown(p), p.sort, p.dir) : foundShown(p);
    // LIB-사진숨김나머지: 찾은 사진도 줄에서 빼고 맨 아래 [사진 n](개수 그대로). 종류 거르기 '사진'이면 줄로 보인다.
    const {rest, photos} = p.ff?.kind === 'image' ? {rest: found, photos: []} : fxSplit(found), pk = fxPhotoKey(p, '');
    const foundRows = rest.map(r => rowHtml(p, r, {withPath: true})).join('') + (photos.length ? fxPhotoToggle(pk, photos.length) + fxPhotoGridHtml(p, photos, pk, 0, '') : '');
    patchHtml(list, findBarHtml(p) + (found.length ? `${fileHeadHtml(true, p)}<div class="fx-rows fx-with-path" role="list">${foundRows}</div>` : emptyHtml(p.found.length ? '거른 뒤 남은 것 없음' : '찾은 것 없음')));
    list.dataset.fxMode = 'find'; delete list.dataset.fxLook;
    mountThumbs(list);
    return;
  }
  const w = p.where;
  p.inline = new Map();
  if (focusBox(p)) { paintFocus(p, list, drawn); return; }
  delete list.dataset.fxFocus;
  // 폰 첫 화면(나무)은 목록 칸을 보이지 않으므로 빈 칸(회색 줄을 숨겨 두지 않음).
  if (!w) { patchHtml(list, state.status && !anyLinked() ? emptyHtml('연결된 클라우드 없음') : treePane() ? '' : waitHtml({rows: 4})); return; }
  if (p.failed) { patchHtml(list, failHtml({retry: 'data-fx-retry', text: errorText(p.failed), reason: p.failedWhy})); return; }
  if (!p.loaded) { patchHtml(list, waitHtml({rows: 4})); return; }
  const rows = shown(p);
  list.dataset.fxMode = w.shelf || 'folder';
  // 불러오는 동안(처음 목록 맞추는 중 포함)에는 '별표 없음'·'빈 폴더'를 보이지 않는다. 다 읽은 뒤에만.
  if (!rows.length && scanningNow()) { patchHtml(list, waitHtml({rows: 4})); return; }
  if (!rows.length) { patchHtml(list, emptyHtml(w.shelf ? `${SHELF_NAME[w.shelf]} 없음` : emptyTextOf(folderKey(w.source, w.parent)))); return; }
  const look = lookNow(), cols = lookCols(look, roomy()), note = staleHtml(p);
  list.dataset.fxLook = look;
  // S52-44 ⑤: 수천 개 폴더도 끊김 없이 — 줄이 많으면 화면 밖 줄은 브라우저가 그리지 않는다(content-visibility, 줄·단추·키·끌기는 그대로).
  list.toggleAttribute('data-fx-many', rows.length > MANY_ROWS);
  if (cols) {
    patchHtml(list, note + `<div class="fx-rows fx-grid" role="list" data-fx-cols="${cols}" style="--fx-cols:${cols}">${xGridHtml(p, rows, cols)}</div>`);
    mountThumbs(list);
    return;
  }
  patchHtml(list, note + fileHeadHtml(!!w.shelf, p)
    + `<div class="fx-rows${w.shelf ? ' fx-with-path' : ''}" role="list">${xListHtml(p, rows, {withPath: !!w.shelf})}</div>`);
  mountThumbs(list);
}
// ---------- S51-24 FOLDER-그폴더만같은모양: 폰 '그 폴더만' = 나무와 같은 상자·같은 줄(시안 folder-focus-continuity.html ②) ----------
// 상자 맨 위 작은 회색 위치 줄(‹ + 저장소 › 위 폴더 ›, 누르면 그 단계), 머리 = 열린 폴더 그림 + 굵은 이름 + '폴더 n · 파일 m', 안 줄은 나무 줄 그대로(⋯ = 그 자리 메뉴).
// 줄을 누르는 동작·고르기·끌기는 목록과 같다(누르는 단추가 data-fx-row). 격자 보기면 상자 안이 격자. 돌아가기 글자는 없다(‹·뒤로 키·위치 줄).
const focusBox = p => solo() && p === state.panes[0] && p.pane === 'list' && !p.query && !!p.where?.source && !p.where.shelf;
// 아직 서버 목록을 받기 전이면 나무가 읽어 둔 그 폴더 안(state.children·state.files)으로 바로 그린다(벌리는 순간 같은 줄이 이어지게).
function focusRows(p) {
  if (p.loaded) return shown(p);
  const k = folderKey(p.where.source, p.where.parent), kids = state.children.get(k), files = state.files.get(k);
  return kids && files ? shown({...p, rows: [...kids, ...files]}) : null;
}
// 위 단계(맨 위부터 지금 폴더까지): 받은 위치(p.trail), 아직이면 나무가 읽어 둔 폴더들로 거슬러 올라간다.
function focusTrail(p) {
  const {source, parent} = p.where;
  if (p.loaded || !parent) return {names: trailNames(source, p.trail), ids: [null, ...trailIds(p.trail)]};
  const up = []; let cur = parent;
  for (let guard = 0; cur && guard < 40; guard++) {
    let hit = null;
    for (const [k, list] of state.children) if (k.startsWith(source + ':') && (hit = list.find(x => x.item_id === cur))) break;
    if (!hit) break;
    up.unshift(hit); cur = hit.parent_id || null;
  }
  return {names: [SOURCE_NAME[source] || '', ...up.map(x => x.name)], ids: [null, ...up.map(x => x.item_id)]};
}
function focusFileHtml(p, r, parent, depth = 0) {
  const key = rowKey(r), sel = p.sel === key || p.picked.has(key), kind = kindOf(r);
  const cls = ['ft-btn', 'ft-main', p.picked.has(key) ? 'fx-picked' : '', state.clip?.keys.includes(key) ? 'fx-cut' : ''].filter(Boolean).join(' ');
  state.treeRows.set(key, r);
  return `<div class="ft-row ft-item fx-titem" style="--ft-depth:${depth}" data-ft-parent="${esc(parent)}"${depth ? ` data-fx-xof="${esc(parent)}"${dropIn(parent)}` : ''}><button type="button" class="${cls}" data-fx-row="${esc(key)}" aria-selected="${sel}">`
    + `${wantsThumb(r) ? thumbHtml(r, 'fx-tthumb') : `<span class="fx-tkind" data-kind="${kind}" aria-hidden="true">${esc(kindLabel(r))}</span>`}<span class="ft-name">${esc(r.name)}</span>${r.starred ? STAR_ICO : ''}<span class="ft-num fx-tday">${esc(fileDay(r))}</span></button>`
    + ftMoreButtonHtml({attrs: {'data-fx-tmenu': key, 'data-fx-tin': parent}, label: `${r.name} 메뉴`, rightClick: true, touchPath: !two()}) + '</div>';
}
function focusFolderHtml(p, r, parent, depth = 0) {
  const key = rowKey(r), fk = folderKey(r.source, r.item_id), local = r.source === PC && !pcWrite(), open = xable(p) && p.xopen.has(fk);
  state.treeRows.set(key, r);
  // 고름·잘라 둠 표시는 누르는 단추(data-fx-row)에 둔다(paintPicks가 그 단추만 바꾼다).
  const mark = [p.picked.has(key) ? 'fx-picked' : '', state.clip?.keys.includes(key) ? 'fx-cut' : ''].filter(Boolean).join(' ');
  // S69-68: '그 폴더만' 안 하위 폴더도 누르면 그 자리 펼치기·접기(빈 폴더도 펼쳐 '빈 폴더' 한 줄). 들어가기는 ⋯.
  return ftFolderRowHtml({name: r.name, count: countOf(r.source, r.item_id) || null, depth, open, hasContent: true, color: folderLook.color(r.source, r.item_id),
    mainClass: mark,
    rowAttrs: {'data-ft-parent': parent, 'data-fx-xof': depth ? parent : null, 'data-fx-xkey': open ? fk : null}, mainAttrs: {'data-fx-row': key, 'data-fx-drop': local ? null : fk, 'aria-selected': String(p.sel === key || p.picked.has(key))},
    more: {attrs: {'data-fx-tmenu': key, 'data-fx-tin': parent}, label: `${r.name} 폴더 메뉴`, rightClick: true, touchPath: !two()}});
}
function paintFocus(p, list, drawn = '') {
  const w = p.where, parent = folderKey(w.source, w.parent);
  if (p.failed) { patchHtml(list, failHtml({retry: 'data-fx-retry', text: errorText(p.failed), reason: p.failedWhy})); return; }
  const rows = focusRows(p);
  const {names, ids} = focusTrail(p);
  const name = names[names.length - 1] || SOURCE_NAME[w.source] || '';
  let body;
  if (!rows) body = waitHtml({rows: 4});
  else if (!rows.length) body = p.loaded && !scanningNow() ? emptyHtml(emptyTextOf(folderKey(p.where.source, p.where.parent))) : waitHtml({rows: 4});
  else {
    const look = lookNow(), cols = lookCols(look, roomy());
    list.dataset.fxLook = look;
    body = staleHtml(p) + (cols ? `<div class="fx-rows fx-grid" role="list" data-fx-cols="${cols}" style="--fx-cols:${cols}">${xGridHtml(p, rows, cols)}</div>`
      : xFocusHtml(p, rows, parent));
  }
  const folders = rows ? rows.filter(r => r.is_folder).length : 0, pm = phoneMeta(parent, sidAt(p, parent));
  const trail = names.slice(0, -1).map((label, i) => ({label, attrs: {'data-fx-go': w.source, 'data-fx-id': ids[i] || ''}}));
  const html = ftFocusHtml({back: {'data-fx-up': ''}, backLabel: walkUpLabel(state.walk), lead: treeIconHtml(w.source, {className: 'ft-box-ico'}), trail, name,
    color: w.parent ? folderLook.color(w.source, w.parent) : null, count: rows ? (pm ? ftFocusCount(phoneCountOf(pm, folders, 'folders'), phoneCountOf(pm, rows.length - folders, 'files')) : ftFocusCount(folders, rows.length - folders)) : '', body, attrs: {'data-fx-focus': parent}});
  list.dataset.fxMode = 'folder'; list.dataset.fxFocus = '';
  // 같은 모양이면 다시 그리지 않는다(서버 목록이 나무가 읽어 둔 것과 같을 때 벌리는 움직임이 끊기지 않게).
  list.fxHtml = html;
  if (drawn === html) return;
  patchHtml(list, html);
  mountThumbs(list);
}
// ---------- OPS-빠진일2차 1(명진 11/11 14:55 '가'): 목록 칸 폴더 누르기 = 그 자리 펼치기·접기(왼쪽 나무와 같은 규칙) ----------
// UI-폴더누르기한규칙 "오른쪽도 왼쪽처럼"이 [파일] 목록 칸만 빠졌던 것(PR 2348 '남김'). 폴더 한 번 누르기 = 그 자리에서 하위 폴더·파일을 들여 보이기, 다시 누르기 = 접기.
// UI-폴더이름펼치기(명진 11/24 18:09): 빈 폴더도 펼쳐 '빈 폴더' 한 줄(전의 '하위 없는 폴더는 한 번에 열기'는 없앰). 그 폴더만 보기(들어가기)는 ⋯·우클릭 [이 폴더로 들어가기].
// 펼친 폴더 안은 나무와 같은 읽기(state.children·state.files — loadChildren·fillFolder)를 쓰고, 그 칸 정렬 그대로 하위 폴더 → 파일 순서. 펼침은 칸마다 화면 메모리(p.xopen).
// 찾기 결과·묶음(별표·큰 파일)은 여러 위치가 섞인 목록이라 지금처럼 누르면 들어간다.
// S69-68 UI-오른쪽목록펼치기(명진 11/24 20:09 '노조를 클릭하면 노조가 펼쳐지는거야 거기로 들어가는게 아니고 들어가는건 무조건 왼쪽에서 클릭했을 때'):
//  그 자리 펼치기는 두 칸 칸 안뿐 아니라 한 칸 탐색기 오른쪽 목록·폰 '그 폴더만' 안 하위 폴더 줄도 같다(전의 S69-38 '오른쪽 하위 폴더 = 들어가기'를 대신함).
//  들어가기는 왼쪽 나무 누르기(ftExplorePress)·⋯·우클릭 [이 폴더로 들어가기]만.
const xable = p => orderable(p);
// 폴더 줄의 펼침 표시(aria-expanded·data-fx-xkey)와 펼친 폴더 안 줄 표시(data-fx-xof = 그 폴더 열쇠).
const xAttrs = (r, open, xof) => (open === null ? '' : ` aria-expanded="${open}"`) + (open ? ` data-fx-xkey="${esc(folderKey(r.source, r.item_id))}"` : '') + (xof ? ` data-fx-xof="${esc(xof)}"` : '');
// 펼친 폴더 안 줄(아직 못 읽었으면 null). 정렬은 그 칸 정렬, 폴더는 정한 순서로 앞에(shown과 같은 규칙).
function xKids(p, r) {
  const fk = folderKey(r.source, r.item_id), kids = state.children.get(fk);
  if (!kids) return null;
  // 이어 받는 폴더면 이 칸 정렬로 받은 줄(서버 차례 그대로). 그 정렬을 아직 안 받았으면 받는 동안 기다림 줄.
  const e = SOURCES.includes(r.source) ? state.views.get(fk) : null, sid = sidOf(p), v = e && !e.small ? e.by.get(sid) : null;
  if (e && !e.small && !v) { void cloudView(r.source, r.item_id, {sid}).then(() => { for (const q of panesOn()) if (q.xopen?.has(fk)) paintListKeep(q); }).catch(() => {}); return null; }
  const rows = v ? rowsOf(v, fk).filter(x => !isLockedItem(x)) : sortRows([...kids, ...(state.files.get(fk) || [])].filter(x => !isLockedItem(x)), p.sort, p.dir);
  const folders = rows.filter(x => x.is_folder);
  return folders.length > 1 ? [...folderLook.sort(r.source, folders, x => x.item_id), ...rows.filter(x => !x.is_folder)] : rows;
}
const xOpenOf = (p, r) => (r.is_folder && xable(p) ? p.xopen.has(folderKey(r.source, r.item_id)) : null);
const xNoteHtml = (depth, html, xof = '') => `<div class="fx-xnote" style="--fx-xdepth:${depth}"${dropIn(xof)}>${html}</div>`;
// 목록 보기: 펼친 폴더 바로 아래에 안 줄을 들여 끼운다(같은 줄 단추·같은 data-* — 누르기·고르기·끌기·놓기·우클릭 길 그대로).
function xListHtml(p, rows, {withPath = false, depth = 0, xof = ''} = {}) {
  let html = '';
  const {rest, photos} = fxSplit(rows), pk = fxPhotoKey(p, xof), sid = sidAt(p, pk), some = hasPhotos(pk, photos, sid), first = restFirst(pk, sid);
  if (photos.length) rows = rest;
  for (const r of rows) {
    if (depth) p.inline.set(rowKey(r), r);
    const open = xOpenOf(p, r);
    html += rowHtml(p, r, {withPath, depth, open, xof});
    if (!open || depth >= 40) continue;
    const kids = xKids(p, r), fk = folderKey(r.source, r.item_id);
    html += kids === null ? xNoteHtml(depth + 1, waitHtml({rows: 1}), fk)
      : kids.length ? xListHtml(p, kids, {withPath, depth: depth + 1, xof: fk}) : xNoteHtml(depth + 1, emptyHtml(emptyTextOf(fk)), fk);
  }
  const more = phoneMoreHtml(pk, depth, {sid});
  if (first) html += more;
  if (some) html += fxPhotoToggle(pk, photos.length, depth, depth ? xof : '', sid) + fxPhotoGridHtml(p, photos, pk, depth, xof);
  return first ? html : html + more;
}
// 격자 보기: 펼친 폴더 칸 다음 줄에 그 폴더 안 격자 한 묶음(칸 너비 전체, 놓으면 그 폴더).
function xGridHtml(p, rows, cols, depth = 0, xof = '') {
  let html = '';
  const {rest, photos} = fxSplit(rows), pk = fxPhotoKey(p, xof), sid = sidAt(p, pk), some = hasPhotos(pk, photos, sid), first = restFirst(pk, sid);
  if (photos.length) rows = rest;
  for (const r of rows) {
    if (depth) p.inline.set(rowKey(r), r);
    const open = xOpenOf(p, r);
    html += cellHtml(p, r, {open, xof});
    if (!open || depth >= 40) continue;
    const kids = xKids(p, r), fk = folderKey(r.source, r.item_id), local = r.source === PC && !pcWrite();
    const inner = kids === null ? waitHtml({rows: 1}) : kids.length ? `<div class="fx-rows fx-grid" role="list" data-fx-cols="${cols}" style="--fx-cols:${cols}">${xGridHtml(p, kids, cols, depth + 1, fk)}</div>` : emptyHtml(emptyTextOf(fk));
    html += `<div class="fx-xsub" role="group" aria-label="${esc(r.name)} 안" data-fx-xof="${esc(fk)}"${local ? '' : ` data-fx-drop="${esc(fk)}"`}>${inner}</div>`;
  }
  // 격자 보기: [사진 n]은 칸 너비 전체 한 줄, 펼치면 사진 칸이 그 아래 같은 격자로 이어진다.
  const more = phoneMoreHtml(pk, depth, {grid: true, sid});
  if (first) html += more;
  if (some) html += `<div class="fx-photo-fold fx-photo-fold-grid" role="listitem">${photoToggleHtml(phonePhotoCount(pk, photos.length, sid), {open: state.photoOpen.has(pk), attrs: ` data-fx-photos="${esc(pk)}"`})}</div>`
    + (state.photoOpen.has(pk) ? photos.map(r => { if (depth) p.inline.set(rowKey(r), r); return cellHtml(p, r, {xof}); }).join('') : '');
  return first ? html : html + more;
}
// 폰 '그 폴더만'(나무와 같은 줄): 펼친 하위 폴더 안을 --ft-depth로 들여 보인다.
function xFocusHtml(p, rows, parent, depth = 0) {
  let html = '';
  const {rest, photos} = fxSplit(rows), sid = sidAt(p, parent), some = hasPhotos(parent, photos, sid), first = restFirst(parent, sid);
  if (photos.length) rows = rest;
  for (const r of rows) {
    if (depth) p.inline.set(rowKey(r), r);
    if (!r.is_folder) { html += focusFileHtml(p, r, parent, depth); continue; }
    html += focusFolderHtml(p, r, parent, depth);
    const fk = folderKey(r.source, r.item_id);
    if (!xable(p) || !p.xopen.has(fk) || depth >= 40) continue;
    const kids = xKids(p, r);
    html += kids === null ? `<div class="ft-row ft-item" style="--ft-depth:${depth + 1}" data-fx-xof="${esc(fk)}"${dropIn(fk)}>${waitHtml({rows: 1})}</div>`
      : kids.length ? xFocusHtml(p, kids, fk, depth + 1) : `<div class="ft-row ft-item fx-xnote" style="--ft-depth:${depth + 1}" data-fx-xof="${esc(fk)}"${dropIn(fk)}>${emptyHtml(emptyTextOf(fk))}</div>`;
  }
  const more = phoneMoreHtml(parent, depth, {sid});
  if (first) html += more;
  if (some) {
    if (depth) for (const r of photos) p.inline.set(rowKey(r), r);
    html += `<div class="ft-row ft-item fx-photo-fold" style="--ft-depth:${depth}" data-ft-parent="${esc(parent)}"${depth ? dropIn(parent) : ''}>${photoToggleHtml(phonePhotoCount(parent, photos.length, sid), {open: state.photoOpen.has(parent), attrs: ` data-fx-photos="${esc(parent)}"`})}</div>`
      + fxTreePhotosHtml(photos, parent, depth, parent, {focus: p});
  }
  return first ? html : html + more;
}
// 다시 그려도 칸 안 초점은 같은 줄로(펼친 폴더 안을 늦게 읽어 와 줄이 통째로 바뀌어도 키보드가 이어진다).
function paintListKeep(p) {
  const box = paneEl(p), a = document.activeElement, key = box?.contains(a) ? a.closest?.('[data-fx-row]')?.dataset.fxRow || '' : '';
  paintList(p);
  if (key && !a.isConnected) inPane(p, `[data-fx-row="${CSS.escape(key)}"]`)?.focus({preventScroll: true});
}
// 목록 칸 폴더 펼치기·접기. 펼칠 때 나무와 같은 길로 그 폴더를 읽는다(색인 → 클라우드 바로 읽기 한 번).
function xToggle(p, r) {
  const fk = folderKey(r.source, r.item_id);
  if (p.xopen.has(fk)) p.xopen.delete(fk);
  else { p.xopen.add(fk); void fillFolder(r.source, r.item_id); }
  paintListKeep(p);
  inPane(p, `[data-fx-row="${CSS.escape(rowKey(r))}"]`)?.focus({preventScroll: true});
}
// 목록 칸 폴더 줄 하나 누르기(마우스·손가락·Enter 같은 길).
// S69-68 UI-오른쪽목록펼치기(명진 11/24 20:09): 목록 칸(한 칸 탐색기 오른쪽·두 칸 칸 안·폰 '그 폴더만')의 폴더 이름 누르기 = 늘 그 자리 펼치기·접기
// (빈 폴더도 펼쳐 '빈 폴더' 한 줄, 하위 폴더 수를 몰라도 펼치며 읽기). 왼쪽 나무는 따라 바뀌지 않는다(목록 펼침 p.xopen과 나무 펼침 state.open은 따로).
// 들어가기는 ⋯ [이 폴더로 들어가기]만(folder-tree-press.mjs 머리 설명).
function pressListFolder(p, r) {
  // 찾기 결과·묶음(여러 위치가 섞인 목록)만 지금처럼 그 폴더로 들어간다(펼칠 자리가 없는 목록).
  if (!xable(p)) { goFolder(r.source, r.item_id, p, {down: focusBox(p)}); return; }
  xToggle(p, r);
}
// ---------- 미리보기 ----------
const rowByKey = (key, p = P()) => (p.query ? p.found || [] : p.rows).find(r => rowKey(r) === key) || p.inline?.get(key) || (p === state.panes[0] && !two() ? state.treeRows.get(key) : null) || null;
// S69-75 LONGPRESS-폰나무(2026-11-24 21:15 명진 "파일 목록에 보이는 파일 폴더 꾹 눌러도 선택 안되는데?"): 폰 한 칸 나무(원드라이브·구글·이 폰·내 PC 상자, '최근' 상자)의
// 폴더 줄(data-fx-tog)·파일 줄(data-fx-tfile)도 목록 줄과 같은 고르기 — 꾹 누르기 = 선택 모드 + 그 줄(holdPickRow), 선택 모드에서 줄 누르기 = 더하기/빼기, 메뉴는 ⋯로만.
// 고른 것은 칸 0의 picked(목록과 같은 Set·같은 고르기 막대). 줄 열쇠 = rowKey(폴더 줄의 folderKey와 같은 모양). 맨 위(저장소 뿌리)처럼 줄 정보가 없는 줄은 고르지 않는다.
// S69-84 목록 엔진 통일 ①(명진 11/24 23:57 "폴드 펼침 화면에서도 꾹 눌러 선택 등 움직임 통일"): 폴드 펼침·PC 한 칸 왼쪽 나무의 폴더 줄
// (data-fx-fold 줄의 이름 단추 data-fx-go)·'최근' 상자 파일 줄도 폰 나무와 같은 고르기 — 꾹 누르기 = 선택 모드 + 그 줄, 선택 모드에서 누르기 = 더하기/빼기.
// 기기 폭이 아니라 화면 모양(한 칸 나무가 있는지)으로 정한다. 두 칸 칸 위 ▾ 나무([data-fx-ptree])는 '열 폴더 고르기' 창이라 빼낸다.
const treeTapKey = b => b?.dataset?.fxTog || b?.dataset?.fxTfile || (b?.matches?.('.ft-main[data-fx-go]') ? b.closest('.ft-row[data-fx-fold]')?.dataset.fxFold || '' : '');
const treePickKey = el => {
  if (two()) return '';
  const b = el?.closest?.('[data-fx-tree] [data-fx-tog], [data-fx-tree] [data-fx-tfile], [data-fx-tree] .ft-row[data-fx-fold] > .ft-main[data-fx-go]');
  const key = b && root?.contains(b) && !b.closest('[data-fx-ptree]') ? treeTapKey(b) : '';
  return key && state.treeRows.has(key) ? key : '';
};
// 미리보기가 덮는 칸인가: PC 한 칸만 오른쪽 칸, 폴드·두 칸은 덮는 칸(뒤로가기 한 번 = 닫힘).
const overlayPreview = () => !WIDE.matches || two();
// S70-72: PC 넓은 폭 한 칸 보기의 오른쪽에 붙은 상세 칸(덮지 않는 칸). 접힘은 서버 view_prefs.files_prev_shut(적용 전에는 이번 접속만).
const dockedPreview = () => !overlayPreview() && !PHONE.matches;
const prevShut = () => !!viewPrefs.getFilesPrevShut?.();
// S73-121 FILES-누르면열기(명진 11/30 "옆에 ...도 있으니 아예 저런게 안떴으면 함"): 덮는 상세 창(폰·폴드·좁은 PC·두 칸)은 없앴다.
//   파일 줄 누르기 = [열기](openFile) — 손가락 화면은 한 번 누르기, 마우스 화면은 두 번 누르기(한 번은 고르기만). 폴더 줄은 그대로 들어가기·펼치기.
//   상세 창에 있던 동작(받기·공유·업무 자료로·이름·복사·옮기기·휴지통·별표)은 모두 줄 ⋯·우클릭 메뉴에, 정보(위치·크기·바뀐 날)는 그 메뉴 맨 위 회색 한 줄.
//   PC 넓은 폭 한 칸 보기의 오른쪽 정보 칸(dockedPreview, S70-72 명진 결정)은 그대로 둔다 — 누르면 고르고 오른쪽에 정보·보기만.
//   이 폰 파일은 밖에서 여는 길이 없어 [열기] = 보기 칸(이름·보기만, 정보·단추 줄 없음)이다.
const tapOpens = () => PHONE.matches || TOUCH.matches;
const menuDirect = () => !dockedPreview();
function openFile(r) {
  if (!r || r.is_folder) return;
  if (dockedPreview() || r.source === PH) { void openPreview(r); return; }
  void openCloud(r);
}
// 줄을 눌렀을 때: PC 넓은 폭은 오른쪽 정보 칸, 손가락 화면은 바로 열기, 마우스 덮는 칸 화면은 고르기만(두 번 누르기가 열기).
function fileTap(r) { if (dockedPreview() || tapOpens()) openFile(r); }
// ⋯ 메뉴 맨 위 정보 한 줄(위치 · 크기 · 바뀐 날).
function rowWhere(r) {
  const at = state.panes.find(q => q.where?.source === r.source && !q.query && !q.where?.shelf && (q.rows || []).some(x => rowKey(x) === rowKey(r)));
  if (at) return trailNames(r.source, at.trail).join(' › ');
  if (r.folder_path) return pathText(r.source, r.folder_path);
  // 나무 줄은 위치 글이 없을 수 있어 읽어 둔 부모 폴더 이름을 따라 올라간다(40단계까지).
  const names = [];
  for (let id = r.parent_id, n = 0; id && n < 40; n++) { const f = state.treeRows.get(`${r.source}:${id}`); if (!f) break; names.unshift(f.name); id = f.parent_id; }
  return pathText(r.source, names.join(' › '));
}
const rowInfo = r => (r && !r.is_folder ? fileInfoLine({where: rowWhere(r), size: sizeText(r.size_bytes), time: fullTime(r.modified_at)}) : '');
const PV_FOLD_HTML = '<button type="button" class="fx-pv-fold" data-fx-pv-fold aria-expanded="true" aria-label="상세 칸 접기" title="상세 칸 접기">›</button>';
const PV_UNFOLD_HTML = '<button type="button" class="fx-pv-fold fx-pv-unfold" data-fx-pv-fold aria-expanded="false" aria-label="상세 칸 펼치기" title="상세 칸 펼치기">‹</button>';
function setPrevShut(on) {
  viewPrefs.setFilesPrevShut?.(on);
  paintPreview();
  $('[data-fx-prev] [data-fx-pv-fold]')?.focus?.({preventScroll: true});
}
function dropPreview() {
  const p = state.preview;
  if (p?.url) URL.revokeObjectURL(p.url);
  for (const u of p?.urls || []) URL.revokeObjectURL(u);
  if (p?.task) { try { p.task.destroy(); } catch { /* 이미 닫힘 */ } }
  state.preview = null;
}
function closePreview() { dropPreview(); const l = layer; layer = null; l?.close(); paintPreview(); }
function selectRow(key, {show = true} = {}) {
  const r = rowByKey(key);
  if (!r) return;
  const p = P();
  p.sel = key;
  for (const b of paneEl(p)?.querySelectorAll('[data-fx-row]') || []) b.setAttribute('aria-selected', String(b.dataset.fxRow === key || p.picked.has(b.dataset.fxRow)));
  if (show && !r.is_folder) fileTap(r);
}
// 줄 바이트: 원드라이브 원본은 원드라이브에서 바로(odOriginal), 작은 그림·미리보기 PDF·구글 드라이브는 Edge(thumb·preview·media), 이 폰은 앱 다리(폰 안에서 읽음). range = 앞 몇 바이트만(글 미리보기).
async function rowBlob(r, what, {range = 0} = {}) {
  // 내 PC(FILES-내PC쓰기 ①): 바구니 문에서 4MB씩 읽어 화면 메모리로(미리보기·클라우드로 보내기). 글은 앞부분만, 오피스 변환은 없다.
  if (r.source === PC) {
    if (what === 'preview' || !pc.canXfer) throw new Error('pc_read');
    return pc.read(r.item_id, {size: range ? null : r.size_bytes, ...(range ? {head: range} : {})});
  }
  if (r.source === PH) {
    const blob = what === 'thumb' ? await phone.thumb(r.item_id, true) : await phone.blob(r.item_id);
    return range ? blob.slice(0, range) : blob;
  }
  if (what === 'thumb') return bytes({action: 'thumb', source: r.source, id: r.item_id, size: 'large'});
  if (what === 'preview') return bytes({action: 'preview', source: r.source, id: r.item_id});
  if (r.source === 'od') return odOriginal(r.item_id, range);
  return bytes({action: 'media', source: r.source, id: r.item_id}, range ? {range: `bytes=0-${range - 1}`} : {});
}
// 내 PC 미리보기(S52-43 ①): 0.4.0+ 문(read)이면 사진·PDF·글을 클라우드와 같은 칸에(50MB까지, 오피스는 없음). 아니면 이름·크기만.
const pcPreviewKind = r => {
  if (r.source !== PC) return previewKind(r);
  const k = previewKind(r);
  if (!pc.canXfer || !['image', 'pdf', 'text', 'video', 'audio', 'hwp'].includes(k)) return 'none';
  return k === 'text' || k === 'video' || k === 'audio' || Number(r.size_bytes) <= PC_PREVIEW_MAX ? k : 'none';
};
// 동영상·소리(S52-43 ③): MEDIA_PREVIEW_MAX보다 크면 재생하지 않고 이름·크기 + [열기]만(화면 메모리를 아끼려고).
const mediaBig = (r, k) => (k === 'video' || k === 'audio') && !(Number(r.size_bytes) <= MEDIA_PREVIEW_MAX);
// 한글(S52-44 ③): HWP_PREVIEW_MAX보다 크면 받지 않고 이름·크기 + [열기]만.
const hwpBig = (r, k) => k === 'hwp' && !(Number(r.size_bytes) <= HWP_PREVIEW_MAX);
// 한글 보기 엔진: 숨긴 칸막이 iframe 하나(hwp-frame.js, allow-same-origin 없음)를 처음 볼 때만 불러 이어 쓴다. 한 번에 한 파일만(차례로).
// 쪽은 엔진이 만든 SVG 글을 blob: 그림(<img>)으로만 보인다(그림 안 스크립트는 돌지 않음). 파일 바이트는 화면 메모리에서만.
let hwpEditor = null, hwpHost = null, hwpChain = Promise.resolve();
async function hwpEngine() {
  if (hwpEditor) return hwpEditor;
  const {createSandboxedEditor} = await import('./hwp-frame.js');
  hwpHost = document.createElement('div');
  hwpHost.className = 'fx-hwp-engine'; hwpHost.setAttribute('aria-hidden', 'true'); hwpHost.inert = true;
  document.body.append(hwpHost);
  try { hwpEditor = await createSandboxedEditor(hwpHost); } catch (e) { hwpHost.remove(); hwpHost = null; throw e; }
  return hwpEditor;
}
function hwpPages(bytes, name, alive) {
  const run = hwpChain.then(async () => {
    if (!alive()) return null;
    const ed = await hwpEngine();
    const loaded = await ed.loadFile(bytes, name, {skipUnsavedGuard: true});
    const count = Number(loaded?.pageCount) || Number(await ed.pageCount()) || 0;
    const svgs = [];
    for (let i = 0; i < Math.min(count, HWP_PREVIEW_PAGES) && alive(); i++) svgs.push(await ed.getPageSvg(i));
    return {count, svgs};
  });
  hwpChain = run.catch(() => {});
  return run;
}
async function openPreview(r) {
  if (state.preview?.key === rowKey(r)) { if (overlayPreview()) openLayer(); paintPreview(); return; }
  dropPreview();
  const k0 = pcPreviewKind(r), big = mediaBig(r, k0) || hwpBig(r, k0), kind = big ? 'none' : k0;
  const p = {key: rowKey(r), row: r, kind, big, bigText: hwpBig(r, k0) ? HWP_BIG_TEXT : MEDIA_BIG_TEXT, status: kind === 'none' ? 'done' : 'wait', url: '', urls: [], text: '', pages: 0, shown: 0, err: ''};
  state.preview = p;
  if (overlayPreview()) openLayer();
  paintPreview();
  loadTwins(p);
  if (kind === 'none') return;
  try {
    if (kind === 'image') {
      const blob = await rowBlob(r, 'thumb');
      if (state.preview !== p) return;
      p.url = URL.createObjectURL(blob);
    } else if (kind === 'text') {
      const blob = await rowBlob(r, 'media', {range: TEXT_PREVIEW_BYTES});
      if (state.preview !== p) return;
      p.text = new TextDecoder('utf-8', {fatal: false}).decode(new Uint8Array(await blob.slice(0, TEXT_PREVIEW_BYTES).arrayBuffer()));
    } else if (kind === 'hwp') {
      const blob = await rowBlob(r, 'media');
      if (state.preview !== p) return;
      const out = await hwpPages(new Uint8Array(await blob.arrayBuffer()), r.name, () => state.preview === p);
      if (!out || state.preview !== p) return;
      p.pages = out.count;
      p.urls = out.svgs.map(svg => URL.createObjectURL(new Blob([svg], {type: 'image/svg+xml'})));
    } else if (kind === 'video' || kind === 'audio') {
      const blob = await rowBlob(r, 'media');
      if (state.preview !== p) return;
      p.url = URL.createObjectURL(mediaMime(r) && blob.type !== mediaMime(r) ? new Blob([blob], {type: mediaMime(r)}) : blob);
    } else {
      const blob = await rowBlob(r, kind === 'office' ? 'preview' : 'media');
      if (state.preview !== p) return;
      const lib = await pdfjs();
      p.task = lib.getDocument({data: new Uint8Array(await blob.arrayBuffer()), cMapUrl: new URL('cmaps/', PDF_LIB).href, cMapPacked: true, isEvalSupported: false, disableFontFace: false, useSystemFonts: true, verbosity: 0});
      p.doc = await p.task.promise;
      if (state.preview !== p) return;
      p.pages = p.doc.numPages;
    }
    p.status = 'done';
  } catch (e) {
    if (state.preview !== p) return;
    p.status = 'fail'; p.err = codeOf(e);
  }
  paintPreview();
}
let pdfFlight = null;
function pdfjs() {
  if (!pdfFlight) pdfFlight = import(new URL('pdf.min.mjs', PDF_LIB).href).then(lib => {
    lib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', PDF_LIB).href;
    return lib;
  }).catch(err => { pdfFlight = null; throw err; });
  return pdfFlight;
}
// PDF 쪽 그리기. 한 번에 하나만 돈다(p.drawing). 그리는 칸(data-fx-pages)이 다시 만들어지면 처음 쪽부터 그 칸에 다시 그린다.
async function drawPages(p, upto) {
  if (!p.doc || p.drawing) { if (p.doc) p.want = Math.max(p.want || 0, upto); return; }
  p.drawing = true;
  try {
    for (;;) {
      const host = $('[data-fx-pages]');
      if (!host || state.preview !== p) return;
      if (host !== p.host) { p.host = host; p.shown = 0; host.replaceChildren(); }
      const goal = Math.min(Math.max(upto, p.want || 0), p.pages);
      if (p.shown >= goal) break;
      const n = p.shown + 1, page = await p.doc.getPage(n);
      if (state.preview !== p || p.host !== $('[data-fx-pages]')) continue;
      const width = Math.max(200, host.clientWidth || 300);
      const base = page.getViewport({scale: 1}), ratio = Math.min(2, window.devicePixelRatio || 1);
      const vp = page.getViewport({scale: (width / base.width) * ratio});
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      canvas.style.width = '100%'; canvas.className = 'fx-page'; canvas.setAttribute('aria-label', `${n}쪽`);
      await page.render({canvasContext: canvas.getContext('2d'), viewport: vp}).promise;
      if (state.preview !== p || p.host !== host) continue;
      host.append(canvas);
      p.shown = n;
    }
  } catch { /* 그리기 실패는 그 쪽까지만 보인다 */ }
  finally { p.drawing = false; }
  const more = $('[data-fx-more-pages]');
  if (more && state.preview === p) { more.hidden = p.shown >= p.pages; more.textContent = `다음 쪽 (${p.shown}/${p.pages})`; }
}
function openLayer() {
  root.dataset.fxPreview = 'open';
  layer ||= window.KPTURouter?.layer?.open('files-preview', {reopen: () => { if (state.preview) { root.dataset.fxPreview = 'open'; paintPreview(); } }, close: () => { layer = null; dropPreview(); paintPreview(); return true; }}) || null;
}
// S50-16: 폰 앱(0.5.1+)은 navigator.share가 없어도 앱 다리로 안드로이드 공유 창을 띄운다(app-share.js).
const canShare = () => (typeof navigator.share === 'function' && typeof navigator.canShare === 'function') || appShare().known();
// 미리보기 ←→(S52-43 ③): 그 줄이 있는 칸의 목록 차례에서 파일만 건너뛰며 앞·다음(키보드 ←·→만. 이름 옆 ← → 단추는 없앴다 — 폰은 목록으로 돌아가 다른 파일을 누른다).
function previewPane() {
  const k = state.preview?.key;
  return k ? state.panes.find(q => (q.query ? q.found || [] : q.rows || []).some(x => rowKey(x) === k)) || null : null;
}
function previewNext(dir) {
  const p = state.preview, q = previewPane();
  if (!p || !q) return '';
  const keys = [...(paneEl(q)?.querySelectorAll('[data-fx-row]') || [])].map(b => b.dataset.fxRow);
  return stepFile([...new Set(keys)], p.key, dir, k => { const r = rowByKey(k, q); return !!r && !r.is_folder; });
}
function previewStep(dir) {
  const next = previewNext(dir), q = previewPane();
  if (!next && dir > 0 && q?.paged) {
    // 받은 줄의 끝: 다음 쪽을 이어 받아 넘긴다(큰 폴더에서 앞 쪽까지만 넘겨 보지 않게).
    const k = folderKey(q.where.source, q.where.parent), cur = state.preview?.key;
    if (phoneRestShown(k, q.paged)) { void phoneMore(k, {sid: q.paged}).then(() => { if (cur && state.preview?.key === cur && previewNext(1)) previewStep(1); }); return true; }
  }
  if (!next || !q) return false;
  const r = rowByKey(next, q);
  if (!r) return false;
  q.sel = next; paintPicks(q);
  paneEl(q)?.querySelector(`[data-fx-row="${CSS.escape(next)}"]`)?.scrollIntoView?.({block: 'nearest'});
  openPreview(r);
  return true;
}
// 미리보기 칸 그리기: 머리 단추(‹·별표·접기)·같은 파일 줄은 그대로 두고 바뀐 곳만 고친다. 보기 칸(.fx-pv-view)은 보일 것(파일·상태·주소)이 바뀐 때만 새로 만든다
// — 같은 때 다시 그려도 초점·글 스크롤·받은 사진이 남는다. 반환: 보기 칸을 새로 만들었는지(그림을 넣어야 하는지).
function drawPreview(box, p, html) {
  const was = box.fxView, view = box.querySelector('.fx-pv-view');
  const same = !!view && !p.doc && was?.p === p && was.status === p.status && was.url === p.url;
  if (!same) view?.remove();
  patchHtml(box, html);
  box.fxView = {p, status: p.status, url: p.url};
  return !same;
}
function paintPreview() {
  const box = $('[data-fx-prev]');
  if (!box) return;
  const p = state.preview;
  if (!p) { box.hidden = true; box.innerHTML = ''; delete root.dataset.fxPreview; delete root.dataset.fxPrevShut; return; }
  box.hidden = false;
  // S70-72 FILES-상세칸정리(명진 11/26 08:50 "우클릭하면 메뉴가 나오기 때문에 … 오른쪽 상세화면에서 메뉴가 불필요" · "펼쳤다 닫았다할 수있게"):
  // PC 넓은 폭 한 칸 보기의 오른쪽 상세 칸(dockedPreview)은 정보만(이름·★·보기·위치·크기·바뀐 날·종류) — 동작은 줄 우클릭·⋯ 메뉴(listMenu)가 맡는다.
  // 칸 머리 [›]로 접으면 얇은 띠에 [‹](펼치기)만 그리고 목록이 넓어진다. 접힘은 서버 view_prefs.files_prev_shut(모든 기기 같음, 기기 저장 없음).
  // S73-121: 덮는 칸(폰·폴드·좁은 PC·두 칸)은 이 폰 파일 보기만 연다 — 이름·보기만(정보·같은 파일·동작 줄 없음, 모두 줄 ⋯ 메뉴에).
  const dock = dockedPreview(), shut = dock && prevShut(), look = shut ? 'shut' : dock ? 'dock' : 'over';
  if (shut) root.dataset.fxPrevShut = '1'; else delete root.dataset.fxPrevShut;
  if (shut) {
    if (box.dataset.fxLook !== 'shut') box.innerHTML = PV_UNFOLD_HTML;
    box.dataset.fxLook = 'shut'; box.dataset.fxKey = '';
    return;
  }
  const foldBtn = dock ? PV_FOLD_HTML : '';
  const r = p.row, where = rowWhere(r);
  let view = '';
  if (p.kind === 'image') view = '<div class="fx-pv-imgbox" data-fx-img></div>';
  else if (p.status === 'wait') view = barHtml(); // 미리보기 칸 맨 위 가는 줄(칸 한가운데 회색 막대가 아니라)
  else if (p.status === 'fail') view = `<p class="fx-pv-note">${esc(errorText(p.err))}</p>`;
  else if (p.kind === 'text') view = `<pre class="fx-pv-text">${esc(p.text)}</pre>`;
  else if (p.kind === 'video') view = `<video class="fx-pv-media" data-fx-media controls playsinline preload="metadata" src="${esc(p.url)}"></video>`;
  else if (p.kind === 'audio') view = `<audio class="fx-pv-media" data-fx-media controls preload="metadata" src="${esc(p.url)}"></audio>`;
  else if (p.kind === 'hwp') view = `<div class="fx-pages fx-hwp-pages">${p.urls.map((u, i) => `<img class="fx-hwp-page" alt="${esc(r.name)} ${i + 1}쪽" src="${esc(u)}">`).join('')}</div>`
    + (p.pages > p.urls.length ? `<p class="fx-pv-note">앞 ${p.urls.length}쪽만 보여요. 나머지는 [열기]로 보세요</p>` : '');
  else if (p.big) view = `<p class="fx-pv-note">${esc(p.bigText)}</p>`;
  else if (p.kind === 'pdf' || p.kind === 'office') view = `<div class="fx-pages" data-fx-pages></div><button type="button" class="fx-btn" data-fx-more-pages hidden></button>`;
  // 그리고 있는 PDF 칸은 그대로 둔다(다시 그리면 쪽을 처음부터 다시 그려야 함).
  if (p.doc && p.host && p.host.isConnected && box.contains(p.host) && box.dataset.fxKey === p.key && box.dataset.fxLook === look) return;
  // 재생 중인 동영상·소리는 다시 그리지 않는다(다시 그리면 처음부터 다시 받거나 멈춤).
  if ((p.kind === 'video' || p.kind === 'audio') && p.status === 'done' && box.dataset.fxKey === p.key && box.dataset.fxLook === look && box.querySelector('[data-fx-media]')) return;
  if (box.dataset.fxLook !== look) box.replaceChildren();
  box.dataset.fxKey = p.key; box.dataset.fxLook = look;
  if (r.source === PC) {
    // 내 PC 미리보기(S52-43 ① FILES-내PC쓰기): 사진·PDF·글은 클라우드와 같은 보기 칸(바구니 문에서 화면 메모리로 읽음), 그 밖은 이름·크기만.
    //   동작([이 PC에서 열기]·[탐색기에서 위치]·복사·옮기기·이름·휴지통)은 줄 ⋯·우클릭 메뉴(S70-72·S73-121).
    const big = p.big || (p.kind === 'none' && ['image', 'pdf'].includes(previewKind(r)) && Number(r.size_bytes) > PC_PREVIEW_MAX && pc.canXfer);
    const fresh = drawPreview(box, p, `<div class="fx-pv-head"><button type="button" class="fx-back" data-fx-close aria-label="미리보기 닫기">‹</button><span class="fx-pv-nm">${esc(r.name)}</span>${foldBtn}</div>`
      + `<div class="fx-pv-view">${p.kind === 'none' ? `<p class="fx-pv-note">${esc(p.big ? p.bigText : big ? PC_PREVIEW_BIG_TEXT : PC_PREVIEW_TEXT)}</p>` : view}</div>`
      + (dock ? metaHtml(r, where) : ''));
    if (p.doc) { p.host = null; drawPages(p, Math.max(PDF_FIRST_PAGES, p.want || 0)); }
    const pcImg = box.querySelector('[data-fx-img]');
    if (pcImg && fresh) {
      slotBox(pcImg);
      if (p.status === 'done' && p.url) { const img = document.createElement('img'); img.className = 'fx-pv-img'; img.alt = r.name; slotImg(pcImg, img, p.url); }
      else if (p.status === 'fail') slotFailed(pcImg, () => { if (state.preview === p) { dropPreview(); openPreview(r); } }, p.err);
    }
    return;
  }
  const mine = r.source === PH;
  const fresh = drawPreview(box, p, `<div class="fx-pv-head"><button type="button" class="fx-back" data-fx-close aria-label="미리보기 닫기">‹</button><span class="fx-pv-nm">${esc(r.name)}</span>`
    + (mine || !dock ? '' : `<button type="button" class="mini fx-star-btn${r.starred ? ' on' : ''}" data-fx-star-one aria-pressed="${!!r.starred}" aria-label="${r.starred ? '별표 빼기' : '별표'}" title="${r.starred ? '별표 빼기' : '별표'}">${starFace(r.starred)}</button>`) + foldBtn + '</div>'
    + `<div class="fx-pv-view">${view}</div>`
    + (dock ? metaHtml(r, where) + twinsHtml(p) : ''));
  paintStarOne(); // ☆은 paintStarOne이 따로도 고친다 — 머리 글이 앞과 같으면(이름이 같은 다른 파일 등) patchHtml이 머리를 그대로 두어 옛 별표가 남으므로 지금 값에 맞춘다
  if (p.doc) { p.host = null; drawPages(p, Math.max(PDF_FIRST_PAGES, p.want || 0)); }
  // 사진: 공용 그림 칸(img-slot.js) — 받는 중 회색, 못 받으면 ↻(그 사진만 다시 받기).
  const imgBox = box.querySelector('[data-fx-img]');
  if (imgBox && fresh) {
    slotBox(imgBox);
    if (p.status === 'done' && p.url) { const img = document.createElement('img'); img.className = 'fx-pv-img'; img.alt = r.name; slotImg(imgBox, img, p.url); }
    else if (p.status === 'fail') slotFailed(imgBox, () => { if (state.preview === p) { dropPreview(); openPreview(r); } }, p.err);
  }
}
// PC 넓은 폭 오른쪽 정보 칸의 정보 줄(위치·크기·바뀐 날·종류).
const metaHtml = (r, where) => `<dl class="fx-pv-meta"><dt>위치</dt><dd>${esc(where)}</dd><dt>크기</dt><dd>${esc(sizeText(r.size_bytes))}</dd><dt>바뀐 날</dt><dd>${esc(fullTime(r.modified_at))}</dd><dt>종류</dt><dd>${esc(kindLabel(r))}</dd></dl>`;
// ⑦ 같은 파일(같은 해시): 색인 표를 로그인 토큰으로 읽는다(owner + files일 때만 읽히는 RLS). 미리보기 아래 작은 줄, 누르면 그 폴더로.
async function loadTwins(p) {
  const r = p.row;
  if (!r?.hash || r.is_folder) return;
  try {
    const q = `/rest/v1/app_cloud_items?hash=eq.${encodeURIComponent(r.hash)}&source=eq.${encodeURIComponent(r.source)}&trashed=eq.false`
      + `&select=source,item_id,parent_id,name,hash,trashed&order=name.asc&limit=${TWIN_LIMIT + 1}`;
    const rows = await rt().api(q, {singleFlight: false});
    if (state.preview !== p) return;
    p.twins = twinRows(Array.isArray(rows) ? rows : [], r);
    paintTwins();
  } catch { /* 같은 파일 보기는 덧붙임: 못 읽으면 줄을 보이지 않는다 */ }
}
const twinsInner = list => (list.length ? `<span class="fx-pv-twins-t">같은 파일 ${list.length}</span>` + list.map(t =>
  `<button type="button" class="fx-twin" data-fx-go="${esc(t.source)}" data-fx-id="${esc(t.parent_id || '')}" title="그 폴더 열기">${esc(t.name)}</button>`).join('') : '');
const twinsHtml = p => `<div class="fx-pv-twins" data-fx-twins${p.twins?.length ? '' : ' hidden'}>${twinsInner(p.twins || [])}</div>`;
function paintTwins() {
  const box = $('[data-fx-twins]'), p = state.preview;
  if (!box) return;
  const list = p?.twins || [];
  box.hidden = !list.length;
  patchHtml(box, twinsInner(list));
}
function note(text) { const n = $('[data-fx-note]'); if (n) { n.textContent = text; n.hidden = !text; } }
// 열기: 클라우드 보기 화면 새 창. 창은 누른 순간 열어 두고(팝업 막힘 피함) 주소를 받으면 넣는다.
async function openCloud(r) {
  if (r.source === PC) { pcOpen(r); return; }
  if (r.source === PH) return;
  const win = window.open('about:blank', '_blank');
  try {
    const d = await edge('open-url', {source: r.source, id: r.item_id});
    if (!d?.url) throw new Error('open_unavailable');
    if (win) { win.opener = null; win.location.href = d.url; } else window.open(d.url, '_blank', 'noopener');
  } catch (e) { win?.close(); note(errorText(codeOf(e))); }
}
// 내 PC 열기: 그 PC의 기본 프로그램(실행 파일·모르는 종류는 바구니 앱이 탐색기 위치만 엶). reveal = 탐색기에서 위치.
async function pcOpen(r, {reveal = false} = {}) {
  try {
    const done = await pc.open(r.item_id, {reveal});
    note(done === 'revealed' && !reveal ? '이 종류는 탐색기에서 위치만 열었어요' : '');
  } catch (e) { note(errorText(codeOf(e))); }
}
// S50-16: 폰 앱 안의 [공유]. 문서를 받아 앱 다리로 넘긴다(바이트는 이 화면 메모리에만). 못 보내는 종류·크기는 이유를 알린다.
async function shareViaApp(r) {
  if (!docMimeOf(r.name) && !/^image\//.test(r.mime || '')) { note('이 종류는 공유 창으로 못 보내요. [받기]를 써 주세요.'); return; }
  if (Number(r.size_bytes) > OUT_FILE_MAX) { note('파일이 너무 커서 공유 창으로 못 보내요.'); return; }
  note('공유 창을 준비해요…');
  const blob = await rowBlob(r, 'media');
  const file = new File([blob], r.name, {type: blob.type || ''});
  const result = await appShare().share([{file}]);
  note(result === 'shared' ? '' : result === 'busy' ? '앞 공유가 끝나는 중이에요. 잠시 뒤 다시 눌러 주세요.' : '공유하지 못했어요. 잠시 뒤 다시 해 주세요.');
}
async function download(r, {share = false} = {}) {
  try {
    if (share && !(typeof navigator.share === 'function' && typeof navigator.canShare === 'function') && appShare().known()) { await shareViaApp(r); return; }
    const blob = await rowBlob(r, 'media');
    if (share) {
      const file = new File([blob], r.name, {type: blob.type || 'application/octet-stream'});
      if (navigator.canShare({files: [file]})) { await navigator.share({files: [file], title: r.name}); return; }
    }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = r.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (e) { if (e?.name !== 'AbortError') note(errorText(codeOf(e))); }
}

// S52-44 ⑤ 여러 개 받기: 고른 파일을 하나씩 받아(rowBlob, 화면 메모리) 압축 없이 zip 하나로 묶어 내려받는다. 서버·기기에 남기지 않는다.
async function zipDownload(rows) {
  const plan = zipPlan(rows);
  if (!plan.ok) { notify(plan.why, {error: true, record: false}); return; }
  if (state.busy) return;
  const scope = state.scope, p = P(), entries = [];
  const folder = p.where && !p.where.shelf && !p.query ? trailNames(p.where.source, p.trail).at(-1) || '' : '';
  try {
    for (let i = 0; i < plan.files.length; i++) {
      state.busy = zipBusyText(i + 1, plan.files.length); paintBar();
      const blob = await rowBlob(plan.files[i], 'media');
      if (state.scope !== scope) return;
      entries.push({name: plan.names[i], data: new Uint8Array(await blob.arrayBuffer()), store: true});
    }
    const url = URL.createObjectURL(new Blob([writeZip(entries)], {type: 'application/zip'})), a = document.createElement('a');
    a.href = url; a.download = zipName(plan.files, folder); a.hidden = true; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    notify(zipDoneText(plan.files.length, plan.folders), {record: false});
  } catch (e) { notify(errorText(codeOf(e)), {error: true, record: false}); }
  finally { if (state.scope === scope) { state.busy = ''; paintBar(); } }
}
// ---------- 쓰기(S48-45 ⑤·⑦) ----------
const pickedRows = (p = P()) => {
  // 수천 개를 골라도 줄마다 목록을 처음부터 훑지 않게 한 번만 표로 만든다.
  const map = p.picked.size > 20 ? new Map((p.query ? p.found || [] : p.rows).map(r => [rowKey(r), r])) : null;
  return [...p.picked].map(k => map?.get(k) || rowByKey(k, p)).filter(Boolean);
};
// 지금 손댈 줄: 고른 것이 있으면 그것, 없으면 미리보기·선택한 한 줄.
const actRows = () => { const p = P(), list = pickedRows(p); if (list.length) return list; const r = p.sel && rowByKey(p.sel, p); return r ? [r] : []; };
// 두 칸: 받을 곳 = 반대 칸의 지금 폴더(찾는 중·묶음이면 없음).
const oppDest = () => (two() ? paneDest(otherOf(P())) : null);
// FOLDER-순서·색 ③-2: 폴더 한 개만 골랐을 때 [색] [위로] [아래로]. 값은 서버(app_folder_prefs)에만 적고 클라우드의 실제 폴더는 바뀌지 않는다(이 앱에서만 보임, 아래 메뉴에 한 줄로 알림).
// 위로·아래로는 한 폴더 안 목록에서만(같은 부모 형제끼리), 끝이면 그 단추는 없다.
const lookSibs = p => shown(p).filter(r => r.is_folder).map(r => r.item_id);
function lookButtonsHtml(p) {
  const rows = pickedRows(p), r = rows[0];
  if (rows.length !== 1 || !r?.is_folder || !SOURCES.includes(r.source)) return '';
  const sib = orderable(p) ? lookSibs(p) : [], i = sib.indexOf(r.item_id);
  return sbActHtml({attrs: 'data-fx-look="tint" aria-haspopup="true"', icon: 'color', label: '색', rank: 50})
    + (i > 0 ? sbActHtml({attrs: 'data-fx-look="up"', icon: 'up', label: '위로', rank: 60}) : '') + (i >= 0 && i < sib.length - 1 ? sbActHtml({attrs: 'data-fx-look="down"', icon: 'down', label: '아래로', rank: 60}) : '');
}
const lookMode = createColorMode();
// 색을 바꿀 폴더: 나무 ⋯ 메뉴에서 고른 폴더(state.lookRow), 아니면 고르기 줄의 한 폴더.
const lookTarget = () => state.lookRow || pickedRows()[0];
const lookMenu = createAnchoredMenu({id: 'fxLookMenu', className: 'od-link-menu', label: '폴더 색', historyKey: 'kptuFilesLookMenu',
  key: t => t.dataset.fxLookFor || 'x', onClose: () => { lookMode.onClose(); if (!lookMode.active('x')) state.lookRow = null; },
  render: () => { const r = lookTarget(); return r?.is_folder ? colorChoiceHtml(folderLook.color(r.source, r.item_id)) + '<p class="od-link-status">이 색·순서는 이 앱에서만 보여요</p>' : ''; },
  onAction: b => {
    const r = lookTarget();
    if (!r?.is_folder) return;
    const picked = lookMode.pick('x', b);
    if (picked !== undefined) lookSave(() => folderLook.setColor(rt(), r.source, r.item_id, picked), '폴더 색을 저장하지 못했어요.');
  }});
fxLookMade = true;
function lookSave(job, failText) { return job().catch(() => notify(`${failText} 잠시 뒤 다시 해 주세요.`, {error: true})); }
function lookDo(act, button) {
  const p = P(), r = pickedRows(p)[0];
  if (!r?.is_folder) return;
  if (act === 'tint') { state.lookRow = null; lookMode.begin('x', button, lookMenu); return; }
  lookSave(() => folderLook.step(rt(), r.source, lookSibs(p), r.item_id, act === 'up' ? -1 : 1), '폴더 순서를 저장하지 못했어요.');
}
// 고르기 막대 공용 단추(클라우드·내 PC 줄이 같은 단추): 한 칸 [복사][옮기기], 두 칸 '→ 오른쪽에 복사 / → 옮기기'(PC는 키 이름), 고르기 풀기 ✕.
// UI-고르기막대(S69-85): 모양은 공용 막대(select-bar-model.mjs sbActHtml · base-ui.css .kptu-selbar) — 왼쪽 [✕] 'N개', 오른쪽 아이콘 + 짧은 글자, 휴지통 맨 끝.
//   폭이 모자라면 select-bar.js가 아이콘만 → 덜 쓰는 것부터 ⋯로 접는다(rank가 클수록 먼저 접힘: 위로·아래로 > 색 > 이름 > 자료실로 > 별표 > 옮기기 > 복사).
const COPY_CUT_HTML = sbActHtml({attrs: 'data-fx-copy', icon: 'copy', label: '복사', rank: 5}) + sbActHtml({attrs: 'data-fx-cut', icon: 'move', label: '옮기기', rank: 10});
const UNPICK_HTML = sbCloseHtml('data-fx-unpick');
const renameHtml = keys => sbActHtml({attrs: 'data-fx-rename', icon: 'rename', label: `이름 바꾸기${keys ? ' (F2)' : ''}`, rank: 40});
const starHtml = p => sbActHtml({attrs: 'data-fx-star', icon: 'star', label: starLabel(pickedRows(p)).replace(/^[☆★]\s*/, ''), rank: 20}); // 별 모양은 아이콘이 맡는다
const countHtml = (text, title = '') => `<span class="fx-bar-t kptu-sb-count"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`;
// S53-12 메뉴 모양 통일(⋯ 메뉴와 같은 규칙): 고르기 막대의 [휴지통]도(S73-121: 미리보기 아래 줄은 없앰) 지금 못 보내면(폰에 쓸 수 없음 'ph' · 바구니 PC 앱이 휴지통을 모름 'pc')
// 숨기지 않고 흐리게(aria-disabled) 두고, 누르면 이유·할 일 한 줄(offText — ⋯ 메뉴의 흐린 [휴지통]과 같은 글). 실제로 막는 것은 지금처럼 앱·바구니 문이다.
//   흐린 단추는 같은 자리의 켜진 [휴지통] 글을 그대로 쓰고 표시만 더한다(모양을 새로 만들지 않음).
const trashHtml = (keys = false) => sbActHtml({attrs: 'data-fx-trash', icon: 'trash', label: `삭제${keys ? ' (Del)' : ''}`, danger: true});
const PH_TRASH_HTML = trashHtml();
const trashOff = (html, code) => html.replace(/data-fx-trash(?=[\s>])/, m => `${m} aria-disabled="true" data-fx-off="${code}"`);
// S73-121: 손가락 화면의 목록 줄(⋯가 없는 줄 — 폰·폴드 두 칸·찾기 결과)은 상세 창이 없어졌으니, 파일 하나를 고르면 막대 ⋯ 안에 [받기]·[공유](상세 창에 있던 것).
const oneFileHtml = p => {
  const rows = tapOpens() ? pickedRows(p) : [];
  if (rows.length !== 1 || rows[0].is_folder || rows[0].source === PC) return '';
  return sbActHtml({attrs: 'data-fx-save-one', label: MENU_WORDS.download, more: true}) + (canShare() ? sbActHtml({attrs: 'data-fx-share-one', label: '공유', more: true}) : '');
};
const sendButtonsHtml = (i, off, keys) => ['copy', 'move'].map(m => sbActHtml({attrs: `data-fx-send="${m}"${off}`, icon: m === 'copy' ? 'copy' : 'send', label: `${sendLabel(i, m, VERT())}${keys ? (m === 'copy' ? ' (F5)' : ' (F6)') : ''}`, rank: m === 'copy' ? 5 : 10})).join('');
// S69-89 UI-고르기모드통일(명진 11/25): 고른 줄이 있으면(= 고르기 모드) 폰·브라우저 뒤로가기 한 번 = 고른 것을 모두 풀고 이 화면에 그대로(공용 select-mode.js createBackLayer).
// 열린 메뉴·창은 라우터 겹 차례대로 먼저 닫힌다. 옮기는 중(state.busy)에는 풀지 않고 겹으로 돌아간다.
const pickBack = createBackLayer('files-pick', {canLeave: () => !state.busy, onBack: () => { for (const p of state.panes) { p.picked.clear(); p.anchor = ''; } for (const p of state.panes) paintPicks(p); }});
function paintBar() { return keepFxMenus(() => { paintBarNow(); const bar = $('[data-fx-bar]'); bindSelectBarMenu(bar, {count: fxBarCount, rows: fxBarRows}); fitSelectBar(bar); }); }
// PCM3(2026-12-09 사용자 결정, 대안 ①): 막대 [메뉴] = 고른 줄의 우클릭 메뉴(여러 개면 막대 동작만 — 공용 select-bar.js). 여기서는 '고른 줄'과 개수만 알려 준다.
// 고른 줄 = 지금 칸의 목록 줄·나무 줄(폰·폴드 나무). 붙여 넣기·옮기는 중에는 0개(단추 없음).
function fxBarCount() { return state.busy || state.clip ? 0 : P().picked.size; }
function fxBarRows() {
  // 지금 칸의 목록 줄 먼저 + 나무 줄(같은 것이 두 곳에 보이면 공용 막대는 맨 앞 = 막대가 속한 목록 줄의 메뉴를 연다, PCM4).
  const pane = paneEl(P()), list = pane ? [...pane.querySelectorAll('[data-fx-row].fx-picked')] : [];
  return [...list, ...[...(root?.querySelectorAll('.ft-row .ft-main.fx-picked') || [])].filter(b => !list.includes(b))];
}
// 막대 내용이 같으면 그대로 둔다: 고른 채로 뒤에서 다시 그려도 막대 단추의 초점이 남는다. 공용 막대가 넣은 [메뉴]·⋯(select-bar.js)도 그대로라 patchHtml로 견주지 않는다.
function drawBar(bar, html) {
  if (bar.fxHtml === html && !!bar.firstChild === !!html) return;
  // 내용이 달라져 새로 그릴 때(별표 ↔ 별표 빼기 등) 초점은 같은 일을 하는 새 단추로 — 키보드로 누른 자리가 사라지지 않게.
  const f = document.activeElement, act = f && bar.contains(f) ? f.getAttributeNames().find(n => n.startsWith('data-fx-')) : '';
  const at = act ? `[${act}="${CSS.escape(f.getAttribute(act))}"]` : '';
  bar.innerHTML = html; bar.fxHtml = html;
  if (at) bar.querySelector(at)?.focus({preventScroll: true});
}
function paintBarNow() {
  pickBack.sync(state.panes.some(p => p.picked.size));
  const bar = $('[data-fx-bar]');
  if (!bar) return;
  const p = P(), n = p.picked.size, clip = state.clip;
  if (state.busy) {
    bar.hidden = false;
    drawBar(bar, `<span class="fx-bar-t kptu-sb-count" role="status">${esc(state.busy)}</span>`);
    return;
  }
  if (clip) {
    const here = hereDest();
    const copy = clip.mode === 'copy';
    const ok = here && !pcWhy(clip.rows, here) && (copy ? xferPlan(clip.rows, here, 'copy').ok.length > 0 : moveTargetOk(clip.rows, here));
    bar.hidden = false;
    drawBar(bar, sbCloseHtml('data-fx-uncut', '취소') + countHtml(`${clip.rows.length}개 ${copy ? '복사하는' : '옮기는'} 중 · ${ok ? '이 폴더로' : `${copy ? '복사할' : '옮길'} 폴더를 여세요`}`)
      + sbActHtml({attrs: `data-fx-paste${ok ? '' : ' disabled'}`, icon: 'paste', label: copy ? '여기에 복사' : '여기로 옮기기'}));
    return;
  }
  bar.hidden = !n;
  if (!n) { drawBar(bar, ''); return; }
  // 내 PC 줄: 옛 바구니 문이면 보기·열기만. 0.4.0+ 문이면 클라우드로 [복사][옮기기](두 칸은 반대 칸으로 — 반대 칸이 클라우드 폴더일 때).
  //   이름·휴지통은 다음 판(FILES-내PC쓰기)이라 두지 않는다.
  if (hasPc(pickedRows(p))) {
    if (!pcWrite()) {
      drawBar(bar, UNPICK_HTML + countHtml(`${n}개 · ${SOURCE_NAME[PC]} · 보기·열기만`, PC_READONLY_TEXT) + trashOff(PH_TRASH_HTML, 'pc'));
      return;
    }
    const i = state.cur, dest = two() ? oppDest() : null, keys = WIDE.matches;
    const why = two() ? (dest ? pcWhy(pickedRows(p), dest) : `${side(i ^ 1)} 칸에서 받을 ${pcEdit() ? '' : '클라우드 '}폴더를 여세요`) : '';
    const off = why ? ` disabled title="${esc(why)}"` : '';
    // 0.5.0+ 문(FILES-내PC쓰기)이면 클라우드 막대와 같은 [이름][휴지통]도.
    const edit = pcEdit() ? (n === 1 ? renameHtml(two() && keys) : '') + trashHtml(two() && keys) : trashOff(PH_TRASH_HTML, 'pc');
    drawBar(bar, UNPICK_HTML + countHtml(`${n}개 · ${SOURCE_NAME[PC]}`) + (two() ? sendButtonsHtml(i, off, keys) : COPY_CUT_HTML) + TOLIB_BTN + edit);
    return;
  }
  // 폰 파일을 고르면 '클라우드에 복사'(받을 곳 창 / 두 칸이면 반대 칸이 클라우드 폴더일 때). 폰에 쓸 수 있는 앱이면 [옮기기]도(S52-43 ②, 복사 뒤 폰 원본 휴지통).
  //   S53-8: 폰에 쓸 수 있으면 받을 곳에 이 폰도(폰 안끼리) — 단추는 [복사], 반대 칸이 이 폰 폴더여도 된다.
  if (hasPhone(pickedRows(p))) {
    const i = state.cur, dest = two() ? oppDest() : null, ok = dest && dest.source !== PC && (dest.source !== PH || phoneWrite());
    const off = ok ? '' : ` disabled title="${esc(side(i ^ 1))} 칸에서 받을 ${phoneWrite() ? '' : '클라우드 '}폴더를 여세요"`;
    drawBar(bar, UNPICK_HTML + countHtml(`${n}개 · ${SOURCE_NAME[PH]}`)
      + (two() ? sbActHtml({attrs: `data-fx-send="copy"${off}`, icon: 'copy', label: sendLabel(i, 'copy', VERT()), rank: 5})
        + (phoneWrite() ? sbActHtml({attrs: `data-fx-send="move"${off}`, icon: 'send', label: sendLabel(i, 'move', VERT()), rank: 10}) : '')
        : sbActHtml({attrs: 'data-fx-copy', icon: 'copy', label: phoneWrite() ? '복사' : '클라우드에 복사', rank: 5}) + (phoneWrite() ? sbActHtml({attrs: 'data-fx-cut', icon: 'move', label: '옮기기', rank: 10}) : '')) + TOLIB_BTN + oneFileHtml(p)
      + (phoneWrite() ? (n === 1 ? renameHtml(false) : '') + PH_TRASH_HTML : trashOff(PH_TRASH_HTML, 'ph')));
    return;
  }
  if (two()) {
    // 시안 ⑥⑧: '✕ N개 (왼쪽) · [→ 오른쪽에 복사] [→ 옮기기] [이름] [휴지통]' — 받을 곳 창 없이 반대 칸으로. PC는 키 이름을 함께.
    const i = state.cur, dest = oppDest(), keys = WIDE.matches;
    // 반대 칸이 내 PC면 바구니 문이 받을 수 있을 때만(0.4.0+ · 드라이브나 폴더를 연 칸).
    const why = dest ? pcWhy(pickedRows(p), dest) : `${side(i ^ 1)} 칸에서 받을 폴더를 여세요`;
    const off = why ? ` disabled title="${esc(why)}"` : '';
    drawBar(bar, UNPICK_HTML + countHtml(`${n}개 (${side(i)})`) + enterPickedHtml(p) + sendButtonsHtml(i, off, keys)
      + TOLIB_BTN + (n === 1 ? renameHtml(keys) : '') + lookButtonsHtml(p) + starHtml(p) + oneFileHtml(p) + trashHtml(keys));
    return;
  }
  // 시안 ③: '✕ N개 · [복사] [옮기기] [자료실로] [이름] [별표] [휴지통]'(쓰지 않는 ⋯는 두지 않는다 — ⋯는 폭이 모자랄 때만).
  drawBar(bar, UNPICK_HTML + countHtml(`${n}개`) + enterPickedHtml(p) + COPY_CUT_HTML + TOLIB_BTN
    + (n === 1 ? renameHtml(false) : '') + lookButtonsHtml(p) + starHtml(p) + oneFileHtml(p) + PH_TRASH_HTML);
}
// UI-폴더줄크기(S69-99): 손가락 화면·좁은 폭 목록 칸(⋯가 없는 줄 — 폰 두 칸·좁은 폴드)에서 폴더 하나를 꾹 눌러(마우스는 Ctrl+누르기·우클릭) 고르면 막대 첫 단추 [들어가기](전의 두 손가락 벌리기 대신).
// ⋯가 있는 줄(나무·'그 폴더만')은 ⋯ 첫 줄 [이 폴더로 들어가기], PC는 우클릭 같은 메뉴.
function enterPickedHtml(p) {
  if (p.picked.size !== 1 || !(TOUCH.matches || !window.matchMedia('(min-width:761px)').matches)) return ''; // 우클릭 메뉴가 없는 폭(row-menu.js appMenuPoint)·손가락 화면
  const r = pickedRows(p)[0];
  return r?.is_folder ? sbActHtml({attrs: 'data-fx-enter-picked', icon: 'folder', label: '들어가기', title: FOLDER_ENTER_LABEL, rank: 1}) : '';
}
function paintPicks(p = P()) {
  for (const b of paneEl(p)?.querySelectorAll('[data-fx-row]') || []) {
    const on = p.picked.has(b.dataset.fxRow);
    b.classList.toggle('fx-picked', on);
    b.setAttribute('aria-selected', String(on || b.dataset.fxRow === p.sel));
  }
  if (p === state.panes[0]) paintTreePicks();
  paintBar();
}
// S69-75: 폰 나무 줄의 고름 표시(목록 줄과 같은 fx-picked·aria-selected). 나무를 다시 그릴 때도 칠한다(paintMainTreeBody).
function paintTreePicks() {
  const tree = $('[data-fx-tree]'), picked = !two() ? state.panes[0].picked : null;
  for (const b of tree?.querySelectorAll('[data-fx-tog], [data-fx-tfile], .ft-row[data-fx-fold] > .ft-main[data-fx-go]') || []) {
    if (b.closest('[data-fx-ptree]')) continue;
    const key = treeTapKey(b), on = !!picked?.has(key);
    b.classList.toggle('fx-picked', on);
    if (on) b.setAttribute('aria-selected', 'true'); else b.removeAttribute('aria-selected');
  }
}
function togglePick(key) {
  const p = P();
  if (p.picked.has(key)) p.picked.delete(key); else p.picked.add(key);
  p.anchor = key; paintPicks(p);
}
// S69 LONGPRESS-선택(2026-11-24 명진): 폰 꾹 누르기는 그 줄을 고르기만 한다(이미 골랐으면 그대로 — 공용 규칙 select-mode.js holdPick). 풀기는 줄 누르기·네모 칸.
function holdPickRow(key) {
  const p = P();
  p.picked = holdPick(p.picked, [key]);
  p.anchor = key; paintPicks(p);
}
function rangePick(key) {
  const p = P(), keys = [...(paneEl(p)?.querySelectorAll('[data-fx-row]') || [])].map(b => b.dataset.fxRow);
  for (const k of pickRange(keys, p.anchor || p.sel, key)) p.picked.add(k);
  paintPicks(p);
}
function unpick(p = P()) { p.picked.clear(); p.anchor = ''; paintPicks(p); }
// 서버가 돌려준 바뀐 줄을 보이는 칸마다 입힌다(sync와 같은 길). 찾기·묶음 화면은 서버에서 다시 읽는다.
async function applyWrite(d, touched = []) {
  const changed = Array.isArray(d?.changed) ? d.changed : [], removed = Array.isArray(d?.removed) ? d.removed : [];
  const gone = new Set(removed.map(x => `${x.source}:${x.id}`));
  for (const p of state.panes) for (const k of gone) p.picked.delete(k);
  // 지운 줄은 고른 것에서도 빠진다 → 막대 숫자를 바로 고친다(write()의 마무리 그리기는 이보다 먼저 돈다).
  paintBar();
  if (state.preview && gone.has(state.preview.key)) closePreview();
  else if (state.preview) { const c = changed.find(x => rowKey(x) === state.preview.key); if (c) { state.preview.row = {...state.preview.row, ...c}; paintPreview(); } }
  // 큰 폴더(이어 받는 중)에 방금 들어온 파일: 받은 줄 뒤쪽이어도 바로 보이게 적어 둔다. 나가거나 지운 것은 뺀다.
  for (const x of removed) for (const m of state.extras.values()) m.delete(x.id);
  for (const c of changed) {
    for (const m of state.extras.values()) m.delete(c.item_id);
    const k = folderKey(c.source, c.parent_id ?? null), e = state.views.get(k);
    if (!c.is_folder && !c.trashed && e && !e.small) { if (!state.extras.has(k)) state.extras.set(k, new Map()); state.extras.get(k).set(c.item_id, {starred: false, library_doc_id: null, ...c}); }
  }
  for (const key of touched) if (state.children.has(key)) { const [source, ...rest] = key.split(':'); loadChildren(source, rest.join(':') || null); }
  const work = [];
  let patched = false;
  for (const p of panesOn()) {
    if (p.query) { refind(p); continue; }
    const w = p.where;
    if (!w) continue;
    if (p.paged) {
      // 지운 줄은 답을 기다리지 않고 바로 뺀다. 나머지(개수·차례·뒤에서 올라온 줄)는 판 견주기 한 번으로.
      if (p.rows.some(r => gone.has(rowKey(r)))) { p.rows = p.rows.filter(r => !gone.has(rowKey(r))); paintList(p); }
      if ([...changed, ...removed].some(x => x?.source === w.source)) work.push(loadList(p, {quiet: true}));
      continue;
    }
    if (w.shelf || touchesCounts(p.rows, w, changed, removed)) { work.push(loadList(p, {quiet: true})); continue; }
    const next = applyChanges(p.rows, w, changed, removed);
    // 바뀐 줄만 제자리에서 고친다(맞추기 sync와 같은 규칙): 그 폴더의 기억(나무 줄·다시 열 때 먼저 그리는 줄)과 개수도 같은 줄로 — 큰 폴더를 통째로 다시 받지 않는다.
    if (next !== p.rows) {
      p.rows = next;
      if (w.source && !p.part) { rememberRows(w.source, w.parent, next); recordCounts(p, state.scope); patched = true; }
      paintList(p);
    }
  }
  if (patched) paintTree();
  await Promise.all(work);
}
function rememberRows(source, parent, rows) {
  const k = folderKey(source, parent);
  state.children.set(k, rows.filter(r => r.is_folder));
  state.files.set(k, rows.filter(r => !r.is_folder && !isLockedItem(r)));
}
async function write(action, body, label, {timeoutMs = 60000} = {}) {
  if (state.busy || state.run) return null;
  const scope = state.scope;
  state.busy = label; paintBar(); paintTop();
  try {
    return await rt().api(FN, {method: 'POST', body: {action, ...body, confirm: true}, singleFlight: false, timeoutMs});
  } catch (e) {
    if (state.scope === scope) notify(writeErrorText(codeOf(e)), {error: true, record: false});
    return null;
  } finally {
    if (state.scope === scope) { state.busy = ''; paintBar(); paintTop(); }
  }
}
// 폰 줄·폰 받을 곳이 낀 일: 새 폴더·이름·휴지통(write)은 앱 3-③ 판이면 한다. 옮기기는 아직 없다. 막을 때 한 줄 안내.
const hasPhone = rows => (rows || []).some(r => r?.source === PH);
// 내 PC 줄·내 PC 받을 곳이 낀 일: 복사·옮기기는 pcXferWhy가 되는 것만 통과(0.4.0+ 문, 내 PC ↔ 클라우드).
//   write = 내 PC 안 이름·새 폴더·휴지통 — 다음 판(FILES-내PC쓰기)이라 막는다. 막을 때 한 줄 안내.
const hasPc = rows => (rows || []).some(r => r?.source === PC);
function pcStop(rows, dest, {write = false} = {}) {
  if (!hasPc(rows) && dest?.source !== PC) return false;
  const why = write ? (pcEdit() ? '' : pcWrite() ? PC_WRITE_LATER_TEXT : PC_READONLY_TEXT) : pcWhy(rows, dest);
  if (!why) return false;
  notify(why, {record: false});
  return true;
}
// 폰 ↔ 클라우드 옮기기(S52-43 ② FILES-저장소사이): 앱이 폰에 쓸 수 있을 때, 보낼 것이 모두 폰 파일이고 받을 곳이 클라우드(아직 안 골랐으면 통과)
//   이거나, 모두 클라우드 줄이고 받을 곳이 이 폰일 때. S53-8: 폰 안끼리도(복사 뒤 원본 폰 휴지통). 섞어 보내기는 없다.
const phoneMoveOk = (rows, dest) => phoneWrite() && ((rows.every(r => r.source === PH) && (!dest || SOURCES.includes(dest.source) || dest.source === PH))
  || (rows.every(r => SOURCES.includes(r.source)) && dest?.source === PH));
function phoneStop(rows, dest, {write = false} = {}) {
  if (pcStop(rows, dest, {write})) return true;
  if (!hasPhone(rows) && dest?.source !== PH) return false;
  if (write && phoneWrite()) return false;
  if (!write && phoneMoveOk((rows || []).filter(Boolean), dest)) return false;
  notify(write ? PHONE_OLD_APP_TEXT : PHONE_MOVE_TEXT, {record: false});
  return true;
}
// 폰(·내 PC)에 쓴 뒤: 그 폴더를 보고 있는 칸·나무·[최근]을 앱(·바구니 문)에서 다시 읽는다(폰·PC 목록은 화면 메모리만).
async function phoneRefresh(dirs, {gone = [], source = PH} = {}) {
  const set = new Set((dirs || []).map(d => d || null));
  if (state.preview && gone.includes(state.preview.key)) closePreview();
  for (const p of state.panes) for (const k of gone) p.picked.delete(k);
  for (const d of set) if (state.children.has(folderKey(source, d))) loadChildren(source, d);
  const work = [];
  for (const p of panesOn()) {
    const w = p.where;
    if (!w || p.query) continue;
    if (w.source === source && set.has(w.parent || null)) work.push(loadList(p, {quiet: true}));
  }
  paintBar();
  await Promise.all(work);
}
// 폰 쓰기 한 번(새 폴더·이름·휴지통): 막대에 '… 중' → 앱 답 → 실패면 한 줄.
// quiet = 실패해도 알림을 띄우지 않고 앱 답을 그대로 돌려준다(부른 곳이 한 줄로 묶어 알린다).
async function phoneOp(body, label, {quiet = false} = {}) {
  if (state.busy || state.run) return null;
  const scope = state.scope;
  state.busy = label; paintBar(); paintTop();
  try {
    const d = await phone.op(body);
    if (state.scope !== scope) return null;
    // S53-7: 실패든 일부만 됐든 앱이 준 이유(refused·direct·missing…)를 한 줄로. 옛 앱(del 없음)의 막연한 실패는 새 판 안내.
    const del = phone.state.del === true;
    if (quiet) return d;
    if (!d.ok) { notify(phoneWriteText(d.error, {del}), {error: true, record: false}); return null; }
    if (d.error) notify(phoneWriteText(d.error, {del}), {error: true, record: false});
    return d;
  } finally {
    if (state.scope === scope) { state.busy = ''; paintBar(); paintTop(); }
  }
}
// 내 PC 쓰기 한 번(이름·새 폴더·옮기기·복사·휴지통, FILES-내PC쓰기 ①): 막대에 '… 중' → 문 답 → 실패면 한 줄(errorText가 pc_ 까닭을 바꾼다).
async function pcOp(run, label) {
  if (state.busy || state.run) return null;
  const scope = state.scope;
  state.busy = label; paintBar(); paintTop();
  try {
    return (await run()) || true;
  } catch (e) {
    if (state.scope === scope) notify(errorText(codeOf(e)), {error: true, record: false});
    return null;
  } finally {
    if (state.scope === scope) { state.busy = ''; paintBar(); paintTop(); }
  }
}
// 이름을 바꾼 내 PC 줄: 미리보기가 그 줄이면 새 경로로 닫고(경로가 줄 열쇠), 고정한 PC 폴더면 고정 목록의 경로도 바꾼다(그 PC에만).
function pcRenamed(r, to) {
  if (r.is_folder && pinsPc.includes(r.item_id)) void setPcPins(pinsPc.map(x => (x === r.item_id ? to : x)));
}
async function renameRow(r, anchor) {
  if (!r || phoneStop([r], null, {write: true})) return;
  const parts = r.is_folder ? {base: r.name, ext: ''} : splitFileName(r.name);
  const v = await askText(anchor, {text: '새 이름', value: parts.base, ok: '바꾸기', max: FILE_BASE_MAX});
  if (v === null) return;
  const chk = checkFileBase(v);
  if (!chk.ok) { notify(chk.message, {error: true, record: false}); return; }
  const name = chk.base + parts.ext;
  if (name === r.name) return;
  // S52-43 ② FILES-저장소사이·되돌리기: 바꾼 뒤 알림의 [되돌리기](5초 남짓) = 원래 이름으로 다시 바꾸기(사람이 누른 것만, 같은 길).
  const label = `이름 바꾸기 '${name}'`;
  if (r.source === PC) {
    const to = await pcOp(() => pc.rename(r.item_id, name), '이름 바꾸는 중');
    if (!to) return;
    await phoneRefresh([pcParent(r.item_id)], {source: PC, gone: [rowKey(r)]}); pcRenamed(r, to);
    notify(writeDoneText('rename'), {label, undo: async () => {
      const back = await pc.rename(to, r.name);
      await phoneRefresh([pcParent(back)], {source: PC, gone: [rowKey({source: PC, item_id: to})]}); pcRenamed({...r, item_id: to}, back);
      return {status: 'restored'};
    }});
    return;
  }
  if (r.source === PH) {
    const d = await phoneOp({op: 'rename', path: r.item_id, name}, '이름 바꾸는 중');
    if (!d) return;
    const dir = phoneParent(r.item_id), now = (dir ? dir + '/' : '') + name;
    await phoneRefresh([dir], {gone: [rowKey(r)]});
    notify(writeDoneText('rename'), {label, undo: async () => {
      const b = await phone.op({op: 'rename', path: now, name: r.name});
      if (!b?.ok) return false;
      await phoneRefresh([dir], {gone: [rowKey({source: PH, item_id: now})]});
      return {status: 'restored'};
    }});
    return;
  }
  const d = await write('rename', {source: r.source, id: r.item_id, name}, '이름 바꾸는 중');
  if (!d) return;
  await applyWrite(d, touchedFolders([r]));
  notify(writeDoneText('rename'), {label, undo: async () => {
    const b = await rt().api(FN, {method: 'POST', body: {action: 'rename', source: r.source, id: r.item_id, name: r.name, confirm: true}, singleFlight: false, timeoutMs: 60000});
    await applyWrite(b, touchedFolders([r]));
    return {status: 'restored'};
  }});
}
async function makeFolder(anchor, where = null) {
  const w = where || P().where;
  if (!w?.source || phoneStop([], w, {write: true})) return;
  const v = await askText(anchor, {text: '새 폴더 이름', value: '', ok: '만들기', max: FILE_BASE_MAX});
  if (v === null) return;
  const chk = checkFileBase(v);
  if (!chk.ok) { notify(chk.message, {error: true, record: false}); return; }
  if (w.source === PC) {
    if (!w.parent) { notify('내 PC에서는 드라이브나 폴더를 열어 주세요', {record: false}); return; }
    const to = await pcOp(() => pc.mkdir(w.parent, chk.base), '폴더 만드는 중');
    if (to) { await phoneRefresh([w.parent], {source: PC}); notify(writeDoneText('mkdir'), {record: false}); }
    return;
  }
  if (w.source === PH) {
    const d = await phoneOp({op: 'mkdir', dir: w.parent || '', name: chk.base}, '폴더 만드는 중');
    if (d) { await phoneRefresh([w.parent]); notify(writeDoneText('mkdir'), {record: false}); }
    return;
  }
  const d = await write('mkdir', {source: w.source, parent: w.parent, name: chk.base}, '폴더 만드는 중');
  if (d) { await applyWrite(d, [folderKey(w.source, w.parent)]); notify(writeDoneText('mkdir'), {record: false}); }
}
// K1 한 규칙(I-6, select-keys.js confirmDelete): 휴지통 보내기 뒤에 [되돌리기] 알림이 없다(클라우드·폰·내 PC 휴지통에서 되살림) — 늘 확인 창을 받는다.
async function trashRows(rows, anchor) {
  const list = rows.filter(Boolean);
  if (!list.length || phoneStop(list, null, {write: true})) return;
  // 내 PC(S52-43 ①): 확인 한 번 → 윈도우 휴지통(파일·폴더, 드라이브는 아님). 다른 곳 줄과 섞여 있으면 따로 하게.
  if (hasPc(list)) {
    if (list.some(r => r.source !== PC)) { notify('내 PC 파일과 다른 곳 파일은 따로 휴지통으로 보내 주세요', {record: false}); return; }
    const items = list.filter(r => r.parent_id);
    if (!items.length) { notify('드라이브는 휴지통으로 보내지 않아요', {record: false}); return; }
    const one = items.length === 1;
    if (!(await confirmDelete({undo: false, ask: () => askConfirm(anchor, {text: one ? `'${items[0].name}'을(를) 휴지통으로 보낼까요?` : `${items.length}개를 휴지통으로 보낼까요?`,
      note: '되돌리기는 윈도우 휴지통에서 합니다', ok: '휴지통으로', danger: true})}))) return;
    let done = 0;
    const gone = [];
    for (const r of items) {
      const ok = await pcOp(() => pc.trash(r.item_id), `휴지통으로 보내는 중 (${done}/${items.length})`);
      if (!ok) break;
      done++; gone.push(r);
    }
    await phoneRefresh([...new Set(gone.map(r => r.parent_id))], {source: PC, gone: gone.map(rowKey)});
    if (gone.some(r => r.is_folder)) for (const r of gone) if (r.is_folder) state.children.delete(folderKey(PC, r.item_id));
    if (done) notify(writeDoneText('trash', {done, failed: items.length - done}), {error: done < items.length, record: false});
    return;
  }
  // 폰 파일: 확인 한 번 → 안드로이드 휴지통. 클라우드 줄과 섞여 있으면 따로 하게.
  // S53-10: 폰 폴더는 안 파일(하위 폴더 포함)을 모두 휴지통으로. FILES-옮기기한도없앰(사용자 결정 "삭제가 내 의도"): 개수 한도 없이 안을 읽고,
  //   0.5.33+ 앱(rmdir)이면 그 뒤 비게 된 폴더(하위 빈 폴더 포함)와 처음부터 빈 폴더를 앱 다리로 지운다 — 빈 폴더만 지우는 다리라 파일은 잃지 않는다.
  //   옛 앱은 지금처럼 폴더가 빈 채로 남는다(PHONE_FOLDER_LEFT_NOTE).
  if (hasPhone(list)) {
    if (list.some(r => r.source !== PH)) { notify('폰 파일과 클라우드 파일은 따로 휴지통으로 보내 주세요', {record: false}); return; }
    const rmdir = phone.state.rmdir === true;
    const folders = list.filter(r => r.is_folder), files = list.filter(r => !r.is_folder), dirs = new Set(files.map(r => phoneParent(r.item_id)));
    // PHONE-폴더휴지통(사용자 결정 2026-11-30, 폰 앱 0.5.35+): 폴더는 폴더째 앱 휴지통(이름 바꾸기 한 번 — 안을 읽지 않는다). 파일은 지금처럼 안드로이드 휴지통.
    if (folders.length && phone.state.apptrash === true) { await phoneAppTrashRows(folders, files, anchor); return; }
    if (folders.length) {
      const scope = state.scope;
      state.busy = '폴더 안 파일을 세는 중'; paintBar();
      try {
        for (const f of folders) {
          let tree;
          try { tree = await treeWalk(f); } catch (e) { notify(`${f.name}: ${phoneWriteText(e?.message, {del: phone.state.del === true})}`, {error: true, record: false}); return; }
          if (state.scope !== scope) return;
          files.push(...tree.files);
          dirs.add(phoneParent(f.item_id)); dirs.add(f.item_id); for (const sub of tree.folders) dirs.add(sub.item_id);
        }
      } finally { if (state.scope === scope) { state.busy = ''; paintBar(); } }
      if (!files.length && !rmdir) { notify(folders.length === 1 ? `'${folders[0].name}' 폴더 안에 보낼 파일이 없어요(${PHONE_FOLDER_LEFT_NOTE})` : `선택한 폴더 안에 보낼 파일이 없어요(${PHONE_FOLDER_LEFT_NOTE})`, {record: false}); return; }
    }
    const ask = phoneTrashAsk({files: files.length, folders: folders.map(r => r.name), one: files[0]?.name, rmdir, filetrash: phone.state.filetrash === true});
    if (!(await confirmDelete({undo: false, ask: () => askConfirm(anchor, {text: ask.text, note: ask.note, ok: rmdir && folders.length ? '삭제' : '휴지통으로', danger: true})}))) return;
    let done = 0, stopped = false;
    const appIds = []; // PF2(폰 앱 0.5.50+): 앱 휴지통(이 폰 › 휴지통)에 들어간 칸 — 문서·한글·폰 색인에 없는 파일
    for (let i = 0; i < files.length; i += PHONE_TRASH_BATCH) {
      const part = files.slice(i, i + PHONE_TRASH_BATCH);
      const d = await phoneOp({op: 'trash', paths: part.map(r => r.item_id)}, `휴지통으로 보내는 중 (${done}/${files.length})`);
      if (!d) { stopped = true; break; }
      done += d.count;
      appIds.push(...d.ids);
      if (d.error) { stopped = true; break; } // 확인 창에서 그만둠·일부 못 감: 이유는 phoneOp가 한 줄로 보였다. 남은 묶음은 보내지 않는다.
    }
    // 파일을 다 보냈을 때만 폴더를 지운다(다리가 빈 폴더만 지우므로 못 보낸 파일이 든 폴더는 어차피 남는다 — 그래도 묻지 않은 일은 하지 않는다).
    let gone = 0, why = '';
    if (rmdir && folders.length && !stopped) {
      for (let i = 0; i < folders.length; i += PHONE_TRASH_BATCH) {
        const part = folders.slice(i, i + PHONE_TRASH_BATCH);
        const d = await phoneOp({op: 'rmdir', paths: part.map(r => r.item_id)}, '폴더 삭제하는 중', {quiet: true});
        if (!d) break;
        gone += d.ok ? d.count : 0; why ||= d.error || '';
      }
    }
    const goneRows = gone >= folders.length ? folders : [];
    if (done || folders.length) await phoneRefresh([...dirs], {gone: [...files, ...goneRows].map(rowKey)});
    for (const f of goneRows) state.children.delete(folderKey(PH, f.item_id));
    if (rmdir && folders.length) {
      if (done || gone || !files.length) notify(phoneFolderDoneText({trashed: done, failed: files.length - done, gone, folders: stopped ? 0 : folders.length}),
        {error: done < files.length || (!stopped && gone < folders.length), note: !stopped && gone < folders.length && why ? phoneWriteText(why) : '', record: false});
      return;
    }
    if (appIds.length) await reloadPhoneTrash();
    if (!done) return;
    const text = writeDoneText('trash', {done, failed: files.length - done}) + (folders.length ? ' · ' + PHONE_FOLDER_LEFT_NOTE : '');
    // 모두 앱 휴지통으로 갔으면 [되돌리기] = 원래 자리로(폴더 [삭제]와 같은 복구). 폰 휴지통으로 간 사진·동영상은 폰 휴지통에서 되돌린다.
    const undo = appIds.length && appIds.length === done ? async () => {
      const d = await phone.op({op: 'restore', ids: appIds});
      await reloadPhoneTrash();
      await phoneRefresh([...dirs]);
      if (!d.ok) notify(phoneWriteText(d.error), {error: true, record: false});
    } : null;
    notify(text, undo ? {deleted: true, error: done < files.length, label: text, undo} : {error: done < files.length, record: false});
    return;
  }
  const ask = trashAsk(list);
  if (!(await confirmDelete({undo: false, ask: () => askConfirm(anchor, {text: ask.text, note: ask.note, ok: '휴지통으로', danger: true})}))) return;
  let done = 0, failed = 0;
  for (const g of groupBySource(list)) {
    let ids = g.rows.map(r => r.item_id);
    while (ids.length) {
      const d = await write('trash', {source: g.source, ids}, `휴지통으로 보내는 중 (${done}/${list.length})`);
      if (!d) { failed += ids.length; break; }
      await applyWrite(d, touchedFolders(g.rows));
      failed += (d.failed || []).length;
      done += ids.length - (d.failed || []).length - (d.left || []).length;
      ids = Array.isArray(d.left) ? d.left : [];
    }
  }
  notify(writeDoneText('trash', {done, failed}), {error: !!failed, record: false});
}
// PHONE-폴더휴지통: 확인 한 번 → 고른 파일은 안드로이드 휴지통(지금 길), 고른 폴더는 폴더째 앱 휴지통 → 나무에서 바로 빠짐 + 알림 [되돌리기](원래 자리로).
async function phoneAppTrashRows(folders, files, anchor) {
  const filetrash = phone.state.filetrash === true;
  const ask = phoneAppTrashAsk({folders: folders.map(r => r.name), files: files.length, filetrash});
  if (!(await confirmDelete({undo: false, ask: () => askConfirm(anchor, {text: ask.text, note: ask.note, ok: '삭제', danger: true})}))) return;
  let fileDone = 0, stopped = false;
  const fileIds = []; // PF2: 앱 휴지통에 들어간 파일 칸(되돌리기 때 폴더와 함께 원래 자리로)
  for (let i = 0; i < files.length; i += PHONE_TRASH_BATCH) {
    const part = files.slice(i, i + PHONE_TRASH_BATCH);
    const d = await phoneOp({op: 'trash', paths: part.map(r => r.item_id)}, `휴지통으로 보내는 중 (${fileDone}/${files.length})`);
    if (!d) { stopped = true; break; }
    fileDone += d.count;
    fileIds.push(...d.ids);
    if (d.error) { stopped = true; break; }
  }
  if (stopped) {
    if (fileDone) await phoneRefresh([...new Set(files.map(r => phoneParent(r.item_id)))], {gone: files.map(rowKey)});
    if (fileIds.length) await reloadPhoneTrash();
    return;
  }
  const ids = [], moved = [];
  let why = '';
  for (let i = 0; i < folders.length; i += PHONE_TRASH_BATCH) {
    const part = folders.slice(i, i + PHONE_TRASH_BATCH);
    const d = await phoneOp({op: 'apptrash', paths: part.map(r => r.item_id)}, '휴지통으로 보내는 중', {quiet: true});
    if (!d) break;
    why ||= d.error || '';
    ids.push(...d.ids);
    moved.push(...part);
  }
  // 못 옮긴 폴더가 있으면 어느 것인지는 다시 읽은 폴더 목록이 맞춘다(사라진 줄 표시는 다 옮겼을 때만 먼저).
  const all = ids.length >= folders.length;
  const dirs = new Set([...files, ...folders].map(r => phoneParent(r.item_id)));
  await phoneRefresh([...dirs], {gone: [...files, ...(all ? folders : [])].map(rowKey)});
  if (all) for (const f of folders) state.children.delete(folderKey(PH, f.item_id));
  await reloadPhoneTrash();
  if (!ids.length) { notify(phoneWriteText(why || 'write'), {error: true, record: false}); return; }
  const names = moved.slice(0, ids.length).map(r => r.name);
  const text = phoneAppTrashDoneText({names, failed: folders.length - ids.length}) + (fileDone ? ` · 파일 ${fileDone}개 ${filetrash ? '' : '폰 '}휴지통으로` : '');
  notify(text, {deleted: true, error: !all, note: !all && why ? phoneWriteText(why) : '', label: text, undo: async () => {
    const d = await phone.op({op: 'restore', ids: [...ids, ...fileIds]});
    await reloadPhoneTrash();
    await phoneRefresh([...dirs]);
    if (!d.ok) notify(phoneWriteText(d.error), {error: true, record: false});
  }});
}
// 잘라 붙이기·복사해 붙이기(PC Ctrl+X·Ctrl+C → 폴더를 열고 Ctrl+V / [여기로 옮기기·여기에 복사]).
function cutRows(rows, mode = 'move') {
  const list = rows.filter(Boolean);
  if (!list.length || pcStop(list) || (mode === 'move' && phoneStop(list))) return;
  if (mode === 'move') { const chk = moveCheck(list); if (!chk.ok) { notify(chk.reason, {error: true, record: false}); return; } }
  state.clip = {rows: list, keys: list.map(rowKey), mode};
  P().picked.clear(); paintLists(); paintBar();
}
function uncut() { state.clip = null; paintLists(); paintBar(); }
// 잘라 둔 줄(흐리게)은 두 칸 모두에 보일 수 있다.
function paintLists() { for (const p of panesOn()) paintList(p); }
function pasteClip(dest, anchor) {
  const c = state.clip;
  if (!c) return;
  if (c.mode === 'copy') { state.clip = null; paintLists(); paintBar(); xferRun('copy', c.rows, dest); }
  else moveRows(c.rows, dest, anchor);
}
// 끌어 놓기·붙여 넣기 옮기기: 받을 곳 창과 같은 길(xferRun)로. 다른 저장소로 옮기는 것은 원본이 휴지통으로 가므로 한 번 묻는다.
async function moveRows(rows, dest, anchor) {
  const list = rows.filter(Boolean);
  if (phoneStop(list, dest) || !moveTargetOk(list, dest)) return;
  const away = list.filter(r => r.source !== dest.source);
  if (away.length) {
    const r = away[0], one = away.length === 1;
    const ok = await askConfirm(anchor, {text: one ? `'${r.name}'을(를) ${SOURCE_NAME[dest.source]}로 옮길까요?` : `${away.length}개를 ${SOURCE_NAME[dest.source]}로 옮길까요?`, ok: '옮기기',
      note: `똑같이 옮겨졌는지 맞춘 뒤 원본은 ${[...new Set(away.map(x => SOURCE_NAME[x.source]))].join('·')} 휴지통으로 보냅니다`});
    if (!ok) return;
  }
  state.clip = null; paintLists(); paintBar();
  await xferRun('move', list, dest);
}

// ---------- 복사·옮기기: 받을 곳 창(시안 ④) · 같은 이름·큰 파일 묻기(H-3·H-4) · 전송 줄(시안 ⑤ 아래 줄) ----------
// 받을 곳 창은 하단바 위로 열리고(뒤로가기 한 번 = 닫힘), 맨 위 '최근 보낸 곳' 칩 3개(서버 view_prefs.files_dest_recent), 켜진 저장소 나무, [새 폴더][여기에 복사/옮기기].
// 보내기는 한 번에 하나씩 차례로(서버가 1개씩 받음, 같은 클라우드 옮기기만 move 한 번에 200개). 쓰기는 모두 사람이 누른 것(confirm:true).
let destLayer = null;
// 받을 곳 창의 저장소: 클라우드 + (폰에 쓸 수 있고, 보내는 것이 클라우드 파일이면) '이 폰' + (바구니 문 0.4.0+이고 클라우드 파일이면) '내 PC'.
//   내 PC 파일은 클라우드로만 보낸다.
const destSources = rows => {
  if (hasPc(rows)) return pcEdit() ? [...cloudOn(), PC] : cloudOn(); // 0.5.0+ 문이면 내 PC 안으로도(FILES-내PC쓰기)
  // S53-8: 폰 줄도 폰에 쓸 수 있으면 '이 폰' 안으로(폰 안끼리 복사·옮기기).
  const base = phoneWrite() && (!hasPhone(rows) || rows.every(r => r.source === PH)) ? onSources().filter(s => s !== PC) : cloudOn();
  return pcWrite() && !hasPhone(rows) ? [...base, PC] : base;
};
const destKey = d => d ? folderKey(d.source, d.parent) : '';
function openDest(mode, rows) {
  const list = (rows || []).filter(Boolean);
  if (!list.length || pcStop(list) || (mode === 'move' && phoneStop(list))) return;
  if (state.run) { notify('보내는 중이에요. 끝난 뒤 다시 해 주세요.', {record: false}); return; }
  const on = destSources(list), here = hereDest();
  const dest = here && on.includes(here.source) ? here : null;
  // S54-07 FILES-받을곳창접힘: 저장소가 모두 접힌 채 연다(펼치기는 로고 단추). 지금 폴더는 미리 고른 받을 곳이라 아래 '받을 곳' 줄에서 바로 보낸다. 접힘은 기억하지 않는다.
  const open = new Set();
  const p = P();
  state.xfer = {mode, rows: list, dest, open, names: new Map(p.trail.map(t => [folderKey(p.where?.source, t.item_id), t.name]))};
  for (const s of on) if (!state.children.has(folderKey(s, null))) loadChildren(s, null);
  destLayer ||= window.KPTURouter?.layer?.open('files-dest', {reopen: () => paintDest(), close: () => { destLayer = null; dropDest(); return true; }}) || null;
  paintDest();
  $('[data-fx-dest] [data-fx-dest-close]')?.focus({preventScroll: true});
}
function dropDest() {
  const x = state.xfer; state.xfer = null;
  if (state.ask && x) { const a = state.ask; state.ask = null; a.resolve({choice: 'skip', all: true, closed: true}); }
  paintDest(); paintAsk();
}
// 닫기 단추·보내기 시작: 창을 먼저 닫고(그리기 주인은 이 파일), 뒤로가기 칸(router layer)도 놓는다. 뒤로가기로 닫힐 때는 layer의 close가 dropDest를 부른다.
function closeDest() { const l = destLayer; destLayer = null; dropDest(); l?.close(); }
const recentDests = () => { const v = viewPrefs.get?.('files_dest_recent'); return Array.isArray(v) ? v : []; };
function destNameOf(dest) {
  if (!dest?.parent) return destName(dest);
  const known = state.xfer?.names.get(destKey(dest));
  if (known) return destName(dest, known);
  for (const p of state.panes) { const t = p.where?.source === dest.source && p.trail.find(x => x.item_id === dest.parent); if (t) return destName(dest, t.name); }
  for (const list of state.children.values()) { const f = list.find(r => r.source === dest.source && r.item_id === dest.parent); if (f) return destName(dest, f.name); }
  return destName(dest, '폴더');
}
// UI-폴더펼치면위로(S61-7): 받을 곳 창은 통째로 다시 그린다 — 나무를 내려 둔 자리는 공용 부품(ftKeepPlace)이 지킨다.
function paintDest() { const box = $('[data-fx-dest]'); return box ? ftKeepPlace(box, () => paintDestNow(box)) : undefined; }
function paintDestNow(box) {
  const dim = $('[data-fx-dim]');
  const x = state.xfer;
  if (!x) { box.hidden = true; box.innerHTML = ''; if (dim) dim.hidden = true; root.classList.remove('fx-dest-open'); return; }
  box.hidden = false; if (dim) dim.hidden = false; root.classList.add('fx-dest-open');
  const on = destSources(x.rows), cur = destKey(x.dest);
  const chips = recentDests().filter(d => on.includes(d.source) && recentDestOf(d)).map(d => ({key: destKey(recentDestOf(d)), name: d.name, on: destKey(recentDestOf(d)) === cur,
    icon: d.source === 'gd' ? brandIconSvg('gdrive', {size: 12}) : brandIconSvg('onedrive', {size: 12})}));
  const rows = treeRows({sources: on, children: state.children, open: x.open, order: lookOrder}).filter(r => r.type !== 'shelf');
  const tree = rows.map(r => {
    const key = r.key, sel = key === cur;
    // S51-25 FOLDER-세모0: 받을 곳 창 나무도 공용 줄 — 세모 없이 아이콘 단추(폴더 = 열린/닫힌 그림, 저장소 = 로고)가 펼치기·접기, 이름 = 받을 곳 고르기.
    const name = r.type === 'root' ? SOURCE_NAME[r.source] : r.name;
    return ftFolderRowHtml({name, depth: r.depth, open: r.open, hasContent: r.hasKids, current: sel, className: r.type === 'root' ? 'fx-root' : '',
      color: r.type === 'root' ? null : folderLook.color(r.source, r.id), icon: r.type === 'root' ? treeIconHtml(r.source, {className: 'ft-ico'}) : null,
      mainAttrs: {'data-fx-dest-pick': key, 'data-fx-dest-name': name}, toggle: {attrs: {'data-fx-dest-twist': key}, label: `${name} ${r.open && r.hasKids ? '접기' : '펼치기'}`}});
  }).join('');
  // '내 PC' 맨 위(드라이브 목록)는 받을 곳이 아니다(드라이브나 폴더를 골라야 함).
  const can = !!x.dest && !state.ask && !(x.dest.source === PC && !x.dest.parent);
  // S69-62: 창 모양은 공용 부품 하나(folder-dest-sheet.mjs) — 자료실·노트·사진의 폴더 고르기도 같은 HTML을 쓴다.
  patchHtml(box, destSheetHtml({title: destTitle(x.rows.length, x.mode), chips, tree, wait: waitHtml({rows: 3}), slot: state.ask ? askHtml(state.ask) : '',
    at: x.dest ? SOURCE_NAME[x.dest.source] + (x.dest.parent ? ' › ' + destNameOf(x.dest) : '') : '', canMk: can, canGo: can, goLabel: destButton(x.mode)}));
}
function pickDest(key, name) {
  const x = state.xfer, d = destOf(key);
  if (!x || !d || state.ask) return;
  x.dest = d;
  if (d.parent && name) x.names.set(key, name);
  x.open.add(key);
  fillFolder(d.source, d.parent);
  paintDest();
}
function toggleDest(key) {
  const x = state.xfer;
  if (!x) return;
  if (x.open.has(key)) x.open.delete(key); else { x.open.add(key); const d = destOf(key); if (d) fillFolder(d.source, d.parent); }
  paintDest();
  root.querySelector(`[data-fx-dest-twist="${CSS.escape(key)}"]`)?.focus({preventScroll: true});
}
async function destMkdir(anchor) {
  const x = state.xfer, d = x?.dest;
  if (!d) return;
  const v = await askText(anchor, {text: '새 폴더 이름', value: '', ok: '만들기', max: FILE_BASE_MAX});
  if (v === null || state.xfer !== x) return;
  const chk = checkFileBase(v);
  if (!chk.ok) { notify(chk.message, {error: true, record: false}); return; }
  // 같은 이름 폴더는 보내기 전에 막는다 — 다른 '옮길 곳' 창과 같은 검사(folder-dest-sheet.mjs newFolderProblem, 요청 4195). 읽어 둔 하위 폴더 기준.
  const same = newFolderProblem((state.children.get(folderKey(d.source, d.parent)) || []).map(r => ({id: r.item_id, name: r.name})), null, chk.base);
  if (same) { notify(same, {error: true, record: false}); return; }
  if (d.source === PH) {
    const m = await phoneOp({op: 'mkdir', dir: d.parent || '', name: chk.base}, '폴더 만드는 중');
    if (!m?.path || state.xfer !== x) return;
    await loadChildren(PH, d.parent);
    x.open.add(destKey(d));
    pickDest(folderKey(PH, m.path), chk.base);
    return;
  }
  const r = await write('mkdir', {source: d.source, parent: d.parent, name: chk.base}, '폴더 만드는 중');
  const made = r?.changed?.[0];
  if (!made) return;
  await applyWrite(r, [folderKey(d.source, d.parent)]);
  if (state.xfer !== x) return;
  x.open.add(destKey(d));
  pickDest(folderKey(made.source, made.item_id), made.name);
}
// 같은 이름·큰 파일 묻기: 받을 곳 창이 열려 있으면 그 안, 아니면 하단바 위 작은 칸. 고른 값을 돌려준다({choice:'go'|'skip', all}).
function askHtml(a) {
  return `<div class="fx-ask" role="alertdialog" aria-labelledby="fxAskText"><p id="fxAskText"><b>${esc(a.name)}</b> — ${esc(a.text)}</p>`
    + (a.note ? `<p class="fx-ask-note">${esc(a.note)}</p>` : '')
    + `<div class="fx-ask-opts"><button type="button" class="fx-btn fx-pri" data-fx-ask="go">${esc(a.go)}</button><button type="button" class="fx-btn" data-fx-ask="skip">건너뛰기</button></div>`
    + (a.many ? '<label class="fx-ask-all"><input type="checkbox" data-fx-ask-all> 남은 것도 모두 같게</label>' : '') + '</div>';
}
function paintAsk() {
  const box = $('[data-fx-askbox]');
  if (!box) return;
  const show = !!state.ask && !state.xfer && !state.jobsOpen;
  box.hidden = !show; patchHtml(box, show ? askHtml(state.ask) : ''); // 뒤에서 다시 그려도 초점·'남은 것도 모두 같게' 체크가 남는다
  if (state.jobsOpen) paintJobs();
}
function ask(a) {
  return new Promise(resolve => {
    state.ask = {...a, all: false, resolve};
    paintDest(); paintAsk();
    root.querySelector('[data-fx-ask="go"]')?.focus({preventScroll: true});
  });
}
function answer(choice) {
  const a = state.ask;
  if (!a) return;
  const all = !!root.querySelector('[data-fx-ask-all]')?.checked;
  state.ask = null;
  a.resolve({choice, all});
  paintDest(); paintAsk();
}
// 폴더와 파일 나누기(S53-8): 폴더 중 보낼 수 없는 것(자기 안으로 등)은 한 줄로 알리고 뺀다. 파일은 그대로(각 길이 거른다).
function splitTree(rows, dest, mode) {
  const list = (rows || []).filter(Boolean), folders = list.filter(r => r.is_folder);
  const plan = xferPlan(folders, dest, mode);
  if (plan.blocked.length) notify(plan.blocked[0].reason, {error: true, record: false});
  return {files: list.filter(r => !r.is_folder), dirs: plan.ok};
}
// 받을 곳 창 [여기에 복사/옮기기].
async function destGo() {
  const x = state.xfer;
  if (!x?.dest || state.ask || state.run) return;
  const dest = x.dest, name = destNameOf(dest);
  const ran = await xferRun(x.mode, x.rows, dest, {inSheet: true});
  if (!ran) return;
  // '최근 보낸 곳'은 클라우드 폴더만 서버에 기억한다(폰·내 PC 폴더 경로는 서버로 보내지 않음).
  if (dest.source !== PH && dest.source !== PC) viewPrefs.set('files_dest_recent', pushRecentDest(recentDests(), dest, name), {rejectable: true});
}
// 보내기 한 번(복사·옮기기 공용): 막을 것 거르기 → 같은 이름 묻기(한 번, '남은 것도 모두 같게') → 200MB 넘는 것 묻기 → 차례로 보내며 전송 줄.
//   덮어쓰기는 없다: [그래도 하기]는 서버가 '이름 (2)'처럼 번호를 붙여 둘 다 둔다(공용 numberedName). 끝나면 한 줄 알림.
async function xferRun(mode, rows, dest, {inSheet = false} = {}) {
  if (state.run || state.busy) return false;
  if (pcStop(rows, dest)) return false;
  // 내 PC ↔ 클라우드(S52-41): 내 PC 파일은 문에서 읽어 올리기 길로, 클라우드 파일은 Edge media로 받아 문에 쓴다. 옮기기는 다 된 것만 원본 휴지통.
  //   S53-8 FILES-폴더째PC폰: 폴더는 폴더째 — 받는 쪽에 같은 폴더 모양을 만들고 안의 파일을 차례로(treeUp·treeDev). 파일은 지금 길 그대로.
  if (hasPc(rows) || dest?.source === PC) {
    if (inSheet) closeDest();
    P().picked.clear(); paintPicks();
    if (hasPc(rows) && dest?.source === PC) { await pcInPc(rows, dest, mode); return true; }
    const {files, dirs} = splitTree(rows, dest, mode);
    if (files.length) { if (hasPc(rows)) await pcToCloud(files, dest, mode); else await cloudToPc(files, dest, mode); }
    if (dirs.length) { if (hasPc(rows)) await treeUp(mode, dirs, dest); else await treeDev(mode, dirs, dest); }
    return true;
  }
  // 폰 → 클라우드: 폰 앱 안에서 원본을 읽어 올리기 길(upload_open, 같은 이름·200MB 묻기·전송 목록 그대로)로.
  //   클라우드 → 폰(3-③): Edge media로 받아 앱이 받을 폴더에 쓴다. S53-8: 폰 안끼리도(폰에서 읽어 받을 폴더에 새 파일로), 폴더는 폴더째.
  if (hasPhone(rows) || dest?.source === PH) {
    const okMode = mode === 'copy' || phoneMoveOk(rows, dest);
    const allPh = rows.every(r => r.source === PH);
    // FILES-옮기기한도없앰: 이 폰 안 옮기기는 같은 저장 공간이라 앱 다리 move 한 번(폴더째, 개수 한도 없음, 0.5.33+ 앱). 옛 앱은 지금처럼 복사 뒤 원본 휴지통.
    if (mode === 'move' && okMode && allPh && dest?.source === PH && phone.state.mv === true) {
      if (inSheet) closeDest();
      P().picked.clear(); paintPicks();
      await phoneInPhone(rows, dest);
      return true;
    }
    const up = okMode && dest?.source !== PH && allPh;
    const down = okMode && dest?.source === PH && (!hasPhone(rows) || allPh) && phoneWrite();
    if (!up && !down) { phoneStop(rows, dest); return false; }
    if (inSheet) closeDest();
    P().picked.clear(); paintPicks();
    const {files, dirs} = splitTree(rows, dest, mode);
    if (files.length) { if (up) await phoneToCloud(files, dest, mode); else await cloudToPhone(files, dest, mode); }
    if (dirs.length) { if (up) await treeUp(mode, dirs, dest); else await treeDev(mode, dirs, dest); }
    return true;
  }
  const plan = xferPlan(rows, dest, mode);
  if (!plan.ok.length) { notify(plan.reason, {error: true, record: false}); return false; }
  let destRows = [];
  try { const v = await folderRowsNow(dest.source, dest.parent, plan.ok); destRows = Array.isArray(v) ? v : []; } catch { /* 모르면 묻지 않고 서버가 번호를 붙인다 */ }
  const verb = mode === 'move' ? '옮길까요' : '복사할까요';
  const same = new Set(sameNameRows(plan.ok, destRows).map(rowKey));
  const go = [], numbered = new Set(), bigGo = new Set(), sameSkip = [];
  let skipped = plan.blocked.length, sameAll = null, bigAll = null;
  const list = plan.ok;
  for (const r of list) {
    if (same.has(rowKey(r))) {
      let c = sameAll;
      if (!c) {
        const left = list.filter(y => same.has(rowKey(y))).length;
        const res = await ask({name: r.name, text: sameNameAsk(mode), go: '그래도 하기', many: left > 1});
        if (res.closed) return false;
        c = res.choice; if (res.all) sameAll = c;
      }
      if (c === 'skip') { skipped++; sameSkip.push(r); continue; }
      numbered.add(rowKey(r));
    }
    if (xferBig(r, dest)) {
      let c = bigAll;
      if (!c) {
        const res = await ask({name: r.name, text: bigAsk(r), note: XFER_BIG_HOW, go: '그래도 보내기', many: list.filter(y => xferBig(y, dest)).length > 1});
        if (res.closed) return false;
        c = res.choice; if (res.all) bigAll = c;
      }
      // [그래도 보내기]만 서버가 10MB 조각씩 이어 보낸다(2-②). [건너뛰기]는 보내지 않는다.
      if (c !== 'go') { skipped++; continue; }
      bigGo.add(rowKey(r));
    }
    go.push(r);
  }
  if (inSheet) closeDest();
  P().picked.clear(); paintPicks();
  if (plan.blocked.length) notify(plan.blocked[0].reason, {error: true, record: false});
  if (!go.length) { if (skipped) notify(xferDoneText(mode, {skipped}), {record: false}); return true; }
  // 복사·다른 저장소로 옮기기는 서버 작업표로(화면을 닫아도 서버가 잇는다). 같은 이름 [건너뛰기]도 '건너뜀' 줄로 남긴다.
  const scope = state.scope;
  const batch = mode === 'move' ? go.filter(r => r.source === dest.source) : [];
  // S52-43 ②: 원드라이브 ↔ 구글 드라이브 폴더는 화면이 펼쳐 넣는다(treeAcross). 나머지는 지금처럼 작업표·move.
  const trees = go.filter(r => r.is_folder && r.source !== dest.source);
  const toJobs = go.filter(r => !batch.includes(r) && !trees.includes(r));
  if (trees.length) {
    if (toJobs.length) {
      const items = toJobs.map(r => ({source: r.source, id: r.item_id, ...(numbered.has(rowKey(r)) ? {numbered: true} : {}), ...(bigGo.has(rowKey(r)) ? {big: true} : {})}));
      if (!(await addJobs(mode, dest, items)) || state.scope !== scope) return true;
    }
    await treeAcross(mode, trees, dest, {numbered, destRows, extra: toJobs.length});
    return true;
  }
  if (toJobs.length) {
    const skipRows = sameSkip.filter(r => mode === 'copy' || r.source !== dest.source);
    const items = [...toJobs.map(r => ({source: r.source, id: r.item_id, ...(numbered.has(rowKey(r)) ? {numbered: true} : {}), ...(bigGo.has(rowKey(r)) ? {big: true} : {})})),
      ...skipRows.map(r => ({source: r.source, id: r.item_id, skip: true}))];
    const ok = await addJobs(mode, dest, items);
    if (state.scope !== scope) return true;
    if (ok && !batch.length) { notify(`${toJobs.length}개 보내기 시작 · 아래 전송 줄을 누르면 목록`, {record: false}); return true; }
    if (!ok && !batch.length) return true;
  }
  if (!batch.length) return true;
  const run = state.run = {mode, total: batch.length, at: 1, done: 0, failed: 0, name: batch[0].name, code: '', pending: false};
  paintXfer();
  const call = async (action, body) => {
    try { return await rt().api(FN, {method: 'POST', body: {action, ...body, confirm: true}, singleFlight: false, timeoutMs: action === 'move' ? 60000 : 400000}); }
    catch (e) { run.code ||= codeOf(e); return null; }
  };
  try {
    // 같은 클라우드 안 옮기기는 move 한 번(200개씩, 남은 것은 이어서).
    let ids = batch.map(r => r.item_id);
    while (ids.length && state.scope === scope) {
      const d = await call('move', {source: dest.source, ids, to: dest.parent, ...(batch.some(r => numbered.has(rowKey(r))) ? {numbered: true} : {})});
      if (!d) { run.failed += ids.length; break; }
      await applyWrite(d, touchedFolders(batch, dest));
      const bad = (d.failed || []).length, left = Array.isArray(d.left) ? d.left : [];
      if (bad && !run.code) run.code = d.failed[0]?.error || '';
      run.failed += bad; run.done += ids.length - bad - left.length; run.at = Math.min(run.total, run.done + run.failed + 1);
      ids = left; paintXfer();
    }
  } finally {
    if (state.run === run) state.run = null;
    paintXfer(); paintBar();
  }
  if (state.scope !== scope) return true;
  const note = run.failed && run.code ? (run.code === 'kept_original' ? writeDoneText('across', {kept: true}) : writeErrorText(run.code))
    : run.code === 'kept_original' ? writeDoneText('across', {kept: true}) : run.pending ? '원드라이브가 마저 복사하는 중이에요. 끝나면 곧 목록에 보여요.' : '';
  // FILE-옮긴뒤CtrlZ: [되돌리기]가 뜨는 알림은 Ctrl+Z 기록에도 오른다(단추와 같은 undo 하나, small-notice.js). 단추가 없는 일(다른 저장소로 보내기·전송 목록·폰 휴지통)은 record:false 그대로.
  // S51-20 ③: 같은 저장소 안 옮기기는 [되돌리기] — 옮긴 것을 원래 폴더로 다시 move(이름에 번호가 붙은 것은 빼고, 사람이 누른 것만).
  const back = mode === 'move' && run.done && !run.failed && !run.pending ? batch.filter(r => !numbered.has(rowKey(r))) : [];
  const undo = back.length ? async () => {
    const groups = new Map();
    for (const r of back) { const k = r.parent_id ?? ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    for (const [parent, rows] of groups) {
      const d = await rt().api(FN, {method: 'POST', body: {action: 'move', source: dest.source, ids: rows.map(r => r.item_id), to: parent || null, confirm: true}, singleFlight: false, timeoutMs: 60000});
      await applyWrite(d, touchedFolders(rows, dest));
      if ((d?.failed || []).length) throw new Error(d.failed[0]?.error || 'move_failed');
    }
    return {status: 'restored'};
  } : null;
  notify(xferDoneText(mode, {done: run.done, failed: run.failed, skipped: toJobs.length ? 0 : skipped}), {error: !!run.failed, note, ...(undo ? {undo, label: `옮기기 ${back.length}개`} : {record: false})});
  return true;
}
// ---------- 폴더째 다른 저장소로(S52-43 ② FILES-저장소사이, 원드라이브 ↔ 구글 드라이브) ----------
// 색인(app_cloud_list)으로 폴더 안을 끝까지 읽고 → 받을 곳에 같은 이름 폴더(같은 이름이면 [그래도 하기]를 고른 것만 '이름 (2)')와 안쪽 폴더를 차례로 만들고(mkdir)
// → 안의 파일을 폴더마다 전송 목록(job_add)에 넣는다(서버가 화면을 닫아도 잇고, 200MB 넘는 것은 한 번 물어 [그래도 보내기]만). 구글 문서·크기 모름은 건너뜀.
// 옮기기면 파일마다 서버가 맞춘 뒤 원본을 그 클라우드 휴지통으로 보낸다(지금 작업표 그대로). 원래 폴더는 빈 폴더로 남는다(한 줄 안내).
// S53-8 FILES-폴더째PC폰: 폴더 안 목록은 저장소마다 — 클라우드 = 색인, 내 PC = 바구니 문, 이 폰 = 앱 다리. 줄마다 _at = 그 줄이 든 폴더 id(읽은 자리).
const listIn = async (source, id) => {
  if (source === PC) return pc.list(id);
  if (source === PH) return phone.list(id);
  // 끝까지(쪽으로 이어) 읽는다 — 앞 1,000줄만 보내고 '다 보냄'이 되지 않게. 상한(5,000줄)에 닿은 폴더는 빠지는 것이 생기므로 보내지 않고 알린다.
  // 이어 받기 함수가 있으면 서버가 준 전체 개수와 받은 줄이 똑같을 때만 답이 온다(readAll — 하나라도 다르면 던짐). 이미 가진 줄은 판 견주기로 다시 쓰고, 화면의 벌은 바꾸지 않는다.
  if (!pagesOff) {
    const have = cloudViewOf(folderKey(source, id));
    try { return (await readAll(pageCall, {source, parent: id}, {view: have, page: CLOUD_ALL})).rows; }
    catch (e) { if (have || !noFunction(e)) throw e; pagesOff = true; }
  }
  const v = await oldIndexList(source, id);
  if (listCapped.has(listKey(source, id))) throw Object.assign(new Error('folder_too_many'), {serverCode: 'folder_too_many'});
  return Array.isArray(v) ? v : [];
};
// 개수 한도 없음(FILES-옮기기한도없앰 ②): 안을 끝까지 읽는다. 목록은 이 탭 메모리에만(이름·경로는 서버·로그에 남기지 않음).
async function treeWalk(f) {
  const folders = [], files = [];
  // 텔레그램 수집 달 폴더(목록에 글이 없음)가 안에 있으면 pieces — 부른 쪽이 '함께 보내지 않았다'고 알린다.
  const names = new Map([[f.item_id, {name: f.name, up: f.source === 'gd' && f.parent_id ? twoNames(f.source, f.parent_id)[0]?.name : ''}]]);
  let wave = [f.item_id];
  while (wave.length) {
    const next = [];
    for (const id of wave) {
      for (const r of await listIn(f.source, id)) {
        if (!r || r.trashed) continue;
        if (r.is_folder) { folders.push({...r, _at: id}); next.push(r.item_id); names.set(r.item_id, {name: r.name, up: names.get(id)?.name}); } else files.push({...r, _at: id});
      }
    }
    wave = next;
  }
  const pieces = [...names.values()].some(n => isPieceFolder(f.source, [{depth: 0, name: n.name}, {depth: 1, name: n.up}]));
  return {folders, files, pieces};
}
async function treeMkdir(at, name) {
  const d = await rt().api(FN, {method: 'POST', body: {action: 'mkdir', source: at.source, parent: at.parent, name, confirm: true}, singleFlight: false, timeoutMs: 60000});
  const made = d?.changed?.[0];
  if (!made?.item_id) throw new Error('mkdir_failed');
  return made.item_id;
}
async function treeAcross(mode, folders, dest, {numbered = new Set(), destRows = [], extra = 0} = {}) {
  const scope = state.scope, taken = destRows.filter(d => d && !d.trashed).map(d => String(d.name));
  let doneFolders = 0, doneFiles = 0, skipped = 0, pieces = false;
  const hugeNotes = [];
  for (const f of folders) {
    let tree;
    state.busy = `'${f.name}' 폴더 안 파일 모으는 중`; paintBar();
    try { tree = await treeWalk(f); } catch (e) { tree = undefined; notify(`${f.name}: ${errorText(codeOf(e))}`, {error: true, record: false}); }
    finally { if (state.scope === scope) { state.busy = ''; paintBar(); } }
    if (state.scope !== scope) return;
    if (tree === undefined) { skipped++; continue; }
    pieces ||= tree.pieces;
    // 받을 곳에서 보낼 수 없는 파일(구글 문서·크기 모름)은 건너뛰고, 200MB 넘는 것은 한 번 묻는다.
    // 한 파일 2GB(서버 작업표 상한, BIG_MAX_BYTES)를 넘는 것만 그 파일 이름으로 한 줄 알리고 나머지는 보낸다.
    const plan = xferPlan(tree.files, {source: dest.source, parent: '_'}, 'copy');
    const huge = plan.ok.filter(r => Number(r.size_bytes) > UPLOAD_MAX_BYTES);
    // 알림이 차례로 덮이지 않게 끝 한 줄의 덧말로 모은다.
    if (huge.length) hugeNotes.push(treeFileSkipText(f.name, huge, '2GB'));
    skipped += plan.blocked.length + huge.length;
    plan.ok = plan.ok.filter(r => !huge.includes(r));
    const bigs = plan.ok.filter(r => xferBig(r, dest));
    let bigOk = false;
    if (bigs.length) {
      const res = await ask({name: f.name, text: treeBigAsk(bigs.length), note: XFER_BIG_HOW, go: '그래도 보내기'});
      if (res.closed) return;
      bigOk = res.choice === 'go';
      if (!bigOk) skipped += bigs.length;
    }
    const send = plan.ok.filter(r => bigOk || !xferBig(r, dest));
    const name = numbered.has(rowKey(f)) ? numberedName(f.name, taken) : f.name;
    taken.push(name);
    const map = new Map();
    state.busy = `'${name}' 폴더 만드는 중`; paintBar();
    try {
      map.set(f.item_id, await treeMkdir(dest, name));
      // 부모가 먼저 오도록(treeWalk가 바깥부터 읽음) 차례로 만든다.
      for (const sub of tree.folders) map.set(sub.item_id, await treeMkdir({source: dest.source, parent: map.get(sub._at)}, sub.name));
    } catch (e) {
      if (state.scope === scope) notify(`${f.name}: ${writeErrorText(codeOf(e))}`, {error: true, record: false});
      skipped++;
      continue;
    } finally { if (state.scope === scope) { state.busy = ''; paintBar(); } }
    if (state.scope !== scope) return;
    doneFolders++;
    const groups = new Map();
    for (const r of send) { const at = map.get(r._at); if (!at) { skipped++; continue; } if (!groups.has(at)) groups.set(at, []); groups.get(at).push(r); }
    for (const [parent, rows] of groups) {
      const ok = await addJobs(mode, {source: dest.source, parent}, rows.map(r => ({source: r.source, id: r.item_id, ...(bigOk && xferBig(r, dest) ? {big: true} : {})})));
      if (state.scope !== scope) return;
      if (ok) doneFiles += rows.length; else skipped += rows.length;
    }
  }
  if (state.scope !== scope) return;
  // 받을 폴더 목록·나무를 다시 읽는다(만든 폴더가 보이게).
  await applyWrite({changed: [], removed: []}, [folderKey(dest.source, dest.parent)]);
  for (const p of panesOn()) if (p.where?.source === dest.source && (p.where.parent || null) === (dest.parent || null) && !p.query) await loadList(p, {quiet: true});
  if (!doneFolders) return;
  const note = [...hugeNotes, pieces ? PIECE_SEND_NOTE : mode === 'move' ? TREE_MOVE_NOTE : ''].filter(Boolean).join(' · ');
  notify(treeDoneText(mode, {folders: doneFolders, files: doneFiles + extra, skipped}), {record: false, ...(note ? {note, error: !!hugeNotes.length} : {})});
}
// ---------- 폴더째 내 PC·이 폰과(S53-8 FILES-폴더째PC폰, S52-43 ② 저장소사이와 같은 방식) ----------
// 받는 쪽에 같은 폴더 모양을 먼저 만들고(클라우드 = mkdir, 내 PC = 바구니 문 mkdir(0.5.0+), 이 폰 = 앱 mkdir) 안의 파일을 차례로 보낸다.
//   기기(내 PC·이 폰·바탕화면에서 끌어 놓은 폴더) → 클라우드(treeUp): 안의 파일을 올리기 길(upload_open → 전송 목록·올리는 중 표시)에 차례로 넣는다.
//     바이트는 그 파일을 보낼 차례가 되어서야 읽는다(upStub — 폴더째여도 화면 메모리에 한꺼번에 쥐지 않음).
//   클라우드·기기 → 기기(treeDev): 하나씩 받아 그 기기에 쓴다(전송 줄 state.run). 내 PC 안끼리는 문이 복사(pc.copy).
// 옮기기: 안의 파일이 하나도 빠짐없이 다 복사된 뒤에만 원본 파일을 그 저장소 휴지통으로(중간에 하나라도 못 하면 원본 그대로, 한 줄 알림).
//   원래 폴더는 빈 폴더로 남는다(저장소사이와 같게). 같은 이름 폴더가 받을 곳에 있으면 한 번 묻고 [그래도 하기]면 '이름 (2)'.
// 개수 한도는 없다(FILES-옮기기한도없앰 ②). 기기에서 읽거나 기기로 받는 한 파일 1GB를 넘는 것만 그 파일 이름으로 한 줄 알리고 나머지는 보낸다. 폰 쓰기 권한이 없으면 권한 안내.
// 파일 이름·경로는 서버·로그에 남기지 않는다(목록·바이트는 화면 메모리에서만 — 지금 PC·폰 길 그대로).
const DROP = 'drop';
const devWhere = source => (source === PC ? '내 PC' : source === PH ? '폰' : SOURCE_NAME[source] || '');
const treeErr = e => {
  if (e?.phoneWrite) return phoneWriteText(e.phoneWrite, {del: phone.state.del === true});
  const c = codeOf(e);
  return /^(pc|phone)_/.test(c) ? errorText(c) : writeErrorText(c);
};
// 바탕화면에서 끌어 놓은 폴더(브라우저 FileSystemEntry): 안을 끝까지 읽어 같은 모양 줄로. 파일 손잡이는 이 탭 메모리에만.
const entryFile = e => new Promise((res, rej) => e.file(res, rej));
async function entryKids(e) {
  const rd = e.createReader(), out = [];
  for (;;) {
    const part = await new Promise((res, rej) => rd.readEntries(res, rej));
    if (!part.length) return out;
    out.push(...part);
  }
}
async function dropWalk(entry) {
  const folders = [], files = [];
  let wave = [entry];
  while (wave.length) {
    const next = [];
    for (const d of wave) {
      for (const e of await entryKids(d)) {
        if (e.isDirectory) { folders.push({source: DROP, item_id: e.fullPath, name: e.name, is_folder: true, _at: d.fullPath}); next.push(e); }
        else if (e.isFile) {
          const file = await entryFile(e);
          files.push({source: DROP, item_id: e.fullPath, name: file.name, is_folder: false, size_bytes: file.size, mime: file.type || '', file, _at: d.fullPath});
        }
      }
    }
    wave = next;
  }
  return {folders, files};
}
// 받을 곳에 같은 이름 폴더가 있으면 한 번 묻기('남은 것도 모두 같게'). 답 null = 창을 닫음.
async function askSameFolders(folders, destRows, mode) {
  const same = new Set(sameNameRows(folders, destRows).map(rowKey)), numbered = new Set(), go = [];
  let sameAll = null, skipped = 0;
  for (const f of folders) {
    if (same.has(rowKey(f))) {
      let c = sameAll;
      if (!c) {
        const res = await ask({name: f.name, text: sameNameAsk(mode), go: '그래도 하기', many: folders.filter(y => same.has(rowKey(y))).length > 1});
        if (res.closed) return null;
        c = res.choice; if (res.all) sameAll = c;
      }
      if (c === 'skip') { skipped++; continue; }
      numbered.add(rowKey(f));
    }
    go.push(f);
  }
  return {go, numbered, skipped};
}
async function treeRead(f, scope) {
  state.busy = `'${f.name}' 폴더 안 파일 모으는 중`; paintBar();
  try { return f.source === DROP ? await dropWalk(f.entry) : await treeWalk(f); }
  catch (e) { if (state.scope === scope) notify(`${f.name}: ${errorText(codeOf(e))}`, {error: true, record: false}); return undefined; }
  finally { if (state.scope === scope) { state.busy = ''; paintBar(); } }
}
// 받을 기기에 폴더 하나 만들기 → 새 폴더 id(경로).
async function devMkdir(at, name) {
  if (at.source === PC) return pc.mkdir(at.parent, name);
  if (at.source === PH) {
    const d = await phone.op({op: 'mkdir', dir: at.parent || '', name});
    if (!d?.ok || !d.path) throw Object.assign(new Error('phone_write'), {phoneWrite: d?.error || 'write'});
    return d.path;
  }
  return treeMkdir(at, name);
}
// 파일 하나를 기기 폴더(dir)에 쓰기. 내 PC 안끼리는 문이 복사, 그 밖은 바이트를 받아 새 파일로(새로 만든 폴더라 같은 이름 없음).
async function devPut(r, to, dir) {
  if (r.source === PC && to === PC) return pc.copy(r.item_id, dir);
  const blob = await rowBlob(r, 'media');
  if (to === PC) return pc.save(dir, r.name, blob);
  const res = await phone.save(dir, r.name, blob);
  if (!res.ok) throw Object.assign(new Error('phone_write'), {phoneWrite: res.error});
}
// 옮기기 뒤 원본 파일을 그 저장소 휴지통으로. 답 = 못 보낸 개수(원본이 남음). 이 폰은 앱이 한 번에 50개까지(안드로이드 확인 창).
async function trashOriginals(source, rows) {
  if (!rows.length) return 0;
  if (SOURCES.includes(source)) return trashLanded(rows);
  let bad = 0;
  if (source === PC) { for (const r of rows) { try { await pc.trash(r.item_id); } catch { bad++; } } return bad; }
  const parts = [];
  for (const r of rows) {
    const last = parts.at(-1);
    if (last && last.length < 50 && JSON.stringify(last).length + r.item_id.length < 30000) last.push(r.item_id); else parts.push([r.item_id]);
  }
  for (const paths of parts) {
    const d = await phone.op({op: 'trash', paths});
    bad += paths.length - (d?.ok ? Math.min(paths.length, Number(d.count) || 0) : 0);
  }
  return bad;
}
// 클라우드·기기 폴더 → 기기(내 PC·이 폰) 폴더. asked = 같은 이름을 이미 물었으면 {numbered}(내 PC 안 옮기기가 다른 드라이브라 여기로 넘긴 것).
async function treeDev(mode, folders, dest, {asked = null} = {}) {
  const where = devWhere(dest.source);
  if (dest.source === PC && !pcEdit()) { notify(PC_WRITE_LATER_TEXT, {record: false}); return; }
  if (dest.source === PH && !phoneWrite()) { notify(phoneOn() && phone.state.all ? PHONE_OLD_APP_TEXT : phoneWriteText('permission'), {record: false}); return; }
  let destRows = [];
  try { destRows = SOURCES.includes(dest.source) ? await folderRowsNow(dest.source, dest.parent, folders) : await listIn(dest.source, dest.parent); } catch { /* 모르면 묻지 않는다: 같은 이름이면 폴더 만들기에서 못 함 */ }
  const pick = asked ? {go: folders, numbered: asked.numbered || new Set(), skipped: 0} : await askSameFolders(folders, destRows, mode);
  if (!pick) return;
  const scope = state.scope, taken = destRows.filter(d => d && !d.trashed).map(d => String(d.name));
  for (const f of pick.go) {
    const tree = await treeRead(f, scope);
    if (state.scope !== scope) return;
    if (tree === undefined) continue;
    const sameDev = f.source === PC && dest.source === PC;
    // 보낼 수 없는 파일(구글 문서·크기 모름)·한 파일 1GB 넘는 것은 건너뛰고 한 줄로 알린다(몰래 자르지 않음).
    const plan = xferPlan(tree.files, {source: dest.source, parent: '_'}, 'copy');
    const big = plan.ok.filter(r => !sameDev && Number(r.size_bytes) > PC_FILE_MAX);
    // 알림이 차례로 덮이지 않게 이 폴더 끝 한 줄의 덧말로 모은다.
    const skipNote = [big.length ? treeFileSkipText(f.name, big, '1GB') : '', plan.blocked.length ? `${plan.blocked[0].reason} (${plan.blocked.length}개 건너뜀)` : '', tree.pieces ? PIECE_SEND_NOTE : ''].filter(Boolean).join(' · ');
    const send = plan.ok.filter(r => !big.includes(r)), fileSkip = plan.blocked.length + big.length;
    const name = pick.numbered.has(rowKey(f)) ? numberedName(f.name, taken) : f.name;
    taken.push(name);
    const map = new Map();
    state.busy = `'${name}' 폴더 만드는 중`; paintBar();
    try {
      map.set(f.item_id, await devMkdir(dest, name));
      for (const sub of tree.folders) map.set(sub.item_id, await devMkdir({source: dest.source, parent: map.get(sub._at)}, sub.name));
    } catch (e) {
      if (state.scope === scope) notify(`${f.name}: ${treeErr(e)}`, {error: true, record: false});
      continue;
    } finally { if (state.scope === scope) { state.busy = ''; paintBar(); } }
    if (state.scope !== scope) return;
    // APP-뒤에서받기 ①: 클라우드 폴더 → 폰이면 안의 파일을 폰 앱이 뒤에서 받는다(폴더째 옮기기는 하나라도 못 받으면 원본을 모두 둠 — whole).
    if (dest.source === PH && SOURCES.includes(f.source) && send.length
      && await downHand(mode, send, r => map.get(r._at), {whole: mode === 'move', note: skipNote, skipped: fileSkip, folder: name})) continue;
    const landed = [];
    let failed = 0, code = '';
    if (send.length) {
      const run = state.run = {mode, total: send.length, at: 1, done: 0, failed: 0, name: send[0].name, code: '', pending: false};
      paintXfer();
      try {
        for (const r of send) {
          run.name = r.name; run.at = run.done + run.failed + 1; paintXfer();
          try { await devPut(r, dest.source, map.get(r._at)); run.done++; landed.push(r); }
          catch (e) { run.failed++; run.code ||= e?.phoneWrite ? 'w:' + e.phoneWrite : codeOf(e); }
          if (state.scope !== scope) return;
        }
      } finally {
        if (state.run === run) state.run = null;
        paintXfer(); paintBar();
      }
      failed = run.failed; code = run.code;
    }
    await phoneRefresh([dest.parent], {source: dest.source});
    // 옮기기: 하나도 빠짐없이 다 받았을 때만 원본 파일을 휴지통으로(원래 폴더는 빈 폴더로 남음).
    let kept = 0;
    const keptAll = mode === 'move' && failed > 0;
    if (mode === 'move' && !failed && landed.length) {
      kept = await trashOriginals(f.source, landed);
      if (!SOURCES.includes(f.source)) await phoneRefresh([...new Set(landed.map(r => r._at))], {source: f.source, gone: landed.map(rowKey)});
    }
    const why = code ? (code.startsWith('w:') ? phoneWriteText(code.slice(2), {del: phone.state.del === true}) : errorText(code)) : '';
    const note = keptAll ? treeDevKeptText(devWhere(f.source)) : kept ? `${kept}개는 받았지만 원본을 휴지통으로 보내지 못해 그대로 있어요` : failed ? why : mode === 'move' && !tree.pieces ? TREE_DEV_MOVE_NOTE : '';
    notify(`${name}: ${treeDevDoneText(keptAll ? 'copy' : mode, {folders: 1 + tree.folders.length, files: landed.length, failed, skipped: fileSkip})}`,
      {error: !!failed || !!kept || !!skipNote, note: [skipNote, why && keptAll ? why : '', note].filter(Boolean).join(' · '), record: false});
  }
  if (pick.skipped && !pick.go.length) notify(xferDoneText(mode, {skipped: pick.skipped}), {record: false});
}
// 기기 파일 줄 → 올리기 길의 파일. 끌어 놓은 파일은 그 손잡이 그대로, 내 PC·이 폰은 보낼 차례에 읽는다(load).
const upStub = r => r.file || {name: r.name, size: Number(r.size_bytes), type: r.mime || '', lastModified: Date.parse(r.modified_at || '') || Date.now(),
  load: async () => { const b = await rowBlob(r, 'media'); return new File([b], r.name, {type: r.mime || b.type || '', lastModified: Date.parse(r.modified_at || '') || Date.now()}); }};
// 내 PC·이 폰·끌어 놓은 폴더 → 클라우드 폴더.
async function treeUp(mode, folders, dest) {
  if (!dest?.source || !SOURCES.includes(dest.source)) return;
  let destRows = [];
  try { destRows = SOURCES.includes(dest.source) ? await folderRowsNow(dest.source, dest.parent, folders) : await listIn(dest.source, dest.parent); } catch { /* 모르면 묻지 않는다: 같은 이름이면 서버가 번호를 붙인다 */ }
  const pick = await askSameFolders(folders, destRows, mode);
  if (!pick) return;
  const scope = state.scope, taken = destRows.filter(d => d && !d.trashed).map(d => String(d.name));
  let doneFolders = 0, doneFiles = 0, skipped = pick.skipped;
  const skipNotes = [];
  for (const f of pick.go) {
    const drop = f.source === DROP, tree = await treeRead(f, scope);
    if (state.scope !== scope) return;
    if (tree === undefined) { skipped++; continue; }
    // 보낼 수 없는 파일: 크기 모름·쓸 수 없는 이름·한 파일 한도(기기에서 읽는 것 1GB, 끌어 놓은 파일 2GB). 건너뛰고 한 줄로.
    const max = drop ? UPLOAD_MAX_BYTES : PC_FILE_MAX;
    const bad = tree.files.filter(r => !Number.isSafeInteger(Number(r.size_bytes ?? NaN)) || Number(r.size_bytes) > max || !checkFileBase(String(r.name || '')).ok);
    // 한 파일 크기 한도에 걸린 것은 그 이름으로, 나머지(크기 모름·쓸 수 없는 이름)는 개수로 — 끝 한 줄의 덧말로 모은다(알림이 차례로 덮이지 않게).
    const tooBig = bad.filter(r => Number.isSafeInteger(Number(r.size_bytes ?? NaN)) && Number(r.size_bytes) > max), odd = bad.length - tooBig.length;
    if (tooBig.length) skipNotes.push(treeFileSkipText(f.name, tooBig, drop ? '2GB' : '1GB'));
    if (odd) skipNotes.push(`${f.name}: ${odd}개는 크기를 모르거나 쓸 수 없는 이름이라 보내지 않아요`);
    skipped += bad.length;
    let send = tree.files.filter(r => !bad.includes(r));
    const bigs = send.filter(r => upBig({size: r.size_bytes}));
    if (bigs.length) {
      const res = await ask({name: f.name, text: treeBigAsk(bigs.length), note: UPLOAD_BIG_HOW, go: '그래도 업로드'});
      if (res.closed) return;
      if (res.choice !== 'go') { skipped += bigs.length; send = send.filter(r => !bigs.includes(r)); }
    }
    const name = pick.numbered.has(rowKey(f)) ? numberedName(f.name, taken) : f.name;
    taken.push(name);
    const map = new Map();
    state.busy = `'${name}' 폴더 만드는 중`; paintBar();
    try {
      map.set(f.item_id, await treeMkdir(dest, name));
      for (const sub of tree.folders) map.set(sub.item_id, await treeMkdir({source: dest.source, parent: map.get(sub._at)}, sub.name));
    } catch (e) {
      if (state.scope === scope) notify(`${f.name}: ${writeErrorText(codeOf(e))}`, {error: true, record: false});
      skipped++;
      continue;
    } finally { if (state.scope === scope) { state.busy = ''; paintBar(); } }
    if (state.scope !== scope) return;
    doneFolders++;
    // 옮기기 묶음: 이 폴더 안 줄이 모두 서버에서 맞춰진 뒤(upload_done)에만 원본을 휴지통으로(groupGone). 끌어 놓은 폴더는 옮기기가 없다.
    const group = mode === 'move' && !drop ? {source: f.source, left: new Set(), rows: [], failed: false, sealed: false, warned: false, trashed: false} : null;
    const groups = new Map();
    for (const r of send) { const at = map.get(r._at); if (!at) { skipped++; if (group) group.failed = true; continue; } if (!groups.has(at)) groups.set(at, []); groups.get(at).push(r); }
    // APP-뒤에서올리기 ②: 이 폰 폴더는 폴더를 만든 뒤 안의 파일을 폰 앱 뒤에서 올리기에 한 묶음으로 맡긴다(앱을 나가도 이어 올림).
    //   옮기기는 하나라도 못 올리면 원본 모두 둔다(whole — 지금 길 groupGone과 같은 뜻). 못 맡으면 아래 지금 길로.
    if (f.source === PH && send.length) {
      const handed = await putTree(mode, send, dest, at => map.get(at));
      if (state.scope !== scope) return;
      if (handed) { doneFiles += send.length; continue; }
    }
    for (const [parent, rows] of groups) {
      const n = await openUploads(rows.map(upStub), {source: dest.source, parent}, {group, rows});
      if (state.scope !== scope) return;
      doneFiles += n; skipped += rows.length - n;
    }
    if (group) { group.sealed = true; groupGone(group); }
  }
  if (state.scope !== scope) return;
  await applyWrite({changed: [], removed: []}, [folderKey(dest.source, dest.parent)]);
  for (const p of panesOn()) if (p.where?.source === dest.source && (p.where.parent || null) === (dest.parent || null) && !p.query) await loadList(p, {quiet: true});
  const upNote = [...skipNotes, mode === 'move' ? TREE_DEV_MOVE_NOTE : ''].filter(Boolean).join(' · ');
  if (doneFolders) notify(treeDoneText(mode, {folders: doneFolders, files: doneFiles, skipped}), {record: false, ...(upNote ? {note: upNote, error: !!skipNotes.length} : {})});
  else if (skipNotes.length) notify(skipNotes.join(' · '), {error: true, record: false});
  else if (skipped && !pick.go.length) notify(xferDoneText(mode, {skipped}), {record: false});
  if (doneFiles) upPump();
}
// 옮기기 묶음 하나가 다 끝났나: 모두 맞춰졌으면 원본 파일을 그 기기 휴지통으로, 하나라도 못 했으면 원본 그대로(한 번 알림).
async function groupGone(g) {
  if (!g.sealed || g.left.size || g.trashed) return;
  if (g.failed) {
    if (!g.warned) { g.warned = true; notify(treeDevKeptText(devWhere(g.source)), {error: true, record: false}); }
    return;
  }
  g.trashed = true;
  if (!g.rows.length) return;
  let bad = g.rows.length;
  try { bad = await trashOriginals(g.source, g.rows); } catch { /* 아래 한 줄 */ }
  await phoneRefresh([...new Set(g.rows.map(r => r._at))], {source: g.source, gone: g.rows.map(rowKey)});
  if (bad) notify(`올렸지만 ${devWhere(g.source)} 원본 ${bad}개는 휴지통으로 보내지 못했어요`, {error: true, record: false});
}
// 전송 줄(하단바 위): 같은 저장소 안 옮기기(state.run, 화면이 직접)가 먼저, 아니면 서버 작업표 묶음(jobStrip). 누르면 전송 목록.
function paintXfer() {
  const box = $('[data-fx-xfer]');
  if (!box) return;
  const r = state.run, dn = r ? null : downStrip(appUp.downs()) || putStrip(appUp.puts(), putLinked), s = r || dn ? null : jobStrip(state.jobs, state.jobsBatch);
  const on = !!(r || dn || s) && !state.jobsOpen;
  box.hidden = !on;
  root.classList.toggle('fx-xfer-on', on);
  if (!on) { box.innerHTML = ''; return; }
  // 폰 앱이 뒤에서 받는 중(APP-뒤에서받기 ①)·올리는 중(②): 앱이 알려 준 개수·바이트 그대로 한 줄.
  if (dn) { box.innerHTML = `<span class="fx-xfer-bar" style="width:${dn.percent}%"></span><span aria-hidden="true">↗</span><b>${esc(dn.text)}</b><span class="fx-xfer-nm">${esc(dn.note)}</span>`; return; }
  if (r) { box.innerHTML = `<span class="fx-xfer-bar" style="width:${xferPercent(r.done + r.failed, r.total)}%"></span><span aria-hidden="true">↗</span><b>${esc(xferLine(r.at, r.total))}</b><span class="fx-xfer-nm">${esc(r.name)}</span>`; return; }
  patchHtml(box, `<span class="fx-xfer-bar" style="width:${s.percent}%"></span><button type="button" class="fx-xfer-go" data-fx-jobs-open aria-haspopup="dialog">`
    + `<span aria-hidden="true">↗</span><b>${esc(s.text)}</b>${s.name ? `<span class="fx-xfer-nm">${esc(s.name)}</span>` : '<span class="fx-xfer-nm"></span>'}`
    + `${s.paused || !s.percent ? '' : `<span class="fx-xfer-pc">${s.percent}%</span>`}<span class="fx-xfer-open">목록 ▸</span></button>`
    // 멈춤·못 보냄: 줄에서 바로 [다시 시도](서버가 잇는 줄만 — 멈춘 기기 줄은 목록에 없다).
    + (s.retry?.length ? `<button type="button" class="fx-xfer-retry" data-fx-xfer-retry>다시</button>` : ''));
}

// ---------- 전송 목록(서버 작업표) ----------
async function loadJobs() {
  clearTimeout(jobTimer);
  const scope = state.scope;
  try {
    const d = await edge('job_list');
    if (state.scope !== scope) return;
    state.jobsBatch = d?.batch && typeof d.batch === 'object' ? {total: Number(d.batch.total), ended: Number(d.batch.ended)} : null;
    setJobs(mergeJobs([], Array.isArray(d?.jobs) ? d.jobs : []));
  } catch { if (state.scope === scope) scheduleJobs(); /* 표가 아직 없거나 잠시 실패: 이번엔 그대로 */ }
}
function scheduleJobs() {
  clearTimeout(jobTimer);
  if (jobsActive(state.jobs) && visible()) jobTimer = setTimeout(loadJobs, JOB_POLL_MS);
}
function setJobs(full) {
  // FILES-기기멈춤줄없앰: 기기 줄(올리기)은 이 탭이 올리는 것만 목록에 둔다. 이 탭이 쥐지 않은 멈춤·실패 줄은 서버에서 끝내고(devDrop) 빼고,
  //   기다림·보내는 중 줄(다른 탭일 수 있음)은 끝내지 않고 보이지만 않는다(deviceStalled).
  const drop = [];
  // APP-뒤에서올리기 ②: 폰 앱이 뒤에서 올리는 줄은 앱 묶음 줄(전송 줄 위 '클라우드로 올리는 중')로 보이므로 목록에서 빼고, 끝내지도 않는다.
  //   앱이 아직 답하지 않았으면(어느 줄이 앱 것인지 모름) 멈춘 기기 줄을 끝내지 않고 보이지만 않는다(앱이 이어 올릴 줄을 끝내지 않게).
  const appPut = appUp.usable ? appUp.putJobIds() : new Set(), appUnknown = appUp.usable && !appUp.known();
  const list = full.filter(j => {
    if (appPut.has(j?.id)) return false;
    const how = deviceStalled(j, upOurs(j?.id));
    if (how === 'drop' && appUnknown) return false;
    if (how === 'drop' && !devDropping.has(j.id)) drop.push(j);
    return !how;
  });
  const finished = newlyDone(state.jobs, list), wasActive = state.jobsWere;
  state.jobs = list;
  state.jobsWere = jobsActive(list);
  // 이번 묶음 = 이 화면에서 '보내는 중'으로 본 줄들. 묶음이 다 끝나면(보내는 중 → 없음) 그 줄들만 세어 한 줄 알림.
  for (const j of list) if (j.status === 'queued' || j.status === 'running') jobsSeen.add(j.id);
  paintXfer(); paintJobs();
  scheduleJobs();
  if (drop.length) devDrop(drop);
  if (finished.length) jobsLanded(finished);
  if (wasActive && !state.jobsWere) {
    // 이 탭에서 올리다 못 보낸 기기 줄도 센다(목록에서는 빠지지만 묶음 끝 알림에는 든다).
    const s = full.filter(j => jobsSeen.has(j.id));
    jobsSeen.clear();
    const done = s.filter(j => j.status === 'done').length, failed = s.filter(j => j.status === 'failed').length;
    const failedCloud = s.filter(j => j.status === 'failed' && j.origin !== 'device').length;
    // UX-알림하나로(S59-21): 묶음의 끝은 하단바 위 한 줄 하나(올리는 중 진행과 같은 자리). 기기에서 올린 파일을 맡아(files) 위쪽 올리는 줄은
    // 그 파일의 '실패'를 따로 그리지 않는다. 클라우드 사이 줄의 까닭과 [다시]는 전송 목록에 있다([전송 목록]으로 연다).
    if (done || failed) announceDock({text: failed ? `${done ? done + '개 보냄 · ' : ''}${failed}개 못 보냄` : `${done}개 보냄`,
      note: failed ? (failedCloud ? '전송 목록에서 까닭을 보고 [다시]를 누를 수 있어요' : DEVICE_DROPPED_NOTE) : '',
      error: !!failed, ms: failed ? 0 : undefined, files: s.map(j => upFiles.get(j.id)).filter(Boolean), actions: failedCloud ? [{label: '전송 목록', aria: '전송 목록 열기', run: openJobs}] : []});
  }
}
// FILES-기기멈춤줄없앰: 이 탭이 쥐지 않은 멈춘 기기 줄을 서버에서 끝낸다(이미 있는 job_cancel — 서버가 그 작업공간·그 사람 줄인지 다시 본다).
//   묻지 않는다(목록에 줄도 단추도 남기지 않음, 되돌리기 없음). 끝낸 줄은 job_list에 다시 오지 않아, 다시 열어도 알리지 않는다.
//   알림은 한 번: '올리다 멈춘 n개는 목록에서 뺐어요'. 이 탭에서 올리다 못 보낸 줄은 묶음 끝 알림이 이미 알렸으니 세지 않는다.
//   실패하면(잠시 끊김) 다음에 목록을 읽을 때 다시 보낸다.
const devDropping = new Set();
const upHere = new Set(); // 이 탭이 연 기기 줄 id(메모리에만)
async function devDrop(rows) {
  const scope = state.scope, ids = rows.map(j => j.id);
  for (const id of ids) devDropping.add(id);
  const tell = new Set(rows.filter(j => !(upHere.has(j.id) && j.status === 'failed')).map(j => j.id));
  try {
    let gone = [];
    for (let i = 0; i < ids.length; i += 200) {
      const d = await rt().api(FN, {method: 'POST', body: {action: 'job_cancel', confirm: true, ids: ids.slice(i, i + 200)}, singleFlight: false, timeoutMs: 30000});
      gone = gone.concat(Array.isArray(d?.cancelled) ? d.cancelled : []);
    }
    for (const id of gone) upFiles.delete(id);
    if (state.scope !== scope) return;
    const n = gone.filter(id => tell.has(id)).length;
    if (n) notify(deviceDroppedText(n), {note: DEVICE_DROPPED_NOTE, record: false});
  } catch { for (const id of ids) devDropping.delete(id); }
}
// 끝난 줄: 받은 곳(·옮기기면 원래 곳) 폴더를 색인에서 다시 읽는다(서버가 끝낼 때 색인에 넣었다).
//   이 탭이 올린 기기 줄(upHere)은 서버 답(upload_done·upload_resume·upload_open의 changed)의 그 줄을 applyWrite가 보이는 칸·기억에 바로 입힌다 —
//   파일 하나 올릴 때마다 큰 폴더를 통째로 다시 받지 않는다. 그 폴더를 보는 칸이 없을 때만 나무가 읽어 둔 그 폴더 줄을 다시 읽는다.
async function jobsLanded(all) {
  const shownIn = j => panesOn().some(p => p.loaded && !p.query && !p.where?.shelf && p.where?.source === j.dest_source && (p.where.parent || null) === (j.dest_parent || null));
  for (const j of all) if (j.origin === 'device' && upHere.has(j.id) && !shownIn(j) && state.children.has(folderKey(j.dest_source, j.dest_parent))) loadChildren(j.dest_source, j.dest_parent);
  const list = all.filter(j => !(j.origin === 'device' && upHere.has(j.id)));
  if (!list.length) return;
  for (const j of list) {
    for (const [source, parent] of [[j.dest_source, j.dest_parent], ...(j.kind === 'move' ? [[j.src_source, null]] : [])]) {
      if (state.children.has(folderKey(source, parent))) loadChildren(source, parent);
    }
  }
  await Promise.all(panesOn().filter(p => p.loaded && !p.query).map(p => loadList(p, {quiet: true})));
}
async function addJobs(mode, dest, items) {
  const scope = state.scope;
  state.jobsBusy = true; paintBar();
  try {
    let made = [];
    for (let i = 0; i < items.length; i += 200) {
      const d = await rt().api(FN, {method: 'POST', body: {action: 'job_add', confirm: true, kind: mode, to_source: dest.source, to: dest.parent, items: items.slice(i, i + 200)}, singleFlight: false, timeoutMs: 60000});
      made = made.concat(Array.isArray(d?.jobs) ? d.jobs : []);
    }
    if (state.scope !== scope) return false;
    setJobs(mergeJobs(state.jobs, made));
    setTimeout(() => { if (state.scope === scope) loadJobs(); }, 600);
    return true;
  } catch (e) {
    if (state.scope === scope) notify(writeErrorText(codeOf(e)), {error: true, record: false});
    return false;
  } finally { if (state.scope === scope) { state.jobsBusy = false; paintBar(); } }
}
async function jobsDo(action, ids) {
  const scope = state.scope;
  // 올리기 줄을 멈추면 이 탭이 보내던 조각도 그 자리에서 멈춘다(멈춘 기기 줄은 이어 갈 수 없어 목록에서 빠진다 — FILES-기기멈춤줄없앰).
  if (action === 'job_pause') {
    const hit = id => !ids || ids.includes(id);
    up.queue = up.queue.filter(q => !hit(q.id));
    if (up.cur && hit(up.cur.id)) up.cur.ctrl.abort();
  }
  try {
    const d = await rt().api(FN, {method: 'POST', body: {action, confirm: true, ...(ids ? {ids} : {all: true})}, singleFlight: false, timeoutMs: 30000});
    if (state.scope !== scope) return;
    setJobs(mergeJobs(state.jobs, Array.isArray(d?.jobs) ? d.jobs : []));
    if (action === 'job_resume') setTimeout(() => { if (state.scope === scope) loadJobs(); }, 600);
  } catch (e) { if (state.scope === scope) notify(writeErrorText(codeOf(e)), {error: true, record: false}); }
}
// FILES-전송취소: 멈춘·실패한 줄을 끝내고 목록에서 뺀다. 되돌리기가 없어 K1 한 규칙(confirmDelete)으로 한 번 묻는다.
//   서버(job_cancel)가 그 작업공간·그 사람 줄인지 다시 보고, 끝낸 줄 id만 돌려준다. 이미 보낸 파일·원본은 그대로 둔다.
async function jobsCancel(ids, anchor) {
  const list = state.jobs.filter(j => ids.includes(j.id) && jobCancelable(j));
  if (!list.length) return;
  const one = list.length === 1;
  const ok = await confirmDelete({undo: false, ask: () => askConfirm(anchor, {
    text: one ? `'${list[0].name}' 전송을 취소할까요?` : `멈춘 전송 ${list.length}개를 모두 취소할까요?`,
    note: '이미 보낸 파일은 그대로 두고, 남은 전송만 끝내요', ok: '전송 취소', cancel: '닫기', danger: true})});
  if (!ok) return;
  const scope = state.scope, want = list.map(j => j.id);
  try {
    let gone = [];
    for (let i = 0; i < want.length; i += 200) {
      const d = await rt().api(FN, {method: 'POST', body: {action: 'job_cancel', confirm: true, ids: want.slice(i, i + 200)}, singleFlight: false, timeoutMs: 30000});
      gone = gone.concat(Array.isArray(d?.cancelled) ? d.cancelled : []);
    }
    if (state.scope !== scope) return;
    setJobs(dropJobs(state.jobs, gone));
    if (gone.length < want.length) loadJobs();
    if (gone.length) notify(one ? '전송을 취소했어요' : `전송 ${gone.length}개를 취소했어요`, {record: false});
  } catch (e) { if (state.scope === scope) notify(writeErrorText(codeOf(e)), {error: true, record: false}); }
}
function openJobs() {
  state.jobsOpen = true;
  jobsLayer ||= window.KPTURouter?.layer?.open('files-jobs', {reopen: () => { state.jobsOpen = true; paintJobs(); paintXfer(); paintAsk(); }, close: () => { jobsLayer = null; state.jobsOpen = false; paintJobs(); paintXfer(); paintAsk(); return true; }}) || null;
  paintJobs(); paintXfer(); paintAsk();
  loadJobs();
  $('[data-fx-jobs] [data-fx-jobs-close]')?.focus({preventScroll: true});
}
function closeJobs() { const l = jobsLayer; jobsLayer = null; state.jobsOpen = false; paintJobs(); paintXfer(); paintAsk(); l?.close(); }
const JOB_BTN = {pause: '멈춤', resume: '이어 하기', retry: '다시'};
function jobRowHtml(j) {
  const act = jobAction(j), stop = jobCancelable(j), pc = jobPercent(j);
  const bar = j.status === 'running' || (j.status === 'paused' && j.sent_bytes > 0) ? `<span class="fx-job-pg" aria-hidden="true"><i style="width:${pc}%"></i></span>` : '';
  const kr = {is_folder: j.is_folder, name: j.name, mime: ''};
  return `<li class="fx-job fx-job-${esc(j.status)}" data-fx-job="${esc(j.id)}"><span class="fx-ico" data-kind="${kindOf(kr)}" aria-hidden="true">${kindIco(kr)}</span>`
    + `<span class="fx-job-t"><span class="fx-job-nm">${esc(j.name)}</span><small>${esc(jobLine(j))}</small>${bar}</span>`
    + `<span class="fx-job-st">${esc(jobStatusText(j))}</span>`
    + (act || stop ? `<span class="row-acts">${act ? `<button type="button" class="row-act is-now" data-fx-job-act="${act}" data-fx-job-id="${esc(j.id)}">${JOB_BTN[act]}</button>` : ''}`
      + (stop ? `<button type="button" class="row-act is-danger" data-fx-job-cancel="${esc(j.id)}" aria-label="${esc(`'${j.name}' 전송 취소`)}">취소</button>` : '') + '</span>' : '') + '</li>';
}
function paintJobs() {
  const box = $('[data-fx-jobs]');
  if (!box) return;
  if (!state.jobsOpen) { box.hidden = true; box.innerHTML = ''; root.classList.remove('fx-jobs-open'); return; }
  box.hidden = false; root.classList.add('fx-jobs-open');
  const list = state.jobs, active = jobsActive(list), paused = list.some(j => j.status === 'paused' && j.origin !== 'device');
  const all = active ? '<button type="button" class="mini" data-fx-jobs-all="pause">모두 멈춤</button>' : paused ? '<button type="button" class="mini" data-fx-jobs-all="resume">모두 이어 하기</button>' : '';
  // FILES-전송취소: 멈추거나 못 보낸 줄이 있으면 '모두 멈춤'·'모두 이어 하기' 옆에 같은 꼴로.
  const stopAll = jobsToCancel(list).length ? '<button type="button" class="mini" data-fx-jobs-cancel>멈춘 것 모두 취소</button>' : '';
  const asking = state.ask && !state.xfer ? askHtml(state.ask) : '';
  // 2초마다 다시 그려도 누르던 단추의 포커스를 잃지 않게(키보드·화면 읽기).
  const f = document.activeElement, was = f && box.contains(f) ? ['data-fx-job-id', 'data-fx-job-act', 'data-fx-job-cancel', 'data-fx-jobs-all', 'data-fx-jobs-cancel', 'data-fx-jobs-close', 'data-fx-ask']
    .filter(n => f.hasAttribute(n)).map(n => [n, f.getAttribute(n)]) : [];
  const keep = was.map(([n, v]) => `[${n}="${CSS.escape(v)}"]`).join('');
  patchHtml(box, `<div class="fx-jobs-h"><span id="fxJobsTitle">${esc(jobsTitle(list, state.jobsBatch))}</span>${all}${stopAll}<button type="button" class="mini" data-fx-jobs-close aria-label="닫기">✕</button></div>${asking}`
    + (list.length ? `<ul class="fx-jobs-list">${list.map(jobRowHtml).join('')}</ul>` : '<p class="fx-jobs-none">보낸 것이 없어요(하루 지난 것은 삭제돼요).</p>'));
  // 초점이 남아도 그 단추가 다른 일(다른 줄·취소)로 바뀌었으면 닫기로 — Enter를 이어 눌러 엉뚱한 취소가 되지 않게.
  const a = document.activeElement, still = a && box.contains(a) && was.every(([n, v]) => a.hasAttribute(n) && (/act|all/.test(n) || a.getAttribute(n) === v));
  if (was.length && !still) (box.querySelector(keep) || box.querySelector('[data-fx-jobs-close]'))?.focus({preventScroll: true});
}
// ---------- FILES-자료실로보내기(S52-26, 요청함 11/07 11:37, 시안 docs/design/mockups/files-to-library.html, 명진 11:41 '(가) 연결만') ----------
// 파일 ⋯ · 미리보기 · 여러 개 고른 줄의 [자료실로] → 자료실 등록 창(library-upload.js, 같은 칸·같은 [등록]·같은 막대·%)에 그 파일들을 넣어 연다.
// 원본은 그대로. 원드라이브·이 폰·내 PC 파일은 바이트를 받아(원드라이브는 Edge media, 폰은 앱 다리, 내 PC는 바구니 문) 자료실 Drive 폴더에 사본으로 올리고,
// 구글 드라이브 파일은 사본 없이 연결만(서버 document-actions register-drive-file이 이 작업공간 [파일] 색인·Drive 원본을 확인).
// 등록 창 먼저(S57-1, 2026-11-11 결정 — UX-먼저묻고뒤에처리): 누르자마자 등록 창을 열고(이름·크기만 넘김, libStub), 바이트 받기·올리기는 등록 창 [저장] 뒤
//   자료실 올리기 줄이 뒤에서 한다(창을 닫아도·다른 화면으로 옮겨도 끝까지, 실패는 하단바 위 한 줄 + [다시 올리기] — UX-알림하나로). ×로 닫으면 아무것도 받지 않는다.
//   예전에는 바이트를 다 받은 뒤에야 창을 열었고('가져오는 중'), 받는 동안 이 화면을 떠나면 그만뒀다.
// 이미 자료실에 있는 파일은 넣지 않고 '이미 자료실에 있어요 · [보기]'.
// S53-8 ②: 폴더째 — 안의 파일(하위 폴더까지)을 모아 같은 길로(이미 있는 것은 건너뜀). 폴더 하나에 50개·합쳐 1GB까지, 넘으면 자르지 않고 한 줄.
//   내 PC 파일·폴더도(바구니 문 0.4.0+ — 문에서 읽어 사본으로).
// 새 버튼은 공용 6가지 중 작은 버튼(secondary, UI-버튼6가지)만 쓴다.
const TOLIB_BTN = sbActHtml({attrs: 'data-fx-tolib', icon: 'tolib', label: '업무 자료로', rank: 30});
const LIBRARY_MAX_BYTES = 100 * 1024 * 1024;
function openLibraryDoc(id) { if (!id) return; requestLibraryDocument(id); window.KPTURouter?.go?.('library', {source: 'delegated'}); }
async function libraryReady() {
  const loader = window.KPTUViewLoader;
  if (loader?.load && !loader.isLoaded?.('library')) await loader.load('library');
  return !!(await window.__KPTU_LIBRARY_UPLOAD_READY__) && typeof window.KPTULibrary?.startUploadFromFiles === 'function';
}
// 등록 창에 넘기는 '나중에 받는 파일': 이름·크기·종류만 먼저, 바이트는 올릴 차례에 load()로. load는 이 화면 상태(지금 폴더·고른 줄)에 기대지 않아
// 다른 화면으로 옮겨도 끝까지 돈다. 멈추는 것은 누를 때의 계정·작업공간(owner)이 바뀌었을 때뿐이다(다른 작업공간에 올리지 않게, 다시 하지도 않음).
// 실패는 사람이 읽는 한 줄(text)을 실어 던진다 — 자료실 올리기 줄이 알림 + [다시]로 보인다.
const libStub = (r, owner) => {
  const lastModified = Date.parse(r.modified_at || '') || Date.now();
  const gone = () => Object.assign(new Error('owner_changed'), {code: 'owner_changed', retry: false, text: `${r.name}: 로그인이 바뀌어 업무 자료로 보내지 않았어요`});
  return {name: r.name, size: Number(r.size_bytes) || 0, type: r.mime || '', lastModified, load: async () => {
    if (scopeOf() !== owner) throw gone();
    let blob;
    try { blob = await rowBlob(r, 'media'); } // 이 폰 = 앱 다리, 내 PC = 바구니 문, 원드라이브 = 원드라이브에서 바로
    catch (e) { throw Object.assign(new Error('file_fetch_failed'), {code: 'file_fetch_failed', text: `${r.name}: ${errorText(codeOf(e))}`, cause: e}); }
    if (scopeOf() !== owner) throw gone();
    return new File([blob], r.name, {type: r.mime || blob.type || '', lastModified});
  }};
};
async function sendToLibrary(rows) {
  const list = (rows || []).filter(Boolean), scope = state.scope, owner = scopeOf();
  const pcOk = r => r.source !== PC || pc.canXfer;
  if (!list.every(pcOk)) notify(word('WORK ON+ 파일 올리기를 새 판(0.4.0)으로 바꾸면 내 PC 파일도 업무 자료로 보내요'), {record: false});
  const files = list.filter(r => !r.is_folder && pcOk(r));
  for (const f of list.filter(r => r.is_folder && pcOk(r))) {
    const tree = await treeRead(f, scope);
    if (state.scope !== scope) return;
    if (tree === undefined) continue;
    const bytesOf = t => t.files.reduce((n, r) => n + (r.source === 'gd' ? 0 : Number(r.size_bytes) || 0), 0);
    if (tree.files.length > LIB_TREE_MAX || bytesOf(tree) > LIB_TREE_BYTES) { notify(libTreeTooBigText(f.name), {error: true, record: false}); continue; }
    if (!tree.files.length) { notify(`${f.name}: 폴더 안에 보낼 파일이 없어요`, {record: false}); continue; }
    files.push(...tree.files);
  }
  if (!files.length) return;
  const big = files.filter(r => r.source !== 'gd' && Number(r.size_bytes) > LIBRARY_MAX_BYTES);
  if (big.length) notify(`업무 자료는 파일당 100MB까지예요: ${big.map(r => r.name).join(', ')}`, {error: true, record: false});
  const had = files.filter(r => r.library_doc_id), rest = files.filter(r => !r.library_doc_id && !big.includes(r));
  // 바이트는 여기서 받지 않는다(등록 창 먼저). 구글 드라이브는 연결만이라 받을 것이 없다.
  const items = rest.map(r => (r.source === 'gd' ? {link: {source: 'gd', id: r.item_id}, name: r.name, size: Number(r.size_bytes) || 0, type: r.mime || ''} : libStub(r, owner)));
  let out = {opened: false, already: []};
  if (items.length) {
    let ready = false;
    try { ready = await libraryReady(); } catch { ready = false; }
    if (state.scope !== scope) return;
    if (!ready) { notify('업무 자료를 열지 못했어요. 잠시 뒤 다시 해 주세요.', {error: true, record: false}); return; }
    // S69-89: 등록 창(기록 한 칸)을 열기 전에 고르기를 끝내고 그 뒤로가기 겹이 빠지기를 기다린다. 창이 뜬 뒤에 겹을 닫으면 그 뒤로가기가 창을 닫는다.
    if (state.panes.some(p => p.picked.size)) { for (const p of state.panes) { p.picked.clear(); p.anchor = ''; } for (const p of state.panes) paintPicks(p); await pickBack.settled(); if (state.scope !== scope) return; }
    out = window.KPTULibrary.startUploadFromFiles(items) || out;
  }
  const already = [...had.map(r => ({name: r.name, id: r.library_doc_id})), ...(out.already || [])];
  if (already.length) {
    const one = already.length === 1 ? already[0] : null;
    notify(one ? `이미 업무 자료에 있어요 · ${one.name}` : `${already.length}개는 이미 업무 자료에 있어요`, {record: false, ...(one ? {actions: [{label: '보기', run: ({close}) => { close(); openLibraryDoc(one.id); }}]} : {})});
  }
  if (out.opened) unpick();
}
// ---------- 올리기(FILES-통합 2-④, S49-33, 명진 결정 H-3·H-4·H-6, 시안 ⑦) ----------
// PC: 바탕화면 파일을 목록 칸(그 칸의 지금 폴더)이나 폴더 줄에 끌어 놓기 → 점선 '여기 놓으면 ○○에 올리기'. 폰·폴드: 위 줄 [올리기] → 고르기 창.
// 같은 이름은 한 번 묻기(H-3, [그래도 하기] = 서버가 '이름 (2)'로 둘 다 둠), 200MB 넘으면 한 번 묻기(H-4, 2GB까지).
// 파일마다 서버(upload_open)가 작업표 줄(기기 줄)과 그 클라우드의 이어 올리기 자리를 열어 주고, 이 화면이 그 자리로 5MB씩 직접 보낸다(파일이 서버를 거치지 않음).
// 자리 주소는 그 한 건 응답에만 오고 이 탭 메모리에만 둔다. 조각마다 서버에 보낸 바이트를 알리고(전송 목록 진행), 끝나면 서버가 클라우드에 물어 맞춘 뒤 색인에 넣는다.
// H-6: 올리는 중 화면을 숨기면 그 자리에서 멈추고(작업표 '일시 정지'), 다시 보이면 쥐고 있던 파일로 남은 조각부터. 탭을 닫으면 멈춤으로 남고,
//   다시 연 화면은 그 줄을 서버에서 끝내고 목록에 두지 않는다(한 번만 알림 — FILES-기기멈춤줄없앰 2026-11-30, [이어 업로드]는 11-29 "걍 없애").
// 파일 손잡이(upFiles)는 이 탭 메모리에만 — 기기 저장 없음.
const upFiles = new Map();
const up = {queue: [], cur: null, pumping: false, hiddenStop: false};
// UI-올리기진행표시 ②: 이 탭이 보내는 기기 파일마다 공용 올리는 줄 하나(trackUpload). 맨 위 줄('올리는 중 n개 · 보낸 양/전체 · %')은
// 이 화면 위쪽(data-fx-uprows), 다른 화면으로 가면 하단바 위 한 줄. %는 조각(5MB) 안에서도 브라우저가 실제로 보낸 양(upload-send.mjs).
// ✕ = 그 줄 멈춤(전송 목록의 [멈춤]과 같은 서버 요청 — 멈춘 기기 줄은 이어 갈 수 없어 서버에서 끝내고 목록에서 뺀다, devDrop).
// 숨김·멈춤(작업표 '일시 정지')이 되면 표시만 내린다(다시 보이면 남은 조각부터 새 표시로).
mountUploadRows(root?.querySelector('[data-fx-uprows]'), {compact: true, has: job => job.fxUp === true});
function upJob(item) {
  if (item.job && !item.job.cancelled()) return item.job;
  const job = trackUpload({file: item.file, name: item.file.name, size: item.file.size});
  job.fxUp = true; item.job = job;
  job.signal.addEventListener('abort', () => { if (item.job === job && !item.letGo) { item.job = null; jobsDo('job_pause', [item.id]); } }, {once: true});
  return job;
}
// 표시만 내린다(서버 줄은 그대로). 숨김·사람이 멈춤·실패 뒤.
function upLetGo(item, how, why = '') {
  const job = item.job; if (!job) return;
  item.job = null;
  if (how === 'done') job.done();
  else if (how === 'failed') job.fail(why);
  else { item.letGo = true; job.cancel(); item.letGo = false; }
}
const upOurs = id => up.cur?.id === id || up.queue.some(q => q.id === id);
// 클라우드 → 폰(3-③): 파일(폴더는 xferRun이 treeDev로 — S53-8, 구글 문서·크기 모름은 xferPlan이 거름). 같은 이름은 한 번 묻고 [그래도 하기]면 앱이 '이름 (2)'로 둘 다 둔다(덮어쓰기 없음).
//   S53-8: 폰 안끼리도 같은 길(폰에서 읽어 받을 폴더에 새 파일로, 옮기기면 다 쓴 것만 원본을 폰 휴지통으로).
//   하나씩 차례로: Edge media로 받은 바이트를 앱 다리로 384KB씩 넘긴다(화면이 열린 동안). 전송 줄은 같은 저장소 옮기기와 같은 state.run.
async function cloudToPhone(rows, dest, mode = 'copy') {
  const inPhone = rows.every(r => r.source === PH);
  const plan = xferPlan(rows, dest, inPhone ? mode : 'copy');
  if (!plan.ok.length) { notify(plan.reason, {error: true, record: false}); return; }
  if (plan.blocked.length) notify(plan.blocked[0].reason, {error: true, record: false});
  let destRows = [];
  try { destRows = await phone.list(dest.parent); } catch { /* 모르면 묻지 않고 앱이 번호를 붙인다 */ }
  const same = new Set(sameNameRows(plan.ok, destRows).map(rowKey));
  const go = [];
  let sameAll = null, skipped = plan.blocked.length;
  for (const r of plan.ok) {
    if (same.has(rowKey(r))) {
      let c = sameAll;
      if (!c) {
        const res = await ask({name: r.name, text: sameNameAsk('down'), go: '그래도 하기', many: plan.ok.filter(y => same.has(rowKey(y))).length > 1});
        if (res.closed) return;
        c = res.choice; if (res.all) sameAll = c;
      }
      if (c === 'skip') { skipped++; continue; }
    }
    if (Number(r.size_bytes) > PHONE_SAVE_MAX) { notify(`${r.name}: 폰으로는 1GB까지 받아요`, {error: true, record: false}); skipped++; continue; }
    go.push(r);
  }
  if (!go.length) { if (skipped) notify(xferDoneText('copy', {skipped}), {record: false}); return; }
  // APP-뒤에서받기 ①: 클라우드 → 폰이면 폰 앱이 뒤에서 받는다(앱을 나가도 이어 받음, 옮기기는 다 받은 뒤에만 원본 휴지통). 못 맡기면 아래 지금 길.
  if (!inPhone && await downHand(mode, go, () => dest.parent, {skipped})) return;
  const scope = state.scope, landed = [];
  const run = state.run = {mode, total: go.length, at: 1, done: 0, failed: 0, name: go[0].name, code: '', pending: false};
  paintXfer();
  try {
    for (const r of go) {
      run.name = r.name; run.at = run.done + run.failed + 1; paintXfer();
      try {
        const blob = await rowBlob(r, 'media');
        if (state.scope !== scope) return;
        const res = await phone.save(dest.parent, r.name, blob);
        if (!res.ok) throw Object.assign(new Error('phone_write'), {phoneWrite: res.error});
        run.done++; landed.push(r);
      } catch (e) { run.failed++; run.code ||= e?.phoneWrite ? 'w:' + e.phoneWrite : codeOf(e); }
      if (state.scope !== scope) return;
    }
  } finally {
    if (state.run === run) state.run = null;
    paintXfer(); paintBar();
  }
  await phoneRefresh([dest.parent]);
  // 옮기기(S52-43 ②): 폰에 다 쓴 것만 원본을 그 클라우드(폰 안끼리면 폰) 휴지통으로(확인은 moveRows가 한 번 물음).
  const kept = mode !== 'move' ? 0 : inPhone ? await trashOriginals(PH, landed) : await trashLanded(landed);
  if (mode === 'move' && inPhone && landed.length) await phoneRefresh([...new Set(landed.map(r => r.parent_id))], {gone: landed.map(rowKey)});
  const why = run.code ? (run.code.startsWith('w:') ? phoneWriteText(run.code.slice(2), {del: phone.state.del === true}) : errorText(run.code)) : '';
  const note = kept ? `${kept}개는 폰에 받았지만 원본을 휴지통으로 보내지 못해 그대로 있어요` : run.failed ? why : '';
  notify(xferDoneText(mode, {done: run.done, failed: run.failed, skipped}), {error: !!run.failed || !!kept, note, record: false});
}
// APP-뒤에서받기 ①(요청 4226): 클라우드 줄들을 폰 앱 뒤에서 받기에 맡긴다. dirOf(row) = 받을 폰 폴더. 답 = 맡겼나(false면 부른 곳이 지금 길로).
//   앱이 500개씩 묶음으로 받는다(폴더째 옮기기는 한 묶음에 안 들어가면 지금 길). 위젯 로그인이 없으면 앱 로그인으로 한 번 만든다(올리기와 같은 길).
async function downHand(mode, rows, dirOf, {whole = false, note = '', skipped = 0, folder = ''} = {}) {
  if (!appUp.usable) return false;
  let on = await appUp.ready();
  if (!on && appUp.canLogin()) on = await appUp.login();
  if (!on || !appUp.canDown()) return false;
  const items = downItems(rows, dirOf);
  const chunks = items && downChunks(items, {whole});
  if (!chunks?.length) return false;
  let sent = 0, why = '';
  for (const c of chunks) {
    const r = await appUp.down({mode, whole, items: c});
    if (!r.ok) { if (!sent) return false; why = r.error; break; }
    sent += c.length;
  }
  paintXfer();
  const head = folder ? `${folder}: ` : '';
  const left = items.length - sent;
  notify(`${head}폰으로 ${sent}개 받기 시작 · 앱을 나가도 이어 받아요`, {error: left > 0,
    note: [left > 0 ? `${left}개는 맡기지 못했어요(${downReasonText(why)})` : '', skipped ? `${skipped}개 건너뜀` : '', note].filter(Boolean).join(' · '), record: false});
  return true;
}
// 앱이 받기 묶음 상태를 알릴 때마다(받는 중·끝남·멈춤) 전송 줄을 다시 그리고, 끝난 묶음은 한 번만 알린 뒤 받은 폰 폴더·클라우드 목록을 새로 읽는다.
//   이 화면이 보일 때만 끝을 반영한다(다른 화면이면 앱에 남겨 두었다가 돌아왔을 때 — 앱이 끝난 묶음을 다시 알려 준다).
function downChanged(job) {
  if (!root) return;
  paintXfer();
  if (job.state === 'run' || !visible()) return;
  const key = `${job.id}:${job.state}:${job.left}`;
  if (downDone.has(key)) return;
  downDone.add(key);
  const t = downDoneText(job);
  notify(t.text, {error: t.error, note: t.note, record: false});
  if (job.state === 'done') appUp.downSeen(job.id);
  if (job.dirs.length) phoneRefresh(job.dirs);
  if (job.mode === 'move' && job.state === 'done') sync({reason: 'down'});
}
appUp.onDown(downChanged);
// 폰 파일 → 클라우드: 파일(폴더는 xferRun이 treeUp으로 — S53-8). 한 번에 PHONE_UP_MAX개까지 폰에서 읽어 올리기 길로 넘긴다(넘으면 한 줄 알림).
const PHONE_UP_MAX = 20;
// 옮기기(S52-43 ②): 서버가 올린 파일을 맞춘 뒤(upload_done)에만 폰 원본을 안드로이드 휴지통으로(내 PC 옮기기와 같은 길, devGone).
async function phoneToCloud(rows, dest, mode = 'copy') {
  const files = rows.filter(r => !r.is_folder);
  if (!files.length) return;
  if (await putHand(files, dest, mode)) return;
  if (files.length > PHONE_UP_MAX) notify(`폰 파일은 한 번에 ${PHONE_UP_MAX}개까지 보내요. 앞 ${PHONE_UP_MAX}개만 보냅니다.`, {record: false});
  const scope = state.scope, out = [], from = new Map();
  state.busy = '폰 파일 가져오는 중'; paintBar();
  try {
    for (const r of files.slice(0, PHONE_UP_MAX)) {
      try {
        const blob = await phone.blob(r.item_id);
        const f = new File([blob], r.name, {type: r.mime || blob.type || '', lastModified: Date.parse(r.modified_at || '') || Date.now()});
        out.push(f); from.set(f, {source: PH, path: r.item_id});
      } catch (e) { notify(`${r.name}: ${errorText(codeOf(e))}`, {error: true, record: false}); }
      if (state.scope !== scope) return;
    }
  } finally { if (state.scope === scope) { state.busy = ''; paintBar(); } }
  if (out.length) await uploadFiles(out, dest, {devMove: mode === 'move' ? from : null});
}
// APP-뒤에서올리기 ②(요청 4226 ②): 이 폰 파일을 폰 앱 뒤에서 올리기에 맡긴다. 답 = 맡겼거나 사람이 그만둠(true) / 앱이 못 맡음(false → 부른 곳이 지금 길로).
//   물을 것(같은 이름·200MB 넘음)은 지금 길과 같은 창(upChoose)으로, 파일 대신 이름·크기만 든 칸으로 묻는다.
//   한 묶음은 200개까지 — 더 고르면 200개씩 나눠 차례로 맡기고(FIX4561, 한 번에 PUT_HAND_TOTAL개까지), 전송 줄·끝 알림은 한 무리로(putGroups).
//   옮기기: 앱이 다 올린 뒤 이 화면이 보일 때 원본을 폰 휴지통으로(putChanged — 지금 길과 같은 trashOriginals).
async function putHand(files, dest, mode) {
  if (!appUp.usable || !dest?.source || !SOURCES.includes(dest.source) || state.ask || state.busy) return false;
  let on = await appUp.ready();
  if (!on && appUp.canLogin()) on = await appUp.login();
  if (!on || !appUp.canPut()) return false;
  if (files.length > PUT_HAND_TOTAL) {
    // 지금 길은 앞 20개만 보내므로 넘기지 않고, 고른 것을 그대로 두고 알린다(아무것도 빠뜨리지 않음).
    notify(`폰 파일은 한 번에 ${PUT_HAND_TOTAL}개까지 올려요. 나눠서 선택해 주세요`, {error: true, record: false});
    return true;
  }
  if (!putChunks(files, dest)) return false;
  const scope = state.scope;
  // 묻기는 고른 것 전부를(수 상한 = 나눠 맡기는 전체 상한 하나 — FIX4561b: 화면 안 올리기 상한 200에서 먼저 잘리면 나머지가 조용히 빠졌다).
  const pick = await upChoose(files.map(r => ({name: r.name, size: Number(r.size_bytes), type: r.mime || '', row: r})), dest, {max: PUT_HAND_TOTAL});
  if (state.scope !== scope || !pick) return true;
  if (!pick.go.length) { if (pick.skipped) notify(`${pick.skipped}개 건너뜀`, {record: false}); return true; }
  const chunks = putChunks(pick.go.map(f => f.row), dest);
  const group = {ids: new Set(), handing: true};
  const r = chunks ? await putHandAll(p => appUp.put(p), {mode, chunks, onId: id => { group.ids.add(id); putGroups.set(id, group); }})
    : {ids: [], handed: 0, left: pick.go.length, error: 'bad'};
  group.handing = false;
  const why = putReasonText(r.error === 'permission' ? 'permission' : 'internal');
  const verb = mode === 'move' ? '옮기기' : '업로드';
  if (!r.handed) {
    if (state.scope === scope) notify(`폰 앱에 맡기지 못했어요(${why})`, {error: true, note: '다시 해 주세요', record: false});
    return true;
  }
  // 맡기는 사이 먼저 끝난 묶음이 있으면 이제 무리로 한 번 알린다.
  const ended = appUp.puts().find(j => group.ids.has(j.id) && j.state !== 'run');
  if (ended) putChanged(ended).catch(() => {});
  if (state.scope !== scope) return true;
  paintXfer();
  if (r.left) {
    notify(`클라우드로 ${r.handed}개 ${verb} 시작 · 남은 ${r.left}개는 폰 앱에 맡기지 못했어요`, {error: true, note: `${why} · 남은 것은 다시 선택해 주세요`, record: false});
    return true;
  }
  notify(`클라우드로 ${r.handed}개 ${verb} 시작 · 앱을 나가도 이어 올려요`, {note: pick.skipped ? `${pick.skipped}개 건너뜀` : '', record: false});
  return true;
}
// 폴더째(treeUp): 만든 클라우드 하위 폴더(parentOf(r._at))로 안의 폰 파일을 한 묶음으로 맡긴다. 답 = 맡겼나(false면 부른 곳이 지금 길로).
//   200개를 넘거나 앱이 못 맡으면 지금 길(나누면 옮기기의 '하나라도 못 하면 원본 그대로'가 묶음마다 갈라진다).
async function putTree(mode, rows, dest, parentOf) {
  if (!appUp.usable || rows.length > PUT_MAX) return false;
  let on = await appUp.ready();
  if (!on && appUp.canLogin()) on = await appUp.login();
  if (!on || !appUp.canPut()) return false;
  const items = putItems(rows, dest, r => parentOf(r._at));
  if (!items) return false;
  const r = await appUp.put({mode, whole: mode === 'move', items});
  if (r.ok) paintXfer();
  return r.ok;
}
// 앱이 올리기 묶음 상태를 알릴 때마다(올리는 중·끝남·멈춤) 전송 줄을 다시 그리고, 끝난 묶음은 한 번만 알린 뒤 클라우드 목록을 맞춘다.
//   옮기기는 다 끝난 묶음의 올린 폰 원본(moved)을 이 화면이 휴지통으로 보낸 뒤(사진·동영상은 안드로이드 확인 창) 앱 기록을 지운다.
//   이 화면이 보일 때만 끝을 반영한다(다른 화면이면 앱에 남겨 두었다가 [파일]로 돌아왔을 때 — 앱이 끝난 묶음을 다시 알려 준다).
async function putChanged(job) {
  if (!root) return;
  paintXfer();
  if (job.state === 'run' || !visible()) return;
  // 나눠 맡긴 무리는 모두 끝나야(또는 멈춰야) 한 번 알린다(FIX4561). 아직 맡기는 중·앱이 알리지 않은 묶음이 있으면 기다린다.
  const group = putGroups.get(job.id);
  const members = group ? appUp.puts().filter(j => group.ids.has(j.id)) : [job];
  if (group && (group.handing || members.length < group.ids.size || members.some(j => j.state === 'run'))) return;
  const all = putMerge(members);
  const key = `${members.map(j => j.id).join(',')}:${all.state}:${all.left}`;
  if (putDone.has(key)) return;
  putDone.add(key);
  // 옮기기 원본: 다 끝난 묶음 것만(무리 안 다른 묶음이 멈췄어도 — 아래에서 그 묶음 기록을 지우므로 지금 보낸다).
  let kept = 0;
  const moved = members.filter(j => j.state === 'done' && j.mode === 'move').flatMap(j => j.moved);
  if (moved.length) {
    try { kept = await trashOriginals(PH, moved.map(path => ({item_id: path}))); } catch { kept = moved.length; }
    await phoneRefresh(all.dirs, {gone: moved.map(path => rowKey({source: PH, item_id: path}))});
  }
  const t = putDoneText(all, {kept});
  notify(t.text, {error: t.error, note: t.note, record: false});
  // 끝난 묶음만 앱 기록을 지우고 무리에서 뺀다(멈춘 묶음은 앱이 이어 올린 뒤 다시 알린다).
  for (const j of members) {
    if (j.state !== 'done') continue;
    appUp.putSeen(j.id);
    group?.ids.delete(j.id); putGroups.delete(j.id);
  }
  if (all.done > 0) sync({reason: 'put'});
}
appUp.onPut(putChanged);
// ---------- 내 PC ↔ 클라우드(S52-41 FILES-내PC클라우드옮기기) ----------
// 옮기기로 올리는 기기 파일(내 PC·이 폰): 작업표 줄 id → {source, path}(이 탭 메모리만). 서버가 올린 파일을 맞춘 뒤(upload_done)에만
//   원본을 그 기기 휴지통으로(내 PC = 윈도우 휴지통, 이 폰 = 안드로이드 휴지통 — 폰 앱이 파일만 받음).
const upDevMove = new Map();
async function devGone(jobId) {
  const it = upDevMove.get(jobId);
  if (!it) return;
  upDevMove.delete(jobId);
  if (it.group) { it.group.left.delete(jobId); await groupGone(it.group); return; }
  const where = it.source === PC ? '내 PC' : '폰';
  try {
    if (it.source === PC) await pc.trash(it.path);
    else { const d = await phone.op({op: 'trash', paths: [it.path]}); if (!d?.ok || !d.count) throw new Error(d?.error || 'phone_write'); }
    const dir = it.source === PC ? pcParent(it.path) : phoneParent(it.path);
    await phoneRefresh([dir], {source: it.source, gone: [rowKey({source: it.source, item_id: it.path})]});
  } catch (e) {
    notify(`올렸지만 ${where} 원본은 휴지통으로 보내지 못했어요`, {error: true, note: it.source === PC ? errorText(codeOf(e)) : phoneWriteText(e?.message, {del: phone.state.del === true}), record: false});
  }
}
// 폴더째 옮기기 묶음 안의 줄이 실패: 묶음은 원본을 지우지 않는다(다 끝나면 한 번 알림).
function devFailed(jobId) {
  const it = upDevMove.get(jobId);
  if (!it?.group) return;
  upDevMove.delete(jobId);
  it.group.failed = true; it.group.left.delete(jobId);
  groupGone(it.group);
}
// 내 PC 파일 → 클라우드: 파일(폴더는 xferRun이 treeUp으로 — S53-8), 한 번에 20개·한 파일 1GB까지. 문에서 4MB씩 읽어 지금 올리기 길(같은 이름·200MB 묻기·전송 목록·진행 표시 그대로)로.
async function pcToCloud(rows, dest, mode) {
  const plan = xferPlan(rows, dest, 'copy');
  if (!plan.ok.length) { notify(plan.reason, {error: true, record: false}); return; }
  if (plan.blocked.length) notify(plan.blocked[0].reason, {error: true, record: false});
  let files = plan.ok.filter(r => {
    if (Number(r.size_bytes) <= PC_FILE_MAX) return true;
    notify(`${r.name}: 내 PC에서는 한 파일 1GB까지 보내요`, {error: true, record: false});
    return false;
  });
  if (files.length > PC_XFER_MAX) { notify(`내 PC 파일은 한 번에 ${PC_XFER_MAX}개까지 보내요. 앞 ${PC_XFER_MAX}개만 보냅니다.`, {record: false}); files = files.slice(0, PC_XFER_MAX); }
  if (!files.length) return;
  const scope = state.scope, out = [], from = new Map();
  try {
    for (const [i, r] of files.entries()) {
      state.busy = `내 PC 파일 가져오는 중 (${i + 1}/${files.length})`; paintBar();
      try {
        const blob = await pc.read(r.item_id, {size: r.size_bytes});
        const f = new File([blob], r.name, {type: blob.type || '', lastModified: Date.parse(r.modified_at || '') || Date.now()});
        out.push(f); from.set(f, {source: PC, path: r.item_id});
      } catch (e) { notify(`${r.name}: ${errorText(codeOf(e))}`, {error: true, record: false}); }
      if (state.scope !== scope) return;
    }
  } finally { if (state.scope === scope) { state.busy = ''; paintBar(); } }
  if (out.length) await uploadFiles(out, dest, {devMove: mode === 'move' ? from : null});
}
// 내 PC 안 옮기기·복사(S52-43 ① FILES-내PC쓰기, 0.5.0+ 문): 옮기기는 파일·폴더(폴더는 같은 드라이브 안은 문이 한 번에).
//   S53-8 FILES-폴더째PC폰: 폴더 복사는 treeDev(같은 폴더 모양을 만들고 안의 파일을 문이 하나씩 복사), 다른 드라이브로 폴더 옮기기도 treeDev(다 복사된 뒤에만 원본 휴지통).
//   같은 이름은 한 번 묻고 [그래도 하기]면 문이 '이름 (2)'로 둘 다 둔다(덮어쓰기 없음). 하나씩 차례로, 끝나면 보낸 곳·받은 곳 목록을 문에서 다시 읽는다.
async function pcInPc(rows, dest, mode) {
  const plan = xferPlan(rows, dest, mode);
  const dirCopies = mode === 'copy' ? plan.ok.filter(r => r.is_folder) : [];
  const list = plan.ok.filter(r => !dirCopies.includes(r));
  if (plan.blocked.length) notify(plan.blocked[0].reason, {error: true, record: false});
  if (!plan.ok.length && !plan.blocked.length) notify(plan.reason, {error: true, record: false});
  if (list.length) await pcInPcRun(list, dest, mode);
  if (dirCopies.length) await treeDev('copy', dirCopies, dest);
}
async function pcInPcRun(list, dest, mode) {
  let destRows = [];
  try { destRows = await pc.list(dest.parent); } catch { /* 모르면 묻지 않는다: 문이 같은 이름을 거절하면 그 줄은 못 함 */ }
  const same = new Set(sameNameRows(list, destRows).map(rowKey)), numbered = new Set();
  const go = [];
  let sameAll = null, skipped = 0;
  for (const r of list) {
    if (same.has(rowKey(r))) {
      let c = sameAll;
      if (!c) {
        const res = await ask({name: r.name, text: sameNameAsk(mode), go: '그래도 하기', many: list.filter(y => same.has(rowKey(y))).length > 1});
        if (res.closed) return;
        c = res.choice; if (res.all) sameAll = c;
      }
      if (c === 'skip') { skipped++; continue; }
      numbered.add(rowKey(r));
    }
    go.push(r);
  }
  if (!go.length) { if (skipped) notify(xferDoneText(mode, {skipped}), {record: false}); return; }
  const scope = state.scope, moved = [], farDirs = [];
  const run = state.run = {mode, total: go.length, at: 1, done: 0, failed: 0, name: go[0].name, code: '', pending: false};
  paintXfer();
  try {
    for (const r of go) {
      run.name = r.name; run.at = run.done + run.failed + 1; paintXfer();
      try {
        const opt = {numbered: numbered.has(rowKey(r))};
        if (mode === 'move') { const to = await pc.move(r.item_id, dest.parent, opt); moved.push({...r, to}); if (r.is_folder) pcRenamed(r, to); }
        else await pc.copy(r.item_id, dest.parent, opt);
        run.done++;
      } catch (e) {
        // 다른 드라이브로 폴더 옮기기: 문이 한 번에 못 하니 폴더째 복사 뒤 원본 휴지통(treeDev)으로 넘긴다.
        if (mode === 'move' && r.is_folder && codeOf(e) === 'pc_other_drive') { farDirs.push(r); run.total--; }
        else { run.failed++; run.code ||= codeOf(e); }
      }
      if (state.scope !== scope) return;
    }
  } finally {
    if (state.run === run) state.run = null;
    paintXfer(); paintBar();
  }
  await phoneRefresh([dest.parent, ...moved.map(r => r.parent_id)], {source: PC, gone: moved.map(rowKey)});
  for (const r of moved) if (r.is_folder) state.children.delete(folderKey(PC, r.item_id));
  if (farDirs.length) await treeDev('move', farDirs, dest, {asked: {numbered}});
  if (!run.total) return;
  if (run.failed) { notify(xferDoneText(mode, {done: run.done, failed: run.failed, skipped}), {error: true, note: errorText(run.code), record: false}); return; }
  // S52-43 ②: 내 PC 안 옮기기는 [되돌리기] = 옮긴 것을 원래 폴더로(이름에 번호가 붙은 것은 빼고, 사람이 누른 것만).
  const back = moved.filter(r => !numbered.has(rowKey(r)));
  const undo = back.length ? async () => {
    let bad = 0;
    for (const r of back) {
      try { const to = await pc.move(r.to, r.parent_id); if (r.is_folder) pcRenamed({...r, item_id: r.to}, to); } catch { bad++; }
    }
    await phoneRefresh([dest.parent, ...back.map(r => r.parent_id)], {source: PC, gone: back.map(r => rowKey({source: PC, item_id: r.to}))});
    return bad ? false : {status: 'restored'};
  } : null;
  notify(xferDoneText(mode, {done: run.done, skipped}), undo ? {undo, label: `옮기기 ${back.length}개`} : {record: false});
}
// 이 폰 안 옮기기(FILES-옮기기한도없앰, 0.5.33+ 앱 mv): 줄마다 앱 다리 move 한 번(폴더는 폴더째 이름 바꾸기 — 안의 개수와 관계없음).
//   내 PC 안 옮기기(pcInPcRun)와 같은 모양: 같은 이름은 한 번 묻고 [그래도 하기]면 앱이 '이름 (2)'로, 끝나면 [되돌리기] = 원래 폴더로 다시 move.
async function phoneInPhone(rows, dest) {
  const plan = xferPlan(rows, dest, 'move');
  if (plan.blocked.length) notify(plan.blocked[0].reason, {error: true, record: false});
  const list = plan.ok.filter(r => (r.parent_id || null) !== (dest.parent || null));
  if (!list.length) { if (!plan.blocked.length) notify(plan.reason || xferDoneText('move', {skipped: rows.length}), {record: false}); return; }
  let destRows = [];
  try { destRows = await phone.list(dest.parent); } catch { /* 모르면 묻지 않는다: 같은 이름이면 앱이 exists로 거절 */ }
  const same = new Set(sameNameRows(list, destRows).map(rowKey)), numbered = new Set(), go = [];
  let sameAll = null, skipped = 0;
  for (const r of list) {
    if (same.has(rowKey(r))) {
      let c = sameAll;
      if (!c) {
        const res = await ask({name: r.name, text: sameNameAsk('move'), go: '그래도 하기', many: list.filter(y => same.has(rowKey(y))).length > 1});
        if (res.closed) return;
        c = res.choice; if (res.all) sameAll = c;
      }
      if (c === 'skip') { skipped++; continue; }
      numbered.add(rowKey(r));
    }
    go.push(r);
  }
  if (!go.length) { if (skipped) notify(xferDoneText('move', {skipped}), {record: false}); return; }
  const scope = state.scope, moved = [];
  const run = state.run = {mode: 'move', total: go.length, at: 1, done: 0, failed: 0, name: go[0].name, code: '', pending: false};
  paintXfer();
  try {
    for (const r of go) {
      run.name = r.name; run.at = run.done + run.failed + 1; paintXfer();
      const d = await phone.op({op: 'move', path: r.item_id, dir: dest.parent || '', ...(numbered.has(rowKey(r)) ? {numbered: true} : {})});
      if (d?.ok && d.path) { moved.push({...r, to: d.path}); run.done++; }
      else { run.failed++; run.code ||= 'w:' + (d?.error || 'write'); }
      if (state.scope !== scope) return;
    }
  } finally {
    if (state.run === run) state.run = null;
    paintXfer(); paintBar();
  }
  await phoneRefresh([dest.parent, ...moved.map(r => r.parent_id)], {gone: moved.map(rowKey)});
  for (const r of moved) if (r.is_folder) state.children.delete(folderKey(PH, r.item_id));
  if (run.failed) { notify(xferDoneText('move', {done: run.done, failed: run.failed, skipped}), {error: true, note: phoneWriteText(run.code.slice(2), {del: phone.state.del === true}), record: false}); return; }
  // [되돌리기] = 옮긴 것을 원래 폴더로(이름에 번호가 붙은 것은 빼고, 사람이 누른 것만 — 같은 다리).
  const back = moved.filter(r => !numbered.has(rowKey(r)));
  const undo = back.length ? async () => {
    let bad = 0;
    for (const r of back) { const d = await phone.op({op: 'move', path: r.to, dir: r.parent_id || ''}); if (!d?.ok) bad++; }
    await phoneRefresh([dest.parent, ...back.map(r => r.parent_id)], {gone: back.map(r => rowKey({source: PH, item_id: r.to}))});
    return bad ? false : {status: 'restored'};
  } : null;
  notify(xferDoneText('move', {done: run.done, skipped}), undo ? {undo, label: `옮기기 ${back.length}개`} : {record: false});
}
// 클라우드 파일 → 내 PC 폴더: 파일(폴더는 xferRun이 treeDev로 — S53-8, 구글 문서·크기 모름은 xferPlan이 거름). 같은 이름은 한 번 묻고 [그래도 하기]면 문이 '이름 (2)'로 둘 다 둔다(덮어쓰기 없음).
//   하나씩 차례로: Edge media로 받은 바이트를 문에 4MB씩 새 파일로 쓴다(화면이 열린 동안). 옮기기면 다 쓴 것만 그 클라우드 휴지통으로.
async function cloudToPc(rows, dest, mode) {
  const plan = xferPlan(rows, dest, 'copy');
  if (!plan.ok.length) { notify(plan.reason, {error: true, record: false}); return; }
  if (plan.blocked.length) notify(plan.blocked[0].reason, {error: true, record: false});
  let destRows = [];
  try { destRows = await pc.list(dest.parent); } catch { /* 모르면 묻지 않는다: 문이 같은 이름을 거절하면 그 줄은 못 함으로 남는다 */ }
  const same = new Set(sameNameRows(plan.ok, destRows).map(rowKey)), numbered = new Set();
  let go = [], sameAll = null, skipped = plan.blocked.length;
  for (const r of plan.ok) {
    if (same.has(rowKey(r))) {
      let c = sameAll;
      if (!c) {
        const res = await ask({name: r.name, text: sameNameAsk(mode === 'move' ? 'move' : 'down'), go: '그래도 하기', many: plan.ok.filter(y => same.has(rowKey(y))).length > 1});
        if (res.closed) return;
        c = res.choice; if (res.all) sameAll = c;
      }
      if (c === 'skip') { skipped++; continue; }
      numbered.add(rowKey(r));
    }
    if (Number(r.size_bytes) > PC_FILE_MAX) { notify(`${r.name}: 내 PC로는 한 파일 1GB까지 받아요`, {error: true, record: false}); skipped++; continue; }
    go.push(r);
  }
  if (go.length > PC_XFER_MAX) { notify(`내 PC로는 한 번에 ${PC_XFER_MAX}개까지 받아요. 앞 ${PC_XFER_MAX}개만 받습니다.`, {record: false}); skipped += go.length - PC_XFER_MAX; go = go.slice(0, PC_XFER_MAX); }
  if (!go.length) { if (skipped) notify(xferDoneText(mode, {skipped}), {record: false}); return; }
  const scope = state.scope, landed = [];
  const run = state.run = {mode, total: go.length, at: 1, done: 0, failed: 0, name: go[0].name, code: '', pending: false};
  paintXfer();
  try {
    for (const r of go) {
      run.name = r.name; run.at = run.done + run.failed + 1; paintXfer();
      try {
        const blob = await rowBlob(r, 'media');
        if (state.scope !== scope) return;
        await pc.save(dest.parent, r.name, blob, {numbered: numbered.has(rowKey(r))});
        run.done++; landed.push(r);
      } catch (e) { run.failed++; run.code ||= codeOf(e); }
      if (state.scope !== scope) return;
    }
  } finally {
    if (state.run === run) state.run = null;
    paintXfer(); paintBar();
  }
  await phoneRefresh([dest.parent], {source: PC});
  // 옮기기: 내 PC에 다 쓴 것만 원본을 그 클라우드 휴지통으로(사람이 [옮기기]를 누른 것, 확인은 moveRows가 한 번 물음).
  const kept = mode === 'move' ? await trashLanded(landed) : 0;
  const why = run.code ? errorText(run.code) : '';
  const note = kept ? `${kept}개는 내 PC에 받았지만 원본을 휴지통으로 보내지 못해 그대로 있어요` : run.failed ? why : '';
  notify(xferDoneText(mode, {done: run.done, failed: run.failed, skipped}), {error: !!run.failed || !!kept, note, record: false});
}
// 기기(내 PC·이 폰)에 다 받은 클라우드 원본만 그 클라우드 휴지통으로(옮기기). 답 = 못 보낸 개수(원본이 남음).
async function trashLanded(landed) {
  let kept = 0;
  for (const g of groupBySource(landed || [])) {
    let ids = g.rows.map(r => r.item_id);
    while (ids.length) {
      const d = await write('trash', {source: g.source, ids}, '원본을 휴지통으로 보내는 중');
      if (!d) { kept += ids.length; break; }
      await applyWrite(d, touchedFolders(g.rows));
      kept += (d.failed || []).length;
      ids = Array.isArray(d.left) ? d.left : [];
    }
  }
  return kept;
}
// UX-이미있는파일알림: 기기에서 새로 넣는 파일(고르기·끌어 놓기·붙여넣기)만 먼저 같은 파일을 찾는다(same-file.js 공용). 클라우드끼리 옮기기·복사(devMove)는 묻지 않는다.
async function uploadNewFiles(files, dest) {
  let keep = files;
  try { keep = (await screenSameFiles(files)).files; } catch { keep = files; }
  if (keep.length) await uploadFiles(keep, dest);
}
async function uploadFiles(files, dest, {devMove = null} = {}) {
  if (!dest?.source || !SOURCES.includes(dest.source)) return;
  if (state.ask || state.busy) { notify('다른 일을 묻는 중이에요. 끝난 뒤 다시 해 주세요.', {record: false}); return; }
  const scope = state.scope;
  const pick = await upChoose(files, dest);
  if (!pick || state.scope !== scope) return;
  const {go, skipped} = pick;
  if (!go.length) { if (skipped) notify(`${skipped}개 건너뜀`, {record: false}); return; }
  const opened = await openUploads(go, dest, {devMove});
  if (!opened || state.scope !== scope) return;
  notify(upStartText(opened), {note: skipped ? `${skipped}개 건너뜀` : '', record: false});
  upPump();
}
// 올릴 파일 고르기(고르기·끌어 놓기·이 폰에서 올리기 공용): 못 올리는 것은 알리고, 받을 폴더에 같은 이름·200MB 넘는 것은 묻는다.
//   files = File 또는 {name, size, type} 칸(APP-뒤에서올리기 ② — 바이트 없이 묻기만). 답 = {go, skipped} 또는 null(고를 것 없음·창을 닫음·화면이 바뀜).
//   max = 수 상한(uploadPlan, 기본 화면 안 올리기 200). skipped = 못 올리는 것(이름·2GB·수 상한) + 사람이 건너뛴 것 — 시작 알림이 덮어도 빠진 수가 남게(FIX4561b).
async function upChoose(files, dest, {max} = {}) {
  const plan = uploadPlan(files, n => checkFileBase(n).ok, max ? {max} : {});
  if (!plan.ok.length) { if (plan.blocked.length) notify(plan.reason, {error: true, record: false}); return null; }
  if (plan.blocked.length) notify(plan.blocked[0].reason, {error: true, record: false});
  const scope = state.scope;
  let destRows = [];
  try { const v = await folderRowsNow(dest.source, dest.parent, plan.ok); destRows = Array.isArray(v) ? v : []; } catch { /* 모르면 묻지 않고 서버가 번호를 붙인다 */ }
  const same = new Set(upSameName(plan.ok, destRows));
  const go = [];
  let sameAll = null, bigAll = null, skipped = plan.blocked.length;
  for (const f of plan.ok) {
    if (same.has(f)) {
      let c = sameAll;
      if (!c) {
        const res = await ask({name: f.name, text: sameNameAsk('up'), go: '그래도 하기', many: plan.ok.filter(y => same.has(y)).length > 1});
        if (res.closed) return null;
        c = res.choice; if (res.all) sameAll = c;
      }
      if (c === 'skip') { skipped++; continue; }
    }
    if (upBig(f)) {
      let c = bigAll;
      if (!c) {
        const res = await ask({name: f.name, text: bigAsk({size_bytes: f.size}, 'up'), note: UPLOAD_BIG_HOW, go: '그래도 업로드', many: plan.ok.filter(upBig).length > 1});
        if (res.closed) return null;
        c = res.choice; if (res.all) bigAll = c;
      }
      if (c !== 'go') { skipped++; continue; }
    }
    go.push(f);
  }
  if (state.scope !== scope) return null;
  return {go, skipped};
}
// 줄을 모두 먼저 연다(전송 목록에 한 줄씩 '기다림'으로 보이게) → 부른 곳이 upPump로 차례로 보낸다. 답 = 연 줄 수.
//   group·rows(S53-8 폴더째 옮기기): 연 줄을 묶음에 넣고(rows[i] = go[i]의 원본 줄), 하나라도 못 열면 묶음은 원본을 지우지 않는다.
async function openUploads(go, dest, {devMove = null, group = null, rows = null} = {}) {
  const scope = state.scope;
  state.jobsBusy = true; paintBar();
  let opened = 0;
  try {
    for (const [i, f] of go.entries()) {
      let d;
      try {
        d = await rt().api(FN, {method: 'POST', body: {action: 'upload_open', confirm: true, to_source: dest.source, to: dest.parent, name: f.name, size: f.size,
          ...(f.type ? {mime: f.type} : {}), ...(upBig(f) ? {big: true} : {})}, singleFlight: false, timeoutMs: 60000});
      } catch (e) { if (group) group.failed = true; if (state.scope === scope) notify(`${f.name}: ${writeErrorText(codeOf(e))}`, {error: true, record: false}); continue; }
      if (state.scope !== scope) return opened;
      if (!d?.job?.id) { if (group) group.failed = true; continue; }
      opened++;
      upHere.add(d.job.id);
      // 줄을 목록에 그리기 전에 이 탭 큐에 넣는다(이 탭이 쥔 기기 줄만 목록에 남는다 — deviceStalled).
      if (d.job.status !== 'done') { upFiles.set(d.job.id, f); up.queue.push({id: d.job.id, file: f}); }
      setJobs(mergeJobs(state.jobs, [d.job]));
      if (devMove?.has(f)) upDevMove.set(d.job.id, devMove.get(f));
      if (group) { group.left.add(d.job.id); group.rows.push(rows[i]); upDevMove.set(d.job.id, {group}); }
      if (d.job.status === 'done') { applyWrite(d); devGone(d.job.id); continue; }
    }
  } finally { if (state.scope === scope) { state.jobsBusy = false; paintBar(); } }
  return opened;
}
// 차례로 하나씩: 서버에 '보내는 중'으로 바꾸며 자리·이어 갈 곳을 받고(upload_resume — 처음이면 0), 남은 조각을 보낸다.
async function upPump() {
  if (up.pumping) return;
  up.pumping = true;
  const scope = state.scope;
  try {
    while (up.queue.length && state.scope === scope && !up.hiddenStop) {
      const item = up.queue[0], file = item.file;
      let d;
      try {
        d = await rt().api(FN, {method: 'POST', body: {action: 'upload_resume', confirm: true, id: item.id, name: file.name, size: file.size}, singleFlight: false, timeoutMs: 60000});
      } catch (e) {
        up.queue.shift();
        notify(`${file.name}: ${writeErrorText(codeOf(e))}`, {error: true, record: false});
        loadJobs();
        continue;
      }
      if (state.scope !== scope) return;
      if (d?.job) setJobs(mergeJobs(state.jobs, [d.job]));
      if (!d?.upload) { up.queue.shift(); if (d?.changed) applyWrite(d); continue; }
      const out = await upSend(item, d.upload);
      // 숨김: 줄은 큐에 남겨 다시 보일 때 잇는다. 사람이 멈춤(큐에서 빠짐)·다른 곳에서 멈춤: 다음 줄로.
      if (out === 'stop' && up.queue[0] === item) break;
      if (up.queue[0] === item) up.queue.shift();
    }
  } finally { up.pumping = false; up.cur = null; }
}
// 조각 보내기. 'done'·'failed' = 이 줄 끝, 'stop' = 멈춤(숨김·사람이 멈춤).
async function upSend(item, slot) {
  const out = await upSendPieces(item, slot);
  if (out === 'done') devGone(item.id); // 내 PC·이 폰에서 옮긴 파일: 서버가 맞춘 뒤에만 원본을 휴지통으로
  else if (out === 'failed') devFailed(item.id); // 폴더째 옮기기 묶음이면 원본 그대로
  upLetGo(item, out === 'done' ? 'done' : out === 'failed' ? 'failed' : 'stop', out === 'failed' ? jobReason(item.failCode || 'upload_failed') : '');
  return out;
}
async function upSendPieces(item, slot) {
  const fail = async code => {
    item.failCode = code;
    try { const v = await rt().api(FN, {method: 'POST', body: {action: 'upload_progress', confirm: true, id: item.id, error: code}, singleFlight: false, timeoutMs: 30000}); if (v?.job) setJobs(mergeJobs(state.jobs, [v.job])); } catch { loadJobs(); }
    return 'failed';
  };
  // S53-8: 폴더째 올리기의 내 PC·이 폰 파일은 보낼 차례가 되어서야 바이트를 읽는다(upStub). 그사이 바뀌었으면(크기 다름) 이 줄은 못 함.
  if (item.file?.load) {
    try {
      const f = await item.file.load();
      if (f.size !== item.file.size) throw new Error('changed');
      item.file = f;
      if (upFiles.has(item.id)) upFiles.set(item.id, f);
    } catch { return fail('upload_failed'); }
  }
  const file = item.file, size = file.size, ctrl = new AbortController();
  // 끝 맞추기: 서버가 클라우드에 직접 물어(받을 폴더·크기·이 줄을 연 뒤 만들어짐) 맞으면 '끝'으로 하고 그 줄을 목록에 넣는다. r = 마지막 조각의 답(없으면 서버가 이름·자리로 찾는다).
  //   맞지 않으면(409 upload_mismatch) 던진다. 목록 고치기는 덧붙임이라 그 실패로 '올리지 못함'이 되지 않는다(파일은 이미 들어갔다).
  const finish = async r => {
    const d = await rt().api(FN, {method: 'POST', body: {action: 'upload_done', confirm: true, id: item.id, ...(upResultId(r) ? {item_id: upResultId(r)} : {})}, singleFlight: false, timeoutMs: 60000});
    if (d?.job) setJobs(mergeJobs(state.jobs, [d.job]));
    upFiles.delete(item.id);
    try { await applyWrite(d); } catch { /* 다음 갱신이 맞춘다 */ }
    return 'done';
  };
  // FILES-천개넘는폴더 ②: 마지막 조각을 보낸 뒤의 실패(답이 끊김·자리가 이미 끝남·다시 보낸 조각을 거절)는 '못 올림'이 아닐 수 있다 — 파일은 들어갔는데 답만 못 받은 것.
  //   그때는 실패로 알리기 전에 서버에 한 번 묻고(끝 맞추기), 들어가 있으면 '끝'. 아니면(진짜 실패) 지금처럼 실패. 다시 올려도 같은 파일이 둘이 되지 않는다.
  let lastTried = false;
  const landedOr = async code => {
    if (lastTried) { try { return await finish(null); } catch { /* 들어가지 않았다 */ } }
    return fail(code);
  };
  up.cur = {id: item.id, ctrl};
  let off = Math.max(0, Number(slot.offset) || 0), tries = 0;
  const job = upJob(item);
  job.signal.addEventListener('abort', () => ctrl.abort(), {once: true});
  job.progress({loaded: off, total: size, phase: 'sending'});
  for (;;) {
    const piece = upPiece(off, size, Number(slot.chunk) || 5 * 1024 * 1024);
    if (!piece) return fail('upload_failed');
    let res;
    try {
      // 조각 하나를 실제 보낸 양을 알리며 보낸다(XMLHttpRequest — 기본으로 로그인 정보·쿠키를 싣지 않는다). 마지막 조각을 다 보낸 뒤만 '마무리 중…'.
      const last = piece.end >= size, base = piece.start;
      if (last) lastTried = true;
      const r = await sendUpload(slot.url, {method: 'PUT', headers: {'Content-Range': `bytes ${piece.start}-${piece.end - 1}/${size}`},
        body: file.slice(piece.start, piece.end), size: piece.end - piece.start, timeoutMs: 0, signal: ctrl.signal,
        onProgress: p => job.progress({loaded: base + (Number(p.loaded) || 0), total: size, phase: last && p.phase === 'finishing' ? 'finishing' : 'sending'})});
      res = {status: r.status, json: async () => JSON.parse(r.text)};
    } catch {
      if (ctrl.signal.aborted) return 'stop';
      // 마지막 조각의 답이 끊겼으면 같은 조각을 다시 보내기 전에 먼저 묻는다(이미 들어갔으면 다시 보낸 조각은 거절된다).
      if (lastTried) { try { return await finish(null); } catch { if (ctrl.signal.aborted) return 'stop'; } }
      if (++tries <= 2) { await new Promise(r => setTimeout(r, 1500 * tries)); if (ctrl.signal.aborted) return 'stop'; continue; }
      return fail('upload_failed');
    }
    if (ctrl.signal.aborted) return 'stop';
    if (res.status === 308 || res.status === 202) {
      off = piece.end; tries = 0;
      let v = null;
      try { v = await rt().api(FN, {method: 'POST', body: {action: 'upload_progress', confirm: true, id: item.id, sent: off}, singleFlight: false, timeoutMs: 30000}); } catch { /* 진행 알림은 덧붙임: 다음 조각 때 다시 */ }
      if (v?.job && v.job.status !== 'running') { up.queue = up.queue.filter(q => q.id !== item.id); up.cur = null; setJobs(mergeJobs(state.jobs, [v.job])); return 'paused'; }
      if (v?.job) setJobs(mergeJobs(state.jobs, [v.job]));
      continue;
    }
    if (res.status === 200 || res.status === 201) {
      let r = null; try { r = await res.json(); } catch { /* 몸통을 못 읽으면 서버가 이름·자리로 찾는다 */ }
      // 끝 맞추기 요청이 끊기면(서버가 '맞지 않음'이라고 답한 것이 아니면) 한 번 더 묻는다 — 파일은 이미 들어가 있다.
      try { return await finish(r); } catch (e) {
        if (e?.status !== 409) { await new Promise(w => setTimeout(w, 1500)); try { return await finish(r); } catch { /* 아래에서 실패로 */ } }
        return fail('upload_failed');
      }
    }
    if ((res.status === 429 || res.status >= 500) && ++tries <= 2) { await new Promise(r => setTimeout(r, 2000 * tries)); continue; }
    return landedOr(res.status === 404 || res.status === 410 ? 'session_expired' : res.status === 507 ? 'no_space' : res.status === 429 || res.status === 503 ? 'cloud_throttled' : 'upload_failed');
  }
}
// 화면을 숨기거나 닫을 때: 지금 조각을 멈추고 서버 줄을 '일시 정지'로(닫히는 화면에서도 가도록 keepalive). 큐는 메모리에 남는다.
function upStop() {
  const ids = [up.cur?.id, ...up.queue.map(q => q.id)].filter(Boolean);
  if (!ids.length) return;
  up.hiddenStop = true;
  up.cur?.ctrl.abort();
  const r = rt(), token = r?.session?.read?.()?.access_token;
  if (!token) return;
  try {
    fetch(r.config.url + FN, {method: 'POST', keepalive: true, cache: 'no-store', headers: {apikey: r.config.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
      body: JSON.stringify({action: 'job_pause', confirm: true, ids: [...new Set(ids)].slice(0, 200)})}).catch(() => {});
  } catch { /* 닫히는 중: 서버가 3분 뒤 멈춤으로 바꾼다 */ }
}
// 다시 보일 때: 쥐고 있던 파일로 남은 조각부터.
function upShow() {
  if (!up.hiddenStop) return;
  up.hiddenStop = false;
  if (up.queue.length) upPump();
}
// 끌어 놓기 받을 곳: 폴더 줄이면 그 폴더, 아니면 그 칸의 지금 폴더(최근·찾기 칸은 없음).
const upTarget = event => {
  if (drag || !Array.from(event.dataTransfer?.types || []).includes('Files')) return null;
  const row = event.target.closest?.('[data-fx-drop]');
  const i = paneOfEl(event.target);
  if (row && i >= 0) { const d = destOf(row.dataset.fxDrop); if (d && d.source !== PC && onSources().includes(d.source)) return {t: row, dest: d}; }
  const box = i >= 0 ? paneEl(state.panes[i]) : null;
  const d = box && paneDest(state.panes[i]);
  return d && d.source !== PC && onSources().includes(d.source) ? {t: box, dest: d} : null;
};
// S52-43 ③ FILES-관리자마무리: 클립보드 그림·파일 붙여넣기(Ctrl+V) = 지금 칸의 클라우드 폴더에 올리기(올리기 길 그대로 — 같은 이름·200MB 묻기·전송 목록).
//   앞서 [복사]·[잘라내기]로 잡아 둔 줄이 있으면 Ctrl+V는 그쪽(키 처리가 먼저 막음). 글자만 붙여 넣으면 건드리지 않는다(공용 paste-files.js).
//   [파일] 화면이 보이고, 지금 칸이 원드라이브·구글 드라이브 폴더(찾기·묶음 칸 아님)일 때만. 붙여 넣은 그림은 업로드 전까지 화면 메모리에만.
const pasteDest = () => { const d = hereDest(); return d && SOURCES.includes(d.source) && onSources().includes(d.source) ? d : null; };
// 붙여 넣은 그림의 이름('붙여넣은 그림 11-08 01:57.png')의 ':'는 클라우드 파일 이름에 쓸 수 없어 '.'으로('01.57').
const cloudSafe = f => (f.name.includes(':') ? new File([f], f.name.replace(/:/g, '.'), {type: f.type, lastModified: f.lastModified}) : f);
bindPaste(document, files => { const d = pasteDest(); if (d) void uploadNewFiles(files.map(cloudSafe), d); }, {key: 'files-view',
  canTake: () => !!root?.isConnected && root.getClientRects().length > 0 && !state.busy && !state.ask && !state.clip && !!pasteDest()});

// 미리보기 ☆ 한 개만 고친다(PDF를 그리는 칸은 다시 그리지 않음).
function paintStarOne() {
  const b = $('[data-fx-star-one]'), on = !!state.preview?.row?.starred;
  if (!b) return;
  b.innerHTML = starFace(on); b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? '별표 빼기' : '별표'); b.title = on ? '별표 빼기' : '별표';
}
// ---------- 별표(2-④): 고르기 막대·미리보기 ☆. 서버(app_cloud_stars)가 기억, 나무 '★ 별표' 줄 개수·목록에 바로 ----------
// 요청 3885 바로 반영: 누르면 ★이 화면에 먼저 바뀌고 서버 저장은 뒤에서(quick-act.js). 거절되면 줄마다 원래 별표로 되돌린다.
function paintStarsNow(g, onOf) {
  const ids = g.rows.map(r => r.item_id), yes = ids.filter(i => onOf(i)), no = ids.filter(i => !onOf(i));
  const fold = rs => { let x = rs; if (yes.length) x = applyStars(x, g.source, yes, true); if (no.length) x = applyStars(x, g.source, no, false); return x; };
  for (const p of state.panes) { const rs = fold(p.rows); if (rs !== p.rows) p.rows = rs; if (p.found) { const f = fold(p.found); if (f !== p.found) p.found = f; } }
  const pv = state.preview;
  if (pv && pv.row.source === g.source && ids.includes(pv.row.item_id)) { pv.row = {...pv.row, starred: !!onOf(pv.row.item_id)}; paintStarOne(); }
  // 폰 나무(그 자리 펼친 파일·'최근' 상자)의 ★도 같은 값으로(S51-22 나무 ⋯ 메뉴에서 별표).
  for (const m of [state.files, state.children]) for (const [k, rs] of m) { const next = fold(rs); if (next !== rs) m.set(k, next); }
  if (state.recent) state.recent = fold(state.recent);
}
function repaintStars() {
  paintTree();
  for (const p of panesOn()) paintList(p);
  paintBar();
}
async function starRows(rows) {
  const list = (rows || []).filter(r => r && SOURCES.includes(r.source));
  if (!list.length) return;
  const on = starWant(list);
  const jobs = [];
  for (const g of groupBySource(list)) {
    const ids = g.rows.map(r => r.item_id), was = new Map(g.rows.map(r => [r.item_id, !!r.starred]));
    jobs.push(quickAct({key: `files:star:${g.source}:${ids.slice().sort().join(',')}`,
      apply: () => { paintStarsNow(g, () => on); repaintStars(); },
      revert: () => { paintStarsNow(g, i => was.get(i)); repaintStars(); },
      send: () => rt().api(FN, {method: 'POST', body: {action: 'star', source: g.source, ids, on, confirm: true}, singleFlight: false, timeoutMs: 30000})}));
  }
  const done = await Promise.all(jobs);
  if (!done.every(r => r.ok)) return;
  notify(on ? `${list.length}개 별표` : `${list.length}개 별표 뺌`, {record: false});
  // 별표 모음 칸이 열려 있으면 서버 목록으로 맞춘다(끝난 뒤 한 번).
  const work = [];
  for (const p of panesOn()) if (p.where?.shelf === 'starred' && !p.query) work.push(freshRead(() => loadList(p, {quiet: true})));
  if (!work.length) work.push(freshRead(() => loadStars()));
  await Promise.all(work);
}

const hereDest = (p = P()) => paneDest(p);
const destOf = key => { const [source, ...rest] = String(key || '').split(':'); return SOURCES.includes(source) || (source === PH && phoneWrite()) || (source === PC && pcWrite()) ? {source, parent: rest.join(':') || null} : null; };

// ---------- 두 칸: 켜기·지금 칸·반대 칸으로 보내기·끌어 놓기 고르기 ----------
// 지금 칸 바꾸기: 칸 안 그림은 다시 그리지 않는다(누르던 단추가 바뀌어 누름이 사라지지 않게) — 표시(fx-cur)·위 줄·막대·왼쪽 나무만.
function setCur(i) {
  if (!two() || i === state.cur || !state.panes[i]) return;
  state.cur = i;
  markCur(); paintTop(); paintBar(); paintMainTree();
}
// 한 칸으로 돌아갈 때 지금 쓰던 칸이 그 한 칸이 된다(칸 1이었으면 자리를 바꾼다). 두 칸이 될 때 오른쪽 칸이 비어 있으면 첫 위치를 연다.
function layoutChanged() {
  if (!two()) {
    if (state.cur === 1) { state.panes.reverse(); state.cur = 0; window.KPTURouter?.setPlace?.('files', placeOf(state.panes[0].where)); }
    state.panes[1].picked.clear(); state.panes[1].drop = false;
    for (const q of state.panes) q.srcOpen = false;
    state.dropAsk = null;
    // 폰 한 칸으로 돌아오면 칸 0은 그 폴더 목록(뒤로가기 = 한 단계 위·나무).
    if (solo()) { const a = state.panes[0]; if (a.where) { a.pane = 'list'; state.walk = walkTo([], a.where.source && !a.where.shelf ? folderKey(a.where.source, a.where.parent) : ''); listLayerOpen(); } }
    paint();
    return;
  }
  // 폰 두 칸: 한 칸 화면의 뒤로가기 자리(목록 ⇄ 나무)는 놓는다. 칸 0이 나무 화면이었으면 첫 저장소 맨 위를 연다.
  if (listLayer) { const l = listLayer; listLayer = null; l.close(); }
  state.treeBack = null;
  if (!state.panes[0].where && state.status) goHome(state.panes[0]);
  const b = state.panes[1];
  paint();
  if (!state.status) return;
  if (b.where) { loadList(b, {quiet: true}); return; }
  const start = paneStart(1, viewPrefs.getFilesPanes?.(DEVICE), onSources(), state.panes[0].where);
  if (start) setWhere(b, startAt(b, start), {keepPreview: true});
}
function setTwo(on) {
  viewPrefs.setFilesTwo?.(DEVICE, twoValue(viewPrefs.getFilesTwo?.(DEVICE), twoLayout(WIDE.matches, PHONE.matches), on));
  closePreview();
  layoutChanged();
}
// 고르기 막대·F5·F6: 지금 칸에서 고른 것(없으면 선택한 한 줄)을 반대 칸의 지금 폴더로. 같은 이름·200MB 묻기·전송 목록은 xferRun 그대로.
function sendOpp(mode, anchor) {
  const dest = oppDest(), list = actRows();
  if (!list.length) return;
  if (!dest) { notify(`${side(state.cur ^ 1)} 칸에서 받을 폴더를 여세요`, {record: false}); return; }
  if (mode === 'move') moveRows(list, dest, anchor); else xferRun('copy', list, dest);
}
// 칸 사이로 끌어 놓았을 때 '복사 · 옮기기' 작은 고르기(시안 ⑥ drop-hint). 놓은 자리 곁에 뜬다.
function paintDropAsk() {
  const box = $('[data-fx-dropask]');
  if (!box) return;
  const a = state.dropAsk;
  if (!a) { box.hidden = true; box.innerHTML = ''; return; }
  const copyOk = xferPlan(a.rows, a.dest, 'copy').ok.length > 0, moveOk = moveTargetOk(a.rows, a.dest);
  // FILES-옮기기한도없앰 ⑥: 주 동작 하나만 채운다 — 같은 저장소 안이면 [옮기기], 다른 저장소로면 [복사](컴퓨터 끌어 놓기와 같은 기본).
  const main = dropMainMode(a.rows, a.dest, {copyOk, moveOk});
  const btn = (mode, label, ok) => `<button type="button" class="fx-drop-btn${mode === main ? ' fx-drop-main' : ''}" data-fx-drop-go="${mode}"${ok ? '' : ' disabled'}>${label}</button>`;
  box.hidden = false;
  patchHtml(box, `<span class="fx-drop-t">${esc(DROP_ASK_TEXT)} → <b>${esc(destNameOf(a.dest))}</b></span>`
    + btn('copy', '복사', copyOk) + btn('move', '옮기기', moveOk)
    + '<button type="button" class="mini" data-fx-drop-x aria-label="놓기 그만두기">✕</button>');
  // 자리: 상자 폭을 잰 뒤 화면 안(좌우 8px)으로. 좁으면 안내 글이 말줄임으로 먼저 줄어든다(CSS max-width).
  const w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = `${Math.max(8, Math.min(a.x - w / 2, window.innerWidth - w - 8))}px`;
  box.style.top = `${Math.max(8, Math.min(a.y + 8, window.innerHeight - h - 8))}px`;
}
// 끌어 놓기 고르기의 주 동작(채운 단추 하나).
function dropMainMode(rows, dest, {copyOk, moveOk}) {
  const same = (rows || []).length > 0 && rows.every(r => r.source === dest?.source);
  if (same && moveOk) return 'move';
  return copyOk ? 'copy' : 'move';
}
function dropGo(mode, anchor) {
  const a = state.dropAsk;
  state.dropAsk = null; paintDropAsk();
  if (!a) return;
  if (mode === 'move') moveRows(a.rows, a.dest, anchor); else xferRun('copy', a.rows, a.dest);
}
function dropAskClose() { if (state.dropAsk) { state.dropAsk = null; paintDropAsk(); } }

// ---------- 움직이기(지금 칸) ----------
function clearQuery(p) {
  if (!p.query) return;
  clearTimeout(p.ftimer); p.query = ''; p.found = null; p.fseq++; p.ff = freshFilter();
  p.findRaw = ''; if (p === P()) refreshScreenFind();
}
// openSelf: false = 나무 이름 누르기(TREE-탐색기꺾쇠 T10) — 오른쪽만 그 폴더로, 나무에서 그 폴더 자신은 펼치지 않는다(위 폴더들은 펼쳐 그 줄을 보임).
function goFolder(source, id, p = P(), {down = false, openSelf = true} = {}) {
  if (!SOURCES.includes(source) && !(source === PH && phoneOn()) && !(source === PC && pcOn())) return;
  clearQuery(p);
  const parent = id || null;
  p.shutSelf = openSelf || !parent ? '' : folderKey(source, parent);
  if (!p.shutSelf) state.open.add(folderKey(source, parent));
  return setWhere(p, {source, parent}, {down});
}
function goShelf(shelf, p = P()) {
  clearQuery(p);
  return setWhere(p, {shelf});
}
// FILES-폰폴더위로 ①④: 폰 한 칸 목록의 [‹]·뒤로 키·화면 왼쪽 끝 밀기 = 한 곳. 이 화면에서 한 단계씩 내려온 길이면 한 단계 위,
// 들어온 폴더(길 처음)·묶음이면 그 폴더를 펼친 나무 자리(S51-24). (두 손가락으로는 돌아가지 않는다, S69-99)
function focusUp() {
  const {to} = walkUp(state.walk);
  if (!to) { backToTree(); return; }
  const i = to.indexOf(':');
  return goFolder(to.slice(0, i), to.slice(i + 1) || null, state.panes[0]);
}
function goUp() {
  const p = P(), w = p.where;
  if (!w?.source) return;
  if (!w.parent) { if (solo() && p === state.panes[0]) toTree({release: true}); return; }
  const ids = trailIds(p.trail);
  return goFolder(w.source, ids.length > 1 ? ids[ids.length - 2] : null);
}
function toggle(key, box) {
  if (state.open.has(key)) state.open.delete(key); else {
    state.open.add(key);
    const [source, ...rest] = key.split(':'), id = rest.join(':') || null;
    fillFolder(source, id);
  }
  paintTree();
  (box?.isConnected ? box : root).querySelector(`[data-fx-twist="${CSS.escape(key)}"]`)?.focus({preventScroll: true});
}
function activate(key) {
  const r = rowByKey(key);
  if (!r) return;
  // 목록 칸 폴더 누르기 = 그 자리 펼치기·접기(UI-폴더이름펼치기·S69-68 — 한 칸·두 칸·폰 '그 폴더만' 모두). 파일은 지금처럼 고르기·미리보기.
  if (r.is_folder) pressListFolder(P(), r); else selectRow(key);
}
const paneOfEl = el => frame.paneOf(el);

// 칸을 누르면(또는 칸 안으로 키보드가 들어가면) 그 칸이 지금 칸.
ftBindTreeArrows(); // LIB-나무접기 ③: PC 나무 ←/→
root?.addEventListener('pointerdown', event => { const i = paneOfEl(event.target); if (i >= 0) setCur(i); }, true);
root?.addEventListener('focusin', event => { const i = paneOfEl(event.target); if (i >= 0) setCur(i); });
bindPhotoTileMenus(root); // LIB-사진숨김: 폰 꾹 누르기(contextmenu)로 작은 그림 칸의 ⋯
// UI-머리눌러정렬: 머리 칸 누르기(마우스·손가락·Enter·Space) = 그 칸 정렬, 다시 누르면 반대(공용 head-sort.mjs). 칸은 위 듣기가 먼저 지금 칸으로 정한다.
function onHeadSort(key, b) {
  const i = paneOfEl(b), p = i >= 0 ? state.panes[i] : P();
  setSort(p, nextSort(curSort(p), key, {descFirst: SORT_DESC_FIRST}), {focusKey: key});
}
// V93-FT1: 머리 줄 단추(보기·출처 그림)는 칸 안이든 앱 머리 줄이든 자기 요소가 누름을 받는다(칸 click 처리에서는 뺐다 — 두 번 처리하지 않게).
function headPress(event) {
  const b = event.target.closest('button');
  if (state.dropAsk) dropAskClose();
  paneSrcClose();
  if (!b) return;
  if (b === viewBtn) { setTwo(!two()); viewBtn.focus({preventScroll: true}); return; }
  if (b.matches('[data-fx-src]') && srcsBox?.contains(b)) srcClick(b.dataset.fxSrc);
}
viewBtn?.addEventListener('click', headPress);
srcsBox?.addEventListener('click', headPress);
root?.addEventListener('click', event => {
  const b = event.target.closest('button');
  if (state.dropAsk && !event.target.closest('[data-fx-dropask]')) dropAskClose();
  // 칸 머리 출처 목록: 목록 밖을 누르면 닫는다(목록 안 단추는 아래에서 처리).
  if (!event.target.closest('.fx-psrc-wrap')) paneSrcClose();
  if (!b || !root.contains(b)) return;
  { const i = paneOfEl(b); if (i >= 0) setCur(i); }
  if (b.matches('[data-fx-row]')) {
    const key = b.dataset.fxRow, p = P();
    if (event.ctrlKey || event.metaKey) { event.preventDefault(); togglePick(key); return; }
    if (event.shiftKey) { event.preventDefault(); rangePick(key); return; }
    if (p.picked.size && PHONE.matches) { togglePick(key); return; }
    if (p.picked.size) unpick();
    p.anchor = key;
    activate(key); return;
  }
  // FILES-폰목록전부: 이 폰 폴더 'n개 더 보기' = 다음 쪽(굴려 닿아도 같은 길).
  if (b.matches('[data-fx-pmore]')) { void phoneMore(b.dataset.fxPmore, {sid: b.dataset.fxPsort || NAME_SID}); return; }
  // LIB-사진숨김: [사진 n] = 그 폴더 사진 펼치기·접기(화면 메모리). 목록 칸·나무를 다시 그리고 같은 단추에 초점.
  if (b.matches('[data-fx-photos]')) {
    const key = b.dataset.fxPhotos;
    if (state.photoOpen.has(key)) state.photoOpen.delete(key); else state.photoOpen.add(key);
    paint();
    root.querySelector(`[data-fx-photos="${CSS.escape(key)}"]`)?.focus({preventScroll: true});
    return;
  }
  if (b.matches('[data-fx-fscope]')) { const p = P(); p.ff = filterSet(p.ff, 'scope', b.dataset.fxFscope); paint(); inPane(p, `[data-fx-fscope="${p.ff.scope}"]`)?.focus({preventScroll: true}); return; }
  if (b.matches('[data-fx-fdim]')) { findDimMenu(b); return; }
  if (b.matches('[data-fx-tree-tog]')) { toggleTree(); return; }
  if (b.matches('[data-fx-pin-go]')) { pinGo(b.dataset.fxPinGo); return; }
  if (b.matches('[data-fx-pin-menu]')) { pinMenu(b); return; }
  if (b.matches('[data-fx-psrc-pin]')) { const p = P(); p.srcOpen = false; pinGo(b.dataset.fxPsrcPin, p); return; }
  if (b.matches('[data-fx-psrc-shelf]')) { const p = P(); p.srcOpen = false; goShelf(b.dataset.fxPsrcShelf, p); return; }
  if (b.matches('[data-fx-psrc]')) { const p = P(), open = !p.srcOpen; paneSrcClose(); p.srcOpen = open; paintPaneTop(p); inPane(p, open ? '[data-fx-psrc-pick]:not([disabled])' : '[data-fx-psrc]')?.focus({preventScroll: true}); return; }
  if (b.matches('[data-fx-psrc-pick]')) { paneSrcPick(P(), b.dataset.fxPsrcPick); return; }
  if (b.matches('[data-fx-pdrop]')) { const p = P(); p.drop = !p.drop; paintPaneTop(p); inPane(p, '[data-fx-pdrop]')?.focus({preventScroll: true}); return; }
  if (b.matches('[data-fx-send]')) { sendOpp(b.dataset.fxSend === 'move' ? 'move' : 'copy', b); return; }
  if (b.matches('[data-fx-drop-go]')) { dropGo(b.dataset.fxDropGo === 'move' ? 'move' : 'copy', b); return; }
  if (b.matches('[data-fx-drop-x]')) { dropAskClose(); return; }
  if (b.matches('[data-fx-mkdir]')) { makeFolder(b); return; }
  if (b.matches('[data-fx-ask]')) { answer(b.dataset.fxAsk === 'go' ? 'go' : 'skip'); return; }
  if (b.matches('[data-fx-dest-close]')) { closeDest(); return; }
  if (b.matches('[data-fx-dest-pick]')) { pickDest(b.dataset.fxDestPick, b.dataset.fxDestName || ''); return; }
  if (b.matches('[data-fx-dest-twist]')) { toggleDest(b.dataset.fxDestTwist); return; }
  if (b.matches('[data-fx-dest-mkdir]')) { destMkdir(b); return; }
  if (b.matches('[data-fx-dest-go]')) { destGo(); return; }
  if (b.matches('[data-fx-copy]')) { openDest('copy', pickedRows()); return; }
  if (b.matches('[data-fx-jobs-open]')) { openJobs(); return; }
  if (b.matches('[data-fx-xfer-retry]')) { const ids = jobStrip(state.jobs, state.jobsBatch)?.retry || []; if (ids.length) jobsDo('job_resume', ids); return; }
  if (b.matches('[data-fx-jobs-close]')) { closeJobs(); return; }
  if (b.matches('[data-fx-jobs-all]')) { jobsDo(b.dataset.fxJobsAll === 'pause' ? 'job_pause' : 'job_resume'); return; }
  if (b.matches('[data-fx-job-cancel]')) { jobsCancel([b.dataset.fxJobCancel], b); return; }
  if (b.matches('[data-fx-jobs-cancel]')) { jobsCancel(jobsToCancel(state.jobs), b); return; }
  if (b.matches('[data-fx-job-act]')) { jobsDo(b.dataset.fxJobAct === 'pause' ? 'job_pause' : 'job_resume', [b.dataset.fxJobId]); return; }
  if (b.matches('[data-fx-upload]')) { const inp = $('[data-fx-file]'); if (inp && hereDest()) { state.upTo = null; inp.value = ''; inp.click(); } return; }
  if (b.matches('[data-fx-star]')) { starRows(pickedRows()); return; }
  if (b.matches('[data-fx-star-one]') && state.preview) { starRows([state.preview.row]); return; }
  if (b.matches('[data-fx-cut]')) { openDest('move', pickedRows()); return; }
  if (b.matches('[data-fx-rename]')) { renameRow(pickedRows()[0], b); return; }
  if (b.matches('[data-fx-look]')) { lookDo(b.dataset.fxLook, b); return; }
  if (b.matches('[data-fx-trash]') && b.dataset.fxOff) { notify(offText(b.dataset.fxOff) || '지금은 할 수 없어요', {record: false}); return; }
  if (b.matches('[data-fx-trash]')) { trashRows(pickedRows(), b); return; }
  if (b.matches('[data-fx-unpick]')) { unpick(); return; }
  if (b.matches('[data-fx-paste]')) { const d = hereDest(); if (state.clip && d) pasteClip(d, b); return; }
  if (b.matches('[data-fx-uncut]')) { uncut(); return; }
  // FOLDER-나무새기준 ②: 폰 나무(공용 줄) — 펼치기·접기, 상자 접기, n개 더 보기, 최근 더보기, 파일 미리보기, ⋯ 그 자리 메뉴(S51-22).
  // UI-폴더이름펼치기(명진 11/24 18:09): 폰 나무 폴더 누르기 = 늘 그 자리 펼치기·접기(하위 폴더·파일까지, 빈 폴더는 '빈 폴더' 한 줄).
  //  그 폴더만 보기(들어가기)는 ⋯ [이 폴더로 들어가기]만.
  // S69-75: 폰 나무에서 고른 것이 있으면(선택 모드) 폴더·파일 줄 누르기 = 더하기/빼기(펼치기·미리보기 아님). ⋯는 그대로 메뉴.
  // S69-84: 폴드·PC 한 칸 왼쪽 나무 폴더 이름(data-fx-go)도 손가락이면 같다 — 선택 모드에서는 들어가기·펼치기 대신 더하기/빼기(마우스는 그대로 들어가기).
  if ((b.matches('[data-fx-tog],[data-fx-tfile]') || (b.matches('.ft-main[data-fx-go]') && event.pointerType !== 'mouse')) && state.panes[0].picked.size && treePickKey(b)) { togglePick(treePickKey(b)); return; }
  if (b.matches('[data-fx-tog]')) {
    const key = b.dataset.fxTog;
    toggle(key, b.closest('.nx-tree'));
    root?.querySelector(`[data-fx-tog="${CSS.escape(key)}"]`)?.focus({preventScroll: true});
    return;
  }
  if (b.matches('[data-fx-cloud-trash]')) { void openTrash(b.dataset.fxCloudTrash, b); return; } // S69-62 휴지통 보기
  if (b.matches('[data-fx-phone-trash]')) { void openPhoneTrashSheet(b); return; } // PHONE-폴더휴지통 이 폰 앱 휴지통
  if (b.matches('[data-fx-box-tog]')) { toggleBoxShut('files', b.dataset.fxBoxTog); paintTree(); return; } // S52-14: 상자 접힘은 서버 view_prefs.box_shut(기기 종류별, box-fold.js)
  if (b.matches('[data-fx-tmore]')) { state.more.add(b.dataset.fxTmore); paintTree(); return; }
  if (b.matches('[data-fx-recent-more]')) { state.recentAll = !state.recentAll; paintTree(); return; }
  if (b.matches('[data-fx-recent-fold]')) { toggleRecentFolded('files'); paintTree(); root?.querySelector('[data-fx-recent-fold]')?.focus({preventScroll: true}); return; }
  if (b.matches('[data-fx-tfile]')) { const r = state.treeRows.get(b.dataset.fxTfile); if (r) fileTap(r); return; }
  if (b.matches('[data-fx-tmenu]')) { treeMenu(b); return; }
  if (b.matches('[data-fx-boxmenu]')) { boxMenu(b); return; }
  if (b.matches('[data-fx-enter-picked]')) { const q = P(), r = pickedRows(q)[0]; if (r?.is_folder) { unpick(q); goFolder(r.source, r.item_id, q, {down: focusBox(q)}); } return; }
  // FILES-빈폴더줄(S70-70): 상자 머리 위치 단계(… · 지금 폴더) = 그 폴더로(나무 줄의 data-fx-go와 겹치지 않게 따로 표시).
  if (b.matches('[data-fx-box-go]')) { goFolder(b.dataset.fxBoxGo, b.dataset.fxBoxId || null); return; }
  // 위치 줄·상자 머리 [맨 위]·같은 이름 폴더 줄처럼 나무 줄이 아닌 [data-fx-go]는 그 폴더로 들어간다.
  // 두 칸 ▾ 선택 창 나무([data-fx-ptree])는 '이 칸에 열 폴더 고르기'라 눌러 고르면 그 폴더가 열리고 창이 닫힌다(그대로).
  // S69-38 UI-탐색기나무누르기(명진 11/24 '상위폴더를 눌러도 오른쪽에 내용이 보이게'): PC·폴드 왼쪽 나무 폴더 이름 누르기 = 지금 칸을 그 폴더로(하위 폴더가 있어도),
  // 접혀 있으면 펼침 — 공용 부품 ftExplorePress(자료실·노트·사진 나무와 같은 부품). 펼침 아이콘([data-fx-twist])은 펼치기·접기만.
  if (b.matches('[data-fx-go]')) {
    const source = b.dataset.fxGo, id = b.dataset.fxId || null;
    if (!b.closest('[data-fx-ptree]') && b.matches('.ft-main') && b.closest('[data-fx-tree] .ft-row[data-fx-fold]')) { ftExplorePress(b, () => goFolder(source, id, P(), {openSelf: false})); return; }
    goFolder(source, id); return;
  }
  if (b.matches('[data-fx-shelf]')) { goShelf(b.dataset.fxShelf); return; }
  if (b.matches('[data-fx-twist]')) { toggle(b.dataset.fxTwist, b.closest('.nx-tree')); return; }
  if (b.matches('[data-fx-up]')) { const q = P(); if (solo() && q === state.panes[0]) focusUp(); else goUp(); return; }
  if (b.matches('[data-fx-connect]')) { void connectGo(b.dataset.fxConnect); return; }
  if (b.matches('[data-fx-pc-knock]')) { pcKnock(); return; }
  if (b.matches('[data-fx-close]')) { closePreview(); return; }
  if (b.matches('[data-fx-pv-fold]')) { setPrevShut(b.getAttribute('aria-expanded') === 'true'); return; }
  if (b.matches('[data-fx-more-pages]')) { const p = state.preview; if (p?.doc) drawPages(p, p.shown + PDF_FIRST_PAGES); return; }
  if (b.matches('[data-fx-tolib]')) { sendToLibrary(pickedRows()); return; }
  if (b.matches('[data-fx-save-one], [data-fx-share-one]')) { const r = pickedRows()[0]; if (r && !r.is_folder) void download(r, {share: b.matches('[data-fx-share-one]')}); return; }
  // FILES-빈폴더줄(S70-70): 나무 안 '불러오지 못했어요 [다시]' — 그 폴더 안만 다시 읽는다(맨 위면 클라우드 바로 읽기까지).
  if (b.matches('[data-fx-tree-retry]')) {
    const key = b.closest('[data-fx-fail-key]')?.dataset.fxFailKey || '';
    const [source, ...rest] = key.split(':');
    if (source) { state.childFail.delete(key); paintTree(); void (rest.join(':') ? loadChildren(source, rest.join(':')) : fillFolder(source, null)); }
    return;
  }
  if (b.matches('[data-fx-retry]')) { const q = P(); if (!state.status) enter(true); else if (q.query) refind(q); else { q.stale = ''; loadList(q); } }
});
// 두 손가락 손짓(부품 folder-pinch.js). UI-폴더줄크기(S69-99, 명진 11/25 08:23 "오므리기 벌리기로 폴더 크기 다르게 보기 폴더 안으로 들어가기가 아니라"):
// - 나무·그 자리 펼친 목록·왼쪽 나무 위 벌리기·오므리기 = 줄 크기 한 단계(row-size.js, 모든 폴더 화면 같은 값). 들어가기·나무로 돌아가기는 하지 않는다(⋯ [이 폴더로 들어가기]·[‹]만).
// - S51-20 ①: 오른쪽 목록 칸(그 폴더 안, 찾기 아님)은 그대로 보기 바꾸기 — 벌리기 = 목록 → 격자 → 큰 격자, 오므리기 = 반대(끝에서는 그대로).
//   목록 칸의 손짓은 아래 attach가 먼저 받아 줄 크기 쪽으로 가지 않는다(lookPinch).
// S51-24 UI-빈칸손짓: 목록이 짧아도 아래 빈 곳까지 손짓 칸(gesture-fill.js).
fillGestureArea(root);
const lookPane = el => { const list = el?.closest?.('[data-fx-list]'), i = paneOfEl(el); return list && i >= 0 && state.panes[i].where && !state.panes[i].query && !el.closest('[data-fx-xkey],[data-fx-xof]') ? i : -1; };
let lookPinch = null;
root?.addEventListener('touchstart', e => {
  if (e.touches.length !== 2) { if (e.touches.length > 2) lookPinch = null; return; }
  const [a, b] = e.touches, at = document.elementFromPoint((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
  lookPinch = !state.xfer && at && root.contains(at) && lookPane(at) >= 0 ? {d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), last: 0} : null;
  if (lookPinch) lookPinch.last = lookPinch.d;
}, {passive: true, capture: true});
root?.addEventListener('touchmove', e => { if (lookPinch && e.touches.length === 2) lookPinch.last = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }, {passive: true, capture: true});
root?.addEventListener('touchend', e => {
  if (!lookPinch || e.touches.length >= 2) return;
  const g = lookPinch; lookPinch = null;
  const r = g.last / g.d;
  if (r >= 1.35) setLook(stepLook(lookNow(), 'out')); else if (r <= 0.75) setLook(stepLook(lookNow(), 'in'));
}, {passive: true, capture: true});
if (root) bindFolderPinch(root, {enabled: () => !state.xfer && !lookPinch});
// FILES-폰폴더위로 ④: 폰 한 칸 목록에서 화면 왼쪽 끝에서 오른쪽으로 밀기 = [‹]와 같은 곳(focusUp). 손짓 칸은 [파일] 화면 칸 전체(왼쪽 여백까지).
if (root) bindEdgeBack(root.closest('.view-panel') || root, {
  enabled: () => solo() && state.panes[0].pane === 'list' && !!state.panes[0].where && !state.preview && !state.xfer && !state.panes[0].picked.size,
  onBack: () => focusUp()});
// 두 번 누르기 = 새 창·이 PC에서 열기(마우스 화면). 손가락 화면은 한 번 누르기가 이미 열었으니 두 번 열지 않는다.
root?.addEventListener('dblclick', event => {
  if (tapOpens()) return;
  const b = event.target.closest('[data-fx-row], [data-fx-tfile]');
  const r = b && (b.dataset.fxRow ? rowByKey(b.dataset.fxRow) : state.treeRows.get(b.dataset.fxTfile));
  if (r && !r.is_folder) openCloud(r);
});
bindHeadSort(root, (key, b) => onHeadSort(key, b)); // 위 누르기 듣기(지금 칸 정하기) 다음에 단다
root?.addEventListener('change', event => {
  if (event.target.matches('[data-fx-file]')) { const d = state.upTo || hereDest(), files = [...(event.target.files || [])]; state.upTo = null; event.target.value = ''; if (d && files.length) void uploadNewFiles(files, d); return; }
  if (!event.target.matches('[data-fx-sort]')) return;
  // 칸 위 줄의 정렬은 그 칸, 위 줄의 정렬은 지금 칸.
  const i = paneOfEl(event.target), p = i >= 0 ? state.panes[i] : P();
  setSort(p, parseSortValue(event.target.value, sortKeysOf(p)));
});
// 두 칸 키(F5·F6·Tab): 공용 두 칸 틀(two-pane.js)이 판정 — 이 화면이 보이고 두 칸일 때, 입력 칸 밖에서만(F5 새로고침을 막는 것은 두 칸 동안만).
const twoKey = event => frame.key(event);
document.addEventListener('keydown', event => { if (!root.contains(event.target)) twoKey(event); });
// UI-목록공용키(S70-18): 목록 칸 Ctrl+A·Delete·F2·Esc는 공용 키 부품이 정하고, 할 일은 이 화면 함수(같은 확인 창·되돌리기 알림).
// 커서 줄: 초점이 있는 목록 줄, 없으면 지금 줄(p.sel). 고른 것이 없을 때 F2·Delete 대상(탐색기와 같음).
function pickAllShown(p) { const rows = [...(paneEl(p)?.querySelectorAll('[data-fx-row]') || [])]; if (!rows.length) return false; for (const b of rows) p.picked.add(b.dataset.fxRow); paintPicks(p); return true; }
// 모두 선택(Ctrl+A) = 그 폴더 전부. 아직 안 받은 쪽이 있으면 끝까지 받은 뒤 고르고(전체 개수와 같게), 끝까지 못 받으면 아무것도 고르지 않는다(받은 것만 고르고 '전부'처럼 보이지 않게).
//   접어 둔 [사진 n]의 사진은 화면에 없는 줄이라 고르지 않는다 — 그때는 몇 장이 빠졌는지 알린다.
function pickWhole(p) {
  const w = p.where, pk = w?.source && !w.shelf && !p.query ? folderKey(w.source, w.parent) : '', sid = sidAt(p, pk), scope = state.scope;
  const tell = () => {
    if (!pk || !SOURCES.includes(w.source) || state.photoOpen.has(pk)) return;
    const left = phoneMeta(pk, sid)?.counts.images ?? p.rows.filter(isFxPhoto).length;
    if (left) notify(`${p.picked.size.toLocaleString('ko-KR')}개 선택 · 접어 둔 사진 ${left.toLocaleString('ko-KR')}장은 빠졌어요`, {record: false});
  };
  if (!pk || phoneMeta(pk, sid)?.next == null || !phoneRestShown(pk, sid)) { const ok = pickAllShown(p); if (ok) tell(); return ok; }
  void phoneMore(pk, {all: true, sid}).then(ok => {
    if (state.scope !== scope || p.where !== w || p.query) return;
    if (cloudKey(pk) && (!ok || phoneRestShown(pk, sid))) { notify('목록을 끝까지 받지 못해 선택하지 않았어요', {error: true, record: false}); return; }
    if (pickAllShown(p)) tell();
  });
  return true;
}
const cursorRow = (e, p) => { const cur = e.target.closest?.('[data-fx-row]'); return (cur && rowByKey(cur.dataset.fxRow, p)) || (p.sel && rowByKey(p.sel, p)) || null; };
const fxKeys = createSelectKeys({
  rename: e => { const p = P(), r = renameTarget(pickedRows(p), cursorRow(e, p)); if (!r) return false; renameRow(r, e.target.closest('button') || root); return true; },
  delete: e => { const p = P(), picked = pickedRows(p), cur = cursorRow(e, p), list = picked.length ? picked : cur ? [cur] : []; if (!list.length) return false; trashRows(list, e.target.closest('button') || root); return true; },
  all: () => { const p = P(); return pickWhole(p); },
  clear: () => { const p = P(); if (!(p.picked.size || state.clip)) return false; if (state.clip) uncut(); else unpick(); return true; },
});
// STD-Esc풀기(S71-45): 커서가 [파일] 칸 밖(사각형으로 고른 뒤 등)이어도 Esc = 고른 것 모두 풀기·고르기 막대 닫기. 칸 안 Esc는 아래 칸 처리 차례 그대로(열린 창·고르기 창 먼저).
bindEscClear(e => { const p = P(); if (!(p.picked.size || state.clip)) return false; if (state.clip) uncut(); else unpick(); return true; },
  {active: e => visible() && !!root && !root.contains(e.target) && !state.busy && !state.ask && !state.xfer && !state.jobsOpen && !state.dropAsk && !state.panes.some(q => q.srcOpen)});
// PC 단축키: ↑↓ 고르기 · Enter 열기(폴더는 들어가기) · Backspace 위 폴더 · / 찾기.
root?.addEventListener('keydown', event => {
  if (event.target.matches('input,select,textarea')) return;
  if (twoKey(event)) return;
  const p = P(), rows = [...(paneEl(p)?.querySelectorAll('[data-fx-row]') || [])];
  const mod = event.ctrlKey || event.metaKey, k = String(event.key).toLowerCase();
  if (event.key === 'Escape' && state.dropAsk) { event.preventDefault(); dropAskClose(); return; }
  if (event.key === 'Escape' && state.panes.some(q => q.srcOpen)) { event.preventDefault(); paneSrcClose(true); return; }
  // UI-목록공용키(S70-18): F2·Delete·Ctrl+A는 공용 키 부품(select-keys.js) — 자료실·노트와 같은 규칙. F2 대상은 고른 줄, 없으면 커서 줄(N4).
  if (fxKeys.handle(event, ['rename', 'delete', 'all']) || event.key === 'F2' || event.key === 'Delete') return;
  if (mod && k === 'x') { const list = actRows(); if (list.length) { event.preventDefault(); cutRows(list); } return; }
  if (mod && k === 'c') { const list = actRows(); if (list.length) { event.preventDefault(); cutRows(list, 'copy'); } return; }
  if (mod && k === 'v') { const d = hereDest(); if (state.clip && d) { event.preventDefault(); pasteClip(d, root.querySelector('[data-fx-bar]') || root); } return; }
  if (event.key === 'Escape' && state.ask) { event.preventDefault(); answer('skip'); return; }
  if (event.key === 'Escape' && state.xfer) { event.preventDefault(); closeDest(); return; }
  if (event.key === 'Escape' && state.jobsOpen) { event.preventDefault(); closeJobs(); return; }
  if (fxKeys.handle(event, ['clear'])) return; // Esc = 잘라 두기 풀기, 없으면 고르기 풀기(공용 키 부품)
  if (event.key === 'Escape' && p.drop) { event.preventDefault(); p.drop = false; paintPaneTop(p); return; }
  if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !mod && state.preview && !event.target.closest('[data-fx-media]')) {
    if (previewStep(event.key === 'ArrowLeft' ? -1 : 1)) event.preventDefault();
    return;
  }
  // OPS-빠진일2차 1: 목록 칸 폴더 줄 → 펼치기, ← 접기(나무 ←/→와 같은 뜻).
  if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !mod && !event.shiftKey && event.target.matches('[data-fx-row][aria-expanded]')) {
    const r = rowByKey(event.target.dataset.fxRow), open = event.target.getAttribute('aria-expanded') === 'true';
    if (r?.is_folder && open === (event.key === 'ArrowLeft')) { event.preventDefault(); xToggle(p, r); }
    return;
  }
  // TREE-탐색기꺾쇠(T10): 왼쪽 나무 안 ↑↓는 나무 줄 옮기기(공용 folder-tree-press.mjs ftTreeArrow) — 목록 칸 고르기로 넘기지 않는다.
  if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && event.target.closest('[data-fx-tree]')) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!rows.length) return;
    event.preventDefault();
    const at = rows.findIndex(b => b.dataset.fxRow === p.sel);
    const next = rows[Math.max(0, Math.min(rows.length - 1, at < 0 ? 0 : at + (event.key === 'ArrowDown' ? 1 : -1)))];
    next.focus(); selectRow(next.dataset.fxRow, {show: WIDE.matches && !two()});
  } else if (event.key === 'Enter' && event.target.matches('[data-fx-row]')) {
    event.preventDefault();
    const r = rowByKey(event.target.dataset.fxRow);
    // OPS-빠진일2차 1: Enter도 누르기와 같은 규칙(그 자리 펼치기·접기, 하위 폴더 없으면 열기).
    if (r?.is_folder) pressListFolder(p, r); else if (r) { selectRow(rowKey(r), {show: false}); openCloud(r); }
  } else if (event.key === 'Backspace' && !p.query) { event.preventDefault(); goUp(); }
  // '/'는 앱 공용 키(keyboard-keys.js)가 맨 위 칸(= '파일에서 찾기')에 커서를 둔다.
});
// 폰: 꾹 누르면 고르기(길게 누르면 브라우저가 contextmenu를 보낸다). 고르기만 하고 풀지 않는다(holdPickRow). 메뉴는 줄 ⋯.
// S51-27 UI-PC우클릭: PC 마우스 우클릭(Shift+F10·메뉴 키)은 그 줄 하나의 메뉴를 누른 자리에 연다 — 나무 줄 ⋯와 같은 항목(files-tree-menu.mjs)·
// 같은 실행(treeAct). 폴더의 '이 폴더로 들어가기'는 목록에서는 [열기](줄을 누른 것과 같은 폴더 들어가기). 고르기는 Ctrl·Shift 누름·폰 꾹 누르기 그대로.
// UI-PC줄⋯없앰(S73-137): ⋯를 그리지 않은 나무 줄·고정 줄(마우스 기기)의 우클릭·Shift+F10·메뉴 키 = 그 줄 ⋯와 같은 메뉴(treeMenu·pinMenu)를 누른 자리에.
// ⋯가 있는 줄(손가락 기기·터치 노트북)은 지금까지처럼(공용 우클릭이 그 ⋯를 누름). 연 메뉴는 그 줄이 연보라.
function rowOnlyMenu(event) {
  const row = event.target.closest?.('.ft-row');
  if (!row || !root.contains(row) || row.querySelector('[data-fx-tmenu],[data-fx-pin-menu]')) return false;
  const menu = row.dataset.fxRmenu !== undefined ? treeMenu : row.closest('[data-fx-rpin]') ? pinMenu : null;
  if (!menu || event.target.closest('[data-fx-row]')) return false; // '그 폴더만' 줄은 목록 줄 메뉴(listMenu) 그대로
  const at = appMenuPoint(event, row, {rowOnly: true});
  if (!at) return false;
  event.preventDefault();
  menu(row.dataset.fxRmenu !== undefined ? row : row.closest('[data-fx-rpin]'), at);
  return true;
}
root?.addEventListener('contextmenu', event => {
  // S69-75: 폰 나무 줄(폴더·파일, '최근' 상자 포함). 손가락 꾹 누르기 = 선택 모드 + 그 줄(누르고 있는 중이면 끌기 부품이 맡고 떼면 고르기),
  // 마우스 우클릭·메뉴 키 = 그 줄 ⋯ 메뉴를 누른 자리에(LIB-최근폴더로가기 S61-12의 '최근' 줄 메뉴 맨 위 [폴더로 가기] 그대로).
  const tkey = !state.busy && treePickKey(event.target);
  if (tkey) {
    if (touchDrag?.holding()) { event.preventDefault(); touchDrag.armNow(); return; }
    if (event.pointerType === 'touch') { event.preventDefault(); holdPickRow(tkey); return; }
    if (rowOnlyMenu(event)) return;
    if (!treePane()) return; // S69-84: 폴드·PC 나무의 마우스 우클릭은 그대로(공용 우클릭이 그 줄 ⋯ 메뉴)
    event.preventDefault();
    const more = event.target.closest('.ft-row')?.querySelector('[data-fx-tmenu]');
    if (more) { window.KPTUContextMenu?.pinAt?.(more, event.clientX, event.clientY); treeMenu(more); }
    return;
  }
  if (!state.busy && rowOnlyMenu(event)) return;
  const b = event.target.closest('[data-fx-row]');
  if (!b || state.busy) return;
  if (!touchDrag?.holding() && listMenu(b, event)) { event.preventDefault(); return; }
  event.preventDefault();
  // 손가락으로 누르고 있는 중이면 꾹 눌러 끌기 부품이 맡는다(떼면 고르기, 움직이면 끌기).
  if (touchDrag?.holding()) { touchDrag.armNow(); return; }
  { const i = paneOfEl(b); if (i >= 0) setCur(i); }
  if (event.pointerType === 'mouse') togglePick(b.dataset.fxRow); else holdPickRow(b.dataset.fxRow);
});
// S70-30 FILES-선택드래그(명진 11/24 "드래그도 안되네;"): PC 마우스로 [파일] 화면의 빈 곳(줄 사이·목록 아래·왼쪽 나무 칸의 줄 없는 곳·칸 바탕)에서 끌면
// 반투명 사각형이 그려지고 닿은 목록 줄을 고른다 — 자료실과 같은 공용 부품(marquee-select.js, 기준표 S4). 고른 상태 주인은 그 칸의 picked 하나.
// 줄 위에서 끌면 지금처럼 폴더로 끌어 옮기기(HTML 끌기), 단추·입력칸·메뉴·미리보기·위 줄은 건드리지 않는다. Ctrl·Shift와 끌면 더하기. 두 칸이면 시작한 칸만.
const MQ_SKIP = 'input,textarea,select,button,a,label,[contenteditable],summary,[data-fx-row],.ft-row,.fx-top,.fx-head,[data-fx-prev],[data-fx-bar],.fx-drop-ask,[popover],[role="menu"],[role="dialog"],dialog,.modal';
// STAB-파일끌기회귀(S70-80, 명진 11/26 09:15 "이 종류 바깥부분부터 드래그해서 선택하려고하는데 이게 안돼"): 원인(사실) — 사각형 시작 자리를 [파일] 칸(#filesRoot) 안으로만 받아,
// ① 목록 줄의 마지막 칸(종류) 오른쪽 빈 자리는 줄 단추 위라 '줄 끌기'로 보고 ② 칸 바깥 바탕(오른쪽 여백·목록이 짧을 때 그 아래 화면 바탕)은 받는 칸 밖이라 시작하지 않았다.
// 이제 자료실(luMqArea·luMqBlank)과 같은 규칙: 받는 칸 = 앱 틀(.shell) 전체, 빈 곳 = [파일] 화면 안 빈 곳 + [파일] 화면을 감싼 바탕(화면 밖 여백)
// + 목록 줄의 마지막 칸 오른쪽 빈 자리(탐색기처럼). 줄 글자·칸 위는 지금처럼 줄 끌어 옮기기. 다른 화면에서는 enabled가 막는다.
const mqView = () => root.closest('.view-panel') || root;
const mqArea = () => { const v = mqView(); return v.closest('.shell') || v.closest('main') || v; };
// STD-끌기시작(S71-45, 2026-11-26 사용자 "이런 네모 영역에서도 드래그가 가능해져야한다는 거야" · "폴더 모양, 폴더명 위에서만 드래그가 안돼"):
// 목록 표 줄은 아이콘 + 이름 글자 위만 '줄 끌어 옮기기', 같은 줄의 나머지(이름 오른쪽 빈 곳·바뀐 날·크기·종류 칸·아이콘 왼쪽 띠·줄 오른쪽 여백)는 빈 곳 = 사각형.
// 판정은 공용 onGrip 하나(자료실과 같음). 사진 격자 칸(.fx-grid)은 칸째 그림이라 지금처럼 칸 어디든 옮기기.
const FX_GRIP = {icon: '.fx-ico, .fx-dot', name: '.fx-name'};
const rowBlank = (row, x, y) => row.matches('.fx-row') && !row.closest('.fx-grid') && !onGrip(row, x, y, FX_GRIP);
function mqBlank(t, x, y) {
  const view = mqView();
  if (!root.contains(t)) return t.contains(view) && mqArea().contains(t); // 화면을 감싼 바탕(화면 밖 여백)만, 옆 메뉴·위 줄은 아님
  const row = t.closest('[data-fx-list] [data-fx-row]');
  if (row) return rowBlank(row, x, y);
  return !t.closest(MQ_SKIP);
}
let mqPane = 0;
const mqPaneOf = el => { const i = el?.isConnected ? paneOfEl(el) : -1; return i >= 0 ? i : mqPane; };
if (root) bindMarquee(mqArea(), {
  enabled: () => !PHONE.matches && !TOUCH.matches && window.KPTURouter?.current === 'files' && !state.busy && !state.ask && !state.run && !drag,
  blank: (t, x, y) => mqBlank(t, x, y),
  items: start => [...(paneEl(state.panes[mqPaneOf(start)])?.querySelectorAll('[data-fx-list] [data-fx-row]') || [])],
  keyOf: el => el.dataset.fxRow,
  anchor: start => paneEl(state.panes[mqPaneOf(start)]) || root,
  begin: additive => { if (mqPane !== state.cur && state.panes[mqPane]) setCur(mqPane); return additive ? [...P().picked] : []; },
  onChange: set => { const p = state.panes[mqPane]; if (!p) return; p.picked = new Set(set); if (set.size) p.anchor = [...set].at(-1); paintPicks(p); },
});
if (root) mqArea().addEventListener('mousedown', event => { if (event.button === 0 && window.KPTURouter?.current === 'files') { const i = root.contains(event.target) ? paneOfEl(event.target) : -1; mqPane = i >= 0 ? i : state.cur; } }, true);
function listMenu(b, event) {
  const at = appMenuPoint(event, b); if (!at) return false;
  const i = paneOfEl(b); if (i >= 0) setCur(i);
  const key = b.dataset.fxRow, r = rowByKey(key);
  if (!r) return false;
  // S52-44 ⑤: 이 줄을 포함해 여러 개 골랐으면 [여러 개 받기](파일만 zip 하나로).
  const p = P(), many = p.picked.has(key) && p.picked.size > 1 ? pickedRows(p) : [];
  // S70-30 FILES-선택드래그(명진 11/24 "파일에 선택 만들어줘"): 첫 묶음 맨 위 [선택] = 이 줄을 고른 채 고르기 막대(공용 holdPick — 이미 골랐으면 그대로).
  // PCM4(검증 VF44 ①): 폴더 줄이면 고르기 막대와 같은 [위로]·[아래로](같은 칸 목록의 폴더 차례 — lookButtonsHtml과 같은 lookSibs). 그래야 막대 [메뉴] =
  // 이 줄 우클릭 메뉴가 막대 단추·나무 줄 메뉴와 같은 일을 담는다. 찾는 중·별표 칸처럼 순서를 못 바꾸는 목록은 없음.
  const sib = r.is_folder && SOURCES.includes(r.source) && orderable(p) ? lookSibs(p) : [];
  const items = treeMenuItems(r, {phoneWrite: phoneWrite(), pcWrite: pcWrite(), pcEdit: pcEdit(), copyPath: canCopyPath(), pinned: pinState(r), zip: many.some(x => !x.is_folder), select: true, detail: true, direct: menuDirect(), share: canShare(), sibIndex: sib.indexOf(r.item_id), sibCount: sib.length}).map(it => (it.id === 'only' ? {...it, id: 'go', label: FOLDER_ENTER_LABEL} : it));
  return openRowMenu(b, {key: 'list:' + key, title: r.name, info: rowInfo(r), items, at, note: r.source === PC && !pcWrite() ? PC_READONLY_TEXT : '',
    run: id => { if (offStop(items, id)) return; if (id === 'select') { if (i >= 0) setCur(i); holdPickRow(key); return; }
      if (id === 'up' || id === 'down') { lookSave(() => folderLook.step(rt(), r.source, sib, r.item_id, id === 'up' ? -1 : 1), '폴더 순서를 저장하지 못했어요.'); return; } if (id === 'go') goFolder(r.source, r.item_id, P(), {down: focusBox(P())}); else if (id === 'zip') void zipDownload(many); else void treeAct(id, r, '', b.isConnected ? b : root?.querySelector(`[data-fx-row="${CSS.escape(key)}"]`) || b); }});
}
// PC: 줄을 폴더(목록의 폴더 줄·나무의 폴더)로 끌어 놓아 옮기기. 끈 줄이 고른 것 안이면 고른 것 모두.
// 두 칸: 반대 칸(그 칸의 지금 폴더 또는 그 칸의 폴더 줄)에 놓으면 '복사 · 옮기기' 작은 고르기.
let drag = null;
root?.addEventListener('dragstart', event => {
  // S52-41 ③: 나무 폴더 줄 끌기(칸에 놓으면 [복사][옮기기], 나무의 다른 폴더에 놓으면 옮기기). 칸 번호 -1 = 나무.
  const fold = event.target.closest?.('[data-fx-fold][draggable="true"]'), fr = fold && root.contains(fold) && state.treeRows.get(fold.dataset.fxFold);
  if (fr && !state.busy) {
    drag = {pane: -1, rows: [fr]};
    event.dataTransfer?.setData('text/plain', 'files-move');
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copyMove';
    setDragGhostImage(event.dataTransfer, fr.name || '', document, event);
    return;
  }
  const b = event.target.closest?.('[data-fx-row]');
  if (!b || state.busy) { event.preventDefault?.(); return; }
  { const i = paneOfEl(b); if (i >= 0) setCur(i); }
  const key = b.dataset.fxRow, p = P();
  if (hasPc([rowByKey(key, p)]) && !pcWrite()) { event.preventDefault?.(); return; }
  drag = {pane: state.cur, rows: (p.picked.has(key) ? [...p.picked] : [key]).map(k => rowByKey(k, p)).filter(Boolean)};
  event.dataTransfer?.setData('text/plain', 'files-move');
  if (event.dataTransfer) event.dataTransfer.effectAllowed = two() ? 'copyMove' : 'move';
  setDragGhostImage(event.dataTransfer, drag.rows.length > 1 ? `${drag.rows.length}개` : (drag.rows[0]?.name || ''), document, event);
});
// 놓을 곳: 폴더 줄·칸·나무 폴더(data-fx-drop), 두 칸이면 반대 칸(그 칸의 지금 폴더). any = 꾹 눌러 끌기(놓으면 늘 복사·옮기기를 고름).
// STD-빈곳놓기(S71-45, 2026-11-26 사용자 "그 외에 위 아래 여백쪽에 두면 그 최상위 폴더에 드롭가능하게"): 왼쪽 나무의 상자 밖 빈 곳(상자 사이·맨 아래 상자 밑·칸 위아래 여백)은
// 그 자리 위쪽(없으면 아래쪽) 저장소 상자 = 그 드라이브 맨 위. 상자 안 빈 곳은 원래부터 상자(data-fx-drop = 맨 위)다. 판정은 공용 blankRootAt 하나.
const treeBlankBox = (target, y) => {
  const tree = target.closest?.('[data-fx-tree]');
  if (!tree || !root.contains(tree) || !Number.isFinite(y) || !blankRootAt(target, {zone: tree, rows: '.ft-row,[data-fx-box]'})) return null;
  const boxes = [...tree.querySelectorAll('[data-fx-box][data-fx-drop]')].filter(b => b.getClientRects().length);
  return boxes.filter(b => b.getBoundingClientRect().top <= y).at(-1) || boxes[0] || null;
};
const dropAt = (target, {any = false, y = NaN} = {}) => {
  if (!drag || !target?.closest) return null;
  const {i, box, cross} = frame.dropPane(target, drag.pane);
  const t = openFolderAt(target, {group: '[data-fx-drop]', keyOf: g => g.dataset.fxDrop})?.el || treeBlankBox(target, y) || (cross ? box : null); // 공용 규칙: 가장 가까운 묶음 = 그 폴더
  if (!t || !root.contains(t)) return null;
  const dest = t.dataset.fxDrop ? destOf(t.dataset.fxDrop) : paneDest(state.panes[i]);
  if (!dest || pcWhy(drag.rows, dest)) return null;
  if (drag.rows.some(r => r.is_folder && folderKey(r.source, r.item_id) === folderKey(dest.source, dest.parent))) return null;
  // 내 PC ↔ 다른 저장소면 같은 칸 안에서 놓아도 늘 [복사][옮기기]를 고른다(다른 저장소라 기본 옮기기가 없다).
  //   내 PC 안끼리(FILES-내PC쓰기, 0.5.0+ 문)는 클라우드 안처럼 같은 칸이면 기본 옮기기.
  const pcAcross = (hasPc(drag.rows) || dest.source === PC) && !(dest.source === PC && drag.rows.every(r => r.source === PC));
  if (cross || any || pcAcross) return xferPlan(drag.rows, dest, 'copy').ok.length || moveTargetOk(drag.rows, dest) ? {t, dest, rows: drag.rows, cross: true} : null;
  return moveTargetOk(drag.rows, dest) ? {t, dest, rows: drag.rows, cross} : null;
};
const dropOff = keep => {
  for (const el of root.querySelectorAll('.fx-drop-on, .fx-drop-up')) if (el !== keep) { el.classList.remove('fx-drop-on', 'fx-drop-pane', 'fx-drop-up', 'fx-drop-head'); delete el.dataset.fxUptext; }
  if (!keep) paintDropGroup(root, [], 'fx-drop-group');
};
// UI-펼친폴더안놓기전체(S60-13): 놓일 곳 표시 = 같은 칸 안 그 폴더 묶음 전체(그 폴더 줄 + 펼친 안의 줄·[사진 n]·빈 폴더 줄)를 옅은 바탕(fx-drop-group),
// 묶음 맨 앞(그 폴더 줄)은 점선 + '여기에 놓기'(fx-drop-head). 파일 줄 위에 있어도 '이 묶음에 놓는다'가 보인다. 칸 상자·닫힌 폴더 줄은 그 하나만.
const dropGroupOf = t => {
  const k = t?.dataset?.fxDrop, scope = k && t.closest('[data-fx-pane-i]');
  return scope ? [...scope.querySelectorAll('[data-fx-drop]')].filter(el => el.dataset.fxDrop === k) : [];
};
const markHit = hit => {
  const group = hit ? dropGroupOf(hit.t) : [], many = group.length > 1, head = many ? group[0] : hit?.t;
  dropOff(head || null);
  paintDropGroup(root, many ? group : [], 'fx-drop-group');
  if (!head) return;
  head.classList.add('fx-drop-on');
  head.classList.toggle('fx-drop-pane', head.matches('[data-fx-pane-i]'));
  head.classList.toggle('fx-drop-head', many);
};
// TREE-펼치기먼저 ④(S70-81): 끄는 중 왼쪽 나무의 닫힌 폴더 위에 0.6초 머무르면 저절로 펼친다(탐색기 방식, 공용 ftHoverExpander). 나무만 다시 그린다(paintTree).
const treeHover = ftHoverExpander(key => { if (drag && !state.open.has(key)) toggle(key, root.querySelector('[data-fx-tree]')); });
const hoverTree = el => {
  const row = el?.closest?.('[data-fx-tree] .ft-row[data-fx-fold]');
  const shut = row?.querySelector(':scope > [data-fx-twist][aria-expanded="false"]');
  treeHover.over(shut ? row.dataset.fxFold : '', !!shut);
};
root?.addEventListener('dragover', event => {
  // 바탕화면 파일(시안 ⑦): 점선 '여기 놓으면 ○○에 올리기'.
  const upHit = upTarget(event);
  if (upHit) {
    dropOff(upHit.t);
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    upHit.t.classList.add('fx-drop-up');
    upHit.t.dataset.fxUptext = upDropText(destNameOf(upHit.dest));
    return;
  }
  const hit = dropAt(event.target, {y: event.clientY});
  markHit(hit);
  hoverTree(hit ? event.target : null);
  if (!hit) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = hit.cross ? 'copy' : 'move';
});
root?.addEventListener('dragleave', event => { if (!event.relatedTarget || !root.contains(event.relatedTarget)) dropOff(null); });
root?.addEventListener('drop', event => {
  const upHit = upTarget(event);
  if (upHit) {
    event.preventDefault();
    dropOff(null);
    // S53-8: 끌어 놓은 폴더는 폴더째(받을 곳에 같은 폴더 모양 + 안의 파일을 전송 목록에). 손잡이는 놓는 순간에만 읽을 수 있어 여기서 받아 둔다.
    const entries = [...(event.dataTransfer?.items || [])].map(it => it.webkitGetAsEntry?.() || null);
    const dirs = new Set(entries.map((e, i) => (e?.isDirectory ? i : -1)).filter(i => i >= 0));
    const files = [...(event.dataTransfer?.files || [])].filter((_, i) => !dirs.has(i));
    const folders = entries.filter(e => e?.isDirectory).map(e => ({source: DROP, item_id: e.fullPath, name: e.name, is_folder: true, entry: e}));
    void (async () => { if (files.length) await uploadNewFiles(files, upHit.dest); if (folders.length) await treeUp('copy', folders, upHit.dest); })();
    return;
  }
  const hit = dropAt(event.target, {y: event.clientY});
  dropOff(null);
  drag = null; treeHover.stop();
  if (!hit) return;
  event.preventDefault();
  if (hit.cross) { state.dropAsk = {rows: hit.rows, dest: hit.dest, x: event.clientX, y: event.clientY}; paintDropAsk(); (root.querySelector('[data-fx-drop-go].fx-drop-main:not([disabled])') || root.querySelector('[data-fx-drop-go]:not([disabled])'))?.focus({preventScroll: true}); return; }
  moveRows(hit.rows, hit.dest, hit.t);
});
root?.addEventListener('dragend', () => { drag = null; treeHover.stop(); dropOff(null); });
// S51-20 ③ 꾹 눌러 끌기(폰·폴드 터치, 공용 부품 touch-drag.js): 꾹 누르면 집어 들고 손가락을 따라 폴더(같은 칸·다른 칸·▾ 나무) 위에서 보라 점선,
// 놓으면 [복사][옮기기] 고르기(fx-drop-ask, PC 칸 사이 놓기와 같은 고르기). 움직이지 않고 떼면 지금처럼 고르기. 고른 것이 있으면 고른 것 모두.
// 끌다가 칸(폰 두 칸) 또는 화면 위·아래 끝이면 저절로 굴린다. 끄는 길만 새것이고 복사·옮기기는 xferRun·moveRows 그대로.
const touchDrag = bindTouchDrag(root, {
  enabled: () => !state.busy && !state.xfer && !state.ask && !state.run,
  pick: target => {
    // S69-75: 폰 나무 줄도 꾹 눌러 끌기(놓을 곳 = 나무 폴더 줄 data-fx-drop) · 떼면 고르기. 칸 번호 -1 = 나무(PC 나무 끌기와 같음).
    const tkey = treePickKey(target);
    if (tkey) {
      const p = state.panes[0], rows = (p.picked.has(tkey) ? [...p.picked] : [tkey]).map(k => rowByKey(k, p)).filter(Boolean);
      if (!rows.length || (hasPc(rows) && !pcWrite())) return null;
      return {key: tkey, pane: -1, rows, label: rows.length > 1 ? `${rows.length}개` : rows[0].name};
    }
    const b = target?.closest?.('[data-fx-row]'), i = paneOfEl(b);
    if (!b || i < 0) return null;
    setCur(i);
    const key = b.dataset.fxRow, p = P(), rows = (p.picked.has(key) ? [...p.picked] : [key]).map(k => rowByKey(k, p)).filter(Boolean);
    if (!rows.length || (hasPc(rows) && !pcWrite())) return null;
    return {key, pane: i, rows, label: rows.length > 1 ? `${rows.length}개` : rows[0].name};
  },
  hold: item => holdPickRow(item.key),
  over: (item, el) => { drag = {pane: item.pane, rows: item.rows}; const hit = dropAt(el, {any: true}); markHit(hit); hoverTree(hit ? el : null); },
  drop: (item, el, x, y) => {
    drag = {pane: item.pane, rows: item.rows};
    const hit = dropAt(el, {any: true});
    dropOff(null); drag = null; treeHover.stop();
    if (!hit) return;
    state.dropAsk = {rows: hit.rows, dest: hit.dest, x, y}; paintDropAsk();
  },
  cancel: () => { drag = null; treeHover.stop(); dropOff(null); },
  scroller: el => el?.closest?.('.fx[data-fx-two="phone"] .fx-listcol') || null,
});
// S52-41 ④: 고정한 폴더 순서 — ⠿ 손잡이 끌기(폰은 꾹 눌러), 키보드는 손잡이에서 ↑↓(공용 reorder-drag.js).
if (root) mountReorder(root, {listSelector: '.fx-pins[data-reorder-list]', itemSelector: '.fx-pin[data-reorder-id]', handleSelector: '.fx-pin-grip[data-reorder-handle]',
  onDrop: ({id, list, index}) => pinReorder(id, list, index), onStep: (id, dir) => pinNudge(id, dir)});
document.addEventListener('visibilitychange', () => {
  // 올리는 중 화면을 숨기면 그 자리에서 멈춤(H-6), 다시 보이면 쥐고 있던 파일로 남은 조각부터.
  if (document.visibilityState === 'hidden') upStop(); else upShow();
  if (visible()) { tellSync(); sync({reason: 'back'}); loadJobs(); lookLoad(); }
});
folderLook.onChange(() => { if (root && visible()) { paintTree(); paintLists(); paintBar(); } });
window.addEventListener('pagehide', upStop);

// ---------- 들어오기 ----------
// RULE-한번에그리기: 나무·출처 줄·칸 머리(무엇이 연결됐나)는 연결 상태(서버 status·이 폰·내 PC 문)를 받아야 정해진다.
// 전에는 상태를 받기 전에 기본 모양(모든 출처)을 먼저 그렸다가 상태가 오면 다시 그려 메뉴가 덮였다. 이제 모듈을 불러올 때 상태 받기를 시작하고
// (prime), 화면 불러오기 도구(view-loader.js screen)가 그 약속을 기다린 뒤 화면을 보인다 — 첫 그림부터 최종 모양이다.
// 내 PC 문은 저절로 한 번 두드린다(크롬 허락 창이 뜰 수 있으면 두드리지 않고 '눌러서 연결'로 둔다).
let priming = null;
function prime() {
  resetIfOwnerChanged();
  if (state.status) return Promise.resolve();
  if (!priming) preloadLast();
  return priming ||= Promise.all([loadStatus(), phone.hello(), pc.usable ? pc.hello({auto: true}) : null]).finally(() => { priming = null; });
}
async function enter(force = false) {
  resetIfOwnerChanged();
  lookLoad();
  if (entering && !force) return entering;
  entering = (async () => {
    // [새로 고침](force)만 지금 모양을 둔 채 다시 받는다. 처음 들어올 때는 받은 뒤 한 번 그린다(기본 모양을 먼저 그리지 않음).
    if (force) await Promise.all([loadStatus(), phone.hello(), pc.usable ? pc.hello({auto: true}) : null]);
    else if (!state.status) await prime();
    const place = whereOf(window.KPTURouter?.place?.('files') || {});
    const first = onSources(), a = state.panes[0];
    if (!a.where && first.length) {
      // S50-33: 주소에 자리가 있으면 그 자리. 없으면 폰은 나무(목록을 읽지 않음), PC·폴드는 켜진 첫 저장소 맨 위.
      const want = place && (place.shelf || first.includes(place.source)) ? place : null;
      if (want?.source) state.open.add(folderKey(want.source, null));
      if (want) await setWhere(a, want); else if (!solo()) await goHome(a); else paint();
    } else if (a.where) await loadList(a, {quiet: true});
    // 두 칸: 오른쪽 칸도 연다(처음이면 왼쪽과 다른 저장소의 맨 위).
    if (two()) {
      const b = state.panes[1];
      if (b.where) await loadList(b, {quiet: true});
      else { const start = paneStart(1, viewPrefs.getFilesPanes?.(DEVICE), first, a.where); if (start) await setWhere(b, startAt(b, start), {keepPreview: true}); }
    }
    paint();
    fillRoots(first);
    loadStars();
    startTimer();
    sync({reason: 'enter'});
    loadJobs();
    // 폰 앱이 뒤에서 받던 묶음(앱을 나간 사이 끝난 것 포함)을 묻는다 — 답이 오면 downChanged가 전송 줄·알림을 맞춘다.
    if (appUp.usable) appUp.ready();
  })().finally(() => { entering = null; });
  return entering;
}
window.addEventListener('kptu:view-changed', event => {
  if (event.detail?.view === 'files') return;
  // 다른 화면으로 가면 미리보기를 놓는다(받은 그림·PDF 메모리도). 맞추기 시계는 멈춘다.
  layer = null; listLayer = null; pickBack.close({fromBack: true}); dropPreview(); dropThumbs(); delete root?.dataset.fxPreview; clearInterval(syncTimer); clearTimeout(jobTimer);
  state.photoOpen.clear(); // LIB-사진숨김: 다시 들어오면 늘 숨김으로 시작
  if (state.jobsOpen) { jobsLayer = null; state.jobsOpen = false; paintJobs(); }
  if (state.xfer) { destLayer = null; dropDest(); }
  dropAskClose();
});
window.addEventListener('kptu:view-prefs-rejected', e => {
  const paths = e.detail?.paths || [];
  if (paths.includes(`box_shut.${DEVICE}`) && state.status) paintTree(); // S52-14: 상자 접힘 저장 거절 → 서버 값으로(알림 없음)
  if (paths.includes(`${FILES_LOOK_KEY}.${DEVICE}`)) { notify('보기 크기를 저장하지 못했어요. 잠시 뒤 다시 해 주세요.', {error: true, record: false}); if (state.status) paintLists(); }
  if (paths.includes(`${FILES_TWO_KEY}.${DEVICE}`)) { notify('두 칸 켜기/끄기를 저장하지 못했어요. 잠시 뒤 다시 해 주세요.', {error: true, record: false}); if (state.status) layoutChanged(); }
  if (!paths.includes(`${FILES_SOURCES_KEY}.${DEVICE}`)) return;
  notify('출처 켜기/끄기를 저장하지 못했어요. 잠시 뒤 다시 해 주세요.', {error: true, record: false});
  if (state.status) sourcesChanged();
});
// 서버 화면 설정이 늦게 오면(두 칸 켬이 바뀌었을 수 있음) 한 번 맞춘다.
let twoSeen = null;
const twoCheck = () => { const now = two(); if (twoSeen !== null && now !== twoSeen && state.status) layoutChanged(); twoSeen = now; };
window.addEventListener('kptu:view-prefs-ready', () => { if (state.status) { twoCheck(); paintLists(); paintTree(); } });
// 접고 펼 때: 펼쳐서(폰 → 폴드) 칸 0이 비어 있으면(폰 나무 첫 화면) 첫 저장소 맨 위를 연다.
PHONE.addEventListener?.('change', () => { if (state.status) { twoCheck(); if (!solo() && !state.panes[0].where) goHome(state.panes[0]); else paint(); } });
WIDE.addEventListener?.('change', () => { if (state.status) { twoCheck(); paint(); } });
window.KPTURouter?.on?.('files', () => { enter(); });
window.KPTUFiles = {refresh: () => enter(true)};
window.__KPTU_FILES_READY__ = prime();
if (window.KPTURouter?.current === 'files') enter();
})();
