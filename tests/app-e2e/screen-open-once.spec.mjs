import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { enterLogin } from './helpers/login-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { start as startFiles } from './helpers/files-server.mjs';
import { makeState, fixture as orgNowFixture, openOrg } from '../org-now-e2e-fixture.mjs';
import { openHome } from './helpers/home-entry.mjs';

// RULE-한번에그리기(AGENTS.md 4절 '화면은 열 때 한 번에 최종 모양으로 그린다', docs/design/standard-interactions.md U1,
// 조사 docs/design/screen-open-once-audit.md): 메뉴로 화면을 열면, 화면이 처음 보인 순간의 머리 줄(메뉴·고르기 상자·단추·칸)
// 구성(개수·순서·폭)이 자료가 다 온 뒤에도 그대로여야 한다. 기본 모양을 먼저 그렸다가 서버 값이 와서 항목이 끼어들거나 덮이면 실패.
// 화면을 보인 뒤 매 그림(requestAnimationFrame)마다 머리 줄 모양을 적고, 조용해질 때까지 본 모양이 한 가지인지 확인한다.
// 늦는 서버를 흉내 내려고 그 화면 머리 줄을 정하는 읽기에 짧은 지연을 둔다(사업 관리: 조직·사업영역 읽기, 파일: 연결 상태).
// 새 화면·고친 화면은 아래 SCREENS 표에 한 줄 더한다. 이름·번호는 모두 지어낸 값이고 서버 쓰기는 없다(가짜 서버).

test.use({ timezoneId: 'Asia/Seoul' });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const ID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = { id: 'user-1', email: 'owner@example.org', user_metadata: { display_name: '관리자' } };
const workspace = { id: 'workspace-1', slug: 'team', name: '웹2' };
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW = '2026-10-06T01:00:00Z';
test.beforeEach(async ({page}) => { await page.clock.setFixedTime(new Date(PAGE_NOW)); });
const SLOW_MS = 600;
const wait = ms => new Promise(r => setTimeout(r, ms));

// ---------- 사업 관리 ----------
async function meetings(page, width) {
  const today = new Date(PAGE_NOW).toISOString();
  const meeting = (n, title, kind, area = null) => ({ id: ID(n), workspace_id: workspace.id, title, series_name: title, round_no: null, meeting_at: today, activity_kind: kind, created_by: user.id, notes: '', decisions: '', transcript_text: '', project_id: area });
  // 사업영역이 달린 보고가 있어야 [사업영역 ▾]가 보인다(사용자 화면과 같은 네 상자: 종류·사업영역·기간·보기).
  const spaces = [{ id: 'area-1', workspace_id: workspace.id, name: '합성 사업', description: null, parent_id: null, status: 'active', visibility: 'private', owner_id: user.id, sort_order: 10, created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:00Z', metadata: { project_system: 'v2', management_version: 2 } }];
  const rows = [meeting(901, '○○ 대표자 회의', 'meeting', 'area-1'), meeting(902, '□□ 실무 회의', 'meeting', 'area-1'), meeting(903, '◇◇ 결의대회', 'struggle')];
  await page.setViewportSize({ width, height: 860 });
  await installViewPrefsServer(page, null);
  await page.route(`${SB}/**`, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data ?? null) });
    if (path === '/auth/v1/token') return ok({ access_token: 'e2e-access', refresh_token: 'e2e-refresh', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user });
    if (path === '/auth/v1/user') return ok(user);
    if (path === '/functions/v1/google-calendar') return ok({ connected: false, enabled: false, selected: [], calendars: [], events: [], eventColors: {} });
    if (path.startsWith('/functions/v1/')) return ok({});
    if (path.startsWith('/rest/v1/rpc/')) return ok(null);
    if (path === '/rest/v1/app_workspace_members') return ok([{ workspace_id: workspace.id, user_id: user.id, role: 'owner', workspace, created_at: today }]);
    if (path === '/rest/v1/app_workspaces') return ok([workspace]);
    if (path === '/rest/v1/app_spaces' && req.method() === 'GET') return ok(spaces);
    if (path === '/rest/v1/app_meetings' && req.method() === 'GET') return ok(rows);
    // 사업영역 나무(연결할 곳)·보고 연결이 읽는 조직 목록: 늦는 서버.
    if (path === '/rest/v1/app_suborganizations') { await wait(SLOW_MS); return ok([]); }
    if (path === '/rest/v1/app_profiles') return ok([{ user_id: user.id, display_name: '관리자' }]);
    if (path.startsWith('/rest/v1/')) return ok([]);
    return ok({});
  });
  await page.goto(`${appOrigin}/app/?view=home`);
  await enterLogin(page);
  await signInWithSession(page, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 15000 });
  return {
    view: '#meetingsView',
    // 폰·폴드는 앱 머리 줄로 옮겨 가는 #reportTop([걸러 보기 칩]·단추), PC는 한 줄 상자. 어느 쪽이든 머리 줄 단추·고르기 상자 전체를 본다.
    head: '#reportTop :is(button,select), #reportFilterBar select',
    open: () => page.evaluate(() => window.KPTUDeferredFeatures.openView('meetings')),
    settled: () => expect(page.locator('#meetingList [data-mrd-meeting], #meetingList [data-meeting-kind], #meetingList [data-meeting-round], #bizWeekBox').first()).toBeVisible(),
  };
}

