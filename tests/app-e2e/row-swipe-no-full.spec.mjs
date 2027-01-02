import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { noteTrash } from './helpers/note-trash.mjs';
import { start as newsStart, openNews } from './helpers/news-server.mjs';
import { start as filesStart, openFiles } from './helpers/files-server.mjs';
import { setup as librarySetup, openLibrary } from './helpers/library-multi-delete-scenario.mjs';
import { server as planServer, installServer as installPlanServer } from './helpers/report-plan-marks-server.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import { openEmphasisFixture } from './helpers/calendar-task-emphasis.mjs';
import { baseState, mockApp, signIn } from './helpers/filter-chip-fixture.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';
import { testOrigin } from './helpers/test-origin.mjs';
import { openMeetingResult } from './helpers/meeting-open.mjs';
import { clickSheetSub } from './helpers/shell-navigation.mjs';
import { readingTrashRoutes, toTrash } from './helpers/reading-trash-server.mjs';
import { noAhead } from './helpers/no-ahead.mjs';
// 밀기 한 번이 서버에 쓰는지를 센다(POST로 가는 읽기 포함): 쉬는 틈의 미리 열기(다른 화면의 첫 읽기 — 목록 판 app_list_stamp 등)는 끈다(미리 열기는 speed-switch.spec.mjs).
test.beforeEach(({ page }) => noAhead(page));
// UI-스와이프메뉴만(S70-60, 사용자 2026-11-26 07:29 "스와이프 작동할 때 왼쪽으로 스와이프를 끝까지 한다고 해서 숨겨지면 안 돼.
// 스와이프 메뉴가 여러 개 있기 때문에 일단 메뉴가 펼쳐지고 스와이프 작동은 그 메뉴를 눌렀을 때 돼야 돼"):
// 공용 줄 밀기(app/row-swipe.js)를 쓰는 모든 폰 목록에서, 줄을 왼쪽·오른쪽으로 끝까지 밀었다 놓으면 칸(메뉴)만 펼쳐지고
// 어떤 일도 하지 않는다(숨기기·삭제·저장·보관·선택 시작 없음, 서버 쓰기 요청 없음). 일은 펼쳐진 칸을 눌렀을 때만 한다.
// 기준표: docs/design/standard-interactions.md 8절 P5·W1·W2. 새 화면에 줄 밀기를 붙이면 아래 SCREENS 표에 한 줄 더한다.
// UI-밀기메뉴통일(S70-65, 사용자 11/26 08:16 가안 [주 동작][수정][숨기기·삭제]): 화면마다 왼쪽 밀기 칸 이름·순서(labels)가 표와 같은지,
// [수정]·[이름 바꾸기]·[할 일로] 같은 가운데 칸(mid)을 누르면 ⋯ 메뉴와 같은 일이 되는지도 본다(읽을 거리 기사 줄·저장한 글은 S70-62).
// 오른쪽 밀기는 그 줄이 바로 골라지는 고르기(S70-64) — 칸이 열려 남지 않고, 서버 쓰기도 없다.
// (휴지통 줄은 project-system-v3.spec.mjs 'TRASH 줄 밀기'가 같은 규칙을 본다 — 그 화면 흉내 서버가 그 파일 안에만 있다.)
// 서버는 모두 흉내, 글·이름은 모두 지어낸 것.
test.use({ timezoneId: 'Asia/Seoul' });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const BASE = process.env.APP_E2E_ORIGIN || 'http://127.0.0.1:8123';
const W = 390, H = 844;

