import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { openNoteRowMenu } from './helpers/note-row-menu.mjs';

// NBK1(요청 4855번): 노트를 읽다 수정 화면으로 들어간 뒤 뒤로가기(브라우저·폰 앱)·‹·Esc·[취소]·[저장]은 모두 읽던 그 노트의 읽던 자리로,
// 한 번 더 뒤로가면 들어왔던 목록으로. 안 저장한 글이 있으면 묻는다(글을 잃지 않음). 글은 지어낸 것.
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

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/1.0';
const ready = page => page.waitForFunction(() => document.querySelectorAll('[data-basket-read-text]').length && !document.querySelector('[data-note-read]').hidden);
async function openNote(page, id) { await page.locator(`[data-note-row="${id}"]`).first().click(); await ready(page); await expect(page.locator('[data-basket-read-text]')).toContainText('가상 문단 220.'); }
const READ = '[data-basket-read-text]', EDIT = '[data-note-body-field] .ProseMirror';
const topOf = (page, n) => page.evaluate(key => {
  const w = document.createTreeWalker(document.querySelector('[data-basket-read-text]'), NodeFilter.SHOW_TEXT);
  for (let node = w.nextNode(); node; node = w.nextNode()) { const i = node.data.indexOf(key); if (i < 0) continue; const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); return Math.round(r.getBoundingClientRect().top); }
  return null;
}, `가상 문단 ${n}.`);
const scrollToPara = async (page, n, y) => { const now = await topOf(page, n); await page.evaluate(by => window.scrollBy(0, by), now - y); };
const state = page => page.evaluate(() => ({ doc: new URL(location.href).searchParams.get('doc'), layers: history.state?.kptuLayers || [], idx: window.navigation.currentEntry.index }));
const listShown = page => page.locator('[data-note-list]').isVisible();
// 수정 화면으로 들어가는 길
const ENTER = {
  async menu(page) { await page.locator('[data-note-detail] [data-note-more]').dispatchEvent('click'); await page.locator('#noteDocMenu').getByRole('button', { name: '수정', exact: true }).click(); },
};
async function enter(page, how) { await ENTER[how](page); await expect(page.locator('[data-note-edit-actions]')).toBeVisible(); await expect(page.locator(EDIT)).toBeVisible(); }
const EXIT = {
  browser: page => page.evaluate(() => history.back()),
  android: async page => { expect(await page.evaluate(() => window.KPTUNativeBack?.version)).toBe(3); expect(await page.evaluate(() => window.KPTUNativeBack.handle())).toBe(true); },
  arrow: page => page.locator('[data-note-detail] [data-note-back]').click(),
  esc: async page => { await page.locator(EDIT).focus(); await page.keyboard.press('Escape'); },
  cancel: page => page.locator('[data-note-cancel]').click(),
  save: async page => { await page.keyboard.type('새로쓴글 '); await page.locator('[data-note-save]').click(); },
};
async function readAgain(page, was, scroll = true) {
  await expect(page.locator(READ)).toBeVisible();
  await expect(page.locator('[data-note-edit-actions]')).toBeHidden();
  console.log('DBG', await page.evaluate(() => [scrollY, document.documentElement.scrollHeight]), was.y);
  if (scroll) await expect.poll(async () => Math.abs(await page.evaluate(() => scrollY) - was.y), { message: '읽던 스크롤 자리 ' + was.y }).toBeLessThanOrEqual(3);
  const now = await state(page);
  expect(now.doc, '같은 노트 주소').toBe(was.st.doc);
  expect(now.layers, '수정 겹은 닫힘').toEqual(was.st.layers);
  expect(now.idx, '기록 칸이 읽던 칸').toBe(was.st.idx);
}
for (const [width, ua] of [[412, null], [768, null], [1280, null], [412, ANDROID]]) {
  const exits = ['browser', 'cancel', 'esc', 'save', ...(width < 761 ? ['arrow'] : []), ...(ua ? ['android'] : [])].filter(x => !(x === 'android') || ua).filter(x => ua ? ['android', 'browser'].includes(x) : x !== 'android');
  test.describe(`NBK1 (${width}${ua ? ' 폰 앱' : ''})`, () => {
    if (ua) test.use({ userAgent: ua });
    for (const how of exits) test(`수정 → ${how} → 읽던 노트 그 자리, 한 번 더 뒤로 = 목록 (${width})`, async ({ page }) => {
      const { errors } = await fixture(page, width);
      await openNote(page, IDS.doc); await scrollToPara(page, 120, 320);
      const was = { y: await page.evaluate(() => scrollY), st: await state(page) }; expect(was.y).toBeGreaterThan(2000); expect(was.st.doc).toBe(IDS.doc);
      const para = await topOf(page, 120);
      await enter(page, 'menu');
      await EXIT[how](page);
      await readAgain(page, was, how !== 'save');
      if (how !== 'save') expect(Math.abs(await topOf(page, 120) - para)).toBeLessThanOrEqual(3);
      await page.evaluate(() => history.back());
      await expect(page.locator('[data-note-detail]')).toBeHidden(); await expect.poll(() => listShown(page)).toBe(true);
      expect((await state(page)).doc).toBeNull();
      expect(errors).toEqual([]);
    });
  });
}

