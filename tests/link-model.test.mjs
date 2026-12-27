// LINK-서로연결 1단계 화면(요청 #4325): app/link-model.mjs — 저장 자리 가르기·두 표 합치기·줄 글자. 이름은 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {endpointOfReading, goneCopyHidden, endpointOfNote, gatherGroups, secondRows, secondAsk, GATHER_ORDER, recordLinkPair, rowsFromNoteLinks, rowsFromTies, mergeRows, rowTitle, linkErrorText} from '../app/link-model.mjs';
import {similarRows, similarWhy, dismissPlace} from '../app/link-similar-model.mjs';
import {mapLayout, mapNodes} from '../app/link-map-model.mjs';

const note = ref => ({type: 'note', ref}), meet = ref => ({type: 'meeting', ref});

test('사업 보고의 거울 노트는 그 사업 보고 끝점, 그 밖은 노트', () => {
  assert.deepEqual(endpointOfNote({id: 'n', record_kind: 'report', record_ref: 'm'}), meet('m'));
  assert.deepEqual(endpointOfNote({id: 'n', record_kind: 'org', record_ref: 'o'}), note('n'));
});

test('노트↔사업 보고·업무 자료만 app_record_links, 그 밖은 app_record_ties', () => {
  assert.deepEqual(recordLinkPair(note('n'), meet('m')), {noteId: 'n', column: 'meeting_id', targetId: 'm'});
  assert.deepEqual(recordLinkPair({type: 'document', ref: 'd'}, note('n')), {noteId: 'n', column: 'document_id', targetId: 'd'});
  assert.equal(recordLinkPair(note('a'), note('b')), null);
  assert.equal(recordLinkPair(meet('m'), {type: 'org_record', ref: 'u'}), null);
});

test('두 표를 합쳐 같은 상대는 한 번, 자기 자신은 뺀다', () => {
  const links = rowsFromNoteLinks('n', [{id: 'l', note_id: 'n', status: 'confirmed', meeting_id: 'm', meeting: {title: '가상 회의'}},
    {id: 'x', note_id: 'n', status: 'suggested', meeting_id: 'z', meeting: {title: '제안'}}, {id: 'y', note_id: 'n', status: 'confirmed', meeting_id: 'gone', meeting: null}]);
  const ties = rowsFromTies([{id: 't', other: {type: 'meeting', ref: 'm', state: 'live'}}, {id: 's', other: {type: 'note', ref: 'n', state: 'live'}}]);
  const rows = mergeRows(note('n'), links, ties);
  assert.deepEqual(rows.map(r => [r.key, r.table, r.twins.length]), [['meeting:m', 'links', 1]]);
});

test('줄 글자: 밑줄은 그 글, 지워진 것·잠긴 것·제목 없음', () => {
  assert.equal(rowTitle({type: 'highlight', state: 'live', quote: '가상 밑줄 글', title: '원문'}), '가상 밑줄 글');
  assert.equal(rowTitle({type: 'highlight', state: 'gone', quote: '남은 글'}), '지워진 밑줄 · 남은 글');
  assert.equal(rowTitle({type: 'note', state: 'live', title: '비밀'}, {locked: true}), '잠긴 노트');
  assert.equal(rowTitle({type: 'note', state: 'live', title: ''}), '제목 없음');
});

test('오류 글', () => {
  assert.match(linkErrorText({message: 'TIE_NOT_FOUND'}), /찾지 못했어요/);
  assert.match(linkErrorText({message: 'x'}), /연결하지 못했어요/);
});

test('#4977 저장한 글 끝점: 직접 쓴 글 줄은 그 노트, 그 밖은 저장한 글', () => {
  assert.deepEqual(endpointOfReading({id: 'r', note_id: 'n'}), {type: 'note', ref: 'n'});
  assert.deepEqual(endpointOfReading({id: 'r', note_id: null}), {type: 'reading', ref: 'r'});
  assert.equal(endpointOfReading(null), null);
});

