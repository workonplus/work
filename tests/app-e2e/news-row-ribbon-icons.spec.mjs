import { test, expect } from '@playwright/test';
import { start, openNews } from './helpers/news-server.mjs';
// V91-HL5(시안 docs/design/approved/read-highlight-memo-bookmark.html 2-가·3-가, 사용자 2026-12-08 결정):
//  ③ 저장 표시 = 별표(★) 대신 줄 오른쪽 위에 걸린 책갈피 리본(꽉 찬 강조색, 12×20px). 제목은 리본 밑으로 들어가지 않는다. 누르면 저장한 글에서 삭제.
//  ② 줄에 올리면(PC) 오른쪽 끝에 테두리 없는 아이콘 3개 — 책갈피(저장)·메모·눈 가림(숨기기). 글자 단추([수정][저장][숨기기])와 테두리는 없다.
//     [수정]은 줄 우클릭(⋯) 메뉴에만 있고, 메뉴에 [메모]가 더해진다. 폰(≤760px)은 올리기가 없어 아이콘이 없고 줄 밀기만.
// 서버 흉내(helpers/news-server.mjs), 글은 모두 가짜.
const LONG = '가짜 키워드 기사 제목이 아주 길어서 폰과 PC 모두에서 두 줄 이상으로 꺾이는 경우를 보기 위한 가짜 문장입니다 가짜 문장입니다 가짜 문장입니다 가짜 문장입니다 가짜 문장입니다 가짜 문장입니다';
const item = (page, id) => page.locator(`#newsRoot [data-nc-item="${id}"]`);
const geo = row => row.evaluate(el => {
  const r = el.getBoundingClientRect(), b = el.querySelector('.row-ribbon'), m = el.querySelector('.row-ribbon-mark').getBoundingClientRect();
  const t = el.querySelector('.nw-title'), tr = t.getBoundingClientRect(), cs = getComputedStyle(el.querySelector('.row-ribbon-mark'));
  return { top: m.top - r.top, right: r.right - m.right, w: Math.round(m.width), h: Math.round(m.height), titleRight: tr.right, markLeft: m.left,
    bg: cs.backgroundColor, clip: cs.clipPath, text: b.textContent.trim(), lines: Math.round(tr.height / parseFloat(getComputedStyle(t).lineHeight)),
    inMeta: !!el.querySelector('.nw-meta .row-ribbon') };
});

