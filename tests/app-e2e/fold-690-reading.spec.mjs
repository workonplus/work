// 요청 5553번(2026-12-31, 묶음 A): 펼친 갤럭시 폴드(CSS 폭 약 673~707px, 손가락, 하단바 있는 폰 틀)에서 고장 났던 것.
//  ① 읽을 거리를 접은 채(412) 열고 펴면(690) 왼쪽 목록과 오른쪽 글이 화면째 같이 굴러갔다 → 칸마다 따로.
//  ② 읽을 거리를 펼친 채 열고 접으면 뒤로가기가 목록이 아니라 앞 화면으로 나갔다 → 뒤로가기 한 번 = 그 목록.
//  ③ 접었다 펴면 읽던 자리를 잃었다(읽을 거리·저장한 글·노트) → 읽던 문장이 그대로 보인다(app/fold-spot.js).
//  ④ 잊지 말기 두 칸에서 줄 ⋮ 메뉴가 오른쪽 글 칸 뒤로 들어가 눌리지 않았다(884도 오른쪽 절반이 가림) → 맨 위에서 눌린다.
//  ⑤ 잊지 말기 두 칸 [수정]의 저장 줄이 하단바 몫만큼 떠올라 글 칸 끝을 덮었다 → 글 칸 아래에 선다.
//  ⑥ 꾹 눌러 끌어 폴더로 옮기는 동안 줄 밀기 칸이 같이 열렸다 → 끌기만 된다.
//  ⑦ 폰 틀 ↔ PC 틀(화면을 돌림)을 넘으면 칸 붙이기가 풀렸다 → 다시 붙는다.
//  ⑨ 저장한 글 두 칸의 좁은 왼쪽 목록에서 제목이 서너 글자만 보였다(2027-01-01) → 두 줄 + 출처·날짜는 아래. 한 칸(412)·넓은 왼쪽 칸(1280)은 한 줄 그대로.
//  ⑧ 노트 글을 고르다 오른쪽 끝 글 폭 손잡이에 닿으면 화면이 맨 위로 튀고 아래 글이 모두 골라졌다(2027-01-01) → 고르는 동안 손잡이는 빠진다.
// 견줄 폭 412·884도 함께 본다. 서버는 흉내, 이름·글은 지어낸 것.
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {chooseBasketKind, openForget} from './helpers/basket-kind.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
import {manyNotes, routeManyNotes} from './helpers/note-many-server.mjs';
import {newsServer, openNews} from './helpers/news-server.mjs';
import {openSavedDoc} from './helpers/doc-view.mjs';
import {fingerScroll} from './helpers/finger-scroll.mjs';
import {touchDrag} from './helpers/touch-drag.mjs';

test.use({hasTouch: true, isMobile: true});
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const FOLD = {width: 690, height: 770}, SHUT = {width: 412, height: 860}, SIDE = {width: 884, height: 700};
const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const size = async (page, to) => { await page.setViewportSize(to); await settle(page); await settle(page); };
const PARAS = Array.from({length: 60}, (_, i) => `예시 문단 ${i + 1}번 이야기가 조금 길게 이어지는 글이에요.`);

