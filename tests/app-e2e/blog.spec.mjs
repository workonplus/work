// BLOG ③(docs/design/blog.md 2·9절): 앱 안 [블로그] — 내 프로필 › 블로그 → 켜기 → 게시판 만들기 → 노트 ⋯ [공유…] 창 블로그 칸(V91-NM1 ②) → 글 목록·미리보기(공개 주소) →
// [공개 끄기] → 새로 고침 뒤에도 서버 상태 그대로. 운영자 기능 blog가 없는 이용자에게는 줄·메뉴 칸이 없다. 서버는 page.route 메모리 표로 흉내 낸다
// (표 정책·공개 읽기 처리 코드는 tests/security/blog-*.test.mjs, 서버 길 순서는 tests/blog-store.test.mjs). 값은 모두 합성.
import { test, expect } from '@playwright/test';
import { appOrigin } from './helpers/test-origin.mjs';
import { serveBuiltShell } from './helpers/built-shell.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { openNoteRowMenu } from './helpers/note-row-menu.mjs'; // C11: ⋯ 없는 기기는 줄 우클릭

const origin = appOrigin, SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
// 화면 시계를 자료의 글(2026-12-05) 다음 날로 굳힌다 — 실제 날짜로 열면 2027년부터 '올림' 날짜에 해가 붙어 떨어진다.
const PAGE_NOW = '2026-12-06T01:00:00Z';
test.beforeEach(async ({page}) => { await page.clock.setFixedTime(new Date(PAGE_NOW)); });
const N1 = '81000000-0000-4000-8000-000000000001';
const user = { id: 'bg-user', email: 'bg@example.org' }, workspace = { id: 'bg-ws', name: 'QA', slug: 'qa' };

