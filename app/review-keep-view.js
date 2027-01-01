// 돌아보기 모음·보는 모드의 글자(요청 4878, 기준 docs/design/approved/review-keep.md). 자료 → HTML과 자리 지키기만, 그리기 주인은 review-report.js.
import {failHtml, emptyHtml, waitHtml} from './wait-state.js';
import {posAttr, watchFrame} from './review-photo-frame.js';
import {dayName, dayNo} from './review-report-model.mjs';
import {dayTitle} from './review-day-panel.js';
import {coverColor, coverText, issueName, issueSpan, keepGroups, keptItems, periodName, waitingItems} from './review-keep-model.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));

// ---- 단위 고르기 [주 | 월 | 모음] ----
export const unitSeg = on => `<span class="ds-seg rr-seg" role="group" aria-label="돌아보기 단위">${[['week', '주'], ['month', '월'], ['list', '모음']].map(([k, t]) => `<button type="button" class="ds-seg-btn" data-rr-unit="${k}" aria-pressed="${k === on}">${t}</button>`).join('')}</span>`;

// ---- 표지 한 장: 모음 칸과 보는 모드 첫 화면이 같은 부품 ----
// 모음 칸(big 아님)의 사진은 화면에 가까워지면 붙인다(data-rk-photo). 첫 화면은 큰 사진, 받는 동안은 사진 부품이 받아 둔 작은 사진을 먼저 보인다.
export function coverHtml(cover, period, {big = false, locked = false} = {}) {
  const {title, sub, lines} = coverText(cover, period, {big}), T = big ? 'h1' : 'span', h = cover.hero;
  const pic = h ? `<span class="rk-pic" ${big ? 'data-rr-photo' : 'data-rk-photo'}="${esc(h.ref)}"${big ? ' data-rr-big' : ''}${posAttr(h.pos)} ${big ? `aria-label="${esc(dayName(h.day))} 사진"` : 'aria-hidden="true"'}></span>` : '';
  const inner = `${pic}<span class="rk-in"><span class="rk-top"><b>${esc(issueName(period))}</b><i>${esc(issueSpan(period))}</i></span><span class="rk-tx"><${T} class="rk-ti"${big ? ' data-rr-title' : ''}>${esc(title)}</${T}>`
    + `${sub ? `<span class="rk-su">${esc(sub)}</span>` : ''}${lines.length ? `<span class="rk-st">${lines.map(t => `<span>${esc(t)}</span>`).join('')}</span>` : ''}</span></span>`;
  const cls = `rk-cover is-${period.kind} rk-c${coverColor(period)}${h ? '' : ' is-plain'}`;
  return big ? `<header class="${cls} is-big" data-rr-cover>${inner}</header>` : `<button type="button" class="icon-btn ${cls}" data-rk-open="${period.kind}.${period.from}"${locked ? ' data-rk-locked data-lock-here="notes"' : ''}>${inner}</button>`;
}

// ---- 모음 ----
const FILTERS = [['all', '전체'], ['month', '월'], ['week', '주']];
export function listHtml({items, filter, today, failed = false}) {
  const head = `<div class="rr-nav"><span class="rk-filter" role="group" aria-label="거르기">${FILTERS.map(([k, t]) => `<button type="button" class="ds-chip" data-rk-filter="${k}" aria-pressed="${k === filter}">${t}</button>`).join('')}</span>${unitSeg('list')}</div>`;
  if (!items) return head + (failed ? failHtml({retry:'data-rk-retry'}) : waitHtml({rows:3}));
  const wait = waitingItems(items, today), list = keptItems(items, filter); let year = 0;
  const left = wait.length ? `<div class="rk-left"><span>확정 안 한 것 ${wait.length}</span>${wait.slice(0, 3).map(x => `<button type="button" class="row-act" data-rk-wait="${x.key}">${esc(periodName(x.period))}</button>`).join('')}</div>` : '';
  return head + left + (list.length ? keepGroups(list, filter).map(g => {
    const y = g.year !== year ? `<h2 class="rk-year">${year = g.year}년</h2>` : '';
    return `${y}${g.month ? `<h3 class="rk-month">${g.month}월</h3>` : ''}<div class="rk-grid${g.month ? g.items.length < 4 ? ' is-few' : '' : ' is-months'}">${g.items.map(x => coverHtml(x.kept, x.period, {locked:x.locked})).join('')}</div>`;
  }).join('') : emptyHtml('확정한 돌아보기 없음'));
}