const LIST = '#outsideRoot #nowMain', DOC = '#outsideRoot [data-now-detail]';
async function openMany(page, at) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize(at);
  await openHome(page);
  const server = await newsServer(page), base = server.items[0], words = ['바다', '산책', '나무', '별빛', '소금', '자전거', '호수', '연필'];
  server.items = Array.from({length: 40}, (_, i) => { const t = new Date(Date.UTC(2026, 9, 6) - i * 36e5).toISOString();
    return {...base, id: `c5000000-0000-4000-8000-${String(i).padStart(12, '0')}`, url: `https://example.org/z${i}`, title: `${words[i % 8]}${i} 소식 ${words[(i * 3 + 1) % 8]}${i * 7}`, publisher: `가짜매체${i}`, published_at: t, created_at: t, scrapped_at: null, body_kind: 'full', _body: PARAS.join('\n\n')}; });
  await openNews(page, at.width);
  await page.locator('#outsideRoot [data-nc-item]').nth(3).click({position: {x: 60, y: 12}});
  await expect(page.locator(`${DOC} .nd-prose`)).toContainText('예시 문단 60번');
  await settle(page);
  return errors;
}
// 두 칸 스크롤 값: 화면(문서)·왼쪽·오른쪽.
const rolls = (page, left, right) => page.evaluate(([l, r]) => ({doc: Math.round(scrollY), left: Math.round(document.querySelector(l).scrollTop), right: Math.round(document.querySelector(r).scrollTop)}), [left, right]);
const center = async (page, sel) => { const b = await page.locator(sel).boundingBox(); return {x: b.x + b.width / 2, y: 560}; };
async function expectApart(page, left, right) {
  const a = await rolls(page, left, right);
  await fingerScroll(page, {...await center(page, right), dy: 300}); await settle(page);
  const b = await rolls(page, left, right);
  expect(b.right, '오른쪽을 밀면 오른쪽만').toBeGreaterThan(a.right + 150); expect([b.doc, b.left]).toEqual([a.doc, a.left]);
  await fingerScroll(page, {...await center(page, left), dy: 300}); await settle(page);
  const c = await rolls(page, left, right);
  expect(c.left, '왼쪽을 밀면 왼쪽만').toBeGreaterThan(b.left + 150); expect([c.doc, c.right]).toEqual([b.doc, b.right]);
}
// 보이는 글 칸 위에서 1/4 높이에 걸린 문단 번호.
const reading = (page, prose, pane = null) => page.evaluate(([sel, p]) => {
  const box = p && document.querySelector(p), own = box && /(auto|scroll)/.test(getComputedStyle(box).overflowY) ? box : null;
  const r = own?.getBoundingClientRect(), line = own ? r.top + own.clientHeight * .25 : innerHeight * .25;
  const hit = [...document.querySelectorAll(`${sel} p`)].find(x => x.getBoundingClientRect().bottom > line);
  return Number(/(\d+)번/.exec(hit?.textContent || '')?.[1] ?? -1);
}, [prose, pane]);
// 손가락으로 읽던 자리까지 내린다(스크롤이 멈춘 뒤까지).
async function readDown(page, at, times) {
  await page.evaluate(() => { window.__ends = 0; document.addEventListener('scrollend', () => { window.__ends++; }, {capture: true}); });
  for (let i = 1; i <= times; i++) { await fingerScroll(page, {...at, dy: 350}); await expect.poll(() => page.evaluate(() => window.__ends)).toBeGreaterThanOrEqual(i); }
}

test('① 읽을 거리: 접은 채 연 글을 펴도 왼쪽 목록과 오른쪽 글이 따로 굴러간다', async ({page}) => {
  const errors = await openMany(page, SHUT);
  await size(page, FOLD);
  await expect(page.locator(DOC)).toHaveClass(/kptu-follow-narrow/);
  await expectApart(page, LIST, DOC);
  expect(errors).toEqual([]);
});
for (const [name, first] of [['PC 틀에서 폰 틀로', SIDE], ['폰 틀 그대로', FOLD]]) test(`⑦ 읽을 거리: 화면을 돌려 틀이 바뀌어도 칸이 따로 굴러간다(${name})`, async ({page}) => {
  await openMany(page, first);
  await size(page, FOLD);
  await expectApart(page, LIST, DOC);
});
test('② 읽을 거리: 펼친 채 연 글을 접으면 뒤로가기 한 번 = 그 목록', async ({page}) => {
  await openMany(page, FOLD);
  await size(page, SHUT);
  await expect(page.locator(DOC)).toBeVisible(); await expect(page.locator(LIST)).toBeHidden();
  await page.goBack();
  await expect(page.locator(LIST)).toBeVisible(); await expect(page.locator(DOC)).toBeHidden();
  expect(new URL(page.url()).searchParams.get('view')).toBe('news');
});

