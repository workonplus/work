import { test, expect } from '@playwright/test';
import { asUser } from './helpers/session-login.mjs';
import { openHome, OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';
import { fingerIfPhone } from './helpers/finger.mjs';
import { fingerScroll } from './helpers/finger-scroll.mjs';
// DAY-타임라인(요청 #4520): 하루 기록 그날 상세의 [글｜그날 줄] 탭(app/diary-day-lines.js). 지어낸 서버만 쓴다(가상지부·가상 공동방).
// 시계는 2026-10-06 10:00 KST. 읽기 함수 app_day_lines의 답은 서버가 이미 거른 모양(꺼진 종류는 off에 이름만, S2 원장은 more 없음)이다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const LINES = {
  '2026-10-05': { day: '2026-10-05', off: ['call'], lines: [
    { at: null, kind: 'diary', sub: null, ref: '2026-10-05', title: '가상 하루 기록 첫 줄', more: null, s2: false },
    { at: null, kind: 'ledger', sub: 'decision', ref: 'L1', title: '가상 결정 하나', more: '결정 요지 글', s2: false },
    { at: null, kind: 'ledger', sub: 'commitment', ref: 'L2', title: '가려진 약속 제목', more: null, s2: true },
    { at: '2026-10-05T00:30:00Z', kind: 'note', sub: null, ref: 'n1', title: '가상 노트 제목', more: null, s2: false },
    { at: '2026-10-05T02:00:00Z', kind: 'telegram', sub: 'room', ref: 'room-1', title: '가상 공동방 — 그날 요약 한 줄', more: '요약 전체 글', s2: false },
    ...Array.from({ length: 24 }, (_, i) => ({ at: `2026-10-05T${String(3 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 10).padStart(2, '0')}:00Z`, kind: 'update', sub: null, ref: `u${i}`, title: `가상 업데이트 ${i + 1}`, more: null, s2: false })),
  ] },
};
const EVENTS = [
  { id: 'ev1', title: '가상 일정', start: '2026-10-05T10:00:00+09:00', end: '2026-10-05T11:00:00+09:00', calendarId: 'c' },
  { id: 'ev2', title: '종일 가상 일정', start: '2026-10-05', end: '2026-10-06', allDay: true, calendarId: 'c' },
];

// 그날 줄은 운영자 작업공간 전용(서버 기능 답에 full_app). full: false = 그 키가 없는 작업공간.
async function fixture(page, { width, hold = false, full = true }) {
  const state = { errors: [], reads: [], release: null };
  page.on('pageerror', e => state.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) state.errors.push(m.text()); });
  await page.setViewportSize({ width, height: 900 });
  await fingerIfPhone(page, width);
  if (!full) asUser(page); // 시험 계정은 기본이 전체 기능(full_app)이라, 없는 계정은 따로 밝힌다
  await openHome(page, { features: full ? [...OPERATOR_MENU_FEATURES, 'full_app'] : OPERATOR_MENU_FEATURES });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/google-calendar', r => {
    if (new URL(r.request().url()).searchParams.get('action') !== 'events') return r.fallback();
    return r.fulfill({ json: { events: EVENTS } });
  });
  const held = hold ? new Promise(done => { state.release = done; }) : null;
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_day_lines', async r => {
    const body = r.request().postDataJSON();
    state.reads.push(body);
    if (held && state.reads.length === 1) await held;
    return r.fulfill({ json: LINES[body.p_day] || { day: body.p_day, off: ['call'], lines: [] } });
  });
  return state;
}
async function openDiary(page, width) {
  if (width <= 760) {
    await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();
    await expect(page.locator('#calendarView')).toBeVisible();
    await page.locator('#calendarView .schedule-switch [data-view="diary"]').click();
  } else await page.locator('.app-nav [data-view="diary"]').click();
  await expect(page.locator('#diaryView')).toBeVisible();
  await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월');
}
const cell = (page, day) => page.locator(`#diaryRoot [data-diary-day="${day}"]`);
const readsOf = (state, day) => state.reads.filter(b => b.p_day === day).length;

