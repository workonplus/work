// 생활 › 옷장 [스타일](설계 docs/design/wardrobe-style.md, 승인 docs/design/approved/wardrobe-style.md 안 1): 이번 주 이렇게 입기 · 살 것 · 글.
// 코디(이렇게 입기) 한 줄을 누르면 크게 본다(life-wardrobe-style-big.js — 이유·단계·바꿔 입어 보기·저장·평가는 그 창에서).
// 처음 [스타일]을 누를 때만 받는 모듈이다(life-wardrobe.js가 부른다). 이 요소(el) 안의 유일한 상태 주인·renderer.
// - 한 주 묶음은 서버가 한 번 만들어 저장한 것을 읽기만 한다. 이번 주 것이 아직 없을 때만 서버에 만들기를 부탁한다(이 접속에서 주마다 한 번). 열 때마다 AI를 부르지 않는다.
// - 만드는 동안에는 앞 주를 보이고, 다 되면 › 만 켜진다(보던 화면이 저절로 바뀌지 않게). 볼 주가 하나도 없던 첫 주만 다 되는 대로 보인다.
// - 좋아요·별로예요·[이미 있음]·[필요 없음]은 화면부터, 서버는 뒤에서(quick-act). [코디로 저장]은 [코디]의 저장 길 그대로. 기기 저장 없음(펼친 줄은 화면 메모리).
import {SHAPE_PATHS, colorCss, agoText} from './note-wardrobe-model.mjs';
import {reviewWeek} from './my-review-model.mjs';
import {FEW_CLOTHES, HAVE, buyKey, buyShape, buysShown, goneMark, tipKey, tipsShown, weekOf} from './wardrobe-style-model.mjs';
import {makeStyle, readStyle, saveMark} from './wardrobe-style-data.js';
import {DISLIKE, DISLIKE_LABEL, LIKE, LIKE_LABEL, nextRating} from './read-ratings-model.mjs';
import {createStyleBig} from './life-wardrobe-style-big.js';
import {freshRead, quickAct} from './quick-act.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {noteLineTitle} from './note-tree.mjs';
import {iconHtml} from './tree-icons.js';
import {notify} from './small-notice.js';
import {ownerScope, todayKey} from './diary-data.js';
import {esc} from './list-edit.mjs';

export const ASK_AGAIN_MS = 12 * 36e5; // 못 만든 주는 이만큼 지난 뒤에 다시 부탁한다(서버와 같음)
// 만들어 보지도 못한 까닭(인터넷·로그인·다른 기기가 만드는 중): 다음에 들어올 때 다시 부탁한다. 12시간에 한 번은 서버가 지킨다.
const LATER = new Set(['offline', 'not_ready', 'ai_timeout', 'ai_busy', 'session_required', 'auth_unavailable', 'wait', 'not_today']);
const NONE = '아직 스타일이 없어요', OUT = '<svg class="lws-out" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 6h10v10M18 6L6 18"/></svg>';

