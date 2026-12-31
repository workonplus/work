// Source of truth: app/ed-schema.mjs.
// Deployment-local copy; the regression compares everything below this banner byte for byte.
// ED-통합편집기 ①a: the one description of the editor's saved form "ed1" (docs/design/unified-editor.md 3.1·3.2), with no
// editor library in it. The editor (ed-editor.js) builds its ProseMirror schema from these names, and the readers
// (ed-render.mjs: Web2 and the Web1 share page) and the text exports (ed-text.mjs) read the same names.
// Saved form: {v:'ed1', doc:{type:'doc', content:[…]}}. Format is structure, never markdown marks: a typed "1." stays text.
// ED-기본기보강 added only optional attributes and marks (align right·justify, indent, cell colwidth, color,
// highlight), so every document saved before still reads the same and stays 'ed1'; an older reader drops what it does not know.
// cleanDoc is an allowlist: unknown nodes, marks and attributes are dropped, text is kept, links keep only http(s)·mailto.
// The Web1 reader imports this file (through ed-render.mjs), so it keeps to syntax older Samsung Internet parses:
// no ?. ?? replaceChildren structuredClone .at( (BUG-공유페이지삼성).

export const DOC_VERSION = 'ed1';
// Paragraph styles shown in the [본문 2 ▾] menu, in menu order: [value, label]. Headings are their own node (level 1–3).
export const TEXT_STYLES = [['h1', '제목 1'], ['h2', '제목 2'], ['h3', '제목 3'], ['body1', '본문 1'], ['body2', '본문 2'], ['body3', '본문 3']];
export const BODY_STYLES = ['body1', 'body2', 'body3'];
export const DEFAULT_BODY = 'body2';
// ED-기본기보강: right and justify join left and center (left is saved as no align). indent: 들여쓰기 steps 1–8 (0 = none).
export const ALIGNS = ['left', 'center', 'right', 'justify'];
// ED-서식줄펼침: list marker shapes. A list's `marker` is one of these names, or absent (= automatic by nesting depth:
// bullets • ◦ ▪ ▪…, numbers 1. → 1) → (1) → ① → ①…). Saved on the list node, read the same by every reader and export.
export const BULLET_MARKERS = ['disc', 'dash', 'circle', 'square'];
// NOTE-노션편집 ①(나) 할 일 체크: a bullet list saved with marker 'check' draws a box before each item; an item's checked attr (true)
// draws it ticked. Not one of the [목록 ▾] shapes (it comes from the '/' list and the block menu).
export const CHECK_MARKER = 'check';
// S69-97: 구글 할 일 id 모양(google-tasks pick과 같음).
export const GTASK_ID = /^[A-Za-z0-9_-]{1,200}$/;
export const ORDER_MARKERS = ['decimal', 'paren', 'parens', 'circled', 'hangul'];
export const MARKS = ['strong', 'em', 'underline', 'strike', 'link', 'color', 'highlight', 'quote_src'];
// QUOTEJUMP(요청 4474, docs/design/quotejump.md): 인용한 원래 글에 입히는 글자 표시 quote_src {id}와, 인용 칸(blockquote)의 src(같은 id).
// 본문 JSON 안 속성뿐이라 새 DB 칸이 없다. 원래 글이 지워져 표시가 사라지면 인용 칸은 그대로 남고 읽는 화면이 '원래 글 없음'으로 그린다.
// id 모양: q + 영문 소문자·숫자 6–24자(편집기 newQuoteId). 모양이 다르면 버린다(글자는 남는다).
export const QUOTE_ID = /^q[0-9a-z]{6,24}$/;
// 글자색·형광펜: a short fixed list of names (never a raw color), drawn by ed-doc.css from theme tokens so dark mode and the
// Web1 reader follow the theme. [value, label].
export const TEXT_COLORS = [['red', '빨강'], ['orange', '주황'], ['green', '초록'], ['blue', '파랑'], ['purple', '보라'], ['gray', '회색']];
// 표 칸 음영(요청 5535번): 저장하는 이름. 화면 색은 theme-tokens.css --ds-shade-<이름>.
export const CELL_SHADES = 'yellow apricot pink purple blue sky mint green gray1 gray2 gray3 gray4 gray5'.split(' ');
export const HIGHLIGHTS = [['yellow', '노랑'], ['green', '연두'], ['blue', '하늘'], ['pink', '분홍'], ['orange', '살구']];
const COLOR_NAMES = {red:1, orange:1, green:1, blue:1, purple:1, gray:1};
const HIGHLIGHT_NAMES = {yellow:1, green:1, blue:1, pink:1, orange:1};
// Block nodes and what they hold. Inline: text, hard_break.
export const BLOCK_NODES = ['paragraph', 'heading', 'blockquote', 'bullet_list', 'ordered_list', 'list_item', 'horizontal_rule', 'vertical_rule',
  'code_block', 'image', 'photo_row', 'file', 'table', 'table_row', 'table_cell', 'table_header', 'toggle', 'columns', 'column'];
