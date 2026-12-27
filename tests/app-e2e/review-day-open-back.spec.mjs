// 돌아보기 달력 '그날' 줄 → 누른 그 기록이 바로 열리고, 뒤로가기 한 번이면 펼친 날·스크롤 그대로(요청 #4182 뒤이음). 가짜 자료만.
// 옷·식물(생활이 관리하는 노트)은 '그날 업무 기록'이 아니라 '그날 생활'에 있고(2026-12-27 사용자 결정) 같은 여는 길로 열린다 — 노트 화면을 거치지 않고 한 칸. 노트 화면에 남은 자리(폴더 안·다른 노트)가 있을 때를 모두 본다.
import {test, expect as base} from '@playwright/test';
import {openReviewHome, SB} from './helpers/review-report-server.mjs';
import {folder, note, U, DEF, P} from './helpers/wardrobe-server.mjs';
import {PDEF, PL, HOME} from './helpers/plants-server.mjs';
import {REASON, PAST_DAY} from '../../app/life-past-model.mjs';

const expect = base.configure({timeout:15000});
test.describe.configure({timeout:90000});
const D13 = '2026-12-13', at = clock => `${D13}T${clock}:00+09:00`;
const PAST_DEF = [{id:'p_past0001', name:REASON, type:'select', options:[{id:'o_past0001', name:'나눔', color:3}]}, {id:'p_past0002', name:PAST_DAY, type:'date'}];
const FOLDERS = [folder(1, '가상 옷장', null, {props_def:[...DEF, ...PAST_DEF], table_view:{wardrobe:{on:true}, life:'wardrobe'}}), folder(2, '상의', U(1)), folder(5, '가상 서랍'), folder(7, '가상 식물', null, {props_def:[...PDEF, ...PAST_DEF], table_view:{life:'plants'}})];
const pastProps = {p_past0001:'o_past0001', p_past0002:'2026-12-01'};
const day = (id, title, where, clock, extra = {}) => note(id, title, where, {occurred_at:at(clock), created_at:at(clock), updated_at:at(clock), raw_text:`${title} 본문`, ...extra});
const NOTES = () => [
  day(U(101), '가상 회색 니트', U(2), '09:00', {props:{[P.price.id]:39000}}),
  day(U(102), '가상 보낸 셔츠', U(2), '09:10', {props:pastProps}),
  day(U(201), '가상 몬스테라', U(7), '09:20', {props:{[PL.no]:'P-001', [PL.place]:HOME}}),
  day(U(202), '가상 보낸 선인장', U(7), '09:30', {props:{[PL.no]:'P-002', ...pastProps}}),
  day(U(301), '가상 그날 노트', U(5), '10:00'),
  day(U(302), '가상 폴더 없는 노트', null, '10:10'),
  day(U(303), '가상 옛 노트', U(5), '10:20', {created_at:'2024-01-02T01:00:00Z', updated_at:'2024-01-02T01:00:00Z'}),
  note(U(305), '가상 열어 둔 노트', U(5), {raw_text:'열어 둔 노트 본문'}),
  ...Array.from({length:30}, (_, i) => note(U(400 + i), `가상 채움 ${i}`, U(5), {raw_text:'채움'})),
];
const UPDATE = {id:U(501), kind:'basket', raw_text:'가상 업데이트 줄', doc:null, occurred_at:at('11:00'), created_at:at('11:00'), updated_at:at('11:00'), archived_at:null, ai_export_allowed:true, attachments:[], metadata:{}};

