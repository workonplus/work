// AGREEMENT ②(설계 docs/design/agreement-library.md 4절): 합의서 글을 조항 줄로 나누는 규칙. 순수 모듈(DOM·네트워크·AI 없음, node --test).
// 들어온 글은 자료일 뿐이다 — 글 속 문장을 풀이하거나 따르지 않고 줄 모양만 본다.
// 버리는 글자 없음: 장 제목 줄은 chapter 칸으로, 조 머리(제N조(제목))는 article_no·title 칸으로 옮기고 나머지 줄은 모두 어느 조항의 body에 들어간다.
// 돌려주는 조항 모양은 DB 표 public.app_bargaining_clauses의 칸과 같다(app_bargaining_clauses_replace에 그대로 넘긴다).

export const SPLIT_RULE = 1;          // 규칙 판 번호. 규칙이 바뀌면 올린다(다시 나눌 대상을 찾는 데 쓴다).
export const BODY_MAX = 8000;         // 조항 한 줄의 원문 상한(DB check와 같음). 넘으면 이어지는 줄로 나눈다.
export const DOUBT_CHARS = 6000;      // 한 조가 이보다 길면 '확인' 표시.
export const TEXT_MAX = 400000;       // 한 문서에서 받는 글자 상한.
export const PIECES_MAX = 2000;       // DB 함수가 받는 조항 줄 상한.

const RE_CH = /^제\s*(\d{1,3})\s*장(?:\s+\S.*|\s*)$/;
const RE_ADD = /^부\s*칙(?:\s*[<〈(（\[][^>〉)）\]]{0,24}[>〉)）\]])?\s*$/;
const RE_ANNEX = /^[\[<〈【(（]?\s*(별\s*표|별\s*지|붙\s*임)/;
// 본문이 줄바꿈돼 '별표 1의 기준에 따라'처럼 시작하는 줄은 별표의 시작이 아니다(번호 뒤에 조사가 붙음).
const RE_ANNEX_CITE = /^[\[<〈【(（]?\s*(?:별\s*표|별\s*지|붙\s*임)\s*(?:제?\s*\d+(?:\s*의\s*\d+)?\s*호?)?\s*[\]>〉】)）]?\s*(?:의|에|에서|에는|를|을|과|와|은|는|이|가|로|으로|및|또는)(?:\s|$)/;
const RE_ART = /^제\s*(\d{1,4})\s*조(?:\s*의\s*(\d{1,3}))?\s*(?:[(（\[【]\s*([^)）\]】]{1,40})\s*[)）\]】])?\s*(.*)$/;
const RE_ITEM = /^(\d{1,2})\.\s+(\S.*)$/;
const RE_SIGN = /^\d{4}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일\s*\.?$/;

// 주제 이름표(조 제목에 든 낱말로, 2개까지). 낱말 표는 여기 한 곳.
export const TOPIC_RULES = Object.freeze([
  ['휴일수당', /휴일/], ['근로시간', /근로시간|근무시간/], ['휴가', /휴가/], ['임금', /임금|기본급|상여|보조비|수당/],
  ['조합활동', /조합\s*활동|근로시간\s*면제|전임/], ['징계', /징계|해고/], ['정년', /정년/], ['안전보건', /안전|보건/],
  ['복지', /학자금|경조|복지|복리/], ['교섭', /교섭/], ['유효기간', /유효기간|시행일/],
]);
export const TOPICS = Object.freeze(TOPIC_RULES.map((r) => r[0]));

// 줄바꿈을 하나로 맞추고 쪽 나눔·보이지 않는 글자를 지운다(글자 자체는 바꾸지 않는다).
export function normalizeAgreementText(raw) {
  return String(raw ?? '').replace(/\r\n?/g, '\n').replace(/[\f\v\u2028\u2029]/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, '').replace(/\t/g, ' ');
}
const oneLine = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
const isArticleHead = (m) => !!m && (!!m[3] || m[4].length <= 20);

