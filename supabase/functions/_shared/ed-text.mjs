// Source of truth: app/ed-text.mjs.
// Deployment-local copy; the regression compares everything below this banner byte for byte.
// ED-통합편집기 ①a: the saved form (ed1) as text, with no DOM (Node tests run it as is). Design 3.4.
//   toPlain(doc)    — raw_text for search·AI·journal: one line per paragraph/heading, blank line between blocks, lists "- "
//                     and "1. " (real numbers), quotes without marks, rule "────", table rows "칸 | 칸", photo "[사진: 설명]".
//   toTelegram(doc) — the same, lists "• ", a blank line after a heading (md-telegram.mjs look).
//   toHangul(doc)   — {text, html} for 한글: text/plain (tables tab-separated) + text/html (heading·bold·underline·table·center).
// Typed marks such as "1." or "-" are never read as format: they are letters in a paragraph.
import {cleanDoc, CELL_SHADES, bulletGlyph, orderedLabel, fileSizeText, EMBED_TEXT, EMBED_KINDS} from './ed-schema.mjs';
import {LINK_KINDS} from './link-kinds.mjs';
import {calendarText} from './note-calendar-text.mjs';

export const RULE_TEXT = '────';
export const VRULE_TEXT = '│';
export const TELEGRAM_RULE = '──────────';

const textOf = node => {
  if (!node) return '';
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hard_break') return '\n';
  return (node.content || []).map(textOf).join('');
};
const photoText = node => `[사진${node.attrs?.alt ? ': ' + node.attrs.alt : ''}]`;
// S48-21: a file card as letters "[파일: 이름 (크기)]"; a photo row is its photos, one line each.
const fileText = node => { const size = fileSizeText(node.attrs?.size); return `[파일: ${node.attrs?.name || '이름 없음'}${size ? ` (${size})` : ''}]`; };

// 기록 넣기 01: 넣은 기록 한 칸 = '[넣은 기록]' 한 줄. toPlain(raw_text — 찾기·AI 재료)에는 늘 이 고정 낱말만 넣는다(제목·종류·id 없음).
// titleOf(toTelegram·toHangul의 선택 인자): ({kind, id}) → 제목 글자(모르면 빈 값). 제목을 알면 '[사업 보고] 제목'.
const embedText = (node, titleOf) => {
  const {kind, id} = node.attrs, title = typeof titleOf === 'function' && EMBED_KINDS.includes(kind) ? String(titleOf({kind, id}) || '').replace(/\s+/g, ' ').trim() : '';
  return title ? `[${LINK_KINDS[kind]?.name || '저장한 글'}] ${title}` : EMBED_TEXT;
};

// The text before one list item (ED-서식줄펼침). 'plain' (raw_text for search and AI) keeps the old "- " and "1. " unless the
// list has a marker saved on it; 'telegram' and 'hangul' always show the shape the editor shows (• ◦ ▪ / 1. 1) (1) ① 가.),
// automatic by how deep the list is nested.
const markFor = (node, style, depth, n, item = null) => {
  const saved = node.attrs?.marker;
  // NOTE-노션편집 ①(나) 할 일 체크: ☐ / ☑ in every style.
  if (node.type === 'bullet_list' && saved === 'check') return item?.attrs?.checked ? '☑ ' : '☐ ';
  const shape = style !== 'plain' || !!saved;
  if (node.type === 'ordered_list') return shape ? `${orderedLabel(saved, depth.ordered, n)} ` : `${n}. `;
  return shape ? `${bulletGlyph(saved, depth.bullet)} ` : '- ';
};
const deeper = (depth, node) => node.type === 'ordered_list' ? {...depth, ordered: depth.ordered + 1} : {...depth, bullet: depth.bullet + 1};

