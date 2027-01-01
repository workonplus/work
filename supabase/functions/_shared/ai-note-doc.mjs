// AI 연결(mcp-read)의 노트 서식 왕복: 저장된 서식 문서(ed1) → AI가 읽고 고칠 마크다운 → 다시 서식 문서. DOM·네트워크 없음(Node 시험이 그대로 부른다).
// 새 변환기가 아니다: 읽기는 app/ed-markdown-out.mjs, 바꾸기는 편집기 붙여 넣기와 같은 app/ed-markdown.mjs, 거르기는 app/ed-schema.mjs cleanDoc(모두 옆 사본),
// markdown-it은 앱과 같은 파일·같은 설정이다. 여기에는 '안 바뀐 것은 원래 것을 그대로 둔다'는 견주기만 있다.
//
//   readable(doc)              → 마크다운 글. 마크다운으로 못 쓰는 칸은 표시 줄로: `[[파일 3: 이름]]`, `[[접기 2 시작]]` … `[[접기 2 끝]]`.
//   edited(doc, body, opts)    → {doc, text, looks}. 줄이 그대로인 블록은 원래 노드 그대로, 바뀐 블록만 새 글로 바꾸되 짝이 되는 칸(표의 칸·목록의 줄·글자)마다
//                                마크다운에 안 보이는 것(글자색·형광펜·밑줄·정렬·열 폭·할 일 연결 등)을 옮긴다. 사진·파일·접기 같은 칸이 빠지면 RichError(LOST).
//   made(body)                 → {doc, text} 새 글. 도식·수식이 든 글은 null(서식 문서가 담지 못해 마크다운 글로 두면 앱이 그려 준다).
//   editedLetters(raw, body, opts) → 서식 없는 옛 글을 고칠 때. 서식이 필요 없으면 null(글자로 저장).
// 표시 번호는 문서 차례로 매기므로 같은 판이면 늘 같다(고치기는 읽은 판 base_version이 같아야 저장된다).
import MarkdownIt from './markdown-it.esm.min.mjs';
import { cleanDoc, docBytes, safeHref, isRecordNode, FILE_SRC, DOC_GEN, DEFAULT_BODY, LIMITS } from './ed-schema.mjs';
import { plainToDocKeep } from './ed-markdown.mjs';
import { blockToMarkdown, lettersToDoc } from './ed-markdown-out.mjs';
import { toPlain } from './ed-text.mjs';
import { noteMarkdown, looksLikeMarkdown } from './note-markdown.mjs';

// 보이지 않는 글자(폭 없는 글자·방향 바꾸기·BOM)와 제어 문자(줄바꿈·탭 제외). 입구(mcp-read scrub)가 AI에게 줄 때 지우므로 견줄 때도 같은 것을 뺀다.
export const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
export const DOC_MAX_BYTES = 1048576; // DB의 본문 모양 검사와 같음

export class RichError extends Error {
  constructor(code, items = []) { super(code); this.code = code; this.items = items; }
}

// ---- 마크다운 읽기 -------------------------------------------------------------------------------
const CJK = /[\u1100-\u11ff\u3040-\u30ff\u3130-\u318f\u3400-\u9fff\uac00-\ud7af]/;
const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false }); // ed-editor.js loadMarkdownIt과 같은 설정
md.linkify.set({ fuzzyEmail: false });
md.validateLink = (url) => !!safeHref(url);
// 별표 읽기 두 가지만 고친다. ① 한글에 바로 붙은 굵게 `**합계(원)**은`: 원래 규칙은 닫는 별표 앞이 문장 부호, 뒤가 글자면 굵게로 읽지 않아 `**`가 글자로 남는다.
// ② 셈 `2*3*4`·`가로*세로*높이`·`2**3**4`: 글자·숫자 바로 뒤의 별 하나(숫자 사이의 별 둘)는 여는 별이 아니다.
md.inline.State = class extends md.inline.State {
  scanDelims(start, split) {
    const r = super.scanDelims(start, split), ch = this.src[start];
    if (ch !== '*' && ch !== '~') return r;
    const prev = start > 0 ? this.src[start - 1] : ' ', next = this.src[start + r.length] || ' ';
    let { can_open, can_close } = r;
    if (CJK.test(prev) && /\S/.test(next)) can_open = true;
    if (CJK.test(next) && /\S/.test(prev)) can_close = true;
    if (ch === '*' && r.length === 1 && /[\p{L}\p{N})\]]/u.test(prev)) can_open = false;
    if (ch === '*' && r.length === 2 && /[0-9)]/.test(prev) && /[0-9(]/.test(next)) can_open = false;
    return { can_open, can_close, length: r.length };
  }
};

