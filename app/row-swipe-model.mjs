// UI-목록밀기(2026-10-30 사용자 요청 "이런 목록은 스와이프해서 삭제 가능했으면"): 폰 목록 줄 밀기의 셈만 모은 곳(화면 없음, 단위 시험 대상).
// 텔레그램 소식 줄 밀기(tg-day-model.mjs)와 같은 손동작 기준을 쓴다: 가로로 12px 넘게, 세로의 1.5배를 넘게 민 뒤에만 밀기로 보고,
// 화면 왼쪽 가장자리 24px 안에서 시작한 밀기는 무시한다(뒤로가기 손동작과 겹침 방지. 오른쪽 끝은 막지 않음 — S68-53). 버튼 한 칸은 44px(ROW-밀기칸작게).
// UI-줄밀기 Raindrop식(S68-26, 사용자 11/22 21:31):
// - 왼쪽으로 밀기(end) = 오른쪽 끝에 단추 여러 칸(최대 3). 왼쪽부터 덜 위험한 것 → 맨 오른쪽 위험한 것(삭제). 칸은 줄 높이만큼 꽉 찬다.
// - 오른쪽으로 밀기(start) = [선택] 칸이 열리고 멈춘다. 그 칸을 눌러야 그 줄이 골라지며 '여러 개 고르기'가 시작된다(READ-밀기선택분리, 2026-12-05).
// - 밀고 떼면(첫 칸 폭의 절반 이상) 칸만 보이고 멈춘다. 얼마나 멀리 밀든(끝까지 밀어도) 어떤 칸도 바로 실행하지 않는다 — 일은 펼쳐진 칸을 눌렀을 때만.
//   UI-스와이프메뉴만(S70-60, 사용자 11/26 07:29):
//   전의 '끝까지 쭉 밀면 맨 끝 칸 바로 실행(full swipe, 삭제 칸만 예외)'을 없앴다. 칸이 여러 개라 끝까지 밀기 실행은 오작동이 잦았다.
// ROW-밀기칸작게(2026-11-29 사용자 "밀기 메뉴 A안"): 칸 하나는 44px(그림만). 손을 떼서 열지·닫을지·고를지 가르는 거리(반 칸 32px)는
// 칸 폭과 따로 그대로 둔다 — 밀기 동작(UI-줄밀기Raindrop·S70-60)은 바꾸지 않는다.
export const SWIPE_BTN = 44;
export const SWIPE_HALF = 32;
export const SWIPE_START = 12;
export const SWIPE_EDGE = 24;
export const SWIPE_END_MAX = 3;
// HOME-읽을거리평가(사용자 2026-11-28 07:04 "읽을 거리 왼쪽 스와이프 할 땐 엄지척 엄지다운 버튼 추가"): 평가 칸 하나(위 👍·아래 👎 두 단추를 한 칸에 포갬)는
// 세 칸 [주 동작][수정][숨기기·삭제]와 따로 맨 왼쪽에 하나까지 더 둔다 — 그래서 한 줄 칸은 많아야 넷.
export const SWIPE_CELLS_MAX = SWIPE_END_MAX + 1;

