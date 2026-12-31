import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {inflateRawSync} from 'node:zlib';
import {openHome} from './helpers/home-entry.mjs';
import {asUser} from './helpers/session-login.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
import {readZip} from '../../app/weekly-hwpx/zip.mjs';

// 이슈 5561번: 전체 기능이 없는 작업공간에 들어오면 '기록 받기' 안내 — 홈은 맨 위 칸, 다른 화면은 맨 위 한 줄. 운영자·모름은 없음.
// [나중에] 이레, 끝까지 받은 뒤, 새로고침, 그리고 내 기록 백업 장의 [파일로 받기]. 서버는 모두 흉내 내고 값은 지어낸 것이다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', TODAY = '2026-10-06'; // openHome의 시계
const card = page => page.locator('#homeView #backupAsk'), line = page => page.locator('#noticeBar [data-notice="backup-ask"]');
const shot = (page, name) => process.env.SHOT_DIR ? page.screenshot({path: `${process.env.SHOT_DIR}/${name}.png`}) : null;
const ready = page => expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);

async function open(page, {width = 1280, features = [], prefs = null, query = ''} = {}) {
  await page.setViewportSize({width, height: width < 760 ? 844 : 900});
  const server = await installViewPrefsServer(page, prefs);
  if (features && !features.length) asUser(page);
  await openHome(page, features === undefined ? {} : {features, query});
  return server;
}

for (const width of [412, 690, 1280]) test(`전체 기능 없음 ${width}: 홈 맨 위에 안내 칸 하나, 화면이 옆으로 넘치지 않는다`, async ({page}) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page, {width});
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('p')).toContainText('쓴 기록은 그대로 있고 나만 볼 수 있어요');
  await expect(card(page).getByRole('button')).toHaveText(['지금 받기', '나중에']);
  await expect(line(page)).toHaveCount(0);
  const box = await page.evaluate(() => { const a = document.querySelector('#backupAsk').getBoundingClientRect(), j = document.querySelector('#journalRoot').getBoundingClientRect(); return {above: a.bottom <= j.top + 1, left: a.left, right: a.right, wide: document.documentElement.scrollWidth > innerWidth, w: innerWidth}; });
  expect(box.above).toBe(true); expect(box.wide).toBe(false); expect(box.left).toBeGreaterThanOrEqual(0); expect(box.right).toBeLessThanOrEqual(box.w);
  await shot(page, `ask-home-${width}`);
  expect(errors).toEqual([]);
});

test('첫 그림부터 있다: 홈이 보이기 시작할 때 안내 칸이 이미 들어 있다(뒤에 밀려 내려오지 않음)', async ({page}) => {
  await page.addInitScript(() => { new MutationObserver(() => { const app = document.querySelector('#appView.kptu-shell-ready'); if (app && window.__askAtStart === undefined) window.__askAtStart = !!document.querySelector('#backupAsk'); }).observe(document, {subtree: true, childList: true, attributes: true, attributeFilter: ['class']}); });
  await open(page);
  expect(await page.evaluate(() => window.__askAtStart)).toBe(true);
});

test('전체 기능 있음(운영자)·기능 목록을 못 읽음: 안내도, 그 파일 받기도 없다', async ({page}) => {
  const got = []; page.on('request', r => { if (/backup-ask\.(js|css)|record-file(-model|-panel)?\./.test(r.url())) got.push(r.url()); });
  await open(page, {features: ['calls', 'full_app', 'life', 'files']});
  await expect(card(page)).toHaveCount(0); await expect(line(page)).toHaveCount(0);
  await page.route(SB + '/rest/v1/rpc/app_my_features*', route => route.fulfill({status: 500, json: {}}));
  await page.reload(); await ready(page);
  await expect(card(page)).toHaveCount(0); await expect(line(page)).toHaveCount(0);
  expect(got).toEqual([]);
});

