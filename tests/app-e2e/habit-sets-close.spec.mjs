import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, gotoRepeatDetail, REPEAT_TODAY } from './helpers/repeat-server.mjs';
import { habitNoteServer } from './helpers/habit-note-server.mjs';
// 근력 운동 내용 창을 저장이 끝나기 전에 닫아도 넣던 운동이 떠돌지 않는다(HV9, docs/design/habit-note.md '닫을 때'). 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
const OLD = [E('00000000-0000-4000-8000-0000000000e1', 's', '2026-10-03', 'sets', { exercise: '벤치프레스', sets: [{ kg: 60, reps: 8 }, { kg: 70, reps: 6 }] }), E('00000000-0000-4000-8000-0000000000e2', 's', '2026-10-01', 'sets', { exercise: '스쿼트', sets: [{ kg: 80, reps: 5 }] })];
const win = page => page.locator('#edWindow'), text = page => win(page).locator('.ed-input'), form = page => win(page).locator('.hs-form'), kept = page => page.locator('[data-notice="kept-mine"]');
const line = (page, name) => text(page).locator('[data-workout-open]', { hasText: name });
const note = root => root.locator(`[data-hv-note="${REPEAT_TODAY}"]`);
const undo = page => page.locator('.kptu-notice-undo, [data-undo-action]').filter({ hasText: '되돌리기' }).last();
async function boot(page, width, height) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: [T('s', '가상 근력', { shape: 'sets', cadence: 'weekly_n', per_week: 3 }), T('w', '가상 독서', { sort: 1 })], checks: [{ track_id: 's', day: '2026-10-03' }], entries: OLD }), hn = habitNoteServer(page);
  const f = { srv, hn, errors, gate: null, fail: false, lost: false, live: () => srv.state.entries.filter(e => e.day === REPEAT_TODAY && !e.deleted_at), sent: 0 };
  // 기록 줄 쓰기만 붙잡고(gate) 실패시키고(fail) 답만 끊는다(lost: 서버에는 들어감). 새 줄은 실제 서버처럼 uuid 번호와 '했음' 줄을 함께 받는다.
  await openHome(page, { repeatLine: true, beforeLoad: async () => { await srv.install(); await hn.install();
    await page.route(u => u.pathname === '/rest/v1/app_repeat_entries', async route => {
      const req = route.request(), body = req.method() === 'GET' ? null : req.postDataJSON();
      if (!body) return route.fallback();
      f.sent++; if (f.gate) await f.gate;
      const no = () => route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"synthetic failure"}' });
      if (f.fail) return no();
      if (req.method() !== 'POST') return route.fallback();
      const row = E(`00000000-0000-4000-8000-${String(srv.state.entries.length + 1).padStart(12, '0')}`, body.track_id, body.day, 'sets', body.data, { photo: null });
      srv.state.entries.push(row); if (!srv.state.checks.some(c => c.track_id === row.track_id && c.day === row.day)) srv.state.checks.push({ track_id: row.track_id, day: row.day, num: null, minutes: null, memo: null });
      return f.lost ? no() : route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify([row]) });
    }); } });
  f.hold = () => { let go; f.gate = new Promise(ok => { go = ok; }); return () => { f.gate = null; go(); }; };
  await page.evaluate(() => window.KPTURouter.go('habits'));
  f.root = page.locator('#habitsView'); await expect(f.root.locator('[data-repeat-card="s"]')).toBeVisible();
  f.item = await gotoRepeatDetail(f.root, 's');
  await note(f.item).click(); await expect(text(page)).toBeVisible();
  return f;
}
const fill = async (page, name = '벤치프레스') => { await win(page).locator('[data-hs-new]').click(); await form(page).locator(`[data-hs-name="${name}"]`).click(); await form(page).locator('[data-hs-last]').click(); };
const put = async (page, name) => { await fill(page, name); await form(page).locator('[type="submit"]').click(); };
const close = async page => { await win(page).locator('[data-close]').click(); await expect(win(page)).toHaveCount(0, { timeout: 1000 }); };
// 남은 것이 없다: 서버의 글이 가리키는 줄 = 살아 있는 줄, 그날은 칠해짐, 되찾는 줄 없음
const embeds = n => (n?.type === 'record_embed' ? [n.attrs.id] : (n?.content || []).flatMap(embeds)), ids = f => f.hn.rows.flatMap(r => embeds(r.doc?.doc));
const settled = async (f, names) => { await expect.poll(() => [f.live().map(e => e.data.exercise).sort(), ids(f).length, f.live().every(e => ids(f).includes(e.id))]).toEqual([[...names].sort(), names.length, true]); };
const painted = f => expect(f.item.locator(`[data-hv-paint="${REPEAT_TODAY}"]`)).toHaveAttribute('aria-label', /함, 내용 있음/);

