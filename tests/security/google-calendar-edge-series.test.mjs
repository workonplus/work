import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { withOwner } from './helpers/owner-member.mjs';
import { withEdgeShared } from './helpers/edge-shared.mjs';
import { createFakeGoogle, createFakeDb, occurrences } from './helpers/fake-google-series.mjs';
import { createSeries } from '../../supabase/functions/google-calendar/series.ts';

// CAL-반복일정수정(요청 #5206): 반복 일정을 [이 일정만 / 이후 모두 / 전체]로 고치고 지우고 되돌리는 서버 길.
// 운영 handler(index.ts)와 series.ts를 그대로 돌리고, Google만 가짜(helpers/fake-google-series.mjs)다. 값은 모두 지어낸 것이다.
const source = stripTypeScriptTypes(withEdgeShared(readFileSync(new URL('../../supabase/functions/google-calendar/index.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, ''), { mode: 'strip' });
function harness(seed, tables = {}) {
  let handler;
  const google = createFakeGoogle(seed), db = createFakeDb(tables);
  const admin = { auth: { getUser: async () => ({ data: { user: { id: 'user-a' } }, error: null }) }, from: () => { const b = { select: () => b, eq: () => b, in: () => b, update: () => b, maybeSingle: async () => ({ data: { access_token: 'synthetic', token_expires_at: new Date(Date.now() + 3600000).toISOString() }, error: null }), then: r => r({ data: [], error: null }) }; return b; } };
  const createClient = (_url, _key, options) => options?.global?.headers?.Authorization ? db : admin;
  new Function('Deno', 'createClient', 'fetch', 'createSeries', 'createEventFiles', source)({ env: { get: key => ({ SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service', SUPABASE_ANON_KEY: 'synthetic-public' }[key]) }, serve: fn => handler = fn }, withOwner(createClient), google.fetch, createSeries, () => ({}));
  const send = async (method, query, body) => { const r = await handler(new Request('https://sb.example/functions/v1/google-calendar' + query, { method, headers: { Authorization: 'Bearer user-token' }, body: body ? JSON.stringify(body) : undefined })); return { status: r.status, body: await r.json() }; };
  return { google, db, post: body => send('POST', '', { calendar_id: 'cal', ...body }), event: id => send('GET', `?action=event&calendarId=cal&eventId=${encodeURIComponent(id)}`), writes: () => google.calls.filter(c => c.method !== 'GET') };
}
// 매주 수요일 10:00~11:00(서울), 2027-01-06부터. 회차 id의 원래 시작은 UTC(01:00Z).
const weekly = (extra = {}) => ({ id: 'ser', summary: '합성 회의', location: '가상 회의실', description: '', start: { dateTime: '2027-01-06T10:00:00+09:00', timeZone: 'Asia/Seoul' }, end: { dateTime: '2027-01-06T11:00:00+09:00', timeZone: 'Asia/Seoul' }, recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE'], organizer: { self: true }, ...extra });
const inst = day => `ser_202701${day}T010000Z`;
const edit = (day, extra = {}) => ({ action: 'update-event', event_id: inst(day), title: '합성 회의', memo: '', location: '가상 회의실', all_day: false, start_iso: `2027-01-${day}T01:00:00.000Z`, end_iso: `2027-01-${day}T02:00:00.000Z`, ...extra });
const starts = (h, n = 8) => h.google.visible().slice(0, n).map(e => e.start);
const titles = (h, n = 8) => h.google.visible().slice(0, n).map(e => e.title);

test('옛 화면(범위 없음)은 지금 그대로: 그 회차 하나만 PATCH하고 본 일정은 읽지도 쓰지도 않는다', async () => {
  const h = harness([weekly()]);
  const r = await h.post(edit('20', { title: '이번만' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(h.writes().map(c => [c.method, c.path.split('/').pop()]), [['PATCH', inst('20')]]);
  assert.equal(h.google.store.get('ser').summary, '합성 회의');
  assert.equal(r.body.event.recurringEventId, 'ser');
  assert.equal(r.body.undo, undefined);
});

test('읽기: 반복 일정이면 규칙·글·첫 회차인지·본 일정 판을 같이 준다(참석자·만든 사람 주소는 주지 않는다)', async () => {
  const h = harness([weekly({ attendees: [{ email: 'guest@example.invalid' }], creator: { email: 'me@example.invalid', self: true } }), { id: 'one', summary: '한 번', start: { date: '2027-01-06' }, end: { date: '2027-01-07' } }]);
  const first = await h.event(inst('06')), third = await h.event(inst('20')), plain = await h.event('one');
  assert.deepEqual(third.body.event.series, { id: 'ser', etag: h.google.store.get('ser').etag, rule: { freq: 'weekly', interval: 1, days: [3], until: null, count: null }, text: '매주 수', complex: false, first: false, locked: false });
  assert.equal(first.body.event.series.first, true);
  assert.equal(plain.body.event.series, undefined);
  assert.doesNotMatch(JSON.stringify([first.body, third.body]), /example\.invalid/);
});

test('전체: 제목만 고치면 본 일정 제목만 바뀌고 첫 회 날짜·시간대·규칙은 그대로다', async () => {
  const h = harness([weekly()]);
  const r = await h.post(edit('20', { scope: 'all', title: '새 이름' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const m = h.google.store.get('ser');
  assert.equal(m.summary, '새 이름');
  assert.deepEqual([m.start.dateTime, m.start.timeZone, m.end.dateTime], ['2027-01-06T10:00:00', 'Asia/Seoul', '2027-01-06T11:00:00']);
  assert.deepEqual(m.recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=WE']);
  assert.deepEqual(h.writes().map(c => c.method), ['PATCH']);
  assert.equal(r.body.scope, 'all');
  assert.equal(r.body.event.id, inst('20'));
});

test('전체: 세 번째 회차를 1시간 늦추면 차이만 더한다 — 첫 회는 1월 6일 11시이고 20일로 옮겨 가지 않는다', async () => {
  const h = harness([weekly()]);
  const r = await h.post(edit('20', { scope: 'all', start_iso: '2027-01-20T02:00:00.000Z', end_iso: '2027-01-20T03:30:00.000Z' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const m = h.google.store.get('ser');
  assert.deepEqual([m.start.dateTime, m.end.dateTime, m.start.timeZone], ['2027-01-06T11:00:00', '2027-01-06T12:30:00', 'Asia/Seoul']);
  assert.deepEqual(starts(h, 3), ['2027-01-06T02:00:00.000Z', '2027-01-13T02:00:00.000Z', '2027-01-20T02:00:00.000Z']);
  assert.equal(r.body.event.id, 'ser_20270120T020000Z');
});

test('전체: 다른 요일로 옮기면 매주 요일도 같이 옮겨진다(수 → 금)', async () => {
  const h = harness([weekly()]);
  const r = await h.post(edit('20', { scope: 'all', start_iso: '2027-01-22T01:00:00.000Z', end_iso: '2027-01-22T02:00:00.000Z' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(h.google.store.get('ser').recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=FR']);
  assert.deepEqual(starts(h, 2), ['2027-01-08T01:00:00.000Z', '2027-01-15T01:00:00.000Z']);
});

test('전체로 시각을 옮겨도 지운 회차는 지운 채, 따로 고친 회차는 고친 채 남는다(두 벌·되살아남 없음)', async () => {
  const h = harness([weekly()]);
  await h.post({ action: 'delete-event', event_id: inst('13') });
  await h.post(edit('27', { title: '따로 고친 회차' }));
  const r = await h.post(edit('20', { scope: 'all', start_iso: '2027-01-20T03:00:00.000Z', end_iso: '2027-01-20T04:00:00.000Z' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(h.google.visible().slice(0, 4).map(e => [e.start, e.title]), [['2027-01-06T03:00:00.000Z', '합성 회의'], ['2027-01-20T03:00:00.000Z', '합성 회의'], ['2027-01-27T03:00:00.000Z', '따로 고친 회차'], ['2027-02-03T03:00:00.000Z', '합성 회의']]);
  assert.match(h.google.store.get('ser').recurrence.join('\n'), /EXDATE;TZID=Asia\/Seoul:20270113T120000/);
  // 되돌리기: 시각·지운 회차·따로 고친 회차가 모두 원래대로.
  const back = await h.post({ action: 'undo-series', undo: r.body.undo });
  assert.equal(back.body.ok, true, JSON.stringify(back.body));
  assert.deepEqual(h.google.visible().slice(0, 4).map(e => [e.start, e.title]), [['2027-01-06T01:00:00.000Z', '합성 회의'], ['2027-01-20T01:00:00.000Z', '합성 회의'], ['2027-01-27T01:00:00.000Z', '따로 고친 회차'], ['2027-02-03T01:00:00.000Z', '합성 회의']]);
});

test('전체를 한 주 뒤로 옮겨 옛 회차와 새 회차의 id가 겹쳐도 따로 고친 것이 엉뚱한 회차에 붙지 않는다', async () => {
  const h = harness([weekly()]);
  await h.post(edit('13', { title: '둘째 주만' }));
  const r = await h.post(edit('06', { scope: 'all', start_iso: '2027-01-13T01:00:00.000Z', end_iso: '2027-01-13T02:00:00.000Z' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(h.google.visible().slice(0, 3).map(e => [e.start, e.title]), [['2027-01-13T01:00:00.000Z', '합성 회의'], ['2027-01-20T01:00:00.000Z', '둘째 주만'], ['2027-01-27T01:00:00.000Z', '합성 회의']]);
  await h.post({ action: 'undo-series', undo: r.body.undo });
  assert.deepEqual(h.google.visible().slice(0, 3).map(e => [e.start, e.title]), [['2027-01-06T01:00:00.000Z', '합성 회의'], ['2027-01-13T01:00:00.000Z', '둘째 주만'], ['2027-01-20T01:00:00.000Z', '합성 회의']]);
});

test('이후 모두: 앞 묶음은 그 회차 1초 전에 끝나고(UTC 꼴 UNTIL), 새 묶음이 그 회차부터 이어진다 — 사라지거나 두 벌이 되지 않는다', async () => {
  const h = harness([weekly()]);
  const before = starts(h, 8);
  const r = await h.post(edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-00000001' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(h.google.store.get('ser').recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270120T005959Z']);
  assert.deepEqual(starts(h, 8), before);
  assert.deepEqual(titles(h, 4), ['합성 회의', '합성 회의', '바뀐 회의', '바뀐 회의']);
  const made = [...h.google.store.values()].find(e => e.id !== 'ser' && e.recurrence);
  assert.deepEqual([made.start.dateTime, made.start.timeZone, made.recurrence, made.location], ['2027-01-20T10:00:00', 'Asia/Seoul', ['RRULE:FREQ=WEEKLY;BYDAY=WE'], '가상 회의실']);
  assert.match(made.id, /^[0-9a-f]{64}$/);
  assert.equal(r.body.event.id, `${made.id}_20270120T010000Z`);
  // 순서: 새 묶음을 먼저 만들고, 앞 묶음은 읽은 판일 때만(If-Match) 끝낸다.
  const w = h.writes();
  assert.deepEqual([w[0].method, w[1].method, w[1].path.endsWith('/ser')], ['POST', 'PATCH', true]);
  assert.ok(w[1].ifMatch);
});

test('이후 모두: 뒤쪽의 따로 고친 회차·지운 회차는 새 묶음으로 옮겨지고, 앞쪽 것은 그대로다', async () => {
  const h = harness([weekly()]);
  await h.post(edit('13', { title: '앞쪽 따로' }));
  await h.post(edit('27', { title: '뒤쪽 따로', location: '다른 곳' }));
  await h.post({ action: 'delete-event', event_id: 'ser_20270203T010000Z' });
  const r = await h.post(edit('20', { scope: 'following', location: '새 장소' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.exceptions_lost, undefined);
  assert.deepEqual(h.google.visible().slice(0, 5).map(e => [e.start.slice(0, 10), e.title, e.location]), [['2027-01-06', '합성 회의', '가상 회의실'], ['2027-01-13', '앞쪽 따로', '가상 회의실'], ['2027-01-20', '합성 회의', '새 장소'], ['2027-01-27', '뒤쪽 따로', '다른 곳'], ['2027-02-10', '합성 회의', '새 장소']]);
  // 되돌리기 한 번에 원래 한 묶음으로(따로 고친 것·지운 것 포함).
  const back = await h.post({ action: 'undo-series', undo: r.body.undo });
  assert.equal(back.body.ok, true, JSON.stringify(back.body));
  assert.deepEqual(h.google.store.get('ser').recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=WE']);
  assert.deepEqual(h.google.visible().slice(0, 5).map(e => [e.id, e.title, e.location]), [[inst('06'), '합성 회의', '가상 회의실'], [inst('13'), '앞쪽 따로', '가상 회의실'], [inst('20'), '합성 회의', '가상 회의실'], [inst('27'), '뒤쪽 따로', '다른 곳'], ['ser_20270210T010000Z', '합성 회의', '가상 회의실']]);
});

test('첫 회차에서 이후 모두는 전체와 같다(새 묶음을 만들지 않는다)', async () => {
  const h = harness([weekly()]);
  const r = await h.post(edit('06', { scope: 'following', title: '처음부터' }));
  assert.equal(r.body.scope, 'all');
  assert.deepEqual(h.writes().map(c => c.method), ['PATCH']);
  assert.equal(h.google.store.size, 1);
});

test('종일 반복: 이후 모두의 UNTIL은 날짜 꼴(전날)이고 새 묶음도 종일이다', async () => {
  const h = harness([{ id: 'day', summary: '합성 당번', start: { date: '2027-01-04' }, end: { date: '2027-01-05' }, recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO'], organizer: { self: true } }]);
  const r = await h.post({ action: 'update-event', event_id: 'day_20270118', scope: 'following', title: '바뀐 당번', memo: '', all_day: true, start_date: '2027-01-19', end_date: '2027-01-19' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(h.google.store.get('day').recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270117']);
  const made = [...h.google.store.values()].find(e => e.id !== 'day');
  assert.deepEqual([made.start, made.end, made.recurrence], [{ date: '2027-01-19' }, { date: '2027-01-20' }, ['RRULE:FREQ=WEEKLY;BYDAY=TU']]);
  assert.deepEqual(starts(h, 4), ['2027-01-04', '2027-01-11', '2027-01-19', '2027-01-26']);
});

test('전체: 시간 일정을 종일로 바꾸면 끝나는 날(UNTIL)과 지운 회차도 날짜 꼴로 바뀐다', async () => {
  const h = harness([weekly({ recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270224T145959Z'] })]);
  await h.post({ action: 'delete-event', event_id: inst('13') });
  const r = await h.post({ action: 'update-event', event_id: inst('20'), scope: 'all', title: '합성 회의', memo: '', all_day: true, start_date: '2027-01-20', end_date: '2027-01-20' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const m = h.google.store.get('ser');
  assert.deepEqual([m.start, m.recurrence], [{ date: '2027-01-06' }, ['RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270224', 'EXDATE;VALUE=DATE:20270113']]);
  assert.deepEqual(starts(h, 3), ['2027-01-06', '2027-01-20', '2027-01-27']);
});

test('매월 말일(앱이 나타낼 수 없는 규칙): 글로만 알려 주고, 제목·시각은 고쳐도 규칙은 그대로 옮긴다. 날짜 옮기기는 거절한다', async () => {
  const seed = { id: 'end', summary: '합성 마감', start: { dateTime: '2027-01-31T09:00:00+09:00', timeZone: 'Asia/Seoul' }, end: { dateTime: '2027-01-31T10:00:00+09:00', timeZone: 'Asia/Seoul' }, recurrence: ['RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'], organizer: { self: true } };
  const h = harness([seed]);
  const info = (await h.event('end_20270228T000000Z')).body.event.series;
  assert.deepEqual([info.rule, info.complex, info.text], [null, true, '매월 말일']);
  const body = { action: 'update-event', event_id: 'end_20270228T000000Z', scope: 'following', title: '바뀐 마감', memo: '', all_day: false, start_iso: '2027-02-28T01:00:00.000Z', end_iso: '2027-02-28T02:00:00.000Z' };
  const r = await h.post(body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const made = [...h.google.store.values()].find(e => e.id !== 'end');
  assert.deepEqual([made.recurrence, made.start.dateTime], [['RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'], '2027-02-28T10:00:00']);
  assert.deepEqual(starts(h, 4), ['2027-01-31T00:00:00.000Z', '2027-02-28T01:00:00.000Z', '2027-03-31T01:00:00.000Z', '2027-04-30T01:00:00.000Z']);
  const h2 = harness([seed]);
  const moved = await h2.post({ ...body, start_iso: '2027-02-27T00:00:00.000Z', end_iso: '2027-02-27T01:00:00.000Z' });
  assert.equal(moved.status, 400);
  assert.match(moved.body.error, /이 반복 규칙은 날짜를 옮길 수 없어요/);
  assert.equal(h2.writes().length, 0);
});

test('횟수로 끝나는 규칙: 이후 모두로 나눠도 전체 횟수가 늘지 않는다(앞 2회 + 뒤 3회 = 5회)', async () => {
  const h = harness([weekly({ recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=5'] })]);
  const r = await h.post(edit('20', { scope: 'following', title: '뒤쪽' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const made = [...h.google.store.values()].find(e => e.id !== 'ser');
  assert.deepEqual(made.recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=3']);
  assert.deepEqual(titles(h, 9), ['합성 회의', '합성 회의', '뒤쪽', '뒤쪽', '뒤쪽']);
});

test('반복 규칙 바꾸기: 전체를 격주 화·목, 3월 말까지로 / 반복 없애기는 보던 날짜의 일정 하나로', async () => {
  const h = harness([weekly()]);
  const r = await h.post(edit('20', { scope: 'all', recurrence: { freq: 'weekly', interval: 2, days: [2, 4], until: '2027-03-31' } }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(h.google.store.get('ser').recurrence, ['RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270331T145959Z']);
  const h2 = harness([weekly()]);
  const none = await h2.post(edit('20', { scope: 'all', recurrence: null }));
  assert.equal(none.status, 200, JSON.stringify(none.body));
  assert.deepEqual(h2.google.visible().map(e => [e.id, e.start]), [['ser', '2027-01-20T01:00:00.000Z']]);
  const bad = await harness([weekly()]).post(edit('20', { scope: 'all', recurrence: { freq: 'hourly' } }));
  assert.equal(bad.status, 400);
});

test('반복이 아닌 일정에 반복 넣기 · 새 일정에 반복 넣기: 규칙 한 줄과 시간대', async () => {
  const h = harness([{ id: 'one', summary: '한 번', start: { dateTime: '2027-01-06T10:00:00+09:00' }, end: { dateTime: '2027-01-06T11:00:00+09:00' }, organizer: { self: true } }]);
  const r = await h.post({ action: 'update-event', event_id: 'one', scope: 'this', recurrence: { freq: 'monthly', interval: 1 }, title: '한 번', memo: '', all_day: false, start_iso: '2027-01-06T01:00:00.000Z', end_iso: '2027-01-06T02:00:00.000Z' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([h.google.store.get('one').recurrence, h.google.store.get('one').start.timeZone], [['RRULE:FREQ=MONTHLY'], 'Asia/Seoul']);
  await h.post({ action: 'undo-series', undo: r.body.undo });
  assert.equal(h.google.store.get('one').recurrence, undefined);
  const made = await h.post({ action: 'create-event', title: '새 반복', memo: '', location: '', all_day: true, start_date: '2027-02-01', end_date: '2027-02-01', recurrence: { freq: 'daily', interval: 3, count: 4 } });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  assert.deepEqual(h.google.store.get(made.body.event.id).recurrence, ['RRULE:FREQ=DAILY;INTERVAL=3;COUNT=4']);
  assert.equal(made.body.event.recurring, true);
});

test('중간 실패: 앞 묶음을 끝내지 못하면 새 묶음을 지워 원래대로 둔다(사라지지도 두 벌이 되지도 않는다)', async () => {
  const h = harness([weekly()]);
  const before = h.google.visible().slice(0, 8);
  h.google.failNext('PATCH', c => c.path.endsWith('/ser'), 500, 2);
  const r = await h.post(edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-00000002' }));
  assert.equal(r.status, 400);
  assert.deepEqual(h.google.visible().slice(0, 8), before);
  assert.deepEqual(h.writes().map(c => c.method), ['POST', 'PATCH', 'PATCH', 'DELETE']);
  // 같은 요청을 다시 보내면(지워 둔 id를 되살려) 한 번만 적용된다.
  const again = await h.post(edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-00000002' }));
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.deepEqual(h.google.visible().slice(0, 8).map(e => e.start), before.map(e => e.start));
  assert.deepEqual(titles(h, 4), ['합성 회의', '합성 회의', '바뀐 회의', '바뀐 회의']);
});

test('중간 실패 뒤 치우기도 실패: 두 벌일 수 있다고 사실대로 답하고, 같은 요청을 다시 보내면 이어서 마무리한다', async () => {
  const h = harness([weekly()]);
  const before = starts(h, 8);
  h.google.failNext('PATCH', c => c.path.endsWith('/ser'), 500, 2);
  h.google.failNext('DELETE', () => true, 500, 1);
  const r = await h.post(edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-00000003' }));
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.ok, r.body.partial_failure, r.body.failed_stage], [false, true, 'split']);
  assert.equal(h.google.visible().slice(0, 12).filter(e => e.start === '2027-01-20T01:00:00.000Z').length, 2);
  const again = await h.post(edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-00000003' }));
  assert.equal(again.body.ok, true, JSON.stringify(again.body));
  assert.deepEqual(starts(h, 8), before);
  assert.equal([...h.google.store.values()].filter(e => e.recurrence).length, 2);
});

test('같은 저장이 두 번 가도 한 번만: 두 번째는 쓰지 않고 같은 결과를 답한다(이후 모두 · 전체)', async () => {
  const h = harness([weekly()]);
  const body = edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-00000004' });
  const a = await h.post(body), n = h.writes().length, b = await h.post(body);
  assert.equal(b.status, 200, JSON.stringify(b.body));
  assert.deepEqual([b.body.ok, b.body.repeated, h.writes().length], [true, true, n]);
  assert.equal([...h.google.store.values()].filter(e => e.recurrence).length, 2);
  assert.equal(a.body.event.recurringEventId, b.body.event.id);
  const h2 = harness([weekly()]);
  const all = edit('20', { scope: 'all', start_iso: '2027-01-20T02:00:00.000Z', end_iso: '2027-01-20T03:00:00.000Z', request_id: 'req-00000005' });
  await h2.post(all); const n2 = h2.writes().length; const second = await h2.post(all);
  assert.deepEqual([second.body.ok, second.body.repeated, h2.writes().length], [true, true, n2]);
  assert.equal(h2.google.store.get('ser').start.dateTime, '2027-01-06T11:00:00');
});

test('그사이 바뀐 것을 덮지 않는다: 본 일정 판이 다르면 쓰지 않고, 쓰는 순간 바뀌었으면 새 묶음을 치운다', async () => {
  const h = harness([weekly()]);
  const stale = h.google.store.get('ser').etag;
  h.google.touch('ser');
  for (const scope of ['all', 'following']) {
    const r = await h.post(edit('20', { scope, title: '덮어쓰기', series_etag: stale }));
    assert.deepEqual([r.status, r.body.code], [400, 'changed']);
  }
  assert.equal(h.writes().length, 0);
  const one = await h.post(edit('20', { scope: 'this', title: '덮어쓰기', etag: '"old"' }));
  assert.deepEqual([one.status, one.body.code, h.google.store.has(inst('20'))], [400, 'changed', false]);
  // 읽은 뒤 쓰기 전에 바뀐 경우(If-Match 412).
  const h2 = harness([weekly()]);
  h2.google.failNext('PATCH', c => c.path.endsWith('/ser'), 412, 1);
  const r2 = await h2.post(edit('20', { scope: 'following', title: '덮어쓰기' }));
  assert.deepEqual([r2.status, r2.body.code], [400, 'changed']);
  assert.equal(h2.google.visible().slice(0, 8).filter(e => e.start === '2027-01-20T01:00:00.000Z').length, 1);
});

test('지우기: 이 일정만 · 이후 모두 · 전체, 그리고 셋 다 되돌리기', async () => {
  for (const [scope, left] of [['this', ['2027-01-06', '2027-01-13', '2027-01-27']], ['following', ['2027-01-06', '2027-01-13']], ['all', []]]) {
    const h = harness([weekly()]);
    await h.post(edit('27', { title: '따로' }));
    const before = h.google.visible().slice(0, 6);
    const r = await h.post({ action: 'delete-event', event_id: inst('20'), scope });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(h.google.visible().slice(0, 3).map(e => e.start.slice(0, 10)), left.slice(0, 3), scope);
    if (scope === 'following') assert.equal(h.google.visible().length, 2);
    const back = await h.post({ action: 'undo-series', undo: r.body.undo });
    assert.equal(back.body.ok, true, scope + JSON.stringify(back.body));
    assert.deepEqual(h.google.visible().slice(0, 6), before, scope);
  }
});

test('되돌리기는 그사이 바뀐 일정을 덮지 않고, 모양이 다른 되돌리기 표는 받지 않는다', async () => {
  const h = harness([weekly()]);
  const r = await h.post(edit('20', { scope: 'all', title: '새 이름' }));
  h.google.touch('ser');
  const n = h.writes().length;
  const back = await h.post({ action: 'undo-series', undo: r.body.undo });
  assert.deepEqual([back.status, back.body.code], [400, 'changed']);
  assert.equal(h.google.store.get('ser').summary, '새 이름');
  for (const undo of [null, { v: 1, calendar_id: 'other', steps: r.body.undo.steps }, { v: 1, calendar_id: 'cal', steps: [{ op: 'patch', id: 'ser', body: { attendees: [{ email: 'x@example.invalid' }] } }] }, { v: 1, calendar_id: 'cal', steps: [{ op: 'patch', id: 'ser', body: { status: 'cancelled' } }] }, { v: 1, calendar_id: 'cal', steps: [{ op: 'insert', id: 'x' }] }, { v: 1, calendar_id: 'cal', steps: [{ op: 'relink', spec: { from: 'a', to: 'b' } }] }]) {
    const bad = await h.post({ action: 'undo-series', undo });
    assert.equal(bad.status, 400, JSON.stringify(undo));
  }
  assert.equal(h.writes().length, n + 1); // 판이 달라 거절된 되돌리기 요청 한 번뿐
});

test('참석자가 있는 일정: 초대 메일을 보내지 않고(sendUpdates=none) 참석자는 새 묶음에 그대로, 화면 답에는 없다', async () => {
  const h = harness([weekly({ attendees: [{ email: 'guest@example.invalid', responseStatus: 'accepted' }] })]);
  const r = await h.post(edit('20', { scope: 'following', title: '바뀐 회의' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  for (const c of h.writes()) assert.equal(c.query.sendUpdates, 'none', c.method + ' ' + c.path);
  const made = [...h.google.store.values()].find(e => e.id !== 'ser' && e.recurrence);
  assert.deepEqual(made.attendees, [{ email: 'guest@example.invalid', responseStatus: 'accepted' }]);
  assert.doesNotMatch(JSON.stringify(r.body), /example\.invalid|attendees/);
});

test('초대받은 일정(남이 만든 묶음)은 이후 모두·전체로 고치지 못한다. 쓰기 없음', async () => {
  const h = harness([weekly({ organizer: { email: 'host@example.invalid', self: false } })]);
  for (const scope of ['following', 'all']) {
    const r = await h.post(edit('20', { scope, title: '남의 일정' }));
    assert.equal(r.status, 400);
    assert.match(r.body.error, /초대받은 일정은 이 일정만/);
  }
  const d = await h.post({ action: 'delete-event', event_id: inst('20'), scope: 'following' });
  assert.equal(d.status, 400);
  assert.equal(h.writes().length, 0);
  assert.equal((await h.event(inst('20'))).body.event.series.locked, true);
});

test('우리 기록 잇기: 회차 id가 바뀌면 사업영역 주요 일정·사업 보고·보고할 일정·주간보고 표시의 id를 새 id로 옮기고, 되돌리면 돌아온다', async () => {
  const tables = () => ({
    app_project_milestones: [{ id: 'm1', google_calendar_id: 'cal', google_event_id: inst('27') }, { id: 'm0', google_calendar_id: 'cal', google_event_id: inst('13') }],
    app_meetings: [{ id: 'g1', google_calendar_id: 'cal', google_event_id: inst('20') }],
    app_calendar_report_plans: [{ id: 'p1', workspace_id: 'w', google_event_id: inst('27'), google_calendar_id: 'cal', state: 'on', created_at: 'x' }],
    app_report_line_marks: [{ id: 'k1', workspace_id: 'w', ref_kind: 'event', ref_key: inst('27'), choice: 'out', created_at: 'x', updated_at: 'x' }, { id: 'k0', workspace_id: 'w', ref_kind: 'meeting', ref_key: inst('27') }],
  });
  const h = harness([weekly()], tables());
  const r = await h.post(edit('20', { scope: 'following', title: '바뀐 회의' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.links_failed, undefined);
  const n = [...h.google.store.values()].find(e => e.id !== 'ser' && e.recurrence).id;
  assert.deepEqual(h.db.data.app_project_milestones.map(x => x.google_event_id).sort(), [`${n}_20270127T010000Z`, inst('13')].sort());
  assert.equal(h.db.data.app_meetings[0].google_event_id, `${n}_20270120T010000Z`);
  assert.deepEqual(h.db.data.app_calendar_report_plans.map(x => [x.google_event_id, x.state, x.created_at]), [[`${n}_20270127T010000Z`, 'on', undefined]]);
  assert.deepEqual(h.db.data.app_report_line_marks.map(x => x.ref_key).sort(), [`${n}_20270127T010000Z`, inst('27')].sort());
  await h.post({ action: 'undo-series', undo: r.body.undo });
  assert.deepEqual(h.db.data.app_project_milestones.map(x => x.google_event_id).sort(), [inst('13'), inst('27')]);
  assert.equal(h.db.data.app_meetings[0].google_event_id, inst('20'));
  assert.equal(h.db.data.app_calendar_report_plans[0].google_event_id, inst('27'));
  // 전체로 시각을 옮기면 같은 본 일정 안에서 회차 id만 바뀐다.
  const h2 = harness([weekly()], tables());
  await h2.post(edit('20', { scope: 'all', start_iso: '2027-01-20T02:00:00.000Z', end_iso: '2027-01-20T03:00:00.000Z' }));
  assert.deepEqual(h2.db.data.app_project_milestones.map(x => x.google_event_id).sort(), ['ser_20270113T020000Z', 'ser_20270127T020000Z']);
  // 제목만 고치는 전체는 id가 그대로라 표를 건드리지 않는다.
  const h3 = harness([weekly()], tables());
  await h3.post(edit('20', { scope: 'all', title: '새 이름' }));
  assert.deepEqual(h3.db.data, tables());
});

test('전체를 다른 캘린더로: 본 일정을 옮기고 우리 기록의 캘린더 칸도 맞춘다(되돌리기는 주지 않는다)', async () => {
  const h = harness([weekly()], { app_project_milestones: [{ id: 'm1', google_calendar_id: 'cal', google_event_id: inst('27') }] });
  const r = await h.post(edit('20', { scope: 'all', title: '옮긴 회의', target_calendar_id: 'other' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.ok, r.body.undo, r.body.event.calendarId], [true, null, 'other']);
  assert.equal(h.db.data.app_project_milestones[0].google_calendar_id, 'other');
  assert.ok(h.google.calls.some(c => c.path.endsWith('/ser/move') && c.query.destination === 'other' && c.query.sendUpdates === 'none'));
});

test('가짜 서버 자체 확인: 규칙 펼치기(매주·말일·횟수·끝나는 날)', () => {
  const day = e => occurrences(e).slice(0, 4).map(n => new Date(n).toISOString().slice(0, 10));
  assert.deepEqual(day(weekly()), ['2027-01-06', '2027-01-13', '2027-01-20', '2027-01-27']);
  assert.deepEqual(day({ start: { date: '2027-01-31' }, end: { date: '2027-02-01' }, recurrence: ['RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'] }), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.equal(occurrences(weekly({ recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=3'] })).length, 3);
  assert.equal(occurrences(weekly({ recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270120T005959Z'] })).length, 2);
});
