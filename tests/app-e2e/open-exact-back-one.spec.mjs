import {test, expect as base} from '@playwright/test';
import {openHome, OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {openDayView,navClick} from './helpers/shell-navigation.mjs';
import {fingerIfPhone} from './helpers/finger.mjs';
import {folder, note, U, DEF} from './helpers/wardrobe-server.mjs';
import {PDEF, PL, HOME} from './helpers/plants-server.mjs';

// NAV-정확히열고한번에뒤로(2026-12-27 사용자 요청): 줄을 누르면 바로 그 기록이 열리고, 뒤로가기 한 번 = 누르던 화면 그 자리.
// 일기 [이 날 기록]의 노트 줄: 옷·코디·식물처럼 생활이 관리하는 노트도 노트 화면을 거치지 않는다. 가짜 자료만. 시계는 2026-10-06.
const expect = base.configure({timeout:15000});
test.describe.configure({timeout:90000});
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', DAY = '2026-10-05';
const FOLDERS = [folder(1, '가상 옷장', null, {props_def:DEF, table_view:{wardrobe:{on:true}, life:'wardrobe'}}), folder(2, '상의', U(1)), folder(4, '코디', U(1)), folder(5, '가상 서랍'),
  folder(7, '가상 식물', null, {props_def:PDEF, table_view:{life:'plants'}})];
const NOTES = () => [
  note(U(101), '가상 체크 셔츠', U(2)), note(U(104), '가상 코디 하나', U(4)), note(U(106), '가상 회색 니트', U(2)),
  note(U(201), '가상 몬스테라', U(7), {props:{[PL.no]:'P-001', [PL.place]:HOME}}),
  note(U(301), '가상 회의 노트', U(5), {raw_text:'가상 회의 노트 본문'}),
];
const wardrobe = id => page => expect(page.locator(`#wardrobeView [data-lw-detail][data-lw-id="${id}"]`)).toBeVisible();
const CASES = [
  ['옷', U(101), '가상 체크 셔츠', 'wardrobe', wardrobe(U(101))],
  ['코디', U(104), '가상 코디 하나', 'wardrobe', wardrobe(U(104))],
  ['식물', U(201), '가상 몬스테라', 'plants', page => expect(page.locator(`#plantsView [data-lw-detail][data-lw-id="${U(201)}"]`)).toBeVisible()],
  ['보통 노트', U(301), '가상 회의 노트', 'basket', page => expect(page.locator('#basketView [data-basket-read-text]')).toContainText('가상 회의 노트 본문')],
];
const LINES = {day:DAY, off:[], lines:CASES.map(([, ref, title], i) => ({at:`${DAY}T0${i + 1}:00:00Z`, kind:'note', sub:null, ref, title, more:null, s2:false}))};

async function fixture(page, width) {
  const s = {notes:NOTES(), errors:[]};
  page.on('pageerror', e => s.errors.push(e.message));
  await page.setViewportSize({width, height:900});
  await fingerIfPhone(page, width);
  await openHome(page, {features:[...OPERATOR_MENU_FEATURES, 'full_app']});
  const json = (r, data) => r.fulfill({json:data});
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => json(r, FOLDERS));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_timeline', r => json(r, []));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => json(r, []));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_day_lines', r => json(r, r.request().postDataJSON().p_day === DAY ? LINES : {day:r.request().postDataJSON().p_day, off:[], lines:[]}));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const q = new URL(r.request().url()).searchParams, id = q.get('id') || '', kind = q.get('kind');
    if (r.request().method() !== 'GET' || (kind && kind !== 'eq.note')) return json(r, []);
    if (['metadata->wardrobe->worn', 'metadata->habit->>day', 'metadata->>folder_id'].some(k => q.has(k))) return json(r, []); // 그날 생활 줄은 따로 시험한다
    const ids = id.startsWith('in.(') ? id.slice(4, -1).split(',') : id ? [id.slice(3)] : null, only = (q.get('or') || '').match(/folder_id\.in\.\(([^)]*)\)/)?.[1].split(',');
    const rows = s.notes.filter(n => (!ids || ids.includes(n.id)) && (!only || only.includes(n.metadata.folder_id))), from = Number(q.get('offset') || 0);
    return json(r, rows.slice(from, from + Number(q.get('limit') || 1000)));
  });
  return s;
}
const view = page => page.evaluate(() => window.KPTURouter.current);
const index = page => page.evaluate(() => navigation.currentEntry.index);
const detail = page => page.locator('#diaryRoot [data-diary-detail]');
async function openLines(page, width) {
  if (width <= 760) await openDayView(page); else await navClick(page.locator('.app-nav [data-view="diary"]'));
  await page.locator(`#diaryRoot [data-diary-day="${DAY}"]`).click();
  await expect(detail(page).locator('[data-diary-tab="lines"]')).toHaveText('이 날 기록');
  await detail(page).locator('[data-diary-tab="lines"]').click();
  await expect(detail(page).locator('[data-ddl-row^="note:"]')).toHaveCount(CASES.length);
}
async function tapAndBack(page, [name, ref, , to, shown]) {
  const from = await index(page), line = detail(page).locator(`[data-ddl-row*="${ref}"] [data-ddl-open]`);
  await line.click();
  await expect.poll(() => view(page), {message:`${name}: 여는 화면`}).toBe(to);
  await shown(page);
  expect.soft(await index(page), `${name}: 이동 기록 한 칸`).toBe(from + 1);
  await page.goBack();
  await expect.poll(() => view(page), {message:`${name}: 뒤로가기 한 번 = 일기`, timeout:8000}).toBe('diary');
  await expect(detail(page).locator('[data-diary-tab="lines"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(line).toBeInViewport();
  expect(await index(page)).toBe(from);
}
for (const width of [412, 884, 1280]) {
  for (const one of CASES) test(`[이 날 기록] ${one[0]} 줄: 그 기록이 열리고 뒤로가기 한 번 = 그 줄 ${width}`, async ({page}) => {
    const s = await fixture(page, width); await openLines(page, width);
    await tapAndBack(page, one); await tapAndBack(page, one); // 두 번째는 그 화면을 이미 받아 둔 뒤
    expect(s.errors).toEqual([]);
  });
  test(`[이 날 기록] 옷장·노트에 먼저 다녀왔고 그사이 새로 생긴 옷이어도 그 옷이 열린다 ${width}`, async ({page}) => {
    const s = await fixture(page, width), late = s.notes.shift();
    for (const to of ['wardrobe', 'basket']) { await page.evaluate(v => window.KPTUDeferredFeatures?.openView ? window.KPTUDeferredFeatures.openView(v) : window.KPTURouter.go(v), to); await expect.poll(() => view(page)).toBe(to); await page.waitForTimeout(500); }
    s.notes.unshift(late);
    await openLines(page, width);
    for (const one of CASES) await tapAndBack(page, one);
    expect(s.errors).toEqual([]);
  });
}
