// SUMMARY-원자료칩: 요약 노트 본문 맨 위에 원자료를 '파일 아이콘 + 파일 이름' 칩으로 — 새 요약·옛 요약 모두(칩은 노트의 원자료 연결 값에서 읽을 때 그려진다). 칩을 누르면 그 자료가 열린다.
// 원자료가 지워졌으면 점선 칩 '원자료를 찾을 수 없어요'(누를 수 없음), 연결 값이 없는 옛 요약은 안내 글 '원자료가 연결되어 있지 않아요'(칩 없음), 일반 노트에는 칩 자리가 없다.
// 다른 작업공간의 자료 id는 서버(RLS + workspace_id 조건)가 빈 결과를 돌려주므로 '찾을 수 없어요'가 된다(가짜 서버가 그 모양을 흉내). 합성 자료만. 폰 412·PC 1280.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind, openForget } from './helpers/basket-kind.mjs';
import { pickBasketView } from './helpers/forget-view.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const D = 'c1000000-0000-4000-8000-0000000000d1', D_GONE = 'c1000000-0000-4000-8000-0000000000d2', D_OTHER = 'c1000000-0000-4000-8000-0000000000d3';
const N_AI = 'c1000000-0000-4000-8000-000000000021', N_GONE = 'c1000000-0000-4000-8000-000000000022', N_OTHER = 'c1000000-0000-4000-8000-000000000023', N_OLD = 'c1000000-0000-4000-8000-000000000024', N_PLAIN = 'c1000000-0000-4000-8000-000000000025', N_LONG = 'c1000000-0000-4000-8000-000000000026', D_LONG = 'c1000000-0000-4000-8000-0000000000d4';
const mk = (id, title, extra = {}) => ({id, kind: 'note', title, raw_text: `${title} 본문`, occurred_at: '2026-12-03T01:00:00Z', updated_at: '2026-12-03T01:00:00Z', ai_export_allowed: true, attachments: [], metadata: {}, ...extra});
const notes = [
  mk(N_AI, '[요약]예시 자료', {metadata: {markdown: true, summary: {doc: D, by: 'ai', name: '예시 자료'}}}),
  mk(N_GONE, '[요약]지워진 자료', {metadata: {summary: {doc: D_GONE, by: 'user', name: '지워진 자료'}}}),
  mk(N_OTHER, '[요약]남의 작업공간 자료', {metadata: {summary: {doc: D_OTHER, by: 'ai', name: '남의 자료'}}}),
  mk(N_OLD, '[요약]연결 없는 옛 요약', {metadata: {summary: {by: 'ai'}}}),
  mk(N_LONG, '[요약]긴 이름', {metadata: {summary: {doc: D_LONG, by: 'ai', name: '아주 긴 이름의 가상 원자료 파일 ' + '이름이 끝없이 이어지는 보고서 '.repeat(8) + '최종본.hwpx'}}}),
  mk(N_PLAIN, '그냥 노트'),
];

async function fixture(page, {delay = 0} = {}) {
  const errors = [], docQueries = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page, {});
  await page.route(SB + '/rest/v1/app_note_folders**', r => r.request().method() === 'GET' ? r.fulfill({json: []}) : r.fulfill({status: 403, json: {}}));
  await page.route(SB + '/rest/v1/app_notes**', r => r.request().method() === 'GET' ? r.fulfill({json: new URL(r.request().url()).searchParams.get('kind') === 'eq.note' ? notes : []}) : r.fulfill({status: 403, json: {}}));
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({json: []}) : r.fallback());
  // 자료 표: 이 작업공간 소유의 자료 D만 돌려준다. 그 밖의 id(지워진 자료·남의 작업공간 자료)는 빈 결과(서버 소유자 검사).
  await page.route(SB + '/rest/v1/app_documents?**', async r => {
    const u = new URL(r.request().url()), id = (u.searchParams.get('id') || '').replace('eq.', '');
    if (!id) return r.fallback();
    docQueries.push({id, ws: u.searchParams.get('workspace_id')});
    if (delay) await new Promise(res => setTimeout(res, delay));
    return r.fulfill({json: id === D || id === D_LONG ? [{id}] : []});
  });
  return {errors, docQueries};
}
async function openNote(page, id) {
  await openForget(page);
  await pickBasketView(page, 'unclassified');
  await chooseBasketKind(page, 'note');
  await page.locator(`[data-note-row="${id}"]`).first().click();
  return page.locator('[data-note-detail]');
}
const top = async (detail, sel) => { const b = await detail.locator(sel).first().boundingBox(); expect(b, sel).not.toBeNull(); return b; };

