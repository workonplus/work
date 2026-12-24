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
  if (w.kind === 'update') await page.evaluate(() => { void window.KPTUQuickWrite.open('update'); }); // 걸기만 한다: 창이 열리며 주소 기록을 쓰는 동안 약속을 붙잡고 있으면 CI 브라우저가 이 호출을 끊는다(#3383)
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
  const order = []; await page.route('**/rest/v1/rpc/app_input_draft_drop', async route => { await new Promise(r => setTimeout(r, 400)); order.push('지움'); await route.fallback().catch(() => {}); });
  page.on('request', r => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) order.push('새로 열기'); }); // 느린 망에서도 새 화면이 지우기를 앞지르지 않는다
  await page.evaluate(() => window.KPTUReloadGuard.allow());
  const loaded = page.waitForEvent('load'); await page.locator('.kptu-ask').getByRole('button', {name: '저장 안 함'}).click(); await loaded;
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, {timeout: 20000}); await page.waitForTimeout(500);
  expect(order).toEqual(['지움', '새로 열기']); expect(state.live()).toHaveLength(0); await expect(bar(page)).toHaveCount(0);
});

test('두 탭에서 각각 쓰던 새 글은 서로 덮지 않고, 다른 탭이 이어받아도 이 탭의 글은 새로 맡겨진다', async ({page, context}) => {
  const {state} = await start(page, SIZES[0][1]); const w = WINDOWS.find(x => x.kind === 'note');
  await open(page, w); await write(page, w, '첫째 창 글'); await hide(page); await expect.poll(() => state.live().length).toBe(1);
  const other = await context.newPage(); await start(other, SIZES[0][1], state);
  await bar(other).getByRole('button', {name: '이어 쓰기'}).click(); await expect.poll(() => textOf(other.locator(w.field).first())).toBe('첫째 창 글');
  await page.bringToFront(); await page.locator(w.field).first().click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' 더');
  await expect.poll(() => state.live().map(r => r.body.label).sort(), {timeout: 15000}).toEqual(['첫째 창 글', '첫째 창 글 더']);
});

test('서버가 실패하거나 거절(403)해도 쓰던 창은 멀쩡하고, 거절이면 다시 부르지 않는다', async ({page}) => {
  const {state, errors} = await start(page, SIZES[1][1], {fail: true}); const w = WINDOWS.find(x => x.kind === 'note');
  await open(page, w); await write(page, w); await hide(page); await page.waitForTimeout(500);
  await expect(page.locator(w.box)).toBeVisible(); expect(await textOf(page.locator(w.field).first())).toBe(TEXT); await expect(page.locator('#kptuNotice:not([hidden])')).toHaveCount(0);
  // 앞 화면이 떠나며 보낸 저장이 섞이므로, 새 화면의 목록 부름부터만 센다.
  const lists = () => state.log.filter(x => x.name === 'list').length, before = lists();
  Object.assign(state, {fail: false, denied: true}); await reopen(page); await expect.poll(lists).toBe(before + 1);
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

// ── 검증에서 나온 네 가지(2026-12-23) ──
const KEPT = '하나뿐인 글', ID = '00000000-0000-4000-8000-000000000011';
const bodies = {
  note: {label: KEPT, title: '', doc: paragraph(KEPT), files: 0},
  update: {label: KEPT, doc: paragraph(KEPT), places: [], files: 0},
  report: {label: KEPT, kind: 'meeting', title: '가상 회의', at: '2026-10-06T10:00', location: '', attendees: '', round: '', shortName: '', targets: [], event: null, transcript: KEPT, transcriptDoc: null, notes: '', notesDoc: null, actions: [], typed: {title: '', due: ''}, files: 0},
  diary: {label: KEPT, day: DAY, doc: paragraph(KEPT), comments: null, files: 0},
};
const lineCount = (page, n) => expect(bar(page)).toHaveCount(n);
const counted = (state, name) => state.log.filter(x => x.name === name).length;
const show = page => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'visible'}); document.dispatchEvent(new Event('visibilitychange')); });