for (const [w, h] of [[1280, 900], [880, 1000], [412, 915], [344, 882]]) {
  test(`HV9 ${w}: [넣기]가 끝나기 전에 닫아도 글에 들어가고 그날이 칠해진다 — 창은 바로 닫히고, 다시 열면 고치고 지울 수 있다`, async ({ page }) => {
    const f = await boot(page, w, h), go = f.hold();
    await put(page);
    await close(page); // 저장을 붙잡은 채로도 바로 닫힌다
    expect(f.live()).toHaveLength(0);
    go();
    await expect(note(f.item)).toContainText('벤치프레스 60kg×8 · 70kg×6'); await painted(f); await settled(f, ['벤치프레스']);
    await expect(kept(page)).toHaveCount(0);
    await note(f.item).click(); await expect(win(page).locator('[data-habit-old]')).toHaveCount(0);
    // 다시 고치기도 저장이 끝나기 전에 닫는다
    const go2 = f.hold();
    await line(page, '벤치프레스').click(); await form(page).locator('[data-hs-row="0"] [data-hs="reps"]').fill('12'); await form(page).locator('[type="submit"]').click();
    await close(page); go2();
    await expect(note(f.item)).toContainText('벤치프레스 60kg×12 · 70kg×6'); await settled(f, ['벤치프레스']);
    await expect.poll(() => f.hn.rows[0].raw_text).toContain('60kg×12');
    // 지우기 → 바로 닫기 → 되돌리기
    await note(f.item).click(); await line(page, '벤치프레스').click(); await form(page).locator('[data-hs-drop]').click(); await close(page);
    await expect.poll(() => f.live().length).toBe(0);
    await undo(page).click(); await expect.poll(() => f.live().length).toBe(1);
    expect(f.errors).toEqual([]);
  });
}

test('HV9 412: 뒤로가기 두 번(폼 → 창)으로 닫아도 들어간다 · 저장 중에 다시 열면 끝난 뒤에 그 글로 열린다', async ({ page }) => {
  const f = await boot(page, 412, 915), go = f.hold();
  await put(page); await page.goBack(); await expect(form(page)).toHaveCount(0); await expect(win(page)).toBeVisible(); await page.goBack(); await expect(win(page)).toHaveCount(0);
  await note(f.item).click(); await page.waitForTimeout(300); await expect(win(page)).toHaveCount(0);
  go();
  await expect(line(page, '벤치프레스')).toBeVisible(); await settled(f, ['벤치프레스']);
  await page.goBack(); await expect(win(page)).toHaveCount(0); await expect(f.item).toBeVisible(); // 보던 달력
  await painted(f); expect(f.errors).toEqual([]);
});

test('HV9 1280: 다른 화면으로 가거나 앱을 뒤로 보내도 들어간다', async ({ page }) => {
  const f = await boot(page, 1280, 900), go = f.hold();
  await put(page); await navClick(page.locator('#appView > .app-nav').getByRole('button', { name: '홈', exact: true }).or(page.locator('#appView > .app-nav').getByRole('link', { name: '홈', exact: true })).first());
  await expect(win(page)).toHaveCount(0); await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('home');
  go(); await settled(f, ['벤치프레스']);
  await page.waitForTimeout(300); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home');
  await page.evaluate(() => window.KPTURouter.go('habits')); await note(f.item.or(f.root)).first().click(); await expect(line(page, '벤치프레스')).toBeVisible();
  // 뒤로 보냄: 멈춤을 기다리지 않고 바로 글까지
  const go2 = f.hold(); await put(page, '스쿼트');
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  go2(); await settled(f, ['벤치프레스', '스쿼트']); expect(f.errors).toEqual([]);
});

