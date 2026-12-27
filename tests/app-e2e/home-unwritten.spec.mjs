import { test, expect } from '@playwright/test';
import { openHome, OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';
import { asUser } from './helpers/session-login.mjs';
import { todaySheet, sheetRow, openSheetRow } from './helpers/today-sheet.mjs';
// HOME-오늘한장 TODAY-2(요청 #4215, 설계 docs/design/today-sheet.md 8절 '2단계', 사용자 결정 5 '행사 전부'):
// 홈 '못 한 것' 줄에 어제 열린 사업 보고 가운데 결과를 안 쓴 것을 할 일 아래 한 줄씩 더한다(숫자·첫 줄은 합친 값).
// 운영자 작업공간 전용(이슈 #5071): 서버 기능 답에 full_app이 없으면 읽지도 그리지도 않는다(홈은 지금 그대로).
// 시계 2026-10-06(화) 10:00 KST(openHome) → 어제 = 10-05. 가짜 서버·지어낸 글만 쓴다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const YESTERDAY_FROM = 'gte.2026-10-04T15:00:00.000Z', YESTERDAY_TO = 'lt.2026-10-05T15:00:00.000Z';
const AT = '2026-10-05T05:00:00Z';
const REPORTS = () => [
  { id: 'r1', series_name: '가상 운영회의', round_no: 2, meeting_at: AT, transcript_text: null, decisions: null, activity_kind: null, links: [] },
  { id: 'r2', title: '가상 교육', meeting_at: AT, transcript_text: '', decisions: '', activity_kind: 'education', links: [] },
  { id: 'r3', title: '결과 쓴 회의', meeting_at: AT, transcript_text: '정리 끝', decisions: null, activity_kind: null, links: [] },
];

async function boot(page, { full = true, reports = REPORTS(), delay = 0, width = 412 } = {}) {
  await page.setViewportSize({ width, height: 915 });
  const errors = [], reads = { day: 0 }, state = { reports };
  page.on('pageerror', e => errors.push(e.message));
  if (!full) asUser(page); // 시험 계정은 기본이 전체 기능(full_app)이라, 없는 계정은 따로 밝힌다
  await openHome(page, { features: full ? [...OPERATOR_MENU_FEATURES, 'full_app'] : OPERATOR_MENU_FEATURES, beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_meetings', async r => {
      const got = new URL(r.request().url()).searchParams.getAll('meeting_at');
      if (r.request().method() !== 'GET' || got[0] !== YESTERDAY_FROM || got[1] !== YESTERDAY_TO) return r.fallback();
      reads.day++;
      if (delay) await new Promise(res => setTimeout(res, delay));
      return r.fulfill({ json: state.reports });
    });
  } });
  await expect(page.locator('#journalRoot [data-journal-tasks] [data-journal-task]').first()).toBeVisible();
  await expect(todaySheet(page)).toBeVisible();
  return { errors, reads, state };
}

for (const width of [412, 1280]) {
  test(`${width}: 못 한 것 = 기한 지난 할 일 + 어제 결과를 안 쓴 사업 보고(종류 전부), 결과 쓴 것은 없음`, async ({ page }) => {
    const { errors, reads } = await boot(page, { width });
    const missed = sheetRow(page, 'missed');
    // 기본 할 일 가운데 기한 지난 것 1 + 결과 없는 어제 보고 2.
    await expect(missed.locator('[data-sheet-count]')).toHaveText('3');
    await expect(missed.locator('[data-sheet-first]')).toHaveText('지연 항목'); // 첫 줄은 할 일 먼저
    await openSheetRow(page, 'missed');
    await expect(missed.locator('[data-journal-group="missed"] [data-journal-task]')).toHaveCount(1);
    const rows = missed.locator('[data-journal-group="unwritten"] > li');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator('.journal-item-open')).toHaveText('가상 운영회의 2차');
    await expect(rows.nth(1).locator('.journal-item-open')).toHaveText(/^\[.+\] 가상 교육$/);
    await expect(rows.locator('[data-journal-no-result]')).toHaveCount(2);
    // 할 일이 아니다: 체크·⋯ 없음, 줄 글은 누르는 단추(그 사업 보고 열기).
    await expect(rows.locator('.journal-check, [data-journal-task-menu]')).toHaveCount(0);
    await expect(rows.nth(0).locator('button[data-journal-open]')).toHaveCount(1);
    // 옆으로 넘치지 않는다.
    const box = await missed.boundingBox();
    for (const li of await rows.all()) { const b = await li.boundingBox(); expect(b.x).toBeGreaterThanOrEqual(box.x - 1); expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1); }
    expect(reads.day).toBe(1);
    expect(errors).toEqual([]);
  });
}

test('412: 운영자 작업공간이 아니면(full_app 없음) 어제 보고를 읽지 않고 못 한 것은 할 일만', async ({ page }) => {
  const { errors, reads } = await boot(page, { full: false });
  const missed = sheetRow(page, 'missed');
  await expect(missed.locator('[data-sheet-count]')).toHaveText('1');
  await openSheetRow(page, 'missed');
  await expect(missed.locator('[data-journal-group="unwritten"]')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(reads.day).toBe(0);
  expect(errors).toEqual([]);
});

test('412: 읽기가 조금 늦어도 줄을 한 번에 그리고, 결과를 쓰고 나면(사업 보고 바뀜 알림) 그 줄이 빠진다', async ({ page }) => {
  await page.addInitScript(() => {
    window.__missedSeen = [];
    const look = () => { const t = document.querySelector('#journalRoot [data-sheet-row="missed"] [data-sheet-count]')?.textContent || ''; if (t && window.__missedSeen[window.__missedSeen.length - 1] !== t) window.__missedSeen.push(t); };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true });
  });
  const { errors, reads, state } = await boot(page, { delay: 500 });
  const missed = sheetRow(page, 'missed');
  await expect(missed.locator('[data-sheet-count]')).toHaveText('3');
  // 할 일만 센 숫자(1)를 먼저 그렸다가 3으로 바꾸지 않는다.
  expect(await page.evaluate(() => window.__missedSeen)).toEqual(['3']);
  await openSheetRow(page, 'missed');
  state.reports = REPORTS().map(r => (r.id === 'r1' ? { ...r, transcript_text: '방금 쓴 결과' } : r));
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:meetings-changed', { detail: { meeting_id: 'r1' } })));
  await expect(missed.locator('[data-sheet-count]')).toHaveText('2');
  await expect(missed.locator('[data-journal-group="unwritten"] > li')).toHaveCount(1);
  await expect(missed).toHaveAttribute('open', ''); // 펼친 줄은 그대로
  expect(reads.day).toBe(2);
  expect(errors).toEqual([]);
});
