// 요청 5537번: 공유 링크를 받은 사람 화면 — 가운데, 기본 글 폭 720px(블로그와 같음), 받은 사람이 [좁게·보통·넓게]로 바꾼다(저장 없음).
// 넓은 표는 표만 옆으로 밀리고, 글 첫 줄이 제목과 같으면 한 번만 보인다. 자료는 모두 가짜.
import {test, expect} from '@playwright/test';
import {testOrigin} from './helpers/test-origin.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const READ = SB + '/functions/v1/share-page-read';
const TOKEN = 'c'.repeat(64);
const TITLE = '가짜 물품 목록';
const text = t => [{type:'text', text:t}];
const p = t => t ? {type:'paragraph', content:text(t)} : {type:'paragraph'};
const row = (cells, type = 'table_cell') => ({type:'table_row', content:cells.map(c => ({type, content:[p(c)]}))});
const small = {type:'table', content:[row(['구분', '물건', '개수'], 'table_header'), row(['과일', '사과', '3']), row(['', '배', '2'])]};
const wide = {type:'table', content:[row(Array.from({length:30}, (_, i) => '칸' + i), 'table_header'), row(Array.from({length:30}, (_, i) => '값값값' + i))]};
const LONG = '가나다라마바사 '.repeat(60);
const lines = [p(TITLE), p(''), p(''), p(''), small, p(LONG), wide, {type:'code_block', content:text('x'.repeat(400))}];
const page1 = content => ({ok:true, page:{title:TITLE, blocks:[{type:'doc', doc:{v:'ed1', doc:{type:'doc', content}}}]}});

async function open(page, width, {body = page1(lines), status = 200, dark = false} = {}) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.emulateMedia({colorScheme:dark ? 'dark' : 'light'});
  await page.setViewportSize({width, height:900});
  await page.route(SB + '/**', route => route.request().url() === READ ? route.fulfill({status, contentType:'application/json', body:JSON.stringify(body)}) : route.abort());
  await page.goto(testOrigin + '/share/#t=' + TOKEN);
  await expect(page.locator('#srMain')).not.toHaveAttribute('aria-busy', 'true');
  return errors;
}
const box = (page, sel) => page.locator(sel).first().boundingBox();
const group = page => page.getByRole('group', {name:'글 폭'});
const pick = (page, name) => group(page).getByRole('button', {name, exact:true});
// 화면 가운데인지(세로 막대 폭은 뺀다), 제목·글 상자·바닥글 글자가 같은 왼쪽 끝인지.
async function centered(page) {
  const seen = await page.evaluate(() => document.documentElement.clientWidth);
  const title = await box(page, 'h1.sr-title'), doc = await box(page, '.sr-doc');
  expect(Math.abs(doc.x - (seen - doc.x - doc.width))).toBeLessThanOrEqual(1);
  expect(Math.abs(title.x - doc.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(title.width - doc.width)).toBeLessThanOrEqual(1);
  const foot = await page.locator('.sr-foot').evaluate(f => f.getBoundingClientRect().left + parseFloat(getComputedStyle(f).paddingLeft));
  expect(Math.abs(foot - doc.x)).toBeLessThanOrEqual(1);
}
const lineOf = async page => Math.round((await page.locator('.sr-doc .ed-doc p', {hasText:'가나다라'}).boundingBox()).width);
const noSideScroll = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

for (const dark of [false, true]) for (const width of [1280, 929]) test(`받은 사람 화면 ${width}${dark ? ' 어두운 테마' : ''}: 가운데·글 줄 720px, 좁게·보통·넓게로 바뀌고 새로 열면 보통`, async ({page}) => {
  const errors = await open(page, width, {dark});
  await centered(page);
  expect(await lineOf(page)).toBe(720);
  await expect(pick(page, '보통')).toHaveAttribute('aria-pressed', 'true');
  const spot = await box(page, '.sr-width');
  expect(spot.y + spot.height).toBeLessThanOrEqual((await box(page, 'h1.sr-title')).y);
  // 넓은 표·긴 코드는 화면을 밀지 않고 표만 옆으로 민다.
  await noSideScroll(page);
  const wrap = page.locator('.sr-doc .ed-table-wrap').nth(1);
  expect(await wrap.evaluate(w => w.scrollWidth - w.clientWidth)).toBeGreaterThan(50);

  await pick(page, '좁게').click();
  await expect(pick(page, '좁게')).toHaveAttribute('aria-pressed', 'true');
  await expect(pick(page, '보통')).toHaveAttribute('aria-pressed', 'false');
  expect(await lineOf(page)).toBe(540);
  await centered(page); await noSideScroll(page);

  // 키보드: 탭으로 옮기고 엔터·스페이스로 고른다. 단추 자리는 폭을 바꿔도 그대로다.
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  await expect(pick(page, '넓게')).toBeFocused();
  await page.keyboard.press('Enter');
  const most = await page.evaluate(() => document.documentElement.clientWidth);
  expect(await lineOf(page)).toBeGreaterThan(Math.min(1080, most - 66) - 2);
  expect(await lineOf(page)).toBeLessThanOrEqual(1080);
  await centered(page); await noSideScroll(page);
  expect(await box(page, '.sr-width')).toEqual(spot);

  // 기기에 남기지 않는다: 새로 열면 보통.
  const kept = await page.context().storageState();
  expect(kept.cookies).toEqual([]); expect(kept.origins).toEqual([]);
  await page.reload();
  await expect(pick(page, '보통')).toHaveAttribute('aria-pressed', 'true');
  expect(await lineOf(page)).toBe(720);
  expect(errors).toEqual([]);
});

for (const dark of [false, true]) test(`받은 사람 화면 폰 412${dark ? ' 어두운 테마' : ''}: 화면 폭 그대로, 폭 단추 없음`, async ({page}) => {
  const errors = await open(page, 412, {dark});
  await expect(page.locator('.sr-doc')).toBeVisible();
  await expect(page.locator('.sr-width')).toBeHidden();
  const doc = await box(page, '.sr-doc');
  expect(doc.x).toBe(16); expect(doc.width).toBe(412 - 32);
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test('글 첫 줄이 제목과 같으면 제목은 한 번만 보이고 맨 앞 빈 줄도 없다', async ({page}) => {
  await open(page, 1280);
  await expect(page.getByText(TITLE, {exact:true})).toHaveCount(1);
  const first = page.locator('.sr-doc .ed-doc > *').first();
  await expect(first).toContainText('구분');
});

test('첫 줄이 제목과 다르면 그대로 보인다', async ({page}) => {
  await open(page, 1280, {body:page1([p(TITLE + ' 2'), p('본문')])});
  await expect(page.locator('.sr-doc .ed-doc p')).toHaveText([TITLE + ' 2', '본문']);
});

test('열 수 없는 링크 안내도 가운데이고 폭 단추가 없다', async ({page}) => {
  await open(page, 1280, {status:404, body:{error:'not_found'}});
  await expect(page.locator('.sr-closed')).toBeVisible();
  await expect(page.locator('.sr-width')).toHaveCount(0);
  const b = await box(page, '.sr-closed'), seen = await page.evaluate(() => document.documentElement.clientWidth);
  expect(Math.abs(b.x - (seen - b.x - b.width))).toBeLessThanOrEqual(1);
  expect(Math.abs(b.width - 752)).toBeLessThanOrEqual(2);
});
