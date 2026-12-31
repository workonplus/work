// SHARE-현장공유 PR 2: Web1 read page for one share page (work.bokdoong.com/work/share/?t=<link value>, or #t= for
// links sent before SHARE-미리보기제목).
// The link value is read from the address (a ?t= value is moved after # at once, see below), posted once to the
// share-page-read Edge function as {token}, and kept nowhere else: no storage, no logs, no other request.
// Everything from the server is drawn with textContent; links open only http(s) addresses.
// BUG-공유페이지삼성: the page area id must not look like a social-share widget ("#sharePage" is hidden by the
// Fanboy social list that browser ad blockers use), one failing block draws a short notice instead of blanking the
// page, and the syntax stays at what older Samsung Internet (Chromium 7x) can parse: no ?. ?? or replaceChildren.
// The blocks are drawn by app/sr-render.mjs, the same module the Web2 editor uses for its "as it will look" view.
// BUG-공유링크멈춤: the drawing module is loaded with import() inside start(), so a file that cannot be loaded gives the
// failure notice at once (a failed static import leaves the page on "불러오는 중…" with no way to tell).
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

const ENDPOINT = 'https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/share-page-read';
const TOKEN = /^[0-9a-f]{64}$/;
// SHARE-보관함·HTML공유: short address (name + "-" + 8 letters the DB made), from bokdoong.com/s/<it> via the Worker (?s=).
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-km-np-z2-9]{8}$/;
// An HTML file page runs only in this sandboxed frame (no allow-same-origin: an origin of its own) loaded from ./frame.html,
// a page without this page's strict CSP (a srcdoc frame would inherit it and block the file's scripts and CDN libraries).
export const HTML_SANDBOX = 'allow-scripts allow-popups';
const main = document.getElementById('srMain');

export function tokenFromHash(hash) {
  const match = /^#t=([0-9a-f]{64})$/.exec(String(hash || ''));
  return match && TOKEN.test(match[1]) ? match[1] : null;
}
// SHARE-미리보기제목: links copied from Web2 now carry the value as ?t= so link-preview bots (which never send # to the
// server) can be shown the page title by the Worker. In the browser the value is moved to # at once, so reloads and
// this page's own requests do not send it again, and from then on the page works exactly like a #t= link.
export function tokenFromSearch(search) {
  const match = /^\?t=([0-9a-f]{64})$/.exec(String(search || ''));
  return match && TOKEN.test(match[1]) ? match[1] : null;
}
export function slugFrom(text, mark) {
  const match = new RegExp('^\\' + mark + 's=([a-z0-9-]{11,49})$').exec(String(text || ''));
  return match && SLUG.test(match[1]) ? match[1] : null;
}
function moveSearchTokenToHash() {
  const token = tokenFromSearch(location.search), slug = slugFrom(location.search, '?');
  if (location.hash || (!token && !slug)) return;
  try { history.replaceState(null, '', location.pathname + (token ? '#t=' + token : '#s=' + slug)); } catch (e) { /* the read below still works */ }
}
// What to ask share-page-read for: {token} or {slug}, or null when the address holds neither.
export function askFor(hash, search) {
  const token = tokenFromHash(hash) || (hash ? null : tokenFromSearch(search));
  if (token) return {token};
  const slug = slugFrom(hash, '#') || (hash ? null : slugFrom(search, '?'));
  return slug ? {slug} : null;
}
function showHtml(html, title) {
  while (main.firstChild) main.removeChild(main.firstChild);
  const frame = document.createElement('iframe');
  frame.className = 'sr-html-frame';
  frame.setAttribute('sandbox', HTML_SANDBOX);
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.title = title || '공유 페이지';
  // The frame says when it is ready; only then (and only to that frame) the file is handed over.
  const onMessage = event => {
    if (event.source !== frame.contentWindow || !event.data || event.data.type !== 'kptu-share-frame-ready') return;
    window.removeEventListener('message', onMessage);
    frame.contentWindow.postMessage({type:'kptu-share-html', html}, '*');
  };
  window.addEventListener('message', onMessage);
  frame.src = './frame.html';
  main.appendChild(frame);
  main.removeAttribute('aria-busy');
  document.body.classList.add('is-html');
  document.title = title ? `${title} · 공유 페이지` : '공유 페이지';
}