for (const [name, size] of [['PC 1280', {width: 1280, height: 800}], ['폰 412', {width: 412, height: 800}]]) {
  test.describe(name, () => {
    test.use({viewport: size});

    test('새 요약: 본문 맨 위에 아이콘+이름 칩 · 칩을 누르면 자료실에서 그 자료가 열린다', async ({page}) => {
      const {errors, docQueries} = await fixture(page);
      const detail = await openNote(page, N_AI);
      const line = detail.locator('[data-note-summary-source]');
      await expect(line).toBeVisible();
      const chip = line.locator('[data-note-source-chip]');
      await expect(chip).toHaveCount(1);
      await expect(chip.locator('[data-note-source-line]')).toHaveText('예시 자료'); // 이름만(앞말 없음)
      await expect(chip.locator('svg')).toHaveCount(1); // 파일 아이콘
      const l = await top(detail, '[data-note-summary-source]'), text = await top(detail, '[data-basket-read-text]');
      expect(l.y + l.height).toBeLessThanOrEqual(text.y + 1); // 줄은 글 위
      await chip.click(); // 칩 자체가 버튼
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('library');
      // 서버에 보낸 것은 자료 id 조건과 이 작업공간 조건뿐(자료 내용·주소 아님)
      expect(docQueries.every(q => q.id && q.ws)).toBe(true);
      expect(errors).toEqual([]);
    });

    test('다른 화면에 갔다가 노트를 다시 열어도 같은 칩(저장된 글이 아니라 연결 값에서 그려진다)', async ({page}) => {
      const {errors} = await fixture(page);
      let detail = await openNote(page, N_AI);
      await expect(detail.locator('[data-note-source-line]')).toHaveText('예시 자료');
      await page.evaluate(() => window.KPTURouter.go('home'));
      detail = await openNote(page, N_AI);
      await expect(detail.locator('[data-note-source-line]')).toHaveText('예시 자료');
      expect(errors).toEqual([]);
    });

    test('원자료가 지워졌거나 다른 작업공간 자료면 열리지 않고 점선 칩 안내', async ({page}) => {
      const {errors} = await fixture(page);
      for (const id of [N_GONE, N_OTHER]) {
        const detail = await openNote(page, id);
        await expect(detail.locator('[data-note-source-line]')).toHaveText('원자료를 찾을 수 없어요');
        const gone = detail.locator('[data-note-source-chip]');
        await expect(gone).toHaveCount(1);
        await expect(gone).toHaveClass(/is-gone/);
        expect(await gone.evaluate(e => getComputedStyle(e).borderTopStyle)).toBe('dashed'); // 점선 칩
        await expect(detail.locator('[data-note-summary-open]')).toHaveCount(0); // 누를 수 없음
        await page.evaluate(() => window.KPTURouter.go('home'));
      }
      expect(await page.evaluate(() => window.KPTURouter.current)).not.toBe('library');
      expect(errors).toEqual([]);
    });

    test('연결 값이 없는 옛 요약은 안내 한 줄 · 일반 노트에는 줄이 없다', async ({page}) => {
      const {errors} = await fixture(page);
      let detail = await openNote(page, N_OLD);
      await expect(detail.locator('[data-note-source-line]')).toHaveText('원자료가 연결되어 있지 않아요');
      await expect(detail.locator('[data-note-source-chip]')).toHaveCount(0); // 칩 없음, 안내 글만
      await expect(detail.locator('[data-note-summary-open]')).toHaveCount(0);
      await page.evaluate(() => window.KPTURouter.go('home'));
      detail = await openNote(page, N_PLAIN);
      await expect(detail.locator('[data-note-summary-source]')).toBeHidden();
      expect(errors).toEqual([]);
    });

    test('자료 확인이 늦어도 글 자리가 밀리지 않는다(확인 중에는 자리만 잡고 가림 → 한 번에 최종 모양)', async ({page}) => {
      const {errors} = await fixture(page, {delay: 700});
      const detail = await openNote(page, N_AI);
      const line = detail.locator('[data-note-summary-source]');
      await expect(line).toHaveClass(/is-pending/);
      const before = await top(detail, '[data-basket-read-text]');
      await expect(line).not.toHaveClass(/is-pending/, {timeout: 5000});
      await expect(line.locator('[data-note-source-line]')).toHaveText('예시 자료');
      const after = await top(detail, '[data-basket-read-text]');
      expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
      expect(errors).toEqual([]);
    });
    test('칩: 이름이 길면 한 줄 말줄임 · 칩이 화면 폭을 넘지 않고 높이는 공용 칩 값', async ({page}) => {
      const {errors} = await fixture(page);
      const detail = await openNote(page, N_LONG);
      const chip = detail.locator('[data-note-source-chip]');
      await expect(chip).toBeVisible();
      const box = await chip.boundingBox(), vw = page.viewportSize().width;
      expect(box.x + box.width).toBeLessThanOrEqual(vw);
      const name = chip.locator('[data-note-source-line]');
      expect(await name.evaluate(e => e.scrollWidth > e.clientWidth && getComputedStyle(e).textOverflow === 'ellipsis')).toBe(true);
      expect(await chip.evaluate(e => e.getBoundingClientRect().height)).toBe(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ds-compact-height-sm'))));
      expect(await detail.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true); // 가로로 넘치지 않음
      expect(errors).toEqual([]);
    });

    test('원자료 확인이 끝나도 칩 버튼은 그대로다(새로 만들면 키보드 초점이 사라진다)', async ({page}) => {
      const {errors} = await fixture(page, {delay: 800});
      const detail = await openNote(page, N_AI);
      const chip = detail.locator('[data-note-source-chip]');
      await expect(detail.locator('[data-note-summary-source].is-pending')).toHaveCount(1);
      const before = await chip.elementHandle();
      await expect(chip).toBeVisible();
      expect(await before.evaluate(el => el.isConnected)).toBe(true);
      expect(errors).toEqual([]);
    });

    test('칩은 키보드로 열린다(Tab → Enter)', async ({page}) => {
      const {errors} = await fixture(page);
      const detail = await openNote(page, N_AI);
      const chip = detail.locator('[data-note-source-chip]');
      await expect(chip).toBeVisible(); // 원자료 확인 중에는 자리만 잡고 가려져 있어 초점을 받을 수 없다
      await chip.focus();
      await expect(chip).toBeFocused();
      await page.keyboard.press('Enter');
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('library');
      expect(errors).toEqual([]);
    });
  });
}
