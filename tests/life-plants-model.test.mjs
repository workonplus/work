// LIFE-L3(요청 #4634): 생활 › 식물 계산(app/life-plants-model.mjs) — 화면 없는 시험. 자료는 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import {plantFolder, plantCandidates, plantsOnView, plantItems, placeChips, ageLine, waterText, lastWater, lastMeasure, stateChips, newPlantInput, factsOf, numberOf, isSeen, seenLine, GROUP_PROP, PAST_PROPS, pastOf, pastLine, togetherText, reasonNames, reasonChips, pastPatch, backPatch, pastInput} from '../app/life-plants-model.mjs';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DEF = [{id: 'p_plant000', name: '번호', type: 'autonum', prefix: 'P-', digits: 3}, {id: 'p_plant002', name: '심은 때', type: 'date', age: true},
  {id: 'p_plant003', name: '장소', type: 'select', options: [{id: 'o_place001', name: '집 거실'}, {id: 'o_place002', name: '회사 자리'}, {id: 'o_place003', name: '빈 곳'}]},
  {id: 'p_plant004', name: '상태', type: 'status', options: [{id: 'o_s1', name: '좋음', group: 'doing'}, {id: 'o_s2', name: '쉼', group: 'todo'}]}];
const F = (n, name, extra = {}) => ({id: U(n), parent_id: null, name, sort_order: n, props_def: null, table_view: null, ...extra});
const N = (n, folder, props = {}, extra = {}) => ({id: U(n), metadata: {folder_id: U(folder)}, props, ...extra});

test('식물 폴더: life 표시가 먼저, 없으면 식물 틀 칸이 깔린 폴더(옷장·다른 생활 폴더 제외)', () => {
  const folders = [F(1, '서랍'), F(2, '옛 식물', {props_def: DEF}), F(3, '옷장', {props_def: DEF, table_view: {life: 'wardrobe'}})];
  assert.deepEqual(plantCandidates(folders).map(f => f.id), [U(2)]);
  assert.equal(plantFolder(folders).id, U(2));
  const marked = [...folders, F(4, '진짜 식물', {table_view: {life: 'plants'}})];
  assert.equal(plantFolder(marked).id, U(4));
  assert.equal(plantFolder([F(1, '서랍')]), null);
  assert.equal(plantsOnView(null).life, 'plants'); assert.equal(plantsOnView({life: 'plants'}).life, 'plants');
});

test('목록·장소 칩: 맨 위 노트만, 그루가 있는 장소만, 전체 n', () => {
  const folders = [F(1, '식물', {props_def: DEF, table_view: {life: 'plants'}}), {...F(2, '하위'), parent_id: U(1)}, F(5, '서랍')];
  const folderOf = n => n.metadata.folder_id;
  const notes = [N(11, 1, {p_plant003: 'o_place001'}), N(12, 2, {p_plant003: 'o_place001'}), N(13, 1, {p_plant003: 'o_place002'}), N(14, 1, {}), N(15, 5, {p_plant003: 'o_place002'}), N(16, 1, {}, {parent_note_id: U(11)})];
  assert.deepEqual(plantItems({rootId: U(1), folders, notes, folderOf}).map(n => n.id), [U(11), U(12), U(13), U(14)]);
  assert.deepEqual(placeChips({rootId: U(1), folders, notes, folderOf}), [{id: null, name: '전체', count: 4}, {id: 'o_place001', name: '집 거실', count: 2}, {id: 'o_place002', name: '회사 자리', count: 1}]);
  assert.deepEqual(plantItems({rootId: U(1), folders, notes, folderOf, place: 'o_place002'}).map(n => n.id), [U(13)]);
});

