import { test, expect } from '@playwright/test';
import { openOccasions, SEED, U } from './helpers/occasion-server.mjs';

// 기능 점검 12/28 12번: 생활 › 경조사 — ① 새로 적기의 '낸 돈'을 읽을 수 없으면 아무것도 저장하지 않고 그 칸에서 알린다 ② 휴지통에서 되살리면 구글 일정도 다시 만든다(설계 docs/design/occasions.md 5-2).
// 가짜 서버·가짜 이름만.
const SIZES = [['폰 412', 412, 860], ['PC 1280', 1280, 900]];
const EV12 = { ev12: { start: '2026-10-09T03:30:00.000Z', allDay: false, location: '가상웨딩홀 2층 가람홀' } };
const home = page => page.locator('#occasionsView .occ-home'), layer = page => page.locator('#occasionLayer');
const said = (page, text) => page.locator('.kptu-notice', { hasText: text });
const did = (srv, action) => srv.state.cal.filter(c => c.action === action).length;
const kept = (srv, k) => srv.state.occasions.find(o => o.id === U(k));
async function trash(page, name) {
  await home(page).locator('[data-occ="open"]', { hasText: name }).click(); await layer(page).locator('[data-occ="delete"]').click();
  await home(page).locator('[data-occ="trash"]').click();
}

for (const [label, width, height] of SIZES) test.describe(label, () => {
  test('낸 돈을 읽을 수 없으면 저장하지 않고 그 칸으로: 고치면 경조사와 돈이 함께 저장된다', async ({ page }) => {
    const { srv, errors } = await openOccasions(page, { width, height, ...SEED(), calendar: false });
    await home(page).locator('[data-occ="add"]').click();
    await layer(page).locator('#occName').fill('가짜 사람'); await layer(page).locator('#occDate').fill('2026-12-01');
    const out = layer(page).locator('#occFOut');
    for (const wrong of ['5만', '-50000', '1.5']) {
      await out.fill(wrong); await layer(page).locator('[data-occ="save"]').click();
      await expect(said(page, '금액을 확인해 주세요').last()).toBeVisible(); await expect(out).toBeFocused(); await expect(out).toHaveValue(wrong); expect(srv.writes()).toEqual([]);
    }
    await out.fill('50,000'); await layer(page).locator('[data-occ="save"]').click();
    await expect.poll(() => srv.writes().map(c => `${c.method} ${c.name}`)).toEqual(['POST people', 'POST occasions', 'POST money']);
    expect(srv.writes().at(-1).body.amount).toBe(50000); expect(errors).toEqual([]);
  });

  test('휴지통에서 되살리면 일정도 다시 하나만 만들고, 새로고침한 뒤 되살려도 같다', async ({ page }) => {
    const { srv, errors } = await openOccasions(page, { width, height, ...SEED(), events: EV12 });
    await trash(page, '한가람');
    await expect.poll(() => did(srv, 'delete-event')).toBe(1); expect(Object.keys(srv.state.events)).toEqual([]);
    await page.reload(); await page.waitForFunction(() => document.querySelector('#appView')?.classList.contains('kptu-ui-ready'));
    await home(page).locator('[data-occ="trash"]').click();
    await page.locator('#occasionsView [data-tr-restore]').click();
    await expect(said(page, '되살렸어요').last()).toContainText('일정에 넣음');
    expect(did(srv, 'create-event')).toBe(1); expect(Object.keys(srv.state.events)).toHaveLength(1);
    expect(kept(srv, 12)).toMatchObject({ deleted_at: null, event_id: Object.keys(srv.state.events)[0] });
    await home(page).locator('[data-occ="open"]', { hasText: '한가람' }).click();
    await expect(layer(page).locator('[data-occ-cal]')).toContainText('구글 일정에 있음'); expect(errors).toEqual([]);
  });

  test('사람을 되살리면 그 사람 경조사의 일정도 다시 만든다. 일정이 없던 경조사는 만들지 않는다', async ({ page }) => {
    const { srv, errors } = await openOccasions(page, { width, height, ...SEED(), events: EV12 });
    await home(page).locator('[data-occ="view"][data-v="people"]').click();
    await home(page).locator('[data-occ="person"]', { hasText: '한가람' }).click(); await layer(page).locator('[data-occ="delete"]').click();
    await expect.poll(() => did(srv, 'delete-event')).toBe(1);
    await home(page).locator('[data-occ="trash"]').click(); await page.locator('#occasionsView [data-tr-restore]').click();
    await expect.poll(() => did(srv, 'create-event')).toBe(1); await expect.poll(() => Object.keys(srv.state.events).length).toBe(1);
    expect(kept(srv, 12).event_id).toBe(Object.keys(srv.state.events)[0]); expect(kept(srv, 17).event_id).toBeNull(); expect(errors).toEqual([]);
  });

  test('일정을 다시 만들지 못하면 경조사는 되살아나고 일정은 못 넣었다고 알린다', async ({ page }) => {
    const { srv } = await openOccasions(page, { width, height, ...SEED(), events: EV12 });
    await trash(page, '한가람'); await expect.poll(() => did(srv, 'delete-event')).toBe(1);
    srv.state.fail.add('CAL create-event');
    await page.locator('#occasionsView [data-tr-restore]').click();
    await expect(said(page, '구글 일정에는 넣지 못했어요').last()).toBeVisible();
    await expect.poll(() => kept(srv, 12)).toMatchObject({ deleted_at: null, event_id: null });
  });
});