const isText = (n) => n.type === 'paragraph' || n.type === 'heading' || n.type === 'code_block' || n.type === 'date_line';
const isList = (n) => n.type === 'bullet_list' || n.type === 'ordered_list';
const isCell = (n) => n.type === 'table_cell' || n.type === 'table_header';
const marksKey = (marks) => JSON.stringify(marks || []);
// 이웃한 같은 꾸밈의 글을 하나로 잇는다.
function joinRuns(list) {
  const out = [];
  for (const n of list) {
    const last = out[out.length - 1];
    if (n.type === 'text' && last && last.type === 'text' && marksKey(last.marks) === marksKey(n.marks)) out[out.length - 1] = { ...last, text: last.text + n.text };
    else out.push(n);
  }
  return out;
}
function mapText(node, fn, cell = false) {
  if (!node.content) return node;
  if (isText(node)) return { ...node, content: joinRuns(fn(node.content, cell)) };
  return { ...node, content: node.content.map((c) => mapText(c, fn, cell || isCell(node))) };
}
// 표 칸 안의 <br>은 줄바꿈이다(마크다운 표는 칸 안에 줄을 못 넣는다).
const cellBreaks = (list, cell) => (!cell ? list : list.flatMap((n) => (n.type !== 'text' || !/<br\s*\/?>/i.test(n.text) ? [n]
  : n.text.split(/<br\s*\/?>/i).flatMap((part, i) => [...(i ? [{ type: 'hard_break' }] : []), ...(part ? [{ ...n, text: part }] : [])]))));
// cleanDoc은 상한(마디 2만·깊이 24)을 넘는 글을 말없이 덜어 낸다: 가까우면 서식으로 바꾸지 않는다(글자가 빠지지 않게).
function fits(nodes) {
  let count = 0, deep = 0;
  const walk = (list, d) => { for (const n of list || []) { count++; if (d > deep) deep = d; walk(n.content, d + 1); } };
  walk(nodes, 1);
  return count < LIMITS.nodes - 10 && deep < LIMITS.depth - 3;
}
function parse(text) {
  const clean = lettersToDoc(text, md);
  if (clean && !fits(clean.doc.content)) throw new RichError('TOO_LONG');
  const content = (clean ? clean.doc.content : []).map((n) => mapText(n, cellBreaks));
  // 글이 없을 때 cleanDoc이 넣는 빈 문단 하나는 뺀다.
  return content.length === 1 && content[0].type === 'paragraph' && !content[0].content?.length && !/&nbsp;|\u00a0/.test(text) ? [] : content;
}

