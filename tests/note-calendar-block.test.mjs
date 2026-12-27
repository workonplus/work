// 노트 달력 블록 ③(요청 #4349, docs/design/note-calendar-block.md): 설정 거르기·기간 셈·글자 사본·공개 글·읽기 자료·한 주 그리기 셈.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {posix} from 'node:path';
import {cleanDoc, calendarOf, publicLetters, publicValue, CALENDAR_VIEWS} from '../app/ed-schema.mjs';
import {toPlain, toTelegram, toHangul} from '../app/ed-text.mjs';
import {menuKeysFor, menuKindOf} from '../app/ed-block-menu-model.mjs';
import {VIEW_WORDS, rangeOf, titleOf, moveDay, samePlace, pinOf, anchorDay, calendarText, pickCalendars, weeksOf, eventsOn, clockOn} from '../app/note-calendar-model.mjs';
import {readCalendar, keptCalendar, calendarKey, dropCalendarReads, dropCalendarEvents} from '../app/note-calendar-data.mjs';
import {normalizeGoogle, segmentWeeks, clipWeek, monthRange} from '../app/calendar-layout-model.mjs';

const base = {view: 'month', anchor: 'today', cals: 'all', weekShape: 'row', open: false};
const cal = attrs => ({type: 'calendar', attrs});
const doc = content => ({v: 'ed1', doc: {type: 'doc', content}});
const p = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
const KEY = 'c0ffee123456';

test('설정 거르기: 허용 값만 남고, 모르는 칸(옛 snap 포함)은 버리고, 없으면 기본값', () => {
  assert.deepEqual(calendarOf(cal(undefined)).attrs, base);
  assert.deepEqual(calendarOf(cal({view: 'year', anchor: '2026-02-30', cals: ['a@b.c', KEY.toUpperCase()], weekShape: 'x', open: 'yes', snap: {a: 1}})).attrs, base);
  const full = {view: 'week', anchor: '2026-12-01', cals: [KEY], weekShape: 'list', open: true};
  assert.deepEqual(calendarOf(cal({...full, cals: [KEY, KEY]})).attrs, full);
  assert.equal(calendarOf(cal({cals: Array.from({length: 30}, (_, i) => String(i).padStart(12, '0'))})).attrs.cals.length, 20);
  assert.equal(calendarOf({type: 'paragraph'}), null);
});
test('맨 위 단에만 놓인다: 접기·표 칸·인용 안의 것은 빠지고, 두 번 정리해도 같다', () => {
  const once = cleanDoc(doc([p('앞'), cal({view: 'day'}), {type: 'toggle', content: [p('접기'), cal({})]}, {type: 'blockquote', content: [p('인용'), cal({})]}]));
  assert.deepEqual(once.doc.content.map(n => n.type), ['paragraph', 'calendar', 'toggle', 'blockquote']);
  assert.doesNotMatch(JSON.stringify(once.doc.content.slice(2)), /calendar/);
  assert.deepEqual(cleanDoc(once), once);
});
test('앱 파일과 Edge 사본이 같다', () => {
  assert.equal(readFileSync('supabase/functions/_shared/ed-schema.mjs', 'utf8').split('\n').slice(2).join('\n'), readFileSync('app/ed-schema.mjs', 'utf8'));
});
test('기간·제목·옮기기·기준: 달은 5~6주, 주는 일요일부터, 해를 넘어도 맞다', () => {
  assert.deepEqual(rangeOf('month', '2026-12-23'), {first: '2026-11-29', end: '2027-01-03', weeks: 5, month: 11});
  assert.equal(rangeOf('month', '2026-05-10').weeks, 6);
  assert.deepEqual(rangeOf('week', '2026-12-31'), {first: '2026-12-27', end: '2027-01-03', weeks: 1, month: null});
  assert.equal(titleOf('month', '2026-12-23'), '2026년 12월');
  assert.equal(titleOf('week', '2026-12-31'), '12월 27일~1월 2일');
  assert.equal(titleOf('day', '2026-12-23'), '12월 23일 (수)');
  assert.equal(moveDay('month', '2026-12-31', 1), '2027-01-01'); assert.equal(moveDay('month', '2027-01-31', -1), '2026-12-01');
  assert.equal(moveDay('week', '2026-12-31', 1), '2027-01-07'); assert.equal(moveDay('day', '2026-12-31', 1), '2027-01-01');
  assert.ok(samePlace('month', '2026-12-01', '2026-12-31')); assert.ok(!samePlace('month', '2026-12-31', '2027-01-01')); assert.ok(!samePlace('week', '2026-12-26', '2026-12-27'));
  assert.deepEqual(['month', 'week', 'day'].map(v => pinOf(v, '2026-12-23')), ['2026-12-01', '2026-12-20', '2026-12-23']);
  assert.equal(anchorDay(base, '2026-12-23'), '2026-12-23'); assert.equal(anchorDay({...base, anchor: '2026-01-05'}, '2026-12-23'), '2026-01-05');
});
test('글자 사본 한 줄은 보기·기간만이고, 공개 글 거르기가 모든 모양을 알아본다(표·목록 줄 중간 포함)', () => {
  assert.deepEqual(Object.keys(VIEW_WORDS), CALENDAR_VIEWS);
  assert.equal(calendarText(base, '2026-12-23'), '[달력: 한 달 · 2026년 12월(오늘 따라감)]');
  assert.equal(calendarText({...base, view: 'week', anchor: '2026-12-27'}), '[달력: 한 주 · 12월 27일~1월 2일]');
  for (const view of CALENDAR_VIEWS) for (const anchor of ['today', '2026-12-01', '2026-12-27', '2031-02-03']) {
    const line = calendarText({...base, view, anchor});
    assert.equal(publicLetters(line), '[달력]', line); assert.equal(publicLetters(line, ''), '');
    assert.equal(publicLetters(`- ${line} | 옆 칸`), '- [달력] | 옆 칸');
  }
  const one = doc([p('앞'), cal({view: 'day', anchor: '2026-12-23', cals: [KEY]}), p('뒤')]), line = '[달력: 하루 · 12월 23일 (수)]';
  assert.equal(toPlain(one), `앞\n\n${line}\n\n뒤`); assert.ok(toTelegram(one).includes(line)); assert.ok(toHangul(one).html.includes(line)); assert.ok(toHangul(one).text.includes(line));
  assert.doesNotMatch(toPlain(one) + toHangul(one).html, new RegExp(KEY));
  assert.equal(toPlain(doc([cal({view: 'day', anchor: '2026-12-23'})])), line, '달력만 있는 글도 빈 글이 아니다');
  assert.deepEqual(publicValue(cleanDoc(one)).doc.content[1], {type: 'calendar', attrs: {view: 'day'}});
});
test('블록 메뉴: 달력 항목 + 복제·삭제, 8줄 안쪽', () => {
  assert.equal(menuKindOf('calendar'), 'calendar');
  const keys = menuKeysFor('calendar'); assert.ok(keys.length <= 8); assert.deepEqual(keys.slice(-2), ['copy', 'del']);
});

