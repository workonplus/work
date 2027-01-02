// 기록 넣기 06(요청 요청 4980, docs/design/note-record-embed.md 5절): 넣은 기록 칸을 그리는 한 곳.
// 읽기 화면은 ed-render.mjs가 둔 빈 틀(div.ed-embed[data-embed-kind][data-embed-id][data-embed-look])을 fillEmbeds가 채우고,
// 편집기의 노드 그림(ed-editor.js embedView)도 같은 그리기(mountEmbed)를 쓴다. 제목·글은 저장하지 않고 볼 때마다 읽는다(embed-read.js).
// 칸 머리: 꼬리표 · 제목 · 작은 글자 · 날짜 · 펴기 꺾쇠 · (읽기) 원본 열기 / (수정) ⋯. 세 모양: 한 줄 · 앞 몇 줄 · 전체 글. 넣은 글 안의 넣은 기록은 늘 한 줄(겹은 하나).
import {kindTagHtml} from './link-kinds.mjs';
import {EMBED_KINDS} from './ed-schema.mjs';
import {renderDoc} from './ed-render.mjs';
import {fillPhotos} from './note-body-photos.js';
import {waitInlineHtml, FAIL_TEXT} from './wait-state.js';
import {chevHtml} from './fold-chevron.mjs';
import {readEmbeds, forgetEmbed, rememberTitle, embedTitle} from './embed-read.js';
import {embedKey, lookOf, goneText, dayText, trashKind, kindName, embedPlan, localRow} from './embed-model.mjs';
import {restoreFromTrashKind} from './trash-rpc.js';
import {notify} from './small-notice.js';
import {notesHiddenNow} from './mirror-lock.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const states = new WeakMap(); // 칸 → {kind, id, look, show, row, ctx, depth}
const VIA = {note: '담긴 노트가 휴지통에 있어요'}; // 그 밖(담긴 곳이 휴지통)은 얼굴마다 낱말이 달라 '담긴 곳'으로 적는다

const slotOf = el => el?.closest?.('.ed-embed');
const shownLook = s => s.depth ? 'line' : s.show ?? s.look;
const refOf = s => ({kind: s.kind, id: s.id, ...(shownLook(s) === 'full' ? {full: true} : {}), ...(s.depth ? {head: false} : {})});
const readCtx = ctx => ({selfId: ctx.selfId?.() || '', notes: ctx.notes?.() || null, hidden: ctx.hidden || (() => false), ...(ctx.hasBody ? {hasBody: ctx.hasBody} : {}), ...(ctx.titleOf ? {titleOf: ctx.titleOf} : {})});

function headHtml(s, {title = '', sub = '', at = '', muted = false, open = true, fold = true, extra = ''} = {}) {
  const tag = EMBED_KINDS.includes(s.kind) ? kindTagHtml(s.kind) : '', day = dayText(at), look = shownLook(s);
  const inner = `${tag}<span class="ed-embed-title${muted ? ' is-muted' : ''}">${esc(title)}</span>${sub ? `<small class="ed-embed-sub">${esc(sub)}</small>` : ''}${day ? `<time class="ed-embed-date">${esc(day)}</time>` : ''}`;
  const line = open && s.ctx.open ? `<button type="button" class="row-act ed-embed-line" data-embed-open aria-label="${esc(`원본 열기: ${title}`)}">${inner}</button>` : `<span class="ed-embed-line">${inner}</span>`;
  const chev = fold && !s.depth ? `<button type="button" class="icon-btn ed-embed-fold" data-embed-fold aria-expanded="${look !== 'line'}" aria-label="${look === 'line' ? '펴기' : '접기'}">${chevHtml(false)}</button>` : '';
  const more = s.depth ? '' : s.ctx.menu ? '<button type="button" class="icon-btn ed-embed-more" data-embed-more aria-haspopup="menu" aria-expanded="false" aria-label="넣은 기록 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button>' : '';
  return `<div class="ed-embed-head">${line}${extra}${chev}${more}</div>`;
}
const stateLine = (s, text, extra = '') => headHtml(s, {title: text, muted: true, open: false, fold: false, extra});