for (const kind of ['note', 'update', 'diary']) test(`① ${kind}: [이어 쓰기] 뒤 편집기를 못 받은 창을 닫아도 글은 서버에 남고 줄이 다시 나온다`, async ({page}) => {
  const state = {rows: new Map()}, w = WINDOWS.find(x => x.kind === kind); await installDraftServer(page, state); state.seed(ID, kind, bodies[kind]);
  await start(page, SIZES[1][1], state); await installRecords(page);
  await page.route('**/prosemirror.min.mjs*', route => route.abort('internetdisconnected'));
  await bar(page).getByRole('button', {name: '이어 쓰기'}).click(); await expect(page.locator(w.box)).toBeVisible();
  await expect(page.locator(kind === 'diary' ? '[data-diary-editor-status]' : '#edWindow .ed-window-status')).toContainText('불러오지 못했어요');
  await expect(page.locator(w.field)).toHaveCount(0);
  await hide(page); await show(page);
  await page.locator(w.close).first().click(); await expect(page.locator(w.box)).toBeHidden(); // 버릴 글이 없으니 묻지 않는다
  await lineCount(page, 1); await page.waitForTimeout(500);
  expect(counted(state, 'drop')).toBe(0); expect(state.live().map(r => r.body.label)).toEqual([KEPT]);
  // 앱을 다시 열면 그 글을 그대로 이어 쓴다.
  await page.unroute('**/prosemirror.min.mjs*'); await reopen(page); await bar(page).getByRole('button', {name: '이어 쓰기'}).click();
  await expect.poll(() => textOf(page.locator(w.field).first())).toBe(KEPT); await lineCount(page, 0);
});
test('① 사업 보고: 편집기를 못 받으면 글자 칸으로 보이고, 보인 글만 닫을 때 지운다', async ({page}) => {
  const state = {rows: new Map()}, w = WINDOWS[0]; await installDraftServer(page, state); state.seed(ID, 'report', bodies.report);
  let open; const wait = new Promise(r => { open = r; });
  await page.route('**/prosemirror.min.mjs*', async route => { await wait; await route.abort('internetdisconnected').catch(() => {}); });
  await start(page, SIZES[1][1], state); await bar(page).getByRole('button', {name: '이어 쓰기'}).click(); await expect(page.locator(w.box)).toBeVisible();
  await expect(page.locator('#meetingTitle')).toHaveValue('가상 회의');
  const shut = async () => { await page.locator(w.close).click(); await page.locator('.kptu-ask').getByRole('button', {name: '닫기'}).click(); await expect(page.locator(w.box)).toBeHidden(); };
  await shut(); await lineCount(page, 1); expect(state.live()).toHaveLength(1); // 글이 아직 안 보인 창
  open(); await bar(page).getByRole('button', {name: '이어 쓰기'}).click(); await expect(page.locator('#meetingTranscript')).toBeVisible(); await expect(page.locator('#meetingTranscript')).toHaveValue(KEPT);
  await page.waitForTimeout(200); await shut(); await expect.poll(() => state.live().length).toBe(0); await lineCount(page, 0);
});

test('② 저장했는데 지우기가 닿지 못하면 다시 보내 지우고, 그동안 이 화면에서도 다시 알리지 않는다', async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = WINDOWS.find(x => x.kind === 'task'); await installRecords(page);
  await open(page, w); await write(page, w); await hide(page); await expect.poll(() => state.live().length).toBe(1); await show(page);
  state.failing = ['drop']; await page.locator(SAVE.task).click(); await expect(page.locator(w.box)).toBeHidden({timeout: 15000});
  await expect.poll(() => counted(state, 'drop')).toBe(1); await lineCount(page, 0); expect(state.live()).toHaveLength(1);
  state.failing = null; await expect.poll(() => state.live().length, {timeout: 8000}).toBe(0); expect(counted(state, 'drop')).toBe(2);
  await reopen(page); await page.waitForTimeout(500); await lineCount(page, 0);
});
test('② 지우기가 못 닿은 채 화면이 숨겨지면 그때 한 번 더 보낸다(앱이 꺼져도 다시 뜨지 않게)', async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = WINDOWS.find(x => x.kind === 'task');
  await open(page, w); await write(page, w); await hide(page); await expect.poll(() => state.live().length).toBe(1); await show(page);
  state.failing = ['drop']; await page.locator(w.close).click(); await expect.poll(() => counted(state, 'drop')).toBe(1); await page.waitForTimeout(200);
  state.failing = null; await hide(page); await expect.poll(() => state.live().length, {timeout: 1500}).toBe(0);
  await reopen(page); await page.waitForTimeout(500); await lineCount(page, 0);
});