// 오래 걸려 끊긴 경우: 링크가 꺼진 것과 다르게 알린다. guard.js와 같은 글.
export function renderFailed() {
  const box = el('section', 'sr-closed');
  box.append(el('h1', 'sr-title', '페이지를 불러오지 못했어요'),
    el('p', '', '인터넷 연결을 확인하고 다시 열어 주세요. 계속 안 열리면 링크를 보낸 사람에게 다시 받아 주세요.'));
  return [box];
}
export const READ_TIMEOUT_MS = 15000;
export function renderClosed() {
  const box = el('section', 'sr-closed');
  box.append(el('h1', 'sr-title', '열 수 없는 링크예요'),
    el('p', '', '링크가 꺼졌거나 기한이 지났거나, 주소가 잘못됐을 수 있어요. 링크를 보낸 사람에게 다시 받아 주세요.'));
  return [box];
}
// 요청 5537번: 받은 사람이 고르는 글 폭. 로그인이 없어 서버에 둘 곳이 없고 기기에도 남기지 않으므로, 이 탭이 열려 있는 동안만 html[data-sr-line]에 있다
// (새로 열면 보통). 보내는 사람의 글 폭(앱의 --line-em)은 그 사람 화면 설정이라 공유 자료에 없다. 단추는 글을 그린 화면에만 있다(안내·HTML·보드에는 없음).
const LINE_WIDTHS = [['narrow', '좁게'], ['normal', '보통'], ['wide', '넓게']];
let widthBar = null;
function hideWidthBar() { if (widthBar && widthBar.parentNode) widthBar.parentNode.removeChild(widthBar); }
function showWidthBar() {
  const root = document.documentElement;
  if (!widthBar) {
    widthBar = el('div', 'sr-width');
    widthBar.setAttribute('role', 'group');
    widthBar.setAttribute('aria-label', '글 폭');
    const paint = value => {
      root.setAttribute('data-sr-line', value);
      for (const b of widthBar.children) b.setAttribute('aria-pressed', String(b.getAttribute('data-sr-width') === value));
    };
    for (const [value, label] of LINE_WIDTHS) {
      const b = el('button', '', label);
      b.type = 'button';
      b.setAttribute('data-sr-width', value);
      b.addEventListener('click', () => paint(value));
      widthBar.appendChild(b);
    }
    paint('normal');
  }
  main.parentNode.insertBefore(widthBar, main);
}
function show(nodes, title) {
  while (main.firstChild) main.removeChild(main.firstChild);
  for (const node of nodes) main.appendChild(node);
  main.removeAttribute('aria-busy');
  document.title = title ? `${title} · 공유 페이지` : '공유 페이지';
}

async function start() {
  document.body.classList.remove('is-html');
  document.body.classList.remove('is-board');
  hideWidthBar();
  const ask = askFor(location.hash, location.search);
  if (!ask) { show(renderClosed()); return; }
  let page, media = null, marks = null;
  const drawing = import('../app/sr-render.mjs').catch(() => null);
  const abort = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => { if (abort) abort.abort(); }, READ_TIMEOUT_MS);
  try {
    const response = await fetch(ENDPOINT, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(ask),
      cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', signal: abort ? abort.signal : undefined});
    const data = response.ok ? await response.json() : null;
    if (!data || !data.ok || !data.page || typeof data.page.title !== 'string') throw new Error('closed');
    if (data.page.kind === 'html') {
      if (typeof data.page.html !== 'string' || !data.page.html) throw new Error('closed');
      showHtml(data.page.html, data.page.title);
      return;
    }
    // 보드 링크 공유: 보드 공유본은 따로 그린다(./board.js — 캔버스 한 장, 글자는 fillText·textContent만).
    if (data.page.kind === 'board') {
      const b = data.board;
      if (!b || !Array.isArray(b.boxes) || !Array.isArray(b.lines)) throw new Error('closed');
      const view = await import('./board.js').catch(() => null);
      clearTimeout(timer);
      if (!view) { show(renderFailed()); return; }
      view.showBoard(main, b);
      return;
    }
    if (!Array.isArray(data.page.blocks)) throw new Error('closed');
    page = data.page;
    media = data.media && typeof data.media === 'object' ? data.media : null;
    // 요청 5543번: 주인이 이 링크에 켜 둔 형광펜·댓글(서버가 켠 것만 싣는다 — 이 화면은 보내 달라는 값을 보내지 않는다).
    marks = data.marks && typeof data.marks === 'object' ? data.marks : null;
  } catch (error) {
    // 오래 걸려 끊긴 경우만 '불러오지 못함', 그 밖의 실패는 지금처럼 같은 '열 수 없는 링크' 안내(상태를 구분해 알리지 않는다).
    show(error && error.name === 'AbortError' ? renderFailed() : renderClosed());
    return;
  } finally {
    clearTimeout(timer);
  }
  // Drawing is outside the try above: a drawing problem is not a closed link (renderPage keeps each block apart).
  const sr = await drawing;
  if (!sr) { show(renderFailed()); return; }
  const nodes = sr.renderPage({title:page.title, blocks:sr.trimTop(page.title, page.blocks)}, media);
  // 형광펜·댓글은 화면에 붙이기 전에 글 위에 그려, 처음 보일 때 이미 최종 모양이다(나중에 칠해지며 줄이 밀리지 않게). 받은 글자는 textContent로만 들어간다
  // (app/share-marks.mjs). 그리는 파일을 못 불러오거나 그리다 문제가 나면 글은 그대로 보인다.
  if (marks) {
    const painter = await import('../app/share-marks.mjs').catch(() => null);
    if (painter) {
      try {
        let zone = null;
        for (const n of nodes) { zone = n.querySelector ? n.querySelector('.ed-doc') : null; if (zone) break; }
        const rest = painter.paintShareMarks(zone, marks, {doc: document});
        if (rest) nodes.push(rest);
      } catch (e) { /* 글은 그대로 */ }
    }
  }
  show(nodes, page.title);
  showWidthBar();
  // NOTE-게시 ②·③(설계 5절): 주인이 게시하며 올리지 못한 노트 사진은 자리만 남는다 — 그런 자리가 있으면 안내 한 줄.
  if (main.querySelector('.ed-photo.is-place')) main.appendChild(el('p', 'sr-photo-note', '사진은 이 링크에서 보이지 않아요.'));
}
if (main) {
  moveSearchTokenToHash();
  void start();
  // A different link pasted into the same tab: read again.
  window.addEventListener('hashchange', () => { main.setAttribute('aria-busy', 'true'); void start(); });
}