test('[나중에]: 바로 사라지고 새로고침해도 없다가, 이레가 지나면 다시', async ({page}) => {
  const server = await open(page);
  await card(page).getByRole('button', {name: '나중에'}).click();
  await expect(card(page)).toHaveCount(0);
  await expect.poll(() => server.value?.record_backup?.later).toBe(TODAY);
  await page.reload(); await ready(page); await expect(card(page)).toHaveCount(0);
  server.value = {...server.value, record_backup: {auto: false, intro: false, later: '2026-09-29'}};
  await page.reload(); await ready(page); await expect(card(page)).toBeVisible();
  server.value = {...server.value, record_backup: {auto: false, intro: false, later: '2026-09-30'}};
  await page.reload(); await ready(page); await expect(card(page)).toHaveCount(0);
});

for (const width of [412, 1280]) test(`홈이 아닌 화면으로 들어와도 맨 위 한 줄, 홈으로 가면 칸 하나 ${width}`, async ({page}) => {
  await open(page, {width});
  await page.goto(page.url().split('?')[0] + '?view=calendar'); await ready(page);
  await expect(line(page)).toBeVisible(); await expect(card(page)).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await shot(page, `ask-line-${width}`);
  await page.evaluate(() => window.KPTURouter.go('home'));
  await expect(card(page)).toBeVisible(); await expect(line(page)).toHaveCount(0);
  await page.evaluate(() => window.KPTURouter.go('calendar'));
  await line(page).getByRole('button', {name: '지금 받기'}).click();
  await expect(page.locator('#psBackupPanel [data-rf-run]')).toBeVisible();
  await expect(line(page)).toHaveCount(0);
});

// ---- [파일로 받기] -------------------------------------------------------------------------------------------
const TABLES = [{name: 'app_notes', label: '노트'}, {name: 'app_memos', label: '메모'}].map(t => ({...t, path: `${t.name}?select=*&workspace_id=eq.w&order=id.asc`}));
async function records(page, rows, {fail = () => false} = {}) {
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/record-backup', route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204});
    const action = new URL(route.request().url()).searchParams.get('action');
    return route.fulfill({json: action === 'tables' ? {ok: true, date: TODAY, kinds: [{key: 'notes', label: '노트', tables: TABLES}]} : {ok: true, connected: false, last_at: null, folder_error: null, keep_weeks: 4, kinds: [{key: 'notes', label: '노트', note: null, count: 2, default: true}]}});
  });
  for (const {name} of TABLES) await page.route(u => u.origin === SB && u.pathname === '/rest/v1/' + name && u.searchParams.has('limit') && u.searchParams.has('offset') && u.searchParams.get('select') === '*', route => {
    const q = new URL(route.request().url()).searchParams, at = Number(q.get('offset')), size = Number(q.get('limit'));
    return fail(name, at) ? route.fulfill({status: 403, json: {}}) : route.fulfill({json: (rows[name] || []).slice(at, at + size)});
  });
}
const goBackup = async page => { await page.evaluate(() => window.KPTURouter.go('profile', {sub: 'backup'})); await expect(page.locator('[data-rf-run]')).toBeVisible(); };
const inside = async download => { const list = readZip(new Uint8Array(readFileSync(await download.path())), {inflateRaw: inflateRawSync}); return Object.fromEntries(list.map(f => [f.name, new TextDecoder().decode(f.data)])); };