test('#4977 답의 놓인 곳(place)과 지워진 줄의 달려 있던 곳(home)을 줄에 싣는다', () => {
  const [a, b] = rowsFromTies([{id: 't', other: {type: 'record_link', ref: 'l', state: 'live', place: 'project'}},
    {id: 'g', other: {type: 'highlight', ref: 'h', state: 'gone', quote: '가상 글', home_type: 'note', home_ref: 'n'}}]);
  assert.equal(a.place, 'project');
  assert.deepEqual([b.state, b.homeType, b.homeRef, b.place], ['gone', 'note', 'n', '']);
});

test('#4977 지워진 밑줄·메모의 글 사본 가림: 달려 있던 노트를 모를 때·달려 있던 곳이 없을 때, 노트 잠금을 쓰는 중이면 가린다', () => {
  const gone = over => ({type: 'highlight', state: 'gone', quote: '가상 비밀 글', ...over});
  assert.equal(goneCopyHidden(gone({homeType: 'note', homeRef: 'n'}), {noteKnown: false, lockInUse: true}), true); // 노트가 영구 삭제됨
  assert.equal(goneCopyHidden(gone({homeType: '', homeRef: ''}), {lockInUse: true}), true); // 보강 전에 지워진 줄
  assert.equal(goneCopyHidden(gone({type: 'memo'}), {lockInUse: true}), true);
  assert.equal(goneCopyHidden(gone({homeType: 'note', homeRef: 'n'}), {noteKnown: false, lockInUse: false}), false); // 노트 잠금을 안 쓰면 보인다
  assert.equal(goneCopyHidden(gone({}), {lockInUse: false}), false);
  assert.equal(goneCopyHidden(gone({homeType: 'note'}), {noteKnown: true, noteLocked: false, lockInUse: true}), false); // 아는 노트는 그 노트의 잠금으로
  assert.equal(goneCopyHidden(gone({homeType: 'news'}), {lockInUse: true}), false); // 노트가 아닌 원문
  assert.equal(goneCopyHidden(gone({state: 'live'}), {lockInUse: true}), false);
  assert.equal(goneCopyHidden({type: 'note', state: 'gone'}, {lockInUse: true}), false);
  assert.equal(rowTitle(gone({}), {locked: true}), '잠긴 노트'); // 제목·글 대신
  assert.equal(rowTitle({type: 'highlight', state: 'live', homeType: 'telegram', quote: 'x'}, {locked: true}), '잠김');
  assert.equal(rowTitle({type: 'reading', state: 'gone', title: '가상 글'}), '지워진 글 · 가상 글');
});

// 저장한 글 끝점(설계 14절): 직접 쓴 글은 그 노트와 같은 기록, 나머지는 저장한 글 한 줄. 노트 ↔ 저장한 글은 새 연결 표로 간다.
test('저장한 글 줄의 끝점과 줄 글자', () => {
  assert.deepEqual(endpointOfReading({id: 'r1', origin: 'direct', note_id: null}), {type: 'reading', ref: 'r1'});
  assert.deepEqual(endpointOfReading({id: 'r2', origin: 'note', note_id: 'n9'}), {type: 'note', ref: 'n9'});
  assert.deepEqual(endpointOfReading({id: 'r3', origin: 'news', news_article_id: 'a1'}), {type: 'reading', ref: 'r3'});
  assert.equal(endpointOfReading(null), null);
  assert.equal(recordLinkPair({type: 'note', ref: 'n'}, {type: 'reading', ref: 'r'}), null);
  assert.equal(rowTitle({type: 'reading', state: 'live', title: '가상 글'}), '가상 글');
  assert.equal(rowTitle({type: 'reading', state: 'gone', title: '가상 글'}), '지워진 글 · 가상 글');
  assert.equal(rowTitle({type: 'reading', state: 'live', title: ''}), '제목 없음');
});