for (const kind of ['note', 'update', 'task', 'event']) test(`③ ${kind}: 폰 뒤로가기로 묻지 않고 닫히면 마지막 글까지 남아 줄이 뜨고, 이어 써서 저장하면 없어진다`, async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = WINDOWS.find(x => x.kind === kind); await installRecords(page);
  await open(page, w); await write(page, w); // 아직 한 번도 맡기기 전
  await page.goBack(); await expect(page.locator(w.box)).toBeHidden();
  await lineCount(page, 1); expect(JSON.stringify(state.live().map(r => r.body))).toContain(TEXT); expect(counted(state, 'drop')).toBe(0);
  await bar(page).getByRole('button', {name: '이어 쓰기'}).click(); await expect(page.locator(w.box)).toBeVisible();
  await expect.poll(() => textOf(page.locator(w.field).first())).toBe(TEXT); await lineCount(page, 0);
  await page.locator(SAVE[kind]).click(); await expect(page.locator(w.box)).toBeHidden({timeout: 15000});
  await expect.poll(() => state.live().length).toBe(0); await lineCount(page, 0);
});
for (const kind of ['report', 'diary']) test(`③ ${kind}: 뒤로가기는 묻고, [닫기]를 고른 때만 지운다`, async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = WINDOWS.find(x => x.kind === kind); await installRecords(page);
  await open(page, w); await write(page, w); await hide(page); await expect.poll(() => state.live().length).toBe(1); await show(page);
  const ask = page.locator('.kptu-ask');
  await page.goBack(); await expect(ask).toBeVisible(); await ask.getByRole('button').filter({hasNotText: '닫기'}).first().click(); await expect(ask).toHaveCount(0);
  await expect(page.locator(w.box)).toBeVisible(); expect(state.live()).toHaveLength(1);
  await page.goBack(); await ask.getByRole('button', {name: '닫기'}).click(); await expect(page.locator(w.box)).toBeHidden();
  await expect.poll(() => state.live().length).toBe(0); await lineCount(page, 0);
});
test('③ 뒤로가기로 닫은 잊지 말기를 같은 창으로 다시 열면 한 글로 이어지고, 줄에서 버린 글은 다시 채우지 않는다', async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = WINDOWS.find(x => x.kind === 'update'); await installRecords(page);
  const back = async () => { await page.goBack(); await expect(page.locator(w.box)).toBeHidden(); await lineCount(page, 1); };
  await open(page, w); await write(page, w); await back();
  await open(page, w); await expect(page.locator(w.field)).toHaveText(TEXT); await lineCount(page, 0);
  await page.locator(w.field).click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' 셋'); await back();
  expect(state.live().map(r => r.body.label)).toEqual([TEXT + ' 셋']);
  await bar(page).getByRole('button', {name: '버리기'}).click(); await lineCount(page, 0); expect(state.live()).toHaveLength(0);
  await open(page, w); await expect(page.locator(w.field)).toHaveText('');
});
test('③ 저장 중에 뒤로가기로 닫혀도 저장이 끝나면 쓰던 글로 남지 않고, 저장이 실패하면 남는다', async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = WINDOWS.find(x => x.kind === 'update'); await installRecords(page);
  for (const ok of [true, false]) {
    let go; const wait = new Promise(r => { go = r; });
    const slow = async route => { if (route.request().method() !== 'POST') return route.fallback(); await wait; return ok ? route.fallback() : route.fulfill({status: 400, contentType: 'application/json', body: '{"message":"synthetic"}'}); };
    await page.route('**/rest/v1/app_notes**', slow);
    await page.evaluate(() => { void window.KPTUQuickWrite.open('update'); }); // 걸기만 한다: 창이 열리며 주소 기록을 쓰는 동안 약속을 붙잡고 있으면 CI 브라우저가 이 호출을 끊는다(#3383)
    await expect(page.locator(w.field)).toBeVisible();
    await page.locator(w.field).click(); await page.keyboard.press('Control+a'); await page.keyboard.type(ok ? '저장될 글' : '못 저장한 글');
    await page.locator(SAVE.update).click(); await expect(page.locator('#edWindow .ed-window-status')).toHaveText('저장 중…');
    await page.goBack(); await expect(page.locator(w.box)).toBeHidden(); await expect.poll(() => state.live().length).toBe(1);
    go(); if (ok) await expect.poll(() => state.live().length).toBe(0); else { await page.waitForTimeout(800); expect(state.live().map(r => r.body.label)).toEqual(['못 저장한 글']); }
    await lineCount(page, ok ? 0 : 1); await page.unroute('**/rest/v1/app_notes**', slow);
  }
});

test('④ 줄이 떠 있을 때 앱으로 돌아오면 목록을 한 번 다시 읽어 없어진 글의 줄을 치우고, 줄이 없으면 읽지 않는다', async ({page}) => {
  const state = {rows: new Map()}; await installDraftServer(page, state); state.seed(ID, 'note', bodies.note, {updated_at: '2026-10-05T00:00:00.000Z'});
  await start(page, SIZES[1][1], state); await lineCount(page, 1); const before = counted(state, 'list');
  await hide(page); await show(page); await expect.poll(() => counted(state, 'list')).toBe(before + 1); await lineCount(page, 1);
  state.rows.set(ID, {body: null}); await hide(page); await show(page); await lineCount(page, 0); expect(counted(state, 'list')).toBe(before + 2);
  await hide(page); await show(page); await page.waitForTimeout(500); expect(counted(state, 'list')).toBe(before + 2);
});
for (const writing of [true, false]) test(`④ 방금 고친 글은 12초쯤 뒤 한 번만 더 읽는다: ${writing ? '또 바뀌었으면(다른 기기에서 쓰는 중) 줄을 미루고, 멈춘 뒤 돌아오면 다시 보인다' : '그대로면 줄도 그대로'}`, async ({page}) => {
  test.setTimeout(90000);
  const state = {rows: new Map()}; await installDraftServer(page, state); state.seed(ID, 'note', bodies.note);
  await start(page, SIZES[1][1], state); await lineCount(page, 1); const before = counted(state, 'list');
  await page.waitForTimeout(6000); if (writing) state.edit(ID, {...bodies.note, label: '더 쓴 글'});
  await expect.poll(() => counted(state, 'list'), {timeout: 12000}).toBe(before + 1); await lineCount(page, writing ? 0 : 1);
  await page.waitForTimeout(14000); expect(counted(state, 'list')).toBe(before + 1); // 되풀이하지 않는다
  if (writing) { await hide(page); await show(page); await lineCount(page, 1); }
});

