import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, weekly, inst, edit, starts, titles } from './helpers/series-harness.mjs';

// CAL-반복일정수정(요청 #5206) 독립 검토에서 막힌 것들: 본 일정 id로 온 요청, "쓰였는데 답만 못 받음", 규칙 줄 그대로 두기,
// 횟수·따로 더한 날·화상 회의·알림만 다른 회차·먼 미래의 예외, 초대받은 묶음 삭제, 지운 일정 되살리기의 뒷길. 값은 모두 지어낸 것이다.
const NEED_DAY = '반복 일정의 날짜를 달력에서 선택해 주세요.';
const made = h => [...h.google.store.values()].find(e => e.id !== 'ser' && e.recurrence && !e.recurringEventId && e.status !== 'cancelled');
const shape = h => h.google.visible().slice(0, 10).map(e => `${e.start.slice(0, 16)} ${e.title}`);

// ── 막음 1: 받은 id가 회차가 아니라 본 일정 ──
test('본 일정 id로는 이 일정만·이후 모두로 고치거나 지우지 않는다(묶음 전체가 바뀌지 않는다). 쓰기 없음', async () => {
  const h = harness([weekly()]);
  const before = shape(h);
  for (const scope of ['this', 'following']) {
    const d = await h.post({ action: 'delete-event', event_id: 'ser', scope });
    assert.deepEqual([d.status, d.body.error], [400, NEED_DAY], 'delete ' + scope);
    const u = await h.post({ ...edit('06', { scope, title: '바뀜' }), event_id: 'ser' });
    assert.deepEqual([u.status, u.body.error], [400, NEED_DAY], 'update ' + scope);
  }
  assert.equal(h.writes().length, 0);
  assert.deepEqual(shape(h), before);
});

test('범위 없는 옛 요청도 본 일정 id면 거절한다(고치기·지우기 모두). 회차 id와 반복 아닌 일정은 지금 그대로', async () => {
  const h = harness([weekly(), { id: 'one', summary: '한 번', start: { dateTime: '2027-01-05T10:00:00+09:00' }, end: { dateTime: '2027-01-05T11:00:00+09:00' }, organizer: { self: true } }]);
  const before = shape(h);
  const u = await h.post({ ...edit('06', { title: '통째로' }), event_id: 'ser' });
  const d = await h.post({ action: 'delete-event', event_id: 'ser' });
  assert.deepEqual([u.status, u.body.error, d.status, d.body.error], [400, NEED_DAY, 400, NEED_DAY]);
  assert.equal(h.writes().length, 0);
  assert.deepEqual(shape(h), before);
  assert.equal((await h.post({ action: 'update-event', event_id: 'one', title: '고친 한 번', memo: '', all_day: false, start_iso: '2027-01-05T01:00:00.000Z', end_iso: '2027-01-05T02:00:00.000Z' })).body.ok, true);
  assert.equal((await h.post({ action: 'delete-event', event_id: inst('13') })).body.ok, true);
  assert.deepEqual(h.writes().map(c => c.method), ['PATCH', 'DELETE']);
});

test('본 일정 id로 열면 전체만 할 수 있다고 알려 주고(series.master), 전체로는 저장·삭제된다', async () => {
  const h = harness([weekly()]);
  const info = (await h.event('ser')).body.event.series;
  assert.deepEqual([info.master, info.first], [true, true]);
  assert.equal((await h.event(inst('13'))).body.event.series.master, false);
  const u = await h.post({ ...edit('06', { scope: 'all', title: '묶음 이름' }), event_id: 'ser' });
  assert.equal(u.body.ok, true, JSON.stringify(u.body));
  assert.deepEqual(titles(h, 3), ['묶음 이름', '묶음 이름', '묶음 이름']);
  assert.deepEqual(starts(h, 2), ['2027-01-06T01:00:00.000Z', '2027-01-13T01:00:00.000Z']);
  const d = await h.post({ action: 'delete-event', event_id: 'ser', scope: 'all' });
  assert.equal(d.body.ok, true);
  assert.deepEqual(shape(h), []);
});