// ---------- 화면 열기 ----------
// 각 화면: {row: 밀 줄, list: 줄 밀기 칸이 생기는 목록, picked: 오른쪽으로 밀어 고른 뒤 보이는 선택 막대(null = 오른쪽 밀기 없음),
//   late: 다른 기기에서 다른 줄이 바뀐 셈 치기(다음 읽기의 답이 달라짐),
//   labels: 왼쪽 밀기 칸 글자(왼쪽부터), mid: 가운데 칸 하나를 누르면 열리는 것, act: 왼쪽 칸 하나를 누르면 일어날 일}
async function homeReads(page) {
  const uid = n => `00000000-0000-4000-8000-00000000000${n}`;
  const READS = [1, 2, 3].map(n => ({ id: uid(n), title: `가상 소식 ${n}`, what: `가상 일 ${n}`, why: `담당 가상지부 ${n}`, source: '가상신문', at: '2026-10-06T00:10:00Z', url: `https://news.example.test/${n}` }));
  const ROW = { day: '2026-10-06', reads: READS, reads_at: '2026-10-06T10:00:00Z', suggests: [], suggests_at: null, suggests_done: [] };
  const beforeLoad = async () => {
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/ai-assist', async r => {
      let body = null; try { body = r.request().postDataJSON(); } catch { body = null; }
      if (body?.kind !== 'home_day_picks') return r.fallback();
      return r.fulfill({ json: { ok: true, kind: 'home_day_picks', day: body.day, picks: ROW } });
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_home_day_picks', r => r.fulfill({ json: [ROW] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_news_article_of', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && (u.pathname === '/rest/v1/app_news_items' || u.pathname === '/rest/v1/app_now_signals'), r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_marks', r => {
      const req = r.request();
      if (req.method() === 'GET') return r.fulfill({ json: [] });
      const id = (new URL(req.url()).searchParams.get('article_id') || '').replace(/^eq\./, '');
      return r.fulfill({ json: [{ article_id: id, folder_id: null, hidden_at: req.postDataJSON()?.hidden_at ?? null }] });
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_reading_items', r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback());
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_reading_keep', r => r.fulfill({ json: { ok: true, on: true, id: 'r1', saved_at: '2026-10-06T10:00:00Z', created: true } }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_now_signals', r => r.fulfill({ status: 201, body: '' }));
  };
  await openHome(page, { beforeLoad, now: '2026-10-06T10:30:00Z' });
  const row = page.locator(`#journalRoot [data-journal-read="${uid(1)}"]`);
  await expect(row).toBeVisible();
  return { row, list: page.locator('#journalRoot'), picked: page.locator('#journalRoot .row-swipe-pickbar, .row-swipe-pickbar:visible').first(),
    act: { key: 'hide', done: async () => expect(row).toHaveCount(0) }, late: () => { READS[1].title = '다른 기기에서 바뀐 소식'; } };
}
async function nowNews(page) {
  await newsStart(page, W);
  await openNews(page, W);
  const row = page.locator('#newsRoot [data-nc-item="c1"]');
  await expect(row).toBeVisible();
  // S70-62 READ-밀기메뉴: 읽을 거리 기사 줄 = [수정][저장][숨기기].
  return { row, list: page.locator('#newsRoot'), picked: page.locator('#newsRoot .row-swipe-pickbar'), labels: ['수정', '저장', '숨기기'],
    mid: { key: 'edit', done: async () => expect(page.locator('#outsideRoot [data-now-detail] [data-nd-hand-form]')).toBeVisible() },
    act: { key: 'hide', done: async () => expect(row).toHaveCount(0) } };
}
async function reading(page) {
  const id = n => `a6900000-0000-4000-8000-00000000000${n}`;
  const rowOf = n => ({ id: id(n), workspace_id: 'w', url: `https://example.com/${n}`, title: `가짜 글 ${n}`, site: 'example.com', saved_at: `2026-11-2${n}T01:00:00Z`, read_at: null, body_state: 'ok', body_at: '2026-11-21T01:00:10Z', business_area_id: null, updated_at: '2026-11-21T01:00:10Z', body: '가짜 본문이에요.' });
  const rows = [rowOf(1), rowOf(2), rowOf(3)];
  await openHome(page);
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.pathname !== '/rest/v1/app_reading_items') return route.fallback();
    const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    const one = (u.searchParams.get('id') || '').replace(/^eq\./, '');
    const pick = r => { const { workspace_id, body, ...rest } = r; return rest; };
    if (req.method() === 'PATCH') { const r = rows.find(x => x.id === one); if (r) Object.assign(r, req.postDataJSON()); return ok(r ? [pick(r)] : []); }
    if (req.method() === 'DELETE') { toTrash(st, one); return route.fulfill({ status: 204 }); } // 서버 가로채기 흉내: 휴지통으로(TRASH-저장한글)
    return ok((one ? rows.filter(x => x.id === one) : rows).map(pick));
  });
  const st = { rows };
  await readingTrashRoutes(page, st);
  await page.locator('#mobileMenuTab').click();
  await clickSheetSub(page, 'reading'); // NAV-파일·읽기합침: [읽기] 칸 → 저장한 글
  const list = page.locator('#readingView [data-rd-list]');
  await list.locator('.rd-switch [data-filter-value="all"]').click();
  const row = list.locator(`.rd-row[data-rd-open="${id(1)}"]`);
  await expect(row).toBeVisible();
  // S70-62 READ-밀기메뉴: 저장한 글 줄 = [수정][삭제]. TRASH-저장한글: [삭제]는 휴지통으로(묻지 않음, [되돌리기] 알림 — K1).
  return { row, list, picked: page.locator('#readingView .row-swipe-pickbar'), labels: ['수정', '삭제'],
    mid: { key: 'edit', done: async () => expect(page.locator('#readingView [data-rd-edit-form]')).toBeVisible() },
    act: { key: 'delete', done: async () => expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText('글을 휴지통으로 옮겼어요.') } };
}
async function library(page) {
  await librarySetup(page, W);
  await openLibrary(page, BASE);
  const list = page.locator('#documentList');
  const row = list.locator('.lu-row[data-lu-document="n1"]');
  await expect(row).toBeVisible();
  return { row, list, picked: page.locator('#librarySelectBar'), labels: ['옮기기', '이름 바꾸기', '삭제'],
    mid: { key: 'rename', done: async () => expect(list.locator('.lu-rename-input, .fr-input').first()).toBeVisible() },
    act: { key: 'delete', done: async () => expect(row).toHaveCount(0) } };
}
async function calendarList(page) {
  await page.clock.setFixedTime(new Date('2026-11-10T00:00:00Z'));
  await installViewPrefsServer(page, { calendar_view: 'list' });
  const state = planServer();
  await installPlanServer(page, state, { base: BASE });
  await openSignedIn(page, BASE + '/app/?view=calendar', 'qa@example.org');
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  const list = page.locator('#calendarList');
  await expect(list.locator('[data-google-event="todo2"] .rp-mark')).toHaveCount(1); // 보고할 일정 표시까지 읽은 뒤에 칸이 생긴다
  const row = list.locator('.clv-event[data-google-event="none1"]').first();
  await expect(row).toBeVisible();
  // 목록은 연 뒤 한 번 더 다시 그려진다(늦게 온 읽기). 다시 그리면 열린 칸도 닫히므로 그 뒤에 민다.
  await page.waitForTimeout(2000);
  return { row, list, picked: page.locator('.row-swipe-pickbar:visible').first(), labels: ['보고할 일정', '수정', '삭제'],
    mid: { key: 'edit', done: async () => expect(page.locator('#ciGoogleModal')).toBeVisible() },
    act: { key: 'plan-on', done: async () => expect.poll(() => state.planWrites.length).toBe(1) } };
}
// 잊지 말기(업데이트)·노트: 같은 app_notes 흉내(detail-head-menu-swipe.spec.mjs와 같은 모양).
async function notesServer(page, rows) {
  const trash = await noteTrash(page, SB);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    const pick = x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id'))
      && (!q.has('metadata->>pinned_at') || (q.get('metadata->>pinned_at') === 'is.null' ? x.metadata.pinned_at == null : 'eq.' + x.metadata.pinned_at === q.get('metadata->>pinned_at')));
    if (req.method() === 'GET') { if (q.get('metadata')) return r.fulfill({ json: [] }); return r.fulfill({ json: rows.filter(pick).slice(Number(q.get('offset') || 0)) }); }
    if (req.method() === 'PATCH') { const body = req.postDataJSON(); const hit = rows.filter(pick); hit.forEach(x => Object.assign(x, body, { updated_at: '2026-10-06T02:00:00Z' })); return r.fulfill({ json: hit }); }
    if (req.method() === 'DELETE') { const hit = rows.filter(pick); hit.forEach(x => { rows.splice(rows.indexOf(x), 1); trash.take(x, 0); }); return r.fulfill({ json: hit }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') || q.has('google_task_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  for (const t of ['app_documents', 'app_suborganizations', 'app_suborganization_assignees', 'app_spaces']) await page.route(SB + '/rest/v1/' + t + '?**', r => r.fulfill({ json: [] }));
}
async function updates(page) {
  const stamp = '2026-10-06T01:00:00Z', A = '10000000-0000-4000-8000-0000000000a1';
  const base = { workspace_id: 'w', kind: 'basket', title: null, created_at: stamp, updated_at: stamp, archived_at: null, ai_export_allowed: true, metadata: {}, attachments: [] };
  const rows = [{ ...base, id: A, raw_text: '합성 교섭 결과 공유', occurred_at: '2026-10-06T03:00:00Z' }, { ...base, id: 'b', raw_text: '합성 둘째 업데이트', occurred_at: '2026-10-06T02:00:00Z' }];
  await openHome(page);
  await notesServer(page, rows);
  await page.evaluate(() => window.KPTURouter.go('basket'));
  const row = page.locator(`[data-basket-row="${A}"]`);
  await expect(row).toBeVisible();
  return { row, list: page.locator('#basketRows'), picked: page.locator('.row-swipe-pickbar:visible').first(), labels: ['보류로', '수정', '삭제'],
    mid: { key: 'edit', done: async () => expect(page.locator('[data-basket-detail] textarea:visible').first()).toBeVisible() },
    act: { key: 'hold', done: async () => expect.poll(() => rows.find(x => x.id === A)?.archived_at).toBeTruthy() } };
}
async function notes(page, { first = '첫 노트' } = {}) {
  const at = '2026-10-16T01:00:00Z';
  const row = (id, title) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title + ' 글', occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {} });
  const rows = [row('n-one', first), row('n-two', '둘째 노트')];
  await openHome(page);
  await notesServer(page, rows);
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  const el = page.locator('[data-note-row="n-one"]');
  await expect(el).toBeVisible();
  return { row: el, list: page.locator('[data-note-list]'), picked: page.locator('[data-nx-select-bar]'),
    labels: ['옮기기', '수정', '삭제'], mid: { key: 'edit', done: async () => expect(page.locator('[data-note-editor]:visible')).toHaveCount(1) },
    act: { key: 'delete', done: async () => expect(el).toHaveCount(0) }, late: () => { rows[1].title = '다른 기기에서 고친 노트'; rows[1].updated_at = '2026-10-16T02:00:00Z'; } };
}
async function tasks(page) {
  const list = [{ id: 'a', title: '할 일 a', taskListId: '@default', taskListTitle: '내 할 일', due: null, status: 'needsAction', notes: '' }, { id: 'b', title: '할 일 b', taskListId: '@default', taskListTitle: '내 할 일', due: null, status: 'needsAction', notes: '' }];
  await openEmphasisFixture(page, { view: 'list', now: Date.parse('2026-10-08T03:00:00Z'), events: [], tasks: list });
  const done = [];
  await page.route('**/functions/v1/google-tasks**', async route => {
    const url = new URL(route.request().url()), action = url.searchParams.get('action'), body = route.request().postDataJSON?.() || null;
    const ok = json => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(json) });
    if (action === 'links') return ok({ links: [], meeting_links: [] });
    if (body?.task_id) { done.push(body); const t = list.find(x => x.id === body.task_id); if (t && body.status) t.status = body.status; return ok({ ok: true, task: t }); }
    return ok({ connected: true, authorized: true, needs_reconnect: false, tasks: list, pending_scope: 'all' });
  });
  await page.evaluate(() => window.KPTURouter.go('tasks'));
  const row = page.locator('#gtTaskBody .gt-row[data-google-task="a"]');
  await expect(row).toBeVisible();
  return { row, list: page.locator('#gtTaskBody'), picked: page.locator('.row-swipe-pickbar:visible').first(), labels: ['완료', '수정', '삭제'],
    mid: { key: 'edit', done: async () => expect(page.locator('#gtTaskModal')).toBeVisible() },
    act: { key: 'toggle', done: async () => expect.poll(() => done.length).toBeGreaterThan(0) } };
}
// 챙길 것(보고 상세 '잊지 말기 후보' 줄, s59-20-small-fixes.spec.mjs와 같은 흉내).
async function todoCandidates(page) {
  const MEETING = 'd5960000-0000-4000-8000-000000000001', cid = n => `c6000000-0000-4000-8000-00000000000${n}`;
  const s = baseState();
  s.spaces = []; s.docs = [];
  const cand = n => ({ id: cid(n), kind: 'my_task', summary: `합성 후보 ${n}`, due: null, source_kind: 'meeting', source_id: MEETING, source_day: '2026-11-03', evidence: '근거', project_id: null, organization_id: null, status: 'open', task_id: null, task_due: null, created_at: '2026-11-03T02:00:00Z', decided_at: null });
  Object.assign(s, { candidates: [cand(1), cand(2)], patches: [],
    meetings: [{ id: MEETING, workspace_id: 'workspace-1', title: '합성 점검 회의', series_name: '합성 점검 회의', round_no: 1, meeting_at: '2026-11-03T01:00:00Z', transcript_text: '합성 지난 결과', activity_kind: 'meeting', created_by: 'user-1' }] });
  await mockApp(page, s);
  await page.route(`${SB}/functions/v1/google-tasks**`, route => { const action = new URL(route.request().url()).searchParams.get('action'); return action === 'linked' ? route.fulfill({ json: { tasks: [] } }) : route.fallback(); });
  await page.route(`${SB}/rest/v1/app_todo_candidates**`, route => {
    const req = route.request(), q = new URL(req.url()).searchParams;
    if (req.method() === 'PATCH') { const id = q.get('id').replace(/^eq\./, ''), body = req.postDataJSON(), row = s.candidates.find(c => c.id === id); s.patches.push({ id, body }); if (row) Object.assign(row, body); return route.fulfill({ json: row ? [{ id, status: row.status, task_id: row.task_id, decided_at: row.decided_at }] : [] }); }
    const src = q.get('source_id'), st = q.get('status');
    let out = s.candidates; if (src) out = out.filter(c => 'eq.' + c.source_id === src); if (st === 'eq.open') out = out.filter(c => c.status === 'open');
    return route.fulfill({ json: out });
  });
  await signIn(page, testOrigin + '/app/?view=reports');
  await page.waitForFunction(() => window.KPTUViewLoader?.isLoaded('meetings'));
  await expect(page.locator('#meetingsView')).toBeVisible();
  await openMeetingResult(page, MEETING);
  await expect(page.locator('#mrdMeta').filter({ visible: true })).toBeVisible();
  const list = page.locator('#mrdTodoCand').filter({ visible: true });
  const row = list.locator(`[data-inbox-todo-row="${cid(1)}"], [data-inbox-todo-row]`).first();
  await expect(row).toBeVisible();
  return { row, list, picked: page.locator('.row-swipe-pickbar:visible').first(), labels: ['할 일로', '메뉴', '무시'],
    mid: { key: 'to-task', done: async () => expect(list.locator('[data-inbox-todo-edit]')).toBeVisible() },
    more: { key: 'more', done: async () => expect(page.locator('#inboxTodoRowMenu')).toBeVisible() },
    act: { key: 'dismiss', done: async () => expect.poll(() => s.patches.length).toBeGreaterThan(0) } };
}