// 긴 원문을 BODY_MAX 이하 조각으로(줄 경계에서, 한 줄이 상한을 넘으면 글자 수로) 자른다. 이어 붙이면 원문과 같다.
export function chunkBody(body, max = BODY_MAX) {
  if (body.length <= max) return [body];
  const out = []; let cur = '';
  for (const line of body.split('\n')) {
    let rest = line;
    while ((cur ? cur.length + 1 : 0) + rest.length > max) {
      if (cur) { out.push(cur); cur = ''; continue; }
      out.push(rest.slice(0, max)); rest = rest.slice(max);
      if (!rest) break;
    }
    if (rest || !line) cur = cur ? cur + '\n' + rest : rest;
  }
  if (cur) out.push(cur);
  return out;
}

function unsplit(text, why) {
  return chunkBody(text.trim()).map((body) => ({ piece_type: 'raw', chapter: null, in_addendum: false, article_no: null, title: null, body,
    topics: [], topics_by: 'rule', flag: 'unsplit', flag_reason: why }));
}

// 글 → { pieces, chars, articles, doubts, cut }. 글이 비면 pieces는 빈 배열.
export function splitAgreement(raw) {
  let text = normalizeAgreementText(raw);
  const cut = text.length > TEXT_MAX;
  if (cut) text = text.slice(0, TEXT_MAX);
  if (!text.trim()) return { pieces: [], chars: 0, articles: 0, doubts: 0, cut };
  const lines = text.split('\n'), out = [];
  let cur = null, chapter = '', add = false, started = false, tail = false; // tail: 서명·별표가 시작된 뒤(그 안의 '제N조'는 새 조로 보지 않는다 — 바로 앞 조의 다음 번호가 괄호 제목과 함께 오거나 첫 부칙이 오면 본문으로 되돌아온다)
  const last = { false: 0, true: 0 };
  const push = (p) => { cur = { type: 'article', chapter, add, no: '', title: '', lines: [], ...p }; out.push(cur); };
  const hasArt = lines.some((l) => isArticleHead(RE_ART.exec(l.trim())));
  for (const line of lines) {
    const s = line.trim(); let m;
    if (!tail && s.length <= 40 && RE_CH.test(s)) { chapter = oneLine(s, 80); cur = null; continue; }
    if ((!tail || !add) && RE_ADD.test(s)) { tail = false; add = true; chapter = '부칙'; cur = null; if (s.replace(/\s/g, '') !== '부칙') push({ type: 'raw', lines: [line], note: true }); cur = null; continue; }
    if (started && RE_SIGN.test(s)) { tail = true; push({ type: 'sign', title: '서명', chapter: '', lines: [line] }); continue; }
    if (started && s.length <= 40 && !/다\.?$/.test(s) && RE_ANNEX.test(s) && !RE_ANNEX_CITE.test(s)) { tail = true; push({ type: 'annex', title: oneLine(s, 30), chapter: '', lines: [line] }); continue; }
    m = hasArt ? RE_ART.exec(s) : null;
    if (tail && m && m[3]) { // 별표·서명 안의 조 모양 줄: 앞 조에서 이어지는 번호면 본문이다. 어느 쪽이든 그 별표·서명 줄은 확인 대상.
      cur.headIn = true;
      if (!m[2] && last[add] > 0 && Number(m[1]) === last[add] + 1) tail = false;
    }
    if (!tail && isArticleHead(m)) {
      if (!m[2]) last[add] = Number(m[1]);
      started = true;
      push({ no: m[1].replace(/^0+(?=\d)/, '') + (m[2] ? '의' + m[2] : ''), title: oneLine(m[3] || m[4], 80), lines: m[3] && m[4] ? [m[4]] : [] });
      continue;
    }
    if (!hasArt && !tail && (m = RE_ITEM.exec(s))) { started = true; push({ type: 'item', no: m[1], lines: [m[2]] }); continue; }
    if (!cur) { if (!s) continue; push({ type: started ? 'raw' : 'preamble', title: started ? '' : '전문' }); }
    cur.lines.push(line);
  }
  const made = out.map((p) => ({ ...p, body: p.lines.join('\n').replace(/^\n+|\s+$/g, '') })).filter((p) => p.body || (p.type === 'article' && p.title));
  if (!made.some((p) => p.type === 'article' || p.type === 'item')) {
    const pieces = unsplit(text, '조를 찾지 못함');
    return { pieces, chars: pieces.reduce((n, p) => n + p.body.length, 0), articles: 0, doubts: pieces.length, cut };
  }
  const prev = { false: 0, true: 0 }, pieces = [];
  for (const p of made) {
    let flag = 'ok', why = null, topics = [];
    if (p.type === 'raw') { flag = p.note ? 'ok' : 'unsplit'; why = p.note ? null : '어느 조인지 알 수 없음'; }
    if (p.headIn) { flag = 'doubt'; why = `${p.type === 'sign' ? '서명' : '별표'} 뒤에 조 모양 글 · 본문인지 확인`; }
    if (p.type === 'article' || p.type === 'item') {
      const n = parseInt(p.no, 10), was = prev[p.add], unit = p.type === 'article' ? '조' : '항';
      if (!/의/.test(p.no)) {
        if (n === was) { flag = 'doubt'; why = `${unit} 번호 겹침 · 제${n}${unit}가 두 번`; }
        else if (n !== was + 1) { flag = 'doubt'; why = `${unit} 번호 건너뜀 · 제${was}${unit} 다음 제${n}${unit}`; }
        prev[p.add] = n;
      }
      if (p.type === 'article' && !p.body) { flag = 'doubt'; why = '본문 없음'; }
      if (p.body.length > DOUBT_CHARS) { flag = 'doubt'; why = `긴 ${unit} · ${p.body.length.toLocaleString('en-US')}자`; }
      const basis = p.title || p.body.slice(0, 40);
      topics = TOPIC_RULES.filter((r) => r[1].test(basis)).slice(0, 2).map((r) => r[0]);
    }
    const parts = chunkBody(p.body);
    parts.forEach((body, i) => pieces.push({
      piece_type: p.type, chapter: p.chapter || null, in_addendum: !!p.add && p.type !== 'sign' && p.type !== 'annex',
      article_no: p.no || null, title: p.title || null, body, topics, topics_by: 'rule',
      flag: parts.length > 1 && flag === 'ok' ? 'doubt' : flag,
      flag_reason: parts.length > 1 ? `긴 글 · 이어지는 줄 ${i + 1}/${parts.length}` : why,
    }));
  }
  if (pieces.length > PIECES_MAX) {
    const whole = unsplit(text, '조항이 너무 많음');
    return { pieces: whole, chars: whole.reduce((n, p) => n + p.body.length, 0), articles: 0, doubts: whole.length, cut };
  }
  return {
    pieces, chars: pieces.reduce((n, p) => n + p.body.length, 0),
    articles: made.filter((p) => p.type === 'article' || p.type === 'item').length,
    doubts: pieces.filter((p) => p.flag !== 'ok').length, cut,
  };
}

// 조항 이름(화면·읽기 도구가 같은 글자를 쓴다): '제6조', '부칙 제1조', '2.', '전문', '서명', '별표', '못 나눔'.
export function pieceLabel(p) {
  const t = p.piece_type;
  return t === 'article' ? `${p.in_addendum ? '부칙 ' : ''}제${String(p.article_no || '').replace(/^(\d+)(의\d+)?$/, '$1조$2')}` : t === 'item' ? `${p.article_no}.` : t === 'preamble' ? '전문'
    : t === 'sign' ? '서명' : t === 'annex' ? '별표' : '못 나눔';
}
export const pieceCite = (p) => pieceLabel(p) + (p.title && p.piece_type === 'article' ? `(${p.title})` : '');
