import { failRead } from './helpers/fail-read.mjs';
import { test, expect } from '@playwright/test';
import { asUser } from './helpers/session-login.mjs';
import { openHome, OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';
import { mindServer, pause, U, FULL } from './helpers/mind-server.mjs';

// MIND-한장(결정 docs/design/approved/mind-onepage.md): 일기 날짜 화면의 '이날 마음'과 [그날 줄]의 종류 '마음'.
// 원본은 휴식 하나 — 그날 것만 읽어 보이고, 받은 말·하고 싶던 답은 부르지도 싣지도 않는다. 지어낸 글만. 시계 2026-10-06(화) 10:00 KST.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const WIDTHS = [[1280, 860], [880, 900], [412, 860], [360, 800], [344, 800]];
const DIARY = { id: '00000000-0000-4000-8000-00000000d1a7', journal_day: '2026-10-05', raw_text: '가상 하루 글', doc: null, attachments: [], metadata: {}, updated_at: '2026-10-05T12:00:00.000Z' };
const SEED = () => ({
  pauses: [
    pause(1, { place: 'meeting', outcome: 'edit', final: '가짜 고친 답', created_at: '2026-10-05T01:05:00Z' }),
    pause(2, { place: null, created_at: '2026-10-04T15:00:00Z' }), // 서울 10월 5일 00:00 = 그날
    pause(3, { created_at: '2026-10-04T14:59:00Z' }), // 서울 10월 4일 23:59 = 전날
  ],
  controls: [{ id: U(31), day: '2026-10-05', what: '가짜 일', did: ['가짜 자료 읽음', '먼저 연락함'], next: '가짜 다음', outside: '가짜 밖의 것', created_at: '2026-10-05T03:00:00Z' },
    { id: U(32), day: '2026-10-05', what: '가짜 빈 일', did: [], next: '', outside: '가짜 날씨', created_at: '2026-10-05T04:00:00Z' }],
  moods: [{ day: '2026-10-05', words: ['tired', '든든함'], line: '가짜 한 줄' }, { day: '2026-10-03', words: ['calm'], line: '' }],
});
async function boot(page, { width = 412, height = 860, features = FULL, lock = null, data = SEED(), day = '2026-10-05' } = {}) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height });
  if (!features.includes('full_app')) asUser(page);
  const srv = mindServer(page, data), state = { lines: 0 };
  await openHome(page, { features, beforeLoad: async () => {
    await srv.install();
    if (lock) await page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/rpc/app_lock_'), r => {
      const name = new URL(r.request().url()).pathname.split('/').pop();
      return name === 'app_lock_read' ? r.fulfill({ json: { has_pin: true, features: lock, relock: 'close', left: 5, blocked_until: null } }) : name === 'app_lock_check' ? r.fulfill({ json: { ok: true, left: 5, blocked_until: null } }) : r.fulfill({ status: 404, body: '' });
    });
  } });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => r.fulfill({ json: { configured: false, connected: false } }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes' && u.searchParams.get('kind') === 'eq.diary', r => (r.request().method() === 'GET' ? r.fulfill({ json: [DIARY] }) : r.fallback()));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_day_lines', r => { state.lines++; const d = r.request().postDataJSON().p_day; return r.fulfill({ json: { day: d, off: [], lines: d === '2026-10-05' ? [{ at: null, kind: 'diary', sub: null, ref: d, title: '가상 하루 글', more: null, s2: false }, { at: '2026-10-05T00:30:00Z', kind: 'note', sub: null, ref: 'n1', title: '가상 노트', more: null, s2: false }] : [] } }); });
  if (day) { await goDiary(page); await cell(page, day).click(); }
  return { srv, state, errors, reads: () => srv.state.calls.filter(c => c.method === 'GET' && /select=(id%2Cplace|id,place|id,did|id%2Cdid|day,words|day%2Cwords)/.test(c.query) && !/limit=(1000|300|400|700)$/.test(c.query)) };
}
const goDiary = async page => { await page.evaluate(() => window.KPTURouter.go('diary')); await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월'); };
const cell = (page, day) => page.locator(`#diaryRoot [data-diary-day="${day}"]`);
const detail = page => page.locator('#diaryRoot [data-diary-detail]');
const slot = page => detail(page).locator('[data-diary-mind]');
const rows = page => slot(page).locator('[data-diary-mind-open]');
const view = page => page.evaluate(() => window.KPTURouter?.current);
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const form = page => page.locator('#mindView .mind-form');

for (const [width, height] of WIDTHS) test(`이날 마음 ${width}: 글 아래 짧은 줄 셋, 받은 말·답은 없음, 누르면 그 기록이 펼쳐지고 뒤로가기 한 번이면 그날`, async ({ page }) => {
  const f = await boot(page, { width, height });
  await expect(slot(page).locator('.diary-mind-head')).toHaveText('이날 마음');
  await expect(rows(page)).toHaveText(['오늘 마음피곤함 · 든든함 — 가짜 한 줄', '내가 한 것가짜 자료 읽음 · 먼저 연락함', '잠깐 멈춤00:00 · 다시 볼 글', '잠깐 멈춤10:05 · 회의 · 고쳐 씀']);
  await expect(detail(page)).not.toContainText(/가짜 받은 말|가짜 답|가짜 고친 답|가짜 밖의 것/);
  await expect(detail(page).locator('[data-diary-text-view]')).toHaveText('가상 하루 글'); // 글은 그대로(복사해 넣지 않음)
  const at = await detail(page).evaluate(el => { const r = q => el.querySelector(q).getBoundingClientRect(); return { text: r('[data-diary-text-view]').bottom, mind: r('[data-diary-mind]'), acts: r('.diary-actions').top }; });
  expect(at.mind.top).toBeGreaterThanOrEqual(at.text); expect(at.acts).toBeGreaterThanOrEqual(at.mind.bottom);
  // 그날 것만, 보일 칸만 읽는다
  const got = f.reads().map(c => decodeURIComponent(c.query)); expect(got).toHaveLength(3);
  for (const q of got) { expect(q).toMatch(/day=eq\.2026-10-05|created_at=gte\.2026-10-04T15:00:00\.000Z&created_at=lt\.2026-10-05T15:00:00\.000Z/); expect(q).not.toMatch(/said|reply|final|fact|took|other|outside|select=\*/); }
  expect(await over(page)).toBeLessThanOrEqual(0);
  // 잠깐 멈춤 → 휴식에서 그 기록이 펼쳐짐 → 뒤로가기 한 번 = 그날
  await rows(page).nth(3).click();
  await expect.poll(() => view(page)).toBe('mind');
  await expect(form(page)).toContainText('가짜 받은 말 1'); await expect(form(page)).toBeInViewport();
  await page.goBack();
  await expect.poll(() => view(page)).toBe('diary');
  await expect(cell(page, '2026-10-05')).toHaveAttribute('aria-pressed', 'true');
  await expect(rows(page)).toHaveCount(4);
  // 내가 한 것 · 오늘 마음도 같다
  await rows(page).nth(1).click(); await expect(page.locator('#mindWhat')).toHaveValue('가짜 일');
  await page.goBack(); await expect.poll(() => view(page)).toBe('diary');
  await rows(page).nth(0).click(); await expect(page.locator('#mindLine')).toHaveValue('가짜 한 줄');
  await page.goBack(); await expect.poll(() => view(page)).toBe('diary');
  await expect(rows(page)).toHaveCount(4);
  expect(f.srv.writes()).toEqual([]); expect(f.errors).toEqual([]);
});

test('이날 마음: 글을 안 쓴 날도 마음을 적었으면 보이고, 적은 것이 없는 날은 제목도 자리도 없다', async ({ page }) => {
  const f = await boot(page, { day: '2026-10-03' });
  await expect(rows(page)).toHaveText(['오늘 마음차분함']);
  await expect(detail(page)).toContainText('일기 없음');
  await cell(page, '2026-10-02').click();
  await expect(detail(page)).toContainText('일기 없음');
  await expect.poll(() => f.reads().length).toBe(6);
  await expect(slot(page)).toBeHidden(); await expect(detail(page)).not.toContainText('이날 마음');
  await expect(slot(page)).toBeEmpty();
  // 한 번 받은 날은 곧바로 다시 받지 않는다
  await cell(page, '2026-10-03').click(); await expect(rows(page)).toHaveCount(1);
  expect(f.reads()).toHaveLength(6);
  expect(f.errors).toEqual([]);
});

test('이날 마음: 휴식에서 고치거나 지우면 돌아왔을 때 바로 맞춰진다', async ({ page }) => {
  const f = await boot(page);
  await rows(page).nth(2).click();
  await form(page).locator('[data-mind="r-out"][data-v="keep"]').click();
  await expect.poll(() => f.srv.state.pauses.find(p => p.id === U(2)).outcome).toBe('keep');
  await page.goBack(); await expect.poll(() => view(page)).toBe('diary');
  await expect(rows(page).nth(2)).toHaveText('잠깐 멈춤00:00 · 그대로 둠');
  await rows(page).nth(0).click();
  await form(page).locator('[data-mind="md-del"]').click();
  await expect.poll(() => f.srv.state.moods.length).toBe(1);
  await page.goBack(); await expect.poll(() => view(page)).toBe('diary');
  await expect(rows(page)).toHaveText([/^내가 한 것/, /^잠깐 멈춤/, /^잠깐 멈춤/]);
  expect(f.errors).toEqual([]);
});

for (const tab of ['글', '그날 줄']) test(`이날 마음(${tab}): 저장 답이 오기 전에 돌아와도, 답이 오면 보이는 줄이 맞춰진다`, async ({ page }) => {
  const f = await boot(page);
  if (tab === '그날 줄') await detail(page).locator('[data-diary-tab="lines"]').click();
  const line = tab === '글' ? rows(page).nth(2) : detail(page).locator(`[data-ddl-row="mind:pause:${U(2)}"]`), press = tab === '글' ? line : line.locator('[data-ddl-open]');
  await press.click();
  let go; const held = new Promise(done => { go = done; });
  await page.route(/app_mind_pauses/, async r => { if (r.request().method() === 'PATCH') { const send = r.fulfill.bind(r); r.fulfill = async o => { await held; return send(o); }; } await r.fallback(); });
  await page.evaluate(() => { const real = window.fetch; window.fetch = async (...a) => { const got = await real(...a); if ((a[1]?.method || a[0]?.method) === 'PATCH' && String(a[0]?.url || a[0]).includes('app_mind_pauses')) await new Promise(done => { window.__goSave = done; }); return got; }; });
  await form(page).locator('[data-mind="r-out"][data-v="keep"]').click();
  await expect.poll(() => f.srv.state.pauses.find(p => p.id === U(2)).outcome).toBe('keep');
  await page.goBack(); await expect.poll(() => view(page)).toBe('diary');
  await expect(line).not.toContainText('그대로 둠'); // 아직 옛 줄
  go(); await expect.poll(() => page.evaluate(() => typeof window.__goSave)).toBe('function'); await page.evaluate(() => window.__goSave());
  await expect(line).toContainText('그대로 둠');
  expect(f.errors).toEqual([]);
});

test('이날 마음: 답이 늦으면 아래 단추 줄이 함께 기다린다(보인 뒤 밀려 내려가지 않음)', async ({ page }) => {
  const f = await boot(page, { day: null });
  let go; f.srv.state.hold = new Promise(r => { go = r; });
  await goDiary(page); await cell(page, '2026-10-05').click();
  const edit = detail(page).locator('[data-diary-edit]');
  await expect(detail(page).locator('[data-diary-text-view]')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(edit).toBeHidden();
  const seen = page.evaluate(() => new Promise(done => { const out = new Set(); const b = () => document.querySelector('#diaryRoot [data-diary-edit]'); const root = document.querySelector('#diaryRoot'); let n = 0; const tick = () => { const el = b(); if (el && getComputedStyle(el).visibility === 'visible') { out.add(Math.round(el.getBoundingClientRect().top - root.getBoundingClientRect().top)); n++; } if (n > 20) done([...out]); else requestAnimationFrame(tick); }; tick(); }));
  go();
  await expect(rows(page)).toHaveCount(4); await expect(edit).toBeVisible();
  expect(await seen).toHaveLength(1);
  expect(f.errors).toEqual([]);
});

test('이날 마음: 읽지 못하면 줄 없이 일기는 그대로, 다시 열면 다시 읽는다', async ({ page }) => {
  const f = await boot(page, { day: null });
  failRead(f.srv.state.fail, 'GET moods');
  await goDiary(page); await cell(page, '2026-10-05').click();
  await expect(detail(page).locator('[data-diary-edit]')).toBeVisible();
  await expect(slot(page)).toBeHidden();
  await cell(page, '2026-10-04').click(); await expect(rows(page)).toHaveText(['잠깐 멈춤23:59 · 메신저 · 다시 볼 글']);
  await cell(page, '2026-10-05').click(); await expect(rows(page)).toHaveCount(4);
  expect(f.errors).toEqual([]);
});

for (const [width, height] of [WIDTHS[0], WIDTHS[2]]) test(`그날 줄 ${width}: 같은 줄이 종류 '마음'으로 나오고, 누르면 그 기록, 뒤로가기는 그 줄`, async ({ page }) => {
  const f = await boot(page, { width, height });
  await detail(page).locator('[data-diary-tab="lines"]').click();
  const ddl = detail(page).locator('[data-diary-lines]'), mine = ddl.locator('[data-ddl-group="mind"]');
  await expect(mine).toHaveCount(4);
  await expect(ddl.locator('[data-ddl-kind="mind"]')).toHaveText('마음 4');
  await expect(mine.locator('.ddl-kind')).toHaveText(['마음', '마음', '마음', '마음']);
  await expect(ddl.locator('.ddl-title')).toHaveText(['가상 하루 글', '내가 한 것 · 가짜 자료 읽음 · 먼저 연락함', '피곤함 · 든든함 — 가짜 한 줄', '여러 날 일정', '잠깐 멈춤 · 다시 볼 글', '가상 노트', '잠깐 멈춤 · 회의 · 고쳐 씀']);
  await expect(ddl).not.toContainText(/가짜 받은 말|가짜 답/);
  await ddl.locator('[data-ddl-kind="mind"]').click(); await expect(ddl.locator('[data-ddl-row]')).toHaveCount(4);
  const row = ddl.locator(`[data-ddl-row="mind:pause:${U(1)}"]`);
  await row.locator('[data-ddl-open]').click();
  await expect(form(page)).toContainText('가짜 받은 말 1');
  await form(page).locator('[data-mind="r-out"][data-v="drop"]').click();
  await expect.poll(() => f.srv.state.pauses.find(p => p.id === U(1)).outcome).toBe('drop');
  await page.goBack(); await expect.poll(() => view(page)).toBe('diary');
  await expect(row).toContainText('안 보냄'); await expect(row.locator('[data-ddl-open]')).toBeFocused();
  expect(f.state.lines).toBe(1); // 서버 줄은 다시 받지 않는다
  expect(await over(page)).toBeLessThanOrEqual(0); expect(f.errors).toEqual([]);
});

test('일기 잠금: 잠긴 동안은 읽지도 보이지도 않고, 다시 잠기면 그려 둔 줄도 걷는다', async ({ page }) => {
  const f = await boot(page, { lock: ['diary'], day: null });
  await page.evaluate(() => window.KPTURouter.go('diary'));
  await expect.poll(() => view(page)).toBe('lock');
  expect(f.reads()).toEqual([]);
  for (const d of '1234') await page.locator(`#lockView [data-lk-key="${d}"]`).click();
  await expect.poll(() => view(page)).toBe('diary');
  await cell(page, '2026-10-05').click();
  await expect(rows(page)).toHaveCount(4);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(() => view(page)).toBe('lock');
  await expect(page.locator('[data-diary-mind-open]')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('가짜 한 줄');
  expect(f.errors).toEqual([]);
});

test('전체 기능 키가 없는 작업공간: 이날 마음 자리도 읽기도 없다', async ({ page }) => {
  const f = await boot(page, { features: OPERATOR_MENU_FEATURES });
  await expect(detail(page).locator('[data-diary-text-view]')).toHaveText('가상 하루 글');
  await expect(slot(page)).toHaveCount(0);
  expect(f.srv.state.calls).toEqual([]); expect(f.errors).toEqual([]);
});