// ---- 쓰기: 블록 하나 → 마크다운 --------------------------------------------------------------------
const SHOWN = ['strong', 'em', 'strike', 'link']; // 마크다운에 보이는 글자 꾸밈
const lettersOf = (node) => (node.type === 'text' ? node.text : node.type === 'hard_break' ? '\n' : (node.content || []).map(lettersOf).join(isText(node) ? '' : '\n'));
const bare = (value) => value.replace(/\s+/g, '');
// 마크다운에 안 보이는 꾸밈을 빼고(이웃 글을 이음), 표 칸은 한 문단 + <br>로.
function seen(node, drop) {
  const inline = (list, cell) => list.map((n) => {
    if (n.type === 'hard_break') return cell ? { type: 'text', text: '<br>' } : { type: 'hard_break' };
    const marks = (n.marks || []).filter((m) => SHOWN.includes(m.type) && !drop.includes(m.type));
    return marks.length ? { type: 'text', text: n.text, marks } : { type: 'text', text: n.text };
  });
  const walk = (n) => {
    if (isCell(n)) {
      const parts = (n.content || []).map((b) => (isText(b) ? inline(b.content || [], true)
        : [{ type: 'text', text: toPlain({ type: 'doc', content: [b] }).replace(/\n+/g, '<br>') }]));
      return { ...n, content: [{ type: 'paragraph', content: joinRuns(parts.flatMap((p, i) => (i ? [{ type: 'text', text: '<br>' }, ...p] : p))) }] };
    }
    if (isText(n)) {
      const list = n.type === 'code_block' ? n.content || [] : joinRuns(inline(n.content || [], false));
      // 첫 줄 들여쓰기가 네 칸이면 코드로 읽힌다: 세 칸까지만 보인다(원래 칸은 되돌릴 때 살린다).
      if (n.type !== 'code_block' && list[0] && list[0].type === 'text') list[0] = { ...list[0], text: list[0].text.replace(/^[ \t\u00a0]{3,}/, '   ') };
      return { ...n, content: list };
    }
    return n.content ? { ...n, content: n.content.map(walk) } : n;
  };
  return walk(node);
}
const UNESCAPE = /\\([!-/:-@[-`{-~])/g;
const noEscape = (text) => text.split('\n').map((line) => line.replace(UNESCAPE, '$1')).join('\n');
const LADDER = [[], ['em'], ['em', 'strike'], ['em', 'strike', 'strong'], SHOWN];
const plainLetters = (node) => bare(lettersOf(seen(node, SHOWN)).replace(/<br>/g, ''));
const reads = (vis, letters) => bare(vis.map(lettersOf).join('')) === letters;
const X = { type: 'paragraph', content: [{ type: 'text', text: 'x' }] };
// 목록·인용 밖의 블록 하나. 되읽어 글자가 같은 가장 많은 꾸밈으로 쓰고, 군더더기 역슬래시는 없어도 되면 뺀다(tidy가 참일 때).
function leaf(node, tidy) {
  if (node.type === 'code_block') return blockToMarkdown(node);
  const letters = plainLetters(node);
  let first = null;
  for (const drop of LADDER) {
    const full = blockToMarkdown(seen(node, drop)).replace(/&(?=#?\w+;)/g, '\\&').replace(/\\<br>/g, node.type === 'table' ? '<br>' : '\\<br>'), vis = parse(full);
    first ??= full;
    if (!reads(vis, letters)) continue;
    const plain = tidy ? noEscape(full) : full;
    return plain !== full && !plain.split('\n').some((l) => MARK.test(l.trim())) && JSON.stringify(parse(plain)) === JSON.stringify(vis) ? plain : full;
  }
  // `===`·`a | b`처럼 줄 전체가 달리 읽히는 글자: 기호를 모두 글자로.
  return node.type === 'paragraph' ? lettersOf(node).split('\n').map((l) => l.trimStart().replace(/[!-/:-@[-`{-~]/g, '\\$&')).join('\n') : first;
}
// 블록 하나의 글. 목록·인용은 안의 블록을 차례로 쓴다. 목록 줄 안의 표·제목은 앞에 빈 줄이 있어야 표·제목으로 읽힌다.
function written(node, tidy) {
  if (node.type === 'blockquote') return node.content.map((c) => written(c, tidy)).filter((t) => t.trim()).join('\n\n').split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
  if (!isList(node)) return leaf(node, tidy);
  return node.content.map((item, i) => {
    const mark = blockToMarkdown({ ...node, attrs: { ...node.attrs, ...(node.type === 'ordered_list' ? { order: (node.attrs?.order || 1) + i } : {}) }, content: [{ ...item, content: [X] }] }).slice(0, -1);
    const pad = ' '.repeat(node.attrs?.marker === 'check' ? 2 : mark.length); // `- [ ] ` 아래 글은 `- ` 폭만큼만 들여 쓴다(여섯 칸이면 코드로 읽힌다)
    let text = '';
    item.content.forEach((c, k) => { const t = written(c, tidy); if (t.trim()) text += (text ? (isList(c) && isText(item.content[k - 1] || c) ? '\n' : '\n\n') : '') + t; });
    return text.split('\n').map((l, k) => (k ? (l ? pad + l : '') : mark + l)).join('\n');
  }).join('\n');
}
// {text, vis}: vis = 그 글을 다시 읽었을 때의 노드들(AI가 '본' 모습).
function write(node) {
  const letters = plainLetters(node), text = written(node, true), vis = parse(text);
  if (reads(vis, letters) && vis.length === 1) return { text, vis };
  const full = written(node, false), again = parse(full);
  return reads(again, letters) && again.length === 1 ? { text: full, vis: again } : { text, vis };
}

// ---- 표시 줄 ---------------------------------------------------------------------------------------
const LEAF = { image: '사진', photo_row: '사진 묶음', file: '파일', record_embed: '넣은 기록', subnote: '하위 노트', calendar: '달력', vertical_rule: '세로선' };
const BOX = { toggle: '접기', columns: '두 칸' };
const MARK = new RegExp(`^\\[\\[(${[...Object.values(BOX), ...Object.values(LEAF)].sort((a, b) => b.length - a.length).join('|')}) (\\d{1,5})(?: (시작|나눔|끝)|:.*)?\\]\\]$`, 'u');
const EMBED_WORD = { note: '노트', org_record: '조직 기록', meeting: '사업 보고', reading: '저장한 글' };
const hint = (node) => {
  const alt = (n) => String(n.attrs?.alt || '').trim();
  const raw = node.type === 'image' ? alt(node) : node.type === 'photo_row' ? [`${node.content.length}장`, ...node.content.map(alt).filter(Boolean)].join(', ')
    : node.type === 'file' ? node.attrs?.name : node.type === 'record_embed' ? EMBED_WORD[node.attrs.kind] : '';
  return String(raw || '').replace(/[\r\n]+/g, ' ').replace(/[[\]]/g, '').trim().slice(0, 60);
};
const ownPhoto = (n) => n.type === 'image' && FILE_SRC.test(n.attrs?.src || '') && !/[\]\n\\]/.test(n.attrs?.alt || '');

