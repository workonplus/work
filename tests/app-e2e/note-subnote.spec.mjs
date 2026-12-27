// NOTE-하위노트: 노트 편집기 '/' 목록의 [하위 노트] — 열어 주는 곳이 새 노트를 만들어 주면(합성 {id, title}) 그 자리에 하위 노트 블록(NTB2, id만 저장)이 들어간다.
// 열어 주는 곳이 없으면(새 노트 창·일기 등) 목록에 없다. 모바일(412)·PC(1280) 둘 다. 합성 데이터만.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';

const fixture = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html`;
const sid = n => `a7000000-0000-4000-8000-00000000000${n}`;

async function open(page, query) {
  await page.goto(`${fixture}?${query}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await page.locator('.ed-input').click();
}
const items = page => page.locator('.ed-slash[aria-label="넣을 블록"] [role="option"] .ed-slash-name').allTextContents();

for (const [name, size] of [['PC 1280', {width: 1280, height: 800}], ['폰 412', {width: 412, height: 800}]]) {
  test.describe(name, () => {
    test.use({viewport: size});

    test('/ 목록에 [하위 노트]가 있고, 고르면 그 노트 블록이 들어간다(Enter)', async ({page}) => {
      await open(page, 'slash=1&subnote=1&blocks=off');
      await page.keyboard.type('/');
      expect(await items(page)).toContain('하위 노트');
      await page.keyboard.type('하위');
      expect(await items(page)).toEqual(['하위 노트']);
      await page.keyboard.press('Enter');
      await expect.poll(() => page.evaluate(() => window.subnotes)).toBe(1);
      await expect.poll(async () => (await page.evaluate(() => window.ed.getValue().doc.content))[0]?.type).toBe('subnote');
      const doc = await page.evaluate(() => window.ed.getValue().doc.content);
      expect(doc[0]).toEqual({type: 'subnote', attrs: {id: sid(1)}});
      expect(doc[1].type).toBe('paragraph'); // 블록 아래에 이어 쓸 빈 줄
      await expect(page.locator('.ed-input .ed-subnote .ed-subnote-name')).toHaveText('새 하위 노트');
      await expect(page.locator('.ed-slash[aria-label="넣을 블록"]')).toBeHidden();
    });

    test('누르기로 고르고, 두 번 만들면 블록 둘이 각각 다른 노트를 가리킨다', async ({page}) => {
      await open(page, 'slash=1&subnote=1&blocks=off');
      await page.keyboard.type('/하위');
      await page.locator('.ed-slash[aria-label="넣을 블록"] [role="option"]', {hasText: '하위 노트'}).click();
      await expect.poll(() => page.evaluate(() => window.subnotes)).toBe(1);
      await page.keyboard.type('/하위');
      await page.keyboard.press('Enter');
      await expect.poll(() => page.evaluate(() => window.subnotes)).toBe(2);
      await expect.poll(async () => (await page.evaluate(() => window.ed.getValue().doc.content)).filter(n => n.type === 'subnote').length).toBe(2);
      const ids = (await page.evaluate(() => window.ed.getValue().doc.content)).filter(n => n.type === 'subnote').map(n => n.attrs.id);
      expect(ids).toEqual([sid(1), sid(2)]);
    });

    test('열어 주는 곳이 없으면 목록에 [하위 노트]가 없다', async ({page}) => {
      await open(page, 'slash=1&blocks=off');
      await page.keyboard.type('/');
      expect(await items(page)).not.toContain('하위 노트');
      expect(await items(page)).toContain('접기 블록');
    });
  });
}
