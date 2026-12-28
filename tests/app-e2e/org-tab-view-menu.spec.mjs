import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';

// ORG-탭안보기메뉴(2026-11-29 사용자 결정 "PC만 이 시안대로"·"B안", docs/design/approved/org-tab-view-menu.md):
// PC(앱 틀 761px~)만 — 큰 탭 아래 보기 줄([목록|전체 표])·보기 상자([목록 ▾])가 없고, 켜진 큰 탭 안에 지금 보기 이름 + 꺾쇠.
// 켜진 탭을 다시 누르면 탭 바로 아래 작은 메뉴(✓), 고르면 닫히고 화면·탭 글자가 바뀐다. 폰·폴드는 지금 모양 그대로. 가짜 서버·합성 자료만(openHome).

const strip = (page, panel) => page.locator(`${panel} [data-orgbiz-tabs]`);
const tab = (page, panel, view) => strip(page, panel).locator(`[data-view="${view}"]`);
const MENU = '#orgbizViewMenu';
// NAV-조직사업하위줄: PC(761px~)에서 큰 탭 사이 옮기기는 왼쪽 메뉴 [조직·사업] 하위 줄이다(칸 위 줄에는 켜진 탭 보기 메뉴 하나만).
const sub = (page, view) => page.locator(`#appView > .app-nav [data-nav-sub="team"] .nav-sub-btn:is([data-view="${view}"],[data-goto="${view}"])`);

async function openTeam(page, width) {
  await page.setViewportSize({ width, height: width > 760 ? 900 : 860 });
  await openHome(page, { menuLayout: null });
  if (width > 760) await navClick(page.locator('#appView > .app-nav .nav-btn[data-view="team"]'));
  else await page.locator('#appView .mobile-tabs button[data-view="team"]').click(); // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 폰 하단바
  await expect(page.locator('#teamView')).toBeVisible();
  await expect(page.locator('#soOrganizationList [data-so-org]').first()).toBeVisible();
}
// 두 상자의 세로 가운데가 같은 줄인가(2px 안).
async function sameLine(a, b) {
  await expect.poll(async () => {
    const [ra, rb] = [await a.boundingBox(), await b.boundingBox()];
    return ra && rb ? Math.abs((ra.y + ra.height / 2) - (rb.y + rb.height / 2)) : 999;
  }).toBeLessThanOrEqual(2);
}

