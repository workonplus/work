// TRASH-저장한글(요청 #3636 4단계) + UI-바로반영(요청 #3885): 저장한 글(직접 넣은 글) [삭제] = 묻지 않고 휴지통으로('글을 휴지통으로 옮겼어요 · [되돌리기]'),
// 폴더 나무 맨 아래 '휴지통 N' → 공용 휴지통 창(조직 기록 휴지통과 같은 줄: 이름·지운 날·↶ 되살리기·영구 삭제), 머리 [휴지통 비우기]·PC 우클릭 [휴지통 비우기](C15).
// 지우기는 서버를 기다리지 않는다(느린 서버에서도 줄이 곧바로 빠짐), 서버가 거절하면 줄이 다시 보이고 '저장하지 못했어요'.
// 읽을 거리에서 저장한 글(원래 글 연결)의 [삭제]는 휴지통이 아니라 저장 끄기 그대로(이 시험은 직접 넣은 글만). 서버는 시험 안의 가짜. 글·주소는 모두 합성.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { clickSheetSub, navClick } from './helpers/shell-navigation.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { finger, openRowMenuOn } from './helpers/finger.mjs';
import { readingTrashRoutes, toTrash } from './helpers/reading-trash-server.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const A = 'a6900000-0000-4000-8000-000000000001', B = 'a6900000-0000-4000-8000-000000000002', C = 'a6900000-0000-4000-8000-000000000003';
const row = (id, title, day) => ({ id, workspace_id: 'w', url: `https://example.test/${id.slice(-1)}`, title, site: 'example.test', saved_at: `2026-12-${day}T01:00:00Z`, read_at: '2026-12-10T02:00:00Z',
  body_state: 'ok', body_at: '2026-12-10T01:00:10Z', business_area_id: null, updated_at: '2026-12-10T01:00:10Z', body: '합성 본문이에요.' });

async function server(page) {
  const s = { rows: [row(A, '합성 글 하나', '11'), row(B, '합성 글 둘', '10'), row(C, '합성 글 셋', '09')], deletes: [], deleteHold: null, deleteFail: false };
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_reading_items', async route => {
    const req = route.request(), u = new URL(req.url()), method = req.method();
    const id = (u.searchParams.get('id') || '').replace(/^eq\./, '');
    const pick = r => { const { workspace_id, body, ...rest } = r; return (u.searchParams.get('select') || '').includes('body') ? { ...rest, body } : rest; };
    if (method === 'DELETE') {
      if (s.deleteHold) await s.deleteHold; // 요청 3885: 느린 서버 흉내
      if (s.deleteFail) return route.fulfill({ status: 403, json: { code: '42501', message: 'permission denied' } });
      s.deletes.push({ id, ws: u.searchParams.get('workspace_id'), prefer: req.headers().prefer || '' });
      toTrash(s, id); // 서버 삭제 가로채기 흉내: 행은 휴지통으로(목록에서 빠짐), 돌려받는 줄은 없다.
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'PATCH') { const r = s.rows.find(x => x.id === id); if (r) Object.assign(r, req.postDataJSON()); return route.fulfill({ json: r ? [pick(r)] : [] }); }
    return route.fulfill({ json: (id ? s.rows.filter(x => x.id === id) : [...s.rows].sort((x, y) => y.saved_at.localeCompare(x.saved_at))).map(pick) });
  });
  await readingTrashRoutes(page, s);
  return s;
}

