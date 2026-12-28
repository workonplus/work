import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { routeMemos } from './helpers/memo-server.mjs';

// READ-메모키보드(요청 #4102): 폰 앱(창 높이가 자판만큼 줄어드는 resizes-content)에서 저장한 글 아래 '메모 남기기' 칸을 누르면
// 자판이 올라오며 창 크기가 바뀐다. 그때 글 화면이 다시 그려지며 메모 칸이 문서에서 잠깐 빠져 초점을 잃으면 자판이 바로 내려간다.
// - 폰 412 터치: 짧은 본문(+ 원문 사이트의 소리 칸 대체 글자가 남은 본문)·긴 본문 모두, 메모 칸을 누르고 창 높이를 자판만큼 줄여도 초점·입력 유지 → [남기기] 저장.
// - PC 1280: 그대로(창 크기를 바꿔도 쓰던 칸 초점 유지).
// - 본문·메모 목록이 늦게 와서 다시 그려도 메모 칸은 같은 요소로 남는다(전에는 그때마다 칸이 새로 만들어져 막 누른 칸이 초점을 잃었다).
// 글은 모두 지어낸 것.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const SHORT = 'e4000000-0000-4000-8000-000000000001';
const LONG = 'e4000000-0000-4000-8000-000000000002';
const longBody = Array.from({ length: 30 }, (_, i) => `가상 기사 ${i + 1}번째 문단. 지어낸 글이 이어진다. 숫자와 표는 원문과 다시 맞춰 볼 것.`).join('\n\n');
const item = (id, title, body) => ({ id, url: `https://example.com/${id}`, title, site: 'example.com', saved_at: '2026-12-10T01:00:00Z', read_at: '2026-12-10T02:00:00Z', body_state: 'ok', body_at: '2026-12-10T01:00:10Z', business_area_id: null, updated_at: '2026-12-10T01:00:10Z', news_article_id: null, outside_article_id: null, body });

async function fixture(page, width, height) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const items = [
    item(SHORT, '가상 짧은 글', 'Your browser does not support the audio element.\n\n짧은 가상 본문 한 문단.'),
    item(LONG, '가상 긴 글', longBody),
  ];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_reading_items', r => {
    const q = new URL(r.request().url()).searchParams, id = (q.get('id') || '').replace(/^eq\./, '');
    if (r.request().method() !== 'GET' || q.get('select') === 'id') return r.fallback();
    if (q.get('news_article_id') || q.get('outside_article_id')) return r.fulfill({ json: [] });
    const cut = x => { const { body, ...rest } = x; return (q.get('select') || '').includes('body') ? { ...rest, body } : rest; };
    return r.fulfill({ json: (id ? items.filter(x => x.id === id) : items).map(cut) });
  });
  const memos = await routeMemos(page, { memos: [] });
  return { errors, memos };
}
async function openItem(page, id) {
  await page.evaluate(id => window.KPTUReading ? window.KPTUReading.open(id) : (window.KPTUReadingOpen = { id }, window.KPTURouter.go('reading')), id);
  await expect(page.locator('#readingView')).toBeVisible();
  const th = page.locator('#readingView [data-rd-memos]');
  await expect(th.locator('[data-cm-text]')).toBeVisible();
  // 메모 칸은 본문보다 먼저 보이고, 본문이 오면 글 보기를 한 번 더 그리며 그 칸을 옮겨 붙인다 — 본문까지 그려진 뒤에 누른다.
  await expect(page.locator('#readingView [data-rd-detail]')).toContainText(id === LONG ? '가상 기사 1번째 문단' : '짧은 가상 본문 한 문단');
  return th;
}

const cases = [
  { width: 412, height: 860, keyboard: 330, phone: true },
  { width: 1280, height: 900, keyboard: 200, phone: false },
];
for (const c of cases) {
  test.describe(`${c.width}`, () => {
    test.use({ hasTouch: c.phone, isMobile: false });
    for (const [id, name] of [[SHORT, '짧은 본문 + 소리 칸 글자'], [LONG, '긴 본문']]) {
      test(`메모 칸을 누르고 창 높이가 자판만큼 줄어도 초점·입력 유지 → 남기기 (${name}, ${c.width})`, async ({ page }) => {
        const { errors, memos } = await fixture(page, c.width, c.height);
        const th = await openItem(page, id);
        const ta = th.locator('[data-cm-text]');
        await ta.scrollIntoViewIfNeeded();
        if (c.phone) await ta.tap(); else await ta.click();
        await expect(ta).toBeFocused();
        const same = await ta.evaluateHandle(x => x);
        // 자판이 올라옴 = 창 높이가 줄어듦(resizes-content). 다시 그리기가 몇 프레임 뒤에 와도 초점이 남는지 본다.
        await page.setViewportSize({ width: c.width, height: c.height - c.keyboard });
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        await page.waitForTimeout(150);
        await expect(ta).toBeFocused();
        // 칸 요소가 바뀌지 않았다(문서에서 빠졌다 다시 붙지 않음).
        expect(await same.evaluate(x => x.isConnected && document.activeElement === x)).toBe(true);
        await page.keyboard.type('가상 메모 한 줄');
        await expect(ta).toHaveValue('가상 메모 한 줄');
        await expect(ta).toBeFocused();
        await th.locator('[data-cm-save]').click();
        await expect.poll(() => memos.posts.length).toBe(1);
        expect(memos.posts[0]).toMatchObject({ target_type: 'reading', target_id: id, body: '가상 메모 한 줄' });
        await expect(th.locator('[data-cm-count]')).toHaveText('메모 1');
        expect(errors).toEqual([]);
      });
    }

    test(`메모를 쓰는 중에 본문이 늦게 와도 쓰던 칸·커서가 그대로다 (${c.width})`, async ({ page }) => {
      const { errors, memos } = await fixture(page, c.width, c.height);
      let release; const held = new Promise(r => { release = r; });
      await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_reading_items' && u.searchParams.get('id') === `eq.${LONG}` && /,body$/.test(u.searchParams.get('select') || ''),
        async r => { await held; await r.fallback(); });
      const th = await openItem(page, LONG), ta = th.locator('[data-cm-text]'), prose = page.locator('#readingView [data-rd-prose]');
      await expect(prose).not.toContainText('가상 기사 1번째 문단');
      const same = await ta.evaluateHandle(x => { window.__blurs = 0; x.addEventListener('blur', () => { window.__blurs++; }); return x; });
      if (c.phone) await ta.tap(); else await ta.click();
      await page.keyboard.type('앞뒤');
      await page.keyboard.press('ArrowLeft');
      release();
      await expect(prose).toContainText('가상 기사 1번째 문단');
      expect(await same.evaluate(x => x.isConnected && document.activeElement === x && window.__blurs === 0)).toBe(true);
      await page.keyboard.type('·');
      await expect(ta).toHaveValue('앞·뒤');
      await th.locator('[data-cm-save]').click();
      await expect.poll(() => memos.posts.length).toBe(1);
      expect(memos.posts[0]).toMatchObject({ target_id: LONG, body: '앞·뒤' });
      await expect(ta).toHaveValue('');
      await expect(th.locator('[data-cm-save]')).toBeDisabled();
      expect(errors).toEqual([]);
    });
  });
}
