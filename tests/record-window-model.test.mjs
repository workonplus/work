// ORG-기록하나로 O-4: 조직보고 창 순수 규칙(app/record-window-model.mjs, 설계 docs/design/record-one.md 2-5~2-9). 이름은 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../app/record-window-model.mjs';

const W = '2026-11-16'; // 보고하는 주(월)
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002';
const orgs = [{id: A, name: 'A 지부', aliases: ['에이']}, {id: B, name: 'B 지회', aliases: []}];
let seq = 0;
const R = (day, text, x = {}) => m.recordItem({id: `r${++seq}`, organization_id: A, raw_text: text, occurred_at: `${day}T12:00:00+09:00`, created_at: '2026-11-01T00:00:00Z', ...x});
const E = (id, start, title, x = {}) => ({id, title, start, end: null, allDay: /^\d{4}-\d{2}-\d{2}$/.test(start), calendarId: 'primary', organizationIds: [], ...x});

test('주 경계와 창: 지난 3주 ~ 앞 2주, 전환 주 앞은 옛 주', () => {
  assert.deepEqual(m.orgWindow(W), {from: '2026-10-26', to: '2026-12-07'});
  assert.equal(m.orgWindow('nope'), null);
  assert.deepEqual(m.eventRanges(W), [{from: '2026-10-26', to: W}, {from: W, to: '2026-12-07'}]);
  const r = m.readRange(W);
  assert.equal(r.to, '2026-12-07');
  assert.ok(r.from < '2026-10-19');
  assert.equal(m.isOldWeek('2026-11-02'), true);
  assert.equal(m.isOldWeek(m.RECORD_ONE_FROM), false);
  // 서울 날짜: 밤 11시 30분(서울)은 그날.
  assert.equal(m.recordItem({id: 'x', organization_id: A, raw_text: '가', occurred_at: '2026-11-15T14:30:00Z'}).day, '2026-11-15');
  // 창 끝 날(제외)·시작 날(포함)
  assert.equal(m.overlaps({day: '2026-12-07'}, m.orgWindow(W)), false);
  assert.equal(m.overlaps({day: '2026-10-26'}, m.orgWindow(W)), true);
  assert.equal(m.overlaps({day: '2026-10-25'}, m.orgWindow(W)), false);
});

test('기간 기록은 걸친 주마다 나온다', () => {
  const span = R('2026-11-02', '찬반투표', {end_day: '2026-12-05'});
  for (const week of ['2026-11-02', '2026-11-09', '2026-11-16', '2026-12-14', '2026-12-21']) {
    assert.equal(m.orgCell({org: A, week, records: [span]}).shown.length, 1, week);
  }
  // 12.5 + 21일 뒤 주(12.28)에는 창 밖
  assert.equal(m.orgCell({org: A, week: '2026-12-28', records: [span]}).shown.length, 0);
  assert.equal(m.lineText(m.orgCell({org: A, week: W, records: [span]}).shown[0]), '- 11.2.~12.5. 찬반투표');
  // 이번 주에 걸친 기간 기록은 늘 보임(지난 줄이 많아도 접히지 않음)
  const many = Array.from({length: 9}, (_, i) => R(`2026-11-1${i % 6}`, `지난 줄 ${i}`, {occurred_at: `2026-11-${String(10 + (i % 5)).padStart(2, '0')}T12:00:00+09:00`}));
  const cell = m.orgCell({org: A, week: W, records: [...many, span]});
  assert.ok(cell.shown.some(l => l.text === '찬반투표'));
});

