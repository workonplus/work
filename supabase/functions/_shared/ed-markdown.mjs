// Source of truth: app/ed-markdown.mjs.
// Deployment-local copy; the regression compares everything below this banner byte for byte.
// ED-통합편집기 ①a [서식으로 바꾸기]: markdown letters (an AI answer pasted as is) → the saved form's nodes (ed1), with no
// DOM. The caller passes a markdown-it instance (the one already vendored in app/markdown-lib, html off), so this file
// loads nothing. Headings 1–3 (4–6 become 3), bold·italic·strike·links (http(s)·mailto), lists with their start number,
// quotes, rules, tables with a head row, code as a code block (the letters stay). Images become "이미지: 설명 (주소)"
// letters (no outside photo is put in). Callout boxes "> [!NOTE]" become a quote starting with "참고:".
// IMG1: a paragraph that is only one photo of our own, `![설명](drive:<Drive 파일 ID>)` (the shape Claude writes for a note's own
// attachment), becomes a photo node (src drive:<id>, alt 설명) — the note screen fills it only from that note's attachments
// (note-body.js fillPhotos), so an id not attached stays an empty place. Any other address, or a photo with letters beside it, stays letters.
// Nothing is guessed when converting is not asked: the editor pastes the letters as they are (사용자 결정 3 가).
import {cleanDoc, safeHref, CHECK_MARKER, DEFAULT_BODY, FILE_SRC, LIMITS} from './ed-schema.mjs';

