// 저장한 글 봇 확인 쪽: 예전에 '사람인지 확인 중' 안내 쪽이 본문으로 저장된 글을 열면 그 글자 대신 '못 가져옴' 한 줄 + [원문 다시 가져오기] + 원래 페이지가 보인다.
// 누르면 원문을 다시 받아 진짜 글로 바뀐다. 다시 받아도 안내 쪽이면 저장하지 않는다. 진짜 글은 그대로. 글·주소는 지어낸 것, 서버는 흉내.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { clickSheetSub } from './helpers/shell-navigation.mjs';
import { ANUBIS_TEXT } from '../fixtures/bot-wall-pages.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const W = 'a6900000-0000-4000-8000-000000000001', R = 'a6900000-0000-4000-8000-000000000002';
const WALL_TITLE = "Making sure you're not a bot!", URL_W = 'https://docs.example.org/posts/spring-schedule-guide';

async function server(page) {
  const base = { workspace_id: 'w', read_at: '2026-12-30T02:00:00Z', business_area_id: null, updated_at: '2026-12-30T02:00:00Z', origin: 'direct', news_article_id: null, outside_article_id: null };
  const s = { still: true, imports: [], patches: [], deletes: 0, rows: [
    { ...base, id: W, url: URL_W, title: WALL_TITLE, site: 'docs.example.org', saved_at: '2026-12-30T01:00:00Z', body_state: 'ok', body_at: '2026-12-30T01:00:10Z', body: ANUBIS_TEXT.split('\n').join('\n\n') },
    { ...base, id: R, url: 'https://news.example.org/a', title: '확인 화면이 뜨는 까닭', site: 'news.example.org', saved_at: '2026-12-29T01:00:00Z', body_state: 'ok', body_at: '2026-12-29T01:00:10Z', body: `"${WALL_TITLE}" 화면을 다룬 지어낸 기사다.\n\n둘째 문단은 지어낸 운영자의 이야기다. 서버가 느려져서 달았다고 한다.` },
  ] };
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (u.pathname === '/functions/v1/note-import') {
      s.imports.push(req.postDataJSON());
      // still: 아직 옛 서버가 안내 쪽을 글로 돌려주는 경우 — 화면이 한 번 더 막는다.
      const blocks = s.still ? ANUBIS_TEXT.split('\n').map(text => ({ t: 'p', text })) : [{ t: 'p', text: '봄 일정을 짜는 지어낸 안내 글의 본문이에요.' }];
      return ok({ ok: true, state: 'ok', reason: null, url: URL_W, title: s.still ? WALL_TITLE : '봄 일정 짜는 법', site: null, author: null, published_at: null, lang: 'ko', blocks, chars: 20, truncated: false });
    }
    if (u.pathname !== '/rest/v1/app_reading_items') return route.fallback();
    const id = (u.searchParams.get('id') || '').replace(/^eq\./, ''), withBody = /(^|,)body(,|$)/.test(u.searchParams.get('select') || '');
    const pick = ({ body, ...r }) => (withBody ? { ...r, body } : r);
    if (method === 'DELETE') { s.deletes++; return route.fulfill({ status: 204 }); }
    if (method === 'PATCH') { const body = req.postDataJSON(); s.patches.push(body); const r = s.rows.find(x => x.id === id); Object.assign(r, body); return ok([pick(r)]); }
    return ok((id ? s.rows.filter(x => x.id === id) : s.rows).map(pick));
  });
  return s;
}

for (const width of [412, 1280]) test(`저장된 확인 안내 쪽은 못 가져온 글로 보이고 다시 가져올 수 있다 (${width})`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const s = await server(page);
  if (width <= 760) { await page.locator('#mobileMenuTab').click(); await clickSheetSub(page, 'reading'); }
  else await page.locator('#appView>.app-nav').getByRole('link', { name: '저장한 글', exact: true }).click();
  const list = page.locator('#readingView [data-rd-list]'), detail = page.locator('#readingView [data-rd-detail]');
  const row = id => list.locator(`.rd-row[data-rd-open="${id}"]`);
  await expect(row(W)).toBeVisible();
  await expect(list).not.toContainText(WALL_TITLE);
  await row(W).click();
  const line = detail.locator('.rd-line'), again = detail.locator('[data-rd-fetch]');
  await expect(line).toContainText('가져오지 못했어요');
  await expect(again).toHaveText('원문 다시 가져오기');
  await expect(detail.locator('a.rd-src')).toHaveAttribute('href', URL_W);
  await expect(detail).not.toContainText('Anubis');
  await expect(detail.locator('.rd-title')).not.toContainText('not a bot');
  expect(s.patches.some(p => 'body' in p)).toBe(false); // 여는 것만으로 저장된 줄을 고치지 않는다
  const shot = async name => { const path = info.outputPath(`bot-wall-${name}-${width}.png`); await page.screenshot({ path }); await info.attach(name, { path, contentType: 'image/png' }); };
  await shot('failed');

  // 다시 받아도 안내 쪽: 저장하지 않고 같은 상태.
  await again.click();
  await expect.poll(() => s.imports.length).toBe(1);
  await expect(line).toContainText('가져오지 못했어요');
  await expect(detail).not.toContainText('Anubis');
  expect(s.patches.filter(p => 'body' in p).map(p => [p.body, p.body_state])).toEqual([[null, 'bot_check']]);

  // 진짜 글이 오면 제목·본문이 바뀐다.
  s.still = false;
  await again.click();
  await expect(detail.locator('[data-rd-prose] p')).toHaveText(['봄 일정을 짜는 지어낸 안내 글의 본문이에요.']);
  await expect(detail.locator('.rd-title')).toHaveText('봄 일정 짜는 법');
  await expect(line).toHaveCount(0);
  await shot('refetched');

  // 이런 화면을 다룬 진짜 글은 그대로.
  if (width <= 760) await detail.locator('[data-rd-back]').click();
  await row(R).click();
  await expect(detail.locator('[data-rd-prose] p')).toHaveCount(2);
  await expect(detail.locator('.rd-line')).toHaveCount(0);
  expect(s.deletes).toBe(0);
  expect(errors).toEqual([]);
});