test('7줄 상한: 늘 보임 먼저, 지난 줄은 최근 것부터, 넘친 것은 접기(일정 줄 포함)', () => {
  const recs = [R('2026-11-16', '이번 주 1'), R('2026-11-25', '앞 주 1'), R('2026-12-03', '앞 주 2'),
    R('2026-11-13', '지난 1'), R('2026-11-10', '지난 2'), R('2026-11-04', '지난 3'), R('2026-10-30', '지난 4'), R('2026-10-27', '지난 5')];
  const evs = m.eventItems([E('ev1', '2026-11-27', 'A 지부 대의원대회')], orgs);
  const cell = m.orgCell({org: A, week: W, records: recs, events: evs});
  assert.equal(cell.shown.length, 7);
  assert.deepEqual(cell.shown.map(l => l.text), ['지난 3', '지난 2', '지난 1', '이번 주 1', '앞 주 1', 'A 지부 대의원대회', '앞 주 2']);
  assert.deepEqual(cell.folded.map(l => l.text), ['지난 5', '지난 4']); // ORG-줄순서: 접힌 줄도 기본(오래된 것 위)을 따른다. 어떤 줄이 접히는지(최근 것이 보임)는 그대로
  // 늘 보임만으로 7을 넘으면 다 보인다
  const ahead = Array.from({length: 9}, (_, i) => R(`2026-11-${17 + i}`, `앞 ${i}`));
  assert.equal(m.orgCell({org: A, week: W, records: ahead}).shown.length, 9);
  // 접힌 줄 [넣기](in)는 상한과 상관없이 보인다
  const folded = cell.folded[0];
  const marks = [{week_start: W, section: 'org', ref_kind: 'org_update', ref_key: folded.key, choice: 'in'}];
  const c2 = m.orgCell({org: A, week: W, records: recs, events: evs, marks});
  assert.ok(c2.shown.some(l => l.key === folded.key));
  assert.ok(c2.shown.length >= 7);
});

test('표시 이어짐: 뺀 줄은 다음 주에도 빠지고, 다음 주에 되돌리면 이번 주는 그대로', () => {
  const r = R('2026-11-17', '사소한 줄');
  let marks = [];
  const apply = (week, change) => {
    const p = m.nextMark(marks, {section: 'org', kind: r.kind, key: r.key, week}, change);
    if (p.op === 'insert') marks = [...marks, {id: `m${marks.length}`, ...p.row}];
    if (p.op === 'update') marks = marks.map(x => (x.id === p.id ? {...x, ...p.row} : x));
    if (p.op === 'delete') marks = marks.filter(x => x.id !== p.id);
    return p;
  };
  assert.equal(apply(W, {choice: 'out'}).op, 'insert');
  const next = m.shiftWeek(W, 1);
  assert.equal(m.orgCell({org: A, week: W, records: [r], marks}).out.length, 1);
  assert.equal(m.orgCell({org: A, week: next, records: [r], marks}).out.length, 1);
  assert.equal(apply(next, {choice: null}).op, 'insert');
  assert.equal(m.orgCell({org: A, week: next, records: [r], marks}).shown.length, 1);
  assert.equal(m.orgCell({org: A, week: W, records: [r], marks}).out.length, 1);
  // 다음 주에 다시 빼면 그 주 행이 앞 행과 같아져 지운다
  assert.equal(apply(next, {choice: 'out'}).op, 'delete');
  assert.equal(marks.length, 1);
  // 같은 값은 아무것도 안 함, 보고용 글은 행에 함께 복사
  assert.equal(apply(next, {choice: 'out'}).op, 'none');
  const p = m.nextMark(marks, {section: 'org', kind: r.kind, key: r.key, week: next}, {report_body: '보고용 글'});
  assert.deepEqual(p.row, {week_start: next, section: 'org', ref_kind: 'org_update', ref_key: r.key, report_body: '보고용 글', choice: 'out', detail: null});
  // 처음 행을 원래대로 되돌리면 지운다
  assert.equal(apply(W, {choice: null}).op, 'delete');
  assert.equal(marks.length, 0);
});

