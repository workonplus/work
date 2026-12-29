// FORGETWORK ④-b(요청 4411, 설계 docs/design/forget-work-repurpose.md 4절): 아침 예약(slot=morning)이 '다가오는 것'(내일 업무 일정 준비·곧 기한 할 일)을
// 기기 주인 자기 Google 연결로 읽어 폰 알림으로 보낸다: 내일 업무 일정(종류 morning) 한 통 + 할 일 기한 지남·오늘·내일(종류 task_due, 요청 #4504) 한 통.
// 사용자 결정(12/14): 하루 전 아침·업무 달력만·반복/하루 종일 빼기·일정 제목까지 보이기.
// 네트워크 없음, 모두 지어낸 값(가상 이름만).
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
const H = await import('../../supabase/functions/phone-push/handler.ts');
const U = await import('../../supabase/functions/phone-push/upcoming.ts');
const M = await import('../../app/forget-upcoming-model.mjs');
const RC = await import('../../app/report-calendar.mjs');

const SB = 'https://synthetic.supabase.test', SERVICE = 'synthetic-service-role-key', SECRET = 'synthetic-phone-push-cron-secret-0123456789';
const WS = 'a0000000-0000-4000-8000-000000000001', WS2 = 'a0000000-0000-4000-8000-000000000002';
const USER = 'b0000000-0000-4000-8000-000000000001', USER2 = 'b0000000-0000-4000-8000-000000000002';
const FN = 'https://synthetic.supabase.test/functions/v1/phone-push';
const {privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const SA = JSON.stringify({type: 'service_account', project_id: 'web2-phone-test', client_email: 'push-sender@web2-phone-test.iam.gserviceaccount.com', private_key: privateKey.export({type: 'pkcs8', format: 'pem'})});
const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});

const MORNING = Date.parse('2026-12-16T23:03:00Z'); // 12/17 08:03 KST → 내일 = 12/18
const TOMORROW = '2026-12-18';
const at = (day, hm) => `${day}T${hm}:00+09:00`;
const CALS = [{id: 'cal-work', summary: '업무 달력'}, {id: 'cal-home', summary: '집'}, {id: 'me@example.test', summary: '나', primary: true}];
const EVENTS = {
  'cal-work': [
    {id: 'ev-b', summary: '가상공사 3차 본교섭', start: {dateTime: at(TOMORROW, '14:00')}},
    {id: 'ev-a', summary: '가상지부 간담회', start: {dateTime: at(TOMORROW, '10:00')}},
    {id: 'ev-allday', summary: '하루 종일', start: {date: TOMORROW}},
    {id: 'ev-rec_20261218', summary: '주간 회의', recurringEventId: 'ev-rec', start: {dateTime: at(TOMORROW, '09:00')}},
    {id: 'ev-cancel', summary: '취소됨', status: 'cancelled', start: {dateTime: at(TOMORROW, '11:00')}},
    {id: 'ev-off', summary: '알림 끈 일정', start: {dateTime: at(TOMORROW, '16:00')}},
    {id: 'ev-late', summary: '모레 일정', start: {dateTime: at('2026-12-19', '00:30')}},
  ],
  'cal-home': [{id: 'ev-home', summary: '집 일정', start: {dateTime: at(TOMORROW, '08:00')}}],
};
const TASKS = [
  {id: 't-old', title: '가상 비교표', due: `${TOMORROW}T00:00:00.000Z`, updated: '2026-12-10T01:00:00Z', status: 'needsAction'},
  {id: 't-new', title: '방금 만든 할 일', due: `${TOMORROW}T00:00:00.000Z`, updated: '2026-12-16T01:00:00Z', status: 'needsAction'},
  {id: 't-other', title: '모레 기한', due: '2026-12-19T00:00:00.000Z', updated: '2026-12-01T01:00:00Z', status: 'needsAction'},
];
const OFF_MARK = `o:${U.idKey('ev-off')}:${TOMORROW}`;