// 서버가 받은 조건(or=…)을 그대로 따른다: 뺄 폴더 id와, id 없이 이름만 적힌 옛 노트의 뺄 이름.
const passes = or => {
  const ids = or.match(/folder_id\.not\.in\.\(([^)]*)\)/)?.[1].split(','), names = [...(or.match(/folder\.not\.in\.\(([^)]*)\)/)?.[1] || '').matchAll(/"([^"]*)"/g)].map(m => m[1]);
  return n => !ids || (n.metadata.folder_id ? !ids.includes(n.metadata.folder_id) : !names.includes(n.metadata.folder));
};
const server = (page, notes = NOTES(), state = {}) => async () => {
  const json = (r, data) => r.fulfill({json:data});
  await page.route(`${SB}/rest/v1/app_note_folders**`, r => (r.request().method() !== 'GET' ? r.fallback() : state.down ? r.fulfill({status:503, json:{message:'x'}}) : json(r, FOLDERS)));
  await page.route(`${SB}/rest/v1/app_note_timeline**`, r => json(r, []));
  await page.route(`${SB}/rest/v1/app_notes**`, r => {
    const q = new URL(r.request().url()).searchParams, kind = q.get('kind'), id = q.get('id') || '', dated = q.get('occurred_at');
    if (r.request().method() !== 'GET' || q.has('metadata->review->>from') || kind === 'eq.diary') return r.fallback();
    const ids = id.startsWith('in.(') ? id.slice(4, -1).split(',') : id ? [id.slice(3)] : null;
    let rows = kind === 'eq.basket' ? [UPDATE] : kind === 'eq.note' ? notes : [...notes, UPDATE];
    if (ids) rows = rows.filter(n => ids.includes(n.id));
    if (!ids && !rows.length) return r.fallback();
    if (q.has('metadata->habit->>day') || q.has('metadata->wardrobe->worn')) return json(r, []);
    const inLife = q.get('metadata->>folder_id')?.match(/^in\.\((.*)\)$/)?.[1].split(','); // '그날 생활'은 생활 폴더의 노트만 따로 묻는다
    if (inLife) rows = rows.filter(n => inLife.includes(n.metadata.folder_id));
    if (dated) { rows = rows.filter(n => n.occurred_at.startsWith(D13)).filter(passes(q.get('or') || '')); if (kind === 'eq.note' && !inLife) (state.reads ||= []).push(q.get('or')); }
    const from = Number(q.get('offset') || 0), folders = (q.get('or') || '').match(/folder_id\.in\.\(([^)]*)\)/)?.[1].split(',');
    if (folders) rows = rows.filter(n => folders.includes(n.metadata.folder_id));
    return json(r, rows.slice(from, from + Number(q.get('limit') || 1000)));
  });
};
const view = page => page.locator('#reviewView');
const panel = page => view(page).locator('[data-rr-day-panel]');
const line = (page, text) => panel(page).locator('.rr-line', {hasText:text});
const current = page => page.evaluate(() => window.KPTURouter.current);
const index = page => page.evaluate(() => navigation.currentEntry.index);
const y = page => page.evaluate(() => Math.round(scrollY));
async function openDay(page) {
  await view(page).locator('[data-rr-made]').waitFor({timeout:20000});
  await view(page).locator(`[data-rr-day="${D13}"]`).click();
  await expect(line(page, '가상 그날 노트')).toBeVisible({timeout:20000});
  await expect(panel(page).locator('[aria-busy="true"]')).toHaveCount(0);
}
const noteText = page => page.locator('#basketView [data-basket-read-text]');
// 줄 → 열린 화면 이름과 그 기록이 보이는 자리
const CASES = {
  '일반 노트':['가상 그날 노트', 'basket', page => expect(noteText(page)).toContainText('가상 그날 노트 본문')],
  '폴더 없는 노트':['가상 폴더 없는 노트', 'basket', page => expect(noteText(page)).toContainText('가상 폴더 없는 노트 본문')],
  '옛 노트':['가상 옛 노트', 'basket', page => expect(noteText(page)).toContainText('가상 옛 노트 본문')],
  '옷 노트':['가상 회색 니트', 'wardrobe', page => expect(page.locator('#wardrobeView [data-lw-detail]')).toContainText('가상 회색 니트'), U(101)],
  '보낸 옷 노트':['가상 보낸 셔츠', 'wardrobe', page => expect(page.locator('#wardrobeView [data-lw-detail]')).toContainText('가상 보낸 셔츠'), U(102)],
  '식물 노트':['가상 몬스테라', 'plants', page => expect(page.locator(`#plantsView [data-lw-detail][data-lw-id="${U(201)}"]`)).toBeVisible(), U(201)],
  '보낸 식물 노트':['가상 보낸 선인장', 'plants', page => expect(page.locator(`#plantsView [data-lw-detail][data-lw-id="${U(202)}"]`)).toBeVisible(), U(202)],
  '업데이트':['가상 업데이트 줄', 'basket', page => expect(page.locator('#basketView [data-basket-read-text]:visible')).toContainText('가상 업데이트 줄')],
};
const screenBack = {basket:'[data-note-back]:visible, .basket-back:visible', wardrobe:'#wardrobeView [data-lw-back]:visible', plants:'#plantsView [data-lw-back]:visible'};
async function tapAndBack(page, [text, to, shown, id], how) {
  // 사람이 굴리면(wheel·touch) 라우터의 자리 되돌리기가 끝난다. 시험의 굴리기에는 그 손짓이 없어 먼저 알린다.
  await page.evaluate(() => window.dispatchEvent(new Event('wheel')));
  // 다 그려진 뒤에 굴린다. 돌아온 직후 줄이 새 요소로 바뀔 수 있어, 요소를 쥐고 기다리는 대신 그 순간의 줄을 한 번에 굴린다.
  await expect(panel(page).locator('[aria-busy="true"]')).toHaveCount(0);
  const el = line(page, id ? '가상 그날 노트' : text); await el.evaluate(n => n.scrollIntoView({block:'center'}));
  const before = await y(page), from = await index(page);
  if (id) await page.evaluate(async id => { void (await import('./memo-open.js')).openSource('note', id); }, id); else await el.click();
  await expect.poll(() => current(page)).toBe(to);
  await shown(page);
  expect.soft(await index(page), `${text}: 이동 기록 한 칸`).toBe(from + 1);
  if (how === 'browser') await page.goBack(); else await page.locator(screenBack[to]).first().click();
  await expect.poll(() => current(page), {message:`${text}: 뒤로가기 한 번(${how}) = 돌아보기`, timeout:10000}).toBe('review');
  await expect(panel(page)).toHaveAttribute('data-rr-day-panel', D13);
  await expect(el).toBeVisible();
  await expect.poll(async () => Math.abs(await y(page) - before), `${text}: 스크롤 그대로(${before})`).toBeLessThanOrEqual(2);
  expect(await index(page)).toBe(from);
}