test('보고용 글: 그 주부터 보이고 ✓ 표시, 원래 글은 그대로', () => {
  const r = R('2026-11-17', '원래 글');
  const marks = [{week_start: W, section: 'org', ref_kind: 'org_update', ref_key: r.key, report_body: '보고 글'}];
  const l = m.orgCell({org: A, week: W, records: [r], marks}).shown[0];
  assert.equal(l.text, '보고 글'); assert.equal(l.orig, '원래 글'); assert.equal(l.edited, true);
  assert.equal(m.orgCell({org: A, week: m.shiftWeek(W, -1), records: [r], marks}).shown[0].text, '원래 글');
  assert.equal(m.checkReportBody('  ').ok, false);
  assert.equal(m.checkReportBody('가'.repeat(1001)).ok, false);
  assert.deepEqual(m.checkReportBody(' 보고 '), {ok: true, value: '보고'});
});

test('뺀 줄 n은 그 주 창 안의 것만 센다(일기 6주 뒤, 기간 기록 끝날 + 21일 뒤 빠짐)', () => {
  const one = R('2026-11-17', '일기'), span = R('2026-11-02', '기간 기록', {end_day: '2026-12-05'});
  const marks = [one, span].map(x => ({week_start: W, section: 'org', ref_kind: 'org_update', ref_key: x.key, choice: 'out'}));
  const count = week => m.orgCell({org: A, week, records: [one, span], marks}).out.length;
  assert.equal(count(W), 2);
  assert.equal(count('2026-12-07'), 2); // 11.17은 12.7 주 창(11.16~)에 아직 있음
  assert.equal(count('2026-12-14'), 1); // 11.17 < 11.23 → 일기 빠짐
  assert.equal(count('2026-12-21'), 1); // 12.5 >= 11.30 → 기간 기록 아직
  assert.equal(count('2026-12-28'), 0); // 12.5 < 12.7 → 빠짐
});

test('3. 2) 투쟁 사업장: 3~7줄, 모자라면 창 이전 기록으로 채우고 건너뛴 뺀 줄만 센다, 일정 줄 없음', () => {
  const old = [R('2026-10-01', '옛 1'), R('2026-09-20', '옛 2'), R('2026-09-10', '옛 3'), R('2026-09-01', '옛 4')];
  const now = [R('2026-11-17', '이번 주')];
  const marks = [{week_start: W, section: 'site', ref_kind: 'org_update', ref_key: old[0].key, choice: 'out'}];
  const evs = m.eventItems([E('ev9', '2026-11-18', 'A 지부 집회')], orgs);
  const cell = m.siteCell({org: A, week: W, records: [...old, ...now], events: evs, marks});
  assert.deepEqual(cell.shown.map(l => l.text), ['옛 3', '옛 2', '이번 주']);
  assert.equal(cell.out.length, 1);
  assert.ok(!cell.shown.some(l => l.kind === 'event'));
  // 4. 1) 표시와 따로(org에서 뺀 줄은 site에서는 그대로)
  const orgMarks = [{week_start: W, section: 'org', ref_kind: 'org_update', ref_key: now[0].key, choice: 'out'}];
  assert.equal(m.siteCell({org: A, week: W, records: now, marks: orgMarks}).shown.length, 1);
  // 7줄 상한
  const lots = Array.from({length: 10}, (_, i) => R(`2026-11-${String(17 + i).padStart(2, '0')}`, `줄 ${i}`));
  assert.ok(m.siteCell({org: A, week: W, records: lots}).shown.length >= 7);
  assert.equal(m.siteCell({org: A, week: W, records: lots.slice(0, 2).map(x => ({...x, day: '2026-11-10'}))}).shown.length, 2);
});