for (const width of [412, 768, 1280]) {
  test(`NBK1 쓰던 글이 있으면 뒤로가기는 묻고, 안 하면 수정 그대로·하면 읽던 자리에 저장 없이 (${width})`, async ({ page }) => {
    const { errors, saves } = await fixture(page, width);
    await openNote(page, IDS.doc); await scrollToPara(page, 120, 320);
    const was = { y: await page.evaluate(() => scrollY), st: await state(page) };
    await enter(page, 'menu'); await page.keyboard.type('쓰던글 ');
    await page.evaluate(() => history.back());
    const ask = page.getByText('수정하던 내용을 저장하지 않고 읽기 화면으로', { exact: false }); await expect(ask).toBeVisible();
    await page.getByRole('button', { name: '머물기', exact: true }).click();
    await expect(page.locator('[data-note-edit-actions]')).toBeVisible();
    await expect(page.locator(EDIT)).toContainText('쓰던글');
    expect((await state(page)).layers.at(-1), '수정 겹이 그대로').toBe('basket-noteedit');
    await page.evaluate(() => history.back());
    await expect(ask).toBeVisible(); await page.getByRole('button', { name: '닫기', exact: true }).click();
    await readAgain(page, was);
    expect(saves).toEqual([]);
    await expect(page.locator(READ)).not.toContainText('쓰던글');
    expect(errors).toEqual([]);
  });
  test(`NBK1 읽던 자리로 돌아온 뒤 앞으로가기 = 같은 노트 수정, 다시 뒤로 = 읽던 자리 (${width})`, async ({ page }) => {
    const { errors } = await fixture(page, width);
    await openNote(page, IDS.doc); await scrollToPara(page, 120, 320);
    const was = { y: await page.evaluate(() => scrollY), st: await state(page) };
    await enter(page, 'menu'); await page.evaluate(() => history.back()); await readAgain(page, was);
    await page.evaluate(() => history.forward());
    await expect(page.locator('[data-note-edit-actions]')).toBeVisible();
    await page.evaluate(() => history.back()); await readAgain(page, was);
    expect(errors).toEqual([]);
  });
  test(`NBK1 목록 줄 ⋯ [수정]으로 바로 수정: 뒤로가기 = 그 노트 읽기, 한 번 더 = 목록 (${width})`, async ({ page }) => {
    const { errors } = await fixture(page, width);
    await openNoteRowMenu(page, IDS.doc, { width });
    await page.locator('#noteDocMenu').getByRole('button', { name: '수정', exact: true }).click();
    await expect(page.locator('[data-note-edit-actions]')).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(page.locator(READ)).toBeVisible(); expect((await state(page)).doc).toBe(IDS.doc);
    await page.evaluate(() => history.back());
    await expect(page.locator('[data-note-detail]')).toBeHidden(); await expect.poll(() => listShown(page)).toBe(true);
    expect(errors).toEqual([]);
  });
}

for (const width of [412, 1280]) test(`NBK1 큰 창에서 저장하고 닫으면 읽던 노트(목록으로 가지 않음), 한 번 더 뒤로 = 목록 (${width})`, async ({ page }) => {
  const { errors, saves } = await fixture(page, width);
  await openNote(page, IDS.doc); await scrollToPara(page, 120, 320);
  const was = { y: await page.evaluate(() => scrollY), st: await state(page) };
  await enter(page, 'menu');
  await page.locator('[data-note-big-write]').click();
  const big = page.locator('.ed-window .ProseMirror'); await expect(big).toBeFocused();
  await page.keyboard.type('큰창글 ');
  await page.locator('.ed-window [data-edw-save]').click(); await expect.poll(() => saves.length).toBe(1);
  await page.locator('.ed-window [data-close="edWindow"]').click();
  await expect(page.locator('.ed-window')).toHaveCount(0);
  await expect(page.locator(READ)).toBeVisible(); await expect(page.locator(READ)).toContainText('큰창글');
  const now = await state(page); expect(now.doc).toBe(was.st.doc); expect(now.layers).toEqual(was.st.layers); expect(now.idx).toBe(was.st.idx);
  await page.evaluate(() => history.back());
  await expect(page.locator('[data-note-detail]')).toBeHidden(); await expect.poll(() => listShown(page)).toBe(true);
  expect(errors).toEqual([]);
});

for (const width of [412, 1280]) test(`${width}: 수정 중 새로고침하면 읽기로 열리고, 뒤로가기 한 번에 목록으로(헛도는 뒤로가기 없음)`, async ({ page }) => {
  const { errors } = await fixture(page, width);
  await openNote(page, IDS.doc); await enter(page, 'menu');
  expect((await state(page)).layers).toContain('basket-noteedit');
  await page.reload(); await ready(page); await expect(page.locator('[data-note-edit-actions]')).toBeHidden();
  await expect.poll(async () => (await state(page)).layers).not.toContain('basket-noteedit');
  expect((await state(page)).doc).toBe(IDS.doc);
  await page.evaluate(() => history.back());
  await expect.poll(async () => (await state(page)).doc).toBeNull();
  // 다시 수정해도 겹은 하나다.
  await openNote(page, IDS.doc); await enter(page, 'menu'); await page.evaluate(() => history.back());
  await expect(page.locator('[data-note-edit-actions]')).toBeHidden(); expect((await state(page)).doc).toBe(IDS.doc);
  expect(errors).toEqual([]);
});
