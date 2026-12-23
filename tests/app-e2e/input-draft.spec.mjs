// 요청 #5020 쓰던 글 서버 임시 저장(설계 docs/design/input-resume.md 3절, app/input-draft.js). 2026-12-23 사용자 결정:
// 앱이 꺼졌다 켜지면 "쓰던 글이 있어요 [이어 쓰기] [버리기]" 한 줄, 저장하거나 닫으면 바로 지운다.
// 새 문서로 다시 열기(page.reload)가 '폰이 앱을 끔'이다: 이 탭의 메모리에 있던 글은 모두 사라진다.
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {serveBuiltShell} from './helpers/built-shell.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import {installDraftServer} from './helpers/input-draft-server.mjs';

const TEXT = '쓰던 글 하나 둘';
const WINDOWS = [
  {kind: 'report', name: '사업 보고', box: '#meetingModal', field: '#meetingTranscriptDoc .ProseMirror', close: '#meetingModal [data-close="meetingModal"]'},
  {kind: 'update', name: '잊지 말기', box: '#edWindow', field: '#edWindow .ed-window-body .ProseMirror', close: '#edWindow .ed-window-close'},
  {kind: 'note', name: '노트', box: '#edWindow', field: '#edWindow .ed-window-body .ProseMirror', close: '#edWindow .ed-window-close'},
  {kind: 'task', name: '할 일', box: '#eventModal', field: '#eventTitle', close: '#eventModal [data-close="eventModal"]'},
  {kind: 'event', name: '일정', box: '#eventModal', field: '#eventTitle', close: '#eventModal [data-close="eventModal"]'},
  {kind: 'diary', name: '하루 기록', box: '#diaryView [data-diary-editor]', field: '#diaryView .ProseMirror', close: '#diaryView [data-diary-editor] .icon-btn[data-diary-editor-close]'},
];
const SIZES = [['PC 1280', {width: 1280, height: 860}], ['폰 412', {width: 412, height: 860}]];
const bar = page => page.locator('#noticeBar .kptu-notice-line[data-notice="input-draft"]:not([hidden])');
const textOf = locator => locator.evaluate(el => el.isContentEditable ? el.textContent : el.value);

async function open(page, w) {
  if (w.kind === 'update') await page.evaluate(() => window.KPTUQuickWrite.open('update'));
  else {
    await page.locator('#appView>.app-topline [data-quick-add]').evaluate(b => b.click());
    await page.locator(`#toplineAddMenu [data-topline-add="${w.kind}"]`).evaluate(b => b.click());
  }
  if (w.kind === 'report') { const sheet = page.locator('#reportKindSheet'); await expect(sheet).toBeVisible(); await sheet.locator('[data-sheet-value="meeting"]').click(); }
  await expect(page.locator(w.box)).toBeVisible();
  await expect(page.locator(w.field).first()).toBeVisible();
}
async function write(page, w, text = TEXT) {
  const field = page.locator(w.field).first();
  await field.click(); await page.keyboard.type(text);
  await expect.poll(() => textOf(field)).toContain(text);
}
// 폰이 앱을 뒤로 보냄: 화면 숨김 알림.
const hide = page => page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'hidden'});
  document.dispatchEvent(new Event('visibilitychange'));
});
async function reopen(page) { await page.reload(); await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, {timeout: 20000}); }
async function start(page, size, state = {}) {
  await page.setViewportSize(size);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page, {beforeLoad: () => installDraftServer(page, state)});
  await expect.poll(() => state.log.some(x => x.name === 'list')).toBe(true);
  return {state, errors};
}

