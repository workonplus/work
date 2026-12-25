import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { enterLogin } from './helpers/login-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';

// FILTER-전체글자(2026-11-29 16:28~16:29 사용자 폰 캡처: 사업 관리 머리 ▾ '전체' → [종류 ▸][사업영역 ▸][이번 주 ▸],
// "이거 사업영역이 전체여야 하는 거 아냐?" · 종류도 "마찬가지로"):
// ① ▾ 거르기 메뉴의 '거르지 않음' 줄은 묶음 이름('종류'·'사업영역')이 아니라 '전체'(기간 묶음은 그대로 '전체 기간').
// ② 창 안 묶음 줄은 모두 같은 꼴: 왼쪽 묶음 이름(종류·사업영역·기간·보기) + 오른쪽 지금 값. 기간 줄도 이름 '기간' + 값 '이번 주'.
// ③ 맨 위 단추 글자는 실제 걸린 상태 — 기간 '이번 주'면 '전체'가 아니고, 아무것도 안 걸렸을 때(전체 기간)만 '전체'.
// (전수 조사: 거르지 않는 줄에 묶음 이름을 쓰던 곳은 사업 관리 [종류]·[사업영역] 둘뿐 — 다른 화면 ▾는 이미 '전체'·'모든 종류' 등.)
// (가짜 서버·가짜 보고는 biz-filter-panel-narrow.spec.mjs와 같은 틀. 모든 이름·번호는 합성 값.)
test.use({ timezoneId: 'Asia/Seoul' });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW = '2026-10-06T01:00:00Z';
test.beforeEach(async ({page}) => { await page.clock.setFixedTime(new Date(PAGE_NOW)); });
const ID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = { id: 'user-1', email: 'owner@example.org', user_metadata: { display_name: '관리자' } };
const workspace = { id: 'workspace-1', slug: 'team', name: '웹2' };

function makeState() {
  const today = new Date(PAGE_NOW).toISOString(), old = '2025-03-04T01:00:00Z';
  const meeting = (n, title, kind, area = null, at = today) => ({ id: ID(n), workspace_id: workspace.id, title, series_name: title, round_no: null, meeting_at: at, activity_kind: kind, created_by: user.id, notes: '', decisions: '', transcript_text: '', project_id: area });
  return {
    spaces: [{ id: 'area-1', workspace_id: workspace.id, name: '합성 사업', description: null, parent_id: null, status: 'active', visibility: 'private', owner_id: user.id, sort_order: 10, created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:00Z', metadata: { project_system: 'v2', management_version: 2 } }],
    meetings: [meeting(901, '○○ 대표자 회의', 'meeting', 'area-1'), meeting(902, '□□ 실무 회의', 'meeting', 'area-1'), meeting(903, '◇◇ 결의대회', 'struggle'), meeting(904, '△△ 옛 회의', 'meeting', null, old)],
  };
}

async function mock(page, state) {
  await page.route(`${SB}/**`, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data ?? null) });
    if (path === '/auth/v1/token') return ok({ access_token: 'e2e-access', refresh_token: 'e2e-refresh', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user });
    if (path === '/auth/v1/user') return ok(user);
    if (path === '/functions/v1/google-calendar') return ok({ connected: false, enabled: false, selected: [], calendars: [], events: [], eventColors: {} });
    if (path.startsWith('/functions/v1/')) return ok({});
    if (path.startsWith('/rest/v1/rpc/')) return ok(null);
    if (path === '/rest/v1/app_workspace_members') return ok([{ workspace_id: workspace.id, user_id: user.id, role: 'owner', workspace, created_at: new Date().toISOString() }]);
    if (path === '/rest/v1/app_workspaces') return ok([workspace]);
    if (path === '/rest/v1/app_spaces' && req.method() === 'GET') return ok(state.spaces);
    if (path === '/rest/v1/app_meetings' && req.method() === 'GET') return ok(state.meetings);
    if (path === '/rest/v1/app_profiles') return ok([{ user_id: user.id, display_name: '관리자' }]);
    if (path.startsWith('/rest/v1/')) return ok([]);
    return ok({});
  });
}