function harness({now = MORNING, prefs = null, view = {report_calendar: '업무 달력', upcoming_done: [OFF_MARK]}, log = [], tasks = TASKS, taskPages = null, conn = true, google = {}, fcm = true, two = false} = {}) {
  const state = {log: structuredClone(log), fcm: [], rest: [], google: []};
  const fetcher = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET', headers = new Headers(init.headers);
    if (u.origin === 'https://oauth2.googleapis.com') {
      const p = new URLSearchParams(init.body || '');
      if (p.get('grant_type') === 'refresh_token' && google.refresh) { state.google.push({refresh: p.get('refresh_token')}); return google.refresh(); }
      if (p.get('grant_type') === 'refresh_token') { state.google.push({refresh: p.get('refresh_token')}); return reply(200, {access_token: 'ya29.user-' + p.get('refresh_token')}); }
      return reply(200, {access_token: 'ya29.synthetic'});
    }
    if (u.origin === 'https://fcm.googleapis.com') { state.fcm.push(JSON.parse(init.body)); return reply(200, {name: 'projects/x/messages/1'}); }
    if (u.origin === 'https://www.googleapis.com' || u.origin === 'https://tasks.googleapis.com') {
      const tok = headers.get('authorization');
      state.google.push({path: u.pathname, tok, q: Object.fromEntries(u.searchParams)});
      const forbidden = google.forbid?.(u.hostname);
      if (forbidden) return reply(403, forbidden);
      if (google.fail && tok?.includes(google.fail)) return reply(500, {});
      if (google.calendarDown && u.origin === 'https://www.googleapis.com') return reply(500, {});
      if (google.tasksDown && u.origin === 'https://tasks.googleapis.com') return reply(500, {});
      if (google.tasksBlip && u.origin === 'https://tasks.googleapis.com') { google.tasksBlip = false; return reply(503, {}); }
      if (u.pathname.endsWith('/calendarList')) return reply(200, {items: CALS});
      const m = /^\/calendar\/v3\/calendars\/([^/]+)\/events$/.exec(u.pathname);
      if (m) return reply(200, {items: EVENTS[decodeURIComponent(m[1])] ?? []});
      if (u.pathname === '/tasks/v1/lists/@default/tasks' || u.pathname === '/tasks/v1/lists/%40default/tasks') {
        assert.equal(method, 'GET', '할 일에는 쓰지 않는다');
        if (!taskPages) return reply(200, {items: tasks});
        const n = Number(u.searchParams.get('pageToken') || 0);
        return reply(200, {items: taskPages[n], ...(n + 1 < taskPages.length ? {nextPageToken: String(n + 1)} : {})});
      }
      throw new Error('unexpected google ' + u.pathname);
    }
    assert.equal(u.origin, SB);
    assert.equal(headers.get('authorization'), 'Bearer ' + SERVICE);
    const table = u.pathname.slice('/rest/v1/'.length), q = u.searchParams, body = init.body ? JSON.parse(init.body) : undefined;
    state.rest.push({method, table, select: q.get('select'), q: u.search});
    const eq = k => q.get(k)?.startsWith('eq.') ? decodeURIComponent(q.get(k).slice(3)) : null;
    const pick = k => { const raw = q.get(k); return raw === null ? null : raw.startsWith('in.(') ? raw.slice(4, -1).split(',').map(s => s.replace(/^"|"$/g, '')) : [decodeURIComponent(raw.replace(/^eq\./, ''))]; };
    const match = r => ['workspace_id', 'kind', 'ref_key', 'day', 'status'].every(k => { const want = pick(k); return !want || want.includes(r[k]); });
    if (table === 'app_push_log' && method === 'DELETE') { if (!q.get('sent_at')) state.log = state.log.filter(r => !match(r)); return reply(200, []); }
    if (table === 'app_push_log' && method === 'GET') return reply(200, state.log.filter(match));
    if (table === 'app_push_log' && method === 'POST') {
      for (const k of Object.keys(body)) assert.ok(['workspace_id', 'kind', 'ref_key', 'day', 'status'].includes(k), '기록에는 제목·개수가 없다: ' + k);
      const same = state.log.findIndex(r => ['workspace_id', 'kind', 'ref_key', 'day'].every(k => r[k] === body[k]));
      if (same >= 0) state.log[same] = {...state.log[same], ...body}; else state.log.push(body);
      return reply(201);
    }
    if (table === 'app_push_devices' && method === 'GET') {
      const all = [{id: 'c0000000-0000-4000-8000-0000000000a1', workspace_id: WS, fcm_token: 'devTokenAAAA_bbbb:cccc-000111'},
        ...(two ? [{id: 'c0000000-0000-4000-8000-0000000000a2', workspace_id: WS2, fcm_token: 'devTokenBBBB_cccc:dddd-222333'}] : [])];
      const ws = eq('workspace_id'); return reply(200, ws ? all.filter(d => d.workspace_id === ws) : all);
    }
    if (table === 'app_workspace_members') { const ws = eq('workspace_id'); return reply(200, ws === WS ? [{user_id: USER}] : ws === WS2 ? [{user_id: USER2}] : []); }
    if (table === 'app_profiles') {
      assert.equal(method, 'GET');
      if (q.get('select') !== 'notify_prefs') assert.equal(q.get('select'), 'notify_prefs,report_calendar:view_prefs->report_calendar,upcoming_done:view_prefs->upcoming_done', '화면 기억은 두 칸만');
      return reply(200, [{notify_prefs: prefs, report_calendar: view.report_calendar, upcoming_done: view.upcoming_done}]);
    }
    if (table === 'app_google_calendar_connections') {
      assert.equal(method, 'GET', '연결 행에는 쓰지 않는다');
      const uid = eq('user_id');
      assert.ok(uid === USER || uid === USER2, '기기 주인 자기 연결만');
      if (!conn) return reply(200, []);
      return reply(200, [{user_id: uid, calendar_ids: ['cal-work', 'cal-home'], access_token: null, refresh_token: 'rt-' + uid.slice(-2), token_expires_at: null}]);
    }
    if (table === H.FAMILY_TABLE || table === 'app_notes') return reply(200, []); // 15분 예약의 다른 갈래(이 시험의 대상 아님)
    if (table.startsWith('rpc/')) return reply(200, null);
    if (table === 'public_policy_drive_config') return reply(200, [{google_client_id: 'cid', google_client_secret: 'csecret'}]);
    throw new Error('unexpected ' + method + ' ' + table);
  };
  const env = n => ({SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: SERVICE, PHONE_PUSH_CRON_SECRET: SECRET, ...(fcm ? {FCM_SERVICE_ACCOUNT_JSON: SA} : {})})[n];
  const logs = [];
  const handler = H.createPhonePushHandler({env, fetch: fetcher, now: () => now, log: (code, d) => logs.push({code, ...(d ?? {})})});
  const cron = (slot = 'morning') => handler(new Request(`${FN}?action=run&slot=${slot}`, {method: 'POST', headers: {'Content-Type': 'application/json', 'x-phone-push-cron-secret': SECRET}, body: '{}'}));
  return {cron, state, logs};
}
const push = (h, kind) => h.state.fcm.map(f => f.message.data).filter(d => d.kind === kind);
const task = (id, due, title, more = {}) => ({id, title, due: `${due}T00:00:00.000Z`, updated: '2026-12-01T01:00:00Z', status: 'needsAction', ...more});
const TODAY = '2026-12-17';