for (const [label, size] of SIZES) for (const w of WINDOWS) {
  test(`A2 ${label} ${w.name}: 글 → 숨김 → 새로 열기 → 한 줄 → [이어 쓰기] → 같은 글, 닫으면 남지 않음`, async ({page}) => {
    const {state, errors} = await start(page, size);
    await open(page, w); await write(page, w); await hide(page);
    await expect.poll(() => state.live().map(r => r.kind)).toEqual([w.kind]);
    await reopen(page);
    await expect(bar(page)).toHaveCount(1); await expect(bar(page).locator('[role="status"]')).toHaveText('쓰던 글이 있어요');
    await expect(page.locator(w.box)).toBeHidden();
    await bar(page).getByRole('button', {name: '이어 쓰기'}).click();
    await expect(page.locator(w.box)).toBeVisible();
    await expect.poll(() => textOf(page.locator(w.field).first())).toBe(TEXT);
    await expect(bar(page)).toHaveCount(0); expect(state.live()).toHaveLength(1);
    // 이어 쓴 글도 맡겨진다.
    await page.locator(w.field).first().click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' 셋');
    await expect.poll(() => JSON.stringify(state.live()[0]?.body || ''), {timeout: 15000}).toContain(TEXT + ' 셋');
    expect(state.live()).toHaveLength(1);
    // 닫기: 지금 있던 물음 한 번만, 그 뒤 맡긴 것도 없다.
    await page.locator(w.close).first().click();
    if (w.box === '#edWindow') await page.locator('#edwCloseSheet [data-sheet-value="close"]').click();
    else if (w.box !== '#eventModal') await page.locator('.kptu-ask').getByRole('button', {name: '닫기'}).click();
    await expect(page.locator(w.box)).toBeHidden(); await expect.poll(() => state.live().length).toBe(0);
    await reopen(page); await expect.poll(() => state.log.at(-1).name).toBe('list'); await page.waitForTimeout(300); await expect(bar(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('[버리기]: 줄이 없어지고 다시 열어도 없다. 여러 개면 줄마다 이름이 붙고 하나씩 넘긴다', async ({page}) => {
  const state = {rows: new Map()}; await installDraftServer(page, state);
  state.seed('00000000-0000-4000-8000-000000000001', 'note', {label: '가상 회의 정리', title: '가상 회의 정리', doc: null, files: 0});
  state.seed('00000000-0000-4000-8000-000000000002', 'task', {label: '가상 할 일', title: '가상 할 일'});
  const keep = state.rows; await start(page, SIZES[1][1], state); expect(state.rows).toBe(keep);
  await expect(bar(page)).toContainText('쓰던 글이 있어요 — 할 일 · 가상 할 일'); await expect(bar(page).locator('.kptu-notice-bar-count')).toHaveText('1/2');
  await bar(page).getByRole('button', {name: '버리기'}).click();
  await expect(bar(page).locator('[role="status"]')).toHaveText('쓰던 글이 있어요'); expect(state.live().map(r => r.kind)).toEqual(['note']);
  await bar(page).getByRole('button', {name: '버리기'}).click(); await expect(bar(page)).toHaveCount(0);
  await reopen(page); await page.waitForTimeout(800); await expect(bar(page)).toHaveCount(0);
});

test('[저장]이 실패하면 맡긴 글이 그대로 남아 있다', async ({page}) => {
  const {state} = await start(page, SIZES[0][1]); const w = WINDOWS.find(x => x.kind === 'task');
  await open(page, w); await write(page, w); await expect.poll(() => state.live().length, {timeout: 15000}).toBe(1);
  await page.route('**/functions/v1/google-tasks**', route => route.request().method() === 'POST' ? route.fulfill({status: 403, contentType: 'application/json', body: '{"error":"TASKS_SCOPE_REQUIRED"}'}) : route.fallback());
  await page.locator('#saveEventBtn').click(); await expect(page.locator('#eventStatus')).toHaveClass(/error/); await expect(page.locator('#eventModal')).toBeVisible();
  expect(state.live()).toHaveLength(1);
});

// 가짜 기록 서버: 노트·하루 기록·잊지 말기(app_notes)와 사업 보고, Google 할 일·일정 만들기가 성공한다.
async function installRecords(page, notes = []) {
  const json = (route, body, status = 200) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  let n = 0; const stamp = () => `2026-10-06T01:00:${String(++n).padStart(2, '0')}Z`;
  await page.route('**/rest/v1/app_notes**', route => {
    const q = new URL(route.request().url()).searchParams, method = route.request().method(), eq = k => q.get(k)?.replace(/^eq\./, '');
    if (method === 'POST') { const row = {attachments: [], metadata: {}, doc: null, ...route.request().postDataJSON(), id: `00000000-0000-4000-8000-0000000001${String(++n).padStart(2, '0')}`, created_at: stamp(), updated_at: stamp()}; notes.push(row); return json(route, [row], 201); }
    const list = notes.filter(r => ['id', 'kind', 'updated_at'].every(k => !eq(k) || String(r[k]) === eq(k)) && q.getAll('journal_day').every(v => v.startsWith('eq.') ? r.journal_day === v.slice(3) : v.startsWith('gte.') ? r.journal_day >= v.slice(4) : v.startsWith('lte.') ? r.journal_day <= v.slice(4) : true));
    if (method === 'PATCH') { for (const r of list) Object.assign(r, route.request().postDataJSON(), {updated_at: stamp()}); return json(route, list); }
    return json(route, list);
  });
  await page.route('**/rest/v1/app_meetings**', route => route.request().method() === 'POST' ? json(route, [{...route.request().postDataJSON(), id: '00000000-0000-4000-8000-0000000000bb'}], 201) : route.fallback());
  await page.route('**/functions/v1/google-calendar**', route => route.request().method() === 'POST' ? json(route, {ok: true, event: {id: 'ev1', calendarId: route.request().postDataJSON().calendar_id, title: route.request().postDataJSON().title, location: route.request().postDataJSON().location}}) : route.fallback());
  await page.route('**/functions/v1/google-tasks**', route => route.request().method() === 'POST' ? json(route, {ok: true, task: {id: 'new', taskListId: '@default', title: route.request().postDataJSON().title, status: 'needsAction'}, links: []}) : route.fallback());
  return notes;
}
const SAVE = {report: '#saveMeetingBtn', update: '#edWindow [data-edw-save]', note: '#edWindow [data-edw-save]', task: '#saveEventBtn', event: '#saveEventBtn', diary: '#diaryView [data-diary-save]'};
for (const w of WINDOWS) test(`A2 ${w.name}: [저장]하면 맡긴 글이 지워지고 다시 열어도 없다`, async ({page}) => {
  const {state} = await start(page, SIZES[1][1]); await installRecords(page);
  await open(page, w);
  if (w.kind === 'report') { const name = page.locator('#meetingNameSelect'); if (await name.count()) await name.selectOption('__other__').catch(() => {}); await page.locator('#meetingTitle').fill('가상 회의'); }
  await write(page, w); await hide(page); await expect.poll(() => state.live().length).toBe(1);
  await page.locator(SAVE[w.kind]).click();
  await expect(page.locator(w.box)).toBeHidden({timeout: 15000}); await expect.poll(() => state.live().length).toBe(0);
  await reopen(page); await page.waitForTimeout(500); await expect(bar(page)).toHaveCount(0);
});

const paragraph = text => ({v: 'ed1', doc: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text}]}]}});
const DAY = '2026-10-06', diaryRow = text => ({id: '00000000-0000-4000-8000-0000000000d1', kind: 'diary', journal_day: DAY, raw_text: text, doc: null, attachments: [], metadata: {}, created_at: '2026-10-06T00:00:00Z', updated_at: '2026-10-06T00:00:00Z'});
const diary = WINDOWS.find(x => x.kind === 'diary');
for (const changed of [false, true]) test(`고치던 하루 기록: ${changed ? '그사이 글이 바뀌었으면 덮지 않고 아래에 붙인 뒤 알린다' : '글이 그대로면 쓰던 글 그대로'}`, async ({page}) => {
  const notes = [diaryRow('처음 글')], {state} = await start(page, SIZES[0][1]); await installRecords(page, notes);
  await open(page, diary); await expect(page.locator(diary.field)).toHaveText('처음 글');
  await page.locator(diary.field).click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' 고침'); await hide(page);
  await expect.poll(() => state.live().map(r => r.target)).toEqual([notes[0].id]);
  if (changed) Object.assign(notes[0], {raw_text: '다른 곳 글', updated_at: '2026-10-06T00:30:00Z'});
  await reopen(page); await bar(page).getByRole('button', {name: '이어 쓰기'}).click();
  if (changed) {
    await expect(page.locator(`${diary.field}>p`)).toHaveText(['다른 곳 글', '처음 글 고침']);
    await expect(page.locator('[data-diary-editor-status]')).toContainText('덮지 않았어요');
  } else { await expect(page.locator(diary.field)).toHaveText('처음 글 고침'); await expect(page.locator('[data-diary-editor-status]')).toHaveText(''); }
  expect(notes[0].raw_text).toBe(changed ? '다른 곳 글' : '처음 글');
});