// ---------- 파일 ----------
async function files(page, width) {
  await startFiles(page, width);
  // 연결 상태(cloud-files status)를 늦게 준다 — 나무·출처 줄·칸 머리가 이 값으로 정해진다.
  await page.route(`${SB}/functions/v1/cloud-files`, async route => {
    let action = '';
    try { action = route.request().postDataJSON()?.action || ''; } catch { /* 본문 없음 */ }
    if (action === 'status') await wait(SLOW_MS);
    return route.fallback();
  });
  return {
    view: '#filesView',
    head: '#filesRoot .fx-top :is(button,select,[data-fx-srcs]), #filesRoot [data-fx-tree] > *',
    open: () => page.evaluate(() => window.KPTUDeferredFeatures.openView('files')),
    settled: () => expect(page.locator('#filesRoot [data-fx-tree] > *').first()).toBeVisible(),
  };
}

// ---------- 일정 ----------
// 구글 연결 상태(google-calendar status)를 늦게 준다. 연결 안 된 계정에서도 구글 칸이 저절로 열려 일정 줄이 밀리지 않는다(V89-CG1).
async function calendar(page, width) {
  const today = new Date(PAGE_NOW).toISOString();
  await page.setViewportSize({ width, height: 860 });
  await installViewPrefsServer(page, null);
  await page.route(`${SB}/**`, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data ?? null) });
    if (path === '/auth/v1/token') return ok({ access_token: 'e2e-access', refresh_token: 'e2e-refresh', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user });
    if (path === '/auth/v1/user') return ok(user);
    if (path === '/functions/v1/google-calendar') { await wait(SLOW_MS); return ok({ connected: false, enabled: false, selected: [], calendars: [], events: [], eventColors: {} }); }
    if (path.startsWith('/functions/v1/')) return ok({});
    if (path.startsWith('/rest/v1/rpc/')) return ok(null);
    if (path === '/rest/v1/app_workspace_members') return ok([{ workspace_id: workspace.id, user_id: user.id, role: 'owner', workspace, created_at: today }]);
    if (path === '/rest/v1/app_workspaces') return ok([workspace]);
    if (path === '/rest/v1/app_profiles') return ok([{ user_id: user.id, display_name: '관리자' }]);
    if (path.startsWith('/rest/v1/')) return ok([]);
    return ok({});
  });
  await page.goto(`${appOrigin}/app/?view=calendar`);
  await enterLogin(page);
  await signInWithSession(page, user.email);
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 15000 });
  return {
    view: '#calendarView',
    // 구글 칸·보기 줄 단추·일정 줄: 칸이 늦게 열리면 항목이 하나 끼고 일정 줄 자리가 밀린다.
    head: '#googleCalendarPanel, #calendarView .calendar-toolbar :is(button,select), #calendarWeek',
    open: () => page.evaluate(() => window.KPTUDeferredFeatures.openView('calendar')),
    settled: () => expect(page.locator('#calendarView .calendar-toolbar #newEventBtn')).toBeVisible(),
    // 일정 줄·일정 칸의 위 자리(구글 연결 상태가 오기 전·후가 같아야 한다).
    tops: ['#calendarView .calendar-toolbar', '#calendarWeek'],
  };
}

