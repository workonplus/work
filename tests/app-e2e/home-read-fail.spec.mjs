import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

// 요청 4823: 홈 '오늘 일정'(과 할 일·기억할 것) 읽기가 실패해도 빈칸·'없음'으로 보이지 않는다.
// - 이 기기에 일정 저장본(일정 화면이 남기는 주인별 사본)이 있으면 먼저 보이고, 못 읽으면 그 줄 그대로 + '새로 불러오지 못했어요 · 마지막 확인' + [다시].
// - 저장본이 없으면 기다림 → '불러오지 못했어요' + [다시]. '없음'은 다 읽고 정말 없을 때만.
// - 답이 없는 요청은 한 번만 기다린다(미리 보낸 요청의 시간 초과 뒤 같은 요청을 또 끝까지 기다리지 않음).
// 시계는 2026-10-06 10:00(한국)로 고정(home-entry). 시간 초과(runtime-client.js 15초)는 기다리지 않고 시험이 부를 때(expire) 한꺼번에 끝낸다 —
// 기계가 느려도 '아직 읽는 중'과 '시간 초과 뒤'가 섞이지 않는다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const COPY_KEY = 'kptu_owner_cache:calendar-events-v1:home-test';
const ev = (id, title, hour, day = '2026-10-06') => ({id, title, start: `${day}T${String(hour).padStart(2, '0')}:00:00+09:00`, end: `${day}T${String(hour + 1).padStart(2, '0')}:00:00+09:00`, calendarId: 'c', allDay: false});
// 일정 화면이 남긴 10월 달력(9/27~11/1) 저장본, 09:12에 확인.
const savedCopy = (events, selected = ['c']) => {
  const s = Date.parse('2026-09-27T00:00:00+09:00'), e = Date.parse('2026-11-01T00:00:00+09:00');
  return {version: 1, owner: 'home-test', status: {connected: true, selected: ['c'], calendars: [{id: 'c', backgroundColor: '#336699'}], colors: {}},
    ranges: {[['home-test', selected.join(','), new Date(s).toISOString(), new Date(e).toISOString()].join('|')]: {at: Date.parse('2026-10-06T09:12:00+09:00'), s, e, events, eventColors: {}}}};
};
const schedule = page => page.locator('[data-journal-schedule]'), tasksCell = page => page.locator('[data-journal-tasks]');
const eventLines = page => schedule(page).locator('.journal-events .journal-event-title');
const failLine = page => schedule(page).locator('.journal-schedule-body [data-journal-failed]');
const none = page => schedule(page).locator('[data-journal-events-empty]');

// mode: 'hang'(답 없음) | 'error'(500) | 'ok'. week: 그 주 일정 요청 수.
async function open(page, {copy = null, ...init} = {}) {
  const state = {events: 'ok', tasks: 'ok', list: [ev('now', '새로 읽은 일정', 14)], extra: {}, week: 0, status: 0, remind: 'ok', errors: [], ...init};
  page.on('pageerror', e => state.errors.push(e.message));
  await openHome(page, {beforeLoad: async () => {
    await page.addInitScript(({copy, key}) => {
      if (copy && !sessionStorage.getItem('seeded')) { localStorage.setItem(key, JSON.stringify(copy)); sessionStorage.setItem('seeded', '1'); }
      // 15초 시간 한도는 스스로 흐르지 않고 __EXPIRE__()를 부를 때 끝난다(끝난 요청의 한도는 clearTimeout으로 빠진다).
      const real = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window), limits = new Map(); let next = 1e9;
      window.setTimeout = (fn, ms, ...rest) => { if (ms !== 15000) return real(fn, ms, ...rest); limits.set(++next, fn); return next; };
      window.clearTimeout = id => { if (!limits.delete(id)) clear(id); };
      window.__EXPIRE__ = () => { const fns = [...limits.values()]; limits.clear(); for (const fn of fns) fn(); };
      // 그려진 글을 모두 적는다 — 잠깐이라도 '없음'이 떴는지 본다.
      window.__NONE_SEEN__ = 0;
      new MutationObserver(() => { if (document.querySelector('[data-journal-schedule] [data-journal-events-empty]')) window.__NONE_SEEN__++; }).observe(document, {childList: true, subtree: true});
    }, {copy, key: COPY_KEY});
    await page.route(`${SB}/functions/v1/google-calendar?*`, async route => {
      const q = new URL(route.request().url()).searchParams, action = q.get('action');
      if (action === 'status') { state.status++; return route.fallback(); }
      if (action !== 'events') return route.fallback();
      const min = Date.parse(q.get('timeMin')), max = Date.parse(q.get('timeMax'));
      if (max - min === 7 * 86400000) state.week++;
      if (state.events === 'hang') return; // 답하지 않는다(브라우저 쪽 시간 초과로 끝남)
      if (state.events === 'error') return route.fulfill({status: 500, json: {error: 'QA failure'}});
      return route.fulfill({json: {events: state.list.filter(e => Date.parse(e.start) < max && Date.parse(e.end) > min), eventColors: {}, ...state.extra}});
    });
    await page.route(`${SB}/functions/v1/google-tasks?*`, route => state.tasks === 'hang' ? undefined
      : state.tasks === 'error' ? route.fulfill({status: 500, json: {error: 'QA failure'}}) : route.fallback());
    await page.route(`${SB}/rest/v1/app_notes?*`, route => state.remind === 'error' && /metadata->>\w+=eq\.true&select=id,title,doc/.test(decodeURIComponent(route.request().url()))
      ? route.fulfill({status: 500, json: {message: 'QA failure'}}) : route.fallback());
  }});
  return state;
}

