import {copyText} from './copy-text.js';
import {notify} from './small-notice.js';
import {copyOf, draftOf, cleanQuote, tooLong, MARK_COLORS, MARK_COLOR_NAMES, markColor, markToken, FILL, UNDERLINE, STYLE_NAMES, styleOf, otherStyle} from './text-highlights-model.mjs';
import {clearAnchored, followAnchor, bottomInset, isWide, keepInside, dragByTitle} from './anchored-popup.js';
import {pickBarSpot} from './select-bar-place-model.mjs';
import {swatchHtml, setSwatchOn} from './color-swatch.mjs';
// S53-5 NEWS-밑줄모으기 ①(시안 docs/design/mockups/news-highlights.html ①): 원문에서 글을 고르면(손가락으로 끌기·[모두 선택] 모두)
// 뜨는 Web2 줄(V89-HL2부터 [형광펜 여덟 색][메모][⋯ 복사·공유·노트로·지우기]). 폰 자체 선택 메뉴는 그대로 두고 덧붙인다.
// - [모두 선택](프로그램이 고른 글)에는 폰 메뉴가 뜨지 않아 복사·공유를 못 하던 문제(11/08 09:56)를 이 줄이 메운다.
// - 글 칸(zone)은 화면 주인이 bindSelectZone(container, {zone, source, onNote, marks})로 알린다. 고른 글의 처음과 끝이 같은 글 칸 안일 때만 뜬다.
// - 줄 버튼을 누르는 사이 폰이 고른 글을 풀어도, 줄이 뜰 때 받아 둔 글자·자리로 실행한다(이 탭 메모리만, 서버 저장은 marks가 맡는다).
// - 모양은 base-ui.css .hl-bar·.hl-bar-act(색 칸은 공용 color-swatch.mjs). 줄은 하나(문서에 한 번만 만든다).
// S70-16 UI-고른글메뉴·형광펜(사용자 2026-11-25 09:51·09:54, 시안 docs/design/mockups/highlight-underline-options.html):
// - 자리: 고른 글과 앞뒤 줄을 가리지 않는 곳. 순수 계산은 select-bar-place-model.mjs. 마우스로 끌어 고르는 동안(누른 채)에는 뜨지 않고 뗀 뒤 뜬다.
//   S70-80(11/26): 옛 '글 칸 옆 여백' 자리는 두 칸 보기에서 목록 칸 위에 떠서 없앴다. PC = 고른 글 위(한 줄 띄움) → 아래, 폰 = 아래(손잡이 자리 띄움) → 위.
//   둘 다 안 되면 하단바 바로 위 고정 줄(base-ui.css .hl-bar 기본 자리).
// - 끌어 옮기기(PC 마우스 왼쪽): 줄의 빈 곳·'선택한 글' 글자를 잡고 끌면 따라 움직인다(공용 dragByTitle — 단추 위에서는 끌기 아님, 화면 밖으로 안 나감).
//   옮긴 자리는 같은 글 칸을 읽는 동안만 쓴다(다른 글·다른 화면이면 잊음, 어디에도 저장하지 않음).
// - 형광펜: marks(text-highlights.js markActions)를 준 글 칸에서만 [형광펜]과 색 점 다섯이 보인다(S70-80: 읽을 거리·저장한 글·노트·브리핑 룸·텔레그램 모두 켬). [형광펜] = 마지막 색, 점 = 그 색으로 칠함.
//   이미 칠한 곳을 고르면 점은 '색 바꾸기', [삭제]가 보인다.
// V89-HL2 읽기 형광펜·메모 ①(사용자 결정 2026-12-08 결정 G, 시안 docs/design/approved/read-highlight-memo-bookmark.html 1-가):
// - 줄 = 한 줄 [형광펜 여덟 색(옅은 넷 | 진한 넷)] [메모] [⋯]. ⋯ 안 = 복사·공유·노트로·삭제(시안의 '지우기' — 용어 기준표 docs/design/ui-words.md대로 '삭제', 이미 칠한 곳을 골랐을 때만).
//   색 점을 누르면 그 색으로 칠한다(칠한 곳이면 색 바꾸기). [메모] = 고른 글에 메모(메모 표 app_memos, text-highlights.js memoFromSelection) — 문단 아래 한 줄로 보인다.
// - '선택한 글' 글자·✕·[밑줄 저장]은 없앴다(이름은 '메모' 하나, 밑줄 기능 없음). 닫기 = 줄 밖 누르기·Esc. 기존 밑줄 자료는 그대로(글 안에서 형광펜으로 보임).
// 진짜 밑줄(요청 5559번): 줄 맨 앞 작은 단추 하나로 색 여덟의 모양을 바꾼다 — 칠하기(동그라미) ↔ 밑줄(선). 두 칸짜리 [칠하기 | 밑줄]은 폰 412의 380px 안·좁은 폰 한 줄에
//   들어가지 않아(칸 둘 56px) 단추 하나로 두고, 그림은 '누르면 바뀔 모양'(밑줄 그은 '가' / 칠한 '가')이다. 지금 모양은 색 칸의 모양이 보여 준다.
//   처음 모양: 고른 곳에 한 모양만 있으면 그 모양, 아니면 마지막에 쓴 모양(marks.lastStyle — 색 기억처럼 서버 줄에서). 같은 글자에 두 모양을 함께 쓸 수 있다.
//   표시 하나의 모양을 바꾸는 것(칠하기 ↔ 밑줄)은 그 표시를 눌러 뜨는 메뉴가 맡는다(text-highlights.js).

