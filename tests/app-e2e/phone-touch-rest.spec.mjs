// CC149-K 폰에서 누르는 자리: 보이는 크기는 그대로, 실제로 눌리는 높이만 넓힌다(보이는 상자가 아니라 가운데에서 위아래로 나가며 눌리는 끝을 잰다).
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {finger} from './helpers/finger.mjs';
import {start, openFiles, phoneFolder} from './helpers/files-server.mjs';
import {clickView} from './helpers/shell-navigation.mjs';

const hit = async (page, selector) => {
  const line = page.locator(selector).locator('visible=true').first();
  await expect(line).toBeVisible();
  return line.evaluate(el => {
    const r = el.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height / 2;
    const own = at => { const top = document.elementFromPoint(x, at); return !!top && (el === top || el.contains(top)); };
    const reach = step => { let n = 0; while (n < 60 && own(y + step * (n + 1))) n++; return n; };
    return {seen: Math.round(r.height), hit: own(y) ? reach(-1) + reach(1) + 1 : 0};
  });
};
test.use({viewport: {width: 412, height: 900}});

test('드라이브 폴더 안: 정렬·새 폴더·업로드·경로', async ({page}) => {
  await start(page, 412); await openFiles(page, 412);
  await phoneFolder(page, 'od');
  for (const sel of ['.fx-top [data-fx-sort]', '[data-fx-mkdir]', '[data-fx-upload]']) {
    const got = await hit(page, sel);
    expect(got.hit, sel).toBeGreaterThanOrEqual(36);
  }
});
test('읽을 거리 제목 옆 고르기', async ({page}) => {
  await finger(page); await openHome(page); await clickView(page, 'outside');
  const got = await hit(page, '.read-title-pick');
  expect(got.hit).toBeGreaterThanOrEqual(36);
});

test('드라이브 하위 폴더: 위치 줄 이름', async ({page}) => {
  await start(page, 412); await openFiles(page, 412);
  await page.locator('#filesRoot [data-fx-tree] [data-fx-fold="od:OD!1"] .ft-main').click();
  await phoneFolder(page, 'od', 'OD!1');
  const got = await hit(page, '#filesRoot .ft-focus-anc .ft-focus-step');
  expect(got.seen).toBeLessThanOrEqual(24); // 보이는 크기는 그대로
  expect(got.hit).toBeGreaterThanOrEqual(30);
});

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const row = n => ({id: `10000000-0000-4000-8000-00000000000${n}`, workspace_id: 'w', kind: 'basket', title: null, raw_text: `지어낸 업데이트 ${n}`, occurred_at: `2026-10-06T0${n}:00:00Z`, created_at: '2026-10-06T00:00:00Z', updated_at: '2026-10-06T00:00:00Z', archived_at: null, ai_export_allowed: true, metadata: {}, attachments: []});
const openForget = async page => {
  await openHome(page, {beforeLoad: () => page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', route => {
    const q = new URL(route.request().url()).searchParams;
    return route.fulfill({json: route.request().method() !== 'GET' || q.get('metadata') || (q.get('kind') && q.get('kind') !== 'eq.basket') ? [] : [row(1), row(3)]});
  })});
  await page.evaluate(() => window.KPTURouter.go('basket'));
};
test('잊지 말기 날짜 줄: 넓힌 자리가 다음 줄 글을 덮지 않는다', async ({page}) => {
  await finger(page); await openForget(page);
  const metas = page.locator('#basketView [data-forget-section] .nbx-list .nbx-meta-open');
  await expect(metas).toHaveCount(2);
  expect((await hit(page, '#basketView [data-forget-section] .nbx-list .nbx-meta-open')).hit).toBeGreaterThanOrEqual(26);
  const second = page.locator('#basketView [data-forget-section] .nbx-list .nbx-body-btn').nth(1);
  expect(await second.evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + 20, r.top + 2)); })).toBe(true);
});
test('PC 잊지 말기: 글·날짜·동작이 한 줄', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900}); await openForget(page);
  const item = page.locator('#basketView [data-forget-section] .nbx-list .nbx-item').first();
  await expect(item).toBeVisible();
  const mid = sel => item.locator(sel).evaluate(el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; });
  expect(Math.abs(await mid('.nbx-body') - await mid('.nbx-row2'))).toBeLessThan(4);
});
