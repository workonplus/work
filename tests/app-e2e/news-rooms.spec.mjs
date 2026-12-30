// 정한 텔레그램 방 기본 모으기(이슈 5430, 설계 docs/design/news-rooms.md): 뉴스방 글이 [읽을 거리]의 사회운동 글 틀에서 보인다.
// 줄 이름은 같은 단체가 카탈로그에 있으면 그 이름, 없으면 방 이름. 본문은 내 수집함 사본에서 읽고 글자로만 그린다. AI 요약·시사점 단추 없음.
// 서버는 흉내 낸다. 글·방·단체는 모두 가상.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { clickView } from './helpers/shell-navigation.mjs';
import { pickMedia } from './helpers/media-picker.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const ID = n => `c000000${n}-0000-4000-8000-000000000001`;
const row = (n, source_key, title, at, extra = {}) => ({ id: ID(n), source_key, kind: 'statement', lang: 'ko', title, title_ko: null, author: null, url: `https://t.me/c/11111/${n}`, published_at: at, fetched_at: at, summary_ko: null, key_sentences: [], has_body: false, ...extra });
const POSTS = [
  row(1, 'tg-11111', '가상 소식방에 올린 글', '2026-10-06T00:50:00Z'),
  row(2, 'tg-22222', '가상 연대방에 올린 글', '2026-10-06T00:40:00Z'),
  row(3, 'hq', '가상 홈페이지 성명', '2026-10-06T00:30:00Z', { url: 'https://union.example.org/s/3' }),
];
const BODY = '첫 문단 가상 본문\n\n<img src=x onerror="window.__x=1"><b>굵게 아님</b>\n자세히 https://union.example.org/s/9 보기\njavascript:alert(1)';

async function open(page, size) {
  await page.setViewportSize(size);
  const seen = { archive: [], ai: 0, errors: [], keys: [] };
  page.on('pageerror', e => seen.errors.push(e.message));
  await openHome(page, { beforeLoad: async () => {
    await page.route(SB + '/**', async route => {
      const req = route.request(), u = new URL(req.url()), p = u.pathname, q = u.searchParams;
      const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
      if (p === '/functions/v1/outside-feed') return ok({ ok: true, sources: [{ key: 'hq', name: '가상노조', group: 'labor', lang: 'ko' }] });
      if (p === '/functions/v1/news-feed') return ok({ ok: true, sources: [], limits: {} });
      if (p === '/functions/v1/ai-assist' && req.postDataJSON()?.kind === 'now_detail') { seen.ai++; return ok({ ok: true }); }
      if (p === '/rest/v1/app_feed_rooms') return ok([{ room_key: '11111', room_label: '가상 소식방', news_source: 'hq' }, { room_key: '22222', room_label: '가상 연대방', news_source: null }]);
      if (p === '/rest/v1/app_tg_archive_messages') { seen.archive.push(decodeURIComponent(u.search)); return ok([{ body: BODY }]); }
      if (p === '/rest/v1/app_outside_sources') return ok([{ source_key: 'hq', enabled: true, last_ok_at: '2026-10-05T09:07:00Z', last_error: null }]);
      if (p === '/rest/v1/app_outside_seen') return ok([{ seen_at: '2026-10-05T00:00:00Z' }]);
      if (p === '/rest/v1/app_outside_articles') {
        const id = /^eq\.(.*)$/.exec(q.get('id') || '')?.[1], keys = /^in\.\((.*)\)$/.exec(q.get('source_key') || '')?.[1]?.split(',');
        if (keys) seen.keys.push(keys);
        if (q.get('source_key') === 'like.tg-*') return ok(POSTS.filter(r => r.id === id && r.source_key.startsWith('tg-')).map(r => ({ tg_room_key: r.source_key.slice(3), tg_message_id: Number(r.id[7]) })));
        return ok(POSTS.filter(r => (!id || r.id === id) && (!keys || keys.includes(r.source_key))));
      }
      if (p.startsWith('/rest/v1/app_outside_') || p.startsWith('/rest/v1/app_news_') || p.startsWith('/rest/v1/app_now_') || p === '/rest/v1/app_feed_body_edits') return req.method() === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
      return route.fallback();
    });
  } });
  await clickView(page, 'outside');
  return seen;
}

for (const [label, size] of [['PC 1280', { width: 1280, height: 860 }], ['폰 412', { width: 412, height: 860 }]]) {
  test(`${label}: 방 글이 목록에 단체·방 이름으로 보이고, 열면 본문이 글자로만 나오며 요약 단추가 없다`, async ({ page }) => {
    const seen = await open(page, size);
    const line = t => page.locator('.nw-row').filter({ hasText: t });
    await expect(line('가상 소식방에 올린 글').locator('.nw-src')).toHaveText('가상노조');
    await expect(line('가상 연대방에 올린 글').locator('.nw-src')).toHaveText('가상 연대방');
    await line('가상 연대방에 올린 글').locator('[data-now-open]').click();
    const prose = page.locator('[data-nd-prose]');
    await expect(prose).toContainText('첫 문단 가상 본문');
    await expect(prose).toContainText('<b>굵게 아님</b>');
    await expect(prose.locator('img, b, script')).toHaveCount(0);
    await expect(prose.locator('a')).toHaveCount(1);
    await expect(prose.locator('a')).toHaveAttribute('href', 'https://union.example.org/s/9');
    await expect(page.locator('[data-nd-part]')).toHaveCount(0);
    expect(await page.evaluate(() => window.__x)).toBeUndefined();
    expect(seen.archive.at(-1)).toContain('room_key=eq.22222&message_id=eq.2');
    expect(seen.ai).toBe(0);
    expect(seen.errors).toEqual([]);
  });
}
test('PC 1280: 매체 창에서 단체를 고르면 그 단체 방 글도 함께, 카탈로그에 없는 방은 방 이름으로 고른다', async ({ page }) => {
  const seen = await open(page, { width: 1280, height: 860 });
  await expect(page.locator('[data-now-open]').first()).toBeVisible();
  const media = async (group, id) => { await page.locator('[data-nw-media]').click(); await pickMedia(page, group, id); };
  await media('g:labor', 's:hq');
  await expect.poll(() => seen.keys.at(-1)).toEqual(['hq', 'tg-11111']);
  await media('g:movement', 's:tg-22222');
  await expect(page.locator('[data-nw-media]')).toContainText('가상 연대방');
  await expect.poll(() => seen.keys.at(-1)).toEqual(['tg-22222']);
  expect(seen.errors).toEqual([]);
});