// 좌우 칸(NOTE-칸세로선, 요청 3681): columns = 왼쪽·오른쪽 칸(column) 둘, 그 사이에 세로 구분선. 칸 안에는 사진·글 등 아무 블록(좌우 칸 자체는 빼고).
// split = 왼쪽 칸이 차지하는 몫(%, COLS_SPLIT_MIN~COLS_SPLIT_MAX). 값이 없으면 반반(COLS_SPLIT_DEFAULT). 맨 위(문서 바로 아래)에만 놓인다.
export const COLS_SPLIT_MIN = 20, COLS_SPLIT_MAX = 80, COLS_SPLIT_DEFAULT = 50;
// Photo src is our own id, never an address: drive:<Drive file id> (notes·diary·updates, ③) or share:<photo id> (share pages, ②).
// Until ② a photo is a place only (src null) with its description.
export const PHOTO_SRC = /^(drive|share):[A-Za-z0-9_-]{1,200}$/;
// 올리는 중인 사진 자리(S87-05): [저장]을 눌렀을 때 아직 다 못 올린 사진은 src 없는 사진 자리 + 이 표(wait)로 저장되고, 다 올라가면 뒤에서 그 자리의 src가 채워진다.
export const WAIT_ID = /^[A-Za-z0-9_-]{6,40}$/;
// The id inside a share-page photo src ("share:<id>"), or '' for any other src (a drive: photo is not a share-page photo).
export function pagePhotoId(src) {
  return typeof src === 'string' && src.indexOf('share:') === 0 && PHOTO_SRC.test(src) ? src.slice(6) : '';
}
// S48-21 사진 나란히: photo_row holds 2 to PHOTO_ROW_MAX photos side by side (one line; a phone wraps them, ed-doc.css).
// A row left with one photo is that photo again (cleanDoc and the editor both unwrap it).
// 사진 묶음(노트 S86-11): 가로로 붙인 사진 수는 제한을 두지 않는다(화면 폭을 넘으면 좌우로 밀어 본다). 이 값은 문서 하나가 터지지 않게 막는 안전선일 뿐이다.
export const PHOTO_ROW_MAX = 60;
// BLP2 공유 사진 한도: 한 글이 공유 페이지(링크·블로그)에 사본으로 올리는 사진 수와, 받는 서버(share-page-read)가 한 글에서 서명하는 사진 수.
// 화면(note-publish-model.mjs MIRROR_MAX)과 서버가 이 한 값을 함께 쓴다. 보통 글은 닿지 않는 큰 값이고, 악용(한 요청에 끝없이 서명)만 막는다.
export const PUBLISH_PHOTO_MAX = 500;
// 사진 묶음 위아래 붙임(S87-03): 위아래로 붙인 묶음은 사진마다 줄 번호(image.row)를 가지고 한 칸 크기(photo_row.tile, px)로 정돈된다.
// 줄 번호가 하나도 없는 묶음은 옛 '한 줄 묶음' 그대로. 줄은 '이어진 같은 번호'로 읽어 0부터 빈틈없이 다시 매긴다(stackLines).
// 세로로 PHOTO_STACK_LINES줄 넘게 쌓이면 처음 그 줄까지만 보이고 나머지는 '+N장 더보기'로 접는다(편집기·읽기·공유 페이지 같음).
export const PHOTO_TILE_MIN = 72, PHOTO_TILE_MAX = 480, PHOTO_STACK_LINES = 4;
// 대표 1장 + 작은 사진 격자(요청 3713): 묶음(photo_row.look = 'lead')의 첫 사진이 왼쪽 큰 칸, 나머지는 오른쪽 작은 칸 격자(2×2).
// 작은 칸은 PHOTO_LEAD_SMALL장까지 보이고, 더 있으면 마지막 칸에 '+N'(N = 안 보이는 장수)을 겹쳐 보인다(편집기·읽기·공유 페이지 같음).
// 대표 묶음은 줄 번호(위아래 붙임)·칸 크기(tile)를 갖지 않는다 — 두 모양은 함께 쓰지 않는다.
export const PHOTO_LEAD_SMALL = 4;
// count = 묶음 사진 수. k = 보이는 작은 칸 수, more = 접혀 안 보이는 장수('+N').
export function leadShape(count) {
  var small = Math.max(0, count - 1), shown = Math.min(small, PHOTO_LEAD_SMALL);
  return {k:shown, more:small - shown};
}
// rows = 사진 차례대로의 줄 값(정수, 없으면 null). 반환 = 같은 길이의 0부터 이어진 줄 번호. 값이 바뀌는 곳마다 새 줄이다.
export function stackLines(rows) {
  var out = [], line = -1, prev;
  for (var i = 0; i < rows.length; i++) {
    var v = typeof rows[i] === 'number' ? rows[i] : null;
    if (i === 0 || v !== prev) line++;
    prev = v; out.push(line);
  }
  return out;
}
// 사진 붙이기(노트 ②): the widths saved on the photos of one row never add up to more than the line holds. widths = each photo's saved
// width (a number, or 0/undefined for one with no size, which takes an even share); avail = the line's room in px; gap = space between photos.
// Returns the widths to save (same length): unchanged when they fit, else the sized ones scaled down together (never under PHOTO_W_MIN).
export function fitRowWidths(widths, avail, gap) {
  var n = widths.length, g = typeof gap === 'number' ? gap : 4;
  var room = Math.floor(avail - g * (n - 1));
  if (!(room > 0) || n < 2) return widths.slice();
  var sized = 0, plain = 0, i;
  for (i = 0; i < n; i++) { if (widths[i] > 0) sized += widths[i]; else plain++; }
  var budget = room - plain * Math.floor(room / n);
  if (sized <= budget || sized <= 0) return widths.slice();
  var k = budget / sized, out = [];
  for (i = 0; i < n; i++) out.push(widths[i] > 0 ? Math.max(PHOTO_W_MIN, Math.min(PHOTO_W_MAX, Math.floor(widths[i] * k))) : widths[i]);
  return out;
}
// S48-21 [파일]: a file card in the text. src is our own id (drive:<Drive file id>, a note's own attachment), never an address.
export const FILE_SRC = /^drive:[A-Za-z0-9_-]{1,200}$/;
export const FILE_SIZE_MAX = 1099511627776; // 1 TiB: any real size fits; a bigger or odd number is dropped (no size shown)
// The size as people read it (KB·MB, 1024 steps, as the attachment cards), or '' when unknown.
export function fileSizeText(size) {
  if (typeof size !== 'number' || !(size > 0)) return '';
  if (size >= 1073741824) return (size / 1073741824).toFixed(1) + ' GB';
  if (size >= 1048576) return (size / 1048576).toFixed(1) + ' MB';
  if (size >= 1024) return (size / 1024).toFixed(1) + ' KB';
  return size + ' B';
}
// The Drive page of a file card's file (opens or downloads it with the owner's own Drive login), or '' for any other src.
export function fileHref(src) {
  return typeof src === 'string' && FILE_SRC.test(src) ? 'https://drive.google.com/file/d/' + src.slice(6) + '/view' : '';
}
// colWidth: one table column's width in px (dragging a column edge; the table's width is the sum of its columns).
export const LIMITS = {depth:24, nodes:20000, text:200000, alt:200, href:2000, tableCols:20, indent:8, colWidth:2000, rowHeight:2000};

const LINK_PROTOCOLS = {'http:':1, 'https:':1, 'mailto:':1};
export function safeHref(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > LIMITS.href) return null;
  var url;
  try { url = new URL(value.trim()); } catch (e) { return null; }
  if (!LINK_PROTOCOLS[url.protocol]) return null;
  if (url.protocol !== 'mailto:' && !url.hostname) return null;
  return url.href;
}

const isObject = function (v) { return !!v && typeof v === 'object' && !Array.isArray(v); };
// Control characters other than tab are removed from text (line breaks are hard_break nodes, not characters).
const cleanString = function (v) { return typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '') : ''; };
const intIn = function (v, lo, hi, fallback) { return typeof v === 'number' && v % 1 === 0 && v >= lo && v <= hi ? v : fallback; };
// 그림 가로 크기 허용 범위(px). 편집기 손잡이 하한·상한과 같은 값을 쓴다.
export const PHOTO_W_MIN = 48, PHOTO_W_MAX = 2000;
// 전체 보이기(이슈 3703)에 저장하는 사진 가로÷세로 × 1000의 범위(1:10 ~ 10:1).
export const PHOTO_WHOLE_MIN = 100, PHOTO_WHOLE_MAX = 10000;
// 칸에 맞춰 자르기(이슈 3663)의 확대 배율(%, 정수). 100 = 칸에 꽉 차게(지금 모양, 저장 안 함), 최대 4배.
export const PHOTO_ZOOM_MIN = 100, PHOTO_ZOOM_MAX = 400;
const alignOf = function (v) { return v === 'center' || v === 'right' || v === 'justify' ? v : null; };
// 사진 놓는 모양(크기·정렬·글 옆·묶음 줄·글 폭 넘게·보이는 부분·전체 보이기·칸 자르기 배율)의 값만 걸러 낸다(사진 주소·설명·올리는 중 표는 빼고).
// 편집기 문서 거르기(아래 attrsOf)와 블로그 공개 사본(blog-app-model.mjs blogBlocks)이 이 하나를 쓴다. 서버 링크 길
// (supabase/functions/share-page-read/handler.ts noteBlocks)도 이 파일의 Edge 사본(_shared/ed-schema.mjs)으로 같은 함수를 쓴다.
export function photoLook(a) {
  a = isObject(a) ? a : {};
  var out = {};
  // 사진은 왼쪽·가운데·오른쪽을 따로 저장한다. 값이 없는 옛 사진은 가운데 모양 그대로(양쪽 맞춤은 사진에 뜻이 없어 버린다).
  if (a.align === 'left' || a.align === 'center' || a.align === 'right') out.align = a.align;
  // 그림 가로 크기(px, 정수만). 숫자가 아니거나 범위 밖이면 버린다(= 크기 지정 없음, 옛 그림과 같은 모양).
  if (intIn(a.width, PHOTO_W_MIN, PHOTO_W_MAX, 0)) out.width = a.width;
  // 사진 옆에 글(S86-11): 'left'면 사진 왼쪽·글 오른쪽, 'right'면 반대. 값이 없으면 지금처럼 사진이 한 줄을 차지한다. 이때 크기는 칸이 정해 저장 폭은 버린다.
  if (a.wrap === 'left' || a.wrap === 'right') { out.wrap = a.wrap; delete out.width; }
  // 위아래 붙임(S87-03): 묶음 안에서 몇째 줄인지. 묶음 밖 사진·옛 한 줄 묶음에는 없다(cleanChildren·묶음 정리가 맞춘다).
  if (intIn(a.row, 0, PHOTO_ROW_MAX, -1) >= 0) out.row = a.row;
  // 글 폭 넘게 보기(NOTE-글폭 사진, 이슈 3698): 켜면 글 폭 선을 넘어 본문 칸 끝까지. 사진 옆 글(wrap)·묶음 안 사진에는 뜻이 없어 버린다(묶음은 묶음 자체가 가진다).
  if (a.wide === true && !out.wrap) out.wide = true;
  // 보이는 부분(NOTE-사진위치, 이슈 3703): 4:3 칸에 잘려 보이는 사진(묶음·위아래 묶음·사진 옆 글)이 어느 쪽을 보여 줄지. 가로·세로 0~100(%, 50이 가운데 = 값 없음과 같아 저장하지 않는다).
  var px = intIn(a.posx, 0, 100, 50), py = intIn(a.posy, 0, 100, 50);
  if (px !== 50) out.posx = px;
  if (py !== 50) out.posy = py;
  // 전체 보이기(이슈 3703): 켜면 잘리지 않고 사진이 다 보이며 그만큼 폭이 줄어든다. 값 = 사진의 가로÷세로 × 1000(정수). 그려 주는 쪽이 사진을 불러오기 전에도 자리 폭을 알도록 같이 저장한다.
  if (intIn(a.whole, PHOTO_WHOLE_MIN, PHOTO_WHOLE_MAX, 0)) out.whole = a.whole;
  // 칸에 맞춰 자르기(NOTE-사진칸자르기, 이슈 3663): 4:3 칸에 꽉 찬 사진을 몇 %로 키워 보여 줄지(보이는 부분 posx·posy와 함께 = 자른 자리).
  // 원본 사진은 그대로이고 이 값만 저장한다. 100(꽉 차게)은 값 없음과 같아 저장하지 않고, 전체 보이기를 켠 사진은 잘리지 않으니 버린다.
  var zoom = intIn(a.zoom, PHOTO_ZOOM_MIN, PHOTO_ZOOM_MAX, PHOTO_ZOOM_MIN);
  if (zoom !== PHOTO_ZOOM_MIN && !out.whole) out.zoom = zoom;
  return out;
}

