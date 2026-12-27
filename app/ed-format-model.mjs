// NOTE-노트편집기PC ②(2026-12-01 사용자 승인 "A 좋음", 문서 docs/design/approved/note-editor-pc.md 2절): 서식 창(글자를 선택하면 그 위에 뜨는 한 줄)의
// 단추 표와 색 목록을 한 곳에 둔다. 색 목록은 여기서만 바꾸면 된다(읽기 화면 형광펜과 같은 8색으로 늘릴 때 이 표만 늘린다).
import {HIGHLIGHTS, TEXT_COLORS} from './ed-schema.mjs';

// 형광펜 = 노랑·초록·파랑·분홍 4색 + 없음(2026-12-01 CC 추천값 확정). 키는 ed-schema.mjs HIGHLIGHTS의 것(옛 글 호환).
export const HIGHLIGHT_PICK = ['yellow', 'green', 'blue', 'pink'];
export const COLOR_PICK = TEXT_COLORS.map(([v]) => v);
export const highlightChoices = () => HIGHLIGHT_PICK.map(k => HIGHLIGHTS.find(([v]) => v === k)).filter(Boolean);
export const colorChoices = () => TEXT_COLORS.slice();

// [key, 보이는 글자, 이름(말풍선·읽어 주는 이름), 단축키, 묶음]. 묶음 사이에 세로선. 코드(인라인)는 코드 표시가 문서 모양에 없어 이번에는 없다(PR 본문 남은 일).
export const FORMAT_BUTTONS = [
  ['strong', 'B', '굵게', 'Ctrl+B', 'mark'], ['em', 'I', '기울임', 'Ctrl+I', 'mark'], ['underline', 'U', '밑줄', 'Ctrl+U', 'mark'], ['strike', 'S', '취소선', 'Ctrl+Shift+S', 'mark'],
  ['highlight', '형광펜', '형광펜', 'Ctrl+Shift+H', 'paint'], ['color', '글자색', '글자색', null, 'paint'],
  ['link', '링크', '링크', 'Ctrl+K', 'more'], ['clear', '서식 삭제', '서식 삭제', 'Ctrl+\\', 'more'],
];
// 손가락 기기(폰·펼친 폴드)의 서식 줄 맨 끝에 하나 더: [인용]. PC는 고른 글 아래 작은 [인용] 메뉴가 따로 있다(ed-editor.js qmenu).
export const QUOTE_BUTTON = ['quote', '인용', '선택한 글 인용', null, 'quote'];
export const FORMAT_SHORTCUTS = {strike: 'Mod-Shift-s', highlight: 'Mod-Shift-h', enter: 'Mod-/'};

// 방향키로 단추 사이를 옮길 때 다음 자리(처음·끝에서 돌아 감).
export function nextIndex(index, count, key) {
  if (count <= 0) return 0;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return index;
}
// 단축키 글자(Ctrl+B 등)를 말풍선 글자로.
export const tipText = (name, shortcut) => (shortcut ? `${name} (${shortcut})` : name);
