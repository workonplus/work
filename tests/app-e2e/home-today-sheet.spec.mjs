import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { todaySheet, sheetRow, openSheetRow } from './helpers/today-sheet.mjs';
// HOME-오늘한장 TODAY-1(요청 #4215, 설계 docs/design/today-sheet.md B안, 사용자 결정 2026-12-12 20:54):
// 홈 '그날 일정' 칸 = '오늘 한 장' — 일정은 펼친 채, 그 아래 한 줄씩 접힌 줄(기억할 것 · 못 한 것 · 요일 줄) + 맨 끝 잊지 말기 입구.
// 지키는 것(설계 '재발 방지 점검'): 처음부터 한 번에 그림(줄 수·차례가 처음 그린 그대로) · 중복 입구 없음 · 펼침은 한 번에 하나 ·
// 가족 기억할 것도 펼쳐 보임(사용자 결정 3) · 폰 하단바 위 띠 없음(결정 7) · 열 때 늘 접힘(결정 6) · 줄 끄기 서버 저장 · 폭 셋 자리.
// 시계 2026-10-06(화) 10:00 KST(openHome). 가짜 서버·지어낸 글만 쓴다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const N = n => `b0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const P = text => ({ type: 'paragraph', attrs: { style: 'body2' }, content: text ? [{ type: 'text', text }] : [] });
const DOC = (...lines) => ({ v: 'ed1', doc: { type: 'doc', content: lines.map(P) } });
const note = (n, over) => ({ id: N(n), workspace_id: 'w', kind: 'note', title: `가짜 노트 ${n}`, attachments: [], created_at: '2026-10-01T00:00:00Z', archived_at: null, ...over });
const WLINES = ['☐ 예시: 회의 자료 미리 보내기', '☐ 예시: 견적 다시 받기', '☐ 예시: 방문 일정 확인', '☐ 예시: 서류 도장 받기'];
const FLINES = ['☐ 예시: 가족 약속 하나'];
const WORK = () => note(3, { title: '업무 노트', raw_text: WLINES.join('\n'), doc: DOC(...WLINES), updated_at: '2026-10-03T00:00:00Z', ai_export_allowed: true, metadata: { work_list: true } });
const FAM = () => note(2, { title: '잊지 말기', raw_text: FLINES.join('\n'), doc: DOC(...FLINES), updated_at: '2026-10-04T00:00:00Z', ai_export_allowed: false, metadata: { family_list: true } });

// 오늘 한 장 줄 차례를 화면이 처음 그린 때부터 적는다(보이는 줄만 — 꾸준히 끈 계정의 빈 자리·없는 요일 줄은 빼고).
const watchSheet = page => page.addInitScript(() => {
  window.__sheetSeen = [];
  const kind = el => el.dataset.sheetRow || (el.hasAttribute('data-journal-repeat') ? 'repeat' : el.hasAttribute('data-journal-review') ? 'review' : el.hasAttribute('data-journal-forget-end') ? 'forget' : el.className);
  const look = () => {
    const sheet = document.querySelector('#journalRoot [data-today-sheet]');
    if (!sheet || !sheet.isConnected) return;
    const v = [...sheet.children].filter(el => el.getClientRects().length).map(kind).join(',');
    if (window.__sheetSeen[window.__sheetSeen.length - 1] !== v) window.__sheetSeen.push(v);
  };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true });
});