// live(옷 id) → 지금 입을 수 있는 옷 노트(지운 옷·지난 옷·잠긴 옷은 null), looks = [코디]의 부품({picture, saved, save, hit, infoOf, tall, pool}), picHtml·fillPhotos = 옷 목록과 같은 옷 그림, openCloth(id), count() = 옷 수.
export function createStyle({rt, live, looks, picHtml, fillPhotos, openCloth, count, here}) {
  let html = '';
  const el = document.createElement('div'); el.className = 'lws'; el.dataset.lws = '';
  // at = 보는 주(월요일), open = 펼친 줄, said = 이번 주를 못 만든 까닭.
  const T = {scope: '', phase: 'idle', fresh: false, seq: 0, able: true, weeks: [], marks: new Map(), at: '', open: new Map(), making: false, said: ''};
  const asked = new Map(); // `${사람}:${주}` → 부탁한 때
  const weekNow = () => T.weeks.find(w => w.week === T.at) || null, can = id => !!live(id);
  function reset() { T.seq++; Object.assign(T, {scope: '', phase: 'idle', fresh: false, able: true, weeks: [], marks: new Map(), at: '', making: false, said: ''}); T.open.clear(); asked.clear(); big.close(); html = ''; el.replaceChildren(); }

  // ---------- 읽기·만들기 ----------
  async function read() {
    const scope = ownerScope(rt), seq = ++T.seq, mine = () => seq === T.seq && scope === ownerScope(rt);
    if (T.scope !== scope) { reset(); T.seq = seq; T.scope = scope; }
    T.fresh = true; if (T.phase !== 'ready') T.phase = 'loading';
    let got; try { got = await freshRead(() => readStyle(rt)); }
    catch { if (!mine()) return; if (T.phase === 'ready') notify('스타일을 다시 읽지 못했어요', {error: true, record: false}); else T.phase = 'fail'; T.fresh = false; draw(); return; }
    if (!mine()) return;
    const seen = T.at; Object.assign(T, got, {phase: 'ready', at: got.weeks[0]?.week || ''}); if (seen !== T.at) T.open.clear();
    void make(); draw();
  }
  async function make() {
    const today = todayKey(), week = weekOf(today), key = `${T.scope}:${week}`, last = asked.get(key);
    if (!T.able || T.making || T.weeks.some(w => w.week >= week) || count() < FEW_CLOTHES || (last && Date.now() - last < ASK_AGAIN_MS)) return;
    asked.set(key, Date.now()); T.making = true; T.said = '';
    const got = await makeStyle(today, {rt});
    if (T.scope !== ownerScope(rt) || !asked.has(key)) return; // 그사이 다른 사람으로 바뀌었다
    T.making = false;
    if (got.week) { T.weeks = [got.week, ...T.weeks.filter(w => w.week !== week)]; if (!T.at) T.at = week; } else { T.said = got.code; if (LATER.has(got.code)) asked.delete(key); }
    draw();
  }

  // ---------- 그리기 ----------
  const picOf = attr => `<span class="lws-pic"${attr}></span>`;
  const shapeHtml = b => `<svg class="lw-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"${colorCss(b.color) ? ` style="--nw-fill:${esc(colorCss(b.color))}"` : ''}><path d="${SHAPE_PATHS[buyShape(b.kind)]}"/></svg>`;
  const wearHtml = (ids, row) => (ids.length ? `<div class="lws-wear" role="group" aria-label="함께 입을 옷" data-lws-strip="${esc(row)}" data-no-tab-swipe>${ids.map(id => { const n = live(id); const plain = !!n.plain; return `<button type="button" class="row-act" ${plain ? 'aria-disabled="true"' : `data-lws-cloth="${esc(id)}"`}><span class="lw-pic">${picHtml(n, `style-${row}`)}</span><span class="lw-t">${esc(noteLineTitle(n))}</span></button>`; }).join('')}</div>` : '');
  function rateHtml(key) {
    const now = T.marks.get(key) || 0, one = (v, label, icon) => `<button type="button" class="icon-btn" data-lws-rate="${v}" data-lws-key="${esc(key)}" aria-pressed="${now === v}" aria-label="${label}">${iconHtml(icon, {size: 18})}</button>`;
    return `<span class="lws-rate">${one(LIKE, LIKE_LABEL, 'thumb-up')}${one(DISLIKE, DISLIKE_LABEL, 'thumb-down')}</span>`;
  }
  function rowHtml(row, pic, say, small, inner) {
    const on = opened().has(row);
    return `<li class="lws-row"><button type="button" class="row-act lws-open" data-lws-open="${esc(row)}" aria-expanded="${on}">${pic}<span class="lws-say">${esc(say)}${small ? `<small>${esc(small)}</small>` : ''}</span><span class="lws-go" aria-hidden="true">›</span></button>${on ? `<div class="lws-in">${inner()}</div>` : ''}</li>`;
  }
  const steps = rows => (rows.length ? `<dl class="lws-steps">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '');
  const outLink = (r, cls, inner) => `<a class="${cls}" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" data-lws-read="${esc(r.id)}">${inner}</a>`;
  const tipHtml = t => `<li class="lws-row"><button type="button" class="row-act lws-open" data-lws-tip="${t.n}" aria-haspopup="dialog">${picOf(` data-lws-look="${t.n}"`)}<span class="lws-say">${esc(t.say)}</span><span class="lws-go" aria-hidden="true">›</span></button></li>`;
  function buyHtml(b) {
    const row = `b${b.key}`;
    return rowHtml(row, `<span class="lws-pic">${shapeHtml(b)}</span>`, b.name, [b.price, b.why].filter(Boolean).join(' · '), () => steps(b.fit ? [['핏', b.fit]] : []) + wearHtml(b.wear, row)
      + `<div class="lws-acts"><button type="button" class="row-act" data-lws-gone="have" data-lws-key="${esc(b.key)}">이미 있음</button><button type="button" class="row-act is-sub" data-lws-gone="skip" data-lws-key="${esc(b.key)}">필요 없음</button>${rateHtml(buyKey(b.key))}</div>`);
  }
  const readHtml = r => `<li>${outLink(r, 'lws-read', `<b>${esc(r.title)}${OUT}</b>${r.line ? `<span>${esc(r.line)}</span>` : ''}<small>${esc([r.publisher, agoText(r.day, todayKey())].filter(Boolean).join(' · '))}</small>`)}</li>`;
  function opened() { if (!T.open.has(T.at)) T.open.set(T.at, new Set()); return T.open.get(T.at); }
  function bodyHtml() {
    if (T.phase === 'fail') return failHtml({retry: 'data-lws-retry'});
    if (T.phase !== 'ready') return waitHtml({rows: 5, h: 62});
    const w = weekNow();
    if (!w && T.making) return waitHtml({rows: 5, h: 62}); // 첫 주를 만드는 중
    if (!w) return count() < FEW_CLOTHES || T.said === 'few_clothes' ? emptyHtml(NONE, {hint: '옷을 더 넣으면 가진 옷으로 만들어요'}) : emptyHtml(NONE);
    const i = T.weeks.indexOf(w), tips = tipsShown(w, can), buys = buysShown(w, T.marks, can);
    const step = (d, label) => `<button type="button" class="icon-btn" data-lws-week="${d}" aria-label="${label}"${T.weeks[i - d] ? '' : ' disabled'}>${d < 0 ? '‹' : '›'}</button>`;
    return `<div class="lws-week"><h3 class="lws-h" aria-live="polite">${esc(reviewWeek(w.week).name)}</h3>${step(-1, '앞 주')}${step(1, '다음 주')}</div>`
      + (tips.length || buys.length || w.reads.length ? '' : emptyHtml('이 주에 볼 것이 없어요'))
      + '<div class="lws-cols"><div>' + (tips.length ? `<ul aria-label="이렇게 입기">${tips.map(tipHtml).join('')}</ul>` : '')
      + (buys.length ? `<h3 class="lws-h">살 것</h3><ul aria-label="살 것">${buys.map(buyHtml).join('')}</ul>` : '') + '</div>'
      + (w.reads.length ? `<div><h3 class="lws-h">글</h3><ul aria-label="글">${w.reads.map(readHtml).join('')}</ul></div>` : '') + '</div>';
  }
  // 글이 바뀔 때만 다시 만들고, 초점과 옆으로 밀어 둔 줄을 지킨다. after = 초점을 둘 곳(누른 단추가 사라질 때).
  const keyOf = b => { const d = b?.dataset; return !d ? '' : Object.entries(d).filter(([k]) => /^lws/.test(k) && k !== 'lwsStrip').map(([k, v]) => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${CSS.escape(v)}"]`).join(''); };
  let after = '';
  function draw() {
    const w = weekNow(), now = bodyHtml(), fresh = now !== html;
    if (fresh) {
      const held = el.contains(document.activeElement) ? document.activeElement.closest('button,a') : null, spot = held && `${held.dataset.lwsCloth ? `[data-lws-strip="${CSS.escape(held.closest('[data-lws-strip]').dataset.lwsStrip)}"] ` : ''}${keyOf(held)}`;
      const at = new Map([...el.querySelectorAll('[data-lws-strip]')].map(s => [s.dataset.lwsStrip, s.scrollLeft]));
      html = now; el.innerHTML = now;
      for (const s of el.querySelectorAll('[data-lws-strip]')) if (at.get(s.dataset.lwsStrip)) s.scrollLeft = at.get(s.dataset.lwsStrip);
      if (held) { const to = spot && el.querySelector(spot); (to && !to.disabled ? to : (after && el.querySelector(after)) || el.querySelector('.lws-week button:not(:disabled)') || el.querySelector('[data-lws-tip],[data-lws-open]'))?.focus({preventScroll: true}); }
    }
    // 코디 그림은 같은 자리면 같은 요소라(life-wardrobe-flat.js) 다시 그려도 깜박이지 않는다.
    for (const s of el.querySelectorAll('[data-lws-look]')) { const t = w.tips.find(x => x.n === +s.dataset.lwsLook), pic = looks.picture(`card:style:${w.week}:${t.n}`, t.wear); if (s.firstChild !== pic) s.replaceChildren(pic); }
    if (fresh) fillPhotos(el);
    big.paint();
  }
  // 부르는 쪽(life-wardrobe.js)이 이 자리에 놓은 뒤, 그리고 옷이 바뀔 때마다 부른다. 이번에 들어와 아직 안 읽었으면 읽는다.
  function paint() { if (!T.fresh || T.scope !== ownerScope(rt)) void read(); draw(); }
  // [스타일]을 새로 누름: 늘 가장 새 주부터.
  function show() { if (T.weeks[0]) T.at = T.weeks[0].week; paint(); }

  // ---------- 누르기 ----------
  // 여러 번 이어 누르면 마지막 뜻만 서버로 간다.
  function mark(key, value) {
    const had = T.marks.get(key) || 0, put = v => { const next = new Map(T.marks); if (v) next.set(key, v); else next.delete(key); T.marks = next; draw(); };
    return quickAct({key: `wardrobe-style:${key}`, apply: () => put(value), revert: () => put(had), send: () => saveMark(key, value, rt)});
  }
  function drop(how, key) {
    const w = weekNow(), rows = buysShown(w, T.marks, can), i = rows.findIndex(b => b.key === key), b = rows[i], near = rows[i + 1] || rows[i - 1], g = goneMark(how, key); if (!b) return;
    after = near ? `[data-lws-open="${CSS.escape(`b${near.key}`)}"]` : ''; void mark(g.key, g.value); after = '';
    notify(`${b.name} 뺌`, {label: how === HAVE ? '이미 있음' : '필요 없음', undo: () => { void mark(g.key, 0); return true; }});
  }
  // 크게 보기: 지금 보는 주의 코디들을 그대로 쓴다(따로 읽거나 저장하지 않음).
  const big = createStyleBig({looks, live, picHtml, fillPhotos, openCloth, steps, rateHtml, week: () => { const w = weekNow(); return w && {week: w.week, tips: tipsShown(w, can)}; }, fromHtml: t => { const r = weekNow()?.reads.find(x => x.id === t.from); return r ? outLink(r, 'lws-from', '참고한 글') : ''; }, rate: b => void mark(b.dataset.lwsKey, nextRating(T.marks.get(b.dataset.lwsKey), Number(b.dataset.lwsRate)))});
  el.addEventListener('click', e => {
    const b = e.target.closest?.('button'); if (!b || !el.contains(b)) return; const d = b.dataset, w = weekNow();
    if ('lwsRetry' in d) { T.phase = 'idle'; void read(); draw(); }
    else if (d.lwsOpen) { const on = opened(); if (!on.delete(d.lwsOpen)) on.add(d.lwsOpen); draw(); }
    else if (d.lwsWeek) { const next = T.weeks[T.weeks.indexOf(w) - Number(d.lwsWeek)]; if (next) { T.at = next.week; draw(); } }
    else if (d.lwsRate) void mark(d.lwsKey, nextRating(T.marks.get(d.lwsKey), Number(d.lwsRate)));
    else if (d.lwsGone) drop(d.lwsGone, d.lwsKey);
    else if (d.lwsTip) big.open(+d.lwsTip, b);
    else if (d.lwsCloth) openCloth(d.lwsCloth);
  });
  // 다른 화면에 다녀오면 다시 읽는다(다른 기기에서 누른 것, 그사이 만들어진 새 주).
  window.addEventListener('kptu:view-changed', () => { if (!here()) T.fresh = false; });
  return {el, paint, show, reset};
}
