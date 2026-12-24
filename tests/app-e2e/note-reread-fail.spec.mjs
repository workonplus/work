// 노트 화면에 다시 들어올 때 목록 읽기가 실패하면: 보던 목록을 비우지 않고 그대로 두고 한 줄로 알린다. 다음에 들어올 때 다시 읽는다.
// (전에는 보던 목록이 '노트를 불러오지 못했어요' 한 줄로 바뀌었다.) 처음 읽기가 실패하면 전처럼 그 한 줄과 [다시 시도]. 합성 노트만.
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {chooseBasketKind, openForget} from './helpers/basket-kind.mjs';
import {pickBasketView} from './helpers/forget-view.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', ID = 'b5100000-0000-4000-8000-000000000001', at = '2026-10-05T01:00:00Z';
const p = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
for (const width of [412, 1280]) test(`다시 들어올 때 읽기 실패: 보던 노트 목록 그대로 + 한 줄 알림, 다음에 다시 읽는다 (${width})`, async ({page}) => {
  await page.setViewportSize({width, height: 860});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const note = {id: ID, workspace_id: 'w', kind: 'note', title: '가상 준비 노트', raw_text: '머리 글', occurred_at: at, created_at: at, updated_at: at, ai_export_allowed: true, attachments: [], metadata: {}, parent_note_id: null, deleted_at: null,
    doc: {v: 'ed1', doc: {type: 'doc', content: [p('머리 글')]}}};
  let fail = false, reads = 0;
  await openHome(page, {});
  await page.route(`${SB}/rest/v1/app_notes**`, r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    if (req.method() !== 'GET') return r.fallback();
    reads++;
    if (fail) return r.fulfill({status: 500, json: {message: '가상 실패'}});
    return r.fulfill({json: q.get('kind') && q.get('kind') !== 'eq.note' ? [] : [structuredClone(note)]});
  });
  await openForget(page); await expect(page.locator('#basketView')).toBeVisible();
  await pickBasketView(page, 'unclassified'); await chooseBasketKind(page, 'note');
  const row = page.locator(`[data-note-row="${ID}"]`).first();
  await expect(row).toBeVisible();
  await page.evaluate(() => { window.KPTURouter.go('home', {source: 'menu'}); }); // 메뉴로 옮김 = 칸 하나(뒤로가기로 돌아온다)
  await expect(page.locator('#basketView')).toBeHidden();
  fail = true; const before = reads;
  await page.goBack();
  await expect(page.locator('#basketView')).toBeVisible();
  await expect.poll(() => reads).toBeGreaterThan(before);
  await expect(page.getByText('노트를 새로 읽지 못했어요. 보던 목록은 그대로예요.')).toBeVisible();
  await expect(row).toBeVisible();
  await expect(page.locator('#basketView')).not.toContainText('노트를 불러오지 못했어요');
  // 다음에 들어오면 다시 읽고, 바뀐 제목이 보인다.
  fail = false; note.title = '가상 고친 제목'; note.updated_at = '2026-10-06T01:00:00Z';
  await page.evaluate(() => { window.KPTURouter.go('home', {source: 'menu'}); }); // 메뉴로 옮김 = 칸 하나(뒤로가기로 돌아온다)
  await page.goBack();
  await expect(row).toContainText('가상 고친 제목');
  expect(errors).toEqual([]);
});