test('아침: 업무 달력의 내일 일정(반복·하루 종일·취소·알림 끔 뺌) 한 통 + 할 일 기한 한 통, 기록은 종류·열쇠·상태만', async () => {
  const h = harness();
  const out = await (await h.cron()).json();
  assert.equal(out.sent, 2);
  assert.deepEqual(out.morning, {sent: 2, held: 0, off: 0, none: 0, failed: 0});
  assert.equal(h.state.fcm.length, 2);
  assert.ok(h.state.fcm.every(f => f.message.token === 'devTokenAAAA_bbbb:cccc-000111'));
  const [ev] = push(h, 'morning');
  assert.equal(ev.title, '내일 10:00 가상지부 간담회 외 1', '사용자 결정: 일정 제목까지 보이기');
  assert.equal(ev.open, `/work/app/?view=basket&pane=todo&notice=morning.${encodeURIComponent('up:2026-12-17')}`);
  assert.equal(ev.body, undefined, '본문 없음');
  assert.doesNotMatch(ev.title, /가상 비교표|집 일정|주간 회의|하루 종일|알림 끈 일정/, '다른 달력·뺀 일정·할 일은 싣지 않음');
  const [due] = push(h, 'task_due');
  assert.equal(due.title, '내일 2: 가상 비교표, 방금 만든 할 일', '내일 마감은 언제 만들었든 모두');
  assert.equal(due.body, undefined, '본문 없음(폰 앱이 이 종류의 본문을 그리지 않음)');
  assert.deepEqual(h.state.log.map(l => [l.workspace_id, l.kind, l.ref_key, l.day, l.status]),
    [[WS, 'morning', 'up:2026-12-17', TODAY, 'sent'], [WS, 'task_due', 'td:2026-12-17', TODAY, 'sent']]);
  assert.doesNotMatch(JSON.stringify(out) + JSON.stringify(h.logs) + JSON.stringify(h.state.log), /가상|간담회|방금|ya29|rt-/, '응답·로그·기록에 제목·토큰 없음');
  // 읽기: 업무 달력 하나만, 내일 하루 창, 그 사람 토큰.
  const evReads = h.state.google.filter(g => g.path?.includes('/events'));
  assert.deepEqual(evReads.map(g => decodeURIComponent(g.path.split('/')[4])), ['cal-work']);
  assert.equal(evReads[0].q.timeMin, '2026-12-17T15:00:00.000Z');
  assert.equal(evReads[0].q.timeMax, '2026-12-18T15:00:00.000Z');
  assert.equal(evReads[0].q.singleEvents, 'true');
  const [taskRead] = h.state.google.filter(g => g.path?.startsWith('/tasks/'));
  assert.equal(taskRead.q.dueMin, undefined, '아래쪽 경계 없음 = 기한 지난 것 전부');
  assert.equal(taskRead.q.showCompleted, 'false');
  assert.ok(h.state.google.filter(g => g.path).every(g => g.tok === 'Bearer ya29.user-rt-01'), '기기 주인 자기 연결 토큰만');
  assert.ok(h.state.rest.every(r => !(r.table === 'app_google_calendar_connections' && r.method !== 'GET')), '연결 행에 다시 쓰지 않음');
});

