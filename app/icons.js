// V88-RD1 원문 막대 단추 통일(사용자 12/7 "복사는 아이콘화, 네 버튼 디자인 통일" → A안: 선 없는 같은 크기 아이콘 단추).
// 막대 아이콘 단추의 그림과 단추 HTML을 한 곳에서 만든다. 모양(32px·선 없음·누를 때만 연한 바탕·누르는 범위 44px)은 ui-standard.css `.ds-doc-icon` 한 곳이 정한다.
// 쓰는 곳: 읽을 거리 글 보기 원문 막대(now-detail.js)·저장한 글 글 보기 머리(reading.js)·글자 크기 [−][+](text-size.js)·본문 폭 [↔](reading-width.js). 화면 CSS는 자리만.
// 그림은 16px 선 아이콘, 획 1.4·둥근 끝(select-bar-model.mjs 고르기 막대와 같은 한 벌). 새 그림은 여기에만 더한다.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

export const DOC_ICON = Object.freeze({
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5a1 1 0 0 0-1-1H3.5a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5"/>',
  translate: '<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c-2 1.7-2.8 3.7-2.8 6S6 12.3 8 14c2-1.7 2.8-3.7 2.8-6S10 3.7 8 2z"/>',
  minus: '<path d="M4 8h8"/>',
  plus: '<path d="M4 8h8M8 4v8"/>',
  width: '<path d="M2 8h12M5 5L2 8l3 3M11 5l3 3-3 3"/>', // READ-본문폭 [↔]
  full: '<path d="M9.5 2.5h4v4M13.5 2.5L9 7M6.5 13.5h-4v-4M2.5 13.5L7 9"/>', // NFS1 노트 [전체 화면] ⤢
  unfull: '<path d="M13.5 6.5h-4v-4M9.5 6.5L14 2M2.5 9.5h4v4M6.5 9.5L2 14"/>', // NFS1 [두 칸으로] ⤡
  memo: '<path d="M3.5 2.5h9A1.5 1.5 0 0 1 14 4v5.5a1.5 1.5 0 0 1-1.5 1.5H8l-3 2.7V11H3.5A1.5 1.5 0 0 1 2 9.5V4a1.5 1.5 0 0 1 1.5-1.5z"/>', // NMR1 노트 [메모] 말풍선
  more: '<circle cx="3.4" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="12.6" cy="8" r="1" fill="currentColor" stroke="none"/>',
});

export function docIconSvg(key) {
  return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${DOC_ICON[key] || ''}</svg>`;
}

// 아이콘 단추 한 개. icon = DOC_ICON 열쇠, label = 읽기 이름(마우스를 올리면 보이는 글도 같음),
// 'more'는 PC 우클릭 공용 처리(context-menu.js)가 ⋯로 알아보게 data-ctx-more를 단다.
// cls = 화면 자리 클래스(모양 아님), attrs = 화면이 쓰던 data-*·aria-* 등(그대로 붙인다, 이미 안전한 글자).
export function docIconBtn({icon, label, cls = '', attrs = ''} = {}) {
  return `<button type="button" class="ds-doc-icon${cls ? ' ' + esc(cls) : ''}"${icon === 'more' ? ' data-ctx-more' : ''}${attrs ? ' ' + attrs : ''} aria-label="${esc(label)}" title="${esc(label)}">${docIconSvg(icon)}</button>`;
}
