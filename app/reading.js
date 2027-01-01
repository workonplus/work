// S68-09 READ-읽을거리함 화면(?view=reading, 메뉴 '읽을 거리'). #readingView의 유일한 그리기 주인. 사용자 11/22 13:28 "Raindrop 가져올 것 ㄱ", 13:42 "B: 메뉴에 새 칸".
// - 목록(시안 ②): 줄마다 안 읽음 점 · 제목 · 사이트 · 날짜 한 줄, 사업영역 꼬리표. 보기 탭 [안 읽음 n][전체][밑줄](공용 ⑤, 폰은 하단바 위 가운데 · 좌우로 밀어 옆 탭 — S68-48). [+ 추가]는 주소 한 칸.
// - 보기(시안 ③): 받아 둔 원문 사본 + 고른 글 형광펜·메모(공용 text-select-bar.js·text-highlights.js, 밑줄 표 app_news_highlights 종류 'reading')
//   + [밑줄을 노트로](밑줄 문장 + 출처 → 기존 노트 만들기 길) · [사업에 연결](공용 사업영역 고르기 창) · [읽음]. 폰은 목록 대신(뒤로 = 목록), 761px~는 오른쪽 칸.
// - 원래 페이지 링크는 늘 보인다. 저장·원문 받기 실패는 한 줄 상태로. 원문은 글자로만 그린다(textContent — HTML·스크립트 실행 없음).
// - 서버 저장만(reading-data.js, owner RLS). 기기 저장 없음.
// - S68-27 READ-보관기록일원화(사용자 11/22 "2. A" → 21:37 "저장된 기록도 일원화 하지 왜?"): 보관의 원본은 이 표(app_reading_items) 하나다.
//   News에서 보관한 글도 이 표의 줄(원래 글 연결 칸 news_article_id·outside_article_id, DB 20261122230000)이라 목록은 이 표만 읽는다(두 곳 합치기 없음).
// - S68-29(사용자 11/23 02:23 "news 란을 만들라는 게 아니라 뉴스에서 보관하면 그냥 여기로 오는 개념"): News에서 보낸 줄도 평범한 읽을 거리 한 줄이다 —
//   'News' 꼬리표·[News] 칩 없음, 줄 모양·⋯·밀기·고르기 단추가 직접 넣은 줄과 같다. 다른 점은 화면 밖 두 가지뿐:
//   ① (한 칸 폭에서만 — S70-58 두 칸에서는 오른쪽 칸에 연다) News 기능 키 'outside'가 있는 사람이 그런 줄을 누르면 News 지금 글 보기(원문·News에서 그은 밑줄)를 라우터 openFrom으로 연다(뒤로 한 번 = 읽을 거리).
//      글을 먼저 읽어 두고(ready) 옮기는 순간 글 보기를 바로 그린다 — 읽을 거리 목록이 먼저 보이지 않는다(S68-54).
//   ② [삭제]는 News 줄 ★ 끄기와 같은 dropSaved(서버 함수 app_reading_keep — 이 줄을 지우고 News 쪽 표시도 끔, 5초 [되돌리기]). 이름은 똑같이 '삭제'.
//   키가 없거나 답을 모르면 News 쪽 길은 부르지 않는다(연결된 줄도 이 화면 보기로 열고, 삭제는 읽을 거리 지우기).
// - S68-33 READ-글자크기(사용자 11/23 02:30 "+ - 버튼 텍스트 크기"): 글 보기 머리 단추줄 끝 [−][+] — 공용 text-size.js(News 글 상세와 같은 다섯 단계·서버 값 news_font).
import {DEFAULT_FILTER, keepFilter, filterEntries, filterOptions, entriesOf, linkOf, emptyText, lineOf, realTitle, stateLine, canRetry, requestLine, paragraphs, sourceOf, readingUrl, isId, refetchBatches, stopsAuto, readingNote, isNoteRow, notePlace, lockedRow, noteText, oldNoteText, pastedBody} from './reading-model.mjs';
import {createEditBack} from './edit-back.js';
import {CHANGED, listItems, getItem, addItem, setRead, setArea, setTitle, hiddenBody, linkedTitleFixes, saveLinkedTitles, fetchBody, fetching, folderColumn, noteColumn, addNoteItem, removeItem, trashNote, readFolders, createFolder, renameFolder, deleteFolder, moveFolder, moveItems, patchItem} from './reading-data.js';
import {OUTSIDE, OUTSIDE_NAME, ALL, NAME_MAX, FOLDER_DEPTH_LIMIT, keepFolder, folderOfRow, inFolder, folderTreeRows, sortFolders, nextSort, folderName, nameTaken, parentOf, childrenOf, moveBlocked, canMakeIn} from './reading-folders-model.mjs';
import {folderRowItems} from './folder-row-menu.mjs'; // V91-MU1 ③ 폴더 줄 ⋯ 한 표
import {ftExplorePress, ftHoverExpander, ftKeepPlace, ftBindTreeArrows} from './folder-tree-press.mjs';
import {ftBoxHtml, ftFolderRowHtml, ftTrashRowHtml} from './folder-tree-ui.mjs';
import {readTrashKind} from './trash-rpc.js'; // TRASH-저장한글(이슈 3636): '휴지통 N' 건수만 여기서 읽는다(휴지통 창·지우기 길 reading-trash.js는 누를 때 부른다)
import {READING_TRASH_KIND, READING_TRASH_KEY, TRASH_STATE} from './project-trash-model.mjs';
import {setDragGhostImage} from './drag-ghost.js';
import {loadHighlights, highlightsNow, sourceHighlights, sourceMarks, onHighlights, paintMarks, keepOldText, bindMarks, noteFromSelection, noteWithNotice, revealMark, markActions} from './text-highlights.js';
import {onCounts} from './link-counts.js';
import {openNote, openOnScreen} from './source-open.js';
import {createNoteDoc} from './basket-data.js';
import {noteMarkdown} from './note-markdown.mjs';
import {bindSelectZone} from './text-select-bar.js';
import {renderFilterChips} from './filter-chips.js';
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import {openAreaOrgPicker, usedKeysNow, catalogAreas, areaTree, areaChipText} from './area-org-picker.js';
import {waitHtml, failHtml, emptyEl} from './wait-state.js';
import {notify, askText, askConfirm} from './small-notice.js';
import {word, APP_NAME} from './brand/brand.mjs';
import {myFeaturesOrNull} from './my-features.js';
import {bindRowSwipe, PICK, EDIT} from './row-swipe.js';
import {rowDotsShown} from './input-kind.mjs'; // PCM5: 넓은 화면이면 줄 ⋯ 없이 우클릭·꾹 눌러 고른 뒤 막대 [메뉴](C11 판정 한 곳)
import {appMenuPoint} from './row-menu.js';
import {bindTouchDrag} from './touch-drag.js';
import {articleShare, SHARE_LABEL} from './link-share-model.mjs';
import {shareArticleLink} from './link-share.js';
import {textSizeHtml, paintTextSize} from './text-size.js';
import {bindReadHeadReveal} from './read-head-reveal.js'; // V91-RD1: 위로 밀면 글 머리 다시 보이기(읽을 거리·추천과 같은 부품)
import {docIconBtn} from './icons.js';
import {readWidthHtml, paintReadWidth} from './reading-width.js'; // READ-본문폭
import {copyText} from './copy-text.js';
import {isPhoneApp} from './phone-push-model.mjs';
import {bookmarkletLine, saveAddress} from './save-bookmarklet-model.mjs';
import {createMemoThread} from './memo-thread.js';
import {mountLinkLine, detachLinkLine} from './link-line.js'; // LINK-서로연결(요청 4325): 글 아래 '연결' 줄
import {endpointOfReading} from './link-model.mjs';
import {fullNow, fullKnown} from './link-store.js';
import {loadMemos} from './memo-store.js';
import {SPLIT_QUERY} from './screen-width.mjs';
import {mountSplitResize} from './split-resize.js';
import {followPane} from './follow-pane.js';
import {foldSpot} from './fold-spot.js';
import {registerScreenFind, refreshScreenFind, finderOf, toolsBox} from './screen-find.js';
import {noteShut, unknownNoteShut, lockReady, askNoteLock} from './source-lock.js'; // SEC-기능PIN잠금: 직접 쓴 글의 노트가 잠근 폴더에 있나
import {freshRead, quickAct, isPending, touched} from './quick-act.js'; // UI-바로반영(이슈 3885): 저장 빼기 등 누른 뜻이 서버에 들어간 뒤에 목록을 읽는다

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const btn = (cls, text, data) => { const b = el('button', cls, text); b.type = 'button'; for (const [k, v] of Object.entries(data || {})) b.dataset[k] = v; return b; };
const view = () => document.getElementById('readingView');
const wide = () => window.matchMedia?.('(min-width: 761px)').matches;
// S70-58 READ-두칸보기(사용자 11/26 06:12 "읽을 거리랑 저장한 글 왼쪽 목록 오른쪽 본문 형태로 개편 드래그 폭 조절 가능하게 / 폴드 펼침 이야기임"):
// 칸 나누기 폭(screen-width.mjs 600px~ — 조직 관리·자료실과 같은 값)이면 왼쪽 목록 | 오른쪽 글 보기 두 칸. 목록은 그대로 남고, 처음 들어오면 맨 위 글을 오른쪽에 연다
// (저절로 연 글은 읽음으로 치지 않음 — 읽을 거리와 같은 규칙). 가운데 경계는 공용 split-resize.js(서버 view_prefs.split_ratio.reading).
// News에서 온 줄도 두 칸에서는 오른쪽 칸에 연다(목록이 남아야 하므로). 그 글의 News 쪽 밑줄도 같이 칠한다. 그 아래 폭(폰·접은 폴드)은 지금처럼 목록 → 글(뒤로 = 목록).
const SPLIT = window.matchMedia?.(SPLIT_QUERY);
const split = () => !!SPLIT?.matches;
const here = () => window.KPTURouter?.current === 'reading' && !document.hidden;
// S69-BM: PC 크롬 즐겨찾기 막대용 저장 버튼(북마클릿) 줄은 마우스로 쓰는 넓은 화면에서만 그린다(폰·펼친 폴드·폰 앱에서는 만들지 않음).
const pcBrowser = () => wide() && !!window.matchMedia?.('(pointer: fine)').matches && !isPhoneApp(navigator.userAgent);
const bookmarklet = () => bookmarkletLine(saveAddress(window.KPTUAuth?.APP_ROOT || new URL('./', location.href).href));

function install() {
  if (document.getElementById('readingView')) return;
  document.getElementById('appView')?.insertAdjacentHTML('beforeend', '<section id="readingView" class="view-panel hidden" aria-label="저장한 글"><div class="rd-wrap"><div class="rd-list" data-rd-list></div><div class="rd-detail" data-rd-detail hidden></div></div></section>');
}

const state = {rows: [], loaded: false, failed: false, filter: DEFAULT_FILTER, open: null, body: null, bodyFor: null, note: null, adding: false, addError: '', lines: new Map(), scope: '',
  newsOn: false, editing: null, editBusy: false, editNote: '', noteBusy: null,
  // S70-83 폴더: folders(서버 app_reading_folders, 폴더 안 폴더), foldersReady(표·칸이 있는 서버 — 아니면 '전체'·'폴더 없음' 두 줄만), folder(고른 곳: ''(전체)·OUTSIDE·폴더 id),
  // boxOpen(폴더 상자 접기)·folderOpen(펼친 폴더 id) — 화면 메모리만.
  folders: [], foldersReady: false, folder: '', boxOpen: true, folderOpen: new Set()};
