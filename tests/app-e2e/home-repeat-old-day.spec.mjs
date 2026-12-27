// 홈에서 처음 읽은 12주보다 옛 날짜를 볼 때: 걷기·식사 줄은 기록 줄에서 나오므로 그 달을 더 읽은 뒤에 그린다. 읽기 전·못 읽었을 때 '안 한 날'로 보이지 않는다.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack, repeatEntry } from './helpers/repeat-server.mjs';
const OLD = '2026-06-10', chip = (page, id) => page.locator(`#journalRoot [data-repeat-chip="${id}"]`);
async function open(page, width, answer = async () => null) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], asked = []; page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: [repeatTrack('walk', '걷기', { shape: 'steps', fields: { goal: 8000 } }), repeatTrack('meal', '식사', { shape: 'meal', sort: 1 }), repeatTrack('read', '독서', { sort: 2 })],
    checks: [{ track_id: 'read', day: OLD }, { track_id: 'meal', day: OLD }], entries: [repeatEntry('w1', 'walk', OLD, 'steps', { steps: 9000 }), repeatEntry('m1', 'meal', OLD, 'meal', { slot: 'lunch', items: [{ name: '가상 비빔밥', amount: '1인분', kcal: 600, carb_g: 90, protein_g: 20, fat_g: 10 }] }), repeatEntry('w2', 'walk', '2026-10-05', 'steps', { steps: 8500 })] });
  await openHome(page, { repeatLine: true, beforeLoad: async () => {
    await srv.install();
    await page.route(u => u.pathname === '/rest/v1/app_repeat_entries', async route => { // 진짜 서버처럼 물은 날짜만
      const q = new URL(route.request().url()).searchParams.getAll('day'), from = q.find(v => v.startsWith('gte.'))?.slice(4), to = q.find(v => v.startsWith('lte.'))?.slice(4);
      if (route.request().method() !== 'GET' || !from || !to) return route.fallback();
      asked.push(`${from}~${to}`);
      const other = to < '2026-10-01' ? await answer(asked) : null;
      return route.fulfill(other || { json: srv.state.entries.filter(e => e.day >= from && e.day <= to) });
    });
  } });
  await expect(chip(page, 'walk')).toBeVisible();
  return { errors, asked, srv };
}
async function goOld(page) {
  for (let i = 0; i < 17; i++) await page.locator('#homeView [data-journal-prev]').first().click();
  await page.locator(`#homeView [data-journal-date="${OLD}"]`).first().click();
}
for (const width of [344, 412, 880, 1280]) test(`홈 12주보다 옛 날짜: 걷기·식사·체크가 모두 했음으로 보이고, 안 읽은 달만 한 번 더 읽는다 (${width})`, async ({ page }) => {
  let go; const gate = new Promise(r => { go = r; });
  const { errors, asked } = await open(page, width, async () => { await gate; return null; });
  const first = asked[0].split('~')[0];
  await goOld(page);
  // 읽는 동안: 안 한 날로 그리지 않는다(줄 자리만).
  const line = page.locator('#journalRoot [data-repeat-line]');
  await expect(line).toHaveAttribute('aria-busy', 'true'); await expect(chip(page, 'walk')).toHaveCount(0);
  go();
  await expect(line).toHaveAttribute('aria-busy', 'false');
  for (const id of ['walk', 'meal', 'read']) await expect(chip(page, id)).toHaveAttribute('data-rec', 'true');
  await chip(page, 'meal').click(); await expect(page.locator('#journalRoot [data-repeat-field="meal"]')).toContainText('6월 10일 600kcal'); await chip(page, 'meal').click();
  // 이미 읽은 날은 다시 받지 않는다: 더 읽은 끝 날은 처음 읽은 첫날보다 앞, 같은 달 안에서 날을 바꿔도 다시 읽지 않는다.
  const more = asked.filter(a => a !== asked[0] && a.split('~')[1] < first); expect(more.length).toBeGreaterThan(0);
  expect(asked.slice(1).every(a => a.split('~')[1] < first)).toBe(true);
  const n = asked.length; await page.locator('#homeView [data-journal-date="2026-06-11"]').first().click();
  await expect(chip(page, 'walk')).toHaveAttribute('data-rec', 'false'); expect(asked.length).toBe(n);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(errors).toEqual([]);
});
test('홈 옛 날짜를 못 읽으면 안 했음으로 보이지 않고 [다시]로 읽는다 (412)', async ({ page }) => {
  let fail = true;
  const { errors } = await open(page, 412, async () => fail ? { status: 500, json: { message: '합성 실패' } } : null);
  await goOld(page);
  await expect(page.locator('#journalRoot [data-repeat-retry]')).toBeVisible(); await expect(chip(page, 'walk')).toHaveCount(0);
  fail = false; await page.locator('#journalRoot [data-repeat-retry]').click();
  await expect(chip(page, 'walk')).toHaveAttribute('data-rec', 'true'); await expect(chip(page, 'meal')).toHaveAttribute('data-rec', 'true');
  expect(errors).toEqual([]);
});