// ── ⑤ 저장이 도는 중에 닫힌 창(#5024 재검토에서 나온 두 가지, 2026-12-23) ──
const POSTS = {report: '**/rest/v1/app_meetings**', update: '**/rest/v1/app_notes**', note: '**/rest/v1/app_notes**', task: '**/functions/v1/google-tasks**', event: '**/functions/v1/google-calendar**', diary: '**/rest/v1/app_notes**'};
// 다음 만들기(POST) 한 번을 붙들어 둔다. go(true) = 저장됨, go(400) = 서버가 거절, go(500) = 됐는지 모름.
async function holdSave(page, kind) {
  let go, seen = 0; const wait = new Promise(r => { go = r; });
  await page.route(POSTS[kind], async route => {
    if (route.request().method() !== 'POST' || seen) return route.fallback();
    seen++; const answer = await wait;
    if (answer === true) return route.fallback();
    return route.fulfill({status: kind === 'task' && answer === 400 ? 403 : answer, contentType: 'application/json', body: JSON.stringify(kind === 'task' && answer === 400 ? {error: 'TASKS_SCOPE_REQUIRED'} : {message: 'synthetic', error: 'synthetic'})});
  });
  return {go, seen: () => seen};
}
async function saveHeld(page, w, text = TEXT) {
  await open(page, w);
  if (w.kind === 'report') await page.locator('#meetingTitle').evaluate(el => { el.value = '가상 회의'; });
  await write(page, w, text); const held = await holdSave(page, w.kind);
  await page.locator(SAVE[w.kind]).click(); await expect.poll(held.seen).toBe(1);
  return held;
}
const texts = state => JSON.stringify(state.live().map(r => r.body));
const notice = page => page.locator('#kptuNotice');
for (const kind of ['report', 'update', 'note', 'task', 'event']) for (const how of ['✕', '뒤로가기']) for (const ok of [true, false])
  test(`⑤ ${kind}: 저장 중에 ${how}로 닫고 저장이 ${ok ? '되면 남지 않고 줄도 안 뜬다' : '안 되면 글이 남아 줄이 뜨고 알린다'}`, async ({page}) => {
    const {state, errors} = await start(page, SIZES[1][1]), w = WINDOWS.find(x => x.kind === kind); await installRecords(page);
    const held = await saveHeld(page, w); // 아직 한 번도 맡기기 전에 [저장]
    if (how === '✕') await page.locator(w.close).first().click(); else await page.goBack();
    await expect(page.locator(w.box)).toBeHidden(); await expect.poll(() => state.live().length).toBe(1); expect(texts(state)).toContain(TEXT);
    await page.waitForTimeout(300); await lineCount(page, 0); // 저장이 도는 동안은 이어 쓰라고 하지 않는다(두 번 저장)
    held.go(ok ? true : 400);
    if (ok) {
      await expect.poll(() => state.live().length).toBe(0); await page.waitForTimeout(300); await lineCount(page, 0);
      await open(page, w); expect(await textOf(page.locator(w.field).first())).toBe(''); // 저장된 글을 같은 창이 다시 채우지 않는다
    } else {
      await lineCount(page, 1); expect(texts(state)).toContain(TEXT); expect(counted(state, 'drop')).toBe(0);
      if (kind === 'note') await expect(page.locator('#toast')).toContainText('저장하지 못했어요'); else await expect(notice(page)).toContainText('저장하지 못했어요');
      // 이어 써서 다시 저장하면 끝난다.
      await bar(page).getByRole('button', {name: '이어 쓰기'}).click(); await expect.poll(() => textOf(page.locator(w.field).first())).toBe(TEXT);
      await page.locator(SAVE[kind]).click(); await expect(page.locator(w.box)).toBeHidden({timeout: 15000}); await expect.poll(() => state.live().length).toBe(0); await lineCount(page, 0);
    }
    expect(errors).toEqual([]);
  });
