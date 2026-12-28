// OCCASIONS: 청첩장·부고 글 읽기 규칙(app/occasion-paste.mjs). 가짜 이름·가짜 장소·가짜 번호만.
// 지킬 것: 규칙만으로 읽는다(서버·AI 없음), 못 읽은 칸은 비운다, 계좌·전화 모양 숫자는 어느 칸에도 들어가지 않는다,
// 숫자 묶음 지우기는 서버 함수(private.app_occasion_clean, tests/auth-handoff/occasions-db.test.mjs)와 같은 결과다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readPaste, pasteNote, stripNumbers, cleanField} from '../app/occasion-paste.mjs';

const TODAY = '2026-12-24';
const WEDDING = '한가람 ♥ 서다온 결혼합니다\n\n신랑 한가람 · 신부 서다온\n2027년 3월 13일 토요일 낮 12시 30분\n장소: 가상웨딩홀 3층 그랜드홀\n\n마음 전하실 곳\n신랑측 가상은행 123-456-789012 한가람\n신부측 가상뱅크 3333-01-1234567 서다온\n연락처 010-0000-0000';
const FUNERAL = '[부고] 윤새벽 님의 모친 故 가나다 님께서 12월 23일 별세하셨기에 삼가 알려 드립니다.\n\n빈소: 가상병원 장례식장 5호실\n발인: 12월 26일 오전 6시 30분\n장지: 가상추모공원\n\n조의금 계좌 가상은행 987-65-432109';
const flat = r => [r.kind, ...r.names, r.date, r.time, r.place, r.memo].join('\n');

