// BARGAIN ②(요청 4399번): 조직 상세 '교섭' 칸(기록 바로 아래)과 교섭 건 한 건 창. 설계 docs/design/bargaining-cases.md 4절.
// 계산은 bargaining-model.mjs 한 곳. 표는 app_bargaining_* (20261214100000) — 주인 + 서버 허용 표 기능 'bargaining'만 읽고 쓴다(서버가 막음).
// 화면은 기능이 켜진 작업공간에만 칸을 그린다(app_my_features). 조직 상세를 열 때 다른 자료와 함께 읽어 첫 그리기에 한 번에 그린다(늦게 끼워 넣지 않음).
// 저장은 칸마다 바로: 화면에 먼저 반영하고 서버가 실패하면 되돌린다. 기기 저장 없음. 파일 칸(③)은 bargaining-files.js.
import {myFeaturesOrNull} from './my-features.js';
import {createAnchoredMenu} from './anchored-menu.js';
import {askConfirm, notify} from './small-notice.js';
import {saveColumns, createRowQueue, paintConflict, lostText} from './save-guard.mjs'; // 앱 점검 03: 칸마다 그 칸이 그사이 바뀌었으면 고르게
import {seoulParts, seoulDateKey} from './meeting-time.js';
import {word} from './brand/brand.mjs';
import {emptyHtml} from './wait-state.js';
import {chevHtml, moreLabel} from './fold-chevron.mjs';
import {KINDS, STATUSES, METHODS, RESULTS, MANDATE_KINDS, needsMandate, visibleFiles, SCOPES, DATE_FIELDS, SUMMARY_FIELDS, TITLE_LIMIT, COUNTERPART_LIMIT, SUMMARY_LIMIT, SERIAL_LIMIT, RECIPIENT_LIMIT, SCOPE_NOTE_LIMIT,
  statusName, defaultTitle, sortCases, sortRounds, sortMandates, nextRoundNo, approvalRate, turnout, warnings, misorderedDates,
  basicGist, datesGist, roundsGist, mandatesGist, validGist, filesGist, expiryOf, expiriesByOrg, fieldProblem, periodProblem, countsProblem, ROUND_LIMIT} from './bargaining-model.mjs';
import {FILE_SELECT, shapeFiles, filesInnerHtml, bindFileDrops, uploadFiles, pickFromLibrary, unlinkFile} from './bargaining-files.js';
import {readRows} from './page-reads.mjs';

export const BARGAIN_FEATURE = 'bargaining';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const enc = encodeURIComponent;
const errText = e => (e && e.message) || String(e || '');
const nowIso = () => new Date().toISOString();
const CASE_SELECT = 'select=*,app_bargaining_mandates(*),app_bargaining_ratifications(*),' + FILE_SELECT;
const shape = row => ({...row, mandates: sortMandates(row.app_bargaining_mandates || row.mandates || []), rounds: sortRounds(row.app_bargaining_ratifications || row.rounds || []),
  files: row.app_bargaining_case_files ? shapeFiles(row.app_bargaining_case_files) : (row.files || []),
  app_bargaining_mandates: undefined, app_bargaining_ratifications: undefined, app_bargaining_case_files: undefined});

// ───────────── 읽기 ─────────────
// 기능이 꺼졌으면 {enabled:false}(칸 없음). 켰으면 그 조직의 교섭 건(휴지통 제외)과 위임장·인준투표 차수를 함께.
// 기능 목록을 못 읽으면(null) 칸을 그리지 않는다 — 노조 색 낱말이 기본 화면에 잠깐이라도 보이지 않게.
export async function readBargainCases({rt, workspaceId, orgId}) {
  const features = await myFeaturesOrNull(rt);
  if (!Array.isArray(features) || !features.includes(BARGAIN_FEATURE)) return {enabled: false, cases: []};
  try {
    const rows = await rt.api(`/rest/v1/app_bargaining_cases?organization_id=eq.${enc(orgId)}&workspace_id=eq.${enc(workspaceId)}&deleted_at=is.null&${CASE_SELECT}&order=year.desc,created_at.desc`);
    return {enabled: true, cases: sortCases((Array.isArray(rows) ? rows : []).map(shape)), error: false};
  } catch (e) {
    console.warn('bargaining cases read failed', e);
    return {enabled: true, cases: [], error: true};
  }
}

// ───────────── 단협 만료 표시(④) ─────────────
// 조직 관리 화면용: {on, map}. 기능이 꺼졌거나 기능 목록을 못 읽으면 {on:false, map:null}(메뉴 줄·꼬리표 없음, 표도 읽지 않음).
// 켰으면 map = Map(조직 id → {kind, day}) — 읽는 칸은 계산에 쓰는 다섯 칸뿐(체결된 단협·만료일 있는 줄만). 읽기 실패면 map:null(표시 없이 그림).
export async function readExpiries({rt, workspaceId}) {
  const features = await myFeaturesOrNull(rt).catch(() => null);
  if (!Array.isArray(features) || !features.includes(BARGAIN_FEATURE) || !workspaceId) return {on: false, map: null};
  try {
    const rows = await readRows(rt, `/rest/v1/app_bargaining_cases?workspace_id=eq.${enc(workspaceId)}&deleted_at=is.null&kind=eq.collective&status=eq.concluded&valid_to=not.is.null&select=organization_id,kind,status,valid_to,deleted_at&order=id.asc`, {soft: true});
    return {on: true, map: expiriesByOrg(rows, seoulDateKey())};
  } catch (e) { console.warn('bargaining expiry read failed', e); return {on: true, map: null}; }
}
const shortMd = d => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
// 화면 글자(목록 꼬리표·상세 머리 공통): 6개월 안 = '단협 만료 5.31', 지남 = '단협 만료됨'.
export const expiryText = e => (!e ? '' : e.kind === 'soon' ? word`단협 만료 ${shortMd(e.day)}` : word('단협 만료됨'));

