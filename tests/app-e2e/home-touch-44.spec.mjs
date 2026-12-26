// 이슈 4826번: 폰·폴드 홈의 작은 글자 단추(달력 ›, 할 일 ›, 사진 …)·원문 링크는 보이는 크기는 그대로 두고 누르는 범위만 44px. 원문 링크 모양은 다른 링크와 같다.
// 재는 법: 단추 가운데에서 위·아래·왼쪽·오른쪽으로 한 점씩 나가며 그 단추가 눌리는 끝을 찾는다(보이는 상자가 아니라 실제로 눌리는 범위).
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { finger } from './helpers/finger.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const uid = n => `00000000-0000-4000-8000-00000000000${n}`;
const READS = [1, 2, 3].map(n => ({ id: uid(n), title: `가상 소식 ${n}`, what: `가상 일 ${n}`, why: `담당 가상지부 ${n}`, source: '가상신문', at: '2026-10-06T00:10:00Z', url: `https://news.example.test/${n}` }));
const ROW = { day: '2026-10-06', reads: READS, reads_at: '2026-10-06T10:00:00Z', suggests: [{ id: 's1', text: '가상 물음 하나', basis: '가상 근거' }], suggests_at: '2026-10-06T10:00:00Z', suggests_done: [] };
async function home(page, width, height = 900) {
  await page.setViewportSize({ width, height }); if (width < 1200) await finger(page);
  const beforeLoad = async () => {
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/ai-assist', async r => { let b = null; try { b = r.request().postDataJSON(); } catch { b = null; } return b?.kind === 'home_day_picks' ? r.fulfill({ json: { ok: true, kind: 'home_day_picks', day: b.day, picks: ROW } }) : r.fallback(); });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_home_day_picks', r => r.fulfill({ json: [ROW] }));
    for (const t of ['app_news_marks', 'app_reading_items', 'app_read_ratings', 'app_news_items', 'app_now_signals']) await page.route(u => u.origin === SB && u.pathname === '/rest/v1/' + t, r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback());
  };
  await openHome(page, { beforeLoad, now: '2026-10-06T10:30:00Z' });
  await expect(page.locator('#journalRoot [data-journal-read-link]').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}
// 고른 단추들: [글자, 눌리는 폭, 눌리는 높이, 보이는 높이]
const hits = (page, sel) => page.evaluate(sel => {
  const out = [], root = document.querySelector('#homeView');
  for (const el of root.querySelectorAll(sel)) {
    if (!el.checkVisibility({ visibilityProperty: true }) || !el.getBoundingClientRect().width) continue;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const own = (x, y) => { const at = document.elementFromPoint(x, y); return !!at && (el === at || el.contains(at)); };
    const reach = (dx, dy) => { let n = 0; while (n < 60 && own(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n; };
    out.push([el.textContent.trim().slice(0, 20), own(cx, cy) ? reach(-1, 0) + reach(1, 0) + 1 : 0, own(cx, cy) ? reach(0, -1) + reach(0, 1) + 1 : 0, Math.round(r.height)]);
  }
  return out;
}, sel);
const SMALL = '.journal-schedule-cal, .journal-schedule-head .row-act, .journal-suggest-acts .row-act, .journal-read-meta a, .journal-fill-more > summary, .journal-dday-chip';
for (const width of [344, 412, 880]) test(`홈 작은 글자 단추의 누르는 범위 44px, 보이는 크기·목록 줄은 그대로 (${width})`, async ({ page }) => {
  await home(page, width);
  const small = await hits(page, SMALL);
  for (const word of ['달력 ›', '할 일 ›', '원문 ›', '관심 주제', '빼기']) expect(small.map(h => h[0]), '홈에 있는 단추').toContain(word);
  expect(small.filter(h => h[1] < 43 || h[2] < 43), '44px가 안 되는 단추 [글자, 폭, 높이, 보이는 높이]').toEqual([]);
  for (const [word, , , tall] of small) expect(tall, word + ' 보이는 높이').toBeLessThanOrEqual(33);
  // 바로 아래 목록 줄을 가리지 않는다: 줄 가운데에서 잰 높이가 줄 그대로.
  for (const h of await hits(page, '.journal-event-open')) expect(h[2], h[0]).toBeGreaterThanOrEqual(30);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
for (const width of [412, 1280]) test(`홈 읽을 만한 글의 원문 링크는 다른 글자 링크와 같은 모양 (${width})`, async ({ page }) => {
  await home(page, width);
  const look = sel => page.locator(sel).first().evaluate(e => { const c = getComputedStyle(e); return [c.color, c.fontSize, c.fontWeight, c.textDecorationLine]; });
  expect(await look('#journalRoot .journal-read-meta a')).toEqual(await look('#journalRoot .journal-schedule-cal'));
  await expect(page.locator('#journalRoot .journal-read-meta a').first()).toHaveAttribute('target', '_blank');
});
