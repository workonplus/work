import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// FW111-4a FORGETWORK ④-a(요청 #4411): 잊지 말기 '다가오는 것' 묶음 계산 — 업무 달력만 · 반복 회의·하루 종일 제외 · 하루 전 아침부터 · 준비됨/끔 표 · 곧 기한 할 일 · 홈 숫자 한 곳.
const model = await import('../app/forget-upcoming-model.mjs');
const count = await import('../app/inbox-count.js');
const prefs = await import('../app/view-prefs.js');
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
// 지어낸 일정: 한국 시간 2026-12-15 10:00(= UTC 01:00)
const ev = (id, over = {}) => ({id, title: `가상 회의 ${id}`, start: '2026-12-15T10:00:00+09:00', end: '2026-12-15T11:00:00+09:00', allDay: false, recurring: false, calendarName: '업무', ...over});
const at = (day, hh, mm = 0) => new Date(`${day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+09:00`);
const NOW = at('2026-12-14', 9); // 하루 전 아침 9시

test('업무 달력의 내일 일정은 하루 전 아침(오전 6시)부터 보인다', () => {
  const events = [ev('a')];
  assert.deepEqual(model.prepEvents(events, {now: at('2026-12-14', 5, 59), calName: '업무'}), [], '아침 전에는 아직');
  assert.equal(model.prepEvents(events, {now: at('2026-12-14', 6), calName: '업무'}).length, 1);
  assert.equal(model.prepEvents(events, {now: NOW, calName: '업무'}).length, 1);
  assert.deepEqual(model.prepEvents(events, {now: at('2026-12-13', 23), calName: '업무'}), [], '이틀 전은 아님');
});
test('당일은 시작 전까지만, 지난 일정은 빠진다', () => {
  const events = [ev('a')];
  assert.equal(model.prepEvents(events, {now: at('2026-12-15', 8), calName: '업무'}).length, 1);
  assert.equal(model.prepEvents(events, {now: at('2026-12-15', 10, 1), calName: '업무'}).length, 0);
});
test('업무 달력만: 다른 달력·취소된 일정은 뺀다(이름은 대소문자·띄어쓰기 무시, 이름이 없으면 모든 달력)', () => {
  const events = [ev('a'), ev('b', {calendarName: '개인'}), ev('c', {status: 'cancelled'})];
  assert.deepEqual(model.prepEvents(events, {now: NOW, calName: ' 업무 '}).map(x => x.id), ['a']);
  assert.deepEqual(model.prepEvents(events, {now: NOW, calName: ''}).map(x => x.id), ['a', 'b']);
});
test('반복 회의와 하루 종일 일정은 뺀다', () => {
  const events = [ev('a'), ev('r', {recurring: true}), ev('d', {allDay: true, start: '2026-12-15', end: '2026-12-16'}), ev('d2', {start: '2026-12-15', end: '2026-12-16'})];
  assert.deepEqual(model.prepEvents(events, {now: NOW, calName: '업무'}).map(x => x.id), ['a']);
});
test('준비됨·알림 끄기 표에 있으면 빠지고, 같은 일정의 다른 날짜는 영향 없다', () => {
  const events = [ev('a')];
  assert.equal(model.prepEvents(events, {now: NOW, calName: '업무', marks: [model.doneKey('d', 'a', '2026-12-15')]}).length, 0);
  assert.equal(model.prepEvents(events, {now: NOW, calName: '업무', marks: [model.doneKey('o', 'a', '2026-12-15')]}).length, 0);
  assert.equal(model.prepEvents(events, {now: NOW, calName: '업무', marks: [model.doneKey('d', 'a', '2026-12-22')]}).length, 1);
  assert.equal(model.prepEvents(events, {now: NOW, calName: '업무', marks: [model.doneKey('d', 'b', '2026-12-15')]}).length, 1, '다른 일정 표시는 상관없음');
});
test('곧 기한 할 일: 기한이 내일이고 3일 이상 전에 손댄 것만(방금 만든 것·끝낸 것·다른 날 기한은 뺀다)', () => {
  const task = (id, over = {}) => ({id, title: `가상 할 일 ${id}`, status: 'needsAction', due: '2026-12-15T00:00:00.000Z', updated: '2026-12-02T03:00:00.000Z', ...over});
  const got = model.dueSoonTasks([task('t1'), task('t2', {updated: '2026-12-13T03:00:00.000Z'}), task('t3', {status: 'completed'}), task('t4', {due: '2026-12-16T00:00:00.000Z'}), task('t5', {due: null})], {now: NOW});
  assert.deepEqual(got.map(x => x.id), ['t1']);
});
test('한 묶음은 시각 순, 줄 글은 내일/오늘 시각 제목', () => {
  const tasks = [{id: 't1', title: '가상 정리', status: 'needsAction', due: '2026-12-15T00:00:00.000Z', updated: '2026-12-01T00:00:00.000Z'}];
  const items = model.upcomingItems({events: [ev('b', {start: '2026-12-15T14:00:00+09:00'}), ev('a')], tasks, now: NOW, calName: '업무'});
  assert.deepEqual(items.map(x => `${x.kind}:${x.id}`), ['task:t1', 'event:a', 'event:b'], '할 일(0시)·10시·14시');
  assert.match(model.upcomingLine(items[1], NOW).body, /^내일 10:00 가상 회의 a$/);
  assert.equal(model.upcomingLine(items[0], NOW).body, '할 일 · 가상 정리');
});
test('홈 숫자는 같은 함수 한 곳(forgetOpenCount)에 다가오는 것을 더한다', () => {
  const up = n => Array.from({length: n}, (_, i) => ({kind: 'event', id: 'e' + i, day: '2026-12-16'}));
  assert.equal(count.forgetOpenCount({updates: ['', ''], upcoming: up(3)}), 5);
  assert.equal(count.forgetOpenCount({updates: ['', ''], upcoming: null}), 2);
  assert.equal(count.forgetOpenCount({updates: null, upcoming: up(3)}), null);
  assert.match(read('app/home-summary.js'), /readUpcomingItems/);
  assert.match(read('app/forget-list.js'), /upcoming: upcoming\.loaded/);
});
test('표시 상태는 서버 화면 기억 upcoming_done 한 칸(일정 id 해시 8자·날짜, 제목·id 원문 없음) — 기기 저장·AI 호출 없음', () => {
  const src = read('app/forget-upcoming.js') + read('app/forget-upcoming-model.mjs');
  for (const word of ['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB']) assert.ok(!src.includes(word), `기기 저장 낱말 없음: ${word}`);
  assert.ok(!/openai|anthropic|ai-assist/i.test(src), 'AI 호출 없음');
  assert.ok(prefs.KEYS.includes('upcoming_done'), '서버 화면 기억 칸');
  assert.match(read('app/forget-upcoming.js'), /viewPrefs\.set\('upcoming_done'/, '공용 저장 길(view-prefs.js) 하나로 쓴다');
  const key = model.doneKey('d', 'gcal_가상_아이디_아주_긴_원문_0123456789abcdefghijklmnopqrstuvwxyz', '2026-12-15');
  assert.match(key, /^d:[0-9a-z]{8}:2026-12-15$/, '열쇠는 늘 21자');
  assert.equal(key, model.doneKey('d', 'gcal_가상_아이디_아주_긴_원문_0123456789abcdefghijklmnopqrstuvwxyz', '2026-12-15'), '같은 일정은 같은 열쇠');
  assert.notEqual(model.doneKey('d', 'a', '2026-12-15'), model.doneKey('d', 'b', '2026-12-15'));
  assert.ok(!key.includes('가상'), 'id 원문이 남지 않는다');
  assert.equal(prefs.validValue('upcoming_done', [key, model.doneKey('o', 'x', '2026-12-16')]), true, 'DB 검사와 같은 모양');
});
test('표시를 더하면 지난 날짜는 저절로 빠지고, 겹치지 않고, 20개를 넘으면 오래된 것부터 버린다', () => {
  const today = '2026-12-14';
  const old = [model.doneKey('d', 'p1', '2026-12-10'), model.doneKey('o', 'p2', '2026-12-13')];
  const keep = model.doneKey('d', 'k1', '2026-12-14');
  const next = model.addMark([...old, keep, 'd:가상:2026-12-15', 7], model.doneKey('d', 'n1', '2026-12-15'), today);
  assert.deepEqual(next, [keep, model.doneKey('d', 'n1', '2026-12-15')], '지난 날짜·모양이 다른 값은 버린다');
  assert.deepEqual(model.addMark(next, keep, today), [model.doneKey('d', 'n1', '2026-12-15'), keep], '같은 열쇠는 한 번만(맨 뒤로)');
  let many = null;
  for (let i = 0; i < 25; i++) many = model.addMark(many, model.doneKey('d', `e${i}`, '2026-12-15'), today);
  assert.equal(many.length, model.UPCOMING_DONE_MAX);
  assert.equal(many.at(-1), model.doneKey('d', 'e24', '2026-12-15'));
  assert.ok(!many.includes(model.doneKey('d', 'e0', '2026-12-15')), '오래된 것부터 버림');
  assert.equal(prefs.validValue('upcoming_done', many), true);
  assert.deepEqual(model.readMarks([...old, keep], today), [keep], '읽을 때도 지난 날짜는 보지 않는다');
  assert.equal(model.addMark(null, 'bad', today), null, '모양이 틀린 열쇠만 있으면 칸을 지운다(null)');
});

// 기능 점검 12/28: 일정·할 일 읽기가 실패하면 빈 목록과 함께 failed로 알린다(그리는 쪽이 '없음'이라고 하지 않게). 실패한 답은 60초 동안 이어 쓰지 않는다.
test('읽기 실패는 failed로 알리고, 실패한 답은 이어 쓰지 않는다', async () => {
  globalThis.window ||= {addEventListener() {}, KPTURuntime: null};
  const up = await import('../app/forget-upcoming.js');
  let eventsFail = true, calls = 0;
  const rt = {context: {read: () => ({user: {id: 'u-fail'}, workspace: {id: 'w-fail'}})}, api: async path => {
    calls++;
    if (path.includes('google-calendar?action=events')) { if (eventsFail) throw new Error('끊김'); return {events: []}; }
    if (path.includes('google-calendar?action=status')) return {calendars: []};
    if (path.includes('google-tasks')) return {tasks: []};
    return [];
  }};
  const first = await up.readUpcomingMaterial(rt, {fresh: true});
  assert.deepEqual(first.failed, {events: true, tasks: false});
  assert.deepEqual(first.events, []);
  eventsFail = false; const before = calls;
  const second = await up.readUpcomingMaterial(rt);
  assert.ok(calls > before, '실패한 답을 이어 쓰지 않고 다시 읽는다');
  assert.deepEqual(second.failed, {events: false, tasks: false});
  // 서버가 못 읽었다고 답한 할 일도 실패(연결 안 함은 실패가 아님)
  const bad = {...rt, context: {read: () => ({user: {id: 'u2'}, workspace: {id: 'w2'}})}, api: async path => path.includes('google-tasks') ? {error: 'x'} : path.includes('events') ? {events: []} : {calendars: []}};
  assert.equal((await up.readUpcomingMaterial(bad, {fresh: true})).failed.tasks, true);
  const off = {...bad, api: async path => path.includes('google-tasks') ? {needs_reconnect: true} : path.includes('events') ? {events: []} : {calendars: []}};
  assert.equal((await up.readUpcomingMaterial(off, {fresh: true})).failed.tasks, false);
});
