// TGSEND2 PR4 ②(요청 #4636, 설계 docs/design/tg-send-2.md 3.5절): '텔레그램 보내기' 장의 [주소록].
// - 줄·⋯·우클릭이 같은 메뉴, 그 자리에서 고치기(읽은 판 그대로일 때만 저장), 뒤로가기 = 고치는 칸 닫기, 삭제 = 휴지통 + 되돌리기·복구.
// - 저장은 이름·별칭·직책·휴지통 칸만 보낸다(텔레그램 아이디·24시간 시각은 보내지 않음). 네트워크 없음(지어낸 서버·이름).
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co/**';
const user = {id: 'tgk-user', email: 'tgk@example.org'}, workspace = {id: 'tgk-workspace', name: 'QA', slug: 'qa'};
const ORG = '10000000-0000-4000-8000-0000000000a1', ONE = '90000000-0000-4000-8000-000000000001', TWO = '90000000-0000-4000-8000-000000000002';

async function boot(page) {
  let seq = 0;
  const stamp = () => `2026-12-18T01:00:0${++seq}.000001+00:00`;
  const person = (id, name, over = {}) => ({id, kind: 'person', member_count: null, name, aliases: [], roles: [], tg_name: name, trusted_at: '2026-12-01T00:00:00Z', updated_at: stamp(), deleted_at: null, ...over});
  const state = {patches: [], errors: [], rows: [person(ONE, '가상 위원장', {roles: [{org_id: ORG, title: '위원장'}]}), person(TWO, '가상 새 사람', {trusted_at: new Date(Date.now() + 86400000).toISOString()})]};
  page.on('pageerror', e => state.errors.push(e.message));
  await page.route(SB, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    let data = [];
    if (path === '/auth/v1/token') data = {access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user};
    else if (path === '/auth/v1/user') data = user;
    else if (path === '/rest/v1/rpc/app_my_features') data = ['tg_send'];
    else if (path === '/rest/v1/rpc/app_tg_send_login_check') data = {allowed: true};
    else if (path === '/rest/v1/rpc/app_tg_send_drafts_open') data = {allowed: true, always_app: false, drafts: []};
    else if (path === '/functions/v1/tg-send' && url.searchParams.get('action') === 'app-find') {
      state.finds = [...(state.finds || []), JSON.parse(req.postData())];
      if (state.findError) return route.fulfill({status: 429, contentType: 'application/json', body: JSON.stringify({ok: false, code: state.findError, error: state.findError})});
      data = {ok: true, candidates: state.found || []};
    }
    else if (path === '/functions/v1/tg-send' && url.searchParams.get('action') === 'app-find-groups') {
      state.groupFinds = [...(state.groupFinds || []), JSON.parse(req.postData())];
      data = {ok: true, groups: state.rooms || []};
    }
    else if (path === '/rest/v1/rpc/app_tg_contact_app_add_group') {
      const body = JSON.parse(req.postData()); state.groupAdds = [...(state.groupAdds || []), body];
      if (body.p_peer === '880') return route.fulfill({status: 409, contentType: 'application/json', body: JSON.stringify({code: 'PT409', message: 'EXISTS'})});
      state.rows.push(person('90000000-0000-4000-8000-000000000004', '가상지부 간부방', {kind: 'group', member_count: 40})); data = {ok: true, id: '90000000-0000-4000-8000-000000000004'};
    }
    else if (path === '/rest/v1/rpc/app_tg_contact_app_add') {
      const id = JSON.parse(req.postData()).p_candidate; state.adds = [...(state.adds || []), id];
      if (id === '11') return route.fulfill({status: 409, contentType: 'application/json', body: JSON.stringify({code: 'PT409', message: 'EXISTS'})});
      state.rows.push(person('90000000-0000-4000-8000-000000000003', '가상 동료')); data = {ok: true, id: '90000000-0000-4000-8000-000000000003'};
    }
    else if (path === '/functions/v1/tg-send') data = {ok: true, status: 'connected', display_name: '가상 계정', connected_at: '2026-12-15T03:00:00Z', ready: true};
    else if (path === '/rest/v1/app_suborganizations') data = [{id: ORG, name: '가상지부', active: true}];
    else if (path === '/rest/v1/app_tg_contacts' && method === 'PATCH') {
      const id = url.searchParams.get('id').slice(3), version = url.searchParams.get('updated_at').slice(3), body = JSON.parse(req.postData());
      state.patches.push({id, body});
      if (state.hold) await state.hold;
      if (state.refuse) { state.refuse--; return route.fulfill({status: 500, contentType: 'application/json', body: '{}'}); }
      const row = state.rows.find(r => r.id === id && r.updated_at === version);
      if (row) { Object.assign(row, body, {updated_at: stamp()}); data = [row]; }
    }
    else if (path === '/rest/v1/app_tg_contacts') { data = structuredClone(state.rows); state.lists = (state.lists || 0) + 1; if (state.holdList) await state.holdList; }
    else if (path === '/rest/v1/app_workspace_members') data = [{workspace_id: workspace.id, user_id: user.id, role: 'owner'}];
    else if (path === '/rest/v1/app_workspaces') data = [workspace];
    else if (path === '/rest/v1/app_profiles') data = [{user_id: user.id, display_name: 'QA'}];
    else if (path.startsWith('/functions/')) data = {connected: false, enabled: false, tasks: [], events: [], calendars: [], ok: false};
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(data)});
  });
  await openSignedIn(page, appOrigin + '/app/?view=profile&pane=tgsend', user.email);
  const fold = page.locator('[data-tgk-fold]');
  await expect(fold.locator('> summary .sl-sum')).toHaveText('2명', {timeout: 15000});
  await fold.locator('> summary').click();
  return state;
}
const row = (page, id) => page.locator(`[data-tgk="${id}"]`);
const form = page => page.locator('[data-tgk-form]');

test('폰 412: 줄을 눌러 그 자리에서 이름·별칭·직책 고치기, 지난 직책으로, 넘치지 않음', async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  const state = await boot(page);
  await expect(row(page, ONE)).toContainText('가상지부 위원장');
  await expect(row(page, TWO)).toContainText('까지 앱에서 확인');
  await row(page, ONE).locator('.sl-label').click();
  await expect(form(page)).toBeVisible();
  await form(page).locator('[data-tgk-aliases]').fill('위원장님, 가상 선배');
  await form(page).locator('[data-tgk-past]').click();
  await form(page).locator('[data-tgk-add]').click();
  await form(page).locator('[data-tgk-title]').fill('고문');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await form(page).locator('button[type=submit]').click();
  await expect(form(page)).toHaveCount(0);
  await expect(row(page, ONE)).toContainText('고문 · 전 가상지부 위원장 · 별칭 위원장님, 가상 선배');
  expect(state.patches).toHaveLength(1);
  expect(Object.keys(state.patches[0].body).sort()).toEqual(['aliases', 'name', 'roles']);
  expect(state.errors).toEqual([]);
});

test('다른 곳에서 먼저 바뀐 줄은 덮지 않고 알림, 뒤로가기는 고치는 칸만 닫음 (412px)', async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  const state = await boot(page);
  await row(page, ONE).locator('.sl-label').click();
  state.rows[0].updated_at = '2026-12-18T05:00:00.000001+00:00';
  await form(page).locator('[data-tgk-name]').fill('다른 이름');
  await form(page).locator('button[type=submit]').click();
  await expect(form(page).locator('[data-tgk-error]')).toContainText('다른 곳에서 먼저 바뀌었어요');
  expect(state.rows[0].name).toBe('가상 위원장');
  await page.goBack();
  await expect(form(page)).toHaveCount(0);
  await expect(page.locator('#profileView [data-ps-page="tgsend"]')).toBeVisible();
});

test('PC 1280 우클릭과 폰 ⋯는 같은 차례 메뉴, 삭제는 휴지통으로 가고 되돌리기·복구', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  const state = await boot(page);
  const items = page.locator('#rowMenu [data-row-item]');
  await row(page, ONE).click({button: 'right'});
  await expect(items).toHaveText(['수정', '삭제']);
  await items.nth(1).click();
  await expect(row(page, ONE)).toHaveCount(0);
  await page.locator('#kptuNotice button', {hasText: '되돌리기'}).click();
  await expect(page.locator('[data-tgk] .sl-label')).toHaveText(['가상 위원장', '가상 새 사람']); // 원래 자리로
  await page.setViewportSize({width: 412, height: 900});
  await row(page, ONE).locator('[data-tgk-more]').click();
  await expect(items).toHaveText(['수정', '삭제']);
  await items.nth(1).click();
  await page.locator('[data-tgk-trash] > summary').click();
  await page.locator(`[data-tgk-back="${ONE}"]`).click();
  await expect(row(page, ONE)).toBeVisible();
  await expect(page.locator('[data-tgk-trash]')).toHaveCount(0);
  await expect.poll(() => state.patches.map(p => p.body.deleted_at === null)).toEqual([false, true, false, true]);
  expect(state.errors).toEqual([]);
});

// 앞 저장이 끝나기 전에 같은 줄을 또 옮기면(되돌리기 바로 뒤 삭제) 옛 판 값으로 보내 거절되고 줄이 되살아났다. 같은 줄의 저장은 차례로.
test('저장이 늦어도 되돌리기 바로 뒤 삭제가 그대로 남는다 (412px)', async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  const state = await boot(page), items = page.locator('#rowMenu [data-row-item]');
  const remove = async () => { await row(page, ONE).locator('[data-tgk-more]').click(); await items.nth(1).click(); };
  await remove();
  await page.locator('#kptuNotice button', {hasText: '되돌리기'}).waitFor();
  let release; state.hold = new Promise(done => { release = done; });
  await page.locator('#kptuNotice button', {hasText: '되돌리기'}).click();
  await expect(row(page, ONE)).toBeVisible();
  await remove();
  await expect(row(page, ONE)).toHaveCount(0);
  release(); state.hold = null;
  await expect.poll(() => state.patches.map(p => p.body.deleted_at === null)).toEqual([false, true, false]);
  await expect.poll(() => !!state.rows[0].deleted_at).toBe(true);
  await expect(page.locator('[data-tgk-trash]')).toBeVisible();
  await expect(row(page, ONE)).toHaveCount(0);
  await expect(page.locator('#kptuNotice')).toContainText('휴지통으로 옮겼어요.');
  expect(state.errors).toEqual([]);
});

for (const [width, height] of [[412, 900], [1280, 900]]) test(`${width}: [+ 사람] 찾기 → 고르면 주소록에 들어가고 바로 고치는 칸, 이미 있으면 알림, Esc는 찾기 칸만 닫음`, async ({page}) => {
  await page.setViewportSize({width, height});
  const state = await boot(page), add = page.locator('[data-tgk-new]'), query = page.locator('[data-tgk-query]'), found = page.locator('[data-tgk-pick]');
  await add.click(); await expect(query).toBeFocused();
  await query.press('Escape'); await expect(query).toHaveCount(0); await expect(add).toBeFocused(); await expect(page.locator('#profileView [data-ps-page="tgsend"]')).toBeVisible();
  await add.click(); await query.fill('없는 사람'); await query.press('Enter');
  await expect(page.locator('[data-tgk-say]')).toContainText('찾은 사람이 없어요'); await expect(query).toHaveValue('없는 사람');
  state.found = [{user_id: '11', name: '가상 위원장', username: 'gasang_1', last_chat_on: '2026-12-18', is_contact: true}, {user_id: '12', name: '가상 동료', username: null, last_chat_on: null, is_contact: false}];
  await query.fill('  가상   사람 '); await page.locator('[data-tgk-finder] button[type=submit]').click();
  await expect(found).toHaveCount(2); expect(state.finds.at(-1)).toEqual({query: '가상 사람'});
  await expect(found.first()).toContainText('@gasang_1 · 연락처 · 마지막 대화 26. 12. 18.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await found.first().click(); await expect(page.locator('[data-tgk-say]')).toHaveText('이미 주소록에 있어요.');
  if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}-tgk-${width}.png`});
  await found.nth(1).click();
  await expect(form(page).locator('[data-tgk-name]')).toHaveValue('가상 동료'); await expect(query).toHaveCount(0);
  expect(state.adds).toEqual(['11', '12']); expect(state.errors).toEqual([]);
});

test('찾기 칸: 뒤로가기는 찾기 칸만 닫고, 못 찾은 까닭을 그대로 알린다. 고치는 동안은 [+ 사람]이 없다 (412px)', async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  const state = await boot(page), add = page.locator('[data-tgk-new]'), query = page.locator('[data-tgk-query]'), pane = page.locator('#profileView [data-ps-page="tgsend"]');
  await add.click(); await expect(query).toBeFocused();
  await page.goBack(); await expect(query).toHaveCount(0); await expect(add).toBeFocused(); await expect(pane).toBeVisible();
  await add.click(); state.findError = 'RATE_LIMITED'; await query.fill('가상'); await query.press('Enter');
  await expect(page.locator('[data-tgk-say]')).toContainText('너무 많이 찾았어요');
  state.findError = ''; state.found = [{user_id: '12', name: '가상 동료', username: null, last_chat_on: null, is_contact: false}];
  await query.press('Enter'); await page.locator('[data-tgk-pick]').click();
  await expect(form(page).locator('[data-tgk-name]')).toHaveValue('가상 동료'); await expect(add).toHaveCount(0);
  await page.goBack(); await expect(form(page)).toHaveCount(0); await expect(add).toBeVisible(); await expect(pane).toBeVisible();
  expect(state.errors).toEqual([]);
});

// TGSEND2 PR5(요청 #4636, 설계 4절): [+ 단체방] — 내 대화의 방을 찾아 고르기. 이름이 같은 방은 인원수로 가려 고르고, 단체방 줄은 이름·별칭만 고친다.
for (const [width, height] of [[412, 900], [1280, 900]]) test(`${width}: [+ 단체방] 찾기 → 이름이 같은 방은 인원수로 가려 고르기 → 주소록 단체방 줄(늘 앱에서 확인), 고치는 칸에 직책 없음`, async ({page}) => {
  await page.setViewportSize({width, height});
  const state = await boot(page), add = page.locator('[data-tgk-new-group]'), query = page.locator('[data-tgk-query]'), found = page.locator('[data-tgk-pick]');
  await add.click(); await expect(query).toBeFocused(); await expect(page.locator('[data-tgk-finder-group]')).toHaveAttribute('aria-label', '텔레그램에서 단체방 찾기');
  await query.press('Enter'); // 비우면 최근 방
  await expect(page.locator('[data-tgk-say]')).toContainText('찾은 단체방이 없어요'); expect(state.groupFinds.at(-1)).toEqual({query: ''});
  state.rooms = [{kind: 'channel', peer_id: '880', title: '가상지부 간부방', member_count: 12}, {kind: 'channel', peer_id: '881', title: '가상지부 간부방', member_count: 40}, {kind: 'chat', peer_id: '55', title: '가상 동호회', member_count: null}];
  await query.fill(' 가상지부 '); await page.locator('[data-tgk-finder] button[type=submit]').click();
  await expect(found).toHaveCount(3); expect(state.groupFinds.at(-1)).toEqual({query: '가상지부'}); expect(state.finds || []).toEqual([]);
  await expect(found.nth(0)).toContainText('12명'); await expect(found.nth(1)).toContainText('40명'); await expect(found.nth(2)).toContainText('인원 모름 · 작은 방');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await found.nth(0).click(); await expect(page.locator('[data-tgk-say]')).toHaveText('이미 주소록에 있어요.');
  if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}-tgk-room-${width}.png`});
  await found.nth(1).click();
  await expect(form(page).locator('[data-tgk-name]')).toHaveValue('가상지부 간부방'); await expect(query).toHaveCount(0);
  await expect(form(page).locator('[data-tgk-roles], [data-tgk-add]')).toHaveCount(0);
  expect(state.groupAdds).toEqual([{p_kind: 'channel', p_peer: '880'}, {p_kind: 'channel', p_peer: '881'}]); expect(state.adds || []).toEqual([]);
  await form(page).locator('[data-tgk-aliases]').fill('간부방'); await form(page).locator('button[type=submit]').click();
  await expect(form(page)).toHaveCount(0);
  const room = row(page, '90000000-0000-4000-8000-000000000004');
  await expect(room).toContainText('단체방 · 40명 · 별칭 간부방'); await expect(room.locator('.sl-sum')).toHaveText('늘 앱에서 확인');
  await expect(page.locator('[data-tgk-fold] > summary .sl-sum')).toHaveText('2명 · 방 1');
  expect(state.patches.at(-1).body).toEqual({name: '가상지부 간부방', aliases: ['간부방'], roles: []});
  expect(state.errors).toEqual([]);
});

test('되돌리기 저장이 끝나기 전에 다시 [삭제]해도 차례로 저장되어 휴지통에 남는다 · 수정 저장도 앞 저장을 기다린다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  const state = await boot(page);
  const remove = async () => { await row(page, TWO).click({button: 'right'}); await page.locator('#rowMenu [data-row-item]').nth(1).click(); await expect(row(page, TWO)).toHaveCount(0); };
  await remove(); await expect(page.locator('#kptuNotice button', {hasText: '되돌리기'})).toBeVisible();
  let open; state.hold = new Promise(done => { open = done; });
  await page.locator('#kptuNotice button', {hasText: '되돌리기'}).click(); await expect(row(page, TWO)).toBeVisible(); // 화면 먼저
  await expect.poll(() => state.patches.length).toBe(2);
  await remove();
  expect(state.patches.length).toBe(2); // 앞 저장이 끝나기 전에는 보내지 않는다
  open(); state.hold = null;
  await expect.poll(() => state.patches.map(p => p.body.deleted_at === null)).toEqual([false, true, false]);
  await expect.poll(() => state.rows.find(r => r.id === TWO).deleted_at !== null).toBe(true);
  await expect(page.locator('[data-tgk-trash] > summary .sl-sum')).toHaveText('1'); await expect(row(page, TWO)).toHaveCount(0);
  await expect(page.locator('#kptuNotice')).not.toContainText('못했어요');
  state.hold = new Promise(done => { open = done; });
  await page.locator('#kptuNotice button', {hasText: '되돌리기'}).click();
  await row(page, TWO).locator('.sl-label').click(); await form(page).locator('[data-tgk-name]').fill('가상 고친 이름');
  await form(page).locator('button[type=submit]').click(); expect(state.patches.length).toBe(4);
  open(); state.hold = null;
  await expect(form(page)).toHaveCount(0); await expect(row(page, TWO)).toContainText('가상 고친 이름');
  expect(state.rows.find(r => r.id === TWO)).toMatchObject({name: '가상 고친 이름', deleted_at: null});
  expect(state.errors).toEqual([]);
});

test('삭제를 저장하지 못하면 그 줄만 제자리로 돌아오고, 이어서 다시 삭제할 수 있다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  const state = await boot(page); state.refuse = 1;
  const remove = async () => { await row(page, TWO).click({button: 'right'}); await page.locator('#rowMenu [data-row-item]').nth(1).click(); };
  await remove(); await expect(page.locator('#kptuNotice')).toContainText('삭제하지 못했어요');
  await expect(row(page, TWO)).toBeVisible(); await expect(page.locator('[data-tgk-trash]')).toHaveCount(0);
  await remove(); await expect(page.locator('[data-tgk-trash] > summary .sl-sum')).toHaveText('1'); await expect(row(page, TWO)).toHaveCount(0);
  expect(state.rows.find(r => r.id === TWO).deleted_at).not.toBeNull(); expect(state.errors).toEqual([]);
});

test('앞 저장이 끝나 목록이 다시 그려져도 고치던 글과 초점이 남는다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  const state = await boot(page);
  await row(page, TWO).click({button: 'right'}); await page.locator('#rowMenu [data-row-item]').nth(1).click();
  let open; state.hold = new Promise(done => { open = done; });
  await page.locator('#kptuNotice button', {hasText: '되돌리기'}).click();
  await row(page, ONE).locator('.sl-label').click();
  const name = form(page).locator('[data-tgk-name]'), title = form(page).locator('[data-tgk-title]');
  await name.fill('쓰던 이름'); await title.fill('부위원장'); await name.evaluate(el => { el.closest('form').dataset.before = '1'; });
  open(); state.hold = null;
  await expect(page.locator('[data-tgk-form][data-before]')).toHaveCount(0); // 다시 그려짐
  await expect(name).toHaveValue('쓰던 이름'); await expect(title).toHaveValue('부위원장'); await expect(title).toBeFocused();
  await form(page).locator('button[type=submit]').click(); await expect(form(page)).toHaveCount(0);
  expect(state.rows.find(r => r.id === ONE)).toMatchObject({name: '쓰던 이름', roles: [{org_id: ORG, title: '부위원장'}]}); expect(state.errors).toEqual([]);
});

test('받던 옛 목록이 늦게 와도 삭제한 줄이 되살아나지 않고, [복구]한 뒤 남은 되돌리기는 아무것도 바꾸지 않는다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  const state = await boot(page);
  let open; state.holdList = new Promise(done => { open = done; }); const before = state.lists;
  await row(page, ONE).locator('.sl-label').click(); await form(page).locator('[data-tgk-close]').click(); // 취소 = 목록 새로 받기
  await expect.poll(() => state.lists).toBe(before + 1);
  await row(page, TWO).click({button: 'right'}); await page.locator('#rowMenu [data-row-item]').nth(1).click();
  await expect.poll(() => state.rows.find(r => r.id === TWO).deleted_at !== null).toBe(true);
  open(); state.holdList = null;
  await expect.poll(() => state.lists).toBeGreaterThan(before + 1);
  await expect(page.locator('[data-tgk-trash] > summary .sl-sum')).toHaveText('1'); await expect(row(page, TWO)).toHaveCount(0);
  await page.locator('[data-tgk-trash] > summary').click(); await page.locator(`[data-tgk-back="${TWO}"]`).click(); await expect(row(page, TWO)).toBeVisible();
  await expect.poll(() => state.rows.find(r => r.id === TWO).deleted_at).toBeNull(); const sent = state.patches.length;
  await page.locator('#kptuNotice button', {hasText: '되돌리기'}).click(); await expect(row(page, TWO)).toBeVisible();
  await expect(page.locator('#kptuNotice')).toContainText('되돌렸어요'); expect(state.patches.length).toBe(sent); expect(state.errors).toEqual([]);
});

test('저장하지 못해 목록을 다시 받아도 찾기 칸에 쓰던 글과 초점이 남는다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  const state = await boot(page); let open; state.hold = new Promise(done => { open = done; }); state.refuse = 1;
  await row(page, TWO).click({button: 'right'}); await page.locator('#rowMenu [data-row-item]').nth(1).click();
  await page.locator('[data-tgk-new]').click(); const query = page.locator('[data-tgk-query]'); await query.fill('쓰던 찾기'); const before = state.lists;
  open(); state.hold = null;
  await expect.poll(() => state.lists).toBe(before + 1); await expect(row(page, TWO)).toBeVisible();
  await expect(query).toHaveValue('쓰던 찾기'); await expect(query).toBeFocused(); expect(state.errors).toEqual([]);
});
