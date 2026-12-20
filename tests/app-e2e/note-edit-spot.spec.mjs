import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';

// NRS1(2026-12-20 사용자 요청, 이슈 4824): 긴 노트를 내린 자리에서 ⋯ [수정] → 읽던 문장이 같은 높이에 보이고 커서도 그 근처,
// 취소 = 읽던 자리 그대로, 저장 = 마지막에 고치던 자리. 글은 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const IDS = { doc: 'f2000000-0000-4000-8000-000000000001', plain: 'f2000000-0000-4000-8000-000000000002', markdown: 'f2000000-0000-4000-8000-000000000003', photo: 'f2000000-0000-4000-8000-000000000004', one: 'f2000000-0000-4000-8000-000000000005' };
const line = i => `가상 문단 ${i + 1}. ${'바다와 산을 걸은 이야기를 적는다. '.repeat(1 + i % 4).trim()}`;
const LINES = Array.from({ length: 220 }, (_, i) => line(i)), raw = LINES.join('\n');
const DOC = { v: 'ed1', doc: { type: 'doc', content: LINES.map(text => ({ type: 'paragraph', content: [{ type: 'text', text }] })) } };
const PHOTOS = ['photo_1', 'photo_2', 'photo_3'], SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#9ab"/></svg>';
const ONE_DOC = { v: 'ed1', doc: { type: 'doc', content: [{ type: 'image', attrs: { src: 'drive:photo_1', alt: '' } }, ...DOC.doc.content] } };
const PHOTO_DOC = { v: 'ed1', doc: { type: 'doc', content: [...PHOTOS.map(id => ({ type: 'image', attrs: { src: 'drive:' + id, alt: '' } })), ...DOC.doc.content] } };
async function fixture(page, width, wait = 150) {
  await page.setViewportSize({ width, height: width > 900 ? 800 : 900 });
  const errors = [], saves = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const at = '2026-10-16T01:00:00Z';
  const row = (id, title, more) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: raw, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, tags: [], ...more });
  const notes = [row(IDS.doc, '서식 가상 노트', { doc: DOC }), row(IDS.plain, '글자 가상 노트', { metadata: { markdown: false } }),
    row(IDS.markdown, '마크다운 가상 노트', { raw_text: LINES.map((t, i) => (i % 10 ? t : `## ${t}`)).join('\n\n'), metadata: { markdown: true } }),
    row(IDS.photo, '사진 가상 노트', { doc: PHOTO_DOC, attachments: PHOTOS.map(id => ({ drive_file_id: id, file_name: id + '.svg', mime_type: 'image/svg+xml', size_bytes: SVG.length })) }),
    row(IDS.one, '사진 한 장 가상 노트', { doc: ONE_DOC, attachments: [{ drive_file_id: 'photo_1', file_name: 'photo_1.svg', mime_type: 'image/svg+xml', size_bytes: SVG.length }] })];
  await page.route(SB + '/functions/v1/basket-files**', async r => { await new Promise(x => setTimeout(x, wait)); return r.fulfill({ contentType: 'image/svg+xml', body: SVG }); }); // 사진은 늘 글보다 늦게 온다
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const q = new URL(r.request().url()).searchParams, found = notes.filter(x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id')));
    if (r.request().method() === 'PATCH') { const body = r.request().postDataJSON(); saves.push(body); Object.assign(found[0], body, { updated_at: '2026-10-16T02:00:00Z' }); return r.fulfill({ json: [found[0]] }); }
    return r.fulfill({ json: found.slice(Number(q.get('offset') || 0)) });
  });
  for (const table of ['app_note_folders', 'app_record_links', 'app_news_highlights']) await page.route(u => u.origin === SB && u.pathname === `/rest/v1/${table}`, r => r.fulfill({ json: [] }));
  await routeMemos(page, { memos: [] });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  return { errors, saves };
}
const ready = page => page.waitForFunction(() => document.querySelectorAll('[data-basket-read-text]').length && !document.querySelector('[data-note-read]').hidden);
async function openNote(page, id) { await page.locator(`[data-note-row="${id}"]`).first().click(); await ready(page); await expect(page.locator('[data-basket-read-text]')).toContainText('가상 문단 220.'); }
const READ = '[data-basket-read-text]', EDIT = '[data-note-body-field] .ProseMirror';
// 그 문단 첫 글자의 화면 높이
const topOf = (page, box, n) => letterTop(page, box, `가상 문단 ${n}.`);
const letterTop = (page, box, key) => page.evaluate(([box, key]) => {
  const w = document.createTreeWalker(document.querySelector(box), NodeFilter.SHOW_TEXT);
  for (let node = w.nextNode(); node; node = w.nextNode()) { const i = node.data.indexOf(key); if (i < 0) continue; const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); return Math.round(r.getBoundingClientRect().top); }
  return null;
}, [box, key]);
const scrollToPara = async (page, n, y) => { const now = await topOf(page, READ, n); await page.evaluate(by => window.scrollBy(0, by), now - y); };
const caretTop = page => page.evaluate(() => { const s = getSelection(), r = document.createRange(); r.setStart(s.focusNode, s.focusOffset); r.setEnd(s.focusNode, s.focusOffset); const b = r.getClientRects()[0]; if (b) return b.top; const c = s.focusNode.childNodes[s.focusOffset]; r.selectNode(c); return r.getBoundingClientRect().top; });
async function edit(page) {
  await page.locator('[data-note-detail] [data-note-more]').dispatchEvent('click'); // 폰 머리 줄은 위로 밀 때만 보인다 — 자리를 옮기지 않으려고 바로 누른다
  await page.locator('#noteDocMenu').getByRole('button', { name: '수정', exact: true }).click();
  await expect(page.locator('[data-note-edit-actions]')).toBeVisible();
}
const back = page => expect(page.locator(READ)).toBeVisible();

