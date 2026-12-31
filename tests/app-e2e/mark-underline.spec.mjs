// 진짜 밑줄(요청 5559번): 고른 글 막대에서 글자 아래에 선을 긋는다. 형광펜과 한 식구 — 같은 표의 같은 줄에 모양 칸(mark_style)만 다르다.
//  ① 막대 맨 앞 작은 단추로 색 여덟의 모양이 칠하기 ↔ 밑줄로 바뀐다. 좁은 폰(344·360·412)에서도 한 줄·화면 안, 누르는 칸은 서로 겹치지 않는다. 마지막에 쓴 모양을 기억한다(서버 줄).
//  ② 밑줄은 바탕 없이 선만(여러 줄·굵은 글·링크·목록·어두운 화면), 다시 불러와도 그대로. 색 바꾸기·칠하기로 바꾸기·지우기·되돌리기·댓글.
//  ③ 같은 글자에 칠하기와 밑줄을 함께 쓴다. 하나를 지워도 다른 하나와 댓글은 남고, 밑줄에 덮인 형광펜 메뉴로도 갈 수 있다.
//  ④ 서버에 모양 칸이 아직 없으면(DB 적용 전) 밑줄만 한 줄 안내, 형광펜은 그대로.
//  ⑤ 옛 밑줄 줄(mark_kind 빈 줄)은 지금 모양 그대로, 모아 보기에서 형광펜과 밑줄이 구분된다.
// 서버는 흉내, 글은 모두 지어낸 것.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { marksTab } from './helpers/note-view.mjs';
import { noticeText } from './helpers/small-notice.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const NOTE = 'd5590000-0000-4000-8000-000000000001';
const SHOTS = process.env.SHOT_DIR || '';
const A = '가상 도서관은 매달 첫 토요일에 문을 열고, 받침이 많은 글자도 값싸게 읽히도록 넓은 책상을 놓았다', B = '굵은 받침 없앰 젊음 값', C = '가상 링크 글', D = '목록 첫 줄의 가상 준비물', OLD = '예전에 그은 가상 문장';
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', content });
const DOC = { v: 'ed1', doc: { type: 'doc', content: [
  p(t('첫 문단이다. ' + A + '. 그다음 문장은 표시하지 않은 글이다.')),
  p(t('둘째 문단에는 '), t(B, { type: 'strong' }), t('과 '), t(C, { type: 'link', attrs: { href: 'https://example.org/a' } }), t('이 나란히 있다.')),
  { type: 'bullet_list', content: [{ type: 'list_item', content: [p(t(D + '을 적는다.'))] }, { type: 'list_item', content: [p(t('둘째 줄은 그대로다.'))] }] },
  p(t(OLD + '은 모양이 바뀌지 않는다.')),
] } };