for (const [w, h] of [[1280, 900], [412, 915]]) test(`HV9 ${w}: 닫은 뒤 저장이 안 되면 알림 줄로 남는다 — [내 글로 저장]은 글까지, [버리기]는 남기는 것 없이`, async ({ page }) => {
  const f = await boot(page, w, h); let go = f.hold(); f.fail = true;
  await put(page); await close(page); go();
  await expect(kept(page)).toContainText('가상 근력 10월 6일'); expect(f.live()).toHaveLength(0);
  f.fail = false; await kept(page).getByRole('button', { name: '내 글로 저장' }).click();
  await settled(f, ['벤치프레스']); await expect(kept(page)).toHaveCount(0); await painted(f);
  // 운동은 들어갔는데 글이 안 됨 → 버리면 운동도 휴지통
  await note(f.item).click(); f.hn.fail = true; go = f.hold(); await put(page, '스쿼트'); await close(page); go();
  await expect(kept(page)).toHaveCount(1); await expect.poll(() => f.live().length).toBe(2);
  await kept(page).getByRole('button', { name: '버리기' }).click(); await page.locator('.kptu-confirm, [role="alertdialog"], dialog[open]').getByRole('button', { name: '버리기' }).last().click();
  await settled(f, ['벤치프레스']); await expect(kept(page)).toHaveCount(0);
  // 고치기 실패: 다시 열면 저장하고 그 글로 연다
  f.hn.fail = false; await note(f.item).click(); go = f.hold(); f.fail = true;
  await line(page, '벤치프레스').click(); await form(page).locator('[data-hs-row="0"] [data-hs="reps"]').fill('9'); await form(page).locator('[type="submit"]').click(); await close(page); go();
  await expect(kept(page)).toHaveCount(1); f.fail = false;
  await note(f.item).click(); await expect(line(page, '벤치프레스')).toContainText('60kg×9'); await expect(kept(page)).toHaveCount(0); await settled(f, ['벤치프레스']);
  expect(f.errors).toEqual([]);
});

