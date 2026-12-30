// NOTE-보드여러개 (요청함 10/30 05:48, 사용자 결정 '위 추천안대로'): 노트 [보드] 보기(S68-38 옛 이름 포스트잇)의 보드 여러 개.
// S68-38: 보드를 지우거나 보드에서 노트를 빼면 그 보드의 연결선(links = note-board-links-data.js 모음)도 함께 정리한다.
// 이 모듈이 맡는 곳: 보드 칸 줄([보드…] [+ 새 보드], 폰은 이름 붙은 보드에서 [+ 노트 붙이기]), PC 왼쪽 폴더·노트 목록(끌어다 놓기),
// 폰 노트 고르기 창, 보드 칸 우클릭(폰 꾹 누르기) 메뉴 [이름 바꾸기] [보드 지우기], 보드에 붙이기·빼기·옮긴 자리 저장.
// S69 보드목록폴더놓기(요청함 '여기서 노트를 드래그해서 폴더로 못넣음'): 왼쪽 목록의 노트를 폴더 줄에 놓으면 그 폴더로 옮긴다.
// 옮기기는 노트 목록과 같은 길(basket-notes.js moveItems → setNoteFolderRef, 되돌리기 알림 포함)이고, 목록은 그 뒤 rerender 한 곳에서 다시 그린다.
// PC 마우스는 브라우저 끌어 놓기(판 놓기와 같은 끌기), 손가락은 공용 reorder-drag.js 꾹 눌러 끌기(노트 목록 폴더 나무와 같은 방식).
// 판 그리기는 note-board.js(그리는 곳 하나), 노트 목록·노트 메뉴·열기는 basket-notes.js가 맡는다.
// S69-33(사용자 11/24 "눌러서 노트에 붙기 x가아니라 드래그해서 붙이기만 남겨"): 왼쪽 목록 노트는 끌어 놓기로만 붙는다(놓은 자리에 카드).
//   누르기 = 이미 붙은 노트면 판에서 그 카드로 옮겨 강조(focusCard), 아니면 노트 열기(openNote — 노트 줄 누르기와 같은 길). 붙은 줄은 흐리게가 아니라 작은 점.
//   손가락 넓은 화면(폴드 펼침 등, 브라우저 끌어 놓기가 없음)은 보드 칸 줄 [+ 노트 붙이기] 고르기 창으로 붙이고, 고른 노트는 지금 보는 판 가운데부터 놓는다.
// NOTE-보드폴더(사용자 요청 2026-12-05 14:54, 시안 결정 15:25 docs/design/board-list-folders.md): 보드 칸 줄(이름 단추 나열)은 없앴다.
//   보드·보드 폴더는 서버 표(note-boards-data.js, migration 20261205140000)에서 읽고 쓴다(100개까지, 폴더 안 폴더). PC·폴드는 왼쪽 칸 위에 '보드' 상자(노트 목록 위),
//   폰·전체 화면은 판 머리 줄의 [≡]로 여는 같은 목록 서랍. 폴더 펼침은 기억하지 않고 열 때 '지금 보는 보드가 든 폴더'만 펼친다. 줄 메뉴는 ⋯·우클릭이 같은 메뉴(꾹 누르기 메뉴 없음).
//   [노트 붙이기]는 판 도구줄 그림 단추(note-board.js onNotePick)로 옮겼다. 표를 못 읽으면(legacy) 옛 화면 기억 목록을 읽기만 한다.
// 저장(기기 저장 없음):
// - 보드 목록·마지막에 연 보드: 서버 화면 기억 view_prefs.note_boards·note_board(migration 20261030091000). DB 적용 전에는 서버가 거절해
//   되돌리고 알린다(rejectable). 늦게 온 서버 값은 이번 접속에서 고른 뒤에는 덮지 않는다.
// - 노트가 붙은 보드와 자리: 노트 metadata.boards[보드 id](basket-data.js setNoteBoardPlace).
// S69-83(사용자 11/24 23:55 "전체는 불필요함 걍 없애"): 모든 노트를 한 판에 늘어놓던 [전체]는 없앴다. 보드 칸 줄은 내가 만든 보드와 [+ 새 보드]뿐,
//   처음엔 마지막에 연 보드(없으면 가장 최근에 만든 보드), 보드가 하나도 없으면 current = null(판 대신 빈 안내, basket-notes.js paintBoard).
//   서버 화면 기억에 옛 값 'all'이 남아 있어도 pickBoard가 무시한다. 노트의 옛 metadata.board 값은 지우지 않는다.
import { viewPrefs } from './view-prefs.js';
import { mountSplitResize } from './split-resize.js';
import { parseBoards, boardPlaceOf, onBoard, notesOnBoard, dropPlace, BOARD_BGS, BOARD_BG_NAMES, parseBoardBgs, boardBgOf } from './note-boards-model.mjs'
import { BOARD_TREE_LIMITS, parseBoardRows, parseFolderRows, boardRows, openFolderIds, pickBoardIn, addBoardTo, renameBoardIn, moveBoardTo, removeBoardFrom, addFolderTo, renameFolderIn, moveFolderTo, removeFolderFrom, placeAmong, boardErrorText } from './note-boards-tree-model.mjs';
import { readBoardData, createBoardRow, updateBoardRow, deleteBoardRow, createBoardFolder, updateBoardFolder, deleteBoardFolder } from './note-boards-data.js';
import { FOLDER_DEPTH_LIMIT } from './folder-limits.mjs';
import { openFolderSheet } from './folder-dest-sheet.js'; // 공용 '옮길 곳' 창(기준표 F1);
import { swatchHtml } from './color-swatch.mjs';
import { layoutBoard, spreadFrom, topZ, placeFields, validateCardLabel, CARD_LABEL_MAX, clampPos, Z_MAX } from './note-board-model.mjs';
import { treeRows, noteLineTitle, OUTSIDE, canMoveFolder } from './note-tree.mjs';
import { setNoteBoardPlace } from './basket-data.js';
import { NOTE_DRAG } from './note-board.js';
import * as pinLock from './feature-lock.js';
import { noteTreeRowHtml, lockedFolderRowHtml } from './note-tree-row.js';
import { ftBoxHtml, ftFolderRowHtml, ftItemRowHtml } from './folder-tree-ui.mjs';
import { mountReorder } from './reorder-drag.js';
import { setDragGhostImage } from './drag-ghost.js'; // S69-27 끄는 모습 보이기
import { askConfirm, askText } from './small-notice.js';
import { emptyHtml, waitHtml } from './wait-state.js';
import { placeAnchored, followAnchor, clearAnchored } from './anchored-popup.js';
import { holdMenu } from './menu-dismiss.js'; // STD-메뉴바깥닫기(S70-78)
import {installDragEdgeScroll} from './drag-edge-scroll.js';
// UI-끌기가장자리스크롤(S69-15): 이 화면의 HTML 끌기도 끄는 동안 포인터 아래 칸 위·아래 가장자리면 저절로 굴린다(공용 부품 하나, 화면마다 계산 없음).
installDragEdgeScroll();

