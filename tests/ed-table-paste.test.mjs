// NOTE-표붙여넣기 (요청 4526): pasted letters that hold a table → the editor's own table (ed-table-paste.mjs). Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from '../app/markdown-lib/markdown-it-15.0.2/markdown-it.esm.min.mjs';
import {safeHref} from '../app/ed-schema.mjs';
import {looksLikeMarkdown} from '../app/note-markdown.mjs';
import {toPlain} from '../app/ed-text.mjs';
import {rowCells, pasteParts, hasPasteTable, pastedToDoc, PASTE_TABLE_MAX} from '../app/ed-table-paste.mjs';

// The same reader the editor loads (ed-editor.js loadMarkdownIt).
const md = new MarkdownIt({html: false, linkify: true, breaks: true, typographer: false});
md.linkify.set({fuzzyEmail: false});
md.validateLink = url => !!safeHref(url);

const doc = (text, opts) => pastedToDoc(md, text, {looks: looksLikeMarkdown, ...opts});
const blocks = (text, opts) => doc(text, opts).value.doc.content;
const kinds = (text, opts) => blocks(text, opts).map(n => n.type);
const lettersOf = n => n.type === 'text' ? n.text : n.type === 'hard_break' ? '\n' : (n.content || []).map(lettersOf).join('');
const grid = table => table.content.map(row => row.content.map(lettersOf));
const cellTypes = table => table.content.map(row => row.content.map(c => c.type));

test('rowCells: the cells of one line; "\\|" stays a letter of its cell; no bar = not a row', () => {
  assert.deepEqual(rowCells('| 가 | 나 |'), ['가', '나']);
  assert.deepEqual(rowCells('가 | 나'), ['가', '나']);
  assert.deepEqual(rowCells('| 가 \\| 나 | 다 |'), ['가 \\| 나', '다']);
  assert.deepEqual(rowCells('| 가 |  | 다 |'), ['가', '', '다']);
  assert.equal(rowCells('글만 있는 줄'), null);
  assert.equal(rowCells('가 \\| 나'), null);
});

test('a markdown table becomes a table: head row, rows, the text before and after stays text', () => {
  const got = blocks('표 앞 글\n| 계열 | 주체 |\n|---|---|\n| 가 | 1 |\n| 나 | 2 |\n표 뒤 글');
  assert.deepEqual(got.map(n => n.type), ['paragraph', 'table', 'paragraph']);
  assert.equal(lettersOf(got[0]), '표 앞 글');
  assert.deepEqual(grid(got[1]), [['계열', '주체'], ['가', '1'], ['나', '2']]);
  assert.deepEqual(cellTypes(got[1]), [['table_header', 'table_header'], ['table_cell', 'table_cell'], ['table_cell', 'table_cell']]);
  assert.equal(lettersOf(got[2]), '표 뒤 글');
});

test('alignment marks (:--: and --:) are read, with one or two dashes too (the strict signs miss them)', () => {
  const text = '| 왼 | 가운데 | 오른 |\n|:--|:--:|--:|\n| a | b | c |';
  assert.equal(looksLikeMarkdown(text), false);
  assert.equal(hasPasteTable(text), true);
  const [table] = blocks(text);
  assert.equal(table.type, 'table');
  assert.deepEqual(table.content[1].content.map(c => c.content[0].attrs.align || 'left'), ['left', 'center', 'right']);
  assert.deepEqual(kinds('| 가 | 나 |\n|-|-|\n| 1 | 2 |'), ['table']);
});

test('a cell keeps "\\|" as a letter, bold and a link', () => {
  const [table] = blocks('| 이름 | 설명 |\n|---|---|\n| 가 \\| 나 | **굵게** 와 [글](https://ok.example/) |');
  assert.equal(lettersOf(table.content[1].content[0]), '가 | 나');
  const inline = table.content[1].content[1].content[0].content;
  assert.deepEqual(inline.find(n => n.text === '굵게').marks, [{type: 'strong'}]);
  assert.equal(inline.find(n => n.text === '글').marks[0].attrs.href, 'https://ok.example/');
});

test('rows with fewer or more cells than the head row: every row gets the widest row\'s columns, no typed cell is lost', () => {
  const [table] = blocks('| 가 | 나 | 다 |\n|---|---|---|\n| 1 |\n| 1 | 2 | 3 | 4 |');
  assert.deepEqual(grid(table), [['가', '나', '다', ''], ['1', '', '', ''], ['1', '2', '3', '4']]);
});

test('a |---| line with a different column count than the head line still makes the table (the strict reader lets it go)', () => {
  assert.deepEqual(grid(blocks('| 가 | 나 | 다 |\n|---|---|\n| 1 | 2 | 3 |')[0]), [['가', '나', '다'], ['1', '2', '3']]);
  assert.deepEqual(grid(blocks('| 가 | 나 |\n|---|---|---|\n| 1 | 2 |')[0]), [['가', '나'], ['1', '2']]);
});

test('rows kept apart by blank lines (a copy with every line apart) are one table', () => {
  const got = blocks('| 가 | 나 |\n\n|---|---|\n\n| 1 | 2 |\n\n| 3 | 4 |\n\n뒤 글');
  assert.deepEqual(got.map(n => n.type), ['table', 'paragraph']);
  assert.deepEqual(grid(got[0]), [['가', '나'], ['1', '2'], ['3', '4']]);
});

