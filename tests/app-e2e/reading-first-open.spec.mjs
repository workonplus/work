import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {openSignedIn} from './helpers/session-login.mjs';
// 저장한 글 첫 열기: 목록은 이어진 기사의 제목 맞춤을 받은 뒤 한 번에 그린다(제목이 나중에 바뀌지 않게). 그 답은 80개씩 나눠 묻는데,
// 전에는 한 묶음의 답이 와야 다음 묶음을 물어 글 500개면 앞뒤로 7번을 더 기다린 뒤에야 첫 줄이 보였다. 이제 함께 묻는다.
// 판정은 시계가 아니라 차례다: 답을 하나도 주지 않은 채 묶음이 모두 물려야 한다. 네트워크 없음, 글은 지어낸 것.
const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ROWS = Array.from({length: 500}, (_, i) => ({id: id('a', i), url: `https://example.com/${i}`, title: `Title ${i}`, site: 'example.com', saved_at: '2026-11-22T01:00:00Z', read_at: null, body_state: 'ok',
  body_at: '2026-11-22T01:00:00Z', business_area_id: null, updated_at: '2026-11-22T01:00:00Z', origin: 'news', news_article_id: id('b', i), outside_article_id: null, folder_id: null, note_id: null, note: null}));
for (const [width, touch] of [[412, true], [1280, false]]) test.describe(`폭 ${width}`, () => {
  test.use({viewport: {width, height: 900}, hasTouch: touch});
  test('이어진 기사 제목은 나란히 묻고, 첫 줄은 맞춘 제목으로 한 번에 그린다', async ({page}) => {
    const user = {id: 'u1', email: 'reading@example.org'}, asked = [];
    let open; const gate = new Promise(done => { open = done; });
    await page.route('https://xmlkxfjeagycwttklxjw.supabase.co/**', async route => {
      const u = new URL(route.request().url()), p = u.pathname;
      let data = [];
      if (p === '/auth/v1/token') data = {access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user};
      else if (p === '/auth/v1/user') data = user;
      else if (p.endsWith('/app_my_features')) data = ['outside', 'full_app'];
      else if (p.endsWith('/app_workspace_members')) data = [{workspace_id: 'w', user_id: user.id, role: 'owner'}];
      else if (p.endsWith('/app_workspaces')) data = [{id: 'w', name: 'QA', slug: 'qa'}];
      else if (p.endsWith('/app_profiles')) data = [{user_id: user.id, display_name: '가짜 이름', view_prefs: {}}];
      else if (p.endsWith('/app_reading_items') && route.request().method() === 'GET') { const one = u.searchParams.get('id')?.replace(/^eq\./, ''); data = one ? ROWS.filter(r => r.id === one).map(r => ({...r, body: '본문'})) : ROWS; }
      else if (p.endsWith('/app_news_articles') && /title_ko/.test(u.searchParams.get('select') || '')) {
        const ids = u.searchParams.get('id').replace(/^in\.\(|\)$/g, '').split(',');
        asked.push(ids.length); await gate;
        data = ids.map(x => ({id: x, title: `Title ${+x.slice(-12)}`, title_ko: `맞춘 제목 ${+x.slice(-12)}`, lang: 'en', manual_at: null}));
      } else if (p.startsWith('/functions/')) data = {ok: false, connected: false, enabled: false, tasks: [], events: [], calendars: []};
      return route.fulfill({json: data});
    });
    await openSignedIn(page, `${appOrigin}/app/?view=reading`, user.email);
    await expect.poll(() => asked.reduce((n, x) => n + x, 0)).toBeGreaterThanOrEqual(ROWS.length);
    expect(Math.max(...asked)).toBeLessThanOrEqual(80);
    open();
    const list = page.locator('#readingView [data-rd-list]');
    await expect(list.getByText('맞춘 제목 0', {exact: true})).toBeVisible();
    await expect(list.getByText('Title 0', {exact: true})).toHaveCount(0);
  });
});