function cleanMarks(marks) {
  var out = [], seen = {};
  if (!Array.isArray(marks)) return out;
  for (var i = 0; i < marks.length; i++) {
    var m = marks[i];
    if (!isObject(m) || MARKS.indexOf(m.type) < 0 || seen[m.type]) continue;
    if (m.type === 'link') {
      var href = safeHref(m.attrs && m.attrs.href);
      if (!href) continue;
      out.push({type:'link', attrs:{href:href}});
    } else if (m.type === 'color' || m.type === 'highlight') {
      var name = m.attrs && m.attrs.color;
      if (typeof name !== 'string' || !(m.type === 'color' ? COLOR_NAMES : HIGHLIGHT_NAMES).hasOwnProperty(name)) continue;
      out.push({type:m.type, attrs:{color:name}});
    } else if (m.type === 'quote_src') {
      var qid = m.attrs && m.attrs.id;
      if (typeof qid !== 'string' || !QUOTE_ID.test(qid)) continue;
      out.push({type:'quote_src', attrs:{id:qid}});
    } else out.push({type:m.type});
    seen[m.type] = 1;
  }
  return out;
}

// What each block may hold, after cleaning. 'inline' = text and hard_break.
const HOLDS = {
  doc:'block', blockquote:'block', list_item:'block', table_cell:'block', table_header:'block', toggle:'block',
  paragraph:'inline', heading:'inline', code_block:'text',
  bullet_list:'list_item', ordered_list:'list_item', table:'table_row', table_row:'cell',
  horizontal_rule:'none', vertical_rule:'none', image:'none', file:'none', photo_row:'image',
  columns:'column', column:'block',
  record_line:'inline', record_detail:'block', record_body:'block', date_line:'inline',
  subnote:'none', record_embed:'none', calendar:'none',
};
// NTB2 하위 노트 블록(docs/design/note-child-blocks.md 3절): 본문 속 한 줄 = 하위 노트 하나. id(소문자 uuid)만 든다 — 제목은 그릴 때마다
// 노트 목록에서 읽는다. 관계의 진실은 노트의 상위 노트 칸(parent_note_id)이고 이 블록은 '어디에 보일지' 자리뿐이다. 맨 위 단과 접기 안에만 놓인다
// (다른 칸·목록·인용 안에 온 것은 빠지고, 그 하위 노트는 본문 끝에 다시 보인다 — note-subnote-model.mjs placeSubnotes).
export const SUBNOTE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function subnoteOf(n) {
  var id = isObject(n.attrs) && typeof n.attrs.id === 'string' ? n.attrs.id.toLowerCase() : '';
  return SUBNOTE_ID.test(id) ? {type:'subnote', attrs:{id:id}} : null;
}
// 기록 넣기 01(요청 요청 4980, docs/design/note-record-embed.md 2절): 본문에 넣은 다른 기록 한 칸. 종류와 id(와 보는 모양)만 든다 — 제목·글은 볼 때마다 원본에서 읽는다.
// 맨 위 단과 접기 안에만 놓인다. 다른 곳(표 칸·목록·인용)에서 온 것은 본문이 유일한 자리라 버리지 않고 본문 끝에 붙인다(cleanDoc).
// 종류는 낱말 모양이면 모르는 것도 지킨다(뒤에 종류가 늘어도 이 판이 지우지 않게). 읽고 그리는 것은 EMBED_KINDS뿐이다.
// DOC_GEN: 노트 본문을 저장할 때 {v, g, doc}의 g로 찍는 블록 세대(basket-data.js) — '이 판은 넣은 기록 블록을 안다'는 표시. cleanDoc은 늘 {v, doc}만 돌려준다.
export const DOC_GEN = 2;
export const EMBED_KINDS = ['note', 'org_record', 'meeting', 'reading'];
export const EMBED_TEXT = '[넣은 기록]';
const EMBED_KIND = /^[a-z_]{1,40}$/;
const EMBED_LOOKS = {line:1, full:1};
export function embedOf(n) {
  var a = isObject(n) && n.type === 'record_embed' && isObject(n.attrs) ? n.attrs : null;
  if (!a || typeof a.kind !== 'string' || !EMBED_KIND.test(a.kind) || typeof a.id !== 'string') return null;
  var id = a.id.toLowerCase();
  if (!SUBNOTE_ID.test(id)) return null;
  var attrs = {kind:a.kind, id:id};
  if (typeof a.look === 'string' && EMBED_LOOKS.hasOwnProperty(a.look)) attrs.look = a.look;
  return {type:'record_embed', attrs:attrs};
}
// 글 안의 넣은 기록을 문서 차례대로 모두(어느 자리에 있든, 모양이 맞는 것만). 얼마나 깊든 멈추지 않게 되부르지 않고 돈다.
function embedsIn(list) {
  var out = [], stack = Array.isArray(list) ? list.slice().reverse() : [];
  while (stack.length) {
    var n = stack.pop();
    if (!isObject(n)) continue;
    if (n.type === 'record_embed') { var em = embedOf(n); if (em) out.push(em); continue; }
    if (Array.isArray(n.content)) for (var i = n.content.length - 1; i >= 0; i--) stack.push(n.content[i]);
  }
  return out;
}
// 글 중간에 이름만 넣은 기록의 링크 주소(…/app/?view=basket&rec=<종류>.<id>)면 {kind, id}, 아니면 null. 무늬만 본다(우리 앱 주소인지는 note-link-model.mjs).
export function recLinkRef(href) {
  if (typeof href !== 'string' || href.length > LIMITS.href) return null;
  var url;
  try { url = new URL(href.trim()); } catch (e) { return null; }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !/\/app\/$/.test(url.pathname) || url.searchParams.get('view') !== 'basket') return null;
  var rec = url.searchParams.get('rec') || '', dot = rec.indexOf('.');
  var kind = rec.slice(0, Math.max(0, dot)), id = rec.slice(dot + 1).toLowerCase();
  return EMBED_KIND.test(kind) && SUBNOTE_ID.test(id) ? {kind:kind, id:id} : null;
}
// 로그인 없이 읽는 공개 글(공유 링크·블로그)로 나가기 전의 거르기 한 곳: 넣은 기록 블록은 빼고, 기록 링크는 글자만, 달력 블록은 자리만 남긴다.
// 글자로 적힌 기록 주소(붙여 넣은 주소)도 id가 나가지 않게 EMBED_TEXT로 바꾼다. 받은 값은 고치지 않고 새 값을 돌려준다.
const REC_URL = /https?:\/\/\S{0,2000}?[?&]rec=[a-z_]{1,40}(?:\.|%2e)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const PUBLIC_DEPTH = 100;
// 링크 주소가 기록 주소 꼴인가 — 글자 무늬(REC_URL)와 같은 넓이로 본다(요청 4980 댓글 2번). 앱이 만든 주소(recLinkRef)뿐 아니라 손으로 만든 주소
// (다른 경로·다른 view·%2e로 적은 점)도 공개 글에서는 주소를 떼고 글자만 남긴다.
function recLinkLoose(href) {
  if (typeof href !== 'string' || href.length > LIMITS.href) return false;
  if (recLinkRef(href)) return true;
  REC_URL.lastIndex = 0;
  var hit = REC_URL.test(href.trim());
  REC_URL.lastIndex = 0;
  return hit;
}
export function publicText(text) {
  return typeof text === 'string' && text.indexOf('rec=') >= 0 ? text.replace(REC_URL, EMBED_TEXT) : text;
}
// 노트 달력 블록(요청 #4349, docs/design/note-calendar-block.md 2절): 어떤 달력을 어떤 범위로 보여 줄지 설정만 든다(일정 내용은 저장하지 않는다 — 열 때마다 구글에서 읽는다).
// 맨 위 단에만 놓인다. 허용 값이 아니면 기본값으로, 모르는 칸은 버린다. cals = 고른 캘린더의 짧은 키(id의 sha-256 앞 12자, 메일 주소 꼴 id를 넣지 않게).
export const CALENDAR_CALS_MAX = 20;
const CALENDAR_KEY = /^[0-9a-f]{12}$/;
export function calendarOf(n) {
  if (!isObject(n) || n.type !== 'calendar') return null;
  var a = isObject(n.attrs) ? n.attrs : {}, cals = [], day = typeof a.anchor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.anchor) ? Date.parse(a.anchor + 'T00:00:00Z') : NaN;
  if (Array.isArray(a.cals)) for (var i = 0; i < a.cals.length && cals.length < CALENDAR_CALS_MAX; i++) if (typeof a.cals[i] === 'string' && CALENDAR_KEY.test(a.cals[i]) && cals.indexOf(a.cals[i]) < 0) cals.push(a.cals[i]);
  return {type:'calendar', attrs:{view:CALENDAR_VIEWS.indexOf(a.view) >= 0 ? a.view : 'month',
    anchor:isFinite(day) && new Date(day).toISOString().slice(0, 10) === a.anchor ? a.anchor : 'today',
    cals:cals.length ? cals : 'all', weekShape:a.weekShape === 'list' ? 'list' : 'row', open:a.open === true}};
}
// 8절: 공개 글에는 '달력이 있던 자리'와 보기 종류(한 달·한 주·하루)만 남긴다.
// 기준 날짜·고른 캘린더 키·모양·펼침과 그 밖의 어떤 칸도 나가지 않는다(허용 목록 방식 — 뒤에 칸이 늘어도 새지 않게).
export const CALENDAR_VIEWS = ['month', 'week', 'day'];
function publicCalendar(n) {
  var view = isObject(n.attrs) ? n.attrs.view : '';
  return {type:'calendar', attrs:{view:CALENDAR_VIEWS.indexOf(view) >= 0 ? view : 'month'}};
}
// 서식 없는 노트 글(raw_text)이 공개 글로 나갈 때. 달력 블록이 글자 사본에 남긴 글([달력: 한 달 · 2026년 12월(오늘 따라감)])은
// 줄 중간(표 칸·목록)에 있어도 기준 날짜를 빼고 seat(기본 [달력], 링크 미리보기는 빈 글)만 남긴다.
export const CALENDAR_TEXT = '[달력]';
const CALENDAR_LINE = /\[달력: (?:한 달|한 주|하루) · [^\]\r\n]*\]/g;
export function publicLetters(text, seat) {
  return typeof text === 'string' ? publicText(text).replace(CALENDAR_LINE, seat === undefined ? CALENDAR_TEXT : seat) : '';
}
export function publicValue(value, depth) {
  var d = depth || 0, i;
  if (!value || typeof value !== 'object') return value;
  if (d > PUBLIC_DEPTH || value.type === 'record_embed') return null;
  if (value.type === 'calendar') return publicCalendar(value);
  if (Array.isArray(value)) {
    var list = [];
    for (i = 0; i < value.length; i++) {
      if (isObject(value[i]) && value[i].type === 'record_embed') continue;
      list.push(publicValue(value[i], d + 1));
    }
    return list;
  }
  var out = {}, keys = Object.keys(value);
  for (i = 0; i < keys.length; i++) {
    var k = keys[i], v = value[k];
    if (k === 'marks' && Array.isArray(v)) {
      // 글자 꾸밈 자리에 낀 블록 모양 값(넣은 기록·달력)은 빼고, 남는 꾸밈도 안쪽까지 같은 거르기를 지난다.
      var marks = v.filter(function (m) {
        return !(isObject(m) && (m.type === 'record_embed' || m.type === 'calendar' || (m.type === 'link' && isObject(m.attrs) && recLinkLoose(m.attrs.href))));
      });
      if (marks.length || !v.length) out.marks = publicValue(marks, d + 1);
    } else out[k] = k === 'text' ? publicValue(publicText(v), d + 1) : publicValue(v, d + 1);
  }
  return out;
}
// NTR2 기록 노트(docs/design/note-records-stage2.md): 조직 노트의 날짜 줄(record_line: 날짜 칩 + 한 줄), 그 기록의 상세(record_detail),
// 사업 보고 노트의 결과(record_body). 서버가 조직 기록·사업 보고와 같은 거래에서 만들고 맞추는 블록이라 문서 맨 위 단에만 있고,
// 편집기는 읽기 전용으로 보이며(지우기·고치기 거절), 저장할 때는 읽은 그대로 돌려준다(keepRecordNodes — 서버 지킴이가 글자 그대로 비교).
// rid = 그 기록(조직 기록·사업 보고) id. 모양이 다르면 모르는 블록처럼 글만 문단으로 남는다.
export const RECORD_NODES = ['record_line', 'record_detail', 'record_body'];
const RECORD_TOP = {record_line:1, record_detail:1, record_body:1};
const RECORD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RECORD_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RECORD_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;
// NRI2 A-2(요청 4088, docs/design/note-record-input.md 2-2): 모양만 같은 날짜 줄(date_line: 날짜 칩 + 한 줄, 기록 id 없음).
// 조직 노트 밖(보통 노트 등)에서 쓰는 줄이라 조직 기록에 들어가지 않는다. 날짜(YYYY-MM-DD)가 있어야 받고, 맨 위 단에만 놓인다
// (다른 칸·목록 안에 온 것은 글만 문단으로). 조직 노트에 들어가면 편집기가 등록 줄(record_line)로 바꾼다.
export function isDateLine(n) {
  return isObject(n) && n.type === 'date_line' && isObject(n.attrs) && typeof n.attrs.date === 'string' && RECORD_DATE.test(n.attrs.date);
}
export function isRecordNode(n) {
  return isObject(n) && RECORD_TOP.hasOwnProperty(n.type) && isObject(n.attrs) && typeof n.attrs.rid === 'string' && RECORD_ID.test(n.attrs.rid);
}
// NOTE-노션편집 ①(나) 접기(toggle): its first paragraph is the line with ▸, the blocks after it fold under it. attrs.open false = folded (saved).
// TGH1(요청 3973): the ▸ line may also be a heading (제목 1~3, the same heading node as anywhere else). A toggle saved before has a
// paragraph there and reads as before (body size).
// TGN1(요청 4017): 접기 안 접기는 3단까지(TOGGLE_DEPTH_MAX). 더 깊이 온 접기(붙여넣기·끌기·옛 자료)는 그 자리에서 펼쳐
// 머리 줄과 안쪽 블록을 차례대로 놓는다 — 글자·사진은 잃지 않는다. 편집기(ed-editor.js)도 같은 상한으로 고친다.
export const TOGGLE_DEPTH_MAX = 3;
const TOP_BLOCKS = {paragraph:1, heading:1, blockquote:1, bullet_list:1, ordered_list:1, horizontal_rule:1, vertical_rule:1, code_block:1, image:1, photo_row:1, file:1, table:1, toggle:1};

