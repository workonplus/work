import { test, expect } from '@playwright/test';
import { installSpeedServer } from './speed-server.mjs';
import { budgetTables } from './speed-real-data.mjs';
import { signInWithSession } from './session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './speed-measure.mjs';
import { appOrigin } from './test-origin.mjs';
// 노트 목록 한 벌 화면 시험(list-notes·list-notes-late·list-notes-pick)이 함께 쓰는 여는 법. 파일을 나눈 까닭: 되풀이 20번이 제한 시간 안에 끝나게.
// 나가는 데이터 05(요청 #4954): 노트 화면·노트 고르기 창이 노트 목록 한 벌을 함께 쓰고, 다시 읽을 때는 바뀐 줄만 받는다(app/basket-data.js readNoteList·list-sync.mjs).
// 다른 기기의 바뀜은 가짜 서버의 줄을 직접 고쳐 흉내 낸다. 보는 것: 요청, 보이는 줄, 펼친 것·내린 자리·찾는 말·초점, 기다림 없음, 연 노트의 글.
const QUICK = {calendarEvents: 20, calendarStatus: 20, tasks: 20, edge: 20, rest: 20, auth: 10, photoUrls: 20, photoSync: 20, photoLibrary: 20, photoMonths: 20, cloudList: 20};
export const id = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const F = id('f', 0);
const later = n => new Date(Date.now() + n * 60000).toISOString();
function tablesOf(ws, user) {
  const all = budgetTables(ws, user), folders = all.app_note_folders.slice(0, 3).map(f => ({...f, note_sort: null, props_def: null, table_view: null}));
  return {...all, app_note_folders: folders, app_record_links: [], app_documents: [], app_library_folder_items: [],
    app_notes: all.app_notes.filter(n => n.kind === 'note').slice(0, 60).map((n, i) => ({...n, attachments: [], props: {}, raw_text: `첫 줄 ${i + 1}\n가운데 줄\n마지막 줄 ${i + 1}`, metadata: {folder_id: folders[i < 45 ? 0 : 1].id, folder: folders[i < 45 ? 0 : 1].name}}))};
}
export async function start(page, width) {
  test.setTimeout(120000);
  await page.setViewportSize({width, height: 800});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const server = await installSpeedServer(page, {real: true, delays: QUICK, realFor: tablesOf, marks: true});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  const log = [], record = (url, body) => { log.push(decodeURIComponent(url.pathname + url.search) + (body?.p_lists ? ' ' + body.p_lists : '')); };
  server.gate = (url, body) => { record(url, body); return null; };
  const settled = () => { const from = Date.now(); return expect.poll(() => server.pending === 0 && Date.now() - Math.max(from, server.last) > 700, {timeout: 30000}).toBe(true); };
  const go = async view => { await openScreen(page, view); expect(await screenShown(page, view, {timeout: 30000}), view).not.toBeNull(); };
  // 노트 판 답만 붙잡는다. 돌려준 함수를 부르면 풀린다.
  const hold = () => { let open; const held = new Promise(r => { open = r; }); server.gate = (url, body) => { record(url, body); return /app_list_stamp/.test(url.pathname) && body.p_lists.includes('notes') ? held : null; }; return () => { open(); server.gate = (url, body) => { record(url, body); return null; }; }; };
  const whole = () => log.filter(p => p.startsWith('/rest/v1/app_notes?') && /kind=eq\.note/.test(p) && /limit=1000&offset=/.test(p) && !/id=(in|gte|lt)\./.test(p)).length;
  const row = n => server.tables.app_notes.find(x => x.id === id('b', n));
  // 방금 물은 판(2초)을 믿지 않게: 기다리는 대신 이 탭의 상관없는 저장(보기 설정)을 알린다. 노트 저장이 아니라서 화면을 기다리게 하지는 않는다.
  const stale = () => page.evaluate(() => { window.dispatchEvent(new CustomEvent('kptu:api-saved', {detail: {path: '/rest/v1/app_view_prefs', method: 'PATCH', fields: [], action: ''}})); });
  return {server, log, errors, settled, go, hold, whole, row, stale};
}
export const line = (page, n) => page.locator(`#basketView [data-note-rows] [data-nx-note="${id('b', n)}"]:visible, #basketView [data-nx-tree] [data-nx-note="${id('b', n)}"]:visible`).first();
export const lines = page => page.locator('#basketView [data-note-rows] [data-nx-note]').evaluateAll(els => els.filter(e => e.getClientRects().length).map(e => e.dataset.nxNote));
export const enter = async page => { await page.locator(`#basketView [data-nx-folder="${F}"]:visible .ft-main`).first().click(); await expect(line(page, 2)).toBeVisible(); };
// 다른 기기: 이름 고침(고친 시각 그대로) · 휴지통 · 같은 길이로 글 고침 · 새 노트(맨 위)
export function otherDevice(t) {
  t.row(2).title = '다른 기기에서 고친 이름'; Object.assign(t.row(3), {raw_text: t.row(3).raw_text.replace('가운데', '바뀐말'), updated_at: later(1)});
  const rows = t.server.tables.app_notes; rows.splice(rows.indexOf(t.row(4)), 1);
  rows.push({...t.row(2), id: id('b', 900), title: '새로 온 노트', updated_at: later(2)});
  rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id.localeCompare(a.id));
}

// 노트 화면을 열기 전에 다른 창이 목록을 받아 둔 상태.
export async function readAhead(page, t) {
  await page.evaluate(() => { void import('/app/basket-data.js').then(m => m.readNoteList(window.KPTURuntime)).then(() => { window.__read = true; }); });
  await expect.poll(() => page.evaluate(() => window.__read)).toBe(true); await t.stale();
}
