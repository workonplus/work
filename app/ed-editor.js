// ED-통합편집기 ①a: the one rich-text editor part (블로그 글쓰기형, docs/design/unified-editor.md 2.3), built on the vendored
// ProseMirror bundle (app/editor-lib, loaded only when an editor opens). It edits one document in one box and saves nothing:
// the opener reads getValue() (the cleaned saved form {v:'ed1', doc}) and stores it its own way.
// Button row (small 28px buttons, 44px press area; a phone swipes the one row sideways with [⌄] kept at its right end;
// wider than a phone, buttons that do not fit move under [⌄], so no sideways scroll bar). ED-서식줄펼침 (2026-10-23 사용자
// 11:06~11:10): every button that opens choices carries a small ▾ and opens a small popover right under itself (overlaying the
// text, closed by a press outside or Esc, kept inside the screen); [⌄] ([⌃] while open) is the only button that opens a
// full-width row (the less used buttons). ED-기본기보강 (2026-10-22 사용자
// 19:24~19:33, 대조표 docs/design/unified-editor.md 9절): the often-used buttons stay on the row, the rest are under [⋯]:
//   [본문 2 ▾] | 굵게 기울임 밑줄 | 글자색 ▾ 형광펜 ▾ | 정렬 ▾ | 목록 ▾ 번호 ▾ | 표 ▾ 링크 | · ※ → ① (each ▾) | ↶ ↷ | ⌄
//   ⌄ = 취소선 인용 구분선 들여쓰기 내어쓰기 서식 지우기 지금 시각 서식 없이 붙여넣기 「」 (그리고 폭이 모자라 옮겨진 버튼)
// NOTE-노션편집 ①(가) (2026-11-25 사용자 03:24 "모바일 편집툴 ui는 좋음 / Pc는 기능이 산개돼있는 느낌"): every width now uses the phone's
// grouped row below — the same groups, the same order, the same names. There is no [⌄] row any more (the old PC layout above is history).
// (NOTE-노트편집기PC ③: wider than a phone the row is now the A안 row of ed-toolbar-model.mjs — icons only, [⋯] at the right end; the text below is history.)
// Wider than a phone a group's first buttons also stood on the row right before their group button, and the group's list
// holds the rest, so reading the row then each list gives the same sequence on every width. When the row is too narrow for them,
// they go back into their group from the right end (the last group first). Shortcuts show in each button's tooltip (SHORTCUTS).
// ED-서식줄묶음 (2026-10-23 사용자 13:16): on a phone (max-width 760px) the same buttons are grouped so the row fits on one line:
//   [본문 2 ▾] [굵게] [· ▾] | [글자 ▾] [문단 ▾] [넣기 ▾] [기호 ▾] | ([⋮⋮] where the opener gives blocks) [↶] [↷]   (no [⌄]; every button is still there, in a group popover)
//   글자 ▾ = 기울임 밑줄 취소선 글자색 형광펜 서식 지우기 / 문단 ▾ = 정렬 목록 번호 들여쓰기 내어쓰기 인용 구분선
//   넣기 ▾ = 표 사진 링크 지금 시각 서식 없이 붙여넣기 / 기호 ▾ = ※ → ① 「」 ([· ▾] is one button as on a wider screen: its list starts with ·)
// The grouped buttons are the same nodes (moved, so their commands and state stay); a button that opens choices (글자색, 정렬, 목록…)
// opens its own popover under itself, over the group popover. Wider than a phone nothing changes.
// [표] opens a grid to pick rows × columns; a table cell's right-click (a phone's long press) menu adds and removes rows and
// columns, merges and splits cells; column edges drag (saved on the cells, read the same by every reader); a double click on
// an edge fits that column to its letters; Tab goes to the next cell (the last cell's Tab adds a row). A table, rule or photo
// is never a dead end: the text always ends with an empty line, and a gap cursor lets one type before or after any of them.
// Backspace on the line below a table first selects the table, a second press removes it (↶ brings it back).
// [사진] (ED-②) exists only where the opener passes `photos` (share pages: share-photos.js keeps each photo in a private bucket
// and gives a short address to show it). Without `photos` there is no button, and a dropped or pasted picture or file is not put
// in (a short note says so). A saved photo place (src null) still shows as a place.
// Decisions (2026-10-22 사용자, 설계 0절): no format while typing (no input rules: "1. " "- " "# " stay letters) — except where the
// opener asks for shortcuts (ED③ 노트, 2026-10-24 결정 2: see createDocEditor's shortcuts); a paste of
// plain letters goes in as typed, one paragraph per line, and when it looks like markdown that pasted part is converted right
// away, as its own undo step (ED-폰마크다운붙여넣기 2026-10-28: [↶] once puts the letters back). A phone's copy often brings a
// formatted copy (text/html) that only wraps the same letters, signs and all, and a keyboard's clipboard row puts the letters in
// as typed text with no paste at all: both count as a markdown paste. A text that is only plain lines looking like markdown (one
// pasted as letters before) gets a small [서식으로 바꾸기] that converts the whole text once (undo puts it back). [①] opens ①~⑩ (the next number after the nearest one is marked).
// S48-21 (요청함 10/22 09:33·19:27, 10/23 11:08):
//   - (the [⌄] row and its remembered open state were retired by NOTE-노션편집 ①(가): every width is the grouped row.)
//   - [파일] exists only where the opener passes `files` (notes: the note's own attachments) or `onFiles` (update windows: the chosen files
//     go to the window's own attachment row, NOTE-파일그림넣기 ④). With `files` a file goes in as a small card
//     (name · size); its [열기] opens it (files.open). A dropped or pasted file that is not a picture goes the same way.
//   - 사진 나란히: a photo dragged onto another photo's left or right half joins it on one line (photo_row, up to PHOTO_ROW_MAX); a chosen
//     photo shows a small row [옆 사진과 나란히] [따로 놓기]; several photos picked at once go in side by side without asking (S52-05 A,
//     rows of PHOTO_ROW_MAX); one of them goes back to a line of its own with [따로 놓기] or by dragging it out.
//     The row's photos are as high as each other; a phone wraps a row of three or four (ed-doc.css).
// 한글 IME: nothing here changes the document while a composition is running. A button pressed during one lets the press blur
// the box first (that ends the composition), then runs and puts focus back.
import {mountBlocks, gripIcon, phoneTouchMedia} from './ed-blocks.js';
import {mountFormatPop} from './ed-format-pop.js';
import {FORMAT_SHORTCUTS} from './ed-format-model.mjs';
import {blockIcon} from './ed-icons.js';
import {RETRY_UPLOAD_WORD, DROP_FAILED_WORD} from './upload-label.mjs';
import {wideLayout, WIDE_TIPS, SHORTCUT_LIST, shortcutOf, tipFor, nextIndex} from './ed-toolbar-model.mjs';
import {mountGtasks, gtaskDedupe} from './ed-gtasks.js';
// FIX-main시험(이슈 3284): 편집기가 화면에 뜬 뒤 늦게 불러오면 그 사이 친 '[['를 놓친다 — 편집기와 함께 불러온다.
import {mountNoteLink} from './ed-note-link.js';
import {visibleRoom} from './anchored-popup.js';
import {noteLinkHref} from './note-link-model.mjs';
import {TEXT_STYLES, DEFAULT_BODY, BODY_STYLES, TEXT_COLORS, HIGHLIGHTS, LIMITS, PHOTO_ROW_MAX, PHOTO_TILE_MIN, PHOTO_TILE_MAX, PHOTO_STACK_LINES, leadShape, stackLines, fitRowWidths, fileSizeText, cleanDoc, emptyDoc, safeHref, nextCircled, CHECK_MARKER,
  circled, PHOTO_W_MIN, PHOTO_W_MAX, PHOTO_WHOLE_MIN, PHOTO_WHOLE_MAX, widthsOfRow, tableLayout, scaleWidths, stepWidths, evenWidths, BULLET_MARKERS, ORDER_MARKERS, autoMarker, bulletGlyph, orderedLabel, COLS_SPLIT_MIN, COLS_SPLIT_MAX, COLS_SPLIT_DEFAULT,
  RECORD_NODES, recordNodesOf, keepRecordNodes, TOGGLE_DEPTH_MAX, QUOTE_ID, EMBED_TEXT, EMBED_KINDS, embedOf, calendarOf} from './ed-schema.mjs';
import {calendarText} from './note-calendar-text.mjs';
import {calendarRoom} from './note-calendar-model.mjs';
import {kindTagHtml} from './link-kinds.mjs';
import {renderDoc} from './ed-render.mjs';
import {seoulToday, newRecordId, addLineIndex, datePlace} from './record-line-model.mjs';
import {looksLikeMarkdown} from './note-markdown.mjs';
import {markdownToDoc, markdownLettersOf} from './ed-markdown.mjs';
import {toPlain} from './ed-text.mjs';
import {nowText} from './ed-now-text.mjs';
import {slotLoading, slotShown, slotFailed} from './img-slot.js';
import {clipboardFiles, namePasted} from './paste-files.mjs';
import {keepLetterBreaks, splitBlankLines} from './ed-paste.mjs';
import {hasPasteTable, pastedToDoc} from './ed-table-paste.mjs';
import {imageLinkUrl, imageLinkFailText} from './ed-image-link.mjs';
import {splitPictures} from './picture-file.mjs';
import {LOOK_ITEMS} from './embed-model.mjs'; // 기록 넣기 07: 칸 메뉴의 모양 항목
import {notify} from './small-notice.js';
import {rememberPhoto, photoRoom} from './ed-photo-room.js';
import {spotAtLine, spotAtCaret, findSpot, showSpot, stickyBottom, viewHeight} from './read-spot.js'; // NRS1 읽던 자리
// UI-올리기진행표시: [넣기] 사진·파일이 올라가는 동안 도구줄 아래 공용 올리는 줄(사진은 흐린 미리보기 위 막대 + %).
import {mountUploadRows, watchUploads, isUploading, announceDock, uploadJobs, paintUploadOverlay} from './upload-progress.js';

const LIB = './editor-lib/pm-ed1-1.2.0/prosemirror.min.mjs';
const MARKDOWN_IT = './markdown-lib/markdown-it-15.0.2/markdown-it.esm.min.mjs';
let pmPromise = null, mdPromise = null;
export const loadEditorLib = () => (pmPromise ||= import(LIB));
// The editor's markdown-it (html off, safe links only). Exported for ED③ 노트: an old markdown note opens through the same conversion.
export const loadMarkdownIt = () => (mdPromise ||= import(MARKDOWN_IT).then(({default: MarkdownIt}) => {
  const md = new MarkdownIt({html: false, linkify: true, breaks: true, typographer: false});
  md.linkify.set({fuzzyEmail: false});
  md.validateLink = url => !!safeHref(url);
  return md;
}));

const ALIGN_NAMES = ['center', 'right', 'justify'];
const styleOf = el => (/\bed-(body[123])\b/.exec(el.className || '') || [])[1] || DEFAULT_BODY;
const alignOf = el => {
  const css = el.style?.textAlign;
  if (ALIGN_NAMES.includes(css)) return css;
  return ALIGN_NAMES.find(a => new RegExp(`\\bed-${a}\\b`).test(el.className || '')) || null;
};
const indentOf = el => { const m = /\bed-indent-([1-8])\b/.exec(el.className || ''); return m ? +m[1] : 0; };
const headingLevel = el => { const m = /\bed-h([123])\b/.exec(el.className || ''); return m ? +m[1] : Math.min(3, +el.tagName.slice(1)); };
const blockClass = (cls, attrs) => [cls, attrs.align ? `ed-${attrs.align}` : '', attrs.indent ? `ed-indent-${attrs.indent}` : ''].filter(Boolean).join(' ');
const COLOR_KEYS = TEXT_COLORS.map(([v]) => v), HIGHLIGHT_KEYS = HIGHLIGHTS.map(([v]) => v);
// 좌우 칸 왼쪽 몫: 범위 밖은 끝값, 반반(기본)이나 숫자가 아니면 null(저장하지 않음).
const colsSplitOf = val => { if (!Number.isFinite(val)) return null; const r = Math.round(Math.min(COLS_SPLIT_MAX, Math.max(COLS_SPLIT_MIN, val))); return r === COLS_SPLIT_DEFAULT ? null : r; };
const nameFrom = (el, prefix, list) => { const m = new RegExp(`\\b${prefix}-([a-z]+)\\b`).exec(el.className || ''); return m && list.includes(m[1]) ? m[1] : null; };

// QUOTEJUMP: 새 원래 글 표시 id(q + 영문 소문자·숫자 12자, ed-schema.mjs QUOTE_ID). 한 노트 안에서만 쓰이는 이름이라 겹칠 일이 사실상 없다.
const newQuoteId = () => { const b = new Uint8Array(12); crypto.getRandomValues(b); return 'q' + [...b].map(x => (x % 36).toString(36)).join(''); };
// NTB2: 하위 노트 블록 복사 글자(toDOM)가 쓸 제목 — 그린 블록(subnoteView)이 적어 둔다.
const SUBNOTE_TITLES = new Map();
export function buildSchema(pm) { // 시험(tests/ed-editor.test.mjs)도 이 스키마로 문서를 연다
  const tables = pm.tableNodes({tableGroup: 'block', cellContent: 'block+', cellAttributes: {}});
  // 글 폭 넘게 보기(이슈 3698) · 들여쓰기(이슈 3718, 문단·제목과 같은 1–8단계). 복사·붙여넣기에서도 단계가 따라가도록 DOM 쪽에도 싣는다.
  tables.table = {...tables.table, attrs: {wide: {default: null}, indent: {default: 0}},
    parseDOM: [{tag: 'table', getAttrs: el => ({indent: indentOf(el)})}],
    toDOM: n => ['table', n.attrs.indent ? {class: `ed-indent-${n.attrs.indent}`} : {}, ['tbody', 0]]};
  return new pm.Schema({
    nodes: {
      // 좌우 칸(columns, 요청 3681)은 맨 위에만 놓이므로 'top' 묶음: 칸·인용·목록·표 칸 안(block+)에는 들어가지 않는다.
      // NTB2 하위 노트 블록(subnote, 'sub' 묶음): 맨 위 단과 접기 안에만 놓인다(ed-schema.mjs와 같은 규칙).
      doc: {content: '(block | top | sub)+'},
      paragraph: {group: 'block', content: 'inline*', attrs: {style: {default: DEFAULT_BODY}, align: {default: null}, indent: {default: 0}},
        parseDOM: [{tag: 'p', getAttrs: el => ({style: styleOf(el), align: alignOf(el), indent: indentOf(el)})}],
        toDOM: n => ['p', {class: blockClass(`ed-p ed-${n.attrs.style}`, n.attrs)}, 0]},
      heading: {group: 'block', content: 'inline*', defining: true, attrs: {level: {default: 2}, align: {default: null}, indent: {default: 0}},
        parseDOM: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(tag => ({tag, getAttrs: el => ({level: headingLevel(el), align: alignOf(el), indent: indentOf(el)})})),
        toDOM: n => [`h${n.attrs.level + 1}`, {class: blockClass(`ed-h ed-h${n.attrs.level}`, n.attrs)}, 0]},
      // QUOTEJUMP(요청 4474): src = 이 인용이 기억하는 원래 글 표시(quote_src) id. 잘라 붙여도 따라가게 DOM에도 싣는다(복사본도 같은 원래 글을 가리킨다).
      blockquote: {group: 'block', content: 'block+', defining: true, attrs: {src: {default: null}},
        parseDOM: [{tag: 'blockquote', getAttrs: el => { const src = el.getAttribute('data-quote-src'); return {src: src && QUOTE_ID.test(src) ? src : null}; }}],
        toDOM: n => ['blockquote', n.attrs.src ? {class: 'ed-quote ed-quote-link', 'data-quote-src': n.attrs.src} : {class: 'ed-quote'}, 0]},
      // ED-서식줄펼침: `marker` is a shape name (ed-schema.mjs BULLET_MARKERS·ORDER_MARKERS) or null = automatic by nesting depth.
      bullet_list: {group: 'block', content: 'list_item+', attrs: {marker: {default: null}},
        parseDOM: [{tag: 'ul', getAttrs: el => ({marker: nameFrom(el, 'ed-ul', [...BULLET_MARKERS, CHECK_MARKER])})}],
        toDOM: n => ['ul', {class: `ed-ul ed-ul-${n.attrs.marker || 'auto'}`}, 0]},
      ordered_list: {group: 'block', content: 'list_item+', attrs: {order: {default: 1}, marker: {default: null}},
        parseDOM: [{tag: 'ol', getAttrs: el => ({order: el.hasAttribute('start') ? (+el.getAttribute('start') || 1) : 1, marker: nameFrom(el, 'ed-ol', ORDER_MARKERS)})}],
        toDOM: n => ['ol', n.attrs.order === 1 ? {class: `ed-ol ed-ol-${n.attrs.marker || 'auto'}`} : {class: `ed-ol ed-ol-${n.attrs.marker || 'auto'}`, start: n.attrs.order}, 0]},
      // NOTE-노션편집 ①(나) 할 일 체크: checked draws a ticked box in a 'check' list (a press on the box ticks it: ed-editor click below).
      // S69-97: gtask = 연결한 구글 할 일 id(ed-gtasks.js). 화면에는 표시만(id는 그리지 않음) — 붙여넣기로 다른 곳에 따라가지 않는다.
      list_item: {content: 'paragraph block*', defining: true, attrs: {checked: {default: false}, gtask: {default: null}},
        parseDOM: [{tag: 'li', getAttrs: el => ({checked: el.getAttribute('data-checked') === 'true'})}],
        toDOM: n => {
          const a = {}, cls = [];
          if (n.attrs.checked) { a['data-checked'] = 'true'; cls.push('ed-done'); }
          if (n.attrs.gtask) { a['data-gtask'] = String(n.attrs.gtask).startsWith('wait:') ? 'wait' : 'on'; cls.push('ed-gtask'); }
          if (cls.length) a.class = cls.join(' ');
          return ['li', a, 0];
        }},
      // NOTE-노션편집 ①(나) 접기: the first paragraph is the ▸ line; open false folds the rest (saved). Drawn by toggleView in the editor.
      // TGH1(요청 3973): the ▸ line may be a heading too — [본문 ▾] 제목 1~3 and the block menu set it (same heading node, same size).
      toggle: {group: 'block', content: '(paragraph | heading) (block | sub)*', defining: true, attrs: {open: {default: true}},
        parseDOM: [{tag: 'div.ed-toggle', contentElement: '.ed-toggle-body', getAttrs: el => ({open: !el.classList.contains('is-closed')})},
          {tag: 'details', getAttrs: el => ({open: el.hasAttribute('open')})}],
        toDOM: n => ['div', {class: n.attrs.open ? 'ed-toggle' : 'ed-toggle is-closed'}, ['div', {class: 'ed-toggle-body'}, 0]]},
      // NTR2 기록 노트: 서버가 조직 기록·사업 보고와 맞추는 블록(날짜 줄·상세·결과). 붙여넣기로는 만들지 않는다(parseDOM 없음 — 글만 들어감).
      // NTR3: 날짜 줄(날짜 칩 + 한 줄)과 상세는 고친다 — 저장은 서버 함수(app_record_note_save)가 같은 거래에서 조직 기록도 고친다.
      // 날짜 칩은 달력 칸(recordLineView), 칩을 지우면(✕ 또는 줄 맨 앞 Backspace) 보통 글이 되어 그 기록은 보고에서 빠진다.
      // 사업 보고 노트의 결과(record_body)는 지금처럼 통째 한 덩이(atom)로 읽기 전용(recordView, recordGuard).
      record_line: {group: 'block', content: 'inline*', defining: true, draggable: false,
        attrs: {rid: {default: null}, date: {default: null}, at: {default: null}},
        toDOM: n => ['div', {class: 'ed-rec-line', 'data-rid': n.attrs.rid, 'data-date': n.attrs.date}, ['span', {class: 'ed-rec-text'}, 0]]},
      // NRI2 A-2: 모양만 같은 날짜 줄(date_line — 조직 노트 밖, 등록 안 됨). 복사해 붙여 넣으면 등록 줄·이 줄 모두 이 모양으로 읽고(아래 붙여넣기 규칙),
      // 조직 노트 편집기는 붙여 넣는 순간 등록 줄로 바꾼다(transformPasted — 새 기록). 기록 id를 옮겨 오지 않으므로 원래 기록은 그대로.
      date_line: {group: 'block', content: 'inline*', defining: true, attrs: {date: {default: null}},
        parseDOM: [{tag: 'div.ed-rec-line[data-date]', contentElement: '.ed-rec-text', priority: 60, getAttrs: el => (/^\d{4}-\d{2}-\d{2}$/.test(el.getAttribute('data-date') || '') ? {date: el.getAttribute('data-date')} : false)}],
        toDOM: n => ['div', {class: 'ed-rec-line ed-date-line', 'data-date': n.attrs.date}, ['span', {class: 'ed-rec-text'}, 0]]},
      record_detail: {group: 'block', content: 'block*', isolating: true, draggable: false, attrs: {rid: {default: null}},
        toDOM: () => ['div', {class: 'ed-rec-block ed-record-detail'}, 0]},
      record_body: {group: 'block', content: 'block*', atom: true, selectable: true, draggable: false, attrs: {rid: {default: null}},
        toDOM: () => ['div', {class: 'ed-rec-block ed-record-body'}, 0]},
      horizontal_rule: {group: 'block', parseDOM: [{tag: 'hr'}], toDOM: () => ['hr', {class: 'ed-hr'}]},
      // 세로 구분선(S87-04): 읽기·공유와 같은 모양(div.ed-vr). 칸 없는 낱개 블록이라 구분선처럼 고르고 지운다.
      vertical_rule: {group: 'block', parseDOM: [{tag: 'div.ed-vr'}], toDOM: () => ['div', {class: 'ed-vr', role: 'separator', 'aria-orientation': 'vertical'}]},
      // 노트 달력 블록(요청 4349): 설정만 든 한 칸(일정은 calendarView가 그때그때 읽는다). 맨 위 단에만. 복사하면 보기·기간 글자가 함께 가고,
      // 편집기에 붙이면 다시 달력이 된다 — 고른 캘린더 키는 복사 자료에 싣지 않아 붙인 달력은 전체 캘린더로 보인다.
      calendar: {group: 'top', atom: true, selectable: true, draggable: true,
        attrs: {view: {default: 'month'}, anchor: {default: 'today'}, cals: {default: 'all'}, weekShape: {default: 'row'}, open: {default: false}},
        parseDOM: [{tag: 'div[data-ed-calendar]', getAttrs: el => calendarOf({type: 'calendar', attrs: {view: el.dataset.edCalendar, anchor: el.dataset.anchor, weekShape: el.dataset.shape, open: el.dataset.open === '1'}}).attrs}],
        toDOM: n => ['div', {'data-ed-calendar': n.attrs.view, 'data-anchor': n.attrs.anchor, 'data-shape': n.attrs.weekShape, ...(n.attrs.open ? {'data-open': '1'} : {})}, calendarText(n.attrs)]},
      // 좌우 칸(NOTE-칸세로선, 요청 3681): 왼쪽·오른쪽 칸 둘과 그 사이 세로 구분선. split = 왼쪽 몫(%), 없으면 반반. 편집기에서는 colsView가 선 끌기를 더한다.
      columns: {group: 'top', content: 'column column', isolating: true, attrs: {split: {default: null}},
        parseDOM: [{tag: 'div.ed-cols', contentElement: '.ed-cols-in', getAttrs: el => ({split: colsSplitOf(parseFloat(el.style.getPropertyValue('--ed-split')))})}],
        toDOM: n => ['div', {class: 'ed-cols', style: n.attrs.split ? `--ed-split:${n.attrs.split}%` : null}, ['div', {class: 'ed-cols-in'}, 0]]},
      column: {content: 'block+', isolating: true, parseDOM: [{tag: 'div.ed-col'}], toDOM: () => ['div', {class: 'ed-col'}, 0]},
      code_block: {group: 'block', content: 'text*', marks: '', code: true, defining: true,
        parseDOM: [{tag: 'pre', preserveWhitespace: 'full'}], toDOM: () => ['pre', {class: 'ed-code'}, ['code', 0]]},
      // Our own photo (a place until ②). Pasted <img> never becomes one: transformPastedHTML turns it into letters first.
      // S48-21: a photo drags (to set it beside another photo: handleDrop).
      image: {group: 'block', atom: true, selectable: true, draggable: true,
        attrs: {src: {default: null}, alt: {default: ''}, align: {default: null}, width: {default: null}, wrap: {default: null}, row: {default: null}, wait: {default: null}, wide: {default: null}, posx: {default: null}, posy: {default: null}, whole: {default: null}, zoom: {default: null}, cover: {default: null}},
        parseDOM: [{tag: 'figure.ed-photo', getAttrs: el => ({src: null, alt: el.getAttribute('data-alt') || ''})}],
        toDOM: n => ['figure', {class: 'ed-photo is-place ed-center', 'data-alt': n.attrs.alt, contenteditable: 'false'},
          ['span', {class: 'ed-photo-mark'}, '사진 자리'], ['figcaption', {class: 'ed-photo-cap'}, n.attrs.alt || '사진은 다음 단계부터 넣을 수 있어요']]},
      // S48-21 사진 나란히: 2..PHOTO_ROW_MAX photos on one line (rowsPlugin unwraps a row left with one photo).
      photo_row: {group: 'block', content: 'image+', attrs: {tile: {default: null}, wide: {default: null}, look: {default: null}}, parseDOM: [{tag: 'div.ed-photo-row'}], toDOM: () => ['div', {class: 'ed-photo-row'}, 0]},
      // S48-21 [파일]: a file card (our own id, name and size). Pasted HTML never makes one (no parseDOM).
      file: {group: 'block', atom: true, selectable: true, draggable: false,
        attrs: {src: {default: null}, name: {default: ''}, size: {default: null}},
        toDOM: n => ['div', {class: 'ed-file', contenteditable: 'false'}, ['span', {class: 'ed-file-name'}, n.attrs.name || '파일']]},
      // 기록 넣기 01(docs/design/note-record-embed.md 2절): 넣은 다른 기록 한 칸(종류·id만). 붙여넣기로는 만들지 않는다(복사하면 글자 한 줄).
      record_embed: {group: 'sub', atom: true, selectable: true, draggable: true, attrs: {kind: {default: null}, id: {default: null}, look: {default: null}},
        // 요청 4980 댓글 3번: 이 편집기에서 잘라내 붙이면 글자로 바뀌지 않고 칸 그대로 옮겨진다(종류·id·모양만 실은 표시). 다른 곳에 붙이면 글자 한 줄이고,
        // 밖에서 온 붙여넣기는 그 표시를 떼어(cleanPastedHtml) 칸을 만들지 못한다.
        parseDOM: [{tag: 'div[data-record-embed]', getAttrs: el => {
          const v = el.getAttribute('data-record-embed') || '', dot = v.indexOf('.');
          const em = embedOf({type: 'record_embed', attrs: {kind: v.slice(0, Math.max(0, dot)), id: v.slice(dot + 1), look: el.getAttribute('data-embed-look') || undefined}});
          return em ? {kind: em.attrs.kind, id: em.attrs.id, look: em.attrs.look || null} : false;
        }}],
        toDOM: n => ['div', {'data-record-embed': `${n.attrs.kind}.${n.attrs.id}`, ...(n.attrs.look ? {'data-embed-look': n.attrs.look} : {})}, EMBED_TEXT]},
      // NTB2 하위 노트 블록(docs/design/note-child-blocks.md): 노트 그림 + 제목 한 줄(subnoteView가 그린다). id만 저장, 제목은 노트 목록에서 읽는다.
      // 붙여넣기로는 만들지 않는다(parseDOM 없음): 복사하면 그 노트로 가는 보통 링크 줄이 되어, 다른 노트에 붙여도 노트가 옮겨지지 않는다
      // (같은 노트에 붙인 링크 줄은 다시 열 때 블록으로 보인다 — note-subnote-model.mjs linkLineId).
      subnote: {group: 'sub', atom: true, selectable: true, draggable: true, attrs: {id: {default: null}},
        toDOM: n => ['p', {class: `ed-p ed-${DEFAULT_BODY}`}, ['a', {href: noteLinkHref(n.attrs.id, location.href) || '#'}, SUBNOTE_TITLES.get(n.attrs.id) || '하위 노트']]},
      ...tables,
      text: {group: 'inline'},
      hard_break: {group: 'inline', inline: true, selectable: false, leafText: () => '\n', parseDOM: [{tag: 'br'}], toDOM: () => ['br']},
    },
    marks: {
      strong: {parseDOM: [{tag: 'strong'}, {tag: 'b', getAttrs: el => el.style.fontWeight !== 'normal' && null},
        {style: 'font-weight', getAttrs: v => /^(bold(er)?|[6-9]\d{2})$/.test(v) && null}], toDOM: () => ['strong', 0]},
      em: {parseDOM: [{tag: 'i'}, {tag: 'em'}, {style: 'font-style=italic'}], toDOM: () => ['em', 0]},
      underline: {parseDOM: [{tag: 'u'}, {style: 'text-decoration', getAttrs: v => /underline/.test(v) && null}], toDOM: () => ['u', 0]},
      strike: {parseDOM: [{tag: 's'}, {tag: 'del'}, {tag: 'strike'}, {style: 'text-decoration', getAttrs: v => /line-through/.test(v) && null}], toDOM: () => ['s', 0]},
      link: {attrs: {href: {}}, inclusive: false,
        parseDOM: [{tag: 'a[href]', getAttrs: el => { const href = safeHref(el.getAttribute('href')); return href ? {href} : false; }}],
        toDOM: m => ['a', {href: m.attrs.href, rel: 'noopener noreferrer', target: '_blank', class: 'ed-link'}, 0]},
      // 글자색·형광펜: names only (ed-schema.mjs TEXT_COLORS·HIGHLIGHTS), drawn by ed-doc.css from theme tokens. Pasted colors
      // from elsewhere are not kept (allowlist); a pasted <mark> becomes the yellow highlight.
      color: {attrs: {color: {}}, parseDOM: [{tag: 'span.ed-c', getAttrs: el => { const c = nameFrom(el, 'ed-c', COLOR_KEYS); return c ? {color: c} : false; }}],
        toDOM: m => ['span', {class: `ed-c ed-c-${m.attrs.color}`}, 0]},
      highlight: {attrs: {color: {}}, parseDOM: [{tag: 'mark', getAttrs: el => ({color: nameFrom(el, 'ed-hl', HIGHLIGHT_KEYS) || 'yellow'})}],
        toDOM: m => ['mark', {class: `ed-hl ed-hl-${m.attrs.color}`}, 0]},
      // QUOTEJUMP: 인용한 원래 글 표시(옅은 점선 밑줄). [인용]만 입힌다 — 붙여넣기로는 만들지 않는다(parseDOM 없음: 원래 글을 복사해 다른 곳에 붙여도
      // 같은 id가 둘이 되지 않는다). 글자를 지우면 표시도 함께 사라져 인용 칸은 '원래 글 없음'이 된다.
      quote_src: {attrs: {id: {}}, inclusive: false, toDOM: m => ['span', {class: 'ed-qsrc', 'data-qsrc': m.attrs.id}, 0]},
    },
  });
}

// ED-폰마크다운붙여넣기: a formatted copy (text/html) whose own letters still show the markdown signs ("## 공통" in a <p>) only
// wraps the letters — a phone's copy brings one with almost any text. Then the letters are the paste, not the wrapper.
// NOTE-표붙여넣기: looks(text) is what counts as such letters (markdown signs, or a table written as letters: ed-table-paste.mjs).
// A table cell's letters are kept apart by a tab, so a formatted copy with a real table in it never counts (it stays that table).
function htmlShowsMarkdown(html, looks = looksLikeMarkdown) {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const el of doc.querySelectorAll('script,style,template')) el.remove();
    for (const br of doc.querySelectorAll('br')) br.replaceWith('\n');
    if (doc.body.querySelector('table')) return false;
    for (const el of doc.body.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6,tr,pre,blockquote')) el.append('\n');
    return looks(doc.body.textContent || '');
  } catch { return false; }
}

// Pasted HTML: outside pictures become "이미지: 설명 (주소)" letters, scripts and styles go (parsed inert, nothing loads).
// NOTE-붙여넣기문단사라짐: line breaks written as letters (a chat answer's pre-wrap box) become <br> (ed-paste.mjs); plain is
// the same copy's own letters. A copy from this editor itself (data-pm-slice) is read as it is.
function cleanPastedHtml(html, plain = '') {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (!/data-pm-slice/.test(html)) keepLetterBreaks(doc, plain);
    if (!/data-pm-slice/.test(html)) for (const el of doc.querySelectorAll('[data-record-embed]')) el.removeAttribute('data-record-embed'); // 밖에서 온 글은 넣은 기록 칸을 만들지 못한다
    for (const el of doc.querySelectorAll('script,style,template,iframe,object,embed,svg,math,link,meta')) el.remove();
    for (const img of doc.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '';
      img.replaceWith(doc.createTextNode(`이미지: ${img.getAttribute('alt') || '설명 없음'}${/^https?:/i.test(src) ? ` (${src})` : ''}`));
    }
    return doc.body.innerHTML;
  } catch { return ''; }
}

// The row: [key, label, aria, group]. Under [⋯]: MORE.
const BUTTONS = [
  ['style', '본문 2 ▾', '글 단계 선택', 'style'],
  ['strong', '굵게', null, 'mark'], ['em', '기울임', null, 'mark'], ['underline', '밑줄', null, 'mark'],
  ['color', '글자색 ▾', '글자색 선택', 'paint'], ['highlight', '형광펜 ▾', '형광펜 선택', 'paint'],
  ['align', '왼쪽 ▾', '정렬 선택', 'align'],
  ['bullet', '목록 ▾', '글머리 목록 선택', 'list'], ['ordered', '번호 ▾', '번호 목록 선택', 'list'], ['check', '할 일', '할 일 목록 만들기', 'list'],
  ['table', '표 ▾', '표 넣기', 'insert'], ['photo', '사진', '사진 넣기', 'insert'], ['scan', '문서 스캔', '문서 스캔해 넣기', 'insert'], ['file', '파일', '파일 넣기', 'insert'], ['link', '링크', '링크 넣기', 'insert'],
  ['symDot', '· ▾', '점 기호 선택', 'sym'], ['symNote', '※ ▾', '참고 기호 선택', 'sym'], ['symArrow', '→ ▾', '화살표 선택', 'sym'], ['symCircled', '① ▾', '동그라미 번호 선택', 'sym'],
  ['undo', '↶', '되돌리기', 'history'], ['redo', '↷', '다시하기', 'history'],
  // NOTE-노션편집 ①(나): 블록 편집 켜기·끄기 (only where the opener gives `blocks`). Pressed = on (손잡이 ⋮⋮).
  // NOTE-블록모드찾기(2026-11-25): a small icon button on the row itself (PHONE_ORDER, before ↶), not inside [문단 ▾] — every width the same place.
  ['blocks', '블록 모드', '블록 모드', 'blocks'],
  // S69-97 노트 안 할 일: 커서 줄의 체크칸을 구글 할 일로 연결(다시 누르면 연결 풀기). only where the opener gives `tasks` (notes); in [문단 ▾].
  ['gtask', '구글 할 일로', '체크칸을 구글 할 일로 연결', 'gtask'],
];
const PLAIN_PASTE_HINT = '복사한 글의 색·크기·표는 빼고 글자만 붙여요 (Ctrl+Shift+V)';
const MORE = [
  ['strike', '취소선', null], ['quote', '인용', null], ['rule', '구분선', null], ['vrule', '세로 구분선', null],
  ['indent', '들여쓰기', null], ['outdent', '내어쓰기', null], ['clear', '서식 삭제', null],
  ['nowStamp', '지금 시각', null], ['plainPaste', '서식 없이 붙여넣기', null], ['symBracket', '「」 ▾', '괄호·단위 기호 선택'],
  // S71-65 노트 서식: [넣기 ▾] 안 [서식 불러오기] (only where the opener gives `forms`: a new note's window). It opens the opener's own picker.
  // V91-NM1(2026-12-08 사용자 "서식으로 새 노트는 없애고 노트 편집화면에서 서식 불러오기로 대체"): 이름만 [서식 불러오기]로(같은 기능).
  ['form', '서식 불러오기', '서식 불러오기'],
  // 요청 4981: '[['·'/' 없이 넣는 입구(여는 곳이 noteLinks를 줄 때만). 기록·글을 잇는 항목은 이 줄과 GROUPS 넣기·WIDE_MORE·MORE_NEEDS에 한 낱말씩 더한다.
  ['noteLink', '노트 연결', null], ['subnote', '하위 노트', null], ['calendar', '달력', '달력 넣기'],
];
const ALIGNS = [['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽'], ['justify', '양쪽']];
// Signs that open a row of similar signs (사용자 19:33: 비슷한 기호 펼치기). The first one is the button's own sign.
const SYMBOLS = {
  symDot: ['·', '•', '◦', '○', '●', '□', '■', '◇', '◆', '▶', '▷', '★', '☆'],
  symNote: ['※', '☞', '◎', '▣', '☐', '☑', '✓', '✗', '!', '?'],
  symArrow: ['→', '←', '↑', '↓', '↔', '⇒', '⇔', '↗', '↘', '➝'],
  symBracket: ['「」', '『』', '〈〉', '《》', '【】', '“”', '~', '℃', '㎡', '㎞', '%', '㈜', '☎'],
};
const CIRCLED_PICK = Array.from({length: 10}, (_, i) => circled(i + 1));
const TABLE_TOOLS = [
  ['rowBefore', '위에 행', '위에 행 넣기'], ['rowAfter', '아래에 행', '아래에 행 넣기'],
  ['colBefore', '왼쪽에 열', '왼쪽에 열 넣기'], ['colAfter', '오른쪽에 열', '오른쪽에 열 넣기'],
  ['rowDel', '행 삭제', null], ['colDel', '열 삭제', null], ['merge', '칸 합치기', null], ['split', '칸 나누기', null],
  ['head', '머리줄', null], ['fit', '글자에 맞추기', '표 폭을 글자에 맞추기'], ['select', '표 선택', '표 전체 선택'], ['tableDel', '표 삭제', null],
];
// S87-07 표 칸 미니 막대(폰 시안 C): 셀 옆 막대 [행＋][열＋][폭－][폭＋][⋯]. 행＋·열＋는 아래에 행·오른쪽에 열(위·왼쪽은 [⋯] 목록 맨 위).
// KEEP_OPEN = 눌러도 막대가 닫히지 않는 항목(반복해서 누르는 동작). 나머지는 한 번에 끝나서 누르면 닫힌다.
const TABLE_BAR = [['rowAfter', '행＋', '아래에 행 넣기'], ['colAfter', '열＋', '오른쪽에 열 넣기']];
const TABLE_BAR_COLW = [['narrower', '폭－', '열 너비 좁게'], ['wider', '폭＋', '열 너비 넓게']];
const TABLE_MORE = [
  ['rowBefore', '위에 행', '위에 행 넣기'], ['colBefore', '왼쪽에 열', '왼쪽에 열 넣기'],
  ['rowDel', '행 삭제', null], ['colDel', '열 삭제', null], ['merge', '칸 합치기', null], ['split', '칸 나누기', null],
  ['head', '머리줄', null], ['fit', '글자에 맞추기', '표 폭을 글자에 맞추기'], ['select', '표 선택', '표 전체 선택'], ['tableDel', '표 삭제', null],
];
const TABLE_COLW_ALL = [['wider', '넓게', '열 너비 넓게'], ['narrower', '좁게', '열 너비 좁게'], ['even', '고르게', '열 너비 고르게']];
const KEEP_OPEN = new Set(['rowBefore', 'rowAfter', 'colBefore', 'colAfter', 'wider', 'narrower', 'even']);
const GRID = {rows: 6, cols: 8};
// ED-서식줄묶음: [key, label, aria, items (button keys, in order)] — a phone's grouped row (see the top of this file).
const GROUPS = [
  ['gText', '글자 ▾', '글자 서식 선택', ['em', 'underline', 'strike', 'color', 'highlight', 'clear']],
    // S69-97: [구글 할 일로] is the last of 문단, only where the opener gives tasks.
  ['gPara', '문단 ▾', '문단 서식 선택', ['align', 'bullet', 'ordered', 'indent', 'outdent', 'quote', 'gtask']],
  // S69-98 NOTE-에버노트 ⑥: [문서 스캔] (only where the opener's photos say scan: notes) sits after [링크] — inside [넣기 ▾] on a phone, on the row on a PC (ed-toolbar-model.mjs).
  // S71-65: [서식] (only where the opener gives forms) is the last of 넣기, inside the list at every width.
  ['gInsert', '넣기 ▾', '넣을 것 선택', ['table', 'photo', 'file', 'link', 'noteLink', 'subnote', 'calendar', 'scan', 'rule', 'vrule', 'nowStamp', 'plainPaste', 'form']],
  ['gSym', '기호 ▾', '기호 선택', ['symNote', 'symArrow', 'symCircled', 'symBracket']],
];
const GROUP_KEYS = GROUPS.map(g => g[0]);
// UI-화면정리 C(2026-10-28 사용자 요청 20:03 B④): 폰도 PC와 같은 [· ▾] 한 칸(따로 있던 [·][▾] 두 칸은 하나로). 점은 펼친 목록 맨 앞.
const PHONE_ORDER = ['style', 'strong', 'symDot', ...GROUP_KEYS, 'blocks', 'undo', 'redo'];
// The keyboard shortcut of a button, shown in its tooltip ("굵게 (Ctrl+B)"). The keys themselves are the keymap below (unchanged).
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
const keyText = k => (MAC ? k.replace(/Ctrl\+/g, '⌘').replace(/Shift\+/g, '⇧') : k);
export const SHORTCUTS = {
  strong: 'Ctrl+B', em: 'Ctrl+I', underline: 'Ctrl+U', link: 'Ctrl+K', clear: 'Ctrl+\\',
  indent: 'Tab', outdent: 'Shift+Tab', plainPaste: 'Ctrl+Shift+V', undo: 'Ctrl+Z', redo: 'Ctrl+Y',
};

// A button's text. A label that ends in " ▾" gets a small caret of its own (hidden from screen readers).
// NOTE-노트편집기PC ③: a button with a wide icon (.ed-wide-ic, drawn only on the wide row, ed-doc.css) keeps it; its letters go in .ed-lab.
function setLabel(b, text) {
  if (b.dataset.edLabel === text) return;
  b.dataset.edLabel = text;
  const ic = b.querySelector(':scope > .ed-wide-ic');
  const m = /^(.*?) ?▾$/.exec(text);
  let nodes = [text];
  if (m) {
    const caret = document.createElement('span');
    caret.className = 'ed-caret'; caret.setAttribute('aria-hidden', 'true'); caret.textContent = m[1] ? ' ▾' : '▾';
    nodes = [m[1], caret];
  }
  if (!ic) { m ? b.replaceChildren(...nodes) : (b.textContent = text); return; }
  const lab = document.createElement('span');
  lab.className = 'ed-lab'; lab.append(...nodes);
  b.replaceChildren(ic, lab);
}
// A wide-row icon for a button that is letters elsewhere (a phone's list): drawn only on the wide row (ed-doc.css .ed-wide-ic).
function wideIcon(b, node) {
  const ic = document.createElement('span');
  ic.className = 'ed-wide-ic'; ic.setAttribute('aria-hidden', 'true'); ic.append(node);
  const text = b.dataset.edLabel;
  delete b.dataset.edLabel; b.replaceChildren(ic);
  setLabel(b, text);
}
function btn(label, data, aria) {
  const b = document.createElement('button');
  b.type = 'button'; setLabel(b, label);
  Object.assign(b.dataset, data);
  if (aria) b.setAttribute('aria-label', aria);
  return b;
}
// popover: a small box placed under its button (placePop), not a full-width row.
function panel(className, label, popover = false) {
  const p = document.createElement('div');
  p.className = `ed-menu ${popover ? 'ed-pop ' : ''}${className}`; p.hidden = true; p.setAttribute('role', 'group'); p.setAttribute('aria-label', label);
  return p;
}
const checkMark = () => { const c = document.createElement('span'); c.className = 'ed-check'; c.setAttribute('aria-hidden', 'true'); c.textContent = '✓'; return c; };
const svgEl = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
// ED-사진링크아이콘: [사진] [링크] are icons on the row and icon + letters inside the phone's [넣기 ▾] list (the stylesheet hides the letters
// on the row). Drawn in the site's own icon style (the 24-box stroke icons of the bottom menu: currentColor, round ends), shown at 16px.
const ICON_PATHS = {
  photo: [['path', {d: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5'}], ['circle', {cx: '9', cy: '9.5', r: '1.3'}]],
  link: [['path', {d: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7'}]],
  // S48-21 [파일]: a paper clip.
  // NOTE-노트편집기PC ③ [문서 스캔]: four corners and a line.
  scan: [['path', {d: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16'}]],
  file: [['path', {d: 'M20 11.5 12 19.5a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.6 1.6 0 0 1-2.3-2.3l7.8-7.8'}]],
};
const toolIcon = key => {
  const svg = svgEl('svg', {viewBox: '0 0 24 24', width: '16', height: '16', 'aria-hidden': 'true', focusable: 'false', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'});
  svg.classList.add('ed-tool-icon');
  for (const [tag, attrs] of ICON_PATHS[key]) svg.append(svgEl(tag, attrs));
  return svg;
};
// NOTE-인용해서쓰기: a right click on chosen letters opens [인용] only wider than a phone (a phone keeps its own long-press menu).
const WIDE_PC = typeof matchMedia === 'function' ? matchMedia('(min-width: 761px)') : {matches: true};
// A 정렬 icon: four lines, each as long and as far over as the alignment puts it.
const ALIGN_LINES = {left: [[1, 13], [1, 9], [1, 13], [1, 7]], center: [[1, 13], [3, 11], [1, 13], [4, 10]], right: [[1, 13], [5, 13], [1, 13], [7, 13]], justify: [[1, 13], [1, 13], [1, 13], [1, 13]]};
const alignIcon = v => { const svg = svgEl('svg', {viewBox: '0 0 14 12', width: '14', height: '12', 'aria-hidden': 'true', focusable: 'false'}); ALIGN_LINES[v].forEach(([a, b], i) => svg.append(svgEl('path', {d: `M${a} ${1.5 + i * 3}H${b}`, stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round'}))); return svg; };

// V91-BR3(이슈 3799): an editor inside a window card (.modal-card — a popup, or the 사업 보고 pane on PC) scrolls under the window's
// title line (.modal-head, sticky at the top of the same scroll box, UI-팝업머리고정). The band (.ed-stick) sticks right under that line:
// the line's own sticky top + its height, written on the card as --ed-stick-top (ed-doc.css), again whenever the line changes height
// (a status line, a title on two lines, docked vs popup). Outside a card, or when the line does not stick, nothing is written and the
// band keeps the screen's own value (--kptu-stick-top). Returns the watcher to disconnect on destroy (null when there is none).
function followWindowHead(root) {
  const card = root.closest('.modal-card'), head = card?.querySelector(':scope > .modal-head');
  if (!head || typeof ResizeObserver !== 'function') return null;
  const sync = () => {
    const style = getComputedStyle(head), height = head.getBoundingClientRect().height;
    if (style.position !== 'sticky' || !height) { card.style.removeProperty('--ed-stick-top'); return; }
    const top = `${Math.max(0, Math.round((parseFloat(style.top) || 0) + height))}px`;
    if (card.style.getPropertyValue('--ed-stick-top') !== top) card.style.setProperty('--ed-stick-top', top);
  };
  const watch = new ResizeObserver(sync);
  watch.observe(head);
  sync();
  return watch;
}

// Mounts an editor into host. value: a saved form (or null for an empty one). onChange(value): after each change.
// label: the text box's accessible name. head: an optional node put between the button row and the text box (a title).
// lead: an optional node put above the button row (the note edit's 제목 칸). It is moved in at mount and put back where it was on destroy.
// NOTE-제목서식줄고정(S61-16 ②): lead · button row · head are one band (.ed-stick) that stays at the top while the text scrolls
// (ed-doc.css: under the PC top line on a page, at the top of the window's own scroll in the big window).
// Returns {getValue(), getText(), isEmpty(), focus(), destroy(), view, root}.
// getText() is the letters for raw_text (ed-text.mjs toPlain): the opener saves structure and letters together (설계 3.1).
// onFiles: null, or (files) => void — the opener's own attachment row, used when photos/files are not given (UPD-그림붙여넣기).
// photos: null, or {add(file) -> {src}, url(src) -> address|null, max, note?, scan?} (share pages, ED-②; notes; the diary S67-20). scan: true adds
//   [문서 스캔] (notes, S69-98). note: the words
//   said after photos went in (default: share pages' '저장해야 받는 사람에게 보여요.' where there is no files option).
// files: null, or {add(file) -> {src, name, size}, open(src)} (S48-21 [파일]; notes).
// onBox(open): ED③-창 — told (once per change, after the current event) when a small box (a button row panel, the 글자색·표 크기 list, the table cell menu)
// opens or the last one closes, so a window can give the phone's back button to the box first. closeBoxes() closes them all and returns true when one was open.
// shortcuts: ED③ 노트 (2026-10-24 사용자 결정 2) — true turns on the engine's own markdown shortcuts (prosemirror-inputrules) at the start of a
// line: "## " "### " → 제목 2·3, "- " "* " → 목록, "1. " → 번호 목록, "> " → 인용, and **글자** → 굵게. One undo (Backspace right after, or ↶)
// puts the typed marks back. The engine does not run a rule while a 한글 composition is going on (it waits for the composed text). Off
// by default: the share page editor stays as before (결정 2 가 there: no format while typing).
// noteLinks: S69-98 NOTE-에버노트 ⑧ — null, or {notes(), self(), hidden(note), titleOf(note), base()} (notes): typing '[[' lists notes to link.
// lineWidth: NOTE-글폭(S61-21) — true keeps the text lines about 40 letters wide (tables and photos may go wider) with a thin handle at the
// lines' right end to drag the width (line-width.js; one width for notes, the diary and the big windows, kept on the server). Off by default
// (the share page editor stays as before).
// blocks: NOTE-노션편집 ①(나) — null, or {on, onToggle(on)}: the block handle ⋮⋮ (drag to move, press for the block menu) and a [블록] switch on the
//   row. on = start with it on; onToggle is told when the switch is pressed (the opener keeps the choice on the server). Off = the plain text.
// slash: '/' on an empty line opens the list of blocks to put in (default: where shortcuts are on — notes and their big window).
// forms: S71-65 — null, or {pick(anchor)}: [넣기 ▾] › [서식] calls pick with the [넣기 ▾] button (the opener puts the chosen form in).
// READ-수정한창(2026-11-28 사용자 "문단별로 창을 구분하지 말고 걍 원문 전체를 노트처럼"): two options for an opener whose saved form holds
// letters only (읽을 거리 원문: 문단·소제목·인용·사진 블록, now-detail.js):
// pictures: null, or {url(src) -> Promise<address|null>} — photos already in the text are shown (read-only: no [사진] button, nothing new put in;
//   a photo can still be chosen and removed). Ignored where photos is given (photos.url is used).
// tools: false leaves the button row out (the letters are the whole edit; the notes it shows go above the text box). Default true.
// only: V91-BR2 표 칸(이슈 3763) — null, or the button keys the row and the format popover show (a place that stores its text as letters
//   with only some marks, cell-format.mjs: 굵게·기호·되돌리기). The other buttons stay off the row and their shortcuts do nothing there.
// tabMoves: true leaves Tab / Shift+Tab to the page (the focus goes to the next box — a table cell is left and saved). Default false (indent).
// records: NRI2 조직 노트(요청 4088) — {org:true}이면 '/' › 날짜 줄과 addRecordLine()(맨 위 [+ 기록])이 날짜 줄을 넣는다. 날짜 칩을 바꾸면 그 줄이
//   날짜 순서 자리로 옮겨 간다(record-line-model.mjs). 없으면(다른 노트·다른 화면) 날짜 줄을 새로 만드는 길이 없다.
// typed: noteLinks 자리에 끼우는 목록 부품(ed-tag-suggest.js)
export async function createDocEditor({host, value = null, onChange = null, label = '본문', placeholder = '', head = null, lead = null, photos = null, files = null, onFiles = null, onBox = null, shortcuts = false, lineWidth = false, blocks = null, slash = shortcuts, noteLinks = null, calendar = false, tasks = null, forms = null, pictures = null, tools: showTools = true, only = null, tabMoves = false, records = null, typed = null} = {}) {
  const pm = await loadEditorLib();
  // (묶음 단추·⋯ 는 안에 보일 단추가 있을 때만 서므로 only 와 상관없이 둔다.)
  const shown = key => !only || only.includes(key) || GROUP_KEYS.includes(key) || key === 'gMore';
  const schema = buildSchema(pm);
  const N = schema.nodes, M = schema.marks;
  const start = cleanDoc(value) || emptyDoc();
  // NTR2: 결과 블록(record_body)은 읽은 그대로 저장한다(getValue). 서버가 글자 그대로 비교한다. 날짜 줄·상세는 고친 그대로(NTR3).
  const bodiesOnly = kept => Object.fromEntries(Object.entries(kept).filter(([k]) => k.startsWith('record_body:')));
  let keptRecords = bodiesOnly(recordNodesOf(value));
  let doc;
  try { doc = pm.Node.fromJSON(schema, start.doc); doc.check(); } catch { doc = pm.Node.fromJSON(schema, emptyDoc().doc); }

  // ── button row and its panels ──
  const root = document.createElement('div');
  root.className = 'ed-editor';
  const bar = document.createElement('div'), tools = document.createElement('div');
  bar.className = 'ed-bar';
  tools.className = 'ed-tools'; tools.setAttribute('role', 'toolbar'); tools.setAttribute('aria-label', '서식');
  const buttons = {};
  const OPENS = {style: 'style', color: 'color', highlight: 'highlight', align: 'align', bullet: 'bullet', ordered: 'ordered', table: 'grid', link: 'link',
    symDot: 'symDot', symNote: 'symNote', symArrow: 'symArrow', symCircled: 'symCircled', symBracket: 'symBracket',
    gText: 'gText', gPara: 'gPara', gInsert: 'gInsert', gSym: 'gSym', gMore: 'gMore'};
  let lastGroup = null;
  for (const [key, text, aria, group] of BUTTONS) {
    if (key === 'photo' && !photos) continue;
    if (key === 'scan' && !photos?.scan) continue;
    // NOTE-파일그림넣기 ④: where the opener has its own attachment row (onFiles: the update windows), [파일] puts the chosen files in that row.
    if (key === 'file' && !files && !onFiles) continue;
    if (key === 'blocks' && !blocks) continue;
    if (key === 'gtask' && !tasks) continue;
    const b = btn(text, {edCmd: key, edGroup: group}, aria);
    if (lastGroup && group !== lastGroup) b.classList.add('ed-gap');
    lastGroup = group;
    if (OPENS[key]) { b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false'); }
    if (key === 'style') b.classList.add('ed-style');
    if (ICON_PATHS[key]) {
      const word = document.createElement('span'); word.className = 'ed-tool-word'; word.textContent = text;
      b.replaceChildren(toolIcon(key), word); b.classList.add('ed-icon-btn'); b.title = aria;
    }
    if (group === 'mark' || group === 'list' || group === 'blocks') b.setAttribute('aria-pressed', 'false');
    if (key === 'blocks') { const word = document.createElement('span'); word.className = 'ed-tool-word'; word.textContent = text; b.replaceChildren(gripIcon(), word); b.classList.add('ed-icon-btn', 'ed-blocks-btn'); }
    buttons[key] = b; tools.append(b);
  }
  // ED-서식줄묶음: the phone's group buttons. They sit outside the row until a phone needs them.
  for (const [key, text, aria] of GROUPS) {
    const b = btn(text, {edCmd: key, edGroup: 'phone'}, aria);
    b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
    buttons[key] = b;
  }
  // NOTE-노트편집기PC ③(A안): wider than a phone the row is icons only (ed-toolbar-model.mjs): the same buttons draw an icon there and keep
  // their letters in the lists (a phone's, and [⋯]). [⋯] is the wide row's own last button; it opens the list of the less used buttons.
  buttons.gMore = btn('⋯', {edCmd: 'gMore', edGroup: 'wide'}, '더 보기');
  buttons.gMore.setAttribute('aria-haspopup', 'true'); buttons.gMore.setAttribute('aria-expanded', 'false');
  // V90-IC1: 글머리·번호·할 일은 표시 하나만 크게(18px, ed-icons.js *Mark), 표는 그대로 16px 줄 그림.
  for (const [key, icon] of [['bullet', 'bulletMark'], ['ordered', 'orderedMark'], ['check', 'checkMark']]) wideIcon(buttons[key], blockIcon(icon, 18));
  wideIcon(buttons.table, blockIcon('table'));
  wideIcon(buttons.align, alignIcon('left'));
  wideIcon(buttons.gSym, (() => { const svg = svgEl('svg', {viewBox: '0 0 24 24', width: '16', height: '16', 'aria-hidden': 'true', focusable: 'false', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round'}); svg.append(svgEl('path', {d: 'M12 4v16M5.2 8l13.6 8M18.8 8 5.2 16'})); return svg; })());
  const panels = {};
  const MORE_NEEDS = {form: forms, noteLink: noteLinks, subnote: noteLinks?.subnote, calendar};
  for (const [key, text, aria] of MORE) {
    if (key in MORE_NEEDS && !MORE_NEEDS[key]) continue;
    // 기록 넣기 07: 여는 곳이 넣는 재료(noteLinks.embeds.pick)를 주면 [노트 연결] 자리가 [기록 넣기]다(같은 목록이 노트도 고른다 — 입구 하나).
    const b = btn(key === 'noteLink' && noteLinks?.embeds?.pick ? '기록 넣기' : text, {edCmd: key}, aria);
    if (OPENS[key]) { b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false'); }
    if (key === 'strike' || key === 'quote') b.setAttribute('aria-pressed', 'false');
    if (key === 'plainPaste') { b.title = PLAIN_PASTE_HINT; b.setAttribute('aria-description', PLAIN_PASTE_HINT); }
    buttons[key] = b;
  }
  // Tooltips: the button's name, and its shortcut when it has one.
  for (const [key, b] of Object.entries(buttons)) {
    const name = (b.getAttribute('aria-label') || b.dataset.edLabel || '').replace(/ ?▾$/, '');
    if (SHORTCUTS[key]) b.title = `${name} (${keyText(SHORTCUTS[key])})`;
    else if (!b.title && b.getAttribute('aria-label')) b.title = name;
  }
  for (const key of Object.keys(WIDE_TIPS)) if (buttons[key]) buttons[key].title = tipFor(key, key === 'undo' ? shortcutOf('되돌리기') : key === 'redo' ? shortcutOf('다시하기') : null);
  // Popovers (ed-pop): a vertical list with a ✓ on the current choice (글 단계·정렬·목록·번호), or a small block of swatches
  // and signs (글자색·형광펜·기호·표 격자). Each opens right under the button that was pressed.
  // The group popovers hold the grouped buttons as a vertical list (filled by layoutTools).
  for (const [key, , aria] of GROUPS) { panels[key] = panel('ed-group-menu', aria.replace(/ (?:고르기|선택)$/, ''), true); panels[key].dataset.edPanel = key; }
  panels.gMore = panel('ed-group-menu ed-etc-menu', '더 보기', true); panels.gMore.dataset.edPanel = 'gMore';
  panels.style = panel('ed-style-menu', '글 단계', true);
  for (const [v, text] of TEXT_STYLES) { const b = btn(text, {edStyle: v}); b.append(checkMark()); panels.style.append(b); }
  panels.color = panel('ed-color-menu', '글자색', true);
  { const b = btn('색 없음', {edColor: ''}); b.append(checkMark()); panels.color.append(b); }
  for (const [v, text] of TEXT_COLORS) { const b = btn('', {edColor: v}, `글자색 ${text}`); b.append(Object.assign(document.createElement('span'), {className: `ed-c ed-c-${v}`, textContent: '가'}), ` ${text}`, checkMark()); panels.color.append(b); }
  panels.highlight = panel('ed-highlight-menu', '형광펜', true);
  { const b = btn('형광펜 없음', {edHighlight: ''}); b.append(checkMark()); panels.highlight.append(b); }
  for (const [v, text] of HIGHLIGHTS) { const b = btn('', {edHighlight: v}, `형광펜 ${text}`); b.append(Object.assign(document.createElement('mark'), {className: `ed-hl ed-hl-${v}`, textContent: text}), checkMark()); panels.highlight.append(b); }
  panels.align = panel('ed-align-menu', '정렬', true);
  for (const [v, text] of ALIGNS) { const b = btn('', {edAlign: v}, `${text} 정렬`); b.append(alignIcon(v), Object.assign(document.createElement('span'), {className: 'ed-opt-text', textContent: text}), checkMark()); panels.align.append(b); }
  // 목록 ▾ / 번호 ▾: each choice shows two lines of what it will look like; [목록 풀기] takes the item out of the list.
  for (const kind of ['bullet', 'ordered']) {
    panels[kind] = panel(`ed-list-menu ed-${kind}-menu`, kind === 'bullet' ? '글머리 목록' : '번호 목록', true);
    for (const marker of kind === 'bullet' ? BULLET_MARKERS : ORDER_MARKERS) {
      const sign = n => kind === 'bullet' ? bulletGlyph(marker, 0) : orderedLabel(marker, 0, n);
      const b = btn('', {edListKind: kind, edListMarker: marker}, `${kind === 'bullet' ? '글머리' : '번호'} ${sign(1)}`);
      const prev = document.createElement('span'); prev.className = 'ed-list-prev';
      for (const n of [1, 2]) { const line = document.createElement('span'); line.textContent = `${sign(n)} 항목`; prev.append(line); }
      b.append(prev, checkMark());
      panels[kind].append(b);
    }
    const off = btn('목록 풀기', {edListOff: kind}); off.classList.add('ed-list-off');
    panels[kind].append(off);
  }
  for (const key of ['symDot', 'symNote', 'symArrow', 'symBracket']) {
    panels[key] = panel('ed-sym-menu', buttons[key].getAttribute('aria-label').replace(/ (?:고르기|선택)$/, ''), true);
    for (const sign of SYMBOLS[key]) panels[key].append(btn(sign, {edSym: sign}, `${sign} 넣기`));
  }
  panels.symCircled = panel('ed-sym-menu', '동그라미 번호', true);
  for (const sign of CIRCLED_PICK) panels.symCircled.append(btn(sign, {edSym: sign}, `${sign} 넣기`));
  // [표]: a grid of rows × columns; the picked size shows beside it.
  panels.grid = panel('ed-grid-menu', '표 크기 선택', true);
  const grid = document.createElement('div'); grid.className = 'ed-grid';
  grid.style.setProperty('--ed-grid-cols', String(GRID.cols));
  for (let r = 1; r <= GRID.rows; r++) for (let c = 1; c <= GRID.cols; c++) grid.append(btn('', {edGridR: String(r), edGridC: String(c)}, `${r}줄 ${c}칸 표`));
  const gridSize = document.createElement('span'); gridSize.className = 'ed-grid-size'; gridSize.textContent = '2 × 2';
  panels.grid.append(grid, gridSize);
  // [링크]: one address box.
  // Its address box is put in only while the row is open (no hidden input sits in the page otherwise).
  panels.link = panel('ed-link-menu', '링크', true);
  const linkInput = Object.assign(document.createElement('input'), {type: 'url', className: 'ed-link-input', placeholder: 'https://…', autocomplete: 'off'});
  linkInput.setAttribute('aria-label', '링크 주소'); linkInput.spellcheck = false;
  const linkOk = btn('넣기', {edLinkOk: ''}, '링크 넣기 확인'), linkOff = btn('링크 빼기', {edLinkOff: ''});
  const tableRow = panel('ed-table-tools', '표 수정');
  for (const [key, text, aria] of TABLE_TOOLS) tableRow.append(btn(text, {edTable: key}, aria));
  for (const [key, text, aria] of TABLE_COLW_ALL) tableRow.append(btn(`열 ${text}`, {edColw: key}, aria));
  // S48-21 사진 나란히: shown while one photo is chosen (like the table tools row).
  const photoTools = panel('ed-photo-tools', '사진 놓기');
  const photoJoin = btn('옆 사진과 나란히', {edPhoto: 'join'}), photoApart = btn('따로 놓기', {edPhoto: 'apart'});
  photoTools.append(photoJoin, photoApart);
  // 고른 것에 따라 바뀌는 둘째 줄(표·사진): 폭에 들어가는 단추까지만 줄에 서고 나머지는 줄 끝 [⋯] 목록에 든다(fitSubRow). 단추를 더하려면 이 위에서 줄에 append만 하면 된다.
  const SUB_MORE = ['tMore', 'pMore'];
  const subRows = [[tableRow, 'tMore', '표 단추 더 보기'], [photoTools, 'pMore', '사진 단추 더 보기']].map(([row, name, label]) => {
    const more = btn('⋯', {edCmd: name}, label);
    more.title = label; more.classList.add('ed-sub-more'); more.setAttribute('aria-haspopup', 'true'); more.setAttribute('aria-expanded', 'false');
    buttons[name] = more; OPENS[name] = name;
    panels[name] = panel('ed-group-menu ed-sub-menu', label, true); panels[name].dataset.edPanel = name;
    return {row, name, more, items: [...row.children], fitFor: ''};
  });
  const suggest = document.createElement('div');
  suggest.className = 'ed-suggest'; suggest.hidden = true; suggest.setAttribute('role', 'status');
  const suggestText = document.createElement('span'); suggestText.textContent = '마크다운 기호가 보여요.';
  const convert = btn('서식으로 바꾸기', {edConvert: ''}), dismiss = btn('×', {edDismiss: ''}, '그대로 두기');
  suggest.append(suggestText, convert, dismiss);
  const note = document.createElement('div');
  note.className = 'ed-note'; note.hidden = true; note.setAttribute('role', 'status');
  // UI-올리기진행표시: 글 안에 넣는 사진·파일의 올리는 줄(그 파일이 올라가는 동안만 보임, 글 칸 바로 위). 사진은 흐린 미리보기 위 막대 + %.
  const uploads = document.createElement('div');
  uploads.className = 'ed-uploads'; uploads.hidden = true;
  const upFiles = new Set(), upGoing = new Set(), upPreview = new Map();
  const upRows = mountUploadRows(uploads, {has: job => upFiles.has(job.file), preview: job => upPreview.get(job.file) || null});
  const forgetUploads = () => {
    for (const file of [...upFiles]) {
      if (upGoing.has(file) || isUploading(file)) continue;
      upFiles.delete(file);
      const url = upPreview.get(file); if (url) { URL.revokeObjectURL(url); upPreview.delete(file); }
    }
  };
  const stopUploads = watchUploads(forgetUploads);
  const uploadStarts = (file, picture) => {
    upFiles.add(file); upGoing.add(file);
    if (picture && !upPreview.has(file)) { try { upPreview.set(file, URL.createObjectURL(file)); } catch { /* 미리보기 없이 줄만 */ } }
  };
  const uploadEnds = file => { upGoing.delete(file); forgetUploads(); };
  const status = document.createElement('p');
  status.className = 'ed-status a11y-only'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const PANEL_ORDER = [...GROUP_KEYS, 'gMore', 'style', 'color', 'highlight', 'align', 'bullet', 'ordered', 'symDot', 'symNote', 'symArrow', 'symCircled', 'symBracket', 'grid', 'link', ...SUB_MORE];
  // The full-width rows (table tools, offers, notes) sit in the flow; popovers are placed on the screen.
  bar.append(tools, tableRow, photoTools, suggest, note, ...PANEL_ORDER.map(k => panels[k]));
  const box = document.createElement('div');
  box.className = 'ed-box';
  // The table cell mini bar (S87-07, 시안 C): a right click (a phone's long press) on a cell shows [행＋][열＋][폭－][폭＋][⋯] next to the cell.
  // One renderer (placeCtx) puts it above the chosen cell (below when there is no room); the keys in KEEP_OPEN leave it open so they can be
  // pressed again and again; [⋯] opens the list of the rest. Closed by Esc, the phone's back, or a press outside.
  const ctx = document.createElement('div');
  ctx.className = 'ed-ctx ed-tbar'; ctx.hidden = true; ctx.setAttribute('role', 'menu'); ctx.setAttribute('aria-label', '표 칸 메뉴');
  const ctxRow = document.createElement('div'); ctxRow.className = 'ed-tbar-row'; ctxRow.setAttribute('role', 'group'); ctxRow.setAttribute('aria-label', '표 칸 막대');
  const item = (text, data, aria) => { const b = btn(text, data, aria); b.setAttribute('role', 'menuitem'); return b; };
  for (const [key, text, aria] of TABLE_BAR) ctxRow.append(item(text, {edTable: key}, aria));
  for (const [key, text, aria] of TABLE_BAR_COLW) ctxRow.append(item(text, {edColw: key}, aria));
  const ctxMoreBtn = btn('⋯', {edBarOpen: '1'}, '표 칸 메뉴 더 열기'); ctxMoreBtn.setAttribute('role', 'menuitem'); ctxMoreBtn.setAttribute('aria-expanded', 'false'); ctxRow.append(ctxMoreBtn);
  const ctxMore = document.createElement('div'); ctxMore.className = 'ed-tbar-more'; ctxMore.hidden = true; ctxMore.setAttribute('role', 'group'); ctxMore.setAttribute('aria-label', '표 칸 메뉴 목록');
  for (const [key, text, aria] of TABLE_MORE) { const b = item(text, {edTable: key}, aria); if (key === 'tableDel') b.classList.add('is-danger'); ctxMore.append(b); }
  ctxMore.append(item('열 너비 고르게', {edColw: 'even'}, '열 너비 고르게'));
  ctx.append(ctxRow, ctxMore);
  // NOTE-인용해서쓰기: chosen letters (a drag, Shift+arrows, a phone's long press) get a small menu right under them — [인용]. It sits
  // under the letters because a phone's own cut/copy bar is above them. PC: a right click on the chosen letters puts it at the pointer
  // (in a table cell the cell menu gets [인용] on top instead).
  const qmenu = document.createElement('div');
  qmenu.className = 'ed-ctx ed-qmenu'; qmenu.hidden = true; qmenu.setAttribute('role', 'menu'); qmenu.setAttribute('aria-label', '선택한 글 메뉴');
  const qbtn = btn('인용', {edQuote: '1'}, '선택한 글 인용'); qbtn.setAttribute('role', 'menuitem'); qmenu.append(qbtn);
  const ctxQuote = btn('인용', {edQuote: '1'}, '선택한 글 인용'); ctxQuote.setAttribute('role', 'menuitem'); ctxQuote.hidden = true; ctxRow.prepend(ctxQuote);
  const measure = document.createElement('div');
  measure.className = 'ed-doc ed-measure'; measure.setAttribute('aria-hidden', 'true');
  const band = document.createElement('div'); band.className = 'ed-stick';
  const leadAt = lead ? {parent: lead.parentNode, next: lead.nextSibling} : null;
  // Moving a node takes the focus off it: the 제목 칸 the opener focused keeps it (with its cursor).
  const leadFocus = lead && lead.contains(document.activeElement) ? document.activeElement : null;
  const leadSel = leadFocus && 'selectionStart' in leadFocus ? [leadFocus.selectionStart, leadFocus.selectionEnd] : null;
  band.append(...(lead ? [lead] : []), ...(showTools ? [bar] : []), ...(head ? [head] : []));
  if (!showTools) bar.removeChild(note);
  root.append(band, ...(showTools ? [] : [note]), uploads, box, status, ctx, qmenu, measure);
  host.append(root);
  if (leadFocus?.isConnected) { leadFocus.focus({preventScroll: true}); if (leadSel) try { leadFocus.setSelectionRange(...leadSel); } catch {} }
  const headWatch = followWindowHead(root);

  // ── plugins ──
  // The pasted part of a plain-letter paste, kept (mapped through later steps) until it is converted or dismissed.
  const pasteKey = new pm.PluginKey('edPaste');
  // Inside a code block letters stay letters (no markdown paste there).
  const inCode = st => !!st.selection.$from.parent.type.spec.code;
  // NOTE-표붙여넣기: letters to convert after a paste — markdown signs, or a table written as letters (a markdown table the strict
  // signs miss, columns kept apart by tabs). Inside a table cell no table is made, so there only the markdown signs count.
  const inCell = ($pos, N) => { for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type === N.table_cell || $pos.node(d).type === N.table_header) return true; return false; };
  const looksFor = st => inCell(st.selection.$from, st.schema.nodes) ? looksLikeMarkdown : text => looksLikeMarkdown(text) || hasPasteTable(text);
  const pastePlugin = new pm.Plugin({
    key: pasteKey,
    state: {
      init: () => null,
      apply(tr, prev) {
        const meta = tr.getMeta(pasteKey);
        if (meta !== undefined) return meta;
        if (!prev) return null;
        // Typing elsewhere keeps the offer; typing inside the pasted part ends it (it is no longer only the paste).
        const from = tr.mapping.map(prev.from, 1), to = tr.mapping.map(prev.to, -1);
        if (to <= from) return null;
        let touched = false;
        tr.mapping.maps.forEach(map => map.forEach((s, e) => { if (s < prev.to && e > prev.from) touched = true; }));
        return touched && !tr.getMeta('paste') ? null : {...prev, from, to};
      },
    },
  });
  // The text always ends with a line one can type on (after a table, rule, photo, list or quote at the end).
  const endsOpen = d => { const last = d.lastChild; return !!last && (last.type === N.paragraph || last.type === N.heading); };
  const endLinePlugin = new pm.Plugin({
    appendTransaction(trs, old, st) {
      if (!trs.some(tr => tr.docChanged) || endsOpen(st.doc)) return null;
      return st.tr.insert(st.doc.content.size, N.paragraph.create({style: DEFAULT_BODY}));
    },
  });
  // S48-21: a photo row holds 2..PHOTO_ROW_MAX photos. One left (the others were taken out or deleted) is that photo again; an empty one goes.
  // S87-03: 줄 번호(image.row)는 늘 0부터 빈틈없이 이어지고(stackLines), 줄 번호가 없는 묶음엔 칸 크기(tile)도 없다. 묶음 밖 사진엔 줄 번호가 없다.
  const rowOf = p => (typeof p.attrs.row === 'number' ? p.attrs.row : null);
  const stackRowsOf = node => { const r = []; node.forEach(p => r.push(rowOf(p))); return r; };
  // 대표 묶음(요청 3713, photo_row.look = 'lead')은 위아래 묶음이 아니다: 줄 번호·칸 크기를 갖지 않는다(아래 rowsPlugin이 지운다).
  const isLeadRow = node => node.type === N.photo_row && node.attrs.look === 'lead';
  const isStackRow = node => node.type === N.photo_row && !isLeadRow(node) && node.childCount > 0 && stackRowsOf(node).every(v => v !== null);
  const tidyPics = pics => {
    const rows = pics.map(rowOf);
    if (rows.every(v => v === null)) return pics.map(p => (p.attrs.row == null ? p : p.type.create({...p.attrs, row: null})));
    const lines = stackLines(rows);
    return pics.map((p, i) => (p.attrs.row === lines[i] ? p : p.type.create({...p.attrs, row: lines[i]})));
  };
  const rowUntidy = node => {
    const pics = []; node.forEach(p => pics.push(p));
    if (isLeadRow(node)) return node.attrs.tile != null || pics.some(p => rowOf(p) !== null);
    if (tidyPics(pics).some((p, i) => p !== pics[i])) return true;
    return !pics.some(p => rowOf(p) !== null) && node.attrs.tile != null;
  };
  // TGN1(요청 4017): 접기 안 접기는 3단까지(ed-schema TOGGLE_DEPTH_MAX, 저장 정리와 같은 상한). 붙여넣기·끌기·묶기로 더 깊이 들어온 접기는
  // 그 자리에서 펼친다(머리 줄 + 안쪽 줄이 차례대로 그 자리에 — 글자·사진은 그대로). 어떤 길로 들어와도 여기 한 곳이 고친다.
  const foldLimit = new pm.Plugin({
    appendTransaction(trs, old, st) {
      if (!trs.some(tr => tr.docChanged)) return null;
      let deep = null;
      const walk = (node, start, folds) => node.forEach((c, off) => {
        if (deep) return;
        const pos = start + off;
        if (c.type === N.toggle && folds >= TOGGLE_DEPTH_MAX) { deep = {node: c, pos}; return; }
        if (!c.isLeaf && !c.isTextblock) walk(c, pos + 1, folds + (c.type === N.toggle ? 1 : 0));
      });
      const tr = st.tr;
      for (let guard = 0; guard < 200; guard++) {
        deep = null; walk(tr.doc, 0, 0);
        if (!deep) break;
        tr.replaceWith(deep.pos, deep.pos + deep.node.nodeSize, deep.node.content);
      }
      return tr.docChanged ? tr : null;
    },
  });
  const rowsPlugin = new pm.Plugin({
    appendTransaction(trs, old, st) {
      if (!trs.some(tr => tr.docChanged)) return null;
      const bad = [];
      st.doc.descendants((node, pos, parent) => {
        if (node.type === N.photo_row) {
          if (node.childCount < 2 || node.childCount > PHOTO_ROW_MAX) bad.push({node, pos, split: true});
          else if (rowUntidy(node)) bad.push({node, pos});
          return false;
        }
        if (node.type === N.image && node.attrs.row != null && parent?.type !== N.photo_row) bad.push({node, pos, solo: true});
        return true;
      });
      if (!bad.length) return null;
      const tr = st.tr;
      for (const {node, pos, split, solo} of bad.reverse()) {
        if (solo) { tr.setNodeAttribute(pos, 'row', null); continue; }
        if (!split) {
          const pics = []; node.forEach(p => pics.push(p));
          const fixed = isLeadRow(node) ? pics.map(p => (p.attrs.row == null ? p : p.type.create({...p.attrs, row: null}))) : tidyPics(pics);
          let off = pos + 1;
          pics.forEach((p, i) => { if (fixed[i] !== p) tr.setNodeAttribute(off, 'row', fixed[i].attrs.row); off += p.nodeSize; });
          if (!fixed.some(p => rowOf(p) !== null) && node.attrs.tile != null) tr.setNodeAttribute(pos, 'tile', null);
          continue;
        }
        const pics = []; node.forEach(p => pics.push(p));
        const parts = [];
        for (let i = 0; i < pics.length; i += PHOTO_ROW_MAX) {
          const part = tidyPics(pics.slice(i, i + PHOTO_ROW_MAX));
          if (part.length === 1) parts.push(part[0].attrs.row == null ? part[0] : part[0].type.create({...part[0].attrs, row: null}));
          else if (isLeadRow(node)) parts.push(N.photo_row.create({look: 'lead', wide: node.attrs.wide}, part.map(p => (p.attrs.row == null ? p : p.type.create({...p.attrs, row: null})))));
          else parts.push(N.photo_row.create(part.some(p => rowOf(p) !== null) && node.attrs.tile ? {tile: node.attrs.tile} : null, part));
        }
        tr.replaceWith(pos, pos + node.nodeSize, parts);
      }
      return tr;
    },
  });
  // Column widths: before a column edge drag starts, every column gets its shown width (so nothing jumps), and when it
  // ends, a table wider than the text is scaled down to fit (the saved widths are what every reader shows, as shares).
  const textWidth = () => {
    const cs = getComputedStyle(view.dom);
    return Math.max(120, view.dom.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
  };
  // The table around pos (or right after it) in a state or a document.
  const tableAt = (stOrDoc, pos) => {
    const d0 = stOrDoc.doc || stOrDoc, $p = d0.resolve(pos);
    for (let d = $p.depth; d > 0; d--) if ($p.node(d).type === N.table) return {node: $p.node(d), pos: $p.before(d), start: $p.start(d)};
    const after = d0.nodeAt(pos);
    return after && after.type === N.table ? {node: after, pos, start: pos + 1} : null;
  };
  function shownWidths(t) {
    const dom = view.nodeDOM(t.pos);
    const tableEl = dom && (dom.tagName === 'TABLE' ? dom : dom.querySelector?.('table'));
    const row = tableEl?.querySelector('tr');
    const out = [];
    if (!row) return out;
    for (const cell of row.children) { const span = +cell.getAttribute('colspan') || 1; for (let i = 0; i < span; i++) out.push(Math.round(cell.getBoundingClientRect().width / span)); }
    return out;
  }
  // Sets the columns' widths (px, one per column) on every cell of the table at t.
  function setWidths(tr, t, widths) {
    const map = pm.TableMap.get(t.node), seen = new Set();
    for (let i = 0; i < map.map.length; i++) {
      const pos = map.map[i];
      if (seen.has(pos)) continue;
      seen.add(pos);
      const cell = t.node.nodeAt(pos), rect = map.findCell(pos);
      const colwidth = [];
      for (let c = rect.left; c < rect.right; c++) colwidth.push(Math.max(0, Math.min(LIMITS.colWidth, Math.round(widths[c] || 0))));
      if (JSON.stringify(cell.attrs.colwidth) !== JSON.stringify(colwidth)) tr.setNodeMarkup(t.start + pos, null, {...cell.attrs, colwidth});
    }
    return tr;
  }
  const widthsOf = t => { const first = t.node.firstChild; const cells = []; first.forEach(c => cells.push(c.attrs)); return widthsOfRow(cells); };
  function freezeColumns(t) {
    const widths = widthsOf(t);
    if (widths.length && widths.every(w => w > 0)) return false;
    const shown = shownWidths(t);
    if (shown.length !== widths.length) return false;
    view.dispatch(setWidths(view.state.tr, t, widths.map((w, i) => w || shown[i])).setMeta('addToHistory', false));
    return true;
  }
  function fitToText(tr, t) {
    const widths = widthsOf(t), total = widths.reduce((a, b) => a + b, 0), room = textWidth();
    if (!total || total <= room) return tr;
    return setWidths(tr, t, widths.map(w => Math.max(24, Math.floor(w * room / total))));
  }
  // Double click on a column edge: that column as wide as its longest line (others keep their width).
  function fitColumn(handlePos) {
    const t = tableAt(view.state, handlePos);
    if (!t) return;
    freezeColumns(t);
    const tt = tableAt(view.state, handlePos), map = pm.TableMap.get(tt.node);
    const col = map.colCount(handlePos - tt.start) + tt.node.nodeAt(handlePos - tt.start).attrs.colspan - 1;
    let widest = 0;
    for (let r = 0; r < map.height; r++) {
      const pos = map.map[r * map.width + col], dom = view.nodeDOM(tt.start + pos);
      if (!dom) continue;
      measure.textContent = '';
      for (const child of dom.childNodes) measure.append(child.cloneNode(true));
      widest = Math.max(widest, measure.getBoundingClientRect().width);
    }
    measure.textContent = '';
    const widths = widthsOf(tt);
    widths[col] = Math.max(40, Math.ceil(widest) + 24);
    const tr = setWidths(view.state.tr, tt, widths);
    view.dispatch(fitToText(tr, tableAt(tr.doc, tt.pos + 1) || tt));
  }
  const resizePlugin = new pm.Plugin({
    props: {
      handleDOMEvents: {
        mousedown(v, event) {
          const rs = pm.columnResizingPluginKey.getState(v.state);
          if (!rs || rs.activeHandle < 0 || rs.dragging || event.button !== 0 || event.detail > 1) return false;
          const t = tableAt(v.state, rs.activeHandle);
          if (t) freezeColumns(t);
          return false;
        },
        dblclick(v, event) {
          const rs = pm.columnResizingPluginKey.getState(v.state);
          if (!rs || rs.activeHandle < 0) return false;
          event.preventDefault();
          fitColumn(rs.activeHandle);
          return true;
        },
      },
    },
    appendTransaction(trs, old, st) {
      const ended = trs.some(tr => { const m = tr.getMeta(pm.columnResizingPluginKey); return m && 'setDragging' in m && m.setDragging === null; });
      if (!ended) return null;
      const was = pm.columnResizingPluginKey.getState(old);
      const t = was && was.activeHandle > -1 ? tableAt(st, Math.min(was.activeHandle, st.doc.content.size)) : null;
      if (!t) return null;
      const tr = fitToText(st.tr, t);
      return tr.docChanged ? tr : null;
    },
  });
  // ED-표크기끌기: a small handle at the table's bottom right corner. Dragging it with the mouse scales every column by the
  // same factor (shares stay; the table is as wide as the columns' sum, never wider than the text, never under MIN_COL per
  // column), the border follows while dragging, and letting go saves the new colwidths (one undo step). The saved size is
  // the cells' colwidth, which every reader already draws, so nothing else changes. Fingers do not drag it (see the report).
  const MIN_COL = 32;
  function paintWidths(tv, widths) {
    const lay = tableLayout(widths);
    [...tv.colgroup.children].forEach((col, i) => { col.style.width = lay ? lay.cols[i] : ''; });
    tv.table.style.width = lay ? `${lay.width}px` : '';
  }
  function startTableResize(tv, event) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    let t = tableAt(view.state, view.posAtDOM(tv.contentDOM, 0));
    if (!t) return;
    freezeColumns(t);
    t = tableAt(view.state, view.posAtDOM(tv.contentDOM, 0));
    const start = widthsOf(t), startTotal = start.reduce((a, b) => a + b, 0), startX = event.clientX;
    if (!start.length || !startTotal) return;
    const room = Math.max(textWidth(), startTotal);
    let latest = {widths: start, total: startTotal};
    tv.dom.classList.add('is-resizing');
    tv.resizer.setPointerCapture?.(event.pointerId);
    const move = e => {
      latest = scaleWidths(start, startTotal + (e.clientX - startX), {min: MIN_COL, max: room});
      paintWidths(tv, latest.widths);
    };
    const finish = save => {
      tv.resizer.removeEventListener('pointermove', move);
      tv.resizer.removeEventListener('pointerup', up);
      tv.resizer.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', esc, true);
      tv.dom.classList.remove('is-resizing');
      try { tv.resizer.releasePointerCapture?.(event.pointerId); } catch { /* already released */ }
      const now = tableAt(view.state, view.posAtDOM(tv.contentDOM, 0));
      if (save && now && latest.widths.join() !== start.join()) { view.dispatch(setWidths(view.state.tr, now, latest.widths)); say('표 크기를 바꿨어요.'); }
      else tv.layout();
    };
    const up = () => finish(true), cancel = () => finish(false);
    const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } };
    tv.resizer.addEventListener('pointermove', move);
    tv.resizer.addEventListener('pointerup', up);
    tv.resizer.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', esc, true);
  }

  // The table as drawn in the editor: the same layout readers use (ed-render.mjs, ed-schema.mjs tableLayout), plus a small
  // grip at its top left corner that selects the whole table and a handle at its bottom right corner that resizes it.
  const touchPhone = phoneTouchMedia(), tableViews = new Set();
  const syncTableGrips = () => { for (const t of tableViews) t.syncGrip(); };
  touchPhone?.addEventListener?.('change', syncTableGrips);
  class TableView {
    constructor(node) {
      this.node = node;
      this.dom = document.createElement('div'); this.dom.className = 'tableWrapper ed-table-wrap';
      this.grip = document.createElement('span'); this.grip.className = 'ed-table-grip'; this.grip.contentEditable = 'false';
      this.grip.setAttribute('aria-hidden', 'true'); this.grip.title = '표 전체 선택';
      this.box = document.createElement('div'); this.box.className = 'ed-table-box';
      this.resizer = document.createElement('span'); this.resizer.className = 'ed-table-resize'; this.resizer.contentEditable = 'false';
      this.resizer.setAttribute('aria-hidden', 'true');
      this.resizer.addEventListener('pointerdown', e => startTableResize(this, e));
      this.table = document.createElement('table'); this.table.className = 'ed-table';
      this.colgroup = this.table.appendChild(document.createElement('colgroup'));
      this.contentDOM = this.table.appendChild(document.createElement('tbody'));
      this.box.append(this.table, this.resizer);
      this.dom.append(this.box);
      tableViews.add(this); this.syncGrip();
      this.layout();
    }
    // NOTE-블록꾹눌러잡기(S71-66 ④): a phone (finger, ≤760px) has no corner grip — too small for a finger. There a table is chosen with
    // [표 선택] in the table row, and held by its outer edge for its block menu (notes). Not a hidden grip: it is not in the table at all.
    syncGrip() {
      if (touchPhone?.matches) this.grip.remove();
      else if (!this.grip.isConnected) this.dom.prepend(this.grip);
    }
    destroy() { tableViews.delete(this); }
    layout() {
      const cells = []; this.node.firstChild?.forEach(c => cells.push(c.attrs));
      const widths = widthsOfRow(cells), lay = tableLayout(widths);
      while (this.colgroup.childElementCount > widths.length) this.colgroup.lastChild.remove();
      while (this.colgroup.childElementCount < widths.length) this.colgroup.append(document.createElement('col'));
      [...this.colgroup.children].forEach((col, i) => { col.style.width = lay ? lay.cols[i] : ''; });
      this.dom.classList.toggle('ed-wide', this.node.attrs.wide === true);
      for (let i = 1; i <= LIMITS.indent; i++) this.dom.classList.toggle(`ed-indent-${i}`, this.node.attrs.indent === i);
      this.table.classList.toggle('ed-fixed', !!lay);
      this.table.style.minWidth = '';
      this.table.style.width = lay ? `${lay.width}px` : '';
    }
    update(node) { if (node.type !== this.node.type) return false; this.node = node; this.layout(); return true; }
    ignoreMutation(record) { return (record.type === 'childList' && record.target === this.dom) || record.type === 'attributes' && (record.target === this.dom || record.target === this.box || record.target === this.table || this.colgroup.contains(record.target) || this.resizer.contains(record.target)) || this.grip.contains(record.target) || this.resizer.contains(record.target); }
    stopEvent(event) { return this.grip.contains(event.target) || this.resizer.contains(event.target); }
  }

  // ── keys ──
  const paragraphAttrs = node => node.type === N.paragraph ? {type: N.paragraph, attrs: {style: node.attrs.style, align: node.attrs.align, indent: node.attrs.indent}} : null;
  const enter = pm.chainCommands(pm.splitListItem(N.list_item), pm.newlineInCode, pm.createParagraphNear, pm.liftEmptyBlock,
    pm.splitBlockAs((node, atEnd) => (atEnd && node.type === N.heading) ? {type: N.paragraph, attrs: {style: DEFAULT_BODY, align: node.attrs.align, indent: node.attrs.indent}} : paragraphAttrs(node)));
  const hardBreak = pm.chainCommands(pm.exitCode, (state, dispatch) => { dispatch?.(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true; });
  // Tab in a table: the next cell; in the last cell a new row first.
  const nextCellOrRow = (state, dispatch) => {
    if (!pm.isInTable(state)) return false;
    if (pm.goToNextCell(1)(state, dispatch)) return true;
    if (!dispatch) return true;
    pm.addRowAfter(state, tr => {
      const next = state.apply(tr);
      const rect = pm.selectedRect(next), cellPos = rect.tableStart + rect.map.map[(rect.bottom) * rect.map.width];
      tr.setSelection(pm.TextSelection.near(tr.doc.resolve(cellPos + 1))).scrollIntoView();
      dispatch(tr);
    });
    return true;
  };
  const indentBy = step => (state, dispatch) => {
    const blocks = textblocksInSelection(state).filter(b => b.node.type === N.paragraph || b.node.type === N.heading);
    if (!blocks.length) return false;
    const tr = state.tr;
    for (const {node, pos} of blocks) tr.setNodeAttribute(pos, 'indent', Math.max(0, Math.min(LIMITS.indent, (node.attrs.indent || 0) + step)));
    if (dispatch && tr.docChanged) dispatch(tr);
    return true;
  };
  // A whole table chosen (all of its cells, or the table node): Backspace/Delete removes it.
  const wholeTable = st => {
    const sel = st.selection;
    if (sel instanceof pm.NodeSelection && sel.node.type === N.table) return true;
    return sel instanceof pm.CellSelection && sel.isRowSelection() && sel.isColSelection();
  };
  // 표 들여쓰기(이슈 3718): 표 전체를 고른 상태(표 블록 또는 모든 칸)에서만 표 한 덩어리가 움직인다. 칸 안에 커서가 있으면 여기 오지 않아 Tab은 칸 이동 그대로.
  const tableIndentBy = step => (state, dispatch) => {
    if (!wholeTable(state)) return false;
    const sel = state.selection;
    const pos = sel instanceof pm.NodeSelection ? sel.from : sel.$anchorCell.before(-1);
    const node = state.doc.nodeAt(pos);
    if (!node || node.type !== N.table || state.doc.resolve(pos).depth !== 0) return false;
    const next = Math.max(0, Math.min(LIMITS.indent, (node.attrs.indent || 0) + step));
    if (dispatch && next !== (node.attrs.indent || 0)) dispatch(state.tr.setNodeAttribute(pos, 'indent', next));
    return true;
  };
  const removeWholeTable = (state, dispatch) => wholeTable(state) ? pm.deleteTable(state, dispatch) : false;
  // On the line just after (Backspace) or before (Delete) a table, rule or photo: choose that block first, so a press never
  // removes a table without showing it.
  const chooseNeighbour = dir => (state, dispatch) => {
    const sel = state.selection;
    if (!(sel instanceof pm.TextSelection) || !sel.empty) return false;
    const $c = sel.$cursor, parent = $c.parent;
    if (!parent.isTextblock || (dir < 0 ? $c.parentOffset !== 0 : $c.parentOffset !== parent.content.size)) return false;
    const $edge = state.doc.resolve(dir < 0 ? $c.before() : $c.after());
    const other = dir < 0 ? $edge.nodeBefore : $edge.nodeAfter;
    if (!other || !(other.type === N.table || other.type === N.image || other.type === N.photo_row || other.type === N.file || other.type === N.subnote || other.type === N.record_embed || other.type === N.calendar || other.type === N.horizontal_rule || other.type === N.vertical_rule)) return false;
    if (!dispatch) return true;
    // An empty line between a block and the end goes first only when it is not the last line (the end line always stays).
    const at = dir < 0 ? $edge.pos - other.nodeSize : $edge.pos;
    if (other.type === N.table) {
      const map = pm.TableMap.get(other);
      dispatch(state.tr.setSelection(pm.CellSelection.create(state.doc, at + 1 + map.map[0], at + 1 + map.map[map.map.length - 1])).scrollIntoView());
    } else dispatch(state.tr.setSelection(pm.NodeSelection.create(state.doc, at)).scrollIntoView());
    say(other.type === N.table ? '표를 선택했어요. 한 번 더 누르면 삭제해요.' : '선택했어요. 한 번 더 누르면 삭제해요.');
    return true;
  };
  // ↑ in a table's first row / ↓ in its last row: out of the table. When no line is there (the table starts the text, or
  // sits next to another table, rule or photo) the cursor becomes a gap cursor there, and typing makes a line.
  const leaveTable = dir => (state, dispatch, v) => {
    const sel = state.selection;
    if (!(sel instanceof pm.TextSelection) || !sel.empty || !pm.isInTable(state)) return false;
    if (v && !v.endOfTextblock(dir < 0 ? 'up' : 'down')) return false;
    const $c = sel.$from;
    let depth = -1;
    for (let d = $c.depth; d > 0; d--) if ($c.node(d).type === N.table) { depth = d; break; }
    if (depth < 0) return false;
    const table = $c.node(depth), map = pm.TableMap.get(table), start = $c.start(depth);
    const cellPos = $c.before(depth + 2) - start, rect = map.findCell(cellPos);
    if (dir < 0 ? rect.top !== 0 : rect.bottom !== map.height) return false;
    const edge = dir < 0 ? $c.before(depth) : $c.after(depth), $edge = state.doc.resolve(edge);
    const other = dir < 0 ? $edge.nodeBefore : $edge.nodeAfter;
    if (other && other.isTextblock) {
      dispatch?.(state.tr.setSelection(pm.TextSelection.create(state.doc, dir < 0 ? edge - 1 : edge + 1)).scrollIntoView());
      return true;
    }
    if (!pm.GapCursor.valid($edge)) return false;
    dispatch?.(state.tr.setSelection(new pm.GapCursor($edge)).scrollIntoView());
    return true;
  };
  const keys = {
    ArrowUp: leaveTable(-1), ArrowDown: leaveTable(1),
    Enter: enter, 'Shift-Enter': hardBreak, 'Mod-Enter': () => false,
    'Mod-z': pm.undo, 'Mod-y': pm.redo, 'Shift-Mod-z': pm.redo,
    'Mod-b': pm.toggleMark(M.strong), 'Mod-i': pm.toggleMark(M.em), 'Mod-u': pm.toggleMark(M.underline),
    'Mod-k': () => { openPanel('link'); return true; },
    // NOTE-노트편집기PC ②: 취소선·형광펜 단축키, Ctrl+/ = 서식 창으로 들어가기(고른 글이 있을 때).
    [FORMAT_SHORTCUTS.strike]: pm.toggleMark(M.strike),
    [FORMAT_SHORTCUTS.highlight]: () => { setNamedMark(M.highlight, namedMark(view.state, M.highlight) ? '' : 'yellow'); return true; },
    [FORMAT_SHORTCUTS.enter]: () => !!fmtPop?.enter(),
    // NOTE-노트편집기PC ③: Alt+F10 = 위 단추 줄로 들어가기(←→ 옮김 · Enter 누름 · Esc 글로 돌아옴).
    'Alt-F10': () => enterTools(),
    // NOTE-노트편집기PC ④: 제목 단축키 Ctrl+Alt+1~3(같은 제목에서 다시 누르면 본문으로).
    ...Object.fromEntries([1, 2, 3].map(n => [`Mod-Alt-${n}`, () => { setTextStyle(currentStyle(view.state) === `h${n}` ? DEFAULT_BODY : `h${n}`); return true; }])),
    Escape: () => { if (!openName) return false; closePanels(); return true; },
    'Mod-\\': (st, d) => clearFormat(st, d),
    Tab: pm.chainCommands(tableIndentBy(1), nextCellOrRow, pm.sinkListItem(N.list_item), indentBy(1)),
    'Shift-Tab': pm.chainCommands(tableIndentBy(-1), pm.goToNextCell(-1), pm.liftListItem(N.list_item), indentBy(-1)),
    Backspace: pm.chainCommands(removeWholeTable, chooseNeighbour(-1)),
    Delete: pm.chainCommands(removeWholeTable, chooseNeighbour(1)),
    'Mod-Backspace': removeWholeTable,
  };
  // V91-BR2 only: a shortcut of a button that is not shown is used up and does nothing (the letters would not keep that mark; the browser's
  // own Ctrl+I in an editable box is not let through). tabMoves: Tab / Shift+Tab are not taken (the page moves the focus out of the box).
  if (only) {
    const OF = {'Mod-b': 'strong', 'Mod-i': 'em', 'Mod-u': 'underline', [FORMAT_SHORTCUTS.strike]: 'strike', [FORMAT_SHORTCUTS.highlight]: 'highlight', 'Mod-k': 'link',
      'Mod-Alt-1': 'style', 'Mod-Alt-2': 'style', 'Mod-Alt-3': 'style'};
    for (const [k, key] of Object.entries(OF)) if (!shown(key)) keys[k] = () => true;
  }
  if (tabMoves) { delete keys.Tab; delete keys['Shift-Tab']; }
  // ED③ 노트 shortcuts (only with shortcuts: true). Headings and lists stay what the buttons make (body style, automatic markers).
  // A list or quote is not started inside a table cell, a list item or a code block (only a plain top-level line).
  // TGN1(요청 4017): 접기 안쪽 줄도 같은 바로 쓰기(문서 → 접기 → 접기 사슬의 본문 줄). 접기 머리 줄(▸ 줄)은 '# ' 같은 제목만(TGH1) —
  // 목록·인용·코드·구분선은 머리 줄 자리에 들어갈 수 없어 편집기 규칙이 저절로 거절한다(아래 '---'는 직접 막음).
  const holdChain = $s => { for (let d = 0; d < $s.depth; d++) { const n = $s.node(d); if (n.type !== N.doc && n.type !== N.toggle) return false; } return true; };
  const topLine = $s => $s.depth >= 1 && $s.parent.type === N.paragraph && holdChain($s);
  const foldHead = $s => $s.depth >= 2 && $s.node($s.depth - 1).type === N.toggle && $s.index($s.depth - 1) === 0;
  const onlyTop = rule => { const handler = rule.handler; rule.handler = (st, match, from, to) => topLine(st.doc.resolve(from)) ? handler(st, match, from, to) : null; return rule; };
  const shortcutRules = shortcuts ? [
    onlyTop(pm.textblockTypeInputRule(/^(#{1,3})\s$/, N.heading, m => ({level: m[1].length}))),
    onlyTop(pm.wrappingInputRule(/^\s*([-*])\s$/, N.bullet_list)),
    onlyTop(pm.wrappingInputRule(/^(1)\.\s$/, N.ordered_list, m => ({order: +m[1]}), (m, node) => node.childCount + node.attrs.order === +m[1])),
    onlyTop(pm.wrappingInputRule(/^\s*>\s$/, N.blockquote)),
    // NOTE-코드칸바로쓰기: three backticks on a plain top-level line turn it into a code block right away (no space needed).
    onlyTop(pm.textblockTypeInputRule(/^```$/, N.code_block)),
    // NOTE-노트편집기PC ④(2026-12-01 승인 4절): `[] `(또는 `[ ] `) = 할 일 체크 목록, `---` = 구분선(칸 없이 바로, 아래에 빈 줄에서 이어 씀).
    onlyTop(pm.wrappingInputRule(/^\s*\[\s?\]\s$/, N.bullet_list, {marker: CHECK_MARKER})),
    new pm.InputRule(/^---$/, (st, match, start) => {
      const $s = st.doc.resolve(start);
      if (!topLine($s) || foldHead($s)) return null;
      const from = $s.before(), tr = st.tr.replaceWith(from, $s.after(), [N.horizontal_rule.create(), N.paragraph.create({style: DEFAULT_BODY})]);
      return tr.setSelection(pm.TextSelection.create(tr.doc, from + 2));
    }),
    new pm.InputRule(/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, (st, match, from, to) => {
      const text = match[1], tr = st.tr;
      tr.replaceWith(from, to, st.schema.text(text, [...st.doc.resolve(from).marks(), M.strong.create()]));
      return tr.removeStoredMark(M.strong);
    }),
  ] : [];
  // One undo after a shortcut (Backspace right after it, Ctrl+Z or [↶]) gives the typed marks back as letters, "## " included.
  const shortcutKeys = shortcuts ? {Backspace: pm.undoInputRule, 'Mod-z': pm.chainCommands(pm.undoInputRule, pm.undo)} : null;
  // NOTE-노션편집 ①(나): the '/' list and the folded ▸ line take their keys before the editor's own keymap.
  let blockPart = null, gtaskPart = null;
  const blockKeys = new pm.Plugin({props: {handleKeyDown: (v, e) => !!blockPart && blockPart.handleKey(v, e)}});
  // S69-98 NOTE-에버노트 ⑧: the '[[' note list (ed-note-link.js) takes its keys first while it is open.
  let noteLinkPart = null;
  const noteLinkKeys = new pm.Plugin({props: {handleKeyDown: (v, e) => !!noteLinkPart && noteLinkPart.handleKey(v, e)}});
  // NTR2: 결과 블록(record_body, 맨 위 단)의 차례·내용이 바뀌는 변경은 받지 않는다(지우기·고치기·옮기기·복제). 다른 글은 그대로 고친다.
  // NTR3: 날짜 줄·상세는 고치되 맨 위 단에만 둔다(목록·접기 안으로 들어가는 변경은 받지 않음 — 서버도 거절).
  const bodiesOf = d => { const out = []; d.forEach(n => { if (n.type.name === 'record_body') out.push(n); }); return out; };
  const nestedRecord = d => { let found = false; d.forEach(top => { if (!found && top.type.name !== 'record_body') top.descendants(n => { if (RECORD_NODES.includes(n.type.name)) found = true; return !found; }); }); return found; };
  // NTB2: 서버가 만든 회차 노트의 하위 노트 블록(noteLinks.locked)은 지우지 않는다(자리 옮기기는 받는다). 막으면 한 줄 알림.
  const lockedSubs = d => { const out = []; d.descendants(n => { if (n.type === N.subnote && noteLinks?.locked?.(n.attrs.id)) out.push(n.attrs.id); return n.type === N.toggle; }); return out; };
  let lockedSaid = 0;
  const subnoteGuard = new pm.Plugin({filterTransaction: (tr, st) => {
    if (!tr.docChanged || !noteLinks?.locked) return true;
    const after = new Set(lockedSubs(tr.doc));
    if (lockedSubs(st.doc).every(id => after.has(id))) return true;
    if (Date.now() - lockedSaid > 1500) { lockedSaid = Date.now(); showNote('서버가 만든 기록 블록은 삭제할 수 없어요.'); }
    return false;
  }});
  const recordGuard = new pm.Plugin({filterTransaction: (tr, st) => {
    if (!tr.docChanged) return true;
    const a = bodiesOf(st.doc), b = bodiesOf(tr.doc);
    return a.length === b.length && a.every((n, i) => n.eq(b[i])) && !nestedRecord(tr.doc);
  }});
  // NTR3: 날짜 줄 맨 앞에서 Backspace = 날짜 칩 지우기(그 줄은 보통 글이 된다). 상세 안 맨 앞 Backspace는 상세 밖으로 나가지 않는다(isolating).
  const recordKeys = new pm.Plugin({props: {handleKeyDown: (v, e) => {
    if (e.key !== 'Backspace' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false;
    const {$from, empty} = v.state.selection;
    if (!empty || ($from.parent.type !== N.record_line && $from.parent.type !== N.date_line) || $from.parentOffset !== 0 || $from.depth !== 1) return false;
    unchipAt(v, $from.before(1)); return true;
  }}});
  // 흔들림 이슈 3905·4127·4255(원인 — 사실): ProseMirror는 편집기에 처음 초점이 올 때 20ms 뒤 '브라우저 선택이 편집기가 아는 선택과 다르면 편집기 쪽으로
  // 되돌리기'를 한다(크롬이 초점 때 선택을 엉뚱한 곳에 두는 것을 바로잡는 장치). 그 20ms 안에 키(Home·Shift+화살표)로 선택을 옮기면, 편집기가 그 선택을
  // 읽기 전(selectionchange·키를 뗄 때 읽음)에 되돌리기가 먼저 와서 커서가 누른 자리로 돌아가고 고른 글이 없어졌다(서식 창이 뜨지 않음 — 키를 누르고 떼는
  // 사이에 20ms가 지나면 매번 재현). 같은 장치를 여기서 하되, 초점 뒤 키를 누른 적이 있으면 되돌리지 않는다(사람이 키로 옮긴 선택이 맞다).
  // 여기서 focused를 켜 두므로 뒤따르는 PM 기본 focus 처리(마지막 초점 시각 기록)는 자기 되돌리기를 다시 걸지 않는다.
  // 흔들림 이슈 4419(원인 — 사실): 초점이 누름(마우스·손가락)으로 왔을 때도 같은 일이 났다. 누름의 차례는 mousedown → 초점 → mouseup이고 브라우저는
  // 누른 자리에 커서를 둔다. 편집기가 그 커서를 읽기(selectionchange) 전에 20ms가 지나면 되돌리기가 커서를 편집기가 알던 자리(글 맨 앞 줄)로 옮겨,
  // 둘째 줄을 누르고 [구글 할 일로]를 눌렀는데 첫 줄이 할 일로 바뀌었다(폰 손가락 누름은 touchend 뒤 mousedown·초점·mouseup이 한꺼번에 와 이 틈에 잘 걸림).
  // 누름으로 온 초점은 누른 자리가 맞으므로 되돌리지 않는다(누르는 동안 = 편집기 안 mousedown부터 mouseup까지).
  // 글자가 골라져 있으면(꾹 눌러 낱말 고르기: mousedown 없이 초점과 고르기가 함께 온다) 되돌리지 않고 편집기가 읽는다 — 화면이 바쁘면 이 예약이 selectionchange보다
  // 먼저 와서 막 고른 글이 풀리고 서식 줄이 뜨지 않았다(사실: 차례를 고정하면 매번 재현). 크롬이 초점 때 엉뚱하게 두는 것은 커서뿐이라 바로잡기는 그대로다.
  let keysSinceFocus = 0, pressing = false;
  const pressEnd = () => { pressing = false; };
  const focusSettle = new pm.Plugin({
    view: () => {
      window.addEventListener('mouseup', pressEnd, true); window.addEventListener('dragend', pressEnd, true);
      return {destroy() { window.removeEventListener('mouseup', pressEnd, true); window.removeEventListener('dragend', pressEnd, true); }};
    },
    props: {handleDOMEvents: {
      mousedown: () => { pressing = true; return false; },
      keydown: () => { keysSinceFocus++; return false; },
      focus: v => {
        if (v.focused) return false;
        v.domObserver.stop(); v.dom.classList.add('ProseMirror-focused'); v.domObserver.start(); v.focused = true;
        const mark = keysSinceFocus, byPress = pressing;
        setTimeout(() => {
          if (!v.docView || !v.hasFocus() || byPress || keysSinceFocus !== mark || v.domObserver.currentSelection.eq(v.domSelectionRange())) return;
          if (v.domSelectionRange().isCollapsed === false) syncSelection(); else v.focus();
        }, 20);
        return false;
      },
    }},
  });
  const plugins = [focusSettle, recordGuard, subnoteGuard, recordKeys, noteLinkKeys, blockKeys, resizePlugin, pm.columnResizing({handleWidth: 6, cellMinWidth: 32, defaultCellMinWidth: 48, View: TableView}),
    pm.history(), ...(shortcuts ? [pm.inputRules({rules: shortcutRules}), pm.keymap(shortcutKeys)] : []),
    pm.keymap(keys), pm.keymap(pm.baseKeymap), pm.gapCursor(), pm.tableEditing(), pastePlugin, endLinePlugin, foldLimit, rowsPlugin, gtaskDedupe(pm, N)];
  // 문서가 그림으로 시작하면 ProseMirror의 첫 선택이 그 그림(블록 선택)이 된다. 아직 아무도 누르지 않았는데 선택돼 있으면
  // 화면엔 표시가 없고, 사용자가 그 그림을 처음 눌러도 '같은 선택'이라 표시(선택 테두리·손잡이)가 안 뜬다 → 처음엔 글 커서로 시작한다.
  const startState = (d) => {
    const st0 = pm.EditorState.create({doc: d, plugins});
    if (!(st0.selection instanceof pm.NodeSelection)) return st0;
    let at = -1;
    d.descendants((n, pos) => { if (RECORD_NODES.includes(n.type.name)) return false; if (at < 0 && n.isTextblock) at = pos + 1; return at < 0; });
    return at < 0 ? st0 : st0.apply(st0.tr.setSelection(pm.TextSelection.create(d, at)).setMeta('addToHistory', false));
  };
  let state = startState(doc);
  const fix = pm.fixTables(state);
  if (fix) state = state.apply(fix.setMeta('addToHistory', false));
  if (!endsOpen(state.doc)) state = state.apply(state.tr.insert(state.doc.content.size, N.paragraph.create({style: DEFAULT_BODY})).setMeta('addToHistory', false));

  let pendingPaste = null, pendingImage = null, pastingLetters = false, pointerHeld = false, closeNext = false, fmtPop = null;
  // NOTE-붙여넣기문단사라짐: the paste being read (set by the paste event, before the reader; cleared by handlePaste).
  let outsidePaste = null;
  // The letters of a paste are only the names of the files that came with it (one per line, a path's last part counts).
  const onlyFileNames = (data, text) => {
    const names = new Set(clipboardFiles(data).map(file => file.name).filter(Boolean));
    const lines = String(text).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    return names.size > 0 && lines.length > 0 && lines.every(line => names.has(line) || names.has(line.split(/[\\/]/).pop()));
  };
  const isFileTransfer = data => !!data && ([...(data.types || [])].includes('Files') || (data.files && data.files.length > 0));
  // 편집기 만들기 안에는 await(노트 연결 부품 불러오기)가 있어, 그 사이에 브라우저 선택·입력 알림이 오면 dispatchTransaction이 먼저 불린다.
  // 그때 paint는 아직 만들어지지 않은 도구 줄 부품(inNode 등)을 쓰므로, 만들기가 끝나기 전에는 paint를 부르지 않는다(끝에서 한 번 그린다).
  // 기록 넣기 07 빼기: 넣은 기록 칸이 본문에서 빠지면(메뉴 [빼기]·Delete·Backspace·잘라내기) 한 줄 알림 + [되돌리기](편집기 되돌리기 한 걸음과 같다).
  // 옮기기(끌기·Alt+↑↓)는 같은 걸음에 다시 들어가 빠진 것이 아니다. 되돌리기·다시하기로 바뀐 것에는 알리지 않는다.
  const embedKeysOf = d => { const out = new Set(); d.descendants(n => { if (n.type === N.record_embed) out.add(`${n.attrs.kind}.${n.attrs.id}`); return n.type === N.toggle; }); return out; };
  let embedKeys = null;
  function embedsChanged(tr) {
    const was = embedKeys || new Set(), now = embedKeysOf(view.state.doc);
    embedKeys = now;
    if (tr.getMeta('history$') || tr.getMeta('addToHistory') === false || ![...was].some(k => !now.has(k))) return;
    notify('노트에서 뺐어요. 원본은 그대로예요.', {record: false, undo: () => { pm.undo(view.state, view.dispatch); view.focus(); }});
  }
  let built = false;
  const view = new pm.EditorView(box, {
    state,
    nodeViews: {columns: (node, v, getPos) => colsView(node, v, getPos), image: (node, v, getPos) => photoView(node, getPos), photo_row: (node, v, getPos) => photoRowView(node, getPos), file: node => fileView(node), subnote: node => subnoteView(node), record_embed: (node, v, getPos) => embedView(node, getPos), calendar: (node, v, getPos) => calendarView(node, getPos), toggle: (node, v, getPos) => toggleView(node, v, getPos),
      record_line: (node, v, getPos) => recordLineView(node, v, getPos), date_line: (node, v, getPos) => recordLineView(node, v, getPos), record_body: node => recordView(node)},
    attributes: {class: 'ed-doc ed-input', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, spellcheck: 'false',
      ...(placeholder ? {'data-placeholder': placeholder} : {})},
    transformPastedHTML: html => cleanPastedHtml(html, outsidePaste?.text || ''),
    // A whole table copied from this editor (all cells chosen) comes as an open slice that only fits inside a table; outside
    // one it goes in as a table of its own.
    transformPasted(slice, v) {
      // NOTE-붙여넣기문단사라짐: a formatted copy from outside: a blank line (two or more line breaks) splits the paragraph.
      if (outsidePaste?.html) {
        const json = slice.toJSON();
        const at = v.state.selection.$from.parent;
        const split = json && splitBlankLines(json, {style: at.type === N.paragraph ? at.attrs.style : DEFAULT_BODY});
        if (split && split !== json) slice = pm.Slice.fromJSON(schema, split);
      }
      slice = dateLinesFor(slice);
      const only = slice.content.childCount === 1 && slice.content.firstChild;
      if (!only || only.type !== N.table || (slice.openStart === 0 && slice.openEnd === 0) || pm.isInTable(v.state)) return slice;
      return new pm.Slice(slice.content, 0, 0);
    },
    // Plain letters: one paragraph per line, blank lines kept, nothing read as format.
    clipboardTextParser(text, $context) {
      const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
      if ($context.parent.type.spec.code) return new pm.Slice(pm.Fragment.from(schema.text(text)), 0, 0);
      const style = $context.parent.type === N.paragraph ? $context.parent.attrs.style : DEFAULT_BODY;
      const nodes = lines.map(line => N.paragraph.create({style}, line ? schema.text(line) : null));
      return new pm.Slice(pm.Fragment.from(nodes), 1, 1);
    },
    handlePaste(v, event) {
      outsidePaste = null; pendingImage = null;
      const data = event.clipboardData;
      const text = data?.getData('text/plain') || '';
      const html = data?.getData('text/html') || '';
      // A copied picture or file (no letters with it): photos go to [사진], other files to [파일] (where the opener gives them).
      // S52-21 ④: a phone's copy of a photo (gallery, keyboard clipboard) can carry the file's name as its letters (e.g. 20261107_161200.jpg)
      // or only a picture tag: that is still the photo, never the name typed into the text.
      if (isFileTransfer(data) && (!text.trim() || onlyFileNames(data, text))) { void filesFrom(onFiles ? namePasted(clipboardFiles(data)) : data.files); return true; }
      if (pastingLetters) return false;
      // NOTE-사진주소붙여넣기: one photo file address alone (notes only — photos.fromLink): it goes in as letters first (one undo step), then the server's copy of the photo
      // replaces that line (another undo step, so ↶ brings the address back) — see imageFromLink. Any other paste is untouched.
      const imageUrl = photos?.fromLink && !inCode(v.state) ? imageLinkUrl(text) : null;
      if (imageUrl) { pendingImage = imageUrl; pendingPaste = null; return false; }
      // Decide after the paste lands: mark its range when the letters look like markdown and no formatted copy came with them,
      // or the formatted copy only wraps the same letters (signs and all; a phone's copy). Then those letters are pasted.
      const looks = looksFor(v.state);
      const md = !inCode(v.state) && looks(text) && (!html || htmlShowsMarkdown(html, looks));
      pendingPaste = md ? {text, before: v.state.selection.from} : null;
      if (md && html) { pasteLetters(v, text, event); return true; }
      return false;
    },
    handleDrop(v, event, slice, moved) {
      // S48-21: a photo of this text dropped on another photo's left or right half goes beside it (one line).
      if (moved) return dropBeside(v, event, slice);
      if (!isFileTransfer(event.dataTransfer)) return false;
      event.preventDefault();
      void filesFrom(event.dataTransfer.files, v.posAtCoords({left: event.clientX, top: event.clientY})?.pos);
      return true;
    },
    handleDOMEvents: {
      // NOTE-붙여넣기문단사라짐: what came with this paste, for the reader that runs before handlePaste (transformPastedHTML, transformPasted).
      paste(v, event) {
        const data = event.clipboardData, html = data?.getData('text/html') || '';
        outsidePaste = html && !/data-pm-slice/.test(html) ? {html, text: data.getData('text/plain') || ''} : null;
        return false;
      },
      // Letters typed at a gap cursor (before or after a table, rule or photo) start a new line there. The gapcursor plugin
      // covers a composition starting there; this covers plain text input (a pasted word, a keyboard without composition).
      beforeinput(v, event) {
        // A keyboard's clipboard row (Samsung keyboard, Gboard) puts copied letters in as typed text: no paste event comes.
        // Several lines at once are that paste (typing, a word picked from the keyboard or dictation is one line; a composition
        // is not this input type). One line of letters stays as typed ("# 새 메모" typed in a note).
        if (event.inputType === 'insertText' || event.inputType === 'insertReplacementText') {
          const text = event.data ?? event.dataTransfer?.getData('text/plain') ?? '';
          // NOTE-붙여넣기커서끝: every several-line input is that paste, not only markdown: left to the browser, it splits the lines
          // in the page and the editor reads the page back, so the cursor lands a few letters before the end. Through the paste path
          // the cursor is set by the editor, at the end of the pasted letters.
          if (/\n/.test(text) && !v.composing && !inCode(v.state)) {
            event.preventDefault();
            pendingPaste = looksFor(v.state)(text) ? {text, before: v.state.selection.from} : null;
            pasteLetters(v, text);
            return true;
          }
        }
        if (event.inputType !== 'insertText' || !event.data || !(v.state.selection instanceof pm.GapCursor)) return false;
        event.preventDefault();
        v.dispatch(v.state.tr.insertText(event.data).scrollIntoView());
        return true;
      },
      contextmenu(v, event) {
        // NOTE-사진우클릭(2026-12-07): PC 마우스로 사진(한 줄 사진·묶음 안 사진)을 오른쪽 클릭 = 브라우저 메뉴 대신 그 사진의 기능 메뉴(⠿ 메뉴와 같은 목록).
        // 손가락(폰·터치)은 꾹 누르기 길 그대로, 링크·표 칸 안은 지금 그대로.
        const fig = event.target.closest?.('.ed-photo');
        if (fig && v.dom.contains(fig) && blockPart && photos && event.pointerType !== 'touch' && !touchPhone?.matches
            && !event.target.closest?.('a,td,th,input,textarea,button') && blockPart.openPhotoMenu(fig, event.clientX, event.clientY)) { event.preventDefault(); return true; }
        const cell = event.target.closest?.('td,th');
        // NOTE-인용해서쓰기: a PC right click on chosen letters (a phone's long press keeps the phone's own menu).
        syncSelection();
        const quoting = canQuote(v.state) && event.pointerType !== 'touch' && WIDE_PC.matches;
        if (quoting && !(cell && v.dom.contains(cell))) { event.preventDefault(); openQuoteMenu(event.clientX, event.clientY); return true; }
        if (!cell || !v.dom.contains(cell)) return false;
        if (quoting) { ctxQuote.hidden = false; event.preventDefault(); openCtx(event.clientX, event.clientY); return true; }
        const pos = v.posAtDOM(cell, 0);
        // Right click inside a chosen group of cells keeps the group (to merge them); elsewhere the cursor goes there.
        const sel = v.state.selection;
        const inChosen = sel instanceof pm.CellSelection && pos >= sel.from && pos <= sel.to;
        if (!inChosen) v.dispatch(v.state.tr.setSelection(pm.TextSelection.near(v.state.doc.resolve(pos))));
        event.preventDefault();
        openCtx(event.clientX, event.clientY);
        return true;
      },
    },
    dispatchTransaction(tr) {
      // NOTE-인용해서쓰기: the letters typed after [인용] are their own undo step (↶ once takes them, once more the quote).
      if (closeNext && tr.docChanged) { closeNext = false; pm.closeHistory?.(tr); }
      const before = view.state.doc;
      const next = view.state.apply(tr);
      if (pendingImage && tr.getMeta('paste')) {
        const url = pendingImage;
        pendingImage = null;
        view.updateState(next);
        // The server is asked only when the pasted address is a whole line by itself (not in the middle of a sentence).
        if (tr.docChanged && lineWith(view.state.doc, url)) void imageFromLink(url);
      } else if (pendingPaste && tr.getMeta('paste') && tr.docChanged) {
        const to = tr.selection.to, from = tr.mapping.map(pendingPaste.before, -1);
        view.updateState(next);
        pendingPaste = null;
        if (to > from) {
          view.dispatch(view.state.tr.setMeta(pasteKey, {from, to, auto: true}).setMeta('addToHistory', false));
          void convertPasted();
        }
      } else view.updateState(next);
      if (tr.docChanged) onChange?.(getValue());
      if (tr.docChanged && noteLinks?.embeds?.pick) embedsChanged(tr);
      if (tr.docChanged) gtaskPart?.changed(before, tr, view.state.doc);
      if (built) paint();
      blockPart?.update();
      noteLinkPart?.update();
    },
  });
  // NOTE-노션편집 ①(나) 할 일 체크: a press on an item's box (left of its text) ticks or unticks it — on or off 블록 편집, one undo step.
  view.dom.addEventListener('click', e => {
    const li = e.target.closest?.('li');
    if (!li || !view.dom.contains(li) || !li.parentElement?.classList.contains('ed-ul-check')) return;
    const first = li.firstElementChild, r = (first || li).getBoundingClientRect();
    if (e.clientX >= r.left - 2) return;
    let at; try { at = view.posAtDOM(li, 0); } catch { return; }
    const $p = view.state.doc.resolve(at);
    for (let d = $p.depth; d > 0; d--) {
      const node = $p.node(d);
      if (node.type !== N.list_item) continue;
      e.preventDefault();
      view.dispatch(view.state.tr.setNodeMarkup($p.before(d), null, {...node.attrs, checked: !node.attrs.checked}));
      return;
    }
  });
  // 글 폭 넘게 보기(이슈 3698): 글 폭 선(.line-w)을 쓰는 화면(600px 이상)에서만. 켠 블록은 글 폭을 넘어 본문 칸 끝까지(CSS .ed-wide), 표는 칸 폭에 맞춘다.
  // 켠 상태는 그 블록의 속성(wide)으로 노트 내용에 저장된다(새 저장소 없음). 블록 메뉴 항목과 마우스를 올리면 나오는 ↔ 단추가 같은 토글을 쓴다.
  const wideMedia = window.matchMedia?.('(min-width: 600px)');
  const wideRoom = () => !wideMedia || wideMedia.matches;
  // 대표 1장 + 작은 사진(요청 3713): 켜면 줄 번호·칸 크기는 rowsPlugin이 지운다(두 모양은 함께 쓰지 않는다). 되돌리기 한 번 = 이 한 동작.
  const toggleLead = pos => {
    const node = typeof pos === 'number' ? view.state.doc.nodeAt(pos) : null;
    if (!node || node.type !== N.photo_row) return;
    const on = !isLeadRow(node);
    view.dispatch(pm.closeHistory(view.state.tr.setNodeMarkup(pos, undefined, {...node.attrs, look: on ? 'lead' : null, tile: on ? null : node.attrs.tile})));
    say(on ? '대표 1장 + 작은 사진 모양으로 바꿨어요.' : '한 줄 묶음으로 바꿨어요.');
  };
  // 대표 사진 바꾸기: 그 사진을 묶음 맨 앞(큰 칸)으로 옮기고 그 사진을 고른 채로 둔다.
  const leadPick = pos => {
    const st = view.state, c = photoAt(st, pos);
    if (!c?.row || !isLeadRow(c.row.node) || pos === c.row.pos + 1) return;
    const tr = st.tr.delete(pos, pos + c.node.nodeSize).insert(c.row.pos + 1, c.node);
    try { tr.setSelection(pm.NodeSelection.create(tr.doc, c.row.pos + 1)); } catch { /* 고르기 없이도 옮겨졌다 */ }
    view.dispatch(pm.closeHistory(tr).scrollIntoView());
    say('대표 사진을 바꿨어요.');
  };
  const toggleWide = pos => {
    const node = view.state.doc.nodeAt(pos);
    if (!node || !(node.type === N.table || node.type === N.photo_row || node.type === N.image)) return;
    view.dispatch(view.state.tr.setNodeAttribute(pos, 'wide', node.attrs.wide === true ? null : true));
  };
  // '/' › 하위 노트와 [넣기 ▾] › 하위 노트가 같이 쓴다.
  const makeSubnote = noteLinks?.subnote ? async () => {
    // NTB2: 링크 줄 대신 하위 노트 블록(커서 자리)을 넣는다.
    const made = await noteLinks.subnote().catch(() => null);
    if (!made?.id || !view.dom.isConnected) return;
    SUBNOTE_TITLES.set(String(made.id).toLowerCase(), String(made.title || '하위 노트'));
    insertBlock(N.subnote.create({id: String(made.id).toLowerCase()}));
    // NTB3: 새 하위 노트는 제목 칸에 바로 커서(이름을 바로 쓴다 — 칸이 없는 줄이면 본문 커서).
    const nameBox = [...view.dom.querySelectorAll('.ed-subnote-input')].find(el => el.closest('.ed-subnote')?.dataset.subnote === String(made.id).toLowerCase());
    if (nameBox) { nameBox.focus(); nameBox.select(); } else view.focus();
  } : null;
  // 만드는 중인 하위 노트가 글에 자리를 잡을 때까지(settle) — 저장은 이것을 기다린 뒤의 글을 쓴다(요청 4981).
  const placing = new Set();
  const addSubnote = makeSubnote ? () => { const p = makeSubnote().finally(() => placing.delete(p)); placing.add(p); return p; } : null;
  const settle = async () => { while (placing.size) await Promise.allSettled([...placing]); };
  // NOTE-노션편집 ①(나): the block parts (handle ⋮⋮ and its menu, the '/' list). Made for the openers that ask (notes); none elsewhere.
  if (blocks || slash) {
    blockPart = mountBlocks({pm, view, schema, root, box, bar, handles: !!blocks?.on, grab: !!blocks, slash,
      insert: {block: node => insertBlock(node), columns: () => insertColumns(), table: () => insertBlock(newTable(2, 2)), photo: photos ? () => photoAction() : null,
        // NOTE-하위노트: '/' › 하위 노트 — 여는 곳(noteLinks.subnote)이 새 노트를 만들어 {id, title}을 주면 그 자리에 하위 노트 블록을 넣는다(실패하면 여는 곳이 알린다).
        // NRI2: '/' › 날짜 줄 — 조직 노트에서만(records.org). 커서 줄(맨 위 단 문단)을 오늘 날짜 줄로 바꿔 날짜 자리로, 그 밖에서는 [+ 기록]과 같이 맨 위에.
        // NRI2 A-2: 다른 노트(records.org 아님)는 모양만 같은 날짜 줄(date_line — 등록 안 됨).
        dateline: records ? () => slashDateLine() : null,
        subnote: addSubnote,
        embed: noteLinks?.embeds?.pick ? () => noteLinkPart?.pick() : null, // 기록 넣기 07: '/' › 기록 넣기 = 도구 줄과 같은 목록
        calendar: calendar ? () => insertCalendar() : null,
        // 블록 메뉴에 편집기가 더하는 항목(어느 항목이 어느 종류에 나오는지는 ed-block-menu-model.mjs의 표가 정한다):
        // 사진 = 자르기·정렬·원래 크기·따로 놓기/옆 사진과 나란히, 표 = 줄·칸 넣기/빼기·머리줄. 그 블록에 쓸 수 있는 것만 준다.
        // NOTE-사진우클릭(2026-12-07): 사진 메뉴는 '메뉴가 가리키는 사진 한 장'(target = 그 사진의 자리)에만 적용한다 — ⠿ 메뉴와 PC 우클릭이 같은 이 목록을 쓴다.
        // 지금 선택을 따르지 않는다(다른 블록·묶음의 첫 사진이 골라져 있어도 그 사진이 바뀌지 않게). 항목은 실행하기 직전에 그 사진을 고른 뒤 같은 함수를 부른다.
        // 글 폭 넘게 보기·보이는 위치 옮기기 같은 사진 항목이 더해질 때도 여기(와 ed-block-menu-model.mjs의 표)에 한 줄씩 더한다.
        // TGN1: blockPos = 그 블록의 문서 자리(접기 안 블록도).
        extras: (node, blockPos, target) => {
          const at = () => blockPos;
          // 글 폭 넘게 보기(이슈 3698): 글 폭 선을 쓰는 화면(노트·일기)의 사진·사진 묶음·표에만. 폰·폴드 접은 화면(600px 미만)은 글 폭을 안 쓰니 없다. 켜짐 표시 = on.
          // 블록 전체에 걸리는 항목이라 가리키는 사진(target)과 무관하게 준다.
          const wide = lineWidth && wideRoom() && (node.type === N.table || node.type === N.photo_row || (node.type === N.image && !node.attrs.wrap))
            ? [{key: 'wide', text: '글 폭 넘게 보기', on: node.attrs.wide === true, run: () => toggleWide(at())}] : [];
          if (node.type === N.table) {
            const go = key => () => {
              const pos = at(), st = view.state, d = inNode(st, N.table);
              if (d < 0 || st.selection.$from.before(d) !== pos) view.dispatch(st.tr.setSelection(pm.TextSelection.near(st.doc.resolve(pos + 1), 1)));
              tableCmd(key);
            };
            // 들여쓰기·내어쓰기(이슈 3718): 표 한 덩어리를 문단과 같은 단계로 민다. 끝 단계에서는 그 쪽 항목이 눌리지 않는다.
            const level = node.attrs.indent || 0, shift = step => () => view.dispatch(view.state.tr.setNodeAttribute(at(), 'indent', Math.max(0, Math.min(LIMITS.indent, level + step))));
            return [['rowBefore', '위에 행'], ['rowAfter', '아래에 행'], ['colBefore', '왼쪽에 열'], ['colAfter', '오른쪽에 열'], ['rowDel', '행 삭제'], ['colDel', '열 삭제'], ['head', '머리줄']]
              .map(([key, text]) => ({key, text, run: go(key)}))
              .concat([{key: 'indent', text: '들여쓰기', run: shift(1), disabled: level >= LIMITS.indent}, {key: 'outdent', text: '내어쓰기', run: shift(-1), disabled: level <= 0}], wide);
          }
          if (node.type === N.calendar) return CALENDARS.get(view.nodeDOM(blockPos))?.menuItems() || [];
          // 기록 넣기 07: 넣은 기록 칸 — 원본 열기 / 한 줄 · 앞 몇 줄 · 전체 글(지금 모양에 ✓). 모양은 그 칸의 값(look)만 바뀐다(되돌리기 한 번).
          if (node.type === N.record_embed) {
            const ctx = noteLinks?.embeds; if (!ctx?.pick) return [];
            const now = node.attrs.look === 'line' || node.attrs.look === 'full' ? node.attrs.look : '';
            const look = v => () => view.dispatch(pm.closeHistory(view.state.tr.setNodeAttribute(at(), 'look', v || null)));
            return [...(ctx.openFromEdit ? [{key: 'embed-open', text: '원본 열기', run: () => ctx.openFromEdit(node.attrs.kind, node.attrs.id)}] : []),
              ...LOOK_ITEMS.map(([v, text]) => ({key: `embed-${v || 'mid'}`, text, on: now === v, run: look(v)}))];
          }
          if (node.type !== N.image && node.type !== N.photo_row) return [];
          const c = typeof target === 'number' ? photoAt(view.state, target) : null;
          // 대표 1장 + 작은 사진(요청 3713): 묶음 전체에 걸리는 켜고 끄기(가리키는 사진과 무관, 묶음 메뉴와 묶음 안 사진 메뉴 둘 다).
          const rowNode = node.type === N.photo_row ? node : c?.row?.node, rowPos = node.type === N.photo_row ? blockPos : c?.row?.pos;
          const lead = rowNode ? [{key: 'lead', text: '대표 1장 + 작은 사진', on: isLeadRow(rowNode), run: () => toggleLead(rowPos)}] : [];
          if (!c) return lead.concat(wide);
          const out = [], on = fn => () => { pickPhoto(c.pos); fn(); };
          // [자르기]: 묶음 칸(4:3)에 잘려 보이는 사진은 칸에 맞춰 확대·옮겨 자르는 창(원본 그대로, 자른 자리만 저장 — 이슈 3663),
          // 혼자 놓인 사진(노트만)은 잘라 새 사진 한 장으로 바꾸는 창(NOTE-사진자르기). 둘 다 같은 부품(note-image-crop.js).
          if (canFrame(c)) out.push({key: 'crop', text: '자르기', run: on(() => frameCrop(c.pos))});
          else if (photos?.crop && c.node.attrs.src) out.push({key: 'crop', text: '자르기', run: on(cropPhoto)});
          // 보이는 부분·전체 보이기(이슈 3703): 4:3 칸에 잘려 보이는 사진(줄·위아래 묶음·사진 옆 글)만. 전체 보이기를 켜면 잘리는 부분이 없어 옮기기는 막힌다.
          if (canLook(c)) {
            const whole = typeof c.node.attrs.whole === 'number';
            out.push({key: 'pos', text: '보이는 부분 옮기기', run: on(() => startPosMode(photoAt(view.state, c.pos))), disabled: whole});
            out.push({key: 'whole', text: '전체 보이기', on: whole, run: on(() => toggleWhole(photoAt(view.state, c.pos))), disabled: !whole && !shownImage(c.pos)});
          }
          if (!c.row) for (const [v, text] of [['left', '왼쪽 정렬'], ['center', '가운데 정렬'], ['right', '오른쪽 정렬']]) out.push({key: 'align-' + v, text, run: on(() => setAlign(v)), disabled: (c.node.attrs.align || 'center') === v});
          if (c.node.attrs.src) out.push({key: 'caption', text: c.node.attrs.alt ? '설명 수정' : '설명 추가', run: on(() => editCaption(c.pos))});
          // 공유 미리보기 사진(요청 3666): 노트(photos.cover)만. 한 장을 고르면 다른 사진의 표시는 지워지고, 다시 누르면 해제(기본 = 글 첫 사진).
          if (photos?.cover && c.node.attrs.src) out.push({key: 'cover', text: '공유 미리보기 사진으로', on: c.node.attrs.cover === true, run: () => toggleCover(c.pos)});
          if (!c.row) for (const [v, text] of [['left', '사진 왼쪽·글 오른쪽'], ['right', '사진 오른쪽·글 왼쪽'], [null, '사진 위·글 아래']]) out.push({key: 'wrap-' + v, text, run: on(() => setWrap(v)), disabled: (c.node.attrs.wrap || null) === v});
          if (c.node.attrs.width) out.push({key: 'size-reset', text: '원래 크기', run: on(() => view.dispatch(view.state.tr.setNodeAttribute(c.pos, 'width', null)))});
          if (c.row) out.push({key: 'apart', text: '따로 놓기', run: on(apartPhoto)});
          else out.push({key: 'join', text: '옆 사진과 나란히', run: on(joinPhoto), disabled: !canJoin(view.state, c)});
          // 대표 사진 바꾸기(요청 3713): 대표 묶음의 작은 사진을 맨 앞(큰 칸)으로. 이미 대표면 흐리다.
          if (c.row && isLeadRow(c.row.node)) out.push({key: 'lead-pick', text: '대표 사진으로', run: () => leadPick(c.pos), disabled: c.pos === c.row.pos + 1});
          return out.concat(lead, wide);
        }},
      photoMove: photos ? {move: movePhoto, full: rowFull} : null,
      changed: () => { syncBox(); syncBlocksButton(); }, onPhone: () => syncBlocksButton()});
    root.classList.add('ed-has-blocks');
  }
  // S69-97 노트 안 할 일: the notes opener's provider (its own Google connection only). Its first read starts after the first paint (below).
  if (tasks) {
    gtaskPart = mountGtasks({view, N, provider: tasks, say: text => showNote(text), makeCheckList: () => setListStyle('bullet', CHECK_MARKER)});
  }
  // S69-98 NOTE-에버노트 ⑧ 노트 연결: '[[' → 노트 고르기 목록 → 그 노트 링크. 노트(noteLinks를 주는 곳)에만 붙는다.
  // 편집기와 같은 차례에 붙는다(늦게 오는 모듈 없음): 보이는 순간부터 친 '[['가 목록을 연다.
  if (noteLinks) {
    noteLinkPart = mountNoteLink({pm, view, schema, bar, noteLinks, insertBlock: node => insertBlock(node), changed: () => syncBox()});
    if (noteLinks.embeds?.pick) embedKeys = embedKeysOf(view.state.doc);
  } else if (typed) noteLinkPart = typed({view, bar, changed: () => syncBox()});
  // NOTE-글폭(S61-21): 글 줄 폭 묶음은 바로(.line-w), 손잡이는 부품을 불러온 뒤 붙인다(공유 페이지 편집기는 부르지 않음).
  let lineGrip = null, lineGone = false;
  if (lineWidth) {
    box.classList.add('line-w', 'line-w-host');
    import('./line-width.js').then(({mountLineWidth}) => { if (!lineGone) lineGrip = mountLineWidth({host: box, target: box}); }).catch(() => { /* 손잡이 없이 기본 폭 */ });
  }
  // 글 폭 넘게 보기 ↔ 단추(이슈 3698): 사진·사진 묶음·표에 마우스를 올리면 그 블록 오른쪽 위에 작게 나온다(테두리 없는 아이콘). 블록 메뉴 항목과 같은 토글.
  // 마우스 전용(손가락·키보드는 블록 메뉴). 폰·폴드 접은 화면(600px 미만)은 글 폭을 안 쓰니 없다. 항상 DOM에 있고 보이기만 바뀐다(자리는 블록 위 떠 있음).
  if (lineWidth) {
    const wideBtn = document.createElement('button');
    wideBtn.type = 'button'; wideBtn.className = 'ed-wide-btn'; wideBtn.hidden = true; wideBtn.textContent = '↔';
    wideBtn.title = '글 폭 넘게 보기'; wideBtn.setAttribute('aria-label', '글 폭 넘게 보기'); wideBtn.setAttribute('aria-pressed', 'false');
    wideBtn.addEventListener('mousedown', e => e.preventDefault());
    box.append(wideBtn);
    let wideAt = null;   // 단추가 붙은 맨 위 블록의 DOM
    const wideTargetAt = el => {
      let top = el?.closest?.('.ed-photo, .ed-photo-row, .ed-stack-wrap, .ed-table-wrap');
      while (top && top.parentElement !== view.dom) top = top.parentElement?.closest?.('.ed-photo, .ed-photo-row, .ed-stack-wrap, .ed-table-wrap') || null;
      return top && !top.classList.contains('ed-wrap-left') && !top.classList.contains('ed-wrap-right') ? top : null;
    };
    const wideIndexOf = dom => { let found = -1; view.state.doc.forEach((n, off) => { if (found < 0 && view.nodeDOM(off) === dom) found = off; }); return found; };
    const hideWide = () => { wideBtn.hidden = true; wideAt = null; };
    const showWide = dom => {
      const pos = wideIndexOf(dom), node = pos < 0 ? null : view.state.doc.nodeAt(pos);
      if (!node || node.attrs.wrap || !wideRoom()) { hideWide(); return; }
      wideAt = dom; wideBtn.hidden = false;
      wideBtn.setAttribute('aria-pressed', node.attrs.wide === true ? 'true' : 'false');
      const r = dom.getBoundingClientRect(), b = box.getBoundingClientRect();
      wideBtn.style.left = `${Math.round(r.right - b.left - wideBtn.offsetWidth - 4)}px`; wideBtn.style.top = `${Math.round(r.top - b.top + 4)}px`;
    };
    view.dom.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      const dom = wideTargetAt(e.target);
      if (dom) { if (dom !== wideAt || wideBtn.hidden) showWide(dom); } else if (!wideBtn.contains(e.target)) hideWide();
    });
    box.addEventListener('pointerleave', hideWide);
    wideBtn.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      const pos = wideAt ? wideIndexOf(wideAt) : -1;
      if (pos < 0) return;
      toggleWide(pos);
      if (wideAt?.isConnected) showWide(wideAt); else hideWide();
    });
  }

  // ── commands ──
  function textblocksInSelection(st) {
    const out = [], sel = st.selection;
    const take = (from, to) => st.doc.nodesBetween(from, to, (node, pos, parent, index) => {
      if (node.isTextblock) { out.push({node, pos, parent, index}); return false; }
      return true;
    });
    if (sel instanceof pm.CellSelection) sel.forEachCell((cell, pos) => take(pos + 1, pos + cell.nodeSize - 1));
    else take(sel.from, sel.to);
    if (!out.length) { const $f = sel.$from; if ($f.parent.isTextblock) out.push({node: $f.parent, pos: $f.before(), parent: $f.node($f.depth - 1), index: $f.index($f.depth - 1)}); }
    return out;
  }
  function setTextStyle(value) {
    const st = view.state, tr = st.tr;
    const heading = /^h[123]$/.test(value), type = heading ? N.heading : N.paragraph;
    for (const {node, pos, parent, index} of textblocksInSelection(st)) {
      if (node.type === N.code_block) continue;
      if (!parent.canReplaceWith(index, index + 1, type)) continue;
      const keep = {align: node.attrs.align ?? null, indent: node.attrs.indent || 0};
      tr.setNodeMarkup(tr.mapping.map(pos), type, heading ? {level: +value[1], ...keep} : {style: value, ...keep});
    }
    if (tr.docChanged) view.dispatch(tr.scrollIntoView());
  }
  // 사진 설명 한 줄 입력(S86-11): Enter·바깥을 누르면 저장, Esc는 그대로. 비워서 저장하면 설명이 없어진다.
  function editCaption(pos) {
    const n = typeof pos === 'number' ? view.state.doc.nodeAt(pos) : null, dom = n && view.nodeDOM(pos);
    if (!n || n.type !== N.image || !dom || dom.querySelector?.(':scope > .ed-photo-cap-input')) return;
    const input = document.createElement('input');
    input.type = 'text'; input.className = 'ed-photo-cap-input'; input.maxLength = LIMITS.alt; input.value = n.attrs.alt || ''; input.setAttribute('aria-label', '사진 설명');
    dom.querySelectorAll(':scope > .ed-photo-cap, :scope > .ed-photo-cap-add').forEach(x => { x.hidden = true; });
    dom.append(input); input.focus();
    let done = false;
    const close = save => {
      if (done) return; done = true;
      const value = input.value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, LIMITS.alt);
      input.remove(); dom.querySelectorAll(':scope > .ed-photo-cap, :scope > .ed-photo-cap-add').forEach(x => { x.hidden = false; });
      if (save && value !== (n.attrs.alt || '') && !view.isDestroyed) { const cur = view.state.doc.nodeAt(pos); if (cur && cur.type === N.image) view.dispatch(view.state.tr.setNodeAttribute(pos, 'alt', value)); }
      if (!view.isDestroyed) view.focus();
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); close(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); } e.stopPropagation(); });
    input.addEventListener('blur', () => close(true));
  }
  // 사진 옆에 글(S86-11): wrap은 사진 한 장의 배치. 정하면 크기·정렬은 칸이 정한다(저장 폭·정렬을 비운다).
  function setWrap(wrap) {
    const c = chosenPhoto(); if (!c || c.row) return;
    const tr = view.state.tr.setNodeAttribute(c.pos, 'wrap', wrap);
    if (wrap) { tr.setNodeAttribute(c.pos, 'width', null); tr.setNodeAttribute(c.pos, 'align', null); }
    view.dispatch(tr);
  }
  function setAlign(align) {
    const st = view.state, tr = st.tr, v = ALIGN_NAMES.includes(align) ? align : null;
    for (const {node, pos} of textblocksInSelection(st)) if (node.type === N.paragraph || node.type === N.heading) tr.setNodeAttribute(pos, 'align', v);
    if (st.selection instanceof pm.NodeSelection && st.selection.node.type === N.image) tr.setNodeAttribute(st.selection.from, 'align', align === 'left' || align === 'center' || align === 'right' ? align : null);
    if (tr.docChanged) view.dispatch(tr);
  }
  // A mark with a name (글자색·형광펜): replaces the same mark on the selection; '' removes it. With no selection the next
  // letters typed get it.
  function setNamedMark(type, name) {
    const st = view.state, {from, to, empty} = st.selection;
    if (empty) {
      const marks = type.removeFromSet(st.storedMarks || st.selection.$from.marks());
      view.dispatch(st.tr.setStoredMarks(name ? type.create({color: name}).addToSet(marks) : marks));
      return;
    }
    const tr = st.tr;
    const ranges = st.selection instanceof pm.CellSelection ? st.selection.ranges.map(r => [r.$from.pos, r.$to.pos]) : [[from, to]];
    for (const [a, b] of ranges) { tr.removeMark(a, b, type); if (name) tr.addMark(a, b, type.create({color: name})); }
    view.dispatch(tr);
  }
  // 서식 지우기: letters keep their words and links; bold·italic·underline·strike·color·highlight, alignment and indent go.
  function clearFormat(st, dispatch) {
    const tr = st.tr, sel = st.selection;
    const ranges = sel instanceof pm.CellSelection ? sel.ranges.map(r => [r.$from.pos, r.$to.pos]) : [[sel.from, sel.to]];
    for (const [a, b] of ranges) for (const type of [M.strong, M.em, M.underline, M.strike, M.color, M.highlight]) tr.removeMark(a, b, type);
    for (const {node, pos} of textblocksInSelection(st)) if (node.type === N.paragraph || node.type === N.heading) {
      if (node.attrs.align) tr.setNodeAttribute(pos, 'align', null);
      if (node.attrs.indent) tr.setNodeAttribute(pos, 'indent', 0);
    }
    if (sel.empty) tr.setStoredMarks([]);
    dispatch?.(tr);
    return true;
  }
  const inNode = (st, type) => { const $f = st.selection.$from; for (let d = $f.depth; d > 0; d--) if ($f.node(d).type === type) return d; return -1; };
  // 목록 ▾ / 번호 ▾: puts the cursor's lines into a list of this kind with this marker shape. In a list of the same kind only
  // the shape changes; in a list of the other kind the list changes in place (nesting stays). Items nested later (Tab) get no
  // saved shape, so they follow the automatic order by depth (1. → 1) → (1) → ①, • → ◦ → ▪).
  function setListStyle(kind, marker) {
    const st = view.state, type = kind === 'ordered' ? N.ordered_list : N.bullet_list, depth = inNode(st, N.list_item);
    if (depth > 0) {
      const $f = st.selection.$from, list = $f.node(depth - 1), at = $f.before(depth - 1);
      if (list.type === type) {
        if (list.attrs.marker !== marker) view.dispatch(st.tr.setNodeMarkup(at, null, {...list.attrs, marker}));
        return;
      }
      view.dispatch(st.tr.setNodeMarkup(at, type, {marker}));
      return;
    }
    pm.wrapInList(type, {marker})(st, view.dispatch);
  }
  const liftList = () => pm.liftListItem(N.list_item)(view.state, view.dispatch);
  // The list around the cursor: its kind, shape shown (saved, or automatic for its depth) and depth among lists of its kind.
  function listAround(st) {
    const li = inNode(st, N.list_item);
    if (li < 1) return null;
    const $f = st.selection.$from, list = $f.node(li - 1), kind = list.type === N.ordered_list ? 'ordered' : 'bullet';
    let depth = 0;
    for (let d = li - 2; d > 0; d--) if ($f.node(d).type === list.type) depth++;
    return {kind, depth, marker: list.attrs.marker || autoMarker(kind, depth)};
  }
  function toggleQuote() {
    const st = view.state;
    if (inNode(st, N.blockquote) > 0) return pm.lift(st, view.dispatch);
    return pm.wrapIn(N.blockquote)(st, view.dispatch);
  }
  // NOTE-인용해서쓰기 (2026-11-28 사용자 "드래그 해 가지고 인용해 가지고 이 문장에 대한 코멘트를 그 아래에"): letters can be quoted when
  // some are chosen (not a group of table cells, not only spaces).
  function canQuote(st) {
    const sel = st.selection;
    return sel instanceof pm.TextSelection && !sel.empty && /\S/.test(st.doc.textBetween(sel.from, sel.to, '\n', ''));
  }
  // [인용]: the text stays as it is; right under the top-level block that holds the chosen letters (a table or code block: under it)
  // go a quote (the chosen letters, one line each, letters only) and an empty line, and the cursor moves to that line. One undo step.
  // QUOTEJUMP(요청 4474): 고른 글에 원래 글 표시(quote_src)를 입히고 인용 칸이 그 id를 기억한다(src). 고른 글이 이미 한 표시로 통째 덮여 있으면
  // 그 id를 다시 쓴다(같은 글을 두 번 인용해도 앞 인용의 연결이 끊기지 않는다). 기록 블록(조직 기록 날짜 줄·상세·결과)과 표시를 못 받는 칸(코드)은 건너뛴다.
  function quoteSource(st, from, to) {
    const spans = [], ids = new Set();
    let whole = true;
    st.doc.nodesBetween(from, to, (node, pos, parent) => {
      if (RECORD_NODES.includes(node.type.name)) return false;
      if (!node.isText || !parent?.type.allowsMarkType(M.quote_src)) return true;
      const a = Math.max(from, pos), b = Math.min(to, pos + node.nodeSize);
      if (b <= a) return true;
      spans.push([a, b]);
      const had = M.quote_src.isInSet(node.marks);
      if (had) ids.add(had.attrs.id); else whole = false;
      return true;
    });
    if (!spans.length) return null;
    return {spans, id: whole && ids.size === 1 ? [...ids][0] : newQuoteId()};
  }
  function quoteSelection() {
    const st = view.state, sel = st.selection;
    if (!canQuote(st)) return false;
    const lines = st.doc.textBetween(sel.from, sel.to, '\n', '').split('\n').map(l => l.replace(/\s+$/, '')).filter(l => /\S/.test(l));
    const para = text => N.paragraph.create({style: DEFAULT_BODY}, text ? schema.text(text) : null);
    const source = quoteSource(st, sel.from, sel.to);
    const quote = N.blockquote.create(source ? {src: source.id} : null, lines.map(para));
    // A drag over a whole line ends at the start of the next one: that next line holds no chosen letter.
    const $from = sel.$from, $to = sel.$to;
    let last = $to.index(0);
    if (last > $from.index(0) && $to.parentOffset === 0) last--;
    let at = 0;
    for (let i = 0; i <= last; i++) at += st.doc.child(i).nodeSize;
    const tr = st.tr;
    if (pm.closeHistory) pm.closeHistory(tr);
    // 표시 입히기는 글자 수를 바꾸지 않으므로 아래 at·커서 자리는 그대로다.
    if (source) for (const [a, b] of source.spans) tr.addMark(a, b, M.quote_src.create({id: source.id}));
    tr.insert(at, [quote, para('')]);
    tr.setSelection(pm.TextSelection.create(tr.doc, at + quote.nodeSize + 1)).scrollIntoView();
    view.dispatch(tr);
    closeNext = true;
    return true;
  }
  // Puts a block at the cursor. A table gets the cursor in its first cell; after a rule the cursor goes to the paragraph
  // that follows (one is added when none does), so typing goes on below it.
  function insertBlock(node) {
    const st = view.state, $from = st.selection.$from;
    const emptyLine = $from.parent.type === N.paragraph && $from.parent.content.size === 0 && $from.depth > 0;
    const tr = st.tr;
    let at;
    // A photo chosen inside a photo row: the new block goes after the row (a row holds photos only).
    if ($from.parent.type === N.photo_row) { at = $from.after(); tr.insert(at, node); }
    else if (emptyLine) { at = $from.before(); tr.replaceWith(at, $from.after(), node); }
    else {
      if ($from.parent.isTextblock && $from.parentOffset > 0 && $from.parentOffset < $from.parent.content.size) tr.split($from.pos);
      const $p = tr.doc.resolve(tr.mapping.map($from.pos));
      at = $p.parent.isTextblock && $p.depth > 0 ? ($p.parentOffset === 0 ? $p.before() : $p.after()) : $p.pos;
      tr.insert(at, node);
    }
    const end = at + node.nodeSize;
    if (node.type === N.table) tr.setSelection(pm.TextSelection.near(tr.doc.resolve(at + 1)));
    else {
      const after = tr.doc.resolve(end).nodeAfter;
      if (!after || !after.isTextblock) tr.insert(end, N.paragraph.create({style: DEFAULT_BODY}));
      tr.setSelection(pm.TextSelection.near(tr.doc.resolve(end + 1)));
    }
    view.dispatch(tr.scrollIntoView());
  }
  // 좌우 칸 넣기: 맨 위에만 놓이므로 커서가 있는 맨 위 블록 뒤(빈 줄이면 그 자리)에 넣고, 커서를 왼쪽 칸 첫 줄로.
  function insertColumns() {
    const st = view.state, $from = st.selection.$from, para = () => N.paragraph.create({style: DEFAULT_BODY});
    const node = N.columns.create(null, [N.column.create(null, para()), N.column.create(null, para())]);
    const tr = st.tr;
    let at;
    if ($from.depth === 0) at = st.selection.from;
    else {
      const top = $from.node(1), emptyTop = top.type === N.paragraph && !top.content.size;
      at = $from.before(1);
      if (emptyTop) tr.replaceWith(at, $from.after(1), node);
      else { at = $from.after(1); tr.insert(at, node); }
    }
    if ($from.depth === 0) tr.insert(at, node);
    const end = at + node.nodeSize;
    if (!tr.doc.resolve(end).nodeAfter) tr.insert(end, para());
    tr.setSelection(pm.TextSelection.create(tr.doc, at + 3));
    view.dispatch(tr.scrollIntoView());
    view.focus();
  }
  // 달력 블록 넣기: 맨 위에만 놓이므로 좌우 칸처럼 커서가 있는 맨 위 블록 뒤(빈 줄이면 그 자리)에 넣고, 커서는 그 아래 줄로.
  function insertCalendar() {
    const st = view.state, $from = st.selection.$from, node = N.calendar.create(), tr = st.tr;
    let at = $from.depth === 0 ? st.selection.to : $from.after(1);
    if ($from.depth > 0 && $from.node(1).type === N.paragraph && !$from.node(1).content.size) { at = $from.before(1); tr.replaceWith(at, $from.after(1), node); }
    else tr.insert(at, node);
    const end = at + node.nodeSize;
    if (!tr.doc.resolve(end).nodeAfter?.isTextblock) tr.insert(end, N.paragraph.create({style: DEFAULT_BODY}));
    tr.setSelection(pm.TextSelection.create(tr.doc, end + 1));
    view.dispatch(tr.scrollIntoView());
    view.focus();
  }
  function insertText(text) {
    const st = view.state;
    // Paired brackets go in around the cursor (the cursor between them).
    if (text.length === 2 && /^[「『〈《【“]/.test(text)) {
      const tr = st.tr.insertText(text);
      tr.setSelection(pm.TextSelection.create(tr.doc, tr.selection.from - 1));
      view.dispatch(tr.scrollIntoView());
      return;
    }
    const after = st.selection.$to.parent.textBetween(st.selection.$to.parentOffset, Math.min(st.selection.$to.parent.content.size, st.selection.$to.parentOffset + 1));
    const spaced = /^[~%℃㎡㎞]$/.test(text) || after === ' ' ? text : text + ' ';
    view.dispatch(st.tr.insertText(spaced).scrollIntoView());
  }
  // The lines before the cursor for [①]: the current line's text, then earlier lines nearest first (null for a heading).
  function circledText() {
    const st = view.state, $f = st.selection.$from;
    if (!$f.parent.isTextblock) return circled(1);
    const here = $f.parent.textBetween(0, $f.parentOffset, '', '\n').split('\n');
    const earlier = here.slice(0, -1).reverse();
    const blocks = [];
    st.doc.nodesBetween(0, $f.before(), (node, pos) => { if (node.isTextblock && pos < $f.before()) { blocks.push(node); return false; } return true; });
    for (let i = blocks.length - 1; i >= 0; i--) {
      if (blocks[i].type === N.heading) { earlier.push(null); break; }
      earlier.push(...blocks[i].textBetween(0, blocks[i].content.size, '', '\n').split('\n').reverse());
    }
    return nextCircled(here[here.length - 1], earlier);
  }
  function selectWholeTable() {
    const st = view.state, depth = inNode(st, N.table);
    if (depth < 0) return;
    const $f = st.selection.$from, table = $f.node(depth), start = $f.start(depth), map = pm.TableMap.get(table);
    view.dispatch(st.tr.setSelection(pm.CellSelection.create(st.doc, start + map.map[0], start + map.map[map.map.length - 1])));
    say('표를 선택했어요. Delete나 Backspace로 삭제해요.');
  }
  function tableCmd(key) {
    const st = view.state;
    if (key === 'head') { toggleHeadRow(); return; }
    if (key === 'select') { selectWholeTable(); return; }
    if (key === 'fit') {
      const depth = inNode(st, N.table);
      if (depth < 0) return;
      const t = {node: st.selection.$from.node(depth), pos: st.selection.$from.before(depth), start: st.selection.$from.start(depth)};
      view.dispatch(setWidths(st.tr, t, widthsOf(t).map(() => 0)));
      return;
    }
    const cmds = {rowBefore: pm.addRowBefore, rowAfter: pm.addRowAfter, colBefore: pm.addColumnBefore, colAfter: pm.addColumnAfter,
      rowDel: pm.deleteRow, colDel: pm.deleteColumn, merge: pm.mergeCells, split: pm.splitCell, tableDel: pm.deleteTable};
    if (cmds[key] && !cmds[key](st, view.dispatch) && (key === 'merge' || key === 'split'))
      say(key === 'merge' ? '합칠 칸을 끌어서 둘 이상 선택해 주세요.' : '나눌 수 있는 합친 칸이 아니에요.');
  }
  // ED-폰표칸버튼: [넓게] [좁게] change the cursor's column by STEP px, [고르게] makes all columns the same; saved as the cells'
  // colwidth (one undo step), like the corner handle. A full table gives the room from its widest other column.
  const COL_STEP = 20;
  function columnWidthCmd(kind) {
    const st = view.state, depth = inNode(st, N.table);
    if (depth < 0) return;
    const sel = st.selection, $f = sel instanceof pm.CellSelection ? sel.$anchorCell : sel.$from;
    let t = {node: $f.node(depth), pos: $f.before(depth), start: $f.start(depth)};
    let cellDepth = -1;
    for (let d = $f.depth; d > depth; d--) if ($f.node(d).type === N.table_cell || $f.node(d).type === N.table_header) { cellDepth = d; break; }
    if (cellDepth < 0) return;
    const col = pm.TableMap.get(t.node).colCount($f.before(cellDepth) - t.start);
    freezeColumns(t);
    const now = tableAt(view.state, t.pos);
    if (!now) return;
    t = now;
    const start = widthsOf(t);
    const next = kind === 'even' ? evenWidths(start, MIN_COL)
      : stepWidths(start, col, kind === 'wider' ? COL_STEP : -COL_STEP, {min: MIN_COL, room: textWidth()});
    if (next.join() === start.join()) { say(kind === 'wider' ? '더 넓힐 수 없어요.' : kind === 'narrower' ? '더 좁힐 수 없어요.' : '이미 같은 너비예요.'); return; }
    view.dispatch(setWidths(view.state.tr, t, next));
    say(kind === 'even' ? '열 너비를 고르게 했어요.' : '열 너비를 바꿨어요.');
  }
  // [머리줄]: the table's first row is the head row, or not (wherever the cursor is in the table).
  function toggleHeadRow() {
    const st = view.state, depth = inNode(st, N.table);
    if (depth < 0) return;
    const tablePos = st.selection.$from.before(depth), table = st.selection.$from.node(depth), first = table.firstChild;
    const on = !first || first.childCount === 0 || [...Array(first.childCount).keys()].some(i => first.child(i).type !== N.table_header);
    const tr = st.tr;
    let pos = tablePos + 2;
    first.forEach(cell => { tr.setNodeMarkup(pos, on ? N.table_header : N.table_cell, cell.attrs); pos += cell.nodeSize; });
    view.dispatch(tr);
  }
  function newTable(rows = 2, cols = 2) {
    const cell = type => type.create(null, N.paragraph.create());
    const row = type => N.table_row.create(null, Array.from({length: cols}, () => cell(type)));
    return N.table.create(null, Array.from({length: rows}, (_, i) => row(i === 0 ? N.table_header : N.table_cell)));
  }
  // [링크]: the selection becomes a link (the address is added as letters when nothing is selected). "example.org" gets
  // https:// in front; only http(s)·mailto are kept.
  function applyLink() {
    const raw = linkInput.value.trim();
    const href = safeHref(raw) || (/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(raw) ? safeHref('https://' + raw) : null);
    if (!href) { say('링크 주소를 확인해 주세요(https://로 시작).'); linkInput.focus(); return false; }
    const st = view.state, {from, to, empty} = st.selection, mark = M.link.create({href});
    const tr = empty ? st.tr.insert(from, schema.text(raw, [mark])) : st.tr.removeMark(from, to, M.link).addMark(from, to, mark);
    view.dispatch(tr.scrollIntoView());
    return true;
  }
  // The link at the cursor (either side of it) or the first one in the selection.
  function linkAt(st) {
    const {from, to, empty, $from} = st.selection;
    if (empty) {
      for (const n of [$from.nodeAfter, $from.nodeBefore]) { const m = n && M.link.isInSet(n.marks); if (m) return m; }
      return null;
    }
    let found = null;
    st.doc.nodesBetween(from, to, n => { if (!found && n.isText) found = M.link.isInSet(n.marks) || null; });
    return found;
  }
  function removeLink() {
    const st = view.state;
    let {from, to} = st.selection;
    if (st.selection.empty) {
      const $p = st.selection.$from, idx = $p.index(), node = $p.parent.maybeChild(idx) || $p.parent.maybeChild(idx - 1);
      if (!node || !M.link.isInSet(node.marks)) return;
      // The whole linked run around the cursor.
      let start = $p.start(), s = null, e = null;
      $p.parent.forEach((child, offset) => { if (M.link.isInSet(child.marks) && start + offset <= $p.pos && start + offset + child.nodeSize >= $p.pos) { s = start + offset; e = s + child.nodeSize; } });
      if (s === null) return;
      from = s; to = e;
    }
    view.dispatch(st.tr.removeMark(from, to, M.link));
  }
  async function plainPaste() {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch { showNote('복사한 글을 읽지 못했어요. Ctrl+Shift+V(폰은 길게 눌러 "서식 없이 붙여넣기")로 넣어 주세요.'); return; }
    if (!text) return;
    view.focus();
    view.pasteText(text);
  }
  // A markdown paste: the letters go in through the plain-letter path (one paragraph per line), then dispatchTransaction converts.
  function pasteLetters(v, text, event) {
    pastingLetters = true;
    try { v.pasteText(text, event); } finally { pastingLetters = false; }
  }
  // The pasted part, converted right after the paste lands (auto) or by [서식으로 바꾸기] when converting at once could not load.
  async function convertPasted() {
    const range = pasteKey.getState(view.state);
    if (!range) return;
    let md;
    try { md = await loadMarkdownIt(); } catch {
      // Not loaded (offline): the letters stay and the small offer shows, to try again.
      const now = pasteKey.getState(view.state);
      if (now?.auto) view.dispatch(view.state.tr.setMeta(pasteKey, {...now, auto: false}).setMeta('addToHistory', false));
      else say('서식으로 바꾸지 못했어요. 다시 눌러 주세요.');
      return;
    }
    const now = pasteKey.getState(view.state);
    if (!now) return;
    // NOTE-표붙여넣기: tables written as letters become tables (ed-table-paste.mjs); in a table cell they become lines of letters.
    const letters = view.state.doc.textBetween(now.from, now.to, '\n', '\n');
    const signs = looksLikeMarkdown(letters);
    const converted = pastedToDoc(md, letters, {looks: looksLikeMarkdown, inTable: inCell(view.state.doc.resolve(now.from), N)});
    if (!converted.value) { view.dispatch(view.state.tr.setMeta(pasteKey, null).setMeta('addToHistory', false)); return; }
    // A table too big to keep whole and nothing else to convert: the letters stay as pasted.
    if (converted.big && !converted.tables && !signs) {
      view.dispatch(view.state.tr.setMeta(pasteKey, null).setMeta('addToHistory', false));
      showNote('표가 너무 커서 글자 그대로 붙였어요.');
      return;
    }
    const nodes = pm.Node.fromJSON(schema, converted.value.doc).content;
    // Its own undo step: [↶] puts the pasted letters back (not the paste and the change together).
    const tr = pm.closeHistory(view.state.tr.replaceWith(now.from, now.to, nodes).setMeta(pasteKey, null));
    view.dispatch(tr.scrollIntoView());
    if (!now.auto) view.focus();
    say('서식으로 바꿨어요. 되돌리기(↶)로 글자로 돌아가요.');
    // After a paste converted by itself, [↶] back to the letters is the choice: no whole-text offer for them afterwards.
    if (now.auto) {
      wholeDismissed = true;
      showNote(converted.big ? '너무 큰 표는 글자 그대로 두었어요. 나머지는 서식으로 바꿨어요.' : signs ? '마크다운을 서식으로 바꿨어요. 기호 그대로는 되돌리기(↶)' : '표로 바꿨어요. 글자 그대로는 되돌리기(↶)');
    }
  }
  // ED-폰마크다운붙여넣기 ②: the whole text, when it is only plain lines that look like markdown (pasted as letters before).
  let wholeDismissed = false, wholeSeen = null, wholeText = null;
  function wholeLetters(st) {
    if (wholeDismissed) return null;
    if (wholeSeen !== st.doc) {
      wholeSeen = st.doc;
      let plain = true;
      st.doc.forEach(n => { if (n.type !== N.paragraph) plain = false; });
      wholeText = plain ? markdownLettersOf(st.doc.toJSON(), looksLikeMarkdown) : null;
    }
    return wholeText;
  }
  async function convertWhole() {
    let md;
    try { md = await loadMarkdownIt(); } catch { say('서식으로 바꾸지 못했어요. 다시 눌러 주세요.'); return; }
    const text = wholeLetters(view.state);
    if (!text) return;
    const nodes = pm.Node.fromJSON(schema, markdownToDoc(md, text).doc).content;
    // One undo step: [↶] puts the whole text back as letters.
    view.dispatch(pm.closeHistory(view.state.tr.replaceWith(0, view.state.doc.content.size, nodes)).scrollIntoView());
    wholeDismissed = true; paint();
    view.focus();
    say('서식으로 바꿨어요. 되돌리기(↶)로 글자로 돌아가요.');
  }
  const say = text => { status.textContent = text; };
  let noteTimer = 0;
  function showNote(text) {
    note.textContent = text; note.hidden = false;
    clearTimeout(noteTimer); noteTimer = setTimeout(() => { note.hidden = true; }, 5000);
  }
  const notePhotoLater = () => showNote(photos && !files ? '사진 파일만 넣을 수 있어요.' : !photos && files ? '이 글에는 사진을 넣을 수 없어요. [파일]로 넣어 주세요.'
    : '이 글에는 사진·파일을 넣을 수 없어요. 공유 페이지·노트 글쓰기에서 넣을 수 있어요.');
  // A photo in the text: our own id only. A saved place (no src) or a photo without an address shows as a place.
  // NOTE-노션편집 ①(나) 접기: [▸] before the first line opens or folds the rest (saved on the block; ↶ undoes it).
  // 좌우 칸 세로 구분선(NOTE-칸세로선, 요청 3681): 두 칸 사이 선을 마우스·손가락으로 좌우로 끌면 왼쪽 몫이 바뀐다(놓을 때 한 번 저장 = ↶ 한 번,
  // Esc·취소 = 그대로). 키보드: 선에 초점 → ←/→ 5%씩, Home/End 끝까지. 선 모양은 CSS(.ed-col + .ed-col 왼쪽 줄)라 읽기·공유와 같다.
  function colsView(node, v, getPos) {
    const dom = document.createElement('div'), inner = document.createElement('div'), bar = document.createElement('div');
    dom.className = 'ed-cols'; inner.className = 'ed-cols-in';
    bar.className = 'ed-cols-bar'; bar.contentEditable = 'false'; bar.tabIndex = 0;
    bar.setAttribute('role', 'separator'); bar.setAttribute('aria-orientation', 'vertical'); bar.setAttribute('aria-label', '칸 나누는 선');
    bar.setAttribute('aria-valuemin', String(COLS_SPLIT_MIN)); bar.setAttribute('aria-valuemax', String(COLS_SPLIT_MAX));
    dom.append(inner, bar);
    const show = split => { const val = split || COLS_SPLIT_DEFAULT; dom.style.setProperty('--ed-split', `${val}%`); bar.setAttribute('aria-valuenow', String(val)); };
    show(node.attrs.split);
    const save = val => {
      const pos = getPos(); if (typeof pos !== 'number') return;
      const cur = v.state.doc.nodeAt(pos); if (!cur || cur.type !== N.columns) return;
      const next = colsSplitOf(val);
      if ((cur.attrs.split || COLS_SPLIT_DEFAULT) === (next || COLS_SPLIT_DEFAULT)) { show(cur.attrs.split); return; }
      const tr = v.state.tr.setNodeMarkup(pos, null, {...cur.attrs, split: next});
      pm.closeHistory?.(tr); // 선 옮기기는 그것만 ↶ 한 번(바로 앞 글쓰기와 묶이지 않게)
      v.dispatch(tr);
    };
    bar.addEventListener('mousedown', e => e.preventDefault());
    bar.addEventListener('pointerdown', down => {
      if (down.button > 0) return;
      down.preventDefault(); down.stopPropagation();
      const id = down.pointerId, start = node.attrs.split || COLS_SPLIT_DEFAULT;
      let now = start, done = false;
      try { bar.setPointerCapture(id); } catch { /* 누르기만 */ }
      dom.classList.add('is-moving');
      const at = x => { const r = inner.getBoundingClientRect(); return r.width ? Math.round(Math.min(COLS_SPLIT_MAX, Math.max(COLS_SPLIT_MIN, (x - r.left) / r.width * 100))) : start; };
      const move = e => { if (e.pointerId !== id) return; e.preventDefault(); now = at(e.clientX); show(now); };
      const stop = (e, keep) => {
        if (done || (e && e.pointerId !== undefined && e.pointerId !== id)) return; done = true;
        bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', cancel); document.removeEventListener('keydown', esc, true);
        try { bar.releasePointerCapture(id); } catch {}
        dom.classList.remove('is-moving');
        if (keep) save(now); else show(node.attrs.split);
      };
      const up = e => stop(e, true), cancel = e => stop(e, false);
      const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(null, false); } };
      bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', cancel); document.addEventListener('keydown', esc, true);
    });
    bar.addEventListener('keydown', e => {
      const cur = node.attrs.split || COLS_SPLIT_DEFAULT;
      const next = e.key === 'ArrowLeft' ? cur - 5 : e.key === 'ArrowRight' ? cur + 5 : e.key === 'Home' ? COLS_SPLIT_MIN : e.key === 'End' ? COLS_SPLIT_MAX : null;
      if (next == null) return;
      e.preventDefault(); e.stopPropagation();
      save(Math.min(COLS_SPLIT_MAX, Math.max(COLS_SPLIT_MIN, next)));
    });
    return {dom, contentDOM: inner,
      update(n) { if (n.type !== node.type) return false; node = n; if (!dom.classList.contains('is-moving')) show(n.attrs.split); return true; },
      stopEvent: e => bar.contains(e.target), ignoreMutation: m => bar.contains(m.target) || (m.type === 'attributes' && m.target === dom)};
  }
  // NTR2: 기록 블록 하나 = 읽기 화면과 같은 모양(ed-render)의 읽기 전용 덩이. 안쪽 글은 편집기가 다루지 않는다(contentDOM 없음).
  function recordView(node) {
    const drawn = renderDoc({v: 'ed1', doc: {type: 'doc', content: [node.toJSON()]}}, null, {links: false}).firstElementChild || document.createElement('div');
    drawn.contentEditable = 'false';
    drawn.classList.add('ed-rec-locked');
    drawn.title = '기록 화면에서 고칩니다';
    return {dom: drawn, ignoreMutation: () => true, update: n => n.type === node.type && n.eq(node)};
  }
  // NTR3 날짜 줄: [날짜 칩(달력 칸) ✕] + 고치는 한 줄. 칩은 편집기 글 밖(contenteditable=false)이라 글 고치기와 섞이지 않는다.
  // 날짜를 바꾸면 그 줄의 날짜 칸(attrs.date)만 바뀌고, ✕는 칩을 지워 보통 글로 바꾼다(저장 때 그 기록은 휴지통 — 보고에서 빠짐).
  // NRI2 A-2 붙여넣기: 조직 노트 편집기는 날짜 줄(모양만)을 등록 줄(새 임시 id)로, 다른 편집기는 등록 줄을 모양만 같은 줄로(기록 id를 옮기지 않음).
  // 등록 줄은 parseDOM이 없어 붙여넣기로는 늘 date_line으로 읽히므로, 여기서 조직 노트만 바꾸면 된다(다른 곳은 이미 date_line).
  function dateLinesFor(slice) {
    if (!records?.org) return slice;
    let changed = false;
    const map = frag => { const out = []; frag.forEach(n => {
      if (n.type === N.date_line) { changed = true; out.push(N.record_line.create({rid: newRecordId(), date: n.attrs.date}, n.content)); }
      else out.push(n.isLeaf || !n.content.size ? n : n.copy(map(n.content)));
    }); return pm.Fragment.fromArray(out); };
    const content = map(slice.content);
    return changed ? new pm.Slice(content, slice.openStart, slice.openEnd) : slice;
  }
  // NRI2 날짜 줄 넣기·옮기기(docs/design/note-record-input.md 2-1). 맨 위 단 블록을 짧은 표로 바꿔 record-line-model.mjs가 자리를 정한다.
  const topItems = d => { const out = []; d.forEach((n, off) => out.push({node: n, pos: off,
    kind: n.type === N.record_line ? 'line' : n.type === N.record_detail ? 'detail' : 'other', date: n.attrs?.date || '',
    empty: n.type === N.paragraph && n.content.size === 0})); return out; };
  // 옮긴 줄을 잠깐 옅게 칠해 어디 갔는지 보인다(그림 덮어쓰기가 아니라 한 번 도는 칠함 — 끝나면 표시를 뗀다).
  const flashLine = pos => {
    const dom = view.nodeDOM(pos); if (!dom || !dom.classList) return;
    dom.classList.remove('is-moved'); void dom.offsetWidth; dom.classList.add('is-moved');
    dom.addEventListener('animationend', () => dom.classList.remove('is-moved'), {once: true});
  };
  // 날짜 칩 값 바꾸기 + 그 줄 묶음(줄·상세·그 아래 사람 글)을 날짜 순서 자리로 — 한 번의 되돌리기.
  function setLineDate(pos, date) {
    const st = view.state, node = st.doc.nodeAt(pos); if (!node || node.type !== N.record_line) return;
    const tr = st.tr.setNodeMarkup(pos, null, {...node.attrs, date});
    const items = topItems(tr.doc), from = items.findIndex(it => it.pos === pos);
    const place = from >= 0 ? datePlace(items, from, date) : null;
    let at = pos;
    if (place) {
      const posOf = i => (i < items.length ? items[i].pos : tr.doc.content.size);
      const a = posOf(place.from), b = posOf(place.end), slice = tr.doc.slice(a, b), target = posOf(place.to);
      tr.delete(a, b);
      at = tr.mapping.map(target, -1);
      tr.insert(at, slice.content);
      tr.setSelection(pm.TextSelection.create(tr.doc, at + 1 + tr.doc.nodeAt(at).content.size));
    }
    // 날짜 바꾸기(와 옮기기)는 따로 한 번의 되돌리기 — 앞에 쓴 글까지 함께 되돌리지 않는다.
    view.dispatch(pm.closeHistory(tr).scrollIntoView());
    // 옮긴 줄은 새로 그려져 달력 칸 초점이 사라지므로, 커서를 옮긴 줄 끝에 두고 편집기로 초점을 돌린다(이어 쓰기).
    if (place) { view.focus(); flashLine(at); say('날짜 순서 자리로 옮겼어요.'); }
  }
  // 맨 위 [+ 기록]: 첫 날짜 줄 바로 위(없으면 본문 끝)에 오늘 날짜 칩 + 빈 한 줄, 커서는 그 줄. 아직 비어 있는 새 줄이 맨 위에 있으면 그 줄로만 간다.
  function addRecordLine() {
    if (!records?.org) return false;
    const st = view.state, items = topItems(st.doc), idx = addLineIndex(items);
    const first = items[idx];
    let at;
    if (first && first.kind === 'line' && first.node.content.size === 0) at = first.pos;
    else {
      at = idx < items.length ? items[idx].pos : st.doc.content.size;
      const tr = st.tr.insert(at, N.record_line.create({rid: newRecordId(), date: seoulToday()}));
      view.dispatch(tr);
    }
    const tr = view.state.tr.setSelection(pm.TextSelection.create(view.state.doc, at + 1));
    view.dispatch(tr.scrollIntoView());
    view.focus();
    return true;
  }
  function slashDateLine() {
    const st = view.state, $f = st.selection.$from;
    if (!records?.org) {
      // 다른 노트: 쓰던 맨 위 단 줄을 오늘 날짜 줄(모양만)로. 목록·접기 안이면 그 맨 위 블록 아래에 새 줄.
      if ($f.depth === 1 && $f.parent.type === N.paragraph) view.dispatch(st.tr.setNodeMarkup($f.before(1), N.date_line, {date: seoulToday()}));
      else { const at = $f.after(1), tr = st.tr.insert(at, N.date_line.create({date: seoulToday()})); view.dispatch(tr.setSelection(pm.TextSelection.create(tr.doc, at + 1)).scrollIntoView()); }
      view.focus(); return;
    }
    if ($f.depth !== 1 || $f.parent.type !== N.paragraph) { addRecordLine(); return; }
    const pos = $f.before(1), date = seoulToday();
    const tr = st.tr.setNodeMarkup(pos, N.record_line, {rid: newRecordId(), date});
    view.dispatch(tr);
    setLineDate(pos, date);
    view.focus();
  }
  function unchipAt(v, pos) {
    const n = v.state.doc.nodeAt(pos);
    if (!n || (n.type !== N.record_line && n.type !== N.date_line)) return;
    v.dispatch(v.state.tr.setNodeMarkup(pos, N.paragraph, {style: DEFAULT_BODY}).scrollIntoView());
  }
  function recordLineView(node, v, getPos) {
    const dom = document.createElement('div'), chip = document.createElement('span'), input = document.createElement('input'),
      drop = document.createElement('button'), text = document.createElement('span');
    dom.className = 'ed-rec-line';
    chip.className = 'ed-rec-chip'; chip.contentEditable = 'false';
    input.type = 'date'; input.className = 'ed-rec-date-input'; input.setAttribute('aria-label', '기록에 등록된 날짜'); input.required = true;
    drop.type = 'button'; drop.className = 'ed-rec-unchip'; drop.setAttribute('aria-label', '날짜 칩 삭제(보통 글로)'); drop.title = '날짜 칩 삭제 — 이 줄은 보고에서 빠져요'; drop.textContent = '✕';
    text.className = 'ed-rec-text';
    chip.append(input, drop); dom.append(chip, text);
    // NRI2 A-2: 모양만 같은 날짜 줄은 테두리 칩(✓ 없음) — 등록되지 않음을 칩 하나로 가른다.
    const loose = node.type === N.date_line;
    if (loose) {
      dom.classList.add('ed-date-line'); input.setAttribute('aria-label', '날짜(등록 안 됨)');
      chip.title = '이 노트의 날짜 줄은 기록에 등록되지 않아요'; drop.setAttribute('aria-label', '날짜 칩 삭제(보통 글로)'); drop.title = '날짜 칩 삭제';
    }
    const paint = n => { if (!loose) dom.dataset.rid = n.attrs.rid || ''; if (input.value !== (n.attrs.date || '')) input.value = n.attrs.date || ''; };
    paint(node);
    input.addEventListener('change', () => {
      const pos = getPos(), cur = typeof pos === 'number' ? v.state.doc.nodeAt(pos) : null;
      if (!cur || (cur.type !== N.record_line && cur.type !== N.date_line)) return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.value)) { input.value = cur.attrs.date || ''; return; }
      if (input.value === cur.attrs.date) return;
      // 모양만 같은 줄은 날짜만 바꾼다(기록 차례가 없는 노트 — 자리 그대로).
      if (cur.type === N.date_line) v.dispatch(v.state.tr.setNodeMarkup(pos, null, {date: input.value}));
      else setLineDate(pos, input.value);
    });
    drop.addEventListener('click', e => { e.preventDefault(); const pos = getPos(); if (typeof pos === 'number') { unchipAt(v, pos); v.focus(); } });
    return {dom, contentDOM: text,
      update: n => { if (n.type !== node.type) return false; node = n; paint(n); return true; },
      stopEvent: e => chip.contains(e.target),
      // NRI2: 옮긴 줄 칠함 표시(class)는 그림 바깥 표시라 편집기가 다시 그리지 않게 한다.
      ignoreMutation: m => chip.contains(m.target) || (m.type === 'attributes' && m.target === dom && m.attributeName === 'class')};
  }
  function toggleView(node, v, getPos) {
    const dom = document.createElement('div'), btnEl = document.createElement('button'), body = document.createElement('div');
    // UI-접기꺾쇠: the site's one fold sign (⌄ folded, ⌃ open — turned by aria-expanded, ui-standard.css), not a triangle.
    btnEl.type = 'button'; btnEl.className = 'ed-toggle-btn'; btnEl.contentEditable = 'false';
    btnEl.append(Object.assign(document.createElement('i'), {className: 'kptu-chev'})); btnEl.firstChild.setAttribute('aria-hidden', 'true');
    body.className = 'ed-toggle-body';
    dom.append(btnEl, body);
    // TGH1: a heading ▸ line marks the block (ed-toggle-hh ed-toggle-hN) so the [▸] stands in the middle of that heading's line (ed-doc.css).
    const headClass = n => n.firstChild?.type.name === 'heading' ? ` ed-toggle-hh ed-toggle-h${n.firstChild.attrs.level}` : '';
    const show = n => { dom.className = (n.attrs.open ? 'ed-toggle' : 'ed-toggle is-closed') + headClass(n); btnEl.setAttribute('aria-expanded', String(n.attrs.open)); btnEl.setAttribute('aria-label', n.attrs.open ? '접기' : '펼치기'); };
    show(node);
    btnEl.addEventListener('mousedown', e => e.preventDefault());
    btnEl.addEventListener('click', e => {
      e.preventDefault();
      const pos = getPos(); if (typeof pos !== 'number') return;
      const cur = v.state.doc.nodeAt(pos); if (!cur) return;
      const tr = v.state.tr.setNodeMarkup(pos, null, {...cur.attrs, open: !cur.attrs.open});
      // Folding with the cursor inside the hidden part: the cursor goes to the end of the ▸ line.
      const sel = v.state.selection, head = pos + 1 + cur.firstChild.nodeSize;
      if (cur.attrs.open && sel.from > head && sel.from < pos + cur.nodeSize) tr.setSelection(pm.TextSelection.create(tr.doc, head - 1));
      v.dispatch(tr);
    });
    return {dom, contentDOM: body,
      update(n) { if (n.type !== node.type) return false; node = n; show(n); return true; },
      stopEvent: e => btnEl.contains(e.target), ignoreMutation: m => btnEl.contains(m.target)};
  }
  // 그림 크기 손잡이(오른쪽 아래 모서리). 끌면 가로(px)만 바뀌고 세로는 비율(CSS height:auto). 놓을 때 문서 한 번(setNodeAttribute)으로
  // 저장해 undo 한 번에 돌아간다. 끄는 도중 Esc·포인터 취소는 저장 없이 제자리(표준 D4). 마우스·손가락 모두 포인터 이벤트 하나로 처리.
  function photoResizeHandle(dom, getPos, getNode) {
    const handle = document.createElement('span');
    handle.className = 'ed-photo-handle'; handle.setAttribute('role', 'separator'); handle.setAttribute('aria-label', '사진 크기 조절');
    handle.draggable = false; handle.contentEditable = 'false';
    handle.addEventListener('dragstart', e => e.preventDefault());
    handle.addEventListener('pointerdown', down => {
      if (down.button > 0 || !down.isPrimary || typeof getPos !== 'function') return;
      down.preventDefault(); down.stopPropagation();
      // 시작 폭 = 지금 화면에 그려진 그림 폭(폭 없는 그림의 틀은 칸 전체라 틀 폭이 아니라 그림 폭을 잰다). 최대 = 칸의 글자 영역 폭.
      const box = dom.parentElement, inRow = !!box?.classList.contains('ed-photo-row');
      const shownImg = dom.querySelector('img.ed-photo-img'), rect = (!inRow && !dom.classList.contains('ed-photo-sized') && shownImg ? shownImg : dom).getBoundingClientRect();
      const cs = box ? getComputedStyle(box) : null;
      const boxW = box ? Math.floor(box.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0)) : Math.floor(rect.width);
      const max = Math.max(PHOTO_W_MIN, Math.min(PHOTO_W_MAX, boxW));
      const figRect = dom.getBoundingClientRect();
      const startW = Math.round(rect.width), cx = figRect.left + figRect.width / 2, startX = down.clientX, id = down.pointerId;
      // S87-08: 줄(photo_row) 안 사진은 한 장을 바꾸면 줄 전체(접힌 사진 포함)가 같은 폭이 된다. 손가락이 줄(스크롤 칸)을 밀지 않도록 처음 폭 + 움직인 거리로 정한다.
      const mates = inRow ? [...box.children].filter(c => c.classList?.contains('ed-photo')) : [dom];
      const before = new Map(mates.map(m => [m, m.style.width || '']));
      let width = startW, over = false;
      // 화면 폭과 저장 폭은 같아야 한다: 정한 뒤 실제 그려진 폭을 다시 재서 저장 폭으로 쓴다(칸 폭 이하).
      const set = w => {
        const px = Math.round(Math.max(PHOTO_W_MIN, Math.min(max, w))) + 'px';
        for (const m of mates) { m.style.width = px; m.classList.add('ed-photo-sized'); }
        width = Math.min(max, Math.round(dom.getBoundingClientRect().width)) || startW;
      };
      const end = () => {
        handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', cancel);
        handle.removeEventListener('lostpointercapture', cancel); document.removeEventListener('keydown', key, true);
        try { handle.releasePointerCapture(id); } catch (_) {}
        dom.classList.remove('is-resizing');
      };
      const restore = () => {
        for (const m of mates) { const w = before.get(m); if (w) m.style.width = w; else { m.style.removeProperty('width'); m.classList.remove('ed-photo-sized'); } }
        const n = getNode(), w = n && n.attrs.width;
        if (!inRow) { if (w) dom.style.width = w + 'px'; else { dom.style.removeProperty('width'); dom.classList.remove('ed-photo-sized'); } }
      };
      const move = e => { if (e.pointerId === id && !over) set(inRow ? startW + (e.clientX - startX) : startW + 2 * (e.clientX - startX)); };
      const up = e => {
        if (e.pointerId !== id || over) return; over = true; end();
        const pos = getPos(), n = getNode(), v = view;
        if (typeof pos !== 'number' || !n || Math.abs(width - startW) < 2) { restore(); return; }
        const tr = v.state.tr;
        if (inRow) { const $p = v.state.doc.resolve(pos); setRowWidth(tr, $p.before(), $p.parent, width); } // 줄을 같은 폭으로: 붙일 때 크기 맞춤(sizeJoined)과 같은 부품
        else if (width !== (n.attrs.width || 0)) tr.setNodeAttribute(pos, 'width', width);
        if (!tr.docChanged) { restore(); return; }
        v.dispatch(tr);
      };
      const cancel = () => { if (over) return; over = true; end(); restore(); };
      const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } };
      handle.setPointerCapture(id);
      handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', cancel);
      handle.addEventListener('lostpointercapture', cancel); document.addEventListener('keydown', key, true);
      dom.classList.add('is-resizing');
    });
    return handle;
  }
  // 사진 묶음 위아래 붙임(S87-03): 줄 번호가 있는 묶음은 같은 크기 칸으로 줄지어 보이고(CSS .ed-stack), 4줄 넘으면 [+N장 펼치기]로 접고,
  // 크기 손잡이(오른쪽 가장자리·오른쪽 아래 모서리, 손가락도)로 한 칸 크기를 끌어 바꾼다(저장 = photo_row.tile). 줄 번호 없는 옛 묶음은 틀 없이 그대로.
  function photoRowView(node, getPos) {
    const mk = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
    if (isLeadRow(node)) return leadRowView(node, mk);
    if (!isStackRow(node)) {
      const d = mk('div', 'ed-photo-row');
      d.classList.toggle('ed-wide', node.attrs.wide === true);
      return {dom: d, contentDOM: d, update: n => { if (n.type !== node.type || isStackRow(n) || isLeadRow(n)) return false; node = n; d.classList.toggle('ed-wide', node.attrs.wide === true); return true; }};
    }
    const outer = mk('div', 'ed-stack-wrap'), frame = mk('div', 'ed-stack-frame'), content = mk('div', 'ed-photo-row ed-stack');
    const more = mk('button', 'ed-stack-more'); more.type = 'button'; more.contentEditable = 'false';
    const grabs = [mk('span', 'ed-stack-grab ed-stack-grab-edge'), mk('span', 'ed-stack-grab ed-stack-grab-corner')];
    for (const g of grabs) { g.contentEditable = 'false'; g.draggable = false; g.setAttribute('role', 'separator'); g.setAttribute('aria-label', '사진 묶음 크기 조절'); g.addEventListener('dragstart', e => e.preventDefault()); }
    frame.append(content, ...grabs); outer.append(frame, more);
    let open = false, hidden = 0;
    const paint = () => {
      outer.classList.toggle('ed-wide', node.attrs.wide === true);
      const rows = stackRowsOf(node), lines = rows.length ? Math.max(...rows) + 1 : 0, counts = [];
      for (const r of rows) counts[r] = (counts[r] || 0) + 1;
      content.style.setProperty('--ed-cols', String(Math.max(1, ...counts.filter(Boolean))));
      if (node.attrs.tile) content.style.setProperty('--ed-tile', node.attrs.tile + 'px'); else content.style.removeProperty('--ed-tile');
      hidden = rows.filter(r => r >= PHOTO_STACK_LINES).length;
      const fold = lines > PHOTO_STACK_LINES;
      more.hidden = !fold;
      content.classList.toggle('is-folded', fold && !open);
      more.textContent = open ? '접기' : `+${hidden}장 펼치기`;
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    more.addEventListener('mousedown', e => e.preventDefault());
    more.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); open = !open; paint(); });
    // 크기 끌기: 가로로 움직인 만큼을 칸 수로 나눈 값이 한 칸 폭의 변화다(칸은 4:3 같은 크기). 한계 = 최소 PHOTO_TILE_MIN ~ 최대 PHOTO_TILE_MAX와 글자 폭.
    for (const g of grabs) g.addEventListener('pointerdown', down => {
      if (down.button > 0 || !down.isPrimary || typeof getPos !== 'function') return;
      down.preventDefault(); down.stopPropagation();
      const first = content.querySelector(':scope > .ed-photo:not(.ed-over)');
      const startTile = Math.round(first?.getBoundingClientRect().width || 0) || node.attrs.tile || 240;
      const cols = Math.max(1, +content.style.getPropertyValue('--ed-cols') || 1), startX = down.clientX, id = down.pointerId;
      const room = Math.floor(outer.clientWidth || (outer.parentElement?.clientWidth ?? 0)), roomTile = room > 0 ? Math.floor((room - 4 * (cols - 1)) / cols) : PHOTO_TILE_MAX;
      const max = Math.max(PHOTO_TILE_MIN, Math.min(PHOTO_TILE_MAX, roomTile)), before = node.attrs.tile;
      let tile = Math.max(PHOTO_TILE_MIN, Math.min(max, startTile));
      try { g.setPointerCapture(id); } catch (_) { /* 잡지 못해도 끌기는 된다 */ }
      frame.classList.add('is-resizing');
      const set = t => { tile = Math.round(Math.max(PHOTO_TILE_MIN, Math.min(max, t))); content.style.setProperty('--ed-tile', tile + 'px'); };
      const move = e => { if (e.pointerId === id) set(startTile + (e.clientX - startX) / cols); };
      const done = commit => {
        document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', cancel);
        g.removeEventListener('lostpointercapture', cancel); document.removeEventListener('keydown', key, true);
        try { g.releasePointerCapture(id); } catch (_) { /* 이미 놓았다 */ }
        frame.classList.remove('is-resizing');
        const pos = getPos();
        if (commit && typeof pos === 'number' && tile !== before && tile !== startTile) { view.dispatch(pm.closeHistory(view.state.tr.setNodeAttribute(pos, 'tile', tile))); say('사진 묶음 크기를 바꿨어요.'); }
        else paint();
      };
      const up = e => { if (e.pointerId === id) done(true); }, cancel = () => done(false);
      const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } };
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', cancel);
      g.addEventListener('lostpointercapture', cancel); document.addEventListener('keydown', key, true);
    });
    paint();
    return {
      dom: outer, contentDOM: content,
      update(n) { if (n.type !== node.type || !isStackRow(n)) return false; node = n; paint(); return true; },
      stopEvent: e => frame.contains(e.target) && grabs.includes(e.target) || more.contains(e.target),
      ignoreMutation: m => (m.type === 'selection' ? false : !content.contains(m.target) || (m.target === content && m.type === 'attributes')),
    };
  }
  // 대표 1장 + 작은 사진 격자(요청 3713): 칸 배치는 읽기 화면과 같은 CSS(.ed-lead, data-lead-k·--ed-more·is-folded — ed-render.mjs leadPhotos와 같은 값).
  // 편집기는 접힌 사진도 고칠 수 있게 아래 [+N장 펼치기]로 그 자리에서 펼친다(위아래 묶음의 접기 단추와 같은 부품·같은 글자).
  function leadRowView(node, mk) {
    const outer = mk('div', 'ed-stack-wrap ed-lead-wrap'), content = mk('div', 'ed-photo-row ed-lead');
    const more = mk('button', 'ed-stack-more'); more.type = 'button'; more.contentEditable = 'false';
    outer.append(content, more);
    let open = false;
    const paint = () => {
      outer.classList.toggle('ed-wide', node.attrs.wide === true);
      const shape = leadShape(node.childCount);
      content.dataset.leadK = String(shape.k);
      if (shape.more > 0) content.style.setProperty('--ed-more', `"+${shape.more}"`); else content.style.removeProperty('--ed-more');
      content.classList.toggle('is-folded', shape.more > 0 && !open);
      more.hidden = !(shape.more > 0);
      more.textContent = open ? '접기' : `+${shape.more}장 펼치기`;
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    more.addEventListener('mousedown', e => e.preventDefault());
    more.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); open = !open; paint(); });
    paint();
    return {
      dom: outer, contentDOM: content,
      update(n) { if (n.type !== node.type || !isLeadRow(n)) return false; node = n; paint(); return true; },
      stopEvent: e => more.contains(e.target),
      ignoreMutation: m => (m.type === 'selection' ? false : !content.contains(m.target) || (m.target === content && m.type === 'attributes')),
    };
  }
  // 올리는 중 자리(S87-05): [저장]으로 편집창이 닫힌 뒤에도 뒤에서 올라가는 사진. 열어 둔 노트 읽기 화면은 '올리는 중'(노트 화면이 그리고), 고치기에서는
  // 올리는 중인 자리는 건드릴 수 없고(노트 화면이 그 동안 고치기를 막는다), 올리지 못했거나 끊긴(새로 고침·창 닫기) 자리는 [다시 올리기]·[이 사진만 지우기].
  const findWait = token => { let at = -1; view.state.doc.descendants((n, pos) => { if (at < 0 && n.type === N.image && n.attrs.wait === token && !n.attrs.src) at = pos; return at < 0; }); return at; };
  function fillWait(token, file) {
    if (view.isDestroyed) return;
    const at = findWait(token); if (at < 0) return;
    let next; try { next = makeItem(file, {n: 0}); } catch { showNote('선택한 사진을 열지 못했어요. 다른 사진을 선택해 주세요.'); return; }
    localPhotos.set(next.local, next);
    const node = view.state.doc.nodeAt(at);
    view.dispatch(view.state.tr.setNodeMarkup(at, undefined, {...node.attrs, src: next.local, wait: null}).setMeta('addToHistory', false));
    photos.dropWait?.(token);
    void sendLocal(next);
  }
  function removeWait(token) {
    if (view.isDestroyed) return;
    const at = findWait(token); if (at < 0) return;
    view.dispatch(view.state.tr.delete(at, at + view.state.doc.nodeAt(at).nodeSize).setMeta('addToHistory', false));
    photos.dropWait?.(token);
  }
  function waitView(node, place, dom) {
    const token = node.attrs.wait, going = photos.waiting?.(token) === 'going';
    place(going ? '사진 올리는 중…' : '올리지 못한 사진');
    if (!going) {
      const box = document.createElement('span'); box.className = 'ed-photo-fail'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', '못 올린 사진');
      const mk = (cls, text, aria, run) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; b.setAttribute('aria-label', aria);
        b.addEventListener('mousedown', e => e.preventDefault());
        b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); run(); });
        return b;
      };
      box.append(mk('ed-photo-retry', `↻ ${RETRY_UPLOAD_WORD}`, `다른 사진을 선택해 ${RETRY_UPLOAD_WORD}`, () => pickOne(file => fillWait(token, file))), mk('ed-photo-del', DROP_FAILED_WORD, `못 올린 사진 ${DROP_FAILED_WORD}`, () => removeWait(token)));
      dom.append(box);
    }
    return {dom, stopEvent: e => !!e.target.closest?.('.ed-photo-fail')};
  }
  function photoView(node, getPos) {
    const dom = document.createElement('figure');
    dom.contentEditable = 'false';
    // 사진 정렬: 값 없음은 옛 사진과 같은 가운데.
    const applyAlign = () => { dom.classList.remove('ed-left', 'ed-center', 'ed-right'); dom.classList.add('ed-' + (node.attrs.align === 'left' || node.attrs.align === 'right' ? node.attrs.align : 'center')); };
    // 위아래 붙임(S87-03): 묶음 안 몇째 줄인지(grid-row), 접힌 줄(.ed-over)은 묶음이 접혀 있을 때만 숨는다(CSS).
    const applyRow = () => {
      const r = node.attrs.row;
      if (typeof r === 'number') { dom.style.gridRow = String(r + 1); dom.classList.toggle('ed-over', r >= PHOTO_STACK_LINES); }
      else { dom.style.removeProperty('grid-row'); dom.classList.remove('ed-over'); }
    };
    // 보이는 부분·전체 보이기(이슈 3703): 읽는 쪽(ed-render.mjs withPhotoLook)과 같은 변수·클래스. 줄 안 사진의 높이(--ed-h)는 저장된 폭의 3/4.
    const applyLook = () => {
      const a = node.attrs;
      for (const [name, v] of [['--ed-pos-x', typeof a.posx === 'number' ? a.posx + '%' : ''], ['--ed-pos-y', typeof a.posy === 'number' ? a.posy + '%' : '']]) { if (v) dom.style.setProperty(name, v); else dom.style.removeProperty(name); }
      const whole = typeof a.whole === 'number' && a.whole > 0;
      dom.classList.toggle('ed-whole', whole);
      if (whole) { dom.style.setProperty('--ed-ar', String(a.whole / 1000)); if (a.width) dom.style.setProperty('--ed-h', (a.width * 0.75) + 'px'); else dom.style.removeProperty('--ed-h'); }
      else { dom.style.removeProperty('--ed-ar'); dom.style.removeProperty('--ed-h'); }
      // 칸에 맞춰 자르기(이슈 3663): 읽는 쪽(ed-render.mjs withPhotoLook)과 같은 .ed-zoom + --ed-z. 전체 보이기를 켠 사진은 잘리지 않아 배율이 없다.
      const zoom = !whole && typeof a.zoom === 'number' && a.zoom > 100;
      dom.classList.toggle('ed-zoom', zoom);
      if (zoom) dom.style.setProperty('--ed-z', String(a.zoom / 100)); else dom.style.removeProperty('--ed-z');
    };
    const applyWidth = () => {
      applyRow();
      dom.classList.toggle('ed-wide', node.attrs.wide === true);
      applyLook();
      dom.classList.remove('ed-wrap-left', 'ed-wrap-right');
      if (node.attrs.wrap) { dom.style.removeProperty('width'); dom.classList.remove('ed-photo-sized'); dom.classList.add('ed-wrap-' + node.attrs.wrap); }
      else if (node.attrs.width) { dom.style.width = node.attrs.width + 'px'; dom.classList.add('ed-photo-sized'); }
      else { dom.style.removeProperty('width'); dom.classList.remove('ed-photo-sized'); }
    };
    const handle = photoResizeHandle(dom, getPos, () => node);
    // 칸에 맞춰 자르기(이슈 3663 "사진을 눌러 확대·축소"): 손가락·펜은 이미 고른 묶음 칸 사진을 한 번 더 짧게 누르면, 마우스는 두 번 누르면(더블클릭) 자르기 창.
    // 첫 누름은 지금처럼 고르기(P7 ①). 마우스로 고른 사진을 다시 한 번 누르는 일(손잡이·⠿ 잡기 전 등)은 흔해 그대로 둔다.
    // 꾹 누르기(메뉴·끌기 P7 ②~④)·끌기·보이는 부분 옮기는 중·사진 밖 단추(설명·손잡이)는 그대로다.
    const openFrame = e => {
      if (view.isDestroyed || !view.editable || dom.classList.contains('ed-pos-mode')) return;
      let pos; try { pos = getPos(); } catch { return; }
      if (typeof pos !== 'number' || !canFrame(photoAt(view.state, pos))) return;
      e.preventDefault(); e.stopPropagation();
      frameCrop(pos);
    };
    dom.addEventListener('dblclick', e => { if (e.target.closest?.('img.ed-photo-img')) openFrame(e); });
    let tap = null;
    dom.addEventListener('pointerdown', e => {
      tap = null;
      if (!e.isPrimary || e.pointerType === 'mouse' || !e.target.closest?.('img.ed-photo-img')) return;
      if (!dom.classList.contains('ProseMirror-selectednode') || dom.classList.contains('ed-pos-mode')) return;
      tap = {x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId};
    }, true);
    dom.addEventListener('pointermove', e => { if (tap && e.pointerId === tap.id && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null; }, true);
    dom.addEventListener('pointercancel', () => { tap = null; }, true);
    dom.addEventListener('click', e => {
      const t = tap; tap = null;
      if (t && e.timeStamp - t.t <= 450) openFrame(e);
    });
    // 사진 설명(S86-11): 사진 밑 작은 회색 글. 비면 아무것도 안 보이고, 사진을 고르면 [+ 설명 추가]가 보인다(CSS). alt가 설명이다.
    const applyCap = () => {
      dom.querySelectorAll(':scope > .ed-photo-cap, :scope > .ed-photo-cap-add').forEach(x => x.remove());
      if (node.attrs.alt) { const cap = document.createElement('figcaption'); cap.className = 'ed-photo-cap'; cap.textContent = node.attrs.alt; dom.append(cap); }
      else {
        const add = document.createElement('button'); add.type = 'button'; add.className = 'ed-photo-cap-add'; add.textContent = '+ 설명 추가';
        add.addEventListener('mousedown', e => e.preventDefault());
        add.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); editCaption(getPos()); });
        dom.append(add);
      }
    };
    const src = node.attrs.src;
    const place = text => {
      dom.classList.add('ed-photo', 'is-place'); applyAlign(); dom.dataset.alt = node.attrs.alt;
      const mark = document.createElement('span'); mark.className = 'ed-photo-mark'; mark.textContent = text;
      dom.replaceChildren(mark);
      if (node.attrs.alt) { const cap = document.createElement('figcaption'); cap.className = 'ed-photo-cap'; cap.textContent = node.attrs.alt; dom.append(cap); }
      applyWidth();
    };
    const shown = photos || pictures;
    if (!src && node.attrs.wait && shown === photos && photos) return waitView(node, place, dom);
    if (!src || !shown) { place(src ? '사진' : '사진 자리'); return {dom}; }
    // PHOTO-넣기빠르게: a photo still on its way (or just up) shows this device's copy at once — nothing is fetched; a small bar on it while it goes up.
    // When it is up its src becomes drive:<id> in this same view (update below), so the picture neither blinks nor moves.
    const local = typeof src === 'string' && src.indexOf('blob:') === 0 && localPhotos.has(src) ? src : '';
    if (local) {
      const info = localPhotos.get(local);
      const img = document.createElement('img');
      img.className = 'ed-photo-img'; img.alt = node.attrs.alt || ''; img.decoding = 'async'; img.src = local;
      dom.classList.add('ed-photo'); applyAlign(); applyWidth();
      dom.replaceChildren(img); dom.append(handle); applyCap();
      // 이 기기가 그릴 수 없는 사진(예: HEIC): 빈 칸으로 두고 올린 뒤 서버 주소로 새로 그린다(update가 false).
      let broken = false;
      img.addEventListener('error', () => { broken = true; place('사진'); info.paint(); }, {once: true});
      const paint = () => {
        paintUploadOverlay(dom, info.done || info.failed ? null : info.up);
        dom.classList.toggle('ed-photo-wait', !info.done && !info.failed);
        const fail = dom.querySelector(':scope > .ed-photo-fail');
        if (info.failed && !fail) {
          const box = document.createElement('span'); box.className = 'ed-photo-fail'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', '못 올린 사진');
          const mk = (cls, text, aria, run) => {
            const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; b.setAttribute('aria-label', aria);
            b.addEventListener('mousedown', e => e.preventDefault());
            b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); run(); });
            return b;
          };
          box.append(mk('ed-photo-retry', `↻ ${RETRY_UPLOAD_WORD}`, info.unreadable ? `다른 사진을 선택해 ${RETRY_UPLOAD_WORD}` : `이 사진 ${RETRY_UPLOAD_WORD}`, () => retryLocal(info)),
            mk('ed-photo-del', DROP_FAILED_WORD, `못 올린 사진 ${DROP_FAILED_WORD}`, () => dropLocal(info.local)));
          dom.append(box);
        } else if (!info.failed && fail) fail.remove();
      };
      info.paint = paint; paint();
      return {dom,
        destroy() {
          if (info.paint === paint) info.paint = () => {};
          // The copy is let go only when no place in the text uses it any more (a moved photo is drawn again from the same address).
          setTimeout(() => { if (view.isDestroyed || findLocal(local) >= 0) return; localPhotos.delete(local); try { URL.revokeObjectURL(local); } catch { /* nothing to release */ } }, 0);
        },
        update(n) {
          if (n.type !== node.type) return false;
          // 올라간 직후 같은 사진의 서버 주소(info.src)로 바뀔 때만 그림을 그대로 둔다. 그 밖의 새 주소(예: 자르기로 바뀐 새 사진)는 다시 그린다(NOTE-사진자르기 편집 화면 반영).
          if (n.attrs.src !== node.attrs.src && (broken || !(info.done && typeof n.attrs.src === 'string' && n.attrs.src === info.src))) return false;
          node = n; rememberPhoto(n.attrs.src, img); applyWidth(); applyAlign(); applyCap(); return true;
        },
        stopEvent: e => handle.contains(e.target) || !!e.target.closest?.('.ed-photo-fail, .ed-photo-retry, .up-x, .ed-photo-cap-add, .ed-photo-cap-input')};
    }
    // 공용 img-slot.js(PHOTO-못받은사진): 받는 동안 글자 없는 연한 회색 칸, 못 받으면 작은 ↻(누르면 그 사진만 다시).
    let gone = false;
    const bare = () => { place(''); dom.querySelector('.ed-photo-mark')?.remove(); };
    const fail = () => { if (gone) return; bare(); slotFailed(dom, load, 'photo'); };
    function load() {
      bare(); const room = photoRoom(src); if (room) { dom.prepend(room); dom.classList.remove('is-place'); } slotLoading(dom);
      shown.url(src).then(address => {
        if (gone) return;
        if (!address) return fail();
        const img = document.createElement('img');
        img.className = 'ed-photo-img'; img.alt = node.attrs.alt || ''; img.referrerPolicy = 'no-referrer'; img.decoding = 'async';
        img.addEventListener('error', fail, {once: true});
        img.addEventListener('load', () => { if (!gone) { rememberPhoto(src, img); if (room) dom.replaceChildren(img); dom.classList.add('ed-photo'); applyAlign(); dom.classList.remove('is-place'); slotShown(dom); applyWidth(); dom.append(handle); applyCap(); } }, {once: true});
        img.src = address;
        if (room) dom.append(img); else dom.replaceChildren(img);
      }).catch(fail);
    }
    load();
    // width만 바뀐 갱신은 그림을 다시 받지 않고 크기만 고친다(src·설명이 바뀌면 새로 그린다).
    return {dom, destroy() { gone = true; },
      update(n) { if (n.type !== node.type || n.attrs.src !== node.attrs.src) return false; node = n; applyWidth(); applyAlign(); if (!dom.classList.contains('is-place')) applyCap(); return true; },
      stopEvent: e => handle.contains(e.target) || !!e.target.closest?.('.ed-photo-cap-add, .ed-photo-cap-input')};
  }
  const photoCount = () => { let n = 0; view.state.doc.descendants(x => { if (x.type === N.image && x.attrs.src) n++; }); return n; };
  // S48-21 [파일]: a small card in the text (name · size, [열기]). Pressing the card chooses it (Backspace/Delete remove it); [열기] opens it.
  function fileView(node) {
    const dom = document.createElement('div');
    dom.className = 'ed-file'; dom.contentEditable = 'false';
    const mark = document.createElement('span'); mark.className = 'ed-file-mark'; mark.setAttribute('aria-hidden', 'true'); mark.append(toolIcon('file'));
    const name = document.createElement('span'); name.className = 'ed-file-name'; name.textContent = node.attrs.name || '파일';
    dom.append(mark, name);
    const size = fileSizeText(node.attrs.size);
    if (size) { const s0 = document.createElement('span'); s0.className = 'ed-file-size'; s0.textContent = size; dom.append(s0); }
    if (files && node.attrs.src) {
      const open = document.createElement('button');
      open.type = 'button'; open.className = 'ed-file-open'; open.textContent = '열기'; open.setAttribute('aria-label', `${node.attrs.name || '파일'} 열기`);
      open.addEventListener('mousedown', e => e.preventDefault());
      open.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); try { files.open(node.attrs.src); } catch { showNote('파일을 열지 못했어요.'); } });
      dom.append(open);
    }
    return {dom, stopEvent: e => !!e.target.closest?.('.ed-file-open'), ignoreMutation: () => true};
  }
  // NTB2 하위 노트 블록: 노트 그림 + 제목 한 줄(읽기 화면 ed-render.mjs와 같은 모양·이름). 누르면 블록이 골라진다(손잡이로 끌기, Delete로 지우기).
  // 제목은 여는 곳의 노트 목록(noteLinks)에서 읽는다 — 잠긴 노트는 '잠긴 노트', 목록에 없으면 '하위 노트'.
  function subnoteTitle(id) {
    const key = String(id || '').toLowerCase();
    const row = (noteLinks?.notes?.() || []).find(n => String(n?.id || '').toLowerCase() === key);
    if (!row) return SUBNOTE_TITLES.get(key) || '하위 노트';
    if (noteLinks.hidden?.(row)) return '잠긴 노트';
    return String(noteLinks.titleOf?.(row) || row.title || '제목 없음');
  }
  // NTB3(요청 4475): 편집 중 줄은 제목을 그 자리에서 고친다(제목 칸 — Enter·바깥 누르기 = 저장, Esc = 취소). 제목의 주인은 그 하위 노트 한 곳이라 본문(id만 저장)은 바뀌지 않는다.
  // 노트 그림·[열기]를 누르면 여는 곳(noteLinks.openSub)이 상위 노트를 저장하고 그 하위 노트를 바로 편집으로 연다. 고칠 수 없는 줄(서버가 만든 회차·잠긴 노트)은 예전 모양 그대로.
  function subnoteView(node) {
    const dom = document.createElement('div');
    dom.className = 'ed-subnote'; dom.contentEditable = 'false';
    const own = e => !!e.target?.closest?.('.ed-subnote-input, .ed-subnote-open, .ed-subnote-go');
    const paint = n => {
      const id = String(n.attrs.id || '').toLowerCase(), title = subnoteTitle(id);
      if (title !== '잠긴 노트') SUBNOTE_TITLES.set(id, title);
      dom.dataset.subnote = id;
      const mark = document.createElement('span'); mark.className = 'ed-subnote-mark'; mark.setAttribute('aria-hidden', 'true');
      const rename = !!noteLinks?.renameSub && !!noteLinks.canRename?.(id), open = !!noteLinks?.openSub && title !== '잠긴 노트';
      const parts = [mark];
      if (open) { mark.classList.add('ed-subnote-go'); mark.addEventListener('click', e => { e.preventDefault(); void noteLinks.openSub(id); }); }
      if (rename) {
        const input = document.createElement('input');
        input.type = 'text'; input.className = 'ed-subnote-name ed-subnote-input'; input.value = title; input.maxLength = 200;
        input.setAttribute('aria-label', '하위 노트 제목'); input.setAttribute('enterkeyhint', 'done'); input.autocomplete = 'off';
        let skip = false, going = false;
        // 제목 칸 안에서 글자를 고르는 마우스 끌기가 블록 끌기로 읽히지 않게, 칸에 있는 동안만 줄의 끌기를 끈다.
        input.addEventListener('focus', () => { dom.draggable = false; });
        input.addEventListener('blur', async () => {
          dom.draggable = true;
          if (skip) { skip = false; input.value = subnoteTitle(id); return; }
          const next = input.value.trim(), now = subnoteTitle(id);
          if (!next || next === now) { input.value = now; return; }
          if (going) return; going = true;
          const done = await noteLinks.renameSub(id, next).catch(() => ({ok:false}));
          going = false;
          if (done?.ok) { SUBNOTE_TITLES.set(id, done.title || next); input.value = done.title || next; }
          else { input.value = subnoteTitle(id); showNote(done?.message || '제목을 수정하지 못했어요.'); }
        });
        input.addEventListener('keydown', e => {
          if (e.isComposing) return;
          if (e.key === 'Enter') { e.preventDefault(); input.blur(); view.focus(); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); skip = true; input.blur(); view.focus(); }
        });
        parts.push(input);
      } else {
        const name = document.createElement('span'); name.className = 'ed-subnote-name'; name.textContent = title; parts.push(name);
      }
      if (open) {
        const go = document.createElement('button'); go.type = 'button'; go.className = 'ed-subnote-open'; go.textContent = '열기';
        go.setAttribute('aria-label', `${title} 열기`);
        go.addEventListener('mousedown', e => e.preventDefault());
        go.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); void noteLinks.openSub(id); });
        parts.push(go);
      }
      dom.replaceChildren(...parts);
      dom.classList.toggle('is-locked', !!noteLinks?.locked?.(id));
    };
    paint(node);
    return {dom, ignoreMutation: () => true, stopEvent: own,
      update(n) { if (n.type !== node.type) return false; if (n.attrs.id !== node.attrs.id) paint(n); node = n; return true; }};
  }
  // 노트 달력 블록(요청 4349): 읽기 화면과 같은 부품(note-calendar-block.js)에 저장 길을 더한 것. 설정을 바꾸면 그 칸(attrs)만 바뀐다(되돌리기 한 번).
  const CALENDARS = new WeakMap();
  function calendarView(node, getPos) {
    const dom = document.createElement('div'); dom.className = 'ed-cal'; dom.contentEditable = 'false';
    dom.style.minHeight = calendarRoom(node.attrs);
    let part = null, gone = false;
    const save = patch => {
      const pos = getPos(); if (gone || typeof pos !== 'number') return;
      const tr = view.state.tr; for (const [k, v] of Object.entries(patch)) tr.setNodeAttribute(pos, k, v);
      view.dispatch(pm.closeHistory(tr));
    };
    const menu = b => { const pos = getPos(); if (blockPart && typeof pos === 'number') blockPart.toggleMenuFor(pos, b); };
    void import('./note-calendar-block.js').then(m => { if (gone) return; part = m.mountCalendarBlock(dom, node.attrs, {save, menu}); CALENDARS.set(dom, part); }, () => { dom.textContent = '달력을 불러오지 못했어요'; });
    return {dom, ignoreMutation: () => true, stopEvent: e => !!e.target?.closest?.('button'),
      update(n) { if (n.type !== node.type) return false; const same = n.sameMarkup(node); node = n; if (!same) part?.update(n.attrs); return true; },
      destroy() { gone = true; part?.destroy(); }};
  }
  // 기록 넣기 01·06: 넣은 기록 칸. 여는 곳이 칸에 줄 것(noteLinks.embeds — 노트 목록·잠금 판정)을 주면 읽기 화면과 같은 그림(embed-view.js mountEmbed),
  // 없으면 자리만 지키는 한 줄(종류 꼬리표 + '넣은 기록'). 그리는 부품은 처음 쓸 때 받는다(받는 동안은 자리만 지키는 한 줄, 높이는 ed-doc.css가 먼저 잡는다).
  function embedView(node, getPos = () => undefined) {
    const dom = document.createElement('div');
    dom.className = 'ed-embed'; dom.contentEditable = 'false';
    const own = noteLinks?.own?.[node.attrs.kind]; if (own) return own(node); // 여는 곳이 스스로 그리는 종류(근력 운동 내용 창의 운동 한 줄, habit-sets.js)
    const ctx = noteLinks?.embeds || null;
    if (!ctx) {
      const name = document.createElement('span'); name.className = 'ed-embed-name'; name.textContent = '넣은 기록';
      dom.append(name);
      if (EMBED_KINDS.includes(node.attrs.kind)) name.insertAdjacentHTML('beforebegin', kindTagHtml(node.attrs.kind)); // 고정 표의 글자만(저장 값은 들어가지 않는다)
      return {dom, ignoreMutation: () => true};
    }
    let part = null, gone = false;
    dom.dataset.embedKind = node.attrs.kind || ''; dom.dataset.embedId = node.attrs.id || ''; dom.dataset.embedLook = node.attrs.look || ''; dom.dataset.embedShow = node.attrs.look || 'mid';
    // 칸의 ⋯ = 줄 손잡이·우클릭·꾹 누르기와 같은 블록 메뉴(ed-block-menu-model.mjs 'embed').
    // 블록 메뉴 부품은 편집기(view)보다 늦게 붙는다: 처음부터 글에 들어 있던 칸도 ⋯를 갖도록, 있는지는 누를 때 본다(위 subnoteView와 같은 방식).
    const menu = ctx.pick && (blocks || slash) ? (slot, b) => { const pos = getPos(); if (blockPart && typeof pos === 'number') blockPart.toggleMenuFor(pos, b); } : null;
    void import('./embed-view.js').then(m => { if (!gone) part = m.mountEmbed(dom, node.attrs, {...ctx, ...(menu ? {menu} : {})}); }, () => { dom.textContent = '넣은 기록'; });
    return {dom, ignoreMutation: () => true, stopEvent: e => !!e.target?.closest?.('button'),
      update(n) { if (n.type !== node.type) return false; const same = n.sameMarkup(node); node = n; if (!same) part?.update(n.attrs); return true; },
      destroy() { gone = true; }};
  }
  // Puts a block in at the given document position (a drop), else at the cursor.
  const moveCursorTo = at => {
    if (typeof at !== 'number' || at < 0 || at > view.state.doc.content.size) return;
    try { view.dispatch(view.state.tr.setSelection(pm.TextSelection.near(view.state.doc.resolve(at)))); } catch { /* the cursor stays */ }
  };
  // Files dropped, pasted or picked: pictures go to [사진] (when the opener gives photos), the rest to [파일] (when it gives files).
  // One at a time, each put in after the one before. A failure stops the rest and says why; the ones in stay.
  async function filesFrom(list, at) {
    const all = [...(list || [])];
    // UPLOAD-올리기안됨: a photo from the phone app can come with an empty type; splitPictures also looks at the name and first bytes.
    const split = photos ? await splitPictures(all) : {pictures: [], others: all};
    if (view.isDestroyed) return;
    const pictures = split.pictures;
    const others = files ? split.others : [];
    // UPD-그림붙여넣기: where the opener has no inline [사진]/[파일] but its own attachment row (update windows), a pasted or dropped picture/file goes to that row.
    if (!pictures.length && !others.length) { if (onFiles && all.length) onFiles(all); else notePhotoLater(); return; }
    if (all.length > pictures.length + others.length) notePhotoLater();
    moveCursorTo(at);
    if (pictures.length) await photosIn(pictures);
    if (others.length && !view.isDestroyed) await filesIn(others);
  }
  // UX-알림하나로(S59-21): 못 올린 사진·파일은 하단바 위 한 줄 하나에 까닭과 [다시 올리기](files — 글 위 올리는 줄은 그 파일의 '실패 [다시]'를
  // 따로 그리지 않고, 편집기 안내 줄에도 같은 말을 쓰지 않는다). 결과를 알 수 없는 실패(이미 붙었을 수 있음)에는 [다시 올리기]가 없다.
  let upNote = null;
  function tellUpFailed(file, e, what, again) {
    upNote?.close(); upNote = null;
    // 편집기를 떠나 입력 세션이 바뀐 것(올리기는 끝났을 수 있다)은 실패로 알리지 않는다(예전에도 사라진 편집기 안에만 썼다).
    if (view.isDestroyed || e?.code === 'session_changed') return;
    // 올리기 전에 막힌 것(페이지를 아직 저장하지 않음 등 — 올리는 줄에 실패가 없다)은 예전처럼 편집기 안내 줄 하나에 쓴다.
    // 같은 이유는 5초 뒤 사라지는 안내 줄이 아니라 공용 알림(announceDock)으로 남겨, 폰에서 놓쳐도 '반응 없음'이 되지 않게 한다.
    if (!file || !uploadJobs().some(job => job.file === file && job.phase === 'failed')) { upNote = announceDock({text: `${what}을 올리지 못했어요`, note: (e && e.message) || '', error: true, ms: 0}); return; }
    const canRetry = file && (!e?.code || !['note_save_result_unknown', 'note_changed'].includes(e.code));
    upNote = announceDock({text: `${what}을 올리지 못했어요`, note: (e && e.message) || '', error: true, ms: 0, files: file ? [file] : [],
      actions: canRetry ? [{label: RETRY_UPLOAD_WORD, aria: `못 올린 ${what} ${RETRY_UPLOAD_WORD}`, run: () => { if (!view.isDestroyed) void again([file]); }}] : []});
  }
  // NOTE-사진주소붙여넣기(사용자 결정 2026-12-03 B안): a pasted photo file address becomes the photo (a private copy in the note's own photo path), not a live link.
  // The line that is only that address is replaced when the photo is in; otherwise (typed on, moved, deleted meanwhile) nothing changes. Any failure leaves the address as letters
  // and says why in plain words. [링크로 되돌리기] (and ↶) put the address back as a link.
  const lineWith = (doc, url) => {
    let found = null;
    doc.descendants((node, pos) => { if (!found && node.type === N.paragraph && node.textContent === url) found = {from: pos, to: pos + node.nodeSize}; return !found && !node.isTextblock; });
    return found;
  };
  const linkLine = url => N.paragraph.create({style: DEFAULT_BODY}, schema.text(url, safeHref(url) ? [M.link.create({href: safeHref(url)})] : []));
  async function imageFromLink(url) {
    say('사진 가져오는 중…');
    let file = null, made = null;
    try {
      file = await photos.fromLink(url);
      if (view.isDestroyed) return;
      if (!lineWith(view.state.doc, url)) { say(''); return; }
      if (photoCount() >= (photos.max || 40)) throw Object.assign(new Error(), {imageLinkFail: 'busy', full: true});
      uploadStarts(file, true);
      try { made = await photos.add(file); } finally { uploadEnds(file); }
    } catch (e) {
      say('');
      if (view.isDestroyed || e?.code === 'upload_cancelled' || e?.code === 'session_changed') return;
      showNote(e?.full ? `사진은 한 페이지에 ${photos.max || 40}장까지 넣을 수 있어서 링크로 남겼어요.` : e?.imageLinkFail ? imageLinkFailText(e.imageLinkFail) : `${(e && e.message) || '사진을 올리지 못했어요.'} 링크로 남겼어요.`);
      return;
    }
    if (view.isDestroyed) return;
    const at = lineWith(view.state.doc, url);
    if (!at) { say(''); return; }
    const image = N.image.create({src: made.src, alt: ''});
    const tr = view.state.tr.replaceWith(at.from, at.to, image);
    pm.closeHistory?.(tr); // its own undo step: ↶ brings the address back as letters (not an empty line)
    const end = at.from + image.nodeSize, after = tr.doc.resolve(end).nodeAfter;
    if (!after || !after.isTextblock) tr.insert(end, N.paragraph.create({style: DEFAULT_BODY}));
    view.dispatch(tr.setSelection(pm.TextSelection.near(tr.doc.resolve(end + 1))).scrollIntoView());
    say('사진으로 넣었어요.');
    announceDock({text: '사진으로 넣었어요', ms: 8000, actions: [{label: '링크로 되돌리기', aria: '사진을 글자 링크로 되돌리기', run: () => {
      if (view.isDestroyed) return;
      let spot = null;
      view.state.doc.descendants((node, pos) => { if (!spot && node.type === N.image && node.attrs.src === made.src) spot = {from: pos, to: pos + node.nodeSize}; return !spot; });
      if (!spot) { showNote('사진이 이미 바뀌어서 되돌릴 수 없어요.'); return; }
      view.dispatch(view.state.tr.replaceWith(spot.from, spot.to, linkLine(url)).scrollIntoView());
      say('링크로 되돌렸어요.');
    }}]});
  }
  // PHOTO-넣기빠르게(S86-07, 노트): photos.instant — a picked photo shows at the cursor at once (a blob address of this device, 화면 메모리용일 뿐 저장되지 않는다),
  // is shrunk (photos.prepare) and sent behind, one request after another (the server saves a note's attachments only while they are still what it read), and
  // when it is up the same place quietly gets its drive:<id> (no undo step, no cursor or scroll move). A photo still on its way is left out of getValue();
  // the opener waits for photosSettled() before it saves. A photo that fails stays with [다시 올리기]; the text is kept.
  const localPhotos = new Map(); // blob address → {file, up (the shrunk file sent), failed, again(), paint() (the photo's view sets it)}
  let photoLeft = 0, photoWaiters = [];
  // 요청 3669 2단계: photos.parallel(노트 3) — 고른 차례대로 그만큼까지 함께 올린다(서버가 같은 노트의 겹친 첨부 저장을 다시 읽어 붙인다, PR 4069).
  // 값이 없으면 지금처럼 한 장씩(그 화면의 올리기가 겹치면 안 되는 곳 — 일기는 제 줄이 한 장씩 보낸다).
  const photoPool = {n: 0, wait: []};
  const photoMax = () => Math.max(1, Math.min(3, Math.floor(Number(photos.parallel)) || 1));
  const photoTurn = run => new Promise(resolve => {
    const go = () => { photoPool.n++; resolve(Promise.resolve().then(run).finally(() => { photoPool.n--; photoPool.wait.shift()?.(); })); };
    if (photoPool.n < photoMax() && !photoPool.wait.length) go(); else photoPool.wait.push(go);
  });
  const photoDone = () => { if (!photoLeft) { const w = photoWaiters; photoWaiters = []; for (const f of w) f(); } };
  const stopLocalWatch = watchUploads(() => { for (const info of localPhotos.values()) info.paint(); });
  const photosGoing = () => photoLeft > 0;
  const photosSettled = () => photoLeft ? new Promise(resolve => photoWaiters.push(resolve)) : Promise.resolve();
  let shrinkRoom = 2; const shrinkWait = [];
  const shrinkTurn = async fn => {
    if (shrinkRoom <= 0) await new Promise(resolve => shrinkWait.push(resolve));
    shrinkRoom--;
    try { return await fn(); } finally { shrinkRoom++; shrinkWait.shift()?.(); }
  };
  const findLocal = local => { let at = -1; view.state.doc.descendants((n, pos) => { if (at < 0 && n.type === N.image && n.attrs.src === local) at = pos; return at < 0; }); return at; };
  const swapLocal = (local, src) => {
    if (view.isDestroyed) return;
    const at = findLocal(local); if (at < 0) return;
    view.dispatch(view.state.tr.setNodeAttribute(at, 'src', src).setMeta('addToHistory', false));
  };
  const dropLocal = local => {
    if (view.isDestroyed) return;
    const at = findLocal(local); if (at < 0) return;
    view.dispatch(view.state.tr.delete(at, at + view.state.doc.nodeAt(at).nodeSize).setMeta('addToHistory', false));
  };
  // 고른 사진은 고른 순간 메모리로 읽어 둔다(S87-05): 폰 앱의 사진은 시스템 선택기가 잠깐 빌려 준 손잡이일 뿐이라, 앞 사진을 올리는 동안 기다리다가 읽으면
  // 손잡이가 끊겨 '파일을 읽지 못했어요'가 났다(runtime-client copyUploadFile). 한도(EAGER_BYTES) 안의 사진은 모두 바로 읽고, 못 읽은 사진은 그 자리에서 바로 실패로 보여 준다.
  const EAGER_BYTES = 120 * 1048576, READ_FAIL = '파일을 읽지 못했어요. 다른 사진을 선택해 주세요.';
  const holdBytes = async file => new File([await file.arrayBuffer()], file.name || 'photo', {type: file.type, lastModified: file.lastModified});
  const newToken = () => { const a = new Uint8Array(10); (globalThis.crypto || {getRandomValues: x => x.map(() => Math.random() * 256)}).getRandomValues(a); return Array.from(a, b => (b % 36).toString(36)).join('') + Date.now().toString(36); };
  const markUnreadable = info => {
    if (info.unreadable) return;
    info.unreadable = true; info.failed = true; info.again = null; info.paint();
    if (view.isDestroyed) return;
    upNote?.close(); upNote = announceDock({text: '사진을 읽지 못했어요', note: READ_FAIL, error: true, ms: 0});
  };
  function sendLocal(info) {
    photoLeft++;
    const run = async () => {
      try {
        if (info.hold) { try { info.file = await info.hold; } catch { markUnreadable(info); return; } finally { info.hold = null; } }
        if (info.unreadable) return;
        if (handedOver) { info.held = true; return; }
        if (!info.up) info.up = await shrinkTurn(() => (photos.prepare ? photos.prepare(info.file) : info.file)).catch(() => info.file);
        info.failed = false; info.paint();
        if (view.isDestroyed) return;
        if (handedOver) { info.held = true; return; } // 줄이는 사이 [저장]이 넘겨 받기로 했으면 시작하지 않는다
        // more = 이 사진 말고도 아직 안 끝난 사진이 있다. 함께 올릴 때(parallel)는 올린 뒤에 묻는 함수로 넘긴다 — 마지막에 끝난 한 장이 노트 다시 읽기·글자 읽기를 맡는다.
        info.flight = photos.add(info.up, {more: photoMax() > 1 ? () => photoLeft > 1 : photoLeft > 1});
        const made = await info.flight;
        info.done = true; info.src = made.src; info.flight = null; swapLocal(info.local, made.src); info.paint();
      } catch (e) {
        info.flight = null;
        if (view.isDestroyed || e?.code === 'session_changed') return;
        if (e?.code === 'upload_cancelled') { dropLocal(info.local); return; }
        info.failed = true; info.again = () => { if (!info.failed || info.unreadable || view.isDestroyed) return; info.failed = false; info.paint(); void sendLocal(info); }; info.paint();
        tellUpFailed(info.up, e, '사진', info.again);
      }
    };
    return photoTurn(run).finally(() => { photoLeft--; photoDone(); });
  }
  const makeItem = (file, used) => {
    const it = {file, local: URL.createObjectURL(file), token: newToken(), up: null, failed: false, done: false, again: null, hold: null, flight: null, unreadable: false, paint() {}};
    if (used.n + (file.size || 0) <= EAGER_BYTES) { used.n += file.size || 0; it.hold = holdBytes(file); it.hold.catch(() => markUnreadable(it)); }
    return it;
  };
  // 실패한 사진 자리(S87-05): [다시 올리기] = 읽지 못한 사진은 다른 사진을 골라 이 자리에 올리고, 그 밖의 실패는 같은 사진을 다시 올린다. [이 사진만 지우기] = 이 한 장만 지운다.
  function retryLocal(info) {
    if (info.unreadable) { pickOne(file => replaceLocal(info, file)); return; }
    info.again?.();
  }
  function replaceLocal(info, file) {
    if (view.isDestroyed) return;
    const at = findLocal(info.local); if (at < 0) return;
    let next; try { next = makeItem(file, {n: 0}); } catch { showNote('선택한 사진을 열지 못했어요. 다른 사진을 선택해 주세요.'); return; }
    localPhotos.delete(info.local); try { URL.revokeObjectURL(info.local); } catch { /* nothing to release */ }
    localPhotos.set(next.local, next);
    view.dispatch(view.state.tr.setNodeAttribute(at, 'src', next.local).setMeta('addToHistory', false));
    void sendLocal(next);
  }
  const pickOne = take => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.hidden = true;
    input.addEventListener('change', async () => {
      const chosen = [...input.files]; input.remove();
      const {pictures} = chosen.length ? await splitPictures(chosen) : {pictures: []};
      if (view.isDestroyed) return;
      if (!pictures.length) { if (chosen.length) showNote('선택한 파일을 사진으로 알아보지 못했어요. JPEG·PNG 같은 사진을 선택해 주세요.'); return; }
      take(pictures[0]);
    }, {once: true});
    input.addEventListener('cancel', () => input.remove(), {once: true});
    root.append(input); input.click();
  };
  async function photosInstant(pictures) {
    const items = [], used = {n: 0};
    for (const file of pictures) { try { items.push(makeItem(file, used)); } catch { /* the old way below */ } }
    if (items.length < pictures.length) { for (const it of items) URL.revokeObjectURL(it.local); return false; }
    for (const it of items) localPhotos.set(it.local, it);
    const nodes = items.map(it => N.image.create({src: it.local, alt: ''}));
    if (nodes.length === 1) insertBlock(nodes[0]);
    else for (let i = 0; i < nodes.length; i += PHOTO_ROW_MAX) { const part = nodes.slice(i, i + PHOTO_ROW_MAX); insertBlock(part.length === 1 ? part[0] : N.photo_row.create(null, part)); }
    // Shrinking starts for every photo at once (two at a time); sending is one after another, in the order they were picked
    // (the server keeps a note's attachments one request at a time) — a photo that fails or cannot be read never holds the next one back.
    for (const it of items) void sendLocal(it);
    return true;
  }
  async function photosIn(pictures) {
    const room = (photos.max || 40) - photoCount();
    if (pictures.length > room) { showNote(`사진은 한 페이지에 ${photos.max || 40}장까지 넣을 수 있어요.`); if (room <= 0) return; pictures.length = room; }
    if (photos.instant && await photosInstant(pictures)) { say(`사진 ${pictures.length}장을 넣었어요. 올리는 중이에요.`); return; }
    // S52-05 A: several photos go in side by side without asking (no [나란히]/[한 장씩] question); one photo goes in on its own.
    const layout = pictures.length > 1 ? 'row' : 'single';
    const made = [];
    let failed = null, unread = 0;
    // 고른 순간 메모리로 읽어 둔다(S87-05, 위 photosInstant와 같은 까닭): 앞 사진을 올리는 동안 기다린 사진의 손잡이가 끊겨 '파일을 읽지 못했어요'가 나지 않게.
    const used = {n: 0}, held = pictures.map(file => { if (used.n + (file.size || 0) > EAGER_BYTES) return Promise.resolve(file); used.n += file.size || 0; const p = holdBytes(file); p.catch(() => {}); return p; });
    try {
      for (let at = 0; at < pictures.length; at++) {
        let file; try { file = await held[at]; } catch { unread++; continue; } // 못 읽은 사진은 건너뛰고 다음 사진을 올린다(끝에 한 번 알린다)
        say(`사진 올리는 중… (${made.length + 1}/${pictures.length})`);
        uploadStarts(file, true);
        let src;
        try { ({src} = await photos.add(file)); }
        catch (e) {
          if (e?.code === 'upload_cancelled') continue; // ✕: 이 사진만 넣지 않고 다음 사진으로
          failed = file;
          throw e;
        } finally { uploadEnds(file); }
        if (view.isDestroyed) return;
        made.push(N.image.create({src, alt: ''}));
        if (layout === 'single') insertBlock(made.at(-1));
      }
      say(`사진 ${made.length}장을 넣었어요.${typeof photos.note === 'string' ? photos.note : photos.url && !files ? ' 저장해야 받는 사람에게 보여요.' : ''}`);
    } catch (e) {
      say(''); tellUpFailed(failed, e, '사진', filesFrom);
    }
    if (unread && !view.isDestroyed) { upNote?.close(); upNote = announceDock({text: `사진 ${unread}장을 읽지 못했어요`, note: READ_FAIL, error: true, ms: 0}); }
    // 나란히: the photos that went up, in rows of PHOTO_ROW_MAX (one left over is a photo of its own).
    if (layout === 'row' && made.length && !view.isDestroyed) {
      for (let i = 0; i < made.length; i += PHOTO_ROW_MAX) {
        const part = made.slice(i, i + PHOTO_ROW_MAX);
        insertBlock(part.length === 1 ? part[0] : N.photo_row.create(null, part));
      }
    }
  }
  async function filesIn(list) {
    let done = 0, failed = null;
    try {
      for (const file of list) {
        say(`파일 올리는 중… (${done + 1}/${list.length})`);
        uploadStarts(file, false);
        let made;
        try { made = await files.add(file); }
        catch (e) {
          if (e?.code === 'upload_cancelled') continue;
          failed = file;
          throw e;
        } finally { uploadEnds(file); }
        if (view.isDestroyed) return;
        insertBlock(N.file.create({src: made.src, name: String(made.name || file.name || '').slice(0, LIMITS.alt), size: made.size > 0 ? made.size : (file.size || null)}));
        done++;
      }
      say(`파일 ${done}개를 넣었어요.`);
    } catch (e) {
      say(''); tellUpFailed(failed, e, '파일', filesIn);
    }
  }
  const pickFrom = (accept, take) => {
    const input = document.createElement('input');
    input.type = 'file'; if (accept) input.accept = accept; input.multiple = true; input.hidden = true;
    input.addEventListener('change', () => { const chosen = [...input.files]; input.remove(); void take(chosen); }, {once: true});
    input.addEventListener('cancel', () => input.remove(), {once: true});
    root.append(input); input.click();
  };
  const pickPhotos = () => pickFrom('image/*', async chosen => {
    const {pictures} = await splitPictures(chosen);
    if (view.isDestroyed) return;
    if (!pictures.length) { if (chosen.length) showNote('선택한 파일을 사진으로 알아보지 못했어요. JPEG·PNG 같은 사진을 선택해 주세요.'); return; }
    return filesFrom(pictures);
  });
  // 일기 사진 넣기(시안 C): the opener may offer photos it already holds (photos.existing() → [{src}], photos.choose(list, button) → 'new' | null).
  // 'new' = upload a new one; a held photo is put in by the opener itself through insertPhoto (the one door), so it can keep its own books.
  const photoAction = () => {
    const list = photos?.choose ? photos.existing?.() || [] : [];
    if (!list.length) { void pickPhotos(); return; }
    const at = buttons.gInsert?.isConnected && !buttons.gInsert.hidden ? buttons.gInsert : buttons.photo;
    void Promise.resolve(photos.choose(list, at)).then(choice => {
      if (view.isDestroyed || !choice) return;
      if (choice === 'new') void pickPhotos();
    }).catch(() => {});
  };
  // One door for a photo already stored (no upload): the same image block the upload path makes.
  // end: 커서가 아직 글 안에 없을 때(수정을 막 열었다 등) 글 맨 끝에 넣는다 — 없으면 커서 자리에 넣는다.
  const insertPhotoNode = (src, {end = false} = {}) => {
    if (view.isDestroyed || !photos || !String(src || '')) return false;
    if (end) { const doc = view.state.doc; view.dispatch(view.state.tr.setSelection(pm.TextSelection.near(doc.resolve(doc.content.size), -1))); }
    view.focus(); insertBlock(N.image.create({src: String(src), alt: ''})); return true;
  };
  const pickFiles = () => pickFrom('', chosen => files ? filesIn(chosen) : chosen.length && onFiles?.(chosen));
  // S69-98 NOTE-에버노트 ⑥ [문서 스캔]: the phone's camera (a PC picks a picture) → doc-scan.js straightens and brightens it → the same [사진] path.
  const pickScan = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.setAttribute('capture', 'environment'); input.hidden = true;
    input.addEventListener('change', async () => {
      const chosen = input.files?.[0]; input.remove();
      if (!chosen || view.isDestroyed) return;
      // Where the picture goes: the cursor as it was before the scan window took the focus (closing it puts the focus back on the text).
      const at = view.state.selection.from;
      const {pictures} = await splitPictures([chosen]);
      if (!pictures.length) { showNote('사진으로 알아보지 못했어요. 종이를 사진으로 찍어 주세요.'); return; }
      let made;
      try { made = await (await import('./doc-scan.js')).openDocScan(pictures[0]); } catch { made = {error: '스캔 창을 열지 못했어요. 다시 눌러 주세요.'}; }
      if (view.isDestroyed || !made) return;
      if (made.error) { showNote(made.error); return; }
      view.focus();
      return filesFrom([made], Math.min(at, view.state.doc.content.size));
    }, {once: true});
    input.addEventListener('cancel', () => input.remove(), {once: true});
    root.append(input); input.click();
  };

  // ── 사진 나란히 ──
  // The photo chosen now: {node, pos, row: {node, pos} | null}, or null.
  function chosenPhoto(st = view.state) {
    const sel = st.selection;
    if (!(sel instanceof pm.NodeSelection) || sel.node.type !== N.image) return null;
    return photoAt(st, sel.from);
  }
  // The photo at pos (any photo, chosen or not): {node, pos, row}, or null.
  function photoAt(st, pos) {
    const node = st.doc.nodeAt(pos);
    if (!node || node.type !== N.image) return null;
    const $p = st.doc.resolve(pos);
    const row = $p.parent.type === N.photo_row ? {node: $p.parent, pos: $p.before()} : null;
    return {node, pos, row};
  }
  // Chooses the photo at pos (the one the menu points at), so the photo functions below work on it.
  function pickPhoto(pos) {
    const st = view.state;
    if (!photoAt(st, pos)) return;
    const sel = st.selection;
    if (sel instanceof pm.NodeSelection && sel.from === pos) return;
    view.dispatch(st.tr.setSelection(pm.NodeSelection.create(st.doc, pos)));
  }
  // The photo or row right before (dir -1) or after (+1) the block at pos..end, in the same parent.
  function photoNeighbour(doc, pos, end, dir) {
    const $p = doc.resolve(dir < 0 ? pos : end), other = dir < 0 ? $p.nodeBefore : $p.nodeAfter;
    if (!other) return null;
    if (other.type === N.image) return {node: other, pos: dir < 0 ? pos - other.nodeSize : end};
    if (other.type === N.photo_row && other.childCount < PHOTO_ROW_MAX) return {node: other, pos: dir < 0 ? pos - other.nodeSize : end};
    return null;
  }
  // Puts photo (a node) beside the photo or row at target ({node, pos}), on its left (side -1) or right (+1). Returns the tr.
  function joinInto(tr, target, photo, side, before = null) {
    if (target.node.type === N.image) {
      const bare = photo.attrs.row == null ? photo : photo.type.create({...photo.attrs, row: null});
      const pair = side < 0 ? [bare, target.node] : [target.node, bare];
      return tr.replaceWith(target.pos, target.pos + target.node.nodeSize, N.photo_row.create(null, pair));
    }
    // 위아래로 붙인 묶음에 옆으로 끼우면 옆 사진과 같은 줄에 들어간다(줄 번호를 이어 받는다). 한 줄 묶음엔 줄 번호가 없다.
    const ref = before !== null ? target.node.child(before) : side < 0 ? target.node.firstChild : target.node.lastChild;
    const want = ref && typeof ref.attrs.row === 'number' ? ref.attrs.row : null;
    if (photo.attrs.row !== want) photo = photo.type.create({...photo.attrs, row: want});
    // A row: at its start or end, or next to one photo in it (before: that photo's index).
    const at = before !== null ? target.pos + 1 + offsetOf(target.node, before + (side > 0 ? 1 : 0)) : side < 0 ? target.pos + 1 : target.pos + target.node.nodeSize - 1;
    return tr.insert(at, photo);
  }
  const offsetOf = (node, index) => { let off = 0; for (let i = 0; i < index && i < node.childCount; i++) off += node.child(i).nodeSize; return off; };
  function canJoin(st, picked = null) {
    const c = picked || chosenPhoto(st);
    if (!c || c.row) return false;
    return !!(photoNeighbour(st.doc, c.pos, c.pos + c.node.nodeSize, -1) || photoNeighbour(st.doc, c.pos, c.pos + c.node.nodeSize, 1));
  }
  function joinPhoto() {
    const st = view.state, c = chosenPhoto(st);
    if (!c || c.row) return;
    const end = c.pos + c.node.nodeSize;
    const before = photoNeighbour(st.doc, c.pos, end, -1), after = before ? null : photoNeighbour(st.doc, c.pos, end, 1);
    const target = before || after;
    if (!target) { showNote('바로 위나 아래에 사진이 있어야 나란히 놓을 수 있어요.'); return; }
    // 대상 사진(줄이면 붙는 쪽 끝 사진)의 크기에 맞춘다(요청 3701, movePhoto와 같은 규칙).
    const ref = target.node.type === N.image ? target.node : before ? target.node.lastChild : target.node.firstChild;
    const refPos = target.node.type === N.image ? target.pos : before ? target.pos + target.node.nodeSize - 1 - ref.nodeSize : target.pos + 1;
    const want = joinWidth(refPos, ref), side = before ? 1 : -1;
    const tr = st.tr.delete(c.pos, end);
    const mapped = {node: target.node, pos: tr.mapping.map(target.pos)};
    joinInto(tr, mapped, c.node, side);
    const rn = tr.doc.nodeAt(mapped.pos);
    if (rn && rn.type === N.photo_row) sizeJoined(tr, mapped.pos, side > 0 ? rn.childCount - 1 : 0, side, want);
    view.dispatch(pm.closeHistory(tr).scrollIntoView());
    say('사진을 나란히 놓았어요.');
  }
  function apartPhoto() {
    const st = view.state, c = chosenPhoto(st);
    if (!c || !c.row) return;
    const rowEnd = c.row.pos + c.row.node.nodeSize;
    const tr = st.tr.insert(rowEnd, c.node).delete(c.pos, c.pos + c.node.nodeSize);
    const at = tr.mapping.map(rowEnd, 1) - c.node.nodeSize;
    try { tr.setSelection(pm.NodeSelection.create(tr.doc, Math.max(0, at))); } catch { /* the plugin may unwrap the row */ }
    view.dispatch(tr.scrollIntoView());
    say('사진을 따로 놓았어요.');
  }
  // NOTE-사진자르기: 블록 메뉴 [자르기] → note-image-crop.js(창은 늦게 불러온다). 적용하면 잘린 새 사진을 노트의 기존 [사진] 길(photos.add)로 올리고,
  // 본문의 그 사진 마디(src만)를 새 파일로 바꾼다 — 문서 한 번(↶ 한 번에 이전 모습). 크기·정렬·설명은 그대로, 원본 첨부는 남는다.
  async function cropPhoto() {
    const c = chosenPhoto(), src = c?.node.attrs.src;
    if (!c || !src || !photos?.crop) return;
    let applied = false;
    try {
      const {openImageCrop} = await import('./note-image-crop.js');
      applied = await openImageCrop({
        trigger: view.dom,
        load: () => photos.url(src),
        name: photos.nameOf?.(src) || '',
        commit: async file => {
          let made;
          try { made = await photos.add(file); } catch (error) { return String(error?.message || '') || '사진을 올리지 못했어요. 잠시 뒤 다시 눌러 주세요.'; }
          if (view.isDestroyed || !made?.src) return '사진을 올리지 못했어요. 잠시 뒤 다시 눌러 주세요.';
          let at = -1;
          const here = view.state.doc.nodeAt(c.pos);
          if (here && here.type === N.image && here.attrs.src === src) at = c.pos;
          else view.state.doc.descendants((n, p) => { if (at < 0 && n.type === N.image && n.attrs.src === src) at = p; return at < 0; });
          if (at < 0) return '그 사진이 본문에서 없어져 자르기를 적용하지 못했어요.';
          const node = view.state.doc.nodeAt(at);
          const tr = view.state.tr.setNodeMarkup(at, null, {...node.attrs, src: made.src, posx: null, posy: null, whole: null, zoom: null}); // 잘린 새 사진이라 보이는 부분·전체 보이기·칸 자르기는 처음으로
          try { tr.setSelection(pm.NodeSelection.create(tr.doc, at)); } catch { /* 선택은 그대로 */ }
          view.dispatch(tr);
          return true;
        },
      });
    } catch { showNote('자르기 창을 열지 못했어요. 다시 눌러 주세요.'); return; }
    if (!view.isDestroyed) { view.focus(); if (applied) say('사진을 잘랐어요. 되돌리기(↶)로 이전 모습으로 돌아가요.'); }
  }
  // NOTE-사진위치(이슈 3703): 4:3 칸에 잘려 보이는 사진의 '보이는 부분'(posx·posy, 0~100%)과 '전체 보이기'(whole = 가로÷세로 × 1000). 둘 다 사진 마디 속성이라 노트 내용에 저장된다(새 저장소 없음).
  // 4:3 칸에 맞춰 자르는 곳: 줄 안·위아래 묶음 안·사진 옆 글. 혼자 놓인 사진은 자르지 않아 해당 없다.
  const canLook = c => !!c && !!c.node.attrs.src && (!!c.row || !!c.node.attrs.wrap);
  // 칸에 맞춰 자르기(NOTE-사진칸자르기, 이슈 3663): 4:3 칸에 잘려 보이는 사진(canLook)을 칸 비율 창에서 끌어 옮기고 확대·축소해, 자른 자리(배율 zoom·보이는 부분 posx·posy)만
  // 사진 마디 속성으로 노트 내용에 저장한다(새 파일·새 저장소 없음, 원본 사진 그대로 — 다시 열면 저장한 자리에서 시작, [처음으로]로 꽉 참·가운데). 문서 한 번(↶ 한 번에 이전 모습).
  // 전체 보이기를 켠 사진도 열 수 있고, 적용하면 전체 보이기가 꺼진다(칸에 맞춰 자른 모양이 된다).
  const canFrame = c => canLook(c) && !!(photos || pictures)?.url;
  async function frameCrop(pos) {
    endPosMode();
    const c = photoAt(view.state, pos), src = c?.node.attrs.src;
    if (!canFrame(c)) return;
    const fig = view.nodeDOM(c.pos);
    let saved = null;
    try {
      const {openFrameCrop} = await import('./note-image-crop.js');
      saved = await openFrameCrop({trigger: fig && fig.nodeType === 1 ? fig : view.dom, load: () => (photos || pictures).url(src), start: c.node.attrs});
    } catch { showNote('자르기 창을 열지 못했어요. 다시 눌러 주세요.'); return; }
    if (view.isDestroyed) return;
    view.focus();
    if (!saved) return;
    // 창이 열린 동안 문서가 바뀌었을 수 있다: 같은 자리의 같은 사진이 아니면 같은 사진을 찾아 적용한다.
    let at = -1;
    const here = view.state.doc.nodeAt(c.pos);
    if (here && here.type === N.image && here.attrs.src === src) at = c.pos;
    else view.state.doc.descendants((n, p) => { if (at < 0 && n.type === N.image && n.attrs.src === src) at = p; return at < 0; });
    const node = at < 0 ? null : view.state.doc.nodeAt(at);
    if (!node) { showNote('그 사진이 본문에서 없어져 자르기를 적용하지 못했어요.'); return; }
    const tr = view.state.tr.setNodeMarkup(at, null, {...node.attrs, zoom: saved.zoom, posx: saved.posx, posy: saved.posy, whole: null});
    try { tr.setSelection(pm.NodeSelection.create(tr.doc, at)); } catch { /* 선택은 그대로 */ }
    view.dispatch(pm.closeHistory(tr));
    say('사진을 칸에 맞춰 잘랐어요. 원본은 그대로예요.');
  }
  const shownImage = pos => { const fig = view.nodeDOM(pos), img = fig && fig.nodeType === 1 ? fig.querySelector('img.ed-photo-img') : null; return img && img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null; };
  // 공유 미리보기 사진(요청 3666): 글 전체에서 한 장만 표시한다. 고른 사진이 이미 표시면 해제(기본 = 글 첫 사진으로 돌아감). 노트 내용(서버)에 저장된다.
  function toggleCover(pos) {
    const node = view.state.doc.nodeAt(pos);
    if (!node || node.type !== N.image || !node.attrs.src) return;
    const turnOn = node.attrs.cover !== true, tr = view.state.tr;
    view.state.doc.descendants((n, p) => { if (n.type === N.image && n.attrs.cover && p !== pos) tr.setNodeAttribute(p, 'cover', null); });
    tr.setNodeAttribute(pos, 'cover', turnOn ? true : null);
    view.dispatch(pm.closeHistory(tr));
    say(turnOn ? '이 사진이 공유 링크 미리보기에 나와요.' : '공유 링크 미리보기는 글 첫 사진으로 돌아가요.');
  }
  function toggleWhole(c) {
    if (!canLook(c)) return;
    const tr = view.state.tr;
    if (typeof c.node.attrs.whole === 'number') { tr.setNodeAttribute(c.pos, 'whole', null); view.dispatch(tr); return; }
    const img = shownImage(c.pos); if (!img) return;
    const ar = Math.max(PHOTO_WHOLE_MIN, Math.min(PHOTO_WHOLE_MAX, Math.round(img.naturalWidth / img.naturalHeight * 1000)));
    // 줄 안 사진의 높이는 저장된 폭의 3/4로 정해지므로(ed-doc.css), 켜기 전에 줄 사진 폭을 지금 보이는 대로 먼저 저장해 높이가 줄 안에서 맞게 한다(위아래 묶음은 칸이 정함).
    if (c.row && !isStackRow(c.row.node)) {
      let off = c.row.pos + 1;
      c.row.node.forEach(q => {
        if (q.type === N.image && !q.attrs.width) {
          const fig = view.nodeDOM(off), w = fig && fig.nodeType === 1 ? Math.round(fig.getBoundingClientRect().width) : 0;
          if (w > 0) tr.setNodeAttribute(off, 'width', Math.max(PHOTO_W_MIN, Math.min(PHOTO_W_MAX, w)));
        }
        off += q.nodeSize;
      });
    }
    tr.setNodeAttribute(c.pos, 'whole', ar);
    if (c.node.attrs.zoom != null) tr.setNodeAttribute(c.pos, 'zoom', null); // 잘리지 않게 보이면 칸 자르기 배율은 뜻이 없다(저장 때도 버린다)
    view.dispatch(tr);
  }
  // 보이는 부분 옮기기: 켜면 그 사진을 위·아래·옆으로 끌어(손가락도) 보여 줄 쪽을 정한다. 화살표 키로도, Enter·Esc·[완료]·다른 곳을 누르면 끝. 끌고 놓을 때 한 번 저장.
  let posMode = null;
  const endPosMode = () => { const m = posMode; posMode = null; m?.end(); };
  function startPosMode(c) {
    endPosMode();
    if (!canLook(c) || typeof c.node.attrs.whole === 'number') return;
    const fig = view.nodeDOM(c.pos), img = fig && fig.nodeType === 1 ? fig.querySelector('img.ed-photo-img') : null;
    if (!img) return;
    const wasDraggable = fig.draggable;
    fig.draggable = false; fig.classList.add('ed-pos-mode');
    const done = document.createElement('button');
    done.type = 'button'; done.className = 'ed-pos-done'; done.textContent = '완료'; done.setAttribute('aria-label', '보이는 부분 옮기기 끝내기');
    done.addEventListener('mousedown', e => e.preventDefault());
    done.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); endPosMode(); view.focus(); });
    fig.append(done);
    const here = () => { let at = -1; view.state.doc.descendants((n, p) => { if (at < 0 && n.type === N.image && view.nodeDOM(p) === fig) at = p; return at < 0; }); return at; };
    const cur = () => { const a = view.state.doc.nodeAt(here())?.attrs || {}; return [typeof a.posx === 'number' ? a.posx : 50, typeof a.posy === 'number' ? a.posy : 50]; };
    const clamp = v => Math.max(0, Math.min(100, Math.round(v)));
    const commit = (x, y) => {
      const at = here(), n = at < 0 ? null : view.state.doc.nodeAt(at); if (!n) return;
      const px = clamp(x), py = clamp(y), [ox, oy] = cur();
      if (px === ox && py === oy) return;
      view.dispatch(view.state.tr.setNodeMarkup(at, null, {...n.attrs, posx: px === 50 ? null : px, posy: py === 50 ? null : py}));
    };
    // 칸에 맞춰 자른(cover) 사진이 칸 밖으로 넘치는 길이 = 끌 수 있는 거리. 넘치지 않는 쪽은 끌어도 그대로.
    // 칸에 맞춰 자른(이슈 3663) 사진은 배율(zoom)만큼 더 넘친다. 칸 크기는 변환 전 크기(offsetWidth·offsetHeight)로 잰다.
    const overflow = () => {
      const bw = img.offsetWidth, bh = img.offsetHeight, a = view.state.doc.nodeAt(here())?.attrs || {};
      const z = typeof a.zoom === 'number' && a.zoom > 100 ? a.zoom / 100 : 1, sc = Math.max(bw / img.naturalWidth, bh / img.naturalHeight) * z;
      return [Math.max(0, img.naturalWidth * sc - bw), Math.max(0, img.naturalHeight * sc - bh)];
    };
    let drag = null;
    const down = e => {
      if (e.button != null && e.button > 0) return;
      e.preventDefault(); e.stopPropagation();
      const [x, y] = cur();
      drag = {id: e.pointerId, sx: e.clientX, sy: e.clientY, x, y, nx: x, ny: y, ov: overflow()};
      try { img.setPointerCapture(e.pointerId); } catch { /* 캡처 없이도 움직임은 받는다 */ }
      fig.classList.add('is-moving');
    };
    const move = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const [ox, oy] = drag.ov;
      drag.nx = clamp(ox > 1 ? drag.x - (e.clientX - drag.sx) / ox * 100 : drag.x);
      drag.ny = clamp(oy > 1 ? drag.y - (e.clientY - drag.sy) / oy * 100 : drag.y);
      fig.style.setProperty('--ed-pos-x', drag.nx + '%'); fig.style.setProperty('--ed-pos-y', drag.ny + '%');
    };
    const up = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null; fig.classList.remove('is-moving');
      try { img.releasePointerCapture(e.pointerId); } catch { /* 이미 놓임 */ }
      if (e.type === 'pointercancel') { fig.style.setProperty('--ed-pos-x', d.x + '%'); fig.style.setProperty('--ed-pos-y', d.y + '%'); return; }
      commit(d.nx, d.ny);
    };
    const key = e => {
      if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); endPosMode(); view.focus(); return; }
      const step = {ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5]}[e.key];
      if (!step) return;
      e.preventDefault(); e.stopPropagation();
      const [x, y] = cur(); commit(x + step[0], y + step[1]);
    };
    const outside = e => { if (!fig.contains(e.target)) endPosMode(); };
    img.addEventListener('pointerdown', down); img.addEventListener('pointermove', move); img.addEventListener('pointerup', up); img.addEventListener('pointercancel', up);
    img.addEventListener('dragstart', e => e.preventDefault());
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', outside, true);
    posMode = {end() {
      img.removeEventListener('pointerdown', down); img.removeEventListener('pointermove', move); img.removeEventListener('pointerup', up); img.removeEventListener('pointercancel', up);
      document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', outside, true);
      fig.classList.remove('ed-pos-mode', 'is-moving'); done.remove(); fig.draggable = wasDraggable;
    }};
    say('사진을 끌어 보이는 부분을 옮겨요. 끝내려면 [완료]를 누르세요.');
  }
  // 사진 붙이기(노트 ②): the room one line of photos has (the editor's text width), for fitRowWidths.
  function rowRoom() {
    const cs = getComputedStyle(view.dom);
    return Math.floor(view.dom.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0));
  }
  // Is the row (or photo) at targetPos full for the photo at srcPos? (A photo of the same row only changes places.)
  function rowFull(targetPos, srcPos) {
    const doc = view.state.doc, $t = doc.resolve(targetPos);
    return $t.parent.type === N.photo_row && $t.parent.childCount >= PHOTO_ROW_MAX && $t.parent !== doc.resolve(srcPos).parent;
  }
  // 옆에 붙이기 ③(요청 3701): 붙인 사진은 붙을 대상 사진의 크기에 맞춘다 — 놓는 순간 한 번에, 같은 문서 한 번(↶ 한 번에 붙이기와 함께 취소).
  // 줄 안 사진은 모두 같은 4:3 칸이라 폭이 같으면 높이도 같다(우하단 동그라미 photoResizeHandle이 줄을 같은 폭으로 맞추는 것과 같은 결과, setRowWidth 하나).
  // 대상의 크기 = 저장된 폭, 없으면 붙기 전 화면에 보이던 폭.
  function joinWidth(pos, node) {
    if (node.attrs.width) return node.attrs.width;
    const fig = view.nodeDOM(pos), shown = fig && fig.nodeType === 1 ? fig.querySelector('img.ed-photo-img') || fig : null;
    const w = shown ? Math.round(shown.getBoundingClientRect().width) : 0;
    return w > 0 ? Math.max(PHOTO_W_MIN, Math.min(PHOTO_W_MAX, w)) : 0;
  }
  // 줄(row, 문서 위치 rowPos)의 사진 가운데 pick(index, 마디)가 true인 것의 폭을 width로(이미 같으면 그대로).
  function setRowWidth(tr, rowPos, row, width, pick = () => true) {
    let off = rowPos + 1;
    row.forEach((q, _o, i) => { if (q.type === N.image && pick(i, q) && q.attrs.width !== width) tr.setNodeAttribute(off, 'width', width); off += q.nodeSize; });
  }
  // 붙인 뒤 줄 다듬기: 붙인 사진(srcIndex)을 대상 크기(want)로, 폭이 없던 대상도 같은 폭으로 적은 뒤, 한 줄에 다 들어가게 줄여 저장한다(fitRowWidths).
  // 위아래 묶음 줄은 칸 크기가 정하므로 폭을 건드리지 않는다.
  function sizeJoined(tr, rowPos, srcIndex, side, want) {
    let rn = tr.doc.nodeAt(rowPos);
    if (!rn || rn.type !== N.photo_row || isStackRow(rn)) return;
    const tgtIndex = side > 0 ? srcIndex - 1 : srcIndex + 1;
    if (want > 0) { setRowWidth(tr, rowPos, rn, want, (i, q) => i === srcIndex || (i === tgtIndex && !q.attrs.width)); rn = tr.doc.nodeAt(rowPos); }
    const ws = []; rn.forEach(q => ws.push(q.attrs.width || 0));
    const fit = fitRowWidths(ws, rowRoom(), 4);
    let off = rowPos + 1;
    rn.forEach((q, _o, i) => { if (fit[i] !== ws[i]) tr.setNodeAttribute(off, 'width', fit[i]); off += q.nodeSize; });
  }
  // One move of the photo at srcPos, as one undo step. dest: {join: {pos, side}} beside the photo at pos (left -1, right +1; a photo of a row
  // joins that row), {gap: n} a line of its own at the top-level gap n (a photo taken out of a row; false for a photo that is already a line,
  // which the block move handles), {full: true} only says the row is full. Photos that no longer fit one line are narrowed together and saved.
  function movePhoto(srcPos, dest) {
    const st = view.state, src = st.doc.nodeAt(srcPos);
    if (!src || src.type !== N.image) return false;
    if (dest.full) { showNote(`한 줄에는 사진 ${PHOTO_ROW_MAX}장까지 놓을 수 있어요.`); return true; }
    const srcEnd = srcPos + src.nodeSize, $s = st.doc.resolve(srcPos), inRowNow = $s.parent.type === N.photo_row;
    if (dest.at != null) {
      // dest.at = 놓을 틈의 문서 자리(ed-blocks gapPos — 문서 맨 바깥이나 접기 안).
      if (!inRowNow) return false;
      const tr = st.tr.delete(srcPos, srcEnd), ins = tr.mapping.map(dest.at);
      tr.insert(ins, src);
      try { tr.setSelection(pm.NodeSelection.create(tr.doc, ins)); } catch { /* the row plugin may move things */ }
      view.dispatch(pm.closeHistory(tr).scrollIntoView()); // 한 동작 = ↶ 한 번(바로 앞 동작과 합쳐지지 않게)
      say('사진을 따로 놓았어요.');
      return true;
    }
    const {pos, side, vert} = dest.join, target = st.doc.nodeAt(pos);
    if (!target || target.type !== N.image || pos === srcPos) return false;
    if (rowFull(pos, srcPos)) { showNote(`한 줄에는 사진 ${PHOTO_ROW_MAX}장까지 놓을 수 있어요.`); return true; }
    if (vert) return stackPhoto(st, srcPos, src, pos, vert);
    const $t = st.doc.resolve(pos), inRow = $t.parent.type === N.photo_row;
    const want = joinWidth(pos, target); // 붙기 전 대상 사진의 보이는 크기(붙인 뒤에는 줄 모양으로 바뀌어 잴 수 없다)
    const tr = st.tr.delete(srcPos, srcEnd), mapped = tr.mapping.map(pos);
    let rowPos, srcIndex;
    if (inRow) {
      const $r = tr.doc.resolve(mapped), row = {node: $r.parent, pos: $r.before()};
      joinInto(tr, row, src, side, $r.index());
      rowPos = row.pos; srcIndex = $r.index() + (side > 0 ? 1 : 0);
    } else {
      joinInto(tr, {node: target, pos: mapped}, src, side);
      rowPos = mapped; srcIndex = side < 0 ? 0 : 1;
    }
    sizeJoined(tr, rowPos, srcIndex, side, want);
    const rn = tr.doc.nodeAt(rowPos);
    if (rn && rn.type === N.photo_row) {
      try { tr.setSelection(pm.NodeSelection.create(tr.doc, rowPos + 1 + offsetOf(rn, srcIndex))); } catch { /* keep the cursor */ }
    }
    view.dispatch(pm.closeHistory(tr).scrollIntoView());
    say('사진을 나란히 놓았어요.');
    return true;
  }
  // 위아래 붙임(S87-03): 사진(srcPos)을 pos의 사진 위(vert -1)·아래(+1)에 붙인다 — 그 사진이 있는 줄 바로 위·아래에 새 줄 하나가 생긴다.
  // 홀로 있던 사진·한 줄 묶음은 위아래 묶음이 되고(줄 번호가 생김), 한 번에 ↶ 한 번.
  function stackPhoto(st, srcPos, src, pos, vert) {
    const target = st.doc.nodeAt(pos), $t = st.doc.resolve(pos);
    const tr = st.tr.delete(srcPos, srcPos + src.nodeSize), mapped = tr.mapping.map(pos);
    let selAt;
    if ($t.parent.type !== N.photo_row) {
      const row = n => (r => n.type.create({...n.attrs, row: r}));
      const pair = vert < 0 ? [row(src)(0), row(target)(1)] : [row(target)(0), row(src)(1)];
      tr.replaceWith(mapped, mapped + target.nodeSize, N.photo_row.create(null, pair));
      selAt = mapped + 1 + (vert < 0 ? 0 : pair[0].nodeSize);
    } else {
      const $r = tr.doc.resolve(mapped), group = $r.parent, start = $r.before(), ti = $r.index();
      const rows = stackRowsOf(group), lineOf = i => (rows[i] === null ? 0 : rows[i]), line = lineOf(ti);
      let at = vert < 0 ? 0 : group.childCount;
      for (let i = 0; i < group.childCount; i++) {
        if (vert < 0 && lineOf(i) === line) { at = i; break; }
        if (vert > 0 && lineOf(i) === line) at = i + 1;
      }
      const ins = start + 1 + offsetOf(group, at), srcRow = vert > 0 ? line + 1 : line;
      tr.insert(ins, src.type.create({...src.attrs, row: srcRow}));
      let off = start + 1;
      group.forEach((q, _o, i) => {
        const l = lineOf(i), want = (vert > 0 ? l > line : l >= line) ? l + 1 : l;
        if (q.attrs.row !== want) tr.setNodeAttribute(off + (i >= at ? src.nodeSize : 0), 'row', want);
        off += q.nodeSize;
      });
      selAt = ins;
    }
    try { tr.setSelection(pm.NodeSelection.create(tr.doc, selAt)); } catch { /* keep the cursor */ }
    view.dispatch(pm.closeHistory(tr).scrollIntoView());
    say('사진을 위아래로 붙였어요.');
    return true;
  }
  // A photo of this text dropped on another photo (the browser's own drag): beside it, on the half it was dropped on. Anything else drops as before.
  function dropBeside(v, event, slice) {
    const only = slice.content.childCount === 1 && slice.content.firstChild;
    const sel = v.dragging?.node || v.state.selection;
    if (!only || only.type !== N.image || !(sel instanceof pm.NodeSelection) || sel.node.type !== N.image) return false;
    // 끄는 동안 보인 놓을 자리 표시(ed-blocks aimAt)가 가리킨 자리로 옮긴다 — 표시와 결과가 같다(요청 3699). 표시 부품이 없는 편집기만 아래 옛 반쪽 규칙.
    if (blockPart?.dropNativePhoto) { event.preventDefault(); return blockPart.dropNativePhoto(event.clientX, event.clientY); }
    const fig = event.target?.closest?.('.ed-photo');
    if (!fig || !v.dom.contains(fig)) return false;
    let pos;
    try { pos = v.posAtDOM(fig, 0); } catch { return false; }
    const node = v.state.doc.nodeAt(pos);
    if (!node || node.type !== N.image || pos === sel.from) return false;
    const r = fig.getBoundingClientRect(), side = event.clientX < r.left + r.width / 2 ? -1 : 1;
    event.preventDefault();
    return movePhoto(sel.from, {join: {pos, side}});
  }

  const RUN = {
    strong: () => pm.toggleMark(M.strong)(view.state, view.dispatch),
    em: () => pm.toggleMark(M.em)(view.state, view.dispatch),
    underline: () => pm.toggleMark(M.underline)(view.state, view.dispatch),
    strike: () => pm.toggleMark(M.strike)(view.state, view.dispatch),
    quote: toggleQuote,
    rule: () => insertBlock(N.horizontal_rule.create()),
    // NOTE-칸세로선(요청 3681): 세로 구분선 = 좌우 칸 둘 + 가운데 선(낱개 세로선은 옛 글에만 남아 그대로 보인다).
    vrule: () => insertColumns(),
    nowStamp: () => view.dispatch(view.state.tr.insertText(nowText()).scrollIntoView()),
    photo: () => photoAction(),
    scan: () => pickScan(),
    // NOTE-블록꾹눌러잡기(S71-66, P6): a phone has no handle, so ⠿ opens the cursor block's menu (the same menu); wider it is 블록 모드.
    blocks: () => (blockPart?.isPhone() ? blockPart.toggleMenuAt(buttons.blocks) : setBlocks(!blockPart?.isOn(), true)),
    check: () => { const a = listAround(view.state); if (a?.kind === 'bullet' && a.marker === CHECK_MARKER) liftList(); else setListStyle('bullet', CHECK_MARKER); },
    gtask: () => { void gtaskPart?.press(); },
    subnote: () => { void addSubnote?.(); },
    calendar: () => insertCalendar(),
    form: () => { const at = [buttons.gInsert, buttons.gMore].find(b => b?.isConnected && !b.hidden) || buttons.form; void forms?.pick(at); },
    file: () => pickFiles(),
    indent: () => pm.chainCommands(tableIndentBy(1), pm.sinkListItem(N.list_item), indentBy(1))(view.state, view.dispatch),
    outdent: () => pm.chainCommands(tableIndentBy(-1), pm.liftListItem(N.list_item), indentBy(-1))(view.state, view.dispatch),
    clear: () => clearFormat(view.state, view.dispatch),
    undo: () => (shortcuts ? pm.chainCommands(pm.undoInputRule, pm.undo) : pm.undo)(view.state, view.dispatch), redo: () => pm.redo(view.state, view.dispatch),
  };
  function run(fn) {
    // During a 한글 composition, wait for it to end (the press blurred the box) before changing the document.
    const go = () => { fn(); view.focus(); };
    if (!view.composing) { go(); return; }
    let tries = 0;
    const wait = () => (!view.composing || ++tries > 20) ? go() : setTimeout(wait, 25);
    setTimeout(wait, 0);
  }

  // ── panels ──
  let openName = null, grouped = false;
  const triggerOf = name => name === 'grid' ? buttons.table : buttons[name];
  // The panel a panel's own button sits in (a group popover), or null when the button is on the row: that one stays
  // open under the panel opened from inside it, and a second press (or Esc) goes back to it.
  const hostOf = name => {
    const p = triggerOf(name)?.parentElement;
    return [...GROUP_KEYS, 'gMore', ...SUB_MORE].find(k => panels[k] === p) || null;
  };
  const placeOpen = () => {
    if (!openName) return;
    const chain = [openName];
    for (let h = hostOf(openName); h && !chain.includes(h); h = hostOf(h)) chain.unshift(h);
    for (const n of chain) placePop(n);
  };
  // A popover goes right under the button that opened it, over the text (the text does not move). It stays inside the visible
  // screen: moved left when it would pass the right edge, put above the button when there is no room below, and its own list
  // scrolls when neither fits. (A phone's bottom bar is kept clear, as the cell menu does.)
  function placePop(name) {
    const pop = panels[name], trigger = triggerOf(name);
    if (!pop || !pop.classList.contains('ed-pop') || pop.hidden || !trigger) return;
    const vv = window.visualViewport;
    const view0 = {l: vv ? vv.offsetLeft : 0, t: vv ? vv.offsetTop : 0, w: vv ? vv.width : innerWidth, h: vv ? vv.height : innerHeight};
    // V89-BM1: 아래 끝 = 하단바·자판 위(공용 visibleRoom — 자판이 열려 하단바가 숨으면 그 자리도 쓴다. 전에는 폭 760 이하면 72px를 늘 뺐다).
    const gap = 4, side = 8, floor = visibleRoom(side).bottom;
    pop.style.maxHeight = ''; pop.style.maxWidth = ''; pop.style.overflowY = '';
    if (pop.getBoundingClientRect().width > view0.w - side * 2) pop.style.maxWidth = `${Math.max(120, view0.w - side * 2)}px`;
    pop.style.left = '0px'; pop.style.top = '0px';
    const t = trigger.getBoundingClientRect(), size = pop.getBoundingClientRect();
    // NOTE-노션편집 ①(가): the screen's own top line (PC: the fixed top bar, --kptu-stick-top) is not room — a box opened upward
    // under it could not be pressed. (0 on a phone and in the big window.)
    const topLine = parseFloat(getComputedStyle(root).getPropertyValue('--kptu-stick-top')) || 0;
    const ceiling = Math.max(view0.t + side, topLine + side);
    const below = floor - t.bottom - gap, above = t.top - ceiling - gap;
    const underneath = size.height <= below || below >= above, room = Math.max(80, Math.floor(underneath ? below : above));
    // (A button inside a scrolled group popover can sit above the screen's top: the popover stays on the screen.)
    const top = Math.max(ceiling, underneath ? t.bottom + gap : t.top - gap - Math.min(size.height, room));
    pop.style.maxHeight = `${room}px`;
    // NOTE-블록모드찾기(2026-11-25): a list that fits shows no scroll bar. Its buttons' 44px press area (::after) reaches a few px past the box
    // edge, which alone made the list "scroll" with every item already in view; it scrolls only when the list is taller than the room.
    pop.style.overflowY = size.height <= room ? 'hidden' : '';
    // (The left floor is the screen's side margin, or the button's own left when the button sits closer to the edge, so a popover
    // under the first button of a tight phone row still starts on that button.)
    const left = Math.max(view0.l + Math.min(side, Math.max(0, t.left - view0.l)), Math.min(t.left, view0.l + view0.w - side - size.width));
    pop.style.left = `${Math.round(left)}px`; pop.style.top = `${Math.round(top)}px`;
    // An ancestor with a transform or filter would make "fixed" relative to it: correct by what was really drawn.
    const drawn = pop.getBoundingClientRect();
    if (Math.abs(drawn.left - left) > 1) pop.style.left = `${Math.round(left - (drawn.left - left))}px`;
    if (Math.abs(drawn.top - top) > 1) pop.style.top = `${Math.round(top - (drawn.top - top))}px`;
  }
  const followPop = e => { if (openName && !(e && e.target && e.target.closest && e.target.closest('.ed-pop'))) placeOpen(); };
  function openPanel(name) {
    const was = openName;
    // The panels that hold the pressed panel's button stay open (a group popover).
    const hosts = new Set();
    for (let h = name && hostOf(name); h && !hosts.has(h); h = hostOf(h)) hosts.add(h);
    for (const key of PANEL_ORDER) {
      const on = key === name || hosts.has(key);
      panels[key].hidden = !on;
      triggerOf(key)?.setAttribute('aria-expanded', String(on));
    }
    openName = name || null;
    if (name !== 'link' && panels.link.firstChild) panels.link.replaceChildren();
    if (name === 'link') {
      if (!panels.link.firstChild) panels.link.append(linkInput, linkOk, linkOff);
      const mark = linkAt(view.state);
      linkInput.value = mark ? mark.attrs.href : '';
      linkOff.hidden = !mark;
      setTimeout(() => linkInput.focus(), 0);
    }
    if (name === 'grid') paintGrid(2, 2);
    if (name) { paint(); placeOpen(); }
    syncBox();
    return was;
  }
  const closePanels = () => openPanel(null);
  // ED③-창: any open panel or the cell menu counts as a small box. Coalesced into one call per event so closing one box to open another
  // (a panel then the cell menu) reaches onBox as a single "open".
  let boxWas = false, boxQueued = false;
  const boxOpen = () => !!openName || !ctx.hidden || !qmenu.hidden || !!fmtPop?.holds() || !!blockPart?.isOpen() || !!noteLinkPart?.isOpen();
  const syncBox = () => {
    if (!onBox || boxQueued) return;
    boxQueued = true;
    queueMicrotask(() => { boxQueued = false; const now = boxOpen(); if (now !== boxWas) { boxWas = now; onBox(now); } });
  };
  function paintGrid(r, c) {
    for (const cell of grid.children) cell.classList.toggle('is-on', +cell.dataset.edGridR <= r && +cell.dataset.edGridC <= c);
    gridSize.textContent = `${r} × ${c}`;
  }
  grid.addEventListener('pointerover', e => { const b = e.target.closest('[data-ed-grid-r]'); if (b) paintGrid(+b.dataset.edGridR, +b.dataset.edGridC); });
  grid.addEventListener('focusin', e => { const b = e.target.closest('[data-ed-grid-r]'); if (b) paintGrid(+b.dataset.edGridR, +b.dataset.edGridC); });
  grid.addEventListener('keydown', e => {
    const b = e.target.closest('[data-ed-grid-r]');
    if (!b) return;
    const move = {ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0]}[e.key];
    if (!move) return;
    e.preventDefault();
    const r = Math.max(1, Math.min(GRID.rows, +b.dataset.edGridR + move[0])), c = Math.max(1, Math.min(GRID.cols, +b.dataset.edGridC + move[1]));
    grid.querySelector(`[data-ed-grid-r="${r}"][data-ed-grid-c="${c}"]`)?.focus();
  });
  linkInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); if (applyLink()) { closePanels(); view.focus(); } }
  });

  // ── table cell mini bar ──
  let ctxFrom = null, ctxAt = null;
  // The cell the cursor (or the chosen cells' first one) is in, as drawn.
  function chosenCellEl() {
    try {
      const sel = view.state.selection;
      if (sel instanceof pm.CellSelection) return view.nodeDOM(sel.$anchorCell.pos);
      const at = view.domAtPos(sel.from).node;
      return (at.nodeType === 1 ? at : at.parentElement)?.closest?.('td,th') || null;
    } catch { return null; }
  }
  // Puts the bar above the chosen cell (below it when the room above is the editor's own button row or the screen's top), kept clear of the
  // screen's edges and of a phone's bottom bar. Called when it opens, after every press that may move the cell, and while the page moves.
  function placeCtx() {
    if (ctx.hidden) return;
    const cell = chosenCellEl();
    const vv = window.visualViewport, vw = vv ? vv.width : innerWidth, vh = vv ? vv.height : innerHeight;
    // V89-BM1: 아래 끝 = 하단바·자판 위(공용 visibleRoom). bottomRoom = 창 아래 끝에서 비울 높이.
    const bottomRoom = vh - visibleRoom(8).bottom, gap = 6;
    const stick = root.querySelector('.ed-stick')?.getBoundingClientRect();
    const topRoom = Math.max(8, stick && stick.bottom > 0 && stick.bottom < vh / 2 ? stick.bottom + 4 : 0);
    const keepScroll = ctxMore.scrollTop;
    ctxMore.style.maxHeight = '';
    const r = ctx.getBoundingClientRect(), c = cell ? cell.getBoundingClientRect() : {left: ctxAt.x, right: ctxAt.x, top: ctxAt.y, bottom: ctxAt.y};
    const cx = cell ? Math.min(Math.max(ctxAt?.x ?? (c.left + c.right) / 2, c.left), c.right) : ctxAt.x;
    // Room above and below the chosen cell (never the editor's button row, the phone's bottom bar or the keyboard). Above first; the ⋯ list
    // goes to the side that holds it, and when neither does it takes the bigger side and scrolls inside (the chosen cell stays uncovered).
    const roomAbove = c.top - gap - topRoom, roomBelow = vh - bottomRoom - (c.bottom + gap);
    let top;
    if (r.height <= roomAbove) top = c.top - r.height - gap;
    else if (r.height <= roomBelow) top = c.bottom + gap;
    else if (!ctxMore.hidden) {
      const above = roomAbove > roomBelow, room = Math.max(0, above ? roomAbove : roomBelow);
      const chrome = r.height - ctxMore.getBoundingClientRect().height;
      ctxMore.style.maxHeight = `${Math.max(0, room - chrome)}px`;
      top = above ? c.top - ctx.getBoundingClientRect().height - gap : c.bottom + gap;
    } else {
      top = c.top - r.height - gap;
      if (top < topRoom) top = c.bottom + gap;
      if (top + r.height > vh - bottomRoom) top = Math.max(topRoom, Math.min(c.top - r.height - gap, vh - bottomRoom - r.height));
      if (top + r.height > vh - bottomRoom) top = vh - bottomRoom - r.height;
    }
    ctxMore.scrollTop = keepScroll;
    ctx.style.left = `${Math.max(8, Math.min(cx - r.width / 2, vw - r.width - 8))}px`;
    ctx.style.top = `${Math.max(8, top)}px`;
  }
  function openCtx(x, y) {
    ctxFrom = document.activeElement;
    ctxAt = {x, y};
    closePanels();
    ctx.hidden = false;
    ctxMore.hidden = true; ctxMoreBtn.setAttribute('aria-expanded', 'false');
    paint();
    placeCtx();
    // A phone keeps the cursor in the text (its keyboard stays); a mouse or the keyboard's menu key moves into the bar.
    if (WIDE_PC.matches) ctx.querySelector('button:not(:disabled):not([hidden])')?.focus({preventScroll: true});
    syncBox();
  }
  function closeCtx(refocus = true) {
    if (ctx.hidden) return;
    ctx.hidden = true; ctxQuote.hidden = true; ctxMore.hidden = true; ctxMoreBtn.setAttribute('aria-expanded', 'false');
    if (refocus) view.focus();
    ctxFrom = null; ctxAt = null;
    syncBox();
  }
  function closeBoxes() {
    if (!boxOpen()) return false;
    closeCtx(false); closeQuoteMenu(); fmtPop?.close(); closePanels(); blockPart?.close(); noteLinkPart?.close();
    return true;
  }
  // ── chosen letters menu (NOTE-인용해서쓰기) ──
  // Shown while letters are chosen in the focused text and no press is held; placed right under the last chosen letter (a phone leaves
  // room for its selection handles), above the first one when there is no room below (the phone's bottom bar). Esc or the phone's
  // back closes it for that choice; choosing other letters brings it back. A right click pins it at the pointer for that choice.
  // A finger (phone, unfolded fold, 요청 5213번): [인용] is in the format row (ed-format-pop.js); this menu is left only where that row is not (코드 칸).
  let quoteShut = null, quoteAt = null;
  const quoteKey = st => `${st.selection.from}:${st.selection.to}`;
  function placeQuoteMenu() {
    const st = view.state;
    const show = !view.isDestroyed && canQuote(st) && !fmtPop?.hasQuote(st) && !pointerHeld && !view.composing && ctx.hidden && !openName && !blockPart?.isOpen() && !noteLinkPart?.isOpen()
      && quoteShut !== quoteKey(st) && (view.hasFocus() || qmenu.contains(document.activeElement));
    if (!show) { if (!qmenu.hidden) { qmenu.hidden = true; quoteAt = null; syncBox(); } return; }
    if (quoteAt && quoteAt.key !== quoteKey(st)) quoteAt = null;
    const was = qmenu.hidden;
    qmenu.hidden = false;
    const vv = window.visualViewport, vw = vv ? vv.width : innerWidth, vh = vv ? vv.height : innerHeight;
    // V89-BM1: 아래 끝 = 하단바·자판 위(공용 visibleRoom). bottomRoom = 창 아래 끝에서 비울 높이.
    const bottomRoom = vh - visibleRoom(8).bottom, r = qmenu.getBoundingClientRect();
    let x, y;
    if (quoteAt) { x = quoteAt.x; y = quoteAt.y; }
    else {
      let end, start;
      try { end = view.coordsAtPos(st.selection.to, -1); start = view.coordsAtPos(st.selection.from, 1); } catch { qmenu.hidden = true; return; }
      const handles = matchMedia('(pointer:coarse)').matches ? 26 : 6;
      x = end.left - r.width / 2;
      y = end.bottom + handles;
      if (y + r.height > vh - bottomRoom) y = start.top - r.height - 6;
    }
    qmenu.style.left = `${Math.max(8, Math.min(x, vw - r.width - 8))}px`;
    qmenu.style.top = `${Math.max(8, Math.min(y, vh - r.height - bottomRoom))}px`;
    if (was) syncBox();
  }
  function openQuoteMenu(x, y) {
    closePanels();
    quoteShut = null; quoteAt = {x, y, key: quoteKey(view.state)};
    placeQuoteMenu();
    if (!qmenu.hidden) qbtn.focus({preventScroll: true});
  }
  function closeQuoteMenu(refocus = false) {
    if (qmenu.hidden) return;
    quoteShut = quoteKey(view.state); quoteAt = null;
    const inside = qmenu.contains(document.activeElement);
    qmenu.hidden = true;
    if (refocus || inside) view.focus();
    syncBox();
  }
  const followQuote = e => { if (e?.target instanceof Node && ctx.contains(e.target)) return; if (!qmenu.hidden) placeQuoteMenu(); placeCtx(); }; // the ⋯ list's own scroll is not the page moving
  qmenu.addEventListener('pointerdown', e => { syncSelection(); e.preventDefault(); });
  qmenu.addEventListener('mousedown', e => e.preventDefault());
  qmenu.addEventListener('click', e => {
    if (!e.target.closest('button')) return;
    quoteAt = null; qmenu.hidden = true; syncBox();
    run(quoteSelection);
  });
  qmenu.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closeQuoteMenu(true); }
    else if (e.key === 'Tab' || e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); }
  });
  view.dom.addEventListener('blur', () => queueMicrotask(() => { if (!qmenu.contains(document.activeElement)) placeQuoteMenu(); }));
  view.dom.addEventListener('focus', () => placeQuoteMenu());
  // NOTE-노트편집기PC ②: 서식 창(글자를 고르면 그 위에 뜨는 한 줄). 문서는 바꾸지 않고 위 줄과 같은 명령을 부른다.
  fmtPop = mountFormatPop({root, view, pm,
    read: {mark: k => markActive(view.state, M[k]), named: k => namedMark(view.state, M[k])},
    act: (name, value) => {
      if (name === 'highlight' || name === 'color') setNamedMark(M[name], value);
      else if (name === 'clear') clearFormat(view.state, view.dispatch);
      else if (name === 'link') openPanel('link');
      else if (name === 'quote') run(quoteSelection);
      else RUN[name]?.();
    },
    busy: () => pointerHeld || view.composing || !!openName || !ctx.hidden || !!blockPart?.isOpen() || !!noteLinkPart?.isOpen(), only,
    changed: syncBox, openLayer: close => (onBox && window.KPTURouter?.layer?.open('ed-format-color', {close})) || null});
  view.dom.addEventListener('blur', () => queueMicrotask(() => fmtPop?.update()));
  view.dom.addEventListener('focus', () => fmtPop?.update());
  window.addEventListener('scroll', followQuote, true);
  window.addEventListener('resize', followQuote);
  ctx.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.edBarOpen) {
      ctxMore.hidden = !ctxMore.hidden; ctxMoreBtn.setAttribute('aria-expanded', String(!ctxMore.hidden));
      placeCtx();
      return;
    }
    const key = b.dataset.edColw || b.dataset.edTable;
    const keep = !b.dataset.edQuote && KEEP_OPEN.has(key);
    if (!keep) closeCtx(false);
    if (b.dataset.edQuote) { run(quoteSelection); return; }
    if (b.dataset.edColw) run(() => columnWidthCmd(b.dataset.edColw));
    else run(() => tableCmd(b.dataset.edTable));
    // The cell may have moved (a row put above it, a column made wider): the bar follows it, still open for the next press.
    if (keep) requestAnimationFrame(() => placeCtx());
  });
  ctx.addEventListener('keydown', e => {
    const items = [...ctx.querySelectorAll('button:not(:disabled)')].filter(b => !b.closest('[hidden]')), i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); closeCtx(); }
    else if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
  });
  // A press anywhere outside the button row and its popovers (the text included) closes the open one.
  const outside = e => {
    if (!ctx.hidden && !ctx.contains(e.target)) closeCtx(false);
    if (openName && !bar.contains(e.target)) closePanels();
  };
  document.addEventListener('pointerdown', outside, true);
  // NOTE-서식메뉴Esc: an Escape that a small box (a popover of the button row, the table cell menu) takes is used up here — it closes
  // only the box and never reaches the screen around the editor (노트 고치기 끝내기, 큰 창 닫기, 다른 화면의 Esc). One rule for every
  // opener: the box's own key handlers inside the editor run first, then the editor's root stops the key (a box still open is closed).
  // With no box open, Escape goes on to the screen as before. Focus outside the editor with a popover open: closed and stopped here.
  let escTaken = false;
  root.addEventListener('keydown', e => { if (e.key === 'Escape') escTaken = boxOpen(); }, true);
  root.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !escTaken) return;
    escTaken = false;
    if (boxOpen()) closeBoxes();
    e.preventDefault(); e.stopPropagation();
  });
  const escape = e => {
    if (e.key !== 'Escape' || !boxOpen() || root.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation(); closeBoxes();
  };
  document.addEventListener('keydown', escape, true);
  // A popover follows its button when the page, the screen or the sideways button row moves.
  window.addEventListener('scroll', followPop, true);
  window.addEventListener('resize', followPop);
  window.visualViewport?.addEventListener('resize', followPop);
  window.visualViewport?.addEventListener('scroll', followPop);
  tools.addEventListener('scroll', followPop);

  view.dom.addEventListener('mousedown', e => { if (e.button === 0) pointerHeld = true; });
  const release = () => { if (pointerHeld) { pointerHeld = false; paint(); } };
  window.addEventListener('mouseup', release, true);
  // A press on the table grip (its top left corner) chooses the whole table.
  view.dom.addEventListener('mousedown', e => {
    if (!e.target.closest?.('.ed-table-grip')) return;
    e.preventDefault();
    const wrap = e.target.closest('.ed-table-wrap'), pos = view.posAtDOM(wrap.querySelector('td,th'), 0);
    view.dispatch(view.state.tr.setSelection(pm.TextSelection.near(view.state.doc.resolve(pos))));
    selectWholeTable();
    view.focus();
  });

  // ED-서식줄펼침: pressing a table's outer border (top, left, bottom) chooses the whole table. The pointer shows a hand and the
  // table gets a faint outline while it is over the border. A finger gets a wider strip (a phone has [표 선택] too). The right
  // border is the last column's width handle, so a press there still drags the column.
  let pointerKind = 'mouse', edgeWrap = null;
  const edgeWidth = () => pointerKind === 'touch' || pointerKind === 'pen' ? 12 : 4;
  function tableEdgeAt(x, y, target) {
    if (target?.closest?.('.ed-table-resize')) return null;
    const wrap = target?.closest?.('.ed-table-wrap');
    const table = wrap && wrap.querySelector('table');
    if (!table || !view.dom.contains(wrap)) return null;
    const rs = pm.columnResizingPluginKey.getState(view.state);
    if (rs && rs.activeHandle >= 0) return null;
    const r = table.getBoundingClientRect(), w = edgeWidth();
    const insideX = x >= r.left - w && x <= r.right - w, insideY = y >= r.top - w && y <= r.bottom + w;
    if (!insideX || !insideY) return null;
    const onEdge = Math.abs(y - r.top) <= w || Math.abs(y - r.bottom) <= w || Math.abs(x - r.left) <= w;
    return onEdge ? wrap : null;
  }
  const setEdge = wrap => {
    if (wrap === edgeWrap) return;
    edgeWrap?.classList.remove('is-edge');
    edgeWrap = wrap; wrap?.classList.add('is-edge');
  };
  view.dom.addEventListener('pointerdown', e => { pointerKind = e.pointerType || 'mouse'; }, true);
  view.dom.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !pointerHeld) setEdge(tableEdgeAt(e.clientX, e.clientY, e.target)); });
  view.dom.addEventListener('pointerleave', () => setEdge(null));
  view.dom.addEventListener('mousedown', e => {
    if (e.button !== 0 || e.target.closest?.('.ed-table-grip')) return;
    const wrap = tableEdgeAt(e.clientX, e.clientY, e.target);
    if (!wrap) return;
    e.preventDefault(); e.stopPropagation();
    const pos = view.posAtDOM(wrap.querySelector('td,th'), 0);
    view.dispatch(view.state.tr.setSelection(pm.TextSelection.near(view.state.doc.resolve(pos))));
    selectWholeTable();
    view.focus();
  }, true);

  // Pressing a button keeps the text box focused (the phone keyboard stays), except during a composition (see run) and
  // in the link box (it takes the focus to type).
  // ED-서식줄펼침: the editor learns of the browser's own selection change (Shift+Home, Shift+arrows, a drag) a moment after it
  // happens (selectionchange). A button pressed in that moment used to act on the old, empty selection (굵게 set as a typing
  // style instead of on the chosen letters). So a press first reads the browser's selection into the editor.
  const syncSelection = () => { if (view.isDestroyed || view.composing) return; try { view.domObserver.forceFlush(); view.domObserver.flush(); } catch { /* reads on the next selectionchange */ } };
  // The same read after a key is let go or a press ends, in case the browser's own selectionchange was missed or ignored
  // (the editor then kept the old cursor although letters were chosen on screen).
  view.dom.addEventListener('keyup', syncSelection);
  window.addEventListener('pointerup', syncSelection, true);
  // V90-IC1(원인 — 사실): 키보드(Alt+F10·←→)로 줄 단추에 초점이 간 뒤 같은 단추를 마우스·손가락으로 누르면, 이미 :focus-visible인 단추라 누른 뒤에도 굵은 테두리가 남았다
  // (마우스만으로는 재현되지 않음). 눌림이 포인터면 단추에서 초점을 한 번 놓아, 이어지는 누름이 포인터 초점(테두리 없음)으로 다시 잡게 한다.
  const keepFocus = e => {
    const b = e.target.closest('button');
    if (!b || view.composing) return;
    if (view.hasFocus()) { syncSelection(); e.preventDefault(); return; }
    if (e.type === 'pointerdown' && b === document.activeElement && b.matches(':focus-visible')) b.blur();
  };
  bar.addEventListener('pointerdown', keepFocus);
  bar.addEventListener('mousedown', keepFocus);
  ctx.addEventListener('mousedown', e => e.preventDefault());
  bar.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !bar.contains(b) || b.disabled) return;
    const d = b.dataset;
    if (d.edPhoto) { closePanels(); run(d.edPhoto === 'join' ? joinPhoto : apartPhoto); return; }
    if (d.edCmd && OPENS[d.edCmd]) { const name = OPENS[d.edCmd]; openPanel(openName === name ? hostOf(name) : name); return; }
    if (d.edStyle) { run(() => setTextStyle(d.edStyle)); closePanels(); return; }
    if (d.edListMarker) { const kind = d.edListKind, marker = d.edListMarker; closePanels(); run(() => setListStyle(kind, marker)); return; }
    if (d.edListOff) { closePanels(); run(liftList); return; }
    if ('edColor' in d) { run(() => setNamedMark(M.color, d.edColor)); closePanels(); return; }
    if ('edHighlight' in d) { run(() => setNamedMark(M.highlight, d.edHighlight)); closePanels(); return; }
    if (d.edAlign) { run(() => setAlign(d.edAlign)); closePanels(); return; }
    if (d.edSym) { const sign = d.edSym; closePanels(); run(() => insertText(sign)); return; }
    if (d.edGridR) { const r = +d.edGridR, c = +d.edGridC; closePanels(); run(() => { if (!pm.isInTable(view.state)) insertBlock(newTable(r, c)); }); return; }
    if ('edLinkOk' in d) { if (applyLink()) { closePanels(); view.focus(); } return; }
    if ('edLinkOff' in d) { closePanels(); run(removeLink); return; }
    if (d.edCmd === 'plainPaste') { closePanels(); void plainPaste(); return; }
    // S71-65: [서식] opens the opener's picker; the text keeps no focus meanwhile (a phone's keyboard stays down under the picker).
    if (d.edCmd === 'form') { closePanels(); RUN.form(); return; }
    if (d.edCmd === 'noteLink') { closePanels(); noteLinkPart?.pick(); return; } // 초점은 목록의 찾기 칸으로(자판은 그대로)
    if (d.edCmd && RUN[d.edCmd]) { closePanels(); run(RUN[d.edCmd]); return; }
    // [⋯] 목록에서 눌러도 같다: 되풀이해 누르는 것(행·열 넣기, 열 너비)은 목록이 열린 채, 한 번에 끝나는 것은 닫힌다(칸 막대와 같은 KEEP_OPEN).
    if ((d.edTable || d.edColw) && !KEEP_OPEN.has(d.edTable || d.edColw)) closePanels();
    if (d.edTable) { run(() => tableCmd(d.edTable)); return; }
    if (d.edColw) { run(() => columnWidthCmd(d.edColw)); return; }
    if ('edConvert' in d) { void (pasteKey.getState(view.state) ? convertPasted() : convertWhole()); return; }
    if ('edDismiss' in d) {
      if (!pasteKey.getState(view.state)) { wholeDismissed = true; paint(); }
      view.dispatch(view.state.tr.setMeta(pasteKey, null).setMeta('addToHistory', false)); view.focus();
    }
  });
  // NOTE-노트편집기PC ③: the row's own keyboard (wide only; a phone has no keyboard row). Alt+F10 enters, ←→ Home End move over the buttons
  // on the row, Enter (the button's own press) acts, Esc goes back to the text.
  const rowButtons = () => [...tools.querySelectorAll('button')].filter(b => !b.hidden && !b.disabled && b.offsetParent);
  function enterTools() {
    if (grouped) return false;
    const list = rowButtons();
    if (!list.length) return false;
    (list.find(b => b.getAttribute('aria-pressed') === 'true') || list[0]).focus();
    return true;
  }
  bar.addEventListener('keydown', e => {
    if (!grouped && !openName && tools.contains(e.target) && !e.altKey && !e.ctrlKey && !e.metaKey) {
      if (e.key === 'Escape') { e.preventDefault(); view.focus(); return; }
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
        const list = rowButtons(), at = list.indexOf(e.target.closest('button'));
        if (at >= 0) { e.preventDefault(); list[nextIndex(at, list.length, e.key)].focus(); }
        return;
      }
    }
    if (e.key !== 'Escape' || !openName) return;
    e.preventDefault();
    const name = openName, trigger = triggerOf(name), host = hostOf(name);
    if (name === 'link') { closePanels(); view.focus(); return; }
    openPanel(host);
    (trigger.offsetParent ? trigger : buttons[host] || view.dom).focus();
  });
  // A phone: the grouped row (PHONE_ORDER; every group's buttons in its list). Wider (NOTE-노트편집기PC ③, A안): the row of ed-toolbar-model.mjs
  // (icons only, a thin line between parts, [⋯] at the right end); when the row does not fit, its last buttons go into [⋯] from the right end.
  const phone = window.matchMedia ? window.matchMedia('(max-width: 760px)') : null;
  const groupItems = key => GROUPS.find(g => g[0] === key)[3].filter(shown).map(k => buttons[k]).filter(Boolean);
  // (The same nodes in the same order are left where they are: no detaching, so focus and an open popover's anchor stay.)
  const fillPanel = (key, nodes) => {
    const p = panels[key];
    if (p.childElementCount !== nodes.length || nodes.some((b, i) => p.children[i] !== b)) p.replaceChildren(...nodes);
  };
  const setRow = (row, starts) => {
    for (const b of Object.values(buttons)) b.classList.remove('ed-gap');
    for (const b of row) if (starts.has(b)) b.classList.add('ed-gap');
    if (tools.childElementCount !== row.length || row.some((b, i) => tools.children[i] !== b)) tools.replaceChildren(...row);
  };
  // [⋯]'s list ends with the shortcut table (a native <details>): one node, made once.
  let shortList = null;
  const shortcutsNode = () => {
    if (shortList) return shortList;
    shortList = document.createElement('details'); shortList.className = 'ed-short';
    const sum = document.createElement('summary'); sum.textContent = '단축키';
    const dl = document.createElement('dl');
    for (const [name, keys] of SHORTCUT_LIST) dl.append(Object.assign(document.createElement('dt'), {textContent: name}), Object.assign(document.createElement('dd'), {textContent: keyText(keys)}));
    shortList.append(sum, dl);
    return shortList;
  };
  let wideEvict = 0;
  function placeWide() {
    const lay = wideLayout(k => !!buttons[k] && shown(k), wideEvict);
    const row = [], starts = new Set();
    // V91-BR2 only(표 칸): 넓은 줄에도 [굵게]를 맨 앞에 둔다 — 글자 서식은 보통 서식 창(글을 고르면 뜸)이 맡지만, 칸 줄은 단추가 적어 자리가 있다.
    if (only && shown('strong')) { row.push(buttons.strong); if (lay.segments.length) starts.add(buttons[lay.segments[0][0]]); }
    lay.segments.forEach((seg, i) => seg.forEach((k, j) => { row.push(buttons[k]); if (i > 0 && j === 0) starts.add(buttons[k]); }));
    row.push(buttons.gMore);
    for (const k of GROUP_KEYS) { buttons[k].hidden = true; if (k !== 'gSym') fillPanel(k, []); }
    buttons.gSym.hidden = !lay.symbols.length;
    fillPanel('gSym', lay.symbols.map(k => buttons[k]));
    const moreNodes = lay.more.map(k => buttons[k]);
    fillPanel('gMore', [...moreNodes, shortcutsNode()]);
    setRow(row, starts);
  }
  function placeTools() {
    const row = [];
    for (const k of PHONE_ORDER) {
      if (!GROUP_KEYS.includes(k)) { if (buttons[k] && shown(k)) row.push(buttons[k]); continue; }
      const items = groupItems(k);
      row.push(buttons[k]);
      fillPanel(k, items);
      buttons[k].hidden = !items.length;
    }
    fillPanel('gMore', []);
    // V88-E1(시안 A): a thin line only between parts — [단계] | 굵게 · | the four group buttons | [⋮⋮ 블록 모드] ↶ ↷.
    const starts = new Set([buttons.strong, buttons.gText, buttons.blocks || buttons.undo]);
    setRow(row, starts);
  }
  function fitTools() {
    if (grouped) return;
    wideEvict = 0;
    placeWide();
    if (tools.clientWidth) {
      const max = wideLayout(k => !!buttons[k] && shown(k)).maxEvict;
      while (wideEvict < max && tools.scrollWidth > tools.clientWidth) { wideEvict++; placeWide(); }
    }
    paint();
  }
  // Refit only when the row overflows now or became clearly wider (more buttons may fit). A small width change that still fits (a page
  // scroll bar coming and going) changes nothing — no layout loop, and an open popover stays open. When the layout changes, popovers close.
  let fitFrame = 0, lastWidth = -1;
  const layoutKey = () => String(wideEvict);
  const queueFit = () => { if (!fitFrame) fitFrame = requestAnimationFrame(() => {
    fitFrame = 0;
    const w = tools.clientWidth;
    if (grouped || !w || w === lastWidth) return;
    if (lastWidth >= 0 && tools.scrollWidth <= w && w < lastWidth + 24) return;
    lastWidth = w;
    const was = layoutKey();
    fitTools();
    if (layoutKey() !== was) closePanels();
  }); };
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(queueFit) : null;
  resize?.observe(tools);
  // 둘째 줄 맞춤: 줄이 나타나는 그 자리(paint)와 폭이 바뀐 그 프레임(ResizeObserver는 그리기 전에 부른다)에 바로 맞춰 단추 수가 눈앞에서 바뀌지 않는다.
  // 손가락 폰(phoneTouchMedia)만 모두 줄에 두고 옆으로 민다. 좁은 창이라도 마우스면 [⋯]로 닿는다.
  function fitSubRow(s) {
    const {row, more, items, name} = s, width = row.clientWidth;
    if (row.hidden || !width) { if (openName && (openName === name || hostOf(openName) === name)) closePanels(); return; }
    const swipe = !!touchPhone?.matches, key = `${swipe} ${width} ${items.map(b => +b.hidden).join('')}`;
    if (key === s.fitFor) return;
    s.fitFor = key;
    row.classList.toggle('is-swipe', swipe);
    const before = row.childElementCount;
    if (panels[name].childElementCount || more.parentElement) { row.replaceChildren(...items); panels[name].replaceChildren(); }
    if (!swipe && row.scrollWidth > width) {
      row.append(more);
      const end = b => b.getBoundingClientRect().right, seen = items.filter(b => !b.hidden);
      const tail = end(more) - end(seen[seen.length - 1]);
      const limit = row.getBoundingClientRect().right - (parseFloat(getComputedStyle(row).paddingRight) || 0) - tail;
      const cut = seen.find(b => end(b) > limit);
      if (cut) panels[name].replaceChildren(...items.slice(items.indexOf(cut)));
    }
    if (row.childElementCount !== before && openName) closePanels();
  }
  const subResize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => subRows.forEach(fitSubRow)) : null;
  for (const s of subRows) subResize?.observe(s.row);
  let laidOut = false;
  function setGrouped(on) {
    if (on === grouped && laidOut) return;
    laidOut = true;
    closePanels();
    grouped = on;
    root.classList.toggle('ed-grouped', on);
    root.classList.toggle('ed-wide', !on);
    if (on) { placeTools(); paint(); } else { fitTools(); lastWidth = tools.clientWidth || -1; }
  }
  const syncLayout = () => setGrouped(!!phone?.matches);
  phone?.addEventListener?.('change', syncLayout);

  // ── state shown on the buttons ──
  function currentStyle(st) {
    const p = st.selection.$from.parent;
    if (p.type === N.heading) return `h${p.attrs.level}`;
    if (p.type === N.paragraph) return BODY_STYLES.includes(p.attrs.style) ? p.attrs.style : DEFAULT_BODY;
    return '';
  }
  function markActive(st, type) {
    const {from, to, empty, $from} = st.selection;
    if (empty) return !!type.isInSet(st.storedMarks || $from.marks());
    return st.doc.rangeHasMark(from, to, type);
  }
  const namedMark = (st, type) => {
    const {empty, $from, from, to} = st.selection;
    if (empty) return type.isInSet(st.storedMarks || $from.marks())?.attrs.color || '';
    let found = '';
    st.doc.nodesBetween(from, to, node => { const m = node.isText && type.isInSet(node.marks); if (m && !found) found = m.attrs.color; });
    return found;
  };
  function paint() {
    const st = view.state, style = currentStyle(st);
    const label = (TEXT_STYLES.find(([v]) => v === style) || [null, st.selection.$from.parent.type === N.code_block ? '코드' : '단계'])[1];
    setLabel(buttons.style, `${label} ▾`);
    for (const b of panels.style.querySelectorAll('[data-ed-style]')) b.setAttribute('aria-pressed', String(b.dataset.edStyle === style));
    for (const key of ['strong', 'em', 'underline', 'strike']) buttons[key].setAttribute('aria-pressed', String(markActive(st, M[key])));
    const color = namedMark(st, M.color), hl = namedMark(st, M.highlight);
    buttons.color.dataset.edNow = color; buttons.highlight.dataset.edNow = hl;
    for (const b of panels.color.querySelectorAll('[data-ed-color]')) b.setAttribute('aria-pressed', String(b.dataset.edColor === color));
    for (const b of panels.highlight.querySelectorAll('[data-ed-highlight]')) b.setAttribute('aria-pressed', String(b.dataset.edHighlight === hl));
    const p = st.selection.$from.parent;
    const pickedPhoto = st.selection instanceof pm.NodeSelection && st.selection.node.type === N.image;
    const align = (st.selection instanceof pm.NodeSelection ? st.selection.node.attrs.align : p.attrs && p.attrs.align) || (pickedPhoto ? 'center' : 'left');
    setLabel(buttons.align, `${buttons.align.parentElement !== tools ? '정렬 ' : ''}${(ALIGNS.find(([v]) => v === align) || ALIGNS[0])[1]} ▾`);
    const alignIc = buttons.align.querySelector(':scope > .ed-wide-ic');
    if (alignIc && alignIc.dataset.v !== align) { alignIc.dataset.v = align; alignIc.replaceChildren(alignIcon(align)); }
    for (const b of panels.align.querySelectorAll('[data-ed-align]')) b.setAttribute('aria-pressed', String(b.dataset.edAlign === align));
    buttons.quote.setAttribute('aria-pressed', String(inNode(st, N.blockquote) > 0));
    const li = inNode(st, N.list_item), around = listAround(st);
    buttons.bullet.setAttribute('aria-pressed', String(around?.kind === 'bullet'));
    buttons.ordered.setAttribute('aria-pressed', String(around?.kind === 'ordered'));
    buttons.check.setAttribute('aria-pressed', String(around?.kind === 'bullet' && around.marker === CHECK_MARKER));
    for (const kind of ['bullet', 'ordered']) {
      for (const b of panels[kind].querySelectorAll('[data-ed-list-marker]')) b.setAttribute('aria-pressed', String(around?.kind === kind && around.marker === b.dataset.edListMarker));
      panels[kind].querySelector('[data-ed-list-off]').hidden = around?.kind !== kind;
    }
    buttons.outdent.disabled = !(li > 0 || (p.attrs && p.attrs.indent > 0) || (st.selection instanceof pm.NodeSelection && st.selection.node.type === N.table && st.selection.node.attrs.indent > 0));
    buttons.undo.disabled = pm.undoDepth(st) === 0; buttons.redo.disabled = pm.redoDepth(st) === 0;
    buttons.link.setAttribute('aria-pressed', String(!!linkAt(st)));
    if (buttons.gtask) { const g = gtaskPart?.state(st); setLabel(buttons.gtask, g?.unlink ? '구글 할 일 연결 풀기' : '구글 할 일로'); buttons.gtask.setAttribute('aria-pressed', String(!!g?.unlink)); }
    const inTable = pm.isInTable(st);
    // The table tools row shows or hides only when no mouse button is held: appearing in the middle of a press would push
    // the text down under the pointer (a drag across cells would land on the wrong row).
    if (!pointerHeld) tableRow.hidden = !inTable;
    // S48-21: the photo row tools while one photo is chosen ([옆 사진과 나란히] only when a photo is right above or below).
    // (Only where photos can be put in: a saved photo place in a text without [사진] gets no tools.)
    const pic = photos ? chosenPhoto(st) : null;
    photoTools.hidden = !pic;
    if (pic) { photoJoin.hidden = !!pic.row; photoJoin.disabled = !pic.row && !canJoin(st); photoApart.hidden = !pic.row; }
    subRows.forEach(fitSubRow);
    buttons.table.disabled = inTable;
    if (!inTable && !ctx.hidden) closeCtx(false);
    if (inTable) {
      const can = {merge: pm.mergeCells(st), split: pm.splitCell(st), rowDel: pm.deleteRow(st), colDel: pm.deleteColumn(st)};
      for (const list of [tableRow, panels.tMore, ctx]) for (const b of list.querySelectorAll('[data-ed-table]')) if (b.dataset.edTable in can) b.disabled = !can[b.dataset.edTable];
    }
    if (openName === 'symCircled') {
      const next = circledText();
      for (const b of panels.symCircled.children) b.classList.toggle('is-next', b.dataset.edSym === next);
    }
    // The pasted part being converted by itself shows nothing; one that could not convert, or a whole text of markdown letters,
    // shows the small offer.
    const offer = pasteKey.getState(st);
    const whole = !offer && !!wholeLetters(st);
    suggest.hidden = !(offer ? !offer.auto : whole);
    suggestText.textContent = whole ? '이 글에 마크다운 기호가 보여요.' : '마크다운 기호가 보여요.';
    root.toggleAttribute('data-ed-empty', isEmpty());
    placeQuoteMenu();
    fmtPop?.update();
  }

  // A photo still on its way (this device's copy) is not part of the saved text — unless the opener closes the edit at once and finishes the upload behind it
  // (S87-05, getValue({waiting: true})): then each such photo is saved as a place with its own wait id (image.wait), and takePending() hands the photos over.
  let waitSnapshot = new Map(); // 마지막으로 getValue({waiting: true})에 '올리는 중 자리'로 저장된 사진들(그 사이 다 올라간 사진도 놓치지 않게)
  const withoutLocal = (node, waiting = false) => {
    if (!node || typeof node !== 'object') return node;
    if (node.type === 'image' && node.attrs && typeof node.attrs.src === 'string' && node.attrs.src.indexOf('blob:') === 0) {
      const info = localPhotos.get(node.attrs.src);
      if (!waiting || !info || info.unreadable || info.done) return null;
      waitSnapshot.set(info.token, info);
      return {...node, attrs: {...node.attrs, src: null, wait: info.token}};
    }
    if (!Array.isArray(node.content)) return node;
    const content = node.content.map(c => withoutLocal(c, waiting)).filter(Boolean);
    if (content.length === node.content.length && content.every((c, i) => c === node.content[i])) return node;
    return node.type === 'photo_row' && !content.length ? null : {...node, content};
  };
  function getValue({waiting = false} = {}) { if (waiting) waitSnapshot = new Map(); return keepRecordNodes(cleanDoc({v: 'ed1', doc: localPhotos.size ? withoutLocal(view.state.doc.toJSON(), waiting) : view.state.doc.toJSON()}), keptRecords); }
  const pendingInfos = () => { const out = []; view.state.doc.descendants(n => { const info = n.type === N.image ? localPhotos.get(n.attrs.src) : null; if (info && !info.done && !info.unreadable && !out.includes(info)) out.push(info); }); return out; };
  const pendingCount = () => pendingInfos().length;
  let handedOver = false;
  // S87-05b: [저장]은 넘기기 전에 먼저 새 사진 시작을 멈춘다(holdBack) — 저장하는 사이 다음 사진의 서버 쓰기가 저장 쓰기와 겹쳐 서로 '그사이 바뀜'으로 걸리지 않게.
  // 이미 가는 한 장은 기다리지 않고 넘긴다(flight). 저장이 안 되면 releaseHold()가 멈춘 사진을 다시 보낸다.
  const holdBack = () => { handedOver = true; };
  function releaseHold() {
    if (!handedOver) return;
    handedOver = false;
    for (const info of pendingInfos()) if (info.held && !info.flight && !info.done) { info.held = false; void sendLocal(info); }
  }
  function takePending() {
    handedOver = true; // 아직 시작 안 한 사진은 이 편집기가 더 보내지 않는다(넘겨 받은 쪽이 보낸다). 이미 가는 중인 한 장은 flight로 넘긴다.
    // 저장한 글에 '올리는 중 자리'로 들어간 사진 전부. 저장하는 사이 이미 다 올라간 사진은 그 결과(src)를 그대로 넘긴다(자리가 비어 남지 않게).
    return [...waitSnapshot.values()].map(info => ({token: info.token, file: info.up || info.file, flight: info.done ? Promise.resolve({src: info.src}) : info.flight || null, name: info.file?.name || ''}));
  }
  // NOTE-노션편집 ①(나): 블록 편집 on/off. pressed = from the [블록] switch (the opener is told, to keep the choice).
  function setBlocks(next, pressed = false) {
    if (!blockPart || !blocks) return false;
    blockPart.setOn(!!next);
    syncBlocksButton();
    if (pressed) blocks.onToggle?.(blockPart.isOn());
    syncBox();
    return blockPart.isOn();
  }
  // The ⠿ button on the row: wider = the 블록 모드 switch (pressed = on); a phone (P6) = '블록 메뉴', which opens a menu.
  function syncBlocksButton() {
    const b = buttons.blocks;
    if (!b || !blockPart) return;
    const menuMode = blockPart.isPhone(), name = menuMode ? '블록 메뉴' : '블록 모드';
    b.setAttribute('aria-label', name); b.title = name;
    const word = b.querySelector('.ed-tool-word'); if (word && word.textContent !== name) word.textContent = name;
    if (menuMode) { b.removeAttribute('aria-pressed'); b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', String(blockPart.menuOpenFor(b))); }
    else { b.setAttribute('aria-pressed', String(blockPart.isOn())); b.removeAttribute('aria-haspopup'); b.removeAttribute('aria-expanded'); }
  }
  function isEmpty() {
    const d = view.state.doc;
    return d.childCount === 1 && d.firstChild.type === N.paragraph && d.firstChild.content.size === 0;
  }
  syncLayout();
  built = true;
  paint();
  // S69-97: the first read of the linked Google tasks starts only now — its answer redraws (paint), which needs everything above
  // (an earlier start could answer during the '[[' part's import and paint before the toolbar's helpers exist).
  void gtaskPart?.sync();
  if (blocks) setBlocks(!!blocks.on);
  // NRS1: 마지막으로 고치거나 누를 때 커서 줄의 화면 높이(저장 뒤 그 높이로 돌아온다).
  let caretSeen = null;
  const seeCaret = () => { try { caretSeen = view.coordsAtPos(view.state.selection.head).top; } catch { /* 잴 수 없는 자리 */ } };
  for (const type of ['keyup', 'pointerup', 'compositionend']) view.dom.addEventListener(type, seeCaret);
  // 글이 보이는 높이: 큰 창은 창 안쪽 칸, 그 밖은 화면. 위는 붙어 있는 [제목·서식 줄] 띠 아래부터.
  const spotRoom = () => {
    const scroller = root.closest('.ed-window-body'), box = scroller?.getBoundingClientRect();
    return {scroller, top: (box?.top || 0) + stickyBottom(band), bottom: Math.min(box?.bottom ?? Infinity, viewHeight())};
  };
  return {
    view, root, getValue, isEmpty, closeBoxes, hasBox: boxOpen, photosGoing, photosSettled, pendingCount, takePending, holdBack, releaseHold,
    setBlocks: on => setBlocks(on), blocksOn: () => !!blockPart?.isOn(), syncTasks: () => gtaskPart?.sync(),
    // NRI2: 조직 노트 맨 위 [+ 기록] — 날짜 줄 하나를 넣고 커서를 둔다(records.org일 때만, 아니면 false).
    addRecordLine: () => addRecordLine(),
    getText: () => toPlain(getValue()),
    // ED③ 노트: put a whole saved form in (the big window hands its text back to the note's edit field). A fresh undo history.
    setValue(next) {
      const clean = cleanDoc(next) || emptyDoc();
      let d; try { d = pm.Node.fromJSON(schema, clean.doc); d.check(); } catch { return false; }
      keptRecords = bodiesOnly(recordNodesOf(next));
      let st = startState(d);
      if (!endsOpen(st.doc)) st = st.apply(st.tr.insert(st.doc.content.size, N.paragraph.create({style: DEFAULT_BODY})).setMeta('addToHistory', false));
      view.updateState(st); paint(); void gtaskPart?.sync(); return true;
    },
    focus: () => view.focus(), settle, settling: () => placing.size > 0,
    // NRS1 읽던 자리: caretSpot = 커서가 있는 글줄, screenSpot = 지금 화면에 보이는 글줄, goTo = 커서를 그 글에 두고 같은 높이에 보이게(제목·서식 줄에 가리지 않게).
    // 고치던 줄이 지금 화면 밖이면(글 아래 [저장]을 누르러 내려옴) 높이는 마지막으로 고칠 때의 높이.
    caretSpot() {
      try {
        const {node, offset} = view.domAtPos(view.state.selection.head), spot = spotAtCaret(view.dom, node, offset), {top, bottom} = spotRoom();
        return spot && caretSeen !== null && (spot.y < top || spot.y > bottom - 24) ? {...spot, y: caretSeen} : spot;
      } catch { return null; }
    },
    screenSpot() { const {top, bottom} = spotRoom(); return spotAtLine(view.dom, top + (bottom - top) / 4); },
    goTo(spot) {
      const found = findSpot(view.dom, spot); if (!found) { view.focus(); return false; }
      try { view.dispatch(view.state.tr.setSelection(pm.TextSelection.near(view.state.doc.resolve(view.posAtDOM(found.node, found.offset))))); } catch { /* 커서를 둘 수 없는 자리면 보이기만 */ }
      view.focus();
      const {top, bottom, scroller} = spotRoom();
      const shown = showSpot(findSpot(view.dom, spot), spot.y, {top: top + 8, bottom: top + (bottom - top) / 2, scroller});
      seeCaret(); return shown;
    },
    insertPhoto: ({src, end = false} = {}) => insertPhotoNode(src, {end}),
    destroy() {
      resize?.disconnect(); subResize?.disconnect(); headWatch?.disconnect(); phone?.removeEventListener?.('change', syncLayout); cancelAnimationFrame(fitFrame); clearTimeout(noteTimer);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
      window.removeEventListener('pointerup', syncSelection, true);
      window.removeEventListener('scroll', followPop, true);
      window.removeEventListener('scroll', followQuote, true);
      window.removeEventListener('resize', followQuote);
      fmtPop?.destroy();
      window.removeEventListener('resize', followPop);
      window.visualViewport?.removeEventListener('resize', followPop);
      window.visualViewport?.removeEventListener('scroll', followPop);
      window.removeEventListener('mouseup', release, true);
      stopUploads(); stopLocalWatch(); for (const local of localPhotos.keys()) { try { URL.revokeObjectURL(local); } catch { /* nothing to release */ } } localPhotos.clear(); upRows.destroy(); for (const url of upPreview.values()) URL.revokeObjectURL(url); upPreview.clear();
      endPosMode(); lineGone = true; touchPhone?.removeEventListener?.('change', syncTableGrips); lineGrip?.destroy(); blockPart?.destroy(); noteLinkPart?.destroy(); gtaskPart?.destroy();
      view.destroy();
      if (leadAt?.parent?.isConnected) leadAt.parent.insertBefore(lead, leadAt.next?.parentNode === leadAt.parent ? leadAt.next : null);
      root.remove();
    },
  };
}