for (const width of [412, 884, 1280]) {
  test(`그날 줄: 불러오는 중, 시각·종류 글자·한 줄, 서버가 거른 대로만, 종류 줄, 다시 그려도 그대로 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width, hold: true });
    await openDiary(page, width);
    const detail = page.locator('#diaryRoot [data-diary-detail]'), ddl = detail.locator('[data-diary-lines]');
    await cell(page, '2026-10-05').click();
    // 탭은 글이 먼저. [그날 줄]을 누르면 그 칸만 보인다(사진·글 자리 없음).
    await expect(detail.locator('[data-diary-tab="text"]')).toHaveAttribute('aria-pressed', 'true');
    await detail.locator('[data-diary-tab="lines"]').click();
    await expect(detail.locator('[data-diary-tab="lines"]')).toHaveAttribute('aria-pressed', 'true');
    // 불러오는 중: 회색 빈 줄(빈 날 글자 없음).
    await expect(ddl.locator('[data-wait]')).toHaveCount(1);
    await expect(ddl.locator('[data-ddl-empty]')).toHaveCount(0);
    await expect.poll(() => f.reads.length).toBe(1);
    expect(f.reads[0]).toEqual({ p_day: '2026-10-05', p_kinds: null });
    f.release();
    const rows = ddl.locator('[data-ddl-row]');
    await expect(rows).toHaveCount(31);
    await expect(ddl.locator('[data-wait]')).toHaveCount(0);
    // 시각 없는 줄 먼저(하루 → 일정 → 원장), 그다음 시각순. 줄 = 시각 · 종류 글자 · 한 줄.
    await expect(rows.nth(0)).toHaveText('하루가상 하루 기록 첫 줄');
    await expect(rows.nth(1)).toHaveText('일정종일 가상 일정');
    const decision = ddl.locator('[data-ddl-row="ledger:decision:L1"]'), promise = ddl.locator('[data-ddl-row="ledger:commitment:L2"]');
    await expect(rows.nth(2).locator('.ddl-kind')).toHaveText('약속');
    await expect(rows.nth(3).locator('.ddl-kind')).toHaveText('결정');
    await expect(promise.locator('.ddl-title')).toHaveText('가려진 약속 제목');
    await expect(rows.nth(4).locator('.ddl-time')).toHaveText('09:30');
    await expect(rows.nth(4).locator('.ddl-kind')).toHaveText('노트');
    await expect(rows.nth(5).locator('.ddl-time')).toHaveText('10:00');
    await expect(rows.nth(5).locator('.ddl-title')).toHaveText('가상 일정');
    await expect(rows.nth(6).locator('.ddl-title')).toHaveText('가상 공동방 — 그날 요약 한 줄');
    // 서버가 거른 대로만: 꺼진 종류(통화)는 줄도 종류 글자도 없다. S2 원장은 제목만 — 펼칠 것이 없다.
    await expect(ddl.locator('[data-ddl-group="call"]')).toHaveCount(0);
    await expect(ddl.locator('[data-ddl-kind]')).toHaveText(['전체', '하루 1', '일정 2', '원장 2', '메시지 1', '노트 25']);
    await expect(promise.locator('[data-ddl-more]')).toHaveCount(0);
    await expect(promise.locator('.ddl-more')).toHaveCount(0);
    await expect(promise.locator('button')).toHaveCount(0);
    // 원장 줄은 보기만: 누르면 그 자리에서 펼친다(다른 화면으로 가지 않는다).
    await decision.locator('[data-ddl-more]').click();
    await expect(decision.locator('.ddl-more')).toHaveText('결정 요지 글');
    await expect(page.locator('#diaryView')).toBeVisible();
    // 종류 줄: 글자만(알약 아님), 고른 것만 굵게. 하나를 고르면 그 종류만.
    const look = await ddl.locator('[data-ddl-kind="all"]').evaluate(el => { const s = getComputedStyle(el), o = getComputedStyle(el.parentElement.querySelector('[data-ddl-kind="ledger"]')); return { on: Number(s.fontWeight), off: Number(o.fontWeight), radius: parseFloat(s.borderTopLeftRadius), border: parseFloat(o.borderTopWidth), bg: o.backgroundColor }; });
    expect(look.on).toBeGreaterThan(look.off);
    expect(look.radius).toBeLessThanOrEqual(8);
    expect(look.border).toBe(0);
    await ddl.locator('[data-ddl-kind="ledger"]').click();
    await expect(rows).toHaveCount(2);
    await expect(ddl.locator('[data-ddl-kind="ledger"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(decision.locator('.ddl-more')).toBeVisible(); // 펼친 줄은 걸러도 펼친 채
    await ddl.locator('[data-ddl-kind="all"]').click();
    await expect(rows).toHaveCount(31);
    // 가로 넘침 없음.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    // 다시 그리기(달을 다시 읽음)로 줄이 갈리지 않는다: 같은 줄 요소 그대로, 서버를 다시 부르지 않는다.
    await page.evaluate(() => { window.__ddlRow = document.querySelector('#diaryRoot [data-ddl-row]'); return window.KPTUDiary.refresh(); });
    await expect(rows).toHaveCount(31);
    expect(await page.evaluate(() => window.__ddlRow.isConnected && window.__ddlRow === document.querySelector('#diaryRoot [data-ddl-row]'))).toBe(true);

    expect(readsOf(f, '2026-10-05')).toBe(1);
    expect(f.errors).toEqual([]);
  });
}

for (const width of [412, 1280]) {
  test(`그날 줄: 전날·다음 날(‹ ›·← →), 빈 날, 받은 날은 다시 받지 않음, 오늘 뒤로는 안 감, 달 넘어가기 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    await openDiary(page, width);
    const detail = page.locator('#diaryRoot [data-diary-detail]'), ddl = detail.locator('[data-diary-lines]');
    await cell(page, '2026-10-05').click();
    await detail.locator('[data-diary-tab="lines"]').click();
    const rows = ddl.locator('[data-ddl-row]');
    await expect(rows).toHaveCount(31);
    // 전날(‹): 빈 날은 '이 날 기록 없음'(회색 빈 줄과 다른 글자). 일정이 없는 날이라 종류 글자도 없다.
    await ddl.locator('[data-ddl-step="-1"]').click();
    await expect(ddl.locator('[data-ddl-empty]')).toHaveText('이 날 기록 없음');
    await expect(cell(page, '2026-10-04')).toHaveAttribute('aria-pressed', 'true');
    await expect(ddl.locator('[data-ddl-kind]')).toHaveCount(0);
    // 다음 날(→ 키): 이미 받은 날은 다시 받지 않는다.
    await ddl.locator('[data-ddl-step="1"]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(rows).toHaveCount(31);
    await expect(cell(page, '2026-10-05')).toHaveAttribute('aria-pressed', 'true');
    // 그날을 닫았다 다시 열어도(탭은 그대로) 다시 받지 않는다.
    await detail.locator('[data-diary-detail-close]').click();
    await expect(detail).toBeHidden();
    await cell(page, '2026-10-05').click();
    await expect(rows).toHaveCount(31);
    expect(readsOf(f, '2026-10-05')).toBe(1);
    expect(readsOf(f, '2026-10-04')).toBe(1);
    // 오늘에서는 다음 날로 가지 않는다.
    await ddl.locator('[data-ddl-step="1"]').click();
    await expect(cell(page, '2026-10-06')).toHaveAttribute('aria-pressed', 'true');
    await expect(ddl.locator('[data-ddl-step="1"]')).toBeDisabled();
    // 달을 넘어가도 그날 상세는 그대로(9월 30일까지 뒤로).
    for (let i = 0; i < 6; i++) await ddl.locator('[data-ddl-step="-1"]').click();
    await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 9월');
    await expect(cell(page, '2026-09-30')).toHaveAttribute('aria-pressed', 'true');
    await expect(ddl.locator('[data-ddl-empty]')).toHaveText('이 날 기록 없음');
    expect(f.errors).toEqual([]);
  });
}