for (const width of [412, 690, 1280]) test(`파일로 받기 ${width}: 첫 단추, 많은 기록을 끝까지, 받은 날만 남고 안내는 사라진다`, async ({page}) => {
  const server = await open(page, {width});
  const notes = Array.from({length: 1203}, (_, i) => ({id: 'n' + i, title: '가상 노트 ' + i, raw_text: '글 ' + i}));
  notes[0].doc = {v: 'ed1', doc: {type: 'doc', content: [{type: 'heading', attrs: {level: 2}, content: [{type: 'text', text: '가상 소제목'}]}, {type: 'paragraph', content: [{type: 'text', text: '굵은 글', marks: [{type: 'strong'}]}]}, {type: 'image', attrs: {src: 'drive:abcdefghijkl', alt: '가상 사진'}}]}};
  await records(page, {app_notes: notes, app_memos: [{id: 'm1', target_id: 'n0', body: '가상 메모'}]});
  await card(page).getByRole('button', {name: '지금 받기'}).click();
  const first = page.locator('#psBackupPanel button').first(); await expect(first).toHaveText(/파일로 받기/);
  await expect(page.locator('#psBackupPanel [data-rb-connect]')).toBeVisible();
  await shot(page, `file-before-${width}`);
  const got = page.waitForEvent('download'); await first.click(); const download = await got;
  expect(download.suggestedFilename()).toMatch(new RegExp(` 기록 ${TODAY}\\.zip$`));
  const files = await inside(download);
  expect(Object.keys(files).filter(n => n.startsWith('노트/'))).toHaveLength(1203);
  expect(files['노트/가상 노트 0.html']).toMatch(/>가상 소제목<\/h\d>[\s\S]*<strong>굵은 글<\/strong>[\s\S]*file\/d\/abcdefghijkl\/view[\s\S]*가상 메모/);
  expect(JSON.parse(files['원본 자료/노트 - 노트.json'])).toHaveLength(1203);
  await expect(page.locator('.rf-done')).toContainText('기록 1,204건을 모두 받았어요');
  await expect(page.locator('.rf-desc')).toHaveText('마지막으로 받은 날 2026. 10. 6.');
  await expect.poll(() => server.value?.record_backup?.got).toBe(TODAY);
  await shot(page, `file-after-${width}`);
  await page.evaluate(() => window.KPTURouter.go('home')); await expect(card(page)).toHaveCount(0);
  await page.reload(); await ready(page); await expect(card(page)).toHaveCount(0);
});

test('중간 실패: 받은 데까지 파일로 주되 빠진 것을 보이고, 받은 날을 적지 않아 안내가 남는다', async ({page}) => {
  const server = await open(page);
  await records(page, {app_notes: [{id: 'n0', title: '가상'}]}, {fail: name => name === 'app_memos'});
  await goBackup(page);
  const got = page.waitForEvent('download'); await page.locator('[data-rf-run]').click(); const download = await got;
  expect(download.suggestedFilename()).toContain('(일부)');
  expect((await inside(download))['먼저 읽어 주세요.html']).toContain('노트 › 메모');
  await expect(page.locator('.rf-error')).toContainText('노트 › 메모'); await expect(page.locator('.rf-done')).toHaveCount(0);
  await shot(page, 'file-partial-1280');
  expect(server.value?.record_backup?.got).toBeUndefined();
  await page.evaluate(() => window.KPTURouter.go('home')); await expect(card(page)).toBeVisible();
});

test('빈 작업공간: 파일 없이 받을 것이 없다고 알린다', async ({page}) => {
  await open(page); await records(page, {});
  let downloads = 0; page.on('download', () => downloads++);
  await goBackup(page); await page.locator('[data-rf-run]').click();
  await expect(page.locator('.rf-done')).toHaveText('아직 쓴 기록이 없어 받을 것이 없어요.');
  expect(downloads).toBe(0);
});

test('운영자 백업 화면은 그대로: [파일로 받기] 칸이 없다', async ({page}) => {
  await open(page, {features: ['calls', 'full_app', 'life', 'files']}); await records(page, {});
  await page.evaluate(() => window.KPTURouter.go('profile', {sub: 'backup'}));
  await expect(page.locator('#psBackupPanel [data-rb-auto]')).toBeVisible();
  await expect(page.locator('[data-rf-run]')).toHaveCount(0);
  expect(await page.evaluate(() => document.querySelector('#psBackupPanel').firstElementChild.className)).toBe('sl-group');
});