test('③ 읽을 거리: 접고 펴도 읽던 문단 그대로', async ({page}) => {
  const errors = await openMany(page, SHUT), prose = `${DOC} .nd-prose`;
  await readDown(page, {x: 200, y: 700}, 3);
  const was = await reading(page, prose); expect(was).toBeGreaterThan(10);
  for (const to of [FOLD, SHUT, FOLD]) {
    await size(page, to);
    expect(Math.abs(await reading(page, prose, DOC) - was), `${to.width}`).toBeLessThanOrEqual(1);
  }
  expect((await rolls(page, LIST, DOC)).doc, '두 칸에서는 화면이 밀려 올라가 있지 않다').toBe(0);
  expect(errors).toEqual([]);
});
test('③ 저장한 글: 펴고 접어도 읽던 문단 그대로', async ({page}) => {
  const {errors} = await openSavedDoc(page, FOLD.width, {body: PARAS.join('\n\n')});
  await size(page, FOLD);
  const pane = '#readingView [data-rd-detail]', prose = `${pane} [data-rd-prose]`;
  await expect(page.locator(prose)).toContainText('예시 문단 60번');
  await readDown(page, {x: 470, y: 560}, 3);
  const was = await reading(page, prose, pane); expect(was).toBeGreaterThan(10);
  for (const to of [SHUT, FOLD, SHUT]) {
    await size(page, to);
    expect(Math.abs(await reading(page, prose, pane) - was), `${to.width}`).toBeLessThanOrEqual(1);
  }
  // 줄 ⋯의 넓은 누르는 자리 때문에 왼쪽 목록 칸이 옆으로 밀리지 않는다.
  await size(page, FOLD);
  const at = await page.locator('#readingView [data-rd-list]').boundingBox();
  await fingerScroll(page, {x: at.x + 60, y: at.y + 130, dy: 0, dx: 50});
  expect(await page.locator('#readingView [data-rd-list]').evaluate(el => el.scrollLeft)).toBe(0);
  expect(errors).toEqual([]);
});

// 저장한 글 왼쪽 줄: 제목 줄 수, 출처·날짜의 자리, ⋯의 자리.
const savedRow = page => page.locator('#readingView .rd-row').first().evaluate(row => {
  const box = s => row.querySelector(s)?.getBoundingClientRect(), nm = row.querySelector('.rd-nm'), n = box('.rd-nm'), m = box('.rd-meta'), more = box('.rd-more'), r = row.getBoundingClientRect();
  return {lines: Math.round(n.height / (parseFloat(getComputedStyle(nm).lineHeight) || parseFloat(getComputedStyle(nm).fontSize) * 1.45)), below: m.top >= n.bottom - 1, sameLeft: Math.abs(m.left - n.left) < 1,
    more: !more || (more.left >= n.right - 1 && more.top < n.bottom && more.bottom > m.top && more.right <= r.right + 1), inside: m.right <= r.right + 1 && n.right <= r.right + 1};
});
const LONG = '숲길을 오래 걷는 사람들이 알려 준 신발 고르는 법과 신발 끈을 오래 쓰는 손질 순서 모음';
for (const at of [FOLD, SIDE]) test(`⑨ 저장한 글 ${at.width}: 두 칸의 좁은 왼쪽 목록은 제목 두 줄, 출처·날짜는 아래 줄`, async ({page}) => {
  const {errors} = await openSavedDoc(page, at.width, {title: LONG});
  await expect.poll(() => savedRow(page)).toEqual({lines: 2, below: true, sameLeft: true, more: true, inside: true});
  expect(errors).toEqual([]);
});
test('⑨ 저장한 글: 넓은 왼쪽 칸(1280)과 한 칸 목록(412)은 한 줄 그대로', async ({page}) => {
  const {errors} = await openSavedDoc(page, 1280, {title: LONG});
  // 글을 연 뒤 목록을 한 번 더 그리므로(받기 전·후) 그 사이에 떨어진 줄을 재지 않게 맞을 때까지 본다.
  const one = () => expect.poll(() => savedRow(page)).toMatchObject({lines: 1, below: false});
  await one();
  await size(page, SHUT);
  await page.goBack();
  await expect(page.locator('#readingView [data-rd-list]')).toBeVisible();
  await one();
  expect(errors).toEqual([]);
});