for (const [size, viewport] of [['폰 412', {width:412, height:900}], ['폴드 884', {width:884, height:1000}], ['PC 1280', {width:1280, height:900}]]) test.describe(size, () => {
  test.use({viewport, hasTouch:viewport.width < 1000});
  const open = page => openReviewHome(page, {query:'?view=review&rp=week.2026-12-13', beforeLoad:server(page)});
  for (const [name, one] of Object.entries(CASES)) test(`${name}: 누른 그 기록이 열리고 뒤로가기 한 번 = 돌아보기 그 자리`, async ({page}) => {
    const {seen} = await open(page); await openDay(page);
    await tapAndBack(page, one, 'browser');
    // 노트의 화면 뒤로 단추는 폰에만 있다(PC·폴드는 두 칸)
    if (await page.evaluate(() => innerWidth) < 761 || one[1] !== 'basket') await tapAndBack(page, one, 'screen');
    else await tapAndBack(page, one, 'browser');
    expect(seen.errors).toEqual([]);
  });

  test('노트 화면에서 폴더에 들어가 다른 노트를 열어 둔 뒤에도 누른 노트가 열리고 한 번에 돌아온다', async ({page}) => {
    const {seen} = await openReviewHome(page, {query:`?view=basket&pane=note&folder=${U(5)}`, beforeLoad:server(page)});
    const rows = page.locator('#basketView #noteRows');
    await rows.locator(`[data-nx-note="${U(305)}"]`).first().click();
    await expect(noteText(page)).toContainText('열어 둔 노트 본문');
    await page.evaluate(() => window.KPTURouter.go('review'));
    await openDay(page);
    for (const name of ['일반 노트', '폴더 없는 노트', '옷 노트', '업데이트']) await tapAndBack(page, CASES[name], 'browser');
    expect(seen.errors).toEqual([]);
  });

  test('옷 60벌 넘게 섞인 날: 업무 기록에는 업무 노트만 보이고 자리·제목 개수가 맞는다', async ({page}) => {
    const many = Array.from({length:70}, (_, i) => day(U(600 + i), `가상 옷 ${i}`, i % 2 ? U(2) : U(1), '08:00'));
    const state = {}, old = day(U(700), '가상 이름만 적힌 옷', null, '08:30', {metadata:{folder:'가상 옷장'}});
    const {seen} = await openReviewHome(page, {query:'?view=review&rp=week.2026-12-13', beforeLoad:server(page, [...many, old, ...NOTES()], state)});
    await view(page).locator('[data-rr-made]').waitFor({timeout:20000});
    // 펼치는 동안 보인 '그날 업무 기록 n' 제목을 모두 모은다(자리 잡을 때와 다 읽은 뒤가 같아야 깜박이지 않는다)
    await page.evaluate(() => { const got = window.__counts = new Set(); new MutationObserver(() => { for (const h of document.querySelectorAll('[data-rr-day-panel] h3')) if (h.textContent.startsWith('그날 업무 기록')) got.add(h.textContent); }).observe(document.querySelector('#reviewView'), {childList:true, subtree:true}); });
    await view(page).locator(`[data-rr-day="${D13}"]`).click();
    await expect(line(page, '가상 그날 노트')).toBeVisible({timeout:20000});
    await expect(panel(page).locator('[aria-busy="true"]')).toHaveCount(0);
    const titles = await panel(page).locator('.rr-line').filter({has:page.locator('.rr-kind', {hasText:/^노트$/})}).allTextContents();
    expect(titles.map(t => t.replace(/^노트/, '').replace(/^\d+:\d+ /, '')).sort()).toEqual(['가상 그날 노트', '가상 옛 노트', '가상 폴더 없는 노트']);
    const work = panel(page).locator('h3:has-text("그날 업무 기록")'), n = await panel(page).locator('h3:has-text("그날 업무 기록") + ul > li').count();
    await expect(work).toHaveText(`그날 업무 기록 ${n}`);
    expect(await page.evaluate(() => [...window.__counts])).toEqual([`그날 업무 기록 ${n}`]);
    expect(state.reads).toHaveLength(1); // 하루 노트는 한 번만 읽는다
    expect(seen.errors).toEqual([]);
  });

  test('폴더 목록을 못 읽으면 노트를 섞거나 말없이 빼지 않고 알린다 → [다시]로 업무 노트가 보인다', async ({page}) => {
    const state = {down:true};
    await openReviewHome(page, {query:'?view=review&rp=week.2026-12-13', beforeLoad:server(page, NOTES(), state)});
    await view(page).locator('[data-rr-made]').waitFor({timeout:20000});
    await view(page).locator(`[data-rr-day="${D13}"]`).click();
    await expect(panel(page)).toContainText('일부를 불러오지 못했어요', {timeout:20000});
    await expect(line(page, '가상 업데이트 줄')).toBeVisible();
    await expect(line(page, '가상 그날 노트')).toHaveCount(0);
    await expect(line(page, '가상 회색 니트')).toHaveCount(0);
    state.down = false;
    await panel(page).locator('[data-rr-day-retry]').click();
    await expect(line(page, '가상 그날 노트')).toBeVisible({timeout:20000});
    const life = panel(page).locator('h3:has-text("그날 생활") + ul > li');
    await expect(life.filter({hasText:'가상 회색 니트'})).toHaveCount(1); await expect(line(page, '가상 회색 니트')).toHaveCount(1); // 업무 기록에는 섞이지 않는다
    await expect(life.filter({hasText:'가상 몬스테라'})).toHaveCount(1);
    await expect(panel(page)).not.toContainText('일부를 불러오지 못했어요');
  });
});