for (const width of [412, 1280]) {
  test(`읽을 거리 줄 ${width}: 저장 표시는 오른쪽 위 책갈피 리본(별표 아님), 제목은 리본 밑으로 안 들어감, 누르면 저장 삭제`, async ({ page }) => {
    const { errors, server } = await start(page, width);
    const c1 = server.items.find(i => i.id === 'c1'), k1 = server.items.find(i => i.id === 'k1');
    c1.starred_at = '2026-10-06T00:30:00Z';
    k1.starred_at = '2026-10-06T00:31:00Z'; k1.title = LONG;
    await openNews(page, width);
    for (const [id, lines] of [['c1', 1], ['k1', 2]]) {
      const row = item(page, id);
      await expect(row.locator('.row-ribbon.nw-star')).toHaveCount(1);
      await expect(row).toBeVisible();
      // 목록을 다시 그리는 순간 잰 줄은 문서에서 빠져 모든 값이 0이다. 그려진 줄에서 잰 값 하나를 받아 그것으로 끝까지 본다.
      let g = null;
      await expect.poll(async () => { g = await geo(row); return g.h > 0 && g.lines >= lines; }, { message: `${id} 제목 줄 수` }).toBe(true);
      expect(g.text, `${id} 별표 글자 없음`).toBe('');
      expect(g.inMeta, `${id} 리본은 꼬리 줄 밖`).toBe(false);
      expect(g.top, `${id} 리본은 줄 맨 위에 걸림`).toBeLessThanOrEqual(1);
      expect(g.right, `${id} 리본은 오른쪽 위(오른쪽 끝에서 약 12px)`).toBeGreaterThanOrEqual(8);
      expect(g.right, `${id} 리본은 오른쪽 위(오른쪽 끝에서 약 12px)`).toBeLessThanOrEqual(16);
      expect([g.w, g.h], `${id} 리본 크기 12×20`).toEqual([12, 20]);
      expect(g.clip, `${id} 리본 모양(아래 가운데가 파인 꼴)`).toContain('polygon');
      expect(g.bg, `${id} 꽉 찬 강조색(투명 아님)`).not.toBe('rgba(0, 0, 0, 0)');
      expect(g.titleRight, `${id} 제목이 리본 밑으로 안 들어감`).toBeLessThanOrEqual(g.markLeft);
    }
    // 저장하지 않은 줄에는 리본이 없다.
    await expect(item(page, 'p1').locator('.row-ribbon')).toHaveCount(0);
    // 리본 누르기 = 저장한 글에서 삭제(공용 dropSaved) 그대로.
    await item(page, 'c1').locator('.row-ribbon').click();
    await expect(item(page, 'c1').locator('.row-ribbon')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('읽을 거리 줄 1280: 올리면 오른쪽 끝에 테두리 없는 아이콘 3개(책갈피·메모·눈 가림), [수정]은 우클릭 메뉴로', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, server } = await start(page, 1280);
  await openNews(page, 1280);
  const c1 = item(page, 'c1');
  const acts = c1.locator('.now-hov [data-now-act]');
  await expect(acts).toHaveCount(3);
  await expect(c1.locator('.now-hov')).toBeHidden(); // 올리기 전에는 없다
  await c1.hover();
  await expect(c1.locator('.now-hov')).toBeVisible();
  // 글자 단추가 아니라 아이콘: 글자는 접근성 이름뿐, 그림(svg)이 있고, 테두리 없음, 크기 28px.
  await expect(acts).toHaveText(['', '', '']);
  expect(await acts.evaluateAll(els => els.map(e => e.getAttribute('aria-label')))).toEqual(['저장', '메모', '숨기기']);
  expect(await acts.evaluateAll(els => els.map(e => e.dataset.nowAct))).toEqual(['save', 'memo', 'hide']);
  const look = await acts.evaluateAll(els => els.map(e => { const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return { svg: !!e.querySelector('svg path'), border: cs.borderTopWidth, w: Math.round(r.width), h: Math.round(r.height) }; }));
  for (const l of look) expect(l).toEqual({ svg: true, border: '0px', w: 28, h: 28 });
  // [수정] 글자 단추는 없고, 우클릭 메뉴에 [수정]·[저장]·[메모]·[숨기기].
  await expect(c1.locator('[data-now-act="edit"]')).toHaveCount(0);
  await c1.click({ button: 'right' });
  const menu = page.locator('#rowMenu');
  await expect(menu.getByRole('button', { name: '수정' })).toBeVisible();
  await expect(menu.getByRole('button', { name: '메모' })).toBeVisible();
  await expect(menu.getByRole('button', { name: '저장' })).toBeVisible();
  await expect(menu.getByRole('button', { name: '숨기기' })).toBeVisible();
  await page.keyboard.press('Escape');
  // 책갈피 아이콘 누르기 = 저장(리본이 걸림, 아이콘은 눌린 모양).
  await c1.hover();
  await c1.locator('[data-now-act="save"]').click();
  await expect(item(page, 'c1').locator('.row-ribbon')).toHaveCount(1);
  await item(page, 'c1').hover();
  await expect(item(page, 'c1').locator('[data-now-act="save"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(item(page, 'c1').locator('[data-now-act="save"]')).toHaveAttribute('aria-label', '저장한 글에서 삭제');
  // 눈 가림 아이콘 = 숨기기(서버에 hidden_at, 줄이 목록에서 빠짐).
  await item(page, 'c1').locator('[data-now-act="hide"]').click();
  await expect(item(page, 'c1')).toHaveCount(0);
  await expect.poll(() => server.calls.filter(c => c.what === 'app_news_marks' && (c.method === 'PATCH' || c.method === 'POST')).at(-1)?.body.hidden_at).toBeTruthy(); // UI-바로반영(#3885): 화면이 먼저, 서버 쓰기는 뒤에서
  expect(errors).toEqual([]);
});

test('읽을 거리 줄 1280: 메모 아이콘 = 그 글 보기를 열고 메모 쓰기 칸에 바로 쓸 수 있음', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, server } = await start(page, 1280);
  await openNews(page, 1280);
  await expect(page.locator('#nowDetail [data-nd]')).toBeVisible(); // PC는 맨 위 글을 저절로 연다 — 그게 자리 잡은 뒤에 줄 메모를 누른다
  const a1 = item(page, 'k1');
  await a1.hover();
  await a1.locator('[data-now-act="memo"]').click();
  const box = page.locator('#nowDetail [data-nd-memos] [data-cm-text]');
  await expect(box).toBeFocused();
  await page.keyboard.type('가짜 줄 메모');
  await expect(page.locator('#nowDetail [data-nd-memos] [data-cm-save]')).toBeEnabled(); // 쓰면 [남기기]가 켜진다(저장은 기존 메모 칸 memo-thread.js 그대로 — 서버 저장 시험은 그쪽 시험이 맡는다)
  await expect(page.locator('#nowDetail [data-nd="news:k1"]')).toBeVisible(); // 연 글은 누른 줄의 글
  expect(errors).toEqual([]);
});

test('읽을 거리 줄 412: 폰은 올리기가 없어 줄 아이콘이 없고(밀기만), 저장한 줄 리본은 그대로', async ({ page }) => {
  const { errors, server } = await start(page, 412);
  server.items.find(i => i.id === 'c1').starred_at = '2026-10-06T00:30:00Z';
  await openNews(page, 412);
  await expect(item(page, 'c1').locator('.row-ribbon')).toHaveCount(1);
  await expect(item(page, 'c1').locator('.now-hov')).toBeHidden();
  await expect(item(page, 'k1').locator('.now-hov')).toBeHidden();
  expect(errors).toEqual([]);
});