// ───────────── ① 조직 상세 '교섭' 칸 ─────────────
let sec = null; // {host, orgId, orgName, workspaceId, canEdit, rt, state, retry}
export function paintBargainSection({host, orgId, orgName, workspaceId, canEdit, rt, state, retry}) {
  if (!host) return;
  sec = {host, orgId, orgName: orgName || '', workspaceId, canEdit, rt, state: state || {enabled: false, cases: []}, retry};
  bindSection(host);
  paintSection();
}
function paintSection() {
  if (!sec) return;
  const {host, state, canEdit} = sec;
  if (!state.enabled) { host.hidden = true; host.replaceChildren(); return; }
  host.hidden = false;
  const list = state.cases;
  const rows = state.error
    ? '<div class="status error" role="status">교섭 건을 불러오지 못했어요. <button type="button" class="row-act" data-bg-retry>다시</button></div>'
    : list.length ? list.map(c => caseRowHtml(c, canEdit)).join('') : emptyHtml('교섭 건 없음');
  const exp = state.error ? null : expiryOf(list, seoulDateKey());
  host.innerHTML = `<div class="wd-head"><div><h3>교섭 <span class="wd-count"${list.length ? '' : ' hidden'}>${list.length}</span></h3>`
    + (exp ? `<span class="bg-expiry${exp.kind === 'expired' ? ' is-expired' : ''}" data-bg-expiry="${exp.kind}">${esc(expiryText(exp))}</span>` : '') + '</div>'
    + `<div class="wd-task-actions">${canEdit ? '<button type="button" class="icon-btn wd-add-plus" data-bg-add aria-label="교섭 건 추가">+</button>' : ''}</div></div>`
    + `<div class="bg-list" data-bg-list>${rows}</div>`;
}
function caseRowHtml(c, canEdit) {
  const warn = warnings(c, mandatesOf(c)).length;
  return `<div class="bg-row" data-bg-case="${esc(c.id)}" role="button" tabindex="0" aria-label="${esc(c.title)} 열기">`
    + `<span class="bg-row-t">${esc(c.title)}</span><span class="bg-row-m">${esc(c.counterpart || '')}</span><span class="bg-row-s">${esc(statusName(c.status))}</span>`
    + (warn ? '<span class="bg-row-warn" title="확인할 것이 있어요" aria-label="경고">!</span>' : '')
    + (canEdit ? `<button type="button" class="icon-btn wd-up-more bg-row-more" data-bg-menu="${esc(c.id)}" aria-label="교섭 건 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button>` : '')
    + '</div>';
}
function bindSection(host) {
  if (host.dataset.bgBound) return;
  host.dataset.bgBound = '1';
  host.addEventListener('click', e => {
    if (e.target.closest('[data-bg-retry]')) { sec?.retry?.(); return; }
    if (e.target.closest('[data-bg-add]')) { void addCase(e.target.closest('[data-bg-add]')); return; }
    const more = e.target.closest('[data-bg-menu]');
    if (more) { e.preventDefault(); e.stopPropagation(); rowMenu().open(more); return; }
    const row = e.target.closest('[data-bg-case]');
    if (row) openCase(row.dataset.bgCase);
  });
  host.addEventListener('keydown', e => {
    const row = e.target.closest?.('[data-bg-case]');
    if (row && e.target === row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openCase(row.dataset.bgCase); }
  });
  // 우클릭은 공용 context-menu.js가 그 줄의 ⋯를 눌러 같은 메뉴를 연다(RC1-01).
}
let menu = null;
function rowMenu() {
  if (menu) return menu;
  menu = createAnchoredMenu({id: 'bgRowMenu', className: 'basket-link-menu bg-row-menu', label: '교섭 건 관리', historyKey: 'kptuBgRowMenu',
    parent: t => t?.closest?.('#bgModal') || document.querySelector('#wdModal') || document.body,
    key: t => t.dataset.bgMenu || t.dataset.bgWinMenu,
    canOpen: () => !!sec?.canEdit,
    render: () => '<button type="button" class="row-act" data-bg-act="open">열기</button><button type="button" class="row-act basket-link-danger" data-bg-act="trash">삭제</button>',
    onAction: (button, active) => {
      const id = active.id || active.trigger?.dataset.bgMenu || active.trigger?.dataset.bgWinMenu;
      if (button.dataset.bgAct === 'open') openCase(id);
      else if (button.dataset.bgAct === 'trash') void trashCase(id, active.trigger);
    }});
  return menu;
}
// 노조 본조는 위임장이 해당 없음 — 화면·경고 계산에서 빼고(저장된 자료는 그대로), 지부·종류 모름은 그대로 쓴다.
const mandateOn = () => needsMandate(sec?.orgName);
const mandatesOf = c => mandateOn() ? c.mandates : [];
const findCase = id => sec?.state.cases.find(c => c.id === id) || null;
// structural: 줄이 늘거나 줄거나 고르기 단추가 바뀌면 창을 다시 그린다. 칸 글자만 바뀌면 칸은 그대로 두고 딸린 표시(요지·경고·찬성률·목록 줄)만 고친다 —
// 다음 칸을 누르는 중에 창을 다시 그려 누른 칸이 사라지지 않게.
const changed = (structural = true) => { paintSection(); if (structural) paintWindow(); else refreshWindow(); };