for (const width of [412, 884, 1280]) {
  test(`그날 줄: 줄을 누르면 원래 화면, 뒤로가기는 그 날 그 줄 자리(다시 받지 않음), 하루 줄은 [글] 탭 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    await openDiary(page, width);
    const detail = page.locator('#diaryRoot [data-diary-detail]'), ddl = detail.locator('[data-diary-lines]');
    await cell(page, '2026-10-05').click();
    await detail.locator('[data-diary-tab="lines"]').click();
    const rows = ddl.locator('[data-ddl-row]');
    await expect(rows).toHaveCount(31);
    // 하루 줄 = 같은 화면의 [글] 탭.
    await rows.nth(0).locator('[data-ddl-open]').click();
    await expect(detail.locator('[data-diary-tab="text"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(ddl).toHaveCount(0);
    await detail.locator('[data-diary-tab="lines"]').click();
    await expect(rows).toHaveCount(31);
    // 아래쪽 줄이 보이게 내린 뒤 노트 줄(맨 위쪽)이 아닌, 화면 아래의 노트 줄을 연다 — 뒤로 오면 그 줄이 화면 안에 있어야 한다.
    const note = ddl.locator('[data-ddl-row="note::n1"]');
    await note.scrollIntoViewIfNeeded();
    await note.locator('[data-ddl-open]').click();
    await expect(page.locator('#basketView')).toBeVisible();
    await expect(page.locator('#diaryView')).toBeHidden();
    await page.goBack();
    await expect(page.locator('#diaryView')).toBeVisible();
    await expect(cell(page, '2026-10-05')).toHaveAttribute('aria-pressed', 'true');
    await expect(detail.locator('[data-diary-tab="lines"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(rows).toHaveCount(31);
    await expect(note).toBeInViewport();
    await expect(note.locator('[data-ddl-open]')).toBeFocused();
    expect(readsOf(f, '2026-10-05')).toBe(1);
    expect(f.errors).toEqual([]);
  });
}

for (const width of [412, 884]) {
  test(`그날 줄: 손가락으로 옆으로 밀면 전날·다음 날(옆 화면으로 넘어가지 않음) ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    await openDiary(page, width);
    const detail = page.locator('#diaryRoot [data-diary-detail]'), ddl = detail.locator('[data-diary-lines]');
    await cell(page, '2026-10-05').click();
    await detail.locator('[data-diary-tab="lines"]').click();
    const rows = ddl.locator('[data-ddl-row]');
    await expect(rows).toHaveCount(31);
    await rows.nth(8).scrollIntoViewIfNeeded();
    const box = await rows.nth(8).boundingBox();
    // 오른쪽으로 민다(dx < 0 = 손가락이 오른쪽으로) = 전날.
    await fingerScroll(page, { x: box.x + 60, y: box.y + box.height / 2, dy: 0, dx: -220, steps: 8 });
    await expect(cell(page, '2026-10-04')).toHaveAttribute('aria-pressed', 'true');
    await expect(ddl.locator('[data-ddl-empty]')).toHaveText('이 날 기록 없음');
    await expect(page.locator('#diaryView')).toBeVisible();
    const empty = await ddl.locator('[data-ddl-empty]').boundingBox();
    await fingerScroll(page, { x: empty.x + 260, y: empty.y + empty.height / 2, dy: 0, dx: 220, steps: 8 });
    await expect(cell(page, '2026-10-05')).toHaveAttribute('aria-pressed', 'true');
    await expect(rows).toHaveCount(31);
    await expect(page.locator('#diaryView')).toBeVisible();
    expect(readsOf(f, '2026-10-05')).toBe(1);
    expect(f.errors).toEqual([]);
  });
}

