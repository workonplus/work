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
  const s = { still: true, imports: [], patches: [], saved: [], deletes: 0, rows: [
    { ...base, id: W, url: URL_W, title: WALL_TITLE, site: 'docs.example.org', saved_at: '2026-12-30T01:00:00Z', body_state: 'ok', body_at: '2026-12-30T01:00:10Z', body: ANUBIS_TEXT.split('\n').join('\n\n') },
    { ...base, id: R, url: 'https://news.example.org/a', title: '확인 화면이 뜨는 까닭', site: 'news.example.org', saved_at: '2026-12-29T01:00:00Z', body_state: 'ok', body_at: '2026-12-29T01:00:10Z', body: `"${WALL_TITLE}" 화면을 다룬 지어낸 기사다.\n\n둘째 문단은 지어낸 운영자의 이야기다. 서버가 느려져서 달았다고 한다.` },
  ] };
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (u.pathname === '/functions/v1/note-import') {
      s.imports.push(req.postDataJSON());
      if (s.answer) return ok({ ok: true, reason: null, url: URL_W, title: null, site: null, author: null, published_at: null, lang: 'ko', chars: 1, truncated: false, blocks: [], ...s.answer });
      // still: 아직 옛 서버가 안내 쪽을 글로 돌려주는 경우 — 화면이 한 번 더 막는다.
      const blocks = s.still ? ANUBIS_TEXT.split('\n').map(text => ({ t: 'p', text })) : [{ t: 'p', text: '봄 일정을 짜는 지어낸 안내 글의 본문이에요.' }];
      return ok({ ok: true, state: 'ok', reason: null, url: URL_W, title: s.still ? WALL_TITLE : '봄 일정 짜는 법', site: null, author: null, published_at: null, lang: 'ko', blocks, chars: 20, truncated: false });
    }
    if (u.pathname !== '/rest/v1/app_reading_items') return route.fallback();
    const id = (u.searchParams.get('id') || '').replace(/^eq\./, ''), withBody = /(^|,)body(,|$)/.test(u.searchParams.get('select') || '');
    const pick = ({ body, ...r }) => (withBody ? { ...r, body } : r);
    if (method === 'DELETE') { s.deletes++; return route.fulfill({ status: 204 }); }
    if (method === 'PATCH') { const body = req.postDataJSON(); s.patches.push(body); const r = s.rows.find(x => x.id === id);
      // 서버 주소 조건 흉내. PostgREST 14.1 이하처럼, or 조건의 칸이 select에 없으면 400.
      const sel = (u.searchParams.get('select') || '').split(','), or = u.searchParams.get('or') || '';
      if ([...or.matchAll(/([a-z_]+)\.(?:is|eq|neq|not|lt|gt|in)\./g)].some(m => !sel.includes(m[1]))) return ok({ code: '42703', message: 'column does not exist' }, 400);
      if (or) throw new Error('이 흉내는 or 조건을 모른다: ' + or);
      s.race?.(r); // 읽고 쓰는 사이 다른 기기가 고친 것
      for (const [k, v] of u.searchParams) if (!['select', 'id', 'workspace_id'].includes(k)) {
        if (!sel.includes(k)) throw new Error('돌려받지 않는 칸으로 거름: ' + k);
        if (v === 'is.null' ? r[k] !== null : String(r[k]) !== v.replace(/^eq\./, '')) return ok([]);
      }
      s.saved.push(body); Object.assign(r, body); return ok([pick(r)]); }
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

  // 저장된 글자는 볼 수 있다(판정이 틀렸어도 글을 잃지 않게).
  await detail.locator('[data-rd-saved]').click();
  await expect(detail.locator('[data-rd-prose]')).toContainText('Anubis uses a Proof-of-Work');
  await expect(detail.locator('[data-rd-saved]')).toHaveText('저장된 글 접기');
  await shot('opened');
  await detail.locator('[data-rd-saved]').click();
  await expect(detail.locator('[data-rd-prose] p')).toHaveCount(0);
  await expect(detail.locator('[data-rd-saved]')).toHaveText('저장된 글 보기');
  // [수정] 제목 칸에 안내 제목이 들어가지 않는다.
  await detail.locator('[data-rd-head-more]').click();
  await page.locator('#rdRowMenu [data-rd-act="edit"]').click();
  await expect(detail.locator('input[name="title"]')).toHaveValue('');
  await detail.locator('[data-rd-edit-cancel]').click();

  // 다시 받아도 안내 쪽: 저장된 줄은 그대로, 같은 상태.
  await again.click();
  await expect.poll(() => s.imports.length).toBe(1);
  await expect(line).toContainText('가져오지 못했어요');
  await expect(detail).not.toContainText('Anubis');
  await expect(again).toBeVisible();
  expect(s.saved.some(p => 'body' in p)).toBe(false);
  expect(s.rows[0].body).toContain('Anubis');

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