const g = (id, start, end, calendarId = 'work@example.org', extra = {}) => ({id, title: id, start, end, calendarId, ...extra});
const norm = list => list.map(e => normalizeGoogle(e, {}));
test('한 달 보기의 한 주와 한 주 보기는 같은 셈·같은 결과다', () => {
  const list = norm([g('trip', '2026-12-22', '2026-12-25'), g('a', '2026-12-23T10:00:00+09:00', '2026-12-23T11:00:00+09:00'), g('b', '2026-12-26T10:00:00+09:00', '2026-12-29T11:00:00+09:00')]);
  const r = rangeOf('month', '2026-12-23'), month = weeksOf(list, r), week = weeksOf(list, rangeOf('week', '2026-12-23'));
  const shape = w => w.segments.map(s => [s.ev.id, s.startCol, s.endCol, s.lane, s.continuesLeft, s.continuesRight]);
  assert.deepEqual(shape(week[0]), shape(month[3])); assert.equal(week[0].laneCount, month[3].laneCount);
  assert.deepEqual(month.map(shape), segmentWeeks(list, monthRange(2026, 11)).map(shape), '일정 화면 월 보기와도 같다');
});
test('줄 수 자르기: 일부 날에서만 넘치는 막대는 보이는 날만 남고, 날마다 숨은 수를 센다', () => {
  const [week] = weeksOf(norm([g('long', '2026-12-20', '2026-12-27'), g('x', '2026-12-21', '2026-12-24'), g('y', '2026-12-22', '2026-12-23')]), rangeOf('week', '2026-12-23'));
  const all = clipWeek(week, Array(7).fill(Infinity)); assert.equal(all.runs.length, 3); assert.deepEqual(all.hidden, Array(7).fill(0));
  const two = clipWeek(week, Array(7).fill(2)); assert.deepEqual(two.hidden, [0, 0, 1, 0, 0, 0, 0]);
  const cut = clipWeek(week, [1, 1, 0, 1, 1, 1, 1]).runs.filter(r => r.ev.id === 'long');
  assert.deepEqual(cut.map(r => [r.startCol, r.endCol, r.continuesLeft, r.continuesRight]), [[0, 1, false, true], [3, 6, true, false]]);
});
test('하루에 걸린 일정과 시각: 이어진 일정은 시각 없이, 시작한 날만 시각', () => {
  const list = norm([g('night', '2026-12-22T22:00:00+09:00', '2026-12-23T02:00:00+09:00'), g('noon', '2026-12-23T12:00:00+09:00', '2026-12-23T13:00:00+09:00'), g('end', '2026-12-22T09:00:00+09:00', '2026-12-23T00:00:00+09:00')]);
  const on = eventsOn(list, '2026-12-23'); assert.deepEqual(on.map(e => [e.id, clockOn(e, '2026-12-23')]), [['night', ''], ['noon', '12:00']]);
});
test('캘린더 고르기: 키로 거르고, 하나도 못 찾으면 전부 보이며 알린다', () => {
  const list = [{calendarId: 'a'}, {calendarId: 'b'}], keys = new Map([['a', KEY], ['b', 'beefbeefbeef']]);
  assert.deepEqual(pickCalendars(list, 'all', keys), {events: list, missing: false});
  assert.deepEqual(pickCalendars(list, [KEY, '000000000000'], keys), {events: [list[0]], missing: false});
  assert.deepEqual(pickCalendars(list, ['000000000000'], keys), {events: list, missing: true});
});

