// NOTE-노트편집기PC ①(2026-12-06): 편집기 '블록' 아이콘 한 곳. '/' 목록이 쓰고, 위 버튼 줄(③)도 같은 그림을 쓴다(그림을 두 곳에 두지 않는다).
// 선 그림(24칸, 선 굵기 1.7)이고 색은 글자색을 따른다(그림 하나만 굵기를 따로 두면 그 요소에 stroke-width). 제목은 H1~H3 글자.
const NS = 'http://www.w3.org/2000/svg';
const LINE = (...d) => d.map(x => ['path', {d: x}]);
export const BLOCK_ICONS = {
  h1: [['text', {x: '12', y: '17', 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: 'currentColor', stroke: 'none', text: 'H1'}]],
  h2: [['text', {x: '12', y: '17', 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: 'currentColor', stroke: 'none', text: 'H2'}]],
  h3: [['text', {x: '12', y: '17', 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: 'currentColor', stroke: 'none', text: 'H3'}]],
  bullet: [...LINE('M9 7h11M9 12h11M9 17h11'), ['circle', {cx: '4.5', cy: '7', r: '1', fill: 'currentColor'}], ['circle', {cx: '4.5', cy: '12', r: '1', fill: 'currentColor'}], ['circle', {cx: '4.5', cy: '17', r: '1', fill: 'currentColor'}]],
  ordered: [...LINE('M10 7h10M10 12h10M10 17h10'), ['text', {x: '4.5', y: '9', 'text-anchor': 'middle', 'font-size': '7', fill: 'currentColor', stroke: 'none', text: '1'}], ['text', {x: '4.5', y: '14', 'text-anchor': 'middle', 'font-size': '7', fill: 'currentColor', stroke: 'none', text: '2'}], ['text', {x: '4.5', y: '19', 'text-anchor': 'middle', 'font-size': '7', fill: 'currentColor', stroke: 'none', text: '3'}]],
  // V90-IC1(2026-12-08 사용자 결정 "가", 시안 docs/design/approved/editor-list-icons.html): 편집줄 글머리·번호·할 일 단추 그림 = 가로 줄 없이 표시 하나만 크게(18px).
  // 글머리 = 가운데 꽉 찬 원, 번호 = 가운데 굵은 숫자 1(글꼴에 따라 흔들리지 않게 <text> 대신 선), 할 일 = 가운데 둥근 네모 테두리. 위 줄(ed-editor.js wideIcon)만 쓴다.
  // 위 '/' 목록의 bullet·ordered·check(줄 모양 그림 + 옆에 이름 글자)는 그대로다(전수 검사표: PR 본문).
  bulletMark: [['circle', {cx: '12', cy: '12', r: '3.6', fill: 'currentColor', stroke: 'none'}]],
  orderedMark: [['path', {d: 'M9.7 9.6l2.8-2v8.45M9.2 16.05h6.6', 'stroke-width': '2.2'}]],
  checkMark: [['rect', {x: '6', y: '6', width: '12', height: '12', rx: '2.8', 'stroke-width': '2.1'}]],
  check: [...LINE('M4 5h6v6H4zM4 14h6v6H4z', 'M13 8h7M13 17h7', 'M5.2 8l1 1 1.8-2')],
  quote: LINE('M6 6v12', 'M10 8h10M10 12h10M10 16h6'),
  toggle: LINE('M5 6l5 4-5 4', 'M13 8h7M13 13h7M5 19h15'),
  code: LINE('M9 7l-5 5 5 5M15 7l5 5-5 5'),
  rule: LINE('M4 12h16'),
  vrule: LINE('M12 4v16'),
  table: LINE('M4 5h16v14H4zM4 10h16M4 15h16M10 5v14'),
  photo: [['path', {d: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5'}], ['circle', {cx: '9', cy: '9.5', r: '1.3'}]],
  subnote: LINE('M6 3h9l4 4v14H6z', 'M14 3v5h5', 'M9 13h7M9 17h7'),
  calendar: LINE('M4 5h16v15H4zM4 10h16M8 3v4M16 3v4'),
};
export function blockIcon(key, size = 16) {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({viewBox: '0 0 24 24', width: String(size), height: String(size), 'aria-hidden': 'true', focusable: 'false', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'})) svg.setAttribute(k, v);
  svg.classList.add('ed-block-icon');
  for (const [tag, attrs] of BLOCK_ICONS[key] || []) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) k === 'text' ? (el.textContent = v) : el.setAttribute(k, v);
    svg.append(el);
  }
  return svg;
}
