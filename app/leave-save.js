// WEEKLY-줄눌러고치기(이슈 3818): 줄을 눌러 그 자리에서 고치는 상자는 '바깥을 누르면 저장'이다. 그 한 가지 동작을 이 부품 하나가 맡는다
// (조직 줄 record-window-view.js · 5. 주요 일정 줄 journal-hwpx.js · 손으로 더한 줄 weekly-hand-lines.js — 화면마다 따로 만들지 않음).
// - 상자 밖을 누르면(마우스 클릭·폰 터치 탭) 또는 키보드로 초점이 상자 밖으로 가면(Tab) onLeave 를 부른다. 상자 안·ignore 안(작은 메뉴·알림)은 아니다.
//   저장할지 묻는 작은 물음창(.kptu-ask)도 아니다 — [저장하지 않고 닫기]를 눌렀는데 저장되지 않게(이슈 4877번).
// - 칸이 다시 그려지며 초점이 사라지는 것(focusout)은 '나감'으로 보지 않는다 — 누름·초점 이동만 본다(다시 그리기 때문에 쓰던 글이 저장되지 않게).
// - 누르는 동안 생기는 초점 이동은 보지 않고 클릭 하나로만 정한다(누르는 순간 저장·다시 그려 누른 단추가 사라지는 일 없음).
// 저장은 부르는 화면의 기존 길(서버 저장)이고, 이 부품은 브라우저 저장소에 아무것도 두지 않는다. 글은 로그에 쓰지 않는다.
const watchers = new Map();
let bound = false, pointer = false;

function check(target) {
  if (!(target instanceof Element) || !target.isConnected) return;
  for (const w of [...watchers.values()]) {
    const box = w.box();
    if (!box || box.contains(target) || target.closest(w.ignore)) continue;
    w.onLeave();
  }
}
function bind() {
  if (bound || typeof document === 'undefined') return;
  bound = true;
  document.addEventListener('pointerdown', () => { pointer = true; }, true);
  document.addEventListener('pointerup', () => { setTimeout(() => { pointer = false; }, 0); }, true);
  document.addEventListener('pointercancel', () => { pointer = false; }, true);
  document.addEventListener('click', e => check(e.target), true);
  document.addEventListener('focusin', e => { if (!pointer) check(e.target); }, true);
}
// key: 같은 상자를 다시 등록하면 앞 것을 바꾼다. box(): 지금 고치는 상자 마디(없으면 null — 고치는 중이 아님, 그때마다 새로 찾는다).
export function watchLeave(key, {box, onLeave, ignore = '.row-more, .small-notice, #kptuNotice, .kptu-ask'}) {
  bind();
  watchers.set(key, {box, onLeave, ignore});
  return () => watchers.delete(key);
}
