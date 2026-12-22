// NOTE-유튜브보기: 글 속 유튜브 링크 아래 작은 영상 칸(16:9). 노트·업데이트·일기 읽기 화면이 쓰는 두 그리기(ed-render.mjs의 doc,
// markdown-view.js의 마크다운)가 이 한 곳을 부른다. 편집기(ed-editor.js)는 부르지 않는다(편집 중에는 링크만).
// 안전 원칙
//   - 링크 주소에서 영상 ID(11자 A-Z a-z 0-9 _ -)와 시작 초만 꺼내고, 재생 주소는 그 값으로 새로 만든다. 글쓴이가 넣은 주소를
//     iframe src에 그대로 넣지 않는다. 허용 주소: youtube.com·www.·m.(watch?v=·shorts/·embed/·live/)·youtu.be/<ID>, http(s)·기본 포트만.
//   - 재생 칸은 youtube-nocookie.com/embed/<ID>만. sandbox(allow-scripts allow-same-origin allow-presentation),
//     allow="fullscreen; picture-in-picture; encrypted-media", referrerpolicy strict-origin-when-cross-origin(유튜브 퍼가기는
//     보낸 곳 주소가 없으면 재생을 거절한다 — 주소 전체가 아니라 사이트 이름만 간다).
//   - ▶를 누르기 전에는 작은 그림(i.ytimg.com/vi/<ID>/mqdefault.jpg) 하나만, 화면에 가까워질 때(lazy) 보낸 곳 없이 부른다.
//     유튜브 쪽 스크립트·쿠키는 ▶를 누른 뒤에만 생긴다.
// 공유 페이지(Web1 읽기 화면)가 ed-render.mjs를 거쳐 이 파일을 읽으므로 옛 삼성 인터넷 문법만 쓴다(?. ?? replaceChildren 없음).

var ID = /^[A-Za-z0-9_-]{11}$/;
var HOSTS = {'youtube.com': 1, 'www.youtube.com': 1, 'm.youtube.com': 1};
var PATH_ID = /^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})\/?$/;
var SHORT_ID = /^\/([A-Za-z0-9_-]{11})\/?$/;
var MAX_START = 86400 * 2;

// "90" · "90s" · "1m30s" · "1h2m3s" → 초. 이상하면 0.
export function startSeconds(value) {
  var text = String(value == null ? '' : value).trim();
  if (!text) return 0;
  var n = 0;
  if (/^\d+s?$/.test(text)) n = parseInt(text, 10);
  else {
    var m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(text);
    if (!m || !(m[1] || m[2] || m[3])) return 0;
    n = (parseInt(m[1] || '0', 10) * 3600) + (parseInt(m[2] || '0', 10) * 60) + parseInt(m[3] || '0', 10);
  }
  return n > 0 && n <= MAX_START ? n : 0;
}

// 링크 주소 → {id, start} 또는 null.
export function youtubeVideo(href) {
  if (typeof href !== 'string' || href.length > 2048) return null;
  var url;
  try { url = new URL(href.trim()); } catch (e) { return null; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password || url.port) return null;
  var host = url.hostname.toLowerCase(), id = '', m;
  if (host === 'youtu.be') { m = SHORT_ID.exec(url.pathname); id = m ? m[1] : ''; }
  else if (HOSTS[host] === 1) {
    if (url.pathname === '/watch' || url.pathname === '/watch/') id = url.searchParams.get('v') || '';
    else { m = PATH_ID.exec(url.pathname); id = m ? m[1] : ''; }
  }
  if (!ID.test(id)) return null;
  return {id: id, start: startSeconds(url.searchParams.get('t') || url.searchParams.get('start'))};
}

export function embedUrl(video) {
  if (!video || !ID.test(video.id)) return '';
  var start = startSeconds(video.start);
  return 'https://www.youtube-nocookie.com/embed/' + video.id + '?autoplay=1&playsinline=1&rel=0' + (start ? '&start=' + start : '');
}
export function thumbUrl(video) {
  return video && ID.test(video.id) ? 'https://i.ytimg.com/vi/' + video.id + '/mqdefault.jpg' : '';
}

function make(tag, className) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