test('#4504 기한 지난 것·오늘·내일을 묶고, 많으면 위 몇 개 + 외 n개. 여럿이면 할 일 화면이 열린다', async () => {
  const h = harness({tasks: [
    task('t-tom', TOMORROW, '내일 자료'), task('t-day', TODAY, '오늘 회신'), task('t-late1', '2026-12-15', '이틀 지난 정리'),
    task('t-late2', '2026-10-01', '오래 지난 비교표'), task('t-far', '2026-12-19', '모레 것'), {id: 't-none', title: '기한 없음', status: 'needsAction'},
    task('t-done', '2026-12-16', '끝낸 것', {status: 'completed'}), task('t-del', '2026-12-16', '지운 것', {deleted: true}),
  ]});
  await h.cron();
  const [due] = push(h, 'task_due');
  assert.equal(due.title, '기한 지남 2 · 오늘 1 · 내일 1: 오래 지난 비교표, 이틀 지난 정리, 오늘 회신 외 1개');
  assert.equal(due.open, `/work/app/?view=tasks&notice=task_due.${encodeURIComponent('td:2026-12-17')}`);
});

test('#4504 하나뿐이면 그 할 일이 바로 열린다(주소에 넣을 수 없는 id면 할 일 화면)', async () => {
  for (const [day, title] of [['2026-12-10', '기한 지남 · 가상 회신'], [TODAY, '오늘 마감 · 가상 회신'], [TOMORROW, '내일 마감 · 가상 회신']]) {
    const h = harness({tasks: [task('MTIz_ab-9', day, '가상\n회신')]});
    await h.cron();
    const [due] = push(h, 'task_due');
    assert.equal(due.title, title);
    assert.equal(due.open, `/work/app/?view=tasks&task=MTIz_ab-9&notice=task_due.${encodeURIComponent('td:2026-12-17')}`);
  }
  const odd = harness({tasks: [task('a&view=home', TODAY, 'x')]});
  await odd.cron();
  assert.doesNotMatch(push(odd, 'task_due')[0].open, /task=|home/);
});

test('#4504 끝낼 때까지 다음 날 아침에도 들어가고, 끝내면 빠진다', async () => {
  const late = task('t-late', '2026-12-10', '밀린 것'), DAY2 = MORNING + 86400000;
  const one = harness({tasks: [late]});
  await one.cron();
  const two = harness({tasks: [late], now: DAY2, log: one.state.log});
  await two.cron();
  assert.equal(push(two, 'task_due')[0].title, '기한 지남 · 밀린 것', '어제 보낸 기록이 있어도 오늘 다시');
  assert.deepEqual(two.state.log.filter(l => l.kind === 'task_due').map(l => l.ref_key), ['td:2026-12-17', 'td:2026-12-18']);
  const three = harness({tasks: [{...late, status: 'completed'}], now: DAY2, log: one.state.log});
  await three.cron();
  assert.equal(push(three, 'task_due').length, 0);
});

test('#4504 할 일이 100개를 넘어도 이어 읽는다', async () => {
  const pages = [Array.from({length: 100}, (_, i) => task('p' + i, '2026-12-01', '가 ' + String(i).padStart(3, '0'))), [task('last', TODAY, '오늘 것')]];
  const h = harness({taskPages: pages});
  await h.cron();
  assert.equal(push(h, 'task_due')[0].title, '기한 지남 100 · 오늘 1: 가 000, 가 001, 가 002 외 98개');
});

test('업무 달력 이름이 없으면 고른 달력 전부(화면과 같은 규칙)', async () => {
  const h = harness({view: {report_calendar: null, upcoming_done: null}});
  await h.cron();
  assert.equal(push(h, 'morning')[0].title, '내일 08:00 집 일정 외 3');
});

test('하루 한 번: 같은 날 다시 돌면 Google도 안 읽고 안 보낸다', async () => {
  const h = harness();
  await h.cron();
  const again = harness({log: h.state.log});
  await again.cron();
  assert.equal(again.state.fcm.length, 0);
  assert.equal(again.state.google.length, 0);
});

test('종류마다 따로 끈다: 끈 종류의 재료는 읽지 않고, 둘 다 끄면 Google을 읽지 않는다', async () => {
  const noDue = harness({prefs: {kinds: {task_due: false}}});
  const a = await (await noDue.cron()).json();
  assert.deepEqual(a.morning, {sent: 1, held: 0, off: 1, none: 0, failed: 0});
  assert.deepEqual(noDue.state.fcm.map(f => f.message.data.kind), ['morning']);
  assert.ok(!noDue.state.google.some(g => g.path?.startsWith('/tasks/')));
  const noMorning = harness({prefs: {kinds: {morning: false}}});
  await noMorning.cron();
  assert.deepEqual(noMorning.state.fcm.map(f => f.message.data.kind), ['task_due']);
  assert.ok(!noMorning.state.google.some(g => g.path?.startsWith('/calendar/')));
  const off = harness({prefs: {kinds: {morning: false, task_due: false}}});
  const o = await (await off.cron()).json();
  assert.equal(o.morning.off, 2); assert.equal(off.state.fcm.length, 0); assert.equal(off.state.google.length, 0); assert.equal(off.state.log.length, 0);
});