async function start(page, width, { hl = [], memos = [], noStyle = false } = {}) {
  await page.setViewportSize({ width, height: 900 });
  const s = { hl: structuredClone(hl), posts: [], patches: [], deletes: [], noStyle, errors: [] };
  page.on('pageerror', e => s.errors.push(e.message));
  let n = 0, clock = 0;
  const stamp = () => new Date(Date.UTC(2027, 0, 1, 1, 0, ++clock)).toISOString();
  await openHome(page);
  const at = '2026-12-30T00:00:00Z';
  const note = { id: NOTE, workspace_id: 'w', kind: 'note', title: '가상 독서 노트', raw_text: [A, B, C, D, OLD].join('\n'), doc: DOC, occurred_at: at, created_at: at, updated_at: at, archived_at: null, deleted_at: null, ai_export_allowed: true, attachments: [], metadata: {} };
  await page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/'), r => {
    const table = new URL(r.request().url()).pathname.slice('/rest/v1/'.length), get = r.request().method() === 'GET';
    if (table === 'app_notes' && get) return r.fulfill({ json: [structuredClone(note)] });
    if (['app_note_folders', 'app_note_comments', 'app_record_links'].includes(table) && get) return r.fulfill({ json: [] });
    return r.fallback();
  });
  s.memos = await routeMemos(page, { memos });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_highlights', r => {
    const req = r.request(), m = req.method(), id = (new URL(req.url()).searchParams.get('id') || '').replace(/^eq\./, ''), body = req.postDataJSON?.() ?? null;
    // 모양 칸이 없는 서버: PostgREST가 모르는 칸을 400으로 답한다.
    if (s.noStyle && body && 'mark_style' in body) return r.fulfill({ status: 400, json: { code: 'PGRST204', message: "Could not find the 'mark_style' column" } });
    if (m === 'POST') { const when = stamp(), row = { mark_kind: null, mark_color: null, source_part: null, ...(s.noStyle ? {} : { mark_style: null }), ...body, id: `e5590000-0000-4000-8000-0000000000${String(++n).padStart(2, '0')}`, created_at: when, updated_at: when }; s.posts.push(body); s.hl.unshift(row); return r.fulfill({ status: 201, json: [row] }); }
    if (m === 'PATCH') { s.patches.push({ id, ...body }); s.hl = s.hl.map(h => (h.id === id ? { ...h, ...body, updated_at: stamp() } : h)); return r.fulfill({ json: s.hl.filter(h => h.id === id) }); }
    if (m === 'DELETE') { s.deletes.push(id); s.hl = s.hl.filter(h => h.id !== id); return r.fulfill({ status: 204, body: '' }); }
    return r.fulfill({ json: structuredClone(s.hl) });
  });
  await openNote(page);
  return s;
}
const zone = page => page.locator('#basketView [data-basket-read-text]');
async function openNote(page) {
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await page.locator(`#basketView [data-note-row="${NOTE}"]`).first().click();
  await expect(zone(page)).toContainText(A);
}
async function reload(page) {
  await page.reload();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  await expect(zone(page)).toContainText(A); // 읽던 노트가 그대로 다시 열린다
}
const bar = page => page.locator('div[data-hl-bar]');
const menu = page => page.locator('#hlMarkMenu');
const flip = page => bar(page).locator('[data-hl-bar="style"]');
const color = (page, name) => bar(page).getByRole('button', { name, exact: true });
const line = page => zone(page).locator('mark.hl-ul'), fill = page => zone(page).locator('mark.hl-pen');
// 글을 고른다(칠한 조각이 여러 마디여도 글자 자리로).
async function pick(page, text) {
  await page.evaluate(text => {
    const z = document.querySelector('#basketView [data-basket-read-text]'), at = z.textContent.indexOf(text), w = document.createTreeWalker(z, NodeFilter.SHOW_TEXT), r = document.createRange();
    let pos = 0, from = false;
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const end = pos + n.data.length;
      if (!from && at < end) { r.setStart(n, at - pos); from = true; n.parentElement.scrollIntoView({ block: 'center' }); }
      if (at + text.length <= end) { r.setEnd(n, at + text.length - pos); break; }
      pos = end;
    }
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, text);
  await expect(bar(page)).toBeVisible();
}
const look = loc => loc.first().evaluate(el => { const cs = getComputedStyle(el); return { line: cs.textDecorationLine, color: cs.textDecorationColor, bg: cs.backgroundColor, gap: parseFloat(cs.textUnderlineOffset), w: parseFloat(cs.textDecorationThickness), font: parseFloat(cs.fontSize) }; });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const row = (id, quote, extra) => ({ id: `e5590000-0000-4000-8000-0000000000${id}`, workspace_id: 'w', source_type: 'note', source_id: NOTE, source_part: null, quote, quote_prefix: '', quote_suffix: '', memo: null, source_title: '가상 독서 노트', source_media: '노트', source_date: '2026-12-30T00:00:00Z', source_url: null, mark_kind: 'highlight', mark_color: 'yellow', mark_style: null, created_at: '2026-12-31T00:00:00Z', updated_at: '2026-12-31T00:00:00Z', ...extra });

