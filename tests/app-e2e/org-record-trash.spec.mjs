import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {answerAsk} from './helpers/small-notice.mjs';
import {finger, openRowMenuOn} from './helpers/finger.mjs';
// TRASH-조직기록 ②(이슈 #3636): 조직 기록·메모·타임라인 [삭제] = 휴지통으로(묻지 않음, '…휴지통으로 옮겼어요 · [되돌리기]'), 조직 관리 ⋯ 아래쪽('쓰는 법' 바로 위) '휴지통 N' →
// 휴지통 창(노트 휴지통과 같은 공용 줄: 이름·지운 날·↶ 되살리기·영구 삭제), 머리 [휴지통 비우기]·PC 우클릭 [휴지통 비우기](C15) — 되돌릴 수 없다는 확인 뒤 모두 영구 삭제.
// 서버는 시험 안의 가짜(삭제 가로채기·app_trash_list/restore/purge 'org_record' 흉내). 조직·기록 이름은 모두 합성. 실제 앱 CSS·화면 그대로.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const U1 = 'a1000000-0000-4000-8000-000000000001', U2 = 'a1000000-0000-4000-8000-000000000002', M1 = 'a2000000-0000-4000-8000-000000000001', T1 = 'a3000000-0000-4000-8000-000000000001';
const at = '2026-10-05T01:00:00Z';
const SHOTS = process.env.ORT_SHOTS || ''; // 사진이 필요할 때만(검증 판정 칸): ORT_SHOTS=폴더/ — 시험 판정에는 쓰지 않는다.
const shot = (page, name) => (SHOTS ? page.screenshot({path: `${SHOTS}${name}.png`}) : null);

async function server(page) {
  const st = {
    update: [
      {id: U1, organization_id: 'o', raw_text: '합성 기록 첫째', detail_text: null, occurred_at: '2026-10-05T01:00:00Z', created_at: at, updated_at: at},
      {id: U2, organization_id: 'o', raw_text: '합성 기록 둘째', detail_text: null, occurred_at: '2026-10-04T01:00:00Z', created_at: at, updated_at: at},
    ],
    memo: [{id: M1, organization_id: 'o', title: '합성 메모', body: '합성 메모 본문', sort_order: 0, created_at: at, updated_at: at}],
    timeline: [{id: T1, organization_id: 'o', event_year: 2026, event_date: '2026-09-15', category: '회의', title: '합성 사건', summary: '합성 사건 요약', occurrence_count: 1, sort_order: 0}],
    trash: [], deletes: [], rpc: [], hold: null, deleteHold: null, deleteFail: false,
  };
  const TABLE = {app_suborganization_updates: 'update', app_suborganization_status_items: 'memo', app_suborganization_timeline: 'timeline'};
  for (const [path, key] of Object.entries(TABLE)) {
    await page.route(u => u.origin === SB && u.pathname === `/rest/v1/${path}`, async route => {
      const req = route.request(), q = new URL(req.url()).searchParams;
      const eq = name => (q.get(name) || '').replace(/^eq\./, '');
      if (req.method() === 'DELETE' && st.deleteHold) await st.deleteHold; // 요청 3885: 느린 서버 흉내
      if (req.method() === 'DELETE' && st.deleteFail) return route.fulfill({status: 403, json: {code: '42501', message: 'permission denied'}});
      if (req.method() === 'DELETE') {
        // 서버 삭제 가로채기 흉내: 행은 휴지통으로(목록에서 빠짐), 돌려받는 줄은 없다.
        st.deletes.push({table: key, id: eq('id'), org: eq('organization_id'), prefer: req.headers().prefer || ''});
        const i = st[key].findIndex(x => x.id === eq('id') && (!q.get('organization_id') || x.organization_id === eq('organization_id')));
        if (i >= 0) st.trash.push({...st[key].splice(i, 1)[0], table: key, deleted_at: '2026-12-08T01:00:00Z'});
        return route.fulfill({status: 204, body: ''});
      }
      if (req.method() !== 'GET') return route.fulfill({json: []});
      let rows = st[key];
      if (q.get('organization_id')) rows = rows.filter(x => x.organization_id === eq('organization_id'));
      if (q.get('id')?.startsWith('eq.')) rows = rows.filter(x => x.id === eq('id'));
      const off = Number(q.get('offset') || 0), lim = Number(q.get('limit') || rows.length || 1);
      return route.fulfill({json: rows.slice(off, off + lim)});
    });
  }
  await page.route(`${SB}/rest/v1/rpc/app_trash_*`, async route => {
    const fn = new URL(route.request().url()).pathname.split('/').pop(), body = route.request().postDataJSON() || {};
    st.rpc.push({fn, kind: body.p_kind, id: body.p_id});
    if (fn === 'app_trash_list') {
      if (st.hold) await st.hold;
      return route.fulfill({json: body.p_kind === 'org_record' ? st.trash.map(r => ({kind: 'org_record', id: r.id, table: r.table, organization_id: r.organization_id,
        organization_name: '테스트 조직', title: r.table === 'update' ? '' : r.title, preview: r.raw_text || r.body || r.summary || '', deleted_at: r.deleted_at, parent_in_trash: false})) : []});
    }
    const i = st.trash.findIndex(r => r.id === body.p_id);
    if (body.p_kind !== 'org_record' || i < 0) return route.fulfill({status: 400, json: {code: 'P0002', message: 'TRASH_NOT_FOUND'}});
    const [row] = st.trash.splice(i, 1);
    if (fn === 'app_trash_restore') { const {table, deleted_at, ...back} = row; st[table].push(back); return route.fulfill({json: {ok: true, kind: 'org_record', id: row.id, table, restored: 1}}); }
    return route.fulfill({json: {ok: true, kind: 'org_record', id: row.id, table: row.table}});
  });
  return st;
}