// [파일] 화면(S70-65에서 붙임): 폰 나무의 원드라이브·구글 드라이브 파일 줄. 흉내 서버는 files-server.mjs(같은 화면 시험들이 쓰는 것).
async function filesTree(page) {
  await filesStart(page, W);
  await openFiles(page, W);
  const tree = page.locator('#filesRoot [data-fx-tree]');
  await expect(tree.locator('[data-fx-box="recent"]')).toBeVisible();
  await expect(tree.locator('kptu-wait')).toHaveCount(0);
  const row = tree.locator('.ft-row.fx-titem:has([data-fx-tfile^="od:"]), .ft-row.fx-titem:has([data-fx-tfile^="gd:"])').first();
  await expect(row).toBeVisible();
  return { row, list: tree, picked: page.locator('#filesRoot [data-fx-bar]'), stop: () => page.locator('#filesRoot [data-fx-bar] [data-fx-unpick]').click(), labels: ['옮기기', '이름 바꾸기', '삭제'],
    mid: { key: 'rename', done: async () => { await expect(page.locator('.kptu-ask input:visible')).toBeVisible(); await page.keyboard.press('Escape'); } },
    act: { key: 'move', done: async () => expect(page.locator('#filesRoot .fx-dest:visible, [data-fx-dest]:visible, dialog[open]').first()).toBeVisible() } };
}

