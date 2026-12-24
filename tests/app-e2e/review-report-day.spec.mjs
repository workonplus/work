// 돌아보기 '그날 돌아보기' 펼침 칸의 손길(주·월): 작은 사진 메뉴(대표 사진으로·빼기), 업무 기록 줄 열기, 업무·그 밖 일정 나누기. 가짜 자료만.
import {test, expect} from '@playwright/test';
import {openReviewHome, SB} from './helpers/review-report-server.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';

const view = page => page.locator('#reviewView');
const ready = page => expect(view(page).locator('[data-rr-made]')).toBeVisible({timeout:20000});
const panel = page => view(page).locator('[data-rr-day-panel]');
const cell = (page, day) => view(page).locator(`[data-rr-day="${day}"]`);
const thumbs = page => panel(page).locator('.rr-strip button[data-rr-photo]');
const thumb = (page, ref) => panel(page).locator(`.rr-strip [data-rr-photo="${ref}"]`);
const item = (page, id) => page.locator(`#rowMenu [data-row-item="${id}"]`);
const D13 = '2026-12-13', key = `p:d:${D13}`;
const PERIODS = [['월', 'month.2026-12-01'], ['주', 'week.2026-12-13']];
async function openDay(page, query, opts = {}, day = D13) {
  const got = await openReviewHome(page, {query:`?view=review&rp=${query}`, ...opts});
  await ready(page);
  await cell(page, day).click();
  await expect(thumbs(page)).not.toHaveCount(0);
  await expect(panel(page).locator('[aria-busy="true"]')).toHaveCount(0);
  return got;
}
const saved = seen => seen.patches.at(-1)?.metadata.review.report.edits[key];
const rep = page => cell(page, D13).locator('[data-rr-photo]');
const refsOf = async page => {
  const main = await rep(page).getAttribute('data-rr-photo'), all = await thumbs(page).evaluateAll(els => els.map(e => e.dataset.rrPhoto));
  expect(all).toContain(main);
  return {main, other:all.find(r => r !== main)};
};

