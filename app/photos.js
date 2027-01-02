import {waitHtml, waitInlineHtml, failHtml, emptyHtml, barHtml} from './wait-state.js';
import {nearOptions} from './photo-queue.mjs'; // 사진 미리 받기 여유 폭 규칙 한 곳
// PHOTO-사진메뉴(docs/design/photo-menu.md, 시안 photo-menu-mock.html): '사진' 메뉴(?view=photos). #photosView의 유일한 그리기 주인.
// 원드라이브 사진·동영상 색인(Edge onedrive-photos, PR 1410: library·months·days·media-url·photo-delete·trash-*)을 읽어 갤러리처럼 보여 준다.
// - 위 칩 줄: [사진] [달력] [휴지통] · 오른쪽 끝 거르기(전체·★·동영상·스크린샷)·[－][＋]·원드라이브 아이콘(od-link.js).
//   거르기·칸 수는 서버 view_prefs.photo_view(사용자 결정 6, 일기 칸 수와 따로). 칸 수는 폰 3~6·PC 5~12.
// - [사진]: 최신순 격자 120장씩(library cursor) + 날짜 머리줄. 오른쪽 끝 얇은 막대(months)를 끌면 달 말풍선 '2026.09', 놓으면 그 달로.
// - [달력]: 날마다 대표 사진·장수(days). 칸을 누르면 [사진]의 그날부터.
// - [휴지통](사용자 결정 1): 앱에서 지운 사진('.복둥닷컴 휴지통' 폴더, 옛 이름 '.WORK ON+ 휴지통'·'.노조+ 휴지통'·'.Web2 휴지통'은 서버가 쓸 때 바꿈). 고르면 [되살리기]·[바로 지우기], 위 줄 [모두 비우기].
// - 크게 보기: 일기와 같은 공용 부품 photo-strip.js. 동영상은 ▶로 재생(media-url play, 주소는 메모리에만), [ⓘ] 판 [⤓ 원본 받기](media-url download).
// - 여러 장 고르기: 길게 누르기(0.5초)로 시작, 고른 뒤 좌우로 끌면 여러 칸(화면 끝 자동 스크롤). 아래 [☆ 별표] [⇪ 공유] [⤓ 받기] [🗑 지우기].
//   지우기는 묻지 않고 바로 빠지고 [되돌리기] 5초(사용자 결정 7), 그 뒤 한 번에(ids ≤ 50) Web2 휴지통으로.
// - 원드라이브 설정 창(폴더 바꾸기·하위 폴더·연결 끊기)은 일기와 같은 공용 부품 od-settings.js로 이 화면 안에서 연다(결정 4). 연결 뒤에는 이 화면으로 돌아온다(결정 5).
// PHOTO-출처 ①(요청함 10/30 17:30): 위 줄 오른쪽 출처 아이콘 [원드라이브][구글 드라이브(운영자 기능이 있을 때만, S46-24 ④)][폰 사진(폰 앱에서만)]. 누르면 그 출처 켜기/끄기(서버 view_prefs.photo_sources).
//   원드라이브 아이콘은 연결 전·문제가 있으면 누를 때 지금처럼 연결 메뉴, 연결 뒤에는 켜기/끄기이고 꾹 누르기(PC 우클릭)가 연결 메뉴다.
//   켜진 출처는 [사진]·[달력]·빠른 이동 막대에 찍은 날 순서로 섞이고(photo-sources-model.mjs), 둘 이상 켜졌으면 칸 오른쪽 아래 작은 출처 표시.
//   폰 사진은 앱 다리(phone-photos.js)로 폰 안에서만 읽는다(서버로 올리지 않음). 같은 사진이 원드라이브에도 있으면 한 장만.
//   별표·앨범은 폰 사진도(source 'phone'), 지우기는 폰 휴지통(시스템 확인 창).
// PHOTO-출처모든칩(요청함 10/31 00:01): 출처 켜기/끄기가 모든 칩을 따른다. [폴더]는 원드라이브 폴더(켜졌을 때)와 폰 폴더(사진첩 relative_path,
//   보기 전용 — 만들기·이름 바꾸기·옮기기·⋯는 원드라이브만)를 '원드라이브'·'폰' 두 묶음으로, [휴지통]은 원드라이브가 켜졌을 때만(폰 휴지통은
//   갤러리 앱 안내 한 줄), [앨범]은 켜진 출처 사진만 세고 보인다(앨범 자체는 그대로). 모두 끄면 모든 칩이 '위 출처 아이콘을 켜 주세요' 한 줄.
//   출처 끄기는 보기에서만 빠진다(원드라이브 연결은 그대로).
// 별표는 app_diary_stars(일기 ★와 같은 것). 저장은 모두 서버(기기 저장 없음, 썸네일 사본은 기존 od-thumb-cache.js만).
// 사진 메뉴 ②(2026-10-29 08:07 요청): [폴더]·[앨범] 칩.
// - [폴더]: 원드라이브 폴더 그대로(서버 folders-tree·library folder_id). PC(1200px~, FOLD-넓은화면 C — 폴드 펼침 600~1199px은 표지 그림 카드 4칸)는 왼쪽 폴더 나무(노트·자료실과 같은 모양: 노란 폴더·들여쓰기·▸/▾·
//   폴더마다 장수·맨 아래 + 새 폴더) + 오른쪽 위치 줄(folder-path.mjs 공용 부품)·고른 폴더 사진 격자. 폰은 노트처럼 한 화면씩 들어가고(위 하위 폴더 줄,
//   아래 그 폴더 사진) 위치 줄·뒤로가기로 올라간다. 폴더 ⋯(PC 우클릭도 같은 메뉴, context-menu.js 공용 부품 — 폰 꾹 누르기는 그 폴더 고르기·꾹 눌러 끌기는 옮기기, PHOTO-폰폴더나무·꾹끌기 C) = 새 하위 폴더·이름 바꾸기·옮기기·지우기(빈 폴더만).
// - 여러 장 고른 뒤 [📁 옮기기] → 폴더 나무에서 고름(PC는 고른 사진을 왼쪽 폴더로 끌어 놓기도). 원드라이브에서도 실제 이동, 위쪽 '옮겼어요 · 되돌리기'.
// - 사진 우클릭(PC) = [선택] [폴더로 옮기기] [앨범에 넣기] [지우기]. 폰 꾹 누르기는 ①처럼 바로 여러 장 고르기.
// - [앨범]: #태그(app_photo_tags·app_photo_tag_items, owner RLS, 원드라이브 파일은 그대로). 카드(대표 사진·#이름·장수)·+ 새 앨범, 카드 ⋯ = 이름 바꾸기·지우기.
//   고른 사진 [# 앨범]으로 넣고, 앨범 안에서는 [앨범에서 빼기]. 앨범 사진 목록은 그 앨범 사진 id를 서버 library에 보내 색인에 있는 것만 그린다.
import {odStatusCached, odPhotoElement, odDelete, odDeleteMany, forgetOdPhoto, odErrorText, odSync, odSyncDelay, odLibrary, odMonths, odDays, odMediaUrl,
  odTrashList, odTrashRestore, odTrashPurge, odPhotoBlob, readOdStars, readPhoneStars, addStar, removeStar, starKey, takenLabel, takeOdReturn,
  odCopyCheck, odTrashLog, odKeptList, odKeptDrop} from './diary-onedrive.js';
import {keptItems, keptFilter, keptInFolder, keptMerge, deletePlan, deleteChoices, keepLogRows, keptIdsFor, twinPairs, knownPairs, settlePairs, heldOut, nearWindows, readNear, DEL_CHECK_MS, backupSplit, gateText} from './photo-keep-model.mjs';
import {phonePhotos} from './phone-photos.js';
import {within, isLoadTimeout, onResume} from './load-deadline.js';
import {keptText, COPY_BATCH, LOG_BATCH, copyPairs, copyCheckPair} from './photo-keep-model.mjs';
import {parsePhoneOff, phoneOffValue, remapPhoneOff, knownAfterOff, remapPhoneKnown, knownWith, cleanPhoneName, isPhoneMovable, isPhoneTrashable, newPhonePath, renamedPhonePath, movedPhonePath, phonePickRows, phoneOpText, phoneTrashText, phoneFolderTree, phoneTreeTotal, PHONE_TREE_TOP, phoneParent, phoneLeaf, under as phoneUnder, isPhoneTarget, parsePhoneNew, phoneNewValue, phoneNewPrune, remapPhoneNew, phoneNewRows, PHONE_NEW_MAX} from './phone-folders-model.mjs';
import {syncPhoneFolders, quickPhoneFolders, onPhoneFoldersLateAdded, savePhoneKnown, currentPhoneKnown} from './phone-folders-sync.js';
import {parseSources, sourcesValue, toggleSource, sourceButtons, activeSources, activeCount, mergeSources, dupFinder, twinIndex, copiesOf, localFirst, placesText, remainNote, mergeDays, mergeMonths, daysFromItems, phoneIdOfKey, phoneErrorText, SOURCE_TEXT,
  gdriveToItem, gdriveBefore, gdriveFrom, gdriveKey, gdriveErrorText, gdriveCode, gdriveNeedsReconnect, gdriveState, GDRIVE_RECONNECT, gdriveLinkMode} from './photo-sources-model.mjs';
import {connectNoteFor, connectText, cloudNoneHtml} from './connect-note.mjs'; // S62-16: 연결 안내 공용 부품(처음 = 연결, 권한 빠짐 = 다시 연결)
// S46-24 ④ 구글 드라이브 칸(운영자 기능 gdrive_photos가 있는 작업공간만, 서버가 네 겹으로 다시 막음). 같은 사진 한 장 규칙·출처 표시는 원드라이브·폰과 같다.
//   [사진]에 섞이고(거르기 '전체'·'동영상'만 — ★·스크린샷·달력·빠른 이동 막대·앨범은 아직 원드라이브·폰만), [폴더]는 '구글 드라이브' 묶음(맨 위부터 한 층씩, 스위치·⋯).
//   사진 이름 바꾸기·옮기기·지우기(드라이브 휴지통)는 사진 ⋯(PC 우클릭)·고른 사진 아래 줄에서, 지우기는 확인 창 한 번. 권한이 없으면 칩·목록 위에 '권한 없음 · [구글 드라이브 다시 연결]'.
import {gdStatus, gdFolders, gdFolderToggle, gdSync, gdList, gdRename, gdTrash, gdFolderCreate, gdReconnect,
  gdThumbBlob, gdMediaBlob, gdPhotoElement, gdForget, gdClear, gdContentFind, gdDescGet} from './gdrive-photos.js';
import {ownerScope} from './diary-data.js';
import {takePhotoDay} from './photo-day-request.mjs'; // HOME-오늘사진은사진으로: 홈 '오늘 사진'이 보낸 "그날·그 사진" 요청
import {seoulParts, seoulDateKey} from './meeting-time.js';
import {appMenuPoint} from './row-menu.js'; // PCM5: ⋯ 없는 폴더 줄의 우클릭·Shift+F10 자리
import {SIZE_BUTTONS, WIDE_QUERY, attachPinch, createGridSizer, isWide, multiTouchActive, onMultiTouch} from './photo-grid-size.js';
import {createFirstPage, swapHead, askThumbUrls, AHEAD_THUMBS} from './photos-first-page.mjs';
import {filesDeviceKind, PHONE_WIDTH_QUERY} from './files-sources-model.mjs';
import {zoomOf, stepZoom, canStep, groupMonths, pickReps, yearSampleMonths, stripCount} from './photo-zoom-model.mjs';
import {featureShown, featuresNow, hasFeature} from './my-features.js';
import {PEOPLE_FEATURE} from './photo-people-model.mjs';
import {createPeopleLink} from './photos-people-link.js';
import {createPlacesLink, MAP_TAB, NOLOC_TAB, inPlaces} from './photos-places-link.js';
import {ALIKE_FILTER} from './photo-alike-groups-model.mjs';
import {LIFE_FEATURE} from './menu-model.mjs';
import {openPhotoStrip, closePhotoStrip, photoStripOpen, photoStripNote, photoStripRefresh, photoStripReload, photoStripDrop, photoStripPaintBar, photoStripWordsChanged, photoStripPlantsChanged, photoStripSpotChanged} from './photo-strip.js';
import {UNDO_MS, shareFileName, stripFailText} from './photo-viewer-model.mjs';
import {photoFile} from './photo-share.js';
import {shareFrom, wideShare} from './share-menu.js';
import {PHOTO_ACT_TEXT, PHOTO_MENUS, PHOTO_BAR_MENUS, SEND_NOTE, diaryDoneText, releaseAfter, FOLDER_DELETE_OFF, folderDeleteOff, photoOffWhy} from './photo-menu-items.mjs';
import {openBarMenu} from './photo-bar-menu.js'; // PHOTO-아래줄정돈(S49-34): [더보기] 글자 메뉴
import {photoActButtons} from './photo-act-bar.mjs'; // PHOTO-크게보기메뉴통일(S49-23): 아래 버튼줄 그리기 하나(고르기·크게 보기)
import {appShare, inPhoneApp} from './app-share.js';
import {odLinkState, odLinkLabel, createOdLinkMenu} from './od-link.js';
import {brandIconSvg} from './brand-icons.js';
import {treeIconHtml} from './tree-icons.js';
import {createOdSettings} from './od-settings.js';
import {createSelectMode} from './select-mode.js';
import {createScreenHeadReveal} from './screen-head-reveal.js'; // 요청 4203번: 아래로 밀면 머리 줄이 사라지고 위로 밀면 다시 보임(공용, RH 규칙)
import {bindTouchDrag} from './touch-drag.js';
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import {ACT_ICON, actInner} from './action-bar.mjs';
import {sbCloseHtml, sbAllHtml} from './select-bar-model.mjs';
import {paintSelectAll} from './select-bar.js'; // UI-고르기막대(S69-85): 위 막대 '✕ N개 선택됨'은 공용 고르기 막대 모양(동작 단추는 아래 줄 그대로) // UI-고르기줄(S48-54): 아래 고르기 줄 공용 부품
import {folderPathHtml} from './folder-path.mjs';
import {phoneLocationParts, odLocationParts, gdLocationParts} from './photo-location-model.mjs';
import {odFolderTree, odFolderCreate, odFolderRename, odFolderMove, odFolderToggle} from './diary-onedrive.js';
import {findQueries, keysBySource, foundText} from './photo-find-query.mjs'; // S73-129 PHOTO-찾는말 ③: 사진 전체에서 서버 한 번에 찾기
import {createFound} from './photo-find-walk.mjs'; // PHOTOFIND: 찾은 사진을 끝까지 이어 받기
import {findPhotoWords, readDayKeys, readPhotoWords, applyWordOp, readNearWords, readWordSkips, addWordSkip, readAlikes} from './photo-words.js';
import {wordTarget, withCopyWords, nearbyOf, alikeTargets, mergeTargets} from './photo-words-model.mjs';
import {readPhotoTags, createPhotoTag, renamePhotoTag, deletePhotoTag, addPhotoTagItems, removePhotoTagItems} from './photo-tags.js';
import {folderLook} from './folder-prefs.js'; // FOLDER-순서·색 ③-2: 폴더 색·순서 읽기 사본 하나([파일]과 같이 씀)
import {applyAlbumLook} from './folder-prefs-data.js';
import {folderIconHtml, colorChoiceHtml, createColorMode} from './folder-look.js';
import {albumStepPlan, albumOrderOf} from './folder-look-model.mjs';
import {setFolderOrderLook, photoFolderRows, photoFolderTrail, photoSubfolders, walkFolderTree, firstCoverFolder, photoFolderById, photoFolderSubtree, photoMoveTargets, cleanPhotoFolderName, folderErrorText,
  cleanTagName, sameTag, albumCards, albumForSources, folderPlaceLabels, odFolderPlace, phoneFolderPlace,
  validAlbumView, stepAlbumView, albumPeriod, ALBUM_VIEW_TEXT, gdriveFolderTree, folderCountText, GDRIVE_TOP} from './photos-model.mjs';
import {notify, askConfirm} from './small-notice.js';
import {askChoice} from './ask-pick.js';
import {quickAct, freshRead} from './quick-act.js';
import {createPhotoMoves, odFolderPhotos, gdFolderPhotos} from './photo-moves.js'; // 여러 장 옮기기·폴더 삭제·구글 드라이브 폴더 쓰기 · 폴더 사진 읽기
import {viewPrefs, validValue} from './view-prefs.js';
import {registerScreenFind, toolsBox, finderOf, screenFind, refreshScreenFind} from './screen-find.js';
import {readDeviceSources, deviceSourcesPref} from './photo-sources-device.js';
import {followPane} from './follow-pane.js';
import {mountSplitResize} from './split-resize.js';
// FOLDER-나무새기준 ③(S51-12): 폰 [폴더]는 노트·파일·자료실과 같은 공용 상자·줄. 두 손가락은 줄 크기(folder-pinch.js).
import {openFolderSheet} from './folder-dest-sheet.js'; // S69-62 폴더 고르기 = [파일] '옮길 곳' 창 하나
import {sheetTitle} from './folder-dest-sheet.mjs';
import {ftFolderRowHtml, ftMoreRowHtml, ftBoxHtml, ftTrashRowHtml, ftIconHtml, ftFocusBackHtml, ftEmptyRowHtml, FT_PREVIEW} from './folder-tree-ui.mjs';
import {SPLIT_QUERY} from './screen-width.mjs';
import {walkTo, walkUp, walkUpLabel} from './folder-walk.mjs';
import {bindEdgeBack} from './edge-back-swipe.js';
import {boxShut, toggleBoxShut} from './box-fold.js';
import {bindFolderPinch} from './folder-pinch.js';
import {FOLDER_ENTER_LABEL, ftKeepPlace, ftExplorePress, ftBindTreeArrows, ftHoverExpander} from './folder-tree-press.mjs';
import {FOLDER_ROW_ORDER, FOLDER_ROW_LABEL} from './folder-row-menu.mjs'; // V91-MU1 ③ 폴더 줄 ⋯ 한 표
import {fillGestureArea, settleGestureAreas} from './gesture-fill.js';
import {originKey} from './diary-list-model.mjs';
import {SELECT_MAX, PAGE_SIZE, STAR_CHUNK, FILTER_TEXT, DOWNLOAD_MAX, SHARE_MAX, validTab, TABS, TAB_TEXT, PEOPLE_TAB, PEOPLE_TAB_TEXT, validFilter, monthKey, prevMonth, nextMonth, groupByDay, dayHead, starPlan,
  colsFor, stepPhotoCols, parsePhotoView, toItem, appendItems, durationLabel, monthBar, monthAt, parseMonth, monthLabelKo, yearTicks, yearLabels, RAIL_YEAR_GAP, RAIL_YEAR_LABEL_H, monthCursor, dayCursor, calendarFromDays, chunks,
  takeItems, putItems, oldShots, oldShotCutoff, oldShotsText, DEFAULT_SORT, SORT_TEXT, sortCompare, sortByDay, sortChoices, photoViewValue, burstGroups, burstCellIds, burstSpan} from './photos-model.mjs';
import {word, APP_NAME} from './brand/brand.mjs';
import {setDragGhostImage} from './drag-ghost.js'; // S70-79 STD-끌기모양: 끄는 사진은 공용 이름 조각 하나
import {installDragEdgeScroll} from './drag-edge-scroll.js';
// UI-끌기가장자리스크롤(S69-15): 이 화면의 HTML 끌기도 끄는 동안 포인터 아래 칸 위·아래 가장자리면 저절로 굴린다(공용 부품 하나, 화면마다 계산 없음).
installDragEdgeScroll();

(() => {
if (window.KPTUPhotos) return;
const rt = window.KPTURuntime;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const HOLD_MS = 500, HOLD_MOVE = 10, DRAG_START = 12, EDGE = 56;

function install() {
  if (document.getElementById('photosView')) return;
  document.getElementById('appView')?.insertAdjacentHTML('beforeend', '<section id="photosView" class="view-panel hidden" aria-label="사진"><div id="photosRoot" class="photos"></div></section>');
}
install();
const root = document.getElementById('photosRoot');
if (!root) return;
// 출처 아이콘: 원드라이브·구글 드라이브는 공식 제품 아이콘(공용 부품 brand-icons.js, PHOTO-실제아이콘), 폰 사진은 폴더(색은 CSS currentColor).
const GDRIVE_SVG = brandIconSvg('gdrive', {size:16, cls:'photos-src-ic'});
const PHONE_SVG = '<svg class="photos-src-ic" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2h8.4A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const MARK_SVG = {onedrive:brandIconSvg('onedrive', {size:11}),
  phone:'<svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true" focusable="false"><path d="M2 4.5A1 1 0 0 1 3 3.5h3l1.3 1.3H13a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" fill="currentColor"/></svg>',
  gdrive:brandIconSvg('gdrive', {size:10})};
// UI-보기탭드롭다운(11/10 사용자 'ㅇㅋㅇㅋ', 시안 docs/design/mockups/photos-top-dropdown.html): 보기 [사진|달력|지도|폴더|앨범|휴지통]은 탭 줄이 아니라
// 도구 줄 맨 앞 고르기 상자 [사진 ▾] 하나(고른 이름이 상자 글자). 자료실 [폴더 ▾]·사업 보고 [주 단위 ▾]와 같은 공용 고르기 상자(select, 열리는 목록은 select-menu.js).
// 보기·거르기 상자는 맨 위 줄 단추 자리(아래 srcBox, S70-57·S71-25)에 있다.
const viewOptions = TABS.map(v => `<option value="${v}">${TAB_TEXT[v]}</option>`).join('');
// '비슷한 사진'(alike)은 처음 목록에 없다 — 서버 허용이 있는 작업공간의 [사진] 보기에서만 paintAlikeOption이 넣는다.
const filterOptions = Object.entries(FILTER_TEXT).filter(([v]) => v !== ALIKE_FILTER).map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
// S70-57(사용자 11/26 "메뉴별 검색창은 '<메뉴>에서 찾기'로 통일 / 검색창은 하나로만"): 화면 첫 줄 제목 '사진'은 없앴다 — 폰 틀은 앱 머리 줄(화면 이름 '사진' + 찾기 돋보기),
// PC 틀은 상단 줄 위치. 맨 위 줄 단추 자리(screen-find.js 상자 — PC 상단 줄 찾기 칸 오른쪽, 폰 틀 앱 머리 줄 오른쪽)에 산다. 누르기는 이 화면(srcBox에 직접).
// S71-25 PHOTO-머리한줄(사용자 결정 11/26 시안 확정): 사진 위쪽은 그 한 줄뿐 — [W] 사진 · [사진 ▾] · [전체 ▾] …… 순서 · 가져올 곳 · 찾기 · ⋯.
//   화면 안 도구 줄(예전 [사진 ▾][정리][전체 ▾][찍은 날 ↓ ▾][－|＋] 줄)은 없다. 순서는 작은 아이콘 단추(누르면 순서 고르기, aria-label에 지금 순서),
//   가져올 곳은 단추 하나(지금 켠 곳 아이콘, 누르면 원드라이브·구글 드라이브·폰 폴더 고르기 — 켜고 끄기 주인은 예전 그대로 sources 하나),
//   크기 －/＋와 [새 앨범]은 ⋯ 안. 폰 틀에서 찾기(돋보기)가 가져올 곳과 ⋯ 사이에 서는 자리는 photos.css(머리 줄 차례).
const SORT_SVG = '<svg class="photos-head-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M7 4v16M3 16l4 4 4-4M14 6h7M14 11h5M14 16h3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// S71-64(사용자 11/26 22:42 "최신으로 는 남기는데 이모티콘 단추로 위로가는 화살표 느낌의"): 달로 건너뛴 뒤 맨 위(최신 사진)로 가는 단추. 윗줄 막대 + 위 화살표.
const NEWEST_SVG = '<svg class="photos-head-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M5 4h14M12 20V9M7 13l5-5 5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// 요청 4203번(사용자 12/12 "전체 묶음 해제 ↔ 다시 묶기를 쉽게"): 연속 사진 묶어 보기 켜고 끄기를 ⋯ 안 체크 줄에서 머리 줄 아이콘 하나로 옮겼다(한 번 누르기).
// 겹친 사진 두 장 그림, 켜짐은 눌린 모양(aria-pressed=true, 엷은 바탕). 보이는 때는 ⋯ 체크 줄이 보이던 때와 같다(사진·날 보기·찍은 날 순서).
const BURST_SVG = '<svg class="photos-head-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><rect x="7" y="3" width="13" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 7v11a2 2 0 0 0 2 2h11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const SRC_ICON = {onedrive:brandIconSvg('onedrive', {size:16, cls:'photos-src-ic'}), gdrive:GDRIVE_SVG, phone:PHONE_SVG};
const SRC_NAME = {onedrive:'원드라이브', gdrive:'구글 드라이브', phone:'폰 폴더'};
const srcBox = toolsBox('photos', 'photos');
srcBox.dataset.photosTools = '';
srcBox.innerHTML = `<select class="photos-view-select" data-photos-view aria-label="사진 보기" aria-controls="photosRoot">${viewOptions}</select><select class="photos-filter" data-photos-filter aria-label="거르기">${filterOptions}</select><span class="photos-sp" aria-hidden="true"></span>`
  + `<button type="button" class="icon-btn photos-head-ic photos-newest" data-photos-newest aria-label="최신으로" title="최신으로" hidden>${NEWEST_SVG}</button>`
  + `<button type="button" class="photos-head-ic photos-burst" data-photos-burst aria-pressed="true" aria-label="연속 사진 묶어 보기" title="연속 사진 묶어 보기">${BURST_SVG}</button>`
  + `<button type="button" class="photos-head-ic photos-sort" data-photos-sort aria-haspopup="true" aria-expanded="false">${SORT_SVG}</button>`
  + `<button type="button" class="photos-head-ic photos-src-pick" data-photos-src-pick aria-haspopup="true" aria-expanded="false" aria-label="가져올 곳" title="가져올 곳"><span class="photos-src-now" data-photos-src-now></span></button>`
  + `<button type="button" class="photos-head-ic photos-head-more" data-photos-head-more data-ctx="screen" aria-haspopup="true" aria-expanded="false" aria-label="사진 메뉴" title="사진 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button>`;
const h$ = sel => srcBox.querySelector(sel);
// 요청 4203번: 이 머리 줄(폰 앱 머리 줄·PC 화면 안 첫 줄)은 아래로 밀면 사라지고 위로 조금 밀면 맨 위에 붙어 다시 보인다(공용 screen-head-reveal.js).
// 고르는 중(위 고르기 막대)에는 새로 보이지 않는다. 화면에 들어올 때 on, 나갈 때 off.
const headReveal = createScreenHeadReveal('photos', {picking:() => select.active});
// 요청 4203번(검증 12/18): 접은 폴드(344)·좁은 폰에서는 묶어 보기 단추까지 한 줄에 서면 화면 이름과 고르기 상자가 한 글자만 남는다.
// 단추가 가장 많은 [사진] 보기에서만 덜 쓰는 둘(순서·가져올 곳)을 ⋯ 메뉴 줄로 넣는다 — 보이기는 paintTools 한 곳이 정하고, 폭은 photos.css 같은 이름 규칙과 같은 값.
const TIGHT = window.matchMedia('(max-width:380px)');
// 요청 5426: 380보다 넓은 폰도 출처가 셋이거나 거르기 이름이 길거나 글꼴이 넓으면 한 줄에 안 들어간다 — 그때도 같은 둘을 ⋯ 안으로(fitHead가 폭을 재어 정한다).
let headOver = false;
const tucked = () => (TIGHT.matches || headOver) && tab === 'all';
let srcMenu = null, headMenu = null; // 가져올 곳·⋯ 메뉴는 아래(다른 작은 메뉴들 뒤)에서 만든다. 그 전 처음 그리기에서는 건너뛴다.
root.innerHTML = `<div class="photos-sel kptu-selbar" data-photos-sel role="toolbar" aria-label="선택한 사진" hidden>${sbCloseHtml('data-photos-sel-off', '선택 끝내기')}<span class="kptu-sb-count" data-photos-sel-count>0개 선택됨</span>${sbAllHtml({attrs: 'data-photos-sel-all'})}</div><div class="photos-sel kptu-selbar" data-photos-fsel role="toolbar" aria-label="선택한 폴더" hidden>${sbCloseHtml('data-photos-fsel-off', '선택 끝내기')}<span class="kptu-sb-count" data-photos-fsel-count>0개 선택됨</span></div><form class="photos-name" data-photos-name hidden><input type="text" data-photos-name-input autocomplete="off" enterkeyhint="done" maxlength="200"><button type="submit" class="mini" data-photos-name-ok>만들기</button><button type="button" class="mini photos-name-x" data-photos-name-cancel aria-label="닫기">×</button></form><p class="photos-note" data-photos-note role="status"></p><div class="photos-od" data-photos-od></div><div class="photos-body" data-photos-body></div><div class="photos-rail" data-photos-rail role="slider" tabindex="0" aria-label="달 빠른 이동" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0" aria-valuetext="" hidden><span class="photos-rail-thumb" data-photos-rail-thumb></span><span class="photos-rail-mark" data-photos-rail-mark aria-hidden="true" hidden></span><span class="photos-rail-bubble" data-photos-rail-bubble aria-hidden="true" hidden></span></div><div class="photos-act kptu-actbar kptu-actbar-icon" data-photos-act role="group" aria-label="선택한 사진" hidden>${photoActButtons(['personMove', 'personNot'], id => `data-photos-act-${id.toLowerCase()}`)}${photoActButtons(PHOTO_MENUS.selectBar, id => `data-photos-act-${id}`)}</div><div class="photos-act kptu-actbar" data-photos-fact role="group" aria-label="선택한 폴더" hidden><button type="button" class="kptu-act" data-photos-fact-enter>들어가기</button><button type="button" class="kptu-act" data-photos-fact-move>${actInner(ACT_ICON.move,'옮기기')}</button><button type="button" class="kptu-act" data-photos-fact-sw>끄기</button><button type="button" class="kptu-act" data-photos-fact-more aria-label="폴더 메뉴">${actInner(ACT_ICON.more,'메뉴')}</button></div><div class="photos-act kptu-actbar kptu-actbar-icon" data-photos-trash-act role="group" aria-label="선택한 휴지통 사진" hidden><button type="button" class="kptu-act" data-photos-restore>${actInner(ACT_ICON.restore,'되살리기')}</button><button type="button" class="kptu-act kptu-act-danger" data-photos-purge>${actInner(ACT_ICON.delete,'영구 삭제')}</button></div>`;
const $ = sel => root.querySelector(sel);
const body = $('[data-photos-body]'), noteEl = $('[data-photos-note]'), odHost = $('[data-photos-od]');
const rail = $('[data-photos-rail]'), bubble = $('[data-photos-rail-bubble]'), thumb = $('[data-photos-rail-thumb]'), railMark = $('[data-photos-rail-mark]');

const OD_NONE = {configured:false, connected:false, folder:null, canDelete:false};
let owner = ownerScope(rt), run = 0;
let od = {...OD_NONE}, odFault = false, odReady = false, odMessage = '';
let tab = 'all', filter = 'all', colsSaved = null, prefsRead = false, sort = DEFAULT_SORT, burst = true;
// S70-57: 맨 위 칸 '사진에서 찾기' = 보이는 사진 칸(그림 이름)·앨범 이름 거르기. 화면 메모리만(새 서버 찾기 없음).
// photoQ = 다듬은 소문자 글자(빈 글자 = 거르지 않음), photoQRaw = 칸에 친 그대로.
let photoQ = '', photoQRaw = '';
let entering = false; // true = 화면에 들어와 연결 상태를 아직 모름(enter) — 알게 되면 render()가 한 번에 그린다
let srcProblem = false; // 켠 출처 중 권한·오류 문제가 있는지(paintSources가 적음)
// S70-67 SEARCH-비슷한것찾기: 공용 판정(띄어쓰기 무시·오타·초성·앞부분, 비슷한 말).
const photoFinder = finderOf('photos', () => photoQRaw);
const hitText = text => !photoQ || !!photoFinder().hit(String(text ?? ''));
// S71-21 PHOTO-내용찾기 ②(설계 docs/design/photo-content-search.md 6절 ③): 이름 || 사진 설명 색인. 색인은 서버 content-find(운영자 기능 photo_content만,
// 서버가 다시 막음)가 걸린 구글 드라이브 파일 id만 돌려준다(설명 글은 화면에 오지 않음). contentIds = 지금 찾는 글(contentQ)에 걸린 id, 이 화면 메모리만.
// 기능 키가 없으면 부르지 않는다 = 지금과 같이 이름만. 설명으로만 걸린 칸에는 작은 '설명으로 찾음' 표시(cell·cellLabel).
let contentQ = '', contentIds = new Set(), contentHits = [], contentSig = '', contentTimer = 0, contentRun = 0, contentOff = false, hitsAdded = 0;
const CONTENT_WAIT_MS = 400;
const byContentSelf = item => (contentQ === photoQ && !!item?.gdId && contentIds.has(item.gdId)) || byDesc(item);
// PHO1(요청 3652번 ②): 같은 사진이 한 장으로 합쳐 보이면 숨은 사본(copyMap)의 설명·색인으로도 걸린다. contentTwins = 서버가 준 걸린 칸의 보이는 짝(withHits).
const byContent = item => !!photoQ && (byContentSelf(item) || contentTwins.has(item?.id) || copiesOf(item, copyMap).some(byContentSelf));
// S71-62 PHOTO-설명: 이 화면에서 읽거나 저장한 설명(드라이브 id → 글, 화면 메모리만). 저장 직후 드라이브 색인을 기다리지 않고 바로 찾기에 잡히게.
const descById = new Map();
const descOf = item => (item?.kind === 'gdrive' && item.gdId ? descById.get(item.gdId) || '' : '');
const byDesc = item => { const d = descOf(item); return !!d && hitText(d); };
// S73-129 PHOTO-찾는말 ③(사용자 11/30 "애초에 내 폰에 있는 파일을 뭘 받고 말고 하는지 모르겠음", 설계 docs/design/photo-search-index.md 5절, 결정 장부 Q7):
// 찾기는 받아 둔 칸이 아니라 사진 전체에서 서버가 한 번에 — app_photo_find(찾는 말·앨범 이름, 주인 RLS) + 구글 드라이브 글자 찾기(content-find·drive-find).
// 걸린 사진만 받아(원드라이브 = library 고른 id, 폰 = 앱 다리 ids) 받은 칸에 더해 그린다(withHits). [더 찾기] 없음, 밑 줄 '찾은 사진 N장'.
// PHOTOFIND(사용자 12/20 "키워드 검색 시 줄을 내려서 옛날로 가는게 안되는 듯"): 원인(사실) — 서버는 한 번에 2000장까지만 주는데 한 번만 물었고,
// 찾는 중에는 밑 줄이 보여도 더 받지 않게(watchFoot) 되어 있어 그 뒤 옛 사진으로 갈 길이 없었다. 또 2000장을 다 받은 뒤에야 한꺼번에 그렸다.
// 고침: found(photo-find-walk.mjs) 하나가 열쇠는 뒤에서 끝까지, 사진 칸은 내려가는 만큼 묶음으로 받는다. 아직 이어지지 않은 날의 칸은 보이지 않는다(withHits).
// 이름으로 거르기(hitText)는 아직 받은 칸에만 남는다: 폰 사진 이름은 폰 앱에 '찾기' 요청이 없고(설계 ③-앱, 앱 새 판),
// 원드라이브·구글 드라이브 이름 찾기 문(설계 5-1 ②-b, Edge)도 아직 없어서다 — 서버 찾기와 겹치는 일이 아니라 그 사이 메우기.
// found = 지금 찾기의 결과 목록(열쇠·받은 칸·어디까지 이어 받았나). 이 화면 메모리만.
// V91-PS1(이슈 3829번): found.failed = 서버 찾기(또는 걸린 사진 받기)를 못 함 — 밑 줄이 '맞는 사진이 없어요' 대신 '사진을 찾지 못했어요 [다시]'.
// wordTwins = 찾는 말로 걸린 사진이 목록에서 다른 출처의 같은 사진 칸으로 보일 때 그 보이는 칸 id(withHits가 정함). 찾는 말은 폰 사진 열쇠에
// 붙는데 목록은 원드라이브 사본을 보이므로, 사본도 걸린 칸으로 본다.
let found = null, foundBar = [], wordSig = '', wordRun = 0, wordTimer = 0, wordBusy = false, wordTwins = new Set(), contentTwins = new Set();
const wordKeyOf = item => `${item?.source}\u0000${item?.key}`;
const byWord = item => { if (!photoQ) return false; const keys = found?.keys(); return !!keys?.has(wordKeyOf(item)) || wordTwins.has(item?.id) || (!!keys && copiesOf(item, copyMap).some(c => keys.has(wordKeyOf(c)))); };
const photoHit = item => byWord(item) || hitText(item?.name) || byContent(item);
const wordOnly = item => !found?.who && byWord(item) && !hitText(item?.name);
const contentOnly = item => !wordOnly(item) && byContent(item) && !hitText(item?.name);
const FIND_FAILED = 'PHOTO_FIND'; // 서버 찾기를 못 함(사진 칸을 못 받은 것과 구분 — 까닭 글 없이 '사진을 찾지 못했어요')
const asked = p => p.catch(() => { throw new Error(FIND_FAILED); });
const foundFail = () => { const e = found?.failed?.error; return e ? {reason:e.message === FIND_FAILED ? '' : readErrorText(e)} : null; };
// 찾는 글(비슷한 말 포함)이 바뀌면 묻는다. 답이 오면 그 사진만 받아 더하고 다시 그린다. 실패하면 이름·설명 찾기만 남는다.
// 같은 글을 다시 물을 때(비슷한 말이 뒤늦게 옴·찾는 말을 고침)는 보던 결과를 그대로 두고, 새 답을 보던 날까지 받은 뒤 한 번에 바꾼다(앞자리로 튀지 않게).
// fresh = 순서·가져올 곳이 바뀌어 처음부터.
// PHOTOFIND 준비 전 찾기(요청 4838번 검사에서 본 것): 원드라이브·폰이 준비됐는지 아직 모를 때(findHold) 친 말은 묻지 않고 '기다림'으로 둔다 — 전에는 쓸 수 있는 곳이 없다고
// 보고 그 말을 버렸고, 준비된 뒤 다시 묻는 곳이 없어 결과가 영영 안 나왔다. 화면을 그릴 때(renderNow)마다 이 함수를 부르므로 준비되면 그때 친 글로 묻는다.
// 같은 글 + 같은 쓸 수 있는 곳(sig)이면 다시 묻지 않는다 — 연결을 못 읽었다가 [다시]로 읽은 때처럼 쓸 수 있는 곳이 늘면 다시 묻는다.
// 구글 드라이브 답만 늦으면 기다리지 않는다: 원드라이브·폰에서 먼저 찾아 보이고, 드라이브 몫은 드라이브 글자 찾기(askContent)와 목록이 나중에 칸으로 더한다.
// 그래서 드라이브를 쓸 수 있게 된 것만으로는 찾는 말을 다시 묻지 않는다(찾는 말 답에는 드라이브 열쇠가 이미 들어 있다). 원드라이브도 폰도 못 쓰면 드라이브 답을 기다린다.
// findLate = 드라이브 답이 오기 전에 친 말 — 맞는 사진이 없을 때 '없어요'는 드라이브 몫까지 끝난 뒤에만(driveLeft).
let localWait = false, gdAsking = 0, findLate = false, contentBusy = false, listStale = false;
const gdWaiting = () => gdAsking > 0 && !gd.checked;
// 요청 4854번: 드라이브 답만 남았고 드라이브를 켜 둔 동안 — 먼저 그린 목록 밑 줄은 '없어요/끝'이 아니라 기다림 줄(드라이브 사진이 제자리에 더해질 자리).
const gdPending = () => gdWaiting() && sources.gdrive;
const findHold = () => localWait || (gdWaiting() && !anyUse()) || people.wait(); // people.wait(): 이름 목록을 알 때까지(photos-people-link.js)
const driveLeft = () => findLate && (gdWaiting() || contentBusy || !!loading);
const findUse = () => ({onedrive:ready(), phone:phoneUsable(), gdrive:gdUsable()});
function askWords({force = false, fresh = false} = {}) {
  const q = photoQ, f = photoFinder(), also = f.also || [], period = f.period || null;
  const sig = q ? `${q}\u0000${also.join('\u0001')}\u0000${period?.from || ''}~${period?.to || ''}\u0000${ready()},${phoneUsable()}\u0000${JSON.stringify(people.split())}` : '';
  if (q && sig === wordSig && !force && !fresh) return;
  clearTimeout(wordTimer);
  const my = ++wordRun, old = !fresh && q && found?.q === q && found.front !== undefined ? found : null;
  wordSig = sig;
  if (!old) { found = null; foundBar = []; }
  if (!q || findHold() || !anyUse()) { wordBusy = !!q && findHold() && !old; wordSig = ''; return; }
  wordBusy = !old;
  wordTimer = setTimeout(async () => {
    const knownGd = new Set([...gdItems, ...contentHits].map(x => x.key)), use = findUse();
    const alive = () => my === wordRun, sort = listSort(), who = people.split();
    const next = createFound({
      ...(who ? people.query(who) : {queries:findQueries(photoQRaw, {also, period}), find:x => asked(findPhotoWords(rt, x)), dayKeys:(x, day) => asked(readDayKeys(rt, x, day))}),
      fetch:list => wordItems(list, () => !alive()), usable:x => use[x.source] && (x.source !== 'gdrive' || knownGd.has(x.key)),
      order:sort === DEFAULT_SORT ? 'desc' : sortByDay(sort) ? 'asc' : 'all', cache:old?.cache, onWalk:() => { if (alive() && found === next) paintFound(); },
    });
    next.q = q; next.who = !!who; // 이름으로 찾은 사진에는 '찾는 말' 딱지를 붙이지 않는다
    await next.more(old ? {until:old.front === null ? null : old.front} : {});
    if (!alive()) return;
    if (old && next.failed) { wordSig = ''; return; } // 다시 묻기가 안 되면 보던 결과 그대로
    found = next; wordBusy = false;
    next.big = !next.done || !!old?.big; foundBar = monthBar(next.months());
    remerge();
    if (old && tab === 'all') keepAnchor(() => paintList()); else repaintShown();
    void next.sweep();
  }, CONTENT_WAIT_MS);
}
// 아래로 내려가면(또는 날짜 막대로 옛 달에 가면) 다음 묶음.
async function moreFound(opts) {
  const f = found; if (!f || f.done) return;
  await f.more(opts);
  if (found !== f || f.loading) return;
  remerge();
  if (tab === 'all') paintList();
}
// 모두 찾은 수: 지금 보이는 칸 + 아직 안 받은 열쇠. 걸린 사진을 다 세기 전이면 '넘게', 두 곳에 있는 같은 사진은 받으면서 한 장으로 합치므로 그 전에는 '약'.
function foundCount(shown) {
  if (!found || found.done) return foundText(shown);
  return foundText(shown + found.rest(), {more:!found.walked(), about:found.sources() > 1});
}
let shownCount = 0;
function paintFound({rail: again = true} = {}) {
  if (tab !== 'all' || !photoQ || !found) return;
  if (again) foundBar = monthBar(found.months());
  const el = body.querySelector('[data-photos-found]');
  if (el) { const t = filter === 'all' || found.done ? foundCount(shownCount) : ''; if (el.textContent !== t) el.textContent = t; }
  if (railDrag) return;
  if (again) paintRail();
  railSync();
}
// 걸린 열쇠 → 사진 칸. 원드라이브·폰은 앨범과 같은 길(itemsByKeys), 구글 드라이브는 이 화면이 이미 아는 칸(목록·글자 찾기 답)에서.
async function wordItems(list, gone) {
  const by = keysBySource(list);
  const out = await itemsByKeys({onedrive:by.onedrive, phone:by.phone}, {sort:listSort(), gone});
  if (by.gdrive.length && gdUsable()) {
    const known = new Map([...gdItems, ...contentHits].map(x => [x.key, x]));
    for (const k of by.gdrive) { const it = known.get(k); if (it) out.push(it); }
  }
  return out;
}
// 친 글이 바뀌면 지난 결과는 바로 버리고, 손을 잠깐 멈춘 뒤 한 번 묻는다. 답이 왔을 때 글이 그대로면 그때 다시 그린다.
// 화면을 그릴 때(again)는 글이나 구글 드라이브를 쓸 수 있는지가 달라졌을 때만 다시 묻는다(askWords와 같은 규칙).
function askContent({again = false} = {}) {
  const sig = photoQ && !findHold() ? `${photoQ}\u0000${gdUsable()}` : '';
  if (again && sig === contentSig) return;
  contentSig = sig; contentBusy = false;
  clearTimeout(contentTimer);
  const q = photoQ, my = ++contentRun;
  if (contentQ !== q) { contentQ = ''; contentIds = new Set(); contentHits = []; }
  if (!q || findHold() || contentOff || people.inside()) return;
  contentBusy = true;
  contentTimer = setTimeout(async () => {
    try {
      const d = await gdContentFind(rt, q, {drive:gdUsable()}).finally(() => { if (my === contentRun) contentBusy = false; }); // 기능 키가 없고 구글 드라이브를 못 쓰면 null(서버에 묻지 않음)
      if (!d || my !== contentRun || q !== photoQ) return;
      contentQ = q; contentIds = new Set(Array.isArray(d?.ids) ? d.ids.filter(id => typeof id === 'string') : []);
      contentHits = Array.isArray(d?.items) ? d.items.map(gdriveToItem).filter(it => it && contentIds.has(it.gdId)) : [];
      if (contentHits.length) remerge();
      if (contentIds.size) { if (tab === 'all') keepAnchor(() => paintList()); else repaintShown(); } // 이미 나온 칸은 두고 걸린 칸만 더한다
      if (found?.keys().size && contentHits.length) askWords({force:true}); // 걸린 구글 드라이브 사진 칸을 이제 안다
    } catch (e) {
      if (Number(e?.status) === 403) contentOff = true; // 서버가 이 작업공간을 허용하지 않음 — 이 화면에서는 다시 묻지 않는다.
    } finally { if (my === contentRun && findLate && tab === 'all' && body.querySelector('[data-photos-list]')) paintList(); } // 드라이브 몫이 끝났으면 밑 줄을 정한다
  }, CONTENT_WAIT_MS);
}
// [달력]·월·연 보기는 그림 칸이 없어 치면 [사진] 일 보기로 바꿔 맞는 칸을 보인다(기억해 둔 크기 단계는 그대로 — 저장하지 않음).
registerScreenFind('photos', {label:'사진에서 찾기', meaning:() => !people.wait() && !people.inside(), active:() => window.KPTURouter?.current === 'photos', value:() => photoQRaw,
  apply:(raw, {again} = {}) => {
    photoQRaw = String(raw ?? '');
    const q = photoQRaw.trim().toLowerCase();
    if (q === photoQ && !again) return;
    photoQ = q; if (!again) findLate = !!q && gdWaiting();
    if (!q && listStale) { listStale = false; resetList(); if (tab === 'all') { askContent(); askWords(); render(); return; } } // 찾는 동안 미뤄 둔 목록 새로 받기
    askContent();
    askWords();
    remerge(); // 지난 찾기로 더한 칸(withHits)을 버린다
    if (q && (tab === 'calendar' || tab === MAP_TAB)) { level = 'day'; setTab('all'); return; }
    if (q && tab === 'all' && level !== 'day') { level = 'day'; render(); return; }
    repaintShown();
  }});
// [사진] 목록: items(최신순), next(다음 쪽 cursor), from(막대·달력으로 건너뛴 시작 {cursor, label} 또는 null = 최신부터).
// PHO1(요청 3652번 ①): copyMap = 보이는 칸 id → 같은 사진이라 합쳐져 숨은 다른 출처 칸들(mergeSources copies). 정보 칸 '출처'·지우기 안내·찾기가 같이 쓴다. 화면 메모리만.
let copyMap = new Map();
let items = [], next = null, ended = false, loading = null, failed = '', from = null, rendered = 0, renderedIds = [];
// S71-64 PHOTO-위로넘기기: 달·날로 건너뛰면(from) 아래(더 옛날)는 loadMore, 위(더 최근)는 loadUp이 받는다.
// up.cursor = 지금까지 받은 맨 위 경계(그 시각보다 앞 사진만 받음, null = 맨 위 최신까지 받음). ready는 건너뛴 자리로 스크롤한 뒤.
let up = null, upIo = null;
// PHOTO-출처 ①: 출처마다 받은 것(odList·phList)을 섞은 것이 items다(mergeSources). hidden = 지우는 중(되돌리기 시간)이라 빼 둔 칸 id.
let odList = [], odEnded = false, phList = [], phNext = 0, phEnded = false;
const hidden = new Set();
// S53-3 PHOTO-폰불러오기느림: srcBusy = 지금 첫 답을 기다리는 출처, srcStalled = 못 받고 멈춘 출처(둘 다 아직 한 장도 없으면 다른 출처를 막지 않음, mergeSources late).
// edge = 이미 보인 마지막 칸(늦은 출처가 와도 그린 칸이 사라지지 않게, mergeSources floor). 모두 이 화면 메모리만.
const srcBusy = new Set(), srcStalled = new Set();
let edge = null;
let sources = parseSources(null), phStarItems = null;
// S46-24 ④ 구글 드라이브: gd(칩을 보일지·권한 문제·켠 폴더 수), [사진] 출처 목록 gdItems(gdCursor = 서버 다음 쪽 기준), [폴더] 층 gdLevels(부모 id → 그 안 폴더),
//   gdAt(고른 구글 드라이브 폴더 id, 'root' = 맨 위, null = 밖), gdOpen(PC 나무에서 펼친 폴더), 그 폴더 사진 gdFItems. 모두 이 화면 메모리만(서버가 원본).
//   PHOTO-드라이브폴더통일: 위치 줄·나무는 연 층(gdLevels)으로 만든 원드라이브와 같은 나무 모양(gdTree)에서 계산한다.
let gd = {allowed:false, problem:'', foldersOn:0, checked:false}, gdItems = [], gdEnded = false, gdCursor = null, gdSyncAt = 0, gdSyncing = false, gdPlayUrl = '';
const gdLevels = new Map(), gdLevelLoading = new Map(), gdLevelFailed = new Map(), gdOpen = new Set();
// FILES-폰폴더위로 ⑤: '그 폴더만'에서 하위 폴더를 눌러 한 단계씩 내려온 길(folder-walk.mjs, 파일·노트·자료실과 같은 규칙). 화면 메모리만.
let fxWalk = [];
let gdAt = null, gdFFor = null, gdFItems = [], gdFLoading = null, gdFFailed = '';
// PHOTO-폴더스위치: 끈 폰 폴더(view_prefs.phone_folders_off, 서버). 앱 0.4.1+만 스위치·바꾸기(phone.state().hide·ops).
// PHOTO-빈폰폴더(요청 4195): 만든 새 폰 폴더(사진을 옮겨 넣기 전 — 폰 사진첩에는 아직 없음)는 서버 화면 기억 view_prefs.phone_folders_new(경로 배열).
//   pNewMem = 이번 접속에서 바꾼 값(서버가 거절해도 — DB 적용 전 — 이번 접속은 보이게). null이면 서버 값. 기기 저장 없음.
let phoneOff = new Set(), pNewMem = null, manageAsked = false;
const phone = phonePhotos();
let level = 'day', bar = [], barFor = null, monthsFor = '', calCursor = null, calData = new Map(), tabLayer = null, dayLayer = null, syncing = false, syncAt = 0;
let trash = null, trashFailed = '', trashBusy = false;
// S48-17 PHOTO-지우기두갈래: '폰 공간만 비우기'로 비운 사진(서버 kept-list → 원드라이브 칸 + kept 표시). null = 아직 안 읽음. 폰 앱 + 원드라이브 연결일 때만.
let kept = null, keptLoading = null;
// [폴더]: tree(서버 folders-tree), at(보는 폴더 id), openSet(PC 나무에서 펼친 폴더, 화면 기억만), 그 폴더 사진 fItems(fFor = 어느 폴더 것인지).
// FILES-기억목록(요청 4266): treeStale = 가진 폴더 나무(서버 색인에서 받은 것)를 먼저 보이고 뒤에서 다시 받아야 함(지우기·새로 고침 뒤).
let treeStale = false;
let tree = null, treeFailed = '', treeLoading = null, at = null, fFor = null, fItems = [], fNext = null, fEnded = false, fLoading = null, fFailed = '', folderLayer = null, busy = false;
const openSet = new Set();
// FOLDER-나무새기준 ③: 폰 [폴더] 첫 화면 나무 — 펼친 폴더(열쇠 'o:원드라이브 id'·'p:폰 폴더 id'), 접은 상자, 폴더 안 처음 몇 장(열쇠 → {items, state}),
// 맨 위 폴더만 보기(fxTopFocus), 두 손가락으로 그 폴더만 보기 전 화면 위치(fxBack). 모두 화면 메모리만(기기 저장 없음).
const fxOpen = new Set(), fxInline = new Map();
// PHOTO-폰폴더나무: 폰 경로 묶음 줄(사진이 직접 없는 중간 폴더)은 펼친 채 시작한다(안에 폴더만 있어 접혀 있으면 한 번 더 눌러야 지금까지 보이던 폴더가 보임). 접은 묶음만 기억(화면 메모리).
const fxGroupShut = new Set();
let fxTopFocus = false, fxBack = null;
// [폴더] 폰 묶음(PHOTO-출처모든칩): pFolders(앱 folders 읽기, null = 아직, false = 옛 앱이라 없음), pAt(보는 폰 폴더 relative_path 또는 null), 그 폴더 사진 pItems.
let pFolders = null, pFoldersFailed = '', pFoldersLoading = null, pAt = null, pFor = null, pItems = [], pNext = 0, pEnded = false, pLoading = null, pFailed = '';
// [앨범]: tags·links(서버), album(들어간 앨범 id 또는 null = 카드 목록), aItems(그 앨범 사진).
let tags = null, links = [], tagsFailed = '', tagsLoading = null, album = null, aFor = null, aItems = [], aLoading = null, aFailed = '', albumLayer = null;
// FOLD-넓은화면 C(S57-21, 요청함 11/06 01:18 ③ · 시안 docs/design/mockups/fold-wide-screens.html C): [폴더]의 '왼쪽 나무 | 오른쪽 사진'은 PC(1200px~)만.
// 폴드 펼침(600~1199px, 홈 두 단과 같은 폭)은 폰과 같은 첫 화면(저장소 상자 나무)을 표지 그림 카드 4칸으로 그린다(cardWide, 아래 fxOdRowsHtml).
// 앞 판은 761px부터 나무 | 사진이라 펼친 폴드(884px)에서 나무 칸이 좁아 폴더 이름이 잘렸다.
const TREE_WIDE = globalThis.matchMedia?.('(min-width:1200px)');
const treeWide = () => !!TREE_WIDE?.matches;
const CARD_WIDE = globalThis.matchMedia?.(SPLIT_QUERY);
const cardWide = () => !treeWide() && !!CARD_WIDE?.matches;
const starSet = new Set(), starDay = new Map(), starBusy = new Set();
let starsReady = null;
const isStarred = item => starSet.has(starKey(item.source, item.key));
const select = createSelectMode({layer:'photos-select', onBack:() => paintSelect()});
// PHOTO-폰폴더나무·꾹끌기 C(P4): 사진 폴더 줄 꾹 누르기 = 그 폴더 고르기(메뉴는 ⋮로만). 열쇠 = fxKey('o'|'p'|'g', id). 사진 고르기와 따로(한쪽을 켜면 다른 쪽은 끔).
const fsel = createSelectMode({layer:'photos-folder-select', onBack:() => paintFolderPick()});
const thisMonth = () => { const p = seoulParts(new Date()); return {year:p.year, month:p.month}; };
const current = r => r === run && owner === ownerScope(rt);
const note = text => { noteEl.textContent = text || ''; };
const ready = () => odReady && od.connected && !!od.folder;
// 이번 [사진]·[달력]에서 실제로 읽는 출처(켜짐 + 쓸 수 있음).
const phoneUsable = () => phone.available() && !!phone.state().key;
const gdUsable = () => gd.allowed && !gd.problem;
// 구글 드라이브 출처가 켜졌나(S62-11: 칩은 모두에게). 권한·연결 문제가 있어도 켜진 것으로 본다(안내 한 줄을 보이려고).
const gdOn = () => sources.gdrive && gd.allowed;
const useSrc = () => activeSources(sources, {onedrive:ready(), phone:phoneUsable(), gdrive:gdUsable()});
const anyUse = () => { const u = useSrc(); return u.onedrive || u.phone || u.gdrive; };
const marks = () => activeCount(useSrc()) >= 2;
// [사진]에 구글 드라이브를 섞는 거르기(별표·스크린샷은 아직 원드라이브·폰만).
const gdFilterOk = () => filter === 'all' || filter === 'video';
// PHOTO-출처모든칩: 폰 사진 출처가 켜졌나(앱이 폰 사진을 지원할 때만, PC는 늘 꺼짐). 모두 꺼지면 모든 칩이 한 줄 안내.
const phoneOn = () => sources.phone && phone.available();
// 끈 폰 폴더를 읽기에 붙인다(옛 앱은 phone-photos.js가 붙이지 않음).
// S48-31: 읽기 전에 폰 폴더를 아는 폴더와 맞춰 본다(새 폰 폴더는 꺼진 채, phone-folders-sync.js). 5분에 한 번만 폴더를 다시 읽는다.
// S53-3 PHOTO-폰불러오기느림: 맞춰 보기는 잠깐(QUICK_MS)만 기다린다. 늦으면 지금 끈 목록으로 먼저 읽고, 끝나 새로 끈 폴더가 생기면 아래 onPhoneFoldersLateAdded가 다시 읽는다.
// 단계별 걸린 시간 기록(개발자 도구 Performance 또는 performance.getEntriesByType('measure')로 본다). 단계 이름만 — 사진·폴더·파일 이름은 쓰지 않는다. 기기 저장 없음.
const stepTime = (name, t0) => { try { globalThis.performance?.measure?.(`kptu-photos ${name}`, {start:t0, end:globalThis.performance.now()}); } catch { /* 기록 실패는 무시 */ } };
const stepStart = () => globalThis.performance?.now?.() ?? 0;
async function hideArg() {
  const t0 = stepStart();
  const s = await quickPhoneFolders(phone);
  stepTime(s ? 'phone-folders-sync' : 'phone-folders-sync-late', t0);
  if (s?.added.length) phoneOff = new Set(s.off);
  return {hide:[...phoneOff]};
}
onPhoneFoldersLateAdded(s => {
  phoneOff = new Set(s.off); phoneOffChanged();
  if (window.KPTURouter?.current !== 'photos') return;
  if (tab === 'folders') renderFolders(); else render();
});
const phoneSw = () => phone.state().hide === true;
const phoneOps = () => phone.state().ops === true;
const noSource = () => !sources.onedrive && !phoneOn() && !gdOn();
const NO_SOURCE_HTML = '<p class="photos-muted" data-photos-no-source>위 출처 아이콘을 켜 주세요.</p>';
// S47-16 PHOTO-폰지우기안전장치(요청함 10/31 22:52): [폰 공간만 비우기]·[나머지 지우기]는 원드라이브 사본이 지금도 있는(같은 파일·크기) 사진만 지운다.
// 서버가 사본을 다시 확인하고(copy-check — S56-46부터 크기에 종류·가로세로·찍은 시각까지, copyCheckPair), 확인된 것만 폰 휴지통으로 보낸 뒤 지운 기록(폰 사진 번호·사본 id)을 서버에 남긴다(trash-log).
// 짝 [{item, copyId}] → 서버가 사본을 다시 확인 → {list(확인된 폰 칸), copyOf(칸 id → 사본 id), kept(남긴 이유 글)}. missing = 짝도 없던 폰 사진 수.
async function copyChecked(pairs, missing = 0) {
  const ok = new Set(), seen = {missing, unsure:0};
  for (let i = 0; i < pairs.length; i += COPY_BATCH) {
    const part = pairs.slice(i, i + COPY_BATCH);
    let res;
    try { res = await odCopyCheck(rt, part.map(x => copyCheckPair(x.item, x.copyId))); }
    catch { res = {ok:[], missing:[], unsure:part.map(x => x.copyId)}; }
    const good = new Set(res.ok), bad = new Set(res.missing);
    for (const x of part) { if (good.has(x.copyId)) ok.add(x.item.id); else if (bad.has(x.copyId)) seen.missing++; else seen.unsure++; }
  }
  const copyOf = new Map(pairs.filter(x => ok.has(x.item.id)).map(x => [x.item.id, x.copyId]));
  return {list:pairs.map(x => x.item).filter(x => copyOf.has(x.id)), copyOf, kept:keptText(seen.missing, seen.unsure)};
}
// 확인된 폰 사진을 폰 휴지통으로(200장씩, 폰이 확인 창) + 지운 기록(keep = 목록에 남김). → {gone(칸 id), logFail}
async function trashLogged(list, copyOf, {keep}) {
  const gone = [];
  let logFail = false, error = '';
  for (let i = 0; i < list.length; i += 200) {
    const part = list.slice(i, i + 200);
    const res = await phone.trash(part);
    if (!res.ok) { error = res.error || ''; break; }
    gone.push(...part.map(x => x.id));
    if (copyOf) {
      const rows = keepLogRows(part, copyOf, {keep});
      for (let k = 0; k < rows.length; k += LOG_BATCH) { try { await odTrashLog(rt, rows.slice(k, k + LOG_BATCH)); } catch { logFail = true; } }
    }
  }
  return {gone, logFail, error};
}
// ---- S52-06 PHOTO-폰지우기안전장치(사용자 11/07 '모두 추천대로' — 3-① A) ----
// 폰 원본을 지우는 모든 길이 지나는 문: 원드라이브 사본 짝 → 서버가 사본을 다시 확인(copy-check) → 확인된 것만 기본으로 지운다.
// 백업 없음(짝 없음·서버가 못 찾음·확인 못 함)은 따로 세어 체크 한 줄로만 함께 지운다. 지우기 전 개수·용량 요약 확인 한 번. 폰 휴지통(30일 되살림)으로만.
// 사본 확인을 DEL_CHECK_MS 안에 못 끝내면 확인 못 함(= 백업 없음)으로 본다.
const delWithin = (p, fallback) => { let t = 0; return Promise.race([p, new Promise(ok => { t = setTimeout(() => ok(fallback), DEL_CHECK_MS); })]).finally(() => clearTimeout(t)); };
const checkedWithin = (pairs, missing) => delWithin(copyChecked(pairs, missing), {list:[], copyOf:new Map(), kept:''});
// ---- 요청 4249 PHOTO-지우기바로(사용자 결정 "일단 반응 빠릿 후 백그라운드 처리") ----
// 확인·고르기 창은 이 화면이 이미 가진 짝(copyMap, knownPairs)으로 바로 그리고, 서버·폰에 묻는 일(짝 찾기·사본 확인·폰 휴지통·원드라이브 휴지통)은
// 누른 뒤 뒤에서 한다. 지울 칸은 누르는 즉시 목록에서 빼고(takeLater), 못 지운 칸만 제자리로 되돌리고 한 줄로 알린다.
// knownHere = 폰·원드라이브를 함께 섞은 [사진] 목록의 칸인가(그러면 copyMap이 짝 있음·없음의 답). 폴더 보기·한 출처만 켠 보기는 '아직 모름'.
const knownHere = () => {
  const u = useSrc();
  if (!u.phone || !u.onedrive) return () => false;
  const ids = new Set(items.map(x => x.id));
  return x => ids.has(x.id);
};
// 아직 모르는 칸의 짝을 찾는다(찍은 시각 근처만 읽기, DEL_CHECK_MS 안). 못 찾으면 null(settlePairs가 지우지 않는 쪽으로 본다).
async function findLater(k) {
  if (!k.unsurePhone.length && !k.unsureOd.length) return null;
  let stop = false;
  const got = await delWithin(pairCheck(k.unsurePhone, k.unsureOd, () => !stop), null);
  stop = true;
  return got;
}
// 고르는 동안 미리(prepDelete): 고른 칸 중 화면이 짝을 모르는 칸만 뒤에서 찾고(찍은 시각 근처 읽기) 서버 사본 확인까지 해 둔다.
// [삭제]를 누르면 창은 이 답(delKnown)과 copyMap으로 바로 그린다 — 아직 끝나지 않았으면 그 칸은 '모름'으로 그린다(창이 뜬 뒤 덮어쓰지 않음).
// delKnown: 칸 id → 짝 칸(폰 칸이면 원드라이브 사본, 원드라이브 칸이면 폰 원본) 또는 null(짝 없음). 서버가 확인한 답만 넣는다. 화면 메모리만, 고르기가 끝나면 비운다.
const delKnown = new Map();
const delCopies = {get:id => (delKnown.has(id) ? (delKnown.get(id) ? [delKnown.get(id)] : []) : copyMap.get(id))};
const delKnownHere = () => { const k = knownHere(); return x => k(x) || delKnown.has(x.id); };
const knownNow = all => knownPairs(all, delCopies, delKnownHere());
let prepTimer = 0, prepKey = '';
function prepDelete(list) {
  clearTimeout(prepTimer);
  if (!list) { delKnown.clear(); prepKey = ''; return; }
  if (!phone.usable || !ready() || !phone.state().trash || !list.length) return;
  prepTimer = setTimeout(() => void prepRun(list.slice(0, SELECT_MAX)), 150);
}
async function prepRun(list) {
  const k = knownNow(list);
  const key = [...k.unsurePhone, ...k.unsureOd].map(x => x.id).sort().join(',');
  if (!key || key === prepKey) return;
  prepKey = key;
  const o = owner, found = await findLater(k);
  if (o !== ownerScope(rt) || prepKey !== key) return;
  const cand = [];
  if (found?.pairs) { cand.push(...found.pairs.pairs.map(p => ({id:p.item.id, item:p.item, copy:p.copy, mate:p.copy}))); for (const x of found.pairs.noCopy) delKnown.set(x.id, null); }
  if (Array.isArray(found?.twins)) {
    const has = new Set(found.twins.map(p => p.copy.id));
    cand.push(...found.twins.map(p => ({id:p.copy.id, item:p.item, copy:p.copy, mate:p.item})));
    for (const x of k.unsureOd) if (!has.has(x.id)) delKnown.set(x.id, null);
  }
  for (let i = 0; i < cand.length; i += COPY_BATCH) {
    const part = cand.slice(i, i + COPY_BATCH);
    let res;
    try { res = await odCopyCheck(rt, part.map(x => copyCheckPair(x.item, x.copy.id))); } catch { continue; }
    if (o !== ownerScope(rt) || prepKey !== key) return;
    const good = new Set(res.ok), bad = new Set(res.missing);
    for (const x of part) { if (good.has(x.copy.id)) delKnown.set(x.id, x.mate); else if (bad.has(x.copy.id)) delKnown.set(x.id, null); }
  }
  prepKey = '';
}
// 뒤에서 하는 지우기는 하나씩 차례로(폰 앱 휴지통 요청이 겹쳐 '앞 작업 중'이 되지 않게). 누른 칸은 그 전에 이미 목록에서 빠져 있다.
let delQueue = Promise.resolve();
const delLater = job => { const p = delQueue.then(job, job); delQueue = p.catch(() => {}); return p; };
// 누른 칸을 지금 보기 목록에서 바로 뺀다. 답의 back(칸 id들) = 못 지운 칸을 제자리로(다른 보기로 옮겼으면 그 보기 목록으로).
function takeLater(ids) {
  const t0 = tab, t = takeItems(listFor(t0), ids);
  setListFor(t0, t.rest); calData.clear(); monthsFor = ''; phStarItems = null;
  if (tab === t0) repaintShown();
  if (photoStripOpen()) for (const id of ids) photoStripDrop(id); // 크게 보기(폴더 안 처음 몇 장 등 다른 목록이어도)에서도 바로 다음 장으로
  const back = keep => {
    const want = new Set(keep), list = t.taken.filter(x => want.has(x.item.id));
    if (!list.length) return 0;
    setListFor(t0, putItems(listFor(t0), list));
    if (tab === t0) repaintShown();
    return list.length;
  };
  return {taken:t.taken, back, tab:t0};
}
// 요청 4249: 폰 사진만 지우는 확인 창(S52-06 안전장치). 창은 바로(아는 짝으로 센 장수), 원드라이브 백업 확인은 누른 뒤 settle()에서.
// 답: null(취소) 또는 {settle() → {list(지울 폰 칸), copyOf(칸 id → 사본 id)}}. 백업 없음은 체크했을 때만 list에 든다.
async function phoneGate(anchor, list, {what = '사진'} = {}) {
  const k = ready() ? knownNow(list) : null;
  const cand = new Map((k?.pairs.pairs || []).map(p => [p.item.id, p.copy.id]));
  for (const x of k?.unsurePhone || []) cand.set(x.id, '');
  const split = backupSplit(list, cand), t = gateText(split, {what, why:k ? '' : '원드라이브가 연결되지 않아 백업을 확인하지 못했어요'});
  const check = t.check ? {label:t.check, checked:false} : null;
  if (!await askConfirm(anchor, {text:t.text, note:t.note, ok:'폰 휴지통으로', danger:true, check, needCheck:!split.ok.length})) return null;
  const withBare = !!check?.checked;
  return {settle:async () => {
    let copyOf = new Map();
    if (k) {
      const s = settlePairs(k, await findLater(k));
      if (s.pairs.pairs.length) ({copyOf} = await checkedWithin(s.pairs.pairs.map(x => ({item:x.item, copyId:x.copy.id})), s.pairs.noCopy.length));
    }
    const sp = backupSplit(list, copyOf);
    return {list:withBare ? [...sp.ok, ...sp.bare] : sp.ok, copyOf};
  }};
}
// ---- S48-17 PHOTO-지우기두갈래: 비운 사진 목록(kept) ----
// 읽기(폰 앱 + 원드라이브 연결일 때만). 실패하면 빈 목록으로 두고 다음에 다시(지우기·보기는 막지 않는다).
function ensureKept(force = false) {
  if (!phone.usable || !ready()) return Promise.resolve(kept || []);
  if (keptLoading) return keptLoading;
  if (kept && !force) return Promise.resolve(kept);
  const o = owner;
  const p = keptLoading = odKeptList(rt).then(rows => { if (o === ownerScope(rt)) kept = keptItems(rows); return kept || []; },
    () => { if (o === ownerScope(rt)) kept = kept || []; return kept || []; }).finally(() => { if (keptLoading === p) keptLoading = null; });
  return p;
}
// 폰 폴더 보기: 그 폴더에서 비운 사진을 섞는다(폴더 사진을 다 받기 전에는 받은 칸보다 앞인 것만).
const withKeptFolder = (list, id) => keptMerge(list, keptInFolder(kept, id).sort(sortCompare(sort)), pEnded, sortCompare(sort));
// 비운 사진 목록이 바뀌었다: 보이는 목록에 다시 섞는다.
function keptChanged() {
  if (tab === 'all' && !select.active) { remerge(); paintList({full:true}); }
  if (pAt !== null && pFor === pAt) { pItems = withKeptFolder(pItems, pAt); if (tab === 'folders' && gdAt === null) paintPhoneFolderGrid(); }
}
// 비운 기록 지우기(되돌림·완전히 지우기 뒤). 실패하면 다음 확인 때 서버가 사라짐으로 보고 정리한다.
async function dropKept(ids) {
  const list = (ids || []).filter(Boolean);
  if (!list.length) return true;
  const gone = new Set(list);
  if (kept) kept = kept.filter(k => !gone.has(k.keptId));
  try { await odKeptDrop(rt, list); return true; } catch { return false; }
}

// ---- 칸 수(view_prefs.photo_view.cols, 일기와 따로) ----
function readPrefs() {
  if (prefsRead) return;
  prefsRead = true;
  const v = parsePhotoView(viewPrefs.get('photo_view'));
  filter = v.filter; colsSaved = v.cols; sort = v.sort; burst = v.burst;
  sources = readDeviceSources();
  level = zoomOf(viewPrefs.getPhotoZoom?.(zoomDevice()));
  phoneOff = parsePhoneOff(viewPrefs.get('phone_folders_off'));
  h$('[data-photos-filter]').value = filter; paintSortButton(); paintBurstButton();
}
const savePrefs = () => viewPrefs.set('photo_view', photoViewValue({filter, cols:colsSaved, sort, burst}), {rejectable:true});
// ---- 정렬(PHOTO-정렬, view_prefs.photo_view.sort 하나 — 사진·폴더·앨범 같은 기준) ----
// [사진]에서 달·날로 건너뛴 목록(from)은 찍은 날 최근 먼저로 본다(그 자리부터 이어 보는 기능이라).
const listSort = () => (from ? DEFAULT_SORT : sort);
function paintSortButton() {
  const b = h$('[data-photos-sort]'); if (!b) return;
  const t = `순서: ${SORT_TEXT[sort]}`; b.setAttribute('aria-label', t); b.title = t; b.dataset.sort = sort;
}
// [폴더] 넓은 화면 왼쪽 나무가 붙는 자리(맨 위 줄 아래 몇 px). S71-25: 예전엔 화면 안 도구 줄(붙박이 약 40px) 아래라 52였다 — 그 줄이 없어져 나무 제자리와 같은 12px.
const FX_TREE_TOP = 12;
const sizer = createGridSizer({current:wide => colsFor(wide, colsSaved), step:stepPhotoCols, save:(wide, n) => { colsSaved = n; savePrefs(); }});

// ---- 서버 읽기 ----
async function ensureOd(force = false) {
  try {
    od = {...OD_NONE, ...(await odStatusCached(rt, {force}))};
  } catch { od = {...OD_NONE, failed:true}; }
  odReady = true; paintSources();
  return od;
}
// S46-24 ④·S62-11: 구글 드라이브 칩은 모두에게. 연결·권한·켠 폴더 수는 서버 status 답으로(자기 작업공간 Drive 연결). 접속마다 한 번(force면 다시).
// 연결 전이면 서버가 424 drive_not_connected → '연결 전 · [구글 드라이브 연결]', drive.file만이면 scope:false → '권한 없음 · [구글 드라이브 다시 연결]'.
async function ensureGd(force = false) {
  if (gd.checked && !force) return gd;
  const o = owner;
  let next;
  try { next = {allowed:true, ...gdriveState(await gdStatus(rt)), checked:true}; }
  catch (error) { next = {allowed:true, problem:gdriveCode(error), foldersOn:0, checked:true}; }
  if (o !== ownerScope(rt)) return gd;
  gd = next;
  return gd;
}
// 구글 드라이브 요청이 권한·연결 문제로 실패하면 칩을 '권한 없음'으로 바꾼다.
function gdProblemFrom(error) {
  if (!gdriveNeedsReconnect(error)) return false;
  gd = {...gd, problem:gdriveCode(error)}; paintSources();
  return true;
}
const gdReconnectable = () => GDRIVE_RECONNECT.includes(gd.problem);
// 칩·목록 위 안내: '구글 드라이브 · 권한 없음 · [구글 드라이브 다시 연결]' + 작은 글자 이유. 연결 문제가 아니면 [다시].
function gdNoteHtml() {
  if (!gdOn() || !gd.problem) return '';
  // 연결 전: 원드라이브와 같은 한 줄(같은 연결 흐름 drive-start).
  // S62-16: 연결 전 = [구글 드라이브 연결], 권한 빠짐·풀림 = [구글 드라이브 다시 연결](공용 부품 connect-note.mjs, 글 한 줄 → 아래 버튼, [파일]과 같음).
  const mode = gdriveLinkMode(gd.problem);
  if (mode) return connectNoteFor('gdrive', mode, {attrs:{'data-photos-gd-reconnect':''}, boxAttrs:{'data-photos-gd-note':''}, cls:'photos-top', why:mode === 'reconnect' ? gdriveErrorText({message:gd.problem}) : ''});
  const why = `<small class="photos-gd-why">${esc(gdriveErrorText({message:gd.problem}))}</small>`;
  return `<p class="photos-muted photos-top" data-photos-gd-note>구글 드라이브를 읽지 못했어요 <button type="button" class="mini" data-photos-gd-retry>다시</button> ${why}</p>`;
}
async function gdReconnectGo() {
  try { await gdReconnect(rt); } catch (error) { notify(error?.message || '구글 드라이브 연결을 시작하지 못했어요.', {error:true}); }
}
async function gdRetry() { await ensureGd(true); paintSources(); sourcesChanged(); }
// 켠 폴더를 Drive에서 다시 받는다(서버 sync, 10분에 한 번). 받은 뒤 [사진]을 새로 그린다.
// 요청 4854번: 드라이브 정리가 끝난 뒤 목록을 통째로 다시 만들면 먼저 그린 칸이 모두 새로 생긴다. 기본 순서·거르기 없음이면 첫 쪽만 다시 받아 새로 생긴 사진만 제자리에 더한다(그린 칸은 그대로).
const gdTopUpOk = () => tab === 'all' && level === 'day' && !from && listSort() === DEFAULT_SORT && (filter === 'all' || filter === 'video') && gdUsable() && sources.gdrive;
async function gdTopUp(r) {
  if (!gdItems.length && !gdEnded) return; // 아직 한 쪽도 못 받았다 — 곧 받는 첫 쪽이 정리 뒤 색인을 읽는다
  const page = await gdList(rt, {limit:PAGE_SIZE});
  if (!current(r) || !gdTopUpOk()) return;
  const got = (Array.isArray(page?.items) ? page.items : []).map(gdriveToItem).filter(Boolean).filter(x => filter !== 'video' || x.video);
  const have = new Set(gdItems.map(x => x.id)), last = gdItems.length && !gdEnded ? gdItems[gdItems.length - 1] : null, cmp = sortCompare(listSort());
  const add = got.filter(x => !have.has(x.id) && (!last || cmp(x, last) <= 0));
  if (!add.length) return;
  gdItems = gdItems.concat(add).sort(cmp);
  remerge(); paintList();
}
async function startGdSync(r) {
  if (gdSyncing || !gdUsable() || !sources.gdrive || !gd.foldersOn || (gdSyncAt && Date.now() - gdSyncAt < SYNC_AGAIN_MS)) return;
  gdSyncing = true;
  try {
    const res = await gdSync(rt);
    gdSyncAt = Date.now();
    if (!res?.busy && current(r) && tab === 'all' && !select.active) { if (photoQ) listStale = true; else if (gdTopUpOk()) await gdTopUp(r); else { resetList(); render(); } } // 친 말이 있으면 나온 사진을 그대로 두고, 찾기를 끝낼 때
  } catch (error) { if (!gdProblemFrom(error) && current(r)) note(`구글 드라이브 사진 목록을 다 받지 못했어요: ${gdriveErrorText(error)}`); }
  finally { gdSyncing = false; }
}
// 원드라이브 별표 전체(★ 거르기·별표 표시). 접속마다 한 번.
function ensureStars(r) {
  starsReady ||= readOdStars(rt).then(rows => {
    if (!current(r)) return;
    for (const s of rows) { const k = starKey('onedrive', s.item_key); starSet.add(k); starDay.set(s.item_key, String(s.taken_day || '')); }
  }, () => {}).then(() => (phone.usable ? readPhoneStars(rt).then(rows => {
    if (!current(r)) return;
    for (const s of rows) { starSet.add(starKey('phone', s.item_key)); starDay.set(s.item_key, String(s.taken_day || '')); }
  }, () => {}) : null));
  return starsReady;
}
// 지우기 지킴(★·앨범) — 한꺼번에 지우는 줄(스크린샷 정리·비슷한 사진)이 지울 것을 내기 전에 서버에서 지금 값을 다시 읽는다.
// 하나라도 못 읽었거나 그사이 사람이 바뀌었으면 null: 부르는 쪽은 줄·삭제 단추를 내지 않는다('모름'을 '없음'으로 보지 않는다).
// 화면이 이미 아는 ★·앨범(방금 누른 것 포함)도 함께 본다. 답: item → 'star' | 'album' | ''.
async function readHeld() {
  const scope = ownerScope(rt);
  try {
    const [odStars, phStars, tagData] = await Promise.all([readOdStars(rt), phone.usable ? readPhoneStars(rt) : [], readPhotoTags(rt)]);
    if (scope !== ownerScope(rt) || !Array.isArray(tagData?.links)) return null;
    const stars = new Set([...odStars.map(s => `onedrive|${s.item_key}`), ...phStars.map(s => `phone|${s.item_key}`)]);
    const albums = new Set(tagData.links.map(l => `${l.source || 'onedrive'}|${l.item_key}`));
    return it => { const k = `${it.source}|${it.key}`;
      return stars.has(k) || isStarred(it) ? 'star' : albums.has(k) || links.some(l => (l.source || 'onedrive') === it.source && l.item_key === it.key) ? 'album' : ''; };
  } catch { return null; }
}
const starIds = () => [...starSet].filter(k => k.startsWith('onedrive:')).map(k => k.slice('onedrive:'.length));
const phoneStarIds = () => [...starSet].filter(k => k.startsWith('phone:')).map(k => phoneIdOfKey(k.slice('phone:'.length))).filter(Boolean);
// PHOTO-폰사진못읽음: 실패 이유 글. 폰 다리 실패(error.phone·폰 접근 없음)는 폰 이유, 나머지는 원드라이브 이유.
const readErrorText = error => (error?.phone || error?.message === 'phone_no_access' ? phoneErrorText(error) : odErrorText(error));
// 폰 사진 별표 칸(★ 거르기 목록·달력·막대). 별표가 바뀌면 버린다.
async function phoneStarList(r) {
  await ensureStars(r);
  if (!phStarItems) phStarItems = (await phone.byIds(phoneStarIds(), await hideArg())).sort(sortCompare(listSort()));
  return phStarItems;
}
// 원드라이브에서 바뀐 것을 서버 색인에 이어 받는다(일기와 같은 서버 동작 'sync'). 새로 받은 것이 있으면 처음부터 다시 그린다.
// PHOTO-속도(2026-10-30): 목록 읽기(library·months)는 sync:false로 delta를 기다리지 않으므로, 새 사진을 들이는 길은 이것 하나다.
// 들어올 때마다 부르되 마지막으로 다 받은 지 10분(서버 SYNC_STALE_MS와 같은 값) 안이면 건너뛴다. 서버가 바뀐 수(changed)를 주면 그것으로 다시 그릴지 정한다.
const SYNC_AGAIN_MS = 10 * 60 * 1000;
async function startSync(r) {
  if (syncing || !ready() || !sources.onedrive || (syncAt && Date.now() - syncAt < SYNC_AGAIN_MS)) return;
  syncing = true;
  let saw = false, changed = 0;
  try {
    for (let i = 0; i < 500 && current(r); i++) {
      let step;
      try { step = await odSync(rt); }
      catch (error) { const wait = odSyncDelay(error); if (wait === null) throw error; saw = true; await new Promise(ok => setTimeout(ok, wait)); continue; }
      if (step.more || step.indexing) { if (!saw && current(r)) noteEl.innerHTML = waitInlineHtml(); saw = true; }
      changed += step.changed || 0;
      if (!step.more) { syncAt = Date.now(); break; }
    }
    if (current(r) && (saw || changed)) { note(''); resetList(); calData.clear(); render(); }
  } catch (error) { if (current(r)) note(`사진 목록을 다 받지 못했어요: ${odErrorText(error)}`); }
  finally { syncing = false; }
}
// 켜진 출처의 지금까지 받은 것을 섞는다(지우는 중인 칸은 뺌).
const lateSrc = name => srcBusy.has(name) || srcStalled.has(name);
function streamsNow() {
  const u = useSrc(), out = [];
  if (u.onedrive) out.push({source:'onedrive', items:odList, ended:odEnded, late:lateSrc('onedrive')});
  if (u.phone) out.push({source:'phone', items:phList, ended:phEnded, late:lateSrc('phone')});
  if (u.gdrive && gdFilterOk()) out.push({source:'gdrive', items:gdItems, ended:gdEnded, late:lateSrc('gdrive')});
  // S48-17: 원드라이브 칩을 꺼도 폰 사진 보기에 비운 사진을 원래 날짜 자리에(다 받은 묶음 하나). 원드라이브를 켜면 그 칸이 원드라이브 목록에 이미 있다.
  if (u.phone && !u.onedrive && kept?.length) {
    const list = keptFilter(kept, {filter, isStarred, before:from && up?.cursor ? Date.parse(up.cursor.t) : null}).sort(sortCompare(listSort()));
    if (list.length) out.push({source:'kept', items:list, ended:true});
  }
  return out;
}
function remerge() {
  const st = streamsNow();
  const m = mergeSources(st, listSort(), {floor:edge});
  copyMap = m.copies || new Map(); if (inPlaces(tab)) placeView.useCopies();
  items = withHits(m.items.filter(it => !hidden.has(it.id)));
  ended = m.ended && anyUse(); // 쓸 수 있는 곳을 아직 모르면(연결 확인 전) '다 받음'이 아니다 — 전에는 이때 찾는 말을 치면 준비된 뒤에도 첫 쪽을 받지 않았다
  if (m.items.length) edge = m.items[m.items.length - 1];
  return {...m, streams:st};
}
// S73-126 PHOTO-색인바로보이기(사용자 11/30 "이상한게 왜 안나올까"): 색인에 적힌 낱말로 찾아도 '받은 N장에는 맞는 사진이 없어요'.
// 원인: 설명 색인(content-find)이 돌려준 구글 드라이브 사진 id를 받아 둔 칸(items)에만 표시했다 — 받은 칸은 최신부터 한 쪽씩이라
// 옛 사진·아직 안 받은 구글 드라이브 사진은 색인에 걸려도 보이지 않았다. 고침: 서버가 걸린 사진 정보(items, 목록과 같은 모양)를 함께 주면
// 찾는 동안 그 칸을 받은 칸에 더해 정렬 자리에 그린다(같은 id·원드라이브에 같은 사진이 있으면 빼고, 지운 칸 hidden도 뺌). 다음 쪽 받기는 늘지 않는다.
// 출처 칩이 꺼져 있어도 더한다: 결정 장부 Q6의 찾기 범위는 '사진 목록(켠 폴더 안 내 사진)'이라 칩과 무관 — 켠 폴더 거르기는 서버가 한다.
// 구글 드라이브를 쓸 수 없거나(권한 문제) 거르기가 별표·스크린샷이면(구글 드라이브를 섞지 않는 거르기) 더하지 않는다.
// S73-129: 서버 찾기(찾는 말·앨범)로 걸린 사진(found.items)도 같은 자리에서 더한다(거르기 ★·동영상·스크린샷은 칸마다 맞춰 봄).
const passFilter = it => filter === 'all' || (filter === 'video' && it.video) || (filter === 'star' && isStarred(it)) || (filter === 'shot' && it.screenshot === true);
// V91-PS1(이슈 3829번: 자동 찾는 말이 붙은 사진이 그 말로 안 나옴): 같은 사진이 목록에 다른 출처 칸으로 이미 보이면 걸린 칸을 더하지 않고 그 보이는 칸을
// 걸린 칸(wordTwins)으로 본다. 전에는 원드라이브 사본이 보이면 폰 칸을 버리기만 해서, 폰 열쇠에 붙은 찾는 말로는 아무 칸도 걸리지 않았다.
// 걸린 칸 후보 = 서버가 준 칸(found.items) + 받아 둔 폰·구글 드라이브 칸 중 열쇠가 걸린 것(섞기에서 사본에 가려진 칸). 원드라이브 > 구글 드라이브 > 폰 순서로
// 남기는 섞기(mergeSources)와 같은 순서로 본다.
const SOURCE_RANK = {onedrive:0, gdrive:1, phone:2};
// PHOTOFIND: 이어 받는 중이면 아직 이어지지 않은 날(found.front 뒤)의 칸은 뺀다 — 이름으로 걸린 옛 사진이 먼저 보였다가 사이에 다른 사진이 끼지 않게.
// 찾는 말 줄에 날짜가 없는 사진(noneKeys)은 늘 맨 끝이고, 날짜 있는 것을 다 보인 뒤에만 보인다.
function foundOrder(list) {
  const cmp = sortCompare(listSort()), f = found;
  if (!f?.dated) return list.sort(cmp);
  const none = f.noneKeys(), got = new Set(f.items.map(x => x.id)), front = f.front, isNone = it => none.has(wordKeyOf(it));
  const near = it => front === null || front === undefined || (isNone(it) ? got.has(it.id) : !front || (f.order === 'asc' ? it.day <= front : it.day >= front));
  return list.filter(near).sort((a, b) => isNone(a) - isNone(b) || cmp(a, b));
}
function withHits(list) {
  hitsAdded = 0; wordTwins = new Set(); contentTwins = new Set();
  if (!photoQ) return list;
  const have = new Set(list.map(x => x.id)), twins = twinIndex(list), add = [];
  const put = it => { have.add(it.id); twins.add(it); add.push(it); };
  if (contentQ === photoQ && contentHits.length && gdUsable() && gdFilterOk()) {
    const od = list.filter(x => x.source === 'onedrive'), odDup = od.length ? dupFinder(od) : () => false;
    for (const it of contentHits) {
      if ((filter === 'video' && !it.video) || have.has(it.id) || hidden.has(it.id)) continue;
      // PHO1: 원드라이브에 같은 사진이 보이면 걸린 칸을 더하지 않고 그 보이는 칸을 '설명으로 찾음'으로 본다(전에는 걸린 사진이 아예 안 나왔다).
      if (odDup(it)) { const twin = twins.find(it); if (twin && !hidden.has(twin.id)) contentTwins.add(twin.id); continue; }
      put(it);
    }
  }
  const gdOk = it => it.source !== 'gdrive' || (gdUsable() && gdFilterOk());
  const keys = found?.keys(), keyed = keys?.size ? [...phList, ...gdItems].filter(it => keys.has(wordKeyOf(it))) : [];
  const words = [...(found?.items || []), ...keyed].filter(it => passFilter(it) && gdOk(it)).sort((a, b) => (SOURCE_RANK[a.source] ?? 9) - (SOURCE_RANK[b.source] ?? 9));
  for (const it of words) {
    if (have.has(it.id) || hidden.has(it.id)) continue;
    const twin = twins.find(it);
    if (twin) { if (!hidden.has(twin.id)) wordTwins.add(twin.id); continue; }
    put(it);
  }
  hitsAdded = add.length;
  return foundOrder([...list, ...add]);
}
// SPEEDNAV(요청 4488): 처음 들어올 때 원드라이브 첫 쪽은 연결이 확인되는 대로 먼저 묻는다 — 전에는 구글 드라이브 상태까지 받은 뒤에야 물었다.
// 같은 물음일 때 한 번만 받아 쓴다(다른 거르기·정렬이면 버림). 구글 드라이브 답이 늦어도 그리는 때는 그대로(다 정해진 뒤 한 번).
// 묻고 들고 있기·미리 받기·새로 확인은 photos-first-page.mjs 한 곳(CC151-I: 미리 열기 때도 묻는다).
const readFirstPage = () => odLibrary(rt, {filter, limit:PAGE_SIZE, sort:listSort()});
const firstPage = createFirstPage({key:() => filter + ' ' + listSort(), owner:() => ownerScope(rt), read:readFirstPage, ready:() => ensureOd().then(() => ready())});
const firstPageOk = () => tab === 'all' && level === 'day' && !items.length && !ended && !from && !next && sources.onedrive && (filter === 'all' || filter === 'video');
function askFirstPage() { if (firstPageOk()) void firstPage.ask(); }
// 미리 열기(open-ahead.mjs firstReads): 최신 한 쪽과, 처음 보일 작은 그림의 주소. 그리지 않는다.
async function aheadFirstPage() {
  if (window.KPTURouter?.current === 'photos') return;
  readPrefs();
  if (!firstPageOk() || firstPage.held()) return;
  const page = await firstPage.ask({ahead:true}).catch(() => null);
  if (page) void askThumbUrls(rt, page.items, isWide() ? AHEAD_THUMBS.wide : AHEAD_THUMBS.phone);
}
window.addEventListener('kptu:view-ahead', e => { if (e.detail.view === 'photos') e.detail.hold(aheadFirstPage()); });
// 미리 받은 쪽으로 그렸으면, 함께 새로 물은 쪽과 견줘 달라진 사진만 제자리에 더하고 뺀다(그린 칸·보던 자리·이어 받은 옛 쪽은 그대로).
// 고르는 중·찾는 중이면 보던 자리를 두고, 찾기를 끝내거나 다시 들어올 때 새로 받는다.
async function recheckFirst(r) {
  try {
    const page = await firstPage.recheck();
    if (!page || !current(r)) return;
    if (photoQ || select.active || tab !== 'all' || level !== 'day' || from) { listStale = true; return; }
    calData.clear();
    const list = listSort() === DEFAULT_SORT ? swapHead(odList, page.items.map(toItem), sortCompare(DEFAULT_SORT)) : null;
    if (!list) { resetList(); render(); return; }
    if (list.length === page.items.length) { next = page.next; odEnded = !page.next; } // 옛 쪽이 남지 않았으면 다음 쪽도 새 쪽 뒤부터
    odList = list; remerge(); dropGoneCells(); paintList();
  } catch (error) { if (current(r)) note(`사진 목록을 새로 받지 못했어요: ${odErrorText(error)}`); }
}
// 목록에서 없어진 사진의 칸만 뺀다(그날 사진이 모두 없어지면 머리줄·격자도).
function dropGoneCells() {
  const now = new Set(items.map(x => x.id)), gone = new Set(renderedIds.filter(id => !now.has(id)));
  if (!gone.size) return;
  for (const c of body.querySelectorAll('[data-photos-list] [data-photos-id]')) if (gone.has(c.dataset.photosId)) {
    const grid = c.parentElement; c.remove();
    if (!grid.childElementCount) { grid.previousElementSibling?.matches('[data-photos-day]') && grid.previousElementSibling.remove(); grid.remove(); }
  }
  renderedIds = renderedIds.filter(id => !gone.has(id)); rendered = renderedIds.length;
}
// 한 출처의 다음 쪽.
async function loadStream(source, alive) {
  if (source === 'onedrive') {
    const page = await (firstPage.take(!next && !from?.cursor) || odLibrary(rt, {filter, cursor:next || from?.cursor || null, limit:PAGE_SIZE, sort:listSort()}));
    if (!alive()) return;
    odList = appendItems(odList, page.items.map(toItem)); next = page.next; odEnded = !page.next;
    return;
  }
  if (source === 'gdrive') {
    // 서버는 찍은 날 최근 먼저만 준다. 다른 정렬이면 켠 폴더 사진을 모두(300장씩, 30쪽까지) 받아 이 화면에서 정렬한다.
    const all = listSort() !== DEFAULT_SORT;
    for (let guard = 0; guard < (all ? 30 : 1); guard++) {
      const page = await gdList(rt, {before:gdCursor || (from ? gdriveFrom(from.cursor.t) : null), limit:all ? 300 : PAGE_SIZE});
      if (!alive()) return;
      const got = (Array.isArray(page?.items) ? page.items : []).map(gdriveToItem).filter(Boolean);
      if (got.length) gdCursor = gdriveBefore(got[got.length - 1]);
      gdItems = appendItems(gdItems, filter === 'video' ? got.filter(x => x.video) : got);
      gdEnded = page?.more !== true || !got.length;
      if (gdEnded) break;
    }
    if (all) { gdItems = gdItems.slice().sort(sortCompare(listSort())); gdEnded = true; }
    return;
  }
  const page = await phone.page({sort:listSort(), filter, offset:phNext, limit:PAGE_SIZE, before:from ? Date.parse(from.cursor.t) : null, ...(await hideArg())});
  if (!alive()) return;
  phList = appendItems(phList, page.items); phNext = page.next ?? phNext; phEnded = page.next === null;
}
// 다음 쪽. ★는 별표 id(500개씩)로 모두 받아 최신순으로 합친다(별표는 많지 않다).
// 출처가 둘이면 앞을 막는 출처(아직 덜 받은 쪽)부터 한 쪽씩, 보일 칸이 늘 때까지(4쪽까지) 받는다.
// LOAD-끝있는불러오기(S51-29): 한 걸음(한 출처 한 쪽, 별표 묶음)은 LOAD_STEP_MS 안에 끝난다. 시간이 지나면 그 걸음의 늦은 답은 버리고(attempt),
// 처음 한 번은 바로 다시 받고, 또 지나면 '불러오지 못했습니다 · 이유 · [다시]'. 화면으로 돌아오거나 앱이 다시 앞에 오면 실패한 불러오기를 다시 한다(retryStalled).
const LOAD_STEP_MS = 60000;
let attempt = 0, autoAgain = true;
function loadMore() {
  if (loading || ended || !anyUse()) return loading;
  const r = run, a = ++attempt;
  const alive = () => current(r) && a === attempt;
  loading = (async () => {
    let src = 'onedrive', again = false;
    try {
      const u = useSrc();
      if (filter === 'star') {
        // ★: 원드라이브 별표·폰 별표를 함께 받고, 먼저 온 쪽부터 그린다(늦은 쪽은 제자리에 끼움).
        const jobs = [];
        if (u.onedrive && !odEnded) jobs.push({name:'onedrive', run:async () => {
          await ensureStars(r);
          const all = [];
          for (const ids of chunks(starIds(), STAR_CHUNK)) {
            let cursor = from?.cursor || null;
            for (let guard = 0; guard < 50; guard++) {
              const page = await odLibrary(rt, {filter:'star', starIds:ids, cursor, limit:200, sort:listSort()});
              if (!alive()) return;
              all.push(...page.items); cursor = page.next;
              if (!cursor) break;
            }
          }
          odList = appendItems(odList, all.map(toItem).sort(sortCompare(listSort()))); odEnded = true;
        }});
        if (u.phone && !phEnded) jobs.push({name:'phone', run:async () => {
          const list = await phoneStarList(r);
          if (!alive()) return;
          const before = from ? Date.parse(from.cursor.t) : null;
          phList = list.filter(it => !before || Date.parse(it.taken_at) < before); phEnded = true;
        }});
        const bad = await loadTogether(jobs, r, alive);
        if (!alive()) return;
        remerge();
        if (bad) { src = bad.name; throw bad.error; }
      } else {
        for (let guard = 0; guard < 4; guard++) {
          const shown = items.length, m = remerge();
          if (m.ended) break;
          // 아직 한 장도 없는 출처는 모두 함께, 그 밖에는 앞을 막는 출처 하나. 먼저 온 출처부터 바로 그린다.
          const ws = m.waiting.map(i => m.streams[i]);
          const names = ws.some(x => !x.items.length) ? ws.filter(x => !x.items.length).map(x => x.source) : [ws[0].source];
          const bad = await loadTogether(names.map(name => ({name, run:() => loadStream(name, alive)})), r, alive);
          if (!alive()) return;
          if (bad) { src = bad.name; throw bad.error; }
          if (remerge().items.length > shown) break;
        }
      }
      failed = ''; autoAgain = true;
    } catch (error) {
      if (!alive()) return;
      const timeout = isLoadTimeout(error) || error?.phone?.error === 'timeout';
      if (timeout) attempt++; // 시간이 지난 걸음의 늦은 답은 버린다
      if (timeout && autoAgain) { autoAgain = false; again = true; failed = ''; }
      else if (src === 'phone' || error?.phone) {
        if (timeout && !error?.phone) error = {phone:{status:0, error:'timeout', detail:''}}; // 걸음 전체 시간 초과도 같은 '폰 앱이 답하지 않아요'
        failed = phoneErrorText(error);
      }
      else if (timeout) failed = '응답이 없어요';
      else if (src === 'gdrive') { if (gdProblemFrom(error)) { srcStalled.delete('gdrive'); remerge(); failed = ''; } else failed = gdriveErrorText(error); }
      else { failed = odErrorText(error); odFault = true; paintSources(); }
      // 출처가 둘 이상이면 멈춘 출처 이름을 앞에(다른 출처 사진은 그대로 보인다).
      if (failed && marks() && SOURCE_TEXT[src]) failed = `${SOURCE_TEXT[src]} · ${failed}`;
    } finally { if (current(r)) loading = null; }
    if (again && current(r)) { loadMore(); return; }
    if (current(r) && tab === 'all') { paintList(); loadBar(r); }
  })();
  return loading;
}
// S53-3: 출처 몇 개를 함께 받는다. 하나가 끝날 때마다 섞어 바로 그린다(느린 출처를 기다리지 않음). 못 받은 출처는 멈춤으로 두고(다른 출처를 막지 않음)
// 첫 실패 {name, error}를 돌려준다(없으면 null). 모든 걸음은 LOAD_STEP_MS 안에 끝난다.
async function loadTogether(jobs, r, alive) {
  let bad = null;
  await Promise.all(jobs.map(({name, run: job}) => {
    srcBusy.add(name); srcStalled.delete(name);
    const t0 = stepStart();
    return within(job, LOAD_STEP_MS).then(() => {
      stepTime(`load-${name}`, t0);
      if (!current(r)) return;
      srcBusy.delete(name);
      if (alive()) { remerge(); if (tab === 'all') paintList(); }
    }, error => {
      stepTime(`load-${name}-failed`, t0);
      if (!current(r)) return;
      srcBusy.delete(name); srcStalled.add(name);
      bad ||= {name, error};
      if (alive()) { remerge(); if (tab === 'all') paintList(); }
    });
  }));
  return bad;
}
// 실패한 [사진] 불러오기를 다시(화면으로 돌아옴·앱이 다시 앞에 옴·[다시]). 받는 중이면 그대로 둔다(그 걸음도 끝이 있다).
function retryStalled() {
  if (!failed || loading) return;
  failed = ''; autoAgain = true;
  if (tab === 'all' && level === 'day') paintList();
  loadMore();
}
// 빠른 이동 막대의 달 눈금(거르기마다 한 번).
async function loadBar(r) {
  if (filter === ALIKE_FILTER) return; // 비슷한 사진 보기에는 달 눈금이 없다(폰 앱은 모르는 거르기 값을 거절한다)
  const want = filter, u = useSrc();
  if (monthsFor === want) return;
  monthsFor = want;
  try {
    if (want === 'star') await ensureStars(r);
    const parts = [];
    if (u.onedrive) {
      const ids = want === 'star' ? starIds() : null;
      if (ids && ids.length > STAR_CHUNK) { bar = []; paintRail(); return; }
      if (!ids || ids.length) parts.push((await odMonths(rt, {filter:want, starIds:ids})).months);
    }
    if (u.phone) {
      if (want === 'star') { const m = {}; for (const it of await phoneStarList(r)) m[it.day.slice(0, 7)] = (m[it.day.slice(0, 7)] || 0) + 1; parts.push(m); }
      else parts.push(await phone.months(want, await hideArg()));
    }
    if (!current(r) || filter !== want) return;
    bar = monthBar(mergeMonths(...parts)); barFor = want; paintRail(); watchTop();
  } catch { if (current(r) && filter === want) { monthsFor = ''; bar = []; paintRail(); } }
}

// ---- 그리기 ----
function gate() {
  if (!odReady) return waitHtml({rows:4, h:72});
  if (od.failed) return '<p class="photos-muted">원드라이브 상태를 읽지 못했어요. <button type="button" class="mini" data-photos-retry>다시</button></p>';
  if (!od.configured || !od.connected) return od.configured ? connectNoteFor('onedrive', 'none', {attrs:{'data-photos-connect':''}}) : '<p class="photos-muted">원드라이브 연결 뒤 쓸 수 있어요</p>';
  if (!od.folder) return '<p class="photos-muted">사진을 읽을 폴더를 선택한 뒤 쓸 수 있어요 <button type="button" class="mini" data-photos-folder>폴더 선택</button></p>';
  return '';
}
// [사진]·[달력]: 켜진 출처 중 하나라도 읽을 수 있으면 막지 않는다.
const phoneAskHtml = () => '<p class="photos-muted">폰 사진을 보려면 처음 한 번 허용이 필요해요 <button type="button" class="mini" data-photos-phone-ask>사진 접근 허용</button></p>';
// S62-36 UI-클라우드연결안내통일(사용자 11/16): 원드라이브·구글 드라이브 둘 다 연결 전이면 [파일]과 같은 한 칸
// (연결된 클라우드가 없어요 + 아래 줄 [원드라이브 연결][구글 드라이브 연결], 공용 cloudNoneHtml). 하나라도 연결됐으면 ''(그 출처 안내를 따로 보인다).
// 원드라이브 연결 준비가 안 된 서버(configured:false)면 원드라이브 버튼은 빼고 구글 드라이브 버튼만.
function cloudNone(cls = '') {
  if (!odReady || od.failed || od.connected || !gd.checked || gdriveLinkMode(gd.problem) !== 'none') return '';
  return cloudNoneHtml([od.configured && {service:'onedrive', attrs:{'data-photos-connect':''}}, {service:'gdrive', attrs:{'data-photos-gd-connect':''}}].filter(Boolean), {cls});
}
// S73-142 PHOTO-켠폴더없음(사용자 12/01 "pc에서 왜 구글드라이브 사진이 안보이지?" → "아 사진 폴더를 안켜서 그런가보다."): [사진]은 출처마다
// [폴더]에서 켠 폴더 사진만이다(구글 드라이브 = 서버 켠 폴더 색인, 원드라이브 전체 보기 = 폴더 스위치, 폰 = 폰 폴더 스위치). 켠 폴더가 하나도 없으면
// 목록이 비어 '사진이 없어요.'만 보여 이유를 알 수 없었다. 고침(세 출처 같은 규칙 한 곳): 쓰는 출처의 켠 폴더가 0이면 '○○에 켠 폴더가 없어요. [폴더 켜기]'.
// - 구글 드라이브: 켠 폴더 수를 들어올 때 이미 안다(서버 status folders_on, 스위치마다 맞춤) → 구글 드라이브만이면 목록 대신, 다른 출처와 함께면 목록 위 한 줄.
// - 원드라이브·폰: 폴더 목록을 [폴더]에서만 읽으므로, [사진] 목록이 다 받았는데 비었을 때만 폴더 목록을 한 번 읽고(그동안 밑 줄은 기다림) 그 뒤 한 번에 밑 줄을 정한다.
const NOFOLDER_NAME = Object.freeze({onedrive:'원드라이브', phone:'폰', gdrive:'구글 드라이브'});
// tag: 목록 대신·목록 위는 <p>, 밑 줄(<p data-photos-foot>) 안은 <span>(문단 겹침 없이).
// names: 켠 폴더가 없는 출처 이름 하나 또는 여럿(한 줄 '원드라이브·폰에 켠 폴더가 없어요.' + 단추 하나).
const noFolderText = list => list.map(n => NOFOLDER_NAME[n]).join('·');
const noFolderHtml = (names, cls = '', tag = 'p') => { const list = [names].flat(); return `<${tag} class="photos-muted${cls ? ` ${cls}` : ''}" data-photos-nofolder="${list.join(' ')}">${noFolderText(list)}에 켠 폴더가 없어요. <button type="button" class="mini" data-photos-nofolder-go>폴더 켜기</button></${tag}>`; };
const gdNoFolders = () => useSrc().gdrive && gdFilterOk() && gd.foldersOn === 0;
const gdOnlyUse = () => { const u = useSrc(); return u.gdrive && !u.onedrive && !u.phone; };
const odAllOff = t => !!t?.whole && [t.top, ...(t.folders || [])].every(f => f?.enabled === false);
const phAllOff = list => Array.isArray(list) && list.length > 0 && list.every(f => f.pending || phoneOff.has(f.id));
// 원드라이브·폰 중 켠 폴더가 없는 것(off — 구글 드라이브는 gdNoFolders가 목록 대신·목록 위에서 이미 말함)과, 아직 몰라 읽어야 하는 것(wait = 읽기 약속). 실패한 폴더 목록 읽기는 다시 묻지 않는다(모름 = 켜짐으로 봄).
function folderFacts() {
  const u = useSrc(), off = [], wait = [];
  if (u.onedrive) { if (tree) { if (odAllOff(tree)) off.push('onedrive'); } else if (!treeFailed) wait.push(loadTree()); }
  if (u.phone && phoneSw()) { if (pFolders === null && !pFoldersFailed) wait.push(loadPhoneFolders()); else if (phAllOff(pFolders)) off.push('phone'); }
  return {off, wait};
}
// 목록이 다 받았는데 비었을 때 밑 줄 글. 폴더 목록을 읽는 중이면 기다림 칸(읽은 뒤 한 번 다시 그림).
function emptyFoot(text) {
  const {off, wait} = folderFacts();
  if (wait.length) {
    const r = run;
    Promise.all(wait).then(() => { if (current(r) && tab === 'all' && level === 'day' && !photoQ) paintList(); });
    return waitHtml({rows:1, h:72});
  }
  return off.length ? noFolderHtml(off, '', 'span') : text;
}
function listGate() {
  if (anyUse()) return (tab === 'all' || tab === 'calendar') && gdOnlyUse() && gdNoFolders() ? noFolderHtml('gdrive') : ''; // [폴더]는 그 폴더 스위치가 있는 곳, [앨범]은 켠 폴더와 무관
  if (noSource()) return NO_SOURCE_HTML;
  if (!odReady || (photoQ && gdWaiting())) return waitHtml({rows:4, h:72}); // 친 말이 있고 드라이브 답만 남았으면 그 답까지 기다림
  const none = sources.onedrive || gdOn() ? cloudNone() : '';
  const gdLine = none ? '' : gdNoteHtml();
  const odLine = none || (sources.onedrive ? gate() : '');
  if (sources.phone && phone.available() && !phoneUsable() && (!sources.onedrive || !ready())) return gdLine + phoneAskHtml() + odLine;
  if (odLine) return gdLine + odLine;
  return gdLine || NO_SOURCE_HTML;
}
// 목록 위 짧은 안내(한 출처만 못 읽을 때).
function srcNotes() {
  const out = [];
  if (sources.phone && phone.available() && !phoneUsable() && ready() && sources.onedrive) out.push(phoneAskHtml());
  else if (sources.phone && phoneUsable() && phone.state().access === 'partial') out.push('<p class="photos-muted photos-top">폰 사진은 선택한 것만 보여요 <button type="button" class="mini" data-photos-phone-ask>더 선택</button></p>');
  const odNeed = sources.onedrive && odReady && !ready() && (useSrc().phone || useSrc().gdrive), gdLine = gdNoteHtml();
  const none = odNeed || gdLine ? cloudNone('photos-top') : '';
  if (none) out.push(none);
  else { if (odNeed) out.push(gate()); out.push(gdLine); }
  if (tab === 'all' && gdNoFolders()) out.push(noFolderHtml('gdrive', 'photos-top'));
  return out.join('');
}
const cellLabel = (item, on) => `${dayHead(item.day)} ${item.video ? '동영상' : '사진'}${on ? ', 별표' : ''}${marks() && item.source !== 'onedrive' ? `, ${SOURCE_TEXT[item.source]}` : ''}${wordOnly(item) ? `, ${WORD_MARK_TEXT}` : contentOnly(item) ? `, ${CONTENT_MARK_TEXT}` : ''}${burstMap?.get(item.id)?.leader === item.id ? `, 연속 사진 ${burstMap.get(item.id).size}장 묶음` : ''}`;
const WORD_MARK_TEXT = '찾는 말로 찾음';
const CONTENT_MARK_TEXT = '설명으로 찾음';
const photoEl = (item, size, opts = {}) => (item.kind === 'phone' ? phone.element(item, size, opts)
  : item.kind === 'gdrive' ? gdPhotoElement(item, size, {...opts, rt, owner}) : odPhotoElement(item, size, {...opts, rt}));
function srcMark(b, item) { const m = document.createElement('span'); m.className = 'photos-src-mark'; m.dataset.src = item.source; m.setAttribute('aria-hidden', 'true'); m.innerHTML = MARK_SVG[item.source] || ''; b.append(m); b.classList.add('has-src'); }
// 찾은 사진을 보이는 동안 구글 드라이브 답이 늦게 왔다: 그린 칸은 그대로 두고 목록 위 안내와 출처 표시만 맞춘 뒤 새 칸을 더한다.
function joinDrive(list) {
  remerge();
  const stop = body.querySelector('[data-photos-found], [data-photos-up], [data-photos-list]');
  keepAnchor(() => {
    while (stop.previousElementSibling) stop.previousElementSibling.remove();
    stop.insertAdjacentHTML('beforebegin', srcNotes());
    paintList();
  });
  if (marks()) list.querySelectorAll('[data-photos-open]').forEach(b => { const item = items[Number(b.dataset.photosOpen)]; if (item && !b.querySelector('.photos-src-mark')) srcMark(b, item); });
}
function cell(item, i) {
  const on = isStarred(item);
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'diary-grid-item'; b.dataset.photosOpen = String(i); b.dataset.photosId = item.id;
  b.setAttribute('aria-label', cellLabel(item, on));
  b.append(photoEl(item, 'small', {label:''}));
  const mark = document.createElement('span'); mark.className = 'diary-star-mark'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = '★'; mark.hidden = !on;
  const pick = document.createElement('span'); pick.className = 'photos-pick photo-pick-mark'; pick.setAttribute('aria-hidden', 'true');
  b.append(mark, pick);
  if (item.video) b.append(Object.assign(document.createElement('span'), {className:'photos-dur', textContent:`▶${durationLabel(item.duration_ms) ? ' ' + durationLabel(item.duration_ms) : ''}`}));
  if (item.kept) b.dataset.photosKept = '';
  if (marks() || item.kept) srcMark(b, item);
  // S71-21: 이름이 아니라 설명 낱말로만 걸린 칸. 화면 읽기 프로그램은 칸 이름(cellLabel)으로 듣는다.
  if (wordOnly(item)) { const c = document.createElement('span'); c.className = 'photos-content-mark photos-word-mark'; c.dataset.photosWordMark = ''; c.setAttribute('aria-hidden', 'true'); c.title = WORD_MARK_TEXT; c.textContent = '찾는 말'; b.append(c); }
  else if (contentOnly(item)) { const c = document.createElement('span'); c.className = 'photos-content-mark'; c.dataset.photosContentMark = ''; c.setAttribute('aria-hidden', 'true'); c.title = CONTENT_MARK_TEXT; c.textContent = '설명'; b.append(c); }
  return b;
}
function newGrid() {
  const grid = document.createElement('div');
  grid.className = 'diary-grid photos-grid'; grid.dataset.diaryGrid = '';
  sizer.paintGrid(grid); attachPinch(grid, stageChanged, dir => changeStage(dir), {onEnd: stageEnd});
  return grid;
}
function dayHeadEl(day, n) {
  const head = document.createElement('div');
  head.className = 'photos-day'; head.dataset.photosDay = day;
  head.innerHTML = `<b>${esc(dayHead(day) || '날짜 없음')}</b><span data-photos-day-n>· ${n}장</span><button type="button" class="photos-day-pick" data-photos-day-pick="${esc(day)}" aria-label="${esc(dayHead(day))} 모두 선택" hidden></button>`;
  return head;
}
// PHOTOFIND: 찾은 사진은 끝까지(수천 장) 이어지므로 날 머리줄·격자를 BLOCK_CELLS장쯤마다 묶음 칸(data-photos-block)에 담고, 다 찬 묶음은 잰 높이를 적어
// 화면 밖이면 브라우저가 그리지도 계산하지도 않게 한다(content-visibility, photos.css). 높이가 그대로라 자리가 튀지 않는다. 찾기가 아닌 목록은 예전 모양 그대로.
const BLOCK_CELLS = 150, BLOCK_MANY = 500;
const blockCells = b => [...b.children].reduce((n, el) => n + (el.matches('[data-diary-grid]') ? el.childElementCount : 0), 0);
function tailOf(list) {
  if (!photoQ) return list;
  const last = list.lastElementChild;
  if (last && blockCells(last) < BLOCK_CELLS) return last;
  const b = document.createElement('div'); b.dataset.photosBlock = ''; list.append(b);
  return b;
}
function parkBlocks(list) {
  if (!photoQ || shownCount <= BLOCK_MANY) return;
  const fresh = [...list.children].slice(0, -1).filter(b => !('photosPark' in b.dataset));
  const hs = fresh.map(b => b.getBoundingClientRect().height);
  fresh.forEach((b, i) => { b.style.containIntrinsicBlockSize = `auto ${hs[i]}px`; b.dataset.photosPark = ''; });
}
const unpark = el => { const b = el?.closest?.('[data-photos-park]'); if (b) delete b.dataset.photosPark; };
// 칸 수·화면 폭이 바뀌면 묶음 높이를 다시 잰다.
function reparkBlocks() { const list = body.querySelector('[data-photos-list]'); if (!list?.querySelector('[data-photos-park]')) return; for (const b of list.children) delete b.dataset.photosPark; parkBlocks(list); }
let parkWidth = innerWidth;
window.addEventListener('resize', () => { if (innerWidth !== parkWidth) { parkWidth = innerWidth; reparkBlocks(); } });
// 화면에서 edge(px)보다 아래에 걸친 첫 묶음부터의 칸들 — 위쪽 묶음은 열어 보지 않는다(재면 안 그린 묶음까지 계산하게 된다).
function* fromEdge(edge, sel) {
  const blocks = body.querySelectorAll('[data-photos-block]');
  if (!blocks.length) { yield* body.querySelectorAll(sel); return; }
  for (const b of blocks) if (b.getBoundingClientRect().bottom > edge) yield* b.querySelectorAll(sel);
}
// [사진] 목록 그리기. 처음이거나 목록이 줄었으면 통째로, 늘었으면 뒤에 이어 붙인다(받은 그림 그대로).
function paintList(opts) { return keepPhotoMenus(() => paintListNow(opts)); }
function paintListNow({full = false} = {}) {
  if (alikeShown()) return; // 비슷한 사진 보기는 photo-alike.js가 그린다(한 화면 한 그리기)
  if (tab === 'all' && level !== 'day') return; // 월·연 보기는 renderZoom이 그린다(한 화면 한 그리기)
  const g = listGate();
  if (g) { rendered = 0; renderedIds = []; body.innerHTML = g; paintRail(); return; }
  // 스크린샷 정리 줄(D①): 처음 한 번은 지난 스크린샷 수를 받은 뒤 목록을 그린다(줄이 나중에 끼어들지 않게). 그 뒤 다시 셀 때는 보이던 줄 그대로 두고 글자만 바꾼다.
  if (oldShotsWanted() && askOldShots() && !oldShot) { rendered = 0; renderedIds = []; body.innerHTML = waitHtml({rows:4, h:72}); paintRail(); return; }
  let list = body.querySelector('[data-photos-list]');
  // 앞에 그린 칸이 그대로인지(출처가 늦게 보낸 같은 사진을 빼면 앞이 바뀔 수 있다 → 통째로 다시).
  const same = rendered <= items.length && renderedIds.every((id, k) => items[k]?.id === id);
  // S53-3: 늦게 온 출처의 칸만 사이사이 더해졌으면(그린 칸은 순서 그대로 다 남음) 그린 칸은 두고 새 칸만 제자리에 끼운다.
  if (!full && !photoQ && list && !same && keptOrder(renderedIds, items)) { insertCells(list, items); paintListEnd(list); return; }
  // PHOTOFIND: 찾는 중에도 그린 칸이 그대로면(내려가며 다음 묶음이 옴) 새 칸만 이어 붙인다 — 받은 그림·보던 자리 그대로.
  const top0 = photoQ && !!found?.big;
  if (!full && photoQ && list && top0 === !!body.querySelector('[data-photos-found]')) {
    const hits = items.filter(photoHit);
    if (keptOrder(renderedIds, hits)) { insertCells(list, hits); paintListEnd(list, hits); return; }
  }
  // 그 밖에 찾는 중이면 통째로(맞는 칸만, 칸 번호는 목록 자리 그대로).
  if (full || photoQ || !list || !same) {
    rendered = 0;
    // S71-64: 예전 'YYYY.MM부터 보는 중 · [최신으로]' 줄은 없앴다 — 위로 넘기면 더 최근 달이 이어 붙고, 맨 위로는 머리 줄 [↑ 최신으로] 아이콘.
    // 건너뛴 동안 목록 맨 위에 위쪽을 받는 표시 칸(data-photos-up, 받지 못했을 때만 '[다시]' 한 줄)을 둔다.
    const top = srcNotes() + oldShotsHtml() + (top0 ? '<p class="photos-muted photos-top" data-photos-found role="status"></p>' : '') + (up && !up.ended ? '<div class="photos-up" data-photos-up></div>' : '');
    body.innerHTML = `${top}<div data-photos-list></div><p class="photos-muted photos-foot" data-photos-foot></p>`;
    list = body.querySelector('[data-photos-list]');
  }
  let i = rendered;
  if (sortByDay(listSort())) {
    for (const group of groupByDay(items.slice(rendered))) {
      const at = i; i += group.items.length;
      const shown = group.items.map((item, k) => [item, at + k]).filter(([item]) => photoHit(item));
      if (!shown.length) continue;
      const last = photoQ ? list.lastElementChild : list, lastHead = last?.lastElementChild?.previousElementSibling;
      let grid;
      if (lastHead?.dataset.photosDay === group.day) grid = last.lastElementChild;
      else { grid = newGrid(); tailOf(list).append(dayHeadEl(group.day, 0), grid); }
      for (const [item, k] of shown) grid.append(cell(item, k));
    }
  } else {
    // 찍은 날이 아닌 기준: 날짜 머리줄 없이 한 격자
    let grid = list.querySelector('[data-diary-grid]');
    if (!grid) { grid = newGrid(); tailOf(list).append(grid); }
    for (const item of items.slice(rendered)) { const k = i++; if (photoHit(item)) grid.append(cell(item, k)); }
  }
  paintListEnd(list);
}
// 그린 칸 id(before)가 모두 새 목록(after)에 같은 순서로 있나.
function keptOrder(before, after) {
  let k = 0;
  for (const it of after) { if (k < before.length && it.id === before[k]) k++; }
  return k === before.length;
}
// 새 칸만 정렬 자리에 끼운다(날 머리줄이 없으면 그 자리에 새로). 그린 칸은 옮기지 않는다(받은 그림 그대로, 보던 자리 그대로).
// show = 보일 칸(찾는 중이면 맞는 칸만). 그린 칸은 제 격자 그대로, 그린 칸이 없는 날만 머리줄·격자를 새로 만든다.
function insertCells(list, show) {
  const have = new Map([...list.querySelectorAll('[data-photos-id]')].map(b => [b.dataset.photosId, b]));
  const place = (grid, group) => {
    let prev = null;
    for (const item of group) {
      const old = have.get(item.id);
      if (old) { prev = old; continue; }
      const b = cell(item, 0);
      if (prev) prev.after(b); else grid.prepend(b);
      unpark(grid);
      prev = b;
    }
  };
  if (sortByDay(listSort())) {
    let prevGrid = null;
    for (const group of groupByDay(show)) {
      let grid = have.get(group.items.find(it => have.has(it.id))?.id)?.parentElement;
      if (!grid) {
        const head = dayHeadEl(group.day, 0); grid = newGrid();
        if (!prevGrid) (photoQ ? list.firstElementChild || tailOf(list) : list).prepend(head, grid);
        else if (photoQ && prevGrid === list.lastElementChild?.lastElementChild) tailOf(list).append(head, grid);
        else { unpark(prevGrid); prevGrid.after(head, grid); }
      }
      place(grid, group.items);
      prevGrid = grid;
    }
  } else {
    let grid = list.querySelector('[data-diary-grid]');
    if (!grid) { grid = newGrid(); tailOf(list).append(grid); }
    place(grid, show);
  }
  // 칸 번호(크게 보기·고르기가 쓰는 목록 자리)를 새 목록 순서로.
  const at = new Map(items.map((it, i) => [it.id, i]));
  list.querySelectorAll('[data-photos-id]').forEach(b => { const i = at.get(b.dataset.photosId); if (i !== undefined) b.dataset.photosOpen = String(i); });
}
let footShown = {el:null, html:''};
function paintListEnd(list, hits = photoQ ? items.filter(photoHit) : items) {
  const shown = shownCount = hits.length;
  rendered = items.length; renderedIds = hits.map(x => x.id);
  list.toggleAttribute('data-photos-many', !!photoQ && shown > BLOCK_MANY); parkBlocks(list);
  list.querySelectorAll('[data-photos-day]').forEach(h => { const n = h.querySelector('[data-photos-day-n]'), t = `· ${h.nextElementSibling?.childElementCount || 0}장`; if (n && n.textContent !== t) n.textContent = t; });
  people.paintFound(list);
  const foot = body.querySelector('[data-photos-foot]');
  const footEnded = ended && !gdPending();
  const footHtml = gridFootHtml({failed, retry:'data-photos-more', loading:!!loading, ended:footEnded, got:items.length - hitsAdded, shown, found:{busy:wordBusy, rest:!!found && !found.done, failed:foundFail(), drive:driveLeft()},
    nothing: (t => (footEnded && !items.length && !photoQ ? emptyFoot(t) : t))(filter === 'all' ? '사진이 없어요.' : `${FILTER_TEXT[filter]} 사진이 없어요.`)});
  if (footShown.el !== foot || footShown.html !== footHtml) { foot.innerHTML = footHtml; footShown = {el:foot, html:footHtml}; } // 같은 줄이면 그대로(기다림 줄이 깜박이지 않게)
  if (photoQ && found) foundBar = monthBar(found.months());
  paintSize(); paintSelect(); paintNewest(); // paintSelect가 날짜 막대도 다시 그린다
  paintFound({rail:false});
  const upEl = body.querySelector('[data-photos-up]');
  if (upEl && (!up || up.ended)) upEl.remove();
  else if (upEl) upEl.innerHTML = up.failed ? failHtml({retry:'data-photos-up-retry', reason:up.failed}) : '';
  watchFoot(foot); watchTop();
}
// S73-124 PHOTO-찾기끝(사용자 11/30 "사진 키워드 검색 안됨 무한 웨이팅"): 사진 격자 밑 줄은 모두 이 한 곳이 정한다([사진]·[폴더] 세 출처).
// 찾기(photoQ)는 받아 둔 사진 안에서 거른다. 설명 색인 content-find에 걸린 사진은 받지 않았어도 더해 보인다(S73-126 withHits).
// 원인: 밑 줄의 '기다림'·'없음'과 밑 줄이 보이면 다음 쪽 받기(IntersectionObserver)가 거르기 전 목록 기준이었다. 맞는 칸이 없으면 밑 줄이
// 늘 화면 안이라 다음 쪽 받기가 끝없이 이어지며(사진 전체를 다 받을 때까지) 기다림만 보였고, 다 받아도 빈 칸(없음 글 없음)이었다.
// 고침: 찾는 중에는 밑 줄이 보여도 '거르기 전 목록'을 저절로 받지 않고(watchFoot·watchTop·폴더 IO — [사진]은 찾은 사진만 이어 받음), 받은 장수 안 결과로 바로 끝낸다 — 맞는 칸이 없으면 '맞는 사진이 없어요'.
// 더 옛날 사진은 [더 찾기]로 한 쪽씩(누른 동안만 기다림). 받다가 실패하면 실패 줄([다시]).
const FIND_NONE = '맞는 사진이 없어요.';
// nothing = 폴더·목록이 비었을 때 원래 글(이 고침 전과 같은 글, 밑 줄 안 글자라 공용 없음 부품의 <p>를 겹치지 않는다).
// S73-129 Q7: [사진] 목록(found 있음)은 사진 전체에서 찾은 결과라 '받은 N장'·[더 찾기] 없이 서버 답을 기다리는 동안만 기다림, 그 뒤 '찾은 사진 N장'.
// [폴더] 안 격자(found 없음)는 서버 찾기에 폴더 범위가 없어 아직 받은 칸 거르기 + [더 찾기] 그대로(설계 8절 밖, PR 범위 밖 발견사항).
function gridFootHtml({failed, retry, loading, ended, got, shown, nothing, more, found = null}) {
  if (failed) return failHtml({retry, reason:failed});
  if (ended && !got && !shown && !(photoQ && (found?.busy || found?.failed || found?.rest || found?.drive))) return nothing; // 찾기로 더한 칸(S73-126)만 보여도 '없음'이 아니다
  if (photoQ && found) {
    if (found.busy) return waitHtml({rows:1, h:72});
    // V91-PS1: 서버 찾기를 못 했으면 '없음'이 아니라 실패 줄 + [다시](보이는 칸은 이름·받아 둔 칸만이라 모자랄 수 있다).
    if (found.failed) return failHtml({retry:'data-photos-word-retry', text:'사진을 찾지 못했어요', reason:found.failed.reason});
    if (found.rest) return waitHtml({rows:1, h:72}); // 아래에 옛 사진이 더 있다 — 이 줄이 가까워지면 저절로 이어 받는다(watchFoot)
    if (!shown && found.drive) return waitHtml({rows:1, h:72});
    return shown ? esc(foundText(shown)) : FIND_NONE;
  }
  if (photoQ && !loading) {
    const btn = ended ? '' : ` <button type="button" class="mini" ${more}>더 찾기</button>`;
    if (shown) return btn ? `받은 ${got}장에서 찾았어요${btn}` : '';
    return ended ? FIND_NONE : `받은 ${got}장에는 맞는 사진이 없어요${btn}`;
  }
  return ended ? '' : waitHtml({rows:2, h:72});
}
// 밑 줄 없이 한 번에 받는 격자(앨범 안·휴지통·앨범 목록): 찾는데 맞는 것이 없으면 한 줄.
const findNoneHtml = (text = FIND_NONE) => emptyHtml(text, {attrs:'data-photos-find-none'});
let io = null;
function watchFoot(foot) {
  io?.disconnect();
  if (tab !== 'all') return;
  if (photoQ) {
    if (!found || found.done || found.failed || found.loading) return;
    if (!('IntersectionObserver' in window)) { void moreFound(); return; }
    io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { io.disconnect(); void moreFound(); } }, {rootMargin:'1500px 0px'});
    io.observe(foot);
    return;
  }
  if (ended || failed) return;
  if (!('IntersectionObserver' in window)) { loadMore(); return; }
  io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) loadMore(); }, {rootMargin:'600px 0px'});
  io.observe(foot);
}
// ---- S71-64 PHOTO-위로넘기기(사용자 11/26 22:40 "특정 월에 갔을 때 위로 스크롤이 안되네 … 다른 월로 갈 수 있어야"): 건너뛴 달 위로도 이어 받기 ----
// 원인: 달로 건너뛰면 from(그 달 끝)부터 아래로만 받았다(loadMore → 출처마다 from 앞 사진). 위쪽(더 최근)을 받는 길이 없어 맨 위에서 멈췄다.
// 고침: 서버는 그대로(출처마다 '이 시각보다 앞' 받기만 있음). 위 경계 up.cursor에서 달 눈금(bar)으로 한 번에 받을 위 끝(hi)을 정하고,
// 출처마다 hi 앞부터 받아 up.cursor 아래로 내려가면 멈춘다 → 받은 [up.cursor, hi) 사진을 출처 목록 앞에 붙인다(아래로 받는 자리·다음 쪽 기준은 그대로).
// 붙일 때 보던 사진 칸이 화면에서 같은 자리에 있게 스크롤을 그만큼 옮긴다(keepAnchor). 받는 동안 다른 출처를 기다렸다 한꺼번에 붙인다(사이가 비지 않게).
const UP_PAGES = 100; // 걸음 하나는 LOAD_STEP_MS 안(within)
function watchTop() {
  upIo?.disconnect(); upIo = null;
  const el = body.querySelector('[data-photos-up]');
  if (!el || !up || up.ended || !up.ready || up.failed || up.loading || tab !== 'all' || level !== 'day' || photoQ) return;
  if (!('IntersectionObserver' in window)) { loadUp(); return; }
  upIo = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) loadUp(); }, {rootMargin:'600px 0px'});
  upIo.observe(el);
}
// 한 번에 받을 위 끝: 위 경계보다 최근 달을 오래된 달부터 PAGE_SIZE장 넘게 모은 달의 끝. 남은 달을 다 모으면 null(맨 위까지). 달 눈금을 아직 모르면 undefined.
function upTop() {
  if (filter === 'star') return null; // 별표는 모두 받아도 적다(loadMore ★와 같음)
  if (!bar.length) return barFor === filter ? null : undefined;
  const lo = Date.parse(up.cursor.t);
  const newer = bar.filter(m => Date.parse(monthCursor(m.key).t) > lo).reverse();
  let n = 0;
  for (let k = 0; k < newer.length - 1; k++) { n += newer[k].n; if (n >= PAGE_SIZE) return monthCursor(newer[k].key); }
  return null;
}
const belowUp = (it, lo) => Date.parse(it.taken_at) < Date.parse(lo.t);
// 한 출처의 [lo, hi) 사진(최신 먼저). 받다가 lo 아래로 내려가면 멈춘다.
async function upStream(source, lo, hi, alive, r) {
  const out = [];
  const keep = list => { for (const it of list) { if (belowUp(it, lo)) return true; out.push(it); } return false; };
  if (source === 'onedrive' && filter === 'star') {
    await ensureStars(r);
    for (const ids of chunks(starIds(), STAR_CHUNK)) {
      let cursor = null;
      for (let guard = 0; guard < 50; guard++) {
        const page = await odLibrary(rt, {filter:'star', starIds:ids, cursor, limit:200, sort:DEFAULT_SORT});
        if (!alive()) return null;
        out.push(...page.items.map(toItem).filter(it => !belowUp(it, lo))); cursor = page.next;
        if (!cursor) break;
      }
    }
    return out.sort(sortCompare(DEFAULT_SORT));
  }
  if (source === 'phone' && filter === 'star') {
    const list = await phoneStarList(r);
    return alive() ? list.filter(it => !belowUp(it, lo)) : null;
  }
  if (source === 'onedrive') {
    let cursor = hi;
    for (let guard = 0; guard < UP_PAGES; guard++) {
      const page = await odLibrary(rt, {filter, cursor, limit:PAGE_SIZE, sort:DEFAULT_SORT});
      if (!alive()) return null;
      if (keep(page.items.map(toItem)) || !page.next) break;
      cursor = page.next;
    }
    return out;
  }
  if (source === 'gdrive') {
    let before = hi ? gdriveFrom(hi.t) : null;
    for (let guard = 0; guard < UP_PAGES; guard++) {
      const page = await gdList(rt, {before, limit:PAGE_SIZE});
      if (!alive()) return null;
      const got = (Array.isArray(page?.items) ? page.items : []).map(gdriveToItem).filter(Boolean);
      if (keep(got) || page?.more !== true || !got.length) break;
      before = gdriveBefore(got[got.length - 1]);
    }
    return filter === 'video' ? out.filter(x => x.video) : out;
  }
  let offset = 0;
  for (let guard = 0; guard < UP_PAGES; guard++) {
    const page = await phone.page({sort:DEFAULT_SORT, filter, offset, limit:PAGE_SIZE, before:hi ? Date.parse(hi.t) : null, ...(await hideArg())});
    if (!alive()) return null;
    if (keep(page.items) || page.next === null || page.next === undefined) break;
    offset = page.next;
  }
  return out;
}
function loadUp() {
  if (!up || up.ended || up.loading || up.failed || !up.ready || !anyUse()) return up?.loading || null;
  const hi = upTop();
  if (hi === undefined) return null; // 달 눈금이 오면(paintRail → paintListEnd) 다시 본다
  const r = run, mine = up, lo = up.cursor;
  const alive = () => current(r) && up === mine;
  const u = useSrc(), names = [];
  if (u.onedrive) names.push('onedrive');
  if (u.phone) names.push('phone');
  if (u.gdrive && gdFilterOk() && filter !== 'star') names.push('gdrive');
  mine.loading = (async () => {
    let got = null;
    try { got = await within(() => Promise.all(names.map(n => upStream(n, lo, hi, alive, r))), LOAD_STEP_MS); }
    catch (error) { if (alive()) mine.failed = isLoadTimeout(error) ? '응답이 없어요' : readErrorText(error); }
    finally { mine.loading = null; }
    if (!alive()) return;
    if (got && !got.some(x => x === null)) {
      names.forEach((n, k) => {
        if (n === 'onedrive') odList = appendItems(got[k], odList);
        else if (n === 'phone') phList = appendItems(got[k], phList);
        else gdItems = appendItems(got[k], gdItems);
      });
      mine.cursor = hi; mine.ended = !hi;
    }
    if (tab === 'all' && level === 'day') keepAnchor(() => { remerge(); paintList(); });
  })();
  return mine.loading;
}
// 목록 위쪽에 칸이 더해질 때 보던 칸(맨 위 줄 아래 처음 보이는 칸)이 화면에서 같은 자리에 있게 스크롤을 옮긴다.
function keepAnchor(fn) {
  const edge = Math.max(0, headEdge()), was = window.scrollY;
  let a = null;
  for (const c of fromEdge(edge, '[data-photos-id]')) { const top = c.getBoundingClientRect().top; if (top + c.offsetHeight > edge) { a = {id:c.dataset.photosId, top}; break; } }
  fn();
  if (!a) return;
  const el = body.querySelector(`[data-photos-id="${CSS.escape(a.id)}"]`);
  const d = el ? el.getBoundingClientRect().top - a.top : 0;
  if (Math.abs(d) >= 1) window.scrollBy(0, d);
  // 여기서 옮긴 스크롤이든 브라우저가 스스로 맞춘 것(scroll anchoring, 그때 d = 0)이든 손으로 민 것이 아니다(요청 4203) — 머리 줄 보임/숨김 그대로.
  // 전에는 앞의 것만 알려, 달로 건너뛴 뒤 위쪽 사진이 붙는 순간 머리 줄과 [최신으로]가 저절로 숨었다.
  if (window.scrollY !== was) headReveal.rebase();
  railSync(); // 자리를 맞춘 뒤의 '지금 보는 달'로 — 다음 스크롤 이벤트까지 미루면 그사이 손잡이가 딴 달에 가 있다
}
// 머리 줄 [↑ 최신으로]: 달·날로 건너뛰어 보는 동안만(맨 위 최신 사진부터 다시).
function paintNewest() { const b = h$('[data-photos-newest]'); if (b) b.hidden = !(from && tab === 'all' && level === 'day'); fitHead(); }
// 한 달의 날별 장수·대표 사진(달력·월 칸 대표 사진이 같이 쓴다). 같은 달·거르기·출처는 한 번만 받는다.
async function monthDays(key, want, r) {
  const u = useSrc(), cacheKey = `${want}:${key}:${u.onedrive ? 'o' : ''}${u.phone ? 'p' : ''}`;
  let days = calData.get(cacheKey);
  if (days) return days;
  await ensureStars(r);
  // 대표 사진은 별표한 것 먼저: 그 달 별표 id만 보낸다(500개까지).
  // S53-3: 두 출처를 함께 받는다(한 출처가 느려도 다른 출처를 차례로 기다리지 않게).
  const odJob = (async () => {
    if (!u.onedrive) return {};
    const ids = starIds().filter(id => (starDay.get(id) || '').startsWith(key + '-')).slice(0, STAR_CHUNK);
    return want === 'star' && !ids.length ? {} : (await odDays(rt, key, {filter:want, starIds:ids.length || want === 'star' ? ids : null})).days;
  })();
  const phJob = (async () => {
    if (!u.phone) return {};
    if (want === 'star') return daysFromItems(await phoneStarList(r), key);
    return phone.days(key, {filter:want, prefer:phoneStarIds(), ...(await hideArg())});
  })();
  // 한 출처만 못 받으면 받은 출처로 그리고(기억하지 않음 — 다음에 다시 받는다) missed에 그 출처를 적는다. 둘 다 못 받으면 실패.
  const [odR, phR] = await Promise.allSettled([odJob, phJob]);
  if (odR.status === 'rejected' && (phR.status === 'rejected' || !u.phone)) throw odR.reason;
  if (phR.status === 'rejected' && !u.onedrive) throw phR.reason;
  days = mergeDays(odR.status === 'fulfilled' ? odR.value : {}, phR.status === 'fulfilled' ? phR.value : {});
  if (odR.status === 'rejected' || phR.status === 'rejected') {
    const bad = odR.status === 'rejected' ? {name:'onedrive', error:odR.reason} : {name:'phone', error:phR.reason};
    Object.defineProperty(days, 'missed', {value:`${SOURCE_TEXT[bad.name]} · ${readErrorText(bad.error)}`});
    return days;
  }
  calData.set(cacheKey, days);
  return days;
}
async function renderCalendar() {
  io?.disconnect();
  const g = listGate();
  if (g) { body.innerHTML = g; return; }
  calCursor ||= thisMonth();
  const ym = calCursor, r = run, key = monthKey(ym.year, ym.month), want = filter;
  const headHtml = `<div class="photos-cal-head"><button type="button" class="mini" data-photos-cal="-1" aria-label="이전 달">‹</button><b>${ym.year}년 ${ym.month + 1}월</b><button type="button" class="mini" data-photos-cal="1" aria-label="다음 달">›</button></div>`
    + (useSrc().gdrive ? '<p class="photos-muted photos-top" data-photos-gd-cal>구글 드라이브 사진은 달력에 아직 안 나와요</p>' : '');
  let days = calData.get(`${want}:${key}:${useSrc().onedrive ? 'o' : ''}${useSrc().phone ? 'p' : ''}`);
  if (!days) {
    body.innerHTML = `${headHtml}${waitHtml({rows:4, h:72})}`;
    try { days = await monthDays(key, want, r); }
    catch (error) { if (current(r) && tab === 'calendar' && calCursor === ym) body.innerHTML = `${headHtml}<p class="photos-muted">사진을 읽지 못했어요: ${esc(readErrorText(error))} <button type="button" class="mini" data-photos-cal-retry>다시</button></p>`; return; }
    if (!current(r) || tab !== 'calendar' || calCursor !== ym || filter !== want) return;
  }
  const {lead, cells} = calendarFromDays(ym, days), today = seoulDateKey(new Date());
  const grid = document.createElement('div');
  grid.className = 'photos-cal';
  for (const w of ['일', '월', '화', '수', '목', '금', '토']) grid.append(Object.assign(document.createElement('span'), {className:'photos-cal-w', textContent:w}));
  for (let k = 0; k < lead; k++) grid.append(Object.assign(document.createElement('span'), {className:'photos-cal-cell is-blank'}));
  for (const c of cells) {
    const el = document.createElement(c.count ? 'button' : 'span');
    el.className = c.day === today ? 'photos-cal-cell ds-today ds-today-sm' : 'photos-cal-cell';
    if (c.count) { el.type = 'button'; el.dataset.photosCalDay = c.day; el.setAttribute('aria-label', `${dayHead(c.day)}, 사진 ${c.count}장`); el.append(photoEl(c.rep, 'small', {label:'', retry:false})); }
    el.append(Object.assign(document.createElement('span'), {className:c.day === today ? 'photos-cal-n ds-today-num' : 'photos-cal-n', textContent:String(c.n)}));
    if (c.count) el.append(Object.assign(document.createElement('span'), {className:'photos-cal-c', textContent:String(c.count)}));
    grid.append(el);
  }
  // S53-3: 한 출처만 못 받았으면 받은 출처 달력 위에 한 줄 안내.
  const missed = days.missed ? failHtml({retry:'data-photos-cal-retry', reason:days.missed}) : '';
  body.innerHTML = headHtml + missed; body.append(grid);
}
// ---- [지도](장소별 보기, 이슈 5455번 · 보기 상자로 옮김 5616번). 그리는 곳은 photo-places.js, 잇는 곳은 photos-places-link.js 하나. ----
const placeView = createPlacesLink({allowed:() => featuresNow(rt), body, tab:() => tab, setTab:v => { nameDone(null); tab = v; }, render:() => render(),
  gone:item => hidden.has(item.id), drop:ids => ids.forEach(id => hidden.add(id)), keep:ids => ids.forEach(id => hidden.delete(id)), stopSelect:() => { select.stop(); paintSelect(); },
  copies:item => copiesOf(item, copyMap), root, select, picked:() => pickedItems(), cols:() => colsFor(isWide(), colsSaved), photo:item => photoEl(item, 'small', {label:'', retry:false}), infoChanged:() => photoStripSpotChanged(), paintSelect:() => paintSelect(), notify,
  newGrid, cell, painted:() => { paintSize(); paintSelect(); }, near:nearOptions, addCopies:more => { copyMap = new Map([...copyMap, ...more]); },
  create:(m, own) => m.createPhotoPlaces({...own, rt, phone, host:body, use:useSrc, hide:hideArg, notify, isStarred, photo:(item, opts) => photoEl(item, 'small', {label:'', retry:false, ...opts}), gone:item => hidden.has(item.id),
    dark:() => /dark/.test(getComputedStyle(document.documentElement).colorScheme), open:(list, i) => { placeView.useCopies(); openViewer(i, {list:() => placeView.alive(list)}); }})});
// PHOTO-연월보기(S49-48): [사진] 탭의 월 보기·연 보기. 칸 수 단계 끝에서 [－]·오므리기로 넘어온다(계산은 photo-zoom-model.mjs).
// 한 화면 소유자·최종 그리기는 이 함수 하나: 해 머리 + 월 줄(월 보기) 또는 해 줄(연 보기). 줄이 보일 때 그 달의 날 대표 사진을 받아(달력과 같은 monthDays 읽기, 새 AI·새 큰 요청 없음) 작은 칸에 끼운다.
// 대표는 별표 먼저, 그다음 이른 날. 줄을 누르면 한 단계 크게(연 → 그 해 월 보기, 월 → 그 달 일별). 뒤로가기는 이전 단계(라우터 겹 하나).
const zoomDevice = () => filesDeviceKind({ua: navigator.userAgent || '', narrow: !!globalThis.matchMedia?.(PHONE_WIDTH_QUERY)?.matches});
let zio = null;
async function renderZoom({focusYear = 0} = {}) {
  io?.disconnect(); zio?.disconnect(); zio = null;
  const g = listGate();
  if (g) { body.innerHTML = g; return; }
  const r = run, want = filter, lv = level;
  body.innerHTML = waitHtml({rows:3, h:72});
  await loadBar(r);
  if (!current(r) || tab !== 'all' || level !== lv || filter !== want) return;
  const groups = groupMonths(bar);
  // S73-142: 월·연 보기의 달 장수는 원드라이브·폰만 센다(구글 드라이브는 서버 달 장수가 아직 없음 — [달력]과 같은 사실 안내 한 줄). 구글 드라이브만 쓰면 '없음' 대신 이 줄.
  const gdZoom = useSrc().gdrive ? '<p class="photos-muted photos-top" data-photos-gd-zoom>구글 드라이브 사진은 월·연 보기에 아직 안 나와요</p>' : '';
  if (!groups.length) { body.innerHTML = gdZoom || emptyHtml(); return; }
  const wide = isWide(), per = stripCount(lv, wide);
  const wrap = document.createElement('div');
  wrap.className = 'photos-zoom'; wrap.dataset.photosZoom = lv; wrap.style.setProperty('--zn', String(per));
  // 줄 = 머리 단추(이름·장수 → 한 단계 크게) + 작은 사진 칸들(사진 하나 → 그 사진 열기). 누르기 주인은 눌린 자리 하나다(사진 위를 눌러 달로 가지 않는다).
  const row = (title, n, go, label, keys) => {
    const el = document.createElement('div');
    el.className = 'photos-zrow'; el._zkeys = keys;
    const head = document.createElement('button');
    head.type = 'button'; head.className = 'photos-zt'; head.dataset.photosZgo = go; head.setAttribute('aria-label', `${label}, 사진 ${n}장`);
    head.innerHTML = `<b>${esc(title)}</b><span>${n}장</span>`;
    const strip = document.createElement('span');
    strip.className = 'photos-zstrip';
    for (let k = 0; k < Math.min(per, n); k++) strip.append(Object.assign(document.createElement('span'), {className:'photos-zph'}));
    el.append(head, strip);
    return el;
  };
  for (const gr of groups) {
    if (lv === 'month') {
      wrap.append(Object.assign(document.createElement('h3'), {className:'photos-zy', innerHTML:`${gr.year}<span>${gr.n}장</span>`, id:`photosZy${gr.year}`}));
      for (const m of gr.months) wrap.append(row(`${m.month + 1}월`, m.n, `month:${m.key}`, monthLabelKo(m.key), [m.key]));
    } else {
      wrap.append(row(String(gr.year), gr.n, `year:${gr.year}`, `${gr.year}년`, yearSampleMonths(gr.months, per).map(m => m.key)));
    }
  }
  body.innerHTML = gdZoom; body.append(wrap);
  const fill = async el => {
    if (el._zdone) return;
    el._zdone = true;
    const slots = [...el.querySelectorAll('.photos-zph')], keys = el._zkeys || [], each = Math.ceil(slots.length / Math.max(1, keys.length));
    const reps = [];
    for (const key of keys) {
      try {
        const days = await monthDays(key, want, r);
        if (!current(r) || tab !== 'all' || level !== lv || !el.isConnected) return;
        reps.push(...pickReps(calendarFromDays(parseMonth(key), days).cells, each, isStarred));
      } catch { /* 대표를 못 받아도 줄(이름·장수)은 그대로 눌러서 갈 수 있다 */ }
    }
    reps.slice(0, slots.length).forEach((rep, k) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'photos-zph has-photo'; b.dataset.photosZopen = rep.day || ''; b._rep = rep;
      b.setAttribute('aria-label', `${rep.day ? dayHead(rep.day) : ''} ${rep.video ? '동영상' : '사진'} 열기`.trim());
      b.append(photoEl(rep, 'small', {label:'', retry:false}));
      slots[k].replaceWith(b);
    });
  };
  const rows = [...wrap.querySelectorAll('.photos-zrow')];
  if (globalThis.IntersectionObserver) {
    zio = new IntersectionObserver(entries => { for (const e of entries) if (e.isIntersecting) { zio?.unobserve(e.target); fill(e.target); } }, nearOptions('300px 0px'));
    rows.forEach(el => zio.observe(el));
  } else rows.forEach(fill);
  if (focusYear) requestAnimationFrame(() => document.getElementById(`photosZy${focusYear}`)?.scrollIntoView({block:'start'}));
}
// 보기 단계를 옮긴다(저장은 서버 view_prefs.photo_zoom, 이 기기 종류 칸). 라우터 겹(뒤로가기 = 이전 단계)은 줄을 눌러 들어갈 때만 쌓는다.
let zoomLayers = [], stageDirty = false;
function closeZoomLayer() { // 겹을 조용히 모두 닫는다(단계는 그대로)
  const list = zoomLayers; zoomLayers = [];
  for (const e of list.reverse()) { e.dead = true; e.layer?.close(); }
}
function zoomSave(next) { level = next; viewPrefs.setPhotoZoom?.(zoomDevice(), next); }
// 줄을 눌러 한 단계 크게 들어갈 때 겹 하나를 쌓는다: 뒤로가기 = 그 겹만 닫고 이전 단계(연 → 월 → 일 순서로 쌓이면 일 → 월 → 연으로 돌아온다).
function openZoomLayer(prev) {
  if (!window.KPTURouter?.layer?.open) return;
  const e = {prev, dead: false, layer: null};
  e.layer = window.KPTURouter.layer.open(`photos-zoom-${zoomLayers.length + 1}`, {reopen:() => {}, close:() => {
    if (e.dead) return true;
    zoomLayers = zoomLayers.filter(x => x !== e);
    if (tab === 'all' && level !== e.prev) { zoomSave(e.prev); render(); }
    return true;
  }}) || null;
  if (e.layer) zoomLayers.push(e);
}
// [－][＋]·두 손가락: 일별 칸 수 → 월 → 연. 바뀌었으면 true. 단계가 바뀌면 stageDirty — 손동작 중에는 닿은 칸을 지우지 않고 끝나고 다시 그린다.
function changeStage(dir) {
  // UI-폴더줄크기(S69-99): 폰 [폴더]의 '그 폴더만'(격자)에서도 두 손가락은 칸 수만 바꾼다(전의 '오므리기 = 나무로'는 없앰 — 돌아가기는 [‹]·뒤로·왼쪽 끝 밀기).
  if (tab !== 'all') return sizer.changeCols(dir);
  const res = stepZoom(level, dir, d => sizer.changeCols(d));
  if (!res.moved) return false;
  if (!res.cols) { closeZoomLayer(); zoomSave(res.level); stageDirty = true; }
  return true;
}
const stageChanged = () => { if (!stageDirty) sizeChanged(); };
const stageEnd = () => { if (stageDirty) { stageDirty = false; render(); } };
// 줄 누르기: 'month:2026-10' → 그 달 일별로, 'year:2026' → 그 해 월 보기로.
function zoomGo(go) {
  const [kind, key] = String(go).split(':');
  if (kind === 'month' && parseMonth(key)) {
    openZoomLayer('month'); zoomSave('day'); zio?.disconnect(); select.stop();
    jumpMonth(key); paintTools(); paintRail();
  } else if (kind === 'year' && /^\d{4}$/.test(key || '')) {
    openZoomLayer('year'); zoomSave('month'); paintTools(); renderZoom({focusYear:Number(key)});
  }
}
// 월·연 보기의 작은 사진 한 장 누르기: 그 날 목록으로 가서 그 사진을 크게 연다(홈 '오늘 사진'과 같은 길, showRequestedDay).
// 뒤로가기는 크게 보기 → 그 날 목록 → 월·연 보기 순서로 한 겹씩.
function zoomOpenPhoto(rep) {
  if (!rep?.day || !parseMonth(rep.day.slice(0, 7))) return;
  openZoomLayer(level); zoomSave('day'); zio?.disconnect(); select.stop();
  paintTools(); paintRail();
  return showRequestedDay({day:rep.day, key:rep.key || rep.id});
}
// [휴지통]: Web2에서 지운 사진. 열 때마다 서버가 30일 지난 것을 조금씩 원드라이브 휴지통으로 보낸다.
async function renderTrash({reload = false} = {}) {
  io?.disconnect();
  // PHOTO-출처모든칩: 원드라이브가 꺼지면 원드라이브 휴지통을 보이지 않는다. 폰 휴지통은 다루지 않고 안내 한 줄.
  if (noSource()) { body.innerHTML = NO_SOURCE_HTML; return; }
  const phoneLine = phoneOn() ? '<p class="photos-muted photos-top" data-photos-phone-trash>폰 휴지통은 갤러리 앱에서</p>' : '';
  if (!sources.onedrive) { body.innerHTML = phoneLine; paintSelect(); return; }
  const g = gate();
  if (g) { body.innerHTML = phoneLine + g; return; }
  const r = run;
  if (!trash || reload) {
    body.innerHTML = waitHtml({rows:4, h:72});
    try { trash = (await odTrashList(rt)).items.map(p => ({...toItem(p), trashed_at:p.trashed_at, purge_at:p.purge_at})); trashFailed = ''; }
    catch (error) { if (!current(r)) return; trash = null; trashFailed = odErrorText(error); }
    if (!current(r) || tab !== 'trash') return;
  }
  if (!trash) { body.innerHTML = `${phoneLine}<p class="photos-muted">휴지통을 읽지 못했어요: ${esc(trashFailed)} <button type="button" class="mini" data-photos-trash-retry>다시</button></p>`; return; }
  body.innerHTML = `${phoneLine}<p class="photos-muted photos-top" data-ctx-trash="photos" data-ctx-trash-n="${trash.length}">30일 뒤 원드라이브 휴지통으로 가요${trash.length ? ' · <button type="button" class="mini" data-photos-purge-all>모두 비우기</button>' : ''}</p>${trash.length ? '' : emptyHtml()}`;
  if (trash.length) { const grid = newGrid(); trash.forEach((item, i) => { if (!photoHit(item)) return; const b = cell(item, i); b.dataset.photosTrash = ''; grid.append(b); }); body.append(grid); if (!grid.childElementCount) body.insertAdjacentHTML('beforeend', findNoneHtml()); }
  paintSize(); paintSelect();
}
// FILES-다시그리기메뉴자리: 뒤에서 목록·폴더·앨범을 다시 그려도 열린 ⋯ 메뉴(폴더·폰 폴더·구글 드라이브 폴더·사진·앨범)는 닫지 않고
// 같은 칸의 새 단추에 붙인다(공용 anchored-menu keepMenus — 자료실·[파일]과 같은 길). 그 칸이 사라졌거나 안 보이면 그때만 닫는다.
// 메뉴들은 아래(파일 뒤쪽)에서 만들어지므로 처음 그리기(메뉴가 아직 없음)에서는 건너뛴다.
let photoMenusMade = false;
const PHOTO_MENU_SPOT = {attrs: ['data-photos-fx-more', 'data-photos-pf-more', 'data-photos-gf-more', 'data-photos-al-more', 'data-photos-id', 'data-photos-folder', 'data-photos-pf', 'data-photos-gf'], zones: ['.photos-fx-tree', '.photos-fx-pane', '[data-photos-body]']};
function keepPhotoMenus(paint) { return photoMenusMade ? keepMenus([folderMenu, phoneFolderMenu, gdFolderMenu, photoMenu, albumMenu], PHOTO_MENU_SPOT, paint) : paint(); }
function render(opts) { return keepPhotoMenus(() => renderNow(opts)); }
// join = 찾은 사진이 이미 보이면 다시 그리지 않고 더하기만(늦게 온 구글 드라이브).
function renderNow({join = false} = {}) {
  if (tab === MAP_TAB && placeView.denied()) { setTab('all'); window.KPTURouter?.setPlace?.('photos', {tab:null}); return; } // 허용이 없는데 주소로 들어온 tab=map
  // '비슷한 사진' 거르기는 [사진] 보기에서만 뜻이 있다(달력 등에서는 전체로 본다 — 저장한 값은 그대로).
  if (filter === ALIKE_FILTER && tab !== 'all') filter = 'all';
  h$('[data-photos-view]').value = inPlaces(tab) ? MAP_TAB : tab;
  paintTools(); paintSortButton();
  paintOd(); paintBodyPinch();
  // S48-17: 비운 사진 목록(폰 앱 + 원드라이브 연결). 받으면 보이는 목록에 섞는다.
  if (kept === null && phone.usable && ready()) ensureKept().then(() => { if (kept?.length) keptChanged(); });
  askContent({again:true}); askWords(); // 친 말이 있으면 지금 쓸 수 있는 곳에서(이미 물은 것이면 그대로)
  if (tab === 'calendar') { select.stop(); paintSelect(); paintRail(); renderCalendar(); return; }
  if (tab === MAP_TAB) { io?.disconnect(); select.stop(); paintSelect(); paintRail(); placeView.render(); return; }
  if (inPlaces(tab)) { paintRail(); placeView.renderGrid(); return; }
  if (tab === 'trash') { paintRail(); renderTrash(); return; }
  if (tab === 'folders') { paintRail(); renderFolders(); return; }
  if (tab === 'albums') { paintRail(); renderAlbums(); return; }
  if (tab === PEOPLE_TAB) { paintRail(); renderPeople(); return; }
  if (filter === ALIKE_FILTER) { select.stop(); paintSelect(); paintRail(); renderAlike(); return; }
  if (level !== 'day') { select.stop(); paintSelect(); paintRail(); renderZoom(); return; }
  // LOAD-끝있는불러오기: 화면·탭으로 돌아오면 실패한 불러오기는 다시(실패 글 대신 회색 빈 줄부터).
  if (failed && !loading) { failed = ''; autoAgain = true; }
  const shown = join && !listGate() ? body.querySelector('[data-photos-list]') : null;
  if (shown) joinDrive(shown); else paintList({full:true});
  if (!listGate() && !ended && (!items.length || (photoQ && !odList.length && !phList.length && !gdItems.length))) loadMore();
}
// S71-25 PHOTO-머리한줄: 맨 위 한 줄 [사진 ▾][거르기 ▾] …… [순서][가져올 곳] 찾기 [⋯]. 탭마다 보이기만 바꾼다(가져올 곳은 모든 탭 — 앨범 장수도 켜진 출처로 센다).
// ⋯ 안 = 크기 [－][＋](달력·지도 빼고) · [새 앨범](앨범 목록만). 앨범 목록에서 [－＋]는 사진 칸 수 대신 앨범 보기 크기 세 단계. 달력·지도는 ⋯에 넣을 것이 없어 ⋯도 없다.
const albumSizing = () => tab === 'albums' && !album;
const headMenuEmpty = () => tab === 'calendar' || tab === MAP_TAB || (tab === PEOPLE_TAB && !people.now?.photos()); // 사람 목록에는 ⋯에 넣을 것(크기)이 없다
function paintTools() {
  h$('[data-photos-filter]').hidden = tab !== 'all' && tab !== 'calendar'; // [지도]는 거르지 않는다(위치 있는 사진 모두)
  paintMapOption(); paintPeopleOption(); paintAlikeOption();
  h$('[data-photos-head-more]').hidden = headMenuEmpty();
  paintSize(); paintBurstButton(); paintNewest();
}
function paintTuck() {
  h$('[data-photos-sort]').hidden = tab === 'calendar' || tab === MAP_TAB || tab === 'trash' || inPlaces(tab) || tab === PEOPLE_TAB || tucked() || alikeShown();
  h$('[data-photos-src-pick]').hidden = tab === PEOPLE_TAB || inPlaces(tab) || tucked(); // [사람]은 폰 사진만이라 가져올 곳을 고르지 않는다
  paintSrcProblem();
}
// 폰(~599px) 머리 줄에 단추가 다 서는지 잰다: 둘을 꺼내 놓고 줄 끝 [⋯]이 줄 밖으로 나가면 둘을 ⋯ 안으로. 같은 일 안이라 그려지기 전에 정해진다.
// 줄이 안 보이거나(다른 화면) 찾기 칸을 펼친 동안은 재지 않는다(그때 답을 그대로 둔다).
const PHONE_HEAD = window.matchMedia('(max-width:599px)');
function fitHead() {
  const line = srcBox.closest('.mobile-shell-header'), more = h$('[data-photos-head-more]');
  if (!PHONE_HEAD.matches || tab !== 'all') headOver = false;
  else if (!TIGHT.matches && line?.getClientRects().length && !line.classList.contains('sf-open')) {
    headOver = false; paintTuck();
    headOver = more.getBoundingClientRect().right > line.getBoundingClientRect().right - parseFloat(getComputedStyle(line).paddingRight) + 1;
  }
  paintTuck();
}
const SIZE_LABEL = {'-1':['사진 작게(한 줄 칸 늘리기)', '앨범 작게 보기'], '1':['사진 크게(한 줄 칸 줄이기)', '앨범 크게 보기']};
// 크기 [－][＋]는 ⋯ 메뉴 안(#photosHeadMenu)에만 있다 — 메뉴가 열려 있을 때만 칠한다(열 때 onOpen이 다시 칠함).
const sizeHost = () => document.getElementById('photosHeadMenu');
function paintSize() {
  const host = sizeHost(); if (!host || host.hidden) return;
  if (!albumSizing()) {
    host.querySelectorAll('[data-photo-size]').forEach(b => b.setAttribute('aria-label', SIZE_LABEL[b.dataset.photoSize]?.[0] || ''));
    sizer.paintButtons(host);
    if (tab === 'all' && level !== 'day') host.querySelectorAll('[data-photo-size]').forEach(b => { b.disabled = !canStep(level, Number(b.dataset.photoSize), true); b.title = level === 'year' ? '연 보기' : '월 보기'; });
    else if (tab === 'all') host.querySelector('[data-photo-size="-1"]')?.removeAttribute('disabled');
    return;
  }
  const v = albumView();
  host.querySelectorAll('[data-photo-size]').forEach(b => {
    b.disabled = stepAlbumView(v, Number(b.dataset.photoSize)) === v;
    b.title = `앨범 보기: ${ALBUM_VIEW_TEXT[v]}`;
    b.setAttribute('aria-label', SIZE_LABEL[b.dataset.photoSize]?.[1] || '');
  });
}
// 앨범 보기 단계: 서버 view_prefs.album_view(폰·컴퓨터 같음). 서버가 아직 칸을 모르면(DB 적용 전) 쓰기가 거절되어도 이번 접속 동안은 고른 단계(메모리만, 기기 저장 없음).
let albumViewChosen = null;
const albumView = () => albumViewChosen || validAlbumView(viewPrefs.get('album_view'));
function changeAlbumView(dir, {paint = true} = {}) {
  const v = albumView(), next = stepAlbumView(v, dir);
  if (next === v) return false;
  albumViewChosen = next; viewPrefs.set('album_view', next, {rejectable:true});
  if (paint) renderAlbums();
  return true;
}
// S47-26(요청함 11/01 12:44): 앨범 목록 위 두 손가락 펼치기 = 한 단계 크게, 오므리기 = 한 단계 작게([－][＋]와 같은 값·같은 서버 기억).
// PHOTO-빈곳핀치(요청함 11/01 21:40 보완): 앨범이 적어 아래가 비어도 본문 어디서든(빈 곳 포함) 받는다. 위쪽 두 줄·하단바는 본문 밖이라 제외.
//   [사진]·[폴더]·앨범 안·휴지통도 같은 규칙(달력 제외) — 격자 위는 격자 자신의 핀치(newGrid)가, 격자 밖 본문(빈 곳·폴더 줄·날짜 줄)은 여기서 같은 칸 수를 바꾼다.
// 공용 핀치(photo-grid-size.js attachPinch)를 사진 본문 칸에 한 번 붙인다. 앨범은 손동작 중에는 목록 칸을 그대로 둔 채 보기 표시(data-view)만 바꾸고
// (닿은 칸을 지우면 나머지 손동작이 끊긴다), 손을 떼면 그 보기로 다시 그린다.
const bodyPinch = () => (albumSizing() ? 'album' : tab === 'folders' && fxTreeShown() ? '' : tab !== 'calendar' && tab !== MAP_TAB ? 'grid' : '');
let albumPinched = false;
attachPinch(body, () => {
  if (bodyPinch() === 'grid') { stageChanged(); return; }
  const list = body.querySelector('[data-photos-albums]');
  if (list) list.dataset.view = albumView();
  paintSize();
}, dir => {
  const m = bodyPinch();
  if (m === 'grid') return changeStage(dir);
  return m === 'album' && changeAlbumView(dir, {paint:false}) ? (albumPinched = true) : false;
}, {
  when: event => !!bodyPinch() && !event.target?.closest?.('[data-diary-grid]'),
  onEnd: () => { stageEnd(); if (albumPinched) { albumPinched = false; if (albumSizing()) renderAlbums(); } },
});
// 본문이 짧아도 화면 아래까지 손가락을 받도록 본문 칸 높이를 채우고(CSS), 그 탭에서는 두 손가락을 화면 확대 대신 보기 크기로 쓴다.
// S51-24 UI-빈칸손짓: 본문 칸은 늘 아래 빈 곳까지(예전 100svh - 240px 어림 대신 공용 gesture-fill.js가 잰 높이).
fillGestureArea(body);
// UI-폴더줄크기(S69-99, 사용자 11/25 08:23): [폴더] 나무(폰 나무·PC 왼쪽 나무) 위 두 손가락 벌리기·오므리기(PC Ctrl+휠) = 폴더 줄 크기 한 단계(row-size.js, 모든 폴더 화면 같은 값).
// 그 폴더로 들어가기는 ⋯ [이 폴더로 들어가기](PC 우클릭도 같은 메뉴)로만. 사진 격자 위는 위 attachPinch(사진 칸 수) 그대로.
bindFolderPinch(body, {enabled:at => tab === 'folders' && !select.active && (fxTreeShown() || (treeWide() && !!at?.closest?.('[data-photos-fx-tree]')))});
// FILES-폰폴더위로 ④⑤: 폰 '그 폴더만'에서 화면 왼쪽 끝에서 오른쪽으로 밀기 = [‹]와 같은 곳(fxUp). 손짓 칸은 사진 화면 칸 전체(왼쪽 여백까지).
bindEdgeBack(body.closest('.view-panel') || body, {enabled:() => tab === 'folders' && !treeWide() && !fxTreeShown() && !select.active, onBack:() => fxUp()});
const paintBodyPinch = () => { if (bodyPinch()) body.dataset.photosPinch = ''; else delete body.dataset.photosPinch; };
function sizeChanged() { root.querySelectorAll('[data-diary-grid]').forEach(sizer.paintGrid); reparkBlocks(); placeView.resized(); paintSize(); }
globalThis.matchMedia?.(WIDE_QUERY)?.addEventListener?.('change', () => { placeView.resized(); paintSize(); });
const listFor = t => (t === 'trash' ? trash || [] : t === 'folders' ? (gdAt !== null ? gdFItems : pAt !== null ? pItems : fItems) : t === 'albums' ? aItems : t === PEOPLE_TAB ? uItems : inPlaces(t) ? placeView.items : t === MAP_TAB ? placeView.mapItems : items);
const shownList = () => listFor(tab);
function setListFor(t, list) {
  if (inPlaces(t)) placeView.setItems(list);
  else if (t === MAP_TAB) placeView.setMapItems(list);
  else if (t === 'folders') { if (gdAt !== null) gdFItems = list; else if (pAt !== null) pItems = list; else fItems = list; } else if (t === 'albums') aItems = list; else if (t === PEOPLE_TAB) uItems = list; else if (t === 'trash') trash = list;
  else {
    // [사진]: 빠진 칸은 hidden에 두어 다음 섞기에서도 빠지게, 돌아온 칸은 hidden에서 뺀다.
    const keep = new Set(list.map(x => x.id));
    for (const it of items) if (!keep.has(it.id)) hidden.add(it.id);
    for (const id of keep) hidden.delete(id);
    items = list;
  }
}
// 지금 보기의 사진 격자를 다시 그린다(지우기·옮기기·되돌리기 뒤).
function repaintShown() { if (tab === 'folders') { if (gdAt !== null) paintGdFolderGrid(); else paintFolderGrid(); } else if (tab === 'albums') renderAlbums(); else if (tab === PEOPLE_TAB) { if (people.now) people.now.repaint(); else render(); } else if (tab === 'trash') renderTrash(); else if (inPlaces(tab)) placeView.renderGrid(); else if (tab === MAP_TAB) placeView.render(); else paintList({full:true}); }
function paintStars() {
  root.querySelectorAll('[data-photos-open]').forEach(b => {
    const item = shownList()[cellIndex(b)]; if (!item) return;
    const on = isStarred(item), mark = b.querySelector('.diary-star-mark'); if (mark) mark.hidden = !on;
    b.setAttribute('aria-label', cellLabel(item, on));
  });
  photoStripRefresh();
}

// ---- 빠른 이동 막대(오른쪽 끝, [사진]에서 달이 둘 이상일 때) ----
// PHOTO-연도막대겹침(S49-45): 막대는 위 두 줄(보기 칩·출처 버튼 줄) 아래부터 시작하고, 연도 글자는 겹치지 않는 해만 보인다.
// 삼성·아이폰 갤러리처럼 스크롤하면 손잡이가 나타나 잠시 뒤 사라지고(PC는 마우스를 대면), 끌면 옆에 '2025년 10월' 말풍선이 뜨며 놓으면 그 달로 간다.
// S73-128 PHOTO-막대누르기통과(표준 J4): 누르기를 받는 것은 깨어 있는 손잡이(누르는 영역 폭 64px·높이 44px+위아래 12px)와 그 말풍선·가로 줄뿐이다.
// 막대 빈 곳·연도 글자·숨은 막대는 누르기를 받지 않아 아래 사진이 열린다(삼성·아이폰 갤러리). 손잡이는 꾹 눌러 잡고 끌어야 건너뛰고, 짧게 한 번 누르면 그 아래 사진이 열린다.
const RAIL_THUMB_H = 44, RAIL_AWAKE_MS = 1800, RAIL_MOVE_PX = 6;
let railSleepT = 0, railHover = false;
function railWake(ms = RAIL_AWAKE_MS) {
  if (rail.hidden) return;
  rail.classList.add('is-awake'); clearTimeout(railSleepT);
  // S73-11 PHOTO-빠른이동손잡이유지: 잡고 있는 동안(railDrag)은 숨김 예약을 하지 않고, 예약이 남아 있어도 그때 다시 본다.
  if (!railDrag && !railHover) railSleepT = setTimeout(() => { if (!railDrag && !railHover) rail.classList.remove('is-awake'); }, ms);
}
// 맨 위 줄(폰 앱 머리 줄·PC 상단 줄) 아래 끝. S71-25: 화면 안 도구 줄이 없어져 그 줄 대신 맨 위 줄을 잰다.
// 위 버튼 줄 아래끝. S71-59 UI-화면메뉴안으로: PC 틀은 단추 줄이 맨 위 줄이 아니라 화면 안 첫 줄(screen-tools.js lineSlot)이라
// 그 줄 아래끝 — 그 줄이 스크롤로 맨 위 줄 밑으로 들어가면 맨 위 줄 아래끝(둘 중 아래 것).
function headEdge() {
  const h = srcBox.closest('.mobile-shell-header, .app-topline, [data-screen-tools="line"]');
  const top = document.querySelector('#appView>.app-topline');
  // 요청 4203번: 머리 줄이 위에 붙은 채 숨어 있으면(data-rh-off) 그 자리는 비어 있다 — 아래 끝으로 치지 않는다.
  const bottom = el => (el && el.getClientRects().length && !(el.hasAttribute('data-rh-head') && el.parentElement?.hasAttribute('data-rh-off')) ? el.getBoundingClientRect().bottom : 0);
  return Math.max(bottom(h), h && h !== top && h.matches('[data-screen-tools="line"]') ? bottom(top) : 0);
}
function placeRail() {
  rail.style.top = `${Math.round(headEdge() + 4)}px`;
}
// 막대가 보이는 달: 찾는 중이면 찾은 사진의 달만.
const railBar = () => (photoQ ? foundBar : bar);
function paintRail() {
  const on = tab === 'all' && level === 'day' && !alikeShown() && anyUse() && railBar().length > 1 && !select.active && listSort() === DEFAULT_SORT;
  rail.hidden = !on;
  rail.querySelectorAll('.photos-rail-year').forEach(el => el.remove());
  if (!on) { railStop(); railHover = false; rail.classList.remove('is-awake'); markOff(); return; }
  if (!railDrag) placeRail(); // 잡고 있는 동안은 막대 자리도 손가락 아래 그대로(놓은 뒤 다시 그릴 때 맞춘다)
  // PHOTO-연월이동 A: 막대 옆 연도 눈금(해마다 한 번, 그 해 가장 최근 달 자리). 눈금은 읽어 주는 말에서 뺀다. 겹치는 해는 생략(yearLabels).
  const h = rail.getBoundingClientRect().height;
  // S73-149: 눈금 높이는 실제로 그려진 글자 높이로 잰다(폰 글자 크게 설정이면 10px 글자가 커져, 고정 12px로 잰 간격으론 연도끼리 겹쳤다).
  const probe = rail.appendChild(Object.assign(document.createElement('span'), {className:'photos-rail-year', textContent:'2026'}));
  const lh = probe.getBoundingClientRect().height || RAIL_YEAR_LABEL_H; probe.remove();
  for (const t of yearLabels(railBar(), h, Math.max(RAIL_YEAR_GAP, Math.ceil(lh * 2)), lh)) rail.append(Object.assign(document.createElement('span'), {className:'photos-rail-year', textContent:String(t.year), style:`top:${Math.round(t.pos)}px`}));
  // 손잡이는 언제나 지금 보는 달에 둔다. 아직 그린 날이 없을 때만 받은 첫 사진(건너뛰는 중이면 그 달) 자리.
  // 전에는 다시 그릴 때마다 받은 첫 사진의 달로 갔다가 다음 스크롤 때 돌아와, 더 받기가 끝나는 순간 손잡이가 딴 달로 튀었다(그때 누르면 손잡이를 놓치고 아래 사진이 골라졌다).
  const here = railHere(), top = items.length ? items[0].day.slice(0, 7) : (from ? from.cursor.t.slice(0, 7) : '');
  const at = here >= 0 ? here : Math.max(0, railBar().findIndex(m => m.key === top));
  // 잡고 있는 동안 목록이 다시 그려져도(더 받기·달 눈금 도착·창 크기) 손잡이·말풍선은 손가락 자리 그대로 — 놓은 뒤에만 지금 달로.
  if (railDrag) railPoint({clientY:railDrag.y}); else railAt(at);
  // 다시 그리기만으로는 손잡이를 깨우지 않는다(S73-128: 열자마자·더 받을 때마다 깨면 넘기기 전 오른쪽 줄 사진 누르기를 손잡이가 가로챘다).
}
// 손잡이를 막대 위 y(px)에 둔다(위·아래 끝에서 삐져나오지 않게). 위치 줄·연월 이름표는 손잡이 가운데 높이.
const thumbTo = px => {
  const h = rail.getBoundingClientRect().height, top = Math.round(Math.max(0, Math.min(Math.max(0, h - RAIL_THUMB_H), px - RAIL_THUMB_H / 2)));
  thumb.style.top = `${top}px`; railMark.style.top = bubble.style.top = `${top + RAIL_THUMB_H / 2}px`;
};
// S71-64 시안 B(사용자 11/26 22:38 "현재 위치표시가 … 조금 더 오비우스하게 가로로" · 22:39 "B"): 넘기는 동안(손가락·휠·막대 끌기)
// 화면 오른쪽 끝에서 화면 폭 1/6 길이 가로 줄(CSS)과 그 왼쪽 '2018년 3월' 이름표(bubble)가 지금 위치 높이에 뜬다. 멈추면 MARK_MS 뒤 사라짐(끄는 동안은 그대로).
const MARK_MS = 1000;
let markT = 0;
function markOn() {
  if (rail.hidden) return;
  railMark.hidden = false; bubble.hidden = !bubble.textContent;
  clearTimeout(markT);
  if (!railDrag) markT = setTimeout(markOff, MARK_MS);
}
function markOff() { clearTimeout(markT); if (railDrag) return; railMark.hidden = true; bubble.hidden = true; }
// 막대 손잡이 자리와 읽어 주는 값(달 순서 0 = 최신 달).
function railAt(k) {
  const m = railBar()[k]; if (!m) return;
  thumbTo(m.from * rail.getBoundingClientRect().height); bubble.textContent = monthLabelKo(m.key);
  rail.setAttribute('aria-valuemax', String(railBar().length - 1)); rail.setAttribute('aria-valuenow', String(k)); rail.setAttribute('aria-valuetext', monthLabelKo(m.key));
}
let railDrag = null;
const railMonth = y => { const r = rail.getBoundingClientRect(); return monthAt(railBar(), (y - r.top) / Math.max(1, r.height)); };
function showBubble(m, y) {
  if (!m) return;
  const r = rail.getBoundingClientRect();
  bubble.textContent = monthLabelKo(m.key); thumbTo(y - r.top); markOn();
  rail.setAttribute('aria-valuetext', monthLabelKo(m.key));
}
// S73-11 PHOTO-빠른이동손잡이유지(사용자 11/27 "손으로 잡고 위아래로 움직이다보면 사라짐 … 내가 놓기 전까지"):
// 잡고 있는 상태의 주인은 railDrag 하나({key, y, id} — 지금 달·손가락 높이·포인터). 누르는 순간 먼저 정하고(전에는 railWake가 먼저 불려
// 1.8초 숨김 예약이 걸려, 끄는 도중 손잡이가 사라졌다), 놓기·취소·잡기 풀림에서만 지운다. 숨김 예약(railWake·markOn)은 railDrag가 있으면 걸지 않는다.
const railPoint = e => {
  const m = railMonth(e.clientY); if (!m || !railDrag) return;
  if (m.key !== railDrag.key && railDrag.key) navigator.vibrate?.(6);
  if (Math.abs(e.clientY - railDrag.y0) > RAIL_MOVE_PX) railDrag.moved = true;
  railDrag.key = m.key; railDrag.y = e.clientY; showBubble(m, e.clientY);
};
// S73-128 사용자 결정(11/30 23:28 "한번 툭 터치한 건 우측 열 사진 누른 걸로 인식해야", 표준 J4)을 12/3 07:33 사용자 결정으로 고침:
// "꾹 누르는 게 아니라 … 막대를 잡고 드래그하면 옛날로 가고, 놓으면 그 달 사진을 보여 주고, 스크롤이 멈추면 사라진다".
// 손잡이(와 말풍선·가로 줄)는 누른 채 HOLD_MOVE 넘게 움직이는 순간 바로 잡힌다(터치·마우스 모두, 손잡이는 touch-action:none이라 목록이 같이 넘어가지 않는다).
// 움직이지 않고 HOLD_MS 동안 누르고 있어도 잡힌다(기존). 움직이지도 않고 그 전에 떼면(짧게 한 번 누르기) 그 자리 아래 사진을 누른 것으로 넘긴다(railTapThrough).
let railPend = null, railAte = false, railByTouch = false;
function railGrab(e) {
  const p = railPend; railPend = null; if (p) clearTimeout(p.timer);
  railAte = true; try { rail.setPointerCapture?.(e.pointerId); } catch { /* 브라우저가 이미 거둔 포인터(꾹 누르기 취소) — 그 뒤는 touch로 이어 본다 */ }
  railDrag = {key:'', y:e.clientY, y0:e.clientY, moved:false, id:e.pointerId};
  rail.classList.add('is-drag'); navigator.vibrate?.(15); railPoint(e); railWake();
}
const railPendOff = () => { if (railPend) { clearTimeout(railPend.timer); railPend = null; } };
rail.addEventListener('pointerdown', e => {
  if (e.button > 0 || e.target === rail || railDrag) return; // 막대 자체는 누르기를 받지 않는다(CSS pointer-events:none) — 손잡이·말풍선·가로 줄만
  if (!rail.classList.contains('is-awake') && !rail.matches(':focus-visible')) return;
  railPendOff(); railAte = false; railByTouch = false; railWake();
  const at = {pointerId:e.pointerId, clientX:e.clientX, clientY:e.clientY};
  railPend = {id:e.pointerId, x:e.clientX, y:e.clientY, mouse:e.pointerType === 'mouse', timer:setTimeout(() => { if (railPend?.id === at.pointerId) railGrab(at); }, HOLD_MS)};
});
rail.addEventListener('pointermove', e => { if (railDrag && e.pointerId === railDrag.id) railPoint(e); });
// 잡기 전(railPend)에는 포인터를 붙잡지 않으므로(짧은 누르기의 click이 손잡이에 오게) 움직임·떼기는 창에서 본다 — 마우스는 손잡이 밖으로 나가도 이어진다.
window.addEventListener('pointermove', e => {
  const p = railPend; if (!p || e.pointerId !== p.id || Math.hypot(e.clientX - p.x, e.clientY - p.y) <= HOLD_MOVE) return;
  railGrab({pointerId:p.id, clientX:p.x, clientY:p.y}); railPoint(e);
}, {passive:true});
window.addEventListener('pointerup', e => { if (railPend?.id === e.pointerId) railPendOff(); }, {passive:true});
// S73-149 PHOTO-막대꾹누르기(사용자 12/2 "막대가 아예 안잡힘 꾹 눌러도"): 폰 브라우저·앱은 꾹 누르는 동안(약 0.4초, HOLD_MS보다 먼저)
// 스스로 '길게 누르기'로 보고 contextmenu를 보낸 뒤 그 손가락의 포인터를 거둔다(pointercancel). 전에는 이 취소에 대기(railPend)를 버려
// 꾹 누르기가 끝내 잡히지 않았다. 손잡이 위 contextmenu는 막고(손잡이엔 메뉴가 없다) 그 순간을 꾹 누르기가 찬 것으로 본다.
// 포인터를 거둔 뒤에도 같은 손가락의 touch 이벤트는 계속 오므로, 터치 손가락은 그때부터 touch로 이어 본다(railByTouch).
rail.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (railPend && !railPend.mouse) railGrab({pointerId:railPend.id, clientX:railPend.x, clientY:railPend.y});
});
window.addEventListener('pointercancel', e => {
  const touch = e.pointerType !== 'mouse';
  if (railPend?.id === e.pointerId) { if (touch) railByTouch = true; else railPendOff(); }
  else if (railOwn(e)) { if (touch) railByTouch = true; else railStop(); }
}, {passive:true});
const railTouchY = e => e.changedTouches?.[0];
window.addEventListener('touchmove', e => {
  if (!railByTouch) return;
  const t = railTouchY(e); if (!t) return;
  if (railDrag) { railPoint({clientY:t.clientY}); return; }
  if (railPend && Math.hypot(t.clientX - railPend.x, t.clientY - railPend.y) > HOLD_MOVE) { railGrab({pointerId:railPend.id, clientX:railPend.x, clientY:railPend.y}); railPoint({clientY:t.clientY}); }
}, {passive:true});
for (const t of ['touchend', 'touchcancel']) window.addEventListener(t, e => {
  if (!railByTouch || e.touches?.length) return;
  railByTouch = false; railPendOff();
  if (railDrag) railStop(t === 'touchend');
}, {passive:true});
// 짧게 한 번 누르기: 손잡이 아래(막대 밖) 맨 위 것에 같은 자리 click을 넘긴다 — 사진 칸이면 그 사진이 열린다.
function railTapThrough(e) {
  const under = document.elementsFromPoint(e.clientX, e.clientY).find(el => !rail.contains(el));
  under?.dispatchEvent(new MouseEvent('click', {bubbles:true, cancelable:true, view:window, clientX:e.clientX, clientY:e.clientY, screenX:e.screenX, screenY:e.screenY}));
}
// 놓으면(jump) 그 달로, 취소·잡기 풀림이면 그대로. 둘 다 그 뒤에야 기존 규칙대로 숨김 예약.
function railStop(jump = false) {
  const m = railDrag; if (!m) return;
  railDrag = null; railByTouch = false; rail.classList.remove('is-drag');
  if (!rail.hidden) placeRail();
  if (rail.hasPointerCapture?.(m.id)) rail.releasePointerCapture(m.id);
  markOn(); if (jump && m.moved && m.key) jumpMonth(m.key); railWake();
}
const railOwn = e => railDrag && e.pointerId === railDrag.id;
rail.addEventListener('pointerup', e => { if (railOwn(e)) railStop(true); });
// 잡은 뒤의 취소는 위 창 pointercancel이 본다(터치면 touch로 이어 보기, 마우스면 놓기). 포인터를 거두면 붙잡기도 풀리므로 그때는 놓지 않는다.
// 손가락을 대면 브라우저가 누른 요소(가로 줄·손잡이)에 포인터를 자동으로 붙잡아 둔다. railGrab이 막대로 옮겨 잡으면 그 요소의 lostpointercapture가
// 막대까지 번져 올라와 잡은 직후 곧바로 놓은 것으로 처리되던 탓에 끌기가 시작되자마자 끝났다(12/3 이벤트 기록으로 확인). 막대 자신이 놓친 것만 본다.
rail.addEventListener('lostpointercapture', e => { if (e.target === rail && railOwn(e) && !railByTouch) railStop(); });
// 잡았다 놓은 손가락이 조금(약 15px 안)만 움직였으면 브라우저는 그것도 누르기로 보고 click을 보낸다. 요청 4203번으로 머리 줄이 숨고 보이면서
// 놓는 순간 막대가 새 자리로 옮겨 앉아(placeRail), 그 click이 막대가 아니라 그 아래 사진으로 가서 사진이 열렸다 — 화면 전체에서 그 한 번을 먹는다.
// 다음 손가락을 대면(새 누르기) 풀린다. 키보드·코드가 낸 click(detail 0)은 먹지 않는다.
window.addEventListener('pointerdown', () => { railAte = false; }, {capture:true, passive:true});
window.addEventListener('click', e => {
  if (!railAte || e.detail === 0) return;
  railAte = false; e.preventDefault(); e.stopPropagation();
}, true);
rail.addEventListener('click', e => {
  e.preventDefault(); e.stopPropagation();
  if (e.detail === 0) return; // 키보드(Enter·Space)로 막대를 누른 것은 넘기지 않는다
  railTapThrough(e);
});
// PC(마우스): 막대 자리(잠들면 오른쪽 16px, 깨면 64px)에 마우스를 대면 깨어 있다. 막대가 누르기를 받지 않으므로 창 전체의 마우스 움직임으로 잰다.
const railFine = matchMedia('(hover:hover) and (pointer:fine)');
const railHoverSet = on => { if (on === railHover) return; railHover = on; railWake(); };
window.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || rail.hidden || railDrag || !railFine.matches) return;
  const r = rail.getBoundingClientRect();
  railHoverSet(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12);
}, {passive:true});
document.documentElement.addEventListener('mouseleave', () => railHoverSet(false));
rail.addEventListener('focus', () => railWake(6000));
// 스크롤하면 손잡이가 나타나고 지금 보는 달 자리로 간다.
let railScrollRaf = 0;
// 지금 보는 달(맨 위 줄 아래 처음 보이는 날의 달)이 막대에서 몇째인지. 그린 날이 없으면 -1.
function railHere() {
  // S71-64: 폰 틀 머리 줄은 스크롤하면 화면 위로 올라가 bottom이 음수가 된다 → 화면 맨 위(0)보다 위는 보지 않는다(전에는 맨 첫 날을 '지금 달'로 잡았다).
  const edge = Math.max(0, headEdge());
  let key = '';
  for (const d of fromEdge(edge + 1, '[data-photos-day]')) { key = String(d.dataset.photosDay).slice(0, 7); if (d.getBoundingClientRect().bottom > edge + 1) break; } // 맨 끝까지 내려 아래에 날 줄이 없으면 마지막 날
  return railBar().findIndex(m => m.key === key);
}
function railSync() {
  railScrollRaf = 0;
  if (rail.hidden || railDrag || !railBar().length) return;
  const k = railHere();
  if (k >= 0) railAt(k);
}
window.addEventListener('scroll', () => { if (rail.hidden || railDrag) return; railWake(); markOn(); if (!railScrollRaf) railScrollRaf = requestAnimationFrame(railSync); }, {passive:true, capture:true});
window.addEventListener('resize', () => { if (!rail.hidden) paintRail(); });
rail.addEventListener('keydown', e => {
  if (!['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key) || !railBar().length) return;
  e.preventDefault(); railWake(6000);
  let k = Math.max(0, Math.min(railBar().length - 1, Number(rail.getAttribute('aria-valuenow')) || 0));
  if (e.key === 'Enter') return jumpMonth(railBar()[k].key);
  k = Math.max(0, Math.min(railBar().length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)));
  railAt(k);
});
// 그 달(또는 그날)로: 이미 받은 목록에 있으면 거기로 스크롤, 없으면 그 자리부터 다시 받는다(위 줄 [최신으로]).
// 요청 4203: 건너뛰기는 손으로 민 것이 아니다 — 머리 줄 보임/숨김 그대로(rebase). 전에는 큰 이동으로 세어 머리 줄이 숨어, 건너뛴 뒤에만 생기는 [최신으로]가 안 보였다.
function jumpTo(prefix, cursor, label) {
  const find = () => body.querySelector(`[data-photos-day^="${CSS.escape(prefix)}"]`);
  const r = run;
  if (!find()) {
    select.stop(); from = {cursor, label}; clearLists(); failed = ''; rendered = 0;
    const mine = up = {cursor, ended:false, loading:null, failed:'', ready:false};
    paintList({full:true});
    const p = loadMore();
    return Promise.resolve(p).then(() => {
      if (!current(r) || tab !== 'all') return;
      requestAnimationFrame(() => { (find() || body).scrollIntoView({block:'start'}); headReveal.rebase(); if (up === mine) { mine.ready = true; watchTop(); } });
    });
  }
  requestAnimationFrame(() => { find()?.scrollIntoView({block:'start'}); headReveal.rebase(); });
  return Promise.resolve();
}
// HOME-오늘사진은사진으로(S73-07): 홈 '오늘 사진'에서 온 요청 — [사진] 전체 목록의 그날로 가고, 눌렀던 사진이 있으면 크게 보기로 바로 연다.
// 뒤로가기는 크게 보기 겹 → [사진] 화면 → 홈(들어올 때 쌓은 기록) 순서로 돌아간다.
async function showRequestedDay({day, key}) {
  if (tab !== 'all') setTab('all');
  if (filter !== 'all') { h$('[data-photos-filter]').value = 'all'; setFilter('all'); }
  if (level !== 'day') zoomSave('day');
  const r = run;
  await jumpTo(day, dayCursor(day), dayHead(day));
  if (!key || !current(r) || tab !== 'all') return;
  const index = items.findIndex(x => x.key === key && x.day === day);
  if (index >= 0) openViewer(index);
}
const jumpMonth = key => (photoQ ? jumpFound(key) : jumpTo(key, monthCursor(key), key.replace('-', '.')));
// PHOTOFIND: 찾은 사진에서 그 달로. 아직 안 받은 달이면 거기까지 이어 받은 뒤 간다(사이를 비우지 않음). 기다리는 동안 손으로 넘기면 그만둔다.
let foundJump = 0;
for (const t of ['wheel', 'touchmove']) window.addEventListener(t, () => { if (!railDrag) foundJump++; }, {passive:true});
async function jumpFound(key) {
  const f = found, my = ++foundJump; if (!f) return;
  const heads = () => [...body.querySelectorAll('[data-photos-day]')].filter(h => h.dataset.photosDay);
  if (!f.done && !heads().some(h => h.dataset.photosDay.slice(0, 7) <= key)) {
    body.querySelector('[data-photos-foot]')?.scrollIntoView({block:'end'});
    await moreFound({until:key});
    if (my !== foundJump || found !== f || tab !== 'all') return;
  }
  const to = heads().find(h => h.dataset.photosDay.slice(0, 7) <= key) || heads().at(-1);
  requestAnimationFrame(() => { to?.scrollIntoView({block:'start'}); headReveal.rebase(); });
}

// ---- 별표 ----
async function setStar(item, on) {
  const k = starKey(item.source, item.key);
  if (starBusy.has(k) || isStarred(item) === on) return true;
  starBusy.add(k);
  if (on) { starSet.add(k); starDay.set(item.key, item.day); } else starSet.delete(k);
  try { if (on) await addStar({source:item.source, key:item.key, day:item.day}, rt); else await removeStar(item, rt); return true; }
  catch { if (on) starSet.delete(k); else starSet.add(k); return false; }
  finally { starBusy.delete(k); }
}
async function toggleStar(item) {
  if (!item) return;
  if (item.kind === 'gdrive') { photoStripNote('구글 드라이브 사진은 아직 별표를 못 해요.'); return; }
  const p = setStar(item, !isStarred(item));
  paintStars();
  if (!(await p)) { paintStars(); photoStripNote('별표를 저장하지 못했어요. 다시 눌러 주세요.'); }
}
const starsChanged = () => { if (filter === 'star') monthsFor = ''; calData.clear(); phStarItems = null; };
// 다른 화면(돌아보기·일기)에서 바꾼 별표를 이미 읽어 둔 별표에도 맞춘다.
window.addEventListener('kptu:stars-changed', event => {
  const {targets, on, set} = event.detail;
  if (set === starSet) return;
  for (const t of targets) if (on) { starSet.add(starKey(t.source, t.key)); starDay.set(t.key, t.day); } else starSet.delete(starKey(t.source, t.key));
  starsChanged(); paintStars();
});

// ---- 크게 보기 ----
const whenText = item => `${dayHead(item.day)}${takenLabel(item) ? ' ' + takenLabel(item) : ''}`;
const takeOne = item => { const t0 = tab, t = takeItems(listFor(t0), [item.id]); if (!t.taken.length) return null; setListFor(t0, t.rest); repaintShown(); t.taken.tab = t0; return t.taken; };
const restoreTaken = taken => { const t0 = taken.tab || 'all'; setListFor(t0, putItems(listFor(t0), taken)); if (current(run) && tab === t0) repaintShown(); };
async function commitOne(taken, {keepalive = false} = {}) {
  const item = taken[0].item, id = item.id;
  // 폰 사진: 폰 휴지통으로(시스템 확인 창). 거절하면 칸이 돌아온다.
  // S52-06: 폰 사진은 안전장치(백업 확인·요약 한 번)를 지나서만 폰 휴지통으로. 거절·취소하면 칸이 돌아온다.
  if (item.kind === 'phone') {
    const g = await phoneGate(document.querySelector('[data-diary-viewer] [data-od-delete]'), [item]);
    const s = g ? await g.settle() : null;
    if (!s?.list.length) throw new Error('phone_trash_refused');
    const {gone, error} = await trashLogged(s.list, s.copyOf, {keep:false});
    if (!gone.length) throw Object.assign(new Error('phone_trash_refused'), {phoneTrash:error});
    return;
  }
  try { await odDelete(rt, id, {keepalive}); forgetOdPhoto(id); trash = null; void dropKept(keptIdsFor(kept, [id])); }
  catch (error) { if (error?.message === 'onedrive_item_missing') { forgetOdPhoto(id); return; } throw error; }
}
async function downloadInApp(item) {
  const say = (text, error = false) => (photoStripOpen() ? photoStripNote(text) : notify(text, {error}));
  const cannot = '이 앱에서는 이 파일을 다운로드하지 못해요. PC나 폰 브라우저에서 해 주세요.';
  if (item.video || !phone.canEdit()) { say(cannot, true); return false; }
  let blob;
  try { blob = await gdMediaBlob(rt, item.gdId); }
  catch (error) { gdProblemFrom(error); say(`원본을 받지 못했어요: ${gdriveErrorText(error)}`, true); return false; }
  const saved = await phone.save(blob, item.name || '');
  if (!saved.ok) { say(saved.error === 'big' || saved.error === 'type' ? cannot : '폰에 저장하지 못했어요.', true); return false; }
  say('폰에 저장했어요(사진첩).');
  return true;
}
// 원본 받기: 짧게 사는 주소로 브라우저가 바로 받는다(파일이 Web2 서버를 거치지 않음, 저장은 기기 받은 파일 폴더).
async function downloadOne(item) {
  if (item.kind === 'phone') { const text = '폰 사진은 이미 이 폰에 있어요.'; if (photoStripOpen()) photoStripNote(text); else notify(text); return true; }
  // 폰 앱 화면(WebView)은 메모리 주소(blob:) 내려받기를 받지 않는다(photo-share.js). 구글 드라이브 원본은 앱 다리로 사진첩에 저장하고, 못 하는 판·형식이면 못 한다고 말한다.
  if (item.kind === 'gdrive' && inPhoneApp()) return downloadInApp(item);
  if (item.kind === 'gdrive') {
    // 서버를 거쳐 원본을 받아 메모리 주소로 내려받기(받은 뒤 바로 놓음).
    try {
      const url = URL.createObjectURL(await gdMediaBlob(rt, item.gdId));
      const a = Object.assign(document.createElement('a'), {href:url, download:item.name || 'photo'});
      a.hidden = true; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return true;
    } catch (error) {
      gdProblemFrom(error);
      const text = `원본을 받지 못했어요: ${gdriveErrorText(error)}`;
      if (photoStripOpen()) photoStripNote(text); else notify(text, {error:true});
      return false;
    }
  }
  try {
    const m = await odMediaUrl(rt, item.id, 'download');
    const a = Object.assign(document.createElement('a'), {href:m.url, rel:'noopener noreferrer', download:m.name || item.name || 'photo'});
    a.hidden = true; document.body.append(a); a.click(); a.remove();
    return true;
  } catch (error) {
    const text = `원본을 받지 못했어요: ${odErrorText(error)}`;
    if (photoStripOpen()) photoStripNote(text); else notify(text, {error:true});
    return false;
  }
}
// PHOTO-갤러리편집(요청함 11/01 19:00, A안): 크게 보기 [✎ 편집] = 폰 앱이 삼성 편집기(공개 편집 입구가 있을 때) 또는 삼성 갤러리 보기(0.4.10+)로 넘긴다(웹2 자체 편집기 없음).
// 원드라이브·구글 드라이브 사진은 같은 사진이 폰에 있으면 그것을 열고, 없으면 한 번 더 누를 때(한 줄 확인) 원본을
// 기존 '원본 받기' 길로 받아 폰 사진첩 Pictures/노조+에 저장한 뒤 연다. 돌아와 사진첩이 바뀌었으면 사진 목록만 다시 읽는다(앱 화면은 다시 열지 않음).
const EDIT_ASK_MS = 8000;
const EDIT_ERROR = {none:'폰에서 이 사진을 찾지 못했어요.', busy:'사진 수정 앱이 이미 열려 있어요.', noapp:'사진을 수정할 앱이 없어요.', old:'이 앱 판은 수정을 못 해요. 앱을 업데이트해 주세요.', big:'사진이 너무 커서(60MB 넘음) 폰에 받지 못했어요.', type:'이 사진 형식은 폰에 받아 수정하지 못해요.'};
const editText = error => EDIT_ERROR[error] || '사진 수정 앱을 열지 못했어요.';
let editAsk = null, editBusy = false;
const editable = item => phone.canEdit() && !!item && !item.video;
// 원드라이브 원본 바이트: [⤓ 원본 받기]와 같은 받기 주소(약 1시간 사는 Microsoft 주소, 메모리에만)를 이 화면이 받는다.
async function odOriginalBlob(item) {
  const r = await fetch((await odMediaUrl(rt, item.id, 'download')).url, {credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store'});
  if (!r.ok) throw new Error('onedrive_media_unavailable');
  return r.blob();
}
async function editOne(item) {
  if (!editable(item) || editBusy) return;
  const say = text => (photoStripOpen() ? photoStripNote(text) : notify(text));
  editBusy = true;
  try {
    let res;
    if (item.kind !== 'phone' && editAsk?.id === item.id && Date.now() - editAsk.at < EDIT_ASK_MS) {
      editAsk = null;
      say('원본을 폰에 받아요…');
      let blob = null;
      try { blob = item.kind === 'gdrive' ? await gdMediaBlob(rt, item.gdId) : await odOriginalBlob(item); }
      catch (error) { if (item.kind === 'gdrive') gdProblemFrom(error); say(`원본을 받지 못했어요: ${item.kind === 'gdrive' ? gdriveErrorText(error) : odErrorText(error)}`); return; }
      const saved = await phone.save(blob, item.name || '');
      if (!saved.ok) { say(saved.error === 'big' || saved.error === 'type' ? editText(saved.error) : '폰에 저장하지 못했어요.'); return; }
      say('갤러리를 열어요… 보기 화면이면 아래 연필로 수정해요.');
      res = await phone.edit({kind:'phone', phoneId:saved.id});
    } else {
      editAsk = null;
      say('갤러리를 열어요… 보기 화면이면 아래 연필로 수정해요.');
      res = await phone.edit(item);
      if (!res.ok && res.error === 'none' && item.kind !== 'phone') {
        editAsk = {id:item.id, at:Date.now()};
        say('폰에 없는 사진이에요. [수정]을 한 번 더 누르면 원본을 폰 사진첩에 받아 수정해요.');
        return;
      }
    }
    if (!res.ok) { say(editText(res.error)); return; }
    if (!res.changed) { say(''); return; }
    phoneEdited();
  } finally { editBusy = false; }
}
// 편집한 사진이 생겼다(새 사진·덮어쓰기): 크게 보기를 닫고 사진 목록만 다시 읽는다. 원드라이브 색인·별표·연결은 그대로.
function phoneEdited() {
  closePhotoStrip({restore:false});
  pFolders = null; pFor = null; pItems = []; phStarItems = null; aFor = null;
  resetList(); calData.clear();
  if (window.KPTURouter?.current === 'photos') render();
  notify('수정한 사진을 반영했어요');
}
// PHOTO-크게보기메뉴통일(S49-23): 크게 보기 아래 줄 버튼 → 고르기 줄과 같은 함수를 '지금 보는 사진 1장'으로 부른다(별표·공유·지우기·정보 판은 크게 보기 부품이 직접).
// 보내기·받기·옮기기·앨범·이름·정보수정은 사진 목록이 바뀌지 않아 크게 보기를 그대로 두고, 목록에서 빠지는 일(옮기기·앨범에서 빼기)은 각 함수가 photoStripDrop으로 다음 사진으로 넘긴다.
function runStripAct(id, item, btn) {
  switch (id) {
    case 'down': return downloadOne(item);
    case 'diary': return sendItemsTo(id, [item], btn);
    case 'plant': return toPlant([item], btn);
    case 'record': return toRecord([item], btn);
    case 'text': return toText(item, btn);
    case 'move': return openPick(btn, {kind:'photos', ids:[item.id], items:[item]});
    case 'tag': return openPick(btn, {kind:'tag', items:[item]});
    case 'untag': return untagPicked([item]);
    case 'restore': return restorePicked([item]);
    case 'rename': return gdRenamePhoto(item);
    case 'info': return openInfo(btn, [item]);
    case 'desc': return openDesc(btn, [item], 'set');
    default: return undefined;
  }
}
// PHO1(요청 3652번 ②): 합친 사진의 정보 칸 '찾는 말' = 보이는 칸의 말 + 숨은 사본(다른 출처 칸)의 말(같은 말 한 번, 숨긴 말 다시 안 나옴 — withCopyWords).
// 사본을 못 읽으면 그 사본 말만 빠진다(보이는 칸 말은 그대로). 고치기·지우기는 줄마다 제 출처·열쇠로 그 줄에(더하기는 보이는 칸에).
// PHO3 ③: 추천 재료 = 가까운 사진들의 내 말 줄 + 이 사진에서 거절한 말(계산은 photo-strip이 suggestWords로).
// PHO5 ⑤: 생김새가 닮은 사진(폰 앱이 계산해 서버에 적은 줄)의 내 말도 같은 재료에 더한다(칩·거절·저장 길은 그대로).
async function nearWordsOf(item, list) {
  const near = mergeTargets(nearbyOf(item, list), alikeTargets(await readAlikes(rt, item), item));
  if (!near.length) return {near: [], skips: []};
  const [rows, skips] = await Promise.all([readNearWords(rt, near), readWordSkips(rt, item)]);
  return {near: rows, skips};
}
async function readWordsWithCopies(item) {
  const cs = copiesOf(item, copyMap).filter(c => wordTarget(c));
  const [own, ...rest] = await Promise.all([readPhotoWords(rt, item), ...cs.map(c => readPhotoWords(rt, c).catch(() => []))]);
  return cs.length ? withCopyWords(own, rest.flat()) : own;
}
const withRemain = (item, d) => { const n = d.ok ? remainNote([item], copyMap) : ''; return n ? {...d, title:`${d.title} · ${n}`, remain:n} : d; };
// own = 다른 목록(폴더 안 처음 몇 장 등)의 크게 보기 {list, take, restore, commit}.
let nearLoad = null;
const nearOn = () => !!featuresNow(rt)?.includes(PEOPLE_FEATURE);
const nearReader = () => (nearLoad ||= import('./photo-near.js').then(m => m.createPhotoNear(rt)).catch(error => { nearLoad = null; throw error; }));
function openViewer(index, own = null) {
  if (photoStripOpen()) return;
  const shown = tab;
  openPhotoStrip({host:root, list:own?.list || (() => listFor(shown)), index, title:'사진', layerName:'photos-photo',
    // 요청 4246(사용자 결정 "로컬 사진 영상은 무조건 로컬 우선"): 크게 보기 그림·확대 원본·재생은 같은 사진의 폰 사본부터(mediaOrder 한 곳).
    element:(item, size, opts) => photoEl(mediaOrder(item)[0], size, opts), label:(item, i) => `${item.video ? '동영상' : '사진'} ${i + 1}`, when:whenText,
    // S71-62: 구글 드라이브 사진은 설명 한 줄을 그림 밑에(글자로만 그림). 처음 보는 장은 서버에서 한 번 읽는다(descFetch).
    caption:item => { descFetch(item); return descOf(item); },
    info:item => [['찍은 때', whenText(item)], ['파일', item.name], ['크기', item.width && item.height ? `${item.width} × ${item.height}` : ''], ['길이', durationLabel(item.duration_ms)], ['출처', placesText(item, copyMap)]],
    original:item => (item.kind === 'phone' ? {} : {download:true}), download:downloadOne,
    // PHOTO-정보위치: [정보] '위치' 줄(폰 폴더·원드라이브 폴더·구글 드라이브 폴더), 누르면 [폴더]에서 그 폴더.
    location:photoLocation,
    spot:item => placeView.spotRow(item), // '찍은 곳' 줄(이슈 5619번)
    // PHOTO-더하기 P5(요청 4180번 ①-6): 사진 바로 아래 '그 무렵' 한 줄(그날 일정·사업 보고·조직 기록·일기). 운영자 작업공간만(photo_people, 요청 5071번) — 아니면 줄 자리도 없다.
    near:nearOn() ? {rows:item => nearReader().then(n => n.rows(item)), open:(row, item) => nearReader().then(n => n.open(row, item))} : null,
    // S73-140 PHOTO-정보찾는말: [정보] '찾는 말' 줄(읽기는 photo-words.js 한 곳). 칩을 누르면 그 낱말로 사진 찾기(맨 위 '사진에서 찾기'와 같은 길).
    words:item => (wordTarget(item) ? readWordsWithCopies(item) : null), findWord:findByWord,
    // PHOTO-찾는말고치기: 정보 칸 칩을 그 자리에서 고친다(저장은 photo-words.js 한 곳, 바뀌면 지금 찾기를 다시).
    wordsEdit:{apply:(item, op) => applyWordOp(rt, item, op), changed:() => { if (photoQ) askWords({force:true}); }},
    // PHO3 ③(요청 4092번): 같은 날 30분 안(위치가 있으면 200m 안) 사진 + PHO5 ⑤ 생김새가 닮은 사진의 내 말을 '추천'으로. 거절(×)은 서버에 사진마다 기록.
    suggest:{list:item => nearWordsOf(item, own?.list ? own.list() : listFor(shown)), skip:(item, word) => addWordSkip(rt, item, word)},
    // PHOTO-전체화면확대: 확대할 때 원본 해상도(폰 = 앱 다리 원본, 구글 = 서버 중계 원본, 원드라이브 = 받기 주소). 못 받으면 큰 그림 그대로.
    hires:hiresOf,
    editable, edit:item => editOne(item),
    // S49-9 PHOTO-메뉴항목통일: 크게 보기 [공유] 메뉴에도 [일기에 넣기](그 사진 찍은 날 일기). 고르기와 상관없이 그 한 장.
    diary:(item, trigger) => sendItemsTo('diary', [item], trigger),
    // OPS-생활주간운영자만(요청 4882번): [식물에 넣기]·'식물' 줄은 생활(운영자 기능 키 life)이 있는 작업공간에만(목록에서 빼기).
    plant:lifeShown() ? (item, trigger) => toPlant([item], trigger) : null, plants:lifeShown() ? plantsIn : null,
    play:item => playFrom(mediaOrder(item)), badge:item => durationLabel(item.duration_ms),
    isStarred, toggleStar:item => { starsChanged(); return toggleStar(item); },
    // 못 지우는 까닭 글은 고르기 줄·사진 ⋯와 같은 한 곳(photoOffWhy, S53-12).
    // PHO1: 같은 사진이 다른 곳에도 있으면 단추 설명 끝에 '… 것만 삭제해요 · 같은 사진이 …에 남아요'.
    // PHO2: 같은 한 줄(remain)을 지운 뒤 크게 보기 알림에도 붙인다(폰은 단추 설명이 안 보여서).
    deletable:item => withRemain(item, item?.kind === 'phone' ? {ok:phone.state().trash, title:phone.state().trash ? '폰 휴지통으로' : photoOffWhy('delete', 'phone')}
      : item?.kind === 'gdrive' ? {ok:gdUsable() && !busy, title:!gdUsable() ? photoOffWhy('delete', 'gdrive') : busy ? '다른 일을 하는 중이에요. 잠시 뒤 다시 눌러 주세요.' : '구글 드라이브 휴지통으로(확인 한 번)'}
      : {ok:od.canDelete, title:od.canDelete ? `${APP_NAME} 휴지통으로` : photoOffWhy('delete', 'od')}),
    take:own?.take || takeOne, restore:own?.restore || restoreTaken, commit:own?.commit || commitOne,
    // S48-32: 폰 앱 크게 보기 한 장 [지우기]도 고른 사진 [지우기]와 같은 판단(두 갈래 창). 두 갈래가 아니면 plain(예전 5초 되돌리기).
    // 요청 4249: 폴더 안 처음 몇 장(own) 크게 보기도 같은 판단 한 곳(전에는 5초 뒤 확인 창이 따로 떴다). 창은 바로, 지우기는 뒤에서.
    choose:own?.choose || ((item, anchor, plain) => {
      // 구글 드라이브 사진은 고르기 [지우기]와 같은 확인 한 번 뒤 드라이브 휴지통으로(누르면 바로 다음 사진으로).
      if (item.kind === 'gdrive') { void gdTrashPicked(anchor, [item]); return true; }
      if (!needTwoWay([item])) return false; void chooseDelete(anchor, [item], () => plain()); return true;
    }),
    // PHOTO-크게보기메뉴통일(S49-23): 아래 줄 버튼은 고르기 줄과 같은 목록·같은 보이는 규칙(actAvail). 크게 보기에서는 지금 보는 1장을 고른 것으로 같은 동작을 부른다.
    // S50-31: 크게 보기 [편집 ▾]의 [정보수정]은 지금처럼 폰 사진만(원드라이브·드라이브 사진은 고르기 줄 [더보기]·우클릭 메뉴에서 — 크게 보기 칸을 늘리지 않음).
    // S73-129: 크게 보기 [정보 수정]은 지금처럼 폰 앱 0.4.15(meta) 폰 사진만 — '찾는 말'은 고르기 줄 [메뉴]·우클릭의 [정보 수정]에서(크게 보기 칸을 늘리지 않음).
    acts:{avail:(id, item) => (id === 'info' && (item?.kind !== 'phone' || !phone.canMeta()) ? {hidden:true} : actAvail(id, [item])), run:(id, item, btn) => runStripAct(id, item, btn)},
    // 요청 4246: 실패 글 머리는 동작별(재생 실패에 '삭제'가 붙지 않게, stripFailText 한 곳). 폰 휴지통 거절은 지우기 때만.
    errorText:(error, act = 'delete') => (act === 'delete' && error?.message === 'phone_trash_refused' ? phoneTrashText(error.phoneTrash || '') : stripFailText(act, mediaReason(error))), onError:note,
    faces:people.on() ? people.faces : null,
    onClose:({starChanged, restore}) => { people.now?.viewerClosed(); if (!own && starChanged && filter === 'star' && restore && shown === 'all') { setListFor('all', items.filter(isStarred)); paintList({full:true}); } }});
}

// ---- PHOTO-정보위치: 크게 보기 [정보] '위치' 줄 ----
// 길은 이 화면이 이미 받은 자료로 만든다: 폰 = 사진의 relative_path, 원드라이브 = 폴더 나무(folders-tree, 없으면 한 번 읽음),
// 구글 드라이브 = 폴더 층(folders, 모르는 위 폴더만 한 층씩 읽음). 모두 이 사람 연결로 이 사람 서버 함수만 부르고 메모리에만 둔다.
function photoLocation(item) {
  if (!item?.folder) return null;
  if (item.kind === 'phone') {
    const parts = phoneLocationParts(item.folder);
    return parts.length ? {parts, open:() => openLocation(() => { if (phoneFolderOf(item.folder)) goPhoneFolder(item.folder); }, loadPhoneFolders())} : null;
  }
  if (item.kind === 'od') {
    const make = t => { const parts = odLocationParts(t, item.folder, photoFolderTrail); return parts ? {parts, open:() => openLocation(() => goFolder(item.folder))} : {parts:[]}; };
    return tree ? make(tree) : loadTree().then(t => (t ? make(t) : null));
  }
  if (item.kind === 'gdrive') return gdLocation(item.folder).then(chain => (chain ? {parts:gdLocationParts(chain.map(x => x.name)), open:() => openLocation(() => goGdFolder(item.folder), gdLoadChain(chain))} : null));
  return null;
}
// 구글 드라이브 폴더 id → 맨 위 바로 아래부터 그 폴더까지 [{id, name}]. 맨 위 층을 먼저 알고, 그 층에 닿을 때까지 위로 한 층씩(최대 20층). 못 닿으면 null.
const gdChains = new Map();
function gdLocation(folderId) {
  if (gdChains.has(folderId)) return gdChains.get(folderId);
  const p = (async () => {
    const top = await gdLoadLevel(GDRIVE_TOP);
    if (!top) return null;
    const inTop = id => top.folders.find(f => f.id === id) || null;
    const chain = [];
    for (let id = folderId, n = 0; id && n < 20; n++) {
      const t = inTop(id);
      if (t) { chain.unshift({id, name:t.name}); return chain; }
      const lv = await gdLoadLevel(id);
      if (!lv || !lv.up) return null;
      chain.unshift({id, name:lv.name});
      id = lv.up;
    }
    return null;
  })().catch(() => null);
  gdChains.set(folderId, p);
  p.then(v => { if (!v) gdChains.delete(folderId); });
  return p;
}
// 폴더를 열기 전 그 폴더의 위 층들을 읽어 둔다(나무가 그 폴더를 찾고 위 폴더를 펼칠 수 있게).
const gdLoadChain = chain => Promise.all(chain.slice(0, -1).map(x => gdLoadLevel(x.id)));
// 크게 보기는 photo-strip이 닫았다. [폴더] 칩으로 가서(필요한 자료를 기다린 뒤) 그 폴더를 연다.
async function openLocation(go, ready = null) {
  if (tab !== 'folders') setTab('folders');
  try { await ready; } catch { /* 못 읽으면 폴더 목록 그대로 */ }
  if (tab === 'folders') { if (!tree) await loadTree(); go(); }
}

// 확대용 원본 그림 주소(메모리에만). 구글 드라이브는 받은 바이트의 메모리 주소라 크게 보기가 다 쓰면 놓는다(revoke).
// 요청 4246: 같은 사진의 폰 사본이 있으면 폰 원본(크게 보기 그림도 폰 것 — mediaOrder 첫 칸)을 쓴다.
async function hiresOf(shown) {
  if (!shown || shown.video) return null;
  const item = mediaOrder(shown)[0];
  // PHOTO-폰사진선명빨리: 크게 보기가 이미 원본을 띄우는 폰 사진은 확대용 원본을 따로 받지 않는다(같은 바이트를 두 번 받지 않게).
  if (item.kind === 'phone') return phone.showsOriginal(item) ? null : phone.mediaUrl(item) || null;
  if (item.kind === 'gdrive') return {url:URL.createObjectURL(await gdMediaBlob(rt, item.gdId)), revoke:true};
  return (await odMediaUrl(rt, item.id, 'download')).url;
}
// ---- 요청 4246: 원본 고르기 한 곳(폰 먼저) ----
// 폰 사진을 지금 읽을 수 있나(앱 다리 열쇠가 있음). 없으면 폰 사본을 건너뛰고 클라우드 원본으로.
const phoneReadable = () => !!phone.state?.()?.key;
// 보이는 칸 → 읽을 원본 차례 [폰 사본…, 보이는 칸](photo-sources-model localFirst). 목록·별표·지우기 대상은 보이는 칸 그대로.
const mediaOrder = item => localFirst(item, copyMap, {phone:phoneReadable()});
// 실패 이유 한 줄(폰·구글 드라이브·원드라이브 각자의 글).
const mediaReason = error => (error?.phone || error?.message === 'phone_no_access' ? phoneErrorText(error) : error?.reason || odErrorText(error));
// 원본 하나의 재생 주소.
async function playUrl(src) {
  if (src.kind === 'phone') { const url = phone.mediaUrl(src); if (!url) throw new Error('phone_no_access'); return url; }
  if (src.kind === 'gdrive') return gdPlay(src);
  return (await odMediaUrl(rt, src.id, 'play')).url;
}
// 차례대로 재생 주소를 받는다: 주소를 못 받으면 바로 다음, 받았으면 {url, next} — 크게 보기가 그 주소를 못 틀 때 next로(photo-strip.js play).
async function playFrom(list) {
  let last = null;
  for (let i = 0; i < list.length; i++) {
    try {
      const url = await playUrl(list[i]), rest = list.slice(i + 1);
      return {url, next:rest.length ? () => playFrom(rest) : null};
    } catch (error) { last = error; }
  }
  throw last || new Error('onedrive_media_unavailable');
}
// 구글 드라이브 동영상: 서버를 거쳐 통째로 받아 메모리 주소로 튼다(앞 주소는 놓음, 기기 저장 없음).
async function gdPlay(item) {
  try {
    const url = URL.createObjectURL(await gdMediaBlob(rt, item.gdId));
    if (gdPlayUrl) URL.revokeObjectURL(gdPlayUrl);
    gdPlayUrl = url;
    return url;
  } catch (error) { gdProblemFrom(error); throw Object.assign(new Error(gdriveCode(error)), {reason:gdriveErrorText(error)}); }
}

// ---- 여러 장 고르기 ----
// PHOTO-폰앱공유: 폰 앱(0.4.7+)은 navigator.share가 없어도 앱 다리로 안드로이드 공유 창을 띄운다(app-share.js).
const canShare = () => (typeof navigator.share === 'function' && typeof navigator.canShare === 'function') || appShare().known();
// PHOTO-크게보기메뉴통일(S49-23): 아래 버튼줄(고르기·크게 보기)의 버튼이 보일지·눌릴지 규칙 한 곳.
// group = 대상 사진들(고르기 = 고른 사진들, 크게 보기 = 지금 보는 1장), on = 줄이 열려 있음. {hidden?, disabled?}를 준다(없는 값은 건드리지 않음).
function actAvail(id, group, on = true) {
  const none = !group.length, inTrash = tab === 'trash', canGd = x => x.kind === 'gdrive' && gdUsable();
  const ownable = x => (x.kind === 'phone' ? phoneOps() : x.kind === 'gdrive' ? canGd(x) : od.canDelete);
  // S53-12 메뉴 모양 통일: 권한·판 때문에 못 하는 [지우기]·[옮기기]·[이름]은 why(이유·할 일 한 줄)를 함께 준다 — 그리는 쪽이 흐리게 두고 누르면 이 한 줄.
  // 고른 것이 없거나 다른 일을 하는 중(busy)이면 why 없이 그냥 못 누름(지금처럼). 까닭 글은 photo-menu-items.mjs photoOffWhy 한 곳(첫 사진의 출처 기준).
  const off = (act, blocked) => (blocked && !none && !busy ? {why: photoOffWhy(act, group[0].kind)} : {});
  switch (id) {
    case 'delete': { const blocked = !group.some(x => (x.kind === 'phone' ? phone.state().trash : ownable(x))); return {disabled: none || busy || blocked, ...off('delete', blocked)}; }
    case 'restore': return {hidden: !(on && !inTrash && phone.canRestore() && group.some(x => x.kept)), disabled: busy || restoring};
    case 'rename': return {hidden: !(on && group.length === 1 && group[0].kind === 'gdrive'), disabled: busy || !gdUsable(), ...off('rename', !gdUsable())};
    case 'star': case 'down': return {disabled: none};
    case 'share': return {disabled: none}; // PHOTO-아래줄정돈: [공유 ▾] 메뉴에 받기·일기가 있어 늘 보인다
    case 'move': { const blocked = !group.some(ownable); return {disabled: none || busy || blocked, ...off('move', blocked)}; }
    case 'tag': return {disabled: none || busy};
    case 'info': return {hidden: !(on && canInfo(group)), disabled: none || busy};
    case 'untag': return {hidden: !(tab === 'albums' && album), disabled: none || busy};
    case 'edit': return {hidden: !(on && group.length === 1 && editable(group[0])), disabled: busy};
    // S71-62 PHOTO-설명: 구글 드라이브 사진만(드라이브 파일 '설명' 칸에 저장). 다른 출처·권한 없음은 흐리게 + 까닭 한 줄.
    // 폰·원드라이브 사진에는 항목이 없다(저장할 곳 없음). 구글 드라이브 사진인데 권한이 없으면 흐리게 + 까닭 한 줄.
    case 'desc': { const gdOne = group.length === 1 && group[0].kind === 'gdrive'; return {hidden: !(on && gdOne), disabled: busy && gdUsable(), ...(gdOne && !gdUsable() ? {why: photoOffWhy('desc', 'gdrive')} : {})}; }
    // PHOTO-더하기 P7(요청 4180번 ①-7): 운영자 작업공간만(recordOn), 휴지통 칸에는 없다. 동영상만이면 흐리게(넣을 사진이 없음).
    case 'record': return {hidden: !(on && recordOn() && !inTrash), disabled: none || !group.some(x => !x.video)};
    // PHOTO-더하기 ⑤(요청 4180번 ①-5): 운영자 작업공간 + 이 기능을 아는 폰 앱에서만. 크게 보기의 사진 한 장(동영상·휴지통 아님).
    case 'text': return {hidden: !(on && recordOn() && phone.canText() && !inTrash && group.length === 1 && !group[0].video)};
    case 'descAdd': { const anyGd = group.some(x => x.kind === 'gdrive'); return {hidden: !on || inTrash || !anyGd, disabled: busy && gdUsable(), ...(anyGd && !gdUsable() ? {why: photoOffWhy('desc', 'gdrive')} : {})}; }
    case 'locPut': case 'locSet': case 'locDel': return {...placeView.avail(id, group), disabled: none || busy};
    default: return {};
  }
}
// [더보기] 안 항목(PHOTO_BAR_MENUS.selectBar.more 순서, 쓸 수 있는 것만). 보이는 규칙은 actAvail 한 곳.
// [더보기] 항목 → 고른 사진들에 같은 동작(예전 아래 줄 버튼이 하던 일).
function runBarItem(id, btn) {
  switch (id) {
    case 'record': return toRecord(sendablePicked(), btn, {fromPick:true});
    case 'tag': return openPick(btn, {kind:'tag', items:pickedItems()});
    case 'untag': return untagPicked();
    case 'restore': return restorePicked();
    case 'rename': { const one = pickedItems(); if (one.length === 1) gdRenamePhoto(one[0]); return undefined; }
    case 'info': return openInfo(btn, pickedItems());
    case 'descAdd': return openDesc(btn, pickedItems(), 'add');
    case 'locSet': case 'locDel': return placeView.act(id, pickedItems(), btn);
    default: return undefined;
  }
}
// why가 있는 항목은 흐리게 보이되 눌리고(photo-bar-menu.js), 누르면 그 한 줄(S53-12). 칸([더보기])은 눌리는 항목이 하나라도 있으면 눌린다.
function selectMoreRows(group, on = true) {
  return PHOTO_BAR_MENUS.selectBar.more.flatMap(id => { const a = actAvail(id, group, on); return a.hidden ? [] : [{id, disabled:!!a.disabled && !a.why, ...(a.why ? {why:a.why} : {})}]; });
}
// PHOTO-연속묶기: [사진] 목록(찍은 날 순서·날 보기·찾는 중 아님)에서만 연달아 찍은 사진을 대표 한 장 + 장수로 묶어 보인다.
// 보기만 묶는다 — 목록(items)·칸 번호·크게 보기 순서는 그대로라 대표를 누르면 크게 보기에서 묶음 안 사진이 이어서 넘어간다. 묶음 계산은 photos-model.mjs burstGroups 한 곳,
// 칸에 칠하는 곳은 이 함수 하나(그릴 때마다 목록에서 다시 계산해 칠한다: 늦게 온 사진·출처가 묶음을 바꿔도 같은 결과).
// 요청 4179번: 고르는 중에도 묶음을 풀지 않는다(풀면 숨은 칸이 펼쳐져 꾹 누른 사진이 아래로 밀렸다). 대표 칸을 고르면 묶음 사진 모두(cellIds).
const burstOn = () => burst && tab === 'all' && level === 'day' && sortByDay(listSort()) && !photoQ;
let burstMap = null; // paintBursts가 마지막에 계산한 묶음(칸 이름 cellLabel이 읽음 — 별표 칠하기가 이름을 다시 써도 묶음 안내가 남게)
// 머리 줄 [연속 사진 묶어 보기] 단추(요청 4203번): 켜짐 = aria-pressed, 묶을 수 있는 보기(사진·날 보기·찍은 날 순서)에서만 보인다.
const burstChoosable = () => tab === 'all' && level === 'day' && sortByDay(listSort());
function paintBurstButton() {
  const b = h$('[data-photos-burst]'); if (!b) return;
  b.hidden = !burstChoosable(); b.setAttribute('aria-pressed', String(burst));
}
function paintBursts() {
  paintBurstButton();
  const list = body.querySelector('[data-photos-list]');
  burstMap = list && burstOn() ? burstGroups(items) : null;
  if (!list) return;
  const byId = new Map(items.map(it => [it.id, it]));
  list.querySelectorAll('[data-photos-id]').forEach(b => {
    const id = b.dataset.photosId, g = burstMap?.get(id), lead = !!g && g.leader === id, item = byId.get(id);
    b.hidden = !!g && !lead;
    let m = b.querySelector('[data-photos-burst-mark]');
    if (!lead) { m?.remove(); delete b.dataset.photosBurst; } else {
      b.dataset.photosBurst = String(g.size);
      if (!m) { m = document.createElement('span'); m.className = 'photos-burst-mark'; m.dataset.photosBurstMark = ''; m.setAttribute('aria-hidden', 'true'); b.append(m); }
      m.textContent = `${g.size}장`;
    }
    if (item) b.setAttribute('aria-label', cellLabel(item, isStarred(item)));
  });
}
// 칸 하나가 고르는 사진들: 묶음 대표 칸 = 묶음 사진 모두, 나머지 = 그 한 장(규칙은 photos-model.mjs burstCellIds 한 곳).
const cellIds = id => burstCellIds(burstMap, id);
function paintSelect() {
  paintBursts();
  const on = select.active && tab !== 'calendar' && tab !== MAP_TAB, inTrash = tab === 'trash';
  const loc = on && tab === NOLOC_TAB; placeView.paintSelect(on); // [위치 없는 사진]은 막대가 한 줄이다(photos-places-link.js)
  headReveal.refresh(); // 고르기 막대가 뜨고 지면 머리 줄 보임 판정을 다시(고르는 중에는 새로 보이지 않음)
  $('[data-photos-sel]').hidden = !on || loc; $('[data-photos-act]').hidden = !on || inTrash || loc; $('[data-photos-trash-act]').hidden = !on || !inTrash;
  $('[data-photos-sel-count]').textContent = `${select.size}개 선택됨`;
  root.classList.toggle('is-selecting', on);
  const list = shownList();
  paintSelectAll($('[data-photos-sel-all]'), on && list.length > 0 && list.every(x => select.has(x.id)));
  root.querySelectorAll('[data-photos-open]').forEach(b => {
    const item = list[cellIndex(b)];
    const picked = on && !!item && cellIds(item.id).every(id => select.has(id));
    b.classList.toggle('is-picked', picked); b.classList.toggle('photo-picked', picked); // S69-24: 고른 칸 표시는 공용(base-ui.css 'UI-사진고르기표시')
    if (on) b.setAttribute('aria-pressed', String(picked)); else b.removeAttribute('aria-pressed');
  });
  const dayIds = new Map();
  if (on) for (const x of items) { const l = dayIds.get(x.day); if (l) l.push(x.id); else dayIds.set(x.day, [x.id]); }
  root.querySelectorAll('[data-photos-day-pick]').forEach(b => {
    b.hidden = !on;
    const ids = dayIds.get(b.dataset.photosDayPick) || [];
    b.setAttribute('aria-pressed', String(on && ids.length > 0 && ids.every(id => select.has(id))));
  });
  const none = !select.size, group = loc ? [] : pickedItems();
  for (const id of PHOTO_MENUS.selectBar) {
    const b = $(`[data-photos-act-${id}]`); if (!b) continue;
    const a = id === 'more' ? (() => { const rows = selectMoreRows(group, on); return {hidden:!rows.length, disabled:!rows.some(r => !r.disabled)}; })() : actAvail(id, group, on);
    if ('hidden' in a) b.hidden = a.hidden;
    // S53-7·S53-12: 고른 사진을 지우거나 옮길 수 없는 까닭(폰·드라이브·원드라이브 권한)이 있으면 그 칸은 눌리게 두고(흐리게) 누르면 그 까닭 한 줄.
    const why = a.why || '';
    b.disabled = !!a.disabled && !why;
    if (id === 'delete' || id === 'move') { b.setAttribute('aria-disabled', String(!!why)); b.dataset.photosWhy = why; }
  }
  // [사람] 한 사람 화면(PHOTO-사람 ③-3): 별표·옮기기 자리에 [다른 사람으로]·[이 사람 아님](아래 줄은 다섯 칸까지).
  const inPerson = tab === PEOPLE_TAB;
  for (const k of ['move', 'not']) { const b = $(`[data-photos-act-person${k}]`); b.hidden = !inPerson; b.disabled = none || busy; }
  for (const k of ['star', 'move']) $(`[data-photos-act-${k}]`).hidden = inPerson;
  $('[data-photos-restore]').disabled = none || !od.canDelete; $('[data-photos-purge]').disabled = none || !od.canDelete;
  photoStripPaintBar(); // 크게 보기가 열려 있으면 그 아래 줄도 같은 규칙으로 다시 칠한다(busy 같은 상태가 바뀔 때)
  if (rail) paintRail();
  prepDelete(on && !inTrash ? group : null); // 요청 4249: 고르는 동안 [삭제] 판단 자료를 미리
}
const pickedItems = () => shownList().filter(x => select.has(x.id));
// [전체 선택]: 지금 보는 목록 모두, 이미 모두 골랐으면 모두 풀기. 폴더 안은 아직 덜 받은 쪽까지 받아 정말 전부를 고른다([사진] 전체 흐름은 지금까지 받은 것까지).
let allBusy = false;
async function selectAllShown() {
  if (allBusy || busy || !select.active) return;
  const spot = () => `${tab}|${at}|${pAt}|${gdAt}|${album}`, here = spot(), ids = () => shownList().map(x => x.id);
  if (!moreInFolder() && ids().length && ids().every(id => select.has(id))) { select.items = new Set(); return paintSelect(); }
  allBusy = true;
  try {
    for (let guard = 0; moreInFolder() && guard < 100; guard++) {
      const n = ids().length;
      await (pAt !== null ? loadPhoneFolder(pAt) : loadFolder(at));
      if (!select.active || spot() !== here) return;
      if (ids().length === n) break; // 못 받았다: 받은 것까지만
    }
  } finally { allBusy = false; }
  select.items = new Set(ids()); paintSelect();
}
const moreInFolder = () => tab === 'folders' && gdAt === null && (pAt !== null ? pFor === pAt && !pEnded : at !== null && fFor === at && !fEnded);
function startSelect(item) { if (fsel.stop()) paintFolderPick(); select.start(cellIds(item.id), item.id); paintSelect(); }
async function starPicked() {
  const all = pickedItems(), can = all.filter(x => x.kind !== 'gdrive');
  if (!can.length) { notify('구글 드라이브 사진은 아직 별표를 못 해요.'); return; }
  if (can.length < all.length) notify('구글 드라이브 사진은 빼고 별표해요.');
  const plan = starPlan(can, isStarred);
  const results = await Promise.all(plan.items.map(item => setStar(item, plan.on)));
  paintStars(); starsChanged();
  const bad = results.filter(ok => !ok).length;
  notify(bad ? `별표를 ${bad}장 저장하지 못했어요.` : plan.on ? `${plan.items.length}장 별표했어요` : `${plan.items.length}장 별표를 풀었어요`, {error:!!bad});
  // S49-9 PHOTO-보낸뒤선택풀기 규칙: 별표는 그 자리 표시만 바뀌므로 고른 채 둔다(이어서 보내기·옮기기 가능). 풀기는 ✕·Esc.
  if (releaseAfter('star', !bad)) select.stop();
  paintSelect();
  if (filter === 'star') { setListFor('all', items.filter(isStarred)); paintList({full:true}); }
}
// 여러 장 받기: 원본 주소를 하나씩 받아 차례로(한 번에 20장까지).
async function downloadPicked(picked = pickedItems()) {
  const list = picked.filter(x => x.kind !== 'phone'), some = list.slice(0, DOWNLOAD_MAX);
  if (!some.length) { if (picked.length) notify('폰 사진은 이미 이 폰에 있어요.'); return; }
  notify(`${some.length}장 받는 중…${list.length > some.length ? ` (한 번에 ${DOWNLOAD_MAX}장까지)` : ''}`);
  let bad = 0;
  for (const item of some) { if (!(await downloadOne(item))) bad++; await new Promise(ok => setTimeout(ok, 400)); }
  if (bad) notify(`${bad}장을 받지 못했어요.`, {error:true});
}
// 여러 장 공유: 큰 그림을 받아 기기 공유 창으로(동영상은 빼고, 20장까지). 받는 사이 누른 효력이 끝나면 한 번 더 누르게 한다(받은 것은 메모리에 그대로).
let shareReady = null;
// 고른 사진(동영상 빼고 20장까지)의 큰 그림 파일. 같은 묶음이면 받은 것을 다시 쓴다(메모리에만).
async function pickedFiles(list) {
  const key = list.map(x => x.id).join(',');
  if (shareReady?.key !== key) {
    notify('사진 받는 중…', {ms:30000});
    const files = [];
    for (const item of list) {
      try { const f = await itemFile(item); if (f) files.push(f); } catch { /* 빠진 장은 아래에서 센다 */ }
    }
    shareReady = {key, files};
  }
  return shareReady.files;
}
// 사진 한 장의 큰 그림 파일(공유·일기·업데이트가 같이 쓴다). 받지 못하면 null.
async function itemFile(item) {
  const blob = item.kind === 'phone' ? await phone.blob(item, 'large') : item.kind === 'gdrive' ? await gdThumbBlob(rt, item.gdId, 'large') : await odPhotoBlob(rt, item.id, 'large');
  return blob ? photoFile(blob, shareFileName(item, blob.type)) : null;
}
// S48-56 PHOTO-업데이트·일기로(요청함 11/03 00:36·10:46): 사진(동영상 빼고 20장까지) → [일기에 넣기] 찍은 날 일기(여러 날이면 날별로, 먼저 표로 묻기).
// 사진 원본·이 화면은 그대로(복사). 저장 길은 일기(diary-send.js). SHARE-노트로(2026-11-28): 옛 [업데이트로 보내기](잊지 말기)는 없앴다.
// S49-9 PHOTO-보낸뒤선택풀기(요청함 11/03 17:07): 고른 사진에서 보냈으면(fromPick) 다 들어간 뒤 고르기를 끝내고 알림 한 줄
// ('11.3 일기에 넣었어요 [일기 보기]'). 하나라도 못 넣으면 고른 것을 그대로 두고 [다시](못 넣은 장만 다시).
// 크게 보기 한 장의 [공유] 메뉴도 같은 함수(그 한 장, 고르기와 상관없음).
let sendBusy = false;
const sendablePicked = () => pickedItems().filter(x => !x.video).slice(0, SHARE_MAX);
function sendPickedTo(where, trigger) { return sendItemsTo(where, sendablePicked(), trigger, {fromPick:true}); }
function openDiaryDay(day) {
  if (!day) return;
  if (photoStripOpen()) closePhotoStrip({restore:false});
  void import('./source-open.js').then(m => m.openDiaryDay(day));
}
async function sendItemsTo(where, list, trigger, {fromPick = false, ask = true} = {}) {
  list = (list || []).filter(x => x && !x.video).slice(0, SHARE_MAX);
  if (!list.length) { notify('보낼 사진이 없어요(동영상은 보낼 수 없어요).'); return; }
  if (sendBusy) { notify('앞에서 보내는 중이에요. 잠시 뒤 다시 눌러 주세요.'); return; }
  const {putPhotosInDiary, dayLabel, diaryDayGroups} = await import('./diary-send.js');
  const groups = where === 'diary' ? diaryDayGroups(list, seoulDateKey(new Date())) : [];
  if (where === 'diary' && ask && !(await askConfirm(trigger, {text:`사진 ${list.length}장을 찍은 날 일기에 넣을까요?`, note:groups.map(g => `${dayLabel(g.day)} ${g.items.length}장`).join(' · '), ok:'넣기'}))) return;
  const retry = missedItems => ({label:SEND_NOTE.retry, run:({close}) => { close(); sendItemsTo(where, missedItems, trigger, {fromPick, ask:false}); }});
  const release = () => { if (fromPick && releaseAfter(where, true) && select.active) { select.stop(); paintSelect(); } };
  sendBusy = true;
  try {
    notify('사진 받는 중…', {ms:30000});
    const done = [], missed = [], failedItems = [];
    for (const g of groups) {
      const got = await Promise.all(g.items.map(item => itemFile(item).catch(() => null)));
      const files = got.filter(Boolean);
      const origins = g.items.filter((_, i) => got[i]).map(item => originKey(item.source, item.key));
      if (files.length < g.items.length) { missed.push(`${dayLabel(g.day)} ${g.items.length - files.length}장(받지 못함)`); failedItems.push(...g.items.filter((_, i) => !got[i])); }
      if (!files.length) continue;
      notify(`${dayLabel(g.day)} ${SEND_NOTE.diaryBusy}`, {ms:30000});
      const r = await putPhotosInDiary(files, {rt, day:g.day, origins});
      if (r.count) done.push(g.day);
      if (!r.ok) { missed.push(`${dayLabel(g.day)}: ${r.message || '넣지 못함'}`); failedItems.push(...g.items.filter((_, i) => got[i])); }
    }
    const openDay = done.length ? [{label:SEND_NOTE.diaryOpen, run:({close}) => { close(); openDiaryDay(done[0]); }}] : [];
    if (missed.length) notify(`${done.length ? `${diaryDoneText(done)}. ` : ''}못 넣은 것: ${missed.join(' · ')}`, {error:true, ms:8000, actions:[...openDay, retry(failedItems)]});
    else { release(); notify(diaryDoneText(done), {ms:5000, actions:openDay}); }
  } catch (error) { notify(error?.message || '보내지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true, actions:[retry(list)]}); }
  finally { sendBusy = false; }
}
// PLANTPICK(요청 4187): [식물에 넣기] — 크게 보기 한 장·고른 여러 장이 같은 판(photo-plant.js, 처음 누를 때 불러옴). 보던 자리는 그대로, 고르기는 다 들어간 뒤에만 푼다.
// 정보 칸 '식물' 줄: 사진을 넣은 식물 목록을 정보 칸을 처음 열 때 한 번만 읽는다(사진마다 묻지 않음). 부품을 못 부르면 줄이 없다.
let plantPart = null, plantLoad = null;
// OPS-생활주간운영자만(요청 4882번): 식물은 생활 화면의 것 — 생활(운영자 기능 키 life)이 없다는 답이면 사진 화면의 식물 줄을 만들지 않는다(모름 = 빼지 않음, 메뉴와 같은 규칙).
const lifeShown = () => featureShown(LIFE_FEATURE, rt);
const plantModule = () => (plantLoad ||= import('./photo-plant.js').then(m => { plantPart = m; m.onPlantPhotos(() => photoStripPlantsChanged()); return m; }, error => { plantLoad = null; throw error; }));
const leaveForPlant = () => { if (photoStripOpen()) closePhotoStrip({restore:false}); };
async function toPlant(list, trigger, {fromPick = false} = {}) {
  const items = (list || []).filter(x => x && !x.video).slice(0, SHARE_MAX), ids = items.map(x => x.id).join();
  if (!items.length) { notify('넣을 사진이 없어요(동영상은 넣을 수 없어요).'); return; }
  let part;
  try { part = await plantModule(); } catch { notify('식물 목록을 열지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true}); return; }
  part.openPlantPick(trigger, {items, rt, fileOf:itemFile, copiesOf:item => copiesOf(item, copyMap), leave:leaveForPlant,
    over:fromPick && pickedItems().filter(x => !x.video).length > SHARE_MAX,
    done:() => { if (fromPick && releaseAfter('plant', true) && select.active && sendablePicked().map(x => x.id).join() === ids) { select.stop(); paintSelect(); } }});
}
// PHOTO-더하기 P7(요청 4180번 ①-7, 설계 docs/design/photo-more-features.md 7절): [업무 기록에 넣기…] — 크게 보기 [더보기]·고르기 [메뉴]·사진 메뉴가 같은 판(photo-to-record.js, 처음 누를 때 불러옴).
// 운영자 작업공간만(서버 허용 photo_people, 요청 5071번) — 아니면 항목 자체가 없다. 사진 원본은 그대로(사본을 붙임), 고르기는 줄에 다 세운 뒤에만 푼다.
const recordOn = () => !!featuresNow(rt)?.includes(PEOPLE_FEATURE);
let recordLoad = null;
const recordModule = () => (recordLoad ||= import('./photo-to-record.js').catch(error => { recordLoad = null; throw error; }));
async function toRecord(list, trigger, {fromPick = false} = {}) {
  if (!recordOn()) return;
  const items = (list || []).filter(x => x && !x.video).slice(0, SHARE_MAX), ids = items.map(x => x.id).join();
  if (!items.length) { notify('넣을 사진이 없어요(동영상은 넣을 수 없어요).'); return; }
  let part;
  try { part = await recordModule(); } catch { notify('넣을 곳 목록을 열지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true}); return; }
  part.openRecordPick(trigger, {items, rt, fileOf:itemFile, leave:leaveForPlant,
    over:fromPick && pickedItems().filter(x => !x.video).length > SHARE_MAX,
    done:() => { if (fromPick && releaseAfter('record', true) && select.active && sendablePicked().map(x => x.id).join() === ids) { select.stop(); paintSelect(); } }});
}
// PHOTO-더하기 ⑤(요청 4180번 ①-5, 설계 docs/design/photo-more-features.md 5절): [글자 꺼내기] — 같은 사진의 폰 사본이 있으면 앱이 그 원본을, 없으면 화면이 받은 큰 그림을 폰 안에서 읽는다.
let textLoad = null;
async function toText(item, trigger) {
  let part;
  try { part = await (textLoad ||= import('./photo-text.js').catch(error => { textLoad = null; throw error; })); } catch { notify('글자를 읽지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true}); return; }
  const own = mediaOrder(item)[0], file = () => itemFile(own);
  part.openPhotoText(trigger, {rt, fileOf:file, leave:leaveForPlant, read:async () => phone.readText(own.kind === 'phone' ? {phoneId:own.phoneId} : {blob:await file()})});
}
function plantsIn(item) {
  const read = () => plantPart.plantsOfPhoto(item, {rt, copies:copiesOf(item, copyMap)});
  if (!plantPart) return plantModule().then(read);
  const got = read();
  return Array.isArray(got) ? got.map(p => ({...p, open:() => { leaveForPlant(); plantPart.openPlant(p.id, rt); }})) : got;
}
// [⇪ 공유]: 넓은 화면은 누른 자리 작은 메뉴(share-menu.js — 한 장이면 [사진 복사]도), 좁은 화면은 지금처럼 기기 공유 창.
function shareButton(trigger) {
  const list = sendablePicked();
  // PHOTO-아래줄정돈: [공유 ▾]는 좁은 화면(폰)도 항상 작은 메뉴(받기·일기에 넣기·다른 앱으로 공유). 동영상만 골랐으면 받기만.
  if (!list.length) { if (pickedItems().length) shareFrom(trigger, {video:true, count:0, download:downloadPicked}, {wide:true}); return; }
  shareFrom(trigger, {count:list.length, getFiles:() => pickedFiles(list), native:canShare() ? sharePicked : null, download:downloadPicked,
    diary:() => sendItemsTo('diary', list, trigger, {fromPick:true}), plant:lifeShown() ? () => toPlant(list, trigger, {fromPick:true}) : undefined}, {wide:true});
}
async function sharePicked() {
  const list = pickedItems().filter(x => !x.video).slice(0, SHARE_MAX);
  if (!list.length) { notify('공유할 사진이 없어요(동영상은 [다운로드]로).'); return; }
  if (appShare().known()) return sharePickedInApp(list);
  const files = await pickedFiles(list);
  if (!files.length) { notify('사진을 받지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true}); return; }
  if (!navigator.canShare?.({files})) { notify('이 기기는 여러 장 공유를 못 해요. [다운로드]로 받아 주세요.'); return; }
  window.KPTUFeatureLock?.stepOut?.(); // S67-23: 공유 창 동안은 '자리 비움'이 아니다
  try { await navigator.share({files}); shareReady = null; notify(`${files.length}장을 넘겼어요`); }
  catch (error) {
    if (error?.name === 'NotAllowedError') notify('사진을 다 받았어요. [⇪ 공유]를 한 번 더 눌러 주세요.');
    else if (error?.name !== 'AbortError') notify('공유하지 못했어요.', {error:true});
  }
}
// 폰 앱: 폰 사진은 번호로(그 파일 그대로), 원드라이브·드라이브는 받은 큰 그림을 앱 다리로 넘겨 안드로이드 공유 창 하나로.
async function sharePickedInApp(list) {
  const phones = list.filter(x => x.kind === 'phone' && x.phoneId), rest = list.filter(x => !(x.kind === 'phone' && x.phoneId));
  const files = rest.length ? await pickedFiles(rest) : [];
  const entries = [...phones.map(x => ({phoneId:String(x.phoneId)})), ...files.map(file => ({file}))];
  if (!entries.length) { notify('사진을 받지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true}); return; }
  const r = await appShare().share(entries);
  if (r === 'shared') { shareReady = null; notify(entries.length < list.length ? `${entries.length}장을 넘겼어요(${list.length - entries.length}장은 받지 못함)` : `${entries.length}장을 넘겼어요`); }
  else if (r === 'busy') notify('앞 공유가 아직 끝나지 않았어요. 잠시 뒤 다시 눌러 주세요.');
  else notify('공유하지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true});
}
// ---- PHOTO-더하기 P1 스크린샷 정리(요청 4180번, 고른 모양 docs/design/approved/photo-more.md D①) ----
// 거르기 '스크린샷'일 때만 목록 위 한 줄 '30일 지난 스크린샷 n장 [휴지통으로]'. 세기 = 켠 출처(원드라이브·폰)에서 30일 전보다 앞 스크린샷만 따로 읽어
// 같은 사진은 한 장으로(mergeSources) 센다. ★·앨범에 든 것(합쳐져 숨은 사본 포함)은 세지도 옮기지도 않는다. 0장이면 줄 없음. 계산은 photos-model.mjs oldShots.
// 단추 = 지금 지우기 길 그대로(폰 = 폰 확인 창, 폰·원드라이브에 같이 있으면 두 갈래 창, 원드라이브 = 앱 휴지통) 한 번에 SELECT_MAX장. 영구 삭제 없음.
// 운영자 전용(요청 5071번): 서버 허용(photo_people)이 있는 작업공간에서만 줄을 그린다. 지우기 자체는 기존 길이라 서버 경계는 그대로.
const OLD_SHOT_PAGES = 10, OLD_SHOT_PAGE = 200, OLD_SHOT_WAIT_MS = 6000;
let oldShot = null, oldShotFor = '', oldShotBusy = false;
const seoulToday = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const oldShotsWanted = () => tab === 'all' && level === 'day' && filter === 'shot' && !photoQ && !from && !!featuresNow(rt)?.includes(PEOPLE_FEATURE);
const oldShotsKey = () => `${ownerScope(rt)} ${run} ${JSON.stringify(useSrc())} ${seoulToday()}`;
// 답: 세는 중이거나 센 것이 있으면 true(처음 한 번 목록을 기다리게 할지는 부르는 쪽이 oldShot으로 본다).
function askOldShots() {
  const key = oldShotsKey();
  if (oldShotFor === key) return true;
  oldShotFor = key; oldShotBusy = true;
  const done = value => { if (oldShotFor !== key) return; oldShotBusy = false; oldShot = value; if (oldShotsWanted()) { if (body.querySelector('[data-photos-list]')) paintOldShots(); else paintList({full:true}); } };
  // 세기가 OLD_SHOT_WAIT_MS 안에 안 끝나면 줄 없이 목록부터 보인다(늦은 답이 오면 그때 줄을 넣는다).
  const late = setTimeout(() => { if (oldShotFor === key && !oldShot) { oldShot = {list:[], more:false}; if (oldShotsWanted()) paintList({full:true}); } }, OLD_SHOT_WAIT_MS);
  readOldShots(() => oldShotFor === key).then(done, () => done({list:[], more:false})).finally(() => clearTimeout(late));
  return true;
}
async function readOldShots(alive) {
  const today = seoulToday(), cutoff = oldShotCutoff(today), before = Date.parse(`${cutoff}T00:00:00+09:00`), u = useSrc();
  const odPart = async () => {
    const out = []; let cursor = {t:new Date(before).toISOString(), id:'!'}, more = false;
    for (let n = 0; u.onedrive && n < OLD_SHOT_PAGES && alive(); n++) {
      const page = await odLibrary(rt, {filter:'shot', cursor, limit:OLD_SHOT_PAGE});
      out.push(...page.items.map(toItem)); cursor = page.next; more = !!cursor;
      if (!cursor) break;
    }
    return {items:out, more};
  };
  const phonePart = async () => {
    const out = []; let offset = 0, more = false; const hide = u.phone ? await hideArg() : {};
    for (let n = 0; u.phone && n < OLD_SHOT_PAGES && alive(); n++) {
      const page = await phone.page({sort:DEFAULT_SORT, filter:'shot', before, offset, limit:OLD_SHOT_PAGE, ...hide});
      out.push(...(page.items || [])); more = page.next !== null && page.next !== undefined;
      if (!more) break;
      offset = page.next;
    }
    return {items:out, more};
  };
  const [o, p, held] = await Promise.all([odPart(), phonePart(), readHeld()]);
  if (!held) return {list:[], more:false}; // ★·앨범을 못 읽었으면 줄을 내지 않는다(지킬 사진을 모르는 채 지우지 않는다)
  const m = mergeSources([{source:'onedrive', items:o.items, ended:true}, {source:'phone', items:p.items, ended:true}], DEFAULT_SORT);
  const copies = m.copies || new Map(), keep = it => !!held(it) || (copies.get(it.id) || []).some(c => !!held(c));
  return {list:oldShots(m.items, {today, keep}), more:o.more || p.more, copies};
}
function oldShotsHtml() {
  if (!oldShotsWanted() || !oldShot?.list.length) return '';
  return `<p class="photos-muted photos-top" data-photos-old-shots><span data-photos-old-shots-text>${esc(oldShotsText(oldShot.list.length))}${oldShot.more ? ' 넘음' : ''}</span> <button type="button" class="row-act" data-photos-old-shots-trash>휴지통으로</button></p>`;
}
// 다시 센 뒤: 보이던 줄은 글자만, 0장이 되면 줄을 뺀다. 줄이 없었는데 생기면 목록 위에 한 번 넣는다.
function paintOldShots() {
  const old = body.querySelector('[data-photos-old-shots]'), html = oldShotsHtml();
  if (!html) { old?.remove(); return; }
  if (old) { old.outerHTML = html; return; }
  body.querySelector('[data-photos-found], [data-photos-up], [data-photos-list]')?.insertAdjacentHTML('beforebegin', html);
}
const oldShotsAgain = () => { oldShotFor = ''; if (oldShotsWanted()) askOldShots(); };
async function trashOldShots(anchor) {
  if (oldShotBusy || !oldShot?.list.length) return;
  const key = oldShotFor, shot = oldShot;
  // 누른 지금 ★·앨범을 다시 읽어 거른다(줄을 본 뒤 ★를 누르거나 앨범에 넣은 사진은 옮기지 않는다). 못 읽으면 옮기지 않는다.
  oldShotBusy = true;
  let held = null;
  try { held = await readHeld(); } finally { oldShotBusy = false; }
  if (key !== oldShotFor || key !== oldShotsKey() || shot !== oldShot || !oldShotsWanted()) return;
  if (!held) { notify('별표·앨범을 확인하지 못해 옮기지 않았어요. 잠시 뒤 다시 해 주세요.', {error:true}); return; }
  const all = shot.list.filter(it => !held(it) && !(shot.copies?.get(it.id) || []).some(c => !!held(c))).slice(0, SELECT_MAX);
  if (!all.length) { oldShotsAgain(); return; }
  try { await trashLoose(anchor, all, held); } finally { oldShotsAgain(); }
}
// 목록에 올라와 있지 않을 수도 있는 사진 묶음을 지금 지우기 길로 보낸다(스크린샷 정리가 씀). 폰 사진·짝 판단은 고른 사진 지우기와 같은 함수.
// 원드라이브 몫은 바로 앱 휴지통으로 보내고 알림 [되돌리기] = 앱 휴지통에서 되살리기(목록에 없는 칸은 5초 미루기 묶음에 넣을 수 없다).
// held: 지킴(★·앨범) — 누른 뒤 뒤에서 찾은 짝이 지킴이면 그 사진은 짝째 남긴다(heldOut).
function trashLoose(anchor, all, held) {
  if (needTwoWay(all)) return chooseDelete(anchor, all, looseDirect, held);
  return looseDirect(anchor, all);
}
async function looseDirect(anchor, all) {
  const phonePart = all.filter(x => x.kind === 'phone'), odPart = all.filter(x => x.kind !== 'phone' && x.kind !== 'gdrive');
  if (phonePart.length) await trashPhonePicked(phonePart, anchor);
  if (!odPart.length || !od.canDelete) return;
  const ids = odPart.map(x => x.id);
  const who = ownerScope(rt);
  if (!await askConfirm(anchor?.isConnected ? anchor : body, {text:`원드라이브 스크린샷 ${ids.length}장을 휴지통으로 옮길까요?`, note:'30일 안에 [휴지통]에서 되살릴 수 있어요.', ok:'휴지통으로', danger:true})) return;
  if (who !== ownerScope(rt)) return; // 묻는 사이 사람이 바뀌었으면 옮기지 않는다
  if (batch) await commitBatch();
  const took = takeLater(ids), done = [], bad = [];
  for (const part of chunks(ids, SELECT_MAX)) {
    try {
      const res = await odDeleteMany(rt, part);
      const failed = new Set(Object.keys(res.failed).filter(id => res.failed[id] !== 'missing'));
      for (const id of part) { if (failed.has(id)) bad.push(id); else { done.push(id); forgetOdPhoto(id); } }
    } catch { bad.push(...part); }
  }
  took.back(bad);
  if (done.length) { trash = null; void dropKept(keptIdsFor(kept, done)); }
  if (!done.length) { notify(`${bad.length}장을 삭제하지 못했어요.`, {error:true}); return; }
  notify(`${done.length}장을 휴지통으로 옮겼어요${bad.length ? ` · ${bad.length}장은 못 했어요` : ''}`, {deleted:true, error:!!bad.length, label:`휴지통으로 옮기기 ${done.length}장`, undo:async () => {
    let back = [];
    try { back = (await odTrashRestore(rt, done)).restored || []; } catch { back = []; }
    trash = null;
    if (back.length) { resetList(); calData.clear(); if (tab !== 'trash') render(); }
    if (back.length < done.length) return {status:'failed', message:back.length ? `${done.length - back.length}장은 되돌리지 못했어요. [휴지통]에서 되살려 주세요.` : '되돌리지 못했어요. [휴지통]에서 되살려 주세요.'};
  }});
}
let batch = null;
async function commitBatch({keepalive = false} = {}) {
  const b = batch; if (!b) return;
  batch = null; clearTimeout(b.timer);
  const back = [];
  try {
    const res = await odDeleteMany(rt, b.taken.map(t => t.item.id), {keepalive});
    const bad = new Set(Object.keys(res.failed).filter(id => res.failed[id] !== 'missing'));
    for (const t of b.taken) { if (bad.has(t.item.id)) back.push(t); else forgetOdPhoto(t.item.id); }
    // S48-17: 비운 사진(또는 그 사본)을 지웠으면 비운 기록도 지운다(다음 확인 때 '원드라이브에서도 지워졌어요' 경고가 뜨지 않게).
    void dropKept(keptIdsFor(kept, b.taken.filter(t => !bad.has(t.item.id)).map(t => t.item.id)));
  } catch { back.push(...b.taken); }
  trash = null;
  if (back.length) { setListFor(b.tab, putItems(listFor(b.tab), back)); if (current(b.run) && tab === b.tab) repaintShown(); notify(`${back.length}장을 삭제하지 못했어요.`, {error:true}); }
  else if (b.tab !== 'all') { resetList(); calData.clear(); treeStale = !!tree; }
}
// 폰 사진: 확인 창(phoneGate, 바로 뜸) → 누르면 칸을 바로 빼고, 백업 확인·폰 휴지통 요청(시스템 확인 창)은 뒤에서. 못 지운 칸만 제자리로.
async function trashPhonePicked(list, anchor = null) {
  const g = await phoneGate(anchor?.isConnected ? anchor : $('[data-photos-act-delete]'), list);
  if (!g) return;
  const took = takeLater(list.map(x => x.id));
  const wait = sayDel(`${list.length}장을 폰 휴지통으로 옮기는 중…`, {ms:DEL_CHECK_MS * 3, record:false});
  return delLater(async () => {
    let gone = [], error = '';
    try {
      const s = await g.settle();
      if (s.list.length) ({gone, error} = await trashLogged(s.list, s.copyOf, {keep:false}));
    } catch { error = error || 'failed'; }
    took.back(took.taken.map(x => x.item.id).filter(id => !gone.includes(id)));
    const left = list.filter(x => !gone.includes(x.id)).length; // 고른 것 기준(비슷한 사진·스크린샷 정리는 목록에 없는 칸도 보낸다)
    wait?.close?.();
    if (!gone.length) { sayDel(error ? phoneTrashText(error) : '원드라이브 백업을 확인하지 못해 삭제하지 않았어요', {error:!!error && error !== 'refused'}); return; }
    sayDel(`${gone.length}장을 폰 휴지통으로 옮겼어요${left ? ` · ${left}장은 남겼어요` : ''}`);
  });
}
// ---- S48-17 PHOTO-지우기두갈래(요청함 11/01 00:27, 시안 확정): 폰 앱에서 고른 사진에 폰 사진·비운 사진이 있으면 [지우기] = 작은 고르기 창 ----
// ① 폰 공간만 비우기 · n장 — 원드라이브에 원본이 확인된 폰 사진만(서버가 한 번 더 확인). 폰 휴지통으로, 목록에는 남김(원래 폴더·찍은 시각 기록).
// ② 완전히 지우기 · n장(빨간 글자) — 폰 휴지통 + 원드라이브(짝 사본까지) Web2 휴지통으로(30일 안 되살리기, 그 뒤 원드라이브 휴지통 30일). 목록에서 빠짐.
const CLOUD_ICON = brandIconSvg('onedrive', {size:16}); // 원드라이브 공식 아이콘(PHOTO-실제아이콘)
const TRASH_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
// 크게 보기가 열려 있으면 그 안 한 줄로(밑 알림은 크게 보기에 가린다).
const sayDel = (text, o) => (photoStripOpen() ? photoStripNote(text) : notify(text, o));
// S48-32: 고른 원드라이브 칸(비운 사진 아님) — 폰 원본 짝이 있을 수 있어 폰 앱에서는 두 갈래 판단부터(사진 목록에서 폰·원드라이브 같은 사진은 원드라이브 칸으로 보임).
const odPlain = all => all.filter(x => x.kind !== 'phone' && x.kind !== 'gdrive' && !x.kept);
// 요청 4249: 원드라이브 칸은 폰 짝이 있다고 알거나(copyMap) 아직 모를 때만 두 갈래 창. 섞은 목록에서 짝이 없다고 아는 칸은 바로 예전 지우기(5초 되돌리기).
const needTwoWay = all => {
  if (!phone.usable) return false;
  if (deletePlan(all, null).twoWay) return true;
  const od = odPlain(all);
  if (!od.length || !ready() || !phone.state().trash) return false;
  const k = knownNow(od);
  return k.twins.length > 0 || k.unsureOd.length > 0;
};
// S48-52 PHOTO-지우기멈춤(요청함 11/03 07:41 ★급★): 짝 확인은 고른 사진의 찍은 시각 근처만 읽는다(사진 전체 다시 읽기 없음).
// 답: {pairs(폰 사진의 원드라이브 사본 짝, 원드라이브를 못 읽으면 null), twins(고른 원드라이브 칸의 폰 원본 짝, 폰을 못 읽으면 null)}.
// 요청 4249: 창을 띄우기 전이 아니라, 고른 뒤 뒤에서(findLater) 화면이 아직 모르는 칸만 찾는다.
async function pairCheck(phonePart, odPart, alive) {
  const odNear = async () => {
    try {
      const near = await readNear(nearWindows(phonePart), async (w, cursor) => {
        const page = await odLibrary(rt, {filter:'all', cursor:cursor || {t:new Date(w.hi + 1).toISOString(), id:'!'}, limit:200});
        return {items:page.items.map(toItem), next:page.next};
      }, {alive});
      return near ? copyPairs(phonePart, near) : null;
    } catch { return null; }
  };
  const phoneNear = async () => {
    try {
      // 폰 사진첩 전부(끈 폴더 포함)에서 찍은 시각 근처만. 쪽 자리(offset)는 before 자리부터 센다.
      const near = await readNear(nearWindows(odPart), async (w, offset) => phone.page({sort:'taken_desc', filter:'all', before:w.hi + 1, offset:offset || 0, limit:200}), {alive});
      return near ? twinPairs(near, odPart) : null;
    } catch { return null; }
  };
  const [pairs, twins] = await Promise.all([phonePart.length ? odNear() : null, odPart.length ? phoneNear() : []]);
  return {pairs, twins};
}
// 요청 4249: 고르기 창은 누르는 즉시 이 화면이 가진 짝(copyMap)으로 그린다 — 서버·폰을 기다리지 않는다(창이 뜬 뒤 덮어쓰지도 않는다).
// 아직 모르는 칸은 '폰 공간만 비우기' 후보로 세고, 고른 뒤 뒤에서 찾는다. plain = 두 갈래가 아닐 때(폰 짝이 없음) 할 예전 지우기.
async function chooseDelete(anchor, all, plain = null, held = null) {
  const trashOk = !!phone.state().trash, look = ready() && trashOk;
  const k = look ? knownNow(all)
    : {pairs:{pairs:[], noCopy:all.filter(x => x.kind === 'phone')}, twins:[], unsurePhone:[], unsureOd:[]};
  const plan = deletePlan(all, k.pairs, k.twins);
  if (!plan.twoWay && !k.unsureOd.length) { (plain || deleteDirect)(anchor, all); return; }
  const text = deleteChoices(plan, null, {phone:k.unsurePhone, od:k.unsureOd});
  const check = text.check ? {label:text.check, checked:false} : null;
  const where = anchor?.isConnected ? anchor : $('[data-photos-act-delete]');
  const pick = await askChoice(where, {choices:[
    {value:'space', icon:CLOUD_ICON, ...text.space, disabled:!text.spaceCount || !trashOk},
    {value:'full', icon:TRASH_ICON, danger:true, ...text.full, disabled:(plan.phone.length > 0 && !trashOk) || (!plan.phone.length && !plan.gd.length && !od.canDelete)}],
    foot:text.foot, check});
  if (pick === 'space') return spaceFree(all, k, held);
  if (pick === 'full') return fullDelete(all, k, anchor, {withBare:!!check?.checked, held});
}
// 폰 공간만 비우기(목록에는 남는 일이라 칸은 그대로): 창을 닫고 한 줄 → 뒤에서 짝 찾기·서버 사본 확인 → 폰 휴지통 → 비운 기록(keep)
// → 목록에서 폰 칸을 빼고 비운 사진 칸으로 다시 섞는다.
async function spaceFree(all, k, held = null) {
  select.stop(); paintSelect();
  const wait = sayDel('폰 공간을 비우는 중…', {ms:DEL_CHECK_MS * 3, record:false});
  return delLater(async () => {
    const found = await findLater(k), slow = !found && (k.unsurePhone.length > 0 || k.unsureOd.length > 0);
    const s = settlePairs(k, found);
    const plan = deletePlan(heldOut(all, s, held).list, s.pairs, s.twins);
    const c = plan.space.length && ready() ? await checkedWithin(plan.space, plan.noCopy) : {list:[], copyOf:new Map(), kept:''};
    wait?.close?.();
    if (!c.list.length) { sayDel(slow ? '확인이 오래 걸려 폰 공간을 비우지 않았어요. 다시 해 주세요.' : `비울 사진이 없어요${c.kept ? `. ${c.kept}` : '(원드라이브에 같은 사진이 없어요)'}`, {error:slow}); return; }
    const {gone, logFail, error} = await trashLogged(c.list.slice(0, SELECT_MAX * 4), c.copyOf, {keep:true});
    if (!gone.length) { sayDel(phoneTrashText(error), {error:!!error && error !== 'refused'}); return; }
    const t0 = tab, t = takeItems(listFor(t0), gone);
    setListFor(t0, t.rest); calData.clear(); monthsFor = ''; phStarItems = null;
    await ensureKept(true);
    if (tab === t0) repaintShown();
    keptChanged();
    if (photoStripOpen()) photoStripReload(null);
    sayDel(`${gone.length}장 폰 공간을 비웠어요 · 목록에는 남아요${c.kept ? ' · ' + c.kept : ''}${logFail ? ' · 비운 기록 일부를 남기지 못했어요(그 사진은 목록에서 빠질 수 있어요)' : ''}`, {error:logFail});
  });
}
// 완전히 지우기: 고른 칸을 바로 목록에서 뺀다 → 뒤에서 짝 찾기·서버 사본 확인 → 폰 사진(폰 확인 창) → 원드라이브 칸과 폰 사진의 짝 사본을 Web2 휴지통으로.
// 구글 드라이브는 그 확인 한 번(gdTrashPicked). 폰에서 거절하면 아무것도 지우지 않고 모두 제자리로.
// S52-06: 폰 칸은 서버가 사본을 확인한 것(copyOf)만, 백업 없음은 체크(withBare)했을 때만. 남은 칸(백업 없음·확인 못 함·실패)은 제자리로 + 한 줄.
// 원드라이브 휴지통 요청은 keepalive — 보낸 뒤 앱을 나가도 서버까지 간다(폰 휴지통은 폰 확인 창이라 앱 안에서만).
async function fullDelete(all, k, anchor, {withBare = false, held = null} = {}) {
  select.stop(); paintSelect();
  const gdPart = all.filter(x => x.kind === 'gdrive'), rest = all.filter(x => x.kind !== 'gdrive');
  if (gdPart.length) gdTrashPicked(anchor?.isConnected ? anchor : $('[data-photos-act-delete]'), gdPart);
  if (!rest.length) return;
  const took = takeLater(rest.map(x => x.id));
  const wait = sayDel(`${rest.length}장을 휴지통으로 옮기는 중…`, {ms:DEL_CHECK_MS * 4, record:false});
  return delLater(async () => {
    const removed = new Set();
    let safe = 0; // ★·앨범이라 남긴 장수
    // 남은 장수는 고른 것 기준(목록에 올라와 있지 않던 칸도 센다).
    const finish = (text, o) => { took.back(took.taken.map(x => x.item.id).filter(id => !removed.has(id))); wait?.close?.(); sayDel(text(rest.filter(x => !removed.has(x.id)).length - safe) + (safe ? ` · ★·앨범 사진 ${safe}장은 남겼어요` : ''), o); };
    try {
      const found = await findLater(k), slow = !found && (k.unsurePhone.length > 0 || k.unsureOd.length > 0);
      const s = settlePairs(k, found);
      const out = heldOut(all, s, held), plan = deletePlan(out.list, s.pairs, s.twins); safe = out.kept.length;
      const {copyOf} = plan.space.length && ready() ? await checkedWithin(plan.space, plan.noCopy) : {copyOf:new Map()};
      let phoneGone = [];
      const phoneList = plan.phone.filter(x => withBare || copyOf.has(x.id));
      if (phoneList.length) {
        const list = phoneList.slice(0, 200);
        const res = await phone.trash(list);
        if (!res.ok) { finish(() => phoneTrashText(res.error), {error:!!res.error && res.error !== 'refused'}); return; }
        phoneGone = list;
      }
      const goneIds = new Set(phoneGone.map(x => x.id));
      for (const id of goneIds) removed.add(id);
      const copies = plan.space.filter(p => goneIds.has(p.item.id)).map(p => p.copyId);
      // 폰 짝이 있는 원드라이브 칸은 그 폰 짝을 지웠을 때만 지운다(폰 원본만 남고 백업이 사라지지 않게). 폰을 못 읽은 칸(odUnread)도 남긴다.
      const unread = new Set(s.odUnread.map(x => x.id));
      const odPick = plan.od.filter(x => !unread.has(x.id) && (!plan.twinOf?.has(x.id) || goneIds.has(plan.twinOf.get(x.id))));
      const odIds = od.canDelete ? [...new Set([...odPick.map(x => x.id), ...copies])] : [];
      const done = [], bad = [];
      for (const part of chunks(odIds, SELECT_MAX)) {
        try {
          const res = await odDeleteMany(rt, part, {keepalive:true});
          const failed = new Set(Object.keys(res.failed).filter(id => res.failed[id] !== 'missing'));
          for (const id of part) { if (failed.has(id)) bad.push(id); else { done.push(id); removed.add(id); forgetOdPhoto(id); } }
        } catch { bad.push(...part); }
      }
      if (odIds.length) trash = null;
      const dropped = await dropKept(keptIdsFor(kept, done));
      if (tab === 'all') keptChanged();
      // 장수: 고른 원드라이브 칸의 폰 짝은 같은 사진이라 한 장으로 센다. 안내의 '사본'은 고르지 않은 짝 사본만.
      const extra = copies.filter(id => !plan.od.some(x => x.id === id));
      const twinGone = phoneGone.filter(x => [...(plan.twinOf?.values() || [])].includes(x.id)).length;
      const n = Math.max(0, phoneGone.length - twinGone + done.filter(id => !extra.includes(id)).length);
      if (bad.length) { finish(() => `${bad.length}장은 원드라이브에서 삭제하지 못했어요.`, {error:true}); return; }
      if (!n) { finish(() => (safe && !plan.full ? '삭제한 사진이 없어요' : slow ? '확인이 오래 걸려 삭제하지 않았어요. 다시 해 주세요.' : '원드라이브 백업이 없어 삭제하지 않았어요(체크하면 함께 삭제)'), {error:true}); return; }
      finish(left => `${n}장을 삭제했어요${extra.length ? ` (원드라이브 사본 ${extra.length}장 포함 휴지통으로)` : ''}${left ? ` · ${left}장은 백업이 없거나 확인하지 못해 남겼어요` : ''}${dropped ? '' : ' · 비운 기록을 다 삭제하지 못했어요'}`);
    } catch { finish(() => '삭제하지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true}); }
  });
}
// [폰으로 되돌리기](폰 앱 0.4.11+): 비운 사진의 원드라이브 원본을 받아 원래 폰 폴더·원래 찍은 시각으로 사진첩에 넣고 기록을 지운다.
// 먼저 한 장씩 시험(요청함: 날짜 자리·동기화 앱 중복 확인 뒤 여러 장).
const RESTORE_ERROR = {big:'파일이 너무 커서 폰에 넣지 못했어요(사진 60MB·동영상 500MB까지).', type:'이 형식은 폰에 되돌리지 못해요. [다운로드]로 받아 주세요.', busy:'앞 작업이 아직 끝나지 않았어요. 잠시 뒤 다시 눌러 주세요.'};
let restoring = false;
async function restorePicked(from = pickedItems()) {
  const list = from.filter(x => x.kept);
  if (!list.length || restoring) return;
  if (!phone.canRestore()) { notify('이 앱 판은 되돌리기를 못 해요. 앱을 업데이트해 주세요.'); return; }
  if (list.length > 1) { notify('지금은 한 장씩 되돌려요. 한 장만 선택해 주세요.'); return; }
  const item = list[0];
  restoring = true;
  try {
    notify('원본을 폰에 넣는 중…', {ms:300000, record:false});
    let blob;
    try { blob = await odOriginalBlob(item); } catch (error) { notify(`원본을 받지 못했어요: ${odErrorText(error)}`, {error:true}); return; }
    const r = await phone.restore(blob, {name:item.name || '', dir:item.keptPath || 'Pictures/노조+/', taken:item.taken_at});
    if (!r.ok) { notify(RESTORE_ERROR[r.error] || '폰에 넣지 못했어요.', {error:true}); return; }
    const dropped = await dropKept([item.keptId]);
    select.stop(); paintSelect();
    pFolders = null; pFor = null; pItems = []; phStarItems = null; aFor = null;
    resetList(); calData.clear(); render();
    notify(dropped ? '폰 사진첩 원래 폴더에 되돌렸어요' : '폰에 넣었지만 비운 기록을 삭제하지 못했어요(목록에 두 번 보일 수 있어요)', {error:!dropped});
  } finally { restoring = false; }
}
function deletePicked(anchor = null) {
  const all = pickedItems();
  if (needTwoWay(all)) { chooseDelete(anchor, all); return; }
  deleteDirect(anchor, all);
}
// 예전 지우기(두 갈래가 아님): 구글 드라이브(확인 한 번) · 폰 사진(폰 확인 창) · 원드라이브(5초 되돌리기).
function deleteDirect(anchor, all) {
  const phonePart = all.filter(x => x.kind === 'phone'), gdPart = all.filter(x => x.kind === 'gdrive');
  if (gdPart.length) gdTrashPicked(anchor || $('[data-photos-act-delete]'), gdPart);
  if (phonePart.length) { select.stop(); paintSelect(); trashPhonePicked(phonePart.slice(0, SELECT_MAX), anchor); }
  if (!od.canDelete) return;
  const picked = all.filter(x => x.kind !== 'phone' && x.kind !== 'gdrive'), ids = picked.slice(0, SELECT_MAX).map(x => x.id);
  if (!ids.length) return;
  const remain = remainNote(picked.slice(0, SELECT_MAX), copyMap); // PHO1: 원드라이브 것만 지우고 같은 사진이 다른 곳에 남으면 알림에 한 줄
  if (batch) commitBatch();
  const t0 = tab, t = takeItems(listFor(t0), ids);
  setListFor(t0, t.rest);
  select.stop();
  repaintShown();
  const b = {taken:t.taken, run, tab:t0, timer:setTimeout(() => commitBatch(), UNDO_MS)};
  batch = b;
  const more = picked.length > ids.length ? ` (한 번에 ${SELECT_MAX}장까지)` : '';
  // FILE-옮긴뒤CtrlZ: [되돌리기]와 Ctrl+Z가 같은 undo 하나. 이미 원드라이브 휴지통으로 보낸 뒤면 되돌렸다고 하지 않는다.
  notify(`${t.taken.length}장을 휴지통으로 옮겼어요${more}${remain ? ` · ${remain}` : ''}`, {deleted:true, ms:UNDO_MS, label:`휴지통으로 옮기기 ${t.taken.length}장`, undo:() => {
    if (batch !== b) return {status:'failed', message:'이미 원드라이브 휴지통으로 보냈어요. [휴지통]에서 되살려 주세요.'};
    batch = null; clearTimeout(b.timer); setListFor(b.tab, putItems(listFor(b.tab), b.taken)); if (current(b.run) && tab === b.tab) repaintShown();
  }});
}
window.addEventListener('pagehide', () => { if (batch) commitBatch({keepalive:true}); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && batch) commitBatch({keepalive:true}); });
// 휴지통: 되살리기·바로 지우기(원드라이브 휴지통으로, 작은 확인창 한 번).
async function trashRun(ids, act) {
  if (trashBusy || !ids.length) return;
  trashBusy = true;
  const done = [], bad = [];
  try {
    for (const part of chunks(ids, SELECT_MAX)) {
      try {
        const res = act === 'restore' ? await odTrashRestore(rt, part) : await odTrashPurge(rt, part);
        done.push(...(act === 'restore' ? res.restored : res.purged));
        bad.push(...Object.keys(res.failed));
      } catch { bad.push(...part); }
    }
  } finally { trashBusy = false; }
  const gone = new Set(done);
  if (trash) trash = trash.filter(x => !gone.has(x.id));
  if (act === 'restore' && done.length) { resetList(); calData.clear(); }
  else done.forEach(id => forgetOdPhoto(id));
  select.stop();
  if (tab === 'trash') renderTrash();
  notify(bad.length ? `${bad.length}장은 하지 못했어요.` : act === 'restore' ? `${done.length}장을 되살렸어요` : `${done.length}장을 원드라이브 휴지통으로 보냈어요`, {error:!!bad.length});
}
// C15 휴지통 우클릭 [휴지통 비우기](원드라이브 상자 '휴지통' 줄·휴지통 보기 머리 줄, 공용 context-menu.js): [모두 비우기]와 같은 길(purgeAsk).
// 아직 휴지통을 읽지 않았으면 한 번 읽은 뒤. 비어 있으면 한 줄 알림만.
document.addEventListener('kptu:trash-empty', async e => {
  if (e.detail?.key !== 'photos' || !body.isConnected || trashBusy || !sources.onedrive) return;
  if (!trash) {
    try { trash = (await odTrashList(rt)).items.map(p => ({...toItem(p), trashed_at:p.trashed_at, purge_at:p.purge_at})); trashFailed = ''; }
    catch (error) { notify(odErrorText(error), {error:true}); return; }
  }
  if (!trash.length) { notify('휴지통 비어 있음'); return; }
  const anchor = e.detail.anchor;
  return purgeAsk(anchor?.isConnected ? anchor : body, trash.map(x => x.id));
});
async function purgeAsk(anchor, ids) {
  if (!ids.length) return;
  if (!await askConfirm(anchor, {text:`${ids.length}장을 지금 원드라이브 휴지통으로 보낼까요?`, note:'원드라이브 휴지통에서 30일 더 꺼낼 수 있어요.', ok:'삭제', danger:true})) return;
  return trashRun(ids, 'purge');
}

// 길게 누르기(0.5초, 손가락이 10px 넘게 움직이면 취소)로 선택 모드를 켠다. 켠 뒤 바로 오는 누르기는 먹는다.
// 선택 모드에서 칸을 누른 채 좌우로 끌면 처음 칸부터 지금 칸까지 함께 고른다(위아래로 가면 화면 끝에서 저절로 넘어감).
// 꾹 눌러 선택 모드를 켠 그 손가락을 떼지 않고 끌어도 꾹 누른 칸부터 이어 고른다(위아래로 끌어도 고르기, PHOTO-꾹누르고끌기).
// 두 번째 손가락이 닿으면(핀치) 꾹 누르기·끌어 고르기를 바로 취소하고, 손가락을 모두 뗄 때까지 다시 걸지 않는다(공용 지킴이 photo-grid-size.js).
let hold = null, ateClick = false, drag = null, rowHold = null; // rowHold: 폴더 줄·앨범 카드 꾹 누르기(아래)
// PHOTO-크게보기정렬(S73-12): 칸의 주인은 사진 id(data-photos-id) 하나. 칸 번호(data-photos-open)는 빠른 길일 뿐이라, 그 자리 사진이 칸 id와 다르면(목록이 그린 뒤 바뀜) id로 다시 찾는다.
function cellIndex(b) {
  const list = shownList(), n = Number(b?.dataset.photosOpen), id = b?.dataset.photosId;
  if (!id) return list[n] ? n : -1;
  return list[n]?.id === id ? n : list.findIndex(x => x.id === id);
}
const itemOf = b => shownList()[cellIndex(b)];
body.addEventListener('pointerdown', e => {
  ateClick = false;
  if (multiTouchActive()) return cancelGestures();
  const b = e.target.closest('[data-photos-open]'); if (!b || e.button > 0) return;
  const item = itemOf(b); if (!item) return;
  // [폴더] PC: 고른 사진을 잡으면 끌어 놓기(옮기기)이고 여러 칸 고르기 끌기가 아니다(dragstart가 맡음).
  if (select.active && tab === 'folders' && treeWide() && b.draggable && select.has(item.id)) return;
  if (select.active) {
    drag = {anchor:item.id, x:e.clientX, y:e.clientY, base:new Set(select.items), add:!select.has(item.id), on:false, id:e.pointerId};
    // S69-84 목록 엔진 통일 ①: 이미 선택 모드여도 손가락 꾹 누르기 = 그 칸을 더하기(토글 아님 — 공용 규칙 select-mode.js holdPick, 자료실·노트·파일과 같음).
    // 원인(사실): 선택 모드에서는 꾹 누르기 타이머가 없어 떼면 보통 누르기(고름 ↔ 풂)가 되어, 고른 사진을 다시 꾹 누르면 풀렸다. 그대로 끌면 이어 고르기(더하기).
    if (e.pointerType !== 'mouse') hold = startHold(b, e, () => {
      if (!drag || drag.on || drag.anchor !== item.id) return;
      ateClick = true; navigator.vibrate?.(15); select.hold(cellIds(item.id)); select.anchor = item.id; paintSelect();
      drag.base = new Set(select.items); drag.add = true; drag.held = true;
    });
    return;
  }
  const pid = e.pointerId;
  hold = startHold(b, e, was => {
    ateClick = true; navigator.vibrate?.(15); startSelect(item);
    // 꾹 누른 손가락을 떼지 않고 끌면 그 칸부터 이어 고른다(삼성 갤러리처럼). 이때는 위아래로 끌어도 넘기기가 아니라 고르기.
    if (!multiTouchActive()) drag = {anchor:item.id, x:was.x, y:was.y, base:new Set(select.items), add:true, on:false, id:pid, held:true};
  });
});
// STAB-사진삭제단추(이슈 4247): 꾹 누르기는 누른 시각·뗀 시각(event.timeStamp)으로 정한다. 타이머(HOLD_MS)는 떼기 전에 고르기를 시작하는 빠른 길일 뿐이다.
// 원인(사실, 재현함): 화면이 긴 작업으로 바쁜 사이에 타이머 시각과 손 떼기가 함께 지나면, 브라우저는 입력(pointerup)을 타이머보다 먼저 처리해
// 꾹 누르기가 취소됐다(0.7초 눌러도 고르기가 안 됨 → [삭제] 막대가 안 열림). 그래서 손을 뗄 때 HOLD_MS 넘게 눌렀으면 아직 안 돈 꾹 누르기를 그 자리에서 한 번 부른다.
function startHold(b, e, fire) {
  const me = {b, x:e.clientX, y:e.clientY, t:e.timeStamp, timer:0};
  me.fire = () => { if (hold !== me) return; clearTimeout(me.timer); hold = null; fire(me); };
  me.timer = setTimeout(me.fire, HOLD_MS);
  return me;
}
const cancelHold = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
// 핀치: 꾹 누르기·폴더 줄 꾹 누르기를 끄고, 이미 끌어 고르던 중이면 끌기 전 선택으로 되돌린다.
function cancelGestures() {
  cancelHold();
  if (rowHold) { clearTimeout(rowHold.timer); rowHold = null; }
  if (drag) { const was = drag; drag = null; stopAuto(); if (was.on) { select.items = new Set(was.base); paintSelect(); } }
}
onMultiTouch(cancelGestures);
let scrollTimer = null, lastY = 0;
const stopAuto = () => { clearInterval(scrollTimer); scrollTimer = null; };
function dragTo(x, y) {
  const el = document.elementFromPoint(x, y)?.closest?.('[data-photos-open]');
  const item = el && root.contains(el) ? itemOf(el) : null;
  if (!item) return;
  const span = burstSpan(shownList().map(i => i.id), drag.anchor, item.id, burstMap), next = new Set(drag.base);
  for (const id of span) { if (drag.add) next.add(id); else next.delete(id); }
  select.items = next; paintSelect();
}
body.addEventListener('pointermove', e => {
  if (drag && e.pointerId !== drag.id) return; // 끌어 고르기는 처음 손가락만 따라간다
  if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_MOVE) cancelHold();
  if (!drag) return;
  if (!drag.on) {
    const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
    if (!drag.held && dy > DRAG_START && dy > dx && e.pointerType !== 'mouse') { drag = null; return; } // 세로 = 넘기기(꾹 누른 뒤 이어 끌기는 빼고)
    if (Math.max(dx, dy) < DRAG_START) return;
    drag.on = true;
    try { body.setPointerCapture?.(e.pointerId); } catch { /* 이미 떨어진 손가락(또는 합성 포인터)은 붙잡을 수 없다 — 끌기는 그대로 */ }
  }
  e.preventDefault(); ateClick = true; lastY = e.clientY;
  dragTo(e.clientX, e.clientY);
  const h = window.innerHeight, dir = e.clientY < EDGE ? -1 : e.clientY > h - EDGE ? 1 : 0;
  if (dir && !scrollTimer) { const x = e.clientX; scrollTimer = setInterval(() => { if (!drag) return stopAuto(); window.scrollBy(0, dir * 24); dragTo(x, lastY); }, 50); }
  else if (!dir) stopAuto();
});
// 꾹 누른 뒤 이어 끌기: 격자는 touch-action:pan-y라 세로로 움직이면 브라우저가 넘기기를 시작하므로, 그 손가락의 touchmove만 막는다.
body.addEventListener('touchmove', e => { if (drag?.held && e.touches.length === 1 && e.cancelable) e.preventDefault(); }, {passive:false});
const endDrag = () => { drag = null; stopAuto(); cancelHold(); };
body.addEventListener('pointerup', e => { if (hold && e.timeStamp - hold.t >= HOLD_MS) hold.fire(); endDrag(); });
body.addEventListener('pointercancel', endDrag);
body.addEventListener('pointerleave', cancelHold);
body.addEventListener('contextmenu', e => {
  const b = e.target.closest('[data-photos-open]'); if (!b) return;
  e.preventDefault();
  // PC 우클릭 = 사진 메뉴(맨 위 [선택]). 폰 꾹 누르기는 위의 길게 누르기(여러 장 고르기)가 맡는다. 휴지통 사진은 메뉴 없음.
  if (e.pointerType === 'touch' || hold || tab === 'trash' || !globalThis.matchMedia?.(WIDE_QUERY)?.matches) return;
  window.KPTUContextMenu?.pinAt?.(b, e.clientX, e.clientY);
  photoMenu.open(b);
});

// ---- 원드라이브 아이콘·설정 창(공용 부품, 이 화면 안에서) ----
function paintOd() {
  odHost.innerHTML = settings.html();
  odHost.querySelectorAll('button').forEach(b => { b.disabled = settings.busy; });
  const modalNote = odHost.querySelector('[data-od-modal-note]');
  if (modalNote) modalNote.textContent = odMessage; else if (odMessage) note(odMessage);
}
function afterOdChange() { resetList(); trash = null; calData.clear(); syncAt = 0; tree = null; at = null; fFor = null; fItems = []; aFor = null; ensureOd(true).then(() => { render(); startSync(run); }); }
const settings = createOdSettings({rt, layerName:'photos-od', back:'photos', od:() => od, refresh:force => ensureOd(force), paint:paintOd,
  message:text => { odMessage = text; }, fault:() => { odFault = true; paintSources(); }, reload:afterOdChange});
const linkMenu = createOdLinkMenu({id:'photosOdMenu', historyKey:'kptuPhotosOdMenu', label:'원드라이브',
  model:() => ({od, fault:odFault, message:odFault ? (failed || odMessage) : '', show:viewPrefs.get('diary_onedrive') !== false}), onAction:linkAct});
function linkAct(act) {
  if (act === 'connect' || act === 'reconnect') return settings.connect();
  if (act === 'retry') { odFault = false; return ensureOd(true).then(() => { resetList(); render(); }); }
  if (act === 'show') { viewPrefs.set('diary_onedrive', viewPrefs.get('diary_onedrive') === false, {rejectable:true}); return; }
  if (act === 'folder') return settings.run(settings.startBrowse);
  if (act === 'subfolders') return settings.open ? undefined : settings.run(settings.openTree);
  if (act === 'disconnect') return settings.disconnect();
}

// ---- 이름 넣기 줄(새 폴더·이름 바꾸기·새 앨범): 위쪽 둘째 줄 바로 아래 한 줄 = [입력칸(엷은 글자 = 무엇의 이름)][만들기|저장][×].
// S47-26(요청함 11/01 12:44): 카드·제목·안내 없이 한 줄. 열면 바로 커서·자판. Enter = 만들기(이름 바꾸기는 저장), ×·Esc·뒤로가기 = 닫기.
// 뒤로가기는 앱 공용 겹(KPTURouter.layer) 하나로 닫는다 — 열린 동안 겹 하나, 닫히면 그 겹을 푼다.
const nameForm = $('[data-photos-name]'), nameInput = $('[data-photos-name-input]'), nameOk = $('[data-photos-name-ok]');
let nameWait = null, nameLayer = null;
function askName(label, value = '') {
  nameDone(null);
  nameInput.placeholder = label; nameInput.setAttribute('aria-label', label);
  nameOk.textContent = value ? '저장' : '만들기';
  nameInput.value = value; nameForm.hidden = false;
  nameInput.focus();
  requestAnimationFrame(() => { nameInput.focus(); nameInput.select(); });
  nameLayer = window.KPTURouter?.layer?.open('photos-name', {close:() => { nameLayer = null; nameDone(null); return true; }}) || null;
  return new Promise(ok => { nameWait = ok; });
}
function nameDone(value) {
  const w = nameWait; nameWait = null; nameForm.hidden = true;
  if (nameLayer) { const l = nameLayer; nameLayer = null; l.close(); }
  if (w) w(value);
}
nameForm.addEventListener('submit', e => { e.preventDefault(); nameDone(nameInput.value); });
nameInput.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); nameDone(null); } });
const folderFail = (error, fallback) => notify(folderErrorText(error?.message) || `${fallback}: ${odErrorText(error)}`, {error:true});

// ---- [폴더] ----
function loadTree(force = false) {
  if (treeLoading) return treeLoading;
  if (tree && !force) return Promise.resolve(tree);
  const o = owner; // 사진 목록을 비우는 것(run)과 상관없다 — 폴더 나무는 작업공간이 같으면 쓴다
  treeLoading = freshRead(() => odFolderTree(rt)).then(t => { if (o === owner) { tree = t; treeFailed = ''; } return t; },
    error => { if (o === owner) treeFailed = odErrorText(error); return null; }).finally(() => { treeLoading = null; });
  return treeLoading;
}
// 그 폴더 바로 안 사진(서버 library folder_id, 120장씩). 다른 폴더로 가면 받던 쪽은 버린다(token).
let fToken = null;
function loadFolder(id) {
  if (fFor === id && (fLoading || fEnded)) return fLoading;
  if (fFor !== id) { fFor = id; fItems = []; fNext = null; fEnded = false; fFailed = ''; }
  // 옮기는 중인 사진이 있으면 다 들어간 뒤에 읽는다(freshRead). [사진] 목록을 비워도(run) 이 폴더 답은 그대로 쓴다 — 버리면 '받는 중'에서 멈춘다.
  const o = owner, token = {}, mine = () => o === owner && fToken === token && fFor === id;
  if (!fNext) moves.forgot.od(id);
  fToken = token;
  fLoading = (async () => {
    try {
      const page = await freshRead(() => odLibrary(rt, {folderId:id, cursor:fNext, limit:PAGE_SIZE, sort}));
      if (!mine()) return;
      fItems = appendItems(fItems, page.items.map(toItem)); fNext = page.next; fEnded = !page.next; fFailed = '';
    } catch (error) { if (mine()) fFailed = odErrorText(error); }
    finally { if (fToken === token) fLoading = null; }
    if (mine() && tab === 'folders' && at === id) paintFolderGrid();
  })();
  return fLoading;
}
// 보던 폴더 사진을 둔 채 뒤에서 다시 읽어 바꾼다(photo-moves.js — 못 옮긴 사진·다른 기기에서 먼저 바뀐 사진). 못 읽으면 보던 것 그대로.
async function rereadFolder() {
  const id = fFor, o = owner, token = fToken, want = fItems.length;
  if (id === null || fLoading) return;
  const got = await freshRead(() => odFolderPhotos(rt, id, want, sort)).catch(() => null);
  if (!got || o !== owner || fToken !== token || fFor !== id || fLoading) return;
  moves.forgot.od(id); fItems = got.list; fNext = got.cursor; fEnded = !got.cursor;
}
// PHOTO-폴더스위치(요청함 10/31 11:04, 시안 확정): 폴더 줄 [📁 이름 · (같은 이름이면 위치) | 장수 | 스위치]. 켜짐(색 칠함) = 그 폴더 사진이
// [사진]·[달력]·앨범·★ 어디에나 보임, 꺼짐(색 없음, 줄 흐림) = 어디에도 안 보임. 이름을 누르면 지금처럼 폴더 안으로. 상태는 서버(app_onedrive_folders.enabled).
// 스위치는 원드라이브 전체 보기(tree.whole, 서버 새 판)일 때만. 같은 이름 위치 이름은 renderFolders가 places에 둔다.
let places = new Map();
const placeHtml = id => (places.has(id) ? `<span class="photos-fx-place"> · ${esc(places.get(id))}</span>` : '');
const switchHtml = (id, name, on) => `<button type="button" role="switch" class="diary-od-switch photos-fx-sw" data-photos-fx-sw="${esc(id)}" aria-checked="${on ? 'true' : 'false'}" aria-label="${esc(name)} 사진에 보이기"></button>`;
// PHOTO-드라이브폴더통일(요청함 11/01 23:16): 원드라이브·구글 드라이브 폴더 줄은 이 함수 하나로 그린다(폴더 아이콘 펼침·장수·스위치·⋯).
// a = 줄 속성 이름 묶음(출처마다 누른 것을 알아보는 이름만 다름). 장수를 모르면 '—', 0이면 흐리게.
const OD_ATTR = {row:'folder', open:'fx-open', tog:'fx-tog', sw:'fx-sw', more:'fx-more'};
const GD_ATTR = {row:'gf', open:'gf-open', tog:'gf-tog', sw:'gf-sw', more:'gf-more'};
const countLabel = n => (Number.isInteger(n) ? `사진 ${n}장` : '사진 장수 모름');
// UI-폴더목록한모양(S69-90, 사용자 11/25 "모든 폴더 쓰는 ui를 통일 … 노트 사진 등 모두"): 사진 폴더 줄도 [파일]·노트·자료실과 같은 공용 줄(folder-tree-ui.mjs ftFolderRowHtml)
// — 줄 높이·글자·폴더 그림·⋯ 자리·개수 모양이 한 곳. 사진만의 칸('사진에 보이기' 스위치·자리 글자)은 after·nameTail로 붙인다. 옛 줄(.nx-row)은 없앴다.
// 맨 위 단계 모양(굵은 이름)은 PC 나무 맨 위 줄('카메라'·'구글 드라이브')과 그 바로 아래 한 단계(indent ≤ 1, 옛 .nx-top과 같음).
function folderRowHtml(r, {wide, a = OD_ATTR, cur = r.id === at && pAt === null && gdAt === null, sw = !!tree?.whole, more = true}) {
  const tog = wide && r.kids && !r.top, on = r.enabled !== false, now = cur && wide, x = k => `data-photos-${a[k]}`;
  // S51-25 FOLDER-PC나무: PC 나무는 세모 없이 폴더 아이콘이 접기·펼치기 단추(열린 그림 = 펼침). 이름을 누르면 지금처럼 그 폴더로.
  const icon = ftIconHtml({color: r.top ? null : folderLook.color(a === GD_ATTR ? 'gd' : 'od', r.id), open: wide ? !!(r.open && r.kids) : (r.open && r.kids) || now});
  return ftFolderRowHtml({name:r.name, nameTail:placeHtml(r.id), count:folderCountText(r.total), countLabel:countLabel(r.total), depth:r.indent, top:r.indent < 2,
    open:!!r.open, hasContent:tog, icon, current:now, tree:wide,
    toggle:wide ? {attrs:{[x('tog')]:r.id}, label:`${r.name} ${r.open ? '접기' : '펼치기'}`} : null,
    className:`photos-fx-row${sw && !on ? ' is-off' : ''}`, rowAttrs:{[x('row')]:r.id, ...(gdMaking(r.id) ? {inert:''} : {})}, mainAttrs:{[x('open')]:r.id},
    after:sw ? switchHtml(r.id, r.name, on).replace('data-photos-fx-sw=', `${x('sw')}=`) : '',
    more:more ? {attrs:{[x('more')]:r.id}, label:`${r.name} 폴더 메뉴`, className:'nx-more photos-fx-more', rightClick:true, touchPath:!(a === OD_ATTR && r.id === tree?.top?.id)} : null});
}
// S69-38 UI-탐색기나무누르기: PC(1200px~) 오른쪽 칸 — 들어간 원드라이브 폴더 바로 안 하위 폴더 줄(누르면 들어감, 왼쪽 나무가 따라 펼침·강조) 다음에 사진. 맨 위 폴더·하위 없음은 줄 없음.
function wideKidsHtml() {
  if (!tree || !at || at === tree.top?.id || pAt !== null || gdAt !== null) return '';
  const rows = photoSubfolders(tree, at).map(f => ({id:f.id, name:f.name, indent:0, count:f.count, total:f.total, enabled:f.enabled, kids:false, open:false, top:false}));
  return rows.length ? `<div class="photos-fx-list photos-fx-kids">${rows.map(r => folderRowHtml(r, {wide:false, cur:false})).join('')}</div>` : '';
}
const newFolderHtml = () => (od.canDelete ? '<button type="button" class="nx-new-folder photos-fx-new" data-photos-fx-new>+ 새 폴더</button>' : '');
// ---- [폴더] 폰 묶음(PHOTO-출처모든칩): 사진첩 폴더(relative_path) 목록과 그 폴더 사진. 보기 전용, 서버로 보내거나 기기에 저장하지 않음. ----
function loadPhoneFolders(force = false) {
  if (pFoldersLoading) return pFoldersLoading;
  if (pFolders !== null && !force) return Promise.resolve(pFolders);
  const r = run;
  // S48-31: 읽은 폴더 목록으로 아는 폴더와 맞춰 본다(새 폰 폴더는 끈 목록에 더해 스위치가 꺼진 채 그려진다).
  pFoldersLoading = phone.folders().then(async list => {
    if (Array.isArray(list)) { const s = await syncPhoneFolders(phone, {folders:list}); if (s.added.length && current(r)) { phoneOff = new Set(s.off); phoneOffChanged(); } }
    return list;
  }).then(list => { if (current(r)) { pFolders = list === null ? false : list; pFoldersFailed = ''; if (list) { const now = pNewList(), left = phoneNewPrune(now, list); if (left.length !== now.length) savePhoneNew(left); } } return pFolders; },
    error => { if (current(r)) pFoldersFailed = phoneErrorText(error); return null; }).finally(() => { pFoldersLoading = null; });
  return pFoldersLoading;
}
let pToken = null;
function loadPhoneFolder(id) {
  if (pFor === id && (pLoading || pEnded)) return pLoading;
  if (pFor !== id) { pFor = id; pItems = []; pNext = 0; pEnded = false; pFailed = ''; }
  const r = run, token = {};
  pToken = token;
  pLoading = (async () => {
    try {
      const page = await phone.page({sort, filter:'all', offset:pNext, limit:PAGE_SIZE, folder:id});
      if (!current(r) || pToken !== token) return;
      pNext = page.next ?? pNext; pEnded = page.next === null; pFailed = '';
      pItems = withKeptFolder(appendItems(pItems.filter(x => !x.kept), page.items), id);
    } catch (error) { if (current(r) && pToken === token) pFailed = phoneErrorText(error); }
    finally { if (pToken === token) pLoading = null; }
    if (current(r) && pToken === token && tab === 'folders' && pAt === id) paintPhoneFolderGrid();
  })();
  return pLoading;
}
// 만든 새 폰 폴더 경로(서버 화면 기억 phone_folders_new, 이번 접속에서 바꾼 값이 먼저). 바꾸기는 savePhoneNew 한 곳.
const pNewList = () => pNewMem ?? parsePhoneNew(viewPrefs.get('phone_folders_new'));
function savePhoneNew(list) {
  const value = phoneNewValue(list);
  if (value === false) return false;
  pNewMem = value || [];
  viewPrefs.set('phone_folders_new', value, {rejectable:true});
  return true;
}
// 폰 폴더 + 아직 사진을 옮겨 넣지 않은 새 폴더(장수 0, pending).
const phoneFolderList = () => [...(pFolders || []), ...phoneNewRows(pNewList()).filter(x => !(pFolders || []).some(f => f.id === x.id))];
// 새 폰 폴더 만들기 한 곳([폴더] '+ 새 폴더'·폴더 ⋯·'옮길 곳' 창 [새 폴더]): parent(폰 폴더 경로) 안에 name. 막히면 까닭 글로 Error를 던진다.
// 폰에는 사진을 옮겨 넣을 때 생긴다(안드로이드 사진첩은 빈 폴더를 모른다) — 그전까지는 서버 화면 기억에 둔 경로로 보인다.
function makePhoneFolder(parent, raw) {
  const name = cleanPhoneName(raw);
  if (!name) throw new Error('폴더 이름을 확인해 주세요(1~60자, / \\ 없이, 맨 앞 . 없이).');
  const base = isPhoneTarget(parent) ? parent : 'Pictures/', path = newPhonePath(base, name);
  if (!path) throw new Error('폴더 이름을 확인해 주세요(1~60자, / \\ 없이, 맨 앞 . 없이).');
  const low = path.toLowerCase(), have = [...phoneFolderList().map(f => f.id), ...phoneFolderTree(phoneFolderList()).folders.map(f => f.id)];
  if (have.some(id => typeof id === 'string' && id.toLowerCase() === low)) throw new Error('같은 이름 폴더가 있어요.');
  const list = pNewList();
  if (list.length >= PHONE_NEW_MAX) throw new Error(`사진을 넣지 않은 새 폴더는 ${PHONE_NEW_MAX}개까지예요. 먼저 사진을 옮겨 넣어 주세요.`);
  if (!savePhoneNew([...list, path])) throw new Error('폴더를 만들지 못했어요.');
  // 요청 4195: 만든 빈 폴더는 만든 곳(어느 창이든)과 상관없이 [폴더] 나무에서 바로 보이게 — 접혀 있던 위 폴더들을 연다.
  for (let up = phoneParent(path); up; up = phoneParent(up)) { const k = fxKey('p', up); fxOpen.add(k); fxGroupShut.delete(k); }
  return {id:path, name};
}
const phoneFolderOf = id => phoneFolderList().find(f => f.id === id) || null;
// 폰 나무 줄 하나(사진이 든 폴더 또는 경로에서 만든 묶음 줄 — PHOTO-폰폴더나무). ⋯ 메뉴·지우기·이름 바꾸기가 쓴다.
const phoneNodeOf = id => phoneFolderOf(id) || (typeof id === 'string' && id !== PHONE_TREE_TOP ? phoneFolderTree(phoneFolderList()).folders.find(f => f.id === id) || null : null);
// PHOTO-폴더스위치: 폰 폴더 줄도 원드라이브 줄과 같은 모양 [📁 이름 | 장수 | 스위치 | ⋯](스위치·⋯는 앱 0.4.1+).
const phoneSwHtml = f => switchHtml('ph:' + f.id, f.name, !phoneOff.has(f.id)).replace('data-photos-fx-sw=', 'data-photos-pf-sw=');
function phoneFolderRowHtml(f, {wide}) {
  const cur = wide && pAt === f.id, sw = phoneSw() && !f.pending, off = sw && phoneOff.has(f.id);
  const tail = placeHtml('ph:' + f.id) + (f.pending ? '<span class="photos-fx-place"> · 사진을 옮기면 생겨요</span>' : '');
  return ftFolderRowHtml({name:f.name, nameTail:tail, count:folderCountText(f.count), countLabel:countLabel(f.count), depth:0, hasContent:false,
    icon:ftIconHtml({open:cur}), current:cur, tree:wide, toggle:wide ? {attrs:{}} : null,
    className:`photos-fx-row${off ? ' is-off' : ''}`, rowAttrs:{'data-photos-pf':f.id}, mainAttrs:{'data-photos-pf-open':f.id},
    after:sw ? phoneSwHtml(f) : '',
    more:phoneOps() || wide ? {attrs:{'data-photos-pf-more':f.id}, label:`${f.name} 폴더 메뉴`, className:'nx-more photos-fx-more', rightClick:true, touchPath:true} : null});
}
const phoneNewHtml = () => (phoneOps() ? '<button type="button" class="nx-new-folder photos-fx-new" data-photos-pf-new>+ 새 폴더</button>' : '');
// 폰 묶음 줄들. 옛 앱(folders 읽기 없음)이면 비운다(폰 폴더 묶음만 안 보임).
function phoneGroupHtml({wide, head}) {
  if (pFolders === false) return '';
  const title = head ? `<p class="photos-fx-group" data-photos-fx-group="phone">${MARK_SVG.phone}폰</p>` : '';
  if (!pFolders) {
    if (pFoldersFailed && !pFoldersLoading) return title + failHtml({retry:'data-photos-pf-retry', reason:pFoldersFailed});
    const r = run; loadPhoneFolders().then(() => { if (current(r) && tab === 'folders') renderFolders(); });
    return title + waitHtml({rows:2, h:36});
  }
  const list = phoneFolderList();
  return title + (list.length ? list.map(f => phoneFolderRowHtml(f, {wide})).join('') : emptyHtml('폰 폴더 없음')) + phoneNewHtml();
}
// 위치 줄 '사진 › 폰 › Camera'. 앞 두 칸은 폴더 목록으로(data-photos-pf-at).
// UI-폴더목록한모양(S69-90): 넓은 화면 오른쪽 칸 주소 줄은 하나 — 위치 줄(사진 › … › 지금 폴더)이 '이름 · n장 · 스위치' 줄의 이름 자리에 들어간다
// (전에는 위치 줄 아래에 같은 이름이 한 번 더 보였다). 위치 줄 끝이 지금 폴더(.fp-here)가 아닐 때(맨 위 등)는 이름을 그대로 두고 위치 줄만 앞에.
// <nav>는 <p> 안에 들 수 없어 이 줄은 <div>로 바꿔 그린다(모양 규칙은 같은 .photos-fx-here).
const hereLineHtml = (path, head) => {
  const line = head.replace(/^<p /, '<div ').replace(/<\/p>$/, '</div>');
  return /class="fp-here"/.test(path) ? line.replace(/<b>[\s\S]*?<\/b>/, path) : line.replace(/^(<div class="photos-fx-here[^"]*">)/, `$1${path}`);
};
const phonePathHtml = f => `<nav class="fp-path photos-fx-path" aria-label="지금 위치">${fxBackBtn()}${folderPathHtml({rootLabel:'사진', trail:[{id:'phone', name:'폰'}, {id:f.id, name:f.name}], attr:'data-photos-pf-at', esc})}</nav>`;
const phoneHeadHtml = f => (phoneSw() && !f.pending
  ? `<p class="photos-fx-here has-sw"><span><b>${esc(f.name)}</b> · ${f.count}장 · 폰${phoneOff.has(f.id) ? ' · 사진에 안 보임' : ''}</span>${phoneSwHtml(f)}</p>`
  : `<p class="photos-fx-here"><b>${esc(f.name)}</b> · ${f.count}장 · 폰</p>`);
// FOLDER-순서·색 ③-2: 폴더 색·순서(서버 app_folder_prefs)는 [폴더] 보기를 그릴 때 20초에 한 번만 다시 읽고, 바뀐 것이 있으면 구독이 다시 그린다. 정한 순서는 photoSubfolders가 쓴다.
setFolderOrderLook((src, key) => folderLook.order(src, key));
let lookReadAt = 0;
const lookRefresh = () => { if (Date.now() - lookReadAt < 20000) return; lookReadAt = Date.now(); void folderLook.load(rt); };
folderLook.onChange(() => { if (tab === 'folders') renderFolders(); });
// ---- FOLDER-나무새기준 ③(S51-12): 폰 [폴더] 첫 화면 나무 ----
// 상자: 원드라이브(폴더 나무 + 맨 위 폴더 사진 + 휴지통 줄) · 폰(사진첩 폴더) · 구글 드라이브(지금 줄 그대로, 누르면 그 폴더 화면).
// 폴더를 누르면 화면이 바뀌지 않고 그 자리에서 하위 폴더와 처음 FT_PREVIEW장(작은 그림 한 줄)까지 펼침. 'n장 더 보기' = 그 폴더만(격자),
// [‹]·뒤로 키 = 펼친 자리 그대로 나무. 꺼 둔 폴더는 흐리게, 줄마다 켜고 끄는 스위치(카드와 같은 하나, 요청 4223번 — ⋯ 안 켜기·끄기도 그대로). 색을 정한 폴더는 그림 색.
const fxKey = (kind, id) => `${kind}:${id}`;
// 폰 나무 줄 열쇠(fxKey)의 펼쳐 보일 것 [하위 폴더 수, 그 폴더 사진 장수]: 원드라이브는 읽어 둔 나무, 폰 저장소 폴더는 하위 폴더가 없다(0). 모르면 null(펼치기).
// 펼친 줄의 사진 한 줄(fxStripHtml)은 장수가 0이 아닐 때만 보이므로 장수를 모르면(null) 있다고 본다(hasContent와 같은 규칙).
const fxCount = n => (Number.isInteger(n) ? String(n) : null);
// PHOTO-폴더장수합계(요청 4223번): 폴더 줄·카드의 장수 = 그 폴더 + 하위 폴더 전체 장수(total — 원드라이브는 서버 folders-tree, 폰은 phoneFolderTree가 경로로 셈).
// PC 왼쪽 나무(folderRowHtml)가 이미 total을 보이므로 같은 규칙 한 곳. 합계를 모르면 그 폴더 장수(count). 펼친 '처음 몇 장'·빈 폴더 판단은 그대로 그 폴더 장수.
const fxShownCount = f => (Number.isInteger(f.total) ? f.total : f.count);
// quiet(FOLD-넓은화면 C): 카드 표지만 채우려고 읽은 것 — 그 폴더를 펼치지 않았으면 다시 그리지 않고 표지 칸만 채운다(fxCoverPaint).
function fxInlineLoad(key, {quiet = false} = {}) {
  const have = fxInline.get(key);
  if (have && have.state !== 'fail') return have.done || Promise.resolve();
  const [kind, ...rest] = key.split(':'), id = rest.join(':'), who = owner, entry = {items: [], state: 'wait'};
  fxInline.set(key, entry);
  entry.done = (async () => {
    try {
      if (kind === 'p') { const page = await phone.page({sort, filter:'all', offset:0, limit:FT_PREVIEW, folder:id}); entry.items = page.items || []; }
      else { const page = await odLibrary(rt, {folderId:id, cursor:null, limit:FT_PREVIEW, sort}); entry.items = page.items.map(toItem); }
      entry.state = 'done';
    } catch (error) { entry.state = 'fail'; entry.why = kind === 'p' ? phoneErrorText(error) : odErrorText(error); }
    // 사람이 바뀌었거나 이 읽기가 버려졌으면(기억에서 지워짐) 그리지 않는다. 같은 사람의 같은 화면이면, 읽는 사이 목록을 다시 읽었어도(스위치 켜기처럼 run이 바뀜) 그린다.
    // 원인(S57-21): 앞 판은 run이 바뀌면 건너뛰어서, 표지 읽기가 스위치 저장보다 늦게 끝나면 읽은 것이 기억(fxInline)에는 있는데 표지·처음 몇 장 칸이 다음에 그릴 때까지 빈 채로 남았다.
    if (who !== owner || owner !== ownerScope(rt) || fxInline.get(key) !== entry || tab !== 'folders' || !fxTreeShown()) return;
    if (quiet && !fxOpen.has(key)) fxCoverPaint(key); else renderFolders();
  })();
  return entry.done;
}
// ---- FOLD-넓은화면 C(S57-21): 폴드 펼침 [폴더] 첫 화면 = 표지 그림 카드 4칸 ----
// 카드 한 장 = 공용 폴더 줄(ftFolderRowHtml) 그대로 + 표지 칸(lead) + 카드 안 스위치. 줄과 같은 이름표(data-…)라 누르기(그 자리 펼치기·접기)·⋯·두 손가락
// (그 폴더만)·키보드가 폰 나무와 같은 길이다(UI-폴더누르기한규칙 그대로). 펼친 폴더의 하위 폴더·처음 몇 장·'n장 더 보기'는 카드 줄 아래 화면 폭 전체 줄.
// 표지 = 그 폴더 처음 사진(펼쳤을 때 쓰는 '처음 몇 장'과 같은 읽기·같은 기억 fxInline). 한 번에 3개씩만 읽고, 읽은 뒤에는 그 카드의 표지 칸만 채운다.
// 꺼 둔 폴더(흐리게)·빈 폴더는 읽지 않는다(회색 칸). 기기 저장 없음.
const coverHtml = (key, load) => `<span class="photos-fx-cover" data-photos-cover="${esc(key)}"${load ? ' data-photos-cover-load="1"' : ''} aria-hidden="true"></span>`;
// 사진이 직접 없는 카드(묶음·하위만 있는 폴더)의 표지 = 그 아래 첫 사진 있는 폴더의 처음 사진(같은 읽기·같은 기억). 그런 폴더도 없으면 회색 칸.
function cardCoverHtml(kind, t, f, ok) {
  const key = fxKey(kind, f.id);
  if (!f.group && f.count !== 0) return coverHtml(key, ok(f)); // 장수를 모르는 폴더(null)도 지금처럼 직접 읽는다
  const sub = firstCoverFolder(t, f.id, ok);
  return sub ? coverHtml(fxKey(kind, sub.id), true) : coverHtml(key, false);
}
// 펼친 카드의 안(하위 폴더·처음 몇 장·'n장 더 보기')은 그 카드에 붙은 한 판(PHOTO-폰폴더나무 검증 1129, 원드라이브·폰 공통).
// 카드 줄 아래 폭 전체 판이 그 카드 칸을 가리키는 꼭지(fx-col-n)와 같은 테두리로 묶인다. 줄은 그대로 상자 바로 아래 형제라 누르기·⋯·키보드 길은 같다.
// rows: 문자열(카드·판 밖 줄) 또는 {h, g, col}(g = 카드 번호, col = 카드 칸 0~3).
function fxCardJoin(rows) {
  return rows.map((r, i) => {
    if (typeof r === 'string') return r;
    const prev = rows[i - 1], next = rows[i + 1];
    const first = !(prev && typeof prev !== 'string' && prev.g === r.g), last = !(next && typeof next !== 'string' && next.g === r.g);
    const cls = `photos-fx-kid fx-col-${r.col}${first ? ' fx-kid-first' : ''}${last ? ' fx-kid-last' : ''}`;
    return /^<\w+[^>]*?\sclass="/.test(r.h) ? r.h.replace(/^(<\w+[^>]*?\sclass=")/, `$1${cls} `) : r.h.replace(/^<(\w+)/, `<$1 class="${cls}"`);
  }).join('');
}
const cardWithSwitch = (row, sw) => (sw ? row.replace(/<\/div>$/, `${sw}</div>`) : row);
// 마지막 칸 [+ 새 폴더]: 점선 칸(.photos-fx-newcard)은 틀이고, 그 안 단추는 줄 목록과 같은 단추 그대로다(단추 모양을 화면마다 따로 정하지 않음, UI-버튼6가지).
const newCardHtml = html => (cardWide() && html ? `<div class="photos-fx-newcard">${html}</div>` : html);
const coverWait = [];
let coverBusy = 0;
function fxCoverPaint(key) {
  const slot = body.querySelector(`[data-photos-cover="${CSS.escape(key)}"]`), item = fxInline.get(key)?.items?.[0];
  if (!slot || slot.firstChild || !item) return;
  slot.append(photoEl(item, 'small', {label:''}));
}
function fxCoverPump() {
  while (coverBusy < 3 && coverWait.length) {
    const key = coverWait.shift();
    if (fxInline.has(key)) { fxCoverPaint(key); continue; }
    coverBusy++;
    fxInlineLoad(key, {quiet:true}).finally(() => { coverBusy--; fxCoverPump(); });
  }
}
function fxFillCovers() {
  coverWait.length = 0;
  for (const slot of body.querySelectorAll('[data-photos-cover]')) {
    const key = slot.dataset.photosCover, e = fxInline.get(key);
    if (e?.state === 'done') fxCoverPaint(key);
    else if (!e && slot.dataset.photosCoverLoad === '1') coverWait.push(key);
  }
  fxCoverPump();
}
// 그 폴더 사진 줄(작은 그림 FT_PREVIEW장) + 넘치면 'n장 더 보기'(그 폴더만으로).
function fxStripHtml(key, depth, total) {
  const e = fxInline.get(key);
  if (!e) fxInlineLoad(key);
  // 읽는 중에는 회색 칸 하나(끝이 있다: 폰 25초·원드라이브 15초), 사진이 없으면 그림 줄을 두지 않는다(폴더 줄의 장수가 이미 말함).
  // 못 읽었으면 끝없는 회색 칸 대신 실패 글 + [다시](LOAD-끝있는불러오기: 사진 폴더 안 처음 몇 장).
  const inner = !e || e.state === 'wait' ? '<span class="photos-fx-strip-wait" aria-hidden="true"></span>' : e.state === 'fail' ? failHtml({retry:'data-photos-fx-inline-retry', reason:e.why || ''}) : '';
  const strip = `<div class="ft-row ft-item photos-fx-strip" style="--ft-depth:${depth}" data-ft-parent="${esc(key)}" data-photos-strip="${esc(key)}">${inner}</div>`;
  const shown = e?.items?.length || 0, rest = Number.isInteger(total) ? total - shown : 0;
  return (e && e.state === 'done' && !shown ? '' : strip) + (rest > 0 ? ftMoreRowHtml({rest, depth, attrs:{'data-photos-fx-focus':key, 'data-ft-parent':key}}).replace('개 더 보기', '장 더 보기') : '');
}
// 상자 안을 그린 뒤 작은 그림을 채운다(photoEl은 그림 요소라 문자열로 못 그림). 누르면 그 묶음으로 크게 보기.
function fxFillStrips() {
  for (const box of body.querySelectorAll('[data-photos-strip]')) {
    const e = fxInline.get(box.dataset.photosStrip);
    if (!e || e.state !== 'done' || !e.items.length) continue;
    e.items.slice(0, FT_PREVIEW).forEach((item, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'photos-fx-thumb'; b.dataset.photosInline = String(i); b.dataset.photosInlineOf = box.dataset.photosStrip;
      b.setAttribute('aria-label', `${item.video ? '동영상' : '사진'} ${i + 1} 크게 보기`);
      b.append(photoEl(item, 'small', {label:''}));
      box.append(b);
    });
  }
}
function fxOdRowsHtml() {
  const rows = [], whole = !!tree?.whole, cards = cardWide();
  let grp = null, nCard = 0;
  const out = {push:h => rows.push(grp ? {h, ...grp} : h)};
  walkFolderTree(tree, tree.top.id, (f, depth, kids) => {
    const key = fxKey('o', f.id), open = fxOpen.has(key);
    if (depth === 0) grp = null;
    // FOLD-넓은화면 C: 맨 위 단계 폴더는 카드(표지 칸 + 카드 안 스위치). PHOTO-하위줄스위치(요청 4223번): 카드 아래 하위 폴더 줄·접은 폰 줄도
    // 같은 스위치 하나(switchHtml)를 줄 오른쪽에 둔다 — 꺼 둔 폴더는 흐리게(공용 ft-off), 상태는 스위치가 보여 '끔' 글자는 없다.
    const card = cards && depth === 0, isOff = whole && f.enabled === false, sw = whole ? switchHtml(f.id, f.name, !isOff) : '';
    // UI-폴더이름펼치기(사용자 11/24 18:09): 빈 폴더도 그 자리에서 펼친다 — 펼친 표시 + 안에 '빈 폴더' 한 줄(들어가지 않음).
    const empty = !kids && f.count === 0, n = fxShownCount(f);
    const row = ftFolderRowHtml({name:f.name, count:fxCount(n), countLabel:Number.isInteger(n) ? `사진 ${n}장` : '', depth, open, hasContent:kids || f.count !== 0 || open,
      color:folderLook.color('od', f.id), off:isOff, rowAttrs:{'data-photos-folder':f.id, 'data-ft-key':key}, mainAttrs:{'data-photos-ftog':key},
      className:card ? `photos-fx-card${whole ? ' has-sw' : ''}` : '', lead:card ? cardCoverHtml('o', tree, f, x => !(whole && x.enabled === false)) : '', after:card ? '' : sw,
      more:{attrs:{'data-photos-fx-more':f.id}, label:`${f.name} 폴더 메뉴`, className:'nx-more', rightClick:!card, touchPath:true}}); // PCM5: 줄 ⋯만 없앰 — 카드(폴드 맨 위 단계 표지 카드) ⋯는 그대로(C11 범위: 카드 ⋯ 제외)
    out.push(card ? cardWithSwitch(row, sw) : row);
    if (card) { if (open) grp = {g:nCard, col:nCard % 4}; nCard++; }
    if (open && empty) { out.push(ftEmptyRowHtml({depth:depth + 1, attrs:{'data-ft-parent':key}})); return false; }
    return open && (() => out.push(fxStripHtml(key, depth + 1, f.count)));
  });
  return fxCardJoin(rows);
}
// PHOTO-폰폴더나무(2026-11-29 사용자 "트리 모양 ㄱ"): 폰 폴더도 경로(relative_path)로 만든 나무를 원드라이브와 같은 걷기(walkFolderTree)·같은 줄로 그린다.
// 사진이 직접 없는 중간 폴더(예: DCIM)는 경로에서 만든 묶음 줄 — 장수는 하위 합계(요청 4223번), 펼치면 하위 폴더만(처음 몇 장 줄 없음), 스위치 없음. 옛 앱(경로 없는 id)은 한 층 그대로.
function fxPhoneRowsHtml() {
  if (pFolders === false) return '';
  if (!pFolders) {
    if (pFoldersFailed && !pFoldersLoading) return failHtml({retry:'data-photos-pf-retry', reason:pFoldersFailed});
    const r = run; loadPhoneFolders().then(() => { if (current(r) && tab === 'folders') renderFolders(); });
    return waitHtml({rows:2, h:36});
  }
  const list = phoneFolderList(), sw = phoneSw(), cards = cardWide(), rows = [], ptree = phoneFolderTree(list);
  let grp = null, nCard = 0;
  const out = {push:h => rows.push(grp ? {h, ...grp} : h)};
  if (!list.length) return emptyHtml('폰 폴더 없음');
  walkFolderTree(ptree, PHONE_TREE_TOP, (f, depth, kids) => {
    const key = fxKey('p', f.id), open = f.group ? !fxGroupShut.has(key) : fxOpen.has(key), card = cards && depth === 0;
    if (depth === 0) grp = null; // ⋯ 첫 줄 [이 폴더로 들어가기] — 폴더 이름 누르기는 펼치기·접기만(UI-폴더이름펼치기)
    const canSw = sw && !f.pending && !f.group, isOff = canSw && phoneOff.has(f.id), swh = canSw ? phoneSwHtml(f) : '', n = fxShownCount(f);
    const row = ftFolderRowHtml({name:f.name, count:fxCount(n), countLabel:Number.isInteger(n) ? `사진 ${n}장` : '', depth, open, hasContent:kids || f.count !== 0 || open,
      off:isOff, rowAttrs:{'data-photos-pf':f.id, 'data-ft-key':key, ...(f.group ? {'data-photos-pf-group':'1'} : {})}, mainAttrs:{'data-photos-ftog':key},
      className:card ? `photos-fx-card${canSw ? ' has-sw' : ''}` : '', lead:card ? cardCoverHtml('p', ptree, f, x => !x.pending && !(sw && phoneOff.has(x.id))) : '', after:card ? '' : swh,
      more:{attrs:{'data-photos-pf-more':f.id}, label:`${f.name} 폴더 메뉴`, className:'nx-more', rightClick:!card, touchPath:true}}); // PCM5: 줄 ⋯만 없앰 — 카드(폴드 맨 위 단계 표지 카드) ⋯는 그대로(C11 범위: 카드 ⋯ 제외)
    out.push(card ? cardWithSwitch(row, swh) : row);
    if (card) { if (open) grp = {g:nCard, col:nCard % 4}; nCard++; }
    if (!open) return false;
    if (!kids && !f.group && f.count === 0) { out.push(ftEmptyRowHtml({depth:depth + 1, attrs:{'data-ft-parent':key}})); return false; }
    return f.group ? true : () => out.push(fxStripHtml(key, depth + 1, f.count));
  });
  return fxCardJoin(rows) + newCardHtml(phoneNewHtml());
}
const fxBox = (src, head, body, tail = '') => ftBoxHtml({head, body, tail, collapsible:true, open:!boxShut('photos', src), toggleAttrs:{'data-photos-fxbox':src}, attrs:{'data-photos-box':src}, label:head.replace(/<[^>]+>/g, '')});
function fxBoxesHtml(u) {
  let html = '';
  if (u.onedrive && tree) {
    const topKey = fxKey('o', tree.top.id);
    // 카드 4칸(폴드 펼침)은 [+ 새 폴더]가 카드 줄 마지막 칸이라 맨 위 폴더 사진 줄보다 앞에 둔다(읽는 순서 = 보이는 순서).
    const body = (cardWide() ? fxOdRowsHtml() + newCardHtml(newFolderHtml()) + fxStripHtml(topKey, 0, tree.top.count) : fxOdRowsHtml() + fxStripHtml(topKey, 0, tree.top.count) + newFolderHtml()) + ftTrashRowHtml({attrs:{'data-photos-tab':'trash'}, emptyKey:'photos'});
    html += fxBox('onedrive', `${MARK_SVG.onedrive}<span>원드라이브</span>`, body);
  }
  if (u.phone) html += fxBox('phone', `${MARK_SVG.phone}<span>폰</span>`, fxPhoneRowsHtml());
  // 구글 드라이브는 지금 줄 그대로(누르면 그 폴더 화면). 상자 머리 오른쪽에 전체 장수.
  if (u.gdrive && gdOn()) { const n = gd.problem ? null : gdTotal(); html += fxBox('gdrive', `${MARK_SVG.gdrive}<span>구글 드라이브</span>`, gdGroupHtml({wide:false, head:false}), n === null ? '' : `<span class="ft-box-tail" aria-label="사진 ${n}장">${n}</span>`); }
  return html;
}
// 지금 폰 첫 화면 나무가 보이는가.
const fxTreeShown = () => !treeWide() && pAt === null && gdAt === null && !fxTopFocus && (!tree || at === tree.top.id);
// 'n장 더 보기'·⋯ → 그 폴더만(지금의 폴더 화면 = 격자). 돌아올 자리를 기억해 두고, 뒤로 키·[‹]는 한 단계 위가 아니라 나무로.
function fxFocus(key) {
  if (!fxTreeShown() || !key) return;
  const [kind, ...rest] = key.split(':'), id = rest.join(':');
  fxBack = {y:window.scrollY, key}; fxWalk = [key];
  fxOpen.add(key);
  if (kind === 'p') { goPhoneFolder(id); return; }
  if (!tree || !photoFolderById(tree, id)) { fxBack = null; return; }
  if (id === tree.top.id) { select.stop(); fxTopFocus = true; renderFolders(); window.scrollTo?.(0, 0); return; }
  goFolder(id);
}
// [‹]·뒤로 키·화면 왼쪽 끝 밀기 = 한 곳: 내려온 길이면 한 단계 위, 들어온 폴더면 펼친 자리 그대로 나무. (두 손가락으로는 돌아가지 않는다, S69-99)
function fxUp() {
  const {to} = walkUp(fxWalk);
  if (!to) { fxToTree(); return; }
  const i = to.indexOf(':'), kind = to.slice(0, i), id = to.slice(i + 1);
  if (kind === 'g') { goGdFolder(id); return; }
  if (tree && id === tree.top.id) { select.stop(); fxWalk = walkTo(fxWalk, to); at = id; pAt = null; gdAt = null; fxTopFocus = true; renderFolders(); window.scrollTo?.(0, 0); return; }
  goFolder(id);
}
function fxToTree() {
  const back = fxBack; fxBack = null; fxWalk = [];
  select.stop(); pAt = null; gdAt = null; fxTopFocus = false; if (tree) at = tree.top.id;
  renderFolders();
  if (back) requestAnimationFrame(() => { settleGestureAreas(); window.scrollTo({top:back.y, behavior:'instant'}); headReveal.rebase(); body.querySelector(`[data-ft-key="${CSS.escape(back.key)}"] .ft-main`)?.focus({preventScroll:true}); });
}
const fxBackBtn = () => (treeWide() ? '' : '<button type="button" class="icon-btn fp-up" data-photos-fx-back aria-label="폴더 나무로">‹</button>');
// S51-24 FOLDER-그폴더만같은모양(시안 folder-focus-continuity.html ②): 폰·폴드 '그 폴더만' = 나무와 같은 둥근 상자(공용 folder-tree.css ft-focus).
// 상자 맨 위 작은 회색 위치 줄(위 단계만 — [‹]·'사진' = 펼친 자리 그대로 나무), 머리 = 열린 폴더 그림 + 그 폴더 줄(굵은 이름 · 장수 · 보이기 스위치), 안 = 하위 폴더·사진 격자.
// steps: [{attr, id, name}] 위 단계(맨 앞 '사진'은 함수가 넣는다). head: 그 폴더 줄(photos-fx-here) HTML.
const FX_ROOT = {attr:'data-photos-fx-back', id:'', name:'사진'};
function fxFocusBox({steps = [], head, body}) {
  // FILES-폰폴더위로 ②: [‹]는 그 폴더 줄(이름) 맨 앞. 위치 줄 맨 앞 '사진'은 그대로 나무로.
  const anc = `<nav class="ft-focus-anc photos-fx-path" aria-label="지금 위치">`
    + [FX_ROOT, ...steps].map(x => `<button type="button" class="ft-btn ft-focus-step" ${x.attr}="${esc(x.id)}">${esc(x.name)}</button><span class="ft-focus-sep" aria-hidden="true">›</span>`).join('') + '</nav>';
  const top = head.replace(/^<p class="photos-fx-here([^"]*)">/, (m, more) => `<p class="ft-focus-head photos-fx-here${more}">${ftFocusBackHtml({'data-photos-fx-up': ''}, walkUpLabel(fxWalk))}${ftIconHtml({open:true})}`);
  return `<section class="ft-box ft-focus photos-fx-focus">${anc}${top}<div class="ft-box-body">${body}</div></section>`;
}
const phoneFocusHtml = (f, rest) => fxFocusBox({steps:[{attr:'data-photos-pf-at', id:'phone', name:'폰'}], head:phoneHeadHtml(f), body:rest});
// UI-폴더펼치면위로(S61-7): 폴더 화면은 통째로 다시 그린다 — PC 나무를 내려 둔 자리는 공용 부품(ftKeepPlace)이 지킨다.
function renderFolders() { const out = keepPhotoMenus(() => ftKeepPlace(body, () => renderFoldersNow())); paintFolderPick(); return out; }
function renderFoldersNow() {
  io?.disconnect();
  const g = listGate();
  if (g) { body.innerHTML = g; return; }
  lookRefresh();
  const u = useSrc(), wide = treeWide();
  if (!u.gdrive) { gdAt = null; }
  if (gdAt !== null && !wide) { renderGdFolder(); return; }
  // 가진 나무로 바로 그리고 뒤에서 다시 받는다 — 받은 뒤 다시 그림(바뀐 폴더만 달라짐). 실패하면 나무 그대로 + 한 줄 안내.
  if (tree && treeStale && !treeLoading) { treeStale = false; treeFailed = ''; const r = run; loadTree(true).then(() => { if (current(r) && tab === 'folders') renderFolders(); }); }
  const top = srcNotes() + (tree && treeLoading ? `<div class="photos-fx-wait">${barHtml()}</div>` : '')
    + (tree && treeFailed && !treeLoading ? `<p class="photos-muted photos-stale" role="status" data-photos-stale>새로 불러오지 못해 전에 본 목록을 보여요 <button type="button" class="mini" data-photos-fx-retry>다시</button></p>` : '');
  places = folderPlaceLabels([...(u.onedrive && tree ? [tree.top, ...tree.folders] : []), ...(u.phone && pFolders ? pFolders.map(f => ({...f, id:'ph:' + f.id, path:f.id})) : [])],
    f => (f.path ? phoneFolderPlace(f.path) : odFolderPlace(tree, f)));
  if (u.phone && pAt !== null && pFolders && !phoneFolderOf(pAt)) pAt = null;
  if (!u.phone) pAt = null;
  // 원드라이브가 꺼졌거나 못 읽으면 폰 묶음만.
  if (!u.onedrive) {
    if (u.phone && wide && pAt === null && gdAt === null && pFolders && pFolders.length) pAt = pFolders[0].id;
    // PC에 구글 드라이브만 있으면 맨 위('구글 드라이브')를 고른 채로 연다(오른쪽 칸이 비지 않게).
    if (u.gdrive && wide && pAt === null && gdAt === null && !u.phone && !gd.problem) gdAt = GDRIVE_TOP;
    const f = u.phone && pAt !== null && gdAt === null ? phoneFolderOf(pAt) : null;
    const gdPane = wide && gdAt !== null;
    // 폰·구글 드라이브 묶음(둘 다 켜졌으면 묶음 이름을 붙인다).
    const groups = (u.phone ? phoneGroupHtml({wide, head:u.gdrive}) : '') + gdGroupHtml({wide, head:u.phone});
    if (wide) body.innerHTML = `${top}<div class="photos-fx is-wide"><div class="nx-tree photos-fx-tree" data-photos-fx-tree role="tree" aria-label="${u.phone && !u.gdrive ? '폰 폴더' : '사진 폴더'}">${groups}</div><div class="photos-fx-pane"${gdPane ? ' data-photos-gd-folder' : ''}>${gdPane ? gdPaneHtml({wide}) : f ? `${hereLineHtml(phonePathHtml(f), phoneHeadHtml(f))}<div data-photos-fx-grid></div><p class="photos-muted photos-foot" data-photos-fx-foot></p>` : ''}</div></div>`;
    else body.innerHTML = f ? `<div class="photos-fx">${phoneFocusHtml(f, '<div data-photos-fx-grid></div><p class="photos-muted photos-foot" data-photos-fx-foot></p>')}</div>`
      : `${top}<div class="photos-fx photos-fx-boxes${cardWide() ? ' is-cards' : ''}">${fxBoxesHtml(u)}</div>`;
    if (!wide && !f) { fxFillStrips(); fxFillCovers(); }
    if (wide) { followPane(body.querySelector('[data-photos-fx-tree]'), {top:FX_TREE_TOP, reset:false}); fxSplit(); }
    syncFolderLayer();
    if (gdPane) paintGdFolderGrid(); else if (f) paintPhoneFolderGrid();
    return;
  }
  if (!tree) {
    treeStale = false;
    if (treeFailed && !treeLoading) { body.innerHTML = `<p class="photos-muted">폴더를 읽지 못했어요: ${esc(treeFailed)} <button type="button" class="mini" data-photos-fx-retry>다시</button></p>`; return; }
    body.innerHTML = waitHtml({rows:4, h:40});
    const r = run; loadTree().then(() => { if (current(r) && tab === 'folders') renderFolders(); });
    return;
  }
  if (!at || !photoFolderById(tree, at)) at = tree.top.id;
  const here = photoFolderById(tree, at), both = u.phone, many = u.phone || u.gdrive;
  const pf = both && pAt !== null ? phoneFolderOf(pAt) : null, gdPane = wide && gdAt !== null;
  const odHead = (many ? `<p class="photos-fx-group" data-photos-fx-group="onedrive">${MARK_SVG.onedrive}원드라이브</p>` : '');
  const path = `<nav class="fp-path photos-fx-path" aria-label="지금 위치">${fxBackBtn()}${folderPathHtml({rootLabel:'사진', trail:photoFolderTrail(tree, at), attr:'data-photos-fx-at', esc})}</nav>`;
  const head = `<p class="photos-fx-here${tree.whole ? ' has-sw' : ''}"><span><b>${esc(here.name)}</b>${placeHtml(here.id)} · ${here.count}장${here.enabled === false ? ' · 사진에 안 보임' : ''}</span>${tree.whole ? switchHtml(here.id, here.name, here.enabled !== false) : ''}</p>`;
  const grid = '<div data-photos-fx-grid></div><p class="photos-muted photos-foot" data-photos-fx-foot></p>';
  if (wide) {
    const rows = photoFolderRows(tree, id => openSet.has(id));
    body.innerHTML = `${top}<div class="photos-fx is-wide"><div class="nx-tree photos-fx-tree" data-photos-fx-tree role="tree" aria-label="${many ? '사진 폴더' : '원드라이브 폴더'}">${odHead}${rows.map(r => folderRowHtml(r, {wide})).join('')}${newFolderHtml()}${both ? phoneGroupHtml({wide, head:true}) : ''}${gdGroupHtml({wide, head:true})}</div><div class="photos-fx-pane"${gdPane ? ' data-photos-gd-folder' : ''}>${gdPane ? gdPaneHtml({wide}) : (pf ? hereLineHtml(phonePathHtml(pf), phoneHeadHtml(pf)) : hereLineHtml(path, head) + wideKidsHtml()) + grid}</div></div>`;
  } else if (pf) {
    body.innerHTML = `<div class="photos-fx">${phoneFocusHtml(pf, grid)}</div>`;
  } else if (at === tree.top.id && !fxTopFocus) {
    // FOLDER-나무새기준 ③: 폰 첫 화면 = 원드라이브·폰·구글 드라이브 상자 나무(그 자리 펼치기, 폴더 안 처음 몇 장).
    body.innerHTML = `${top}<div class="photos-fx photos-fx-boxes${cardWide() ? ' is-cards' : ''}">${fxBoxesHtml(u)}</div>`;
    fxFillStrips(); fxFillCovers();
    syncFolderLayer();
    return;
  } else {
    const kids = photoSubfolders(tree, at).map(f => ({id:f.id, name:f.name, indent:0, count:f.count, total:f.total, enabled:f.enabled, kids:false, open:false, top:false}));
    // 두 출처면 맨 위 폴더에서만 '폰' 묶음을 원드라이브 하위 폴더 아래에 보인다.
    const phoneRows = many && at === tree.top.id ? `<div class="photos-fx-list">${both ? phoneGroupHtml({wide, head:true}) : ''}${gdGroupHtml({wide, head:true})}</div>` : '';
    const inner = `<div class="photos-fx-list">${kids.map(r => folderRowHtml(r, {wide})).join('')}${newFolderHtml()}</div>${phoneRows}`;
    // 폰·폴드에서 여기는 늘 '그 폴더만'(맨 위 폴더 첫 화면은 위 상자 나무).
    body.innerHTML = `${top}<div class="photos-fx">${fxFocusBox({steps:photoFolderTrail(tree, at).slice(0, -1).map(x => ({attr:'data-photos-fx-at', id:x.id, name:x.name})), head, body:inner + grid})}</div>`;
  }
  if (wide) { followPane(body.querySelector('[data-photos-fx-tree]'), {top:FX_TREE_TOP, reset:false}); fxSplit(); } // UI-칸안스크롤하나로: 나무는 화면에 붙어 따라온다.
  syncFolderLayer();
  if (gdPane) { paintGdFolderGrid(); return; }
  if (pf) { paintPhoneFolderGrid(); return; }
  paintFolderGrid();
  if (fFor !== at || (!fEnded && !fItems.length && !fFailed)) loadFolder(at);
}
// UI-칸폭끌기전수(요청함 10/30 10:29): PC [폴더]의 폴더 나무 | 사진 사이 경계를 끌어 폭을 바꾼다(공용 split-resize.js, 기본 24:76·나무 최소 180px).
// 고른 폭은 서버(view_prefs.split_ratio.photos)에 기억한다. 다시 그릴 때마다 불러도 된다(새 칸이면 새 경계).
function fxSplit() {
  const box = body.querySelector('.photos-fx.is-wide'); if (!box) return;
  mountSplitResize({container:box, name:'photos', label:'폴더와 사진 칸 폭 조절', columns:[
    {el:() => box.querySelector(':scope>.photos-fx-tree'), varName:'--ds-split-list', minVar:'--ds-split-list-min', minFallback:180, share:24},
    {el:() => box.querySelector(':scope>.photos-fx-pane'), varName:'--ds-split-detail', minVar:'--ds-split-detail-min', minFallback:360, share:76}],
    active:() => treeWide() && tab === 'folders' && box.isConnected && !document.getElementById('photosView')?.classList.contains('hidden')});
}
// 폰 폴더 사진 격자(보기 전용: 끌어 옮기기 없음).
function paintPhoneFolderGrid() { return keepPhotoMenus(() => paintPhoneFolderGridNow()); }
function paintPhoneFolderGridNow() {
  const box = body.querySelector('[data-photos-fx-grid]'), foot = body.querySelector('[data-photos-fx-foot]');
  if (!box || pAt === null) return;
  if (pFor !== pAt) loadPhoneFolder(pAt);
  box.replaceChildren();
  const list = pFor === pAt ? pItems : [];
  let shown = 0;
  if (list.length) { const grid = newGrid(); list.forEach((item, i) => { if (photoHit(item)) { shown++; grid.append(cell(item, i)); } }); box.append(grid); }
  const mine = pFor === pAt;
  foot.innerHTML = gridFootHtml({failed:mine ? pFailed : '', retry:'data-photos-pf-again', loading:!mine || !!pLoading, ended:mine && pEnded, got:list.length, shown,
    nothing:'이 폴더에 사진이 없어요.', more:'data-photos-pf-find-more'});
  paintSize(); paintSelect();
  io?.disconnect();
  if (mine && !pEnded && !pFailed && !pLoading && !photoQ && 'IntersectionObserver' in window) {
    io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) loadPhoneFolder(pAt); }, {rootMargin:'600px 0px'});
    io.observe(foot);
  }
}
// NAV-PC뒤로직전2(사용자 결정 11/11 '직전 화면'): 넓은 화면(나무 | 사진)에서 사람이 고른 폴더 = 뒤로 한 칸(router pick, 한 주인).
// [폴더] 칩은 라우터 겹(photos-tab, picks:true) 하나이고 고른 폴더는 그 위에 한 칸씩: A → B → ‹ = A → ‹ = [사진]. › 도 같은 기록.
// 화면이 스스로 보여 준 첫 폴더는 한 칸이 아니다(첫 고름은 겹 칸에 적힌다). 주소 키 pf = 종류:id(o 원드라이브 · p 폰 · g 구글 드라이브).
const fxNow = () => gdAt !== null ? fxKey('g', gdAt) : pAt !== null ? fxKey('p', pAt) : at ? fxKey('o', at) : '';
function pickFolder(from) {
  const now = fxNow();
  if (!treeWide() || tab !== 'folders' || !now || now === from || !/^[A-Za-z0-9_.:-]{1,80}$/.test(now)) return;
  window.KPTURouter?.pick?.record?.('photos', {tab:'folders', pf:now});
}
// ‹ › over a picked folder shows it again; one no longer there shows the top folder (no error).
window.KPTURouter?.pick?.on?.('photos', ({pf = ''} = {}) => {
  if (!treeWide() || tab !== 'folders') return true;
  if (pf && pf === fxNow()) return true;
  const cut = pf.indexOf(':'), kind = cut > 0 ? pf.slice(0, cut) : '', id = cut > 0 ? pf.slice(cut + 1) : '';
  if (kind === 'g' && (id === GDRIVE_TOP || gdFolderInfo(id))) goGdFolder(id, {picked:false});
  else if (kind === 'p' && phoneFolderOf(id)) goPhoneFolder(id, {picked:false});
  else if (kind === 'o' && tree && photoFolderById(tree, id)) goFolder(id, {picked:false});
  else if (tree) goFolder(tree.top.id, {picked:false});
  return true;
});
function goPhoneFolder(id, {picked = true} = {}) {
  if (!phoneFolderOf(id)) return;
  const from = fxNow();
  select.stop(); pAt = id; gdAt = null;
  renderFolders();
  if (picked) pickFolder(from);
  window.scrollTo?.(0, 0);
}
function paintFolderGrid() { return keepPhotoMenus(() => paintFolderGridNow()); }
function paintFolderGridNow() {
  const box = body.querySelector('[data-photos-fx-grid]'), foot = body.querySelector('[data-photos-fx-foot]');
  if (!box) return;
  box.replaceChildren();
  const list = fFor === at ? fItems : [];
  let shown = 0;
  if (list.length) { const grid = newGrid(); list.forEach((item, i) => { if (!photoHit(item)) return; shown++; const c = cell(item, i); c.draggable = treeWide(); grid.append(c); }); box.append(grid); }
  const mine = fFor === at;
  foot.innerHTML = gridFootHtml({failed:mine ? fFailed : '', retry:'data-photos-fx-again', loading:!mine || !!fLoading, ended:mine && fEnded, got:list.length, shown,
    nothing:'이 폴더에 바로 든 사진이 없어요.', more:'data-photos-fx-find-more'});
  paintSize(); paintSelect();
  io?.disconnect();
  if (mine && !fEnded && !fFailed && !photoQ && 'IntersectionObserver' in window) {
    io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) loadFolder(at); }, {rootMargin:'600px 0px'});
    io.observe(foot);
  }
}
// 폰: 폴더 안으로 들어가면 겹 하나(뒤로가기 = 한 단계 위, 맨 위 폴더에 닿으면 겹을 닫음). PC는 나무가 있으므로 겹 없음.
function syncFolderLayer() {
  const deep = tab === 'folders' && !treeWide() && (gdAt !== null || pAt !== null || fxTopFocus || (tree && at && at !== tree.top.id));
  if (deep && !folderLayer) folderLayer = window.KPTURouter?.layer?.open('photos-folder', {close:() => {
    // FILES-폰폴더위로 ⑤: '그 폴더만'에서 한 단계씩 내려왔으면 [‹]와 같이 한 단계 위(겹은 그대로).
    if (walkUp(fxWalk).to) { fxUp(); return false; }
    // FOLDER-나무새기준 ④: 두 손가락('그 폴더만')·나무에서 고른 구글 드라이브 폴더면 뒤로 키 한 번에 펼친 자리 그대로 나무로.
    if (fxBack || fxTopFocus || (gdAt !== null && fxWalk.length)) { folderLayer = null; fxToTree(); return true; }
    // 구글 드라이브 폴더 안이면 한 단계 위(맨 위 묶음에 닿으면 겹을 닫음).
    if (gdAt !== null) { select.stop(); const up = gdParentOf(gdAt); gdAt = up && up !== GDRIVE_TOP ? up : null; if (gdAt !== null) { renderFolders(); return false; } folderLayer = null; renderFolders(); return true; }
    // 폰 폴더 안이면 한 번에 폴더 목록으로.
    if (pAt !== null) { select.stop(); pAt = null; folderLayer = null; renderFolders(); return true; }
    const up = photoFolderById(tree, at)?.parent_id || tree?.top?.id || null;
    select.stop(); at = up;
    if (up && tree && up !== tree.top.id) { renderFolders(); return false; }
    folderLayer = null; renderFolders(); return true;
  }}) || null;
  if (!deep && folderLayer) { const l = folderLayer; folderLayer = null; l.close(); }
}
function goFolder(id, {picked = true, openSelf = true} = {}) {
  if (!tree || !photoFolderById(tree, id)) return;
  const from = fxNow();
  if (!treeWide() && fxWalk.length) fxWalk = walkTo(fxWalk, fxKey('o', id), {down: pAt === null && gdAt === null && photoFolderById(tree, id)?.parent_id === at});
  select.stop(); at = id; pAt = null; gdAt = null; fxTopFocus = false;
  // TREE-탐색기꺾쇠(T10): 나무 이름 누르기(openSelf:false)로 들어간 폴더 자신은 펼치지 않는다(위 폴더들만 — 펼치기는 꺾쇠·두 번 누르기·→).
  for (const f of photoFolderTrail(tree, id)) if (openSelf || f.id !== id) openSet.add(f.id);
  renderFolders();
  if (picked) pickFolder(from);
  window.scrollTo?.(0, 0);
}
// 스위치 한 번 = 서버 folder-toggle 한 번. 바로 칠하고(실패하면 되돌림), 끝나면 [사진]·[달력]·앨범을 다시 받는다.
const swBusy = new Set();
function setTreeEnabled(id, on) {
  if (!tree) return;
  if (tree.top.id === id) tree.top.enabled = on;
  else { const f = tree.folders.find(x => x.id === id); if (f) f.enabled = on; }
}
async function toggleFolder(id) {
  const f = tree?.whole ? photoFolderById(tree, id) : null;
  if (!f || swBusy.has(id)) return;
  const next = f.enabled === false;
  setTreeEnabled(id, next); swBusy.add(id);
  if (tab === 'folders') renderFolders();
  try { await odFolderToggle(rt, id, next); resetList(); calData.clear(); aFor = null; }
  catch (error) { setTreeEnabled(id, !next); folderFail(error, '스위치를 바꾸지 못했어요'); }
  finally { swBusy.delete(id); if (tab === 'folders') renderFolders(); else render(); } // S73-142: 답 전에 다른 탭으로 옮겼으면 그 탭을 새로
}
// PHOTO-폴더스위치 ②: 폰 폴더 스위치 = 끈 폴더 목록(view_prefs.phone_folders_off) 저장. 바로 칠하고, 서버가 거절하면 되돌리고 알린다.
function phoneOffChanged() { resetList(); calData.clear(); phStarItems = null; aFor = null; monthsFor = ''; }
// S48-31: 아는 폴더(phone_folders_known)도 함께 — 켠 폴더는 더하고 끈 폴더는 뺀다(known을 주면 그 값). 켠 폴더가 새 폴더로 다시 꺼지지 않게.
function savePhoneOff(next, known) {
  const value = phoneOffValue(next);
  if (!value) { notify('끈 폰 폴더가 너무 많아요(80개까지).', {error:true}); return false; }
  const k = known !== undefined ? known : knownAfterOff(currentPhoneKnown(), phoneOff, next, Array.isArray(pFolders) ? pFolders : null);
  phoneOff = next; viewPrefs.set('phone_folders_off', value, {rejectable:true});
  if (k) savePhoneKnown(k);
  phoneOffChanged();
  return true;
}
function togglePhoneFolder(id) {
  if (!phoneSw() || !phoneFolderOf(id)) return;
  const next = new Set(phoneOff);
  if (next.has(id)) next.delete(id); else next.add(id);
  savePhoneOff(next);
  if (tab === 'folders') renderFolders();
}
// PHOTO-폴더스위치 ③: 폰 폴더 바꾸기(앱 0.4.1+). 처음 한 번 '미디어 관리 허용' 안내(켜 두면 매번 묻지 않음, 안 켜면 바꿀 때마다 폰이 확인 창).
async function phoneOpGo(anchor, op, done, after = null, undo = null) {
  if (busy || !phoneOps()) return null;
  if (!phone.state().manage && !manageAsked) {
    manageAsked = true;
    if (await askConfirm(anchor, {text:"폰 폴더를 바꿀 때 매번 묻지 않게 '미디어 관리 허용'을 켤까요?", note:word`설정에서 ${APP_NAME}의 미디어 관리 허용을 켜고 돌아와 다시 눌러 주세요. 안 켜면 바꿀 때마다 폰이 확인 창을 띄워요.`, ok:'설정 열기'})) { phone.manage(); return null; }
  }
  busy = true; paintSelect();
  let res;
  try { res = await phone.folderOp(op); } finally { busy = false; }
  const back = res.ok && undo ? undo(res) : null;
  notify(phoneOpText(res, done(res)), {error:!res.ok, ...(back ? {ms:UNDO_MS, ...back} : {})});
  if (res.ok) after?.(res);
  if (res.ok) { pFolders = null; pFor = null; pItems = []; resetList(); calData.clear(); phStarItems = null; aFor = null; await loadPhoneFolders(true); }
  if (tab === 'folders') renderFolders(); else render();
  return res;
}
async function newPhoneFolder(within = pAt) {
  if (!phoneOps()) return;
  const raw = await askName('새 폰 폴더 이름');
  if (raw === null || raw === undefined) return;
  if (!String(raw).trim()) return notify('폴더 이름을 입력해 주세요.', {error:true});
  // 묶음 줄(사진이 직접 없는 'DCIM/' 같은 경로 폴더) 안에서도 그 경로 아래에 만든다(전에는 사진 든 폴더만 알아 Pictures/로 갔다).
  const parent = within !== null && phoneNodeOf(within) && isPhoneTarget(within) ? within : 'Pictures/';
  let made;
  try { made = makePhoneFolder(parent, raw); } catch (error) { return notify(error.message, {error:true}); }
  notify(`'${made.name}' 폴더 — 사진을 선택해 [옮기기]로 넣으면 폰에 생겨요`);
  if (tab === 'folders') renderFolders();
}
// 이름 바꾸기·옮기기·지우기 뒤: 보던 폴더와 끈 폴더 목록이 새 경로를 따라간다(지우기면 뺀다).
function followPhone(from, to) {
  if (pAt !== null && pAt.startsWith(from)) pAt = to ? to + pAt.slice(from.length) : null;
  const made = pNewList(), moved = remapPhoneNew(made, from, to);
  if (moved.length !== made.length || moved.some((p, i) => p !== made[i])) savePhoneNew(moved);
  const known = remapPhoneKnown(currentPhoneKnown(), Array.isArray(pFolders) ? pFolders : [], from, to);
  if ([...phoneOff].some(p => p.startsWith(from))) savePhoneOff(remapPhoneOff(phoneOff, from, to), known);
  else if (known) savePhoneKnown(known);
}
async function renamePhoneFolder(anchor, id) {
  const f = phoneNodeOf(id); if (!f || !isPhoneMovable(id)) return notify('이 폴더는 이름을 바꿀 수 없어요(DCIM·Pictures 아래만).', {error:true});
  const raw = await askName('폰 폴더 이름', f.name); if (raw === null) return;
  const name = cleanPhoneName(raw), to = name ? renamedPhonePath(id, name) : '';
  if (!to) return notify('폴더 이름을 확인해 주세요(1~60자, / \\ 없이).', {error:true});
  if (name === f.name) return;
  if (f.pending) {
    if (phoneFolderList().some(x => x.id !== id && x.id.toLowerCase() === to.toLowerCase())) return notify('같은 이름 폴더가 있어요.', {error:true});
    savePhoneNew(remapPhoneNew(pNewList(), id, to)); if (pAt === id) pAt = to; return renderFolders();
  }
  await phoneOpGo(anchor, {op:'rename', from:id, name}, r => `이름을 바꿨어요(${r.count}장)`, r => followPhone(id, r.path || to));
}
async function movePhoneFolder(anchor, id, into) {
  const to = movedPhonePath(id, into); if (!to || !isPhoneMovable(id)) return;
  // 되돌리기 알림은 원드라이브 폴더 옮기기와 같게: 새 자리 폴더를 원래 상위로 같은 길(movefolder)로 다시 옮긴다(폰이 다시 확인 창을 띄울 수 있음).
  const from = phoneParent(id), name = phoneNodeOf(id)?.name || phoneLeaf(id);
  await phoneOpGo(anchor, {op:'movefolder', from:id, into}, r => `폴더를 옮겼어요(${r.count}장)`, r => followPhone(id, r.path || to),
    r => ({label:`폴더 옮기기 '${name}'`, undo:async () => {
      const now = r.path || to, res = await phone.folderOp({op:'movefolder', from:now, into:from});
      if (!res.ok) return {status:'failed', message:phoneOpText(res, '')};
      followPhone(now, movedPhonePath(now, from) || id);
      pFolders = null; pFor = null; pItems = []; resetList(); await loadPhoneFolders(true); if (tab === 'folders') renderFolders();
      return {status:'restored'};
    }}));
}
async function trashPhoneFolder(anchor, id) {
  const f = phoneNodeOf(id); if (!f) return;
  if (f.pending) { savePhoneNew(remapPhoneNew(pNewList(), id, null)); if (pAt === id) pAt = null; return renderFolders(); }
  if (!isPhoneTrashable(id)) return notify('이 폴더는 삭제할 수 없어요.', {error:true});
  // S52-06: 폴더째 지우기는 한 장씩 고를 수 없고 폴더 안 사진의 원드라이브 백업을 미리 확인하지 않으므로, 늘 체크해야만 지운다.
  // (S71-25 PHOTO-정리삭제: 예전에는 [정리]가 읽어 둔 폰 사진으로 백업 없음 수를 셌다 — 그 기능을 지워 여기서는 늘 '확인하지 못함'.)
  const check = {label:'백업을 확인하지 못한 채로 삭제', checked:false};
  const how = '원드라이브 백업 여부를 확인하지 못했어요';
  if (!await askConfirm(anchor, {text:`'${f.name}' 폴더를 삭제할까요?`, note:`안의 사진 ${phoneTreeTotal(phoneFolderList(), id)}장(하위 폴더 포함)이 폰 휴지통으로 가요(갤러리 앱에서 30일 안에 되살림) · ${how}`, ok:'삭제', danger:true, check, needCheck:true})) return;
  await phoneOpGo(anchor, {op:'trashfolder', from:id}, r => `폴더를 삭제했어요(${r.count}장 폰 휴지통)`, () => followPhone(id, null));
}
async function movePhonePhotos(anchor, list, to) {
  const ids = list.map(x => x.phoneId).filter(Boolean); if (!ids.length || !to) return;
  select.stop();
  const r = await phoneOpGo(anchor, {op:'move', ids, to}, r => `${r.count}장을 옮겼어요`, () => { savePhoneNew(pNewList().filter(p => p !== to)); const k = knownWith(currentPhoneKnown(), to, phoneOff); if (k) savePhoneKnown(k); });
  if (r?.ok && tab === 'folders' && pAt !== to) for (const x of list) photoStripDrop(x.id); // 크게 보기에서 옮겼으면 다음 사진으로
}
async function newFolder(parentId) {
  if (busy || !tree) return;
  const name = cleanPhotoFolderName(await askName('새 폴더 이름') || '');
  if (!name) return;
  busy = true;
  try { const f = await odFolderCreate(rt, parentId, name); openSet.add(parentId); await loadTree(true); notify(`'${f.name}' 폴더를 만들었어요`); }
  catch (error) { folderFail(error, '폴더를 만들지 못했어요'); }
  finally { busy = false; if (tab === 'folders') renderFolders(); }
}
async function renameFolder(id) {
  const f = photoFolderById(tree, id); if (busy || !f || id === tree.top.id) return;
  const raw = await askName('폴더 이름', f.name); if (raw === null) return;
  const name = cleanPhotoFolderName(raw);
  if (!name) return notify('폴더 이름을 확인해 주세요(1~200자, " * : < > ? / \\ | 없이).', {error:true});
  if (name === f.name) return;
  // 요청 3885번(바로 반영): 이름·위치는 화면부터 바꾸고 서버 저장은 뒤에서(공용 quick-act). 실패하면 원래대로 + '저장하지 못했어요 [다시 시도]'.
  const was = f.name, node = () => photoFolderById(tree, id), paint = () => { if (tab === 'folders') renderFolders(); };
  notify('이름을 바꿨어요');
  const job = quickAct({key:`photo:folder:${id}:name`, apply:() => { const n = node(); if (n) n.name = name; paint(); }, revert:() => { const n = node(); if (n) n.name = was; paint(); },
    send:() => odFolderRename(rt, id, name)});
  // 서버에 들어간 뒤 나무를 다시 읽는다(줄 안에서 기다리면 같은 줄의 다음 뜻을 기다리게 되어 멈춘다).
  void job.then(r => { if (r.ok && !r.superseded) void freshRead(() => loadTree(true)).then(paint); });
}
async function moveFolder(id, parentId) {
  const f = photoFolderById(tree, id); if (busy || !f || f.parent_id === parentId) return;
  const from = f.parent_id, name = f.name, paint = () => { if (tab === 'folders') renderFolders(); };
  const go = (to, undoing) => quickAct({key:`photo:folder:${id}:move`,
    apply:() => { const n = photoFolderById(tree, id); if (n) n.parent_id = to; openSet.add(to); paint(); },
    revert:() => { const n = photoFolderById(tree, id); if (n) n.parent_id = undoing ? parentId : from; paint(); },
    send:() => odFolderMove(rt, id, to)}).then(r => { if (r.ok && !r.superseded) void freshRead(() => loadTree(true)).then(paint); return r; });
  void go(parentId, false);
  notify(`'${name}' 폴더를 옮겼어요`, {ms:UNDO_MS, label:`폴더 옮기기 '${name}'`, undo:async () => {
    const r = await go(from, true);
    return r.ok ? {status:'restored'} : {status:'failed', message:`되돌리지 못했어요: ${odErrorText(r.error)}`};
  }});
}
// 여러 장 옮기기·폴더 삭제·구글 드라이브 폴더 이름과 새 폴더는 photo-moves.js(바로 반영, 요청 3885). 여기는 자료와 그리기를 넘긴다.
const moves = createPhotoMoves({rt, body, max:SELECT_MAX, undoMs:UNDO_MS, owner:() => owner, tab:() => tab, busy:() => busy, listFor, setListFor,
  stripDrop:id => { if (photoStripOpen()) photoStripDrop(id); }, stopSelect:() => { select.stop(); paintSelect(); },
  draw:() => { if (tab === 'folders') renderFolders(); else if (tab === 'albums') renderAlbums(); else if (tab === 'all' || tab === 'calendar' || tab === MAP_TAB) render(); },
  resetLists:({keep}) => { if (!keep) { resetList(); aFor = null; } calData.clear(); },
  od:{tree:() => tree, at:() => at, setAt:id => { at = id; }, open:() => tab === 'folders' && gdAt === null && pAt === null, key:() => fFor, items:() => fItems, setItems:list => { fItems = list; },
    forget:() => { fFor = null; fItems = []; }, reread:rereadFolder, loadTree:() => loadTree(true)},
  gd:{levels:gdLevels, opened:gdOpen, tree:() => gdTree(), at:() => gdAt, setAt:id => { gdAt = id; }, wide:() => treeWide(), usable:() => gdUsable(), open:() => tab === 'folders' && gdAt !== null,
    key:() => gdFFor, items:() => gdFItems, setItems:list => { gdFItems = list; }, forget:() => { gdFFor = null; gdFItems = []; }, reread:gdRereadFolder, targets:() => gdTargets(), load:parent => gdLoadLevel(parent, true),
    problem:gdProblemFrom, patch:gdPatch, drop:gdDrop, trashNote:'드라이브 휴지통에서 30일 안에 되살릴 수 있어요', folderOff:() => { gd = {...gd, foldersOn:Math.max(0, gd.foldersOn - 1)}; }}});
const {movePhotos, gdMovePicked, deleteFolder, gdTrashFolder} = moves;
function folderClick(b) {
  // P4: 폴더 고르기 중 폴더 줄 누르기 = 그 폴더 고르기·풀기(펼치기·들어가기 아님). ⋮·스위치는 그대로.
  if (fsel.active && b.matches('.ft-main')) { const key = folderRowKey(b.closest(FOLDER_ROW)); if (key) { fsel.toggle([key]); if (!fsel.size) fsel.stop(); paintFolderPick(); return true; } }
  // FOLDER-나무새기준 ③: 폰 나무 — 펼치기·접기(줄 어디든), 상자 접기, 'n장 더 보기'(그 폴더만), [‹](나무로), 펼친 폴더의 작은 그림(크게 보기).
  if (b.matches('[data-photos-fx-inline-retry]')) { const k = b.closest('[data-photos-strip]')?.dataset.photosStrip; if (k) { fxInline.delete(k); renderFolders(); } return true; }
  if (b.matches('[data-photos-ftog]')) {
    // UI-폴더이름펼치기(사용자 11/24 18:09): 폴더 이름 누르기 = 늘 그 자리 펼치기·접기(빈 폴더도 펼쳐 '빈 폴더' 한 줄). 그 폴더만 보기는 ⋯ 첫 줄 [이 폴더로 들어가기]만
    //  (전의 OPS-빠진일2차 1 '하위 없는 폴더 = 한 번에 그 폴더만'은 없앴다).
    const k = b.dataset.photosFtog, shut = b.closest('[data-photos-pf-group]') ? fxGroupShut : null;
    if (shut) { if (shut.has(k)) shut.delete(k); else shut.add(k); }
    else if (fxOpen.has(k)) fxOpen.delete(k); else fxOpen.add(k);
    renderFolders(); return true;
  }
  if (b.matches('[data-photos-fxbox]')) { toggleBoxShut('photos', b.dataset.photosFxbox); renderFolders(); return true; } // S52-14: 상자 접힘은 서버 view_prefs.box_shut(box-fold.js)
  if (b.matches('[data-photos-fx-focus]')) { fxFocus(b.dataset.photosFxFocus); return true; }
  if (b.matches('[data-photos-fx-up]')) { fxUp(); return true; }
  if (b.matches('[data-photos-fx-back]')) { fxToTree(); return true; }
  if (b.matches('[data-photos-inline]')) { const list = fxInline.get(b.dataset.photosInlineOf)?.items || []; if (list.length) openViewer(Number(b.dataset.photosInline), {list:() => list}); return true; }
  if (gdFolderClick(b)) return true;
  // S69-38 UI-탐색기나무누르기(사용자 11/24 '상위폴더를 눌러도 오른쪽에 내용이 보이게 / 모든곳 공통'): PC(1200px~) 나무 폴더 이름 누르기 = 오른쪽을 그 폴더로
  // (하위 폴더가 있어도), 접혀 있으면 펼침 — 공용 부품 ftExplorePress(자료실·[파일]·노트 나무와 같은 부품). 아이콘([data-photos-fx-tog])은 펼치기·접기만.
  // 오른쪽 칸의 하위 폴더 줄·폰·폴드는 지금처럼 그 폴더로.
  if (b.matches('[data-photos-fx-open]')) {
    const id = b.dataset.photosFxOpen;
    if (treeWide() && b.closest('[data-photos-fx-tree]')) { ftExplorePress(b, () => goFolder(id, {openSelf: false})); return true; }
    goFolder(id); return true;
  }
  if (b.matches('[data-photos-fx-sw]')) { toggleFolder(b.dataset.photosFxSw); return true; }
  if (b.matches('[data-photos-fx-tog]')) { const id = b.dataset.photosFxTog; if (openSet.has(id)) openSet.delete(id); else openSet.add(id); renderFolders(); return true; }
  if (b.matches('[data-photos-fx-at]')) { const id = b.dataset.photosFxAt || tree?.top?.id; if (id) goFolder(id); return true; }
  if (b.matches('[data-photos-fx-more]')) { folderMenu.open(b); return true; }
  if (b.matches('[data-photos-fx-new]')) { newFolder(treeWide() ? at || tree?.top?.id : at || tree?.top?.id); return true; }
  if (b.matches('[data-photos-fx-retry]')) { treeFailed = ''; if (tree) treeStale = true; renderFolders(); return true; }
  if (b.matches('[data-photos-fx-again]')) { fFailed = ''; paintFolderGrid(); loadFolder(at); return true; }
  if (b.matches('[data-photos-fx-find-more]')) { loadFolder(at); paintFolderGrid(); return true; }
  if (b.matches('[data-photos-pf-open]')) { goPhoneFolder(b.dataset.photosPfOpen); return true; } // PC 나무 폰 저장소 폴더 줄 = 그 폴더(탐색기 나무 — S69-38)
  if (b.matches('[data-photos-pf-sw]')) { togglePhoneFolder(b.dataset.photosPfSw.slice(3)); return true; }
  if (b.matches('[data-photos-pf-more]')) { phoneFolderMenu.open(b); return true; }
  if (b.matches('[data-photos-pf-new]')) { newPhoneFolder(); return true; }
  if (b.matches('[data-photos-pf-at]')) { select.stop(); pAt = null; renderFolders(); return true; }
  if (b.matches('[data-photos-pf-retry]')) { pFoldersFailed = ''; renderFolders(); return true; }
  if (b.matches('[data-photos-pf-again]')) { pFailed = ''; paintPhoneFolderGrid(); loadPhoneFolder(pAt); return true; }
  if (b.matches('[data-photos-pf-find-more]')) { loadPhoneFolder(pAt); paintPhoneFolderGrid(); return true; }
  return false;
}

// ---- S46-24 ④ 구글 드라이브: 사진 바꾸기(누를 때만, 서버 confirm:true) ----
const TRASH_NOTE_GD = '드라이브 휴지통에서 30일 안에 되살릴 수 있어요';
// 바꾼 뒤 모든 목록에서 그 칸을 빼거나(gone) 고친다(patch).
function gdDrop(gone) {
  if (!gone.size) return;
  gdItems = gdItems.filter(x => !gone.has(x.id)); gdFItems = gdFItems.filter(x => !gone.has(x.id));
  for (const id of gone) { hidden.add(id); gdForget(id.slice(3)); }
  items = items.filter(x => !gone.has(x.id));
}
function gdPatch(id, patch) {
  for (const list of [gdItems, gdFItems, items]) for (const it of list) if (it.id === id) Object.assign(it, patch);
}
async function gdTrashPicked(anchor, list) {
  if (!gdUsable() || busy || !list.length) return;
  const some = list.slice(0, SELECT_MAX), more = list.length > some.length ? ` (한 번에 ${SELECT_MAX}장까지)` : '';
  const remain = remainNote(some, copyMap); // PHO1: 같은 사진이 폰에도 있으면 '구글 드라이브 것만 삭제해요 · 같은 사진이 폰 사진에 남아요'
  if (!await askConfirm(anchor, {text:`구글 드라이브 사진 ${some.length}장을 삭제할까요?${more}`, note:`${TRASH_NOTE_GD}.${remain ? ` ${remain}.` : ''}`, ok:'드라이브 휴지통으로', danger:true})) return;
  // 요청 4249: 누르면 칸을 바로 빼고, 드라이브 휴지통 요청은 뒤에서. 못 옮긴 칸만 제자리로 + 한 줄.
  select.stop(); paintSelect();
  const ids = some.map(x => x.id), took = takeLater(ids);
  const wait = sayDel(`${some.length}장을 드라이브 휴지통으로 옮기는 중…`, {ms:DEL_CHECK_MS * 3, record:false});
  return delLater(async () => {
    let res;
    try { res = await gdTrash(rt, some.map(x => x.gdId)); }
    catch (error) { gdProblemFrom(error); took.back(ids); wait?.close?.(); sayDel(`삭제하지 못했어요: ${gdriveErrorText(error)}`, {error:true}); return; }
    const gone = new Set((Array.isArray(res?.trashed) ? res.trashed : []).map(gdriveKey)), bad = Array.isArray(res?.failed) ? res.failed.length : 0;
    gdDrop(gone);
    took.back(ids.filter(id => !gone.has(id)));
    wait?.close?.();
    sayDel(bad ? `${gone.size}장을 드라이브 휴지통으로 옮겼어요 · ${bad}장은 못 했어요` : `${gone.size}장을 드라이브 휴지통으로 옮겼어요 · ${TRASH_NOTE_GD}`, {error:!!bad});
  });
}
const gdName = raw => { const v = String(raw ?? '').normalize('NFC').trim(); return v && v.length <= 200 && !/[\u0000-\u001f\u007f]/.test(v) && v !== '.' && v !== '..' ? v : ''; };
async function gdRenamePhoto(item) {
  if (!item || item.kind !== 'gdrive' || !gdUsable() || busy) return;
  const raw = await askName('사진 이름', item.name); if (raw === null) return;
  const name = gdName(raw);
  if (!name) return notify('이름을 확인해 주세요(1~200자).', {error:true});
  if (name === item.name) return;
  busy = true; paintSelect();
  try { const res = await gdRename(rt, item.gdId, name); gdPatch(item.id, {name:res?.name || name}); select.stop(); notify('이름을 바꿨어요'); }
  catch (error) { gdProblemFrom(error); notify(`이름을 바꾸지 못했어요: ${gdriveErrorText(error)}`, {error:true}); }
  finally { busy = false; paintSelect(); }
}
// 옮길 곳: 맨 위(내 드라이브) + 지금까지 연 층의 폴더(나무 순서, 들여쓰기). 처음이면 맨 위 층을 먼저 읽는다.
function gdTargets() {
  const out = [{id:'root', name:'내 드라이브', indent:0}], seen = new Set(['root']);
  const walk = (parent, indent) => { for (const f of gdLevels.get(parent)?.folders || []) { if (seen.has(f.id) || f.making) continue; seen.add(f.id); out.push({id:f.id, name:f.name, indent, enabled:f.enabled}); walk(f.id, indent + 1); } };
  walk('root', 1);
  return out;
}
// ---- S46-24 ④ [폴더] 구글 드라이브 묶음: 맨 위부터 한 층씩(서버 folders), 폴더마다 스위치·⋯ ----
function gdLoadLevel(parent = 'root', force = false) {
  if (gdLevelLoading.has(parent)) return gdLevelLoading.get(parent);
  if (gdLevels.has(parent) && !force) return Promise.resolve(gdLevels.get(parent));
  const o = owner;
  const p = freshRead(() => gdFolders(rt, parent)).then(d => {
    if (o !== owner) return null;
    // 장수(count·total)는 서버 색인 장수. 옛 서버(장수 없음)면 null → 화면 '—'(장수를 따로 부르지 않는다).
    const num = v => (Number.isInteger(v) && v >= 0 ? v : null);
    const lv = {name:String(d?.name || ''), up:typeof d?.up === 'string' ? d.up : null, complete:d?.complete !== false, total:num(d?.total),
      folders:(Array.isArray(d?.folders) ? d.folders : []).filter(f => f && typeof f.id === 'string' && typeof f.name === 'string').map(f => ({id:f.id, name:f.name, enabled:f.enabled === true, count:num(f.count)}))};
    gdLevels.set(parent, lv); gdLevelFailed.delete(parent);
    return lv;
  }, error => { if (o === owner) { gdLevelFailed.set(parent, gdriveErrorText(error)); gdProblemFrom(error); } return null; })
    .finally(() => gdLevelLoading.delete(parent));
  gdLevelLoading.set(parent, p);
  return p;
}
const gdFolderInfo = id => { for (const lv of gdLevels.values()) { const f = lv.folders.find(x => x.id === id); if (f) return f; } return null; };
const gdSetEnabled = (id, on) => { for (const lv of gdLevels.values()) for (const f of lv.folders) if (f.id === id) f.enabled = on; };
// PHOTO-드라이브폴더통일: 연 층들 → 원드라이브와 같은 나무 모양(맨 위 'root' = '구글 드라이브', 전체 장수는 맨 위 층 응답의 total).
const gdTotal = () => { const t = gdLevels.get(GDRIVE_TOP)?.total; return Number.isInteger(t) ? t : null; };
const gdTree = () => ({...gdriveFolderTree(gdLevels, {total:gdTotal()}), src:'gd'});
const gdParentOf = id => photoFolderById(gdTree(), id)?.parent_id ?? null;
const gdSwHtml = f => switchHtml(f.id, f.name, f.enabled).replace('data-photos-fx-sw=', 'data-photos-gf-sw=');
const gdMaking = id => String(id).startsWith('making:'); // 만드는 중인 새 폴더 줄(photo-moves.js): 답이 올 때까지 누를 수 없다
const gdRowHtml = (r, {wide}) => folderRowHtml(r, {wide, a:GD_ATTR, cur:r.id === gdAt, sw:!r.top && !gdMaking(r.id), more:!r.top && !gdMaking(r.id)});
// 한 층의 줄들(폰: 맨 위 묶음 또는 들어간 폴더 안). 아직이면 읽고 다시 그린다.
function gdLevelHtml(parent, {wide}) {
  const lv = gdLevels.get(parent);
  if (!lv) {
    if (gdLevelFailed.has(parent) && !gdLevelLoading.has(parent)) return failHtml({retry:'data-photos-gf-retry', reason:gdLevelFailed.get(parent)});
    gdLoadLevel(parent).then(() => { if (tab === 'folders') renderFolders(); });
    return waitHtml({rows:2, h:36});
  }
  const t = gdTree();
  const rows = photoSubfolders(t, parent).map(f => ({id:f.id, name:f.name, indent:0, count:f.count, total:f.total, enabled:f.enabled, kids:false, open:false, top:false}));
  return (rows.length ? rows.map(r => gdRowHtml(r, {wide})).join('') : emptyHtml(parent === GDRIVE_TOP ? '폴더 없음' : '하위 폴더 없음'))
    + (lv.complete ? '' : '<p class="photos-fx-hint">폴더가 많아 앞부분만 보여요</p>')
    + `<button type="button" class="nx-new-folder photos-fx-new" data-photos-gf-new="${esc(parent)}">+ 새 폴더</button>`;
}
// PC 나무: 맨 위 줄 '구글 드라이브 n'(전체 장수) + 펼친 폴더 안 들여쓰기(원드라이브와 같은 photoFolderRows). 펼쳤는데 아직 안 읽은 층은 읽는다.
function gdTreeHtml() {
  if (!gdLevels.has(GDRIVE_TOP)) return gdLevelHtml(GDRIVE_TOP, {wide:true});
  for (const id of gdOpen) if (!gdLevels.has(id) && !gdLevelLoading.has(id) && !gdLevelFailed.has(id)) gdLoadLevel(id).then(() => { if (tab === 'folders') renderFolders(); });
  const lv = gdLevels.get(GDRIVE_TOP), rows = photoFolderRows(gdTree(), id => gdOpen.has(id));
  return rows.map(r => gdRowHtml(r, {wide:true})).join('')
    + (lv.complete ? '' : '<p class="photos-fx-hint">폴더가 많아 앞부분만 보여요</p>')
    + `<button type="button" class="nx-new-folder photos-fx-new" data-photos-gf-new="${esc(gdAt ?? GDRIVE_TOP)}">+ 새 폴더</button>`;
}
// 폴더 묶음. PC는 나무(맨 위 줄이 '구글 드라이브'라 묶음 이름 없음), 폰은 묶음 이름 '구글 드라이브 n' + 맨 위 층 폴더 줄.
function gdGroupHtml({wide, head}) {
  if (!gdOn()) return '';
  if (gd.problem) return (head || !wide ? `<p class="photos-fx-group" data-photos-fx-group="gdrive">${MARK_SVG.gdrive}구글 드라이브</p>` : '') + gdNoteHtml();
  if (wide) return gdTreeHtml();
  const n = gdTotal();
  const title = `<p class="photos-fx-group" data-photos-fx-group="gdrive">${MARK_SVG.gdrive}구글 드라이브${n === null ? '' : ` <span class="photos-fx-n" aria-label="사진 ${n}장">${n}</span>`}</p>`;
  return (head || n !== null ? title : '') + gdLevelHtml(GDRIVE_TOP, {wide:false});
}
// 고른 구글 드라이브 폴더 칸(PC 오른쪽 칸·폰 한 화면 같은 내용): 위치 줄 · 이름·장수·보임 여부·스위치 · (폰만) 하위 폴더 · 그 폴더 사진.
function gdPaneHtml({wide}) {
  const t = gdTree(), top = gdAt === GDRIVE_TOP;
  const f = photoFolderById(t, gdAt) || {id:gdAt, name:'', enabled:false, total:null};
  const trail = photoFolderTrail(t, gdAt);
  const path = `<nav class="fp-path photos-fx-path" aria-label="지금 위치">${folderPathHtml({rootLabel:'사진', trail, attr:'data-photos-gf-at', esc})}</nav>`;
  const n = `${folderCountText(f.total)}장`;
  const head = top ? `<p class="photos-fx-here"><span><b>${esc(t.top.name)}</b> · ${n}</span></p>`
    : `<p class="photos-fx-here has-sw"><span><b>${esc(f.name)}</b> · ${n}${f.enabled ? '' : ' · 사진에 안 보임'}</span>${gdSwHtml(f)}</p>`;
  // S69-38 UI-탐색기나무누르기: PC 오른쪽 칸도 그 폴더 바로 안 하위 폴더 줄(누르면 들어감) 다음에 사진. 하위 폴더가 없거나 아직 못 읽었으면 줄 없음(나무가 읽는다).
  const kids = wide ? gdWideKidsHtml(gdAt) : `<div class="photos-fx-list">${gdLevelHtml(gdAt, {wide:false})}</div>`;
  const grid = '<div data-photos-fx-grid></div><p class="photos-muted photos-foot" data-photos-fx-foot></p>';
  if (!wide) return fxFocusBox({steps:trail.slice(0, -1).map(x => ({attr:'data-photos-gf-at', id:x.id, name:x.name})), head, body:kids + grid});
  return `${hereLineHtml(path, head)}${kids}${grid}`;
}
function gdWideKidsHtml(parent) {
  if (parent === GDRIVE_TOP || !gdLevels.has(parent)) return '';
  const rows = photoSubfolders(gdTree(), parent).map(f => ({id:f.id, name:f.name, indent:0, count:f.count, total:f.total, enabled:f.enabled, kids:false, open:false, top:false}));
  return rows.length ? `<div class="photos-fx-list photos-fx-kids">${rows.map(r => gdRowHtml(r, {wide:false})).join('')}</div>` : '';
}
// 폰: 들어간 폴더 하나를 한 화면으로.
function renderGdFolder() { return keepPhotoMenus(() => renderGdFolderNow()); }
function renderGdFolderNow() {
  body.innerHTML = `${srcNotes()}<div class="photos-fx" data-photos-gd-folder>${gdPaneHtml({wide:false})}</div>`;
  syncFolderLayer();
  paintGdFolderGrid();
}
// 그 폴더 사진: 켠 폴더 사진 목록(서버 list)에서 그 폴더 것만(읽기는 photo-moves.js gdFolderPhotos).
async function gdRereadFolder() { // 원드라이브 rereadFolder와 같음
  const id = gdFFor, o = owner, alive = () => o === owner && gdFFor === id && !gdFLoading;
  if (id === null || !alive()) return;
  const got = await freshRead(() => gdFolderPhotos(rt, id, alive)).catch(() => null);
  if (got && alive()) { moves.forgot.gd(id); gdFItems = got.sort(sortCompare(sort)); }
}
function gdLoadFolderPhotos(id) {
  if (gdFFor === id && gdFLoading) return gdFLoading;
  gdFFor = id; gdFItems = []; gdFFailed = '';
  const o = owner, token = {};
  moves.forgot.gd(id);
  gdFLoading = token;
  const job = (async () => {
    try {
      const out = await freshRead(() => gdFolderPhotos(rt, id, () => o === owner && gdFLoading === token)); // 옮기는 중이면 다 들어간 뒤에, 읽는 사이 또 옮겼으면 처음부터 다시
      if (!out || o !== owner || gdFLoading !== token || gdFFor !== id) return;
      gdFItems = out.sort(sortCompare(sort));
    } catch (error) { if (o === owner && gdFLoading === token) { gdFFailed = gdriveErrorText(error); gdProblemFrom(error); } }
    finally { if (gdFLoading === token) gdFLoading = null; }
    if (o === owner && tab === 'folders' && gdAt === id) paintGdFolderGrid();
  })();
  return job;
}
function paintGdFolderGrid() { return keepPhotoMenus(() => paintGdFolderGridNow()); }
function paintGdFolderGridNow() {
  const box = body.querySelector('[data-photos-fx-grid]'), foot = body.querySelector('[data-photos-fx-foot]');
  if (!box || gdAt === null) return;
  const f = gdFolderInfo(gdAt);
  box.replaceChildren();
  // 맨 위('내 드라이브' 바로 안)는 켤 수 없는 자리라 사진 칸이 없다. 끈 폴더는 색인이 없어 사진을 보이지 않는다.
  if (gdAt === GDRIVE_TOP || !f?.enabled) { foot.textContent = ''; paintSelect(); return; }
  if (gdFFor !== gdAt) gdLoadFolderPhotos(gdAt);
  const list = gdFFor === gdAt ? gdFItems : [];
  let shown = 0;
  if (list.length) { const grid = newGrid(); list.forEach((item, i) => { if (photoHit(item)) { shown++; grid.append(cell(item, i)); } }); box.append(grid); }
  const mine = gdFFor === gdAt; // 구글 드라이브 폴더는 한 번에 다 받는다(더 찾기 없음)
  foot.innerHTML = gridFootHtml({failed:mine ? gdFFailed : '', retry:'data-photos-gf-again', loading:!mine || !!gdFLoading, ended:mine && !gdFLoading, got:list.length, shown,
    nothing:'이 폴더에 바로 든 사진이 없어요.', more:''});
  paintSize(); paintSelect();
}
// 폴더 고르기(PC: 오른쪽 칸, 폰: 그 폴더 한 화면). 위 폴더들은 나무에서 펼친다. 'root' = 맨 위('구글 드라이브').
function goGdFolder(id, {picked = true, openSelf = true} = {}) {
  if (id !== GDRIVE_TOP && !gdFolderInfo(id)) return;
  const from = fxNow();
  // 폰: 나무에서 고른 폴더가 길 처음, 그 안 하위 폴더를 누르면 한 단계 내려옴(FILES-폰폴더위로 ⑤).
  if (!treeWide()) fxWalk = id === GDRIVE_TOP ? [] : walkTo(gdAt === null ? [] : fxWalk, fxKey('g', id), {down: gdAt !== null && gdParentOf(id) === gdAt});
  select.stop();
  for (const f of photoFolderTrail(gdTree(), id)) if (openSelf || f.id !== id) gdOpen.add(f.id); // 위 폴더들과 그 폴더를 펼친다(원드라이브 goFolder와 같음, 나무 이름 누르기는 그 폴더 자신 빼고 — T10).
  gdAt = id; pAt = null;
  renderFolders(); if (picked) pickFolder(from); window.scrollTo?.(0, 0);
}
function gdToggleOpen(id) {
  if (gdOpen.has(id)) gdOpen.delete(id); else gdOpen.add(id);
  renderFolders();
}
function gdLeave() { select.stop(); gdAt = null; renderFolders(); }
const gdSwBusy = new Set();
async function gdToggleFolder(id) {
  const f = gdFolderInfo(id); if (!f || gdSwBusy.has(id) || !gdUsable()) return;
  const next = !f.enabled;
  gdSetEnabled(id, next); gdSwBusy.add(id);
  if (tab === 'folders') renderFolders();
  try {
    const res = await gdFolderToggle(rt, id, next);
    gd = {...gd, foldersOn:Math.max(0, gd.foldersOn + (next ? 1 : -1))};
    // 장수: 켜면 서버가 방금 색인한 장수, 끄면 모름. 맨 위 전체 장수도 같이 맞춘다(서버를 다시 부르지 않음).
    const was = Number.isInteger(f.count) ? f.count : 0, got = next && Number.isInteger(res?.indexed) ? res.indexed : null;
    for (const lv of gdLevels.values()) for (const x of lv.folders) if (x.id === id) x.count = got;
    const top = gdLevels.get(GDRIVE_TOP);
    if (top && Number.isInteger(top.total)) top.total = Math.max(0, top.total + (next ? (got ?? 0) : -was));
    resetList(); gdFFor = null;
    notify(next ? `'${f.name}' 폴더 사진 ${Number.isInteger(res?.indexed) ? res.indexed : 0}장을 보여요` : `'${f.name}' 폴더를 사진에서 뺐어요(드라이브 파일은 그대로)`);
  } catch (error) { gdSetEnabled(id, !next); gdProblemFrom(error); notify(`스위치를 바꾸지 못했어요: ${gdriveErrorText(error)}`, {error:true}); }
  // S73-142: 서버 답 전에 다른 탭([사진]·[달력])으로 옮겼으면 그 탭을 새로 그린다(resetList만 하고 그리지 않으면 옛 목록·'켠 폴더 없음'이 남았다).
  finally { gdSwBusy.delete(id); if (tab === 'folders') renderFolders(); else render(); }
}
async function gdNewFolder(parent) {
  if (busy || !gdUsable()) return;
  const raw = await askName('새 폴더 이름'); if (raw === null) return;
  const name = gdName(raw);
  if (!name) return notify('폴더 이름을 확인해 주세요(1~200자).', {error:true});
  return moves.gdNewFolder(parent, name);
}
async function gdRenameFolder(id) {
  const f = gdFolderInfo(id); if (busy || !f || !gdUsable()) return;
  const raw = await askName('폴더 이름', f.name); if (raw === null) return;
  const name = gdName(raw);
  if (!name) return notify('폴더 이름을 확인해 주세요(1~200자).', {error:true});
  if (name !== f.name) moves.gdRenameFolder(id, name);
}
function gdFolderClick(b) {
  if (b.matches('[data-photos-gf-open]')) {
    const id = b.dataset.photosGfOpen;
    // S69-38 UI-탐색기나무누르기: PC 나무 폴더 이름 누르기 = 오른쪽을 그 폴더로 + 접혀 있으면 펼침(원드라이브와 같은 공용 부품). 펼친 층을 아직 읽지 않았으면 나무가 읽는다(gdTreeHtml).
    if (treeWide() && b.closest('[data-photos-fx-tree]')) { ftExplorePress(b, () => goGdFolder(id, {openSelf: false})); return true; }
    goGdFolder(id); return true;
  }
  if (b.matches('[data-photos-gf-tog]')) { gdToggleOpen(b.dataset.photosGfTog); return true; }
  if (b.matches('[data-photos-gf-sw]')) { gdToggleFolder(b.dataset.photosGfSw); return true; }
  if (b.matches('[data-photos-gf-more]')) { gdFolderMenu.open(b); return true; }
  if (b.matches('[data-photos-gf-new]')) { gdNewFolder(b.dataset.photosGfNew || 'root'); return true; }
  if (b.matches('[data-photos-gf-at]')) {
    // 위치 줄: '사진' = 폴더 목록 처음, '구글 드라이브' = PC는 맨 위 칸·폰은 폴더 목록 처음.
    const id = b.dataset.photosGfAt;
    if (!id || (id === GDRIVE_TOP && !treeWide())) gdLeave(); else goGdFolder(id);
    return true;
  }
  if (b.matches('[data-photos-gf-retry]')) { gdLevelFailed.clear(); renderFolders(); return true; }
  if (b.matches('[data-photos-gf-again]')) { gdFFor = null; gdFFailed = ''; paintGdFolderGrid(); return true; }
  if (b.matches('[data-photos-gd-reconnect]')) { gdReconnectGo(); return true; }
  if (b.matches('[data-photos-gd-connect]')) { connectFromNone('gdrive'); return true; }
  if (b.matches('[data-photos-gd-retry]')) { gdRetry(); return true; }
  if (b.matches('[data-photos-nofolder-go]')) { setTab('folders'); return true; }
  return false;
}

// ---- [앨범](#태그) ----
function loadTags(force = false) {
  if (tagsLoading) return tagsLoading;
  if (tags && !force) return Promise.resolve(tags);
  const r = run;
  tagsLoading = readPhotoTags(rt).then(d => { if (current(r)) { tags = d.tags; links = d.links; tagsFailed = ''; } return tags; },
    () => { if (current(r)) tagsFailed = '앨범을 읽지 못했어요.'; return null; }).finally(() => { tagsLoading = null; });
  return tagsLoading;
}
// PHOTO-출처모든칩: 켜진 출처 사진만 세고 보인다(앨범 이름·담긴 항목은 그대로).
const cards = () => albumCards(tags || [], links).map(c => albumForSources(c, useSrc()));
const cardOf = id => cards().find(c => c.id === id) || null;
// 고른 열쇠의 사진 칸(앨범·찾기 결과가 같이 씀): 원드라이브 = 서버 library(고른 id만, 500개씩) 색인에 있는 것, 폰 = 앱 다리 ids(이 폰에 있는 것만 —
// 다른 폰·지운 사진은 빠진다). S53-3: 두 출처를 함께 받는다(차례로 기다리지 않음). gone() = 받는 중 화면이 바뀌어 버릴 때.
async function itemsByKeys({onedrive = [], phone:phoneIds = []}, {sort:order = DEFAULT_SORT, gone = () => false} = {}) {
  const odJob = (async () => {
    const out = [];
    for (const ids of chunks(ready() ? onedrive : [], STAR_CHUNK)) {
      let cursor = null;
      for (let guard = 0; guard < 50; guard++) {
        const page = await odLibrary(rt, {filter:'star', starIds:ids, cursor, limit:200, sort:order});
        if (gone()) return out;
        out.push(...page.items); cursor = page.next;
        if (!cursor) break;
      }
    }
    return out;
  })();
  const phJob = (async () => (phoneUsable() && phoneIds.length ? phone.byIds(phoneIds, await hideArg()) : []))();
  phJob.catch(() => {});
  const [all, ph] = await Promise.all([odJob, phJob]);
  return [...all.map(toItem), ...ph];
}
// 앨범 사진: 그 앨범 사진 id로 itemsByKeys, 최신순으로.
async function loadAlbum(id) {
  const c = cardOf(id); if (!c) return;
  const r = run; aFor = id; aItems = []; aFailed = '';
  // LOAD-끝있는불러오기: 받는 중에 목록이 새로 시작되면(run 바뀜) 이 받기는 버리고 aFor도 비운다('없음'으로 잘못 끝나지 않게, 다시 그릴 때 새로 받음).
  const gone = () => { if (!current(r) || aFor !== id) { if (aFor === id) aFor = null; return true; } return false; };
  const mine = (async () => {
    try {
      const got = await itemsByKeys({onedrive:c.keys, phone:c.phoneKeys.map(phoneIdOfKey)}, {sort, gone});
      if (gone()) return;
      aItems = got.sort(sortCompare(sort));
    } catch (error) { if (current(r) && aFor === id) aFailed = readErrorText(error); }
    finally { if (aLoading === mine) aLoading = null; }
    if (current(r) && tab === 'albums' && album === id) renderAlbums();
  })();
  aLoading = mine;
  return aLoading;
}
// FOLDER-순서·색 ③-2: 앨범 이름 앞 작은 폴더 그림(색을 고른 앨범만. 안 고른 앨범은 지금 모양 그대로 그림 없음).
const albumIconHtml = c => (c.color ? folderIconHtml(c, {className:'photos-album-ico'}) : '');
// 앨범 한 줄(보기 단계마다 모양만 다르고, 여는 버튼·⋯ 메뉴·길게 누르기는 같다).
// card = 대표 사진 큰 칸 + #이름 장수, thumb = 작은 대표 사진 + #이름 / n장 · 기간, line = #이름 … 장수(그림 없음).
function albumRowHtml(c, view) {
  const name = `<span class="photos-album-name">${albumIconHtml(c)}#${esc(c.name)}</span>`, n = `<span class="photos-album-n">${c.count}</span>`;
  const period = albumPeriod(c.from, c.to);
  const inner = view === 'line' ? name + n
    : view === 'thumb' ? `<span class="photos-album-cover" data-photos-al-cover></span><span class="photos-album-txt">${name}<span class="photos-album-meta">${n}장${period ? ` · <span class="photos-album-span">${esc(period)}</span>` : ''}</span></span>`
    : `<span class="photos-album-cover" data-photos-al-cover></span>${name}${n}`;
  return `<div class="photos-album" data-photos-album="${esc(c.id)}"><button type="button" class="photos-album-open" data-photos-al-open="${esc(c.id)}" aria-label="#${esc(c.name)} 앨범, 사진 ${c.count}장${view === 'thumb' && period ? `, ${esc(period)}` : ''}">${inner}</button><button type="button" class="photos-album-more" data-photos-al-more="${esc(c.id)}" aria-label="#${esc(c.name)} 앨범 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button></div>`;
}
function renderAlbums() { return keepPhotoMenus(() => renderAlbumsNow()); }
function renderAlbumsNow() {
  io?.disconnect();
  const g = listGate();
  if (g) { body.innerHTML = g; return; }
  if (!tags) {
    if (tagsFailed && !tagsLoading) { body.innerHTML = `<p class="photos-muted">${esc(tagsFailed)} <button type="button" class="mini" data-photos-al-retry>다시</button></p>`; return; }
    body.innerHTML = waitHtml({rows:3, h:72});
    const r = run; loadTags().then(() => { if (current(r) && tab === 'albums') renderAlbums(); });
    return;
  }
  if (album && !cardOf(album)) album = null;
  syncAlbumLayer();
  if (!album) {
    const list = cards().filter(c => hitText(c.name)), view = albumView();
    paintTools();
    body.innerHTML = `<div class="photos-albums" data-photos-albums data-view="${view}">${list.map(c => albumRowHtml(c, view)).join('')}</div>${photoQ && !list.length && cards().length ? findNoneHtml('맞는 앨범이 없어요.') : ''}`;
    for (const c of list) {
      const slot = body.querySelector(`[data-photos-album="${CSS.escape(c.id)}"] [data-photos-al-cover]`);
      if (slot && c.cover) slot.append(odPhotoElement({kind:'od', source:'onedrive', key:c.cover, id:c.cover, day:''}, 'small', {label:'', rt, retry:false}));
      else if (slot && c.phoneCover && phoneUsable()) slot.append(phone.element({phoneId:phoneIdOfKey(c.phoneCover)}, 'small'));
    }
    paintSelect();
    return;
  }
  paintTools();
  const c = cardOf(album);
  if (aFor !== album) { body.innerHTML = waitHtml({rows:3, h:72}); loadAlbum(album); return; }
  body.innerHTML = `<p class="photos-fx-here photos-al-head"><button type="button" class="mini" data-photos-al-back aria-label="앨범 목록으로">‹ 앨범</button><b>${albumIconHtml(c)}#${esc(c.name)}</b> · ${aLoading ? c.count : aItems.length}장<button type="button" class="photos-album-more" data-photos-al-more="${esc(c.id)}" aria-label="#${esc(c.name)} 앨범 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button></p>`;
  if (aLoading) { body.insertAdjacentHTML('beforeend', waitHtml({rows:2, h:72})); return; }
  if (aFailed) { body.insertAdjacentHTML('beforeend', `<p class="photos-muted">사진을 읽지 못했어요: ${esc(aFailed)} <button type="button" class="mini" data-photos-al-retry>다시</button></p>`); return; }
  if (!aItems.length) { body.insertAdjacentHTML('beforeend', emptyHtml()); paintSelect(); return; }
  const grid = newGrid(); aItems.forEach((item, i) => { if (photoHit(item)) grid.append(cell(item, i)); }); body.append(grid);
  if (!grid.childElementCount) body.insertAdjacentHTML('beforeend', findNoneHtml());
  paintSize(); paintSelect();
}
function syncAlbumLayer() {
  const inside = tab === 'albums' && !!album;
  // NAV-PC앞뒤통일: › (or the browser's forward) over an entry left by back opens the same album / chip again (reopen).
  const reopenId = album;
  if (inside && !albumLayer) albumLayer = window.KPTURouter?.layer?.open('photos-album', {reopen:() => openAlbum(reopenId), close:() => { albumLayer = null; select.stop(); album = null; renderAlbums(); return true; }}) || null;
  if (!inside && albumLayer) { const l = albumLayer; albumLayer = null; l.close(); }
}
function openAlbum(id) { select.stop(); album = id; aFor = null; renderAlbums(); window.scrollTo?.(0, 0); }
async function newAlbum(items = null) {
  if (busy) return null;
  const raw = await askName('새 앨범 이름'); if (raw === null) return null;
  const name = cleanTagName(raw);
  if (!name) { notify('앨범 이름은 1~40자, 띄어쓰기·# 없이 써 주세요.', {error:true}); return null; }
  await loadTags();
  const same = (tags || []).find(t => sameTag(t.name, name));
  busy = true;
  try {
    const tag = same || await createPhotoTag(name, rt);
    if (!same) tags = [...(tags || []), tag];
    if (items?.length) await tagItems(tag, items, {quiet:true});
    if (!items) notify(`#${tag.name} 앨범을 만들었어요`);
    return tag;
  } catch { notify('앨범을 만들지 못했어요.', {error:true}); return null; }
  finally { busy = false; if (tab === 'albums') renderAlbums(); else paintSelect(); }
}
async function tagItems(tag, all, {quiet = false} = {}) {
  // 구글 드라이브 사진은 아직 앨범에 넣지 않는다(앨범 표는 원드라이브·폰 사진만 안다).
  const list = all.filter(it => it.kind !== 'gdrive');
  if (list.length < all.length) notify('구글 드라이브 사진은 아직 앨범에 못 넣어요.');
  if (!list.length) return false;
  const fresh = list.filter(it => !links.some(l => l.tag_id === tag.id && l.item_key === it.key)).slice(0, 200);
  let ok = true;
  try {
    if (fresh.length) await addPhotoTagItems(tag.id, fresh, rt);
    links = [...links, ...fresh.map(it => ({tag_id:tag.id, source:it.source === 'phone' ? 'phone' : 'onedrive', item_key:it.key, taken_day:it.day || null}))];
    select.stop(); paintSelect(); aFor = null;
    notify(`${list.length}장을 #${tag.name} 앨범에 넣었어요${list.length > 200 ? ' (한 번에 200장까지)' : ''}`);
  } catch { notify('앨범에 넣지 못했어요.', {error:true}); ok = false; }
  if (!quiet && tab === 'albums') renderAlbums();
  return ok ? {status:'restored'} : {status:'failed', message:'앨범에 다시 넣지 못했어요.'};
}
async function untagPicked(from = pickedItems()) {
  const c = cardOf(album), list = from; if (!c || !list.length || busy) return;
  busy = true;
  try {
    const keys = list.map(x => x.key), phoneKeys = list.filter(x => x.kind === 'phone').map(x => x.key), odKeys = list.filter(x => x.kind !== 'phone').map(x => x.key);
    if (odKeys.length) await removePhotoTagItems(c.id, odKeys, rt);
    if (phoneKeys.length) await removePhotoTagItems(c.id, phoneKeys, rt, 'phone');
    const gone = new Set(keys);
    links = links.filter(l => !(l.tag_id === c.id && gone.has(l.item_key))); aItems = aItems.filter(x => !gone.has(x.key));
    select.stop(); for (const it of list) photoStripDrop(it.id);
    notify(`${keys.length}장을 #${c.name} 앨범에서 뺐어요`, {ms:UNDO_MS, label:`앨범에서 빼기 ${keys.length}장`, undo:() => tagItems({id:c.id, name:c.name}, list)});
  } catch { notify('앨범에서 빼지 못했어요.', {error:true}); }
  finally { busy = false; renderAlbums(); }
}
async function renameAlbum(id) {
  const c = cardOf(id); if (!c || busy) return;
  const raw = await askName('앨범 이름', c.name); if (raw === null) return;
  const name = cleanTagName(raw);
  if (!name) return notify('앨범 이름은 1~40자, 띄어쓰기·# 없이 써 주세요.', {error:true});
  if ((tags || []).some(t => t.id !== id && sameTag(t.name, name))) return notify('같은 이름의 앨범이 이미 있어요.', {error:true});
  busy = true;
  try { await renamePhotoTag(id, name, rt); tags = tags.map(t => (t.id === id ? {...t, name} : t)); notify('이름을 바꿨어요'); }
  catch { notify('이름을 바꾸지 못했어요.', {error:true}); }
  finally { busy = false; renderAlbums(); }
}
async function deleteAlbum(anchor, id) {
  const c = cardOf(id); if (!c || busy) return;
  if (!await askConfirm(anchor, {text:`#${c.name} 앨범을 삭제할까요?`, note:'사진은 원드라이브에 그대로 남아요.', ok:'삭제', danger:true})) return;
  busy = true;
  try { await deletePhotoTag(id, rt); tags = tags.filter(t => t.id !== id); links = links.filter(l => l.tag_id !== id); if (album === id) album = null; notify('앨범을 삭제했어요'); }
  catch { notify('앨범을 삭제하지 못했어요.', {error:true}); }
  finally { busy = false; renderAlbums(); }
}
function albumClick(b) {
  if (b.matches('[data-photos-al-open]')) { openAlbum(b.dataset.photosAlOpen); return true; }
  if (b.matches('[data-photos-al-more]')) { albumMenu.open(b); return true; }
  if (b.matches('[data-photos-al-new]')) { newAlbum(); return true; }
  if (b.matches('[data-photos-al-back]')) { if (albumLayer) { const l = albumLayer; albumLayer = null; l.close(); } select.stop(); album = null; renderAlbums(); return true; }
  if (b.matches('[data-photos-al-retry]')) { tagsFailed = ''; renderAlbums(); return true; }
  return false;
}

// ---- [사람](PHOTO-사람 ③-1, 요청 3652번): 화면은 photo-people.js 한 곳. 여기는 보기 상자에 넣고 뺄지와 사진 칸·크게 보기를 이어 주는 것만. ----
// 폰 앱이고 서버 허용(photo_people)이 있을 때만 있다. 허용은 서버가 다시 막는다(표 정책). 아직 모르면(null) 넣지 않는다.
let uItems = [];
const people = createPeopleLink({allowed:() => featuresNow(rt), hasPhone:() => phone.available(), asked, body, q:() => (photoQ ? photoQRaw : ''), redraw:() => photoStripRefresh(), again:() => { askContent({again:true}); askWords(); repaintShown(); },
  create:m => m.createPhotoPeople({rt, phone, gone:it => hidden.has(it.id), host:body, newGrid, cell, notify, items:() => uItems, setItems:list => { uItems = list; }, shown:() => tab === PEOPLE_TAB,
    finding:() => !!photoQ, hit:hitText, onStage:() => { select.stop(); paintSelect(); paintTools(); },
    phoneOf:item => { const p = mediaOrder(item)[0]; return p?.kind === 'phone' ? p : null; }, viewing:() => photoStripOpen(), redraw:() => photoStripRefresh(),
    openPerson:id => { closePhotoStrip({restore:false}); setTab(PEOPLE_TAB); people.now.open(id); }})});
// [지도]는 늘 있는 보기다. 전체 기능이 없다는 답을 받은 작업공간에서만 뺀다(아직 모르면 그대로 — 막는 것은 서버다).
function paintMapOption() {
  const sel = h$('[data-photos-view]'), old = sel.querySelector(`option[value="${MAP_TAB}"]`), off = placeView.denied();
  if (off) old?.remove();
  else if (!old) { sel.querySelector('option[value="folders"]').before(new Option(TAB_TEXT[MAP_TAB], MAP_TAB)); if (tab === MAP_TAB || inPlaces(tab)) sel.value = MAP_TAB; }
}
function paintPeopleOption() {
  const sel = h$('[data-photos-view]'), old = sel.querySelector(`option[value="${PEOPLE_TAB}"]`), on = people.on();
  if (on && !old) sel.querySelector('option[value="trash"]').before(new Option(PEOPLE_TAB_TEXT, PEOPLE_TAB));
  else if (!on && old) old.remove();
  if (on && tab === PEOPLE_TAB) sel.value = tab;
}
// 처음 들어올 때 허용 목록을 받는다(메뉴가 이미 물었으면 그 답). 답이 늦으면 온 뒤 보기 상자를 맞추고, 미뤄 둔 찾기를 한다.
function knowPeople() { const o = owner; return hasFeature(rt, PEOPLE_FEATURE).then(() => { if (o !== ownerScope(rt)) return; people.learn(); paintPeopleOption(); paintAlikeOption(); if ((tab === PEOPLE_TAB || oldShotsWanted() || filter === ALIKE_FILTER) && !entering) render(); else if (tab === MAP_TAB && !entering) render(); else if (photoQ) { askContent({again:true}); askWords(); } }); }
function renderPeople() {
  io?.disconnect();
  if (!people.on()) { if (entering || !people.known) body.innerHTML = waitHtml({rows:4, h:72}); else { setTab('all'); window.KPTURouter?.setPlace?.('photos', {tab:null}); } return; } // 주소로 들어온 tab=people도 지운다
  if (!phoneUsable()) { body.innerHTML = phoneAskHtml(); return; }
  if (people.failed) { body.innerHTML = failHtml({retry:'data-photos-people-retry'}); return; }
  if (people.now) { people.now.render(); return; }
  body.innerHTML = waitHtml({rows:4, h:72});
  void people.need().then(() => { if (tab === PEOPLE_TAB) render(); });
}

// ---- 비슷한 사진 정리(PHOTO-더하기 P4b, 요청 4180번 ②): 화면은 photo-alike.js 한 곳. 여기는 거르기 줄을 넣고 뺄지와 ★·앨범·지우기 길을 이어 주는 것만. ----
// 운영자 작업공간만(서버 허용 photo_people, 요청 5071번). 허용을 아직 모르면(null) 줄을 넣지 않고, 저장된 거르기가 alike면 답이 올 때까지 기다린다.
let alike = null, alikeLoad = null, alikeFailed = false;
const alikeOn = () => !!featuresNow(rt)?.includes(PEOPLE_FEATURE);
const alikeShown = () => tab === 'all' && filter === ALIKE_FILTER;
function paintAlikeOption() {
  const sel = h$('[data-photos-filter]'), old = sel.querySelector(`option[value="${ALIKE_FILTER}"]`), on = alikeOn() && tab === 'all';
  if (on && !old) sel.append(new Option(FILTER_TEXT[ALIKE_FILTER], ALIKE_FILTER));
  else if (!on && old) old.remove();
  sel.value = tab === 'all' || filter !== ALIKE_FILTER ? filter : 'all';
}
function renderAlike() {
  io?.disconnect();
  if (!people.known || entering) { body.innerHTML = waitHtml({rows:4, h:72}); return; }
  if (!alikeOn()) { h$('[data-photos-filter]').value = 'all'; setFilter('all'); return; } // 허용이 없는 작업공간에 남은 값은 전체로
  if (alikeFailed) { body.innerHTML = failHtml({retry:'data-photos-alike-retry'}); return; }
  if (alike) { alike.render(); return; }
  body.innerHTML = waitHtml({rows:4, h:72});
  alikeLoad ||= import('./photo-alike.js').then(m => {
    // 지킴(★·앨범)은 그릴 때와 [나머지 삭제]를 누를 때마다 서버에서 다시 읽는다(readHeld — 못 읽으면 지우지 않는다).
    // 지우기는 폰 사진 지우기 길만(폰 확인 창·폰 휴지통): 같은 사진의 원드라이브 사본은 건드리지 않는다(두 갈래 '모두 지우기'를 내지 않음 — 사본 쪽 ★·앨범을 여기서는 알 수 없다).
    alike = m.createPhotoAlike({rt, phone, host:body, held:readHeld, hide:hideArg, trash:(anchor, list) => trashPhonePicked(list.filter(x => x.kind === 'phone'), anchor), say:text => notify(text, {error:true}), shown:alikeShown});
  }, () => { alikeFailed = true; }).then(() => { alikeLoad = null; if (alikeShown()) render(); });
}

// ---- 메뉴(공용 anchored-menu.js, 모양은 원드라이브 아이콘 메뉴와 같은 od-link-menu). PC 우클릭은 context-menu.js가 ⋯를 눌러 누른 자리에 연다. ----
const menuBtn = (attr, label, cls = '') => `<button type="button" ${attr}${cls ? ` class="${cls}"` : ''}>${label}</button>`;
// S53-10 메뉴 모양 통일: 폴더 ⋯ [지우기]는 늘 맨 아래. 지금 못 지우면 흐리게(aria-disabled) — 누르면 이유 한 줄만(offPressed).
const delBtn = (attr, off) => menuBtn(off ? `${attr} aria-disabled="true" data-off="${off}"` : attr, FOLDER_ROW_LABEL.delete, 'od-link-danger');
// V91-MU1 ③ 폴더 줄 ⋯ 한 표(folder-row-menu.mjs): 칸 HTML을 표 순서(열기·새 폴더·이름 바꾸기·폴더로 옮기기…·색 선택… — 곁 항목 — 삭제)로 잇는다. 빈 칸은 빠짐.
const folderMenuRowsHtml = parts => FOLDER_ROW_ORDER.flatMap(k => (k === 'top' || k === 'side' ? parts[k] || [] : [parts[k] || ''])).join('');
function offPressed(b) {
  const off = b?.dataset?.off;
  if (!off) return false;
  // 'pm-<출처>' = 사진 한 장 ⋯ [지우기](S53-12), 나머지는 폴더 ⋯ 코드(FOLDER_DELETE_OFF).
  notify(FOLDER_DELETE_OFF[off] || (off.startsWith('pm-') ? photoOffWhy('delete', off.slice(3)) : '') || '지금은 삭제할 수 없어요');
  return true;
}
// FOLDER-순서·색 ③-2: 사진 폴더(원드라이브·구글 드라이브) ⋯ 메뉴의 [색 고르기…][위로][아래로]. 값은 서버 app_folder_prefs에만 적고 클라우드의 실제 폴더는 바뀌지 않는다(이 앱에서만 보임).
const lookMode = {od: createColorMode(), gd: createColorMode()};
const sibsOf = (src, id) => { const t = src === 'gd' ? gdTree() : tree, f = photoFolderById(t, id); return f ? photoSubfolders(t, f.parent_id).map(x => x.id) : []; };
const lookColor = () => menuBtn('data-fl-act="color"', FOLDER_ROW_LABEL.color);
function lookOrder(src, id) {
  const sib = sibsOf(src, id), i = sib.indexOf(id);
  return (i > 0 ? menuBtn('data-fl-act="up"', '위로') : '') + (i >= 0 && i < sib.length - 1 ? menuBtn('data-fl-act="down"', '아래로') : '');
}
async function lookSave(job, failText) { try { await job(); } catch { notify(`${failText} 잠시 뒤 다시 해 주세요.`, {error:true}); } }
// 메뉴 항목이 색·순서 것이면 처리하고 true.
function lookAction(src, b, id, trigger, menu) {
  const picked = lookMode[src].pick(id, b);
  if (picked !== undefined) { void lookSave(() => folderLook.setColor(rt, src, id, picked), '폴더 색을 저장하지 못했어요.'); return true; }
  const act = b.dataset.flAct;
  if (act === 'color') { lookMode[src].begin(id, trigger, menu); return true; }
  if (act === 'up' || act === 'down') { void lookSave(() => folderLook.step(rt, src, sibsOf(src, id), id, act === 'up' ? -1 : 1), '폴더 순서를 저장하지 못했어요.'); return true; }
  return false;
}
const folderMenu = createAnchoredMenu({id:'photosFolderMenu', className:'od-link-menu', label:'폴더 메뉴', historyKey:'kptuPhotosFolderMenu',
  key:t => t.dataset.photosFxMore || t.dataset.photosFolder || '', onClose:() => lookMode.od.onClose(), // PCM5: ⋯ 없는 줄은 줄 자체가 메뉴 주인
  render:id => {
    if (lookMode.od.active(id)) return colorChoiceHtml(folderLook.color('od', id));
    const top = id === tree?.top?.id, can = od.canDelete;
    // FOLDER-나무새기준 ⑦: 폰 나무에는 스위치 줄이 없고 켜기·끄기는 이 메뉴 맨 위(원드라이브 전체 보기일 때만, 지금처럼 서버 folder-toggle).
    const sw = tree?.whole && !top && !treeWide() ? menuBtn('data-fm-sw', photoFolderById(tree, id)?.enabled === false ? '켜기(사진에 보이기)' : '끄기(사진에 안 보이기)') : '';
    // UI-폴더누르기한규칙·UI-폴더이름펼치기(11/24): 폰 나무 이름 누르기도 펼치기·접기만이라 들어가기는 이 메뉴 첫 줄(PC·폰 모두).
    const enter = !top ? menuBtn('data-fm-enter', FOLDER_ENTER_LABEL) : '';
    return folderMenuRowsHtml({open: enter, newFolder: can ? menuBtn('data-fm-new', FOLDER_ROW_LABEL.newFolder) : '', rename: !top && can ? menuBtn('data-fm-rename', FOLDER_ROW_LABEL.rename) : '',
      move: !top && can ? menuBtn('data-fm-move', FOLDER_ROW_LABEL.move) : '', color: !top ? lookColor() : '', side: [sw, !top ? lookOrder('od', id) : ''],
      delete: delBtn('data-fm-delete', folderDeleteOff('od', {top, can}))}) + (can ? '' : '<p class="od-link-status">바꾸려면 원드라이브를 다시 연결해 주세요</p>');
  },
  onAction:(b, {id, trigger}) => {
    if (offPressed(b)) return;
    if (lookAction('od', b, id, trigger, folderMenu)) return;
    if (b.matches('[data-fm-enter]')) return menuEnter('o', id, goFolder);
    if (b.matches('[data-fm-sw]')) return toggleFolder(id);
    if (b.matches('[data-fm-new]')) return newFolder(id);
    if (b.matches('[data-fm-rename]')) return renameFolder(id);
    if (b.matches('[data-fm-move]')) return openPick(trigger, {kind:'folder', id});
    if (b.matches('[data-fm-delete]')) return deleteFolder(trigger, id);
  }});
// ⋯ [이 폴더로 들어가기]: PC 나무는 그 폴더로, 폰 첫 화면 나무는 돌아올 자리를 기억하고 그 폴더만(fxFocus).
const menuEnter = (kind, id, go) => (!treeWide() && fxTreeShown() ? fxFocus(fxKey(kind, id)) : go(id));
// PHOTO-폴더스위치 ③: 폰 폴더 ⋯ 메뉴(원드라이브 폴더 메뉴와 같은 모양·같은 항목 순서). 앱 0.4.1+만.
const phoneFolderMenu = createAnchoredMenu({id:'photosPhoneFolderMenu', className:'od-link-menu', label:'폰 폴더 메뉴', historyKey:'kptuPhotosPhoneFolderMenu',
  key:t => t.dataset.photosPfMore || t.dataset.photosPf || '',
  render:id => {
    const f = phoneNodeOf(id), can = phoneOps() && !!f, mov = can && isPhoneMovable(id);
    const sw = phoneSw() && f && !f.pending && !f.group && !treeWide() ? menuBtn('data-pfm-sw', phoneOff.has(id) ? '켜기(사진에 보이기)' : '끄기(사진에 안 보이기)') : '';
    // UI-폴더누르기한규칙·UI-폴더이름펼치기(11/24): 폴더 줄에는 ⋯가 늘 있고 첫 줄이 들어가기(앱이 옛 판이면 이 항목 + 켜기·끄기뿐).
    // 경로에서 만든 묶음 줄(사진이 직접 없음)은 들어갈 사진이 없어 들어가기·켜기·끄기가 없다(PHOTO-폰폴더나무).
    const enter = f && !f.group ? menuBtn('data-pfm-enter', FOLDER_ENTER_LABEL) : '';
    if (!phoneOps()) return enter + sw;
    return folderMenuRowsHtml({open: enter, newFolder: can ? menuBtn('data-pfm-new', FOLDER_ROW_LABEL.newFolder) : '', rename: mov ? menuBtn('data-pfm-rename', FOLDER_ROW_LABEL.rename) : '',
      move: mov && !f.pending ? menuBtn('data-pfm-move', FOLDER_ROW_LABEL.move) : '', side: [sw],
      delete: f ? delBtn('data-pfm-delete', folderDeleteOff('phone', {ops: phoneOps(), trashable: !!f.pending || isPhoneTrashable(id)})) : ''}) + (mov || !can ? '' : '<p class="od-link-status">DCIM·Pictures 아래 폴더만 이름·위치를 바꿀 수 있어요</p>');
  },
  onAction:(b, {id, trigger}) => {
    if (offPressed(b)) return;
    if (b.matches('[data-pfm-enter]')) return menuEnter('p', id, goPhoneFolder);
    if (b.matches('[data-pfm-sw]')) return togglePhoneFolder(id);
    if (b.matches('[data-pfm-new]')) return newPhoneFolder(id);
    if (b.matches('[data-pfm-rename]')) return renamePhoneFolder(trigger, id);
    if (b.matches('[data-pfm-move]')) return openPick(trigger, {kind:'phfolder', id});
    if (b.matches('[data-pfm-delete]')) return trashPhoneFolder(trigger, id);
  }});
// S46-24 ④: 구글 드라이브 폴더 ⋯ = 새 하위 폴더·이름 바꾸기·지우기(드라이브 휴지통, 확인 한 번).
const gdEnterBtn = id => (treeWide() && id !== GDRIVE_TOP ? menuBtn('data-gfm-enter', FOLDER_ENTER_LABEL) : ''); // UI-폴더누르기한규칙: PC 나무 누르기는 펼침만이라 들어가기는 이 메뉴
const gdFolderMenu = createAnchoredMenu({id:'photosGdFolderMenu', className:'od-link-menu', label:'구글 드라이브 폴더 메뉴', historyKey:'kptuPhotosGdFolderMenu',
  key:t => t.dataset.photosGfMore || t.dataset.photosGf || '', onClose:() => lookMode.gd.onClose(),
  render:id => (lookMode.gd.active(id) ? colorChoiceHtml(folderLook.color('gd', id)) : gdUsable() ? folderMenuRowsHtml({open: gdEnterBtn(id), newFolder: menuBtn('data-gfm-new', FOLDER_ROW_LABEL.newFolder), rename: menuBtn('data-gfm-rename', FOLDER_ROW_LABEL.rename), color: lookColor(), side: [lookOrder('gd', id)], delete: delBtn('data-gfm-delete', '')}) : '<p class="od-link-status">구글 드라이브 · <span class="photos-gd-state">권한 없음</span></p>' + gdEnterBtn(id) + lookItems('gd', id) + delBtn('data-gfm-delete', folderDeleteOff('gd', {can: false}))),
  onAction:(b, {id, trigger}) => {
    if (offPressed(b)) return;
    if (lookAction('gd', b, id, trigger, gdFolderMenu)) return;
    if (b.matches('[data-gfm-enter]')) return goGdFolder(id);
    if (b.matches('[data-gfm-new]')) return gdNewFolder(id);
    if (b.matches('[data-gfm-rename]')) return gdRenameFolder(id);
    if (b.matches('[data-gfm-delete]')) return gdTrashFolder(trigger, id);
  }});
// 구글 드라이브 칩이 '권한 없음'일 때 누르면: 이유(작은 글자) + [구글 드라이브 다시 연결](자료실과 같은 연결) 또는 [다시].
// AUTH-다시연결입구(사용자 12/11 "다시 연결은 어디서 해?"): 연결이 멀쩡해도 [가져올 곳] 맨 아래 [구글 드라이브 연결 설정]으로 이 메뉴가 열린다 —
// 상태 '연결됨' 한 줄 + [구글 드라이브 다시 연결](같은 drive-start, 어느 권한 창구로 갈지는 서버가 운영자 기능으로 고른다).
const gdMenu = createAnchoredMenu({id:'photosGdMenu', className:'od-link-menu', label:'구글 드라이브', historyKey:'kptuPhotosGdMenu',
  key:() => 'gd',
  render:() => !gd.problem ? `<p class="od-link-status">구글 드라이브 · <span class="photos-gd-state">연결됨</span></p>` + menuBtn('data-gdm-reconnect', connectText('gdrive', 'reconnect').button) : `<p class="od-link-status">구글 드라이브 · <span class="photos-gd-state">${gdriveLinkMode(gd.problem) === 'none' ? '연결 전' : gdReconnectable() ? '권한 없음' : '못 읽음'}</span><br><small class="photos-gd-why">${esc(gdriveErrorText({message:gd.problem}))}</small></p>`
    + (gdriveLinkMode(gd.problem) ? menuBtn('data-gdm-reconnect', connectText('gdrive', gdriveLinkMode(gd.problem)).button) : menuBtn('data-gdm-retry', '다시')) + menuBtn('data-gdm-off', sources.gdrive ? '구글 드라이브 끄기' : '구글 드라이브 켜기'),
  onAction:b => {
    if (b.matches('[data-gdm-reconnect]')) return gdReconnectGo();
    if (b.matches('[data-gdm-retry]')) return gdRetry();
    if (b.matches('[data-gdm-off]')) return toggleSourceName('gdrive');
  }});
// S48-56: 사진 우클릭 메뉴의 [별표]·[공유]·[다운로드]·[일기에 넣기](휴지통은 없음, 동영상은 [다운로드]만). 이름은 공용 목록(photo-menu-items.mjs) 하나.
function sendMenuBtns(id) {
  const it = (shownList() || []).find(x => x.id === id);
  if (tab === 'trash' || !it) return [];
  // [다운로드]: 고르기 아래 줄과 같은 규칙(actAvail 'down')에, 대상이 모두 폰 사진이면(이미 이 폰에 있음) 뺀다.
  const group = menuGroup(it), down = group.some(x => x.kind !== 'phone') && !actAvail('down', group).disabled ? menuBtn('data-pm-down', PHOTO_ACT_TEXT.download) : '';
  if (it.video) return [down];
  return [String(id).startsWith('gd:') ? '' : menuBtn('data-pm-star', PHOTO_ACT_TEXT.star), canShare() || wideShare() ? menuBtn('data-pm-share', PHOTO_ACT_TEXT.share) : '', down, menuBtn('data-pm-diary', PHOTO_ACT_TEXT.diary), lifeShown() ? menuBtn('data-pm-plant', PHOTO_ACT_TEXT.plant) : '', recordOn() ? menuBtn('data-pm-record', PHOTO_ACT_TEXT.record) : '', ...['locPut', 'locSet', 'locDel'].map(x => (actAvail(x, group).hidden ? '' : menuBtn(`data-pm-loc="${x}"`, PHOTO_ACT_TEXT[x])))];
}
// 고른 사진 위에서 연 메뉴는 고른 것 모두, 아니면 그 사진 하나.
const menuGroup = it => (select.active && select.has(it.id) ? pickedItems() : [it]);
const photoMenu = createAnchoredMenu({id:'photosPhotoMenu', className:'od-link-menu', label:'사진 메뉴', historyKey:'kptuPhotosPhotoMenu',
  key:t => t.dataset.photosId || '',
  // S53-12 메뉴 모양 통일: [지우기]는 늘 맨 아래 같은 자리. 지금 못 지우면(구글 권한 없음·폰 앱이 지우기를 모름·원드라이브 쓰기 권한 없음) 흐리게, 누르면 이유 한 줄.
  //   휴지통 칸에서는 예전처럼(원드라이브·폰 사진만 — 구글 사진은 휴지통 칸에 없음).
  render:id => {
    const gdItem = String(id).startsWith('gd:'), phItem = String(id).startsWith('ph:'), inTrash = tab === 'trash';
    const kind = gdItem ? 'gdrive' : phItem ? 'phone' : 'od', canDel = gdItem ? gdUsable() : phItem ? phone.state().trash : od.canDelete;
    const del = inTrash ? (!gdItem && (od.canDelete || phone.state().trash) ? menuBtn('data-pm-delete', '삭제', 'od-link-danger') : '') : delBtn('data-pm-delete', canDel ? '' : `pm-${kind}`);
    return gdItem ? [menuBtn('data-pm-select', PHOTO_ACT_TEXT.select), ...sendMenuBtns(id), gdUsable() && !inTrash ? [menuBtn('data-pm-rename', '이름 바꾸기…'), menuBtn('data-pm-move', '폴더로 옮기기…'), menuBtn('data-pm-info', PHOTO_ACT_TEXT.info)].join('') : '<p class="od-link-status">구글 드라이브 · <span class="photos-gd-state">권한 없음</span></p>', del].join('')
      : [menuBtn('data-pm-select', PHOTO_ACT_TEXT.select), ...sendMenuBtns(id), (phItem ? phoneOps() : od.canDelete) && !inTrash ? menuBtn('data-pm-move', '폴더로 옮기기…') : '', menuBtn('data-pm-tag', '앨범에 넣기…'), (phItem ? phone.canMeta() : od.canDelete) && !inTrash ? menuBtn('data-pm-info', PHOTO_ACT_TEXT.info) : '', del].join('');
  },
  onAction:(b, {trigger}) => {
    if (offPressed(b)) return;
    const it = itemOf(trigger); if (!it) return;
    const group = menuGroup(it);
    if (b.matches('[data-pm-select]')) { if (!select.active) startSelect(it); else { for (const id of cellIds(it.id)) select.add(id); paintSelect(); } return; }
    // S48-56: 우클릭 [별표]·[공유]·[일기에 넣기] = 고른 사진 아래 줄과 같은 동작(고르지 않은 사진이면 그 한 장만 골라서).
    // SHARE-노트로(2026-11-28 사용자 결정): 사진 '업데이트로 보내기'(잊지 말기로 보냄)는 없앴다.
    if (b.matches('[data-pm-star],[data-pm-share],[data-pm-diary],[data-pm-plant],[data-pm-record]')) {
      if (!select.active || !select.has(it.id)) { select.stop(); select.start([it.id], it.id); paintSelect(); }
      if (b.matches('[data-pm-star]')) return starPicked();
      if (b.matches('[data-pm-share]')) return shareButton(trigger);
      if (b.matches('[data-pm-plant]')) return toPlant(sendablePicked(), trigger, {fromPick:true});
      if (b.matches('[data-pm-record]')) return toRecord(sendablePicked(), trigger, {fromPick:true});
      return sendPickedTo('diary', trigger);
    }
    // 받기는 고르기를 바꾸지 않고 아래 줄 [다운로드]와 같은 길로.
    if (b.matches('[data-pm-down]')) return downloadPicked(group);
    if (b.matches('[data-pm-rename]')) return gdRenamePhoto(it);
    if (b.matches('[data-pm-move]')) return openPick(trigger, {kind:'photos', ids:group.map(x => x.id)});
    if (b.matches('[data-pm-tag]')) return openPick(trigger, {kind:'tag', items:group});
    // S48-60 PHOTO-정보고치기: 찍은 시각·위치(폰 사진 앱 0.4.15+, S50-31 원드라이브·구글 드라이브). 고친 뒤 목록을 새로 읽는다(순서가 바뀜).
    if (b.matches('[data-pm-loc]')) return placeView.act(b.dataset.pmLoc, group, trigger);
    if (b.matches('[data-pm-info]')) return openInfo(trigger, group);
    if (b.matches('[data-pm-delete]')) { if (!select.active || !select.has(it.id)) { select.stop(); select.start([it.id], it.id); } return deletePicked(trigger); }
  }});
// S48-60 PHOTO-정보고치기 → S49-18 PHOTO-정보수정버튼: 고른 사진 아래 줄 [정보수정](폰 사진, 앱 0.4.15+; ⋯ 메뉴는 없앰). PC 우클릭 사진 메뉴에도 같은 항목.
// 고친 뒤 폰 목록을 새로 읽는다(찍은 시각이 바뀌면 순서가 바뀜).
// S50-31 ②: 원드라이브(쓰기 권한 있을 때)·구글 드라이브(쓸 수 있을 때) 사진도 — PC에서도 보인다(폰 사진은 폰 앱 0.4.15+에서만). JPEG만 고치는 판단은 서버가 한다.
// S73-129: '찾는 말'은 서버 표라 폰 앱 판·원드라이브 지우기 권한과 상관없이 모든 출처 사진에 연다(찍은 날·위치 줄만 그 조건).
const canInfo = list => tab !== 'trash' && list.some(x => !!wordTarget(x) || (x.kind === 'phone' && phone.canMeta()) || (x.kind === 'od' && od.canDelete) || (x.kind === 'gdrive' && gdUsable()));
// ---- S71-62 PHOTO-설명 ----
const descAsked = new Set();
// 크게 보기에서 처음 보는 구글 드라이브 사진의 설명을 한 번 읽는다(이 화면 메모리, 실패하면 다음에 다시).
function descFetch(item) {
  if (item?.kind !== 'gdrive' || !item.gdId || !gdUsable() || descById.has(item.gdId) || descAsked.has(item.gdId)) return;
  const id = item.gdId, who = owner;
  descAsked.add(id);
  gdDescGet(rt, id).then(d => {
    if (who !== owner) return;
    descById.set(id, typeof d?.description === 'string' ? d.description : '');
    if (descById.get(id)) photoStripRefresh();
  }, () => { descAsked.delete(id); });
}
function descSaved(done) {
  for (const d of done || []) if (typeof d?.id === 'string') descById.set(d.id, typeof d.description === 'string' ? d.description : '');
  if (done?.some(d => !d.read)) { photoStripRefresh(); if (photoQ) repaintShown(); }
}
function openDesc(trigger, group, mode) {
  const list = group.filter(x => x.kind === 'gdrive' && gdUsable());
  if (!list.length) return undefined;
  const one = list[0];
  return void import('./photo-desc.js').then(m => m.openPhotoDesc(trigger, mode === 'set' ? [one] : list, {rt, mode, owner,
    current:mode === 'set' && descById.has(one.gdId) ? descById.get(one.gdId) : undefined,
    onSaved:done => { if (mode === 'add' && done.some(d => !d.read)) { select.stop(); paintSelect(); } descSaved(done); }}))
    .catch(() => notify('설명 창을 열지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true}));
}
// S73-140: 크게 보기 정보 칸 '찾는 말' 칩 누르기 = 그 낱말로 사진 찾기. 맨 위 칸이 쓰는 같은 등록 찾기(screen-find.js)를 부르고 칸 글자도 맞춘다.
function findByWord(word) {
  const f = screenFind();
  if (f?.key === 'photos') f.apply(word, {submit:true}); else return;
  refreshScreenFind();
}
function openInfo(trigger, group) {
  return void import('./photo-info-edit.js').then(m => m.openPhotoInfo(trigger, group, {phone, rt, onWords:() => { photoStripWordsChanged(); if (photoQ) askWords({force:true}); }, onDone:() => {
    closePhotoStrip({restore:false}); // 크게 보기에서 고쳤으면 찍은 시각이 바뀌어 목록이 다시 읽히므로 닫는다(그림 편집과 같은 길)
    select.stop(); pFor = null; pItems = []; resetList(); calData.clear(); phStarItems = null; aFor = null; if (tab === 'folders') renderFolders(); else render();
  }}));
}
// FOLDER-순서·색 ③-2: 앨범 색·순서(app_photo_tags 칸 color·sort_order, 서버 함수로만 씀). 정한 앨범이 앞, 나머지는 이름순.
const albumColorMode = createColorMode();
async function albumLook(id, patch, failText) {
  if (busy) return; busy = true;
  try {
    await applyAlbumLook(rt.api, rt.context.read().workspace.id, patch);
    const by = new Map(patch.map(p => [p.id, p]));
    tags = (tags || []).map(t => { const p = by.get(t.id); return p ? {...t, ...('c' in p ? {color:p.c} : {}), ...('o' in p ? {sort_order:p.o} : {})} : t; });
  } catch { notify(`${failText} 잠시 뒤 다시 해 주세요.`, {error:true}); }
  finally { busy = false; if (tab === 'albums') renderAlbums(); }
}
const albumMenu = createAnchoredMenu({id:'photosAlbumMenu', className:'od-link-menu', label:'앨범 메뉴', historyKey:'kptuPhotosAlbumMenu',
  key:t => t.dataset.photosAlMore || '', onClose:() => albumColorMode.onClose(),
  render:id => {
    if (albumColorMode.active(id)) return colorChoiceHtml(cardOf(id)?.color ?? null);
    const ids = cards().map(c => c.id), i = ids.indexOf(id);
    return [menuBtn('data-am-rename', '이름 바꾸기'), menuBtn('data-am-act="color"', '색 선택…'), i > 0 ? menuBtn('data-am-act="up"', '위로') : '', i >= 0 && i < ids.length - 1 ? menuBtn('data-am-act="down"', '아래로') : '',
      menuBtn('data-am-delete', '삭제(사진은 그대로)', 'od-link-danger')].join('');
  },
  onAction:(b, {id, trigger}) => {
    const picked = albumColorMode.pick(id, b);
    if (picked !== undefined) return void (picked === (cardOf(id)?.color ?? null) || albumLook(id, [{id, c:picked}], '앨범 색을 저장하지 못했어요.'));
    const act = b.dataset.amAct;
    if (act === 'color') return void albumColorMode.begin(id, trigger, albumMenu);
    if (act === 'up' || act === 'down') {
      const plan = albumStepPlan(cards().map(c => c.id), id, act === 'up' ? -1 : 1, k => albumOrderOf((tags || []).find(t => t.id === k)));
      return void (plan.length && albumLook(id, plan.map(p => ({id:p.id, o:p.o})), '앨범 순서를 저장하지 못했어요.'));
    }
    if (b.matches('[data-am-rename]')) return renameAlbum(id); if (b.matches('[data-am-delete]')) return deleteAlbum(trigger, id); }});
photoMenusMade = true;
// [정렬 ▾]: 누른 자리 작은 메뉴(공용 anchored-menu). 고른 줄에 ✓. 동영상 길이는 동영상이 있을 때만.
const sortMenu = createAnchoredMenu({id:'photosSortMenu', className:'od-link-menu photos-sort-menu', label:'정렬 기준', historyKey:'kptuPhotosSortMenu',
  key:() => 'sort',
  render:() => sortChoices(filter === 'video' || shownList().some(x => x.video), sort).map(v =>
    `<button type="button" data-sort-pick="${v}" aria-pressed="${v === sort}"><span class="photos-sort-ck" aria-hidden="true">${v === sort ? '✓' : ''}</span>${esc(SORT_TEXT[v])}</button>`).join(''),
  onAction:b => setSort(b.dataset.sortPick)});
function setSort(v) {
  if (!SORT_TEXT[v] || v === sort) return;
  sort = v; savePrefs(); paintSortButton();
  select.stop(); resetList();
  fFor = null; fItems = []; pFor = null; pItems = [];
  if (aItems.length) aItems = aItems.slice().sort(sortCompare(sort));
  if (photoQ) askWords({fresh:true});
  render(); window.scrollTo?.(0, 0);
}
// 고르기 판: 넣을 앨범. 무엇을 할지는 pickFor에 둔다.
let pickFor = null;
// S69-62: 폴더로 옮기기는 아래 openFolderPick([파일] '옮길 곳' 창과 같은 창)이 맡고, 이 작은 메뉴는 넣을 앨범 고르기만 한다.
const pickMenu = createAnchoredMenu({id:'photosPickMenu', className:'od-link-menu photos-pick-menu', label:'선택', historyKey:'kptuPhotosPickMenu',
  key:() => pickFor?.kind || '',
  render:kind => (kind === 'tag' ? cards().map(c => menuBtn(`data-pick-tag="${esc(c.id)}"`, `#${esc(c.name)} <span class="photos-pick-n">${c.count}</span>`)).join('') + menuBtn('data-pick-newtag', '+ 새 앨범…') : ''),
  onAction:b => {
    const p = pickFor; pickFor = null; if (!p) return;
    if (b.dataset.pickTag) { const t = (tags || []).find(x => x.id === b.dataset.pickTag); if (t) tagItems(t, p.items); return; }
    if (b.matches('[data-pick-newtag]')) return newAlbum(p.items);
  }});
// S69-62 폴더로 옮기기 = [파일] '옮길 곳' 창 하나(folder-dest-sheet.js): 나무 누르면 펼침·선택, [새 폴더](고른 폴더 안), [여기에 옮기기]로만 옮김.
// 대상 나무만 다르다 — 원드라이브 사진 폴더(tree), 구글 드라이브(한 층씩 읽는 gdLevels, 펼칠 때 읽음), 폰 폴더(앱이 준 경로).
// 쓰는 길은 그대로(movePhotos·moveFolder·gdMovePicked·movePhonePhotos·movePhoneFolder, 새 폴더는 odFolderCreate·gdFolderCreate).
const sheetFolders = (t, src) => photoFolderRows(t, () => true).filter(r => !r.top && !gdMaking(r.id)).map((r, i) => {
  const f = photoFolderById(t, r.id);
  return {id:r.id, name:r.name, parent_id:f?.parent_id === t.top.id ? null : f?.parent_id ?? null, sort_order:i, color:folderLook.color(src, r.id), more:f?.more === true};
});
const sheetKey = (t, id) => (id && id !== t?.top?.id ? id : null);
function openFolderPick(trigger, p) {
  const anchor = trigger?.isConnected ? trigger : null, n = p.kind === 'folder' || p.kind === 'phfolder' ? 0 : (p.items || p.ids || []).length;
  const title = p.kind === 'folder' || p.kind === 'phfolder' ? '폴더 옮길 곳' : sheetTitle(n, '옮길 곳');
  if (p.kind === 'gdphotos') {
    const here = tab === 'folders' ? gdAt : undefined;
    return openFolderSheet({anchor, title, rootName:'구글 드라이브', rootIcon:treeIconHtml('gd', {className:'ft-ico'}), tag:id => (id && gdFolderInfo(id)?.enabled === false ? '꺼짐' : ''),
      folders:() => sheetFolders(gdTree(), 'gd'), current:here === undefined ? undefined : sheetKey(gdTree(), here), maybeKids:id => { const f = photoFolderById(gdTree(), id ?? GDRIVE_TOP); return !gdLevels.has(id ?? GDRIVE_TOP) || f?.more === true; },
      load:parent => gdLoadLevel(parent ?? GDRIVE_TOP),
      mkdir:gdUsable() ? async (parent, raw) => { const name = gdName(raw); if (!name) throw new Error('폴더 이름을 확인해 주세요(1~200자).'); const f = await gdFolderCreate(rt, parent ?? GDRIVE_TOP, name); await gdLoadLevel(parent ?? GDRIVE_TOP, true); return {id:f?.id || f?.gdId || '', name:f?.name || name}; } : null,
      onGo:id => gdMovePicked(p.items, id ?? GDRIVE_TOP)});
  }
  if (p.kind === 'phfolder' || p.kind === 'phphotos') {
    const pick = () => phonePickRows(phoneFolderList(), p.kind === 'phfolder' ? {moving:p.id} : {here:tab === 'folders' ? pAt : null});
    const off = new Set(pick().filter(r => r.current).map(r => r.id));
    // 나무는 열 때마다 지금 폰 폴더(+ 만든 새 폴더)로 다시 만든다 — 창 안 [새 폴더]로 만든 폴더가 바로 그 자리에 보이고 골라진다(요청 4195).
    const sheetRows = () => { const rows = pick(), ids = rows.map(r => r.id); return rows.map((r, i) => ({id:r.id, name:r.name, parent_id:ids.filter(x => x !== r.id && r.id.startsWith(x)).sort((a, b) => b.length - a.length)[0] ?? null, sort_order:i})); };
    return openFolderSheet({anchor, title, rootName:'이 폰', rootIcon:treeIconHtml('ph', {className:'ft-ico'}), allowRoot:false, rootReason:'폴더를 하나 선택해 주세요', tag:id => places.get('ph:' + id) || '',
      folders:sheetRows, rootMk:false,
      mkdir:phoneOps() ? async (parent, raw) => { if (!parent || !isPhoneTarget(parent)) throw new Error('폴더를 하나 선택해 주세요.'); const made = makePhoneFolder(parent, raw); if (tab === 'folders') renderFolders(); return made; } : null,
      blocked:id => (off.has(id) ? (p.kind === 'phfolder' ? '그곳으로는 옮길 수 없어요' : '지금 있는 곳이에요') : ''),
      onGo:id => (p.kind === 'phfolder' ? movePhoneFolder(p.anchor || trigger, p.id, id) : movePhonePhotos(p.anchor || trigger, p.items, id))});
  }
  const moving = p.kind === 'folder' ? p.id : null, skip = moving ? photoFolderSubtree(tree, moving) : new Set();
  const here = moving ? sheetKey(tree, photoFolderById(tree, moving)?.parent_id) : tab === 'folders' && at ? sheetKey(tree, at) : undefined;
  const placeOf = folderPlaceLabels([tree.top, ...tree.folders], f => odFolderPlace(tree, f));
  return openFolderSheet({anchor, title, rootName:tree.top.name || '원드라이브', rootIcon:treeIconHtml('od', {className:'ft-ico'}), tag:id => [placeOf.get(id), photoFolderById(tree, id)?.enabled === false ? '꺼짐' : ''].filter(Boolean).join(' · '),
    folders:() => sheetFolders(tree, 'od'), current:here, blocked:id => (id && skip.has(id) ? '옮기는 폴더예요' : ''),
    mkdir:od.canDelete ? async (parent, raw) => { const name = cleanPhotoFolderName(raw || ''); if (!name) throw new Error('폴더 이름을 확인해 주세요(1~200자, " * : < > ? / \\ | 없이).'); const f = await odFolderCreate(rt, parent ?? tree.top.id, name); await loadTree(true); return {id:f?.id || '', name:f?.name || name}; } : null,
    onGo:id => (moving ? moveFolder(moving, id ?? tree.top.id) : movePhotos(p.ids, id ?? tree.top.id))});
}
async function openPick(trigger, what) {
  if (busy) return;
  // 크게 보기에서 연 한 장(what.items)은 지금 목록에 없을 수 있다(그날 사진·홈에서 연 '1 / 1'). 목록에서 못 찾으면 받은 것을 쓴다.
  // 폴더를 읽는 사이 메뉴가 닫혀 누른 단추가 사라져도 [옮길 곳] 창은 연다(전에는 말없이 끝났다 — 2026-12-27 사용자 지적).
  const given = new Map((what.kind === 'photos' && what.items || []).map(x => [x.id, x])), kept = !!given.size;
  // PHOTO-폴더스위치 ③: 폰 사진만 고르면 폰 폴더로(앱 0.4.1+), 원드라이브 사진만이면 원드라이브 폴더로. 섞이면 원드라이브 사진만(다른 출처 사이 옮기기는 없음).
  if (what.kind === 'photos') {
    // S46-24 ④: 구글 드라이브 사진만 고르면 구글 드라이브 폴더로(맨 위 층을 먼저 읽음). 섞이면 구글 드라이브 사진은 뺀다.
    const gdIds = what.ids.filter(id => String(id).startsWith('gd:'));
    if (gdIds.length && gdIds.length === what.ids.length) {
      if (!gdUsable()) return notify('구글 드라이브 · 권한 없음');
      await gdLoadLevel('root');
      const byId = new Map([...shownList(), ...gdItems, ...gdFItems].map(x => [x.id, x]));
      const list = gdIds.map(id => byId.get(id) || given.get(id)).filter(Boolean);
      if (!list.length) return notify('사진을 찾지 못했어요. 다시 열어 주세요.', {error:true});
      if (!trigger.isConnected && !kept) return;
      openFolderPick(trigger, {kind:'gdphotos', items:list, anchor:trigger}); return;
    }
    if (gdIds.length) { notify('구글 드라이브 사진은 따로 선택해 옮겨 주세요.'); what = {...what, ids:what.ids.filter(id => !String(id).startsWith('gd:'))}; }
    const ph = what.ids.filter(id => String(id).startsWith('ph:')), odIds = what.ids.filter(id => !String(id).startsWith('ph:'));
    if (ph.length && !odIds.length) {
      if (!phoneOps()) return notify('폰 사진을 옮기려면 앱 새 판이 필요해요.');
      await loadPhoneFolders();
      const byId = new Map([...shownList(), ...pItems, ...aItems].map(x => [x.id, x]));
      what = {kind:'phphotos', items:ph.map(id => byId.get(id) || given.get(id)).filter(Boolean)};
      if (!what.items.length) return notify('사진을 찾지 못했어요. 다시 열어 주세요.', {error:true});
      if (!trigger.isConnected && !kept) return;
      openFolderPick(trigger, {...what, anchor:trigger}); return;
    }
    if (ph.length) notify('폰 사진은 따로 선택해 옮겨 주세요(원드라이브 사진만 옮겨요).');
    what = {...what, ids:odIds};
  }
  if (what.kind === 'phfolder') { await loadPhoneFolders(); if (!trigger.isConnected) return; openFolderPick(trigger, {...what, anchor:trigger}); return; }
  if (what.kind === 'tag') {
    const ok = what.items.filter(x => x.kind !== 'gdrive');
    if (ok.length < what.items.length) notify('구글 드라이브 사진은 아직 앨범에 못 넣어요.');
    what = {...what, items:ok};
  }
  if (what.kind === 'tag' && !what.items.length) return;
  if (what.kind === 'tag') await loadTags(); else await loadTree();
  if (what.kind === 'tag' && !tags) return notify('앨범을 읽지 못했어요.', {error:true});
  if (what.kind !== 'tag' && !tree) return notify(`폴더를 읽지 못했어요: ${treeFailed}`, {error:true});
  if (!trigger.isConnected && !kept) return;
  if (what.kind !== 'tag') { openFolderPick(trigger, what); return; }
  pickFor = what; pickMenu.open(trigger);
}

// ---- 끌어 놓기(PC): 고른 사진(또는 잡은 한 장)을 왼쪽 폴더 나무의 폴더 위에 놓으면 그 폴더로 옮긴다. ----
const DRAG_TYPE = 'application/x-kptu-photos';
body.addEventListener('dragstart', e => {
  const b = e.target.closest?.('[data-photos-open]');
  if (!b || tab !== 'folders' || !treeWide() || !od.canDelete) { if (b) e.preventDefault(); return; }
  const it = itemOf(b); if (!it) return;
  const ids = select.active && select.has(it.id) ? pickedItems().map(x => x.id) : [it.id];
  drag = null; cancelHold();
  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(ids)); e.dataTransfer.setData('text/plain', `사진 ${ids.length}장`); e.dataTransfer.effectAllowed = 'move';
  setDragGhostImage(e.dataTransfer, `사진 ${ids.length}장`, document, e);
  b.classList.add('nx-dragging');
});
body.addEventListener('dragend', e => { photoTreeHover.stop(); e.target.closest?.('[data-photos-open]')?.classList.remove('nx-dragging'); body.querySelectorAll('.nx-drop').forEach(x => x.classList.remove('nx-drop')); });
const dropRow = e => (e.dataTransfer?.types || []).includes(DRAG_TYPE) ? e.target.closest?.('[data-photos-fx-tree] [data-photos-folder]') : null;
// TREE-펼치기먼저 ④(S70-81): 끄는 중 왼쪽 나무의 닫힌 폴더 위에 0.6초 머무르면 저절로 펼친다(공용 ftHoverExpander, [파일]과 같은 값).
const photoTreeHover = ftHoverExpander(id => { if (!openSet.has(id)) { openSet.add(id); renderFolders(); } });
body.addEventListener('dragover', e => { const row = dropRow(e); const shut = row?.querySelector(':scope > [data-photos-fx-tog][aria-expanded="false"]'); photoTreeHover.over(shut ? shut.dataset.photosFxTog : '', !!shut); if (!row) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; body.querySelectorAll('.nx-drop').forEach(x => { if (x !== row) x.classList.remove('nx-drop'); }); row.classList.add('nx-drop'); });
body.addEventListener('dragleave', e => { const row = dropRow(e); if (row && !row.contains(e.relatedTarget)) row.classList.remove('nx-drop'); });
body.addEventListener('drop', e => {
  const row = dropRow(e); photoTreeHover.stop(); if (!row) return;
  e.preventDefault(); row.classList.remove('nx-drop');
  let ids = [];
  try { ids = JSON.parse(e.dataTransfer.getData(DRAG_TYPE) || '[]').filter(x => typeof x === 'string'); } catch { /* 모양이 다르면 놓지 않음 */ }
  if (ids.length) movePhotos(ids, row.dataset.photosFolder);
});
// 폰: 앨범 카드를 꾹 누르면 그 ⋯ 메뉴(PC 우클릭과 같은 메뉴). 폴더 줄은 아래 folderTouch(고르기·끌어 옮기기).
body.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || !e.isPrimary || multiTouchActive()) return;
  // 폴더 줄 꾹 누르기는 고르기(P4, 아래 folderTouch) — 이 꾹 누르기 메뉴는 앨범 카드만 남는다.
  const row = e.target.closest?.('[data-photos-album]'); if (!row || e.target.closest('.nx-more,.photos-album-more,.photos-fx-sw')) return;
  clearTimeout(rowHold?.timer);
  rowHold = {x:e.clientX, y:e.clientY, timer:setTimeout(() => {
    rowHold = null;
    const more = row.querySelector('.nx-more,.photos-album-more'); if (!more) return;
    ateClick = true; navigator.vibrate?.(12);
    const r = row.getBoundingClientRect(); window.KPTUContextMenu?.pinAt?.(more, r.left + Math.min(r.width / 2, 48), r.top + r.height / 2);
    albumMenu.open(more);
  }, HOLD_MS)};
});
body.addEventListener('pointermove', e => { if (rowHold && Math.hypot(e.clientX - rowHold.x, e.clientY - rowHold.y) > HOLD_MOVE) { clearTimeout(rowHold.timer); rowHold = null; } });
for (const t of ['pointerup', 'pointercancel']) body.addEventListener(t, () => { if (rowHold) { clearTimeout(rowHold.timer); rowHold = null; } });
body.addEventListener('click', e => { if (ateClick && e.target.closest?.('[data-photos-folder],[data-photos-pf],[data-photos-gf],[data-photos-album]')) { ateClick = false; e.preventDefault(); e.stopPropagation(); } }, true);
// ---- PHOTO-폰폴더나무·꾹끌기 C: 사진 폴더 줄(원드라이브·폰·구글 드라이브) 꾹 누르기 = 고르기(P4), 꾹 눌러 끌어 다른 폴더 줄에 놓기 = 그 안으로 옮기기(D5) ----
// 손가락 부품은 [파일]·자료실과 같은 touch-drag.js(가장자리 굴림 D3·당겨서 새로고침 막기 P4a는 그 부품·phone-pull-refresh.js 한 곳).
// 옮기기 저장은 지금 ⋮ '옮기기…'와 같은 길(moveFolder = 서버 folder-move, movePhoneFolder = 앱 다리 movefolder). 같은 출처 안에서만, 구글 드라이브 폴더는 옮기기가 없다.
const FOLDER_ROW = '[data-photos-folder],[data-photos-pf],[data-photos-gf]';
function folderRowKey(row) {
  if (!row) return '';
  if (row.dataset.photosFolder !== undefined) return fxKey('o', row.dataset.photosFolder);
  if (row.dataset.photosPf !== undefined) return fxKey('p', row.dataset.photosPf);
  if (row.dataset.photosGf !== undefined) return fxKey('g', row.dataset.photosGf);
  return '';
}
const splitKey = key => { const i = key.indexOf(':'); return [key.slice(0, i), key.slice(i + 1)]; };
const folderKeyName = key => {
  const [k, id] = splitKey(key);
  return (k === 'o' ? photoFolderById(tree, id)?.name : k === 'p' ? phoneNodeOf(id)?.name : gdFolderInfo(id)?.name) || '폴더';
};
// 그 폴더를 놓을 곳이 될 수 있나(같은 출처·자기와 자기 아래 아님·지금 상위 아님·그 출처가 폴더 옮기기를 함). 아니면 까닭 한 줄.
function folderDropWhy(from, to) {
  const [a, fid] = splitKey(from), [b, tid] = splitKey(to);
  if (a !== b) return '같은 곳(원드라이브·폰·구글 드라이브) 안에서만 옮길 수 있어요.';
  if (a === 'g') return '구글 드라이브 폴더는 여기서 옮길 수 없어요.';
  if (fid === tid) return 'same';
  if (a === 'o') {
    if (!od.canDelete) return '바꾸려면 원드라이브를 다시 연결해 주세요.';
    const f = photoFolderById(tree, fid); if (!f || fid === tree?.top?.id) return '이 폴더는 옮길 수 없어요.';
    if (photoFolderSubtree(tree, fid).has(tid)) return '폴더를 자기 안으로 옮길 수 없어요.';
    return f.parent_id === tid ? 'same' : '';
  }
  if (!phoneOps()) return '폰 폴더를 바꾸려면 앱 새 판이 필요해요.';
  if (!isPhoneMovable(fid)) return '이 폴더는 옮길 수 없어요(DCIM·Pictures 아래만).';
  if (phoneUnder(tid, fid)) return '폴더를 자기 안으로 옮길 수 없어요.';
  if (phoneParent(fid) === tid) return 'same';
  return isPhoneTarget(tid) && movedPhonePath(fid, tid) ? '' : '그 폴더로는 옮길 수 없어요(DCIM·Pictures 아래만).';
}
function paintFolderPick() {
  const on = fsel.active && tab === 'folders';
  if (fsel.active && tab !== 'folders') fsel.stop();
  $('[data-photos-fsel]').hidden = !on; $('[data-photos-fact]').hidden = !on;
  root.classList.toggle('is-folder-selecting', on);
  body.querySelectorAll(FOLDER_ROW).forEach(r => { const k = folderRowKey(r); r.classList.toggle('ft-picked', on && fsel.has(k)); if (on) r.setAttribute('aria-selected', String(fsel.has(k))); else r.removeAttribute('aria-selected'); });
  if (!on) return;
  $('[data-photos-fsel-count]').textContent = `${fsel.size}개 선택됨`;
  const keys = [...(fsel.items || [])], one = keys.length === 1 ? keys[0] : '', [k, id] = one ? splitKey(one) : ['', ''];
  const node = k === 'p' ? phoneNodeOf(id) : null;
  const enter = $('[data-photos-fact-enter]'), move = $('[data-photos-fact-move]'), sw = $('[data-photos-fact-sw]'), more = $('[data-photos-fact-more]');
  enter.hidden = !one || (k === 'p' && node?.group);
  move.hidden = !one || k === 'g' || (k === 'o' ? !od.canDelete || id === tree?.top?.id : !(phoneOps() && isPhoneMovable(id) && !node?.pending));
  const swOn = k === 'o' ? tree?.whole && photoFolderById(tree, id)?.enabled !== false : k === 'p' ? !phoneOff.has(id) : gdFolderInfo(id)?.enabled !== false;
  sw.hidden = !one || (k === 'o' ? !tree?.whole : k === 'p' ? !phoneSw() || !node || node.group || node.pending : !gdUsable());
  sw.textContent = swOn ? '끄기' : '켜기';
  more.hidden = !one;
}
function holdFolder(key) {
  if (!key) return;
  if (select.stop()) paintSelect();
  fsel.hold([key]); paintFolderPick();
}
function folderActRun(b) {
  const keys = [...(fsel.items || [])]; if (keys.length !== 1) return;
  const [k, id] = splitKey(keys[0]);
  const row = body.querySelector(`[data-photos-${k === 'o' ? 'folder' : k === 'p' ? 'pf' : 'gf'}="${CSS.escape(id)}"]`);
  // PCM5: 줄에 ⋯가 없으면(넓은 화면 — C11) 그 줄 자체를 메뉴 주인으로 [메뉴] 단추 자리에 연다(우클릭과 같은 메뉴).
  if (b.matches('[data-photos-fact-more]')) { const m = row?.querySelector('.nx-more'), menu = folderMenuOf(k); if (m) menu.open(m); else if (row) { const r = b.getBoundingClientRect(); menu.open(row, {at:{x:Math.round(r.left), y:Math.round(r.top)}}); } return; }
  fsel.stop(); paintFolderPick();
  if (b.matches('[data-photos-fact-enter]')) return k === 'o' ? menuEnter('o', id, goFolder) : k === 'p' ? menuEnter('p', id, goPhoneFolder) : goGdFolder(id);
  if (b.matches('[data-photos-fact-move]')) return openPick(b, {kind:k === 'o' ? 'folder' : 'phfolder', id});
  if (b.matches('[data-photos-fact-sw]')) return k === 'o' ? toggleFolder(id) : k === 'p' ? togglePhoneFolder(id) : gdToggleFolder(id);
}
root.addEventListener('click', e => {
  const b = e.target.closest?.('[data-photos-fsel-off],[data-photos-fact] button'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (b.matches('[data-photos-fsel-off]')) { fsel.stop(); paintFolderPick(); return; }
  folderActRun(b);
}, true);
const dropMark = el => { body.querySelectorAll('.nx-drop').forEach(x => { if (x !== el) x.classList.remove('nx-drop'); }); el?.classList.add('nx-drop'); };
const folderTouch = bindTouchDrag(body, {
  enabled: () => tab === 'folders' && !busy,
  pick: target => {
    if (!target?.closest || target.closest('.nx-more,.photos-fx-sw,[role="switch"],.ft-tog')) return null;
    const key = folderRowKey(target.closest(FOLDER_ROW));
    if (!key) return null;
    const [k, id] = splitKey(key);
    if (k === 'o' && id === tree?.top?.id) return null;
    ateClick = true;
    return {key, label:folderKeyName(key)};
  },
  hold: item => holdFolder(item.key),
  over: (item, el) => { const row = el?.closest?.(FOLDER_ROW), to = folderRowKey(row); dropMark(to && !folderDropWhy(item.key, to) ? row : null); },
  drop: (item, el) => {
    dropMark(null);
    const to = folderRowKey(el?.closest?.(FOLDER_ROW)); if (!to) return;
    const why = folderDropWhy(item.key, to);
    if (why === 'same') return;
    if (why) { notify(why); return; }
    if (fsel.stop()) paintFolderPick();
    const [k, fid] = splitKey(item.key), tid = splitKey(to)[1];
    if (k === 'o') { fxOpen.add(fxKey('o', tid)); return moveFolder(fid, tid); }
    fxOpen.add(fxKey('p', tid)); fxGroupShut.delete(fxKey('p', tid));
    return movePhoneFolder(el.closest(FOLDER_ROW), fid, tid);
  },
  cancel: () => dropMark(null),
});
// 꾹 누르는 동안 폰 브라우저의 길게 누르기 메뉴(글자 고르기 등)를 막는다.
body.addEventListener('contextmenu', e => { if (folderTouch.holding() && e.target.closest?.(FOLDER_ROW)) e.preventDefault(); });
// PCM5(2026-12-09 사용자 결정 대안 ①, C11): ⋯를 그리지 않은 폴더 줄(넓은 화면 — input-kind.mjs rowDotsShown)의 우클릭·Shift+F10·메뉴 키 = 그 줄 ⋯와 같은 메뉴를 누른 자리에.
// ⋯가 있는 줄은 지금처럼 공용 우클릭(context-menu.js)이 그 ⋯를 누른다. 손가락 꾹 누르기는 고르기(위 folderTouch) — 고른 뒤 폴더 막대 [메뉴].
const folderMenuOf = k => (k === 'o' ? folderMenu : k === 'p' ? phoneFolderMenu : gdFolderMenu);
body.addEventListener('contextmenu', e => {
  const row = e.target.closest?.(FOLDER_ROW);
  if (!row || e.defaultPrevented || row.querySelector('.nx-more') || e.target.closest('.photos-fx-sw,[role="switch"]')) return;
  const key = folderRowKey(row); if (!key) return;
  const at = appMenuPoint(e, row, {rowOnly:true}); if (!at) return;
  e.preventDefault();
  folderMenuOf(splitKey(key)[0]).open(row, {at});
});
TREE_WIDE?.addEventListener?.('change', () => { if (tab === 'folders') renderFolders(); });
CARD_WIDE?.addEventListener?.('change', () => { if (tab === 'folders') renderFolders(); }); // FOLD-넓은화면 C: 폴드를 접고 펼 때 줄 ↔ 카드

// [폴더]·[앨범] 안의 겹(폰 뒤로가기 = 한 단계 위)을 닫는다(다른 칩으로 갈 때).
function closeSubLayers() {
  for (const l of [folderLayer, albumLayer]) l?.close();
  folderLayer = null; albumLayer = null; people.now?.drop();
}
function setTab(nextTab, {fromBack = false} = {}) {
  nextTab = validTab(nextTab);
  if (nextTab === tab) return;
  select.stop(); if (fsel.stop()) paintFolderPick(); nameDone(null); closeZoomLayer();
  if (!fromBack) closeSubLayers(); else { folderLayer = null; albumLayer = null; people.now?.drop({fromBack:true}); }
  // [달력] → 날짜로 들어간 '그날 사진' 겹이 열린 채 다른 칩으로 가면 그 겹부터 닫는다(남은 기록 없이 [달력] 겹 위로).
  if (dayLayer && !fromBack) { const l = dayLayer; dayLayer = null; l.close(); }
  placeView.close({fromBack});
  tab = nextTab;
  window.KPTURouter?.setPlace?.('photos', tab === 'all' ? {} : {tab});
  // 뒤로가기 = 이전 칩: [달력]·[지도]·[휴지통]은 라우터 겹 하나라 뒤로가면 [사진]으로 돌아온다.
  if (tab !== 'all' && !tabLayer) tabLayer = window.KPTURouter?.layer?.open('photos-tab', {picks:true, reopen:() => setTab(nextTab), close:() => { tabLayer = null; setTab('all', {fromBack:true}); return true; }}) || null;
  if (tab === 'all' && tabLayer && !fromBack) { const l = tabLayer; tabLayer = null; l.close(); }
  render();
}
// UI-뒤로가기겹규칙: [달력]에서 날짜를 누르면 [달력] 겹 위에 '그날 사진' 겹을 하나 더 쌓는다.
// 뒤로가기(‹·폰 뒤로) = 그 겹만 닫고 같은 달·같은 스크롤 위치의 [달력]으로 돌아온다.
function openDay(day) {
  const from = {y:window.scrollY || 0};
  select.stop(); nameDone(null);
  tab = 'all'; if (level !== 'day') zoomSave('day'); // 날짜로 들어가면 일별 격자(월·연 보기는 [사진] 탭 것)
  dayLayer = window.KPTURouter.layer.open('photos-day', {reopen:() => { if (tab === 'calendar' && tabLayer && !dayLayer) openDay(day); }, close:() => {
    dayLayer = null;
    if (tab === 'calendar') return true;
    select.stop(); nameDone(null); folderLayer = null; albumLayer = null;
    tab = 'calendar';
    window.KPTURouter?.setPlace?.('photos', {tab:'calendar'});
    render();
    requestAnimationFrame(() => window.scrollTo?.(0, from.y));
    return true;
  }}) || null;
  window.KPTURouter?.setPlace?.('photos', {});
  render();
  jumpTo(day, dayCursor(day), dayHead(day));
}
function goDay(day) {
  if (tab === 'calendar' && tabLayer && window.KPTURouter?.layer?.open) return openDay(day);
  // 라우터 겹이 없을 때(겹 없이 [달력]을 연 경우)만: [사진]으로 바꾼 뒤 그날로 간다.
  const settled = tabLayer ? new Promise(ok => { const t = setTimeout(ok, 400); window.addEventListener('popstate', () => { clearTimeout(t); setTimeout(ok, 0); }, {once:true}); }) : Promise.resolve();
  if (level !== 'day') zoomSave('day');
  setTab('all');
  settled.then(() => { if (tab === 'all') jumpTo(day, dayCursor(day), dayHead(day)); });
}
function setFilter(v) {
  filter = validFilter(v); savePrefs();
  if (filter !== ALIKE_FILTER) alike?.reset();
  select.stop(); resetList(); calData.clear(); render();
}

root.addEventListener('click', event => {
  const b = event.target.closest('button'); if (!b || !root.contains(b)) return;
  if (b.matches('[data-photos-open]')) {
    if (ateClick) { ateClick = false; return; }
    const item = itemOf(b); if (!item) return;
    if (select.active) {
      if (event.shiftKey && select.anchor != null) { for (const id of burstSpan(shownList().map(x => x.id), select.anchor, item.id, burstMap)) select.add(id); }
      else { select.toggle(cellIds(item.id)); select.anchor = item.id; }
      paintSelect(); return;
    }
    if (tab === 'trash') return startSelect(item);
    return openViewer(cellIndex(b));
  }
  if (odHost.contains(b) && settings.click(b, odHost)) return;
  if (b.matches('[data-photos-tab]')) return setTab(b.dataset.photosTab);
  if (b.matches('[data-photos-phone-ask]')) return phone.ask();
  if (b.matches('[data-photos-old-shots-trash]')) return void trashOldShots(b);
  if (b.matches('[data-photos-alike-retry]')) { alikeFailed = false; return render(); }
  if (b.matches('[data-od-link]')) return linkMenu.open(b);
  if (b.matches('[data-photos-sel-off]')) { select.stop(); return paintSelect(); }
  if (b.matches('[data-photos-sel-all]')) return void selectAllShown();
  if (b.matches('[data-photos-day-pick]')) { select.toggle(items.filter(x => x.day === b.dataset.photosDayPick && photoHit(x)).map(x => x.id), {anchor:false}); return paintSelect(); }
  if (b.matches('[data-photos-act-star]')) return starPicked();
  if (b.matches('[data-photos-act-share]')) return shareButton(b);
  if (b.matches('[data-photos-act-delete]')) { if (b.getAttribute('aria-disabled') === 'true') { notify(b.dataset.photosWhy || '지금은 삭제할 수 없어요.'); return; } return deletePicked(b); }
  if (b.matches('[data-photos-act-move]')) { if (b.getAttribute('aria-disabled') === 'true') { notify(b.dataset.photosWhy || '지금은 옮길 수 없어요.'); return; } return openPick(b, {kind:'photos', ids:pickedItems().map(x => x.id)}); }
  if (b.matches('[data-photos-act-personmove]')) return people.now?.movePicked(pickedItems(), b, () => { select.stop(); paintSelect(); });
  if (b.matches('[data-photos-act-personnot]')) return people.now?.notPicked(pickedItems(), () => { select.stop(); paintSelect(); });
  if (b.matches('[data-photos-act-more]')) { openBarMenu(b, selectMoreRows(pickedItems()), id => runBarItem(id, b), why => notify(why)); return; }
  if (folderClick(b)) return;
  if (albumClick(b)) return;
  if (b.matches('[data-photos-restore]')) return trashRun(pickedItems().map(x => x.id), 'restore');
  if (b.matches('[data-photos-purge]')) return purgeAsk(b, pickedItems().map(x => x.id));
  if (b.matches('[data-photos-purge-all]')) return purgeAsk(b, (trash || []).map(x => x.id));
  if (b.matches('[data-photos-trash-retry]')) return renderTrash({reload:true});
  if (b.matches('[data-photos-cal-retry]')) return renderCalendar(); // LOAD-끝있는불러오기: [달력] 못 읽음 → 다시
  if (b.matches('[data-photos-al-retry]')) { aFor = null; aFailed = ''; return renderAlbums(); }
  if (b.matches('[data-photos-people-retry]')) { people.retry(); return renderPeople(); }
  if (placeView.click(b)) return;
  if (b.matches('[data-photos-cal]')) { calCursor = Number(b.dataset.photosCal) < 0 ? prevMonth(calCursor) : nextMonth(calCursor); return renderCalendar(); }
  if (b.matches('[data-photos-cal-day]')) return goDay(b.dataset.photosCalDay);
  if (b.matches('[data-photos-zgo]')) return zoomGo(b.dataset.photosZgo);
  if (b.matches('[data-photos-zopen]')) return zoomOpenPhoto(b._rep);
  if (b.matches('[data-photos-name-cancel]')) return nameDone(null);
  if (b.matches('[data-photos-up-retry]')) { if (up) up.failed = ''; paintList(); return loadUp(); }
  if (b.matches('[data-photos-more]')) { failed = ''; paintList(); return loadMore(); }
  if (b.matches('[data-photos-word-retry]')) { if (found?.front !== undefined) return void moreFound(); askWords({fresh:true}); return paintList(); } // V91-PS1: 찾는 말 서버 찾기 다시(받던 중이면 그 자리부터)
  // 찾기 밑 줄 [더 찾기]: 한 쪽 더(누른 동안만 기다림)
  if (b.matches('[data-photos-connect]')) return connectFromNone('onedrive');
  if (b.matches('[data-photos-folder]')) return settings.run(settings.startBrowse);
  if (b.matches('[data-photos-retry]')) return ensureOd(true).then(render);
});
// 맨 위 한 줄(srcBox — 앱 머리 줄·PC 상단 줄로 옮겨 가 있어 root 밖)의 고르기 상자·단추.
// 열린 ⋯·가져올 곳 메뉴는 먼저 닫는다(닫기의 뒤로가기 기록 되돌림이 끝난 뒤 보기를 바꿔, 새 보기 기록을 되돌리지 않게).
const closeHeadMenus = () => Promise.all([headMenu?.active || headMenu?.closing ? headMenu.close() : null, srcMenu?.active || srcMenu?.closing ? srcMenu.close() : null]);
srcBox.addEventListener('change', event => {
  const el = event.target, v = el.value;
  if (el.matches('[data-photos-view]')) { void closeHeadMenus().then(() => { setTab(v); el.value = tab; }); return; }
  if (el.matches('[data-photos-filter]')) void closeHeadMenus().then(() => setFilter(v));
});
srcBox.addEventListener('click', event => {
  const b = event.target.closest?.('button'); if (!b || !srcBox.contains(b)) return;
  if (b.matches('[data-photos-newest]')) { resetList(); render(); return window.scrollTo?.(0, 0); }
  if (b.matches('[data-photos-sort]')) return sortMenu.open(b);
  if (b.matches('[data-photos-burst]')) return setBurst(!burst);
  if (b.matches('[data-photos-src-pick]')) return srcMenu.open(b);
  if (b.matches('[data-photos-head-more]')) return headMenu.open(b);
});
ftBindTreeArrows(); // STD-기본동작 K4: 왼쪽 폴더 나무(role=tree) ↑↓ 줄 이동(공용 folder-tree-press.mjs)
root.addEventListener('keydown', event => {
  if (event.key === 'Escape' && select.active && !photoStripOpen()) { event.preventDefault(); select.stop(); paintSelect(); }
});

// [사진] 목록만 비운다(별표·연결은 그대로). 받는 중이던 쪽은 버린다.
function clearLists() {
  for (const t of ['tab:all', 'tab:albums']) { moves.forgot.od(t); moves.forgot.gd(t); }
  items = []; next = null; ended = false; renderedIds = []; odList = []; odEnded = false; phList = []; phNext = 0; phEnded = false; hidden.clear();
  srcBusy.clear(); srcStalled.clear(); edge = null;
  gdItems = []; gdEnded = false; gdCursor = null;
}
function resetList() {
  run++; clearLists(); loading = null; failed = ''; autoAgain = true; from = null; up = null; rendered = 0; monthsFor = ''; bar = []; barFor = null; io?.disconnect(); upIo?.disconnect(); upIo = null;
  if (photoQ && found) items = withHits([]); // 찾기를 켠 동안 찾은 사진은 그대로(뒤에서 목록을 새로 받아도 보던 자리가 비지 않게)
}

// ---- 가져올 곳(PHOTO-출처 ① → S71-25 PHOTO-머리한줄: 큰 단추 셋 대신 단추 하나 + 고르기 메뉴) ----
// 켜고 끄기 주인은 sources 하나(서버 view_prefs, 기기별 칸). 머리 줄 단추([data-photos-src-pick])는 그 거울: 켠 곳 아이콘·이름(aria-label),
// 구글 드라이브 권한 문제·원드라이브 오류면 작은 빨간 점. 누르면 #photosSrcMenu — 줄마다 예전 큰 단추와 같은 동작(sourceClick).
const odShownState = () => odLinkState(od, odFault);
// 고르기 메뉴의 줄(이슈 4795): 연결 상태 답이 오기 전에 열어도 원드라이브·구글 드라이브 줄 자리는 처음부터 있다('확인 중', 누를 수 없음).
// 답이 오면 paintSources가 열린 메뉴를 그 상태로 바꾼다(줄이 끼어들어 자리가 밀리지 않게).
function srcMenuRows() {
  const rows = srcRows(), wait = name => ({name, on:sources[name], wait:true, label:`${SRC_NAME[name]} · 확인 중`});
  const known = {onedrive:odReady, gdrive:gd.checked};
  return ['onedrive', 'gdrive', 'phone'].map(name => known[name] === false ? wait(name) : rows.find(b => b.name === name)).filter(Boolean);
}
function srcRows() {
  const odState = odShownState();
  return sourceButtons(sources, {phone:phone.available(), gdrive:gd.allowed, gdriveProblem:gd.problem}).filter(b => b.name !== 'onedrive' || odState !== 'hidden')
    .map(b => b.name !== 'onedrive' ? b : {...b, state:odState, label:odState === 'ok' ? `원드라이브 · ${b.on ? '켜짐' : '꺼짐'}` : odLinkLabel(odState, od)});
}
// 문제 점(권한·오류)은 지금 [가져올 곳]이 있는 자리에: 머리 줄 단추, 좁은 폭에서 ⋯ 안에 있으면 ⋯에.
function paintSrcProblem() {
  const at = tucked() ? 'photosHeadMore' : 'photosSrcPick';
  for (const b of [h$('[data-photos-src-pick]'), h$('[data-photos-head-more]')]) b.toggleAttribute('data-problem', srcProblem && at in b.dataset);
}
TIGHT.addEventListener?.('change', () => { if (window.KPTURouter?.current === 'photos') void closeHeadMenus().then(paintTools); });
// 줄 폭·화면 이름·고르기 상자·찾기 칸의 폭이 정해지거나 바뀌면(화면에 들어올 때 포함) 그리기 전에 다시 잰다. fitHead는 이 칸들의 폭을 바꾸지 않아 되풀이되지 않는다.
const headSize = new ResizeObserver(() => { if (window.KPTURouter?.current === 'photos') fitHead(); });
for (const el of [...document.querySelectorAll('#appView > .mobile-shell-header, #appView > .mobile-shell-header > :is([data-mobile-view-name], .mobile-shell-find)'), ...srcBox.querySelectorAll('select')]) headSize.observe(el);
const nowShown = new WeakMap(); // 머리 줄 [가져올 곳] 아이콘: 같은 글이면 다시 쓰지 않는다
function paintSources() {
  const pick = h$('[data-photos-src-pick]'); if (!pick) return;
  const rows = srcRows(), on = rows.filter(b => b.on);
  // 요청 4854번: 드라이브 연결 답이 오기 전에도 켜 둔 드라이브 아이콘 자리를 미리 잡는다(답이 와도 머리 줄이 바뀌지 않게).
  const shownOn = !gd.checked && sources.gdrive && !on.some(b => b.name === 'gdrive') ? ['onedrive', 'gdrive', 'phone'].map(n => on.find(b => b.name === n) || (n === 'gdrive' ? {name:n} : null)).filter(Boolean) : on;
  const nowHtml = shownOn.length
    ? shownOn.map(b => `<span class="photos-src-now-ic" data-src="${b.name}"${b.state && b.state !== 'ok' ? ` data-state="${b.state}"` : ''}>${SRC_ICON[b.name]}</span>`).join('')
    : `<span class="photos-src-now-ic" data-state="none">${PHONE_SVG}</span>`;
  const nowEl = pick.querySelector('[data-photos-src-now]'); if (nowShown.get(nowEl) !== nowHtml) { nowEl.innerHTML = nowHtml; nowShown.set(nowEl, nowHtml); }
  srcProblem = rows.some(b => b.problem || b.state === 'error'); fitHead();
  const t = `가져올 곳: ${shownOn.length ? shownOn.map(b => SRC_NAME[b.name]).join('·') : '없음'}`;
  pick.setAttribute('aria-label', t); pick.title = t;
  srcMenu?.refresh(); if (headMenu?.refresh()) paintSize(); // 열어 둔 메뉴도 같은 값으로
}
function sourcesChanged() { select.stop(); resetList(); calData.clear(); phStarItems = null; aFor = null; pAt = null; gdAt = null; paintSources(); if (photoQ) askWords({fresh:true}); render(); }
// anchor = 이어서 여는 작은 메뉴(원드라이브 연결·구글 드라이브 다시 연결)가 붙을 자리 — 머리 줄 [가져올 곳] 단추.
function sourceClick(name, anchor) {
  // 구글 드라이브: 운영자 기능이 있을 때만 줄이 있다. 권한이 없거나 읽지 못했으면 이유 + [구글 드라이브 다시 연결] 작은 메뉴.
  if (name === 'gdrive') { if (!gd.allowed) return; if (gd.problem) return gdMenu.open(anchor); }
  // 원드라이브가 아직 연결 전이거나 문제가 있으면 지금처럼 연결 메뉴.
  if (name === 'onedrive' && (!ready() || odFault)) return linkMenu.open(anchor);
  toggleSourceName(name);
}
// S62-36: 연결 안내의 [○○ 연결]은 그 출처 칩이 꺼져 있으면 먼저 켠다(서버 view_prefs). 연결하고 돌아왔을 때 바로 그 사진이 보이게.
function connectFromNone(name) {
  if (!sources[name]) { sources = toggleSource(sources, name); viewPrefs.set(deviceSourcesPref(), sourcesValue(sources), {rejectable:true}); paintSources(); }
  return name === 'gdrive' ? gdReconnectGo() : settings.connect();
}
function toggleSourceName(name) {
  sources = toggleSource(sources, name);
  viewPrefs.set(deviceSourcesPref(), sourcesValue(sources), {rejectable:true});
  if (name === 'phone' && sources.phone && !phoneUsable()) phone.ask();
  sourcesChanged();
  if (name === 'gdrive' && sources.gdrive) startGdSync(run);
}
// [가져올 곳 ▸] 고르기: 줄마다 ✓(켜짐)·아이콘·이름·상태. 원드라이브가 연결돼 있으면 맨 아래 [원드라이브 연결 설정](예전 아이콘 꾹 누르기·우클릭 = 폴더·연결 끊기),
// 구글 드라이브가 문제없이 연결돼 있으면 [구글 드라이브 연결 설정](다시 연결 — 문제가 있으면 구글 드라이브 줄 자체가 그 메뉴를 연다).
srcMenu = createAnchoredMenu({id:'photosSrcMenu', className:'od-link-menu photos-src-menu', label:'가져올 곳', historyKey:'kptuPhotosSrcMenu',
  key:() => 'src',
  render:() => srcMenuRows().map(b => `<button type="button" data-photos-src="${b.name}" aria-pressed="${b.on}" aria-label="${esc(b.label)}"${b.wait ? ' disabled' : ''}${b.problem ? ` data-problem="${esc(b.problem)}"` : ''}${b.state ? ` data-state="${b.state}"` : ''}>`
    + `<span class="photos-sort-ck" aria-hidden="true">${b.on ? '✓' : ''}</span>${SRC_ICON[b.name]}<span class="photos-src-name">${SRC_NAME[b.name]}</span>`
    + `${b.wait || b.problem || (b.state && b.state !== 'ok') ? `<small class="photos-src-why">${esc(b.label.split(' · ').slice(1).join(' · '))}</small>` : ''}</button>`).join('')
    + (ready() && !odFault ? menuBtn('data-photos-src-od', '원드라이브 연결 설정', 'photos-src-od') : '')
    + (gd.checked && gdUsable() ? menuBtn('data-photos-src-gd', '구글 드라이브 연결 설정', 'photos-src-od') : ''),
  onAction:(b, {trigger}) => {
    if (b.matches('[data-photos-src-od]')) return linkMenu.open(trigger);
    if (b.matches('[data-photos-src-gd]')) return gdMenu.open(trigger);
    if (b.dataset.photosSrc) return sourceClick(b.dataset.photosSrc, trigger);
  }});
// ⋯ 사진 메뉴: 크기 [－][＋](달력·지도 빼고) · 좁은 폭(tucked)의 [순서]·[가져올 곳](누르면 머리 줄 단추와 같은 메뉴가 ⋯ 자리에) · [새 앨범](앨범 목록만). [－][＋]는 눌러도 메뉴가 닫히지 않는다(여러 번 바꾸기).
headMenu = createAnchoredMenu({id:'photosHeadMenu', className:'od-link-menu photos-head-menu', label:'사진 메뉴', historyKey:'kptuPhotosHeadMenu',
  key:() => 'more',
  render:() => (tab === 'calendar' || tab === MAP_TAB ? '' : `<div class="photos-menu-size"><span class="photos-menu-size-label" aria-hidden="true">크기</span>${SIZE_BUTTONS}</div>`)
    + (tucked() ? menuBtn('data-photos-tuck="sort"', esc(h$('[data-photos-sort]').title)) + menuBtn('data-photos-tuck="src"', esc(h$('[data-photos-src-pick]').title)) : '')
    + (albumSizing() ? menuBtn('data-photos-al-new', '새 앨범') : '') + (tab === PEOPLE_TAB && people.now?.who() ? people.now.menu.map(([id, text]) => menuBtn(`data-photos-pp-menu="${id}"`, text)).join('') : ''),
  onOpen:() => paintSize(),
  onAction:(b, {trigger}) => {
    if (b.matches('[data-photos-al-new]')) return newAlbum();
    if (b.dataset.photosPpMenu) return people.now?.run(b.dataset.photosPpMenu, trigger);
    if (b.dataset.photosTuck) return (b.dataset.photosTuck === 'sort' ? sortMenu : srcMenu).open(trigger);
  }});
// PHOTO-연속묶기 스위치: 서버 view_prefs.photo_view.burst(사람별, 폰·PC 같음). 목록은 다시 받지 않고 칸 모양만 바꾼다.
// 요청 4203번: 켜고 끌 때 보던 사진이 제자리(keepPlace). 묶음 안 사진을 보고 있었으면 묶을 때 그 대표 칸이 그 자리에 선다.
function setBurst(on) {
  if (burst === on) return;
  burst = on; savePrefs(); keepPlace(paintSelect);
}
// 칸 모양을 바꾸는 그리기(묶음 켜고 끄기) 전후로 화면 맨 위(머리 줄 아래) 첫 사진의 화면 위치를 재서, 그리기 뒤 그 사진이 같은 높이에 오게 스크롤을 옮긴다.
// 브라우저가 스스로 맞춰 준 만큼은 잰 값에 이미 들어 있어 두 번 옮기지 않는다. 지연·되풀이 없음(그리기 바로 뒤 한 번).
function keepPlace(paint) {
  const list = body.querySelector('[data-photos-list]');
  const edge = Math.max(0, headEdge());
  const anchor = list ? [...list.querySelectorAll('[data-photos-id]')].find(b => !b.hidden && b.getBoundingClientRect().bottom > edge + 1) : null;
  const id = anchor?.dataset.photosId, y0 = anchor?.getBoundingClientRect().top;
  paint();
  if (!id) return;
  let el = list.querySelector(`[data-photos-id="${CSS.escape(id)}"]`);
  if (el?.hidden) { const lead = burstMap?.get(id)?.leader; el = lead ? list.querySelector(`[data-photos-id="${CSS.escape(lead)}"]`) : null; }
  if (!el || el.hidden) return;
  const dy = el.getBoundingClientRect().top - y0;
  if (Math.abs(dy) >= 1) scrollBox(list).scrollBy(0, dy);
  headReveal.rebase(); // 브라우저가 스스로 맞춘 스크롤(scroll anchoring)도 손으로 민 것이 아니다 — 머리 줄 보임/숨김 그대로
}
// 사진 목록을 굴리는 칸: 넘치는 조상 칸(PC 따라오는 칸 등)이 있으면 그 칸, 없으면 화면 전체.
function scrollBox(el) {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return window;
}
window.addEventListener('kptu:view-prefs-rejected', e => {
  if (!(e.detail?.paths || []).includes('photo_view')) return;
  const was = burst; burst = parsePhotoView(viewPrefs.get('photo_view')).burst;
  if (was !== burst && window.KPTURouter?.current === 'photos') keepPlace(paintSelect); else paintBurstButton();
  if (was !== burst) notify('연속 사진 묶어 보기를 저장하지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true});
});
document.getElementById('photosHeadMenu')?.addEventListener('click', event => {
  const b = event.target.closest?.('[data-photo-size]'); if (!b) return;
  event.stopPropagation();
  if (b.disabled) return;
  const dir = Number(b.dataset.photoSize);
  if (albumSizing()) { changeAlbumView(dir); paintSize(); return; }
  if (changeStage(dir)) { if (stageDirty) stageEnd(); else sizeChanged(); }
  paintSize();
}, true);
window.addEventListener('kptu:view-prefs-rejected', e => {
  if (!(e.detail?.paths || []).includes(deviceSourcesPref())) return;
  sources = readDeviceSources();
  notify('출처 켜기/끄기를 저장하지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true});
  if (window.KPTURouter?.current === 'photos') sourcesChanged();
});
// S52-14: 서버 화면 설정이 늦게 오거나 상자 접힘 저장이 거절되면(서버 값으로 되돌아감) [폴더] 상자를 다시 그린다(알림 없음).
const boxRepaint = () => { if (window.KPTURouter?.current === 'photos' && tab === 'folders') renderFolders(); };
window.addEventListener('kptu:view-prefs-ready', boxRepaint);
window.addEventListener('kptu:view-prefs-rejected', e => { if ((e.detail?.paths || []).some(p => String(p).startsWith('box_shut.'))) boxRepaint(); });
window.addEventListener('kptu:view-prefs-rejected', e => {
  if (!(e.detail?.paths || []).includes('phone_folders_off')) return;
  phoneOff = parsePhoneOff(viewPrefs.get('phone_folders_off')); phoneOffChanged();
  notify('폰 폴더 스위치를 저장하지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true});
  if (window.KPTURouter?.current === 'photos') { if (tab === 'folders') renderFolders(); else render(); }
});
// 폰 사진 접근이 바뀌면(처음 허용·설정에서 바꿈) 목록을 새로.
phone.onChange(() => {
  pFolders = null; pFor = null; pItems = [];
  if (entering || window.KPTURouter?.current !== 'photos') return; sourcesChanged();
});
async function enter() {
  readPrefs();
  headReveal.on();
  const placed = window.KPTURouter?.place?.('photos')?.tab;
  if (placed && validTab(placed) !== tab) tab = validTab(placed);
  const back = takeOdReturn();
  if (!odReady) body.innerHTML = waitHtml({rows:4, h:72});
  paintSources();
  entering = true; localWait = true; gdAsking++; void knowPeople();
  if (listStale && !photoQ) { listStale = false; resetList(); }
  askFirstPage();
  const late = !gd.checked, o = owner, local = Promise.all([ensureOd(), phone.hello()]).finally(() => { localWait = false; });
  // 요청 4854번: 원드라이브·폰이 정해져 쓸 수 있으면 드라이브 답을 기다리지 않고 먼저 그린다(드라이브 사진은 답이 오면 아래서 제자리에 더함). 둘 다 못 쓰면 지금처럼 드라이브를 기다린다.
  let early = false;
  local.then(() => {
    if (!late || !gdWaiting() || o !== ownerScope(rt) || window.KPTURouter?.current !== 'photos' || !anyUse()) return;
    early = true; paintSources(); render();
  }, () => {});
  // 원드라이브·폰이 준비되면 쳐 둔 말은 바로 찾는다(답이 오면 그때 그린다). 보통 목록은 구글 드라이브 답까지 기다렸다 한 번에.
  local.then(() => { if (gdWaiting() && window.KPTURouter?.current === 'photos') { askContent({again:true}); askWords(); } }, () => {});
  try { await Promise.all([local, ensureGd()]); } finally { entering = false; gdAsking--; }
  if (o !== ownerScope(rt)) return; // 계정이 바뀌었다 — 앞 계정 답은 버린다
  paintSources();
  ensureStars(run).then(() => { if (tab === 'all') paintStars(); });
  if (late && tab === 'all') remerge(); // 드라이브 답 전에 정한 '다 받음'을 다시
  render({join:late && (early || !!photoQ)});
  if (late && early && tab === 'all' && level === 'day') { const r = run; Promise.resolve(loading).then(() => { if (current(r) && !ended && !loading && tab === 'all') loadMore(); }); } // 드라이브 몫 첫 쪽
  const wanted = takePhotoDay(ownerScope(rt));
  if (wanted) await showRequestedDay(wanted);
  if (back) settings.finishReturn(back).then(render);
  await recheckFirst(run);
  if (o !== ownerScope(rt)) return;
  startSync(run);
  startGdSync(run);
}
window.addEventListener('kptu:view-changed', event => {
  if (event.detail?.view === 'photos') return;
  headReveal.off();
  closePhotoStrip({fromBack:true, restore:false});
  tabLayer = null; dayLayer = null; folderLayer = null; albumLayer = null; people.now?.drop({fromBack:true}); if (inPlaces(tab)) tab = MAP_TAB; placeView.close({fromBack:true}); select.stop({fromBack:true}); settings.drop(); odHost.replaceChildren(); io?.disconnect(); nameDone(null);
  if (batch) commitBatch();
});
window.addEventListener('kptu:session-changed', () => {
  if (owner === ownerScope(rt)) return;
  owner = ownerScope(rt);
  closePhotoStrip({fromBack:true, restore:false});
  batch = null; found = null; foundBar = []; wordSig = ''; contentSig = ''; findLate = contentBusy = listStale = false; wordRun++; clearTimeout(wordTimer); wordBusy = false; resetList(); syncAt = 0; od = {...OD_NONE}; odReady = false; odFault = false; odMessage = ''; tab = 'all'; filter = 'all'; colsSaved = null; prefsRead = false; sort = DEFAULT_SORT; burst = true; placeView.reset(); paintSortButton(); calCursor = null;
  trash = null; calData.clear(); starSet.clear(); starDay.clear(); starsReady = null; shareReady = null; settings.drop(); sources = parseSources(null); phStarItems = null;
  kept = null; keptLoading = null; pFolders = null; pFoldersFailed = ''; pAt = null; pFor = null; pItems = []; phoneOff = new Set(); pNewMem = null; manageAsked = false;
  descById.clear(); descAsked.clear(); people.reset(); paintPeopleOption(); oldShot = null; oldShotFor = ''; oldShotBusy = false; nearLoad = null; alike?.reset(); alikeFailed = false;
  gd = {allowed:false, problem:'', foldersOn:0, checked:false}; gdItems = []; gdEnded = false; gdCursor = null; gdSyncAt = 0; gdLevels.clear(); gdLevelFailed.clear(); gdAt = null; gdFFor = null; gdFItems = []; gdClear();
  if (gdPlayUrl) { URL.revokeObjectURL(gdPlayUrl); gdPlayUrl = ''; }
  fxInline.clear(); fxOpen.clear(); fxGroupShut.clear(); coverWait.length = 0; // 폴더 안 처음 몇 장·표지 기억은 그 사람 것이라 사람이 바뀌면 비운다
  gdChains.clear();
  tree = null; treeFailed = ''; at = null; fFor = null; fItems = []; openSet.clear(); tags = null; links = []; tagsFailed = ''; album = null; aFor = null; aItems = []; albumViewChosen = null; folderLayer = null; albumLayer = null; tabLayer = null; dayLayer = null; nameDone(null);
  h$('[data-photos-filter]').value = 'all'; body.replaceChildren(); odHost.replaceChildren();
});
window.KPTURouter?.on?.('photos', enter);
// LOAD-끝있는불러오기: 앱이 다시 앞에 오거나 화면이 다시 보이면 실패한 [사진] 불러오기를 다시.
onResume(() => { if (window.KPTURouter?.current === 'photos' && tab === 'all') retryStalled(); });
window.KPTUPhotos = {refresh:() => { resetList(); placeView.refresh(); trash = null; calData.clear(); treeStale = !!tree; fFor = null; pFolders = null; pFor = null; tags = null; aFor = null; gdLevels.clear(); gdChains.clear(); gdFFor = null; return Promise.all([ensureOd(true), ensureGd(true)]).then(() => { paintSources(); render(); }); }};
if (window.KPTURouter?.current === 'photos') enter();
})();