test('청첩장: 종류·두 사람·날짜·시간·장소를 읽고 계좌 2곳·전화 1곳은 어디에도 넣지 않는다', () => {
  const r = readPaste(WEDDING, TODAY);
  assert.deepEqual({kind: r.kind, names: r.names, date: r.date, time: r.time, place: r.place, miss: r.miss}, {kind: 'wedding', names: ['한가람', '서다온'], date: '2027-03-13', time: '12:30', place: '가상웨딩홀 3층 그랜드홀', miss: []});
  assert.equal(r.acct, 2); assert.equal(r.phone, 1);
  assert.doesNotMatch(flat(r), /\d{5,}|123-456|3333-01|010-0000/);
  assert.equal(pasteNote(r), '읽은 칸을 확인해 주세요 · 계좌번호 2곳은 넣지 않았어요');
});
test('부고: 아는 사람(상주 쪽)·발인 날짜·시간·빈소, 메모에 관계와 발인 날', () => {
  const r = readPaste(FUNERAL, TODAY);
  assert.deepEqual({kind: r.kind, names: r.names, date: r.date, time: r.time, place: r.place, memo: r.memo}, {kind: 'funeral', names: ['윤새벽'], date: '2026-12-26', time: '06:30', place: '가상병원 장례식장 5호실', memo: '모친상 · 발인 12/26'});
  assert.equal(r.acct, 1);
  assert.doesNotMatch(flat(r), /987|432109/);
});
test('날짜 모양: 점·빗금, 해가 없으면 다가오는 날, 오후·반·24시간', () => {
  assert.equal(readPaste('결혼식 2027.4.3 오후 2시 반\n가상컨벤션 2층', TODAY).date, '2027-04-03');
  assert.equal(readPaste('결혼식 2027.4.3 오후 2시 반\n가상컨벤션 2층', TODAY).time, '14:30');
  assert.equal(readPaste('결혼식 2027.4.3 오후 2시 반\n가상컨벤션 2층', TODAY).place, '가상컨벤션 2층');
  assert.equal(readPaste('신랑 표나루 신부 강하늘\n1월 9일 11:00 가상호텔', TODAY).date, '2027-01-09', '지난 달·일은 다음 해');
  assert.equal(readPaste('신랑 표나루 신부 강하늘\n12월 27일 11:00 가상호텔', TODAY).date, '2026-12-27');
  assert.equal(readPaste('신랑 표나루 신부 강하늘\n12월 27일 11:00 가상호텔', TODAY).time, '11:00');
  // 기능 점검 12/28: 해가 바뀐 직후 며칠 지난 날은 1년 뒤가 아니라 지난 그날
  assert.equal(readPaste('표나루 님의 부친상\n발인 12월 30일 07:00 가상장례식장', '2027-01-02').date, '2026-12-30');
  assert.equal(readPaste('신랑 표나루 신부 강하늘\n1월 1일 11:00 가상호텔', '2027-01-02').date, '2027-01-01');
  assert.equal(readPaste('신랑 표나루 신부 강하늘\n3월 6일 11:00 가상호텔', '2027-01-02').date, '2027-03-06');
  assert.equal(readPaste('표나루 님의 돌잔치\n2027-02-20 18:00\n장소 가상호텔 연회장', TODAY).kind, 'first_birthday');
  assert.equal(readPaste('강하늘 개업\n2027/1/9', TODAY).kind, 'opening');
});
test('못 읽은 칸은 비우고 miss에 적는다(지어내지 않는다)', () => {
  const r = readPaste('안녕하세요 다음 주에 뵙겠습니다', TODAY);
  assert.deepEqual({kind: r.kind, names: r.names, date: r.date, time: r.time, place: r.place}, {kind: '', names: [], date: '', time: '', place: ''});
  assert.deepEqual(r.miss, ['name', 'date', 'place']);
  assert.equal(pasteNote(r), '3칸은 못 읽었어요');
  assert.equal(readPaste('신랑 한가람 신부 서다온 2027년 2월 31일', TODAY).date, '', '없는 날짜는 비운다');
  assert.equal(readPaste('', TODAY).miss.length, 3);
  assert.equal(readPaste('신랑 한가람\n3월 13일', '').date, '', '오늘을 모르면 해 없는 날짜는 비운다');
});
test('숫자 묶음 지우기: 서버와 같은 본보기 표 — 지워야 할 것·남겨야 할 것·알려진 한계', () => {
  const cases = JSON.parse(readFileSync(new URL('./occasion-clean-cases.json', import.meta.url), 'utf8'));
  assert.ok(cases.remove.length >= 20 && cases.keep.length >= 10);
  for (const [raw, want] of cases.remove) { assert.equal(cleanField(raw).text, want, raw); assert.ok(cleanField(raw).cut >= 1, raw); }
  for (const raw of cases.keep) assert.deepEqual(cleanField(raw), {text: raw, cut: 0}, raw);
  for (const [raw, want] of cases.limits) assert.equal(cleanField(raw).text, want, raw);
  assert.deepEqual(stripNumbers('010-0000-0000 / 3333-01-1234567'), {text: ' / ', acct: 1, phone: 1});
  assert.deepEqual(stripNumbers('계좌 010 0000 0000 · 110 222 333444'), {text: '계좌  · ', acct: 1, phone: 1});
  assert.equal(cleanField(null).text, '');
});
test('빈칸·점으로 끊은 계좌가 든 청첩장: 어느 칸에도 숫자가 들어가지 않고 날짜·시간·장소는 그대로 읽는다', () => {
  const r = readPaste('신랑 한가람 · 신부 서다온\n2027.11.16 14:00\n장소: 가상웨딩홀 3층 그랜드홀\n\n마음 전하실 곳\n신랑 한가람 123 456 789012\n신부 서다온 가상뱅크 3333.01.1234567\n예금주 서다온 010 0000 0000', TODAY);
  assert.deepEqual({names: r.names, date: r.date, time: r.time, place: r.place}, {names: ['한가람', '서다온'], date: '2027-11-16', time: '14:00', place: '가상웨딩홀 3층 그랜드홀'});
  assert.equal(r.acct, 2); assert.equal(r.phone, 1);
  assert.doesNotMatch(flat(r), /789012|1234567|3333|0000/);
});
test('서버 함수와 같은 규칙 글자를 쓴다(화면·DB가 따로 놀지 않게)', async () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261226160000_occasions.sql', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../app/occasion-paste.mjs', import.meta.url), 'utf8');
  const P = await import('../app/occasion-paste.mjs');
  assert.match(sql, /'\[0-9\]\{2,6\}\(\?:\[-–\]\[ \]\?\[0-9\]\{2,7\}\)\{1,3\}\|\[0-9\]\{10,\}'/);
  assert.match(js, /const NUMS = \/\\d\{2,6\}\(\?:\[-–\] \?\\d\{2,7\}\)\{1,3\}\|\\d\{10,\}\/g;/);
  assert.ok(sql.includes(`c_words constant text := '${P.WORDS_SRC}';`), '은행·계좌 낱말');
  assert.ok(sql.includes(`c_keep constant text := '${P.KEEP_SRC}';`), '남길 날짜·시각·금액');
  assert.ok(sql.includes(`c_group constant text := '${P.GROUP_SRC}';`), '끊어 쓴 숫자 묶음');
  assert.equal((sql.match(/>= 9 then/g) || []).length, 2);
});
test('읽는 파일은 서버·AI·기기 저장을 부르지 않는다', () => {
  const js = readFileSync(new URL('../app/occasion-paste.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|(?:local|session)(?:Storage)|(?:indexed)(?:DB)|import\s*\(|rt\.api|ai-assist/);
  assert.doesNotMatch(js, /^import /m);
});