test.describe('PC 1280', () => {
  test.use({viewport:{width:1280, height:900}});
  for (const [name, query] of PERIODS) test(`${name}: 작은 사진 우클릭 → 대표 설정·빼기·되돌리기, 짧게 누르면 크게 보기`, async ({page}) => {
    const {seen} = await openDay(page, query);
    const {main, other} = await refsOf(page);
    await thumb(page, main).click({button:'right'});
    await expect(item(page, 'unrep')).toHaveText('대표 사진 빼기');
    await expect(item(page, 'rep')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await thumb(page, other).click({button:'right'});
    await expect(item(page, 'rep')).toHaveText('대표 사진으로');
    await item(page, 'rep').click();
    await expect(rep(page)).toHaveAttribute('data-rr-photo', other);
    await expect(thumb(page, other).locator('xpath=..').locator('.rr-star')).toHaveText('대표');
    await expect.poll(() => saved(seen)?.ref).toBe(other);
    await page.getByRole('button', {name:'되돌리기'}).click();
    await expect(rep(page)).toHaveAttribute('data-rr-photo', main);
    await expect.poll(() => saved(seen)).toBeUndefined();
    await thumb(page, main).click({button:'right'});
    await item(page, 'unrep').click();
    await expect(rep(page)).toHaveCount(0);
    await expect.poll(() => saved(seen)).toBe('');
    await page.getByRole('button', {name:'되돌리기'}).click();
    await expect(rep(page)).toHaveAttribute('data-rr-photo', main);
    // Shift+F10도 같은 메뉴
    await thumb(page, other).focus(); await page.keyboard.press('Shift+F10');
    await item(page, 'rep').click();
    await expect(rep(page)).toHaveAttribute('data-rr-photo', other);
    await expect(thumb(page, other)).toBeFocused();
    await page.reload(); await ready(page);
    await expect(rep(page)).toHaveAttribute('data-rr-photo', other);
    await cell(page, D13).click();
    await thumb(page, main).click();
    await expect(page.locator('[role="dialog"]:visible')).toHaveCount(1);
    await expect(page.locator('#rowMenu:visible')).toHaveCount(0);
    expect(seen.errors).toEqual([]);
  });

  test('표지가 그날 자동 대표 그대로면 대표를 바꿀 때 표지도 따라간다', async ({page}) => {
    const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
    await ready(page);
    const hero = view(page).locator('.rr-hero [data-rr-photo]'), ref = await hero.getAttribute('data-rr-photo');
    const day = await view(page).locator(`.rr-day:has([data-rr-photo="${ref}"])`).getAttribute('data-rr-day');
    await cell(page, day).click();
    await expect(thumbs(page).nth(1)).toBeVisible();
    const next = (await thumbs(page).evaluateAll(els => els.map(e => e.dataset.rrPhoto))).find(r => r !== ref);
    await thumb(page, next).click({button:'right'});
    await item(page, 'rep').click();
    await expect(hero).toHaveAttribute('data-rr-photo', next);
    await page.getByRole('button', {name:'되돌리기'}).click();
    await expect(hero).toHaveAttribute('data-rr-photo', ref);
    expect(seen.errors).toEqual([]);
  });
});

test.describe('폰 412', () => {
  test.use({viewport:{width:412, height:900}, hasTouch:true});
  const hold = async (page, locator) => {
    await locator.scrollIntoViewIfNeeded(); // 손가락은 화면 안에 있는 것만 누를 수 있다
    const box = await locator.boundingBox(), cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:box.x + box.width / 2, y:box.y + box.height / 2}]});
    await page.waitForTimeout(650);
    await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
  };
  test('꾹 누르면 대표 메뉴, 짧게 누르면 크게 보기', async ({page}) => {
    const {seen} = await openDay(page, 'week.2026-12-13');
    const {other} = await refsOf(page);
    await hold(page, thumb(page, other));
    await expect(item(page, 'rep')).toBeVisible();
    await expect(page.locator('[role="dialog"]:visible')).toHaveCount(0);
    await item(page, 'rep').click();
    await expect(rep(page)).toHaveAttribute('data-rr-photo', other);
    await thumb(page, other).tap();
    await expect(page.locator('[role="dialog"]:visible')).toHaveCount(1);
    expect(seen.errors).toEqual([]);
  });

  test('폰 사진첩 사진은 대표로 못 고르고 까닭을 보인다', async ({browser}) => {
    const context = await browser.newContext({viewport:{width:412, height:900}, hasTouch:true, serviceWorkers:'block', userAgent:'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.4.1'});
    const page = await context.newPage();
    await page.addInitScript(() => {
      const listeners = [], k = 'PhoneKeyForTest_0123456789';
      window.KPTUAppShell = {postMessage(m) { if (m === 'photos:hello') setTimeout(() => listeners.forEach(fn => fn({data:`photos:state:{"access":"full","key":"${k}","trash":true}`})), 0); }, addEventListener(type, fn) { if (type === 'message') listeners.push(fn); }};
    });
    const {seen} = await openDay(page, 'month.2026-12-01', {beforeLoad:async () => {
      await page.route('**/__phone/**', r => (new URL(r.request().url()).pathname.endsWith('/page')
        ? r.fulfill({json:{items:[{id:'7', name:'IMG_7.jpg', day:D13, taken_at:`${D13}T12:00:00+09:00`, kind:'photo', size_bytes:7, width:10, height:10}], next:null, total:1}})
        : r.fulfill({contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'})));
    }});
    const before = await rep(page).getAttribute('data-rr-photo');
    await hold(page, thumb(page, 'ph:7'));
    await expect(item(page, 'rep')).toHaveAttribute('aria-disabled', 'true');
    await item(page, 'rep').click({force:true});
    await expect(page.locator('.kptu-notice')).toContainText('폰에만 있는 사진은 대표로 정할 수 없어요');
    await expect(rep(page)).toHaveAttribute('data-rr-photo', before);
    expect(saved(seen)).toBeUndefined();
    await context.close();
  });
});

// ---- 업무 기록 줄 열기 · 업무 일정과 그 밖의 일정 ----
const at = clock => `${D13}T${clock}:00+09:00`;
const ev = (id, title, calendarId, clock) => ({id, title, calendarId, start:at(clock), end:at(clock.replace(/^(\d+)/, h => String(Number(h) + 1).padStart(2, '0'))), recurring:false, mine:true});
const EVENTS = [ev('e1', '가상 업무 회의 준비', 'c', '10:00'), ev('e2', '가상 개인 약속', 'p', '12:00'), ev('e3', '(취소) 가상 업무 방문', 'c', '15:00'), ev('e4', '가상 저녁 (연기)', 'p', '19:00')];
const records = (page, workCalendar) => async () => {
  await installViewPrefsServer(page, {report_calendar:workCalendar}); // '' = 업무 캘린더를 정하지 않은 사람
  await page.route(`${SB}/functions/v1/google-calendar**`, r => {
    const action = new URL(r.request().url()).searchParams.get('action');
    if (action === 'status') return r.fulfill({json:{connected:true, authorized:true, calendars:[{id:'c', summary:'가상 업무', primary:true, selected:true, accessRole:'owner'}, {id:'p', summary:'가상 개인', selected:true, accessRole:'owner'}]}});
    if (action === 'events') return r.fulfill({json:{connected:true, authorized:true, events:EVENTS}});
    return r.fallback();
  });
  await page.route(`${SB}/rest/v1/app_notes**`, r => {
    const q = new URL(r.request().url()).searchParams, kind = q.get('kind');
    // 줄을 눌렀을 때 '아직 있는가' 읽기
    if (r.request().method() === 'GET' && (q.get('select') || '').startsWith('id') && q.get('limit') === '1' && /^eq\.a[12]0{6}-/.test(q.get('id') || '')) return r.fulfill({json:[{id:q.get('id').slice(3)}]});
    if (r.request().method() === 'GET' && q.get('occurred_at') && kind === 'eq.note') return r.fulfill({json:[{id:'a1000000-0000-4000-8000-000000000001', title:'가상 그날 노트', raw_text:'', occurred_at:at('16:00'), metadata:{}}]});
    if (r.request().method() === 'GET' && q.get('occurred_at') && kind === 'eq.basket') return r.fulfill({json:[{id:'a2000000-0000-4000-8000-000000000001', raw_text:'가상 업데이트 줄', occurred_at:at('09:00'), attachments:[], metadata:{}}]});
    return r.fallback();
  });
};
const work = page => panel(page).locator('h3:has-text("그날 업무 기록") + ul.rr-work > li');
const personal = page => panel(page).locator('h3:has-text("그날 일정") + ul.rr-work > li');

for (const [size, viewport] of [['PC 1280', {width:1280, height:900}], ['폰 412', {width:412, height:900}]]) test.describe(size, () => {
  test.use({viewport, hasTouch:viewport.width < 1000});
  for (const [name, query] of PERIODS) test(`${name}: 업무 캘린더가 아닌 일정은 '그날 일정'으로 따로, 취소·연기는 흐리게`, async ({page}) => {
    const {seen} = await openReviewHome(page, {query:`?view=review&rp=${query}`, beforeLoad:records(page, '가상 업무')});
    await ready(page); await cell(page, D13).click();
    await expect(personal(page)).toHaveText([/가상 개인 약속/, /가상 저녁/]);
    await expect(work(page).filter({hasText:'가상 업무 회의 준비'})).toHaveCount(1);
    await expect(work(page).filter({hasText:'가상 개인'})).toHaveCount(0);
    await expect(panel(page).locator('h3', {hasText:'그날 일정'})).toHaveText('그날 일정 2');
    await expect(panel(page).locator('.rr-work li.is-off')).toHaveText([/\(취소\) 가상 업무 방문/, /\(연기\)/]);
    const opacity = text => panel(page).locator('.rr-work li', {hasText:text}).evaluate(e => Number(getComputedStyle(e).opacity));
    expect(await opacity('(취소)')).toBeLessThan(await opacity('회의 준비'));
    expect(seen.errors).toEqual([]);
  });

  test('업무 캘린더 설정이 없으면 모든 일정이 업무 기록', async ({page}) => {
    await openReviewHome(page, {query:'?view=review&rp=week.2026-12-13', beforeLoad:records(page, '')});
    await ready(page); await cell(page, D13).click();
    await expect(work(page).filter({hasText:'가상 개인 약속'})).toHaveCount(1);
    await expect(panel(page).locator('h3', {hasText:'그날 일정'})).toHaveCount(0);
  });

  test('업무 기록 줄 누르기: 원래 기록이 열리고, 닫으면 펼친 날·스크롤·쓰던 답이 그대로', async ({page}) => {
    const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01', beforeLoad:records(page, '가상 업무')});
    await ready(page);
    await view(page).locator('[data-rr-answer]').first().click();
    const answer = view(page).locator('.rr-answer-form textarea');
    await answer.fill('가상 답 쓰는 중');
    await cell(page, D13).click();
    const line = text => panel(page).locator('.rr-line', {hasText:text});
    await expect(line('가상 업무 회의 준비')).toBeVisible();
    await line('가상 업무 회의 준비').scrollIntoViewIfNeeded();
    const y = () => page.evaluate(() => Math.round(scrollY));
    let before = await y();
    await line('가상 업무 회의 준비').focus(); await page.keyboard.press('Enter');
    await expect(page.locator('#ciGoogleModal')).toBeVisible({timeout:20000});
    await page.keyboard.press('Escape');
    await expect(page.locator('#ciGoogleModal')).toBeHidden();
    await expect(line('가상 업무 회의 준비')).toBeFocused();
    expect(await y()).toBe(before);
    for (const [text, to] of [['가상 그날 노트', 'basket'], ['가상 업데이트 줄', 'basket']]) {
      await line(text).scrollIntoViewIfNeeded(); before = await y();
      await line(text).click();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe(to);
      await page.goBack();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('review');
      await expect(panel(page)).toHaveAttribute('data-rr-day-panel', D13);
      await expect.poll(async () => Math.abs(await y() - before)).toBeLessThanOrEqual(2);
      await expect(answer).toHaveValue('가상 답 쓰는 중');
    }
    expect(seen.errors).toEqual([]);
  });
});

// 줄을 읽은 뒤 원래 기록이 지워진 경우: 한 줄 알리고 돌아보기에 그대로 있는다.
const MEETING = 'a3000000-0000-4000-8000-000000000001', ORG = 'a4000000-0000-4000-8000-000000000001', ORG_UPDATE = 'a5000000-0000-4000-8000-000000000001';
const gone = page => async () => {
  await records(page, '')();
  const list = (table, rows) => page.route(`${SB}/rest/v1/${table}?**`, r => {
    if (r.request().method() !== 'GET') return r.fallback();
    const q = new URL(r.request().url()).searchParams;
    return r.fulfill({json:q.has('day_none') || q.get('id')?.startsWith('eq.') ? [] : rows});
  });
  await list('app_meetings', [{id:MEETING, title:'가상 지운 회의', meeting_at:at('13:00')}]);
  await list('app_suborganizations', [{id:ORG, name:'가상지부', active:true}]);
  await list('app_suborganization_updates', [{id:ORG_UPDATE, organization_id:ORG, occurred_at:at('14:00'), raw_text:'가상 지운 조직 기록', detail_text:''}]);
  await page.route(`${SB}/rest/v1/app_notes**`, r => {
    const q = new URL(r.request().url()).searchParams;
    return r.request().method() === 'GET' && q.get('id')?.startsWith('eq.') ? r.fulfill({json:[]}) : r.fallback();
  });
};
for (const [size, viewport] of [['PC 1280', {width:1280, height:900}], ['폰 412', {width:412, height:900}]]) test.describe(size, () => {
  test.use({viewport, hasTouch:viewport.width < 1000});
  test('지워진 회의·조직 기록·노트·업데이트를 누르면 알리고 돌아보기에 머문다', async ({page}) => {
    const {seen} = await openReviewHome(page, {query:'?view=review&rp=week.2026-12-13', beforeLoad:gone(page)});
    await ready(page); await cell(page, D13).click();
    for (const text of ['가상 지운 회의', '가상 지운 조직 기록', '가상 그날 노트', '가상 업데이트 줄']) {
      const line = panel(page).locator('.rr-line', {hasText:text});
      await line.click();
      const notice = page.locator('.kptu-notice');
      await expect(notice).toContainText('원래 기록이 없어요');
      await expect(notice).not.toContainText('메모');
      expect(await page.evaluate(() => window.KPTURouter.current)).toBe('review');
      await expect(panel(page)).toHaveAttribute('data-rr-day-panel', D13);
      await page.evaluate(async () => (await import('./small-notice.js')).hideSmallNotices());
      await expect(page.locator('.kptu-notice:visible')).toHaveCount(0);
    }
    expect(seen.errors).toEqual([]);
  });
});