function attrsOf(type, a) {
  a = isObject(a) ? a : {};
  if (type === 'paragraph') {
    var out = {style:BODY_STYLES.indexOf(a.style) >= 0 ? a.style : DEFAULT_BODY};
    var al = alignOf(a.align); if (al) out.align = al;
    var pi = intIn(a.indent, 0, LIMITS.indent, 0); if (pi) out.indent = pi;
    return out;
  }
  if (type === 'heading') {
    var h = {level:intIn(a.level, 1, 3, 2)};
    var ha = alignOf(a.align); if (ha) h.align = ha;
    var hi = intIn(a.indent, 0, LIMITS.indent, 0); if (hi) h.indent = hi;
    return h;
  }
  if (type === 'ordered_list') {
    var ol = {order:intIn(a.order, 0, 99999, 1)};
    if (ORDER_MARKERS.indexOf(a.marker) >= 0) ol.marker = a.marker;
    return ol;
  }
  if (type === 'bullet_list') return BULLET_MARKERS.indexOf(a.marker) >= 0 || a.marker === CHECK_MARKER ? {marker:a.marker} : null;
  // S69-97 노트 안 할 일: gtask = 이 체크칸에 연결한 구글 할 일 id(구글 쪽이 상태의 원본). 모양이 다르면(만드는 중 표시 'wait:…' 포함) 버린다.
  if (type === 'list_item') {
    var li = {};
    if (a.checked === true) li.checked = true;
    if (typeof a.gtask === 'string' && GTASK_ID.test(a.gtask)) li.gtask = a.gtask;
    return li.checked || li.gtask ? li : null;
  }
  if (type === 'toggle') return a.open === false ? {open:false} : null;
  // QUOTEJUMP: 인용 칸이 기억하는 원래 글 표시 id(없으면 예전 인용 — 연결 없음).
  if (type === 'blockquote') return typeof a.src === 'string' && QUOTE_ID.test(a.src) ? {src:a.src} : null;
  if (type === 'columns') {
    // 범위 밖 숫자는 끝값(끌다 넘긴 값), 숫자가 아니면 반반.
    var sp = typeof a.split === 'number' && isFinite(a.split) ? Math.round(Math.min(COLS_SPLIT_MAX, Math.max(COLS_SPLIT_MIN, a.split))) : COLS_SPLIT_DEFAULT;
    return sp !== COLS_SPLIT_DEFAULT ? {split:sp} : null;
  }
  if (type === 'record_line') {
    var rl = {rid:a.rid};
    if (typeof a.date === 'string' && RECORD_DATE.test(a.date)) rl.date = a.date;
    if (typeof a.at === 'string' && RECORD_AT.test(a.at)) rl.at = a.at;
    return rl;
  }
  if (type === 'record_detail' || type === 'record_body') return {rid:a.rid};
  if (type === 'date_line') return {date:a.date};
  if (type === 'image') {
    var img = {src:typeof a.src === 'string' && PHOTO_SRC.test(a.src) ? a.src : null, alt:cleanString(a.alt).slice(0, LIMITS.alt)};
    // 크기·정렬·글 옆·묶음 줄·글 폭 넘게·보이는 부분·전체 보이기: 위 photoLook 하나가 거른다.
    var look = photoLook(a);
    for (var lk in look) img[lk] = look[lk];
    // 올리는 중 표(S87-05): 사진 주소가 아직 없는 자리에만 남는다(주소가 생기면 버린다).
    if (!img.src && typeof a.wait === 'string' && WAIT_ID.test(a.wait)) img.wait = a.wait;
    // 공유 미리보기 사진(요청 3666): 노트 주인이 고른 한 장. 주소가 있는 사진에만 true로 남는다(한 장만 두는 것은 편집기가, 서버는 첫 표시를 쓴다).
    if (img.src && a.cover === true) img.cover = true;
    return img;
  }
  if (type === 'photo_row') {
    var pr = intIn(a.tile, PHOTO_TILE_MIN, PHOTO_TILE_MAX, 0) ? {tile:a.tile} : {};
    if (a.wide === true) pr.wide = true;
    if (a.look === 'lead') { pr.look = 'lead'; delete pr.tile; }
    return pr.tile || pr.wide || pr.look ? pr : null;
  }
  // 표: 글 폭 넘게 보기(켜면 본문 칸 폭에 맞춤).
  if (type === 'table') {
    // 표 들여쓰기(이슈 3718): 문단·제목과 같은 1–8단계. 값이 없으면 들여쓰기 없음.
    var tb = {};
    if (a.wide === true) tb.wide = true;
    var ti = intIn(a.indent, 0, LIMITS.indent, 0); if (ti) tb.indent = ti;
    return tb.wide || tb.indent ? tb : null;
  }
  if (type === 'file') {
    var file = {src:typeof a.src === 'string' && FILE_SRC.test(a.src) ? a.src : null, name:cleanString(a.name).replace(/[\r\n\t]+/g, ' ').slice(0, LIMITS.alt)};
    if (intIn(a.size, 1, FILE_SIZE_MAX, 0)) file.size = a.size;
    return file;
  }
  // 표 줄 높이(ED-표크기끌기): 끌어 정한 px. 없거나 이상한 값이면 버린다(= 글 높이, 예전 표와 같음).
  if (type === 'table_row') { var rh = rowHeightOf(a.height); return rh ? {height:rh} : null; }
  if (type === 'table_cell' || type === 'table_header') {
    var cell = {colspan:intIn(a.colspan, 1, LIMITS.tableCols, 1), rowspan:intIn(a.rowspan, 1, 500, 1)};
    var cw = colWidthOf(a.colwidth, cell.colspan); if (cw) cell.colwidth = cw;
    if (CELL_SHADES.indexOf(a.shade) >= 0) cell.shade = a.shade;
    return cell;
  }
  return null;
}

