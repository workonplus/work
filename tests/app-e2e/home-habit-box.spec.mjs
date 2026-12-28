import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, REPEAT_TODAY } from './helpers/repeat-server.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';
import { habitNoteServer, habitNote } from './helpers/habit-note-server.mjs';
// 홈 습관 줄(2026-12-28 사용자 결정, HV10·HV11): 저절로 들어오는 걷기·달리기는 칩이 없고, 근력 칩은 켜고 끄는 대신 바로 아래에 그날 내용 칸을 연다.
// 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const WALK = T('w', '가상 산책', { shape: 'steps', fields: { goal: { num: 7000 } } }), RUN = T('r', '가상 뛰기', { shape: 'distance', cadence: 'weekly_n', per_week: 2, sort: 4 }), GYM = T('s', '가상 근력', { shape: 'sets', cadence: 'weekly_n', per_week: 3, sort: 1 });
const TRACKS = [WALK, GYM, T('m', '가상 식사', { shape: 'meal', cadence: 'log', sort: 2 }), T('c', '가상 독서', { sort: 3 }), RUN];
const OLD = [E(id(901), 's', '2026-10-03', 'sets', { exercise: '벤치프레스', sets: [{ kg: 60, reps: 8 }, { kg: 70, reps: 6 }] })];
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const gym = page => line(page).locator('[data-repeat-chip="s"]'), box = page => line(page).locator('[data-day-box]');
const text = page => box(page).locator('.ed-input'), save = page => box(page).locator('[data-edw-save]'), done = page => box(page).locator('[data-day-done]'), form = page => box(page).locator('.hs-form');
const SIZES = [[412, 915], [884, 1104], [1280, 900]];

async function boot(page, width, height, { tracks = TRACKS, notes = [], checks = [], before = null } = {}) {
  await page.setViewportSize({ width, height });
  const errors = [], asked = []; page.on('pageerror', e => errors.push(e.message)); page.on('request', r => asked.push(r.url()));
  const srv = repeatServer(page, { tracks, checks, entries: OLD }), hn = habitNoteServer(page, notes);
  await openHome(page, { repeatLine: true, beforeLoad: async () => { await srv.install(); await hn.install(); await before?.();
    // 새 기록 줄은 실제 서버처럼 uuid 번호를 받는다(글 안의 한 칸은 uuid만 가리킨다).
    await page.route(u => u.pathname === '/rest/v1/app_repeat_entries', async route => {
      const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
      if (body?.kind !== 'sets') return route.fallback();
      const row = E(id(srv.state.entries.length + 1), body.track_id, body.day, 'sets', body.data, { photo: null });
      srv.state.entries.push(row); srv.state.calls.push({ path: '/rest/v1/app_repeat_entries', method: 'POST', query: '', body });
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify([row]) });
    }); } });
  await expect(line(page).locator('[data-repeat-open], [data-repeat-new]')).toBeVisible();
  const writes = () => [...srv.state.calls.filter(c => c.method !== 'GET').map(c => c.path), ...hn.calls.filter(c => c.m !== 'LIST').map(c => c.m)];
  return { srv, hn, errors, asked, writes, checked: (day = REPEAT_TODAY) => srv.state.checks.some(c => c.track_id === 's' && c.day === day) };
}
const open = async page => { await gym(page).click(); await expect(text(page)).toBeVisible(); await expect(box(page)).not.toHaveAttribute('aria-busy'); };
const type = async (page, words) => { await text(page).click(); await page.keyboard.type(words); };
const lines = v => String(v || '').split(/\n+/).filter(Boolean);
const atBox = page => page.evaluate(() => !!history.state?.kptuRepeatField);

