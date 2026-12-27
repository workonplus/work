// 약속 이력 한 장(요청 4696번, 2026-12-25 사용자 결정: 약속 줄을 누르면 열림 · 아래에서 올라오는 창, PC는 오른쪽 아래). 고른 안 docs/design/approved/promise-history.md.
// - 창은 공용 아래 판(bottom-sheet.js) 하나: 바깥·Esc·뒤로가기·아래로 밀기로 닫히고 누른 줄로 돌아온다. 하단바 위에서 끝난다.
// - 창 높이는 처음부터 정해 두고(promise-history.css) 다 받은 뒤 한 번에 그린다 — 늦게 온 줄이 창을 밀어 올리지 않는다.
// - 읽기는 서버 함수 하나(app_ledger_promise_history, 운영자 작업공간 주인만은 서버가 판정). 못 읽으면 '없음'이 아니라 다시 시도를 준다.
// - 같은 상대의 다른 약속 줄도 누르면 그 이력(뒤로가기·Esc = 앞 이력의 펼침·넘긴 자리 그대로, ✕·바깥·밀기 = 창 닫기), 꾹 누르기·우클릭·Shift+F10 = 같은 줄 메뉴. 기기 저장 없음.
import {openBottomSheet} from './bottom-sheet.js';
import {bindRowMenuInput, openRowMenu} from './row-menu.js';
import {waitHtml, failHtml} from './wait-state.js';
import {notify} from './small-notice.js';
import {esc} from './notice-box.mjs';
import {chevHtml} from './fold-chevron.mjs';
import {partStyles} from './part-styles.js';
import {historyView, HISTORY_RPC} from './promise-history-model.mjs';
import {seoulDay, PROMISE_MENU, closePromise, undoClosePromise, PROMISE_DONE_TEXT, PROMISE_FAIL_TEXT, PROMISES_CHANGED} from './forget-promise-model.mjs';
await partStyles('promise-history');
let edits = 0; // 이 창에서 약속을 고친 횟수: 앞 이력으로 돌아올 때 그사이 고쳤으면 다시 읽는다

const quote = q => `<span class="ph-q">${esc(q)}</span>`;
function lineHtml(l, i) {
  const inner = `<span class="ph-meta">${esc(l.meta)}${l.tag ? `<span class="ph-tag">${esc(l.tag)}</span>` : ''}</span>${l.quotes.map(quote).join('')}`;
  return `<li>${l.src || l.href ? `<button type="button" class="row-act ph-line" data-ph-open="${i}">${inner}</button>` : `<div class="ph-line">${inner}</div>`}</li>`;
}
function bodyHtml(v) {
  const nums = [v.times, v.moved, v.state].filter(Boolean).map((t, i, all) => `<span${t === v.state && v.late ? ' class="ph-late"' : ''}>${esc(t)}${i < all.length - 1 ? ' ·' : ''}</span>`).join(' ');
  const copy = v.copy.text ? `<button type="button" class="row-act ph-copy" data-ph-copy>글로 복사</button>` : '';
  const bar = nums || copy || v.copy.skipped ? `<div class="ph-bar"><span class="ph-nums" data-ph-nums>${nums}</span>${v.copy.skipped ? `<span class="ph-skip" data-ph-skip>${esc(v.copy.skipped)}</span>` : ''}${copy}</div>` : '';
  const others = v.others.rows.length ? `<details class="ph-others" data-ph-others><summary>이 상대의 다른 약속 <span class="ph-meta">${esc(v.others.text)}</span>${chevHtml()}</summary><ul class="ph-list">${v.others.rows.map(r =>
    `<li><button type="button" class="row-act ph-line ph-other" data-ph-other="${esc(r.id)}" data-ph-state="${r.state}"><span class="ph-t">${esc(r.title)}</span><span class="ph-meta">${esc([r.stateText, r.when].filter(Boolean).join(' · '))}</span></button></li>`).join('')}</ul></details>` : '';
  return `${bar}${v.lines.length ? `<ul class="ph-list" data-ph-lines>${v.lines.map(lineHtml).join('')}</ul>` : ''}${others}`;
}

