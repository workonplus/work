// WEEKLY-세부내용표: 2) 세부 내용 회의 결과 표 순수 규칙(가짜 이름·가짜 id만).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../app/weekly-detail-tables.mjs';
import {readHand, withHandTables, handTables, withDetailDrop} from '../app/weekly-hand.mjs';
import {readDraft, merge3, keepDocsOnly} from '../app/weekly-draft-store.js';

const M = {id: 'm1', title: '가짜 회의 갑', series_name: '', meeting_at: '2026-11-24T05:00:00Z', location: '가짜 장소', attendees: '가짜 참석자 갑, 을',
  transcript_text: '1. 안건 하나\n\n- 결정 둘', decisions: '', next_plan: '- 다음 모임\n- 자료 정리'};

test('표 칸은 회의 결과 상자 네 칸(요청 4949): 제목·일시/장소·참석자·회의 내용, 옛 이름도 상자 칸으로 알아봄', () => {
  assert.deepEqual(T.FIELDS.map(f => f.label), ['제목', '일시/장소', '참석자', '회의 내용']);
  for (const w of ['회의제목', '내용', '차기일정', '*차기회의', '제목', '회의 내용']) assert.ok(T.BOX_WORDS.includes(w), w);
  const p = T.boxProfile({titles: {}, heads: {}, formLabels: [], boxLabels: ['회의제목', '내용']});
  assert.ok(p.boxLabels.includes('회의제목') && p.boxLabels.includes('회의 내용') && p.boxLabels.includes('차기일정'));
  assert.equal(T.boxProfile(p), p); // 이미 다 있으면 그대로
});

test('차기 일정 = 회의 내용 끝 한 줄, 옛 임시저장 next 칸도 읽을 때 옮김(두 번 읽어도 한 줄)', () => {
  assert.equal(T.nextLine('- 다음 모임\n- 자료 정리'), '- 차기 회의 : 다음 모임 / 자료 정리');
  assert.equal(T.nextLine(' '), '');
  const old = {id: 'a', title: '갑', body: '- 하나', next: '- 다음'};
  const once = T.cleanTable(old);
  assert.deepEqual(once, {id: 'a', title: '갑', body: '- 하나\n- 차기 회의 : 다음'});
  assert.deepEqual(T.cleanTable({...once, next: '- 다음'}), once);
  assert.deepEqual(T.cleanTable({id: 'b', next: '다음'}), {id: 'b', body: '- 차기 회의 : 다음'});
});

test('[넣기] = 제목·일시/장소만, [불러오기] = 모든 칸(차기 일정은 회의 내용 끝 한 줄)', () => {
  assert.deepEqual(T.tableOf(M), {title: '가짜 회의 갑', when: '11.24.(화) 14:00 / 가짜 장소', from: 'meeting:m1'});
  const full = T.tableOf(M, {full: true});
  assert.equal(full.who, '가짜 참석자 갑, 을');
  assert.equal(full.body, '1. 안건 하나\n- 결정 둘\n- 차기 회의 : 다음 모임 / 자료 정리');
  assert.equal('next' in full, false);
  assert.equal(T.whenText('2026-11-24T15:00:00Z', ''), '11.25.(수)'); // 서울 자정 = 날짜만
});

test('회의 결과 있음 = 전사 글 또는 예전 회의결과', () => {
  assert.equal(T.hasResult(M), true);
  assert.equal(T.hasResult({...M, transcript_text: '', decisions: ''}), false);
  assert.equal(T.hasResult({...M, transcript_text: '  ', decisions: '결정'}), true);
});

test('제안: 넣은 회의·손 줄·참조 없는 줄은 빠진다', () => {
  const items = [{day: '2026-11-24', text: 'a', ref: 'meeting:m1'}, {day: '2026-11-25', text: 'b', ref: 'meeting:m2'}, {text: '손', hand: 'h1'}, {text: 'x'}];
  assert.deepEqual(T.suggestions(items, [{id: 't1', from: 'meeting:m1'}]).map(i => i.ref), ['meeting:m2']);
});

test('표 더하기·옮기기·칸 바꾸기·지우기, 30개 상한', () => {
  let l = T.withTable([], {id: 'a', title: '갑'});
  l = T.withTable(l, {id: 'b'}); // 빈 표도 남는다([+ 표 추가])
  assert.deepEqual(l.map(t => t.id), ['a', 'b']);
  l = T.movedTable(l, 'b', 0);
  assert.deepEqual(l.map(t => t.id), ['b', 'a']);
  l = T.withField(l, 'b', 'body', ' 줄 하나 \n\n\n\n줄 둘 ');
  assert.equal(l[0].body, '줄 하나\n\n줄 둘');
  assert.deepEqual(T.withoutTable(l, 'b').map(t => t.id), ['a']);
  let many = [];
  for (let i = 0; i < T.TABLES_MAX; i++) many = T.withTable(many, {id: `t${i}`});
  assert.equal(T.withTable(many, {id: 'over'}), null);
  assert.equal(T.hasWritten({title: 'x', when: 'y'}), false);
  assert.equal(T.hasWritten({who: 'x'}), true);
});