test('일정 연결 ①②③: 연결 있으면 제목 판정 안 함, 두 조직 맞는 제목은 어디에도 안 넣음, 참고 캘린더는 주요 낱말만', () => {
  const linked = m.eventItems([E('e1', '2026-11-18', 'B 지회 간담회', {organizationIds: [A.toUpperCase(), 'cccccccc-0000-4000-8000-000000000003']})], orgs);
  assert.deepEqual(linked.map(x => x.org), [A]);
  const both = m.eventItems([E('e2', '2026-11-18', 'A 지부·B 지회 공동 회의')], orgs);
  assert.equal(both.length, 0);
  const multi = m.eventItems([E('e3', '2026-11-18', '공동 일정', {organizationIds: [A, B]})], orgs);
  assert.deepEqual(multi.map(x => x.org).sort(), [A, B].sort());
  const alias = m.eventItems([E('e4', '2026-11-18', '에이 교섭')], orgs);
  assert.deepEqual(alias.map(x => x.org), [A]);
  const ref = {calendar: 'ref@cal', org: B};
  const refs = m.eventItems([E('e5', '2026-11-19', '총력 결의대회', {calendarId: 'ref@cal'}), E('e6', '2026-11-19', '사무실 청소', {calendarId: 'ref@cal'}), E('e7', '2026-11-19', '중집 회의 집회 논의', {calendarId: 'ref@cal'})], orgs, ref);
  assert.deepEqual(refs.map(x => x.key), ['e5']);
  assert.equal(refs[0].org, B);
});

test('일정 줄: 취소 뺌, 같은 id 두 캘린더 한 줄, 여러 날 종일 걸침, 기록과 같은 일은 감춤', () => {
  const evs = m.eventItems([
    E('x1', '2026-11-18', 'A 지부 대의원대회'), E('x1', '2026-11-18', 'A 지부 대의원대회', {calendarId: 'other'}),
    E('x2', '2026-11-19', 'A 지부 농성', {status: 'cancelled'}),
    E('x3', '2026-11-30', 'A 지부 파업', {end: '2026-12-04'}),
    E('x4', '2026-11-20T10:00:00+09:00', 'A 지부 교섭', {allDay: false}),
  ], orgs);
  assert.deepEqual(evs.map(x => x.key), ['x1', 'x3', 'x4']);
  assert.deepEqual([evs[1].day, evs[1].end_day], ['2026-11-30', '2026-12-03']);
  assert.equal(evs[2].day, '2026-11-20');
  const rec = R('2026-11-18', '합성 A 지부 대의원대회 개최');
  const cell = m.orgCell({org: A, week: W, records: [rec], events: evs});
  assert.deepEqual(cell.shown.map(l => l.kind + ':' + l.key), [`org_update:${rec.key}`, 'event:x4', 'event:x3']);
  // 여러 날 종일 일정은 걸친 주마다
  assert.equal(m.orgCell({org: A, week: '2026-11-30', events: evs}).shown.some(l => l.key === 'x3'), true);
  // event 표시 이어짐: 뺀 일정은 다음 주에도 빠짐
  const marks = [{week_start: W, section: 'org', ref_kind: 'event', ref_key: 'x4', choice: 'out'}];
  assert.equal(m.orgCell({org: A, week: m.shiftWeek(W, 1), events: evs, marks}).out.map(l => l.key).join(), 'x4');
});

test('지난주 표시: 앞 주 표에 보인 줄', () => {
  const recs = [R('2026-11-12', '지난 주 줄'), R('2026-12-01', '앞 줄')];
  const prev = m.shownIds({org: A, week: m.shiftWeek(W, -1), records: recs});
  const cell = m.orgCell({org: A, week: W, records: recs, prevIds: prev});
  assert.deepEqual(cell.shown.map(l => [l.text, l.last]), [['지난 주 줄', true], ['앞 줄', false]]);
});

