// HABITCHIP A안(요청 #4484, 시안 docs/design/approved/habit-chip.md): 홈 습관 줄 칩 앞 작은 아이콘 한 벌. 칩 그림은 여기에만 둔다.
// 종류는 기록 방식(shape)과 이름·숫자 단위에서 정한다(새 저장 칸 없음). 24칸 선 아이콘, 색은 CSS(journal.css .hrp-chip)가 종류별로 정한다.
const PATHS = Object.freeze({
  run: '<circle cx="14" cy="4.5" r="1.6"/><path d="M4 21l4.5-5.5 3.5 2.5 2-6-3.5-2.5-3 3.5-3.5-1M12 10l3.5-1 3 3.5 3 .5"/>',
  walk: '<circle cx="13" cy="4.5" r="1.6"/><path d="M12 8.5l-2 5 3 2.5 1 5M12 8.5l3 3 3 .5M10 13.5l-2.5 6"/>',
  str: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>',
  drink: '<path d="M6.5 4h11l-1.2 16H7.7L6.5 4zM7.2 10h9.6"/>',
  meal: '<path d="M7 3v7M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 10.5V21M17.5 21V3c-2.2 1.6-3 4.5-3 8h3"/>',
  check: '<circle cx="12" cy="12" r="8"/><path d="M8.5 12.2l2.4 2.4 4.6-4.9"/>',
});
export function habitIconKey(t) {
  const shape = t?.shape, name = String(t?.name || '');
  if (shape === 'sets') return 'str';
  if (shape === 'drink') return 'drink';
  if (shape === 'meal') return 'meal';
  if (shape === 'distance') return /걷|산책|걸음/.test(name) ? 'walk' : 'run';
  if (shape === 'steps') return 'walk';
  if (t?.fields && t.fields.number_unit === '보') return 'walk';
  return 'check';
}
export function habitIconSvg(key) {
  return `<svg class="hrp-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[key] || PATHS.check}</svg>`;
}
