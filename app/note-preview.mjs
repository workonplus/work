// UI-노트메뉴정리: what a note row shows. The list preview is plain letters only (no #, *, -, ``` marks), and the body's first
// line is left out of the preview when it is the same as the title. Pure functions; the stored text is never changed.

import { toTelegram } from './md-telegram.mjs';
import { noteMarkdown, looksLikeMarkdown } from './note-markdown.mjs';

// 글자 칸(raw_text)에 남는 사진·넣은 기록 자리(ed-text.mjs가 쓰는 글자, 마크다운 노트의 drive: 사진).
export const NOTE_PLACES = /\[사진(?::[^\]\n]*)?\]|\[넣은 기록\]|!\[[^\]\n]*\]\(drive:/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const RULE = /^\s{0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const ESCAPABLE = /\\([\\`*_{}[\]()#+\-.!|>~<])/g;

// BUG-미리보기기호: HTML entities that survive from a pasted AI answer ('&#x20;', '&amp;', '&nbsp;') become their letters.
const NAMED = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', hellip: '…', ndash: '–', mdash: '—'};
export function decodeEntities(text) {
  return String(text ?? '').replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z]{2,8}));/g, (m, dec, hex, name) => {
    if (name) return Object.prototype.hasOwnProperty.call(NAMED, name.toLowerCase()) ? NAMED[name.toLowerCase()] : m;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    if (!(code >= 32 && code <= 0x10ffff) || (code >= 0xd800 && code <= 0xdfff) || (code >= 0xe000 && code <= 0xf8ff) || code === 0x7f) return code === 9 || code === 10 ? ' ' : m;
    return String.fromCodePoint(code);
  });
}

// One line of inline marks → letters. Links and images keep their words, code keeps its text, emphasis marks go.
export function plainInline(text) {
  const held = [];
  let out = String(text ?? '').replace(ESCAPABLE, (_, ch) => `${held.push(ch) - 1}`);
  out = out
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<((?:https?|mailto):[^>\s]+)>/g, '$1')
    .replace(/<\/?[A-Za-z][^>\n]*>/g, '')
    .replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, '$2')
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '$1')
    .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1$2')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '$1')
    .replace(/(^|[^\w*])\*(?=[^\s*])([^*\n]*?[^\s*])?\*(?![\w*])/g, (m, lead, body) => (body === undefined ? m : lead + body))
    .replace(/(^|[^\w*])\*([^\s*])\*(?![\w*])/g, '$1$2')
    .replace(/(^|[^\w])_(?=[^\s_])([^_\n]*?[^\s_])?_(?!\w)/g, (m, lead, body) => (body === undefined ? m : lead + body));
  return decodeEntities(out).replace(/(\d+)/g, (_, i) => held[+i]).replace(/\s+/g, ' ').trim();
}

// A block line (heading, quote, list, table row) → its letters.
export function plainBlock(line) {
  let t = String(line ?? '');
  t = t.replace(/^\s{0,3}#{1,6}[ \t]+/, '').replace(/[ \t]+#+[ \t]*$/, '');
  t = t.replace(/^\s*(?:>[ \t]?)+/, '');
  t = t.replace(/^\s*[-*+][ \t]+\[[ xX]\][ \t]+/, '').replace(/^\s*[-*+][ \t]+/, '');
  if ((t.match(/\|/g) || []).length >= 2 || /^\s*\|/.test(t)) t = t.split('|').map(cell => cell.trim()).filter(cell => cell && !/^:?-{2,}:?$/.test(cell)).join(' · ');
  return plainInline(t);
}

// Raw text → non-empty plain lines. Fenced code keeps its lines (without the ``` marks); rules and table dividers go.
export function plainLines(raw) {
  const out = [];
  let fenced = false;
  for (const line of String(raw ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    if (FENCE.test(line)) { fenced = !fenced; continue; }
    if (!fenced && (RULE.test(line) || TABLE_SEP.test(line))) continue;
    const text = fenced ? line.replace(/\s+/g, ' ').trim() : plainBlock(line);
    if (text && !/^[\\`*_~#>|-]+$/.test(text)) out.push(text);
  }
  return out;
}

// BUG-미리보기기호: the one preview line for any list row (record cards, summaries, progress): marks gone, lines joined with a
// space, table cells joined with ' · ', cut at `max` letters with '…'. The stored text is never changed.
export function previewText(raw, max = 0) {
  const chars = [...plainLines(raw).join(' ')];
  return max > 0 && chars.length > max ? chars.slice(0, max).join('') + '…' : chars.join('');
}

// The same letters with the line breaks kept (one plain line per written line), for rows that show their text over several lines.
export const previewLines = raw => plainLines(raw).join('\n');

// EDIT-번호모양보존: 손으로 쓴 글의 "1) 2)"·"- "·들여쓰기·빈 줄은 마크다운 표시가 아니다. 마크다운 표시로 보는 것은 머리(##)·굵게·표·코드·
// 강조 상자·링크, AI가 붙인 \ 이스케이프·&엔티티뿐이다(노트의 마크다운 판단 note-markdown.mjs와 같은 기준). 번호·글머리로만 된 글은
// 쓴 그대로 보여 준다. 마크다운이 읽으면 "1)"이 "1."로, 들여쓰기·빈 줄이 구조로 바뀌어 번호 단계를 알 수 없게 되기 때문이다.
const ESCAPE_OR_ENTITY = /\\[\\`*_{}[\]()#+\-.!|>~<]|&#?\w{2,8};/;
export function hasMarkdownMarks(raw) {
  const text = String(raw ?? '');
  return !!text.trim() && (looksLikeMarkdown(text) || ESCAPE_OR_ENTITY.test(text));
}
// The written text a [더보기] opens as headings and tables: only when it carries markdown marks, AI escapes or entities; else ''.
export const MD_RAW_MAX = 20000;
export function markdownSource(raw) {
  const text = String(raw ?? '');
  if (!text.trim() || text.length > MD_RAW_MAX) return '';
  return hasMarkdownMarks(text) ? text : '';
}
// The text exactly as written: line breaks, indentation, blank lines and number shapes ("1." "1)" "(1)" "①" "가.") stay. Only the
// line-end style, spaces at line ends and blank lines at the very start and end go.
export function writtenText(raw) {
  return String(raw ?? '').replace(/\r\n?|\u2028|\u2029/g, '\n').replace(/[ \t]+$/gm, '').replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '');
}
// What a record row shows over several lines: the marks-removed lines for a text that carries markdown marks (an AI answer pasted
// as is), else the text as written.
export const recordLines = raw => (hasMarkdownMarks(raw) ? previewLines(raw) : writtenText(raw));

const same = (a, b) => String(a).replace(/\s+/g, ' ').trim().toLowerCase() === String(b).replace(/\s+/g, ' ').trim().toLowerCase();

// {shown, preview}: shown is the title (or, with no title, the body's first line); preview is the rest as one line of letters.
export function notePreview(note) {
  const lines = plainLines(note?.raw_text);
  const title = plainLines(note?.title).join(' ');
  const shown = title || lines[0] || '노트';
  let rest = title ? lines : lines.slice(1);
  if (title && rest.length && same(rest[0], title)) rest = rest.slice(1);
  return {shown, preview: rest.join(' ')};
}

// What [복사] puts on the clipboard. A note with text copies as before (텔레그램용 conversion, title as the first line); a note with
// only attachments copies their file names (one per line); a note with only a title copies the title; nothing to copy → null
// (the copy icon is hidden).
const attachmentNames = note => (Array.isArray(note?.attachments) ? note.attachments : []).map(file => String(file?.file_name || '').trim()).filter(Boolean);
export function noteCopyPayload(note) {
  const title = String(note?.title || '').trim(), body = String(note?.raw_text || '');
  // NOTE-마크다운선택: a note with 마크다운 off copies as written (its '- '·'1. ' lines are not converted), title first.
  if (body.trim() && !noteMarkdown(note)) return {text: title ? `${title}\n\n${body}` : body, done: '복사했습니다'};
  if (body.trim()) return {text: toTelegram(title ? `# ${title}\n\n${body}` : body), done: '복사했습니다'};
  const names = attachmentNames(note);
  if (names.length) return {text: names.join('\n'), done: '첨부 이름을 복사했습니다'};
  if (title) return {text: toTelegram(`# ${title}\n\n`), done: '복사했습니다'};
  return null;
}