const sheet = page => page.locator('[data-org-trash-sheet]');
const recordRow = (page, text) => page.locator('#wdUpdates .wd-log-row').filter({hasText: text});
const undoLine = page => page.locator('[data-undo-notice]');

async function openOrg(page, width) {
  await page.setViewportSize({width, height: 860});
  if (width <= 760) await finger(page);
  let st = null;
  await openHome(page, {beforeLoad: async () => { st = await server(page); }}); // 이 시험의 가짜 서버가 기본 응답보다 먼저
  await clickView(page, 'team');
  if (width <= 760) await page.locator('[data-ps-workplace-org="o"]').first().tap();
  else if (!(await page.locator('#wdModal').evaluate(m => m.dataset.wdDocked === '1'))) await page.locator('[data-ps-workplace-org="o"]').first().click();
  await expect(recordRow(page, '합성 기록 첫째')).toBeVisible();
  return st;
}
async function deleteRecord(page, width, text) {
  const row = recordRow(page, text);
  if (width <= 760) { await row.locator('[data-wd-up-menu]').tap(); await page.locator('#wdUpMenu').getByRole('button', {name: '삭제', exact: true}).tap(); }
  else { await openRowMenuOn(row, '[data-wd-up-menu]'); await page.locator('#wdUpMenu').getByRole('button', {name: '삭제', exact: true}).click(); }
}
// 조직 관리 ⋯ → '휴지통 N'. 메뉴는 건수를 읽은 뒤 한 번에 그려진다.
async function openTrash(page, width, n) {
  // 폰: 조직 상세는 목록 위 창이라 먼저 닫는다(× — 뒤로가기와 같은 길). PC는 오른쪽 칸이라 그대로.
  if (width <= 760 && await page.locator('#wdModal').isVisible()) { await page.locator('[data-wd-close="wdModal"]').tap(); await expect(page.locator('#wdModal')).toBeHidden(); }
  const more = page.locator('#soTeamMore');
  if (width <= 760) await more.tap(); else await more.click();
  const item = page.locator('#soTeamMenu [data-so-trash]');
  await expect(item).toHaveText(`휴지통 ${n}`);
  if (width <= 760) await item.tap(); else await item.click();
  await expect(sheet(page)).toBeVisible();
}

