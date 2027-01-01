// S70-32 ③(사용자 2026-11-25 "보드 PDF·HTML 내보내기"): 노트 › 보드 메뉴 [PDF로 내보내기]·[HTML로 내보내기].
// - 무엇을: 보드 전체(맞추기와 같은 범위 — 모든 카드·상자·글자·도형·이미지·선) 그대로. 판이 그린 화면(note-board.js exportSnapshot)을
//   복사해 화면 모양(계산된 스타일)을 칸마다 붙이고, 사진은 그림 자료(data:)로 넣어 파일 하나로 만든다. 손잡이·메뉴 단추·맞춤선은 뺀다.
// - HTML: 그 한 장짜리 문서. PDF: 그 문서를 그림(JPEG) 한 장으로 그려 쪽 하나에 담는다(note-board-export-model.mjs pdfFromJpeg).
// - 어디로: 이 기기에서 내려받기만. 서버에 사본·공개 주소를 만들지 않고, 남의 연결로 읽지 않는다(사진은 이미 받은 내 사진 칸의 그림).
// 기기 저장 없음.
import {exportFileName, pdfFromJpeg, rasterScale} from './note-board-export-model.mjs';

// 내보내기에서 빼는 것: 손잡이·크기 손잡이·빼기(×)·⋯·맞춤선·끄는 선·숨은 칸, 넣은 기록의 펴기·[다시]·[되살리기] 단추(파일에서는 눌러도 하는 일이 없다).
const DROP = '[data-nb-handle],[data-nb-resize],.nb-x,.nb-more,[data-note-row-more],[data-nb-guides],[data-nb-temp],[data-nb-text-edit],[data-img-retry],.nb-node-bar,.ed-embed-fold,.ed-embed-act,[hidden]';
const SKIP_PROPS = /^(cursor|pointer-events|user-select|-webkit-user-select|touch-action|-webkit-touch-callout|transition.*|animation.*|will-change|caret-color|outline.*)$/;

