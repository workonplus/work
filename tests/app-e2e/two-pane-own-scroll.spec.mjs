import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { fingerScroll } from './helpers/finger-scroll.mjs';

// NSP1(요청 #4117, 사용자 12/11 "폴드 펼침 화면 좌우 스크롤이 구분 작동 해야하는데 왼쪽에서 스크롤 해도 우측에서 스크롤이 먹힘"):
// 두 칸 화면(왼쪽 폴더 나무 | 오른쪽 목록)에서 각 칸은 자기 스크롤만 움직인다 — 손가락·마우스 휠 둘 다.
// 원인(사실): 화면에 붙어 따로 스크롤하는 칸(공용 follow-pane.js의 .kptu-follow-pane)은 overscroll-behavior가 auto라,
// 칸이 짧거나(굴릴 것 없음) 칸 끝에 닿으면 미는 손가락·휠이 문서 스크롤로 넘어가 옆 칸(문서와 함께 움직이는 오른쪽 목록)이 움직였다.
// 서버는 흉내, 이름은 모두 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const fid = i => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
async function fixture(page, width, { folderCount = 3, noteCount = 80 } = {}) {
  await page.setViewportSize({ width, height: 800 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const at = i => new Date(Date.UTC(2026, 9, 1) + i * 3600e3).toISOString();
  const row = i => ({ id: `n${i}`, workspace_id: 'w', kind: 'note', title: `가상 노트 ${String(i).padStart(3, '0')}`, raw_text: '본문', occurred_at: at(i), created_at: at(i), updated_at: at(i), archived_at: null, ai_export_allowed: true, attachments: [], metadata: i % 2 ? { folder_id: fid(0) } : {} });
  const rows = Array.from({ length: noteCount }, (_, i) => row(i));
  const folders = Array.from({ length: folderCount }, (_, i) => ({ id: fid(i), workspace_id: 'w', parent_id: null, name: `가상 폴더 ${String(i).padStart(2, '0')}`, sort_order: 1024 * (i + 1), created_at: '2026-10-01T00:00:00Z' }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const q = new URL(r.request().url()).searchParams;
    return r.request().method() === 'GET' ? r.fulfill({ json: rows.slice(Number(q.get('offset') || 0)).map(x => structuredClone(x)) }) : r.fulfill({ status: 500, json: {} });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-nx-count]')).toHaveText(`노트 · ${noteCount}`);
  return { errors };
}
const tree = page => page.locator('[data-nx-tree]');
const pane = page => page.locator('[data-nx-body] > .nx-pane');
const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
// 오른쪽 목록이 움직였는지: 오른쪽 칸 첫 줄의 화면 위 자리 + 문서 스크롤 + (있으면) 칸 안 스크롤.
const rightState = page => pane(page).evaluate(el => ({ top: Math.round(el.getBoundingClientRect().top), own: el.scrollTop, doc: Math.round(scrollY) }));
const center = async loc => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 300) }; };

for (const width of [690, 884, 1280]) { // 690 = 실제 펼친 폴드(폰 틀)
  const input = width < 1000 ? '손가락' : '마우스 휠';
  const push = async (page, loc, dy) => {
    const { x, y } = await center(loc);
    if (width < 1000) { for (let i = 0; i < Math.ceil(dy / 250); i++) await fingerScroll(page, { x, y: Math.max(y, 320), dy: 250 }); }
    else { await page.mouse.move(x, y); for (let i = 0; i < 4; i++) await page.mouse.wheel(0, dy / 4); }
    await page.waitForTimeout(400); await settle(page);
  };

  test(`${width} ${input}: 짧은 왼쪽 나무를 밀어도 오른쪽 목록은 그대로, 오른쪽을 밀면 오른쪽만`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors } = await fixture(page, width);
    await expect(tree(page)).toBeVisible(); await expect(pane(page)).toBeVisible();
    await expect(pane(page).locator('[data-nx-note]')).toHaveCount(80);
    await settle(page);
    // 나무는 짧다(굴릴 것 없음), 오른쪽 목록은 화면보다 길다.
    expect(await tree(page).evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    const before = await rightState(page);
    await push(page, tree(page), 500);
    expect(await rightState(page), '왼쪽을 밀면 오른쪽 목록은 그대로').toEqual(before);
    await push(page, pane(page), 500);
    const after = await rightState(page);
    expect(after.doc + after.own, '오른쪽을 밀면 오른쪽 목록이 움직임').toBeGreaterThan(before.doc + before.own + 100);
    const treeTop = await tree(page).evaluate(el => [Math.round(el.getBoundingClientRect().top), el.scrollTop]);
    await push(page, pane(page), 300);
    expect(await tree(page).evaluate(el => [Math.round(el.getBoundingClientRect().top), el.scrollTop]), '오른쪽을 밀어도 왼쪽 나무는 제자리').toEqual(treeTop);
    expect(errors).toEqual([]);
  });

  test(`${width} ${input}: 긴 왼쪽 나무는 자기만 굴러가고, 끝에 닿아도 오른쪽으로 넘어가지 않는다`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors } = await fixture(page, width, { folderCount: 70 });
    await expect(tree(page).locator('[data-nx-folder]')).toHaveCount(70);
    await settle(page);
    expect(await tree(page).evaluate(el => el.scrollHeight > el.clientHeight + 200)).toBe(true);
    const before = await rightState(page);
    await push(page, tree(page), 600);
    expect(await tree(page).evaluate(el => el.scrollTop), '왼쪽 나무가 굴러감').toBeGreaterThan(100);
    expect(await rightState(page), '오른쪽은 그대로').toEqual(before);
    // 나무 끝까지 내린 뒤 더 밀어도 오른쪽(문서)으로 넘어가지 않는다.
    await tree(page).evaluate(el => { el.scrollTop = el.scrollHeight; }); await settle(page);
    await push(page, tree(page), 600);
    expect(await rightState(page), '끝에 닿아도 오른쪽은 그대로').toEqual(before);
    expect(errors).toEqual([]);
  });
}

test('690↔884: 폴드에서 화면 크기가 바뀌어도(틀이 바뀜) 왼쪽 나무는 다시 재어 화면 안에서 따로 굴러간다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await fixture(page, 690, { folderCount: 70 });
  await expect(tree(page).locator('[data-nx-folder]')).toHaveCount(70);
  const box = () => tree(page).evaluate(el => ({ own: el.scrollHeight > el.clientHeight + 200, sticky: getComputedStyle(el).position === 'sticky', inside: el.getBoundingClientRect().bottom <= innerHeight + 1, narrow: el.classList.contains('kptu-follow-narrow') }));
  for (const [width, narrow] of [[690, true], [884, false], [690, true]]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(box).toEqual({ own: true, sticky: true, inside: true, narrow });
  }
  expect(errors).toEqual([]);
});

test('412 손가락: 한 칸(폰)은 지금처럼 화면 스크롤 하나', async ({ page }) => {
  test.setTimeout(90000);
  await fixture(page, 412);
  await expect(tree(page)).toBeHidden();
  await settle(page);
  // 폴더가 접혀 있어 화면이 짧다 — 시험만 쓰는 긴 여백으로 문서를 길게 만든다(pc-scroll-one.spec.mjs와 같은 방법).
  await page.addStyleTag({ content: '#basketView::after{content:"";display:block;height:2400px}' }); await settle(page);
  for (let i = 0; i < 2; i++) await fingerScroll(page, { x: 200, y: 500, dy: 250 });
  await page.waitForTimeout(400);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
});