test('several tables with text between them', () => {
  const got = blocks('| 가 | 나 |\n|---|---|\n| 1 | 2 |\n\n사이 글\n\n| 다 | 라 |\n|---|---|\n| 3 | 4 |');
  assert.deepEqual(got.map(n => n.type), ['table', 'paragraph', 'table']);
  assert.deepEqual(grid(got[2]), [['다', '라'], ['3', '4']]);
});

test('a table inside a code fence is not changed', () => {
  const text = '```\n| 가 | 나 |\n|:-:|:-:|\n| 1 | 2 |\n```';
  assert.equal(hasPasteTable(text), false);
  const got = blocks(text);
  assert.deepEqual(got.map(n => n.type), ['code_block']);
  assert.equal(lettersOf(got[0]), '| 가 | 나 |\n|:-:|:-:|\n| 1 | 2 |');
  assert.equal(hasPasteTable('~~~\n가\t나\n1\t2\n~~~'), false);
});

test('a tab table (a spreadsheet copy) becomes a table; the lines around it stay as typed, nothing read as markdown', () => {
  const got = blocks('1. 앞 줄\n- 둘째 줄\n이름\t수량\t값\n가\t1\t10\n나\t2\n끝 줄');
  assert.deepEqual(got.map(n => n.type), ['paragraph', 'paragraph', 'table', 'paragraph']);
  assert.equal(lettersOf(got[0]), '1. 앞 줄');
  assert.deepEqual(grid(got[2]), [['이름', '수량', '값'], ['가', '1', '10'], ['나', '2', '']]);
  assert.deepEqual(cellTypes(got[2])[0], ['table_header', 'table_header', 'table_header']);
  // Cells are letters as they are: signs in a tab table are not read as format.
  assert.equal(lettersOf(blocks('가\t**나**\n1\t[2](x)')[0].content[0].content[1]), '**나**');
});

test('one line with a tab, or lines starting with a tab (an indent), are not a table', () => {
  assert.equal(hasPasteTable('이름\t값'), false);
  assert.equal(hasPasteTable('\t들여 쓴 줄\n\t둘째 줄'), false);
  assert.equal(hasPasteTable('글만 있는 줄\n둘째 줄'), false);
  assert.equal(hasPasteTable('가 | 나 라고 쓴 글\n다음 줄'), false);
});

test('headings, bold and lists beside a table convert too; "#글자" without a space stays letters', () => {
  const got = blocks('# 제목\n\n**굵게** 글\n\n- 하나\n- 둘\n\n#태그아님\n\n| 가 | 나 |\n|:-:|:-:|\n| 1 | 2 |');
  assert.deepEqual(got.map(n => n.type), ['heading', 'paragraph', 'bullet_list', 'paragraph', 'table']);
  assert.equal(lettersOf(got[3]), '#태그아님');
});

test('in a table cell no table is made: each row is one line of letters, cells kept apart by " | "', () => {
  const got = blocks('앞 글\n| 가 | 나 |\n|---|---|\n| **1** | 2 |', {inTable: true});
  assert.deepEqual(got.map(n => n.type), ['paragraph', 'paragraph', 'paragraph']);
  assert.deepEqual(got.map(lettersOf), ['앞 글', '가 | 나', '1 | 2']);
  assert.equal(doc('가\t나\n1\t2', {inTable: true}).tables, 0);
  assert.equal(JSON.stringify(blocks('- 목록\n\n  | 가 | 나 |\n  |---|---|\n  | 1 | 2 |', {inTable: true})).includes('"table"'), false);
});

test('a table too big to keep whole stays letters, never cut; a smaller one beside it is still made', () => {
  const rows = Array.from({length: PASTE_TABLE_MAX.cells / 2 + 5}, (_, i) => `| ${i} | 값${i} |`);
  const big = ['| 번호 | 값 |', '|---|---|', ...rows].join('\n');
  const out = doc(big + '\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |');
  assert.equal(out.big, 1);
  assert.equal(out.tables, 1);
  const content = out.value.doc.content;
  assert.equal(content.filter(n => n.type === 'table').length, 1);
  assert.equal(content.filter(n => n.type === 'paragraph').length, rows.length + 2);
  assert.equal(lettersOf(content[rows.length + 1]), rows[rows.length - 1]);
  const wide = Array.from({length: PASTE_TABLE_MAX.cols + 1}, (_, i) => `c${i}`).join('\t');
  const tsv = doc(`${wide}\n${wide}`);
  assert.deepEqual([tsv.tables, tsv.big], [0, 1]);
  assert.equal(lettersOf(tsv.value.doc.content[0]), wide);
});

test('a table at the limit is whole: every row and cell is there after the saved form is cleaned', () => {
  const n = PASTE_TABLE_MAX.cells / 4 - 1;
  const text = ['| a | b | c | d |', '|---|---|---|---|', ...Array.from({length: n}, (_, i) => `| ${i} | x | y | z |`)].join('\n');
  const out = doc(text);
  assert.deepEqual([out.tables, out.big], [1, 0]);
  const table = out.value.doc.content[0];
  assert.equal(table.content.length, n + 1);
  assert.equal(lettersOf(table.content[n].content[0]), String(n - 1));
});

test('the same letters give the same parts; the table as plain letters reads "칸 | 칸"', () => {
  const text = '앞\n| 가 | 나 |\n|:--:|--:|\n| 1 | 2 |';
  assert.deepEqual(pasteParts(text), pasteParts(text));
  assert.equal(toPlain(doc(text).value), '앞\n\n가 | 나\n1 | 2');
});
