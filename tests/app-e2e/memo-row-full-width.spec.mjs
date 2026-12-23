import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { holdTouch } from './helpers/finger.mjs';

// MTL1(요청 #3959, 시안 docs/design/mockups/memo-row-full-width.html C): 글 아래 '메모 n' 칸(공용 memo-thread.js)의 줄 모양.
// - 긴 메모: 글이 칸 폭을 거의 전부 쓴다(옛 모양은 오른쪽 세로 칸 날짜·[수정]·✕ 때문에 약 70%에서 꺾였다).
// - 짧은 메모: 지금처럼 한 줄(날짜 꼬리가 같은 줄 오른쪽 끝).
// - 수정·삭제 길: 폰(좁은 터치) = 꼬리 ⋯ · 꾹 누르기, PC(마우스) = 줄 ⋯ 없음 · 우클릭 · Shift+F10 — 모두 같은 메뉴 [메모 수정][복사][메모 삭제].
//   [메모 수정] = 그 줄이 쓰기 칸 → 저장하면 글만 고침, [메모 삭제] = 바로 지우고 알림 [되돌리기].
// 폰 412(손가락)·PC 1280(마우스). 글은 모두 지어낸 것.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const R1 = 'e2000000-0000-4000-8000-000000000001';
const M = n => `e3000000-0000-4000-8000-00000000000${n}`;
const LONG = '가상 기사에서 말한 세 가지 중 둘째가 지금 일과 가장 가깝다. 표로 정리해서 다음 회의 자료에 붙이고, 숫자는 원문 표와 한 번 더 맞춰 보기. 셋째는 아직 근거가 약하니 따로 모아 두기. '.repeat(3).trim();
const memo = (n, body) => ({ id: M(n), workspace_id: 'w', target_type: 'reading', target_id: R1, target_title: '가상 칼럼', body, quote: null, kind: null, created_at: `2026-11-2${n}T01:00:00Z`, updated_at: `2026-11-2${n}T01:00:00Z` });

async function fixture(page, width, extra = []) {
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
  const memos = await routeMemos(page, { memos: [memo(1, '다음 주에 다시 보기'), memo(2, LONG), ...extra] });
  await page.evaluate(id => window.KPTUReading ? window.KPTUReading.open(id) : (window.KPTUReadingOpen = { id }, window.KPTURouter.go('reading')), R1);
  await expect(page.locator('#readingView')).toBeVisible();
  const th = page.locator('#readingView [data-rd-memos]');
  await expect(th.locator('[data-cm-count]')).toHaveText(`메모 ${2 + extra.length}`);
  return { errors, memos, th };
}
const row = (th, n) => th.locator(`[data-cm-row="${M(n)}"]`);
const menu = page => page.locator('#rowMenu');

// 글자(꼬리 빼고)가 줄 안에서 차지하는 가로 폭 비율과 줄 수. 글 단락 첫 글자 마디들의 줄별 상자를 잰다.
const measure = r => r.evaluate(li => {
  const p = li.querySelector('.memo-th-text p'), body = li.querySelector('.memo-th-body');
  // 글 마디(옛 모양은 꼬리 없이 단락 전부)의 줄별 상자. 인라인 글 칸은 줄마다 상자 하나를 준다.
  let rects;
  if (body) rects = [...body.getClientRects()];
  else { const range = document.createRange(); range.selectNodeContents(p); rects = [...range.getClientRects()]; }
  rects = rects.filter(x => x.width > 0);
  const tops = [...new Set(rects.map(x => Math.round(x.top)))];
  const box = li.getBoundingClientRect(), cs = getComputedStyle(li);
  const inner = box.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const right = Math.max(...rects.map(x => x.right)) - box.left - parseFloat(cs.paddingLeft);
  return { ratio: right / inner, lines: tops.length, height: box.height, lineHeight: parseFloat(getComputedStyle(p).lineHeight) || 20 };
});

