// 보드 링크 공유 — 받는 사람 화면(docs/design/board-share-security.md, 모양 docs/design/board-share-prototype.md).
// share.js가 보드 공유본({kind:'board'})을 받았을 때만 import()로 불러온다. 받은 사본은 서버가 허용 목록으로 거른 것이고,
// 이 화면은 글자를 캔버스 fillText와 textContent로만 그린다(HTML로 넣지 않는다). 기기에 아무것도 저장하지 않는다.
// 문법은 share.js와 같이 옛 삼성 인터넷이 읽는 수준으로 둔다(?. ?? 없음).
var FAR_Z = 0.45, Z_MIN = 0.04, Z_MAX = 2.5;
var FONT_PX = {1: 12, 2: 14, 3: 17, 4: 21, 5: 28, 6: 36, 7: 48, 8: 64};
var FONT = '-apple-system,BlinkMacSystemFont,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
var KIND_NAME = {note: '노트', file: '파일', locked: '잠긴 노트', photo: '사진'};

function el(tag, cls, text) {
  var node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
function dayText(iso) { var d = new Date(iso); return isNaN(d) ? '' : (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

// 사본 → 그릴 모양(자리·크기 기본값, 접힌 가지 아래는 뺌, 깊이).
export function boardModel(board) {
  var byId = {}, boxes = [], i;
  for (i = 0; i < board.boxes.length; i++) byId[board.boxes[i].id] = board.boxes[i];
  var hidden = function (b) { for (var p = byId[b.parent], n = 0; p && n < 5000; p = byId[p.parent], n++) if (p.collapsed) return true; return false; };
  var depth = function (b) { var d = 0; for (var p = byId[b.parent]; p && d < 5000; p = byId[p.parent]) d++; return d; };
  for (i = 0; i < board.boxes.length; i++) {
    var b = board.boxes[i];
    if (hidden(b)) continue;
    var card = b.kind === 'note' || b.kind === 'file' || b.kind === 'locked';
    boxes.push({id: b.id, kind: b.kind, x: b.x, y: b.y, w: b.w || (card ? 210 : b.kind === 'photo' ? 200 : 180), h: b.h || (b.kind === 'photo' ? 150 : 40),
      text: typeof b.text === 'string' ? b.text : '', parent: b.parent || null, depth: depth(b), z: b.z || 0, color: b.color, shape: b.shape, font: b.font, bold: !!b.bold,
      align: b.align, photo: b.photo || null, crop: b.crop || null, src: b});
  }
  var shown = {};
  for (i = 0; i < boxes.length; i++) shown[boxes[i].id] = boxes[i];
  var lines = board.lines.filter(function (l) { return (!l.from || shown[l.from]) && (!l.to || shown[l.to]); });
  boxes.sort(function (a, c) { return a.z - c.z; });
  return {boxes: boxes, byId: shown, lines: lines};
}
export function boundsOf(boxes) {
  if (!boxes.length) return {x: 0, y: 0, w: 1, h: 1};
  var a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (var i = 0; i < boxes.length; i++) { var q = boxes[i]; a = Math.min(a, q.x); b = Math.min(b, q.y); c = Math.max(c, q.x + q.w); d = Math.max(d, q.y + q.h); }
  return {x: a, y: b, w: Math.max(1, c - a), h: Math.max(1, d - b)};
}
// 범위가 화면에 들어오는 보기(배율·자리).
export function fitTo(r, width, height, pad, maxZ) {
  var z = clamp(Math.min((width - pad * 2) / r.w, (height - pad * 2) / r.h), Z_MIN, maxZ);
  return {z: z, x: (width - r.w * z) / 2 - r.x * z, y: (height - r.h * z) / 2 - r.y * z};
}
function edgePoint(q, toward) {
  var cx = q.x + q.w / 2, cy = q.y + q.h / 2, dx = toward.x - cx, dy = toward.y - cy;
  if (!dx && !dy) return {x: cx, y: cy};
  var s = Math.min(dx ? (q.w / 2) / Math.abs(dx) : Infinity, dy ? (q.h / 2) / Math.abs(dy) : Infinity);
  return {x: cx + dx * s, y: cy + dy * s};
}

export function showBoard(main, board) {
  while (main.firstChild) main.removeChild(main.firstChild);
  document.body.classList.add('is-board');
  main.removeAttribute('aria-busy');
  document.title = (board.title || '보드') + ' · 공유 페이지';
  var M = boardModel(board), all = boundsOf(M.boxes);
  var V = {x: 0, y: 0, z: 1}, W = 0, H = 0, DPR = 1, focus = null, need = false, panel = null, backs = 0;
  var images = {};

  var bar = el('div', 'sb-bar');
  var title = el('h1', 'sb-title', board.title || '보드');
  var find = el('input', 'sb-find'); find.type = 'search'; find.placeholder = '찾기'; find.setAttribute('aria-label', '보드에서 찾기'); find.autocomplete = 'off';
  var bList = el('button', 'sb-btn', '주제 목록'); bList.type = 'button';
  var bFit = el('button', 'sb-btn', '전체 보기'); bFit.type = 'button';
  bar.appendChild(title); bar.appendChild(find); bar.appendChild(bList); bar.appendChild(bFit);
  var stage = el('div', 'sb-stage');
  var cv = el('canvas', 'sb-map'); cv.tabIndex = 0; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', (board.title || '보드') + ' 지도. 주제 목록 단추로 글 목록을 열 수 있어요.');
  var zoom = el('div', 'sb-zoom');
  var bOut = el('button', 'sb-btn', '－'); bOut.type = 'button'; bOut.setAttribute('aria-label', '작게');
  var bIn = el('button', 'sb-btn', '＋'); bIn.type = 'button'; bIn.setAttribute('aria-label', '크게');
  zoom.appendChild(bOut); zoom.appendChild(bIn);
  var results = el('div', 'sb-results'); results.hidden = true;
  var side = el('aside', 'sb-side'); side.hidden = true; side.setAttribute('aria-label', '자세히');
  var live = el('p', 'sb-live'); live.setAttribute('role', 'status');
  stage.appendChild(cv); stage.appendChild(zoom); stage.appendChild(results); stage.appendChild(side);
  var foot = el('p', 'sb-foot', dayText(board.at) + ' 기준' + (board.until ? ' · ' + dayText(board.until) + '까지' : ''));
  main.appendChild(bar); main.appendChild(stage); main.appendChild(foot); main.appendChild(live);
  var ctx = cv.getContext('2d');
  var css = getComputedStyle(document.documentElement);
  var color = function (name, fallback) { var v = css.getPropertyValue(name).trim(); return v || fallback; };
  var C = {ink: color('--kptu-ink', '#222'), muted: color('--kptu-muted', '#777'), bg: color('--kptu-bg', '#f4f1ea'), surface: color('--kptu-surface', '#fff'), line: color('--kptu-border-strong', '#b9b3a6'), accent: color('--kptu-accent', '#5b6b3a'), tone: []};
  for (var t = 0; t < 8; t++) C.tone.push(color('--ds-note-paper-' + t, '#e9e4d6'));

  function dirty() { if (!need) { need = true; requestAnimationFrame(draw); } }
  function size() {
    var r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    var first = !W;
    W = r.width; H = r.height; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    if (first) V = fitTo(all, W, H, 24, 1);
    dirty();
  }
  function wrap(text, max) {
    var out = [], parts = text.split('\n');
    for (var p = 0; p < parts.length; p++) {
      var line = '', chars = Array.from(parts[p]);
      for (var i = 0; i < chars.length; i++) {
        if (line && ctx.measureText(line + chars[i]).width > max) { out.push(line); line = chars[i]; } else line += chars[i];
      }
      out.push(line);
    }
    return out;
  }
  function photoOf(b) {
    var url = b.photo && board.photos ? board.photos[b.photo] : null;
    if (typeof url !== 'string' || url.indexOf('https://') !== 0) return null;
    if (!images[b.photo]) { var im = new Image(); im.referrerPolicy = 'no-referrer'; im.onload = dirty; im.src = url; images[b.photo] = im; }
    return images[b.photo];
  }
  function drawBox(b, far) {
    var dim = focus && !focus[b.id];
    ctx.globalAlpha = dim ? 0.25 : 1;
    var paper = b.color >= 0 && b.color < 8 ? C.tone[b.color] : (b.kind === 'sticky' ? C.tone[3] : C.surface);
    var bare = b.kind === 'label' || b.shape === 'plain' || b.kind === 'note' || b.kind === 'file';
    if (b.kind === 'photo') {
      var im = photoOf(b);
      ctx.fillStyle = C.surface; ctx.fillRect(b.x, b.y, b.w, b.h);
      if (im && im.complete && im.naturalWidth) {
        var c = b.crop || {x: 0, y: 0, w: 1, h: 1};
        ctx.drawImage(im, c.x * im.naturalWidth, c.y * im.naturalHeight, c.w * im.naturalWidth, c.h * im.naturalHeight, b.x, b.y, b.w, b.h);
      } else { ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.strokeRect(b.x, b.y, b.w, b.h); ctx.setLineDash([]); }
      ctx.globalAlpha = 1; return;
    }
    if (!bare || b.kind === 'locked') {
      ctx.beginPath();
      var r = b.shape === 'pill' ? b.h / 2 : b.shape === 'rect' ? 2 : 8;
      if (b.shape === 'ellipse') ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
      else if (b.shape === 'diamond') { ctx.moveTo(b.x + b.w / 2, b.y); ctx.lineTo(b.x + b.w, b.y + b.h / 2); ctx.lineTo(b.x + b.w / 2, b.y + b.h); ctx.lineTo(b.x, b.y + b.h / 2); ctx.closePath(); }
      else if (ctx.roundRect) ctx.roundRect(b.x, b.y, b.w, b.h, Math.min(r, b.h / 2));
      else ctx.rect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = b.kind === 'locked' ? C.bg : paper; ctx.fill();
      ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
    }
    if (far && b.depth >= 2 && b.kind !== 'label') { ctx.globalAlpha = 1; return; }
    var px = FONT_PX[b.font] || 14, label = b.kind === 'locked' ? '잠긴 노트' : b.text, mark = b.kind === 'note' ? '▤ ' : b.kind === 'file' ? '▣ ' : '';
    ctx.font = (b.bold || (!b.parent && b.kind === 'topic') ? '700 ' : '400 ') + px + 'px ' + FONT;
    ctx.fillStyle = b.kind === 'locked' ? C.muted : C.ink; ctx.textBaseline = 'middle';
    var lines = wrap(mark + label, Math.max(20, b.w - 16)), lh = px * 1.35, top = b.y + b.h / 2 - (lines.length - 1) * lh / 2;
    var al = b.align || (bare ? 'left' : 'center');
    ctx.textAlign = al; var tx = al === 'left' ? b.x + 8 : al === 'right' ? b.x + b.w - 8 : b.x + b.w / 2;
    for (var i = 0; i < lines.length; i++) { var ty = top + i * lh; if (ty > b.y - lh && ty < b.y + b.h + lh) ctx.fillText(lines[i], tx, ty); }
    ctx.globalAlpha = 1;
  }
  function draw() {
    need = false;
    if (!W) return;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(DPR * V.z, 0, 0, DPR * V.z, DPR * V.x, DPR * V.y);
    var far = V.z < FAR_Z, i, a, b, p, q;
    var x0 = -V.x / V.z, y0 = -V.y / V.z, x1 = x0 + W / V.z, y1 = y0 + H / V.z;
    ctx.lineWidth = 1.5 / Math.max(V.z, 0.3); ctx.strokeStyle = C.line;
    for (i = 0; i < M.boxes.length; i++) { // 가지 선
      b = M.boxes[i]; a = b.parent ? M.byId[b.parent] : null;
      if (!a) continue;
      var right = b.x + b.w / 2 >= a.x + a.w / 2, sx = right ? a.x + a.w : a.x, sy = a.y + a.h / 2, ex = right ? b.x : b.x + b.w, ey = b.y + b.h / 2, mx = (sx + ex) / 2;
      ctx.globalAlpha = focus && !(focus[a.id] && focus[b.id]) ? 0.2 : 1;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.bezierCurveTo(mx, sy, mx, ey, ex, ey); ctx.stroke();
    }
    for (i = 0; i < M.lines.length; i++) { // 관계선
      var l = M.lines[i]; a = l.from ? M.byId[l.from] : null; b = l.to ? M.byId[l.to] : null;
      var pc = a ? {x: a.x + a.w / 2, y: a.y + a.h / 2} : {x: l.from_x, y: l.from_y}, qc = b ? {x: b.x + b.w / 2, y: b.y + b.h / 2} : {x: l.to_x, y: l.to_y};
      p = a ? edgePoint(a, qc) : pc; q = b ? edgePoint(b, pc) : qc;
      ctx.globalAlpha = focus && !((a && focus[a.id]) || (b && focus[b.id])) ? 0.2 : 1;
      ctx.strokeStyle = C.accent; ctx.lineWidth = (l.width || 2) / Math.max(V.z, 0.5);
      ctx.setLineDash(l.dash === 'dashed' ? [6, 5] : []);
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      if (typeof l.bend_x === 'number') ctx.quadraticCurveTo(l.bend_x, l.bend_y, q.x, q.y); else ctx.lineTo(q.x, q.y);
      ctx.stroke(); ctx.setLineDash([]);
      if (l.ends !== 'none') { var ang = Math.atan2(q.y - p.y, q.x - p.x), s = 9; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - s * Math.cos(ang - 0.4), q.y - s * Math.sin(ang - 0.4)); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - s * Math.cos(ang + 0.4), q.y - s * Math.sin(ang + 0.4)); ctx.stroke(); }
      if (l.label && !far) { ctx.font = '12px ' + FONT; ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(l.label, (p.x + q.x) / 2, (p.y + q.y) / 2 - 3); }
      ctx.strokeStyle = C.line;
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < M.boxes.length; i++) { b = M.boxes[i]; if (b.x + b.w >= x0 && b.x <= x1 && b.y + b.h >= y0 && b.y <= y1) drawBox(b, far); }
  }
  function zoomAt(f, px, py) {
    var z = clamp(V.z * f, Z_MIN, Z_MAX), k = z / V.z;
    V = {z: z, x: px - (px - V.x) * k, y: py - (py - V.y) * k}; dirty();
  }
  function fitAll() { focus = null; V = fitTo(all, W, H, 24, 1); dirty(); }
  function family(b) { var set = {}; set[b.id] = true; var grew = true; while (grew) { grew = false; for (var i = 0; i < M.boxes.length; i++) { var q = M.boxes[i]; if (q.parent && set[q.parent] && !set[q.id]) { set[q.id] = true; grew = true; } } } return set; }
  function goBox(b) {
    var set = family(b), list = M.boxes.filter(function (q) { return set[q.id]; });
    focus = set; V = fitTo(boundsOf(list), W, H, 48, 1.25); dirty();
    live.textContent = (KIND_NAME[b.kind] ? KIND_NAME[b.kind] + ' ' : '') + (b.text || '');
  }
  function pick(px, py) {
    var x = (px - V.x) / V.z, y = (py - V.y) / V.z;
    for (var i = M.boxes.length - 1; i >= 0; i--) { var b = M.boxes[i]; if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b; }
    return null;
  }
  // 옆 칸(폰은 아래에서 올라옴). 뒤로가기로 먼저 닫힌다.
  function closePanel(fromBack) {
    if (!panel) return;
    panel = null; side.hidden = true; while (side.firstChild) side.removeChild(side.firstChild); results.hidden = true;
    if (!fromBack && backs > 0) { backs--; try { history.back(); } catch (e) { /* 닫히기만 하면 된다 */ } }
    cv.focus();
  }
  function openPanel(kind, heading, fill) {
    if (!panel) { try { history.pushState({sb: 1}, ''); backs++; } catch (e) { /* 뒤로가기 없이도 닫기 단추로 닫는다 */ } }
    panel = kind; while (side.firstChild) side.removeChild(side.firstChild);
    var head = el('div', 'sb-side-head'), close = el('button', 'sb-btn', '닫기'); close.type = 'button';
    close.addEventListener('click', function () { closePanel(false); });
    head.appendChild(el('h2', 'sb-side-title', heading)); head.appendChild(close);
    var body = el('div', 'sb-side-body');
    side.appendChild(head); side.appendChild(body); fill(body); side.hidden = false; close.focus();
  }
  window.addEventListener('popstate', function () { if (panel) { backs = Math.max(0, backs - 1); closePanel(true); } });
  function openBox(b) {
    if (b.kind === 'photo') {
      var im = photoOf(b);
      if (!im) { goBox(b); return; }
      openPanel('photo', '사진', function (body) { var big = el('img', 'sb-photo'); big.alt = ''; big.referrerPolicy = 'no-referrer'; big.src = im.src; body.appendChild(big); });
      return;
    }
    if (b.kind === 'note' || b.kind === 'file' || b.kind === 'locked') {
      openPanel('mat', KIND_NAME[b.kind], function (body) {
        if (b.kind !== 'locked') body.appendChild(el('p', 'sb-mat-title', b.text));
        body.appendChild(el('p', 'sb-mat-note', b.kind === 'locked' ? '보드 주인이 잠가 둔 노트예요.' : '제목만 공유됐어요.'));
      });
      return;
    }
    if (focus && focus[b.id] && Object.keys(focus).length === Object.keys(family(b)).length) fitAll(); else goBox(b);
  }
  function openList() {
    openPanel('list', '주제 목록', function (body) {
      var list = el('ul', 'sb-tree');
      var kids = function (pid) { return M.boxes.filter(function (q) { return (q.parent || null) === pid && q.kind !== 'photo' && (q.text || q.kind === 'locked'); }); };
      var add = function (b, depth) {
        var li = el('li'), btn = el('button', 'sb-row', (KIND_NAME[b.kind] ? '[' + KIND_NAME[b.kind] + '] ' : '') + (b.text || ''));
        btn.type = 'button'; btn.style.paddingLeft = (8 + Math.min(depth, 8) * 14) + 'px';
        btn.addEventListener('click', function () { closePanel(false); goBox(b); });
        li.appendChild(btn); list.appendChild(li);
        kids(b.id).forEach(function (k) { add(k, depth + 1); });
      };
      kids(null).forEach(function (b) { add(b, 0); });
      body.appendChild(list);
    });
  }
  function search() {
    var key = find.value.toLowerCase().replace(/\s+/g, '');
    while (results.firstChild) results.removeChild(results.firstChild);
    if (!key) { results.hidden = true; return; }
    var hits = M.boxes.filter(function (b) { return b.text && b.text.toLowerCase().replace(/\s+/g, '').indexOf(key) >= 0; }).slice(0, 30);
    if (!hits.length) results.appendChild(el('p', 'sb-none', '찾는 글이 없어요'));
    hits.forEach(function (b) {
      var btn = el('button', 'sb-row', b.text); btn.type = 'button';
      btn.addEventListener('click', function () { results.hidden = true; goBox(b); });
      results.appendChild(btn);
    });
    results.hidden = false;
  }

  // 끌기·두 손가락 확대·두 번 누르기 확대·휠.
  var pts = {}, count = 0, moved = false, start = null, lastTap = 0;
  var at = function (e) { var r = cv.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
  cv.addEventListener('pointerdown', function (e) {
    var p = at(e); pts[e.pointerId] = p; count = Object.keys(pts).length; moved = false; start = p;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 잡지 못해도 끌기는 된다 */ }
  });
  cv.addEventListener('pointermove', function (e) {
    if (!pts[e.pointerId]) return;
    var p = at(e), prev = pts[e.pointerId], ids = Object.keys(pts);
    if (ids.length === 2) {
      var other = pts[ids[0] === String(e.pointerId) ? ids[1] : ids[0]];
      var d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(p.x - other.x, p.y - other.y);
      if (d0 > 0) zoomAt(d1 / d0, (p.x + other.x) / 2, (p.y + other.y) / 2);
      moved = true;
    } else if (ids.length === 1) {
      if (start && Math.hypot(p.x - start.x, p.y - start.y) > 6) moved = true;
      if (moved) { V = {z: V.z, x: V.x + p.x - prev.x, y: V.y + p.y - prev.y}; dirty(); }
    }
    pts[e.pointerId] = p;
  });
  var up = function (e) {
    if (!pts[e.pointerId]) return;
    var p = at(e), single = Object.keys(pts).length === 1; delete pts[e.pointerId];
    if (!single || moved || e.type === 'pointercancel') return;
    var now = Date.now(), hit = pick(p.x, p.y);
    if (now - lastTap < 320 && !hit) { zoomAt(1.6, p.x, p.y); lastTap = 0; return; }
    lastTap = now;
    if (hit) openBox(hit); else if (focus) { focus = null; dirty(); }
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', function (e) {
    e.preventDefault();
    var p = at(e);
    if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), p.x, p.y);
    else { V = {z: V.z, x: V.x - (e.shiftKey ? e.deltaY : e.deltaX), y: V.y - (e.shiftKey ? 0 : e.deltaY)}; dirty(); }
  }, {passive: false});
  cv.addEventListener('keydown', function (e) {
    var step = 60;
    if (e.key === '+' || e.key === '=') zoomAt(1.25, W / 2, H / 2);
    else if (e.key === '-') zoomAt(0.8, W / 2, H / 2);
    else if (e.key === '0') fitAll();
    else if (e.key === 'ArrowLeft') { V.x += step; dirty(); } else if (e.key === 'ArrowRight') { V.x -= step; dirty(); }
    else if (e.key === 'ArrowUp') { V.y += step; dirty(); } else if (e.key === 'ArrowDown') { V.y -= step; dirty(); }
    else return;
    e.preventDefault();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel) closePanel(false); });
  bFit.addEventListener('click', fitAll);
  bList.addEventListener('click', openList);
  bIn.addEventListener('click', function () { zoomAt(1.25, W / 2, H / 2); });
  bOut.addEventListener('click', function () { zoomAt(0.8, W / 2, H / 2); });
  find.addEventListener('input', search);
  find.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var first = results.querySelector('button'); if (first) first.click(); } });
  window.addEventListener('resize', size);
  size();
  // 시험·읽기 도구용 숫자(자료 아님): 그린 칸 수와 지금 배율.
  main.dataset.sbBoxes = String(M.boxes.length);
  return {view: function () { return {x: V.x, y: V.y, z: V.z}; }, boxAt: pick, model: M};
}
