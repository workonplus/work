import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../../supabase/functions/_shared/calendar-recurrence.mjs';

// CAL-반복일정수정(요청 #5206): 반복 규칙 계산(네트워크 없음). 값은 모두 지어낸 것이다.
const at = (iso, tz) => ({ naive: R.toNaive(Date.parse(iso), tz) });
const seoul = '2027-01-06T10:00:00+09:00';

test('벽시계 값: 서머타임이 있는 시간대에서도 날짜를 옮기면 같은 시각이 남는다', () => {
  const tz = 'America/New_York', before = R.toNaive(Date.parse('2027-03-10T15:00:00Z'), tz); // 10:00 EST
  assert.equal(R.localString(before), '2027-03-10T10:00:00');
  const after = R.fromNaive(before + 7 * R.DAY, tz); // 3월 14일 서머타임 시작 뒤
  assert.equal(new Date(after).toISOString(), '2027-03-17T14:00:00.000Z');
  assert.equal(R.localString(R.toNaive(after, tz)), '2027-03-17T10:00:00');
  assert.deepEqual(R.edgeOut(before + 7 * R.DAY, false, tz), { dateTime: '2027-03-17T10:00:00', timeZone: tz, date: null });
  assert.deepEqual(R.edgeOut(Date.UTC(2027, 2, 17), true, tz), { date: '2027-03-17', dateTime: null, timeZone: null });
  // 시차 없는 시각 글자는 그 시간대의 벽시계 값으로 읽는다(시험을 돌리는 기기의 시간대와 상관없이).
  assert.deepEqual(R.edge({ dateTime: '2027-03-17T10:00:00', timeZone: tz }, tz), { allDay: false, ms: Date.parse('2027-03-17T14:00:00Z'), naive: Date.UTC(2027, 2, 17, 10) });
  assert.equal(R.edge({ dateTime: '2027-03-17T10:00:00-04:00' }, tz).naive, Date.UTC(2027, 2, 17, 10));
  assert.equal(R.validZone('Asia/Seoul'), true);
  assert.equal(R.validZone('Nowhere/Zone'), false);
});

test('회차 id: 종일은 날짜, 시간 일정은 UTC 시각 — 읽고 다시 만들면 같다', () => {
  const n = R.toNaive(Date.parse(seoul), 'Asia/Seoul');
  assert.equal(R.instanceId('ser', n, false, 'Asia/Seoul'), 'ser_20270106T010000Z');
  assert.equal(R.instanceId('ser', Date.UTC(2027, 0, 6), true, 'Asia/Seoul'), 'ser_20270106');
  assert.deepEqual(R.parseInstanceId('a_b_20270106T010000Z', 'Asia/Seoul'), { master: 'a_b', key: '20270106T010000Z', allDay: false, naive: n });
  assert.equal(R.parseInstanceId('plain', 'Asia/Seoul'), null);
});