// 표지 사진 붙이기: 화면에 가까워진 것부터. 다시 그린 때는 붙어 있던 그림(tilePhotos)을 그대로 옮긴다. photo(ref) → 사진 요소의 약속.
export const tilePhotos = root => new Map([...root.querySelectorAll('[data-rk-photo]')].map(slot => [slot.dataset.rkPhoto, slot.querySelector(':scope > .diary-photo')]).filter(([, el]) => el));
let near = null;
export function mountTiles(root, photo, had = new Map()) {
  near?.disconnect();
  const fill = slot => void photo(slot.dataset.rkPhoto).then(el => { if (!el || !slot.isConnected) return; for (const img of el.querySelectorAll('img')) img.alt = ''; slot.prepend(el); watchFrame(slot); }).catch(() => {});
  near = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { near.unobserve(e.target); fill(e.target); } }, {rootMargin:'300px 0px'});
  for (const slot of root.querySelectorAll('[data-rk-photo]')) { const el = had.get(slot.dataset.rkPhoto); if (el) { had.delete(slot.dataset.rkPhoto); slot.prepend(el); watchFrame(slot); } else near.observe(slot); }
}

// ---- 보는 모드(웹진) ----
// 위 줄: ‹ 이름 › [수정] [주|월|모음]. list = 모음에서 연 것(앞뒤 = 확정본끼리), beside = 앞뒤가 있는가, lost = 저장 못 한 글 수.
export function readNavHtml(period, {list, beside, lost = 0, ready = true}) {
  const unit = period.kind === 'month' ? '달' : '주', say = list ? ['지난 확정본', '다음 확정본'] : [`지난${unit}`, `다음 ${unit}`];
  const go = (dir, i, mark) => `<button type="button" class="icon-btn" data-rr-go="${dir}" aria-label="${say[i]}"${beside[i] ? '' : ' disabled'}>${mark}</button>`;
  return `<div class="rr-nav">${go(-1, 0, '‹')}<b data-rr-name>${esc(periodName(period))}</b>${go(1, 1, '›')}`
    + `<span class="rk-acts">${lost ? `<button type="button" class="row-act rk-lost" data-rr-fix>저장 안 된 글 ${lost}</button>` : ''}${ready ? '<button type="button" class="row-act" data-rr-fix>수정</button>' : ''}</span>${unitSeg(list ? 'list' : period.kind)}</div>`;
}
// 수정 모드의 위 줄: 이름 ⋯ [수정 끝내기]. 화면을 내려도 위에 붙어 있다.
export const editNavHtml = period => `<div class="rr-nav rk-bar"><b data-rr-name>${esc(periodName(period))}</b><span class="rk-acts"><button type="button" class="icon-btn rr-menu" data-rk-menu aria-haspopup="menu" aria-label="돌아보기 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button>`
  + `<button type="button" class="row-act rk-done" data-rr-done>수정 끝내기</button></span></div>`;
