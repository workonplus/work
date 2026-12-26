// MD-표시보완: ChatGPT 화면을 Web2에서 원본 모양에 가깝게 보기 위한 순수 함수. DOM이 없어 Node 단위 검사에서도 그대로 돈다.
// - 공유 링크 카드: 메모 글 속 https://chatgpt.com/share/<id>만 인정한다(서버가 그 페이지를 가져오지 않는다).
// - HTML 붙여넣기: 완전한 HTML 문서(<!doctype html> 또는 ```html 블록)를 .html 첨부로 바꾼다.
// - 칸막이 문서: 보여 줄 HTML 맨 앞에 네트워크를 모두 막는 CSP와 높이 알림 스크립트를 붙인다(html-frame.js가 sandbox iframe에 넣는다).

export const HTML_MAX_BYTES = 2 * 1024 * 1024;
export const HTML_MARK = '📄 ChatGPT HTML';

const SHARE_ID = /^[A-Za-z0-9][A-Za-z0-9-]{7,99}$/;
// Candidates only; each one is parsed and checked as a URL below.
const SHARE_CANDIDATE = /https?:\/\/[^\s<>()\[\]"'`]+/gi;

// The exact form https://chatgpt.com/share/<id> (no other host, port, account part, path or http).
export function chatgptShareUrl(value) {
  let url;
  try { url = new URL(String(value ?? '').trim()); } catch { return null; }
  if (url.protocol !== 'https:' || url.hostname !== 'chatgpt.com' || url.port || url.username || url.password) return null;
  const match = /^\/share\/([^/]+)\/?$/.exec(url.pathname);
  if (!match || !SHARE_ID.test(match[1])) return null;
  return `https://chatgpt.com/share/${match[1]}`;
}

// Every distinct share link in the text, in the order written (at most 5 cards).
export function chatgptShareLinks(text) {
  const found = [];
  for (const [candidate] of String(text ?? '').matchAll(SHARE_CANDIDATE)) {
    const url = chatgptShareUrl(candidate.replace(/[.,;:!?。、]+$/, ''));
    if (url && !found.includes(url)) found.push(url);
    if (found.length === 5) break;
  }
  return found;
}

const isDocument = html => /^<!doctype\s+html\b/i.test(html) || (/^<html[\s>]/i.test(html) && /<\/html>\s*$/i.test(html));
const FENCE = /(^|\n)[ \t]*```[ \t]*html[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*(?=\r?\n|$)/i;

// A pasted complete HTML document: the whole paste, or one ```html block whose body is a whole document.
// Returns {html, before, after} (the text around a fenced block stays in the memo), or null.
export function extractHtmlDocument(text) {
  const value = String(text ?? '');
  const whole = value.trim().replace(/^﻿/, '');
  if (isDocument(whole)) return {html: whole, before: '', after: ''};
  const match = FENCE.exec(value);
  if (!match) return null;
  const html = match[2].trim();
  if (!isDocument(html)) return null;
  const start = match.index + match[1].length;
  return {html, before: value.slice(0, start).trimEnd(), after: value.slice(match.index + match[0].length).trimStart()};
}

export const utf8Bytes = text => new TextEncoder().encode(String(text ?? '')).length;
export const isHtmlName = name => /\.html?$/i.test(String(name || ''));

// "chatgpt-20261015-1430.html" in Korean time.
export function htmlFileName(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(date).map(x => [x.type, x.value]));
  return `chatgpt-${p.year}${p.month}${p.day}-${p.hour}${p.minute}.html`;
}

// Inline styles and scripts and data: images/fonts only. Nothing may load, connect, submit or embed.
export const FRAME_CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; media-src 'none'; connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; manifest-src 'none'; form-action 'none'; base-uri 'none'";
// OPS1(요청 3646): 칸막이 안쪽 문서(app/html-frame-host.html)의 meta CSP. FRAME_CSP와 같고, 자기 받기 스크립트(html-frame-host.js)를 위해 script-src에 'self'만 더했다.
// 써 넣은 HTML 맨 앞의 FRAME_CSP가 겹쳐 적용되므로 그 HTML 안에서는 'self' 스크립트도 막힌다(두 정책 모두 통과해야 실행).
export const FRAME_HOST_CSP = FRAME_CSP.replace("script-src 'unsafe-inline'", "script-src 'self' 'unsafe-inline'");

// Runs inside the sandbox; it can only tell the parent its own height. The parent checks the sender frame.
// 이슈 4945번: scrollHeight는 칸(viewport)보다 작아지지 않아, 넓혀서 글이 짧아지면 아래 빈 칸이 남았다. 글이 칸에 다 들어오면(넘치지 않으면) 문서 상자의 실제 높이를 보낸다.
// (doctype 없는 옛 문서는 문서 상자가 늘 칸만 하므로 글의 끝을 잰다.) 상자 밖으로 삐져나온 것(띄운 칸 등)이 있어 줄인 뒤 넘치면 그 높이를 기억해(floor) 줄였다 늘렸다 되풀이하지 않는다.
const HEIGHT_SCRIPT = '<script>(function(){var last=0,floor=0,at=0;function send(){var d=document.documentElement,b=document.body;if(!d)return;var full=Math.ceil(Math.max(d.scrollHeight,b?b.scrollHeight:0)),box=Math.ceil(d.getBoundingClientRect().height),h=full;if(document.compatMode==="BackCompat"&&b){var r=document.createRange();r.selectNodeContents(b);box=Math.ceil(r.getBoundingClientRect().bottom+(parseFloat(getComputedStyle(b).marginBottom)||0)+(parseFloat(getComputedStyle(b).paddingBottom)||0))}if(full>innerHeight+1){floor=full;at=box}else if(box<full)h=box===at?Math.max(floor,box):box;if(h&&h!==last){last=h;try{parent.postMessage({type:"web2-html-height",height:h},"*")}catch(e){}}}addEventListener("load",send);addEventListener("resize",send);try{new ResizeObserver(send).observe(document.documentElement)}catch(e){setInterval(send,1000)}send()})()</script>';

// The policy comes first so it covers everything in the document. A leading doctype stays first (standards mode).
// zoom: NOTE-내용확대축소 — 칸막이 안 문서 전체 배율(1 = 그대로). 문서 맨 앞 정책·높이 스크립트 다음에 인라인 style 하나(CSP가 이미 허용하는 inline style)로만 넣는다.
// 정해진 단계 숫자만 받는다(그 밖의 값은 무시) — 글자를 문서에 그대로 끼워 넣지 않는다.
export const FRAME_ZOOMS = Object.freeze([0.8, 0.9, 1, 1.1, 1.25, 1.5]);
export function frameDocument(html, {zoom = 1} = {}) {
  const value = String(html ?? '').replace(/^﻿/, '');
  const doctype = /^\s*<!doctype[^>]*>/i.exec(value);
  const scale = FRAME_ZOOMS.includes(zoom) && zoom !== 1 ? `<style>html{zoom:${zoom}}</style>` : '';
  const head = `<meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}"><meta name="referrer" content="no-referrer">${HEIGHT_SCRIPT}${scale}`;
  return doctype ? doctype[0].trim() + head + value.slice(doctype[0].length) : '<!doctype html>' + head + value;
}