// 이슈 5549번: 견주는 '기본값'은 앱 모양 파일이 닿지 않는 칸(shadow root)에서 잰다. 앱 화면 안에서 재면 앱의 태그 규칙(`*{box-sizing:border-box}` 등)까지
// 기본값으로 읽혀 파일에서 빠지고, 표 줄마다 안쪽 여백만큼 커져 아래 줄이 잘렸다.
let sandbox = null, room = null;
const defaults = new Map();
function defaultStyle(el) {
  const key = `${el.namespaceURI}|${el.localName}`;
  if (defaults.has(key)) return defaults.get(key);
  if (!sandbox) { sandbox = document.createElement('div'); sandbox.style.cssText = 'all:initial;position:fixed;left:-9999px;top:0;visibility:hidden'; sandbox.setAttribute('aria-hidden', 'true'); room = sandbox.attachShadow({mode: 'open'}); }
  if (!sandbox.isConnected) document.body.append(sandbox);
  const probe = el.namespaceURI === 'http://www.w3.org/2000/svg' && el.localName !== 'svg'
    ? (() => { const s = document.createElementNS(el.namespaceURI, 'svg'); s.append(document.createElementNS(el.namespaceURI, el.localName)); room.append(s); return s.firstChild; })()
    : (() => { const n = document.createElementNS(el.namespaceURI, el.localName); room.append(n); return n; })();
  const cs = getComputedStyle(probe), out = {};
  for (let i = 0; i < cs.length; i++) out[cs[i]] = cs.getPropertyValue(cs[i]);
  room.replaceChildren();
  defaults.set(key, out);
  return out;
}
// 위 칸에서 내려받는 모양: 기본값과 같아도 위 칸과 다르면 적어야 파일에서 위 칸 값을 물려받지 않는다(굵은 제목 속 보통 글 등).
const INHERITED = /^(color|font.*|line-height|letter-spacing|word-.*|white-space.*|text-(align.*|indent|transform|wrap.*|shadow|emphasis.*|rendering|size-adjust|underline-position)|list-style-.*|visibility|border-(collapse|spacing)|border-(block|inline)-spacing|caption-side|empty-cells|direction|writing-mode|quotes|tab-size|overflow-wrap|line-break|hyphens|print-color-adjust|-webkit-(print-color-adjust|text-.*)|fill.*|stroke.*|text-anchor|paint-order)$/;
// 놓인 자리·글자 크기에 따라 기본값이 달라지는 것(링크 밑줄, 접기 머리, 나란한 칸의 최소 폭, em 여백)은 늘 적는다.
const ALWAYS = /^(display|text-decoration-line|min-(width|height)|margin-(top|right|bottom|left))$/;
const SIZES = ['width', 'height', 'inline-size', 'block-size'], REPLACED = 'img,svg,svg *,canvas,video,iframe';
// 원본 칸의 화면 모양 중 파일에 적어야 하는 것만 style 글로. flow = 글(노트)처럼 이어지는 칸: 크기를 정하지 않은 칸은 px로 굳히지 않는다
// (여는 기기의 글꼴이 달라 줄이 늘어도 아래가 잘리거나 겹치지 않고, 접은 줄을 펴도 밀려 내려간다).
function styleText(el, {parent = null, flow = false, pseudo = null} = {}) {
  const cs = getComputedStyle(el, pseudo), base = defaultStyle(pseudo ? {namespaceURI: 'http://www.w3.org/1999/xhtml', localName: 'span'} : el), up = parent && getComputedStyle(parent), out = [];
  const typed = flow && parent && !pseudo && !el.matches(REPLACED) && el.computedStyleMap ? el.computedStyleMap() : null;
  const auto = typed ? SIZES.filter(p => String(typed.get(p)) === 'auto') : [];
  for (let i = 0; i < cs.length; i++) {
    const p = cs[i]; if (p.startsWith('--') || SKIP_PROPS.test(p) || auto.includes(p)) continue; // 테마 변수는 이미 값으로 풀려 있다
    const v = cs.getPropertyValue(p);
    if (v !== base[p] || (up && INHERITED.test(p) && v !== up.getPropertyValue(p)) || ALWAYS.test(p)) out.push(`${p}:${v}`);
  }
  // 몇 줄까지만 보이고 '…'로 끝나는 칸(-webkit-line-clamp: 보드 카드 제목·넣은 기록 앞 글): 크롬은 이 칸의 display를 'flow-root'로 알려 주는데,
  // 그 값을 그대로 적으면 파일에서는 줄 제한이 풀려 글이 '…' 없이 잘리거나 끝없이 이어진다. 제한이 걸리는 원래 값으로 적는다.
  // 높이도 줄 수가 정하게 둔다: 화면에서 잰 높이는 화소에 맞춰 내려간 값(36.4 → 36.375)이라, 굳혀 적으면 마지막 줄이 '안 들어간다'고 보고 앞 줄 끝에 '…'이 붙는다.
  if (!/^(none)?$/.test(cs.webkitLineClamp || '') && /^(flow-root|-webkit-box)$/.test(cs.display)) out.push('display:-webkit-box', '-webkit-box-orient:vertical', 'height:auto', 'block-size:auto');
  return out.join(';');
}
// 모양 파일이 ::before·::after로 그린 것(할 일 네모·기록 날짜의 ✓ 등)은 파일에 그 규칙이 없으니 같은 모양의 글자 칸으로 넣는다.
function pseudoEl(src, which, flow) {
  const cs = getComputedStyle(src, which), content = cs.content;
  if (!/^["']/.test(content) || cs.display === 'none') return null; // 글자가 아닌 것(없음·그림·번호)
  const el = document.createElement('span');
  el.setAttribute('data-nb-draw', which.slice(2)); el.setAttribute('aria-hidden', 'true');
  el.setAttribute('style', styleText(src, {parent: src, flow, pseudo: which}));
  el.textContent = (content.replace(/ \/ .*$/s, '').match(/"(?:[^"\\]|\\.)*"/gs) || []).map(t => t.slice(1, -1).replace(/\\(.)/gs, '$1')).join('');
  return el;
}
// 목록 모양(글머리표 넷·번호 다섯)은 이름 붙은 @counter-style이다. 그 규칙이 파일에 없으면 모두 '1.'로 나오니 쓰인 이름의 규칙을 함께 넣는다.
function counterCss(root) {
  const rules = new Map(), want = new Set([root, ...root.querySelectorAll('*')].map(e => getComputedStyle(e).listStyleType)), out = [];
  const read = list => { for (const r of list) { if (r instanceof CSSCounterStyleRule) rules.set(r.name, r); else if (r.styleSheet) readSheet(r.styleSheet); else if (r.cssRules?.length) read(r.cssRules); } };
  const readSheet = sheet => { let list = null; try { list = sheet.cssRules; } catch { /* 다른 곳의 모양 파일 */ } if (list) read(list); };
  if (typeof CSSCounterStyleRule === 'function') for (const sheet of document.styleSheets) readSheet(sheet);
  for (const name of want) { const r = rules.get(name); if (!r) continue; out.push(r.cssText); if (r.fallback) want.add(r.fallback); const ext = /^extends\s+(\S+)/.exec(r.system || ''); if (ext) want.add(ext[1]); }
  return out.join('\n');
}
async function asDataUrl(url) {
  if (!url || url.startsWith('data:')) return url || '';
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsDataURL(blob); });
  } catch { return ''; }
}
// 원본 나무 → 복사본(화면 모양을 칸마다 붙임). 사진은 data: 주소로.
async function cloneStyled(src, jobs, flow = false, parent = null) {
  if (src.nodeType === Node.TEXT_NODE) return document.createTextNode(src.data);
  if (src.nodeType !== Node.ELEMENT_NODE || src.matches(DROP)) return null;
  const cs = getComputedStyle(src); if (cs.display === 'none') return null;
  const el = src.cloneNode(false);
  for (const a of ['tabindex', 'aria-haspopup', 'aria-expanded', 'aria-controls', 'draggable', 'title']) el.removeAttribute(a);
  el.setAttribute('style', styleText(src, {parent, flow}));
  if (src.localName === 'img') { el.removeAttribute('srcset'); jobs.push(asDataUrl(src.currentSrc || src.src).then(u => { if (u) el.setAttribute('src', u); else el.remove(); })); }
  const before = pseudoEl(src, '::before', flow), after = pseudoEl(src, '::after', flow);
  if (before) el.append(before);
  for (const child of src.childNodes) { const c = await cloneStyled(child, jobs, flow, src); if (c) el.append(c); }
  if (after) el.append(after);
  return el;
}
// snapshot: note-board.js exportSnapshot() 답 {board, bounds, background}. 한 장짜리 보드 칸(div)을 만든다.
async function frameOf(snapshot) {
  const {board, bounds, background, flow = false} = snapshot, jobs = [];
  const copy = await cloneStyled(board, jobs, flow); await Promise.all(jobs);
  for (const p of ['inset', 'inset-block', 'inset-inline', 'inset-block-start', 'inset-block-end', 'inset-inline-start', 'inset-inline-end', 'right', 'bottom', 'left', 'top', 'transform', 'translate', 'scale']) copy.style.removeProperty(p);
  copy.style.margin = '0';
  if (flow) { copy.style.position = 'relative'; copy.style.removeProperty('height'); copy.style.removeProperty('block-size'); }
  else { copy.style.position = 'absolute'; copy.style.left = `${-bounds.x}px`; copy.style.top = `${-bounds.y}px`; }
  const frame = document.createElement('div');
  frame.setAttribute('data-nb-export', '');
  frame.setAttribute('style', `position:relative;width:${bounds.w}px;${flow ? 'min-height' : 'overflow:hidden;height'}:${bounds.h}px;background:${background}`);
  const css = counterCss(board);
  if (css) { const style = document.createElement('style'); style.textContent = css; frame.append(style); }
  frame.append(copy);
  return frame;
}
const htmlEsc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
export async function boardHtml(snapshot, name) {
  const frame = await frameOf(snapshot);
  return `<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${htmlEsc(name || '보드')}</title>`
    + `<style>html,body{margin:0;background:${snapshot.background}}body{overflow:auto}</style></head><body>${frame.outerHTML}</body></html>\n`;
}
export async function boardPdf(snapshot) {
  const frame = await frameOf(snapshot), {w, h} = snapshot.bounds;
  const xhtml = new XMLSerializer().serializeToString(frame);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">${xhtml}</foreignObject></svg>`;
  const img = new Image();
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('보드를 그림으로 만들지 못했어요.')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  const k = rasterScale(w, h), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
  const ctx = canvas.getContext('2d'); ctx.fillStyle = snapshot.background; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => { try { canvas.toBlob(resolve, 'image/jpeg', 0.92); } catch { resolve(null); } });
  if (!blob?.size) throw new Error('보드를 그림으로 만들지 못했어요.');
  return pdfFromJpeg(new Uint8Array(await blob.arrayBuffer()), canvas.width, canvas.height, w, h);
}
// S71-69 SHARE-글공유 ②: 보드가 아닌 칸 하나(노트 읽기 본문)도 같은 길로 — 그 칸 크기 그대로 한 장. 사진은 이미 뜬 그림을 data:로.
export function elementSnapshot(el, background = '') {
  const r = el.getBoundingClientRect();
  const w = Math.max(1, Math.ceil(Math.max(r.width, el.scrollWidth))), h = Math.max(1, Math.ceil(Math.max(r.height, el.scrollHeight)));
  let bg = background;
  for (let n = el; !bg && n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (c && c !== 'transparent' && !c.replace(/\s/g, '').endsWith(',0)')) bg = c; }
  return {board: el, bounds: {x: 0, y: 0, w, h}, background: bg || 'white', flow: true};
}
// kind 'pdf' | 'html' → 파일 하나(File). 내려받기·공유는 부르는 쪽이 정한다.
export async function snapshotFile(kind, snapshot, fileName) {
  if (kind === 'html') return new File([await boardHtml(snapshot, fileName.replace(/\.html$/, ''))], fileName, {type: 'text/html'});
  return new File([await boardPdf(snapshot)], fileName, {type: 'application/pdf'});
}
export function download(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], {type}));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.hidden = true;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// kind 'pdf' | 'html'. getSnapshot: () => Promise<snapshot|null>. 끝나면 알림 글을 돌려준다.
export async function exportBoard(kind, {getSnapshot, name}) {
  const snapshot = await getSnapshot();
  if (!snapshot?.bounds) return '보드가 비어 있어 내보낼 것이 없어요.';
  if (kind === 'html') { download(await boardHtml(snapshot, name), exportFileName(name, 'html'), 'text/html;charset=utf-8'); return 'HTML 파일을 다운로드했어요.'; }
  download(await boardPdf(snapshot), exportFileName(name, 'pdf'), 'application/pdf');
  return 'PDF 파일을 다운로드했어요.';
}
