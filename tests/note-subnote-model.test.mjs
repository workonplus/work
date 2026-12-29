// NOTE-하위노트: 상위 노트 칸을 읽는 순수 계산(app/note-subnote-model.mjs) + 화면 연결 정적 확인.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {folderNotes, parentIdOf, isSubnote, listedNotes, childrenOf, pathOf, newSubnote, syncSubnoteTitles, subnoteLine, SUBNOTE_TITLE, SUBNOTE_DEPTH, depthOf, canAddSubnote, subtreeIds, placeSubnotes} from '../app/note-subnote-model.mjs';
import {noteLinkHref, noteLinkId} from '../app/note-link-model.mjs';
import {cleanDoc, safeHref} from '../app/ed-schema.mjs';

const id = n => `a7000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const note = (n, parent = null, extra = {}) => ({id: id(n), title: '노트' + n, created_at: `2026-12-0${n}T00:00:00Z`, parent_note_id: parent ? id(parent) : null, ...extra});
const BASE = 'https://work.bokdoong.com/app/';

test('하위 노트 판정: 읽은 목록 안에 상위가 있으면 하위, 상위가 없으면(휴지통·못 읽음) 최상위', () => {
  const notes = [note(1), note(2, 1), note(3, 2), note(4, 99)];
  assert.deepEqual(notes.map(n => isSubnote(n, notes)), [false, true, true, false]);
  assert.deepEqual(listedNotes(notes).map(n => n.id), [id(1), id(4)]);
  assert.equal(parentIdOf({parent_note_id: 'x'}), '');
  assert.equal(parentIdOf({}), '');
  const plain = [note(1), note(2)];
  assert.equal(listedNotes(plain), plain, '하위 노트가 없으면 같은 배열 그대로');
});
test('순환 값이 와도 멈추고 최상위로 본다(서버가 막지만 화면은 안전하게)', () => {
  const loop = [note(1, 2), note(2, 1)];
  assert.deepEqual(loop.map(n => isSubnote(n, loop)), [false, false]);
  assert.deepEqual(pathOf(loop, id(1)).map(p => p.id), [id(2)]);
  const self = [note(1, 1)];
  assert.equal(isSubnote(self[0], self), false);
  assert.deepEqual(childrenOf(self, id(1)), []);
});
test('하위 노트 목록은 만든 순서, 경로는 맨 위부터 바로 위까지, 못 읽는 상위에서 멈춘다', () => {
  const notes = [note(1), note(3, 1), note(2, 1), note(4, 3), note(5, 99)];
  assert.deepEqual(childrenOf(notes, id(1)).map(n => n.id), [id(2), id(3)]);
  assert.deepEqual(pathOf(notes, id(4)).map(p => p.title), ['노트1', '노트3']);
  assert.deepEqual(pathOf(notes, id(1)), []);
  assert.deepEqual(pathOf(notes, id(5)), []);
  assert.deepEqual(pathOf(notes, id(4), {titleOf: n => (n.id === id(1) ? '' : '글')}).map(p => p.title), ['제목 없음', '글']);
});
test('새 하위 노트 재료: 기본 이름, 상위 노트의 폴더를 이어받는다', () => {
  const folder = 'a7100000-0000-4000-8000-000000000001';
  const made = newSubnote(note(1, null, {metadata: {folder_id: folder, folder: ' 회의 '}}));
  assert.deepEqual(made, {parent_note_id: id(1), title: SUBNOTE_TITLE, raw_text: SUBNOTE_TITLE, folder: {id: folder, name: '회의'}});
  assert.equal(newSubnote(note(1)).folder, undefined);
  assert.equal(newSubnote(note(1, null, {metadata: {folder_id: 'x', folder: '가'}})).folder, undefined);
});
test('하위 노트 줄: 보통 링크 하나(편집기 링크 규칙 통과), 저장된 글에 넣어도 그대로 남는다', () => {
  const line = subnoteLine(id(2), '회의 결과', BASE);
  const href = line.content[0].marks[0].attrs.href;
  assert.equal(href, noteLinkHref(id(2), BASE));
  assert.equal(safeHref(href), href);
  assert.equal(noteLinkId(href), id(2));
  const saved = cleanDoc({v: 'ed1', doc: {type: 'doc', content: [line]}});
  assert.equal(saved.doc.content[0].content[0].marks[0].attrs.href, href);
  assert.equal(subnoteLine(id(2), '', 'file:///x'), null);
});
test('제목 맞추기: 하위 노트로 가는 링크 글자만 지금 제목으로, 다른 링크·글은 그대로', () => {
  const doc = {v: 'ed1', doc: {type: 'doc', content: [
    subnoteLine(id(2), '옛 제목', BASE),
    subnoteLine(id(3), '다른 노트', BASE),
    {type: 'paragraph', content: [{type: 'text', text: '보통 링크', marks: [{type: 'link', attrs: {href: 'https://example.com/'}}]}]},
    {type: 'bullet_list', content: [{type: 'list_item', content: [subnoteLine(id(2), '옛 제목', BASE)]}]}]}};
  const titles = {[id(2)]: '새 제목', [id(3)]: '다른 노트'};
  const out = syncSubnoteTitles(doc, [id(2)], key => titles[key]);
  assert.equal(out.changed, 2);
  assert.equal(out.doc.doc.content[0].content[0].text, '새 제목');
  assert.equal(out.doc.doc.content[1].content[0].text, '다른 노트');
  assert.equal(out.doc.doc.content[2].content[0].text, '보통 링크');
  assert.equal(out.doc.doc.content[3].content[0].content[0].content[0].text, '새 제목');
  assert.equal(doc.doc.content[0].content[0].text, '옛 제목', '원본은 바꾸지 않는다');
  const same = syncSubnoteTitles(out.doc, [id(2)], key => titles[key]);
  assert.equal(same.changed, 0);assert.equal(same.doc, out.doc);
  assert.equal(syncSubnoteTitles(null, [id(2)], () => 'x').changed, 0);
  assert.equal(syncSubnoteTitles(doc, [], () => 'x').changed, 0);
});

import {subnoteErrorText, SUBNOTE_FAIL} from '../app/note-subnote-model.mjs';
test('서버 하위 노트 오류 이름은 코드별 일상어 안내로(영어 원문이 화면에 뜨지 않음)', () => {
  assert.equal(subnoteErrorText({message: 'NOTE_PARENT_DEPTH: too many levels'}), '하위 노트는 세 단계까지만 만들 수 있어요.');
  assert.equal(subnoteErrorText({message: 'NOTE_PARENT_CYCLE: a note cannot sit under its own sub-note'}), '상위 노트를 자기 하위 노트 아래로 옮길 수 없어요.');
  assert.equal(subnoteErrorText({message: 'NOTE_PARENT_INVALID: parent must be a live note in the same workspace'}), '상위 노트를 찾지 못했어요. 휴지통에 있거나 삭제됐을 수 있어요.');
  assert.equal(subnoteErrorText({message: 'NOTE_PARENT_KIND: only notes can be sub-notes'}), '노트에만 하위 노트를 만들 수 있어요.');
  assert.equal(subnoteErrorText({serverCode: 'note_parent_depth', message: ''}), '하위 노트는 세 단계까지만 만들 수 있어요.');
});
test('그 밖의 오류: 한글 안내는 그대로, 영어 코드·빈 값은 공통 안내', () => {
  assert.equal(subnoteErrorText({message: '네트워크 연결을 확인한 뒤 다시 시도해 주세요.'}), '네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
  for (const e of [{message: 'duplicate key value violates unique constraint'}, {message: '23514'}, {}, null, undefined]) assert.equal(subnoteErrorText(e), SUBNOTE_FAIL);
  assert.equal(subnoteErrorText({message: 'x'}, '다른 안내'), '다른 안내');
});

test('NT3 세 단계: 맨 위·하위에는 [하위 노트]를 더 만들 수 있고, 세 단계째에는 없다', () => {
  const notes = [note(1), note(2, 1), note(3, 2), note(4)];
  assert.equal(SUBNOTE_DEPTH, 3);
  assert.deepEqual(notes.map(n => depthOf(notes, n.id)), [1, 2, 3, 1]);
  assert.deepEqual(notes.map(n => canAddSubnote(notes, n.id)), [true, true, false, true]);
  assert.equal(subnoteErrorText({message: 'NOTE_PARENT_DEPTH: sub-notes go 3 levels deep at most'}), '하위 노트는 세 단계까지만 만들 수 있어요.');
  const sql = readFileSync(new URL('../supabase/migrations/20261209170000_note_subnote_depth3.sql', import.meta.url), 'utf8');
  assert.match(sql, new RegExp(`v_above >= ${SUBNOTE_DEPTH} then`)); assert.match(sql, new RegExp(`v_above \\+ 1 \\+ v_height > ${SUBNOTE_DEPTH} then`));
});
test('NT3 휴지통: 한 노트와 그 아래 모든 하위 노트 id(자기 포함, 다른 가지 제외, 순환에도 멈춤)', () => {
  const notes = [note(1), note(2, 1), note(3, 2), note(4, 1), note(5)];
  assert.deepEqual(subtreeIds(notes, id(1)).sort(), [id(1), id(2), id(3), id(4)].sort());
  assert.deepEqual(subtreeIds(notes, id(2)).sort(), [id(2), id(3)].sort());
  assert.deepEqual(subtreeIds(notes, id(5)), [id(5)]);
  assert.deepEqual(subtreeIds([note(1, 2), note(2, 1)], id(1)).sort(), [id(1), id(2)].sort());
  assert.deepEqual(subtreeIds(notes, ''), []);
});
// 기록 넣기 01(요청 #4980): 하위 노트 자리 맞추기는 하위 노트 블록만 옮기고, 넣은 기록과 본문을 감싸는 값(g)은 건드리지 않는다.
test('placeSubnotes: 넣은 기록은 제자리에 그대로', () => {
  const line = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
  const embed = n => ({type: 'record_embed', attrs: {kind: 'note', id: id(n)}});
  // 넣은 기록이 하위 노트와 같은 노트를 가리켜도(2) 하위 노트 블록으로 바꾸거나 그 자리를 대신하지 않는다.
  const value = {v: 'ed1', g: 2, doc: {type: 'doc', content: [line('앞'), embed(2), {type: 'toggle', content: [line('접기'), embed(9)]}, line('뒤')]}};
  const kids = childrenOf([note(1), note(2, 1)], id(1)), got = placeSubnotes(value, kids);
  assert.deepEqual(got.value, {...value, doc: {type: 'doc', content: [...value.doc.content, {type: 'subnote', attrs: {id: id(2)}}]}});
  const only = {v: 'ed1', doc: {type: 'doc', content: [embed(2)]}};
  assert.equal(placeSubnotes(only, []).value, only);
});

// 요청 5426: 폴더 개수를 세는 노트는 한 곳(folderNotes)에서 고른다 — 노트 [폴더] 목록·보드·노트 고르기 창이 같은 수를 보인다.
test('folderNotes: 하위 노트와 저장한 글에만 두는 글은 세지 않고, 찾는 중에는 전부', () => {
  const notes = [note(1), note(2, 1), note(3), note(4)], savedOnly = n => n.id === id(4);
  assert.deepEqual(folderNotes(notes, {savedOnly}).map(n => n.id), [id(1), id(3)]);
  assert.deepEqual(folderNotes(notes).map(n => n.id), [id(1), id(3), id(4)]);
  assert.equal(folderNotes(notes, {savedOnly, searching: true}), notes);
  assert.equal(folderNotes(notes, {parents: false}), notes);
  assert.deepEqual(folderNotes(null), []);
});