for (const [name, width, touch] of [['폰 412', 412, true], ['펼친 폴드 690', 690, true], ['PC 1280', 1280, false]]) test.describe(name, () => {
  test.use(touch ? { hasTouch: true, isMobile: true } : {});
  const press = async loc => { await expect(loc).toBeVisible(); if (touch) await loc.tap(); else await loc.click(); };

  test('긋기 → 다시 불러와도 그대로·모양 기억 → 색·모양 바꾸기 → 지우기·되돌리기', async ({ page }) => {
    const s = await start(page, width), text = await zone(page).evaluate(z => z.textContent);
    await pick(page, A);
    // 처음은 형광펜. 단추를 누르면 여덟 색이 밑줄이 된다(막대 폭·자리는 그대로).
    await expect(color(page, '형광펜 노랑')).toBeVisible();
    await shot(page, `bar-fill-${width}`);
    const before = await bar(page).boundingBox();
    await expect(flip(page)).toHaveAttribute('aria-label', '밑줄로 바꾸기');
    await press(flip(page));
    await expect(bar(page).getByRole('button', { name: /^밑줄 (진한 )?(노랑|초록|파랑|분홍)$/ })).toHaveCount(8);
    await expect(flip(page)).toHaveAttribute('aria-label', '형광펜으로 바꾸기');
    expect(await bar(page).boundingBox()).toEqual(before);
    await shot(page, `bar-line-${width}`);
    await press(color(page, '밑줄 초록'));
    await expect.poll(() => s.posts.length).toBe(1);
    expect(s.posts[0]).toMatchObject({ source_type: 'note', source_id: NOTE, quote: A, mark_kind: 'highlight', mark_color: 'green', mark_style: 'underline', memo: null });
    await expect(line(page)).toHaveText(A);
    await expect.poll(() => noticeText(page)).toContain('밑줄 · 초록');
    const l = await look(line(page));
    expect(l).toMatchObject({ line: 'underline', bg: 'rgba(0, 0, 0, 0)' });
    expect(l.gap).toBeGreaterThan(l.font * 0.2); expect(l.w).toBeGreaterThanOrEqual(1.5);
    expect(await line(page).first().evaluate(m => m.getClientRects().length)).toBeGreaterThan(width === 1280 ? 0 : 1);
    expect(await zone(page).evaluate(z => z.textContent)).toBe(text);
    // 다음 글을 고르면 마지막에 쓴 모양. 굵은 글·링크·목록에도 선이 이어진다.
    for (const [quote, name] of [[B, '밑줄 진한 분홍'], [C, '밑줄 노랑'], [D, '밑줄 파랑']]) { await pick(page, quote); await press(color(page, name)); await expect(line(page).filter({ hasText: quote })).toHaveText(quote); }
    await reload(page);
    await expect(line(page)).toHaveCount(4);
    await pick(page, '그다음 문장');
    await expect(color(page, '밑줄 노랑')).toBeVisible();
    await page.evaluate(() => getSelection().removeAllRanges());
    await expect(bar(page)).toBeHidden();
    await zone(page).evaluate(z => z.scrollIntoView({ block: 'start' }));
    await shot(page, `lines-${width}`);
    // 그은 곳을 누르면 색·모양 바꾸기·삭제. 같은 줄(id)만 고친다.
    const id = s.hl.find(h => h.quote === A).id;
    await press(line(page).filter({ hasText: A }));
    await expect(menu(page).getByRole('group', { name: '밑줄 색' })).toBeVisible();
    await shot(page, `menu-line-${width}`);
    await press(menu(page).getByRole('button', { name: '진한 파랑', exact: true }));
    await expect.poll(() => s.patches.length).toBe(1);
    expect(s.patches[0]).toMatchObject({ id, mark_color: 'deep_blue' });
    await press(line(page).filter({ hasText: A }));
    await press(menu(page).getByRole('button', { name: '형광펜으로 바꾸기' }));
    await expect.poll(() => s.patches.at(-1)).toMatchObject({ id, mark_style: null });
    await expect(fill(page)).toHaveText(A);
    await expect(fill(page)).toHaveClass(/hl-c-deep-blue/);
    await press(fill(page));
    await press(menu(page).getByRole('button', { name: '밑줄로 바꾸기' }));
    await expect(line(page)).toHaveCount(4);
    expect(s.patches.at(-1)).toMatchObject({ id, mark_style: 'underline' });
    await press(line(page).filter({ hasText: A }));
    await press(menu(page).getByRole('button', { name: '삭제', exact: true }));
    await expect.poll(() => s.deletes).toEqual([id]);
    await expect.poll(() => noticeText(page)).toContain('밑줄을 삭제했어요');
    await press(page.getByRole('button', { name: '되돌리기' }));
    await expect(line(page)).toHaveCount(4);
    expect(s.posts.at(-1)).toMatchObject({ quote: A, mark_color: 'deep_blue', mark_style: 'underline' });
    expect(s.errors).toEqual([]);
  });

  test('같은 글자에 칠하기와 밑줄 함께 · 댓글 · 하나만 지우기 · 옛 밑줄 줄 그대로', async ({ page }) => {
    const s = await start(page, width, { hl: [row('91', OLD, { mark_kind: null, mark_color: null, memo: '옛 한 줄' })] });
    const old = zone(page).locator('mark.hl-mark:not([data-hl-kind])');
    await expect(old).toHaveText(OLD);
    expect((await look(old)).line).toBe('none');
    await pick(page, A);
    await press(color(page, '형광펜 노랑'));
    await expect(fill(page)).toHaveText(A);
    // 칠한 곳을 고르면 칠하기부터 보인다. 밑줄로 바꿔 누르면 색 바꾸기가 아니라 선이 하나 더.
    await pick(page, A);
    await expect(color(page, '형광펜 노랑')).toHaveAttribute('aria-pressed', 'true');
    await press(flip(page));
    await press(color(page, '밑줄 진한 분홍'));
    await expect.poll(() => s.posts.length).toBe(2);
    await expect(zone(page).locator('mark.hl-pen mark.hl-ul')).toHaveText(A);
    expect(s.patches).toEqual([]);
    expect((await look(fill(page))).bg).not.toBe('rgba(0, 0, 0, 0)');
    // 고른 글에 댓글: 이미 표시가 있으니 더 칠하지 않는다.
    await pick(page, A);
    await press(bar(page).getByRole('button', { name: '댓글', exact: true }));
    await page.locator('#kptuAskField').fill('가상 댓글 한 줄');
    await press(page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }));
    const memo = zone(page).locator('.hl-memo-line');
    await expect(memo).toHaveCount(1);
    expect(s.posts).toHaveLength(2);
    await zone(page).evaluate(z => z.scrollIntoView({ block: 'start' }));
    await shot(page, `both-${width}`);
    // 밑줄을 누르면 밑줄 메뉴, 거기서 겹친 형광펜 메뉴로 간다. 이미 있는 모양으로는 바꾸지 않는다.
    await press(line(page));
    await press(menu(page).getByRole('button', { name: '형광펜으로 바꾸기' }));
    await expect.poll(() => noticeText(page)).toContain('이 자리에 이미 형광펜이 있어요');
    expect(s.patches).toEqual([]);
    await press(line(page));
    await press(menu(page).getByRole('button', { name: '겹친 형광펜 메뉴' }));
    await expect(menu(page).getByRole('group', { name: '형광펜 색' })).toBeVisible();
    await press(menu(page).getByRole('button', { name: '삭제', exact: true }));
    await expect(fill(page)).toHaveCount(0);
    await expect(line(page)).toHaveText(A);
    await expect(memo).toHaveCount(1); // 밑줄이 아직 그 글을 덮고 있다
    expect(s.errors).toEqual([]);
  });
});

