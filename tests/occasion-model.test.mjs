// OCCASIONS: 생활 › 경조사 칸의 순수 계산(app/occasion-model.mjs). 가짜 이름만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../app/occasion-model.mjs';
import {OCCASION_FEATURE as MENU_KEY} from '../app/menu-model.mjs';

const T = '2026-12-24';
const people = [{id: 'p1', name: '한가람', relation: '동기'}, {id: 'p2', name: '서다온', relation: ''}];
const o = (id, x = {}) => ({id, person_id: 'p1', whose: 'theirs', kind: 'wedding', on_date: null, at_time: null, yearly: false, lunar_month: null, lunar_day: null, place: '', memo: '', cal_id: null, event_id: null, rev: 1, ...x});
const occs = [
  o('a', {kind: 'funeral', on_date: '2026-12-25', at_time: '07:00:00'}),
  o('b', {on_date: '2026-12-27', at_time: '12:30:00', place: '가상웨딩홀'}),
  o('c', {person_id: 'p2', kind: 'birthday', yearly: true, lunar_month: 12, lunar_day: 5}),
  o('d', {person_id: 'p2', kind: 'opening', on_date: '2027-02-20'}),
  o('e', {person_id: 'p2', on_date: '2026-10-17'}),
  o('f', {person_id: null, whose: 'mine', on_date: '2025-05-24', memo: '내 결혼식'}),
  o('g', {kind: 'first_birthday', on_date: '2025-11-08'}),
  o('z', {on_date: '2026-12-30', deleted_at: '2026-12-01T00:00:00Z'}),
];
const money = [
  {id: 'm1', occasion_id: 'e', person_id: 'p2', dir: 'out', amount: 100000},
  {id: 'm2', occasion_id: 'f', person_id: 'p1', dir: 'in', amount: 100000},
  {id: 'm3', occasion_id: 'f', person_id: 'p2', dir: 'in', amount: 50000},
  {id: 'm4', occasion_id: 'g', person_id: 'p1', dir: 'out', amount: 50000},
];

