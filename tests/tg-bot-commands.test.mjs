// 텔레그램 봇 명령 풀기(순수 모듈) 시험. 설계 docs/design/tg-bot-commands.md 2·3절, 약속 docs/design/tg-bot-build.md.
// 이름은 모두 가짜다(가상지부·가상회의). 기준 시각은 2026-12-24(목) 06:35 한국 시간.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  COMMANDS, parseMessage, parseWhen, parseTask, parseEvent, parseHabit, matchName, splitText, botCommandList, helpText,
} from '../supabase/functions/_shared/tg-bot/commands.mjs';

const NOW = new Date('2026-12-24T06:35:00+09:00');
const pm = (t, o = {}) => parseMessage(t, { now: NOW, ...o });
const when = (t, o) => parseWhen(t, NOW, o);

// ───────── COMMANDS ─────────

test('COMMANDS: 설계 2절의 모든 명령이 있다', () => {
  const need = ['노트', '조직', '사업', '보고', '할일', '일정', '오늘한일', '잊지말기', '가족', '오늘', '내일', '이번주', '찾기', '교섭', '원장',
    '하루', '통화', '녹음', '텔레', '명령', '폴더', '파일', '노트목록', '열기', '근력', '음주', '달리기', '식사', '습관',
    '알림', '알림설정', '추가', '수정', '삭제',
    '한장', // 일정 전 한 장(이슈 #4696, 2026-12-25)
    '저장', '약속']; // 2.4 바로 넣기(기사 링크)·2.5 기다리는 약속을 글로도 닿게 더함
  const names = COMMANDS.map((c) => c.name);
  assert.deepEqual([...names].sort(), [...need].sort());
  assert.equal(new Set(names).size, names.length);
});

test('COMMANDS: 영문 이름은 텔레그램 규칙(소문자·숫자·밑줄 32자)이고 겹치지 않는다', () => {
  const seen = new Set();
  for (const c of COMMANDS) {
    assert.ok(c.help && c.help.length <= 200, c.name);
    for (const e of [c.en, ...c.enAliases]) {
      assert.match(e, /^[a-z][a-z0-9_]{0,31}$/, e);
      assert.ok(!seen.has(e), `겹침 ${e}`);
      seen.add(e);
    }
  }
});

test('COMMANDS: 한글 모양이 서로 겹치지 않고, 얼어 있다', () => {
  const seen = new Set();
  for (const c of COMMANDS) for (const f of [...c.forms, ...c.exactOnly]) {
    assert.ok(!seen.has(f), `겹침 ${f}`);
    seen.add(f);
  }
  assert.ok(Object.isFrozen(COMMANDS) && Object.isFrozen(COMMANDS[0]) && Object.isFrozen(COMMANDS[0].forms));
});

test('COMMANDS: 모든 모양·앞 "/"·영문 별칭이 자기 표준 이름으로 풀린다', () => {
  for (const c of COMMANDS) {
    const arg = c.args === 'none' ? '' : ' 가상';
    for (const f of c.forms) {
      assert.equal(pm(`${f}${arg}`).name, c.name, f);
      assert.equal(pm(`/${f}${arg}`).name, c.name, `/${f}`);
    }
    for (const f of c.exactOnly) assert.equal(pm(f).name, c.name, f);
    for (const e of [c.en, ...c.enAliases]) {
      assert.equal(pm(`/${e}${arg}`).name, c.name, e);
      assert.equal(pm(`/${e.toUpperCase()}@Gasang_bot${arg}`).name, c.name, e);
      assert.equal(pm(`${e}${arg}`).name, null, `'/' 없는 영문 ${e}`);
    }
  }
});

test('botCommandList·helpText: 목록에 답장 전용은 없고, 도움말에는 모든 명령이 있다', () => {
  const list = botCommandList();
  assert.ok(list.every((x) => /^[a-z][a-z0-9_]*$/.test(x.command) && x.description.length <= 256));
  assert.ok(!list.some((x) => ['add', 'edit', 'delete'].includes(x.command)));
  assert.ok(list.length <= 100);
  const help = helpText();
  for (const c of COMMANDS) assert.ok(help.includes(`${c.name} — `), c.name);
  assert.ok(help.length < 4096);
});

// ───────── parseMessage ─────────

test('parseMessage: 설계 표의 예', () => {
  const cases = [
    ['노트 회의 준비\n본문 첫 줄\n둘째 줄', '노트', '회의 준비', '본문 첫 줄\n둘째 줄'],
    ['조직 가상지부\n오늘 간담회', '조직', '가상지부', '오늘 간담회'],
    ['사업 가상사업\n진행 내용', '사업', '가상사업', '진행 내용'],
    ['보고 가상회의\n결과', '보고', '가상회의', '결과'],
    ['할일 내일 자료 보내기', '할일', '내일 자료 보내기', ''],
    ['일정 12/28 14:00 가상회의 @회의실', '일정', '12/28 14:00 가상회의 @회의실', ''],
    ['오늘 한 일 자료 정리함', '오늘한일', '자료 정리함', ''],
    ['잊지말기 잊지 말 것', '잊지말기', '잊지 말 것', ''],
    ['잊지 말기 전화', '잊지말기', '전화', ''], ['일지 자료 정리함', '옛명령', '자료 정리함', ''], ['메모 전화', '옛명령', '전화', ''],
    ['가족 저녁 약속', '가족', '저녁 약속', ''],
    ['찾기 낱말', '찾기', '낱말', ''],
    ['교섭 가상지부', '교섭', '가상지부', ''],
    ['원장 낱말', '원장', '낱말', ''],
    ['하루 12/20', '하루', '12/20', ''],
    ['통화', '통화', '', ''],
    ['통화 가상이름', '통화', '가상이름', ''],
    ['녹음', '녹음', '', ''],
    ['텔레 낱말', '텔레', '낱말', ''],
    ['명령', '명령', '', ''],
    ['폴더', '폴더', '', ''],
    ['폴더 회의자료', '폴더', '회의자료', ''],
    ['파일 낱말', '파일', '낱말', ''],
    ['노트목록', '노트목록', '', ''],
    ['노트목록 가상폴더', '노트목록', '가상폴더', ''],
    ['열기 회의 준비', '열기', '회의 준비', ''],
    ['근력', '근력', '', ''],
    ['음주 조금', '음주', '조금', ''],
    ['달리기 5.2', '달리기', '5.2', ''],
    ['식사 점심\n단백질 30', '식사', '점심', '단백질 30'],
    ['습관', '습관', '', ''],
    ['알림 15:00 전화하기', '알림', '15:00 전화하기', ''],
    ['알림', '알림', '', ''],
    ['알림설정', '알림설정', '', ''],
    ['추가\n덧붙일 글', '추가', '', '덧붙일 글'],
    ['수정\n새 글', '수정', '', '새 글'],
    ['삭제', '삭제', '', ''],
    ['오늘', '오늘', '', ''],
    ['내일', '내일', '', ''],
    ['이번주', '이번주', '', ''],
  ];
  for (const [text, name, title, body] of cases) {
    const c = pm(text);
    assert.deepEqual([c.name, c.title, c.body], [name, title, body], text);
    assert.equal(c.raw, text);
  }
});

