// EDGRIP2 노트 편집기 줄 손잡이 양쪽 설정의 하나뿐인 저장 문(공용 부품). 뜻·모양은 ed-grips-model.mjs.
// - 값: 서버 화면 기억 view_prefs.ed_grips_off(끈 쪽 배열, 사람별·모든 기기 같음, 기기 저장 없음).
// - 편집기(ed-blocks.js)는 열 때 gripSidesNow() 한 번으로 손잡이 개수·글 여백을 정한다(앱 시작 때 view_prefs를 먼저 받으므로 나중에 바뀌는 깜박임 없음).
// - 바뀌면 'kptu:ed-grips' 하나를 알린다. 열려 있는 편집기는 그 알림으로 같은 한 곳(paintRail)이 다시 그린다.
// - DB 적용 전(쓰기 400)이면 view-prefs가 서버 값으로 되돌리므로 이번 접속에서 고른 값만 화면 메모리에 들고 있는다(home-off.js와 같은 방식).
// - 켜고 끄는 곳: 내 프로필 '글쓰기 손잡이'(mountEdGripsSettings).
import {viewPrefs} from './view-prefs.js';
import {GRIP_SIDES, GRIP_SIDE_LABEL, offSides, sidesOn, toggledSide, savedOffSides} from './ed-grips-model.mjs';
import {groupHtml, switchRow, noteHtml} from './settings-list.mjs';

export const ED_GRIPS_EVENT = 'kptu:ed-grips';
let session = null, serverRefused = false;
globalThis.addEventListener?.('kptu:view-prefs-rejected', e => { if ((e.detail?.paths || []).includes('ed_grips_off')) serverRefused = true; });
function tell() { try { globalThis.dispatchEvent?.(new CustomEvent(ED_GRIPS_EVENT, {detail: gripSidesNow()})); } catch { /* 알림만 */ } }
export const gripSidesNow = () => sidesOn(serverRefused && session ? session : viewPrefs.get('ed_grips_off'));
export function setGripSide(side, on) {
  if (!GRIP_SIDES.includes(side) || gripSidesNow()[side] === !!on) return false;
  const next = toggledSide(serverRefused && session ? session : viewPrefs.get('ed_grips_off'), side, !!on);
  session = next;
  viewPrefs.set('ed_grips_off', savedOffSides(next), {rejectable: true});
  void viewPrefs.flush?.();
  tell();
  return true;
}
const summaryOf = on => (on.left && on.right ? '양쪽' : on.left ? '왼쪽' : on.right ? '오른쪽' : '끔');
// 내 프로필 '글쓰기 손잡이' 장: 왼쪽·오른쪽 스위치 둘(켜짐 = 그쪽에 손잡이). 바꾸면 바로 서버 저장. 줄은 공용 설정 줄(settings-list.mjs).
export function mountEdGripsSettings(host, {onSummary} = {}) {
  const render = () => {
    const on = gripSidesNow();
    host.innerHTML = groupHtml(GRIP_SIDES.map(s => switchRow({label: GRIP_SIDE_LABEL[s], checked: on[s], attrs: {'data-ed-grip-side': s}, ariaLabel: `글 ${GRIP_SIDE_LABEL[s]} 손잡이`})))
      + noteHtml('폰에서 노트·일기를 쓸 때 줄 옆에 나오는 ⠿ 손잡이예요. 둘 다 끄면 손잡이가 없어지고, 도구 줄의 ⠿ 블록 메뉴는 그대로예요.');
    onSummary?.({text: summaryOf(on)});
  };
  host.addEventListener('change', e => {
    const box = e.target.closest?.('[data-ed-grip-side]');
    if (box) setGripSide(box.dataset.edGripSide, box.checked);
  });
  globalThis.addEventListener?.(ED_GRIPS_EVENT, render);
  render();
  return {load: render};
}