// ▶를 누르면 그 자리에 재생 칸을 만든다(한 번만).
function play(box, video) {
  if (box.getAttribute('data-ed-video-on') === '1') return;
  var src = embedUrl(video);
  if (!src) return;
  var frame = make('iframe', 'ed-video-frame');
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
  frame.setAttribute('allow', 'fullscreen; picture-in-picture; encrypted-media');
  frame.setAttribute('allowfullscreen', '');
  frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  frame.setAttribute('title', '유튜브 영상');
  frame.src = src;
  while (box.firstChild) box.removeChild(box.firstChild);
  box.appendChild(frame);
  box.setAttribute('data-ed-video-on', '1');
}

// 영상 칸 하나: 작은 그림 + ▶ 단추(누르면 재생). 링크 글자는 그대로 두고 그 아래에 붙인다.
export function videoBox(video) {
  var box = make('div', 'ed-video');
  box.setAttribute('data-ed-video', video.id);
  var button = make('button', 'ed-video-play');
  button.type = 'button';
  button.setAttribute('aria-label', '유튜브 영상 재생');
  var img = make('img', 'ed-video-thumb');
  img.alt = '';
  img.setAttribute('loading', 'lazy');
  img.setAttribute('decoding', 'async');
  img.setAttribute('referrerpolicy', 'no-referrer');
  img.addEventListener('error', function () { if (img.parentNode) img.parentNode.removeChild(img); });
  img.src = thumbUrl(video);
  var mark = make('span', 'ed-video-mark');
  // ▶는 CSS(::before)로만 그린다 — 본문 글자(밑줄 자리 찾기·복사)에 섞이지 않게.
  mark.setAttribute('aria-hidden', 'true');
  button.appendChild(img);
  button.appendChild(mark);
  button.addEventListener('click', function (event) { event.preventDefault(); play(box, video); });
  box.appendChild(button);
  return box;
}

