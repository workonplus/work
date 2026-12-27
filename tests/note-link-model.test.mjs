// S69-98 NOTE-에버노트 ⑧ 노트 연결 [[ ]]: 주소 만들기·알아보기·'[[' 찾기·고르기·가리키는 노트(app/note-link-model.mjs) + 연결 정적 확인.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {noteLinkHref, noteLinkId, linkTyping, pickNotes, docHrefs, linkedIds, backlinks, PICK_MAX} from '../app/note-link-model.mjs';
import {safeHref} from '../app/ed-schema.mjs';
import {caretSpot} from '../app/caret-pop.js';

const A = 'a6900000-0000-4000-8000-000000000001', B = 'a6900000-0000-4000-8000-000000000002', C = 'a6900000-0000-4000-8000-000000000003';
test('주소: 앱 주소 바탕의 보통 링크, 편집기 링크 규칙 통과, 노트 연결만 알아본다', () => {
  const href = noteLinkHref(A, 'https://work.bokdoong.com/app/?view=basket&kind=note#x');
  assert.equal(href, `https://work.bokdoong.com/app/?view=basket&note=${A}`);
  assert.equal(safeHref(href), href);
  assert.equal(noteLinkId(href), A);
  assert.equal(noteLinkId(`http://127.0.0.1:8123/app/?view=basket&note=${A.toUpperCase()}`), A);
  for (const bad of ['https://work.bokdoong.com/app/?view=basket&note=x', `https://work.bokdoong.com/other/?view=basket&note=${A}`, `https://work.bokdoong.com/app/?view=library&note=${A}`, 'javascript:alert(1)', '', null])
    assert.equal(noteLinkId(bad), '');
  assert.equal(noteLinkHref('x', 'https://a.b/app/'), '');
  assert.equal(noteLinkHref(A, 'file:///app/'), '');
});
test("'[[' 찾기: 커서 앞 [[찾는말(30자·줄바꿈·괄호 없이)", () => {
  assert.deepEqual(linkTyping('메모 [['), {query: '', length: 2});
  assert.deepEqual(linkTyping('메모 [[임금 교섭'), {query: '임금 교섭', length: 7});
  assert.equal(linkTyping('메모 [[a]] 뒤'), null);
  assert.equal(linkTyping('[[' + 'ㄱ'.repeat(31)), null);
  assert.equal(linkTyping('[한 개'), null);
});
test('고르기: 자기·잠긴 노트 제외, 제목으로 시작하는 것 먼저, 비면 최근 순, 최대 8', () => {
  const notes = [{id: A, title: '임금 교섭', updated_at: '2026-11-01'}, {id: B, title: '교섭 결과 임금', updated_at: '2026-11-03'}, {id: C, title: '비밀 임금', updated_at: '2026-11-04', lock: true},
    ...Array.from({length: 12}, (_, i) => ({id: 'n' + i, title: '노트 ' + i, updated_at: '2026-10-' + String(10 + i)}))];
  const hidden = n => !!n.lock;
  assert.deepEqual(pickNotes(notes, '임금', {self: 'zz', hidden}).map(x => x.id), [A, B]);
  assert.deepEqual(pickNotes(notes, '임 금', {self: A, hidden}).map(x => x.id), [B]);
  assert.equal(pickNotes(notes, '', {hidden}).length, PICK_MAX);
  assert.equal(pickNotes(notes, '', {hidden})[0].id, B);
});
test('가리키는 노트: doc 안 링크만 세고, 자기·잠긴 노트 제외', () => {
  const link = id => ({type: 'text', text: 't', marks: [{type: 'link', attrs: {href: noteLinkHref(id, 'https://x.y/app/')}}]});
  const doc = (...nodes) => ({v: 'ed1', doc: {type: 'doc', content: [{type: 'paragraph', content: nodes}]}});
  const notes = [
    {id: A, title: '가', doc: doc(link(B), link(B), {type: 'text', text: 'x', marks: [{type: 'link', attrs: {href: 'https://example.com'}}]}), updated_at: '2026-11-01'},
    {id: C, title: '다', doc: doc(link(B)), updated_at: '2026-11-05'},
    {id: 'locked', title: '잠김', doc: doc(link(B)), lock: true},
    {id: B, title: '나', doc: doc(link(B))},
  ];
  assert.equal(docHrefs(notes[0].doc).length, 3);
  assert.deepEqual(linkedIds(notes[0]), [B]);
  assert.deepEqual(backlinks(B, notes, {hidden: n => !!n.lock}), [{id: C, title: '다'}, {id: A, title: '가'}]);
  assert.deepEqual(backlinks(A, notes), []);
});
test('연결: 노트 편집기만 [[ 목록, 읽기 화면은 앱 안에서 열기, 가리키는 노트는 관련 칸 한 곳', () => {
  const ed = readFileSync(new URL('../app/ed-editor.js', import.meta.url), 'utf8');
  // #3284: 편집기와 함께 불러온다(늦게 불러오면 편집기가 뜬 뒤 친 '[['를 놓친다). 붙이는 것은 노트(noteLinks)에서만.
  assert.match(ed, /^import \{mountNoteLink\} from '\.\/ed-note-link\.js';$/m);
  assert.doesNotMatch(ed, /import\('\.\/ed-note-link\.js'\)/);
  assert.match(ed, /if \(noteLinks\) \{\n    noteLinkPart = mountNoteLink\(/);
  const notes = readFileSync(new URL('../app/basket-notes.js', import.meta.url), 'utf8');
  assert.match(notes, /noteLinks:linksFor\(id\), tasks:noteTaskProvider\(id, \{rt\}\),/); // S69-97: 노트 칸은 구글 할 일(tasks)도 함께 넘긴다
  assert.match(notes, /const target = noteLinkId\(a\.getAttribute\('href'\)\);\n    if \(!target\) \{/); // 노트 연결이 아니면 기록 주소(rec=)인지 본다(기록 넣기 06)
  assert.match(readFileSync(new URL('../app/note-related.js', import.meta.url), 'utf8'), /backlinks\(note\.id, notes, \{hidden, titleOf\}\)/);
  assert.doesNotMatch(readFileSync(new URL('../app/ed-note-link.js', import.meta.url), 'utf8'), /(?:local|session)Storag[e]|fetch\(/);
});
test('#4981 폰 자판: 전각 괄호도 [[, 목록은 커서가 자판에 가려도 보이는 범위 안', () => {
  assert.deepEqual(linkTyping('참고 ［［임금'), {query: '임금', length: 4});
  assert.equal(linkTyping('［임금'), null);
  const room = {top: 8, bottom: 512};
  assert.deepEqual(caretSpot({top: 100, bottom: 120}, room, 200), {top: 124, max: 388}); // 아래 자리가 넉넉하면 바로 아래
  assert.equal(caretSpot({top: 450, bottom: 470}, room, 200).top, 246); // 모자라면 위
  assert.equal(caretSpot({top: 700, bottom: 720}, room, 200).top, 312); // 커서 줄이 자판 뒤: 자판 바로 위
  const tall = caretSpot({top: 700, bottom: 720}, room, 900);
  assert.deepEqual([tall.top, tall.max], [8, 504]);
});
test('#4981 노트를 쓰는 큰 창은 모두 노트 연결 재료를 받는다(여는 곳이 안 주면 창이 스스로)', () => {
  const win = readFileSync(new URL('../app/note-window.js', import.meta.url), 'utf8');
  assert.match(win, /const supply = noteLinks \|\| windowNoteLinks\(\{rt\}\)/);
  assert.match(win, /const links = noteLinks \|\| windowNoteLinks\(\{\}\);/);
  assert.equal((win.match(/openEdWindow\(\{/g) || []).length, 2);
  assert.equal((win.match(/noteLinks: links/g) || []).length, 2);
});