async function boot(page, width, { remindDelay = 0, work = [WORK()], fam = [FAM()], height = 900 } = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const reads = { remind: 0 };
  const home = await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
      const req = r.request(), q = new URL(req.url()).searchParams;
      if (req.method() === 'PATCH') return r.fulfill({ json: [{ id: (q.get('id') || '').replace(/^eq\./, '') }] });
      if (req.method() !== 'GET') return r.fulfill({ json: [] });
      const isWork = q.get('metadata->>work_list') === 'eq.true', isFam = q.get('metadata->>family_list') === 'eq.true';
      if (isWork || isFam) { reads.remind++; if (remindDelay) await new Promise(res => setTimeout(res, remindDelay)); return r.fulfill({ json: isWork ? work : fam }); }
      return r.fulfill({ json: [] });
    });
  } });
  await expect(page.locator('#journalRoot [data-journal-date]')).toHaveCount(7);
  await expect(page.locator('#journalRoot [data-journal-tasks] [data-journal-task]').first()).toBeVisible();
  await expect(todaySheet(page)).toBeVisible();
  return { home, errors, reads };
}
const rowKinds = page => todaySheet(page).evaluate(sheet => [...sheet.children].filter(el => el.getClientRects().length).map(el => el.dataset.sheetRow || (el.hasAttribute('data-journal-forget-end') ? 'forget' : el.hasAttribute('data-journal-review') ? 'review' : 'repeat')));