for (const width of [412, 720, 1280]) {
  for (const kind of ['doc', 'plain', 'markdown']) test(`NRS1 ${kind} 노트: 내린 자리에서 수정 → 같은 문단·커서, 취소하면 읽던 자리 (${width})`, async ({ page }) => {
    const { errors } = await fixture(page, width);
    await openNote(page, IDS[kind]); await scrollToPara(page, 120, 320);
    const was = await topOf(page, READ, 120), y = await page.evaluate(() => scrollY); expect(y).toBeGreaterThan(2000);
    await edit(page);
    expect(Math.abs(await topOf(page, EDIT, 120) - was), '읽던 문단이 같은 높이쯤').toBeLessThan(80);
    await expect(page.locator(EDIT)).toBeFocused();
    const caret = await caretTop(page), band = await page.locator('[data-note-body-field] .ed-stick').boundingBox();
    expect(Math.abs(caret - was), '커서도 근처').toBeLessThan(250); expect(caret).toBeGreaterThanOrEqual(band.y + band.height - 1);
    await page.locator('[data-note-cancel]').click(); await back(page);
    expect(Math.abs(await topOf(page, READ, 120) - was)).toBeLessThanOrEqual(2);
    expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  });
  test(`NRS1 고치고 저장 → 고치던 자리, 더 내려가 고쳤으면 그 자리 (${width})`, async ({ page }) => {
    const { errors, saves } = await fixture(page, width);
    await openNote(page, IDS.doc); await scrollToPara(page, 120, 320);
    await edit(page);
    await page.keyboard.type('새로쓴글 ');
    const mark = page.locator(EDIT).getByText('새로쓴글'); await expect(mark).toBeInViewport();
    const at = await letterTop(page, EDIT, '새로쓴글');
    await page.locator('[data-note-save]').click(); await back(page);
    expect(saves.length).toBe(1); expect(saves[0].raw_text).toContain('새로쓴글');
    expect(Math.abs(await letterTop(page, READ, '새로쓴글') - at)).toBeLessThan(40);
    // 같은 노트를 한 번 더: 편집 중 다른 문단으로 내려가 고치고 저장하면 그 문단에 남는다.
    await edit(page);
    await page.locator(EDIT).getByText('가상 문단 180.').click(); await page.keyboard.press('End'); await page.keyboard.type(' 끝에더한글');
    const at2 = await letterTop(page, EDIT, '끝에더한글');
    await page.locator('[data-note-save]').click(); await back(page);
    await expect(page.locator(READ).getByText('끝에더한글')).toBeInViewport();
    expect(Math.abs(await letterTop(page, READ, '끝에더한글') - at2), '[저장]을 누르러 내려갔어도 고치던 높이').toBeLessThan(40);
    expect(errors).toEqual([]);
  });
  test(`NRS1 큰 창도 고치던 자리에서 열리고 닫으면 그 자리 (${width})`, async ({ page }) => {
    const { errors } = await fixture(page, width);
    await openNote(page, IDS.doc); await scrollToPara(page, 120, 320); await edit(page);
    await page.locator('[data-note-big-write]').click();
    const big = page.locator('.ed-window .ProseMirror'); await expect(big).toBeFocused();
    const para = big.getByText('가상 문단 120.'); await expect(para).toBeInViewport();
    await page.keyboard.type('큰창글 ');
    await page.goBack(); await expect(page.locator('.ed-window')).toHaveCount(0);
    await expect(page.locator(EDIT)).toBeFocused(); await expect(page.locator(EDIT).getByText('큰창글')).toBeInViewport();
    expect(errors).toEqual([]);
  });
}

