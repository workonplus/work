import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { openNoteFolderMenu, enterNoteFolder } from './helpers/note-row-menu.mjs';
// NTP 노트 속성 ②(요청 #3640, 설계 docs/design/note-properties.md 2절·7절 ②, 사용자 결정 2026-12-11 '추천안 그대로'):
// 폴더 ⋯ [속성 칸…] 창에서 칸을 만들면(서버 함수 app_note_folder_set_props_def) 그 폴더 노트를 열 때 정보 줄 아래 속성 줄에 보이고,
// 값을 고치면 읽은 판(updated_at) 조건으로 바로 저장, 다시 열어도 같은 값(서버). 그사이 바뀐 노트는 거절 → 원래 값으로.
// 하위 폴더는 위 폴더 칸을 물려받고, 다른 폴더 칸 값(숨은 값)은 보이지 않는다(지우지도 않음). 폰 412·PC 1280. 자료는 모두 가짜(네트워크 없음).
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DAY = 'p_day00001', MONEY = 'p_money001';
async function fixture(page, width, { defs = {}, props = {}, patchMs = 0 } = {}) {
  await page.setViewportSize({ width, height: width > 900 ? 800 : 900 });
  const errors = [], patches = [], rpc = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const row = (id, title, folder, at) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title + ' 본문', occurred_at: at, created_at: at, updated_at: at, archived_at: null,
    ai_export_allowed: true, attachments: [], metadata: { folder_id: folder }, doc: null, tags: [], props: props[id] ?? null });
  const rows = [row('n1', '가 노트', U(1), '2026-10-16T01:00:00Z'), row('n2', '나 노트', U(2), '2026-10-15T01:00:00Z'), row('n3', '다 노트', U(3), '2026-10-14T01:00:00Z')];
  const mk = (n, name, parent = null) => ({ id: U(n), workspace_id: 'w', parent_id: parent, name, sort_order: n * 1024, created_at: `2026-10-0${n}T00:00:00Z`, color: null, note_sort: null, props_def: defs[n] ?? null, table_view: null });
  const folders = [mk(1, '갑 폴더'), mk(2, '을 폴더', U(1)), mk(3, '병 폴더')];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams, id = (q.get('id') || '').replace(/^eq\./, '');
    if (req.method() === 'PATCH') {
      const body = req.postDataJSON(), hit = rows.find(n => n.id === id);
      patches.push({ id, version: (q.get('updated_at') || '').replace(/^eq\./, ''), body });
      if (!hit || (q.get('updated_at') && 'eq.' + hit.updated_at !== q.get('updated_at'))) return r.fulfill({ json: [] });
      Object.assign(hit, structuredClone(body)); const out = structuredClone(hit);
      if (patchMs) await new Promise(res => setTimeout(res, patchMs)); // 느린 저장(빠른 연속 고침 시험)
      return r.fulfill({ json: [out] });
    }
    if (req.method() !== 'GET') return r.fulfill({ status: 500, json: {} });
    if (q.get('metadata')) return r.fulfill({ json: [] });
    return r.fulfill({ json: rows.filter(n => (!q.get('kind') || 'eq.' + n.kind === q.get('kind')) && (!id || n.id === id)).map(x => structuredClone(x)) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_note_folder_set_props_def', async r => {
    const body = r.request().postDataJSON(); rpc.push(body);
    const x = folders.find(f => f.id === body.p_id); if (!x) return r.fulfill({ status: 403, json: { message: 'NOTE_FOLDER_PROPS_FORBIDDEN' } });
    x.props_def = body.p_def; return r.fulfill({ json: { ok: true, id: body.p_id, props_def: body.p_def } });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => r.fulfill({ json: [] }));
  await page.route(SB + '/rest/v1/rpc/app_search_records', r => r.fulfill({ json: { words: [], groups: [] } }));
  const show = async () => {
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
    await page.waitForFunction(() => window.KPTURouter?.go); await page.evaluate(() => window.KPTURouter.go('basket'));
    await chooseBasketKind(page, 'note'); await expect(page.locator('[data-nx-count]')).toHaveText(`노트 · ${rows.length}`);
    await expect(page.locator('[data-nx-trash-item] .ft-num')).toHaveCount(1);
  };
  await show();
  return { rows, folders, patches, rpc, errors, show };
}
const more = (page, id) => ({ click: () => openNoteFolderMenu(page, id, { root: '[data-nx-tree], #noteRows', menu: false }), tap: () => openNoteFolderMenu(page, id, { root: '[data-nx-tree], #noteRows', tap: true, menu: false }) });
const editor = page => page.locator('#notePropsSheet, #notePropsPanel');
async function openEditor(page, id) {
  await more(page, id).click();
  await page.locator('#noteDocMenu [data-nx-props]').click();
  await expect(editor(page)).toBeVisible();
}
async function closeEditor(page) { await page.keyboard.press('Escape'); await expect(editor(page)).toHaveCount(0); }
const openNote = async (page, id) => { await page.locator(`[data-note-row="${id}"]`).first().click(); await expect(page.locator('[data-note-detail] [data-note-meta]')).toBeVisible(); };
const propsBox = page => page.locator('[data-note-detail] [data-note-props]');
// 저장 뒤 창이 다시 그려질 때까지(바쁨 표시가 풀리고 줄 차례가 그 값) 기다린 뒤에야 줄 자리를 잰다 — 다시 그리는 중에 재면 떨어진 줄을 읽는다.
const settled = async (page, ids) => {
  await expect(editor(page).locator('[data-np-ed-body][aria-busy]')).toHaveCount(0);
  await expect(editor(page).locator('[data-np-ed-row]')).toHaveCount(ids.length);
  await expect.poll(() => editor(page).locator('[data-np-ed-row]').evaluateAll(els => els.map(el => el.dataset.npEdRow))).toEqual(ids);
};
const noOverflow = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

