import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {ANDROID, phonePhotosFixture, openPhotos} from './helpers/phone-photos-fixture.mjs';

// 요청 5426 화면 점검에서 나온 고장: ① 달력 날짜 창 넘침 ② PC 조직 상세가 늦게 밀림 ③ 읽기 하나가 막히면 조직 목록 전체가 안 뜸
// ④ 폰 사진 머리 줄 글자 잘림 ⑤ 저장한 글에서 고른 아래 탭이 가려짐 ⑥ 주간 보고가 연 뒤 여러 번 바뀜. (⑦ 폴더 개수는 note-board-folder-count.spec.mjs)
// 이름·글은 모두 지어낸 값, 가짜 서버만.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const wait = ms => new Promise(done => setTimeout(done, ms));
const LONG = '가나다라마바사아자차 카타파하 '.repeat(8);

// ---------- ① ----------
for (const width of [412, 690, 884, 1280]) test(`① 달력 날짜 창: 일기 미리보기·일정·할 일 글이 길어도 창 안 ${width}`, async ({page}) => {
  await page.setViewportSize({width, height: 860});
  await openHome(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes' && u.search.includes('kind=eq.diary'), r => r.fulfill({json: [
    {id: '00000000-0000-4000-8000-000000000101', workspace_id: 'w', kind: 'diary', journal_day: '2026-10-03', raw_text: LONG, title: '', doc: null, attachments: [], metadata: {}, updated_at: '2026-10-03T01:00:00Z', created_at: '2026-10-03T01:00:00Z'}]}));
  await page.evaluate(() => window.KPTURouter.go('calendar'));
  await expect(page.locator('#calendarView')).toBeVisible();
  for (const kinds of [['diary'], ['diary', 'google', 'task']]) {
    await page.evaluate(({kinds, LONG}) => window.KPTUCalendarDayOverflow.open(new Date('2026-10-03T03:00:00Z'), [
      {source: 'google', id: 'g1', title: LONG, start: '2026-10-03T01:00:00Z', end: '2026-10-03T02:00:00Z', color: '#aabbcc', text: '#000000'},
      {source: 'task', id: 't1', title: LONG, date: '2026-10-03'}].filter(e => kinds.includes(e.source))), {kinds, LONG});
    await expect(page.locator('#calendarDayDiary .diary-day-preview')).toBeVisible();
    const over = await page.locator('#calendarDayModal .kptu-day-card').evaluate(card => {
      const right = card.getBoundingClientRect().right, out = card.scrollWidth > card.clientWidth + 1 ? [`창 ${card.scrollWidth}/${card.clientWidth}`] : [];
      for (const el of card.querySelectorAll('section, button')) if (el.getClientRects().length && el.getBoundingClientRect().right > right + 1) out.push(el.id || el.className);
      return out;
    });
    expect([kinds.join(), over]).toEqual([kinds.join(), []]);
  }
});

// ---------- 조직(②·③) ----------
const stamp = '2026-09-15T01:00:00Z', owner = 'home-test';
const orgs = ['가', '나', '다'].map((n, i) => ({id: `o${i}`, workspace_id: 'w', name: `합성 ${n} 지부`, active: true, created_by: owner, updated_at: stamp}));
async function orgServer(page) {
  const table = name => u => u.origin === SB && u.pathname === `/rest/v1/${name}`;
  await page.route(table('app_suborganizations'), r => { const id = new URL(r.request().url()).searchParams.get('id'); return r.fulfill({json: id ? orgs.filter(o => 'eq.' + o.id === id) : orgs}); });
  await page.route(table('app_suborganization_assignees'), r => r.fulfill({json: new URL(r.request().url()).searchParams.get('user_id') ? [{user_id: owner}] : orgs.map(o => ({organization_id: o.id, user_id: owner}))}));
  await page.route(table('app_suborganization_updates'), r => { const q = new URL(r.request().url()).searchParams, id = q.get('organization_id') || '', at = Number(q.get('offset') || 0);
    const rows = Array.from({length: 6}, (_, i) => ({id: 'u' + i, organization_id: 'o0', raw_text: '합성 기록 ' + i, detail_text: null, occurred_at: `2026-09-${28 - i}T01:00:00Z`}));
    return r.fulfill({json: rows.filter(u => id.includes(u.organization_id)).slice(at)}); });
}
const listRow = page => page.locator('#soOrganizationList [data-so-org]').first();