const figure = p => `<figure><button type="button" class="icon-btn rr-ph rr-art-ph" data-rr-photo="${esc(p.ref)}" data-rr-big${posAttr(p.pos)} aria-label="${esc(p.cap || dayName(p.day))}"></button><figcaption>${esc([`${dayNo(p.day)}일`, p.cap].filter(Boolean).join(', '))}</figcaption></figure>`;
export const readStoryHtml = x => `<article class="rr-story" data-rr-story="${x.day}"><h3><time datetime="${x.day}">${dayTitle(x.day)}</time>${x.w ? ` <span>${esc(x.w)}</span>` : ''}</h3>${x.t ? `<p>${esc(x.t)}</p>` : ''}`
  + (x.ref ? `<div class="rr-story-pic"><button type="button" class="icon-btn rr-ph rr-story-ph" data-rr-photo="${esc(x.ref)}" data-rr-big data-rr-slot="p:d:${x.day}"${posAttr(x.pos)} aria-label="${esc(dayName(x.day))}"></button></div>` : '') + '</article>';
export const readThemeHtml = th => `<article class="rr-art" data-rr-theme="${esc(th.id)}">${th.title ? `<h2>${esc(th.title)}</h2>` : ''}<div class="rr-art-body">${th.body.map(x => (x.t === 'text' ? `<p>${esc(x.text)}</p>` : figure(x.photo))).join('')}</div></article>`;
// 표지만 먼저: 모음에서 눌렀을 때 목록이 이미 가진 표지를 바로 보이고, 글은 자리만 잡는다.
export const openingHtml = (period, cover, nav) => `${readNavHtml(period, {...nav, ready:false})}<div class="rk-mag" aria-busy="true">${coverHtml(cover, period, {big:true})}<div class="rr-body"><div role="status" aria-label="불러오는 중">${[62, 96, 90, 58].map(w => `<i class="rr-bone" style="width:${w}%"></i>`).join('')}</div></div></div>`;

// ---- 자리 ----
// 보는 모드 ↔ 수정 모드: 읽던 이야기가 화면의 같은 자리에 있게 다시 그린다. at = 'foot'이면 맨 아래 줄을 지킨다(거기 단추를 눌렀을 때).
const ANCHORS = {cover:'[data-rr-cover],.rr-hero', cal:'[data-rr-calendar]', story:'[data-rr-story]', theme:'[data-rr-theme]', mine:'[data-rr-mine]', foot:'.rr-foot'};
const anchors = root => Object.entries(ANCHORS).flatMap(([k, sel]) => [...root.querySelectorAll(sel)].map(el => ({el, key:`${k}:${el.dataset.rrStory || el.dataset.rrTheme || ''}`})));
export function keepPlace(root, change, at = '') {
  const line = window.innerHeight * 0.3, top = e => e.el.getBoundingClientRect().top;
  const seen = anchors(root).map(a => ({...a, top:top(a)})), had = at ? seen.find(a => a.key.startsWith(at)) : seen.filter(a => a.top <= line && !a.key.startsWith('cover')).sort((a, b) => b.top - a.top)[0];
  const start = !at && window.scrollY < 80;
  change();
  if (start || !had) { if (start) window.scrollTo({top:0, behavior:'instant'}); return; }
  const now = anchors(root).find(a => a.key === had.key);
  if (now) window.scrollBy({top:top(now) - had.top, behavior:'instant'});
}
// 표지가 그대로 첫 화면이 되는 전환(되돌아올 때도). 움직임 줄이기이거나 없는 브라우저면 바로 바뀐다. from·to = 전환할 표지(없으면 그냥 바뀐다).
export function morph(from, work, to) {
  if (!from || !document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion:reduce)').matches) { work(); return null; }
  const name = (el, v) => { if (el) el.style.viewTransitionName = v; };
  name(from, 'rk-cover');
  const t = document.startViewTransition(() => { name(from, ''); work(); name(to(), 'rk-cover'); });
  t.ready.catch(() => {}); t.finished.catch(() => {}).finally(() => { name(from, ''); for (const el of document.querySelectorAll('#reviewView .rk-cover')) name(el, ''); });
  return t.updateCallbackDone.catch(() => {}); // 바뀐 화면을 그린 때. 그 전에 다음 그리기를 하지 않게 부르는 쪽이 기다린다
}