test('parseMessage: 돌려주는 모양(build.md 3절 칸 + prefix)', () => {
  const c = pm('노트 가상');
  assert.deepEqual(Object.keys(c).sort(), ['body', 'date', 'files', 'forwarded', 'messageId', 'name', 'prefix', 'raw', 'replyTo', 'title'].sort());
  assert.deepEqual([c.messageId, c.replyTo, c.forwarded, c.files, c.date, c.prefix], [null, null, null, [], null, '']);
  const n = pm('그냥 쓴 글');
  assert.deepEqual(Object.keys(n).sort(), Object.keys(c).sort());
  assert.deepEqual([n.name, n.title, n.body], [null, '', '그냥 쓴 글']);
});

test('parseMessage: 명령 낱말 뒤에 띄어쓰기나 줄 끝이 올 때만 명령', () => {
  for (const t of ['노트북 샀다', '노트를 정리했다', '조직도 그리기', '할일이 많다', '일정표 확인', '메모지 사기', '가족들과 저녁',
    '폴더블 폰', '파일럿 시험', '알림음 바꾸기', '삭제함', '수정본 보냄', '추가로 확인', '찾기가 어렵다', '오늘은 쉬는 날',
    '통화했음', '사업부 회의', '보고서 쓰기', '달리기를 했다', '음주운전 기사', '식사했음', '습관처럼', '명령어', '하루종일', '열기구']) {
    assert.equal(pm(t).name, null, t);
  }
  for (const t of ['노트', '노트 ', '노트\n본문', '노트\t가상', '노트\u00a0가상', '노트\u3000가상']) assert.equal(pm(t).name, '노트', JSON.stringify(t));
});

test('parseMessage: 첫 줄만 명령으로 본다(본문 속 낱말은 명령이 아니다)', () => {
  assert.equal(pm('어제 있었던 일\n노트 가상').name, null);
  assert.equal(pm('\n노트 가상').name, null);
  const c = pm('잊지말기 가상\n삭제\n할일 내일');
  assert.deepEqual([c.name, c.title, c.body], ['잊지말기', '가상', '삭제\n할일 내일']);
});

test('parseMessage: 띄어쓰기 변형', () => {
  assert.deepEqual([pm('할 일 내일 자료').name, pm('할 일 내일 자료').title], ['할일', '내일 자료']);
  assert.equal(pm('할 일').name, '할일');
  assert.equal(pm('할  일 가상').name, '할일');
  assert.equal(pm('이번 주').name, '이번주');
  assert.equal(pm('알림 설정').name, '알림설정');
  assert.equal(pm('알림 설정 아침 끄기').title, '아침 끄기');
  assert.equal(pm('도움말').name, '명령');
  // '노트 목록'은 줄 전체가 그 글자일 때만 목록. 더 쓰면 새 노트다(노트 만들기를 목록 보기로 바꿔 읽지 않는다).
  assert.equal(pm('노트 목록').name, '노트목록');
  assert.deepEqual([pm('노트 목록 정리').name, pm('노트 목록 정리').title], ['노트', '목록 정리']);
  assert.equal(pm('노트 목록\n본문').name, '노트목록');
});

test('parseMessage: 뒤에 글을 받지 않는 명령은 글이 붙으면 명령이 아니다', () => {
  for (const t of ['오늘 날씨가 좋다', '내일 자료 보내기', '이번주 바쁨', '이번 주 바쁨', '녹음 파일 정리', '명령 노트', '습관 만들기', '/today 가상', '도움말 주세요']) {
    assert.equal(pm(t).name, null, t);
  }
});

test('parseMessage: 앞 "/"와 영문 별칭', () => {
  assert.deepEqual([pm('/노트 가상').name, pm('/노트 가상').title], ['노트', '가상']);
  assert.deepEqual([pm('/note@Gasang_bot   가상 제목').name, pm('/note@Gasang_bot   가상 제목').title], ['노트', '가상 제목']);
  assert.equal(pm('/NOTE').name, '노트');
  assert.equal(pm('/todo 내일 가상').name, '할일');
  assert.equal(pm('/help').name, '명령');
  for (const t of ['/', '/ 노트 가상', '//노트', '/notebook 가상', '/note2 가상', '/없는명령', '/start', 'note 가상', '/note@ 가상']) {
    assert.equal(pm(t).name, null, t);
  }
});

test('parseMessage: 빈 글·글자 아닌 값·보이지 않는 글자', () => {
  for (const t of ['', '   ', '\n\n', null, undefined, 42, {}]) assert.equal(pm(t).name, null, String(t));
  assert.equal(pm(null).raw, '');
  assert.equal(pm('\ufeff노트 가상').name, '노트');
  assert.equal(pm('  노트   가상  제목  ').title, '가상  제목');
  const c = pm('노트 가상\r\n첫 줄\r\n\r\n셋째 줄\r\n\r\n');
  assert.equal(c.body, '첫 줄\n\n셋째 줄');
  assert.equal(pm('노트 가상\n\n\n  들여 쓴 줄').body, '  들여 쓴 줄');
});

