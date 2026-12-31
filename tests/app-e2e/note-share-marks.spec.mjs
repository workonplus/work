// 요청 5543번(docs/design/note-publish.md 6절): 노트 [공유…] 창의 '함께 넣기'(형광펜·댓글).
// - 보내기(글만·PDF·HTML): 그때 고르는 값. 고른 것만 파일·글에 들어간다. 노트에 하나도 없는 쪽은 흐림(줄은 그 자리).
// - 링크: 켬 값은 서버(짝 표)에 저장한다. 켜기 전·끈 뒤 받는 화면은 글만, 켜면 앱 노트처럼 여덟 색 형광펜 + 그 글 바로 아래 색 막대 댓글(전체 글),
//   글 자리가 없는 댓글은 맨 아래. 어두운 화면에서도 읽힌다. 칸이 아직 없는 서버(적용 전)에서는 칸이 흐리고 링크는 지금처럼 된다.
// REST 표와 share-page-read는 page.route로 흉내 낸다(서버가 무엇을 내보내는지의 실제 처리 코드 검사는 tests/security/share-page-read-marks.test.mjs). 값은 모두 합성.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { testOrigin } from './helpers/test-origin.mjs';
import { openNoteRowMenu } from './helpers/note-row-menu.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const ORIGIN = testOrigin;
const TOKEN = 'd'.repeat(64);
const SHOTS = process.env.SHARE_MARKS_SHOTS || '';
const N1 = '71000000-0000-4000-8000-000000000001', N2 = '71000000-0000-4000-8000-000000000002';
const PG1 = '61000000-0000-4000-8000-000000000001';
const H = n => `72000000-0000-4000-8000-00000000000${n}`, M = n => `73000000-0000-4000-8000-00000000000${n}`;
const LONG = '가상 댓글 첫째 줄은 꽤 길게 이어져서 앱에서는 한 줄로 줄어드는 글이다\n가상 댓글 둘째 줄\n가상 댓글 셋째 줄 끝';
const para = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const DOC = { v: 'ed1', doc: { type: 'doc', content: [para('첫 문단은 가상 회의의 배경을 적은 글이다.'), para('둘째 문단에는 가상 결정 사항이 들어 있다.'), para('셋째 문단은 가상 후속 일정이다.')] } };

