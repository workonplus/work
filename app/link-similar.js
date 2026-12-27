// LINK-서로연결 2단계(요청 4325, 설계 5-2·16절): 연결 줄의 [비슷한 것 찾기] — 누를 때만 서버(app_ties_similar)에 한 번 묻고, 연결 줄 머리 바로 아래 칸에 세 줄까지 보인다.
// 이 칸(data-link-similar)의 그리기 주인은 이 모듈 하나. 누르기 전에는 이 파일도 부르지 않는다(link-line.js가 그때 부름).
//  - 서버가 고른 제목·겹친 낱말만 받는다(본문 없음, AI 부르지 않음). 휴지통·잠근 폴더·이미 이은 것·뺀 것은 서버가 답하지 않는다.
//  - 제목 누르기 = 그 기록(뒤로 한 번이면 이 칸이 열린 그대로). [연결] = 연결 줄의 잇기 그대로. [아니요] = 서버에 뺀 것으로 적고 [되돌리기].
//  - 줄이 빠지면 다음 것이 그 자리로 온다(서버가 여섯 개까지 준다).
import {kindTagHtml} from './link-kinds.mjs';
import {linkKey} from './link-model.mjs';
import {similarRows, similarWhy, dismissPlace, SIMILAR_SHOW} from './link-similar-model.mjs';
import {addRelatedHidden, removeRelatedHidden} from './note-related-hidden-data.js';
import {waitHtml, emptyHtml} from './wait-state.js';
import {notify} from './small-notice.js';
import {partStyles} from './part-styles.js';
await partStyles('link-similar');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const rpc = (name, body) => window.KPTURuntime.api(`/rest/v1/rpc/${name}`, {method: 'POST', body, singleFlight: false});
// 비슷한 것 찾기(설계 16절): 서버가 고른 제목·겹친 낱말만. 운영자 작업공간이 아니면 서버가 거절한다.
const readSimilar = me => rpc('app_ties_similar', {p_type: me.type, p_ref: me.ref});
// [아니요]: 서버에 뺀 것으로 적고, 되돌릴 표시를 돌려준다.
async function dismissSimilar(me, other) {
  const place = dismissPlace(me, other);
  if (place.table === 'hidden') { await addRelatedHidden(place.noteId, place.kind, place.targetId); return place; }
  const got = await rpc('app_tie_add', {p_a: {type: me.type, ref: me.ref}, p_b: {type: other.type, ref: other.ref}, p_origin: 'ai', p_dismiss: true}); // 거절 줄의 출처 낱말은 서버가 'ai' 하나만 받는다
  return {table: 'ties', id: got?.status === 'dismissed' ? got.id : null}; // 그사이 이은 짝이면 서버가 그대로 둔다(지울 거절 줄 없음)
}
async function undoDismiss(mark) {
  if (mark.table === 'hidden') await removeRelatedHidden(mark.noteId, mark.kind, mark.targetId);
  else if (mark.id) await rpc('app_tie_remove', {p_id: mark.id});
}
// 펼쳐 둔 칸(끝점 열쇠 → 받은 줄). 화면 메모리만. 다른 기록에 갔다 뒤로 오면 다시 묻지 않고 그대로 보인다.
const kept = new Map();
window.addEventListener('kptu:session-changed', () => kept.clear());
export const keptSimilar = id => kept.has(id);