test('확정 사진: 사진 줄 그대로 + 확정 뒤 추가(기록 created_at, 일정 seen_events)', () => {
  const before = R('2026-11-17', '확정 전 줄', {created_at: '2026-11-20T01:00:00Z'});
  const later = R('2026-11-18', '확정 뒤 줄', {created_at: '2026-11-21T09:00:00Z'});
  const changedDay = R('2026-11-19', '날짜만 바꾼 옛 줄', {created_at: '2026-11-02T00:00:00Z'});
  const evs = m.eventItems([E('s1', '2026-11-20', 'A 지부 집회'), E('s2', '2026-11-21', 'A 지부 선전전')], orgs);
  const snapshot = {confirmed_at: '2026-11-21T00:00:00Z', rows: [{section: 'org', ref_kind: 'org', ref_key: A, lines: [{ref_kind: 'org_update', ref_key: before.key, day: before.day, text: '보고한 글'}], seen_events: ['s1']}]};
  const v = m.snapshotView({org: A, week: W, snapshot, records: [before, later, changedDay], events: evs});
  assert.deepEqual(v.lines.map(l => l.text), ['보고한 글']);
  assert.deepEqual(v.after.map(l => l.text), ['확정 뒤 줄', 'A 지부 선전전']);
  // 다른 조직 칸이 없으면 줄 없음
  assert.equal(m.snapshotView({org: B, week: W, snapshot, records: []}).lines.length, 0);
  // 앞 주 사진이 있으면 '지난주'는 사진 줄 기준
  assert.deepEqual([...m.shownIds({org: A, week: W, snapshot, records: [later]})], [`org_update:${before.key}`]);
});

test('새 기록 검사·저장 시각', () => {
  assert.equal(m.checkRecord({day: '', body: '가'}).field, 'day');
  assert.equal(m.checkRecord({day: '2026-11-17', end_day: '2026-11-16', body: '가'}).field, 'end_day');
  assert.equal(m.checkRecord({day: '2026-11-17', body: ' '}).field, 'body');
  assert.deepEqual(m.checkRecord({day: '2026-11-17', end_day: '2026-11-17', body: ' 가 '}).value, {day: '2026-11-17', end_day: null, body: '가'});
  assert.equal(m.occurredAt('2026-11-17'), '2026-11-17T12:00:00+09:00');
});

// ORG-줄순서(요청함 11/09): 칸 안 줄·펼친 지난 기록·뺀 줄이 모두 고른 순서(asc 기본·desc)를 따르고, 어떤 줄이 보이는지(7줄 상한)는 순서와 상관없다.
test('줄 순서: 기본 asc는 지금과 같고, desc는 칸 안·지난 기록·뺀 줄이 모두 최신 위로', () => {
  const recs = [R('2026-11-16', '이번 주 1'), R('2026-11-25', '앞 주 1'), R('2026-12-03', '앞 주 2'),
    R('2026-11-13', '지난 1'), R('2026-11-10', '지난 2'), R('2026-11-04', '지난 3'), R('2026-10-30', '지난 4'), R('2026-10-27', '지난 5'), R('2026-10-26', '지난 6'), R('2026-11-12', '지난 7'), R('2026-11-11', '지난 8'), R('2026-11-09', '지난 9')];
  const marks = [{week_start: W, section: 'org', ref_kind: 'org_update', ref_key: recs[3].key, choice: 'out'}, {week_start: W, section: 'org', ref_kind: 'org_update', ref_key: recs[4].key, choice: 'out'}];
  const asc = m.orgCell({org: A, week: W, records: recs, marks}), dflt = m.orgCell({org: A, week: W, records: recs, marks, order: 'asc'});
  assert.deepEqual(dflt, asc, '고르지 않으면 asc');
  assert.deepEqual(asc.shown.map(l => l.day), [...asc.shown.map(l => l.day)].sort());
  assert.deepEqual(asc.folded.map(l => l.day), [...asc.folded.map(l => l.day)].sort(), '지난 기록도 오래된 것 위');
  assert.deepEqual(asc.out.map(l => l.day), [...asc.out.map(l => l.day)].sort(), '뺀 줄도 오래된 것 위');
  const desc = m.orgCell({org: A, week: W, records: recs, marks, order: 'desc'});
  for (const key of ['shown', 'folded', 'out']) {
    assert.deepEqual(desc[key].map(l => l.day), [...desc[key].map(l => l.day)].sort().reverse(), key + ' 최신 위');
    assert.deepEqual(desc[key].map(l => l.id).sort(), asc[key].map(l => l.id).sort(), key + ' 같은 줄(순서만 다름)');
  }
  assert.ok(asc.folded.length >= 2 && asc.out.length === 2);
  assert.equal(m.rowOrderOf('x'), 'asc'); assert.equal(m.rowOrderOf(undefined), 'asc'); assert.equal(m.rowOrderOf('desc'), 'desc');
});

