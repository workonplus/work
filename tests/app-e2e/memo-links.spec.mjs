import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { answerAsk } from './helpers/small-notice.mjs';

// 읽기 › 저장한 글 글 아래 메모(댓글) 속 주소 링크(사용자 12/04 "글에 남긴 메모(댓글)에서도 링크가 작동하게").
// - 메모 글 속 http·https 주소는 눌러서 새 탭으로 열리는 링크(<a target=_blank rel="noopener noreferrer">), 끝 문장부호는 주소 밖.
// - javascript: 같은 주소는 링크가 아니라 글자, <script>·<img onerror> 글자는 실행되지 않고 글자 그대로.
// - 링크를 눌러도 메모 [메모 수정]으로 넘어가지 않고, [메모 수정]을 누르면 칸에는 원문 그대로(링크 변환은 보기에서만).
// - 같은 메모 칸 부품을 쓰는 노트 글도 같은 모양(공용 글 가르기 now-model.mjs textWithUrls 한 곳을 재사용). 폰 390·PC 1280. 이름·글은 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const R1 = 'e2000000-0000-4000-8000-000000000001';
const M = n => `e3000000-0000-4000-8000-00000000000${n}`;
const memo = (n, body) => ({ id: M(n), workspace_id: 'w', target_type: 'reading', target_id: R1, target_title: '가상 칼럼', body, quote: null, kind: null, created_at: `2026-11-2${n}T01:00:00Z`, updated_at: `2026-11-2${n}T01:00:00Z` });
const YT = 'https://www.youtube.com/watch?v=abc123XYZ';
const LONG = 'https://example.com/' + 'a'.repeat(180);

async function fixture(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const items = [{ id: R1, url: 'https://example.com/col', title: '가상 칼럼', site: 'example.com', saved_at: '2026-11-22T01:00:00Z', read_at: '2026-11-22T02:00:00Z', body_state: 'ok', body_at: '2026-11-22T01:00:10Z', business_area_id: null, updated_at: '2026-11-22T01:00:10Z', news_article_id: null, outside_article_id: null, body: '칼럼 첫 문단.\n\n칼럼 둘째 문단.' }];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_reading_items', r => {
    const q = new URL(r.request().url()).searchParams, id = (q.get('id') || '').replace(/^eq\./, '');
    if (r.request().method() !== 'GET' || q.get('select') === 'id') return r.fallback();
    if (q.get('news_article_id') || q.get('outside_article_id')) return r.fulfill({ json: [] });
    const cut = x => { const { body, ...rest } = x; return (q.get('select') || '').includes('body') ? { ...rest, body } : rest; };
    return r.fulfill({ json: (id ? items.filter(x => x.id === id) : items).map(cut) });
  });
  const memos = await routeMemos(page, { memos: [
    memo(1, `영상 ${YT}.`),
    memo(2, `(${YT}) 와 https://a.example.com/x, 둘 다`),
    memo(3, 'javascript:alert(1) data:text/html,x mailto:a@b.com ftp://a.example.com/x'),
    memo(4, '<script>window.__memoXss=1</script><img src=x onerror="window.__memoXss=2"> https://b.example.com/ok'),
    memo(5, LONG),
  ] });
  await page.evaluate(id => window.KPTUReading ? window.KPTUReading.open(id) : (window.KPTUReadingOpen = { id }, window.KPTURouter.go('reading')), R1);
  await expect(page.locator('#readingView')).toBeVisible();
  return { errors, memos, th: page.locator('#readingView [data-rd-memos]') };
}
const row = (th, n) => th.locator(`[data-cm-row="${M(n)}"]`);