for (const width of [412, 1280]) {
  test(`폴더 [속성 칸…]으로 칸을 만들면 노트에 보이고, 값을 고치면 서버에 바로 저장·다시 열어도 같음 (${width})`, async ({ page }) => {
    const f = await fixture(page, width);
    await openEditor(page, U(3));
    await expect(editor(page)).toContainText('속성 칸 없음');
    // [+ 속성] 날짜 → 이름 '회의일'
    await editor(page).locator('[data-np-ed-add="date"]').click();
    await expect.poll(() => f.rpc.length).toBe(1);
    expect(f.rpc[0].p_def).toHaveLength(1);
    expect(f.rpc[0].p_def[0]).toMatchObject({ name: '날짜', type: 'date' });
    // 앱은 저장 중(aria-busy)에는 다음 [+ 속성] 누름을 받지 않는다 → 저장이 끝나 다시 그려진 뒤에 이름을 고친다.
    await settled(page, [f.rpc[0].p_def[0].id]);
    const nameIn = editor(page).locator('[data-np-ed-name]').first();
    await expect(nameIn).toBeFocused();
    await nameIn.fill('회의일'); await nameIn.press('Enter');
    await expect.poll(() => f.folders[2].props_def?.[0]?.name).toBe('회의일');
    // 상태(세 묶음 틀): 이름 저장이 끝나 다시 그려진 뒤(바쁨 표시가 풀린 뒤)에 누른다 — 저장 중 누름은 앱이 무시한다.
    await settled(page, [f.folders[2].props_def[0].id]);
    await editor(page).locator('[data-np-ed-add="status"]').click();
    await expect.poll(() => f.folders[2].props_def?.length).toBe(2);
    expect(f.folders[2].props_def[1].options.map(o => o.name)).toEqual(['할 일', '진행', '끝']);
    await noOverflow(page);
    await closeEditor(page);
    const [dayId, stateId] = f.folders[2].props_def.map(p => p.id);
    // 노트 열기: 속성 줄 두 칸
    await openNote(page, 'n3');
    const box = propsBox(page);
    await expect(box).toBeVisible();
    await expect(box.locator('.np-name')).toHaveText(['회의일', '상태']);
    const day = box.locator(`[data-np-in="${dayId}"]`);
    await day.fill('2026-12-18'); await day.dispatchEvent('change');
    await expect.poll(() => f.patches.length).toBe(1);
    expect(f.patches[0]).toMatchObject({ id: 'n3', version: '2026-10-14T01:00:00Z' });
    expect(f.patches[0].body.props).toEqual({ [dayId]: '2026-12-18' });
    expect(Object.keys(f.patches[0].body).sort()).toEqual(['props', 'updated_at']);
    const doing = f.folders[2].props_def[1].options[1].id;
    await box.locator(`[data-np-in="${stateId}"]`).selectOption(doing);
    await expect.poll(() => f.patches.length).toBe(2);
    expect(f.patches[1].body.props).toEqual({ [dayId]: '2026-12-18', [stateId]: doing });
    expect(f.patches[1].version).toBe(f.patches[0].body.updated_at); // 두 번째 저장은 첫 저장이 돌려준 판으로
    await expect(box.locator(`[data-np="${stateId}"] [data-np-tag]`)).toHaveText('진행');
    await noOverflow(page);
    // 새로 열어도 같은 값(서버에서 다시 읽음)
    await page.reload(); await f.show(); await openNote(page, 'n3');
    await expect(propsBox(page).locator(`[data-np-in="${dayId}"]`)).toHaveValue('2026-12-18');
    await expect(propsBox(page).locator(`[data-np="${stateId}"] [data-np-tag]`)).toHaveText('진행');
    expect(f.errors).toEqual([]);
  });

  test(`하위 폴더는 위 폴더 칸을 물려받고, 다른 폴더 칸 값(숨은 값)은 안 보임 · 그사이 바뀐 노트는 저장 거절 (${width})`, async ({ page }) => {
    const defs = { 1: [{ id: DAY, name: '회의일', type: 'date' }], 2: [{ id: MONEY, name: '금액', type: 'number', unit: '원' }] };
    const f = await fixture(page, width, { defs, props: { n2: { [DAY]: '2026-12-01', [MONEY]: 1200000 }, n3: { [DAY]: '2026-12-02' } } });
    await openNote(page, 'n2'); // 을 폴더(갑 폴더 안) → 회의일(물려받음) + 금액
    const box = propsBox(page);
    await expect(box.locator('.np-name')).toHaveText(['회의일', '금액']);
    await expect(box.locator(`[data-np-in="${MONEY}"]`)).toHaveValue('1,200,000');
    await expect(box.locator('.np-unit')).toHaveText('원');
    // 그사이 다른 기기에서 고침 → 거절, 원래 값으로
    f.rows[1].updated_at = '2026-10-20T00:00:00Z';
    const money = box.locator(`[data-np-in="${MONEY}"]`);
    await money.fill('3,400,000'); await money.press('Enter');
    await expect.poll(() => f.patches.length).toBe(1);
    await expect(money).toHaveValue('1,200,000');
    expect(f.rows[1].props[MONEY]).toBe(1200000);
    await expect(page.locator('#toast, #kptuNotice').first()).toContainText('그사이 바뀌었어요');
    // 병 폴더 노트: 갑 폴더 칸 값이 있어도 병 폴더에는 칸이 없으니 속성 줄 없음(값은 그대로)
    await page.reload(); await f.show(); await openNote(page, 'n3');
    await expect(propsBox(page)).toBeHidden();
    expect(f.rows[2].props).toEqual({ [DAY]: '2026-12-02' });
    // 을 폴더 칸 창: 물려받은 칸은 흐린 줄(고치기 없음), 자기 칸은 고침
    await page.reload(); await f.show();
    await more(page, U(1)).click(); await page.locator('#noteDocMenu [data-nx-enter]').click(); // 갑 폴더로 들어가면 을 폴더 줄이 보인다
    await openEditor(page, U(2));
    await expect(editor(page).locator(`[data-np-ed-inherited="${DAY}"]`)).toContainText('갑 폴더에서');
    await expect(editor(page).locator(`[data-np-ed-inherited="${DAY}"] input`)).toHaveCount(0);
    await expect(editor(page).locator(`[data-np-ed-name="${MONEY}"]`)).toHaveValue('금액');
    // 지우기 → '지운 칸 1' → 되살리기(노트 값은 그대로)
    await editor(page).locator(`[data-np-ed-remove="${MONEY}"]`).click();
    await expect.poll(() => f.folders[1].props_def[0].removed).toBe(true);
    await editor(page).locator('.np-ed-gone > summary').click();
    await editor(page).locator(`[data-np-ed-restore="${MONEY}"]`).click();
    await expect.poll(() => 'removed' in f.folders[1].props_def[0]).toBe(false);
    expect(f.rows[1].props[MONEY]).toBe(1200000);
    await noOverflow(page);
    expect(f.errors).toEqual([]);
  });
}