for (const width of [884, 1280]) test(`② 조직 관리 오른쪽 상세: 처음 보인 칸들의 자리가 자료가 다 온 뒤에도 그대로 ${width}`, async ({page}) => {
  await page.setViewportSize({width, height: 860});
  await openHome(page);
  await orgServer(page);
  // 읽기마다 다르게 늦는다(0.1~0.6초): 전에는 쟁의 단계·지금·입력칸·기록이 온 차례대로 끼어들며 아래를 밀었다.
  await page.route(SB + '/rest/v1/**', async r => { const u = new URL(r.request().url()); let h = 7; for (const c of u.pathname + u.search.slice(0, 60)) h = (h * 31 + c.charCodeAt(0)) % 9973; await wait(100 + h % 500); await r.fallback(); });
  await page.evaluate(() => {
    const seen = window.__orgTops = [];
    const tick = () => {
      const at = s => { const el = document.querySelector(s); return el?.getClientRects().length ? Math.round(el.getBoundingClientRect().top) : null; };
      const now = ['#wdStage', '#wdNow', '#wdInbox', '#wdLog', '#wdTasks'].map(s => `${s} ${at(s)}`).join(' ');
      if (at('#wdTasks') !== null && seen.at(-1) !== now) seen.push(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.KPTURouter.go('team');
  });
  await expect(page.locator('#wdUpdates [data-wd-up]')).toHaveCount(6);
  await expect(page.locator('#wdStage select')).toBeVisible();
  await expect(page.locator('#wdNow [data-now-skel]')).toHaveCount(0);
  await expect(page.locator('#wdWait')).toBeHidden();
  const tops = await page.evaluate(() => window.__orgTops);
  expect(tops.length, tops.join('\n')).toBe(1);
});

// 폰의 아래 창: 읽는 동안 절반 높이였다가 다 읽으면 커지던 튐(RC5-01). 기록이 많은 조직과 하나도 없는 조직 모두 처음 높이가 끝 높이다.
for (const width of [344, 412]) for (const at of [0, 1]) test(`② 조직 상세 아래 창: 여는 순간부터 끝까지 같은 높이 ${width} ${at ? '빈 조직' : '기록 있는 조직'}`, async ({page}) => {
  await page.setViewportSize({width, height: 860});
  await openHome(page);
  await orgServer(page);
  await page.evaluate(() => window.KPTURouter.go('team'));
  const row = page.locator(`#soOrganizationList [data-so-org]`).nth(at);
  await expect(row).toBeVisible();
  await page.route(SB + '/rest/v1/**', async r => { await wait(400); await r.fallback(); });
  await page.evaluate(() => {
    const seen = window.__orgBox = [];
    const tick = () => {
      const card = document.querySelector('#wdModal:not(.hidden) .modal-card');
      if (card?.getClientRects().length) { const now = `${card.offsetTop} ${card.offsetHeight}`; if (seen.at(-1) !== now) seen.push(now); if (!document.querySelector('#wdWait').hidden) window.__orgWaited = true; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await row.click();
  await expect(page.locator('#wdTasks')).toBeVisible();
  await expect(page.locator('#wdNow [data-now-skel]')).toHaveCount(0);
  if (!at) await expect(page.locator('#wdUpdates [data-wd-up]')).toHaveCount(6);
  expect(await page.evaluate(() => window.__orgWaited)).toBe(true);
  const boxes = await page.evaluate(() => window.__orgBox);
  expect(boxes.length, boxes.join('\n')).toBe(1);
});

test('② 조직 상세를 못 읽으면 빈 칸들 대신 실패 한 줄과 [다시], 누르면 다시 읽는다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 860});
  await openHome(page);
  await orgServer(page);
  let broken = true;
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_suborganization_timeline', r => broken ? r.fulfill({status: 400, json: {message: '가짜 실패'}}) : r.fulfill({json: []}));
  await page.evaluate(() => window.KPTURouter.go('team'));
  const retry = page.locator('#wdState [data-wd-open-retry]');
  await expect(retry).toBeVisible({timeout: 10000});
  await expect(page.locator('#wdTasks')).toBeHidden();
  broken = false;
  await retry.click();
  await expect(page.locator('#wdUpdates [data-wd-up]')).toHaveCount(6);
  await expect(page.locator('#wdState')).toHaveText('');
});

// ---------- ③ ----------
test('③ 조직 목록은 사람 이름 읽기를 기다리지 않는다(이름 읽기가 막히거나 실패해도 뜬다)', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 860});
  await openHome(page);
  await orgServer(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_profiles' && u.searchParams.get('select') === 'user_id,display_name', () => {}); // 답하지 않는다
  await page.evaluate(() => window.KPTURouter.go('team'));
  await expect(listRow(page)).toBeVisible({timeout: 5000});
});
test('③ 읽기 하나가 서버 줄에서 막히면 여벌 읽기의 답으로, 한 번 실패하면 바로 다시 읽어 뜬다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 860});
  await openHome(page);
  await orgServer(page);
  const asked = {app_suborganizations: 0, app_suborganization_assignees: 0};
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_suborganizations' && !u.searchParams.get('id'), r => (++asked.app_suborganizations === 1 ? undefined : r.fallback())); // 첫 물음은 끝내 답이 없다
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_suborganization_assignees' && !u.searchParams.get('user_id'), r => (++asked.app_suborganization_assignees === 1 ? r.fulfill({status: 500, json: {message: 'canceling statement due to statement timeout'}}) : r.fallback()));
  await page.evaluate(() => window.KPTURouter.go('team'));
  await expect.poll(() => asked.app_suborganizations).toBeGreaterThan(1); // 3초 뒤 여벌
  await expect(listRow(page)).toBeVisible();
  await expect(page.locator('#teamView [data-wait-fail]')).toHaveCount(0);
});

// ---------- ④ ----------
test.describe('④ 폰 사진 머리 줄', () => {
  test.use({userAgent: ANDROID});
  for (const width of [390, 412, 690]) for (const wide of [false, true]) test(`이름과 고르기 상자 글자가 어떤 보기·거르기에서도 잘리지 않고 한 줄 안 ${width}${wide ? ' · 넓은 글꼴' : ''}`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await phonePhotosFixture(page, {app: true});
    await openPhotos(page, width);
    const view = page.locator('[data-photos-view]'), filter = page.locator('[data-photos-filter]');
    await expect(view).toBeVisible();
    await expect(page.locator('#photosRoot [data-photos-open]').first()).toBeVisible();
    const look = () => page.evaluate(() => {
      const line = document.querySelector('#appView > .mobile-shell-header'), name = line.querySelector(':scope > [data-mobile-view-name]'), out = [];
      if (name.scrollWidth > name.clientWidth) out.push(`이름 ${name.clientWidth}/${name.scrollWidth}`);
      for (const el of line.querySelectorAll('select')) {
        if (!el.getClientRects().length) continue;
        const cs = getComputedStyle(el), pen = document.createElement('canvas').getContext('2d'); pen.font = cs.font;
        const need = pen.measureText(el.selectedOptions[0].text).width, has = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        if (need > has + 1) out.push(`${el.selectedOptions[0].text} ${has}/${Math.round(need)}`);
      }
      const end = Math.max(...[...line.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.getBoundingClientRect().right));
      if (end > innerWidth) out.push(`줄 밖 ${Math.round(end)}`);
      return out;
    });
    const values = sel => sel.locator('option').evaluateAll(list => list.map(o => o.value));
    if (wide) { // 폰마다 글꼴 폭이 조금 다르다: 상자가 몇 px씩 더 넓어도
      await page.addStyleTag({content: '#appView [data-sf-tools="photos"] > select{letter-spacing:1px}'});
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    }
    for (const v of await values(view)) {
      await view.selectOption(v);
      await expect(view).toHaveValue(v);
      for (const f of v === 'all' ? await values(filter) : [null]) {
        if (f) { await filter.selectOption(f); await expect(filter).toHaveValue(f); }
        await expect.poll(look, {message: `${v} ${f || ''}`}).toEqual([]);
      }
      if (v === 'all') await filter.selectOption('all');
    }
  });
});

// ---------- ⑤ ----------
for (const [view, name] of [['reading', '저장한 글'], ['outside', '읽을 거리']]) for (const spacing of [0, 3]) test(`⑤ 노트 아래 막대: 고른 탭 '${name}'이 화면 안에 다 보인다(글자 사이 ${spacing}px 더 넓은 글꼴)`, async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  await openHome(page);
  await page.addStyleTag({content: `#appView .rd-bar button.ds-seg-btn{letter-spacing:${spacing}px}`});
  await page.evaluate(v => window.KPTURouter.go(v), view);
  for (const width of [412, 344, 360, 690]) {
    await page.setViewportSize({width, height: 900});
    const picked = page.locator('.rd-bar:visible [aria-pressed="true"]');
    await expect(picked).toHaveText(name);
    await expect.poll(() => picked.evaluate((el, spacing) => {
      const r = el.getBoundingClientRect(), text = document.createRange(); text.selectNodeContents(el); const t = text.getBoundingClientRect();
      const seen = [r.left + 2, r.right - 2].every(x => el.contains(document.elementFromPoint(x, r.top + r.height / 2)));
      return r.left >= 0 && r.right <= innerWidth && t.left >= r.left - .5 && t.right <= r.right + spacing + .5 && seen;
    }, spacing), {message: `${name} ${width}`}).toBe(true);
  }
});