// wide: PC 왼쪽 목록을 보일 너비(노트 화면과 같은 761px~). get/set: basket-notes.js의 노트 배열. folderOf·folders·matches: 지금 노트 화면의 값.
const FOLDER_DRAG = 'application/x-kptu-note-folder';
// S69 보드잠금가림(요청함 '보드 화면에서 잠금 노트 제목이 보이는 문제'): 왼쪽 목록·폰 고르기 창도 노트 화면과 같은 판정(feature-lock.js 한 곳)을 쓴다.
// 잠겨 가려진 동안: 잠근 폴더는 줄 하나 '이름 · 잠김'(펼치기·개수·끌어 놓기 없음, 누르면 PIN 창), 그 아래 하위 폴더 줄과 가려진 노트는 그리지 않는다.
// 판정은 feature-lock.js가 이미 가진 값(서버 app_lock_note_folders의 잠근 폴더·덮인 하위 폴더)만 쓴다 — 화면 가림이고 자료 권한은 서버 owner 경계 그대로.
const lockedRow = id => pinLock.notesHidden() && pinLock.folderLocked(id);
const shownFolders = list => pinLock.notesHidden() ? list.filter(f => !pinLock.folderCovered(f.id) || pinLock.folderLocked(f.id)) : list;
const shownNotes = list => pinLock.notesHidden() ? list.filter(n => !pinLock.noteHidden(n)) : list;
// 잠긴 폴더 줄은 공용 노트 나무 줄(note-tree-row.js lockedFolderRowHtml): 누르면 다른 화면의 '잠김' 줄과 같은 그 자리 PIN 창. 풀리면 kptu:feature-lock-changed로 다시 그린다.

