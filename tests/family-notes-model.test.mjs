// FAMILY-잊지말기 4단계 + S51-26 FAMILY-노트로: 홈 '잊지 말기' 칸 규칙(app/family-notes-model.mjs)과 [노트로] 규칙(app/family-note-send.mjs). 글은 지어낸 값.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanNotes, suggestions, metaLine, draftOf, decisionBody, openedFromPush, shortDay, noteLine, FIRM_LABEL, NOTE_SELECT} from '../app/family-notes-model.mjs';
import {listLine, addTopLines, addTopDoc, dropLine, defaultFolder, listNoteIn, newNoteTitle, nextTopOrder, isListNote, FAMILY_FOLDER} from '../app/family-note-send.mjs';
import {toPlain} from '../app/ed-text.mjs';
const id = n => `f0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const rows = [
  {id: id(1), kind: 'plan', body: '토요일에 산책\n가자고 함', said_when: '토요일', firmness: 'planned', origin: 'telegram', origin_day: '2026-11-05', status: 'new'},
  {id: id(2), kind: 'like', body: '소금빵 좋아함', firmness: 'firm', origin: 'call', origin_day: '2026-11-06', status: 'kept'},
  {id: id(3), kind: 'ask', body: '우유 사 오기', firmness: 'firm', origin: 'telegram', origin_day: '2026-11-01', status: 'tasked'},
  {id: 'not-a-uuid', kind: 'plan', body: 'x', status: 'new'},
  {id: id(5), kind: 'feelings', body: 'x', status: 'new'},
  {id: id(6), kind: 'gift', body: '   ', status: 'new'},
];
test('줄 다듬기: 모양이 틀린 줄은 버리고, 제어문자는 빈칸', () => {
  const n = cleanNotes(rows);
  assert.deepEqual(n.map(x => x.id), [id(1), id(2), id(3)]);
  assert.equal(n[0].body, '토요일에 산책 가자고 함');
  assert.equal(cleanNotes(null).length, 0);
  assert.doesNotMatch(NOTE_SELECT, /raw|text|transcript/);
});
test('제안과 한 줄 정보: 확정은 꼬리표 없음, 예정·확인만', () => {
  const n = cleanNotes(rows);
  assert.deepEqual(suggestions(n).map(x => x.id), [id(1)]);
  assert.equal(metaLine(n[0]), '말한 때: 토요일 · 텔레그램 · 11/5');
  assert.equal(shortDay('bad'), '');
  const d = draftOf(n[0], {today: '2026-11-05'}); // 요청 #4814(2026-12-20 사용자 결정): '말한 때'의 날짜를 읽어 창에 넘기고, 읽은 말은 메모에 되풀이하지 않는다.
  assert.deepEqual([d.title, d.memo, d.when.startDate, d.when.allDay], ['토요일에 산책 가자고 함', '', '2026-11-07', true]);
  assert.equal(FIRM_LABEL.firm, '');
  assert.equal(FIRM_LABEL.planned, '예정');
});
test('고치는 칸은 상태 칸뿐(제안으로 되돌리면 결정 시각을 비움)', () => {
  assert.deepEqual(Object.keys(decisionBody('kept', 't')).sort(), ['decided_at', 'status', 'updated_at']);
  assert.equal(decisionBody('new', 't').decided_at, null);
  assert.equal(decisionBody('deleted', 't'), null);
  assert.equal(openedFromPush('?view=home&family=1'), true);
  assert.equal(openedFromPush('?view=home'), false);
});
test('노트 한 줄 = 체크 목록 한 줄 ☐ 내용 (출처 날짜 · 말한 때)', () => {
  const n = cleanNotes(rows);
  assert.equal(noteLine(n[1]), '☐ 소금빵 좋아함 (통화 11/6)');
  assert.equal(noteLine(n[0]), '☐ 토요일에 산책 가자고 함 (텔레그램 11/5 · 말한 때: 토요일)');
  assert.equal(noteLine(n[2], true), '☑ 우유 사 오기 (텔레그램 11/1)');
  assert.equal([...noteLine({...n[1], body: '가'.repeat(400)})].length, 300);
});
test('300자를 넘는 긴 줄도 끝 꼬리(출처)는 남는다 — 줄이는 것은 내용이다', () => {
  const n = cleanNotes(rows);
  const long = noteLine({...n[0], body: '가'.repeat(400)}), list = listLine('나'.repeat(400), '소식 · 통화 · 12/2');
  assert.equal([...long].length, 300); assert.equal([...list].length, 300);
  assert.ok(long.endsWith('(텔레그램 11/5 · 말한 때: 토요일)'), long.slice(-40));
  assert.ok(list.endsWith('나 (소식 · 통화 · 12/2)'), list.slice(-40));
  assert.equal(listLine('지어낸\n일', '잊지 말기 12/1'), '☐ 지어낸 일 (잊지 말기 12/1)');
  assert.equal(listLine('  ', '꼬리'), '');
});
test('줄 더하기(LISTTOP): 새 줄은 맨 위, 기존 줄 차례는 그대로, 끝 빈 문단은 걷어 냄', () => {
  const one = addTopLines(null, ['☐ 가']);
  assert.equal(one.doc.content.length, 1);
  const two = addTopLines({v: 'ed1', doc: {type: 'doc', content: [...one.doc.content, {type: 'paragraph', attrs: {style: 'body2'}}]}}, ['☐ 나']);
  assert.equal(two.doc.content.length, 2);
  assert.equal(toPlain(two), '☐ 나\n\n☐ 가');
  assert.equal(addTopLines({bad: 1}, ['☐ 다']).doc.content.length, 1);
  assert.equal(toPlain(addTopLines(two, ['☐ 다'])), '☐ 다\n\n☐ 나\n\n☐ 가');
});
test('줄 더하기(LISTTOP): 맨 위 제목 문단이 있으면 그 아래, 아래 구역(구분선 뒤 등)은 그대로', () => {
  const p = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
  const h = text => ({type: 'heading', attrs: {level: 1}, content: [{type: 'text', text}]});
  const base = {v: 'ed1', doc: {type: 'doc', content: [h('제목'), p('☐ 예전'), {type: 'horizontal_rule'}, p('다른 구역')]}};
  const out = addTopLines(base, ['☐ 새']);
  assert.deepEqual(out.doc.content.map(n => n.type), ['heading', 'paragraph', 'paragraph', 'horizontal_rule', 'paragraph']);
  assert.deepEqual(out.doc.content.map(n => n.content?.[0]?.text), ['제목', '☐ 새', '☐ 예전', undefined, '다른 구역']);
});
test('글 더하기(LISTTOP): addTopDoc은 빈 문단을 빼고 맨 위에, 빈 글이면 null', () => {
  const p = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: text ? [{type: 'text', text} ] : []});
  const out = addTopDoc({v: 'ed1', doc: {type: 'doc', content: [p('예전')]}}, {v: 'ed1', doc: {type: 'doc', content: [p(''), p('새 가'), p('새 나')]}});
  assert.deepEqual(out.doc.content.map(n => n.content?.[0]?.text), ['새 가', '새 나', '예전']);
  assert.equal(addTopDoc(null, {v: 'ed1', doc: {type: 'doc', content: [p('')]}}), null);
});
test('줄 빼기: 같은 글이 두 번이면 맨 위(방금 더한) 것부터 뺀다', () => {
  const doc = addTopLines(addTopLines(null, ['☐ 같은 줄']), ['☐ 같은 줄']);
  const mid = addTopLines(doc, ['☐ 다른']);
  assert.equal(toPlain(dropLine(mid, '☐ 같은 줄')), '☐ 다른\n\n☐ 같은 줄');
});
test('폴더: 마지막으로 더한 잊지 말기 노트의 폴더, 없으면 가족(없으면 만듦)', () => {
  const folders = [{id: 'a', parent_id: null, name: '업무', sort_order: 0}, {id: 'b', parent_id: null, name: FAMILY_FOLDER, sort_order: 3}, {id: 'c', parent_id: 'a', name: '하위', sort_order: 0}];
  const lists = [{id: 'n1', metadata: {family_list: true, folder_id: 'c', folder: '하위'}}, {id: 'n2', metadata: {family_list: true, folder_id: 'b'}}, {id: 'x', metadata: {}}];
  assert.equal(defaultFolder(lists, folders).folder.id, 'c');
  assert.equal(defaultFolder([], folders).folder.id, 'b');
  assert.deepEqual(defaultFolder([], folders.slice(0, 1)), {folder: null, create: true});
  assert.deepEqual(defaultFolder(lists, folders, false), {folder: null, create: false});
  assert.equal(listNoteIn(lists, 'b', folders).id, 'n2');
  assert.equal(listNoteIn(lists, 'a', folders), null);
  assert.equal(listNoteIn([{id: 'o', metadata: {family_list: true}}], null, folders).id, 'o');
  assert.equal(isListNote(lists[2]), false);
  assert.equal(nextTopOrder(folders), 4);
  assert.equal(nextTopOrder([]), 0);
  assert.equal(newNoteTitle('  소금빵   좋아함 '), '소금빵 좋아함');
});

test('[이미 함] 되돌리기: 맨 위에서부터 같은 글 문단 하나만 빼고, 없으면 null', () => {
  const doc = addTopLines(null, ['☐ 가', '☑ 나', '☑ 나']);
  assert.deepEqual(dropLine(doc, '☑ 나').doc.content.map(p => p.content?.[0]?.text), ['☐ 가', '☑ 나']);
  assert.equal(dropLine(doc, '☑ 다'), null);
  assert.equal(dropLine(null, '☑ 나'), null);
  assert.equal(noteLine({body: '가', origin: 'call', day: '2026-11-06', saidWhen: ''}, true), '☑ 가 (통화 11/6)');
});

// REMIND-글만노트(2026-12-13): 편집기 서식(doc) 없이 글(raw_text)만 남은 줄 모으는 노트도 기억할 것 상자가 줄을 읽는다.
import {listDocOf as listDocOfPlain} from '../app/family-note-send.mjs';
import {remindLines as remindLinesPlain} from '../app/family-remind-model.mjs';
test('글만 남은 줄 모으는 노트도 줄 하나씩 읽는다', () => {
  const row = {doc: null, raw_text: '☐ 첫째 줄\n\n☐ 둘째 줄\n\n☐ 셋째 줄'};
  const lines = remindLinesPlain(listDocOfPlain(row)).map(l => l.text);
  assert.deepEqual(lines, ['☐ 첫째 줄', '☐ 둘째 줄', '☐ 셋째 줄']);
});
test('서식이 있으면 서식을 그대로 읽는다', () => {
  const doc = {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: '☐ 서식 줄'}]}]};
  const lines = remindLinesPlain(listDocOfPlain({doc, raw_text: '다른 글'})).map(l => l.text);
  assert.deepEqual(lines, ['☐ 서식 줄']);
});
test('노트가 없거나 비면 줄 없음', () => {
  assert.deepEqual(remindLinesPlain(listDocOfPlain(null)), []);
  assert.deepEqual(remindLinesPlain(listDocOfPlain({doc: null, raw_text: ''})), []);
});
