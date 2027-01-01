import {expect} from '@playwright/test';
// 요청 5553번 '닫기 전에 묻기'를 어느 창이든 같은 차례로 본다: 바꾼 것이 없으면 그냥 닫히고, 바꾼 것이 있으면 닫는 길(뒤로가기·✕·바깥·Esc)마다 묻는다.
export const ask = page => page.locator('.kptu-ask-text');
export const answer = (page, name) => page.locator('.kptu-ask').getByRole('button', {name, exact: true}).click();
export const goBack = page => page.evaluate(() => history.back());
/** open() = 창 열기, win = 창, change() = 고치기, kept() = 고친 것이 그대로인지, x = 닫기 단추, outside = 창 밖 자리. */
export async function checkLeaveAsk(page, {open, win, change, kept, x, outside = {x: 8, y: 8}}) {
  const esc = () => page.keyboard.press('Escape'), ways = {뒤로가기: () => goBack(page), '✕': () => win.locator(x).click(), 바깥: () => page.mouse.click(outside.x, outside.y), Esc: esc};
  for (const [name, leave] of Object.entries(ways)) {
    await open(); await expect(win, name).toBeVisible();
    await leave(); await expect(win, `바꾼 것 없이 ${name}`).toBeHidden(); await expect(ask(page), name).toHaveCount(0);
  }
  await open(); await expect(win).toBeVisible(); await change(); await kept();
  for (const [name, leave] of Object.entries(ways)) {
    await leave(); await expect(ask(page), name).toHaveText('쓰던 내용을 저장하지 않고 닫을까요?');
    await answer(page, '머물기'); await expect(ask(page), name).toHaveCount(0); await expect(win, name).toBeVisible(); await kept();
  }
  // 물음이 떠 있을 때의 뒤로가기·바깥 누르기는 물음만 닫는다.
  for (const dismiss of [ways.뒤로가기, ways.바깥]) { await ways.뒤로가기(); await expect(ask(page)).toBeVisible(); await dismiss(); await expect(ask(page)).toHaveCount(0); await expect(win).toBeVisible(); await kept(); }
  await goBack(page); await expect(ask(page)).toBeVisible(); await answer(page, '닫기');
  await expect(win).toBeHidden(); await expect(ask(page)).toHaveCount(0);
  await open(); await change(); await ways['✕'](); await answer(page, '닫기'); await expect(win).toBeHidden(); // 뒤로가기 말고 ✕로도 닫힌다
}