// Lines of one block list. style: 'plain' | 'telegram' | 'hangul'. indent: list nesting prefix. depth: lists around this one.
function linesOf(blocks, style, indent = '', depth = {bullet: 0, ordered: 0}, titleOf = null) {
  const out = [];
  const push = (lines, gapAfter = true) => { out.push({lines, gapAfter}); };
  for (const node of blocks || []) {
    switch (node.type) {
      case 'paragraph': push(textOf(node).split('\n').map(l => indent + l)); break;
      case 'heading': push(textOf(node).split('\n').map(l => indent + l)); break;
      case 'code_block': push(textOf(node).split('\n').map(l => indent + l)); break;
      case 'horizontal_rule': push([indent + (style === 'telegram' ? TELEGRAM_RULE : RULE_TEXT)]); break;
      case 'vertical_rule': push([indent + VRULE_TEXT]); break;
      case 'image': push([indent + photoText(node)]); break;
      case 'photo_row': push((node.content || []).map(p => indent + photoText(p))); break;
      case 'file': push([indent + fileText(node)]); break;
      case 'record_embed': push([indent + embedText(node, titleOf)]); break;
      case 'calendar': push([indent + calendarText(node.attrs)]); break; // 노트 달력 블록: 보기와 기간만(일정 내용 없음)
      case 'blockquote': push(flat(linesOf(node.content, style, indent, depth))); break;
      // NOTE-노션편집 ①(나) 접기: its first line, then what folds under it (folded or not, the letters are all there; no fold sign in letters).
      case 'toggle': push(flat(linesOf(node.content, style, indent, depth, titleOf))); break;
      // 좌우 칸(요청 3681): 글자로는 왼쪽 칸, 그다음 오른쪽 칸 차례(세로선은 글자에 없음).
      case 'columns': case 'column': push(flat(linesOf(node.content, style, indent, depth))); break;
      // NTR2 기록 노트: 날짜 줄은 '날짜 한 줄', 상세·결과는 안의 블록 그대로.
      case 'record_line': case 'date_line': push(((node.attrs?.date ? node.attrs.date + ' ' : '') + textOf(node)).split('\n').map(l => indent + l)); break;
      case 'record_detail': case 'record_body': push(flat(linesOf(node.content, style, indent, depth))); break;
      case 'bullet_list': case 'ordered_list': {
        const start = node.type === 'ordered_list' ? (node.attrs?.order ?? 1) : 0;
        const lines = [];
        (node.content || []).forEach((item, i) => {
          const mark = markFor(node, style, depth, start + i, item);
          const inner = flat(linesOf(item.content, style, '', deeper(depth, node)), false);
          inner.forEach((line, j) => lines.push(indent + (j === 0 ? mark : ' '.repeat(mark.length)) + line));
        });
        push(lines);
        break;
      }
      case 'table': {
        const rows = (node.content || []).map(row => (row.content || []).map(cell => flat(linesOf(cell.content, style, '', depth), false).join(' ').trim()).join(' | '));
        push(rows.map(r => indent + r));
        break;
      }
      default: break;
    }
  }
  return out;
}
// Joins blocks: a blank line between blocks (gap = false inside list items and table cells).
function flat(blocks, gap = true) {
  const lines = [];
  blocks.forEach((b, i) => { if (i && gap) lines.push(''); lines.push(...b.lines); });
  return lines;
}
const tidy = lines => lines.join('\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');

export function toPlain(value) {
  const clean = cleanDoc(value);
  return clean ? tidy(flat(linesOf(clean.doc.content, 'plain'))) : '';
}
export function toTelegram(value, titleOf = null) {
  const clean = cleanDoc(value);
  return clean ? tidy(flat(linesOf(clean.doc.content, 'telegram', '', undefined, titleOf))) : '';
}