test('그날 줄: 전체 기능 키(full_app)가 없는 작업공간에는 탭이 없고 읽기 함수도 부르지 않는다 412', async ({ page }) => {
  const f = await fixture(page, { width: 412, full: false });
  await openDiary(page, 412);
  const detail = page.locator('#diaryRoot [data-diary-detail]');
  await cell(page, '2026-10-05').click();
  await expect(detail).toContainText('하루 기록 없음');
  await expect(detail.locator('[data-diary-tab]')).toHaveCount(0);
  await expect(detail.locator('[data-diary-lines]')).toHaveCount(0);
  expect(f.reads).toEqual([]);
  expect(f.errors).toEqual([]);
});

// 약속 이력 한 장(요청 #4696): 약속 줄은 잊지 말기 '지난 약속'과 같이 누르면 이력 창, 펼치기는 줄 끝 표시. 결정·사건 줄과 S2 약속은 전처럼 보기만.
for (const width of [412, 1280]) {
  test(`그날 줄: 약속 줄을 누르면 약속 이력, 뒤로 한 번 = 이 날 이 줄 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width }), asked = [];
    await page.route('**/rest/v1/rpc/app_day_lines', r => r.fulfill({ json: { day: '2026-10-05', lines: [
      { at: null, kind: 'ledger', sub: 'commitment', ref: 'C1', title: '가상 약속 하나', more: '약속 요지 글', s2: false },
      { at: null, kind: 'ledger', sub: 'commitment', ref: 'C2', title: '가려진 약속 제목', more: null, s2: true }] } }));
    await page.route('**/rest/v1/rpc/app_ledger_promise_history', r => { asked.push(r.request().postDataJSON().p_record_id); return r.fulfill({ json: { id: 'C1', title: '가상 약속 하나', counterparty: '가상회사', status: 'waiting', due: '2026-10-05', check: null, count: 1, delays: 0,
      lines: [{ day: '2026-10-01', by: null, place: '1차 가상 협의', quotes: ['보내겠다'], source: '가상', location: '', skip: null, closed: false }], others: { kept: 0, late: 0, waiting: 0, rows: [] }, copy: { title: null, due: null } } }); });
    await openDiary(page, width);
    const ddl = page.locator('#diaryRoot [data-diary-lines]'), promise = ddl.locator('[data-ddl-row="ledger:commitment:C1"]'), sheet = page.locator('#promiseHistorySheet');
    await cell(page, '2026-10-05').click();
    await page.locator('#diaryRoot [data-diary-tab="lines"]').click();
    await expect(ddl.locator('[data-ddl-row="ledger:commitment:C2"] button')).toHaveCount(0);
    await promise.locator('[data-ddl-more]').click();
    await expect(promise.locator('.ddl-more')).toHaveText('약속 요지 글');
    await expect(sheet).toHaveCount(0);
    await promise.locator('[data-ddl-open]').click();
    await expect(sheet.locator('[data-ph-lines] li')).toHaveText('10/1 · 1차 가상 협의보내겠다');
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await expect(promise).toBeVisible();
    await expect(page.locator('#diaryView')).toBeVisible();
    expect(asked).toEqual(['C1']);
    expect(f.errors).toEqual([]);
  });
}
