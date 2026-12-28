// READ-본문폭(사용자 12/04 "저장한 글 본문 폭 조절 가능하게 지금은 고정돼있음"): 글 머리 [−][+] 곁 [↔] — 누를 때마다 좁게→보통→넓게→가득. 본문 폭만 바뀌고 글·밑줄은 그대로.
// 기본(보통)은 지금 모양(44em)과 같고, 고른 폭은 서버 화면 기억(view_prefs.col_widths.reading.body)에 남아 새로고침 뒤에도 같다. 폰(600px 미만)은 단추 없음.
// 글·주소는 모두 예시. 서버는 흉내(표는 owner RLS REST, 화면 기억은 view-prefs-server).
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { clickSheetSub, navClick } from './helpers/shell-navigation.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const A = 'a6833000-0000-4000-8000-000000000001';
const P1 = 'a6833000-0000-4000-8000-000000000011';
const QUOTE = '공공부문 인력 충원이 늦어지는 까닭';
const BODY = `첫 문단은 배경이에요.\n\n둘째 문단: ${QUOTE}을 짚어 봐요.\n\n셋째 문단은 정리예요. 아주 긴 낱말도 줄을 넘지 않아야 해요: 가나다라마바사아자차카타파하가나다라마바사아자차카타파하가나다라마바사아자차카타파하.`;

async function readingServer(page) {
  const s = {
    rows: [{ id: A, workspace_id: 'w', url: 'https://example.com/a', title: '예시 기사 하나', site: 'example.com', saved_at: '2026-11-22T01:00:00Z', read_at: null, body_state: 'ok', body_at: '2026-11-22T01:00:10Z', business_area_id: null, updated_at: '2026-11-22T01:00:10Z', body: BODY }],
    hl: [], hlPosts: [],
  };
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const body = req.postDataJSON?.() ?? null;
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    if (table === 'app_reading_items') {
      const id = (u.searchParams.get('id') || '').replace(/^eq\./, '');
      const pick = r => { const { workspace_id, body: b, ...rest } = r; return (u.searchParams.get('select') || '').includes('body') ? { ...rest, body: b } : rest; };
      if (method === 'PATCH') { const r = s.rows.find(x => x.id === id); if (r) Object.assign(r, body); return ok(r ? [pick(r)] : []); }
      return ok((id ? s.rows.filter(x => x.id === id) : s.rows).map(pick));
    }
    if (table === 'app_news_highlights') {
      if (method === 'POST') { const row = { ...body, id: 'b6833000-0000-4000-8000-00000000000' + (s.hl.length + 1), created_at: '2026-11-22T04:00:00Z', updated_at: '2026-11-22T04:00:00Z' }; s.hlPosts.push(body); s.hl.unshift(row); return ok([row], 201); }
      return ok(s.hl);
    }
    return route.fallback();
  });
  return s;
}
async function go(page, width, name) {
  if (width <= 760) {
    await page.locator('#mobileMenuTab').click();
    await clickSheetSub(page, {'저장한 글': 'reading', '읽을 거리': 'outside'}[name]); // NAV-파일·읽기합침: [읽기] 칸 → 하위 탭
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name, exact: true }));
}
const detail = page => page.locator('#readingView [data-rd-detail]');
const prose = page => detail(page).locator('[data-rd-prose]');
// 글 보기는 원문 다시 받기 등으로 다시 그려질 수 있다 — 읽는 사이 칸이 바뀌면(떨어진 마디는 글자 크기가 빈 값) 다시 읽는다.
const fontPx = async loc => {
  for (let i = 0; i < 40; i++) {
    const v = await loc.evaluate(el => el.isConnected ? parseFloat(getComputedStyle(el).fontSize) : NaN).catch(() => NaN);
    if (v > 0) return v;
    await loc.page().waitForTimeout(50);
  }
  return NaN;
};
const noWideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function openReading(page, width) {
  await go(page, width, '저장한 글');
  await expect(page.locator('#readingView')).toBeVisible();
  await page.locator(`#readingView .rd-row[data-rd-open="${A}"]`).click();
  await expect(prose(page).locator('p')).toHaveCount(3);
}
// S68-45: 연 글은 읽음이 되어 [안 읽음]에서 빠지므로 다시 열 때는 [전체]에서.
async function openAgain(page) {
  await page.locator('#readingView .rd-switch [data-filter-value="all"]').click();
  await page.locator(`#readingView .rd-row[data-rd-open="${A}"]`).click();
}
const pick = (page, text) => page.evaluate(t => {
  const p = [...document.querySelectorAll('#readingView [data-rd-prose] p')].find(x => x.textContent.includes(t));
  const node = [...p.childNodes].find(n => n.nodeType === 3 && n.data.includes(t));
  const i = node.data.indexOf(t), r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + t.length);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}, text);


const widthPx = loc => loc.evaluate(el => el.getBoundingClientRect().width);