const zones = []; // {container, zone, source, onNote, marks}
let bar = null, picked = null, hideTimer = 0, pressAt = 0, stopFollow = null, mouseHeld = false, movedSpot = null;
let chosen = ''; // 이 줄이 떠 있는 동안 사람이 단추로 고른 모양(고르는 범위를 넓혀도 그대로, 줄이 닫히면 잊는다)
const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

function host() { return document.getElementById('appView') || document.body; }
// 색 점은 공용 색 칸(color-swatch.mjs) — 칸 색은 형광 칠과 같은 토큰(base-ui.css --kptu-hl-mark-*).
// 색 점은 공용 색 칸(color-swatch.mjs) — 칸 색은 형광 칠과 같은 토큰(base-ui.css --kptu-hl-mark-*). 옅은 넷 | 진한 넷 두 묶음(사이 얇은 칸막이).
// 한 줄에 들어가게 공용 '촘촘한 색 칸'(ui-standard.css .ui-swatches-tight)을 쓴다.
// V90-HL3(시안 1-가): 동그라미(shape 'round'), 옅은 넷은 칠한 글 색 그대로·진한 넷은 시안처럼 진한 색(base-ui.css --kptu-hl-dot-*).
const dotHtml = (c, style) => swatchHtml({color: `var(--kptu-hl-${style === UNDERLINE ? 'ul' : 'dot'}-${markToken(c)})`, label: `${STYLE_NAMES[style]} ${MARK_COLOR_NAMES[c]}`, shape: style === UNDERLINE ? 'line' : 'round', attrs: {'data-hl-bar': 'color', 'data-hl-color': c}});
const four = (list, style) => `<span class="ui-swatches ui-swatches-tight">${list.map(c => dotHtml(c, style)).join('')}</span>`;
const dotsHtml = style => `${four(MARK_COLORS.slice(0, 4), style)}<span class="hl-dots-sep" aria-hidden="true"></span>${four(MARK_COLORS.slice(4), style)}`;
const actHtml = (kind, label) => `<button type="button" class="row-act hl-bar-act" data-hl-bar="${kind}">${label}</button>`;
function ensureBar() {
  if (bar?.isConnected) return bar;
  bar = document.createElement('div');
  bar.className = 'hl-bar';
  bar.dataset.hlBar = '';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', '선택한 글');
  bar.hidden = true;
  bar.innerHTML = `<button type="button" class="icon-btn hl-bar-act hl-style" data-hl-bar="style"><span class="hl-style-ico" aria-hidden="true">가</span></button><span class="hl-dots" role="group"></span><button type="button" class="ghost hl-bar-act" data-hl-bar="memo">댓글</button><button type="button" class="icon-btn hl-bar-act" data-hl-bar="more" data-ctx="off" aria-label="선택한 글 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button><div class="hl-bar-more" role="group" aria-label="선택한 글 메뉴" hidden>${actHtml('copy', '복사')}${actHtml('share', '공유')}${actHtml('note', '노트로')}${actHtml('erase', '삭제')}</div>`;
  // 줄을 누를 때 PC는 고른 글이 풀리지 않게(폰은 풀려도 받아 둔 글로 실행). 빈 곳을 잡고 끌 때도 고른 글이 풀리지 않게 mousedown은 늘 막는다.
  bar.addEventListener('pointerdown', e => { pressAt = Date.now(); if (e.target.closest('button')) e.preventDefault(); });
  bar.addEventListener('mousedown', e => { pressAt = Date.now(); e.preventDefault(); });
  bar.addEventListener('click', e => { const b = e.target.closest('[data-hl-bar]'); if (b && b !== bar) void act(b.dataset.hlBar, b); });
  dragByTitle(bar, '.hl-bar');
  // 끈 자리 기억(같은 글 칸을 읽는 동안만).
  const rememberMove = () => { if (bar.dataset.anchorMoved && picked) { const r = bar.getBoundingClientRect(); movedSpot = {zoneEl: picked.zoneEl, left: r.left, top: r.top}; } };
  bar.addEventListener('pointerup', rememberMove);
  bar.addEventListener('pointercancel', rememberMove);
  host().append(bar);
  return bar;
}
// ⋯ 안 목록 열고 닫기. 줄 아래 자리가 모자라면 위로 연다.
function setMore(open) {
  const b = bar;
  if (!b) return;
  const box = b.querySelector('.hl-bar-more'), btn = b.querySelector('[data-hl-bar="more"]');
  box.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  delete b.dataset.moreUp;
  if (!open) return;
  const r = b.getBoundingClientRect(), need = box.offsetHeight + 8;
  if (r.bottom + need > window.innerHeight - bottomInset() && r.top - need >= 0) b.dataset.moreUp = '1';
}
function paint() {
  const b = ensureBar(), z = picked?.z;
  const marks = z?.marks || null, on = picked?.mark || null, style = picked?.style || FILL, to = otherStyle(style);
  const dots = b.querySelector('.hl-dots'), flip = b.querySelector('[data-hl-bar="style"]');
  dots.hidden = flip.hidden = !marks;
  b.querySelector('[data-hl-bar="memo"]').hidden = !marks?.memo;
  b.querySelector('[data-hl-bar="note"]').hidden = !z?.onNote;
  b.querySelector('[data-hl-bar="share"]').hidden = !canShare();
  b.querySelector('[data-hl-bar="erase"]').hidden = !on;
  const now = on ? markColor(on.mark_color) : marks?.lastColor?.();
  if (dots.dataset.style !== style) { dots.dataset.style = style; dots.innerHTML = dotsHtml(style); dots.setAttribute('aria-label', `${STYLE_NAMES[style]} 색`); }
  flip.setAttribute('aria-label', `${STYLE_NAMES[to]}${to === FILL ? '으' : ''}로 바꾸기`);
  flip.firstElementChild.className = `hl-style-ico hl-c-${markToken(now)} ${to === UNDERLINE ? 'hl-ul-text' : 'hl-fill-text'}`;
  for (const d of b.querySelectorAll('[data-hl-color]')) setSwatchOn(d, !!marks && d.dataset.hlColor === now);
  b.dataset.hlOn = on ? '1' : '';
  setMore(false);
  b.hidden = !picked;
  if (picked) place(); else unfollow();
}
// 고른 글의 줄 상자들(빈 상자 뺌). 폰이 고른 글을 풀어도 받아 둔 range로 잰다.
function lineRects() {
  const r = picked?.range;
  if (!r || !r.startContainer?.isConnected) return [];
  return [...r.getClientRects()].filter(x => x.width > 0 && x.height > 0);
}
function selBox() {
  const rs = lineRects();
  if (!rs.length) return null;
  const top = Math.min(...rs.map(x => x.top)), bottom = Math.max(...rs.map(x => x.bottom));
  const left = Math.min(...rs.map(x => x.left)), right = Math.max(...rs.map(x => x.right));
  return {top, bottom, left, right, width: right - left, height: bottom - top};
}
function lineHeight(el) {
  const cs = el ? getComputedStyle(el) : null, lh = parseFloat(cs?.lineHeight);
  return Number.isFinite(lh) ? lh : (parseFloat(cs?.fontSize) || 14) * 1.5;
}
function fallback(b) { clearAnchored(b); }
const WRAP_MIN = 300; // 이보다 좁은 글 칸이면 접지 않고 화면 안에만 둔다
function place() {
  const b = bar;
  if (!b || b.hidden || !picked) return;
  // 사람이 끌어 옮긴 줄은 그 자리 그대로(창 크기가 바뀌면 화면 안으로만).
  if (b.dataset.anchorMoved) { keepInside(b, 8, bottomInset()); return; }
  clearAnchored(b);
  const wide = isWide(), vw = document.documentElement.clientWidth;
  const col = picked.zoneEl?.getBoundingClientRect?.() || null;
  // S70-80: 폰도 같은 자리 계산(고른 글 아래 → 위). 폭은 CSS 기본 폭(화면 − 16px, 480px까지) 그대로.
  // PC 두 칸 보기에서 글 칸이 막대보다 좁으면 막대를 글 칸 폭으로 두 줄로 접는다(옆 목록 칸으로 넘어가지 않게, base-ui.css .hl-bar[data-wrap]).
  // V89-HL2: 줄 폭 = 내용 폭(CSS width:max-content, 화면 − 16px까지). 재기 전에 먼저 준 폭을 걷는다.
  // 요청 5559번: 모양 단추가 더해져 글 칸보다 넓어지면 먼저 색 칸 폭만 줄이고(data-tight), 그래도 넓을 때만 접는다.
  delete b.dataset.wrap; delete b.dataset.tight;
  b.style.width = '';
  const width = () => Math.min(Math.ceil(b.getBoundingClientRect().width) || 0, vw - 16);
  let w = width();
  if (wide && col && w > col.width) { b.dataset.tight = '1'; w = width(); }
  if (wide && col && w > col.width && col.width >= WRAP_MIN) { b.dataset.wrap = '1'; w = Math.floor(col.width); }
  b.style.width = w + 'px';
  const h = Math.ceil(b.offsetHeight) || 36;
  if (wide && movedSpot && movedSpot.zoneEl === picked.zoneEl && movedSpot.zoneEl.isConnected) {
    Object.assign(b.style, {left: movedSpot.left + 'px', top: movedSpot.top + 'px', bottom: 'auto'});
    b.dataset.anchorSide = 'moved'; b.dataset.anchorMoved = '1';
    keepInside(b, 8, bottomInset());
    follow();
    return;
  }
  const sel = selBox();
  const spot = pickBarSpot({sel, col, bar: {w, h}, view: {w: vw, h: window.innerHeight - bottomInset()}, line: lineHeight(picked.zoneEl),
    order: wide ? 'above' : 'below', handle: wide ? 0 : 24});
  if (!spot) { fallback(b); follow(); return; } // 고른 글이 화면을 거의 다 덮음·화면 밖 — 화면 아래 가운데
  Object.assign(b.style, {left: spot.left + 'px', top: spot.top + 'px', bottom: 'auto', width: w + 'px'});
  b.dataset.anchorSide = spot.side;
  delete b.dataset.scrollBelow;
  follow();
}
function follow() {
  if (stopFollow || !bar) return;
  stopFollow = followAnchor(bar, {getBoundingClientRect: () => selBox() || picked?.zoneEl?.getBoundingClientRect?.() || {top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0}}, {place, lost: () => { if (bar && !bar.dataset.anchorMoved) fallback(bar); }});
}
function unfollow() { stopFollow?.(); stopFollow = null; }
function hide() { clearTimeout(hideTimer); picked = null; chosen = ''; unfollow(); if (bar) { setMore(false); bar.hidden = true; clearAnchored(bar); delete bar.dataset.wrap; delete bar.dataset.tight; } }
function forgetMove() { movedSpot = null; hide(); }
function zoneOf(node) {
  const el = node?.nodeType === 1 ? node : node?.parentElement;
  for (const z of zones) {
    if (!z.container?.isConnected) continue;
    const zoneEl = el?.closest?.(z.zone);
    if (zoneEl && z.container.contains(zoneEl)) return {z, zoneEl};
  }
  return null;
}
// 고른 글이 한 글 칸 안이면 {z, zoneEl, text, start, end}. 자리는 칸 글자(textContent) 기준.
function readSelection() {
  const sel = window.getSelection?.();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const a = zoneOf(sel.anchorNode), f = zoneOf(sel.focusNode);
  if (!a || !f || a.zoneEl !== f.zoneEl) return null;
  const range = sel.getRangeAt(0), text = sel.toString();
  if (!text.trim()) return null;
  const pre = document.createRange();
  pre.selectNodeContents(a.zoneEl);
  pre.setEnd(range.startContainer, range.startOffset);
  const start = pre.toString().length, end = start + range.toString().length;
  // 이미 칠했거나 밑줄 그은 곳을 골랐는가(색 바꾸기·삭제). 모양마다 하나.
  const find = style => a.z.marks?.find?.(a.zoneEl, start, end, style) || null;
  return withStyle({...a, text, start, end, range: range.cloneRange(), on: {[FILL]: find(FILL), [UNDERLINE]: find(UNDERLINE)}});
}
// 지금 모양과 그 모양으로 이미 있는 표시(mark). 다른 모양의 표시는 건드리지 않는다.
function withStyle(p) {
  const style = chosen || (p.on[FILL] && !p.on[UNDERLINE] ? FILL : p.on[UNDERLINE] && !p.on[FILL] ? UNDERLINE : styleOf(p.z.marks?.lastStyle?.()));
  return {...p, style, mark: p.on[style]};
}
// 손가락·마우스로 고르는 끝이 글 위에 겹친 손잡이(글 폭·칸 경계 — 글 순서로는 글 밖)에 닿으면 고르는 끝이 그 손잡이로 넘어가, 화면이 노트 맨 위로 튀고
// 아래 글이 모두 골라졌다(사용자 2027-01-01). 글을 골라 둔 동안에는 손잡이를 누름 대상에서 뺀다(base-ui.css html.text-picked). 풀면 전처럼 잡힌다.
let marked = false;
function markPicked() {
  const s = document.getSelection?.(), at = s && !s.isCollapsed && (s.anchorNode?.nodeType === 1 ? s.anchorNode : s.anchorNode?.parentElement);
  const on = !!at && zones.some(z => z.container.contains(at) && at.closest(z.zone));
  if (on !== marked) { marked = on; document.documentElement.classList.toggle('text-picked', on); }
}
function onSelection() {
  markPicked();
  // 마우스로 끌어 고르는 중(누른 채)에는 띄우지 않는다 — 뗀 뒤(pointerup) 다시 본다.
  if (mouseHeld) { if (bar && !bar.hidden) { bar.hidden = true; unfollow(); } return; }
  const now = readSelection();
  if (now?.z.floats) { clearTimeout(hideTimer); picked = now; paint(); return; }
  if (!picked) return;
  // 줄을 막 누른 참이면(폰이 고른 글을 풀었음) 그대로 둔다. 아니면 잠깐 뒤 거둔다(다시 고르는 중일 수 있음).
  if (Date.now() - pressAt < 800) return;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => { if (!readSelection()?.z.floats && Date.now() - pressAt >= 800) hide(); }, 300);
}
async function act(kind, button) {
  const p = picked;
  if (kind === 'more') { setMore(bar?.querySelector('.hl-bar-more')?.hidden); return; }
  if (!p) return;
  if (kind === 'style') { chosen = otherStyle(p.style); picked = withStyle(p); paint(); return; }
  const m = p.z.marks;
  if (kind === 'erase' || (kind === 'color' && p.mark)) {
    if (!m || !p.mark) return;
    window.getSelection?.()?.removeAllRanges();
    hide();
    if (kind === 'erase') await m.erase(p.mark); else await m.recolor(p.mark, button.dataset.hlColor);
    return;
  }
  if (tooLong(p.text) && (kind === 'note' || kind === 'memo' || kind === 'mark' || kind === 'underline' || kind === 'color')) { notify('선택한 글이 너무 길어요 · 4000자까지', {error: true, record: false}); return; }
  const src = p.z.source?.(p.zoneEl) || null;
  const draft = draftOf(src, p.text);
  if (!draft.quote && kind !== 'copy' && kind !== 'share') return;
  if (kind === 'copy') {
    const ok = await copyText(copyOf({...draft, quote: cleanQuote(p.text) || p.text.trim()}));
    notify(ok ? '복사했어요' : '복사하지 못했어요. 다시 눌러 주세요.', {error: !ok, record: false});
    if (ok) { window.getSelection?.()?.removeAllRanges(); hide(); }
    return;
  }
  if (kind === 'share') {
    if (!canShare()) return;
    const text = copyOf({...draft, quote: cleanQuote(p.text) || p.text.trim()});
    globalThis.window?.KPTUFeatureLock?.stepOut?.(); // S67-23: 공유 창 동안은 '자리 비움'이 아니다
    try { await navigator.share({title: draft.source_title || '선택한 글', text}); hide(); }
    catch (e) { if (e?.name !== 'AbortError') notify('공유 창을 열지 못했어요', {error: true, record: false}); }
    return;
  }
  const info = {zoneEl: p.zoneEl, source: src, quote: draft.quote, start: p.start, end: p.end, anchor: button, mark: p.mark || p.on[otherStyle(p.style)], style: p.style};
  if (kind === 'mark' || kind === 'underline' || kind === 'color') {
    if (!m) return;
    window.getSelection?.()?.removeAllRanges();
    hide();
    await m.save(info, kind === 'color' ? button.dataset.hlColor : m.lastColor(), {style: kind === 'color' ? p.style : kind === 'underline' ? UNDERLINE : FILL});
    return;
  }
  if (kind === 'memo') {
    if (!m?.memo) return;
    window.getSelection?.()?.removeAllRanges();
    hide();
    // 입력창은 줄 자리(곧 사라짐) 대신 고른 글 칸 아래 가운데(공용 작은 입력창이 정한다).
    await m.memo({...info, anchor: null});
    return;
  }
  if (kind !== 'note' || !p.z.onNote) return;
  window.getSelection?.()?.removeAllRanges();
  hide();
  await p.z.onNote(info);
}

