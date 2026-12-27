// BLOG ②(docs/design/blog.md 5절): 사용자 블로그 밖 화면 — 게시판 목록 → 글 목록 → 글 본문.
// 주소에서 요청 하나를 만들어 share-page-read 블로그 길에 묻는다(로그인·쿠키·저장소 없음, credentials omit, no-store).
// 서버 글자는 textContent로만, 글 본문은 공유 화면과 같은 그리기(app/sr-render.mjs)로만 그린다.
// V91-BL1 ②(#3786): 화면 하나 = 요청 하나. 서버 응답이 그 화면에 필요한 것(머리·게시판 목록·글 목록·본문)을 함께 준다.
// 블로그 안 링크(게시판·글·첫 화면)는 페이지를 새로 열지 않고 그 자리에서 바꾼다 — 주소창·뒤로가기·새 탭 열기는 보통 링크와 같다
// (주소는 history에 쌓고, 뒤로가기는 방금 본 화면을 다시 묻지 않고 그린다). 화면은 자료가 다 온 뒤 한 번에 바꾼다.
import {el, renderPage} from '../app/sr-render.mjs';
import {askOf, boardHref, postHref, shortDate} from './blog-model.mjs';

const ENDPOINT = 'https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/share-page-read';
const head = document.getElementById('blHead'), main = document.getElementById('blMain');
// 뒤로가기용으로 방금 본 화면 자료만 잠깐 둔다(사진 주소는 5분짜리라 1분 지나면 다시 묻는다). 메모리뿐, 저장소 없음.
const KEEP_MS = 60000;
const seen = new Map();
let turn = 0;

