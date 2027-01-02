import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { phonePhotosFixture, ANDROID } from './helpers/phone-photos-fixture.mjs';
import { matchRows } from '../../app/photo-desc-model.mjs';
import { screenFind } from './helpers/screen-find.mjs';
import { holdCell } from './helpers/photo-hold.mjs';
// 이슈 5643번(설계 docs/design/photo-desc-all.md, 결정 장부 E1): 원드라이브·폰 사진에도 설명. 지어낸 서버(메모리 표 app_photo_descs)·가짜 글만.
// 지킬 것: ① 크게 보기 [정보] 맨 위 '설명' 줄에서 바로 적는다 — 칸을 떠나면·다음 사진으로 가면·닫으면 저장, Esc = 취소, 줄바꿈 됨, [되돌리기].
// ② 저장하지 못하면 쓰던 글이 그 사진 칸에 남는다. ③ 폰과 원드라이브에 다 있는 사진은 어느 쪽에서 열어도 같은 글.
// ④ 여러 장 [설명 붙이기], 적은 글로 찾기(칸에 '설명' 표시). ⑤ 표가 없는 서버에서는 전과 같다. ⑥ 정보 칸은 한 번에 그리고, 쓰는 동안 다른 줄이 그려져도 칸이 바뀌지 않는다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const sig = (name, size) => createHash('sha256').update(`w|${name.toLowerCase()}|${size}`).digest('hex').slice(0, 32);
const row = (source, item_key, body, o = {}) => ({ source, item_key, body, photo_sigs: [], taken_day: null, updated_at: '2027-01-01T00:00:00.000001+00:00', ...o });