// 블록 목록 → 항목. {node, lines, vis}(글) · {node, id}(표시 줄) · {node, id, parts:[항목들…]}(접기·두 칸) · {node, blank}(안 보이는 빈 문단).
function describe(nodes, reg) {
  return nodes.map((node) => {
    if (ownPhoto(node)) return { node, lines: [`![${node.attrs.alt || ''}](${node.attrs.src})`], vis: [{ type: 'image', attrs: { src: node.attrs.src, alt: node.attrs.alt || '' } }] };
    if (LEAF[node.type]) return token({ node, word: LEAF[node.type] }, reg);
    if (BOX[node.type]) {
      const item = token({ node, word: BOX[node.type] }, reg);
      item.parts = node.type === 'columns' ? node.content.map((c) => describe(c.content, reg)) : [describe(node.content, reg)];
      return item;
    }
    if (isRecordNode(node) && node.type !== 'record_line') return { node, lines: blockToMarkdown(node).split('\n'), vis: [] };
    if (isText(node) && node.type !== 'code_block' && node.type !== 'date_line' && !lettersOf(node).trim()) return { node, blank: true };
    const { text, vis } = write(node);
    return text.trim() ? { node, lines: text.split('\n'), vis } : { node, blank: true };
  });
}
function token(item, reg) { item.id = reg.size + 1; reg.set(item.id, item); return item; }
function itemLines(items) {
  const out = [];
  for (const it of items) {
    if (it.blank) continue;
    if (out.length) out.push('');
    if (it.parts) {
      out.push(`[[${it.word} ${it.id} 시작]]`, '');
      it.parts.forEach((part, i) => { if (i) out.push('', `[[${it.word} ${it.id} 나눔]]`, ''); out.push(...itemLines(part)); });
      out.push('', `[[${it.word} ${it.id} 끝]]`);
    } else if (it.id) { const h = hint(it.node); out.push(`[[${it.word} ${it.id}${h ? `: ${h}` : ''}]]`); } else out.push(...it.lines);
  }
  return out;
}
export function readable(value) {
  const clean = cleanDoc(value);
  return clean ? itemLines(describe(clean.doc.content, new Map())).join('\n') : '';
}

// ---- 견주기 ----------------------------------------------------------------------------------------
const norm = (line) => line.replace(HIDDEN, '').normalize('NFC').trimEnd();
// 가장 긴 같은 차례(앞뒤 같은 것 먼저). 반환 [[i, j], …]. 가운데가 너무 크면 앞뒤만.
function lcs(a, b) {
  const pairs = [], tail = [];
  let s = 0, ea = a.length, eb = b.length;
  while (s < ea && s < eb && a[s] === b[s]) { pairs.push([s, s]); s++; }
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; tail.push([ea, eb]); }
  const n = ea - s, m = eb - s;
  if (n && m && n * m <= 9e6) {
    const w = m + 1, t = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[s + i] === b[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[s + i] === b[s + j]) { pairs.push([s + i, s + j]); i++; j++; } else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++; else j++;
    }
  }
  return pairs.concat(tail.reverse());
}
const WORDS = /\d[\d,.]*|\p{L}+|\s+|./gsu;
const words = (text) => text.match(WORDS) || [];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function likeness(a, b) {
  const x = words(lettersOf(a)).filter((w) => w.trim()), y = words(lettersOf(b)).filter((w) => w.trim());
  if (!x.length && !y.length) return 1;
  const count = new Map();
  for (const w of x) count.set(w, (count.get(w) || 0) + 1);
  let hit = 0;
  for (const w of y) if (count.get(w) > 0) { hit++; count.set(w, count.get(w) - 1); }
  return (2 * hit) / (x.length + y.length);
}
// 본 노드(V)와 새 노드(N)를 차례대로 짝짓는다. 반환 = 새 노드마다 짝 번호(-1 = 새로 생김).
function align(V, N) {
  const out = N.map(() => -1);
  const vk = V.map((v) => JSON.stringify(v)), nk = N.map((n) => JSON.stringify(n));
  let s = 0, ev = V.length, en = N.length;
  while (s < ev && s < en && vk[s] === nk[s]) { out[s] = s; s++; }
  while (ev > s && en > s && vk[ev - 1] === nk[en - 1]) { ev--; en--; out[en] = ev; }
  const n = ev - s, m = en - s;
  if (!n || !m) return out;
  if (n * m > 60000) { for (let j = 0; j < Math.min(n, m); j++) if (V[s + j].type === N[s + j].type) out[s + j] = s + j; return out; }
  const w = m + 1, score = new Float64Array((n + 1) * w), gain = new Float64Array(n * m);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    const v = V[s + i], u = N[s + j];
    let g = vk[s + i] === nk[s + j] ? 2 : v.type !== u.type ? -1 : v.type === 'image' ? (v.attrs.src === u.attrs.src ? 1 : -1) : 0.05 + likeness(v, u);
    if (g > 0 && i - j === 0 && n === m) g += 0.02;
    gain[i * m + j] = g;
    score[i * w + j] = Math.max(score[(i + 1) * w + j], score[i * w + j + 1], g > 0 ? g + score[(i + 1) * w + j + 1] : 0);
  }
  for (let i = 0, j = 0; i < n && j < m;) {
    const g = gain[i * m + j];
    if (g > 0 && Math.abs(score[i * w + j] - (g + score[(i + 1) * w + j + 1])) < 1e-9) { out[s + j] = s + i; i++; j++; } else if (score[(i + 1) * w + j] >= score[i * w + j + 1]) i++; else j++;
  }
  return out;
}