test('parseMessage: 전달된 글은 명령이 아니다(B4)', () => {
  const c = pm('노트 가상\n본문', { forwarded: { from: '가상이름', at: 0 } });
  assert.deepEqual([c.name, c.body], [null, '노트 가상\n본문']);
});

test('parseMessage: 내가 정한 별칭', () => {
  const aliases = { 회의록: '노트', '거래처': '조직', '/빨리': '잊지말기', 없는것: '없는명령', '': '노트' };
  assert.deepEqual([pm('회의록 가상\n본문', { aliases }).name, pm('회의록 가상', { aliases }).title], ['노트', '가상']);
  assert.equal(pm('/거래처 가상지부', { aliases }).name, '조직');
  assert.equal(pm('빨리 가상', { aliases }).name, '잊지말기');
  assert.equal(pm('회의록장 가상', { aliases }).name, null);
  assert.equal(pm('없는것 가상', { aliases }).name, null);
  assert.equal(pm('회의록 가상').name, null);
  assert.equal(pm('노트 가상', { aliases }).name, '노트');
});

test('parseMessage: 앞 날짜 + 습관 명령만 prefix로 받는다', () => {
  const ok = [['어제 근력', '근력', '어제', ''], ['오늘 근력', '근력', '오늘', ''], ['12/23 달리기 5.2', '달리기', '12/23', '5.2'],
    ['12월 23일 음주 많이', '음주', '12월 23일', '많이'], ['월요일 식사 점심', '식사', '월요일', '점심'], ['어제  근력', '근력', '어제', '']];
  for (const [t, name, prefix, title] of ok) {
    const c = pm(t);
    assert.deepEqual([c.name, c.prefix, c.title], [name, prefix, title], t);
  }
  for (const t of ['어제 노트 가상', '어제 할일 가상', '어제 근력운동', '다음주 근력', '어제 14:00 근력', '13/45 근력', '어제 습관', '/어제 근력', '어제']) {
    assert.equal(pm(t).name, null, t);
  }
});

// ───────── parseWhen ─────────

const W = (date, time, endTime, rest, past = false) => ({ date, time, endTime, rest, past, unknown: false });

test('parseWhen: 날짜 낱말', () => {
  assert.deepEqual(when('오늘 가상'), W('2026-12-24', null, null, '가상'));
  assert.deepEqual(when('내일 자료 보내기'), W('2026-12-25', null, null, '자료 보내기'));
  assert.deepEqual(when('모레'), W('2026-12-26', null, null, ''));
  assert.deepEqual(when('어제 가상'), W('2026-12-23', null, null, '가상', true));
  assert.deepEqual(when('내일까지 자료'), W('2026-12-25', null, null, '자료'));
  assert.deepEqual(when('내일에 가상'), W('2026-12-25', null, null, '가상'));
  // 붙여 쓴 다른 말은 날짜가 아니다
  assert.deepEqual(when('내일모레 가상'), W(null, null, null, '내일모레 가상'));
  assert.deepEqual(when('오늘의 할 일'), W(null, null, null, '오늘의 할 일'));
});

test('parseWhen: 요일은 다가오는 그 요일(오늘과 같은 요일은 다음 주)', () => {
  const want = { 금: '2026-12-25', 토: '2026-12-26', 일: '2026-12-27', 월: '2026-12-28', 화: '2026-12-29', 수: '2026-12-30', 목: '2026-12-31' };
  for (const [d, date] of Object.entries(want)) {
    assert.equal(when(`${d} 가상`).date, date, d);
    assert.equal(when(`${d}요일 가상`).date, date, `${d}요일`);
    assert.equal(when(`${d}욜`).date, date, `${d}욜`);
    assert.equal(when(`${d}요일까지 가상`).rest, '가상');
  }
  assert.deepEqual(when('월간 보고'), W(null, null, null, '월간 보고'));
  assert.deepEqual(when('금요일회의'), W(null, null, null, '금요일회의'));
  assert.deepEqual(when('일정 확인'), W(null, null, null, '일정 확인'));
});

test('parseWhen: 12/28 · 12.28 · 12월 28일 · 해를 쓴 날짜', () => {
  for (const t of ['12/28 가상', '12.28 가상', '12.28. 가상', '12월 28일 가상', '12월28일 가상', '2026-12-28 가상', '2026/12/28 가상',
    '2026.12.28. 가상', '2026년 12월 28일 가상', '12/28까지 가상', '12월 28일에 가상']) {
    assert.deepEqual(when(t), W('2026-12-28', null, null, '가상'), t);
  }
  assert.equal(when('1/5').date, '2027-01-05');
  assert.equal(when('01/05').date, '2027-01-05');
  assert.equal(when('2025-12-28 가상').past, true);
  assert.equal(when('2028.2.29').date, '2028-02-29');
});

