import { test, expect } from '@playwright/test';
import { installSpeedServer } from './speed-server.mjs';
import { budgetTables } from './speed-real-data.mjs';
import { signInWithSession } from './session-login.mjs';
import { homeTodayShown, openScreen, screenShown } from './speed-measure.mjs';
import { appOrigin } from './test-origin.mjs';
// 목록 한 벌 화면 시험(list-docs-meetings·list-meetings-back)이 함께 쓰는 여는 법. 다른 기기의 바뀜은 가짜 서버의 줄을 직접 고쳐 흉내 낸다.
const QUICK = {calendarEvents: 20, calendarStatus: 20, tasks: 20, edge: 20, rest: 20, auth: 10, photoUrls: 20, photoSync: 20, photoLibrary: 20, photoMonths: 20, cloudList: 20};
export const id = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function tablesOf(ws, user) {
  const all = budgetTables(ws, user), today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), base = Date.parse(today + 'T09:00:00+09:00');
  return {...all, app_notes: all.app_notes.slice(0, 5), app_documents: all.app_documents.slice(0, 60).map(d => ({...d, category: '기타'})), app_library_folders: all.app_library_folders.slice(0, 3),
    app_library_folder_items: all.app_documents.slice(0, 60).map((d, i) => ({document_id: d.id, workspace_id: ws, folder_id: all.app_library_folders[0].id, sort_order: null})), app_note_folders: all.app_note_folders.slice(0, 3), app_record_links: [],
    app_meetings: all.app_meetings.slice(0, 40).map((m, i) => ({...m, title: `가상 보고 ${i + 1}`, series_name: `가상 보고 ${i + 1}`, meeting_at: new Date(base + (40 - i) * 60000).toISOString()}))};
}
export async function open(page, width) {
  test.setTimeout(120000);
  await page.setViewportSize({width, height: 900});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const server = await installSpeedServer(page, {real: true, delays: QUICK, realFor: tablesOf, marks: true});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  const log = []; server.gate = url => { log.push(decodeURIComponent(url.pathname + url.search)); };
  // 부른 때부터 700ms 동안 새 요청이 없어야 한다(화면은 보였는데 방금 보낸 요청이 아직 서버에 안 닿은 순간을 '끝났다'로 보지 않게).
  const settled = () => { const from = Date.now(); return expect.poll(() => server.pending === 0 && Date.now() - Math.max(from, server.last) > 700, {timeout: 30000}).toBe(true); };
  const go = async view => { await openScreen(page, view); expect(await screenShown(page, view, {timeout: 30000}), view).not.toBeNull(); };
  // 목록 전부 읽기(id로 좁히지 않은 첫 쪽)만 센다.
  // 전체 목록 읽기만 센다 — 미리 여는 조직 하나의 자료 줄(organization_id=eq, CC151-I)은 작은 읽기라 뺀다.
  const whole = table => log.filter(p => p.startsWith(`/rest/v1/${table}?`) && /limit=1000&offset=0$/.test(p) && !/id=(in|gte|lt)\./.test(p) && !/organization_id=eq\./.test(p) && /&order=(document_date|meeting_at)/.test(p)).length;
  const wait = () => page.waitForTimeout(2100); // 방금 물은 판(2초)을 넘긴다
  return {server, log, settled, go, whole, wait, errors};
}
export const reports = page => page.locator('#meetingList [data-mrd-meeting], #meetingList .mcol-cards [data-meeting-round]').evaluateAll(els => [...new Set(els.map(e => e.dataset.mrdMeeting || e.dataset.meetingRound))]);
export const documentRow = (page, n) => page.locator(`#documentList [data-lu-document="${id('d', n)}"]`).first();
