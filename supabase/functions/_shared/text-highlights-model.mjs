// Source of truth: app/text-highlights-model.mjs.
// Deployment-local copy; the regression compares everything below this banner byte for byte.
// S53-5 NEWS-밑줄모으기(시안 docs/design/mockups/news-highlights.html #2090): 원문에서 고른 글(밑줄)의 순수 계산. DOM·네트워크 없음.
// 저장 표는 public.app_news_highlights(DB 20261108070000 — 자기 작업공간 주인만, 고치기는 메모만). 화면 쪽은 text-highlights.js·text-select-bar.js·now-highlights.js.
// 글자 제한은 DB 검사와 같다: 고른 글 1~4000자, 앞뒤 글 각 60자, 메모 1~2000자, 제목 500자·매체 200자(제어 문자 없음), 주소 http(s) 2000자.

export const QUOTE_MAX = 4000, EDGE = 60, MEMO_MAX = 2000;
// note: 노트 본문에서 고른 밑줄(S62-17 NOTE-노트에서도밑줄, DB 20261115194000 — source_id = app_notes.id, 노트 원문은 서버 app_notes 그대로).
// reading: 읽을 거리 원문 사본에서 고른 밑줄(S68-09 READ-읽을거리함, DB 20261122100000 — source_id = app_reading_items.id).
// brief: 브리핑 룸 자료 보기에서 고른 밑줄(S69-86 BRIEF-밑줄노트, DB 20261125010000 — source_id = app_documents.id, 출처 사본은 자료 이름·브리핑 날짜).
export const HL_TYPES = Object.freeze(['news', 'outside', 'telegram', 'note', 'reading', 'brief', 'study']); // study = 생활 › 공부에서 읽는 글(DB 20270210000000)
// S70-16 UI-고른글메뉴·형광펜(시안 docs/design/mockups/highlight-underline-options.html): 같은 표의 한 줄에 모양(mark_kind)과 색(mark_color) 칸
// (DB 20261125090000). mark_kind 비움 = 지금까지의 '밑줄 저장', 'highlight' = 형광펜. V91-HL4(사용자 2026-12-08 '형광펜 칠하는게 곧 밑줄 저장'):
// 칠하기 = 저장 — 형광 줄도 옛 밑줄 줄과 함께 모아 보기([밑줄] 목록·개수·찾기)에 나온다(isCollected).
// 색은 톤다운 다섯 가지(DB 검사와 같음), 비면 노랑. 표시 하나 = 원본 종류 + 원본 id + 위치(고른 글·앞뒤 글) + 모양 + 색.
// V89-HL2(사용자 결정 2026-12-08, 시안 docs/design/approved/read-highlight-memo-bookmark.html 1-가): 여덟 색 = 옅은 넷(노랑·초록·파랑·분홍) + 진한 넷(주황·진한 초록·진한 파랑·진한 분홍).
// 앞 다섯 값은 DB 20261125113000 그대로(기존 줄 보존), 뒤 셋은 DB 20261208170000이 더한다. 진한 노랑 자리는 서버 이름 orange를 그대로 쓴다(기존 줄이 그대로 맞게 — V90-HL3: 화면 색·이름만 시안의 진한 노랑).
// 화면 토큰 이름은 밑줄 대신 '-'(공용 색 칸 color-swatch.mjs가 var(--소문자-숫자-줄표)만 받는다): deep_green → --kptu-hl-mark-deep-green.
export const MARK_COLORS = Object.freeze(['yellow', 'green', 'blue', 'pink', 'orange', 'deep_green', 'deep_blue', 'deep_pink']);
export const OLD_MARK_COLORS = Object.freeze(['yellow', 'green', 'blue', 'pink', 'orange']);
export const MARK_COLOR_NAMES = Object.freeze({yellow: '노랑', green: '초록', blue: '파랑', pink: '분홍', orange: '진한 노랑', deep_green: '진한 초록', deep_blue: '진한 파랑', deep_pink: '진한 분홍'});
export const DEFAULT_COLOR = 'yellow';
export const markColor = v => (MARK_COLORS.includes(v) ? v : DEFAULT_COLOR);
export const markToken = v => markColor(v).replace(/_/g, '-');
// 서버(DB 20261208170000 적용 전)가 거절할 수 있는 새 색인가 — 거절되면 화면은 '옛 다섯 색으로' 한 줄 안내만 한다.
export const isNewColor = v => MARK_COLORS.includes(v) && !OLD_MARK_COLORS.includes(v);
// 메모(app_memos, 결정 G): 고른 글에 단 메모는 고른 글 사본(quote, DB 1~1000자)으로 글 안 자리를 찾는다. 1000자를 넘는 고른 글은 앞 1000자.
export const MEMO_QUOTE_MAX = 1000;
export function memoQuote(text) {
  const t = String(text ?? '').replace(/\r\n?/g, '\n').replace(/[ \t\f\v ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return t ? t.slice(0, MEMO_QUOTE_MAX).trim() || null : null;
}
export const isHighlight = h => h?.mark_kind === 'highlight';
// 진짜 밑줄(요청 5559번): 형광 줄과 한 식구다 — 같은 줄(mark_kind 'highlight'·색)에 모양 칸(mark_style, DB 20270206000000)만 다르다. 비움 = 칠하기(지금까지의 모든 형광 줄),
// 'underline' = 글자 아래 선. 그래서 댓글·연결·모아 보기·지우기가 형광펜과 같은 길을 그대로 쓴다. 옛 '밑줄 저장' 줄(mark_kind 비움)은 이 모양이 아니다(모양·기록 그대로).
export const FILL = 'fill', UNDERLINE = 'underline';
export const STYLE_NAMES = Object.freeze({fill: '형광펜', underline: '밑줄'});
export const styleOf = v => (v === UNDERLINE ? UNDERLINE : FILL);
export const markStyle = h => (isHighlight(h) ? styleOf(h.mark_style) : FILL);
export const isUnderline = h => markStyle(h) === UNDERLINE;
export const otherStyle = v => (styleOf(v) === UNDERLINE ? FILL : UNDERLINE);
// HLS1(요청 3946번, 사용자 2026-12-09): 읽을 거리 글 아래 AI '요약'·'시사점' 칸에도 칠한다. 줄마다 어느 칸인지(source_part, DB 20261209230000):
// 비움 = 글 본문(지금까지의 모든 줄), 'summary' = 요약 칸, 'implications' = 시사점 칸. 위치(고른 글·앞뒤 글)는 그 칸 글자 기준이라
// 칠하기·자리 찾기·메모 한 줄·지우기는 모두 같은 칸 줄끼리만 본다(같은 글자가 본문과 요약에 함께 있어도 섞이지 않게). 칸은 넣을 때만 정한다.
export const PART_BODY = 'body';
export const HL_PARTS = Object.freeze(['summary', 'implications']);
export const PART_NAMES = Object.freeze({summary: '요약', implications: '시사점'});
export const markPart = h => (HL_PARTS.includes(h?.source_part) ? h.source_part : PART_BODY);
export const partOf = src => (HL_PARTS.includes(src?.part) ? src.part : PART_BODY);
export const partName = h => PART_NAMES[markPart(h)] || '';
// 칸 글이 다시 만들어져(AI 요약 갱신) 그 칸 형광펜 자리를 못 찾을 때 그 칸 아래 한 줄(형광펜·메모는 지우지 않는다 — 밑줄 목록에 그대로).
export const partGoneLine = (part, n) => `${PART_NAMES[part] || '이 칸'}이 새로 만들어져 형광펜 ${n}개 자리를 못 찾았어요 · 형광펜·댓글은 밑줄 목록에 그대로 있어요`;
// 칸 형광펜을 열었는데 그 칸에서 자리를 못 찾을 때(공용 revealMark의 안내 대신).
export const partGone = part => `${PART_NAMES[part] || '이 칸'}이 새로 만들어져 형광펜 자리를 못 찾았어요 · 형광펜은 그대로 있어요`;
// 메모(app_memos)는 칸 칸이 없다 — 그 메모의 고른 글을 덮는 형광 줄의 칸을 따른다(memosOfRow와 같은 '고른 글이 칠한 글 안' 규칙).
// 본문 형광 줄이 덮으면 본문, 아니면 가장 좁게 덮는 칸 줄의 칸, 덮는 줄이 없으면 본문(지금까지의 메모 그대로). marks = 같은 글의 모든 줄.
export function memoPart(memo, marks) {
  const q = strip(memo?.quote);
  if (!q) return PART_BODY;
  let best = null;
  for (const h of Array.isArray(marks) ? marks : []) {
    if (!isHighlight(h) || h.source_type !== memo.target_type || h.source_id !== memo.target_id) continue;
    const t = strip(h.quote);
    if (!t || !t.includes(q)) continue;
    const part = markPart(h);
    if (part === PART_BODY) return PART_BODY;
    if (!best || t.length < best.len) best = {part, len: t.length};
  }
  return best ? best.part : PART_BODY;
}
// 모아 보기(노트 [밑줄]·저장한 글 [밑줄]·News [밑줄]·밑줄 개수·찾기)에 나오는 줄 = 모든 줄(옛 밑줄 + 형광펜, V91-HL4 — S70-16의 '형광은 글 안에만'을 바꿈).
export const isCollected = h => !!h && typeof h === 'object';
// 목록 줄 앞 세로 띠 색: 형광 줄은 그 형광 색(공용 색 칸 hl-c-<색>), 옛 밑줄 줄은 ''(갈색 띠 그대로).
export const rowColorClass = h => (isHighlight(h) ? `hl-c-${markToken(h.mark_color)}` : '');
// 형광 줄에 단 메모(결정 G — 메모 표 app_memos, 고른 글 사본 quote로 자리를 찾는다): 같은 글(대상 종류·id)의 메모 중
// 고른 글이 이 형광 줄의 글 안에 드는 것(빈칸 무시). 같은 메모가 더 짧은 다른 형광 줄에도 들면 그 줄(가장 좁게 덮는 줄)에만 붙인다.
// others = 같은 글의 다른 형광 줄들. 옛 밑줄 줄(메모는 그 줄의 memo 칸)은 []. 순수 계산.
export function memosOfRow(h, memos, others = []) {
  if (!isHighlight(h) || typeof h.quote !== 'string') return [];
  const mine = strip(h.quote);
  if (!mine) return [];
  const rest = (Array.isArray(others) ? others : []).filter(x => isHighlight(x) && x.id !== h.id && x.source_type === h.source_type && x.source_id === h.source_id).map(x => strip(x.quote)).filter(Boolean);
  return (Array.isArray(memos) ? memos : []).filter(m => {
    if (!m || m.target_type !== h.source_type || m.target_id !== h.source_id || typeof m.quote !== 'string') return false;
    const q = strip(m.quote);
    if (!q || !mine.includes(q)) return false;
    return !rest.some(r => r.length < mine.length && r.includes(q));
  });
}
// 마지막에 쓴 형광 색: 내 형광 줄 중 가장 최근에 칠하거나 색을 바꾼 줄의 색(서버 줄에서 읽으므로 다른 기기에서도 같다). 없으면 노랑.
export const lastColor = list => { const h = lastUsed(list); return h ? markColor(h.mark_color) : DEFAULT_COLOR; };
// 마지막에 쓴 모양(칠하기·밑줄)도 같은 줄에서 읽는다. 없으면 칠하기.
export const lastStyle = list => markStyle(lastUsed(list));
function lastUsed(list) {
  let best = null, at = -Infinity;
  for (const h of Array.isArray(list) ? list : []) {
    if (!isHighlight(h)) continue;
    const t = Math.max(Date.parse(h.updated_at || '') || -Infinity, Date.parse(h.created_at || '') || -Infinity);
    if (t > at) { at = t; best = h; }
  }
  return best;
}
// 고른 자리 [start, end)와 겹치는 형광 표시(칠한 자리 목록 ranges = markRanges 답, rows = 그 글의 줄들). 첫 번째만.
export function highlightAt(ranges, rows, start, end) {
  const byId = new Map((Array.isArray(rows) ? rows : []).map(h => [h.id, h]));
  for (const r of Array.isArray(ranges) ? ranges : []) {
    const h = byId.get(r.id);
    if (isHighlight(h) && start < r.end && r.start < end) return h;
  }
  return null;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const oneLine = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const httpUrl = v => (typeof v === 'string' && /^https?:\/\/\S+$/.test(v.trim()) && v.trim().length <= 2000 ? v.trim() : '');
const iso = v => { const t = typeof v === 'string' || v instanceof Date ? Date.parse(v) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : null; };

// 고른 글: 앞뒤 빈칸만 걷는다(문단 줄바꿈은 그대로). 4000자를 넘으면 ''(저장하지 않음 — 화면이 '너무 길어요'를 알린다).
export function cleanQuote(text) {
  const t = String(text ?? '').replace(/\r\n?/g, '\n').replace(/[ \t\f\v ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return t && t.length <= QUOTE_MAX ? t : '';
}
export const tooLong = text => String(text ?? '').trim().length > QUOTE_MAX;
export function cleanMemo(text) {
  const t = String(text ?? '').trim();
  return t ? t.slice(0, MEMO_MAX) : null;
}
// 앞뒤 글(다시 열 때 같은 자리를 찾는 실마리). full = 글 칸 전체 글자, start/end = 고른 자리.
export function edgesOf(full, start, end) {
  const s = String(full ?? '');
  return {prefix: s.slice(Math.max(0, start - EDGE), Math.max(0, start)), suffix: s.slice(Math.max(0, end), Math.max(0, end) + EDGE)};
}
// 출처: {type, id, title, media, date, url}. 모양이 틀리면 null(저장하지 않음).
export function cleanSource(src) {
  if (!src || !HL_TYPES.includes(src.type) || !UUID.test(String(src.id || ''))) return null;
  return {type: src.type, id: String(src.id), title: oneLine(src.title, 500) || null, media: oneLine(src.media, 200) || null, date: iso(src.date), url: httpUrl(src.url) || null,
    ...(HL_PARTS.includes(src.part) ? {part: src.part} : {})}; // 칸은 요약·시사점 칸에서 고른 글만(본문 출처 모양은 그대로)
}
// 서버에 넣을 한 줄(authenticated가 넣을 수 있는 열만). 모양이 틀리면 null.
// mark: {kind: 'highlight', color} 이면 형광 줄(메모 없음). 비우면 지금까지의 밑줄 줄 — 새 칸을 보내지 않는다(DB 적용 전에도 밑줄 저장은 그대로 된다).
export function highlightBody(workspaceId, src, quote, {prefix = '', suffix = ''} = {}, memo = null, mark = null) {
  const s = cleanSource(src), q = cleanQuote(quote);
  if (!s || !q || typeof workspaceId !== 'string' || !workspaceId) return null; // 작업공간 열쇠는 서버(외래 키·RLS)가 확인
  const body = {workspace_id: workspaceId, source_type: s.type, source_id: s.id, quote: q, quote_prefix: String(prefix).slice(-EDGE), quote_suffix: String(suffix).slice(0, EDGE),
    memo: cleanMemo(memo), source_title: s.title, source_media: s.media, source_date: s.date, source_url: s.url};
  if (mark?.kind === 'highlight') Object.assign(body, {memo: null, mark_kind: 'highlight', mark_color: markColor(mark.color), ...(styleOf(mark.style) === UNDERLINE ? {mark_style: UNDERLINE} : {})}); // 모양 칸은 밑줄만 보낸다(DB 적용 전에도 칠하기는 그대로)
  if (s.part) body.source_part = s.part; // HLS1: 본문은 칸을 보내지 않는다(DB 적용 전에도 본문 칠하기는 그대로 된다)
  return body;
}
// 출처 꼬리표(노트 › 밑줄 목록 줄 앞): 노트 · 텔레그램 · News(뉴스 기사·사회운동 글).
export const sourceTag = h => (h?.source_type === 'note' ? '노트' : h?.source_type === 'telegram' ? '텔레그램' : h?.source_type === 'reading' ? '저장한 글' : h?.source_type === 'brief' ? '자료 요약' : h?.source_type === 'study' ? '공부' : '읽을 거리');
// 노트 밑줄의 원문 글이 바뀌어 고른 글이 노트에 없는가(노트 › 밑줄 줄의 '원문이 바뀌었어요' 작은 표시). text = 노트 글자(raw_text),
// 노트가 없으면(null) 바뀐 것으로 본다. 빈칸·줄바꿈과 마크다운 기호(* _ # > ` ~ | [ ] ( ) \ -)는 빼고 비교한다(읽기 화면은 기호 없이 그려지므로).
const loose = v => String(v ?? '').replace(/[\s*_#>`~|[\]()\\-]+/g, '');
export function quoteGone(text, quote) {
  if (typeof text !== 'string') return true;
  const q = loose(quote);
  return !q || !loose(text).includes(q);
}
// 다시 열었을 때 자리 찾기: 빈칸·줄바꿈을 빼고 비교한다(고른 글은 문단 줄바꿈이 들어 있고, 칸 글자는 문단 사이 빈칸이 없다).
// 고른 글이 나오는 곳 중 앞뒤 글이 가장 많이 맞는 곳. 원문이 바뀌어 없으면 null(밑줄 글은 [밑줄] 탭에 그대로 남는다). 답의 start/end는 원래 글자 자리.
const strip = v => String(v ?? '').replace(/\s+/g, '');
// 빈칸을 뺀 글자 줄 flat과, 그 글자가 원래 글의 몇 번째인지 pos.
function flatOf(s) {
  const pos = [];
  let flat = '';
  for (let i = 0; i < s.length; i++) if (!/\s/.test(s[i])) { flat += s[i]; pos.push(i); }
  return {flat, pos};
}
// full은 글 칸 글자 그대로이거나 {text, was: {text}} — was는 그 칸이 예전에 글자로만 그려질 때의 글자(요청 5504번: 저장한 글의 직접 쓴 글).
// 그때 그은 밑줄은 '- '·'1. '·'[사진]'처럼 지금 칸에 없는 글자를 물고 있을 수 있다. 앞뒤 글까지 지금 칸과 다 맞지 않으면 옛 글자에서 자리를 찾아 지금 칸의 같은 글자로 옮긴다.
const textOf = full => String((full && typeof full === 'object' ? full.text : full) ?? '');
export function locate(full, h) {
  const now = bestIn(textOf(full), h), was = full && typeof full === 'object' ? full.was : null;
  if (was && !(now && now.sc === now.max)) {
    const old = bestIn(textOf(was), h), moved = old && (!now || old.sc > now.sc) ? carry(was, textOf(full), old) : null;
    if (moved) return moved;
  }
  return now ? {start: now.pos[now.at], end: now.pos[now.at + now.len - 1] + 1} : null;
}
function bestIn(s, h) {
  const q = strip(h?.quote);
  if (!q) return null;
  const {flat, pos} = flatOf(s);
  const pre = strip(h.quote_prefix), suf = strip(h.quote_suffix);
  const score = i => {
    let a = 0, b = 0;
    while (a < pre.length && flat[i - 1 - a] === pre[pre.length - 1 - a]) a++;
    while (b < suf.length && flat[i + q.length + b] === suf[b]) b++;
    return a + b;
  };
  let best = null, at = flat.indexOf(q);
  while (at >= 0) {
    const sc = score(at);
    if (!best || sc > best.sc) best = {at, sc};
    at = flat.indexOf(q, at + 1);
  }
  return best && {...best, len: q.length, max: pre.length + suf.length, pos};
}
// 공유 표시(요청 5543번): 공개로 나가는 글자(full)에서 표시 자리를 찾아, 그 공개 글자만으로 고른 글·앞뒤 글을 다시 만든다(빈칸 뺀 글자 — 자리 찾기는 빈칸을 보지 않는다).
// 공개 글에 없는 고른 글은 null: 공개에서 뺀 부분의 글자가 고른 글·앞뒤 글 사본에 실려 나가지 않는다. 받는 화면은 이 값으로 같은 locate를 돌린다.
export function publicSpot(full, h) {
  const s = textOf(full), b = bestIn(s, h);
  if (!b) return null;
  const {flat} = flatOf(s);
  return {quote: flat.slice(b.at, b.at + b.len), quote_prefix: flat.slice(Math.max(0, b.at - EDGE), b.at), quote_suffix: flat.slice(b.at + b.len, b.at + b.len + EDGE)};
}
// 옛 글자의 자리(old) → 지금 칸(text)의 자리. 두 글을 한 번 견줘 둔 짝(was.pair)을 다시 쓴다. 고른 글자가 하나도 남지 않았으면 null.
function carry(was, text, old) {
  if (was.pair?.text !== text) { const now = flatOf(text); was.pair = {text, pos: now.pos, to: lineUp(flatOf(was.text).flat, now.flat)}; }
  const {pos, to} = was.pair;
  if (!to) return null;
  let from = -1, last = -1;
  for (let i = old.at; i < old.at + old.len; i++) if (to[i] >= 0) { if (from < 0) from = to[i]; last = to[i]; }
  return from < 0 ? null : {start: pos[from], end: pos[last] + 1};
}
// 빈칸 뺀 두 글 a → b에서 같은 글자끼리의 짝(가장 적게 빼고 더하는 견주기, Myers). 답: a의 글자마다 b의 자리(없으면 -1). 너무 다르면 null.
export const LINE_UP_MAX = 2000;
export function lineUp(a, b) {
  const to = new Int32Array(a.length).fill(-1);
  let head = 0, tail = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) { to[head] = head; head++; }
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) { tail++; to[a.length - tail] = b.length - tail; }
  const n = a.length - head - tail, m = b.length - head - tail, most = Math.min(n + m, LINE_UP_MAX), mid = most + 1;
  const far = new Int32Array(2 * mid + 1), trail = [];
  for (let d = 0; d <= most; d++) {
    trail.push(far.slice(mid - d, mid + d + 1)); // 이 걸음을 밟기 전의 값(k = -d..d) — 되짚을 때 쓴다
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && far[mid + k - 1] < far[mid + k + 1]) ? far[mid + k + 1] : far[mid + k - 1] + 1;
      while (x < n && x - k < m && a[head + x] === b[head + x - k]) x++;
      far[mid + k] = x;
      if (x < n || x - k < m) continue;
      for (let y = m; d >= 0; d--) {
        const was = trail[d], kk = x - y, at = j => was[j + d] ?? 0;
        const prev = kk === -d || (kk !== d && at(kk - 1) < at(kk + 1)) ? kk + 1 : kk - 1, px = d ? at(prev) : 0, py = d ? px - prev : 0;
        while (x > px && y > py) { x--; y--; to[head + x] = head + y; }
        x = px; y = py;
      }
      return to;
    }
  }
  return null;
}
// HL-밑줄위치로: 밑줄 줄을 눌러 글을 열 때 갈 자리. 정확한 자리(locate)가 없으면(글이 조금 바뀜) 고른 글의 같은 문장 → 앞머리 글자를 같은 글에서 찾아
// 가장 가까운 곳으로. 그래도 없으면 null(맨 위 + 짧은 안내). 답: {start, end, exact} — start/end는 원래 글자 자리, exact = 저장한 자리 그대로 찾았나.
export const SPOT_MIN = 8;
export function spotOf(full, h) {
  const exact = locate(full, h);
  if (exact) return {...exact, exact: true};
  const s = textOf(full), q = strip(h?.quote);
  if (q.length < SPOT_MIN) return null;
  const {flat, pos} = flatOf(s);
  const tries = [];
  for (const sentence of String(h.quote).split(/[.!?。…]+\s*|\n+/)) { const t = strip(sentence); if (t.length >= SPOT_MIN) tries.push(t); }
  for (const n of [24, 16, SPOT_MIN]) if (q.length > n) tries.push(q.slice(0, n));
  for (const t of tries) {
    const at = flat.indexOf(t);
    if (at >= 0) return {start: pos[at], end: pos[at + t.length - 1] + 1, exact: false};
  }
  return null;
}
// 눈에 보이는 띠([bandTop, bandBottom], 머리 줄 아래~하단바 위) 안에서 밑줄 첫 줄(top·height)을 어디에 놓을지: 띠 위쪽 3분의 1 자리(앞 글이 조금 보이게).
// 띠보다 큰 밑줄은 첫 줄이 띠 맨 위에 오게. 답 = 지금 위치에서 더 스크롤할 양(+ 아래로). 이미 그 자리 근처(±tol)면 0.
export function jumpDelta({top, height, bandTop, bandBottom, tol = 2}) {
  const room = Math.max(0, bandBottom - bandTop), line = Math.max(0, Math.min(height, room));
  const want = line >= room * 0.6 ? bandTop : bandTop + Math.max(0, (room - line) * 0.3);
  const d = top - want;
  return Math.abs(d) <= tol ? 0 : d;
}
// 칠하기와 밑줄은 서로 다른 켜에 그린다: 같은 글자에 둘을 함께 쓸 수 있고, 같은 모양끼리 겹치면 지금처럼 먼저 찾은 것만. 답: [칠한 자리(옛 밑줄 줄 포함), 밑줄 자리] — 이 차례로 감싸면 밑줄이 안쪽이다.
export const markLayers = (full, list) => [FILL, UNDERLINE].map(s => markRanges(full, (Array.isArray(list) ? list : []).filter(h => markStyle(h) === s)));
// 겹치는 밑줄은 먼저 찾은 것만 칠한다(새 것이 위 — 목록 차례 그대로). 답: [{start, end, id}] 앞에서 뒤 차례.
export function markRanges(full, list) {
  const out = [];
  for (const h of Array.isArray(list) ? list : []) {
    const r = locate(full, h);
    if (r && !out.some(o => r.start < o.end && o.start < r.end)) out.push({...r, id: h.id});
  }
  return out.sort((a, b) => a.start - b.start);
}
// V90-HL3: 칠한 곳(mark)을 지울 때 함께 지울 메모 = 그 칠 자리와 겹치는 메모 중, 같은 글의 다른 칠이 아직 덮고 있지 않은 것.
// full = 글 칸 글자, memos = 그 글의 메모들(quote 있는 것), mark = 지울 형광 줄, others = 그 글의 다른 형광 줄들. 순수 계산(DOM·서버 없음).
export function memosUnderMark(full, memos, mark, others) {
  const ranges = list => markLayers(full, list).flat();
  const mine = ranges([mark]).find(r => r.id === mark?.id);
  if (!mine) return [];
  const rest = ranges((Array.isArray(others) ? others : []).filter(h => h && h.id !== mark.id));
  const hit = (a, b) => a.start < b.end && b.start < a.end;
  const byId = new Map((Array.isArray(memos) ? memos : []).map(m => [m.id, m]));
  return memoSpots(full, memos).filter(sp => hit(sp, mine) && !rest.some(r => hit(sp, r))).map(sp => byId.get(sp.id)).filter(Boolean);
}
// 결정 G 메모 한 줄: 글 칸 글자 full에서 고른 글 메모(memos = app_memos 줄, quote 있는 것)의 자리. 못 찾는 메모(원문이 바뀜)는 뺀다
// (메모 탭에는 그대로 남는다). 답: [{id, body, start, end}] 끝 자리 차례(같은 문단의 메모는 쓴 차례 — 오래된 것이 위).
export function memoSpots(full, memos) {
  const out = [];
  for (const m of Array.isArray(memos) ? memos : []) {
    if (!m?.id || typeof m.quote !== 'string' || !m.quote.trim() || typeof m.body !== 'string') continue;
    const r = locate(full, {quote: m.quote});
    if (r) out.push({id: m.id, body: m.body, start: r.start, end: r.end, at: Date.parse(m.created_at || '') || 0});
  }
  return out.sort((a, b) => a.end - b.end || a.at - b.at).map(({at, ...x}) => x);
}

const dayOf = v => { const t = Date.parse(v || ''); if (!Number.isFinite(t)) return ''; const d = new Date(t + 9 * 3600e3); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
export const shortDay = v => { const d = dayOf(v); return d ? `${d.slice(5, 7)}/${d.slice(8)}` : ''; };
// 출처 한 줄: 매체 · 날짜 · 제목 · 칸(요약·시사점 칸 줄만, HLS1).
export function sourceLine(h) {
  return [h?.source_media, dayOf(h?.source_date), h?.source_title, partName(h)].map(v => (typeof v === 'string' ? v.trim() : '')).filter(Boolean).join(' · ');
}
// [노트로]: 고른 글(밑줄 여러 개면 차례로) + 메모 + 출처(매체·제목·날짜·원래 주소). 노트 제목은 첫 출처 제목(없으면 '밑줄').
export function noteOf(list) {
  const rows = (Array.isArray(list) ? list : []).filter(h => h && typeof h.quote === 'string' && h.quote.trim());
  if (!rows.length) return null;
  const parts = rows.map(h => [h.quote.trim().split('\n').map(l => `> ${l}`).join('\n'), h.memo ? `댓글: ${String(h.memo).trim()}` : '',
    ['출처: ' + (sourceLine(h) || '—'), h.source_url ? h.source_url : ''].filter(Boolean).join('\n')].filter(Boolean).join('\n\n'));
  const first = rows[0].source_title && String(rows[0].source_title).trim();
  const title = (rows.length > 1 ? `밑줄 ${rows.length}개 · ` : '밑줄 · ') + (first || '모음');
  return {title: title.slice(0, 80), raw_text: parts.join('\n\n---\n\n')};
}
// [답글](S69-86): 고른 글 + 내 메모 + 출처를 노트 한 장으로(밑줄은 저장하지 않음). 메모가 없으면 null. 노트 제목은 '답글 · 출처 제목'.
export function replyNoteOf(draft, memo) {
  const m = cleanMemo(memo), q = typeof draft?.quote === 'string' ? draft.quote.trim() : '';
  if (!m || !q) return null;
  const n = noteOf([{...draft, memo: m}]);
  const first = draft.source_title && String(draft.source_title).trim();
  return {title: `댓글 · ${first || '선택한 글'}`.slice(0, 80), raw_text: n.raw_text};
}
// [복사]·[공유]: 고른 글 + 출처 한 줄 + 주소.
export function copyOf(h) {
  return [String(h?.quote ?? '').trim(), sourceLine(h), h?.source_url || ''].filter(Boolean).join('\n\n');
}
// 찾기 칸: 밑줄 글·메모·제목·매체 글자(띄어쓰기·대소문자 무시).
const squash = v => String(v ?? '').replace(/\s+/g, '').toLowerCase();
export function hlHit(h, query) {
  const n = squash(query);
  return !n || [h?.quote, h?.memo, h?.source_title, h?.source_media].some(v => squash(v).includes(n));
}
// 고른 칸 출처 → 밑줄 한 줄 모양(저장 전 [노트로]·[복사]에 쓴다).
export function draftOf(src, quote) {
  const s = cleanSource(src) || {};
  return {quote: cleanQuote(quote), memo: null, source_title: s.title || null, source_media: s.media || null, source_date: s.date || null, source_url: s.url || null, ...(s.part ? {source_part: s.part} : {})};
}
// MML1(요청 3961 '메모를 밑줄처럼'): 메모 하나가 달린 형광 줄 — memosOfRow의 거꾸로. 같은 글(대상 종류·id)의 형광 줄 중
// 메모의 고른 글(quote)이 그 줄 글 안에 드는 것, 여럿이면 가장 좁게 덮는 줄(memosOfRow와 같은 판정 — 목록 줄의 색 막대가 그 형광 색).
// 고른 글이 없는 메모(글 전체에 단 메모)·옛 밑줄 줄만 있는 글은 null. 순수 계산.
export function markOfMemo(memo, marks) {
  if (!memo || typeof memo.quote !== 'string') return null;
  const q = strip(memo.quote);
  if (!q) return null;
  let best = null, bestLen = Infinity;
  for (const h of Array.isArray(marks) ? marks : []) {
    if (!isHighlight(h) || h.source_type !== memo.target_type || h.source_id !== memo.target_id || typeof h.quote !== 'string') continue;
    const mine = strip(h.quote);
    if (mine && mine.includes(q) && mine.length < bestLen) { best = h; bestLen = mine.length; }
  }
  return best;
}