var BLOCK_TAGS = {P: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, LI: 1, TD: 1, TH: 1};
// 글자로만 쓴 주소(링크 표시 없이 붙여 넣은 것)도 찾는다. 후보만 고르고, 판정은 youtubeVideo가 한다.
var BARE = /https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/[^\s<>"'()\[\]{}]+/gi;
var MAX_BOXES = 20;

// 링크·글자를 맡는 가장 가까운 문단(중첩 목록은 안쪽 줄이 맡는다). 코드 상자 안·영상 칸 안이면 null.
// whole: 문단 없이 상자 하나로 그린 글(있는 그대로 보기)은 그 상자가 맡는다.
function ownerOf(node, root, whole) {
  for (var at = node.parentNode; at && at.nodeType === 1; at = at.parentNode) {
    if (at.tagName === 'PRE' || at.tagName === 'CODE' || /(^|\s)ed-video(\s|$)/.test(at.className || '')) return null;
    if (at === root) return whole ? root : null;
    if (!whole && BLOCK_TAGS[at.tagName] === 1) return at;
  }
  return null;
}

// 읽기 상자 안 유튜브 주소 → [{owner, video}] (문서 순서, 같은 문단의 같은 영상은 한 번).
function findVideos(root, whole) {
  var found = [], seen = [];
  function add(owner, href) {
    var video = owner ? youtubeVideo(href) : null;
    if (!video) return;
    var key = video.id + ':' + video.start;
    for (var k = 0; k < seen.length; k++) if (seen[k].owner === owner && seen[k].key === key) return;
    seen.push({owner: owner, key: key});
    found.push({owner: owner, video: video});
  }
  var walker = document.createTreeWalker(root, 5 /* SHOW_ELEMENT | SHOW_TEXT */), node;
  while ((node = walker.nextNode()) && found.length < MAX_BOXES) {
    if (node.nodeType === 1) {
      if (node.tagName === 'A' && node.getAttribute('href')) add(ownerOf(node, root, whole), node.getAttribute('href'));
      continue;
    }
    var text = node.nodeValue || '';
    if (text.indexOf('youtu') < 0) continue;
    // 링크 안 글자는 링크가 맡는다.
    var inLink = false;
    for (var up = node.parentNode; up && up !== root; up = up.parentNode) if (up.tagName === 'A') { inLink = true; break; }
    if (inLink) continue;
    var owner = ownerOf(node, root, whole), m;
    BARE.lastIndex = 0;
    while ((m = BARE.exec(text))) add(owner, m[0].replace(/[.,!?;:]+$/, ''));
  }
  return found;
}

// 그려진 읽기 상자 안 유튜브 링크(또는 글자로 쓴 주소)마다 그 문단 바로 뒤에 영상 칸을 붙인다. 목록 줄·표 칸은 그 안 끝에.
// options.whole: 있는 그대로 보기(문단 없는 글 상자) — 칸들을 상자 맨 끝에 붙인다. 한 상자에 최대 20개. 다시 불러도 겹치지 않는다.
export function addVideoBoxes(root, options) {
  if (!root || !root.querySelectorAll || root.querySelector('.ed-video')) return 0;
  var whole = !!(options && options.whole === true), list = findVideos(root, whole), last = {};
  for (var i = 0; i < list.length; i++) {
    var owner = list[i].owner, box = videoBox(list[i].video);
    var inside = owner === root || owner.tagName === 'LI' || owner.tagName === 'TD' || owner.tagName === 'TH';
    if (inside) owner.appendChild(box);
    else {
      // 같은 문단에 칸이 여럿이면 차례대로 그 뒤에 잇는다.
      var prev = null;
      for (var k in last) if (last[k].owner === owner) prev = last[k].box;
      owner.parentNode.insertBefore(box, (prev || owner).nextSibling);
      last[i] = {owner: owner, box: box};
    }
  }
  return list.length;
}

// 요청 4944: '노트 모양'으로 읽는 글 속 인터넷 주소(http·https만)를 누를 수 있는 링크로 바꾸는 한 곳.
// 주소를 가려내는 규칙(끝 문장부호·괄호)도 여기 한 곳이다(record-links.mjs가 가져다 쓴다).
// 이미 그려진 글자 마디를 잘라 <a> 요소로 감쌀 뿐이라 글자는 한 자도 바뀌지 않고, 글을 HTML로 다시 읽지 않는다(innerHTML 없음).
// - 새 탭 + noopener noreferrer. javascript:·data: 같은 다른 주소는 아래 linkHost가 주소로 치지 않는다.
// - 굵게·밑줄·형광펜 때문에 한 주소가 여러 마디로 갈린 때는 마디마다 같은 주소로 감싼다. 줄바꿈(<br>·다음 문단)은 넘지 않는다.
// - 이미 링크인 글, 단추, 입력·고치기 칸, 코드 상자 안은 건드리지 않는다.
// 공유 페이지(Web1 읽기 화면)·블로그가 ed-render.mjs를 거쳐 이 파일을 읽는다. 그 화면이 받는 파일 목록(bokdoong-router)이
// 정해져 있어 새 파일을 늘리지 않고 여기에 둔다. 그러므로 옛 삼성 인터넷 문법만 쓴다(?. ?? replaceChildren 없음).
var URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
var TRAIL = /[.,;:!?'"’”」』>\]}…‥·。、，．！？：；】〉》〕］｝]+$/;
// 닫는 괄호는 주소 안에 짝이 없을 때만 뺀다.
var PAIRS = [['(', ')'], ['（', '）']];
// 도메인(과 포트)만 쓴 주소 바로 뒤의 한글은 조사다(영문 최상위 도메인에 한글이 붙을 수 없다).
var HOST_THEN_HANGUL = /^(https?:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?)[가-힣]+$/i;
// 요청 4956 ①: 경로 뒤에 붙여 쓴 한글은 '끝 한글 덩이 전부가 조사·맺음말'일 때만 뺀다(한글 경로·검색어는 그대로).
// 영문·숫자·닫는 괄호 뒤에서는 아래 조사 모두, '/' 뒤에서는 문서 이름으로 보기 어려운 두 글자 이상만. '='·'_'·'-' 뒤는 늘 주소의 일부.
// 한 글자 조사는 맨 끝에 하나만 뗀다 — 겹치면 낱말이다('가을'·'도로', #4976 검증).
var AFTER_WORD = /([a-z0-9)\]）])(?:(?:에서|에게|에는|에도|에선|으로|까지|부터|처럼|보다|이랑|이라고|이라는|라고|라는|입니다|이에요|예요|이고|이며|참고|참조|확인)+(?:에|로|을|를|은|는|이|가|의|와|과|도|만|랑)?|에|로|을|를|은|는|이|가|의|와|과|도|만|랑)$/i;
// 숫자 뒤의 '도'·'만' 한 글자는 단위로 읽힐 수 있어 둔다(?q=3도, 5만).
function keepUnit(all, head) { return /\d$/.test(head) && /^[도만]$/.test(all.slice(head.length)) ? all : head; }
var AFTER_SLASH = /([^\/]\/)(?:에서|에게|에는|에도|에선|으로|까지|부터|처럼|이라고|이라는|라고|라는|입니다|이에요|예요)+$/;