async function addCase(btn) {
  if (!sec?.canEdit || btn?.disabled) return;
  const year = seoulParts().year, kind = 'wage';
  const body = {workspace_id: sec.workspaceId, organization_id: sec.orgId, year, kind, title: defaultTitle(year, kind), status: 'preparing'};
  if (btn) btn.disabled = true;
  try {
    const rows = await sec.rt.api('/rest/v1/app_bargaining_cases?' + CASE_SELECT, {method: 'POST', prefer: 'return=representation', body});
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row?.id) throw new Error('저장 결과를 받지 못했어요.');
    sec.state.cases = sortCases([shape(row), ...sec.state.cases]);
    paintSection();
    openCase(row.id, {fresh: true});
  } catch (e) {
    notify('교섭 건을 만들지 못했어요. ' + errText(e), {error: true});
  } finally { if (btn) btn.disabled = false; }
}
async function trashCase(id, anchor) {
  const c = findCase(id);
  if (!c || !sec?.canEdit) return;
  if (!(await askConfirm(anchor, {text: `'${c.title}'을 삭제할까요? 휴지통으로 옮겨요.`, ok: '삭제', danger: true}))) return;
  const s = sec, keep = s.state.cases;
  s.state.cases = keep.filter(x => x.id !== id);
  if (win?.id === id) closeCase();
  paintSection();
  try {
    await s.rt.api(`/rest/v1/app_bargaining_cases?id=eq.${enc(id)}`, {method: 'PATCH', body: {deleted_at: nowIso(), updated_at: nowIso()}});
    notify('휴지통으로 옮겼어요.', {deleted: true, undo: async () => {
      await s.rt.api(`/rest/v1/app_bargaining_cases?id=eq.${enc(id)}`, {method: 'PATCH', body: {deleted_at: null, updated_at: nowIso()}});
      if (sec === s && !s.state.cases.some(x => x.id === id)) { s.state.cases = sortCases([...s.state.cases, c]); paintSection(); }
    }, label: '교섭 건 삭제'});
  } catch (e) {
    if (sec === s) { s.state.cases = keep; paintSection(); }
    notify('삭제하지 못했어요. ' + errText(e), {error: true});
  }
}

// ───────────── ② 한 건 창 ─────────────
// 폰은 덮는 한 겹(.modal — 뒤로가기 = 닫기, mobile-modal-history.js), PC는 큰 창. 칸마다 바로 저장.
let win = null; // {id, open:Set(묶음), more:Set(펼친 요약), msg:{text,error}}
function installWindow() {
  if (document.querySelector('#bgModal')) return;
  document.body.insertAdjacentHTML('beforeend', '<div id="bgModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-label="교섭 건">'
    + '<div class="modal-card medium-card bg-card"><div class="modal-head bg-head"><input id="bgTitle" class="bg-title" data-bg-f="title" maxlength="' + TITLE_LIMIT + '" aria-label="제목" autocomplete="off">'
    + '<button type="button" class="icon-btn" data-bg-win-menu="" aria-label="교섭 건 메뉴" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button>'
    + '<button type="button" class="icon-btn" data-bg-close aria-label="닫기">×</button></div><div class="bg-body" id="bgBody"></div></div></div>');
  const modal = document.querySelector('#bgModal');
  modal.kptuBack = () => { if (!held.length) { closeCase(); return true; } void requestClose(); return false; }; // 뒤로가기(mobile-modal-history.js)
  modal.kptuDrop = closeCase; // 떠나기 물음에 [나가기]로 답한 뒤
  modal.addEventListener('click', onWindowClick);
  modal.addEventListener('change', onWindowChange);
  modal.addEventListener('input', onWindowInput);
  modal.addEventListener('focusin', e => { const ta = e.target.closest?.('[data-bg-sum]'); if (ta) { win?.more.add(ta.dataset.bgF); fitSummary(ta); } });
  modal.addEventListener('focusout', e => { const ta = e.target.closest?.('[data-bg-sum]'); if (ta) { win?.more.delete(ta.dataset.bgF); fitSummary(ta); } });
  modal.addEventListener('toggle', e => { const d = e.target.closest?.('[data-bg-group]'); if (d && win) { if (d.open) win.open.add(d.dataset.bgGroup); else win.open.delete(d.dataset.bgGroup); } }, true);
  modal.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('input:not([type=date])')) { e.preventDefault(); e.target.blur(); } });
  window.addEventListener('resize', () => fitAllSummaries());
}
function setVisible(on) {
  const el = document.querySelector('#bgModal');
  if (!el) return;
  el.classList.toggle('hidden', !on);
  el.setAttribute('aria-hidden', on ? 'false' : 'true');
  const a = window.KPTUA11y?.dialog;
  if (!a) return;
  if (on) a.activate(el, {trigger: document.activeElement, initialFocus: el.querySelector('[data-bg-close]'), onRequestClose: () => void requestClose()});
  else a.deactivate(el, {restoreFocus: true});
}
export function openCase(id, {fresh = false} = {}) {
  if (!findCase(id)) return;
  installWindow();
  const same = win?.id === id;
  win = {id, open: same ? win.open : new Set(fresh ? ['basic'] : []), more: same ? win.more : new Set(), msg: {text: '', error: false}, busy: same ? win.busy : ''};
  paintWindow();
  setVisible(true);
  fitAllSummaries(); // 창이 보인 뒤에야 글 높이를 잴 수 있다
  if (fresh) { const t = document.querySelector('#bgTitle'); t?.focus(); t?.select(); }
}
// 쓰던 칸에 초점을 둔 채 닫히면(Esc·PC 뒤로가기·다른 화면으로 감) 그 칸은 아직 보내지 않았다 — 닫기 전에 보낸다(칸을 나갈 때와 같은 저장).
function sendTyping() {
  const el = document.activeElement;
  if (el?.matches?.('#bgModal [data-bg-f], #bgModal [data-bg-r], #bgModal [data-bg-m]')) el.dispatchEvent(new Event('change', {bubbles: true}));
}
export function closeCase() { if (!win) return; sendTyping(); const left = held.length; dropHeld(); win = null; setVisible(false); if (left && sec) paintSection(); }
// 사람이 닫을 때(✕·Esc·뒤로가기): 저장되지 않은 칸(고르기를 기다리거나 저장에 실패한 글)이 있으면 묻는다. 아니오면 창과 쓴 글이 그대로다.
let closeAsking = false;
async function requestClose() {
  if (!win || closeAsking) return;
  if (held.length) {
    const id = win.id; let yes = false; closeAsking = true;
    try { yes = await askConfirm(document.querySelector('#bgModal [data-bg-close]'), {text: '쓰던 내용을 저장하지 않고 닫을까요?', ok: '닫기', cancel: '계속 쓰기', danger: true}); } finally { closeAsking = false; }
    if (!yes || win?.id !== id) return;
  }
  closeCase();
}