test('⑤ 하루 기록: 저장 중에는 닫히지 않고, 저장이 안 되면 창과 맡긴 글이 그대로다', async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = diary; await installRecords(page);
  await open(page, w); await write(page, w); await hide(page); await expect.poll(() => state.live().length).toBe(1); await show(page);
  const held = await holdSave(page, 'diary'); await page.locator(SAVE.diary).click(); await expect.poll(held.seen).toBe(1);
  await page.goBack(); await page.waitForTimeout(300); await expect(page.locator(w.box)).toBeVisible(); expect(state.live()).toHaveLength(1);
  held.go(400); await expect(page.locator('[data-diary-editor-status]')).not.toHaveText(''); await expect.poll(() => textOf(page.locator(w.field).first())).toBe(TEXT); expect(state.live()).toHaveLength(1);
});
test('⑤ 저장됐는지 모르면(서버 오류) 글을 남기고 목록을 먼저 보라고 한다', async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = WINDOWS.find(x => x.kind === 'event'); await installRecords(page);
  const held = await saveHeld(page, w); await page.goBack(); await expect(page.locator(w.box)).toBeHidden(); held.go(500);
  await lineCount(page, 1); await expect(notice(page)).toContainText('저장됐는지 확인하지 못했어요'); expect(state.live()).toHaveLength(1);
});
for (const ok of [true, false]) test(`⑤ 저장 중에 닫은 잊지 말기를 바로 다시 열어 더 써도, 앞 저장이 ${ok ? '되면서' : '안 되면서'} 지금 쓰는 글을 지우지 않는다`, async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = WINDOWS.find(x => x.kind === 'update'); await installRecords(page);
  const held = await saveHeld(page, w, '앞 글'); await page.goBack(); await expect(page.locator(w.box)).toBeHidden(); await expect.poll(() => state.live().length).toBe(1);
  await open(page, w); await expect(page.locator(w.field)).toHaveText(''); await expect(page.locator('#edWindow .ed-window-status')).toContainText('저장하는 중'); // 저장 중인 글을 또 저장하지 않게 빈 창
  await write(page, w, '더 쓴 글'); await hide(page); await expect.poll(() => state.live().length).toBe(2); await show(page);
  held.go(ok ? true : 400);
  await expect.poll(() => state.live().map(r => r.body.label).sort()).toEqual(ok ? ['더 쓴 글'] : ['더 쓴 글', '앞 글']); await page.waitForTimeout(400);
  expect(state.live().map(r => r.body.label)).toContain('더 쓴 글'); await expect(page.locator(w.field)).toHaveText('더 쓴 글');
  await reopen(page); await lineCount(page, 1); await expect(bar(page)).toContainText(ok ? '쓰던 글이 있어요' : '더 쓴 글');
});
for (const kind of ['task', 'report']) test(`⑤ ${kind}: 앞 창의 저장은 새로 연 창의 것이 아니다 — 새 창을 닫지도, 새 창의 글을 지우지도 않는다`, async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = WINDOWS.find(x => x.kind === kind); await installRecords(page);
  const held = await saveHeld(page, w, '앞 글'); await page.locator(w.close).first().click(); await expect(page.locator(w.box)).toBeHidden(); await expect.poll(() => state.live().length).toBe(1);
  // 사업 보고 [+]는 저장 중에 눌리지 않지만, 일정·조직·사업영역 화면의 [보고 쓰기]는 이 길로 새 창을 연다.
  if (kind === 'report') await page.evaluate(() => { void window.KPTUReportEntry.open({kind: 'meeting'}); }); else await open(page, w);
  await expect(page.locator(w.box)).toBeVisible(); await expect(page.locator(w.field).first()).toBeVisible();
  await write(page, w, '새 창 글'); await hide(page); await expect.poll(() => state.live().length).toBe(2); await show(page);
  held.go(true); await expect.poll(() => texts(state).includes('앞 글')).toBe(false); await page.waitForTimeout(600);
  await expect(page.locator(w.box)).toBeVisible(); expect(await textOf(page.locator(w.field).first())).toBe('새 창 글'); expect(texts(state)).toContain('새 창 글'); expect(state.live()).toHaveLength(1);
  await page.goBack(); if (kind === 'report') { await page.locator('.kptu-ask').getByRole('button', {name: '닫기'}).click(); await expect(page.locator(w.box)).toBeHidden(); await expect.poll(() => state.live().length).toBe(0); }
  else { await expect(page.locator(w.box)).toBeHidden(); await lineCount(page, 1); expect(texts(state)).toContain('새 창 글'); }
});

