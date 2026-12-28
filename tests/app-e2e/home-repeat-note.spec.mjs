import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { holdTouch } from './helpers/finger.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, gotoRepeatDetail } from './helpers/repeat-server.mjs';
import { homeLineReady } from './helpers/habit-panel.mjs';
// HAB-보기 C①(요청 #4184, 고른 안 docs/design/approved/repeat-carry.md): 습관 기록 → [노트로] 새 노트 한 장.
// 날짜 고르기 칸 머리 [노트로](기록 있는 날만) + 달력 날짜 칸 우클릭·꾹 누르기 = 같은 [노트로]. 노트 날짜 = 그 기록 날짜, 습관 기록은 그대로.
// 가짜 서버·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
const TRACKS = [
  T('w', '가상 걷기', { fields: { number_unit: '보' } }),
  T('r', '가상 달리기', { shape: 'distance', cadence: 'weekly_n', per_week: 3, sort: 1 }),
];
const CHECKS = [{ track_id: 'w', day: '2026-10-05', num: 3200, minutes: null, memo: '공원 한 바퀴' }];
const ENTRIES = [E('r1', 'r', '2026-10-04', 'distance', { sport: 'run', meters: 5200, seconds: 1800 })];

// FIXD-4585(VF121h): 홈에서 연 날짜 칸 메뉴도 공용 메뉴 상자 모양(.basket-link-menu, base-ui.css)이어야 한다 — 전에는 모양 CSS가
// 다른 화면 CSS(workplace-detail.css)에만 있어 홈에서는 브라우저 기본 팝오버 모양(검은 굵은 테두리·누른 자리와 먼 곳)으로 떴다.
async function expectSharedMenuLook(page, menu, cell) {
  const look = await menu.evaluate(el => { const c = getComputedStyle(el), r = el.getBoundingClientRect(); return { position: c.position, border: c.borderTopWidth, radius: c.borderTopLeftRadius, shadow: c.boxShadow, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, vw: innerWidth, vh: innerHeight }; });
  expect(look.position).toBe('fixed');
  expect(look.border, '공용 가는 테두리(1px)').toBe('1px');
  expect(look.radius).not.toBe('0px');
  expect(look.shadow).not.toBe('none');
  expect(look.rect.left).toBeGreaterThanOrEqual(0);
  expect(look.rect.top).toBeGreaterThanOrEqual(0);
  expect(look.rect.right).toBeLessThanOrEqual(look.vw);
  expect(look.rect.bottom).toBeLessThanOrEqual(look.vh);
  // FIXF-4585: 메뉴 줄 단추가 공용 메뉴 줄 모양(높이 = 누르는 칸 기준값)을 그대로 받는다 — `row-act`가 28px로 덮으면 '창보다 긴 메뉴'로 잘못 판정돼 아래 흐림 가림이 상자를 흐리게 한다.
  const row = await menu.evaluate(el => { const b = el.querySelector('button'), t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kptu-touch-target')) || 44; return { h: b.getBoundingClientRect().height, token: t, below: el.hasAttribute('data-scroll-below'), dense: el.hasAttribute('data-dense'), mask: getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage || 'none' }; });
  expect(row.h, '메뉴 줄 높이 = 공용 줄 높이').toBeCloseTo(row.token, 0);
  expect(row.below, '짧은 메뉴에 아래 흐림 없음').toBe(false);
  expect(row.dense).toBe(false);
  expect(row.mask).toBe('none');
  const c = await cell.boundingBox();
  const gap = Math.max(look.rect.left - (c.x + c.width), c.x - look.rect.right, look.rect.top - (c.y + c.height), c.y - look.rect.bottom, 0);
  expect(gap, '메뉴는 누른 칸 바로 옆').toBeLessThan(60);
}

async function boot(page, width, height) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: TRACKS, checks: CHECKS, entries: ENTRIES });
  const notes = [];
  const install = async () => {
    await srv.install();
    const p = page;
    // 새 노트 POST만 잡는다(다른 노트 읽기는 앞 길로).
    await p.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async route => {
      const req = route.request(), body = req.method() === 'POST' ? JSON.parse(req.postData() || '{}') : null;
      if (body?.kind !== 'note') return route.fallback();
      notes.push(body);
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify([{ id: '00000000-0000-4000-8000-00000000a001', ...body, created_at: '2026-10-06T01:00:00Z', updated_at: '2026-10-06T01:00:00Z' }]) });
    });
  };
  await openHome(page, { repeatLine: true, beforeLoad: install });
  await homeLineReady(page, TRACKS);
  await line(page).locator('[data-repeat-open]').click();
  const sheet = sheetBox(page);
  await expect(sheet).toHaveCount(1);
  return { srv, notes, errors, sheet };
}

