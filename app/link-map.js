// LINK-서로연결 3단계(요청 4325, 설계 5-3·17절, 고른 모양 docs/design/approved/highlight-note-link.md): 연결 지도 — 기록 창(record-sheet.js) 안의 한 칸, 이 모듈이 그 칸의 유일한 renderer.
//  - 서버 한 번(app_ties_map)으로 받은 뒤 한 번에 그린다. [둘레 | 전체]는 그 자리에서 다시 그릴 뿐 화면을 쌓지 않는다(뒤로 한 번 = 지도를 연 기록).
//  - 상자 누르기 = 그 기록(link-open.js, 뒤로 한 번 = 같은 보기의 지도). 잠긴 것은 잠금 물음. '+N'·[목록으로 보기] = 연결 모아 보기.
//  - 고른 보기는 이 화면 메모리에만(기기 저장 없음). 서버 화면 기억 칸은 다음 DB 건(설계 17절).
import {kindTagHtml, kindOf} from './link-kinds.mjs';
import {rowTitle} from './link-model.mjs';
import {mapLayout, mapNodes} from './link-map-model.mjs';
import {rowLocked, withMirrors, lockType, dressEvents, readEventLines} from './link-store.js';
import {lockedTitle} from './source-lock.js';
import {MIRROR_EVENT} from './mirror-lock.js';
import {waitHtml} from './wait-state.js';
import {notify} from './small-notice.js';
import {partStyles} from './part-styles.js';
await partStyles('link-map');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// 조직 기록·연결 기록의 제목은 '조직 · 글'이라 좁은 상자에는 글만(조직은 꼬리표와 선이 말한다). 전체 제목은 title.
const short = (r, title) => (r.type === 'org_record' || r.type === 'record_link') && title.includes(' · ') ? title.slice(title.indexOf(' · ') + 3) : title;
// 연결 지도(설계 17절): 그릴 것 한 번에(많아야 41개, 제목만). all = 전체, 아니면 이 기록 둘레.
const readMap = (me, all) => window.KPTURuntime.api('/rest/v1/rpc/app_ties_map', {method: 'POST', body: {p_type: me.type, p_ref: me.ref, p_all: !!all}, singleFlight: false});
const WORDS = {ring: '둘레', all: '전체'};
let mode = 'ring', now = null; // 떠 있는 지도(기록 창이 하나라 하나뿐)
window.addEventListener('kptu:ties-changed', () => now?.reload());
for (const type of ['kptu:feature-lock-changed', MIRROR_EVENT]) window.addEventListener(type, () => now?.paint());
window.addEventListener('kptu:session-changed', () => { detachMap(); mode = 'ring'; });
export function detachMap() { now?.stop(); now = null; }