// 연결 모아 보기(설계 5-1·15절): 종류별 묶음과 한 다리 건너.
test('모아 보기: 정한 차례의 묶음(빈 묶음 없음), 모르는 종류는 맨 뒤', () => {
  const rows = [{type: 'note', ref: 'n1'}, {type: 'event', ref: 'e1'}, {type: 'highlight', ref: 'h1'}, {type: 'note', ref: 'n2'}, {type: 'record_link', ref: 'x'}, {type: 'reading', ref: 'r1'}];
  assert.deepEqual(gatherGroups(rows).map(g => [g.type, g.rows.map(r => r.ref)]), [['highlight', ['h1']], ['note', ['n1', 'n2']], ['org_record', ['x']], ['reading', ['r1']], ['event', ['e1']]]);
  assert.deepEqual(gatherGroups([]), []);
  assert.deepEqual(GATHER_ORDER, ['highlight', 'memo', 'note', 'org_record', 'meeting', 'project_record', 'document', 'reading', 'event']);
  // 연결 기록은 놓인 곳대로: 조직에 놓였으면 조직 기록 묶음, 사업에 놓였으면 사업 기록 묶음(사업 보고 다음). 모르는 종류는 맨 뒤.
  assert.deepEqual(gatherGroups([{type: 'record_link', ref: 'p', place: 'project'}, {type: 'org_record', ref: 'u'}, {type: 'record_link', ref: 'o', place: 'organization'}, {type: 'zzz', ref: 'z'}, {type: 'meeting', ref: 'm'}]).map(g => [g.type, g.rows.map(r => r.ref)]),
    [['org_record', ['u', 'o']], ['meeting', ['m']], ['project_record', ['p']], ['zzz', ['z']]]);
});

test('한 다리 건너: 나 자신·바로 이어진 것은 빼고 같은 상대는 한 번, 지워진 줄·일정은 묻지 않는다', () => {
  const me = {type: 'note', ref: 'n1'};
  const first = [{type: 'org_record', ref: 'u1', state: 'live'}, {type: 'reading', ref: 'r1', state: 'live'}, {type: 'highlight', ref: 'h9', state: 'gone'}, {type: 'event', ref: 'e1', state: 'event'}];
  assert.deepEqual(secondAsk(first), [{type: 'org_record', ref: 'u1'}, {type: 'reading', ref: 'r1'}]);
  const tie = (id, forEnd, other) => ({id, for: forEnd, other: {state: 'live', title: other.ref, ...other}, origin: 'manual', started: true});
  const ties = [
    tie('t1', first[0], {type: 'note', ref: 'N1'}), // 나 자신(대소문자 무시)
    tie('t2', first[0], {type: 'note', ref: 'n2'}),
    tie('t3', first[1], {type: 'note', ref: 'n2'}), // 같은 상대 한 번
    tie('t4', first[1], {type: 'org_record', ref: 'u1'}), // 바로 이어진 것
    tie('t5', first[1], {type: 'meeting', ref: 'm1'}),
  ];
  assert.deepEqual(secondRows(me, first, ties).map(r => [r.key, r.id]), [['note:n2', 't2'], ['meeting:m1', 't5']]);
  assert.deepEqual(secondRows(me, first, []), []);
});

test('비슷한 것: 아는 종류만 줄이 되고, 까닭은 받침에 맞게, [아니요]는 짝마다 정한 자리', () => {
  assert.deepEqual(similarRows({rows: [{type: 'note', ref: 'N2', title: '가', why: ['나', '다', '라']}, {type: 'event', ref: 'e1'}, {type: 'reading', ref: ''}, {type: 'meeting', ref: 'm1'}]}),
    [{type: 'note', ref: 'N2', key: 'note:n2', state: 'live', title: '가', why: ['나', '다']}, {type: 'meeting', ref: 'm1', key: 'meeting:m1', state: 'live', title: '제목 없음', why: []}]);
  assert.deepEqual(similarRows(null), []);
  assert.equal(similarWhy(['회의', '도서관']), '회의·도서관이 겹쳐요');
  assert.equal(similarWhy(['회의']), '회의가 겹쳐요');
  assert.equal(similarWhy(['library']), 'library이(가) 겹쳐요');
  assert.equal(similarWhy([]), '');
  assert.deepEqual(dismissPlace(note('n1'), meet('m1')), {table: 'hidden', noteId: 'n1', kind: 'meeting', targetId: 'm1'});
  assert.deepEqual(dismissPlace({type: 'document', ref: 'd1'}, note('n1')), {table: 'hidden', noteId: 'n1', kind: 'document', targetId: 'd1'});
  assert.deepEqual(dismissPlace(note('n1'), note('n2')), {table: 'ties'});
  assert.deepEqual(dismissPlace(meet('m1'), {type: 'document', ref: 'd1'}), {table: 'ties'});
});

