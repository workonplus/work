import {waitHtml, emptyHtml} from './wait-state.js';
import {holdToast as kptuHoldToast} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import { viewPrefs } from './view-prefs.js';
import { withCol } from './col-widths-model.mjs';
// SEC-기능PIN잠금 노트 폴더(S67-14): 잠근 폴더(하위 폴더 포함)의 노트는 줄·포스트잇·태그·메모·검색 결과에서 제목·내용 대신 '잠김'. 판정은 feature-lock.js 한 곳.
import * as pinLock from './feature-lock.js';
import { followPane } from './follow-pane.js';
import { bindNoteHeadPeek } from './note-head-peek.js'; // NOTE-머리줄잠깐: 폰 읽기 화면 머리 줄은 위로 밀 때만 보임
import { mountSplitResize, splitOf } from './split-resize.js';
import { treeIconHtml, iconSvg } from './tree-icons.js';
import { mountColResize, gripHtml } from './col-resize.js';
import { headCellHtml, nextSort, bindHeadSort, cleanSort, naturalCompare, arrowOf, ASC, DESC } from './head-sort.mjs';
import { NOTE_LIST_SORT_KEYS, NOTE_COLS } from './view-prefs.js';
// FOLDER-나무새기준(S51-12): 폴더 나무 줄·상자는 파일·사진·자료실과 같은 공용 부품, 두 손가락은 줄 크기(folder-pinch.js).
import { ftExplorePress, ftBindTreeArrows, ftKeepPlace } from './folder-tree-press.mjs';
import { ftFolderRowHtml, ftMoreRowHtml, ftBoxHtml, ftFocusHtml, ftFocusCount, ftEmptyRowHtml, ftTogHtml, FT_PREVIEW } from './folder-tree-ui.mjs';
import { riseFromRow, sinkToRow, topOf } from './folder-focus-motion.js';
import { fillGestureArea, settleGestureAreas } from './gesture-fill.js';
import { bindEdgeBack } from './edge-back-swipe.js';
import { chevHtml } from './fold-chevron.mjs';
import { bindFolderPinch } from './folder-pinch.js';
import { formatSeoulTime, seoulDateKey } from './meeting-time.js';
import { dateShortLabel } from './date-field.js';
// MEMO-노트: the [노트] side of the basket tab. Notes are app_notes rows with kind=note (20261017052234), read and
// written through the existing owner-RLS REST paths in basket-data.js; there is no new save path.
// This module owns everything drawn into its host: list (search, newest change first) → read → edit. NQ1(2026-12-09 사용자 결정 요청 3950,
// 시안 docs/design/mockups/note-new-button.html): 옛 목록 입력 줄(BASKET-노트입력창, home-quick.js 노트 모드)은 지웠고, 보기 탭 줄 오른쪽 끝
// [+ 새 노트](data-note-new, 폰은 아래 전환 줄 끝 네모 작은 +)가 처음부터 큰 쓰기 창(note-window.js, ED③ 노트)을 연다.
// basket.js owns the [메모 | 노트] switch and decides when this host is shown.
import { createNoteBodies, readTitleBodies, TITLE_BODIES, carryBodies, hasBody, bodyAt, mergeNote } from './note-bodies.mjs'; // NFT1(요청 4855번): 목록은 가벼운 줄로 먼저, 글은 뒤에서 채운다
import './enter-save.js'; // UI-엔터저장: shared Enter-to-save rule for the data-enter-save roots below
import { noteParentReady, createNoteDoc, readNoteList, readNoteBodies, readNoteRows, readNoteLinks, readNoteLinksAgain, readNoteDoc, detachNoteFile, saveNoteDoc, saveNoteCheckLetters, renameNoteTitle, saveNoteTags, saveNoteDay, saveNoteProps, moveToBasket, noteState, validateNoteTitle, validateNoteBody, sortNotes, notePinnedAt, setNoteFolderRef, setNoteParent, noteBlockEdit, setNoteBlockEdit, recordLinesOf, isOrgNote, isRecordLineNote } from './basket-data.js';
// NOTE-탐색기(2026-10-28 09:24·10:34·11:01): 폴더 안 폴더(app_note_folders, 100단), 한 줄 노트, 끌어 옮기기·선택 모드·되돌리기.
import { readNoteFolders, createNoteFolder, updateNoteFolder, deleteNoteFolder, setNoteFolderColor, setNoteFolderSort, setNoteFolderProps, setNoteFolderTableView, trashWorkFolder } from './note-folders-data.js';
import { isWorkFolder, isWorkRoot, isWorkChild, workRootOf, workMoveBlock, canMoveWork, workErrorKind, WORK_TAG, WORK_OPEN_LABEL } from './note-work-mirror.mjs'; // WORKNOTE PR-2: 업무 자료 거울 폴더(서버 표시) 알아보기·옮길 곳 규칙·말
import { spotAtLine, findSpot, showSpot, stickyBottom, viewHeight } from './read-spot.js'; // NRS1 읽던 자리
import { foldRows, foldSpot } from './fold-spot.js';
import { paintNoteProps, openPropsEditor, closePropsEditor } from './note-props.js'; // NTP 노트 속성(요청 3640번): 속성 줄·폴더 [속성 칸…] 창
import { noteProps, tableProps, toggleTableCol, patchTableView, compareProp, propColKey, propColId, propColWidth, tableWidths, withTableWidth, formatValue, optionOf, effectiveProps, propAge, seoulToday, nextNumber, numberTaken, FILTER_TYPES, FILTER_TEXT_MAX, DATE_OP_NAMES, cleanFilters, matchFilters, filterLabel, setPropFilters } from './note-props-model.mjs';
// FOLDER-순서·색 ②(S49-38): 폴더 색·끌기 순서 공용 부품(folder-look-model.mjs 계산, folder-look.js 그림, reorder-drag.js 끌기).
import { mountReorder } from './reorder-drag.js';
import { bindMarquee, onGrip } from './marquee-select.js'; // LIST-DRAG(요청 3658): 노트 목록 사각형 고르기(S4·S12)
import { MOUSE_QUERY, rowDotsShown } from './input-kind.mjs'; // C11: 줄 ⋯는 판정 한 곳
import { appMenuPoint } from './row-menu.js';
import { folderIconHtml, colorChoiceHtml, colorFromButton } from './folder-look.js';
import { colorOf, sortNotesManual, placeAt, stepPlan, noteOrderOf, isSamePlace, NOTE_SORT_NAMES, isNoteSort, folderDropPlan } from './folder-look-model.mjs';
import { blankRootAt } from './drop-open-folder.mjs'; // STD-빈곳놓기(S71-45)
import { noteFavoriteAt, noteFolderId, noteFolderIdLegacy, foldersFromNames, noteLineTitle, noteLineDate, treeRows, paneRows, paneHead, folderPath, canMoveFolder, noteFolderErrorText, OUTSIDE, OUTSIDE_NAME, RECENT_NAME, recentRows, FAVORITE, FAVORITE_NAME, favoriteRows } from './note-tree.mjs';
import { createNoteHome, createNoteMarks, favoriteMarkHtml, favoriteEmptyHtml, favoriteMenuItem } from './note-favorites.js'; // NOTE-즐겨찾기(요청 5544번): 첫 화면 즐겨찾기 | 최근, 고정·즐겨찾기 켜고 끄기
import { groupReportRows, reportGroupCountText, reportAlsoText, reportNoteInfo, isReportRecord, REPORT_GROUPS, reportGroupWhy } from './report-group-model.mjs';
import { readReportGroups, setReportGroup, askReportGroupAi } from './report-group-data.js';
import { FOLDER_DEPTH_LIMIT } from './folder-limits.mjs';
import { folderSiblings, nextSortOrder, cleanFolderName } from './library-tree.js';
import { openFolderSheet, closeFolderSheet, folderSheetOpen } from './folder-dest-sheet.js'; // S69-62 폴더 고르기 = [파일] '옮길 곳' 창 하나
import { sheetTitle } from './folder-dest-sheet.mjs';
import { pickTreeHtml, pickTreeOpen, pickTreeTwist } from './folder-pick-tree.mjs'; // NFD1: [폴더 ▾] 펼침 목록 = 꺾쇠로 접는 나무(T10)
import { folderPathHtml } from './folder-path.mjs';
import { createSelectMode } from './select-mode.js';
import { bindSelectKeys, bindEscClear, renameTarget, confirmDelete, deleteNeedsConfirm } from './select-keys.js'; // UI-목록공용키(S70-18)·K1 지우기 한 규칙(I-6)
import { notify, askConfirm, askText, askActions } from './small-notice.js';
import { quickAct, freshRead } from './quick-act.js'; // UI-바로반영(이슈 3885): 누르면 화면부터, 서버는 뒤에서
import { requestNewsItem } from './news-request.mjs';
import { openOnScreen } from './source-open.js';
import { createNoteNewsMarks, isNewsAt, NEWS_HL, NEWS_SAVED, NEWS_NAMES, SAVED_KEY } from './note-news-marks.js';
import { createWrittenPlace, createSavedMover } from './note-written-place.js'; // 저장한 글에 직접 쓴 글의 자리(WP1)
// S69-27 노트 휴지통: [폴더] 보기 나무 맨 아래 '휴지통 N'(그리기 주인 note-trash.js). 끄는 동안 따라오는 조각은 공용 drag-ghost.js.
import { createNoteTrash, NOTE_TRASH, isTrashAt } from './note-trash.js';
import { ghostText, ghostCountText } from './drag-ghost.js';
// NOTE-노트에서도밑줄(S62-17): 노트 읽기 본문에서도 글을 골라 형광펜·메모(V89-HL2, 옛 [밑줄 저장] — News·텔레그램 원문과 같은 고른 글 줄·밑줄 부품·같은 서버 표 app_news_highlights, 종류 note).
import { bindSelectZone } from './text-select-bar.js';
import { paintMarks, bindMarks, sourceMarks, loadHighlights, onHighlights, revealMark, highlightById, markActions } from './text-highlights.js';
import { deleteNoteOriginal, trashSubnotes } from './basket-record-delete.js';
import { hasDoc } from './note-doc.mjs'; // NTB2: 본문(doc)이 있는 노트인지(읽기 화면 paintDoc과 같은 판단)
import { otherDeleteText } from './project-trash-model.mjs'; // NT3: 하위 노트가 있을 때 묻는 글
import { mountManualLink } from './basket-manual-link.js';
import { renderMarkdownInto, showPlainText, preloadMarkdown, markdownTaskLines } from './markdown-view.js';
import { addVideoBoxes } from './video-embed.mjs';
import { copyText } from './copy-text.js';
import { GOTO_FOLDER_LABEL, flashRow } from './goto-folder.mjs'; // LIB-최근폴더로가기(S61-12): '최근' 노트 줄 메뉴 맨 위 [폴더로 가기]
import { flashDone } from './press-feedback.js'; // UI-눌림느낌: the pressed [복사] turns into '✓' for 1.5s
import { bigWindowOpen } from './big-window-open.js';
import { bindNoteFileDrop, droppedTitle } from './note-file-drop.js';
import {docIconBtn} from './icons.js';
import { zoomFoldControl, zoomScale, bindZoomKeys, NOTE_ZOOM_EVENT } from './note-zoom.js'; // NOTE-내용확대축소: 노트 글·HTML 첨부 내용만 배율 // NOTE-목록에파일놓기: 목록에 PC 파일을 놓으면 그 파일로 새 노트 창
import { mountLineWidth } from './line-width.js'; // NOTE-글폭: 노트 글 줄 폭 손잡이
// ED③ 노트: the note's body is the new editor (note-body.js); its big window is note-window.js.
import { dropEmptyNewLines, adoptDateLines } from './record-line-model.mjs';
import { paintDoc, paintMarkdownPhotos, docCopy, mountEditField, notePhotos, noteFiles, startValue, paintSubnoteRows, markdownPhotoCheckLines } from './note-body.js';
import { prepareSave } from './ed-window-model.mjs';
import { toPlain } from './ed-text.mjs';
import { driveFileUrl, fileSize, createUploadBatch, uploadNoteFiles, noteFileLine } from './basket-upload.js';
import { createWaitLine } from './note-wait-photos.js';
import { fillWaitPhotos } from './ed-wait-model.mjs';
import { setUploadRetry, announceDock } from './upload-progress.js';
import { announceUploaded } from './upload-done.js';
import { fileLine } from './meeting-compact.js';
import { deleteAttachment } from './file-trash.js';
import { pressFile, downloadFile, openInDrive, menuItemsHtml, clickKind } from './file-actions.js';
import { openPhotoView } from './photo-view.js';
import { attachmentName } from './attachment-name.mjs';
import { MENU_WORDS } from './menu-words.mjs'; // MNU3: 메뉴 항목 글자 한 곳
import { markRenameHost, openRenameEditor, applyRenamedNote } from './file-rename.js'; // ATT-이름고치기 · FILE-이름고치기연필먹통: ✎ 대신 ⋯ 안 [이름 수정]
import { paintHtmlAttachments } from './html-frame.js';
import { placeAnchored, followAnchor, clearAnchored, isWide } from './anchored-popup.js';
import { holdMenu } from './menu-dismiss.js'; // STD-메뉴바깥닫기(S70-78): 바깥 누름·Esc·뒤로가기·스크롤·한 번에 하나
import { bindRowSwipe, claimedSince, PICK, EDIT, DELETE } from './row-swipe.js';
import { bindSideSwipe } from './side-swipe.js';
import { notePreview, noteCopyPayload } from './note-preview.mjs';
// NOTE-보기3가지(요청함 10/29 15:05): [폴더|목록|보드](S68-38 옛 이름 포스트잇) 보기. 고른 보기는 서버(view_prefs.note_view, 값 'board' 그대로), 카드 자리는 노트 metadata.boards[보드 id](S69-83: 옛 [전체]의 metadata.board는 읽지 않음).
import { mountNoteBoard } from './note-board.js';
import { readDeviceSources, onPhoneApp } from './photo-sources-device.js'; // BOARD-사진칸: 보드 [이미지] 출처 = 이 기기 사진 메뉴에서 켠 출처
import { createNoteBoardImages } from './note-board-image.js';
import { createNoteBoardFiles } from './note-board-file.js'; // BOARD-파일바로
import { fileOnlyFile, pickFileRows } from './note-board-file-model.mjs';
import { photoOnlyFile, photoOnlyFiles } from './note-board-image-model.mjs';
import { paintNotePhotos } from './note-photos.js'; // NOTE-사진만보기: 사진만 있는 노트는 읽기 화면에 사진을 바로
import { diaryPhotoUrl } from './diary-data.js';
// LIFE-L2(요청 4634, 확정 6번): 생활이 관리하는 폴더(옷장)와 그 안 노트는 노트 자료 모델에서 뺀다 — 찾기에서만 '생활' 줄로 보이고 누르면 생활 화면.
import { LIFE_VIEWS, lifeViewOf, lifeFolder, withoutLife, splitLife } from './life-folders.mjs';
import { embedOn, embedTitle, pickRecords } from './embed-read.js';
import { recLinkTarget, mentionsOf, tiePlan } from './embed-model.mjs'; // 기록 넣기 06: 운영자 기능 키가 있을 때만 칸을 그린다
import { featureShown, featuresNow, fullApp, myFeaturesOrNull } from './my-features.js'; // OPS-생활주간운영자만(요청 4882번): 폴더 ⋯ [생활 옷장으로]는 생활(운영자 기능 키 life)이 있는 작업공간에만
import { LIFE_FEATURE } from './menu-model.mjs';
import { PAST, isPast } from './life-plants-model.mjs'; // 찾기의 지난 식물 표시
import { PAST_CLOTH, isPastCloth } from './note-wardrobe-model.mjs'; // 찾기의 지난 옷 표시
import { noteTreeRowHtml } from './note-tree-row.js';
// NOTE-보드여러개(요청함 10/30 05:48): 보드 보기의 [보드…] [+ 새 보드](S69-83 [전체] 없앰). 보드 칸 줄·PC 왼쪽 목록·폰 고르기 창은 note-boards.js.
// S70-21 NOTE-보드탭자리(사용자 11/25 "왼쪽은 노트목록이잖아"): 보드 칸 줄은 오른쪽 보드 칸(nbw-main)의 머리 — 판 바로 위, 판과 같은 왼쪽 끝.
//   왼쪽 노트 목록 칸 위에는 아무것도 없다(목록은 '노트 목록' 머리부터). 전체 화면에서도 보드 칸 줄은 판 위에 함께 있다.
import { createNoteBoards } from './note-boards.js';
import { readNoteOpen, noteOpenValue } from './note-open-model.mjs'; // NOTE-펼침기억
// S68-38 노트 '보드'(생각 지도): 보드 위 노트 → 노트 연결선(서버 표 app_note_board_links). 읽기·쓰기·화면 모음은 note-board-links-data.js 한 곳.
import { createBoardLinks } from './note-board-links-data.js';
import { onBoard } from './note-boards-model.mjs';
import { folderTone } from './note-board-model.mjs';
import { noteMarkdown } from './note-markdown.mjs';
import { endQuoteTrip } from './quote-jump.js'; // QUOTEJUMP PR2: 노트를 닫거나 고치기로 넘어가면 '↩ 인용' 다녀오기를 먼저 끝낸다(뒤로 가기 겹이 노트 겹과 함께 빠지게)
import { createReadChecks } from './note-read-check.js'; // NRC1: 읽기 화면에서 체크 줄 네모를 바로 눌러 체크
import { paintNoteBody } from './note-read-body.js'; // 요청 4420: 노트 읽기 본문 그리기 한 곳(업무 자료 오른쪽 칸 읽기와 같이 씀)
import { basketNoteOrigin, basketBackHtml, takeNoteMark, requestLifeOpen } from './basket-note-tasks.js';
import { noteTaskProvider } from './note-gtasks.js'; // S69-97 노트 안 할 일 → 구글 할 일
import { noteAlarmAt, alarmLabel } from './note-alarm-model.mjs'; // S69-97 노트 알림
import { alarmLine } from './note-alarm.js';
// NOTE-읽생기아이디어 1단계 해시태그 → V90-TG1(이슈 3777): 태그 원본은 노트 표 태그 칸(app_notes.tags) 하나. 본문 #글자는 태그가 아니다.
// S69-94 NOTE-메모통일: 노트 아래 '메모'(옛 댓글 — 생각·질문·인용 구분 없앰)와 [메모] 모아 보기(노트·읽을 거리·저장한 글 모든 메모, 줄을 누르면 그 원문 그 메모로).
//   목록은 memo-store.js 하나(서버 표 app_memos), 칸은 memo-thread.js, 원문 열기는 memo-open.js(memo-model.mjs MEMO_OPEN 표).
import { tagGroups, tagsOfNote, tagKey, noteHasTag, addTag, removeTag, renameTag, sameTags, cleanTagInput } from './note-tags.mjs';
// S67-48 태그 칸: 노트 읽기·고치기의 칩 줄 + [+ 태그] 고르기(원본은 태그 칸, 저장은 아래 노트 저장 길).
import { tagChipsHtml, createTagPick } from './note-tag-field.js';
import { memoText, memoRows, memoGroupsPresent, keepMemoGroup } from './memo-model.mjs';
import { memosNow, memoState, loadMemos, onMemos, memoExists, resetMemos } from './memo-store.js';
import { createMemoThread, memoChipsHtml } from './memo-thread.js';
import { memoRowHtml, bindMemoLines } from './memo-lines.js'; // MML1: 메모 모아 보기 줄 = 밑줄 목록 줄과 같은 공용 줄 부품 + ⋯ 메뉴
import { paintRelated } from './note-related.js'; // S69-98 NOTE-에버노트 ⑦ 관련 노트
import { kindTagHtml, notePlaces } from './link-kinds.mjs'; // LINK-서로연결 1-나: 놓인 곳 칩·두 글자 꼬리표
import { onCounts } from './link-counts.js';
import { mountLinkLine, detachLinkLine } from './link-line.js'; // LINK-서로연결 1단계: 노트 아래 '연결' 줄
import { endpointOfNote } from './link-model.mjs';
import { isMirrorNote, readMirrorPlaces, connectNew } from './link-store.js';
import { openPlace } from './place-open.js';
import { requestLibraryDocument } from './basket-library-send.js';
import { sourceLine, sourceSlot, findSummaryFolder } from './summary-note-model.mjs';
import { openReview, keepsPlain, dropPlain } from './review-open.js'; // 돌아보기 노트는 보고서 화면으로(요청 4182)
import { isReviewReport } from './my-review-model.mjs';
import { noteLinkId, noteLinkHref } from './note-link-model.mjs'; // S69-98 NOTE-에버노트 ⑧ 노트 연결
import { listedNotes, folderNotes, childrenOf, pathOf, canAddSubnote, subtreeIds, newSubnote, subnoteErrorText, subsFor, canNestUnder, parentIdOf, placeSubnotes, subnoteIdsIn, removedSubnotes, isReportNote, endOrder } from './note-subnote-model.mjs'; // NOTE-하위노트: 상위 노트 칸(parent_note_id)을 읽는 계산
import { openMemoSource, memoLocked } from './memo-open.js';
import { createNoteMemoPanel, noteMemoBtn } from './note-memo-panel.js'; // NMR1: 머리·저장 줄 [메모] 아이콘과 그 칸
// NOTE-달력보기(S67-42): [달력] 보기 — 사업 관리 [달력]과 같은 달력 부품(report-views-model.mjs + rv-* 칸, month-cal.css), 기준은 노트 날짜(NOTE-날짜3가지).
import { noteCalendarHtml, notesByDay, monthNow, navMonth, propDayKey, noteDayKey } from './note-calendar.mjs';
import { mountCalendarDrag } from './note-calendar-drag.js'; // NTP-달력2: 칸 안 제목을 끌어 날짜 바꾸기(PC)
import {fitHeight} from './auto-grow.js'; // UI-줄입력늘어나기
import { SPLIT_QUERY } from './screen-width.mjs'; // FILES-폴드나무목록 ⑦: 노트 폴더 나무 | 목록은 펼친 폴드(600px~)부터 — 공용 판정 한 곳
// NOTE-주소로 가져오기 2단계: 가져오는 중인 노트 줄('○○에서 가져오는 중…')과 열린 노트 맨 위 원문 칸(그리는 곳은 note-import-view.js 한 곳).
import { NOTE_IMPORT_EVENT, isImporting, importIntoNote } from './note-import.js';
// NOTE-파일로노트(요청 4019): PDF·한글 파일 → 노트 나무. 만드는 중인 맨 위 노트 줄의 날짜 자리에 '만드는 중 n/m쪽' 작은 막대(사용자 결정 나 A).
import { DOC_NOTE_EVENT, isMakingDocNote, docNoteProgress, startDocNote } from './doc-note-import.js';
import { progressText, progressValue, isDocFile } from './doc-note-import-model.mjs';
import { noteLinkUrl } from './note-import-model.mjs';
// NOTE-게시 ②(docs/design/note-publish.md): 노트 ⋯ [공유 링크 만들기]·[링크 복사]·[게시 멈춤], 읽기 머리 한 줄, [목록] '게시 중' 거르기.
import { createNotePublish } from './note-publish.js';
// BLOG ③(docs/design/blog.md 2-2절): 노트 ⋯ [블로그에 올리기]·[다시 올리기]·[공개 끄기] — 운영자 기능 blog인 계정에만 칸이 있다(note-blog.js).
import { createNoteBlog } from './note-blog.js';
// S71-69 SHARE-글공유 ②: 노트 ⋯ [공유] — 글만 있는 노트는 바로 '제목 + 본문 글', 아니면 고르기 [HTML 파일][PDF 파일][링크][글만 보내기].
import { noteShareText, noteFileName, NOTE_SHARE_NOTE } from './note-share-model.mjs';
import { shareNoteText, shareNoteFile, openNoteSharePanel, repaintNoteSharePanel, canShareLink } from './note-share.js';
import { shareArticleLink } from './link-share.js';
import { sharePanelView, shareOnText, shareChipText, SHARE_MENU_LABEL } from './note-share-panel-model.mjs';
import { loadNoteMarks, noteMarkCounts, paintNoteMarks, noteCommentsText } from './note-share-marks.js'; // 요청 5543번: 공유에 형광펜·댓글 함께 넣기
import { PUB_ON, photoProgress, MIRROR_MAX } from './note-publish-model.mjs';
import { paintNoteSource } from './note-import-view.js';
import { busyTitle, noteSource } from './note-import-model.mjs';
import {word} from './brand/brand.mjs';
import {sbActHtml, sbAllHtml} from './select-bar-model.mjs';
import {fitSelectBar, paintSelectAll, bindSelectBarMenu} from './select-bar.js'; // PCM3 막대 [메뉴]
// UI-검색창하나로(S70-54): 노트 찾기는 맨 위 칸(화면 찾기 등록), 목록 머리 ⋯는 맨 위 줄 단추 자리(screen-find.js 상자)로.
import {registerScreenFind, refreshScreenFind, findFor} from './screen-find.js';
// UI-고르기막대(S69-85): 노트 고르기 막대도 공용 모양 — [전체 선택][폴더로 옮기기][삭제](좁으면 아이콘만 → ⋯).
//   S70-64b(사용자 11/26 07:46 "그만은 필요없어 폰 뒤로가기 버튼 누르면 되고 Pc는 esc가 그거야"): [✕]·'N개 선택됨' 글자는 두지 않는다.
//   고른 개수는 화면 읽기에만(kptu-sb-sr). 끄는 동안 '옮기는 중 N개'만 눈에 보인다. 끝내기 = 뒤로가기·Esc.
//   kptu-act는 정리함 기본 단추 모양(ui-standard.css)에서 빼는 표시로 그대로 둔다.
const NX_SEL_BAR = '<span class="kptu-sb-count kptu-sb-sr" data-nx-select-count role="status" aria-live="polite"></span><span class="kptu-sb-acts nx-sel-acts">'
  + sbAllHtml({attrs: 'data-nx-sel-all'}).replace('kptu-sb-act"', 'kptu-sb-act kptu-act"')
  + sbActHtml({attrs: 'data-nx-sel-move', icon: 'move', label: '폴더로 옮기기', rank: 10}).replace('kptu-sb-act"', 'kptu-sb-act kptu-act"')
  + sbActHtml({attrs: 'data-nx-sel-delete', icon: 'trash', label: '삭제', danger: true}).replace('kptu-sb-danger"', 'kptu-sb-danger kptu-act kptu-act-danger"')
  + '</span>';
// NEWS-클리핑 C2: 기사 메모 노트(metadata.news_item_id) → 기사 id.
const newsItemOf = note => { const m = note?.metadata; const id = m && typeof m === 'object' && !Array.isArray(m) ? m.news_item_id : null; return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null; };

const chipKinds = [['project',word('사업영역')], ['organization',word('담당조직')], ['meeting',word('사업 보고')], ['document','업무 자료'], ['bundle','참고']];
const day = value => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '' : formatSeoulTime(d, {year:'numeric', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}); };
// NOTE-날짜3가지(요청 3641): 노트 날짜 = occurred_at(없으면 만든 날). 만든 날 = created_at, 수정한 날 = updated_at. 화면에 '노트의 날짜'로 보이는 자리는 노트 날짜를 쓴다
// (노트 열기 정보 줄·[목록] '노트 날짜' 칸·[달력]). 만든 날·수정한 날은 노트 열기 정보 줄의 작은 글로만 보인다.
const noteDayAt = note => note?.occurred_at || note?.created_at || '';
const dayOnly = value => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '' : formatSeoulTime(d, {year:'numeric', month:'numeric', day:'numeric'}); };
// UI-바구니상세개편: [복사] on every note row and in the read view (same conversion as the write window's 텔레그램용 복사).
const MORE_ICON = '<span class="more-dots" aria-hidden="true">⋯</span>';
const PIN_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M6 2.5h4M7 2.5v4l-2.5 3h7L9 6.5v-4M8 9.5v4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const LOCKED = '잠김';
// RT1(요청 3677, UI-원문막대A안): 노트 읽기 머리 [복사][⋯]는 저장한 글·읽을 거리 글 보기와 같은 공용 아이콘 단추(icons.js docIconBtn,
// 모양은 ui-standard.css .ds-doc-icon 한 곳 — 보이는 --ds-compact-height 정사각·선 없음·누르는 범위 44px). 동작 표시(data-*)는 그대로.
// NFS1(요청 4114번): [복사] 옆 ⤢ [전체 화면] — 보임·이름·그림·누름은 칸 경계 부품(split-resize.js fold.btn)이 맡는다. 처음엔 숨김(두 칸일 때만 그 부품이 보인다).
// NRI2(요청 4088, docs/design/note-record-input.md 2-1): 조직 노트 머리 [+ 기록] — 작은 글자 단추(굵지 않음). 조직 노트일 때만 보인다(paintRead가 연 노트로 한 번에 정함).
const NOTE_HEAD_ICONS = '<button type="button" class="row-act note-add-record" data-note-add-record aria-label="기록 한 줄 더하기" hidden>+ 기록</button>'
  + noteMemoBtn()
  + docIconBtn({icon: 'copy', label: '복사', attrs: 'data-note-telegram'})
  + docIconBtn({icon: 'full', label: '전체 화면', attrs: 'data-note-full hidden'})
  + docIconBtn({icon: 'more', label: '이 노트 메뉴', cls: 'basket-more-trigger', attrs: 'data-note-more data-ctx="area" aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu"'});
function showToast(message) {
  const toast = document.querySelector('#toast'); if (!toast) return;
  toast.textContent = message; kptuHoldToast(toast);
}
export function mountNotes(host, {esc, rt = window.KPTURuntime, onOpenChange = () => {}, onMovedToBasket = () => {}, takeFirstRead = () => null}) {
  let linkOpen = false, notes = [], links = [], selected = null, editing = false, fieldLoading = false, busy = false, placing = false, epoch = 0, query = '', loaded = false, bigWriter = null, pendingOpen = null, pendingFolder = null;
  // BUG-뒤로가기: an openSet note is one router layer, so Back returns to the list at the same scroll.
  let layer = null, listScroll = 0;
  // 요청 4855번: 수정 화면은 읽던 노트 위의 한 겹이다 — 뒤로가기·‹ 한 번 = 읽던 그 노트의 읽던 자리, 한 번 더 = 들어왔던 곳. 수정이 끝나는 길(dropField)이 겹을 돌려준다.
  let editLayer = null;
  // NOTE-하위노트 뒤로가기: 상위 노트에서 하위 노트를 열면 겹(라우터 기록 한 칸)을 하나 더 쌓는다 — 뒤로가기·Esc는 맨 위 한 겹 = 상위 노트로, 상위 노트에서 한 번 더 하면 목록으로.
  // 겹 이름은 'basket-notesub-깊이'(같은 이름은 라우터가 한 겹으로 합친다). from = 그 겹을 열 때 보던 상위 노트 id.
  let subLayers = [];
  // NOTE-탐색기: folders (app_note_folders rows; before the DB is applied, read-only folders made from the names notes hold),
  // the entered folder (at; null = top), the open folders of the phone tree and the PC left tree (screen memory only; nothing is
  // stored on the device), and the selection (null = not in select mode; keys 'n:<note id>' and 'f:<folder id>').
  // 10/28 17:55 폰 '한 화면씩': at null = 첫 화면 폴더 목록, OUTSIDE = '폴더 없음' 노트, 폴더 id = 그 폴더 화면(겹 하나: 갤럭시 뒤로 = 폴더 목록). PC는 null = '최근'(폴더가 있을 때, NOTE-최근5개; 폴더가 없으면 '폴더 없음'), OUTSIDE = '폴더 없음'.
  let allFolders = [], lifeNotes = []; // LIFE-L2: 빼기 전 폴더 전부 · 생활이 관리하는 노트({note, kind} — 찾기 줄과 여는 길에만 쓴다)
  let folders = [], foldersReady = false, foldersMissing = false, at = null, openSet = new Set(), folderLayer = null;
  // S69-68 UI-오른쪽목록펼치기: PC·폴드 오른쪽 칸(그 폴더 안 하위 폴더 줄)의 펼침은 왼쪽 나무(openSet)와 따로 — 오른쪽에서 펼쳐도 왼쪽은 그대로, 반대도.
  let paneOpen = new Set();
  // NOTE-펼침기억(2026-11-30 사용자 "새로고침 시 폴더 펼침 여부를 기억하고 그대로였으면 함"): openSet·paneOpen은 서버 view_prefs.note_open에 둔다.
  // 처음 읽을 때(폴더 표를 받은 뒤, 첫 목록 그리기 전) 받은 설정으로 채워 한 번에 펼친 채 그리고, 그 뒤로는 renderList 끝(keepOpen)이 바뀐 때만 보낸다.
  // 서버가 아직 이 칸을 모르면(DB 적용 전, 400) 이번 접속만 기억한다(openRefused — 알림 없음, 기기 저장 없음).
  let openSeeded = false, openSent = '', openRefused = false;
  window.addEventListener('kptu:view-prefs-rejected', e => { if ((e.detail?.paths || []).includes('note_open')) openRefused = true; });
  // FOLDER-나무새기준(S51-12): 폰 나무에서 'n개 더 보기'를 누른 폴더(OUTSIDE 포함), 그 폴더만 보기로 가기 전 화면 위치(돌아올 때 그대로).
  // 모두 이번 접속 화면 메모리만(기기에 저장하지 않음).
  let moreSet = new Set(), treeScroll = null;
  // NTK1 영역 폴더 안 종류 묶음: 보고 id → 종류 줄(app_meetings, 노트와 같이 읽음). 접은 묶음은 폴더마다 이번 접속 메모리(moreSet과 같은 규칙, 저장 없음).
  let reportMeetings = new Map(), reportReady = false;
  const rgClosed = new Map();
  const rgClosedOf = id => rgClosed.get(id) || new Set();
  // [태그] 보기에서 고른 태그(key), [메모] 보기에서 고른 출처 묶음('' = 전체). 화면 메모리만. 메모 목록은 memo-store.js.
  let tagSel = [], tagTouched = false, memoGroup = '', hlGroup = '';
  // NOTE-달력보기: [달력] 보기에서 보는 달·고른 날(''= 오늘 또는 이 달 마지막 노트 날). 화면 메모리만.
  let calMonth = monthNow(), calDay = '';
  // NOTE-게시 ②: 게시 상태(서버 짝 표·페이지 상태, 링크 값은 들고 있지 않음)와 [목록] '게시 중' 거르기(화면 메모리만).
  const notePub = createNotePublish({rt});
  const noteBlog = createNoteBlog({rt});
  let pubOnly = false;
  // NTP-표(요청 3640번 ③, 설계 docs/design/note-properties.md 3-1, 사용자 결정 '추천안 그대로'): [목록] 거르기 줄 [폴더 ▾]로 고른 폴더(이번 접속만 — 화면 상태,
  // 기기에 저장하지 않음). 고르면 그 폴더(와 하위 폴더) 노트만 보이고, 그 폴더 속성이 칸이 된다. 보일 속성 칸·정렬은 폴더마다 서버(table_view).
  let listFolder = null;
  let listCount = null; // [목록]에 지금 보이는 노트 수(paintListView가 정함, 폰 머리 줄 '노트 N'도 같은 값)
  // NOTE-탐색기 후속 ⑦: 선택 상태 코드는 자료실과 같은 공용 부품(select-mode.js). 한 겹(basket-note-select)을 열어 폰 뒤로가기가 선택 모드를 끈다.
  const pick = createSelectMode({layer:'basket-note-select', onBack:() => renderList()});
  // NOTE-보기3가지: 지금 보기. 처음은 서버에 기억한 값(없으면 폴더). 이번 접속에서 고른 뒤에는 늦게 온 서버 값으로 덮지 않는다.
  const VIEWS = ['folder', 'list', 'board'];
  // NOTE-읽생기아이디어: [태그]·[메모]는 모아 보기라 서버에 기억하지 않는다(다음에 열면 기억한 세 보기 중 하나). 폰 밀기·전환 단추는 여섯 개 모두.
  // NOTE-달력보기: [달력]도 같다 — 서버 칸 note_view가 받는 값은 폴더·목록·포스트잇 셋뿐이라(DB 검사) 기억하지 않고, 기기에도 저장하지 않는다.
  // NOTE-밑줄탭(2026-11-30 사용자 "밑줄도 메모처럼 따로 탭을 만들어 주는 게 어때요?"): [밑줄]도 모아 보기라 같다(기억하지 않음). 차례 폴더·목록·보드·태그·메모·밑줄·달력.
  const ALL_VIEWS = [...VIEWS, 'tag', 'comment', 'highlight', 'calendar'];
  const savedView = () => { const v = viewPrefs.get('note_view'); return VIEWS.includes(v) ? v : 'folder'; };
  let view = savedView(), viewChosen = false, board = null;
  // FOLDER-순서·색 ②: 노트 정렬 기준 changed(고친 날, 기본) | manual(내가 정한 순서). 서버 화면 설정 note_sort(기기 저장 없음).
  // NOR1(2026-12-10 사용자 "순서 바꾸고 싶은데"): 폴더마다 따로 기억한다 — 폴더 표 칸 note_sort(folderSortOf). 이 작업공간 값은 '폴더 없음'·이름 폴더와
  // 정렬을 아직 고르지 않은 폴더(칸이 비었을 때)의 기본값이다. 폴더 안에서 노트를 끌어 놓으면 그 폴더만 '내가 정한 순서'가 된다(reorderNote).
  const savedSort = () => { const v = viewPrefs.get('note_sort'); return isNoteSort(v) ? v : 'changed'; };
  let noteSort = savedSort();
  // ATT-이름고치기: 첨부 이름을 고치면 들고 있는 노트 값을 고치고, 열린 노트의 첨부 줄을 다시 그린다.
  window.addEventListener('kptu:file-renamed', e => {
    const d = e.detail; if (!d?.drive_file_id) return;
    let hit = false;
    for (const n of notes) if (applyRenamedNote(n, d)) hit = true;
    if (selected && !notes.includes(selected) && applyRenamedNote(selected, d)) hit = true;
    if (hit && selected) paintMeta();
  });
  window.addEventListener('kptu:view-prefs-ready', () => {
    const sort = savedSort(); if (sort !== noteSort) { noteSort = sort; if (loaded && !selected) renderList(); }
    else if (view === 'list' && loaded && !selected) renderList(); // ①-2: 서버에 기억한 [목록] 정렬(note_list_sort)이 늦게 와도 그 순서로
    if (viewChosen || view === savedView()) return; view = savedView(); if (loaded && !selected) renderList();
  });
  const scope = () => { const c = rt.context.read(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
  // NFT1(요청 4855번): 목록 읽기는 두 걸음이다. ① 폴더 목록 + 가벼운 노트 줄(글 없음) → 나무를 최종 모양으로 한 번에. ② 글(note-bodies.mjs)과 곁가지(메모·게시·종류 묶음 …)는 뒤에서.
  // loaded = ①까지 됨. 글이 꼭 있어야 하는 보기(찾기·보드·메모·밑줄·달력, 제목·글자 수 정렬)는 다 올 때까지 회색 빈 줄(viewReady) — 덜 받은 채 '없음'이라 하지 않는다.
  // 노트 열기·줄 메뉴는 그 노트 글(과 하위·상위 노트)이 있을 때만 하고, 없으면 그것부터 바로 받는다(canOpen·withBody).
  let rowIndex = null, rowIndexOf = null, rowIndexLife = null;
  const rowById = id => {
    if (rowIndexOf !== notes || rowIndexLife !== lifeNotes) { rowIndex = new Map([...lifeNotes.map(x => x.note), ...notes].map(n => [n.id, n])); rowIndexOf = notes; rowIndexLife = lifeNotes; }
    return rowIndex.get(id) || null;
  };
  // 요청 4954: 다른 앱 탭이 이미 받아 둔 글이 있으면 그것부터(tab-share.mjs) — 이 탭이 서버에서 받은 줄과 같은 판인 글만 쓰고, 나머지만 서버에 묻는다.
  const tabLink = window.BroadcastChannel ? import('./tab-share.mjs').then(m => m.tabShare()).catch(() => null) : null;
  void tabLink?.then(link => link?.serve('note-bodies', ids => { const got = loaded && !busy && !editing ? ids.map(rowById).filter(n => hasBody(n) && n.id !== selected?.id) : []; return got.length ? got.map(n => ({id:n.id, updated_at:n.updated_at, raw_text:n.raw_text, doc:n.doc ?? null})) : null; }));
  async function tabBodies(ids) {
    const given = tabLink && await (await tabLink)?.ask('note-bodies', ids), got = (Array.isArray(given) ? given : []).filter(b => ids.includes(b?.id) && typeof b.raw_text === 'string' && rowById(b.id)?.updated_at === b.updated_at);
    const have = new Set(got.map(b => b.id)), rest = ids.filter(id => !have.has(id));
    return rest.length ? [...got, ...await readNoteBodies(rest, rt)] : got;
  }
  const bodies = createNoteBodies({rowOf:rowById, owner:scope, readBodies:tabBodies, readRows:ids => freshRead(() => readNoteRows(ids, rt)),
    takeRow:row => { // 줄을 받은 뒤 다른 곳에서 바뀐 노트: 줄을 통째로 새것으로
      const put = n => (n.id === row.id ? mergeNote(n, row) : n);
      if (notes.some(n => n.id === row.id)) notes = notes.map(put); else lifeNotes = lifeNotes.map(x => ({...x, note:put(x.note)}));
      if (selected?.id === row.id && !editing) selected = rowById(row.id) || selected;
      for (const el of host.querySelectorAll(`[data-nx-note="${CSS.escape(row.id)}"]:not([data-nx-locked]):not([data-ni-busy]) .basket-title-text`)) el.setAttribute('data-nx-title-wait', ''); // 바로 뒤 fillTitles가 새 제목으로
    }, onBodies:() => fillTitles(), onDone:ok => bodiesDone(ok)});
  // 제목을 아직 모르는 줄: 제목이 글에서 나오거나(제목 칸이 빔), 직접 쓴 제목인지 글을 봐야 아는 것(AI 제목이 함께 있음).
  const titleKnown = note => hasBody(note) || !!String(note?.title || '').trim() !== !!String(note?.metadata?.ai_title || '').trim();
  const lineTitle = note => (titleKnown(note) ? noteLineTitle(note) : String(note?.metadata?.ai_title || '').trim() || '노트');
  // 기록 넣기 06(요청 요청 4980): 넣은 기록 칸에 줄 것 — 노트 목록·자기 id·잠금 판정·[원본 열기]. 새 기능이라 운영자 기능 키가 있는 작업공간에만(embed-read.js embedOn).
  // 원본 열기: 노트는 openLinked(뒤로 한 번 = 읽던 노트), 그 밖은 연결 줄과 같은 길(link-open.js openLinkTarget).
  const embedEdit = {id:null, opened:[], put:[], retry:[]};
  const embedKeyOf = m => `${m.kind}.${m.id}`;
  const embedCtx = (extra = null) => embedOn(rt) ? {selfId:() => selected?.id || '', notes:() => notes, hidden:note => pinLock.noteHidden(note), hasBody, titleOf:lineTitle,
    open:(kind, id, trigger) => { if (kind === 'note') void openLinked(id, {anchor:trigger}); else void window.KPTULinkOpen({type:kind, ref:id}, {kind:'note', trigger}); },
    restored:kind => { if (kind === 'note') window.dispatchEvent(new Event('kptu:basket-links-changed')); }, ...(extra || {})} : null;
  let rowDots = rowDotsShown({touchPath:true}); // 줄 끝 ⋯를 그리는 기기인가(renderListNow가 그릴 때마다 다시 묻는다)
  let waiting = false; // 지금 화면이 글·곁가지를 기다리는 회색 빈 줄인가
  // 곁가지 읽기: 이름마다 약속(sideRun)과 한 번이라도 받았는지(sideKnown). 실패해도 목록을 막지 않는다(그 칸만 전처럼 비어 있음).
  const sideKnown = new Set(); let sideRun = {};
  let linksKnown = false; const linkOne = new Map(); // 연결 전부를 아직 못 읽은 동안 먼저 읽은 노트(id → 약속)
  // 오른쪽 칸을 따로 그리는 자리: 'News에서' 두 줄(note-news-marks.js)·휴지통(note-trash.js). 폴더가 아니고 끌어 놓을 곳도 아니다.
  const isPaneAt = v => isNewsAt(v) || isTrashAt(v);
  host.innerHTML = `<div data-note-list><div class="note-list-head"><span class="nv-switch ds-seg" role="group" aria-label="노트 보기" data-nv-group="note"><button type="button" class="ds-seg-btn" data-note-view="folder" aria-pressed="true">폴더</button><button type="button" class="ds-seg-btn" data-note-view="list" aria-pressed="false">목록</button><button type="button" class="ds-seg-btn" data-note-view="tag" aria-pressed="false">태그</button></span><span class="nv-switch ds-seg" role="group" aria-label="밑줄·댓글 보기" data-nv-group="marks" hidden><button type="button" class="ds-seg-btn" data-note-view="highlight" aria-pressed="false">밑줄</button><button type="button" class="ds-seg-btn" data-note-view="comment" aria-pressed="false">댓글</button></span><button type="button" class="secondary nv-new ds-new" data-note-new aria-label="새 노트" aria-haspopup="dialog">+ 새 노트</button><span class="a11y-only" data-nx-count aria-live="polite"></span><div class="nl-ph" data-nl-ph hidden><span class="nl-ph-lead"><button type="button" class="row-act nl-ph-btn nl-ph-recent" data-nx-favorite-fold data-nl-ph-home="favorite" aria-expanded="false" aria-controls="noteRecentBox" hidden>즐겨찾기<span data-nl-ph-caret></span></button><button type="button" class="row-act nl-ph-btn nl-ph-recent" data-nx-recent-fold data-nl-ph-recent data-nl-ph-home="recent" aria-expanded="true" aria-controls="noteRecentBox" hidden>최근<span data-nl-ph-caret></span></button><span class="nl-ph-count" data-nl-ph-count aria-hidden="true" hidden>노트</span></span><span class="nl-ph-acts"><button type="button" class="row-act nl-ph-btn" data-nl-ph-folder aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu" hidden><span data-nl-ph-folder-label>폴더</span><span aria-hidden="true"> ▾</span></button><button type="button" class="row-act nl-ph-btn" data-nl-ph-filter aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu" hidden>거르기</button><button type="button" class="row-act nl-ph-btn" data-nl-ph-sort aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu" hidden><span data-nl-ph-sort-label>수정한 날 순</span><span aria-hidden="true"> ▾</span></button><button type="button" class="row-act nl-ph-btn" data-nl-ph-cols aria-label="보일 칸" aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu" hidden>칸</button><button type="button" class="row-act nl-ph-btn nl-ph-new" data-nx-new-top data-nl-ph-new hidden>+ 새 폴더</button></span></div></div><div class="nx-select-bar kptu-selbar" data-nx-select-bar role="toolbar" aria-label="선택한 노트" hidden>${NX_SEL_BAR}</div><nav class="fp-path nx-where" data-nx-where aria-label="지금 위치" hidden></nav><p class="note-folder-status" data-note-folder-status role="status" hidden></p><div data-note-list-status role="status"></div><button type="button" data-note-retry hidden>다시 시도</button><div class="nx-body" data-nx-body><div class="nx-tree" data-nx-tree data-reorder-list="tree" role="tree" aria-label="노트 폴더" hidden></div><div class="nx-pane"><div class="filter-chips nt-chips" data-nt-chips role="group" hidden></div><div class="nx-here" data-nx-here hidden></div><div class="nx-recent" id="noteRecentBox" data-nx-recent data-reorder-list="recent" role="group" aria-label="최근 노트" hidden></div><div class="nnm-found-head" data-nnm-head role="status" hidden></div><p class="summary-making" data-summary-making role="status" hidden></p><div data-note-rows id="noteRows" data-reorder-list="rows" class="nx-rows"></div><div class="nnm" data-nnm hidden></div><div class="nxt" data-nx-trash hidden></div></div></div><div class="nbw" data-note-board-wrap hidden><div class="nbw-body"><div class="nbb-side" data-nbb-side hidden></div><div class="nbw-main" data-nbw-main><div class="nbb" data-nbb role="toolbar" aria-label="보드"></div><div class="nb" data-note-board></div><p class="wait-empty" data-wait-empty data-nbw-none hidden>보드가 없어요. [+ 새 보드]로 만들어 보세요.</p></div></div></div></div><div data-note-detail hidden></div><div id="noteDocMenu" class="basket-more-menu note-pop-menu" role="group" aria-label="노트 메뉴" hidden></div><div class="basket-more-menu nl-prop-pop" data-nl-prop-pop role="group" aria-label="속성 수정" hidden><div class="note-props" data-nl-prop-box></div></div>`;
  // NQ1: [+ 새 노트] = 큰 쓰기 창. 새 노트는 지금 보던 폴더(addTarget)에 만들어진다 — 창의 [폴더 ▾]에서 바꿀 수 있다.
  // PC는 노트를 연 채로도 목록 옆에 이 단추가 보이므로, 열린 노트를 먼저 닫고(고치던 글이 있으면 공용 작은 확인창으로 물음) 연다.
  host.querySelector('[data-note-new]').addEventListener('click', async e => {
    const anchor = e.currentTarget;
    if (selected && !(await askClose(anchor))) return;
    void openNew();
  });
  const list = host.querySelector('[data-note-list]'), detail = host.querySelector('[data-note-detail]'), status = host.querySelector('[data-note-list-status]');
  // S70-54 UI-검색창하나로(사용자 11/25 21:29 "검색창 두개인데 걍 맨 위 검색창 활용하면 안되나"): 옛 목록 머리 [노트 검색 칸 | ⋯] 줄의 칸은 맨 위 칸이 겸한다
  // (치면 같은 query → renderList). V91-NM1: 맨 위 줄 ⋯ 단추는 없앴다 — 그 메뉴는 목록 빈 곳 우클릭·꾹 누르기(openBlankMenu).
  let findText = '';
  // 찾는 중의 왼쪽 나무(PC·폴드): 맞는 노트가 있는 폴더만 펼친 채. findShut = 찾는 동안 접은 폴더, findAt = 나무에서 누른 폴더(오른쪽을 그 폴더의 맞는 노트로 좁힘). 낱말이 바뀌면 처음으로.
  const findShut = new Set(); let findAt = null;
  // 이어서 치는 동안에는 글자마다 목록을 새로 그리지 않고, 손이 잠깐(0.12초) 멈추면 한 번 그린다 — 노트가 많아도 글자가 밀리지 않게. 지우기·Enter는 바로.
  let findTimer = 0;
  const drawFind = {wait() { clearTimeout(findTimer); findTimer = setTimeout(drawFind.now, 120); }, now() { if (!findTimer) return; clearTimeout(findTimer); findTimer = 0; renderList(); }};
  const freshFind = () => { findShut.clear(); findAt = null; };
  // 좁히기는 왼쪽 나무가 있는 [폴더] 보기에서만. 그 폴더가 없어졌으면(삭제·새로 읽기) 좁히지 않는다.
  const findFolder = () => findAt && view === 'folder' && wideList.matches && (findAt === OUTSIDE || folderById(findAt)) ? findAt : null;
  const inFindAt = n => { const id = findFolder(); return !id || (id === OUTSIDE ? isOutside(n) : inListFolder(n, id)); };
  const foundNotes = () => notes.filter(n => matches(n) && inFindAt(n));
  // 메뉴에서 다른 화면인 보기(노트 묶음 ↔ 밑줄·메모 ↔ 보드 ↔ 달력)로 옮기면 찾는 글자를 비운다. 폴더·목록·태그 사이는 그대로 이어진다.
  function dropFindFor(next) {
    const from = NV_GROUP_OF(view); if (!query || next === view || (from && from === NV_GROUP_OF(next))) return;
    query = ''; findText = ''; freshFind(); refreshScreenFind();
  }
  registerScreenFind('notes', {
    label: '노트에서 찾기',
    active: () => window.KPTURouter?.current === 'basket' && host.closest('#basketView')?.dataset.kind === 'note' && !host.hidden && !list.hidden,
    // S70-67 SEARCH-비슷한것찾기: 맞추기는 공용 판정(띄어쓰기 무시·오타·초성·앞부분, 비슷한 말), 맞은 정도 순, 제목에서 맞은 부분 굵게.
    marks: '#noteRows .basket-title-text, [data-nx-tree] .basket-title-text',
    value: () => (query ? findText : ''),
    apply: (raw, {again, submit} = {}) => {
      findText = String(raw ?? ''); const next = findText.trim().toLowerCase();
      if (next === query && !again) { if (submit) drawFind.now(); return; }
      if (next !== query) freshFind();
      query = next; if (again || submit || !next) { drawFind.wait(); drawFind.now(); } else drawFind.wait();
    },
  });
  // NOTE-News밑줄보관보기: [폴더] 보기 맨 아래 'News에서' 밑줄·보관한 글(News와 같은 서버 자료 그대로, 그리기 주인은 note-news-marks.js).
  // STAB-노트폴더끌기시험: 목록을 읽는 동안(marksRun = 그 읽기 번호) 'News에서' 수가 먼저 와도 다시 그리지 않는다 — refresh가 노트·폴더·메모와
  // 같이 기다렸다가 한 번만 그린다(줄이 그려진 뒤 늦게 와서 목록 전체를 두 번 더 갈아 끼우던 것, 막 누르거나 끌기 시작한 줄이 떨어져 나갔다).
  let marksRun = 0;
  // WP1: 저장한 글 줄이 있는 노트 묶음(주인 note-written-place.js). writtenDrawn = 지금 그려진 목록이 쓴 판 — 달라졌으면 수만이 아니라 줄까지 다시 그린다.
  const written = createWrittenPlace({savedOn:() => newsMarks.savedOn()});
  let writtenDrawn = 0;
  const writtenStale = () => written.version() !== writtenDrawn;
  // 나무에서는 그 줄의 수만(줄을 갈아 끼우지 않음). 직접 쓴 글 묶음이 바뀌었으면 줄까지 — 끄는 중이면 놓은 뒤에.
  function marksChanged() {
    if (!loaded || marksRun || selected && !(splitOpen() && writtenStale())) return;
    if (dragging && writtenStale()) { setTimeout(marksChanged, 300); return; }
    if (view === 'folder' && !isPaneAt(at) && !query && !writtenStale()) paintSideCounts(); else if (view === 'folder' || view === 'highlight') renderList();
  }
  const newsMarks = createNoteNewsMarks({head:host.querySelector('[data-nnm-head]'), box:host.querySelector('[data-nnm]'), written,
    onChange:() => marksChanged(),
    // 노트 › 밑줄 줄의 노트 밑줄: 그 노트를 열고 그 자리로(없으면 알림). 노트 글자는 '원문이 바뀌었어요' 판단에만 쓴다.
    openNote:(id, hlId) => { if (!loaded) return; if (!notes.some(n => n.id === id)) { notify('원문 노트를 찾을 수 없어요', {error:true, record:false}); return; } hlReveal = hlId || null; open(id); },
    noteOf:id => { const n = loaded ? notes.find(row => row.id === id) : null; return n ? {title:n.title, ...(hasBody(n) ? {raw_text:n.raw_text} : {})} : undefined; },
    openNoteMenu:(anchor, id, x) => { const n = notes.find(row => row.id === id); if (!n || !anchor) return false; if (busy || selected && (!splitOpen() || editing)) return true; if (x) window.KPTUContextMenu?.pinAt?.(anchor, x.x, x.y); openMenu(anchor, n, 'saved'); return true; },
    noteText:id => { if (!loaded) return undefined; const n = notes.find(row => row.id === id); return n ? (hasBody(n) ? String(n.raw_text || '') : undefined) : null; },
    noteHidden:id => pinLock.noteHidden(notes.find(row => row.id === id))});
  // S69-27 노트 휴지통: 수는 목록을 읽을 때 함께 읽고(refresh), 노트를 지운 뒤에 다시 읽는다. 되돌리면 목록을 다시 읽어 원래 폴더에 다시 보인다.
  // 끄는 중에는 다시 그리지 않는다(잡은 줄이 떨어져 나가지 않게 — 놓은 뒤 옮기기가 어차피 다시 그린다).
  const trashRepaint = () => { if (loaded && view === 'folder' && !dragging) renderList(); };
  const noteTrash = createNoteTrash({box:host.querySelector('[data-nx-trash]'), esc, rt, scope:() => scope(), onChange:trashRepaint, onRestored:() => { void refresh(); }});
  const loadTrash = () => { void noteTrash.load().then(trashRepaint).catch(() => {}); };
  // 노트 읽기 본문의 밑줄(S62-17): 본문을 그린 뒤 이 노트의 밑줄을 노란 띠로 칠한다(칸 글자는 그대로, <mark>만 — text-highlights.js paintMarks).
  // hlReveal: 노트 › 밑줄에서 연 밑줄 — 칠해지면 그 자리로 한 번 옮기고, 노트 글이 바뀌어 자리를 못 찾으면 작은 알림 한 번(밑줄은 지우지 않음).
  let hlReveal = null;
  function noteMarksNow() {
    if (!selected || editing) return;
    const z = detail.querySelector('[data-basket-read-text]');
    if (!z || z.hidden || z.classList.contains('basket-read-empty')) return;
    paintMarks(z, sourceMarks('note', selected.id)); // S70-80: 밑줄 + 형광펜
    if (!hlReveal || !highlightById(hlReveal)) return;
    const wanted = hlReveal; hlReveal = null;
    void revealMark(z, wanted, {final:true}).then(r => { if (r === null && !hlReveal && selected) { hlReveal = wanted; noteMarksNow(); } }); // HL-밑줄위치로: 공용 이동(못 찾으면 같은 문장 → 그래도 없으면 맨 위 + 짧은 안내 한 번)
  }
  const hlSourceNow = () => (selected ? {type:'note', id:selected.id, title:selected.title || '제목 없음', media:'노트', date:selected.updated_at || selected.created_at || null, url:''} : null);
  bindSelectZone(detail, {zone:'[data-basket-read-text]', source:hlSourceNow, marks:markActions}); // S70-80: 형광펜 켬, V89-HL2: [밑줄 저장] 없앰·[메모]
  bindMarks(detail);
  onHighlights(() => noteMarksNow());
  // NOTE-목록에파일놓기(S61-16 ①): PC 파일을 오른쪽 목록(노트 줄 위·빈 자리·포스트잇 보기)에 놓으면 그 파일을 붙인 새 노트 창(⤢와 같은 창).
  // 노트 줄 위에 놓아도 그 노트에 붙이지 않고 새 노트다. 왼쪽 폴더 나무·보드 목록은 받지 않는다.
  // 끌기는 문서 전체에서 듣는다: 목록이 짧으면 그 아래 빈 자리는 노트 화면 바깥 칸이라, 목록 칸과 같은 열(가로 범위)이고 목록 위끝보다
  // 아래면 받는다. 저장 폴더는 [+ 새 노트]와 같은 addTarget()(지금 보던 폴더).
  // NOTE-파일로노트(사용자 결정 가 C): PDF·한글 파일 하나를 놓으면 [노트로 만들기]·[첨부만]을 묻는다(첨부만 = 전처럼 새 노트 창 + 첨부).
  async function dropped(files) {
    if (files.length !== 1 || !isDocFile(files[0])) { void openNew(files); return; }
    const anchor = host.querySelector('.nx-pane') || list;
    const pick = await askActions(anchor, {text:'이 파일을 노트로 만들까요?', note:'글·표·그림을 원문 그대로 옮기고, 긴 문서는 장마다 하위 노트로 나눠요.',
      actions:[{value:'attach', label:'첨부만', kind:'secondary'}, {value:'make', label:'노트로 만들기', kind:'primary'}]});
    if (pick === 'attach') { void openNew(files); return; }
    if (pick !== 'make') return;
    const fid = addTarget();
    try { await startDocNote({file:files[0], folder:fid ? {id:fid, name:folderName(fid)} : null, rt}); }
    catch (error) { notify(error?.message && /[가-힣]/.test(error.message) ? error.message : '파일로 노트를 만들지 못했어요. 다시 해 주세요.', {record:false, ms:5000}); }
  }
  bindNoteFileDrop({zone:document, onFiles:files => void dropped(files), target:e => {
    if (!host.isConnected || host.hidden || !host.offsetParent || list.hidden || selected || busy || bigWriter || bigWindowOpen()) return null;
    const t = e.target instanceof Element ? e.target : null;
    if (!t || t.closest('[data-nx-tree], [data-nbb-side], [data-nx-select-bar], #noteDocMenu, [data-note-detail], [role="dialog"], nav, header')) return null;
    const board = host.querySelector('[data-note-board-wrap]'), pane = board && !board.hidden ? board : host.querySelector('.nx-pane');
    if (!pane?.offsetParent) return null;
    if (list.contains(t)) {
      const tree = host.querySelector('[data-nx-tree]');
      if (tree && !tree.hidden && tree.offsetParent && e.clientX <= tree.getBoundingClientRect().right) return null;
      return e.clientY >= list.getBoundingClientRect().top ? pane : null;
    }
    // 목록 바깥(목록 아래 빈 자리): 목록 칸과 같은 열이고 목록 칸 위끝보다 아래일 때만.
    const r = pane.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top ? pane : null;
  }});

  // 연결선·글 상자만 바뀌면(늦게 온 읽기 답·더하기·고치기) 카드는 그대로 두고 선·글 상자만 다시 그린다 — 끄는 중인 카드가 끊기지 않게(S68-47).
  const boardLinks = createBoardLinks({rt, scope:() => scope(), toast:showToast, onChange:() => {
    if (!loaded || selected || view !== 'board') return;
    if (!board) { renderList(); return; }
    if (!boards.isNamed()) return;
    const key = boards.current(); board.relink({links:boardLinks.forBoard(key), texts:boardLinks.textsFor(key)});
  }});
  const boards = createNoteBoards({esc, rt, links:boardLinks, wide:window.matchMedia('(min-width:761px)'), bar:host.querySelector('[data-nbb]'), side:host.querySelector('[data-nbb-side]'),
    notes:{get:() => notes, set:fn => { notes = fn(notes); }, placed:searching => placed(searching), subs:list => (noteParentReady() ? subsFor(list, () => true, sortList) : null)}, folderOf:note => folderOf(note), folders:() => folders, matches:() => (query ? matches : null),
    rerender:() => { if (loaded && !selected && view === 'board') renderList(); }, toast:showToast, refresh:() => refresh(), scope:() => scope(),
    // UI-우클릭전수(2026-11-03): 포스트잇 왼쪽 노트 목록 우클릭 = 폴더·목록 보기와 같은 노트·폴더 메뉴(보드 메뉴 항목 포함).
    openNoteMenu:(anchor, id, x, y) => { const n = notes.find(row => row.id === id); if (busy || selected || !n) return; window.KPTUContextMenu?.pinAt?.(anchor, x, y); openMenu(anchor, n, 'list'); },
    openFolderMenu:(anchor, id, x, y) => { if (busy || selected) return; window.KPTUContextMenu?.pinAt?.(anchor, x, y); if (id) openMenu(anchor, null, 'folder', null, id); else openMenu(anchor, null, 'head'); },
    // S69 보드목록폴더놓기: 왼쪽 노트 목록의 노트를 폴더 줄에 놓으면 노트 목록 끌어 놓기와 같은 옮기기(moveItems: 저장·되돌리기 알림·목록 다시 그리기).
    moveToFolder:(id, folderId) => moveItems({notes:[id], folders:[]}, folderId),
    // S69-33: 왼쪽 목록 노트 누르기 = 붙이지 않음. 이미 붙은 노트는 판에서 그 카드로, 아니면 노트 열기(노트 줄 누르기와 같은 길).
    focusCard:id => !!board?.focusCard(id), centerPoint:() => board?.centerPoint() || null,
    openNote:id => { if (busy || !notes.some(n => n.id === id)) return; open(id); },
    // S70-32 ③: 보드 칸 메뉴 [PDF로 내보내기]·[HTML로 내보내기] — 보드 전체를 이 기기로 내려받기(서버 사본 없음).
    onExport:kind => { void exportThisBoard(kind); },
    // 보드 링크 공유(docs/design/board-share-security.md): 보드 칸 메뉴 [공유] — 사본은 서버가 짓고, 화면은 기한·고른 것·그려진 자리만 보낸다.
    onShare:anchor => { void shareThisBoard(anchor); },
    // 운영자 작업공간 전용(전체 기능 키 full_app): 기능 목록에 그 키가 있다고 확인된 때만 메뉴 줄을 만든다(모르면 만들지 않음). 막는 것은 서버다(403).
    canShare:() => { const got = featuresNow(rt); return Array.isArray(got) && got.includes('full_app'); },
    // S71-50 NOTE-보드배경색: 색을 바꾸면 판 바탕만 바꾼다(카드·선은 다시 그리지 않음).
    onBg:() => { if (board && boards.isNamed()) board.setBg(boards.bgOf(boards.current())); }});
  let sharing = false;
  async function shareThisBoard(anchor) {
    if (sharing || exporting || !board || !boards.isNamed()) return;
    sharing = true;
    try { const {openBoardShare} = await import('./note-board-share.js'); await openBoardShare({rt, boardId:boards.current(), name:boards.name(boards.current()), snapshot:() => board.exportSnapshot(), trigger:anchor, toast:showToast}); }
    catch (e) { showToast(e?.message || '공유 창을 열지 못했어요. 다시 눌러 주세요.'); }
    finally { sharing = false; }
  }
  let exporting = false;
  async function exportThisBoard(kind) {
    if (exporting || !board || !boards.isNamed()) return;
    exporting = true; showToast(kind === 'pdf' ? 'PDF를 만드는 중이에요…' : 'HTML을 만드는 중이에요…');
    try { const {exportBoard} = await import('./note-board-export.js'); showToast(await exportBoard(kind, {getSnapshot:() => board.exportSnapshot(), name:boards.name(boards.current())})); }
    catch (e) { showToast(e?.message || '내보내지 못했어요. 다시 눌러 주세요.'); }
    finally { exporting = false; }
  }
  const boardImages = createNoteBoardImages({rt, notes:{get:() => notes, set:fn => { notes = fn(notes); }}, boards, toast:showToast, notice:notify,
    rerender:() => { if (loaded && !selected && view === 'board') renderList(); }});
  // BOARD-파일바로: 사진 아닌 파일 — 창 없이 놓은 자리에 파일 칸(파일 하나뿐인 노트, 서버가 '보드에서 올린 파일' 폴더에 넣음).
  const boardFiles = createNoteBoardFiles({rt, notes:{get:() => notes, set:fn => { notes = fn(notes); }}, boards, board:() => board, toast:showToast, notice:notify,
    rerender:() => { if (loaded && !selected && view === 'board') renderList(); }});
  // [파일] 고르기 창: 이미 올린 파일 칸 노트(다시 올리지 않고 그 노트를 놓기만) · 맨 아래 [기기에서 업로드]. 공용 '자료실에서 선택' 창(library-move-picker.js)을 다시 쓴다.
  let boardFilePicker = null;
  async function openBoardFilePick(trigger, point) {
    if (busy || !trigger?.isConnected) return;
    const {createMovePicker} = await import('./library-move-picker.js');
    if (!trigger.isConnected) return;
    boardFilePicker ??= createMovePicker({esc, id:'nbFilePicker', label:'파일 넣기', findLabel:'파일 이름 찾기', foot:false, currentTag:'이 보드에 있음', folderIcons:false});
    const boardId = boards.current(); if (!boardId) return;
    const here = id => onBoard(notes.find(x => x.id === id), boardId);
    trigger.setAttribute('aria-expanded', 'true');
    boardFilePicker.open({anchor:trigger, place:'below', history:!matchMedia('(min-width:761px)').matches, multi:true, width:300,
      sections:{all:'올린 파일', found:'찾은 파일'},
      doneLabel:n => n ? `넣기 ${n}개` : '넣을 파일을 선택해 주세요',
      device:{label:'기기에서 업로드', run:() => board?.pickDeviceFiles(point)},
      rows:query => pickFileRows(notes, {query, onBoard:here, hidden:n => pinLock.noteHidden(n)}),
      onPickMany:ids => { if (boards.current() === boardId) boardFiles.place(ids, point); },
      onClosed:() => { if (trigger.isConnected) trigger.setAttribute('aria-expanded', 'false'); }});
  }
  // S69-94: 열린 노트의 메모 칸(memo-thread.js가 그 칸의 유일한 renderer). 메모 목록(memo-store.js)이 바뀌면 [메모] 보기만 다시 그린다.
  const noteComments = createMemoThread();
  const memoPanel = createNoteMemoPanel({detail, thread:noteComments, noteId:() => selected?.id});
  // [폴더] 보기는 '메모' 줄 수 때문에 — 목록을 읽는 중(marksRun)·끄는 중에는 다시 그리지 않는다(STAB-노트폴더끌기시험, refresh가 한 번 그린다).
  onMemos(() => { if (loaded && !selected && !marksRun && !dragging && view === 'comment') renderList(); });
  // MML1: 메모 줄 색 막대 = 그 메모가 달린 형광 줄 색 — 형광 줄이 바뀌면(색 바꾸기·지우기) [메모] 보기도 같은 규칙으로 다시 그린다.
  onHighlights(() => { if (loaded && !selected && !marksRun && !dragging && view === 'comment') renderList(); });
  onCounts(() => { if (loaded && !selected && !marksRun && !dragging && view === 'comment') renderList(); }); // 메모 줄 '연결 N'
  // UI-노트고정: pinned notes first, then by last change.
  const sorted = () => sortNotes(notes);
  // LINK 1-나(요청 4325): 조직·사업(그 자체)은 노트 머리 '놓인 곳' 줄(paintPlaces)에만 — 정보 줄에는 그 밖의 연결만(같은 것을 두 번 보이지 않음).
  const chips = note => links.filter(l => l.note_id === note.id && l.status === 'confirmed' && !(l.organization_id && l.organization?.name) && !(l.project_id && l.project?.name) && !(l.meeting_id && l.meeting) && !(l.document_id && l.document)).map(link => {
    const [kind, label] = chipKinds.find(([key]) => link[key + '_id']) || ['other', '연결'];
    const name = link[kind]?.name || link[kind]?.title || link[kind]?.series_name || '연결 대상 없음';
    return `<span class="basket-chip" data-chip-kind="${esc(kind)}"><span class="basket-chip-dot ui-color-dot" aria-hidden="true"></span><span class="a11y-only">${esc(label)}: </span>${esc(name)}</span>`;
  }).join('');
  // 검색은 제목·본문·태그(태그 칸, '#이름'으로도 찾힘)와 그 노트 메모까지.
  // 잠겨 가려진 노트는 찾기에 걸리지 않는다(내용으로 찾아지면 그 글자가 들어 있다는 것이 드러남).
  // S70-67: 공용 판정(screen-find.js findFor)으로 — 그리기마다 renderList 맨 앞에서 새로 받는다(noteFind). 비슷한 말로 맞은 노트는 기간(있으면) 안의 것만.
  let noteFind = null;
  const findNow = () => noteFind || (noteFind = findFor('notes', findText));
  const noteTexts = note => [note.title || '', note.raw_text || '', tagsOfNote(note).map(t => '#' + t).join(' '), memoText(memosNow(), 'note', note.id)];
  // 한 번 그릴 때 나무·개수·목록이 같은 노트를 여러 번 묻는다. 판정은 노트마다 한 번만 하고 그 그림 동안 다시 쓴다(renderListNow가 비움) — 글자를 칠 때 멈칫하지 않게.
  let noteHits = new Map();
  const hitNote = note => !pinLock.noteHidden(note) && !!findNow().hitAt(String(note.updated_at || '').slice(0, 10), ...noteTexts(note));
  const matches = note => { if (!query) return true; let hit = noteHits.get(note); if (hit === undefined) { hit = hitNote(note); noteHits.set(note, hit); } return hit; };
  // LIFE-L2: 서버에서 읽은 폴더·노트를 화면 자료로 넣는 길은 이 둘뿐 — 생활이 관리하는 것은 여기서 갈라 목록·나무·개수·고르기 어디에도 들어가지 않는다.
  // NOTE-새폴더바로: making = 이름을 정했고 서버 답을 기다리는 새 폴더 줄. 그사이 목록을 새로 읽어도 줄이 사라지지 않는다.
  let making = [];
  function takeFolders(list) { allFolders = list.filter(f => !f.making); making = making.filter(t => !allFolders.some(f => f.parent_id === t.parent_id && f.name === t.name && f.sort_order === t.sort_order)); folders = [...withoutLife(allFolders), ...making]; }
  function takeNotes(rows) { const s = foldersReady ? splitLife(rows, allFolders) : splitLife(rows); notes = s.notes; lifeNotes = s.life; }
  function openLife(id) { // 생활 노트면 그 화면으로(뒤로가기 한 번 = 이 노트 화면). 다른 화면에서 온 노트는 source-open.js openNote가 처음부터 생활로 보낸다.
    const hit = lifeNotes.find(x => x.note.id === id); if (!hit) return false;
    requestLifeOpen(id, rt); void openOnScreen(lifeViewOf(hit.kind)); return true;
  }
  // 돌아보기 노트를 누르면 보고서 화면(뒤로가기 한 번 = 이 목록). 보고서의 [노트로 보기]로 온 때만 노트 그대로 연다.
  function openReportOf(id) {
    const note = notes.find(n => n.id === id); if (!note || !fullApp(rt) || keepsPlain(id, rt) || !isReviewReport(note)) return false;
    void openReview(note.metadata.review.kind, note.metadata.review.from, rt); return true;
  }
  // 찾는 중 맞은 생활 노트(옷): 노트 줄들 뒤에 '생활' 표시 줄로. 누르면 생활 화면이 그 한 벌을 연다(노트에서 열거나 고르지 않음).
  const lifeFoundRows = () => lifeNotes.map(x => x.note).filter(matches);
  const lifeTag = n => { const kind = lifeNotes.find(x => x.note.id === n.id)?.kind; return kind === 'plants' && isPast(n, effectiveProps(noteFolderId(n, allFolders), allFolders)) ? PAST : kind === 'wardrobe' && isPastCloth(n, allFolders) ? PAST_CLOTH : '생활'; };
  const folderOf = note => foldersReady ? noteFolderId(note, folders) : noteFolderIdLegacy(note, folders);
  // NOTE-하위노트: 폴더 목록·나무에는 하위 노트를 상위 노트 안에서만 보인다(찾는 중에는 모두 — 하위 노트도 찾아진다). 다른 보기(목록·태그·달력·보드)는 모든 노트.
  const listed = () => (query || !noteParentReady() ? notes : listedNotes(notes));
  // WP1(기준표): 저장한 글에 직접 쓴 글(저장한 글 줄이 있는 노트)인데 폴더가 없으면 '폴더 없음'이 아니라 '저장한 글'에만. 폴더별로 놓는 목록·개수는 모두 placed()·isOutside()·inPlace()를 쓴다.
  // '최근'·찾기·[목록]·[태그]·[달력]은 listed()·notes 그대로(글을 못 찾게 하지 않는다).
  const savedOnly = n => written.has(n.id) && folderOf(n) === null;
  const isOutside = n => folderOf(n) === null && !written.has(n.id);
  const inPlace = (n, folderId) => folderOf(n) === folderId && !(folderId === null && written.has(n.id));
  const placed = (searching = !!query) => folderNotes(notes, {searching, savedOnly, parents:noteParentReady()});
  const outsideNameOf = list => (list.length && list.every(savedOnly) ? NEWS_NAMES[NEWS_SAVED] : OUTSIDE_NAME); // 폴더 밖 노트가 있는 자리 이름
  // NTK1: 한 폴더 줄(treeRows root = 그 폴더)을 종류 묶음으로. 사업 보고 노트가 없는 폴더·'내가 정한 순서' 폴더·찾는 중은 그대로.
  const reportGrouped = (rows, root) => (reportReady && root && root !== OUTSIDE && !isPaneAt(root) && !folderManual(root)
    ? groupReportRows(rows, {root, notes, meetings:reportMeetings, closed:rgClosedOf(root)}) : rows);
  // NTR1 노트 나무(docs/design/note-tree-records.md 1-1): 폴더 보기 나무·목록에서 하위 노트가 있는 노트는 ▸(누르면 그 자리에서 하위 노트를 한 칸 들여 펼침).
  // 펼침은 폴더 펼침과 같은 묶음(왼쪽 나무·폰 = openSet, PC 오른쪽 칸 = paneOpen)이라 서버 보기 설정(view_prefs.note_open)에 함께 남는다.
  // 한 목록에 ▸가 하나라도 있으면 그 목록의 노트 줄 모두 꺾쇠 자리(빈 자리 포함)를 잡아 제목 줄이 맞는다(그리는 한 번에 정함 — 나중에 밀리지 않음).
  const noteSubs = set => (noteParentReady() && !query ? subsFor(notes, id => set.has(id), sortList) : null);
  const slotted = rows => (rows.some(r => r.hasSubs) ? rows.map(r => (r.type === 'note' ? {...r, slot:true} : r)) : rows);
  const folderById = id => folders.find(f => f.id === id) || null;
  const folderName = id => folderById(id)?.name || null;
  // NOTE-최근5개: 폴더가 하나라도 있으면 첫 화면 맨 위에 '최근'(폰: 폴더 목록 위 5줄, PC: 왼쪽 나무 맨 위 항목 = 처음 여는 곳).
  // 폴더가 없으면 노트가 이미 한 목록이라 따로 두지 않는다. 들어간 폴더 id는 at이 폴더일 때만(folderAt).
  // NOTE-즐겨찾기: 첫 화면(at null)에 보일 것은 home.now() = 즐겨찾기 | 최근(폴더도 즐겨찾기도 없으면 null = 노트 한 목록). 정하는 곳은 note-favorites.js 하나.
  const home = createNoteHome({notes:() => notes, hasFolders:() => folders.length > 0, loaded:() => loaded});
  const homeRowsAll = () => home.now() === FAVORITE ? favoriteRows({folders, notes, folderOf}) : recentRows({folders, notes:listed(), folderOf, count:Infinity});
  const folderAt = () => at && at !== OUTSIDE && folderById(at) ? at : null;
  // S51-18: 폴더 나무 | 목록 두 칸은 공용 판정(600px~ = 펼친 폴드·PC). 앱 틀(위 줄 제목·하단바)의 761px은 따로(toplineWide).
  const wideList = window.matchMedia(SPLIT_QUERY);
  // 찾는 중이면 맞은 정도 순(같으면 원래 순서), 아니면 고른 정렬.
  // (줄을 빼지는 않는다 — 걸러 내기는 matches 몫, 찾는 중에도 나무에 쓰이는 목록이 있다.)
  const byScore = list => { const f = findNow(), score = new Map(list.map(n => [n, f.best(...noteTexts(n))?.score ?? -1])); return [...list].sort((a, b) => score.get(b) - score.get(a)); };
  // NOR1: 한 번에 받는 목록은 한 폴더(또는 한 노트의 하위 노트) 것이라 첫 노트의 폴더 정렬을 따른다.
  const sortList = list => (query ? byScore(sortNotes(list)) : folderManual(list.length ? folderOf(list[0]) : null) ? sortNotesManual(list, notePinnedAt) : sortNotes(list));
  const isPicked = key => !!pick.has(key);
  // UI-폴더목록한모양(S69-90, 사용자 11/25 "모든 폴더 쓰는 ui를 통일"): 고른 줄은 [파일]처럼 바탕 + 왼쪽 세로줄만(줄 앞 체크칸 없음).
  // 고르기 중 줄 어디를 눌러도 고르기·풀기(S10), 화면 읽기는 줄 단추의 aria-pressed로 안다.
  // FOLDER-나무새기준(S51-12): 폴더 줄은 공용 줄(folder-tree-ui.mjs) — 폰 나무·PC 왼쪽 나무·그 폴더만 보기가 같은 모양
  // (맨 위 단계만 구분선·굵은 이름, 하위는 들여쓰기, 이름 + 회색 개수, 오른쪽 ⋯, 펼침은 폴더 그림 열린/닫힌 모양).
  function folderRowHtml(r, {tree = false} = {}) {
    const key = 'f:' + r.id, current = tree && (query ? findFolder() : at) === r.id;
    // S51-25 FOLDER-PC나무: PC 왼쪽 나무는 줄 = 그 폴더 열기 + 펼침, 아이콘만 = 접기·펼치기(오른쪽은 그대로).
    // S69-27: PC 나무에도 폴더 바로 아래 노트가 보이므로(폰 나무와 같은 treeRows) 하위 폴더나 노트가 있으면 펼칠 것이 있다.
    // UI-폴더이름펼치기(11/24): 폰 그 자리 펼침은 빈 폴더도 펼친 표시(안에 '빈 폴더' 한 줄 — note-tree.mjs treeRows emptyRows).
    const pcTree = tree && !pick.active, kids = r.hasContent !== false || (!pcTree && !!r.open);
    return ftFolderRowHtml({name:r.name, count:r.count, countLabel:`노트 ${r.count}개`, depth:r.depth || 0, open:pcTree ? !!r.open : r.open || current, hasContent:kids,
      toggle:pcTree ? {attrs:{'data-nx-tog':r.id}, label:`${r.name} ${r.open && kids ? '접기' : '펼치기'}`} : null,
      color:r.color, current, picked:isPicked(key), tree, className:'nx-folder', tag:pinLock.folderLocked(r.id) && pinLock.notesHidden() ? LOCKED : isWorkFolder(folderById(r.id)) ? WORK_TAG : '', // WORKNOTE PR-2: 업무 자료 거울 폴더는 흐린 '업무 자료' 표시
      rowAttrs:{'data-nx-folder':r.id, 'data-reorder-id':key, ...(folderById(r.id)?.making ? {inert:'', 'aria-busy':'true'} : {})}, mainAttrs:{'data-nx-open':r.id, 'aria-pressed':pick.active ? String(isPicked(key)) : undefined},
      // 요청 3979(PCM5 노트 줄, C11): 폴더 줄 ⋯도 판정 한 곳(rowDotsShown) — 넓은 화면은 ⋯ 없이 줄 우클릭·Shift+F10, 손가락은 꾹 눌러 고른 뒤 막대 [메뉴].
      more:{attrs:{'data-nx-folder-more':r.id, 'aria-controls':'noteDocMenu'}, label:`${r.name} 폴더 메뉴`, className:'nx-more', rightClick:true, touchPath:true}});
  }
  // '폴더 없음'(17:45 ④, 옛 '폴더 밖'): 나무·폴더 목록 맨 아래, 바로 밑에 [+ 새 폴더](폴더 표가 있을 때).
  const outsideHere = () => at === OUTSIDE || (at === null && !home.now());
  const outsideRowHtml = (r, {tree = false} = {}) => ftFolderRowHtml({name:OUTSIDE_NAME, count:r.count, countLabel:`노트 ${r.count}개`, depth:0, open:!!r.open, hasContent:r.count > 0,
    current:tree && (query ? findFolder() === OUTSIDE : outsideHere()), tree, className:'nx-outside', icon:treeIconHtml('outside', {className:'ft-ico'}),
    rowAttrs:{'data-nx-outside':true, 'data-reorder-id':'o'}, mainAttrs:{'data-nx-open':OUTSIDE},
    // UI-폴더줄크기(S69-99): 폰 첫 화면 '폴더 없음'도 ⋯ 첫 줄 [이 폴더로 들어가기](전의 두 손가락 벌리기 대신). PC 나무는 줄 누르기가 그 칸이라 ⋯ 없음.
    // 요청 3979: 마우스 기기는 ⋯ 없이 우클릭(아래 '폴더 없음' 우클릭 길). 고를 수 없는 줄이라 손가락 넓은 화면은 ⋯ 그대로(C11 touchPath 없음).
    more:tree ? null : {attrs:{'data-nx-folder-more':OUTSIDE, 'aria-controls':'noteDocMenu'}, label:`${OUTSIDE_NAME} 메뉴`, className:'nx-more', rightClick:true}});
  // 펼친 폴더 안 노트가 FT_PREVIEW개를 넘으면 'n개 더 보기'(누르면 그 폴더 노트 다). 폴더마다 이번 접속 메모리(moreSet)만.
  const moreRowHtml = r => ftMoreRowHtml({rest:r.rest, depth:r.depth, attrs:{'data-nx-more':r.id, 'data-ft-parent':r.id}});
  const newFolderRowHtml = () => canEditFolders() && !pick.active ? '<button type="button" class="nx-new-folder" data-nx-new-top>+ 새 폴더</button>' : '';
  // 끌기(순서·넣기)는 폴더 보기에서만, 찾는 중이 아닐 때(PC 마우스·폰 꾹 누르기 모두).
  // S69-27: 두 칸에서 노트를 읽는 중에도 왼쪽 나무 끌기는 된다(고치는 중에는 안 됨).
  const canReorder = () => view === 'folder' && foldersReady && !query && (!selected || (splitOpen() && !editing));
  // ② one line: title (own → AI title → first line) + 📎 when files + date. No preview, no link chips.
  // NTR1 노트 나무: 노트 줄 앞 꺾쇠(▸ 접힘 · ⌄ 펼침, 폴더 나무 꺾쇠 .ft-tog와 같은 모양). 하위 노트가 없는 줄은 같은 폭 빈 자리.
  // 누르면 그 자리에서 펼치기·접기만(줄 이름 누르기 = 노트 열기는 그대로). 어느 펼침 묶음인지(data-nx-sub-in): PC 오른쪽 칸 = pane, 그 밖 = tree.
  function subTogHtml(r, name) {
    const has = !!r.hasSubs && !pinLock.noteHidden(r.note), open = has && !!r.open;
    return ftTogHtml({has, open, className:'nx-sub-tog', attrs:has ? {'data-nx-sub-tog':r.note.id, 'data-nx-sub-in':r.pane ? 'pane' : 'tree'} : {}, label:`${name} 하위 노트 ${r.subCount}개 ${open ? '접기' : '펼치기'}`});
  }
  // NOTE-파일로노트: 만드는 중 표시(작은 글 + 가는 막대). 값이 오면 그 자리만 고친다(paintDocProg) — 줄을 다시 그리지 않는다.
  const docProgHtml = id => { const p = docNoteProgress(id), v = progressValue(p); return `<span class="dn-prog" data-dn-prog="${esc(id)}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-label="노트로 만드는 중"><span class="dn-prog-t">${esc(progressText(p) || '만드는 중')}</span><i><b style="--dn-v:${v}%"></b></i></span>`; };
  // NTK1: 두 종류에 걸친 보고는 줄 제목 뒤 작은 회색 태그('· 교섭·협의'). 태그로는 묶음을 바꾸지 않는다.
  const rgAlsoHtml = info => { const text = reportAlsoText(info.meeting); return text ? `<span class="nx-rg-also"><span class="a11y-only">함께 걸친 종류: </span>· ${esc(text)}</span>` : ''; };
  function noteRowHtml(r) {
    // NOTE-주소로 가져오기: 가져오는 중인 노트 줄은 제목 자리에 '○○에서 가져오는 중…'(이번 접속에서 읽는 동안만. 저장된 제목은 그대로다).
    const note = r.note, hidden = pinLock.noteHidden(note), importing = !hidden && isImporting(note.id), waitTitle = !hidden && !importing && !titleKnown(note), title = hidden ? LOCKED : importing ? busyTitle(noteSource(note)) : lineTitle(note), name = [...title].slice(0, 40).join(''), key = 'n:' + note.id;
    // S69-27 PC·폴드 왼쪽 나무 안 노트 줄(side): 좁은 칸이라 제목(+ 고정·첨부 표시)만, 태그·폴더·날짜는 오른쪽 노트 안에서 본다. 지금 연 노트는 표시.
    const side = !!r.side, now = side && selected?.id === note.id, making = !hidden && isMakingDocNote(note.id);
    return `<div class="basket-row-item note-row-item nx-row nx-note${r.tree ? ' ft-item' : ''}${side ? ' nx-side' : ''}${r.cols ? ' nl-cols' : ''}${now ? ' nx-current' : ''}${isPicked(key) ? ' nx-picked' : ''}"${importing ? ' data-ni-busy' : ''} data-nx-note="${esc(note.id)}"${hidden ? ' data-nx-locked' : ''} data-reorder-id="n:${esc(note.id)}"${r.recent ? ' data-nx-recent-row' : ''}${r.tree && r.parent !== undefined ? ` data-ft-parent="${esc(r.parent ?? '')}"` : ''}${side ? ' role="treeitem"' : ''} style="--nx-indent:${r.indent};--ft-depth:${r.indent}">${r.slot ? subTogHtml(r, name) : ''}${rowDots ? `<button type="button" class="basket-row-more" data-note-row-more="${esc(note.id)}" aria-label="${esc(name)} 메뉴" aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu">${MORE_ICON}</button>` : ''}<button type="button" class="basket-row note-row" data-note-row="${esc(note.id)}"${now ? ' aria-current="true"' : ''}${side ? ` title="${esc([...title].slice(0, 80).join(''))}"` : ''}${pick.active ? ` aria-pressed="${isPicked(key)}"` : ''}><b class="basket-title">${notePinnedAt(note) && !hidden ? `<span class="note-pin" data-note-pinned>${PIN_ICON}<span class="a11y-only">고정됨: </span></span>` : ''}${hidden ? '' : favoriteMarkHtml(note)}<span class="basket-title-text"${waitTitle ? ' data-nx-title-wait' : ''}>${waitTitle ? '' : esc([...title].slice(0, 80).join(''))}</span>${r.rinfo && !hidden ? rgAlsoHtml(r.rinfo) : ''}</b>${r.cols ? listCellsHtml(r, note, hidden, importing, r.cols) : `${hidden || importing || side ? '' : rowTagsHtml(note)}${r.path && !side ? `<span class="row-tail nx-path"${r.fc ? ` data-fc="${r.fc}"` : r.tone ? ` data-tone="${r.tone}"` : ''}${r.recent ? ' data-nx-recent-folder' : ''}>${r.recent ? '<span class="a11y-only">폴더: </span>' : ''}${esc(r.path)}</span>` : ''}${note.attachments?.length && !hidden ? `<span class="nx-clip" aria-label="첨부 ${note.attachments.length}개">${iconSvg('clip', {size: 12})}</span>` : ''}${side ? '' : making ? docProgHtml(note.id) : `<time datetime="${esc(note.updated_at || '')}" title="수정한 날 ${esc(day(note.updated_at))}">${esc(noteLineDate(note.updated_at))}</time>`}`}</button></div>`;
  }
  // S70-35 NOTE-목록표머리 ①(docs/design/note-list-columns.md): [목록] 보기 줄은 칸마다 자리가 늘 있는 칸(폴더 | 태그 | 수정일 | 첨부) — 빈 값도 빈칸으로 둬서
  // 줄마다 날짜가 세로로 한 줄에 선다. PC·펼친 폴드(600~)는 머리 줄과 같은 그리드, 폰은 제목 한 줄 + 아래 작은 줄(CSS). 폴더 칸은 끝 폴더 이름, 마우스를 올리면 전체 경로.
  // ② '보일 칸'(결정 ⑦가): 켠 칸만 그린다. 칸 차례는 고정(결정 ⑤가) — NOTE_COLS 차례. 제목은 늘 켜짐. 서버 view_prefs.note_cols(없으면 기본 넷).
  const LIST_COLS_DEFAULT = Object.freeze(['folder', 'tags', 'day', 'clip']);
  const LIST_COL_NAMES = {title:'제목', folder:'폴더', tags:'태그', day:'수정일', made:'노트 날짜', clip:'첨부', memo:'댓글', chars:'글자 수', pub:'공유'};
  const LIST_COL_WIDTH = {folder:120, tags:140, day:64, made:72, clip:48, memo:44, chars:64, pub:52};
  const listCols = () => { const v = viewPrefs.getNoteCols?.(); return Array.isArray(v) ? NOTE_COLS.filter(k => v.includes(k)) : [...LIST_COLS_DEFAULT]; };
  const sameCols = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);
  function setListCols(next) {
    const cols = NOTE_COLS.filter(k => next.includes(k));
    viewPrefs.setNoteCols(sameCols(cols, LIST_COLS_DEFAULT) ? null : cols); renderList();
  }
  // 메모 수(노트마다): 그릴 때 한 번 센다. 잠긴 노트는 세지 않는다(빈칸).
  const memoCounts = () => { const out = new Map(); for (const m of memosNow()) if (m.target_type === 'note') out.set(m.target_id, (out.get(m.target_id) || 0) + 1); return out; };
  let paintMemos = null;
  const memoCountOf = (note, counts = paintMemos || memoCounts()) => counts.get(note.id) || 0;
  function listCellsHtml(r, note, hidden, importing, cols = listCols()) {
    const cell = key => {
      if (key === 'folder') {
        const fid = r.path ? folderOf(note) : null, full = fid ? folderPath(folders, fid).map(f => f.name).join(' › ') : '';
        return r.path ? `<span class="row-tail nx-path"${r.fc ? ` data-fc="${r.fc}"` : r.tone ? ` data-tone="${r.tone}"` : ''}${r.recent ? ' data-nx-recent-folder' : ''} title="${esc(full || r.path)}">${esc(r.path)}</span>` : '';
      }
      if (key === 'tags') return hidden || importing ? '' : listTagsHtml(note);
      if (key === 'clip') return note.attachments?.length && !hidden ? `<span class="nx-clip" aria-label="첨부 ${note.attachments.length}개">${iconSvg('clip', {size: 12})}<span class="nl-num" aria-hidden="true">${note.attachments.length}</span></span>` : '';
      if (hidden) return ''; // 잠긴 노트: 폴더·태그·날짜 밖 칸(메모·글자 수·공유)은 빈칸(지금 규칙 그대로 — 내용에서 나오는 값은 보이지 않는다)
      if (key === 'memo') { const n = memoCountOf(note); return n ? `<span aria-label="댓글 ${n}개">${n}</span>` : ''; }
      if (key === 'chars') return bodyAt(note) === null ? '' : `<span aria-label="글자 ${[...String(note.raw_text || '')].length}자">${[...String(note.raw_text || '')].length.toLocaleString('ko-KR')}</span>`; // 글이 안 온 줄은 0자가 아니라 빈칸
      if (key === 'pub') return notePub.isOn(note.id) ? '<span class="nl-pub">게시 중</span>' : '';
      return '';
    };
    return cols.map(key => propColId(key) ? propCellHtml(key, note, hidden)
      : key === 'day' && !hidden && isMakingDocNote(note.id) ? `<span class="nl-c nl-day" data-nl-cell="day">${docProgHtml(note.id)}</span>` : key === 'day' || key === 'made'
      ? (at => `<time class="nl-c nl-${key}" data-nl-cell="${key}" datetime="${esc(at || '')}" title="${key === 'day' ? `수정한 날 ${esc(day(at))}` : `노트 날짜 ${esc(dayOnly(at))}`}">${esc(noteLineDate(at))}</time>`)(key === 'day' ? note.updated_at : noteDayAt(note))
      : `<span class="nl-c nl-${key}" data-nl-cell="${key}">${cell(key)}</span>`).join('');
  }
  // NTP-표: 속성 칸 하나(값 글자는 note-props-model formatValue 한 곳). 고르기·상태는 작은 색 꼬리표(폴더 색과 같은 톤다운 묶음), 숫자는 오른쪽 맞춤.
  // 잠긴 노트는 빈칸(내용에서 나오는 값은 보이지 않는다 — 다른 칸과 같은 규칙). data-np-cell = 칸 안 고치기 자리(줄 단추 안이지만 누르기를 먼저 받는다).
  function propCellHtml(key, note, hidden) {
    const prop = listPropOf(key); if (!prop) return `<span class="nl-c nl-prop" data-nl-cell="${esc(key)}"></span>`;
    const value = hidden ? null : note.props?.[prop.id] ?? null, text = hidden ? '' : formatValue(prop, value), opt = (prop.type === 'select' || prop.type === 'status') && !hidden ? optionOf(prop, value) : null;
    // PLT-틀: 나이 표시 날짜 칸은 '12.18 (목) 1년 3개월'(나이는 흐린 글, 오늘 기준 — 저장하지 않음).
    const age = hidden ? '' : propAge(prop, value, seoulToday()), full = text + (age ? ' · ' + age : '');
    const inner = opt ? `<span class="np-tag nl-prop-tag"${opt.color ? ` data-fc="${opt.color}"` : ''}>${esc(opt.name)}</span>` : esc(text) + (age ? `<span class="nl-prop-age">${esc(age)}</span>` : '');
    return `<span class="nl-c nl-prop nl-prop-${prop.type}" data-nl-cell="${esc(key)}"${hidden ? '' : ` data-np-cell="${esc(prop.id)}" title="${esc(prop.name)}${full ? ': ' + esc(full) : ''}"`}>${inner}</span>`;
  }
  // 머리 줄(PC·펼친 폴드만, 폰은 CSS가 숨김). 칸 오른쪽 금을 끌면 그 칸 너비(공용 col-resize.js, 서버 view_prefs.col_widths.notes, 화면 종류별). 마지막 칸은 금 없음.
  const LIST_COL_VARS = Object.fromEntries(['title', ...NOTE_COLS].map(k => [k, `--nl-w-${k}`]));
  // FIX-노트폴드목록: 칸 정의는 여기 한 곳(머리 줄·노트 줄이 같은 --nl-grid). 제목 칸은 최소 --ds-col-title-min을 늘 갖고 남는 폭을 받는다.
  // 글이 잘려도 되는 칸(폴더·태그)은 좁은 목록 칸(폴드 펼침 두 칸)에서 저장한 폭·기본 폭보다 LIST_COL_SHRINK까지 줄어든다(그리드가 제목 최소 폭부터 채움).
  // 숫자 칸(수정일·첨부 등)은 머리 글자가 들어가는 제 폭 그대로. 칸 합이 그래도 넓으면 줄이 넘칠 뿐 제목이 0으로 사라지지 않는다.
  // 48px = 글 4자(화면 폭 검사 width-audit의 '좁은 칸' 기준 — 12px 글 4자). 제목 칸 상한은 이 최소 폭과 숫자 칸 제 폭을 남긴 곳(NOTECOLS 시험이 지킴).
  const LIST_COL_SHRINK = {folder:48, tags:48};
  // NTP-표: 속성 칸 기본 폭은 종류마다 정한 폭(propColWidth — PLT-틀: 나이 표시 날짜는 조금 넓게). 칸 경계를 끌면 그 폴더의 table_view.widths에 화면 종류별로 저장(설계 3-1) — 변수 --nl-w-<속성 id>.
  const propColVar = k => `--nl-w-${propColId(k)}`;
  const colWidthOf = k => { const prop = propColId(k) ? listPropOf(k) : null; return prop ? `var(${propColVar(k)},${propColWidth(prop)}px)` : `var(--nl-w-${k},${LIST_COL_WIDTH[k]}px)`; };
  // 너비 저장 자리: 공통 칸은 지금처럼 view_prefs.col_widths.notes, 속성 칸은 고른 폴더의 table_view.widths(폴더마다 칸이 다르다).
  const listColVars = () => ({...LIST_COL_VARS, ...Object.fromEntries(listProps().map(p => [propColKey(p.id), propColVar(propColKey(p.id))]))});
  const listColStore = {
    get: () => ({...(viewPrefs.getCols('notes') || {}), ...tableWidths(listTable())}),
    save: (key, device, w) => {
      if (!propColId(key)) { viewPrefs.setCols('notes', withCol(viewPrefs.getCols('notes'), key, device, w)); return; }
      if (!listFolderNow()) return;
      // 저장은 목록을 다시 그린다(saveListTable) — 키보드로 조절하던 금의 초점을 새로 그린 같은 금으로 옮겨 이어서 누를 수 있게.
      const grip = document.activeElement?.closest?.('[data-col-grip]'), box = grip?.closest('[data-note-rows]');
      void saveListTable({widths:withTableWidth(listTable(), key, device, w)});
      if (grip?.dataset.colGrip === key && box) box.querySelector(`[data-col-grip="${CSS.escape(key)}"]`)?.focus({preventScroll:true});
    },
  };
  const listColTrack = k => { const w = colWidthOf(k); return LIST_COL_SHRINK[k] ? `minmax(min(${LIST_COL_SHRINK[k]}px,${w}),${w})` : w; };
  // NOTE-제목칸폭: 사용자가 정한 제목 폭(--nl-w-title)은 minmax의 '상한'이 아니라 그 폭 그대로다(상한이면 폴더·태그 칸과 남는 자리를 나눠 가져 정한 폭까지 못 자란다).
  // 제목 칸은 오른쪽 칸들이 줄어들 수 있는 최소 폭(+칸 틈)을 남긴 자리까지만 자란다(그 이상은 화면 폭 상한 — 머리 줄 틀 고정을 지키려 가로로 넘기지 않는다). 정한 폭이 없으면 지금처럼 남는 폭 전부(minmax(최소, 1fr)).
  const listTitleTrack = cols => { const rest = cols.map(k => LIST_COL_SHRINK[k] ? `min(${LIST_COL_SHRINK[k]}px,${colWidthOf(k)})` : colWidthOf(k)).concat(`${cols.length * 8}px`).join(' + ');
    return `minmax(max(40px,min(var(--nl-w-title,var(--ds-col-title-min)),calc(100% - (${rest})))),var(--nl-w-title,1fr))`; };
  const listGrid = cols => [listTitleTrack(cols), ...cols.map(listColTrack)].join(' ');
  // ①-2: 머리 칸 = 공용 head-sort.mjs headCellHtml(누르면 그 칸 정렬, 다시 누르면 반대, ▲/▼·aria-sort). 태그·공유 칸은 정렬하지 않는다. 너비 손잡이는 버튼 밖이라 끌어도 정렬되지 않는다.
  const LIST_HEAD_SORT = {title:'title', folder:'folder', day:'changed', made:'created', clip:'clip', memo:'memo', chars:'chars'};
  // NOTE-목록머리겹침: '보일 칸' 진입 단추 = 보이기 뜻의 눈 아이콘(tree-icons.js show, 줄 밀기 [다시 보이기]와 같은 그림). 칸 이름 줄의 ⋯(줄 메뉴)와 헷갈리지 않게.
  const COLS_BTN = `<button type="button" class="icon-btn nl-cols-btn" data-nl-cols-menu aria-label="보일 칸" title="보일 칸" aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu">${iconSvg('show', {size: 16})}</button>`;
  const listHeadHtml = (cols = listCols(), {cur:shown} = {}) => { const cur = shown === undefined ? listSort() : shown, all = [['title', LIST_COL_NAMES.title], ...cols.map(k => [k, propColId(k) ? listPropOf(k)?.name || '' : LIST_COL_NAMES[k]])]; return `<div class="nl-head" data-nl-head role="row" aria-label="노트 목록 칸">`
    + all.map(([key, label], i) => headCellHtml({key:LIST_HEAD_SORT[key] || key, label, cur, sortable:!!LIST_HEAD_SORT[key] || !!propColId(key), extra:i < all.length - 1 ? gripHtml(key, label) : ''})
      .replace('<span role="columnheader"', `<span data-nl-col="${key}" role="columnheader"`)).join('') + COLS_BTN + '</div>'; };
  // 금 두 번 누르기 = 그 칸 글자 길이에 맞춤: 줄마다 그 칸 안 글자 폭 중 가장 긴 것(잘린 제목·꼬리표는 scrollWidth로).
  const listCellFit = el => [...el.children].filter(c => !c.classList.contains('a11y-only')).reduce((w, c, i) => w + (i ? 6 : 0) + c.scrollWidth, 0);
  function mountListCols(rowsBox) {
    bindHeadSort(rowsBox, key => {
      const again = document.activeElement?.closest?.('[data-head-sort]')?.dataset.headSort === key;
      // S70-82 → NOR1: [폴더] 보기 오른쪽 목록의 폴더가 '내가 정한 순서'일 때 머리를 누르면 그 폴더를 머리 칸 정렬로 바꾼다(순서 값은 지우지 않는다).
      if (view === 'folder') { const fid = paneFolderId(); if (fid !== undefined && folderManual(fid)) void setFolderSort(fid, 'changed', {quiet:true}); }
      setListSort(nextSort(listSort(), key, {descFirst:LIST_SORT_DESC_FIRST}));
      // 다시 그린 뒤에도 초점은 그 머리 칸(키보드로 이어서 누를 수 있게).
      if (again) rowsBox.querySelector(`[data-nl-head] [data-head-sort="${key}"]`)?.focus({preventScroll:true});
    });
    mountColResize({host:rowsBox, name:'notes', vars:listColVars, store:listColStore, labels:LIST_COL_NAMES,
      fit:key => Math.ceil(Math.max(0, ...[...rowsBox.querySelectorAll(`.nl-cols ${key === 'title' ? '.basket-title' : `[data-nl-cell="${key}"]`}`)].map(listCellFit)))});
  }
  // S70-35 ③ 태그 칸: 태그를 모두 그려 두고(12개까지) 칸 너비에 들어가는 만큼만 보이고 넘치면 +N(fitListTags, 화면 읽기는 '외 N개').
  // 폰(아래 작은 줄)은 지금처럼 앞 두 개 + N. 태그를 누르면 줄 누르기와 같다(노트 열기, 결정 ⑥가) — 줄 단추 안의 글자일 뿐이다.
  const LIST_TAGS_MAX = 12, PHONE_TAGS = 2;
  function listTagsHtml(note) {
    const tags = tagsOfNote(note); if (!tags.length) return '';
    const shown = tags.slice(0, LIST_TAGS_MAX).map(t => `#${esc([...t].slice(0, 12).join(''))}`);
    return `<span class="nx-tags nl-tagset" data-nx-tags data-nl-tags="${tags.length}"><span class="a11y-only">태그: </span>`
      + shown.map(t => `<span class="nl-tag">${t}</span>`).join(' ') + `<span class="nl-more" hidden></span></span>`;
  }
  // 칸 너비에 맞춰 보일 태그 수를 정한다: 먼저 모두 보이게 한 번 읽고(태그마다 폭), 그다음 한 번에 숨긴다(줄마다 읽기·쓰기 섞지 않음).
  const MORE_ROOM = 28, TAG_GAP = 4;
  let tagRooms = {rooms:new Map(), known:new Map()};
  function fitListTags(box, rows = null) { // rows: 막 이어 붙인 줄들만
    const sets = rows ? rows.flatMap(el => [...el.querySelectorAll('.nl-tagset')]) : [...box.querySelectorAll('.nl-cols .nl-tagset')]; if (!sets.length) return;
    const phone = !wideList.matches;
    for (const set of sets) for (const t of set.querySelectorAll('.nl-tag[hidden]')) t.hidden = false;
    // NFT1(요청 4855번): 자리 폭은 칸이 같은 줄끼리(같은 들여쓰기) 한 번, 태그 폭은 글자마다 한 번만 잰다. 노트 1,500개에서 줄마다 재면(화면 밖 줄은 그때마다 배치를 새로 함) 몇 초가 걸렸다.
    if (!rows) tagRooms = {rooms:new Map(), known:new Map()}; // 이어 붙인 줄은 앞서 잰 폭을 그대로 쓴다(다시 배치하지 않게)
    const {rooms, known} = tagRooms;
    const once = (map, key, read) => { if (!map.has(key)) map.set(key, read()); return map.get(key); };
    const plan = sets.map(set => {
      const tags = [...set.querySelectorAll('.nl-tag')], total = Number(set.dataset.nlTags) || tags.length;
      if (phone) return {set, tags, keep:Math.min(PHONE_TAGS, tags.length), total};
      const row = set.closest('.nl-cols'), room = once(rooms, `${row.style.getPropertyValue('--nx-indent')}|${row.classList.contains('ft-item')}|${!!row.querySelector('.ft-tog')}`, () => set.parentElement.clientWidth);
      const widths = tags.map(t => once(known, t.textContent, () => t.getBoundingClientRect().width));
      let used = 0, keep = 0;
      for (let i = 0; i < widths.length; i++) {
        const next = used + (i ? TAG_GAP : 0) + widths[i], restAfter = total - (i + 1);
        if (next + (restAfter > 0 ? MORE_ROOM : 0) > room) break;
        used = next; keep = i + 1;
      }
      return {set, tags, keep, total};
    });
    for (const {set, tags, keep, total} of plan) {
      tags.forEach((t, i) => { const hide = i >= keep; if (t.hidden !== hide) t.hidden = hide; });
      const more = set.querySelector('.nl-more'), rest = total - keep, text = rest > 0 ? `+${rest}` : '';
      if (more.textContent !== text) { more.textContent = text; if (rest > 0) more.setAttribute('aria-label', `외 ${rest}개`); else more.removeAttribute('aria-label'); }
      if (more.hidden !== !rest) more.hidden = !rest;
    }
  }
  let tagFit = null;
  function watchListTags(box) {
    if (!globalThis.ResizeObserver) return;
    // 태그 칸 너비가 바뀌면(칸 끌기·창 크기) 다시 맞춘다. 머리 줄 태그 칸 하나만 지켜본다(줄마다 지켜보지 않음).
    tagFit ||= new ResizeObserver(() => fitListTags(box));
    tagFit.disconnect();
    const cell = box.querySelector('[data-nl-head] [data-nl-col="tags"]') || box.querySelector('.nl-cols [data-nl-cell="tags"]');
    if (cell) tagFit.observe(cell);
  }
  // S67-48: 노트 줄 오른쪽에 그 노트 태그를 작게(앞 두 개 + 남은 수). 줄 단추 안의 글자일 뿐이다(누르면 노트가 열림). 잠긴 노트는 그리지 않는다.
  function rowTagsHtml(note) {
    const tags = tagsOfNote(note); if (!tags.length) return '';
    const shown = tags.slice(0, 2).map(t => `#${esc([...t].slice(0, 12).join(''))}`).join(' ');
    return `<span class="nx-tags" data-nx-tags><span class="a11y-only">태그: </span>${shown}${tags.length > 2 ? ` +${tags.length - 2}` : ''}</span>`;
  }
  // NTK1 종류 묶음 머리 줄: 누르면 그 묶음 접기·펴기(키보드 Enter·Space — 단추). 접힘 표시는 사이트 공용 꺾쇠(fold-chevron.mjs, UI-접기꺾쇠). 이름 + 오른쪽 개수, 글자·높이는 목록 줄 기준값(base-ui.css .nx-rgroup).
  const rgroupRowHtml = r => `<div class="nx-rgroup-row" data-nx-rgroup-row="${esc(r.group)}" role="presentation"><button type="button" class="row-act nx-rgroup" data-nx-rgroup="${esc(r.group)}" data-nx-rgroup-in="${esc(r.parent)}" aria-expanded="${r.open}">${chevHtml(r.open, 'nx-rgroup-tog')}<span class="nx-rgroup-name">${esc(r.label)}</span><span class="nx-rgroup-n" aria-label="${esc(r.group === 'regular' && r.series ? `묶음 ${r.series}개, 보고 ${r.count}개` : `보고 ${r.count}개`)}">${esc(reportGroupCountText(r))}</span></button></div>`;
  const rowHtml = (r, opts) => r.type === 'rgroup' ? rgroupRowHtml(r) : r.type === 'folder' ? folderRowHtml(r, opts) : r.type === 'outside' ? outsideRowHtml(r, opts) : r.type === 'more' ? moreRowHtml(r)
    : r.type === 'empty' ? ftEmptyRowHtml({depth:r.depth, attrs:{'data-ft-parent':r.parent}}) : noteRowHtml(r);
  function paintWhere() {
    const nav = host.querySelector('[data-nx-where]'), path = at ? folderPath(folders, at) : [];
    // NOTE-탐색기 후속 ⑧: 자료실과 같은 위치 줄 부품(folder-path.mjs, 모양 base-ui.css .fp-path). 17:45·17:55: 맨 위 폴더는 '개발 · 7' 한 줄로 충분해
    // 위치 줄은 폴더 안 폴더(2단 이상)일 때만 보인다.
    // FOLDER-나무새기준: 폰 '그 폴더만' 보기는 위치를 [‹] 줄 안에 함께 보인다(따로 위치 줄 없음).
    const phoneFocus = !wideList.matches && at !== null;
    // UI-폴더목록한모양(S69-90): 주소 줄은 하나. 넓은 폴더 보기에서는 아래 '이름 · 개수' 줄이 위치 줄을 품는다(이름이 두 번 보이지 않게).
    const deep = path.length >= 2 && !query && !phoneFocus, merged = deep && view === 'folder' && wideList.matches && !isPaneAt(at);
    nav.hidden = !deep || merged;
    nav.innerHTML = deep && !merged ? folderPathHtml({rootLabel:'노트', trail:path, attr:'data-nx-at', esc}) : '';
    // 위에 작게 '개발 · 7'(PC), 폰 폴더 화면은 '← 개발 · 7'. 폰 첫 화면(폴더 목록)·찾는 중에는 없음.
    // S51-24: 폰 '그 폴더만'은 위치·이름·개수가 상자 안(focusBoxHtml)이라 이 줄은 넓은 화면에서만.
    const here = host.querySelector('[data-nx-here]'), wide = wideList.matches, show = view === 'folder' && !query && wide;
    here.hidden = !show;
    if (!show) { here.replaceChildren(); return; }
    const h = isPaneAt(at) ? null : wide && at === null && home.now() ? {name:home.now() === FAVORITE ? FAVORITE_NAME : RECENT_NAME, count:homeRowsAll().length} : paneHead({folders, notes:placed(), folderOf, at});
    if (!h) { here.hidden = true; here.replaceChildren(); return; } // 'News에서'·휴지통 칸은 자기 머리 줄(note-news-marks.js·note-trash.js)
    here.innerHTML = merged
      ? `<nav class="fp-path nx-here-path" aria-label="지금 위치">${folderPathHtml({rootLabel:'노트', trail:path, attr:'data-nx-at', esc})}</nav><span class="nx-here-num"> · ${h.count}</span>`
      : `<span class="nx-here-name">${esc(h.name)}</span><span class="nx-here-num"> · ${h.count}</span>`;
  }
  // S51-24 FOLDER-그폴더만같은모양: 폰 '그 폴더만' = 나무와 같은 상자(folder-tree-ui.mjs ftFocusHtml). 맨 위 작은 회색 위치 줄([‹] 노트 › 위 폴더 ›,
  // 누르면 그 단계 — '노트'는 나무로), 머리 = 열린 폴더 그림 + 굵은 이름 + '폴더 n · 노트 m'. 돌아가기 글자는 없다.
  function focusBoxHtml(body) {
    const f = at !== OUTSIDE ? folderById(at) : null, path = f ? folderPath(folders, at) : [];
    const subs = f ? folders.filter(x => x.parent_id === at).length : 0, own = f ? notes.filter(n => folderOf(n) === at).length : listed().filter(isOutside).length; // '폴더 없음'은 나무 줄과 같은 셈
    const trail = [{label:'노트', attrs:{'data-nx-at':''}}, ...path.slice(0, -1).map(x => ({label:x.name, attrs:{'data-nx-at':x.id}}))];
    return ftFocusHtml({back:{'data-nx-back':''}, trail, name:f ? f.name : OUTSIDE_NAME, color:f ? colorOf(f) : null, count:ftFocusCount(subs, own, '노트'), body, attrs:{'data-nx-focus':at}});
  }
  // LIB-끄는중막대(S69, 사용자 11/24 16:17 — 자료실과 같은 규칙): 고른 노트를 끄는 동안은 막대에 '옮기는 중 N개'와 ✕(선택 끝내기)만.
  // [폴더로 옮기기]·[삭제]·[전체 선택]은 그동안 막대에서 떼어 둔다(숨김 아님 — 이 함수 하나가 떼고 붙임). 끝나면 원래대로.
  let selDragging = false; // 끄는 중인가(showHover가 공용 끌기 부품 표시 re-active로 바꾼다)
  let parkedActs = null; // 끄는 동안 막대에서 떼어 둔 단추(끝나면 제자리)
  function paintSelectBar() { paintSelectBarNow(); const bar = host.querySelector('[data-nx-select-bar]'); bindSelectBarMenu(bar, {count:barCount, rows:barRows}); fitSelectBar(bar); }
  // PCM3(2026-12-09 사용자 결정, 대안 ①): 막대 [메뉴] = 고른 줄의 메뉴(여러 개면 막대 동작만 — 공용 select-bar.js). 여기서는 '고른 줄'과 개수만(끄는 중은 0개).
  function barCount() { return pick.active && !selDragging ? pick.size : 0; }
  function barRows() { return [...host.querySelectorAll('.nx-row.nx-picked, .ft-row.nx-folder.ft-picked')]; }
  // S70-35: [목록] 머리 줄은 고르기 막대가 떠 있으면 막대 바로 아래에 붙는다(둘이 겹치지 않게 막대 높이를 --nx-bar-h로 넘긴다, 숨으면 0).
  if (globalThis.ResizeObserver) new ResizeObserver(([e]) => { const h = `${Math.ceil(e.target.hidden ? 0 : e.borderBoxSize?.[0]?.blockSize ?? e.target.offsetHeight)}px`; if (list.style.getPropertyValue('--nx-bar-h') !== h) list.style.setProperty('--nx-bar-h', h); }).observe(host.querySelector('[data-nx-select-bar]'));
  function paintSelectBarNow() {
    const bar = host.querySelector('[data-nx-select-bar]');
    bar.hidden = !pick.active;
    const acts = bar.querySelector('.nx-sel-acts'), moving = !!pick.active && selDragging;
    if (acts && moving && !parkedActs) { parkedActs = [...acts.children]; for (const b of parkedActs) b.remove(); }
    else if (acts && !moving && parkedActs) { acts.append(...parkedActs); parkedActs = null; }
    if (pick.active) { const cnt = host.querySelector('[data-nx-select-count]'); cnt.textContent = moving ? `옮기는 중 ${pick.size}개` : `${pick.size}개 선택됨`; cnt.classList.toggle('kptu-sb-sr', !moving); bar.querySelectorAll('[data-nx-sel-move],[data-nx-sel-delete]').forEach(b => { b.disabled = !pick.size || busy; });
      // S70-64: [전체 선택] 켜짐 = 지금 보이는 노트·폴더가 모두 골라짐(네모 안 체크), 다시 누르면 모두 풀림(selectAll 토글).
      const keys = shownPickKeys(); paintSelectAll(bar.querySelector('[data-nx-sel-all]'), keys.length > 0 && keys.every(k => pick.has(k))); }
    list.classList.toggle('nx-selecting', !!pick.active);
  }

  // NOTE-보기3가지 ③ 목록 보기: 모든 노트를 최근에 고친 순서로 한 줄씩, 오른쪽에 폴더 이름 꼬리표(폴더 색)와 날짜. 찾는 중이면 맞는 노트만.
  const byChange = (a, b) => (Date.parse(b.updated_at || '') || 0) - (Date.parse(a.updated_at || '') || 0) || String(b.id).localeCompare(String(a.id));
  // 목록 한 줄(폴더 색 꼬리표 포함). [목록]·[태그]·[달력] 보기가 같이 쓴다.
  const listRowOf = note => { const fid = folderOf(note), name = fid ? folderName(fid) : null; const fc = fid ? colorOf(folderById(fid)) : null; return {type:'note', note, indent:0, path:name || '', fc, tone:name && !fc ? folderTone(fid) : ''}; };
  // S70-35 NOTE-목록표머리 ①-2(결정 ③가): [목록] 정렬 = 머리 칸 누르기(다시 누르면 반대) 또는 ⋯ 메뉴 '정렬: …'(폰). 상태 주인은 서버 view_prefs.note_list_sort 하나
  // ({key, dir}, 기본 수정일 내림 = 지금 순서). 적용 전(DB 검사가 모를 때)에는 이번 접속만 기억(rejectable). 같은 값이면 수정일 내림, 그다음 id로 줄 세움.
  const LIST_SORT_NAMES = {title:'제목', folder:'폴더', changed:'수정일', created:'노트 날짜', clip:'첨부', memo:'댓글', chars:'글자 수'};
  const LIST_SORT_DESC_FIRST = ['changed', 'created', 'clip', 'memo', 'chars'];
  const LIST_SORT_DEFAULT = Object.freeze({key:'changed', dir:DESC});
  // NTP-표: 폴더를 고른 [목록]은 그 폴더 표 설정의 정렬(공통 칸 열쇠 또는 'p:' + 속성 id, 그 속성이 아직 보이는 칸일 때만), 없으면 지금처럼 view_prefs.
  const tableSort = () => { const t = listTable()?.sort, key = t?.key; if (!t || ![ASC, DESC].includes(t.dir)) return null; return propColId(key) ? (listPropOf(key) ? {key, dir:t.dir} : null) : NOTE_LIST_SORT_KEYS.includes(key) ? {key, dir:t.dir} : null; };
  const listSort = () => (listFolderNow() && view === 'list' ? tableSort() : null) || cleanSort(viewPrefs.getNoteListSort?.(), NOTE_LIST_SORT_KEYS) || LIST_SORT_DEFAULT;
  const listSortValue = (note, key) => {
    const hidden = pinLock.noteHidden(note);
    if (key === 'title') return hidden ? LOCKED : lineTitle(note);
    if (key === 'folder') { const fid = folderOf(note); return fid ? folderName(fid) || '' : ''; }
    if (key === 'changed') return Date.parse(note.updated_at || '') || 0;
    if (key === 'created') return Date.parse(noteDayAt(note)) || 0; // NOTE-날짜3가지: 'created' 칸 = 노트 날짜(옛 이름 그대로 — 서버 화면 기억 값을 바꾸지 않음)
    if (key === 'clip') return hidden ? 0 : note.attachments?.length || 0;
    if (key === 'chars') return hidden ? 0 : [...String(note.raw_text || '')].length;
    if (key === 'memo') return hidden ? 0 : memoCountOf(note);
    return 0;
  };
  function byListSort(sort) {
    const prop = listPropOf(sort.key);
    if (prop) return (a, b) => compareProp(prop, pinLock.noteHidden(a) ? null : a.props?.[prop.id], pinLock.noteHidden(b) ? null : b.props?.[prop.id], sort.dir === DESC ? 'desc' : 'asc') || byChange(a, b);
    if (sort.key === 'memo') paintMemos = memoCounts(); // 정렬 동안 메모 수는 한 번만 센다(paintListView가 다 그린 뒤 비운다)
    const sign = sort.dir === DESC ? -1 : 1, text = sort.key === 'title' || sort.key === 'folder';
    return (a, b) => {
      const x = listSortValue(a, sort.key), y = listSortValue(b, sort.key);
      // 폴더 칸 빈칸(폴더 없음)은 방향과 상관없이 맨 아래.
      if (sort.key === 'folder' && !x !== !y) return x ? -1 : 1;
      const c = text ? naturalCompare(x, y) : x - y;
      return c ? c * sign : byChange(a, b);
    };
  }
  function setListSort(next) {
    const cur = listSort(); if (cur.key === next.key && cur.dir === next.dir) return;
    if (listFolderNow() && view === 'list') { void saveListTable({sort:{key:next.key, dir:next.dir}}); return; } // NTP-표: 폴더마다 서버(table_view.sort)
    viewPrefs.setNoteListSort(next); renderList();
  }
  // S73 NOTE-폰머리줄(시안 '가', docs/design/approved/note-list-phone-head.md): 폰(600px 미만) [목록]·[폴더] 맨 위 얇은 머리 줄 — 왼쪽 '노트 N', 오른쪽 '수정한 날 순 ▾'(정렬 고르기)·'칸'(보일 칸).
  // 정렬 값의 주인은 ⋯ 메뉴와 같은 하나(목록 = view_prefs.note_list_sort, 폴더 = note_sort). 이 줄은 값을 보여 주고 같은 setter로 고를 뿐 따로 저장하지 않는다.
  const PH_SORT_NAMES = {title:'제목 순', folder:'폴더 순', changed:'수정한 날 순', created:'노트 날짜 순', clip:'첨부 순', memo:'댓글 순', chars:'글자 수 순'};
  const phoneSortName = key => key === 'manual' ? NOTE_SORT_NAMES.manual : PH_SORT_NAMES[key] || PH_SORT_NAMES.changed;
  // 폰 맨 위 상자(즐겨찾기 | 최근)는 note-favorites.js paintPhone. 찾는 중·거른 [목록](m)에는 두지 않는다. 상자가 있으면 true.
  const paintPhoneRecent = (box, m) => { if (m) { box.hidden = true; box.replaceChildren(); return false; } return home.paintPhone(box, {favorites:homeRowsAll, recent:count => recentRows({folders, notes:listed(), folderOf, count}), total:notes.length, rowHtml}); };
  // NOTE-머리한줄(docs/design/approved/notes-head-one-line.md): 같은 머리 줄 하나에 왼쪽 '최근 ⌄'(최근 상자가 있을 때 — 접기·펼치기),
  // [목록]일 때만 '· 노트 N'·'수정한 날 순 ▾'·'칸', [폴더] 첫 화면이면 오른쪽 끝 '+ 새 폴더'(옛 폴더 목록 맨 아래 줄 — 그 줄은 없앴다).
  // renderList 한 번 안에서 목록과 함께 그린다(따로 늦게 덮어쓰지 않음). 보일 것이 하나도 없으면 줄째 없다.
  function paintPhoneHead({recent = false, newFolder = false} = {}) {
    const ph = host.querySelector('[data-nl-ph]'); if (!ph) return;
    const listView = view === 'list';
    home.paintHead(ph, recent);
    const count = ph.querySelector('[data-nl-ph-count]');
    count.hidden = !listView;
    count.textContent = loaded ? `노트 ${listView && listCount !== null ? listCount : notes.length}` : '노트'; // 앞의 '·'는 '최근 ⌄'이 있을 때 CSS가 붙인다. [목록]은 거른 줄 수
    ph.querySelector('[data-nl-ph-sort]').hidden = !listView;
    const phFolder = ph.querySelector('[data-nl-ph-folder]'); phFolder.hidden = !listView || !folders.length || window.matchMedia(PROP_CELL_QUERY).matches; // NTP-표: 폰 [폴더 ▾]
    const phFilter = ph.querySelector('[data-nl-ph-filter]'), nf = listFilters().length; // NTP-표 ③-나: 폰 '거르기'(걸린 수)
    phFilter.hidden = phFolder.hidden || !listFolderNow() || !filterProps().length; phFilter.textContent = nf ? `거르기 ${nf}` : '거르기'; phFilter.setAttribute('aria-pressed', String(!!nf));
    ph.querySelector('[data-nl-ph-folder-label]').textContent = listFolderNow() ? folderChipName() : '폴더'; // 고르기 전은 짧게 '폴더 ▾'(머리 줄 자리 아낌)
    phFolder.setAttribute('aria-pressed', String(!!listFolderNow()));
    ph.querySelector('[data-nl-ph-cols]').hidden = !listView;
    ph.querySelector('[data-nl-ph-sort-label]').textContent = phoneSortName(listSort().key);
    ph.querySelector('[data-nl-ph-new]').hidden = !newFolder;
    ph.hidden = !(recent || listView || newFolder);
  }
  const listViewRows = (m, {sort = null} = {}) => notes.filter(n => !m || m(n)).sort(sort ? byListSort(sort) : byChange).map(listRowOf);
  // ④ 보드 카드 글(S68-38): 제목 한 줄만(길면 화면이 말줄임). 본문·폴더 줄은 카드에 없다(누르면 노트 열기).
  function boardText(note) {
    // S69 보드잠금가림: 잠긴 동안 카드는 자물쇠 모양만(제목·내용 없음, 누르면 PIN 창 — open()이 막는다).
    if (pinLock.noteHidden(note)) return {title:LOCKED, locked:true};
    // S70-32 ②: 사진 한 장뿐인 노트는 보드에서 사진 칸(note-board.js가 owner 사진 보기로 받는다).
    // BOARD-파일바로: 사진 아닌 파일 하나뿐인 노트는 파일 칸(종류·이름·크기).
    const photo = photoOnlyFile(note);
    return {title:[...noteLineTitle(note)].slice(0, 60).join(''), photo, file:photo ? null : fileOnlyFile(note)};
  }
  // BOARD-그자리새노트(이슈 3642 결정 D): 빈 판 우클릭 자리. [새 노트 쓰기]는 그 자리 제목 입력칸(note-board newNoteAt) → Enter = 제목만 있는 새 노트를
  // 그 보드 그 자리에(노트 만들기 createNoteDoc·보드 자리 boards.attach — owner 길 그대로, 새 표·권한 없음). 자리가 없으면(키보드로 메뉴) 판 가운데.
  let boardMenuAt = null;
  // 머리줄 시안 B(이슈 3642): 빈 판 우클릭 [새 상자] = 그 자리 새 상자(도구 줄 [+ 상자]·빈 곳 두 번 누르기와 같은 newText).
  function newBoxOnBoard() {
    const at = boardMenuAt; boardMenuAt = null;
    const r = host.querySelector('[data-nb-scroll]')?.getBoundingClientRect();
    board?.newTextAt(at?.x ?? (r ? r.left + r.width / 2 : 0), at?.y ?? (r ? r.top + r.height / 2 : 0));
  }
  function newNoteOnBoard() {
    const at = boardMenuAt; boardMenuAt = null;
    const r = host.querySelector('[data-nb-scroll]')?.getBoundingClientRect();
    const x = at?.x ?? (r ? r.left + r.width / 2 : 0), y = at?.y ?? (r ? r.top + r.height / 2 : 0);
    const boardId = boards.current();
    if (!board || !boardId || !board.newNoteAt(x, y, async (title, point) => {
      if (pick.active || busy) return;
      let row;
      try { row = await createNoteDoc({title, raw_text:''}, rt); } catch (e) { showToast(e?.message || '노트를 만들지 못했어요.'); return; }
      takeNote(row);
      if (boards.current() !== boardId) { showToast('노트를 만들었어요.'); return; }
      boards.attach([row.id], point);
    })) void openNew();
  }
  let miniSession = null; // 미니맵 접기·펴기 — 이번 접속 화면 메모리(저장 없음)
  function paintBoard(m) {
    const box = host.querySelector('[data-note-board]');
    board ??= mountNoteBoard(box, {esc, cardText:boardText,
      // S71-52 ② 미니맵 접기·펴기: 이번 접속에서 고른 값만(서버 저장은 DB 변경이 필요해 별도 결정 — PR 본문). 없으면 PC 펼침·폰 접힘.
      miniOpen:() => miniSession, onMiniOpen:open => { miniSession = open; },
      onMove:(id, next) => boards.move(id, next),
      onDrop:(id, point, places) => boards.attach([id], point, places),
      // S69-33: 고른 카드 함께 빼기(이름 붙은 보드), 전체 화면으로 키울 칸 = 보드 칸 전체(보드 칸 줄·왼쪽 목록 포함), 왼쪽 목록이 있나.
      onRemove:ids => { if (!pick.active) boards.detach(ids); },
      fullHost:() => host.querySelector('[data-note-board-wrap]'), hasSide:() => !host.querySelector('[data-nbb-side]').hidden, onNotePick:trigger => boards.openPicker(trigger), // NOTE-보드폴더: [노트 붙이기]는 판 도구줄 그림 단추(이미지·파일 옆)
      
      onMenu:(btn, x, y) => { window.KPTUContextMenu?.pinAt?.(btn, x, y); rowMenu(btn); },
      onCardLabel:(id, btn) => { const note = notes.find(n => n.id === id); if (note && !busy) void boards.relabel(note, btn); }, // BOARD-칸한종류: 카드 막대 [수정]
      onBackgroundMenu:(x, y) => { if (busy || selected) return; boardMenuAt = {x, y}; window.KPTUContextMenu?.pinAt?.(box, x, y); openMenu(box, null, 'board'); },
      onLinkAdd:link => boardLinks.add(link), onLinkChange:(id, patch) => { void boardLinks.update(id, patch); }, onLinkRemove:id => { void boardLinks.remove(id); },
      // S68-38c 글 상자 → S69-82 생각 지도 상자(그 보드에만 있는 짧은 글·가지, 서버 표 app_note_board_texts — 노트 목록·검색·폴더·태그와 무관).
      onTextAdd:text => boardLinks.addText(text), onTextChange:(id, patch) => { void boardLinks.updateText(id, patch); }, onTextsChange:list => { void boardLinks.updateTexts(list); },
      onTextRemove:id => { void boardLinks.removeText(id); },
      // S70-03 고른 것 한 번에 지우기(Delete·Backspace·우클릭 [삭제]): 상자(아래 가지째)·선·카드(보드에서 빼기).
      // 화면이 바뀌는 그 자리에서 {undo, saved}를 바로 돌려준다(못 하면 null) — 서버 답을 기다렸다가 되돌리기를 올리면 그사이 누른 Ctrl+Z가 버려진다(이슈 3313).
      // undo는 서버 지우기가 끝난 뒤 되살린다. saved = 서버 지우기 성공 여부(실패면 이미 다시 불러왔으니 알림·되돌리기를 거둔다).
      onRemoveItems:({texts:textIds = [], links:linkIds = [], cards = []}) => {
        if (pick.active) return null;
        const boardId = boards.current(), noteIds = cards.map(c => c.id);
        const asked = boardLinks.removeMany({textIds, linkIds, noteIds, boardId}); // 화면은 여기서 바로 바뀐다(카드 선도 함께)
        if (!asked) return null;
        if (noteIds.length) boards.detach(noteIds);
        const {snap, saved} = asked;
        // BOARD-다시실행: again() = 되살린 뒤 같은 것을 다시 지울 고른 것(되살린 상자·선은 새 id). 되살리기 전에는 null.
        let back = null;
        return {saved, again:() => back, undo:async () => {
          if (!(await saved)) return {silent:true};
          if (boards.current() !== boardId) return {status:'stale'};
          const placed = boards.restore(boardId, cards.map(c => [c.id, c.place]));
          const onBoard = nid => !!boards.boardView()?.notes.some(n => n.id === nid);
          const got = {texts:[], links:[]};
          const ok = await boardLinks.restore(snap, onBoard, got);
          back = {texts:got.texts, links:got.links, cards};
          return placed && ok ? true : {status:'failed', message:'일부는 되돌리지 못했어요.'};
        }};
      },
      // BOARD-복붙: 복사한 노트·사진 카드 붙이기 = 같은 노트를 이 보드에 한 번 더 놓기(노트 자리 저장 길 boards.restore — 노트·파일은 새로 만들지 않음).
      // list = [[노트 id, 자리]](이 보드에 아직 없는 노트만 온다). 이 작업공간에 없는 노트 id(다른 계정에서 복사한 자료 등)는 버린다. 놓은 노트 id를 돌려준다.
      // BOARD-다시실행: 카드 자리 되돌리기·다시 실행 = 그 자리로 다시 놓기(노트 자리 저장 길 boards.restore 하나). 보던 보드가 아니면 false.
      onPlaceBack:list => !pick.active && !busy && boards.restore(boards.current(), list),
      idNow:id => boardLinks.idNow(id),
      onPlaceCards:list => {
        if (pick.active || busy) return [];
        const ok = list.filter(([nid]) => notes.some(n => n.id === nid));
        return ok.length && boards.restore(boards.current(), ok) ? ok.map(([nid]) => nid) : [];
      },
      // S70-77 상자 [노트로 만들기]: 상자 글(첫 줄 = 제목, 나머지 = 본문)로 새 노트 → 상자 자리에 그 노트 카드 → 상자에 붙은 선은 카드로 옮겨 붙이고
      // (가지였으면 위 상자 → 카드 선 하나) → 상자 지우기. 모두 owner 길 그대로(노트 만들기·보드 자리·선 고치기·상자 지우기), 새 표·권한 없음.
      onTextToNote:async ({id, body, at, parent}) => {
        if (pick.active || busy) return;
        const boardId = boards.current(); if (!boardId) return;
        const lines = String(body || '').split(/\r?\n/), first = lines.findIndex(l => l.trim());
        if (first < 0) return;
        const title = [...lines[first].trim()].slice(0, 200).join(''), rest = lines.slice(first + 1).join('\n').trim();
        let row;
        try { row = await createNoteDoc({title, raw_text:rest}, rt); } catch (e) { showToast(e?.message || '노트를 만들지 못했어요.'); return; }
        takeNote(row);
        if (boards.current() !== boardId) { showToast('노트를 만들었어요.'); return; }
        boards.attach([row.id], at);
        const touching = boardLinks.forBoard(boardId).filter(l => !l.pending && (l.from_text === id || l.to_text === id));
        await Promise.all(touching.map(l => boardLinks.update(l.id, l.from_text === id ? {from_note:row.id, from_text:null} : {to_note:row.id, to_text:null})));
        if (parent) await boardLinks.add({board_id:boardId, from_text:parent, to_note:row.id, shape:'line'});
        await boardLinks.removeMany({textIds:[id], boardId})?.saved;
        showToast('노트로 만들었어요.');
      },
      textsLoaded:() => boardLinks.load(), // 연 직후 붙여넣기: 상자 목록 읽기가 끝날 때까지(이미 읽었으면 바로)
      canText:() => boardLinks.checkTexts(), mapReady:() => boardLinks.mindmapReady(), canMap:() => boardLinks.checkMindmap(), frameReady:() => boardLinks.frameReady(),
      // S69-91 ①: 글자·도형·꾸미기(꾸미기 칸)·선 넣기(선 점 끝 칸) — 칸이 없는 서버면 단추를 빼고, 눌러도 '준비 중' 한 줄.
      decorReady:() => boardLinks.decorReady(), canDecor:() => boardLinks.checkDecor(), branchReady:() => boardLinks.branchReady(), canBranch:() => boardLinks.checkBranch(), linesReady:() => boardLinks.linesReady(), canLines:() => boardLinks.checkLines(), toast:showToast,
      // S70-32 ②: 사진 끌어 놓기·붙여넣기·[이미지] → 사진 정보를 지우고 사진 한 장뿐인 노트로(노트 첨부, owner만) → 놓은 자리에 붙임.
      onImages:(files, point) => { if (!busy) void boardImages.add(files, point); },
      // BOARD-파일바로: 사진 아닌 파일 끌어 놓기·붙여넣기·[기기에서 업로드] → 파일 칸. [파일] = 고르기 창. 파일 칸 두 번 누름 = 공용 파일 열기(노트 첨부와 같음).
      onFiles:(files, point) => { if (!busy) void boardFiles.add(files, point); }, onFilePick:(trigger, point) => void openBoardFilePick(trigger, point),
      onFileView:(id, file) => { const row = notes.find(n => n.id === id), f = row && noteFile(row, file.drive_file_id); if (f && !busy) void pressFile(f, {onError:fileFail}); },
      photoUrl:(noteId, fileId) => diaryPhotoUrl(noteId, fileId, 'large', {rt}),
      // S71-49 [나]: 사진 카드 두 번 누름(폰은 고른 사진 한 번 더) = 보드 위 크게 보기(공용 photo-view.js — Esc·바깥·뒤로가기로 닫으면 보드 그대로). 노트 화면으로 가지 않는다.
      onPhotoView:(id, file, trigger) => { const row = notes.find(n => n.id === id); if (row && !busy) openPhotoView({row, file, trigger, rt}); },
      // BOARD-사진칸(요청 3642 ⑤): [이미지] › [원드라이브]·[구글 드라이브] = 사진 고르기 창 → 노트 없는 사진 칸(판 칸 표, 사진은 가리키기만). [폰·이 기기]는 위 onImages 그대로.
      photoSources:() => { const s = readDeviceSources(); return ['onedrive', 'gdrive'].filter(k => s[k]); }, phoneApp:() => onPhoneApp(),
      canPhoto:() => boardLinks.checkPhoto(),
      onPhotoCellPick:(src, trigger, point) => { const boardId = boards.current(); void import('./note-board-photo-pick.js').then(m => m.openPhotoPick({src, trigger, rt, onPick:list => { if (boards.current() === boardId) void board?.addPhotoCells(list, point); }})); },
      photoCellEl:(src, key, size) => { const host = document.createElement('span'); host.className = 'nb-pcell-in'; void import('./note-board-photo-pick.js').then(m => host.replaceWith(m.photoCell(src, key, size, {rt}))); return host; },
      onPhotoCellView:(t, trigger) => { if (!busy) void import('./note-board-photo-pick.js').then(m => m.viewPhotoCell(t, trigger, {rt})); }});
    boards.paint();
    // S69-83: [전체]가 없으므로 보드가 하나도 없으면 판(도구 줄 포함) 대신 빈 안내 한 줄 — 보드 칸 줄의 [+ 새 보드]로 만든다.
    const named = boards.boardView(), none = host.querySelector('[data-nbw-none]');
    box.hidden = !named; none.hidden = !!named || boards.loading(); // NOTE-보드폴더: 보드 표를 읽는 동안은 '보드가 없어요' 안내를 먼저 그리지 않는다(U1)
    if (!named) return;
    void boardLinks.load(); // 처음 한 번(작업공간이 바뀌면 다시) — 다 읽으면 onChange로 다시 그린다
    const shown = named.notes, key = boards.current();
    board.paint({notes:shown, folderOf, colorOfFolder:id => colorOf(folderById(id)), visible:m ? new Set(shown.filter(m).map(n => n.id)) : null, pickActive:!!pick.active, isPicked:id => isPicked('n:' + id),
      boardKey:key, links:boardLinks.forBoard(key), texts:boardLinks.textsFor(key), placeOf:named.placeOf, removable:true, emptyText:named.emptyText, bg:boards.bgOf(key)});
    board.setFind(query ? noteFind : null); // S71-52 ②: 맨 위 '노트에서 찾기'가 보드 주제 글도 맞춘다(같은 공용 판정)
  }
  // MENU125b: 노트 칸 안 보기 전환은 [폴더|목록|태그](노트 칸)와 [밑줄|메모](밑줄·메모 칸) 둘뿐이고, 보드·달력은 칸 자체(아래 막대·왼쪽 메뉴 [노트] 줄)다.
  // 어느 묶음이 보이는지는 지금 보기가 정한다(보이는 묶음 하나, 나머지는 문서에 남되 hidden — 같은 줄이 늘 같은 자리).
  const NV_GROUP_OF = v => (v === 'highlight' || v === 'comment' ? 'marks' : v === 'board' || v === 'calendar' ? '' : 'note');
  function paintViewSwitch() {
    const open = homeAsk && ['list', 'tag'].includes(view); // 어느 보기로 열지 아직 모름(목록이 오기 전): 고른 표시·주소를 미리 적지 않는다
    host.querySelectorAll('[data-note-view]').forEach(b => b.setAttribute('aria-pressed', String(!open && b.dataset.noteView === view)));
    const group = NV_GROUP_OF(view);
    host.querySelectorAll('[data-nv-group]').forEach(g => { const hide = g.dataset.nvGroup !== group; if (g.hidden !== hide) g.hidden = hide; });
    // 주소 nv(새로고침 제자리·왼쪽 메뉴 고른 줄)는 지금 주소와 다를 때마다 맞춘다 — 화면을 막 여는 동안에는 라우터가 아직 주소를 쓰기 전이라
    // 거절되거나 지워질 수 있어, 보기가 바뀐 그때 한 번만 적으면 왼쪽 메뉴가 '노트' 줄에 남았다. 노트 쪽이 안 보이면(잊지 말기) 적지 않는다.
    const router = window.KPTURouter;
    if (!open && !host.hidden && router?.place?.('basket')?.nv !== view && router?.setPlace?.('basket', {nv:view})) router.syncNavigation?.();
    if (list.dataset.notesView !== view) { // 보기가 바뀐 때만 아래 막대에 알린다
      list.dataset.notesView = view;
      window.dispatchEvent(new CustomEvent('kptu:note-view-changed', {detail:{view}}));
    }
    host.querySelector('[data-note-board-wrap]').hidden = view !== 'board';
    host.querySelector('[data-nx-body]').hidden = view === 'board';
  }
  // ① 보기 바꾸기: 서버에 기억(폰·PC 같음). DB 적용 전에는 거절되어 이번 접속만 기억한다(rejectable).
  function setView(next) {
    if (!ALL_VIEWS.includes(next) || next === view) return;
    dropFindFor(next);
    viewChosen = true; homeAsk = false; homeFrom = ''; view = next; if (['folder', 'list', 'tag'].includes(view)) plainView = view;
    if (view !== 'folder') at = null;
    if (VIEWS.includes(view)) viewPrefs.set('note_view', view, {rejectable:true});
    renderTop();
    window.scrollTo({top:0, behavior:'instant'});
  }
  // MENU125b: 다른 화면(아래 막대·왼쪽 메뉴 [노트] 줄·옛 주소)에서 온 보기 부탁 — 한 번 쓰는 부탁(window.KPTUNoteViewAsk)이나 주소의 nv. 칸을 연 그 자리에서 그 보기로 한 번에 그린다.
  // '노트' 칸 부탁('folder')은 마지막으로 본 폴더·목록·태그(없으면 기억한 보기가 폴더·목록이면 그것, 아니면 폴더)로 간다.
  const lastPlain = () => (['folder', 'list', 'tag'].includes(plainView) ? plainView : savedView() === 'list' ? 'list' : 'folder');
  let plainView = '';
  // NOTE-즐겨찾기: 노트 탭을 새로 열 때 즐겨찾기가 하나라도 있으면 [목록]·[태그]를 기억해 둔 사람도 [폴더] 보기의 즐겨찾기로 연다. 기억한 값(note_view)은 바꾸지 않는다.
  // homeAsk = 아직 목록을 못 읽어 정하지 못한 때(정한 뒤 처음 그린다 — 목록을 그렸다 바꾸지 않음), homeFrom = 바꾸기 전 보기(다음에 새로 열 때 즐겨찾기가 없으면 그 보기로).
  let homeAsk = false, homeFrom = '';
  function decideHome() {
    if (!homeAsk || !loaded) return;
    homeAsk = false;
    if (!['list', 'tag'].includes(view) || home.now() !== FAVORITE) return;
    dropFindFor('folder'); homeFrom = view; viewChosen = true; view = plainView = 'folder';
  }
  // fresh = 노트 탭을 새로 여는 때(바로 열 노트·폴더 없이). 다시 그리기는 부르는 show가 한 번에 한다.
  function takeViewAsk(fresh) {
    const ask = window.KPTUNoteViewAsk; window.KPTUNoteViewAsk = null;
    const fromUrl = window.KPTURouter?.place?.('basket')?.nv;
    const want = typeof ask === 'string' && ask ? ask : fromUrl;
    homeAsk = fresh && !fromUrl && (!want || want === 'folder');
    if (homeAsk && homeFrom && view === 'folder') { view = plainView = homeFrom; homeFrom = ''; }
    if (!want) return;
    const next = want === 'folder' && ask === 'folder' && !['folder', 'list', 'tag'].includes(fromUrl || '') ? lastPlain() : want;
    // 부탁·주소가 정한 보기면 지금 보기와 같아도 '정해진 것'이다 — 늦게 온 기억한 보기(note_view)가 뒤에서 바꾸지 않는다.
    if (ALL_VIEWS.includes(next)) { viewChosen = true; if (next !== view) { dropFindFor(next); view = next; } }
    else window.KPTURouter?.setPlace?.('basket', {nv:''});
  }
  window.addEventListener('kptu:note-view', e => {
    if (!host.isConnected || busy) return;
    const want = String(e.detail?.view || ''), next = want === '' ? lastPlain() : want;
    if (!ALL_VIEWS.includes(next) || next === view) return;
    if (selected) void askClose(host).then(ok => { if (ok) setView(next); }); else setView(next);
  });
  // S69-27 '왼쪽은 목록 오른쪽에는 노트 내용': PC·펼친 폴드(두 칸)의 [폴더] 보기에서 노트를 열면 왼쪽 나무는 그대로 두고 오른쪽 칸 자리에
  // 그 노트(같은 상세 칸 하나 — 읽기·수정·메모 모두 지금 렌더러 그대로)를 둔다. 그 밖(폰·다른 보기)은 지금처럼 목록 대신 노트 한 화면.
  // 상세 칸의 자리·보임은 이 함수 하나가 정한다(renderList·showDetail·close가 부른다).
  const nxBody = host.querySelector('[data-nx-body]'), nxPane = host.querySelector('.nx-pane');
  const splitOpen = () => !!selected && wideList.matches && view === 'folder';
  function placeDetail() {
    const split = splitOpen();
    if (split) { if (detail.parentElement !== nxBody) nxBody.append(detail); }
    else if (detail.parentElement !== host) host.insertBefore(detail, menuEl());
    // 값이 바뀔 때만 쓴다(같은 값을 다시 써도 속성 변화로 잡혀 화면 변화를 지켜보는 곳이 다시 그리게 된다).
    const set = (el, value) => { if (el.hidden !== value) el.hidden = value; };
    set(nxPane, split); set(list, !!selected && !split); set(detail, !selected);
    if (list.classList.contains('nx-reading') !== split) list.classList.toggle('nx-reading', split);
    refreshScreenFind();
  }
  // SUMMARY-요약만드는중줄: '요약 만드는 중 n건' 한 줄은 [자료 요약] 폴더 안 맨 위에서만 보인다(다른 폴더·화면에는 없음). 글은 summary-ai-start.js가 알려 준다.
  let makingText = '';
  function paintMaking() {
    const el = host.querySelector('[data-summary-making]'); if (!el) return;
    const here = !!makingText && view === 'folder' && !!at && findSummaryFolder(folders)?.id === at;
    el.textContent = here ? makingText : ''; el.hidden = !here;
  }
  window.addEventListener('kptu:summary-making', e => { makingText = String(e.detail?.text || ''); if (host.isConnected) paintMaking(); });
  // 만드는 중 건수는 목록을 처음 그리기 전에 알아 둔다(다른 값들과 함께 기다림) — 줄이 늦게 나타나 아래를 밀지 않게. 못 알아도 목록은 그린다.
  const summaryModule = import('./summary-ai-start.js').catch(() => null); // 화면을 열 때 곧바로 불러 노트 읽기와 나란히 간다(읽은 뒤에 불러 첫 그림이 늦어지지 않게)
  const summaryMakingKnown = () => summaryModule.then(m => m?.resumeSummaryJobs(rt)).catch(() => {});
  // NFT1: 지금 보기를 최종 모양으로 그릴 만큼 받았나. 폴더·태그 보기는 가벼운 줄이면 된다(제목을 모르는 줄은 그 자리만 회색).
  // 칸·정렬이 글이나 곁가지에서 나오는 목록은 그것까지(나중에 차례·칸 값이 바뀌지 않게).
  const colsReady = () => { const cols = listCols(), key = listSort().key; return (bodies.done() || (bodiesFailed && view === 'folder') || (!['title', 'chars'].includes(key) && !cols.includes('chars'))) && (sideKnown.has('memos') || (key !== 'memo' && !cols.includes('memo'))) && (sideKnown.has('pub') || !cols.includes('pub')); };
  const paneReady = () => isPaneAt(at) || ((!folderAt() || sideKnown.has('groups') || !notes.some(isReportRecord)) && (!wideList.matches || colsReady()));
  function viewReady() {
    if (query) return bodies.done() && sideKnown.has('memos') && sideKnown.has('marks');
    if (view === 'folder' || view === 'tag') return true; // 폴더 안쪽 목록은 paneReady
    if (view === 'list') return sideKnown.has('pub') && colsReady();
    return bodies.done() && (view !== 'comment' || sideKnown.has('memos')) && (view !== 'highlight' || sideKnown.has('marks'));
  }
  function paintWaiting(chipsBox, tree, recentBox, rowsBox) {
    const failed = bodiesFailed && bodies.idle() && !bodies.done();
    for (const el of [chipsBox, tree, recentBox]) { el.hidden = true; el.replaceChildren(); }
    rowsBox.replaceChildren(); host.querySelector('[data-note-board-wrap]').hidden = true;
    newsMarks.paint({at:null, query:'', phone:!wideList.matches, notes:0, folderView:true, hlView:false, group:hlGroup}); noteTrash.paint({at:null});
    host.querySelector('[data-nx-here]').hidden = true; paintSelectBar(); paintMaking(); paintPhoneHead();
    status.removeAttribute('data-basket-empty');
    if (failed) status.textContent = '노트를 불러오지 못했어요. 다시 시도해 주세요.'; else if (!status.querySelector('[data-wait]')) status.innerHTML = waitHtml({rows:3, h:36});
    host.querySelector('[data-note-retry]').hidden = !failed;
    if (!failed) bodies.fill({hurry:true});
  }
  // 글이 온 줄의 제목만 그 자리에서 채운다 — 줄을 다시 그리지 않는다(막 누르거나 끄는 줄이 떨어져 나가지 않게).
  function fillTitles({rest = false} = {}) {
    for (const el of host.querySelectorAll('[data-nx-title-wait]')) {
      const row = el.closest('[data-nx-note]'), note = rowById(row?.dataset.nxNote); if (!note || (!rest && !titleKnown(note))) continue;
      const title = [...lineTitle(note)], name = title.slice(0, 40).join('');
      el.removeAttribute('data-nx-title-wait'); el.textContent = title.slice(0, 80).join('');
      row.querySelector('[data-note-row-more]')?.setAttribute('aria-label', `${name} 메뉴`);
      if (row.classList.contains('nx-side')) row.querySelector('[data-note-row]').title = title.slice(0, 80).join('');
      const tog = row.querySelector('[data-nx-sub-tog]'); tog?.setAttribute('aria-label', name + tog.getAttribute('aria-label').replace(/^노트/, ''));
    }
  }
  let bodiesFailed = false;
  function bodiesDone(ok) {
    bodiesFailed = !ok; fillTitles({rest:!ok});
    if (waiting) { if (ok) renderTop(); else renderList(); }
    if (ok && selected && !editing) paintRelatedNow();
  }
  // 그린 뒤: 제목을 모르는 줄의 글을 먼저, 그다음 지금 보이는 줄들의 글을 뒤 채우기 맨 앞으로.
  function askShownBodies() {
    if (bodies.done()) return;
    const ids = els => [...els].map(el => el.closest('[data-nx-note]').dataset.nxNote);
    bodies.prefer(ids(host.querySelectorAll('[data-nx-note]')));
    const now = ids(host.querySelectorAll('[data-nx-title-wait]')).slice(0, 100); if (now.length) void bodies.need(now);
  }
  // 목록 그리기 한 곳: 다 그린 뒤 열린 메뉴의 기준 단추를 새 단추로 옮긴다(NOTECOLS).
  function renderList() { renderListNow(); keepMenuTrigger(); askShownBodies(); }
  function renderTop() { fromTop = true; try { renderList(); } finally { fromTop = false; } } // 화면 맨 위에서 새로 그리는 때(보기 바꾸기·처음 읽음)
  // 목록 칸 채우기 한 곳. SPEEDNAV: 줄이 아주 많으면 화면 밖 줄은 브라우저가 그리지 않는다([파일] 큰 폴더와 같은 방식, basket.css) — 줄은 그대로 있어 고르기·키·끌기·찾기가 같다.
  // 채우기 전에 정한다(NFT1: 뒤에 정하면 태그 칸 폭을 재며 모든 줄을 한 번 다 배치했다).
  // 보기를 막 바꿨거나 처음 그릴 때(fromTop — 화면이 맨 위)는 줄이 아주 많으면 첫 화면 몇 쪽만 먼저 그리고, 나머지는 그림이 나간 뒤 이어서 아래에 붙인다(addRows). 보이는 줄의 자리·차례는 처음 그대로다.
  // 그 밖(고정·옮기기 등 그 자리에서 다시 그리기)은 스크롤 자리를 지키려고 한 번에 다 그린다.
  const ROWS_MANY = 300, ROWS_FIRST = 60, ROWS_NEXT = 150;
  let fromTop = false, restRows = null;
  const afterPaint = run => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); run(); }; c.port2.postMessage(0); });
  function putRows(rowsBox, head, rows, row, {tags = false} = {}) {
    rowsBox.toggleAttribute('data-nx-many', rows.length > ROWS_MANY);
    const now = fromTop && !query && rows.length > ROWS_MANY ? ROWS_FIRST : rows.length;
    rowsBox.innerHTML = head + rows.slice(0, now).map(row).join('');
    if (now < rows.length) { restRows = {box:rowsBox, rows, row, at:now, tags}; const mine = restRows; afterPaint(() => addRows(mine)); }
  }
  function addRows(mine, all = false) {
    if (!mine || mine !== restRows) return; // 그사이 다시 그렸음
    const last = mine.box.lastElementChild, end = all ? mine.rows.length : mine.at + ROWS_NEXT;
    mine.box.insertAdjacentHTML('beforeend', mine.rows.slice(mine.at, end).map(mine.row).join('')); mine.at = end;
    if (end >= mine.rows.length) restRows = null;
    if (mine.tags) { const fresh = []; for (let el = last?.nextElementSibling; el; el = el.nextElementSibling) fresh.push(el); fitListTags(mine.box, fresh); }
    askShownBodies();
    if (restRows) afterPaint(() => addRows(mine));
  }
  function renderListNow() {
    writtenDrawn = written.version();
    restRows = null; rowDots = rowDotsShown({touchPath:true}); // 줄마다 묻지 않고 그릴 때 한 번
    if (view !== 'folder') at = null;
    if (at && at !== OUTSIDE && !isPaneAt(at) && !folderById(at)) at = null;
    placeDetail();
    if (!wideList.matches) syncFolderLayer();
    let followTree = false, headRecent = false, headNew = false;
    const wide = wideList.matches, tree = host.querySelector('[data-nx-tree]'), rowsBox = host.querySelector('[data-note-rows]'), recentBox = host.querySelector('[data-nx-recent]');
    noteFind = query ? findFor('notes', findText) : null; noteHits = new Map();
    const m = query ? matches : null;
    list.classList.toggle('nx-wide', wide);
    paintViewSwitch();
    const chipsBox = host.querySelector('[data-nt-chips]');
    waiting = loaded && !viewReady();
    if (waiting) { paintWaiting(chipsBox, tree, recentBox, rowsBox); return; }
    const paneWait = view === 'folder' && !m && !paneReady(); if (paneWait) { waiting = true; bodies.fill({hurry:true}); } // 나무는 그대로, 안쪽 목록 칸만 회색 빈 줄
    chipsBox.hidden = view !== 'tag' && view !== 'comment' && view !== 'highlight' && !(view === 'list' && (pubChip() || listChipFolder())); if (chipsBox.hidden) chipsBox.replaceChildren();
    if (view === 'tag' || view === 'comment' || view === 'highlight' || view === 'calendar') {
      tree.hidden = true; tree.replaceChildren(); recentBox.hidden = true; recentBox.replaceChildren();
      if (view === 'tag') paintTagView(chipsBox, rowsBox, m); else if (view === 'comment') paintCommentView(chipsBox, rowsBox); else if (view === 'highlight') paintHighlightView(chipsBox, rowsBox); else paintCalendarView(rowsBox, m);
    } else if (view !== 'folder') {
      tree.hidden = true; tree.replaceChildren(); recentBox.hidden = true; recentBox.replaceChildren();
      // NOTE-머리한줄: 폰 [목록]도 머리 줄 '최근 ⌄' 아래에 같은 '최근' 상자(폴더 첫 화면과 같은 것 하나).
      // NTP-표: [폴더 ▾]로 폴더를 골랐으면 찾을 때와 같이 '최근' 상자를 두지 않는다(거른 목록만 — 시안 표 보기 가 폰).
      if (view === 'list' && !wide) headRecent = paintPhoneRecent(recentBox, m || (listFolderNow() ? () => true : null));
      if (view === 'list') paintListView(chipsBox, rowsBox, m);
      else { rowsBox.replaceChildren(); paintBoard(m); }
    } else if (wide) {
      tree.hidden = false;
      // S69-27(사용자 11/24 "폴더 밑에 바로 들어가있는 메모도 목록으로 보여야해 / 왼쪽은 목록 오른쪽에는 노트 내용"): 왼쪽 나무는 폰 나무·보드 왼쪽 목록과
      // 같은 treeRows — 하위 폴더 먼저, 그다음 그 폴더 노트(펼치면 보이고 접으면 숨음, 많으면 처음 FT_PREVIEW개 + 'n개 더 보기'). 노트를 누르면 오른쪽에 그 노트.
      const limit = id => moreSet.has(id ?? OUTSIDE) ? Infinity : FT_PREVIEW;
      // '폴더 없음'은 지금처럼 맨 아래 한 줄(누르면 오른쪽에 그 노트들) — 폴더가 아니라 나무 안에 펼치지 않는다(폰에서 펼쳐 둔 것도 여기서는 닫힌 채).
      const left = slotted(treeRows({folders, notes:placed(), folderOf, root:null, isOpen:id => id !== OUTSIDE && openSet.has(id), matches:m, isShut:id => findShut.has(id), sort:sortList, limit, subs:noteSubs(openSet)}).filter(r => r.type !== 'outside' && r.parent !== OUTSIDE));
      const outCount = listed().filter(isOutside).filter(n => !m || m(n)).length;
      // NOTE-폴더디자인통일(S70-82, 사용자 11/26 09:27 "파일쪽에 맞춰서"): 왼쪽 나무도 [파일] 왼쪽 나무처럼 둥근 상자(ftBoxHtml)로 묶는다 —
      // '최근' 상자 · 폴더 상자(폴더들 + '폴더 없음', 맨 위 단계 사이 구분선) · 저장한 글(운영자 기능일 때만)·휴지통 상자. 줄은 그대로 공용 줄이다.
      // NOTE-밑줄탭: 이 상자의 '밑줄'·'메모' 줄은 없앴다(노트 보기 [밑줄]·[메모]가 그 자리).
      const saved = m || pick.active ? '' : newsMarks.navHtml({tree:true, at}), special = m || pick.active ? '' : saved + noteTrash.navHtml({tree:true, at});
      // 찾는 중에는 맞는 것만: '최근'·저장한 글·휴지통·[+ 새 폴더] 줄은 폰처럼 두지 않는다. 맞는 노트가 하나도 없으면 나무는 비고, 알림은 목록 쪽 '맞는 노트 없음' 한 줄뿐이다.
      const folderRows = left.map(r => r.type === 'note' ? rowHtml({...r, tree:true, side:true}) : rowHtml(r, {tree:true})).join('') + (m && !outCount ? '' : outsideRowHtml({count:outCount}, {tree:true}));
      tree.innerHTML = m && !folderRows ? '' : (home.tabs().length && !m ? ftBoxHtml({body:home.treeHtml(at === null), label:home.tabs().map(id => id === FAVORITE ? FAVORITE_NAME : RECENT_NAME).join('·'), attrs:{'data-nx-box':'recent'}}) : '')
        + ftBoxHtml({body:folderRows, label:'노트 폴더', attrs:{'data-nx-box':'folders'}})
        + (special ? ftBoxHtml({body:special, label:saved ? '저장한 글·휴지통' : '휴지통', attrs:{'data-nx-box':'more'}}) : '') + (m ? '' : newFolderRowHtml());
      followTree = true; // 나무 칸 높이는 맨 끝에서 잰다(아래 followPane)
      // NOTE-최근5개: PC 처음(at null)은 오른쪽에 최근 5개(폴더가 있을 때). 찾는 중이면 지금처럼 맞는 노트 전부.
      // S69-68 UI-오른쪽목록펼치기(사용자 11/24 20:09 '오른쪽에서든 왼쪽이든 폴더를 클릭하면 폴더가 펼쳐지는거야'): 폴더 안이면 하위 폴더 줄도 그 자리에서 펼친다
      // (폰 나무와 같은 treeRows — 안의 하위 폴더·노트가 들여 보이고, 빈 폴더는 '빈 폴더' 한 줄). 펼침은 paneOpen(왼쪽 나무와 따로).
      const inFolder = !m && folderAt();
      // NOTE-폴더디자인통일(S70-82, 사용자 11/26 "파일쪽에 맞춰서"): 오른쪽 노트 목록도 [파일] 오른쪽 목록처럼 머리 줄(누르면 정렬·칸 너비 끌기) + 칸 줄.
      // 머리·칸·정렬·너비는 [목록] 보기와 같은 것 하나(보일 칸 view_prefs.note_cols, 정렬 note_list_sort, 너비 col_widths.notes) — 따로 두지 않는다.
      // 폴더 줄은 [파일]처럼 늘 위(하위 폴더 먼저), 노트만 머리 정렬을 따른다. '내가 정한 순서'(⋯ 메뉴)일 때는 그 순서 그대로(머리는 정렬 표시 없음).
      // NOR1: '내가 정한 순서'는 폴더마다 — 그 폴더 노트만 그 순서, 다른 폴더는 머리 정렬.
      const paneSort = list => (!query && list.length && folderManual(folderOf(list[0])) ? sortList(list) : paneListSort(list));
      const paneAt = paneFolderId(), manual = !m && paneAt !== undefined && folderManual(paneAt);
      const pc = paneWait || !m && isPaneAt(at) ? [] : !m && at === null && home.now() ? homeRowsAll() // V92-NT1(요청 3801번): PC 오른쪽 칸은 5개로 묶지 않고 다 보인다(칸 안 스크롤). 폰 상자는 5개·[더보기] 그대로.
        : inFolder ? reportGrouped(treeRows({folders, notes:listed(), folderOf, root:inFolder, isOpen:id => paneOpen.has(id), sort:paneSort, emptyRows:true, subs:noteSubs(paneOpen)}), inFolder).map(r => ({...r, tree:true, pane:true}))
        : paneRows({folders, notes:placed(), folderOf, at, matches:m && (n => m(n) && inFindAt(n)), sort:paneSort, subs:m ? null : noteSubs(paneOpen)}).map(r => ({...r, pane:true}));
      const favHere = !m && at === null && home.now() === FAVORITE; // 즐겨찾기는 새로 넣은 것이 위(머리 줄에 정렬 표시 없음)
      paintPaneCols(rowsBox, slotted(pc), {manual:manual || favHere}); if (favHere && !pc.length) rowsBox.innerHTML = favoriteEmptyHtml(); if (paneWait) rowsBox.innerHTML = waitHtml({rows:3, h:36});
      recentBox.hidden = true; recentBox.replaceChildren();
    } else {
      tree.hidden = true; tree.replaceChildren();
      // FOLDER-나무새기준(S51-12): 폰 첫 화면 = '최근' 상자 + 폴더 상자(폴더를 누르면 그 자리에서 하위 폴더·노트까지 펼침, 노트가 많으면
      // 처음 FT_PREVIEW개 + 'n개 더 보기'). 그 폴더만(at = 그 폴더, 라우터 한 겹)은 ⋯ [이 폴더로 들어가기], [‹]·뒤로 키로 펼친 자리 그대로 돌아온다.
      // 찾는 중이면 지금처럼 맞는 노트 전부, 폴더가 하나도 없으면 바로 노트 한 목록.
      const limit = id => moreSet.has(id ?? OUTSIDE) ? Infinity : FT_PREVIEW;
      let rows;
      if (!m && isPaneAt(at)) rows = [];
      else if (m || !folders.length) rows = paneRows({folders, notes:placed(), folderOf, at, matches:m, phone:true, sort:sortList, subs:m ? null : noteSubs(openSet)});
      else if (at === OUTSIDE) rows = paneRows({folders, notes:placed(), folderOf, at, phone:true, sort:sortList, subs:noteSubs(openSet)});
      else rows = reportGrouped(treeRows({folders, notes:placed(), folderOf, root:at, isOpen:id => openSet.has(id), sort:sortList, limit:at === null ? limit : () => Infinity, emptyRows:true, subs:noteSubs(openSet)}), at).map(r => ({...r, tree:true}));
      rows = slotted(rows);
      const boxed = !m && folders.length > 0;
      // 얇은 구분 줄은 폴더 목록과 같은 상자 안일 때만(따로 선 상자면 상자 테두리가 이미 나눈다 — 줄 두 겹 없음).
      // NOTE-밑줄탭: 폴더 아래 특별 줄 = '저장한 글'(운영자 기능일 때만) · 휴지통. 폴더와 같은 상자 안이면 얇은 구분 줄 하나를 앞에 둔다.
      const savedRow = !m && at === null && !pick.active ? newsMarks.navHtml() : '', trashRow = !m && at === null && !pick.active ? noteTrash.navHtml() : '';
      const news = savedRow + trashRow ? (boxed ? '<div class="nnm-sep" role="presentation" aria-hidden="true"></div>' : '') + savedRow + trashRow : '';
      const body = paneWait ? waitHtml({rows:3, h:36}) : rows.map(r => rowHtml(r)).join('');
      // NOTE-머리한줄: 맨 아래 '+ 새 폴더' 줄은 없앴다 — 같은 단추가 머리 줄 오른쪽 끝(폴더 첫 화면).
      rowsBox.toggleAttribute('data-nx-many', rows.length > ROWS_MANY);
      rowsBox.innerHTML = isPaneAt(at) && !m ? '' : boxed ? (at !== null ? focusBoxHtml(body) : ftBoxHtml({body:body + news, label:'노트 폴더'})) : body + (news ? ftBoxHtml({body:news, label:savedRow ? '저장한 글·휴지통' : '휴지통'}) : '');
      headRecent = at === null ? paintPhoneRecent(recentBox, m) : (recentBox.hidden = true, recentBox.replaceChildren(), false);
      headNew = boxed && at === null && canEditFolders() && !pick.active; // 옛 맨 아래 줄과 같은 조건(폴더 상자가 있을 때)
    }
    newsMarks.paint({at, query, phone:!wideList.matches, notes:query ? foundNotes().length : 0, folderView:view === 'folder', hlView:view === 'highlight', group:hlGroup});
    noteTrash.paint({at, query, phone:!wideList.matches, folderView:view === 'folder'});
    if (query && VIEWS.includes(view) && !findFolder()) rowsBox.insertAdjacentHTML('beforeend', lifeFoundRows().map(n => noteTreeRowHtml({type:'note', note:n}, {folderAttr:'nx-life-f', noteAttr:'nx-life', tag:lifeTag(n)})).join(''));
    paintWhere(); paintSelectBar(); paintMaking();
    // UI-칸폭끌기전수(요청함 10/30 10:29): PC [폴더]는 폴더 나무 | 노트 사이 경계를 끌어 폭을 바꾼다(공용 split-resize.js, 기본 30:70·나무 최소 180px).
    // 폭은 서버(view_prefs.split_ratio.notes)에 기억한다. 목록·포스트잇 보기와 폰에서는 경계가 숨는다.
    const nxBody = host.querySelector('[data-nx-body]');
    if (nxBody) mountSplitResize({container:nxBody, name:'notes', label:'노트 폴더와 노트 칸 폭 조절', columns:[
      {el:() => nxBody.querySelector(':scope>[data-nx-tree]'), varName:'--ds-split-list', minVar:'--ds-split-list-min', minFallback:180, share:30},
      {el:() => nxBody.querySelector(':scope>.nx-pane:not([hidden])') || nxBody.querySelector(':scope>[data-note-detail]:not([hidden])'), varName:'--ds-split-detail', minVar:'--ds-split-detail-min', minFallback:360, share:70}],
      query:SPLIT_QUERY, active:() => wideList.matches && view === 'folder' && nxBody.isConnected && !!nxBody.querySelector(':scope>[data-nx-tree]')?.getClientRects().length,
      // NFS1(요청 4114번, 사용자 결정 A+C): 노트가 열린 두 칸에서 ⤢ [전체 화면] = 폴더 나무 접기, 칸막이를 왼쪽 끝까지 끌어도 접힘(얇은 막대만).
      // 뒤로가기 한 번 = 두 칸으로, 노트를 닫으면 두 칸으로. 기억은 이번 접속만(서버에 두지 않음).
      fold:{btn:() => detail.querySelector('[data-note-full]'), label:'노트 폴더', drag:true, remember:false, back:'basket-notefull', when:() => splitOpen()}});
    host.querySelector('[data-nx-count]').textContent = loaded ? `노트 · ${query ? foundNotes().length : notes.length}` : '';
    paintPhoneHead({recent:headRecent, newFolder:headNew});
    if (loaded) {
      // UI-일기손질 ⑤: an empty note list stays empty (no guide sentence); only a search with no hit says so.
      const hits = query ? foundNotes().length + lifeFoundRows().length : notes.length;
      // [태그]·[메모] 보기는 자기 칸이 빈 줄을 말한다(태그 없음·메모 없음).
      status.innerHTML = query && !hits && view !== 'tag' && view !== 'comment' && view !== 'highlight' && view !== 'calendar' && !(view === 'folder' && newsMarks.hits(query)) ? emptyHtml('맞는 노트 없음') : '';
      status.toggleAttribute('data-basket-empty', !hits);
    }
    // UI-칸안스크롤하나로: PC 나무는 화면에 붙어 따라온다(따로 스크롤 없음). 칸 높이(창 끝까지)는 나무 위쪽 줄(읽는 중 빈 줄·위치 줄·선택 막대)이
    // 다 정해진 뒤 맨 끝에서 잰다. 원인(사실, TEST-노트폴더끌기굴리기안정화): 나무를 그리자마자 재면 처음 읽은 뒤 목록 위 회색 빈 줄(약 128px)이
    // 아직 남아 나무 위치를 그만큼 아래로 보고 높이를 짧게 정했고, 바로 뒤 빈 줄을 치워 나무가 올라가도 높이는 다음 그림 틀까지 짧았다
    // (그 사이 나무 아래 끝에 대고 끌면 끝이 아닌 자리라 저절로 굴러가지 않았다 — D3).
    if (followTree) followPane(tree, {top:8, reset:false});
    keepOpen();
  }
  // NOTE-펼침기억: 펼침이 바뀌었으면 서버 보기 설정에 둔다(펼치기·접기·들어가기·옮기기 모두 renderList를 거치므로 여기 한 곳). 보내기 묶음은 view-prefs.js 규칙 그대로.
  // NTR1: 펼침 묶음에는 하위 노트가 있는 노트 id도 든다(같은 칸 수 한도 안). 지운 폴더·하위 노트가 없어진 노트는 읽을 때 버린다.
  const isFolderId = id => !!folderById(id) || (noteParentReady() && notes.some(n => parentIdOf(n) === String(id).toLowerCase()));
  function seedOpen() {
    openSeeded = true;
    const got = readNoteOpen(viewPrefs.getNoteOpen?.(), isFolderId); // 지운 폴더 id는 여기서 버린다
    for (const id of got.tree) openSet.add(id);
    for (const id of got.pane) paneOpen.add(id);
    openSent = JSON.stringify(noteOpenValue(openSet, paneOpen, isFolderId));
  }
  function keepOpen() {
    if (!loaded || !openSeeded || !foldersReady || openRefused) return;
    const value = noteOpenValue(openSet, paneOpen, isFolderId), text = JSON.stringify(value);
    if (text === openSent) return;
    openSent = text; viewPrefs.setNoteOpen?.(value);
  }
  // NOTE-읽생기아이디어 ② [태그]: 위에 태그 칩(노트 수 많은 순), 아래 고른 태그의 노트(목록 보기와 같은 한 줄). 처음은 가장 많은 태그.
  // S67-48: 칩은 눌러 켜고 끈다 — 여러 개를 켜면 그 태그가 모두 붙은 노트만(그리고). 다 끄면 태그가 하나라도 있는 노트 전부. 폴더와 상관없이 모은다.
  // 잠긴 폴더 노트는 풀기 전에는 칩 수에도 줄에도 넣지 않는다.
  // NOTE-게시 ② [목록] 거르기: 게시 중인 노트가 있으면 칩 하나 '게시 중'(누르면 그 노트만, 다시 누르면 전체). 잠겨 가려진 노트는 세지 않는다.
  const pubNotes = () => notes.filter(n => notePub.isOn(n.id) && !pinLock.noteHidden(n));
  const pubChip = () => pubNotes().length > 0;
  // NTP-표: 고른 폴더(없어졌으면 없음)·그 폴더 표 설정·보일 속성 칸. 폴더를 고르지 않은 [목록]은 지금처럼 공통 칸만(view_prefs).
  const listFolderNow = () => (listFolder && folderById(listFolder) ? listFolder : null);
  const listTable = () => { const fid = listFolderNow(); return fid ? folderById(fid)?.table_view || null : null; };
  const listProps = () => { const fid = listFolderNow(); return fid ? tableProps(fid, folders, listTable()) : []; };
  const listPropOf = key => { const id = propColId(key); return id ? listProps().find(p => p.id === id) || null : null; };
  const inListFolder = (note, fid) => { const at = folderOf(note); return !!at && folderPath(folders, at).some(f => f.id === fid); };
  // NTP-표 ③-나 거르기(설계 3-1): 고른 폴더의 고르기·상태·체크·날짜 속성으로 거른다(폴더 table_view.filters — 서버). 조건끼리는 '그리고', 화면에서만 거른다.
  const filterProps = () => { const fid = listFolderNow(); return fid ? effectiveProps(fid, folders).filter(p => FILTER_TYPES.includes(p.type)) : []; };
  const listFilters = () => { const fid = listFolderNow(); return fid ? cleanFilters(listTable()?.filters, effectiveProps(fid, folders)) : []; };
  let filterProp = null; // 지금 연 값 메뉴의 속성 id(메뉴가 열린 동안만)
  const folderChipName = () => { const fid = listFolderNow(); return fid ? folderName(fid) || '폴더' : '전체'; };
  // [폴더 ▾] 자리: PC·펼친 폴드(600~)는 거르기 줄 칩, 폰은 얇은 머리 줄 단추(설계 3-1 폰 — 첫 노트 위에 빈 띠를 더하지 않음, NOTE-폰머리줄 시안 '가').
  const listChipFolder = () => folders.length > 0 && window.matchMedia(PROP_CELL_QUERY).matches;
  function paintListView(chipsBox, rowsBox, m) {
    const on = pubNotes().length;
    if (!on) pubOnly = false;
    if (listFolder && !listFolderNow()) listFolder = null; // 고른 폴더가 지워졌으면 '전체'로
    const fid = listFolderNow();
    if (on || listChipFolder()) {
      chipsBox.setAttribute('aria-label', '거르기');
      // NTP-표 3-1: 거르기 줄 맨 앞 [폴더 ▾](공용 ▾ 거르기 상자 .ds-pick — 아무것도 안 고르면 '전체', PILL-A), 그다음 [게시 중].
      const fprops = filterProps(), fl = listFilters(), propById = new Map(fprops.map(p => [p.id, p]));
      const filterChips = fid && fprops.length ? fl.map(f => propById.get(f.id) ? `<button type="button" class="ds-pick is-set nl-filter-chip" data-nt-filter="${esc(f.id)}" aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu"><span class="ds-pick-v">${esc(filterLabel(propById.get(f.id), f))}</span></button>` : '').join('')
        + `<button type="button" class="ds-chip nt-chip nl-filter-add" data-nt-filter-add aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu">+ 거르기</button>` : '';
      chipsBox.innerHTML = (listChipFolder() ? `<button type="button" class="ds-pick${fid ? ' is-set' : ''} nl-folder-chip" data-nt-folder aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu" aria-label="폴더 거르기: ${esc(folderChipName())}"><span class="ds-pick-k">폴더:</span> <span class="ds-pick-v">${esc(folderChipName())}</span></button>` : '')
        + (listChipFolder() ? filterChips : '')
        + (on ? `<button type="button" class="ds-chip nt-chip" data-nt-pub aria-pressed="${pubOnly}">게시 중<span class="nt-num" aria-label="노트 ${on}개">${on}</span></button>` : '')
        + (listChipFolder() ? '<span class="nl-chip-count" data-nl-chip-count></span>' : ''); // 시안 표 보기 가: 거르기 줄 오른쪽 끝 '노트 N'(아래에서 줄 수를 넣는다)
    }
    const filters = listFilters(), fprops = fid ? effectiveProps(fid, folders) : [], today = seoulDateKey();
    const keep = n => (!m || m(n)) && (!pubOnly || (notePub.isOn(n.id) && !pinLock.noteHidden(n))) && (!fid || inListFolder(n, fid)) && (!filters.length || (!pinLock.noteHidden(n) && matchFilters(n, filters, fprops, today)));
    const rows = listViewRows(pubOnly || fid ? keep : m, {sort:listSort()});
    // '노트 N'(PC 거르기 줄·폰 머리 줄)은 거르기(폴더·게시 중)나 맨 위 칸 찾기가 걸리면 지금 보이는 줄 수, 아니면 전체 노트 수 — 한 값을 두 자리가 같이 쓴다.
    // NOTE-목록찾기수(2026-12-28 사용 점검 #1): 찾는 중에도 전체 수를 보여 '안 걸러진다'로 읽혔다 — 찾는 중이면 맞은 줄 수.
    listCount = loaded ? (pubOnly || fid || m ? rows.length : notes.length) : null;
    const chipCount = chipsBox.querySelector('[data-nl-chip-count]'); if (chipCount) chipCount.textContent = listCount === null ? '' : `노트 ${listCount}`;
    mountListCols(rowsBox);
    const cols = [...listCols(), ...listProps().map(p => propColKey(p.id))]; const counts = paintMemos = cols.includes('memo') ? memoCounts() : null;
    if (rowsBox.style.getPropertyValue('--nl-grid') !== listGrid(cols)) rowsBox.style.setProperty('--nl-grid', listGrid(cols));
    putRows(rowsBox, rows.length ? listHeadHtml(cols) : loaded && (pubOnly || fid) ? emptyHtml('맞는 노트 없음') : '', rows, r => { paintMemos = counts; const html = rowHtml({...r, cols}); paintMemos = null; return html; }, {tags:cols.includes('tags')}); // 다 읽은 뒤에만 '없음'
    paintMemos = null;
    if (cols.includes('tags')) { fitListTags(rowsBox); watchListTags(rowsBox); } else tagFit?.disconnect();
  }
  // NTP-표: 고른 폴더의 표 설정 한 칸을 서버에 저장(주인 판정 함수). 화면은 먼저 바꿔 그리고, 실패하면 앞 값으로 되돌려 다시 그린다.
  // NOTECOLS(요청 4527번): 빨리 여러 번 바꾸면(칸 켜기·끄기를 잇달아) 앞 저장의 늦은 답이 뒤에 바꾼 화면 값을 덮어 끈 칸이 저절로 다시 켜졌다.
  // 폴더마다 저장을 한 줄로 세운다: 앞 저장이 끝난 뒤 그때 가장 새 값 하나만 보내고(서버도 차례대로 받는다), 화면은 마지막으로 바꾼 값 그대로 둔다.
  // 실패하면 서버가 마지막으로 받은 값으로 되돌린다(그 사이 더 새로 바꾼 것이 없을 때만).
  const tableSaves = new Map(); // 폴더 id → {seq, good: 서버가 받은 마지막 값, chain}
  async function saveListTable(patch) {
    const fid = listFolderNow(); if (!fid) return;
    const before = folderById(fid)?.table_view ?? null, next = patchTableView(before, patch);
    const slot = tableSaves.get(fid) || {seq:0, good:before, chain:Promise.resolve()}, seq = ++slot.seq; tableSaves.set(fid, slot);
    folders = folders.map(f => f.id === fid ? {...f, table_view:next} : f); renderList();
    const run = slot.chain.then(async () => {
      if (slot.seq !== seq) return; // 더 새로 바꾼 값이 뒤에 줄 서 있다 — 그것만 보낸다
      try { slot.good = await setNoteFolderTableView(fid, next, rt); if (slot.seq === seq) folders = folders.map(f => f.id === fid ? {...f, table_view:slot.good} : f); }
      catch (error) { if (slot.seq !== seq) return; folders = folders.map(f => f.id === fid ? {...f, table_view:slot.good} : f); renderList(); showToast(error?.message || '표 설정을 저장하지 못했어요.'); }
    });
    slot.chain = run; await run;
  }
  // NTP-표 칸 안 고치기(설계 3-1, PC·펼친 폴드 600~): 속성 칸을 한 번 누르면 그 값만 고치는 작은 떠 있는 칸(노트 열기 속성 줄과 같은 부품 paintNoteProps —
  // 고르기·상태는 고르기 칸, 날짜는 날짜 칸, 체크는 네모, 숫자·글은 한 줄 칸: Enter 저장·Esc 되돌림). 줄 나머지를 누르면 지금처럼 노트 열기.
  // 칸 안 누르기는 줄 고르기·끌기를 시작하지 않는다(mountReorder canStart·사각형 고르기 건너뜀). 저장은 노트 열기 속성 줄과 같은 saveNoteProps(읽은 판 조건).
  const PROP_CELL_QUERY = '(min-width:600px)';
  let cellPop = null;
  // discard: Esc — 고치던 값을 저장하지 않고 닫는다(칸을 치울 때 생기는 change를 저장으로 받지 않음). 바깥 누르기·Enter는 고친 값을 저장한다.
  function closeCellPop({focus = false, discard = false} = {}) {
    const pop = cellPop; if (!pop) return;
    pop.state.discard = discard; cellPop = null; pop.el.hidden = true; pop.el.querySelector('[data-nl-prop-box]')?.replaceChildren(); clearAnchored(pop.el);
    document.removeEventListener('pointerdown', pop.outside, true); pop.stopFollow?.();
    if (focus) host.querySelector(`[data-nx-note="${CSS.escape(pop.noteId)}"] [data-note-row]`)?.focus({preventScroll:true});
  }
  function openCellPop(cell) {
    const row = cell.closest('[data-nx-note]'), note = notes.find(n => n.id === row?.dataset.nxNote), prop = listPropOf(cell.dataset.nlCell);
    if (!note || !prop || pinLock.noteHidden(note) || busy) return false;
    closeCellPop();
    const el = host.querySelector('[data-nl-prop-pop]'), box = el.querySelector('[data-nl-prop-box]');
    el.hidden = false;
    const state = {discard:false};
    paintNoteProps(box, {entries:[{prop, value:note.props?.[prop.id] ?? null}], note, taken:numberTakenFor(note), save: async props => {
      if (state.discard) return;
      try {
        const saved = await saveNoteProps(note.id, {props, version:note.updated_at}, rt);
        notes = notes.map(n => n.id === note.id ? mergeNote(n, saved) : n);
        if (selected?.id === note.id) { selected = mergeNote(selected, saved); paintMeta(); }
        closeCellPop({focus:true}); renderList();
      } catch (error) { showToast(error?.message || '속성을 저장하지 못했어요.'); closeCellPop({focus:true}); renderList(); throw error; }
    }});
    placeAnchored(el, cell, {maxWidth:320, minHeight:0});
    const outside = e => { if (!el.contains(e.target) && !e.target.closest?.('[data-np-cell]')) closeCellPop(); };
    document.addEventListener('pointerdown', outside, true);
    cellPop = {el, noteId:note.id, outside, state};
    const input = box.querySelector('[data-np-in]'); input?.focus({preventScroll:true});
    // 고르기·날짜는 누르자마자 기기 고르기 창을 연다(한 번 더 누르지 않게). 못 열면(브라우저가 막음) 칸에 초점만.
    if (input?.tagName === 'SELECT' || input?.type === 'date') { try { input.showPicker?.(); } catch { /* 초점만 */ } }
    return true;
  }
  // NOTE-폴더디자인통일(S70-82): [폴더] 보기 넓은 화면 오른쪽 목록 = [목록] 보기와 같은 머리 줄·칸(listHeadHtml·listCellsHtml·mountListCols 한 곳).
  // 고정한 노트는 지금처럼 맨 위, 그다음 머리 정렬. 머리 줄은 [파일]처럼 줄이 하나라도 있으면 늘 있다(하위 폴더만 있어도) — 폴더를 펼쳐
  // 노트가 나타날 때 머리가 새로 끼어 줄이 밀리지 않게(두 번 누르기가 다른 줄에 떨어지지 않게, 표준 T8).
  function paneListSort(list) {
    const by = byListSort(listSort());
    return list.slice().sort((a, b) => (!!notePinnedAt(b) - !!notePinnedAt(a)) || by(a, b));
  }
  function paintPaneCols(rowsBox, rows, {manual = false} = {}) {
    const cols = listCols(), hasNotes = rows.some(r => r.type === 'note');
    mountListCols(rowsBox);
    const counts = paintMemos = cols.includes('memo') ? memoCounts() : null;
    if (rowsBox.style.getPropertyValue('--nl-grid') !== listGrid(cols)) rowsBox.style.setProperty('--nl-grid', listGrid(cols));
    const head = rows.length ? listHeadHtml(cols, {cur:manual ? null : undefined}) : '';
    putRows(rowsBox, head, rows, r => { paintMemos = counts; const html = rowHtml(r.type === 'note' ? {...r, cols} : r); paintMemos = null; return html; }, {tags:hasNotes && cols.includes('tags')});
    paintMemos = null;
    if (hasNotes && cols.includes('tags')) { fitListTags(rowsBox); watchListTags(rowsBox); } else tagFit?.disconnect();
  }
  // S69-97 노트 알림: 걸려 있으면 읽기 머리 한 줄 '알림 11/27(금) 09:00'(지난 것은 '지난 알림 …'), 누르면 고르기창.
  function paintAlarm() {
    const line = detail.querySelector('[data-note-alarm-line]'); if (!line || !selected) return;
    const text = alarmLine(selected); line.hidden = !text;
    const b = line.querySelector('[data-note-alarm-open]'); if (b) { b.textContent = text; b.setAttribute('aria-label', `${text} — 알림 바꾸기`); }
  }
  // V91-NM1 ② 읽기 머리 한 줄(옛 '게시 중 · 링크 복사 · 게시 멈춤'): 링크나 블로그가 켜져 있을 때만 칩 하나 '공유 중 · 링크 · 블로그'(누르면 [공유…] 창).
  const shareOnOf = note => ({linkOn:notePub.isOn(note.id), blogOn:noteBlog.isLive(note.id)});
  function paintPub() {
    const line = detail.querySelector('[data-note-pub-line]'); if (!line || !selected) return;
    const text = shareChipText(shareOnOf(selected));
    line.hidden = !text;
    line.innerHTML = text ? `<button type="button" class="ds-chip note-share-chip" data-note-share-chip aria-haspopup="dialog">${esc(text)}</button>` : '';
  }
  // NOTE-게시 ③: 게시할 때·게시 중 노트를 저장한 뒤 사진을 받는 사람 쪽에도 맞춘다(뒤에서, 화면을 막지 않음). 못 올린 사진만 한 줄로 알린다.
  function pubPhotos(note) {
    if (!note?.id || !notePub.isOn(note.id)) return;
    const owner = scope(), progress = photoProgress((text, o) => owner === scope() ? notify(text, o) : null);
    // BLP2: 새로 올릴 사진이 많으면 알림 줄에 '사진 올리는 중 n/전체'. 끝나면 닫는다(못 올린 사진이 있으면 그 알림이 이어받음).
    notePub.syncPhotos(note, {onProgress:(d, t) => progress.step(d, t)}).then(r => {
      progress.close();
      // BLP2: 한 글 한도를 넘은 사진은 다시 저장해도 채워지지 않으니 까닭을 따로 말한다.
      const left = (r?.failed || 0) - (r?.over || 0);
      if (owner === scope() && r?.failed) notify([left > 0 ? `사진 ${left}장은 링크에서 보이지 않아요. 노트를 다시 저장하면 다시 올려요.` : '',
        r.over ? `사진 ${r.over}장은 한 글 ${MIRROR_MAX}장을 넘어 링크에 올리지 않았어요.` : ''].filter(Boolean).join(' '), {error:true, record:false});
    }, () => { progress.close(); if (owner === scope()) notify('게시한 노트 사진을 맞추지 못했어요. 노트를 다시 저장해 주세요.', {error:true, record:false}); });
  }
  // V91-NM1 ② NOTE-공유하나로(이슈 3790, 확정 시안 docs/design/approved/note-share-one.html): 옛 [공유]·[공유 링크 만들기·링크 복사·게시 멈춤]·
  // [블로그에 게시·다시 게시·공개 끄기]를 [공유…] 한 줄 → 창 하나(note-share.js)로. 서버 길은 그대로: 링크 = notePub(owner RLS, note-publish.js),
  // 블로그 = noteBlog(blog-store.js). 잠근 폴더 노트는 새로 열지 않고 켜진 것만 끈다(pubMenu·blogMenu 계산 그대로). 한 번에 하나(pubBusy).
  let pubBusy = false;
  const sessionFail = (e, text) => notify(e?.status === 401 || e?.code === 'session_required' ? '로그인이 끝났어요. 다시 로그인해 주세요.' : text, {error:true, record:false});
  const shareViewOf = (note, pick = null) => sharePanelView({
    pub:{ready:notePub.isReady(), state:notePub.stateOf(note.id), locked:pinLock.noteInLockedFolder(note)},
    blog:noteBlog.panelState(note, {locked:pinLock.noteInLockedFolder(note)}), canShare:canShareLink(),
    marks:{counts:noteMarkCounts(note.id), pick:pick || {}, link:notePub.marksOf(note.id)}});
  function shareNote(note, trigger) {
    if (!note || pinLock.noteHidden(note)) return;
    const anchor = (trigger?.isConnected ? trigger : null) || detail.querySelector('[data-note-more]') || host;
    const id = note.id, cur = () => notes.find(n => n.id === id) || note;
    // 요청 5543번: 형광펜·댓글 목록과 링크의 켬 값을 받은 뒤에 연다('함께 넣기' 칸이 처음부터 최종 모양 — 늦게 켜지며 바뀌지 않게).
    void Promise.all([loadNoteMarks(), notePub.loadMarks()]).then(() => openNoteSharePanel(anchor, {
      view:pick => shareViewOf(cur(), pick),
      onSend:(value, pick = {}) => {
        if (value === 'text') {
          // 글만: 글자에는 색이 없어 댓글만 글 끝에 붙인다.
          const data = noteShareText(cur()), more = pick.comments ? noteCommentsText(id) : '';
          void shareNoteText(data && more ? {...data, text:`${data.text}\n\n${more}`} : data);
        }
        else if (value === 'html' || value === 'pdf') void shareNoteAs(value, cur(), pick);
      },
      onAct:(act, {board = '', anchor:at = anchor} = {}) => shareAct(act, cur(), {board, anchor:at})}));
  }
  async function shareAct(act, note, {board = '', anchor = null} = {}) {
    if (pubBusy || !note) return;
    const locked = pinLock.noteInLockedFolder(note), owner = scope();
    // 잠근 폴더 노트: 새로 열기(링크 열기·블로그 올리기)·복사는 하지 않는다. 끄기만.
    // 요청 5543번: 링크의 형광펜·댓글 켬 값(서버 저장). 잠근 폴더 노트는 끄기만(켜는 칸은 창이 흐리게 둔다 — 여기서 한 번 더 막는다).
    const withKey = act.startsWith('link-with-') ? act.slice(10) : '';
    if (withKey) {
      if (!notePub.isOn(note.id)) return;
      const on = !notePub.marksOf(note.id)[withKey];
      if (locked && on) return;
      pubBusy = true;
      try { await notePub.setMarks(note, withKey, on); }
      catch (e) { sessionFail(e, '링크 설정을 바꾸지 못했어요. 다시 시도해 주세요.'); }
      finally { pubBusy = false; if (owner === scope()) repaintNoteSharePanel(); }
      return;
    }
    if (locked && !['link-off', 'blog-off'].includes(act)) return;
    pubBusy = true;
    try {
      if (act === 'link-make') {
        try {
          if (!notePub.isOn(note.id)) { await notePub.publish(note); pubPhotos(note); }
          const copied = await notePub.copy(note).catch(() => false);
          notify(copied ? '링크를 열었어요 · 링크를 복사했어요' : '링크를 열었어요 · [링크 복사]로 보내세요', {record:false});
        } catch (e) { sessionFail(e, NOTE_SHARE_NOTE.linkFail); }
      } else if (act === 'link-copy') {
        try {
          const copied = await notePub.copy(note);
          if (copied && anchor?.isConnected) flashDone(anchor);
          notify(copied ? '링크를 복사했어요 · 메신저에 붙여 넣어 보내세요' : '복사하지 못했어요. 다시 눌러 주세요.', {error:!copied, record:false});
        } catch (e) { sessionFail(e, '링크를 복사하지 못했어요.'); }
      } else if (act === 'link-share') {
        // SHR2(요청 3960): 열린 링크 + 노트 제목을 기기 공유 창으로 — 기사 [공유]와 같은 공용 길(link-share.js: 폰 navigator.share · 폰 앱 다리 · 못 하면 복사).
        // 링크 값은 누를 때만 읽어 바로 넘기고 들고 있지 않는다(note-publish.js link). 링크가 닫혀 있으면 단추가 흐려 여기 오지 않는다.
        if (!notePub.isOn(note.id)) return;
        try { await shareArticleLink({title:note.title || '노트', url:await notePub.link(note)}); }
        catch (e) { sessionFail(e, '링크를 공유하지 못했어요.'); }
      } else if (act === 'link-off') {
        try { await notePub.stop(note); notify('링크를 닫았어요', {record:false}); }
        catch (e) { sessionFail(e, '링크를 닫지 못했어요. 다시 시도해 주세요.'); }
      } else if (act === 'blog-view' || act === 'blog-copy') {
        const url = noteBlog.url(note.id);
        if (!url) notify('블로그 주소를 찾지 못했어요.', {error:true, record:false});
        else if (act === 'blog-view') window.open(url, '_blank', 'noopener');
        else { const copied = await copyText(url).catch(() => false); if (copied && anchor?.isConnected) flashDone(anchor); notify(copied ? '블로그 주소를 복사했어요' : '복사하지 못했어요. 다시 눌러 주세요.', {error:!copied, record:false}); }
      } else if (act === 'blog-pick' || act === 'blog-up' || act === 'blog-again' || act === 'blog-off') {
        await noteBlog.act({'blog-pick':'make', 'blog-up':'up', 'blog-again':'again', 'blog-off':'off'}[act], note, {notify, anchor, board});
      }
    } finally {
      pubBusy = false;
      if (owner === scope() && !['link-copy', 'link-share', 'blog-view', 'blog-copy'].includes(act)) { if (selected) paintPub(); if (!selected || splitOpen()) renderList(); repaintNoteSharePanel(); }
    }
  }
  // HTML·PDF: 노트 읽기와 같은 그리기(paintDoc·마크다운·있는 그대로)로 화면 밖 칸에 그린 뒤 보드 내보내기 부품(note-board-export.js)으로 파일 하나.
  let noteFileBusy = false;
  async function shareNoteAs(kind, note, pick = null) {
    if (noteFileBusy) return;
    noteFileBusy = true;
    notify(NOTE_SHARE_NOTE.making, {record:false});
    let file = null;
    try {
      const ex = await import('./note-board-export.js');
      file = await withNoteBody(note, page => ex.snapshotFile(kind, ex.elementSnapshot(page), noteFileName(note.title, kind)), pick);
    } catch { notify(NOTE_SHARE_NOTE.failed, {error:true, record:false}); }
    finally { noteFileBusy = false; }
    if (file) await shareNoteFile(file);
  }
  async function withNoteBody(note, make, pick = null) {
    const wrap = document.createElement('div');
    wrap.className = 'basket-read note-read note-share-print';
    wrap.setAttribute('aria-hidden', 'true'); wrap.inert = true;
    wrap.style.cssText = 'position:fixed;left:-10000px;top:0;width:760px;pointer-events:none';
    const page = document.createElement('div');
    page.style.cssText = 'padding:24px;background:var(--kptu-surface);color:var(--kptu-ink)';
    const head = document.createElement('h1');
    head.style.cssText = 'margin:0 0 12px;font-size:20px;line-height:1.35';
    head.textContent = note.title || '노트';
    const box = document.createElement('div'); box.className = 'basket-read-text';
    page.append(head, box); wrap.append(page); host.append(wrap);
    try {
      const raw = note.raw_text || '';
      if (!paintDoc(box, note, {rt})) {
        if (raw && noteMarkdown(note)) { if (!(await paintMarkdownPhotos(box, note, {rt}))) await renderMarkdownInto(box, raw, {}); }
        else showPlainText(box, raw);
      }
      await paintNoteMarks(box, note.id, pick); // 요청 5543번: 고른 형광펜·댓글을 보낼 글 사본 위에(링크를 받은 화면과 같은 그리기)
      // 글 속 사진이 다 뜰 때까지(못 뜬 사진은 빈 자리) — 10초 안.
      for (const end = Date.now() + 10000; Date.now() < end;) {
        if (!box.querySelector('[data-img-state="loading"]') && [...box.querySelectorAll('img')].every(img => img.complete)) break;
        await new Promise(r => setTimeout(r, 150));
      }
      // 이슈 5549번: 화면에서 가로로 밀어 보는 넓은 표는 파일에서 밀 수 없으니(PDF) 그만큼 종이를 넓혀 오른쪽 칸까지 담는다.
      const over = Math.max(0, ...[...box.querySelectorAll('.ed-table-wrap,.ed-photo-row')].map(el => el.scrollWidth - el.clientWidth));
      if (over > 1) wrap.style.width = `${760 + over}px`;
      return await make(page);
    } finally { wrap.remove(); }
  }
  function paintTagView(chipsBox, rowsBox, m) {
    const groups = tagGroups(notes.filter(n => (!m || m(n)) && !pinLock.noteHidden(n)));
    if (!tagTouched && !tagSel.some(k => groups.some(g => g.key === k))) tagSel = groups[0] ? [groups[0].key] : [];
    const on = tagSel.filter(k => groups.some(g => g.key === k));
    chipsBox.setAttribute('aria-label', '해시태그');
    chipsBox.innerHTML = groups.map(g => `<button type="button" class="nt-chip" data-nt-tag="${esc(g.key)}" aria-pressed="${on.includes(g.key)}">#${esc(g.tag)}<span class="nt-num" aria-label="노트 ${g.count}개">${g.count}</span></button>`).join('')
      + (on.length > 1 ? `<button type="button" class="ds-chip nt-chip nt-clear" data-nt-clear aria-label="선택한 태그 ${on.length}개 선택 해제">선택 해제</button>` : '');
    chipsBox.hidden = !groups.length;
    const pass = note => (!m || m(note)) && !pinLock.noteHidden(note) && (on.length ? on.every(k => noteHasTag(note, k)) : tagsOfNote(note).length > 0);
    const rows = groups.length ? listViewRows(pass) : [];
    putRows(rowsBox, rows.length ? '' : emptyHtml(!groups.length ? (m ? '맞는 노트 없음' : '태그 없음') : '선택한 태그가 모두 붙은 노트 없음'), rows, r => rowHtml(r));
  }
  // NOTE-달력보기 [달력]: 노트 날짜 칸에(NOTE-날짜3가지) 그날 노트 수, 날짜를 누르면 아래에 그날 노트 줄(목록 보기와 같은 rowHtml — 잠긴 폴더 노트는 '잠김',
  // 누르면 잠금 풀기 창). 찾는 중이면 맞는 노트만 센다. 고른 날 글자 단추에 초점을 되돌려 키보드로 이어서 고른다.
  // NTP-달력(요청 3640번 ④, 설계 4절 가, 사용자 결정 '추천안 그대로'): 달 제목 줄 오른쪽 [폴더 ▾](목록과 같은 고른 폴더 — 이번 접속만)와, 폴더를 골랐고 그 폴더에
  // 날짜 속성이 있으면 '기준: 노트 날짜 ▾'(그 속성 고르기, 폴더 table_view.cal_key — 서버). 기준이 속성이면 그 값 날짜에 놓고, 값이 없는 노트는 달력 아래 '날짜 없음 n'.
  // 기준은 그리기 전에 정한다(폴더 표 설정은 폴더 목록과 함께 이미 읽음 — 그린 뒤 바뀌는 깜박임 없음).
  const calDateProps = fid => (fid ? effectiveProps(fid, folders).filter(p => p.type === 'date') : []);
  const calKeyNow = () => { const fid = listFolderNow(), key = fid ? folderById(fid)?.table_view?.cal_key : null; return key && calDateProps(fid).some(p => p.id === key) ? key : null; };
  function paintCalendarView(rowsBox, m) {
    const keep = rowsBox.contains(document.activeElement) ? document.activeElement : null;
    const focus = keep?.dataset?.ntCalNav ? `[data-nt-cal-nav="${keep.dataset.ntCalNav}"]` : keep?.dataset?.ntCalDay ? '[data-nt-cal-day][aria-pressed="true"]' : keep?.hasAttribute?.('data-nt-folder') ? '[data-nt-folder]' : keep?.hasAttribute?.('data-nt-cal-key') ? '[data-nt-cal-key]' : '';
    if (listFolder && !listFolderNow()) listFolder = null;
    const fid = listFolderNow(), key = calKeyNow(), prop = key ? calDateProps(fid).find(p => p.id === key) : null;
    const shown = notes.filter(n => (!m || m(n)) && (!fid || inListFolder(n, fid)));
    const dayOf = key ? n => (pinLock.noteHidden(n) ? '' : propDayKey(key)(n)) : noteDayKey;
    const byDay = notesByDay(shown, dayOf), undated = key ? shown.filter(n => !dayOf(n)).length : 0;
    const tools = (folders.length ? `<button type="button" class="row-act nt-cal-tool" data-nt-folder aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu" aria-pressed="${!!fid}" aria-label="폴더 거르기: ${esc(folderChipName())}">${esc(window.matchMedia(PROP_CELL_QUERY).matches ? `폴더: ${folderChipName()}` : fid ? folderChipName() : '폴더')}<span aria-hidden="true"> ▾</span></button>` : '')
      + (fid && calDateProps(fid).length ? `<button type="button" class="row-act nt-cal-tool" data-nt-cal-key aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu" aria-label="달력 기준 날짜: ${esc(prop?.name || '노트 날짜')}">기준: ${esc(prop?.name || '노트 날짜')}<span aria-hidden="true"> ▾</span></button>` : '');
    rowsBox.innerHTML = noteCalendarHtml({month:calMonth, selectedDay:calDay, todayKey:seoulDateKey(), byDay, noneHtml:loaded ? emptyHtml(m ? '맞는 노트 없음' : key ? '이날 노트 없음' : '이날 쓴 노트 없음') : '', // 다 읽은 뒤에만 '없음'
      rowsHtml:list => list.map(note => rowHtml(listRowOf(note))).join(''), tools,
      // NTP-달력2: PC·펼친 폴드는 칸 안에 제목 3줄까지. 기록 노트(날짜는 기록이 정함)·잠긴 폴더 노트는 끌 수 없다(손잡이 없음).
      titles:window.matchMedia(PROP_CELL_QUERY).matches, titleOf:n => (pinLock.noteHidden(n) ? '잠김' : noteLineTitle(n)), canDrag:n => !isRecordLineNote(n) && !pinLock.noteHidden(n),
      after:undated ? `<p class="nt-cal-undated" data-nt-cal-undated>${esc(prop.name)} 없음 ${undated}</p>` : ''});
    if (focus) rowsBox.querySelector(focus)?.focus({preventScroll:true});
  }
  // S69-94 NOTE-메모통일 [메모] 모아 보기(옛 [댓글]): 노트·읽을 거리·저장한 글에 남긴 모든 메모 한 목록(최근 쓴 순), 출처 칩(전체·노트·읽을 거리·저장한 글)으로 거른다.
  // 줄 = [밑줄] 보기와 같은 흰 카드 안 공용 줄(MML1, memo-lines.js): 색 막대 + 메모 글(여러 줄) + 인용 한 줄 + '종류 · 날짜 · 원문 제목' + ⋯. 누르면 그 원문을 열고 그 메모로 내려가 칠한다(memo-open.js).
  // 원문이 없으면(삭제된 글) 메모는 남고 '원래 기록이 없어요'(링크만 꺼짐). 잠긴 폴더 노트의 메모는 글·제목 대신 '잠김'(누르면 잠금 풀기).
  // T17(요청 4824번): 삭제한 노트의 메모는 목록·칩 수에서 함께 빠지고 되살리면 돌아온다(서버에서 지우지 않음). 생활 노트도 있는 노트다.
  const memoNote = m => notes.find(n => n.id === m.target_id) || lifeNotes.find(x => x.note.id === m.target_id)?.note || null;
  const shownMemos = () => { const live = new Set([...notes, ...lifeNotes.map(x => x.note)].map(n => n.id)); return memosNow().filter(m => m.target_type !== 'note' || live.has(m.target_id)); };
  const noteMemoTitle = m => { const n = memoNote(m); return n ? lineTitle(n) : m.target_title; };
  const noteMemoExists = m => (m.target_type === 'note' ? !!memoNote(m) : memoExists(m));
  // S69-95: 텔레그램 메모는 텔레그램 잠금이 걸려 있으면 가린다(누르면 그 자리 잠금 풀기 창 — memo-thread.js data-lock-here).
  const noteMemoHidden = m => (m.target_type === 'note' ? pinLock.noteHidden(memoNote(m)) : memoLocked(m));
  function paintCommentView(chipsBox, rowsBox) {
    chipsBox.setAttribute('aria-label', '댓글 출처');
    chipsBox.hidden = false;
    const st = memoState(), all = shownMemos();
    memoGroup = keepMemoGroup(memoGroup, all);
    chipsBox.innerHTML = memoChipsHtml(memoGroupsPresent(all), memoGroup);
    if (!st.loaded) { rowsBox.innerHTML = waitHtml({rows:3, h:40}); return; }
    if (!st.ready) { rowsBox.innerHTML = emptyHtml(st.missing ? '댓글은 준비 중이에요.' : '댓글을 읽지 못했어요.'); return; }
    const rows = memoRows(all, {group:memoGroup, query, titleOf:noteMemoTitle, hidden:noteMemoHidden});
    rowsBox.innerHTML = rows.length ? `<div class="memo-lines nh-list nw-card nnm-card" data-memo-lines>${rows.map(m => memoRowHtml(m, {titleOf:noteMemoTitle, exists:noteMemoExists, hidden:noteMemoHidden})).join('')}</div>`
      : emptyHtml(query ? '맞는 댓글 없음' : '댓글 없음 · 노트·읽을 거리·저장한 글 아래 [댓글 남기기]');
  }
  // NOTE-밑줄탭 [밑줄] 모아 보기: 위 출처 칩([메모] 보기와 같은 칩 꼴·개수), 아래 밑줄 목록은 note-news-marks.js가 그린다([폴더] 옛 '밑줄' 줄 목록과 같은 줄).
  // 칩은 밑줄 목록을 읽은 뒤에만(그 전에는 칩 자리를 비워 둔 채 — 목록 자리는 회색 빈 줄).
  function paintHighlightView(chipsBox, rowsBox) {
    chipsBox.setAttribute('aria-label', '밑줄 출처');
    chipsBox.hidden = false;
    rowsBox.replaceChildren();
    hlGroup = newsMarks.keepGroup(hlGroup);
    const groups = newsMarks.hlGroups();
    chipsBox.innerHTML = groups ? memoChipsHtml(groups, hlGroup, {attr:'data-hl-group'}) : '';
  }
  // [메모] 줄 누르기: 노트 메모는 이 화면에서 그 노트를 열고 그 메모로, 그 밖은 그 원문 화면으로(memo-open.js).
  function openMemoLine(id) {
    const m = memosNow().find(x => x.id === id); if (!m) return;
    if (memoLocked(m)) return; // 잠금 풀기 창은 줄의 data-lock-here가 먼저 띄운다
    if (noteMemoHidden(m)) { pinLock.askNotes(); return; }
    openMemoSource(m, {exists:noteMemoExists, inPlace:o => { if (o.type !== 'note') return false; if (!openLife(o.id)) open(o.id); return true; }});
  }
  // MML1: [메모] 보기 줄 ⋯·우클릭·꾹 누르기 = 메모 줄 메뉴(원문에서 보기 = 위 줄 누르기와 같은 길 · 메모 수정 · 복사 · 삭제 — memo-lines.js 한 곳).
  bindMemoLines(host.querySelector('[data-note-rows]'), {openLine:openMemoLine, exists:noteMemoExists});
  // 폭이 바뀌면(폴드 접기·펴기) 두 칸 ↔ 한 화면도 다시 정한다(열린 노트는 그대로).
  // 요청 5553번: 읽던 문장도 그대로(fold-spot.js) — 노트는 두 칸에서도 화면이 굴러가 줄바꿈만 바뀌는데, 접고 펼 때마다 자리가 몇 문단씩 밀렸다.
  const readingAt = foldSpot({query:wideList, box:() => null, text:() => readBox(), key:() => (selected && !editing ? selected.id : '')});
  const rowsAt = foldRows({query:wideList, key:el => el.dataset.nxNote, rows:() => (selected || list.hidden ? [] : [...host.querySelectorAll('[data-note-rows] [data-nx-note]')].filter(el => el.getClientRects().length))});
  wideList.addEventListener?.('change', () => { if (loaded) renderList(); else placeDetail(); readingAt.restore(); rowsAt.restore(); });
  // STAB131: 목록을 읽는 사이 노트를 열거나 닫으면(epoch가 옮겨짐) 그 읽기를 통째로 버려, 열린 노트도 뒤로 간 목록도 옛 글로 남았다.
  // 그사이 열기·닫기만 있었고(shown) 노트가 하나도 바뀌지 않았으면(같은 notes) 읽은 것을 그대로 쓰고, 아니면(고치는 중·저장함) 노트를 닫을 때 다시 읽는다(missedRead).
  let shown = 0, lastRead = 0, missedRead = false;
  const readSeen = () => JSON.stringify([selected, noteParentReady() ? childrenOf(notes, selected.id).map(k => [k.id, noteLineTitle(k)]) : null]);
  const lateSent = new Map(); // BIZ-저장먼저닫기 2차: 목록에 아직 없던 새 노트의 뒤 올리기가 끝남(id → 글을 고쳤는지)
  // NFT1 곁가지(폴더 나무의 모양과 상관없는 것)는 목록과 나란히 묻고, 오는 대로 제자리에 반영한다(sideArrived).
  // groups: 사업 보고 종류(NTK1), making: '요약 만드는 중', pub: 게시·블로그, memos, marks: 밑줄·저장한 글, trash: 휴지통 수.
  function readSides(owner) {
    const seen = new Set(sideKnown), was = sideSigs();
    const side = (key, read) => Promise.resolve().then(read).catch(() => {}).then(() => { if (owner !== scope()) return; sideKnown.add(key); sideArrived(key, seen.has(key) ? was[key] : null); });
    sideRun = {
      groups:side('groups', async () => { const got = await readReportGroups(rt); if (owner !== scope()) return; reportMeetings = got.meetings; reportReady = got.ready; if (got.ready) askReportGroupAi(reportMeetings, rt); }), // NTK1 ③: 규칙으로 못 정한 보고는 서버 AI가 뒤에서(다음에 열 때 반영)
      making:side('making', summaryMakingKnown),
      pub:side('pub', () => Promise.all([notePub.load().catch(() => {}), noteBlog.load()])),
      memos:side('memos', () => loadMemos({force:true})),
      marks:side('marks', () => newsMarks.load()),
      trash:side('trash', () => noteTrash.load()),
    };
  }
  // 다시 읽은 곁가지가 지금 보기의 줄을 바꿨는지 가리는 표시(같으면 다시 그리지 않는다).
  const sideSigs = () => ({groups:JSON.stringify([...reportMeetings]), pub:notes.filter(n => notePub.isOn(n.id)).map(n => n.id).join(), memos:memosNow().map(m => m.id + m.updated_at + m.body).join()});
  function sideArrived(key, was) {
    if (!loaded || selected && !splitOpen()) return;
    if (waiting) { if (viewReady()) renderTop(); return; }
    if (marksRun) return; // 목록을 아직 그리는 중(곧 한 번 그린다)
    if (key === 'marks' && dragging && writtenStale()) return; // marksChanged가 놓은 뒤에 그린다
    if (key === 'trash' || key === 'marks') { if (view === 'folder' && !isPaneAt(at) && !query && !writtenStale()) paintSideCounts(); else if (view === 'highlight' || view === 'folder' && writtenStale() || isPaneAt(at)) renderList(); return; }
    const now = sideSigs()[key]; if (was === null || was === now || dragging) return;
    if (key === 'groups' ? view === 'folder' && !!folderAt() : key === 'memos' ? !!query || view === 'comment' || view === 'list' && listCols().includes('memo') : key === 'pub' && view === 'list') renderList();
  }
  // 나무 맨 아래 '저장한 글'·'휴지통' 줄의 수만 제자리에서(줄은 그대로 — 수는 이름 뒤라 다른 것이 밀리지 않는다).
  function paintSideCounts() {
    const tree = wideList.matches, box = document.createElement('div');
    box.innerHTML = newsMarks.navHtml({tree, at}) + noteTrash.navHtml({tree, at});
    for (const sel of ['[data-nx-news-item]', '[data-nx-trash-item]']) {
      const next = box.querySelector(sel), now = host.querySelector(`[data-note-list] ${sel}`); if (!next || !now || next.outerHTML === now.outerHTML) continue;
      const a = now.querySelector('.ft-num'), b = next.querySelector('.ft-num');
      if (a && b) a.replaceWith(b); else if (a) a.remove(); else if (b) now.querySelector('.ft-name')?.after(b);
    }
  }
  // 연결: 열린 노트의 연결 칩에만 쓴다. 전부는 뒤에서 한 번, 아직이면 여는 노트 것부터(readLinksOf). 그사이 따로 읽은 노트 것은 전부 읽기가 덮지 않는다.
  let linkRun = 0;
  const setLinks = (ids, rows) => { const set = new Set(ids); links = [...links.filter(l => !set.has(l.note_id)), ...rows]; };
  function readLinksOf(id) {
    const going = linkOne.get(id); if (going && going !== true && !linksKnown) return going;
    const owner = scope(), flight = readNoteLinks([id], rt).then(rows => { if (owner !== scope() || linkOne.get(id) !== flight) return; setLinks([id], rows); linkOne.set(id, true); }, error => { if (linkOne.get(id) === flight) linkOne.delete(id); throw error; });
    linkOne.set(id, flight); return flight;
  }
  async function readAllLinks(owner) {
    const run = ++linkRun; if (linksKnown) for (const [id, v] of [...linkOne]) if (v === true) linkOne.delete(id);
    const ids = notes.map(n => n.id), rows = await readNoteLinksAgain(ids, rt).catch(() => null);
    if (run !== linkRun || owner !== scope()) return;
    if (!rows) return; // 못 읽었으면 여는 노트마다 따로 읽는다(linksKnown 그대로)
    const mine = () => JSON.stringify(links.filter(l => l.note_id === selected?.id)), was = mine();
    const here = new Set(notes.map(n => n.id)), apart = new Set(linkOne.keys());
    links = [...rows.filter(l => here.has(l.note_id) && !apart.has(l.note_id)), ...links.filter(l => apart.has(l.note_id))]; linksKnown = true;
    if (selected && !editing && !busy && mine() !== was) paintMeta();
  }
  // 목록(가벼운 줄)을 새로 읽어 화면 자료로 — 바뀌지 않은 노트는 받아 둔 글을 이어 쓰고, need()의 노트는 글까지 받은 뒤 돌아온다.
  async function readAgain(owner, need = () => [], still = () => true) {
    const rows = await freshRead(() => readNoteList(rt));
    if (owner !== scope() || !still()) return;
    putNotes(rows); bodies.fill(); await bodies.need(need());
  }
  function putNotes(rows) { carryBodies(rows, [...notes, ...lifeNotes.map(x => x.note)]); takeNotes(rows); bodiesFailed = false; bodies.track([...notes, ...lifeNotes.map(x => x.note)]); }
  const sameRows = rows => { const light = n => { const {raw_text:_, doc:__, body_at:___, ...rest} = n; return rest; }; const had = [...notes, ...lifeNotes.map(x => x.note)], by = new Map(had.map(n => [n.id, n])); return rows.length === had.length && rows.every(n => by.has(n.id) && JSON.stringify(light(n)) === JSON.stringify(light(by.get(n.id))) && (!hasBody(n) || n.raw_text === by.get(n.id).raw_text && JSON.stringify(n.doc ?? null) === JSON.stringify(by.get(n.id).doc ?? null))); };
  // back: 다른 화면에서 돌아옴 — 서버 목록이 지금 그려진 것과 같으면 다시 그리지 않는다(보이던 그대로).
  // late: 처음 그릴 때 쓴 목록(다른 창이 받아 둔 것)이 서버와 달라 뒤에서 맞춘 것으로 다시 그림 — 보던 자리·연 노트는 그대로, 곁가지는 다시 묻지 않는다.
  function redrawLate(owner) {
    if (owner !== scope() || !loaded) return;
    if (dragging || host.classList.contains('re-active') || busy) { setTimeout(() => redrawLate(owner), 300); return; } // 끌거나 저장하는 중에는 끝난 뒤에
    if (editing) missedRead = true; else void refresh({back:true, late:true});
  }
  async function refresh({back = false, late = false} = {}) {
    if (busy) return;
    let foldersAt = folders;
    const run = ++epoch, owner = scope(), shownAt = shown, had = notes; lastRead = run; missedRead = false;
    if (!loaded) openSeeded = false; // 처음 읽기(또는 계정·작업공간을 바꾼 뒤) — 받은 펼침 설정으로 다시 채운다
    // S71-74 UI-덮어쓰기땜질없애기(사용자 11/26 "노트 탭 누르면 화면 깜빡임 / 옛 화면 위를 현재 화면이 덮어씀"): 읽는 동안 목록 위에
    // '…' 한 줄(글줄 기다림)을 두지 않는다. 그 줄이 최근·폴더 목록을 한 줄 밀었다가 다 읽으면 사라져 목록이 위로 올라붙었다(PR 610 '불러오는 중…' 줄 → PR 1447 '…').
    // 이미 그린 목록이 있으면 그대로 두고 기다림 표시도 띄우지 않으며(SPEEDNAV 12/20 — 다시 들어올 때마다 '읽는 중'으로 보였다), 처음 읽을 때는 목록 자리에 회색 빈 줄(waitHtml) — 다 읽으면 그 자리에 목록이 한 번 그려진다.
    if (!waiting) { status.innerHTML = loaded ? '' : waitHtml({rows:3, h:36}); host.querySelector('[data-note-retry]').hidden = true; }
    marksRun = run;
    const ahead = loaded ? null : {drawn:false, changed:false}; // 처음 그리기: 앱이 가진 노트 목록이 있으면 판을 기다리지 않고 그것으로(나가는 데이터 05)
    try {
      // NFT1(요청 4855번): 나무의 최종 모양에 필요한 것만 함께 기다린다 — 폴더 목록·가벼운 노트 줄(개수·날짜·고정)·잠금·'저장한 글' 줄이 있는지.
      // 폴더 안에서 시작하면 그 안의 종류 묶음·'요약 만드는 중' 줄까지. 나머지 곁가지와 글은 뒤에서(전에는 열 가지와 노트 글 전부를 다 받은 뒤에야 그렸다).
      const asked = pendingOpen, early = asked && !loaded ? readNoteBodies([asked], rt).catch(() => []) : null; // 바로 열 노트는 글도 나란히
      // 이슈 4876번: 제목이 글에서 나오는 줄의 글도 목록과 나란히(미리 보낸 첫 읽기에는 함께 붙어 온다) — 첫 나무 직후 폴더를 펼쳐도 제목이 함께 보이게.
      let sent = takeFirstRead();
      const titles = loaded ? null : sent?.titles || readTitleBodies(rt); titles?.catch(() => {});
      if (asked) readLinksOf(asked).catch(() => {});
      if (!late) readSides(owner); const inFolder = !!(pendingFolder || at);
      let [rows, fold] = await Promise.all([freshRead(() => { const got = sent; sent = null; return got || readNoteList(rt, ahead ? {onFresh:() => { ahead.changed = true; if (ahead.drawn) redrawLate(owner); }} : {}); }), freshRead(() => readNoteFolders(rt)), pinLock.ready(), newsMarks.known().then(() => written.load()), viewPrefs.load?.(), ...(inFolder ? [sideRun.groups, sideRun.making] : [])]);
      if (owner !== scope()) { if (marksRun === run) marksRun = 0; return; }
      // NOTE-새폴더바로: 읽는 사이 이 화면이 폴더를 만들거나 고쳤으면(folders는 고칠 때마다 새 배열) 받은 폴더 목록은 그 전 것일 수 있다 — 폴더만 다시 읽는다.
      while (fold.ready && lastRead === run && folders !== foldersAt) { foldersAt = folders; fold = await freshRead(() => readNoteFolders(rt)); if (owner !== scope()) { if (marksRun === run) marksRun = 0; return; } }
      const moved = run !== epoch, latest = lastRead === run; // latest: 더 새 읽기가 없다
      if (moved && !(latest && loaded && epoch - run === shown - shownAt && notes === had && !editing && !busy)) { if (marksRun === run) marksRun = 0; if (latest) missedRead = true; return; }
      const seen = selected ? readSeen() : '', same = back && loaded && !waiting && !pendingFolder && !pendingOpen && foldersReady && fold.ready && JSON.stringify(fold.folders) === JSON.stringify(allFolders) && !writtenStale() && sameRows(rows);
      foldersReady = fold.ready; foldersMissing = !!fold.missing;
      if (!same) { takeFolders(fold.ready ? fold.folders : foldersFromNames(rows)); putNotes(rows); }
      for (const [id, text] of [...lateSent]) if (notes.some(n => n.id === id)) { lateSent.delete(id); void rereadSent(id, text); }
      loaded = true; decideHome();
      if (early) bodies.put(await early);
      if (owner !== scope()) return;
      const untitled = notes.filter(n => !titleKnown(n)).map(n => n.id);
      if (titles) bodies.join(untitled.slice(0, TITLE_BODIES), titles);
      bodies.fill({first:untitled});
      void readAllLinks(owner);
      if (moved || late && selected) { // 그사이 사람이 연 노트·자리는 그대로 두고 글만 새로 읽은 것으로 — 열린 노트는 바뀐 것이 있을 때만 다시 그린다
        if (marksRun === run) marksRun = 0;
        if (selected) { await bodies.need(openIds(selected.id)); if (owner !== scope() || lastRead !== run || !selected) return; if (editing) return; selected = findNote(selected.id) || selected; }
        renderList();
        if (selected && readSeen() !== seen) { paintRead(); paintMeta(); }
        return;
      }
      // 주소로 바로 여는 노트(새로고침 제자리 등): 그 노트를 열 것이 다 온 뒤에 그린다 — 목록이 먼저 보였다 노트로 바뀌지 않게.
      if (pendingOpen && notes.some(n => n.id === pendingOpen) && !canOpen(pendingOpen)) {
        await makeOpen(pendingOpen).catch(() => {});
        if (owner !== scope() || lastRead !== run || selected || busy) { if (marksRun === run) marksRun = 0; if (owner === scope() && lastRead === run && !selected) renderList(); return; }
      }
      if (marksRun === run) marksRun = 0;
      if (!openSeeded && foldersReady) seedOpen(); // NOTE-펼침기억: 그리기 전에 펼침을 채워 접힌 모양이 한 번도 보이지 않게
      // NAV-새로고침제자리: the folder entered before a reload (?folder=) is entered again once the folders are read.
      if (pendingFolder) { const id = pendingFolder; pendingFolder = null; if (id === OUTSIDE || isPaneAt(id) || folderById(id)) enter(id, {focus:false, picked:false}); else renderTop(); } else if (!same) { if (had.length) renderList(); else renderTop(); }
      if (pendingOpen) { const id = pendingOpen; pendingOpen = null; if (notes.some(n => n.id === id)) { hlReveal = takeNoteMark(id) || hlReveal; open(id); } else if (openLife(id)) return; } // READ-밑줄다시보기: 다른 화면이 연 노트 밑줄이면 그 자리로
    } catch {
      if (marksRun === run) marksRun = 0;
      if (run !== epoch && owner === scope() && lastRead === run) missedRead = true;
      if (run !== epoch || owner !== scope()) return;
      if (late) { missedRead = true; return; } // 뒤에서 맞추기 실패: 보던 목록 그대로 두고 다음에
      // 다시 들어왔을 때의 읽기 실패: 이미 그린 목록은 비우지 않는다(전에는 보던 목록·연 노트 자리가 '불러오지 못했어요' 한 줄로 바뀌었다). 다음에 다시 읽는다.
      if (loaded) { missedRead = true; notify('노트를 새로 읽지 못했어요. 보던 목록은 그대로예요.', {error:true, record:false}); return; }
      notes = []; lifeNotes = []; links = []; loaded = false; waiting = false; linksKnown = false; bodies.reset(); host.querySelector('[data-note-rows]').replaceChildren();
      status.textContent = '노트를 불러오지 못했어요. 다시 시도해 주세요.';
      host.querySelector('[data-note-retry]').hidden = false;
    } finally { if (ahead) { ahead.drawn = true; if (ahead.changed) redrawLate(owner); } }
  }

  // UI-상단줄제목: the open note's title goes to the PC top line's place (topbar-actions.js kptu:where-item); null drops it.
  const sendWhere = name => window.dispatchEvent(new CustomEvent('kptu:where-item', {detail:{view:'basket', name, kind:'note'}}));
  // ED③ 노트: the body is the new editor (field, mounted by startEdit); the [마크다운] box is gone (결정 11 가; metadata.markdown is kept).
  let subsBase = null; // NTB2: 편집을 열 때(또는 마지막 저장 때) 본문의 하위 노트 블록 — 저장할 때 사라진 블록을 가린다
  let field = null, fieldBase = null, fieldBodyAt = null, bodyCursor = false, photoTouched = false; // photoTouched: 이 편집에서 사진 올리기를 한 번이라도 시작했다(서버 판이 옮겨졌을 수 있다)
  // 요청 3667: 이 편집의 기준 판(fieldBase)일 때의 글(제목·본문·서식). 사진·첨부·사진 글자 읽기가 서버 판을 옮기면 기준 판도 따라가지만(내 올리기),
  // 그 판의 글이 이 글과 다르면(그사이 다른 곳에서 고침) 따라가지 않는다 — 따라가면 내 저장이 그 고침을 덮어쓴다. 판 옮기기는 followBase 한 곳.
  let fieldText = null;
  const textOf = row => (row ? {title:row.title ?? '', raw_text:row.raw_text ?? '', doc:JSON.stringify(row.doc ?? null)} : null);
  const sameText = (row, base) => !!row && !!base && (row.title ?? '') === base.title && (row.raw_text ?? '') === base.raw_text && JSON.stringify(row.doc ?? null) === base.doc;
  // 요청 3669: 새 판인지는 시각만으로 못 가린다 — 노트 저장은 판을 기기 시계로, 사진 올리기는 서버 시계로 찍어, 기기 시계가 빠르면 사진이 올라간 새 판이 '옛 시각'이 되고
  // 저장이 끝까지 '그사이 바뀌었어요'로 거절됐다. from = 읽기를 시작할 때의 기준 판: 그 뒤 기준이 안 바뀌었으면 읽은 판이 더 새것이다. 바뀌었으면(늦게 온 답) 전처럼 시각을 본다.
  const followBase = (row, from) => { if (fieldBase && sameText(row, fieldText) && (from === fieldBase || Date.parse(row.updated_at) > Date.parse(fieldBase))) fieldBase = fieldBodyAt = row.updated_at; }; // 글이 같은 판이라 글의 판도 함께
  detail.addEventListener('focusin', e => { if (editing && e.target?.closest?.('.ProseMirror')) bodyCursor = true; });
  const fields = () => ({title: detail.querySelector('[data-note-title-input]')});
  // NRS1 읽던 자리(read-spot.js, 이슈 4824): [수정]은 읽던 문장에서 열리고, 취소하면 읽던 자리·저장하면 마지막에 고치던 자리로 돌아온다.
  // 원인: 읽기 칸과 편집 칸을 바꿔 보이는 순간 문서가 짧아져 화면이 맨 위로 튀었고, 제목 칸·글 칸에 초점을 주며 그 첫머리로 굴렀다.
  // editFrom = 이 편집을 연 자리 {spot, y}(글 첫머리가 보이던 때면 spot 없음 — 그때는 지금처럼 제목에서 시작), rest = 읽기 화면으로 돌아올 자리.
  let editFrom = null, rest = null;
  const readBox = () => detail.querySelector('[data-basket-read-text]'), readTop = () => stickyBottom(detail.querySelector('.basket-detail-head'));
  const readSpot = () => {
    const text = readBox(), top = readTop(); if (!text || text.hidden || text.getBoundingClientRect().top >= top) return null;
    return spotAtLine(text, top + (viewHeight() - top) / 4, top + (viewHeight() - top) / 2);
  };
  const holdRead = () => editing && fieldLoading && !!editFrom?.spot; // 편집기가 설 때까지 읽던 화면 그대로(빈 칸이 먼저 보이지 않게)
  function goRest() {
    const top = readTop(), bottom = viewHeight(), found = rest.spot && findSpot(readBox(), rest.spot);
    // 취소 = 읽던 높이 그대로. 저장 = 고치던 줄의 높이 — [저장]을 누르러 내려가 그 줄이 화면 밖이었으면 위에서 1/4 자리.
    const seen = !rest.saved || (rest.spot.y >= top && rest.spot.y < bottom * .9), y = seen ? rest.spot?.y : top + (bottom - top) / 4;
    if (!found || !showSpot(found, y)) window.scrollTo({top:rest.y, behavior:'instant'});
  }
  // 본문을 다 그렸다는 알림(paintRead). 마크다운 노트는 읽기 칸이 보인 뒤에 글이 들어오므로 그때 한 번 더 맞춘다(화면이 그려지기 전).
  function bodyDrawn() { if (!rest) return; if (detail.querySelector('[data-note-read]').hidden) rest.drawn = true; else { goRest(); rest = null; } }
  const textDirty = () => { if (!selected || !editing) return false; const f = fields(); return f.title.value !== (selected.title || '') || !!field?.isChanged() || tagsDirty(); };
  // A note with only HTML hides its empty body box; focus then goes to the HTML area (or, with other files only, the file cards).
  const readFocus = () => { const text = detail.querySelector('[data-basket-read-text]'), views = detail.querySelector('[data-basket-html-views]');
    const photos = detail.querySelector('[data-note-photos]');
    return !text.hidden ? text : views.childElementCount ? views : photos && !photos.hidden ? photos : detail.querySelector('[data-note-attachments]'); };
  // The message goes to the open note's status line, or to the list's when the action came from a list row.
  const report = text => { if (selected) say(text); else status.textContent = text; };
  const say = text => { const p = detail.querySelector('[data-basket-status]'); if (p) p.textContent = text; };
  const lock = value => { busy = value; detail.querySelectorAll('button,input:not(.md-task),textarea').forEach(el => { el.disabled = value; }); if (!value) manual.controls(); };
  // UI-노트메뉴정리: one ⋯ menu for the list rows and the open note. 고정/고정 풀기 · 수정 · (연결하기 · 바구니로 돌리기) · 삭제,
  // in this order; the list rows leave out the two that need the open note. It opens where it was pressed (anchored-popup.js,
  // PC and phone alike: a small list under the ⋯, kept inside the window) and closes on Esc, outside press, or choosing.
  let menu = null;
  const menuEl = () => host.querySelector('#noteDocMenu');
  // NOTE-탐색기 ③ (11:01 결정): the row menu starts with [선택] (PC right-click opens this same menu; a phone long-press picks the row, S69). In select
  // mode the menu of a picked row is for all picked ones. A folder row has its own menu; the list head ⋯ has [새 폴더]·[선택].
  // UI-모바일노트복사메뉴: on a phone a list row has no [복사] button; [복사] is in its ⋯ menu (PC keeps the button).
  // NOTE-파일붙이기: a file card's ⋯ has [빼기] (the link only; the Drive file stays).
  // FILE-첨부삭제: and [삭제] (off this note and the Drive original to the Drive trash, file-trash.js; [되돌리기] brings both back).
  // FILE-이름고치기연필먹통: and [이름 수정] (the line has no ✎; it opens the same in-place name field as pressing the name twice, file-rename.js).
  const canEditFolders = () => foldersReady;
  const menuItems = (note, from, folderId = null, {goto = false} = {}) => {
    if (from === 'file') return [['data-note-file-rename', MENU_WORDS.rename], ['data-note-file-detach', '빼기'], ['data-note-file-delete', '삭제', 'basket-menu-danger']];
    // UI-우클릭전수(2026-11-03): 빈 보드 우클릭 메뉴. [새 노트 쓰기]는 [+ 새 노트]와 같은 큰 쓰기 창(NQ1).
    if (from === 'board') return [['data-nbb-newbox', '새 상자'], ['data-nbb-newnote', '새 노트 쓰기'], ['data-nbb-export-pdf', 'PDF로 내보내기'], ['data-nbb-export-html', 'HTML로 내보내기']]; // S70-32 ③ (S71-50: 위에 배경색 고르기 — openMenu)
    // ② '보일 칸': 체크 줄(누르면 그 칸 켜기·끄기, 메뉴는 열린 채). 제목은 늘 켜짐이라 없다. 맨 아래 [기본으로].
    if (from === 'cols') {
      const on = listCols(), check = yes => `<span class="nl-check" aria-hidden="true">${yes ? '✓' : ''}</span>`;
      // NTP-표: 폴더를 고른 [목록]이면 그 폴더 속성 칸도 켜기·끄기(폴더마다 서버 table_view.cols). [기본으로]는 공통 칸만 되돌린다.
      const fid = view === 'list' ? listFolderNow() : null, shown = new Set(listProps().map(p => p.id));
      const props = fid ? effectiveProps(fid, folders).map(p => [`data-nl-prop-toggle="${esc(p.id)}" role="menuitemcheckbox" aria-checked="${shown.has(p.id)}"`, check(shown.has(p.id)) + esc(p.name)]) : [];
      return [...NOTE_COLS.map(k => [`data-nl-col-toggle="${k}" role="menuitemcheckbox" aria-checked="${on.includes(k)}"`, check(on.includes(k)) + LIST_COL_NAMES[k]]), ...props, ['data-nl-cols-reset', '기본으로']];
    }
    // NTP-달력: '기준: … ▾' — 노트 날짜 + 그 폴더의 날짜 속성.
    if (from === 'calkey') {
      const cur = calKeyNow(), check = yes => `<span class="nl-check" aria-hidden="true">${yes ? '✓' : ''}</span>`;
      return [[`data-nt-cal-key-set="" role="menuitemradio" aria-checked="${!cur}"`, check(!cur) + '노트 날짜'], ...calDateProps(listFolderNow()).map(p => [`data-nt-cal-key-set="${esc(p.id)}" role="menuitemradio" aria-checked="${cur === p.id}"`, check(cur === p.id) + esc(p.name)])];
    }
    // NTP-표 ③-나: [+ 거르기]·폰 '거르기' = 거를 속성 고르기(걸린 속성은 ✓와 지금 조건) → 고르면 그 속성 값 메뉴.
    if (from === 'filteradd') {
      const fl = listFilters(), check = yes => `<span class="nl-check" aria-hidden="true">${yes ? '✓' : ''}</span>`;
      const items = filterProps().map(p => { const mine = fl.filter(f => f.id === p.id); return [`data-nt-filter-prop="${esc(p.id)}"`, check(mine.length) + esc(mine.length ? mine.map(f => filterLabel(p, f)).join(' · ') : p.name)]; });
      return fl.length ? [...items, ['data-nt-filter-clear-all', '거르기 모두 끄기']] : items;
    }
    // 값 메뉴: 고르기·상태 = 항목 체크(여럿, 메뉴는 열린 채) + 상태는 '끝난 것 빼기', 체크 = 켬·끔, 날짜 = 이번 주·이번 달·지난 날·다가올 날·날짜 없음. 맨 아래 '거르기 끄기'.
    if (from === 'filterval') {
      const p = filterProps().find(x => x.id === filterProp); if (!p) return [];
      const mine = listFilters().filter(f => f.id === p.id), check = yes => `<span class="nl-check" aria-hidden="true">${yes ? '✓' : ''}</span>`;
      const off = mine.length ? [['data-nt-fv-clear', '거르기 끄기']] : [];
      if (p.type === 'select' || p.type === 'status') {
        const picked = new Set(mine.find(f => f.op === 'in')?.v || []), notdone = mine.some(f => f.op === 'notdone');
        return [...(p.options || []).map(o => [`data-nt-fv-opt="${esc(o.id)}" role="menuitemcheckbox" aria-checked="${picked.has(o.id)}"`, check(picked.has(o.id)) + esc(o.name)]),
          ...(p.type === 'status' ? [[`data-nt-fv-notdone role="menuitemcheckbox" aria-checked="${notdone}"`, check(notdone) + '끝난 것 빼기']] : []), ...off];
      }
      // 숫자 = 이상…·이하…, 글 = 포함… — 값은 작은 입력 창(askText)으로 받는다.
      if (p.type === 'number' || p.type === 'text') {
        const asks = p.type === 'number' ? [['gte', '이상…'], ['lte', '이하…']] : [['has', '포함…']];
        return [...asks.map(([op, name]) => { const on = mine.find(f => f.op === op); return [`data-nt-fv-ask="${op}" role="menuitemradio" aria-checked="${!!on}"`, check(!!on) + (on ? esc(filterLabel(p, on).replace(`${p.name}: `, '')) : name)]; }), ...off];
      }
      const ops = p.type === 'check' ? [['on', '켬'], ['off', '끔']] : Object.entries(DATE_OP_NAMES);
      return [...ops.map(([op, name]) => [`data-nt-fv-op="${op}" role="menuitemradio" aria-checked="${mine.some(f => f.op === op)}"`, check(mine.some(f => f.op === op)) + name]), ...off];
    }
    // 폰 머리 줄 '수정한 날 순 ▾': ⋯ 메뉴의 정렬과 같은 값을 바로 고른다(폴더 = 수정한 날·내가 정한 순서, 목록 = 보일 칸의 정렬 칸).
    if (from === 'sort') {
      const check = on => `<span class="nl-check" aria-hidden="true">${on ? '✓' : ''}</span>`;
      if (view === 'folder') return ['changed', 'manual'].map(k => [`data-nx-sort-set="${k}" role="menuitemradio" aria-checked="${noteSort === k}"`, check(noteSort === k) + phoneSortName(k)]);
      const cur = listSort();
      return [...['title', ...listCols()].filter(k => LIST_HEAD_SORT[k]).map(k => LIST_HEAD_SORT[k]).map(k => [`data-nl-sort="${k}"`, check(cur.key === k) + phoneSortName(k) + (cur.key === k ? ` ${arrowOf(cur.dir)}` : ''), cur.key === k ? 'nl-sort-on' : '']),
        ...listProps().map(p => propColKey(p.id)).map(k => [`data-nl-sort="${esc(k)}"`, check(cur.key === k) + esc(listPropOf(k)?.name || '') + ' 순' + (cur.key === k ? ` ${arrowOf(cur.dir)}` : ''), cur.key === k ? 'nl-sort-on' : ''])];
    }
    if (from === 'picked') return [['data-nx-sel-move', `${pick.size}개 — 폴더로 옮기기`], ['data-nx-sel-delete', '삭제', 'basket-menu-danger'], ['data-nx-sel-close', '선택 끝내기']];
    // NOR1: 그 폴더가 '내가 정한 순서'일 때만 [정렬: 수정한 날](다시 고친 날 순으로, 순서 값은 지우지 않는다). 내가 정한 순서로 바꾸는 줄은 없다(V91-NM1 — 끌어 놓으면 바뀐다).
    const backToChanged = id => (folderManual(id) ? [['data-nx-sort-changed', '정렬: 수정한 날']] : []);
    if (from === 'folder' && folderId === OUTSIDE) return [['data-nx-enter', '이 폴더로 들어가기'], ['data-nx-new-note', '새 노트'], ...backToChanged(null)];
    if (from === 'folder') {
      // SEC-기능PIN잠금: 잠겨 가려진 폴더(하위 포함)는 [열기](PIN)·[잠금 해제]만. 잠그기·풀기는 표 폴더(id가 있는 폴더)만.
      const lockable = canEditFolders() && !!folderById(folderId) && !String(folderId).startsWith('name:');
      const lockItem = lockable ? [pinLock.folderLocked(folderId) ? ['data-nx-lock-folder', '잠금 해제'] : ['data-nx-lock-folder', '잠금']] : [];
      if (pinLock.notesHidden() && pinLock.folderCovered(folderId)) return [['data-nx-lock-open', '열기'], ...(pinLock.folderLocked(folderId) ? lockItem : [])];
      // NOTE-폴더메뉴새노트(11/07): [새 노트](11/24부터 [이 폴더로 들어가기] 다음) — 기존 새 노트 창이 이 폴더가 골라진 채로 열린다(newNoteIn).
      // UI-폴더이름펼치기(사용자 11/24 18:09): 폰 폴더 이름 누르기는 그 자리 펼치기·접기만이라, 들어가기는 이 메뉴 첫 줄.
      // WORKNOTE PR-2: 거울 폴더(업무 자료)는 같은 항목에 [업무 자료에서 열기] 한 줄 더. 맨 위 '업무 메모'는 옮기기·삭제가 없다(서버가 거절 — 처음부터 목록에 없음).
      // 거울을 처음 켜는 일은 화면 메뉴 줄이 아니다(사용자 결정 2026-12-14 CC 판단, AGENTS.md 4절 '한 번 정리는 화면 버튼으로 만들지 않음') — CC가 SQL로 한 번 켠다.
      const wf = folderById(folderId), mirror = isWorkFolder(wf), mirrorRoot = isWorkRoot(wf);
      const workOpen = mirror ? [['data-nx-open-work', WORK_OPEN_LABEL]] : [];
      return [['data-nx-enter', '이 폴더로 들어가기'], ['data-nx-new-note', '새 노트'], ['data-nx-select', '선택'], ...backToChanged(folderId), ...(canEditFolders() ? [['data-nx-new-in', '새 폴더'], ['data-nx-rename', '이름 바꾸기'], ['data-nx-color', '색 선택…'],
        ...(lockable ? [['data-nx-props', '속성 칸…'], ...(lifeFolder(allFolders, 'wardrobe') || !featureShown(LIFE_FEATURE, rt) ? [] : [['data-nx-wardrobe', '생활 옷장으로']])] : []), ...(mirrorRoot ? [] : [['data-nx-move-folder', '옮기기…']]), ...lockItem, ...workOpen, ...(mirrorRoot ? [] : [['data-nx-delete-folder', '삭제', 'basket-menu-danger']])] : [])];
    }
    // PRESS-성명초안삭제(11/09 사용자 결정): [성명·보도자료 초안] 메뉴는 기능째 삭제했다(저장해 둔 초안 노트·폴더는 그대로).
    // V91-NM1(2026-12-08 사용자 "서식으로 새 노트는 없애고 … 이 폴더에 새폴더 … 걍 새 폴더로 통일 / 위 폴더로 … 없애 / 노트 정렬: 내가 정한 순서로 이것도 없애 /
    // 이 폴더 삭제도 / 걍 삭제"): 빈 곳 메뉴(머리 ⋯ 단추는 없앴다 — 아래 openBlankMenu)는 짧은 말만. 자리 말(이 폴더에·이 폴더)은 붙이지 않는다(ui-words.md).
    if (from === 'head') return [...(isPaneAt(at) ? [] : [['data-nx-new-note', '새 노트']]), ...(canEditFolders() ? [['data-nx-new-in', '새 폴더']] : []), ['data-nx-select', '선택'],
      ...(view === 'folder' && (at === OUTSIDE || folderAt()) ? backToChanged(at === OUTSIDE ? null : folderAt()) : []),
      // ①-2: [목록] 보기 정렬(폰은 머리 줄이 없어 여기서만, PC는 머리 칸과 같은 값). 누르면 그 칸, 지금 칸이면 반대로.
      ...(view === 'list' ? [['data-nl-cols-open', '보일 칸…']] : []),
      ...(view === 'list' ? ['title', ...listCols()].filter(k => LIST_HEAD_SORT[k]).map(k => LIST_HEAD_SORT[k]).map(k => { const cur = listSort(), on = cur.key === k; return [`data-nl-sort="${k}"`, `정렬: ${LIST_SORT_NAMES[k]}${on ? ` ${arrowOf(cur.dir)}` : ''}`, on ? 'nl-sort-on' : '']; }) : []),
      // S71-61 HWP-노트안으로(2026-11-26 사용자 결정 "노트 안에서만 열게 하자"): HWP 편집은 메뉴가 아니라 노트 화면 빈 곳 메뉴 안 한 줄.
      ...[
        ['data-nx-hwp', 'HWP 편집'],
      ].filter(() => fullApp(rt)), // 이용자 기능 줄이기(이슈 5071): 한글 편집은 전체 기능 계정만
      // NOTE-이 폴더 삭제(S67-34): 들어간 폴더의 빈 곳 메뉴에도 폴더 줄 메뉴의 [삭제]와 같은 길(deleteFolder: 안의 노트·폴더는 한 단 위로, [되돌리기]).
      // 맨 위 '노트'·'폴더 없음'에서는 넣지 않는다(folderAt() 없음). 위험 색 줄은 맨 아래.
      ...(folderAt() && canEditFolders() && !isWorkRoot(folderById(folderAt())) && !(pinLock.notesHidden() && pinLock.folderCovered(folderAt())) ? [['data-nx-delete-folder', '삭제', 'basket-menu-danger']] : [])];
    return [
      // LIB-최근폴더로가기(S61-12): '최근' 노트 줄(폰 첫 화면 '최근' 상자·PC 처음 '최근' 목록)이면 맨 위 [폴더로 가기].
      ...(from === 'list' && goto ? [['data-nx-goto-folder', GOTO_FOLDER_LABEL]] : []),
      ...(from === 'list' ? [['data-nx-select', '선택']] : []),
      // 17:45 ③: 줄의 복사 아이콘은 없앴다 — 복사는 PC·폰 모두 이 메뉴(⋯·우클릭·꾹 누르기) 안.
      ...(from === 'list' && noteCopyPayload(note) ? [['data-note-copy', '복사']] : []),
      // S70-04 UI-순서는끌기로: 순서 바꾸기는 끌기(PC 마우스·폰 꾹 눌러 끌기)와 키보드 Alt+↑↓만 — 메뉴 [위로][아래로]는 없앴다.
      // NOTE-보드여러개 ③: 이름 붙은 보드의 칸 메뉴 맨 위 [보드에서 빼기](노트는 그대로).
      ...(from === 'list' && view === 'board' && boards.isNamed() && onBoard(note, boards.current()) ? [['data-nbb-detach', '보드에서 빼기']] : []),
      // S69-88(사용자 11/25 02:48 "노트 내용, 링크는 유지하더라도 텍스트는 다르게"): 이 보드에서만 카드에 보일 글자(별명) · 손으로 정한 카드 크기 되돌리기.
      ...(from === 'list' && view === 'board' && boards.isNamed() && onBoard(note, boards.current()) ? [['data-nbb-label', '보드에 보일 글자']] : []),
      // BOARD-사진붙이기 ③(요청 3673): 보드 사진 카드 [자르기] = 노트 자르기 창, 원본 그대로 이 보드 카드에 자른 자리만(막대 [자르기]와 같은 길).
      ...(from === 'list' && view === 'board' && boards.isNamed() && onBoard(note, boards.current()) && photoOnlyFile(note) && !pinLock.noteHidden(note) ? [['data-nbb-crop', '자르기']] : []),
      // BOARD-사진붙이기(B22): 사진 카드는 늘 사진 비율 크기라 '카드 크기 자동'(처음 카드 크기)이 없다 — 있으면 사진이 기본 카드 모양으로 찌그러지고 묶음이 깨진다.
      ...(from === 'list' && view === 'board' && boards.isNamed() && boards.isSized(note) && !(photoOnlyFile(note) && !pinLock.noteHidden(note)) ? [['data-nbb-autosize', '카드 크기 자동']] : []),
      ...(from === 'list' && view === 'board' && boards.isNamed() && !onBoard(note, boards.current()) ? [['data-nbb-attach', '보드에 붙이기']] : []),
      // NTK1: 사업 보고 노트(회차·회의 이름 묶음)는 [종류 바꾸기…] — 영역 폴더 안 어느 묶음에 보일지(사람 값은 다시 덮지 않음).
      ...(reportReady && isReportRecord(note) && reportKindTargets(note).length ? [['data-nx-report-kind', '종류 바꾸기…']] : []),
      ['data-note-pin', notePinnedAt(note) ? '고정 풀기' : '고정'], favoriteMenuItem(note), ['data-note-folder-move', '폴더로 옮기기'], ['data-note-edit', '수정'],
      // NOTE-링크원문: 본문(또는 원문 정보)에 https 링크가 있으면 [원문 가져오기] — 이미 쓴 글은 덮지 않고 아래에 붙인다(다시 가져오기도 이것 하나).
      ...(from === 'detail' && noteLinkUrl(note) && !isImporting(note.id) ? [['data-note-import', '원문 가져오기']] : []),
      ...(from === 'detail' ? [['data-basket-link-open', '연결하기'], ['data-note-to-basket', '잊지 말기로 돌리기']] : []),
      // FAMILY-기억알림: 가족 '잊지 말기' 노트만 [줄 정리] — 줄을 고르면 홈 '가족 · 기억할 것' 줄 ⋯와 같은 메뉴(family-remind-menu.js, [과거 기록으로]).
      // FORGET-업무노트: 업무 노트(metadata.work_list)도 같은 [줄 정리](같은 메뉴, 같은 폴더 '과거 기록' 업무 노트로).
      ...(from === 'detail' && (note?.metadata?.family_list === true || note?.metadata?.work_list === true) ? [['data-note-remind-lines', '줄 정리']] : []),
      // V91-NM1 ②: [공유…] 한 줄(목록 줄·노트 화면·우클릭 같은 메뉴) — 보내기·링크·블로그가 창 하나에. 오른쪽 작은 글자 = 지금 켜진 것('링크·블로그').
      // 잠겨 내용이 가려진 노트는 메뉴가 열리지 않는다(openMenu → PIN).
      ...(!pinLock.noteHidden(note) ? [['data-note-share', `${SHARE_MENU_LABEL}${(on => on ? `<span class="note-share-on">${on}</span>` : '')(shareOnText(shareOnOf(note)))}`, 'note-share-item']] : []),
      // S69-97 노트 알림·서식: [알림 걸기…](걸려 있으면 [알림 수정…]) · [서식으로 저장](이 노트 글을 내 서식으로).
      // [서식으로 저장]은 연 노트 메뉴에만: 목록 줄 메뉴는 [즐겨찾기]가 들어오며 줄 수를 늘리지 않는다(menu-no-scroll 기준선).
      ['data-note-alarm', noteAlarmAt(note) ? '알림 수정…' : '알림 걸기…'], ...(from === 'detail' ? [['data-note-form-save', '서식으로 저장']] : []),
      ['data-note-to-diary', '일기로 보내기'], // S48-56: 그날 일기 끝에 글·사진을 더하고 노트는 휴지통(diary-send.js)
      ['data-note-delete', '삭제', 'basket-menu-danger']];
  };
  // FILE-누르면동작: a stored attachment as the shared file shape (file-actions.js).
  const noteFile = (note, fileId) => { const f = (note?.attachments || []).find(x => x.drive_file_id === fileId); return f ? {name: attachmentName(f), mime: f.mime_type, driveId: fileId, noteId: note.id} : null; };
  const fileFail = text => say(text);
  // PHOTO-크게보기넘기기(S71-72): 첨부 줄의 사진(누르면 크게 보기인 것 — pressFile과 같은 clickKind)끼리 첨부 순서대로 넘긴다.
  const attachedPhotos = note => (note?.attachments || []).filter(f => f?.drive_file_id && clickKind({name: attachmentName(f), mime: f.mime_type}) === 'photo');
  function pressNoteFile(el) {
    const file = noteFile(selected, el.closest('[data-note-file]')?.dataset.noteFile); if (!file) return;
    void pressFile(file, {viewPhoto: () => openPhotoView({row: selected, file: selected.attachments.find(x => x.drive_file_id === file.driveId), files: attachedPhotos(selected), trigger: el}), onError: fileFail});
  }
  host.addEventListener('keydown', e => { const el = e.target.closest?.('[data-note-file] .file-line-main'); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pressNoteFile(el); } });
  function showBgChoice() {
    const el = menuEl();
    el.setAttribute('aria-label', '보드 배경색 선택');
    el.innerHTML = boards.bgSwatchesHtml(boards.current());
    placeAnchored(el, menu.trigger, {maxWidth:220, maxHeight:window.innerHeight});
    (el.querySelector('[aria-checked="true"]') || el.querySelector('button'))?.focus({preventScroll:true});
  }
  function showColorChoice() {
    const el = menuEl(), f = folderById(menu.folderId); if (!f) return;
    el.setAttribute('aria-label', '폴더 색 선택');
    el.innerHTML = colorChoiceHtml(colorOf(f));
    placeAnchored(el, menu.trigger, {maxWidth:220, maxHeight:window.innerHeight});
    (el.querySelector('[aria-pressed="true"]') || el.querySelector('button'))?.focus({preventScroll:true});
  }
  // NTK1 [종류 바꾸기…]: 폴더 [색 선택…]처럼 메뉴를 닫지 않고 같은 자리에 종류 여섯 줄(지금 값 ✓) + 기계가 정한 까닭 한 줄 + (사람 값이면) [자동으로 되돌리기].
  // 묶음 노트는 그 회차 보고 모두를 같은 값으로 바꾼다(회차와 따로 놀지 않게).
  const reportKindTargets = note => { const info = reportNoteInfo(note, {meetings:reportMeetings, notes}); return info.series ? info.meetingIds.filter(id => reportMeetings.has(id)) : info.meeting ? [String(info.meeting.id).toLowerCase()] : []; };
  function showReportKindChoice() {
    const el = menuEl(), note = notes.find(n => n.id === menu?.noteId); if (!note) return;
    const info = reportNoteInfo(note, {meetings:reportMeetings, notes}), m = info.meeting, cur = m?.report_group || null, why = reportGroupWhy(m);
    const check = on => `<span class="nl-check" aria-hidden="true">${on ? '✓' : ''}</span>`;
    el.setAttribute('aria-label', '종류 바꾸기');
    el.innerHTML = `<div class="nx-rk-head" role="presentation">종류 바꾸기</div>`
      + menuButtonsHtml(REPORT_GROUPS.map(([id, label]) => [`data-nx-report-kind-set="${id}" role="menuitemradio" aria-checked="${cur === id}"`, check(cur === id) + esc(label)]))
      + (why ? `<div class="nx-rk-why" role="presentation">${esc(why)}</div>` : '')
      + (m?.report_group_by === 'user' ? menuButtonsHtml([['data-nx-report-kind-set="auto"', '자동으로 되돌리기']]) : '');
    placeAnchored(el, menu.trigger, {maxWidth:240, maxHeight:window.innerHeight});
    (el.querySelector('[aria-checked="true"]') || el.querySelector('button'))?.focus({preventScroll:true});
  }
  async function applyReportKind(note, kind) {
    const ids = reportKindTargets(note); if (!ids.length) return;
    busy = true;
    try {
      const rows = await setReportGroup(ids, kind === 'auto' ? null : kind, rt);
      for (const r of rows) reportMeetings.set(String(r.id).toLowerCase(), {...(reportMeetings.get(String(r.id).toLowerCase()) || {}), ...r});
    } catch (error) { showToast(error?.message || '종류를 저장하지 못했어요.'); }
    finally { busy = false; renderList(); }
  }
  function closeMenu({focus = false} = {}) {
    if (!menu) return null;
    const closed = menu, el = menuEl(); menu = null; closed.stop(); closed.released = closed.release?.() || null; // 뒤로가기 겹 닫힘 약속(항목은 그 뒤 실행)
    // The items stay in the (hidden) menu until the next open: basket.js's own click handler runs after this one and must still see the pressed button inside this host.
    el.hidden = true; clearAnchored(el);
    closed.trigger.setAttribute('aria-expanded', 'false');
    if (focus && closed.trigger.isConnected) closed.trigger.focus({preventScroll: true});
    return closed;
  }
  // 메뉴 줄 버튼 글자 한 곳(열 때·'보일 칸' 체크를 바꿔 다시 그릴 때 같이 쓴다).
  const menuButtonsHtml = items => items.map(([attr, label, cls]) => `<button type="button" ${attr}${cls ? ` class="${cls}"` : ''}>${label}</button>`).join('');
  // NTP-표·NTP-달력 [폴더 ▾](NFD1, 요청 4248, T10): '전체'(폴더 거르기 끔) + 폴더 나무. 꺾쇠 = 펼치기·접기만(목록은 열린 채), 이름 = 그 폴더(와 하위 폴더) 노트로
  // 거르고 닫힘. 처음 열 때는 고른 폴더까지의 위 폴더만 펼친다(menu.open — 목록이 열린 동안만, 저장하지 않음). 나무 차례는 노트 나무와 같은 형제 순서(folderSiblings).
  const pickOrder = () => { const out = [], walk = (parent, depth) => { for (const f of folderSiblings(folders, {free:true, parentId:parent})) { out.push(f); if (depth < 40) walk(f.id, depth + 1); } }; walk(null, 0); return out; };
  const listFolderMenuHtml = open => pickTreeHtml({folders:pickOrder(), open, current:listFolderNow(), allName:'전체', pickAttr:'data-nl-folder-set', twistAttr:'data-nl-folder-twist', label:'폴더 거르기',
    lead:on => `<span class="nl-check" aria-hidden="true">${on ? '✓' : ''}</span>`});
  // NOTECOLS(요청 4527번): 열린 메뉴를 연 단추를 다시 찾는 열쇠 = 그 단추의 data-* 속성(이름·값). '보일 칸'·거르기처럼 메뉴를 연 채로 고르면 목록(머리 줄의 눈 단추 포함)을
  // 다시 그리는데, 옛 단추를 기준으로 붙들고 있으면 다음 스크롤·폰 주소창 움직임에 메뉴가 '기준 사라짐'으로 닫혀 다음 누름이 아래 목록에 떨어졌다(해제 안 됨·엉뚱한 칸 다시 켜짐).
  const triggerKey = el => { const attrs = el?.attributes ? [...el.attributes].filter(a => a.name.startsWith('data-')) : []; return attrs.length ? attrs.map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('') : ''; };
  function keepMenuTrigger() {
    const m = menu; if (!m || m.trigger.isConnected || !m.key) return;
    const next = [...host.querySelectorAll(m.key)].find(b => b.getClientRects().length);
    if (!next) return; // 같은 단추가 없으면 그대로 — 다음 확인에서 닫힌다(followAnchor lost)
    m.trigger = next; next.setAttribute('aria-expanded', 'true'); m.place();
  }
  function openMenu(trigger, note, from, fileId = null, folderId = null) {
    if (!note && !['folder', 'head', 'picked', 'board', 'cols', 'sort', 'listfolder', 'calkey', 'filteradd', 'filterval'].includes(from)) return;
    if (note && pinLock.noteHidden(note)) { pinLock.askNotes(); return; }
    if (note && !hasBody(note)) { // NFT1: 메뉴 항목([복사] 등)이 글에서 정해진다 — 그 노트 글부터 받아 한 번에 연다
      const owner = scope(); void bodyRow(note.id).then(now => { if (owner !== scope() || !trigger.isConnected || !trigger.getClientRects().length || busy) return; if (now) openMenu(trigger, now, from, fileId, folderId); else notify('노트 글을 받지 못했어요. 다시 눌러 주세요.', {error:true, record:false}); });
      return;
    }
    if (menu?.trigger === trigger) { closeMenu({focus: true}); return; }
    closeMenu();
    const el = menuEl(), pickOpen = from === 'listfolder' ? pickTreeOpen(folders, listFolderNow()) : null;
    el.setAttribute('aria-label', from === 'folder' || from === 'head' ? '폴더 메뉴' : from === 'board' ? '보드 메뉴' : from === 'file' ? '첨부 파일 메뉴' : from === 'picked' ? '선택한 것 메뉴' : from === 'cols' ? '보일 칸' : from === 'sort' ? '정렬' : from === 'listfolder' ? '폴더 거르기' : from === 'calkey' ? '달력 기준 날짜' : from === 'filteradd' || from === 'filterval' ? '거르기' : '노트 메뉴');
    el.innerHTML = (from === 'file' ? menuItemsHtml(noteFile(note, fileId)) + (canInsertAttached(note, fileId) ? menuButtonsHtml([['data-note-file-insert', '본문에 넣기']]) : '') : '') + ((from === 'board' || (from === 'head' && view === 'board')) && boards.isNamed() ? menuButtonsHtml([['data-nbb-bg-open', '배경색']]) : '') + (from === 'listfolder' ? listFolderMenuHtml(pickOpen) : menuButtonsHtml(menuItems(note, from, folderId, {goto: from === 'list' && view === 'folder' && !!trigger.closest?.('[data-nx-recent-row]')})));
    el.hidden = false;
    // UI-메뉴잘림: 높이를 묶지 않는다(창 높이까지 다 보임, 정말 길 때만 스크롤 + 아래 흐림 — anchored-popup.js).
    // NOTECOLS(요청 4527번): 메뉴의 기준 단추는 entry.trigger 한 곳 — 열린 채 목록을 다시 그려 단추가 새로 생기면 keepMenuTrigger가 새 단추로 옮긴다.
    const entry = {noteId: note?.id ?? null, from, fileId, folderId, trigger, key: triggerKey(trigger), open: pickOpen};
    entry.place = () => placeAnchored(el, entry.trigger, {maxWidth: 220, maxHeight: window.innerHeight});
    entry.place();
    entry.stop = followAnchor(el, () => entry.trigger, {place: entry.place, lost: () => closeMenu()});
    menu = entry;
    // 보드 빈 곳 우클릭 메뉴(from 'board')는 판(box) 자체가 주인 — 판 안 누름도 바깥이다(닫기만, 새 상자·고르기 없음).
    menu.release = holdMenu(el, {close: reason => closeMenu({focus: reason === 'esc'}), keep: t => from !== 'board' && !!t && entry.trigger.contains(t), back: 'note-doc-menu'});
    trigger.setAttribute('aria-expanded', 'true');
    (from === 'listfolder' && el.querySelector('.ft-current > .ft-main') || el.querySelector('button'))?.focus({preventScroll: true}); // 폴더 나무는 고른 줄에서 시작
  }
  const manual = mountManualLink({esc, rt, getNote:() => selected, getLinks:() => links, isBusy:() => busy, setBusy:lock,
    onLinked:linked, onNoteChanged:() => reload(), onModeChange:() => paintMode(), onTaskRecorded:() => {}});

  async function linked(noteId, targets) {
    for (const target of targets) {
      const key = target.kind === 'project' ? 'project_id' : target.kind === 'reference' ? 'bundle_id' : 'organization_id', named = target.kind === 'reference' ? 'bundle' : target.kind;
      if (!links.some(l => l.note_id === noteId && l[key] === target.target_id && l.status === 'confirmed')) links.push({note_id:noteId, status:'confirmed', [key]:target.target_id, [named]:{name:target.name}});
    }
    renderList(); if (selected?.id === noteId) paintMeta();
    const owner = scope();
    try { // 방금 연결한 그 노트 줄과 연결만 다시 읽는다(목록 전체를 다시 읽지 않는다)
      const [row] = await Promise.all([freshRead(() => readNoteDoc(noteId, rt)), readLinksOf(noteId)]);
      if (owner !== scope()) return {ok:false, stale:true};
      if (row) takeNote(row); renderList();
      if (selected?.id === noteId) { selected = notes.find(n => n.id === noteId) || selected; paintMeta(); }
      return {ok:true}; }
    catch { return {ok:false}; }
  }
  // SUMMARY-원자료칩: 요약 노트(metadata.summary 있음)는 본문 맨 위에 원자료 칩(아이콘+이름). 연결 값에서 읽을 때마다 그리므로 옛 요약도 그대로 보인다.
  // 원자료가 지워졌는지는 작업공간 소유 검사(RLS + workspace_id)로 한 번 확인해, 확인이 끝난 뒤 한 번에 최종 모양으로 그린다(확인 중에는 자리만 잡고 가림 — 줄이 늦게 나타나 본문을 밀지 않게).
  const docGone = new Map(); // `${scope}:${doc}` → true(없음)|false(있음). 확인 못 한 것은 넣지 않는다
  const goneKey = doc => `${scope()}:${doc}`;
  let sourceRun = 0;
  // 원자료 칩: 공용 아이콘(tree-icons.js 'doc' = 자료실 큰 파일 줄과 같은 문서 그림) + 파일 이름. 누르면 열림. 지워졌으면 점선 칩(누를 수 없음). 연결 없는 옛 요약은 안내 글만(칩 없음).
  function sourceHtml(slot) {
    if (slot.kind === 'none') return `<span class="note-source-name" data-note-source-line data-note-source-state="none">${esc(slot.text)}</span>`;
    const icon = `<span class="note-source-ico" aria-hidden="true">${iconSvg('doc', {size: 14})}</span>`;
    if (slot.kind === 'gone') return slot.chips.map(() => `<span class="note-source-chip is-gone" data-note-source-chip data-note-source-state="gone">${icon}<span class="note-source-chip-name" data-note-source-line>${esc(slot.text)}</span></span>`).join('');
    return slot.chips.map(c => `<button type="button" class="ds-chip note-source-chip" data-note-source-chip data-note-summary-open aria-label="${esc(`원자료 열기: ${c.name}`)}" title="${esc(c.name)}">${icon}<span class="note-source-chip-name" data-note-source-line>${esc(c.name)}</span></button>`).join('');
  }
  async function readDocGone(doc) {
    const rows = await rt.api(`/rest/v1/app_documents?id=eq.${encodeURIComponent(doc)}&workspace_id=eq.${encodeURIComponent(rt.context.read()?.workspace?.id || '')}&select=id`, {singleFlight:false});
    return !(Array.isArray(rows) && rows.some(row => row?.id === doc));
  }
  // [열기]: 누르는 순간 한 번 더 확인한다(그사이 지워졌을 수 있음). 열기 권한은 자료실이 기존 규칙으로 다시 검사한다 — 여기서 보낸 id만 믿지 않는다.
  async function openSourceDoc(button, note) {
    const line = sourceLine(note);
    if (!line || busy) return;
    const owner = scope(), id = note.id;
    button.disabled = true;
    let gone;
    try { gone = await readDocGone(line.doc); }
    catch { button.disabled = false; showToast('원자료를 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.'); return; }
    if (owner !== scope() || selected?.id !== id) return;
    docGone.set(goneKey(line.doc), gone);
    if (!gone) { requestLibraryDocument(line.doc); void window.KPTURouter?.openFrom?.('library'); button.disabled = false; return; }
    paintSource();
  }
  function paintSource() {
    const box = detail.querySelector('[data-note-summary-source]'); if (!box || !selected) return;
    if (!box.onclick) box.onclick = event => { const b = event.target.closest?.('[data-note-summary-open]'); if (b && selected) void openSourceDoc(b, selected); };
    const run = ++sourceRun, note = selected, owner = scope();
    const line = sourceLine(note), known = line ? docGone.get(goneKey(line.doc)) : undefined;
    const slot = sourceSlot(note, known ?? null);
    if (!slot) { box.hidden = true; box.textContent = ''; return; }
    // 같은 모양이면 칩을 새로 만들지 않는다 — 다시 그릴 때마다 버튼이 바뀌면 칩에 있던 키보드 초점이 사라진다.
    const fill = s => { const key = `${note.id}\n${sourceHtml(s)}`; if (box.sourceKey !== key || !box.firstChild) { box.innerHTML = sourceHtml(s); box.sourceKey = key; } };
    const draw = s => { fill(s); box.dataset.state = s.kind; box.hidden = false; box.classList.remove('is-pending'); };
    if (slot.kind !== 'open' || known === false) { draw(slot); return; }
    box.classList.add('is-pending'); fill(slot); box.hidden = false; // 자리만 잡고 가림(visibility)
    readDocGone(line.doc).then(gone => { docGone.set(goneKey(line.doc), gone); return gone; }, () => null).then(gone => {
      if (run !== sourceRun || owner !== scope() || selected?.id !== note.id) return;
      draw(sourceSlot(note, gone === true ? true : null));
    });
  }
  // NOTE-날짜3가지: 정보 줄 오른쪽 끝 = 노트 날짜(공용 날짜 칸 — 누르면 달력, 바꾸면 바로 저장) + 작은 글 '만든 날 · 수정한 날'.
  // 기록 노트(본문에 날짜 줄이 있음)는 날짜를 기록이 정하므로 노트 날짜를 글로만 보인다(바꾸려면 본문 날짜 줄).
  const noteDaysHtml = note => {
    const at = noteDayAt(note), key = at ? seoulDateKey(new Date(at)) : '';
    const fixed = isRecordLineNote(note);
    const main = fixed || !key
      ? `<time class="note-meta-day-text" datetime="${esc(at)}">노트 날짜 ${esc(dayOnly(at))}</time>`
      : `<span class="note-meta-day-field"><span class="note-meta-day-name" aria-hidden="true">노트 날짜</span><input type="date" data-note-day value="${esc(key)}" aria-label="노트 날짜" style="--date-short-em:${dateShortLabel(key).length * 0.5}em"></span>`;
    return `<span class="note-meta-days" data-note-meta-days>${main}<span class="note-meta-made" data-note-meta-made>만든 날 ${esc(dayOnly(note.created_at))} · 수정한 날 ${esc(dayOnly(note.updated_at))}</span></span>`;
  };
  let daySaving = false;
  async function changeNoteDay(input) {
    const note = selected; if (!note || daySaving) return;
    const before = seoulDateKey(new Date(noteDayAt(note)));
    if (!input.value || input.value === before) { input.value = before; return; }
    daySaving = true; input.disabled = true;
    try {
      const saved = await saveNoteDay(note.id, {day:input.value, version:note.updated_at}, rt);
      notes = notes.map(n => n.id === note.id ? mergeNote(n, saved) : n);
      if (selected?.id === note.id) selected = mergeNote(selected, saved);
      renderList(); if (selected?.id === note.id) paintMeta();
      showToast('노트 날짜를 바꿨어요.');
    } catch (error) {
      input.value = before;
      showToast(error?.message || '노트 날짜를 바꾸지 못했어요.');
    } finally { daySaving = false; input.disabled = false; }
  }
  // NTP 노트 속성(요청 3640번, 설계 docs/design/note-properties.md 2-3): 정보 줄 바로 아래 속성 줄. 칸은 노트 폴더(하위 폴더는 위 폴더 칸을 물려받음)의
  // 칸 세트, 값은 노트 props. 다른 폴더 칸 값(숨은 값)은 보이지 않고 지우지도 않는다. 고치면 바로 저장(읽은 판 조건, 수정한 날도 지금으로),
  // 그사이 바뀌었으면 알리고 원래 값으로 다시 그린다. [속성 n개 더]는 이 노트를 연 동안만(propsMoreId).
  let propsMoreId = null;
  function paintProps() {
    const box = detail.querySelector('[data-note-props]'); if (!box || !selected) return;
    const note = selected, folderId = folderById(folderOf(note)) ? folderOf(note) : null;
    paintNoteProps(box, {entries: folderId ? noteProps(note, folderId, folders) : [], note, more: propsMoreId === note.id,
      onMore: () => { propsMoreId = note.id; paintProps(); }, taken: numberTakenFor(note),
      save: async props => {
        try {
          const saved = await saveNoteProps(note.id, {props, version: note.updated_at}, rt);
          notes = notes.map(n => n.id === note.id ? mergeNote(n, saved) : n);
          if (selected?.id === note.id) { selected = mergeNote(selected, saved); paintMeta(); }
          renderList();
        } catch (error) {
          showToast(error?.message || '속성을 저장하지 못했어요.');
          if (selected?.id === note.id) paintProps();
          throw error;
        }
      }});
  }
  // 폴더 ⋯ [속성 칸…]: 칸 세트 창(note-props.js). 저장은 서버 함수(owner만) 하나, 성공하면 폴더 줄과 열린 노트 속성 줄을 다시 그린다.
  // NTP-내틀(요청 4332번): 운영자 작업공간(기능 답 full_app)이고 서버에 내 틀 표가 있을 때만 내 틀 길(templates)을 준다. 아니면 지금처럼(단추·줄 없음, 서버에 묻지도 않음).
  //   내 틀 목록은 창을 열기 전에 한 번 읽어, 창이 처음부터 최종 모양으로 그려진다(단추가 늦게 끼어들지 않음). 읽지 못해도 창은 연다(내 틀 없이).
  async function openFolderProps(folderId, trigger) {
    const owner = scope();
    let templates = null;
    try {
      const lib = await import('./note-prop-templates-data.js');
      if (await lib.myTemplatesAllowed(rt)) {
        const got = await lib.listMyTemplates(rt);
        if (got.state === 'ok') templates = {rows: got.rows, add: body => lib.addMyTemplate(body, rt), replace: (id, props) => lib.replaceMyTemplate(id, props, rt), rename: (id, name) => lib.renameMyTemplate(id, name, rt), remove: id => lib.removeMyTemplate(id, rt)};
      }
    } catch { templates = null; }
    if (owner !== scope()) return;
    const f = folderById(folderId); if (!f || !canEditFolders()) return;
    openPropsEditor({folder: f, folders: () => folders, trigger, templates, onError: text => showToast(text),
      onNotice: (text, extra) => (extra?.undo ? notify(text, {deleted:true, label:'내 틀 삭제', undo:extra.undo}) : showToast(text)),
      save: async def => {
        const saved = await setNoteFolderProps(folderId, def, rt);
        folders = folders.map(x => x.id === folderId ? {...x, props_def: saved} : x);
        if (selected) paintProps();
        return saved;
      }});
  }
  // LIFE-L2 폴더 ⋯ [생활 옷장으로](생활이 관리하는 옷장이 아직 없을 때만 보임): 그 폴더에 생활 표시를 붙이고(칸이 없으면 옷장 틀 칸까지) 생활 › 옷장을 연다.
  // 폴더·노트는 그대로다.
  async function toLifeWardrobe(folderId) {
    const f = folderById(folderId); if (!f || !canEditFolders() || busy) return;
    try {
      const {adoptFolder} = await import('./life-wardrobe-data.js');
      takeFolders(await adoptFolder(folderId, folders, rt)); takeNotes(notes); renderList();
      await window.KPTURouter?.openFrom?.(LIFE_VIEWS.wardrobe);
    } catch { showToast('바꾸지 못했어요. 다시 해 주세요.'); }
  }
  let attOpenId = null; // S86-03: 첨부 목록을 펼쳐 둔 노트 id(다른 노트를 열면 저절로 접힘)
  // 돌아보기 노트를 [노트로 보기]로 열었을 때 본문 위에 [보고서로 보기] 하나(요청 4182).
  function paintReview() {
    const top = detail.querySelector('[data-note-review]'); if (!top) return;
    const on = fullApp(rt) && isReviewReport(selected);
    if (on && !top.childElementCount) { top.innerHTML = '<button type="button" class="row-act" data-mr-report>보고서로 보기</button>'; top.firstElementChild.addEventListener('click', () => void openReview(selected.metadata.review.kind, selected.metadata.review.from, rt)); }
    top.hidden = !on;
  }
  // '놓인 곳' 칩 줄의 그리기 주인. 연결은 노트를 열기 전에 읽어 두므로(canOpen) 첫 그림에 함께 선다. 놓인 곳이 없으면 줄 없음.
  function paintPlaces(places) {
    const host = detail.querySelector('[data-note-places]'); if (!host) return;
    const mirror = isMirrorNote(selected); // 거울 노트의 놓인 곳은 그 기록이 아는 값 — 여기서 더하지 않는다
    const html = places.length ? '<span class="note-place-label">놓인 곳</span>' + places.map(p => {
      const body = `${kindTagHtml(p.kind)}<span class="note-place-name">${esc(p.name)}</span>`;
      const main = p.open ? `<button type="button" class="row-act basket-chip-open" data-note-place="${p.kind}" data-note-place-id="${esc(p.id)}">${body}</button>` : `<span class="basket-chip-name">${body}</span>`;
      return `<span class="basket-chip" data-chip-kind="${p.kind}">${main}</span>`;
    }).join('') + (mirror ? '' : `<button type="button" class="ds-chip note-place-add" data-note-place-add>${word('+ 조직·사업')}</button>`) : '';
    host.hidden = !places.length;
    if (host.innerHTML !== html) host.innerHTML = html; // 같으면 다시 그리지 않는다(초점 유지)
  }
  function paintMeta() {
    if (!selected) return;
    paintSource();
    paintReview();
    const box = detail.querySelector('[data-note-meta]'), tags = chips(selected), places = placesOf(selected);
    const linked = links.some(l => l.note_id === selected.id && l.status === 'confirmed' && (l.meeting_id || l.document_id));
    paintTies();
    paintPlaces(places);
    const folder = folderName(folderOf(selected));
    // S67-48: #태그 칩(이름 = [태그] 보기로, × = 빼기)과 [+ 태그]. 태그가 없어도 [+ 태그]는 보인다.
    const hash = tagChipsHtml(tagsOfNote(selected), {addOpen:!!readPick?.isOpen()});
    // '연결 없음'은 두지 않는다: 연결은 아래 '연결' 줄이 보여 준다(여기서는 이은 기록을 다 알 수 없어 틀린 말이 됐다).
    const done = !places.length && !linked && noteState(selected, links).status === '확정';
    box.innerHTML = `${folder ? `<span class="note-meta-folder" data-note-meta-folder>폴더 ${esc(folder)}</span>` : ''}<span class="note-meta-tags" data-note-meta-tags>${hash}</span>${tags ? `<span class="basket-note-state">${tags}</span>` : done ? '<span class="basket-note-state"><span class="basket-state-text">분류 완료</span></span>' : ''}${noteDaysHtml(selected)}${newsItemOf(selected) ? '<button type="button" class="note-meta-news" data-note-news>기사로 가기</button>' : ''}`;
    // NEWS-클리핑 C2: 뉴스 클리핑 기사 메모(metadata.news_item_id)인 노트는 [기사로 가기] → 뉴스 클리핑 화면에 그 기사를 연다.
    box.querySelector('[data-note-day]')?.addEventListener('change', e => void changeNoteDay(e.currentTarget));
    paintProps();
    box.querySelector('[data-note-news]')?.addEventListener('click', () => { if (requestNewsItem(newsItemOf(selected))) void openOnScreen('outside'); });
    // UI-일기손질 ⑥: each attachment is the shared file line (meeting-compact.js) with a small [Drive에서 열기] at its end.
    // NOTE-파일붙이기: and a ⋯ after it whose one item, [빼기], takes the file off this note (the Drive file stays).
    // FILE-누르면동작: pressing the line acts by kind (file-actions.js); the small [Drive에서 열기] stays and the ⋯ holds [Drive에서 열기] [내려받기] [빼기].
    // NOTE-사진만보기: 사진만 있는 노트(판정 한 곳 photoOnlyFiles)는 첨부 줄 대신 본문 자리에 사진 칸(note-photos.js — 사진 + 작은 '이름 · 크기 ⋯' 줄).
    // NTM1(요청 3965번): 노트 보기 차례는 종류와 상관없이 읽기 칸 틀(아래 detail.innerHTML) 한 곳이 정한다 — 본문 내용(원문 칸·글·HTML·사진) → 정보 줄(폴더·태그·상태·노트 날짜) → 하위·관련 → 메모 → 첨부.
    const attBox = detail.querySelector('[data-note-attachments]'), photoFiles = photoOnlyFiles(selected);
    paintNotePhotos(detail.querySelector('[data-note-photos]'), selected, photoFiles, {rt});
    // S86-03 NOTE-첨부접기: 첨부가 있으면 머리 한 줄 '첨부 N개'(누르면 펼침·접음, 기본 접힘) + 목록. 0개·사진만 노트는 아무것도 그리지 않는다.
    // 펼침은 이 노트를 연 동안만(열 때마다 접힘 — 저장하지 않음). 첨부가 바뀌어 다시 그려도 같은 노트면 펼침 그대로, 개수만 갱신한다.
    const attFiles = photoFiles.length ? [] : (selected.attachments || []), attOpen = attOpenId === selected.id;
    const attRows = attFiles.map(file => {
      const url = driveFileUrl(file.drive_file_id), name = attachmentName(file);
      const link = url ? `<a class="file-line-link" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${esc(name)} Drive에서 열기">Drive에서 열기</a>` : '<span class="file-line-state">링크를 확인할 수 없어요.</span>';
      const more = `<button type="button" class="basket-icon-button note-file-more" data-note-file-more="${esc(file.drive_file_id)}" aria-label="${esc(name)} 메뉴" title="메뉴" aria-haspopup="true" aria-expanded="false" aria-controls="noteDocMenu">${MORE_ICON}</button>`;
      return fileLine({name, meta:fileSize(file.size_bytes), cls:'note-file-line', end:link + more, attrs:` data-note-file="${esc(file.drive_file_id)}" data-fr-row`});
    }).join('');
    attBox.innerHTML = attFiles.length ? `<button type="button" class="note-files-head" data-note-files-toggle aria-expanded="${attOpen}" aria-controls="noteFilesList">첨부 ${attFiles.length}개${chevHtml(attOpen)}</button><div class="note-files-list" id="noteFilesList" data-note-files-list${attOpen ? '' : ' hidden'}>${attRows}</div>` : '';
    attBox.querySelector('[data-note-files-toggle]')?.addEventListener('click', ev => {
      const btn = ev.currentTarget, open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      attBox.querySelector('[data-note-files-list]').hidden = !open;
      attOpenId = open ? selected?.id || null : null;
    });
    attBox.querySelectorAll('.file-line-main').forEach(el => { el.setAttribute('role', 'button'); el.tabIndex = 0; });
    // ATT-이름고치기: 이름 글자(두 번 누르기·꾹 누르기)와 ⋯ [이름 수정]으로 그 자리에서 고친다(file-rename.js, ✎는 따로 두지 않는다).
    attBox.querySelectorAll('[data-note-file]').forEach(line => {
      const file = (selected.attachments || []).find(f => f.drive_file_id === line.dataset.noteFile);
      if (file) markRenameHost(line.querySelector('.file-line-main b'), {target:'note', id:selected.id, driveId:file.drive_file_id, name:String(file.file_name || '')});
    });
  }
  // S67-48 태그 칸 → V90-TG1(이슈 3777): 원본은 노트 표의 태그 칸(app_notes.tags) 하나. 본문·제목의 #글자는 태그가 아니다(더하기·빼기·이름 바꾸기가 본문을 건드리지 않음).
  // 읽기 화면: 더하기·빼기가 곧 태그 저장(saveNoteTags, 읽은 판 updated_at이 그대로일 때만 — 다른 곳에서 바뀌었으면 거절하고 다시 읽음).
  // 고치기 화면: 이 화면의 태그 목록(editTagList)만 바꾼다(저장은 [저장] 그대로, [취소]하면 버림). 칩 이름 = 이름 바꾸기.
  // 고르기 칸의 태그 목록은 잠긴 폴더 노트의 태그를 빼고 모은다(잠금 전 태그 이름도 가림).
  let readPick = null, editPick = null, editTagList = null;
  // NRC1 읽기 화면 체크(note-read-check.js): 주인의 노트 읽기 화면에서만 붙인다 — 수정 중·다른 저장 중·사진 올리는 중·가져오는 중에는 누르지 못하고,
  // 기록 노트(날짜 줄이 있는 노트 — 저장이 조직 기록까지 고치는 서버 함수라 [수정]으로만)는 붙이지 않아 지금처럼 보기만 한다. 저장한 답은 [저장]과 같이 목록·머리 줄에 반영한다.
  const readChecks = createReadChecks({rt, getNote:id => notes.find(n => n.id === id) || null, saveDoc:saveNoteDoc, saveLetters:saveNoteCheckLetters,
    usable:id => !!selected && selected.id === id && !editing && !busy && !waitLine.going(id) && !isImporting(id),
    apply:(id, saved) => { notes = notes.map(n => n.id === id ? saved : n); if (selected?.id === id && !editing) { selected = saved; paintMeta(); } renderList(); pubPhotos(saved); },
    say:text => say(text), toast:text => showToast(text), reload:() => { void reload(); }});
  function mountReadChecks(text, note, tasks = null) {
    if (!note || editing || isRecordLineNote(note) || pinLock.noteHidden(note)) return;
    const kind = text.dataset.noteView;
    if (kind === 'markdown') readChecks.mount(text, note, 'md-view', {read:markdownTaskLines});
    else if (kind === 'doc') readChecks.mount(text, note, hasDoc(note) ? 'doc' : 'md-ed', {read:hasDoc(note) ? null : markdownPhotoCheckLines, tasks});
  }
  const allTags = () => tagGroups(notes.filter(n => !pinLock.noteHidden(n)));
  const editTags = () => editTagList ?? tagsOfNote(selected);
  const tagsDirty = () => !!editTagList && !!selected && !sameTags(editTagList, tagsOfNote(selected));
  function makeTagPicks() {
    const addOf = sel => () => detail.querySelector(`${sel} [data-tag-add]`);
    const opts = (sel, have) => ({all:allTags, have, onAdd:tag => changeTags({add:tag}), findTrigger:addOf(sel), onToggle:open => addOf(sel)()?.setAttribute('aria-expanded', String(open))});
    readPick = createTagPick(detail.querySelector('[data-note-tag-pick]'), opts('[data-note-meta-tags]', () => tagsOfNote(selected).map(tagKey)));
    editPick = createTagPick(detail.querySelector('[data-note-edit-tag-pick]'), opts('[data-note-edit-tag-chips]', () => editTags().map(tagKey)));
  }
  function paintEditTags() {
    const box = detail.querySelector('[data-note-edit-tag-chips]'); if (!box || !selected) return;
    box.innerHTML = tagChipsHtml(editTags(), {link:false, rename:true, addOpen:!!editPick?.isOpen(), ready:!!field});
    editPick?.refresh();
  }
  // 바꾸기: {add:태그} · {remove:key} · {rename:key, to:새 이름}. 되돌림 {ok, message}.
  async function changeTags({add = null, remove = null, rename = null, to = ''}) {
    if (!selected || busy) return {ok:false, message:'지금은 태그를 바꿀 수 없어요.'};
    const step = list => {
      if (add !== null) { const r = addTag(list, add); return r.ok ? {ok:true, tags:r.tags} : r; }
      if (rename !== null) return renameTag(list, rename, to);
      return {ok:true, tags:removeTag(list, remove)};
    };
    if (editing) {
      if (!field) return {ok:false, message:'지금은 태그를 바꿀 수 없어요. 잠시 뒤 다시 눌러 주세요.'};
      const next = step(editTags());
      if (!next.ok) return next;
      editTagList = next.tags; paintEditTags();
      return {ok:true};
    }
    const note = selected, id = note.id, next = step(tagsOfNote(note));
    if (!next.ok) return next;
    if (sameTags(next.tags, tagsOfNote(note))) return {ok:true};
    const run = ++epoch, owner = scope(); lock(true); say('태그 저장 중…');
    try {
      const saved = await saveNoteTags(id, {tags:next.tags, version:note.updated_at}, rt);
      if (run !== epoch || owner !== scope()) return {ok:false, message:'화면이 바뀌어 저장 결과를 확인하지 못했어요.'};
      notes = notes.map(n => n.id === id ? saved : n); renderList(); pubPhotos(saved);
      if (selected?.id === id) { selected = saved; paintMeta(); paintRelatedNow(); }
      say(''); readPick?.refresh();
      return {ok:true};
    } catch (error) {
      if (run !== epoch || owner !== scope()) return {ok:false, message:'화면이 바뀌어 저장 결과를 확인하지 못했어요.'};
      const changed = error?.code === 'note_changed', message = changed ? '노트가 그사이 바뀌었어요. 다시 불러온 뒤 붙여 주세요.' : '태그를 저장하지 못했어요. 다시 눌러 주세요.';
      say(message);
      if (changed) { showToast(message); lock(false); void reload(); }
      return {ok:false, message};
    } finally { if (run === epoch) lock(false); else busy = false; }
  }
  // 고치기 화면 칩 이름 → 이름 바꾸기(작은 묻기 창, 지금 이름이 채워짐). 빈 칸·같은 이름은 그대로.
  async function askRenameTag(key, anchor) {
    const now = editTags().find(t => tagKey(t) === key); if (!now) return;
    const typed = await askText(anchor, {text:'태그 이름 바꾸기 (40자까지)', value:now, max:41});
    if (typed === null || !editing || !typed.trim() || typed.trim().replace(/^#+/, '') === now) return;
    const r = await changeTags({rename:key, to:typed});
    if (!r.ok && r.message) say(r.message);
    detail.querySelector(`[data-note-edit-tag-chips] [data-tag-rename="${CSS.escape(tagKey(cleanTagInput(typed) || now))}"]`)?.focus({preventScroll:true});
  }
  // UI-상단줄제목: with the PC top line (761px~) the open note's title is already in the place, so the head has no title line of its
  // own there (the element is not made); below that width it is made, as before.
  const toplineWide = window.matchMedia('(min-width:761px)');
  function syncHeadTitle() {
    const main = detail.querySelector('[data-note-head-main]'); if (!main || !selected) return;
    const has = main.querySelector('[data-note-read-title]');
    if (toplineWide.matches) { has?.remove(); return; }
    if (has) return;
    const h = document.createElement('h3'); h.className = 'note-head-title'; h.dataset.noteReadTitle = ''; h.textContent = selected.title || '노트'; main.prepend(h);
  }
  toplineWide.addEventListener?.('change', syncHeadTitle);
  // LINK-서로연결(요청 4325): 거울 노트(사업 보고·조직 노트)의 놓인 곳. 노트를 열기 전에 읽어 첫 그림에 함께 선다(새 저장 없음).
  const mirrorPlaces = new Map();
  const readMirror = async note => { try { mirrorPlaces.set(note.id, await readMirrorPlaces(note)); } catch { mirrorPlaces.set(note.id, []); } };
  function placesOf(note) {
    const own = notePlaces(note.id, links);
    const more = (mirrorPlaces.get(note.id) || []).filter(p => !own.some(o => o.kind === p.kind && o.id === p.id));
    return [...more, ...own].sort((a, b) => (a.kind === 'organization' ? 0 : 1) - (b.kind === 'organization' ? 0 : 1));
  }
  // '연결' 줄(link-line.js가 그 칸의 유일한 renderer). tied = 지금 이어진 상대 열쇠(관련·가리키는 노트에서 뺀다), 다 읽기 전에는 null.
  let tied = null, tiedFor = '';
  function paintTies() {
    const host = detail.querySelector('[data-note-links]'); if (!host || !selected) return;
    const note = selected, id = note.id;
    if (tiedFor !== id) { tied = null; tiedFor = id; }
    if (pinLock.noteHidden(note)) { detachLinkLine(host); return; }
    const me = endpointOfNote(note), owner = scope();
    mountLinkLine(host, {me, title:lineTitle(note), from:{kind:'note'}, reuse:returning,
      // 노트↔보고·자료(app_record_links)를 바꾸면 이 노트의 줄만 다시 읽어 칩·연결 줄을 맞춘다.
      reloadLinks:async () => { linkOne.delete(id); await readLinksOf(id); if (selected?.id === id && owner === scope() && !editing && !busy) paintMeta(); },
      noteLinks:me.type === 'note' ? () => links.filter(l => l.note_id === id) : null,
      onState:(keys, settled) => {
        if (selected?.id !== id || owner !== scope() || !settled) return;
        const same = tied && tied.size === keys.size && [...keys].every(k => tied.has(k));
        if (!same) { tied = keys; paintRelatedNow(); }
        settleBack(id);
      },
      newNote:{create:async title => {
        const saved = await createNoteDoc({title:String(title || '새 노트').slice(0, 120), raw_text:''}, rt);
        if (owner === scope()) { notes = [saved, ...notes]; renderList(); }
        return saved;
      }, open:saved => { if (owner === scope() && selected?.id === id && window.KPTURouter?.current === 'basket') void openLinked(saved.id); }}}); // 만드는 사이 다른 노트·화면으로 갔으면 끌고 가지 않는다
  }
  // 읽던 노트에서 다른 노트로 건너가는 길 하나: 연결 줄·글 속 연결한 노트·하위 노트 블록(sub)·창에서 누른 노트(after).
  // 겹 하나를 쌓아 뒤로 한 번 = 읽던 노트의 그 자리(+ after = 누르던 창). 창에서 온 것이면 같은 노트여도 한 칸 쌓는다.
  // 열린 노트가 없으면(목록) 노트를 여는 칸 하나가 그대로 겹이다: 그 칸을 닫고 목록으로 오면 after(라우터 keepBack). 고치던 중이면 askLeave가 먼저 물었고, 읽기 화면으로 연다.
  async function openLinked(id, {after = null, sub = false, mark = null, anchor = null, asked = false} = {}) {
    const from = selected?.id;
    if (from === id && !after) return;
    if (busy) { notify('저장하는 중이에요. 잠시 뒤 다시 눌러 주세요.', {error:true, record:false}); after?.(() => selected?.id === from); return; }
    if (!asked && !await askLeave(anchor)) { after?.(() => selected?.id === from); return; }
    if (!rowById(id)) { // 목록을 읽은 뒤에 생긴 노트: 목록을 한 번 새로 읽는다. 읽던 노트는 그대로 두고, 못 읽으면 말로 알린 뒤 누르던 창을 다시 연다.
      const owner = scope(), still = () => owner === scope() && selected?.id === from && !busy;
      await readAgain(owner, () => [], still).catch(() => {});
      if (!still()) return;
      if (!rowById(id)) { notify('노트를 열지 못했어요. 다시 눌러 주세요.', {error:true, record:false}); after?.(() => selected?.id === from); return; }
      renderList();
    }
    if (pinLock.noteHidden(rowById(id))) { pinLock.askNotes(); return; }
    // 떠나는 칸의 자리는 돌아올 때 여기서 맞춘다(브라우저의 자동 스크롤 복원이 뒤에 덮지 않게, 그 칸만 manual). 열기 바로 앞에서만 — 못 열면 아무것도 바뀌지 않는다.
    if (editing) { // 고치던 글은 새 노트를 다 받은 뒤에만 닫는다(못 받으면 쓰던 그대로)
      if (!canOpen(id)) await makeOpen(id).catch(() => {});
      if (busy || selected?.id !== from) return;
      if (!canOpen(id)) { notify('노트를 열지 못했어요. 다시 눌러 주세요.', {error:true, record:false}); after?.(() => selected?.id === from); return; }
      await finishEdit({force:true});
    }
    if (busy || editing || selected?.id !== from) return;
    const back = from ? null : window.KPTURouter?.keepBack?.(after);
    const depth = subLayers.length, was = history.scrollRestoration; let y = 0;
    const opened = await openReady(id, {focus:false, ready:() => { y = window.scrollY; pageOwnsScroll(!!from); noteComments.detach(); closeMenu(); manual.reset(); cameByLink = !!from && !sub; if (mark) hlReveal = mark; }});
    cameByLink = false;
    if (!opened || selected?.id !== id) { back?.(); pageOwnsScroll(was === 'manual'); if (selected?.id === from && !canOpen(id)) after?.(() => selected?.id === from); return; } // 못 열면 openReady가 말로 알린다
    if (from) {
      if (subLayers.length === depth) pushSubLayer(from, id); // 하위 노트면 open()이 이미 쌓았다
      const top = subLayers[subLayers.length - 1]; if (top) Object.assign(top, {after, y, linked:!sub});
    }
    pageOwnsScroll(false);
    if (from === id && !mark) window.scrollTo({top:0, behavior:'instant'});
    readFocus().focus({preventScroll:true}); // 맨 위에서 시작하는 것은 open()이, 밑줄·메모 자리로 가는 것은 그 칠하기·메모 칸이 한다
  }
  // 연결 줄·고르기 창(link-open.js·link-store.js)이 노트 화면에 묻는 것 한 곳. notes = 목록에 보이는 노트(생활 노트는 life로 따로 — 후보에는 없고 잠금 판정에만 쓴다).
  window.KPTUNoteLinks = {
    notes:() => loaded ? notes : null, life:() => loaded ? lifeNotes.map(x => x.note) : [], isLife:id => lifeNotes.some(x => x.note.id === id),
    askLeave:anchor => askLeave(anchor),
    focus:() => { if (window.KPTURouter?.current === 'basket' && selected && !editing) readFocus().focus({preventScroll:true}); },
    open:(id, {after = null, mark = null, asked = false} = {}) => {
      if (window.KPTURouter?.current !== 'basket' || !loaded || (!selected && lifeNotes.some(x => x.note.id === id))) return false;
      return openLinked(id, {after, mark, asked}); // 열릴 때까지의 약속(늘 참)
    },
    // [노트로 이어 쓰기]: 방금 만든 노트를 목록에 넣고, 노트 화면에 있으면 연다(열린 노트가 있으면 뒤로 한 번 = 그 노트).
    // stay = 그사이 사람이 자리를 옮겼다: 목록에만 넣는다.
    show:(saved, {stay = false} = {}) => {
      if (!loaded || !saved?.id || !saved.workspace_id) return false;
      takeNote(saved, {reveal:!stay});
      if (stay || window.KPTURouter?.current !== 'basket' || editing || busy) { if (!selected) renderList(); return false; }
      if (selected) void openLinked(saved.id); else open(saved.id);
      return true;
    },
    drop:id => {
      if (!loaded || !rowById(id)) return;
      notes = notes.filter(n => n.id !== id);
      if (selected?.id === id) { window.history.back(); return; }
      if (!selected) renderList();
    }};
  // S69-98 NOTE-에버노트 ⑦: 읽기 화면 아래 관련 노트·자료(note-related.js가 그 칸의 유일한 renderer). 잠긴 노트는 제목을 보이지 않는다.
  function paintRelatedNow() {
    const host = detail.querySelector('[data-note-related]'); if (!host || !selected) return;
    if (!bodies.done() || !pinLock.noteHidden(selected) && (tiedFor !== selected.id || !tied)) { host.hidden = true; host.replaceChildren(); return; } // LINK: 이은 기록을 뺀 뒤 한 번에 · NFT1: 비슷한 노트·가리키는 노트는 모든 노트 글로 정한다 — 다 오면 bodiesDone이 그린다
    const owner = scope(), id = selected.id;
    // NOTE-사진만보기 ④: 사진만 있는 노트는 '관련 N'이 처음에 접혀 있다(접힘 기억은 note-related.js의 그 종류 몫).
    // NTB2: 관련 칸에서는 이 노트의 상위 노트·하위 노트를 뺀다(본문 블록·위 경로 줄이 이미 보여 줌 — 같은 목록 두 번 없음).
    const near = new Set(noteParentReady() ? [parentIdOf(selected), ...childrenOf(notes, id).map(k => String(k.id).toLowerCase())].filter(Boolean) : []);
    paintRelated(host, selected, near.size ? notes.filter(n => !near.has(String(n.id).toLowerCase())) : notes, {tagsOf:tagsOfNote, folderOf, hidden:note => pinLock.noteHidden(note), titleOf:lineTitle, scope:owner, fold:photoOnlyFiles(selected).length ? 'photo' : 'note',
      isCurrent:() => owner === scope() && selected?.id === id && !editing,
      openNote:noteId => { if (!busy && notes.some(n => n.id === noteId)) open(noteId); },
      openDocument:docId => { requestLibraryDocument(docId); void window.KPTURouter?.openFrom?.('library'); },
      tied:tied || new Set()});
  }
  function paintRead() {
    syncHeadTitle(); paintPub(); paintAlarm(); paintRelatedNow(); paintSubs();
    const title = detail.querySelector('[data-note-read-title]'), text = detail.querySelector('[data-basket-read-text]'), raw = selected.raw_text || '';
    readChecks.clear(text); // NRC1: 다시 그리는 동안 앞 그림의 체크 누르기는 끊는다(그린 뒤 mountReadChecks가 다시 붙인다)
    if (title) title.textContent = selected.title || '노트';
    sendWhere(selected.title || '제목 없음');
    detail.querySelector('[data-note-telegram]').hidden = !noteCopyPayload(selected);
    detail.querySelector('[data-note-add-record]').hidden = !isOrgNote(selected);
    const owner = scope(), id = selected.id;
    // BUG-노트HTML표시: .html attachments show in the same sandboxed frames as the memo read view (html-frame.js),
    // under the body text. A note whose only content is HTML has no "no body" sentence.
    const htmlCount = id ? paintHtmlAttachments(detail.querySelector('[data-basket-html-views]'), {noteId:id, attachments:selected.attachments, rt, isCurrent:() => owner === scope() && selected?.id === id}) : 0;
    // NOTE-파일붙이기: a note made of files only (any kind) shows just its file cards, without the "no body" box.
    const files = (selected.attachments || []).length;
    // NOTE-주소로 가져오기: 맨 위 원문 칸(원문 링크·가져오는 중·실패 안내). 가져오는 동안에는 본문 자리('주소만')를 잠시 감춘다(회색 막대가 그 자리).
    const importing = paintNoteSource(detail.querySelector('[data-note-source]'), selected, {rt, say, onChange:saved => {
      if (owner !== scope() || selected?.id !== id) return;
      if (saved?.metadata) applySaved(id, saved);
      if (!editing) paintRead();
    }}).busy;
    // NTB2: 하위 노트는 본문 속 블록. 본문(doc)이 있으면 그 안에(withBlocks), 없으면 글 바로 아래 칸에 같은 블록으로.
    // 본문이 빈 노트(서버가 만든 사업 보고 묶음 등)는 블록만 든 본문으로 그린다 — 다른 노트처럼 본문 칸 안에.
    // 글을 못 받은 줄(가벼운 줄만 있음): '본문이 없는 노트'로 보이지 않고 [다시 시도] — 빈 글로 고쳐 저장하는 길을 막는다(본문 문 bodyRow).
    // 같은 판 글이 아닌 줄(글이 없거나, 메타 쓰기로 판만 올라 옛 글인 줄)은 옛 글·빈 글을 보이지 않고 본문 문(bodyRow)으로 새 글을 받아 다시 그린다. 못 받으면 [다시 시도].
    if (!hasBody(selected)) {
      text.hidden = false; text.classList.add('basket-read-empty');
      if (bodyMiss === id) { text.innerHTML = '<p>노트 글을 받지 못했어요.</p><button type="button" class="secondary" data-note-body-retry>다시 시도</button>'; return; }
      text.innerHTML = waitHtml({rows:3, h:20}); void fetchBody(id); return;
    }
    const blockOnly = !hasDoc(selected) && !raw && kidsOf(selected).length > 0;
    const docNote = blockOnly || hasDoc(selected), subs = paintSubBlocks(docNote), docSubs = docNote ? subnoteIdsIn(withBlocks(blockOnly ? null : selected.doc)).length : 0;
    const blank = !raw && !docSubs;
    text.hidden = importing || (blank && (htmlCount > 0 || files > 0 || subs > 0));
    text.classList.toggle('basket-read-empty', blank);
    if (blank) return showPlainText(text, htmlCount || files || subs ? '' : '본문이 없는 노트입니다.');
    // ED③ 노트: 본문 그리기는 업무 자료 오른쪽 칸 읽기와 같은 부품 한 곳(note-read-body.js, 요청 4420).
    const isCurrent = () => owner === scope() && selected?.id === id && !editing, marks = () => { if (owner === scope() && selected?.id === id) noteMarksNow(); };
    const gtasks = noteTaskProvider(selected.id, {rt}), checks = () => { if (isCurrent() && !blockOnly) mountReadChecks(text, selected, gtasks); }; // NRC1
    paintNoteBody(text, selected, {rt, docNote:blockOnly ? {...selected, doc:withBlocks(null)} : selected, docOpts:{tasks:gtasks, shape:docSubs ? withBlocks : null, subnote:subTitle, embed:embedCtx()},
      isCurrent, onDoc:() => { paintWaits(); noteMarksNow(); checks(); bodyDrawn(); }, onText:() => { marks(); checks(); if (owner === scope() && selected?.id === id) bodyDrawn(); }});
  }
  function paintMode() {
    if (!selected) return;
    const hold = holdRead(), read = detail.querySelector('[data-note-read]');
    read.hidden = editing && !hold; read.inert = hold;
    detail.querySelector('[data-note-head-main]').hidden = editing && !hold; if (editing) closeMenu();
    // The link form was openSet from the ⋯ menu; when it closes, focus goes back to the ⋯ (there is no [연결하기] button left to find).
    const linking = manual.isOpen(); if (linkOpen && !linking && !editing) detail.querySelector('[data-note-more]')?.focus({preventScroll:true}); linkOpen = linking;
    // [취소][저장] 줄은 편집기가 다 선 뒤에 한 번 보인다(fieldLoading) — 편집기가 늦게 들어오며 줄이 아래로 밀려 누른 자리가 본문이 되던 것, 편집기 없이 [저장]이 눌리던 것을 막는다.
    detail.querySelector('[data-note-editor]').hidden = !editing; detail.querySelector('[data-note-editor]').classList.toggle('is-making', hold); detail.querySelector('[data-note-edit-actions]').hidden = !editing || fieldLoading;
    (editing ? readPick : editPick)?.close(); if (editing) paintEditTags();
  }
  // UI-돌아가기머리줄: '‹ 노트' (phones only) from the list, '‹ (name)' (every width) when opened from another screen.
  const NOTE_BACK = '<button type="button" class="basket-back note-back" data-note-back aria-label="노트 목록으로"><span aria-hidden="true">‹</span> 노트</button>';
  const LINKED_BACK = NOTE_BACK.replace('노트 목록으로', '누르던 곳으로'); // 연결 줄로 온 노트: 뒤로가기와 같은 한 칸
  function showDetail() {
    ++shown; // 아래 ++epoch와 짝(STAB131: 열기만 있었는지 가린다)
    // UI-기록아이콘: openSet from a project's or organization's record line, the note has no history entry of its own (one back
    // returns to that project or organization, like an update openSet from there) and its head back reads "‹ (name)" (UI-돌아가기머리줄).
    const from = !!selected && !!basketNoteOrigin(selected.id, rt);
    // NAV-PC앞뒤통일: › (or the browser's forward) over this note's entry opens the same note again (reopen).
    const reopenId = selected?.id;
    // 요청 5177: 밖에서 이 노트 주소로 새로 열었으면(겹 없는 첫 칸에 ?doc=) 그 칸은 목록 자리로 돌려 둔다 — 뒤로가기 한 번이 노트 목록이고, 거기서 새로고침해도 목록이다.
    if (!from && !layer && !history.state?.kptuLayers?.includes('basket-notedoc')) window.KPTURouter?.setPlace?.('basket', {doc:null});
    if (!from) layer ||= window.KPTURouter?.layer?.open('basket-notedoc', {close: () => !busy && close({fromBack:true}), reopen: () => open(reopenId)}) || null;
    // 수정 중 새로고침하면 노트는 읽기로 열린다 — 기록에 남은 수정 칸을 이어받아 바로 돌려준다(뒤로가기 한 번이 헛돌지 않게).
    if (!from && !editing && !editLayer) void window.KPTURouter?.layer?.open('basket-noteedit', {adoptOnly:true, close: () => true})?.close();
    // NAV-새로고침제자리: the open note is written on its own entry (?doc=), so a reload reopens it; close drops it first.
    if (layer && selected) window.KPTURouter?.setPlace?.('basket', {doc:selected.id});
    memoPanel.close(); ++epoch; dropField(); editing = false; editFrom = rest = null; linkOpen = false; placeDetail(); onOpenChange(true);
    // UI-엔터저장: title Enter / body Ctrl+Enter (PC) save through the shared rule (enter-save.js).
    detail.dataset.enterSave = '[data-note-save]';
    detail.innerHTML = `<div class="basket-detail-head">${linkedNote() ? LINKED_BACK : basketBackHtml(selected?.id, NOTE_BACK, rt)}<div class="note-head-main ds-doc-icons" data-note-head-main>${NOTE_HEAD_ICONS}</div></div><div class="basket-read note-read" data-note-read><nav class="note-crumb" data-note-crumb aria-label="상위 노트" hidden></nav><div class="note-places" data-note-places role="group" aria-label="놓인 곳" hidden></div><p class="note-pub-line" data-note-pub-line hidden></p><p class="note-pub-line note-alarm-line" data-note-alarm-line hidden><button type="button" class="row-act note-pub-act" data-note-alarm-open></button></p><div class="ni" data-note-source hidden></div><p class="note-source-line" data-note-summary-source hidden></p><section class="mr-top line-w" data-note-review aria-label="돌아보기" hidden></section><div class="basket-read-text line-w" data-basket-read-text tabindex="-1" role="region" aria-label="노트 본문"></div><section class="note-sub-box" data-note-subs aria-label="하위 노트" hidden></section><div class="basket-html-views" data-basket-html-views tabindex="-1" role="region" aria-label="HTML 첨부 화면"></div><div class="note-photos" data-note-photos tabindex="-1" role="region" aria-label="사진" hidden></div><p class="basket-note-meta" data-note-meta></p><div class="note-props" data-note-props role="group" aria-label="속성" hidden></div><div data-note-tag-pick hidden></div><section class="link-box" data-note-links aria-label="연결" hidden></section><section class="note-rel-box" data-note-related aria-label="연결·관련 노트" hidden></section><section class="memo-th" data-note-comments aria-label="댓글"></section></div><div class="basket-editor note-editor" data-note-editor hidden><label class="basket-text-label">노트 제목<textarea rows="1" data-note-title-input data-autogrow data-enter-field="single" autocomplete="off" enterkeyhint="done"></textarea></label><div class="note-body-field" data-note-body-field role="group" aria-label="본문"></div><div class="note-edit-tags" data-note-edit-tags role="group" aria-label="태그"><span class="note-meta-tags" data-note-edit-tag-chips></span><div data-note-edit-tag-pick hidden></div></div></div><div data-note-attachments class="note-files" tabindex="-1" role="region" aria-label="첨부 파일"></div><button type="button" data-note-reload hidden>노트 최신화</button><div data-basket-manual hidden></div><div class="basket-actions note-edit-actions save-row save-row-sticky" data-note-edit-actions hidden><button type="button" class="secondary save-row-start" data-note-big-write>큰 창에서 수정</button><span class="ds-doc-icons save-row-start">${noteMemoBtn()}</span><button type="button" class="secondary" data-note-cancel>취소</button><button type="button" class="primary" data-note-save>저장</button></div><p data-basket-status role="status"></p>`;
    manual.attach(detail.querySelector('[data-basket-manual]'));
    makeTagPicks();
    // NOTE-내용확대축소(S61-16 ③): 읽기 머리 줄 [−] 100% [+] — 노트 글(--note-zoom)과 HTML 첨부(html-frame.js가 다시 그림)만 바뀐다.
    // NOTE-배율자리(S61-45): 폰 폭은 글 크기 아이콘 한 칸, 누르면 아래로 펼침(제목 자리 확보). 폴드 펼침·PC는 묶음 그대로.
    zoomBox?.destroy(); zoomBox = zoomFoldControl();
    detail.querySelector('[data-note-head-main]').prepend(zoomBox.node);
    peek?.destroy(); peek = bindNoteHeadPeek(detail.querySelector('.basket-detail-head'));
    // NOTE-글폭(S61-21): 글 줄 기본 폭 한 줄 약 40자 + 글 오른쪽 끝 손잡이(폭은 서버, 일기·쓰기 창과 같은 값). 손잡이는 다시 그려지는 글 칸 밖(읽기 칸)에 둔다.
    lineGrip?.destroy(); lineGrip = mountLineWidth({host:detail.querySelector('[data-note-read]'), target:detail.querySelector('[data-basket-read-text]')});
    paintZoom();
    splitOf(nxBody)?.update(); // NFS1: 새 머리 줄의 ⤢를 그리는 그 자리에서 보임·이름까지(나중에 바뀌지 않게)
  }
  let zoomBox = null, lineGrip = null, peek = null;
  const paintZoom = () => { detail.style.setProperty('--note-zoom', String(zoomScale())); lineGrip?.place(); };
  window.addEventListener(NOTE_ZOOM_EVENT, paintZoom);
  // 잠금이 풀리거나 다시 잠기면 목록을 다시 그린다. 열린 노트가 다시 잠긴 폴더에 있으면 닫는다(그 자리에 자료를 남기지 않음).
  // S67-23: 고치던 중(저장 안 한 글이 있음)에 다시 잠기면 버리지 않고 정리함째 잠금 화면 뒤에 숨긴다 — PIN을 풀면 쓰던 그대로 돌아온다.
  // 큰 쓰기 창(화면 위에 뜬 창)이 열려 있으면 숨길 수 없으니 지금처럼 닫는다.
  const holdable = () => editing && !bigWriter && !busy && window.KPTURouter?.current === 'basket' && (textDirty() || manual.hasDraft() || noteComments.hasDraft());
  // 기록 넣기 06: 기능 목록을 아직 모를 때 연 노트는 넣은 기록 칸 없이 그려진다 — 목록이 오고 운영자 키가 있으면 읽던 노트를 한 번 다시 그린다(넣은 기록이 든 노트만).
  if (!Array.isArray(featuresNow(rt))) void myFeaturesOrNull(rt).then(() => { if (embedOn(rt) && loaded && selected && !editing && JSON.stringify(selected.doc || '').includes('"record_embed"')) paintRead(); });
  window.addEventListener('kptu:feature-lock-changed', () => {
    if (!loaded) return;
    if (selected && pinLock.noteHidden(selected)) {
      memoPanel.close(); // 판은 잠금 화면 위에 남지 않는다
      if (pinLock.held() === 'basket') return;
      if (holdable()) { closeMenu(); pinLock.askNotes({notes:true}, {hold:true}); return; }
      close({focus:false, force:true}); return;
    }
    if (!selected) renderList();
  });
  // 잠금 화면에서 PIN 없이 정리함으로 왔으면(붙들어 둔 노트를 놓음) 잠긴 노트는 닫는다 — 그 자리에 자료를 남기지 않는다.
  window.addEventListener('kptu:view-changed', event => {
    if (event.detail?.view === 'basket' && loaded && selected && pinLock.noteHidden(selected)) close({focus:false, force:true, fromBack:true});
  });
  // PC: 열린 노트 읽기 칸 위에서만 Ctrl+휠·Ctrl+(+ − 0)이 이 배율을 바꾼다(고치는 중에는 브라우저 그대로).
  bindZoomKeys(detail, {active:() => !!selected && !editing && !detail.hidden});
  // NFT1: 노트를 열려면 그 노트 글과 하위·상위 노트 글(본문 속 블록·위 경로 줄), 연결, 게시 상태가 있어야 한다 — 다 있으면 누른 그 자리에서 열고, 없으면 그것부터 받아 연다.
  // 기다리는 사이 다른 노트를 누르거나 화면을 떠나면 열지 않는다(openAsk).
  let openAsk = 0;
  const openIds = id => { const out = [id]; if (noteParentReady()) { out.push(...childrenOf(notes, id).map(n => n.id)); for (let up = findNote(parentIdOf(rowById(id))), i = 0; up && !out.includes(up.id) && i < 12; up = findNote(parentIdOf(up)), i++) out.push(up.id); } return out; };
  const needsMirror = id => isMirrorNote(rowById(id)) && !mirrorPlaces.has(id);
  const canOpen = id => openIds(id).every(x => !rowById(x) || hasBody(rowById(x))) && (linksKnown || linkOne.get(id) === true) && sideKnown.has('pub') && !needsMirror(id);
  async function makeOpen(id) {
    const [got] = await Promise.all([bodies.need(openIds(id), {own:true}), linksKnown || linkOne.get(id) === true || readLinksOf(id), sideKnown.has('pub') || sideRun.pub, needsMirror(id) && readMirror(rowById(id))]);
    return got || openIds(id).slice(0, 1).every(x => hasBody(rowById(x)));
  }
  // 돌려줌: 그 노트가 열렸나. ready는 열기 바로 앞에 할 일(두 칸에서 앞 노트 정리).
  async function openReady(id, {focus = true, ready = null} = {}) {
    if (!canOpen(id)) {
      const mine = ++openAsk, owner = scope(), was = selected?.id, run = epoch;
      const got = await makeOpen(id).catch(() => false);
      if (mine !== openAsk || owner !== scope() || selected?.id !== was || (was && run !== epoch) || editing || pick.active || window.KPTURouter?.current !== 'basket') return false;
      if (!got || !canOpen(id)) { if (rowById(id)) notify('노트를 열지 못했어요. 다시 눌러 주세요.', {error:true, record:false}); else renderList(); return false; }
    }
    ready?.(); open(id, {focus}); return selected?.id === id;
  }
  function open(id, {focus = true} = {}) {
    if (openLife(id)) return;
    if (pinLock.noteHidden(notes.find(n => n.id === id))) { pinLock.askNotes(); return; }
    if (openReportOf(id)) return;
    if (!canOpen(id)) { void openReady(id, {focus}); return; }
    ++openAsk;
    if (!selected) listScroll = window.scrollY;
    const downFrom = layer && selected && noteParentReady() && selected.id !== id && childrenOf(notes, selected.id).some(k => k.id.toLowerCase() === String(id).toLowerCase()) ? selected.id : null;
    const other = selected?.id !== id;
    selected = notes.find(n => n.id === id); if (!selected) return;
    if (downFrom) pushSubLayer(downFrom, selected.id);
    showDetail();
    // 다른 노트를 열면 맨 위(머리 아래 '놓인 곳' 줄)에서 시작한다. 밑줄·메모 자리로 가는 열기는 이 뒤에 그 자리로 굴리고,
    // 뒤로 돌아온 화면의 읽던 자리는 라우터(restoreScroll)가 다시 맞춘다.
    if (other) window.scrollTo({top:0, behavior:'instant'});
    paintRead(); paintMeta(); paintMode(); lineGrip?.place();
    void loadHighlights().catch(() => {}); // 노트 밑줄(S62-17) — 읽히면 onHighlights가 칠한다
    noteComments.attach(detail.querySelector('[data-note-comments]'), {type:'note', id:selected.id, title:lineTitle(selected)}); memoPanel.paintCount();
    if (splitOpen()) renderList(); // 왼쪽 나무에 지금 연 노트 표시
    if (focus) readFocus().focus({preventScroll:true}); // 긴 본문에 초점을 주며 화면이 굴러 머리 줄이 밀려나지 않게
  }
  // S69-27: 두 칸에서 노트를 연 채 왼쪽 나무의 다른 노트를 누르면 그 노트로 바꾼다(고치던 글이 있으면 먼저 묻는다). 열린 노트가 없으면 그냥 열기.
  async function switchNote(id, anchor) {
    if (!selected) { open(id); return; }
    if (selected.id === id || busy) return;
    if (openReportOf(id)) return;
    if (textDirty() || manual.hasDraft()) {
      const was = selected.id;
      if (!(await askConfirm(anchor, {text:textDirty() ? '수정하던 노트를 저장하지 않고 다른 노트를 열까요?' : '작성 중인 연결 입력을 삭제하고 다른 노트를 열까요?', ok:textDirty() ? '저장 안 함' : '삭제', danger:true})) || busy || selected?.id !== was) return;
    }
    await openReady(id, {ready:() => { noteComments.detach(); bigWriter?.close({silent:true}); bigWriter = null; closeMenu(); manual.reset(); }});
  }
  // ED③ 노트: the new big window (note-window.js) with a title row, [폴더 ▾], [📎 첨부] and the line shortcuts. It saves a note (createNoteDoc
  // with its saved form) and closes; the saved note then opens here in its read view. ✕·[취소] with unsaved text asks first (the shared big
  // window's leave check); Back closes at once and the text is kept for the next [+ 새 노트] (newDraft below).
  // NOTE-목록에파일놓기: dropped = PC files dropped on the list; the title box starts with the first file's name.
  // NQ1: 여는 길은 [+ 새 노트]·폴더 ⋯ [새 노트]·보드 빈 곳 [새 노트 쓰기]·파일 놓기 넷이고 모두 이 창 하나(옛 입력 줄은 없다).
  // 저장하지 않고 닫은(뒤로 가기 등) 새 노트 글은 이 탭 메모리에만 두었다가 다음 [+ 새 노트] 창에 다시 채운다(옛 입력 줄이 받아 두던 것과 같음,
  // 브라우저 저장소 쓰지 않음). 파일 놓기로 연 창은 제 글만 쓰고 이 글을 건드리지 않는다. 계정·작업공간이 바뀌면 버린다.
  let newDraft = {owner:'', text:'', props:null};
  async function openNew(dropped = null) {
    if (bigWriter?.closed) { showToast('앞서 쓴 노트를 저장하는 중이에요. 잠시 뒤 다시 눌러 주세요.'); return; }
    if (selected || busy || bigWriter || bigWindowOpen()) return;
    const owner = scope();
    if (newDraft.owner !== owner) newDraft = {owner, text:'', props:null};
    const {openNoteWindow} = await import('./note-window.js');
    if (owner !== scope() || selected || bigWriter) return;
    // WP3: '저장한 글' 칸에서 쓴 새 노트는 저장한 글로(창의 [폴더 ▾]에서 다른 곳을 고르면 그곳). 창에 보인 자리(goSaved)가 곧 저장할 자리 — 늦게 끝난 저장도 같다.
    const toSaved = at === NEWS_SAVED && newsMarks.savedOn(); let goSaved = toSaved;
    const outsideLabel = () => { goSaved = toSaved && !addTarget() && !addPick; return goSaved ? NEWS_NAMES[NEWS_SAVED] : OUTSIDE_NAME; };
    const mine = bigWriter = openNoteWindow({text:dropped ? '' : newDraft.text, title:'새 노트', rt, dropped, day:dropped ? '' : newDraft.day, blocks:true, heading:dropped ? droppedTitle(dropped) : '', noteFolder:{label:() => folderName(addTarget()) || outsideLabel(), get:() => addTarget(), set:id => { addPick = {at, folder:id}; }, open:trigger => openAddPicker(trigger)}, noteLinks:linksFor('', {big:true}),
      // 속성 줄(요청 4327번): 칸 세트가 있는 폴더면 만들기 창에서 값을 바로 넣는다. 그리기는 노트 열기와 같은 부품, 번호 계산은 fillAutoNumbers와 같은 nextNumber·numberValues.
      props:{initial:dropped ? null : newDraft.props, entries:(folderId, values) => folderById(folderId) ? noteProps({props:values}, folderId, folders) : [],
        next:prop => nextNumber(prop, numberValues(prop)), taken:(prop, value) => numberTaken(value, numberValues(prop))},
      onClose:({saved, text:letters, day:pickedDay, late, folder, props:typed}) => {
      if (!late || bigWriter === mine) bigWriter = null;
      if (owner !== scope()) return;
      if (saved?.subs) notes = [...saved.subs, ...notes]; // 새 노트 창에서 만든 하위 노트
      if (!dropped) newDraft = {owner, text:saved ? '' : String(letters || ''), day:saved || !letters ? '' : pickedDay, props:saved ? null : (typed && Object.keys(typed).length ? typed : null)};
      // NOTE-주소로 가져오기: [가져오기]로 만든 노트는 폴더까지 넣은 채 만들어졌고 목록 줄은 아래 syncImported가 올린다(열지 않고 목록에 둔다).
      if (saved?.kind === 'note' && !saved.imported) { if (!(late ? folder : addTarget()) && goSaved) savedMover.toSaved(saved.id); noteAdded(saved, {open:!late || (!selected && window.KPTURouter?.current === 'basket'), into:late ? folder : addTarget()}); return; }
      const again = host.querySelector('[data-note-new]'); if (again?.getClientRects().length) again.focus({preventScroll:true});
    }});
    if (bigWriter) bigWriter.paint = () => bigWriter?.paintFolder?.();
  }
  // A new note (the write window) goes into the folder named on the window's [폴더 ▾] (addTarget): the folder being viewed,
  // unless another one was picked there. It then opens.
  // NOTE-바로보이기(2026-11-30 사용자 "새로고침 안 해도 방금 추가한 노트가 보였으면 함"): 목록 전체를 다시 읽지 않고 서버가 돌려준 새 줄을
  // 목록 자료에 넣어(takeNote) 한 번 그린다. 그 노트가 든 폴더는 왼쪽 나무·오른쪽 칸에서 펼쳐 새 줄이 바로 보인다.
  function noteAdded(saved, {open, into = addTarget()}) {
    void putNewNote(saved, into, scope(), open);
  }
  // 읽던 노트를 떠날 때 묻는 말 하나. to = 어디로: 목록·상위 노트·앞 화면(연결로 온 노트)·다른 곳(연결을 눌러 건너갈 때).
  const closeText = (to = '목록으로 돌아갈까요?') => textDirty() ? `수정하던 노트를 저장하지 않고 ${to}` : manual.hasDraft() ? `작성 중인 연결 입력을 삭제하고 ${to}` : '';
  const upText = () => closeText(linkedNote() ? '앞 화면으로 돌아갈까요?' : '상위 노트로 돌아갈까요?');
  // 묻고, 버리기로 했으면 쓰던 연결 입력을 비운다. 돌려줌: 떠나도 되나. 기다리는 사이 다른 노트가 열렸거나 작업이 시작됐으면 떠나지 않는다.
  async function askLeave(anchor, text = closeText('다른 곳으로 갈까요?')) {
    if (!selected || !text) return true;
    const id = selected.id;
    if (!(await askConfirm(anchor, {text, ok:textDirty() ? '저장 안 함' : '삭제', danger:true})) || busy || selected?.id !== id) return false;
    if (!editing) manual.reset();
    return true;
  }
  // S48-28: 화면 안 버튼·Esc로 닫을 때는 공용 작은 확인창으로 묻는다. 기다리는 사이 다른 노트가 열렸거나 작업이 시작됐으면 그대로 둔다.
  async function askClose(anchor) {
    if (!selected) return true;
    return await askLeave(anchor, closeText()) && close({force:true});
  }
  function pushSubLayer(from, childId) { // after·y·linked는 openLinked가 적는다
    const entry = {from, h:null, after:null, y:null, linked:false, resume:resumeParent && resumeParent.from === from ? resumeParent : null};
    entry.h = window.KPTURouter?.layer?.open(`basket-notesub-${subLayers.length + 1}`, {
      close: () => {
        if (busy) return false;
        const text = upText(); if (text && !confirmLeave(text)) return false;
        const at = subLayers.indexOf(entry); if (at >= 0) subLayers.splice(at);
        if (notes.some(n => n.id === from)) { returning = true; const going = openReady(from); returning = false; const depth = subLayers.length; void going.then(ok => { if (ok) { if (entry.y !== null) backTo(from, entry.y); void resumeEdit(entry.resume); entry.after?.(() => selected?.id === from && subLayers.length === depth); } }); } else close({focus:false, force:true, fromBack:true});
        return true;
      },
      reopen: () => open(childId),
    }) || null;
    if (entry.h) subLayers.push(entry);
  }
  // 연결 줄로 떠났던 노트로 돌아오면 읽던 자리로. 아래 칸(연결·관련)이 늦게 차서 덜 내려갔으면 연결 줄을 다 읽은 때 한 번 더 맞춘다.
  let backSpot = null;
  function backTo(id, y) {
    window.scrollTo({top:y, behavior:'instant'});
    backSpot = window.scrollY < y - 1 ? {id, y, at:window.scrollY} : null;
  }
  function settleBack(id) {
    const spot = backSpot; backSpot = null;
    if (spot?.id === id && Math.abs(window.scrollY - spot.at) < 2) window.scrollTo({top:spot.y, behavior:'instant'});
  }
  // 겹 모두(맨 위부터)를 라우터에 돌려준다 — 노트를 닫거나 화면을 비울 때.
  function releaseSubLayers() { const subs = subLayers; subLayers = []; for (let k = subs.length - 1; k >= 0; k--) subs[k].h.close(); }
  // 위 줄 '상위 노트 › …'을 눌러 올라갈 때: 그 노트를 열 때 쌓은 겹부터 위 겹을 돌려주고(기록 칸이 같이 줄어든다) 그 노트를 연다. 겹이 없으면 그냥 연다.
  async function goUp(id) {
    const at = subLayers.findIndex(l => l.from.toLowerCase() === String(id).toLowerCase());
    if (at < 0) { open(id); return; }
    const gone = subLayers.splice(at); await Promise.all(gone.reverse().map(l => l.h.close()));
    if (!busy) open(id);
  }
  // 연결로 온 노트인가(하위 노트로 내려온 것은 아님 — 그 '‹ 노트'는 목록으로). cameByLink = 지금 그 노트를 그리는 중(겹은 그린 뒤에 쌓인다).
  let cameByLink = false, returning = false;
  const linkedNote = () => cameByLink || !!subLayers.length && subLayers[subLayers.length - 1].linked;
  // Esc·연결로 온 노트의 '‹ 노트': 맨 위 한 겹을 뒤로가기로 닫는다 — 돌아가는 일(상위 노트·읽던 자리·누르던 창)은 그 겹의 close 한 곳. 겹이 없으면 목록으로.
  async function askUp(anchor) {
    const top = subLayers[subLayers.length - 1]; if (!top) return askClose(anchor);
    if (!await askLeave(anchor, upText()) || !subLayers.includes(top)) return false; // 버리기로 했으면 입력은 비워져 겹 닫기가 또 묻지 않는다
    return !!window.KPTURouter?.back?.();
  }
  // 뒤로가기(겹 닫기)는 라우터가 그 자리에서 답을 받아야 해서 브라우저 기본 확인창을 그대로 쓴다(S48-28 예외).
  const confirmLeave = text => window.confirm(text); // 뒤로가기 두 길(겹 닫기·노트 닫기)이 같은 한 곳으로 묻는다
  function close({focus = true, force = false, fromBack = false} = {}) {
    ++openAsk;
    if (selected) dropPlain(); // 닫은 뒤 다시 누르면 보고서로
    if (!selected) return true;
    if (!force) { const text = closeText(); if (text && !confirmLeave(text)) return false; }
    memoPanel.close({leaving:!!layer}); noteComments.detach(); // 쓰던 메모는 이 화면 메모리에 남아 같은 노트를 다시 열면 그대로 보인다(묻지 않음).
    bigWriter?.close({silent:true}); bigWriter = null; dropField();
    const wasSplit = splitOpen();
    closeMenu(); const id = selected.id; ++epoch; ++shown; selected = null; editing = false; manual.reset();
    detail.replaceChildren(); placeDetail(); sendWhere(null); onOpenChange(false); renderList();
    if (!fromBack) window.KPTURouter?.setPlace?.('basket', {doc:null});
    endQuoteTrip(); releaseSubLayers(); const openedLayer = layer; layer = null; pageOwnsScroll(false); if (!fromBack) openedLayer?.close();
    if (window.KPTURouter?.current === 'basket' && !wasSplit) window.scrollTo({top:listScroll, behavior:'instant'}); // 두 칸이면 나무는 그 자리 그대로
    if (focus) ((id ? host.querySelector(`[data-note-row="${CSS.escape(id)}"]`) : null))?.focus({preventScroll:true});
    if (missedRead && !busy) void refresh(); // STAB131: 노트를 보는 사이 못 쓴 목록 읽기
    return true;
  }
  // ED③ 노트: [수정] opens the note in the new editor (an old note without doc is converted in memory only; nothing is written by opening).
  // The note's version (updated_at) at that moment is the save's guard: a note changed in another tab or device is refused (note_changed).
  // keep: 읽고 있던 노트의 ⋯ [수정] — 읽던 자리에서 시작(막 연 노트·제목 고치기(F2)·[+ 기록]은 맨 위에서).
  // 본문 문(요청 4855번 검토): 노트 글을 보이거나 고치는 길은 모두 이 문을 지난다. 같은 판의 글이 있는 줄을 돌려주고(없으면 그 노트 글만 바로 받음),
  // 못 받으면 null — 부른 쪽은 고치기를 열지 않고 [다시 시도]를 보인다(빈 글·옛 글로 저장해 다른 글을 덮지 않게).
  async function bodyRow(id) {
    const now = rowById(id); if (!now) return null;
    if (hasBody(now)) return now;
    await bodies.need([id], {own:true}).catch(() => false);
    const row = rowById(id); return row && hasBody(row) ? row : null;
  }
  // 열린 노트의 글 받기 [다시 시도](읽기 칸 안 단추).
  // 읽기 칸의 글 받기(paintRead가 부름): 받는 중이면 그 답을 같이 기다리고, 받으면 그 글로 다시 그린다. 못 받으면 bodyMiss → [다시 시도].
  let bodyMiss = null; const bodyFetching = new Set();
  async function fetchBody(id) {
    if (bodyFetching.has(id)) return;
    bodyFetching.add(id); const owner = scope();
    try {
      const row = await bodyRow(id);
      if (owner !== scope() || selected?.id !== id || editing) return;
      if (row) { bodyMiss = null; selected = row; say(''); } else bodyMiss = id;
      paintRead(); if (row) paintMeta();
    } finally { bodyFetching.delete(id); }
  }
  function retryBody() { if (!selected || editing || busy) return; bodyMiss = null; paintRead(); }
  async function startEdit({keep = false} = {}) {
    if (selected && readChecks.going(selected.id)) { const id = selected.id; await readChecks.settled(id); if (selected?.id !== id) return; } // 기다리는 사이 다른 노트로 갔으면 그만. NRC1: 읽기 화면에서 누른 체크가 저장된 뒤의 판으로 연다
    if (!selected || editing || busy) return;
    if (!hasBody(selected)) { // 고치기는 같은 판의 글로만 연다
      const id = selected.id, run = epoch, row = await bodyRow(id);
      if (run !== epoch || selected?.id !== id || editing || busy) return;
      if (!row) { bodyMiss = id; paintRead(); say('노트 글을 받지 못해 수정을 열지 않았어요. [다시 시도]를 눌러 주세요.'); return; }
      selected = row; paintRead(); paintMeta();
    }
    if (waitLine.going(selected.id)) { report('사진을 올리는 중이에요. 다 올라간 뒤에 수정할 수 있어요.'); return; }
    endQuoteTrip(); editFrom = {spot:keep ? readSpot() : null, y:window.scrollY}; rest = null; editing = true; pushEditLayer(selected.id); fieldLoading = true; bodyCursor = false; const f = fields(), id = selected.id, run = epoch; f.title.value = selected.title || ''; say('');
    fieldBase = selected.updated_at; fieldBodyAt = bodyAt(selected); fieldText = textOf(selected); photoTouched = false; editTagList = tagsOfNote(selected);
    paintMode(); if (!editFrom.spot) { fitHeight(f.title); f.title.focus(); } // UI-줄입력늘어나기: 긴 제목도 열자마자 전체가 보이게
    const host = detail.querySelector('[data-note-body-field]');
    try {
      // NOTE-제목서식줄고정(S61-16 ②): 제목 칸은 서식 줄과 한 묶음으로 편집기 위 띠에 들어가 위에 붙는다(닫으면 제자리로 돌아온다).
      // NTB2: 편집기는 하위 노트 블록을 놓은 본문으로 연다(블록 없는 하위 노트는 끝에, 옛 링크 줄은 블록으로 — 저장할 때 그 모양으로 굳는다).
      const made = await mountEditField(host, selected, {photos:photosFor(id), files:filesFor(id), lead:f.title.closest('label'), blocks:blocksFor(id), noteLinks:linksFor(id), tasks:noteTaskProvider(id, {rt}),
        shape:value => (noteParentReady() ? placeSubnotes(value, childrenOf(notes, id)).value : value), records:{org:isOrgNote(selected)}});
      if (run !== epoch || !editing || selected?.id !== id || !host.isConnected) { made.destroy(); return; }
      field?.destroy(); field = made; subsBase = made.getValue(); paintEditTags();
    } catch { if (run === epoch && editing) say('수정 화면을 열지 못했어요. 다시 눌러 주세요.'); }
    finally {
      if (run === epoch && editing && selected?.id === id) {
        const from = editFrom?.spot ? {spot:readSpot() || editFrom.spot, y:window.scrollY} : null; // 여는 사이 조금 더 읽었으면 그 자리
        fieldLoading = false; if (from) editFrom = from; paintMode();
        if (from) { fitHeight(f.title); field?.goTo(from.spot); }
      }
    } // 실패해도 [취소]는 보이게
  }
  // NRI2 조직 노트 머리 [+ 기록]: 수정 화면을 열고(이미 열려 있으면 그대로) 맨 위에 오늘 날짜 줄 + 빈 줄, 커서는 그 줄.
  async function addRecord() {
    if (!selected || !isOrgNote(selected) || busy) return;
    const id = selected.id;
    if (!editing) await startEdit();
    if (selected?.id !== id || !editing || !field) return;
    field.addRecordLine?.();
  }
  const dropField = () => { embedEdit.id = null; /* 기록 넣기: 이번 편집의 넣은 것 기억은 편집과 함께 끝난다 */ const l = editLayer; editLayer = null; if (l) releaseAfterWindow(l); field?.destroy(); field = null; fieldLoading = false; fieldBase = null; fieldBodyAt = null; fieldText = null; photoTouched = false; editTagList = null; subsBase = null; };
  // NOTE-노션편집 ①(나): '블록 편집'(손잡이 ⋮⋮) 켜기·끄기. 이 노트에서 고른 값(metadata.block_edit)이 먼저, 없으면 내 기본값(view_prefs.note_blocks), 없으면 끔(글쓰기).
  // [블록]을 누르면 이 노트 값과 내 기본값을 함께 기억한다(서버 저장, 기기 저장 없음). 노트 값 쓰기는 고치기가 아니라 updated_at·저장 판은 그대로다.
  const blocksFor = id => ({
    on: noteBlockEdit(selected) ?? (viewPrefs.get('note_blocks') === true),
    onToggle: on => {
      viewPrefs.set('note_blocks', on, {rejectable:true});
      const note = notes.find(n => n.id === id); if (!note) return;
      setNoteBlockEdit(note, on, rt).then(saved => { if (saved?.metadata) applySaved(id, saved); }).catch(() => say('블록 모드 선택을 이 노트에 기억하지 못했어요. 다음에 열면 기본값으로 열려요.'));
    },
  });
  // 수정 겹: 뒤로가기(브라우저·폰 앱)는 이 겹만 닫고 읽던 그 노트로(저장하지 않은 글·연결 입력이 있으면 목록으로 갈 때와 같은 물음). 앞으로가기는 같은 노트를 다시 수정으로 연다.
  // 수정 겹 돌려주기: 큰 창처럼 자기 기록 칸(kptuOverlay)을 쓰는 창이 맨 위에 있으면 그 창의 뒤로가기가 먼저 도착한 뒤에 돌려준다(두 칸을 한꺼번에 되돌려 목록까지 가지 않게).
  function releaseAfterWindow(l) {
    if (!history.state?.kptuOverlay) { l.close(); return; }
    window.addEventListener('popstate', () => queueMicrotask(() => l.close()), {once:true});
  }
  const pageOwnsScroll = on => { try { history.scrollRestoration = on ? 'manual' : 'auto'; } catch { /* 지원하지 않는 브라우저 */ } };
  function pushEditLayer(id) {
    if (editLayer) return;
    if (window.KPTURouter?.layer) pageOwnsScroll(true); // 겹을 쌓기 전에 — 이 기록 칸(읽던 노트)이 직접 맡는다
    editLayer = window.KPTURouter?.layer?.open('basket-noteedit', {
      close: ({ask} = {}) => {
        if (busy) return false;
        const text = textDirty() ? '수정하던 내용을 저장하지 않고 읽기 화면으로 돌아갈까요?' : manual.hasDraft() ? '작성 중인 연결 입력을 삭제하고 읽기 화면으로 돌아갈까요?' : '';
        if (text && !(ask ? ask(text) : confirmLeave(text))) return false;
        if (selected?.id === id && editing) { manual.reset(); void finishEdit({force:true}); }
        return true;
      },
      reopen: () => { if (selected?.id === id && !editing) void startEdit({keep:true}); },
    }) || null;
    // 읽던 자리는 이 화면이 직접 되돌린다(goRest). 브라우저가 묻는 겹을 오가며 저장해 둔 엉뚱한 자리로 되돌리지 않게, 이 노트 칸은 노트를 닫을 때까지 직접 맡는다.
    if (!editLayer) pageOwnsScroll(false);
  }
  async function finishEdit({force = false, anchor = null, saved = false} = {}) {
    if (!selected || !editing) return;
    if (!force && textDirty()) {
      const id = selected.id;
      if (!(await askConfirm(anchor, {text:'수정하던 내용을 저장하지 않고 읽기 화면으로 돌아갈까요?', ok:'저장 안 함', danger:true})) || busy || !editing || selected?.id !== id) return;
    }
    bigWriter?.close({silent:true}); bigWriter = null;
    const caret = saved && bodyCursor ? field?.caretSpot() : null;
    rest = {spot:caret || editFrom?.spot || null, y:editFrom?.y ?? window.scrollY, saved:!!caret, drawn:false}; editFrom = null;
    dropField();
    editing = false; if (!force) say(''); paintRead(); paintMode(); goRest();
    if (rest.drawn || readBox().classList.contains('basket-read-empty')) rest = null;
    readFocus().focus({preventScroll:true});
  }
  // Photos in the text (사진·링크 넣기): a picture goes up as one of this note's attachments (Drive "노트 첨부", owner only) and is put in
  // as drive:<file id>. The note is read again afterwards so its cards and the editor see the new file.
  // S48-21 [파일]: the same upload for a file card in the text (filesFor).
  // '[[' 고르기 목록에는 제목을 아는 노트만(글이 덜 온 동안 제목 빈 노트가 '노트'로 저장되지 않게) — 나머지 글은 서둘러 받아 곧 목록에 든다.
  const linkable = () => { if (!bodies.done()) bodies.fill({hurry:true}); return notes.filter(titleKnown); };
  // S69-98 NOTE-에버노트 ⑧: '[[' 노트 연결 목록의 재료 — 읽어 둔 노트(잠긴 노트 제외), 이 앱 주소를 바탕으로 한 노트 주소.
  // NTB2 locked: 서버가 만든 회차 노트(사업 보고 묶음의 하위)의 블록은 편집기에서 지우지 않는다(지킴이가 그 노트의 상위 칸을 서버만 바꾸게 하는 것과 같은 규칙).
  const linksFor = (id, {big = false} = {}) => ({notes:linkable, self:() => id, hidden:note => pinLock.noteHidden(note), titleOf:lineTitle, base:() => location.href, embeds:editEmbeds(id), subnote:noteParentReady() && canAddSubnote(notes, id) ? () => makeSubnote(id) : null,
    locked:sid => { const row = findNote(sid); return !!row && isReportNote(row) && parentIdOf(row) === String(id).toLowerCase(); }, // NT3: 세 단계째 노트에는 [하위 노트] 없음
    // NTB3(요청 4475): 편집 중 하위 노트 줄에서 제목을 그 자리에 고치고(renameSub) 줄을 눌러 그 노트를 바로 편집으로 연다(openSub — 큰 창에서는 없음).
    canRename:sid => canRenameSub(sid, id), renameSub:renameSubnote, openSub:big ? null : sid => openSubnoteEdit(id, sid)});
  // 기록 넣기 07·08(요청 요청 4980): 편집기에 주는 넣는 재료와, 이번 편집에서 넣기 명령으로 넣은 것의 기억(이 화면 메모리만 — 서버·기기에 두지 않는다).
  // 보통 노트에만(기록 노트는 서버가 본문을 다시 짠다), 운영자 기능 키가 있을 때만(embedCtx). opened = 편집을 시작할 때 본문이 가리키던 기록, put = 넣기 명령으로 넣은 것,
  // retry = 지난 저장에서 못 이은 것. 저장이 성공하면 put·retry 가운데 본문에 새로 생긴 것만 그 노트와 잇는다(붙여넣기·복제로 따라온 칸, ✕로 끊은 것은 잇지 않는다).
  function editEmbeds(id) {
    const row = findNote(id), ctx = row && !row.record_kind ? embedCtx({selfId:() => id, open:null}) : null;
    if (!ctx) return null;
    if (embedEdit.id !== id) Object.assign(embedEdit, {id, opened:mentionsOf(row.doc, location.href), put:[], retry:[]});
    const open = (kind, rid) => { if (kind === 'note') void openLinked(rid); else void window.KPTULinkOpen({type:kind, ref:rid}, {kind:'note'}); };
    return {...ctx, pick:(q, kind) => pickRecords(q, kind, {hidden:note => pinLock.noteHidden(note), rt}), create:title => makeEmbedNote(id, title),
      inserted:target => { if (embedEdit.id === id) embedEdit.put.push(target); }, openFromEdit:open};
  }
  // [새 노트 ‘찾는 말’ 만들어 넣기]: 지금 노트와 같은 폴더에 제목만 있는 노트를 만든다. 못 만들면 한 줄 알리고 null(아무것도 넣지 않는다).
  async function makeEmbedNote(parentId, title) {
    const parent = findNote(parentId), owner = scope(), meta = parent?.metadata || {};
    try {
      const row = await createNoteDoc({title, raw_text:'', ...(meta.folder_id ? {folder:{id:meta.folder_id, name:meta.folder || ''}} : {})}, rt);
      if (owner !== scope()) return null;
      notes = [row, ...notes];
      return {id:row.id, title:row.title};
    } catch { showToast('새 노트를 만들지 못했어요. 다시 눌러 주세요.'); return null; }
  }
  // 08: 저장이 성공한 뒤 한 번. 실패는 알리지 않는다(저장은 성공했다) — 못 이은 것은 이 편집을 닫기 전 다음 저장에서 한 번 더.
  function tieEmbeds(note) {
    if (!note || embedEdit.id !== note.id || !embedOn(rt)) return;
    const {want, opened} = tiePlan({opened:embedEdit.opened, put:embedEdit.put, retry:embedEdit.retry, now:mentionsOf(note.doc, location.href), selfId:note.id, locked:nid => pinLock.noteHidden(findNote(nid))});
    Object.assign(embedEdit, {opened, put:[], retry:want});
    if (!want.length) return;
    const id = note.id;
    void connectNew(endpointOfNote(note), want.map(m => ({type:m.kind, ref:m.id}))).then(failed => {
      if (embedEdit.id !== id) return;
      const lost = new Set(failed.map(f => `${f.type}.${f.ref}`));
      embedEdit.opened = [...embedEdit.opened, ...want.filter(m => !lost.has(embedKeyOf(m)))];
      embedEdit.retry = embedEdit.retry.filter(m => lost.has(embedKeyOf(m)));
    }, () => {});
  }
  // NOTE-하위노트: '/' › 하위 노트 — 상위 노트 칸을 채운 새 노트를 서버에 바로 만들고({id, title}) 편집기가 그 노트로 가는 제목 줄을 넣는다.
  // 새 노트는 상위 노트와 같은 폴더. 만든 뒤 상위 글을 저장하지 않고 닫아도 하위 노트는 남고(아래 '하위 노트' 목록에 보임) 줄만 없다.
  async function makeSubnote(parentId) {
    const parent = notes.find(n => n.id === parentId), owner = scope();
    if (!parent) return null;
    try {
      const row = await createNoteDoc(newSubnote(parent), rt);
      if (owner !== scope()) return null;
      notes = [row, ...notes];
      showToast('하위 노트를 만들었어요.');
      return {id:row.id, title:row.title};
    } catch (e) { showToast(subnoteErrorText(e)); return null; }
  }
  // NTB3(요청 4475): 편집 중 하위 노트 줄. 제목의 주인은 그 하위 노트 한 곳(본문 블록에는 id만 있다) — 줄에서 고치면 그 노트의 제목만 서버에 쓰고(renameNoteTitle)
  // 노트 목록 자료 한 곳을 바꿔 목록·폴더 나무·찾기가 같은 판을 읽는다. 서버가 만든 회차 노트·기록 노트(제목이 기록을 따름)·잠긴 노트는 줄에서 고치지 않는다.
  const canRenameSub = (sid, parentId) => { const row = findNote(sid); return !!row && !pinLock.noteHidden(row) && parentIdOf(row) === String(parentId).toLowerCase() && !isReportNote(row) && !isRecordLineNote(row); };
  async function renameSubnote(sid, text) {
    const row = findNote(sid), owner = scope();
    if (!row) return {ok:false, message:'하위 노트를 찾지 못했어요. 삭제됐을 수 있어요.'};
    try {
      const saved = await renameNoteTitle(row.id, text, rt);
      if (owner !== scope()) return {ok:false, message:''};
      notes = notes.map(n => n.id === row.id ? mergeNote(n, {title:saved.title, updated_at:saved.updated_at}) : n);
      renderList();
      return {ok:true, title:saved.title};
    } catch (e) { return {ok:false, message:e?.message || '제목을 수정하지 못했어요. 다시 해 주세요.'}; }
  }
  // 편집 중 하위 노트 줄을 누르면: 상위 노트를 먼저 저장하고(저장 실패면 열지 않고 알림) 그 하위 노트를 바로 편집 상태로 연다.
  // 뒤로 가기(Esc 포함)는 상위 노트를 다시 편집 상태로, 열기 전 스크롤 자리 그대로(pushSubLayer의 resume).
  let resumeParent = null;
  async function openSubnoteEdit(parentId, childId) {
    if (!selected || selected.id !== parentId || !editing || busy || !field) return;
    const row = findNote(childId);
    if (!row || pinLock.noteHidden(row)) { showToast(row ? '잠긴 노트예요.' : '하위 노트를 찾지 못했어요. 삭제됐을 수 있어요.'); return; }
    const y = window.scrollY;
    const result = await save({stay:true});
    if (!result?.ok) { showToast(result?.message || '저장하지 못해 하위 노트를 열지 못했어요.'); return; }
    if (!selected || selected.id !== parentId || !editing || busy) return;
    finishEdit({force:true});
    resumeParent = {from:parentId, y};
    try { if (canOpen(childId)) open(childId, {focus:false}); else await openReady(childId, {focus:false}); } finally { resumeParent = null; } // 글이 아직 없으면 받은 뒤 열고 곧바로 수정으로
    if (selected?.id === childId && !editing) await startEdit();
  }
  async function resumeEdit(r) {
    if (!r || busy || selected?.id !== r.from || editing) return;
    await startEdit();
    if (selected?.id !== r.from) return;
    window.scrollTo({top:r.y, behavior:'instant'}); if (editFrom) editFrom = {spot:field?.screenSpot() || null, y:r.y};
  }
  // NTB2: 저장한 본문에서 블록을 지운 하위 노트들을 휴지통으로(basket-record-delete.js trashSubnotes — 알림 한 줄 '하위 노트 n개를 휴지통으로 옮겼어요 · 되돌리기').
  async function sendSubsToTrash(parentId, ids, owner) {
    let result;
    // [되돌리기] 뒤: 노트 목록을 다시 읽어 되살린 하위 노트가 (블록이 없으니) 본문 끝에 다시 보이게 한다.
    const onRestored = async () => {
      await readAgain(owner, () => (selected ? openIds(selected.id) : []));
      if (owner !== scope()) return;
      renderList();
      if (selected && !editing) { selected = notes.find(n => n.id === selected.id) || selected; paintRead(); }
    };
    try { result = await trashSubnotes(ids, {rt, onRestored}); } catch { result = {status:'failed', ids:[]}; }
    if (owner !== scope()) return;
    for (const sid of result.ids || []) dropTrashed(sid);
    if (result.ids?.length) { renderList(); if (selected?.id === parentId && !editing) paintRead(); }
    if (result.status !== 'deleted' && result.status !== 'stale') showToast(result.message || '삭제한 하위 노트를 휴지통으로 옮기지 못했어요. 목록에서 직접 삭제해 주세요.');
  }
  // 읽기 화면 위 '상위 노트 › 이 노트' 줄(위로 돌아가기). 칸이 서버에 없으면 없다.
  // NTB2(docs/design/note-child-blocks.md): 글 아래 '하위 노트 n' 칸은 없어졌다 — 하위 노트는 본문 속 블록으로 보인다(아래 withBlocks·paintSubBlocks).
  const goBtn = (id, text, cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'row-act ' + cls; b.dataset.noteGo = id; b.textContent = text; return b; };
  function paintSubs() {
    const crumb = detail.querySelector('[data-note-crumb]');
    if (!crumb) return;
    const ready = noteParentReady() && !!selected;
    const path = ready ? pathOf(notes, selected.id, {titleOf:lineTitle}).filter(p => !pinLock.noteHidden(notes.find(n => n.id === p.id))) : [];
    crumb.hidden = !path.length;
    crumb.replaceChildren(...(path.length ? [...path.flatMap(p => [goBtn(p.id, p.title, 'note-crumb-up'), Object.assign(document.createElement('span'), {className:'note-crumb-sep', textContent:'›', ariaHidden:'true'})]),
      Object.assign(document.createElement('span'), {className:'note-crumb-here', textContent:lineTitle(selected)})] : []));
  }
  detail.addEventListener('click', e => { const b = e.target.closest?.('[data-note-go]'); if (!b || busy) return; e.preventDefault(); const id = b.dataset.noteGo; if (notes.some(n => n.id === id)) void goUp(id); });
  // NTB2 하위 노트 블록: 지금 이 노트의 하위 노트(만든 차례 — 본문 끝 차례는 placeSubnotes가 정한다). 칸이 서버에 없으면 없음.
  const kidsOf = note => (note && noteParentReady() ? childrenOf(notes, note.id) : []);
  const findNote = id => notes.find(n => String(n.id).toLowerCase() === String(id || '').toLowerCase()) || null;
  // 읽기 화면 블록의 제목(id → 제목, 그리지 않을 것은 null). 잠긴 노트는 제목 대신 '잠긴 노트'.
  const subTitle = id => { const row = findNote(id); return row ? {title:pinLock.noteHidden(row) ? '잠긴 노트' : lineTitle(row), href:noteLinkHref(row.id, location.href)} : null; };
  // 본문(doc)이 있는 노트: 하위 노트 블록을 놓은 본문(메모리에서만 — 저장하지 않는다. 사람이 고쳐 저장할 때 그 모양으로 굳는다).
  const withBlocks = value => placeSubnotes(value, kidsOf(selected)).value;
  // 본문(doc)이 없는 노트(마크다운·있는 그대로 글): 하위 노트 블록을 글 바로 아래에 같은 모양으로 이어 그린다(본문 끝에 이어 보이기).
  function paintSubBlocks(hasDoc) {
    const box = detail.querySelector('[data-note-subs]'); if (!box) return 0;
    const kids = hasDoc || !selected ? [] : endOrder(kidsOf(selected));
    const drew = paintSubnoteRows(box, kids.map(k => String(k.id).toLowerCase()), subTitle);
    box.hidden = !drew;
    return drew;
  }
  // 블록을 누르면 그 하위 노트로(잠긴 노트는 한 줄 알림). 블록은 그 노트로 가는 링크라 아래 노트 연결 링크 누르기보다 먼저 받고 거기서 멈춘다.
  detail.addEventListener('click', e => {
    const b = e.target.closest?.('[data-note-read] a.ed-subnote[data-subnote]'); if (!b) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (busy) return;
    const row = findNote(b.dataset.subnote);
    if (!row || pinLock.noteHidden(row)) { showToast(row ? '잠긴 노트예요.' : '하위 노트를 찾지 못했어요. 삭제됐을 수 있어요.'); return; }
    void openLinked(row.id, {sub:true, anchor:b});
  });
  // 읽기 화면에서 노트 연결 링크를 누르면 새 창이 아니라 이 화면에서 그 노트를 연다(목록에 없거나 잠겼으면 한 줄 알림).
  detail.addEventListener('click', e => {
    const a = e.target.closest?.('[data-basket-read-text] a[href]'); if (!a) return;
    const target = noteLinkId(a.getAttribute('href'));
    if (!target) { // 기록 넣기 06: 글 중간에 이름만 넣은 기록(rec= 주소)도 새 창이 아니라 연결 줄과 같은 길로 연다
      const rec = embedOn(rt) ? recLinkTarget(a.getAttribute('href'), location.href) : null;
      if (rec) { e.preventDefault(); if (!busy) void window.KPTULinkOpen({type:rec.kind, ref:rec.id}, {kind:'note', trigger:a}); }
      return;
    }
    e.preventDefault();
    const row = notes.find(n => n.id.toLowerCase() === target);
    if (!row || pinLock.noteHidden(row)) { showToast(row ? '잠긴 노트예요.' : '연결한 노트를 찾지 못했어요. 삭제됐을 수 있어요.'); return; }
    if (!busy) void openLinked(row.id, {anchor:e.target instanceof Element ? e.target : null});
  });
  // '놓인 곳' 칩 = 그 조직·사업 화면을 노트 위에 연다(뒤로가기 한 번 = 이 노트). [+ 조직·사업] = ⋯ [연결하기]와 같은 고르기.
  detail.addEventListener('click', e => {
    const b = e.target.closest?.('[data-note-place],[data-note-place-add]'); if (!b || busy) return;
    const id = selected?.id;
    if (b.hasAttribute('data-note-place-add')) { void manual.open('link', b).then(message => { if (selected?.id === id) say(message || ''); }); return; }
    openPlace(b.dataset.notePlace, b.dataset.notePlaceId).catch(() => showToast(word('화면을 열지 못했어요. 다시 눌러 주세요.')));
  });
  const photosFor = id => ({...notePhotos({rt, getNote:() => selected?.id === id ? selected : null, upload:noteUpload(id)}), waiting:token => waitLine.state(token), dropWait:token => waitLine.forget(token)});
  // S87-05: [저장]을 눌렀을 때 아직 다 못 올린 사진은 편집창을 닫은 뒤 뒤에서 올리고, 끝나면 글의 사진 자리(image.wait)를 한 번에 채운다(note-wait-photos.js).
  // 채우기는 노트를 새로 읽어 그 자리만 바꿔 저장한다(그사이 노트가 바뀌었으면 다시 읽어 최대 4번).
  async function fillWaitInNote(id, done) {
    for (let turn = 0; turn < 4; turn++) {
      const row = await readNoteDoc(id, rt);
      if (!row?.doc) return;
      const out = fillWaitPhotos(row.doc, done);
      if (!out.changed) return;
      const prep = prepareSave({value:out.value, limit:100000});
      if (!prep.ok) throw new Error(prep.message);
      try {
        const saved = await saveNoteDoc(id, {title:row.title, raw_text:prep.text, doc:prep.value, version:row.updated_at}, rt);
        notes = notes.map(n => n.id === id ? saved : n);
        if (selected?.id === id) { selected = saved; if (!editing) paintRead(); paintMeta(); }
        renderList();
        return;
      } catch (e) { if (e?.code !== 'note_changed' || turn === 3) throw e; }
    }
  }
  // S87-05b: 저장 뒤 뒤에서 올리는 사진은 올리기 직전에 서버의 지금 첨부를 이 화면의 기준으로 삼는다(저장 결과와 앞 사진의 올리기가 겹쳐 화면의 첨부 목록이 낡았을 수 있다 —
  // 낡은 채 올리면 앞 사진을 이번 사진으로 잘못 알아본다). 앞 올리기·다시 읽기가 끝난 뒤에 읽는다.
  async function freshAttachments(id) {
    await fileQueue.settled(id); await noteReread.get(id)?.catch(() => {});
    let row = null; try { row = await readNoteDoc(id, rt); } catch { /* 못 읽으면 지금 목록으로 */ }
    if (!row || selected?.id !== id) return;
    selected = {...selected, attachments:row.attachments}; notes = notes.map(n => n.id === id ? selected : n);
  }
  const waitLine = createWaitLine({upload:id => async (file, opts) => { await freshAttachments(id); return photosFor(id).add(file, opts); }, fill:fillWaitInNote, scope, parallel:3});
  // 읽기 화면의 사진 자리 글자: 올리는 중이면 '올리는 중', 아니면(못 올렸거나 새로 고침으로 끊김) '올리지 못한 사진'.
  const paintWaits = () => {
    if (!selected || editing) return;
    for (const place of detail.querySelectorAll('[data-ed-wait]')) { const mark = place.querySelector('.ed-photo-mark'); if (mark) mark.textContent = waitLine.state(place.dataset.edWait) === 'going' ? '사진 올리는 중…' : '올리지 못한 사진'; }
  };
  waitLine.subscribe(paintWaits);
  window.addEventListener('kptu:before-reload', event => { if (event?.detail && waitLine.any()) event.detail.otherDraft = true; });
  const filesFor = id => noteFiles({getNote:() => selected?.id === id ? selected : null, upload:noteUpload(id)});
  function noteUpload(id) {
    return async (files, {more = false} = {}) => {
      // 이 노트의 첨부가 뒤에서 올라가는 중이면 그 뒤에 선다(서버는 노트가 그사이 바뀌면 올리기를 거절한다 — note_changed).
      await fileQueue.settled(id);
      await noteReread.get(id)?.catch(() => {});
      const note = selected?.id === id ? selected : null; if (!note) throw new Error('노트가 바뀌어 넣지 못했어요.');
      if (editing) photoTouched = true;
      const batch = createUploadBatch(id, note.attachments || []), before = new Set((note.attachments || []).map(f => f?.drive_file_id));
      batch.entries = [...files].map(file => ({file, kind:'pending', label:'대기'}));
      // 요청 3669 2단계: 함께 올릴 때 more는 올린 뒤에 묻는 함수다(그때 아직 안 끝난 사진이 있으면 'hold', 마지막에 끝난 한 장이 다시 읽기·글자 읽기).
      let held = typeof more === 'function' ? null : !!more;
      const sent = await uploadNoteFiles(id, batch, {rt, isCurrent:() => selected?.id === id, photoText:held === null ? () => ((held = !!more()) ? 'hold' : 'later') : held ? 'hold' : 'later'});
      if (held === null) held = !!more();
      more = held;
      const added = Array.isArray(sent?.added) ? sent.added : null, out = list => (added ? {attachments:list, added} : list);
      // PHOTO-넣기빠르게: 사진을 뒤이어 더 올릴 때(more)는 노트를 다시 읽지 않고 올린 결과의 첨부만 이 노트에 반영한다(다음 사진이 그 첨부 위에서 이어 올라감).
      // 노트 전체를 다시 읽고 목록을 다시 그리는 일은 마지막 사진 뒤 한 번만 — 그것도 사진을 기다리게 하지 않고 뒤에서 하되, 다음 올리기·저장은 그 뒤에 선다.
      // 올린 첨부는 노트를 다시 읽기 전에도 이 노트에 먼저 반영한다: 기기가 못 그리는 사진(HEIC 등)은 올린 직후 서버 사진 주소를 이 첨부로 찾아 새로 그리는데,
      // 반영 전이면 첨부를 못 찾아 사진이 빈 칸·↻로 남는다.
      if (selected?.id === id && (more || photoOnly(files))) {
        // 요청 3669 2단계: 같은 노트에 함께 올린 사진의 답은 순서가 뒤바뀔 수 있다 — 이 결과 목록에 더해, 이 올리기를 시작한 뒤 이 노트에 먼저 들어온
        // 다른 사진(결과 목록에 아직 없음)은 남긴다(시작 때 있었는데 결과에 없는 첨부는 그사이 빠진 것이라 되살리지 않는다).
        const got = new Set(batch.attachments.map(f => f?.drive_file_id));
        const next = {...selected, attachments:[...batch.attachments, ...(selected.attachments || []).filter(f => !before.has(f?.drive_file_id) && !got.has(f?.drive_file_id))]};
        notes = notes.map(n => n.id === id ? next : n); selected = next;
      }
      if (more && selected?.id === id) return out(batch.attachments);
      const reread = (async () => {
        const from = fieldBase, row = await readNoteDoc(id, rt);
        if (row && selected?.id === id) {
          // The new file moved the note's version: the edit keeps its guard on that new version (the photo upload is this edit's own change) —
          // only when the text is still the edit's own (요청 3667: a text changed elsewhere meanwhile keeps the old guard, so the save stops).
          followBase(row, from);
          notes = notes.map(n => n.id === id ? row : n); selected = row; renderList(); paintMeta();
        }
        return row;
      })();
      const done = reread.finally(() => { if (noteReread.get(id) === done) noteReread.delete(id); });
      noteReread.set(id, done); done.catch(() => {});
      if (photoOnly(files)) return out(batch.attachments);
      return out((await reread)?.attachments || batch.attachments);
    };
  }
  const noteReread = new Map(); // note id → the note's re-read after an upload (behind the screen for photos; the next upload and a save wait for it)
  const photoOnly = files => [...files].every(f => /^image\//.test(f?.type || ''));
  // [큰 창에서 수정] (NOTE-큰창저장유지): the same edit in the new big window (note-window.js). Its save icon is this view's own save
  // (stay: the window stays and says 저장했어요); ✕ closes it (asking once when something changed after the last save). Closed right
  // after a save, the note shows its read view; otherwise the window's text goes back into the edit field.
  // NOTE-파일붙이기: [📎 첨부] under the text; chosen files go up with this note's id after the text is saved.
  let bigFiles = null;
  const pendingFiles = () => bigFiles ? bigFiles.entries.filter(entry => entry.kind !== 'success').length : 0;
  async function openBigWriter() {
    const id = selected?.id;
    if (bigWriter?.closed) bigWriter = null; // 떠난 새 노트 창이 뒤에서 저장하는 중
    if (!selected || !editing || busy || !field || bigWriter || bigWindowOpen()) return;
    const same = () => editing && selected?.id === id && !!field;
    bigFiles = createUploadBatch(id, selected.attachments || []);
    const {openNoteEditWindow} = await import('./note-window.js');
    if (!same() || bigWriter) return;
    // The window shows the note's title and [폴더 ▾] (the folder now, changeable); a changed title goes with the text save, a changed folder
    // is written after it (setNoteFolder, as [폴더로 옮기기]).
    const folder = windowFolderPick(folderOf(selected));
    // NOTE-노션편집 ①(나): the window starts with the edit field's 블록 편집 state; its [블록] changes both (and is kept as on the field).
    const keep = blocksFor(id);
    const blocks = {on:!!field.editor?.blocksOn?.(), onToggle:on => { field?.editor?.setBlocks?.(on); keep.onToggle(on); }};
    bigWriter = openNoteEditWindow({backKeeps:true, value:field.getValue(), photos:photosFor(id), files:filesFor(id), title:fields().title.value, folder, blocks, noteLinks:linksFor(id, {big:true}), calendar:!selected.record_kind, tasks:noteTaskProvider(id, {rt}), spot:bodyCursor ? field.caretSpot() : null,
      server:{value:field.isChanged() ? field.savedValue() : null, title:selected.title || '', more:tagsDirty},
      attach:{getBatch:() => bigFiles, isBusy:() => busy, going:job => fileQueue.has(id, job.file)},
      save: async (value, text, extra) => {
        if (!same()) return {ok:false, message:'수정 화면이 바뀌어 저장하지 못했어요.'};
        field.setValue(value); fields().title.value = extra.title;
        const result = await save({stay:true});
        if (!result.ok || !same() || extra.folder === undefined || !selected || folderOf(selected) === extra.folder) return result;
        return moveFromWindow(extra.folder, result);
      },
      onClose: ({value, saved, spot} = {}) => {
        bigWriter = null; bigFiles = null; if (!same()) return;
        field.setValue(value); field.goTo(spot);
        if (saved && !textDirty()) finishEdit({force:true, saved:true});
      }});
  }
  // The big window's folder change, after its text was saved: the same write as [폴더로 옮기기] (a move does not touch updated_at, so the edit's guard stays).
  async function moveFromWindow(name, result) {
    const note = selected, run = ++epoch, owner = scope(); lock(true);
    try {
      const target = folderById(name), saved = await setNoteFolderRef(note, target, rt);
      if (run !== epoch || owner !== scope()) return {ok:false, message:'화면이 바뀌어 폴더 저장 결과를 확인하지 못했어요.'};
      applySaved(note.id, saved); renderList(); paintMeta();
      return {...result, message:target ? `저장했어요. '${target.name}' 폴더에 있어요.` : `저장했어요. '${outsideNameOf(notes.filter(n => n.id === note.id))}'에 있어요.`};
    } catch (error) {
      if (run !== epoch || owner !== scope()) return {ok:false, message:'화면이 바뀌어 폴더 저장 결과를 확인하지 못했어요.'};
      return {ok:false, message:`글은 저장했지만 폴더를 옮기지 못했어요. ${error?.code === 'note_changed' ? error.message : '다시 눌러 주세요.'}`};
    } finally { if (run === epoch) lock(false); else busy = false; }
  }
  // save() resolves {ok:true} or {ok:false, message}; the big window's save icon waits for it (same path as [저장]).
  // stay (the big window): the edit stays open after the save (NOTE-큰창저장유지); the window shows the message.
  // ED③ 노트: title, the letters taken out of the saved form (raw_text, for search·AI·journal) and the saved form (doc) go in one guarded write.
  // S87-05b: [저장]이 사진 올리기를 멈춰 세웠는데(holdBack) 저장이 안 됐으면 멈춘 사진을 다시 보낸다.
  let saveHeld = false;
  async function save(opts = {}) {
    if (saveHeld) return {ok:false, message:'저장하는 중이에요.'};
    const field0 = field; let result;
    try { result = await saveNote(opts, () => { saveHeld = true; }); }
    finally { if (saveHeld) { saveHeld = false; if (!result?.ok) field0?.releaseHold?.(); } }
    return result;
  }
  // 저장 직전의 판: 이 편집 동안 사진이 올라가며(more=true는 노트를 다시 읽지 않는다) 서버 판이 바뀌었으면 그 판을 쓴다. 글(제목·본문·서식)이 다른 곳에서 바뀐 경우에는
  // 판을 옮기지 않아 그대로 '그사이 바뀌었어요'로 멈춘다(다른 사람이 실제로 고친 것은 덮어쓰지 않는다).
  async function syncBase(id) {
    const from = fieldBase; let row = null;
    try { row = await readNoteDoc(id, rt); } catch {}
    if (!row || !selected || selected.id !== id || !fieldBase) return;
    followBase(row, from); // 첨부·목록은 건드리지 않는다(올라가는 사진이 그때그때 맞춰 두고, 이 읽기는 그 사이 낡을 수 있다)
  }
  // 저장의 마지막 막음: 이 편집이 연 글의 판이 저장할 판과 같을 때만 보낸다(글을 못 받은 줄·옛 판 글로 연 편집이면 거절 — 서버의 새 글을 덮지 않게).
  const bodyGuard = version => { if (!fieldText || !fieldBodyAt || fieldBodyAt !== version) throw Object.assign(new Error('노트 글이 그사이 바뀌었거나 받지 못했어요. 다시 불러온 뒤 저장해 주세요.'), {code:'note_changed'}); };
  async function saveNote({stay = false} = {}, markHeld = () => {}) {
    if (!selected || !editing || busy) return {ok:false, message:'지금은 저장할 수 없어요.'};
    if (!field) { const message = '수정 화면을 여는 중이에요. 잠시 뒤 다시 눌러 주세요.'; say(message); return {ok:false, message}; }
    // 이슈 4988번의 3번: 하위 노트를 만드는 중이면 그 자리가 글에 들어온 뒤의 글을 저장한다(먼저 저장하면 본문에 자리가 빠진다 — 노트 창과 같은 규칙).
    if (field.settling?.()) {
      const id = selected.id; markHeld(); say('저장 준비 중…');
      await field.settle();
      if (!selected || selected.id !== id || !field || !editing || busy) return {ok:false, message:'화면이 바뀌어 저장하지 못했어요.'};
    }
    // PHOTO-넣기빠르게: 아직 올라가는 사진이 있으면 다 올라간 뒤(바꿔치기·노트 다시 읽기까지) 이어서 저장한다 — 저장하는 글에 올라가는 사진이 빠지지 않게.
    // S87-05: [저장]은 사진을 기다리지 않는다 — 아직 올라가는 사진은 글에 '올리는 중' 자리로 저장하고, 편집창을 닫은 뒤 뒤에서 올려 자리를 채운다.
    // (큰 창 저장 유지(stay)는 창이 열려 있어 편집기가 계속 올리므로 예전처럼 기다린다.)
    let handOff = !stay && (field.pendingCount?.() || 0) > 0;
    if (handOff) {
      const id = selected.id; markHeld(); say('저장 준비 중…');
      field.holdBack(); // 아직 시작 안 한 사진은 멈춘다(이미 가는 한 장은 기다리지 않고 넘긴다)
      while (noteReread.has(id)) await noteReread.get(id)?.catch(() => {});
      if (!selected || selected.id !== id || !field || !editing) return {ok:false, message:'화면이 바뀌어 저장하지 못했어요.'};
      await syncBase(id);
      if (!selected || selected.id !== id || !field || !editing) return {ok:false, message:'화면이 바뀌어 저장하지 못했어요.'};
      handOff = (field.pendingCount?.() || 0) > 0;
    }
    if ((!handOff && field.photosGoing?.()) || noteReread.has(selected.id)) {
      const id = selected.id; say('사진이 다 올라가면 이어서 저장해요…');
      while ((!handOff && field?.photosGoing?.()) || noteReread.has(id)) { await field.photosSettled(); await noteReread.get(id)?.catch(() => {}); if (!selected || selected.id !== id || !field) return {ok:false, message:'화면이 바뀌어 저장하지 못했어요.'}; }
    }
    // 사진 올리기가 있었던 편집은 (남은 사진이 없어도, 마지막 장이 실패해 지운 뒤여도) 저장 직전에 판을 맞춘다: 서버 판은 올라간 사진마다 옮겨졌는데 노트 다시 읽기는 마지막 장이 끝날 때만 일어난다.
    if (photoTouched && !handOff) { const id = selected.id; await syncBase(id); if (!selected || selected.id !== id || !field || !editing) return {ok:false, message:'화면이 바뀌어 저장하지 못했어요.'}; }
    const f = fields(), files = stay ? pendingFiles() : 0;
    if (!textDirty() && !files && !handOff) { if (stay) return {ok:true, message:'저장했어요'}; showToast('저장된 노트입니다.'); finishEdit({force:true}); return {ok:true}; }
    if (!textDirty() && !handOff) return await saveFiles();
    const prep = prepareSave({value:field.getValue(handOff ? {waiting:true} : undefined), limit:100000});
    if (!prep.ok) { say(prep.message); return {ok:false, message:prep.message}; }
    // NTR3 기록 노트(읽은 본문에 날짜 줄이 있음): 서버 함수로 저장 — 같은 거래에서 조직 기록도 고친다. 칩을 지운 기록은 휴지통으로 가므로 먼저 묻는다.
    const recordBase = recordLinesOf(selected.doc), record = isRecordLineNote(selected);
    if (record) {
      // NRI2: 새로 넣고 글을 쓰지 않은 날짜 줄은 저장하지 않는다(빈 기록을 만들지 않음 — 설계 2-1).
      // NRI2 A-2: 조직 노트에 들어온 모양만 같은 날짜 줄(date_line)은 등록 줄로 — 조직 노트 안에서 넣은 날짜 줄은 모두 등록된다.
      const kept0 = dropEmptyNewLines(isOrgNote(selected) ? adoptDateLines(prep.value) : prep.value, recordBase); prep.value = kept0.value;
      const kept = new Set(recordLinesOf(prep.value)), gone = recordBase.filter(rid => !kept.has(rid)).length;
      if (gone && !(await askConfirm(detail.querySelector('[data-note-save]'), {text:`날짜 칩을 지운 기록 ${gone}개는 휴지통으로 가고 주간 보고와 홈에서 빠져요. 저장할까요?`, ok:'저장', danger:true}))) return {ok:false, message:''};
    }
    // NTB2: 연 때 본 하위 노트 블록 중 저장할 본문에서 사라진 것 = 그 하위 노트 휴지통(자리만 바뀐 것·회차 노트·다른 곳으로 옮겨진 노트는 아님). 2개 이상이면 한 번 묻는다.
    const parentKey = String(selected.id).toLowerCase();
    const goneSubs = subsBase ? removedSubnotes(subsBase, prep.value, sid => { const row = findNote(sid); return !!row && parentIdOf(row) === parentKey && !isReportNote(row); }) : [];
    if (goneSubs.length > 1 && !(await askConfirm(detail.querySelector('[data-note-save]'), {text:`삭제한 하위 노트 ${goneSubs.length}개도 휴지통으로 옮길까요?`, ok:'저장', danger:true}))) return {ok:false, message:''};
    const changes = {title:f.title.value, raw_text:prep.text, doc:prep.value, version:fieldBase, tags:editTags(), record};
    try { validateNoteTitle(changes.title); validateNoteBody(changes.raw_text); } catch (error) { say(error.message); return {ok:false, message:error.message}; }
    const id = selected.id, run = ++epoch, owner = scope(); lock(true); say('저장 중…');
    try {
      // 이 노트의 첨부가 뒤에서 올라가는 중이면 글 저장은 그 뒤에 선다: 첨부가 노트의 판(updated_at)을 옮기므로, 먼저 보내면 글 저장도
      // 올리기도 '다른 곳에서 바뀜'으로 잘못 걸린다. 다 올라간 뒤의 판(fieldBase)으로 저장한다.
      if (fileQueue.going(id)) { say('첨부가 다 올라가면 이어서 저장해요…'); await fileQueue.settled(id); if (run !== epoch || owner !== scope()) return {ok:false, message:'화면이 바뀌어 저장 결과를 확인하지 못했어요.'}; changes.version = fieldBase; }
      let note;
      // 넘긴 사진이 이미 가는 한 장은 그 서버 쓰기가 저장과 겹칠 수 있다: 글이 그대로인데 판만 옮겨졌으면(사진이 올라간 것) 그 판으로 다시 저장한다.
      // 요청 3669 2단계: 함께 가는 사진이 3장까지라 판이 그만큼 더 옮겨질 수 있어 최대 5번(글이 다른 곳에서 바뀌면 판을 따라가지 않아 그대로 멈춘다).
      for (let turn = 0; ; turn++) {
        try { bodyGuard(changes.version); note = await saveNoteDoc(id, changes, rt); break; }
        catch (error) {
          if (!((handOff || photoTouched) && error?.code === 'note_changed' && turn < 4)) throw error;
          // STAB131: 견줄 것은 방금 거절된 그 판(changes.version)이다. 거절 답을 기다리는 사이 노트 다시 읽기가 기준 판을 먼저 옮겨 두면, 읽기 전 기준 판과 견줘서는 '안 바뀜'으로 보고 저장을 멈췄다.
          await syncBase(id);
          if (run !== epoch || owner !== scope() || !fieldBase || fieldBase === changes.version) throw error;
          changes.version = fieldBase;
        }
      }
      if (run !== epoch || owner !== scope()) return {ok:false, message:'화면이 바뀌어 저장 결과를 확인하지 못했어요.'};
      notes = notes.map(n => n.id === id ? note : n); selected = note; fieldBase = fieldBodyAt = note.updated_at; fieldText = textOf(note); field.markSaved(); subsBase = prep.value; renderList(); paintMeta(); pubPhotos(note);
      tieEmbeds(note); // 기록 넣기 08: 성공이 확인된 저장 뒤에만(이 줄은 저장 답을 받은 뒤에만 온다)
      if (goneSubs.length) void sendSubsToTrash(id, goneSubs, owner);
      if (stay && files) { lock(false); return await saveFiles({textSaved:true}); }
      if (stay) { say(''); return {ok:true, message:'저장했어요'}; }
      const waiting = handOff ? field.takePending() : [];
      finishEdit({force:true, saved:true}); say('');
      if (waiting.length) { void waitLine.add(id, waiting); showToast(`노트를 저장했습니다. 사진 ${waiting.length}장은 뒤에서 올려요.`); }
      else showToast('노트를 저장했습니다.');
      return {ok:true};
    } catch (error) {
      if (run !== epoch || owner !== scope()) return {ok:false, message:'화면이 바뀌어 저장 결과를 확인하지 못했어요.'};
      const changed = error?.code === 'note_changed', refused = error?.code === 'record_refused', message = changed || refused ? error.message : '저장하지 못했어요. 다시 눌러 주세요.';
      say(changed || refused ? message : '저장하지 못했어요. 다시 시도해 주세요.');
      if (changed) detail.querySelector('[data-note-reload]').hidden = false;
      return {ok:false, message};
    } finally { if (run === epoch) lock(false); else busy = false; }
  }
  // UX-먼저묻고뒤에처리 3차 (2): the big window's files, after its text (if any) was saved, go up behind the screen by the id of the note
  // they were chosen for. [저장] hands the chosen batch to that note's line (fileQueue, memory only) and the window starts a fresh batch
  // at once: nothing is locked, the window and the note can be closed, another note or screen opened, and files saved meanwhile wait in
  // the same line. Progress is the shared upload line (this window's row while it shows that note, else the line above the bottom bar);
  // the end and a failure are the shared small notice ([다시] sends only what did not go up). Only another account or workspace stops it.
  // BIZ-저장먼저닫기 2차(S59-8): 줄은 basket-upload.js의 노트 줄 하나(새 노트 [저장]도 같은 줄에 선다 — 그 노트를 열면 같은 잠금이 걸린다).
  const fileQueue = noteFileLine;
  function saveFiles({textSaved = false} = {}) {
    if (!selected || busy || !bigFiles) return {ok:false, message:'지금은 저장할 수 없어요.'};
    const id = selected.id, batch = bigFiles;
    if (batch.blocked) return {ok:false, message:batch.blocked.message};
    bigFiles = createUploadBatch(id, batch.attachments); bigWriter?.renderFiles?.();
    sendNoteFiles(id, batch);
    // UX-알림하나로(S59-21): 첨부를 올리는 진행·끝은 창의 올리는 줄·하단바 위 한 줄이 말한다(창 상태 줄에 '올리는 중'을 또 쓰지 않는다).
    return {ok:true, message:textSaved ? '글을 저장했어요' : ''};
  }
  function sendNoteFiles(id, batch) {
    const owner = scope(), here = () => owner === scope();
    const count = () => batch.entries.filter(entry => entry.kind === 'success').length;
    void fileQueue.add(id, batch, async () => {
      if (!here() || !batch.entries.some(entry => entry.kind !== 'success')) return;
      const before = count(), mine = batch.entries.filter(entry => entry.kind !== 'success'), sent = () => mine.filter(entry => entry.kind === 'success').map(entry => entry.file?.name || '');
      const files = mine.map(entry => entry.file); // 끝 알림이 맡는 파일(올라가면 entry.file은 이름·크기만 남는다)
      let error = null;
      try { await uploadNoteFiles(id, batch, {rt, isCurrent:here}); } catch (e) { error = e; }
      if (!here()) return; // 다른 계정·작업공간 화면에는 아무것도 그리지도 알리지도 않는다
      // [다시]: 못 올린 파일만 같은 노트로 다시 줄 세운다. 결과를 알 수 없거나 노트가 바뀐 실패(batch.blocked)는 [다시]를 두지 않는다.
      // 올리는 도우미가 붙여 둔 '줄 밖 [다시]'를 노트를 다시 읽기 전에 바로 바꿔 둔다(읽는 사이에 눌러도 같은 파일을 줄 밖으로 한 번 더 보내지 않게).
      const retry = error && !batch.blocked && batch.entries.some(entry => entry.kind !== 'success') ? () => sendNoteFiles(id, batch) : null;
      if (retry) for (const entry of batch.entries.filter(e => e.kind === 'error')) setUploadRetry(entry.file, retry);
      // The note is read again so the cards and the list show what the server stored, whatever happened to each file.
      const from = fieldBase; let row = null;
      try { row = await readNoteDoc(id, rt); } catch {}
      if (!here()) return;
      if (row) {
        notes = notes.map(n => n.id === id ? row : n); renderList();
        // Another note on the screen is left as it is; only the list row above changes.
        if (selected?.id === id) {
          selected = row;
          // These files moved the note's version: an edit open on it keeps its guard on that new version (the upload is its own change) —
          // only when the text is still the edit's own (요청 3667, followBase).
          followBase(row, from);
          if (!editing) paintRead(); paintMeta();
          if (bigFiles?.note_id === id) bigFiles.attachments = row.attachments || [];
        }
      }
      const done = count() - before, left = batch.entries.filter(entry => entry.kind !== 'success').length;
      // UX-알림하나로(S59-21): 끝·실패·[다시 올리기]는 하단바 위 한 줄 하나 — 큰 창이 열려 있어도 창 상태 줄·위쪽 작은 알림으로 또 알리지 않는다
      // (files: 창의 올리는 줄이 이 파일들의 '실패 [다시]'·'✓ 완료'를 따로 그리지 않게).
      if (!error) { announceUploaded({done, names:sent(), where:'노트', files}); return; }
      if (error.code === 'upload_cancelled') { announceDock({text:'업로드를 취소했어요', files}); return; }
      if (done) announceUploaded({done, names:sent(), failed:left, where:'노트', retry, note:error.message || '', files});
      else announceDock({text:`노트 첨부 ${left}개 못 올렸어요`, note:error.message || '', error:true, ms:0, files, actions:retry ? [{label:'다시 올리기', aria:'못 올린 파일 다시 올리기', run:retry}] : []});
    });
  }
  // 올리는 동안에도 잠그는 것: 같은 노트의 빼기·삭제·고정·옮기기. 서버는 올리는 사이 노트가 바뀌면 그 올리기를 거절하므로(updated_at·attachments
  // 맞춤) 다 올라간 뒤에 한다. 닫기·다른 노트·다른 화면·더 붙이기는 잠그지 않는다.
  // BIZ-저장먼저닫기 2차(S59-8): 새 노트의 사진·파일이 뒤에서 다 올라가면(새 노트 큰 창·빠른 입력칸·폰 공유) 그 노트를 다시 읽어 목록 줄과 열린 노트를 맞춘다.
  // 글 속 자리를 맞추느라 글이 바뀌었으면(text) 열린 고치기의 기준 판은 그대로 둔다(그 고치기는 저장할 때 '그사이 바뀌었어요'로 멈춘다 — 덮어쓰지 않는다).
  // 목록을 아직 읽는 중이라(새 노트를 막 더함) 그 노트가 목록에 없으면, 목록 읽기가 끝난 뒤 한 번 더 읽는다(lateSent — 먼저 읽은 목록이 올리기 전 모습일 수 있다).
  async function rereadSent(id, text) {
    const owner = scope(), from = fieldBase;
    let row = null;
    try { row = await readNoteDoc(id, rt); } catch {}
    if (!row || owner !== scope()) return;
    notes = notes.map(n => n.id === id ? row : n); renderList();
    if (selected?.id === id) {
      selected = row;
      if (!text) followBase(row, from);
      if (!editing) paintRead(); paintMeta();
      if (bigFiles?.note_id === id) bigFiles.attachments = row.attachments || [];
    }
  }
  window.addEventListener('kptu:note-files-sent', e => {
    const id = e.detail?.id; if (!id) return;
    if (!notes.some(n => n.id === id) && selected?.id !== id) { lateSent.set(id, !!e.detail.text); return; }
    void rereadSent(id, !!e.detail.text);
  });
  const filesGoing = id => { if (!fileQueue.going(id) && !waitLine.going(id)) return false; report('첨부를 올리는 중이에요. 다 올라간 뒤에 할 수 있어요.'); return true; };
  // NOTE-첨부다시넣기 [본문에 넣기]: 이미 이 노트에 붙어 있는 그림(첨부 줄 ⋯)을 본문 사진으로 다시 넣는다. 새로 올리거나 첨부를 만들지 않고
  // 그 파일(drive_file_id)을 본문 사진 마디(drive:<id>)로 참조만 한다 — 첨부 수·Drive 파일은 그대로. 수정 화면에서만, 커서가 글 안에 있으면 그 자리에,
  // 없으면 글 맨 끝에 넣는다(bodyCursor: 수정을 연 뒤 글 칸에 커서가 한 번이라도 갔나).
  const insertableAttached = (note, fileId) => { const f = (note?.attachments || []).find(x => x?.drive_file_id === fileId); return !!f && clickKind({name: attachmentName(f), mime: f.mime_type}) === 'photo' && /^image\//i.test(f.mime_type || ''); };
  const canInsertAttached = (note, fileId) => editing && !!field?.editor?.insertPhoto && !bigWriter && selected?.id === note?.id && insertableAttached(note, fileId);
  function insertAttached(note, fileId) {
    if (busy || !canInsertAttached(note, fileId)) { if (editing && bigWriter) report('큰 창을 닫은 뒤에 넣을 수 있어요.'); return; }
    if (!field.editor.insertPhoto({src: 'drive:' + fileId, end: !bodyCursor})) { report('본문에 넣지 못했어요. 다시 눌러 주세요.'); return; }
    showToast('사진을 본문에 넣었어요. 저장하면 남아요.');
  }
  // NOTE-파일붙이기 [빼기]: the file leaves this note only (detachNoteFile); the Drive file stays where it is.
  async function detachFile(note, fileId) {
    if (!note || busy || filesGoing(note.id)) return;
    const file = (note.attachments || []).find(f => f?.drive_file_id === fileId); if (!file) return;
    const trigger = () => detail.querySelector(`[data-note-file-more="${CSS.escape(fileId)}"]`);
    const yes = await askConfirm(trigger(), {text:`'${attachmentName(file)}' 파일을 이 노트에서 뺄까요?`, note:'Drive의 파일은 그대로 남아요.', ok:'빼기'});
    if (!yes) { trigger()?.focus({preventScroll:true}); return; }
    if (busy || selected?.id !== note.id) return;
    const id = note.id, run = ++epoch, owner = scope(); lock(true); say('');
    try {
      const {row} = await detachNoteFile(id, fileId, rt);
      if (run !== epoch || owner !== scope()) return;
      if (row) { notes = notes.map(n => n.id === id ? row : n); if (selected?.id === id) selected = row; }
      renderList(); if (selected?.id === id) { if (!editing) paintRead(); paintMeta(); }
      showToast('파일을 노트에서 뺐어요. Drive에는 그대로 있어요.');
    } catch (error) {
      if (run !== epoch || owner !== scope()) return;
      say(error?.code === 'note_changed' || error?.code === 'note_missing' ? error.message : '파일을 빼지 못했어요. 다시 시도해 주세요.');
    } finally {
      if (run === epoch) lock(false); else busy = false;
      if (run === epoch && selected?.id === id) (detail.querySelector('[data-note-file-more]') || detail.querySelector('[data-note-attachments]'))?.focus({preventScroll:true});
    }
  }
  // FILE-첨부삭제 [삭제]: one question, then the server takes the file off this note and sends the Drive original to the trash
  // (file-trash.js → document-actions trash-file). The note is read again after it (and after [되돌리기]) and drawn by this screen.
  async function deleteFile(note, fileId) {
    if (!note || busy || filesGoing(note.id)) return;
    const file = (note.attachments || []).find(f => f?.drive_file_id === fileId); if (!file) return;
    const trigger = () => detail.querySelector(`[data-note-file-more="${CSS.escape(fileId)}"]`);
    const id = note.id, owner = scope();
    const reload = async () => {
      if (owner !== scope()) return;
      let row = null; try { row = await readNoteDoc(id, rt); } catch { row = null; }
      if (owner !== scope() || !row) return;
      notes = notes.map(n => n.id === id ? row : n); if (selected?.id === id) selected = row;
      renderList(); if (selected?.id === id) { if (!editing) paintRead(); paintMeta(); }
    };
    say('');
    const result = await deleteAttachment({target:'note', id, driveId:fileId, name:attachmentName(file)}, {rt, anchor:trigger(), onChanged:reload, toast:showToast});
    if (owner !== scope()) return;
    if (result.status === 'cancel') { trigger()?.focus({preventScroll:true}); return; }
    if (result.status === 'failed') say(result.message);
    if (selected?.id === id) (detail.querySelector('[data-note-file-more]') || detail.querySelector('[data-note-attachments]'))?.focus({preventScroll:true});
  }
  async function telegram(note = selected, button = null) {
    // ED③ 노트: a note with doc copies the new editor's 텔레그램 letters (ed-text toTelegram); without, the old conversion.
    const payload = docCopy(note, {titleOf:embedTitle}) || noteCopyPayload(note); if (!payload) return; // 넣은 기록은 받아 둔 제목만 이름으로(새로 묻지 않는다)
    const ok = await copyText(payload.text);
    if (ok && button) flashDone(button); // UI-눌림느낌 (an element, or a getter for a button that is looked up after the menu closed)
    showToast(ok ? payload.done : '복사하지 못했어요. 다시 눌러 주세요.');
  }
  // UI-노트고정: [고정]/[고정 풀기] in the note's ⋯. The list puts pinned notes on top.
  // S69-97 노트 알림: 고르기창(note-alarm.js) → metadata.alarm(서버 저장). 시각이 되면 서버가 폰으로 '노트 다시 보기'를 보낸다.
  async function setAlarm(note, trigger) {
    if (!note || editing || busy) return;
    const owner = scope();
    try {
      const {openNoteAlarm} = await import('./note-alarm.js');
      const saved = await openNoteAlarm(trigger, note, {rt});
      if (!saved || owner !== scope()) return;
      notes = notes.map(n => n.id === note.id ? mergeNote(n, {metadata:saved.metadata, updated_at:saved.updated_at}) : n);
      if (selected?.id === note.id) { selected = notes.find(n => n.id === note.id) || selected; paintRead(); }
      const at = noteAlarmAt({metadata:saved.metadata});
      showToast(at ? `${alarmLabel(at)}에 폰으로 알려요.` : '알림을 껐어요.');
    } catch (error) {
      if (owner === scope()) report(error?.code === 'note_changed' ? error.message : error?.message && /[가-힣]/.test(error.message) ? error.message : '알림을 저장하지 못했어요. 다시 해 주세요.');
    }
  }
  // S69-97 노트 서식: 이 노트 글(옛 글은 바꾼 모양)을 이름 붙여 내 서식으로 저장(note-templates.js, 서버 표).
  async function saveForm(note, trigger) {
    if (!note || busy) return;
    const owner = scope();
    try {
      const [{saveAsTemplate}, doc] = await Promise.all([import('./note-templates.js'), startValue(note)]);
      const result = await saveAsTemplate(trigger, {name:note.title, doc, rt});
      if (!result || owner !== scope()) return;
      if (result.ok) showToast(`'${result.name}' 서식으로 저장했어요. 노트 쓰기 창 [넣기] 안 [서식 불러오기]에서 선택해 쓸 수 있어요.`); else report(result.message);
    } catch { if (owner === scope()) report('서식을 저장하지 못했어요. 다시 해 주세요.'); }
  }
  // 고정·즐겨찾기 켜고 끄기(누르는 즉시 화면, 서버는 뒤에서)는 note-favorites.js. 목록 자료와 다시 그리기는 여기 change 하나.
  const marks = createNoteMarks({rt, scope, noteOf:id => notes.find(n => n.id === id), applySaved:(id, saved) => applySaved(id, saved), report, toast:showToast,
    blocked:note => editing || filesGoing(note.id),
    change:(id, next) => { notes = notes.map(n => n.id === id ? next(n) : n); if (selected?.id === id) selected = notes.find(n => n.id === id) || selected; renderList(); if (selected) paintRead(); }});
  // NOTE-링크원문: ⋯ [원문 가져오기] — 노트 위 [가져오기]와 같은 한 길(note-import.js importIntoNote). 끝·실패는 공용 작은 알림과 원문 칸.
  async function importLink(note) {
    const owner = scope(), id = note.id;
    try {
      const saved = await importIntoNote(note, {rt});
      if (owner !== scope()) return;
      if (!saved) { say('가져오지 못했어요. 다시 눌러 주세요.'); return; }
      if (saved?.metadata) applySaved(id, saved);
      if (selected?.id === id && !editing) paintRead();
    } catch { if (owner === scope()) say('가져오지 못했어요. 다시 눌러 주세요.'); }
  }
  // ---- NOTE-탐색기: 폴더 옮기기·새 폴더·이름·지우기·선택 모드·끌어 놓기 ----
  const applySaved = (id, saved) => {
    notes = notes.map(n => n.id === id ? mergeNote(n, {metadata:marks.keep(id, saved.metadata), updated_at:saved.updated_at}) : n); // 글의 판은 그대로(메타 답에는 글이 없다)
    if (selected?.id === id) { selected = notes.find(n => n.id === id) || selected; if (!editing && !hasBody(selected)) paintRead(); } // 판만 올랐으면 읽기 칸도 새 글로(본문 문)
  };
  // NOTE-주소로 가져오기: 뒤에서 도는 가져오기(note-import.js)가 알리면 그 노트 한 줄만 서버에서 다시 읽어 맞춘다(목록 전체를 다시 읽지 않는다).
  // 새로 만든 노트는 목록에 올리고, 열려 있는 노트면 읽기 화면을 다시 그린다(수정 중이면 건드리지 않는다). 아직 목록을 읽지 않은 화면은 열 때 읽는다.
  async function syncImported(id, phase) {
    if (!loaded || !id) return;
    const owner = scope(), repaint = () => { if (selected?.id === id) { if (!editing) { paintRead(); paintMeta(); } } else if (!selected) renderList(); };
    if (phase === 'start' || phase === 'queued') { repaint(); return; }
    let row = null;
    try { row = await readNoteDoc(id, rt); } catch { repaint(); return; }
    if (owner !== scope() || !loaded) return;
    if (row) takeNote(row, {reveal:!notes.some(n => n.id === id)});
    repaint();
  }
  window.addEventListener(NOTE_IMPORT_EVENT, e => { void syncImported(e.detail?.id, e.detail?.phase); });
  // NOTE-파일로노트: 진행 값은 그 줄의 막대만 고치고, 만들기·끝·실패 때만 목록을 읽는다(끝나면 하위 노트까지 한 번에 보이게 목록 전체를 다시 읽음).
  function paintDocProg(id) {
    const p = docNoteProgress(id), v = progressValue(p);
    for (const el of host.querySelectorAll(`[data-dn-prog="${CSS.escape(id)}"]`)) {
      el.setAttribute('aria-valuenow', String(v));
      const t = el.querySelector('.dn-prog-t'); if (t) t.textContent = progressText(p) || '만드는 중';
      el.querySelector('b')?.style.setProperty('--dn-v', v + '%');
    }
  }
  window.addEventListener(DOC_NOTE_EVENT, e => {
    const {id, phase} = e.detail || {};
    if (!loaded || !id) return;
    if (phase === 'progress') { paintDocProg(id); return; }
    if (phase === 'done' || phase === 'failed' || phase === 'gone') { void refresh(); return; }
    void syncImported(id, phase === 'created' ? 'done' : phase);
  });
  function folderSay(text) { const p = host.querySelector('[data-note-folder-status]'); p.textContent = text; p.hidden = !text; }
  const notReady = () => { folderSay(foldersMissing ? '폴더 정리는 준비 중이에요. 지금은 폴더를 볼 수만 있어요.' : '폴더 목록을 읽지 못했어요. 다시 불러온 뒤 해 주세요.'); };
  // NOTE-추가폴더표시: the folder a NEW note goes into — the entered folder (at), unless another was picked on the write window's
  // [폴더 ▾] (or by a folder ⋯ [새 노트]) while in that folder (screen memory only).
  let addPick = null;
  const addTarget = () => {
    if (addPick && addPick.at !== at) addPick = null;
    const id = addPick ? addPick.folder : at;
    return id && folderById(id) ? id : null;
  };
  // NOTE-새폴더바로: 새 폴더 줄을 넣는 한 곳. 만든 자리가 접혀 있으면(위 폴더까지) 왼쪽 나무·폰(openSet)과 PC 오른쪽 칸(paneOpen) 모두 펼쳐 바로 보이게 한다.
  function putFolder(row, temp = null) {
    making = making.filter(f => f !== temp);
    folders = [...folders.filter(f => f !== temp && f.id !== row.id), row];
    for (const f of folderPath(folders, row.parent_id)) { openSet.add(f.id); paneOpen.add(f.id); }
  }
  // S69-62: 폴더 고르기는 [파일] '옮길 곳' 창과 같은 창(folder-dest-sheet.js) — 나무 누르면 펼침·선택, [새 폴더](고른 폴더 안), [여기에 옮기기]로만 옮김.
  // 맨 위 줄 '노트' = 폴더 밖(OUTSIDE_NAME). 새 폴더는 노트 화면 newFolder와 같은 서버 길(createNoteFolder).
  async function newFolderIn(parentId, typed) {
    if (!canEditFolders()) throw new Error('폴더 목록을 읽지 못했어요. 다시 불러온 뒤 해 주세요.');
    if (parentId && folderPath(folders, parentId).length >= FOLDER_DEPTH_LIMIT) throw new Error(`폴더는 ${FOLDER_DEPTH_LIMIT}단까지만 만들 수 있어요.`);
    const name = cleanFolderName(typed); if (!name) throw new Error('폴더 이름은 1~40자로 써 주세요.');
    try {
      await folderIdle();
      const row = await createNoteFolder({name, parent_id:parentId || null, parent:parentId ? folderById(parentId) : null, sort_order:nextSortOrder(folderSiblings(folders, {free:true, parentId:parentId || null}))}, rt);
      putFolder(row); folderSay(''); renderList();
      return row;
    } catch (error) { if (workErrorKind(error)) void refresh(); throw new Error(noteFolderErrorText(error)); }
  }
  // saved(WP2): 받을 곳 맨 아래에 '저장한 글'도(노트 화면 나무와 같은 자리·아이콘). 폴더가 아니라 안에 새 폴더는 못 만든다.
  const savedPlace = {id:NEWS_SAVED, parent_id:null, name:NEWS_NAMES[NEWS_SAVED], sort_order:Infinity, leaf:true, icon:treeIconHtml('starred', {className:'ft-ico'})};
  const sheet = ({anchor, title, current, blocked = null, choose = false, saved = false, onGo}) => openFolderSheet({anchor, title, rootName:'노트', folders:() => folders.filter(f => !f.making).concat(saved ? savedPlace : []),
    current:choose ? undefined : current, start:current, blocked, goLabel:choose ? '이 폴더로 정하기' : '여기에 옮기기',
    mkdir:canEditFolders() ? newFolderIn : null, onGo});
  function openMovePicker(anchor, items) {
    if (!canEditFolders()) { notReady(); return; }
    // 고른 노트가 모두 한 곳에 있으면 그곳이 '지금 여기'. 받은 것은 노트 번호라 노트를 찾아 본다(전에는 번호로 폴더를 물어 늘 맨 위가 '지금 여기'였다 — 폴더에서 밖으로 못 옮김).
    const rows = notes.filter(n => items.notes.includes(n.id)), places = new Set(rows.map(n => savedOnly(n) ? NEWS_SAVED : folderOf(n))), here = !items.folders.length && places.size === 1 ? [...places][0] : undefined;
    const ok = id => items.folders.every(f => canMoveFolder(folders, f, id, FOLDER_DEPTH_LIMIT) && folderById(f)?.parent_id !== id && canMoveWork(folders, f, id));
    sheet({anchor, title:sheetTitle(items.notes.length + items.folders.length, '옮길 곳'), current:here, saved:!items.folders.length && rows.length > 0 && newsMarks.savedOn(),
      blocked:items.folders.length ? id => ok(id) ? '' : workMoveBlock(folders, items.folders, id) || '자기 안이나 지금 자리로는 옮길 수 없어요' // WORKNOTE PR-2: 거울 폴더는 거울 나무 안에서만
        : here === NEWS_SAVED ? id => id === null ? '저장한 글은 폴더로만 옮길 수 있어요' : '' : null,
      onGo:id => id === NEWS_SAVED ? moveToSaved(items.notes) : moveItems(items, id)});
  }
  // 새 노트 쓰기 창의 [폴더 ▾]: 새 노트가 들어갈 폴더를 정한다(옮기지 않음).
  function openAddPicker(trigger) {
    if (!foldersReady) { addPick = null; notReady(); return; }
    sheet({anchor:trigger, title:'노트를 넣을 폴더', current:addTarget(), choose:true, onGo:id => { addPick = {at, folder:id}; bigWriter?.paint?.(); }});
  }
  // NOTE-폴더메뉴새노트: 폴더 ⋯ [새 노트] = 그 폴더를 새 노트 폴더로 고른 뒤 [+ 새 노트]와 같은 큰 쓰기 창을 연다.
  // 저장은 noteAdded → addTarget 그대로 — 새 저장 길 없음.
  // NN1(2026-12-08): 같은 길을 폴더 밖에도 쓴다 — id가 없거나 '폴더 없음'(OUTSIDE)이면 폴더 없이(addPick.folder = null), 폴더면 그 폴더에.
  function newNoteIn(id) {
    const folder = id && id !== OUTSIDE ? id : null;
    if (folder && !folderById(folder)) return;
    if (bigWriter || bigWindowOpen()) return;
    addPick = {at, folder};
    void openNew();
  }
  // The big edit window's [폴더 ▾]: the same folder sheet; the window writes the change after its text save (moveFromWindow).
  function windowFolderPick(initial) {
    let value = initial, watchers = [];
    return {get:() => value, label:() => folderName(value) || outsideNameOf([{...selected, metadata:{}}]), watch:fn => watchers.push(fn), close:() => { if (folderSheetOpen()) closeFolderSheet(); },
      open:trigger => { if (!canEditFolders()) { notReady(); return; }
        sheet({anchor:trigger, title:'노트를 넣을 폴더', current:value || null, choose:true, onGo:id => { value = id; watchers.forEach(fn => fn()); }}); }};
  }
  // Notes written before the folder table (no metadata.folder_id) sit in the top folder of the same name. Before that folder is
  // renamed, moved or deleted they get its id, so they stay with it.
  const nameOnlyIn = folderId => notes.filter(x => folderOf(x) === folderId && !(x.metadata && typeof x.metadata.folder_id === 'string'));
  async function adopt(folderId) {
    const f = folderById(folderId); if (!f) return;
    for (const n of nameOnlyIn(folderId)) {
      applySaved(n.id, await setNoteFolderRef(n, f, rt));
    }
  }
  // Moves notes and folders; one notice with [되돌리기] (Ctrl+Z too, small-notice.js) puts each back where it was.
  // UI-바로반영(이슈 3885): 노트는 누르는 즉시 새 폴더로 옮겨 보이고(알림·[되돌리기]도 곧바로), 서버 쓰기는 노트마다 quick-act.js 줄로 뒤에서
  //   (같은 노트는 고정과 한 줄 — 차례대로·마지막 뜻만, 거절하면 그 노트만 제자리로 + '옮기지 못했어요 [다시 시도]'). [되돌리기]도 곧바로.
  //   폴더 옮기기는 이름 폴더를 표로 옮기는 일(adopt)이 먼저 있어 지금처럼 서버 답 뒤에 옮긴다(드묾).
  const noteInFolder = (note, folder) => {
    const metadata = {...(note.metadata && typeof note.metadata === 'object' ? note.metadata : {})};
    if (folder) { metadata.folder_id = folder.id; metadata.folder = String(folder.name || '').trim(); } else { delete metadata.folder_id; delete metadata.folder; }
    return {...note, metadata};
  };
  // NTR1(note-tree-records.md 1-4): 하위 노트는 늘 상위 노트와 같은 폴더 — 노트를 다른 폴더로 옮기면 그 아래 노트들의 폴더 표시도 함께 옮긴다(subs:false = 그 한 노트만).
  const noteByKey = key => notes.find(n => String(n.id).toLowerCase() === key) || null;
  const followSubs = (id, folder, owner) => { if (!noteParentReady()) return; for (const key of subtreeIds(notes, id).slice(1)) { const k = noteByKey(key); if (k && folderOf(k) !== (folder?.id ?? null)) moveNote(k.id, folder, owner, {subs:false}); } };
  function moveNote(id, folder, owner, {subs = true} = {}) {
    const before = notes.find(n => n.id === id); if (!before) return;
    if (subs) followSubs(id, folder, owner);
    const put = f => () => { if (owner !== scope()) return; notes = notes.map(n => n.id === id ? noteInFolder(n, f) : n); if (selected?.id === id) selected = notes.find(n => n.id === id) || selected; renderList(); if (selected) paintMeta(); };
    const fromId = folderOf(before), from = fromId ? folderById(fromId) : null;
    quickAct({key: 'note:' + id, apply: put(folder), revert: put(from), fail: '옮기지 못했어요',
      send: async opt => { const saved = await setNoteFolderRef(notes.find(n => n.id === id) || before, folder, rt); if (owner === scope() && opt.latest()) applySaved(id, saved); }});
  }
  // NTR1 노트 나무(note-tree-records.md 1-2): 노트를 다른 노트 아래로(parentId) 또는 밖으로(null). 폴더는 상위 노트 폴더(안으로) 또는 놓은 폴더(밖으로).
  // 화면을 먼저 바꾸고 서버(setNoteParent — 서버 길목이 같은 작업공간·순환·세 단계를 다시 지킴)에 보낸다. 거절되면 제자리 + 일상어 한 줄. 성공 = true.
  async function nestNote(id, parentId, folder, owner) {
    const before = notes.find(n => n.id === id); if (!before) return false;
    const was = {parent_note_id:before.parent_note_id ?? null, metadata:before.metadata};
    const put = row => { notes = notes.map(n => n.id === id ? mergeNote(n, row) : n); if (selected?.id === id) selected = notes.find(n => n.id === id) || selected; };
    put({...noteInFolder(before, folder), parent_note_id:parentId || null}); renderList();
    try {
      const saved = await setNoteParent(before, parentId, folder, rt);
      if (owner !== scope()) return false;
      put({metadata:saved.metadata, updated_at:saved.updated_at, parent_note_id:saved.parent_note_id ?? (parentId || null)});
      followSubs(id, folder, owner); renderList(); if (selected) paintMeta();
      return true;
    } catch (e) {
      if (owner !== scope()) return false;
      put(was); renderList(); if (selected) paintMeta();
      folderSay(subnoteErrorText(e, '옮기지 못했어요. 잠시 뒤 다시 해 주세요.'));
      return false;
    }
  }
  async function nestItems(ids, targetId) {
    if (busy || !canEditFolders() || !noteParentReady()) return;
    const target = notes.find(n => n.id === targetId); if (!target || !canNestUnder(notes, ids, targetId)) return;
    const owner = scope(), folder = folderOf(target) ? folderById(folderOf(target)) : null, done = [];
    // 놓은 노트가 바로 보이게 그 노트를 펼친다(왼쪽 나무·폰은 openSet, PC 오른쪽 칸은 paneOpen — 둘 다).
    openSet.add(target.id); paneOpen.add(target.id);
    for (const id of ids) {
      const note = notes.find(n => n.id === id); if (!note || parentIdOf(note) === String(targetId).toLowerCase()) continue;
      const back = {id, up:parentIdOf(note) || null, from:folderOf(note)};
      if (await nestNote(id, target.id, folder, owner)) done.push(back);
      if (owner !== scope()) return;
    }
    if (pick.active) pick.items = null;
    renderList(); if (selected) paintMeta();
    if (!done.length) return;
    flash({notes:done, folders:[]});
    const name = [...lineTitle(target)].slice(0, 30).join('');
    notify(done.length === 1 ? `'${name}' 안으로 옮겼어요` : `노트 ${done.length}개를 '${name}' 안으로 옮겼어요`, {label:`노트 안으로 옮기기 ${done.length}개`, undo:async () => {
      for (const d of done) await nestNote(d.id, d.up, d.from ? folderById(d.from) : null, owner);
      renderList(); return true;
    }});
  }
  async function moveItems(items, targetId, {silent = false} = {}) {
    if (busy || !canEditFolders()) return;
    const target = targetId ? folderById(targetId) : null; if (targetId && !target) return;
    const owner = scope(), run = ++epoch, done = {notes:[], folders:[]}, total = items.folders.length;
    let failed = 0;
    if (items.folders.length) {
      busy = true; paintSelectBar();
      try {
        await folderIdle();
        for (const id of items.folders) {
          const f = folderById(id); if (!f || f.parent_id === targetId || !canMoveFolder(folders, id, targetId, FOLDER_DEPTH_LIMIT) || !canMoveWork(folders, id, targetId)) { if (f && f.parent_id !== targetId) failed++; continue; }
          try { if (!f.parent_id) await adopt(id); const row = await updateNoteFolder(id, {parent_id:targetId, sort_order:nextSortOrder(folderSiblings(folders, {free:true, parentId:targetId}))}, rt, f);
            if (owner !== scope()) return; folders = folders.map(x => x.id === id ? {...x, ...row} : x); done.folders.push({id, from:f.parent_id || null, order:f.sort_order}); if (targetId) openSet.add(targetId); }
          catch (error) { failed++; folderFail(error); }
          if (total > 2) folderSay(`옮기는 중 ${done.folders.length}/${total}`);
        }
      } finally { busy = false; reloadIfWorkChanged(); }
    }
    if (owner !== scope()) return;
    for (const id of items.notes) {
      const note = notes.find(n => n.id === id); if (!note) continue;
      const from = folderOf(note), up = noteParentReady() ? parentIdOf(note) : '';
      // NTR1: 하위 노트를 폴더·'폴더 없음'에 놓으면 상위 노트에서 빠져 그 폴더의 맨 위 노트가 된다(같은 폴더여도).
      if (up) { if (await nestNote(id, null, target, owner)) done.notes.push({id, from, up}); else failed++; continue; }
      if (from === targetId) continue;
      moveNote(id, target, owner); done.notes.push({id, from});
    }
    if (run === epoch) folderSay(failed ? `${failed}개는 옮기지 못했어요. 다시 해 주세요.` : '');
    if (pick.active) { if (failed) pick.items = new Set([...pick.items].filter(k => !done.notes.some(d => 'n:' + d.id === k) && !done.folders.some(d => 'f:' + d.id === k))); else pick.items = null; }
    renderList(); if (selected) paintMeta();
    const count = done.notes.length + done.folders.length;
    if (!count && !silent && !targetId && items.notes.length && notes.filter(n => items.notes.includes(n.id)).every(savedOnly)) notify('저장한 글은 폴더로만 옮길 수 있어요', {record:false});
    if (!count || silent) return;
    const where = target ? `${target.name} 폴더` : outsideNameOf(notes.filter(n => done.notes.some(d => d.id === n.id)));
    flash(done);
    notify(`옮겼어요 ${count}개 → ${where}`, {label:`폴더 옮기기 ${count}개`, undo:async () => {
      for (const d of done.notes) if (d.up) await nestNote(d.id, d.up, d.from ? folderById(d.from) : null, owner); else moveNote(d.id, d.from ? folderById(d.from) : null, owner); // 곧바로 제자리(서버는 앞 쓰기 뒤에 차례대로)
      if (done.folders.length) await folderIdle();
      for (const d of done.folders) { const row = await updateNoteFolder(d.id, {parent_id:d.from, sort_order:d.order}, rt, folderById(d.id)); folders = folders.map(x => x.id === d.id ? {...x, ...row} : x); }
      renderList(); return true;
    }});
  }
  // WP2: 노트를 저장한 글로(나무 '저장한 글' 줄에 놓기 · [폴더로 옮기기] 창). 넣기·되돌리기는 note-written-place.js 한 곳. 하위 노트는 폴더 옮기기와 같이 상위 노트에서 빠져 간다.
  const savedMover = createSavedMover({written, note:id => notes.find(n => n.id === id) || null, folderOf, folderById, saveFolder:(note, folder) => setNoteFolderRef(note, folder, rt),
    place:(id, folder) => { notes = notes.map(n => n.id === id ? noteInFolder(n, folder) : n); if (selected?.id === id) selected = notes.find(n => n.id === id) || selected; if (!loaded) return; renderList(); if (selected && !editing) paintMeta(); },
    applySaved, followSubs:(id, folder) => followSubs(id, folder, scope()), reread:() => void newsMarks.reloadSaved()});
  async function moveToSaved(ids) {
    if (busy || !newsMarks.savedOn()) return;
    const owner = scope(), rows = ids.map(id => notes.find(n => n.id === id)).filter(Boolean), done = [];
    if (rows.some(n => pinLock.noteHidden(n))) { pinLock.askNotes(); return; } // 잠긴 폴더의 노트는 잠금을 풀고
    if (canEditFolders()) ++epoch; else { notReady(); return; }
    let failed = 0;
    for (const n of rows) {
      const up = noteParentReady() ? parentIdOf(n) : '', upFolder = folderOf(n);
      if (up && !await nestNote(n.id, null, upFolder ? folderById(upFolder) : null, owner)) { failed++; continue; }
      if (owner !== scope()) return;
      const moved = savedMover.toSaved(n.id); if (!moved) { if (!up) continue; done.push({id:n.id, up, upFolder}); continue; }
      done.push({id:n.id, up, upFolder, moved});
      if (up) void moved.done.then(out => { if (!out?.ok && !out?.superseded && owner === scope()) void nestNote(n.id, up, upFolder ? folderById(upFolder) : null, owner); }); // 못 넣었으면 상위 노트로 되돌린다
    }
    if (failed) folderSay(`${failed}개는 옮기지 못했어요. 다시 해 주세요.`); else folderSay('');
    if (pick.active) pick.items = null;
    renderList(); if (selected && !editing) paintMeta();
    if (!done.length) { if (!failed) notify('이미 저장한 글에 있어요', {record:false}); return; }
    notify(`옮겼어요 ${done.length}개 → ${NEWS_NAMES[NEWS_SAVED]}`, {label:`저장한 글로 옮기기 ${done.length}개`, undo:async () => {
      for (const d of done) { const out = d.moved ? savedMover.back(d.moved) : null; if (d.up && (!out || (await out)?.ok)) await nestNote(d.id, d.up, d.upFolder ? folderById(d.upFolder) : null, owner); }
      renderList(); return true;
    }});
  }
  const flash = done => requestAnimationFrame(() => { for (const d of done.notes) host.querySelector(`[data-nx-note="${CSS.escape(d.id)}"]`)?.classList.add('nx-flash'); for (const d of done.folders) host.querySelector(`[data-nx-folder="${CSS.escape(d.id)}"]`)?.classList.add('nx-flash'); });
  // S48-28: 폴더 이름은 공용 작은 글 입력창으로 묻는다(누른 곳 근처). 취소 = null.
  const askName = async (text, value = '', anchor = null) => { const typed = await askText(anchor?.isConnected && anchor.getClientRects().length ? anchor : document.activeElement, {text:`${text} (40자까지)`, value, max:40}); if (typed === null) return null; const name = cleanFolderName(typed); if (!name) { folderSay('폴더 이름은 1~40자로 써 주세요.'); return null; } return name; };
  async function newFolder(parentId, {quiet = false, anchor = null} = {}) {
    if (!canEditFolders()) { notReady(); return null; }
    if (parentId && folderPath(folders, parentId).length >= FOLDER_DEPTH_LIMIT) { folderSay(`폴더는 ${FOLDER_DEPTH_LIMIT}단까지만 만들 수 있어요.`); return null; }
    const name = await askName('새 폴더 이름', '', anchor); if (!name || !canEditFolders()) return null;
    // 업무 자료 거울 폴더는 서버가 업무 자료·거울을 함께 맞춘 뒤 답해 오래 걸릴 수 있다: 줄을 먼저 보이고(답이 올 때까지 누를 수 없음, inert) 답이 오면 진짜 줄로 바꾼다.
    const owner = scope(), order = nextSortOrder(folderSiblings(folders, {free:true, parentId:parentId || null}));
    const temp = {id:`making:${++makingRun}`, parent_id:parentId || null, name, sort_order:order, making:true};
    making = [...making, temp]; putFolder(temp); folderSay(''); renderList(); showFolder(temp.id);
    try {
      await folderIdle();
      const row = await createNoteFolder({name, parent_id:parentId || null, parent:parentId ? folderById(parentId) : null, sort_order:order}, rt);
      if (owner !== scope()) { dropMaking(temp); return null; }
      putFolder(row, temp); renderList(); showFolder(row.id); flash({notes:[], folders:[row]});
      if (!quiet) notify(`'${name}' 폴더를 만들었어요.`);
      return row;
    } catch (error) {
      dropMaking(temp); if (owner !== scope()) return null;
      renderList(); folderFail(error); if (!workErrorKind(error)) { notify(noteFolderErrorText(error), {error:true}); void refresh(); } // 답만 못 받았을 수 있다: 목록을 다시 읽어 맞춘다
      return null;
    }
  }
  let makingRun = 0;
  function dropMaking(temp) { making = making.filter(f => f !== temp); folders = folders.filter(f => f !== temp); }
  // 폴더가 많아 새 줄이 칸 밖(맨 아래)이면 보이는 데까지만 굴린다.
  const showFolder = id => { for (const el of host.querySelectorAll(`[data-nx-folder="${CSS.escape(id)}"]`)) if (el.getClientRects().length) el.scrollIntoView({block:'nearest', behavior:'instant'}); };
  async function renameFolder(id) {
    const f = folderById(id); if (!f || busy || !canEditFolders()) return;
    const name = await askName('폴더 이름 바꾸기', f.name); if (!name || name === f.name || busy || !folderById(id)) return;
    busy = true;
    try { await folderIdle(); if (!f.parent_id) await adopt(id); const row = await updateNoteFolder(id, {name}, rt, folderById(id) || f); folders = folders.map(x => x.id === id ? {...x, ...row} : x); folderSay('');
      notify(`폴더 이름을 '${name}'(으)로 바꿨어요.`, {label:'폴더 이름 바꾸기', undo:async () => { await folderIdle(); const back = await updateNoteFolder(id, {name:f.name}, rt, folderById(id)); folders = folders.map(x => x.id === id ? {...x, ...back} : x); renderList(); return true; }}); }
    catch (error) { folderFail(error); }
    finally { busy = false; renderList(); reloadIfWorkChanged(); }
  }
  // WORKNOTE PR-2: 폴더 저장이 거절됐을 때 한 곳에서: 일상어 알림 + 업무 자료 거울 폴더가 '다른 곳에서 바뀌었어요'면 다시 불러온다(판 확인 — 늦은 쪽).
  let workReload = false;
  function folderFail(error) { folderSay(noteFolderErrorText(error)); if (workErrorKind(error)) { notify(noteFolderErrorText(error)); if (busy) workReload = true; else void refresh(); } }
  const reloadIfWorkChanged = () => { if (!workReload) return; workReload = false; void refresh(); }; // 쓰는 중(busy)에 판이 다르다고 거절됐으면, 쓰기가 끝난 뒤 한 번 다시 읽는다
  // 거울 폴더 ⋯ [업무 자료에서 열기]: 업무 자료가 열리면 그 업무 자료 폴더로 들어간다(맨 위 '업무 메모'면 업무 자료 맨 위).
  async function openWorkFolder(id) {
    const f = folderById(id); if (!isWorkFolder(f)) return;
    const {requestLibraryFolder} = await import('./basket-library-send.js');
    requestLibraryFolder(isWorkChild(f) ? f.record_ref : '', rt);
    window.KPTURouter?.go?.('library', {source:'delegated'});
  }
  // 거울 폴더 지우기(사용자 결정 2026-12-14): 업무 자료 폴더를 휴지통에 넣는다 — 안 노트가 있으면 '이 폴더 안 노트 N개도 함께 삭제할까요?'(업무 자료와 같은 질문·같은 서버 함수),
  // 되돌리기는 업무 자료 휴지통 되살리기(노트도 서버가 같은 거래에서 되돌림). 노트가 없으면 업무 자료 폴더 삭제와 같은 확인 하나.
  let workTrashing = false;
  async function deleteWorkFolder(f, trigger) {
    if (workTrashing) return;
    workTrashing = true;
    try {
      await folderIdle(); f = folderById(f.id) || f;
      const api = (path, opts) => rt.api(path, opts);
      const [{deleteToTrash}, library] = await Promise.all([import('./trash-actions.js'), import('./library-folder-notes.js')]);
      const pickAsk = await library.askFolderNotes(api, f.record_ref, trigger);
      if (pickAsk.cancel) return;
      const r = await deleteToTrash({kind:'library_folder', id:f.record_ref, name:f.name, anchor:trigger?.isConnected ? trigger : undefined, rt,
        remove:() => trashWorkFolder(f, pickAsk.mode || 'keep', rt), afterChange:async () => { await refresh(); },
        notify:text => folderSay(text), ...(pickAsk.mode ? {ask:() => Promise.resolve(true)} : {})}); // 노트 질문이 곧 지우기 확인(두 번 묻지 않음)
      if (r.status === 'failed') folderFail(r.error);
      else if (r.status === 'moved' && at && !folderById(at)) enter(f.parent_id || null, {focus:false});
    } catch (error) { folderFail(error); void refresh(); }
    finally { workTrashing = false; }
  }
  // 폴더 지우기: 안의 노트는 한 단 위로(맨 위였으면 폴더 밖), 안의 폴더는 DB가 한 단 위로. [되돌리기]는 같은 id로 다시 만들어 되돌린다.
  async function deleteFolder(id, trigger) {
    await folderIdle();
    const f = folderById(id); if (!f || busy || !canEditFolders()) return;
    if (isWorkChild(f)) { await deleteWorkFolder(f, trigger); return; } // 업무 자료 거울: 업무 자료 폴더 휴지통(서버 함수 하나)
    if (isWorkRoot(f)) return; // 맨 위 '업무 메모'는 지울 수 없다(서버도 거절)
    const inside = notes.filter(n => folderOf(n) === id), kids = folders.filter(x => x.parent_id === id);
    const up = f.parent_id ? folderById(f.parent_id) : null;
    if (!await askConfirm(trigger, {text:`'${f.name}' 폴더를 삭제할까요?`, note:`노트 ${inside.length}개·폴더 ${kids.length}개는 ${up ? `'${up.name}'` : `'${OUTSIDE_NAME}'`}으로 가요. 노트는 삭제하지 않아요.`, ok:'삭제', danger:true})) return;
    busy = true; const moved = [];
    try {
      for (const n of inside) { applySaved(n.id, await setNoteFolderRef(n, up, rt)); moved.push(n.id); }
      await deleteNoteFolder(id, rt);
      folders = folders.filter(x => x.id !== id).map(x => x.parent_id === id ? {...x, parent_id:f.parent_id || null} : x);
      // 들어가 있던 폴더를 지웠으면 위 폴더로(enter: 주소 ?folder=도 함께 바뀌어 새로고침해도 없는 폴더를 찾지 않는다).
      if (at === id) enter(f.parent_id || null, {focus:false});
      folderSay('');
      notify(`'${f.name}' 폴더를 삭제했어요.`, {deleted:true, label:'폴더 삭제', undo:async () => {
        const row = await createNoteFolder({id, name:f.name, parent_id:f.parent_id || null, sort_order:f.sort_order}, rt); folders = [...folders, row];
        for (const k of kids) { const back = await updateNoteFolder(k.id, {parent_id:id}, rt, k); folders = folders.map(x => x.id === k.id ? {...x, ...back} : x); }
        for (const nid of moved) { const note = notes.find(n => n.id === nid); if (note) applySaved(nid, await setNoteFolderRef(note, row, rt)); }
        renderList(); return true;
      }});
    } catch (error) { folderSay(moved.length ? `노트 ${moved.length}개는 옮겼지만 폴더를 삭제하지 못했어요. 다시 해 주세요.` : noteFolderErrorText(error)); }
    finally { busy = false; renderList(); }
  }
  // A new note written while a folder is entered (or picked on [폴더 ▾]) goes into it (one more metadata write after the save).
  // 빠른 입력칸 [추가]는 만든 줄 전체를, 큰 창은 id만 넘긴다 — id만 왔으면 그 한 줄만 서버에서 읽는다. 목록을 아직 못 읽었거나 줄을 못 읽으면 전처럼 다시 읽는다.
  async function putNewNote(saved, into, owner, openIt = true) {
    let row = saved?.workspace_id ? saved : null, failed = false;
    // 글은 이미 저장됐다. 아래는 그 노트를 다시 읽어 목록·폴더에 올리는 뒷일이라, 이 화면 안의 다른 일만 잠깐 막고(busy) 다른 화면으로 가는 것은 막지 않는다(placing).
    // 막으면 [저장] 직후 누른 다른 화면이 말없이 무시됐다(읽기 답이 올 때까지). 떠난 뒤에 끝나면 목록에만 올리고 노트를 열지 않는다(아래 here).
    busy = true; placing = true;
    const here = () => window.KPTURouter?.current === 'basket';
    try {
      if (into) {
        try { const meta = await setNoteFolderRef(saved, folderById(into), rt); if (row && meta) row = mergeNote(row, {metadata:meta.metadata, updated_at:meta.updated_at}); }
        catch { failed = true; }
      }
      if (!row && owner === scope()) row = await readNoteDoc(saved.id, rt).catch(() => null);
      if (into && !failed && row?.updated_at && owner === scope()) row = await fillAutoNumbers(row, into, saved.props);
    } finally { busy = false; placing = false; }
    if (owner !== scope()) return;
    openIt = openIt && here();
    if (failed) folderSay(`노트는 저장했지만 '${folderName(into) || ''}' 폴더에 넣지 못했어요. 노트 ⋯의 [폴더로 옮기기]로 옮겨 주세요.`);
    if (!row || !loaded) { if (openIt) pendingOpen = saved.id; void refresh(); return; }
    takeNote(row, {reveal:true});
    if (openIt) open(row.id);
    if (!(openIt && selected?.id === row.id && splitOpen())) renderList(); // 두 칸에서 열었으면 open이 이미 한 번 그렸다
  }
  // PLT-틀 번호(자동, 설계 docs/design/plants.md 3-2): 폴더(위 폴더에서 물려받은 칸 포함)에 '번호' 칸이 있으면 새 노트에 다음 번호(P-012)를 한 번 채운다.
  //   다음 번호 = 그 칸을 가진 읽힌 노트 값 중 가장 큰 번호 + 1. 저장은 속성 줄과 같은 saveNoteProps(읽은 판 조건). 못 채우면 노트는 그대로 두고 한 줄 알림.
  //   새 노트 창에서 넣은 속성 값(typed — note-window.js 속성 줄 초안)도 같은 저장 한 번에 담는다: 그 폴더에 있는 칸 값만, 초안 + 비어 있는 번호 칸.
  //   창에서 미리 채운 번호가 그사이 다른 노트에 쓰였으면 다음 번호로 바꾼다. 속성 저장이 실패해도 노트는 남고 한 줄 알림.
  async function fillAutoNumbers(row, into, typed = null) {
    const eff = effectiveProps(into, folders);
    const props = {...(row.props && typeof row.props === 'object' ? row.props : {})};
    let wrote = false, hadTyped = false;
    for (const p of eff) {
      const v = typed?.[p.id];
      if (v === undefined || v === null || props[p.id] != null) continue;
      if (p.type === 'autonum' && numberTaken(v, numberValues(p, row.id))) continue; // 아래에서 다음 번호로
      props[p.id] = v; wrote = hadTyped = true;
    }
    for (const p of eff) if (p.type === 'autonum' && !props[p.id]) { props[p.id] = nextNumber(p, numberValues(p, row.id)); wrote = true; }
    if (!wrote) return row;
    try { const saved = await saveNoteProps(row.id, {props, version:row.updated_at}, rt); return mergeNote(row, saved); }
    catch { showToast(hadTyped ? '노트는 저장했지만 속성을 저장하지 못했어요. 노트에서 다시 적어 주세요.' : '번호를 채우지 못했어요. 속성 줄에서 적어 주세요.'); return row; }
  }
  // 그 칸(id)을 가진 다른 노트 값들(목록에 읽힌 노트 — 휴지통 밖). 번호 겹침 막기·다음 번호가 같이 쓴다.
  const numberValues = (prop, exceptId = null) => notes.filter(n => n.id !== exceptId).map(n => n.props?.[prop.id]).filter(v => typeof v === 'string');
  const numberTakenFor = note => (prop, value) => numberTaken(value, numberValues(prop, note.id));
  // 목록 자료(notes)에 서버 줄 하나를 넣거나 바꾼다 — 새 노트를 목록에 올리는 길은 모두 이것 하나(그리기는 부른 쪽이 한 번).
  // reveal: 그 노트가 든 폴더까지 왼쪽 나무(openSet)를 펼치고, 오른쪽 칸이 그 위 폴더 안이면 그 사이 하위 폴더(paneOpen)도 펼친다.
  function takeNote(row, {reveal = false} = {}) {
    notes = notes.some(n => n.id === row.id) ? notes.map(n => n.id === row.id ? mergeNote(n, row) : n) : [row, ...notes];
    if (selected?.id === row.id) selected = notes.find(n => n.id === row.id) || selected;
    if (lateSent.has(row.id)) { const text = lateSent.get(row.id); lateSent.delete(row.id); void rereadSent(row.id, text); }
    if (!reveal) return;
    const fid = folderOf(row), path = fid && fid !== OUTSIDE ? folderPath(folders, fid) : [];
    for (const f of path) openSet.add(f.id);
    const below = at && at !== OUTSIDE ? path.findIndex(f => f.id === at) : -1;
    if (below >= 0) for (const f of path.slice(below + 1)) paneOpen.add(f.id);
  }
  // ---- 선택 모드: [선택]으로 켜고(그 줄이 골라짐), 줄을 누르면 고르기·풀기, Esc·뒤로가기·✕로 끝. ----
  function startSelect(key) {
    pick.start(key ? [key] : [], key || null);
    renderList();
  }
  function endSelect({fromBack = false} = {}) {
    if (pick.stop({fromBack})) renderList();
  }
  const togglePick = key => { if (!pick.active) return; pick.toggle([key]); renderList(); };
  const pickedItems = () => ({notes:[...(pick.items || [])].filter(k => k.startsWith('n:')).map(k => k.slice(2)), folders:[...(pick.items || [])].filter(k => k.startsWith('f:')).map(k => k.slice(2))});
  function shownPickKeys() {
    return [...new Set([...host.querySelectorAll('[data-nx-recent] [data-nx-note], #noteRows [data-nx-note], #noteRows [data-nx-folder]')].map(el => el.dataset.nxNote ? 'n:' + el.dataset.nxNote : 'f:' + el.dataset.nxFolder))];
  }
  function selectAll() {
    if (!pick.active) return;
    const keys = shownPickKeys();
    pick.toggle(keys, {anchor:false});
    renderList();
  }
  // LIST-DRAG(요청 3658, 기준표 S2·S3 — [파일]·자료실과 같은 규칙): PC 마우스 Ctrl(⌘)+클릭 = 하나씩 더하기·빼기(고르기 중이 아니어도 켬),
  // Shift+클릭 = 마지막으로 고른 줄(없으면 지금 연 노트)부터 누른 줄까지. 고른 상태 주인은 공용 선택 모드(select-mode.js pick) 하나.
  // 반환: 이 누름을 고르기로 받았는지(받았으면 노트를 열지 않는다).
  function modPick(key, e) {
    if (!e || e.altKey || !(e.ctrlKey || e.metaKey || e.shiftKey) || e.pointerType === 'touch') return false;
    if (e.shiftKey) {
      const from = pick.anchor ?? (selected ? 'n:' + selected.id : null);
      if (!pick.active) pick.start([], from); else if (pick.anchor == null) pick.anchor = from;
      pick.range(shownPickKeys(), key);
    } else {
      if (!pick.active) pick.start([], null);
      pick.toggle([key]);
    }
    renderList();
    return true;
  }
  async function deletePicked(trigger) {
    const items = pickedItems(); if (!items.notes.length && !items.folders.length) return;
    if (items.folders.length) { folderSay('폴더는 폴더 ⋯의 [폴더 삭제]로 하나씩 삭제해 주세요. 노트만 함께 삭제할 수 있어요.'); return; }
    // K1 한 규칙(I-6, select-keys.js confirmDelete): 여럿 지우기는 노트마다 알림이 덮여 끝에 [되돌리기]가 남지 않는다(휴지통에서 되살림) — 확인 창을 받는다.
    if (!await confirmDelete({undo:false, ask:() => askConfirm(trigger, {text:`노트 ${items.notes.length}개를 삭제할까요?`, note:'휴지통으로 가요. 첨부 파일은 Drive에 그대로 남아요.', ok:'삭제', danger:true})})) return;
    let ok = 0;
    for (const id of items.notes) {
      let result; busy = true;
      const alive = () => true;
      try { result = await deleteNoteOriginal(id, {rt, trash:true, confirmed:true, isCurrent:alive}); } catch { result = {status:'unknown'}; } finally { busy = false; }
      if (['deleted', 'missing'].includes(result?.status)) { ok++; dropTrashed(id); pick.remove('n:' + id); }
      if (result?.status === 'cancelled') break;
    }
    if (pick.active && !pick.size) endSelect(); else renderList();
    if (ok) loadTrash();
    notify(ok === items.notes.length ? `노트 ${ok}개를 삭제했어요.` : `노트 ${ok}개를 삭제했고 ${items.notes.length - ok}개는 삭제하지 못했어요.`);
  }
  // ---- 끌어 놓기·순서 바꾸기 (S49-38 FOLDER-순서·색 ②, 공용 끌기 부품 reorder-drag.js의 zones 모드) ----
  // 줄 높이 위 25% = 이 줄 앞에 놓기 / 가운데 50% = 이 폴더 안으로 넣기 / 아래 25% = 뒤에 놓기. 선(순서)과 바탕(넣기)은 동시에 나오지 않는다.
  // 폴더를 폴더 줄 위·아래에 놓으면 그 줄의 형제로 순서를 바꾸고(상위가 다르면 상위도 바뀜), 노트는 '내가 정한 순서'일 때만 노트 줄 위·아래에서 순서를 바꾼다.
  // 노트를 폴더 줄에 놓으면 어느 자리여도 그 폴더로 옮긴다(지금과 같음). 고른 것을 끌면 고른 것 모두 옮긴다. 폰은 줄을 꾹 눌러 끌고, 끌지 않고 떼면 ⋯ 메뉴.
  const keyEls = key => key === 'o' ? [...host.querySelectorAll('[data-nx-outside]')]
    : key === SAVED_KEY ? [...host.querySelectorAll(`[data-nx-news-item="${NEWS_SAVED}"]`)]
    : [...host.querySelectorAll(key.startsWith('f:') ? `[data-nx-folder="${CSS.escape(key.slice(2))}"]` : `[data-nx-note="${CSS.escape(key.slice(2))}"]`)];
  const dragItems = key => {
    if (pick.has(key) && pick.size > 1) return pickedItems();
    return key.startsWith('n:') ? {notes:[key.slice(2)], folders:[]} : {notes:[], folders:[key.slice(2)]};
  };
  // 놓을 자리 판정(보이기와 놓기가 같은 함수): {kind:'move'|'reorder-folder'|'reorder-note'|'hint', mark:{keys, inside|line}} 또는 null(놓을 수 없음).
  function dropPlan(dragKey, overKey, zone) {
    const items = dragItems(dragKey), onlyFolder = items.folders.length === 1 && !items.notes.length, onlyNote = items.notes.length === 1 && !items.folders.length;
    if (overKey === 'o') return workMoveBlock(folders, items.folders, null) && !items.notes.length ? null : {kind:'move', target:null, items, mark:{keys:['o'], inside:true}};
    if (overKey === SAVED_KEY) return items.folders.length || !items.notes.length ? null : {kind:'saved', items, mark:{keys:[SAVED_KEY], inside:true}}; // WP2
    if (overKey.startsWith('f:')) {
      const target = folderById(overKey.slice(2)); if (!target) return null;
      if (zone !== 'inside' && onlyFolder) {
        // LIB-폴더끌어순서(S61-14): 앞·뒤 끼우기 판정은 자료실과 같은 공용 규칙(folder-look-model.mjs folderDropPlan).
        const f = folderById(items.folders[0]); if (!f) return null;
        const p = folderDropPlan({dragId:f.id, targetId:target.id, dragParent:f.parent_id, targetParent:target.parent_id, zone,
          canPlaceIn:parent => canMoveFolder(folders, f.id, parent, FOLDER_DEPTH_LIMIT) && canMoveWork(folders, f.id, parent)});
        if (!p) return null;
        return {kind:'reorder-folder', id:f.id, parent:p.parent, over:p.over, after:p.after, mark:{keys:[overKey], line:p.line}};
      }
      if (items.folders.some(id => !canMoveFolder(folders, id, target.id, FOLDER_DEPTH_LIMIT) || !canMoveWork(folders, id, target.id) || folderById(id)?.parent_id === target.id) && !items.notes.length) return null;
      return {kind:'move', target:target.id, items, mark:{keys:[overKey], inside:true}};
    }
    const over = notes.find(n => n.id === overKey.slice(2)); if (!over) return null;
    // NTR1: 노트 줄 가운데(가운데 ½)에 노트를 놓으면 그 노트 안으로(하위 노트). 놓을 수 없는 곳(자기·자기 아래·세 단계 넘음)은 표시 없음.
    if (zone === 'inside') return canNestOver(items, over) ? {kind:'nest', target:over.id, items, mark:{keys:[overKey], inside:true}} : null;
    const folderId = folderOf(over), here = folderId === null ? 'o' : 'f:' + folderId;
    const mine = onlyNote ? notes.find(n => n.id === items.notes[0]) : null;
    if (mine && folderOf(mine) === folderId) {
      // NOR1: 같은 폴더 안 = 그 자리로 순서 바꾸기(그 폴더가 '수정한 날 순'이면 놓는 순간 그 폴더만 '내가 정한 순서'로 — reorderNote).
      // 고정한 노트는 늘 맨 위라 순서 자리가 없다(안내만).
      // 순서는 같은 자리(같은 상위 노트, 맨 위면 맨 위끼리)끼리만 — 다른 단계 노트 사이는 순서 자리가 아니다(NTR1 나무).
      if (!sameLevel(mine, over)) return null;
      if (!notePinnedAt(mine) && !notePinnedAt(over)) return {kind:'reorder-note', id:mine.id, folder:folderId, over:over.id, after:zone === 'after', mark:{keys:[overKey], line:zone}};
      return {kind:'hint', mark:{keys:[]}};
    }
    return {kind:'move', target:folderId, items, mark:{keys:[here], inside:true}};
  }
  const canNestOver = (items, over) => noteParentReady() && canEditFolders() && !items.folders.length && items.notes.length > 0 && !pinLock.noteHidden(over)
    && !items.notes.some(id => { const n = notes.find(x => x.id === id); return !n || pinLock.noteHidden(n); }) && canNestUnder(notes, items.notes, over.id);
  const resolveOver = (dragKey, overKey) => {
    if (overKey === 'o') return {ok:true, canInside:true};
    if (overKey === SAVED_KEY) return {ok:!dragItems(dragKey).folders.length, canInside:true};
    // '최근' 줄은 폴더가 섞여 있어 놓을 곳이 아니다. NTR1: 같은 노트가 폴더 목록에도 보이면(폰 첫 화면은 '최근' 상자와 폴더 목록이 함께) 그 노트 줄은 놓을 곳이다.
    if (keyEls(overKey).every(el => el.hasAttribute('data-nx-recent-row'))) return {ok:false};
    const items = dragItems(dragKey);
    if (overKey.startsWith('f:')) return {ok:!items.folders.includes(overKey.slice(2)), canInside:true};
    const over = notes.find(n => n.id === overKey.slice(2));
    return {ok:!items.notes.includes(overKey.slice(2)), canInside:!!over && canNestOver(items, over)};
  };
  let hoverTimer = null, hoverId = null, dragPointer = '', suppressUntil = 0, dragging = false;
  const clearDrop = () => host.querySelectorAll('.nx-drop,.nx-line-before,.nx-line-after,.nx-drop-group').forEach(el => el.classList.remove('nx-drop', 'nx-line-before', 'nx-line-after', 'nx-drop-group'));
  function hoverOpen(target) {
    if (target === hoverId) return; clearTimeout(hoverTimer); hoverId = target;
    // PC 마우스: 끄는 동안 닫힌 왼쪽 나무 폴더 위에 머물면 열림(폰 손가락 끌기는 목록을 다시 그리면 잡은 줄이 사라져 열지 않는다)
    if (target && dragPointer !== 'touch' && !openSet.has(target) && wideList.matches) hoverTimer = setTimeout(() => { if (dragging && hoverId === target) { openSet.add(target); renderList(); } }, 900);
  }
  function showHover(info) {
    clearDrop();
    // 끄는 중 = 공용 끌기 부품이 붙이는 re-active(시작에 붙고 끝에 먼저 떼어짐) — 빈 틈 위에서 놓을 곳이 없을 때도 끄는 중이다.
    const on = host.classList.contains('re-active'); if (on !== selDragging) { selDragging = on; paintSelectBar(); }
    if (!info) { dragging = false; hoverOpen(null); return; }
    dragging = true;
    const plan = dropPlan(info.id, info.over, info.zone);
    hoverOpen(plan?.kind === 'move' ? plan.target : null);
    if (!plan) return;
    const cls = plan.mark.inside ? 'nx-drop' : plan.mark.line === 'before' ? 'nx-line-before' : plan.mark.line === 'after' ? 'nx-line-after' : '';
    if (cls) for (const key of plan.mark.keys) keyEls(key).forEach(el => el.classList.add(cls));
    // UI-펼친폴더안놓기전체(S60-13): 폴더로 넣을 때는 그 폴더 안 노트 줄(묶음)도 옅은 바탕 — 자료실·[파일]과 같은 표시. 판정(dropPlan)은 그대로.
    if (plan.kind === 'move' && plan.mark.inside) for (const n of notes) if ((folderOf(n) ?? null) === (plan.target ?? null)) keyEls('n:' + n.id).forEach(el => el.classList.add('nx-drop-group'));
  }
  // V91-NM1: '내가 정한 순서'로 바꾸는 메뉴 줄은 없다(사용자 "노트 정렬: 내가 정한 순서로 이것도 없애") — NOR1부터 끌어 놓기 자체가 그 폴더를 그 순서로 바꾼다.
  // 남은 안내는 고정한 노트뿐(고정은 늘 맨 위).
  const reorderHint = () => notify('고정한 노트는 맨 위에 있어서 순서를 바꿀 수 없어요.');
  function handleDrop({id, over, zone, list}) {
    suppressUntil = Date.now() + 600;
    const plan = dropPlan(id, over, zone); if (!plan) return;
    if (plan.kind === 'move') void moveItems(plan.items, plan.target);
    else if (plan.kind === 'saved') void moveToSaved(plan.items.notes);
    else if (plan.kind === 'nest') void nestItems(plan.items.notes, plan.target);
    else if (plan.kind === 'reorder-folder') void reorderFolder(plan);
    else if (plan.kind === 'reorder-note') void reorderNote({...plan, list});
    else if (plan.kind === 'hint') reorderHint();
  }
  // S69 LONGPRESS-선택(2026-11-24 사용자): 폰에서 줄을 꾹 눌렀다 움직이지 않고 떼면 선택 모드를 켜고 그 줄을 고른다
  // (이미 선택 모드면 더하기, 풀지 않음 — 공용 규칙 select-mode.js holdPick). 메뉴는 줄 오른쪽 ⋯로만. 움직이면 끌기(끌 수 있는 보기에서).
  const holdKey = key => key.startsWith('n:') || key.startsWith('f:');
  function handleHold(row) {
    suppressUntil = Date.now() + 600;
    const key = row.dataset.reorderId || '';
    if (!holdKey(key) || busy) return;
    if (menu) closeMenu();
    pick.hold([key]);
    renderList();
  }
  // S70-75 STD-끌기자동스크롤: 끄는 동안 굴릴 칸은 공용 부품이 포인터 아래 가장 안쪽 칸부터 고른다(PC 왼쪽 폴더 나무·오른쪽 목록이 따로 굴러간다).
  // 원인(사실): 전에는 '화면 전체'를 먼저 굴릴 칸으로 줘서, 화면이 굴러가지 않는 PC에서는 나무 칸 아래 끝에 대도 나무가 움직이지 않았다.
  host.addEventListener('pointerdown', e => { dragPointer = e.pointerType || ''; }, true);
  // S69-27 끄는 모습 보이기: 끄는 줄의 반투명 조각이 마우스·손가락을 따라온다(제목 한 줄, 여러 개 골랐으면 '노트 3개'). 공용 drag-ghost.js.
  const dragLabel = key => {
    const items = dragItems(key), many = ghostCountText(items.notes.length, items.folders.length);
    if (many) return many;
    if (items.folders.length) return folderName(items.folders[0]) || '폴더';
    const note = notes.find(n => n.id === items.notes[0]);
    return note ? ghostText(pinLock.noteHidden(note) ? LOCKED : lineTitle(note)) : '';
  };
  // STD-빈곳놓기(S71-45, 2026-11-26 사용자 "그 외에 위 아래 여백쪽에 두면 그 최상위 폴더에 드롭가능하게"): 넓은 화면 왼쪽 폴더 나무의 줄 밖 빈 곳(맨 아래 줄 밑·칸 위아래 여백)은
  // '폴더 없음'(맨 위) — 그 줄이 놓을 곳으로 밝게. 폴더 줄 위는 지금처럼. 판정은 공용 blankRootAt 하나(자료실·[파일]과 같음).
  const blankOver = hit => (wideList.matches && blankRootAt(hit, {zone:'[data-nx-tree]', rows:'.ft-row,[data-reorder-id],[data-nx-box="recent"],[data-nx-box="more"]'}) && keyEls('o').length ? 'o' : null);
  mountReorder(host, {whole:true, wholeExcept:'.basket-row-more,.nx-more,[data-np-cell]', altStep:true, onStep:(key, dir) => stepKey(key, dir), zones:{resolve:resolveOver, blank:blankOver}, onHover:showHover, onDrop:handleDrop, onHold:handleHold, ghost:(el, key) => dragLabel(key),
    canDrag:key => (key.startsWith('n:') || key.startsWith('f:')) && canReorder() && !busy, canHold:key => holdKey(key) && !busy});
  // LIST-DRAG(요청 3658, 기준표 S4·S12 — [파일]·자료실과 같은 공용 marquee-select.js): PC 마우스로 노트 목록(폴더 보기·목록 보기)의 빈 곳에서 끌면 사각형,
  // 닿은 노트 줄·폴더 줄을 고른다. 줄은 아이콘 + 이름 글자 위만 '잡아 옮기기'(공용 onGrip), 같은 줄의 나머지(날짜·태그·폴더 칸·이름 오른쪽 빈 곳)는 빈 곳.
  // 왼쪽 나무 줄·단추·입력칸·메뉴·고르기 막대는 건드리지 않는다. Ctrl·Shift와 끌면 더하기. 고른 상태 주인은 선택 모드 pick 하나(따로 목록을 두지 않음).
  const NX_GRIP = {icon:'.ft-ico,.note-pin', name:'.basket-title-text,.ft-name'};
  const NX_MQ_SKIP = 'input,textarea,select,button,a,label,[contenteditable],summary,[popover],[role="menu"],[role="dialog"],dialog,.modal,#noteDocMenu,[data-nx-select-bar],.note-list-head,[data-nl-head],[data-nx-where],[data-note-detail],[data-note-board-wrap],[data-nt-chips],[data-nnm],[data-nx-trash]';
  const NX_MQ_ROWS = '[data-nx-recent] [data-nx-note], #noteRows [data-nx-note], #noteRows [data-nx-folder]';
  const nxMqKey = el => (el.dataset.nxNote ? 'n:' + el.dataset.nxNote : 'f:' + el.dataset.nxFolder);
  function nxMqBlank(t, x, y) {
    const body = host.querySelector('[data-nx-body]');
    if (!body?.contains(t) && t !== host && !t.contains?.(host)) return false;
    if (t.closest('[data-nx-tree] .ft-row, [data-nx-tree] [data-nx-note]')) return false; // 왼쪽 나무 줄은 줄째 잡기(지금 그대로)
    const row = t.closest(NX_MQ_ROWS);
    if (row) return !t.closest('.basket-row-more,.nx-more,[data-nx-sub-tog],[data-nx-tog],[data-np-cell],input,textarea,select,a,[contenteditable]') && !onGrip(row, x, y, NX_GRIP);
    return !t.closest(NX_MQ_SKIP);
  }
  bindMarquee(host, {
    enabled:() => window.KPTURouter?.current === 'basket' && window.matchMedia(MOUSE_QUERY).matches && (view === 'folder' || view === 'list') && !busy && !editing && !menu && !!host.offsetParent && !list.hidden,
    blank:nxMqBlank,
    items:() => [...host.querySelectorAll(NX_MQ_ROWS)].filter(el => el.dataset.nxNote || folderById(el.dataset.nxFolder)),
    keyOf:nxMqKey,
    anchor:() => host.querySelector('[data-nx-body]') || host,
    begin:additive => (additive && pick.active ? [...pick.items] : []),
    onChange:set => { if (busy) return; if (!pick.active) { if (!set.size) return; pick.start([...set], [...set].at(-1)); } else { pick.items = new Set(set); if (set.size) pick.anchor = [...set].at(-1); } renderList(); },
  });
  // Shift+클릭으로 여러 줄을 고를 때 화면 글자가 파랗게 칠해지지 않게(목록 줄, PC 마우스).
  host.addEventListener('mousedown', e => { if (e.shiftKey && e.button === 0 && e.target.closest?.(NX_MQ_ROWS) && !e.target.closest('[data-nx-tree]')) e.preventDefault(); });
  // PCM3: 고르기 막대 [메뉴]가 보낸 우클릭(e.kptuBarMenu, select-bar.js)은 기기 메뉴가 아니라 앱 메뉴 길이라 막지 않는다(자료실 library-folders.js와 같음).
  host.addEventListener('contextmenu', e => { if (!e.kptuBarMenu && Date.now() < suppressUntil) e.preventDefault(); }, true);
  // LIST-DRAG(요청 3658 ④, 기준표 C11 — 판정 한 곳 input-kind.mjs rowDotsShown): ⋯를 그리지 않은 노트 줄(PC 마우스·넓은 화면)은
  // 줄 우클릭·Shift+F10·메뉴 키·고르기 막대 [메뉴]가 ⋯와 같은 줄 메뉴를 누른 자리에 연다(자료실·[파일]·사진과 같은 appMenuPoint rowOnly).
  // ⋯가 있는 줄(손가락 기기)은 지금처럼 공용 우클릭(context-menu.js)이 그 ⋯를 누른다. 입력칸·링크 위는 브라우저 메뉴 그대로.
  host.addEventListener('contextmenu', e => {
    if (e.defaultPrevented || busy || (!e.kptuBarMenu && Date.now() < suppressUntil)) return;
    const t = e.target; if (!(t instanceof Element) || t.closest('a[href],input,textarea,select,[contenteditable]')) return;
    // 요청 3979: 폴더 줄도 같은 길(⋯를 그리지 않은 폴더 줄 = 줄 우클릭·막대 [메뉴]가 ⋯와 같은 폴더 메뉴).
    const folder = t.closest('[data-nx-folder]'), row = folder ? null : t.closest('[data-nx-note]');
    if (folder) {
      const main = folder.querySelector('[data-nx-open]');
      if (!main || !host.contains(folder) || folder.querySelector('[data-nx-folder-more]')) return;
      const at = appMenuPoint(e, folder, {rowOnly:true}); if (!at) return;
      e.preventDefault();
      window.KPTUContextMenu?.pinAt?.(main, at.x, at.y);
      rowMenu(main, {folderId:folder.dataset.nxFolder});
      return;
    }
    const btn = row?.querySelector('[data-note-row]');
    if (!btn || !host.contains(row) || row.querySelector('[data-note-row-more]')) return;
    const at = appMenuPoint(e, row, {rowOnly:true}); if (!at) return;
    e.preventDefault();
    window.KPTUContextMenu?.pinAt?.(btn, at.x, at.y);
    rowMenu(btn, {noteId:row.dataset.nxNote});
  });
  host.addEventListener('click', e => { if (Date.now() < suppressUntil && e.target.closest?.('[data-nx-note],[data-nx-folder]') && !e.target.closest('.basket-row-more,.nx-more')) { e.preventDefault(); e.stopPropagation(); } }, true);
  // NTP-표 칸 안 고치기: [목록] 속성 칸 누르기(PC·펼친 폴드 600~, 고르기가 아닐 때, 바꿈 키 없이)는 노트 열기 대신 그 값 고치기(openCellPop). 폰은 줄 누르기 = 노트 열기 그대로.
  host.addEventListener('click', e => { const b = e.target.closest?.('#noteRows [data-nx-life]'); if (b) { e.preventDefault(); openLife(b.dataset.nxLife); } });
  host.addEventListener('click', e => {
    const cell = e.target.closest?.('#noteRows [data-np-cell]');
    if (!cell || view !== 'list' || pick.active || e.ctrlKey || e.metaKey || e.shiftKey || !window.matchMedia(PROP_CELL_QUERY).matches) return;
    if (openCellPop(cell)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  host.querySelector('[data-nl-prop-pop]')?.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); closeCellPop({focus:true, discard:true}); } }, true); // 잡는 차례: 칸의 Esc(되돌림)보다 먼저 — 창째 닫음
  // ---- 순서 쓰기: 폴더(sort_order)·노트(metadata.order). 바꾼 줄만 저장, 알림의 [되돌리기]가 이전 값으로. ----
  // 폴더 순서의 자리 정하기·저장·되돌리기는 note-folder-order.js — 처음 바꿀 때 받는다. 다른 폴더 쓰기는 앞서 바꾼 순서가 서버에 들어간 뒤에(folderIdle).
  let folderOrder = null;
  const folderIdle = async () => { if (folderOrder) await (await folderOrder.catch(() => null))?.idle(); };
  async function orderFolders(run) {
    if (busy || !canEditFolders()) return;
    const owner = scope();
    folderOrder ??= import('./note-folder-order.js').then(m => m.createNoteFolderOrder({rt, scope, folders:() => folders, render:renderList, reread:() => void refresh({back:true}),
      putFolder:(id, change) => { folders = folders.map(x => x.id === id ? change(x) : x); },
      nameOnly:id => { const f = folderById(id), ids = nameOnlyIn(id).map(n => n.id); if (ids.length) notes = notes.map(n => ids.includes(n.id) ? noteInFolder(n, f) : n); return ids; },
      adopt:async (ids, id) => { for (const n of notes.filter(x => ids.includes(x.id) && folderOf(x) === id)) applySaved(n.id, await setNoteFolderRef(n, folderById(id), rt)); },
      open:id => openSet.add(id), moved:id => { folderSay(''); flash({notes:[], folders:[{id}]}); }}));
    const order = await folderOrder.catch(() => null);
    if (!order) { folderOrder = null; folderSay('순서를 바꾸지 못했어요. 다시 해 주세요.'); return; }
    if (!busy && owner === scope()) run(order);
  }
  const reorderFolder = plan => orderFolders(order => order.drop(plan));
  const stepFolder = (id, dir) => orderFolders(order => order.step(id, dir));
  // 노트: 한 폴더 안(고정 노트 제외)에서 보이는 순서
  const manualList = folderId => sortNotesManual(notes.filter(n => inPlace(n, folderId) && !notePinnedAt(n)), notePinnedAt);
  // NOR1: 보이는 순서(그 칸이 지금 그린 순서) — '수정한 날 순' 폴더에서 끌 때 이 순서를 기준으로 자리를 정한다.
  // PC·펼친 폴드 오른쪽 목록(rows)은 머리 칸 정렬, 그 밖(폰 목록·왼쪽 나무)은 수정한 날 순(sortList와 같은 값).
  const sameLevel = (a, b) => (parentIdOf(a) || '') === (parentIdOf(b) || '');
  const levelOf = (list, id) => { const me = notes.find(n => n.id === id); return me ? list.filter(n => sameLevel(n, me)) : list; };
  const shownList = (folderId, list) => { const own = notes.filter(n => inPlace(n, folderId) && !notePinnedAt(n)); return list === 'rows' && wideList.matches ? paneListSort(own) : sortNotes(own); };
  // 저장·바로 반영(switchTo = 그 폴더를 '내가 정한 순서'로)은 note-order.js — 처음 순서를 바꿀 때 받는다.
  let noteOrder = null;
  async function applyNoteOrder(changes, {switchTo} = {}) {
    if (busy || !changes.length) return;
    const owner = scope();
    noteOrder ??= import('./note-order.js').then(m => m.createNoteOrder({rt, scope, tableFolder, sortOf:folderSortValue, note:id => notes.find(n => n.id === id),
      putNote:(id, change) => { notes = notes.map(n => n.id === id ? change(n) : n); if (selected?.id === id) selected = notes.find(n => n.id === id) || selected; },
      putSort:(id, value) => { if (tableFolder(id)) folders = folders.map(x => x.id === id ? {...x, note_sort:value} : x); else if (isNoteSort(value)) setNoteSort(value, {quiet:true}); },
      render:renderList, reread:() => void refresh({back:true}), moved:id => { folderSay(''); flash({notes:[{id}], folders:[]}); }}));
    const apply = await noteOrder.catch(() => null);
    if (!apply) { noteOrder = null; folderSay('순서를 바꾸지 못했어요. 다시 해 주세요.'); return; }
    if (!busy && owner === scope()) apply(changes, switchTo);
  }
  // NOR1: 자리 정하기 규칙은 note-order.js 머리 설명.
  async function reorderNote({id, folder, over, after, list:from}) {
    const manual = folderManual(folder), list = levelOf(manual ? manualList(folder) : shownList(folder, from), id);
    const others = list.filter(n => n.id !== id), at = others.findIndex(n => n.id === over) + (after ? 1 : 0);
    if (isSamePlace(list, id, at)) return;
    if (manual) await applyNoteOrder(placeAt(list, id, at, noteOrderOf));
    else await applyNoteOrder(placeAt(list, id, at, () => null), {switchTo:folder});
  }
  async function stepNote(id, dir, from) {
    const note = notes.find(n => n.id === id); if (!note) return;
    const folder = folderOf(note);
    if (folderManual(folder)) { await applyNoteOrder(stepPlan(levelOf(manualList(folder), id), id, dir, noteOrderOf)); return; }
    const changes = stepPlan(levelOf(shownList(folder, from), id), id, dir, () => null);
    if (changes.length) await applyNoteOrder(changes, {switchTo:folder});
  }
  // S70-04 UI-순서는끌기로: 키보드 Alt+↑↓(공용 끌기 부품 altStep) = 끌어서 한 칸 옮긴 것과 같다. 폴더는 형제 안 자리,
  // 노트는 '내가 정한 순서'이고 고정이 아닌 노트만(끌기와 같은 조건 — 아니면 끌기와 같은 안내).
  // 다시 그린 뒤에도 초점은 옮긴 줄(같은 칸: 왼쪽 나무 / 오른쪽 목록)에 남아 Alt+↑↓를 이어 누를 수 있다.
  function stepKey(key, dir) {
    if (busy) return;
    const inTree = !!document.activeElement?.closest?.('[data-nx-tree]');
    const refocus = () => {
      const row = keyEls(key).find(el => !!el.closest('[data-nx-tree]') === inTree) || keyEls(key)[0];
      const main = row && [...row.querySelectorAll('button,[tabindex]')].find(b => !b.closest('.basket-row-more,.nx-more'));
      (main || row)?.focus?.({preventScroll:true});
    };
    if (key.startsWith('f:')) { const id = key.slice(2); if (folderById(id) && canEditFolders()) void stepFolder(id, dir).then(refocus); return; }
    if (!key.startsWith('n:')) return;
    const note = notes.find(n => n.id === key.slice(2)); if (!note || view !== 'folder' || query) return;
    if (notePinnedAt(note)) { reorderHint(); return; }
    void stepNote(note.id, dir, inTree ? 'tree' : 'rows').then(refocus);
  }
  // ---- 폴더 색 (1~8, 기본 = null): 바로 저장, 실패하면 되돌리고 알린다. 같은 폴더를 보이는 곳(나무·꼬리표·포스트잇·고르기 창)이 모두 이 값 하나를 읽는다. ----
  async function applyFolderColor(id, color) {
    const f = folderById(id); if (!f || !canEditFolders() || (colorOf(f) ?? null) === color) return;
    const owner = scope(), was = colorOf(f);
    const paint = value => { folders = folders.map(x => x.id === id ? {...x, color:value} : x); renderList(); };
    paint(color);
    try { await setNoteFolderColor(id, color, rt, f); }
    catch (error) { if (owner === scope()) { paint(was); notify(workErrorKind(error) ? noteFolderErrorText(error) : '폴더 색을 저장하지 못했어요. 잠시 뒤 다시 해 주세요.'); if (workErrorKind(error)) void refresh(); } }
  }
  function setNoteSort(next, {quiet = false} = {}) {
    if (!isNoteSort(next) || next === noteSort) return;
    noteSort = next; viewPrefs.set('note_sort', next, {rejectable:true}); renderList();
    if (!quiet) notify(next === 'manual' ? '노트를 끌어서 순서를 바꿀 수 있어요.' : '노트를 수정한 날 순서로 보여요.');
  }
  // ---- NOR1 폴더마다 노트 정렬 ----
  // 폴더 표의 폴더(서버 줄)만 따로 기억한다. '폴더 없음'(null)·이름 폴더·표를 못 읽은 때는 작업공간 값 note_sort 하나.
  function tableFolder(id) { return id && foldersReady && !String(id).startsWith('name:') ? folderById(id) : null; }
  function folderSortValue(id) { const f = tableFolder(id); return f ? (isNoteSort(f.note_sort) ? f.note_sort : null) : noteSort; }
  function folderSortOf(id) { const v = folderSortValue(id); return isNoteSort(v) ? v : noteSort; }
  function folderManual(id) { return folderSortOf(id) === 'manual'; }
  // 지금 오른쪽 목록(PC·펼친 폴드)이 보이는 폴더: 폴더 id, '폴더 없음' = null, 그 밖(처음 '최근'·휴지통 등) = undefined.
  function paneFolderId() { if (at === OUTSIDE) return null; return folderAt() ?? undefined; }
  // 바꾸면 true. 폴더 표 폴더는 서버 함수(owner만)로, 실패하면 되돌리고 알린다. next null = 작업공간 값을 따름(되돌리기용).
  async function setFolderSort(id, next, {quiet = false} = {}) {
    const f = tableFolder(id);
    if (!f) { if (isNoteSort(next)) setNoteSort(next, {quiet}); return true; }
    if ((f.note_sort ?? null) === next) return true;
    const owner = scope(), was = f.note_sort ?? null;
    const paint = value => { folders = folders.map(x => x.id === f.id ? {...x, note_sort:value} : x); renderList(); };
    paint(next);
    try { await setNoteFolderSort(f.id, next, rt); }
    catch { if (owner === scope()) { paint(was); notify('폴더 정렬을 저장하지 못했어요. 잠시 뒤 다시 해 주세요.'); } return false; }
    if (!quiet) notify(next === 'manual' ? '노트를 끌어서 순서를 바꿀 수 있어요.' : '노트를 수정한 날 순서로 보여요.');
    return true;
  }
  // A row's ⋯ (pressed, right-clicked or long-pressed): in select mode a picked row's menu is for all picked ones (only that row picked = its own menu).
  // b: 그 줄의 ⋯, 또는 ⋯를 그리지 않은 노트 줄(C11)이면 줄 단추 + noteId.
  function rowMenu(b, {noteId = b.dataset.noteRowMore, folderId = b.dataset.nxFolderMore} = {}) {
    if (busy || (selected && (!splitOpen() || editing))) return; // 두 칸에서 노트를 읽을 때도 왼쪽 나무 줄 메뉴가 열린다(고칠 때는 아님)
    const key = noteId ? 'n:' + noteId : 'f:' + folderId;
    if (pick.active && folderId === OUTSIDE) return;
    // PCM3(1개 = 그 줄 메뉴): 고른 것이 이 줄 하나뿐이면 고르기 중에도 그 줄의 메뉴(고르기 막대 [메뉴]와 같은 규칙 — select-bar-model.mjs sbMenuPlan).
    if (pick.active && !(pick.size === 1 && pick.has(key))) { if (!pick.has(key)) { pick.add(key); renderList(); b = host.querySelector(noteId ? `[data-note-row-more="${CSS.escape(noteId)}"], [data-nx-note="${CSS.escape(noteId)}"] [data-note-row]` : `[data-nx-folder-more="${CSS.escape(folderId)}"], [data-nx-folder="${CSS.escape(folderId)}"] [data-nx-open]`) || b; } openMenu(b, null, 'picked'); return; }
    if (noteId) openMenu(b, notes.find(n => n.id === noteId), 'list');
    else openMenu(b, null, 'folder', null, folderId);
  }
  async function toBasket() {
    if (!selected || editing || busy || filesGoing(selected.id)) return;
    if (!await askConfirm(host.querySelector('[data-note-to-basket]') || document.activeElement, {text:'이 노트를 잊지 말기로 돌릴까요?', note:'제목은 삭제되고 본문·첨부·연결은 그대로 남아요.', ok:'돌리기'})) return;
    if (!selected || editing || busy) return;
    const note = selected, run = ++epoch, owner = scope(); lock(true); say('');
    try {
      await moveToBasket(note, rt);
      if (run !== epoch || owner !== scope()) return;
      notes = notes.filter(n => n.id !== note.id); links = links.filter(l => l.note_id !== note.id);
      busy = false; close({force:true, focus:false}); status.textContent = '잊지 말기로 돌렸어요.'; onMovedToBasket(note.id);
    } catch (error) {
      if (run !== epoch || owner !== scope()) return;
      say(/잊지 말기/.test(error?.message || '') ? error.message : '잊지 말기로 돌리지 못했어요. 다시 시도해 주세요.');
    } finally { if (run === epoch && selected) lock(false); else busy = false; }
  }
  // S48-56 [일기로 보내기]: 날짜를 묻고(기본 = 노트를 만든 날) 그날 일기에 글·사진을 더한 뒤 노트는 휴지통(알림의 [되돌리기]). diary-send.js 한 곳.
  async function toDiary(id, anchor) {
    if (!id || editing || busy || filesGoing(id)) return;
    const fromList = !selected, run = ++epoch, owner = scope(); lock(true); report('');
    const current = () => run === epoch && owner === scope() && (fromList ? !selected : selected?.id === id);
    let result;
    try { const {askSendToDiary} = await import('./diary-send.js'); result = await askSendToDiary(anchor?.isConnected ? anchor : document.activeElement, id, {rt, isCurrent:current}); }
    catch { result = {status:'failed'}; }
    finally { busy = false; }
    if (!current()) return;
    if (result.status === 'sent' && result.trash === 'deleted') {
      dropTrashed(id);
      if (fromList) renderList(); else close({force:true});
      return;
    }
    lock(false);
  }
  // NT3: 휴지통에 보낸 노트를 목록에서 뺀다 — 서버가 하위 노트까지 함께 휴지통에 넣으므로(app_notes_trash_cascade) 하위 노트도 함께. [되돌리기]는 함께 되살리고 목록을 다시 읽는다.
  function dropTrashed(id) {
    const gone = new Set(subtreeIds(notes, id)); newsMarks.dropNotes([...gone]);
    notes = notes.filter(n => !gone.has(String(n.id).toLowerCase())); links = links.filter(l => !gone.has(String(l.note_id || '').toLowerCase()));
  }
  // [삭제] from the open note or from a list row: the same confirmation (what goes with it) and the same delete path.
  async function remove(id = selected?.id, {confirmed = false} = {}) {
    if (!id || editing || busy || filesGoing(id)) return;
    // S69-27: 두 칸에서는 노트를 연 채 왼쪽 나무의 다른 노트를 지울 수 있다(그때도 '목록에서 지움').
    const fromList = selected?.id !== id, run = ++epoch, owner = scope(); lock(true); report('');
    const current = () => run === epoch && owner === scope() && window.KPTURouter.current === 'basket' && (fromList ? selected?.id !== id : selected?.id === id);
    let result;
    // NOTE-파일붙이기 (2026-10-22 사용자 결정): deleting a note removes it and its links; its files stay in Drive.
    // NT3: 하위 노트가 있으면 묻는 글에 '하위 노트 N개도 함께'(서버가 함께 휴지통에 넣는다). 글 모양은 휴지통 공용 글(otherDeleteText) 그대로.
    const subnotes = subtreeIds(notes, id).length - 1;
    const confirmWords = subnotes > 0 ? info => otherDeleteText('note', '', {noteKind:info.noteKind, attachments:info.attachments, links:info.places + info.otherLinks, subnotes}) : null;
    // 하위 노트까지 함께 지우는 길은 길마다(⋯ [삭제]·Delete 키) 늘 묻는다 — 한 노트보다 많이 지우므로(NT3 묻는 글).
    if (subnotes > 0) confirmed = false;
    try { result = await deleteNoteOriginal(id, {rt, isCurrent:current, trash:true, confirmed, confirmWords}); }
    catch { result = {status:'unknown', message:'결과를 확인하지 못했어요. [노트 최신화]로 실제 상태를 확인해 주세요.'}; }
    finally { busy = false; }
    if (!current() || result.status === 'stale') return;
    if (['deleted', 'missing'].includes(result.status)) {
      dropTrashed(id);
      loadTrash(); // 나무 맨 아래 '휴지통 N'
      const message = String(result.message || '').replace(/^글을/, '노트를').replace(/^글이/, '노트가').replace(/^글은/, '노트는');
      if (fromList) { renderList(); if (message) status.textContent = message; return; }
      close({force:true}); if (message) status.textContent = message;
      return;
    }
    lock(false);
    if (result.status === 'cancelled') { (fromList ? host.querySelector(`[data-note-row-more="${CSS.escape(id)}"]`) : detail.querySelector('[data-note-more]'))?.focus(); return; }
    report(result.message);
    if (result.status === 'unknown' && !fromList) detail.querySelector('[data-note-reload]').hidden = false;
  }
  async function reload() {
    if (!selected) return;
    const id = selected.id, owner = scope(), run = ++epoch;
    try { await Promise.all([readAgain(owner, () => openIds(id), () => run === epoch), readLinksOf(id)]); // UI-바로반영: 방금 옮기거나 고정한 노트의 쓰기가 들어간 뒤에 읽는다
      if (run !== epoch || owner !== scope()) return;
      renderList();
      if (notes.some(n => n.id === id)) open(id); else close({force:true}); }
    catch { if (run === epoch && owner === scope()) say('노트를 다시 불러오지 못했어요. 다시 시도해 주세요.'); }
  }

  // S71-61 HWP-노트안으로: HWP 편집은 노트 안 화면(위치 줄 '노트 › HWP 편집', 뒤로 = 이 노트 화면). 새 화면·새 저장 길 없이 기존 화면(?view=hwp)을 연다.
  const openHwpView = () => { window.KPTURouter?.go?.('hwp', {source:'delegated'}); };
  // 옛 노트 ⋯ [이 노트를 HWP로](AI 한글 서식 변환으로 넘김)는 2026-12-12 사용자 결정(요청 4189)으로 서식 변환과 함께 지웠다.
  // A menu item acts on the note the menu was openSet for (a list row's note need not be open).
  function menuAction(b, from) {
    // S71-50 NOTE-보드배경색: 빈 판 우클릭 메뉴·보드 보기의 화면 ⋯ 메뉴 [배경색] → 색 칸에서 고른 색.
    if (b.hasAttribute('data-nbb-bg')) { if (view === 'board' && boards.isNamed()) boards.setBg(boards.current(), b.dataset.nbbBg || null); return; }
    if (from.from === 'sort') { if (b.dataset.nxSortSet) setNoteSort(b.dataset.nxSortSet); else if (b.dataset.nlSort && (NOTE_LIST_SORT_KEYS.includes(b.dataset.nlSort) || listPropOf(b.dataset.nlSort))) setListSort(nextSort(listSort(), b.dataset.nlSort, {descFirst:LIST_SORT_DESC_FIRST})); return; }
    if (from.from === 'cols') { if (b.hasAttribute('data-nl-cols-reset')) setListCols([...LIST_COLS_DEFAULT]); return; }
    if (from.from === 'picked') {
      if (b.hasAttribute('data-nx-sel-move')) openMovePicker(from.trigger, pickedItems());
      else if (b.hasAttribute('data-nx-sel-delete')) void deletePicked(from.trigger);
      else if (b.hasAttribute('data-nx-sel-close')) endSelect();
      return;
    }
    if (from.from === 'board') { if (b.hasAttribute('data-nbb-newbox')) newBoxOnBoard(); else if (b.hasAttribute('data-nbb-newnote')) newNoteOnBoard(); else if (b.hasAttribute('data-nbb-export-pdf')) void exportThisBoard('pdf'); else if (b.hasAttribute('data-nbb-export-html')) void exportThisBoard('html'); return; }
    if (from.from === 'head' && b.hasAttribute('data-nx-hwp')) { openHwpView(); return; }
    if (from.from === 'folder' || from.from === 'head') {
      const id = from.from === 'folder' ? from.folderId : at === OUTSIDE ? null : at;
      if (b.hasAttribute('data-nx-lock-open')) pinLock.askNotes();
      else if (b.hasAttribute('data-nx-lock-folder')) { const f = folderById(id); if (f) pinLock.askNotes({folder:{id:f.id, name:f.name, locked:!pinLock.folderLocked(f.id)}}); }
      else if (b.hasAttribute('data-nx-select')) startSelect(from.from === 'folder' ? 'f:' + id : null);
      else if (b.hasAttribute('data-nx-new-note')) newNoteIn(from.from === 'folder' ? from.folderId : folderAt());
      else if (b.hasAttribute('data-nx-enter')) { if (from.from === 'folder' && !wideList.matches && at === null) focusFolder(from.folderId); else enter(from.from === 'folder' ? from.folderId : id); } // 폰 첫 화면 = 돌아올 나무 자리 기억(focusFolder)
      else if (b.hasAttribute('data-nx-new-in')) void newFolder(id);
      else if (b.hasAttribute('data-nx-rename')) void renameFolder(id);
      else if (b.hasAttribute('data-nx-sort-changed')) void setFolderSort(id === OUTSIDE ? null : id, 'changed');
      else if (b.hasAttribute('data-nl-cols-open')) openMenu(from.trigger, null, 'cols');
      else if (b.dataset.nlSort && (NOTE_LIST_SORT_KEYS.includes(b.dataset.nlSort) || listPropOf(b.dataset.nlSort))) setListSort(nextSort(listSort(), b.dataset.nlSort, {descFirst:LIST_SORT_DESC_FIRST}));
      else if (b.hasAttribute('data-nx-move-folder')) openMovePicker(from.trigger, {notes:[], folders:[id]});
      else if (b.hasAttribute('data-nx-delete-folder')) void deleteFolder(id, from.trigger);
      else if (b.hasAttribute('data-nx-open-work')) void openWorkFolder(id);
      return;
    }
    const note = notes.find(n => n.id === from.noteId); if (!note) return;
    if (b.dataset.fileMenu) { const file = noteFile(note, from.fileId); if (file) { if (b.dataset.fileMenu === 'open') openInDrive(file, {onError: fileFail}); else void downloadFile(file, {onError: fileFail}); } return; }
    if (b.hasAttribute('data-note-file-rename')) { const host = detail.querySelector(`[data-note-file="${CSS.escape(from.fileId)}"] [data-fr-host]`); if (host) openRenameEditor(host); }
    else if (b.hasAttribute('data-note-file-insert')) insertAttached(note, from.fileId);
    else if (b.hasAttribute('data-note-file-detach')) void detachFile(note, from.fileId);
    else if (b.hasAttribute('data-note-file-delete')) void deleteFile(note, from.fileId);
    else if (b.hasAttribute('data-nbb-detach')) boards.detach(note.id);
    else if (b.hasAttribute('data-nbb-label')) void boards.relabel(note, from.trigger);
    else if (b.hasAttribute('data-nbb-crop')) void board?.cropCard(note.id, from.trigger);
    else if (b.hasAttribute('data-nbb-autosize')) boards.autosize(note.id);
    else if (b.hasAttribute('data-nbb-attach')) boards.attach([note.id]);
    else if (b.hasAttribute('data-note-copy')) void telegram(note, from.trigger); // UI-눌림느낌: the menu is closed, so the row's ⋯ shows the ✓
    else if (b.hasAttribute('data-note-pin')) marks.pin(note);
    else if (b.hasAttribute('data-note-favorite')) { if (pick.active) endSelect(); marks.favorite(note); } // 해제하면 줄이 사라지므로, 안 보이는 노트를 고른 채 두지 않는다
    else if (b.hasAttribute('data-note-share')) shareNote(note, from.trigger);
    else if (b.hasAttribute('data-nx-goto-folder')) gotoFolder(note);
    else if (b.hasAttribute('data-nx-select')) startSelect('n:' + note.id);
    else if (b.hasAttribute('data-note-folder-move')) openMovePicker(from.trigger, {notes:[note.id], folders:[]});
    else if (b.hasAttribute('data-note-edit')) { const keep = selected?.id === note.id; void (async () => { if (keep || await openReady(note.id, {focus:false})) void startEdit({keep}); })(); }
    else if (b.hasAttribute('data-basket-link-open')) { const id = selected?.id; void manual.open('link', b).then(message => { if (selected?.id === id) say(message || ''); }); }
    else if (b.hasAttribute('data-note-to-basket')) void toBasket();
    else if (b.hasAttribute('data-note-import')) void importLink(note);
    else if (b.hasAttribute('data-note-remind-lines')) void import('./family-remind-menu.js').then(m => m.openRemindLines(from.trigger, {rt, note, kind: note?.metadata?.family_list === true ? 'family' : 'work',
      onDone: () => { if (!editing && selected?.id === note.id) void reload(); }, onFail: text => say(text)})).catch(() => say('메뉴를 열지 못했어요.'));
    else if (b.hasAttribute('data-note-alarm')) void setAlarm(note, from.trigger);
    else if (b.hasAttribute('data-note-form-save')) void saveForm(note, from.trigger);
    else if (b.hasAttribute('data-note-to-diary')) void toDiary(note.id, from.trigger);
    // LIST-DRAG(요청 3658 ⑤, 기준 K1 '그 화면 [삭제]와 같은 길, 되돌리기가 있으면 바로'): 줄 ⋯·우클릭·열린 노트 ⋯ [삭제]도 Delete 키·줄 밀기 [삭제]와
    // 같은 길(ROW_DELETE) — 묻지 않고 휴지통 + '· 되돌리기' 알림(basket-record-delete.js deleteNoteToTrash). 전에는 확인 창을 띄우고 되돌리기가 없었다.
    else if (b.hasAttribute('data-note-delete')) void remove(note.id, ROW_DELETE);
  }
  ftBindTreeArrows(); // LIB-나무접기 ③: PC 나무 ←/→
  // NOTE-달력보기: 사업 관리 달력처럼 칸 전체가 '그날 고르기'(숫자·수·빈 곳 어디든). 숫자 단추는 아래 단추 길이 받는다.
  host.addEventListener('click', e => {
    if (view !== 'calendar' || busy || e.target.closest('button')) return;
    const cell = e.target.closest('[data-nt-cal-cell]'); if (!cell || !host.contains(cell)) return;
    closeMenu(); calDay = cell.dataset.ntCalCell; renderList();
  });
  // NTP-달력2: 칸 안 제목을 다른 날 칸에 놓으면 그 노트의 기준 날짜가 바뀐다(기준이 속성이면 그 속성 값, 아니면 노트 날짜 — 둘 다 읽은 판 조건 저장). 실패하면 그대로 두고 한 줄.
  let calDropBusy = false;
  mountCalendarDrag(host, {
    enabled:() => view === 'calendar' && !busy && !calDropBusy && window.matchMedia(PROP_CELL_QUERY).matches,
    titleOf:id => { const n = notes.find(x => x.id === id); return n ? (pinLock.noteHidden(n) ? '잠김' : lineTitle(n)) : ''; },
    onDrop: async (id, day) => {
      const note = notes.find(x => x.id === id); if (!note || calDropBusy || isRecordLineNote(note) || pinLock.noteHidden(note)) return;
      const key = calKeyNow(); calDropBusy = true;
      try {
        const saved = key ? await saveNoteProps(id, {props:{...(note.props || {}), [key]:day}, version:note.updated_at}, rt) : await saveNoteDay(id, {day, version:note.updated_at}, rt);
        notes = notes.map(n => n.id === id ? mergeNote(n, saved) : n);
        if (selected?.id === id) { selected = mergeNote(selected, saved); paintMeta(); }
        calDay = day; renderList();
        showToast(key ? '날짜를 바꿨어요.' : '노트 날짜를 바꿨어요.');
      } catch (error) { showToast(error?.message || '날짜를 바꾸지 못했어요.'); renderList(); }
      finally { calDropBusy = false; }
    },
  });
  // V91-NM1(이슈 3788, 2026-12-08 사용자 "이 ... 은 거의 쓰질 않아 아예 없애줘" / "이렇게 빈칸에서 우클릭하면 다 나와"): 노트 화면 머리 ⋯ 단추는 없다
  // (숨김이 아니라 없음). 그 메뉴(빈 곳 메뉴 = from 'head', 고르기 중이면 'picked')는 목록 빈 곳에서 연다 — 기준표 C2·C5:
  // PC 우클릭·Shift+F10·메뉴 키 = 누른 자리에, 폰·손가락 = 빈 곳을 꾹(BLANK_HOLD_MS, 움직이지 않고) 누른 뒤 손을 뗄 때(짧은 진동, 뗄 때 따라오는 누름은 삼킴).
  // 줄·단추·입력칸·노트 읽기·보드 판(제 빈 곳 메뉴가 따로 있음)·메뉴 안은 빈 곳이 아니다. 목록이 짧아 그 아래가 노트 화면 바깥(화면 바탕)이어도
  // 목록 칸과 같은 열이고 목록 위끝보다 아래면 빈 곳이다(파일 놓기 bindNoteFileDrop과 같은 판정). 메뉴 기준은 누른 자리의 점(menuAt) — 공용 pinAt.
  const BLANK_HOLD_MS = 500, BLANK_MOVE_PX = 10;
  const BLANK_SKIP = 'button,a[href],input,textarea,select,label,summary,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"],[role="button"],[role="treeitem"],[data-reorder-id],.ft-row,[data-note-row],#noteDocMenu,[data-nx-select-bar],[data-note-detail],[data-note-board],[data-nbb],[data-nbb-side],[data-ctx-trash],[role="dialog"],.modal';
  const menuAt = document.createElement('span');
  menuAt.className = 'nx-menu-at'; menuAt.dataset.nxMenuAt = ''; menuAt.setAttribute('aria-hidden', 'true'); menuAt.setAttribute('aria-controls', 'noteDocMenu');
  host.append(menuAt);
  // 제 ⋯가 하나 있는 가장 작은 덩이(카드)는 빈 곳이 아니다(공용 우클릭 context-menu.js와 같은 뜻). 목록 칸 자체는 카드가 아니다.
  const BLANK_LISTS = '#noteRows,[data-nx-body],.nx-pane,[data-nx-tree],.nx-recent,[data-nx-here],[data-nnm],[data-nx-trash],.note-list-head,[role="group"]';
  const cardAt = t => {
    for (let n = t; n && n !== list && list.contains(n); n = n.parentElement) {
      if (n.matches(BLANK_LISTS)) return false;
      const k = n.querySelectorAll('[aria-haspopup="true"],[aria-haspopup="menu"]').length;
      if (k) return k === 1;
    }
    return false;
  };
  const blankMenuOk = () => !busy && (!selected || splitOpen()) && host.isConnected && !host.hidden && !!host.offsetParent && !list.hidden;
  function blankAt(e) {
    const t = e.target instanceof Element ? e.target : null;
    if (!t || !blankMenuOk()) return false;
    const sel = window.getSelection?.(); if (sel && !sel.isCollapsed && sel.toString().trim()) return false;
    if (host.contains(t)) return list.contains(t) && !t.closest(BLANK_SKIP) && !cardAt(t);
    if (!t.contains(host) || !e.clientX && !e.clientY) return false;
    const r = list.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top;
  }
  function openBlankMenu(x, y) {
    if (!blankMenuOk()) return;
    closeMenu();
    menuAt.style.left = `${Math.round(x)}px`; menuAt.style.top = `${Math.round(y)}px`;
    window.KPTUContextMenu?.pinAt?.(menuAt, x, y);
    openMenu(menuAt, null, pick.active ? 'picked' : 'head');
  }
  let blankHold = null, blankSwallow = 0;
  const onBlankContext = e => {
    if (e.defaultPrevented || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target instanceof Element ? e.target : null;
    // 자판(Shift+F10·메뉴 키): 초점이 목록 안의 줄·입력칸이 아닌 곳(보기 탭 등)이면 그 칸 아래에 같은 메뉴.
    const keyboard = e.button !== 2 && e.pointerType !== 'touch'; // 자판 메뉴는 button -1(또는 0), 점은 초점 칸 자리
    if (keyboard) {
      if (!t || !list.contains(t) || !blankMenuOk() || t.closest('[data-reorder-id],.ft-row,[data-note-row],#noteDocMenu,[data-note-detail],[data-note-board],[data-nbb],[data-nbb-side],input,textarea,select,[contenteditable="true"]')) return;
      e.preventDefault();
      const r = t.getBoundingClientRect(); openBlankMenu(r.left + Math.min(r.width / 2, 24), r.bottom);
      return;
    }
    // '폴더 없음' 줄(PC 나무 — 이 줄은 ⋯가 없다) 우클릭 = 폰 그 줄 ⋯와 같은 메뉴([이 폴더로 들어가기][새 노트], 기준표 C1). 빈 곳 메뉴가 아니다.
    const outside = t && list.contains(t) && e.pointerType !== 'touch' ? t.closest('[data-nx-outside]') : null;
    if (outside && !outside.querySelector('[data-nx-folder-more]') && blankMenuOk()) {
      e.preventDefault(); closeMenu();
      window.KPTUContextMenu?.pinAt?.(outside, e.clientX, e.clientY);
      openMenu(outside, null, pick.active ? 'picked' : 'folder', null, OUTSIDE);
      return;
    }
    if (!blankAt(e)) return;
    e.preventDefault();
    // 손가락 꾹 누르기가 부르는 contextmenu(안드로이드)는 브라우저 메뉴만 막고, 메뉴는 손을 뗄 때 연다(아래).
    if (blankHold || e.pointerType === 'touch') { if (blankHold) blankHold.ctx = true; return; }
    openBlankMenu(e.clientX, e.clientY);
  };
  // 줄·보드·휴지통의 제 우클릭 처리(안쪽 칸, 먼저 돈다)가 받지 않은 것만. 공용 context-menu.js(문서)보다 먼저 본다 — 그쪽은 목록 빈 곳에서
  // 옆 칸의 ⋯(두 칸에서 연 노트 ⋯·보드 칩 ⋯)를 누를 수 있어서. 카드(제 ⋯ 하나)는 위 cardAt이 빼므로 카드 우클릭은 공용 길 그대로.
  host.addEventListener('contextmenu', onBlankContext);
  // 목록 아래 화면 바탕(노트 화면 바깥 칸) — 같은 까닭으로 문서 잡기 단계에서 먼저.
  document.addEventListener('contextmenu', e => { if (e.target instanceof Element && !host.contains(e.target) && e.target.contains(host)) onBlankContext(e); }, true);
  document.addEventListener('pointerdown', e => {
    if (blankHold) { clearTimeout(blankHold.timer); blankHold = null; }
    if (e.pointerType !== 'touch' || !e.isPrimary || !blankAt(e)) return;
    const h = {id:e.pointerId, x:e.clientX, y:e.clientY, held:false, ctx:false};
    h.timer = setTimeout(() => { if (blankHold !== h) return; h.held = true; try { navigator.vibrate?.(10); } catch { /* 진동 없음 */ } }, BLANK_HOLD_MS);
    blankHold = h;
  }, true);
  const blankEnd = e => {
    const h = blankHold; if (!h || e.pointerId !== h.id) return;
    if (e.type === 'pointermove' && Math.hypot(e.clientX - h.x, e.clientY - h.y) < BLANK_MOVE_PX) return;
    clearTimeout(h.timer); blankHold = null;
    // 브라우저가 꾹 누르기를 가로채 pointercancel을 내면(실기기: contextmenu 뒤 취소) 그 contextmenu를 받은 때만 연다 — 굴리기 시작의 취소는 열지 않는다.
    if (!h.held || !(e.type === 'pointerup' || (e.type === 'pointercancel' && h.ctx))) return;
    blankSwallow = Date.now() + 450;
    openBlankMenu(h.x, h.y + 4);
  };
  for (const type of ['pointermove', 'pointerup', 'pointercancel']) document.addEventListener(type, blankEnd, true);
  document.addEventListener('click', e => { if (Date.now() < blankSwallow) { blankSwallow = 0; e.preventDefault(); e.stopPropagation(); } }, true);
  host.addEventListener('click', e => {
    const line = e.target.closest('[data-note-file] .file-line-main'); if (line && host.contains(line)) { closeMenu(); pressNoteFile(line); return; }
    // NOTE-사진만보기: 바로 보이는 사진을 누르면 공용 크게 보기(같은 노트 사진끼리 넘기기).
    const shot = e.target.closest('[data-note-photo-open]');
    if (shot && host.contains(shot) && selected) {
      closeMenu(); if (e.target.closest('[data-img-retry]')) return; // ↻(다시 받기)는 그 칸 몫
      const list = photoOnlyFiles(selected), file = list.find(f => f.drive_file_id === shot.dataset.notePhotoOpen);
      if (file) openPhotoView({row:selected, file, files:list, trigger:shot});
      return;
    }
    const b = e.target.closest('button'); if (!b || b.disabled || !host.contains(b)) return;
    if (b.closest('#noteDocMenu')) {
      // 폴더 ⋯ [색 고르기…]: 메뉴를 닫지 않고 같은 자리에 동그라미 8개 + [기본]을 보인다. 하나 고르면 바로 저장하고 닫는다.
      if (b.hasAttribute('data-nx-color') && menu?.from === 'folder') { showColorChoice(); return; }
      // NTP 폴더 ⋯ [속성 칸…]: 메뉴 겹의 뒤로가기가 끝난 뒤 칸 세트 창을 연다(창이 그 뒤로가기에 닫히지 않게).
      if (b.hasAttribute('data-nx-wardrobe') && menu?.from === 'folder') { const from = closeMenu({focus:true}); if (from?.folderId) void toLifeWardrobe(from.folderId); return; }
      if (b.hasAttribute('data-nx-props') && menu?.from === 'folder') { const from = closeMenu(); if (from?.folderId) void Promise.resolve(from.released).then(() => openFolderProps(from.folderId, from.trigger)); return; }
      if (b.hasAttribute('data-nx-report-kind') && menu?.noteId) { showReportKindChoice(); return; }
      if (b.dataset.nxReportKindSet && menu?.noteId) { const note = notes.find(n => n.id === menu.noteId), kind = b.dataset.nxReportKindSet, from = closeMenu({focus:true}); if (note) void Promise.resolve(from?.released).then(() => { if (!busy) void applyReportKind(note, kind); }); return; }
      // S71-50 NOTE-보드배경색: [배경색]은 폴더 [색 고르기…]처럼 메뉴를 닫지 않고 같은 자리에 색 칸(기본 + 여덟 가지)을 보인다. 하나 고르면 바로 저장하고 닫는다.
      if (b.hasAttribute('data-nbb-bg-open') && (menu?.from === 'board' || menu?.from === 'head') && view === 'board' && boards.isNamed()) { showBgChoice(); return; }
      // NTP-표: 속성 칸 켜기·끄기(메뉴는 열린 채, 폴더마다 서버 table_view.cols).
      if (b.dataset.nlPropToggle && menu?.from === 'cols') {
        const id = b.dataset.nlPropToggle, fid = listFolderNow();
        if (fid) void saveListTable({cols:toggleTableCol(fid, folders, listTable(), id)});
        const el = menuEl(); el.innerHTML = menuButtonsHtml(menuItems(null, 'cols'));
        el.querySelector(`[data-nl-prop-toggle="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
        return;
      }
      // NTP-표: [폴더 ▾]에서 폴더 고르기(이번 접속만). 메뉴를 닫고 그 폴더 노트·속성 칸으로 다시 그린다.
      // NTP-표 ③-나 거르기: 속성 고르기 → 그 속성 값 메뉴(같은 자리에서 다시 연다 — 메뉴 겹의 뒤로가기가 끝난 뒤).
      if (b.dataset.ntFilterProp && menu?.from === 'filteradd') {
        const id = b.dataset.ntFilterProp, from = closeMenu();
        void Promise.resolve(from?.released).then(() => { if (busy || !from?.trigger?.isConnected) return; filterProp = id; openMenu(from.trigger, null, 'filterval'); });
        return;
      }
      if (b.hasAttribute('data-nt-filter-clear-all') && menu?.from === 'filteradd') { closeMenu({focus:true}); void saveListTable({filters:null}); return; }
      if (menu?.from === 'filterval' && filterProp) {
        const id = filterProp, cur = listFilters(), mine = cur.filter(f => f.id === id), put = next => { const all = setPropFilters(cur, id, next); void saveListTable({filters:all.length ? all : null}); };
        if (b.dataset.ntFvOpt || b.hasAttribute('data-nt-fv-notdone')) { // 체크 줄: 메뉴는 열린 채 다시 그린다
          const picked = new Set(mine.find(f => f.op === 'in')?.v || []), notdone = mine.some(f => f.op === 'notdone');
          if (b.dataset.ntFvOpt) { if (picked.has(b.dataset.ntFvOpt)) picked.delete(b.dataset.ntFvOpt); else picked.add(b.dataset.ntFvOpt); }
          const nd = b.hasAttribute('data-nt-fv-notdone') ? !notdone : notdone;
          put([...(picked.size ? [{id, op:'in', v:[...picked]}] : []), ...(nd ? [{id, op:'notdone'}] : [])]);
          const el = menuEl(), key = b.dataset.ntFvOpt ? `[data-nt-fv-opt="${CSS.escape(b.dataset.ntFvOpt)}"]` : '[data-nt-fv-notdone]';
          el.innerHTML = menuButtonsHtml(menuItems(null, 'filterval')); el.querySelector(key)?.focus({preventScroll:true});
          return;
        }
        if (b.dataset.ntFvOp) { const op = b.dataset.ntFvOp; closeMenu({focus:true}); put(mine.some(f => f.op === op) ? [] : [{id, op}]); return; }
        if (b.dataset.ntFvAsk) { // 숫자 이상·이하, 글 포함: 메뉴 겹이 닫힌 뒤 작은 입력 창 — 확인이면 그 속성 조건을 그 하나로
          const op = b.dataset.ntFvAsk, p = filterProps().find(x => x.id === id), cur0 = mine.find(f => f.op === op), from = closeMenu({focus:true});
          void Promise.resolve(from?.released).then(async () => {
            const anchor = from?.trigger?.isConnected ? from.trigger : host.querySelector('[data-nt-filter-add], [data-nl-ph-filter]');
            const raw = await askText(anchor, {text:`${p?.name || ''} ${op === 'gte' ? '이상' : op === 'lte' ? '이하' : '포함'}`, value:cur0 ? String(cur0.v) : '', max:op === 'has' ? FILTER_TEXT_MAX : 30, placeholder:op === 'has' ? '찾을 글' : '숫자'});
            if (raw === null || raw === undefined || busy) return;
            const text = String(raw).trim(); if (!text) return;
            const v = op === 'has' ? text : Number(text.replace(/,/g, ''));
            if (op !== 'has' && !Number.isFinite(v)) { showToast('숫자로 써 주세요.'); return; }
            put([{id, op, v}]);
          });
          return;
        }
        if (b.hasAttribute('data-nt-fv-clear')) { closeMenu({focus:true}); put([]); return; }
      }
      // NTP-달력: 기준 날짜 고르기 — 폴더 표 설정(cal_key, 서버). 메뉴를 닫고 그 기준으로 다시 그린다.
      if (b.dataset.ntCalKeySet !== undefined && menu?.from === 'calkey') {
        const next = b.dataset.ntCalKeySet || null; closeMenu();
        if (listFolderNow()) void saveListTable({cal_key:next});
        host.querySelector('[data-nt-cal-key]')?.focus({preventScroll:true});
        return;
      }
      // NFD1: [폴더 ▾] 나무 꺾쇠 = 펼치기·접기만(목록은 열린 채, 그 자리 — ftKeepPlace가 스크롤·초점을 지킨다).
      if (b.dataset.nlFolderTwist !== undefined && menu?.from === 'listfolder') {
        const id = b.dataset.nlFolderTwist, el = menuEl(); menu.open = pickTreeTwist(menu.open, id);
        ftKeepPlace(el, () => { el.innerHTML = listFolderMenuHtml(menu.open); });
        menu.place();
        if (!el.contains(document.activeElement)) el.querySelector(`[data-nl-folder-twist="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
        return;
      }
      if (b.dataset.nlFolderSet !== undefined && menu?.from === 'listfolder') {
        const next = b.dataset.nlFolderSet || null; closeMenu();
        listFolder = next && folderById(next) ? next : null; closeCellPop(); renderList();
        host.querySelector('[data-nt-folder]:not([hidden]), [data-nl-ph-folder]:not([hidden])')?.focus({preventScroll:true});
        return;
      }
      if (b.dataset.nlColToggle && menu?.from === 'cols') {
        const key = b.dataset.nlColToggle, on = listCols();
        if (NOTE_COLS.includes(key)) setListCols(on.includes(key) ? on.filter(k => k !== key) : [...on, key]);
        const el = menuEl(); el.innerHTML = menuButtonsHtml(menuItems(null, 'cols'));
        el.querySelector(`[data-nl-col-toggle="${key}"]`)?.focus({preventScroll:true});
        return;
      }
      const picked = colorFromButton(b);
      // 메뉴 겹의 뒤로가기가 도착한 뒤 항목을 실행한다(항목이 연 확인창·창이 그 뒤로가기에 닫히지 않게).
      if (picked !== undefined) { const from = closeMenu({focus:true}); if (from?.folderId) void Promise.resolve(from.released).then(() => { if (!busy) void applyFolderColor(from.folderId, picked); }); return; }
      const from = closeMenu({focus:true}); if (from) void Promise.resolve(from.released).then(() => { if (!busy) menuAction(b, from); }); return;
    }
    if (b.hasAttribute('data-note-more')) { if (!busy && selected && !editing) openMenu(b, selected, 'detail'); return; }
    if (b.hasAttribute('data-note-file-more')) { if (!busy && selected) openMenu(b, selected, 'file', b.dataset.noteFileMore); return; }
    if (b.hasAttribute('data-nl-ph-sort')) { if (!busy && !selected) openMenu(b, null, 'sort'); return; }
    if (b.hasAttribute('data-nl-ph-cols')) { if (!busy && !selected) openMenu(b, null, 'cols'); return; }
    if (b.hasAttribute('data-nl-cols-menu')) { if (!busy && !selected) openMenu(b, null, 'cols'); return; }
    if (b.hasAttribute('data-nt-folder') || b.hasAttribute('data-nl-ph-folder')) { if (!busy) openMenu(b, null, 'listfolder'); return; }
    if (b.hasAttribute('data-nt-cal-key')) { if (!busy) openMenu(b, null, 'calkey'); return; }
    if (b.hasAttribute('data-nt-filter-add') || b.hasAttribute('data-nl-ph-filter')) { if (!busy) openMenu(b, null, 'filteradd'); return; }
    if (b.dataset.ntFilter) { if (!busy) { filterProp = b.dataset.ntFilter; openMenu(b, null, 'filterval'); } return; }
    if (b.hasAttribute('data-note-row-more') || b.hasAttribute('data-nx-folder-more')) { rowMenu(b); return; }
    if (b.hasAttribute('data-nnm-more')) return; // '저장한 글' 칸 줄 ⋯는 note-news-marks.js가 이미 메뉴를 열었다
    closeMenu();
    if (busy) return;
    // 두 칸에서 노트를 연 채 보기를 바꾸면 노트를 먼저 닫는다(고치던 글이 있으면 묻는다).
    if (b.hasAttribute('data-note-view')) { const next = b.dataset.noteView; if (selected && next !== view) void askClose(b).then(ok => { if (ok) setView(next); }); else setView(next); return; }
    if (b.hasAttribute('data-nb-remove')) { if (!pick.active) boards.detach(b.dataset.nbRemove); return; }
    if (b.hasAttribute('data-note-row')) { if (!b.closest('[data-nx-tree]') && modPick('n:' + b.dataset.noteRow, e)) return; if (pick.active) togglePick('n:' + b.dataset.noteRow); else void switchNote(b.dataset.noteRow, b); }
    else if (b.hasAttribute('data-nx-sub-tog')) { const id = b.dataset.nxSubTog, set = b.dataset.nxSubIn === 'pane' ? paneOpen : openSet; if (set.has(id)) set.delete(id); else set.add(id); renderList(); host.querySelector(`[data-nx-sub-tog="${CSS.escape(id)}"][data-nx-sub-in="${b.dataset.nxSubIn}"]`)?.focus({preventScroll:true}); }
    else if (b.hasAttribute('data-nx-tog')) { const id = b.dataset.nxTog, set = query ? findShut : openSet; if (set.has(id)) set.delete(id); else set.add(id); renderList(); host.querySelector(`[data-nx-tog="${CSS.escape(id)}"]`)?.focus({preventScroll:true}); }
    // S69-38 UI-탐색기나무누르기(사용자 11/24 '상위폴더를 눌러도 오른쪽에 내용이 보이게 / 모든곳 공통 노트 자료 파일'): PC·폴드 왼쪽 나무 폴더 이름 누르기 =
    // 오른쪽을 그 폴더(하위 폴더 줄 → 그 폴더 노트)로, 접혀 있으면 펼침 — 공용 부품 ftExplorePress(자료실·[파일]·사진 나무와 같은 부품). 아이콘([data-nx-tog])은 펼치기·접기만.
    else if (b.hasAttribute('data-nx-open') && b.closest('#noteRows') && folderById(b.dataset.nxOpen) && modPick('f:' + b.dataset.nxOpen, e)) { /* S2·S3: 목록 칸 폴더 줄도 Ctrl·Shift+클릭 = 고르기 */ }
    else if (b.hasAttribute('data-nx-open')) {
      const id = b.dataset.nxOpen, treeRow = wideList.matches && !pick.active && !!b.closest('[data-nx-tree] .ft-row.ft-has-tog');
      const inTree = wideList.matches && !pick.active && !!b.closest('[data-nx-tree]');
      // 찾는 중 왼쪽 나무의 폴더 이름 = 오른쪽을 그 폴더의 맞는 노트만으로(다시 누르면 전부). 지금 자리(at)·이동 기록은 그대로.
      const narrow = () => { if (e.detail > 1) return; findAt = findAt === id ? null : id; renderList(); host.querySelector(`[data-nx-tree] [data-nx-open="${CSS.escape(id)}"]`)?.focus({preventScroll:true}); };
      const go = () => { if (query && inTree) narrow(); else if (treeRow) ftExplorePress(b, () => pressEnter(id, {openSelf:false})); else pressFolder(id, e); };
      // 두 칸에서 노트를 읽는 중 다른 칸으로 가면 노트를 먼저 닫는다(고치던 글이 있으면 묻는다).
      if (splitOpen()) { void askClose(b).then(ok => { if (ok) go(); }); return; }
      go();
    } // '최근'·'폴더 없음'·선택 모드 줄은 나무 줄이 아니라 지금처럼
    // 위치 줄 맨 앞 '노트'(폰 '그 폴더만' 상자 안)는 [‹]와 같이 펼친 자리 그대로 나무로(S51-24).
    else if (b.hasAttribute('data-nx-at')) { const id = b.dataset.nxAt || null; if (id === null && !wideList.matches && at !== null) up(); else enter(id); }
    else if (b.hasAttribute('data-nx-back')) up();
    else if (b.hasAttribute('data-nx-more')) { moreSet.add(b.dataset.nxMore || OUTSIDE); renderList(); }
    else if (b.hasAttribute('data-nx-rgroup')) { // NTK1 종류 묶음 접기·펴기(이번 접속 메모리). 다시 그린 뒤에도 초점은 그 머리 줄.
      const fid = b.dataset.nxRgroupIn, g = b.dataset.nxRgroup, set = new Set(rgClosedOf(fid));
      if (set.has(g)) set.delete(g); else set.add(g);
      rgClosed.set(fid, set); renderList();
      host.querySelector(`[data-nx-rgroup="${CSS.escape(g)}"][data-nx-rgroup-in="${CSS.escape(fid)}"]`)?.focus({preventScroll:true});
    }
    else if (b.hasAttribute('data-nx-recent-more')) { home.toggleMore(); renderList(); }
    // 폰 머리 줄 [즐겨찾기 | 최근]: 다른 칸이면 그 칸으로(접혀 있었으면 펼침), 지금 칸이면 접기·펼치기.
    else if (b.dataset.nlPhHome) {
      const id = b.dataset.nlPhHome; home.press(id); renderList();
      window.KPTURouter?.setPlace?.('basket', {folder:placeNow()}); // 상자만 바뀐다(뒤로가기 걸음 아님)
      host.querySelector(`[data-nl-ph-home="${id}"]`)?.focus({preventScroll:true});
    }
    else if (b.hasAttribute('data-nx-new-top')) void newFolder(null);
    else if (b.hasAttribute('data-nx-sel-move')) openMovePicker(b, pickedItems());
    else if (b.hasAttribute('data-nx-sel-delete')) void deletePicked(b);
    else if (b.hasAttribute('data-nx-sel-all')) selectAll();
    else if (b.hasAttribute('data-nx-sel-close')) endSelect();
    else if (b.hasAttribute('data-note-retry')) void refresh();
    else if (b.hasAttribute('data-note-body-retry')) void retryBody();
    else if (b.hasAttribute('data-note-cancel')) void finishEdit({anchor:b});
    else if (b.hasAttribute('data-note-save')) void save();
    else if (b.hasAttribute('data-note-big-write')) openBigWriter();
    else if (b.hasAttribute('data-note-telegram')) void telegram(selected, b);
    else if (b.hasAttribute('data-note-memo')) memoPanel.open(b);
    else if (b.hasAttribute('data-note-add-record')) void addRecord();
    else if (b.hasAttribute('data-note-back')) void (editing ? finishEdit({anchor:b}) : linkedNote() ? askUp(b) : askClose(b)); // UI-화면정리 C: 폰 노트 읽기·수정의 '‹ 노트'(정리함 상세의 '‹ 정리함'과 같은 모양)
    else if (b.hasAttribute('data-note-reload')) void reload();
    else if (b.hasAttribute('data-tag-add')) (editing ? editPick : readPick)?.toggle();
    else if (b.hasAttribute('data-tag-rename')) void askRenameTag(b.dataset.tagRename, b);
    else if (b.hasAttribute('data-tag-remove')) { const key = b.dataset.tagRemove; void changeTags({remove:key}).then(r => { if (!r.ok && r.message) say(r.message); (detail.querySelector(editing ? '[data-note-edit-tag-chips] [data-tag-add]' : '[data-note-meta-tags] [data-tag-add]'))?.focus({preventScroll:true}); }); }
    else if (b.hasAttribute('data-nt-tag')) { const key = b.dataset.ntTag; tagSel = tagSel.includes(key) ? tagSel.filter(k => k !== key) : [...tagSel, key]; tagTouched = true; renderList(); }
    else if (b.hasAttribute('data-nt-clear')) { tagSel = []; tagTouched = true; renderList(); }
    else if (b.hasAttribute('data-memo-group')) { memoGroup = b.dataset.memoGroup || ''; renderList(); host.querySelector(`[data-memo-group="${CSS.escape(memoGroup)}"]`)?.focus({preventScroll:true}); }
    else if (b.hasAttribute('data-hl-group')) { hlGroup = b.dataset.hlGroup || ''; renderList(); host.querySelector(`[data-hl-group="${CSS.escape(hlGroup)}"]`)?.focus({preventScroll:true}); }
    else if (b.hasAttribute('data-memo-open')) openMemoLine(b.dataset.memoOpen);
    else if (b.hasAttribute('data-nt-pub')) { pubOnly = !pubOnly; renderList(); host.querySelector('[data-nt-pub]')?.focus({preventScroll:true}); }
    else if (b.hasAttribute('data-note-share-chip') && selected) shareNote(selected, b);
    else if (b.hasAttribute('data-note-alarm-open') && selected) void setAlarm(selected, b);
    else if (b.hasAttribute('data-nt-cal-nav')) { const next = navMonth(calMonth, b.dataset.ntCalNav); calMonth = next.month; calDay = next.day; renderList(); }
    else if (b.hasAttribute('data-nt-cal-day')) { calDay = b.dataset.ntCalDay; renderList(); }
    else if (b.hasAttribute('data-note-tag')) { const key = b.dataset.noteTag; void askClose(b).then(ok => { if (!ok) return; tagSel = [key]; tagTouched = true; if (view === 'tag') renderList(); else setView('tag'); }); }
  });
  // 폴더 줄: 선택 모드면 고르기. 폰은 그 자리 펼치기·접기. PC·폴드 왼쪽 나무의 폴더 줄은 ftExplorePress가 먼저 맡는다(S69-38 UI-탐색기나무누르기).
  // 여기 오는 PC·폴드 줄은 오른쪽 칸 하위 폴더 줄(그 자리 펼치기 — S69-68)·'최근'(오른쪽에 최근 노트)·'폴더 없음'·선택 모드 줄이다.
  function pressFolder(id, e) {
    if (isPaneAt(id)) { if (!pick.active) enter(id); return; } // 'News에서' 두 줄·휴지통: 그 칸(폰은 '그 폴더만'처럼 한 겹)
    // FOLDER-나무새기준 ③: 폰 나무(첫 화면·그 폴더만 보기 모두)는 화면을 바꾸지 않고 그 자리에서 펼치기·접기(줄 어디를 눌러도). 그 폴더만 보기는 ⋯ [이 폴더로 들어가기].
    // UI-폴더이름펼치기(사용자 11/24 18:09): 빈 폴더도 그 자리에서 펼친다(안에 '빈 폴더' 한 줄). 들어가기는 ⋯ 첫 줄 [이 폴더로 들어가기]만
    //  (전의 OPS-빠진일2차 1 '하위 없는 폴더 = 한 번에 열기'는 없앴다).
    if (home.is(id)) { enter(id); return; }
    if (!wideList.matches && !(pick.active && id !== OUTSIDE)) { if (openSet.has(id)) openSet.delete(id); else openSet.add(id); renderList(); return; }
    // S69-68 UI-오른쪽목록펼치기(사용자 11/24 20:09, 전의 S69-38 '오른쪽 하위 폴더 줄 = 들어가기'를 대신함): PC·폴드 오른쪽 칸의 폴더 줄 = 그 자리 펼치기·접기만
    // (왼쪽 나무는 그대로). 들어가기는 왼쪽 나무 누르기·⋯ 첫 줄 [이 폴더로 들어가기].
    if (wideList.matches && !pick.active && folderById(id)) {
      if (paneOpen.has(id)) paneOpen.delete(id); else paneOpen.add(id);
      renderList(); host.querySelector(`#noteRows [data-nx-open="${CSS.escape(id)}"]`)?.focus({preventScroll:true}); return;
    }
    if (id === OUTSIDE) { enter(OUTSIDE); return; }
    if (pick.active) { togglePick('f:' + id); }
  }
  // 그 폴더 열기(PC·폴드 나무 이름 누르기 ftExplorePress): 같은 길(PC·폴드 = 들어가기, 폰 첫 화면 = 돌아올 자리를 기억하고 그 폴더만, 폰 그 폴더만 안 = 그 안으로).
  function pressEnter(id, opts = {}) {
    if (!id || !folderById(id)) return;
    if (wideList.matches) enter(id, opts); else if (at === null) focusFolder(id); else enter(id);
  }
  // 들어가기(10:34 ②): 그 폴더만 보이고 위에 '이름 · 장수'(2단 이상이면 위치 줄도). 폴더 위쪽은 왼쪽 나무에서 열어 둔다.
  // NAV-PC뒤로직전: on PC·the unfolded Fold (folder tree | notes) a folder the person entered is a back step of its own (router pick):
  // ‹ = the folder before, then '최근' (the first screen, kept as one step), then the screen before. picked:false for the folder
  // entered by itself (a reload's ?folder=). The phone keeps its own folder layer (syncFolderLayer).
  function enter(id, {focus = true, picked = true, openSelf = true} = {}) {
    // NOTE-밑줄탭: 옛 '밑줄' 자리(주소 ?folder=news-hl·뒤로 가기 기록)로 오는 길은 [밑줄] 보기로 연다.
    if (id === NEWS_HL) { if (splitOpen() && !close({focus:false})) return; setView('highlight'); return; }
    // S69-27: 두 칸에서 노트를 연 채 다른 칸('최근'·폴더 들어가기·휴지통 등)으로 가면 노트를 먼저 닫는다(오른쪽 칸 하나에 하나만).
    if (splitOpen() && !close({focus:false})) return;
    const from = placeNow();
    if (home.is(id)) home.pick(id);
    at = id === OUTSIDE || isPaneAt(id) ? id : id && folderById(id) ? id : null;
    // TREE-탐색기꺾쇠(T10): 나무 이름 누르기(openSelf:false)로 들어간 폴더 자신은 펼치지 않는다(위 폴더들만 — 펼치기는 꺾쇠·두 번 누르기·→).
    for (const f of at && at !== OUTSIDE ? folderPath(folders, at) : []) if (openSelf || f.id !== at) openSet.add(f.id);
    renderList();
    // NAV-새로고침제자리: the folder entered is written to the address (?folder=, no entry of its own) after the list is drawn, so on a
    // phone it lands on the folder screen's own layer entry and Back to the folder list leaves it out. A reload enters it again.
    const to = placeNow();
    window.KPTURouter?.setPlace?.('basket', {folder:to});
    if (picked && wideList.matches && from !== to) window.KPTURouter?.pick?.record?.('basket', to === null ? {} : {folder:to}, {fromNone:from === null});
    if (focus) (at !== null ? host.querySelector('#noteRows [data-note-row], #noteRows [data-nx-open]') || host.querySelector('[data-nx-back]') : host.querySelector('#noteRows [data-nx-open]'))?.focus({preventScroll:true});
    if (!wideList.matches) window.scrollTo({top:0, behavior:'instant'});
  }
  // 지금 자리를 주소에 적는 이름: 들어간 폴더, 첫 화면이면 처음 값과 다르게 고른 칸(recent·favorite), 아니면 null.
  const placeNow = () => at ?? home.place();
  // ‹ › over an entered folder enters it again; a folder no longer there (deleted) shows the first screen (the list only).
  window.KPTURouter?.pick?.on?.('basket', ({folder = null} = {}) => {
    if (!wideList.matches || selected || !loaded || view !== 'folder') return true;
    const id = folder === OUTSIDE || isPaneAt(folder) || home.is(folder) || (folder && folderById(folder)) ? folder : null;
    if (id !== placeNow()) { if (id === null) home.pick(null); enter(id, {focus:false, picked:false}); }
    return true;
  });
  // 폰 '그 폴더만' 보기 → 나무(FOLDER-나무새기준 ④): [‹]·뒤로 키 모두 첫 화면 나무로, 펼친 폴더와 화면 위치 그대로.
  // 그 폴더는 펼친 채로 둔다(벌리기 전 접혀 있었어도 돌아오면 그 자리에서 보인다).
  function focusFolder(id) {
    if (wideList.matches || at !== null || !id || (id !== OUTSIDE && !folderById(id))) return;
    treeScroll = {y:window.scrollY, id};
    openSet.add(id);
    // S51-24 ④: 그 줄 자리에서 상자 머리로 올라오는 0.2초(folder-focus-motion.js).
    const from = topOf(host.querySelector(id === OUTSIDE ? '#noteRows [data-nx-outside]' : `#noteRows [data-nx-folder="${CSS.escape(id)}"]`));
    enter(id);
    riseFromRow(from, host.querySelector('#noteRows .ft-focus'));
  }
  // LIB-최근폴더로가기(S61-12, 요청함 V28 11/13 04:40 사용자 ㅇ): '최근' 노트 줄 [폴더로 가기] = 그 노트가 든 폴더(없으면 '폴더 없음')로 들어가 그 줄을 잠깐 강조.
  // 폰 첫 화면 = 두 손가락 '그 폴더만'과 같은 길(뒤로 = 펼친 나무 자리 그대로), PC = 폴더 들어가기(뒤로 = 앞 화면 '최근'). 줄 그냥 누르기(노트 열기)는 그대로.
  function gotoFolder(note) {
    if (!note) return;
    if (savedOnly(note)) { enter(NEWS_SAVED); flashRow(host.querySelector(`[data-nnm] [data-nnm-note="${CSS.escape(note.id)}"]`), {cls:'nx-flash', ms:1300}); return; }
    const id = folderOf(note) || OUTSIDE;
    // 하위 노트를 즐겨찾기했으면 상위 노트들을 펼쳐 그 줄이 보이게(최근에는 하위 노트가 없다).
    for (let p = noteByKey(parentIdOf(note)), n = 0; noteParentReady() && p && n < 10; p = noteByKey(parentIdOf(p)), n++) { openSet.add(p.id); paneOpen.add(p.id); }
    if (!wideList.matches && at === null) focusFolder(id); else enter(id);
    flashRow(host.querySelector(`#noteRows [data-nx-note="${CSS.escape(note.id)}"]`), {cls:'nx-flash', ms:1300});
  }
  const focusHeadTop = () => topOf(host.querySelector('#noteRows .ft-focus-head'));
  function up() {
    if (wideList.matches) { enter(at && at !== OUTSIDE && !isPaneAt(at) ? folderById(at)?.parent_id || null : null); return; }
    const back = treeScroll || {y:null, id:at}, from = focusHeadTop(); treeScroll = null;
    enter(null, {focus:false});
    restoreTree(back, from);
  }
  // 나무로 돌아온 자리: 두 손가락으로 들어왔으면 그때 화면 위치, 다른 길이면 그 폴더 줄을 화면 가운데로(S51-24). from: 상자 머리가 있던 곳(내려오는 움직임).
  function restoreTree(back, from = null) {
    if (!back) return;
    const sel = back.id === OUTSIDE ? '#noteRows [data-nx-outside]' : isTrashAt(back.id) ? '#noteRows .ft-trash' : isNewsAt(back.id) ? `#noteRows [data-nx-news-item="${back.id}"]` : `#noteRows [data-nx-folder="${CSS.escape(back.id)}"]`;
    const row = host.querySelector(sel);
    settleGestureAreas();
    if (typeof back.y === 'number') window.scrollTo({top:back.y, behavior:'instant'});
    else row?.scrollIntoView({block:'center', behavior:'instant'});
    row?.querySelector('.ft-main')?.focus({preventScroll:true});
    sinkToRow(from, row, host.querySelectorAll('[data-nx-recent] .ft-box, #noteRows > .ft-box'));
  }
  // 폰 폴더 화면은 라우터 한 겹: 갤럭시 뒤로가기 = 첫 화면 폴더 목록(선택 모드·열린 노트 겹이 있으면 그것부터 닫힘).
  // S71-76 NAV-뒤로가기직전화면: 다른 화면으로 갔다가(라우터는 화면을 옮길 때 이 화면 겹을 잊는다) 뒤로가기·앞으로로 이 폴더 칸에 돌아오면
  // 라우터가 reopen을 부른다. 폴더 화면이 그대로 그려져 있으면(at 그대로) 옛 겹 손잡이를 버리고 같은 칸에 겹만 다시 세운다(다시 그리지 않아 스크롤 그대로).
  function reopenFolder(id) {
    if (at === id && !wideList.matches) { folderLayer = null; syncFolderLayer(); return; }
    enter(id);
  }
  function syncFolderLayer() {
    if (at !== null && !folderLayer) { const folderId = at; folderLayer = window.KPTURouter?.layer?.open('basket-note-folder', {close: () => { folderLayer = null; endSelect(); const back = treeScroll || (wideList.matches ? null : {y:null, id:at}), from = focusHeadTop(); treeScroll = null; at = null; renderList(); restoreTree(back, from); return true; }, reopen: () => reopenFolder(folderId)}) || null; }
    else if (at === null && folderLayer) { const l = folderLayer; folderLayer = null; l.close(); }
  }
  // UI-목록공용키(S70-18, N2·N3·N4): 목록 칸 Ctrl+A·Delete·F2는 공용 키 부품(select-keys.js)이 정하고, 할 일은 이 화면 길 그대로 —
  // Ctrl+A = [전체]와 같은 보이는 노트·폴더 줄 모두(선택 모드가 아니면 켜면서), Delete = 고른 것이 있으면 선택 막대 [삭제](한 번 묻기 — 끝에 되돌리기가 없다), 없으면 커서 노트 줄 휴지통 길(바로 + [되돌리기], K1 한 규칙),
  // F2 = 고른 것 하나, 없으면 커서 줄 — 폴더는 이름 바꾸기, 노트는 제목 고치기(⋯ [수정]과 같은 길, 제목 칸에 커서). Esc는 아래 host 처리 그대로.
  // K1 한 규칙(I-6): 노트 한 개 휴지통 길은 지운 뒤 '· 되돌리기' 알림이 뜬다(basket-record-delete.js deleteNoteToTrash) — 커서 줄 Delete·줄 밀기 [삭제]는 묻지 않는다.
  const ROW_DELETE = {confirmed:!deleteNeedsConfirm({undo:true})};
  const cursorKey = e => { const n = e.target.closest?.('[data-nx-note]')?.dataset.nxNote; if (n) return 'n:' + n; const f = e.target.closest?.('[data-nx-folder]')?.dataset.nxFolder; return f ? 'f:' + f : null; };
  bindSelectKeys(list, {
    all: () => { addRows(restRows, true); const keys = [...host.querySelectorAll('[data-nx-recent] [data-nx-note], #noteRows [data-nx-note], #noteRows [data-nx-folder]')].map(el => el.dataset.nxNote ? 'n:' + el.dataset.nxNote : 'f:' + el.dataset.nxFolder); if (!keys.length) return false; pick.start(keys); renderList(); return true; },
    delete: e => {
      if (pick.active && pick.size) { void deletePicked(e.target instanceof Element ? e.target : null); return true; }
      const key = cursorKey(e); if (!key?.startsWith('n:') || !notes.some(n => n.id === key.slice(2))) return false;
      void remove(key.slice(2), ROW_DELETE); return true;
    },
    rename: e => {
      const key = renameTarget(pick.active ? [...pick.items] : [], cursorKey(e)); if (!key) return false;
      if (key.startsWith('f:')) { if (!folderById(key.slice(2))) return false; void renameFolder(key.slice(2)); return true; }
      const note = notes.find(n => n.id === key.slice(2)); if (!note || pinLock.noteHidden(note)) return false;
      endSelect(); void (async () => { if (selected?.id === note.id || await openReady(note.id, {focus:false})) void startEdit(); })(); return true;
    },
  }, {active:() => !busy && !editing && (!selected || splitOpen()) && view !== 'board', blocked:() => !!menu || folderSheetOpen()});
  const onListKey = e => {
    if (e.key !== 'Escape') return;
    if (menu) { e.preventDefault(); e.stopPropagation(); closeMenu({focus:true}); return; }
    if (pick.active && !selected) { e.preventDefault(); e.stopPropagation(); endSelect(); return; }
    if (!selected || busy) return;
    e.preventDefault(); e.stopPropagation();
    if (manual.isOpen()) void manual.cancel({anchor:e.target instanceof Element ? e.target : null});
    else if (editing) void finishEdit({anchor:e.target instanceof Element ? e.target : null});
    else void askUp(e.target instanceof Element ? e.target : null);
  };
  host.addEventListener('keydown', onListKey);
  // S70-64b: 막대에 [✕]가 없으니, 누른 곳(커서)이 노트 칸 밖(문서 바탕 등)이어도 노트 화면이 보이는 동안 Esc = 고르기 끝(자료실·줄 고르기와 같음).
  // STD-Esc풀기(S71-45): 자료실·[파일]과 같은 공용 bindEscClear 하나(글 쓰는 칸·창·열린 메뉴가 먼저).
  bindEscClear(() => { if (!pick.active) return false; endSelect(); return true; }, {
    active:e => pick.active && !selected && !busy && host.isConnected && !!host.offsetParent && !host.contains(e.target),
    blocked:e => !!menu || (e.target instanceof Element && !!e.target.closest('[role="dialog"],.modal'))});
  // NOTE-보기3가지 ①: 폰은 좌우로 밀어 보기 전환(왼쪽으로 밀면 폴더 → 목록 → 보드). 보드 판 위는 판 이동이라 빼고(판이 먼저, data-nb-scroll),
  // 보드에서는 위쪽 줄(검색 칸 줄·보드 칸 줄)에서 밀거나 전환 단추를 누른다. 꾹 눌러 잡은 줄·선택 모드·열린 노트·글 칸에서는 밀기를 보지 않는다.
  // UI-칩줄두줄: 보드 칸 줄(data-nbb)은 이제 옆으로 밀지 않으므로(두 줄 + [더보기]) 밀기 예외에서 뺐다.
  // V93-SW1(요청 3882번): 손가락 판정(방향 잠금·세로 굴리기와 구분·표·사진 줄 안 무시)은 공용 side-swipe.js 한 곳.
  bindSideSwipe(list, {key:'nxSwipe',
    enabled:() => !wideList.matches && !selected && !pick.active,
    skip:target => !!target.closest('[data-nb-scroll],[data-nbb-side]'),
    onSwipe:(dir, e, t0) => {
      if (dragging || Date.now() < suppressUntil || claimedSince(t0)) return; // UI-목록밀기: 줄 위에서 민 것은 줄 밀기(보기 전환 아님)
      // MENU125b: 밀기는 한 칸 안 보기 사이만 옮긴다([폴더·목록·태그] 또는 [밑줄·메모]) — 칸(보드·달력·읽기 화면)을 건너뛰지 않는다(칸은 아래 막대·왼쪽 메뉴로).
      const order = NV_GROUP_OF(view) === 'marks' ? ['highlight', 'comment'] : NV_GROUP_OF(view) === 'note' ? ['folder', 'list', 'tag'] : [];
      const i = order.indexOf(view) + dir;
      if (i >= 0 && i < order.length) { suppressUntil = Date.now() + 400; setView(order[i]); }
    }});
  // S70-65 UI-밀기메뉴통일(사용자 11/26 08:16 가안): [옮기기][수정][삭제] — [수정] = ⋯ [수정](노트를 쓰기 상태로 연다), 빠진 [고정]은 ⋯ '고정'.
  // (옛) UI-목록밀기 → UI-줄밀기 Raindrop식(S68-26): 폰 노트 줄 — 왼쪽으로 밀기 [고정]/[고정 풀기]·[옮기기](폴더 고르기, ⋯ [폴더로 옮기기]와 같은 길)·[삭제]
  // (휴지통 + 위쪽 '지웠어요 [되돌리기]', 묻지 않음 — 끝까지 밀어도 삭제는 칸만 열림). 오른쪽으로 밀기 [선택] = 노트에 이미 있는 선택 모드(그 줄이 골라진 채).
  // 선택 모드·열린 노트·포스트잇 보드에서는 밀지 않는다(보드는 칸 옮기기). [공유]는 ⋯ 메뉴에만(S71-69 — 밀기 칸은 W2 세 칸 그대로).
  bindRowSwipe(list, {row:'[data-nx-note]', enabled:() => !selected && !pick.active && !busy && !editing && view !== 'board',
    actions:el => { const note = notes.find(n => n.id === el.dataset.nxNote); return note ? {start:PICK, end:[...(canEditFolders() ? [{key:'move', label:'옮기기', tone:'move'}] : []), EDIT, DELETE]} : null; },
    run:(key, el) => { const note = notes.find(n => n.id === el.dataset.nxNote); if (!note || busy || selected) return; if (key === 'delete') void remove(note.id, ROW_DELETE); else if (key === 'move') openMovePicker(el.querySelector('[data-note-row-more]') || el, {notes:[note.id], folders:[]}); else if (key === 'edit') void openReady(note.id, {focus:false}).then(ok => { if (ok) void startEdit(); }); },
    select:{attr:'data-nx-note', open:el => { if (!selected && !busy) startSelect('n:' + el.dataset.nxNote); }}});
  // UI-폴더줄크기(S69-99): 폴더·목록 보기에서 두 손가락 벌리기·오므리기(PC Ctrl+휠) = 줄 크기 한 단계(row-size.js, 모든 폴더 화면 같은 값).
  // 그 폴더만 보기(들어가기)는 ⋯ [이 폴더로 들어가기]로만, 돌아오기는 [‹]·뒤로·왼쪽 끝 밀기. 포스트잇 보드는 보드 확대(note-board.js) 그대로.
  // S51-24 UI-빈칸손짓: 노트가 짧아도 아래 빈 곳까지 손짓 칸(두 손가락·좌우 밀기 보기 전환, gesture-fill.js).
  fillGestureArea(host.querySelector('[data-nx-body]'));
  bindFolderPinch(host.querySelector('[data-nx-body]'), {enabled:() => view !== 'board' && !selected && !pick.active && !busy});
  // FILES-폰폴더위로 ④⑤: 폰 '그 폴더만'에서 화면 왼쪽 끝에서 오른쪽으로 밀기 = [‹]와 같은 곳(노트 '그 폴더만'은 한 단계라 늘 펼친 자리 그대로 나무).
  bindEdgeBack(host.closest('.view-panel') || host, {enabled:() => !wideList.matches && at !== null && !selected && !pick.active && !busy, onBack:() => up()});
  // Leaving the menu by keyboard, or pressing anywhere outside it and its ⋯, closes it.
  host.addEventListener('focusout', e => { const el = menuEl(); if (menu && e.relatedTarget && !el.contains(e.relatedTarget) && e.relatedTarget !== menu.trigger) closeMenu(); });

  return {
    // openId: a note just moved here from the basket opens once the list is read.
    // 휴지통에서 되돌린 노트를 목록에 다시 올린다(열어 둔 노트·편집 중이면 건드리지 않는다).
    reload() { if (loaded && !selected && !busy) void refresh(); },
    show({openId = null, folder = null, fresh = false} = {}) {
      if (fresh && loaded && !notes.some(noteFavoriteAt)) fresh = false; // 즐겨찾기가 하나도 없으면 전처럼 보던 자리 그대로(다시 그리지 않음)
      // NOTE-즐겨찾기: 탭을 새로 열면(fresh) 첫 화면부터 — 즐겨찾기가 있으면 즐겨찾기. 뒤로가기·새로고침은 주소에 적힌 자리(없으면 처음 값) 그대로.
      // 이미 읽어 둔 목록이 있으면 다시 읽기 전에 바로 그 모양으로 그린다(옛 칸을 보였다 바꾸지 않게).
      const here = () => [view, placeNow(), home.now()].join(':'), was = here(), atHome = home.is(folder), blank = fresh && !openId && !folder;
      if (!folder || atHome) { if (fresh || atHome) { at = null; folderLayer = null; treeScroll = null; } home.enter(atHome ? folder : null, fresh); folder = null; }
      takeViewAsk(blank); decideHome();
      if (loaded && !selected && was !== here()) renderTop();
      paintViewSwitch(); /* 여는 그 자리에서 그 보기의 전환 줄([밑줄|메모] 등)·막대 칸·주소·왼쪽 메뉴 줄로 — 목록을 다 읽을 때까지 [폴더|목록|태그]를 보였다 바꾸지 않는다. 다시 들어올 때도: 읽은 목록이 전과 같으면 다시 그리지 않으므로, 여기서 맞추지 않으면 왼쪽 메뉴가 '노트' 줄에 남았다 */ void preloadMarkdown(); pendingOpen = openId; pendingFolder = folder || null; if (!folder && at) window.KPTURouter?.setPlace?.('basket', {folder:at}); if (!selected) void refresh({back:true}); },
    // SHARE-저장하나: 폰 공유로 넣은 노트의 폴더(없으면 '폴더 없음')를 새로 읽어 보인다. 쓰던 것이 있으면 부르는 쪽(share-land.js)이 오지 않는다.
    async landed(folder) { if (busy || (selected && !close({focus:false, fromBack:true}))) return; window.KPTURouter?.setPlace?.('basket', {doc:null}); pendingFolder = folder || OUTSIDE; await refresh({back:true}); },
    close,
    reset() { pendingFolder = null; closeMenu(); closePropsEditor(); boards.reset(); boardLinks.reset(); board?.closeMenu(); newsMarks.reset(); if (folderSheetOpen()) closeFolderSheet(); addPick = null; endSelect(); at = null; openSet = new Set(); paneOpen = new Set(); moreSet = new Set(); home.reset(); homeAsk = false; homeFrom = ''; treeScroll = null; { const l = folderLayer; folderLayer = null; l?.close(); } folders = []; foldersReady = false; folderSay(''); endQuoteTrip(); releaseSubLayers(); const openedLayer = layer; layer = null; pageOwnsScroll(false); openedLayer?.close(); ++epoch; bigWriter?.close({silent:true}); bigWriter = null; dropField(); selected = null; sendWhere(null); editing = false; busy = false; manual.reset(); noteComments.reset(); resetMemos(); tagSel = []; tagTouched = false; readPick = null; editPick = null; memoGroup = ''; hlGroup = ''; calMonth = monthNow(); calDay = ''; notes = []; lifeNotes = []; links = []; loaded = false; waiting = false; bodies.reset(); bodiesFailed = false; sideKnown.clear(); sideRun = {}; linksKnown = false; linkOne.clear(); ++linkRun; ++openAsk; marksRun = 0; query = ''; noteTrash.reset(); mirrorPlaces.clear(); tied = null; tiedFor = ''; detail.replaceChildren(); placeDetail(); findText = ''; refreshScreenFind(); host.querySelector('[data-note-rows]').replaceChildren(); status.textContent = ''; onOpenChange(false); },
    isBusy: () => busy,
    holdsLeave: () => busy && !placing, // 다른 화면으로 가는 것을 막을 일(저장·옮기기 중). 이미 저장한 새 노트를 목록에 올리는 뒷일은 막지 않는다
    isUploading: () => fileQueue.any(), // 뒤에서 노트 첨부를 올리는 중(최신화 전에 막는 데 쓴다)
    hasDraft: () => textDirty() || (!!selected && (manual.hasDraft() || noteComments.hasDraft())),
    isOpen: () => !!selected,
  };
}
