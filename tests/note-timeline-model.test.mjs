// X2-2 노트 기록 계산(app/note-timeline-model.mjs): 폴더 물려받기·날짜 묶음·한 문장 요약·저장 몸통 검사(서버 검사와 같은 규칙).
import test from 'node:test';
import assert from 'node:assert/strict';
import {TIMELINE_ICON_NAMES} from '../app/note-timeline-icons.mjs';
import {liveMarks, markOf, timelineDefOf, groupByDay, timelineSummary, dayHead, entryBody, validateTimelineDef, timelineTemplate, notePhotoFiles, entryLine, parseNum, mergeInput, photoDays, placeEntry} from '../app/note-timeline-model.mjs';

const PLANT = timelineTemplate('plant');

test('folder setting: nearest folder decides, off stops inheritance', () => {
  const folders = [{id: 'a', parent_id: null, timeline_def: PLANT}, {id: 'b', parent_id: 'a', timeline_def: null}, {id: 'c', parent_id: 'b', timeline_def: {on: false, marks: []}}, {id: 'd', parent_id: 'c'}];
  assert.equal(timelineDefOf('b', folders), PLANT);
  assert.equal(timelineDefOf('a', folders), PLANT);
  assert.equal(timelineDefOf('c', folders), null);
  assert.equal(timelineDefOf('d', folders), null);
  assert.equal(timelineDefOf('x', folders), null);
  // 고리(잘못된 부모)여도 멈춘다.
  assert.equal(timelineDefOf('p', [{id: 'p', parent_id: 'q'}, {id: 'q', parent_id: 'p'}]), null);
});

test('groups by day, newest first, trash rows left out; summary and head', () => {
  const rows = [{id: 1, day: '2026-10-01', created_at: '1'}, {id: 2, day: '2026-10-03', created_at: '1'}, {id: 3, day: '2026-10-01', created_at: '2'}, {id: 4, day: '2026-10-04', deleted_at: 'x'}];
  assert.deepEqual(groupByDay(rows).map(g => [g.day, g.rows.map(r => r.id)]), [['2026-10-03', [2]], ['2026-10-01', [3, 1]]]);
  assert.equal(timelineSummary(rows, '2026-10-06'), '기록 3개 · 마지막 3일 전');
  assert.equal(timelineSummary([], '2026-10-06'), '기록 없음');
  assert.equal(timelineSummary([{id: 1, day: '2026-10-06'}], '2026-10-06'), '기록 1개 · 마지막 오늘');
  assert.equal(dayHead('2026-12-14'), '2026. 12. 14. (월)');
  assert.equal(dayHead('bad'), '');
});

test('entry body: keeps only checked marks numbers, note photos, trims memo; refuses wrong input', () => {
  const ctx = {today: '2026-10-06', def: PLANT, photoIds: ['ph1', 'ph2']};
  assert.deepEqual(entryBody({day: '2026-10-06', marks: ['measure', 'water'], nums: {measure: '64.5', water: '3'}, memo: '  잎 둘 \r\n', photos: ['ph2']}, ctx),
    {day: '2026-10-06', marks: ['measure', 'water'], nums: {measure: 64.5}, memo: '잎 둘', photo_files: ['ph2']});
  assert.deepEqual(entryBody({day: '2026-10-01', marks: [], nums: {measure: '9'}, memo: '', photos: ['ph1']}, ctx), {day: '2026-10-01', marks: [], nums: {}, memo: null, photo_files: ['ph1']});
  const bad = [
    [{day: '2026-10-07', marks: ['water']}, /오늘 뒤/], [{day: '2026-02-30', marks: ['water']}, /날짜/], [{day: '', marks: ['water']}, /날짜/],
    [{day: '2026-10-01'}, /하나는/], [{day: '2026-10-01', marks: ['measure'], nums: {measure: 'abc'}}, /숫자/],
    [{day: '2026-10-01', photos: ['other']}, /붙은 사진/], [{day: '2026-10-01', memo: 'x'.repeat(1001)}, /1,000자/],
    [{day: '2026-10-01', marks: ['Bad']}, /표시는/],
  ];
  for (const [input, re] of bad) assert.throws(() => entryBody(input, ctx), re, JSON.stringify(input));
});