test.describe('좁은 폰', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const width of [344, 360, 412]) test(`막대는 한 줄로 화면 안, 누르는 칸은 서로 겹치지 않는다 (${width})`, async ({ page }) => {
    const s = await start(page, width);
    await pick(page, B);
    for (const style of ['fill', 'line']) {
      if (style === 'line') await flip(page).tap();
      const m = await bar(page).evaluate(b => {
        const kids = [...b.querySelectorAll('.ui-swatch, :scope > .hl-bar-act')].map(x => x.getBoundingClientRect()), r = b.getBoundingClientRect();
        return { left: r.left, right: r.right, w: r.width, h: r.height, n: kids.length, mids: kids.map(k => k.top + k.height / 2), overlap: Math.max(...kids.slice(1).map((k, i) => kids[i].right - k.left)), min: Math.min(...kids.map(k => k.width)), inside: kids.every(k => k.left >= r.left && k.right <= r.right + 0.5) };
      });
      expect(m.n).toBe(11);
      expect(m.left).toBeGreaterThanOrEqual(0); expect(m.right).toBeLessThanOrEqual(width);
      expect(m.w).toBeLessThanOrEqual(380); expect(m.h).toBeLessThanOrEqual(36);
      expect(Math.max(...m.mids) - Math.min(...m.mids)).toBeLessThanOrEqual(2);
      expect(m.overlap).toBeLessThanOrEqual(0.5); expect(m.min).toBeGreaterThanOrEqual(24); expect(m.inside).toBe(true);
      await shot(page, `narrow-${style}-${width}`);
    }
    expect(s.errors).toEqual([]);
  });

  test('모양 칸이 아직 없는 서버: 밑줄은 한 줄 안내만, 형광펜은 그대로', async ({ page }) => {
    const s = await start(page, 412, { noStyle: true });
    await pick(page, B);
    await flip(page).tap();
    await color(page, '밑줄 파랑').tap();
    await expect.poll(() => noticeText(page)).toContain('밑줄은 아직 쓸 수 없어요');
    await expect(zone(page).locator('mark')).toHaveCount(0);
    await pick(page, B);
    await color(page, '형광펜 파랑').tap(); // 저장되지 않은 모양은 기억하지 않는다
    await expect(fill(page)).toHaveText(B);
    await fill(page).tap();
    await menu(page).getByRole('button', { name: '밑줄로 바꾸기' }).tap();
    await expect.poll(() => noticeText(page)).toContain('밑줄은 아직 쓸 수 없어요');
    await expect(fill(page)).toHaveText(B);
    expect(s.errors).toEqual([]);
  });
});

