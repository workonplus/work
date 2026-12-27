// V90-BR1 사업 보고 서식 저장(이슈 3757): app/meeting-doc.mjs — 서식 문서는 글자와 맞을 때만 쓰고, 서식 없는 글은 서식 문서를 저장하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DOC_COLUMN, lettersOf, keptDoc, liveDoc, docPatch, sameJson} from '../app/meeting-doc.mjs';
import {lettersToDoc} from '../app/ed-markdown-out.mjs';

const P = (text, marks, attrs) => ({type: 'paragraph', ...(attrs ? {attrs} : {}), ...(text ? {content: [{type: 'text', text, ...(marks ? {marks} : {})}]} : {})});
const ed = (...content) => ({v: 'ed1', doc: {type: 'doc', content}});
const cell = (...content) => ({type: 'table_cell', content});
// 칸 안 굵은 제목 + 번호 줄 여러 개, 옆 칸 [합성] 줄, 그 뒤 빈 줄과 끝 줄.
const TABLE = ed({type: 'table', content: [{type: 'table_row', content: [cell(P('합성 안건', [{type: 'strong'}]), P('1. 첫째'), P('2. 둘째')), cell(P('[합성] 알림'))]}]}, P(''), P('끝 줄'));

test('the old letters path loses the table cell lines (the cause): one row, marks escaped, blank as &nbsp;', () => {
  const out = lettersOf(TABLE);
  assert.match(out, /\| \*\*합성 안건\*\* 1\\?\. 첫째 2\\?\. 둘째 \|/);
  assert.match(out, /&nbsp;/);
  assert.match(out, /\\\[합성\\\]/);
});

test('keptDoc: plain paragraphs (and blank lines) store no saved form; any format does', () => {
  for (const text of ['', '한 줄', '첫 줄\n둘째 줄\n\n\n다음 덩어리']) assert.equal(keptDoc(lettersToDoc(text)), null, text);
  assert.equal(keptDoc(ed(P('가'), P(''), P('나'))), null);
  assert.equal(keptDoc(ed(P('작은 글', null, {style: 'body3'}))).v, 'ed1');
  assert.equal(keptDoc(ed(P('가운데', null, {style: 'body2', align: 'center'}))).v, 'ed1');
  assert.equal(keptDoc(ed(P('굵게', [{type: 'strong'}]))).v, 'ed1');
  assert.equal(keptDoc(TABLE).v, 'ed1');
  assert.equal(keptDoc(null), null);
  assert.equal(keptDoc({v: 'ed1'}), null);
});

test('liveDoc: the saved form only while the stored letters are what it writes', () => {
  const doc = keptDoc(TABLE), text = lettersOf(doc);
  assert.deepEqual(liveDoc({transcript_text: text, transcript_doc: doc}, 'transcript_text'), doc);
  assert.deepEqual(liveDoc({transcript_text: text.replace(/\n/g, '\r\n'), transcript_doc: doc}, 'transcript_text'), doc);
  // 글자만 바뀐 기록(전사 붙이기·합치기 되돌리기·파일 글 붙이기): 글자를 읽는다.
  assert.equal(liveDoc({transcript_text: text + '\n\n전사 붙인 줄', transcript_doc: doc}, 'transcript_text'), null);
  assert.equal(liveDoc({notes: text, notes_doc: doc}, 'transcript_text'), null);
  assert.deepEqual(liveDoc({notes: text, notes_doc: doc}, 'notes'), doc);
  assert.equal(liveDoc({transcript_text: text}, 'transcript_text'), null); // 칸이 없는 서버·옛 기록
  assert.equal(liveDoc(null, 'transcript_text'), null);
  assert.deepEqual(DOC_COLUMN, {transcript_text: 'transcript_doc', notes: 'notes_doc'});
});

test('docPatch: send the column only with a format to store or a stored one to clear', () => {
  assert.deepEqual(docPatch(null, 'transcript_text', TABLE), {transcript_doc: keptDoc(TABLE)});
  assert.deepEqual(docPatch(null, 'transcript_text', lettersToDoc('글자만')), {}); // 새 기록·칸 없는 서버: 보내지 않음
  assert.deepEqual(docPatch({transcript_doc: null}, 'transcript_text', lettersToDoc('글자만')), {});
  assert.deepEqual(docPatch({transcript_doc: keptDoc(TABLE)}, 'transcript_text', lettersToDoc('글자만')), {transcript_doc: null});
  assert.deepEqual(docPatch({notes_doc: keptDoc(TABLE)}, 'notes', null), {notes_doc: null});
  assert.deepEqual(docPatch({}, 'title', TABLE), {});
});

test('sameJson ignores key order (jsonb) and nothing else', () => {
  assert.ok(sameJson({v: 'ed1', doc: {type: 'doc', content: [1]}}, {doc: {content: [1], type: 'doc'}, v: 'ed1'}));
  assert.ok(!sameJson({a: [1, 2]}, {a: [2, 1]}));
  assert.ok(sameJson(null, undefined));
  assert.ok(sameJson('가', '가'));
});

test('the 사업 보고 screens keep the saved form with the letters (create, edit, view)', () => {
  const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  const team = read('app/team.js'), mrd = read('app/meeting-round-detail.js'), write = read('app/record-text-write.js'), loader = read('app/view-loader.js');
  assert.match(team, /transcript_text:transcript,\.\.\.docPatch\(null,'transcript_text',transcriptDoc\)/); // 서식 문서도 [저장]을 누른 순간의 것(그 뒤 닫고 새로 연 창의 칸을 읽지 않게)
  assert.match(team, /transcriptDoc=recordDocOf\(\$\('#meetingTranscript'\)\),notesDoc=recordDocOf\(\$\('#meetingNotes'\)\)/);
  assert.match(mrd, /setRecordDoc\(document\.querySelector\('#mrdEditTranscript'\),\{text:mrdCurrent\.transcript_text\?\?'',doc:liveDoc\(mrdCurrent,'transcript_text'\)\}\)/);
  assert.match(mrd, /docPatch\(mrdCurrent,'transcript_text',recordDocOf\(document\.querySelector\('#mrdEditTranscript'\)\)\)/);
  assert.match(mrd, /paintRecordText\(document\.querySelector\('#mrdResult'\),text,\{isCurrent:same,doc:liveDoc\(m,'transcript_text'\)\}\)/);
  assert.match(mrd, /paintRecordText\(document\.querySelector\('#mrdSpecial'\),special,\{isCurrent:\(\)=>mrdCurrent\?\.id===m\.id,doc:special\?liveDoc\(m,'notes'\):null\}\)/);
  assert.match(mrd, /sameJson\(row\[k\],v\)/);
  assert.match(write, /createDocEditor\(\{host: field\.host/);
  assert.match(loader, /meetings:\[[^\]]*'\.\/ed-doc\.css'/); // 보기 화면이 서식 문서를 그릴 때 모양이 늦게 붙지 않게
});
