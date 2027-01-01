import { expect } from '@playwright/test';
import { spreadNav } from './shell-navigation.mjs';
// BASKET-정리함이름: [노트] is its own menu item. On a PC (≥761px) it is a row of the sidebar; on a phone it is a row of the [메뉴] sheet
// (the bottom tab [메뉴] opens it). [정리함] is the sidebar row or the bottom tab. The screen draws no [업데이트 | 노트] switch any more.
// MULTI-하단바기본노트: 폰에서 [노트]·[잊지 말기]는 메뉴 순서에 따라 하단바 칸이거나 [메뉴] 창 줄이다(새 계정은 노트가 하단바, 잊지 말기가 [메뉴] 창).
const kindSel = kind => kind === 'note' ? '[data-basket-kind-nav="note"]' : '[data-view="basket"]';
export function basketKindButton(page, kind) {
  const sel = kindSel(kind);
  return page.locator(`#appView > .app-nav ${sel}:visible, .mobile-tabs ${sel}:visible, #mobileMenu:not([hidden]) ${sel}:visible`).first();
}
// 왼쪽 메뉴 줄이나 하단바 칸이 화면에 있으면 그대로, 없으면 [메뉴] 창을 먼저 연다.
export async function openKindMenu(page, kind) {
  const sel = kindSel(kind);
  await spreadNav(page);
  if (await page.locator(`#appView > .app-nav ${sel}:visible, .mobile-tabs ${sel}:visible`).count()) return;
  if (await page.locator('#mobileMenu:not([hidden])').count()) return;
  await page.locator('#mobileMenuTab:visible').first().click();
  await page.locator(`#mobileMenu:not([hidden]) ${sel}`).waitFor();
}
// BASKET-정리함한화면 → S52-20 → S71-58 FORGET-처리전만: the 정리함 is one screen with one list and no view button. Both old box titles
// now point at the list itself (RADAR-AI없앰 2026-12-12: the top-row ↻ that used to stand for it is gone), shown only while the list is on screen.
export const basketPaneButton = (page, pane) => page.locator('#basketView [data-forget-section]');
// STAB-노트핀시험: 누른 뒤 앱이 그 쪽(노트/잊지 말기)을 화면 주인으로 정한 것(#basketView data-kind)을 기다린다. 폰 [메뉴] 창 줄은
// 창을 닫는 뒤로가기가 끝난 뒤에 다시 눌리므로(topbar-actions.js) 누르기가 끝나도 아직 바뀌지 않았을 수 있다. 바뀌지 않으면 여기서
// 깨져, '목록 줄이 0개'와 '화면이 노트로 가지 않음'이 구별된다.
// STAB-노트첫열기: 노트 쪽을 처음 열 때는 프로그램(basket.js·basket-notes.js 사슬)을 받는 동안 data-kind가 아직 'memo'이고, 앱은 '여는 중'이라고
// 적어 둔다(불러오기 진행 중 · data-opening · aria-busy). 그것은 '잊지 말기로 남은 것'이 아니므로, 여는 중이 끝난 뒤에 어느 쪽인지 본다.
// 누름이 먹히지 않았으면 여는 중이 되지 않아 첫 줄이나 끝 줄에서 깨진다.
const kindState = (page, kind) => page.evaluate(kindStateIn, kind);
function kindStateIn(kind) {
  const view = document.querySelector('#basketView');
  if (window.KPTUViewLoader?.loading?.('basket') || view?.dataset.opening || view?.getAttribute('aria-busy') === 'true') return 'opening';
  return view?.dataset.kind === kind ? 'there' : 'not-there';
}
async function kindSettled(page, kind) {
  await expect.poll(() => kindState(page, kind), { message: `[${kind}]를 눌렀는데 앱이 그 쪽을 열기 시작하지 않음` }).not.toBe('not-there');
  await page.waitForFunction(() => !window.KPTUViewLoader?.loading?.('basket') && !document.querySelector('#basketView')?.matches('[data-opening],[aria-busy="true"]'));
  await expect(page.locator('#basketView')).toHaveAttribute('data-kind', kind);
}
export async function chooseBasketKind(page, kind) {
  // NAV-잊지말기메뉴뺌: 잊지 말기 쪽은 메뉴 칸이 없다 — 홈 줄을 누른 것과 같은 한 걸음 길(openForget). 옛 판 화면(메뉴 칸이 있는 기준 페이지)은 그 칸.
  if (kind !== 'note' && !await page.locator(`#appView > .app-nav ${kindSel(kind)}, #appView .mobile-tabs ${kindSel(kind)}, #mobileMenu ${kindSel(kind)}`).count()) return openForget(page);
  await openKindMenu(page, kind);
  await basketKindButton(page, kind).click();
  await kindSettled(page, kind === 'note' ? 'note' : 'memo');
}

// NAV-잊지말기메뉴뺌(2026-11-30 사용자 결정): [잊지 말기]는 메뉴 칸이 아니다(PC 왼쪽 메뉴·폰 하단바·[메뉴] 창 어디에도 없음). 들어가는 길은 홈의
// '잊지 말기 n ›' 줄 하나(있을 때만)라, 시험은 그 줄을 누른 것과 같은 한 걸음 길(라우터 go — 옛 주소·알림·홈 줄이 쓰는 길)로 연다.
// 홈 줄 → 잊지 말기 길과 메뉴에 칸이 없는 것은 home-forget-line.spec.mjs·menu-drop-forget.spec.mjs가 지킨다.
export async function openForget(page) {
  if (await page.locator('#mobileMenu:not([hidden])').count()) await page.keyboard.press('Escape');
  await page.evaluate(() => window.KPTURouter.go('basket', {source: 'delegated'}));
  await expect(page.locator('#basketView')).toBeVisible();
  await expect(page.locator('#basketView')).toHaveAttribute('data-kind', 'memo');
}