async function openReading(page, width) {
  await page.setViewportSize({ width, height: 860 });
  if (width <= 760) await finger(page);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  let s = null;
  await openHome(page, { beforeLoad: async () => { s = await server(page); } }); // 이 시험의 가짜 서버가 기본 응답보다 먼저
  if (width <= 760) { await page.locator('#mobileMenuTab').click(); await clickSheetSub(page, 'reading'); }
  else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '저장한 글', exact: true }));
  await expect(page.locator('#readingView')).toBeVisible();
  await list(page).locator('.rd-switch [data-filter-value="all"]').click();
  await expect(rows(page)).toHaveCount(3);
  return { s, errors };
}
const list = page => page.locator('#readingView [data-rd-list]');
const rows = page => list(page).locator('.rd-row[data-rd-open]');
const rdRow = (page, id) => list(page).locator(`.rd-row[data-rd-open="${id}"]`);
const treeTrash = page => list(page).locator('[data-rd-ftree] .ft-trash');
const sheet = page => page.locator('[data-reading-trash-sheet]');
const undoText = page => page.locator('[data-undo-notice] [data-undo-text]');
async function deleteRow(page, id) {
  await openRowMenuOn(list(page).locator(`.rd-row[data-rd-pick="${id}"]`), '[data-rd-more]');
  await page.locator('#rdRowMenu [data-rd-act="delete"]').click();
}

for (const width of [1280, 412]) test.describe(`${width}`, () => {
  if (width <= 760) test.use({ hasTouch: true }); // 폰: 손가락(CDP 터치 입력 — tap)
  test(`TRASH-저장한글 ${width}: [삭제]는 묻지 않고 휴지통으로 → 나무 맨 아래 '휴지통 1' → 창에서 되살리면 제자리, 다시 지우고 비우기는 확인 뒤 영구 삭제`, async ({ page }) => {
    const press = l => (width <= 760 ? l.tap() : l.click());
    const { s, errors } = await openReading(page, width);
    // 처음 그릴 때부터 나무 맨 아래 '휴지통' 줄이 있다(건수 0).
    await expect(treeTrash(page).locator('.ft-name')).toHaveText('휴지통');
    await expect(treeTrash(page).locator('.ft-num')).toHaveText('0');
    // 1) 지우기: 묻지 않고 휴지통으로, 되돌리기 알림, 나무 '휴지통 1'.
    await deleteRow(page, A);
    await expect(page.locator('.kptu-ask')).toHaveCount(0);
    await expect(undoText(page)).toHaveText('글을 휴지통으로 옮겼어요.');
    await expect(rdRow(page, A)).toHaveCount(0);
    await expect(rows(page)).toHaveCount(2);
    await expect.poll(() => s.deletes).toEqual([{ id: A, ws: 'eq.w', prefer: 'return=minimal' }]);
    await expect(treeTrash(page).locator('.ft-num')).toHaveText('1');
    // 2) 휴지통 창: 공용 줄 하나(제목·지운 날), 머리 '휴지통 1' + [휴지통 비우기], 30일 안내 한 줄.
    await press(treeTrash(page).locator('[data-rd-trash]'));
    await expect(sheet(page)).toBeVisible();
    const trashRows = sheet(page).locator('[data-tr-row]');
    await expect(trashRows).toHaveCount(1);
    await expect(trashRows.first().locator('.tr-name')).toHaveText('합성 글 하나');
    await expect(trashRows.first().locator('.tr-day')).toHaveText(/2026/);
    await expect(sheet(page).locator('#rdtTitle')).toHaveText('휴지통 1');
    await expect(sheet(page).locator('[data-tr-auto]')).toHaveText('30일 지나면 저절로 삭제돼요');
    await expect(sheet(page).getByRole('button', { name: '휴지통 비우기' })).toBeVisible();
    // 3) 되살리기 → 창에서 빠지고, 닫으면 목록 제자리(저장한 날 차례)·나무 '휴지통 0'.
    await press(trashRows.first().locator('[data-tr-restore]'));
    await expect(sheet(page).locator('[data-nxt-empty]')).toHaveText('휴지통 비어 있음');
    expect(s.trashRpc.filter(r => r.fn === 'app_trash_restore')).toEqual([{ fn: 'app_trash_restore', kind: 'reading', id: A }]);
    await press(sheet(page).locator('[data-rdt-close]'));
    await expect(sheet(page)).toBeHidden();
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).first()).toHaveAttribute('data-rd-open', A);
    await expect(treeTrash(page).locator('.ft-num')).toHaveText('0');
    // 4) 다시 지우고 [휴지통 비우기]: 확인('되돌릴 수 없어요')을 취소하면 그대로, 확인하면 모두 영구 삭제.
    await deleteRow(page, A);
    await expect(rdRow(page, A)).toHaveCount(0);
    await expect(treeTrash(page).locator('.ft-num')).toHaveText('1');
    await press(treeTrash(page).locator('[data-rd-trash]'));
    await press(sheet(page).getByRole('button', { name: '휴지통 비우기' }));
    expect(await answerAsk(page, false)).toBe('휴지통의 글 1개를 영구 삭제할까요?');
    await expect(sheet(page).locator('[data-tr-row]')).toHaveCount(1);
    expect(s.trashRpc.filter(r => r.fn === 'app_trash_purge')).toEqual([]);
    await press(sheet(page).getByRole('button', { name: '휴지통 비우기' }));
    await answerAsk(page, true);
    await expect(sheet(page).locator('[data-nxt-empty]')).toHaveText('휴지통 비어 있음');
    expect(s.trashRpc.filter(r => r.fn === 'app_trash_purge')).toEqual([{ fn: 'app_trash_purge', kind: 'reading', id: A }]);
    await press(sheet(page).locator('[data-rdt-close]'));
    await expect(treeTrash(page).locator('.ft-num')).toHaveText('0');
    await expect(rows(page)).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
});