const rtOf = (answers, owner = 'u1') => { const asked = []; return {asked, session: {read: () => ({user: {id: owner}})}, api: async path => { asked.push(path); const a = path.includes('action=status') ? answers.status : answers.events; if (a instanceof Error) throw a; return a; }}; };
const okAnswers = () => ({status: {connected: true, calendars: [{id: 'a@example.org', summary: '가'}, {id: 'b@example.org', summary: '나'}], selected: ['a@example.org']}, events: {events: [g('x', '2026-12-23', '2026-12-24', 'a@example.org')]}});
test('읽기: 한 번 읽은 답은 5분 동안 다시 묻지 않고, 그 안에 드는 기간도 같은 답에서 준다', async () => {
  dropCalendarReads(); const rt = rtOf(okAnswers()), one = readCalendar(rt, '2026-11-29', '2027-01-03'), two = readCalendar(rt, '2026-11-29', '2027-01-03');
  assert.equal(keptCalendar(rt, '2026-11-29', '2027-01-03'), null); assert.equal((await one).state, 'ok'); assert.equal(await two, await one); assert.equal(rt.asked.length, 2, '여럿이 물어도 연결 확인 1 + 일정 1');
  const out = keptCalendar(rt, '2026-11-29', '2027-01-03'); assert.equal(out.events[0].id, 'x');
  assert.deepEqual(keptCalendar(rt, '2026-12-20', '2026-12-27').events.map(e => e.id), ['x']); assert.deepEqual(keptCalendar(rt, '2026-12-24', '2026-12-25').events, [], '하루 일정은 다음 날에 없다');
  assert.equal(keptCalendar(rt, '2026-12-27', '2027-01-31'), null, '삐져나온 기간은 새로 묻는다'); await readCalendar(rt, '2026-12-27', '2027-01-31'); assert.equal(rt.asked.length, 3, '연결 확인은 다시 하지 않는다');
  assert.deepEqual(out.calendars, [{id: 'a@example.org', key: await calendarKey('a@example.org'), name: '가'}]);
  assert.match(out.calendars[0].key, /^[0-9a-f]{12}$/);
  assert.equal(keptCalendar(rtOf(okAnswers(), 'u2'), '2026-12-20', '2026-12-27'), null, '다른 사람의 답을 주지 않는다');
  dropCalendarEvents(); assert.equal(keptCalendar(rt, '2026-12-20', '2026-12-27'), null, '일정이 바뀌면 비운다'); await readCalendar(rt, '2026-12-20', '2026-12-27'); assert.equal(rt.asked.length, 4);
  const now = Date.now; try { Date.now = () => now() + 5 * 60 * 1000 + 1; assert.equal(keptCalendar(rt, '2026-12-20', '2026-12-27'), null, '5분이 지나면 다시 묻는다'); } finally { Date.now = now; }
});
test('읽기: 연결이 없거나 풀렸으면 일정은 묻지 않고, 못 읽은 답·일부만 읽은 답은 두지 않는다', async () => {
  const first = '2026-12-20', end = '2026-12-27', run = async status => { dropCalendarReads(); const rt = rtOf({...okAnswers(), status}); const out = await readCalendar(rt, first, end); return [out.state, rt.asked.length, keptCalendar(rt, first, end)?.state ?? null]; };
  assert.deepEqual(await run({connected: false}), ['off', 1, 'off']);
  assert.deepEqual(await run({connected: true, calendars: [], selected: ['primary'], warning: '권한 없음'}), ['fail', 1, null]);
  assert.deepEqual(await run(new Error('x')), ['fail', 1, null]);
  dropCalendarReads(); const part = okAnswers(); part.events.warning = '일부'; const rt = rtOf(part); assert.equal((await readCalendar(rt, first, end)).partial, true); assert.equal(keptCalendar(rt, first, end), null);
});
test('읽기: 연결 안 됨·실패·일부만·읽는 사이 바뀜을 가른다', async () => {
  const read = async a => { dropCalendarReads(); return (await readCalendar(rtOf(a), '2026-12-20', '2026-12-27')); }, ok = okAnswers();
  assert.equal((await read({status: {connected: false}, events: new Error('x')})).state, 'off');
  assert.equal((await read({...ok, events: new Error('x')})).state, 'fail'); assert.equal((await read({...ok, status: new Error('x')})).state, 'fail');
  assert.equal((await read({...ok, events: {events: [], warning: '오류'}})).state, 'fail'); assert.equal((await read({...ok, events: {...ok.events, warning: '일부'}})).partial, true);
  dropCalendarReads(); const flight = readCalendar(rtOf(ok), '2026-12-20', '2026-12-27'); dropCalendarReads(); assert.equal((await flight).state, 'stale');
  assert.equal((await readCalendar({api: async () => ({})}, '2026-12-20', '2026-12-27')).state, 'fail', '로그인한 사람을 모르면 묻지 않는다');
});
// 기기 저장 부르기 이름은 조각으로 적는다(저장소 전체의 기기 저장 점검이 이 시험을 새 쓰임으로 세지 않게).
const STORES = new RegExp(['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB', 'ownerCache'].join('|'));
test('이 기기에 일정을 남기지 않는다(기기 저장 부르기 없음)', () => {
  for (const f of ['note-calendar-data.mjs', 'note-calendar-block.js', 'note-calendar-model.mjs', 'note-calendar-text.mjs', 'calendar-week-row.js']) assert.doesNotMatch(readFileSync(`app/${f}`, 'utf8'), STORES, f);
});

