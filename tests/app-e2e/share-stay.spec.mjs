import {test, expect} from '@playwright/test';
import {openShareApp, notice, ANDROID, NEW, OLD} from './helpers/share-app.mjs';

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

const KEY = n => String(n).repeat(32);
const FAILED = [{key: KEY(1), url: 'https://news.example.org/f/1', title: '못 넣은 글 하나'}, {key: KEY(2), url: 'https://news.example.org/f/2', title: '못 넣은 글 둘'}];
const left = page => page.evaluate(() => window.__failed.map(r => r.key));

test('뒤에서 끝내 못 넣은 글은 앱을 열 때 알리고, [다시 넣기]로 넣은 것만 앱에서 지운다', async ({page}) => {
  await page.addInitScript(list => { window.__failed = list; }, FAILED);
  const {s, errors} = await openShareApp(page, {failAdd: 1});
  await expect(notice(page)).toContainText('저장한 글에 넣지 못한 글이 2개 있어요');
  expect(s.adds).toEqual([]);
  await notice(page).getByRole('button', {name: '다시 넣기'}).click();
  await expect(notice(page)).toContainText('저장한 글에 1개를 넣지 못했어요');
  expect(await left(page)).toEqual([KEY(1)]);
  await notice(page).getByRole('button', {name: '알림 닫기'}).click();
  await leave(page, true); await leave(page, false);
  await expect(notice(page)).toContainText('넣지 못한 글이 1개 있어요');
  await notice(page).getByRole('button', {name: '다시 넣기'}).click();
  await expect(notice(page)).toContainText('저장한 글에 1개를 넣었어요');
  expect(await left(page)).toEqual([]);
  expect(s.rows.map(r => r.url)).toEqual(expect.arrayContaining(FAILED.map(r => r.url)));
  expect(errors).toEqual([]);
});

test('못 넣은 글: ✕면 앱이 그대로 들고 있고 [삭제]면 지운다', async ({page}) => {
  await page.addInitScript(list => { window.__failed = list; }, FAILED);
  const {s} = await openShareApp(page);
  await notice(page).getByRole('button', {name: '알림 닫기'}).click();
  expect(await left(page)).toHaveLength(2);
  await page.reload(); // 공유 다리는 첫 화면이 다 뜬 뒤 붙는다
  await expect(notice(page)).toContainText('2개', {timeout: 30000});
  await notice(page).getByRole('button', {name: '삭제'}).click();
  expect(await left(page)).toEqual([]);
  expect(s.adds).toEqual([]);
});

test('웹에 로그인한 사람을 앱에 알리고, 인터넷이 끊긴 채 로그아웃해도 바로 전한다', async ({page, context}) => {
  await openShareApp(page);
  const told = () => page.evaluate(() => window.__sent.filter(m => m.startsWith('widget:user:')));
  const owner = await page.evaluate(() => window.KPTURuntime.session.read().user.id);
  expect(await told()).toEqual(['widget:user:' + owner]);
  await page.evaluate(() => { const post = window.KPTUAppShell.postMessage; window.KPTUAppShell.postMessage = m => { post(m); if (m === 'widget:user:none') window.name = 'told-none'; }; });
  await context.setOffline(true);
  await page.evaluate(() => { void window.KPTUTeamAuth.logout(); });
  await expect.poll(() => page.evaluate(() => window.name).catch(() => '')).toBe('told-none');
});