async function openNotes(page, at) {
  await page.setViewportSize(at);
  await installViewPrefsServer(page, {note_view: 'folder'});
  await openHome(page);
  const data = manyNotes({notes: 24, folders: 8, tops: 8, lines: 0});
  data.noteRows.forEach((n, i) => { n.title = `가상 노트 ${i + 1}`; n.raw_text = PARAS.join('\n'); n.doc = {v: 'ed1', doc: {type: 'doc', content: PARAS.map(t => ({type: 'paragraph', content: [{type: 'text', text: t}]}))}}; n.metadata = {folder_id: data.folderRows[i % 8].id}; n.parent_note_id = null; });
  const server = await routeManyNotes(page, {data});
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  return server;
}
test('⑧ 노트: 글을 고르는 동안 오른쪽 끝(글 폭 손잡이 자리)에 닿아도 고르는 끝이 글 안에 머문다 · 풀면 손잡이가 다시 잡힌다', async ({page}) => {
  await openNotes(page, FOLD);
  await page.locator('.nx-pane [data-note-row]').nth(2).tap();
  await expect(page.locator('[data-basket-read-text]')).toContainText('예시 문단 60번');
  for (const full of [false, true]) {
    if (full) { await page.locator('[data-note-full]').first().tap(); await settle(page); }
    // 손잡이 자리는 물을 때마다 다시 잰다(전체 화면으로 바뀐 뒤 다음 그림에서 옮겨 앉는다).
    const hits = () => page.evaluate(() => { const g = [...document.querySelectorAll('[data-line-grip]')].find(e => e.getClientRects().length).getBoundingClientRect(), x = g.x + g.width / 2, zone = document.querySelector('[data-basket-read-text]'), out = []; for (let y = 180; y < 640; y += 23) { const c = document.caretRangeFromPoint(x, y); out.push(!!c && zone.contains(c.startContainer)); } return out; });
    await expect.poll(async () => (await hits()).includes(false), '고르기 전에는 손잡이가 잡힘').toBe(true);
    await page.evaluate(() => { const t = [...document.querySelectorAll('[data-basket-read-text] p')].find(p => p.getBoundingClientRect().top > 260).firstChild; document.getSelection().setBaseAndExtent(t, 2, t, 8); });
    await expect.poll(async () => (await hits()).every(Boolean), '고르는 끝이 늘 글 안').toBe(true);
    await page.evaluate(() => document.getSelection().removeAllRanges());
    await expect.poll(async () => (await hits()).includes(false), '풀면 다시 잡힘').toBe(true);
  }
});
test('③ 노트: 접고 펴기를 되풀이해도 읽던 문단 그대로', async ({page}) => {
  await openNotes(page, FOLD);
  await page.locator('.nx-pane [data-note-row]').nth(2).tap();
  const prose = '[data-basket-read-text]';
  await expect(page.locator(prose)).toContainText('예시 문단 60번');
  await readDown(page, {x: 450, y: 560}, 3);
  const was = await reading(page, prose); expect(was).toBeGreaterThan(10);
  for (const to of [SHUT, FOLD, SHUT, FOLD]) {
    await size(page, to);
    expect(Math.abs(await reading(page, prose) - was), `${to.width}`).toBeLessThanOrEqual(1);
  }
});
test('⑥ 노트: 줄을 꾹 눌러 왼쪽 폴더로 끄는 동안 줄 밀기 칸이 열리지 않고, 밀기는 전처럼 열린다', async ({page}) => {
  const server = await openNotes(page, FOLD), row = page.locator('.nx-pane [data-note-row]').nth(4);
  const cells = page.locator('.nx-pane [data-row-swipe-act]');
  await touchDrag(page, row, page.locator('[data-nx-tree] [data-nx-folder]').nth(6), {armed: () => expect(page.locator('.re-grabbed')).toHaveCount(1), before: async () => { expect(await cells.count(), '끄는 동안 밀기 칸').toBe(0); }});
  await expect.poll(() => server.saves.length).toBe(1);
  await page.clock.setFixedTime(new Date('2026-10-06T01:00:30Z')); // 끌고 난 바로 뒤 누름 막기(0.6초)가 지난 때
  const b = await page.locator('.nx-pane [data-note-row]').nth(1).boundingBox();
  await fingerScroll(page, {x: b.x + 300, y: b.y + b.height / 2, dy: 0, dx: 200, steps: 10});
  await expect(cells.filter({visible: true})).not.toHaveCount(0);
});

