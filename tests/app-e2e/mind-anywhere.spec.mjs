import { test, expect } from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import { openMind, pause, ago } from './helpers/mind-server.mjs';
import { OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';

// MIND-TAB ③(docs/design/approved/mind-tab.md B '어디서나'): 모든 화면 머리 줄의 ‖ 단추(잠깐 멈춤)와 다시 볼 때 앱 안 알림.
// 가짜 서버·가짜 글만. 전체 기능 작업공간(full_app)에서만 단추가 있다.
test.use({ hasTouch: true });
const view = page => page.evaluate(() => window.KPTURouter?.current);
const layer = page => page.locator('#mindLayer');
const btn = page => page.locator('[data-mind-pause]:visible');
// 보이는 머리 줄(폰·폴드 = 화면 이름 줄, PC = 위 줄)의 누를 것들 자리·폭. ‖ 단추는 뺀다.
const headShape = page => page.evaluate(() => {
  const host = [...document.querySelectorAll('#appView > .mobile-shell-header, [data-app-topline]')].find(el => el.getBoundingClientRect().width > 0);
  if (!host) return null; // 공용 머리 줄이 없는 화면(폰 홈은 자체 머리)
  const items = [...host.querySelectorAll('button, a, input, [role="button"]')].filter(el => !el.matches('[data-mind-pause]') && el.getBoundingClientRect().width > 0);
  const r = el => { const b = el.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), x: Math.round(b.left), y: Math.round(b.top) }; };
  const pause = host.querySelector(':scope > [data-mind-pause]');
  return { host: host.matches('[data-app-topline]') ? 'top' : 'head', hostH: Math.round(host.getBoundingClientRect().height), items: items.map(el => ({ key: el.getAttribute('aria-label') || el.dataset.view || el.className, ...r(el) })),
    pause: pause ? r(pause) : null, hostRight: Math.round(host.getBoundingClientRect().right), over: document.documentElement.scrollWidth - innerWidth };
});
// 머리 줄이 다 그려질 때까지(화면이 제 찾기 칸·단추를 늦게 놓는 것까지) 기다린 모양: 1.5초 동안 그대로일 때.
async function settled(page) { let prev = null, same = 0; for (let i = 0; i < 40; i++) { const now = JSON.stringify(await headShape(page)); same = now === prev ? same + 1 : 0; if (same >= 5) break; prev = now; await page.waitForTimeout(300); } return JSON.parse(prev); }
// 폭이 늘었다 줄었다 하는 칸은 찾기 글 칸 하나(남는 자리를 채우는 칸)다. 그 칸은 ‖ 단추만큼만 좁아지고, 나머지 누를 것의 폭·높이는 그대로여야 한다.
const FLEX = 'gs-input';
const sizes = shape => shape.items.filter(it => it.key !== FLEX).map(({ key, w, h }) => ({ key, w, h }));
const flexW = shape => shape.items.find(it => it.key === FLEX)?.w ?? null;