// One line that is only `![설명](drive:<id>)` (spaces around allowed). The read view uses it to know a note has such a photo.
export const DRIVE_PHOTO_LINE = /^[ \t]{0,3}!\[([^\]\n]*)\]\((drive:[A-Za-z0-9_-]{1,200})\)[ \t]*$/m;
export const hasDrivePhotoLine = text => DRIVE_PHOTO_LINE.test(String(text ?? ''));
// The photo node for a paragraph whose letters are only that one photo, else null. The paragraph's raw letters are read (not
// markdown-it's image token): the app's markdown-it lets only http(s)·mailto through as addresses, which stays as it is.
function drivePhoto(inline) {
  const raw = String(inline?.content ?? '').trim();
  const m = /^!\[([^\]\n]*)\]\((drive:[A-Za-z0-9_-]{1,200})\)$/.exec(raw);
  if (!m || !FILE_SRC.test(m[2])) return null;
  const alt = m[1].replace(/\\([\\`*_{}[\]()#+\-.!|>~<])/g, '$1').trim().slice(0, LIMITS.alt);
  return {type:'image', attrs:alt ? {src:m[2], alt} : {src:m[2]}};
}

export const CALLOUTS = {NOTE:'참고', TIP:'팁', IMPORTANT:'중요', WARNING:'경고', CAUTION:'주의'};

function inlineNodes(children) {
  const out = [], marks = [];
  const add = text => { if (text) out.push(marks.length ? {type:'text', text, marks:marks.map(m => ({...m}))} : {type:'text', text}); };
  const open = mark => marks.push(mark);
  const close = type => { for (let i = marks.length - 1; i >= 0; i--) if (marks[i].type === type) { marks.splice(i, 1); return; } };
  for (const t of children || []) {
    switch (t.type) {
      case 'text': add(t.content); break;
      case 'code_inline': add(t.content); break;
      case 'softbreak': case 'hardbreak': out.push({type:'hard_break'}); break;
      case 'strong_open': open({type:'strong'}); break;
      case 'strong_close': close('strong'); break;
      case 'em_open': open({type:'em'}); break;
      case 'em_close': close('em'); break;
      case 's_open': open({type:'strike'}); break;
      case 's_close': close('strike'); break;
      case 'link_open': { const href = safeHref(t.attrGet('href')); open(href ? {type:'link', attrs:{href}} : {type:'nolink'}); break; }
      case 'link_close': close(marks.some(m => m.type === 'link') ? 'link' : 'nolink'); break;
      case 'image': { const alt = t.content || (t.children || []).map(c => c.content).join(''); add(`이미지: ${alt || '설명 없음'} (${t.attrGet('src') || ''})`); break; }
      case 'html_inline': add(t.content); break;
      default: if (t.content) add(t.content);
    }
  }
  return out.map(n => n.marks ? {...n, marks:n.marks.filter(m => m.type !== 'nolink')} : n).map(n => n.marks && !n.marks.length ? {type:n.type, text:n.text} : n);
}

// MD-체크줄: "- [ ] 글"·"- [x] 글" → the editor's own check list (marker 'check', item checked), the same lines ed-markdown-out.mjs
// writes. The box is read from markdown-it's own first piece, so letters inside `code` are not a box; an item of only "[ ]" is a
// check line with no letters yet.
const BOX = /^\[([ xX])\](?:[ \t\u00a0]+|$)/;
const startsWithBox = inline => inline?.type === 'inline' && inline.children?.[0]?.type === 'text' && BOX.test(inline.children[0].content);
function checkLine({content:[lead, ...more]}) {
  const [first, ...after] = lead.content, m = BOX.exec(first.text), rest = first.text.slice(m[0].length);
  return {type:'list_item', attrs:{checked:m[1] !== ' '}, content:[{...lead, content:[...(rest ? [{...first, text:rest}] : []), ...after]}, ...more]};
}
// One written list can mix check lines and plain ones: each run becomes its own list, in the written order.
function bulletLists(items) {
  const out = [];
  for (const item of items) {
    const check = item.box ? checkLine(item) : null, last = out.at(-1);
    if (last && !!last.attrs === !!check) last.content.push(check || item);
    else out.push(check ? {type:'bullet_list', attrs:{marker:CHECK_MARKER}, content:[check]} : {type:'bullet_list', content:[item]});
  }
  return out.length ? out : [{type:'bullet_list', content:items}];
}

// tokens → nodes. Returns [nodes, next index].
function parse(tokens, i, stop) {
  const out = [];
  while (i < tokens.length && tokens[i].type !== stop) {
    const t = tokens[i];
    switch (t.type) {
      case 'paragraph_open': {
        const inline = tokens[i + 1];
        out.push(drivePhoto(inline) || {type:'paragraph', attrs:{style:DEFAULT_BODY}, content:inlineNodes(inline.children)});
        i += 3; continue;
      }
      case 'heading_open': {
        const level = Math.min(3, Number(t.tag.slice(1)) || 2);
        out.push({type:'heading', attrs:{level}, content:inlineNodes(tokens[i + 1].children)});
        i += 3; continue;
      }
      case 'bullet_list_open': case 'ordered_list_open': {
        const [items, next] = parse(tokens, i + 1, t.type.replace('_open', '_close'));
        if (t.type === 'bullet_list_open') { out.push(...bulletLists(items)); i = next + 1; continue; }
        const node = {type:'ordered_list', content:items};
        node.attrs = {order:Number(t.attrGet('start')) || 1, marker:t.markup === ')' ? 'paren' : 'decimal'}; // EDIT-번호모양보존: 쓴 번호 모양(1. / 1))을 저장한다
        out.push(node); i = next + 1; continue;
      }
      case 'list_item_open': {
        const [content, next] = parse(tokens, i + 1, 'list_item_close');
        // Tight lists hide their paragraph tokens: the inline token then sits right in the item.
        out.push(startsWithBox(tokens[i + 2]) ? {type:'list_item', content, box:true} : {type:'list_item', content}); i = next + 1; continue;
      }
      case 'blockquote_open': {
        const [content, next] = parse(tokens, i + 1, 'blockquote_close');
        const first = content[0], lead = first && first.type === 'paragraph' && first.content && first.content[0];
        const m = lead && lead.type === 'text' && /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(lead.text);
        if (m) {
          const rest = lead.text.slice(m[0].length), name = CALLOUTS[m[1].toUpperCase()] + ':';
          const after = first.content.slice(1);
          if (after[0] && after[0].type === 'hard_break') after.shift();
          first.content = [{type:'text', text:name, marks:[{type:'strong'}]}, ...(rest ? [{type:'text', text:' ' + rest}] : after.length ? [{type:'text', text:' '}] : []), ...after];
        }
        out.push({type:'blockquote', content}); i = next + 1; continue;
      }
      case 'hr': out.push({type:'horizontal_rule'}); i++; continue;
      case 'fence': case 'code_block': out.push({type:'code_block', content:t.content.replace(/\n$/, '') ? [{type:'text', text:t.content.replace(/\n$/, '')}] : []}); i++; continue;
      case 'table_open': {
        const rows = []; let row = null, header = false; i++;
        while (i < tokens.length && tokens[i].type !== 'table_close') {
          const k = tokens[i];
          if (k.type === 'thead_open') header = true;
          else if (k.type === 'thead_close') header = false;
          else if (k.type === 'tr_open') row = [];
          else if (k.type === 'tr_close') { rows.push({type:'table_row', content:row}); row = null; }
          else if (k.type === 'th_open' || k.type === 'td_open') {
            // NOTE-표붙여넣기: the column's `:--:` / `--:` mark is the cell's line alignment (left is the look without one).
            const align = /text-align:\s*(center|right)/.exec(k.attrGet('style') || '')?.[1];
            row.push({type:header || k.type === 'th_open' ? 'table_header' : 'table_cell', content:[{type:'paragraph', attrs:align ? {style:DEFAULT_BODY, align} : {style:DEFAULT_BODY}, content:inlineNodes(tokens[i + 1].children)}]});
            i += 2;
          }
          i++;
        }
        out.push({type:'table', content:rows}); i++; continue;
      }
      case 'inline': out.push(drivePhoto(t) || {type:'paragraph', attrs:{style:DEFAULT_BODY}, content:inlineNodes(t.children)}); i++; continue;
      case 'html_block': for (const line of t.content.replace(/\n$/, '').split('\n')) out.push({type:'paragraph', attrs:{style:DEFAULT_BODY}, content:line ? [{type:'text', text:line}] : []}); i++; continue;
      default: i++;
    }
  }
  return [out, i];
}

// Returns the cleaned saved form {v:'ed1', doc}.
export function markdownToDoc(markdownIt, text) {
  const tokens = markdownIt.parse(String(text == null ? '' : text).replace(/\r\n?/g, '\n'), {});
  const [content] = parse(tokens, 0, null);
  return cleanDoc({type:'doc', content});
}
// Plain letters → the saved form: one paragraph per line, nothing read as format (opening an old plain note, ③).
export function plainToDoc(text) {
  const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
  return cleanDoc({type:'doc', content:lines.map(line => ({type:'paragraph', attrs:{style:DEFAULT_BODY}, content:line ? [{type:'text', text:line}] : []}))});
}

// ED③-창: opening an old plain text without changing its letters (설계 11.3). plainToDoc makes one paragraph per line, so toPlain
// puts a blank line between every two lines. Here a run of lines between blank lines is ONE paragraph and the line breaks inside it
// are hard_break nodes, so toPlain(plainToDocKeep(text)) gives the same lines back (a line of only spaces counts as blank, the
// way toPlain's own tidy-up does; extra blank lines in a row, trailing spaces and blank ends are the only things toPlain drops).
// Nothing is read as format: "1." "-" and dates stay letters.
// ED-빈줄읽기: {blankLines:true} (a letters-only field, ed-markdown-out.mjs lettersToDoc) keeps the extra blank lines: one blank line
// is the gap between two paragraphs, and each more blank line in a row is one empty paragraph between them (the way docToMarkdown
// writes them), so the editor shows them where the letters have them. Without it (every other caller) extra blank lines are gaps only.
export function plainToDocKeep(text, {blankLines = false} = {}) {
  const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
  const chunks = [];
  let chunk = null, blank = 0;
  for (const line of lines) {
    if (!line.trim()) { chunk = null; blank++; continue; }
    if (!chunk) {
      if (blankLines && chunks.length) for (let i = 1; i < blank; i++) chunks.push([]);
      chunks.push(chunk = []);
    }
    blank = 0;
    chunk.push(line);
  }
  const content = chunks.map(chunkLines => {
    const inline = [];
    chunkLines.forEach((line, i) => {
      if (i) inline.push({type:'hard_break'});
      inline.push({type:'text', text:line});
    });
    return {type:'paragraph', attrs:{style:DEFAULT_BODY}, content:inline};
  });
  return cleanDoc({type:'doc', content});
}

// ED-폰마크다운붙여넣기 ②: a saved form that is only plain lines — paragraphs of unformatted letters and line breaks, nothing
// else — whose letters look like markdown (an answer pasted in as letters before the paste converted by itself). Returns those
// letters for [서식으로 바꾸기], else null: one line per paragraph (how a plain paste goes in, empty paragraphs = blank lines);
// when a paragraph holds line breaks (an old plain note opened as one paragraph per run of lines), paragraphs are kept apart by
// a blank line so the runs stay separate paragraphs. A form with
// any heading, list, table, photo, mark, colour, alignment or indent is left alone: converting it whole would drop what was already formatted.
// looks(text) is note-markdown.mjs looksLikeMarkdown (passed in so this file keeps loading nothing).
export function markdownLettersOf(value, looks) {
  const content = value?.doc?.content ?? value?.content;
  if (!Array.isArray(content) || !content.length) return null;
  const paras = [];
  let breaks = false;
  for (const block of content) {
    const a = block?.attrs || {};
    if (block?.type !== 'paragraph' || a.align || a.indent) return null;
    let line = '';
    for (const n of block.content || []) {
      if (n?.type === 'hard_break') { line += '\n'; breaks = true; continue; }
      if (n?.type !== 'text' || (n.marks && n.marks.length)) return null;
      line += String(n.text ?? '');
    }
    paras.push(line);
  }
  const text = paras.join(breaks ? '\n\n' : '\n');
  return text.trim() && looks(text) ? text : null;
}