test('PC 1280 조직 관리: 둘째 줄 없음 · 보기 단추 [목록 ⌄](화면 이름 없음) · 다시 누르면 메뉴(✓) · 바꾸면 화면·글자 · 다른 탭 갔다 와도 마지막 보기', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openTeam(page, 1280);
  const team = tab(page, '#teamView', 'team');
  // 한 줄: [목록|전체 표] 줄은 없고, ⋯는 큰 탭 줄과 같은 줄, 목록은 그 바로 아래.
  await expect(page.locator('#soTeamTabs')).toBeHidden();
  await expect(team).toHaveAttribute('aria-current', 'page');
  await expect(team).toHaveAttribute('aria-haspopup', 'menu');
  await expect(team).toHaveAttribute('aria-expanded', 'false');
  // ORGBIZ-보기단추짧게(2026-12-01 사용자 결정 시안 '나'): 보이는 글자는 보기 이름만('목록 ⌄') — 화면 이름은 왼쪽 메뉴가 보여 준다.
  // 읽기 이름은 화면 이름 + 지금 보기(보이는 글자 '목록'이 그 안에 들어 있다).
  await expect(team).toHaveText('목록', { useInnerText: true });
  await expect(team).not.toContainText('조직 관리');
  await expect(team).toHaveAccessibleName('조직 관리 보기: 목록');
  await expect(team.locator('[data-orgbiz-view-now]')).toHaveText('목록');
  await expect(team.locator('.orgbiz-chev')).toBeVisible();
  await sameLine(team, page.locator('#soTeamMore'));
  const stripBox = await strip(page, '#teamView').boundingBox(), listBox = await page.locator('#soOrganizationList').boundingBox();
  expect(listBox.y - (stripBox.y + stripBox.height)).toBeLessThan(24);
  // NAV-조직사업하위줄: 켜지지 않은 탭은 칸 위 줄에 없다(왼쪽 메뉴 하위 줄이 맡음).
  for (const other of ['meetings', 'weekly']) await expect(tab(page, '#teamView', other)).toHaveCount(0);
  await expect(strip(page, '#teamView').locator('button')).toHaveCount(1);
  const width0 = (await team.boundingBox()).width;
  // 한 줄 아래 빈 자리 없음: 화면 칸이 길어도(줄이 둘 — 탭 줄·화면) 남는 높이를 줄 사이에 나누지 않는다(align-content). 목록은 탭 줄 바로 아래.
  await navClick(page.locator('#appView > .app-nav .nav-btn[data-view="calendar"]'));
  await expect(page.locator('#calendarView')).toBeVisible();
  await page.evaluate(() => {
    window.__gaps = [];
    const tick = () => {
      const l = document.querySelector('#teamView:not(.hidden) #soOrganizationList'), s = document.querySelector('#teamView [data-orgbiz-tabs] [data-view="team"]');
      if (l && s && l.getClientRects().length) window.__gaps.push(Math.round(l.getBoundingClientRect().top - s.getBoundingClientRect().bottom));
      if (window.__gaps.length < 40) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await navClick(page.locator('#appView > .app-nav .nav-btn[data-view="team"]'));
  await page.waitForFunction(() => window.__gaps.length >= 40);
  expect(Math.max(...await page.evaluate(() => window.__gaps))).toBeLessThan(24);

  // 다시 누르면 메뉴: 목록에 ✓, 탭 바로 아래.
  await team.click();
  const menu = page.locator(MENU);
  await expect(menu).toBeVisible();
  await expect(team).toHaveAttribute('aria-expanded', 'true');
  await expect(menu).toHaveAttribute('role', 'menu');
  await expect(menu.locator('[role="menuitemradio"]')).toHaveText(['✓목록', '전체 표']);
  await expect(menu.locator('[aria-checked="true"]')).toHaveText('✓목록');
  const t = await team.boundingBox(), m = await menu.boundingBox();
  expect(m.y).toBeGreaterThanOrEqual(t.y + t.height - 1);
  expect(m.y - (t.y + t.height)).toBeLessThan(12);
  // 고르면 닫히고 전체 표가 보이며 탭 글자가 바뀐다(탭 폭 그대로 — 보기 이름 자리를 미리 잡음).
  await menu.getByRole('menuitemradio', { name: '전체 표' }).click();
  await expect(menu).toBeHidden();
  await expect(page.locator('#soOverview')).toBeVisible();
  await expect(team.locator('[data-orgbiz-view-now]')).toHaveText('전체 표');
  await expect(team).toHaveText('전체 표', { useInnerText: true });
  await expect(team).toHaveAccessibleName('조직 관리 보기: 전체 표');
  expect(Math.abs((await team.boundingBox()).width - width0)).toBeLessThanOrEqual(1);
  // 짧은 전체 표도 탭 줄 바로 아래(화면 칸의 남는 높이를 줄 사이에 나누지 않음).
  { const [o, b] = [await page.locator('#soOverview').boundingBox(), await team.boundingBox()]; expect(o.y - (b.y + b.height)).toBeLessThan(24); }
  // 다른 탭(사업 관리)에 갔다가 돌아오면 마지막 보기(전체 표).
  await sub(page, 'meetings').click();
  await expect(page.locator('#meetingsView')).toBeVisible();
  await sub(page, 'team').click();
  await expect(page.locator('#teamView')).toBeVisible();
  await expect(team.locator('[data-orgbiz-view-now]')).toHaveText('전체 표');
  await expect(page.locator('#soOverview')).toBeVisible();
  // 바깥 누르기·Esc로 닫힘.
  await team.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await team.click();
  await expect(menu).toBeVisible();
  await page.mouse.click(700, 600);
  await expect(menu).toBeHidden();
  expect(errors).toEqual([]);
});

test('PC 1280 키보드: 켜진 탭에서 Enter로 열고 화살표로 골라 Enter, 초점은 탭으로', async ({ page }) => {
  await openTeam(page, 1280);
  const team = tab(page, '#teamView', 'team'), menu = page.locator(MENU);
  await team.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[aria-checked="true"]')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitemradio', { name: '전체 표' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect(page.locator('#soOverview')).toBeVisible();
  await expect(tab(page, '#teamView', 'team')).toBeFocused();
  // 아래 화살표로도 열린다. 위 화살표로 목록에 돌아가 Space.
  await page.keyboard.press('ArrowDown');
  await expect(menu).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await expect(menu.getByRole('menuitemradio', { name: '목록' })).toBeFocused();
  await page.keyboard.press(' ');
  await expect(menu).toBeHidden();
  await expect(page.locator('#soOverview')).toBeHidden();
  await expect(tab(page, '#teamView', 'team').locator('[data-orgbiz-view-now]')).toHaveText('목록');
});

// 검증 판정(#3374)의 키보드 간헐 실패 원인: 조직 관리 보기 부품(org-overview.js)이 큰 탭에 register하기 전에 고르면 값이 대기로만 남아
// 탭 글자가 그대로였고, 늦은 register가 탭 줄을 다시 그리며 탭의 초점이 문서 맨 앞으로 떨어졌다. 그 순서를 받기 붙잡기로 그대로 만든다.
test('PC 1280: 보기 부품이 늦게 와도 고른 보기가 바로 탭 글자에 나오고, 늦게 다시 그려도 초점은 탭에 남는다', async ({ page }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route(/\/app\/org-overview\.js(\?|$)/, async route => { await held; await route.continue(); });
  await openTeam(page, 1280);
  const team = tab(page, '#teamView', 'team'), menu = page.locator(MENU);
  await team.focus();
  await page.keyboard.press('Enter');
  await expect(menu.locator('[aria-checked="true"]')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect(team.locator('[data-orgbiz-view-now]')).toHaveText('전체 표');
  await expect(team).toBeFocused();
  release();
  await expect(page.locator('#soOverview')).toBeVisible();
  await expect(team.locator('[data-orgbiz-view-now]')).toHaveText('전체 표');
  await expect(team).toBeFocused();
});

test('PC 1280 사업 관리: 둘째 줄 없음 · 보기 단추 [목록 ⌄](화면 이름 없음) 메뉴 [목록|달력|사진] · 바꾸면 화면·탭 글자, 화면 열 때 탭 폭 그대로', async ({ page }) => {
  await openTeam(page, 1280);
  // 화면을 여는 동안 탭 줄 칸 폭이 바뀌지 않는지 매 그림마다 잰다.
  await page.evaluate(() => {
    window.__orgbizWidths = [];
    const tick = () => {
      const s = document.querySelector('#meetingsView [data-orgbiz-tabs]');
      if (s && s.getClientRects().length) window.__orgbizWidths.push([...s.children].map(b => Math.round(b.getBoundingClientRect().width)).join(','));
      if (window.__orgbizWidths.length < 40) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await sub(page, 'meetings').click();
  await expect(page.locator('#meetingsView')).toBeVisible();
  await page.waitForFunction(() => window.__orgbizWidths.length >= 40);
  expect(new Set(await page.evaluate(() => window.__orgbizWidths)).size).toBe(1);
  const biz = tab(page, '#meetingsView', 'meetings');
  await expect(page.locator('#reportViewSelect')).toBeHidden();
  await expect(biz).toHaveText('목록', { useInnerText: true }); // ORGBIZ-보기단추짧게: 화면 이름 없이 보기 이름만
  await expect(biz).not.toContainText('사업 관리');
  await expect(biz).toHaveAccessibleName('사업 관리 보기: 목록');
  await expect(biz.locator('[data-orgbiz-view-now]')).toHaveText('목록');
  // 한 줄: 화면 첫 줄(거르기 단추·건수·＋)이 큰 탭 줄과 같은 줄.
  await sameLine(biz, page.locator('#reportFilterChip')); // ②: PC 거르기는 단추 하나(큰 탭 줄 오른쪽)
  await biz.click();
  const menu = page.locator(MENU);
  await expect(menu.locator('[role="menuitemradio"]')).toHaveText(['✓목록', '달력', '사진']);
  await menu.getByRole('menuitemradio', { name: '달력' }).click();
  await expect(menu).toBeHidden();
  await expect(page.locator('#meetingList')).toHaveAttribute('data-report-view', 'calendar');
  await expect(biz.locator('[data-orgbiz-view-now]')).toHaveText('달력');
  await expect(biz).toHaveText('달력', { useInnerText: true });
  await expect(biz).toHaveAccessibleName('사업 관리 보기: 달력');
  await biz.click();
  await expect(menu.locator('[aria-checked="true"]')).toHaveText('✓달력');
  await menu.getByRole('menuitemradio', { name: '목록' }).click();
  await expect(page.locator('#meetingList')).toHaveAttribute('data-report-view', 'list');
  await expect(biz.locator('[data-orgbiz-view-now]')).toHaveText('목록');
  // 주간 보고는 보기가 하나라 꺾쇠·메뉴 없음 — NAV-조직사업하위줄: PC 칸 위 줄에 그릴 것이 없다(빈 자리).
  await sub(page, 'weekly').click();
  await expect(page.locator('#journalRoot')).toHaveAttribute('data-journal-mode', 'week');
  await expect(sub(page, 'weekly')).toHaveAttribute('aria-current', 'page');
  await expect(strip(page, '#homeView').locator('button')).toHaveCount(0);
  await expect(menu).toBeHidden();
});

test('폰 412: 지금 모양 그대로 — [목록|전체 표] 줄 있고, 큰 탭 안 보기 이름·메뉴 없음', async ({ page }) => {
  await openTeam(page, 412);
  const team = tab(page, '#teamView', 'team');
  await expect(page.locator('#soTeamTabs')).toBeVisible();
  await expect(team).toHaveText('조직'); // WEEKLY-머리한줄: 좁은 폭은 짧은 이름, 읽기 이름은 긴 이름
  await expect(team).toHaveAccessibleName('조직 관리');
  await expect(team).not.toHaveAttribute('aria-haspopup', /.+/);
  await team.click();
  await expect(page.locator(MENU)).toBeHidden();
  await page.locator('#soTeamTabs [data-so-view="table"]').click();
  await expect(page.locator('#soOverview')).toBeVisible();
});
