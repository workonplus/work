import { test, expect } from '@playwright/test';
import { linkFixture, openNotes, openNote, linksOf, sheet, reading, U, N1, SB } from './helpers/record-links-fixture.mjs';
import { start, openFiles } from './helpers/files-server.mjs';
import { screenFind } from './helpers/screen-find.mjs';
import { openHome } from './helpers/home-entry.mjs';

// 기능 점검 12/28 10번: 자료가 많아져도 뒤가 조용히 잘리지 않는다 — ① [연결하기] 창은 최근 300개 밖의 것도 찾으면 서버에서 찾아 잇는다 ② 통화함은 600줄 뒤도 읽는다
// ③ 파일 찾기는 상한(300개)에 닿으면 더 있다고 알린다. 가짜 서버·가짜 이름만.
const day = i => new Date(Date.parse('2026-10-05T00:00:00Z') - i * 60000).toISOString();

for (const width of [412, 1280]) {
  test(`연결하기: 최근 300개에 없는 저장한 글도 찾아서 잇는다 (${width})`, async ({ page }) => {
    const rows = Array.from({ length: 330 }, (_, i) => reading(U(8, i + 1), i === 329 ? '아주 오래된 가짜 글' : `가짜 글 ${i + 1}`, { saved_at: day(i) }));
    const f = await linkFixture(page, width, { readings: rows }), asks = [];
    let fail = false;
    await page.route(SB + '/rest/v1/app_reading_items**', async route => {
      const q = new URL(route.request().url()).searchParams, or = q.get('or');
      if (!or) return route.fallback();
      asks.push(or); if (fail) return route.fulfill({ status: 500, json: { message: 'x' } });
      const want = or.match(/title\.ilike\."\*(.*?)\*"/)[1].split('*');
      return route.fulfill({ json: rows.filter(r => want.every(w => r.title.includes(w))).slice(0, 300).map(r => ({ id: r.id, title: r.title, site: r.site, url: r.url })) });
    });
    await openNotes(page); await openNote(page, N1);
    await linksOf(page).locator('[data-link-add]').click(); await expect(sheet(page)).toBeVisible();
    await sheet(page).locator('[data-link-chip="reading"]').click();
    await expect(sheet(page).locator('[data-sheet-value^="reading:"]')).toHaveCount(300); expect(asks).toEqual([]);
    const find = sheet(page).locator('[data-sheet-search]'), hit = sheet(page).locator(`[data-sheet-value="reading:${rows[329].id}"]`), none = sheet(page).locator('[data-sheet-empty]');
    // 이어 치면 한 번만 묻는다: 글자 사이가 벌어지는 느린 기계에서도 같게, 한 차례 안에서 한 글자씩 넣는다(진짜 자판은 사이가 벌어지면 두 번 묻는 것이 맞다).
    await find.focus();
    await find.evaluate((el, word) => { for (const ch of word) { el.value += ch; el.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' })); } }, '아주 오래된');
    await expect(none).toBeHidden(); // 서버에 묻는 동안 '없음'이라고 하지 않는다
    await expect(hit).toBeVisible(); await expect(find).toBeFocused(); await expect(find).toHaveValue('아주 오래된'); expect(asks).toHaveLength(1);
    await find.fill('세상에 없는 글'); await expect(none).toBeVisible();
    fail = true; await find.fill('또 없는 글'); await expect(sheet(page).locator('[data-sheet-more]')).toHaveText('더 찾지 못했어요. 잠시 뒤 다시 찾아 주세요.'); await expect(none).toBeHidden();
    fail = false; await find.fill('아주 오래된'); await expect(hit).toBeVisible(); await hit.click();
    await sheet(page).locator('[data-sheet-save]').click();
    await expect.poll(() => f.db.calls.filter(c => c[0] === 'add').length).toBe(1);
    expect(f.db.ties[0].b).toEqual(['reading', rows[329].id]); expect(f.errors).toEqual([]);
  });

  test(`파일 찾기: 300개를 꽉 채우면 더 있을 수 있다고 한 줄로 알리고, 모자라면 알리지 않는다 (${width})`, async ({ page }) => {
    const { server, errors } = await start(page, width);
    const base = server.items.find(i => !i.is_folder && i.source === 'od');
    for (let i = 0; i < 320; i++) server.items.push({ ...base, item_id: `many-${i}`, name: `가짜묶음 ${i}.txt` });
    await page.route('**/rest/v1/rpc/app_cloud_find_in', async route => { const max = route.request().postDataJSON().p_limit; if (max > 300) return route.fulfill({ status: 400, json: { message: 'CLOUD_FIND_BAD_LIMIT' } }); await route.fallback(); });
    await openFiles(page, width);
    const find = await screenFind(page), cut = page.locator('#filesRoot [data-fx-find-cut]');
    await find.fill('가짜묶음'); await expect(cut).toHaveText('300개까지만 보여요 · 찾는 말을 더 넣어 주세요');
    await find.fill('가짜묶음 31'); await expect(page.locator('#filesRoot .fx-with-path').last()).toBeVisible(); await expect(cut).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('통화함: 600줄이 넘어도 가장 옛 통화까지 읽는다(120일 안)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  const calls = Array.from({ length: 1250 }, (_, i) => ({ id: `60000000-0000-4000-8000-${String(i).padStart(12, '0')}`, workspace_id: 'w', source: 'call', day: day(i * 60).slice(0, 10), occurred_at: day(i * 60), title: `가짜 통화 ${i + 1}`, points: [], hidden_at: null, organization_id: null }));
  await openHome(page, { beforeLoad: () => page.route('**/rest/v1/app_feed_items**', r => {
    const q = new URL(r.request().url()).searchParams; if (r.request().method() !== 'GET' || q.get('source') !== 'eq.call') return r.fallback();
    const at = Number(q.get('offset') || 0), limit = Math.min(1000, Number(q.get('limit') || 1000));
    return r.fulfill({ json: calls.slice(at, at + limit) });
  }) });
  const got = await page.evaluate(async () => { const m = await import('./feed-data.js'); const rows = await m.readFeed('call'); return [rows.length, rows.at(-1).title]; });
  expect(got).toEqual([1250, '가짜 통화 1250']);
});