test('저장한 글 본문 폭 [↔]: 기본은 지금과 같음·돌려 고르기·밑줄 유지·새로고침 뒤 유지·가로 넘침 없음 (pc-1280)', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const { prefs } = await openHome(page);
  const s = await readingServer(page);
  await openReading(page, 1280);

  const acts = page.locator('#readingView [data-rd-detail] .ds-doc-top .ds-doc-icons');
  const btn = acts.locator('[data-read-width-step]');
  // 자리: 글자 크기 [−][+] 바로 뒤, ⋯ 앞. 글자 크기와 같은 공용 아이콘 단추(테두리 없음·보이는 높이 32px 이하).
  expect(await acts.evaluate(el => el.lastElementChild.matches('[data-rd-head-more]') && el.lastElementChild.previousElementSibling.matches('[data-read-width-step]') && el.lastElementChild.previousElementSibling.previousElementSibling.matches('[data-text-size-ctl]'))).toBe(true);
  await expect(btn).toHaveClass(/ds-doc-icon/);
  expect((await btn.boundingBox()).height).toBeLessThanOrEqual(32);
  expect(await btn.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe('0px');
  await expect(btn).toHaveAttribute('aria-label', '본문 폭: 보통 (누르면 넓게)');

  // 기본 = 지금 모양(44em, 글자 크기 기준). 서버에 아무것도 쓰지 않았다.
  const em = await fontPx(prose(page));
  expect(await widthPx(prose(page))).toBeCloseTo(44 * em, 0);
  expect(prefs.value?.col_widths?.reading).toBeUndefined();

  // 형광펜 하나 칠하고 시작(V89-HL2: [밑줄 저장] 대신 색 점).
  await page.evaluate(t => {
    const p = [...document.querySelectorAll('#readingView [data-rd-prose] p')].find(x => x.textContent.includes(t));
    const node = [...p.childNodes].find(n => n.nodeType === 3 && n.data.includes(t));
    const i = node.data.indexOf(t), r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + t.length);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, QUOTE);
  await page.locator('div[data-hl-bar]').getByRole('button', { name: '형광펜 노랑' }).click();
  await expect.poll(() => s.hlPosts.length).toBe(1);
  const mark = prose(page).locator('mark.hl-mark');
  await expect(mark).toHaveText(QUOTE);

  // 보통 → 넓게(글 칸을 넓힘) → 가득(칸 끝) → 좁게(32em 또는 칸의 80%) → 보통. 키보드(Enter)로도 돈다.
  await btn.click();
  await expect(prose(page)).toHaveAttribute('data-read-width', 'wide');
  await expect.poll(() => widthPx(prose(page))).toBeGreaterThan(44 * em + 40);
  const paneW = await prose(page).evaluate(el => el.parentElement.clientWidth);
  expect(await widthPx(prose(page))).toBeLessThanOrEqual(paneW + 1);
  await expect.poll(() => prefs.value?.col_widths?.reading?.body).toBe(500);
  await page.keyboard.press('Enter');
  await expect(prose(page)).toHaveAttribute('data-read-width', 'full');
  await page.waitForTimeout(150);
  const pane = await prose(page).evaluate(el => el.parentElement.clientWidth);
  expect(await widthPx(prose(page))).toBeGreaterThan(44 * em + 40);
  expect(await widthPx(prose(page))).toBeLessThanOrEqual(pane + 1);
  await expect.poll(() => prefs.value?.col_widths?.reading?.body).toBe(800);
  expect(await noWideScroll(page)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(prose(page)).toHaveAttribute('data-read-width', 'narrow');
  await expect.poll(() => widthPx(prose(page))).toBeCloseTo(32 * em, 0);
  await expect.poll(() => prefs.value?.col_widths?.reading?.body).toBe(320);
  // 폭이 바뀌어도 글·밑줄·화면 위치는 그대로.
  await expect(mark).toHaveText(QUOTE);
  await expect(prose(page).locator('p')).toHaveCount(3);
  expect(await noWideScroll(page)).toBe(true);

  // 새로고침 뒤에도 서버 값 그대로(기기 저장 없음).
  await page.reload();
  await expect(page.locator('#readingView')).toBeVisible();
  if (!(await prose(page).locator('p').count())) {
    await page.locator('#readingView .rd-switch [data-filter-value="all"]').click();
    await page.locator(`#readingView .rd-row[data-rd-open="${A}"]`).click();
  }
  await expect(prose(page)).toHaveAttribute('data-read-width', 'narrow');
  await expect.poll(() => widthPx(prose(page))).toBeCloseTo(32 * em, 0);
  await expect(prose(page).locator('mark.hl-mark')).toHaveText(QUOTE);

  // 보통으로 돌아오면 서버 칸을 지운다(기본).
  await btn.click();
  await expect(prose(page)).toHaveAttribute('data-read-width', 'normal');
  await expect.poll(() => prefs.value?.col_widths?.reading?.body).toBeUndefined();
  expect(errors).toEqual([]);
});

test('저장한 글 본문 폭 [↔]: 폰(412)은 단추 없음·본문 폭 그대로·가로 넘침 없음', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 412, height: 900 });
  await openHome(page);
  await readingServer(page);
  await openReading(page, 412);
  await expect(page.locator('#readingView [data-read-width-step]')).toBeHidden();
  await expect(prose(page)).toHaveAttribute('data-read-width', 'normal');
  expect(await noWideScroll(page)).toBe(true);
});