test('parseWhen: 해 넘김 — 12월에 1/5는 다음 해, 며칠 전 날짜는 올해로 두고 past', () => {
  assert.deepEqual(when('1/5 가상'), W('2027-01-05', null, null, '가상'));
  assert.deepEqual(when('1월 5일 가상'), W('2027-01-05', null, null, '가상'));
  assert.deepEqual(when('12/20 가상'), W('2026-12-20', null, null, '가상', true));
  assert.deepEqual(when('12/24 가상'), W('2026-12-24', null, null, '가상'));
  assert.deepEqual(when('12/31'), W('2026-12-31', null, null, ''));
  // 경계: 180일 전(6/27)까지는 올해, 그보다 앞(6/26)은 다음 해
  assert.equal(when('6/27').date, '2026-06-27');
  assert.equal(when('6/26').date, '2027-06-26');
  // 기능 점검 12/28: 1월 초에 쓴 12/28·12/30은 며칠 전(지난해)의 그날 — 1년 뒤로 잡지 않고 past로 알린다
  const JAN = new Date('2027-01-03T10:00:00+09:00');
  assert.deepEqual(parseWhen('12/28 가상', JAN), W('2026-12-28', null, null, '가상', true));
  assert.deepEqual(parseWhen('12월 30일 가상', JAN), W('2026-12-30', null, null, '가상', true));
  assert.equal(parseTask('12/30 가상', JAN).date, '2026-12-30');
  assert.equal(parseEvent('12/30 14:00 가상', JAN).date, '2026-12-30');
  // 경계: 지난해 그날이 60일 안(11/4)이면 지난해, 61일 전(11/3)은 올해의 앞날
  assert.equal(parseWhen('11/4', JAN).date, '2026-11-04');
  assert.equal(parseWhen('11/3', JAN).date, '2027-11-03');
  // 앞날은 그대로: 1월의 1/5·3/1
  assert.deepEqual(parseWhen('1/5 가상', JAN), W('2027-01-05', null, null, '가상'));
  assert.equal(parseWhen('3/1', JAN).date, '2027-03-01');
  // 1월에 쓴 1/2(어제)는 올해, past
  assert.deepEqual(parseWhen('1/2 가상', new Date('2027-01-03T10:00:00+09:00')), W('2027-01-02', null, null, '가상', true));
});

test('parseWhen: prefer past — 지난 기록 보기는 지난 쪽으로', () => {
  assert.equal(when('12/20', { prefer: 'past' }).date, '2026-12-20');
  assert.equal(when('12/24', { prefer: 'past' }).date, '2026-12-24');
  assert.equal(when('12/30', { prefer: 'past' }).date, '2025-12-30');
  assert.equal(when('1/5', { prefer: 'past' }).date, '2026-01-05');
  assert.equal(parseWhen('12/30', new Date('2027-01-03T10:00:00+09:00'), { prefer: 'past' }).date, '2026-12-30');
});

test('parseWhen: 윤년 2/29', () => {
  assert.equal(when('2/29 가상').unknown, true); // 2027년에는 없다
  assert.equal(parseWhen('2/29', new Date('2027-12-01T10:00:00+09:00')).date, '2028-02-29');
  assert.equal(parseWhen('2/29', new Date('2028-02-01T10:00:00+09:00')).date, '2028-02-29');
});

test('parseWhen: 시각', () => {
  const cases = [['14:00 가상', '14:00'], ['9:05 가상', '09:05'], ['00:00 가상', '00:00'], ['23:59 가상', '23:59'], ['2:30 가상', '02:30'],
    ['오후 2시 가상', '14:00'], ['오후2시 가상', '14:00'], ['오전 9시 가상', '09:00'], ['오전 9시 30분 가상', '09:30'], ['오후 2시 반 가상', '14:30'],
    ['2시 반 가상', '14:30'], ['2시반 가상', '14:30'], ['14시 가상', '14:00'], ['14시 30분 가상', '14:30'], ['오후 2:30 가상', '14:30'],
    ['오후 12시 가상', '12:00'], ['오전 12시 가상', '00:00'], ['저녁 7시 가상', '19:00'], ['아침 7시 가상', '07:00'], ['밤 10시 가상', '22:00'],
    ['새벽 2시 가상', '02:00'], ['낮 12시 가상', '12:00'], ['정오 가상', '12:00'], ['오후 14시 가상', '14:00'], ['0시 가상', '00:00'],
    ['3시쯤 가상', '15:00'], ['3시에 가상', '15:00'], ['14:00까지 가상', '14:00'], ['오후 3시부터 가상', '15:00']];
  for (const [t, time] of cases) {
    const r = when(t);
    assert.deepEqual([r.date, r.time, r.endTime, r.rest, r.unknown], [null, time, null, '가상', false], t);
  }
});

test('parseWhen: 오전·오후 없는 N시는 1~6시만 오후로 읽는다', () => {
  const want = { 1: '13:00', 2: '14:00', 6: '18:00', 7: '07:00', 8: '08:00', 11: '11:00', 12: '12:00', 13: '13:00', 23: '23:00' };
  for (const [h, time] of Object.entries(want)) assert.equal(when(`${h}시 가상`).time, time, `${h}시`);
});

test('parseWhen: 시각 범위', () => {
  const cases = [['14:00~16:00 가상', '14:00', '16:00'], ['14:00 ~ 16:00 가상', '14:00', '16:00'], ['14:00-16:00 가상', '14:00', '16:00'],
    ['14:00–16:00 가상', '14:00', '16:00'], ['오후 2시~4시 가상', '14:00', '16:00'], ['오후 2시~오후 4시 반 가상', '14:00', '16:30'],
    ['오전 11시~1시 가상', '11:00', '13:00'], ['오전 9시~11시 가상', '09:00', '11:00'], ['2시~4시 가상', '14:00', '16:00'],
    ['11시~1시 가상', '11:00', '13:00'], ['23:00~01:00 가상', '23:00', '01:00'], ['14:00~16:00까지 가상', '14:00', '16:00']];
  for (const [t, a, b] of cases) {
    const r = when(t);
    assert.deepEqual([r.time, r.endTime, r.rest, r.unknown], [a, b, '가상', false], t);
  }
  // 끝 시각이 없으면 구분 글자는 건드리지 않는다
  assert.deepEqual(when('14:00 - 가상'), W(null, '14:00', null, '- 가상'));
  assert.equal(when('14:00~25:00 가상').unknown, true);
  assert.equal(when('14:00~16:00회의').unknown, true);
});

test('parseWhen: 날짜와 시각을 함께, 순서 무관', () => {
  assert.deepEqual(when('12/28 14:00 가상회의'), W('2026-12-28', '14:00', null, '가상회의'));
  assert.deepEqual(when('내일 15:00 자료 보내기'), W('2026-12-25', '15:00', null, '자료 보내기'));
  assert.deepEqual(when('14:00 내일 가상'), W('2026-12-25', '14:00', null, '가상'));
  assert.deepEqual(when('금요일 오후 2시~4시 가상회의'), W('2026-12-25', '14:00', '16:00', '가상회의'));
  assert.deepEqual(when('12월 28일 오전 10시 반'), W('2026-12-28', '10:30', null, ''));
  assert.deepEqual(when('  내일   14:00   가상  '), W('2026-12-25', '14:00', null, '가상'));
});

