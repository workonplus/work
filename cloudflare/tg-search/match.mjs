// 텔레그램 찾기의 순수 규칙(DB·네트워크 없음). 설계: docs/design/tg-search-d1.md 4·5절.
// 1) 글을 띄어쓰기·기호 없이 이어 두 글자씩 자른 조각으로 색인한다 → 두 글자 낱말과 띄어쓰기 다름이 그대로 찾힌다.
// 2) 찾는 말을 색인 물음(FTS5)으로 바꿔 후보를 받고, 3) 후보의 글을 직접 맞춰 본 것만 내보낸다.
// 자모 풀기는 앱 공용 비슷 찾기(app/find-match-model.mjs)의 것을 쓴다.
import {jamoOf, isSyllable} from '../../app/find-match-model.mjs';
import {alsoOf} from './synonyms.mjs';

export const MAX_QUERY = 100, MAX_WORDS = 6;
const KEEP = /[^\p{L}\p{N}]+/gu;
const LETTER = /[\p{L}\p{N}]/u;
export const norm = text => String(text ?? '').normalize('NFC').toLowerCase().replace(KEEP, '');
/** 색인에 넣을 두 글자 조각(같은 조각은 한 번). 한 글자뿐인 글은 조각이 없다. */
export function gramsOf(text) {
  const chars = [...norm(text)], out = new Set();
  for (let i = 0; i + 1 < chars.length; i++) out.add(chars[i] + chars[i + 1]);
  return [...out];
}
export const indexText = (...texts) => [...new Set(texts.flatMap(gramsOf))].join(' ');

/** 찾는 말 → {words(다듬은 낱말), whole} 또는 {error}. also: 부르는 쪽이 준 비슷한 말. */
export function parseFind(raw, also = []) {
  const text = String(raw ?? '').trim();
  if (!text || [...text].length > MAX_QUERY) return {error: 'BAD_QUERY'};
  const words = [...new Set(text.split(/\s+/).map(norm).filter(Boolean))];
  const whole = words.join('');
  if (!words.length || words.length > MAX_WORDS || [...whole].length < 2) return {error: 'BAD_QUERY'};
  const extra = [...new Set((Array.isArray(also) ? also : []).map(norm).filter(w => [...w].length >= 2 && [...w].length <= 20 && w !== whole))].slice(0, 4);
  return {words, whole, also: extra};
}

// ---- 색인 물음(FTS5). 조각은 글자·숫자뿐이라 큰따옴표로 감싸면 물음의 문법이 되지 않는다.
const q = gram => `"${gram}"`;
const all = grams => grams.map(q).join(' AND ');
const wordAnd = word => { const g = gramsOf(word); return g.length ? `(${all(g)})` : ''; };
const joinAnd = list => list.filter(Boolean).join(' AND ');

/** 정확한 말: 모든 낱말의 모든 조각. 한 글자 낱말은 색인으로 못 거르니 이어 붙인 조각으로 본다. */
export function exactQuery(find) {
  const by = joinAnd(find.words.map(wordAnd));
  return by || wordAnd(find.whole);
}
/** 비슷한 말: 낱말마다 '그 말 또는 사전의 비슷한 말'. 사전에 없고 받은 말도 없으면 ''. */
export function alsoQuery(find) {
  const any = find.words.some(w => alsoOf(w).length);
  const by = any ? joinAnd(find.words.map(w => { const alts = [w, ...alsoOf(w)].map(wordAnd).filter(Boolean); return alts.length ? `(${alts.join(' OR ')})` : ''; })) : '';
  return [by && `(${by})`, ...find.also.map(wordAnd)].filter(Boolean).join(' OR ');
}