let bound = false;
// container: 글 칸이 들어 있는 화면 칸(상세 칸 등). zone: 글 칸 선택자. source(zoneEl) → {type, id, title, media, date, url}.
// onNote(info): [노트로](⋯ 안) — 없으면 감춘다. info = {zoneEl, source, quote, start, end, anchor, mark}.
// marks(S70-16·V89-HL2): 형광펜·메모 — text-highlights.js markActions {save(info, color, {style}), recolor(h, color), erase(h), lastColor(), lastStyle(), find(zoneEl, start, end, style), memo(info)}.
// 없으면 색 칸·[메모]를 감춘다(복사·공유만). V89-HL2: [밑줄 저장](onSave)·[답글](onReply)은 없앴다(결정 G).
// bar:false = 막대는 띄우지 않고 우클릭 메뉴(selectBarActs·runSelectBarAct)만 쓰는 글 칸(업무 자료 노트 읽기).
export function bindSelectZone(container, {zone, source, onNote = null, marks = null, bar: floats = true} = {}) {
  if (!container || !zone) return;
  zones.push({container, zone, source, onNote, marks, floats});
  if (!bound) {
    bound = true;
    document.addEventListener('selectionchange', onSelection);
    window.addEventListener('kptu:view-changed', forgetMove);
    window.addEventListener('popstate', forgetMove);
    // 마우스 왼쪽을 누른 채 글을 고르는 동안은 줄을 띄우지 않는다(S70-16). 뗀 뒤 고른 글을 다시 본다. 줄 위 누름은 끌기·단추라 셈하지 않는다.
    document.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0 && !bar?.contains(e.target)) mouseHeld = true; }, true);
    const release = e => { if (!mouseHeld || e.pointerType !== 'mouse') return; mouseHeld = false; setTimeout(onSelection, 0); };
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', release, true);
    // 줄·고른 글 칸 밖을 누르면 거둔다(고른 글이 남아 있어도 — 다른 일을 시작한 것). 칸 안을 누르면 고르기를 이어 가는 중일 수 있어 둔다.
    document.addEventListener('pointerdown', e => { if (picked && !bar?.contains(e.target) && !picked.zoneEl.contains(e.target)) hide(); }, true);
    // Esc: ⋯ 목록이 열려 있으면 그것만, 아니면 줄을 닫는다(✕ 단추 대신).
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !bar || bar.hidden) return;
      if (!bar.querySelector('.hl-bar-more')?.hidden) setMore(false); else { window.getSelection?.()?.removeAllRanges(); hide(); }
    });
  }
}
export const hideSelectBar = hide;