test('parseWhen: 글 가운데·끝의 날짜는 읽지 않는다', () => {
  assert.deepEqual(when('자료 내일 보내기'), W(null, null, null, '자료 내일 보내기'));
  assert.deepEqual(when('가상회의 14:00'), W(null, null, null, '가상회의 14:00'));
  assert.deepEqual(when('내일 가상 12/28 보고'), W('2026-12-25', null, null, '가상 12/28 보고'));
  assert.deepEqual(when(''), W(null, null, null, ''));
  assert.deepEqual(when(null), W(null, null, null, ''));
});

test('parseWhen: 날짜·시각이 아닌 말은 그대로 둔다', () => {
  for (const t of ['2시간 회의', '3시간짜리 회의', '14.5km 달림', '12/28일자 신문', '1-2쪽 읽기', '100% 완료', '3명 참석', '2026년 계획',
    '오후에 전화', '아침 먹기', '12:5:3', '시간표', '월급날', '화분 물 주기']) {
    assert.deepEqual(when(t), W(null, null, null, t), t);
  }
});

test('parseWhen: 못 알아듣는 날짜·시각은 unknown(만들지 말고 되묻기)', () => {
  for (const t of ['13/45 가상', '2/30 가상', '0/5 가상', '12/0 가상', '4/31 가상', '13월 1일 가상', '12월 32일 가상', '2026-13-01 가상', '2026.2.30 가상',
    '25:00 가상', '14:60 가상', '24:00 가상', '오전 13시 가상', '밤 12시 가상', '아침 12시 가상', '25시 가상',
    '다음주 가상', '담주 가상', '이번주 가상', '다음 주 월 가상', '지난주 가상', '지난주 월요일 가상', '내일 다음주 월요일 가상', '다음달 가상', '글피 가상', '그저께 가상', '그제 가상',
    '3일 뒤 가상', '2주 후 가상', '30분 뒤 가상', '1시간 후 가상', '3시간 뒤에 보자는 말', '주말 가상', '월말까지 가상', '내년 가상', '28일 가상', '12월 가상', '12월 말 가상',
    '내일 모레 가상', '내일 12/28 가상', '오늘 금요일 가상', '14:00 15:00 가상', '내일 14:00 오후 3시 가상', '내일 다음주 가상']) {
    const r = when(t);
    assert.deepEqual(r, { date: null, time: null, endTime: null, rest: t, past: false, unknown: true }, t);
  }
  // 주와 요일을 함께 쓴 것은 읽는다(2026-12-28 사용자 결정, 한 주는 월요일부터. NOW는 목요일)
  assert.deepEqual(when('다음 주 월요일 가상'), W('2026-12-28', null, null, '가상'));
  assert.deepEqual(when('다음주 일요일까지 가상'), W('2027-01-03', null, null, '가상'));
  assert.deepEqual(when('이번주 금요일 14:00 가상'), W('2026-12-25', '14:00', null, '가상'));
  // 한 글자 요일은 날짜 뒤에서는 보통 낱말로 본다
  assert.deepEqual(when('내일 일 많음'), W('2026-12-25', null, null, '일 많음'));
});

test('parseWhen: past', () => {
  assert.equal(when('오늘 05:00 가상').past, true);
  assert.equal(when('오늘 06:34 가상').past, true);
  assert.equal(when('오늘 06:35 가상').past, false);
  assert.equal(when('오늘 가상').past, false);
  assert.equal(when('05:00 가상').past, true);
  assert.equal(when('07:00 가상').past, false);
  assert.equal(when('어제 23:00 가상').past, true);
  assert.equal(when('내일 05:00 가상').past, false);
});

test('parseWhen: 한국 시간 기준(자정 앞뒤, UTC와 날짜가 다른 때)', () => {
  // UTC 12/23 15:10 = 한국 12/24 00:10
  const a = new Date('2026-12-23T15:10:00Z');
  assert.equal(parseWhen('오늘', a).date, '2026-12-24');
  assert.equal(parseWhen('어제', a).date, '2026-12-23');
  assert.equal(parseWhen('00:05 가상', a).past, true);
  // UTC 12/24 14:59 = 한국 12/24 23:59, UTC 15:00 = 한국 12/25 00:00
  assert.equal(parseWhen('내일', new Date('2026-12-24T14:59:59Z')).date, '2026-12-25');
  assert.equal(parseWhen('내일', new Date('2026-12-24T15:00:00Z')).date, '2026-12-26');
  // 해·달 넘김
  assert.equal(parseWhen('내일', new Date('2026-12-31T12:00:00+09:00')).date, '2027-01-01');
  assert.equal(parseWhen('모레', new Date('2028-02-28T12:00:00+09:00')).date, '2028-03-01');
  assert.equal(parseWhen('어제', new Date('2027-03-01T00:30:00+09:00')).date, '2027-02-28');
  // now는 Date·ms·ISO 글자 모두
  assert.equal(parseWhen('오늘', NOW.getTime()).date, '2026-12-24');
  assert.equal(parseWhen('오늘', '2026-12-24T06:35:00+09:00').date, '2026-12-24');
  assert.throws(() => parseWhen('오늘', '엉뚱한 값'), TypeError);
});

// ───────── parseTask · parseEvent ─────────

