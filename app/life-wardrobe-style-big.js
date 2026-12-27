// 생활 › 옷장 [스타일]의 코디 크게 보기(설계 docs/design/wardrobe-style.md 7절): 큰 그림 · 입은 옷 · 바꿔 입어 보기 · 고른 이유 · 단계.
// - 공용 아래 판(bottom-sheet.js) 하나. 좌우로 밀거나 ‹ ›·방향키로 그 주의 다음 코디, 뒤로가기 한 번이면 보던 목록 그대로.
// - 그림을 누르면 그림만 전체 화면(life-wardrobe-full.js), 옷 칸을 누르면 같은 자리의 내 다른 옷이 한 줄로 나오고, 누르는 대로 그림이 바뀐다(계산은 wardrobe-style-model.mjs swapsFor).
// - 바꿔 본 모양은 창이 열려 있는 동안만 이 화면에 있다(서버·기기 어디에도 적지 않음). 남기려면 [코디로 저장]. 원래 제안은 그대로다.
// - 고른 이유와 단계는 처음 제안의 옷을 말하므로, 옷을 바꾼 동안에는 보이지 않는다.
import {SLOT_NAMES} from './wardrobe-outfit-model.mjs';
import {seatOf, swapsFor, tipKey} from './wardrobe-style-model.mjs';
import {openBottomSheet} from './bottom-sheet.js';
import {bindSideSwipe} from './side-swipe.js';
import {bindSpread} from './life-wardrobe-full.js';
import {noteLineTitle} from './note-tree.mjs';
import {esc} from './list-edit.mjs';