test('칸 차례: Alt+↓·끌기(따라오는 칩, 줄 선)로 바꾸고, Esc는 끌기 취소 (PC 1280)', async ({ page }) => {
  const A = 'p_first001', B = 'p_second01';
  const f = await fixture(page, 1280, { defs: { 3: [{ id: A, name: '첫째', type: 'text' }, { id: B, name: '둘째', type: 'check' }] } });
  await openEditor(page, U(3));
  const order = () => f.folders[2].props_def.map(p => p.id);
  await editor(page).locator(`[data-np-ed-name="${A}"]`).focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect.poll(order).toEqual([B, A]);
  await settled(page, [B, A]);
  await expect(editor(page).locator(`[data-np-ed-name="${A}"]`)).toBeFocused();
  // 끌기: 첫째(지금 둘째 줄) 손잡이를 둘째 줄 위 절반에 → 다시 [첫째, 둘째]
  const grip = await editor(page).locator(`[data-np-ed-grip="${A}"]`).boundingBox(), row = await editor(page).locator(`[data-np-ed-row="${B}"]`).boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2); await page.mouse.down();
  await page.mouse.move(row.x + 40, row.y + 4, { steps: 6 });
  await expect(page.locator('[data-drag-ghost]')).toHaveText('첫째');
  await expect(editor(page).locator(`[data-np-ed-row="${B}"]`)).toHaveClass(/np-drop-before/);
  await page.mouse.up();
  await expect.poll(order).toEqual([A, B]);
  await settled(page, [A, B]);
  await expect(page.locator('[data-drag-ghost]')).toHaveCount(0);
  // Esc = 취소: 끄는 중 Esc → 저장 없음, 창은 그대로
  const calls = f.rpc.length;
  const g2 = await editor(page).locator(`[data-np-ed-grip="${B}"]`).boundingBox(), r2 = await editor(page).locator(`[data-np-ed-row="${A}"]`).boundingBox();
  await page.mouse.move(g2.x + g2.width / 2, g2.y + g2.height / 2); await page.mouse.down();
  await page.mouse.move(r2.x + 40, r2.y + 4, { steps: 6 });
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-drag-ghost]')).toHaveCount(0);
  await page.mouse.up();
  await expect(editor(page)).toBeVisible();
  expect(f.rpc.length).toBe(calls);
  expect(order()).toEqual([A, B]);
  expect(f.errors).toEqual([]);
});