test('기능 키는 메뉴와 같은 글자(전체 기능 작업공간 전용)', () => { assert.equal(M.OCCASION_FEATURE, 'full_app'); assert.equal(MENU_KEY, M.OCCASION_FEATURE); });
test('금액 글자와 금액 칸 읽기', () => {
  assert.deepEqual([M.won(100000), M.won(12500), M.won(0), M.won(null), M.won(1500000)], ['10만 원', '12,500원', '0원', '', '150만 원']);
  assert.deepEqual([M.amountOf('100,000'), M.amountOf('5만'), M.amountOf(''), M.amountOf('-1'), M.amountOf('1000000001'), M.amountOf('50000원'), M.amountOf(0)], [100000, null, null, null, null, 50000, 0]);
});
test('서울 기준 오늘과 날짜 셈', () => {
  assert.equal(M.dayKey(new Date('2026-12-23T15:00:00Z')), '2026-12-24');
  assert.equal(M.dday('2026-12-27', T), 3);
  assert.deepEqual([M.ddayText(T, T), M.ddayText('2026-12-27', T), M.ddayText('2026-10-17', T), M.ddayText('2025-05-24', T)], ['오늘', '3일 뒤', '', '2025년']);
  assert.equal(M.weekday('2026-12-27'), '일');
  assert.equal(M.isDay('2027-02-31'), false);
});
test('음력 → 양력: 한국 음력, 윤달은 평달 기준, 30일이 없는 달은 말일', () => {
  if (!M.lunarReady()) return; // 한국 음력 달력이 없는 실행 환경에서는 빈 값을 돌려주는 것만 약속한다
  assert.equal(M.lunarNext('2026-12-24', 12, 5), '2027-01-12');
  assert.equal(M.lunarNext('2026-01-01', 1, 1), '2026-02-17', '설날');
  assert.equal(M.lunarNext('2026-01-01', 8, 15), '2026-09-25', '추석');
  assert.equal(M.lunarNext('2025-07-01', 6, 1), '2026-07-14', '2025년 윤6월은 건너뛴다');
  assert.equal(M.lunarNext('2027-06-01', 12, 2), '2027-12-29', '한 해에 두 번 오는 음력 12월 초');
  assert.equal(M.lunarNext('2027-01-12', 12, 5), '2027-01-12', '당일 포함');
  assert.deepEqual([M.lunarNext(T, 13, 1), M.lunarNext(T, 1, 31), M.lunarNext('x', 1, 1)], ['', '', '']);
  const last = M.lunarNext('2026-01-01', 2, 30);
  assert.match(last, /^2026-0[34]-\d\d$/);
});
test('다음 날짜: 해마다(양력)는 올해 또는 내년, 2월 29일은 28일로', () => {
  assert.equal(M.nextDate({yearly: true, on_date: '1990-03-02'}, T), '2027-03-02');
  assert.equal(M.nextDate({yearly: true, on_date: '1990-12-30'}, T), '2026-12-30');
  assert.equal(M.nextDate({yearly: true, on_date: '2000-02-29'}, '2027-01-01'), '2027-02-28');
  assert.equal(M.nextDate({on_date: '2026-10-17'}, T), '2026-10-17');
});
test('다가오는 것: 휴지통 줄은 빼고 가까운 날부터, 묶음 셋, 지난 것은 새 것부터', () => {
  const {next, past} = M.upcoming(occs, T);
  assert.deepEqual(next.map(x => x.o.id), M.lunarReady() ? ['a', 'b', 'c', 'd'] : ['a', 'b', 'd']);
  assert.deepEqual(past.map(x => x.o.id), ['e', 'g', 'f']);
  const g = M.groups(next, T);
  assert.deepEqual(g.map(([n, l]) => [n, l.map(x => x.o.id)]), M.lunarReady() ? [['7일 안', ['a', 'b']], ['한 달 안', ['c']], ['그 뒤', ['d']]] : [['7일 안', ['a', 'b']], ['그 뒤', ['d']]]);
  assert.deepEqual(M.upcoming([], T), {next: [], past: []});
});
test('지난 기록·지난번 줄·사람 합계는 저장하지 않고 그때 셈한다', () => {
  assert.deepEqual(M.history('p1', occs, money).map(h => [h.dir, h.amount, h.text]), [['out', 50000, '돌'], ['in', 100000, '내 결혼식']]);
  assert.deepEqual(M.pastLines('p1', occs, money), [{label: '지난번 받은 돈', amount: '10만 원', tail: '2025-05 내 결혼식'}, {label: '지난번 낸 돈', amount: '5만 원', tail: '2025-11 돌'}]);
  assert.deepEqual(M.pastLines('p1', occs, money, 'g').map(x => x.label), ['지난번 받은 돈'], '보고 있는 건은 뺀다');
  assert.deepEqual(M.pastLines('nobody', occs, money), []);
  assert.deepEqual(M.personSums('p2', occs, money), {out: 100000, in: 50000, count: 2});
  // 휴지통에 든 경조사의 돈은 세지 않는다
  assert.deepEqual(M.history('p1', occs, [...money, {id: 'mz', occasion_id: 'z', person_id: 'p1', dir: 'out', amount: 9}]).length, 2);
});
test('연도 합계: 낸 돈·받은 돈·건수와 종류별 줄', () => {
  const y = M.yearSum(occs, money, 2026);
  assert.deepEqual({out: y.out, in: y.in, count: y.count}, {out: 100000, in: 0, count: 3});
  assert.deepEqual(y.rows.map(r => [r.label, r.count, r.out, r.outPct]), [['결혼', 2, 100000, 100], ['부고', 1, 0, 0]]);
  const y25 = M.yearSum(occs, money, 2025);
  assert.deepEqual({out: y25.out, in: y25.in, count: y25.count}, {out: 50000, in: 150000, count: 2});
  assert.deepEqual(M.yearSum(occs, money, 1999), {out: 0, in: 0, count: 0, rows: []});
});
test('새 경조사 칸: 종류·누구·날짜가 차야 저장, 음력 생일은 월·일', () => {
  const f = M.newForm();
  assert.equal(M.formOk(f), false);
  assert.equal(M.formOk({...f, name: '한가람', date: '2027-03-13'}), true);
  assert.equal(M.formOk({...f, name: '0100000000000', date: '2027-03-13'}), false, '숫자뿐인 이름은 지우고 나면 빈 이름');
  assert.equal(M.formOk({...f, name: '한가람', date: '2027-02-31'}), false);
  assert.equal(M.formOk({...f, kind: 'birthday', cal: 'lunar', name: '민들레', lm: '12', ld: '5'}), true);
  assert.equal(M.formOk({...f, kind: 'birthday', cal: 'lunar', name: '민들레', lm: '13', ld: '5'}), false);
  assert.equal(M.formRows(f), null);
});
test('저장할 줄: 글자 칸의 계좌·전화 숫자를 지우고 지운 수를 알린다. 붙인 글 원문·계좌 칸은 없다', () => {
  const r = M.formRows({...M.newForm(), raw: '붙인 글 123-456-789012', name: ' 한가람 ', date: '2027-03-13', time: '12:30', place: '가상홀 3층 110-222-333444', memo: '가상은행 123-456-789012 · 화환', out: '100,000'});
  assert.deepEqual(r.person, {name: '한가람'});
  assert.deepEqual(r.occasion, {whose: 'theirs', kind: 'wedding', on_date: '2027-03-13', at_time: '12:30', yearly: false, lunar_month: null, lunar_day: null, place: '가상홀 3층', memo: '가상은행 · 화환', alerts: []});
  assert.equal(r.out, 100000); assert.equal(r.cut, 2);
  assert.doesNotMatch(JSON.stringify(r), /789012|333444|붙인 글/);
  const lunar = M.formRows({...M.newForm(), kind: 'birthday', cal: 'lunar', name: '민들레', lm: '12', ld: '5', date: '2027-01-01', time: '10:00'});
  assert.deepEqual([lunar.occasion.on_date, lunar.occasion.at_time, lunar.occasion.yearly, lunar.occasion.lunar_month, lunar.occasion.lunar_day], [null, null, true, 12, 5]);
  assert.equal(M.formRows({...M.newForm(), name: '한가람', date: '2027-03-13'}).out, null);
});
test('채우기는 칸 값만 바꾼다(저장하지 않는다)', () => {
  const f = M.applyFill({...M.newForm(), memo: '적던 메모'}, {kind: 'funeral', names: ['윤새벽'], date: '2026-12-26', time: '06:30', place: '가상병원', memo: '', miss: []}, '읽은 칸을 확인해 주세요');
  assert.deepEqual([f.kind, f.name, f.date, f.time, f.place, f.memo, f.note], ['funeral', '윤새벽', '2026-12-26', '06:30', '가상병원', '적던 메모', '읽은 칸을 확인해 주세요']);
});
test('구글 일정 본문: 제목·날짜·시간·장소만 — 돈·메모는 가지 않는다', () => {
  const timed = M.eventBody(o('x', {on_date: '2026-12-27', at_time: '12:30:00', place: '가상웨딩홀', memo: '비밀 메모 10만 원'}), people, T);
  assert.deepEqual(timed, {title: '한가람 결혼', memo: '', location: '가상웨딩홀', all_day: false, start_iso: '2026-12-27T03:30:00.000Z', end_iso: '2026-12-27T04:30:00.000Z'});
  assert.deepEqual(M.eventBody(o('x', {kind: 'funeral', on_date: '2026-12-25'}), people, T), {title: '한가람 부고', memo: '', location: '', all_day: true, start_date: '2026-12-25', end_date: '2026-12-25'});
  assert.equal(M.eventBody(o('x', {person_id: null, whose: 'mine', on_date: '2027-05-01'}), people, T).title, '내 결혼');
  assert.equal(M.eventBody(o('x', {}), people, T), null);
  if (M.lunarReady()) assert.deepEqual(M.eventBody(o('x', {person_id: 'p2', kind: 'birthday', yearly: true, lunar_month: 12, lunar_day: 5}), people, T), {title: '서다온 생일(음 12.5)', memo: '', location: '', all_day: true, start_date: '2027-01-12', end_date: '2027-01-12'});
  assert.doesNotMatch(JSON.stringify(timed), /비밀|10만/);
});
test('구글 일정과 어긋나면 일정이 이긴다(해마다·음력은 맞추지 않는다)', () => {
  const row = o('x', {on_date: '2026-12-27', at_time: '12:30:00', place: '가상웨딩홀'});
  assert.equal(M.eventDiff(row, {start: '2026-12-27T03:30:00.000Z', allDay: false, location: '가상웨딩홀'}), null);
  assert.deepEqual(M.eventDiff(row, {start: '2026-12-28T05:00:00.000Z', allDay: false, location: '가상컨벤션 010-0000-0000'}), {on_date: '2026-12-28', at_time: '14:00', place: '가상컨벤션'});
  assert.deepEqual(M.eventDiff(row, {start: '2026-12-27', allDay: true, location: '가상웨딩홀'}), {at_time: null});
  assert.equal(M.eventDiff(o('y', {kind: 'birthday', yearly: true, on_date: '1990-03-02'}), {start: '2027-03-05', allDay: true}), null);
  assert.equal(M.eventDiff(row, null), null); assert.equal(M.eventDiff(row, {start: 'x', allDay: false}), null);
});
test('한 건 화면 날짜 한 줄', () => {
  assert.equal(M.whenLine(o('x', {on_date: '2026-12-27', at_time: '12:30:00'}), T), '2026. 12. 27. (일) 12:30 · 3일 뒤');
  assert.equal(M.whenLine(o('x', {on_date: '2026-10-17'}), T), '2026. 10. 17. (토)');
  if (M.lunarReady()) assert.equal(M.whenLine(o('x', {kind: 'birthday', yearly: true, lunar_month: 12, lunar_day: 5}), T), '2027. 1. 12. (화) · 음력 12월 5일 · 해마다 · 19일 뒤');
});
test('화면 파일: 기기 저장·AI·보내기 없음, 표는 자료 모듈 한 곳만 부른다', () => {
  const view = readFileSync(new URL('../app/occasion-view.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const data = readFileSync(new URL('../app/occasion-data.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  for (const js of [view, data]) assert.doesNotMatch(js, /(?:local|session)(?:Storage)|(?:indexed)(?:DB)|ai-assist|sms:|mailto:|tg-send/);
  assert.doesNotMatch(view, /rest\/v1|functions\/v1/);
  assert.doesNotMatch(data, /service_role|app_family|app_collab/);
  // 붙인 글(raw)은 서버로 가는 줄에 실리지 않는다: 저장은 formRows가 만든 줄만 보낸다.
  assert.doesNotMatch(view, /addRow\([^)]*raw/);
  assert.match(view, /const r = rows \|\| formRows\(/);
});

test('경조사 읽기: 서버가 한 번에 1,000줄만 줘도 끝까지 이어 읽는다', async () => {
  const {readOccasions} = await import('../app/occasion-data.js');
  const money = Array.from({length: 2300}, (_, i) => ({id: `m${i}`})), calls = [];
  const rt = {context: {read: () => ({workspace: {id: 'w'}})}, api: async path => {
    const u = new URL(path, 'https://x.example'), name = u.pathname.split('/').pop(), offset = Number(u.searchParams.get('offset')), limit = Math.min(1000, Number(u.searchParams.get('limit')));
    calls.push(name); assert.match(u.searchParams.get('order'), /id\.asc$/);
    return name === 'app_occasion_money' ? money.slice(offset, offset + limit) : [];
  }};
  const got = await readOccasions(rt);
  assert.equal(got.money.length, 2300); assert.equal(new Set(got.money.map(m => m.id)).size, 2300);
  assert.equal(calls.filter(n => n === 'app_occasions').length, 1);
});

test('해마다 끈 생일: 음력은 적어 둔 날짜 한 번, 저장할 줄에는 다음 날짜가 함께 간다', () => {
  const x = o('l', {kind: 'birthday', yearly: false, lunar_month: 9, lunar_day: 15, on_date: '2026-10-25'});
  assert.equal(M.nextDate(x, T), '2026-10-25');
  assert.equal(M.eventBody(x, people, T).start_date, '2026-10-25');
  assert.doesNotMatch(M.whenLine(x, T), /해마다/);
  const f = {...M.newForm(), kind: 'birthday', name: '한가람', date: '2026-12-30', yearly: false};
  assert.equal(M.formRows(f, T).occasion.yearly, false);
  if (!M.lunarReady()) return;
  assert.deepEqual(M.lunarOf('2026-09-25'), {m: 8, d: 15});
  const r = M.formRows({...f, cal: 'lunar', lm: '12', ld: '5'}, T).occasion;
  assert.deepEqual([r.yearly, r.on_date, r.lunar_month], [false, '2027-01-12', 12]);
});
test('휴지통인 사람: 경조사·돈이 함께 빠지고(지우지 않음) 꺼내면 그대로, 합계도 맞는다', () => {
  const all = {people: people.map(p => p.id === 'p2' ? {...p, deleted_at: '2026-12-20T00:00:00Z'} : p), occasions: occs, money};
  const v = M.visible(all);
  assert.deepEqual(v.people.map(p => p.id), ['p1']);
  assert.deepEqual(v.occasions.map(x => x.id), ['a', 'b', 'f', 'g']);
  assert.deepEqual(v.money.map(m => m.id), ['m2', 'm4']);
  assert.equal(M.yearSum(v.occasions, v.money, 2025).in, 100000);
  assert.equal(M.tiedTo('p2', all), '경조사 3건·받은 돈 1건');
  assert.deepEqual(M.trashRows(all).map(x => [x.name, x.title, x.stuck]), [['people', '서다온 · 경조사 3건·받은 돈 1건', false], ['occasions', '한가람 결혼', false]]);
  const back = M.visible({...all, people});
  assert.equal(back.money.length, 4); assert.equal(M.yearSum(back.occasions, back.money, 2025).in, 150000);
});
test('해마다 오는 내 생일에 받은 돈은 적은 해의 합계에 들어간다(태어난 해·빈 날짜로 새지 않는다)', () => {
  const mine = o('b1', {whose: 'mine', person_id: null, kind: 'birthday', yearly: true, on_date: '1990-05-03'}), lunar = {...mine, id: 'b2', on_date: null, lunar_month: 4, lunar_day: 9};
  const m = [{id: 'x1', occasion_id: 'b1', person_id: 'p1', dir: 'in', amount: 30000, created_at: '2025-12-31T16:00:00Z'}, {id: 'x2', occasion_id: 'b2', person_id: 'p1', dir: 'in', amount: 20000, created_at: '2026-05-03T00:00:00Z'}];
  assert.deepEqual([2026, 2025, 1990].map(y => M.yearSum([mine, lunar], m, y).in), [50000, 0, 0]);
});

test('음력 계산을 못 하는 기기: 한 번만인 음력은 날짜를 만들 수 없으므로 저장할 수 없다고 본다(빈 날짜를 서버에 보내지 않는다)', async () => {
  const Real = Intl.DateTimeFormat;
  Intl.DateTimeFormat = function (l, o) { return new Real(String(l).replace('-u-ca-dangi', ''), o); };
  try {
    const N = await import('../app/occasion-model.mjs?no-dangi'), f = {...N.newForm(), kind: 'birthday', cal: 'lunar', name: '한가람', lm: '9', ld: '15'};
    assert.equal(N.lunarReady(), false);
    assert.equal(N.formOk({...f, yearly: false}), false); assert.equal(N.formRows({...f, yearly: false}, T), null);
    assert.equal(N.formOk(f), true); assert.equal(N.formRows(f, T).occasion.yearly, true);
  } finally { Intl.DateTimeFormat = Real; }
});

test('정렬: 이름은 한국어 가나다순(숫자·영문·괄호가 섞여도 늘 같은 순서), 금액은 큰 것·작은 것, 같은 금액은 이름순, 금액 없는 줄은 늘 맨 아래', () => {
  const r = (id, name, ...amounts) => ({id, name, amounts}), names = (list, sort) => M.sortRows(list, sort).map(x => x.name);
  const mixed = [r('7', 'Kim'), r('1', '하늘'), r('2', '가람(모임)'), r('3', '나루'), r('4', '가람'), r('5', '10조'), r('6', '2조'), r('8', '까치')];
  const asc = ['2조', '10조', '가람', '가람(모임)', '까치', '나루', '하늘', 'Kim'];
  assert.deepEqual(names(mixed), asc); // 처음 = 이름 오름차순
  assert.deepEqual(names([...mixed].reverse(), {key: 'name', dir: 'asc'}), asc);
  assert.deepEqual(names(mixed, {key: 'name', dir: 'desc'}), [...asc].reverse());
  const paid = [r('1', '하늘', 50000), r('2', '나루', null), r('3', '가람', 50000), r('4', '다온', 100000), r('5', '가온'), r('6', '바다', 0)];
  assert.deepEqual(names(paid, {key: 'amount', dir: 'desc'}), ['다온', '가람', '하늘', '바다', '가온', '나루']);
  assert.deepEqual(names(paid, {key: 'amount', dir: 'asc'}), ['바다', '가람', '하늘', '다온', '가온', '나루']);
  // 사람 목록: 받은 돈이 없는 사람끼리는 낸 돈으로, 둘 다 없으면 맨 아래. 받은 돈이 같으면 낸 돈이 달라도 이름순
  const two = [r('1', '가', null, 10000), r('2', '나', null, null), r('3', '다', 30000, 10000), r('4', '라', null, 70000), r('5', '마', 50000, null), r('6', '바', 30000, 90000)];
  assert.deepEqual(names(two, {key: 'amount', dir: 'desc'}), ['마', '다', '바', '라', '가', '나']);
  assert.deepEqual(names(two, {key: 'amount', dir: 'asc'}), ['다', '바', '마', '가', '라', '나']);
  // 같은 이름·같은 금액도 넣은 차례와 상관없이 같은 순서, 원본은 그대로
  const same = [r('b', '가람', 1), r('a', '가람', 1)];
  for (const key of ['name', 'amount']) for (const dir of ['asc', 'desc']) assert.deepEqual([same, [...same].reverse()].map(l => M.sortRows(l, {key, dir}).map(x => x.id)), [['a', 'b'], ['a', 'b']]);
  assert.deepEqual(same.map(x => x.id), ['b', 'a']); assert.deepEqual(M.sortRows(null), []);
});

test('맞는 사람: 이름 일부·초성·치는 중인 글자로 찾고, 똑같은 이름 하나뿐이면 비우며, 같은 정도면 이름순', () => {
  const list = ['나가람', '가람빛', '한가람', '가람', '하늘'].map((name, i) => ({id: String(i), name})), names = q => M.matchPeople(list, q).map(p => p.name);
  assert.deepEqual(names('가람'), ['가람', '가람빛', '나가람', '한가람']); // 똑같은 이름, 앞에서 맞은 이름이 먼저
  assert.deepEqual(names('ㅎㄱㄹ'), ['한가람']); assert.deepEqual(names('하느'), ['하늘']); assert.deepEqual(names('한가람'), []);
  assert.deepEqual(names('  '), []); assert.deepEqual(M.matchPeople(null, '가'), []);
});
