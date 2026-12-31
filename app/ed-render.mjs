// ED-통합편집기 ①a: draws a saved document (ed1) as reading DOM, without the editor library. Web2 read views and the Web1
// page reader (through sr-render.mjs) use this one drawing, with the look in ed-doc.css (class names ed-*).
// Safety: the document is cleaned first (ed-schema.mjs cleanDoc, an allowlist); everything is drawn with createElement and
// textContent; links open only http(s)·mailto in a new tab with noopener. A shared-page photo is drawn as an image only when
// the reader passes a short-lived https address for that id (ED-② the Web1 reader gets them from the page-read function); without
// one it stays a place with its description. Nothing else is ever fetched, except NOTE-유튜브보기: when the caller asks for
// {videos:true} (Web2 note·update·diary read views; never the Web1 reader or the editor), a YouTube link gets a small video box
// under its line (video-embed.mjs: a thumbnail, and the youtube-nocookie player only after ▶ is pressed).
// The Web1 reader imports this file, so it keeps to syntax older Samsung Internet parses: no ?. ?? replaceChildren
// structuredClone .at( (BUG-공유페이지삼성). Class and id names never contain "share".
import {cleanDoc, safeHref, widthsOfRow, tableLayout, pagePhotoId, fileHref, fileSizeText, PHOTO_STACK_LINES, leadShape, quoteSourceIds} from './ed-schema.mjs';
import {addVideoBoxes, autoLink} from './video-embed.mjs';

function make(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}
// ED-기본기보강: center·right·justify and indent 1–8 (cleanDoc already allowed only these values).
function withAlign(node, attrs) {
  if (attrs && (attrs.align === 'center' || attrs.align === 'right' || attrs.align === 'justify')) node.classList.add('ed-' + attrs.align);
  if (attrs && attrs.indent > 0) node.classList.add('ed-indent-' + attrs.indent);
  return node;
}
// 사진 정렬: 값이 없는 옛 사진은 가운데, 새로 지정한 왼쪽·가운데·오른쪽만 따른다.
function withPhotoAlign(node, attrs) {
  var al = attrs && (attrs.align === 'left' || attrs.align === 'right') ? attrs.align : 'center';
  node.classList.add('ed-' + al);
  return node;
}
// 그림 가로 크기(width, px): 글 폭을 넘지 않게 CSS max-width:100%가 막는다. 값 모양은 cleanDoc(ed-schema)가 이미 정수·범위로 걸렀다.
function withWidth(fig, attrs) {
  if (attrs && (attrs.wrap === 'left' || attrs.wrap === 'right')) { fig.classList.add('ed-wrap-' + attrs.wrap); return fig; }
  if (attrs && typeof attrs.width === 'number' && attrs.width > 0) { fig.classList.add('ed-photo-sized'); fig.style.width = attrs.width + 'px'; }
  return fig;
}
// 사진 보이는 부분·전체 보이기(이슈 3703)·칸 자르기 배율(이슈 3663): 값은 cleanDoc이 이미 정수·범위로 걸렀다. 모양은 CSS(ed-doc.css)가 변수 3개와 .ed-whole로 그린다(편집기 ed-editor.js photoView와 같은 이름).
function withPhotoLook(fig, attrs) {
  if (!attrs) return fig;
  if (typeof attrs.posx === 'number') fig.style.setProperty('--ed-pos-x', attrs.posx + '%');
  if (typeof attrs.posy === 'number') fig.style.setProperty('--ed-pos-y', attrs.posy + '%');
  if (typeof attrs.whole === 'number' && attrs.whole > 0) { fig.classList.add('ed-whole'); fig.style.setProperty('--ed-ar', String(attrs.whole / 1000)); if (typeof attrs.width === 'number' && attrs.width > 0) fig.style.setProperty('--ed-h', (attrs.width * 0.75) + 'px'); }
  // 칸에 맞춰 자르기(이슈 3663): 확대 배율(.ed-zoom + --ed-z). 자른 자리는 보이는 부분(--ed-pos-x/y)과 함께 CSS가 그린다(원본 사진 그대로).
  else if (typeof attrs.zoom === 'number' && attrs.zoom > 100) { fig.classList.add('ed-zoom'); fig.style.setProperty('--ed-z', String(attrs.zoom / 100)); }
  return fig;
}
// The address handed in for one photo src, only when it is an https address.
function photoAddress(src) {
  var id = pagePhotoId(src);
  if (!id || !MEDIA) return '';
  var url = Object.prototype.hasOwnProperty.call(MEDIA, id) ? MEDIA[id] : '';
  return typeof url === 'string' && url.indexOf('https://') === 0 ? url : '';
}
var MEDIA = null;
var MARK_TAG = {strong:'strong', em:'em', underline:'u', strike:'s'};