// ── ⑥ 저장 중에 닫힌 창의 나머지 일(#5032 검토에서 나온 것, 2026-12-24) ──
const AREA = '00000000-0000-4000-8000-0000000000a1', PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const byKind = kind => WINDOWS.find(x => x.kind === kind);
// 일정·할 일 창: 잊지 말기에서 보낸 창(onCreated)으로 열고, 일정은 사업영역과 파일도 고른다. 서버가 받은 것을 seen에 적는다.
async function sentWindow(page, kind, {link = true} = {}) {
  const seen = {attached: [], linked: [], reads: 0}; seen.link = link;
  const json = (route, body, status = 200) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  await page.route('**/rest/v1/app_project_milestones**', route => {
    if (route.request().method() !== 'POST') return json(route, []);
    if (!seen.link) return json(route, {message: 'synthetic'}, 500);
    const row = route.request().postDataJSON(); seen.linked.push([row.project_id, row.google_event_id, row.title]); return json(route, [row], 201);
  });
  const calendar = action => url => url.pathname === '/functions/v1/google-calendar' && url.searchParams.get('action') === action;
  await page.route(calendar('attach-file'), route => { seen.attached.push(/name="event_id"\r\n\r\n([^\r]*)/.exec(route.request().postDataBuffer().toString('latin1'))?.[1]); return json(route, {ok: true, files: []}); });
  await page.route(calendar('events'), route => { seen.reads++; return json(route, {events: [{id: 'old', calendarId: 'c', source: 'google', title: '있던 일정', start: '2026-10-20', end: '2026-10-21', allDay: true, files: []}]}); }); // files 칸이 있으면 새 서버: 고르기 칸을 둔다
  await page.evaluate(async () => { await window.KPTUDeferredFeatures?.loadView?.('calendar'); await window.__KPTU_CALENDAR_PLUS_READY__; });
  await page.evaluate(kind => { window.__sent = []; void window.KPTUEventCreate.open({title: '보낸 줄', onCreated: id => window.__sent.push(id)}); }, kind);
  await expect(page.locator('#eventModal')).toBeVisible(); await expect(page.locator('#eventGoogleCalendar')).not.toHaveAttribute('aria-busy', 'true'); await expect(page.locator('#eventGoogleCalendar')).not.toHaveValue('');
  if (kind === 'task') await page.locator('[data-event-mode="task"]').click();
  else {
    await expect.poll(() => page.evaluate(() => (window.__KPTU_GOOGLE_EVENTS__ || []).some(e => Array.isArray(e.files)))).toBe(true);
    await expect.poll(() => page.evaluate(() => typeof window.__KPTU_RESET_EVENT_PICKS__)).toBe('function'); // 고르기 부품은 달력 뒤에 실린다
    await page.evaluate(id => { window.__KPTU_RESET_EVENT_PICKS__([], [id]); }, AREA); await expect.poll(() => page.evaluate(() => window.__KPTU_SELECTED_EVENT_AREAS__())).toEqual([AREA]);
    await page.locator('#eventTaskFiles [data-gt-pick-input]').setInputFiles({name: '가상 그림.png', mimeType: 'image/png', buffer: PNG}); await expect(page.locator('#eventTaskFiles .gt-pick-list li')).toHaveCount(1);
  }
  await page.locator('#eventTitle').fill('보낸 줄');
  return seen;
}
const sent = page => page.evaluate(() => window.__sent);
for (const reopened of [false, true]) test(`⑥ 일정: 저장 중에 닫아도 첨부·사업영역·보낸 줄·목록·알림까지 끝낸다${reopened ? '(새 창을 열어도 그 창에 붙지 않음)' : ''}`, async ({page}) => {
  const {state, errors} = await start(page, SIZES[0][1]); await installRecords(page);
  const seen = await sentWindow(page, 'event'), held = await holdSave(page, 'event');
  await page.locator('#saveEventBtn').click(); await expect.poll(held.seen).toBe(1);
  await page.locator(byKind('event').close).first().click(); await expect(page.locator('#eventModal')).toBeHidden();
  if (reopened) {
    await page.evaluate(() => { void window.KPTUEventCreate.open({title: '새 창 일정', onCreated: () => window.__sent.push('새 창')}); });
    await expect(page.locator('#eventModal')).toBeVisible(); await expect(page.locator('#eventGoogleCalendar')).not.toHaveValue('');
    await page.locator('#eventTaskFiles [data-gt-pick-input]').setInputFiles({name: '새 창 그림.png', mimeType: 'image/png', buffer: PNG}); await expect(page.locator('#eventTaskFiles .gt-pick-list li')).toHaveCount(1);
  }
  const before = seen.reads; held.go(true);
  await expect.poll(() => seen.linked).toEqual([[AREA, 'ev1', '보낸 줄']]); await expect.poll(() => seen.attached).toEqual(['ev1']); expect(await sent(page)).toEqual(['ev1']);
  await expect.poll(() => seen.reads).toBeGreaterThan(before); await expect(page.locator('#toast')).toContainText('등록했습니다');
  await expect.poll(() => texts(state).includes('보낸 줄')).toBe(false);
  if (reopened) { await expect(page.locator('#eventModal')).toBeVisible(); await expect(page.locator('#eventTitle')).toHaveValue('새 창 일정'); await expect(page.locator('#eventTaskFiles .gt-pick-list li')).toHaveText(/새 창 그림/); await expect(page.locator('#saveEventBtn')).toBeEnabled(); }
  expect(errors).toEqual([]);
});
test('⑥ 일정: 닫힌 뒤 사업영역 연결이 안 되면 알리고 [다시 시도]로 잇는다(일정은 다시 만들지 않음)', async ({page}) => {
  await start(page, SIZES[0][1]); await installRecords(page);
  const seen = await sentWindow(page, 'event', {link: false}), held = await holdSave(page, 'event');
  await page.locator('#saveEventBtn').click(); await expect.poll(held.seen).toBe(1); await page.locator(byKind('event').close).first().click(); held.go(true);
  await expect(notice(page)).toContainText('연결은 하지 못했어요'); expect(await sent(page)).toEqual(['ev1']);
  seen.link = true; await notice(page).getByRole('button', {name: '다시 시도'}).click();
  await expect.poll(() => seen.linked).toEqual([[AREA, 'ev1', '보낸 줄']]); expect(held.seen()).toBe(1); expect(await sent(page)).toEqual(['ev1']);
});
test('⑥ 일정: 닫힌 뒤 다른 사람으로 바뀌면 나머지 일을 하지 않는다', async ({page}) => {
  await start(page, SIZES[0][1]); await installRecords(page);
  const seen = await sentWindow(page, 'event'), held = await holdSave(page, 'event');
  await page.locator('#saveEventBtn').click(); await expect.poll(held.seen).toBe(1); await page.locator(byKind('event').close).first().click();
  await page.evaluate(() => { const s = window.KPTURuntime.session, was = s.epoch; try { s.epoch = () => was() + 1; } catch { /* 얼린 객체면 아래에서 드러난다 */ } });
  expect(await page.evaluate(() => window.KPTURuntime.session.epoch())).toBeGreaterThan(0);
  held.go(true); await page.waitForTimeout(900);
  expect(seen.linked).toEqual([]); expect(seen.attached).toEqual([]); expect(await sent(page)).toEqual([]);
});
test('⑥ 할 일: 저장 중에 닫아도 보낸 줄을 빼고 추가했다고 알리며, 다음 할 일이 막히지 않는다', async ({page}) => {
  await start(page, SIZES[1][1]); await installRecords(page);
  await sentWindow(page, 'task'); const held = await holdSave(page, 'task');
  await page.locator('#saveEventBtn').click(); await expect.poll(held.seen).toBe(1); await page.goBack(); await expect(page.locator('#eventModal')).toBeHidden(); held.go(true);
  await expect.poll(() => sent(page)).toEqual(['new']); await expect(page.locator('#toast')).toContainText('할 일을 추가했습니다');
  await open(page, byKind('task')); await write(page, byKind('task'), '다음 할 일'); await page.locator('#saveEventBtn').click(); await expect(page.locator('#eventModal')).toBeHidden();
});
test('⑥ 할 일: 이미 만든 할 일을 고쳐 저장하는 중에 닫고 새 창을 열어도, 앞 저장을 새 할 일로 세지 않는다', async ({page}) => {
  await start(page, SIZES[0][1]); await installRecords(page); await sentWindow(page, 'task');
  let go; const wait = new Promise(r => { go = r; }), actions = [];
  await page.route(POSTS.task, async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    const {action} = route.request().postDataJSON(); actions.push(action);
    if (action === 'create') { await page.locator('#eventTitle').evaluate(el => { el.value = '보낸 줄 더 씀'; }); return route.fallback(); } // 저장하는 동안 더 써서 창이 남는다
    await wait; return route.fallback();
  });
  await page.locator('#saveEventBtn').click(); await expect(page.locator('#eventStatus')).toContainText('이후 수정한 내용'); expect(await sent(page)).toEqual(['new']);
  await page.locator('#saveEventBtn').click(); await expect.poll(() => actions).toEqual(['create', 'update']);
  await page.locator(byKind('task').close).first().click(); await expect(page.locator('#eventModal')).toBeHidden();
  await page.evaluate(() => { void window.KPTUEventCreate.open({title: '새 창 일정'}); }); await expect(page.locator('#eventModal')).toBeVisible();
  go(); await expect(page.locator('#toast')).toContainText('할 일을 저장했습니다'); expect(await sent(page)).toEqual(['new']); await expect(page.locator('#eventTitle')).toHaveValue('새 창 일정');
});
const windowStatus = page => page.locator('#edWindow .ed-window-status');
for (const [answer, said, noticed] of [[true, '', ''], [400, '앞서 쓴 글을 저장하지 못했어요', '저장하지 못했어요'], [500, '앞서 쓴 글이 저장됐는지 확인하지 못했어요', '저장됐는지 확인하지 못했어요']])
  test(`⑥ 잊지 말기: 다시 연 창의 '저장하는 중' 줄은 앞 저장이 끝나면 ${answer === true ? '지운다' : answer === 400 ? '못 했다고 바꾼다' : '모른다고 바꾼다(서버 오류)'}`, async ({page}) => {
    const {state} = await start(page, SIZES[1][1]), w = byKind('update'); await installRecords(page);
    const held = await saveHeld(page, w, '앞 글'); await page.goBack(); await expect(page.locator(w.box)).toBeHidden(); await expect.poll(() => state.live().length).toBe(1);
    await open(page, w); await expect(windowStatus(page)).toContainText('저장하는 중');
    held.go(answer); if (said) { await expect(windowStatus(page)).toContainText(said); await expect(notice(page)).toContainText(noticed); } else await expect(windowStatus(page)).toHaveText('');
    await expect(page.locator(w.field)).toHaveText('');
  });