function paint(slot) {
  const s = states.get(slot); if (!s) return;
  const row = s.row, look = shownLook(s);
  slot.dataset.embedShow = look || 'mid';
  slot.dataset.embedState = row ? row.state : 'wait';
  slot.setAttribute('role', 'group'); slot.setAttribute('aria-label', '넣은 기록');
  if (!row) { slot.innerHTML = headHtml(s, {title: '', open: false, fold: false, extra: waitInlineHtml()}); return; }
  if (row.state === 'self') { slot.innerHTML = stateLine(s, '지금 보는 이 노트'); return; }
  if (row.state === 'lock') { slot.innerHTML = stateLine(s, '잠긴 노트'); return; }
  if (row.state === 'unknown') { slot.innerHTML = stateLine(s, '넣은 기록'); return; }
  if (row.state === 'fail') { slot.innerHTML = stateLine(s, embedTitle(s) ? `${embedTitle(s)} · ${FAIL_TEXT}` : FAIL_TEXT, '<button type="button" class="row-act ed-embed-act" data-embed-retry>다시</button>'); return; }
  if (row.state === 'gone') { slot.innerHTML = stateLine(s, goneText(s.kind)); return; }
  if (row.state === 'trash') {
    const via = VIA[row.via] || (row.via ? '담긴 곳이 휴지통에 있어요' : '');
    slot.innerHTML = stateLine(s, `휴지통에 있음${row.title ? ` · ${row.title}` : ''}`, via ? `<small class="ed-embed-sub">${esc(via)}</small>` : s.depth ? '' : '<button type="button" class="row-act ed-embed-act" data-embed-restore>되살리기</button>');
    return;
  }
  const title = row.title || kindName(s.kind);
  rememberTitle(s.kind, s.id, title);
  slot.innerHTML = headHtml(s, {title, sub: row.sub || '', at: row.at});
  if (look === 'line') return;
  const body = document.createElement('div'); body.className = 'ed-embed-body';
  if (look === 'full') {
    if (row.lead && row.doc) { const p = document.createElement('p'); p.className = 'ed-embed-lead'; p.textContent = row.lead; body.append(p); }
    if (row.doc) {
      try { body.append(renderDoc(row.doc, null, {embed: true})); } catch { body.textContent = row.head || ''; }
      if (row.photos) fillPhotos(body, row.photos, {room: true, zoom: !s.ctx.menu}); // 담긴 노트의 첨부로 — 노트 본문 사진과 같은 길
      fillEmbeds(body, s.ctx, {depth: s.depth + 1}); // 넣은 글 안의 넣은 기록은 한 줄(다시 펴지 않는다)
    } else for (const para of String(row.text ?? row.head ?? '').split(/\n{2,}/)) { const p = document.createElement('p'); p.textContent = para; body.append(p); }
    if (row.cut) body.insertAdjacentHTML('beforeend', `<p class="ed-embed-cut">여기까지만 보여요${s.ctx.open ? ' <button type="button" class="row-act ed-embed-act" data-embed-open>원본 열기</button>' : ''}</p>`);
  } else {
    const p = document.createElement('p'); p.className = 'ed-embed-headtext'; p.textContent = `${row.head || ''}${row.more ? '…' : ''}`;
    if (row.head) body.append(p);
  }
  if (body.childNodes.length) slot.append(body);
}

async function load(slots) {
  const list = slots.map(el => states.get(el)).filter(Boolean);
  if (!list.length) return;
  const ctx = list[0].ctx;
  let got;
  try { got = await readEmbeds(list.map(refOf), readCtx(ctx)); } catch { got = new Map(); }
  for (const slot of slots) {
    const s = states.get(slot); if (!s || !slot.isConnected) continue;
    s.row = got.get(embedKey(s.kind, s.id)) || {state: 'fail'};
    paint(slot);
  }
}