async function ask(body) {
  const response = await fetch(ENDPOINT, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
    cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer'});
  const data = response.ok ? await response.json() : null;
  if (!data || data.ok !== true || !data.blog || typeof data.blog.title !== 'string') throw new Error('none');
  return data;
}
// 한 화면의 자료. 서버가 게시판 목록·글 목록을 함께 주지 않는 옛 판이면(Edge 배포 전) 예전처럼 따로 묻는다.
async function load(want) {
  const data = await ask(want);
  if (want.blog === 'home') return data;
  const [home, list] = await Promise.all([
    Array.isArray(data.boards) ? null : ask({blog: 'home'}),
    want.blog === 'post' && !(data.list && Array.isArray(data.list.posts)) ? ask({blog: 'board', board: data.board.key}) : null,
  ]);
  if (home) { data.boards = home.boards; data.blog = {...data.blog, intro: home.blog.intro}; }
  if (list) data.list = {posts: list.posts, more: list.more};
  return data;
}
function link(href, text, meta, current) {
  const li = el('li'), a = el('a');
  a.href = href;
  a.append(el('span', '', text));
  if (meta) a.append(el('span', 'bl-m', meta));
  if (current) a.setAttribute('aria-current', 'page');
  li.append(a);
  return li;
}
function setHead(blog, intro) {
  while (head.firstChild) head.removeChild(head.firstChild);
  const home = el('a', '', blog.title);
  home.href = '/';
  head.append(home);
  if (intro) head.append(el('span', '', intro));
  // 결정 D: 검색 허용을 켠 블로그만 색인을 연다(기본은 금지 그대로).
  const robots = document.querySelector('meta[name="robots"]');
  if (robots && blog.indexable === true) robots.setAttribute('content', 'index,follow,noarchive');
}
function boardsList(boards, currentKey) {
  const box = el('nav', 'bl-side');
  box.setAttribute('aria-label', '게시판');
  box.append(el('div', 'bl-lh', '게시판'));
  const list = el('ul', 'bl-list');
  for (const b of boards) {
    const href = boardHref(b.key);
    if (href) list.append(link(href, b.name, String(b.count), b.key === currentKey));
  }
  if (!boards.length) box.append(el('p', 'bl-none', '아직 게시판이 없어요.'));
  else box.append(list);
  return box;
}
function postsList(board, posts, page, more, currentKey) {
  const box = el('section', 'bl-board');
  const back = el('a', 'bl-back', '‹ 게시판');
  back.href = '/';
  box.append(back, el('div', 'bl-lh', board.name));
  const list = el('ul', 'bl-list');
  for (const p of posts) {
    const href = postHref(p.key);
    if (href) list.append(link(href, p.title, shortDate(p.date), p.key === currentKey));
  }
  if (!posts.length) box.append(el('p', 'bl-none', '아직 글이 없어요.'));
  else box.append(list);
  if (more) { const a = el('a', 'bl-more', '더 보기'); a.href = boardHref(board.key, page + 1); box.append(a); }
  return box;
}
function show(nodes, step, title) {
  while (main.firstChild) main.removeChild(main.firstChild);
  const cols = el('div', 'bl-cols' + (step === 'post' ? '' : ' is-two'));
  cols.dataset.step = step;
  for (const n of nodes) cols.append(n);
  main.append(cols);
  main.removeAttribute('aria-busy');
  document.title = title;
}
function none() {
  while (main.firstChild) main.removeChild(main.firstChild);
  main.append(el('p', 'bl-none', '없는 주소예요.'));
  main.removeAttribute('aria-busy');
  document.title = '블로그';
}
function draw(want, data) {
  const boards = Array.isArray(data.boards) ? data.boards : [];
  setHead(data.blog, data.blog.intro);
  if (want.blog === 'home') { show([boardsList(boards, null)], 'home', data.blog.title); return; }
  if (want.blog === 'board') {
    show([boardsList(boards, data.board.key), postsList(data.board, data.posts || [], want.page || 0, data.more === true, null)],
      'board', `${data.board.name} · ${data.blog.title}`);
    return;
  }
  const art = el('article', 'bl-art');
  const nodes = renderPage({title: data.post.title, blocks: data.post.blocks}, data.media || null);
  const meta = el('div', 'bl-meta', [shortDate(data.post.date), data.post.updated ? '고침 ' + shortDate(data.post.updated) : '', data.board.name].filter(Boolean).join(' · '));
  art.append(nodes[0], meta, ...nodes.slice(1));
  const back = el('a', 'bl-back', '‹ ' + data.board.name);
  back.href = boardHref(data.board.key);
  art.prepend(back);
  if (art.querySelector('.ed-photo.is-place')) art.append(el('p', 'bl-photo-note', '일부 사진은 보이지 않아요.'));
  const list = data.list || {};
  show([boardsList(boards, data.board.key), postsList(data.board, list.posts || [], 0, list.more === true, data.post.key), art], 'post',
    `${data.post.title} · ${data.blog.title}`);
}
// 주소 하나를 그린다. 늦게 온 앞 요청은 버린다(마지막으로 누른 화면만). y: 뒤로가기 때 돌아갈 세로 위치.
async function open(fromHistory, y) {
  const where = location.pathname + location.search, mine = ++turn;
  const want = askOf(location.pathname, location.search);
  if (!want) { none(); return; }
  const kept = fromHistory ? seen.get(where) : null;
  let data = kept && Date.now() - kept.at < KEEP_MS ? kept.data : null;
  if (!data) {
    if (main.firstChild) main.setAttribute('aria-busy', 'true');
    try { data = await load(want); } catch { if (mine === turn) none(); return; }
    if (mine !== turn) return;
    seen.set(where, {data, at: Date.now()});
  }
  draw(want, data);
  if (typeof y === 'number') window.scrollTo(0, y);
}
// 블로그 안 링크만 그 자리에서: 같은 출처·블로그 주소 모양·새 탭/창·내려받기·보조 키가 아닐 때. 글 속 바깥 링크(새 탭)는 그대로.
function onClick(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.hash || !askOf(url.pathname, url.search)) return;
  e.preventDefault();
  if (url.pathname + url.search === location.pathname + location.search) return;
  try { history.replaceState({y: window.scrollY}, ''); history.pushState({y: 0}, '', url.pathname + url.search); } catch { location.href = url.href; return; }
  void open(false, 0);
}
if (main && head) {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  document.addEventListener('click', onClick);
  window.addEventListener('popstate', e => { void open(true, e.state && typeof e.state.y === 'number' ? e.state.y : 0); });
  void open(false);
}
