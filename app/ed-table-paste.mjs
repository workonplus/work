// NOTE-표붙여넣기 (요청 4526): pasted letters that hold a table become the editor's own table.
//   ① a markdown table (a head line, a `|---|` line, rows) — also the shapes the strict reader (markdown-it) lets go as letters:
//      a `:--:` or `|-|` line, a `|---|` line with more or fewer columns than the head line, rows kept apart by blank lines
//      (a phone's copy), a line of text right after the last row (it stays text, not a row of the table).
//   ② a table whose columns are tabs (a copy from a spreadsheet or from a table drawn in a chat screen): two or more lines in a row.
// Nothing inside a code fence (``` or ~~~) is read. A table too big to keep whole stays letters (never cut).
// Pure helpers (no editor, no DOM, nothing loaded): the editor (ed-editor.js) calls them on a paste from outside.
// The meal paste reader (repeat-meal-paste.mjs) is not reused: it reads named number columns and strips the marks in a cell,
// while a note keeps every column and its bold and links.
import {cleanDoc, DEFAULT_BODY} from './ed-schema.mjs';
import {markdownToDoc} from './ed-markdown.mjs';

// One paste: the cells of all its tables together, and one table's columns. More than this stays letters.
export const PASTE_TABLE_MAX = Object.freeze({cells: 2000, cols: 20});

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const blank = line => !/\S/.test(line ?? '');
const DEEP = /^(?: {4}|\t)/;

// The cells of one markdown table line, as written ("\|" is a letter of the cell). null when the line has no column bar.
export function rowCells(line) {
  const s = String(line ?? '').trim();
  const cells = [];
  let cell = '', bars = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) { cell += c + s[++i]; continue; }
    if (c === '|') { cells.push(cell); cell = ''; bars++; continue; }
    cell += c;
  }
  if (!bars) return null;
  cells.push(cell);
  if (!cells[0].trim()) cells.shift();
  if (cells.length && !cells[cells.length - 1].trim()) cells.pop();
  return cells.map(v => v.trim());
}
const isSep = line => SEP.test(line ?? '') && String(line).includes('|') && !blank(line);
const isRow = line => !blank(line) && !!rowCells(line);
const alignMark = cell => { const s = String(cell ?? '').trim(); return s.startsWith(':') ? (s.endsWith(':') ? ':---:' : ':---') : (s.endsWith(':') ? '---:' : '---'); };

// text → {parts, tables, big}. parts: {kind:'md', lines} (markdown letters, their tables tidied for the strict reader),
// {kind:'tsv', rows} (a tab table), {kind:'letters', lines} (a table too big: its letters as they are).
// tables: how many tables will be made; big: how many were too big.
export function pasteParts(text, {max = PASTE_TABLE_MAX} = {}) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const parts = [];
  let cur = null, tables = 0, big = 0, cells = 0, fence = null;
  const md = () => (cur ||= (parts.push({kind: 'md', lines: []}), parts[parts.length - 1])).lines;
  const fits = (rows, cols) => cols <= max.cols && cells + rows * cols <= max.cells;
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    const f = FENCE.exec(line);
    if (f && (!fence || (f[1][0] === fence[0] && f[1].length >= fence.length))) { fence = fence ? null : f[1]; md().push(line); i++; continue; }
    if (fence) { md().push(line); i++; continue; }
    // ① a markdown table: a head line, then its `|---|` line (right after, or after one blank line: a copy with every line apart).
    if (isRow(line) && !isSep(line) && !DEEP.test(line)) {
      const loose = blank(lines[i + 1]) && isSep(lines[i + 2]);
      const sepAt = isSep(lines[i + 1]) ? i + 1 : loose ? i + 2 : -1;
      if (sepAt > 0) {
        const head = rowCells(line), marks = rowCells(lines[sepAt]) || [];
        const rows = [];
        let j = sepAt + 1;
        for (; j < lines.length; j++) {
          if (loose && blank(lines[j]) && isRow(lines[j + 1]) && !FENCE.test(lines[j + 1])) continue;
          if (!isRow(lines[j]) || FENCE.test(lines[j])) break;
          rows.push(lines[j]);
        }
        const indent = /^\s*/.exec(line)[0];
        // A row with more cells than the head row: the head gets empty cells, so no typed cell is lost.
        const cols = Math.max(head.length, ...rows.map(r => rowCells(r).length)), more = cols - head.length;
        if (fits(rows.length + 1, cols)) {
          const out = md();
          if (out.length && !blank(out[out.length - 1])) out.push('');
          const bar = row => { const s = row.trim(); return indent + (s.startsWith('|') ? s : '| ' + s); };
          out.push(more ? indent + '| ' + [...head, ...Array(more).fill('')].join(' | ') + ' |' : bar(line), indent + '| ' + Array.from({length: cols}, (_, k) => alignMark(marks[k])).join(' | ') + ' |', ...rows.map(bar));
          if (j < lines.length && !blank(lines[j])) out.push('');
          tables++; cells += (rows.length + 1) * cols;
        } else {
          cur = null; big++;
          parts.push({kind: 'letters', lines: lines.slice(i, j).filter(l => !blank(l))});
        }
        i = j; continue;
      }
    }
    // ② a tab table: two or more lines in a row with a tab in them (a first line starting with a tab is an indent, not a table).
    if (line.includes('\t') && !line.startsWith('\t') && !blank(line)) {
      let j = i + 1;
      while (j < lines.length && lines[j].includes('\t') && !blank(lines[j]) && !FENCE.test(lines[j])) j++;
      if (j - i >= 2) {
        const rows = lines.slice(i, j).map(l => l.split('\t').map(v => v.trim()));
        const cols = Math.max(...rows.map(r => r.length));
        cur = null;
        if (fits(rows.length, cols)) {
          parts.push({kind: 'tsv', rows: rows.map(r => [...r, ...Array(cols - r.length).fill('')])});
          tables++; cells += rows.length * cols;
        } else { big++; parts.push({kind: 'letters', lines: lines.slice(i, j)}); }
        i = j; continue;
      }
    }
    md().push(line); i++;
  }
  return {parts, tables, big};
}

