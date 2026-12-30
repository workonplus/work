// 업무 자료 빈 자리 우클릭(PC, 폴더 보기) — library-upload.js에서 떼어 낸 덩어리(big-files.md, 동작 같음). 메뉴 항목·실행은 library-upload.js luScreenMenuHtml·luScreenAct 한 곳 그대로이고,
// 여기는 '누른 자리가 빈 자리인가, 어느 폴더의 빈 자리인가'만 정한다. 상태는 모두 부르는 쪽 함수로 받는다(이 파일은 library-upload.js를 부르지 않는다).
// 노트를 읽는 칸(data-ctx-read, context-menu.js)은 빈 자리가 아니다: 글 위는 공용 우클릭에 맡기고, 그 칸의 남는 바탕(글 아래·칸 가장자리)은 같은 글 메뉴를 부른다.
import {OUTSIDE_KEY as OUT_KEY} from './library-tree.js';
import {mouseOnly} from './input-kind.mjs';
import {isBarMenuEvent} from './select-bar.js';

const READ = '[data-ctx-read]';
const plain = e => !(e.defaultPrevented || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.pointerType === 'touch');
const textPicked = () => { const sel = window.getSelection?.(); return !!sel && !sel.isCollapsed && !!sel.toString().trim(); };
// S70-09: 위치 줄(#libraryPath)의 빈 곳·지금 폴더 이름도 지금 자리 빈 자리 메뉴(위치 줄 단추 ‹·위 단계는 단추라 브라우저 메뉴 그대로).
const SKIP = 'input,textarea,select,[contenteditable],a[href],.lu-row,summary,.lu-node,#librarySelectBar,#libraryFolderStatusLine,' + READ;
// 화면 칸 밖 바탕: 옆 메뉴·위 막대·창·카드·단추·입력칸은 그대로(공용 우클릭·브라우저 메뉴).
const PAGE_BLANK = '.shell,main,#appView,body';

// on(): 폴더 보기이고 쓸 수 있는가. here(): 지금 화면이 업무 자료인가. fine(): 마우스 기기. wide(): PC 폭. two(): 두 칸인가. folderAt(칸)·inFolder(): 그 자리의 폴더.
// hasFolder(id), openFolder(단추, x, y) = 그 폴더 ⋯ 메뉴, openArea(칸, x, y, 폴더) = 빈 자리 메뉴.
export function createBlankContext({on, here, wide, fine, two, folderAt, inFolder, hasFolder, openFolder, openArea}) {
  // 빈 자리로 보인 칸이 노트를 읽는 칸이면 그 글의 메뉴를 연다(칸 안 글과 같은 메뉴).
  function readBeside(pane, e) {
    const read = pane?.querySelector(READ);
    if (!read) return false;
    const r = read.getBoundingClientRect();
    if (e.clientX < r.left - 24 || e.clientX > r.right + 24) return false; // 왼쪽 폴더 나무 아래는 그대로 빈 자리
    return !!window.KPTUContextMenu?.openRead?.(read, e.clientX, e.clientY);
  }
  function onCard(e) {
    if (!plain(e) || !wide() || !(fine() || mouseOnly() || isBarMenuEvent(e))) return; // PCM3: 막대 [메뉴]가 보낸 우클릭은 손가락 기기에서도 그 폴더 메뉴
    if (!on()) return;
    const t = e.target; if (!(t instanceof Element) || textPicked()) return;
    const navRow = t.closest('#libraryFolderNav .ft-row, #documentList [data-lu-pane-i] .ft-row'), navBtn = navRow?.querySelector('[data-lu-nav]');
    const id = navBtn?.dataset.luNav || '';
    if (navBtn && id && id !== OUT_KEY) { if (!hasFolder(id)) return; e.preventDefault(); openFolder(navBtn, e.clientX, e.clientY); return; }
    if (!navRow && (t.closest(SKIP) || t.closest('button'))) return;
    e.preventDefault();
    // LIB-두칸보기: 두 칸이면 [새 폴더]는 누른 칸의 지금 폴더 안.
    const pane = t.closest('[data-lu-pane-i]'), nav = t.closest('#libraryFolderNav'), card = t.closest('#libraryListCard');
    if (!nav && readBeside(two() ? pane : card, e)) return;
    openArea(pane || nav || t.closest('#documentList') || card, e.clientX, e.clientY, two() ? folderAt(t) : inFolder());
  }
  // S70-09 LIB-PC우클릭: 목록 상자 밖 자료실 화면 빈 곳(목록 상자 아래 남는 자리·상자 사이 틈)도 같은 빈 자리 메뉴. 전에는 상자 안에서만 받아
  // 목록이 짧으면 그 아래 넓은 빈 곳에서 크롬 메뉴가 떴다. 자료실 화면 폭 안·화면 위쪽 끝 아래의 바탕(화면 칸 자신·그 바깥 틀)만 받는다.
  // 두 칸이면 누른 가로 자리의 칸(그 칸의 지금 폴더).
  function onPage(e) {
    if (!plain(e) || !wide() || !fine() || !here() || !on()) return;
    const t = e.target, view = document.querySelector('#libraryView'), card = document.querySelector('#libraryListCard');
    if (!(t instanceof Element) || !view || !card || !view.checkVisibility?.()) return;
    if (!(t === view || (!view.contains(t) && t.matches(PAGE_BLANK)))) return;
    const r = view.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top) return;
    if (textPicked()) return;
    e.preventDefault();
    const pane = two() ? [...card.querySelectorAll('[data-lu-pane-i]')].find(p => { const b = p.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right; }) : null;
    if (readBeside(two() ? pane : card, e)) return;
    openArea(pane || card, e.clientX, e.clientY, two() ? folderAt(pane || card) : inFolder());
  }
  return {onCard, onPage};
}
