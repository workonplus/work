import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, gotoRepeatDetail } from './helpers/repeat-server.mjs';
// HAB-모양바꾸기(요청 #4270, 설계 docs/design/repeat-tracks.md 2-2·3·13절 3판):
// ① [수정]에서 모양 바꾸기 — HABITAPPLY 뒤 설정 화면에 없음(아래 설명).
// ② 음주 = 기록만 — [수정]에 주기 고르기 없음, 시트·줄에 목표·연속 숫자 없음(옛 서버 값이 '주 2회'여도).
// 가짜 서버(helpers/repeat-server.mjs, 서버 함수 흉내 포함)·가짜 이름만. 시계 2026-10-06(화) 10:00 KST.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
const item = (page, id) => sheetBox(page).locator(`[data-repeat-item="${id}"]`);
const rpc = s => s.calls.filter(c => c.path.endsWith('/rpc/app_repeat_track_reshape'));
const trackPatches = s => s.calls.filter(c => c.method === 'PATCH' && c.path.endsWith('/app_repeat_tracks'));
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1);

async function boot(page, width, height, opts) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, opts);
  const home = await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(line(page).locator('[data-repeat-chip]').first()).toBeVisible();
  await line(page).locator('[data-repeat-open]').click();
  await expect(sheetBox(page)).toBeVisible();
  return { ...srv, home, errors };
}

// HABITAPPLY(확정 시안 설정 화면, 12/15): 설정 화면에는 '기록 방식(모양) 바꾸기' 줄이 없다 — ①은 화면에서 빠졌다(서버 함수 app_repeat_track_reshape는 그대로).
// 다시 둘지는 PR 댓글 '사용자 결정 필요'로 묻는다. 여기서는 ② 음주 = 기록만과, 설정 저장이 모양을 바꾸지 않음을 본다.
for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 음주 = 기록만 — 옛 '주 2회' 음주도 카드·세부에 목표·연속 숫자 없음, 설정에 주기 고르기 없음, 이름만 고쳐도 서버 주기는 기록만·모양 그대로`, async ({ page }) => {
    // 옛 화면이 만든 '주 2회' 음주: 지난주·이번 주 모두 2번.
    const days = ['2026-09-28', '2026-09-29', '2026-10-05', '2026-10-06'];
    const f = await boot(page, width, height, {
      tracks: [T('d', '음주', { shape: 'drink', cadence: 'weekly_n', per_week: 2 }), T('c', '가상 체크', { sort: 1 })],
      checks: days.map(day => ({ track_id: 'd', day })),
      entries: days.map((day, i) => E('d' + i, 'd', day, 'drink', { items: [{ type: 'beer', unit: 'glass', n: 1 }] })),
    });
    const card = sheetBox(page).locator('[data-repeat-card-item="d"]');
    await expect(card).not.toContainText(/주 2회|연속|채움|목표/);
    await expect(card.locator('.hv-verdict, .hv-cmp, .hv-wn')).toHaveCount(0); // 판단 줄·주 횟수 없음(달력 칸 날짜 '10/1'만)
    await expect(card.locator('[data-hv-drink].hv-on')).toHaveCount(4); // 마신 날만 칠한 달력
    // 줄 머리 n/m에 음주는 세지 않는다(기록만) — 가상 체크 하나만 해야 할 것.
    await expect(line(page).locator('[data-repeat-count]')).toHaveCount(0);
    await gotoRepeatDetail(sheetBox(page), 'd');
    await item(page, 'd').locator('[data-repeat-edit="d"]').click();
    const form = sheetBox(page).locator('[data-repeat-edit-box="d"]');
    await expect(form.locator('[data-hv-cad], [data-hv-step], [data-repeat-shape]')).toHaveCount(0);
    await expect(form.locator('.hv-ed-row').nth(2)).toContainText('정하지 않음');
    await form.locator('[data-hv-f="name"]').fill('가상 음주');
    await form.locator('[data-hv-ed-save]').click();
    await expect.poll(() => trackPatches(f.state).length).toBe(1);
    expect(trackPatches(f.state)[0].body).toMatchObject({ name: '가상 음주', cadence: 'log', per_week: null, weekdays: null });
    expect(trackPatches(f.state)[0].body).not.toHaveProperty('shape');
    expect(rpc(f.state)).toEqual([]);
    await expect(sheetBox(page).locator('[data-repeat-edit-box]')).toHaveCount(0); // 저장하면 세부로
    await expect(item(page, 'd').locator('.hv-detail-head .hv-c-name')).toHaveText('가상 음주');
    expect(await noOverflow(page)).toBe(true);
    expect(f.errors).toEqual([]);
  });
}