// 원문 열기: 화면마다 있는 여는 길 하나씩(link-open·source-open·라우터). 지워진 원문은 '원래 기록이 없어요'.
async function openSource(line, rt, trigger) {
  if (line.href) { window.open(line.href, '_blank', 'noopener'); return; }
  const {kind, id} = line.src, ws = rt.context?.read?.()?.workspace?.id || '', enc = encodeURIComponent;
  const gone = () => { notify('원래 기록이 없어요', {record: false}); };
  if (kind === 'meeting') { await (await import('./report-open.js')).openReport(id); return; }
  if (kind === 'org_update') { await (await import('./link-open.js')).openOrgRecord(id, {trigger}); return; }
  if (kind === 'call') { if (await (await import('./source-open.js')).openCallSource(id) === false) gone(); return; }
  if (kind === 'project_update') {
    const [row] = await rt.api(`/rest/v1/app_project_progress_updates?id=eq.${enc(id)}&select=id,project_id&limit=1`, {singleFlight: false});
    if (!row?.project_id) return gone();
    await window.KPTURouter.openFrom('projects', (await import('./place-open.js')).projectOpener(row.project_id)); return;
  }
  const [row] = await rt.api(`/rest/v1/app_notes?id=eq.${enc(id)}&workspace_id=eq.${enc(ws)}&deleted_at=is.null&select=id,kind,journal_day&limit=1`, {singleFlight: false});
  if (!row) return gone();
  if (row.kind === 'diary') { await window.KPTURouter.openFrom('journal', () => { if (row.journal_day) window.KPTUJournal?.show?.(row.journal_day); }); return; }
  const [open, ask] = await Promise.all([import('./source-open.js'), import('./basket-note-tasks.js')]);
  if (row.kind === 'note') { await open.openNote(id, {gone, rt}); return; }
  ask.requestBasketNote(id, rt); await open.openOnScreen('basket');
}