test('줄 순서: 7줄 상한에 보이는 줄은 순서와 상관없이 같다(desc여도 최근 것이 보임)', () => {
  const recs = Array.from({length: 10}, (_, i) => R(`2026-11-${String(1 + i).padStart(2, '0')}`, '줄 ' + i));
  const a = m.orgCell({org: A, week: W, records: recs, order: 'asc'}), d = m.orgCell({org: A, week: W, records: recs, order: 'desc'});
  assert.equal(a.shown.length, 7); assert.equal(d.shown.length, 7);
  assert.deepEqual(a.shown.map(l => l.text), d.shown.map(l => l.text).reverse());
  assert.deepEqual(a.folded.map(l => l.text), d.folded.map(l => l.text).reverse());
});

test('줄 순서: 투쟁 사업장 칸·확정 사진·옛 보고 줄도 같은 순서를 따르고 복사 글(lineText)은 줄 그대로', () => {
  const old = [R('2026-10-01', '옛 1'), R('2026-09-20', '옛 2'), R('2026-09-10', '옛 3')], now = [R('2026-11-17', '이번 주')];
  assert.deepEqual(m.siteCell({org: A, week: W, records: [...old, ...now], order: 'asc'}).shown.map(l => l.text), ['옛 2', '옛 1', '이번 주']);
  assert.deepEqual(m.siteCell({org: A, week: W, records: [...old, ...now], order: 'desc'}).shown.map(l => l.text), ['이번 주', '옛 1', '옛 2']);
  const snapshot = {confirmed_at: '2026-11-21T00:00:00Z', rows: [{section: 'org', ref_kind: 'org', ref_key: A, lines: [{ref_kind: 'org_update', ref_key: 'a', day: '2026-11-10', text: '앞'}, {ref_kind: 'org_update', ref_key: 'b', day: '2026-11-12', text: '뒤'}], seen_events: []}]};
  assert.deepEqual(m.snapshotView({org: A, week: W, snapshot, order: 'asc'}).lines.map(l => l.text), ['앞', '뒤']);
  assert.deepEqual(m.snapshotView({org: A, week: W, snapshot, order: 'desc'}).lines.map(l => l.text), ['뒤', '앞']);
  assert.deepEqual(m.orderLines(['a', 'b'], 'desc'), ['b', 'a']); assert.deepEqual(m.orderLines(['a', 'b'], 'asc'), ['a', 'b']);
});