for (const pick of ['이어 쓰기', '버리기']) test(`고치는 기록에 다른 창에서 쓰던 글이 있으면 그 자리에서 묻는다: [${pick}]`, async ({page}) => {
  const row = diaryRow('처음 글'), {state} = await start(page, SIZES[1][1]); await installRecords(page, [row]);
  await open(page, diary); await expect(page.locator(diary.field)).toHaveText('처음 글');
  state.seed('00000000-0000-4000-8000-000000000009', 'diary', {label: '가상', day: DAY, doc: paragraph('먼저 쓰던 글'), files: 0}, {target: row.id, base: 'old'});
  await page.locator(diary.field).click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' 새로'); await hide(page);
  await expect(bar(page)).toContainText('이 하루 기록에 쓰던 글이 따로 있어요'); expect(state.live().map(r => r.body.doc.doc.content[0].content[0].text)).toEqual(['먼저 쓰던 글']);
  await bar(page).getByRole('button', {name: pick}).click(); await expect(bar(page)).toHaveCount(0);
  const all = pick === '버리기' ? ['처음 글 새로'] : ['먼저 쓰던 글', '처음 글 새로'];
  await expect(page.locator(`${diary.field}>p`)).toHaveText(all);
  await expect.poll(() => state.live().map(r => r.body.doc.doc.content.map(p => p.content[0].text))).toEqual([all]);
});

