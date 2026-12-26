// 생활 › 옷장의 코디 그림 크게 보기(설계 docs/design/wardrobe-outfit.md 2-2절): 오늘 코디·저장한 코디·[스타일] 크게 보기의 그림이 같이 쓴다. 그림이 그려진 뒤에 받는다(첫 화면 용량에 들지 않음).
// - 손짓은 사진 크게 보기와 같은 공용 부품(photo-zoom-gesture.js): 두 손가락 벌리기·오므리기, 커진 채 한 손가락(마우스 끌기)으로 옮기기, 두 번 톡(더블클릭) = 확대 ↔ 원래. 휠은 Ctrl과 함께일 때만.
// - 틀(area — 누르는 단추·board)이 넘치는 것을 자르고 그림 칸(.lo-flat)만 커진다. 크기는 화면 메모리에만 있다.
// - 확대에 쓴 손짓은 그 손가락을 다 뗄 때까지 여기 몫이다: 벌 넘기기·탭 밀기·화면 굴리기·아래로 당기기·판 닫기가 함께 움직이지 않는다. 커지지 않은 한 손가락은 그대로 지나간다.
// 공용 부품에 주는 값: size(그림 칸) → {nw, nh}(img 하나로 크기를 알 수 없는 그림이라 칸 크기로), taken(event) = 다른 손짓 몫인가(벌리기·옮기기는 안 하고 두 번 톡만 센다),
// ctrlWheel = 휠은 Ctrl과 함께일 때만. 틀 자체가 단추여도 막지 않는다. 톡 사이 시간은 손가락이 닿은 시각(event.timeStamp)으로 잰다 — 처리한 시각으로 재면 화면이 바쁠 때 두 번 톡을 놓친다.
import {attachPhotoZoom} from './photo-zoom-gesture.js';

const REST_MS = 200; // 손짓이 멎은 뒤에 원본을 받는다
// {taken(event) = 다른 손짓(고른 옷 옮기기·돌리기) 몫인가, started(틀) = 확대가 시작됨, ended() = 원래 크기로 돌아옴, sharp(그림 칸, 켬) = 원본 그림으로}
export function createPicZoom({taken = () => false, started = () => {}, ended = () => {}, sharp = () => {}}) {
  const bound = new WeakMap(); let now = null; // 지금 크게 본 틀(하나뿐)
  // 폴드를 접고 펴면 새 크기에 맞추고, 화면에서 사라지면 원래 크기로.
  const sizes = new ResizeObserver(list => { for (const {target} of list) if (target === now) { if (target.offsetWidth) bound.get(target).reclamp(); else reset(); } });
  function reset(keep = null) { if (now && now !== keep) bound.get(now).reset(); }
  function attach(area) {
    if (bound.has(area)) return;
    let el = null, mine = false, timer = 0, down = false; const pic = () => area.querySelector('.lo-flat'); // el = 커진 그림 칸, mine = 이 손짓은 확대 몫, down = 손가락이 닿아 있음
    // 그림을 바꿔 끼우면 손가락 아래 요소가 사라져 손짓이 끊긴다 — 손을 다 뗀 뒤에.
    const soon = () => { clearTimeout(timer); timer = setTimeout(() => { if (el && !down) sharp(el, true); }, REST_MS); };
    const zoom = attachPhotoZoom(area, {photo: pic, can: () => !!pic()?.firstElementChild, size: f => ({nw: f.offsetWidth, nh: f.offsetHeight}), ctrlWheel: true, taken, onZoom: on => {
      if (on) { reset(area); now = area; el = pic(); soon(); } else if (el) { sharp(el, false); el = null; if (now === area) now = null; if (!zoom.pinching()) ended(); }
      area.classList.toggle('is-zoomed', on); if (on || zoom.pinching()) started(area);
    }});
    bound.set(area, zoom); sizes.observe(area);
    for (const type of ['touchend', 'touchcancel']) area.addEventListener(type, e => { down = e.touches.length > 0; if (el && !down) soon(); }, {passive: true});
    area.addEventListener('touchstart', e => {
      down = true;
      if (e.touches.length === 1) mine = false; if (taken(e) || !zoom.zoomed()) return;
      mine = true; if (e.touches.length === 1) e.stopPropagation(); // 두 번째 손가락은 알려 준다 — 첫 손가락을 따라가던 밀기들이 스스로 놓는다
    }, {passive: true});
    area.addEventListener('touchmove', e => { if (!mine) return; e.stopPropagation(); if (e.cancelable) e.preventDefault(); }, {passive: false});
    area.addEventListener('pointermove', e => { if (mine && e.pointerType === 'touch') e.stopPropagation(); }); // 짧은 아래 판은 포인터로 끌린다
  }
  return {attach, reset};
}