function blogServer({ features }) {
  const s = { features, blogs: [], boards: [], posts: [], pages: [], seq: 0, mediaCalls: [] };
  const hex = () => (++s.seq).toString(16).padStart(10, '0');
  const uuid = () => `82000000-0000-4000-8000-${String(++s.seq).padStart(12, '0')}`;
  const note = { id: N1, workspace_id: workspace.id, kind: 'note', title: '오늘 쓴 글', raw_text: '본문 한 줄', occurred_at: '2026-12-05T01:00:00Z', created_at: '2026-12-05T01:00:00Z',
    updated_at: '2026-12-05T01:00:00Z', archived_at: null, deleted_at: null, ai_export_allowed: true, attachments: [], metadata: {},
    doc: { v: 'ed1', doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '본문 한 줄' }] }] } } };
  const eq = (u, k) => (u.searchParams.get(k) || '').replace(/^eq\./, '');
  const table = name => ({ app_blogs: s.blogs, app_blog_boards: s.boards, app_blog_posts: s.posts, app_share_pages: s.pages })[name];
  s.install = async page => {
    await serveBuiltShell(page, origin);
    await page.route(SB + '/**', route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname, m = req.method();
      const json = (v, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) });
      if (path === '/auth/v1/token') return json({ access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user });
      if (path === '/auth/v1/user') return json(user);
      if (path === '/rest/v1/app_workspace_members') return json([{ workspace_id: workspace.id, user_id: user.id, role: 'owner' }]);
      if (path === '/rest/v1/app_workspaces') return json([workspace]);
      if (path === '/rest/v1/app_profiles') return json([{ user_id: user.id, display_name: 'QA', notify_prefs: null }]);
      if (path === '/rest/v1/rpc/app_my_features') return json(s.features);
      if (path === '/rest/v1/app_notes') return m === 'GET' ? json([structuredClone(note)]) : json({}, 500);
      if (path === '/rest/v1/app_note_folders' || path === '/rest/v1/app_note_share_pages') return json([]);
      if (path === '/rest/v1/rpc/app_lock_read') return json({ has_pin: false, features: [], relock: '5m', left: 5, blocked_until: null });
      if (path === '/rest/v1/rpc/app_lock_note_folders') return json({ folders: [], covered: [], top_names: [] });
      if (path === '/functions/v1/share-page-media') return json({ ok: true, removed: 0, failed: 0 });
      const name = path.replace('/rest/v1/', ''), rows = table(name);
      if (rows) {
        s[name + 'Calls'] = [...(s[name + 'Calls'] || []), m];
        const body = req.postDataJSON?.() ?? null;
        if (name !== 'app_share_pages') expect(s.features).toContain('blog'); // 서버 정책 흉내: blog 허용 없는 계정은 이 표에 닿지 못한다
        const hit = rows.filter(r => ['id', 'workspace_id', 'note_id', 'blog_id'].every(k => !url.searchParams.has(k) || eq(url, k) === String(r[k]) || url.searchParams.get(k).startsWith('in.')));
        const hitIn = url.searchParams.get('id')?.startsWith('in.(') ? rows.filter(r => url.searchParams.get('id').slice(4, -1).split(',').includes(r.id)) : hit;
        if (m === 'GET') return json(hitIn.map(r => ({ ...r })));
        if (m === 'POST') {
          const row = { id: uuid(), ...body };
          if (name === 'app_blog_boards' || name === 'app_blog_posts') row.public_key = hex();
          if (name === 'app_blog_posts') { row.published_at = '2026-12-05T10:00:00Z'; row.republished_at = null; }
          rows.push(row);
          return json([{ ...row }], 201);
        }
        if (m === 'PATCH') { for (const r of hit) Object.assign(r, body); return json(hit.map(r => ({ ...r }))); }
        if (m === 'DELETE') { for (const r of hit) rows.splice(rows.indexOf(r), 1); return route.fulfill({ status: 204, body: '' }); }
      }
      return json(path.startsWith('/functions/') ? { connected: false, enabled: false, tasks: [], events: [], calendars: [] } : []);
    });
  };
  return s;
}
async function boot(page, server) {
  await server.install(page);
  await openSignedIn(page, origin + '/app/?view=calendar', user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
}
const go = (page, view) => page.evaluate(v => window.KPTURouter.go(v, { source: 'delegated' }), view);
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
async function openNoteMenu(page) {
  await go(page, 'basket');
  await chooseBasketKind(page, 'note');
  await page.locator('[data-note-view="list"]').click();
  await expect(page.locator('#noteRows [data-note-row]')).toHaveCount(1);
  await openNoteRowMenu(page, N1, { root: '#noteRows' });
  await expect(page.locator('#noteDocMenu')).toBeVisible();
  return page.locator('#noteDocMenu');
}

for (const width of [412, 1280]) test(`운영자: 블로그 켜기 → 게시판 → 노트에서 올리기 → 글 목록·주소 → 공개 끄기 → 새로 고침 뒤 그대로 (${width}px)`, async ({ page }) => {
  const server = blogServer({ features: ['blog'] });
  await page.setViewportSize({ width, height: 860 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await boot(page, server);

  // 내 프로필 › 블로그 줄 → 꺼진 화면 → 켜기
  await go(page, 'profile');
  await expect(page.locator('#psRoot .sl-group-title', { hasText: '블로그' })).toBeVisible();
  await page.locator('[data-ps-goto="blog"]').click();
  const view = page.locator('#blogView');
  await expect(view).toBeVisible();
  await expect(view).toContainText('블로그가 꺼져 있어요');
  await view.locator('[data-bg-title]').fill('내 글 모음');
  await view.locator('[data-bg-enable]').click();
  await expect(view.locator('.bg-top .bg-name')).toHaveText('내 글 모음');
  expect(server.blogs).toMatchObject([{ title: '내 글 모음', enabled: true, workspace_id: workspace.id }]);

  // 게시판 만들기(작은 입력창)
  await view.locator('[data-bg-add-board]').click();
  await page.locator('.kptu-ask input, .kptu-ask textarea').first().fill('일기');
  await answerAsk(page, true);
  await expect(view.locator('.bg-row .bg-name')).toHaveText(['일기']);
  expect(server.boards.map(b => b.name)).toEqual(['일기']);

  // V91-NM1 ②: 노트 ⋯ [공유…] → 창의 블로그 칸(스위치 '안 올림' + [게시판 ▾] + [올리기]) → 고른 게시판에 바로 올리기(창은 열린 채)
  await go(page, 'basket');
  const menu = await openNoteMenu(page);
  await expect(menu.locator('[data-note-share]')).toHaveText('공유…');
  await expect(menu.locator('[data-note-blog-make],[data-note-blog-again],[data-note-blog-off]')).toHaveCount(0);
  await menu.locator('[data-note-share]').click();
  const panel = page.locator('#noteShareSheet');
  await expect(panel).toBeVisible();
  const blog = panel.locator('[data-ns-sec="blog"]');
  await expect(blog.locator('.ns-state')).toHaveText('안 올림');
  await expect(blog.locator('[data-ns-act="blog-toggle"]')).toHaveAttribute('aria-checked', 'false');
  await expect(blog.locator('[data-ns-board] option')).toHaveText(['게시판: 일기']);
  await blog.locator('[data-ns-act="blog-up"]').click();
  await expect.poll(() => server.posts.length).toBe(1);
  expect(Object.keys(server.posts[0]).filter(k => !['id', 'public_key', 'published_at', 'republished_at'].includes(k)).sort()).toEqual(['board_id', 'note_id', 'page_id', 'workspace_id']);
  expect(server.posts[0].board_id).toBe(server.boards[0].id);
  expect(server.pages).toMatchObject([{ title: '오늘 쓴 글', status: 'published' }]);
  expect(JSON.stringify(server.pages[0].blocks)).toContain('본문 한 줄');
  expect(JSON.stringify(server.pages[0].blocks)).not.toContain('drive:');

  // 올린 뒤 같은 창: '올라감' · '일기 게시판 · 날짜 올림' · [노트 반영][글 보기][링크 복사](SHR2: 옛 '지금 노트 반영', 같은 폭)
  await expect(blog.locator('.ns-state')).toHaveText('올라감');
  await expect(blog.locator('[data-ns-act="blog-toggle"]')).toHaveAttribute('aria-checked', 'true');
  await expect(blog.locator('[data-ns-blog-where]')).toContainText('일기 게시판 · 12.05 올림');
  await expect(blog.locator('button.ns-btn')).toHaveText(['노트 반영', '글 보기', '링크 복사']);
  await blog.locator('[data-ns-act="blog-again"]').click();
  await expect.poll(() => server.posts[0].republished_at).toBeTruthy();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  // 메뉴 [공유…] 오른쪽 작은 글자 = 켜진 것
  await openNoteRowMenu(page, N1, { root: '#noteRows' });
  await expect(page.locator('#noteDocMenu [data-note-share] .note-share-on')).toHaveText('블로그');
  await page.keyboard.press('Escape');

  // 블로그 화면: 게시판 목록(글 1) → 글 목록 → 글 미리보기(공개 주소)
  await go(page, 'blog');
  await expect(view.locator('.bg-row').first()).toContainText('일기');
  await expect(view.locator('.bg-row .bg-m').first()).toHaveText('1');
  await view.locator('[data-bg-board]').first().click();
  await expect(view.locator('.bg-h')).toHaveText('일기');
  await expect(view.locator('[data-bg-post]')).toContainText('오늘 쓴 글');
  await view.locator('[data-bg-post]').click();
  await expect(view.locator('.bg-link')).toHaveText(`https://blog.bokdoong.com/post/${server.posts[0].public_key}`);
  expect(await noOverflow(page)).toBe(true);

  // 새로 고침 뒤에도 그대로(서버 저장)
  await page.reload();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  await go(page, 'blog');
  await expect(page.locator('#blogView .bg-row .bg-m').first()).toHaveText('1');

  // 공개 끄기 → 짝 줄·페이지 삭제, 게시판은 남음
  await page.locator('#blogView [data-bg-board]').first().click();
  await page.locator('#blogView [data-bg-post]').click();
  await page.locator('#blogView [data-bg-off]').click();
  await answerAsk(page, true);
  await expect.poll(() => server.posts.length).toBe(0);
  await expect.poll(() => server.pages.length).toBe(0);
  expect(server.boards).toHaveLength(1);
  await expect(page.locator('#blogView .bg-row .bg-m').first()).toHaveText('0');
  expect(await noOverflow(page)).toBe(true);
  expect(errors).toEqual([]);
});

// V91-NM1 ②: 창의 블로그 스위치를 끄면 블로그에서 내린다(짝 줄·페이지 삭제, 노트는 그대로). 블로그가 꺼져 있으면 [올리기]는 고르기 창(블로그 이름·게시판)을 거친다.
for (const width of [412, 1280]) test(`운영자: [공유…] 창 블로그 스위치 끄기 = 내리기, 꺼진 블로그는 [올리기]가 고르기 창 (${width}px)`, async ({ page }) => {
  const server = blogServer({ features: ['blog'] });
  server.blogs.push({ id: 'b1', workspace_id: workspace.id, title: '내 글 모음', intro: '', enabled: false, indexable: false });
  server.boards.push({ id: 'bd1', workspace_id: workspace.id, name: '일기', sort: 0, public_key: 'a'.repeat(10) });
  await page.setViewportSize({ width, height: 860 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await boot(page, server);
  const menu = await openNoteMenu(page);
  await menu.locator('[data-note-share]').click();
  const blog = page.locator('#noteShareSheet [data-ns-sec="blog"]');
  // 꺼진 블로그: 게시판 고르기 칸 없이 [올리기] → 창을 닫고 고르기 창.
  await expect(blog.locator('[data-ns-board]')).toHaveCount(0);
  await blog.locator('[data-ns-act="blog-pick"]').first().click();
  const modal = page.locator('#blogPublishModal');
  await expect(modal).toBeVisible();
  await expect(page.locator('#noteShareSheet')).toBeHidden();
  await modal.locator('[data-sfm-ok]').click();
  await expect.poll(() => server.posts.length).toBe(1);
  expect(server.blogs[0].enabled).toBe(true);
  // 다시 연 창: 스위치 켜짐 → 끄기 = 내리기.
  await openNoteRowMenu(page, N1, { root: '#noteRows' });
  await page.locator('#noteDocMenu [data-note-share]').click();
  await expect(blog.locator('[data-ns-act="blog-toggle"]')).toHaveAttribute('aria-checked', 'true');
  await blog.locator('[data-ns-act="blog-toggle"]').click();
  await expect.poll(() => server.posts.length).toBe(0);
  await expect.poll(() => server.pages.length).toBe(0);
  await expect(blog.locator('[data-ns-act="blog-toggle"]')).toHaveAttribute('aria-checked', 'false');
  await expect(blog.locator('.ns-state')).toHaveText('안 올림');
  expect(errors).toEqual([]);
});

test('이용자(blog 기능 없음): 내 프로필에 블로그 줄이 없고 노트 [공유…] 창에 블로그 칸이 없으며 블로그 표를 읽지 않는다', async ({ page }) => {
  const server = blogServer({ features: [] });
  await page.setViewportSize({ width: 412, height: 860 });
  await boot(page, server);
  await go(page, 'profile');
  await expect(page.locator('#psRoot')).toBeVisible();
  await expect(page.locator('[data-ps-goto="blog"]')).toHaveCount(0);
  const menu = await openNoteMenu(page);
  await expect(menu.locator('[data-note-blog-make],[data-note-blog-again],[data-note-blog-off]')).toHaveCount(0);
  await menu.locator('[data-note-share]').click();
  await expect(page.locator('#noteShareSheet [data-ns-sec="send"]')).toBeVisible();
  await expect(page.locator('#noteShareSheet [data-ns-sec="blog"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await go(page, 'blog');
  await expect(page.locator('#blogView')).toContainText('쓸 수 없는 기능');
  expect(server.app_blogsCalls || []).toEqual([]);
  expect(server.app_blog_postsCalls || []).toEqual([]);
});

// V91-NM3 [공유…] 창 모양 지킴: ① 스위치 = 알약 바탕(--ds-switch-* 크기) 안에 손잡이 칸이 들어가고, 공용 단추 규칙의 '누르는 면'(::after 44px)이 손잡이를 키우지 않는다.
// ② 주 동작 단추([노트 반영])의 글자가 바탕과 구분되고(밝은·어두운 모드 둘 다) 옆 단추와 같은 높이.
// ③ SHR2(요청 #3960): 블로그 칸 세 단추 같은 폭, 글자가 잘리지 않음.
for (const [width, scheme] of [[1280, 'light'], [412, 'light'], [1280, 'dark'], [412, 'dark']]) test(`[공유…] 창 모양: 스위치 크기·주 단추 글자색·높이 (${width}px ${scheme})`, async ({ page }) => {
  const server = blogServer({ features: ['blog'] });
  server.blogs.push({ id: 'b1', workspace_id: workspace.id, title: '내 글 모음', intro: '', enabled: true, indexable: false });
  server.boards.push({ id: 'bd1', workspace_id: workspace.id, name: '일기', sort: 0, public_key: 'a'.repeat(10) });
  await page.emulateMedia({ colorScheme: scheme });
  await page.setViewportSize({ width, height: 860 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await boot(page, server);
  const menu = await openNoteMenu(page);
  await menu.locator('[data-note-share]').click();
  const panel = page.locator('#noteShareSheet');
  await expect(panel).toBeVisible();
  // 링크·블로그 둘 다 켠다(스위치 켜짐 모양 + 올라감 칸의 주 단추).
  const blog = panel.locator('[data-ns-sec="blog"]');
  await blog.locator('[data-ns-act="blog-up"]').click();
  await expect(blog.locator('.ns-state')).toHaveText('올라감');
  await panel.locator('[data-ns-sec="link"] [data-ns-act="link-make"]').click();
  await expect(panel.locator('[data-ns-sec="link"] .ns-state')).toHaveText('열림');
  const m = await panel.evaluate(root => {
    const px = v => parseFloat(v), rgb = c => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => { const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
    const tok = n => px(getComputedStyle(document.documentElement).getPropertyValue(n));
    const sws = [...root.querySelectorAll('.ns-switch')].map(sw => {
      const r = sw.getBoundingClientRect(), k = sw.querySelector('.ns-knob').getBoundingClientRect(), a = getComputedStyle(sw, '::after'), b = getComputedStyle(sw, '::before');
      return { checked: sw.getAttribute('aria-checked'), w: r.width, h: r.height, kw: k.width, kh: k.height, inside: k.left >= r.left - .5 && k.right <= r.right + .5 && k.top >= r.top - .5 && k.bottom <= r.bottom + .5,
        beforeW: px(b.width), beforeH: px(b.height), afterW: px(a.width), afterH: px(a.height), track: getComputedStyle(sw, '::before').backgroundColor, knob: getComputedStyle(sw.querySelector('.ns-knob')).backgroundColor };
    });
    const prim = root.querySelector('[data-ns-act="blog-again"]'), sec = root.querySelector('[data-ns-act="blog-view"]'), ps = getComputedStyle(prim);
    return { sws, tw: tok('--ds-switch-width'), th: tok('--ds-switch-height'), tk: tok('--ds-switch-knob'), primCls: prim.className, primColor: rgb(ps.color), primBg: rgb(ps.backgroundColor),
      contrast: ratio(rgb(ps.color), rgb(ps.backgroundColor)), primH: prim.getBoundingClientRect().height, secH: sec.getBoundingClientRect().height,
      blogW: [...root.querySelectorAll('[data-ns-sec="blog"] .ns-row .ns-btn')].map(b => ({ w: Math.round(b.getBoundingClientRect().width), cut: b.scrollWidth > b.clientWidth + 1 })) };
  });
  expect(m.sws).toHaveLength(2);
  for (const s of m.sws) {
    expect(s.checked).toBe('true');
    // 상자 = 바탕 = 토큰 크기, 손잡이는 토큰 크기로 상자 안(44px로 커지지 않음).
    expect([s.w, s.h]).toEqual([m.tw, m.th]);
    expect([s.beforeW, s.beforeH]).toEqual([m.tw, m.th]);
    expect([s.kw, s.kh]).toEqual([m.tk, m.tk]);
    expect(s.inside).toBe(true);
    // 누르는 면(공용 ::after)은 손잡이를 키우지 않고 44px 이상으로 남는다.
    expect(Math.min(s.afterW, s.afterH)).toBeGreaterThanOrEqual(44);
    expect(s.track).not.toBe(s.knob);
  }
  // 주 동작 단추: 글자와 바탕이 구분(대비 4.5 이상), 옆 단추와 같은 높이.
  expect(m.primCls).toContain('primary');
  expect(m.contrast).toBeGreaterThanOrEqual(4.5);
  expect(m.primH).toBe(m.secH);
  expect(m.blogW).toHaveLength(3);
  expect(Math.max(...m.blogW.map(b => b.w)) - Math.min(...m.blogW.map(b => b.w))).toBeLessThanOrEqual(1);
  expect(m.blogW.filter(b => b.cut)).toEqual([]);
  expect(errors).toEqual([]);
});