const SCREENS = [
  ['홈 읽을 만한 글', homeReads], ['Now 뉴스', nowNews], ['저장한 글', reading], ['자료실', library], ['일정 목록', calendarList],
  ['업데이트', updates], ['노트', notes], ['할 일', tasks], ['잊지 말기 후보', todoCandidates], ['파일', filesTree],
];

// ---------- 손동작 ----------
// 손가락 밀기(합성 터치 포인터, 한 evaluate 안에서 동기로 다 보낸다). 목록이 다시 그려져 줄이 빠졌으면 다시 찾아 민다.
async function swipe(locator, dx) {
  await expect(async () => {
    await expect(locator).toBeVisible();
    const sent = await locator.evaluate((el, { dx }) => {
      if (!el.isConnected) return false;
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const fire = (type, cx) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: y }));
      fire('pointerdown', x); for (let i = 1; i <= 12; i++) fire('pointermove', x + dx * i / 12); fire('pointerup', x + dx);
      return true;
    }, { dx });
    expect(sent).toBe(true);
  }).toPass({ timeout: 10000 });
}
// 손가락 한 번 누르기(누름 → click). 칸에 바로 보낸다(보이게 스크롤이 열린 칸을 닫지 않게).
async function touchTap(locator) {
  await locator.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, bubbles: true });
  await locator.dispatchEvent('click');
}
// 끝까지 밀어 칸이 보일 때까지(민 뒤 늦게 온 읽기로 목록이 다시 그려지면 열린 칸도 닫히므로 다시 민다).
async function swipeOpen(row, dx, cell) {
  await expect(async () => {
    await swipe(row, dx);
    await expect(cell).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
}
const tick = async page => { try { await page.clock.setFixedTime(await page.evaluate(() => Date.now() + 1000)); } catch { /* 시계를 멈추지 않은 화면 */ } };
// 서버 쓰기 = 흉내 서버(Supabase 주소)로 가는 GET 아닌 요청 가운데 읽기 함수가 아닌 것.
// 화면 틀이 뒤에서 늘 보내는 상태 읽기(회의 받아쓰기 진행·사진 상태)도 쓰기가 아니다.
const READ_CALLS = /\/functions\/v1\/(ai-assist|meeting-transcribe|onedrive-photos)$|\/rest\/v1\/rpc\/(app_news_article_of|app_view_prefs_get|app_workspace_start|app_operator_features_mine|app_workspace_has_feature)$/;
function watchWrites(page) {
  const all = [];
  page.on('request', req => {
    const u = new URL(req.url());
    if (u.origin !== SB || ['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return;
    if (req.method() === 'POST' && READ_CALLS.test(u.pathname)) return;
    if (u.pathname === '/functions/v1/google-tasks' && !(req.postData() || '').includes('task_id')) return; // 할 일 목록 읽기(작업 지정 없음)
    if (u.pathname === '/functions/v1/google-calendar' && !/"action":"(update|delete|create|move)/.test(req.postData() || '')) return;
    all.push(req.method() + ' ' + u.pathname);
  });
  return all;
}

for (const [name, open] of SCREENS) {
  test(`P5 ${name} 폰 ${W}: 끝까지 밀었다 놓으면 메뉴(칸)만 펼쳐지고 아무 일도 하지 않는다, 펼쳐진 칸을 눌러야 동작`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: W, height: H });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const s = await open(page);
    const writes = watchWrites(page);
    await page.waitForTimeout(800);
    writes.length = 0;
    const ends = s.list.locator('[data-row-swipe-act="end"]'), pickCell = s.list.locator('[data-row-swipe-key="select"]');

    // ① 왼쪽으로 줄 폭보다 길게(끝까지) 밀었다 놓는다 → 오른쪽 끝 칸만 펼쳐져 멈춘다. 줄·데이터 그대로, 쓰기 없음, 묻는 창 없음.
    await swipeOpen(s.row, -(W + 40), ends.first());
    await page.waitForTimeout(900);
    await expect(s.row).toBeAttached();
    expect(writes, '왼쪽 끝까지 밀기만으로 서버 쓰기').toEqual([]);
    await expect(page.locator('.kptu-ask')).toHaveCount(0);
    await expect(page.locator('#kptuNotice:not([hidden]) .kptu-notice-undo:visible, [data-undo-notice]:not([hidden]) [data-undo-action]:visible')).toHaveCount(0);
    // S70-65: 칸 이름·순서가 표와 같다(가안 [주 동작][수정][숨기기·삭제]).
    if (s.labels) await expect.poll(() => ends.evaluateAll(els => els.filter(e => !e.classList.contains('row-swipe-half')).map(e => e.getAttribute('aria-label')))).toEqual(s.labels);

    // ② 열린 줄을 누르면 닫히기만 한다.
    await touchTap(s.row);
    await expect(ends).toHaveCount(0);
    expect(writes).toEqual([]);

    // ③ 오른쪽으로 끝까지 → 칸을 열어 두지 않고 그 줄이 골라진다(S70-64 오른쪽 밀기 = 여러 개 고르기). 서버 쓰기·묻는 창 없음.
    await tick(page);
    await expect(async () => {
      await swipe(s.row, W + 40); await expect(pickCell).toBeVisible({ timeout: 1000 });
      await expect(s.picked).toBeHidden(); // READ-밀기선택분리: 밀기만으로는 선택되지 않는다(칸만 열림)
      await pickCell.click({ timeout: 3000 });
      await expect(s.picked).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15000 });
    await expect(pickCell).toHaveCount(0);
    expect(writes, '오른쪽 끝까지 밀기만으로 서버 쓰기').toEqual([]);
    await expect(page.locator('.kptu-ask')).toHaveCount(0);
    // 선택 끝내기: S70-64b — 줄 고르기·노트·자료실 막대에는 [✕]·[그만]이 없어 Esc(폰은 뒤로가기)로 고르기만 끝(창·화면은 그대로).
    //   [파일] 막대는 아직 ✕가 있다(S70-64c 몫) — 그 화면은 stop으로 그 ✕를 누른다.
    if (s.stop) await s.stop(); else await page.keyboard.press('Escape');
    await expect(s.picked).toBeHidden();

    // ④ 왼쪽 칸 하나를 누르면 그때 그 일을 한다(그 목록의 기존 길).
    await tick(page);
    const cell = s.list.locator(`[data-row-swipe-key="${s.act.key}"]`);
    await swipeOpen(s.row, -(W + 40), cell);
    expect(writes).toEqual([]);
    await touchTap(cell);
    await s.act.done();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

// S70-65 W2: 가운데 칸([수정]·[이름 바꾸기]·[할 일로])과 [⋯]을 누르면 ⋯ 메뉴와 같은 일이 열린다(화면마다 새로 열어 본다).
const MIDS = [['Now 뉴스', nowNews, 'mid'], ['저장한 글', reading, 'mid'], ['파일', filesTree, 'mid'], ['자료실', library, 'mid'], ['일정 목록', calendarList, 'mid'], ['업데이트', updates, 'mid'], ['노트', notes, 'mid'],
  ['할 일', tasks, 'mid'], ['잊지 말기 후보', todoCandidates, 'mid'], ['잊지 말기 후보', todoCandidates, 'more']];
for (const [name, open, which] of MIDS) {
  test(`W2 ${name} 폰 ${W}: 왼쪽 밀기 ${which === 'more' ? '[⋯]' : '가운데 칸'}을 누르면 ⋯ 메뉴와 같은 일`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: W, height: H });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const s = await open(page);
    const c = s[which], cell = s.list.locator(`[data-row-swipe-key="${c.key}"]`);
    await swipeOpen(s.row, -(W + 40), cell);
    await expect.poll(() => s.list.locator('[data-row-swipe-act="end"]:not(.row-swipe-half)').evaluateAll(els => els.map(e => e.getAttribute('aria-label')))).toEqual(s.labels);
    await touchTap(cell);
    await c.done();
    await expect(s.list.locator('[data-row-swipe-act="end"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

// ROW-밀기칸작게(2026-11-29 사용자 "폴드펼침 노트 좌 스와이프시 나오는 메뉴 디자인 문제" → "밀기 메뉴 A안", docs/design/approved/row-swipe-compact.md):
// 왼쪽으로 밀어 나온 칸은 그림만(글자 없음, 이름은 aria-label·title) · 칸 하나 44px · 칸 높이 = 줄 높이(±1px) · 테두리 상자 없음.
// 줄은 옆으로 밀려 나가지 않고(왼쪽 끝 그대로) 칸 몫만큼 폭이 줄어든다 — 제목 칸은 보이고(폭 > 0) 남은 폭에서 말줄임.
// 폭: 폰 412 · 폴드 펼침 740(줄 밀기가 있는 가장 넓은 폭 쪽, 폰 기준 760 이하) · PC 1280(밀기 없음 — ⋯·우클릭 그대로).
const LONG = '아주 긴 가상 노트 제목이 한 줄에 다 들어가지 않을 만큼 길게 이어지는 글 가상지부 회의 정리와 다음 할 일 모음';
const COMPACT = [
  ['노트', p => notes(p, { first: LONG }), { title: '.basket-title-text', ellipsis: true, swipeRow: '[data-nx-note]' }],
  ['업데이트', updates, { swipeRow: '[data-basket-row-item]' }],
  ['저장한 글', reading, {}],
];
async function compactShape(s, o) {
  // 줄 밀기 줄은 s.row 자신이거나 그것을 담은 줄(노트: [data-note-row]를 담은 .nx-note). 칸은 그 줄 바로 뒤 칸 묶음 안.
  return s.row.evaluate((el, cellSel) => {
    const row = el.closest('.row-swipe-row') || el, layer = row.nextElementSibling, rb = row.getBoundingClientRect();
    const list = layer?.classList.contains('row-swipe-acts') ? layer : document.createElement('div');
    const cells = [...list.querySelectorAll(cellSel)].map(b => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, left: r.left, top: r.top, text: b.innerText.trim(), aria: b.getAttribute('aria-label') || '', title: b.getAttribute('title') || '', radius: getComputedStyle(b).borderTopLeftRadius, boxed: getComputedStyle(b).borderTopWidth }; });
    return { row: { left: rb.left, right: rb.right, w: rb.width, h: rb.height, top: rb.top, transform: getComputedStyle(row).transform }, cells };
  }, '[data-row-swipe-act="end"]');
}
for (const width of [412, 740]) {
  for (const [name, open, o] of COMPACT) {
    if (width === 740 && name === '저장한 글') continue; // 저장한 글은 폴드 펼침에서 메뉴 길이 달라 412만(같은 부품 — 노트·업데이트가 740을 본다)
    test(`ROW-밀기칸작게 ${name} ${width}: 왼쪽 밀기 칸은 그림만 44px·줄 높이, 줄은 폭만 줄고 제목이 남는다`, async ({ page }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width, height: H });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const s = await open(page);
      await page.waitForTimeout(500);
      // 밀기 전 줄(노트는 [data-note-row]를 담은 .nx-note 줄이 밀리는 줄)의 보이는 자리 — 목록 칸(밀기 칸 묶음이 붙는 곳) 오른쪽 끝을 넘지 않는 폭.
      const before = await s.row.evaluate((el, sel) => { const row = (sel && el.closest(sel)) || el, r = row.getBoundingClientRect(), host = row.parentElement.getBoundingClientRect();
        return { x: r.left, width: Math.min(r.right, host.right) - r.left, height: r.height }; }, o.swipeRow || '');
      const ends = s.list.locator('[data-row-swipe-act="end"]');
      await swipeOpen(s.row, -(width + 40), ends.first());
      await page.waitForTimeout(500); // 폭 줄이기 움직임(.18s)이 끝난 뒤
      const m = await compactShape(s, o);
      expect(m.cells.length).toBeGreaterThan(0);
      for (const c of m.cells) {
        expect(Math.abs(c.w - 44), `칸 폭 ${c.w}`).toBeLessThanOrEqual(1);
        expect(Math.abs(c.h - m.row.h), `칸 높이 ${c.h} / 줄 높이 ${m.row.h}`).toBeLessThanOrEqual(1);
        expect(Math.abs(c.top - m.row.top)).toBeLessThanOrEqual(1);
        expect(c.text, '칸 안에 글자 없음').toBe('');
        expect(c.aria.length, '칸 이름(aria-label)').toBeGreaterThan(0);
        expect(c.title).toBe(c.aria);
        expect(c.radius, '둥근 단추 아님').toBe('0px');
        expect(c.boxed, '테두리 상자 아님').toBe('0px');
        expect(c.left, '칸이 줄을 덮지 않음').toBeGreaterThanOrEqual(m.row.right - 1);
      }
      // 줄은 옆으로 밀려 나가지 않는다: 왼쪽 끝 그대로, 옮김(transform) 없음, 폭만 칸 몫만큼 줄었다.
      expect(m.row.transform).toBe('none');
      expect(Math.abs(m.row.left - before.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(m.row.h - before.height)).toBeLessThanOrEqual(1);
      expect(Math.abs((before.width - m.row.w) - 44 * m.cells.length)).toBeLessThanOrEqual(2);
      if (o.title) {
        const t = await s.row.locator(o.title).first().evaluate(el => { const r = el.getBoundingClientRect(); return { w: r.width, right: r.right, cut: el.scrollWidth > el.clientWidth, ov: getComputedStyle(el).textOverflow }; });
        expect(t.w, '제목 칸 폭').toBeGreaterThan(0);
        expect(t.right).toBeLessThanOrEqual(m.row.right + 1);
        if (o.ellipsis) { expect(t.cut, '긴 제목은 남은 폭에서 잘림').toBe(true); expect(t.ov).toBe('ellipsis'); }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });
  }
}
test('ROW-밀기칸작게 노트 PC 1280: 줄 밀기 칸이 생기지 않고 줄도 그대로(PC는 ⋯·우클릭)', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const s = await notes(page, { first: LONG });
  const before = await s.row.boundingBox();
  await swipe(s.row, -400);
  await page.waitForTimeout(400);
  await expect(s.list.locator('[data-row-swipe-act]')).toHaveCount(0);
  const after = await s.row.boundingBox();
  expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.width - before.width)).toBeLessThanOrEqual(1);
});

// ROW-밀기칸작게 남은 문제(검증 판정 2026-11-29): 두 줄 줄(아랫줄에 [할 일로][업무 노트에][이미 함][⋯] 단추 묶음)을 폰 412에서 왼쪽으로 밀면
// 줄 높이는 그대로 묶인 채 폭만 줄어, 아랫줄 단추 묶음이 세 번째 줄로 감기고 줄 경계에서 반쯤 잘렸다.
// 결정문("오른쪽 작은 칸이 먼저 줄어들거나 가려진다")대로: 줄 높이 전후 같음 · 줄 안 줄 수 그대로(아랫줄 1줄) · 줄 상자 위아래 밖으로 나간 글자 없음.
// 공용 줄 밀기 부품(row-swipe.css '.is-squeezed') 한 곳이 지킨다 — 같은 부품의 다른 두 줄 목록(저장한 글)도 같은 검사.
async function textOutside(row) {
  // 줄 상자 위아래 밖으로 나간 글자(보이는 글자 조각만, 칸 묶음 제외). 가로로 가려진 것(오른쪽 끝에서 잘림)은 결정문의 '가려짐'이라 보지 않는다.
  return row.evaluate(el => {
    const box = el.getBoundingClientRect(), out = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim()) continue;
      const p = n.parentElement, cs = getComputedStyle(p);
      if (cs.visibility === 'hidden' || p.closest('[hidden],.a11y-only')) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (!r.width || !r.height) continue;
        if (r.left >= box.right - 1) continue; // 줄 오른쪽 끝 밖 = 가려진 것
        if (r.top < box.top - 1 || r.bottom > box.bottom + 1) out.push(`${n.textContent.trim().slice(0, 12)} ${Math.round(r.top - box.top)}~${Math.round(r.bottom - box.top)}/${Math.round(box.height)}`);
      }
    }
    return out;
  });
}
async function lineCount(row, sel) {
  // sel 안 보이는 자식·손자들의 줄 수: 위에서부터 놓으며, 앞 줄 아래 끝보다 아래에서 시작하면 새 줄.
  return row.evaluate((el, s) => {
    const host = el.querySelector(s); if (!host) return -1;
    const rs = [...host.querySelectorAll(':scope > *, :scope > * > *')].map(c => c.getBoundingClientRect()).filter(r => r.width && r.height).sort((a, b) => a.top - b.top);
    let n = 0, bottom = -Infinity;
    for (const r of rs) { if (r.top >= bottom - 1) { n++; bottom = r.bottom; } else bottom = Math.max(bottom, r.bottom); }
    return n;
  }, sel);
}
const TWO_LINE = [
  ['업데이트', updates, { swipeRow: '[data-basket-row-item]', line2: '.nbx-row2' }],
  ['저장한 글', reading, {}],
];
for (const [name, open, o] of TWO_LINE) {
  test(`ROW-밀기칸작게 ${name} 412 두 줄 줄: 밀어도 줄 높이 그대로·아랫줄 감김 없음·줄 밖 글자 없음`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 412, height: H });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const s = await open(page);
    await page.waitForTimeout(500);
    const row = o.swipeRow ? s.row.locator(`xpath=ancestor-or-self::*[@${o.swipeRow.slice(1, -1)}][1]`) : s.row;
    const before = await row.boundingBox();
    const lines = o.line2 ? await lineCount(row, o.line2) : 0;
    if (o.line2) expect(lines, '밀기 전 아랫줄 1줄').toBe(1);
    expect(await textOutside(row)).toEqual([]);
    await swipeOpen(s.row, -(412 + 40), s.list.locator('[data-row-swipe-act="end"]').first());
    await page.waitForTimeout(500);
    const after = await row.boundingBox();
    expect(Math.abs(after.height - before.height), `줄 높이 ${before.height} → ${after.height}`).toBeLessThanOrEqual(1);
    expect(after.width).toBeLessThan(before.width - 40);
    if (o.line2) expect(await lineCount(row, o.line2), '밀린 뒤 아랫줄 1줄').toBe(1);
    expect(await textOutside(row), '줄 상자 위아래 밖으로 나간 글자').toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