test('HV9 412: [넣기]를 누르지 않은 폼 — 다 적었으면 닫을 때 들어가고, 덜 적었으면 알린다. 한 번에 닫힌 뒤 뒤로가기는 앞 화면', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await fill(page); await close(page); await settled(f, ['벤치프레스']); await painted(f);
  await note(f.item).click(); await win(page).locator('[data-hs-new]').click(); await form(page).locator('[data-hs="name"]').fill('가상 운동'); await close(page);
  await expect(page.locator('.kptu-notice').filter({ hasText: '다 적지 않은 운동은 저장하지 않았어요' })).toBeVisible(); await settled(f, ['벤치프레스']);
  // 손대지 않은 폼·취소한 폼은 말없이
  await note(f.item).click(); const n = f.sent; await line(page, '벤치프레스').click(); await close(page); await note(f.item).click(); await fill(page, '스쿼트'); await form(page).locator('[data-hs-cancel]').click(); await close(page);
  await settled(f, ['벤치프레스']); expect(f.sent).toBe(n);
  await page.goBack(); await expect(f.root.locator('[data-repeat-card="s"]')).toBeVisible(); await expect(f.item.locator('[data-repeat-detail-back]')).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test('HV9 412: 넣자마자 내용을 삭제하면 운동도 함께 휴지통, 되돌리면 글 안에 그대로', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await put(page); await expect(line(page, '벤치프레스')).toBeVisible(); await close(page); await settled(f, ['벤치프레스']);
  await note(f.item).click(); const go = f.hold(); await put(page, '스쿼트'); await win(page).locator('[data-edw-remove]').click(); await expect(win(page)).toHaveCount(0); go();
  await expect.poll(() => [f.hn.rows.length, f.live().length]).toEqual([0, 0]);
  await undo(page).click(); await settled(f, ['벤치프레스', '스쿼트']);
  await note(f.item).click(); await expect(line(page, '스쿼트')).toBeVisible(); await expect(win(page).locator('[data-habit-old]')).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test('HV9 412: 답만 끊긴 저장을 다시 눌러도 같은 운동이 둘이 되지 않는다 · 저장 중에 폼을 닫았다 실패하면 적은 것이 다시 열린다', async ({ page }) => {
  const f = await boot(page, 412, 915); f.lost = true;
  await put(page); await expect(form(page).locator('.hs-err')).toContainText('저장하지 못했어요'); f.lost = false;
  await form(page).locator('[data-hs-row="0"] [data-hs="reps"]').fill('11'); // 고쳐서 다시 눌러도 앞의 줄을 이어 쓴다
  await form(page).locator('[type="submit"]').click(); await expect(line(page, '벤치프레스')).toHaveText('벤치프레스 60kg×11 · 70kg×6'); await settled(f, ['벤치프레스']);
  const go = f.hold(); f.fail = true; await put(page, '스쿼트'); await page.goBack(); await expect(form(page)).toHaveCount(0); go();
  await expect(form(page).locator('.hs-err')).toContainText('저장하지 못했어요'); await expect(form(page).locator('[data-hs-row="0"] [data-hs="kg"]')).toHaveValue('80');
  f.fail = false; await form(page).locator('[type="submit"]').click(); await expect(line(page, '스쿼트')).toBeVisible(); await close(page); await settled(f, ['벤치프레스', '스쿼트']);
  expect(f.errors).toEqual([]);
});

for (const [w, h] of [[1280, 900], [412, 915]]) test(`HV9 ${w}: 운동이 든 날의 [했음 풀기]는 운동을 그대로 두고 되돌리기로 다시 칠한다, 다시 고치고 지운 뒤 ↶로도 돌아온다`, async ({ page }) => {
  const f = await boot(page, w, h), menu = page.locator('#hrpCellMenu'), cell = f.item.locator(`[data-hv-paint="${REPEAT_TODAY}"]`), done = () => f.srv.state.checks.some(c => c.track_id === 's' && c.day === REPEAT_TODAY);
  await put(page); await expect(line(page, '벤치프레스')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-10-06T01:00:05Z')); // 시험 시계는 멈춰 있다: 옮기지 않으면 넣기와 지우기가 한 번의 ↶로 묶인다
  await line(page, '벤치프레스').click(); await form(page).locator('[data-hs-drop]').click(); await expect(text(page).locator('[data-workout]')).toHaveCount(0);
  await text(page).click(); await page.keyboard.press('Control+z'); await expect(line(page, '벤치프레스')).toBeVisible(); await close(page); await settled(f, ['벤치프레스']); await painted(f);
  if (w > 1000) await cell.click({ button: 'right' }); else await (await import('./helpers/finger.mjs')).holdTouch(cell);
  await menu.locator('button', { hasText: '했음 풀기' }).click(); await expect.poll(done).toBe(false); await expect(cell).toHaveAttribute('aria-label', /안 함, 내용 있음/); await settled(f, ['벤치프레스']);
  await undo(page).click(); await expect.poll(done).toBe(true); await painted(f); expect(f.errors).toEqual([]);
});

test('HV9 412: 글이 뜨기 전에 닫아도 있던 운동이 지워지지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await put(page); await expect(line(page, '벤치프레스')).toBeVisible(); await close(page); await settled(f, ['벤치프레스']);
  // 창이 붙는 바로 그 순간 닫는다(편집기가 실리기 전)
  await page.evaluate(() => new MutationObserver((_, o) => { const b = document.querySelector('#edWindow [data-close]'); if (b) { o.disconnect(); b.click(); } }).observe(document.body, { childList: true }));
  await note(f.item).click(); await page.waitForTimeout(600);
  await settled(f, ['벤치프레스']); expect(f.errors).toEqual([]);
});