// A table row's saved height (px), or null when it is not a whole number in 1..LIMITS.rowHeight. Readers and the editor put it on
// the <tr> as `height`, which a table row takes as its least height: letters that need more room make the row taller, never cut.
export function rowHeightOf(value) { return intIn(value, 1, LIMITS.rowHeight, 0) || null; }

// A cell's column widths (px, one per spanned column; 0 = not set), or null when none is set or the shape is wrong.
function colWidthOf(list, colspan) {
  if (!Array.isArray(list) || list.length !== colspan) return null;
  var out = [], any = false;
  for (var i = 0; i < list.length; i++) {
    var w = intIn(list[i], 0, LIMITS.colWidth, -1);
    if (w < 0) return null;
    if (w) any = true;
    out.push(w);
  }
  return any ? out : null;
}

// Cleans one saved document. Returns {v:'ed1', doc} (always at least one empty paragraph), or null when value is not a
// document at all. Keeps every letter it can: an unknown block's text survives as paragraphs.
export function cleanDoc(value) {
  var root = isObject(value) && value.v === DOC_VERSION ? value.doc : (isObject(value) && value.type === 'doc' ? value : null);
  if (!isObject(root) || root.type !== 'doc') return null;
  var budget = {nodes:0, text:0};
  var content = cleanChildren('doc', root.content, 1, budget, 0);
  // 넣은 기록: 제자리에 남지 못한 것(표 칸·목록·인용 안 등)은 본문 끝에 붙인다. 같은 종류·id는 한 번만, 이미 본문에 있으면 붙이지 않는다.
  var embeds = embedsIn(root.content), have = {}, e, key;
  if (embeds.length) {
    var kept = embedsIn(content);
    for (e = 0; e < kept.length; e++) have[kept[e].attrs.kind + '.' + kept[e].attrs.id] = 1;
    for (e = 0; e < embeds.length; e++) {
      key = embeds[e].attrs.kind + '.' + embeds[e].attrs.id;
      if (!have[key]) { have[key] = 1; content.push(embeds[e]); }
    }
  }
  if (!content.length) content = [emptyParagraph()];
  return {v:DOC_VERSION, doc:{type:'doc', content:content}};
}
export function emptyParagraph() { return {type:'paragraph', attrs:{style:DEFAULT_BODY}}; }
export function emptyDoc() { return {v:DOC_VERSION, doc:{type:'doc', content:[emptyParagraph()]}}; }