// ---- 오타. 글자 하나의 첫소리·가운뎃소리·끝소리 가운데 하나만 다른 글자들(65개).
const S0 = 0xac00;
export function nearSyllables(ch) {
  if (!isSyllable(ch)) return [];
  const i = ch.codePointAt(0) - S0, c = Math.floor(i / 588), v = Math.floor((i % 588) / 28), t = i % 28, out = [];
  for (let k = 0; k < 19; k++) if (k !== c) out.push(S0 + k * 588 + v * 28 + t);
  for (let k = 0; k < 21; k++) if (k !== v) out.push(S0 + c * 588 + k * 28 + t);
  for (let k = 0; k < 28; k++) if (k !== t) out.push(S0 + c * 588 + v * 28 + k);
  return out.map(n => String.fromCodePoint(n));
}
const TYPO_MAX = 8; // 이보다 긴 낱말은 글자마다 65개를 묻지 않고 '남은 조각'만으로 찾는다
/** 낱말 하나의 오타 물음들(OR로 이을 조각). 한 글자만 틀렸다고 보고, 틀린 자리에 닿지 않는 조각은 그대로 있어야 한다. */
function typoParts(word) {
  const c = [...word], n = c.length, out = [];
  if (n < 2) return [];
  if (n <= TYPO_MAX) for (let i = 0; i < n; i++) {
    const near = nearSyllables(c[i]);
    if (!near.length) continue;
    const keep = [];
    for (let k = 0; k + 1 < n; k++) if (k !== i && k + 1 !== i) keep.push(c[k] + c[k + 1]);
    // 앞뒤 조각을 따로 묶는다(자리마다 물음 130개 → AND 두 묶음). 짝이 어긋난 후보는 아래 직접 맞춰 보기가 거른다.
    const left = i > 0 ? `(${near.map(x => q(c[i - 1] + x)).join(' OR ')})` : '', right = i + 1 < n ? `(${near.map(x => q(x + c[i + 1])).join(' OR ')})` : '';
    out.push(`(${joinAnd([...keep.map(q), left, right])})`);
  }
  if (n >= 3) for (let i = 0; i + 1 < n; i++) if (c[i] !== c[i + 1]) { const s = [...c]; [s[i], s[i + 1]] = [s[i + 1], s[i]]; out.push(wordAnd(s.join(''))); } // 앞뒤 글자가 바뀜
  if (n >= 4) for (let i = 0; i < n; i++) { // 한 글자가 빠졌거나 더 들어갔거나 아주 다른 글자
    const keep = [];
    for (let k = 0; k + 1 < n; k++) if (k !== i && k + 1 !== i) keep.push(c[k] + c[k + 1]);
    if (keep.length >= Math.max(1, Math.floor(n / 2) - 1)) out.push(`(${all([...new Set(keep)])})`);
  }
  return [...new Set(out)];
}
/** 오타 물음: 틀린 낱말은 하나라고 본다. */
export function typoQueries(find) {
  const words = find.words.filter(w => [...w].length >= 2);
  const targets = words.length ? words : [find.whole];
  const out = [];
  for (const w of targets) {
    const parts = typoParts(w); if (!parts.length) continue;
    out.push(joinAnd([...targets.filter(x => x !== w).map(wordAnd), `(${parts.join(' OR ')})`]));
  }
  return out;
}

// ---- 직접 맞춰 보기
const jamoNear = (a, b) => {
  if (!isSyllable(a) || !isSyllable(b)) return false;
  const x = a.codePointAt(0) - S0, y = b.codePointAt(0) - S0;
  return (Math.floor(x / 588) !== Math.floor(y / 588)) + (Math.floor((x % 588) / 28) !== Math.floor((y % 588) / 28)) + (x % 28 !== y % 28) === 1;
};
// 겹받침·겹모음처럼 자모를 풀면 한 낱자만 다른 것(읽·익, 됬·됐)도 한 번의 오타다.
const jamoStep = (a, b) => {
  const x = jamoOf(a), y = jamoOf(b);
  if (Math.abs(x.length - y.length) !== 1) return false;
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true;
  return false;
};
/** 다듬은 글 hay에서 낱말 word와 한 글자만 다른 자리. 없으면 null. {at, len} (글자 칸) */
export function typoAt(hay, word) {
  const n = word.length, end = hay.length - n + 1;
  if (n < 2) return null;
  const cell = (s, len) => ({at: [...hay.slice(0, s)].length, len: [...hay.slice(s, s + len)].length});
  let loose = null;
  for (let s = 0; s <= end; s++) {
    let i = 0; while (i < n && hay[s + i] === word[i]) i++;
    if (i === n) { if (n > 2) return cell(s, n); continue; } // 두 글자가 그대로 있는데 여기 왔으면 우연히 이어진 글자다
    if (s < end) {
      let j = n - 1; while (j > i && hay[s + j] === word[j]) j--;
      if (i === j) {
        if (jamoNear(hay[s + i], word[i]) || jamoStep(hay[s + i], word[i])) return cell(s, n);
        if (n >= 4) loose ??= [s, n];
      } else if (n >= 3 && j === i + 1 && hay[s + i] === word[j] && hay[s + j] === word[i]) return cell(s, n);
    }
    // 글에 한 글자가 더 있음(친 말에서 빠뜨림)·친 말에 한 글자가 더 있음. 맨 앞·맨 뒤 글자는 맞아야 한다.
    if (n >= 4 && i > 0 && !loose) {
      if (hay.startsWith(word.slice(i), s + i + 1)) loose = [s, n + 1];
      else if (i < n - 1 && hay.startsWith(word.slice(i + 1), s + i)) loose = [s, n - 1];
    }
  }
  return loose && cell(...loose);
}
export const RANK = Object.freeze({whole: 4, words: 3, also: 2, typo: 1});
// 맞춰 볼 글 하나. 다듬은 글(hay)과 원래 띄어쓰기 자리(starts)는 필요할 때만 만든다 — 무료 Worker는 한 번에 CPU 10ms라, 대부분의 줄은 raw만 보고 끝낸다.
class Body {
  constructor(text) { this.raw = String(text ?? '').normalize('NFC').toLowerCase(); }
  get hay() { return this.h ??= this.raw.replace(KEEP, ''); }
  get starts() {
    if (!this.s) { this.s = new Set(); let at = 0; for (const token of this.raw.split(/\s+/)) { const n = [...token.replace(KEEP, '')].length; if (n) { this.s.add(at); at += n; } } }
    return this.s;
  }
}
/**
 * 낱말이 그대로 있는 자리. 낱말 가운데에서 시작해 띄어쓰기를 넘어가는 것('국회 의원'의 '회의')은 우연히 이어진 글자다 —
 * 두 글자면 맞지 않은 것으로, 더 길면 가장 낮은 차례로 본다. rough면 있는지만 본다(자리 없음).
 */