test('앱이 나타낼 수 있는 규칙만 값으로 읽고, 나머지는 글로만', () => {
  const read = (lines, iso = seoul) => R.readRule(lines, at(iso, 'Asia/Seoul'), 'Asia/Seoul');
  assert.equal(read([]), null);
  assert.deepEqual(read(['RRULE:FREQ=DAILY']), { rule: { freq: 'daily', interval: 1, days: [], until: null, count: null, wkst: null }, complex: false, text: '매일' });
  assert.equal(read(['RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;WKST=SU']).text, '2주마다 화·목');
  // WKST는 값으로 지켜 다시 쓸 때 잃지 않는다(월요일은 기본값이라 적지 않는다).
  assert.equal(read(['RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;WKST=SU']).rule.wkst, 'SU');
  assert.equal(R.ruleLine(read(['RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;WKST=SU']).rule, at(seoul, 'Asia/Seoul'), false, 'Asia/Seoul'), 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;WKST=SU');
  // 앞에서 나눈 묶음의 끝(다음 회차 1초 전)은 그 전날까지로 읽는다 — 그날 23:59로 다시 쓰면 나눈 날이 되살아난다.
  assert.deepEqual([read(['RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270120T005959Z']).rule.until, read(['RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270120T005959Z']).text], ['2027-01-19', '매주 수 · 2027-01-19까지']);
  assert.equal(read(['RRULE:FREQ=MONTHLY;BYMONTHDAY=-1;UNTIL=20270228T005959Z'], '2027-01-31T10:00:00+09:00').text, '매월 말일 · 2027-02-27까지');
  assert.deepEqual(R.shiftRule({ freq: 'weekly', days: [3], until: '2027-03-02' }, 2), { freq: 'weekly', days: [5], until: '2027-03-04' });
  assert.deepEqual(R.readDates(['RDATE;TZID=Asia/Seoul:20270108T100000', 'RDATE;VALUE=DATE:20270110'], 'Asia/Seoul').map(n => new Date(n).toISOString().slice(0, 16)), ['2027-01-08T10:00', '2027-01-10T00:00']);
  assert.equal(R.readDates(['RDATE;VALUE=PERIOD:20270108T100000Z/PT1H'], 'Asia/Seoul'), null);
  assert.equal(R.dateLine('RDATE', [Date.UTC(2027, 0, 8, 10)], false, 'Asia/Seoul'), 'RDATE;TZID=Asia/Seoul:20270108T100000');
  assert.deepEqual(read(['RRULE:FREQ=WEEKLY']).rule.days, [3]);
  assert.equal(read(['RRULE:FREQ=MONTHLY;BYMONTHDAY=6;COUNT=10', 'EXDATE;TZID=Asia/Seoul:20270206T100000']).text, '매월 6일 · 10회');
  assert.equal(read(['RRULE:FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=6']).text, '매년 1월 6일');
  assert.deepEqual([read(['RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270331T145959Z']).rule.until, read(['RRULE:FREQ=WEEKLY;UNTIL=20270331']).rule.until], ['2027-03-31', '2027-03-31']);
  for (const [lines, text] of [[['RRULE:FREQ=MONTHLY;BYDAY=2TU'], '매월 둘째 화요일'], [['RRULE:FREQ=MONTHLY;BYDAY=-1FR'], '매월 마지막 금요일'], [['RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'], '매월 말일'], [['RRULE:FREQ=MONTHLY;BYMONTHDAY=1,15'], '매월 1일·15일'], [['RRULE:FREQ=MONTHLY;BYMONTHDAY=7'], '매월 7일'], [['RRULE:FREQ=WEEKLY;BYDAY=MO;BYSETPOS=1'], '복잡한 반복'], [['RRULE:FREQ=DAILY', 'RDATE;VALUE=DATE:20270301'], '매일'], [['RDATE;VALUE=DATE:20270301'], '복잡한 반복']]) {
    const r = read(lines);
    assert.deepEqual([r.rule, r.complex, r.text], [null, true, text], lines.join());
  }
});

test('화면이 보낸 규칙 검사와 RRULE 한 줄', () => {
  assert.equal(R.cleanRule(null), null);
  for (const bad of [undefined, {}, { freq: 'hourly' }, { freq: 'daily', interval: 0 }, { freq: 'weekly', days: [7] }, { freq: 'daily', until: '2027-13-40x' }, { freq: 'daily', count: 0 }, { freq: 'daily', until: '2027-03-01', count: 3 }]) assert.equal(R.cleanRule(bad), undefined, JSON.stringify(bad));
  const start = at(seoul, 'Asia/Seoul');
  assert.equal(R.ruleLine(R.cleanRule({ freq: 'weekly' }), start, false, 'Asia/Seoul'), 'RRULE:FREQ=WEEKLY;BYDAY=WE');
  assert.equal(R.ruleLine(R.cleanRule({ freq: 'weekly', interval: 2, days: [4, 2, 2], until: '2027-03-31' }), start, false, 'Asia/Seoul'), 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270331T145959Z');
  assert.equal(R.ruleLine(R.cleanRule({ freq: 'monthly', until: '2027-03-31' }), start, true, 'Asia/Seoul'), 'RRULE:FREQ=MONTHLY;UNTIL=20270331');
  assert.equal(R.ruleLine(R.cleanRule({ freq: 'yearly', count: 5 }), start, false, 'Asia/Seoul'), 'RRULE:FREQ=YEARLY;COUNT=5');
  assert.deepEqual(R.shiftDays({ freq: 'weekly', days: [0, 6] }, 1).days, [0, 1]);
  assert.deepEqual(R.shiftDays({ freq: 'weekly', days: [1] }, -2).days, [6]);
});

test('그 회차 바로 앞에서 끝내기: 시간 일정은 1초 전 UTC, 종일은 전날 — 다른 줄과 다른 칸은 글자 그대로', () => {
  const n = R.toNaive(Date.parse('2027-01-20T10:00:00+09:00'), 'Asia/Seoul');
  assert.deepEqual(R.endBefore(['RRULE:FREQ=WEEKLY;COUNT=9;BYDAY=WE', 'EXDATE;TZID=Asia/Seoul:20270113T100000'], n, false, 'Asia/Seoul'), ['RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270120T005959Z', 'EXDATE;TZID=Asia/Seoul:20270113T100000']);
  assert.deepEqual(R.endBefore(['RRULE:FREQ=MONTHLY;BYMONTHDAY=-1;UNTIL=20281231'], Date.UTC(2027, 1, 28), true, 'Asia/Seoul'), ['RRULE:FREQ=MONTHLY;BYMONTHDAY=-1;UNTIL=20270227']);
  assert.equal(R.untilBefore(R.toNaive(Date.parse('2027-03-17T14:00:00Z'), 'America/New_York'), false, 'America/New_York'), '20270317T135959Z');
  assert.equal(R.countOf('RRULE:FREQ=DAILY;COUNT=12'), 12);
  assert.equal(R.countOf('RRULE:FREQ=DAILY'), null);
});

test('지운 회차(EXDATE): 세 가지 꼴을 읽고, 일정 꼴에 맞춰 다시 쓴다', () => {
  const n = R.toNaive(Date.parse('2027-01-13T10:00:00+09:00'), 'Asia/Seoul');
  assert.deepEqual(R.readExdates(['EXDATE;TZID=Asia/Seoul:20270113T100000', 'EXDATE:20270113T010000Z', 'EXDATE;TZID=UTC:20270113T010000'], 'Asia/Seoul'), [n, n, n]);
  assert.deepEqual(R.readExdates(['EXDATE;VALUE=DATE:20270113,20270120'], 'Asia/Seoul'), [Date.UTC(2027, 0, 13), Date.UTC(2027, 0, 20)]);
  assert.equal(R.readExdates(['EXDATE:garbage'], 'Asia/Seoul'), null);
  assert.equal(R.exdateLine([n, n], false, 'Asia/Seoul'), 'EXDATE;TZID=Asia/Seoul:20270113T100000');
  assert.equal(R.exdateLine([n], true, 'Asia/Seoul'), 'EXDATE;VALUE=DATE:20270113');
  assert.equal(R.exdateLine([], false, 'Asia/Seoul'), null);
});