const seg = (field, list, cur, {cls = '', can = true, attr = 'data-bg-seg'} = {}) => `<span class="ds-seg ds-seg-sm bg-seg ${cls}" role="group">${list.map(([k, n]) =>
  `<button type="button" class="ds-seg-btn" ${attr}="${esc(field)}" data-v="${esc(k)}" aria-pressed="${cur === k}"${can ? '' : ' disabled'}>${esc(n)}</button>`).join('')}</span>`;
const lab = (name, sub = '', forId = '') => `<label class="bg-lab"${forId ? ` for="${esc(forId)}"` : ''}><span>${esc(name)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</label>`;
const val = v => esc(v ?? '');
const group = (key, name, gist, inner) => `<details class="bg-grp" data-bg-group="${key}"${win.open.has(key) ? ' open' : ''}><summary><b>${esc(name)}</b><span class="bg-gist">${esc(gist)}</span>${chevHtml(false, 'bg-chev')}</summary>${inner}</details>`;

function paintWindow() {
  if (!win) return;
  const c = findCase(win.id), body = document.querySelector('#bgBody');
  if (!c || !body) { closeCase(); return; }
  const can = !!sec?.canEdit, dis = can ? '' : ' disabled';
  // 다시 그려도 보던 자리·고치던 칸은 그대로(칸 id는 늘 같다).
  const active = document.activeElement, focusId = body.contains(active) ? active.id : '', scroll = body.scrollTop;
  const title = document.querySelector('#bgTitle');
  if (title && document.activeElement !== title) title.value = c.title;
  if (title) title.readOnly = !can;
  const warns = warnings(c, mandatesOf(c)), bad = misorderedDates(c);
  const sums = SUMMARY_FIELDS.map(([k, n]) => `${lab(n, '', 'bg_' + k)}<div class="bg-sumc"><textarea id="bg_${k}" rows="1" data-bg-f="${k}" data-bg-sum maxlength="${SUMMARY_LIMIT}" placeholder="한 줄 요약"${dis}>${val(c[k])}</textarea>`
    + `<button type="button" class="row-act bg-more" data-bg-sum-more hidden>${moreLabel()}</button></div>`).join('');
  const dates = DATE_FIELDS.map(([k, n, sub]) => `${lab(n, sub, 'bg_' + k)}<input id="bg_${k}" type="date" data-bg-f="${k}" value="${val(c[k])}"${bad.has(k) ? ' class="bg-bad" aria-invalid="true"' : ''}${dis}>`).join('');
  const rounds = c.rounds.map(r => roundHtml(r, can)).join('');
  const mands = MANDATE_KINDS.map(([k, n]) => {
    const list = c.mandates.filter(m => m.kind === k);
    return `<div class="bg-mand-kind" data-bg-mand-kind="${k}"><div class="bg-mand-h">${esc(n)}</div>${list.length ? list.map((m, i) => mandateHtml(m, i, can)).join('') : emptyHtml()}`
      + (can ? `<button type="button" class="row-act bg-link-btn" data-bg-mand-add="${k}">+ 위임장 더하기</button>` : '') + '</div>';
  }).join('');
  body.innerHTML = seg('status', STATUSES, c.status, {cls: 'bg-seg-full', can})
    + `<div class="bg-msg${win.msg.error ? ' error' : ''}" role="${win.msg.error ? 'alert' : 'status'}" data-bg-msg>${esc(win.msg.text)}</div>`
    + (warns.length ? `<div class="bg-warn" role="status" data-bg-warn>${warns.map(w => `<div>! ${esc(w.text)}</div>`).join('')}</div>` : '')
    + `<div class="bg-sum">${sums}</div>`
    + group('basic', '기본', basicGist(c), `<div class="bg-fields">${lab('연도', '', 'bg_year')}<input id="bg_year" type="number" inputmode="numeric" min="2000" max="2100" data-bg-f="year" value="${val(c.year)}"${dis}>`
      + `${lab('교섭 구분')}<span>${seg('kind', KINDS, c.kind, {can})}</span>`
      + `${lab('교섭 상대', '', 'bg_counterpart')}<input id="bg_counterpart" data-bg-f="counterpart" maxlength="${COUNTERPART_LIMIT}" value="${val(c.counterpart)}" placeholder="예) 가상공사"${dis}></div>`)
    + group('dates', '날짜', datesGist(c), `<div class="bg-fields">${dates}</div>`)
    + group('rounds', '인준투표', roundsGist(c.rounds), `<div class="bg-rounds">${rounds || emptyHtml()}${can && c.rounds.length < ROUND_LIMIT ? `<button type="button" class="row-act bg-link-btn" data-bg-round-add>+ ${nextRoundNo(c.rounds)}차 더하기</button>` : ''}</div>`)
    + (mandateOn() ? group('mandates', '위임장', mandatesGist(c.mandates), `<div class="bg-mands">${mands}</div>`) : '')
    + group('valid', '유효기간', validGist(c), `<div class="bg-fields">${lab('시작일', '', 'bg_valid_from')}<input id="bg_valid_from" type="date" data-bg-f="valid_from" value="${val(c.valid_from)}"${dis}>`
      + `${lab('만료일', '', 'bg_valid_to')}<input id="bg_valid_to" type="date" data-bg-f="valid_to" value="${val(c.valid_to)}"${dis}></div>`)
    + group('files', '파일', filesGist(visibleFiles(c.files, sec?.orgName)), filesInnerHtml(c, can, win.busy, sec?.orgName));
  bindFileDrops(body, {canDrop: () => !!sec?.canEdit && !!win, onFiles: (kind, files) => { const x = win && findCase(win.id); if (x) void uploadFiles(fileCtx(x), x, kind, files); }});
  if (focusId) document.getElementById(focusId)?.focus({preventScroll: true});
  body.scrollTop = scroll;
  if (!win.msg.text) paintHeld();
  fitAllSummaries();
}
function refreshWindow() {
  if (!win) return;
  const c = findCase(win.id), body = document.querySelector('#bgBody');
  if (!c || !body) return;
  const gist = {basic: basicGist(c), dates: datesGist(c), rounds: roundsGist(c.rounds), mandates: mandatesGist(c.mandates), valid: validGist(c), files: filesGist(visibleFiles(c.files, sec?.orgName))};
  body.querySelectorAll('[data-bg-group]').forEach(d => { const g = d.querySelector('.bg-gist'); if (g) g.textContent = gist[d.dataset.bgGroup] ?? ''; });
  const warns = warnings(c, mandatesOf(c)), box = body.querySelector('[data-bg-warn]');
  if (warns.length) {
    const html = warns.map(w => `<div>! ${esc(w.text)}</div>`).join('');
    if (box) box.innerHTML = html; else body.querySelector('[data-bg-msg]')?.insertAdjacentHTML('afterend', `<div class="bg-warn" role="status" data-bg-warn>${html}</div>`);
  } else box?.remove();
  const bad = misorderedDates(c);
  for (const [k] of DATE_FIELDS) { const el = body.querySelector(`[data-bg-f="${k}"]`); if (el) { el.classList.toggle('bg-bad', bad.has(k)); if (bad.has(k)) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); } }
  for (const r of c.rounds) {
    const el = body.querySelector(`[data-bg-round="${CSS.escape(r.id)}"] [data-bg-calc]`), rate = approvalRate(r), turn = turnout(r);
    if (el) el.innerHTML = `${rate !== null ? `<b>${rate}%</b>` : '-'}${turn !== null ? ` · 투표율 ${turn}%` : ''}`;
  }
  const title = document.querySelector('#bgTitle');
  if (title && document.activeElement !== title) title.value = c.title;
}
function roundHtml(r, can) {
  const dis = can ? '' : ' disabled', rate = approvalRate(r), turn = turnout(r), id = esc(r.id), f = (k, extra = '') => `id="bgr_${id}_${k}" data-bg-r="${k}" data-bg-rid="${id}"${extra}${dis}`;
  return `<div class="bg-round" data-bg-round="${id}"><div class="bg-sub-h"><span>${esc(r.round)}차</span>${can ? `<button type="button" class="row-act bg-link-btn" data-bg-round-del="${id}">삭제</button>` : ''}</div>`
    + `<div class="bg-fields">${lab('기간', '', `bgr_${id}_vote_from`)}<span class="bg-range"><input type="date" ${f('vote_from')} value="${val(r.vote_from)}"><span aria-hidden="true">~</span><input type="date" aria-label="투표 끝" ${f('vote_to')} value="${val(r.vote_to)}"></span>`
    + `${lab('방식')}<span>${seg(r.id + ':method', METHODS, r.method, {can, attr: 'data-bg-rseg'})}</span>`
    + `${lab('재적', '', `bgr_${id}_eligible`)}<input type="number" inputmode="numeric" min="0" ${f('eligible')} value="${val(r.eligible)}">`
    + `${lab('투표수', '', `bgr_${id}_voted`)}<input type="number" inputmode="numeric" min="0" ${f('voted')} value="${val(r.voted)}">`
    + `${lab('찬성수', '', `bgr_${id}_yes`)}<input type="number" inputmode="numeric" min="0" ${f('yes')} value="${val(r.yes)}">`
    + `${lab('찬성률', '자동 계산')}<span class="bg-calc" data-bg-calc>${rate !== null ? `<b>${rate}%</b>` : '-'}${turn !== null ? ` · 투표율 ${turn}%` : ''}</span>`
    + `${lab('결과')}<span>${seg(r.id + ':result', RESULTS, r.result, {can, attr: 'data-bg-rseg'})}</span></div></div>`;
}
function mandateHtml(m, i, can) {
  const dis = can ? '' : ' disabled', id = esc(m.id), f = k => `id="bgm_${id}_${k}" data-bg-m="${k}" data-bg-mid="${id}"${dis}`;
  return `<div class="bg-mand" data-bg-mand="${id}"><div class="bg-sub-h"><span>${i + 1}</span>${can ? `<button type="button" class="row-act bg-link-btn" data-bg-mand-del="${id}">삭제</button>` : ''}</div><div class="bg-fields">`
    + `${lab('일련번호', '', `bgm_${id}_serial`)}<input ${f('serial')} maxlength="${SERIAL_LIMIT}" value="${val(m.serial)}">`
    + `${lab('날짜', '', `bgm_${id}_issued_on`)}<input type="date" ${f('issued_on')} value="${val(m.issued_on)}">`
    + `${lab('받는 사람', '', `bgm_${id}_recipient`)}<input ${f('recipient')} maxlength="${RECIPIENT_LIMIT}" value="${val(m.recipient)}">`
    + `${lab('범위')}<span>${seg(m.id + ':scope', SCOPES, m.scope, {can, attr: 'data-bg-mseg'})}</span>`
    + (m.scope === 'other' ? `${lab('기타 범위', '', `bgm_${id}_scope_note`)}<input ${f('scope_note')} maxlength="${SCOPE_NOTE_LIMIT}" value="${val(m.scope_note)}">` : '')
    + '</div></div>';
}