test('parseTask: 날짜를 안 쓰면 오늘, 시각은 알림 시각', () => {
  assert.deepEqual(parseTask('내일 자료 보내기', NOW), { title: '자료 보내기', date: '2026-12-25', time: null, dateGiven: true, past: false, unknown: false, empty: false });
  assert.deepEqual(parseTask('자료 보내기', NOW), { title: '자료 보내기', date: '2026-12-24', time: null, dateGiven: false, past: false, unknown: false, empty: false });
  assert.deepEqual(parseTask('내일 15:00 자료 보내기', NOW), { title: '자료 보내기', date: '2026-12-25', time: '15:00', dateGiven: true, past: false, unknown: false, empty: false });
  assert.deepEqual(parseTask('15:00 전화하기', NOW), { title: '전화하기', date: '2026-12-24', time: '15:00', dateGiven: false, past: false, unknown: false, empty: false });
  assert.equal(parseTask('05:00 전화하기', NOW).past, true);
  assert.equal(parseTask('어제 자료', NOW).past, true);
  assert.deepEqual([parseTask('내일', NOW).empty, parseTask('', NOW).empty, parseTask('', NOW).date], [true, true, '2026-12-24']);
  const u = parseTask('다음주 자료 보내기', NOW);
  assert.deepEqual([u.unknown, u.date, u.title], [true, null, '다음주 자료 보내기']);
});

test('parseEvent: 설계의 예와 @장소', () => {
  assert.deepEqual(parseEvent('12/28 14:00 가상회의 @회의실', NOW), {
    title: '가상회의', date: '2026-12-28', time: '14:00', endDate: '2026-12-28', endTime: '15:00', allDay: false,
    location: '회의실', dateGiven: true, past: false, unknown: false, empty: false,
  });
  assert.equal(parseEvent('12/28 14:00 가상회의 @회의실 2층 큰 방', NOW).location, '회의실 2층 큰 방');
  assert.equal(parseEvent('12/28 14:00 가상회의 @ 회의실', NOW).location, '회의실');
  assert.deepEqual([parseEvent('내일 가상회의 @', NOW).location, parseEvent('내일 가상회의 @', NOW).title], ['', '가상회의']);
  // 띄어 쓰지 않은 @는 장소가 아니다(메일 주소)
  const m = parseEvent('내일 10:00 가상@가상주소 회신', NOW);
  assert.deepEqual([m.title, m.location], ['가상@가상주소 회신', '']);
  assert.deepEqual([parseEvent('@회의실', NOW).location, parseEvent('@회의실', NOW).empty], ['회의실', true]);
  // 둘째 줄부터는 보지 않는다
  assert.equal(parseEvent('내일 10:00 가상회의\n@다른곳', NOW).location, '');
});

test('parseEvent: 끝 시각·하루 종일·자정 넘김·날짜 없음', () => {
  const r = parseEvent('내일 14:00~16:30 가상회의', NOW);
  assert.deepEqual([r.time, r.endDate, r.endTime, r.allDay], ['14:00', '2026-12-25', '16:30', false]);
  const late = parseEvent('내일 23:30 야간 점검', NOW);
  assert.deepEqual([late.date, late.endDate, late.endTime], ['2026-12-25', '2026-12-26', '00:30']);
  const over = parseEvent('12/31 23:00~01:00 가상행사', NOW);
  assert.deepEqual([over.date, over.endDate, over.endTime], ['2026-12-31', '2027-01-01', '01:00']);
  const day = parseEvent('내일 가상행사', NOW);
  assert.deepEqual([day.date, day.time, day.endTime, day.endDate, day.allDay], ['2026-12-25', null, null, '2026-12-25', true]);
  const timeOnly = parseEvent('14:00 가상회의', NOW);
  assert.deepEqual([timeOnly.date, timeOnly.dateGiven, timeOnly.endTime], ['2026-12-24', false, '15:00']);
  assert.equal(parseEvent('05:00 가상회의', NOW).past, true);
  const none = parseEvent('가상회의', NOW);
  assert.deepEqual([none.date, none.time, none.allDay, none.title], [null, null, false, '가상회의']);
  const u = parseEvent('다음주 월요일 가상회의 @회의실', NOW);
  assert.deepEqual([u.unknown, u.date, u.title, u.location], [false, '2026-12-28', '가상회의', '회의실']);
  const w = parseEvent('다음주 가상회의 @회의실', NOW);
  assert.deepEqual([w.unknown, w.date, w.location], [true, null, '회의실']);
  assert.equal(parseEvent('12/28 14:00', NOW).empty, true);
});

// ───────── parseHabit ─────────

test('parseHabit: 근력·음주 단계·달리기 km·식사 끼니', () => {
  const g = parseHabit('근력', NOW);
  assert.deepEqual([g.habit, g.date, g.dateGiven, g.error], ['근력', '2026-12-24', false, null]);
  assert.deepEqual(['조금', '적당히', '적당', '많이'].map((l) => parseHabit(`음주 ${l}`, NOW)).map((r) => [r.level, r.levelNo, r.error]),
    [['조금', 1, null], ['적당히', 2, null], ['적당히', 2, null], ['많이', 3, null]]);
  for (const t of ['음주', '음주 엄청', '음주 2', '음주 조금만']) assert.equal(parseHabit(t, NOW).error, 'level', t);
  for (const [t, km] of [['달리기 5.2', 5.2], ['달리기 5', 5], ['달리기 5.2km', 5.2], ['달리기 5.2 km', 5.2], ['달리기 10킬로', 10], ['달리기 5,2', 5.2], ['달리기 0.5', 0.5], ['달리기 42.195', NaN], ['달리기 200', 200]]) {
    const r = parseHabit(t, NOW);
    if (Number.isNaN(km)) assert.equal(r.error, 'km', t);
    else assert.deepEqual([r.km, r.error], [km, null], t);
  }
  for (const t of ['달리기', '달리기 0', '달리기 201', '달리기 많이', '달리기 -3', '달리기 5.2.1', '달리기 5분']) assert.equal(parseHabit(t, NOW).error, 'km', t);
  for (const m of ['아침', '점심', '저녁', '간식']) assert.deepEqual([parseHabit(`식사 ${m}`, NOW).meal, parseHabit(`식사 ${m}`, NOW).error], [m, null]);
  const meal = parseHabit('식사 점심\n열량 600\n단백질 30', NOW);
  assert.deepEqual([meal.meal, meal.body, meal.note], ['점심', '열량 600\n단백질 30', '']);
  for (const t of ['식사', '식사 야식', '식사 600']) assert.equal(parseHabit(t, NOW).error, 'meal', t);
  assert.equal(parseHabit('근력 하체 위주', NOW).note, '하체 위주');
});