// 검증 남은 문제 1: PC 떠 있는 창(dialog.show)에서 칸 [×]로 지우면 다시 그리며 단추가 사라져 초점이 문서 바탕으로 빠졌고, Esc가 안 들었다.
// 지운 뒤 초점 = 다음 줄 이름 → 없으면 이전 줄 → 없으면 [+ 속성]. Esc = 창 닫힘, 초점은 창을 연 폴더 ⋯ 단추로.
test('칸 [×] 지운 뒤 초점은 창 안(다음 → 이전 → [+ 속성]), Esc로 닫히고 초점은 연 단추로 (PC 1280)', async ({ page }) => {
  const A = 'p_first001', B = 'p_second01', C = 'p_third001';
  const f = await fixture(page, 1280, { defs: { 3: [{ id: A, name: '첫째', type: 'text' }, { id: B, name: '둘째', type: 'check' }, { id: C, name: '셋째', type: 'number' }] } });
  await openEditor(page, U(3));
  const ed = editor(page);
  await ed.locator(`[data-np-ed-remove="${B}"]`).click(); // 가운데 → 다음 줄(셋째)
  await settled(page, [A, C]);
  await expect(ed.locator(`[data-np-ed-name="${C}"]`)).toBeFocused();
  await ed.locator(`[data-np-ed-remove="${C}"]`).click(); // 마지막 → 이전 줄(첫째)
  await settled(page, [A]);
  await expect(ed.locator(`[data-np-ed-name="${A}"]`)).toBeFocused();
  await ed.locator(`[data-np-ed-remove="${A}"]`).click(); // 하나 남은 줄 → [+ 속성] 첫 칩
  await settled(page, []);
  await expect(ed.locator('[data-np-ed-add]').first()).toBeFocused();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  await page.keyboard.press('Escape');
  await expect(ed).toHaveCount(0);
  { const dots = page.locator(`[data-nx-tree] [data-nx-folder-more="${U(3)}"]:visible, #noteRows [data-nx-folder-more="${U(3)}"]:visible`).first();
    await expect((await dots.count()) ? dots : page.locator(`[data-nx-tree] [data-nx-open="${U(3)}"]:visible, #noteRows [data-nx-open="${U(3)}"]:visible`).first()).toBeFocused(); } // 메뉴를 연 자리(⋯, 없으면 줄 이름 단추 — C11)
  expect(f.folders[2].props_def.every(p => p.removed)).toBe(true);
  expect(f.errors).toEqual([]);
});