// 요약 칸: 안쪽 스크롤 없이 글 길이만큼 자라고, 3줄이 넘으면(고치는 중이 아니면) 3줄까지만 + [더 보기].
function fitSummary(ta) {
  if (!ta || !win) return;
  const more = ta.parentElement?.querySelector('[data-bg-sum-more]');
  ta.style.height = 'auto';
  const cs = getComputedStyle(ta), line = parseFloat(cs.lineHeight) || 18;
  const border = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth), pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  ta.classList.remove('bg-clamped');
  const full = ta.scrollHeight + border, limit = Math.round(line * 3 + pad + border), long = full > limit + 1, open = win.more.has(ta.dataset.bgF);
  // 접힌 동안은 아래 여백을 없애 4째 줄 윗부분이 비치지 않게 한다(높이 = 3줄 + 위 여백).
  const clamp = long && !open;
  ta.classList.toggle('bg-clamped', clamp);
  ta.style.height = (clamp ? Math.round(line * 3 + parseFloat(cs.paddingTop) + border) : full) + 'px';
  if (more) { more.hidden = !long || document.activeElement === ta; more.textContent = open ? '접기' : moreLabel(); }
}
function fitAllSummaries() { document.querySelectorAll('#bgModal:not(.hidden) [data-bg-sum]').forEach(fitSummary); }

