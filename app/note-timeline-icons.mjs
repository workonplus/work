// X2-2 노트 기록 아이콘 한 벌(요청 4187번). 그림 문자(이모지)는 PC 글꼴에서 검은 덩어리로 깨지므로(tests/ui-icons.test.mjs) 틀 아이콘은 24칸 선 SVG로 그린다.
// 폴더 기록 설정(timeline_def)의 icon 칸에는 이 이름(drop·sprout·bud·bloom·fruit·leaf·prune·pot·ruler·warn·boot·peak·note·tool·done·chart)을 넣는다.
// 이름이 아니면(사람이 직접 적은 글자) 그 글자를 그대로 보인다. 색은 글자 색을 따른다(문제 칩은 CSS가 경고 색).
const PATHS = Object.freeze({
  drop: '<path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"/>',
  sprout: '<path d="M12 20v-8M12 12c0-3.5-2.5-5.5-6.5-5.5 0 3.5 2.5 5.5 6.5 5.5zM12 14c0-3.5 2.5-5.5 6.5-5.5 0 3.5-2.5 5.5-6.5 5.5z"/>',
  bud: '<path d="M12 3c3.5 2.5 6 5.5 6 8.5 0 3-2.5 5-6 5s-6-2-6-5C6 8.5 8.5 5.5 12 3zM12 16.5V21M12 7.5v5M7 19.5c2.5 0 4-1 5-3 1 2 2.5 3 5 3"/>',
  bloom: '<circle cx="12" cy="12" r="2"/><circle cx="12" cy="6.2" r="2.7"/><circle cx="17.5" cy="10.2" r="2.7"/><circle cx="15.4" cy="16.8" r="2.7"/><circle cx="8.6" cy="16.8" r="2.7"/><circle cx="6.5" cy="10.2" r="2.7"/>',
  fruit: '<path d="M12 8.5c-1.5-1.2-5.5-1.2-6.5 2.8-.9 3.7 1.4 8.2 4.5 8.2 1 0 1.5-.4 2-.4s1 .4 2 .4c3.1 0 5.4-4.5 4.5-8.2-1-4-5-4-6.5-2.8zM12 8.5c0-2 .8-3.6 2.3-4.5"/>',
  leaf: '<path d="M5 19c0-8.5 5-13.5 14-14.5 0 9.5-5 14.5-14 14.5zM5 19l8.5-8.5"/>',
  prune: '<circle cx="7" cy="6.5" r="2.5"/><circle cx="7" cy="17.5" r="2.5"/><path d="M9 8l11 9M9 16L20 7"/>',
  pot: '<path d="M5 10h14l-1.6 9.5H6.6L5 10zM4 7.5h16V10H4zM12 7.5V4"/>',
  ruler: '<path d="M4 16.5L16.5 4 20 7.5 7.5 20zM8 12.5l1.5 1.5M10.5 10l2 2M13 7.5l1.5 1.5"/>',
  warn: '<path d="M12 4l9 15.5H3L12 4zM12 10v4.5M12 17v.5"/>',
  boot: '<path d="M7 4h5v8l6 2.5a2 2 0 0 1 1 1.7V19H5V9"/>',
  peak: '<path d="M3 19l6.5-11 4 6 2-3L21 19z"/>',
  note: '<path d="M6 3.5h9l3 3V20.5H6zM9 10h6M9 13.5h6M9 17h3"/>',
  tool: '<path d="M14.5 5.5a4 4 0 0 0 4.5 5.2l-8.8 8.8a2 2 0 0 1-2.8-2.8l8.8-8.8a4 4 0 0 0-1.7-2.4z"/>',
  done: '<circle cx="12" cy="12" r="8"/><path d="M8.5 12.2l2.4 2.4 4.6-4.9"/>',
  chart: '<path d="M4 20h16M7 16v-4M11 16V8M15 16v-6M19 16V5"/>',
});
export const TIMELINE_ICON_NAMES = Object.freeze(Object.keys(PATHS));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
/** 아이콘 칸 하나(이름이면 SVG, 아니면 그 글자). 읽기 프로그램은 옆 이름표를 읽으므로 그림은 숨긴다. */
export function markIconHtml(icon, cls = 'note-tl-ic') {
  const key = String(icon ?? '');
  return PATHS[key]
    ? `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[key]}</svg>`
    : `<span class="note-tl-ic-text" aria-hidden="true">${esc(key)}</span>`;
}
