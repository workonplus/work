// LINK-서로연결 1단계 화면(요청 #4325): app/link-model.mjs — 저장 자리 가르기·두 표 합치기·줄 글자. 이름은 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {endpointOfNote, recordLinkPair, rowsFromNoteLinks, rowsFromTies, mergeRows, rowTitle, linkErrorText} from '../app/link-model.mjs';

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