test('조용한 시간이면 보류만 적고, 끝난 뒤 첫 15분 예약이 그때 자료로 한 번 보낸다', async () => {
  const prefs = {quiet: {from: '22:00', to: '09:00'}}, at0804 = MORNING + 60000, at0904 = Date.parse('2026-12-17T00:04:00Z');
  const h = harness({prefs});
  await h.cron();
  assert.equal(h.state.fcm.length, 0);
  assert.deepEqual(h.state.log.map(l => [l.kind, l.status]), [['morning', 'held_quiet'], ['task_due', 'held_quiet']]);
  const still = harness({prefs, now: at0804, log: h.state.log});
  await still.cron('quarter');
  assert.equal(still.state.fcm.length, 0); assert.equal(still.state.google.length, 0, '아직 조용한 시간이면 Google을 읽지 않는다');
  const after = harness({prefs, now: at0904, log: h.state.log, tasks: [TASKS[0]]});
  const out = await (await after.cron('quarter')).json();
  assert.equal(out.morning.sent, 2); assert.equal(out.sent, 2);
  assert.equal(push(after, 'task_due')[0].title, '내일 마감 · 가상 비교표', '그사이 끝낸 할 일은 빠진다');
  assert.deepEqual(after.state.log.map(l => [l.kind, l.status]), [['morning', 'sent'], ['task_due', 'sent']]);
  const next = harness({prefs, now: at0904 + 900000, log: after.state.log});
  await next.cron('quarter');
  assert.equal(next.state.fcm.length, 0); assert.equal(next.state.google.length, 0);
});

test('보류한 사이 다 끝냈으면 보류 줄을 지우고, 껐으면 끔으로 닫는다(15분마다 다시 읽지 않음)', async () => {
  const at0904 = Date.parse('2026-12-17T00:04:00Z');
  const heldRow = {workspace_id: WS, kind: 'task_due', ref_key: 'td:2026-12-17', day: TODAY, status: 'held_quiet'};
  const done = harness({now: at0904, log: [heldRow], tasks: []});
  await done.cron('quarter');
  assert.equal(done.state.fcm.length, 0); assert.deepEqual(done.state.log, []);
  const off = harness({now: at0904, log: [heldRow], prefs: {kinds: {task_due: false}}});
  await off.cron('quarter');
  assert.deepEqual(off.state.log.map(l => l.status), ['skipped_off']); assert.equal(off.state.google.length, 0);
});

test('보류한 것이 없으면 15분 예약은 Google 연결을 읽지 않는다', async () => {
  const h = harness({now: Date.parse('2026-12-17T00:04:00Z')});
  await h.cron('quarter');
  assert.equal(h.state.google.length, 0); assert.ok(h.state.rest.every(r => r.table !== 'app_google_calendar_connections'));
});

test('Google을 잇지 않았거나 줄이 없으면 보내지도 적지도 않는다', async () => {
  const none = harness({conn: false});
  const n = await (await none.cron()).json();
  assert.equal(n.morning.none, 1); assert.equal(none.state.fcm.length, 0); assert.equal(none.state.log.length, 0);
  const empty = harness({now: Date.parse('2026-12-20T23:03:00Z'), tasks: [task('t', '2026-12-30', '먼 것')]});
  const e = await (await empty.cron()).json();
  assert.equal(e.morning.none, 2); assert.equal(empty.state.fcm.length, 0); assert.equal(empty.state.log.length, 0);
});

test('한 작업공간의 Google 읽기가 실패해도 다음 작업공간은 보낸다(로그는 단계 코드만)', async () => {
  const h = harness({two: true, google: {fail: 'rt-01'}});
  const out = await (await h.cron()).json();
  assert.equal(out.morning.failed, 2); assert.equal(out.morning.sent, 2);
  assert.ok(h.state.fcm.length === 2 && h.state.fcm.every(f => f.message.token === 'devTokenBBBB_cccc:dddd-222333'));
  assert.deepEqual(h.logs, Array(2).fill({code: 'morning_push_failed', stage: 'google_failed'}));
});

test('달력을 못 읽어도 할 일 알림은 가고, 할 일을 못 읽어도 일정 알림은 간다. 잠깐 끊긴 것은 한 번 더 읽는다', async () => {
  const cal = harness({google: {calendarDown: true}});
  await cal.cron();
  assert.deepEqual(cal.state.fcm.map(f => f.message.data.kind), ['task_due']);
  const tasks = harness({google: {tasksDown: true}});
  const out = await (await tasks.cron()).json();
  assert.deepEqual(tasks.state.fcm.map(f => f.message.data.kind), ['morning']);
  assert.equal(out.morning.failed, 1); assert.equal(tasks.logs.length, 1, '못 읽은 것은 조용히 넘기지 않고 단계 코드를 남긴다');
  const blip = harness({google: {tasksBlip: true}});
  await blip.cron();
  assert.equal(push(blip, 'task_due').length, 1);
});