// The letters hold a table this file makes (or one too big, to say so).
export function hasPasteTable(text) {
  const s = String(text ?? '');
  if (!s.includes('|') && !s.includes('\t')) return false;
  const {tables, big} = pasteParts(s);
  return tables + big > 0;
}

const para = text => ({type: 'paragraph', attrs: {style: DEFAULT_BODY}, content: text ? [{type: 'text', text}] : []});
const edgeTrim = list => { const out = [...list]; while (out.length && blank(out[0])) out.shift(); while (out.length && blank(out[out.length - 1])) out.pop(); return out; };
const cellNode = (type, text) => ({type, content: [para(text)]});
const tsvTable = rows => ({type: 'table', content: rows.map((row, r) => ({type: 'table_row', content: row.map(cell => cellNode(r ? 'table_cell' : 'table_header', cell))}))});
// Inside a table cell no table is made: each row is one line of letters, "칸 | 칸" (the shape a table has as plain letters).
const inlineOf = cell => { const out = []; for (const block of cell.content || []) { if (out.length && (block.content || []).length) out.push({type: 'text', text: ' '}); out.push(...(block.content || [])); } return out; };
function rowLines(table) {
  return (table.content || []).map(row => {
    const inline = [];
    (row.content || []).forEach((cell, i) => { if (i) inline.push({type: 'text', text: ' | '}); inline.push(...inlineOf(cell)); });
    return {type: 'paragraph', attrs: {style: DEFAULT_BODY}, content: inline};
  });
}
const flatten = nodes => (nodes || []).flatMap(n => n?.type === 'table' ? rowLines(n) : n?.content && n.type !== 'code_block' ? [{...n, content: flatten(n.content)}] : [n]);

// The pasted letters → the saved form. looks(text): note-markdown.mjs looksLikeMarkdown (passed in). The letters around a table
// are read as markdown only when they look like markdown or the paste has a markdown table; around a tab table alone they stay
// as typed (one paragraph per line). inTable: the paste lands in a table cell.
// Returns {value: {v:'ed1', doc} | null, tables, big}.
export function pastedToDoc(markdownIt, text, {looks = () => false, inTable = false} = {}) {
  const {parts, tables, big} = pasteParts(text);
  const mdTables = parts.some(p => p.kind === 'md') && tables > parts.filter(p => p.kind === 'tsv').length;
  const asMarkdown = mdTables || looks(parts.filter(p => p.kind === 'md').map(p => p.lines.join('\n')).join('\n'));
  const split = parts.length > 1;
  let content = [];
  for (const part of parts) {
    if (part.kind === 'tsv') content.push(tsvTable(part.rows));
    else if (part.kind === 'letters') content.push(...part.lines.map(para));
    else {
      const lines = split ? edgeTrim(part.lines) : part.lines;
      if (!lines.length) continue;
      if (asMarkdown) content.push(...(markdownToDoc(markdownIt, lines.join('\n'))?.doc?.content || []));
      else content.push(...lines.map(para));
    }
  }
  if (inTable) content = flatten(content);
  return {value: cleanDoc({type: 'doc', content}), tables: inTable ? 0 : tables, big};
}