for (const width of [412, 1280]) test(`NRS1 위에 사진이 있는 노트: 사진이 늦게 와도 읽던 문단 그대로 (${width})`, async ({ page }) => {
  const { errors } = await fixture(page, width);
  await openNote(page, IDS.photo);
  await expect.poll(() => page.locator(`${READ} img`).evaluateAll(all => all.filter(i => i.naturalWidth).length)).toBe(3);
  await scrollToPara(page, 120, 320); const was = await topOf(page, READ, 120);
  await edit(page); await page.waitForTimeout(600);
  expect(Math.abs(await topOf(page, EDIT, 120) - was)).toBeLessThan(80);
  await page.locator('[data-note-cancel]').click(); await back(page); await page.waitForTimeout(600);
  expect(Math.abs(await topOf(page, READ, 120) - was)).toBeLessThanOrEqual(3);
  expect(errors).toEqual([]);
});

// 사진 한 장(검증에서 발견): 이미 받아 둔 사진은 자리를 맞춘 바로 그 화면에서 떠 글이 사진 높이만큼 밀렸다. 사진 바로 아래 문단과 먼 문단 모두.
const openOne = async page => { await openNote(page, IDS.one); await expect.poll(() => page.locator(`${READ} img`).evaluateAll(all => all.filter(i => i.naturalWidth).length)).toBe(1); };
for (const width of [412, 884, 1280]) test(`NRS1 위에 사진이 한 장인 노트: 수정 → 취소 → 읽던 문단 그대로 (${width})`, async ({ page }) => {
  const { errors } = await fixture(page, width, width === 884 ? 0 : 150);
  await openOne(page);
  for (const n of [4, 82, 100, 150]) {
    await scrollToPara(page, n, 320); const was = await topOf(page, READ, n);
    await edit(page); await page.waitForTimeout(300);
    expect(Math.abs(await topOf(page, EDIT, n) - was), `문단 ${n} 수정`).toBeLessThan(40);
    await page.locator('[data-note-cancel]').click(); await back(page); await page.waitForTimeout(300);
    expect(Math.abs(await topOf(page, READ, n) - was), `문단 ${n} 취소`).toBeLessThanOrEqual(3);
  }
  expect(errors).toEqual([]);
});
for (const width of [412, 884, 1280]) test(`NRS1 위에 사진이 한 장인 노트: 큰 창 · 저장도 고치던 문단 그대로 (${width})`, async ({ page }) => {
  const { errors, saves } = await fixture(page, width);
  await openOne(page); await scrollToPara(page, 100, 320); await edit(page);
  await page.locator('[data-note-big-write]').click();
  const big = '.ed-window .ProseMirror'; await expect(page.locator(big)).toBeFocused();
  await page.waitForTimeout(300); await expect(page.locator(big).getByText('가상 문단 100.')).toBeInViewport();
  await page.goBack(); await expect(page.locator('.ed-window')).toHaveCount(0);
  await expect(page.locator(EDIT)).toBeFocused(); await page.waitForTimeout(300);
  await expect(page.locator(EDIT).getByText('가상 문단 100.')).toBeInViewport();
  await page.keyboard.type('한장글 ');
  const head = await page.locator('[data-note-detail] .basket-detail-head').evaluate(el => el.offsetHeight);
  await page.locator('[data-note-save]').click(); await back(page); expect(saves.length).toBe(1);
  await page.waitForTimeout(300);
  const top = await letterTop(page, READ, '한장글'), tall = page.viewportSize().height;
  expect(top).toBeGreaterThanOrEqual(0); expect(top).toBeLessThan(head + tall / 2); // 사진 높이만큼 밀리면 이 위쪽 절반을 벗어난다
  expect(errors).toEqual([]);
});

test('NRS1 글 첫머리에서 [수정]은 지금처럼 제목에서 시작, 저장 자리 바뀜 없음 (412)', async ({ page }) => {
  await fixture(page, 412); await openNote(page, IDS.doc);
  await edit(page); await expect(page.locator('[data-note-title-input]')).toBeFocused();
  await page.locator('[data-note-cancel]').click(); await back(page);
  expect(await topOf(page, READ, 1)).toBeLessThan(500); await expect(page.locator(READ).getByText('가상 문단 1.')).toBeInViewport();
});

test('NRS1 여는 동안 빈 칸·맨 위가 한 번도 보이지 않는다 (412)', async ({ page }) => {
  await fixture(page, 412); await openNote(page, IDS.doc); await scrollToPara(page, 120, 320);
  await page.evaluate(() => { window.seen = []; const tick = () => { window.seen.push(Math.round(scrollY)); window.seenRun = requestAnimationFrame(tick); }; tick(); });
  await edit(page); await page.locator('[data-note-cancel]').click(); await back(page);
  const seen = await page.evaluate(() => { cancelAnimationFrame(window.seenRun); return window.seen; });
  expect(Math.min(...seen)).toBeGreaterThan(2000);
});