function inline(parent, list) {
  for (var i = 0; i < (list || []).length; i++) {
    var n = list[i];
    if (n.type === 'hard_break') { parent.appendChild(document.createElement('br')); continue; }
    var node = document.createTextNode(n.text || ''), marks = n.marks || [];
    for (var m = marks.length - 1; m >= 0; m--) {
      var mark = marks[m], wrap;
      if (mark.type === 'link') {
        var href = safeHref(mark.attrs && mark.attrs.href);
        if (!href) continue;
        wrap = make('a', 'ed-link');
        wrap.href = href; wrap.target = '_blank'; wrap.rel = 'noopener noreferrer';
      } else if (mark.type === 'color') wrap = make('span', 'ed-c ed-c-' + mark.attrs.color);
      else if (mark.type === 'highlight') wrap = make('mark', 'ed-hl ed-hl-' + mark.attrs.color);
      // QUOTEJUMP: 인용한 원래 글(옅은 점선 밑줄). 인용 칸을 누르면 여기로 온다(quote-jump.js).
      else if (mark.type === 'quote_src') { wrap = make('span', 'ed-qsrc'); wrap.setAttribute('data-qsrc', mark.attrs.id); }
      else if (MARK_TAG[mark.type]) wrap = make(MARK_TAG[mark.type]);
      else continue;
      wrap.appendChild(node);
      node = wrap;
    }
    parent.appendChild(node);
  }
  return parent;
}
// ED-빈줄읽기: the editor (ProseMirror) puts one line break in an empty paragraph or heading, and after a line break that ends
// one, so that line keeps a line's height. The reading drawing does the same here (one place), so a blank line typed in the
// editor stands at the same place when read. Nothing in the saved form changes.
function textBlock(node, list) {
  var last = (list || [])[(list || []).length - 1];
  inline(node, list);
  if (!last || last.type === 'hard_break') node.appendChild(make('br', 'ed-trail'));
  return node;
}