function textOfAny(node, depth) {
  if (!isObject(node) || node.type === 'record_embed' || depth > LIMITS.depth) return '';
  if (node.type === 'text') return cleanString(node.text);
  if (!Array.isArray(node.content)) return '';
  var parts = [];
  for (var i = 0; i < node.content.length; i++) parts.push(textOfAny(node.content[i], depth + 1));
  return parts.join('');
}

function cleanInline(list, budget, allowMarks) {
  var out = [];
  if (!Array.isArray(list)) return out;
  for (var i = 0; i < list.length; i++) {
    var n = list[i];
    if (!isObject(n) || budget.nodes >= LIMITS.nodes) continue;
    if (n.type === 'hard_break') {
      // EDMARK111: a line break keeps the marks it carries (the editor puts the surrounding highlight·color on it), so a mark that
      // runs over several lines through Shift+Enter is the same after saving and opening again.
      budget.nodes++;
      var brMarks = allowMarks ? cleanMarks(n.marks) : [], br = {type:'hard_break'};
      if (brMarks.length) br.marks = brMarks;
      out.push(br); continue;
    }
    var text = n.type === 'text' ? cleanString(n.text) : textOfAny(n, 0);
    if (!text || budget.text + text.length > LIMITS.text) continue;
    budget.nodes++; budget.text += text.length;
    var node = {type:'text', text:text};
    var marks = allowMarks && n.type === 'text' ? cleanMarks(n.marks) : [];
    if (marks.length) node.marks = marks;
    out.push(node);
  }
  return out;
}

// 묶음 밖에 홀로 놓인 사진은 줄 번호를 갖지 않는다.
function soloPhoto(im) {
  if (im.attrs && im.attrs.row != null) { var a = {}; for (var k in im.attrs) if (k !== 'row') a[k] = im.attrs[k]; im = {type:'image', attrs:a}; }
  return im;
}
// 묶음 정리: 줄 번호가 하나라도 있으면 위아래 묶음이다 — 줄 번호를 이어서 빈틈없이 다시 매기고, 없으면 칸 크기도 버린다(옛 한 줄 묶음).
function tidyPhotoRow(content, attrs) {
  var any = false, i, lead = !!(attrs && attrs.look === 'lead');
  // 대표 묶음(요청 3713)은 줄 번호를 갖지 않는다.
  if (!lead) for (i = 0; i < content.length; i++) if (content[i].attrs && content[i].attrs.row != null) any = true;
  var out = [];
  var lines = stackLines(content.map(function (c) { return c.attrs && typeof c.attrs.row === 'number' ? c.attrs.row : null; }));
  for (i = 0; i < content.length; i++) {
    var a = {}, src = content[i].attrs || {};
    for (var k in src) if (k !== 'row' && k !== 'wide') a[k] = src[k];
    if (any) a.row = lines[i];
    out.push({type:'image', attrs:a});
  }
  // 칸 크기(tile)는 위아래 묶음만 가진다. 글 폭 넘게 보기(wide)는 묶음 종류와 상관없이 남는다.
  var keep = {}, has = false;
  if (any && attrs && attrs.tile) { keep.tile = attrs.tile; has = true; }
  if (attrs && attrs.wide) { keep.wide = true; has = true; }
  if (lead) { keep.look = 'lead'; has = true; }
  return {content:out, attrs:has ? keep : null};
}

// folds: how many 접기 hold this list (TGN1 — a toggle here would be the (folds + 1)th).
function cleanChildren(parentType, list, depth, budget, folds) {
  var holds = HOLDS[parentType], out = [];
  folds = folds || 0;
  if (!Array.isArray(list) || depth > LIMITS.depth) return out;
  for (var i = 0; i < list.length; i++) {
    if (budget.nodes >= LIMITS.nodes) break;
    var n = list[i];
    if (!isObject(n)) continue;
    if (holds === 'block') {
      if (n.type === 'subnote') {
        var sn = (parentType === 'doc' || parentType === 'toggle') ? subnoteOf(n) : null;
        if (sn) { budget.nodes++; out.push(sn); }
        continue;
      }
      if (n.type === 'record_embed') {
        var em = (parentType === 'doc' || parentType === 'toggle') ? embedOf(n) : null;
        if (em) { budget.nodes++; out.push(em); }
        continue;
      }
      if (n.type === 'calendar') {
        if (parentType === 'doc') { budget.nodes++; out.push(calendarOf(n)); }
        continue;
      }
      // TGN1: 상한보다 깊은 접기는 펼쳐 그 자리에(머리 줄 + 안쪽 블록).
      if (n.type === 'toggle' && folds >= TOGGLE_DEPTH_MAX) {
        out.push.apply(out, cleanChildren(parentType, n.content, depth + 1, budget, folds));
        continue;
      }
      // 좌우 칸은 맨 위에만: 다른 칸·인용·목록 안에 온 좌우 칸은 그 칸들의 블록을 차례대로 그 자리에 푼다(글자·사진을 잃지 않음).
      if (n.type === 'columns' && parentType !== 'doc') {
        var cols = Array.isArray(n.content) ? n.content : [];
        for (var c = 0; c < cols.length; c++) if (isObject(cols[c])) out.push.apply(out, cleanChildren(parentType, cols[c].content, depth + 1, budget, folds));
        continue;
      }
      if (TOP_BLOCKS[n.type] || (n.type === 'columns' && parentType === 'doc') || (parentType === 'doc' && (isRecordNode(n) || isDateLine(n)))) {
        var b = cleanNode(n, depth, budget, folds);
        // A photo row keeps 2..PHOTO_ROW_MAX photos; one photo is that photo again, and photos past the limit start the next row.
        if (b && b.type === 'photo_row') {
          var pics = b.content || [];
          for (var k = 0; k < pics.length; k += PHOTO_ROW_MAX) {
            var part = pics.slice(k, k + PHOTO_ROW_MAX);
            if (part.length === 1) out.push(soloPhoto(part[0]));
            else { var td = tidyPhotoRow(part, b.attrs || null), pr = {type:'photo_row', content:td.content}; if (td.attrs) pr.attrs = td.attrs; out.push(pr); }
          }
        } else if (b && b.type === 'image') out.push(soloPhoto(b));
        else if (b) out.push(b);
      }
      else {
        // An unknown block keeps its letters as a paragraph.
        var t = textOfAny(n, depth);
        if (t) out.push({type:'paragraph', attrs:{style:DEFAULT_BODY}, content:cleanInline([{type:'text', text:t}], budget, false)});
      }
    } else if (holds === 'image' && n.type === 'image') { var im = cleanNode(n, depth, budget, folds); if (im) out.push(im); }
    else if (holds === 'column' && n.type === 'column') { var col = cleanNode(n, depth, budget, folds); if (col) out.push(col); }
    else if (holds === 'list_item' && n.type === 'list_item') { var li = cleanNode(n, depth, budget, folds); if (li) out.push(li); }
    else if (holds === 'table_row' && n.type === 'table_row') { var tr = cleanNode(n, depth, budget, folds); if (tr) out.push(tr); }
    else if (holds === 'cell' && (n.type === 'table_cell' || n.type === 'table_header')) { var td = cleanNode(n, depth, budget, folds); if (td) out.push(td); }
  }
  return out;
}