function setMsg(text, error = false) {
  if (!win) return;
  win.msg = {text, error};
  const el = document.querySelector('#bgModal [data-bg-msg]');
  if (el) { el.textContent = text; el.className = 'bg-msg' + (error ? ' error' : ''); el.setAttribute('role', error ? 'alert' : 'status'); }
  if (!text) paintHeld(); // 고르기를 기다리는 칸이 있으면 그 줄을 다시
}

// 저장: 화면에 먼저, 서버가 실패하면 되돌림. 같은 줄은 차례로 보낸다.
// 앱 점검 03: 고친 칸이 그사이 다른 곳에서 바뀌었으면 저장하지 않고, 쓴 값을 칸에 둔 채 창 위 한 줄에서 고르게 한다([바뀐 글 보기]·[내 글로 저장]).
// 글·숫자 칸은 저장이 실패해도 쓴 값을 칸에 두고 같은 줄에서 [다시 시도]·[되돌리기]를 고르게 한다(고르는 단추는 지금처럼 되돌린다).
// 고르지 않은 채 닫으려 하면 묻고(requestClose), 닫으면 서버 값으로 돌아간다(저장된 것처럼 보이지 않게).
const writing = createRowQueue();
let held = []; // 고르기를 기다리는 저장 {c, table, row, fresh: 서버의 그 칸들, mine, failed: 저장 실패면 그 까닭}
const failText = e => { const t = lostText(e).trim(); return t.startsWith('저장하지 못했어요') ? t : ('저장하지 못했어요. ' + t).trim(); };
const dropHeld = () => { for (const h of held.splice(0)) Object.assign(h.row, h.fresh); };
async function saveRow(c, table, row, patch, structural = true, from = null) {
  held = held.filter(h => !(h.row === row && Object.keys(patch).some(k => Object.hasOwn(h.fresh, k))));
  const s = sec, keep = {}; for (const k of Object.keys(patch)) keep[k] = from ? from[k] : row[k] ?? null;
  Object.assign(row, patch);
  changed(structural);
  try {
    const saved = await writing(row.id, keep, patch, seen => saveColumns({api: (p, o) => s.rt.api(p, o), at: `/rest/v1/${table}?id=eq.${enc(row.id)}`, base: {...keep, id: row.id, updated_at: row.updated_at}, body: {...patch, updated_at: nowIso()}, seen}));
    if (saved.updated_at) row.updated_at = saved.updated_at;
    setMsg('');
  } catch (e) {
    const fresh = e?.fresh && Object.fromEntries(Object.keys(patch).map(k => [k, e.fresh[k] ?? null]));
    if (fresh) row.updated_at = e.fresh.updated_at;
    if (fresh && sec === s && win?.id === c.id) { held.push({c, table, row, fresh, mine: patch}); setMsg(''); return; }
    if (!fresh && !structural && sec === s && win?.id === c.id) { held.push({c, table, row, fresh: keep, mine: patch, failed: failText(e)}); setMsg(''); return; }
    Object.assign(row, fresh || keep);
    if (sec !== s) return;
    changed();
    if (win?.id === c.id) setMsg(failText(e), true); else notify(fresh ? lostText(e) : failText(e), {error: true});
  }
}
function paintHeld() {
  const el = document.querySelector('#bgModal [data-bg-msg]'), h = held[0];
  if (!el || !h) return;
  el.className = 'bg-msg error'; el.setAttribute('role', 'alert');
  const take = () => { const i = held.indexOf(h); if (i >= 0) held.splice(i, 1); return i >= 0; };
  if (h.failed) {
    const make = (text, run) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'secondary'; b.textContent = text; b.onclick = run; return b; };
    el.replaceChildren(`${h.failed.replace(/[.\s]*$/, '')}. 입력은 남겨 뒀어요.`, ' ', make('다시 시도', () => { if (take()) void saveRow(h.c, h.table, h.row, h.mine, false, h.fresh); }), ' ', make('되돌리기', () => { if (take()) { Object.assign(h.row, h.fresh); changed(); setMsg(''); } }));
    return;
  }
  paintConflict(el, {onView: () => { if (take()) { Object.assign(h.row, h.fresh); changed(); } }, onMine: () => { if (take()) void saveRow(h.c, h.table, h.row, h.mine, true, h.fresh); }});
}
const saveCase = (c, patch, structural = true) => saveRow(c, 'app_bargaining_cases', c, patch, structural);
async function saveChild(c, table, listKey, id, patch, structural = true) {
  const row = c[listKey].find(x => x.id === id);
  if (row) await saveRow(c, table, row, patch, structural);
}
async function addChild(c, table, listKey, body) {
  try {
    const rows = await sec.rt.api(`/rest/v1/${table}`, {method: 'POST', prefer: 'return=representation', body: {workspace_id: sec.workspaceId, case_id: c.id, ...body}});
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row?.id) throw new Error('저장 결과를 받지 못했어요.');
    c[listKey] = listKey === 'rounds' ? sortRounds([...c[listKey], row]) : sortMandates([...c[listKey], row]);
    setMsg('');
    changed();
  } catch (e) { setMsg('더하지 못했어요. ' + errText(e), true); }
}
async function deleteChild(c, table, listKey, id, anchor, text) {
  if (!(await askConfirm(anchor, {text, ok: '삭제', danger: true}))) return;
  const keep = c[listKey];
  c[listKey] = keep.filter(x => x.id !== id);
  changed();
  try { await sec.rt.api(`/rest/v1/${table}?id=eq.${enc(id)}`, {method: 'DELETE'}); setMsg(''); }
  catch (e) { c[listKey] = keep; changed(); setMsg('삭제하지 못했어요. ' + errText(e), true); }
}