async function open(page, width) {
  await page.setViewportSize({ width, height: 800 });
  await installViewPrefsServer(page, null);
  await mock(page, makeState());
  await page.goto(`${appOrigin}/app/?view=meetings`);
  await enterLogin(page);
  await signInWithSession(page, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 15000 });
  await expect(page.locator('#reportAreaSelect')).not.toHaveAttribute('hidden', '', { timeout: 10000 });
}

const BAR = '#reportFilterBar', CHIP = '#reportFilterChip', MENU = '#kptuSelectMenu .kptu-select-opt';
const firstRow = page => page.locator(MENU).first();
// 창(폰) 또는 한 줄(PC) 안 보이는 묶음 줄: 이름 칸 글자와 그 뒤 상자의 지금 값.
const groupRows = page => page.evaluate(barSel => {
  const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  return [...document.querySelectorAll(`${barSel} .report-filter-name`)].filter(shown).map(n => {
    const next = n.nextElementSibling, sel = next?.matches('select') ? next : next?.querySelector('select'), o = sel?.options[sel.selectedIndex];
    const nb = n.getBoundingClientRect(), sb = sel.getBoundingClientRect();
    return { name: n.textContent.trim(), value: String(o?.label || o?.textContent || '').trim(), nameRight: nb.right, selLeft: sb.left, sameLine: Math.abs((nb.top + nb.bottom) / 2 - (sb.top + sb.bottom) / 2) <= 3 };
  });
}, BAR);

async function pickIn(page, sel, label) {
  await page.locator(sel).click();
  await page.locator(MENU, { hasText: label }).first().click();
}