// ---------- ⑥ ----------
for (const width of [412, 1280]) test(`⑥ 주간 보고를 처음 열면 장·표가 한 번에 그려지고 자리가 바뀌지 않는다 ${width}`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  await openHome(page, {query: '?view=weekly', beforeLoad: async () => {
    await page.route(SB + '/**', async r => { const u = new URL(r.request().url()); let h = 5; for (const c of u.pathname + u.search.slice(0, 80)) h = (h * 31 + c.charCodeAt(0)) % 9973; await wait(60 + h % 500); await r.fallback(); });
    await page.addInitScript(() => {
      const seen = window.__weekTops = [];
      const tick = () => {
        const parts = [...document.querySelectorAll('[data-journal-weekly] [data-journal-weekly], [data-journal-weekly] [data-journal-weekly-chapter]')].filter(el => el.getClientRects().length);
        const now = parts.map(el => Math.round(el.getBoundingClientRect().top + scrollY)).join(' ');
        // 절 제목('내 양식' 글)이 온 뒤까지 본다. 그 뒤 바탕 파일을 열며 채우는 칸은 이 시험 몫이 아니다.
        if (parts.length && !window.__weekDone && seen.at(-1) !== now) seen.push(now);
        if (parts.length && !document.querySelector('[data-journal-weekly] :is(h4,h5)[aria-busy]')) window.__weekDone = true;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }});
  await expect.poll(() => page.evaluate(() => !!window.__weekDone), {timeout: 14000}).toBe(true);
  const seen = await page.evaluate(() => window.__weekTops);
  expect(seen.length, seen.join('\n')).toBe(1);
});