async function forget(page, at) {
  await page.setViewportSize(at);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page, {beforeLoad: async () => {
    const time = i => new Date(Date.UTC(2026, 9, 6) - i * 36e5).toISOString();
    const rows = Array.from({length: 20}, (_, i) => ({id: `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`, workspace_id: 'w', kind: 'basket', title: null, raw_text: `지어낸 업데이트 ${i}\n${Array(18).fill("둘째 줄 이야기가 이어진다").join("\n")}`, occurred_at: time(i), created_at: time(i), updated_at: time(i), archived_at: null, ai_export_allowed: true, metadata: {}, attachments: []}));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => { const q = new URL(r.request().url()).searchParams;
      return r.request().method() !== 'GET' ? r.fulfill({status: 500, json: {}}) : r.fulfill({json: q.get('metadata') ? [] : rows.filter(x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id'))).slice(Number(q.get('offset') || 0))}); });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_record_links', r => r.fulfill({json: []}));
  }});
  await openForget(page);
  await page.locator('[data-nbx-row]').nth(2).tap({position: {x: 60, y: 10}});
  await expect(page.locator('[data-basket-detail]')).toBeVisible();
  return errors;
}
// 단추의 왼쪽 끝·가운데·오른쪽 끝이 모두 그 단추에 닿는가.
const hits = l => l.evaluate(el => { const r = el.getBoundingClientRect(); return [r.left + 8, r.left + r.width / 2, r.right - 8].every(x => { const h = document.elementFromPoint(x, r.top + r.height / 2); return !!h && (h === el || el.contains(h)); }); });
for (const at of [FOLD, SIDE]) test(`④ 잊지 말기 ${at.width}: 두 칸에서 줄 메뉴가 오른쪽 글 칸에 가리지 않는다`, async ({page}) => {
  const errors = await forget(page, at);
  await page.locator('[data-nbx-row]').nth(3).locator('.nbx-more').tap();
  const items = page.locator('#basketRowMenu button');
  await expect(items.first()).toBeVisible();
  for (const item of await items.all()) expect(await hits(item), await item.innerText()).toBe(true);
  // 메뉴가 오른쪽 칸 위로 실제로 겹쳐 있어야 뜻이 있는 시험이다.
  const m = await page.locator('#basketRowMenu').boundingBox(), d = await page.locator('[data-basket-detail]').boundingBox();
  expect(m.x + m.width).toBeGreaterThan(d.x);
  expect(errors).toEqual([]);
});
test('⑤ 잊지 말기 690 [수정]: 저장 줄이 글 칸을 덮지 않고, 쓰던 글은 접고 펴도 남는다', async ({page}) => {
  await forget(page, FOLD);
  await page.locator('[data-basket-note-more]').tap();
  await page.locator('#basketNoteMenu').getByRole('button', {name: '수정', exact: true}).tap();
  const field = page.locator('[data-basket-detail] textarea:visible').first(), bar = page.locator('[data-basket-detail] .save-row-sticky:visible');
  await expect(field).toBeVisible();
  const f = await field.boundingBox(), b = await bar.boundingBox();
  expect(b.y, '저장 줄 위 끝 ≥ 글 칸 아래 끝 + 위 간격').toBeGreaterThanOrEqual(f.y + f.height + 7);
  await field.fill('바꾼 글');
  for (const to of [SHUT, FOLD]) { await size(page, to); await expect(field).toHaveValue('바꾼 글'); }
});
test('⑦ 잊지 말기: PC 틀에서 연 두 칸을 폰 틀로 돌려도 왼쪽 목록만 따로 굴러간다', async ({page}) => {
  await forget(page, {width: 884, height: 700});
  await size(page, FOLD);
  await expect(page.locator('[data-basket-detail]')).toHaveClass(/kptu-follow-narrow/);
  const LEFT = '#basketView > [data-basket-list]', a = await rolls(page, LEFT, '[data-basket-detail]');
  await fingerScroll(page, {x: 150, y: 560, dy: 300}); await settle(page);
  const b = await rolls(page, LEFT, '[data-basket-detail]');
  expect(b.left).toBeGreaterThan(a.left + 150); expect(b.doc).toBe(a.doc);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), '화면 자체는 더 굴러가지 않는다(A-9)').toBeLessThanOrEqual(0);
});