function cleanNode(n, depth, budget, folds) {
  var type = n.type, holds = HOLDS[type];
  budget.nodes++;
  var node = {type:type}, attrs = attrsOf(type, n.attrs);
  if (attrs) node.attrs = attrs;
  if (holds === 'none') return node;
  var content;
  if (holds === 'inline') content = cleanInline(n.content, budget, true);
  else if (holds === 'text') content = cleanInline(n.content, budget, false).filter(function (c) { return c.type === 'text'; });
  else content = cleanChildren(type, n.content, depth + 1, budget, (folds || 0) + (type === 'toggle' ? 1 : 0));
  // Containers that must hold something get an empty paragraph (list item, quote, cell) or are dropped (list, table, row).
  if (!content.length) {
    if (type === 'list_item' || type === 'blockquote' || type === 'table_cell' || type === 'table_header' || type === 'toggle' || type === 'column') content = [emptyParagraph()];
    else if (type === 'bullet_list' || type === 'ordered_list' || type === 'table' || type === 'table_row' || type === 'photo_row' || type === 'columns') return null;
  }
  // 좌우 칸은 늘 칸 둘: 하나뿐이면 빈 오른쪽 칸을 더하고, 셋 넘게 오면 셋째부터의 블록을 오른쪽 칸 끝에 붙인다.
  if (type === 'columns') {
    if (content.length === 1) content.push({type:'column', content:[emptyParagraph()]});
    if (content.length > 2) { var right = {type:'column', content:content[1].content.slice()}; for (var x = 2; x < content.length; x++) right.content.push.apply(right.content, content[x].content); content = [content[0], right]; }
  }
  if ((type === 'list_item' || type === 'toggle') && content[0].type !== 'paragraph' && !(type === 'toggle' && content[0].type === 'heading')) content.unshift(emptyParagraph());
  if (type === 'photo_row') { var tidy = tidyPhotoRow(content, node.attrs); content = tidy.content; if (tidy.attrs) node.attrs = tidy.attrs; else delete node.attrs; }
  if (content.length) node.content = content;
  return node;
}

// Table column widths (ED-기본기보강): a column edge dragged in the editor saves px widths on the cells (colwidth, like
// prosemirror-tables). The editor and every reader lay a table out the same way from them: no width set = the old look
// (sized by its letters); widths set = fixed layout, the table as wide as the columns' sum but never wider than the text,
// each column its share of the sum, so a reader on a narrow phone sees the same proportions (not a sideways scroll).
// widthsOfRow(cells): cells = [{colspan, colwidth}] of the first row → one width per column (0 = not set).
export function widthsOfRow(cells) {
  var out = [];
  for (var i = 0; i < (cells || []).length; i++) {
    var a = cells[i] || {}, span = intIn(a.colspan, 1, LIMITS.tableCols, 1);
    for (var j = 0; j < span; j++) out.push(Array.isArray(a.colwidth) ? intIn(a.colwidth[j], 0, LIMITS.colWidth, 0) : 0);
  }
  return out;
}
// widths → null (no width set: old look) or {width: px of the whole table, cols: ['40.000%', …]}. A column with no width
// (one added later) takes the average of the others.
export function tableLayout(widths) {
  var set = [], i, total = 0;
  for (i = 0; i < (widths || []).length; i++) if (widths[i] > 0) set.push(widths[i]);
  if (!set.length) return null;
  var avg = 0;
  for (i = 0; i < set.length; i++) avg += set[i];
  avg = avg / set.length;
  var full = [];
  for (i = 0; i < widths.length; i++) { full.push(widths[i] > 0 ? widths[i] : avg); total += full[full.length - 1]; }
  var cols = [];
  for (i = 0; i < full.length; i++) cols.push((full[i] / total * 100).toFixed(3) + '%');
  return {width:Math.round(total), cols:cols};
}

// ED-표크기끌기: the whole table's size is the sum of the saved column widths (colwidth), so dragging the table's bottom right
// corner just scales every column by the same factor (shares stay). widths = px per column (all > 0), target = wanted px of the
// whole table, bounds {min: narrowest column, max: widest table}. Returns {widths, total}: whole px, each column at least min
// (and at most LIMITS.colWidth), the total kept between n × min and max, the shares as equal as whole pixels allow.
export function scaleWidths(widths, target, bounds) {
  var list = [], i, sum = 0, b = bounds || {}, min = intIn(b.min, 1, LIMITS.colWidth, 24);
  for (i = 0; i < (widths || []).length; i++) { var w = Number(widths[i]); list.push(w > 0 ? w : min); sum += list[i]; }
  if (!list.length) return {widths: [], total: 0};
  var lo = list.length * min, hi = Math.max(lo, Math.min(Number(b.max) > 0 ? Number(b.max) : Infinity, list.length * LIMITS.colWidth));
  var want = Math.max(lo, Math.min(hi, Number.isFinite(Number(target)) ? Number(target) : sum));
  // Columns that would fall under the minimum stay at the minimum; the others share what is left in their old proportions.
  var fixed = [], free = list.length, left = want, pass, changed = true;
  for (i = 0; i < list.length; i++) fixed.push(false);
  for (pass = 0; changed && pass < list.length; pass++) {
    changed = false;
    var freeSum = 0;
    for (i = 0; i < list.length; i++) if (!fixed[i]) freeSum += list[i];
    for (i = 0; i < list.length; i++) {
      if (!fixed[i] && list[i] * left / freeSum < min) { fixed[i] = true; free--; left -= min; changed = true; break; }
    }
  }
  var out = [], total = 0, freeSum2 = 0;
  for (i = 0; i < list.length; i++) if (!fixed[i]) freeSum2 += list[i];
  for (i = 0; i < list.length; i++) {
    var v = fixed[i] ? min : Math.max(min, Math.round(list[i] * left / freeSum2));
    v = Math.min(LIMITS.colWidth, v); out.push(v); total += v;
  }
  return {widths: out, total: total};
}