for (const [width, height] of [[344, 800], [412, 860], [884, 900], [1280, 860]]) for (const query of ['?view=home', '?view=calendar', '?view=habits']) {
  test(`폭 ${width} ${query}: ‖ 단추가 처음부터 자리에 있고, 다른 단추의 폭·높이·머리 줄 높이가 그대로, 넘침 없음`, async ({ page }) => {
    test.setTimeout(90000);
    // 기준: 전체 기능 키가 없는 작업공간(단추 없음)
    asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
    await openMind(page, { width, height, query, features: OPERATOR_MENU_FEATURES.filter(f => f !== 'calls') });
    await expect.poll(() => view(page)).toBe(query.replace('?view=', ''));
    await expect(page.locator('[data-mind-pause]')).toHaveCount(0);
    const base = await settled(page);
    // 공용 머리 줄이 없는 화면(폰·폴드의 홈은 화면 이름 줄이 없다)에는 단추도 없다 — PR 글 '못 한 것'.
    if (!base) { const { errors } = await openMind(page, { width, height, query }); await expect.poll(() => view(page)).toBe(query.replace('?view=', '')); await expect(btn(page)).toHaveCount(0); expect(await headShape(page)).toBeNull(); expect(errors).toEqual([]); return; }
    // 전체 기능 작업공간
    const { errors } = await openMind(page, { width, height, query });
    await expect.poll(() => view(page)).toBe(query.replace('?view=', ''));
    // 화면이 열린 그 순간 이미 자리에 있다(기다려서 나타나는 것이 아님)
    expect(await page.locator('[data-mind-pause]').count()).toBe(2);
    expect(await btn(page).count()).toBe(1);
    const first = await settled(page);
    expect(first.host).toBe(base.host);
    expect(sizes(first)).toEqual(sizes(base)); // 다른 단추의 폭·높이 그대로
    if (flexW(base) !== null) { const lost = flexW(base) - flexW(first); expect(lost).toBeGreaterThanOrEqual(0); expect(lost).toBeLessThanOrEqual(first.pause.w + 8); expect(flexW(first)).toBeGreaterThanOrEqual(240); test.info().annotations.push({ type: 'search-width', description: `${width}${query}: ${flexW(base)} → ${flexW(first)}` }); console.log(`MIND-HEAD ${width}${query} 찾기 칸 ${flexW(base)} → ${flexW(first)} · ‖ ${first.pause.w}×${first.pause.h}`); }
    else console.log(`MIND-HEAD ${width}${query} 찾기 글 칸 없음 · ‖ ${first.pause.w}×${first.pause.h}`);
    expect(first.hostH).toBe(base.hostH);
    expect(first.over).toBeLessThanOrEqual(0);
    expect(first.pause.w).toBeGreaterThanOrEqual(first.host === 'top' ? 28 : 18); expect(first.pause.x + first.pause.w).toBeLessThanOrEqual(first.hostRight + 1);
        // 세로 자리는 그대로. 가로는 ‖ 단추가 들어선 만큼(단추 폭 + 틈)까지만 밀린다(PC는 왼쪽, 폰은 이름 뒤라 오른쪽). 폰 줄 맨 끝 단추는 제자리다.
    let moved = 0;
    for (const [i, it] of first.items.entries()) { const was = base.items[i]; expect(it.y).toBe(was.y); const dx = first.host === 'top' ? was.x - it.x : it.x - was.x; expect(dx).toBeGreaterThanOrEqual(0); expect(dx).toBeLessThanOrEqual(first.pause.w + 8); moved = Math.max(moved, dx); }
    if (first.host === 'head' && first.items.length > 1) expect(Math.abs(first.items.at(-1).x + first.items.at(-1).w - base.items.at(-1).x - base.items.at(-1).w)).toBeLessThanOrEqual(1);
    console.log(`MIND-MOVE ${width}${query} 다른 것이 밀린 가장 큰 값 ${moved}px`);
    await expect(btn(page)).toHaveAttribute('aria-label', '잠깐 멈춤');
    expect(errors).toEqual([]);
  });
}