// 읽기 그리기(ed-render.mjs): 채우는 함수를 주지 않은 화면(공유 페이지·블로그)은 자리 한 줄만 — 일정을 부르지 않는다.
test('renderDoc: options.calendar가 없으면 자리 한 줄, 있으면 그 함수가 한 번 채운다', async () => {
  const node = tag => ({tag, children: [], className: '', style: {}, attrs: {}, classList: {add() {}}, setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); return c; }, append(...c) { this.children.push(...c); }, querySelectorAll: () => [], textContent: ''});
  const before = globalThis.document; globalThis.document = {createElement: node, createTextNode: t => ({textContent: t}), createTreeWalker: () => ({nextNode: () => null})};
  try {
    const {renderDoc} = await import('../app/ed-render.mjs'), value = doc([cal({view: 'week', cals: [KEY]})]), calls = [];
    const place = renderDoc(value, null, {links: false}).children[0]; assert.match(place.textContent, /^달력 — 공유 페이지에서는 일정이 보이지 않아요$/);
    renderDoc(value, null, {links: false, calendar: (host, attrs) => calls.push([host.className, attrs.view])}); assert.deepEqual(calls, [['ed-cal', 'week']]);
  } finally { globalThis.document = before; }
});

// 화면 시험 도구(Playwright)는 글자 변환(ed-text.mjs)을 그대로 읽는데, 그 안에서 .js 파일을 부르면 시험이 시작 전에 멈춘다(③ 첫 올리기에서 모든 갈래 실패).
test('글자 변환이 부르는 파일은 모두 .mjs다', () => {
  const seen = new Set(), walk = f => { if (seen.has(f)) return; seen.add(f); assert.match(f, /\.mjs$/, f); for (const m of readFileSync(`app/${f}`, 'utf8').matchAll(/^(?:import|export)[^'\n]*from '(\.[^']+)'/gm)) walk(posix.join(posix.dirname(f), m[1])); };
  walk('ed-text.mjs'); assert.ok(seen.has('note-calendar-text.mjs'));
});