test('FCM 비밀값이 없으면 아침 예약은 아무것도 읽지 않는다. 다른 예약은 아침 알림을 보내지 않는다', async () => {
  const h = harness({fcm: false});
  await h.cron();
  assert.equal(h.state.google.length, 0); assert.ok(h.state.rest.every(r => r.table !== 'app_google_calendar_connections'));
  const ev = harness();
  await ev.cron('evening').catch(() => {});
  assert.ok(ev.state.rest.every(r => r.table !== 'app_google_calendar_connections'), '저녁 예약은 Google 연결을 읽지 않음');
});

test('화면 규칙(app/forget-upcoming-model.mjs)과 같은 열쇠·달력 이름·일정 판정', () => {
  for (const id of ['ev-a', 'abc_20261218T010000Z', '가상', '']) assert.equal(U.idKey(id), M.idKey(id));
  assert.equal(U.calendarKey('  업무   달력 '), RC.calendarKey('  업무   달력 '));
  assert.ok(U.isMarked([M.doneKey('d', 'ev-a', TOMORROW)], 'ev-a', TOMORROW), '화면이 남긴 [준비됨] 열쇠를 서버가 알아봄');
  const now = new Date(MORNING);
  // 일정: 화면 모양(google-calendar normEvent)으로 바꿔 같은 일정을 고르는지.
  const norm = EVENTS['cal-work'].map(e => ({id: e.id, title: e.summary, start: e.start.dateTime || e.start.date, allDay: !!e.start.date, recurring: !!e.recurringEventId, status: e.status, calendarName: '업무 달력'}));
  const screen = M.prepEvents(norm, {now, calName: '업무 달력', marks: [OFF_MARK]}).filter(x => x.day === TOMORROW).map(x => x.id);
  assert.deepEqual(U.prepEvents(EVENTS['cal-work'], TOMORROW, U.readMarks([OFF_MARK], TODAY)).map(x => x.id), screen);
});

test('제목 한 줄: 긴 이름은 자르고, 여럿이면 외 n개가 잘리지 않게 80자 안', async () => {
  const F = await import('../../supabase/functions/_shared/fcm-send.ts');
  assert.equal(U.morningTitle([]), null);
  const long = '가'.repeat(60);
  assert.equal(U.morningTitle([{id: 'x', at: Date.parse(at(TOMORROW, '09:05')), title: long}]), `내일 09:05 ${'가'.repeat(39)}…`);
  assert.equal(U.dueTitle(U.dueTasks([], TODAY)), null);
  const many = U.dueTasks([...Array(150)].map((_, i) => task('i' + i, ['2026-12-01', TODAY, TOMORROW][i % 3], long)), TODAY);
  const line = U.dueTitle(many);
  assert.match(line, /^기한 지남 50 · 오늘 50 · 내일 50: .* 외 \d+개$/);
  assert.ok([...line].length <= U.DUE_LINE_MAX);
  assert.equal(F.titleMax('task_due'), U.DUE_LINE_MAX); assert.equal(F.titleMax('morning'), F.TITLE_MAX);
  assert.equal(F.fcmData({kind: 'task_due', title: line, open: '/work/app/', urgent: true}).title, line, '보낼 때도 잘리지 않는다');
  assert.deepEqual(U.pickCalendars(CALS, ['primary', 'cal-work'], '나'), ['primary']);
  assert.deepEqual(U.pickCalendars(CALS, null, ''), ['primary']);
});

test('최근 알림 목록은 할 일 id 없이 할 일 화면으로 간다', async () => {
  const D = await import('../../supabase/functions/phone-push/done-items.ts');
  assert.equal(D.openPath('task_due', 'td:2026-12-17'), '/work/app/?view=tasks&notice=task_due.td%3A2026-12-17');
  assert.equal(D.openPath('morning', 'up:x', 'abc'), '/work/app/?view=basket&pane=todo&notice=morning.up%3Ax', '할 일 기한만 id를 붙인다');
});

// 구글 연결이 끊긴 날(다시 연결해야 풀림): 말없이 멈추지 않고 하루 한 번만 알린다. 잠깐의 오류·끈 사람에게는 보내지 않는다.
const BROKEN = {refresh: () => reply(400, {error: 'invalid_grant'})};
const LINK_ROW = [WS, 'task_due', 'gl:2026-12-17', TODAY, 'sent'];
const rows = h => h.state.log.map(l => [l.workspace_id, l.kind, l.ref_key, l.day, l.status]);