for (const [width, dark] of [[412, true], [1280, false]]) test(`모아 보기: 형광펜은 띠, 밑줄은 띠와 글 아래 선 — 여덟 색 선이 바탕과 구분된다 (${width}${dark ? ' 어두운 화면' : ''})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
  const s = await start(page, width, { hl: [row('01', A, { mark_style: 'underline', mark_color: 'green' }), row('02', D, { mark_color: 'pink' }), row('03', OLD, { mark_kind: null, mark_color: null })] });
  await expect(line(page)).toHaveText(A);
  // 여덟 선 색: 바탕과 3:1 가까이(가는 선이 보일 만큼) 떨어지고 서로 다르다.
  const colors = await line(page).evaluate(m => {
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgb = c => { g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
    const lum = c => { const [r, gr, b] = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
    let host = m; while (rgb(getComputedStyle(host).backgroundColor)[3] === 0) host = host.parentElement;
    const bg = lum(getComputedStyle(host).backgroundColor), was = m.className;
    const out = ['yellow', 'green', 'blue', 'pink', 'orange', 'deep-green', 'deep-blue', 'deep-pink'].map(c => { m.className = `hl-mark hl-ul hl-c-${c}`; const v = getComputedStyle(m).textDecorationColor, [x, y] = [lum(v), bg].sort((a, b) => b - a); return { c, v: rgb(v).join(), ratio: (x + 0.05) / (y + 0.05) }; });
    m.className = was; return out;
  });
  expect(new Set(colors.map(c => c.v)).size).toBe(8);
  for (const c of colors) expect(c.ratio, c.c).toBeGreaterThan(2);
  await shot(page, `read-${width}${dark ? '-dark' : ''}`);
  await marksTab(page);
  const list = page.locator('#basketView .nh-row'), deco = i => list.nth(i).locator('.nh-q').evaluate(e => getComputedStyle(e).textDecorationLine);
  await expect(list).toHaveCount(3);
  expect([await deco(0), await deco(1), await deco(2)]).toEqual(['underline', 'none', 'none']);
  await shot(page, `list-${width}${dark ? '-dark' : ''}`);
  expect(s.errors).toEqual([]);
});