test('한 줄 글: 들인 지 n(오늘이면 오늘 들임), 물 n일 전·물 기록 없음, 번호', () => {
  const note = {props: {p_plant000: 'P-001', p_plant002: '2026-07-01', p_plant003: 'o_place001'}};
  assert.equal(ageLine(note, DEF, '2026-10-06'), '들인 지 3개월');
  assert.equal(ageLine({props: {p_plant002: '2026-10-06'}}, DEF, '2026-10-06'), '오늘 들임');
  assert.equal(ageLine({props: {}}, DEF, '2026-10-06'), '');
  assert.deepEqual(factsOf(note, DEF, '2026-10-06'), ['집 거실', '들인 지 3개월']);
  assert.equal(numberOf(note, DEF), 'P-001');
  assert.equal(waterText('2026-10-03', '2026-10-06'), '물 3일 전'); assert.equal(waterText('2026-10-06', '2026-10-06'), '물 오늘'); assert.equal(waterText(null, '2026-10-06'), '물 기록 없음');
});

test('기록 줄에서 마지막 물 준 날·가장 최근 키(휴지통 줄 제외)', () => {
  const rows = [{note_id: 'a', day: '2026-10-01', marks: ['water']}, {note_id: 'a', day: '2026-10-04', marks: ['water', 'feed']}, {note_id: 'a', day: '2026-10-05', marks: ['water'], deleted_at: 'x'}, {note_id: 'b', day: '2026-09-01', marks: ['feed']},
    {note_id: 'a', day: '2026-09-20', marks: ['measure'], nums: {measure: 40}}, {note_id: 'a', day: '2026-10-02', marks: ['measure'], nums: {measure: 44.5}, created_at: '1'}];
  assert.deepEqual([...lastWater(rows)], [['a', '2026-10-04']]);
  assert.deepEqual(lastMeasure(rows.filter(r => r.note_id === 'a')), {day: '2026-10-02', cm: 44.5}); assert.equal(lastMeasure([]), null);
});

test('상태 칩은 진행 묶음만, 새 식물 입력 검사(이름 필수·들인 날은 오늘 뒤 거절·기본 오늘)', () => {
  assert.deepEqual(stateChips(DEF).map(o => o.name), ['좋음']);
  assert.deepEqual(newPlantInput({name: '  가상   고사리 ', place: ' 집   창가', day: ''}, '2026-10-06'), {title: '가상 고사리', place: '집 창가', day: '2026-10-06'});
  assert.throws(() => newPlantInput({name: '  '}, '2026-10-06'), /이름/);
  assert.throws(() => newPlantInput({name: 'a', day: '2026-10-07'}, '2026-10-06'), /들인 날/);
});

test('내 식물·길에서 본 식물: 구분 칸이 없거나 비면 내 식물, 장소 칩은 그쪽만 센다', () => {
  const place = {id: 'p_place', name: '장소', type: 'select', options: [{id: 'o_home', name: '집'}]}, group = {id: 'p_group', name: GROUP_PROP.name, type: 'select', options: GROUP_PROP.options.map(([name], i) => ({id: `o_${i}`, name}))};
  const root = defs => [{id: 'r', parent_id: null, name: '식물', props_def: defs, table_view: {life: 'plants'}}], notes = [{id: 'a', props: {p_place: 'o_home'}}, {id: 'b', props: {p_place: 'o_home', p_group: 'o_1'}}, {id: 'c', props: null}], folderOf = () => 'r';
  const ids = (defs, seen) => plantItems({rootId: 'r', folders: root(defs), notes, folderOf, seen}).map(n => n.id);
  assert.deepEqual([ids([place], false), ids([place], true)], [['a', 'b', 'c'], []]);
  assert.deepEqual([ids([place, group], false), ids([place, group], true), ids([place, group], null)], [['a', 'c'], ['b'], ['a', 'b', 'c']]);
  assert.deepEqual(placeChips({rootId: 'r', folders: root([place, group]), notes, folderOf, seen: false}).map(c => c.count), [2, 1]);
  assert.equal(isSeen(notes[1], [place, group]), true);
  assert.equal(seenLine(5, '2026-08-02'), '사진 5장 · 2026. 8. 2.'); assert.equal(seenLine(0, ''), '');
});