test('폰 412: 일정 화면에서 ‖ → 잠깐 멈춤 겹(모양 붙음) → 넣어 두기 → 보던 화면(일정) 그대로', async ({ page }) => {
  const { srv, errors } = await openMind(page, { query: '?view=calendar' });
  await expect.poll(() => view(page)).toBe('calendar');
  await btn(page).click();
  await expect(layer(page)).toBeVisible();
  await expect(layer(page).locator('.mind-layer-title')).toHaveText('잠깐 멈춤');
  expect(await layer(page).evaluate(el => getComputedStyle(el).position)).toBe('fixed');
  expect(await layer(page).locator('button.primary').evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  await layer(page).locator('#mindSaid').fill('가짜 말');
  await layer(page).locator('[data-mind="p-save"]').click();
  await expect(layer(page)).toBeHidden();
  await expect.poll(() => srv.writes().length).toBe(1);
  expect(srv.writes()[0]).toMatchObject({ method: 'POST', name: 'pauses', body: { said: '가짜 말' } });
  expect(await view(page)).toBe('calendar');
  // 다시 열어 뒤로가기 = 겹만 닫힘
  await btn(page).click();
  await expect(layer(page)).toBeVisible();
  await page.goBack();
  await expect(layer(page)).toBeHidden();
  expect(await view(page)).toBe('calendar');
  expect(errors).toEqual([]);
});

test('PC 1280: 일정 화면에서 ‖ → 오른쪽 칸, Esc로 닫으면 일정 그대로', async ({ page }) => {
  await openMind(page, { width: 1280, height: 860, query: '?view=calendar' });
  await expect.poll(() => view(page)).toBe('calendar');
  await btn(page).click();
  await expect(layer(page)).toBeVisible();
  expect(await layer(page).evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(480);
  await page.keyboard.press('Escape');
  await expect(layer(page)).toBeHidden();
  expect(await view(page)).toBe('calendar');
});

test('전체 기능 키가 없으면 단추도 읽기도 없다 · 표가 아직 없으면 단추를 뗀다', async ({ page }) => {
  asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
  const a = await openMind(page, { query: '?view=calendar', features: OPERATOR_MENU_FEATURES.filter(f => f !== 'calls'), pauses: [pause(1)] });
  await expect.poll(() => view(page)).toBe('calendar');
  await page.waitForTimeout(600);
  await expect(page.locator('[data-mind-pause]')).toHaveCount(0);
  expect(a.srv.state.calls).toEqual([]);
  const b = await openMind(page, { query: '?view=calendar', noTable: true });
  await expect.poll(() => view(page)).toBe('calendar');
  await expect(page.locator('[data-mind-pause]')).toHaveCount(0);
  expect(b.srv.writes()).toEqual([]);
  expect(b.errors).toEqual([]);
});

test('알림 기본 꺼짐: 다시 볼 때가 지나도 점·알림이 없고 글 줄을 읽지 않는다', async ({ page }) => {
  const { srv } = await openMind(page, { query: '?view=calendar', pauses: [pause(1, { review_at: ago(3) })] });
  await expect(btn(page)).toHaveCount(1);
  await page.waitForTimeout(800);
  await expect(btn(page)).not.toHaveAttribute('data-due', '1');
  await expect(page.getByText('다시 볼 글이 있어요')).toHaveCount(0);
  expect(srv.state.calls.map(c => c.name)).toEqual(['prefs']);
});

test('알림 켬: 다시 볼 때가 되면 점 + 고정 문장 한 줄(받은 말 없음), [보기]로 다시 보기', async ({ page }) => {
  const { srv } = await openMind(page, { query: '?view=calendar', prefs: [{ workspace_id: 'w', remind: true }], pauses: [pause(1, { review_at: ago(3) }), pause(2, { review_at: ago(-60) })] });
  const open = page.locator('.kptu-notice-action', { hasText: '보기' });
  await expect(open).toBeVisible();
  // 알림 글자는 고정 문장 그대로(단추 글자 '보기'만 덧붙음)
  expect((await open.locator('xpath=..').innerText()).replace(/\s+/g, ' ').trim()).toMatch(/^다시 볼 글이 있어요 ?보기( ?✕)?$/);
  await expect(btn(page)).toHaveAttribute('data-due', '1');
  await expect(btn(page)).toHaveAttribute('aria-label', '잠깐 멈춤 · 다시 볼 글이 있어요');
  await expect(page.locator('body')).not.toContainText('가짜 받은 말');
  // 읽은 것은 설정과 'id·다시 볼 때'뿐
  expect(srv.state.calls.filter(c => c.name === 'pauses').every(c => /select=id%2Creview_at|select=id,review_at/.test(c.query))).toBe(true);
  await open.click();
  await expect(layer(page).locator('.mind-layer-title')).toHaveText('다시 보기');
  await expect(layer(page)).toContainText('가짜 받은 말 1');
});

test('마음챙김 첫 화면 [알림 켜기] → 서버 설정 저장, 알림 글은 고정 문장만 보인다고 알린다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  const toggle = page.locator('#mindView [data-mind="remind"]');
  await expect(toggle).toHaveText('알림 켜기');
  await toggle.click();
  await expect.poll(() => srv.state.prefs.length).toBe(1);
  expect(srv.state.prefs[0]).toMatchObject({ remind: true, workspace_id: 'w' });
  await expect(page.getByText('알림을 켰어요 · ‘다시 볼 글이 있어요’만 보여요')).toBeVisible();
  await expect(toggle).toHaveText('알림 끄기');
  await toggle.click();
  await expect.poll(() => srv.state.prefs[0].remind).toBe(false);
  await expect(toggle).toHaveText('알림 켜기');
});

test('앱 잠금 중에는 ‖를 눌러도 겹이 열리지 않는다', async ({ page }) => {
  const { srv } = await openMind(page, { query: '?view=calendar', pauses: [pause(1)] });
  await expect(btn(page)).toBeVisible();
  await page.evaluate(() => { window.KPTUFeatureLock.appLocked = () => true; });
  await btn(page).click();
  await page.waitForTimeout(300);
  await expect(page.locator('#mindLayer:not([hidden])')).toHaveCount(0);
  await page.evaluate(() => { window.KPTUFeatureLock.appLocked = () => false; });
  await btn(page).click();
  await expect(layer(page)).toBeVisible();
  expect(srv.writes()).toEqual([]);
});