// ── 막음 2: 쓰였는데 답만 못 받음 ──
test('이후 모두: 앞 묶음 끝내기가 쓰였는데 답만 잃어도 새 묶음을 지우지 않는다(이후 일정이 사라지지 않는다)', async () => {
  for (const status of [0, 503]) {
    const h = harness([weekly()]);
    const before = starts(h, 8);
    h.google.failNext('PATCH', c => c.path.endsWith('/ser'), status, 1, { after: true });
    const r = await h.post(edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-lost-0001' }));
    assert.equal(r.body.ok, true, JSON.stringify(r.body));
    assert.deepEqual(starts(h, 8), before);
    assert.deepEqual(titles(h, 4), ['합성 회의', '합성 회의', '바뀐 회의', '바뀐 회의']);
    assert.equal(h.writes().filter(c => c.method === 'DELETE').length, 0);
  }
});

test('이후 모두: 끝내기 답도 못 받고 다시 읽지도 못하면 지우지 않고 두 벌일 수 있다고 알린다. 같은 요청을 다시 보내면 마무리된다', async () => {
  const h = harness([weekly()]);
  const before = starts(h, 8);
  let armed = false;
  h.google.failNext('PATCH', c => c.path.endsWith('/ser') && (armed = true), 0, 1);
  h.google.failNext('GET', c => armed && c.path.endsWith('/ser'), 503, 1);
  const body = edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-blind-001' });
  const r = await h.post(body);
  assert.deepEqual([r.status, r.body.ok, r.body.partial_failure, r.body.failed_stage], [200, false, true, 'split']);
  assert.equal(h.writes().filter(c => c.method === 'DELETE').length, 0);
  assert.ok(h.google.visible().length >= before.length);
  const again = await h.post(body);
  assert.equal(again.body.ok, true, JSON.stringify(again.body));
  assert.deepEqual(starts(h, 8), before);
  assert.deepEqual(titles(h, 4), ['합성 회의', '합성 회의', '바뀐 회의', '바뀐 회의']);
});

test('이후 모두: 끝내기가 쓰이지 않은 것이 확인되면 새 묶음을 지워 원래대로 둔다. 같은 요청을 다시 보내면 한 번만 적용된다', async () => {
  const h = harness([weekly()]);
  const before = shape(h);
  h.google.failNext('PATCH', c => c.path.endsWith('/ser'), 500, 2);
  const body = edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-00000002' });
  const r = await h.post(body);
  assert.equal(r.status, 400);
  assert.deepEqual(shape(h), before);
  const again = await h.post(body);
  assert.equal(again.body.ok, true, JSON.stringify(again.body));
  assert.deepEqual(titles(h, 4), ['합성 회의', '합성 회의', '바뀐 회의', '바뀐 회의']);
  assert.deepEqual(shape(h).map(x => x.slice(0, 16)), before.map(x => x.slice(0, 16)));
});

test('같은 요청이 다시 왔는데 만든 새 묶음이 지워져 있으면 ok로 답하지 않는다: 되살리거나, 못 살리면 실패로 알린다', async () => {
  const body = edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-revive-01' });
  const h = harness([weekly()]);
  await h.post(body);
  await h.google.fetch(`https://www.googleapis.com/calendar/v3/calendars/cal/events/${made(h).id}`, { method: 'DELETE' });
  assert.equal(shape(h).length, 2);
  const again = await h.post(body);
  assert.deepEqual([again.body.ok, again.body.repeated], [true, true], JSON.stringify(again.body));
  assert.deepEqual(titles(h, 4), ['합성 회의', '합성 회의', '바뀐 회의', '바뀐 회의']);
  const strict = harness([weekly()], {}, { strictCancelled: true });
  await strict.post(body);
  await strict.google.fetch(`https://www.googleapis.com/calendar/v3/calendars/cal/events/${made(strict).id}`, { method: 'DELETE' });
  const failed = await strict.post(body);
  assert.deepEqual([failed.body.ok, failed.body.partial_failure, failed.body.failed_stage], [false, true, 'revive']);
});

// 단계별 끊김 표: 어떤 쓰기에서 끊겨도 일정이 줄어들지 않는다.
// 길마다 깨끗이 한 번 돌려 쓰기 수와 바른 결과를 얻고, 쓰기 k번째마다 여섯 가지 끊김을 넣어 본다:
//   답 잃음(쓰임, 끊김) · 답 잃음(쓰임, 503) · 안 쓰임(503 한 번) · 안 쓰임(503 계속) · 답 잃음 + 다시 읽기도 실패 · 그 쓰기만 거절(400)
const MODES = {
  '답 잃음(끊김)': { after: true, status: 0, times: 1 },
  '답 잃음(503)': { after: true, status: 503, times: 1 },
  '안 쓰임(한 번)': { after: false, status: 503, times: 1 },
  '안 쓰임(계속)': { after: false, status: 503, times: 99 },
  '답 잃음 + 다시 읽기 실패': { after: true, status: 0, times: 1, blind: true },
  // 그 쓰기 하나만 Google이 거절한다(다시 해 볼 일이 아닌 실패) — 되살리기 한 건이 안 됐는데 다음 단계로 가는 고장을 잡는다.
  '그 쓰기만 거절(400)': { after: false, status: 400, times: 1 },
};
const count = h => h.google.visible().length;
const seedWith = async h => { await h.post(edit('13', { title: '앞쪽 따로' })); await h.post(edit('27', { title: '뒤쪽 따로' })); await h.post({ action: 'delete-event', event_id: 'ser_20270203T010000Z' }); };
const bounded = () => weekly({ recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=8'] });
const PATHS = {
  '이후 모두 수정': { run: h => h.post(edit('20', { scope: 'following', title: '바뀐 회의', request_id: 'req-table-001' })) },
  '전체 시각 옮김': { run: h => h.post(edit('20', { scope: 'all', start_iso: '2027-01-20T03:00:00.000Z', end_iso: '2027-01-20T04:00:00.000Z', request_id: 'req-table-002' })) },
  '전체 제목': { run: h => h.post(edit('20', { scope: 'all', title: '새 이름', request_id: 'req-table-003' })) },
  '이 일정만 수정': { run: h => h.post(edit('20', { scope: 'this', title: '이번만', request_id: 'req-table-004' })) },
  '이 일정만 삭제': { remove: true, run: h => h.post({ action: 'delete-event', event_id: inst('20'), scope: 'this' }) },
  '이후 모두 삭제': { remove: true, run: h => h.post({ action: 'delete-event', event_id: inst('20'), scope: 'following' }) },
  '전체 삭제': { remove: true, run: h => h.post({ action: 'delete-event', event_id: inst('20'), scope: 'all' }) },
  '되돌리기(이후 모두 수정)': { first: h => h.post(edit('20', { scope: 'following', title: '바뀐 회의' })) },
  '되돌리기(전체 시각 옮김)': { first: h => h.post(edit('20', { scope: 'all', start_iso: '2027-01-20T03:00:00.000Z', end_iso: '2027-01-20T04:00:00.000Z' })) },
  '되돌리기(이후 모두 삭제)': { first: h => h.post({ action: 'delete-event', event_id: inst('20'), scope: 'following' }) },
  '되돌리기(전체 삭제)': { first: h => h.post({ action: 'delete-event', event_id: inst('20'), scope: 'all' }) },
  '되돌리기(이 일정만 삭제)': { first: h => h.post({ action: 'delete-event', event_id: inst('20'), scope: 'this' }) },
};
async function prepare(path, options = {}) {
  const h = harness([bounded()], {}, options);
  await seedWith(h);
  const original = shape(h);
  let token = null;
  if (path.first) { const r = await path.first(h); assert.equal(r.body.ok, true, JSON.stringify(r.body)); token = r.body.undo; assert.ok(token); }
  const run = path.first ? () => h.post({ action: 'undo-series', undo: token }) : () => path.run(h);
  return { h, run, original, start: shape(h) };
}
test('단계별 끊김 표: 어떤 쓰기에서 끊겨도 일정이 줄어들지 않고, 다시 하면 바른 결과로 끝난다', async t => {
  const table = [];
  for (const [name, path] of Object.entries(PATHS)) {
    const clean = await prepare(path);
    const base = clean.h.writes().length;
    const ok = await clean.run();
    assert.equal(ok.body.ok, true, name + JSON.stringify(ok.body));
    const expected = shape(clean.h), writes = clean.h.writes().length - base;
    // 지우는 길은 "지우려던 것 말고는 남아 있나", 그 밖의 길은 "개수가 줄지 않았나"를 본다.
    const least = path.remove ? expected.length : Math.min(clean.start.length, expected.length);
    // 시작 모양과 바른 결과에 모두 있는 줄(따로 고친 회차의 제목 포함)은 어떤 끊김 뒤에도 남아 있어야 한다.
    const kept = clean.start.filter(line => expected.includes(line));
    const row = { 길: name, 쓰기: writes };
    for (const [mode, m] of Object.entries(MODES)) {
      let worst = '그대로 끝남';
      for (let k = 0; k < writes; k++) {
        const x = await prepare(path);
        let n = 0, armed = false;
        // 한 번짜리는 k번째 쓰기 하나만, '계속'은 k번째부터 이어지는 쓰기를 모두 끊는다.
        x.h.google.failNext('*', c => c.method !== 'GET' && (m.times > 1 ? n++ >= k : n++ === k) && (armed = true), m.status, m.times, { after: m.after });
        if (m.blind) x.h.google.failNext('GET', () => armed, 503, 1);
        const r = await x.run();
        const now = shape(x.h), where = `${name} · ${mode} · 쓰기 ${k + 1}/${writes}`;
        assert.ok(now.length >= least, `${where}: 일정이 줄었다 ${now.length} < ${least}\n${now.join('\n')}`);
        if (path.remove) for (const line of expected) assert.ok(now.includes(line), `${where}: 지우지 않을 일정이 사라졌다 ${line}`);
        for (const line of kept) assert.ok(now.includes(line), `${where}: 그대로여야 할 일정(따로 고친 회차 포함)이 사라졌다 ${line}\n${now.join('\n')}`);
        // 실패했다고 답했으면 사실대로(ok가 아니거나 400), 성공이라고 답했으면 바른 결과와 같다.
        const clean = b => b.ok === true && !b.exceptions_lost && !b.cleanup_failed;
        if (clean(r.body)) assert.deepEqual(now, expected, where + ': 성공이라고 답했는데 결과가 다르다');
        else if (r.body.ok === true) worst = '일부 못 옮김을 알림';
        if (r.body.ok !== true) worst = r.body.partial_failure ? '사실대로 알림 → 다시 하면 끝남' : worst === '그대로 끝남' ? '실패로 알림 → 다시 하면 끝남' : worst;
        // 끊김이 걷힌 뒤 같은 요청을 다시 보낸다.
        x.h.google.clearFails();
        if (!clean(r.body)) {
          const again = await x.run().catch(e => ({ body: { error: String(e) } }));
          const after = shape(x.h);
          assert.ok(after.length >= least, `${where}: 다시 한 뒤 일정이 줄었다`);
          if (clean(again.body)) assert.deepEqual(after, expected, where + ': 다시 한 뒤 결과가 다르다');
          for (const line of [...kept, ...(path.remove ? expected : [])]) assert.ok(after.includes(line), `${where}: 다시 한 뒤 그대로여야 할 일정이 사라졌다 ${line}`);
        }
      }
      row[mode] = worst;
    }
    table.push(row);
  }
  for (const r of table) t.diagnostic(Object.entries(r).map(([k, v]) => `${k}=${v}`).join(' | '));
});

// ── 3. 규칙 줄 그대로 두기 ──
test('규칙을 바꾸지 않고 날짜도 옮기지 않으면 규칙 줄은 글자 그대로다(앞서 나눈 끝·WKST가 다시 쓰이지 않는다)', async () => {
  const cut = ['RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=WE;UNTIL=20270303T005959Z;WKST=SU'];
  const h = harness([weekly({ recurrence: cut })]);
  const before = starts(h, 9);
  assert.equal(before.at(-1), '2027-02-17T01:00:00.000Z');
  const info = (await h.event(inst('20'))).body.event.series;
  assert.deepEqual([info.text, info.rule.until], ['2주마다 수 · 2027-03-02까지', '2027-03-02']);
  const all = await h.post(edit('20', { scope: 'all', title: '새 이름' }));
  assert.equal(all.body.ok, true);
  assert.equal('recurrence' in h.writes().at(-1).body, false);
  assert.deepEqual(h.google.store.get('ser').recurrence, cut);
  const f = await h.post(edit('20', { scope: 'following', title: '뒤쪽' }));
  assert.equal(f.body.ok, true, JSON.stringify(f.body));
  assert.deepEqual(made(h).recurrence, cut);
  assert.deepEqual(starts(h, 9), before);
  // 시각을 옮길 때는 규칙을 다시 쓰되 끝나는 날과 WKST를 지킨다(나눈 날이 되살아나지 않는다).
  const h2 = harness([weekly({ recurrence: cut })]);
  const n = starts(h2, 9).length;
  await h2.post(edit('20', { scope: 'all', start_iso: '2027-01-20T02:00:00.000Z', end_iso: '2027-01-20T03:00:00.000Z' }));
  assert.deepEqual(h2.google.store.get('ser').recurrence, ['RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=WE;UNTIL=20270302T145959Z;WKST=SU']);
  assert.equal(starts(h2, 9).length, n);
  // 화면에서 규칙을 바꿔도 WKST는 남긴다.
  await h2.post({ ...edit('20', { scope: 'all', recurrence: { freq: 'weekly', interval: 3, days: [3] } }), event_id: 'ser_20270120T020000Z', start_iso: '2027-01-20T02:00:00.000Z', end_iso: '2027-01-20T03:00:00.000Z' });
  assert.deepEqual(h2.google.store.get('ser').recurrence, ['RRULE:FREQ=WEEKLY;INTERVAL=3;BYDAY=WE;WKST=SU']);
});

// ── 4. 횟수 ──
test('횟수로 끝나는 규칙: 앞쪽의 제외 날짜(EXDATE)와 지운 회차도 횟수에 든다(나눠도 회차가 늘지 않는다)', async () => {
  const h = harness([weekly({ recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=6', 'EXDATE;TZID=Asia/Seoul:20270113T100000'] })]);
  const before = starts(h, 9);
  assert.equal(before.length, 5);
  const r = await h.post(edit('27', { scope: 'following', title: '뒤쪽' }));
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  assert.deepEqual(made(h).recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=3']);
  assert.deepEqual(starts(h, 9), before);
  const h2 = harness([weekly({ recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=6'] })]);
  await h2.post({ action: 'delete-event', event_id: inst('13') });
  const b2 = starts(h2, 9);
  await h2.post(edit('27', { scope: 'following', title: '뒤쪽' }));
  assert.deepEqual(made(h2).recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=3']);
  assert.deepEqual(starts(h2, 9), b2);
});

// ── 5. 화상 회의·출처 ──
test('새 묶음에 화상 회의 정보와 출처를 옮긴다. 받지 않으면 그것만 빼고 만들고 알린다. 옮길 수 없는 종류는 거절한다', async () => {
  const extra = { conferenceData: { conferenceId: 'syn-thet-ic', conferenceSolution: { key: { type: 'hangoutsMeet' } } }, source: { title: '합성 출처', url: 'https://example.invalid/doc' } };
  const h = harness([weekly(extra)]);
  const r = await h.post(edit('20', { scope: 'following', title: '뒤쪽' }));
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  assert.deepEqual([made(h).conferenceData, made(h).source, r.body.conference_lost], [extra.conferenceData, extra.source, undefined]);
  assert.equal(h.writes()[0].query.conferenceDataVersion, '1');
  assert.doesNotMatch(JSON.stringify(r.body), /syn-thet-ic/);
  const h2 = harness([weekly(extra)], {}, { rejectConference: true });
  const r2 = await h2.post(edit('20', { scope: 'following', title: '뒤쪽' }));
  assert.deepEqual([r2.body.ok, r2.body.conference_lost, made(h2).conferenceData], [true, true, undefined]);
  const h3 = harness([weekly({ eventType: 'focusTime' })]);
  const r3 = await h3.post(edit('20', { scope: 'following', title: '뒤쪽' }));
  assert.deepEqual([r3.status, h3.writes().length], [400, 0]);
  assert.match(r3.body.error, /이 종류의 일정은 Google 캘린더에서 수정해 주세요/);
});

// ── 6. 알림·참석자만 다른 회차, 옮기지 못한 회차 ──
test('알림이나 참석자만 따로 바꾼 회차도 새 묶음으로 옮긴다. 참석자는 화면 답·되돌리기 표에 없다', async () => {
  const h = harness([weekly({ reminders: { useDefault: true }, attendees: [{ email: 'a@example.invalid', responseStatus: 'accepted' }] })]);
  const url = id => `https://www.googleapis.com/calendar/v3/calendars/cal/events/${id}`;
  await h.google.fetch(url(inst('27')), { method: 'PATCH', body: JSON.stringify({ reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] } }) });
  await h.google.fetch(url('ser_20270203T010000Z'), { method: 'PATCH', body: JSON.stringify({ attendees: [{ email: 'a@example.invalid', responseStatus: 'declined' }] }) });
  const setup = h.writes().length;
  const r = await h.post(edit('20', { scope: 'following', title: '뒤쪽' }));
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  const n = made(h).id;
  assert.deepEqual(h.google.store.get(`${n}_20270127T010000Z`).reminders, { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] });
  assert.deepEqual(h.google.store.get(`${n}_20270203T010000Z`).attendees, [{ email: 'a@example.invalid', responseStatus: 'declined' }]);
  assert.doesNotMatch(JSON.stringify(r.body), /example\.invalid|attendees/);
  for (const c of h.writes().slice(setup)) assert.equal(c.query.sendUpdates, 'none');
});

test('새 묶음으로 옮기지 못한 회차는 개수를 사실대로 알리고, 그 옛 회차는 지우지 않는다', async () => {
  const h = harness([weekly()]);
  await h.post(edit('27', { title: '뒤쪽 따로' }));
  await h.post({ ...edit('20', { title: '또 따로' }), event_id: 'ser_20270203T010000Z', start_iso: '2027-02-03T01:00:00.000Z', end_iso: '2027-02-03T02:00:00.000Z' });
  h.google.failNext('PATCH', c => /_20270127T010000Z$/.test(c.path) && !c.path.includes('/ser_'), 400, 1);
  const r = await h.post(edit('20', { scope: 'following', location: '새 장소' }));
  assert.deepEqual([r.body.ok, r.body.exceptions_lost], [true, 1], JSON.stringify(r.body));
  assert.equal(h.google.store.get(inst('27')).status, 'confirmed');
  assert.equal(h.google.store.get(inst('27')).summary, '뒤쪽 따로');
  assert.equal(h.google.store.get('ser_20270203T010000Z').status, 'cancelled');
});

// ── 7. 먼 미래의 예외 ──
test('몇 해 뒤의 따로 고친 회차·지운 회차도 잃지 않는다(기간 창 없이 예외만 쪽을 나눠 읽는다)', async () => {
  const h = harness([weekly()], {}, { pageLimit: 2 });
  const far = 'ser_20300102T010000Z', gone = 'ser_20300109T010000Z';
  await h.post({ ...edit('20', { title: '먼 훗날' }), event_id: far, start_iso: '2030-01-02T01:00:00.000Z', end_iso: '2030-01-02T02:00:00.000Z' });
  await h.post({ action: 'delete-event', event_id: gone });
  for (const day of ['13', '27']) await h.post(edit(day, { title: '따로 ' + day }));
  const r = await h.post(edit('20', { scope: 'following', location: '새 장소' }));
  assert.deepEqual([r.body.ok, r.body.exceptions_lost], [true, undefined], JSON.stringify(r.body));
  const n = made(h);
  assert.equal(h.google.store.get(`${n.id}_20300102T010000Z`).summary, '먼 훗날');
  assert.match(n.recurrence.join('\n'), /EXDATE;TZID=Asia\/Seoul:20300109T100000/);
  assert.ok(h.google.calls.filter(c => c.method === 'GET' && c.query.singleEvents === 'false').length >= 2, '쪽을 나눠 읽었다');
  // 전체로 시각을 옮길 때도 같다.
  const h2 = harness([weekly()]);
  await h2.post({ ...edit('20', { title: '먼 훗날' }), event_id: far, start_iso: '2030-01-02T01:00:00.000Z', end_iso: '2030-01-02T02:00:00.000Z' });
  await h2.post({ action: 'delete-event', event_id: gone });
  const r2 = await h2.post(edit('20', { scope: 'all', start_iso: '2027-01-20T02:00:00.000Z', end_iso: '2027-01-20T03:00:00.000Z' }));
  assert.deepEqual([r2.body.ok, r2.body.exceptions_lost], [true, undefined]);
  assert.equal(h2.google.store.get('ser_20300102T020000Z').summary, '먼 훗날');
  assert.match(h2.google.store.get('ser').recurrence.join('\n'), /EXDATE;TZID=Asia\/Seoul:20300109T110000/);
});

// ── 8. 초대받은 묶음 ──
test('초대받은 일정(남이 만든 묶음)은 전체·이후 모두로 지우지 못한다. 이 일정만은 지금처럼 된다', async () => {
  const h = harness([weekly({ organizer: { email: 'host@example.invalid', self: false } })]);
  for (const scope of ['all', 'following']) {
    const d = await h.post({ action: 'delete-event', event_id: inst('20'), scope });
    assert.equal(d.status, 400, scope);
    assert.match(d.body.error, /초대받은 일정은 이 일정만/);
  }
  assert.equal(h.writes().length, 0);
  assert.equal((await h.post({ action: 'delete-event', event_id: inst('20'), scope: 'this' })).body.ok, true);
  assert.deepEqual(starts(h, 3).map(s => s.slice(0, 10)), ['2027-01-06', '2027-01-13', '2027-01-27']);
});

// ── 9. 따로 더한 날(RDATE) · 우리 기록 옮기기 순서 ──
test('따로 더한 날(RDATE)은 나눈 뒤 앞·뒤 한쪽에만 남는다(두 벌 없음)', async () => {
  const h = harness([weekly({ recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE', 'RDATE;TZID=Asia/Seoul:20270108T100000,20270122T100000'] })]);
  const r = await h.post(edit('20', { scope: 'following', title: '뒤쪽' }));
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  assert.deepEqual(h.google.store.get('ser').recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270120T005959Z', 'RDATE;TZID=Asia/Seoul:20270108T100000']);
  assert.deepEqual(made(h).recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=WE', 'RDATE;TZID=Asia/Seoul:20270122T100000']);
});

test('우리 기록 옮기기: 새 줄을 넣은 뒤에 옛 줄을 지운다 — 넣기가 실패하면 옛 줄이 남고 실패를 알린다', async () => {
  const tables = { app_calendar_report_plans: [{ id: 'p1', workspace_id: 'w', google_event_id: inst('27'), google_calendar_id: 'cal', state: 'on' }] };
  const h = harness([weekly()], tables, { failInsert: 'app_calendar_report_plans' });
  const r = await h.post(edit('20', { scope: 'following', title: '뒤쪽' }));
  assert.deepEqual([r.body.ok, r.body.links_failed], [true, ['app_calendar_report_plans']]);
  assert.deepEqual(h.db.data.app_calendar_report_plans, tables.app_calendar_report_plans);
  // 같은 묶음 안에서 한 주씩 밀릴 때 새 id가 다른 줄의 옛 id와 같아도 줄을 잃지 않는다.
  const two = { app_calendar_report_plans: [{ id: 'a', workspace_id: 'w', google_event_id: inst('13'), state: 'on' }, { id: 'b', workspace_id: 'w', google_event_id: inst('20'), state: 'off' }] };
  const h2 = harness([weekly()], two);
  await h2.post(edit('06', { scope: 'all', start_iso: '2027-01-13T01:00:00.000Z', end_iso: '2027-01-13T02:00:00.000Z' }));
  assert.deepEqual(h2.db.data.app_calendar_report_plans.map(x => [x.google_event_id, x.state]).sort(), [[inst('20'), 'on'], [inst('27'), 'off']]);
});

// ── 삭제 되돌리기의 뒷길 ──
test('지운 일정을 되살릴 수 없는 Google이면 원래 내용으로 새로 만들어 되돌리고 그렇게 알린다. 우리 기록도 새 id로 잇는다', async () => {
  const tables = () => ({ app_project_milestones: [{ id: 'm1', google_calendar_id: 'cal', google_event_id: inst('27') }, { id: 'm2', google_calendar_id: 'cal', google_event_id: inst('20') }] });
  // 전체 삭제 → 새 묶음으로
  const h = harness([weekly({ attendees: [{ email: 'a@example.invalid' }] })], tables(), { strictCancelled: true });
  await h.post(edit('27', { title: '따로' }));
  const before = shape(h);
  const d = await h.post({ action: 'delete-event', event_id: inst('20'), scope: 'all' });
  assert.doesNotMatch(JSON.stringify(d.body), /example\.invalid/);
  assert.deepEqual(shape(h), []);
  const back = await h.post({ action: 'undo-series', undo: d.body.undo });
  assert.deepEqual([back.body.ok, back.body.message], [true, '지운 일정을 새로 만들어 되돌렸어요. 참석자·화상 회의는 다시 넣어 주세요.'], JSON.stringify(back.body));
  assert.deepEqual(shape(h), before);
  const n = [...h.google.store.values()].find(e => e.recurrence && e.status !== 'cancelled').id;
  assert.notEqual(n, 'ser');
  assert.deepEqual(h.db.data.app_project_milestones.map(x => x.google_event_id).sort(), [`${n}_20270120T010000Z`, `${n}_20270127T010000Z`]);
  // 이 일정만 삭제 → 그 날짜의 일정 하나로
  const h2 = harness([weekly()], tables(), { strictCancelled: true });
  const b2 = shape(h2);
  const d2 = await h2.post({ action: 'delete-event', event_id: inst('20'), scope: 'this' });
  const back2 = await h2.post({ action: 'undo-series', undo: d2.body.undo });
  assert.deepEqual([back2.body.ok, back2.body.message], [true, '지운 일정을 새로 만들어 되돌렸어요.']);
  assert.deepEqual(shape(h2), b2);
  assert.notEqual(h2.db.data.app_project_milestones.find(x => x.id === 'm2').google_event_id, inst('20'));
  // 새로 만들기도 안 되면 되돌리지 못했다고 분명히 알린다(성공이라고 답하지 않는다).
  const h3 = harness([weekly()], {}, { strictCancelled: true });
  const d3 = await h3.post({ action: 'delete-event', event_id: inst('20'), scope: 'all' });
  h3.google.failNext('POST', () => true, 400, 5);
  const back3 = await h3.post({ action: 'undo-series', undo: d3.body.undo });
  assert.equal(back3.status, 400);
  assert.match(back3.body.error, /되돌리지 못했어요/);
});

test('되살릴 수 있는 Google이면 지운 그 일정을 그대로 되살린다(새로 만들지 않는다)', async () => {
  for (const scope of ['this', 'all']) {
    const h = harness([weekly()]);
    await h.post(edit('27', { title: '따로' }));
    const before = h.google.visible().slice(0, 6);
    const d = await h.post({ action: 'delete-event', event_id: inst('20'), scope });
    const back = await h.post({ action: 'undo-series', undo: d.body.undo });
    assert.deepEqual([back.body.ok, back.body.message], [true, undefined], scope);
    assert.deepEqual(h.google.visible().slice(0, 6), before, scope);
    assert.equal(h.writes().filter(c => c.method === 'POST').length, 0);
  }
});

// ── 재검토 손질 ──
test('전체 수정은 예전에 나눴을 때 남은 표시를 따라가지 않는다: 일부러 지운 뒤 묶음을 되살리지 않는다', async () => {
  const h = harness([weekly()]);
  await h.post(edit('20', { scope: 'following', title: '뒤쪽', request_id: 'req-split-0001' }));
  const n = made(h).id;
  assert.equal((await h.post({ action: 'delete-event', event_id: `${n}_20270127T010000Z`, scope: 'all' })).body.ok, true);
  assert.equal(shape(h).length, 2);
  const body = edit('13', { scope: 'all', title: '앞쪽 이름', request_id: 'req-front-0001' });
  const first = await h.post(body), writes = h.writes().length, second = await h.post(body);
  assert.deepEqual([first.body.ok, second.body.ok, second.body.repeated], [true, true, true], JSON.stringify(second.body));
  assert.equal(h.writes().length, writes);
  assert.equal(h.google.store.get(n).status, 'cancelled');
  assert.deepEqual(shape(h), ['2027-01-06T01:00 앞쪽 이름', '2027-01-13T01:00 앞쪽 이름']);
  const p = h.google.store.get('ser').extendedProperties.private;
  assert.deepEqual([p.won_next, p.won_at, p.won_delta], [undefined, undefined, undefined]);
});

test('되살리기가 잠깐 막힌 것(한도 403·429·서버 5xx)이면 다시 해 보고, 그래도 안 되면 새로 만들지 않고 실패로 알린다', async () => {
  for (const status of [429, 403, 503]) {
    const h = harness([weekly()]);
    const before = shape(h);
    const d = await h.post({ action: 'delete-event', event_id: inst('20'), scope: 'all' });
    h.google.failNext('PATCH', c => c.path.endsWith('/ser'), status, 1);
    const once = await h.post({ action: 'undo-series', undo: d.body.undo });
    assert.deepEqual([once.body.ok, once.body.message], [true, undefined], status + JSON.stringify(once.body));
    assert.deepEqual(shape(h), before);
    assert.equal(h.writes().filter(c => c.method === 'POST').length, 0);
    const h2 = harness([weekly()]);
    const d2 = await h2.post({ action: 'delete-event', event_id: inst('20'), scope: 'all' });
    h2.google.failNext('PATCH', c => c.path.endsWith('/ser'), status, 9);
    h2.google.failNext('GET', c => c.path.endsWith('/ser'), status, 9);
    const stuck = await h2.post({ action: 'undo-series', undo: d2.body.undo });
    assert.equal(stuck.status, 400, String(status));
    assert.match(stuck.body.error, /되돌리지 못했어요/);
    assert.equal(h2.writes().filter(c => c.method === 'POST').length, 0, '새로 만들지 않는다');
    assert.equal([...h2.google.store.values()].filter(e => e.recurrence).length, 1);
  }
});

test('회차를 고치면 본 일정의 판도 바뀌는 Google이어도 되돌리기가 끝난다. 정말 바뀌었으면 되살린 회차를 도로 치워 두 벌이 남지 않는다', async () => {
  const start = async () => { const h = harness([weekly({ recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=8'] })], {}, { touchMaster: true }); await h.post(edit('27', { title: '뒤쪽 따로' })); await h.post({ action: 'delete-event', event_id: 'ser_20270203T010000Z' }); return h; };
  for (const forward of [edit('20', { scope: 'following', title: '바뀐 회의' }), edit('20', { scope: 'all', start_iso: '2027-01-20T03:00:00.000Z', end_iso: '2027-01-20T04:00:00.000Z' })]) {
    const h = await start(), original = shape(h);
    const r = await h.post(forward);
    assert.equal(r.body.ok, true, JSON.stringify(r.body));
    const back = await h.post({ action: 'undo-series', undo: r.body.undo });
    assert.equal(back.body.ok, true, forward.scope + JSON.stringify(back.body));
    assert.deepEqual(shape(h), original, forward.scope);
    // 되돌리는 사이 다른 곳에서 본 일정 내용이 바뀐 경우: 되돌리지 않고, 되살린 옛 회차도 남기지 않는다.
    const h2 = await start();
    const r2 = await h2.post(forward), moved = shape(h2);
    let touched = false;
    h2.google.failNext('PATCH', c => { if (!touched && /\/ser_/.test(c.path)) { touched = true; h2.google.touch('ser', { description: '다른 곳에서 고침' }); } return false; }, 500, 1);
    const refused = await h2.post({ action: 'undo-series', undo: r2.body.undo });
    assert.deepEqual([refused.status, refused.body.code], [400, 'changed'], forward.scope + JSON.stringify(refused.body));
    assert.deepEqual(shape(h2), moved, forward.scope + ': 되돌리기가 거절된 뒤 모양이 그대로(두 벌 없음)');
  }
});

test('전체로 시각을 옮길 때 새 id에 옮기지 못한 회차는 개수를 알리고, 그 옛 회차는 지우지 않는다', async () => {
  const h = harness([weekly()]);
  await h.post(edit('27', { title: '따로' }));
  h.google.failNext('PATCH', c => c.path.endsWith('/ser_20270127T030000Z'), 400, 1);
  const r = await h.post(edit('20', { scope: 'all', start_iso: '2027-01-20T03:00:00.000Z', end_iso: '2027-01-20T04:00:00.000Z' }));
  assert.deepEqual([r.body.ok, r.body.exceptions_lost], [true, 1], JSON.stringify(r.body));
  assert.deepEqual([h.google.store.get(inst('27')).status, h.google.store.get(inst('27')).summary], ['confirmed', '따로']);
  assert.equal(h.writes().filter(c => c.method === 'DELETE').length, 0);
});