function onWindowClick(e) {
  const t = e.target;
  if (t.closest('[data-bg-close]')) { void requestClose(); return; }
  const c = win && findCase(win.id);
  if (!c) return;
  const menuBtn = t.closest('[data-bg-win-menu]');
  if (menuBtn) { menuBtn.dataset.bgWinMenu = c.id; e.preventDefault(); rowMenu().open(menuBtn); return; }
  const more = t.closest('[data-bg-sum-more]');
  if (more) { const ta = more.parentElement.querySelector('[data-bg-sum]'); if (win.more.has(ta.dataset.bgF)) win.more.delete(ta.dataset.bgF); else win.more.add(ta.dataset.bgF); fitSummary(ta); return; }
  if (!sec?.canEdit) return;
  const fa = t.closest('[data-bg-file-add]');
  if (fa) { e.preventDefault(); void openFileAdd(c, fa); return; }
  const fu = t.closest('[data-bg-file-unlink]');
  if (fu) { void unlinkFile(fileCtx(c), c, fu.dataset.bgFileUnlink); return; }
  const sb = t.closest('[data-bg-seg]');
  if (sb) { const f = sb.dataset.bgSeg, v = sb.dataset.v; if (c[f] !== v) void saveCase(c, f === 'kind' ? {kind: v} : {[f]: v}); return; }
  const rs = t.closest('[data-bg-rseg]');
  if (rs) { const [rid, f] = rs.dataset.bgRseg.split(':'), r = c.rounds.find(x => x.id === rid); if (r) void saveChild(c, 'app_bargaining_ratifications', 'rounds', rid, {[f]: r[f] === rs.dataset.v ? null : rs.dataset.v}); return; }
  const ms = t.closest('[data-bg-mseg]');
  if (ms) { const [mid] = ms.dataset.bgMseg.split(':'), m = c.mandates.find(x => x.id === mid); if (m && m.scope !== ms.dataset.v) void saveChild(c, 'app_bargaining_mandates', 'mandates', mid, {scope: ms.dataset.v, ...(ms.dataset.v === 'other' ? {} : {scope_note: null})}); return; }
  if (t.closest('[data-bg-round-add]')) { win.open.add('rounds'); void addChild(c, 'app_bargaining_ratifications', 'rounds', {round: nextRoundNo(c.rounds)}); return; }
  const rd = t.closest('[data-bg-round-del]');
  if (rd) { const r = c.rounds.find(x => x.id === rd.dataset.bgRoundDel); void deleteChild(c, 'app_bargaining_ratifications', 'rounds', rd.dataset.bgRoundDel, rd, `인준투표 ${r?.round ?? ''}차를 삭제할까요?`); return; }
  const ma = t.closest('[data-bg-mand-add]');
  if (ma) { win.open.add('mandates'); const kind = ma.dataset.bgMandAdd; void addChild(c, 'app_bargaining_mandates', 'mandates', {kind, sort_order: c.mandates.filter(m => m.kind === kind).length}); return; }
  const md = t.closest('[data-bg-mand-del]');
  if (md) { void deleteChild(c, 'app_bargaining_mandates', 'mandates', md.dataset.bgMandDel, md, '위임장을 삭제할까요?'); }
}
const blankToNull = v => (String(v ?? '').trim() === '' ? null : v);
function onWindowChange(e) {
  const el = e.target, c = win && findCase(win.id);
  if (!c || !sec?.canEdit) return;
  if (el.dataset.bgF) {
    const f = el.dataset.bgF;
    let v = f === 'title' || f === 'counterpart' || f.endsWith('_summary') ? String(el.value).trim() : el.value;
    const problem = fieldProblem(f, v) || (f === 'valid_from' ? periodProblem(v, c.valid_to) : f === 'valid_to' ? periodProblem(c.valid_from, v) : '');
    if (problem) { setMsg(problem, true); el.value = c[f] ?? ''; return; }
    if (f === 'year') v = Number(v); else if (f !== 'title') v = blankToNull(v);
    if ((c[f] ?? null) === v) return;
    void saveCase(c, {[f]: v}, false);
    return;
  }
  if (el.dataset.bgR) {
    const r = c.rounds.find(x => x.id === el.dataset.bgRid), f = el.dataset.bgR;
    if (!r) return;
    let v = blankToNull(el.value);
    if (['eligible', 'voted', 'yes'].includes(f) && v !== null) v = Number(v);
    const next = {...r, [f]: v}, problem = ['eligible', 'voted', 'yes'].includes(f) ? countsProblem(next) : periodProblem(next.vote_from, next.vote_to);
    if (problem) { setMsg(problem, true); el.value = r[f] ?? ''; return; }
    if ((r[f] ?? null) === v) return;
    void saveChild(c, 'app_bargaining_ratifications', 'rounds', r.id, {[f]: v}, false);
    return;
  }
  if (el.dataset.bgM) {
    const m = c.mandates.find(x => x.id === el.dataset.bgMid), f = el.dataset.bgM;
    if (!m) return;
    const v = blankToNull(f === 'issued_on' ? el.value : String(el.value).trim());
    const problem = fieldProblem(f, v);
    if (problem) { setMsg(problem, true); el.value = m[f] ?? ''; return; }
    if ((m[f] ?? null) === v) return;
    void saveChild(c, 'app_bargaining_mandates', 'mandates', m.id, {[f]: v}, false);
  }
}
function onWindowInput(e) {
  const ta = e.target.closest?.('[data-bg-sum]');
  if (ta) fitSummary(ta);
}
// ───── 파일 칸(③) ─────
// 올리는 동안 창이 닫히거나 다른 건·다른 조직으로 바뀌면 화면만 다시 그리지 않는다(서버 일은 끝까지 — 붙인 줄은 다음에 열 때 읽힘).
function fileCtx(c) {
  const s = sec;
  return {rt: s.rt, workspaceId: s.workspaceId, orgId: s.orgId,
    live: () => sec === s && !!s.state.cases.includes(c),
    changed: () => { if (sec === s && win?.id === c.id) changed(); else if (sec === s) paintSection(); },
    setMsg: (text, error = false) => { if (sec === s && win?.id === c.id) setMsg(text, error); else if (text) notify(text, {error}); },
    busy: kind => { if (win?.id === c.id) { win.busy = kind; win.open.add('files'); paintWindow(); } }};
}
let fileInput = null;
function pickDeviceFiles(c, kind) {
  fileInput ??= Object.assign(document.createElement('input'), {type: 'file', multiple: true, hidden: true, id: 'bgFileInput'});
  if (!fileInput.isConnected) document.body.append(fileInput);
  fileInput.onchange = () => { const files = Array.from(fileInput.files || []); fileInput.value = ''; if (files.length) void uploadFiles(fileCtx(c), c, kind, files); };
  fileInput.click();
}
async function openFileAdd(c, btn) {
  const kind = btn.dataset.bgFileAdd;
  let pick;
  try { pick = await import('./report-library-pick.js'); } catch { pickDeviceFiles(c, kind); return; }
  pick.openAddMenu(btn, {device: () => pickDeviceFiles(c, kind), library: () => void pickFromLibrary(fileCtx(c), c, kind, btn)});
}
// 조직이 바뀌거나 상세가 닫히면 창도 닫는다(다른 조직의 교섭 건이 남지 않게).
export function resetBargain() { closeCase(); sec = null; }
// 조직 상세가 닫히거나 다른 조직으로 갈 때 함께 묻는다(workplace-detail.js wdUnsaved): 고르기를 기다리거나 저장에 실패한 칸이 있는 창.
export const bargainDirty = () => !!win && held.length > 0;