// ---------- 열린 칸 지키기 ----------
// 목록이 늦게 온 답으로 줄을 모두 새로 그려도, 밀어 연 칸은 같은 줄에 그대로 있다(공용 부품 row-swipe.js가 제 칸을 스스로 지킨다 — 목록마다 따로 하지 않음).
// 그 화면에 다시 들어오면 기억해 둔 목록이 먼저 보이고 답이 늦게 온다('다시 들어옴'). 다른 줄의 일을 누른 뒤의 답도 같다('다른 줄').
const KEEPS = [['Now 뉴스', nowNews], ['저장한 글', reading], ['일정 목록', calendarList], ['업데이트', updates], ['홈 읽을 만한 글', homeReads], ['노트', notes],
  ['잊지 말기 후보', todoCandidates, 'dismiss'], ['자료실', library, 'delete']];
for (const [name, open, other] of KEEPS) test(`W1 ${name} 폰 ${W}: 밀어 연 칸은 ${other ? '다른 줄' : '다시 들어옴'}의 늦은 답으로 목록이 새로 그려져도 같은 줄에 그대로`, async ({ page }) => {
  await page.setViewportSize({ width: W, height: H });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const s = await open(page), ends = s.list.locator('[data-row-swipe-act="end"]');
  // 답을 붙잡는 문: 열면 붙잡힌 것과 그 뒤 것이 모두 지나간다.
  let letGo, held = new Promise(ok => { letGo = ok; });
  const gate = () => page.route(u => u.origin === SB, async r => { await held; return r.fallback(); });
  if (other) {
    // 지킬 줄(s.row)이 아닌, 보이는 다른 줄 하나.
    const mine = await s.row.elementHandle();
    const rowSel = await s.list.evaluate(el => (el.matches('[data-row-swipe]') ? el : el.querySelector('[data-row-swipe]') || el.closest('[data-row-swipe]')).dataset.rowSwipeRow);
    const n = await s.list.locator(rowSel).evaluateAll((els, me) => els.findIndex(el => el.getClientRects().length && !el.contains(me) && !me.contains(el)), mine);
    await swipeOpen(s.list.locator(rowSel).nth(n), -50, ends.last());
    await gate();
    await touchTap(s.list.locator(`[data-row-swipe-key="${other}"]`));
    await expect(ends).toHaveCount(0);
  } else {
    const at = await page.evaluate(() => [window.KPTURouter.current, window.KPTURouter.sub]);
    await page.evaluate(v => window.KPTURouter.go(v, { source: 'delegated' }), at[0] === 'home' ? 'tasks' : 'home');
    await expect(s.row).toBeHidden();
    s.late?.();
    await gate();
    await page.evaluate(([v, sub]) => window.KPTURouter.go(v, { source: 'delegated', ...(sub ? { sub } : {}) }), at);
  }
  await swipeOpen(s.row, -50, ends.last());
  const was = await ends.evaluateAll(els => els.map(e => e.getAttribute('aria-label'))), old = await s.row.elementHandle();
  letGo();
  await expect.poll(() => old.evaluate(el => el.isConnected), '늦은 답으로 줄을 새로 그림').toBe(false);
  await expect.poll(() => ends.evaluateAll(els => els.map(e => e.getAttribute('aria-label')))).toEqual(was);
  await expect(s.row.locator('xpath=ancestor-or-self::*[contains(@class,"row-swipe-row")]')).toHaveCount(1);
  await expect(s.list.locator('.row-swipe-acts')).toHaveCount(1);
  expect(errors).toEqual([]);
});

// 요청 5553번: 고르기 막대는 줄을 밀지 않고 머리 자리에 겹쳐 서되, 그 줄의 [+]는 덮지 않는다.
test(`잊지 말기 후보 폰 ${W}: 첫 줄을 골라도 줄은 제자리이고 막대가 '후속 할 일' [+]를 덮지 않는다`, async ({ page }) => {
  await page.setViewportSize({ width: W, height: 860 });
  const s = await todoCandidates(page), add = page.locator('#mrdAddTask'); await expect(add).toBeVisible();
  const top = async () => Math.round((await laidOutBox(s.row)).y), was = await top();
  const cell = s.list.locator('[data-row-swipe-key="select"]').first(); await swipeOpen(s.row, W, cell); await touchTap(cell);
  await expect(s.picked).toBeVisible(); await expect.poll(top).toBe(was);

  expect(await add.evaluate(e => { const r = e.getBoundingClientRect(), at = [.1, .5, .9]; return at.every(x => at.every(y => e.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)))); }), '[+]가 그대로 눌린다').toBe(true);
  const r = await laidOutBox(s.picked); expect(r.y + r.height).toBeLessThanOrEqual(was + 1); expect(await s.picked.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});