test('저장 칸: draft.hand.tables 는 읽기·합치기·[처음부터]를 지나도 남는다', () => {
  const hand = withHandTables(null, [{id: 'a', title: '갑', bogus: 1}, {id: 'bad id'}]);
  assert.deepEqual(hand, {tables: [{id: 'a', title: '갑'}]});
  const draft = readDraft({v: 1, base: null, me: '', me_from: '', date: '', rows: [], titles: [], hand});
  assert.deepEqual(handTables(draft.hand), [{id: 'a', title: '갑'}]);
  assert.deepEqual(handTables(keepDocsOnly(draft).hand), [{id: 'a', title: '갑'}]);
  const mine = {...draft, hand: withHandTables(draft.hand, [{id: 'a', title: '갑'}, {id: 'b', title: '을'}])};
  assert.deepEqual(handTables(merge3(draft, mine, draft).draft.hand).map(t => t.id), ['a', 'b']);
});

test('제안 [빼기]·되돌리기 = details_edits drop 항목', () => {
  const h = withDetailDrop(null, 'meeting:m1', true);
  assert.deepEqual(h.details_edits, [{ref: 'meeting:m1', drop: true}]);
  assert.equal(withDetailDrop(h, 'meeting:m1', false), null); // 다 지우면 hand 없음
  assert.equal(readHand({tables: [{id: 'a'}]}).tables.length, 1);
});

test('한글 파일: 표마다 (n) 제목 + 네 칸 상자(늘 제목·일시/장소·참석자·회의 내용), 빈 표는 빠짐', () => {
  const tables = [{id: 'a', title: '갑', when: '11.24.(화)', body: '- 하나\n- 둘'}, {id: 'b'}, {id: 'c', title: '을'}];
  const d = T.fileDetails(tables);
  assert.deepEqual(d.map(x => x.heading), ['(1) 갑', '(2) 을']);
  assert.deepEqual(d[0].box, [{label: '제목', lines: ['갑']}, {label: '일시/장소', lines: ['11.24.(화)']}, {label: '참석자', lines: []}, {label: '회의 내용', lines: ['- 하나', '- 둘']}]);
  const snap = T.snapshotRows(tables);
  assert.equal(snap.length, 2);
  assert.equal(snap[0].section, 'biz_detail');
  assert.deepEqual(snap[0].lines.map(l => l.ref_key), ['title', 'when', 'body']);
  assert.deepEqual(T.copyLines(tables), ['(1) 갑', '  일시/장소: 11.24.(화)', '  회의 내용: - 하나', '  - 둘', '(2) 을']);
});

test('한글 파일: 화면 표가 회의 결과 상자로 들어가고 다시 읽으면 같은 상자(템플릿 상자로 알아봄)', async () => {
  const {zlib} = await import('../scripts/weekly-hwpx/cli.mjs');
  const {makeFakeReport} = await import('../scripts/weekly-hwpx/fixture.mjs');
  const {openHwpx, packHwpx} = await import('../app/weekly-hwpx/hwpx.mjs');
  const {extractBlankTemplate, buildReport, readReport, FIXTURE_PROFILE} = await import('./fixtures/weekly-engine.mjs');
  const {SAMPLE} = await import('../scripts/weekly-hwpx/cli.mjs');
  const {readFileSync} = await import('node:fs');
  const blank = extractBlankTemplate(makeFakeReport(openHwpx(new Uint8Array(readFileSync(SAMPLE)), zlib)));
  const tables = [{id: 'a', title: '가짜 회의 갑', when: '11.24.(화) 14:00 / 가짜 장소', who: '가짜 참석자', body: '- 하나\n- 둘', next: '- 다음'}, {id: 'b', title: '가짜 회의 을'}];
  const details = T.fileDetails(tables);
  // 옛 칸 이름만 아는 양식(회의제목·내용·차기일정)이어도 앱이 더한 이름(boxProfile)으로 다시 읽는다.
  const profile = T.boxProfile({...FIXTURE_PROFILE, boxLabels: ['회의제목', '일시/장소', '참석자', '내용', '차기일정']});
  const {pkg} = buildReport(blank, {details}, {profile});
  const back = readReport(openHwpx(packHwpx(pkg, zlib), zlib), {profile});
  const four = ['제목', '일시/장소', '참석자', '회의 내용'];
  assert.deepEqual(back.details.map(d => [d.heading, d.box.map(b => b.label)]), [['(1) 가짜 회의 갑', four], ['(2) 가짜 회의 을', four]]);
  assert.deepEqual(back.details[0].box.map(b => b.lines), [['가짜 회의 갑'], ['11.24.(화) 14:00 / 가짜 장소'], ['가짜 참석자'], ['- 하나', '- 둘', '- 차기 회의 : 다음']]);
});