// S70-27 BRIEF-우클릭: 글 칸 위 오른쪽 클릭 메뉴(PC)가 막대와 같은 항목·같은 실행을 쓰게 한다(항목을 따로 적지 않는다).
// selectBarActs(zoneEl) = 그 글 칸에서 막대에 보일 항목 [{id, label}](✕ 빼고, 막대 단추 그대로 — 막대에 단추가 더해지면 메뉴에도 더해진다).
// runSelectBarAct(kind) = 지금 고른 글로 막대 단추를 누른 것과 같다(고른 글이 그 칸 안이 아니면 아무것도 하지 않음).
export function selectBarActs(zoneEl) {
  const z = zoneEl ? zoneOf(zoneEl)?.z : picked?.z;
  if (!z) return [];
  // [형광펜](S70-16)·[밑줄](요청 5559번)은 칠할 수 있는 글 칸에서만, 마지막에 쓴 색으로(색 고르기·지우기는 막대에서).
  return [z.marks && {id: 'mark', label: STYLE_NAMES[FILL]}, z.marks && {id: 'underline', label: STYLE_NAMES[UNDERLINE]}, z.marks?.memo && {id: 'memo', label: '댓글'}, z.onNote && {id: 'note', label: '노트로'},
    {id: 'copy', label: '복사'}, canShare() && {id: 'share', label: '공유'}].filter(Boolean);
}
// 지금 고른 글이 그 글 칸 안인가.
export const selectedInZone = zoneEl => readSelection()?.zoneEl === zoneEl;
export async function runSelectBarAct(kind, anchor = null) {
  const now = readSelection();
  if (!now) return;
  picked = now;
  await act(kind, anchor);
}

// V89-HL2: 글 칸의 출처(메모 한 줄을 그릴 때 그 글의 메모를 고른다 — text-highlights.js paintMarks). 묶인 글 칸이 아니면 null.
export function zoneSourceOf(zoneEl) {
  const hit = zoneEl ? zoneOf(zoneEl) : null;
  if (!hit || hit.zoneEl !== zoneEl) return null;
  try { return hit.z.source?.(zoneEl) || null; } catch { return null; }
}