const scopeNow = () => { const c = window.KPTURuntime?.context?.read?.(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
const rowOf = id => state.rows.find(r => r.id === id) || null;
// S71-69 SHARE-글공유(사용자 결정 2026-11-26 "기사는 링크로 공유"): 저장한 글 하나 → 공유할 제목·원래 주소(http·https 아니면 null — 칸을 두지 않음).
const shareOf = id => { const row = rowOf(id); return row ? articleShare({title: lineOf(row).title, url: row.url}) : null; };
const shareRow = id => { const d = shareOf(id); return d ? shareArticleLink(d) : null; };
// S70-24 READ-저장한글기본전체(사용자 11/25 "전체를 기본으로 / 탭 누르면 전체가 나오는"): 보기 탭 상태 주인은 state.filter 하나.
// 메뉴로 들어오면(라우터가 주소의 자리 값을 지움) 늘 [전체], 주소에 ?tab=이 적혀 들어오면(뒤로가기·새로고침·링크) 그 보기.
// 고른 보기는 주소에만 적는다(replaceState — 기록 칸을 늘리지 않음). 기기·서버에 '마지막 보기'를 따로 두지 않는다.
const filterFromUrl = () => keepFilter(window.KPTURouter?.place?.('reading')?.tab);
function setFilter(v) {
  state.filter = keepFilter(v);
  window.KPTURouter?.setPlace?.('reading', {tab: state.filter === DEFAULT_FILTER ? null : state.filter});
  // RTB2: 아래 막대(read-bar.js)·머리 제목(topbar-actions.js)이 지금 보기를 다시 그린다.
  window.dispatchEvent(new CustomEvent('kptu:read-place', {detail: {view: 'reading', tab: state.filter}}));
}
// MENU125b: 아래 막대·왼쪽 메뉴 [저장한 글]을 이 화면에서 다시 누르면(read-bar.js) 늘 [전체]. 옛 [밑줄]·[메모] 보기 부탁은 없다 — 그 둘은 노트 안 [밑줄·메모] 칸이다.
window.addEventListener('kptu:reading-all', () => {
  if (window.KPTURouter?.current !== 'reading' || state.filter === DEFAULT_FILTER) return;
  setFilter(DEFAULT_FILTER); drawList();
});
// S70-83 고른 폴더도 보기 탭과 같은 방식(주소 ?folder=에만, 기록 칸 늘리지 않음). 폴더 목록을 읽기 전에는 주소 값을 그대로 들고 있다가 읽은 뒤 맞춘다.
const folderFromUrl = () => String(window.KPTURouter?.place?.('reading')?.folder || '');
function setFolder(v) {
  state.folder = v || '';
  window.KPTURouter?.setPlace?.('reading', {folder: state.folder || null});
}
const folderNow = () => (state.foldersReady ? keepFolder(state.folder, state.folders) : '');
const folderById = id => state.folders.find(f => f.id === id) || null;
// 직접 쓴 글은 노트가 본문이라 그 노트의 폴더가 잠겼으면 이 화면에서도 가린다: 목록은 '잠김' 줄(누르면 그 자리 PIN 창), 찾기에는 걸리지 않고, 열린 글은 닫는다. 그릴 때마다 묻는다.
const shut = row => isNoteRow(row) && (place => (place ? noteShut(place) : unknownNoteShut()))(notePlace(row));
const entriesNow = () => entriesOf(state.rows);
const masked = e => (shut(e.row) ? {...e, row: lockedRow(e.row), locked: true} : e);
// S70-57(사용자 11/26 "메뉴별 검색창은 '<메뉴>에서 찾기'로 통일 / 검색창은 하나로만"): 맨 위 칸이 '저장한 글에서 찾기' — 지금 탭 목록을
// 제목·매체로 거른다. 이 화면 메모리만(서버 검색 없음).
let findText = '', findQuery = '';
// S70-67 SEARCH-비슷한것찾기: 공용 판정(띄어쓰기 무시·오타·초성·앞부분, 비슷한 말), 맞은 정도 순, 맞은 부분 굵게.
const finder = finderOf('reading', () => findText);
const ranked = (list, texts) => (findQuery ? finder().rank(list, texts) : list);
registerScreenFind('reading', {
  label: '저장한 글에서 찾기',
  active: () => window.KPTURouter?.current === 'reading' && !!view() && !view().classList.contains('hidden') && !view().querySelector('[data-rd-list]')?.hidden,
  value: () => (findQuery ? findText : ''),
  marks: '#readingView [data-rd-list]',
  apply: (raw, {again} = {}) => { findText = String(raw ?? ''); const next = findText.trim().toLowerCase(); if (next === findQuery && !again) return; findQuery = next; drawList(); },
});
// News에서 열 수 있는 줄의 원래 글({type,id}) — News 기능 키가 있을 때만.
const newsLinkOf = id => (state.newsOn ? linkOf(rowOf(id)) : null);
// S69 [수정](사용자 11/24 "목록에서 ... 안에 수정 버튼도 있어야"): 어느 창으로 고치나 — 한 곳만.
// 'news': News에서 온 뉴스 기사(키가 있을 때) — 그 글 보기의 ⋯ [수정] 창(now-detail, 제목의 주인이 공용 기사라 거기서 고친다).
// 'own': 직접 넣은 줄·키가 없을 때 — 이 화면 글 보기 안의 제목·매체 칸(이 표가 제목의 주인).
// null: News에서 온 사회운동 글(키가 있을 때) — 제목은 수집한 그대로이고 News 글 보기에도 제목 수정이 없다.
const editKind = id => { if (isNoteRow(rowOf(id))) return 'note'; const l = newsLinkOf(id); return !l ? 'own' : l.type === 'news' ? 'news' : null; };
let layer = null;
// 요청 5553번 A-10: 고치던 제목·매체·붙여 넣은 본문이 있으면 뒤로가기·[‹]·다른 글 열기는 먼저 묻는다(전에는 묻지 않고 버렸다). [취소]는 버리겠다는 뜻이라 묻지 않는다.
const EDIT_LEAVE = '수정하던 내용을 저장하지 않고 닫을까요?';
const editDirty = () => {
  const form = state.editing && detailBox?.querySelector('[data-rd-edit-form]'), row = form && rowOf(state.editing);
  return !!row && [['title', realTitle(row.title)], ['site', row.site || ''], ['body', '']].some(([name, was]) => { const box = form.elements[name]; return !!box && box.value.trim() !== String(was ?? '').trim(); });
};
/** 고치던 것이 없거나 버려도 된다고 하면 true. 저장 중이면 false. */
async function leaveEdit(anchor) {
  if (state.editBusy) return false;
  return !editDirty() || await askConfirm(anchor, {text: EDIT_LEAVE, ok: '닫기', cancel: '머물기', danger: true}) === true;
}
window.addEventListener('kptu:before-reload', e => { if (e.detail && editDirty()) e.detail.otherDraft = true; });
// 요청 4861번: [수정] 칸(제목·매체)은 읽던 글 위의 한 겹이다(edit-back.js) — 뒤로가기·[취소]·[저장] = 읽던 그 글, 한 번 더 = 목록.
const editBack = createEditBack({
  name: 'reading-edit',
  close: ({ask} = {}) => { if (state.editBusy || (editDirty() && !ask?.(EDIT_LEAVE))) return false; state.editing = null; state.editNote = ''; void editBack.off(); drawDetail(); return true; },
  reopen: () => { if (state.open && !state.editing) void startEdit(state.open); },
});

// 겹친 읽기: 먼저 떠난 읽기가 뒤따르는 자료(폴더·휴지통 수)를 기다리다 늦게 끝나면, 그 옛 목록으로 새 목록을 덮지 않는다(방금 넣은 글이 사라졌다).
let loadRun = 0, loadedRun = 0;
async function load() {
  const run = ++loadRun;
  if (state.scope !== scopeNow()) { state.scope = scopeNow(); state.rows = []; state.loaded = false; state.open = null; state.body = null; state.bodyFor = null; state.note = null; askedFull = false; state.lines.clear(); state.newsOn = false; state.folders = []; state.foldersReady = false; state.folderOpen.clear(); autoTried.clear(); titleHold.clear(); }
  const scope = state.scope;
  // newsOn: News 기능 키가 있다는 답일 때만 true(모르면 false — 그 사람에게 서버가 거절할 수 있는 길을 부르지 않는다).
  const news = myFeaturesOrNull().catch(() => null).then(features => { if (scope !== state.scope) return; state.newsOn = Array.isArray(features) && features.includes('outside'); });
  // S70-83: 폴더 표(app_reading_folders)는 목록과 함께 읽는다. 표나 글의 폴더 칸이 없는 서버(DB 적용 전)면 폴더 없이 지금처럼.
  const folders = readFolders().catch(() => ({ready: false, folders: []}));
  // TRASH-저장한글: 폴더 나무 맨 아래 '휴지통 N'은 목록과 함께 읽는다(처음 그릴 때부터 그 줄이 있게 — 나중에 끼어들지 않음).
  const trashN = loadTrashCount();
  // V91-TT2(저장한 글 첫 열기 깜박임): 줄은 사본 제목 맞춤(matchTitles)까지 마친 뒤 한 번에 state에 넣는다 — 영어 제목이 먼저 그려졌다가 한국어로 바뀌지 않게.
  // UI-바로반영(이슈 3885): 읽기부터 제목 맞춤까지를 freshRead 한 번으로 — 그 사이 [읽음]을 누르거나 글을 열면(열면 읽음) 다시 읽어, 옛 줄이 방금 바꾼 표시를 덮지 않게.
  let listed = null;
  try { listed = await freshRead(async () => { const rows = await listItems(); await news; await lockReady(); if (rows && state.newsOn) await matchTitles(rows); return rows; }); } catch { /* 아래에서 실패로 */ }
  const got = await folders;
  if (scope === state.scope && run >= loadedRun) { state.folders = sortFolders(got.folders); state.foldersReady = !!got.ready && folderColumn() === true; }
  await news;
  await trashN;
  const was = state.open ? rowOf(state.open) : null;
  if (scope !== state.scope || run < loadedRun) { /* 더 새 읽기가 이미 그 자리에 있다 */ }
  else if (listed) { loadedRun = run; state.rows = listed; state.failed = false; state.loaded = true; followOpen(was); }
  else state.failed = true;
  void loadHighlights().then(() => draw()).catch(() => {});
  void loadMemos({force: true}); // S69-94: [메모 n]·[메모] 탭·글 아래 메모 칸(다 읽으면 onMemos가 다시 그린다)
}

// 이슈 4837번: 지웠다가 [되돌리기]로 살린 글은 서버가 새 번호로 다시 만든다. 그 사이 옛 줄을 눌러 열었으면 새 목록에 옛 번호가 없어 열린 글이 닫혔다 —
// 같은 기사에 연결된 줄이 있으면 열린 글을 그 줄로 옮긴다(없으면 정말 지워진 글이라 지금처럼 닫힌다).
function followOpen(was) {
  if (!was || rowOf(was.id)) return;
  const to = state.rows.find(r => ['news_article_id', 'outside_article_id'].some(k => was[k] && r[k] === was[k]));
  if (!to) return;
  if (state.editing === was.id) state.editing = to.id;
  void openItem(to.id, {highlight: state.reveal});
}

// S69 READ-제목하나(사용자 11/24 "목록에서 이상한 제목이 보임"): News에서 온 줄 중 사람이 글 보기에서 제목을 고친 기사(손으로 넣은 기사)는
// 그 제목이 주인이다. 목록을 읽을 때 사본이 다르면 사본을 맞춘다. V91-TT2: 맞춤 값은 그리기 전에 받아 줄에 먼저 적용하고(목록·글 보기·검색·홈이 처음부터
// 같은 제목), 서버 저장은 그리기와 무관하게 뒤에서 한다. 못 읽으면 원래 제목 그대로 그리고 다음에 열 때 다시.
async function matchTitles(rows) {
  let fixes = [];
  try { fixes = await linkedTitleFixes(rows); } catch { return; }
  if (!fixes.length) return;
  const title = new Map(fixes.map(f => [f.id, f.title]));
  for (const r of rows) if (title.has(r.id)) { titleHold.set(r.id, {from: r.title, to: title.get(r.id)}); r.title = title.get(r.id); }
  void saveLinkedTitles(fixes);
}
// 서버 줄(글 열기·읽음·사업영역 저장의 답)을 메모리 줄에 얹는다. 맞춤 저장이 아직 안 끝났거나 실패했으면 서버 줄은 원래(영어) 제목이라 그냥 얹으면
// 목록·글 보기 제목이 영어로 되돌아간다 — 서버 제목이 원래 그대로인 동안만 맞춘 제목을 지키고, 서버가 달라졌으면(저장됨·사람이 고침) 서버 값을 따른다.
const titleHold = new Map(); // id → {from: 원래 제목, to: 맞춘 제목}
// mark: 그 서버 줄을 읽기 시작할 때 잰 값 {n: touched, busy: 그때 저장 중이었는지}(없으면 지금 저장 중인지만 본다).
function adopt(row, server, {mark = null} = {}) {
  if (!row || !server) return row;
  // UI-바로반영(이슈 3885): 방금 누른(또는 열며 저장한) 읽음 표시가 아직 서버에 들어가기 전이거나 그 줄을 읽는 사이에 눌렸으면, 그 전에 읽은 서버 줄의 옛 값으로 덮지 않는다.
  const key = 'reading:' + row.id, mine = isPending(key) || (mark && (mark.busy || touched(key) !== mark.n)) ? row.read_at ?? null : undefined;
  Object.assign(row, server);
  if (mine !== undefined) row.read_at = mine;
  const hold = titleHold.get(row.id);
  if (hold && typeof server.title === 'string') { if (server.title === hold.from) row.title = hold.to; else titleHold.delete(row.id); }
  return row;
}

// ---------- 사업영역 꼬리표 ----------
let areaNames = null;
async function loadAreas() {
  try {
    if (!window.KPTUProjectCatalog) await import('./project-catalog.js');
    const catalog = window.KPTUProjectCatalog, ctx = window.KPTURuntime?.context?.read?.();
    if (catalog?.load && ctx?.workspace?.id && ctx?.user?.id) await catalog.load({workspaceId: ctx.workspace.id, userId: ctx.user.id});
    return catalog?.snapshot?.().tree || [];
  } catch { return null; }
}
async function refreshAreaNames() {
  const rows = await loadAreas();
  if (!rows) return;
  const tree = areaTree(catalogAreas(rows));
  areaNames = id => areaChipText(tree, 'p:' + id) || '';
  draw();
}
const areaText = id => (id && areaNames ? areaNames(id) : '');

// ---------- 목록 ----------
let switchHost = null;
// S71-26: 화면 이름 줄의 ＋(글 추가). 그리기는 여기 한 번, 누르기는 bind()의 누르기 처리(상자에도 같은 처리를 붙인다).
const tools = toolsBox('reading', 'reading');
const addBtn = btn('secondary rd-add ds-new', '+ 글 추가', {rdAdd: '1', ctxScreenItem: '글 추가'}); // S70-28: 빈 곳 우클릭 메뉴에도(context-menu.js — data-screen-tools-for로 찾음)
addBtn.setAttribute('aria-label', '글 추가'); addBtn.title = '글 추가';
tools.append(addBtn);
// SAVEDWRITE ①(요청 4607번, 사용자 결정 12/17 A①): ＋ 안 두 줄 — [주소로 넣기](지금의 주소 칸) · [직접 쓰기](노트 편집기 그대로, 저장하면 이 목록 맨 위).
// 직접 쓴 글 칸이 없는 서버(DB 20261217193000 적용 전 — noteColumn() false)면 메뉴 없이 지금처럼 주소 칸을 연다.
const ADD_ITEMS = [{act: 'url', label: '주소로 넣기'}, {act: 'write', label: '직접 쓰기'}];
const addMenu = createAnchoredMenu({id: 'rdAddMenu', className: 'feed-menu', label: '글 추가', historyKey: 'kptuReadingAddMenu',
  key: t => (t.dataset.rdAdd ? 'add' : ''),
  render: () => ADD_ITEMS.map(it => `<button type="button" class="row-act" data-rd-addact="${it.act}">${it.label}</button>`).join(''),
  onAction: button => {
    if (button.dataset.rdAddact === 'write') { void writeNew(); return; }
    state.adding = true; state.addError = ''; drawList();
  }});
function pressAdd() {
  if (noteColumn() === false) { state.adding = !state.adding; state.addError = ''; drawList(); return; }
  if (state.adding) { state.adding = false; state.addError = ''; drawList(); return; } // 주소 칸이 열려 있으면 ＋는 닫기(지금과 같음)
  addMenu.open(addBtn);
}
function rowEl(e) {
  const row = e.row, l = lineOf(row);
  const r = el('div', 'rd-row');
  r.dataset.rdOpen = row.id; r.tabIndex = 0; r.setAttribute('role', 'button');
  if (e.locked) { r.dataset.rdLocked = ''; r.dataset.lockHere = 'notes'; } else r.dataset.rdPick = row.id; // 잠긴 줄: 메뉴·고르기·밀기·끌기 없음(다른 잠긴 노트 줄과 같음)
  if (state.foldersReady && !e.locked) r.draggable = true; // S70-83: PC 마우스로 끌어 왼쪽 위 폴더 줄에 놓기(손가락 꾹 누르기는 고르기 그대로 — 폰은 ⋯ [폴더로 옮기기])
  if (state.open === row.id) r.classList.add('is-open');
  if (l.unread) r.classList.add('is-unread');
  const dot = el('span', 'rd-dot'); dot.setAttribute('aria-hidden', 'true');
  const title = el('span', 'rd-nm kptu-clamp', l.title); // 두 줄 말줄임은 공용(base-ui.css) — 한 줄·두 줄은 reading.css가 칸에 따라 정한다
  const meta = el('span', 'rd-meta', [l.site, l.day].filter(Boolean).join(' · '));
  r.append(dot, title, meta);
  // PCM5(2026-12-09 사용자 결정 대안 ①, C11): 줄 ⋯는 판정 한 곳(rowDotsShown)이 그릴 때만 — 넓은 화면은 ⋯ 없이 줄 우클릭·Shift+F10(rowContext)
  // 또는 손가락 꾹 눌러 고른 뒤 고르기 막대 [메뉴](touchPath: 폰은 오른쪽 밀기, 넓은 화면은 꾹 누르기 = 고르기 — bindRowHold).
  if (!e.locked && rowDotsShown({touchPath: true})) {
    const more = btn('rd-more icon-btn', '⋯', {rdMore: row.id}); more.setAttribute('aria-label', '저장한 글 메뉴: ' + l.title); more.setAttribute('aria-expanded', 'false');
    r.append(more);
  }
  const tag = areaText(l.area);
  const line = state.lines.get(row.id) || (fetching(row.id) ? stateLine(row, {busy: true}) : '');
  if (tag || line) {
    const sub = el('span', 'rd-sub');
    if (tag) sub.append(el('span', 'rd-tag', tag));
    if (line) sub.append(el('span', 'rd-line', line));
    r.append(sub);
  }
  r.setAttribute('aria-label', `${l.unread ? '안 읽음 · ' : ''}${l.title}${l.site ? ' · ' + l.site : ''}`);
  return r;
}
// STAB-main간헐(S73-141): 목록·글 보기는 그릴 때마다 줄과 글 보기 머리를 새로 만들어 ⋯ 단추도 새것이 된다. 글을 열면 받기 전·후로 두 번 그리므로
// 그 사이에 연 ⋯ 메뉴는 떨어진 옛 단추에 붙어 남고, 항목을 눌러도 공용 메뉴가 '연 단추가 없어졌다'며 동작을 버렸다([읽을 거리에서 보기]가 먹통).
// 그리기 두 곳을 공용 keepMenus로 감싸 열린 메뉴를 같은 자리(목록 줄 / 글 보기 머리)의 새 ⋯로 옮긴다 — 새 ⋯가 없으면 닫는다.
const RD_SPOT = {attrs: ['data-rd-more', 'data-rd-pick'], zones: ['[data-rd-detail]', '[data-rd-list]']};
function drawList() { keepMenus([menu], RD_SPOT, paintList); }
function drawDetail() { keepMenus([menu], RD_SPOT, paintDetail); }
function paintList() {
  const box = view()?.querySelector('[data-rd-list]');
  if (!box) return;
  // S71-26 SAVED-머리한줄(사용자 11/26 "+ 를 돋보기 우측으로"): ＋는 목록 머리 줄이 아니라 화면 이름 줄 찾기 오른쪽(공용 단추 상자 screen-find.js toolsBox —
  // 폰·폴드 앱 머리 줄 [W 저장한 글 · 찾기 · ＋], PC 맨 위 줄 검색 칸 오른쪽). ＋ 하나만 있던 폰 목록 머리 줄(.rd-head)은 없앴다.
  // 목록 첫 줄은 보기 탭(.rd-switch)뿐 — 폰은 하단바 위 공용 전환 줄, PC 틀은 목록 맨 위. 화면 이름은 앱 머리 줄·PC 위 줄 한 곳(S70-40b·S70-57).
  addBtn.setAttribute('aria-expanded', String(state.adding));
  const parts = [];
  if (state.adding) {
    const form = el('form', 'rd-form');
    form.dataset.rdForm = '1';
    const input = el('input', 'rd-url');
    input.type = 'text'; input.inputMode = 'url'; input.name = 'url'; input.placeholder = 'https://… 읽을 글 주소'; input.setAttribute('aria-label', '읽을 글 주소'); input.autocomplete = 'off'; input.maxLength = 2000;
    // 다시 그려도(목록·칩이 늦게 와도) 쓰던 주소와 글자 칸 초점은 그대로.
    const was = box.querySelector('input.rd-url');
    if (was) { input.value = was.value; if (document.activeElement === was) queueMicrotask(() => { if (input.isConnected) { input.focus({preventScroll: true}); try { input.setSelectionRange(was.selectionStart, was.selectionEnd); } catch { /* 고를 수 없는 칸 */ } } }); }
    const save = btn('mini primary', '저장'); save.type = 'submit';
    form.append(input, save, btn('mini', '닫기', {rdAddClose: '1'}));
    parts.push(form);
    if (state.addError) parts.push(el('p', 'rd-line rd-bad', state.addError));
    if (pcBrowser()) {
      // 끌어 놓기용 링크 + [한 줄 복사]. 이 화면에서 링크를 누르면 실행하지 않는다(click에서 막음).
      const bm = el('p', 'rd-line rd-bm');
      bm.dataset.rdBm = '1';
      const a = el('a', 'rd-bm-link', `${APP_NAME} 저장`);
      a.href = bookmarklet(); a.dataset.rdBmLink = '1';
      bm.append('크롬 버튼: ', a, ' ', btn('mini', '한 줄 복사', {rdBmCopy: '1'}));
      parts.push(bm);
    }
    queueMicrotask(() => { if (input.isConnected && !input.value) input.focus({preventScroll: true}); });
  }
  if (state.failed && !state.rows.length) {
    box.replaceChildren(...parts);
    box.insertAdjacentHTML('beforeend', failHtml({retry: 'data-rd-retry'}));
    return;
  }
  if (!state.loaded) { box.replaceChildren(...parts); box.insertAdjacentHTML('beforeend', waitHtml({rows: 4})); return; }
  const entries = entriesNow();
  // S68-48 READ-보기탭아래(사용자 11/23 12:42 "안읽음 전체 밑줄도 다른 버튼 있는 메뉴처럼 하단 가운데 정렬"): [안 읽음 n][전체][밑줄]은
  // 위쪽 칩 줄이 아니라 공용 ⑤ 보기 바꾸기(renderFilterChips seg — .ds-seg) 한 줄. 자리는 노트 보기 탭과 같은 공용 규칙(ui-standard.css 폰 전환 줄):
  // 폰·펼친 폴드(~760px) 하단바 바로 위 가운데, PC 틀(761px~) 제목 줄 오른쪽([+ 추가] 앞). 따로 칩 줄은 없다.
  // RTB2(2026-12-10 사용자 결정, 요청 3992): [밑줄]·[메모]는 [읽기] 아래 막대(read-bar.js)의 칸이 되었다 — 이 줄은 저장한 글 안 거르기 [전체 | 안 읽음 n]만,
  // 아래가 아니라 목록 맨 위(아래 자리는 막대가 쓴다). 밑줄·메모 보기에서는 이 줄이 없다(그 보기는 내가 남긴 것 모아 보기 — 저장한 글 거르기가 아님).
  const f = keepFilter(state.filter);
  if (f === 'all' || f === 'unread') {
    switchHost ||= el('div', 'rd-switch');
    renderFilterChips(switchHost, {options: filterOptions(entries), value: f, label: '저장한 글 거르기', seg: true,
      onChange: v => { setFilter(v); drawList(); }});
    parts.unshift(switchHost);
  }
  parts.push(folderBoxEl(entries));
  const shown = ranked(findQuery ? shownEntries().filter(e => !e.locked) : shownEntries(), e => { const l = lineOf(e.row); return [l.title, l.site]; });
  const list = el('div', 'rd-rows');
  list.dataset.rdRows = '1';
  for (const e of shown) list.append(rowEl(e));
  if (!shown.length) list.append(emptyEl(folderNow() && entries.length ? '이 폴더에 글이 없어요' : emptyText(keepFilter(state.filter), entries.length)));
  parts.push(list);
  // 다시 그려도(다시 들어와 새로 읽은 목록) 자판 초점이 있던 줄은 같은 글 줄에 그대로 둔다 — 위 주소 칸과 같은 규칙.
  // 그러지 않으면 초점이 화면 밖(body)으로 빠져 바로 누른 Enter가 사라진다(같은 줄을 그대로 다시 그리는 것뿐이라 다른 동작은 없다).
  const focusedId = box.contains(document.activeElement) ? document.activeElement.closest?.('[data-rd-open]')?.dataset.rdOpen : '';
  box.replaceChildren(...parts);
  if (focusedId) [...list.querySelectorAll('[data-rd-open]')].find(r => r.dataset.rdOpen === focusedId)?.focus({preventScroll: true});
  if (!state.open && shown.length && split()) queueMicrotask(autoOpenTop);
}

// 지금 보기 탭 + 고른 폴더에 드는 글(keep: 열어 둔 줄은 [안 읽음]에서 그 자리에 남김 — filterEntries 규칙).
const shownEntries = (keep = state.open || '') => { const sel = folderNow(); return filterEntries(entriesNow(), state.filter, keep).filter(e => inFolder(e.row, sel, state.folders)).map(masked); };

// ---------- S70-83 READ-저장한글폴더: 폴더 나무 ----------
// 왼쪽 목록 위 공용 폴더 상자·나무([파일]·노트·자료실과 같은 folder-tree-ui.mjs 상자·줄·꺾쇠 — 모양은 folder-tree.css 한 곳).
// 2026-11-28 사용자 결정: ① 폴더 안 폴더(여러 단계) ② 맨 위 '전체' 줄(기본 선택, 누르면 모든 글) — 폴더를 다시 눌러 전체로 돌아가는 동작은 없앴다.
// 나무 누르기는 공용 탐색기 규칙(folder-tree-press.mjs ftExplorePress, 표준 T10): 꺾쇠 = 펼치기·접기만, 이름 한 번 = 그 폴더 글만(이미 고른 줄이면 그대로),
//   이름 두 번 = 펼치기/접기 + 그 폴더, 키보드 → ← ↑ ↓ Enter(ftBindTreeArrows), 끄는 중 접힌 폴더 위에 머무르면 펼침(ftHoverExpander).
// 줄: '전체' + 폴더 나무(펼친 것만 하위가 보임, 고른 폴더의 위 폴더는 저절로 펼침) + 맨 아래 '폴더 없음'. 폴더 ⋯ = [새 폴더][이름 바꾸기][옮기기…][삭제], 머리 ＋ = 맨 위 새 폴더.
// 끌어 놓기(PC 마우스): 글 줄 → 폴더 줄·'폴더 없음'(그 폴더로 옮김), 폴더 줄 → 다른 폴더 줄(그 안으로)·'전체'(맨 위로). 놓을 곳 강조 nx-drop(D2), Esc = 브라우저 끌기 취소(D4).
//   자기 자신·자기 아래로는 놓을 곳이 되지 않는다(서버 트리거도 거절). 폰·손가락은 ⋯ [폴더로 옮기기]·[옮기기…](공용 옮길 곳 창 — 표준 F1).
// 폴더 삭제(노트 폴더와 같은 규칙): 안의 글·폴더는 한 단 위로(맨 위였으면 글은 '폴더 없음', 폴더는 맨 위로). 글은 지우지 않는다. [되돌리기]가 있어 묻지 않는다(K1).
// DB 적용 전(표·칸 없음)에는 '전체' 한 줄만(만들기·옮기기 없음). 접기·펼침은 화면 메모리만(기기 저장 없음).
//   폰(760px 이하)은 [파일]·노트 폰 나무처럼 꺾쇠 없이(표준 T5 — 이름 누르기 = 그 자리 펼치기): 이름 누르기 = 그 폴더 글 + 그 자리 펼치기,
//   이미 고른 폴더를 다시 누르면 접기·펼치기만(고른 곳 그대로). 들어가기 메뉴는 없다(아래 목록이 늘 그 폴더 글).
let folderHost = null;
const PHONE = window.matchMedia?.('(max-width:760px)');
const phone = () => !!PHONE?.matches;
const curKey = () => folderNow() || ALL;
function folderBoxEl(entries) {
  folderHost ||= el('div', 'rd-folders');
  folderHost.dataset.rdFolders = '1';
  const ready = state.foldersReady, cur = curKey(), tog = !phone();
  // DB 적용 전(표·칸 없음)에는 모든 글이 '폴더 없음'이라 두 줄이 같다 — '전체' 한 줄만.
  const all = folderTreeRows({folders: ready ? state.folders : [], rows: entries.map(e => e.row), open: state.folderOpen, selected: folderNow()});
  const rows = ready ? all : all.filter(r => r.key === ALL);
  const body = rows.map(r => ftFolderRowHtml({name: r.name, count: r.count, countLabel: r.countLabel, depth: r.depth, open: r.open, hasContent: r.hasKids, current: cur === r.key, tree: true,
    className: r.folder ? '' : r.key === ALL ? 'rd-folder-all' : 'rd-folder-out',
    rowAttrs: {'data-rd-drop': ready ? r.key : null, 'data-rd-fdrag': ready && r.folder ? r.key : null, draggable: ready && r.folder ? 'true' : null},
    mainAttrs: {'data-rd-folder': r.key},
    toggle: tog ? {attrs: {'data-rd-ftog': r.key}, label: `${r.name} ${r.open ? '접기' : '펼치기'}`} : null,
    more: r.folder ? {attrs: {'data-rd-folder-more': r.key}, label: `${r.name} 폴더 메뉴`} : null})).join('');
  // TRASH-저장한글(trash-standard 3-1 — 나무가 있는 화면은 나무 맨 아래 '휴지통 N'): 누르면 공용 휴지통 창. 서버가 이 종류를 모르면(DB 적용 전) 줄 없음.
  const tn = trashCount;
  const trashRow = tn === null ? '' : ftTrashRowHtml({label: '휴지통', count: tn === '' ? '' : tn, countLabel: tn === '' ? '' : `휴지통 글 ${tn}개`, tree: true, emptyKey: READING_TRASH_KEY,
    attrs: {'data-rd-trash': '1', 'aria-haspopup': 'dialog'}});
  const add = ready ? `<button type="button" class="icon-btn ft-box-add rd-folder-add" data-rd-folder-add="1" data-ctx-screen-item="새 폴더" aria-label="새 폴더" title="새 폴더">＋</button>` : '';
  // 폴더 이름은 ftFolderRowHtml이 이스케이프한다(공용 부품). 상자는 통째로 다시 그린다(스크롤·초점은 redraw의 ftKeepPlace가 지킨다).
  const boxHtml = ftBoxHtml({head: '폴더', collapsible: true, caret: true, open: state.boxOpen, toggleAttrs: {'data-rd-fbox': '1'}, tail: add,
    body: `<div role="tree" aria-label="저장한 글 폴더" data-rd-ftree>${body}${trashRow}</div>`, attrs: {'data-rd-fbox-wrap': ''}, label: '저장한 글 폴더'});
  folderHost.replaceChildren();
  folderHost.insertAdjacentHTML('beforeend', boxHtml);
  return folderHost;
}
// 폴더 일 뒤 다시 그리기: 목록 칸 스크롤 자리·초점 그대로(표준 T7 — 공용 ftKeepPlace).
const redraw = () => { const box = view()?.querySelector('[data-rd-list]'); if (box) ftKeepPlace(box, drawList); else drawList(); };
function pickFolder(key) {
  const next = key === ALL ? '' : key;
  if (folderNow() === next) return;
  setFolder(next);
  drawList();
  // 두 칸에서 열린 글이 고른 폴더 밖이면 그 폴더 맨 위 글로 바꾼다(목록과 오른쪽 칸이 어긋나지 않게).
  if (split() && state.open && !shownEntries('').some(e => e.key === state.open)) { const first = shownEntries('').find(e => !e.locked); if (first) void openItem(first.key, {auto: true}); else closeDetail(); }
}
// 폰 이름 누르기: 다른 폴더 = 그 폴더 글 + 펼치기(하위가 있으면), 고른 폴더 = 접기·펼치기만. 누른 줄에 초점을 둔다.
function phonePress(key) {
  if (key !== curKey()) { if (folderById(key) && childrenOf(state.folders, key).length) state.folderOpen.add(key); pickFolder(key); }
  else if (folderById(key) && childrenOf(state.folders, key).length) toggleFolderOpen(key);
  view()?.querySelector(`[data-rd-folder="${CSS.escape(key)}"]`)?.focus({preventScroll: true});
}
function toggleFolderOpen(key, want = null) {
  if (!folderById(key)) return;
  const open = want ?? !state.folderOpen.has(key);
  if (open === state.folderOpen.has(key)) return;
  if (open) state.folderOpen.add(key); else state.folderOpen.delete(key);
  redraw();
}
async function addFolder(anchor, parentId = null) {
  if (!state.foldersReady) return null;
  if (!canMakeIn(state.folders, parentId)) { notify(`폴더는 ${FOLDER_DEPTH_LIMIT}단까지예요`, {error: true, record: false}); return null; }
  const v = await askText(anchor, {text: `새 폴더 이름 (${NAME_MAX}자까지)`, value: '', ok: '만들기', max: NAME_MAX});
  if (v === null) return null;
  return makeFolder(v, parentId);
}
async function makeFolder(text, parentId = null) {
  const got = folderName(text);
  if (!got.ok) { notify(got.message, {error: true, record: false}); return null; }
  if (nameTaken(state.folders, got.name, '', parentId)) { notify('같은 자리에 같은 이름 폴더가 있어요', {error: true, record: false}); return null; }
  try {
    const made = await createFolder({name: got.name, parent_id: parentId, sort_order: nextSort(childrenOf(state.folders, parentId))});
    state.folders = sortFolders([...state.folders, made]);
    if (parentId) state.folderOpen.add(parentId); // 만든 폴더가 보이게 그 자리를 펼친다(노트 폴더와 같음)
    redraw();
    return made;
  } catch { notify('폴더를 만들지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); return null; }
}
async function renameFolderAt(id, anchor) {
  const f = folderById(id);
  if (!f) return;
  const v = await askText(anchor, {text: `폴더 이름 (${NAME_MAX}자까지)`, value: f.name, ok: '저장', max: NAME_MAX});
  if (v === null) return;
  const got = folderName(v);
  if (!got.ok) { notify(got.message, {error: true, record: false}); return; }
  if (got.name === f.name) return;
  if (nameTaken(state.folders, got.name, id, parentOf(state.folders, id))) { notify('같은 자리에 같은 이름 폴더가 있어요', {error: true, record: false}); return; }
  try { Object.assign(f, await renameFolder(id, got.name)); }
  catch { notify('이름을 바꾸지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); return; }
  redraw();
}
const placeName = id => (id ? `'${folderById(id)?.name || '폴더'}'` : `'${OUTSIDE_NAME}'`);
// 폴더 삭제: 안의 글은 화면이 먼저 한 단 위로 옮기고(맨 위 폴더였으면 서버가 칸만 비움 = 폴더 없음), 안의 폴더는 서버 트리거가 한 단 위로.
// [되돌리기]: 같은 id·같은 상위·같은 순서로 다시 만들고 안의 폴더·글을 다시 그 안으로.
async function removeFolder(id) {
  const f = folderById(id);
  if (!f) return;
  const up = parentOf(state.folders, id);
  const kids = childrenOf(state.folders, id).map(k => k.id);
  const inside = state.rows.filter(r => r.folder_id === id).map(r => r.id);
  let moved = 0;
  try {
    if (up && inside.length) { const got = await moveItems(inside, up); moved = got.length; for (const r of got) Object.assign(rowOf(r.id) || {}, {folder_id: r.folder_id ?? null}); }
    await deleteFolder(id);
  } catch {
    notify(moved ? `글 ${moved}개는 옮겼지만 폴더를 삭제하지 못했어요 · 다시 해 주세요` : '폴더를 삭제하지 못했어요 · 잠시 뒤 다시', {error: true, record: false});
    redraw();
    return;
  }
  state.folders = state.folders.filter(x => x.id !== id).map(x => (kids.includes(x.id) ? {...x, parent_id: up} : x));
  for (const r of state.rows) if (r.folder_id === id) r.folder_id = up;
  state.folderOpen.delete(id);
  if (state.folder === id) setFolder(up || '');
  redraw();
  const what = [kids.length ? `폴더 ${kids.length}개` : '', inside.length ? `글 ${inside.length}개` : ''].filter(Boolean).join('·');
  notify(what ? `폴더를 삭제했어요 · ${what}는 ${up ? placeName(up) : '한 단 위'}로` : '폴더를 삭제했어요', {deleted: true, record: false, undo: async () => {
    try {
      const back = await createFolder({id: f.id, name: f.name, parent_id: f.parent_id || null, sort_order: f.sort_order});
      state.folders = sortFolders([...state.folders.filter(x => x.id !== back.id), back]);
      for (const k of kids) { const row = await moveFolder(k, back.id); state.folders = state.folders.map(x => (x.id === k ? {...x, ...row} : x)); }
      if (inside.length) { const got = await moveItems(inside, back.id); for (const r of got) Object.assign(rowOf(r.id) || {}, {folder_id: r.folder_id ?? null}); }
    } catch { notify('되돌리지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); }
    redraw();
  }});
}
// 폴더 옮기기(to null = 맨 위). 자기 자신·자기 아래·100단 넘기는 화면이 먼저 막고 서버도 거절한다. 옮긴 곳을 저절로 펼치지 않는다(T7).
async function placeFolder(id, to) {
  const f = folderById(id);
  if (!f || !state.foldersReady) return;
  const from = parentOf(state.folders, id), target = to || null;
  if (from === target) return;
  const why = moveBlocked(state.folders, id, target);
  if (why) { notify(why, {error: true, record: false}); return; }
  if (nameTaken(state.folders, f.name, id, target)) { notify('옮길 곳에 같은 이름 폴더가 있어요', {error: true, record: false}); return; }
  const oldSort = f.sort_order;
  try { Object.assign(f, await moveFolder(id, target, nextSort(childrenOf(state.folders, target)))); }
  catch (e) { notify(/CYCLE/.test(String(e?.message || '')) ? '자기 아래 폴더로는 옮길 수 없어요' : '옮기지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); return; }
  state.folders = sortFolders(state.folders);
  redraw();
  notify(`'${f.name}' 폴더를 ${target ? placeName(target) : '맨 위'}로 옮겼어요`, {record: false, undo: async () => {
    try { Object.assign(f, await moveFolder(id, from, oldSort)); state.folders = sortFolders(state.folders); }
    catch { notify('되돌리지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); }
    redraw();
  }});
}
// 글 옮기기(서버 한 번) → 화면 줄 맞춤. folderId null = 폴더 없음.
async function placeRows(ids, folderId, {quiet = false} = {}) {
  const list = ids.filter(id => rowOf(id) && (rowOf(id).folder_id || null) !== (folderId || null));
  if (!list.length) return 0;
  let got;
  try { got = await moveItems(list, folderId); }
  catch { notify('옮기지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); return 0; }
  for (const r of got) Object.assign(rowOf(r.id) || {}, {folder_id: r.folder_id ?? null});
  if (!quiet) notify(`${got.length === 1 ? '' : got.length + '개 '}${folderId ? `${placeName(folderId)}로 옮겼어요` : '폴더 없음으로 옮겼어요'}`, {record: false});
  draw();
  return got.length;
}
// 옮길 곳 창(표준 F1)이 보는 나무: 목록에 없는 상위를 가리키는 폴더는 맨 위로.
const sheetFolders = () => state.folders.map(f => ({...f, parent_id: parentOf(state.folders, f.id)}));
const sheetMkdir = async (parent, name) => { const made = await makeFolder(name, parent || null); if (!made) throw new Error('폴더를 만들지 못했어요.'); return made; };
// 글 ⋯ [폴더로 옮기기]: 맨 위(저장한 글) = 폴더 없음. [새 폴더]는 고른 폴더 안에 만든다.
async function moveToSheet(id, anchor) {
  const row = rowOf(id);
  if (!row || !state.foldersReady) return;
  const {openFolderSheet} = await import('./folder-dest-sheet.js');
  const cur = folderOfRow(row, state.folders);
  openFolderSheet({anchor, title: '옮길 곳', rootName: '저장한 글', note: '맨 위 = 폴더 없음', folders: sheetFolders,
    current: cur === OUTSIDE ? null : cur, start: cur === OUTSIDE ? null : cur,
    mkdir: sheetMkdir,
    onGo: async to => { await placeRows([id], to); }});
}
// 폴더 ⋯ [옮기기…]: 맨 위(저장한 글) = 맨 위 폴더로. 자기 자신·자기 아래는 고르면 까닭 + 단추 꺼짐(F2).
async function moveFolderSheet(id, anchor) {
  if (!folderById(id) || !state.foldersReady) return;
  const {openFolderSheet} = await import('./folder-dest-sheet.js');
  const cur = parentOf(state.folders, id);
  openFolderSheet({anchor, title: '옮길 곳', rootName: '저장한 글', note: '맨 위 = 맨 위 폴더로', folders: sheetFolders, current: cur, start: cur,
    blocked: to => moveBlocked(state.folders, id, to || null), mkdir: sheetMkdir,
    onGo: async to => { await placeFolder(id, to); }});
}

// 끌어 놓기(PC 마우스): 글 줄·폴더 줄 → 폴더 줄. 끄는 동안 반투명 조각(공용 drag-ghost.js), 놓을 줄 강조, 접힌 폴더 위에 머무르면 펼침(T10).
const DRAG_TYPE = 'application/x-kptu-reading';
let dragIds = null, dragFolder = null;
const hover = ftHoverExpander(key => toggleFolderOpen(key, true));
// 지금 끄는 것을 그 줄(key)에 놓을 수 있나.
function canDropOn(key) {
  if (!key) return false;
  if (dragIds) return key !== ALL; // 글: 폴더·폴더 없음
  if (dragFolder) return key === ALL ? parentOf(state.folders, dragFolder) !== null : key !== OUTSIDE && !!folderById(key) && !moveBlocked(state.folders, dragFolder, key) && parentOf(state.folders, dragFolder) !== key;
  return false;
}
function bindFolderDrag(box) {
  const clearDrop = () => { for (const n of box.querySelectorAll('.nx-drop')) n.classList.remove('nx-drop'); };
  const end = () => { dragIds = null; dragFolder = null; hover.stop(); clearDrop(); };
  box.addEventListener('dragstart', e => {
    if (!state.foldersReady) return;
    const frow = e.target.closest?.('[data-rd-fdrag]');
    const row = frow ? null : e.target.closest?.('.rd-row[draggable="true"]');
    if (!frow && !row) return;
    let label;
    if (frow) { dragFolder = frow.dataset.rdFdrag; dragIds = null; label = folderById(dragFolder)?.name || '폴더'; }
    else { const id = row.dataset.rdPick; dragIds = [id]; dragFolder = null; label = lineOf(rowOf(id)).title; }
    try { e.dataTransfer.setData(DRAG_TYPE, dragFolder || dragIds[0]); e.dataTransfer.setData('text/plain', label); e.dataTransfer.effectAllowed = 'move'; } catch { /* 끌기 자료를 못 쓰는 브라우저 */ }
    setDragGhostImage(e.dataTransfer, label);
  });
  box.addEventListener('dragover', e => {
    if (!dragIds && !dragFolder) return;
    const drop = e.target.closest?.('[data-rd-drop]'), key = drop?.dataset.rdDrop || '';
    clearDrop();
    const f = folderById(key);
    hover.over(f ? key : '', !!f && childrenOf(state.folders, key).length > 0 && !state.folderOpen.has(key));
    if (!canDropOn(key)) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'move'; } catch { /* 그대로 */ }
    drop.classList.add('nx-drop');
  });
  box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) { clearDrop(); hover.stop(); } });
  box.addEventListener('drop', e => {
    const key = e.target.closest?.('[data-rd-drop]')?.dataset.rdDrop || '';
    const ids = dragIds, fid = dragFolder, ok = canDropOn(key);
    end();
    if (!ok) return;
    e.preventDefault();
    if (fid) void placeFolder(fid, key === ALL ? null : key);
    else if (ids) void placeRows(ids, key === OUTSIDE ? null : key);
  });
  box.addEventListener('dragend', end);
}

const folderMenu = createAnchoredMenu({id: 'rdFolderMenu', className: 'feed-menu', label: '폴더 메뉴', historyKey: 'kptuReadingFolderMenu',
  key: t => t.dataset.rdFolderMore || '',
  row: t => t.closest('.ft-row'),
  // V91-MU1 ③ 폴더 줄 ⋯ 한 표(folder-row-menu.mjs): 새 폴더 · 이름 바꾸기 · 폴더로 옮기기… — 삭제.
  render: id => (folderById(id) ? folderRowItems({newFolder: canMakeIn(state.folders, id), rename: true, move: true, delete: true})
    .map(it => `<button type="button" class="row-act${it.danger ? ' feed-menu-danger' : ''}" data-rd-fact="${{newFolder: 'mkdir', rename: 'rename', move: 'move', delete: 'delete'}[it.key]}">${it.label}</button>`).join('') : ''),
  onAction: (button, active) => {
    const id = active.id, at = (active.trigger?.isConnected ? active.trigger : null) || view()?.querySelector(`[data-rd-folder-more="${CSS.escape(id)}"]`) || null;
    const act = button.dataset.rdFact;
    if (act === 'mkdir') void addFolder(at, id);
    else if (act === 'rename') void renameFolderAt(id, at);
    else if (act === 'move') void moveFolderSheet(id, at);
    else if (act === 'delete') void removeFolder(id);
  }});

// MENU125b(2026-12-17 03:27 사용자 결정, 안 A): [밑줄]·[메모] 모아 보기는 노트 안 [밑줄·메모] 칸 한 곳이다(노트·읽을 거리·저장한 글 어디서 남겼든 출처 칩으로 거름 — basket-notes.js).
// 이 화면의 옛 [밑줄]·[메모] 보기와 그 줄·잠금 줄 코드는 없앴다. 글 아래 메모 칸(memoThread)만 이 화면에 남는다.
const memoThread = createMemoThread();
let memoHost = null, linkHost = null, askedFull = false;

// ---------- 보기 ----------
let detailBox = null;
// 요청 5504번: 직접 쓴 글의 본문·첨부는 노트 읽기와 같은 부품으로 그린다(note-read-body.js · library-note-read.js) — 이 화면은 그리기를 따로 갖지 않는다.
// 그 부품은 직접 쓴 글을 열 때만 받는다. 그린 칸(notePane)은 글 보기를 다시 그려도(읽음·밑줄·연결 수) 그대로 둬 사진·영상이 다시 시작하지 않는다.
let notePane = null; // {note, prose, extras}
const notePainter = () => Promise.all([import('./note-read-body.js'), import('./library-note-read.js'), import('./note-doc.mjs')]).then(([a, b, c]) => ({...a, ...b, hasDoc: c.hasDoc}));
// 연 줄의 노트를 받은 답(getItem whole)에서 꺼내 그릴 준비까지 한다. 메모리 줄에는 목록과 같은 제목·글자만 남긴다.
async function takeNote(full) {
  const paint = await notePainter(), {title, raw_text} = full.note || {}, note = {attachments: [], ...full.note, id: full.note_id, raw_text: raw_text || ''};
  if (noteMarkdown(note) && !paint.hasDoc(note)) await (await import('./markdown-view.js')).preloadMarkdown(); // 기호 글자가 먼저 보였다 바뀌지 않게
  return {note: {...note, paint}, row: {...full, note: full.note && {title, raw_text, folder_id: full.note.metadata?.folder_id ?? null, folder: full.note.metadata?.folder ?? null}}};
}
const emptyBody = own => (own ? '쓴 글이 없어요.' : '받아 둔 원문이 없어요. 원래 페이지에서 읽어 주세요.');
const escText = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
function noteParts(prose) {
  const note = state.note;
  if (notePane?.note === note) return notePane;
  const extras = el('div', 'rd-note-extras'), html = el('div', 'basket-html-views'), photos = el('div', 'note-photos'), files = el('div', 'note-files');
  html.setAttribute('role', 'region'); html.setAttribute('aria-label', 'HTML 첨부 화면'); photos.setAttribute('role', 'region'); photos.setAttribute('aria-label', '사진'); files.setAttribute('role', 'region'); files.setAttribute('aria-label', '첨부 파일');
  extras.append(html, photos, files);
  extras.dataset.textSizeTarget = ''; extras.dataset.readWidthTarget = ''; // 본문과 같은 폭 규칙(reading.css)
  prose.classList.add('is-note');
  return (notePane = {note, prose, extras, html, photos, files, drawn: false});
}
// 칸이 문서에 붙은 뒤 한 번 그린다(늦게 오는 사진·마크다운은 붙은 칸에만 그려진다).
function paintNotePane(pane, painted) {
  if (pane.drawn) return;
  pane.drawn = true;
  const {note, prose} = pane, {paint} = note, rt = window.KPTURuntime, isCurrent = () => notePane === pane;
  const count = paint.paintNoteExtras(pane, note, {rt, esc: escText, isCurrent, fold: true});
  for (const more of pane.photos.querySelectorAll('.note-photo-more')) more.hidden = true; // 첨부 메뉴는 노트 화면에만 있다
  if (!note.raw_text && !paint.hasDoc(note)) { prose.hidden = count > 0; if (!count) prose.append(el('p', 'rd-faint', emptyBody(true))); return; }
  keepOldText(prose, oldNoteText(note.raw_text));
  const done = () => { if (isCurrent()) painted(); };
  paint.paintNoteBody(prose, note, {rt, room: true, docOpts: {embed: {toNote: () => void openNote(note.id)}}, isCurrent, onDoc: done, onText: done});
}
// 노트를 고치고 돌아왔을 때: 열린 직접 쓴 글만 다시 받아, 판이 달라졌으면 새로 그린다.
async function rereadNote() {
  const id = state.open, was = state.note;
  if (!was || state.bodyFor !== id) return;
  try {
    const full = await getItem(id, {whole: true});
    if (state.open !== id || state.note !== was || !full?.note || full.note.updated_at === was.updated_at) return;
    const got = await takeNote(full);
    if (state.open === id && state.note === was) { state.note = got.note; state.body = got.note.raw_text; }
  } catch { /* 보던 글 그대로 — 다음에 열 때 다시 */ }
}
let headReveal = null; // V91-RD1
function closeDetail({fromBack = false} = {}) {
  if (state.open && split()) window.KPTURouter?.setPlace?.('reading', {read: null});
  state.open = null; state.reveal = null; state.body = null; state.bodyFor = null; state.note = null; state.editing = null; state.editNote = ''; state.editBusy = false;
  void editBack.off({scroll: false});
  if (!fromBack && layer) { const l = layer; layer = null; void l.close(); }
  layer = null;
  draw();
}
function openLayer(id) {
  if (split() || layer) return;
  layer = window.KPTURouter?.layer?.open?.('reading-detail', {reopen: () => openItem(id), close: () => { layer = null; closeDetail({fromBack: true}); return true; }}) || null;
}
// picked = 사람이 고른 글(줄 누름·다른 기록의 연결 줄). 두 칸에서는 고른 글마다 뒤로가기 한 걸음(NAV-PC뒤로직전, 라우터 pick — News·통화와 같은 규칙).
// step = 이 화면 안에서 다른 창의 줄이 열어 달라고 한 글: 화면이 저절로 연 글 위에서도 한 걸음을 쌓는다(뒤로 한 번 = 누르던 창).
async function openItem(id, {highlight = null, auto = false, picked = false, step = false} = {}) {
  if (!isId(id)) return;
  if (shut(rowOf(id))) { if (!auto) askNoteLock(); return; }
  const had = state.open;
  if (state.editing !== id) { state.editing = null; state.editNote = ''; state.editBusy = false; void editBack.off({scroll: false}); }
  state.open = id; state.body = null; state.bodyFor = null; state.note = null; state.reveal = highlight; state.revealing = false; // HL-밑줄위치로: 본문·밑줄이 그려진 뒤 drawDetail 끝에서 한 번 옮긴다(여기서 미리 부르지 않는다)
  openLayer(id);
  if (!state.editing) editBack.adopt(); // 수정 중 새로고침: 기록에 남은 수정 칸을 이어받아 돌려준다(뒤로가기가 헛돌지 않게)
  draw();
  if (split() && !auto) window.KPTURouter?.setPlace?.('reading', {read: id}); // 새로고침해도 같은 글(저절로 연 맨 위 글은 남기지 않는다)
  if (picked && split() && had !== id) window.KPTURouter?.pick?.record?.('reading', {read: id}, {fromNone: step || !had});
  if (!auto) void markOpened(id);
  try {
    const mark = {n: touched('reading:' + id), busy: isPending('reading:' + id)}, full = await getItem(id, {whole: true}), got = full && isNoteRow(full) ? await takeNote(full) : null; await lockReady(); if (state.open !== id) return;
    if (shut(full)) { closeDetail(); if (!auto) askNoteLock(); return; }
    state.body = isNoteRow(full || rowOf(id)) ? noteText(full || rowOf(id)) : full?.body || ''; state.bodyFor = id; state.note = got?.note || null; // 직접 쓴 글은 노트가 본문
    if (full) adopt(rowOf(id), got?.row || full, {mark});
  }
  catch { if (state.open === id) { state.body = null; state.bodyFor = 'failed:' + id; } }
  draw();
  const cur = rowOf(id);
  if (cur && !isNoteRow(cur) && cur.body_state === 'pending' && !fetching(id)) void startFetch(cur);
}
const marksOf = row => { const lk = linkOf(row); return [...sourceMarks('reading', row.id), ...(lk ? sourceMarks(lk.type, lk.id) : [])]; }; // S70-80: 밑줄 + 형광펜(글 안 표시)
function paintDetail() {
  detailBox ||= view()?.querySelector('[data-rd-detail]');
  const box = detailBox, listBox = view()?.querySelector('[data-rd-list]');
  if (!box) return;
  const now = state.open ? rowOf(state.open) : null, row = now && !shut(now) ? now : null;
  if (!row) { notePane = null; headReveal?.destroy(); headReveal = null; box.hidden = true; box.replaceChildren(); memoThread.detach(); if (linkHost) detachLinkLine(linkHost); if (listBox) listBox.hidden = false; view()?.classList.remove('rd-reading'); refreshScreenFind(); return; }
  view()?.classList.add('rd-reading');
  if (listBox) listBox.hidden = !split();
  refreshScreenFind(); // 폰은 글 보기가 목록 대신 — 그동안 맨 위 칸은 이 화면 찾기가 아니다
  const l = lineOf(row);
  // S70-40b READ-글보기머리(docs/design/reading-screens.md 4절·5절 ①③ (가)): 공용 '글 보기 머리'(ui-standard.css .ds-doc-*) —
  // 첫 줄 = [‹](폰) 출처 · 날짜 · 사업영역 꼬리표 + 오른쪽 작은 아이콘 줄 [↗ 원래 페이지][−][+][⋯], 둘째 줄 = 제목(두 줄까지 줄바꿈, 말줄임 없음).
  // 첫 줄은 왼쪽 목록 머리 줄과 같은 32px 줄이라 두 칸 위 끝이 맞는다. 테두리 단추 줄(.rd-acts)은 없앴고 동작은 모두 ⋯(목록 줄 ⋯과 같은 메뉴) 안.
  const parts0 = [];
  const bar = el('div', 'ds-doc-top rd-dhead');
  if (!split()) { const back = btn('rd-back icon-btn', '‹', {rdBack: '1'}); back.setAttribute('aria-label', '목록으로'); bar.append(back); }
  const meta = el('p', 'ds-doc-meta rd-meta-line', [l.site, l.day ? l.day + ' 저장' : ''].filter(Boolean).join(' · '));
  const tag = areaText(l.area);
  if (tag) meta.append(' · ', el('span', 'rd-tag', tag));
  const icons = el('span', 'ds-doc-icons');
  if (row.url) { // 직접 쓴 글(SAVEDWRITE ①)은 원래 페이지가 없다
    const src = el('a', 'ds-doc-icon rd-src', '↗');
    src.href = row.url; src.target = '_blank'; src.rel = 'noopener noreferrer'; src.title = '원래 페이지'; src.setAttribute('aria-label', '원래 페이지 (새 창)');
    icons.append(src);
  }
  // S68-33 READ-글자크기: [−][+](공용 text-size.js — News 글 상세와 같은 단추·같은 서버 값). 본문 칸만 커지고 작아진다.
  icons.insertAdjacentHTML('beforeend', textSizeHtml() + readWidthHtml()); // READ-본문폭: [↔] 글자 크기 곁(같은 모양, 폭 단계 돌려 고르기 — 서버 값)
  icons.insertAdjacentHTML('beforeend', docIconBtn({icon: 'more', label: '이 글 메뉴', cls: 'rd-head-more', attrs: 'data-rd-head-more="1" aria-haspopup="true" aria-expanded="false"'}));
  icons.lastElementChild.dataset.rdMore = row.id;
  bar.append(meta, icons);
  const title = el('h2', 'ds-doc-title rd-title rd-doc', l.title);
  // V91-RD1: 머리(첫 줄 + 제목)는 한 묶음 — 위로 밀면 맨 위에 붙어 다시 보인다(공용 read-head-reveal.js). 수정 칸·실패 줄·본문은 묶음 밖.
  const head = el('div', 'rh-head'); head.dataset.rhHead = ''; head.append(bar, title);
  if (state.editing === row.id) parts0.push(editForm(row));
  const parts = [head, ...parts0];
  const busy = fetching(row.id);
  const line = state.lines.get(row.id) || stateLine(row, {busy});
  if (line) {
    const p = el('p', 'ds-doc-fail rd-line', line);
    p.setAttribute('role', 'status');
    if (!busy && canRetry(row)) p.append(' ', btn('row-act', '원문 다시 가져오기', {rdFetch: row.id}));
    // 확인 안내로 보여 가린 글도 저장된 글자는 볼 수 있다(판정이 틀렸을 때 글을 잃지 않게).
    if (!busy && hiddenBody(row.id)) { const b = btn('row-act', state.body ? '저장된 글 접기' : '저장된 글 보기', {rdSaved: row.id}); b.setAttribute('aria-expanded', String(!!state.body)); p.append(' ', b); }
    parts.push(p);
  }
  // News에서 온 줄은 그 기사·성명에 News에서 그은 밑줄도 같이 칠한다(같은 원문 사본 — 글자로 찾아 칠함).
  const marks = marksOf(row);
  const noted = isNoteRow(row) && state.bodyFor === row.id && !!state.note, kept = noted && notePane?.note === state.note;
  if (!noted) notePane = null;
  const prose = kept ? notePane.prose : el('div', 'rd-prose');
  prose.dataset.rdProse = '1';
  prose.dataset.textSizeTarget = '';
  prose.dataset.readWidthTarget = '';
  if (noted) noteParts(prose);
  else if (state.bodyFor === row.id) {
    for (const para of paragraphs(state.body)) prose.append(el('p', null, para));
    if (!prose.childNodes.length && !line) prose.append(el('p', 'rd-faint', emptyBody(isNoteRow(row))));
  } else if (state.bodyFor === 'failed:' + row.id) {
    prose.append(el('p', 'rd-faint', '원문을 읽지 못했어요.'), btn('row-act', '다시', {rdReopen: row.id}));
  } else prose.insertAdjacentHTML('beforeend', waitHtml({rows: 3}));
  parts.push(prose);
  if (noted) parts.push(notePane.extras);
  // S69-94: 글 아래 메모 칸(노트·읽을 거리와 같은 부품). 칸은 한 번 만들어 다시 그려도 그대로 붙인다(쓰던 글·초점 유지).
  // LINK-서로연결(요청 4325, 설계 14절): 글 아래 '연결' 줄(노트·사업 보고·조직 기록과 같은 부품) — 메모 칸 위. 칸은 한 번 만들어 다시 그려도 그대로 붙인다.
  if (!linkHost) { linkHost = el('section', 'rd-links'); linkHost.dataset.rdLinks = '1'; linkHost.setAttribute('aria-label', '연결'); }
  if (!memoHost) { memoHost = el('section', 'memo-th rd-memos'); memoHost.dataset.rdMemos = '1'; memoHost.setAttribute('aria-label', '댓글'); }
  headReveal?.destroy(); headReveal = null;
  // 연결 줄·메모 칸(과 이미 그린 노트 본문)이 붙어 있으면 그 칸들은 문서에서 빼지 않고 위쪽(머리·본문)만 갈아 끼운다: 글을 연 뒤 본문·밑줄·연결 수가 차례로 와서
  // 다시 그릴 때마다 칸이 빠졌다 붙으면, 막 누른 메모 칸이 초점을 잃고 자판이 내려갔다.
  let zone = box.firstElementChild;
  if (zone && linkHost.parentElement === zone && memoHost.parentElement === zone) {
    const next = [...parts, linkHost, memoHost];
    for (const old of [...zone.childNodes]) if (!next.includes(old)) old.remove();
    let at = zone.firstChild;
    for (const n of next) { if (n === at) at = at.nextSibling; else zone.insertBefore(n, at); }
  } else {
    zone = el('div', 'rd-zone'); zone.append(...parts, linkHost, memoHost); // 머리가 그 칸의 첫 자식 — 머리 위치를 재는 기준(read-head-reveal.js)
    box.replaceChildren(zone);
  }
  headReveal = bindReadHeadReveal(zone);
  // 운영자 작업공간에만(이슈 5071). 기능 목록을 아직 모르면 받은 뒤 한 번 다시 그린다.
  if (fullNow()) mountLinkLine(linkHost, {me: endpointOfReading(row), title: l.title, from: {kind: 'reading'}});
  else { detachLinkLine(linkHost); if (!askedFull) { askedFull = true; void fullKnown().then(on => { if (on && state.open) drawDetail(); }); } }
  memoThread.attach(memoHost, {type: 'reading', id: row.id, title: l.title});
  box.hidden = false;
  if (split()) { followPane(box, {narrow: !wide(), reset: followed !== row.id}); followed = row.id; }
  paintTextSize(box);
  paintReadWidth(box);
  if (noted) paintNotePane(notePane, () => { const now = rowOf(state.open); if (now) { paintMarks(prose, marksOf(now)); settleReveal(prose, now); } });
  if (noted ? kept : state.bodyFor === row.id) { paintMarks(prose, marks); settleReveal(prose, row); }
}
// HL-밑줄위치로: 밑줄 줄에서 연 글은 본문을 그리고 밑줄을 칠한 바로 이 자리에서 한 번 그 밑줄로 옮긴다(공용 revealMark). 본문·밑줄 목록이 아직 안 왔으면 다음 그리기에서 다시.
function settleReveal(prose, row) {
  const id = state.reveal;
  if (!id || state.revealing || state.open !== row.id) return;
  const final = !!highlightsNow() && row.body_state !== 'pending' && !fetching(row.id);
  state.revealing = true;
  void revealMark(prose, id, {final}).then(r => {
    state.revealing = false;
    if (state.reveal !== id) return;
    if (r || (final && r === false)) { state.reveal = null; return; }
    const again = detailBox?.querySelector('[data-rd-prose]'); // 기다리는 사이 다시 그려졌으면 새 칸에서 한 번 더
    if (r === null && again && again !== prose && state.open === row.id) settleReveal(again, row);
  });
}

// 직접 넣은 줄 [수정] 칸: 제목·매체(사이트) 두 칸 + [취소][저장]. 칸 글자는 다시 그려도 그대로(쓰던 값·초점 유지).
const needsBody = row => !isNoteRow(row) && row.body_state !== 'ok' && !fetching(row.id);
function editForm(row) {
  const was = detailBox?.querySelector('[data-rd-edit-form]');
  const form = el('form', 'rd-form rd-edit');
  form.dataset.rdEditForm = row.id;
  form.setAttribute('aria-label', '저장한 글 수정');
  const field = (name, label, value, max) => {
    const box = el('label', 'rd-edit-f');
    const input = el('input', 'rd-url');
    input.type = 'text'; input.name = name; input.maxLength = max; input.autocomplete = 'off'; input.disabled = state.editBusy;
    const old = was?.querySelector(`input[name="${name}"]`);
    input.value = old ? old.value : value;
    if (old && document.activeElement === old) queueMicrotask(() => { if (input.isConnected) input.focus({preventScroll: true}); });
    box.append(el('span', null, label), input);
    return box;
  };
  form.append(field('title', '제목', realTitle(row.title), 500), field('site', '매체', row.site || '', 120));
  // SHARE-저장하나(요청 4992): 원문을 못 받은 글(유료·막힘)은 본문도 붙여 넣는다 — 옛 '저장' 칸으로 넣은 기사의 [직접 넣기]에 있던 일. 원문이 있으면 칸이 없다.
  if (needsBody(row)) {
    const box = el('label', 'rd-edit-f rd-edit-body'), area = el('textarea', 'rd-url'), old = was?.querySelector('textarea[name="body"]');
    area.name = 'body'; area.rows = 6; area.dataset.autogrow = ''; area.disabled = state.editBusy; area.placeholder = '원래 페이지의 글을 붙여 넣기';
    area.value = old ? old.value : '';
    if (old && document.activeElement === old) queueMicrotask(() => { if (area.isConnected) area.focus({preventScroll: true}); });
    box.append(el('span', null, '본문'), area); form.append(box);
  }
  const end = el('div', 'rd-edit-end');
  if (state.editNote) { const n = el('span', 'rd-faint', state.editNote); n.setAttribute('role', 'status'); end.append(n); }
  const save = btn('mini primary', '저장'); save.type = 'submit'; save.disabled = state.editBusy;
  const cancel = btn('mini', '취소', {rdEditCancel: '1'}); cancel.disabled = state.editBusy;
  end.append(cancel, save);
  form.append(end);
  if (!was) queueMicrotask(() => form.querySelector('input')?.focus({preventScroll: true}));
  return form;
}

function draw() { drawList(); drawDetail(); mountSplit(); }
let followed = '';
// 두 칸 경계(공용 split-resize.js): 왼쪽 목록 1 : 오른쪽 글 2가 기본(칸 최소 200px · 320px — 펼친 폴드 약 690px에서도 기본 비율), 끌면 서버(view_prefs.split_ratio.reading)에 기억. 두 번 누르면 기본.
function mountSplit() {
  const wrap = view()?.querySelector('.rd-wrap');
  if (!wrap) return;
  wrap.dataset.readWidthPane = ''; paintReadWidth(wrap); // READ-본문폭: 글 칸 몫도 [↔] 단계가 함께 정한다(reading-width-model.mjs) — 칸을 붙이기 전에 단계 속성을 먼저 칠한다
  mountSplitResize({container: wrap, name: 'reading', label: '목록과 글 칸 폭 조절', query: SPLIT_QUERY, columns: [
    {el: () => wrap.querySelector('[data-rd-list]'), varName: '--ds-split-list', minVar: '--ds-split-list-min', minFallback: 200, share: 1},
    {el: () => wrap.querySelector('[data-rd-detail]'), varName: '--ds-split-detail', minVar: '--ds-split-detail-min', minFallback: 320, share: 2},
  ], active: () => split() && !!view()?.classList.contains('rd-reading') && !view()?.classList.contains('hidden')});
}
// 두 칸에서 열린 글이 없으면 지금 보기(전체·안 읽음)의 맨 위 글을 오른쪽에 연다. [밑줄]·[메모] 보기는 줄이 글이 아니라 그대로 둔다.
function autoOpenTop() {
  if (!split() || !here() || !state.loaded || state.open) return;
  const f = keepFilter(state.filter);
  const kept = window.KPTURouter?.place?.('reading')?.read, first = shownEntries('').find(e => !e.locked);
  if (kept && rowOf(kept) && !shut(rowOf(kept))) void openItem(kept, {auto: true}); // 새로고침: 주소에 남은 글
  else if (first) void openItem(first.key, {auto: true});
}
// ‹ › 가 고른 글의 칸에 닿으면 그 글을 다시 연다. 없어진 글·'글 없음' 칸이면 지금 모양 그대로(목록만 또는 저절로 연 글).
window.KPTURouter?.pick?.on?.('reading', ({read = null} = {}) => {
  if (!split() || !state.loaded || !read || read === state.open || !rowOf(read)) return true;
  void openItem(read, {auto: true});
  return true;
}, {inPane: split});

// ---------- 동작 ----------
async function startFetch(row) {
  state.lines.delete(row.id);
  draw();
  const out = await fetchBody(row);
  if (out.state === 'request') state.lines.set(row.id, out.reason === 'gone' ? '이미 삭제한 글이에요.' : requestLine(out.reason));
  if (out.state === 'kept' && out.row.body_state !== 'ok' && !['paywall', 'lead'].includes(out.tried)) state.lines.set(row.id, stateLine({body_state: out.tried})); // 저장된 본문은 그대로 두고 까닭만
  if (out.row) adopt(rowOf(row.id), out.row);
  if (state.open === row.id && out.row) {
    try { const full = await getItem(row.id); if (state.open === row.id) { state.body = full?.body || ''; state.bodyFor = row.id; } } catch { /* 다음에 열 때 다시 읽는다 */ }
  }
  draw();
  return out;
}
// S68-32: 화면이 열릴 때 원문이 없거나 실패·robots로 남은 줄을 한 번씩 자동으로 다시 가져온다(기존 startFetch 그대로, 2개씩 묶어 차례로).
// 한 줄에 한 번: 이 탭에서 해 본 id(메모리)와 서버 칸 body_at(reading-model needsRefetch)으로 판단. 실패하면 [다시] 단추만 남는다.
// 하루 횟수·로그인·권한 실패면 남은 줄은 그만둔다. 기기 저장 없음.
const autoTried = new Set();
let autoRun = null;
function autoRefetch() {
  if (autoRun) return autoRun;
  const scope = state.scope;
  autoRun = (async () => {
    for (const batch of refetchBatches(state.rows, {tried: autoTried, busy: fetching})) {
      if (scope !== state.scope || !here()) return;
      for (const row of batch) autoTried.add(row.id);
      const outs = await Promise.all(batch.map(row => startFetch(row).catch(() => null)));
      if (outs.some(o => o?.state === 'request' && stopsAuto(o.reason))) return;
    }
  })().finally(() => { autoRun = null; });
  return autoRun;
}
let addRun = false; // [저장]을 거듭 누르거나 Enter를 이어 쳐도 요청은 하나(둘째가 '이미 저장한 글에 있어요'로 앞 알림을 덮었다)
async function addUrl(text) {
  if (addRun) return;
  const got = readingUrl(text);
  if (!got.ok) { state.addError = got.message; drawList(); return; }
  state.addError = '';
  let out;
  addRun = true;
  try { out = await addItem(got.url); }
  catch { state.addError = '저장하지 못했어요 · 잠시 뒤 다시'; drawList(); return; }
  finally { addRun = false; }
  state.adding = false;
  if (!out.dup) state.rows = [out.row, ...state.rows.filter(r => r.id !== out.row.id)];
  notify(out.dup ? '이미 저장한 글에 있어요' : '저장한 글에 넣었어요', {record: false});
  draw();
  if (!out.dup) void startFetch(out.row);
}
// SAVEDWRITE ①: [직접 쓰기] — 노트 화면과 같은 새 노트 큰 창(note-window.js, 새 편집기 없음). 창이 노트를 저장하고 닫히면 그 노트를 이 목록 줄로
// 넣고(서버 함수 — 내 노트만, 같은 노트는 같은 줄) 맨 위에 그린 뒤 그 글을 연다. 알림 [되돌리기] = 이 줄과 노트를 휴지통으로(새 지우기 길 없음).
async function writeNew() {
  let mod;
  try { mod = await import('./note-window.js'); }
  catch { notify('쓰기 창을 열지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); return; }
  mod.openNoteWindow({title: '새 글', rt: window.KPTURuntime, onClose: ({saved}) => { if (saved?.kind === 'note' && isId(saved.id)) void addWritten(saved.id); }});
}
async function addWritten(noteId) {
  let out;
  try { out = await addNoteItem(noteId); }
  catch {
    notify('저장한 글에 넣지 못했어요 · 노트에는 저장했어요', {error: true, record: false,
      actions: [{label: '노트 열기', run: ({close}) => { close(); void openNote(noteId); }}]});
    return;
  }
  const row = out.row;
  state.rows = [row, ...state.rows.filter(r => r.id !== row.id)];
  state.adding = false; state.addError = '';
  if (keepFilter(state.filter) !== 'all') setFilter('all');
  if (state.folder) setFolder(''); // 새 글은 폴더 없이 들어가므로 '전체'에서 맨 위에 보이게
  notify('저장한 글에 넣었어요', {label: '직접 쓴 글', undo: () => undoWritten(row.id, noteId)});
  if (here()) await openItem(row.id); else draw();
}
async function undoWritten(id, noteId) {
  try { await removeItem(id); await trashNote(noteId); }
  catch { return false; }
  state.rows = state.rows.filter(r => r.id !== id);
  if (state.open === id) closeDetail(); else draw();
  trashClosed(); // '휴지통 N' 다시 세기
  return true;
}
// S68-45(사용자 11/23 11:08 "안읽은 글 눌러서 읽었는데 읽음 처리 안됨"): 글 보기를 열면(이 화면 보기·읽을 거리 원문 보기 둘 다) 그 줄을 읽음으로 서버에 저장한다.
// [읽음]·[안 읽음으로] 단추와 같은 저장 길(setRead). 이미 읽은 줄은 다시 쓰지 않는다(안 읽음으로 되돌린 줄은 다음에 열 때 다시 읽음).
// UI-바로반영(이슈 3885): 점은 곧바로 지우고 서버는 뒤에서 — [읽음] 단추와 같은 줄(toggleRead). 서버가 거절하면 점이 돌아오고(다음에 열 때 다시 저장)
// 공용 알림 '저장하지 못했어요 [다시 시도]'. 같은 줄을 겹쳐 보내지 않는다(같은 줄은 차례대로).
function markOpened(id) {
  const row = rowOf(id);
  if (!row || row.read_at) return;
  toggleRead(id, true, {fail: '읽음으로 저장하지 못했어요'});
}
// UI-바로반영(이슈 3885): [읽음]·[안 읽음으로]는 줄을 곧바로 바꾸고 서버는 뒤에서(quick-act.js — 같은 줄은 차례대로·마지막 뜻만,
//   서버가 거절하면 되돌리고 공용 알림 '저장하지 못했어요 [다시 시도]'). 서버 답 줄로 덮지 않는다(늦게 온 답이 새 뜻을 덮지 않게).
function toggleRead(id, read, {fail = ''} = {}) {
  const row = rowOf(id);
  if (!row) return;
  const was = row.read_at || null, at = read ? new Date().toISOString() : null;
  const put = v => () => { const r = rowOf(id); if (r) r.read_at = v; if (window.KPTURouter?.current === 'reading') draw(); };
  quickAct({key: 'reading:' + id, apply: put(at), revert: put(was), send: opt => setRead(id, read, opt), fail});
}
async function pickArea(button, id) {
  const row = rowOf(id);
  if (!row) return;
  const rows = await loadAreas();
  if (!rows) { notify(word('사업영역을 읽지 못했어요'), {error: true, record: false}); return; }
  const used = await usedKeysNow().catch(() => []);
  if (!button.isConnected) return;
  await openAreaOrgPicker({kind: 'area', trigger: button, areas: catalogAreas(rows), selected: row.business_area_id ? ['p:' + row.business_area_id] : [], used, multi: false, none: true,
    onCommit: async keys => {
      const k = [...keys][0] || '', areaId = k.startsWith('p:') ? k.slice(2) : null;
      if ((areaId || null) === (row.business_area_id || null)) return;
      try { adopt(row, await setArea(id, areaId)); await refreshAreaNames(); }
      catch { notify('연결하지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); }
      draw();
    }});
}
// [수정]: 'news'면 News 글 보기의 ⋯ [수정] 창을 바로(openNews edit), 'own'이면 이 화면 글 보기를 열고 제목·매체 칸.
async function startEdit(id) {
  const kind = editKind(id);
  if (kind === 'news') { const link = newsLinkOf(id); void markOpened(id); await openNews(link, {edit: true}); return; }
  // 직접 쓴 글(B①): 노트 편집기 그대로 — 그 노트를 노트 화면에서 연다(돌아오면 이 목록이 노트 제목·글자를 다시 읽는다).
  if (kind === 'note') { const row = rowOf(id); if (row) void openNote(row.note_id); return; }
  if (kind !== 'own') return;
  state.editNote = ''; state.editBusy = false;
  if (state.open !== id) await openItem(id);
  if (state.open !== id) return;
  state.editing = id; editBack.on();
  drawDetail();
}
async function saveEdit(form) {
  const id = form.dataset.rdEditForm, row = rowOf(id);
  if (!row || state.editBusy) return;
  const title = form.querySelector('input[name="title"]')?.value ?? '', site = form.querySelector('input[name="site"]')?.value ?? '';
  const body = pastedBody(form.querySelector('textarea[name="body"]')?.value);
  state.editBusy = true; state.editNote = ''; drawDetail();
  titleHold.delete(id); // 사람이 고친 제목이 주인 — 맞춤 지킴 해제
  try { Object.assign(row, await setTitle(id, title, site)); if (body) { Object.assign(row, await patchItem(id, body)); state.body = body.body; state.bodyFor = id; } }
  catch { state.editBusy = false; state.editNote = '저장하지 못했어요 · 잠시 뒤 다시'; drawDetail(); return; }
  state.editBusy = false; state.editing = null; void editBack.off();
  notify('저장했어요', {record: false});
  draw();
}
// [노트로 만들기]: 받아 둔 원문(이미 연 글의 사본)으로 노트 한 장 — 기존 노트 만들기 길(owner RLS)만 쓴다. 두 번 눌러도 한 장(누르는 동안 잠금).
async function makeNote(id) {
  const row = rowOf(id);
  if (!row || state.noteBusy || state.bodyFor !== id) return;
  const made = readingNote(row, state.body);
  if (!made) { notify('이 글은 노트로 만들 수 없어요', {error: true, record: false}); return; }
  state.noteBusy = id; drawDetail();
  let note = null;
  try { note = await createNoteDoc({title: made.title, raw_text: made.raw_text, source: made.source}, window.KPTURuntime); }
  catch (e) { notify(e?.message && !e?.status ? e.message : '노트로 만들지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); }
  finally { state.noteBusy = null; if (state.open === id) drawDetail(); }
  if (!note?.id) return;
  const router = window.KPTURouter;
  notify(made.cut ? '노트로 만들었어요 · 긴 글이라 앞부분만 넣었어요' : '노트로 만들었어요', {record: false,
    actions: [{label: '열기', run: ({close}) => { close(); void openNote(note.id); }}]});
}
async function marksToNote(id) {
  const marks = sourceHighlights('reading', id);
  if (!marks.length) { notify('밑줄이 없어요', {record: false}); return; }
  await noteWithNotice([...marks].reverse());
}
// TRASH-저장한글(이슈 3636) + UI-바로반영(이슈 3885): 직접 넣은 글 [삭제]는 묻지 않고 휴지통으로 — 줄은 누르는 순간 빠지고 서버는 뒤에서,
// '글을 휴지통으로 옮겼어요 · 되돌리기'. 서버가 거절하면 줄이 다시 보이고 '저장하지 못했어요 [다시 시도]'. 밑줄·메모는 그대로 남는다.
// '휴지통 N' 건수(서버 답, 화면 메모리만). null = 서버가 이 종류를 모름(DB 적용 전 — 줄 없음), '' = 못 읽음(건수 없이 줄만).
let trashCount = null;
async function loadTrashCount() {
  const r = await readTrashKind(READING_TRASH_KIND).catch(() => ({state: TRASH_STATE.FAILED, rows: []}));
  trashCount = r.state === TRASH_STATE.READY ? r.rows.length : r.state === TRASH_STATE.MISSING ? null : '';
}
let trashReady = false; // 휴지통 창 모듈을 불러 C15 길이 붙었는지
const trashMod = () => import('./reading-trash.js').then(m => { if (!trashReady) { trashReady = true; m.setReadingTrashClosed(trashClosed); } return m; });
const trashClosed = () => { void loadTrashCount().then(() => { if (window.KPTURouter?.current === 'reading' && state.loaded) redraw(); }); };
async function openTrash(trigger) { try { const m = await trashMod(); await m.openReadingTrash({trigger, onClosed: trashClosed}); } catch { notify('휴지통을 불러오지 못했어요.', {error: true, record: false}); } }
let hidden = []; // 바로 뺀 줄(서버가 거절하면 그대로 되돌린다) — 화면 메모리만
const hideRows = ids => { const gone = new Set(ids); const was = state.rows.filter(r => gone.has(r.id)); if (!was.length) return; hidden.push(...was.filter(r => !hidden.some(h => h.id === r.id))); state.rows = state.rows.filter(r => !gone.has(r.id)); if (state.open && gone.has(state.open)) closeDetail(); draw(); };
const showRows = ids => { const back = new Set(ids); const rows = hidden.filter(r => back.has(r.id) && !state.rows.some(x => x.id === r.id)); hidden = hidden.filter(r => !back.has(r.id)); if (!rows.length) return; state.rows = [...state.rows, ...rows].sort((a, b) => String(b.saved_at || '').localeCompare(String(a.saved_at || ''))); draw(); };
const reloadAfterTrash = async () => { await load(); hidden = []; if (here()) draw(); };
function remove(id, anchor) {
  if (!rowOf(id)) return;
  void trashMod().then(m => m.trashReadingRow(id, {anchor, hide: () => hideRows([id]), show: () => showRows([id]), afterChange: reloadAfterTrash}))
    .catch(() => notify('삭제하지 못했어요 · 잠시 뒤 다시', {error: true, record: false}));
}

// News에서 보낸 줄 열기: 라우터 openFrom(화면을 다 불러온 뒤 기록 1칸, News 상세가 같은 칸을 씀) → 뒤로가기 한 번 = 읽을 거리. 새 보기 없이 News 지금 글 보기 그대로.
// S68-54: 글은 화면을 옮기기 전에(ready) 읽어 두고, 옮기는 순간 바로 글 보기를 그린다 — 읽을 거리 목록이 먼저 보였다 바뀌지 않는다.
async function openNews(link, {edit = false} = {}) {
  const router = window.KPTURouter;
  if (!link || !router?.openFrom) return;
  const item = {type: link.type, id: link.id};
  const ok = await router.openFrom('outside', () => window.KPTUOutside?.openItem?.(item, {edit}) ?? false,
    {ready: () => window.KPTUOutside?.prepareItem?.(item) ?? false}).catch(() => false);
  if (ok === false || ok === null) window.KPTUOutside?.dropItem?.(); // null = 쓰던 글 확인에서 [머물기]
  if (ok === false && window.KPTURouter?.current === 'reading') notify('읽을 거리에서 열지 못했어요 · 잠시 뒤 다시', {error: true, record: false});
}
// News에서 보낸 줄 [삭제]: News 줄 ★·밀기와 같은 dropSaved — 서버 함수가 이 줄을 지우고 News 쪽 표시도 끈다. 5초 [되돌리기]는 원래 저장 시각으로.
// 알림 글만 '삭제했어요'(사용자에게는 직접 넣은 줄 삭제와 같은 이름). 줄이 빠지고 되돌리면 다시 읽는다.
const DEL_TEXT = '삭제했어요', DEL_LABEL = '저장한 글 삭제';
const linkChanged = id => (it, kind, on) => {
  if (kind === 'release') { state.rows = state.rows.filter(r => r.id !== id); if (state.open === id) closeDetail(); }
  else if (kind === 'save' && on) void load().then(() => { if (here()) draw(); });
  if (window.KPTURouter?.current === 'reading') drawList();
};
async function releaseSaved(id) {
  const link = newsLinkOf(id);
  if (!link) return;
  try {
    const {dropSaved} = await import('./now-row-acts.js');
    await dropSaved(link, {saved: true, text: DEL_TEXT, label: DEL_LABEL, changed: linkChanged(id)});
  } catch { notify('삭제하지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); }
}
// 한 줄 [삭제] — ⋯가 부른다. News에서 보낸 줄(키가 있을 때)은 되돌릴 수 있는 dropSaved, 그 밖은 휴지통으로(되돌리기 알림).
const removeAny = (id, anchor) => (newsLinkOf(id) ? releaseSaved(id) : remove(id, anchor));
// 고른 줄 [삭제]: 직접 넣은 줄이 있으면 한 번만 묻고 지운다(되돌리기 없음, 한 줄 삭제와 같음). News에서 보낸 줄은 한 번에 빼고 알림 하나 'n개 삭제했어요 [되돌리기]'.
async function removeMany(ids) {
  const linked = ids.filter(id => newsLinkOf(id)), plain = ids.filter(id => !newsLinkOf(id) && rowOf(id));
  // 직접 넣은 줄: 묻지 않고 한 번에 휴지통으로(알림 하나 'n개를 휴지통으로 옮겼어요 · 되돌리기' — 누르면 모두 되살림).
  if (plain.length) void trashMod().then(m => m.trashReadingRows(plain, {hide: list => hideRows(list), show: list => showRows(list), afterChange: reloadAfterTrash}))
    .catch(() => notify('삭제하지 못했어요 · 잠시 뒤 다시', {error: true, record: false}));
  if (!linked.length) return;
  try {
    const {dropSavedMany} = await import('./now-row-acts.js');
    const items = linked.map(id => ({id, link: newsLinkOf(id)})).filter(x => x.link);
    const idOf = it => items.find(x => x.link.type === it.type && x.link.id === it.id)?.id;
    // 되돌리기는 News에서 보낸 줄만 되살리므로 그 개수만 센다(직접 넣은 줄은 위에서 휴지통으로 — 따로 알림).
    await dropSavedMany(items.map(x => x.link), {label: DEL_LABEL, text: n => `${n}개 삭제했어요`, changed: (it, kind, on) => { const id = idOf(it); if (id) linkChanged(id)(it, kind, on); }});
  } catch { notify('삭제하지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); }
}

let headMenu = false; // 지금 여는 메뉴가 글 보기 머리 ⋯인지(목록 줄 ⋯이면 false)
const menu = createAnchoredMenu({id: 'rdRowMenu', className: 'feed-menu', label: '저장한 글 메뉴', historyKey: 'kptuReadingRowMenu',
  key: t => t.dataset.rdMore || t.dataset.rdPick || '', // PCM5: ⋯가 없는 줄은 줄 자체가 메뉴 주인(우클릭·막대 [메뉴])
  row: t => t.closest('.rd-row'),
  render: id => {
    const row = rowOf(id);
    if (!row) return '';
    // S68-29: News에서 보낸 줄도 같은 단추. 한 칸 폭에서는 'News에서 열기'를 두지 않는다 — 줄을 누르면 이미 News 원문 보기로 열린다(키가 있을 때).
    // S69: 맨 앞 [수정](다른 화면 ⋯과 같은 순서 — 수정 … 삭제). 고칠 수 없는 줄(News에서 온 사회운동 글)은 없음.
    // S70-40b: 글 보기 머리 ⋯(data-rd-head-more)도 이 메뉴 — [수정] 다음에 [밑줄을 노트로 n]이 더 있다(옛 테두리 단추 줄의 동작).
    const n = headMenu ? sourceHighlights('reading', id).length : 0;
    // S69-98 NOTE-에버노트 ⑤: [노트로 만들기](원문 사본·출처 주소·저장 시각을 새 노트로) — 글 보기 머리 ⋯에만, 원문을 받은 뒤에만 누를 수 있다.
    const making = headMenu && !isNoteRow(row) ? `<button type="button" class="row-act" data-rd-act="make"${state.noteBusy === id || state.bodyFor !== id ? ' disabled' : ''}>${state.noteBusy === id ? '만드는 중…' : '노트로'}</button>` : '';
    const note = headMenu ? `${making}<button type="button" class="row-act" data-rd-act="note">${n ? `밑줄 노트로 이어 쓰기 ${n}` : '밑줄 노트로 이어 쓰기'}</button>` : '';
    // S70-58: 두 칸에서는 News에서 온 줄도 오른쪽 칸에 열므로, 글 보기 머리 ⋯에 [읽을 거리에서 보기](요약·시사점·[저장됨 ✓]이 있는 읽을 거리 글 보기 — 뒤로 = 저장한 글).
    const toNews = headMenu && split() && newsLinkOf(id) ? '<button type="button" class="row-act" data-rd-act="news">읽을 거리에서 보기</button>' : '';
    return `${editKind(id) ? '<button type="button" class="row-act" data-rd-act="edit">수정</button>' : ''}${toNews}${note}<button type="button" class="row-act" data-rd-act="read">${row.read_at ? '안 읽음으로' : '읽음'}</button><button type="button" class="row-act" data-rd-act="area">${headMenu && areaText(lineOf(row).area) ? word('사업영역 바꾸기') : '사업에 연결하기'}</button>${state.foldersReady ? '<button type="button" class="row-act" data-rd-act="folder">폴더로 옮기기</button>' : ''}${canRetry(row) ? '<button type="button" class="row-act" data-rd-act="fetch">원문 다시 가져오기</button>' : ''}${shareOf(id) ? `<button type="button" class="row-act" data-rd-act="share">${SHARE_LABEL}</button>` : ''}<button type="button" class="row-act feed-menu-danger" data-rd-act="delete">삭제</button>`;
  },
  onAction: (button, active) => {
    const id = active.id, act = button.dataset.rdAct, at = (active.trigger?.isConnected ? active.trigger : null) || view()?.querySelector(`[data-rd-more="${CSS.escape(id)}"]`) || null;
    const row = rowOf(id);
    if (!row) return;
    if (act === 'edit') void startEdit(id);
    else if (act === 'read') void toggleRead(id, !row.read_at);
    else if (act === 'area' && at) void pickArea(at, id);
    else if (act === 'folder') void moveToSheet(id, at);
    else if (act === 'fetch') void startFetch(row);
    else if (act === 'note') void marksToNote(id);
    else if (act === 'make' && state.open === id) void makeNote(id);
    else if (act === 'news') { const l = newsLinkOf(id); if (l) void openNews(l); }
    else if (act === 'share') void shareRow(id);
    else if (act === 'delete') void removeAny(id, at);
  }});

// RSW1(2026-12-10 사용자 결정, 요청 3976번): 칩은 눌러서만 옮긴다 — 목록 칸을 좌우로 밀어 옆 칩으로 넘기던 것(V93-SW1)은 없앴다. 줄 밀기(아래)는 그대로.

// S70-62부터 왼쪽 밀기 칸은 [수정][삭제](아래). 옛 설명 — UI-줄밀기 Raindrop식(S68-26 2/2, 사용자 11/22 21:31): 폰 읽을 거리 줄 — 왼쪽으로 밀면 [사업에 연결]·[읽음]/[안 읽음으로],
// 오른쪽으로 밀면 여러 개 선택(막대 '[전체 선택][삭제]' 두 칸, S70-64b — 읽음은 줄 밀기·⋯로). News에서 보낸 줄도 같은 단추(S68-29).
// 단추는 ⋯ 메뉴와 같은 함수만 부른다(toggleRead·pickArea·removeAny). S68-31(사용자 11/23 02:24 "삭제가 필요 가능한 경우 왼쪽으로 밀 때 삭제도"):
// 왼쪽 밀기 맨 끝에 [삭제] — ⋯ [삭제]와 같은 removeAny(직접 넣은 줄은 묻고 지우기, News에서 보낸 줄은 5초 [되돌리기]). 끝까지 밀어도 칸만 열린다.
function bindRows(box) {
  const keyOf = el => el?.dataset?.rdPick || '';
  const sw = bindRowSwipe(box, {row: '.rd-row[data-rd-pick]', enabled: () => state.loaded && !state.adding,
    actions: el => {
      const key = keyOf(el);
      const row = rowOf(key);
      if (!row) return null;
      // S70-62 READ-밀기메뉴(사용자 11/26 07:41 "저장된 글에서는 수정 삭제로"): 칸은 [수정][삭제] 둘. 읽음·사업에 연결은 ⋯·글 보기에 그대로.
      // [수정]은 ⋯ [수정]과 같은 startEdit(고칠 수 없는 줄 — News에서 온 사회운동 글 — 은 [삭제]만).
      return {start: PICK, end: [...(editKind(key) ? [EDIT] : []), {key: 'delete', label: '삭제', tone: 'danger'}]};
    },
    run: (key, el) => {
      const id = keyOf(el);
      const row = rowOf(id);
      if (!row) return;
      if (key === 'edit') void startEdit(id);
      else if (key === 'delete') void removeAny(id, box.querySelector(`[data-rd-more="${CSS.escape(id)}"]`) || el);
    },
    // 고른 줄: [삭제]는 removeMany(⋯ 삭제와 같은 규칙, 묻기·알림은 한 번).
    // PCM3: menu = 고른 뒤 막대 [메뉴](글 하나면 그 줄 ⋯ 메뉴, 여러 개면 막대 동작만 — 공용 select-bar.js).
    select: {attr: 'data-rd-pick', label: '선택한 글', seat: () => (split() ? box : null), menu: true, acts: () => [{key: 'delete', label: '삭제', danger: true}],
      run: async (key, ids) => { if (key === 'delete') await removeMany(ids); }}});
  bindRowHold(box, sw);
  box.addEventListener('contextmenu', rowContext);
}
// PCM5: ⋯를 그리지 않은 줄(넓은 화면)의 우클릭·Shift+F10·메뉴 키, 그리고 고르기 막대 [메뉴](select-bar.js가 보낸 우클릭) = 그 줄 ⋯와 같은 메뉴를 누른 자리에.
// ⋯가 있는 줄(폰)은 지금처럼 공용 우클릭이 그 ⋯를 누른다. 손가락 꾹 누르기가 보낸 우클릭(pointerType touch)은 메뉴가 아니다(아래 꾹 누르기 = 고르기).
function rowContext(e) {
  const r = e.target.closest?.('.rd-row[data-rd-pick]');
  if (!r || r.querySelector('[data-rd-more]')) return;
  if (hold.holding()) { e.preventDefault(); hold.armNow(); return; }
  if (e.pointerType === 'touch') { e.preventDefault(); return; }
  const at = appMenuPoint(e, r, {rowOnly: true});
  if (!at) return;
  e.preventDefault();
  headMenu = false;
  menu.open(r, {at});
}
// PCM5(2026-12-09 사용자 결정 대안 ①, 겹침 표): 넓은 화면(761px~ — 폰 폭은 오른쪽 밀기가 고르기) 손가락 꾹 누르기 = 그 줄 고르기(고르기 중이면 더 고르기),
// 꾹 눌러 끌어 왼쪽 폴더 줄에 놓기 = 그 폴더로 옮기기(마우스 끌어 놓기와 같은 placeRows — 표준 D5). 공용 손가락 부품 touch-drag.js.
let hold = {holding: () => false, armNow() {}};
function bindRowHold(box, sw) {
  hold = bindTouchDrag(box, {
    enabled: () => !phone() && state.loaded && !state.adding,
    pick: t => {
      const r = t?.closest?.('.rd-row[data-rd-pick]');
      if (!r || t.closest('button,a,input')) return null;
      return {id: r.dataset.rdPick, label: lineOf(rowOf(r.dataset.rdPick)).title || '글'};
    },
    hold: item => { const r = box.querySelector(`.rd-row[data-rd-pick="${CSS.escape(item.id)}"]`); if (r) sw.pickRow(r); },
    over: (item, el) => { for (const n of box.querySelectorAll('.nx-drop')) n.classList.remove('nx-drop'); const d = el?.closest?.('[data-rd-drop]'); if (d && state.foldersReady && d.dataset.rdDrop !== ALL) d.classList.add('nx-drop'); },
    drop: (item, el) => {
      for (const n of box.querySelectorAll('.nx-drop')) n.classList.remove('nx-drop');
      const key = el?.closest?.('[data-rd-drop]')?.dataset.rdDrop || '';
      if (!state.foldersReady || !key || key === ALL) return;
      void placeRows([item.id], key === OUTSIDE ? null : key);
    },
    cancel: () => { for (const n of box.querySelectorAll('.nx-drop')) n.classList.remove('nx-drop'); },
  });
}

function bind() {
  const v = view();
  if (!v || v.dataset.rdBound) return;
  v.dataset.rdBound = '1';
  // MML1: [메모] 탭 줄 ⋯·우클릭·꾹 누르기 = 메모 줄 메뉴(원문에서 보기·메모 수정·복사·삭제 — memo-lines.js 한 곳).
  v.addEventListener('click', async e => {
    const t = e.target;
    const more = t.closest?.('[data-rd-more]');
    if (more) { headMenu = more.dataset.rdHeadMore === '1'; menu.open(more); return; }
    // S70-83 폴더 상자: 머리(접기)·＋(맨 위 새 폴더)·폴더 ⋯·꺾쇠(펼치기·접기만)·이름(공용 탐색기 누르기 — '전체'는 모든 글, 폴더는 그 폴더 글만).
    const fmore = t.closest?.('[data-rd-folder-more]');
    if (fmore) { folderMenu.open(fmore); return; }
    const fadd = t.closest?.('[data-rd-folder-add]');
    if (fadd) { void addFolder(fadd); return; }
    if (t.closest?.('[data-rd-fbox]')) { state.boxOpen = !state.boxOpen; drawList(); view()?.querySelector('[data-rd-fbox]')?.focus({preventScroll: true}); return; }
    const ftog = t.closest?.('[data-rd-ftog]');
    if (ftog) { const key = ftog.dataset.rdFtog; toggleFolderOpen(key); view()?.querySelector(`[data-rd-ftog="${CSS.escape(key)}"]`)?.focus({preventScroll: true}); return; }
    const ftrash = t.closest?.('[data-rd-trash]');
    if (ftrash) { void openTrash(ftrash); return; } // TRASH-저장한글: 나무 맨 아래 '휴지통 N' = 공용 휴지통 창
    const fpick = t.closest?.('[data-rd-folder]');
    if (fpick) { const key = fpick.dataset.rdFolder; if (phone()) phonePress(key); else ftExplorePress(fpick, () => pickFolder(key)); return; }
    if (t.closest?.('[data-rd-add-close]')) { state.adding = false; state.addError = ''; drawList(); return; }
    if (t.closest?.('[data-rd-bm-link]')) { e.preventDefault(); notify('즐겨찾기 막대로 끌어 놓아 쓰세요', {record: false}); return; }
    if (t.closest?.('[data-rd-bm-copy]')) { void copyText(bookmarklet()).then(ok => notify(ok ? '한 줄 복사했어요 · 즐겨찾기 막대 오른쪽 클릭 → 페이지 추가 → URL에 붙여 넣기' : '복사하지 못했어요', {record: false, error: !ok})); return; }
    if (t.closest?.('[data-rd-retry]')) { void refresh(); return; }
    { const back = t.closest?.('[data-rd-back]'); if (back) { if (await leaveEdit(back)) closeDetail(); return; } }
    const f = t.closest?.('[data-rd-fetch]');
    if (f) { const row = rowOf(f.dataset.rdFetch); if (row) void startFetch(row); return; }
    const sv = t.closest?.('[data-rd-saved]');
    if (sv) { if (state.open === sv.dataset.rdSaved) { state.body = state.body ? '' : hiddenBody(state.open); drawDetail(); detailBox?.querySelector('[data-rd-saved]')?.focus({preventScroll: true}); } return; }
    const re = t.closest?.('[data-rd-reopen]');
    if (re) { void openItem(re.dataset.rdReopen); return; }
    if (t.closest?.('[data-rd-edit-cancel]')) { if (!state.editBusy) { state.editing = null; state.editNote = ''; void editBack.off(); drawDetail(); } return; }
    const open = t.closest?.('[data-rd-open]');
    if (open && !t.closest('a,button,input')) {
      if (!await leaveEdit(open)) return;
      const id = open.dataset.rdOpen, link = newsLinkOf(id);
      // 두 칸은 오른쪽 칸에 연다. 이 화면이 열 수 없는 줄(id 모양이 아님)은 전처럼 읽을 거리 글 보기로.
      if (link && (!split() || !isId(id))) { void markOpened(id); void openNews(link); } else void openItem(id, {picked: true});
      return;
    }
  });
  v.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-rd-open][role=button]')) { e.preventDefault(); e.target.click(); } });
  v.addEventListener('submit', e => {
    const edit = e.target.closest?.('[data-rd-edit-form]');
    if (edit) { e.preventDefault(); void saveEdit(edit); return; }
    const form = e.target.closest?.('[data-rd-form]');
    if (!form) return;
    e.preventDefault();
    void addUrl(form.querySelector('input')?.value || '');
  });
  // S71-26: ＋는 화면 이름 줄 상자(이 화면 칸 밖)에 있어 같은 동작을 상자에도 붙인다(목록 안 [닫기]와 같은 상태·같은 그리기).
  tools.addEventListener('click', e => { if (e.target.closest?.('[data-rd-add]')) pressAdd(); });
  const listBox = v.querySelector('[data-rd-list]');
  if (listBox) { bindRows(listBox); bindFolderDrag(listBox); }
  ftBindTreeArrows(); // 폴더 나무 → ← ↑ ↓(공용, 문서에 한 번만 붙음)
  detailBox = v.querySelector('[data-rd-detail]');
  bindMarks(detailBox);
  editBack.adopt(); // 수정 중 새로고침: 기록에 남은 수정 칸은 글이 다시 열리지 않으므로 화면을 처음 만들 때 이어받아 돌려준다(뒤로가기가 헛돌지 않게)
  bindSelectZone(detailBox, {zone: '[data-rd-prose]', source: () => sourceOf(rowOf(state.open)), onNote: noteFromSelection, marks: markActions}); // S70-80: 형광펜 켬, V89-HL2: [밑줄 저장] 없앰·[메모]
  onHighlights(() => { if (window.KPTURouter?.current === 'reading') draw(); });
  onCounts(() => { if (window.KPTURouter?.current === 'reading') draw(); }); // 메모 줄 '연결 N'
  // 노트 폴더 잠금이 풀리거나 잠기면 직접 쓴 글 줄이 바뀐다. 열어 둔 글이 잠기면 닫는다(다른 화면에 있어도 — 돌아왔을 때 남지 않게).
  window.addEventListener('kptu:feature-lock-changed', () => { const on = window.KPTURouter?.current === 'reading'; if (state.open && shut(rowOf(state.open))) closeDetail({fromBack: !on}); else if (on) drawList(); });
  // 원문 받는 중·끝(폰 공유로 넣은 줄 포함)은 이 화면에 있을 때 다시 그린다. 다른 화면에서 넣은 줄은 이 화면에 들어올 때 다시 읽는다(refresh).
  // TRASH-저장한글: 나무 '휴지통' 줄 우클릭 [휴지통 비우기](C15)는 휴지통 창 모듈이 받는다 — 아직 부르지 않았으면 불러서 같은 요청을 다시 보낸다.
  document.addEventListener('kptu:trash-empty', e => {
    if (e.detail?.key !== READING_TRASH_KEY || trashReady) return;
    void trashMod().then(m => { trashReady = true; m.setReadingTrashClosed(trashClosed); document.dispatchEvent(new CustomEvent('kptu:trash-empty', {detail: e.detail})); })
      .catch(() => notify('휴지통을 불러오지 못했어요.', {error: true, record: false}));
  });
  window.addEventListener(CHANGED, e => {
    const k = e.detail?.kind;
    if (k === 'trash' && window.KPTURouter?.current === 'reading') { void load().then(() => { if (here()) draw(); }); return; }
    if ((k === 'fetching' || k === 'fetched') && window.KPTURouter?.current === 'reading') draw();
  });
  // 글 화면 모양(‹ 단추·두 칸·좁은 칸 따라가기)은 폭으로만 정해진다 → 폭이 바뀔 때만 다시 그린다.
  // READ-메모키보드(요청 4102): 폰 앱은 자판이 올라오면 창 높이만 줄어든다(resizes-content). 그때 다시 그리면 메모 칸이 문서에서 잠깐 빠져
  // 초점을 잃고 자판이 바로 내려갔다. 높이만 바뀐 것(자판·주소창)은 그리지 않는다.
  let drawnWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    if (w === drawnWidth) return;
    drawnWidth = w;
    if (window.KPTURouter?.current === 'reading') drawDetail();
  });
  // 폴드를 펼치거나 접으면(칸 나누기 폭을 넘나들면): 펼침 = 두 칸(열린 글이 없으면 맨 위 글), 접힘 = 한 칸(열린 글이 있으면 글 화면, 뒤로 = 목록).
  PHONE?.addEventListener?.('change', () => { if (window.KPTURouter?.current === 'reading' && state.loaded) drawList(); });
  const readingAt = foldSpot({query: SPLIT, box: () => detailBox, text: () => detailBox?.querySelector('[data-rd-prose]'), key: () => (state.editing ? '' : state.open || '')}); // 요청 5553번: 접고 펴도 읽던 문장 그대로
  SPLIT?.addEventListener?.('change', () => {
    if (window.KPTURouter?.current !== 'reading') return;
    if (!split() && state.open) openLayer(state.open);
    draw();
    readingAt.restore();
  });
}

async function refresh() {
  if (!state.loaded) drawList();
  const again = rereadNote();
  await load();
  await again;
  draw();
  if (!areaNames) void refreshAreaNames();
  if (state.loaded && !state.failed) void autoRefetch();
}
// 다른 화면(전체 검색·노트 › 밑줄·폰 공유 알림 [열기])에서 이 화면의 한 줄을 열어 달라는 요청(한 번만).
function takeAsked({step = false} = {}) {
  if (window.KPTURouter?.current !== 'reading') return; // 화면 묶음만 먼저 왔고 아직 앞 화면이면 두었다가 들어올 때 — 미리 열면 뒤로가기 겹이 앞 화면 칸에 쌓인다
  const ask = window.KPTUReadingOpen;
  window.KPTUReadingOpen = null;
  if (ask && isId(ask.id)) void openItem(ask.id, {highlight: ask.highlight || null, picked: true, step});
}

install(); bind();
state.filter = filterFromUrl(); state.folder = folderFromUrl();
// RULE-한번에그리기: 첫 읽기·그리기(보기 탭 줄·목록)를 마친 약속을 화면 불러오기 도구(view-loader.js screen)가 기다린 뒤 화면을 보인다.
// 처음 보일 때는 그 약속을 같이 쓰고(다시 읽지 않음), 그다음 들어올 때부터 다시 읽는다.
// 두 칸 폭 맨 위 글 저절로 열기(autoOpenTop)·옛 실패 줄 자동 다시 가져오기(autoRefetch)는 이 화면이 지금 화면일 때만이라,
// 처음 보이는 그 자리(라우터 진입)에서 한 번 부른다.
const firstDraw = refresh();
let firstShown = false;
window.KPTURouter?.on?.('reading', () => {
  const filter = filterFromUrl(), folder = folderFromUrl(), changed = filter !== state.filter || folder !== state.folder;
  state.filter = filter; state.folder = folder;
  if (!firstShown) { firstShown = true; if (changed && state.loaded) drawList(); autoOpenTop(); if (state.loaded && !state.failed) void autoRefetch(); void firstDraw.then(takeAsked, takeAsked); return; }
  if (state.loaded) drawList(); void refresh().then(takeAsked);
});
window.__KPTU_READING_READY__ = firstDraw.then(takeAsked);
// SHARE-화면없이(요청 4992): 폰 앱은 'WORK ON+ 저장한 글' 공유를 화면을 띄우지 않고 뒤에서 넣는다(ShareSave.kt — 줄은 '대기', 원문은 아직 없음).
// 이 화면을 켜 둔 채 다녀왔으면 돌아온 순간 다시 읽어 그 줄을 보이고 원문을 이어 받는다(refresh 끝의 autoRefetch). 다른 화면에서는 이 화면에 들어올 때 같은 일을 한다.
let away = false;
if (/KPTUAndroid/i.test(navigator.userAgent || '')) document.addEventListener('visibilitychange', () => {
  if (document.hidden) { away = true; return; }
  if (!away) return;
  away = false;
  if (here() && state.loaded && !state.editing && !state.adding) void refresh();
});
// SHARE-저장하나(share-land.js): 폰 공유로 방금 넣은 줄이 보이게 — 열린 글을 닫고, 거르기는 [전체], 폴더는 그 줄이 든 폴더(새 줄은 맨 위).
async function landed(id) {
  if (window.KPTURouter?.current !== 'reading') return;
  if (state.open && !split()) closeDetail({fromBack: true}); // 기록 칸은 되돌리지 않는다 — 다른 화면에서 바로 연 글은 그 칸이 곧 화면 칸이라 앞 화면으로 돌아가 버린다
  await window.KPTURouter?.layer?.settling?.();
  await load();
  const row = rowOf(id);
  setFilter(DEFAULT_FILTER); setFolder(row?.folder_id || '');
  draw();
  if (split() && row && state.open !== id) await openItem(id, {auto: true});
}
window.KPTUReading = {refresh, landed, open: (id, opts) => { window.KPTUReadingOpen = {id, ...(opts || {})}; if (window.KPTURouter?.current === 'reading') takeAsked({step: true}); else void openOnScreen('reading'); }};