// week() → {week, tips(지금 보일 코디들)} 또는 null. rateHtml(열쇠)·rate(단추) = 좋아요·별로예요, fromHtml(코디) = 참고한 글, steps(줄들) = 단계 목록.
export function createStyleBig({looks, live, picHtml, fillPhotos, openCloth, week, steps, rateHtml, fromHtml, rate}) {
  let V = null; // {sheet, n(코디 번호), tried(번호 → 바꿔 본 모양들), at(고른 옷의 차례, -1 없음), pool(그 자리에 바꿔 입을 옷들)}
  const tips = () => week()?.tips || [], tipOf = () => tips().find(t => t.n === V.n), idsOf = t => V.tried.get(t.n)?.at(-1) || t.wear, q = s => V.sheet.panel.querySelector(s), nameOf = id => noteLineTitle(live(id));
  const fullOf = id => [nameOf(id), ...looks.infoOf(live(id))].join(' · ');

  function open(n, trigger) {
    V = {sheet: null, n, tried: new Map(), at: -1, pool: []};
    const html = `<div class="lw lws lws-big${looks.tall() ? ' has-worn' : ''}"><div class="bottom-sheet-head lw-form-head" data-lwb-head><span data-lwb-nav><button type="button" class="icon-btn" data-lwb-step="-1" aria-label="앞 코디">‹</button><span data-lwb-count role="status"></span><button type="button" class="icon-btn" data-lwb-step="1" aria-label="다음 코디">›</button></span><button type="button" class="icon-btn" data-lwb-close aria-label="닫기">✕</button></div>`
      + '<div class="lws-big-cols"><div class="lo-board" role="button" tabindex="0" aria-label="코디 그림 크게 보기" data-lwb-pic></div><div class="lo-slots"><div class="lws-wear" role="group" aria-label="입은 옷" data-lwb-wear></div><div class="lo-slot" data-lwb-swap hidden></div><div class="lws-acts" data-lwb-acts></div><div data-lwb-say></div></div></div></div>';
    const v = V; V.sheet = openBottomSheet({id: 'lifeStyleSheet', className: 'lws-sheet', label: '코디 크게 보기', html, trigger, host: document.querySelector('#appView') || document.body, onClick: tap, onClose: () => { if (V === v) V = null; }});
    const p = V.sheet.panel; bindSideSwipe(p, {key: 'lwbSwipe', onSwipe: dir => step(dir)});
    p.addEventListener('keydown', e => { const dir = {ArrowLeft: -1, ArrowRight: 1}[e.key]; if (!dir || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return; e.preventDefault(); step(dir); });
    const show = () => { const t = tipOf(); looks.full(`style:${week().week}:${t.n}`, q('[data-lwb-pic]'), idsOf(t), t.wear); };
    p.addEventListener('click', e => { if (e.target.closest?.('[data-lwb-pic]')) show(); }); bindSpread(p, '[data-lwb-pic]', show);
    p.addEventListener('keydown', e => { if (['Enter', ' '].includes(e.key) && e.target.matches?.('[data-lwb-pic]')) { e.preventDefault(); show(); } });
    paint(); q('[data-lwb-close]').focus({preventScroll: true});
  }
  function close() { if (V) void V.sheet.close({focus: false}); }

  // ---------- 그리기 ----------
  // 글이 바뀐 칸만 다시 만든다(밀어 둔 줄과 초점을 지킨다).
  const put = (sel, html) => { const box = q(sel); if (box.lwbHtml === html) return false; box.lwbHtml = html; box.innerHTML = html; return true; };
  function paint() {
    if (!V) return; const all = tips(), t = tipOf(); if (!t) { close(); return; } // 그사이 옷을 지워 이 코디가 없어졌다
    if (!idsOf(t).every(live)) { V.tried.delete(t.n); V.at = -1; } // 바꿔 입은 옷이 그사이 없어졌다
    const i = all.indexOf(t), ids = idsOf(t), tried = ids !== t.wear, kept = looks.saved(ids), panel = V.sheet.panel;
    put('[data-lwb-count]', all.length > 1 ? `${i + 1} / ${all.length}` : ''); q('[data-lwb-nav]').hidden = all.length < 2; for (const b of panel.querySelectorAll('[data-lwb-step]')) b.disabled = !all[i + Number(b.dataset.lwbStep)];
    const pic = looks.picture(`shot:style:${week().week}:${t.n}`, ids, t.wear), board = q('[data-lwb-pic]'); if (board.firstChild !== pic) board.replaceChildren(pic);
    let fresh = put('[data-lwb-wear]', ids.map((id, n) => `<button type="button" class="row-act lo-pick" data-lwb-cloth="${n}"><span class="lw-pic">${picHtml(live(id), 'big-wear')}</span><span class="lw-t">${esc(nameOf(id))}</span></button>`).join(''));
    for (const b of panel.querySelectorAll('[data-lwb-cloth]')) b.setAttribute('aria-pressed', String(+b.dataset.lwbCloth === V.at));
    const box = q('[data-lwb-swap]'), now = ids[V.at]; box.hidden = !now;
    if (now) {
      const list = V.pool.filter(live), seat = seatOf(looks.pool([now], now).wear[0].slot), full = esc(fullOf(now)), more = put('[data-lwb-swap]', `<div class="lo-slot-head"><span class="lw-label">${seat === 'top' ? '상의' : SLOT_NAMES[seat]}</span><span class="lo-now" data-lwb-now></span></div><div class="lo-strip" role="group" aria-label="바꿔 입을 옷">${list.map(id => `<button type="button" class="row-act lo-pick" data-lwb-to="${esc(id)}" aria-label="${esc(fullOf(id))}"><span class="lw-pic">${picHtml(live(id), 'big-swap')}</span></button>`).join('')}</div>${list.length > 1 ? '' : '<p class="lo-meta">바꿔 입을 다른 옷이 없어요</p>'}`);
      if (more) box.querySelector('[data-lwb-now]').lwbHtml = null; put('[data-lwb-now]', live(now).plain ? full : `<button type="button" class="row-act" data-lwb-open aria-label="${full} 열기">${full} ›</button>`); fresh ||= more;
      for (const b of box.querySelectorAll('[data-lwb-to]')) b.setAttribute('aria-pressed', String(b.dataset.lwbTo === now));
    }
    const held = q('[data-lwb-acts]').contains(document.activeElement);
    if (put('[data-lwb-acts]', `<button type="button" class="row-act" data-lwb-save aria-disabled="${kept}">${kept ? '저장됨' : '코디로 저장'}</button>${tried ? '<span class="lws-rate"><button type="button" class="row-act" data-lwb-undo>되돌리기</button><button type="button" class="row-act" data-lwb-first>처음 제안</button></span>' : fromHtml(t) + rateHtml(tipKey(week().week, t.n))}`) && held) (V.back && q(V.back) || q('[data-lwb-save]')).focus({preventScroll: true});
    put('[data-lwb-say]', tried ? '<p class="lws-big-say">내가 바꾼 코디</p>' : `<p class="lws-big-say">${esc(t.say)}</p>${t.why.length ? `<p class="lws-why">${esc(t.why.join(' '))}</p>` : ''}${steps(t.how.map(h => [h.part, h.text]))}`);
    if (fresh) fillPhotos(panel);
  }

  // ---------- 누르기 ----------
  function step(dir) { const all = tips(), next = all[all.indexOf(tipOf()) + dir]; if (!next) return; V.n = next.n; V.at = -1; V.sheet.panel.scrollTop = 0; q('[data-lwb-wear]').scrollLeft = 0; paint(); }
  function fill() { const id = idsOf(tipOf())[V.at]; if (!id) return; const {wear, all} = looks.pool(idsOf(tipOf()), id); V.pool = swapsFor(wear, id, all).map(c => c.id); }
  // 그 옷 고르기(다시 누르면 접음). 후보는 고를 때 한 번 정해, 옷을 바꿔 보는 동안 줄의 차례가 움직이지 않는다.
  function choose(i) {
    V.at = i === V.at ? -1 : i;
    fill();
    paint(); if (V.at < 0) return;
    q('[data-lwb-swap] [aria-pressed="true"]')?.scrollIntoView({block: 'nearest', inline: 'center'}); q(`[data-lwb-cloth="${i}"]`).scrollIntoView({block: 'nearest', inline: 'nearest'});
  }
  function wear(id) { const t = tipOf(), ids = idsOf(t); if (ids[V.at] === id) return; V.tried.set(t.n, [...(V.tried.get(t.n) || []), ids.map((x, i) => (i === V.at ? id : x))]); paint(); }
  function undo(all) { const t = tipOf(), had = V.tried.get(t.n) || []; if (all || had.length < 2) V.tried.delete(t.n); else V.tried.set(t.n, had.slice(0, -1)); fill(); V.back = all ? '' : '[data-lwb-undo]'; paint(); V.back = ''; }
  function tap(b) {
    const d = b.dataset; if (!V) return;
    if ('lwbClose' in d) void V.sheet.close();
    else if (d.lwbStep) step(+d.lwbStep);
    else if (d.lwbCloth) choose(+d.lwbCloth);
    else if (d.lwbTo) wear(d.lwbTo);
    else if ('lwbOpen' in d) { const id = idsOf(tipOf())[V.at]; void V.sheet.close({focus: false}).then(() => openCloth(id)); }
    else if ('lwbUndo' in d) undo(false);
    else if ('lwbFirst' in d) undo(true);
    else if ('lwbSave' in d) { const ids = idsOf(tipOf()); if (!looks.saved(ids)) void looks.save(ids, tipOf().wear); }
    else if (d.lwsRate) { V.back = `[data-lws-rate="${d.lwsRate}"]`; rate(b); if (V) V.back = ''; }
  }
  return {open, close, paint};
}
