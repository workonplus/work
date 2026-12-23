// TGBOT 5번: 봇의 구글 할 일·일정(_shared/tg-bot/google-api.mjs, features/google.mjs).
// 가짜 구글·가짜 ctx로만 돈다(실제 통신 없음). 이름은 모두 가짜다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../supabase/functions/_shared/tg-bot/', import.meta.url);
const api = await import(new URL('google-api.mjs', root));
const { createFeature, feature } = await import(new URL('features/google.mjs', root));

// 날짜 풀이: 1번 갈래의 commands.mjs가 저장소에 있으면 그것을, 없으면 같은 모양의 작은 가짜를 쓴다.
const realPath = process.env.TGB_PARSER || fileURLToPath(new URL('commands.mjs', root));
const realParser = existsSync(realPath) ? await import(pathToFileURL(realPath)) : null;
const KST = 9 * 3600 * 1000;
const fakeParser = (() => {
  const when = (text, now) => {
    const today = new Date(now + KST).toISOString().slice(0, 10), nowTime = new Date(now + KST).toISOString().slice(11, 16);
    let s = String(text).trim(), date = null, time = null, endTime = null, m;
    if ((m = /^(오늘|내일|어제)(?=\s|$)/.exec(s))) { date = api.addDays(today, { 오늘: 0, 내일: 1, 어제: -1 }[m[1]]); s = s.slice(m[0].length).trim(); }
    else if ((m = /^(\d{1,2})\/(\d{1,2})(?=\s|$)/.exec(s))) {
      if (+m[1] > 12 || +m[2] > 31) return { unknown: true, rest: s, date: null, time: null, endTime: null, past: false };
      date = `${today.slice(0, 4)}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; s = s.slice(m[0].length).trim();
    } else if (/^다음\s*주/.test(s)) return { unknown: true, rest: s, date: null, time: null, endTime: null, past: false };
    if ((m = /^(\d{1,2}):(\d{2})(?:~(\d{1,2}):(\d{2}))?(?=\s|$)/.exec(s))) { time = `${m[1].padStart(2, '0')}:${m[2]}`; endTime = m[3] ? `${m[3].padStart(2, '0')}:${m[4]}` : null; s = s.slice(m[0].length).trim(); }
    const past = date ? date < today || (date === today && !!time && time < nowTime) : !!time && time < nowTime;
    return { date, time, endTime, rest: s, past, unknown: false };
  };
  return {
    parseTask(text, now) {
      const w = when(text, now), today = new Date(now + KST).toISOString().slice(0, 10);
      return { title: w.rest, date: w.unknown ? null : w.date || today, time: w.time, dateGiven: !!w.date, past: w.past, unknown: w.unknown, empty: !w.rest };
    },
    parseEvent(text, now) {
      let src = String(text).split('\n')[0].trim(), location = '';
      const at = /(?:^|\s)@\s*(\S.*)?$/.exec(src);
      if (at) { location = (at[1] || '').trim(); src = src.slice(0, at.index).trim(); }
      const w = when(src, now), today = new Date(now + KST).toISOString().slice(0, 10);
      const out = { title: w.rest, date: null, time: null, endDate: null, endTime: null, allDay: false, location, dateGiven: !!w.date, past: w.past, unknown: w.unknown, empty: !w.rest };
      if (w.unknown) return out;
      out.date = w.date || (w.time ? today : null);
      if (!w.time) { out.allDay = !!out.date; out.endDate = out.date; return out; }
      out.time = w.time;
      const start = +w.time.slice(0, 2) * 60 + +w.time.slice(3);
      const end = w.endTime ? +w.endTime.slice(0, 2) * 60 + +w.endTime.slice(3) : start + 60;
      out.endTime = `${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
      out.endDate = out.date;
      return out;
    },
  };
})();
const parser = realParser?.parseTask && realParser?.parseEvent ? realParser : fakeParser;
const bot = createFeature({ parser });

// ---- 가짜 세상 ------------------------------------------------------------------------------------------------------
const NOW = Date.parse('2026-12-24T10:00:00+09:00'); // 목요일
const USER = '11111111-1111-4111-8111-111111111111';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function world(over = {}) {
  const w = {
    now: NOW,
    conn: { user_id: USER, access_token: 'tok-live', refresh_token: 'ref-1', token_expires_at: new Date(NOW + 3600e3).toISOString(), calendar_ids: ['primary', 'team@group.example', 'holiday@group.example'] },
    profile: { report_calendar: null },
    calendars: [
      { id: 'me@example.test', summary: '가상 내 달력', primary: true, accessRole: 'owner' },
      { id: 'team@group.example', summary: '가상 팀 달력', accessRole: 'writer' },
      { id: 'holiday@group.example', summary: '가상 휴일', accessRole: 'reader' },
      { id: 'work@group.example', summary: '가상 업무', accessRole: 'owner' },
    ],
    tasks: [],
    events: {}, // 달력 id → 일정 배열
    gate: { read: { ok: true }, write: { ok: true } },
    alert: { ok: true, data: {} },
    faults: [], // { match(url, method), respond(handle) } 한 번 쓰고 빠진다(once: false면 계속)
    log: { tools: [], service: [], google: [] },
    seq: 0,
    ...over,
  };
  const calKey = (id) => (id === 'primary' ? w.calendars.find((c) => c.primary)?.id : id);
  w.ctx = {
    userId: USER, workspaceId: '22222222-2222-4222-8222-222222222222',
    now: () => w.now,
    appUrl: (path) => 'https://app.example.test/app/' + path,
    tool: async (name, args) => {
      w.log.tools.push({ name, args });
      if (name === 'tgb_google_gate') return args.op in w.gate ? w.gate[args.op] : { ok: false, code: 'NOT_ALLOWED' };
      if (name === 'tgb_alert_time_set') return w.alert;
      return { ok: false, code: 'NOT_READY' };
    },
    serviceFetch: async (path, init = {}) => {
      w.log.service.push({ path, method: init.method || 'GET' });
      if (path.startsWith('/rest/v1/app_google_calendar_connections?')) return json(w.conn ? [w.conn] : []);
      if (path.startsWith('/rest/v1/public_policy_drive_config?')) return json([{ google_client_id: 'cid', google_client_secret: 'csec' }]);
      if (path.startsWith('/rest/v1/app_profiles?')) return json([w.profile]);
      return json({ message: 'no' }, 404);
    },
    fetch: async (url, init = {}) => {
      const method = init.method || 'GET', u = new URL(url), body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
      w.log.google.push({ url, method, body, auth: init.headers?.Authorization || '' });
      if (u.host === 'oauth2.googleapis.com') return w.refresh ? w.refresh() : json({ access_token: 'tok-new', expires_in: 3600 });
      const i = w.faults.findIndex((f) => f.match(url, method));
      if (i >= 0) { const f = w.faults[i]; if (f.once !== false) w.faults.splice(i, 1); return f.respond(handle); }
      return handle();
      function handle() {
        const p = decodeURIComponent(u.pathname);
        let m;
        if (p === '/tasks/v1/lists/@default/tasks' && method === 'GET') {
          const showDone = u.searchParams.get('showCompleted') === 'true';
          return json({ items: w.tasks.filter((t) => showDone || t.status !== 'completed') });
        }
        if (p === '/tasks/v1/lists/@default/tasks' && method === 'POST') {
          const t = { id: 'task' + (++w.seq), etag: '"e' + w.seq + '"', status: 'needsAction', updated: new Date(w.now).toISOString(), ...body };
          w.tasks.push(t);
          return json(t);
        }
        if ((m = /^\/tasks\/v1\/lists\/@default\/tasks\/([^/]+)$/.exec(p))) {
          const t = w.tasks.find((x) => x.id === m[1]);
          if (!t) return json({ error: { code: 404 } }, 404);
          if (method === 'GET') return json(t);
          if (method === 'PATCH') { Object.assign(t, body, { etag: '"e' + (++w.seq) + '"' }); if (body.due === null) delete t.due; return json(t); }
        }
        if (p === '/calendar/v3/users/me/calendarList') return json({ items: w.calendars });
        if ((m = /^\/calendar\/v3\/calendars\/([^/]+)\/events$/.exec(p))) {
          const id = calKey(m[1]);
          if (method === 'GET') {
            const a = Date.parse(u.searchParams.get('timeMin')), b = Date.parse(u.searchParams.get('timeMax'));
            const at = (x) => (x.date ? Date.parse(x.date + 'T00:00:00+09:00') : Date.parse(x.dateTime));
            return json({ items: (w.events[id] || []).filter((e) => at(e.start) < b && at(e.end) > a).sort((x, y) => at(x.start) - at(y.start)) });
          }
          if (method === 'POST') {
            const e = { id: 'ev' + (++w.seq), etag: '"v' + w.seq + '"', status: 'confirmed', htmlLink: 'https://www.google.com/calendar/event?eid=x' + w.seq, ...body };
            (w.events[id] ||= []).push(e);
            return json(e);
          }
        }
        if ((m = /^\/calendar\/v3\/calendars\/([^/]+)\/events\/([^/]+)$/.exec(p)) && method === 'GET') {
          const e = (w.events[calKey(m[1])] || []).find((x) => x.id === m[2]);
          return e ? json(e) : json({ error: { code: 404 } }, 404);
        }
        return json({ error: { code: 400, message: 'unexpected' } }, 400);
      }
    },
  };
  return w;
}
const posts = (w, part) => w.log.google.filter((g) => g.method === 'POST' && g.url.includes(part));
const gates = (w, op) => w.log.tools.filter((t) => t.name === 'tgb_google_gate' && (!op || t.args.op === op));
const alerts = (w) => w.log.tools.filter((t) => t.name === 'tgb_alert_time_set').map((t) => t.args);
const cmd = (name, title = '', body = '') => ({ name, title, body, raw: [name + (title ? ' ' + title : ''), body].filter(Boolean).join('\n'), messageId: 1, replyTo: null, forwarded: null, files: [], date: NOW });
const run = (w, name, title, body) => bot.commands[name].run(w.ctx, cmd(name, title, body));
const act = (w, name, data) => bot.actions[name](w.ctx, data);
const allButtons = (reply) => (reply.buttons || []).flat();
const timed = (id, day, from, to, title, extra = {}) => ({ id, etag: '"x"', status: 'confirmed', summary: title, start: { dateTime: `${day}T${from}:00+09:00` }, end: { dateTime: `${day}T${to}:00+09:00` }, ...extra });
const allDay = (id, day, endDay, title) => ({ id, etag: '"x"', status: 'confirmed', summary: title, start: { date: day }, end: { date: endDay } });

// ---- 문지기·열쇠 ----------------------------------------------------------------------------------------------------
test('문지기를 통과하기 전에는 서버 열쇠로 아무것도 읽지 않는다', async () => {
  for (const code of ['NOT_ALLOWED', 'RATE_LIMITED', 'LOCKED', 'NOT_READY']) {
    const w = world({ gate: { read: { ok: false, code }, write: { ok: false, code } } });
    assert.deepEqual(await api.listTasks(w.ctx), { ok: false, code });
    assert.deepEqual(await api.listEvents(w.ctx, NOW, NOW + 86400e3), { ok: false, code });
    assert.deepEqual(await api.getTask(w.ctx, 'a'), { ok: false, code });
    assert.deepEqual(await api.getEvent(w.ctx, 'primary', 'a'), { ok: false, code });
    assert.deepEqual(await api.addTask(w.ctx, { title: '가상 할 일', due: '2026-12-25' }), { ok: false, code });
    assert.deepEqual(await api.setTaskDone(w.ctx, 'a', true), { ok: false, code });
    assert.deepEqual(await api.moveTask(w.ctx, 'a', '2026-12-25'), { ok: false, code });
    assert.deepEqual(await api.addEvent(w.ctx, { title: '가상회의', day: '2026-12-28', time: '14:00' }), { ok: false, code });
    assert.equal(w.log.service.length, 0);
    assert.equal(w.log.google.length, 0);
  }
});

test('문지기가 답하지 않거나 모르는 답이면 막힌 것으로 본다(UNAVAILABLE, 읽기 0)', async () => {
  for (const bad of [{ ok: false, code: 'UNKNOWN' }, null, { ok: 'yes' }, {}]) {
    const w = world({ gate: { read: bad, write: bad } });
    assert.deepEqual(await api.listTasks(w.ctx), { ok: false, code: 'UNAVAILABLE' });
    assert.deepEqual(await api.addTask(w.ctx, { title: '가상 할 일' }), { ok: false, code: 'UNAVAILABLE' });
    assert.equal(w.log.service.length + w.log.google.length, 0);
  }
  const w = world();
  w.ctx.tool = async () => { throw new Error('down'); };
  assert.deepEqual(await api.addTask(w.ctx, { title: '가상 할 일' }), { ok: false, code: 'UNAVAILABLE' });
  assert.equal(w.log.service.length + w.log.google.length, 0);
  const noTool = world();
  delete noTool.ctx.tool;
  assert.deepEqual(await api.listTasks(noTool.ctx), { ok: false, code: 'NOT_ALLOWED' });
  assert.equal(noTool.log.service.length + noTool.log.google.length, 0);
});

test('읽기는 같은 ctx에서 문지기 한 번, 쓰기는 쓸 때마다 한 번 — 읽기 통과로는 쓰지 못한다', async () => {
  const w = world();
  await api.listTasks(w.ctx); await api.listTasks(w.ctx); await api.listEvents(w.ctx, NOW, NOW + 86400e3);
  assert.equal(gates(w, 'read').length, 1);
  assert.equal(gates(w, 'write').length, 0);
  assert.equal(w.log.tools[0].name, 'tgb_google_gate'); // 문지기가 가장 먼저
  await api.addTask(w.ctx, { title: '가상 할 일 하나' }); await api.addTask(w.ctx, { title: '가상 할 일 둘' });
  assert.equal(gates(w, 'write').length, 2);
  // 다른 ctx(다른 메시지)는 문지기를 새로 거친다
  const other = world();
  await api.listTasks(other.ctx);
  assert.equal(gates(other, 'read').length, 1);
  // 읽기는 통과했지만 쓰기가 막히면 구글에 쓰지 않는다
  const w2 = world({ gate: { read: { ok: true }, write: { ok: false, code: 'RATE_LIMITED' } } });
  assert.equal((await api.listTasks(w2.ctx)).ok, true);
  assert.deepEqual(await api.addTask(w2.ctx, { title: '가상 할 일' }), { ok: false, code: 'RATE_LIMITED' });
  assert.deepEqual(await api.setTaskDone(w2.ctx, 'task1', true), { ok: false, code: 'RATE_LIMITED' });
  assert.deepEqual(await api.addEvent(w2.ctx, { title: '가상회의', day: '2026-12-28' }), { ok: false, code: 'RATE_LIMITED' });
  assert.equal(w2.log.google.filter((g) => g.method !== 'GET').length, 0);
  // 읽기 문지기 거절은 기억하지 않는다(풀리면 다시 된다)
  const w3 = world({ gate: { read: { ok: false, code: 'RATE_LIMITED' }, write: { ok: true } } });
  assert.equal((await api.listTasks(w3.ctx)).ok, false);
  w3.gate.read = { ok: true };
  assert.equal((await api.listTasks(w3.ctx)).ok, true);
});

test('서버 열쇠로 읽는 길은 셋뿐: 모두 GET, 내 줄만, 다시 쓰지 않는다', async () => {
  const w = world();
  w.conn.token_expires_at = new Date(NOW - 1000).toISOString(); // 열쇠가 끝나 갱신까지 간다
  await api.listEvents(w.ctx, NOW, NOW + 86400e3);
  await api.addEvent(w.ctx, { title: '가상회의', day: '2026-12-28', time: '14:00' });
  assert.ok(w.log.service.length >= 3);
  for (const s of w.log.service) {
    assert.equal(s.method, 'GET');
    assert.match(s.path, /^\/rest\/v1\/(app_google_calendar_connections\?user_id=eq\.11111111-1111-4111-8111-111111111111&|public_policy_drive_config\?id=eq\.1&|app_profiles\?user_id=eq\.11111111-1111-4111-8111-111111111111&)/);
  }
  // 갱신한 열쇠로 구글을 부른다(한 ctx에서 갱신은 한 번)
  assert.equal(w.log.google.filter((g) => g.url.startsWith('https://oauth2.googleapis.com/')).length, 1);
  assert.ok(w.log.google.some((g) => g.auth === 'Bearer tok-new'));
  assert.ok(!w.log.google.some((g) => g.auth === 'Bearer tok-live'));
  // 구글 주소는 할 일·달력 API뿐
  for (const g of w.log.google) assert.match(g.url, /^https:\/\/(oauth2\.googleapis\.com\/token$|tasks\.googleapis\.com\/tasks\/v1\/|www\.googleapis\.com\/calendar\/v3\/)/);
});

test('사람은 ctx.userId만 — 값이 이상하면 문지기도 구글도 부르지 않는다', async () => {
  for (const userId of [undefined, '', 'a b', "x' or 1=1", '../x', 42]) {
    const w = world();
    w.ctx.userId = userId;
    assert.deepEqual(await api.listTasks(w.ctx), { ok: false, code: 'NOT_ALLOWED' });
    assert.deepEqual(await api.addTask(w.ctx, { title: '가상 할 일' }), { ok: false, code: 'NOT_ALLOWED' });
    assert.equal(w.log.tools.length + w.log.service.length + w.log.google.length, 0);
  }
});

test('구글이 끊겨 있으면 NOT_CONNECTED: 연결 줄 없음·갱신 열쇠 없음·갱신 거절', async () => {
  const none = world({ conn: null });
  assert.deepEqual(await api.listTasks(none.ctx), { ok: false, code: 'NOT_CONNECTED' });
  const noRefresh = world();
  noRefresh.conn.token_expires_at = new Date(NOW - 1).toISOString(); noRefresh.conn.refresh_token = '';
  assert.deepEqual(await api.listTasks(noRefresh.ctx), { ok: false, code: 'NOT_CONNECTED' });
  const revoked = world({ refresh: () => json({ error: 'invalid_grant' }, 400) });
  revoked.conn.token_expires_at = new Date(NOW - 1).toISOString();
  assert.deepEqual(await api.addTask(revoked.ctx, { title: '가상 할 일' }), { ok: false, code: 'NOT_CONNECTED' });
  assert.equal(posts(revoked, 'tasks.googleapis.com').length, 0);
  // 갱신 서버가 잠깐 안 되면 '닿지 못함'(아무것도 안 바뀜)
  const down = world({ refresh: () => json({}, 503) });
  down.conn.token_expires_at = new Date(NOW - 1).toISOString();
  assert.deepEqual(await api.addTask(down.ctx, { title: '가상 할 일' }), { ok: false, code: 'UNAVAILABLE' });
  // 구글이 401·권한 모자람을 주면 다시 연결
  const w = world();
  w.faults.push({ match: (u) => u.includes('/tasks'), respond: () => json({ error: { code: 401 } }, 401) });
  assert.deepEqual(await api.listTasks(w.ctx), { ok: false, code: 'NOT_CONNECTED' });
  w.faults.push({ match: (u) => u.includes('/tasks'), respond: () => json({ error: { code: 403, errors: [{ reason: 'insufficientPermissions' }] } }, 403) });
  assert.deepEqual(await api.listTasks(w.ctx), { ok: false, code: 'NOT_CONNECTED' });
});

test('시간 넘김·통신 끊김·5xx는 UNKNOWN, 429는 RATE_LIMITED, 그 밖은 FAILED', async () => {
  const w = world();
  const once = (respond) => w.faults.push({ match: (u) => u.includes('/tasks'), respond });
  once(() => { throw new DOMException('timeout', 'TimeoutError'); });
  assert.deepEqual(await api.addTask(w.ctx, { title: '가상 할 일' }), { ok: false, code: 'UNKNOWN' });
  once(() => json({}, 503));
  assert.deepEqual(await api.addTask(w.ctx, { title: '가상 할 일' }), { ok: false, code: 'UNKNOWN' });
  once(() => new Response('<html>', { status: 200 }));
  assert.deepEqual(await api.addTask(w.ctx, { title: '가상 할 일' }), { ok: false, code: 'UNKNOWN' });
  once(() => json({}, 429));
  assert.deepEqual(await api.listTasks(w.ctx), { ok: false, code: 'RATE_LIMITED' });
  once(() => json({ error: { code: 400 } }, 400));
  assert.deepEqual(await api.listTasks(w.ctx), { ok: false, code: 'FAILED' });
  assert.equal(w.tasks.length, 0);
});

// ---- 할 일(모듈) ----------------------------------------------------------------------------------------------------
test('할 일 읽기: 끝내지 않은 것만, 기한 이른 순·기한 없는 것 끝, 지워진 것 뺌', async () => {
  const w = world();
  w.tasks.push(
    { id: 'a', title: '가상 보고 준비', due: '2026-12-26T00:00:00.000Z', status: 'needsAction' },
    { id: 'b', title: '기한 없는 일', status: 'needsAction' },
    { id: 'c', title: '지난 일', due: '2026-12-20T00:00:00.000Z', status: 'needsAction' },
    { id: 'd', title: '끝낸 일', due: '2026-12-21T00:00:00.000Z', status: 'completed', completed: new Date(NOW - 3600e3).toISOString() },
    { id: 'e', title: '지워진 일', status: 'needsAction', deleted: true },
  );
  const r = await api.listTasks(w.ctx);
  assert.deepEqual(r.tasks.map((t) => t.id), ['c', 'a', 'b']);
  assert.deepEqual(r.tasks[0], { id: 'c', title: '지난 일', notes: '', due: '2026-12-20', done: false, completedAt: null, updated: null, url: '', etag: '' });
  assert.deepEqual((await api.listTasks(w.ctx, { done: true })).tasks.map((t) => t.id), ['c', 'a', 'b', 'd']);
  assert.equal((await api.getTask(w.ctx, 'a')).task.title, '가상 보고 준비');
  assert.deepEqual(await api.getTask(w.ctx, 'zzz'), { ok: true, task: null });
  assert.deepEqual(await api.getTask(w.ctx, 'e'), { ok: true, task: null });
  assert.deepEqual(await api.getTask(w.ctx, '../x'), { ok: false, code: 'BAD_INPUT' });
});

test('할 일 더하기·끝냄·끝냄 취소·날짜 옮기기 — 구글에는 날짜만 간다', async () => {
  const w = world();
  const made = await api.addTask(w.ctx, { title: '  가상 자료\n보내기  ', due: '2026-12-25', notes: '메모 한 줄' });
  assert.equal(made.ok, true);
  assert.deepEqual(posts(w, '/tasks')[0].body, { title: '가상 자료 보내기', notes: '메모 한 줄', due: '2026-12-25T00:00:00.000Z' });
  const id = made.task.id;
  assert.equal((await api.setTaskDone(w.ctx, id, true)).task.done, true);
  assert.equal(w.tasks[0].status, 'completed');
  assert.equal((await api.setTaskDone(w.ctx, id, false)).task.done, false);
  assert.equal(w.tasks[0].completed, null);
  assert.equal((await api.moveTask(w.ctx, id, '2026-12-30')).task.due, '2026-12-30');
  assert.equal((await api.moveTask(w.ctx, id, null)).task.due, null);
  assert.deepEqual(await api.moveTask(w.ctx, id, '2026-13-40'), { ok: false, code: 'BAD_INPUT' });
  assert.deepEqual(await api.setTaskDone(w.ctx, 'none', true), { ok: false, code: 'NOT_FOUND' });
  assert.deepEqual(await api.addTask(w.ctx, { title: '   ' }), { ok: false, code: 'BAD_INPUT' });
  assert.deepEqual(await api.addTask(w.ctx, { title: '가상', due: '내일' }), { ok: false, code: 'BAD_INPUT' });
});

// ---- 일정(모듈) -----------------------------------------------------------------------------------------------------
test('일정 읽기: 하루 종일 먼저·시각순, 취소 뺌, 고른 달력만, ownOnly는 남의 달력 뺌', async () => {
  const w = world();
  w.events['me@example.test'] = [
    timed('e2', '2026-12-24', '14:00', '15:00', '가상회의 둘', { location: '가상 회의실' }),
    timed('e1', '2026-12-24', '09:30', '10:00', '가상회의 하나'),
    allDay('e0', '2026-12-24', '2026-12-25', '가상행사'),
    { ...timed('ex', '2026-12-24', '11:00', '12:00', '취소된 회의'), status: 'cancelled' },
  ];
  w.events['team@group.example'] = [timed('t1', '2026-12-24', '11:00', '12:00', '팀 회의', { recurringEventId: 'r1' })];
  w.events['holiday@group.example'] = [allDay('h1', '2026-12-24', '2026-12-25', '가상 휴일')];
  w.events['work@group.example'] = [timed('w1', '2026-12-24', '08:00', '09:00', '고르지 않은 달력')];
  const from = api.dayStartMs('2026-12-24'), to = from + 86400e3;
  const r = await api.listEvents(w.ctx, from, to);
  assert.equal(r.ok, true);
  assert.equal(r.partial, false);
  assert.deepEqual(r.events.map((e) => e.id), ['h1', 'e0', 'e1', 't1', 'e2']); // 하루 종일끼리는 제목순
  const e2 = r.events.at(-1);
  assert.deepEqual({ title: e2.title, allDay: e2.allDay, day: e2.day, location: e2.location, own: e2.own, work: e2.work, recurring: e2.recurring, calendarId: e2.calendarId },
    { title: '가상회의 둘', allDay: false, day: '2026-12-24', location: '가상 회의실', own: true, work: true, recurring: false, calendarId: 'primary' });
  assert.equal(e2.startMs, Date.parse('2026-12-24T14:00:00+09:00'));
  assert.equal(r.events.find((e) => e.id === 't1').own, false);
  assert.equal(r.events.find((e) => e.id === 't1').recurring, true);
  assert.deepEqual((await api.listEvents(w.ctx, from, to, { ownOnly: true })).events.map((e) => e.id), ['e0', 'e1', 'e2']);
  assert.deepEqual(await api.listEvents(w.ctx, to, from), { ok: false, code: 'BAD_INPUT' });
});

test('일정 읽기: 업무 달력 이름이 있으면 그 달력만 work, 달력 하나가 실패하면 partial', async () => {
  const w = world({ profile: { report_calendar: ' 가상  업무 ' } });
  w.conn.calendar_ids = ['primary', 'work@group.example'];
  w.events['me@example.test'] = [timed('e1', '2026-12-24', '09:00', '10:00', '개인 일정')];
  w.events['work@group.example'] = [timed('w1', '2026-12-24', '11:00', '12:00', '가상회의')];
  const from = api.dayStartMs('2026-12-24');
  let r = await api.listEvents(w.ctx, from, from + 86400e3);
  assert.deepEqual(r.events.map((e) => [e.id, e.work]), [['e1', false], ['w1', true]]);
  w.faults.push({ match: (u) => u.includes('work%40group.example/events'), respond: () => json({}, 500) });
  r = await api.listEvents(w.ctx, from, from + 86400e3);
  assert.deepEqual([r.ok, r.partial, r.events.map((e) => e.id)], [true, true, ['e1']]);
  w.faults.push({ match: (u) => u.includes('/events'), respond: () => json({}, 500), once: false });
  assert.deepEqual(await api.listEvents(w.ctx, from, from + 86400e3), { ok: false, code: 'UNKNOWN' });
  assert.deepEqual(await api.getEvent(w.ctx, 'primary', 'nope'), { ok: false, code: 'UNKNOWN' });
});

test('한 건 읽기: 없는 일정·취소된 일정은 null', async () => {
  const w = world();
  w.events['me@example.test'] = [timed('e1', '2026-12-24', '09:00', '10:00', '가상회의'), { ...timed('e2', '2026-12-24', '09:00', '10:00', '취소'), status: 'cancelled' }];
  assert.equal((await api.getEvent(w.ctx, 'primary', 'e1')).event.title, '가상회의');
  assert.deepEqual(await api.getEvent(w.ctx, 'primary', 'e2'), { ok: true, event: null });
  assert.deepEqual(await api.getEvent(w.ctx, 'primary', 'none'), { ok: true, event: null });
  assert.deepEqual(await api.getEvent(w.ctx, 'primary', 'a/b'), { ok: false, code: 'BAD_INPUT' });
});

test('새 일정 달력: 앱과 같은 차례(업무 달력 이름 → 고른 달력 → 첫째)이되 내가 주인인 달력만', () => {
  const cals = world().calendars;
  const pick = (sel, key) => api.pickWriteCalendar(cals, sel, key)?.id ?? null;
  assert.equal(pick(['primary'], ''), 'me@example.test');
  assert.equal(pick(['work@group.example'], ''), 'work@group.example');
  assert.equal(pick(['primary'], '가상 업무'), 'work@group.example');
  // 남이 쓰기 권한을 준 달력(writer)·읽기 전용 달력은 이름이 맞아도, 골라 두어도 쓰지 않는다
  assert.equal(pick(['team@group.example'], '가상 팀 달력'), 'me@example.test');
  assert.equal(pick(['holiday@group.example'], ''), 'me@example.test');
  // 같은 이름이 둘이면 이름으로 고르지 않는다
  assert.equal(api.pickWriteCalendar([...cals, { id: 'w2', summary: '가상 업무', accessRole: 'owner' }], ['primary'], '가상 업무').id, 'me@example.test');
  assert.equal(api.pickWriteCalendar(cals.filter((c) => c.accessRole !== 'owner'), ['team@group.example'], ''), null);
});

test('일정 더하기: 한국 시간, 끝 시각 없으면 1시간, 하루 종일은 다음 날까지, 남의 달력에 쓰지 않음', async () => {
  const w = world();
  const r = await api.addEvent(w.ctx, { title: '가상회의', day: '2026-12-28', time: '14:00', location: '가상 회의실', notes: '안건 하나' });
  assert.equal(r.ok, true);
  assert.equal(r.calendarName, '가상 내 달력');
  const p = posts(w, '/events')[0];
  assert.match(p.url, /calendars\/me%40example\.test\/events$/);
  assert.deepEqual(p.body, { summary: '가상회의', description: '안건 하나', location: '가상 회의실', start: { dateTime: '2026-12-28T14:00:00+09:00', timeZone: 'Asia/Seoul' }, end: { dateTime: '2026-12-28T15:00:00+09:00', timeZone: 'Asia/Seoul' } });
  await api.addEvent(w.ctx, { title: '밤 회의', day: '2026-12-28', time: '23:30', endTime: '00:30' });
  assert.equal(posts(w, '/events')[1].body.end.dateTime, '2026-12-29T00:30:00+09:00');
  await api.addEvent(w.ctx, { title: '밤 회의 둘', day: '2026-12-28', time: '23:30', endDay: '2026-12-29', endTime: '00:30' });
  assert.equal(posts(w, '/events')[2].body.end.dateTime, '2026-12-29T00:30:00+09:00');
  await api.addEvent(w.ctx, { title: '가상행사', day: '2026-12-30' });
  assert.deepEqual([posts(w, '/events')[3].body.start, posts(w, '/events')[3].body.end], [{ date: '2026-12-30' }, { date: '2026-12-31' }]);
  assert.deepEqual(await api.addEvent(w.ctx, { title: '가상', day: '2026-12-28', time: '25:00' }), { ok: false, code: 'BAD_INPUT' });
  assert.deepEqual(await api.addEvent(w.ctx, { title: '', day: '2026-12-28' }), { ok: false, code: 'BAD_INPUT' });
  // 내가 주인인 달력이 없으면 만들지 않는다
  const w2 = world();
  w2.calendars = w2.calendars.filter((c) => c.accessRole !== 'owner');
  assert.deepEqual(await api.addEvent(w2.ctx, { title: '가상회의', day: '2026-12-28', time: '14:00' }), { ok: false, code: 'NO_CALENDAR' });
  assert.equal(posts(w2, '/events').length, 0);
  // 달력 목록을 못 읽으면 쓰기 전에 멈춘 것(UNAVAILABLE)
  const w3 = world();
  w3.faults.push({ match: (u) => u.includes('calendarList'), respond: () => json({}, 503) });
  assert.deepEqual(await api.addEvent(w3.ctx, { title: '가상회의', day: '2026-12-28', time: '14:00' }), { ok: false, code: 'UNAVAILABLE' });
  assert.equal(posts(w3, '/events').length, 0);
});

// ---- 정적 확인 ------------------------------------------------------------------------------------------------------
test('정적: 지우기·되돌리기·로그가 없다, 서버 열쇠 길은 google-api.mjs의 세 표뿐', () => {
  const apiSrc = readFileSync(new URL('google-api.mjs', root), 'utf8'), featSrc = readFileSync(new URL('features/google.mjs', root), 'utf8');
  const code = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n').replace(/\s\/\/ .*$/gm, '');
  for (const src of [code(apiSrc), code(featSrc)]) {
    assert.doesNotMatch(src, /console\s*\./);
    assert.doesNotMatch(src, /['"`](DELETE|PUT)['"`]/);
    assert.doesNotMatch(src, /events\/[^'"`]*\/move|\/clear\b/);
  }
  assert.doesNotMatch(code(featSrc), /serviceFetch|googleapis|undo(?!ne)|되돌리기/i);
  assert.doesNotMatch(code(apiSrc), /export\s+(const|async\s+function|function)\s+\w*(delete|remove|undo)\w*/i);
  assert.equal((code(apiSrc).match(/ctx\.serviceFetch\(/g) || []).length, 1);
  const tables = [...code(apiSrc).matchAll(/[`'](app_[a-z_]+|public_policy_drive_config)\?/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(tables)].sort(), ['app_google_calendar_connections', 'app_profiles', 'public_policy_drive_config']);
  // 기능 목록 약속(build.md 3절)
  assert.equal(feature.id, 'google');
  assert.deepEqual(Object.keys(feature.commands), ['할일', '일정', '오늘', '내일', '이번주']);
  for (const c of Object.values(feature.commands)) { assert.equal(typeof c.help, 'string'); assert.equal(typeof c.run, 'function'); }
  for (const name of Object.keys(feature.actions)) assert.match(name, /^google\.[A-Za-z.]+$/);
  assert.ok(!Object.keys(feature.actions).some((n) => /undo(?!ne)|delete|remove/.test(n)));
});

// ---- 명령 -----------------------------------------------------------------------------------------------------------
test('할일 내일 15:00 …: 구글에는 날짜로, 알림 시각은 알림 도구로, 답에 제목과 읽은 날짜·요일·시각', async () => {
  const w = world();
  const reply = await run(w, '할일', '내일 15:00 가상 자료 보내기', '메모 둘째 줄');
  assert.deepEqual(posts(w, '/tasks').map((p) => p.body), [{ title: '가상 자료 보내기', notes: '메모 둘째 줄', due: '2026-12-25T00:00:00.000Z' }]);
  assert.deepEqual(alerts(w), [{ task_id: 'task1', at: '2026-12-25T15:00:00+09:00' }]);
  assert.equal(reply.text, '할 일 만들었어요\n제목: 가상 자료 보내기\n날짜: 12/25(금) 15:00\n그 시각에 알려 드릴게요.');
  // [되돌리기] 없음: record에 undo가 없고 단추도 없다 → core는 [열기]만 붙인다
  assert.deepEqual(reply.record, { kind: 'google_task', id: 'task1', version: '"e1"', title: '가상 자료 보내기', url: 'https://app.example.test/app/?view=tasks' });
  assert.equal(reply.buttons, undefined);
  assert.equal(gates(w, 'write').length, 1);
});

test('할일: 날짜를 안 쓰면 오늘, 시각이 없으면 알림 도구를 부르지 않는다', async () => {
  const w = world();
  const reply = await run(w, '할일', '가상 전화하기');
  assert.equal(posts(w, '/tasks')[0].body.due, '2026-12-24T00:00:00.000Z');
  assert.equal(reply.text, '할 일 만들었어요\n제목: 가상 전화하기\n날짜: 12/24(목)');
  assert.equal(alerts(w).length, 0);
});

test('할일: 알림 걸기가 실패하면 할 일은 만들었고 알림만 못 걸었다고 알린다', async () => {
  for (const alert of [{ ok: false, code: 'NOT_READY' }, { ok: false, code: 'UNKNOWN' }, null]) {
    const w = world({ alert });
    const reply = await run(w, '할일', '내일 15:00 가상 자료 보내기');
    assert.equal(w.tasks.length, 1);
    assert.equal(reply.text, '할 일 만들었어요\n제목: 가상 자료 보내기\n날짜: 12/25(금) 15:00\n할 일은 만들었고, 알림만 못 걸었어요.');
    assert.ok(reply.record);
  }
});

test('할일: 못 알아들은 날짜(unknown)·내용 없음(empty)은 짐작해 만들지 않고 되묻는다', async () => {
  const w = world();
  for (const title of ['13/45 가상 보고', '다음주 가상 보고', '내일']) {
    const reply = await run(w, '할일', title);
    assert.match(reply.text, /만들지 않았어요/);
    assert.equal(reply.record, undefined);
  }
  assert.match((await run(w, '할일', '', '본문만 있음')).text, /만들지 않았어요/);
  // 풀이가 이상한 값을 줘도 만들지 않는다
  for (const out of [null, { unknown: true, title: '가상', date: '2026-12-25' }, { title: '가상', date: '12/25' }, { title: '가상', date: '2026-12-25', time: '3시' }, { title: '', date: '2026-12-25', empty: true }]) {
    const odd = createFeature({ parser: { parseTask: () => out, parseEvent: () => out } });
    assert.match((await odd.commands['할일'].run(w.ctx, cmd('할일', '가상'))).text, /만들지 않았어요/);
    assert.match((await odd.commands['일정'].run(w.ctx, cmd('일정', '가상'))).text, /만들지 않았어요/);
  }
  assert.equal(w.tasks.length, 0);
  assert.equal(w.log.google.length, 0);
  assert.equal(w.log.tools.length, 0);
});

test('할일: 지난 날짜(past)는 제목·날짜를 보이고 확인한 뒤에만 만든다', async () => {
  const w = world();
  const reply = await run(w, '할일', '어제 가상 보고 올리기');
  assert.equal(reply.text, '지난 날짜예요.\n제목: 가상 보고 올리기\n날짜: 12/23(수)\n그래도 만들까요?');
  assert.equal(w.tasks.length, 0);
  assert.equal(w.log.google.length, 0);
  assert.deepEqual(allButtons(reply).map((b) => [b.label, b.action]), [['그래도 만들기', 'google.task.add'], ['그만', 'google.cancel']]);
  assert.match((await act(w, 'google.cancel', {})).text, /만들지 않았어요/);
  assert.equal(w.tasks.length, 0);
  const made = await act(w, 'google.task.add', allButtons(reply)[0].data);
  assert.equal(made.text, '할 일 만들었어요\n제목: 가상 보고 올리기\n날짜: 12/23(수)');
  assert.equal(w.tasks.length, 1);
  assert.match((await act(w, 'google.task.add', { title: '', due: '2026-12-23' })).text, /만들지 않았어요/);
  assert.match((await act(w, 'google.task.add', { title: '가상', due: 'x' })).text, /만들지 않았어요/);
  assert.equal(w.tasks.length, 1);
});

test('낱말이 날짜로 읽혀도 답에서 바로 보인다: 읽은 날짜·요일과 날짜를 뺀 제목을 따로 적는다', async () => {
  // 풀이가 '일 끝내기'의 '일'을 일요일로 읽은 경우를 그대로 흉내 낸다
  const odd = createFeature({ parser: { parseTask: () => ({ title: '끝내기', date: '2026-12-27', time: null, dateGiven: true, past: false, unknown: false, empty: false }) } });
  const w = world();
  const reply = await odd.commands['할일'].run(w.ctx, cmd('할일', '일 끝내기'));
  assert.equal(reply.text, '할 일 만들었어요\n제목: 끝내기\n날짜: 12/27(일)');
  if (realParser?.parseTask) {
    const real = createFeature({ parser: realParser }), w2 = world();
    const r = await real.commands['할일'].run(w2.ctx, cmd('할일', '3.5 버전 확인'));
    // 만들었든 되물었든, 만들었다면 제목 줄과 날짜 줄이 따로 있다
    if (w2.tasks.length) assert.match(r.text, /^할 일 만들었어요\n제목: .+\n날짜: \d{1,2}\/\d{1,2}\([일월화수목금토]\)/);
    else assert.match(r.text, /만들지 않았어요|그래도 만들까요/);
  }
});

test('할일(내용 없이): 남은 할 일과 줄마다 [끝냄]·[내일로], 끝냄 → 끝냄 취소, 내일로 → 원래 날짜로', async () => {
  const w = world();
  w.tasks.push(
    { id: 'a', etag: '"1"', title: '가상 보고 준비', due: '2026-12-26T00:00:00.000Z', status: 'needsAction' },
    { id: 'b', etag: '"2"', title: '기한 없는 일', status: 'needsAction' },
    { id: 'c', etag: '"3"', title: '지난 일', due: '2026-12-20T00:00:00.000Z', status: 'needsAction' },
  );
  const list = await run(w, '할일');
  assert.equal(list.text, '남은 할 일 3개\n1. 지난 일 · 12/20(일) 지남\n2. 가상 보고 준비 · 12/26(토)\n3. 기한 없는 일 · 기한 없음');
  assert.deepEqual(list.buttons.map((row) => row.map((b) => [b.label, b.action, b.data])), [
    [['1 끝냄', 'google.task.done', { id: 'c' }], ['1 내일로', 'google.task.tomorrow', { id: 'c' }]],
    [['2 끝냄', 'google.task.done', { id: 'a' }], ['2 내일로', 'google.task.tomorrow', { id: 'a' }]],
    [['3 끝냄', 'google.task.done', { id: 'b' }], ['3 내일로', 'google.task.tomorrow', { id: 'b' }]],
    [['새 할 일', 'google.task.new', {}]],
  ]);
  assert.equal((await act(w, 'google.task.list', {})).text, list.text);
  const done = await act(w, 'google.task.done', { id: 'c' });
  assert.equal(done.text, '끝냈어요 · 지난 일');
  assert.equal(w.tasks.find((t) => t.id === 'c').status, 'completed');
  assert.deepEqual(allButtons(done).map((b) => [b.label, b.action, b.data]), [['끝냄 취소', 'google.task.undone', { id: 'c' }]]);
  assert.equal((await act(w, 'google.task.undone', { id: 'c' })).text, '다시 남은 할 일로 돌렸어요 · 지난 일');
  assert.equal(w.tasks.find((t) => t.id === 'c').status, 'needsAction');

  const moved = await act(w, 'google.task.tomorrow', { id: 'a' });
  assert.equal(moved.text, '12/25(금)로 옮겼어요 · 가상 보고 준비');
  assert.equal(w.tasks.find((t) => t.id === 'a').due, '2026-12-25T00:00:00.000Z');
  assert.deepEqual(allButtons(moved).map((b) => [b.label, b.action, b.data]), [['원래 날짜로', 'google.task.move', { id: 'a', due: '2026-12-26', back: true }]]);
  const back = await act(w, 'google.task.move', allButtons(moved)[0].data);
  assert.equal(back.text, '12/26(토)로 옮겼어요 · 가상 보고 준비');
  assert.equal(back.buttons, undefined);
  // 기한 없는 일을 내일로 → 원래(기한 없음)로
  const m2 = await act(w, 'google.task.tomorrow', { id: 'b' });
  assert.equal((await act(w, 'google.task.move', allButtons(m2)[0].data)).text, '기한 없음으로 돌렸어요 · 기한 없는 일');
  assert.equal('due' in w.tasks.find((t) => t.id === 'b'), false);
  // 이미 끝낸 일은 옮기지 않는다, 없는 할 일·이상한 값
  await act(w, 'google.task.done', { id: 'c' });
  assert.equal((await act(w, 'google.task.tomorrow', { id: 'c' })).text, '이미 끝낸 할 일이에요 · 지난 일');
  assert.match((await act(w, 'google.task.done', { id: 'zzz' })).text, /찾지 못했어요/);
  assert.match((await act(w, 'google.task.tomorrow', { id: 'zzz' })).text, /찾지 못했어요/);
  assert.match((await act(w, 'google.task.move', { id: 'a', due: '2026-99-99' })).text, /바뀐 것은 없어요/);
  assert.match((await act(w, 'google.task.done', {})).text, /바뀐 것은 없어요/);
  assert.equal(w.log.google.filter((g) => !['GET', 'POST', 'PATCH'].includes(g.method)).length, 0);
});

test('할일 목록: 9개째부터는 "외 n개", 없으면 없다고', async () => {
  const w = world();
  assert.equal((await run(w, '할일')).text, '남은 할 일이 없어요.');
  for (let i = 1; i <= 11; i++) w.tasks.push({ id: 't' + i, title: '가상 할 일 ' + i, due: `2026-12-${String(i + 10).padStart(2, '0')}T00:00:00.000Z`, status: 'needsAction' });
  const list = await run(w, '할일');
  assert.match(list.text, /^남은 할 일 11개\n/);
  assert.match(list.text, /\n외 3개$/);
  assert.equal(list.buttons.length, 9);
});

test('저장됐는지 모르면 "확인 못 했어요" + [다시 확인] — 이미 만들어졌으면 두 번 만들지 않는다', async () => {
  const w = world();
  // 구글은 만들었지만 답이 끊겼다
  w.faults.push({ match: (u, m) => m === 'POST' && u.includes('/tasks'), respond: async (handle) => { await handle(); throw new Error('reset'); } });
  const reply = await run(w, '할일', '내일 15:00 가상 자료 보내기', '메모');
  assert.equal(reply.text, '확인 못 했어요. 할 일이 만들어졌는지 모르겠어요.');
  assert.equal(reply.record, undefined);
  assert.deepEqual(allButtons(reply).map((b) => [b.label, b.action]), [['다시 확인', 'google.recheck']]);
  assert.equal(w.tasks.length, 1);
  assert.equal(alerts(w).length, 0);
  const again = await act(w, 'google.recheck', allButtons(reply)[0].data);
  assert.equal(again.text, '만들어져 있어요\n제목: 가상 자료 보내기\n날짜: 12/25(금) 15:00\n그 시각에 알려 드릴게요.');
  assert.equal(again.record.id, 'task1');
  assert.equal(w.tasks.length, 1);
  assert.equal(posts(w, '/tasks').length, 1);
  assert.deepEqual(alerts(w), [{ task_id: 'task1', at: '2026-12-25T15:00:00+09:00' }]);
});

test('다시 확인: 만들어지지 않았으면 그때 한 번 만든다, 확인이 안 되면 만들지 않고 또 묻는다', async () => {
  const w = world();
  w.faults.push({ match: (u, m) => m === 'POST' && u.includes('/tasks'), respond: () => json({}, 502) });
  const reply = await run(w, '할일', '내일 가상 자료 보내기');
  assert.equal(w.tasks.length, 0);
  w.faults.push({ match: (u, m) => m === 'GET' && u.includes('/tasks'), respond: () => json({}, 503) });
  const still = await act(w, 'google.recheck', allButtons(reply)[0].data);
  assert.equal(still.text, '아직 확인 못 했어요.');
  assert.equal(allButtons(still)[0].action, 'google.recheck');
  assert.equal(w.tasks.length, 0);
  const made = await act(w, 'google.recheck', allButtons(still)[0].data);
  assert.equal(made.text, '할 일 만들었어요\n제목: 가상 자료 보내기\n날짜: 12/25(금)');
  assert.equal(w.tasks.length, 1);
  // 같은 제목이라도 날짜가 다르면 다른 할 일이다. 띄어쓰기 차이는 같은 것으로 본다
  assert.equal((await api.findSameTask(w.ctx, { title: '가상 자료 보내기', due: '2026-12-26' })).task, null);
  assert.equal((await api.findSameTask(w.ctx, { title: '가상  자료 보내기', due: '2026-12-25' })).task.id, 'task1');
});

test('다시 확인: 단추에 다 안 담기는 긴 메모는 확인만 하고, 없으면 다시 보내라고 한다', async () => {
  const w = world();
  w.faults.push({ match: (u, m) => m === 'POST' && u.includes('/tasks'), respond: () => json({}, 502) });
  const reply = await run(w, '할일', '내일 가상 자료 보내기', '가'.repeat(1500));
  const data = allButtons(reply)[0].data;
  assert.equal(data.full, false);
  assert.equal(data.notes, '');
  assert.ok(new TextEncoder().encode(JSON.stringify(data)).length <= 2048);
  assert.equal((await act(w, 'google.recheck', data)).text, '만들어지지 않았어요. 다시 보내 주세요.');
  assert.equal(w.tasks.length, 0);
});

test('일정 12/28 14:00 가상회의 @회의실: 내 달력에 1시간짜리로, 답에 제목·날짜·요일·시각·장소·달력', async () => {
  const w = world();
  const reply = await run(w, '일정', '12/28 14:00 가상회의 @가상 회의실', '안건 메모');
  const p = posts(w, '/events');
  assert.equal(p.length, 1);
  assert.match(p[0].url, /calendars\/me%40example\.test\/events$/);
  assert.deepEqual(p[0].body, { summary: '가상회의', description: '안건 메모', location: '가상 회의실', start: { dateTime: '2026-12-28T14:00:00+09:00', timeZone: 'Asia/Seoul' }, end: { dateTime: '2026-12-28T15:00:00+09:00', timeZone: 'Asia/Seoul' } });
  assert.equal(reply.text, '일정 만들었어요\n제목: 가상회의\n날짜: 12/28(월) 14:00~15:00\n장소: 가상 회의실\n달력: 가상 내 달력');
  assert.deepEqual(reply.record, { kind: 'google_event', id: 'ev1', version: '"v1"', title: '가상회의', url: 'https://app.example.test/app/?view=calendar&date=2026-12-28' });
  assert.equal(reply.buttons, undefined);
  const day = await run(w, '일정', '12/30 가상행사');
  assert.equal(day.text, '일정 만들었어요\n제목: 가상행사\n날짜: 12/30(수) 하루 종일\n달력: 가상 내 달력');
  assert.deepEqual(posts(w, '/events')[1].body.end, { date: '2026-12-31' });
  assert.equal(gates(w, 'write').length, 2);
});

test('일정: 날짜 없음·못 알아들음·제목 없음은 만들지 않는다, 내용 없이 쓰면 다음 글을 기다린다', async () => {
  const w = world();
  for (const title of ['가상회의', '13/45 가상회의', '12/28 14:00']) {
    const reply = await run(w, '일정', title);
    assert.match(reply.text, /만들지 않았어요/);
    assert.equal(reply.record, undefined);
  }
  assert.equal(w.log.google.length, 0);
  const past = await run(w, '일정', '12/23 14:00 가상회의');
  assert.equal(past.text, '지난 날짜예요.\n제목: 가상회의\n날짜: 12/23(수) 14:00\n그래도 만들까요?');
  assert.equal(w.log.google.length, 0);
  assert.match((await act(w, 'google.event.add', allButtons(past)[0].data)).text, /^일정 만들었어요\n제목: 가상회의\n날짜: 12\/23\(수\) 14:00~15:00/);
  assert.match((await act(w, 'google.event.add', { title: '가상', day: 'x' })).text, /만들지 않았어요/);
  const ask = await run(w, '일정');
  assert.deepEqual(ask.expect, { action: 'google.event.input', data: {} });
  const made = await act(w, 'google.event.input', { input: { ...cmd(null), raw: '12/28 14:00 가상회의\n메모' } });
  assert.match(made.text, /^일정 만들었어요\n제목: 가상회의\n날짜: 12\/28\(월\) 14:00~15:00/);
  assert.equal(posts(w, '/events')[1].body.description, '메모');
});

test('기다리는 답: 전달된 글·빈 글로는 만들지 않는다', async () => {
  const w = world();
  const ask = await act(w, 'google.task.new', {});
  assert.deepEqual(ask.expect, { action: 'google.task.input', data: {} });
  const fwd = { input: { ...cmd(null), raw: '내일 가상 자료 보내기', forwarded: { from: '가상 사람', at: NOW } } };
  assert.match((await act(w, 'google.task.input', fwd)).text, /만들지 않았어요/);
  assert.match((await act(w, 'google.event.input', fwd)).text, /만들지 않았어요/);
  assert.match((await act(w, 'google.task.input', { input: { raw: '   ' } })).text, /만들지 않았어요/);
  assert.match((await act(w, 'google.task.input', {})).text, /만들지 않았어요/);
  assert.equal(w.log.google.length, 0);
  const made = await act(w, 'google.task.input', { input: { ...cmd(null), raw: '내일 가상 자료 보내기\n메모' } });
  assert.equal(made.text, '할 일 만들었어요\n제목: 가상 자료 보내기\n날짜: 12/25(금)');
  assert.equal(w.tasks[0].notes, '메모');
});

test('일정도 모르면 [다시 확인]: 같은 제목·시작이 있으면 두 번 만들지 않는다', async () => {
  const w = world();
  w.faults.push({ match: (u, m) => m === 'POST' && u.includes('/events'), respond: async (handle) => { await handle(); return json({}, 504); } });
  const reply = await run(w, '일정', '12/28 14:00 가상회의 @가상 회의실');
  assert.equal(reply.text, '확인 못 했어요. 일정이 만들어졌는지 모르겠어요.');
  assert.equal(reply.record, undefined);
  const again = await act(w, 'google.recheck', allButtons(reply)[0].data);
  assert.equal(again.text, '만들어져 있어요\n제목: 가상회의\n날짜: 12/28(월) 14:00~15:00\n장소: 가상 회의실\n달력: 가상 내 달력');
  assert.equal(posts(w, '/events').length, 1);
  assert.equal(w.events['me@example.test'].length, 1);
  // 안 만들어졌던 경우에는 그때 한 번
  const w2 = world();
  w2.faults.push({ match: (u, m) => m === 'POST' && u.includes('/events'), respond: () => json({}, 500) });
  const r2 = await run(w2, '일정', '12/28 14:00 가상회의');
  assert.match((await act(w2, 'google.recheck', allButtons(r2)[0].data)).text, /^일정 만들었어요\n제목: 가상회의/);
  assert.equal(w2.events['me@example.test'].length, 1);
  // 같은 제목이라도 시각이 다르면 다른 일정
  assert.equal((await api.findSameEvent(w2.ctx, { title: '가상회의', day: '2026-12-28', time: '15:00' })).event, null);
  assert.match((await act(w2, 'google.recheck', { kind: 'x' })).text, /바뀐 것은 없어요/);
  assert.match((await act(w2, 'google.recheck', { kind: 'task', title: '' })).text, /바뀐 것은 없어요/);
});

test('구글이 끊겨 있으면 앱에서 다시 연결하라고 답하고 아무것도 만들지 않는다', async () => {
  const w = world({ conn: null });
  for (const reply of [await run(w, '할일', '내일 가상 자료 보내기'), await run(w, '일정', '12/28 14:00 가상회의'), await run(w, '할일'), await run(w, '오늘'), await run(w, '이번주'), await act(w, 'google.task.done', { id: 'a' })]) {
    assert.equal(reply.text, '구글 연결이 끊겨 있어요. 앱 설정에서 구글 계정을 다시 연결해 주세요.');
    assert.equal(reply.record, undefined);
  }
  assert.equal(w.log.google.length, 0);
});

test('문지기가 막으면 명령도 그 말을 하고 만들지 않는다', async () => {
  const w = world({ gate: { read: { ok: true }, write: { ok: false, code: 'RATE_LIMITED' } } });
  assert.equal((await run(w, '할일', '내일 가상 자료 보내기')).text, '너무 잦아서 잠깐 막혔어요. 할 일은 만들지 않았어요. 잠시 뒤 다시 해 주세요.');
  assert.equal((await run(w, '일정', '12/28 14:00 가상회의')).text, '너무 잦아서 잠깐 막혔어요. 일정은 만들지 않았어요. 잠시 뒤 다시 해 주세요.');
  const off = world({ gate: { read: { ok: false, code: 'NOT_ALLOWED' }, write: { ok: false, code: 'NOT_ALLOWED' } } });
  assert.match((await run(off, '오늘')).text, /^이 연결로는 할 수 없어요/);
  assert.match((await run(off, '할일')).text, /^이 연결로는 할 수 없어요/);
  assert.equal(w.log.google.length + off.log.google.length, 0);
  assert.equal(w.log.service.length + off.log.service.length, 0);
});

test('끝냄·날짜 옮기기가 됐는지 모르면 같은 동작으로 [다시 확인]', async () => {
  const w = world();
  w.tasks.push({ id: 'a', title: '가상 보고 준비', due: '2026-12-26T00:00:00.000Z', status: 'needsAction' });
  w.faults.push({ match: (u, m) => m === 'PATCH', respond: () => json({}, 503) });
  const r = await act(w, 'google.task.done', { id: 'a' });
  assert.equal(r.text, '확인 못 했어요. 끝냄이 됐는지 모르겠어요.');
  assert.deepEqual(allButtons(r).map((b) => [b.action, b.data]), [['google.task.done', { id: 'a' }]]);
  assert.equal((await act(w, 'google.task.done', { id: 'a' })).text, '끝냈어요 · 가상 보고 준비');
  w.faults.push({ match: (u, m) => m === 'PATCH', respond: () => json({}, 503) });
  const m = await act(w, 'google.task.move', { id: 'a', due: '2026-12-27', back: true });
  assert.equal(m.text, '확인 못 했어요. 날짜가 옮겨졌는지 모르겠어요.');
  assert.deepEqual(allButtons(m).map((b) => [b.action, b.data]), [['google.task.move', { id: 'a', due: '2026-12-27', back: true }]]);
});

// ---- 오늘·내일·이번주 -----------------------------------------------------------------------------------------------
function agendaWorld() {
  const w = world();
  w.conn.calendar_ids = ['primary'];
  w.events['me@example.test'] = [
    timed('e2', '2026-12-24', '14:00', '15:00', '가상회의 둘', { location: '가상 회의실' }),
    timed('e1', '2026-12-24', '09:30', '10:00', '가상회의 하나'),
    allDay('e0', '2026-12-24', '2026-12-26', '가상행사'),
    timed('e3', '2026-12-25', '11:00', '12:30', '가상 간담회'),
    timed('e4', '2026-12-27', '10:00', '11:00', '일요일 일정'),
    timed('e5', '2026-12-28', '10:00', '11:00', '다음 주 일정'),
  ];
  w.tasks.push(
    { id: 'a', title: '오늘 마감', due: '2026-12-24T00:00:00.000Z', status: 'needsAction' },
    { id: 'b', title: '지난 일', due: '2026-12-22T00:00:00.000Z', status: 'needsAction' },
    { id: 'c', title: '내일 마감', due: '2026-12-25T00:00:00.000Z', status: 'needsAction' },
    { id: 'd', title: '기한 없는 일', status: 'needsAction' },
    { id: 'e', title: '다음 주 마감', due: '2026-12-29T00:00:00.000Z', status: 'needsAction' },
  );
  return w;
}
test('오늘: 하루 종일 일정 먼저·시각순, 할 일은 지난 것과 오늘 마감 — 읽기만 한다', async () => {
  const w = agendaWorld();
  const reply = await run(w, '오늘');
  assert.equal(reply.text, [
    '오늘 12/24(목)', '',
    '일정 3개', '· 하루 종일 가상행사', '· 09:30~10:00 가상회의 하나', '· 14:00~15:00 가상회의 둘 @가상 회의실', '',
    '할 일 2개', '· 지난 일 (12/22(화) 지남)', '· 오늘 마감',
  ].join('\n'));
  assert.deepEqual(allButtons(reply).map((b) => [b.label, b.action]), [['할 일 목록', 'google.task.list']]);
  assert.equal(gates(w, 'read').length, 1);
  assert.equal(gates(w, 'write').length, 0);
  assert.equal(w.log.google.filter((g) => g.method !== 'GET').length, 0);
});
test('내일: 이틀짜리 하루 종일 일정이 걸리고, 할 일은 내일 마감만', async () => {
  const reply = await run(agendaWorld(), '내일');
  assert.equal(reply.text, ['내일 12/25(금)', '', '일정 2개', '· 하루 종일 가상행사', '· 11:00~12:30 가상 간담회', '', '할 일 1개', '· 내일 마감'].join('\n'));
});
test('이번주: 오늘부터 일요일까지 날짜별로, 다음 주 것은 없다', async () => {
  const reply = await run(agendaWorld(), '이번주');
  assert.equal(reply.text, [
    '이번 주 12/24(목)~12/27(일)', '',
    '일정 6개',
    '12/24(목)', '· 하루 종일 가상행사', '· 09:30~10:00 가상회의 하나', '· 14:00~15:00 가상회의 둘 @가상 회의실', '',
    '12/25(금)', '· 하루 종일 가상행사', '· 11:00~12:30 가상 간담회', '',
    '12/27(일)', '· 10:00~11:00 일요일 일정', '',
    '할 일 3개', '· 지난 일 (12/22(화) 지남)', '· 오늘 마감 (12/24(목))', '· 내일 마감 (12/25(금))',
  ].join('\n'));
  // 일요일에는 오늘 하루
  const sun = agendaWorld();
  sun.now = Date.parse('2026-12-27T08:00:00+09:00');
  assert.match((await run(sun, '이번주')).text, /^이번 주 12\/27\(일\)~12\/27\(일\)\n\n일정 1개\n12\/27\(일\)\n· 10:00~11:00 일요일 일정/);
});
test('오늘: 아무것도 없을 때, 한쪽만 못 읽었을 때', async () => {
  const w = world();
  const empty = await run(w, '오늘');
  assert.equal(empty.text, '오늘 12/24(목)\n\n일정이 없어요.\n\n마감인 할 일이 없어요.');
  assert.equal(empty.buttons, undefined);
  const w2 = agendaWorld();
  w2.faults.push({ match: (u) => u.includes('/events'), respond: () => json({}, 503), once: false });
  assert.equal((await run(w2, '오늘')).text, '오늘 12/24(목)\n\n일정은 지금 확인 못 했어요.\n\n할 일 2개\n· 지난 일 (12/22(화) 지남)\n· 오늘 마감');
  const w3 = agendaWorld();
  w3.faults.push({ match: (u) => u.includes('/tasks'), respond: () => json({}, 503), once: false });
  assert.match((await run(w3, '오늘')).text, /일정 3개[\s\S]*할 일은 지금 확인 못 했어요\.$/);
  const w4 = agendaWorld();
  w4.faults.push({ match: () => true, respond: () => json({}, 503), once: false });
  assert.equal((await run(w4, '오늘')).text, '확인 못 했어요. 잠시 뒤 다시 해 주세요.');
});

test('날짜 풀이가 없으면 만들지 않는다(기본 feature는 commands.mjs를 그때 읽는다)', async () => {
  const none = createFeature({ parser: {} });
  const w = world();
  assert.match((await none.commands['할일'].run(w.ctx, cmd('할일', '내일 가상 자료 보내기'))).text, /만들지 않았어요/);
  assert.match((await none.commands['일정'].run(w.ctx, cmd('일정', '12/28 14:00 가상회의'))).text, /만들지 않았어요/);
  assert.equal(w.log.google.length, 0);
  // 저장소에 1번 갈래 파일이 아직 없으면 기본 feature도 만들지 않고 알린다. 있으면 실제 풀이로 만든다.
  const r = await feature.commands['할일'].run(w.ctx, cmd('할일', '내일 가상 자료 보내기'));
  if (existsSync(fileURLToPath(new URL('commands.mjs', root)))) assert.match(r.text, /^할 일 만들었어요/);
  else { assert.match(r.text, /만들지 않았어요/); assert.equal(w.tasks.length, 0); }
});

test('다른 기능이 넘기는 google.taskAdd: 제목을 날짜로 풀지 않고 글자 그대로, 날짜는 오늘', async () => {
  const w = world();
  // 전달한 글의 첫 줄이 날짜 말로 시작해도 풀지 않는다(자료이지 명령이 아니다)
  const reply = await act(w, 'google.taskAdd', { title: '내일 15:00 가상회의 자료 보내 주세요', notes: '가상 사람 · 12/24 09:00\n본문 둘째 줄', source: 'forward' });
  assert.deepEqual(posts(w, '/tasks').map((p) => p.body), [{ title: '내일 15:00 가상회의 자료 보내 주세요', notes: '가상 사람 · 12/24 09:00\n본문 둘째 줄', due: '2026-12-24T00:00:00.000Z' }]);
  assert.equal(reply.text, '할 일 만들었어요\n제목: 내일 15:00 가상회의 자료 보내 주세요\n날짜: 12/24(목)');
  assert.equal(reply.record.kind, 'google_task');
  assert.equal(reply.buttons, undefined);
  assert.equal(alerts(w).length, 0);
  assert.equal(gates(w, 'write').length, 1);
  // 제목이 없으면 만들지 않는다. 문지기가 막으면 그 말을 한다
  for (const d of [{}, { title: '   ' }, { title: 42 }, null]) assert.match((await act(w, 'google.taskAdd', d)).text, /만들지 않았어요/);
  assert.equal(w.tasks.length, 1);
  const off = world({ gate: { read: { ok: true }, write: { ok: false, code: 'NOT_ALLOWED' } } });
  assert.equal((await act(off, 'google.taskAdd', { title: '가상 할 일' })).text, '이 연결로는 할 수 없어요. 할 일은 만들지 않았어요.');
  assert.equal(off.log.google.length, 0);
  // 긴 설명이 붙은 채 저장 여부를 모르면 [다시 확인]은 확인만 한다
  const w2 = world();
  w2.faults.push({ match: (u, m) => m === 'POST' && u.includes('/tasks'), respond: async (handle) => { await handle(); return json({}, 503); } });
  const r2 = await act(w2, 'google.taskAdd', { title: '가상 할 일', notes: '가'.repeat(3000), source: 'forward' });
  assert.equal(r2.text, '확인 못 했어요. 할 일이 만들어졌는지 모르겠어요.');
  assert.match((await act(w2, 'google.recheck', allButtons(r2)[0].data)).text, /^만들어져 있어요\n제목: 가상 할 일\n날짜: 12\/24\(목\)$/);
  assert.equal(w2.tasks.length, 1);
});