function block(n) {
  var a = n.attrs || {};
  switch (n.type) {
    case 'paragraph': return withAlign(textBlock(make('p', 'ed-p ed-' + (a.style || 'body2')), n.content), a);
    case 'heading': return withAlign(textBlock(make('h' + (a.level + 1), 'ed-h ed-h' + a.level), n.content), a);
    case 'blockquote': {
      var bq = blocks(make('blockquote', 'ed-quote'), n.content);
      // QUOTEJUMP: 원래 글을 기억하는 인용. 원래 글 표시가 문서에 남아 있으면 연결(ed-quote-link), 없으면 '원래 글 없음'(인용한 글은 그대로).
      if (a.src) {
        bq.setAttribute('data-quote-src', a.src);
        if (QSRC && QSRC[a.src]) bq.classList.add('ed-quote-link');
        else { bq.classList.add('ed-quote-gone'); bq.appendChild(make('span', 'ed-quote-meta', '원래 글 없음')); }
      }
      return bq;
    }
    case 'bullet_list': return blocks(make('ul', 'ed-ul ed-ul-' + (a.marker || 'auto')), n.content);
    case 'ordered_list': {
      var ol = blocks(make('ol', 'ed-ol ed-ol-' + (a.marker || 'auto')), n.content);
      if (a.order && a.order !== 1) ol.setAttribute('start', String(a.order));
      return ol;
    }
    // NOTE-노션편집 ①(나) 할 일 체크: a ticked item reads ticked (ed-doc.css draws the box; reading never changes it).
    case 'list_item': {
      var li = blocks(make('li', a.checked ? 'ed-done' : ''), n.content);
      if (a.checked) li.setAttribute('data-checked', 'true');
      // S69-97: options.tasks (Web2 note read view only) marks a check linked to a Google task, so the view can show Google's state.
      if (TASKS && a.gtask) { li.classList.add('ed-gtask'); li.setAttribute('data-gtask', a.gtask); }
      return li;
    }
    // NOTE-노션편집 ①(나) 접기: <details> (a reader opens and closes it, no script), its first paragraph the fold line. Saved folded = closed.
    case 'toggle': {
      var det = make('details', 'ed-toggle');
      if (a.open !== false) det.setAttribute('open', '');
      var list = n.content || [], head = list[0], sum = make('summary', 'ed-toggle-sum');
      // TGH1(요청 3973): a heading ▸ line is the same heading as anywhere else (h2~h4 inside <summary>, same size and level).
      var headLine = head && (head.type === 'paragraph' || head.type === 'heading');
      if (head && head.type === 'heading') { sum.className = 'ed-toggle-sum ed-toggle-sum-h ed-toggle-sum-h' + head.attrs.level; sum.appendChild(block(head)); }
      else if (headLine) textBlock(sum, head.content); else sum.appendChild(make('br', 'ed-trail'));
      // UI-접기꺾쇠: the site's one fold sign (turned when the <details> is open, ui-standard.css; the share page has its own copy of the look).
      var chev = make('i', 'kptu-chev'); chev.setAttribute('aria-hidden', 'true'); sum.insertBefore(chev, sum.firstChild);
      det.appendChild(sum);
      det.appendChild(blocks(make('div', 'ed-toggle-body'), headLine ? list.slice(1) : list));
      return det;
    }
    // 좌우 칸(NOTE-칸세로선, 요청 3681): 편집기와 같은 모양(ed-doc.css .ed-cols — 두 칸 사이 세로 구분선, 왼쪽 몫 --ed-split).
    case 'columns': {
      var cols = make('div', 'ed-cols'), inner = make('div', 'ed-cols-in');
      if (a.split) cols.style.setProperty('--ed-split', a.split + '%');
      for (var ci = 0; ci < (n.content || []).length; ci++) inner.appendChild(blocks(make('div', 'ed-col'), n.content[ci].content));
      cols.appendChild(inner);
      return cols;
    }
    // NTR2 기록 노트: 날짜 줄 = 날짜 칩 + 한 줄, 상세·결과 = 안의 블록(서버가 맞추는 블록이라 테두리로 표시만).
    case 'record_line': {
      var rec = make('div', 'ed-rec-line');
      rec.setAttribute('data-rid', a.rid);
      // NRI2: 날짜 칩 = 조직 기록에 등록된 날짜(채운 칩 + ✓는 ed-doc.css). 읽기 이름도 같은 뜻으로.
      if (a.date) { var recDay = make('span', 'ed-rec-date', a.date.replace(/-/g, '.')); recDay.setAttribute('title', '기록에 등록된 날짜'); rec.appendChild(recDay); }
      var recText = make('span', 'ed-rec-text');
      inline(recText, n.content);
      rec.appendChild(recText);
      return rec;
    }
    // NRI2 A-2: 모양만 같은 날짜 줄(조직 노트 밖) — 테두리만 있는 칩, ✓ 없음. 읽기 이름 '날짜(등록 안 됨)'.
    case 'date_line': {
      var dl = make('div', 'ed-rec-line ed-date-line');
      var dlDay = make('span', 'ed-rec-date', a.date.replace(/-/g, '.'));
      dlDay.setAttribute('title', '날짜(등록 안 됨)');
      dl.appendChild(dlDay);
      var dlText = make('span', 'ed-rec-text');
      inline(dlText, n.content);
      dl.appendChild(dlText);
      return dl;
    }
    case 'record_detail': case 'record_body': {
      var recBox = blocks(make('div', 'ed-rec-block ed-' + n.type.replace('_', '-')), n.content);
      recBox.setAttribute('data-rid', a.rid);
      return recBox;
    }
    case 'horizontal_rule': return make('hr', 'ed-hr');
    // 세로 구분선(S87-04): 가운데에 서는 짧은 세로 선 하나(편집기와 같은 모양, ed-doc.css .ed-vr).
    case 'vertical_rule': { var vr = make('div', 'ed-vr'); vr.setAttribute('role', 'separator'); vr.setAttribute('aria-orientation', 'vertical'); return vr; }
    case 'code_block': {
      var pre = make('pre', 'ed-code'), text = '';
      for (var i = 0; i < (n.content || []).length; i++) text += n.content[i].text || '';
      pre.appendChild(make('code', '', text));
      return pre;
    }
    case 'image': {
      var address = photoAddress(a.src);
      if (address) {
        var pic = withPhotoLook(withWidth(withPhotoAlign(make('figure', 'ed-photo'), a), a), a);
        var img = make('img', 'ed-photo-img');
        img.alt = a.alt || '';
        img.setAttribute('loading', 'lazy');
        img.setAttribute('decoding', 'async');
        img.setAttribute('referrerpolicy', 'no-referrer');
        img.src = address;
        pic.appendChild(img);
        if (a.alt) pic.appendChild(make('figcaption', 'ed-photo-cap', a.alt));
        return pic;
      }
      var fig = withPhotoLook(withWidth(withPhotoAlign(make('figure', 'ed-photo is-place'), a), a), a);
      // ED③ 노트: a note photo (drive:<file id>) is drawn as a place here; the owner-only note screen fills it from the note's own
      // attachments (basket-notes.js). The id is not an address, and Web1 never has such photos.
      if (typeof a.src === 'string' && a.src.indexOf('drive:') === 0) fig.setAttribute('data-ed-drive', a.src.slice(6));
      if (a.alt) fig.setAttribute('data-alt', a.alt);
      fig.setAttribute('role', 'img');
      fig.setAttribute('aria-label', a.alt ? '사진: ' + a.alt : '사진');
      fig.appendChild(make('span', 'ed-photo-mark', a.wait && !a.src ? '사진 올리는 중…' : '사진'));
      if (a.wait && !a.src) fig.setAttribute('data-ed-wait', a.wait);
      if (a.alt) fig.appendChild(make('figcaption', 'ed-photo-cap', a.alt));
      return fig;
    }
    // S48-21 사진 나란히: the photos of one row side by side, as high as each other (ed-doc.css; a phone wraps them).
    case 'photo_row': {
      var line = make('div', 'ed-photo-row');
      line.setAttribute('data-count', String((n.content || []).length));
      blocks(line, n.content);
      if (a.look === 'lead') return leadPhotos(line);
      return stackPhotos(line, n);
    }
    // S48-21 [파일]: a small card (name · size). A note's own file opens its Drive page (the owner's Drive login decides who sees it);
    // any other src stays a card with no link.
    // NTB2 하위 노트 블록: 노트 그림 + 제목 한 줄(그 노트로 가는 링크). Web2 노트 읽기 화면만 options.subnote(id → {title, href}, 못 보이면 null)를 준다 —
    // 그 밖(공유 페이지·Web1·다른 읽기)은 그리지 않는다(비공개 노트 제목이 새지 않게, docs/design/note-child-blocks.md 5절).
    case 'subnote': {
      var got = SUBNOTE ? SUBNOTE(a.id) : null;
      if (!got || !got.title) return null;
      var title = got.title, link = safeHref(got.href || '');
      var row = make('a', 'ed-subnote');
      if (link) row.setAttribute('href', link);
      row.setAttribute('data-subnote', a.id);
      var mark = make('span', 'ed-subnote-mark'); mark.setAttribute('aria-hidden', 'true');
      row.appendChild(mark);
      row.appendChild(make('span', 'ed-subnote-name', title));
      return row;
    }
    // 기록 넣기 01: 넣은 기록은 options.embed를 준 화면(노트 읽기)에서만 빈 틀을 그린다. 공유 페이지·블로그·다른 읽기에는 아무것도 없다.
    case 'record_embed': {
      if (!EMBED) return null;
      var slot = make('div', 'ed-embed');
      slot.setAttribute('data-embed-kind', a.kind);
      slot.setAttribute('data-embed-id', a.id);
      slot.setAttribute('data-embed-look', a.look || '');
      return slot;
    }
    // 노트 달력 블록(요청 4349): options.calendar(칸, 설정)를 준 화면(주인의 노트 읽기)만 일정을 읽어 채운다. 그 밖(공유 페이지·블로그)은 자리 한 줄 — 일정을 부르지 않는다.
    case 'calendar': {
      var cal = make('div', 'ed-cal');
      if (CALENDAR) CALENDAR(cal, a);
      else { cal.classList.add('is-place'); cal.textContent = '달력 — 공유 페이지에서는 일정이 보이지 않아요'; }
      return cal;
    }
    case 'file': {
      var href = fileHref(a.src), card = make(href ? 'a' : 'div', 'ed-file');
      if (href) { card.setAttribute('href', href); card.setAttribute('target', '_blank'); card.setAttribute('rel', 'noopener noreferrer'); }
      card.appendChild(make('span', 'ed-file-mark', '파일'));
      card.appendChild(make('span', 'ed-file-name', a.name || '파일'));
      var size = fileSizeText(a.size);
      if (size) card.appendChild(make('span', 'ed-file-size', size));
      return card;
    }
    case 'table': {
      var wrap = make('div', 'ed-table-wrap'), table = make('table', 'ed-table'), body = make('tbody');
      // Column widths dragged in the editor: the same proportions for every reader (ed-schema.mjs tableLayout).
      var first = (n.content || [])[0], firstCells = [];
      for (var f = 0; first && f < (first.content || []).length; f++) firstCells.push(first.content[f].attrs || {});
      var lay = tableLayout(widthsOfRow(firstCells));
      if (lay) {
        table.classList.add('ed-fixed');
        table.style.width = lay.width + 'px';
        var group = make('colgroup');
        for (var k = 0; k < lay.cols.length; k++) { var col = make('col'); col.style.width = lay.cols[k]; group.appendChild(col); }
        table.appendChild(group);
      }
      for (var r = 0; r < (n.content || []).length; r++) {
        var row = make('tr'), cells = n.content[r].content || [], rowH = (n.content[r].attrs || {}).height;
        if (rowH) row.style.height = rowH + 'px';
        for (var c = 0; c < cells.length; c++) {
          var cell = blocks(make(cells[c].type === 'table_header' ? 'th' : 'td'), cells[c].content);
          var ca = cells[c].attrs || {};
          if (ca.shade) cell.className = 'ed-sh ed-sh-' + ca.shade;
          if (ca.colspan > 1) cell.setAttribute('colspan', String(ca.colspan));
          if (ca.rowspan > 1) cell.setAttribute('rowspan', String(ca.rowspan));
          row.appendChild(cell);
        }
        body.appendChild(row);
      }
      table.appendChild(body);
      wrap.appendChild(table);
      return withAlign(wrap, {indent: (n.attrs || {}).indent});
    }
    default: return null;
  }
}
// 사진 묶음 위아래 붙임(S87-03): 사진마다 줄 번호가 있으면 같은 크기 칸으로 줄지어 놓고, 세로로 PHOTO_STACK_LINES줄 넘는 사진은
// '+N장 펼치기'로 접는다(그 자리에서 펼침·접음, 글자 없는 상태로 저장되지 않음). 줄 번호가 없으면 옛 한 줄 묶음 그대로.
function stackPhotos(line, n) {
  var list = n.content || [], figs = line.children, cols = 0, lines = 0, counts = [], i;
  for (i = 0; i < list.length; i++) if (!list[i].attrs || typeof list[i].attrs.row !== 'number') return line;
  for (i = 0; i < list.length && i < figs.length; i++) {
    var r = list[i].attrs.row;
    counts[r] = (counts[r] || 0) + 1; if (r + 1 > lines) lines = r + 1;
    figs[i].style.gridRow = String(r + 1);
    if (r >= PHOTO_STACK_LINES) figs[i].classList.add('ed-over');
  }
  for (i = 0; i < counts.length; i++) if ((counts[i] || 0) > cols) cols = counts[i];
  line.classList.add('ed-stack');
  line.style.setProperty('--ed-cols', String(cols));
  var tile = n.attrs && n.attrs.tile;
  if (tile) line.style.setProperty('--ed-tile', tile + 'px');
  if (lines > PHOTO_STACK_LINES) {
    var hidden = 0; for (i = 0; i < list.length; i++) if (list[i].attrs.row >= PHOTO_STACK_LINES) hidden++;
    line.classList.add('is-folded');
    var more = make('button', 'ed-stack-more', '+' + hidden + '장 펼치기');
    more.setAttribute('type', 'button'); more.setAttribute('aria-expanded', 'false');
    more.addEventListener('click', function () {
      var open = line.classList.toggle('is-open');
      line.classList.toggle('is-folded', !open);
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
      more.textContent = open ? '접기' : '+' + hidden + '장 펼치기';
    });
    var wrap = make('div', 'ed-stack-wrap'), frame = make('div', 'ed-stack-frame');
    frame.appendChild(line); wrap.appendChild(frame); wrap.appendChild(more);
    return wrap;
  }
  var solo = make('div', 'ed-stack-wrap'), box = make('div', 'ed-stack-frame');
  box.appendChild(line); solo.appendChild(box);
  return solo;
}
// 대표 1장 + 작은 사진 격자(요청 3713): 첫 사진이 큰 칸, 나머지는 작은 칸 PHOTO_LEAD_SMALL장까지. 더 있으면 마지막 작은 칸에 '+N'을 겹친다
// (안 보이는 사진도 문서에 남아 크게 보기에서 넘겨 본다 — '+N' 칸을 누르면 그 사진부터 크게 보기). 칸 배치·'+N'은 ed-doc.css .ed-lead 한 곳
// (편집기와 같은 규칙: data-lead-k = 보이는 작은 칸 수, --ed-more = '+N' 글자, is-folded = 접힘).
function leadPhotos(line) {
  var shape = leadShape(line.children.length);
  line.classList.add('ed-lead');
  line.setAttribute('data-lead-k', String(shape.k));
  if (shape.more > 0) {
    line.classList.add('is-folded');
    line.style.setProperty('--ed-more', '"+' + shape.more + '"');
  }
  return line;
}
function blocks(parent, list) {
  for (var i = 0; i < (list || []).length; i++) {
    var node = block(list[i]);
    // 글 폭 넘게 보기(NOTE-글폭 사진): 켠 블록은 글 폭 선을 넘는다(CSS .ed-wide). cleanDoc이 사진·사진 묶음·표에만 남긴 값이다.
    if (node && list[i].attrs && list[i].attrs.wide === true && node.classList) node.classList.add('ed-wide');
    if (node) parent.appendChild(node);
  }
  return parent;
}