// ── 연결 지도 자리 계산(app/link-map-model.mjs, 설계 17절) ──
const mapNode = (type, i, d, col, over = {}) => ({type, ref: `${type}${i}`, title: `${type} ${i}`, d, col, n: 1, ...over});
const ring = (near, far) => {
  const nodes = [mapNode('note', 0, 0, 2), ...Array.from({length: near}, (_, i) => mapNode('note', i + 1, 1, 2)), ...Array.from({length: far}, (_, i) => mapNode('reading', i + 1, 2, 5))];
  return {nodes, edges: [...Array.from({length: near}, (_, i) => [0, i + 1]), ...Array.from({length: far}, (_, i) => [1 + i % near, near + 1 + i])], more: {}};
};

test('둘레: 상자끼리 겹치지 않고, 가운데는 가운데 칸, 선은 가운데↔둘레·둘레↔바깥만', () => {
  for (const [near, far] of [[0, 0], [1, 0], [1, 8], [3, 2], [8, 0], [8, 8]]) {
    const plan = mapLayout(near ? ring(near, far) : {nodes: [mapNode('note', 0, 0, 2)], edges: []}, 'ring');
    assert.equal(plan.cells.length, 1 + near + far, `${near}+${far}`);
    assert.equal(new Set(plan.cells.map(c => `${c.row}|${c.col}`)).size, plan.cells.length, '같은 칸에 둘 없음');
    for (const c of plan.cells) assert.ok(c.row >= 0 && c.row < plan.rows && c.col >= 0 && c.col < 3);
    assert.equal(plan.cells.find(c => c.node.d === 0).col, 1);
    assert.equal(plan.lines.length, near + far);
    for (const l of plan.lines) assert.ok(plan.cells[l.a] && plan.cells[l.b] && plan.cells[l.a].node.d < plan.cells[l.b].node.d);
  }
  assert.equal(mapLayout(ring(2, 0), 'ring').rows, 3, '적으면 낮게');
  const cross = ring(2, 0); cross.edges.push([1, 2]); assert.equal(mapLayout(cross, 'ring').lines.length, 2, '둘레끼리의 선은 그리지 않는다');
});

test('전체: 다섯 칸에 위에서부터, 넘으면 맨 아래 +N, 가운데에 이어진 선만 굵게', () => {
  const nodes = [mapNode('note', 0, 0, 2), mapNode('note', 1, 1, 2), mapNode('meeting', 1, 1, 4), mapNode('event', 1, 2, 5, {title: '', calendar: 'primary'})];
  const plan = mapLayout({nodes, edges: [[0, 1], [0, 2], [1, 3]], more: {2: 5}}, 'all');
  assert.deepEqual(plan.cells.map(c => [c.row, c.col]), [[0, 1], [1, 1], [0, 3], [0, 4]]);
  assert.deepEqual(plan.more, [{col: 1, row: 2, n: 5}]);
  assert.equal(plan.rows, 3);
  assert.deepEqual(plan.lines.map(l => l.hot), [true, true, false]);
});

test('줄: 여는 길·잠금 판정에 쓰는 칸을 싣는다, 빈 답·모르는 모양도 견딘다', () => {
  const [mark, event] = mapNodes({nodes: [{type: 'highlight', ref: 'H1', title: '밑줄 글', d: 1, col: 1, home_type: 'note', home_ref: 'n9', folder_id: 'f1'}, {type: 'event', ref: 'e1', title: '', d: 1, col: 5, calendar: 'c'}, {ref: 'x'}]});
  assert.deepEqual([mark.key, mark.quote, mark.homeType, mark.homeRef, mark.note], ['highlight:h1', '밑줄 글', 'note', 'n9', {id: 'n9', metadata: {folder_id: 'f1', folder: null}}]);
  assert.deepEqual([event.state, event.calendar, event.note], ['event', 'c', null]);
  assert.deepEqual(mapLayout(null, 'all').cells, []);
  assert.deepEqual(mapLayout(null, 'ring').cells, []);
});