// S67-30 B: 확정한 주도 고친다 — 확정 뒤(confirmed_at보다 나중)에 바꾼 그 주 표시는 사진 줄 위에(보고용 글·뺀 줄), 그 전 표시는 사진 그대로. 투쟁 사업장(site)도 같은 규칙.
test('확정 뒤 고친 보고용 글·뺀 줄은 사진 줄 위에 보인다(site도)', () => {
  const a = R('2026-11-17', '가상 찬반투표'), b = R('2026-11-18', '가상 선전전');
  const snapshot = {confirmed_at: '2026-11-18T09:00:00Z', rows: [{section: 'site', ref_kind: 'organization', ref_key: A, lines: [{ref_kind: 'org_update', ref_key: a.key, day: a.day, text: '가상 찬반투표'}, {ref_kind: 'org_update', ref_key: b.key, day: b.day, text: '가상 선전전'}], seen_events: []}]};
  const mk = (key, x, at) => ({id: `m-${key}`, week_start: W, section: 'site', ref_kind: 'org_update', ref_key: key, report_body: null, choice: null, detail: null, updated_at: at, ...x});
  const marks = [mk(a.key, {report_body: '가상 찬반투표 가결'}, '2026-11-19T00:00:00Z'), mk(b.key, {choice: 'out'}, '2026-11-19T00:00:00Z')];
  const v = m.snapshotView({org: A, week: W, snapshot, records: [a, b], marks, section: 'site'});
  assert.deepEqual(v.lines.map(l => [l.text, l.edited]), [['가상 찬반투표 가결', true]]);
  assert.deepEqual(v.out.map(l => l.text), ['가상 선전전']);
  assert.deepEqual(m.fileLines({mode: 'snapshot', lines: v.lines, after: v.after}).map(m.lineText), ['- 11.17. 가상 찬반투표 가결']);
  // 확정 전 표시(뺀 줄)는 사진이 이긴다 — 사진에 있는 줄은 그대로 보인다.
  const before = [mk(b.key, {choice: 'out'}, '2026-11-17T00:00:00Z')];
  assert.deepEqual(m.snapshotView({org: A, week: W, snapshot, records: [a, b], marks: before, section: 'site'}).lines.map(l => l.text), ['가상 찬반투표', '가상 선전전']);
});