export function linkHost(url) {
  try {
    var u = new URL(String(url == null ? '' : url));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.hostname.replace(/^www\./i, '');
  } catch (e) { return ''; }
}

function trimUrl(raw) {
  var url = raw;
  for (;;) {
    var next = url.replace(TRAIL, '');
    var cut = next.replace(HOST_THEN_HANGUL, '$1').replace(AFTER_WORD, keepUnit).replace(AFTER_SLASH, '$1');
    for (var i = 0; i < PAIRS.length; i++) {
      if (cut.slice(-1) === PAIRS[i][1] && cut.split(PAIRS[i][1]).length > cut.split(PAIRS[i][0]).length) cut = cut.slice(0, -1);
    }
    if (cut === url) return url;
    url = cut;
  }
}

export function recordLinkParts(line) {
  var text = String(line == null ? '' : line), parts = [], at = 0, m;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text))) {
    var url = trimUrl(m[0]);
    if (!linkHost(url)) continue;
    if (m.index > at) parts.push({text: text.slice(at, m.index)});
    parts.push({url: url});
    at = m.index + url.length;
  }
  if (at < text.length) parts.push({text: text.slice(at)});
  return parts;
}

var JOIN = {SPAN: 1, STRONG: 1, EM: 1, U: 1, S: 1, B: 1, I: 1, MARK: 1, SMALL: 1, FONT: 1, Q: 1};
var SKIP = {A: 1, BUTTON: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1, PRE: 1, CODE: 1, SVG: 1, STYLE: 1, SCRIPT: 1, IFRAME: 1};

function anchor(url) {
  var a = document.createElement('a');
  a.className = 'auto-link';
  a.setAttribute('href', url);
  a.setAttribute('target', '_blank');
  a.setAttribute('rel', 'noopener noreferrer');
  a.setAttribute('data-autolink', '');
  return a;
}

// 한 줄로 이어지는 글자 마디들에서 주소 자리를 찾아 감싼다.
function linkRun(nodes) {
  var text = '', i;
  for (i = 0; i < nodes.length; i++) text += nodes[i].nodeValue || '';
  if (!/https?:\/\//i.test(text)) return 0;
  var parts = recordLinkParts(text), ranges = [], at = 0, count = 0;
  for (i = 0; i < parts.length; i++) {
    var piece = parts[i].url || parts[i].text;
    if (parts[i].url) ranges.push({from: at, to: at + piece.length, url: parts[i].url});
    at += piece.length;
  }
  var start = 0;
  for (i = 0; i < nodes.length; i++) {
    var node = nodes[i], length = (node.nodeValue || '').length;
    // 뒤에서부터 자르면 앞 자리 번호가 그대로다.
    for (var r = ranges.length - 1; r >= 0; r--) {
      var from = Math.max(ranges[r].from - start, 0), to = Math.min(ranges[r].to - start, length);
      if (from >= to) continue;
      if (to < node.nodeValue.length) node.splitText(to);
      var middle = from > 0 ? node.splitText(from) : node;
      var a = anchor(ranges[r].url);
      middle.parentNode.insertBefore(a, middle);
      a.appendChild(middle);
      count++;
      if (from === 0) break;
    }
    start += length;
  }
  return count;
}

export function autoLink(root) {
  if (!root || !root.childNodes || root.isContentEditable) return 0;
  var runs = [], run = [];
  function cut() { if (run.length) runs.push(run); run = []; }
  function walk(node) {
    for (var child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) { run.push(child); continue; }
      if (child.nodeType !== 1) continue;
      var tag = String(child.tagName).toUpperCase();
      if (JOIN[tag] === 1) { walk(child); continue; }
      cut();
      if (SKIP[tag] !== 1 && child.getAttribute('contenteditable') === null) walk(child);
      cut();
    }
  }
  walk(root);
  cut();
  var count = 0;
  for (var i = 0; i < runs.length; i++) count += linkRun(runs[i]);
  return count;
}

// autoLink가 만든 링크만 다시 글자로(접힌 기록 줄은 누르면 펴지는 글이라 링크를 두지 않는다 — text-clamp.js).
export function removeAutoLinks(root) {
  if (!root || !root.querySelectorAll) return;
  var list = root.querySelectorAll('a[data-autolink]');
  for (var i = 0; i < list.length; i++) {
    var a = list[i], parent = a.parentNode;
    while (a.firstChild) parent.insertBefore(a.firstChild, a);
    parent.removeChild(a);
    parent.normalize();
  }
}