test('⑥ 잊지 말기: 끊겨서 됐는지 모르면 목록을 먼저 보라고 한다', async ({page}) => {
  const {state} = await start(page, SIZES[1][1]), w = byKind('update'); await installRecords(page);
  let cut; const wait = new Promise(r => { cut = r; }); let seen = 0;
  await open(page, w); await write(page, w); await page.route(POSTS.update, async route => { if (route.request().method() !== 'POST') return route.fallback(); seen++; await wait; return route.abort('connectionreset'); });
  await page.locator(SAVE.update).click(); await expect.poll(() => seen).toBe(1); await page.goBack(); await expect(page.locator(w.box)).toBeHidden(); cut();
  await lineCount(page, 1); await expect(notice(page)).toContainText('저장됐는지 확인하지 못했어요. 목록을 먼저 봐 주세요'); expect(state.live()).toHaveLength(1);
});
test('⑥ 사업 보고: 앞 저장이 도는 동안 연 새 창은 잠기지 않고, ✕는 묻고, 뒤에 숨기면 맡겨지고, 바로 저장할 수 있다', async ({page}) => {
  const {state} = await start(page, SIZES[0][1]), w = byKind('report'); await installRecords(page);
  const held = await saveHeld(page, w, '앞 글'); await page.locator(w.close).first().click(); await expect(page.locator(w.box)).toBeHidden(); await expect.poll(() => state.live().length).toBe(1);
  await page.evaluate(() => { void window.KPTUReportEntry.open({kind: 'meeting'}); }); await expect(page.locator(w.box)).toBeVisible(); await expect(page.locator(w.field).first()).toBeVisible();
  const save = page.locator(SAVE.report); await expect(save).toBeEnabled(); await expect(save).not.toHaveText('저장 중…'); await expect(page.locator('#meetingStatus')).toHaveText('');
  await write(page, w, '새 창 글'); await page.locator(w.close).first().click();
  const ask = page.locator('.kptu-ask'); await expect(ask).toContainText('저장하지 않고 닫을까요'); await ask.getByRole('button', {name: '계속 쓰기'}).click(); await expect(page.locator(w.box)).toBeVisible();
  await hide(page); await expect.poll(() => texts(state)).toContain('새 창 글'); await show(page);
  // 앞 저장이 도는 중에 새 창도 저장한다: 앞 저장의 끝이 새 창의 잠금을 풀지 않는다.
  let end; const wait = new Promise(r => { end = r; }); let posts = 0;
  await page.route(POSTS.report, async route => { if (route.request().method() !== 'POST') return route.fallback(); posts++; await wait; return route.fallback(); });
  await page.locator('#meetingTitle').evaluate(el => { el.value = '가상 회의 둘'; }); await save.click(); await expect.poll(() => posts).toBe(1); await expect(save).toBeDisabled();
  held.go(true); await expect.poll(() => texts(state).includes('앞 글')).toBe(false); await page.waitForTimeout(400);
  await expect(page.locator(w.box)).toBeVisible(); await expect(save).toBeDisabled(); await expect(save).toHaveText('저장 중…');
  end(); await expect(page.locator(w.box)).toBeHidden(); await expect.poll(() => state.live().length).toBe(0);
});