test('phone 412: ▾ 메뉴 [종류]·[사업영역] 첫 줄은 \'전체\', 묶음 줄은 모두 이름 + 값, 이번 주면 맨 위 단추는 \'전체\'가 아니다', async ({ page }) => {
  await open(page, 412);
  const chip = page.locator(CHIP);
  await expect(chip).toBeVisible();
  // ③ 처음은 기간 '이번 주'(걸림) — 맨 위 단추가 사실과 다른 '전체'를 말하지 않는다.
  await expect(chip).toHaveText('이번 주');
  await chip.click();
  await expect(page.locator('#reportAreaSelect')).toBeVisible();
  // ② 묶음 줄은 같은 꼴 — 왼쪽 이름, 오른쪽 값(같은 줄, 이름이 값보다 왼쪽).
  const rows = await groupRows(page);
  expect(rows.map(r => r.name)).toEqual(['종류', '사업영역', '기간', '보기']);
  expect(rows.map(r => r.value)).toEqual(['전체', '전체', '이번 주', '목록']);
  for (const r of rows) { expect(r.sameLine).toBe(true); expect(r.nameRight).toBeLessThanOrEqual(r.selLeft + 1); }
  if (process.env.FILTER_SHOT) await page.screenshot({ path: `${process.env.FILTER_SHOT}/phone-412-panel.png` });
  // ① 하위 목록 첫 줄은 묶음 이름이 아니라 '전체'(고른 줄).
  await page.locator('#reportAreaSelect').click();
  await expect(firstRow(page)).toHaveText(/^전체/);
  await expect(page.locator(MENU, { hasText: /^사업영역$/ })).toHaveCount(0);
  if (process.env.FILTER_SHOT) await page.screenshot({ path: `${process.env.FILTER_SHOT}/phone-412-area.png` });
  await page.keyboard.press('Escape');
  await page.locator('#reportKindSelect').click();
  await expect(firstRow(page)).toHaveText(/^전체/);
  await expect(page.locator(MENU, { hasText: /^종류$/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // 이름 칸을 눌러도 그 줄 목록이 열린다(기간 줄 — 기간 목록엔 '전체 기간'이 그대로 있다).
  await page.locator(`${BAR} [data-filter-name=period]`).click();
  await expect(page.locator(MENU, { hasText: '전체 기간' })).toHaveCount(1);
  // ③ 전체 기간을 고르면 아무것도 안 걸림 → 맨 위 '전체', 목록에 옛 보고도 보인다.
  await page.locator(MENU, { hasText: '전체 기간' }).click();
  await expect(chip).toHaveText('전체');
  await expect(page.locator('#meetingList')).toContainText('△△ 옛 회의');
  // 사업영역을 고르면 그 값.
  await chip.click();
  await pickIn(page, '#reportAreaSelect', '합성 사업');
  await expect(chip).toHaveText('합성 사업');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

// ORG-탭안보기메뉴 ②(2026-11-29 사용자 "B안"): PC는 거르기 상자 셋(종류·사업영역·기간)이 큰 탭 줄 오른쪽 단추 하나로 묶이고,
// 단추가 여는 창 안 묶음 줄은 폰과 같은 꼴(이름 + 값, 첫 줄 '전체'). 보기는 큰 탭 안 메뉴가 맡아 창에 없다.
// 단추 글자: 아무것도 안 걸림 '전체' · 하나면 그 값 · 둘 이상 '첫 값 외 n'. 단추 오른쪽 흐린 'n건'.
test('PC 1280: 거르기는 큰 탭 줄 오른쪽 단추 하나 · 창 안 [종류][사업영역][기간] · 단추 글자는 실제 걸린 상태 · n건', async ({ page }) => {
  await open(page, 1280);
  const chip = page.locator(CHIP), tab = page.locator('#meetingsView [data-orgbiz-tabs] [data-view="meetings"]');
  await expect(chip).toBeVisible();
  await expect(page.locator('#reportKindSelect')).toBeHidden();
  await expect(page.locator('#reportAreaSelect')).toBeHidden();
  // 한 줄: 큰 탭과 같은 줄, 탭보다 오른쪽. 그 오른쪽 흐린 'n건'.
  const [tb, cb, nb] = [await tab.boundingBox(), await chip.boundingBox(), await page.locator('#reportCount').boundingBox()];
  expect(Math.abs((tb.y + tb.height / 2) - (cb.y + cb.height / 2))).toBeLessThanOrEqual(2);
  expect(cb.x).toBeGreaterThan(tb.x + tb.width - 1);
  expect(nb.x).toBeGreaterThan(cb.x + cb.width - 1);
  await expect(page.locator('#reportCount')).toHaveText(/^\d+건$/);
  // 처음은 기간 '이번 주'만 걸림 → 단추 '이번 주'.
  await expect(chip).toHaveText('이번 주');
  await chip.click();
  await expect(chip).toHaveAttribute('aria-expanded', 'true');
  const rows = await groupRows(page);
  expect(rows.map(r => r.name)).toEqual(['종류', '사업영역', '기간']);
  expect(rows.map(r => r.value)).toEqual(['전체', '전체', '이번 주']);
  for (const r of rows) { expect(r.sameLine).toBe(true); expect(r.nameRight).toBeLessThanOrEqual(r.selLeft + 1); }
  if (process.env.FILTER_SHOT) await page.screenshot({ path: `${process.env.FILTER_SHOT}/pc-1280-panel.png`, clip: { x: 0, y: 0, width: 1280, height: 320 } });
  await page.locator('#reportAreaSelect').click();
  await expect(firstRow(page)).toHaveText(/^전체/);
  // 둘 걸림 → '이번 주 외 1'.
  await page.locator(MENU, { hasText: '합성 사업' }).first().click();
  await expect(chip).toHaveText('합성 사업 외 1');
  // 기간 '전체 기간' → 사업영역 하나만 → 그 값.
  await chip.click();
  await pickIn(page, '#reportPeriodPick [data-report-period]', '전체 기간');
  await expect(chip).toHaveText('합성 사업');
  // 사업영역도 전체 → 아무것도 안 걸림일 때만 '전체'. 보기를 바꿔도(큰 탭 메뉴) 단추 글자는 거르기만 말한다.
  await chip.click();
  await pickIn(page, '#reportAreaSelect', '전체');
  await expect(chip).toHaveText('전체');
  await expect(page.locator('#meetingList')).toContainText('△△ 옛 회의');
  // Esc로 창이 닫히고 단추로 초점.
  await chip.click();
  await expect(page.locator(BAR)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chip).toHaveAttribute('aria-expanded', 'false');
  await expect(chip).toBeFocused();
});