test("새로 고침 물음에서 '저장 안 함'을 고른 글은 새 화면에서 다시 묻지 않는다", async ({page}) => {
  await serveBuiltShell(page, testOrigin); // 새 판 안내(KPTUReloadGuard)는 판 번호가 붙은 배포 모양에서만 켜진다
  const {state} = await start(page, SIZES[1][1]); const w = WINDOWS.find(x => x.kind === 'task');
  await open(page, w); await write(page, w); await hide(page); await expect.poll(() => state.live().length).toBe(1);
  await page.evaluate(() => window.KPTUReloadGuard.allow());
  const loaded = page.waitForEvent('load'); await page.locator('.kptu-ask').getByRole('button', {name: '저장 안 함'}).click(); await loaded;
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, {timeout: 20000}); await page.waitForTimeout(500);
  expect(state.live()).toHaveLength(0); await expect(bar(page)).toHaveCount(0);
});

test('두 탭에서 각각 쓰던 새 글은 서로 덮지 않고, 다른 탭이 이어받아도 이 탭의 글은 새로 맡겨진다', async ({page, context}) => {
  const {state} = await start(page, SIZES[0][1]); const w = WINDOWS.find(x => x.kind === 'note');
  await open(page, w); await write(page, w, '첫째 창 글'); await hide(page); await expect.poll(() => state.live().length).toBe(1);
  const other = await context.newPage(); await start(other, SIZES[0][1], state);
  await bar(other).getByRole('button', {name: '이어 쓰기'}).click(); await expect.poll(() => textOf(other.locator(w.field).first())).toBe('첫째 창 글');
  await page.bringToFront(); await page.locator(w.field).first().click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' 더');
  await expect.poll(() => state.live().map(r => r.body.label).sort(), {timeout: 15000}).toEqual(['첫째 창 글', '첫째 창 글 더']);
});

test('서버가 실패하거나 함수가 아직 없어도 쓰던 창은 멀쩡하고, 없으면 다시 부르지 않는다', async ({page}) => {
  const {state, errors} = await start(page, SIZES[1][1], {fail: true}); const w = WINDOWS.find(x => x.kind === 'note');
  await open(page, w); await write(page, w); await hide(page); await page.waitForTimeout(500);
  await expect(page.locator(w.box)).toBeVisible(); expect(await textOf(page.locator(w.field).first())).toBe(TEXT); await expect(page.locator('#kptuNotice:not([hidden])')).toHaveCount(0);
  // 앞 화면이 떠나며 보낸 저장이 섞이므로, 새 화면의 목록 부름부터만 센다.
  const lists = () => state.log.filter(x => x.name === 'list').length, before = lists();
  Object.assign(state, {fail: false, absent: true}); await reopen(page); await expect.poll(lists).toBe(before + 1);
  await open(page, w); await write(page, w); await hide(page); await page.waitForTimeout(500);
  expect(state.log.slice(state.log.findLastIndex(x => x.name === 'list')).map(x => x.name)).toEqual(['list']); expect(errors).toEqual([]);
});

test('되찾지 못하는 사진·첨부는 이어 쓸 때 말하고, 다른 창이 열려 있으면 덮어 열지 않는다', async ({page}) => {
  const state = {rows: new Map()}; await installDraftServer(page, state);
  state.seed('00000000-0000-4000-8000-000000000003', 'note', {label: '가상', title: '가상 제목', doc: null, files: 2});
  await start(page, SIZES[0][1], state);
  await open(page, WINDOWS.find(x => x.kind === 'event')); await bar(page).getByRole('button', {name: '이어 쓰기'}).click();
  await expect(page.locator('#kptuNotice')).toContainText('열어 둔 창을 먼저'); expect(state.live()).toHaveLength(1); await expect(page.locator('#edWindow')).toHaveCount(0);
  await page.locator('#eventModal [data-close="eventModal"]').click(); await bar(page).getByRole('button', {name: '이어 쓰기'}).click();
  await expect(page.locator('#edwNoteTitle')).toHaveValue('가상 제목'); await expect(page.locator('#edWindow .ed-window-status')).toContainText('사진·첨부는 되찾지 못했어요'); // 큰 창은 작은 알림을 덮으므로 창 안에 말한다
});
