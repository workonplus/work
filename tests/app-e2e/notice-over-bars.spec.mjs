import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

// V89-NB1(이슈 #3740, 결정 장부 UI-작은알림자리): 작은 알림(#toast·작은 알림·되돌리기 알림)이 떠 있는 동안 화면 맨 위 탭 줄·제목 줄·하단바를 가리지 않는다.
// 실제 앱 CSS·실제 알림 부품(small-notice.js)으로 폰 412·폴드 접힘 344·PC 1280, 화면 전수. 서버는 흉내만(openHome). 알림 글은 가짜.
const VIEWS = ['home', 'calendar', 'tasks', 'diary', 'basket', 'files', 'library', 'outside', 'recs', 'reading', 'arsenal', 'team', 'meetings', 'weekly', 'photos', 'profile'];
const BARS_SEL = '.ds-seg,.add-list-head,.mobile-tabs,.topline,.menu-sub-tabs,.orgbiz-tabs';

// 알림 세 모양을 차례로 띄워 각 모양과 막대 줄이 겹친 높이(px)를 모은다.
async function overlaps(page) {
  return page.evaluate(async BARS => {
    const m = await import('/app/small-notice.js');
    const vis = e => { const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const out = [];
    const measure = (kind, notice) => {
      const n = notice.getBoundingClientRect();
      for (const bar of document.querySelectorAll(BARS)) {
        if (!vis(bar) || notice.contains(bar) || bar.contains(notice)) continue;
        const b = bar.getBoundingClientRect();
        const v = Math.min(b.bottom, n.bottom) - Math.max(b.top, n.top), h = Math.min(b.right, n.right) - Math.max(b.left, n.left);
        if (v > 0.5 && h > 0.5) out.push(`${kind}:${(bar.className || bar.tagName).toString().split(' ')[0]}[${Math.round(b.top)}-${Math.round(b.bottom)}] notice[${Math.round(n.top)}-${Math.round(n.bottom)}]`);
      }
    };
    const toast = document.getElementById('toast'); toast.textContent = '시험 알림 한 줄'; m.holdToast(toast, { ms: 60000 });
    measure('toast', toast); m.hideSmallNotices();
    m.notify('시험 알림 · 옮겼어요 3개', { ms: 60000 }); measure('notice', document.getElementById('kptuNotice')); m.hideSmallNotices();
    m.notify('시험 되돌리기 알림', { undo: async () => {}, ms: 60000 }); measure('undo', document.getElementById('kptuNotice')); m.hideSmallNotices();
    return out;
  }, BARS_SEL);
}

for (const [width, height] of [[412, 860], [344, 800], [1280, 800]]) for (const view of VIEWS) {
  test(`small notices never cover tab rows, title rows or the bottom bar: ${view} (${width}px)`, async ({ page }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.setViewportSize({ width, height });
    await openHome(page, { menuLayout: null, query: `?view=${view}` });
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 15000 });
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe(view);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); // 화면 줄이 자리 잡은 뒤
    expect(await overlaps(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

// 이슈 4925번: PC에서 작은 알림은 화면 위쪽 입력칸도 덮지 않는다(칸 바로 아래). 화면 반을 넘는 큰 편집 칸만 예외. 폭 880·1280.
const FIELDS = 'textarea,input:not([type=checkbox],[type=radio],[type=file],[type=hidden]),select,[contenteditable="true"]';
for (const width of [880, 1280]) for (const view of ['home', 'tasks', 'diary', 'basket', 'library', 'reading', 'team', 'calendar']) {
  test(`작은 알림은 위쪽 입력칸을 덮지 않는다: ${view} (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openHome(page, { menuLayout: null, query: `?view=${view}` });
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 15000 });
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe(view);
    if (view === 'tasks') await expect(page.locator('#appView textarea:visible, #appView input[type=text]:visible').first()).toBeVisible();
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const hit = await page.evaluate(async sel => {
      const m = await import('/app/small-notice.js'), out = [], toast = document.getElementById('toast');
      const measure = (kind, n) => { const b = n.getBoundingClientRect(); if (b.bottom > innerHeight / 2 + 1) out.push(kind + ': 화면 반 아래'); for (const el of document.querySelectorAll(sel)) { const r = el.getBoundingClientRect(); if (n.contains(el) || !el.checkVisibility({ visibilityProperty: true }) || r.width < 2 || r.bottom > innerHeight / 2) continue;
        if (Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0.5 && Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0.5) out.push(`${kind}: ${el.id || el.className} [${Math.round(r.top)}-${Math.round(r.bottom)}] 알림 [${Math.round(b.top)}-${Math.round(b.bottom)}]`); } };
      toast.textContent = '저장 중…'; m.holdToast(toast, { ms: 60000 }); measure('toast', toast); m.hideSmallNotices();
      m.notify('시험 알림 · 옮겼어요 3개', { ms: 60000 }); measure('notice', document.getElementById('kptuNotice')); m.hideSmallNotices();
      return out;
    }, FIELDS);
    expect(hit).toEqual([]);
  });
}