/** opts: {me, reuse(뒤로 온 것 — 받아 둔 줄 그대로), connected()=>이은 열쇠 모음, add(others)=>이은 수, open(row, trigger), focusHome()} */
export function mountSimilar(host, opts) {
  const id = linkKey(opts.me);
  let alive = true, run = 0, rows = opts.reuse && kept.get(id) || null, failed = false;
  const gone = new Set(); // 이 칸에서 뺀 줄(서버 답을 기다리는 동안도)
  // 노트 아래 '관련' 칸(note-related.js)에 지금 펼쳐져 보이는 기록은 여기서 다시 보이지 않는다(같은 기록은 한 화면에 한 번, 접어 두었으면 여기에 보인다). 그 칸이 다시 그려지면 아래 onRelated가 맞춘다.
  const related = () => new Set(opts.me.type !== 'note' ? [] : [...document.querySelectorAll('[data-note-related]:not([hidden]) details[open] [data-note-rel]')].map(b => linkKey({type: b.dataset.noteRel, ref: b.dataset.noteRelId})));
  const open = () => { const near = related(); return (rows || []).filter(r => !gone.has(r.key) && !opts.connected().has(r.key) && !near.has(r.key)); };
  const shown = () => open().slice(0, SIMILAR_SHOW);
  const onlyRelated = () => !!rows && !shown().length && rows.some(r => !gone.has(r.key) && !opts.connected().has(r.key));
  host.hidden = false;
  function paint(focusAt = -1) {
    if (!alive) return;
    if (failed) host.innerHTML = '<p class="link-sim-line" role="status">찾지 못했어요 <button type="button" class="row-act link-retry" data-sim-retry>다시</button></p>';
    else if (!rows) host.innerHTML = waitHtml({rows: SIMILAR_SHOW}); // 줄 셋 자리를 미리 잡는다
    else {
      const list = shown();
      host.innerHTML = list.length ? `<ul class="link-list" aria-label="비슷한 기록">${list.map(r => `<li class="link-row link-sim-row" data-sim-key="${esc(r.key)}"><button type="button" class="row-act link-open" data-sim-go>${kindTagHtml(r.type)}<span class="link-sim-text"><span class="link-title">${esc(r.title)}</span><small class="link-sub">${esc(similarWhy(r.why))}</small></span></button><button type="button" class="row-act link-add link-sim-yes" data-sim-yes aria-label="${esc(`연결: ${r.title}`)}">연결</button><button type="button" class="row-act link-add" data-sim-no aria-label="${esc(`아니요: ${r.title}`)}">아니요</button></li>`).join('')}</ul>` : emptyHtml(onlyRelated() ? "아래 '관련'에 있는 것 말고는 없어요" : '비슷한 기록이 없어요');
    }
    if (focusAt < 0) return;
    const next = [...host.querySelectorAll('[data-sim-yes]')];
    if (next.length) next[Math.min(focusAt, next.length - 1)].focus({preventScroll: true}); else opts.focusHome();
  }
  async function load() {
    const mine = ++run;
    try { const got = similarRows(await readSimilar(opts.me)); if (!alive || mine !== run) return; rows = got; kept.set(id, got); failed = false; }
    catch { if (!alive || mine !== run) return; failed = true; }
    paint();
  }
  const back = key => { gone.delete(key); paint(); };
  async function accept(row, at) {
    gone.add(row.key); paint(at);
    if (!await opts.add([{type: row.type, ref: row.ref}]).catch(() => 0)) { back(row.key); return; } // 못 이으면 연결 줄이 알린다
    gone.delete(row.key); paint(); // 이제 '연결'에 있어 여기서는 빠진다. 거기서 끊으면 다시 보인다
  }
  async function refuse(row, at) {
    gone.add(row.key); paint(at);
    const sending = dismissSimilar(opts.me, row).then(mark => ({mark}), () => null);
    notify('추천에서 뺐어요', {label: '추천 빼기', undo: async () => {
      const sent = await sending; if (!sent) return false;
      await undoDismiss(sent.mark); forgetGone(row); back(row.key); return true;
    }});
    if (!await sending) { back(row.key); notify('추천에서 빼지 못했어요. 다시 눌러 주세요.', {error: true}); return; }
    const had = kept.get(id); if (had) kept.set(id, had.filter(r => r.key !== row.key)); // 갔다 와도 뺀 채
  }
  const forgetGone = row => { const had = kept.get(id); if (had && rows && !had.some(r => r.key === row.key)) kept.set(id, rows); };
  const onClick = e => {
    const t = e.target.closest?.('[data-sim-retry],[data-sim-go],[data-sim-yes],[data-sim-no]');
    if (!t || !host.contains(t)) return;
    e.stopPropagation();
    if (t.hasAttribute('data-sim-retry')) { failed = false; rows = null; paint(); void load(); return; }
    const key = t.closest('[data-sim-key]').dataset.simKey, list = shown(), at = list.findIndex(r => r.key === key), row = list[at];
    if (!row) return;
    if (t.hasAttribute('data-sim-go')) opts.open(row, t);
    else void (t.hasAttribute('data-sim-yes') ? accept(row, at) : refuse(row, at));
  };
  host.addEventListener('click', onClick);
  const onRelated = () => { if (rows && !failed) paint(); };
  window.addEventListener('kptu:note-related-drawn', onRelated);
  paint();
  if (!rows) void load();
  return {
    paint: () => { if (rows) paint(); },
    close() { alive = false; run++; kept.delete(id); this.detach(); host.hidden = true; host.replaceChildren(); },
    detach() { alive = false; host.removeEventListener('click', onClick); window.removeEventListener('kptu:note-related-drawn', onRelated); },
  };
}