// PR #5040 검증 판정 '남은 문제' 1·2·3번.
for (const kind of ['event', 'task']) for (const answer of [true, 400, 500])
  test(`⑦ ${kind}: 새 창에 뜬 '저장 중입니다' 글은 앞 저장이 ${answer === true ? '되면 지워진다' : answer === 400 ? '거절되면 지워진다' : '됐는지 모르면 확인하라는 줄로 바뀐다'}`, async ({page}) => {
    await start(page, SIZES[0][1]); await installRecords(page); const w = byKind(kind), status = page.locator('#eventStatus');
    const held = await saveHeld(page, w, '앞 글'); await page.locator(w.close).first().click(); await expect(page.locator(w.box)).toBeHidden();
    await open(page, w); await write(page, w, '새 창 글');
    await page.locator('#saveEventBtn').click(); await expect(status).toContainText('저장 중입니다');
    held.go(answer);
    if (answer === 500) { await expect(status).toContainText('저장 결과를 확인해 주세요'); await expect(status.getByRole('button', {name: '목록에서 저장 결과 확인'})).toBeVisible(); } else await expect(status).toHaveText('');
    await expect(page.locator(w.box)).toBeVisible(); expect(held.seen()).toBe(1); await expect(page.locator('#saveEventBtn')).toBeEnabled();
  });
test('⑦ 상관없는 새 노트 창의 상태 줄에는 앞 일정의 저장 실패를 적지 않는다(알림으로만)', async ({page}) => {
  await start(page, SIZES[0][1]); await installRecords(page);
  const held = await saveHeld(page, byKind('event'), '앞 글'); await page.locator(byKind('event').close).first().click(); await expect(page.locator('#eventModal')).toBeHidden();
  await open(page, byKind('note')); await write(page, byKind('note'), '새 노트 글'); await expect(windowStatus(page)).toHaveText('');
  held.go(400); await expect(notice(page)).toContainText('저장하지 못했어요'); await page.waitForTimeout(200);
  await expect(windowStatus(page)).toHaveText('');
});
for (const [kind, name] of [['event', '일정'], ['task', '할 일']])
  test(`⑦ ${kind}: 미리 채운 글 그대로 저장하다 닫아도(맡긴 글 없음) 알림 앞에 이름이 붙는다`, async ({page}) => {
    await start(page, SIZES[0][1]); await installRecords(page); await sentWindow(page, kind); const held = await holdSave(page, kind);
    await page.locator('#saveEventBtn').click(); await expect.poll(held.seen).toBe(1); await page.locator(byKind(kind).close).first().click(); await expect(page.locator('#eventModal')).toBeHidden(); held.go(500);
    await expect(notice(page)).toContainText(`${name} — 저장됐는지 확인하지 못했어요`);
  });