async function fixture(page, { app = false, rows = [], missing = false } = {}) {
  const db = { rows: [...rows], saves: [], finds: [], fail: false, slow: 0 };
  let n = 0;
  const before = async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_descs', async r => {
      if (missing) return r.fulfill({ status: 404, json: { code: 'PGRST205', message: 'not found' } });
      if (db.slow) await new Promise(ok => setTimeout(ok, db.slow));
      return r.fulfill({ json: db.rows });
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_photo_desc_save', r => {
      const items = r.request().postDataJSON().p_items; db.saves.push(items);
      if (db.fail) return r.fulfill({ status: 503, json: { message: 'down' } });
      const hit = x => matchRows(db.rows, { keys: x.keys, sigs: x.sigs, day: x.d });
      if (items.some(x => hit(x).length !== x.n)) return r.fulfill({ json: { changed: true } });
      return r.fulfill({ json: { items: items.map(x => {
        const m = hit(x), sigs = [...new Set([...x.sigs, ...m.flatMap(y => y.photo_sigs)])], at = `2027-01-02T00:00:00.${String(++n).padStart(6, '0')}+00:00`;
        db.rows = db.rows.filter(y => !m.includes(y));
        if (x.t) { const [source, key] = x.keys[0].split('|'); db.rows.push(row(source, key, x.t, { photo_sigs: sigs, taken_day: x.d, updated_at: at })); }
        return { at: x.t ? at : null, sigs };
      }) } });
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_photo_find', r => {
      const words = r.request().postDataJSON().p_words; db.finds.push(words);
      return r.fulfill({ json: { items: db.rows.filter(x => words.every(w => x.body.toLowerCase().includes(w))).map(x => ({ s: x.source, k: x.item_key, d: x.taken_day, w: 'desc' })), more: false } });
    });
  };
  const { state } = await phonePhotosFixture(page, { app, before });
  return { db, state };
}
const root = page => page.locator('#photosRoot');
const cell = (page, id) => root(page).locator(`[data-photos-list] [data-photos-id="${id}"]`);
const ids = page => root(page).locator('[data-photos-list] [data-photos-open]').evaluateAll(els => els.map(e => e.dataset.photosId));
const viewer = page => page.locator('[data-diary-viewer]');
const info = page => viewer(page).locator('[data-diary-viewer-info]');
const line = page => info(page).locator('[data-strip-desc]');
const area = page => line(page).locator('textarea');
const caption = page => viewer(page).locator('[data-diary-viewer-caption]');
async function openPhotos(page) {
  if (page.viewportSize().width > 760) await page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }).click();
  else { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); }
  await expect(cell(page, 'O1').or(cell(page, 'ph:1')).first()).toBeVisible();
}
async function openInfo(page, id) {
  await cell(page, id).click(); await expect(viewer(page)).toBeVisible();
  await viewer(page).locator('.diary-viewer-actions [data-strip-act="more"]').click();
  await page.locator('#photoBarMenu').getByRole('button', { name: '정보', exact: true }).click();
  await expect(info(page).locator('dt').first()).toBeVisible();
}
const shot = async (page, name) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${name}-${page.viewportSize().width}.png` }); };

for (const [label, width, height] of [['폰 412', 412, 915], ['폴드 690', 690, 829], ['PC 1280', 1280, 800]]) test.describe(label, () => {
  test.use({ viewport: { width, height }, hasTouch: width < 761, isMobile: width < 761 });

  test('원드라이브 사진: 정보 칸에서 바로 적고, 떠나면 저장, 되돌리기, 그 글로 찾기', async ({ page }) => {
    const { db, state } = await fixture(page);
    await openPhotos(page); await openInfo(page, 'O1');
    await expect(info(page).locator('dt').first()).toHaveText('설명');
    await shot(page, 'empty');
    await line(page).getByRole('button', { name: '설명 추가' }).click();
    await expect(area(page)).toBeFocused();
    await area(page).pressSequentially('가상호수 둘레길'); await area(page).press('Enter'); await area(page).pressSequentially('sS 저녁');
    await shot(page, 'edit');
    await expect(viewer(page).locator('[data-diary-viewer-count]')).toHaveText(/^1 \//);
    await info(page).locator('dt').last().click(); // 다른 곳을 누르면 저장
    await expect(line(page).getByRole('button')).toHaveText('가상호수 둘레길\nsS 저녁');
    await expect(page.locator('.kptu-notice')).toContainText('설명을 저장했어요');
    await shot(page, 'saved');
    expect(db.saves).toHaveLength(1); expect(db.saves[0][0]).toMatchObject({ keys: ['onedrive|O1'], sigs: [sig('a.jpg', 111)], t: '가상호수 둘레길\nsS 저녁', n: 0, at: null });
    expect(JSON.stringify(db.saves)).not.toContain('a.jpg');
    // 줄이 보이는 동안 그림 밑 같은 글은 없고, 정보 칸을 닫으면 그림 밑에 나온다.
    await expect(caption(page)).toBeHidden();
    await page.locator('.kptu-notice').getByRole('button', { name: '되돌리기' }).click();
    await expect(line(page).getByRole('button', { name: '설명 추가' })).toBeVisible(); expect(db.rows).toEqual([]);
    // Esc = 취소(크게 보기는 그대로).
    await line(page).getByRole('button').click(); await area(page).fill('버릴 글'); await area(page).press('Escape');
    await expect(area(page)).toHaveCount(0); await expect(viewer(page)).toBeVisible(); expect(db.saves).toHaveLength(2);
    // 닫으면 저장.
    await line(page).getByRole('button').click(); await area(page).fill('가상 산책로'); await viewer(page).locator('[data-diary-viewer-close]').click();
    await expect(page.locator('.kptu-notice')).toHaveText(/^설명을 저장했어요/); expect(db.rows.map(r => r.body)).toEqual(['가상 산책로']);
    await (await screenFind(page)).fill('책로');
    await expect.poll(() => ids(page)).toEqual(['O1']);
    await expect(cell(page, 'O1').locator('[data-photos-content-mark]')).toHaveText('설명');
    await cell(page, 'O1').click(); await expect(caption(page)).toHaveText('가상 산책로'); await shot(page, 'caption');
    expect(state.errors).toEqual([]);
  });

  test('쓰다가 다음 사진으로 가면 저장, 저장하지 못하면 쓰던 글이 그 사진에 남는다', async ({ page }) => {
    const { db, state } = await fixture(page, { rows: [row('onedrive', 'O1', '처음 글')] });
    await openPhotos(page); await openInfo(page, 'O1');
    await line(page).getByRole('button').click(); await expect(area(page)).toHaveValue('처음 글');
    db.fail = true; await area(page).fill('고친 글');
    await viewer(page).locator('[data-diary-viewer-strip]').evaluate(el => { el.scrollLeft = el.clientWidth; });
    await expect(page.locator('.kptu-notice')).toContainText('설명을 저장하지 못했어요');
    await expect(line(page).getByRole('button', { name: '설명 추가' })).toBeVisible();
    db.fail = false;
    await viewer(page).locator('[data-diary-viewer-strip]').evaluate(el => { el.scrollLeft = 0; });
    await expect(area(page)).toHaveValue('고친 글');
    await area(page).click(); await area(page).press('Control+Enter');
    await expect(line(page).getByRole('button')).toHaveText('고친 글'); await expect(page.locator('.kptu-notice')).toHaveText(/^설명을 저장했어요/); expect(db.rows.map(r => r.body)).toEqual(['고친 글']);
    // 비우면 삭제, [되돌리기].
    await line(page).getByRole('button').click(); await area(page).fill(''); await area(page).press('Control+Enter');
    await expect(page.locator('.kptu-notice')).toContainText('설명을 삭제했어요'); expect(db.rows).toEqual([]);
    await page.locator('.kptu-notice').getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => db.rows.map(r => r.body)).toEqual(['고친 글']);
    expect(state.errors).toEqual([]);
  });

  test('여러 장 선택 › 메뉴 › 설명 붙이기, 거르기 상자 글자는 상자 안', async ({ page }) => {
    const { db, state } = await fixture(page, { rows: [row('onedrive', 'O2', '앞 글')] });
    await openPhotos(page);
    await holdCell(page, cell(page, 'O1')); await cell(page, 'O2').click();
    await root(page).locator('[data-photos-act-more]').click();
    await page.locator('#photoBarMenu').getByRole('button', { name: '설명 붙이기', exact: true }).click();
    const s = page.locator('#photoDescDialog');
    await expect(s.locator('[data-pd-title]')).toHaveText('설명 붙이기 · 2장'); await expect(s.locator('[data-pd-word]').first()).toHaveText('앞');
    await s.locator('[data-pd-text]').fill('가상 모임'); await s.locator('[data-pd-save]').click(); await expect(s).toBeHidden();
    expect(db.rows.map(r => [r.item_key, r.body]).sort()).toEqual([['O1', '가상 모임'], ['O2', '앞 글 가상 모임']]);
    await expect(root(page).locator('[data-photos-sel]')).toBeHidden();
    const f = page.locator('[data-photos-filter]:visible');
    await f.selectOption({ label: '★ 별표' });
    expect(await f.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const box = await f.boundingBox(), more = await page.locator('[data-photos-head-more]:visible').boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(more.x + 1); expect(more.x + more.width).toBeLessThanOrEqual(width);
    await shot(page, 'filter');
    expect(state.errors).toEqual([]);
  });
});

test.describe('폰 앱', () => {
  test.use({ viewport: { width: 412, height: 915 }, userAgent: ANDROID, hasTouch: true, isMobile: true });
  test('폰에서 쓴 글이 폰·원드라이브에 다 있는 사진 한 장에 보이고, 폰에만 있는 사진에도 적는다', async ({ page }) => {
    // 폰만 보던 때 폰 사진 번호 7로 쓴 글(그 뒤 번호가 9로 바뀜) — 이름·크기 지문으로 잇는다.
    const { db, state } = await fixture(page, { app: true, rows: [row('phone', 'ms:7', '폰에서 쓴 글', { photo_sigs: [sig('IMG_9.jpg', 999)], taken_day: '2026-10-26' })] });
    await openPhotos(page); await openInfo(page, 'O3');
    await expect(line(page).getByRole('button')).toHaveText('폰에서 쓴 글');
    await line(page).getByRole('button').click(); await area(page).fill('같이 고친 글'); await area(page).press('Control+Enter');
    await expect(page.locator('.kptu-notice')).toHaveText(/^설명을 저장했어요/); expect(db.rows.map(r => [r.source, r.body])).toEqual([['onedrive', '같이 고친 글']]);
    expect(db.rows[0].photo_sigs).toEqual([sig('IMG_9.jpg', 999)]);
    await viewer(page).locator('[data-diary-viewer-close]').click(); await openInfo(page, 'ph:1');
    await line(page).getByRole('button').click(); await area(page).fill('폰 사진 글'); await area(page).press('Control+Enter');
    await expect.poll(() => db.rows.map(r => r.item_key)).toEqual(['O3', 'ms:1']);
    expect(state.errors).toEqual([]);
  });
});

test.describe('PC 1280 둘레', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test('표가 아직 없는 서버: 원드라이브 사진에는 설명 줄도 메뉴도 없다', async ({ page }) => {
    const { state } = await fixture(page, { missing: true });
    await openPhotos(page); await openInfo(page, 'O1');
    await expect(info(page).locator('dt').filter({ hasText: '파일' })).toBeVisible(); await expect(line(page)).toHaveCount(0);
    expect(state.errors).toEqual([]);
  });
  test('답이 늦어도 정보 칸은 한 번에 그린다, 쓰는 동안 다시 그려도 글 칸은 그대로', async ({ page }) => {
    const { db, state } = await fixture(page, { rows: [row('onedrive', 'O1', '늦은 글')] });
    db.slow = 800;
    await openPhotos(page); await cell(page, 'O1').click();
    await info(page).evaluate(el => { window.__first = []; new MutationObserver(() => { if (el.children.length && !('stripWait' in el.dataset)) window.__first.push(el.children[0].textContent); }).observe(el, { childList: true }); });
    await viewer(page).locator('.diary-viewer-actions [data-strip-act="more"]').click(); await page.locator('#photoBarMenu').getByRole('button', { name: '정보', exact: true }).click();
    await expect(line(page).getByRole('button')).toHaveText('늦은 글');
    expect(new Set(await page.evaluate(() => window.__first))).toEqual(new Set(['설명']));
    await line(page).getByRole('button').click(); await area(page).fill('쓰는 중');
    const same = await area(page).evaluateHandle(el => el);
    await page.evaluate(() => import('./photo-strip.js').then(m => { m.photoStripPlantsChanged(); m.photoStripWordsChanged(); m.photoStripRefresh(); }));
    await expect(area(page)).toBeFocused(); expect(await area(page).evaluate((el, was) => el === was, same)).toBe(true); await expect(area(page)).toHaveValue('쓰는 중');
    expect(state.errors).toEqual([]);
  });
});
