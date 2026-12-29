// BARGAIN ⑥(요청 4399번, 설계 docs/design/bargaining-cases.md 6절): 조직 관리 ⋯ [교섭 현황 표] 창 — 기간(상반기·하반기·직접) → 표 → [표 복사]·[엑셀 받기].
// 계산은 bargaining-report-model.mjs 한 곳. 읽기는 내 작업공간 교섭 건(주인 + 기능 bargaining, 서버가 막음), 기기·서버에 아무것도 남기지 않는다(받기만).
// 이 창은 기능 bargaining을 켠 작업공간의 메뉴에서만 열린다(suborganizations.js가 메뉴 줄 자체를 그때만 그림).
import {notify} from './small-notice.js';
import {copyText} from './copy-text.js';
import {emptyHtml, waitHtml} from './wait-state.js';
import {seoulDateKey} from './meeting-time.js';
import {word} from './brand/brand.mjs';
import {writeZip} from './weekly-hwpx/zip.mjs';
import {REPORT_COLUMNS, halfPeriod, currentHalf, halfYearRows, rowCells, tableHtml, tableTsv, xlsxEntries, reportFileName} from './bargaining-report-model.mjs';
import {readRows} from './page-reads.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const enc = encodeURIComponent;
const SELECT = 'select=id,organization_id,year,kind,title,counterpart,status,demand_sent_on,first_session_on,tentative_on,signed_on,demand_summary,employer_summary,agreed_summary,deleted_at';
let st = null; // {rt, workspaceId, orgs, cases, mode:'1'|'2'|'custom', year, from, to, error}

function install() {
  if (document.querySelector('#bgReportModal')) return;
  document.body.insertAdjacentHTML('beforeend', '<div id="bgReportModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="bgReportTitle">'
    + `<div class="modal-card medium-card bgr-card"><div class="modal-head bgr-head"><h2 id="bgReportTitle">${esc(word('교섭 현황 표'))}</h2>`
    + '<button type="button" class="icon-btn" data-bgr-close aria-label="닫기">×</button></div><div class="bgr-body" id="bgReportBody"></div></div></div>');
  const m = document.querySelector('#bgReportModal');
  m.addEventListener('click', onClick);
  m.addEventListener('change', onChange);
}
function visible(on, trigger = null) {
  const el = document.querySelector('#bgReportModal');
  if (!el) return;
  el.classList.toggle('hidden', !on);
  el.setAttribute('aria-hidden', on ? 'false' : 'true');
  const a = window.KPTUA11y?.dialog;
  if (!a) return;
  if (on) a.activate(el, {trigger, initialFocus: el.querySelector('[data-bgr-close]'), onRequestClose: () => closeReport()});
  else a.deactivate(el, {restoreFocus: true});
}
export function closeReport() { st = null; visible(false); }