// ---- 바뀐 블록: 짝이 되는 칸마다 안 보이는 것을 옮긴다 ------------------------------------------------
const LOOK = { color: '글자색', highlight: '형광펜', underline: '밑줄', quote_src: '인용 연결' };
function looksOf(node, out = new Map()) {
  const add = (k, n = 1) => out.set(k, (out.get(k) || 0) + n);
  for (const m of node.marks || []) if (LOOK[m.type] && node.text?.trim()) add(LOOK[m.type]);
  const a = node.attrs || {};
  if (a.align) add('정렬');
  if (a.indent) add('들여쓰기');
  if (a.style && a.style !== DEFAULT_BODY) add('본문 크기');
  if (a.gtask) add('구글 할 일 연결');
  if (a.colspan > 1 || a.rowspan > 1) add('합친 칸');
  if (a.shade) add('칸 음영');
  if (isCell(node) && (node.content || []).some((c) => !isText(c))) add('표 칸 안의 목록·사진');
  for (const c of node.content || []) looksOf(c, out);
  return out;
}
const charsOf = (list) => list.flatMap((n) => [...n.text].map((ch) => ({ ch, marks: n.marks || [] })));
function linesOf(content) {
  const out = [[]];
  for (const n of content || []) if (n.type === 'hard_break') out.push([]); else if (n.type === 'text') out[out.length - 1].push(n);
  return out;
}
const lineText = (line) => line.map((n) => n.text).join('');
const minus = (real, shown) => real.filter((m) => !shown.some((s) => same(s, m)));
const plus = (marks, extra) => marks.concat(extra.filter((e) => !marks.some((m) => m.type === e.type)));
function mergeLine(o, v, n) {
  if (same(v, n)) return o;
  const oc = charsOf(o), vc = charsOf(v), nc = charsOf(n);
  const lead = oc.findIndex((c) => /\S/.test(c.ch)), vlead = vc.findIndex((c) => /\S/.test(c.ch));
  const real = lead < 0 ? [] : oc.slice(lead, lead + vc.length - Math.max(vlead, 0)), shown = vlead > 0 ? vc.slice(vlead) : vc;
  if (real.map((c) => c.ch).join('') !== shown.map((c) => c.ch).join('')) return n;
  const vt = words(shown.map((c) => c.ch).join('')), nt = words(nc.map((c) => c.ch).join(''));
  const span = (list) => { let at = 0; return list.map((w) => { const from = at; at += [...w].length; return [from, at]; }); };
  const vs = span(vt), ns = span(nt), pairs = [...lcs(vt, nt), [vt.length, nt.length]];
  const out = nc.map((c) => ({ ch: c.ch, marks: c.marks }));
  let pi = 0, pj = 0;
  for (const [i, j] of pairs) {
    // 사이의 바뀐 낱말: 옛 낱말들에 똑같이 걸려 있던 안 보이는 꾸밈(빨간 숫자 등)을 새 낱말에도.
    if (i > pi && j > pj) {
      const extras = []; for (let k = vs[pi][0]; k < vs[i - 1][1]; k++) if (/\S/.test(shown[k].ch)) extras.push(minus(real[k].marks, shown[k].marks));
      const all = extras.length && extras.every((e) => same(e, extras[0])) ? extras[0] : [];
      if (all.length) for (let k = ns[pj][0]; k < ns[j - 1][1]; k++) out[k].marks = plus(out[k].marks, all);
    }
    if (i < vt.length) for (let k = 0; k < vs[i][1] - vs[i][0]; k++) {
      const a = vs[i][0] + k, b = ns[j][0] + k;
      out[b].marks = same(shown[a].marks, nc[b].marks) ? real[a].marks : plus(nc[b].marks, minus(real[a].marks, shown[a].marks));
    }
    pi = i + 1; pj = j + 1;
  }
  const runs = joinRuns(out.map((c) => (c.marks.length ? { type: 'text', text: c.ch, marks: c.marks } : { type: 'text', text: c.ch })));
  return lead > 0 && !/^\s/.test(lineText(n)) ? joinRuns([...o.length ? [{ type: 'text', text: oc.slice(0, lead).map((c) => c.ch).join('') }] : [], ...runs]) : runs;
}
function mergeInline(o, v, n) {
  const ol = linesOf(o), vl = linesOf(v), nl = linesOf(n);
  if (ol.length !== vl.length) return n;
  const node = (line) => ({ type: 'paragraph', content: line }), to = align(vl.map(node), nl.map(node));
  return nl.flatMap((line, j) => [...(j ? [{ type: 'hard_break' }] : []), ...(to[j] < 0 ? line : mergeLine(ol[to[j]], vl[to[j]], line))]);
}
function mergeAttrs(o = {}, v = {}, n = {}) {
  const out = { ...n };
  for (const k of new Set([...Object.keys(o || {}), ...Object.keys(v || {})])) {
    if (!same((v || {})[k], (n || {})[k])) continue; // AI가 바꾼 값
    if ((o || {})[k] === undefined) delete out[k]; else out[k] = o[k];
  }
  return Object.keys(out).length ? out : null;
}
const DATE_HEAD = /^\d{4}-\d{2}-\d{2}$/;
function dateParts(node) {
  const [head, ...rest] = node.content || [];
  if (node.type !== 'paragraph' || !head || head.type !== 'text' || !DATE_HEAD.test(head.text) || !(head.marks || []).some((m) => m.type === 'strong')) return null;
  const [next, ...more] = rest;
  return { date: head.text, content: next && next.type === 'text' ? [...(next.text.replace(/^ /, '') ? [{ ...next, text: next.text.replace(/^ /, '') }] : []), ...more] : rest };
}
// o = 원래 노드, v = AI가 본 노드, n = AI가 보낸 노드.
function mergeNode(o, v, n) {
  if (same(v, n)) return o;
  if (o.type === 'date_line') {
    const a = dateParts(v), b = dateParts(n);
    return a && b ? { type: 'date_line', attrs: { date: b.date }, content: mergeInline(o.content, a.content, b.content) } : n;
  }
  if (n.type !== v.type) return n;
  if (o.type !== v.type && !(isCell(o) && isCell(v)) && !(isText(o) && isText(v) && v.type !== 'code_block' && o.type !== 'code_block')) return n;
  const attrs = mergeAttrs(o.attrs, v.attrs, n.attrs), out = { type: o.type };
  if (attrs) out.attrs = attrs;
  if (!n.content && !o.content) return out;
  if (n.type === 'code_block') return { ...out, content: n.content || [] };
  if (isText(n) && isText(o)) return { ...out, content: mergeInline(o.content || [], v.content || [], n.content || []) };
  const O = o.content || [], V = v.content || [], N = n.content || [];
  // 합친 칸이 있는 표 줄은 보이는 줄 끝에 빈 칸이 덧붙어 있다: 새 줄에서도 그 칸이 비어 있으면 뺀다.
  const pad = o.type === 'table_row' && V.length > O.length && N.length === V.length && N.slice(O.length).every((c) => !lettersOf(c).trim());
  if (!pad && V.length !== O.length) return { ...out, content: N };
  const vis = pad ? V.slice(0, O.length) : V, list = pad ? N.slice(0, O.length) : N;
  const to = list.length === vis.length && o.type === 'table_row' ? list.map((_, i) => i) : align(vis, list);
  return { ...out, content: list.map((c, j) => (to[j] < 0 ? c : mergeNode(O[to[j]], vis[to[j]], c))) };
}