// 약속 하나의 이력을 연다. parent(): 뒤로가기·Esc로 돌아갈 앞 이력, back: 그 앞 이력이 남긴 모습 {view, top, other, edits}. id: 약속 기록(이미 대체된 것이면 서버가 지금 것으로 잇는다), title: 누른 줄의 제목(받는 동안 머리), refocus(): 닫힌 뒤 그 줄(다시 그려졌을 수 있음).
export function openPromiseHistory({id, title = '', trigger = null, rt = window.KPTURuntime, refocus = null, parent = null, back = null} = {}) {
  if (!id || !rt?.api) return null;
  const who = () => { const c = rt.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; }, scope = who();
  let view = back?.view || null, run = 0, leaving = false, child = false, seen = back?.edits ?? edits; // seen: 보이는 이력을 읽은 때의 edits
  const sheet = openBottomSheet({id: 'promiseHistorySheet', className: 'promise-history', label: '약속 이력', trigger, host: document.querySelector('#appView') || document.body,
    html: `<div class="bottom-sheet-head ph-head"><div class="ph-title"><b data-ph-title>${esc(title)}</b><span class="ph-meta" data-ph-meta></span></div><button type="button" class="icon-btn" data-ph-close aria-label="닫기">✕</button></div><div class="ph-body" data-ph-body></div>`,
    onClick: click,
    onClose: ({by}) => {
      off(); window.removeEventListener(PROMISES_CHANGED, reload); run++;
      if (child || leaving) return;
      if (parent && by !== 'close') { parent(); return; } // 다른 약속에서 온 이력의 뒤로가기·Esc = 앞 이력으로 한 겹
      const at = document.activeElement;
      if (!at || at === document.body) refocus?.()?.focus?.({preventScroll: true});
    }});
  const panel = sheet.panel, q = s => panel.querySelector(s), body = q('[data-ph-body]');
  panel.setAttribute('role', 'dialog'); // 줄 메뉴(row-menu.js)가 이 창 안에 뜨게
  const off = bindRowMenuInput(panel, {item: '[data-ph-other]:not([data-ph-state="kept"])', open: (row, at) => menu(row, at)});
  const reload = () => { void load(); };
  window.addEventListener(PROMISES_CHANGED, reload);
  if (view) { // 다른 약속에서 돌아옴: 받아 둔 이력을 펼침·넘긴 자리 그대로 한 번에
    draw(true);
    [...panel.querySelectorAll('[data-ph-other]')].find(b => b.dataset.phOther === back.other)?.focus({preventScroll: true});
    panel.scrollTop = back.top;
    if (seen !== edits) void load();
  } else { q('[data-ph-close]').focus({preventScroll: true}); void load(); }
  return sheet;

  function draw(unfold) {
    q('[data-ph-title]').textContent = view.title; q('[data-ph-meta]').textContent = view.meta;
    body.innerHTML = bodyHtml(view);
    if (unfold && q('[data-ph-others]')) q('[data-ph-others]').open = true;
  }

  async function load() {
    const turn = ++run, at = edits, unfold = !!q('[data-ph-others]')?.open;
    if (!view) body.innerHTML = waitHtml({rows: 5});
    let got = null, gone = false;
    try { got = historyView(await rt.api(HISTORY_RPC, {method: 'POST', singleFlight: false, body: {p_record_id: id}}), seoulDay()); } catch (e) { gone = /LEDGER_HISTORY_NOT_FOUND/.test(e?.message || ''); }
    if (turn !== run || !panel.isConnected) return;
    if (scope !== who()) { void sheet.close(); return; }
    if (gone) { void sheet.close({by: 'back'}); notify('원래 기록이 없어요', {record: false}); return; } // 그사이 폐기된 약속: 다시 시도해도 없다
    if (!got) { view = null; body.innerHTML = failHtml({retry: 'data-ph-retry'}); return; }
    view = got; seen = at; draw(unfold);
  }
  function openOther(b) {
    const left = {view, top: panel.scrollTop, other: b.dataset.phOther, edits: seen};
    child = true;
    openPromiseHistory({id: left.other, title: b.querySelector('.ph-t')?.textContent || '', trigger, rt, refocus, parent: () => openPromiseHistory({id, title, trigger, rt, refocus, parent, back: left})});
  }
  function menu(row, at) {
    openRowMenu(row, {at, label: row.querySelector('.ph-t')?.textContent || '', items: PROMISE_MENU.map(it => ({...it})), run: act => { if (act === 'open') openOther(row); else void later(row); }});
  }
  async function later(row) {
    let newId = '';
    row.disabled = true;
    try { newId = await closePromise({rt, id: row.dataset.phOther, to: 'later'}); } catch { row.disabled = false; notify(PROMISE_FAIL_TEXT, {error: true, record: false}); return; }
    const changed = () => { edits++; window.dispatchEvent(new CustomEvent(PROMISES_CHANGED)); };
    notify(PROMISE_DONE_TEXT.later, {undo: async () => {
      try { await undoClosePromise({rt, newId}); } catch { return {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'}; }
      changed(); return {status: 'done', message: '되돌렸어요.'};
    }});
    changed();
  }
  async function click(b) {
    if (b.matches('[data-ph-close]')) { void sheet.close(); return; }
    if (b.matches('[data-ph-retry]')) { void load(); return; }
    if (b.matches('[data-ph-other]')) { openOther(b); return; }
    if (b.matches('[data-ph-copy]')) {
      const {copyText} = await import('./copy-text.js'), ok = await copyText(view.copy.text);
      notify(ok ? ['복사했어요', view.copy.skipped].filter(Boolean).join(' · ') : '복사하지 못했어요. 다시 눌러 주세요.', {error: !ok, record: false}); return;
    }
    const line = b.dataset.phOpen === undefined ? null : view?.lines[Number(b.dataset.phOpen)];
    if (!line) return;
    if (line.href) { void openSource(line, rt); return; }
    // 창을 먼저 닫고(그 기록 칸을 지운 뒤) 연다: 원문에서 뒤로 한 번 = 이 창을 열던 화면 그 자리.
    leaving = true; await sheet.close();
    try { await openSource(line, rt, trigger?.isConnected ? trigger : refocus?.() || null); } catch { notify('원문을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); }
  }
}