test('412: 기록한 날을 누르면 날짜 칸 머리에 [노트로] — 새 노트 한 장(제목·노트 날짜·글), 습관 기록은 그대로', async ({ page }) => {
  const f = await boot(page, 412, 915);
  const item = await gotoRepeatDetail(f.sheet, 'w');
  await item.locator('[data-repeat-day="2026-10-03"]').click();
  await expect(item.locator('[data-repeat-pick-panel]')).toHaveCount(1);
  await expect(item.locator('[data-repeat-pick-note]'), '기록 없는 날에는 [노트로]가 없다').toHaveCount(0);
  await item.locator('[data-repeat-day="2026-10-05"]').click();
  const btn = item.locator('[data-repeat-pick-note]');
  await expect(btn).toHaveText('노트로');
  await btn.click();
  await expect.poll(() => f.notes.length).toBe(1);
  const n = f.notes[0];
  expect(n.kind).toBe('note');
  expect(n.title).toBe('가상 걷기 10.5');
  expect(n.raw_text).toBe('2026-10-05 가상 걷기 3200보\n공원 한 바퀴');
  expect(n.occurred_at).toBe('2026-10-05T03:00:00.000Z');
  await expect(page.locator('.kptu-notice-text')).toContainText("노트 '가상 걷기 10.5'를 만들었어요.");
  await expect(page.locator('.kptu-notice-action', { hasText: '열기' })).toHaveCount(1);
  // 습관 기록은 고치거나 지우지 않는다.
  expect(f.srv.state.calls.filter(c => c.method !== 'GET')).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('1280: 달력 날짜 칸 우클릭 = [노트로] 메뉴(기록 있는 날만), 누르면 새 노트', async ({ page }) => {
  const f = await boot(page, 1280, 900);
  const item = await gotoRepeatDetail(f.sheet, 'r');
  await item.locator('[data-repeat-day="2026-10-03"]').click({ button: 'right' });
  await expect(page.locator('#hrpCellMenu:not([hidden])'), '기록 없는 날은 메뉴 없음').toHaveCount(0);
  const cell = item.locator('[data-repeat-day="2026-10-04"]');
  await cell.click({ button: 'right' });
  const menu = page.locator('#hrpCellMenu');
  await expect(menu).toBeVisible();
  await expectSharedMenuLook(page, menu, cell);
  await menu.locator('[data-repeat-menu-note]').click();
  await expect.poll(() => f.notes.length).toBe(1);
  expect(f.notes[0].title).toBe('가상 달리기 10.4');
  expect(f.notes[0].raw_text.split('\n')[0]).toBe('2026-10-04 가상 달리기 5.20km');
  expect(f.notes[0].occurred_at).toBe('2026-10-04T03:00:00.000Z');
  expect(f.errors).toEqual([]);
});

test('412: 날짜 칸 꾹 누르기 메뉴도 홈에서 공용 메뉴 모양·화면 안·누른 칸 옆', async ({ page }) => {
  const f = await boot(page, 412, 915);
  const item = await gotoRepeatDetail(f.sheet, 'w');
  const cell = item.locator('[data-repeat-day="2026-10-05"]');
  await holdTouch(cell); // 폰 꾹 누르기(CDP 손가락)
  const menu = page.locator('#hrpCellMenu');
  await expect(menu).toBeVisible();
  await expectSharedMenuLook(page, menu, cell);
  await expect(menu.locator('[data-repeat-menu-note]')).toBeVisible();
  expect(f.errors).toEqual([]);
});