test('연결 끊김: 한 통만, 누르면 다시 연결이 있는 할 일 화면. 같은 날 다시 돌아도 한 번, 다음 날은 다시', async () => {
  const h = harness({google: BROKEN});
  const out = await (await h.cron()).json();
  assert.deepEqual(h.state.fcm.map(f => [f.message.data.kind, f.message.data.title]), [['task_due', '구글 연결이 끊겨 일정·할 일 알림이 멈췄어요. 다시 연결해 주세요']]);
  assert.equal(h.state.fcm[0].message.data.open, `/work/app/?view=tasks&notice=task_due.${encodeURIComponent('gl:2026-12-17')}`);
  assert.equal(out.sent, 1);
  assert.deepEqual(rows(h), [LINK_ROW]);
  const again = harness({google: BROKEN, log: h.state.log});
  await again.cron();
  assert.equal(again.state.fcm.length, 0, '하루 한 번');
  const next = harness({google: BROKEN, log: h.state.log, now: MORNING + 86400000});
  await next.cron();
  assert.equal(next.state.fcm.length, 1);
});

test('연결 끊김: 잠깐의 오류(5xx·연결 실패)와 앱 값 문제(invalid_client)는 보내지도 적지도 않는다', async () => {
  for (const refresh of [() => reply(503, {}), () => { throw new Error('net'); }, () => reply(401, {error: 'invalid_client'}), () => reply(429, {error: 'rate'})]) {
    const h = harness({google: {refresh}});
    const out = await (await h.cron()).json();
    assert.equal(out.morning.failed, 1); assert.equal(h.state.fcm.length, 0); assert.equal(h.state.log.length, 0);
  }
});

test('연결 끊김: 끈 종류로는 안 보낸다(하나만 켰으면 그 종류로, 둘 다 끄면 없음). 한 번도 연결 안 한 사람도 없음', async () => {
  const one = harness({google: BROKEN, prefs: {kinds: {task_due: false}}});
  await one.cron();
  assert.deepEqual(one.state.fcm.map(f => f.message.data.kind), ['morning']);
  assert.match(one.state.fcm[0].message.data.title, /다시 연결해 주세요$/, '40자 안이라 잘리지 않는다');
  assert.match(one.state.fcm[0].message.data.open, /view=tasks/);
  const off = harness({google: BROKEN, prefs: {kinds: {morning: false, task_due: false}}});
  await off.cron();
  assert.equal(off.state.fcm.length, 0); assert.equal(off.state.log.length, 0);
  const none = harness({google: BROKEN, conn: false});
  await none.cron();
  assert.equal(none.state.fcm.length, 0);
});

test('연결 끊김: 조용한 시간이면 보류했다가 끝난 뒤 한 번. 알린 뒤에는 15분마다 다시 읽지 않고, 그사이 다시 연결했으면 원래 알림이 간다', async () => {
  const prefs = {quiet: {from: '22:00', to: '09:00'}}, at0904 = Date.parse('2026-12-17T00:04:00Z');
  const h = harness({prefs, google: BROKEN});
  await h.cron();
  assert.equal(h.state.fcm.length, 0);
  assert.deepEqual(h.state.log.map(l => [l.kind, l.status]), [['morning', 'held_quiet'], ['task_due', 'held_quiet']]);
  const held = structuredClone(h.state.log);
  const after = harness({prefs, now: at0904, log: held, google: BROKEN});
  await after.cron('quarter');
  assert.equal(after.state.fcm.length, 1);
  assert.ok(after.state.log.every(l => l.status !== 'held_quiet'));
  const later = harness({prefs, now: at0904 + 900000, log: after.state.log, google: BROKEN});
  await later.cron('quarter');
  assert.equal(later.state.fcm.length, 0); assert.equal(later.state.google.length, 0);
  const fixed = harness({prefs, now: at0904, log: held});
  await fixed.cron('quarter');
  assert.deepEqual(fixed.state.fcm.map(f => f.message.data.kind), ['morning', 'task_due']);
  assert.ok(fixed.state.fcm.every(f => !/끊겨/.test(f.message.data.title)));
});

// 연결은 됐지만 동의 화면에서 권한 칸을 빠뜨린 날(403): 무엇이 안 되는지 하루 한 번. 사용량 제한 403은 알리지 않는다.
const NO_SCOPE = {error: {code: 403, message: 'Request had insufficient authentication scopes.', errors: [{reason: 'insufficientPermissions'}]}};
const RATE = {error: {code: 403, message: 'Rate Limit Exceeded', errors: [{reason: 'rateLimitExceeded'}]}};
const block = (...hosts) => ({forbid: host => hosts.includes(host) ? NO_SCOPE : null});
const CAL_HOST = 'www.googleapis.com', TASK_HOST = 'tasks.googleapis.com';