test('parseHabit: 앞 날짜·뒤 날짜·앞날', () => {
  const y = parseHabit('어제 근력', NOW);
  assert.deepEqual([y.habit, y.date, y.dateGiven, y.past, y.future], ['근력', '2026-12-23', true, true, false]);
  assert.deepEqual([parseHabit('12/22 달리기 5.2', NOW).date, parseHabit('12/22 달리기 5.2', NOW).km], ['2026-12-22', 5.2]);
  assert.equal(parseHabit('어제 음주 많이', NOW).levelNo, 3);
  assert.deepEqual([parseHabit('근력 어제', NOW).date, parseHabit('달리기 어제 3', NOW).km, parseHabit('달리기 어제 3', NOW).date], ['2026-12-23', 3, '2026-12-23']);
  // 달리기 뒤의 수는 날짜로 읽지 않는다
  assert.deepEqual([parseHabit('달리기 12.2', NOW).km, parseHabit('달리기 12.2', NOW).date], [12.2, '2026-12-24']);
  assert.equal(parseHabit('내일 근력', NOW).future, true);
  assert.equal(parseHabit('오늘 근력', NOW).future, false);
});

test('parseHabit: cmd를 받아도 같고, 습관이 아니면 not_habit', () => {
  assert.deepEqual(parseHabit(pm('어제 달리기 5.2'), NOW), parseHabit('어제 달리기 5.2', NOW));
  for (const t of ['노트 가상', '습관', '걷기 8000', '그냥 글', '']) assert.equal(parseHabit(t, NOW).error, 'not_habit', t);
  assert.equal(parseHabit(null, NOW).error, 'not_habit');
  assert.equal(parseHabit({ name: '근력', title: '', body: '', prefix: '다음주' }, NOW).error, 'date');
});

// ───────── matchName ─────────

const ORGS = ['가상지부', '가상 노동조합 나라지부', '나라지부', '다른노조', 'Alpha Team', '가상회의 준비 모임'];

test('matchName: 정확히 같으면 exact', () => {
  const r = matchName('가상지부', ORGS);
  assert.deepEqual([r.kind, r.how, r.exact, r.many, r.none], ['exact', 'same', '가상지부', [], false]);
  assert.equal(matchName('  가상지부 ', ORGS).exact, '가상지부');
});

test('matchName: 띄어쓰기·대소문자 차이 흡수', () => {
  for (const [i, want] of [['가상 지부', '가상지부'], ['가 상 지 부', '가상지부'], ['alphateam', 'Alpha Team'], ['ALPHA  TEAM', 'Alpha Team'],
    ['가상노동조합나라지부', '가상 노동조합 나라지부'], ['가상회의준비모임', '가상회의 준비 모임'], ['Ａlpha Team', 'Alpha Team']]) {
    const r = matchName(i, ORGS);
    assert.deepEqual([r.kind, r.how, r.exact], ['exact', 'spacing', want], i);
  }
});

test('matchName: 노조·노동조합·지부 꼬리 차이 흡수', () => {
  const list = ['가상노조', '나라지부', '다른 노동조합'];
  for (const [i, want] of [['가상', '가상노조'], ['가상노동조합', '가상노조'], ['가상 노동조합', '가상노조'], ['가상지부', '가상노조'],
    ['나라', '나라지부'], ['나라노조', '나라지부'], ['다른노조', '다른 노동조합'], ['다른', '다른 노동조합'], ['다른노조지부', '다른 노동조합']]) {
    const r = matchName(i, list);
    assert.deepEqual([r.kind, r.how, r.exact], ['exact', 'tail', want], i);
  }
  // 글자가 같은 후보가 있으면 꼬리만 다른 후보보다 먼저다
  assert.deepEqual(matchName('가상지부', ['가상노조', '가상지부']).exact, '가상지부');
  // 꼬리만 있는 이름은 지워서 빈 글자로 만들지 않는다
  assert.equal(matchName('노조', ['노조', '지부']).exact, '노조');
  assert.equal(matchName('지부', ['가상지부']).kind, 'many');
});

test('matchName: 여럿이면 고르지 않는다', () => {
  const r = matchName('가상', ['가상노조', '가상지부', '나라지부']);
  assert.deepEqual([r.kind, r.how, r.exact, r.many], ['many', 'tail', null, ['가상노조', '가상지부']]);
  const same = matchName('가상지부', [{ id: 1, name: '가상지부' }, { id: 2, name: '가상지부' }]);
  assert.deepEqual([same.kind, same.many.map((x) => x.id)], ['many', [1, 2]]);
  const sp = matchName('가상지부', ['가상 지부', '가상지 부']);
  assert.deepEqual([sp.kind, sp.how, sp.many.length], ['many', 'spacing', 2]);
});

test('matchName: 일부만 맞으면 하나여도 exact가 아니다', () => {
  const one = matchName('회의', ORGS);
  assert.deepEqual([one.kind, one.how, one.exact, one.many], ['many', 'partial', null, ['가상회의 준비 모임']]);
  const two = matchName('나라', ['가상나라모임', '나라사랑모임', '다른모임']);
  assert.deepEqual([two.kind, two.many], ['many', ['나라사랑모임', '가상나라모임']]); // 앞이 맞는 것 먼저
  assert.equal(matchName('가상지부 간담회', ['가상지부']).kind, 'many'); // 입력이 더 길어도 짐작하지 않는다
});

