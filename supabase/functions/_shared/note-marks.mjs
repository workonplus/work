// AI 연결(mcp-read)의 형광펜 자리 셈(설계 docs/design/mcp-claude-write.md 21절). DOM·네트워크 없음(Node 시험이 그대로 부른다).
// 앱은 형광펜을 '고른 글 + 앞뒤 글'로 두고 화면 글자에서 자리를 다시 찾는다(text-highlights-model.mjs locate). 여기서는 저장된 글로 같은 화면 글자를 만들어
// AI가 고른 글의 자리를 찾고, 앱이 그 자리를 그대로 다시 찾는지 같은 locate로 확인한 뒤에만 넘긴다.
import { cleanDoc, fileSizeText } from './ed-schema.mjs';
import { HIDDEN, markdownNodes } from './ai-note-doc.mjs';
import { noteMarkdown } from './note-markdown.mjs';
import { cleanQuote, edgesOf, locate, markLayers, markStyle, UNDERLINE } from './text-highlights-model.mjs';

export class MarkError extends Error {
  constructor(code, item, count = 0) { super(code); this.code = code; this.item = item; this.count = count; }
}

// 노트 읽기 화면(app/ed-render.mjs)이 그리는 글자를 그 차례로. 블록 사이는 줄바꿈 — 자리 찾기는 빈칸을 보지 않으므로 화면 글자와 같다.
// 하위 노트·넣은 기록·달력은 다른 기록의 글자라 여기서 알 수 없다(그 안에는 칠할 수 없다).
const lines = (node) => {
  const a = node.attrs || {}, inner = () => (node.content || []).map(lines);
  switch (node.type) {
    case 'text': return node.text || '';
    case 'hard_break': return '\n';
    case 'paragraph': case 'heading': case 'code_block': return inner().join('');
    case 'record_line': case 'date_line': return `${a.date ? `${a.date.replace(/-/g, '.')} ` : ''}${inner().join('')}`;
    case 'image': return a.alt || '';
    case 'file': return ['파일', a.name || '파일', fileSizeText(a.size)].filter(Boolean).join(' ');
    default: return inner().filter(Boolean).join('\n');
  }
};
/** 글 칸의 글자. source = DB가 준 {doc, raw_text, markdown}. */
export function zoneText(source) {
  const clean = cleanDoc(source && source.doc);
  if (clean) return lines(clean.doc);
  const raw = String((source && source.raw_text) ?? '').replace(/\r\n?/g, '\n');
  if (!noteMarkdown({ raw_text: raw, metadata: { markdown: source && source.markdown } })) return raw;
  try { return lines({ type: 'doc', content: markdownNodes(raw) }); } catch { return raw; }
}

// 빈칸과 안 보이는 글자(AI에게 줄 때 지운 것)를 뺀 글자와, 그 글자가 원래 몇 번째인지.
function flatOf(text) {
  const pos = [], skip = new RegExp(`\\s|${HIDDEN.source}`);
  let flat = '';
  for (let i = 0; i < text.length; i++) if (!skip.test(text[i])) { flat += text[i]; pos.push(i); }
  return { flat, pos };
}
/** 고른 글이 나오는 자리 모두 [{start, end}] (원래 글자 자리, 겹치지 않게 앞에서부터). */
export function findAll(text, quote) {
  const { flat, pos } = flatOf(text), want = flatOf(String(quote ?? '')).flat, out = [];
  for (let at = want ? flat.indexOf(want) : -1; at >= 0; at = flat.indexOf(want, at + want.length)) out.push({ start: pos[at], end: pos[at + want.length - 1] + 1 });
  return out;
}

/** 이 일들에 글 원문이 있어야 하나: 새로 칠할 때와 모양을 바꿀 때(겹침 확인)만. */
export const needsText = (actions) => actions.some((a) => a.do === 'highlight' || (a.do === 'restyle' && a.style));

/**
 * 새로 칠할 일에 자리 실마리(prefix·suffix)를 붙이고, 일을 모두 한 뒤의 모습에서 같은 모양끼리 겹치지 않는지 본다.
 * 겹치면 앱이 하나만 그리므로 저장하지 않는다. 어긋나면 MarkError(몇 번째 일인지).
 */
export function placeMarks(source, actions) {
  const text = zoneText(source), rows = new Map(((source && source.marks) || []).map((h) => [h.id, h])), touched = new Map();
  const out = actions.map((action, i) => {
    const item = i + 1;
    if (action.do === 'erase') { rows.delete(String(action.mark_id).toLowerCase()); return action; }
    if (action.do === 'restyle') {
      const id = String(action.mark_id).toLowerCase(), row = rows.get(id);
      if (row && action.style && action.style !== markStyle(row)) { rows.set(id, { ...row, mark_style: action.style === UNDERLINE ? UNDERLINE : null }); touched.set(id, item); }
      return action;
    }
    if (action.do !== 'highlight') return action;
    const { nth, ...rest } = action, spots = findAll(text, action.quote);
    if (!spots.length) throw new MarkError('QUOTE_NOT_FOUND', item);
    if (spots.length > 1 && !nth) throw new MarkError('QUOTE_MANY', item, spots.length);
    const spot = spots[(nth || 1) - 1];
    if (!spot) throw new MarkError('QUOTE_NTH', item, spots.length);
    const quote = cleanQuote(text.slice(spot.start, spot.end)), edges = edgesOf(text, spot.start, spot.end);
    const row = { id: `new ${item}`, quote, quote_prefix: edges.prefix, quote_suffix: edges.suffix, mark_kind: 'highlight', mark_color: action.color, mark_style: action.style === UNDERLINE ? UNDERLINE : null };
    if (!quote) throw new MarkError('QUOTE_LONG', item);
    const seen = locate(text, row);
    if (!seen || seen.start !== spot.start) throw new MarkError('QUOTE_SAME', item, spots.length);
    rows.set(row.id, row); touched.set(row.id, item);
    return { ...rest, quote, prefix: edges.prefix, suffix: edges.suffix };
  });
  // 그리는 차례대로(앱 markLayers) 겹치면 뒤의 것이 빠진다. 이번에 손댄 것을 맨 뒤에 두어, 빠지면 이번 일 때문이다.
  const list = [...rows.values()].filter((h) => !touched.has(h.id)).concat([...rows.values()].filter((h) => touched.has(h.id)));
  const drawn = new Set(markLayers(text, list).flat().map((r) => r.id));
  for (const [id, item] of touched) if (rows.has(id) && !drawn.has(id) && locate(text, rows.get(id))) throw new MarkError('OVERLAP', item);
  return out;
}
