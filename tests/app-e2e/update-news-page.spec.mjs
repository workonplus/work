// 업데이트 화면 이어 받기·찾기·분류(2026-12-30 사용자 요청, docs/design/standard-interactions.md UPN1~UPN4).
// 서버(app_update_news_page)는 page.route로 흉내 낸다 — 규칙(보낸 때+번호 뒤부터 40개·낱말 모두·글자 그대로·분류)은 실제 함수와 같고,
// 실제 함수는 tests/auth-handoff/update-news-page-db.test.mjs가 본다. 자료는 모두 가짜.
// SHOTS=폴더 를 주면 전후 비교 사진을 남긴다.
import {appOrigin} from './helpers/test-origin.mjs';
import {test, expect} from '@playwright/test';
import {openSignedIn} from './helpers/session-login.mjs';
import {accountButton} from './helpers/shell-navigation.mjs';
import {screenFind, screenFindLocator} from './helpers/screen-find.mjs';
import {newsMatches} from '../../app/update-news-model.mjs';

const origin = appOrigin, SHOTS = process.env.SHOTS || '';
const user = {id: '11111111-1111-4111-8111-111111111111', email: 'qa@example.com', app_metadata: {}, user_metadata: {}};
const workspace = {id: '22222222-2222-4222-8222-222222222222', name: 'QA', slug: 'kptu-work'};
const AREAS = ['note', 'photos', 'schedule'];
const WORD = {note: '노트 줄', photos: '사진 줄', schedule: '달력 줄'};
// 230개: 앞 90개는 모두 같은 때(번호로만 갈린다), 나머지는 1시간씩 옛날.
const make = () => Array.from({length: 230}, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(999 - i).padStart(12, '0')}`, title: null, area: AREAS[i % 3],
  lines: [`${WORD[AREAS[i % 3]]} ${i}`, i === 225 ? '옛 소식 100%_표시' : '둘째 줄이에요'],
  sent_at: i < 90 ? '2026-12-21T03:00:00.123456+00:00' : new Date(Date.UTC(2026, 11, 20) - i * 3600e3).toISOString().replace('Z', '+00:00'), edited_at: null}));
const order = (a, b) => (a.sent_at === b.sent_at ? (a.id < b.id ? 1 : -1) : (a.sent_at < b.sent_at ? 1 : -1));

async function boot(page, {view = 'whatsnew', items = make(), noFunction = false} = {}) {
  const S = {items, calls: [], fail: 0, gate: null, noFunction};
  await page.route('https://cdn.jsdelivr.net/**', r => r.fulfill({contentType: 'text/javascript', body: ''}));
  await page.route('https://*.supabase.co/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname; let data = [];
    const json = (status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
    if (path === '/auth/v1/token') data = {access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user};
    else if (path === '/auth/v1/user') data = user;
    else if (path === '/rest/v1/app_workspace_members') data = [{workspace_id: workspace.id, user_id: user.id, role: 'owner'}];
    else if (path === '/rest/v1/app_workspaces') data = [workspace];
    else if (path === '/rest/v1/app_profiles') data = [{user_id: user.id, display_name: 'QA'}];
    else if (path === '/rest/v1/rpc/app_update_news_list') { S.calls.push({path, body: null}); data = [...S.items].sort(order).slice(0, 200).map(({area, ...n}) => n); }
    else if (path === '/rest/v1/rpc/app_update_news_page') {
      const b = req.postDataJSON(); S.calls.push({path, body: b});
      if (S.noFunction) return json(404, {code: 'PGRST202', message: 'Could not find the function public.app_update_news_page'});
      if (S.gate) await S.gate;
      if (S.fail) { S.fail--; return json(500, {message: 'x'}); }
      const rest = [...S.items].sort(order).filter(n => (!b.p_area || n.area === b.p_area) && newsMatches(n, b.p_query)
        && (!b.p_before_at || order({sent_at: b.p_before_at, id: b.p_before_id}, n) < 0));
      data = {items: rest.slice(0, 40).map(({area, ...n}) => n), more: rest.length > 40};
    }
    else if (path === '/rest/v1/rpc/app_update_news_seen') data = 1;
    else if (path.startsWith('/functions/')) data = {connected: false, enabled: false, tasks: [], events: [], calendars: []};
    return json(200, data);
  });
  await openSignedIn(page, `${origin}/app/?view=${view}`, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  if (view === 'whatsnew') await expect(rowsOf(page).first()).toBeVisible();
  return S;
}
const rowsOf = page => page.locator('#whatsnewView .un-item');
const titles = page => rowsOf(page).locator('.un-title').allTextContents();
const chip = (page, name) => page.locator('#whatsnewView [data-un-areas]').getByRole('radio', {name, exact: true});
async function toEnd(page, count) {
  await expect.poll(async () => { await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); return rowsOf(page).count(); }).toBe(count);
}
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

for (const width of [412, 1280]) test.describe(`${width}px`, () => {
  test.beforeEach(async ({page}) => { await page.setViewportSize({width, height: 860}); });

  test('이어 받기: 200개를 넘어 끝까지, 같은 때 여러 개·중간에 온 새 소식·거둔 소식에도 빠지거나 겹치지 않고 보던 줄이 움직이지 않는다', async ({page}) => {
    const S = await boot(page);
    const want = [...S.items].sort(order).map(n => n.lines[0]);
    expect(await rowsOf(page).count()).toBe(40);
    // 첫 쪽을 본 뒤 맨 위에 새 소식이 오고, 아직 안 받은 하나를 거둔다.
    S.items.push({id: 'ffffffff-0000-4000-8000-000000000001', title: null, area: 'note', lines: ['방금 온 소식'], sent_at: '2026-12-29T00:00:00+00:00', edited_at: null});
    S.items = S.items.filter(n => n.lines[0] !== want[150]);
    // 다음 쪽 답을 붙잡아 둔 채 자리를 재고, 답이 온 뒤에도 같은 자리인지 본다.
    let open; S.gate = new Promise(done => { open = done; });
    const nth = rowsOf(page).nth(30);
    await nth.evaluate(el => el.scrollIntoView({block: 'start'}));
    const before = await nth.evaluate(el => Math.round(el.getBoundingClientRect().top));
    await expect(page.locator('#whatsnewView [data-un-tail] [data-wait]')).toHaveCount(1);
    S.gate = null; open();
    await expect.poll(() => rowsOf(page).count()).toBeGreaterThan(40);
    expect(await nth.evaluate(el => Math.round(el.getBoundingClientRect().top))).toBe(before);
    await toEnd(page, 229);
    expect(await titles(page)).toEqual(want.filter((_, i) => i !== 150));
    // 다음 쪽 요청은 서버가 준 때를 글자 그대로 돌려준다(소수점 아래 여섯 자리).
    expect(S.calls.some(c => c.body?.p_before_at === '2026-12-21T03:00:00.123456+00:00')).toBe(true);
    await expect(page.locator('#whatsnewView [data-un-tail] [data-wait]')).toHaveCount(0);
    expect(await noSideScroll(page)).toBe(false);
  });

  test('찾기: 받은 것만이 아니라 모든 소식에서, 특별한 글자는 글자 그대로, 비우면 처음부터', async ({page}) => {
    const S = await boot(page);
    if (SHOTS) await page.screenshot({path: `${SHOTS}/after-${width}.png`});
    const box = await screenFind(page);
    await expect(box).toHaveAttribute('placeholder', '업데이트에서 찾기');
    await box.fill('100%_');
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(rowsOf(page).locator('.un-title')).toHaveText('노트 줄 225');
    await box.fill('줄 22');
    await expect.poll(async () => (await titles(page)).join()).toContain('노트 줄 222');
    expect(S.calls.filter(c => c.body?.p_query === '줄 22').length).toBeGreaterThan(0);
    await box.fill('없는낱말');
    await expect(page.locator('#whatsnewView [data-wait-empty]')).toHaveText('맞는 소식이 없어요');
    await expect(chip(page, '전체')).toBeVisible();
    await box.fill('');
    await expect(rowsOf(page).first().locator('.un-title')).toHaveText('노트 줄 0');
  });

  test('분류: 한 줄 칩, 고르면 그 분류만, 찾기와 함께, 끝 칩도 보이는 자리로', async ({page}) => {
    const S = await boot(page);
    const line = page.locator('#whatsnewView [data-un-areas]');
    await expect(line.getByRole('radio')).toHaveCount(13);
    await expect(line.locator('.chip-rows-more')).toHaveCount(0);
    const tops = await line.getByRole('radio').evaluateAll(list => [...new Set(list.map(b => Math.round(b.getBoundingClientRect().top)))]);
    expect(tops.length).toBe(1);
    await chip(page, '사진').click();
    await expect(chip(page, '사진')).toHaveAttribute('aria-checked', 'true');
    await expect.poll(async () => (await titles(page)).every(t => t.startsWith('사진 줄'))).toBe(true);
    await toEnd(page, 77);
    await (await screenFind(page)).fill('줄 100');
    await expect.poll(() => titles(page)).toEqual(['사진 줄 100']);
    expect(S.calls.at(-1).body).toMatchObject({p_query: '줄 100', p_area: 'photos'});
    if (SHOTS) await page.screenshot({path: `${SHOTS}/after-both-${width}.png`});
    await chip(page, '일정').click();
    await expect(page.locator('#whatsnewView [data-wait-empty]')).toHaveText('맞는 소식이 없어요');
    await chip(page, '전체').focus();
    await page.keyboard.press('End');
    await expect(chip(page, '그 밖')).toHaveAttribute('aria-checked', 'true');
    const seen = await chip(page, '그 밖').evaluate(b => { const c = b.getBoundingClientRect(), h = b.parentElement.getBoundingClientRect(); return c.left >= h.left - 1 && c.right <= h.right + 1; });
    expect(seen).toBe(true);
    expect(await noSideScroll(page)).toBe(false);
  });

  test('뒤로 돌아오면 이어 받은 목록·보던 자리·찾는 글·분류가 그대로, 메뉴로 들어오면 새로 읽는다', async ({page}) => {
    const S = await boot(page);
    await chip(page, '노트').click();
    await (await screenFind(page)).fill('노트');
    await expect.poll(() => S.calls.some(c => c.body?.p_query === '노트' && c.body?.p_area === 'note')).toBe(true);
    await toEnd(page, 77);
    await page.evaluate(() => window.scrollTo(0, 1500));
    const y = await page.evaluate(() => Math.round(window.scrollY));
    expect(y).toBeGreaterThan(500);
    const asked = S.calls.length;
    await page.evaluate(() => window.KPTURouter.go('settings', {source: 'delegated'}));
    await expect(page.locator('#whatsnewView')).toBeHidden();
    await page.goBack();
    await expect(page.locator('#whatsnewView')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(77);
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(y);
    await expect(chip(page, '노트')).toHaveAttribute('aria-checked', 'true');
    await expect(screenFindLocator(page)).toHaveValue('노트');
    expect(S.calls.length).toBe(asked);
    await page.evaluate(() => window.KPTURouter.go('settings', {source: 'delegated'}));
    await accountButton(page).click();
    await page.locator('[data-whatsnew-open]:visible').click();
    await expect.poll(() => S.calls.length).toBeGreaterThan(asked);
  });

  test('못 읽음: 처음이면 한 줄과 [다시], 이어 받다 실패하면 목록은 그대로이고 맨 아래 [다시]', async ({page}) => {
    const S = await boot(page);
    S.fail = 99;
    await expect.poll(async () => { await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); return page.locator('[data-un-more]').count(); }).toBe(1);
    const kept = await rowsOf(page).count();
    expect(kept).toBeGreaterThanOrEqual(40);
    S.fail = 0;
    await page.locator('[data-un-more]').click();
    await expect.poll(() => rowsOf(page).count()).toBeGreaterThan(kept);
    S.fail = 1;
    await page.evaluate(() => window.scrollTo(0, 0));
    await chip(page, '일정').click();
    await expect(page.locator('#whatsnewView [data-un-retry]')).toBeVisible();
    await page.locator('#whatsnewView [data-un-retry]').click();
    await expect.poll(async () => (await titles(page))[0]).toBe('달력 줄 2');
  });
});

test('늦게 온 옛 답은 버린다: 분류를 잇달아 바꾸면 마지막 것만 보인다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 860});
  const S = await boot(page);
  let open; S.gate = new Promise(r => { open = r; });
  await chip(page, '사진').click();
  await expect.poll(() => S.calls.some(c => c.body?.p_area === 'photos')).toBe(true);
  S.gate = null;
  await chip(page, '일정').click();
  await expect.poll(async () => (await titles(page))[0]).toBe('달력 줄 2');
  const answered = page.waitForResponse(r => r.url().includes('app_update_news_page'));
  open(); await answered;
  expect((await titles(page)).every(t => t.startsWith('달력 줄'))).toBe(true);
});

test('서버 함수가 아직 없으면 옛 목록으로 보이고, 그 안에서 찾기·분류가 된다', async ({page}) => {
  await page.setViewportSize({width: 412, height: 860});
  await boot(page, {noFunction: true});
  await expect(rowsOf(page)).toHaveCount(200);
  await chip(page, '사진').click();
  await expect.poll(async () => { const t = await titles(page); return t.length > 0 && t.every(x => x.startsWith('사진 줄')); }).toBe(true);
});
