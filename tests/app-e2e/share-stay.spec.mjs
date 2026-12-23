import {test, expect} from '@playwright/test';
import {openShareApp, ANDROID, NEW, OLD} from './helpers/share-app.mjs';

// SHARE-화면없이(요청 4992): 폰 앱이 화면을 띄우지 않고 넣은 줄(원문 없음, '대기')을 다음에 앱을 볼 때 이어받는다 — 줄이 맨 위에 보이고 원문을 저절로 받는다.
test.use({userAgent: ANDROID, viewport: {width: 412, height: 915}, hasTouch: true});
const first = page => page.locator('#readingView [data-rd-pick]').first();
// 앱(ShareSaveRules.body)이 넣는 칸: 주소·제목·사이트. 나머지는 서버 기본값.
const put = s => s.rows.unshift({...s.rows[0], id: NEW, url: 'https://news.example.org/a/9', title: '뒤에서 넣은 글', site: 'news.example.org', saved_at: '2026-10-06T01:00:00Z', read_at: null, body_state: 'pending', body_at: null, body: null});
const leave = (page, hidden) => page.evaluate(h => { Object.defineProperty(document, 'hidden', {configurable: true, get: () => h}); Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => h ? 'hidden' : 'visible'}); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
const reading = page => page.evaluate(() => window.KPTURouter.go('reading', {source: 'delegated'}));

test('앱을 새로 열어 저장한 글에 들어가면 뒤에서 넣은 줄이 맨 위에 있고 원문을 저절로 받는다', async ({page}) => {
  const {s, errors} = await openShareApp(page);
  put(s);
  await reading(page);
  await expect(first(page)).toHaveAttribute('data-rd-pick', NEW);
  await expect.poll(() => s.rows[0].body_state).toBe('ok');
  expect(s.imports).toEqual(['https://news.example.org/a/9']);
  expect(s.adds).toEqual([]);
  expect(errors).toEqual([]);
});

test('저장한 글을 켜 둔 채 브라우저에 다녀오면 돌아온 순간 그 줄이 보이고 원문을 받는다', async ({page}) => {
  const {s, errors} = await openShareApp(page);
  await reading(page);
  await expect(first(page)).toHaveAttribute('data-rd-pick', OLD);
  await leave(page, true);
  put(s);
  await leave(page, false);
  await expect(first(page)).toHaveAttribute('data-rd-pick', NEW);
  await expect.poll(() => s.rows[0].body_state).toBe('ok');
  expect(s.imports).toEqual(['https://news.example.org/a/9']);
  expect(errors).toEqual([]);
});