// 마지막 문: 옮기고 나서도 글자는 AI가 보낸 그대로여야 한다. 다르면 옮기지 않고 새 글을 쓴다(글자가 조용히 바뀌거나 빠지지 않게).
const checked = (out, n) => (out.type === 'date_line' || parts([out]).size || bare(lettersOf(out)) === bare(lettersOf(n)) ? out : n);

// ---- 문서 전체 -------------------------------------------------------------------------------------
const FENCE = /^((?:\s|>|[-*+]\s|\d{1,9}[.)]\s|\[[ xX]\]\s)*)(`{3,}|~{3,})(.*)$/;
// 보낸 글의 줄 → 항목 나무. 표시 줄은 읽은 문서에 있던 것만, 한 번씩, 짝이 맞게.
function scan(lines, reg) {
  const used = new Set(), stack = [{ list: [] }];
  let fence = null;
  for (const line of lines) {
    const f = FENCE.exec(line); // 코드 칸 안의 `[[…]]`는 글자다. 목록 줄·인용 안의 코드 칸도 연다.
    if (f && !fence) fence = f[2][0]; else if (f && !f[1].trim().replace(/>/g, '') && fence === f[2][0] && !f[3].trim()) fence = null;
    const m = fence ? null : MARK.exec(line.trim()), top = stack[stack.length - 1];
    if (!m) { top.list.push({ line }); continue; }
    const item = reg.get(Number(m[2])), what = m[3];
    if (!item || item.word !== m[1] || !!item.parts !== !!what) throw new RichError('MARKS', [line.trim()]);
    if (what === '시작' || !what) {
      if (used.has(item.id)) throw new RichError('MARKS', [line.trim()]);
      used.add(item.id);
      const entry = { id: item.id, parts: what ? [[]] : null };
      top.list.push(entry);
      if (what) stack.push({ item, entry, list: entry.parts[0] });
    } else {
      if (top.item !== item) throw new RichError('MARKS', [line.trim()]);
      if (what === '끝') { if (top.entry.parts.length !== item.parts.length) throw new RichError('MARKS', [line.trim()]); stack.pop(); }
      else { if (top.entry.parts.length >= item.parts.length) throw new RichError('MARKS', [line.trim()]); top.entry.parts.push(top.list = []); }
    }
  }
  if (stack.length > 1) throw new RichError('MARKS', [`[[${stack[stack.length - 1].item.word} ${stack[stack.length - 1].item.id} 끝]]`]);
  return stack[0].list;
}
function mergeLevel(items, entries, ctx) {
  const key = (e) => (e.id ? `\u0000${e.id}` : norm(e.line)), empty = (e) => !e || (!e.id && !norm(e.line).trim());
  const old = []; // 보이는 줄마다 {item 번호, key}
  items.forEach((it, i) => { if (it.blank) return; if (it.id) old.push({ i, k: `\u0000${it.id}` }); else for (const l of it.lines) if (norm(l).trim()) old.push({ i, k: norm(l) }); });
  const at = []; entries.forEach((e, j) => { if (!empty(e)) at.push(j); });
  const hit = new Map(); // 항목 → 맞은 새 줄 자리들
  for (const [a, b] of lcs(old.map((x) => x.k), at.map((j) => key(entries[j])))) { const i = old[a].i; if (!hit.has(i)) hit.set(i, []); hit.get(i).push(at[b]); }
  const kept = [];
  for (const [i, where] of hit) {
    const it = items[i], from = where[0], to = where[where.length - 1];
    if (it.id) { kept.push({ i, from, to }); continue; }
    if (entries.slice(from, to + 1).map(key).join('\n') !== it.lines.map(norm).join('\n').replace(/^\n+|\n+$/g, '')) continue;
    const before = entries[from - 1], after = entries[to + 1];
    if ((!empty(before) && !before.id) || (!empty(after) && !after.id)) continue;
    kept.push({ i, from, to });
  }
  // 목록 뒤에 빈 줄을 두고 들여 쓴 새 글이 오면 그 목록의 이어지는 글이다.
  for (let k = kept.length - 1; k >= 0; k--) {
    if (!isList(items[kept[k].i].node)) continue;
    const next = at.find((j) => j > kept[k].to);
    if (next !== undefined && next !== kept[k + 1]?.from && entries[next].line !== undefined && /^(?: {2,}|\t)/.test(entries[next].line)) kept.splice(k, 1);
  }
  const out = []; // {node, i}
  const resolve = (e) => {
    const it = ctx.reg.get(e.id);
    if (!e.parts) return it.node;
    const parts = e.parts.map((p, k) => mergeLevel(it.parts[k], p, ctx));
    return it.node.type === 'columns' ? { ...it.node, content: it.node.content.map((c, k) => ({ ...c, content: parts[k] })) } : { ...it.node, content: parts[0] };
  };
  const between = (iFrom, iTo, eFrom, eTo) => {
    const got = []; let buf = [];
    const flush = () => { if (buf.length) { for (const node of parse(buf.join('\n').replace(HIDDEN, ''))) got.push({ node, fresh: true }); buf = []; } };
    for (let j = eFrom; j < eTo; j++) { const e = entries[j]; if (e.id) { flush(); got.push({ node: resolve(e), i: items.findIndex((x) => x.id === e.id) }); } else buf.push(e.line); }
    flush();
    const olds = [];
    for (let i = iFrom; i < iTo; i++) if (!items[i].blank && !items[i].id) olds.push(i);
    const can = olds.filter((i) => items[i].vis.length === 1), fresh = got.filter((g) => g.fresh);
    const to = align(can.map((i) => items[i].vis[0]), fresh.map((g) => g.node));
    fresh.forEach((g, j) => { if (to[j] >= 0) { g.i = can[to[j]]; g.node = checked(mergeNode(items[g.i].node, items[g.i].vis[0], g.node), g.node); } });
    for (const i of olds) for (const [k, c] of looksOf(items[i].node)) ctx.had.set(k, (ctx.had.get(k) || 0) + c);
    for (const g of fresh) for (const [k, c] of looksOf(g.node)) ctx.have.set(k, (ctx.have.get(k) || 0) + c);
    out.push(...got);
  };
  let i = 0, j = 0;
  for (const k of kept) { between(i, k.i, j, k.from); out.push({ node: entries[k.from].id ? resolve(entries[k.from]) : items[k.i].node, i: k.i }); i = k.i + 1; j = k.to + 1; }
  between(i, items.length, j, entries.length);
  // 안 보이던 빈 문단은 바로 앞 블록이 남아 있을 때 그 뒤에 그대로 둔다(맨 앞 것은 첫 블록이 남아 있을 때).
  const firstShown = items.findIndex((it) => !it.blank), done = [];
  const blanksAfter = (n) => { for (let b = n + 1; b < items.length && items[b].blank; b++) done.push(items[b].node); };
  if (firstShown < 0 || out.some((o) => o.i === firstShown)) blanksAfter(-1);
  for (const o of out) { done.push(o.node); if (o.i >= 0) blanksAfter(o.i); }
  return done;
}

// 사라지면 안 되는 칸(사진·파일·넣은 기록·하위 노트·달력·접기·두 칸)의 수.
function parts(nodes, out = new Map()) {
  for (const n of nodes || []) {
    const id = n.type === 'image' ? `사진 ${n.attrs?.src || n.attrs?.wait || ''}` : n.type === 'file' ? `파일 ${n.attrs?.src || ''}` : n.type === 'record_embed' ? `넣은 기록 ${n.attrs.kind}.${n.attrs.id}`
      : n.type === 'subnote' ? `하위 노트 ${n.attrs.id}` : n.type === 'calendar' ? '달력' : BOX[n.type] || null;
    if (id) { const kind = n.type === 'image' || n.type === 'file' ? `${LEAF[n.type]}${(n.attrs?.alt || n.attrs?.name) ? `: ${hint(n)}` : ''}` : LEAF[n.type] || BOX[n.type]; const e = out.get(id) || { count: 0, name: kind }; e.count++; out.set(id, e); }
    parts(n.content, out);
  }
  return out;
}
function finish(content, max) {
  if (!fits(content)) throw new RichError('TOO_LONG');
  const clean = cleanDoc({ type: 'doc', content });
  const text = toPlain(clean), doc = { ...clean, g: DOC_GEN };
  if ([...text].length > max || docBytes(doc) > DOC_MAX_BYTES) throw new RichError('TOO_LONG');
  return { doc, text };
}
const split = (body) => String(body ?? '').replace(/\r\n?/g, '\n').split('\n');
function merge(base, items, reg, body, { max = 100000, remove = false } = {}) {
  const ctx = { reg, had: new Map(), have: new Map() };
  const made = finish(mergeLevel(items, scan(split(body), reg), ctx), max);
  const now = parts(made.doc.doc.content), lost = [];
  for (const [id, e] of parts(base)) if ((now.get(id)?.count || 0) < e.count) lost.push(e.name);
  if (lost.length && !remove) throw new RichError('LOST', [...new Set(lost)].slice(0, 20));
  return { ...made, looks: [...ctx.had].filter(([k, c]) => (ctx.have.get(k) || 0) < c && k in LOOK_ORDER).map(([k]) => k) };
}
const LOOK_ORDER = Object.fromEntries([...Object.values(LOOK), '정렬', '들여쓰기', '본문 크기', '구글 할 일 연결', '합친 칸', '표 칸 안의 목록·사진'].map((k, i) => [k, i]));

/** 기록이 만드는 노트(조직·사업 보고 노트)의 서버 칸이 들었나 — 그 본문은 이 길로 고치지 않는다. */
export const hasRecordPart = (value) => (cleanDoc(value)?.doc.content || []).some(isRecordNode);
export function edited(value, body, opts) {
  const clean = cleanDoc(value), reg = new Map();
  return merge(clean.doc.content, describe(clean.doc.content, reg), reg, body, opts);
}
// 앱의 마크다운 읽기 화면만 그려 주는 것(도식·수식).
const DRAWN = /^\s{0,3}(?:`{3,}|~{3,})\s*(?:mermaid|math)\b|\$\$|(?<!\\)\$(?!\s)[^$\n]*[^\s$\\]\$(?!\d)/mi;
const around = (text, open, close) => { const at = text.indexOf(open); return at >= 0 && text.indexOf(close, at + 2) > at + 2; };
export const isDrawn = (body) => { const text = String(body ?? ''); return DRAWN.test(text) || around(text, '\\[', '\\]') || around(text, '\\(', '\\)'); };
export function made(body, { max = 100000 } = {}) {
  if (!String(body ?? '').trim() || isDrawn(body)) return null;
  return orLetters(() => { const out = finish(parse(split(body).join('\n').replace(HIDDEN, '')), max); return out.text.trim() ? out : null; });
}
// 서식 문서에 담기지 않을 만큼 긴 새 글은 글자로 저장한다(지금까지와 같음, 잃는 서식 없음).
function orLetters(make) {
  try { return make(); } catch (error) { if (error instanceof RichError && error.code === 'TOO_LONG') return null; throw error; }
}
// 서식 문서가 없는 옛 글을 고칠 때. note = {raw_text, metadata:{markdown}}.
//   마크다운으로 읽히던 글(또는 기호가 글자로 남은 글): 새 글 전체를 서식으로. 손으로 쓴 보통 글: 새로 쓴 곳만 서식으로, 그대로인 줄은 글자 그대로.
export function editedLetters(note, body, opts) {
  const marked = noteMarkdown(note);
  if (marked || looksLikeMarkdown(note.raw_text)) return marked && isDrawn(body) ? null : made(body, opts);
  if (!looksLikeMarkdown(body)) return null;
  const base = plainToDocKeep(note.raw_text).doc.content;
  const items = base.map((node) => (lettersOf(node).trim() ? { node, lines: lettersOf(node).split('\n'), vis: [node] } : { node, blank: true }));
  return orLetters(() => merge(base, items, new Map(), body, opts));
}
/** 서식 문서 없이 마크다운으로 읽히는 글의 노드들(형광펜 자리 셈 note-marks.mjs). 너무 길면 RichError. */
export const markdownNodes = (text) => parse(split(text).join('\n'));
/** 새 글(업데이트·조직 기록): 마크다운 표시가 있을 때만 서식으로. */
export const madeIfMarked = (body, opts) => (looksLikeMarkdown(body) ? made(body, opts) : null);