function fakeServer({ oldDb = false } = {}) {
  const s = { pairs: [], pages: [], links: [], patches: [], oldDb };
  const at = '2026-10-05T01:00:00Z';
  const row = (id, title, extra = {}) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title, occurred_at: at, created_at: at, updated_at: at, archived_at: null, deleted_at: null, ai_export_allowed: true, attachments: [], metadata: {}, ...extra });
  s.notes = [row(N1, '가상 회의 노트', { doc: DOC, raw_text: DOC.doc.content.map(p => p.content[0].text).join('\n') }), row(N2, '표시 없는 가상 노트', { raw_text: '표시가 하나도 없는 가상 글' })];
  const hl = (n, quote, prefix, suffix, color, when) => ({ id: H(n), workspace_id: 'w', source_type: 'note', source_id: N1, quote, quote_prefix: prefix, quote_suffix: suffix, memo: null, mark_kind: 'highlight', mark_color: color, source_part: null,
    source_title: '가상 회의 노트', source_media: '노트', source_date: at, source_url: null, created_at: when, updated_at: when });
  s.highlights = [hl(1, '가상 결정 사항', '둘째 문단에는 ', '이 들어 있다.', 'green', '2026-10-20T01:00:00Z'), hl(2, '가상 후속 일정', '셋째 문단은 ', '이다.', 'deep_pink', '2026-10-21T01:00:00Z')];
  const memo = (n, body, quote, when) => ({ id: M(n), workspace_id: 'w', target_type: 'note', target_id: N1, target_title: '가상 회의 노트', body, quote, kind: null, created_at: when, updated_at: when });
  s.memos = [memo(1, LONG, '가상 결정 사항', '2026-10-22T01:00:00Z'), memo(2, '글 전체에 단 가상 댓글', null, '2026-10-23T01:00:00Z')];
  const json = (route, v, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) });
  const eqv = (u, k) => (u.searchParams.get(k) || '').replace(/^eq\./, '');
  s.install = async page => {
    await page.route(u => u.origin === SB && ['/rest/v1/app_note_share_pages', '/rest/v1/app_share_pages', '/rest/v1/app_share_page_links'].includes(u.pathname), async route => {
      const req = route.request(), u = new URL(req.url()), m = req.method(), table = u.pathname.split('/').pop(), body = req.postDataJSON?.() ?? null, sel = u.searchParams.get('select') || '';
      if (table === 'app_note_share_pages') {
        if (m === 'GET' && /share_/.test(sel)) {
          // 칸이 아직 없는 서버: PostgREST가 모르는 칸을 400으로 답한다.
          if (s.oldDb) return json(route, { code: '42703', message: 'column app_note_share_pages.share_highlights does not exist' }, 400);
          expect(sel).toBe('page_id,share_highlights,share_comments');
          return json(route, s.pairs.map(p => ({ page_id: p.page_id, share_highlights: p.share_highlights, share_comments: p.share_comments })));
        }
        if (m === 'GET') return json(route, s.pairs.map(p => ({ page_id: p.page_id, note_id: p.note_id })));
        if (m === 'POST') { s.pairs.push({ page_id: body.page_id, note_id: body.note_id, share_highlights: false, share_comments: false }); return route.fulfill({ status: 201, body: '' }); }
        if (m === 'PATCH') {
          // 주인 정책·칸 권한 흉내: 내 작업공간의 그 짝만, 고칠 수 있는 칸은 켬 칸 둘뿐.
          s.patches.push({ q: u.search, body });
          const keys = Object.keys(body || {});
          if (s.oldDb || eqv(u, 'workspace_id') !== 'w' || !keys.length || keys.some(k => !['share_highlights', 'share_comments'].includes(k) || typeof body[k] !== 'boolean')) return json(route, { code: '42501' }, 403);
          const p = s.pairs.find(x => x.page_id === eqv(u, 'page_id') && x.note_id === eqv(u, 'note_id'));
          if (!p) return json(route, []);
          Object.assign(p, body);
          return json(route, [{ page_id: p.page_id, share_highlights: p.share_highlights, share_comments: p.share_comments }]);
        }
      }
      if (table === 'app_share_pages') {
        if (m === 'GET') return json(route, s.pages.map(p => ({ updated_at: at, project_id: null, ...p })));
        if (m === 'POST') { const p = { id: PG1, title: body.title, status: body.status, blocks: [] }; s.pages.push(p); return json(route, [{ id: p.id, status: p.status }], 201); }
        if (m === 'PATCH') { const p = s.pages.find(x => x.id === eqv(u, 'id')); Object.assign(p, { ...(body.status ? { status: body.status } : {}), ...(body.blocks ? { blocks: body.blocks } : {}) }); return json(route, [{ id: p.id, status: p.status }]); }
      }
      if (table === 'app_share_page_links') {
        if (m === 'GET') return sel === 'token' ? json(route, s.links.map(l => ({ token: l.token }))) : json(route, s.links.map(({ token, ...rest }) => rest));
        if (m === 'POST') { const l = { id: 'ln-1', page_id: body.page_id, token: TOKEN, expires_at: null, disabled_at: null, created_at: at }; s.links.push(l); return json(route, [{ token: l.token }], 201); }
      }
      return route.fulfill({ status: 500, body: '' });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/share-page-media', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"removed":0,"failed":0}', headers: { 'access-control-allow-origin': '*' } }));
  };
  s.installNotes = async page => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(s.notes) }) : r.fulfill({ status: 500, json: {} }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [] }));
    await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_highlights', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(s.highlights).reverse() }) : r.fulfill({ status: 500, json: {} }));
    await routeMemos(page, { memos: s.memos });
  };
  // share-page-read 흉내: 그 링크 짝에 저장된 켬 값으로만 표시를 싣는다(꺼진 쪽은 열쇠 없음). 요청이 보낸 다른 값은 400.
  s.read = bodyText => {
    const body = JSON.parse(bodyText || '{}');
    if (Object.keys(body).join() !== 'token') return { status: 400, body: '{"error":"bad_request"}' };
    const link = s.links.find(l => l.token === body.token), page = link && s.pages.find(p => p.id === link.page_id);
    const pair = page && page.status === 'published' ? s.pairs.find(p => p.page_id === page.id) : null, note = pair && s.notes.find(n => n.id === pair.note_id);
    if (!note) return { status: 404, body: '{"error":"not_found"}' };
    const flat = v => String(v || '').replace(/\s+/g, '');
    const marks = {};
    if (pair.share_highlights) marks.highlights = s.highlights.slice().reverse().map(h => ({ q: flat(h.quote), p: flat(h.quote_prefix), s: flat(h.quote_suffix), c: h.mark_color, ...(h.mark_style === 'underline' ? { k: 'u' } : {}) }));
    if (pair.share_comments) marks.comments = s.memos.map(m => (m.quote ? { body: m.body, q: flat(m.quote) } : { body: m.body }));
    return { status: 200, body: JSON.stringify({ ok: true, page: { title: note.title, blocks: [{ type: 'doc', doc: note.doc }] }, ...(Object.keys(marks).length ? { marks } : {}) }) };
  };
  return s;
}
const panel = page => page.locator('#noteShareSheet');
const sec = (page, name) => panel(page).locator(`[data-ns-sec="${name}"]`);
const pick = (page, key) => sec(page, 'send').locator(`[data-ns-pick="${key}"]`);
const linkWith = (page, key) => sec(page, 'link').locator(`[data-ns-act="link-with-${key}"]`);
async function start(page, server, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page, { beforeLoad: () => server.install(page) });
  await server.installNotes(page);
  await page.evaluate(() => window.KPTURouter.go('basket', { source: 'delegated' }));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-nx-count]')).toHaveText('노트 · 2');
  await page.locator('[data-note-view="list"]').click();
  await expect(page.locator('#noteRows [data-note-row]')).toHaveCount(2);
  return errors;
}
async function openPanel(page, id) {
  await openNoteRowMenu(page, id, { root: '#noteRows' });
  await page.locator('#noteDocMenu [data-note-share]').click();
  await expect(panel(page)).toBeVisible();
}
async function closePanel(page) { await page.keyboard.press('Escape'); await expect(panel(page)).toBeHidden(); }
async function openReader(context, server, { width, dark = false }) {
  const reader = await context.newPage(), asked = [];
  await reader.setViewportSize({ width, height: 900 });
  await reader.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
  await reader.route(SB + '/**', async route => {
    if (route.request().url() !== SB + '/functions/v1/share-page-read') return route.abort();
    asked.push(route.request().postData());
    const res = server.read(route.request().postData());
    return route.fulfill({ status: res.status, contentType: 'application/json', body: res.body, headers: { 'access-control-allow-origin': '*' } });
  });
  // 처음 보이는 순간의 모양을 잡아 둔다(글이 먼저 보이고 표시가 나중에 칠해지지 않는지).
  await reader.addInitScript(() => {
    window.__first = null;
    new MutationObserver(() => { const m = document.getElementById('srMain'); if (!window.__first && m && m.querySelector('.ed-doc')) window.__first = { pens: m.querySelectorAll('mark.sm-pen').length, memos: m.querySelectorAll('.sm-memo').length }; }).observe(document, { childList: true, subtree: true });
  });
  await reader.goto(ORIGIN + '/share/?t=' + TOKEN);
  await expect(reader.locator('#srMain .ed-doc')).toBeVisible();
  return { reader, asked };
}
const lum = rgb => { const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// color-mix 결과를 rgb로 읽는다(브라우저가 color(srgb …)로 답해도 같은 셈).
const paint = (loc, prop) => loc.evaluate((el, prop) => {
  const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(el)[prop]; c.fillRect(0, 0, 1, 1);
  const d = c.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`;
}, prop);

for (const width of [412, 1280]) test(`링크: 켜기 전 글만 → 형광펜 켬 → 댓글 켬(그 글 아래 색 막대·전체 글, 자리 없는 댓글은 맨 아래) → 어두운 화면 → 끄면 바로 글만 (${width})`, async ({ page, context }) => {
  const server = fakeServer();
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  const errors = await start(page, server, width);
  await openPanel(page, N1);
  // 처음: 보내기 체크 칸 둘(꺼짐·누를 수 있음), 링크 칸 둘(링크가 닫혀 흐림). 줄은 처음부터 그 자리.
  await expect(sec(page, 'send').locator('.ns-with label')).toHaveText(['형광펜', '댓글']);
  await expect(sec(page, 'link').locator('.ns-with label')).toHaveText(['형광펜', '댓글']);
  for (const k of ['highlights', 'comments']) { await expect(pick(page, k)).not.toBeChecked(); await expect(pick(page, k)).toBeEnabled(); await expect(linkWith(page, k)).toBeDisabled(); }
  await expect(sec(page, 'send').locator('.ns-with-tail')).toHaveText('글만은 댓글만');
  await expect(sec(page, 'link').locator('.ns-with-tail')).toHaveText('나중 것도 보임');
  // 함께 넣기 줄은 한 줄(이름·칸 둘·안내가 같은 높이)이고 넘치지 않는다.
  const oneLine = () => panel(page).evaluate(el => [...el.querySelectorAll('.ns-with')].every(r => { const tops = [...r.children].map(c => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2)); return r.scrollWidth <= r.clientWidth + 1 && Math.max(...tops) - Math.min(...tops) <= 3; }));
  expect(await oneLine()).toBe(true);
  await sec(page, 'link').locator('[data-ns-act="link-make"]').click();
  await expect.poll(() => server.links.length).toBe(1);
  expect(server.pairs).toEqual([{ page_id: PG1, note_id: N1, share_highlights: false, share_comments: false }]);
  for (const k of ['highlights', 'comments']) { await expect(linkWith(page, k)).toBeEnabled(); await expect(linkWith(page, k)).not.toBeChecked(); }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/share-marks-panel-${width}.png` });
  // 켜기 전: 받는 화면은 지금과 똑같이 글만.
  let r = await openReader(context, server, { width });
  await expect(r.reader.locator('.sr-title')).toHaveText('가상 회의 노트');
  await expect(r.reader.locator('mark.sm-pen, .sm-memo, .sm-rest')).toHaveCount(0);
  expect(JSON.parse(r.asked[0])).toEqual({ token: TOKEN }); // 받는 화면은 '보여 달라'는 값을 보내지 않는다
  await r.reader.close();
  // 형광펜만 켬 → 서버에 그 칸 하나만 저장, 체크·초점 그대로.
  await linkWith(page, 'highlights').click();
  await expect(linkWith(page, 'highlights')).toBeChecked();
  await expect(linkWith(page, 'highlights')).toBeFocused();
  expect(server.patches.at(-1).body).toEqual({ share_highlights: true });
  expect(server.patches.at(-1).q).toContain(`page_id=eq.${PG1}`);
  r = await openReader(context, server, { width });
  const pens = r.reader.locator('mark.sm-pen');
  await expect(pens).toHaveText(['가상 결정 사항', '가상 후속 일정']);
  await expect(pens.nth(0)).toHaveClass(/hl-c-green/);
  await expect(pens.nth(1)).toHaveClass(/hl-c-deep-pink/);
  await expect(r.reader.locator('.sm-memo')).toHaveCount(0);
  expect(await r.reader.evaluate(() => window.__first), '처음 보일 때 이미 칠해져 있다').toEqual({ pens: 2, memos: 0 });
  const lightBg = [await paint(pens.nth(0), 'backgroundColor'), await paint(pens.nth(1), 'backgroundColor')];
  expect(lightBg[0]).not.toBe(lightBg[1]);
  await r.reader.close();
  // 댓글도 켬 → 그 글 바로 아래 색 막대 줄(전체 글·줄바꿈 그대로), 글 전체 댓글은 맨 아래 묶음.
  await linkWith(page, 'comments').click();
  await expect(linkWith(page, 'comments')).toBeChecked();
  expect(server.patches.at(-1).body).toEqual({ share_comments: true });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/share-marks-panel-on-${width}.png` });
  expect(await oneLine()).toBe(true);
  r = await openReader(context, server, { width });
  const inline = r.reader.locator('.ed-doc p .sm-memo');
  await expect(inline).toHaveCount(1);
  expect(await inline.evaluate(el => el.textContent)).toBe(LONG);
  expect(await inline.evaluate(el => el.parentElement.firstChild.textContent)).toContain('둘째 문단에는');
  const shape = await inline.evaluate(el => { const cs = getComputedStyle(el), lh = parseFloat(cs.lineHeight); return { lines: Math.round((el.getBoundingClientRect().height) / lh), bar: parseFloat(cs.borderLeftWidth), cut: cs.textOverflow, fits: el.scrollWidth <= el.clientWidth + 1, kids: el.children.length }; });
  expect(shape.lines, '세 줄 댓글이 줄이지 않고 다 보인다').toBeGreaterThanOrEqual(3);
  expect(shape).toMatchObject({ bar: 2, fits: true, kids: 0 });
  expect(shape.cut).not.toBe('ellipsis');
  await expect(inline).toHaveClass(/hl-c-green/); // 막대 색 = 그 글의 형광 색
  expect(await paint(inline, 'borderLeftColor')).toBe(await r.reader.evaluate(() => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--kptu-hl-green').trim(); c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; }));
  const rest = r.reader.locator('#srMain > .sm-rest');
  await expect(rest.locator('.sm-rest-title')).toHaveText('댓글');
  await expect(rest.locator('.sm-memo')).toHaveText(['글 전체에 단 가상 댓글']);
  expect(await r.reader.evaluate(() => { const d = document.querySelector('#srMain .sr-doc').getBoundingClientRect(), s = document.querySelector('.sm-rest').getBoundingClientRect(); return s.top >= d.bottom - 1 && s.right <= document.documentElement.clientWidth; }), '맨 아래 묶음은 글 아래·화면 안').toBe(true);
  expect(await r.reader.evaluate(() => window.__first)).toEqual({ pens: 2, memos: 2 });
  expect(await r.reader.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  if (SHOTS) await r.reader.screenshot({ path: `${SHOTS}/share-marks-reader-${width}.png` });
  await r.reader.close();
  // 어두운 화면: 형광 바탕이 어두워지고(밝은 화면과 다른 값) 글·댓글이 읽힌다.
  r = await openReader(context, server, { width, dark: true });
  const dpen = r.reader.locator('mark.sm-pen').nth(0), dmemo = r.reader.locator('.ed-doc p .sm-memo');
  const darkBg = await paint(dpen, 'backgroundColor');
  expect(darkBg).not.toBe(lightBg[0]);
  expect(lum(darkBg)).toBeLessThan(0.3);
  expect(contrast(await paint(dpen, 'color'), darkBg)).toBeGreaterThan(4.5);
  expect(contrast(await paint(dmemo, 'color'), await paint(r.reader.locator('body'), 'backgroundColor'))).toBeGreaterThan(4.5);
  if (SHOTS) await r.reader.screenshot({ path: `${SHOTS}/share-marks-reader-dark-${width}.png` });
  await r.reader.close();
  // 둘 다 끔 → 받는 화면은 바로 글만.
  await linkWith(page, 'highlights').click();
  await expect(linkWith(page, 'highlights')).not.toBeChecked();
  await linkWith(page, 'comments').click();
  await expect(linkWith(page, 'comments')).not.toBeChecked();
  expect(server.pairs[0]).toMatchObject({ share_highlights: false, share_comments: false });
  r = await openReader(context, server, { width });
  await expect(r.reader.locator('mark.sm-pen, .sm-memo, .sm-rest')).toHaveCount(0);
  await r.reader.close();
  await closePanel(page);
  // 표시가 하나도 없는 노트: 줄은 그 자리에 있고 칸은 흐림(늦게 나타나 줄이 밀리지 않는다).
  await openPanel(page, N2);
  await expect(sec(page, 'send').locator('.ns-with input[type=checkbox]')).toHaveCount(2);
  for (const k of ['highlights', 'comments']) { await expect(pick(page, k)).toBeDisabled(); await expect(linkWith(page, k)).toBeDisabled(); }
  expect(errors).toEqual([]);
});

test('보내기: 고른 것만 HTML·PDF 파일과 글에 들어간다 — 고르지 않으면 지금과 같다 (1280)', async ({ page, context }) => {
  const server = fakeServer();
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  const errors = await start(page, server, 1280);
  const send = async (kind, picks) => {
    await openPanel(page, N1);
    for (const k of picks) { await pick(page, k).click(); await expect(pick(page, k)).toBeChecked(); await expect(pick(page, k)).toBeFocused(); }
    if (kind === 'text') { await sec(page, 'send').locator('[data-ns-send="text"]').click(); await expect(panel(page)).toBeHidden(); return page.evaluate(() => navigator.clipboard.readText()); }
    const [dl] = await Promise.all([page.waitForEvent('download'), sec(page, 'send').locator(`[data-ns-send="${kind}"]`).click()]);
    expect(dl.suggestedFilename()).toMatch(new RegExp(`^가상 회의 노트 .*\\.${kind}$`));
    return readFileSync(await dl.path());
  };
  // HTML: 고르지 않음 → 표시 없음. 형광펜만 → 칠만. 둘 다 → 칠 + 그 글 아래 댓글 전체 + 맨 아래 댓글.
  const plain = String(await send('html', []));
  expect(plain).toContain('둘째 문단에는');
  expect(plain).not.toMatch(/sm-pen|sm-memo|가상 댓글|글 전체에 단/);
  const pens = String(await send('html', ['highlights']));
  expect(pens.match(/<mark[^>]*sm-pen/g)).toHaveLength(2);
  expect(pens).not.toMatch(/sm-memo|가상 댓글/);
  const both = String(await send('html', ['highlights', 'comments']));
  expect(both.match(/<mark[^>]*sm-pen/g)).toHaveLength(2);
  expect(both).toContain('가상 댓글 셋째 줄 끝');
  expect(both).toContain('글 전체에 단 가상 댓글');
  expect(both.indexOf('둘째 문단에는')).toBeLessThan(both.indexOf('가상 댓글 첫째 줄'));
  expect(both.indexOf('가상 댓글 첫째 줄')).toBeLessThan(both.indexOf('셋째 문단은'));
  expect(both.indexOf('셋째 문단은')).toBeLessThan(both.indexOf('글 전체에 단 가상 댓글'));
  // 파일 안 칠 색은 값으로 굳어 있다(파일을 여는 곳에 앱 모양 파일이 없어도 보인다).
  expect(both).toMatch(/<mark[^>]*sm-pen[^>]*style="[^"]*background(-color)?:\s*(rgb|color)/);
  // PDF: 고른 것이 그림에 들어가 파일이 달라진다(글·표시는 한 장 그림으로 들어간다).
  const pdfPlain = await send('pdf', []), pdfBoth = await send('pdf', ['highlights', 'comments']);
  expect(pdfPlain.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdfBoth.subarray(0, 5).toString()).toBe('%PDF-');
  expect(Buffer.compare(pdfPlain, pdfBoth)).not.toBe(0);
  const size = b => { const m = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(b.toString('latin1')); return m ? Number(m[2]) : 0; };
  expect(size(pdfBoth), '댓글만큼 쪽이 길어진다').toBeGreaterThan(size(pdfPlain));
  // 글만: 글자에는 색이 없어 댓글만 글 끝에 붙는다. 고르지 않으면 지금과 같다.
  const textPlain = await send('text', []);
  expect(textPlain).toContain('셋째 문단은 가상 후속 일정이다.');
  expect(textPlain).not.toMatch(/댓글/);
  const textMemo = await send('text', ['highlights', 'comments']);
  expect(textMemo.startsWith(textPlain)).toBe(true);
  expect(textMemo.slice(textPlain.length)).toBe(`\n\n[댓글]\n> 가상 결정 사항\n${LONG}\n\n글 전체에 단 가상 댓글`);
  // 고른 값은 그 창에서만: 다시 열면 꺼져 있고, 서버에 저장하지 않는다.
  await openPanel(page, N1);
  for (const k of ['highlights', 'comments']) await expect(pick(page, k)).not.toBeChecked();
  expect(server.patches).toEqual([]);
  expect(errors).toEqual([]);
});

// 요청 5559번: 진짜 밑줄도 형광펜 칸 하나로 함께 나간다 — 링크를 받은 화면·HTML·PDF 모두 글자 아래 선, 같은 글자에 칠하기와 함께여도 둘 다.
for (const width of [412, 1280]) test(`밑줄: 받은 화면과 보낸 파일에도 선으로, 칠하기와 겹쳐도 둘 다 (${width})`, async ({ page, context }) => {
  const server = fakeServer();
  const [green, pink] = server.highlights;
  pink.mark_style = 'underline';
  server.highlights.push({ ...green, id: H(3), mark_color: 'blue', mark_style: 'underline' });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  const errors = await start(page, server, width);
  await openPanel(page, N1);
  await sec(page, 'link').locator('[data-ns-act="link-make"]').click();
  await expect(linkWith(page, 'highlights')).toBeEnabled();
  await linkWith(page, 'highlights').click();
  await expect(linkWith(page, 'highlights')).toBeChecked();
  await linkWith(page, 'comments').click();
  await expect(linkWith(page, 'comments')).toBeChecked();
  for (const dark of [false, true]) {
    const { reader } = await openReader(context, server, { width, dark });
    const lines = reader.locator('mark.sm-ul');
    await expect(lines).toHaveText(['가상 결정 사항', '가상 후속 일정']);
    await expect(reader.locator('mark.sm-pen')).toHaveText(['가상 결정 사항']);
    await expect(reader.locator('mark.sm-pen mark.sm-ul')).toHaveCount(1);
    const css = await lines.nth(1).evaluate(m => { const cs = getComputedStyle(m); return [cs.textDecorationLine, cs.backgroundColor]; });
    expect(css).toEqual(['underline', 'rgba(0, 0, 0, 0)']);
    expect(contrast(await paint(lines.nth(1), 'textDecorationColor'), await paint(reader.locator('body'), 'backgroundColor'))).toBeGreaterThan(2.5);
    await expect(reader.locator('.ed-doc p .sm-memo')).toHaveClass(/hl-c-blue/); // 댓글 막대는 안쪽 표시(밑줄) 색
    if (SHOTS) await reader.screenshot({ path: `${SHOTS}/share-underline-${width}${dark ? '-dark' : ''}.png` });
    await reader.close();
  }
  const send = async kind => {
    const [dl] = await Promise.all([page.waitForEvent('download'), sec(page, 'send').locator(`[data-ns-send="${kind}"]`).click()]);
    return readFileSync(await dl.path());
  };
  await pick(page, 'highlights').click();
  const html = String(await send('html'));
  expect(html.match(/<mark[^>]*sm-ul/g)).toHaveLength(2);
  expect(html).toMatch(/<mark[^>]*sm-ul[^>]*style="[^"]*text-decoration[^"]*underline/);
  await openPanel(page, N1);
  const plain = await send('pdf');
  await openPanel(page, N1); await pick(page, 'highlights').click();
  const pdf = await send('pdf');
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(Buffer.compare(plain, pdf)).not.toBe(0);
  if (SHOTS) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(`${SHOTS}/share-underline-${width}.pdf`, pdf); writeFileSync(`${SHOTS}/share-underline-${width}.html`, html);
  }
  expect(errors).toEqual([]);
});

test('칸이 아직 없는 서버(적용 전): 링크 열기·닫기는 지금처럼 되고, 링크의 함께 넣기 칸은 흐리다 (412)', async ({ page, context }) => {
  const server = fakeServer({ oldDb: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  const errors = await start(page, server, 412);
  await openPanel(page, N1);
  await sec(page, 'link').locator('[data-ns-act="link-make"]').click();
  await expect.poll(() => server.links.length).toBe(1);
  await expect(sec(page, 'link').locator('[data-ns-act="link-toggle"]')).toHaveAttribute('aria-checked', 'true');
  for (const k of ['highlights', 'comments']) { await expect(linkWith(page, k)).toBeDisabled(); await expect(pick(page, k)).toBeEnabled(); }
  expect(server.patches).toEqual([]);
  const r = await openReader(context, server, { width: 412 });
  await expect(r.reader.locator('.ed-doc')).toContainText('둘째 문단에는 가상 결정 사항이 들어 있다.');
  await expect(r.reader.locator('mark.sm-pen, .sm-memo')).toHaveCount(0);
  await r.reader.close();
  await sec(page, 'link').locator('[data-ns-act="link-toggle"]').click();
  await expect(sec(page, 'link').locator('[data-ns-act="link-toggle"]')).toHaveAttribute('aria-checked', 'false');
  expect(errors).toEqual([]);
});