// 검증 남은 문제 2: PC 노트 속성 줄은 칸 종류(숫자·상태·글·체크·날짜)와 상관없이 값이 같은 x에서 시작한다(이름 칸 폭 고정, 숫자도 왼쪽 맞춤).
test('PC 노트 속성 줄: 칸마다 값 시작 x가 같다 (PC 1280)', async ({ page }) => {
  const def = [{ id: 'p_num00001', name: '금액', type: 'number', unit: '원' }, { id: 'p_stat0001', name: '상태가 긴 이름입니다', type: 'status', options: [{ id: 'o1', name: '진행', color: 2, group: 'doing' }] },
    { id: 'p_text0001', name: '메모', type: 'text' }, { id: 'p_chk00001', name: '확인', type: 'check' }, { id: 'p_day00009', name: '날', type: 'date' }];
  const f = await fixture(page, 1280, { defs: { 3: def }, props: { n3: { p_num00001: 714, p_stat0001: 'o1' } } });
  await openNote(page, 'n3');
  const box = propsBox(page);
  await expect(box.locator('.np-row')).toHaveCount(def.length);
  const xs = await box.evaluate(el => [...el.querySelectorAll('.np-val')].map(v => {
    const first = v.firstElementChild.getBoundingClientRect().left;
    const num = v.querySelector('input.np-num'); // 숫자 글자도 왼쪽에서 시작
    return { box: Math.round(v.getBoundingClientRect().left), first: Math.round(first), align: num ? getComputedStyle(num).textAlign : 'left' };
  }));
  expect(new Set(xs.map(x => x.box)).size).toBe(1);
  expect(new Set(xs.map(x => x.first)).size).toBe(1);
  expect(xs.map(x => x.box)).toEqual(xs.map(x => x.first));
  expect(xs.every(x => x.align === 'left' || x.align === 'start')).toBe(true);
  expect(f.errors).toEqual([]);
});

test('저장 중에 다른 칸을 또 고치면 버리지 않고 앞 저장 뒤에 이어서 저장(새 판·앞 값 포함), 줄 선 값은 칸에 그대로 보임 (폰 412)', async ({ page }) => {
  const def = [{ id: 'p_day00001', name: '회의일', type: 'date' }, { id: 'p_stat0001', name: '상태', type: 'status', options: [{ id: 'o1', name: '할 일', color: 1, group: 'todo' }, { id: 'o2', name: '진행', color: 2, group: 'doing' }] }];
  const f = await fixture(page, 412, { defs: { 3: def }, patchMs: 700 });
  await openNote(page, 'n3');
  const box = propsBox(page);
  const day = box.locator('[data-np-in="p_day00001"]');
  await day.fill('2026-12-18'); await day.dispatchEvent('change');
  await expect.poll(() => f.patches.length).toBe(1);
  await expect(box).toHaveAttribute('aria-busy', 'true'); // 첫 저장이 아직 끝나지 않음
  await box.locator('[data-np-in="p_stat0001"]').selectOption('o2');
  await expect(box.locator('[data-np="p_stat0001"] [data-np-tag]')).toHaveText('진행');
  await expect.poll(() => f.patches.length, { timeout: 8000 }).toBe(2);
  expect(f.patches[1].body.props).toEqual({ p_day00001: '2026-12-18', p_stat0001: 'o2' });
  expect(f.patches[1].version).toBe(f.patches[0].body.updated_at); // 앞 저장이 돌려준 판으로
  await expect(box).not.toHaveAttribute('aria-busy', 'true');
  await expect(box.locator('[data-np="p_stat0001"] [data-np-tag]')).toHaveText('진행');
  await expect(day).toHaveValue('2026-12-18');
  expect(f.patches).toHaveLength(2);
  expect(f.errors).toEqual([]);
});
