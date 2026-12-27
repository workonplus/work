// 기록 넣기 01(요청 #4980, docs/design/note-record-embed.md 2절): 넣은 기록 블록이 든 글을 편집기에서 열어 고쳐도 블록이 사라지지 않는다.
// 편집기에는 자리만 지키는 한 줄로 보이고, 읽기 그리기(공유 글과 같은 옵션 없음)에는 아무것도 없다. 합성 자료만.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';

const url = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html`;
const id = n => `e5000000-0000-4000-8000-00000000000${n}`;
const p = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
const embed = (n, extra = {}) => ({type: 'record_embed', attrs: {kind: 'meeting', id: id(n), ...extra}});
const toggle = {type: 'toggle', content: [p('접기'), embed(2, {look: 'line'})]};
const open = async (page, content) => {
  await page.goto(`${url}?doc=${encodeURIComponent(JSON.stringify({v: 'ed1', g: 2, doc: {type: 'doc', content}}))}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  return page.getByRole('textbox', {name: '본문'});
};
const content = page => page.evaluate(() => window.ed.getValue().doc.content);

test('넣은 기록이 든 글을 열고 글자를 쓴 뒤에도 블록이 같은 자리에 남는다', async ({page}) => {
  const box = await open(page, [p('앞글'), embed(1), toggle, p('끝글')]);
  await expect(box.locator('.ed-embed')).toHaveCount(2);
  await expect(box.locator('.ed-embed').first()).toHaveText('사업넣은 기록');
  expect(await content(page)).toEqual([p('앞글'), embed(1), toggle, p('끝글')]);
  await box.getByText('앞글').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' 고침');
  await expect.poll(() => content(page)).toEqual([p('앞글 고침'), embed(1), toggle, p('끝글')]);
  const drawn = await page.evaluate(() => window.renderOut());
  expect(drawn).not.toMatch(/ed-embed|e5000000|넣은 기록/);
});

test('넣은 기록 바로 아래 줄에서 Backspace 한 번은 고르기만 하고, 한 번 더 누르면 지운다(되돌리면 돌아온다)', async ({page}) => {
  const box = await open(page, [p('앞글'), embed(1), p('끝글')]);
  await box.getByText('끝글').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await expect(box.locator('.ed-embed.ProseMirror-selectednode')).toHaveCount(1);
  expect(await content(page)).toEqual([p('앞글'), embed(1), p('끝글')]);
  await page.keyboard.press('Backspace');
  await expect.poll(() => content(page)).toEqual([p('앞글'), p('끝글')]);
  await page.keyboard.press('Control+z');
  await expect.poll(() => content(page)).toEqual([p('앞글'), embed(1), p('끝글')]);
});