for (const width of [1280, 412]) test.describe(`${width}`, () => {
  if (width <= 760) test.use({hasTouch: true}); // 폰: 손가락(CDP 터치 입력 — tap)
  test(`TRASH-조직기록 ${width}: [삭제]는 묻지 않고 휴지통으로 → 휴지통 창에 보임 → 되살리면 원래 자리, 비우기는 확인 뒤 영구 삭제, 다시 불러와도 그대로`, async ({page}) => {
    const press = l => (width <= 760 ? l.tap() : l.click());
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const st = await openOrg(page, width);
    // 1) 지우기: 묻지 않고 휴지통으로, 되돌리기 알림.
    await deleteRecord(page, width, '합성 기록 첫째');
    await expect(undoLine(page).locator('[data-undo-text]')).toHaveText('기록을 휴지통으로 옮겼어요.');
    await expect(page.locator('.kptu-ask')).toHaveCount(0);
    await expect(recordRow(page, '합성 기록 첫째')).toHaveCount(0);
    await shot(page, `org-trash-moved-${width}`);
    await expect(recordRow(page, '합성 기록 둘째')).toHaveCount(1);
    expect(st.deletes).toEqual([{table: 'update', id: U1, org: 'o', prefer: 'return=minimal'}]);
    // 2) 휴지통 창: 공용 줄 하나(조직 · 본문, 지운 날), 머리 '휴지통 1' + [휴지통 비우기].
    await openTrash(page, width, 1);
    const rows = sheet(page).locator('[data-tr-row]');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator('.tr-name')).toHaveText('테스트 조직 · 합성 기록 첫째');
    await expect(rows.first().locator('.tr-day')).toHaveText(/2026/);
    await expect(sheet(page).locator('#ortTitle')).toHaveText('휴지통 1');
    // TRASH-30일자동비우기: 머리 바로 아래 작은 회색 한 줄(공용 trash-box.js 한 곳), 목록 줄보다 위.
    const auto = sheet(page).locator('[data-tr-auto]');
    await expect(auto).toHaveText('30일 지나면 저절로 삭제돼요');
    const autoLook = await sheet(page).evaluate(s => {
      const a = s.querySelector('[data-tr-auto]'), h = s.querySelector('.fx-dest-h'), row = s.querySelector('[data-tr-row]');
      const muted = getComputedStyle(document.documentElement).getPropertyValue('--kptu-muted').trim();
      const probe = document.createElement('span'); probe.style.color = muted; document.body.append(probe); const want = getComputedStyle(probe).color; probe.remove();
      return {belowHead: a.getBoundingClientRect().top >= h.getBoundingClientRect().bottom - 1, aboveRow: a.getBoundingClientRect().bottom <= row.getBoundingClientRect().top + 1,
        color: getComputedStyle(a).color, want, size: parseFloat(getComputedStyle(a).fontSize), rowSize: parseFloat(getComputedStyle(row.querySelector('.tr-name')).fontSize)};
    });
    expect(autoLook.belowHead).toBe(true);
    expect(autoLook.aboveRow).toBe(true);
    expect(autoLook.color).toBe(autoLook.want);
    expect(autoLook.size).toBeLessThanOrEqual(autoLook.rowSize);
    const empty = sheet(page).getByRole('button', {name: '휴지통 비우기'});
    await expect(empty).toBeVisible();
    await shot(page, `org-trash-sheet-${width}`);
    // 모양: 줄 높이 44px 이하, 그림 단추 테두리 없음, [휴지통 비우기]는 글자색만 경고색(바탕 없음).
    const look = await sheet(page).evaluate(s => {
      const row = s.querySelector('[data-tr-row]'), ico = s.querySelector('.tr-ico'), btn = s.querySelector('[data-nxt-empty-all]');
      const cs = getComputedStyle(btn), danger = getComputedStyle(document.documentElement).getPropertyValue('--kptu-danger').trim();
      const probe = document.createElement('span'); probe.style.color = danger; document.body.append(probe); const want = getComputedStyle(probe).color; probe.remove();
      return {h: row.getBoundingClientRect().height, border: getComputedStyle(ico).borderTopWidth, color: cs.color, want, bg: cs.backgroundColor};
    });
    expect(look.h).toBeLessThanOrEqual(44);
    expect(look.border).toBe('0px');
    expect(look.color).toBe(look.want);
    expect(look.bg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    // 3) 되살리기 → 창에서 빠지고, 닫으면 원래 자리(조직 기록 목록)에 다시 있다.
    await press(rows.first().locator('[data-tr-restore]'));
    await expect(sheet(page).locator('[data-nxt-empty]')).toHaveText('휴지통 비어 있음');
    await expect(auto).toHaveText('30일 지나면 저절로 삭제돼요'); // 빈 휴지통에도 같은 한 줄
    expect(st.rpc.filter(r => r.fn === 'app_trash_restore')).toEqual([{fn: 'app_trash_restore', kind: 'org_record', id: U1}]);
    await press(sheet(page).locator('[data-ort-close]'));
    await expect(sheet(page)).toBeHidden();
    if (width <= 760) await page.locator('[data-ps-workplace-org="o"]').first().tap(); // 폰: 상세를 다시 연다
    await expect(recordRow(page, '합성 기록 첫째')).toHaveCount(1);
    // 4) 다시 지우고 휴지통 비우기: 확인('되돌릴 수 없어요')을 취소하면 그대로, 확인하면 모두 영구 삭제.
    await deleteRecord(page, width, '합성 기록 첫째');
    await expect(recordRow(page, '합성 기록 첫째')).toHaveCount(0);
    await openTrash(page, width, 1);
    await press(sheet(page).getByRole('button', {name: '휴지통 비우기'}));
    expect(await answerAsk(page, false)).toBe('휴지통의 기록 1개를 영구 삭제할까요?');
    await expect(sheet(page).locator('[data-tr-row]')).toHaveCount(1);
    expect(st.rpc.filter(r => r.fn === 'app_trash_purge')).toEqual([]);
    await press(sheet(page).getByRole('button', {name: '휴지통 비우기'}));
    await answerAsk(page, true);
    await expect(sheet(page).locator('[data-nxt-empty]')).toHaveText('휴지통 비어 있음');
    expect(st.rpc.filter(r => r.fn === 'app_trash_purge')).toEqual([{fn: 'app_trash_purge', kind: 'org_record', id: U1}]);
    await press(sheet(page).locator('[data-ort-close]'));
    // 5) 다시 불러와도: 기록은 없고 휴지통도 비어 있다(서버 상태 그대로, 기기 저장 없음).
    // 새로 열기: 앱 주소를 새로 연다. 주소의 org(열린 조직 상세)는 빼고 연다 — 폰에서 상세 창 닫기(뒤로가기)와 휴지통 창 기록이 겹치면 주소에 org가 남아
    // 열자마자 상세 창이 떠 목록을 가렸다(CI). 여기서 보는 것은 화면 자리가 아니라 서버 상태다.
    const fresh = new URL(page.url()); fresh.searchParams.delete('org');
    await page.goto(fresh.href);
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, {timeout: 20000});
    await clickView(page, 'team');
    if (width <= 760) await page.locator('[data-ps-workplace-org="o"]').first().tap();
    await expect(recordRow(page, '합성 기록 둘째')).toBeVisible();
    await expect(recordRow(page, '합성 기록 첫째')).toHaveCount(0);
    await openTrash(page, width, 0);
    await expect(sheet(page).locator('[data-nxt-empty]')).toHaveText('휴지통 비어 있음');
    await expect(sheet(page).getByRole('button', {name: '휴지통 비우기'})).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test('TRASH-조직기록 1280: 메모·타임라인 [삭제]도 휴지통으로, 휴지통 창 우클릭 = [휴지통 비우기] 한 줄(C15), 창은 목록을 받은 뒤 한 번에 그린다', async ({page}) => {
  const st = await openOrg(page, 1280);
  // 메모·타임라인: 묻지 않고 휴지통으로.
  await page.locator('#wdMore [data-wd-tab="recent"]').click();
  await page.locator('#wdItems').getByRole('button', {name: '메모 삭제'}).click();
  await expect(undoLine(page).locator('[data-undo-text]')).toHaveText('메모를 휴지통으로 옮겼어요.');
  await expect(page.locator('#wdItems .wd-row')).toHaveCount(0);
  await page.locator('#wdTime').evaluate(d => { d.open = true; });
  await page.locator('#wdTimeline [data-wd-time-del]').first().click();
  await expect(undoLine(page).locator('[data-undo-text]')).toHaveText('타임라인 항목을 휴지통으로 옮겼어요.');
  await expect(page.locator('#wdTimeline [data-wd-time-del]')).toHaveCount(0);
  await expect(page.locator('#wdTime')).toHaveAttribute('open', '');
  expect(st.deletes.map(d => [d.table, d.id, d.prefer])).toEqual([['memo', M1, 'return=minimal'], ['timeline', T1, 'return=minimal']]);
  // 열 때 한 번에: 목록 답이 오기 전에는 창이 뜨지 않고, 뜰 때 이미 머리 건수·줄·[휴지통 비우기]가 다 있다.
  let release; st.hold = new Promise(r => { release = r; });
  await page.locator('#soTeamMore').click();
  // 메뉴는 건수를 기다리지 않고 바로 열린다(CC149, tap-instant.spec.mjs). 건수가 와도 줄 수·메뉴 자리와 크기는 그대로다.
  const item = page.locator('#soTeamMenu [data-so-trash]'), menuShape = () => page.locator('#soTeamMenu').evaluate(m => { const r = m.getBoundingClientRect(); return [m.querySelectorAll('button').length, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; });
  await expect(item).toHaveText(/^휴지통( \d+)?$/);
  const shape = await menuShape();
  release(); st.hold = null;
  await expect(item).toHaveText('휴지통 2');
  expect(await menuShape()).toEqual(shape);
  release = null; st.hold = new Promise(r => { release = r; });
  await item.click();
  await page.waitForTimeout(300);
  await expect(sheet(page)).toBeHidden();
  const paints = [];
  await page.exposeFunction('__ortPaint', html => paints.push(html));
  await page.evaluate(() => new MutationObserver(() => { const s = document.querySelector('[data-org-trash-sheet]'); if (s?.open) window.__ortPaint(s.querySelector('#ortTitle')?.textContent || ''); }).observe(document.body, {subtree: true, childList: true, attributes: true}));
  release(); st.hold = null;
  await expect(sheet(page)).toBeVisible();
  const rows = sheet(page).locator('[data-tr-row]');
  await expect(rows).toHaveCount(2);
  await expect(rows.locator('.tr-name')).toHaveText(['테스트 조직 · 메모 · 합성 메모', '테스트 조직 · 타임라인 항목 · 합성 사건']);
  expect(new Set(paints)).toEqual(new Set(['휴지통 2']));
  // C15: 창 안 우클릭 = [휴지통 비우기] 한 줄(공용 줄 메뉴).
  await rows.first().locator('.tr-name').click({button: 'right'});
  await expect(page.locator('#rowMenu')).toBeVisible();
  expect(await page.locator('#rowMenu [data-row-item]').allInnerTexts()).toEqual(['휴지통 비우기']);
  await page.locator('#rowMenu [data-row-item="trash-empty"]').click();
  expect(await answerAsk(page, true)).toBe('휴지통의 기록 2개를 영구 삭제할까요?');
  await expect(sheet(page).locator('[data-nxt-empty]')).toHaveText('휴지통 비어 있음');
  expect(st.rpc.filter(r => r.fn === 'app_trash_purge').map(r => r.id).sort()).toEqual([M1, T1].sort());
});

// 요청 3885(UI-바로반영) 4묶음: 조직 기록 [삭제]는 서버 답을 기다리지 않고 줄을 곧바로 빼고 되돌리기 알림을 먼저 보인다.
// 서버가 거절하면 그 줄이 다시 나타나고 '저장하지 못했어요'(공용 바로 반영 부품 quick-act.js).
test('UI-바로반영 1280: 조직 기록 [삭제] — 느린 서버에서도 줄이 곧바로 빠지고, 거절하면 다시 보인다', async ({page}) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const st = await openOrg(page, 1280);
  let release; st.deleteHold = new Promise(r => { release = r; });
  await deleteRecord(page, 1280, '합성 기록 첫째');
  await expect(recordRow(page, '합성 기록 첫째')).toHaveCount(0, {timeout: 1500});
  await expect(undoLine(page).locator('[data-undo-text]')).toHaveText('기록을 휴지통으로 옮겼어요.');
  expect(st.trash).toEqual([]); // 서버는 아직
  release(); st.deleteHold = null;
  await expect.poll(() => st.trash.length).toBe(1);
  await expect(recordRow(page, '합성 기록 첫째')).toHaveCount(0);
  // 거절: 줄이 다시 나타나고 알림.
  st.deleteFail = true;
  await deleteRecord(page, 1280, '합성 기록 둘째');
  await expect(page.getByText('저장하지 못했어요')).toBeVisible();
  await expect(recordRow(page, '합성 기록 둘째')).toHaveCount(1);
  expect(st.trash.map(r => r.id)).toEqual([U1]);
  expect(errors).toEqual([]);
});
