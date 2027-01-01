// LINK-서로연결 2단계(요청 4325, 설계 5-1·15절): 연결 모아 보기 — 한 기록에 이어진 것을 종류별로 묶어 보이고, 맨 아래 접힌 '한 다리 건너 N'.
// 기록 창(record-sheet.js) 안의 한 칸이고 이 모듈이 그 칸의 유일한 renderer다. 새 저장·새 서버 함수 없음: 연결 줄과 같은 읽기(link-store.js)만 쓴다.
//  - 바로 이어진 줄을 읽은 뒤 한 번에 그린다. 한 다리 건너는 그 뒤 한 번 더 읽어 맨 아래 접힌 줄의 개수만 채운다(위 묶음의 줄 수·자리는 그대로).
//  - 줄 누르기 = 그 기록(link-open.js, 뒤로 한 번 = 이 창). 잠긴 줄은 잠금 물음, 원문이 지워진 줄은 회색(누르기 없음).
import {LINK_KINDS, kindOf, kindTagHtml} from './link-kinds.mjs';
import {rowTitle, gatherGroups} from './link-model.mjs';
import {readConnections, merged, readSecond, rowLocked, lockType, dressEvents, readEventLines} from './link-store.js';
import {lockedTitle} from './source-lock.js';
import {MIRROR_EVENT} from './mirror-lock.js';
import {chevHtml} from './fold-chevron.mjs';
import {waitHtml, emptyHtml} from './wait-state.js';
import {notify} from './small-notice.js';
import {partStyles} from './part-styles.js';
await partStyles('link-gather');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
let now = null; // 떠 있는 모아 보기(기록 창이 하나라 하나뿐)
// 듣는 귀는 이 모듈에 하나씩만.
window.addEventListener('kptu:ties-changed', () => now?.reload());
for (const type of ['kptu:feature-lock-changed', MIRROR_EVENT]) window.addEventListener(type, () => now?.paint());
window.addEventListener('kptu:session-changed', () => detachGather());

export function detachGather() { now?.stop(); now = null; }

// 밑줄·메모 줄의 작은 글자 = 그 글이 달린 기록 제목(글과 다를 때만). 나머지는 종류의 작은 글자(기록·보고).
function subOf(row, locked) {
  if (locked) return '';
  if ((row.type === 'highlight' || row.type === 'memo') && row.quote && row.title && row.title !== row.quote) return String(row.title).replace(/\s+/g, ' ').trim().slice(0, 40);
  return kindOf(row.type, row.place)?.sub || '';
}
function rowHtml(row) {
  const locked = rowLocked(row), gone = row.state === 'gone' || row.state === 'closed', sub = subOf(row, locked);
  const inner = `${kindTagHtml(row.type, row.place)}<span class="link-title">${esc(rowTitle(row, {locked}))}</span>${sub ? `<small class="link-sub">${esc(sub)}</small>` : ''}`;
  return `<li class="link-row" data-lg-key="${esc(row.key)}" data-link-state="${esc(row.state)}">${gone ? `<span class="link-open link-gone">${inner}</span>` : `<button type="button" class="row-act link-open" data-lg-go>${inner}</button>`}</li>`;
}
const groupsHtml = rows => gatherGroups(rows).map(g => `<section class="lg-group" data-lg-group="${esc(g.type)}"><h3 class="lg-head">${esc(g.type === 'project_record' ? kindOf('record_link', 'project').name : LINK_KINDS[g.type]?.name || '기록')}<span class="link-count">${g.rows.length}</span></h3><ul class="link-list">${g.rows.map(rowHtml).join('')}</ul></section>`).join('');

/** opts: {me:{type,ref}, from:{kind,back}} */
export function mountGather(host, opts) {
  detachGather();
  const me = opts.me;
  let alive = true, run = 0, first = null, second = null, failed = false, open = false;
  const opening = new Set();
  host.classList.add('link-box', 'lg-box');
  host.innerHTML = waitHtml({rows: 3});
  const all = () => [...(first || []), ...(second || [])];
  function paint() {
    if (!alive || !host.isConnected) return;
    if (failed) { host.innerHTML = '<p class="link-fail lg-fail" role="status">연결을 못 읽었어요 <button type="button" class="row-act link-retry" data-lg-retry>다시</button></p>'; return; }
    if (!first) return;
    const near = dressEvents(first), far = dressEvents(second || []);
    const more = second === null ? '' : far.length
      ? `<section class="lg-more"><button type="button" class="row-act link-toggle" data-lg-more aria-expanded="${open}"><span>한 다리 건너</span><span class="link-count">${far.length}</span>${chevHtml(false)}</button><div data-lg-far${open ? '' : ' hidden'}>${groupsHtml(far)}</div></section>` : '';
    host.innerHTML = (near.length ? groupsHtml(near) : emptyHtml('연결이 없어요')) + more;
  }
  async function load() {
    const mine = ++run;
    try {
      const rows = merged(me, await readConnections(me));
      if (!alive || mine !== run) return;
      first = rows; failed = false; second = null; paint();
      void readEventLines(rows).then(asked => { if (asked && alive && mine === run) paint(); });
      // 한 다리 건너는 못 읽어도 위 묶음은 그대로 둔다(그 줄만 없다).
      const far = await readSecond(me, rows).catch(() => []);
      if (!alive || mine !== run) return;
      second = far; paint();
      void readEventLines(far).then(asked => { if (asked && alive && mine === run) paint(); });
    } catch {
      if (!alive || mine !== run) return;
      failed = true; paint();
    }
  }
  const onClick = e => {
    const t = e.target.closest?.('[data-lg-go],[data-lg-more],[data-lg-retry]');
    if (!t || !host.contains(t)) return;
    e.stopPropagation();
    if (t.hasAttribute('data-lg-retry')) { failed = false; host.innerHTML = waitHtml({rows: 3}); void load(); return; }
    if (t.hasAttribute('data-lg-more')) { open = !open; t.setAttribute('aria-expanded', String(open)); host.querySelector('[data-lg-far]').hidden = !open; return; }
    const key = t.closest('[data-lg-key]')?.dataset.lgKey, row = dressEvents(all()).find(r => r.key === key);
    if (!row) return;
    if (rowLocked(row)) { window.KPTUFeatureLock?.askHere?.({title: lockedTitle(lockType(row)), from: t}); return; }
    if (opening.has(key)) return; // 빠르게 두 번 눌러도 한 번
    opening.add(key);
    void Promise.resolve().then(() => window.KPTULinkOpen(row, {...(opts.from || {}), trigger: t})).catch(() => notify('기록을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false})).finally(() => opening.delete(key));
  };
  host.addEventListener('click', onClick);
  now = {paint, reload: () => void load(), stop() { alive = false; host.removeEventListener('click', onClick); }};
  void load();
  return now;
}
