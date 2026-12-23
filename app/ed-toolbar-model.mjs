// NOTE-노트편집기PC ③(2026-12-06, 문서 docs/design/approved/note-editor-pc.md 3절 A안): 편집기 맨 위 단추 줄(넓은 화면)의 구성표 한 곳.
// 어떤 단추가 어느 묶음에 서는지·줄이 모자랄 때 어떤 순서로 ⋯ 안으로 들어가는지·⋯ 안 목록·단축키 표가 모두 여기 있다.
// 노트 편집기뿐 아니라 같은 편집기(createDocEditor)를 쓰는 곳(하루기록 등)이 그대로 쓰므로 노트 전용 낱말을 두지 않는다. 문서 모양은 여기서 안 바꾼다.
import {nextIndex} from './ed-format-model.mjs';

export {nextIndex};

// 글자 서식(굵게·기울임·밑줄·취소선·글자색·형광펜·서식 삭제)은 위 줄에서 빠지고 서식 창(ed-format-pop.js)이 맡는다.
export const WIDE_TEXT_FORMAT = ['strong', 'em', 'underline', 'strike', 'color', 'highlight', 'clear'];

// 줄 위 묶음(왼쪽부터). 묶음 사이에 얇은 세로선. 'gMore'(⋯)는 따로 오른쪽 끝에 선다.
export const WIDE_ROW = [
  ['style'],
  ['bullet', 'ordered', 'check', 'align'],
  ['table', 'photo', 'file', 'link', 'scan', 'gSym'],
  ['blocks', 'undo', 'redo'],
];
// 기호 단추 하나 안에 들어가는 것(묶음 목록 안, 줄이 모자라면 ⋯ 안으로 같이 간다).
export const WIDE_SYMBOLS = ['symDot', 'symNote', 'symArrow', 'symCircled', 'symBracket'];
// ⋯ 안(위에서 아래로). 줄이 모자라 밀려난 단추는 이 목록 맨 앞에 원래 순서대로 들어간다.
export const WIDE_MORE = ['noteLink', 'subnote', 'calendar', 'indent', 'outdent', 'quote', 'rule', 'vrule', 'nowStamp', 'plainPaste', 'form', 'gtask'];
// 줄이 모자랄 때 밀려나는 차례(뒤에서부터). 글 단계 단추와 ⋯는 늘 줄에 남는다.
const FIXED = new Set(['style']);

// 마우스를 올리면 뜨는 이름(단축키가 있으면 단축키 표에서 덧붙인다). 줄 단추가 아이콘뿐이라 이름이 말풍선이 된다.
// 사진·파일·링크·문서 스캔·블록 모드는 이미 자기 이름('사진 넣기' 등)을 말풍선으로 갖고 있어 여기서 덮지 않는다.
export const WIDE_TIPS = {
  bullet: '글머리 목록', ordered: '번호 목록', check: '할 일', align: '정렬', table: '표', gSym: '기호', gMore: '더 보기',
  undo: '되돌리기', redo: '다시하기',
};

// 단축키 표: [이름, 키]. 말풍선과 ⋯ 안 '단축키' 목록이 같이 쓴다.
export const SHORTCUT_LIST = [
  ['굵게', 'Ctrl+B'], ['기울임', 'Ctrl+I'], ['밑줄', 'Ctrl+U'], ['취소선', 'Ctrl+Shift+S'], ['형광펜', 'Ctrl+Shift+H'],
  ['서식 창 들어가기', 'Ctrl+/'], ['위 단추 줄 들어가기', 'Alt+F10'], ['링크', 'Ctrl+K'], ['서식 삭제', 'Ctrl+\\'],
  ['제목 1~3', 'Ctrl+Alt+1~3'], ['들여쓰기', 'Tab'], ['내어쓰기', 'Shift+Tab'],
  ['되돌리기', 'Ctrl+Z'], ['다시하기', 'Ctrl+Y'], ['서식 없이 붙여넣기', 'Ctrl+Shift+V'],
];
export const shortcutOf = name => SHORTCUT_LIST.find(([n]) => n === name)?.[1] || null;
export const tipFor = (key, shortcut = null) => {
  const name = WIDE_TIPS[key];
  return name ? (shortcut ? `${name} (${shortcut})` : name) : null;
};

// 줄 구성. has(key): 이 편집기에 그 단추가 있는가(사진·파일·블록처럼 여는 쪽이 정하는 것). evicted: 줄이 모자라 뒤에서부터 ⋯로 보낸 개수.
// 돌려주는 것: segments(줄 위 묶음, 비는 묶음은 뺌) · more(⋯ 안 순서) · symbols(기호 단추 안 순서).
export function wideLayout(has, evicted = 0) {
  const kept = WIDE_ROW.map(g => g.filter(k => has(k)));
  const flat = kept.flat();
  const movable = flat.filter(k => !FIXED.has(k));
  const out = new Set(evicted > 0 ? movable.slice(Math.max(0, movable.length - evicted)) : []);
  const segments = kept.map(g => g.filter(k => !out.has(k))).filter(g => g.length);
  const more = [...flat.filter(k => out.has(k)), ...WIDE_MORE.filter(k => has(k))];
  return {segments, more, symbols: WIDE_SYMBOLS.filter(k => has(k)), maxEvict: movable.length};
}