for (const [w, h] of SIZES) {
  test(`${w}: 홈 줄에 걷기·달리기 칩이 없다(그렸다 지우지도 않음), 습관 창에는 그대로 있다`, async ({ page }) => {
    await page.addInitScript(() => { window.__chips = new Set(); new MutationObserver(() => { for (const c of document.querySelectorAll('[data-repeat-chip]')) window.__chips.add(c.dataset.repeatChip); }).observe(document, { childList: true, subtree: true }); });
    const f = await boot(page, w, h);
    await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(3);
    expect(await page.evaluate(() => [...window.__chips].sort())).toEqual(['c', 'm', 's']);
    await line(page).locator('[data-repeat-open]').click();
    const sheet = page.locator('#repeatSheet[open], #repeatPanel');
    await expect(sheet.locator('[data-repeat-card="w"]')).toHaveCount(1); await expect(sheet.locator('[data-repeat-card="r"]')).toHaveCount(1);
    expect(f.errors).toEqual([]);
  });

  test(`${w}: 근력 칩 = 바로 아래 칸 열기·닫기(누르기만으로는 아무것도 저장하지 않음), 편집기는 처음 누를 때 받는다`, async ({ page }) => {
    const f = await boot(page, w, h), heavy = () => f.asked.filter(u => /\/(ed-editor|habit-note|habit-day-box)\.js/.test(u)).length;
    expect(heavy()).toBe(0);
    await expect(gym(page)).toHaveAttribute('aria-expanded', 'false');
    await gym(page).click();
    await expect(box(page)).toBeVisible();
    const tall = (await laidOutBox(box(page))).height; // 편집기가 오기 전에도 같은 높이
    await expect(text(page)).toBeVisible(); await expect(box(page)).not.toHaveAttribute('aria-busy');
    const at = await box(page).evaluate(el => { const r = el.getBoundingClientRect(), chip = document.querySelector('[data-repeat-chip="s"]').getBoundingClientRect(); return { gap: r.top - chip.bottom, h: r.height, fit: r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth }; });
    expect(at.gap).toBeGreaterThanOrEqual(-1); expect(at.gap).toBeLessThan(12); expect(at.fit).toBe(true); expect(Math.abs(at.h - tall)).toBeLessThanOrEqual(1);
    await expect(page.locator('#edWindow')).toHaveCount(0);
    await expect(gym(page)).toHaveAttribute('aria-expanded', 'true'); await expect(gym(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(save(page)).toHaveAttribute('data-save-state', 'off');
    await gym(page).click();
    await expect(box(page)).toHaveCount(0); await expect(gym(page)).toHaveAttribute('aria-expanded', 'false');
    await open(page); // 한 번 더 열어 그날 글까지 다 읽은 뒤에도 쓰기는 0
    expect(f.writes()).toEqual([]); expect(f.errors).toEqual([]);
  });

  test(`${w}: 글을 쓰고 [저장] = 그날 노트 한 장 + 했음, 다시 열면 그 글이 보이고 이어 쓴다`, async ({ page }) => {
    const f = await boot(page, w, h);
    await open(page); await type(page, '어깨 위주로');
    await expect(save(page)).toHaveAttribute('data-save-state', 'on');
    await save(page).click();
    await expect(save(page)).toHaveAttribute('data-save-state', 'saved');
    expect(f.hn.rows).toHaveLength(1);
    expect(f.hn.rows[0]).toMatchObject({ kind: 'note', raw_text: '어깨 위주로', metadata: { habit: { track: 's', day: REPEAT_TODAY } } });
    await expect(gym(page)).toHaveAttribute('data-rec', 'true'); await expect(done(page)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => f.checked()).toBe(true); await expect(save(page)).toHaveAttribute('data-save-state', 'saved');
    await gym(page).click(); await expect(box(page)).toHaveCount(0);
    await open(page); await expect(text(page)).toHaveText('어깨 위주로');
    await text(page).click(); await page.keyboard.press('End'); await page.keyboard.type(' 가볍게');
    await gym(page).click(); // 기다리지 않고 닫아도 적던 글까지 저장
    await expect(box(page)).toHaveCount(0);
    await expect.poll(() => f.hn.rows.map(r => r.raw_text)).toEqual(['어깨 위주로 가볍게']);
    expect(f.hn.calls.filter(c => c.m === 'POST')).toHaveLength(1); expect(f.errors).toEqual([]);
  });

  test(`${w}: 있는 내용이 보이고, [+ 운동 넣기]로 지난번 그대로 넣으면 했음, 뒤로가기는 폼 → 칸 차례로 하나씩`, async ({ page }) => {
    const f = await boot(page, w, h, { notes: [habitNote(id(701), 's', REPEAT_TODAY, '아침에 적은 글')] });
    await open(page); await expect(text(page)).toHaveText('아침에 적은 글');
    await expect(save(page)).toHaveAttribute('data-save-state', 'saved');
    await box(page).locator('[data-hs-new]').click(); await expect(form(page)).toBeVisible();
    await page.goBack(); await expect(form(page)).toHaveCount(0); await expect(box(page)).toBeVisible();
    await box(page).locator('[data-hs-new]').click();
    await form(page).locator('[data-hs-name="벤치프레스"]').click(); await form(page).locator('[data-hs-last]').click();
    expect(await form(page).evaluate(el => [...el.querySelectorAll('.hs-set')].every(s => s.scrollWidth <= s.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await form(page).locator('[type="submit"]').click();
    await expect(text(page).locator('[data-workout-open]')).toHaveText('벤치프레스 60kg×8 · 70kg×6');
    await expect.poll(() => lines(f.hn.rows[0].raw_text)).toEqual(['아침에 적은 글', '벤치프레스 60kg×8 · 70kg×6']);
    await expect(gym(page)).toHaveAttribute('data-rec', 'true'); await expect.poll(() => f.checked()).toBe(true);
    await expect.poll(() => atBox(page)).toBe(true);
    await page.goBack();
    await expect(box(page)).toHaveCount(0); await expect(line(page)).toBeVisible(); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home');
    expect(f.hn.rows).toHaveLength(1); expect(f.errors).toEqual([]);
  });

  test(`${w}: [했음]만 켜고 끄기, 내용이 있는 날 끄면 내용은 그대로 + [되돌리기]`, async ({ page }) => {
    const f = await boot(page, w, h);
    await open(page); await done(page).click();
    await expect(done(page)).toHaveAttribute('aria-pressed', 'true'); await expect(gym(page)).toHaveAttribute('data-rec', 'true');
    await expect.poll(() => f.checked()).toBe(true); expect(f.hn.rows).toHaveLength(0);
    await done(page).click(); await expect.poll(() => f.checked()).toBe(false); await expect(gym(page)).toHaveAttribute('data-rec', 'false');
    await type(page, '하체'); await save(page).click(); await expect.poll(() => f.checked()).toBe(true); await expect(done(page)).toHaveAttribute('aria-pressed', 'true');
    await done(page).click(); await expect.poll(() => f.checked()).toBe(false);
    await expect(page.locator('.kptu-notice-text')).toContainText('적어 둔 내용은 그대로예요'); expect(f.hn.rows).toHaveLength(1);
    await page.locator('.kptu-notice-undo, [data-undo-action]').filter({ hasText: '되돌리기' }).click();
    await expect(done(page)).toHaveAttribute('aria-pressed', 'true'); await expect(text(page)).toHaveText('하체'); expect(f.errors).toEqual([]);
  });
}

for (const [w, h] of [[412, 915], [1280, 900]]) {
  test(`${w}: 저장이 도는 동안에도 쓰던 칸이 바뀌지 않는다(한글 조합·초점 그대로)`, async ({ page }) => {
    const f = await boot(page, w, h); await open(page); await text(page).click();
    const node = await text(page).elementHandle(), cdp = await page.context().newCDPSession(page);
    const hangul = async steps => { for (const [t, end] of steps) { if (end) await cdp.send('Input.insertText', { text: t }); else await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); } };
    let free; f.hn.wait = new Promise(r => { free = r; });
    await hangul([['ㄱ'], ['근'], ['근', true], ['려'], ['력', true]]);
    await expect.poll(() => f.hn.calls.some(c => c.m === 'POST')).toBe(true); // 저장 중
    await hangul([['우'], ['운']]); f.hn.wait = null; free();
    await expect(gym(page)).toHaveAttribute('data-rec', 'true'); // 그사이 줄이 다시 그려졌다
    await hangul([['운', true], ['도'], ['동', true]]);
    await expect(text(page)).toHaveText('근력운동'); await expect(text(page)).toBeFocused();
    expect(await node.evaluate(el => el.isConnected)).toBe(true);
    await expect.poll(() => f.hn.rows.map(r => r.raw_text)).toEqual(['근력운동']); expect(f.errors).toEqual([]);
  });

  test(`${w}: 운동 폼을 편 채 칩을 누르면 다 닫히고 적은 것은 저장, 남은 뒤로가기 칸이 없다`, async ({ page }) => {
    const f = await boot(page, w, h); await open(page);
    await box(page).locator('[data-hs-new]').click();
    await form(page).locator('[data-hs-name="벤치프레스"]').click(); await form(page).locator('[data-hs-last]').click();
    await gym(page).click();
    await expect(box(page)).toHaveCount(0);
    await expect.poll(() => lines(f.hn.rows[0]?.raw_text)).toEqual(['벤치프레스 60kg×8 · 70kg×6']); await expect.poll(() => f.checked()).toBe(true);
    await expect.poll(() => atBox(page)).toBe(false);
    await open(page); await expect(text(page).locator('[data-workout-open]')).toHaveCount(1); // 바로 다시 열어도 저장된 것이 보인다
    await page.goBack(); await expect(box(page)).toHaveCount(0); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home');
    expect(f.srv.state.entries.filter(e => e.day === REPEAT_TODAY)).toHaveLength(1); expect(f.errors).toEqual([]);
  });

  test(`${w}: 다른 날로 옮기면 적던 글은 적던 날에 저장되고 칸은 그날 것으로 바뀐다, 앞날은 열리지 않는다`, async ({ page }) => {
    const f = await boot(page, w, h, { notes: [habitNote(id(702), 's', '2026-10-05', '어제 글')] }); await open(page); await type(page, '오늘 글');
    await page.locator('#journalRoot [data-journal-date="2026-10-05"]').click();
    await expect(text(page)).toHaveText('어제 글');
    await expect.poll(() => f.hn.rows.find(r => r.metadata.habit.day === REPEAT_TODAY)?.raw_text).toBe('오늘 글');
    await expect(box(page).locator('.hrp-field-day')).toHaveText('10월 5일');
    await page.locator('#journalRoot [data-journal-date="2026-10-08"]').click(); await expect(box(page)).toHaveCount(0); await gym(page).click(); await expect(box(page)).toHaveCount(0);
    expect(f.hn.rows).toHaveLength(2); expect(f.errors).toEqual([]);
  });

  test(`${w}: 다 지우고 [저장] = 휴지통 + [되돌리기], 저장이 안 되면 칸에서 말한다`, async ({ page }) => {
    const f = await boot(page, w, h, { notes: [habitNote(id(703), 's', REPEAT_TODAY, '지울 글')], checks: [{ track_id: 's', day: REPEAT_TODAY }] }); await open(page);
    f.hn.fail = true; await text(page).click(); await page.keyboard.press('End'); await page.keyboard.type('!');
    await expect(box(page).locator('[data-day-status]')).toContainText('저장하지 못했어요'); await expect(save(page)).toHaveAttribute('data-save-state', 'on');
    f.hn.fail = false; await save(page).click(); await expect(save(page)).toHaveAttribute('data-save-state', 'saved'); await expect(box(page).locator('[data-day-status]')).toHaveText('');
    await text(page).click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Delete');
    await expect(save(page)).toHaveAttribute('data-save-state', 'on'); await save(page).click();
    await expect(box(page)).toHaveCount(0); await expect.poll(() => f.hn.rows.length).toBe(0); const undo = page.locator('.kptu-notice-undo, [data-undo-action]').filter({ hasText: '되돌리기' });
    await expect(undo).toBeVisible(); await undo.click();
    await expect.poll(() => f.hn.rows.map(r => r.raw_text)).toEqual(['지울 글!']);
    await open(page); await expect(text(page)).toHaveText('지울 글!'); expect(f.errors).toEqual([]);
  });

  test(`${w}: 칸을 연 채 [›]를 누르면 칸이 닫히고 습관 창이 열린 채로 있다`, async ({ page }) => {
    const f = await boot(page, w, h); await open(page); await type(page, '창 열기 전');
    await box(page).locator('[data-hs-new]').click();
    await line(page).locator('[data-repeat-open]').click();
    const sheet = page.locator('#repeatSheet[open], #repeatPanel');
    await expect(sheet.locator('[data-repeat-card="s"]')).toBeVisible(); await expect(box(page)).toHaveCount(0);
    await expect.poll(() => f.hn.rows[0]?.raw_text).toBe('창 열기 전');
    await expect(sheet.locator(`[data-repeat-card-item="s"] [data-hv-note="${REPEAT_TODAY}"]`)).toContainText('창 열기 전');
    await sheet.locator('[data-repeat-card="s"]').click(); await expect(sheet.locator('[data-repeat-item="s"]')).toBeVisible(); // 늦은 뒤로가기가 창을 닫지 않는다
    expect(f.errors).toEqual([]);
  });
}

test('412: 여는 읽기와 다른 읽기가 겹쳐도 있는 내용이 빈칸으로 열리지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915); await open(page); await gym(page).click(); await expect(box(page)).toHaveCount(0);
  f.hn.rows.push(habitNote(id(704), 's', REPEAT_TODAY, '되살린 글')); // 휴지통에서 되살아남
  const held = [];
  await page.route(u => u.pathname === '/rest/v1/app_notes' && u.searchParams.get('metadata->habit') === 'not.is.null', async route => { await new Promise(go => held.push(go)); return route.fallback(); });
  await gym(page).click(); await expect.poll(() => held.length).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:basket-notes-restored'))); await expect.poll(() => held.length).toBe(2);
  const first = page.waitForResponse(r => r.url().includes('metadata-%3Ehabit=not.is.null')); held[0](); await first;
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  held[1](); await expect(text(page)).toHaveText('되살린 글'); expect(f.errors).toEqual([]);
});

test('412: 자판이 떠도 글 칸과 운동 폼이 가리지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915); await open(page); await text(page).click();
  const seen = sel => box(page).locator(sel).evaluate(el => { const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && (el.contains(hit) || hit === el); });
  await page.setViewportSize({ width: 412, height: 520 }); // 폰 자판 = 화면이 줄어든다(resizes-content)
  await expect(page.locator('body')).toHaveClass(/kptu-mobile-keyboard/);
  await page.keyboard.type('자판 위에서'); for (let i = 0; i < 12; i++) { await page.keyboard.press('Enter'); await page.keyboard.type(`${i + 1}줄`); }
  expect(await page.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), '쓰는 줄이 보인다').toBe(true);
  await box(page).locator('[data-hs-new]').click();
  for (const sel of ['[data-hs="name"]', '[data-hs="kg"]', '[data-hs="reps"]']) { await box(page).locator(sel).first().click(); await expect.poll(() => seen(sel)).toBe(true); }
  expect(f.errors).toEqual([]);
});

test('412: 저절로 들어오는 습관만 있으면 이름표와 [›]만 있는 한 줄(만들기 단추 아님)', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: [WALK, RUN] });
  await expect(line(page).locator('[data-repeat-chip], [data-repeat-new]')).toHaveCount(0);
  const m = await line(page).evaluate(el => ({ h: el.getBoundingClientRect().height, right: el.querySelector('[data-repeat-open]').getBoundingClientRect().right, edge: el.getBoundingClientRect().right }));
  expect(m.h).toBeLessThan(48); expect(m.edge - m.right).toBeLessThan(24);
  await line(page).locator('[data-repeat-open]').click();
  await expect(page.locator('#repeatSheet[open] [data-repeat-card]')).toHaveCount(2); expect(f.errors).toEqual([]);
});