test('folder setting shape matches the server function', () => {
  assert.equal(validateTimelineDef(PLANT), PLANT);
  assert.equal(validateTimelineDef(null), null);
  const m = k => ({key: k, icon: '·', label: k});
  for (const bad of [[], {on: true}, {on: true, marks: [], x: 1}, {on: true, marks: [m('a'), m('a')]}, {on: true, marks: [{...m('a'), unit: 'cm'}]},
    {on: true, marks: ['a', 'b', 'c', 'd'].map(k => ({...m(k), num: true}))}, {on: true, marks: [], summary: {start: ''}}])
    assert.throws(() => validateTimelineDef(bad), /기록 설정/, JSON.stringify(bad));
  assert.doesNotThrow(() => validateTimelineDef({on: true, marks: [{...m('old'), num: true, hidden: true}, ...['a', 'b', 'c'].map(k => ({...m(k), num: true}))]}));
});

test('photos, line text and numbers', () => {
  assert.deepEqual(notePhotoFiles({attachments: [{drive_file_id: 'a1', mime_type: 'image/png'}, {drive_file_id: 'b1', mime_type: 'application/pdf'}, {drive_file_id: 'bad id', mime_type: 'image/png'}]}).map(f => f.drive_file_id), ['a1']);
  assert.equal(entryLine({marks: ['measure', 'issue'], nums: {measure: 72}, memo: '큰 화분\n둘째 줄'}, PLANT), '키 72cm · 문제 · 큰 화분');
  assert.equal(entryLine({marks: [], photo_files: ['a', 'b']}, PLANT), '사진 2장');
  assert.equal(parseNum('1,200'), 1200); assert.equal(parseNum(''), null); assert.ok(Number.isNaN(parseNum('1.2.3')));
  for (const bad of ['1,5', '12,34', ',5', '1,2000']) assert.ok(Number.isNaN(parseNum(bad)), bad); assert.equal(parseNum('1,234,567.5'), 1234567.5); // 쉼표는 세 자리 끊기만(1,5 → 15가 되지 않게)
  const height = n => entryBody({day: '2026-10-01', marks: ['measure'], nums: {measure: n}}, {today: '2026-10-06', def: PLANT});
  assert.throws(() => height('-5'), /키 숫자를 확인해 주세요/); assert.throws(() => height('1,5'), /키 숫자/); assert.deepEqual(height('64.5').nums, {measure: 64.5});
});

test('기록 합치기: 같은 날은 아이콘·숫자를 합치고, 다른 날은 날짜와 함께 글로 남기며, 사진은 겹치지 않게 모두', () => {
  const def = timelineTemplate('plant'), at = '2026-10-03T01:00:00Z', r = (day, extra = {}) => ({day, marks: [], nums: {}, memo: null, photo_files: [], created_at: at, ...extra});
  const keep = r('2026-10-03', {marks: ['water'], memo: '물 듬뿍', photo_files: ['a']});
  assert.deepEqual(mergeInput(keep, [r('2026-10-03', {marks: ['water', 'measure'], nums: {measure: 40}, memo: '물 듬뿍', photo_files: ['a', 'b']})], def),
    {day: '2026-10-03', marks: ['water', 'measure'], nums: {measure: 40}, memo: '물 듬뿍', photos: ['a', 'b'], pieces: [{t: 'photo', id: 'a', memo: '물 듬뿍'}, {t: 'photo', id: 'b'}]});
  const other = mergeInput(keep, [r('2026-10-05', {photo_files: ['d']}), r('2026-09-20', {marks: ['water', 'measure'], nums: {measure: 38}, memo: '새 잎', photo_files: ['c']})], def);
  assert.deepEqual(other, {day: '2026-10-03', marks: ['water'], nums: {}, memo: '물 듬뿍\n2026. 9. 20. (일) 물 · 키 38cm · 새 잎', photos: ['a', 'c', 'd'],
    pieces: [{t: 'photo', id: 'a', memo: '물 듬뿍'}, {t: 'photo', id: 'c', memo: '2026. 9. 20. (일) 물 · 키 38cm · 새 잎'}, {t: 'photo', id: 'd'}]}); // 설명은 그 사진을 따라간다
  const clash = mergeInput(r('2026-10-03', {marks: ['measure'], nums: {measure: 40}}), [r('2026-10-03', {marks: ['measure'], nums: {measure: 41}})], def);
  assert.deepEqual([clash.nums, clash.memo], [{measure: 40}, '키 41cm']);
  assert.throws(() => entryBody(mergeInput(r('2026-10-03', {photo_files: Array.from({length: 15}, (_, i) => `x${i}`)}), [r('2026-10-03', {photo_files: Array.from({length: 15}, (_, i) => `y${i}`)})], def),
    {today: '2026-10-06', def, photoIds: [...Array(15).keys()].flatMap(i => [`x${i}`, `y${i}`])}), /20장까지/);
  assert.deepEqual(keep.photo_files, ['a']);
});