for (const width of [390, 1280]) {
  test(`저장한 글 메모 속 주소가 눌리는 링크: 새 탭 속성·끝 문장부호·안전하지 않은 주소와 HTML 글자는 글자 그대로·긴 주소 칸 안 (${width})`, async ({ page }) => {
    const { errors, th } = await fixture(page, width);
    await expect(th.locator('[data-cm-count]')).toHaveText('메모 5');

    // 1) https 주소 = 링크(새 탭·noopener noreferrer), 끝 마침표는 주소 밖.
    const a1 = row(th, 1).locator('a');
    await expect(a1).toHaveCount(1);
    await expect(a1).toHaveAttribute('href', YT);
    await expect(a1).toHaveAttribute('target', '_blank');
    await expect(a1).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(a1).toHaveText(YT);
    await expect(row(th, 1).locator('.memo-th-body')).toHaveText(`영상 ${YT}.`);

    // 2) 괄호·쉼표 분리, 주소 둘.
    const a2 = row(th, 2).locator('a');
    await expect(a2).toHaveCount(2);
    await expect(a2.nth(0)).toHaveAttribute('href', YT);
    await expect(a2.nth(1)).toHaveAttribute('href', 'https://a.example.com/x');
    await expect(row(th, 2).locator('.memo-th-body')).toHaveText(`(${YT}) 와 https://a.example.com/x, 둘 다`);

    // 3) javascript:·data:·mailto:·ftp: 는 링크가 아니라 글자.
    await expect(row(th, 3).locator('a')).toHaveCount(0);
    await expect(row(th, 3).locator('.memo-th-body')).toContainText('javascript:alert(1)');

    // 4) <script>·<img onerror> 글자는 실행되지 않고 글자 그대로, 그 뒤 주소는 링크.
    await expect(row(th, 4).locator('.memo-th-body')).toContainText('<script>window.__memoXss=1</script>');
    await expect(row(th, 4).locator('.memo-th-body')).toContainText('<img src=x onerror="window.__memoXss=2">');
    await expect(row(th, 4).locator('script, img')).toHaveCount(0);
    await expect(row(th, 4).locator('a')).toHaveAttribute('href', 'https://b.example.com/ok');
    expect(await page.evaluate(() => window.__memoXss)).toBeUndefined();

    // 5) 긴 주소는 줄이 바뀌어 메모 칸을 넘치지 않는다.
    await expect(row(th, 5).locator('a')).toHaveCount(1);
    const fit = await row(th, 5).evaluate(r => { const a = r.querySelector('a').getBoundingClientRect(), b = r.getBoundingClientRect(); return { right: a.right, box: b.right, scroll: document.documentElement.scrollWidth, inner: window.innerWidth }; });
    expect(fit.right).toBeLessThanOrEqual(fit.box + 1);
    expect(fit.scroll).toBeLessThanOrEqual(fit.inner);

    // 6) 링크 색은 기존 앱 링크 색, 키보드(Tab)로 링크에 닿고 초점 표시가 있다.
    const style = await a1.evaluate(a => { const c = getComputedStyle(a); return { color: c.color, deco: c.textDecorationLine, ink: getComputedStyle(document.body).color }; });
    expect(style.deco).toBe('underline');
    await a1.focus();
    await expect(a1).toBeFocused();
    expect(await a1.evaluate(a => getComputedStyle(a).outlineStyle)).not.toBe('none');
    expect(errors).toEqual([]);
  });

  test(`링크 누르면 수정 칸으로 안 넘어가고 새 탭만 열림, [수정]을 누르면 칸에는 원문 그대로 (${width})`, async ({ page, context }) => {
    const { errors, th, memos } = await fixture(page, width);
    await expect(th.locator('[data-cm-count]')).toHaveText('메모 5');
    // 새 탭 열림 가로채기: 실제 바깥 주소로 나가지 않게 막는다.
    await context.route(u => u.hostname === 'www.youtube.com', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>x</title>' }));
    const a1 = row(th, 1).locator('a');
    const popup = context.waitForEvent('page');
    if (width < 761) await a1.tap(); else await a1.click();
    const tab = await popup;
    expect(tab.url()).toBe(YT);
    await tab.close();
    await expect(th.locator('[data-cm-edit-text]')).toHaveCount(0);
    await expect(row(th, 1).locator('.memo-th-body')).toBeVisible();

    // [메모 수정](MTL1: 줄 메뉴 — 폰 꼬리 ⋯, PC 우클릭) → 원문 그대로(주소·끝 마침표 포함).
    if (width < 761) await row(th, 1).locator('[data-cm-more]').tap(); else await row(th, 1).click({ button: 'right', position: { x: 4, y: 8 } });
    await page.locator('#rowMenu').getByRole('button', { name: '메모 수정' }).click();
    await expect(th.locator('[data-cm-edit-text]')).toHaveValue(`영상 ${YT}.`);
    await th.locator('[data-cm-edit-cancel]').click();
    expect(memos.patches).toEqual([]);
  });
}

// 앱 점검 03: 원문 아래 메모 칸에서 고치는 사이 다른 기기에서 그 메모가 바뀌었으면 묻고, 아니오면 고치던 칸이 그대로다.
for (const width of [390, 1280]) test(`메모 고치는 사이 다른 곳에서 바뀌었으면 묻고 쓴 글은 칸에 남는다 (${width})`, async ({ page }) => {
  const { errors, th, memos } = await fixture(page, width), one = memos.memos.find(m => m.id === M(2)), box = th.locator('[data-cm-edit-text]');
  const edit = async () => { if (width < 761) await row(th, 2).locator('[data-cm-more]').tap(); else await row(th, 2).click({ button: 'right', position: { x: 4, y: 8 } }); await page.locator('#rowMenu').getByRole('button', { name: '메모 수정' }).click(); };
  await edit(); await box.fill('내 메모'); Object.assign(one, { body: '다른 기기 메모', updated_at: '2026-12-01T01:00:00Z' });
  await th.locator('[data-cm-edit-save]').click(); await answerAsk(page, false);
  await expect(box).toHaveValue('내 메모'); expect(one.body).toBe('다른 기기 메모'); expect(memos.patches).toEqual([]);
  await th.locator('[data-cm-edit-save]').click(); await answerAsk(page, true); await expect(box).toHaveCount(0); expect(one.body).toBe('내 메모');
  await edit(); await box.fill('둘째'); await th.locator('[data-cm-edit-save]').click(); await expect(box).toHaveCount(0); expect(one.body).toBe('둘째'); expect(errors).toEqual([]);
});