function onClick(e) {
  const hit = e.target.closest?.('[data-embed-open],[data-embed-fold],[data-embed-retry],[data-embed-restore],[data-embed-more]');
  const slot = slotOf(hit), s = slot && states.get(slot);
  if (!hit || !s) return;
  e.preventDefault(); e.stopPropagation();
  if (hit.matches('[data-embed-fold]')) { s.show = shownLook(s) === 'line' ? (s.look === 'line' ? '' : s.look) : 'line'; if (s.show === 'full' && !s.row?.doc && s.row?.text == null) { s.row = null; paint(slot); void load([slot]); } else paint(slot); slot.querySelector('[data-embed-fold]')?.focus({preventScroll: true}); return; }
  if (hit.matches('[data-embed-retry]')) { forgetEmbed(s.kind, s.id); s.row = null; paint(slot); void load([slot]); return; }
  if (hit.matches('[data-embed-more]')) { s.ctx.menu?.(slot, hit); return; }
  if (hit.matches('[data-embed-restore]')) {
    hit.disabled = true;
    void restoreFromTrashKind(trashKind(s.kind), s.id).then(r => {
      if (!r?.ok) { hit.disabled = false; notify(r?.message || '되살리지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); return; }
      notify('되살렸어요.', {record: false});
      forgetEmbed(s.kind, s.id); s.ctx.restored?.(s.kind, s.id); s.row = null; if (slot.isConnected) { paint(slot); void load([slot]); }
    });
    return;
  }
  // 원본 열기: 다녀오면(뒤로) 이 칸만 다시 읽는다.
  forgetEmbed(s.kind, s.id);
  const back = () => { window.removeEventListener('popstate', back); if (slot.isConnected && states.get(slot) === s) { forgetEmbed(s.kind, s.id); void load([slot]); } };
  window.addEventListener('popstate', back);
  s.ctx.open?.(s.kind, s.id, slot.querySelector('[data-embed-open]') || slot);
}
const bound = new WeakSet();
function bind(root) { if (bound.has(root)) return; bound.add(root); root.addEventListener('click', onClick); }

function adopt(slot, ctx, depth) {
  const kind = slot.dataset.embedKind || '', id = (slot.dataset.embedId || '').toLowerCase(), look = lookOf(slot.dataset.embedLook);
  const had = states.get(slot);
  const s = {kind, id, look, show: had && had.kind === kind && had.id === id && had.look === look ? had.show : undefined, row: null, ctx, depth, hid: notesHiddenNow()};
  states.set(slot, s);
  // 묻지 않아도 아는 것(자기 자신·잠긴 노트·화면이 가진 노트·모르는 종류)은 기다림 없이 바로 최종 모양으로 그린다.
  const c = readCtx(ctx), [plan] = embedPlan([{kind, id}], c);
  if (plan.from === 'self' || plan.from === 'lock' || plan.from === 'unknown') s.row = {state: plan.from};
  else if (plan.from === 'local') s.row = localRow(plan.note, {full: shownLook(s) === 'full', titleOf: c.titleOf});
  paint(slot);
  return !s.row;
}

// 떠 있는 동안 노트 잠금이 걸리거나 풀리면 이미 그린 칸도 다시 판정해 그린다(넣은 글 안의 칸은 바깥 칸과 함께). 쓰던 편집기·읽던 노트는 그대로 둔다.
window.addEventListener('kptu:feature-lock-changed', () => {
  const now = notesHiddenNow(), again = [...document.querySelectorAll('.ed-embed[data-embed-state]')].filter(el => { const s = states.get(el); return s && !s.depth && s.row && s.hid !== now; });
  const ask = again.filter(el => adopt(el, states.get(el).ctx, 0));
  for (const el of ask) void load([el]);
});

// ctx: {selfId(), notes(), hidden(note), hasBody(note), titleOf(note), open(kind, id, trigger), menu(slot, button)?, restored(kind, id)?}
// 화면 가까이 온 칸만 읽는다(한 번에 모아 요청 하나). all: 화면에 보이지 않는 칸도 바로 모두(보내기 파일 — 화면 밖에서 그린다).
export function fillEmbeds(root, ctx, {depth = 0, all = false} = {}) {
  if (!root || !ctx) return 0;
  const slots = [...root.querySelectorAll('.ed-embed[data-embed-kind]')].filter(el => !states.has(el) || states.get(el).depth === depth);
  if (!slots.length) return 0;
  bind(root);
  const ask = slots.filter(slot => adopt(slot, ctx, depth));
  if (!ask.length) return slots.length; // 넣은 것이 노트뿐이면 요청 없이 한 번에
  if (depth || all || typeof IntersectionObserver !== 'function') { void load(ask); return slots.length; }
  let batch = [], queued = false;
  const io = new IntersectionObserver(entries => {
    for (const en of entries) if (en.isIntersecting) { io.unobserve(en.target); batch.push(en.target); }
    if (batch.length && !queued) { queued = true; queueMicrotask(() => { const now = batch; batch = []; queued = false; void load(now); }); }
  }, {rootMargin: '600px 0px'});
  for (const slot of ask) io.observe(slot);
  return slots.length;
}

// 편집기 노드 그림(ed-editor.js): 같은 칸을 그 자리에서. update(attrs)는 모양만 바뀌면 다시 읽지 않는다.
export function mountEmbed(slot, attrs, ctx) {
  const set = a => { slot.dataset.embedKind = a.kind || ''; slot.dataset.embedId = a.id || ''; slot.dataset.embedLook = a.look || ''; };
  set(attrs); slot.classList.add('ed-embed'); bind(slot);
  if (adopt(slot, ctx, 0)) void load([slot]);
  return {
    update(a) {
      const s = states.get(slot), same = s && s.kind === a.kind && s.id === String(a.id || '').toLowerCase();
      set(a);
      if (!same) { if (adopt(slot, ctx, 0)) void load([slot]); return; }
      const was = shownLook(s); s.look = lookOf(a.look); s.show = undefined;
      if (shownLook(s) === 'full' && was !== 'full' && !s.row?.doc && s.row?.text == null) { s.row = null; paint(slot); void load([slot]); } else paint(slot);
    },
    reload() { const s = states.get(slot); if (!s) return; forgetEmbed(s.kind, s.id); void load([slot]); },
  };
}