// The document as one <div class="ed-doc">. A value that is not a document draws an empty box.
// media: {photo id: https address} for the photos of this page, or nothing.
// options.videos: true draws the YouTube video boxes (NOTE-유튜브보기). Off by default (the Web1 reader passes only media).
// options.links: false = 편집기 안에 그리는 덩이(쓰는 중인 글은 글자 그대로). 그 밖에는 링크 표시 없는 http(s) 주소도 누를 수 있다(video-embed.mjs autoLink, 요청 4944).
// options.subnote: NTB2 — a function (note id → title, or null to leave the block out). Without it no subnote block is drawn.
// options.calendar: 노트 달력 블록 — 함수(빈 칸 요소, 설정)가 그 칸을 채운다. 없으면 자리 한 줄만.
// options.embed: 기록 넣기 — true면 넣은 기록마다 빈 틀(div.ed-embed)을 그린다. 없으면 그리지 않는다.
var TASKS = false, SUBNOTE = null, QSRC = null, EMBED = false, CALENDAR = null;
export function renderDoc(value, media, options) {
  var box = make('div', 'ed-doc');
  var clean = cleanDoc(value);
  MEDIA = media && typeof media === 'object' ? media : null;
  TASKS = !!(options && options.tasks === true);
  QSRC = clean ? quoteSourceIds(clean.doc.content) : null;
  SUBNOTE = options && typeof options.subnote === 'function' ? options.subnote : null;
  EMBED = !!(options && options.embed);
  CALENDAR = options && typeof options.calendar === 'function' ? options.calendar : null;
  try { if (clean) blocks(box, clean.doc.content); } finally { MEDIA = null; TASKS = false; SUBNOTE = null; QSRC = null; EMBED = false; CALENDAR = null; }
  if (!options || options.links !== false) autoLink(box);
  if (options && options.videos === true) addVideoBoxes(box);
  return box;
}