// ORGNOW ④(요청 4511): 조직 상세 맨 위 '지금' 문단. 저장된 문단이 있는 조직을 열면 머리(지금·정리한 날·정리 중 자리)·문장·펼침 줄이
// 자료(재료 읽기)가 다 온 뒤에도 처음 그린 그대로다. 저장된 것이 없는 모양(회색 줄→기록 없음/글)은 org-now.spec.mjs가 높이로 지킨다.
async function orgNow(page, width) {
  const st = makeState();
  await orgNowFixture(page, width, st);
  return {
    view: '#wdModal[data-org-id]', // 폰 창은 읽는 동안 로딩 모양이라, 조직 내용이 한 번에 그려진 뒤(data-org-id)부터 본다
    head: '#wdNow .wd-now-head > *, #wdNow [data-now-state], #wdNow [data-now-more] > summary',
    open: () => openOrg(page),
    settled: () => expect(page.locator('#wdNow [data-now-state]')).toBeVisible(),
  };
}
// ---------- 홈 ----------
// HOME-오늘한장 TODAY-1(설계 docs/design/today-sheet.md 3-4절, 점검표 RC5-01): 홈 '오늘 한 장' 줄(기억할 것·못 한 것·잊지 말기)과 일정 칸 머리.
// 기억할 것(업무·가족 기억 노트 읽기)을 늦게 준다. 다른 화면에 갔다가 메뉴로 홈에 다시 들어올 때도 줄 구성·폭이 처음 그린 그대로여야 한다.
// 처음 열 때(새로 불러오기)의 '한 번에 그리기'는 home-today-sheet.spec.mjs가 문서 처음부터 적어 지킨다.
async function home(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const P = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const remind = list => [{ id: ID(951), workspace_id: workspace.id, kind: 'note', title: '업무 노트', raw_text: '☐ 가짜 줄', doc: { v: 'ed1', doc: { type: 'doc', content: [P('☐ 가짜 줄')] } }, updated_at: '2026-10-03T00:00:00Z', ai_export_allowed: true, metadata: { [list]: true } }];
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async route => {
      const req = route.request(), q = new URL(req.url()).searchParams;
      if (req.method() !== 'GET') return route.fulfill({ json: [] });
      if (q.get('metadata->>work_list') === 'eq.true') { await wait(SLOW_MS); return route.fulfill({ json: remind('work_list') }); }
      if (q.get('metadata->>family_list') === 'eq.true') { await wait(SLOW_MS); return route.fulfill({ json: [] }); }
      return route.fulfill({ json: [] });
    });
  } });
  await expect(page.locator('#journalRoot [data-today-sheet] [data-sheet-row="remind"]')).toBeVisible();
  await page.evaluate(() => window.KPTURouter.go('calendar'));
  await expect(page.locator('#calendarView')).toBeVisible();
  return {
    view: '#homeView',
    head: '#journalRoot [data-journal-schedule] .journal-schedule-head > *, #journalRoot [data-today-sheet] > *',
    open: () => page.evaluate(() => window.KPTURouter.go('home')),
    settled: () => expect(page.locator('#journalRoot [data-today-sheet] [data-sheet-row="missed"]')).toBeVisible(),
  };
}

const SCREENS = [
  ['조직 상세 지금 문단', orgNow, [1280, 412]],
  ['사업 관리', meetings, [1280, 390]],
  ['파일', files, [1280, 884]],
  ['일정(구글 연결 상태가 늦게 옴)', calendar, [1280, 390]],
  ['홈(기억할 것이 늦게 옴)', home, [1280, 884, 412]],
];