test('TRASH-저장한글 1280: [되돌리기] 알림으로 곧바로 되살리고, 나무 휴지통 줄 우클릭 = [휴지통 비우기] 한 줄(C15)', async ({ page }) => {
  const { s, errors } = await openReading(page, 1280);
  await deleteRow(page, B);
  await expect(undoText(page)).toHaveText('글을 휴지통으로 옮겼어요.');
  await expect.poll(() => s.trash.map(r => r.id)).toEqual([B]);
  await page.locator('[data-undo-notice]').getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => s.trash.length).toBe(0);
  await expect(rdRow(page, B)).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  // C15: 나무 '휴지통' 줄 우클릭 = [휴지통 비우기] 한 줄(공용 줄 메뉴).
  await deleteRow(page, C);
  await expect(treeTrash(page).locator('.ft-num')).toHaveText('1');
  await treeTrash(page).click({ button: 'right' });
  await expect(page.locator('#rowMenu')).toBeVisible();
  expect(await page.locator('#rowMenu [data-row-item]').allInnerTexts()).toEqual(['휴지통 비우기']);
  await page.locator('#rowMenu [data-row-item="trash-empty"]').click();
  expect(await answerAsk(page, true)).toBe('휴지통의 글 1개를 영구 삭제할까요?');
  await expect.poll(() => s.trashRpc.filter(r => r.fn === 'app_trash_purge').map(r => r.id)).toEqual([C]);
  expect(errors).toEqual([]);
});

// 요청 3885(UI-바로반영): 지우기는 서버 답을 기다리지 않고 줄을 곧바로 빼고 되돌리기 알림을 먼저 보인다. 서버가 거절하면 그 줄이 다시 나타나고 '저장하지 못했어요'.
test('UI-바로반영 1280: 저장한 글 [삭제] — 느린 서버에서도 줄이 곧바로 빠지고, 거절하면 다시 보인다(고른 여러 줄은 row-swipe-more.spec)', async ({ page }) => {
  const { s, errors } = await openReading(page, 1280);
  let release; s.deleteHold = new Promise(r => { release = r; });
  await deleteRow(page, A);
  await expect(rdRow(page, A)).toHaveCount(0, { timeout: 1500 });
  await expect(undoText(page)).toHaveText('글을 휴지통으로 옮겼어요.');
  expect(s.trash).toEqual([]); // 서버는 아직
  release(); s.deleteHold = null;
  await expect.poll(() => s.trash.length).toBe(1);
  await expect(rdRow(page, A)).toHaveCount(0);
  // 거절: 줄이 다시 나타나고 알림.
  s.deleteFail = true;
  await deleteRow(page, B);
  await expect(page.getByText('저장하지 못했어요')).toBeVisible();
  await expect(rdRow(page, B)).toHaveCount(1);
  expect(s.trash.map(r => r.id)).toEqual([A]);
  expect(errors).toEqual([]);
});
