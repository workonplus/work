// 글 커서 옆에 뜨는 작은 목록('/' 목록 ed-blocks.js · '[[' 노트 연결 목록 ed-note-link.js)의 자리 계산 한 곳.
// 커서 바로 아래, 모자라면 위. 어느 쪽이든 상자 전체가 보이는 범위(visibleRoom — 하단바·자판 위) 안에 든다: 커서 줄 자체가 자판에 가려 있어도
// (자판이 화면 위를 덮기만 하는 폰, 요청 4981) 목록은 자판 위 끝에 붙는다. 저장 없음.
import {visibleRoom} from './anchored-popup.js';

// 순수 계산: caret {top, bottom}, room {top, bottom}, height = 상자 본디 높이 → {top, max}.
export function caretSpot(caret, room, height, gap = 4) {
  const all = Math.max(0, room.bottom - room.top), below = room.bottom - caret.bottom - gap, above = caret.top - gap - room.top;
  const under = height <= below || below >= above;
  const max = Math.min(all, Math.max(100, under ? below : above)), h = Math.min(height, max);
  const want = under ? caret.bottom + gap : caret.top - gap - h;
  return {top: Math.max(room.top, Math.min(want, room.bottom - h)), max};
}
export function placeAtCaret(box, caret) {
  box.style.left = '0px'; box.style.top = '0px'; box.style.maxHeight = '';
  const m = box.getBoundingClientRect(), at = caretSpot(caret, visibleRoom(8), m.height);
  const left = Math.round(Math.max(8, Math.min(caret.left, innerWidth - 8 - m.width))), top = Math.round(at.top);
  box.style.maxHeight = `${Math.floor(at.max)}px`; box.style.left = `${left}px`; box.style.top = `${top}px`;
  // 바깥 칸에 transform이 있으면 fixed 기준이 달라진다: 실제로 그려진 자리로 맞춘다.
  const drawn = box.getBoundingClientRect();
  if (Math.abs(drawn.top - top) > 1) box.style.top = `${Math.round(top - (drawn.top - top))}px`;
  if (Math.abs(drawn.left - left) > 1) box.style.left = `${Math.round(left - (drawn.left - left))}px`;
}
// 화면이 구르거나 자판이 열리고 닫히면(보이는 화면이 바뀌면) fn(event). 돌려주는 함수로 그만둔다.
export function followView(fn) {
  const vv = window.visualViewport;
  window.addEventListener('scroll', fn, true); window.addEventListener('resize', fn);
  vv?.addEventListener('resize', fn); vv?.addEventListener('scroll', fn);
  return () => {
    window.removeEventListener('scroll', fn, true); window.removeEventListener('resize', fn);
    vv?.removeEventListener('resize', fn); vv?.removeEventListener('scroll', fn);
  };
}