/** opts: {me:{type,ref,title}, from:{kind,back}} */
export function mountMap(host, opts) {
  detachMap();
  const {me} = opts, got = new Map(); // 보기 → 받은 답(이 창에 있는 동안)
  let alive = true, run = 0, failed = false;
  const opening = new Set();
  host.classList.add('link-box', 'lm-box');
  const head = () => `<div class="lm-head"><span class="ds-seg ds-seg-sm" role="group" aria-label="지도 보기">${Object.entries(WORDS).map(([v, t]) => `<button type="button" class="ds-seg-btn" data-lm-mode="${v}" aria-pressed="${mode === v}">${t}</button>`).join('')}</span></div>`;
  const cellHtml = (spot, inner, cls = '') => `<div class="lm-cell${cls}" style="${spot}">${inner}</div>`; // 상자 모양·자리는 이 칸, 누르는 글자는 안의 ③ 글자 단추(상자 전체가 눌린다)
  // 상자 하나: 꼬리표 + 제목 한 줄(넘치면 줄임표, 전체 이름은 읽기 이름과 title).
  function nodeHtml(c, i, plan) {
    const r = c.node, locked = rowLocked(r), title = rowTitle(r, {locked}), name = `${kindOf(r.type, r.place)?.name || '기록'} ${title}`;
    const spot = `left:${(c.col + .5) / plan.cols * 100}%;top:${(c.row + .5) / plan.rows * 100}%`;
    return cellHtml(spot, `<button type="button" class="row-act lm-node" data-lm-node="${i}" data-lm-key="${esc(r.key)}" title="${esc(title)}" aria-label="${esc(name)}"${r.d === 0 ? ' aria-current="true"' : ''}>${kindTagHtml(r.type, r.place)}<span class="lm-title">${esc(short(r, title))}</span></button>`, r.d === 0 ? ' lm-me' : '');
  }
  let plan = null;
  function paint() {
    if (!alive || !host.isConnected) return;
    const answer = got.get(mode), focus = host.contains(document.activeElement) ? document.activeElement.dataset.lmMode || '' : '';
    if (!answer) {
      host.innerHTML = head() + (failed ? '<p class="link-fail lm-fail" role="status">연결을 못 읽었어요 <button type="button" class="row-act link-retry" data-lm-retry>다시</button></p>' : waitHtml({rows: 6}));
    } else {
      plan = mapLayout(answer, mode);
      const dressed = dressEvents(plan.cells.map(c => c.node)); plan.cells.forEach((c, i) => { c.node = dressed[i]; });
      const x = c => (c.col + .5) / plan.cols * 100, y = c => (c.row + .5) / plan.rows * 100;
      const line = l => { const a = plan.cells[l.a], b = plan.cells[l.b], mid = (x(a) + x(b)) / 2; return `<path class="${l.hot ? 'lm-hot' : ''}" d="M${x(a)} ${y(a)}${mode === 'all' ? `C${mid} ${y(a)},${mid} ${y(b)},${x(b)} ${y(b)}` : `L${x(b)} ${y(b)}`}"/>`; };
      host.innerHTML = head() + `<div class="lm-map" data-lm-map="${mode}" style="--lm-rows:${plan.rows}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${[...plan.lines].sort((a, b) => a.hot - b.hot).map(line).join('')}</svg>${plan.cells.map((c, i) => nodeHtml(c, i, plan)).join('')}${plan.more.map(m => cellHtml(`left:${x(m)}%;top:${y(m)}%`, `<button type="button" class="row-act lm-node lm-more" data-lm-list aria-label="더 있는 기록 ${m.n}개, 목록으로 보기">+${m.n}</button>`)).join('')}</div><button type="button" class="row-act link-add lm-list" data-lm-list>목록으로 보기</button>`;
    }
    if (focus) host.querySelector(`[data-lm-mode="${mode}"]`)?.focus({preventScroll: true});
  }
  async function load() {
    const mine = ++run, want = mode;
    try { const answer = await readMap(me, want === 'all'); await withMirrors(mapNodes(answer)); if (!alive || mine !== run) return; got.set(want, answer); failed = false; }
    catch { if (!alive || mine !== run) return; failed = true; }
    paint();
    const cells = plan?.cells;
    if (cells && got.has(want)) void readEventLines(cells.map(c => c.node)).then(asked => { if (asked && alive && mine === run) paint(); }); // 일정 제목만 그 자리에 찬다
  }
  const onClick = e => {
    const t = e.target.closest?.('[data-lm-mode],[data-lm-node],[data-lm-list],[data-lm-retry]');
    if (!t || !host.contains(t)) return;
    e.stopPropagation();
    if (t.dataset.lmMode) { if (t.dataset.lmMode === mode) return; mode = t.dataset.lmMode; failed = false; paint(); if (!got.has(mode)) void load(); return; }
    if (t.hasAttribute('data-lm-retry')) { failed = false; paint(); void load(); return; }
    const from = {...(opts.from || {}), trigger: t};
    const open = (key, target) => {
      if (opening.has(key)) return; // 빠르게 두 번 눌러도 한 번
      opening.add(key);
      void Promise.resolve().then(() => window.KPTULinkOpen(target, from)).catch(() => notify('기록을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false})).finally(() => opening.delete(key));
    };
    if (t.hasAttribute('data-lm-list')) { open('list', {type: 'ties', act: 'gather', me: {type: me.type, ref: me.ref}, title: me.title}); return; }
    const row = plan.cells[Number(t.dataset.lmNode)].node;
    if (row.d === 0) { history.back(); return; } // 가운데 = 지도를 연 기록
    if (rowLocked(row)) { window.KPTUFeatureLock?.askHere?.({title: lockedTitle(lockType(row)), from: t}); return; }
    open(row.key, row);
  };
  host.addEventListener('click', onClick);
  now = {paint, reload() { got.clear(); void load(); }, stop() { alive = false; host.removeEventListener('click', onClick); }};
  paint(); void load();
  return now;
}
