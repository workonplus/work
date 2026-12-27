// DAY-타임라인(요청 #4520, docs/design/approved/day-timeline.md): '그날 줄' 목록 모델(app/day-timeline-model.mjs). 가짜 기록만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {GROUPS, timelineLines, groupCounts, summaryText, visibleLines} from '../app/day-timeline-model.mjs';

const server = [
  {at: null, kind: 'diary', sub: null, ref: '2026-12-16', title: '오전 가상 자료 정리', more: '오전 가상 자료 정리 둘째 줄', s2: false},
  {at: null, kind: 'photo', sub: null, ref: '2026-12-16', title: '사진 5장', more: null, s2: false},
  {at: null, kind: 'ledger', sub: 'decision', ref: 'l1', title: '가상 결정', more: '결정 요지', s2: false},
  {at: null, kind: 'ledger', sub: 'event', ref: 'l2', title: '교섭 전략 사건', more: null, s2: true},
  {at: null, kind: 'business', sub: '가상 사업', ref: 'b1', title: '가상 사업 기록', more: null, s2: false},
  {at: '2026-12-16T01:12:00+00:00', kind: 'call', sub: 'work', ref: 'c1', title: '가상지부 통화', more: '통화 요약', s2: false},
  {at: '2026-12-16T01:30:00+00:00', kind: 'report', sub: 'meeting', ref: 'm1', title: '가상 회의', more: null, s2: false},
  {at: '2026-12-16T01:40:00+00:00', kind: 'telegram', sub: 'room', ref: 'room.a', title: '가상 공동방 — 장소 바뀜', more: '장소 바뀜 / 두 번째', s2: false},
  {at: '2026-12-16T02:40:00+00:00', kind: 'telegram', sub: 'mark', ref: 'f2', title: '가상 공동방 — 고정 소식', more: null, s2: false},
  {at: '2026-12-16T05:00:00+00:00', kind: 'org', sub: '가상지부', ref: 'o1', title: '가상지부 현장 방문', more: '본문', s2: false},
  {at: '2026-12-16T03:00:00+00:00', kind: 'note', sub: null, ref: 'n1', title: '가상 노트', more: '노트 글', s2: false},
  {at: '2026-12-16T04:00:00+00:00', kind: 'update', sub: null, ref: 'u1', title: '가상 업데이트', more: null, s2: false},
  {at: null, kind: 'unknown', ref: 'x', title: '모르는 종류'},
];
const events = [
  {id: 'e1', calendarId: 'primary', title: '주간 회의', start: '2026-12-16T00:30:00Z', end: '2026-12-16T01:30:00Z', allDay: false},
  {id: 'e2', calendarId: 'cal2', title: '가상 종일 일정', start: '2026-12-16', end: '2026-12-17', allDay: true},
  {id: 'e3', title: '취소된 일정', start: '2026-12-16T02:00:00Z', status: 'cancelled'},
];
const tasks = [{id: 't1', title: '점검표 출력', completed: '2026-12-16T02:00:00Z'}];

test('합친 줄: 시각 없는 줄 먼저(묶음 차례), 그다음 서울 시각순 · 꼬리표 · 여는 곳', () => {
  const lines = timelineLines({server, events, tasks});
  assert.deepEqual(lines.map(l => `${l.time}|${l.label}|${l.title}`), [
    '|하루|오전 가상 자료 정리', '|사진|사진 5장', '|일정|가상 종일 일정', '|결정|가상 결정', '|사건|교섭 전략 사건', '|사업|가상 사업 기록',
    '09:30|일정|주간 회의', '10:12|통화|가상지부 통화', '10:30|회의|가상 회의', '10:40|메시지|가상 공동방 — 장소 바뀜', '11:00|할 일|✓ 점검표 출력',
    '11:40|중요|가상 공동방 — 고정 소식', '12:00|노트|가상 노트', '13:00|잊지 말기|가상 업데이트', '14:00|조직|가상지부 현장 방문',
  ]);
  const s2 = lines.find(l => l.title === '교섭 전략 사건');
  assert.equal(s2.s2, true); assert.equal(s2.more, '');
  assert.deepEqual(lines.find(l => l.title === '가상 종일 일정').open, {kind: 'event', sub: 'cal2', ref: 'e2'});
  assert.deepEqual(lines.find(l => l.label === '통화').open, {kind: 'call', sub: 'work', ref: 'c1'});
  assert.ok(!lines.some(l => l.title.includes('취소된') || l.title.includes('모르는')));
});

test('칩 숫자·날짜 옆 한 줄·끈 묶음 빼기', () => {
  const lines = timelineLines({server, events, tasks});
  assert.deepEqual(groupCounts(lines).map(c => `${c.name} ${c.n}`), ['하루 1', '사진 1', '일정 2', '할 일 1', '원장 2', '기록 3', '통화 1', '메시지 2', '노트 2']);
  assert.equal(summaryText(lines), '하루 · 사진 · 일정 2 · 할 일 1 · 원장 2 · 기록 3 · 통화 1 · 메시지 2 · 노트 2');
  assert.equal(summaryText([]), '');
  const shown = visibleLines(lines, new Set(['telegram', 'record']));
  assert.ok(shown.every(l => l.group !== 'telegram' && l.group !== 'record'));
  assert.equal(shown.length, lines.length - 5);
  assert.equal(visibleLines(lines, ['photo']).length, lines.length - 1);
  assert.equal(GROUPS.length, 11);
});

test("마음(MIND-한장): 준 것만 종류 '마음'으로, 시각 있는 잠깐 멈춤은 시각순에 끼고, 주지 않으면 없다", () => {
  const mind = [{kind: 'mood', ref: '2026-10-05', at: null, label: '오늘 마음', title: '차분함 — 가짜 한 줄'}, {kind: 'control', ref: 'c1', at: null, label: '내가 한 것', title: '가짜 하나'},
    {kind: 'pause', ref: 'p1', at: '2026-10-05T01:05:00Z', label: '잠깐 멈춤', title: '회의 · 고쳐 씀'}];
  const lines = timelineLines({server, events, tasks, mind}).filter(l => l.group === 'mind');
  assert.deepEqual(lines.map(l => [l.time, l.label, l.title, l.more, l.open]), [
    ['', '마음', '내가 한 것 · 가짜 하나', '', {kind: 'mind', sub: 'control', ref: 'c1'}], ['', '마음', '차분함 — 가짜 한 줄', '', {kind: 'mind', sub: 'mood', ref: '2026-10-05'}],
    ['10:05', '마음', '잠깐 멈춤 · 회의 · 고쳐 씀', '', {kind: 'mind', sub: 'pause', ref: 'p1'}]]);
  assert.ok(timelineLines({server, events, tasks}).every(l => l.group !== 'mind'));
});

test('빈 날·잘못된 값은 빈 목록', () => {
  assert.deepEqual(timelineLines(), []);
  assert.deepEqual(timelineLines({server: null, events: 'x', tasks: [null]}), []);
});

test("생활(2026-12-27): 준 줄은 종류 '생활'로 한 번만 — 같은 노트는 노트 줄로 또 나오지 않고, 주지 않으면 없다", () => {
  const note = timelineLines({server, events, tasks}).find(l => l.group === 'note').open;
  const life = [{kind:'note', ref:note.ref, at:null, label:'옷장', title:'가짜 셔츠'}];
  const lines = timelineLines({server, events, tasks, life});
  assert.equal(lines.filter(l => l.group === 'life').length, 1);
  assert.equal(lines.filter(l => l.open.ref === note.ref).length, 1);
  assert.equal(timelineLines({server, events, tasks}).some(l => l.group === 'life'), false);
});
