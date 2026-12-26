// PHOTO-더하기 ⑤(요청 4180번 ①-5, 설계 docs/design/photo-more-features.md 5절): 크게 보기 [메뉴] → [글자 꺼내기].
// 폰 412·접은 폴드 344·펼친 폴드 880, PC 1280(폰 앱 아님). 앱 다리는 흉내, 글·사진은 모두 가짜.
import {test, expect} from '@playwright/test';
import {phonePhotosFixture, openPhotos, ANDROID} from './helpers/phone-photos-fixture.mjs';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', NOTE = '11111111-1111-4111-8111-111111111111';
const LINES = '가짜 안내문\n모임은 가상회관 2층\n\n준비물: 가짜 연필', PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
// 앱 0.5.67의 답 흉내: 상태에 text를 더하고 photos:text에 window.__text(부탁)로 답한다(null = 아직 답 없음).
const teachText = page => page.addInitScript(() => {
  const app = window.KPTUAppShell; if (!app) return;
  const fns = [], add = app.addEventListener.bind(app), post = app.postMessage.bind(app); window.__asks = [];
  window.__tell = (n, o) => fns.forEach(f => f({data: 'photos:textdone:' + JSON.stringify({n, ok: true, text: '', error: '', ...o})}));
  app.addEventListener = (type, fn) => { if (type !== 'message') return add(type, fn); fns.push(fn);
    return add(type, e => fn(typeof e?.data === 'string' && e.data.startsWith('photos:state:') ? {data: e.data.replace(/\}$/, ',"text":true}')} : e)); };
  app.postMessage = m => { if (!String(m).startsWith('photos:text:')) return post(m); const [, , n, kind, what] = String(m).split(':'); window.__asks.push({n: Number(n), kind, what: what.slice(0, 12)}); const a = window.__text?.({kind, what}); if (a) setTimeout(() => window.__tell(Number(n), a), 30); };
});
async function start(page, width, {app = true, features = ['photo_people'], old = false, answer = {text: LINES}, failNote = 0, failPhoto = false} = {}) {
  const calls = {notes: [], files: [], out: []}; let fails = failNote;
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().includes('127.0.0.1')) calls.out.push(decodeURIComponent(r.url()) + ' ' + (r.postData() || '')); });
  const {state} = await phonePhotosFixture(page, {app, before: async () => {
    if (!old) await teachText(page);
    await page.addInitScript(a => { window.__text = () => a; }, answer);
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({json: [...OPERATOR_MENU_FEATURES, ...features]}));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => (r.request().postDataJSON().action === 'photo' ? r.fulfill({status: 200, contentType: 'image/png', body: PNG}) : r.fallback()));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
      if (r.request().method() !== 'POST') return r.fallback();
      const b = r.request().postDataJSON(); calls.notes.push(b); if (fails-- > 0) return r.fulfill({status: 500, json: {message: 'x'}});
      return r.fulfill({status: 201, json: [{...b, id: NOTE, created_at: '2026-12-26T00:00:00Z', updated_at: '2026-12-26T00:00:00Z'}]});
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', r => {
      const post = (r.request().postDataBuffer() || Buffer.alloc(0)).toString('latin1'); if (!post.includes('name="file"')) return r.fallback();
      calls.files.push(/name="note_id"\r\n\r\n([^\r]+)/.exec(post)?.[1] || ''); return r.fulfill({json: {ok: true, note_id: NOTE, attachments: [{drive_file_id: 'F1', name: 'f.jpg', mime_type: 'image/jpeg', size: 10}], added: ['F1']}});
    });
    // 가짜 안내문 그림(글자는 흉내 답과 같은 가짜 글).
    await page.route('**/__phone/**/thumb/**', r => r.fulfill({status: 200, contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450"><rect width="600" height="450" fill="#cdbfa6"/><rect x="110" y="40" width="380" height="370" fill="#fbf9f2"/><g font-family="sans-serif" fill="#333"><text x="150" y="120" font-size="40">가짜 안내문</text><text x="150" y="200" font-size="26">모임은 가상회관 2층</text><text x="150" y="290" font-size="26">준비물: 가짜 연필</text></g></svg>`}));
    if (failPhoto) await page.route('**/__phone/**/thumb/**', r => (r.request().url().includes('s=large') ? r.fulfill({status: 404, body: ''}) : r.fallback()));
  }});
  await openPhotos(page, width); return {state, calls};
}
const viewer = page => page.locator('[data-diary-viewer]'), menu = page => page.locator('#photoBarMenu'), sheet = page => page.locator('#photoTextSheet'), box = page => sheet(page).locator('[data-ptx-text]');
const copy = page => sheet(page).locator('[data-ptx-copy]'), toNote = page => sheet(page).locator('[data-ptx-note]');
const settled = page => sheet(page).evaluate(e => Promise.all(e.getAnimations().map(x => x.finished.catch(() => {})))); // 판이 다 올라온 뒤에 잰다
const cell = (page, id) => page.locator(`#photosRoot [data-photos-id$="${id}"]`).first();
const view = async (page, id) => { await expect(cell(page, id)).toBeVisible(); await cell(page, id).click(); await expect(viewer(page)).toBeVisible(); };
const openMenu = async page => { await viewer(page).locator('[data-strip-act="more"]').click(); await expect(menu(page).locator('button').first()).toBeVisible(); };
const pull = async page => { await openMenu(page); await menu(page).getByRole('button', {name: '글자 꺼내기', exact: true}).click(); await expect(sheet(page)).toBeVisible(); };
const shot = async (page, name) => { if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}/${name}.png`}); };

for (const [name, width] of [['폰 412', 412], ['접은 폴드 344', 344], ['펼친 폴드 880', 880]]) test.describe(name, () => {
  test.use({userAgent: ANDROID, viewport: {width, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul'});
  test('메뉴 맨 위 한 줄 → 글이 줄바꿈 그대로, 사진은 번호만 앱에. 뒤로가기는 판만 닫고 크게 보기는 그대로', async ({page}) => {
    const {state, calls} = await start(page, width); await view(page, 'ph:1');
    await openMenu(page); const rows = menu(page).locator('button'); await expect(rows.first()).toHaveText('글자 꺼내기'); expect(await rows.count()).toBeLessThanOrEqual(8); await shot(page, `text-menu-${width}`);
    await rows.first().click(); await expect(box(page)).toHaveText(LINES, {useInnerText: true}); await expect(copy(page)).toBeEnabled(); await expect(toNote(page)).toBeEnabled(); await settled(page); await shot(page, `text-sheet-${width}`);
    expect(await page.evaluate(() => window.__asks)).toEqual([{n: 1, kind: 'id', what: '1'}]); expect(calls.out.filter(x => /가짜 안내문|가상회관/.test(x))).toEqual([]);
    const fits = await sheet(page).evaluate(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && document.documentElement.scrollWidth <= document.documentElement.clientWidth; }); expect(fits).toBe(true);
    await page.goBack(); await expect(sheet(page)).toHaveCount(0); await expect(viewer(page)).toBeVisible(); await page.goBack(); await expect(viewer(page)).toHaveCount(0); expect(state.errors).toEqual([]);
  });
});
test.describe('폰 412 할 일', () => {
  test.use({userAgent: ANDROID, viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true, timezoneId: 'Asia/Seoul', permissions: ['clipboard-read', 'clipboard-write']});
  test('읽는 동안 자리가 다 있고 단추는 흐리다. 글이 와도 판 높이가 그대로', async ({page}) => {
    const {state} = await start(page, 412, {answer: null}); await view(page, 'ph:1'); await pull(page);
    await expect(box(page).locator('[data-wait]')).toHaveCount(1); await expect(copy(page)).toBeDisabled(); await expect(toNote(page)).toBeDisabled(); await settled(page); const h = (await sheet(page).boundingBox()).height;
    await page.evaluate(t => window.__tell(1, {text: t}), LINES); await expect(box(page)).toHaveText(LINES, {useInnerText: true}); expect((await sheet(page).boundingBox()).height).toBe(h); expect(state.errors).toEqual([]);
  });
  test('[복사]는 읽은 글 그대로', async ({page}) => {
    await start(page, 412); await view(page, 'ph:1'); await pull(page); await copy(page).click(); await expect(page.getByText('복사했어요')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LINES); await expect(sheet(page)).toBeVisible();
  });
  test('[노트로]: 새 노트 하나에 글과 그 사진 한 장, 보던 사진은 그대로', async ({page}) => {
    const {state, calls} = await start(page, 412); await view(page, 'ph:1'); await pull(page); await toNote(page).click();
    await expect(sheet(page)).toHaveCount(0); await expect(page.getByText('노트에 넣었어요')).toBeVisible(); await expect.poll(() => calls.files).toEqual([NOTE]); await shot(page, 'text-note-412');
    expect(calls.notes).toHaveLength(1); expect(calls.notes[0]).toMatchObject({kind: 'note', title: '가짜 안내문', raw_text: LINES}); await expect(viewer(page)).toBeVisible(); expect(state.errors).toEqual([]);
  });
  test('노트 저장이 안 되면 [다시]: 같은 번호로 한 번 더(노트가 둘 생기지 않음)', async ({page}) => {
    const {calls} = await start(page, 412, {failNote: 1}); await view(page, 'ph:1'); await pull(page); await toNote(page).click(); await expect(page.getByText('노트에 넣지 못했어요')).toBeVisible();
    await page.getByRole('button', {name: '다시', exact: true}).click(); await expect(page.getByText('노트에 넣었어요')).toBeVisible(); expect(calls.notes).toHaveLength(2); expect(calls.notes[1].id).toBe(calls.notes[0].id); await expect.poll(() => calls.files).toHaveLength(1);
  });
  test('사진을 못 받으면 글만 넣고 그대로 알린다', async ({page}) => {
    const {calls} = await start(page, 412, {failPhoto: true}); await view(page, 'ph:1'); await pull(page); await toNote(page).click(); await expect(page.getByText('노트에 넣었어요')).toBeVisible(); await expect(page.getByText('사진은 넣지 못했어요')).toBeVisible(); expect(calls.notes).toHaveLength(1); expect(calls.files).toEqual([]);
  });
  test('글이 없으면 한 줄, 못 읽으면 까닭과 [다시]', async ({page}) => {
    await start(page, 412, {answer: {text: ''}}); await view(page, 'ph:1'); await pull(page); await expect(box(page)).toHaveText('읽을 글자가 없어요'); await expect(copy(page)).toBeDisabled(); await sheet(page).locator('[data-ptx-close]').click(); await expect(sheet(page)).toHaveCount(0);
    await page.evaluate(() => { window.__text = () => ({ok: false, error: 'none'}); }); await pull(page); await expect(box(page)).toContainText('글자를 읽지 못했어요 · 이 폰에서 사진을 찾지 못함'); await settled(page); await shot(page, 'text-fail-412');
    await page.evaluate(() => { window.__text = () => ({text: '다시 읽은 가짜 글'}); }); await sheet(page).getByRole('button', {name: '다시', exact: true}).click(); await expect(box(page)).toHaveText('다시 읽은 가짜 글'); await expect(copy(page)).toBeEnabled();
  });
  test('폰에 없는 사진(원드라이브)은 화면이 받은 그림을 앱에 넘긴다', async ({page}) => {
    const {calls} = await start(page, 412); await view(page, 'O1'); await pull(page); await expect(box(page)).toHaveText(LINES, {useInnerText: true}); expect(await page.evaluate(() => window.__asks)).toEqual([{n: 1, kind: 'data', what: PNG.toString('base64').slice(0, 12)}].map(x => x)); expect(calls.notes).toEqual([]);
  });
  test('긴 글은 판이 화면을 넘지 않고 판 안에서 밀린다', async ({page}) => {
    await start(page, 412, {answer: {text: Array.from({length: 120}, (_, i) => `가짜 줄 ${i + 1}`).join('\n')}}); await view(page, 'ph:1'); await pull(page); await expect(box(page)).toContainText('가짜 줄 120');
    const r = await sheet(page).evaluate(e => ({top: e.getBoundingClientRect().top, more: e.scrollHeight > e.clientHeight})); expect(r.top).toBeGreaterThanOrEqual(0); expect(r.more).toBe(true); await settled(page); await expect(toNote(page)).toBeInViewport(); await expect(copy(page)).toBeInViewport(); // 밀지 않아도 단추가 보인다
    await shot(page, 'text-long-412');
  });
  for (const [why, opts] of [['옛 앱', {old: true}], ['서버 허용이 없는 작업공간', {features: []}]]) test(`${why}이면 메뉴 줄이 없다`, async ({page}) => {
    await start(page, 412, opts); await view(page, 'ph:1'); await openMenu(page); await expect(menu(page).locator('button').first()).toHaveText('정보'); await expect(menu(page)).not.toContainText('글자 꺼내기');
  });
});
test.describe('PC 1280', () => {
  test.use({viewport: {width: 1280, height: 860}, timezoneId: 'Asia/Seoul'});
  test('폰 앱이 아니면 메뉴 줄이 없다', async ({page}) => { await start(page, 1280, {app: false}); await view(page, 'O1'); await openMenu(page); await expect(menu(page).locator('button').first()).toHaveText('정보'); await expect(menu(page)).not.toContainText('글자 꺼내기'); await shot(page, 'text-pc-1280'); });
});