for (const width of [412, 1280]) {
  const phone = width < 761;
  test.describe(`${width}`, () => {
    test.use({ hasTouch: phone, isMobile: false });

    test(`긴 메모 글은 칸 폭 거의 전부, 짧은 메모는 한 줄(${width})`, async ({ page }) => {
      const { errors, th } = await fixture(page, width);
      // 글 칸이 화면에 놓인 뒤에 잰다(창을 채운 뒤 보이는 순서 — 숨은 동안은 상자가 없다).
      await expect(row(th, 2)).toBeVisible();
      await expect.poll(async () => (await measure(row(th, 2))).lines).toBeGreaterThan(1);
      const long = await measure(row(th, 2));
      expect(long.lines).toBeGreaterThan(1);
      expect(long.ratio).toBeGreaterThan(0.9); // 옛 모양: 오른쪽 날짜·[수정]·✕ 칸 때문에 약 0.7
      const short = await measure(row(th, 1));
      expect(short.lines).toBe(1);
      expect(short.height).toBeLessThan(short.lineHeight * 2); // 날짜 꼬리가 같은 줄에 붙어 한 줄 높이
      // 꼬리(날짜)는 글 마지막 줄 오른쪽 끝 — 줄 칸을 넘지 않는다.
      const tail = await row(th, 2).evaluate(li => { const t = li.querySelector('.memo-th-tail').getBoundingClientRect(), b = li.getBoundingClientRect(); return { right: b.right - t.right, inside: t.right <= b.right + 1 }; });
      expect(tail.inside).toBe(true);
      expect(tail.right).toBeLessThan(8);
      // 옛 줄 단추([수정]·✕)는 없다. ⋯는 폰(좁은 터치)만.
      await expect(th.locator('[data-cm-edit], [data-cm-del]')).toHaveCount(0);
      await expect(th.locator('[data-cm-more]')).toHaveCount(phone ? 2 : 0);
      expect(errors).toEqual([]);
    });

    test(`수정·삭제 길: ${phone ? '⋯·꾹 누르기' : '우클릭·Shift+F10'} → [메모 수정][복사][연결하기][메모 삭제] (${width})`, async ({ page }) => {
      const { errors, th, memos } = await fixture(page, width);
      const open = async n => {
        if (phone) await row(th, n).locator('[data-cm-more]').tap();
        else await row(th, n).click({ button: 'right', position: { x: 20, y: 8 } });
        await expect(menu(page)).toBeVisible();
      };
      await open(2);
      await expect(menu(page).locator('button')).toHaveText(['메모 수정', '복사', '연결하기', '메모 삭제']);
      // [메모 수정] → 그 줄이 쓰기 칸(원문 그대로) → 저장하면 글만 고친다.
      if (phone) await menu(page).getByRole('button', { name: '메모 수정' }).tap(); else await menu(page).getByRole('button', { name: '메모 수정' }).click();
      await expect(th.locator('[data-cm-edit-text]')).toHaveValue(LONG);
      await th.locator('[data-cm-edit-text]').fill('고친 가상 메모');
      await th.locator('[data-cm-edit-save]').click();
      await expect(row(th, 2)).toContainText('고친 가상 메모');
      expect(memos.patches.map(p => [p.id, p.body.body])).toEqual([[M(2), '고친 가상 메모']]);

      // 두 번째 길: 폰 = 줄 꾹 누르기, PC = 줄에 초점 + Shift+F10 — 같은 메뉴.
      if (phone) await holdTouch(row(th, 1).locator('p'));
      else { await row(th, 1).focus(); await page.keyboard.press('Shift+F10'); }
      await expect(menu(page)).toBeVisible();
      await expect(menu(page).locator('button')).toHaveText(['메모 수정', '복사', '연결하기', '메모 삭제']);
      // [메모 삭제] = 바로 지우고 알림 [되돌리기].
      if (phone) await menu(page).getByRole('button', { name: '메모 삭제' }).tap(); else await menu(page).getByRole('button', { name: '메모 삭제' }).click();
      await expect(th.locator('[data-cm-count]')).toHaveText('메모 1');
      expect(memos.deletes).toEqual([M(1)]);
      await expect(page.getByRole('button', { name: '되돌리기' }).first()).toBeVisible();
      expect(errors).toEqual([]);
    });
  });
}

// 요청 #4324 MEMO2: 원문 아래 메모 칸도 붙여 넣은 여러 줄 글(빈 줄·목록·굵게)을 서식대로 보이고, 쓰기 칸은 줄바꿈을 지우지 않고 저장한다. 글 속 태그는 글자로만.
const PASTED = '결론부터 말씀드리면\n\n- 첫째 항목\n- 둘째 **굵게** 항목\n\n1. 하나\n2. 둘\n<script>window.__memoXss=1</script>';
for (const width of [412, 1280]) {
  test(`여러 줄 메모: 목록·굵게·빈 줄이 서식대로, 스크립트는 글자, 쓰기 칸 줄바꿈 그대로 저장 (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { errors, th, memos } = await fixture(page, width, [memo(3, PASTED)]);
    const r = row(th, 3);
    await expect(r.locator('ul > li')).toHaveText(['첫째 항목', '둘째 굵게 항목']);
    await expect(r.locator('ol > li')).toHaveCount(2);
    await expect(r.locator('strong')).toHaveText('굵게');
    await expect(r.locator('script')).toHaveCount(0);
    await expect(r).toContainText('<script>window.__memoXss=1</script>');
    expect(await page.evaluate(() => window.__memoXss)).toBeUndefined();
    const ta = th.locator('[data-cm-text]');
    await ta.fill('첫 줄\n\n- 항목');
    await th.locator('[data-cm-save]').click();
    await expect.poll(() => memos.posts.length).toBe(1);
    expect(memos.posts[0].body).toBe('첫 줄\n\n- 항목');
    await expect(th.locator('ul > li').filter({ hasText: '항목' }).last()).toBeVisible();
    expect(errors).toEqual([]);
  });
}