// 본문 지킴: 저장된 본문이 있는 글은 다시 가져오기가 어떻게 실패해도 본문이 지워지거나 바뀌지 않는다(예전에는 body: null이 저장됐다).
test('본문 지킴(화면): 다시 가져오기가 실패하면 저장된 본문은 그대로 남는다', async ({ page }) => {
  await openHome(page);
  const s = await server(page);
  const real = '이번 교육은 자바스크립트를 사용해 실습한다.', cut = '유료 글의 공개된 앞부분이에요.';
  Object.assign(s.rows[0], { title: '교육 안내', body: real });                       // 붙여 넣은 짧은 글 — 가려지지 않는다
  Object.assign(s.rows[1], { title: '유료 글', body: cut, body_state: 'paywall' });   // 다시 가져오기가 있는 글
  await page.locator('#appView>.app-nav').getByRole('link', { name: '저장한 글', exact: true }).click();
  const detail = page.locator('#readingView [data-rd-detail]');
  await page.locator(`#readingView .rd-row[data-rd-open="${W}"]`).click();
  await expect(detail.locator('[data-rd-prose] p')).toHaveText([real]);
  await expect(detail.locator('.rd-line')).toHaveCount(0);
  // 화면이 실제로 쓰는 저장 길을 실패 답마다 부른다.
  const fail = await page.evaluate(async ids => {
    const { fetchBody } = await import('/app/reading-data.js'), out = [];
    for (const id of ids) out.push((await fetchBody({ id, url: 'https://docs.example.org/x', title: 't', site: 's' })).state);
    return out;
  }, [W, R]);
  expect(fail).toEqual(['kept', 'kept']);
  expect(s.rows.map(r => r.body)).toEqual([real, cut]);
  expect(s.saved.some(p => 'body' in p)).toBe(false);
  await page.locator(`#readingView .rd-row[data-rd-open="${R}"]`).click();
  await detail.locator('[data-rd-fetch]').click();
  await expect.poll(() => s.imports.length).toBe(3);
  await expect(detail.locator('.rd-line')).toContainText('가져오지 못했어요');
  await expect(detail.locator('[data-rd-prose] p')).toHaveText([cut]);
  expect(s.rows[1].body).toBe(cut);
});

test('본문 지킴(앞부분): 새로 온 앞부분은 저장된 것이 없거나 더 길 때만 저장하고, 쓰는 사이 붙여 넣은 본문은 덮지 않는다', async ({ page }) => {
  await openHome(page);
  const s = await server(page), row = s.rows[1];
  const three = ['첫 문단은 배경이에요.', '둘째 문단은 까닭이에요.', '셋째 문단은 정리예요.'].join('\n\n');
  const run = async (was, answer, race = null) => {
    Object.assign(row, { body_at: '2026-12-29T01:00:10Z', title: '유료 글' }, was); s.answer = answer; s.race = race; s.saved.length = 0;
    return page.evaluate(async id => { const { fetchBody } = await import('/app/reading-data.js'); return (await fetchBody({ id, url: 'https://news.example.org/a', title: 't', site: 's' })).state; }, R);
  };
  const lead = (text, reason = 'lead_only') => ({ state: 'lead', reason, blocks: [{ t: 'p', text }] });
  // 아직 안 가져온 글: 앞부분이 저장된다(옛 서버 판의 400에 걸리지 않음).
  expect(await run({ body: null, body_state: 'pending', body_at: null }, lead('소개 한 줄이에요.', 'paywall'))).toBe('ok');
  expect([row.body, row.body_state]).toEqual(['소개 한 줄이에요.', 'paywall']);
  // 더 짧은 앞부분은 덮지 않는다.
  for (const body_state of ['paywall', 'lead', 'ok']) {
    expect(await run({ body: three, body_state }, lead('소개 한 줄이에요.'))).toBe('kept');
    expect([row.body, row.body_state, s.saved.length]).toEqual([three, body_state, 0]);
  }
  // 더 긴 앞부분은 바꾼다.
  expect(await run({ body: '소개 한 줄이에요.', body_state: 'lead' }, lead(three, 'paywall'))).toBe('ok');
  expect(row.body).toBe(three);
  // 읽고 쓰는 사이 다른 기기에서 전문을 붙여 넣음 → 다시 견주고 그대로 둔다.
  let once = true;
  const paste = r => { if (once) { once = false; Object.assign(r, { body: '붙여 넣은 전문이에요.', body_state: 'ok', body_at: '2026-12-31T00:00:00Z' }); } };
  expect(await run({ body: null, body_state: 'failed' }, { state: 'failed', reason: 'bot_check' }, paste)).toBe('kept');
  expect([row.body, row.body_state, s.saved.length]).toEqual(['붙여 넣은 전문이에요.', 'ok', 0]);
});