function placeOf(body, word, rough) {
  if (rough && body.raw.includes(word)) return {at: 0, n: 0, weak: false};
  const {hay} = body, n = [...word].length; let weak = null;
  for (let i = hay.indexOf(word); i >= 0; i = hay.indexOf(word, i + 1)) {
    const at = [...hay.slice(0, i)].length, {starts} = body;
    let across = false;
    for (let k = at + 1; k < at + n; k++) if (starts.has(k)) { across = true; break; }
    if (!across || starts.has(at)) return {at, n, weak: false};
    if (n > 2) weak ??= {at, n, weak: true};
  }
  return weak;
}
/** 글 하나가 찾는 말에 맞나 → {rank, spans: [[다듬은 글의 시작 칸, 길이]]} 또는 null. rough면 rank만 믿는다(spans는 내보낼 줄에서 다시 부른다). */
export function hitOf(text, find, {typo = true, rough = false} = {}) {
  if (!text) return null;
  const body = new Body(text);
  const whole = placeOf(body, find.whole, rough);
  if (whole && !whole.weak) return {rank: RANK.whole, spans: [[whole.at, whole.n]]};
  const spans = []; let rank = RANK.words;
  for (const w of find.words) {
    const here = placeOf(body, w, rough);
    if (here) { if (here.weak) rank = RANK.typo; spans.push([here.at, here.n]); continue; }
    let other = null;
    for (const a of alsoOf(w)) { const p = placeOf(body, a, rough); if (p && !p.weak) { other = p; break; } }
    if (other) { rank = Math.min(rank, RANK.also); spans.push([other.at, other.n]); continue; }
    const near = typo ? typoAt(body.hay, w) : null;
    if (!near) { spans.length = 0; break; }
    rank = RANK.typo; spans.push([near.at, near.len]);
  }
  if (spans.length) return {rank, spans};
  for (const a of find.also) { const p = placeOf(body, a, rough); if (p && !p.weak) return {rank: RANK.also, spans: [[p.at, p.n]]}; }
  if (typo && find.words.length > 1) { const near = typoAt(body.hay, find.whole); if (near) return {rank: RANK.typo, spans: [[near.at, near.len]]}; }
  return null;
}

/** 맞은 자리 앞뒤로 자른 한 줄과 칠할 구간. 구간은 자른 글의 글자 자리(코드 단위). */
export function excerptOf(text, spans, {before = 24, max = 110} = {}) {
  // 다듬은 글의 칸 → 원래 글의 글자 자리. 글자마다 따로 다듬어도 같은 순서가 된다(수집기 글은 이미 NFC).
  const chars = [...String(text ?? '').normalize('NFC').replace(/\s+/gu, ' ')], pos = [];
  chars.forEach((ch, i) => { if (ch >= '가' && ch <= '힣' || LETTER.test(ch)) pos.push(i); });
  const marks = spans.map(([at, len]) => [pos[at], pos[at + len - 1] + 1]).filter(([a, b]) => Number.isInteger(a) && Number.isInteger(b)).sort((a, b) => a[0] - b[0]);
  const from = Math.max(0, (marks[0]?.[0] ?? 0) - before), to = Math.min(chars.length, from + max);
  const head = from > 0 ? '…' : '', unit = (a, b) => chars.slice(a, b).join('').length;
  const out = [];
  for (const [a, b] of marks) {
    if (a >= to) continue;
    const s = head.length + unit(from, Math.max(from, a)), e = head.length + unit(from, Math.min(b, to)), last = out.at(-1);
    if (last && s <= last[1]) last[1] = Math.max(last[1], e); else out.push([s, e]);
  }
  return {text: head + chars.slice(from, to).join('') + (to < chars.length ? '…' : ''), marks: out};
}