test('지난 식물: 사유가 있으면 지난 식물, 목록·장소 칩에서 빠짐, 상태 끝 항목(떠나보냄)도 같은 뜻, 길에서 본 식물은 별개', () => {
  const past = PAST_PROPS.map((p, i) => ({id: `p_past000${i}`, name: p.name, type: p.type, ...(p.options ? {options: p.options.map(([name], j) => ({id: `o_r${j}`, name}))} : {})}));
  const defs = [...DEF.map(p => p.name === '상태' ? {...p, options: [...p.options, {id: 'o_s3', name: '떠나보냄', group: 'done'}]} : p), {id: 'p_group', name: GROUP_PROP.name, type: 'select', options: [{id: 'o_0', name: '내 식물'}, {id: 'o_1', name: '길에서 본 식물'}]}, ...past];
  const a = {id: 'a', props: {p_plant002: '2025-02-01', p_plant003: 'o_place001', p_plant004: 'o_s1', p_past0000: 'o_r1', p_past0001: '2026-05-03', p_past0002: '한마디'}}, b = {id: 'b', props: {p_plant003: 'o_place001', p_plant004: 'o_s3'}}, c = {id: 'c', props: {p_plant003: 'o_place001', p_plant004: 'o_s1'}}, d = {id: 'd', props: {p_group: 'o_1', p_past0000: 'o_r1'}};
  assert.deepEqual(pastOf(a, defs), {reason: '나눔', day: '2026-05-03', memo: '한마디'}); assert.deepEqual(pastOf(b, defs), {reason: '떠나보냄', day: '', memo: ''}); assert.equal(pastOf(c, defs), null); assert.equal(pastOf(d, defs), null); assert.equal(pastOf(c, DEF), null);
  assert.equal(pastLine(pastOf(a, defs)), '나눔 · 2026. 5. 3.'); assert.equal(togetherText(a, defs), '1년 3개월 함께함'); assert.equal(togetherText(b, defs), '');
  assert.equal(togetherText({props: {...a.props, p_plant002: '2026-05-03'}}, defs), '하루 함께함'); assert.equal(togetherText({props: {...a.props, p_plant002: '2026-06-01'}}, defs), '');
  const at = {rootId: 'r', folders: [{id: 'r', parent_id: null, name: '식물', props_def: defs, table_view: {life: 'plants'}}], notes: [a, b, c, d], folderOf: () => 'r', seen: false};
  assert.deepEqual([plantItems({...at, past: false}).map(n => n.id), plantItems({...at, past: true}).map(n => n.id)], [['c'], ['a', 'b']]); assert.deepEqual(placeChips({...at, past: false}).map(x => x.count), [1, 1]);
  assert.deepEqual(reasonChips([a, b], defs).map(x => [x.label, x.count]), [['전체', 2], ['나눔', 1], ['떠나보냄', 1]]); assert.deepEqual(reasonNames(DEF), ['당근', '나눔', '떠나보냄']);
  assert.deepEqual(pastPatch(defs, {reason: '당근', day: '2026-10-06', memo: ''}), {p_past0000: 'o_r0', p_past0001: '2026-10-06', p_past0002: null}); assert.equal(pastPatch(DEF, {reason: '당근', day: '2026-10-06', memo: ''}), null);
  assert.deepEqual(backPatch(a, defs), {p_past0000: null}); assert.deepEqual(backPatch(b, defs), {p_past0000: null, p_plant004: null}); // 쓰던 상태(좋음)는 남고, 지난 식물로 만드는 값만 비운다
  // 사유 항목이 노트 폴더에서 지워졌어도 저절로 기르는 식물로 돌아오지 않는다.
  assert.deepEqual(pastOf({props: {p_past0000: 'o_gone'}}, defs), {reason: '', day: '', memo: ''});
});

test('보내기 입력: 사유 필수·20자, 날짜는 있는 날·오늘까지', () => {
  assert.deepEqual(pastInput({reason: ' 가상  교환 ', day: '2026-10-01', memo: ' 잘  가 '}, '2026-10-06'), {reason: '가상 교환', day: '2026-10-01', memo: '잘 가'});
  assert.throws(() => pastInput({reason: ' ', day: '2026-10-01'}, '2026-10-06'), /사유/); assert.throws(() => pastInput({reason: '가'.repeat(21), day: '2026-10-01'}, '2026-10-06'), /20자/);
  for (const day of ['', '2026-10-07', '2026-13-01']) assert.throws(() => pastInput({reason: '나눔', day}, '2026-10-06'), /보낸 날/);
});