// 화면을 보인 뒤 매 그림마다 머리 줄 모양(보이는 항목의 이름·순서·폭)을 적는다. 화면이 안 보이는 동안은 적지 않는다.
// 머리 줄 선택자는 문서 전체에서 찾는다(폰은 화면 머리 줄이 앱 머리 줄로 옮겨 간다).
function record(page, view, head, tops = []) {
  return page.evaluate(([viewSel, headSel, topSels]) => {
    const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const name = e => e.id || e.getAttribute('aria-label') || [...e.attributes].find(a => a.name.startsWith('data-'))?.name || e.className || e.tagName;
    const sig = () => {
      const app = document.querySelector('#appView'), v = document.querySelector(viewSel);
      if (!shown(app) || !shown(v) || v.classList.contains('hidden')) return null;
      return [...document.querySelectorAll(headSel)].filter(shown).map(e => `${name(e)}:${Math.round(e.getBoundingClientRect().width)}`).join(' | ');
    };
    const rec = window.__screenOpenRec = { seen: [], tops: [], last: performance.now(), stop: false };
    // 그림 차례(requestAnimationFrame) 바로 뒤 일(setTimeout 0)에서 잰다 — 그 차례의 배치 계산·ResizeObserver 맞춤까지 끝나 실제로 화면에 그려진 모양.
    // (requestAnimationFrame 안에서 바로 재면 ResizeObserver가 고치기 전, 그려지지 않는 중간 모양을 볼 수 있다.)
    const tick = () => {
      if (rec.stop) return;
      const s = sig();
      if (s !== null && rec.seen[rec.seen.length - 1] !== s) { rec.seen.push(s); rec.last = performance.now(); }
      if (s !== null && topSels.length) {
        const t = topSels.map(q => { const e = document.querySelector(q); return e && e.getClientRects().length ? Math.round(e.getBoundingClientRect().top * 100) / 100 : null; }).join('|');
        if (rec.tops[rec.tops.length - 1] !== t) rec.tops.push(t);
      }
      requestAnimationFrame(() => setTimeout(tick, 0));
    };
    requestAnimationFrame(() => setTimeout(tick, 0));
  }, [view, head, tops]);
}

for (const [label, setup, widths] of SCREENS) {
  for (const width of widths) {
    test(`U1 ${label} ${width}: 화면을 열면 머리 줄 메뉴·고르기 상자 구성이 처음 그린 그대로다(개수·순서·폭)`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const s = await setup(page, width);
      await record(page, s.view, s.head, s.tops);
      await s.open();
      await expect(page.locator(s.view)).toBeVisible({ timeout: 15000 });
      await s.settled();
      // 늦는 읽기(SLOW_MS)가 끝나고 1.5초 동안 바뀌지 않을 때까지 본다.
      await expect.poll(() => page.evaluate(() => { const r = window.__screenOpenRec; return r.seen.length > 0 && performance.now() - r.last > 1500; }), { timeout: 15000 }).toBe(true);
      const seen = await page.evaluate(() => { const r = window.__screenOpenRec; r.stop = true; return r.seen; });
      expect(seen.length, `처음 보인 모양 뒤 바뀐 모양:\n${seen.join('\n')}`).toBe(1);
      expect(seen[0]).not.toBe('');
      // 일정: 연결 상태가 온 뒤에도 구글 칸은 닫힌 채이고 일정 줄·일정 칸 자리가 처음 그대로다.
      if (s.tops) {
        expect(await page.locator('#googleCalendarPanel').evaluate(el => el.hidden), '구글 칸은 저절로 열리지 않는다').toBe(true);
        const tops = await page.evaluate(() => window.__screenOpenRec.tops);
        expect(tops.length, `일정 줄 자리가 바뀐 기록:\n${tops.join('\n')}`).toBe(1);
      }
      expect(errors).toEqual([]);
    });
  }
}