const expire = page => page.evaluate(() => window.__EXPIRE__());
const reading = page => schedule(page).locator('[data-journal-sheet-wait]');

for (const width of [412, 1280]) test.describe(`${width}px`, () => {
  test.use({viewport: {width, height: 900}});

  test('일정 요청이 답이 없고 저장본이 있으면: 저장된 일정이 먼저 보이고, 실패 줄과 [다시], 누르면 새 일정', async ({page}) => {
    const state = await open(page, {events: 'hang', copy: savedCopy([ev('old', '저장된 일정', 9), ev('other', '다른 날 일정', 9, '2026-10-09')])});
    await expect(eventLines(page)).toHaveText(['저장된 일정']);
    await expect(failLine(page)).toHaveCount(0); // 아직 읽는 중
    await expire(page);
    await expect(failLine(page)).toHaveText('일정을 새로 불러오지 못했어요 · 마지막 확인 09:12 다시');
    await expect(eventLines(page)).toHaveText(['저장된 일정']);
    expect(state.week, '같은 일정 요청은 한 번만').toBe(1);
    state.events = 'ok';
    await failLine(page).getByRole('button', {name: '다시'}).click();
    await expect(eventLines(page)).toHaveText(['새로 읽은 일정']);
    await expect(failLine(page)).toHaveCount(0);
    expect(state.week).toBe(2);
    expect(await page.evaluate(() => window.__NONE_SEEN__)).toBe(0);
    expect(state.errors).toEqual([]);
  });

  test('일정 요청이 답이 없고 저장본도 없으면: 없음이 아니라 실패 줄과 [다시], 누르면 나온다', async ({page}) => {
    const state = await open(page, {events: 'hang'});
    await expect(reading(page)).toBeAttached();
    await expire(page);
    await expect(failLine(page)).toHaveText('일정을 불러오지 못했어요. 한 줄은 그대로 쓸 수 있어요. 다시');
    expect(state.week, '같은 일정 요청은 한 번만').toBe(1);
    await expect(none(page)).toHaveCount(0);
    await expect(schedule(page).locator('[data-journal-events-count]')).toHaveText('');
    state.events = 'ok';
    await failLine(page).getByRole('button', {name: '다시'}).click();
    await expect(eventLines(page)).toHaveText(['새로 읽은 일정']);
    expect(await page.evaluate(() => window.__NONE_SEEN__)).toBe(0);
    expect(state.errors).toEqual([]);
  });

  test('일정이 정말 없으면 없음(실패 줄 없음), 저장본에만 있던 일정은 새 답이 오면 사라진다', async ({page}) => {
    const state = await open(page, {list: [], copy: savedCopy([ev('old', '지워진 일정', 9)])});
    await expect(none(page)).toHaveText('없음');
    await expect(eventLines(page)).toHaveCount(0);
    await expect(failLine(page)).toHaveCount(0);
    await expect(schedule(page).locator('[data-journal-events-count]')).toHaveText('0');
    expect(state.week).toBe(1);
  });

  test('캘린더 일부를 못 읽어 오늘 줄이 비면 없음이 아니라 일부를 못 불러왔다고 보인다', async ({page}) => {
    // 그 주 다른 날에는 일정이 있어 답 자체는 비어 있지 않다.
    await open(page, {list: [ev('fri', '다른 날 일정', 9, '2026-10-09')], extra: {warning: '일부 캘린더를 불러오지 못했습니다(1/2)', failedCalendars: [{calendarId: 'x', error: 'x'}]}});
    await expect(failLine(page)).toHaveText('일정 일부를 불러오지 못했어요. 한 줄은 그대로 쓸 수 있어요. 다시');
    await expect(none(page)).toHaveCount(0);
  });

  test('보던 화면을 다시 읽다 실패해도 일정·할 일 줄은 그대로 있고 실패 줄이 붙는다', async ({page}) => {
    const state = await open(page);
    await expect(eventLines(page)).toHaveText(['새로 읽은 일정']);
    await expect(tasksCell(page).getByText('오늘 항목', {exact: true})).toBeVisible();
    state.events = 'error'; state.tasks = 'error';
    await page.evaluate(() => window.KPTUDeferredFeatures.openView('calendar'));
    await expect(page.locator('#calendarView')).toBeVisible();
    await page.evaluate(() => window.KPTUDeferredFeatures.openView('home'));
    await expect(failLine(page)).toHaveText(/^일정을 새로 불러오지 못했어요 · 마지막 확인 10:00 다시$/);
    await expect(eventLines(page)).toHaveText(['새로 읽은 일정']);
    await expect(tasksCell(page).locator('[data-journal-failed]')).toHaveText(/^할 일을 새로 불러오지 못했어요 · 마지막 확인 10:00 다시$/);
    await expect(tasksCell(page).getByText('오늘 항목', {exact: true})).toBeVisible();
    state.tasks = 'ok';
    await tasksCell(page).locator('[data-journal-retry="tasks"]').click();
    await expect(tasksCell(page).locator('[data-journal-failed]')).toHaveCount(0);
    expect(state.errors).toEqual([]);
  });

  test('할 일이 답이 없어도 다 받은 일정은 바로 보이고, 못 한 것은 없음이 아니라 못 불러옴', async ({page}) => {
    const state = await open(page, {tasks: 'hang'});
    await expect(eventLines(page)).toHaveText(['새로 읽은 일정']);
    await expect(tasksCell(page).locator('[data-journal-failed]')).toHaveCount(0); // 할 일은 아직 기다리는 중
    const missed = schedule(page).locator('[data-sheet-row="missed"]');
    await expire(page);
    await expect(tasksCell(page).locator('[data-journal-failed]')).toBeVisible();
    await expect(missed.locator('[data-sheet-count]')).toHaveText('불러오지 못했어요');
    await expect(tasksCell(page).locator('[data-wait-empty]')).toHaveCount(0);
    state.tasks = 'ok';
    await tasksCell(page).locator('[data-journal-retry="tasks"]').click();
    await expect(missed.locator('[data-sheet-count]')).toHaveText('1');
    expect(state.errors).toEqual([]);
  });

  test('기억할 것을 못 읽으면 줄이 사라지거나 없음이 되지 않고 못 불러옴 + [다시]', async ({page}) => {
    const state = await open(page, {remind: 'error'});
    const row = schedule(page).locator('[data-sheet-row="remind"]');
    await expect(row.locator('[data-sheet-count]')).toHaveText('불러오지 못했어요 다시');
    state.remind = 'ok';
    await row.getByRole('button', {name: '다시'}).click();
    await expect(row.locator('.wait-fail')).toHaveCount(0);
    expect(await row.evaluate(el => el.open)).toBe(false);
  });
});