// ---- 요청 4728: [요약|원문] ----
const LONG_TEXT = '11/17 가짜 교섭 1차 경과를 공유함. 사측은 다음 주까지 답을 주기로 했고 쟁점은 세 가지로 좁혀짐\n\n- 임금: **2안** 다시 검토\n1) 인력 충원은 다음 교섭에서';
const WHOLE = '가짜 교섭 1차 경과를 공유함. 사측은 다음 주까지 답을 주기로 했고 쟁점은 세 가지로 좁혀짐\n임금: 2안 다시 검토\n1) 인력 충원은 다음 교섭에서';
const mark = (key, report_body, x = {}) => ({id: 'm' + key, week_start: W, section: 'org', ref_kind: 'org_update', ref_key: key, report_body, choice: null, detail: null, updated_at: '2026-11-17T00:00:00Z', ...x});
test('원문으로 쓰기: 그 주 전체·줄마다, 줄바꿈 그대로·표시 기호만 걷고, 직접 쓴 글은 그대로', () => {
  const a = R('2026-11-17', LONG_TEXT), b = R('2026-11-18', LONG_TEXT.replace('11/17 ', '')), c = R('2026-11-19', '짧은 기록'), d = R('2026-11-20', LONG_TEXT);
  const marks = [mark(b.key, '직접 쓴 보고용 글')], cell = (orgText, x = {}) => m.orgCell({org: A, week: W, records: [a, b, c, d], marks, orgText, ...x}).shown;
  const short = cell(null);
  assert.deepEqual(short.map(l => l.whole), [false, false, false, false]);
  assert.deepEqual(short.map(l => l.canWhole), [true, false, false, true]); // 직접 쓴 글·원래 한 줄인 기록에는 고를 것이 없다
  assert.match(short[0].text, /…$/);
  const all = cell({week: W, all: true, lines: {[d.key]: 'short'}});
  assert.deepEqual(all.map(l => l.text), [WHOLE, '직접 쓴 보고용 글', '짧은 기록', short[3].text]);
  assert.equal(cell({week: W, all: false, lines: {[a.key]: 'full'}})[0].text, WHOLE);
  assert.deepEqual(m.lineTexts(all[0]), [`- 11.17. ${WHOLE.split('\n')[0]}`, '임금: 2안 다시 검토', '1) 인력 충원은 다음 교섭에서']);
  assert.deepEqual(m.lineTexts(short[0]), [m.lineText(short[0])]);
  // 3. 투쟁 사업장 칸도 같은 글.
  assert.equal(m.siteCell({org: A, week: W, records: [a], orgText: {week: W, all: true, lines: {}}}).shown[0].text, WHOLE);
});
test('옛 [수정]이 원문을 통째로 저장한 줄: 요약에서는 예전처럼 한 줄, 원문에서는 원문', () => {
  const a = R('2026-11-17', LONG_TEXT), marks = [mark(a.key, LONG_TEXT.trim())];
  const one = t => m.orgCell({org: A, week: W, records: [a], marks, orgText: t}).shown[0];
  assert.equal(one(null).text, m.orgCell({org: A, week: W, records: [a]}).shown[0].text);
  assert.equal(one({week: W, all: true, lines: {}}).text, WHOLE);
});
test('원문으로 쓰는 줄의 [수정]: 칸은 보이는 원문, 그대로 저장하면 표시 없음, 1000자를 넘으면 저장하지 않음', () => {
  const l = m.orgCell({org: A, week: W, records: [R('2026-11-17', LONG_TEXT)], orgText: {week: W, all: true, lines: {}}}).shown[0];
  assert.equal(m.editBase(l), WHOLE);
  assert.deepEqual(m.reportChange(l, WHOLE), {ok: true, value: null});
  assert.equal(m.reportChange(l, `${WHOLE}\n덧붙임`).value, `${WHOLE}\n덧붙임`);
  assert.equal(m.reportChange(l, '가'.repeat(1001)).ok, false);
});
test('[요약|원문]을 바꿔도 같은 날 줄 차례는 그대로', () => {
  const recs = [R('2026-11-17', LONG_TEXT, {one_line: '하 한 줄'}), R('2026-11-17', '나 ' + LONG_TEXT, {one_line: '가 한 줄'})];
  const ids = t => m.orgCell({org: A, week: W, records: recs, orgText: t}).shown.map(l => l.key);
  assert.deepEqual(ids({week: W, all: true, lines: {}}), ids(null));
});
test('확정 사진: 원문으로 쓴 줄은 줄바꿈까지 남고, 확정한 그 주에 고르기를 바꾼 줄만 다시 쓴다', () => {
  const a = R('2026-11-17', LONG_TEXT), b = R('2026-11-18', LONG_TEXT.replace('11/17', '11/18')), on = {week: W, all: true, lines: {}};
  const row = m.snapshotRow({org: A, lines: m.orgCell({org: A, week: W, records: [a, b], orgText: on}).shown});
  assert.deepEqual(row.lines.map(l => [l.full, l.text]), [[true, WHOLE], [true, WHOLE]]);
  const snapshot = {week_start: W, confirmed_at: '2026-11-20T00:00:00Z', rows: [row]};
  const edited = [m.recordItem({id: a.key, organization_id: A, raw_text: '확정 뒤 고친 기록', occurred_at: `2026-11-17T12:00:00+09:00`}), b];
  const view = (orgText, records = [a, b]) => m.snapshotView({org: A, week: W, snapshot, records, orgText}).lines;
  assert.deepEqual(view(on, edited).map(l => l.text), [WHOLE, WHOLE]); // 확정한 글은 기록을 고쳐도 그대로
  assert.deepEqual(view(null).map(l => l.whole), [true, true]);
  const back = view({week: W, all: true, lines: {[b.key]: 'short'}});
  assert.equal(back[0].text, WHOLE); assert.match(back[1].text, /…$/);
  // 이 기능 전에 확정한 사진(full 없음)은 앞 주에서 이어 쓴 원문 고르기로 바뀌지 않는다 — 그 주에 직접 바꾼 때만.
  const old = {...snapshot, rows: [{...row, lines: row.lines.map(({full, ...l}) => ({...l, text: l.text.split('\n')[0]}))}]};
  const was = t => m.snapshotView({org: A, week: W, snapshot: old, records: [a, b], orgText: t}).lines;
  assert.ok(was({week: '2026-11-09', all: true, lines: {}}).every(l => !l.whole && !l.text.includes('\n')));
  assert.deepEqual(was(on).map(l => l.text), [WHOLE, WHOLE]);
});