// ── 한글 ──
const ESC = {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'};
const esc = text => String(text).replace(/[&<>"']/g, c => ESC[c]);
const P = 'margin:0';
const CELL = 'border:1px solid #000;padding:2pt 4pt';
// 칸 음영의 밝은 화면 색: 붙이는 곳(한글·엑셀)은 우리 이름을 모른다. 가장 진한 회색 위는 흰 글자.
export const SHADE_HEX = {yellow:'#faf1c8', apricot:'#fce5d2', pink:'#f9dfe4', purple:'#e9e1f4', blue:'#dce5f6', sky:'#d9eef5', mint:'#d6f0e5', green:'#e5f0d2', gray1:'#f0f0ee', gray2:'#dededb', gray3:'#c6c6c2', gray4:'#aaaaa5', gray5:'#585853'};
export const shadeCss = name => CELL_SHADES.includes(name) ? `;background-color:${SHADE_HEX[name]}${name === 'gray5' ? ';color:#ffffff' : ''}` : '';
const HEAD_SIZE = {1:'16pt', 2:'14pt', 3:'12pt'};
// EDIT-번호모양보존: HTML folds the spaces at the start of a line, so typed indentation ("  1) 하나") would be lost on paste into 한글.
const keepIndent = html => html.replace(/(^|<br>)( +)/g, (m, lead, spaces) => lead + '&nbsp;'.repeat(spaces.length));
function inlineHtml(node) {
  return keepIndent((node.content || []).map(n => {
    if (n.type === 'hard_break') return '<br>';
    let html = esc(n.text || '');
    for (const m of n.marks || []) {
      if (m.type === 'strong') html = `<b>${html}</b>`;
      else if (m.type === 'em') html = `<i>${html}</i>`;
      else if (m.type === 'underline') html = `<u>${html}</u>`;
      else if (m.type === 'strike') html = `<s>${html}</s>`;
      else if (m.type === 'link') html = `${html} (${esc(m.attrs.href)})`;
    }
    return html;
  }).join(''));
}
const alignCss = node => node.attrs?.align === 'center' ? ';text-align:center' : '';
function blocksHtml(blocks, pad = '', depth = {bullet: 0, ordered: 0}, titleOf = null) {
  return (blocks || []).map(node => {
    switch (node.type) {
      case 'paragraph': return `<p style="${P}${alignCss(node)}">${pad}${inlineHtml(node) || '<br>'}</p>`;
      case 'heading': return `<p style="${P};font-size:${HEAD_SIZE[node.attrs.level]}${alignCss(node)}"><b>${pad}${inlineHtml(node)}</b></p>`;
      case 'code_block': return textOf(node).split('\n').map(l => `<p style="${P}">${pad}${esc(l) || '<br>'}</p>`).join('');
      case 'horizontal_rule': return `<p style="${P}">${pad}${RULE_TEXT}</p>`;
      case 'vertical_rule': return `<p style="${P};text-align:center">${pad}${VRULE_TEXT}</p>`;
      case 'image': return `<p style="${P};text-align:${node.attrs?.align === 'left' || node.attrs?.align === 'right' ? node.attrs.align : 'center'}">${esc(photoText(node))}</p>`;
      case 'photo_row': return `<p style="${P};text-align:center">${esc((node.content || []).map(photoText).join(' '))}</p>`;
      case 'file': return `<p style="${P}">${pad}${esc(fileText(node))}</p>`;
      case 'record_embed': return `<p style="${P}">${pad}${esc(embedText(node, titleOf))}</p>`;
      case 'calendar': return `<p style="${P}">${pad}${esc(calendarText(node.attrs))}</p>`;
      case 'blockquote': return blocksHtml(node.content, pad + '&nbsp;&nbsp;', depth);
      case 'columns': case 'column': return blocksHtml(node.content, pad, depth);
      case 'record_line': case 'date_line': return `<p style="${P}">${pad}${node.attrs?.date ? esc(node.attrs.date) + ' ' : ''}${inlineHtml(node) || '<br>'}</p>`;
      case 'record_detail': case 'record_body': return blocksHtml(node.content, pad, depth);
      case 'toggle': {
        const [first, ...rest] = node.content || [];
        // TGH1: a heading ▸ line goes to 한글 as the same heading (size·bold) as anywhere else.
        const line = first && (first.type === 'paragraph' || first.type === 'heading');
        const head = !line ? '' : first.type === 'heading' ? blocksHtml([first], pad, depth) : `<p style="${P}">${pad}${inlineHtml(first)}</p>`;
        return head + blocksHtml(line ? rest : node.content, pad + '&nbsp;&nbsp;', depth, titleOf);
      }
      case 'bullet_list': case 'ordered_list': {
        const start = node.type === 'ordered_list' ? (node.attrs?.order ?? 1) : 0;
        return (node.content || []).map((item, i) => {
          const mark = markFor(node, 'hangul', depth, start + i, item);
          const [first, ...rest] = item.content || [];
          const head = first && first.type === 'paragraph' ? `<p style="${P}">${pad}${esc(mark)}${inlineHtml(first)}</p>` : '';
          return head + blocksHtml(first && first.type === 'paragraph' ? rest : item.content, pad + '&nbsp;&nbsp;&nbsp;&nbsp;', deeper(depth, node));
        }).join('');
      }
      case 'table': return `<table style="border-collapse:collapse">${(node.content || []).map(row => `<tr>${(row.content || []).map(cell => {
        const tag = cell.type === 'table_header' ? 'th' : 'td';
        const inner = (cell.content || []).map(c => c.type === 'paragraph' || c.type === 'heading' ? inlineHtml(c) : esc(textOf(c))).join('<br>');
        return `<${tag} style="${CELL}${shadeCss(cell.attrs?.shade)}">${inner || '<br>'}</${tag}>`;
      }).join('')}</tr>`).join('')}</table>`;
      default: return '';
    }
  }).join('');
}
export function toHangul(value, titleOf = null) {
  const clean = cleanDoc(value);
  if (!clean) return {text:'', html:''};
  // Plain text for 한글: table cells tab-separated so [표 만들기] makes a table again.
  const plain = flat(linesOf(clean.doc.content, 'hangul', '', undefined, titleOf).map(b => b)).join('\n');
  const tabbed = clean.doc.content.some(n => n.type === 'table')
    ? tidy(flat(clean.doc.content.map(n => n.type === 'table'
      ? {lines:(n.content || []).map(row => (row.content || []).map(c => textOf({content:c.content}).replace(/\n/g, ' ')).join('\t'))}
      : linesOf([n], 'hangul', '', undefined, titleOf)[0]).filter(Boolean)))
    : tidy(plain.split('\n'));
  return {text:tabbed, html:blocksHtml(clean.doc.content, '', undefined, titleOf)};
}