// orgs = [{id, name}] 조직 관리 화면 순서.
export async function openReport({rt, workspaceId, orgs, trigger}) {
  install();
  const cur = currentHalf(seoulDateKey());
  const p = halfPeriod(cur.year, cur.half);
  st = {rt, workspaceId, orgs: orgs || [], cases: null, mode: String(cur.half), year: cur.year, from: p.from, to: p.to, error: false};
  paint();
  visible(true, trigger);
  const mine = st;
  try {
    const rows = await readRows(rt, `/rest/v1/app_bargaining_cases?workspace_id=eq.${enc(workspaceId)}&deleted_at=is.null&${SELECT}&order=year.asc,created_at.asc,id.asc`, {soft: true});
    if (st !== mine) return;
    st.cases = rows;
  } catch (e) {
    if (st !== mine) return;
    console.warn('bargaining report read failed', e);
    st.error = true;
  }
  paint();
}
const rowsNow = () => halfYearRows(st.cases || [], st.orgs, {from: st.from, to: st.to, today: seoulDateKey()});
function paint() {
  const body = document.querySelector('#bgReportBody');
  if (!body || !st) return;
  const seg = [['1', '상반기'], ['2', '하반기'], ['custom', '직접']].map(([k, n]) =>
    `<button type="button" class="ds-seg-btn" data-bgr-mode="${k}" aria-pressed="${st.mode === k}">${n}</button>`).join('');
  const period = st.mode === 'custom'
    ? `<span class="bgr-range"><input type="date" data-bgr-from value="${esc(st.from)}" aria-label="시작일"><span aria-hidden="true">~</span><input type="date" data-bgr-to value="${esc(st.to)}" aria-label="끝일"></span>`
    : `<span class="bgr-year"><button type="button" class="icon-btn" data-bgr-year="-1" aria-label="앞 해">‹</button><b data-bgr-year-now>${st.year}</b><button type="button" class="icon-btn" data-bgr-year="1" aria-label="다음 해">›</button></span>`;
  let table;
  if (st.error) table = '<div class="status error" role="status">교섭 건을 불러오지 못했어요.</div>';
  else if (!st.cases) table = waitHtml();
  else {
    const rows = rowsNow();
    table = rows.length
      ? `<div class="bgr-scroll"><table class="bgr-table"><thead><tr>${REPORT_COLUMNS.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>`
        + rows.map(r => `<tr data-bgr-row="${esc(r.id)}">${rowCells(r).map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('') + '</tbody></table></div>'
      : emptyHtml();
  }
  const ready = !!st.cases && !st.error;
  body.innerHTML = `<div class="bgr-tools"><span class="ds-seg ds-seg-sm" role="group" aria-label="기간">${seg}</span>${period}</div>`
    + `<div class="bgr-period" data-bgr-period>${esc(st.from)} ~ ${esc(st.to)}</div>${table}`
    + `<div class="bgr-actions"><button type="button" class="row-act" data-bgr-copy${ready ? '' : ' disabled'}>표 복사</button><button type="button" class="row-act" data-bgr-xlsx${ready ? '' : ' disabled'}>엑셀 받기</button></div>`;
}
function setHalf(mode, year) {
  const p = halfPeriod(year, mode === '2' ? 2 : 1);
  if (!p) return;
  Object.assign(st, {mode, year, from: p.from, to: p.to});
  paint();
}
function onClick(e) {
  const t = e.target;
  if (t.closest('[data-bgr-close]')) { closeReport(); return; }
  if (!st) return;
  const m = t.closest('[data-bgr-mode]');
  if (m) { const k = m.dataset.bgrMode; if (k === 'custom') { st.mode = 'custom'; paint(); } else setHalf(k, st.year); return; }
  const y = t.closest('[data-bgr-year]');
  if (y) { setHalf(st.mode, st.year + Number(y.dataset.bgrYear)); return; }
  if (t.closest('[data-bgr-copy]')) { void copyTable(); return; }
  if (t.closest('[data-bgr-xlsx]')) downloadXlsx();
}
function onChange(e) {
  if (!st) return;
  const el = e.target;
  if (el.matches('[data-bgr-from],[data-bgr-to]')) {
    const from = document.querySelector('#bgReportModal [data-bgr-from]')?.value || '', to = document.querySelector('#bgReportModal [data-bgr-to]')?.value || '';
    if (from && to && from > to) { notify('시작일이 끝보다 늦어요.', {error: true}); el.value = el.matches('[data-bgr-from]') ? st.from : st.to; return; }
    if (from) st.from = from;
    if (to) st.to = to;
    paint();
  }
}
const titleNow = () => (st.mode === 'custom' ? `${st.from} ~ ${st.to}` : `${st.year} ${st.mode === '2' ? '하반기' : '상반기'}`);
async function copyTable() {
  const rows = rowsNow();
  try { await copyText(tableTsv(rows), {html: tableHtml(rows, word`교섭 현황 ${titleNow()}`)}); notify(`표를 복사했어요(${rows.length}줄).`); }
  catch { notify('표를 복사하지 못했어요.', {error: true}); }
}
function downloadXlsx() {
  const rows = rowsNow();
  const bytes = writeZip(xlsxEntries(rows, {sheet: word('교섭 현황')}));
  const blob = new Blob([bytes], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = word(reportFileName(st.mode === 'custom' ? {from: st.from, to: st.to} : {year: st.year, half: Number(st.mode)})); a.hidden = true;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