// ED-폰표칸버튼: [넓게]/[좁게] on the cursor's column. widths = px per column (all > 0), delta = +/- px, bounds {min, room}
// (room = the text width). Widening past a full table takes the room from the widest other columns (never under min);
// narrowing stops at min. Returns the new widths (the same numbers when nothing can change).
export function stepWidths(widths, col, delta, bounds) {
  var b = bounds || {}, min = intIn(b.min, 1, LIMITS.colWidth, 24), list = [], total = 0, i;
  for (i = 0; i < (widths || []).length; i++) { var w = Math.round(Number(widths[i])); list.push(w > 0 ? w : min); total += list[i]; }
  if (!(col >= 0 && col < list.length) || !delta) return list;
  var want = Math.round(delta);
  if (want < 0) { list[col] = Math.max(Math.min(min, list[col]), list[col] + want); return list; }
  want = Math.min(want, LIMITS.colWidth - list[col]);
  var limit = Math.max(Number(b.room) > 0 ? Number(b.room) : total, total), take = Math.max(0, total + want - limit);
  while (take > 0) {
    var widest = -1;
    for (i = 0; i < list.length; i++) if (i !== col && list[i] > min && (widest < 0 || list[i] > list[widest])) widest = i;
    if (widest < 0) break;
    var cut = Math.min(take, list[widest] - min);
    list[widest] -= cut; take -= cut;
  }
  list[col] += want - take;
  return list;
}
// [고르게]: every column the same width, the table's total kept (never under min per column; the last column takes the rest).
export function evenWidths(widths, min) {
  var m = intIn(min, 1, LIMITS.colWidth, 24), n = (widths || []).length, total = 0, i, out = [];
  for (i = 0; i < n; i++) total += Math.max(m, Math.round(Number(widths[i])) || m);
  var each = Math.max(m, Math.floor(total / (n || 1))), sum = 0;
  for (i = 0; i < n; i++) { out.push(i === n - 1 ? Math.max(m, total - sum) : each); sum += each; }
  return out;
}

// Size of the saved form as JSON text (bytes), for the opener's own limits.
export function docBytes(value) {
  try { return new TextEncoder().encode(JSON.stringify(value)).length; } catch (e) { return Infinity; }
}
// QUOTEJUMP: 문서(정리한 doc의 content) 안에 원래 글 표시(quote_src)가 남아 있는 id들 — {id:true}. 글자가 하나라도 남아 있어야 든다.
// 읽는 화면(ed-render.mjs)은 이 안에 없는 src를 가진 인용 칸을 '원래 글 없음'으로 그린다.
export function quoteSourceIds(list) {
  var out = {};
  (function walk(nodes) {
    for (var i = 0; i < (nodes || []).length; i++) {
      var n = nodes[i];
      if (!isObject(n)) continue;
      if (n.type === 'text' && n.text && Array.isArray(n.marks)) {
        for (var j = 0; j < n.marks.length; j++) if (n.marks[j] && n.marks[j].type === 'quote_src' && n.marks[j].attrs) out[n.marks[j].attrs.id] = true;
      }
      if (Array.isArray(n.content)) walk(n.content);
    }
  })(list);
  return out;
}
// True when the document has no letters, photos, rules or tables.
export function isEmptyDoc(value) {
  var clean = cleanDoc(value);
  if (!clean) return true;
  var c = clean.doc.content;
  return c.length === 1 && c[0].type === 'paragraph' && !c[0].content;
}

// ①: next circled number for the [①] button. Circled numbers ①–⑳, ㉑–㉟, ㊱–㊿.
export function circled(n) {
  if (n < 1 || n > 50) return null;
  if (n <= 20) return String.fromCharCode(0x2460 + n - 1);
  if (n <= 35) return String.fromCharCode(0x3251 + n - 21);
  return String.fromCharCode(0x32B1 + n - 36);
}
export function circledValue(ch) {
  var c = typeof ch === 'string' && ch.length ? ch.charCodeAt(0) : 0;
  if (c >= 0x2460 && c <= 0x2473) return c - 0x2460 + 1;
  if (c >= 0x3251 && c <= 0x325F) return c - 0x3251 + 21;
  if (c >= 0x32B1 && c <= 0x32BF) return c - 0x32B1 + 36;
  return 0;
}
const CIRCLED = /[①-⑳㉑-㉟㊱-㊿]/g;
// lines: the text of the current line before the cursor, then the earlier lines nearest first ('' for an empty line,
// null for a heading). The number after the last circled number on the current line; else after the circled number that
// starts the nearest earlier line, looking back past ordinary lines but not past an empty line or a heading; else ①.
// After ㊿ it starts again at ①.
export function nextCircled(current, earlier) {
  var here = String(current || '').match(CIRCLED);
  if (here) return circled(circledValue(here[here.length - 1]) + 1) || circled(1);
  var list = earlier || [];
  for (var i = 0; i < list.length; i++) {
    var line = list[i];
    if (line === null || !String(line).trim()) break;
    var lead = /^\s*([①-⑳㉑-㉟㊱-㊿])/.exec(line);
    if (lead) return circled(circledValue(lead[1]) + 1) || circled(1);
  }
  return circled(1);
}

// ── list markers (ED-서식줄펼침) ──
// What a list shows before each item. kind: 'bullet' | 'ordered'; marker: a saved name or empty (automatic); depth: how many
// lists of the same kind hold this one (0 = outermost); n: the item's number (ordered only).
var BULLET_GLYPH = {disc:'\u2022', dash:'-', circle:'\u25E6', square:'\u25AA', check:'\u2610'};
var HANGUL_ORDER = '\uAC00\uB098\uB2E4\uB77C\uB9C8\uBC14\uC0AC\uC544\uC790\uCC28\uCE74\uD0C0\uD30C\uD558';
export function autoMarker(kind, depth) {
  var d = depth > 0 ? depth : 0;
  if (kind === 'ordered') return ['decimal', 'paren', 'parens', 'circled'][d > 3 ? 3 : d];
  return ['disc', 'circle', 'square'][d > 2 ? 2 : d];
}
export function bulletGlyph(marker, depth) { return BULLET_GLYPH[marker] || BULLET_GLYPH[autoMarker('bullet', depth)]; }
// The text before an ordered item, e.g. "1." "1)" "(1)" "①" "가." (a number past what a shape can count falls back to "n.").
export function orderedLabel(marker, depth, n) {
  var m = ORDER_MARKERS.indexOf(marker) >= 0 ? marker : autoMarker('ordered', depth);
  if (m === 'paren') return n + ')';
  if (m === 'parens') return '(' + n + ')';
  if (m === 'circled') return circled(n) || (n + '.');
  if (m === 'hangul') return n >= 1 && n <= HANGUL_ORDER.length ? HANGUL_ORDER.charAt(n - 1) + '.' : n + '.';
  return n + '.';
}

// NTR2 기록 노트: 문서 맨 위 단의 기록 블록을 읽은 그대로 모은다(종류:rid → 블록). 편집기가 열 때 한 번 부른다.
export function recordNodesOf(value) {
  var out = {}, root = isObject(value) && value.v === DOC_VERSION ? value.doc : null;
  var list = isObject(root) && Array.isArray(root.content) ? root.content : [];
  for (var i = 0; i < list.length; i++) if (isRecordNode(list[i])) out[list[i].type + ':' + list[i].attrs.rid] = list[i];
  return out;
}
// 저장할 문서(cleanDoc 결과)의 맨 위 기록 블록을 읽은 그대로로 바꾼다. 서버가 만든 모양과 글자 그대로 같아야 지킴이가 받는다.
export function keepRecordNodes(clean, kept) {
  if (!clean || !kept || !clean.doc || !Array.isArray(clean.doc.content)) return clean;
  var any = false;
  for (var k in kept) if (kept.hasOwnProperty(k)) { any = true; break; }
  if (!any) return clean;
  var content = clean.doc.content.map(function (n) {
    var key = isRecordNode(n) ? n.type + ':' + n.attrs.rid : '';
    return key && kept.hasOwnProperty(key) ? kept[key] : n;
  });
  return {v:clean.v, doc:{type:'doc', content:content}};
}