export function createNoteBoards({esc, rt, links = null, wide, bar, side, notes, folderOf, folders, matches, rerender, toast, refresh, scope, openNoteMenu = () => {}, openFolderMenu = () => {}, moveToFolder = null, focusCard = () => false, centerPoint = () => null, openNote = () => {}, onExport = null, onShare = null, canShare = () => false, onBg = () => {}}) {
  const coarse = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(pointer: coarse)') : {matches:false};
  // NOTE-보드폴더: 보드·보드 폴더는 서버 표(note-boards-data.js)에서 한 번에 읽어 온 값. 읽기 전(loaded=false)에는 목록 자리에 '읽는 중' 줄만 그린다(U1: 나중에 덮어쓰지 않음).
  // 표가 없으면(legacy) 옛 화면 기억 목록을 읽기만 한다(고치려 하면 알림 한 줄).
  let boards = [], bfolders = [], loaded = false, legacy = false, current = null, chosen = false, loadSeq = 0;
  let openSet = new Set(), boardOpen = new Set(), boxOpen = true, menu = null, picker = null, drawer = null;
  const named = () => !!current && boards.some(b => b.id === current);
  const boardName = id => boards.find(b => b.id === id)?.name || '';
  const legacyRows = () => {
    const bg = parseBoardBgs(viewPrefs.get('note_board_bg'));
    return parseBoards(viewPrefs.get('note_boards')).map((b, i) => ({id:b.id, name:b.name, folder_id:null, sort_order:(i + 1) * 1024, bg:boardBgOf(bg, b.id)}));
  };
  async function load() {
    const seq = ++loadSeq, owner = scope();
    const r = await readBoardData(rt);
    if (seq !== loadSeq || owner !== scope()) return;
    if (r.ready) { legacy = false; bfolders = parseFolderRows(r.folders); boards = parseBoardRows(r.boards, bfolders); }
    else { legacy = true; bfolders = []; boards = legacyRows(); }
    loaded = true;
    if (!chosen) current = pickBoardIn(viewPrefs.get('note_board'), boards, bfolders);
    boardOpen = openFolderIds(bfolders, boards, current);
    rerender();
  }
  // 보드 표는 보드 보기를 처음 그릴 때 읽는다(노트 목록 화면을 열 때마다 읽지 않음).
  let started = false;
  const ensure = () => { if (started) return; started = true; void load(); };
  window.addEventListener('kptu:view-prefs-ready', () => {
    if (chosen || !loaded) return;
    if (legacy) boards = legacyRows();
    current = pickBoardIn(viewPrefs.get('note_board'), boards, bfolders); boardOpen = openFolderIds(bfolders, boards, current); rerender();
  });
  // 보드 표를 못 읽은 동안(legacy)은 목록을 고치지 못한다.
  const blocked = () => { if (!legacy) return false; toast('보드를 아직 불러오지 못했어요. 최신화한 뒤 다시 해 주세요.'); return true; };
  // 바꾸기 한 곳: 화면은 바로 바꾸고(apply) 서버에 쓰고(call), 실패하면 이전 값으로 되돌리고 알린다.
  async function save(apply, call) {
    const snap = {boards, bfolders, current, boardOpen: new Set(boardOpen)};
    apply(); rerender();
    try { await call(); }
    catch (e) { boards = snap.boards; bfolders = snap.bfolders; current = snap.current; boardOpen = snap.boardOpen; toast(boardErrorText(e)); rerender(); }
  }
  // S71-50 NOTE-보드배경색: 보드마다 바탕색 하나(보드 표 bg 칸, 기기 저장 없음).
  const bgOf = id => boardBgOf({[id]:boards.find(b => b.id === id)?.bg}, id);
  function setBg(id, bg) {
    if (!boards.some(b => b.id === id) || blocked()) return;
    if (bg != null && bg !== '' && !BOARD_BGS.includes(bg)) { toast('목록에 없는 색이에요.'); return; }
    void save(() => { boards = boards.map(b => (b.id === id ? {...b, bg:bg || null} : b)); onBg(); }, () => updateBoardRow(id, {bg:bg || null}, rt));
  }
  // 색 고르기 칸(공용 color-swatch.mjs): '기본' + 여덟 가지, 지금 색에 ✓. 메뉴 안 한 묶음(보드 메뉴·빈 판 우클릭 메뉴가 같이 쓴다).
  const bgSwatchesHtml = id => {
    const now = bgOf(id);
    return `<div class="nbb-bg" role="radiogroup" aria-label="배경색"><span class="nbb-bg-label" aria-hidden="true">배경색</span><span class="ui-swatches">${
      swatchHtml({color:'var(--kptu-surface-subtle)', label:'기본', role:'radio', on:!now, attrs:{'data-nbb-bg':'', title:'기본'}})}${
      BOARD_BGS.map(c => swatchHtml({color:`var(--ds-board-bg-${c})`, label:BOARD_BG_NAMES[c], role:'radio', on:now === c, attrs:{'data-nbb-bg':c, title:BOARD_BG_NAMES[c]}})).join('')}</span></div>`;
  };
  function select(id) {
    if (!boards.some(b => b.id === id)) return;
    chosen = true; closeMenu(); closeDrawer();
    if (id === current) return;
    current = id; viewPrefs.set('note_board', current, {rejectable:true});
    rerender();
  }

  // ---- 목록 그리기(PC·폴드: 왼쪽 칸 '보드' 상자 / 폰: ≡ 서랍. 같은 줄 부품) ----
  const BOARD_HEAD = '보드';
  const bfooterHtml = () => `<div class="nbb-bfoot"><button type="button" class="ds-chip nbb-new" data-nbb-new>+ 새 보드</button><button type="button" class="ds-chip nbb-new" data-nbb-new-folder>+ 새 폴더</button></div>`;
  function boardRowsHtml() {
    return boardRows({folders:bfolders, boards, open:boardOpen}).map(r => r.type === 'folder'
      ? ftFolderRowHtml({name:r.name, count:r.count, countLabel:`보드 ${r.count}개`, depth:r.depth, open:r.open, hasContent:r.hasContent, className:'nbb-bfolder',
        rowAttrs:{'data-reorder-id':`f:${r.id}`}, mainAttrs:{'data-nbb-bfolder':r.id},
        more:{attrs:{'data-nbb-more':`f:${r.id}`}, label:`${r.name} 폴더 메뉴`, rightClick:true}})
      : ftItemRowHtml({name:r.board.name, depth:r.depth, current:r.id === current, className:'nbb-bitem', rowAttrs:{'data-reorder-id':`b:${r.id}`},
        mainAttrs:{'data-nbb-board':r.id}, more:{attrs:{'data-nbb-more':`b:${r.id}`}, label:`${r.board.name} 보드 메뉴`, rightClick:true}})).join('');
  }
  // 보드 목록 상자(서랍은 접지 않는다). 읽는 중이면 뼈대 줄만(자리 높이를 미리 잡아 열 때 덮어쓰지 않음).
  function boardBoxHtml({fold = false, head: showHead = true} = {}) {
    if (!loaded) return ftBoxHtml({head:showHead ? BOARD_HEAD : '', body:waitHtml({rows:3}), label:'보드 목록', attrs:{'data-nbb-blist':'', 'data-nbb-wait':''}});
    const open = !fold || boxOpen;
    const head = open ? `${BOARD_HEAD} <span class="ft-num">${boards.length}</span>` : `${BOARD_HEAD} <span class="ft-num">${boards.length}${named() ? ` · ${esc(boardName(current))}` : ''}</span>`;
    const body = (boards.length || bfolders.length ? boardRowsHtml() : emptyHtml('보드 없음')) + bfooterHtml();
    return ftBoxHtml({head:showHead ? head : '', body, open, collapsible:fold, caret:fold, toggleAttrs:fold ? {'data-nbb-box-toggle':''} : {}, label:'보드 목록', attrs:{'data-nbb-blist':''}});
  }
  // 판 머리 줄: [≡](폰·전체 화면) · 지금 보드 이름 · ⋯ · (보드가 없을 때만) [+ 새 보드]. 줄은 한 번만 만들고 글자·표시만 바꾼다(접기 단추 자리가 그대로).
  function paintBar() {
    if (!bar.querySelector('[data-nbb-lead]')) {
      bar.innerHTML = '<span class="nbb-lead" data-nbb-lead><button type="button" class="icon-btn nbb-drawer-btn" data-nbb-drawer aria-label="보드 목록 열기" title="보드 목록" aria-haspopup="dialog">≡</button></span>'
        + '<span class="nbb-cur" data-nbb-cur></span>'
        + '<button type="button" class="ft-btn ft-dots nbb-cur-more" data-nbb-cur-more aria-label="보드 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button>'
        + '<button type="button" class="ds-chip nbb-new" data-nbb-new>+ 새 보드</button>';
    }
    const cur = bar.querySelector('[data-nbb-cur]'), more = bar.querySelector('[data-nbb-cur-more]'), add = bar.querySelector('[data-nbb-new]');
    cur.textContent = !loaded ? '' : named() ? boardName(current) : '';
    cur.hidden = !loaded || !named(); more.hidden = !loaded || !named(); add.hidden = !loaded || boards.length > 0 || !!bfolders.length;
    bar.setAttribute('aria-busy', String(!loaded));
  }
  // 왼쪽 칸(넓은 화면): 위 '보드' 상자 + 아래 '노트 목록'(끌어 붙이기). 두 자리는 한 번만 만들고 안만 다시 쓴다(끌기 부품이 붙은 자리가 그대로).
  function paintSide() {
    const show = wide.matches;
    const body = side.parentElement;
    side.hidden = !show; body?.classList.toggle('nbw-split', show);
    // UI-칸폭끌기전수(요청함 10/30 10:29): PC 왼쪽 목록 | 보드 경계를 끌어 폭을 바꾼다(공용 split-resize.js, 기본 16:84·목록 최소 150px). 폭·접힘은 서버(view_prefs)에 기억한다.
    // NOTE-보드폴더: 칸 전체 접기는 공용 부품 fold(머리 줄 맨 앞 단추 하나).
    if (body) mountSplitResize({container:body, name:'noteboard', label:'노트 목록과 보드 칸 폭 조절', columns:[
      {el:() => side, varName:'--ds-split-list', minVar:'--ds-split-list-min', minFallback:150, share:16},
      {el:() => body.querySelector(':scope>[data-nbw-main]'), varName:'--ds-split-detail', minVar:'--ds-split-detail-min', minFallback:360, share:84}],
      fold:{at:() => bar.querySelector('[data-nbb-lead]'), label:'목록 칸'},
      active:() => wide.matches && body.isConnected && !side.hidden && !!side.getClientRects().length});
    if (!show) { side.replaceChildren(); return; }
    if (!side.querySelector('[data-nbb-bhost]')) side.innerHTML = '<div data-nbb-bhost></div><div data-nbb-nhost></div>';
    const bhost = side.querySelector('[data-nbb-bhost]');
    bhost.innerHTML = boardBoxHtml({fold:true}); mountBoardReorder(bhost, () => side);
    const nhost = side.querySelector('[data-nbb-nhost]');
    if (!named()) { nhost.replaceChildren(); return; }
    const m = matches();
    // 폴더가 하나도 없으면 노트가 바로 한 목록(폴더 없음 묶음도 펼쳐 둔다).
    if (!folders().length) openSet.add(OUTSIDE);
    const rows = treeRows({folders:shownFolders(folders()), notes:shownNotes(notes.placed(!!m)), folderOf, root:null, isOpen:id => openSet.has(id) && !lockedRow(id), matches:m, subs:notes.subs(shownNotes(notes.get()))}); // 놓는 노트·개수는 [폴더] 목록과 같은 기준(folderNotes), 하위 노트는 상위 노트 아래 한 칸 들여
    // NOTE-폴더디자인통일(S70-82): 줄은 [파일]·노트 [폴더] 나무와 같은 공용 줄(note-tree-row.js → folder-tree-ui.mjs), 목록은 [파일] 나무와 같은 둥근 상자 하나.
    // 이미 붙은 노트도 폴더로는 끌 수 있다(판에는 놓이지 않는다 — dragstart가 판 끌기 형식을 싣지 않음).
    const html = rows.map(r => {
      if (r.type === 'folder' && lockedRow(r.id)) return lockedFolderRowHtml(r, {lockAttr:'nbb-locked'});
      if (r.type !== 'note') return noteTreeRowHtml(r, {folderAttr:'nbb-folder', noteAttr:'nbb-note', reorder:true});
      const on = onBoard(r.note, current);
      return noteTreeRowHtml(r, {folderAttr:'nbb-folder', noteAttr:'nbb-note', reorder:true, on, draggable:on ? !!moveToFolder : true});
    }).join('');
    nhost.innerHTML = ftBoxHtml({head:'노트 목록', body:html || emptyHtml('노트 없음'), label:'붙일 노트', attrs:{'data-nbb-list':''}});
  }
  function paintDrawer() { if (drawer) drawer.body.innerHTML = boardBoxHtml({head:false}); }
  function paint() { ensure(); paintBar(); paintSide(); paintDrawer(); }

  // 판에 그릴 값(basket-notes.js paintBoard가 note-board.js에 넘긴다).
  function boardView() {
    if (!named()) return null;
    const id = current;
    return {notes:notesOnBoard(notes.get(), id), placeOf:n => boardPlaceOf(n, id), removable:true,
      emptyText:wide.matches ? '왼쪽 노트를 끌어다 놓으세요' : '[+ 노트 붙이기]로 노트를 선택하세요'};
  }

  // 붙이기·빼기·옮기기. 화면은 바로 바꾸고(서버 답을 기다리지 않음) 실패하면 알리고 다시 불러온다.
  const localPlace = (nid, boardId, place) => notes.set(list => list.map(n => {
    if (n.id !== nid) return n;
    const meta = n.metadata && typeof n.metadata === 'object' ? {...n.metadata} : {};
    const all = meta.boards && typeof meta.boards === 'object' && !Array.isArray(meta.boards) ? {...meta.boards} : {};
    if (place) all[boardId] = placeFields(place); else delete all[boardId];
    if (Object.keys(all).length) meta.boards = all; else delete meta.boards;
    return {...n, metadata:meta};
  }));
  async function store(jobs, failText) {
    const owner = scope(); let failed = 0;
    const work = jobs.map(([nid, boardId, place]) => async () => {
      const note = notes.get().find(n => n.id === nid); if (!note) return;
      try { const saved = await setNoteBoardPlace(note, boardId, place, rt); if (owner === scope() && saved?.metadata) notes.set(list => list.map(n => n.id === nid ? {...n, metadata:saved.metadata} : n)); }
      catch { failed++; }
    });
    for (let i = 0; i < work.length; i += 4) await Promise.all(work.slice(i, i + 4).map(run => run()));
    if (owner !== scope()) return;
    if (failed) { toast(failText); await refresh(); }
  }
  // point: 판 좌표(끌어 놓은 곳, 폰 고르기 창은 지금 보는 판 가운데). 여러 장이면 그 자리부터 4장씩 한 줄. 없으면 빈 곳부터 차례로.
  function attach(ids, point = null, places = null) {
    if (!named()) return;
    const id = current, all = notes.get(), fresh = ids.filter(nid => all.some(n => n.id === nid) && !all.some(n => n.id === nid && onBoard(n, id)));
    if (!fresh.length) return;
    let placed;
    if (point && fresh.length === 1) placed = new Map([[fresh[0], dropPlace(fresh[0], point, places || new Map())]]);
    else if (point) {
      const base = places || new Map(notesOnBoard(all, id).map(n => [n.id, boardPlaceOf(n, id)]).filter(([, p]) => p)), top = topZ(base), at = spreadFrom(point, fresh.length);
      placed = new Map(fresh.map((nid, i) => { const p = dropPlace(nid, at[i], base); return [nid, {...p, z:top + 1 + i}]; }));
    }
    else {
      const set = new Set(fresh), on = notesOnBoard(all, id);
      const layout = layoutBoard([...on, ...all.filter(n => set.has(n.id))], folderOf, n => (set.has(n.id) ? null : boardPlaceOf(n, id)));
      placed = new Map(fresh.map(nid => { const p = layout.get(nid); return [nid, {x:p.x, y:p.y, r:p.r, z:p.z}]; }));
    }
    for (const [nid, p] of placed) localPlace(nid, id, p);
    rerender();
    void store([...placed].map(([nid, p]) => [nid, id, p]), '보드에 붙이지 못했어요. 다시 불러올게요.');
  }
  // S70-32 ②: 보드에 넣은 사진 노트 하나를 놓은 자리(point = 사진 가운데)에 사진 비율 크기(size = {w, h})로 붙인다. 저장은 attach와 같은 길.
  function attachSized(nid, point, size) {
    if (!named() || !notes.get().some(n => n.id === nid)) return;
    const id = current, base = new Map(notesOnBoard(notes.get(), id).map(n => [n.id, boardPlaceOf(n, id)]).filter(([, p]) => p));
    const p = {x:clampPos(point.x - size.w / 2, size.w), y:clampPos(point.y - size.h / 2, size.h), r:0, z:Math.min(Z_MAX, topZ(base) + 1), w:size.w, h:size.h};
    localPlace(nid, id, p);
    rerender();
    void store([[nid, id, p]], '보드에 붙이지 못했어요. 다시 불러올게요.');
  }
  // nid: 노트 id 하나 또는 여러 개(판에서 고른 카드 함께 빼기, S69-33).
  function detach(nid) {
    if (!named()) return;
    const id = current, ids = (Array.isArray(nid) ? nid : [nid]).filter(Boolean); if (!ids.length) return;
    for (const n of ids) localPlace(n, id, null);
    rerender();
    void store(ids.map(n => [n, id, null]), '보드에서 빼지 못했어요. 다시 불러올게요.');
    for (const n of ids) void links?.removeBoard(id, n);
  }
  // S70-03 되돌리기: 보드에서 뺀 카드를 그 보드의 그 자리로 다시 붙인다(list = [[노트 id, 자리]]). 그 보드를 보고 있을 때만.
  function restore(boardId, list) {
    if (!named() || current !== boardId) return false;
    const all = notes.get(), ok = list.filter(([nid, p]) => p && all.some(n => n.id === nid));
    if (!ok.length) return !list.length;
    for (const [nid, p] of ok) localPlace(nid, boardId, p);
    rerender();
    void store(ok.map(([nid, p]) => [nid, boardId, p]), '보드에 다시 붙이지 못했어요. 다시 불러올게요.');
    return ok.length === list.length;
  }
  function move(nid, next) {
    if (!named()) return;
    const id = current; localPlace(nid, id, next);
    void store([[nid, id, next]], '카드 자리를 저장하지 못했어요. 다시 불러올게요.');
  }

  // S69-88: 이 보드에서만 카드에 보일 글자(별명, 카드 자리 정보의 label). 노트 제목·내용·연결은 그대로(누르면 그 노트가 열림). 비우면 노트 제목.
  const placeHere = nid => { const n = notes.get().find(k => k.id === nid); return n && named() ? boardPlaceOf(n, current) : null; };
  async function relabel(note, anchor) {
    if (!named()) return;
    const id = current, place = placeHere(note.id); if (!place) return;
    const title = [...noteLineTitle(note)].slice(0, 40).join('');
    const typed = await askText(anchor || bar, {text:`보드에 보일 글자 (${CARD_LABEL_MAX}자까지, 비우면 노트 제목 '${title}')`, value:place.label || '', max:CARD_LABEL_MAX});
    if (typed === null || current !== id) return;
    let label; try { label = validateCardLabel(typed); } catch (e) { toast(e.message); return; }
    const now = placeHere(note.id); if (!now || (now.label || null) === label) return;
    const next = {...placeFields(now), label}; if (!label) delete next.label;
    localPlace(note.id, id, next); rerender();
    void store([[note.id, id, next]], '보드에 보일 글자를 저장하지 못했어요. 다시 불러올게요.');
  }
  // 손으로 정한 카드 크기 → 처음 크기로.
  const isSized = note => { const p = named() ? boardPlaceOf(note, current) : null; return !!(p && (p.w || p.h)); };
  function autosize(nid) {
    const now = placeHere(nid); if (!now || !(now.w || now.h)) return;
    const next = placeFields(now); delete next.w; delete next.h;
    localPlace(nid, current, next); rerender();
    void store([[nid, current, next]], '카드 크기를 저장하지 못했어요. 다시 불러올게요.');
  }

  // ---- 보드·폴더 만들기·이름·옮기기·지우기(이름 묻기는 공용 작은 글 입력창, 옮길 곳은 공용 '옮길 곳' 창) ----
  // S48-28: 이름은 공용 작은 글 입력창(누른 칸 근처)으로 묻는다. 취소 = null.
  const askBoardName = (anchor, text, value = '') => askText(anchor || bar, {text:`${text} (${BOARD_TREE_LIMITS.name}자까지)`, value, max:BOARD_TREE_LIMITS.name});
  const askFolderName = (anchor, text, value = '') => askText(anchor || bar, {text:`${text} (${BOARD_TREE_LIMITS.folderName}자까지)`, value, max:BOARD_TREE_LIMITS.folderName});
  async function create(anchor, folderId = null) {
    if (blocked()) return;
    const typed = await askBoardName(anchor, '새 보드 이름'); if (typed === null) return;
    let r; try { r = addBoardTo({boards, folders:bfolders}, typed, folderId); } catch (e) { toast(e.message); return; }
    boards = r.boards; if (folderId) boardOpen.add(folderId);
    select(r.board.id); paint(); // T13: 새로 만든 보드가 바로 보이고 그 폴더가 펼쳐진다
    try { await createBoardRow(r.board, rt); }
    catch (e) { boards = removeBoardFrom(boards, r.board.id); if (current === r.board.id) current = pickBoardIn(null, boards, bfolders); toast(boardErrorText(e)); rerender(); }
  }
  async function makeFolder(parentId, typed) {
    const r = addFolderTo(bfolders, typed, parentId, crypto.randomUUID());
    let row; try { row = await createBoardFolder(r.folder, rt); } catch (e) { throw new Error(boardErrorText(e)); }
    const folder = parseFolderRows([row])[0] || r.folder;
    bfolders = [...bfolders, folder]; if (parentId) boardOpen.add(parentId); boardOpen.add(folder.id);
    rerender(); return folder;
  }
  async function createFolder(anchor, parentId = null) {
    if (blocked()) return;
    const typed = await askFolderName(anchor, '새 폴더 이름'); if (typed === null) return;
    try { await makeFolder(parentId, typed); } catch (e) { toast(e.message); }
  }
  async function renameBoardAt(id, anchor) {
    if (blocked()) return;
    const typed = await askBoardName(anchor, '보드 이름 바꾸기', boardName(id)); if (typed === null || !boards.some(b => b.id === id) || typed.trim() === boardName(id)) return;
    let next; try { next = renameBoardIn(boards, id, typed); } catch (e) { toast(e.message); return; }
    const name = next.find(b => b.id === id).name;
    void save(() => { boards = next; }, () => updateBoardRow(id, {name}, rt));
  }
  async function renameFolderAt(id, anchor) {
    if (blocked()) return;
    const f = bfolders.find(x => x.id === id); if (!f) return;
    const typed = await askFolderName(anchor, '폴더 이름 바꾸기', f.name); if (typed === null || typed.trim() === f.name) return;
    let next; try { next = renameFolderIn(bfolders, id, typed); } catch (e) { toast(e.message); return; }
    const name = next.find(x => x.id === id).name;
    void save(() => { bfolders = next; }, () => updateBoardFolder(id, {name}, rt));
  }
  async function removeBoardAt(id, trigger) {
    if (blocked()) return;
    const name = boardName(id), on = notesOnBoard(notes.get(), id);
    if (!await askConfirm(trigger || bar, {text:`'${name}' 보드를 삭제할까요?`, note:`붙은 노트 ${on.length}개는 삭제하지 않아요(보드에서만 빠져요).`, ok:'삭제', danger:true})) return;
    // 보던 보드를 지우면 목록 맨 위 보드로(없으면 빈 안내).
    await save(() => {
      boards = removeBoardFrom(boards, id);
      if (current === id) { current = pickBoardIn(null, boards, bfolders); if (current) viewPrefs.set('note_board', current, {rejectable:true}); boardOpen = openFolderIds(bfolders, boards, current); }
    }, () => deleteBoardRow(id, rt));
    if (boards.some(b => b.id === id)) return; // 저장하지 못해 되돌렸다
    for (const n of on) localPlace(n.id, id, null);
    rerender();
    // 지운 보드의 자리도 노트에서 지운다(남아도 화면은 무시하지만, 노트 metadata를 깨끗이).
    void store(on.map(n => [n.id, id, null]), '삭제한 보드의 노트 자리를 다 정리하지 못했어요. 노트는 그대로예요.');
    void links?.removeBoard(id);
  }
  async function removeFolderAt(id, trigger) {
    if (blocked()) return;
    const f = bfolders.find(x => x.id === id); if (!f) return;
    const inside = boards.filter(b => b.folder_id === id).length;
    if (!await askConfirm(trigger || bar, {text:`'${f.name}' 폴더를 삭제할까요?`, note:`안의 보드와 폴더는 삭제하지 않고 한 단계 위로 옮겨요.${inside ? ` (보드 ${inside}개)` : ''}`, ok:'삭제', danger:true})) return;
    void save(() => { const r = removeFolderFrom({folders:bfolders, boards}, id); bfolders = r.folders; boards = r.boards; }, () => deleteBoardFolder(id, rt));
  }
  // 폴더로 옮기기: 공용 '옮길 곳' 창(folder-dest-sheet.js). 폴더는 자기·자기 아래·100단 넘기는 곳은 못 고른다.
  function moveTo(kind, id, anchor) {
    if (blocked()) return;
    const cur = kind === 'b' ? boards.find(b => b.id === id)?.folder_id || null : bfolders.find(f => f.id === id)?.parent_id || null;
    openFolderSheet({anchor, title:kind === 'b' ? '보드 옮길 곳' : '폴더 옮길 곳', rootName:'보드', folders:() => bfolders, current:cur, start:cur, goLabel:'여기에 옮기기',
      blocked:kind === 'f' ? fid => (canMoveFolder(bfolders, id, fid, FOLDER_DEPTH_LIMIT) ? '' : '여기로는 옮길 수 없어요') : null,
      mkdir:(parent, name) => makeFolder(parent || null, name), onGo:fid => place(kind, id, fid || null)});
  }
  function place(kind, id, folderId) {
    if (kind === 'b') {
      let r; try { r = moveBoardTo({boards, folders:bfolders}, id, folderId); } catch (e) { toast(e.message); return; }
      if (!r) return;
      void save(() => { boards = r.boards; if (folderId) boardOpen.add(folderId); }, () => updateBoardRow(id, {folder_id:folderId, sort_order:r.board.sort_order}, rt));
    } else {
      let next; try { next = moveFolderTo(bfolders, id, folderId); } catch (e) { toast(e.message); return; }
      if (!next) return;
      const sort = next.find(f => f.id === id).sort_order;
      void save(() => { bfolders = next; if (folderId) boardOpen.add(folderId); }, () => updateBoardFolder(id, {parent_id:folderId, sort_order:sort}, rt));
    }
  }
  // 끌어 놓기(공용 reorder-drag.js): 폴더 줄 가운데 = 그 폴더 안으로, 같은 종류 줄 사이 = 순서 바꾸기(다른 폴더 줄 사이면 그 폴더로 옮기며 그 자리).
  function dropBoardRow({id, over, zone}) {
    const kind = id.slice(0, 1), key = id.slice(2), overKind = over.slice(0, 1), overKey = over.slice(2);
    if (blocked()) return;
    if (overKind === 'f' && (zone === 'inside' || kind === 'b')) {
      if (kind === 'f' && !canMoveFolder(bfolders, key, overKey, FOLDER_DEPTH_LIMIT)) return;
      place(kind, key, overKey); return;
    }
    if (kind !== overKind) return;
    const after = zone === 'after';
    if (kind === 'b') {
      const target = boards.find(b => b.id === overKey); if (!target) return;
      const parent = target.folder_id || null, moved = boards.find(b => b.id === key); if (!moved) return;
      const siblings = boards.filter(b => (b.folder_id || null) === parent && b.id !== key);
      const changes = placeAmong(siblings.concat({id:key, sort_order:moved.sort_order}), key, overKey, after);
      if (!changes.length && (moved.folder_id || null) === parent) return;
      void save(() => { const map = new Map(changes.map(c => [c.id, c.sort_order])); boards = boards.map(b => (b.id === key ? {...b, folder_id:parent} : b)).map(b => (map.has(b.id) ? {...b, sort_order:map.get(b.id)} : b)); },
        async () => { for (const c of changes) await updateBoardRow(c.id, c.id === key ? {folder_id:parent, sort_order:c.sort_order} : {sort_order:c.sort_order}, rt); });
    } else {
      const target = bfolders.find(f => f.id === overKey); if (!target) return;
      const parent = target.parent_id || null;
      if (parent !== (bfolders.find(f => f.id === key)?.parent_id || null) && !canMoveFolder(bfolders, key, parent, FOLDER_DEPTH_LIMIT)) return;
      const moved = bfolders.find(f => f.id === key); if (!moved) return;
      const siblings = bfolders.filter(f => (f.parent_id || null) === parent && f.id !== key);
      const changes = placeAmong(siblings.concat({id:key, sort_order:moved.sort_order}), key, overKey, after);
      if (!changes.length && (moved.parent_id || null) === parent) return;
      void save(() => { const map = new Map(changes.map(c => [c.id, c.sort_order])); bfolders = bfolders.map(f => (f.id === key ? {...f, parent_id:parent} : f)).map(f => (map.has(f.id) ? {...f, sort_order:map.get(f.id)} : f)); },
        async () => { for (const c of changes) await updateBoardFolder(c.id, c.id === key ? {parent_id:parent, sort_order:c.sort_order} : {sort_order:c.sort_order}, rt); });
    }
  }
  const mountedLists = new WeakSet();
  function mountBoardReorder(host, scroller) {
    if (!host || mountedLists.has(host)) return;
    mountedLists.add(host);
    mountReorder(host, {listSelector:'[data-nbb-blist] .ft-box-body', whole:true, scroller, ghost:el => el.querySelector('.ft-name')?.textContent || '',
      canDrag:() => loaded && !legacy,
      zones:{resolve:(dragKey, overKey) => {
        const dk = dragKey.slice(0, 1), ok = overKey.slice(0, 1);
        if (dk === 'f' && ok === 'b') return {ok:false};
        if (dk === 'f' && ok === 'f' && dragKey.slice(2) === overKey.slice(2)) return {ok:false};
        if (dk === 'b' && ok === 'f') return {ok:true, canInside:true};
        return {ok:true, canInside:dk === 'f' && ok === 'f' && canMoveFolder(bfolders, dragKey.slice(2), overKey.slice(2), FOLDER_DEPTH_LIMIT)};
      }},
      onHover:info => markBoardDrop(host, info),
      onDrop:info => { markBoardDrop(host, null); dropBoardRow(info); }});
  }
  const markBoardDrop = (host, info) => {
    host.querySelectorAll('.nx-drop').forEach(el => el.classList.remove('nx-drop'));
    if (info?.zone === 'inside' && info.over) host.querySelector(`.ft-row[data-reorder-id="${CSS.escape(info.over)}"]`)?.classList.add('nx-drop');
  };

  // ---- 서랍(폰·전체 화면): 같은 보드 목록을 왼쪽에서 여는 창. 뒤로가기 = 서랍만 닫기(라우터 한 겹), 보드를 고르면 닫힘 ----
  function openDrawer(trigger) {
    if (drawer || document.querySelector('.nbb-drawer')) return;
    const dlg = document.createElement('dialog');
    dlg.className = 'nbb-drawer'; dlg.setAttribute('aria-label', '보드 목록');
    dlg.innerHTML = '<div class="nbb-drawer-head"><b>보드</b><button type="button" class="nbb-pick-x" data-nbb-drawer-close aria-label="닫기">×</button></div><div class="nbb-drawer-body" data-nbb-drawer-body></div>';
    document.body.append(dlg);
    const body = dlg.querySelector('[data-nbb-drawer-body]');
    let layer = null;
    const finish = () => {
      if (!drawer || drawer.dlg !== dlg) return;
      closeMenu(); drawer = null; const l = layer; layer = null; l?.close(); if (dlg.open) dlg.close(); dlg.remove();
      trigger?.isConnected && trigger.focus({preventScroll:true});
    };
    drawer = {dlg, body, close:finish};
    dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-nbb-drawer-close]')) { finish(); return; } onClick(e); });
    dlg.addEventListener('keydown', onKey); dlg.addEventListener('contextmenu', onContext);
    dlg.addEventListener('cancel', e => { e.preventDefault(); if (menu) closeMenu({focus:true}); else finish(); });
    mountBoardReorder(body, () => body);
    paintDrawer();
    dlg.showModal();
    layer = window.KPTURouter?.layer?.open('note-board-list', {close:() => { layer = null; finish(); return true; }}) || null;
    (dlg.querySelector('[data-nbb-board][aria-current="true"]') || dlg.querySelector('.ft-main'))?.focus({preventScroll:true});
  }
  function closeDrawer() { drawer?.close(); }

  // ---- 메뉴(줄 오른쪽 ⋯·PC 우클릭·Shift+F10 = 같은 메뉴. 꾹 누르기 전용 메뉴는 없다) ----
  function menuEl() {
    const host = drawer?.dlg || bar.parentElement;
    let el = document.querySelector('[data-nbb-menu]');
    if (!el) { el = document.createElement('div'); el.className = 'basket-more-menu note-pop-menu nbb-menu'; el.dataset.nbbMenu = ''; el.setAttribute('role', 'group'); el.hidden = true; }
    if (el.parentElement !== host) host.append(el);
    return el;
  }
  const menuItem = ([attr, label, cls]) => `<button type="button" ${attr}${cls ? ` class="${cls}"` : ''}>${label}</button>`;
  function openMenu(anchor, kind, id) {
    if (!id || (kind === 'b' && !boards.some(b => b.id === id)) || (kind === 'f' && !bfolders.some(f => f.id === id))) return;
    closeMenu();
    const el = menuEl(); el.setAttribute('aria-label', kind === 'b' ? '보드 메뉴' : '폴더 메뉴');
    // S70-32 ③: 지금 연 보드면 [PDF로 내보내기]·[HTML로 내보내기](보드 전체를 이 기기로 내려받기). S71-50: [배경색] 한 줄 → 누르면 같은 자리에 색 칸.
    const items = kind === 'b'
      ? [['data-nbb-rename', '이름 바꾸기'], ['data-nbb-moveto', '폴더로 옮기기…'], ['data-nbb-bg-open', '배경색'],
        ...(onShare && id === current && canShare() ? [['data-nbb-share', '공유']] : []), // 운영자 작업공간(전체 기능)만 — 아니면 메뉴 줄을 만들지 않는다. 서버도 거절한다
        ...(onExport && id === current ? [['data-nbb-export="pdf"', 'PDF로 내보내기'], ['data-nbb-export="html"', 'HTML로 내보내기']] : []), ['data-nbb-delete', '보드 삭제', 'basket-menu-danger']]
      : [['data-nbb-newboard', '새 보드'], ['data-nbb-newfolder', '새 폴더'], ['data-nbb-rename', '이름 바꾸기'], ['data-nbb-moveto', '폴더로 옮기기…'], ['data-nbb-delete', '폴더 삭제', 'basket-menu-danger']];
    el.innerHTML = items.map(menuItem).join('');
    el.hidden = false;
    const place = () => placeAnchored(el, anchor, {maxWidth:220, maxHeight:window.innerHeight});
    place();
    menu = {id, kind, chip:anchor, stop:followAnchor(el, anchor, {place, lost:() => closeMenu()})};
    menu.release = holdMenu(el, {close:reason => closeMenu({focus:reason === 'esc'}), keep:t => !!t && anchor.contains(t), back:'note-board-chip-menu'});
    anchor.setAttribute('aria-expanded', 'true');
    el.querySelector('button')?.focus({preventScroll:true});
  }
  function showBgChoice() {
    const el = menuEl(), chip = menu.chip;
    el.setAttribute('aria-label', '보드 배경색 선택');
    el.innerHTML = bgSwatchesHtml(menu.id);
    placeAnchored(el, chip, {maxWidth:220, maxHeight:window.innerHeight});
    (el.querySelector('[aria-checked="true"]') || el.querySelector('button'))?.focus({preventScroll:true});
  }
  function closeMenu({focus = false} = {}) {
    if (!menu) return null;
    const m = menu, el = menuEl(); menu = null; m.stop(); m.released = m.release?.() || null; el.hidden = true; clearAnchored(el);
    m.chip.setAttribute('aria-expanded', 'false'); if (focus && m.chip.isConnected) m.chip.focus({preventScroll:true});
    return m;
  }
  function onMenuPick(b) {
    const m = closeMenu({focus:true}); if (!m) return;
    void Promise.resolve(m.released).then(() => { // 메뉴 겹 뒤로가기 뒤에 실행
      const a = m.chip.isConnected ? m.chip : bar;
      if (b.hasAttribute('data-nbb-bg')) setBg(m.id, b.dataset.nbbBg || null);
      else if (b.hasAttribute('data-nbb-rename')) void (m.kind === 'b' ? renameBoardAt(m.id, a) : renameFolderAt(m.id, a));
      else if (b.hasAttribute('data-nbb-moveto')) moveTo(m.kind, m.id, a);
      else if (b.hasAttribute('data-nbb-newboard')) void create(a, m.id);
      else if (b.hasAttribute('data-nbb-newfolder')) void createFolder(a, m.id);
      else if (b.dataset.nbbExport && m.id === current) onExport(b.dataset.nbbExport);
      else if (b.hasAttribute('data-nbb-share') && m.id === current && canShare()) onShare(a); // 보드 링크 공유(note-board-share.js)
      else if (b.hasAttribute('data-nbb-delete')) void (m.kind === 'b' ? removeBoardAt(m.id, a) : removeFolderAt(m.id, a));
    });
  }
  function onClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.closest('[data-nbb-menu]')) {
      e.stopPropagation();
      if (b.hasAttribute('data-nbb-bg-open') && menu) { showBgChoice(); return; }
      onMenuPick(b); return;
    }
    if (b.dataset.nbbMore) { const [kind, id] = b.dataset.nbbMore.split(':'); openMenu(b, kind, id); return; }
    if (b.hasAttribute('data-nbb-cur-more')) { if (current) openMenu(b, 'b', current); return; }
    if (b.hasAttribute('data-nbb-drawer')) { openDrawer(b); return; }
    if (b.hasAttribute('data-nbb-box-toggle')) { boxOpen = !boxOpen; paintSide(); side.querySelector('[data-nbb-box-toggle]')?.focus({preventScroll:true}); return; }
    if (b.dataset.nbbBoard) { select(b.dataset.nbbBoard); return; }
    if (b.dataset.nbbBfolder) {
      const id = b.dataset.nbbBfolder; if (boardOpen.has(id)) boardOpen.delete(id); else boardOpen.add(id);
      paint(); (drawer?.dlg || side).querySelector(`[data-nbb-bfolder="${CSS.escape(id)}"]`)?.focus({preventScroll:true}); return;
    }
    if (b.hasAttribute('data-nbb-new')) { void create(b); return; }
    if (b.hasAttribute('data-nbb-new-folder')) { void createFolder(b); return; }
  }
  const rowOfEvent = e => e.target.closest?.('[data-nbb-board],[data-nbb-bfolder]');
  const rowKind = row => (row.dataset.nbbBoard ? ['b', row.dataset.nbbBoard] : ['f', row.dataset.nbbBfolder]);
  function onKey(e) {
    if (e.key === 'Escape' && menu) { e.preventDefault(); e.stopPropagation(); closeMenu({focus:true}); return; }
    const row = rowOfEvent(e); if (!row) return;
    const [kind, id] = rowKind(row);
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); openMenu(row, kind, id); }
    else if (e.key === 'F2') { e.preventDefault(); void (kind === 'b' ? renameBoardAt(id, row) : renameFolderAt(id, row)); }
  }
  // PC 우클릭: 그 줄의 같은 메뉴(공용 context-menu.js보다 먼저, 브라우저 메뉴 대신). 터치·Shift·Ctrl 우클릭은 그대로.
  function onContext(e) {
    if (e.defaultPrevented || e.pointerType === 'touch' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    const row = rowOfEvent(e); if (!row) return;
    const [kind, id] = rowKind(row);
    e.preventDefault(); e.stopPropagation(); openMenu(row, kind, id);
  }
  for (const el of [bar.parentElement, side]) {
    el.addEventListener('click', onClick); el.addEventListener('keydown', onKey);
  }
  side.addEventListener('contextmenu', onContext);

  // PC 왼쪽 목록: 폴더 펴기·접기, 끌기 = 놓은 곳에 붙이기. 노트 누르기는 붙이지 않는다(S69-33): 붙은 노트 = 판에서 그 카드로, 아니면 노트 열기.
  side.addEventListener('click', e => {
    const f = e.target.closest('[data-nbb-folder]');
    if (f) { const id = f.dataset.nbbFolder; if (openSet.has(id)) openSet.delete(id); else openSet.add(id); paintSide(); side.querySelector(`[data-nbb-folder="${CSS.escape(id)}"]`)?.focus({preventScroll:true}); return; }
    const n = e.target.closest('[data-nbb-note]'); if (!n) return;
    if (n.hasAttribute('data-nbb-on') && focusCard(n.dataset.nbbNote)) return;
    openNote(n.dataset.nbbNote);
  });
  // UI-우클릭전수(2026-11-03): 왼쪽 노트 목록 우클릭(PC) = 브라우저 메뉴 대신 웹2 노트·폴더 메뉴. 글자 칸 안·Shift·터치는 그대로.
  side.addEventListener('contextmenu', e => {
    if (e.defaultPrevented || e.pointerType === 'touch' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    const f = e.target.closest?.('[data-nbb-folder]'), n = e.target.closest?.('[data-nbb-note]');
    if (!f && !n) return;
    e.preventDefault(); e.stopPropagation();
    if (n) openNoteMenu(n, n.dataset.nbbNote, e.clientX, e.clientY);
    else openFolderMenu(f, f.dataset.nbbFolder === OUTSIDE ? null : f.dataset.nbbFolder, e.clientX, e.clientY);
  });
  // 폴더 줄에 놓기: 놓을 수 있는 폴더 줄은 끄는 동안 바탕을 칠한다(노트 목록 폴더 나무와 같은 .nx-drop 표시). 지금 그 노트가 든 폴더는 놓을 곳이 아니다.
  const folderKey = row => (row.dataset.nbbFolder === OUTSIDE ? null : row.dataset.nbbFolder);
  const sameFolder = (nid, row) => { const n = notes.get().find(x => x.id === nid); return !n || (folderOf(n) ?? null) === folderKey(row); };
  const markDrop = row => {
    side.querySelectorAll('.nx-drop').forEach(el => { if (el !== row) el.classList.remove('nx-drop'); });
    row?.closest('.ft-row')?.classList.add('nx-drop');
  };
  const dropInto = (nid, row) => { markDrop(null); if (moveToFolder && nid && row && !sameFolder(nid, row)) void moveToFolder(nid, folderKey(row)); };
  const folderDrag = e => !!moveToFolder && [...(e.dataTransfer?.types || [])].includes(FOLDER_DRAG);
  let dragNote = '';
  side.addEventListener('dragstart', e => {
    const n = e.target.closest?.('[data-nbb-note]'), on = !!n?.hasAttribute('data-nbb-on');
    // 손가락으로 이미 잡은 끌기(아래 reorder-drag)가 있으면 브라우저 끌기는 시작하지 않는다(둘이 겹치지 않게).
    if (!n || (on && !moveToFolder) || side.classList.contains('re-active')) { e.preventDefault(); return; }
    // 판 놓기 형식(NOTE_DRAG)은 아직 안 붙은 노트만 싣는다. 폴더 놓기 형식은 언제나.
    if (!on) e.dataTransfer.setData(NOTE_DRAG, n.dataset.nbbNote);
    if (moveToFolder) { e.dataTransfer.setData(FOLDER_DRAG, n.dataset.nbbNote); dragNote = n.dataset.nbbNote; }
    e.dataTransfer.effectAllowed = moveToFolder ? 'copyMove' : 'copy';
    // S69-27 끄는 모습 보이기: 노트 폴더 보기와 같은 반투명 조각(제목 한 줄)이 마우스를 따라온다(공용 drag-ghost.js).
    setDragGhostImage(e.dataTransfer, n.querySelector('.ft-name')?.textContent || '', document, e);
  });
  side.addEventListener('dragend', () => { dragNote = ''; markDrop(null); });
  side.addEventListener('dragover', e => {
    if (!folderDrag(e)) return;
    const row = e.target.closest?.('[data-nbb-folder]');
    if (!row || (dragNote && sameFolder(dragNote, row))) { markDrop(null); return; }
    e.preventDefault(); e.dataTransfer.dropEffect = 'move'; markDrop(row);
  });
  side.addEventListener('dragleave', e => { if (!side.contains(e.relatedTarget)) markDrop(null); });
  side.addEventListener('drop', e => {
    const row = e.target.closest?.('[data-nbb-folder]');
    if (!folderDrag(e) || !row) { markDrop(null); return; }
    e.preventDefault(); const nid = e.dataTransfer.getData(FOLDER_DRAG); dragNote = ''; dropInto(nid, row);
  });
  // 손가락(Fold 펼친 화면 등 넓은 터치 화면): 노트 줄을 꾹 눌러 잡고 폴더 줄에 놓는다(노트 목록 폴더 나무와 같은 공용 꾹 눌러 끌기).
  // 마우스는 위 브라우저 끌기 그대로라 여기서는 잡지 않는다. 짧게 누르기는 위 click(그 카드로·노트 열기).
  if (moveToFolder) {
    let lastPointer = '';
    side.addEventListener('pointerdown', e => { lastPointer = e.pointerType || ''; }, true);
    const rowOf = key => (key ? side.querySelector(`.ft-row[data-reorder-id="${CSS.escape(key)}"] [data-nbb-folder]`) : null);
    mountReorder(side, {listSelector:'[data-nbb-list] .ft-box-body', whole:true, scroller:() => side, ghost:el => el.querySelector('.ft-name')?.textContent || '',
      canDrag:key => lastPointer === 'touch' && key.startsWith('n:'),
      zones:{resolve:(dragKey, overKey) => {
        const row = overKey.startsWith('f:') ? rowOf(overKey) : null;
        return row && !sameFolder(dragKey.slice(2), row) ? {ok:true, canInside:true} : {ok:false};
      }},
      onHover:info => markDrop(info ? rowOf(info.over) : null),
      onDrop:({id, over}) => dropInto(id.slice(2), rowOf(over))});
  }

  // 폰 노트 고르기 창: 폴더 나무 + 검색, 여러 개 골라 [붙이기]. 뒤로가기는 창 닫기(라우터 한 겹).
  function openPicker(trigger) {
    if (!named() || picker) return;
    const dlg = document.createElement('dialog');
    dlg.className = 'nbb-pick'; dlg.setAttribute('aria-label', `${boardName(current)}에 노트 붙이기`);
    dlg.innerHTML = `<div class="nbb-pick-head"><b>${esc(boardName(current))}에 붙이기</b><button type="button" class="nbb-pick-x" data-nbb-pick-close aria-label="닫기">×</button></div><input type="search" class="nbb-pick-find" data-nbb-pick-find placeholder="노트 찾기" aria-label="노트 찾기" autocomplete="off" enterkeyhint="search"><div class="nbb-pick-list" data-nbb-pick-list role="group" aria-label="붙일 노트"></div><div class="nbb-pick-foot"><button type="button" class="nbb-pick-ok" data-nbb-pick-ok disabled>붙이기</button></div>`;
    document.body.append(dlg);
    const state = {picked:new Set(), open:new Set(folders().length ? [] : [OUTSIDE]), q:''};
    const list = dlg.querySelector('[data-nbb-pick-list]'), ok = dlg.querySelector('[data-nbb-pick-ok]');
    const paintPick = () => {
      const q = state.q, m = q ? n => `${n.title || ''}\n${n.raw_text || ''}`.toLowerCase().includes(q) : null;
      const rows = treeRows({folders:shownFolders(folders()), notes:shownNotes(notes.placed(!!m)), folderOf, root:null, isOpen:id => state.open.has(id) && !lockedRow(id), matches:m, subs:notes.subs(shownNotes(notes.get()))});
      // 줄은 잊지 말기 [노트] 창의 노트 고르기(note-pick.js)와 같은 부품(note-tree-row.js).
      list.innerHTML = rows.map(r => {
        if (r.type === 'folder' && lockedRow(r.id)) return lockedFolderRowHtml(r, {lockAttr:'nbb-pl'});
        const on = r.type === 'note' && onBoard(r.note, current), sel = r.type === 'note' && state.picked.has(r.note.id);
        return noteTreeRowHtml(r, {folderAttr:'nbb-pf', noteAttr:'nbb-pn', pressed:on || sel, off:on});
      }).join('') || emptyHtml('맞는 노트 없음');
      ok.disabled = !state.picked.size; ok.textContent = state.picked.size ? `붙이기 ${state.picked.size}` : '붙이기';
    };
    let layer = null;
    const finish = () => { if (!picker) return; picker = null; const l = layer; layer = null; l?.close(); if (dlg.open) dlg.close(); dlg.remove(); trigger?.isConnected && trigger.focus({preventScroll:true}); };
    picker = {close:finish};
    dlg.addEventListener('click', e => {
      if (e.target === dlg) { finish(); return; } // 바깥(어두운 곳) 누르기
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-nbb-pick-close')) finish();
      else if (b.dataset.nbbPf) { const id = b.dataset.nbbPf; if (state.open.has(id)) state.open.delete(id); else state.open.add(id); paintPick(); }
      else if (b.dataset.nbbPn && b.getAttribute('aria-disabled') !== 'true') { const id = b.dataset.nbbPn; if (state.picked.has(id)) state.picked.delete(id); else state.picked.add(id); paintPick(); list.querySelector(`[data-nbb-pn="${CSS.escape(id)}"]`)?.focus({preventScroll:true}); }
      else if (b.hasAttribute('data-nbb-pick-ok')) { const ids = [...state.picked]; finish(); attach(ids, centerPoint()); }
    });
    dlg.addEventListener('input', e => { if (e.target.matches('[data-nbb-pick-find]')) { state.q = e.target.value.trim().toLowerCase(); paintPick(); } });
    dlg.addEventListener('cancel', e => { e.preventDefault(); finish(); });
    // 잠긴 폴더 줄에서 그 자리 PIN으로 풀거나 다시 잠기면 고르기 창도 다시 그린다(창이 닫히면 듣기를 그만둔다).
    const relock = () => { if (picker && dlg.isConnected) paintPick(); else window.removeEventListener('kptu:feature-lock-changed', relock); };
    window.addEventListener('kptu:feature-lock-changed', relock);
    paintPick();
    dlg.showModal();
    layer = window.KPTURouter?.layer?.open('note-board-pick', {close:() => { layer = null; finish(); return true; }}) || null;
  }

  return {
    paint, boardView, attach, attachSized, detach, restore, move, relabel, autosize, isSized, openPicker, loading:() => !loaded,
    current:() => current, isNamed:named, name:boardName,
    bgOf, setBg, bgSwatchesHtml,
    reset() { closeMenu(); picker?.close(); closeDrawer(); openSet = new Set(); boardOpen = new Set(); boxOpen = true; chosen = false; loaded = false; boards = []; bfolders = []; current = null; if (started) void load(); },
  };
}