test('matchName: 없으면 none, 가까운 이름만 보인다', () => {
  const r = matchName('없는곳', ORGS);
  assert.deepEqual([r.kind, r.exact, r.many, r.none, r.near], ['none', null, [], true, []]);
  const near = matchName('가나다라모임', ['가나다마모임', '전혀다른곳']);
  assert.deepEqual([near.kind, near.near], ['none', ['가나다마모임']]);
  assert.ok(matchName('가나다라모임', Array.from({ length: 10 }, (_, i) => `가나다마모임${i}`)).near.length <= 6);
  for (const i of ['', '   ', null, undefined, '···']) assert.equal(matchName(i, ORGS).kind, 'none', String(i));
  assert.equal(matchName('가상지부', []).kind, 'none');
  assert.equal(matchName('가상지부', null).kind, 'none');
  assert.equal(matchName('가상지부', [null, {}, { name: '' }, 3]).kind, 'none');
});

test('matchName: 후보가 객체면 그 객체를 그대로 돌려준다', () => {
  const list = [{ id: 'a', name: '가상지부' }, { id: 'b', name: '나라지부' }];
  assert.equal(matchName('가상 지부', list).exact, list[0]);
  assert.equal(matchName('나라', list).exact, list[1]);
});

// ───────── splitText ─────────

test('splitText: 4096자 경계', () => {
  assert.deepEqual(splitText(''), []);
  assert.deepEqual(splitText('   \n '), []);
  assert.deepEqual(splitText(null), []);
  assert.deepEqual(splitText('가상'), ['가상']);
  assert.deepEqual(splitText('가'.repeat(4096)).map((x) => x.length), [4096]);
  assert.deepEqual(splitText('가'.repeat(4097)).map((x) => x.length), [4096, 1]);
  assert.deepEqual(splitText('가'.repeat(8192)).map((x) => x.length), [4096, 4096]);
  assert.deepEqual(splitText('가'.repeat(8193)).map((x) => x.length), [4096, 4096, 1]);
});

test('splitText: 빈 줄 → 줄 끝 → 띄어쓰기 순으로 끊고, 글을 잃지 않는다', () => {
  const para = `${'가나다 '.repeat(500).trim()}`; // 1999자
  const text = [para, para, para, para].join('\n\n');
  const parts = splitText(text);
  assert.ok(parts.every((p) => p.length <= 4096 && p.trim() && !/^\s|\s$/.test(p)));
  assert.deepEqual(parts, [`${para}\n\n${para}`, `${para}\n\n${para}`]);
  const lines = Array.from({ length: 900 }, (_, i) => `줄 ${i} 가상 내용`).join('\n');
  const lp = splitText(lines);
  assert.ok(lp.length > 1 && lp.every((p) => p.length <= 4096));
  assert.equal(lp.join('\n'), lines); // 줄 끝에서만 끊겼다
  const words = '가상낱말 '.repeat(2000).trim();
  const wp = splitText(words);
  assert.ok(wp.every((p) => p.length <= 4096 && p.endsWith('가상낱말') && p.startsWith('가상낱말')));
  assert.equal(wp.join(' '), words);
});

test('splitText: 이모지를 둘로 가르지 않고, 길이 한도를 바꿀 수 있다', () => {
  const emoji = '😀'.repeat(3000); // 6000 단위
  const parts = splitText(emoji);
  assert.equal(parts.join(''), emoji);
  for (const p of parts) {
    assert.ok(p.length <= 4096);
    assert.ok(!/^[\udc00-\udfff]/.test(p) && !/[\ud800-\udbff]$/.test(p));
  }
  const odd = `가${'😀'.repeat(3000)}`;
  assert.equal(splitText(odd).join(''), odd);
  assert.deepEqual(splitText('가나다라마바사', 3), ['가나다', '라마바', '사']);
  assert.deepEqual(splitText('가나 다라 마바', 5), ['가나 다라', '마바']);
  assert.deepEqual(splitText('가나 다라 마바', 4), ['가나', '다라', '마바']);
  assert.ok(splitText('가'.repeat(10000), 1000).every((p) => p.length === 1000));
});

// ───────── 순수 모듈 ─────────

test('순수 모듈: import·fetch·Deno·console·시계 직접 읽기(now 기본값 말고)가 없다', () => {
  const src = readFileSync(fileURLToPath(new URL('../supabase/functions/_shared/tg-bot/commands.mjs', import.meta.url)), 'utf8');
  assert.ok(!/^\s*import\s/m.test(src));
  for (const bad of ['fetch(', 'Deno.', 'console.', 'process.', 'local' + 'Storage', 'new Date()']) assert.ok(!src.includes(bad), bad);
  assert.ok(src.split('\n').filter((l) => l.includes('Date.now()')).every((l) => l.includes('?? Date.now()')));
});

test('약속·저장: 글로 닿는 명령이고, 흔한 낱말이라 헷갈리는 모양은 명령으로 보지 않는다', () => {
  const p = (text, opts) => parseMessage(text, { now: new Date('2026-12-24T01:00:00Z'), ...opts });
  // 약속: 줄 전체가 그 글자일 때만(뒤에 글이 붙으면 명령 없는 글).
  assert.equal(p('약속').name, '약속');
  assert.equal(p('/약속').name, '약속');
  assert.equal(p('/promises').name, '약속');
  for (const text of ['약속 잡기', '약속 내일 3시 가상회의', '약속했음', '약속은 지켰다']) assert.equal(p(text).name, null, text);
  // 저장: 뒤의 글(주소)과 다음 줄(메모)을 그대로 넘긴다.
  const save = p('저장 https://news.example/a1\n나중에 읽기');
  assert.deepEqual([save.name, save.title, save.body], ['저장', 'https://news.example/a1', '나중에 읽기']);
  assert.equal(p('/save https://news.example/a1').name, '저장');
  for (const text of ['저장소 정리', '저장했어요', '저장됨']) assert.equal(p(text).name, null, text);
  // 전달된 글 속 낱말은 실행되지 않는다.
  assert.equal(p('저장 https://news.example/a1', { forwarded: true }).name, null);
  assert.equal(p('약속', { forwarded: true }).name, null);
  // 도움말과 '/' 목록에도 나온다.
  assert.match(helpText(), /^저장 — /m);
  assert.match(helpText(), /^약속 — /m);
  const en = botCommandList().map((c) => c.command);
  assert.ok(en.includes('save') && en.includes('promises'));
});
