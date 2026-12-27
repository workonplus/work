// NOTE-사진주소붙여넣기(사용자 결정 2026-12-03 B안): 노트 편집기에 사진 파일 주소를 붙여 넣으면 서버가 받아 온 사진을 비공개 사진으로 올려 사진 블록으로 넣는다.
// 페이지 주소는 글자 그대로, 실패하면 글자 링크로 남기고 까닭을 일상어로 알린다. [링크로 되돌리기]와 ↶ 둘 다 주소로 돌아온다.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';

const url = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html?photos=1&fromlink=1`;
const PHOTO = 'https://example.org/pic/a.jpg';
const open = async (page, answers = {}) => {
  await page.goto(url);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await page.evaluate(a => { Object.assign(window.linkAnswers, a); }, answers);
  const box = page.getByRole('textbox', {name: '본문'});
  await box.click();
  return box;
};
const paste = (page, text) => page.evaluate(t => {
  const d = new DataTransfer(); d.setData('text/plain', t);
  document.querySelector('.ed-input').dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true}));
}, text);
const types = page => page.evaluate(() => window.ed.getValue().doc.content.map(n => n.type));
const plain = page => page.evaluate(() => window.plain());

test('a pasted photo file address becomes a photo block (a private copy), not a live link', async ({page}) => {
  const box = await open(page);
  await paste(page, PHOTO);
  await expect(box.locator('img')).toHaveCount(1);
  expect(await page.evaluate(() => window.linkAsked)).toEqual([PHOTO]);
  expect(await page.evaluate(() => window.photoAdds)).toBe(1);
  const v = await page.evaluate(() => window.ed.getValue().doc);
  expect(v.content.map(n => n.type)).toEqual(['image', 'paragraph']);
  expect(v.content[0].attrs.src).toBe('share:p1');
  expect(JSON.stringify(v)).not.toContain('example.org');
  await expect(page.getByRole('button', {name: '사진을 글자 링크로 되돌리기'})).toBeVisible();
});

test('a page address stays a letter link; the server is not asked', async ({page}) => {
  const box = await open(page);
  await paste(page, 'https://example.org/news/1');
  await expect(box).toContainText('https://example.org/news/1');
  await expect(box.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => window.linkAsked)).toEqual([]);
  expect(await types(page)).toEqual(['paragraph']);
});

test('letters around the address, or several lines, are not turned into a photo', async ({page}) => {
  const box = await open(page);
  await paste(page, `사진 ${PHOTO}`);
  await paste(page, `${PHOTO}\nhttps://example.org/b.png`);
  await expect(box.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => window.linkAsked)).toEqual([]);
});

test('an address pasted in the middle of a sentence is not sent to the server', async ({page}) => {
  const box = await open(page);
  await page.keyboard.type('앞 글 뒤 글');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await paste(page, PHOTO);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.linkAsked)).toEqual([]);
  await expect(box.locator('img')).toHaveCount(0);
  expect(await plain(page)).toContain(PHOTO);
});

test('[링크로 되돌리기] puts the address back as a link', async ({page}) => {
  const box = await open(page);
  await paste(page, PHOTO);
  await expect(box.locator('img')).toHaveCount(1);
  await page.getByRole('button', {name: '사진을 글자 링크로 되돌리기'}).click();
  await expect(box.locator('img')).toHaveCount(0);
  const v = await page.evaluate(() => window.ed.getValue().doc);
  const first = v.content[0];
  expect(first.type).toBe('paragraph');
  expect(first.content[0].text).toBe(PHOTO);
  expect(first.content[0].marks?.[0]).toMatchObject({type: 'link', attrs: {href: PHOTO}});
});

test('Ctrl+Z after the photo went in brings the address back as letters', async ({page}) => {
  const box = await open(page);
  await paste(page, PHOTO);
  await expect(box.locator('img')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(box.locator('img')).toHaveCount(0);
  expect(await plain(page)).toContain(PHOTO);
  expect(await types(page)).toEqual(['paragraph']);
});

test('a failure leaves the address as letters and says why in plain words', async ({page}) => {
  const box = await open(page, {[PHOTO]: 'too_big', 'https://example.org/b.png': 'not_image'});
  await paste(page, PHOTO);
  await expect(page.locator('.ed-note')).toContainText('너무 커서');
  await expect(box.locator('img')).toHaveCount(0);
  expect(await plain(page)).toContain(PHOTO);
  expect(await page.evaluate(() => window.photoAdds)).toBe(0);
  await page.keyboard.press('Enter');
  await paste(page, 'https://example.org/b.png');
  await expect(page.locator('.ed-note')).toContainText('사진 파일이 아니어서');
  expect(await plain(page)).toContain('https://example.org/b.png');
});

test('if the line was changed while the photo was coming, nothing is replaced', async ({page}) => {
  const box = await open(page);
  await page.evaluate(() => { window.linkDelay = 400; });
  // type right after the paste, before the server answers: the line is no longer only the address
  await paste(page, 'https://example.org/slow.jpg');
  await page.keyboard.type(' 메모');
  await page.waitForTimeout(800);
  await expect(box.locator('img')).toHaveCount(0);
  expect(await plain(page)).toContain('https://example.org/slow.jpg 메모');
});

test('an editor without a photo path of its own (no fromLink) keeps pasted addresses as letters', async ({page}) => {
  await page.goto(`${appOrigin}/tests/app-e2e/ed-editor-fixture.html?photos=1`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  const box = page.getByRole('textbox', {name: '본문'});
  await box.click();
  await paste(page, PHOTO);
  await expect(box).toContainText(PHOTO);
  await expect(box.locator('img')).toHaveCount(0);
});
