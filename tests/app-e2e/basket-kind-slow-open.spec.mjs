// STAB-노트첫열기: 메뉴 [노트]를 누른 뒤 노트 쪽 프로그램이 늦게 와도(느린 기기·바쁜 CI) 화면은 끝내 노트로 간다.
// 그동안 #basketView의 data-kind는 아직 memo이고 앱은 '여는 중'(data-opening·aria-busy)이다. 시험 도우미(chooseBasketKind)는 그것을
// '잊지 말기로 남은 것'과 구별해야 한다: 여는 중이면 기다리고, 누름이 먹히지 않았으면 깨진다.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind, openForget } from './helpers/basket-kind.mjs';

const basket = page => page.locator('#basketView');
// 노트 쪽 프로그램을 붙잡아 둔다. 돌려준 함수를 부르면 보낸다.
async function holdNotes(page) {
  let release; const gate = new Promise(r => { release = r; });
  await page.route(u => u.pathname.endsWith('/app/basket-notes.js'), async r => { await gate; await r.fallback(); });
  return release;
}

for (const width of [390, 1280]) for (const from of ['홈', '잊지 말기']) test(`${from}에서 [노트]를 누르고 프로그램이 늦게 와도 노트로 간다 (${width})`, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  const release = await holdNotes(page);
  await openHome(page);
  if (from === '잊지 말기') await openForget(page);
  await Promise.all([
    chooseBasketKind(page, 'note'),
    (async () => {
      await expect(basket(page)).toHaveAttribute('aria-busy', 'true'); // 여는 중: 잊지 말기 목록을 대신 보이지 않는다
      await expect(basket(page).locator('[data-basket-list]')).toBeHidden();
      // 프로그램이 오기 전에는 기본 한도를 다 써도 노트로 바뀌지 않는다 — 'data-kind만 기다리기'가 떨어지던 바로 그 자리. 그 뒤에 프로그램을 보낸다.
      await expect(expect(basket(page)).toHaveAttribute('data-kind', 'note')).rejects.toThrow();
      release();
    })(),
  ]);
  await expect(basket(page)).toBeVisible();
  await expect(basket(page).locator('[data-note-host]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('[노트] 누름이 먹히지 않으면 도우미가 깨진다 (1280)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page);
  await openForget(page);
  await page.evaluate(() => window.addEventListener('click', e => { if (e.target.closest?.('[data-basket-kind-nav]')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true));
  await expect(chooseBasketKind(page, 'note')).rejects.toThrow(/열기 시작하지 않음/);
  await expect(basket(page)).toHaveAttribute('data-kind', 'memo');
});
