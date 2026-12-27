import {expect} from '@playwright/test';
// STAB111: 화면이 부드러운 스크롤(예: 일기 날짜를 고르면 상세가 scrollIntoView behavior:'smooth'로 화면 안으로 들어옴)로 움직이는 동안
// 잰 자리는 누르기 전에 낡는다 — 바쁜 러너에서는 잰 자리를 누를 때 글 칸이 아니라 아래 단추·빈 곳이 눌린다. 또 움직이는 중에 연 겹(⋯ 메뉴)을
// 닫으면(뒤로가기) 브라우저가 그 겹을 열 때의 스크롤 자리로 되돌려 화면이 한 번 더 튄다.
// 창 스크롤이 이어진 frames 프레임 동안 그대로일 때까지 기다린다(고정 대기 없음 — 조건 기다림). 앞서 걸어 둔 requestAnimationFrame
// (스크롤을 시작하는 쪽)은 이 검사 프레임보다 먼저 돌므로, 막 시작하려는 스크롤도 '움직임'으로 잡힌다.
export async function scrollStill(page, frames = 3) {
  await expect.poll(() => page.evaluate(n => new Promise(resolve => {
    const y = window.scrollY; let k = 0;
    const step = () => { if (window.scrollY !== y) return resolve(false); if (++k >= n) return resolve(true); requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), frames)).toBe(true);
}
// 스크롤이 멈춘 뒤 요소의 지금 자리(창 기준)를 잰다. 누르기 직전마다 다시 부른다(앞서 잰 자리를 다시 쓰지 않는다).
export async function stillBox(page, locator) {
  await scrollStill(page);
  const box = await locator.boundingBox();
  expect(box, '잴 요소가 화면에 붙어 있다').not.toBeNull();
  return box;
}
// STAB122·STAB122b: 마우스 휠로 창을 조금(예: 1px) 넘기고, 그 넘기기가 창 스크롤에 실제로 내려앉을 때까지 기다린다(고정 대기 없음).
// 막대를 깨우려고 넘긴 직후 '사진 열기 전후 자리'를 재면, 바쁜 러너에서는 잰 뒤에 1px가 내려앉아 전후가 1px 어긋났다
// (photos-thumb-tap-sizes·photos-rail-tap-through). 마우스는 미리 넘길 자리에 둔다. 창이 이미 그 방향 끝이면 쓰지 않는다.
export async function wheelLanded(page, dy, message = '작은 넘기기가 창 스크롤에 내려앉음') {
  const at = () => page.evaluate(() => Math.round(window.scrollY));
  const before = await at();
  await page.mouse.wheel(0, dy);
  if (dy > 0) await expect.poll(at, { message }).toBeGreaterThan(before);
  else await expect.poll(at, { message }).toBeLessThan(before);
}