test('권한 빠짐: 막힌 쪽만 무엇이 안 되는지 한 통, 되는 쪽은 평소대로. 누르면 다시 연결할 수 있는 화면', async () => {
  const tasks = harness({google: block(TASK_HOST)});
  await tasks.cron();
  assert.deepEqual(tasks.state.fcm.map(f => f.message.data.kind), ['morning', 'task_due']);
  const [t] = push(tasks, 'task_due');
  assert.equal(t.title, '구글 할 일 권한이 빠져 할 일 알림이 멈췄어요. 다시 연결해 주세요');
  assert.match(t.open, /\?view=tasks&notice=task_due\.gl%3A2026-12-17$/);
  const cal = harness({google: block(CAL_HOST)});
  await cal.cron();
  const [c] = push(cal, 'morning');
  assert.equal(c.title, '구글 캘린더 권한이 빠져 일정 알림이 멈췄어요. 다시 연결해 주세요');
  assert.match(c.open, /\?view=calendar&notice=morning\.gl%3A2026-12-17%3Acal$/);
  assert.equal(push(cal, 'task_due').length, 1);
  const both = harness({google: block(CAL_HOST, TASK_HOST)});
  const out = await (await both.cron()).json();
  assert.deepEqual(both.state.fcm.map(f => f.message.data.title), ['구글 권한이 빠져 일정·할 일 알림이 멈췄어요. 다시 연결해 주세요'], '둘 다 막혀도 한 통');
  assert.equal(out.morning.sent, 1);
  assert.deepEqual(rows(both), [LINK_ROW]);
  assert.ok(both.logs.every(l => l.stage === 'google_scope'));
});

test('권한 빠짐: 하루 한 번(끊김 알림과 함께 센다), 다음 날 다시, 끈 종류는 없음', async () => {
  const h = harness({google: block(CAL_HOST), prefs: {kinds: {task_due: false}}});
  await h.cron();
  assert.equal(h.state.fcm.length, 1);
  for (const google of [block(CAL_HOST), block(CAL_HOST, TASK_HOST), BROKEN]) {
    const again = harness({google, log: h.state.log});
    await again.cron();
    assert.equal(again.state.fcm.filter(f => /다시 연결/.test(f.message.data.title)).length, 0);
  }
  const next = harness({google: block(CAL_HOST), log: h.state.log, now: MORNING + 86400000});
  await next.cron();
  assert.equal(push(next, 'morning').length, 1);
  const off = harness({google: block(TASK_HOST), prefs: {kinds: {task_due: false}}});
  await off.cron();
  assert.deepEqual(off.state.fcm.map(f => f.message.data.kind), ['morning']);
  assert.doesNotMatch(off.state.fcm[0].message.data.title, /권한/);
});

test('권한 빠짐: 사용량 제한·까닭 모를 403은 알리지 않는다. 사용량 제한은 잠깐 끊긴 것처럼 한 번 더 읽는다', async () => {
  for (const [body, stage, reads] of [[RATE, 'google_rate', 2], [{error: {message: 'The caller does not have permission'}}, 'google_auth', 1], [{}, 'google_auth', 1]]) {
    const h = harness({google: {forbid: host => host === TASK_HOST ? body : null}});
    await h.cron();
    assert.deepEqual(h.state.fcm.map(f => f.message.data.kind), ['morning']);
    assert.deepEqual(h.logs, [{code: 'morning_push_failed', stage}]);
    assert.equal(h.state.google.filter(g => g.path?.startsWith('/tasks/')).length, reads);
  }
});

test('권한 빠짐: 조용한 시간이면 보류했다가 한 번, 알린 뒤 15분마다 다시 읽지 않는다. 그사이 고쳤으면 원래 알림', async () => {
  const prefs = {quiet: {from: '22:00', to: '09:00'}}, at0904 = Date.parse('2026-12-17T00:04:00Z');
  const h = harness({prefs, google: block(TASK_HOST)});
  await h.cron();
  assert.equal(h.state.fcm.length, 0);
  assert.deepEqual(h.state.log.map(l => [l.kind, l.status]), [['morning', 'held_quiet'], ['task_due', 'held_quiet']]);
  const held = structuredClone(h.state.log);
  const after = harness({prefs, now: at0904, log: held, google: block(TASK_HOST)});
  await after.cron('quarter');
  assert.deepEqual(after.state.fcm.map(f => f.message.data.kind), ['morning', 'task_due']);
  assert.ok(after.state.log.every(l => l.status !== 'held_quiet'));
  const later = harness({prefs, now: at0904 + 900000, log: after.state.log, google: block(TASK_HOST)});
  await later.cron('quarter');
  assert.equal(later.state.fcm.length, 0); assert.equal(later.state.google.length, 0);
  const fixed = harness({prefs, now: at0904, log: held});
  await fixed.cron('quarter');
  assert.ok(fixed.state.fcm.length === 2 && fixed.state.fcm.every(f => !/권한/.test(f.message.data.title)));
});

test('권한 빠짐 제목은 잘리지 않는다', async () => {
  const F = await import('../../supabase/functions/_shared/fcm-send.ts');
  for (const missing of [['morning'], ['task_due'], ['morning', 'task_due']]) for (const kind of missing) {
    const {title} = U.scopeNotice(TODAY, missing);
    assert.equal(F.fcmData({kind, title, open: '/work/app/', urgent: false}).title, title);
  }
});