test('사진 날짜별 나누기: 찍은 날마다 묶음(최신 먼저), 모르면 오늘, 직접 고른 날짜면 모두 그 날', () => {
  const photos = [{id: 'a', day: '2026-08-02'}, {id: 'b', day: '2026-08-05'}, {id: 'c', day: '2026-08-02'}, {id: 'd', day: null}], today = '2026-10-06';
  assert.deepEqual(photoDays(photos, {today}), {day: today, unknown: 1, groups: [{day: today, photos: ['d']}, {day: '2026-08-05', photos: ['b']}, {day: '2026-08-02', photos: ['a', 'c']}]});
  assert.deepEqual(photoDays(photos, {today, picked: '2026-09-01'}).groups, [{day: '2026-09-01', photos: ['a', 'b', 'c', 'd']}]);
  assert.deepEqual(photoDays([], {today}), {day: today, unknown: 0, groups: []});
});

test('사진 기록을 어디에 쓸지: 같은 날 기록에 더함, 든 사진은 뺌, 더할 것 없으면 null, 상한 넘으면 새 기록', () => {
  const old = {id: '1', day: '2026-08-02', marks: ['water'], nums: {}, memo: '앞 글', photo_files: ['a'], created_at: 'x'}, body = (extra = {}) => ({day: '2026-08-02', marks: [], nums: {}, memo: null, photo_files: ['b'], ...extra});
  assert.deepEqual(placeEntry([old], body()), {row: old, body: {day: '2026-08-02', marks: ['water'], nums: {}, memo: '앞 글', photo_files: ['a', 'b'], pieces: [{t: 'photo', id: 'a', memo: '앞 글'}, {t: 'photo', id: 'b'}]}});
  assert.deepEqual(placeEntry([old], body({marks: ['feed'], memo: '새 글', photo_files: ['a', 'b']})).body, {day: '2026-08-02', marks: ['water', 'feed'], nums: {}, memo: '앞 글\n새 글', photo_files: ['a', 'b'], pieces: [{t: 'photo', id: 'a', memo: '앞 글'}, {t: 'photo', id: 'b', memo: '새 글'}]});
  assert.equal(placeEntry([old], body({marks: ['water'], memo: '앞 글', photo_files: ['a']})), null);
  assert.equal(placeEntry([old], body({day: '2026-08-03'})).row, null);
  assert.equal(placeEntry([{...old, deleted_at: 'x'}], body()).row, null);
  assert.equal(placeEntry([old], body({marks: ['water'], photo_files: []})).row, null); // 사진 없는 기록은 늘 새 기록
  const full = {...old, photo_files: Array.from({length: 20}, (_, i) => `p${i}`)};
  assert.equal(placeEntry([full], body()).row, null);
});

test('plant marks (request 4901): life-cycle marks, water/feed hidden but still readable on old rows', () => {
  const live = PLANT.marks.filter(m => !m.hidden).map(m => [m.key, m.label]);
  assert.deepEqual(live, [['shoot', '새순'], ['bud', '꽃눈'], ['bloom', '개화'], ['fruit', '열매'], ['leaf', '낙엽'], ['prune', '가지치기'], ['repot', '분갈이'], ['measure', '키'], ['issue', '문제']]);
  assert.deepEqual(PLANT.marks.filter(m => m.hidden).map(m => m.key), ['water', 'feed']);
  assert.ok(PLANT.marks.every(m => [...m.label].length <= 6));
  assert.doesNotThrow(() => validateTimelineDef(PLANT)); // 서버 폴더 설정 검사와 같은 규칙(20개·숫자 3개 이하)
  assert.equal(liveMarks(PLANT).length, 9);
  assert.equal(markOf(PLANT, 'water').label, '물'); assert.equal(markOf(PLANT, 'feed').label, '비료'); // 옛 기록의 표시가 그대로 보임
  assert.equal(entryLine({day: '2026-10-03', marks: ['water', 'bloom'], nums: {}, memo: null, photo_files: []}, PLANT).includes('물'), true);
  assert.ok(PLANT.marks.every(m => TIMELINE_ICON_NAMES.includes(m.icon))); // 모든 표시 그림이 아이콘 한 벌에 있음
});