for (const [width, height] of [[412, 915], [884, 1104], [1280, 900]]) {
  test(`${width}: 일정 아래 한 줄씩(기억할 것 · 못 한 것 · 잊지 말기), 모두 접힌 채 · 중복 입구 없음 · 일정 칸과 같은 단`, async ({ page }) => {
    const { errors } = await boot(page, width, { height });
    // 차례: 기억할 것 → 못 한 것 → 잊지 말기(꾸준히는 끈 계정, 화요일이라 요일 줄 없음).
    expect(await rowKinds(page)).toEqual(['remind', 'missed', 'forget']);
    // 열 때 늘 접힘(사용자 결정 6).
    await expect(page.locator('#journalRoot [data-sheet-row][open]')).toHaveCount(0);
    // 접힌 줄 = 이름 · 숫자 · 첫 줄(업무 첫 줄 / 가장 오래된 기한 지난 할 일).
    await expect(sheetRow(page, 'remind').locator('[data-sheet-count]')).toHaveText('4');
    await expect(sheetRow(page, 'remind').locator('[data-sheet-first]')).toHaveText(''); // 2026-12-29 사용자 결정: 첫 줄 글 없이 이름·개수만
    await expect(sheetRow(page, 'missed').locator('[data-sheet-count]')).toHaveText('1');
    await expect(sheetRow(page, 'missed').locator('[data-sheet-first]')).toHaveText('지연 항목');
    // 중복 입구 없음: 기한 지난 할 일은 할 일 칸에 없고, 잊지 말기 줄은 이 칸 끝 입구 하나(폰 하단 탭 위 띠 없음).
    await expect(page.locator('#journalRoot [data-journal-tasks] [data-journal-task="overdue"]')).toHaveCount(0);
    await expect(page.locator('#journalRoot [data-journal-overdue]')).toHaveCount(0);
    await expect(page.locator('#homeView .journal-forget-line')).toHaveCount(1);
    await expect(page.locator('#homeView [data-home-forget]')).toHaveCount(0);
    expect(await page.evaluate(() => [...document.querySelectorAll('#homeView *')].filter(e => getComputedStyle(e).position === 'fixed' && e.getClientRects().length).map(e => e.className))).toEqual([]);
    // 자리: 폰·PC는 일정 머리 줄 아래, 일정 칸과 같은 x(PC는 왼쪽 칸), 줄은 한 줄(누르는 높이 44px 안팎), 가로 넘침 없음.
    const m = await page.evaluate(() => {
      const r = s => { const b = document.querySelector('#journalRoot ' + s).getBoundingClientRect(); return { x: b.x, y: b.y, right: b.right, bottom: b.bottom, h: b.height }; };
      return { head: r('[data-journal-schedule] .journal-schedule-head'), sheet: r('[data-today-sheet]'), tasks: r('[data-journal-tasks]'), done: r('[data-journal-done-day]'),
        sum: r('[data-sheet-row="remind"] > summary'), vw: innerWidth, docW: document.documentElement.scrollWidth };
    });
    expect(m.docW).toBeLessThanOrEqual(m.vw);
    // 폴드 두 단(600~1199)은 칸 목록 짝짓기(home-cells.mjs, HOME-줄마다두칸): 첫 줄 [일정 | 오늘 한 장] — 오늘 한 장은 일정 칸 오른쪽, 위끝이 같다.
    if (width < 600 || width >= 1200) { expect(m.sheet.y).toBeGreaterThanOrEqual(m.head.bottom - 1); expect(Math.abs(m.sheet.x - m.head.x)).toBeLessThanOrEqual(1); }
    else { expect(m.sheet.x).toBeGreaterThanOrEqual(m.head.right - 1); expect(Math.abs(m.sheet.y - m.head.y)).toBeLessThanOrEqual(2); }
    expect(m.sum.h).toBeGreaterThanOrEqual(43); expect(m.sum.h).toBeLessThanOrEqual(48);
    if (width < 600) expect(m.tasks.y).toBeGreaterThanOrEqual(m.sheet.bottom - 1); // 폰: 한 단, 할 일은 그 아래
    else if (width < 1200) { expect(m.tasks.y).toBeGreaterThanOrEqual(m.sheet.bottom - 1); expect(Math.abs(m.tasks.x - m.head.x)).toBeLessThanOrEqual(1); } // 폴드: 다음 줄 [할 일 | 오늘 한 일]
    else expect(m.sheet.right).toBeLessThanOrEqual(m.tasks.x + 1); // PC: 왼쪽 칸, 할 일은 오른쪽
    expect(errors).toEqual([]);
  });

  test(`${width}: 기억할 것을 펼치면 업무·가족 모두 펼쳐 보이고, 펼침은 한 번에 하나(누르기·Enter·Space)`, async ({ page }) => {
    const { errors } = await boot(page, width, { height });
    const remind = await openSheetRow(page, 'remind');
    // 사용자 결정 3 '펼쳐놔 그냥': 가족 기억할 것도 업무와 같은 모양으로 펼쳐 보인다.
    await expect(remind.locator('[data-work-remind] .fam-remind-text')).toHaveText(WLINES.slice(0, 3));
    await expect(remind.locator('[data-fam-remind] .fam-remind-text')).toHaveText(FLINES);
    await expect(remind.locator('[data-fam-remind]')).toBeVisible();
    // 다른 줄을 펼치면 앞 줄은 접힌다.
    const missed = await openSheetRow(page, 'missed');
    await expect(remind).not.toHaveAttribute('open', '');
    await expect(missed.locator('li[data-journal-task="overdue"]')).toBeVisible();
    // 키보드: 접힌 줄 머리에서 Enter = 펼침(앞 줄 접힘), Space = 접힘.
    await remind.locator(':scope > summary').focus();
    await page.keyboard.press('Enter');
    await expect(remind).toHaveAttribute('open', '');
    await expect(missed).not.toHaveAttribute('open', '');
    await page.keyboard.press(' ');
    await expect(remind).not.toHaveAttribute('open', '');
    await expect(page.locator('#journalRoot [data-sheet-row][open]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

for (const delay of [0, 600, 2500]) {
  test(`412: 처음부터 한 번에 — 기억할 것이 ${delay}ms 늦어도 줄 수·차례는 처음 그린 그대로(늦으면 값만 '…' → 숫자)`, async ({ page }) => {
    await watchSheet(page);
    const { errors } = await boot(page, 412, { remindDelay: delay });
    await expect(sheetRow(page, 'remind').locator('[data-sheet-count]')).toHaveText('4');
    await page.waitForTimeout(400);
    const seen = await page.evaluate(() => window.__sheetSeen.filter(Boolean));
    expect(seen, `줄 차례가 바뀐 기록:\n${seen.join('\n')}`).toEqual(['remind,missed,forget']);
    // 다 그린 뒤 400ms 동안 같은 모양(늦은 덮어쓰기 없음).
    const before = await todaySheet(page).evaluate(el => el.outerHTML);
    await page.waitForTimeout(400);
    expect(await todaySheet(page).evaluate(el => el.outerHTML)).toBe(before);
    expect(errors).toEqual([]);
  });
}

test('412: 기억할 것이 없으면 처음부터 그 줄이 없다(빈 줄·0 줄을 그렸다 지우지 않음)', async ({ page }) => {
  await watchSheet(page);
  const { errors } = await boot(page, 412, { work: [], fam: [] });
  await page.waitForTimeout(400);
  expect(await rowKinds(page)).toEqual(['missed', 'forget']);
  expect(await page.evaluate(() => window.__sheetSeen.filter(Boolean))).toEqual(['missed,forget']);
  expect(errors).toEqual([]);
});

test('412: 할 일을 끝내 다시 그려도 펼친 줄은 그대로 · 다른 날은 접힌 줄 없음 · 홈에 다시 들어오면 모두 접힘', async ({ page }) => {
  const { errors } = await boot(page, 412);
  const remind = await openSheetRow(page, 'remind');
  // 오늘 할 일 동그라미 → 칸 전체 다시 그리기(renderDay). 펼친 기억할 것은 그대로.
  await page.locator('#journalRoot [data-journal-group="todo"] li[data-journal-task="today"] [data-journal-complete]').click();
  await expect(page.locator('#journalRoot [data-journal-group="done"] li[data-journal-task="today"]')).toBeVisible();
  await expect(remind).toHaveAttribute('open', '');
  await expect(remind.locator('[data-work-remind] .fam-remind-text').first()).toBeVisible();
  // 다른 날: 일정만 그날 것, 접힌 줄 없음(잊지 말기 입구는 그대로).
  await page.locator('#journalRoot [data-journal-date="2026-10-07"]').click();
  await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('10월 7일 수요일');
  await expect(page.locator('#journalRoot [data-sheet-row]')).toHaveCount(0);
  await expect(page.locator('#journalRoot [data-home-forget-end]')).toBeVisible();
  // 다른 화면에 갔다가 메뉴로 홈에 다시 들어오면 오늘·모두 접힘.
  await page.evaluate(() => window.KPTURouter.go('calendar'));
  await expect(page.locator('#calendarView')).toBeVisible();
  await page.evaluate(() => window.KPTURouter.go('home'));
  await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('10월 6일 화요일');
  await expect(sheetRow(page, 'remind')).toBeVisible();
  await expect(page.locator('#journalRoot [data-sheet-row][open]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const width of [412, 1280]) {
  test(`${width}: 줄 ${width > 760 ? '우클릭' : 'Shift+F10'} = [이 줄 끄기] → 서버 화면 기억(home_off)에 저장, 그 줄은 그리지도 읽지도 않음`, async ({ page }) => {
    const { home, errors, reads } = await boot(page, width);
    const sum = sheetRow(page, 'remind').locator(':scope > summary');
    if (width > 760) await sum.click({ button: 'right' });
    else { await sum.focus(); await page.keyboard.press('Shift+F10'); }
    const menu = page.locator('#rowMenu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-row-item]')).toHaveText(['이 줄 끄기']);
    await menu.locator('[data-row-item="off"]').click();
    await expect(sheetRow(page, 'remind')).toHaveCount(0);
    await expect.poll(() => home.prefs.patches.at(-1)?.home_off).toEqual(expect.arrayContaining(['today_remind']));
    expect(await rowKinds(page)).toEqual(['missed', 'forget']);
    // 끈 줄은 다음 열기에도 서버에 묻지 않는다.
    const before = reads.remind;
    await page.evaluate(() => window.KPTURouter.go('calendar'));
    await page.evaluate(() => window.KPTURouter.go('home'));
    await expect(sheetRow(page, 'missed')).toBeVisible();
    await page.waitForTimeout(300);
    expect(reads.remind).toBe(before);
    await expect(sheetRow(page, 'remind')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