// 'wait'(아직 모름) | 'scroll'(세로, 밀기 아님) | 'swipe'(가로가 세로의 1.5배를 넘고 12px 이상)
export function swipeIntent(dx, dy) {
  const ax = Math.abs(Number(dx) || 0), ay = Math.abs(Number(dy) || 0);
  if (Math.max(ax, ay) < SWIPE_START) return 'wait';
  return ax >= SWIPE_START && ax > ay * 1.5 ? 'swipe' : 'scroll';
}
// 화면 왼쪽 가장자리에서 시작했는가(그러면 밀기를 보지 않는다 — 브라우저 뒤로가기·폴더 한 단계 위(edge-back-swipe.js) 손동작 몫).
// S68-53(사용자 11/23 14:49): 오른쪽 가장자리는 막지 않는다. 오른쪽에서 왼쪽으로 미는 손가락은
// 거의 늘 화면 오른쪽 끝(⋯ 단추 자리)에서 시작하는데, 전에는 오른쪽 끝 24px도 막아서 줄이 움직이지 않고 그 밀기를 보기 탭 넘김이 가져갔다
// (390 폭에서는 ⋯ 단추 오른쪽 절반이 막힌 띠 안). 폰 시스템 뒤로가기 손동작(제스처 내비게이션)은 운영체제가 먼저 가져가므로 웹이 막을 필요가 없다.
// 두 번째 값(화면 폭)은 옛 부르는 곳과 맞추려고 받기만 한다.
export const swipeEdge = x => !(Number(x) >= SWIPE_EDGE);
// 삭제 칸인가(맨 오른쪽에 둔다).
export const isDanger = a => !!a && (a.key === 'delete' || a.tone === 'danger');
// 두 단추를 한 칸에 포갠 칸인가({key, pair:[{key,label,…},{key,label,…}]}).
export const isPair = a => !!a && !!a.key && Array.isArray(a.pair) && a.pair.length === 2 && a.pair.every(p => p && p.key);
// 그 목록이 준 end 칸들 → 실제로 그릴 칸(최대 3 + 평가 칸 하나, 빈 것 빼기, 위험한 것은 맨 오른쪽으로). 하나만 준 옛 모양({…})도 받는다.
export function endCells(end) {
  const given = (Array.isArray(end) ? end : end ? [end] : []).filter(a => a && a.key);
  const pair = given.filter(isPair).slice(0, 1), list = given.filter(a => !isPair(a));
  const safe = list.filter(a => !isDanger(a)), danger = list.filter(isDanger);
  const out = [...safe, ...danger];
  // 3칸이 넘으면 위험한 칸(삭제)은 남기고 덜 중요한 뒤쪽 칸부터 뺀다.
  while (out.length > SWIPE_END_MAX) out.splice(out.length - 1 - (danger.length ? 1 : 0), 1);
  return [...pair, ...out]; // 평가 칸(있으면)은 맨 왼쪽 — 가장 덜 위험한 일
}
// 줄에서 쓸 칸 수. has.start/has.end는 칸 수(옛 true/false도 받음: true = 1칸).
const count = v => (v === true ? 1 : Math.max(0, Math.min(SWIPE_CELLS_MAX, Number(v) || 0)));
// UI-오른쪽밀기고르기(S70-64, 2026-11-26 07:44 사용자 "오른쪽으로 밀면 선택이 되는데 이거는 복수선택 용이야"):
// 오른쪽 밀기는 고르기 하나뿐이다. start 칸이 [선택](key 'select') — 32px 넘게 밀고 떼면 칸이 열리고, 그 칸을 눌러야 그 줄이 골라진다(READ-밀기선택분리).
export const PICK_KEY = 'select';
export function sides(acts) {
  const ends = endCells(acts?.end);
  return {start: acts?.start ? 1 : 0, end: ends.length};
}
// 줄이 따라가는 자리. 칸이 없는 쪽으로는 움직이지 않는다. 줄 폭보다 더 가지 않는다.
export function rowOffset(dx, open = 0, has = {start:true, end:true}, rowWidth = 360) {
  const x = (Number(open) || 0) + (Number(dx) || 0), max = Math.max(SWIPE_BTN, Number(rowWidth) || 0);
  return Math.max(count(has.end) ? -max : 0, Math.min(count(has.start) ? max : 0, x)) + 0;
}
// 손을 뗀 자리 → {side:'start'|'end'|''}: 그쪽 칸을 열어 둘지(''이면 닫음). 바로 실행은 없다(S70-60) — 칸은 누를 때만 실행된다.
// from: 손을 대기 전 줄 자리(열려 있던 줄이면 그 칸 폭만큼). 열린 줄을 닫는 쪽으로 32px(SWIPE_HALF) 넘게 밀면 닫는다(S68-50) —
// 전에는 칸 3개(192px)가 열린 줄을 닫으려면 160px 넘게 되밀어야 해서, 짧게 밀면 다시 열린 채로 남았다.
export function rowSettle(offset, has = {start:true, end:true}, rowWidth = 360, from = 0) {
  const x = Number(offset) || 0, s = count(has.start), e = count(has.end), was = Number(from) || 0, half = SWIPE_HALF;
  // READ-밀기선택분리(2026-12-05 사용자 "스와이프하면 저 아이콘은 보이지도 않고 바로 선택됨"): 오른쪽 밀기도 왼쪽처럼 칸만 연다(바로 고르지 않음, S70-64 W3 되돌림).
  // 고르기는 열린 [선택] 칸을 눌렀을 때만 시작한다.
  if (was < 0 && x >= was + half && x < half) return {side:''};
  if (was > 0 && x <= was - half && x > -half) return {side:''};
  if (s && x >= half) return {side:'start'};
  if (e && x <= -half) return {side:'end'};
  return {side:''};
}
// 멈춘 자리: 그쪽 칸 수만큼.
export const openOffset = (side, cells = 1) => side === 'start' ? SWIPE_BTN : side === 'end' ? -SWIPE_BTN * Math.max(1, count(cells)) : 0;
// 밀고 있는 동안 칸 하나의 너비: 칸이 다 보이기 전에는 44px, 더 밀면 드러난 폭을 칸 수로 나눠 함께 넓어진다.
export const cellWidth = (offset, cells = 1) => Math.max(SWIPE_BTN, Math.round(Math.abs(Number(offset) || 0) / Math.max(1, count(cells) || 1)));
// 고르기 줄 글자: 'n개 선택됨'(노트 선택 줄과 같은 말).
export const pickedLabel = n => `${Math.max(0, Number(n) || 0)}개 선택됨`;
