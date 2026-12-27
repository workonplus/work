// AGREEMENT ③(설계 docs/design/agreement-library.md 7절, 확정 docs/design/approved/agreement-library.md): 조직 관리 ⋯ [합의서 모음] 창.
// 보기 셋: 점검표(조직 × 해, 빠진 것) · 문서(조직별 문서 → 조항 → 원문, 고치기) · 찾기(주제·낱말, 조직마다 한 덩어리).
// - 앱은 조항을 AI로 비교하지 않는다. 합의서를 조항으로 모아 둘 뿐이고, 비교는 사용자가 자기 AI 연결의 읽기 도구로 조항을 꺼내서 한다.
// - 이 창은 기능 bargaining을 켠 작업공간의 메뉴에서만 열린다(suborganizations.js가 메뉴 줄 자체를 그때만 그림). 표·함수는 서버가 주인 + 기능으로 막는다.
// - 원문 파일의 원본은 Drive다. 조항 줄은 사본이라 원문 글자는 여기서 고치지 않는다(합치기·나누기·맞음·주제·종류·유효기간만).
// - 글자 없는 파일은 '스캔본'이라고만 보인다. 못 나눈 문서는 통째로 '못 나눔'. 찾기의 '없음'은 까닭을 가른다(찾아봤지만 없음 / 읽을 수 있는 합의서 없음 / 합의서 없음).
// - 저장은 모두 서버(화면 먼저, 실패하면 되돌림). 보기·찾기 조건 같은 화면 상태는 어디에도 저장하지 않는다. 계산은 agreement-model.mjs 한 곳.
import {notify, askConfirm} from './small-notice.js';
import {word} from './brand/brand.mjs';
import {emptyHtml, waitHtml} from './wait-state.js';
import {seoulDateKey} from './meeting-time.js';
import {httpUrl} from './file-actions.js';
import {readPages, listOf} from './page-reads.mjs';
import {defaultTitle} from './bargaining-model.mjs';
import * as M from './agreement-model.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const enc = encodeURIComponent;
const CASE_SELECT = 'select=id,organization_id,year,kind,title,status,valid_from,valid_to,folder_id,'
  + 'app_bargaining_case_files(id,document_id,file_kind,doc_kind,valid_from,valid_to,text_state,text_chars,split_rule,sort_order,created_at,app_documents(id,title,file_name,mime_type,file_id,drive_url,created_at))';
const PIECE_SELECT = 'select=id,case_file_id,seq,piece_type,chapter,in_addendum,article_no,title,body,topics,topics_by,flag,flag_reason,edited_by_user,updated_at';
const SPLIT_PATH = '/functions/v1/document-actions';
const PAGE = 1000; // 서버는 답 하나를 1,000줄에서 말없이 자른다 — 목록·조항·찾기는 모두 끝까지 이어 읽는다(잘린 목록으로 합치기·나누기를 하면 뒤 조항을 잃는다).
const readAll = (rt, path) => readPages(async at => listOf(await rt.api(`${path}&limit=${PAGE}&offset=${at}`)), {size: PAGE});
const QUIET_FILL_MAX = 6; // 창을 열 때 아직 안 나눈 합의서를 조용히 나누는 수(한 번 열 때).
let st = null; // {rt, workspaceId, orgs, cases, docs, view, group, docId, pieceId, cut, find:{topic,word,scope,hits,busy}, error, trigger, rev, saving(통째 저장 중 — 끝날 때까지 고치기를 받지 않음), patching(마지막 한 줄 저장)}
const today = () => seoulDateKey();
const doc = id => st?.docs?.find(d => d.id === id) || null;
const live = mine => st === mine;

// ───── 창 ─────
function install() {
  if (document.querySelector('#agModal')) return;
  document.body.insertAdjacentHTML('beforeend', '<div id="agModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="agTitle">'
    + `<div class="modal-card medium-card ag-card"><div class="modal-head ag-head"><h2 id="agTitle"><i>${esc(word('조직 관리'))} › </i>${esc(word('합의서 모음'))}</h2>`
    + `<span class="ag-grow"></span><span class="ag-top"><span class="ds-seg" role="group" aria-label="보기" data-ag-tabs></span></span><button type="button" class="icon-btn" data-ag-upload aria-label="${esc(word('합의서 업로드'))}" aria-haspopup="dialog">＋</button>`
    + '<button type="button" class="icon-btn" data-ag-close aria-label="닫기">×</button></div><div class="ag-body" id="agBody"></div>'
    + '<div class="ag-low"><div class="ds-seg" role="group" aria-label="보기" data-ag-tabs></div></div><div class="ag-sheet" id="agSheet" hidden></div></div></div>');
  const m = document.querySelector('#agModal');
  m.kptuBack = () => { back(); return !st; }; // 폰 뒤로가기(mobile-modal-history.js)도 한 겹씩: 닫았으면 true, 겹이 남으면 false
  m.addEventListener('click', e => void onClick(e));
  m.addEventListener('change', e => void onChange(e));
  // 줄·칸(role=button)은 Enter·Space로도 눌린다.
  m.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role="button"][tabindex]')) { e.preventDefault(); e.target.click(); } });
  m.addEventListener('submit', e => { e.preventDefault(); if (e.target.matches('[data-ag-find-form]')) void runFind(); if (e.target.matches('[data-ag-upload-form]')) void saveUpload(e.target); });
}
function visible(on, trigger = null) {
  const el = document.querySelector('#agModal');
  if (!el) return;
  el.classList.toggle('hidden', !on);
  el.setAttribute('aria-hidden', on ? 'false' : 'true');
  const a = window.KPTUA11y?.dialog;
  if (!a) return;
  if (on) a.activate(el, {trigger, initialFocus: el.querySelector('[data-ag-close]'), onRequestClose: () => back()});
  else a.deactivate(el, {restoreFocus: true});
}
export function closeAgreements() { st = null; visible(false); }
// 뒤로가기·Esc: 올리기 창 → 조항 → 문서 → 창 닫기(한 겹씩).
function back() {
  if (!st) return closeAgreements();
  if (!document.querySelector('#agSheet').hidden) return closeSheet();
  if (st.view === 'docs' && st.pieceId) { st.pieceId = ''; st.cut = false; return paint(); }
  if (st.view === 'docs' && st.docId) { st.docId = ''; return paint(); }
  closeAgreements();
}

// orgs = [{id, name}] 조직 관리 화면 순서. openDocId를 주면 그 문서를 연 채로 시작한다(교섭 건 창의 합의서 줄에서).
export async function openAgreements({rt, workspaceId, orgs, trigger, openDocId = ''}) {
  install();
  st = {rt, workspaceId, orgs: orgs || [], cases: null, docs: null, view: openDocId ? 'docs' : 'gap', group: 'collective', docId: openDocId, pieceId: '', cut: false,
    find: {topic: '', word: '', scope: 'current', hits: null, busy: false}, error: false, trigger, rev: 0};
  paint();
  visible(true, trigger);
  const mine = st;
  await load(mine);
  if (!live(mine)) return;
  paint();
  if (mine.docId) void loadPieces(mine, mine.docId);
  void quietFill(mine);
}
// 읽는 사이에 고치기가 시작됐으면(rev가 바뀜) 그 읽기 결과는 버린다 — 고치기가 끝난 뒤의 다시 읽기가 온다(옛 값이 방금 고친 화면을 덮지 않게).
async function load(mine) {
  const rev = mine.rev;
  try {
    const [cases, counts] = await Promise.all([
      readAll(mine.rt, `/rest/v1/app_bargaining_cases?workspace_id=eq.${enc(mine.workspaceId)}&deleted_at=is.null&${CASE_SELECT}&order=year.desc,created_at.desc,id.asc`),
      readAll(mine.rt, `/rest/v1/app_bargaining_clauses?workspace_id=eq.${enc(mine.workspaceId)}&select=case_file_id,piece_type,flag&order=case_file_id.asc,seq.asc`)]);
    if (!live(mine) || rev !== mine.rev) return;
    mine.cases = cases;
    const keep = new Map((mine.docs || []).map(d => [d.id, d.pieces]));
    mine.docs = M.applyCounts(M.shapeDocs(mine.cases, new Map(mine.orgs.map(o => [o.id, o.name]))), counts);
    for (const d of mine.docs) d.pieces = keep.get(d.id) ?? null;
    mine.error = false;
  } catch (e) {
    if (!live(mine)) return;
    console.warn('agreement library read failed', e);
    mine.error = true;
  }
}
const piecesPath = (mine, id, select) => `/rest/v1/app_bargaining_clauses?case_file_id=eq.${enc(id)}&workspace_id=eq.${enc(mine.workspaceId)}&${select}&order=seq.asc`;
async function loadPieces(mine, id) {
  const had = doc(id);
  if (had) had.piecesError = false;
  try {
    const rows = await readAll(mine.rt, piecesPath(mine, id, PIECE_SELECT));
    const d = live(mine) && doc(id);
    if (!d) return;
    d.pieces = rows;
  } catch (e) {
    const d = live(mine) && doc(id);
    if (!d) return;
    console.warn('agreement clauses read failed', e);
    d.pieces = null; d.piecesError = true; // 빈 문서로 보이지 않게, 문서를 다시 누르면 다시 읽는다
    notify('조항을 불러오지 못했어요.', {error: true});
  }
  if (live(mine)) paint();
}
// 조항 나누기(서버): 글은 받지 않고 상태·개수만 받는다. 실패는 조용히 상태로 남는다.
async function splitOnServer(mine, id, force = false) {
  return mine.rt.api(SPLIT_PATH, {method: 'POST', body: {action: 'agreement-split', case_file_id: id, ...(force ? {force: true} : {})}, refreshSession: false, singleFlight: false, timeoutMs: 120000});
}
// 이미 올려 둔 합의서(아직 안 나눔)를 하나씩 조용히 나눈다 — 단추 없음. 끝난 줄만 그 자리 글자가 바뀐다.
async function quietFill(mine) {
  const todo = (mine.docs || []).filter(d => d.state === 'none').slice(0, QUIET_FILL_MAX);
  if (!todo.length) return;
  for (const d of todo) {
    if (!live(mine)) return;
    try { await splitOnServer(mine, d.id); } catch (e) { console.warn('agreement quiet split', e?.message || e); }
  }
  if (!live(mine)) return;
  await load(mine);
  if (!live(mine)) return;
  // 나누기 전에 열어 둔 문서는 빈 조항 목록을 들고 있다 — 새로 읽게 한다.
  for (const t of todo) { const d = doc(t.id); if (d && !d.pieces?.length) d.pieces = null; }
  paint();
  if (doc(mine.docId)?.pieces === null) await loadPieces(mine, mine.docId);
}

// ───── 그리기 ─────
const VIEWS = [['gap', '점검표'], ['docs', '문서'], ['find', '찾기']];
function paint() {
  const root = document.querySelector('#agModal'), body = document.querySelector('#agBody');
  if (!root || !body || !st) return;
  const tabs = VIEWS.map(([k, n]) => `<button type="button" class="ds-seg-btn" data-ag-view="${k}" aria-pressed="${st.view === k}">${n}</button>`).join('');
  root.querySelectorAll('[data-ag-tabs]').forEach(el => { el.innerHTML = tabs; });
  const layer = st.view === 'docs' ? (st.pieceId ? 2 : st.docId ? 1 : 0) : 0;
  body.dataset.agShow = st.view; body.dataset.agDepth = String(layer);
  if (st.error) { body.innerHTML = '<div class="status error" role="status">합의서 모음을 불러오지 못했어요.</div>'; return; }
  if (!st.docs) { body.innerHTML = waitHtml(); return; }
  body.innerHTML = st.view === 'gap' ? gapHtml() : st.view === 'docs' ? docsHtml() : findHtml();
}
function gapHtml() {
  const g = M.gridRows(st.docs, st.cases, st.orgs, st.group, today());
  const seg = M.GRID_GROUPS.map(([k, n]) => `<button type="button" class="ds-seg-btn" data-ag-group="${k}" aria-pressed="${st.group === k}">${esc(word(n))}</button>`).join('');
  const rest = [g.counts.scan ? `스캔본 ${g.counts.scan}` : '', g.counts.check ? `확인 ${g.counts.check}` : ''].filter(Boolean).join(' · ');
  const meta = (g.counts.none ? `<span class="ag-warn">없음 ${g.counts.none}</span>` : '') + (g.counts.none && rest ? ' · ' : '') + esc(rest);
  const cell = c => (c.docId ? `<span role="button" tabindex="0" data-ag-open="${esc(c.docId)}" class="ag-cell ag-c-${c.type}">${esc(c.text)}</span>` : `<span class="ag-c-${c.type}">${esc(c.text)}</span>`);
  const rows = g.rows.map(r => `<tr data-ag-row="${esc(r.org.id)}"><td title="${esc(r.org.name)}">${esc(r.org.name)}</td>${r.cells.map(c => `<td>${cell(c)}</td>`).join('')}</tr>`).join('');
  return `<div class="ag-pane"><div class="ag-bar"><span class="ds-seg ds-seg-sm" role="group" aria-label="종류">${seg}</span><span class="ag-meta" data-ag-counts>${meta}</span></div>`
    + (st.orgs.length ? `<table class="ag-gap"><thead><tr><th scope="col"></th>${g.years.map(y => `<th scope="col">${y}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>` : emptyHtml()) + '</div>';
}
const docRow = d => {
  const v = M.validity(d, today());
  return `<div role="button" tabindex="0" class="ag-row${v === 'expired' ? ' ag-old' : ''}${st.docId === d.id ? ' ag-sel' : ''}" data-ag-open="${esc(d.id)}" title="${esc(d.title)}"><span class="ag-t">${esc(word(`${d.year} ${M.docKindName(d.kind)}`))}</span>`
    + `<span class="ag-m">${esc([M.spanText(d), M.VALID_NAME[v], M.stateText(d)].filter(Boolean).join(' · '))}</span>${d.doubts ? `<span class="ag-e ag-warn">확인 ${d.doubts}</span>` : ''}</div>`;
};
function docsHtml() {
  const list = st.orgs.map(o => { const mine = st.docs.filter(d => d.orgId === o.id); return mine.length ? `<div class="ag-gh">${esc(o.name)}</div>${mine.map(docRow).join('')}` : ''; }).join('');
  const d = doc(st.docId), p = d?.pieces?.find(x => x.id === st.pieceId) || null;
  return `<div class="ag-pane ag-col-a" data-ag-list>${list || emptyHtml()}</div><div class="ag-pane ag-col-b" data-ag-doc>${d ? outlineHtml(d) : ''}</div><div class="ag-pane ag-col-c" data-ag-piece>${d && p ? pieceHtml(d, p) : ''}</div>`;
}
const backBtn = '<button type="button" class="icon-btn ag-back" data-ag-back aria-label="뒤로">‹</button>';
function outlineHtml(d) {
  const kinds = M.DOC_KINDS.map(([k, n]) => `<option value="${k}"${d.kind === k ? ' selected' : ''}>${esc(word(n))}</option>`).join('')
    + (M.DOC_KINDS.some(([k]) => k === d.kind) ? '' : `<option value="" selected>${esc(word(M.docKindName(d.kind)))}</option>`);
  const href = httpUrl(d.driveUrl);
  const state = d.state === 'ready' ? `${(d.chars ?? 0).toLocaleString('ko-KR')}자` : d.state === 'scan' ? '스캔본 · 글자 없음' : M.TEXT_STATES[d.state];
  const rows = d.pieces === null ? (d.piecesError ? '<div class="status error" role="status">조항을 불러오지 못했어요.</div>' : waitHtml()) : d.pieces.length
    ? d.pieces.map(p => `<div role="button" tabindex="0" class="ag-row${st.pieceId === p.id ? ' ag-sel' : ''}" data-ag-piece-open="${esc(p.id)}"><span class="ag-no">${esc(M.pieceLabel(p))}</span>`
      + `<span class="ag-t">${esc(p.title && p.piece_type === 'article' ? p.title : p.piece_type === 'article' ? '' : (p.body || '').slice(0, 30))}</span><span class="ag-m">${esc((p.topics || []).join(' · '))}</span>`
      + (p.flag !== 'ok' ? '<span class="ag-e ag-warn">확인</span>' : '') + '</div>').join('')
    : emptyHtml(d.state === 'scan' ? '스캔본' : M.TEXT_STATES[d.state] || '없음');
  return `<div class="ag-lhead">${backBtn}<b title="${esc(d.title)}">${esc(`${d.org} ${d.year} ${word(M.docKindName(d.kind))}`)}</b><span class="ag-grow"></span>`
    + `<button type="button" class="row-act" data-ag-resplit="${esc(d.id)}">다시 나누기</button></div>`
    + `<dl class="ag-props"><dt>종류</dt><dd><select class="ag-field" data-ag-kind="${esc(d.id)}" aria-label="종류">${kinds}</select></dd>`
    + `<dt>유효기간</dt><dd class="ag-range"><input type="date" class="ag-field" data-ag-from="${esc(d.id)}" value="${esc(d.from)}" aria-label="유효기간 시작일"><span aria-hidden="true">~</span>`
    + `<input type="date" class="ag-field" data-ag-to="${esc(d.id)}" value="${esc(d.to)}" aria-label="유효기간 끝일"><span class="ag-meta">${esc(M.VALID_NAME[M.validity(d, today())])}</span></dd>`
    + `<dt>원본</dt><dd>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(d.fileName || d.title)}</a>` : esc(d.fileName || d.title)}</dd>`
    + `<dt>글</dt><dd data-ag-state>${esc(state)}</dd><dt>${esc(word('교섭 건'))}</dt><dd>${esc(d.caseTitle)}</dd></dl><div class="ag-lines">${rows}</div>`;
}
function pieceHtml(d, p) {
  const i = d.pieces.indexOf(p);
  const tags = (p.topics || []).map(t => `<button type="button" class="ds-chip ag-tag" data-ag-untag="${esc(t)}" aria-label="${esc(t)} 빼기">${esc(t)}<span class="ag-x" aria-hidden="true">×</span></button>`).join('');
  const more = M.TOPICS.filter(t => !(p.topics || []).includes(t)).map(t => `<option>${esc(t)}</option>`).join('');
  const text = st.cut
    ? String(p.body || '').split('\n').map((line, k) => (k ? `<span role="button" tabindex="0" class="ag-cut" data-ag-cut-at="${k}">${esc(line) || '&nbsp;'}</span>` : `<span class="ag-cut-first">${esc(line)}</span>`)).join('')
    : `<p>${esc(p.body)}</p>`;
  return `<div class="ag-lhead">${backBtn}<b>${esc(M.pieceCite(p))}</b><span class="ag-grow"></span>`
    + `<button type="button" class="row-act" data-ag-merge${i > 0 ? '' : ' disabled'}>합치기</button><button type="button" class="row-act" data-ag-split aria-pressed="${st.cut}"${String(p.body || '').includes('\n') ? '' : ' disabled'}>나누기</button>`
    + (p.flag !== 'ok' ? '<button type="button" class="row-act" data-ag-ok>맞음</button>' : '') + '</div>'
    + `<dl class="ag-props"><dt>출처</dt><dd data-ag-cite>${esc(word(M.docCite(d, p)))} · ${esc(M.spanText(d))} · ${esc(M.VALID_NAME[M.validity(d, today())])}</dd>`
    + (p.flag !== 'ok' ? `<dt>확인</dt><dd class="ag-warn" data-ag-why>${esc(p.flag_reason || (p.flag === 'unsplit' ? '못 나눈 글' : '확인 필요'))}</dd>` : '')
    + (p.piece_type === 'annex' ? '<dt>표</dt><dd class="ag-warn">표는 원본 확인</dd>' : '')
    + `<dt>주제</dt><dd class="ag-tags">${tags}<select class="ag-field" data-ag-tag aria-label="주제 더하기"${(p.topics || []).length >= M.TOPIC_LIMIT ? ' disabled' : ''}><option value="">＋</option>${more}</select></dd></dl>`
    + (st.cut ? '<div class="ag-meta ag-cut-note" role="status">새 조가 시작되는 줄을 누르세요.</div>' : '') + `<div class="ag-txt${st.cut ? ' ag-cutting' : ''}" data-ag-text>${text}</div>`;
}
function findHtml() {
  const f = st.find;
  const chips = M.TOPICS.map(t => `<button type="button" class="ds-chip ag-chip" data-ag-topic="${esc(t)}" aria-pressed="${f.topic === t}">${esc(t)}</button>`).join('');
  const scope = [['current', '현행만'], ['all', '지난 판도']].map(([k, n]) => `<button type="button" class="ds-seg-btn" data-ag-scope="${k}" aria-pressed="${f.scope === k}">${n}</button>`).join('');
  let out = '';
  if (f.busy) out = waitHtml();
  else if (f.hits) {
    out = M.findBlocks(st.docs, st.orgs, f.hits, {scope: f.scope, today: today()}).map(b => {
      const head = `<div class="ag-gh">${esc(b.org.name)}</div>`;
      if (!b.found) {
        const looked = b.searched.length ? `찾아본 문서 ${b.searched.map(d => `${d.year} ${word(M.docKindName(d.kind))}${d.unsplit ? '(못 나눔)' : ''}`).join(', ')}` : '';
        const unread = b.unread.length ? `못 읽음 ${b.unread.map(d => `${d.year} ${word(M.docKindName(d.kind))}(${M.TEXT_STATES[d.state]})`).join(', ')}` : '';
        return `${head}<div class="ag-hit ag-none" data-ag-none="${esc(b.org.id)}"><span class="ag-warn">${esc(word(b.whyNot))}</span><span class="ag-meta">${esc([looked, unread, b.outOfScope ? `범위 밖 ${b.outOfScope}건` : ''].filter(Boolean).join(' · '))}</span></div>`;
      }
      return head + b.clauses.map(h => `<div class="ag-hit" data-ag-hit="${esc(h.id)}"><div class="ag-c"><b>${esc(M.pieceCite(h))}</b><span class="ag-meta">${esc(word(`${h.doc.year} ${M.docKindName(h.doc.kind)}`))} · ${esc(M.spanText(h.doc))} · ${esc(M.VALID_NAME[M.validity(h.doc, today())])}</span>`
        + (h.flag !== 'ok' ? '<span class="ag-e ag-warn">확인</span>' : '') + `</div><div role="button" tabindex="0" class="ag-q" data-ag-goto="${esc(h.case_file_id)}" data-ag-goto-piece="${esc(h.id)}">${esc(h.body)}</div></div>`).join('');
    }).join('');
  }
  return `<div class="ag-pane"><div class="ag-bar"><span class="ag-chips" role="group" aria-label="주제">${chips}</span></div>`
    + `<form class="ag-bar" data-ag-find-form><input type="search" class="ag-field ag-word" name="word" value="${esc(f.word)}" maxlength="100" placeholder="낱말" aria-label="낱말" enterkeyhint="search" autocomplete="off">`
    + `<span class="ds-seg ds-seg-sm" role="group" aria-label="범위">${scope}</span><button type="submit" class="row-act">찾기</button></form><div data-ag-results>${out}</div></div>`;
}

// ───── 찾기 ─────
async function runFind() {
  const mine = st, f = mine.find;
  f.word = document.querySelector('#agModal .ag-word')?.value.trim() ?? f.word;
  const words = M.findWords(f.word);
  if (!f.topic && !words.length) { f.hits = null; paint(); return; }
  f.busy = true; paint();
  const and = [...(f.topic ? [`topics.cs.{"${f.topic}"}`] : []), ...words.map(w => `or(title.ilike.*${w}*,body.ilike.*${w}*)`)];
  try {
    // 끝까지 읽는다: 앞부분만 받으면 뒤 조직에 거짓 '찾아봤지만 없음'이 붙는다.
    const rows = await readAll(mine.rt, `/rest/v1/app_bargaining_clauses?workspace_id=eq.${enc(mine.workspaceId)}&and=${enc('(' + and.join(',') + ')')}&${PIECE_SELECT}&order=case_file_id.asc,seq.asc`);
    if (!live(mine)) return;
    f.hits = rows;
  } catch (e) {
    if (!live(mine)) return;
    console.warn('agreement find failed', e);
    f.hits = null;
    notify('조항을 찾지 못했어요.', {error: true});
  }
  f.busy = false;
  paint();
}

// ───── 고치기 ─────
const nowIso = () => new Date().toISOString();
// 통째 저장(합치기·나누기·다시 나누기)이 도는 동안에는 다른 고치기를 받지 않는다(임시 줄에 저장하거나 앞뒤가 바뀌지 않게).
const busySaving = () => { if (st?.saving) notify('저장하는 중이에요.'); return !!st?.saving; };
async function patchPiece(d, p, body) {
  if (busySaving()) return;
  const mine = st, keep = {...p}, at = nowIso();
  mine.rev++;
  Object.assign(p, body, {updated_at: at});
  paint();
  const run = (async () => {
    try {
      const rows = await mine.rt.api(`/rest/v1/app_bargaining_clauses?id=eq.${enc(p.id)}&select=id`, {method: 'PATCH', prefer: 'return=representation', body: {...body, updated_at: at}});
      if (!Array.isArray(rows) || !rows.length) throw new Error('clause not found'); // 그사이 다시 나뉘어 없어진 줄
      return true;
    } catch (e) {
      console.warn('agreement clause save failed', e?.message || e);
      Object.assign(p, keep);
      if (live(mine)) paint();
      notify('저장하지 못했어요.', {error: true});
      return false;
    }
  })();
  mine.patching = run;
  if (await run && live(mine) && !mine.saving) void recount();
}
async function recount() { const mine = st; await load(mine); if (live(mine)) paint(); }
// 다른 기기에서 고친 것을 덮지 않게: 통째로 갈기 직전에 서버의 줄이 화면이 읽은 줄과 같은지(id·고친 때) 본다.
async function serverSame(mine, id, pieces) {
  const now = await readAll(mine.rt, piecesPath(mine, id, 'select=id,updated_at')), ms = v => Date.parse(v || '') || 0;
  return now.length === pieces.length && now.every((r, i) => r.id === pieces[i].id && ms(r.updated_at) === ms(pieces[i].updated_at));
}
// 합치기·나누기: 문서의 조항 목록을 통째로 갈아 끼운다(사람이 고친 줄 표시를 남김). 실패하면 화면을 되돌린다.
// 기다리는 사이 목록이 새로 읽혀 문서 객체가 바뀔 수 있어, 기다린 뒤에는 늘 doc(id)로 다시 찾는다.
async function replacePieces(d, next, pickIndex) {
  if (busySaving()) return;
  const mine = st, id = d.id, keep = d.pieces, rule = d.splitRule || 1, was = st.pieceId;
  mine.rev++; mine.saving = true;
  d.pieces = next.map((p, i) => ({...p, id: 'tmp-' + i, seq: i + 1}));
  st.pieceId = d.pieces[Math.min(pickIndex, d.pieces.length - 1)]?.id || '';
  st.cut = false;
  paint();
  const undo = () => { const now = doc(id); if (now) now.pieces = keep; if (st.docId === id) st.pieceId = was; paint(); };
  try {
    if (mine.patching && !(await mine.patching)) { if (live(mine)) undo(); return; } // 앞선 한 줄 저장이 실패함(알림은 이미 떴다)
    if (!(await serverSame(mine, id, keep))) {
      if (!live(mine)) return;
      const now = doc(id); if (now) now.pieces = null;
      if (st.docId === id) st.pieceId = '';
      notify('다른 곳에서 수정한 조항이 있어 새로 불러왔어요.', {error: true});
      await loadPieces(mine, id);
      return;
    }
    await mine.rt.api('/rest/v1/rpc/app_bargaining_clauses_replace', {method: 'POST', body: {p_case_file_id: id, p_state: 'ready', p_rule: rule, p_pieces: next, p_force: true}});
    if (!live(mine)) return;
    const pick = st.docId === id && st.pieceId.startsWith('tmp-') ? Number(st.pieceId.slice(4)) : -1; // 기다리는 사이 다른 조항을 눌렀으면 그 줄
    await loadPieces(mine, id);
    if (!live(mine)) return;
    if (pick >= 0 && st.docId === id && st.pieceId.startsWith('tmp-')) st.pieceId = doc(id)?.pieces?.[pick]?.id || '';
    await recount();
  } catch (e) {
    if (!live(mine)) return;
    undo();
    notify('저장하지 못했어요.', {error: true});
  } finally { mine.saving = false; }
}
async function patchDoc(d, body, el) {
  const mine = st, id = d.id, keep = {kind: d.kind, from: d.from, to: d.to};
  const from = 'valid_from' in body ? body.valid_from || '' : d.from, to = 'valid_to' in body ? body.valid_to || '' : d.to;
  if (from && to && from > to) { notify('시작일이 끝보다 늦어요.', {error: true}); if (el) el.value = el.matches('[data-ag-from]') ? d.from : d.to; return; }
  // 유효기간을 처음 고치면 교섭 건에서 따라온 값도 함께 문서 줄에 적는다(한쪽만 적혀 다른 쪽이 비지 않게).
  const send = 'doc_kind' in body ? body : {valid_from: from || null, valid_to: to || null};
  mine.rev++;
  Object.assign(d, {kind: send.doc_kind ?? d.kind, from, to});
  paint();
  try { await mine.rt.api(`/rest/v1/app_bargaining_case_files?id=eq.${enc(d.id)}`, {method: 'PATCH', body: send}); if (live(mine)) await recount(); }
  catch (e) { if (!live(mine)) return; Object.assign(doc(id) || d, keep); paint(); notify('저장하지 못했어요.', {error: true}); }
}
async function resplit(d, anchor) {
  if (busySaving()) return;
  const mine = st, id = d.id;
  const edited = (d.pieces || []).some(p => p.edited_by_user);
  if (edited && !(await askConfirm(anchor, {text: '수정한 조항이 있어요. 다시 나누면 수정한 것이 사라져요.', ok: '다시 나누기', danger: true}))) return;
  if (!live(mine) || busySaving()) return;
  mine.saving = true;
  const wipe = () => { const now = doc(id); if (now) now.pieces = null; if (st.docId === id) { st.pieceId = ''; st.cut = false; } };
  wipe(); paint();
  try {
    await mine.patching;
    // 서버가 못 읽었으면 있던 조항은 그대로다 — 아래에서 다시 읽어 보인다.
    try { await splitOnServer(mine, id, edited); }
    catch (e) { if (live(mine)) notify('다시 나누지 못했어요.', {error: true}); }
    if (!live(mine)) return;
    await load(mine);
    if (!live(mine)) return;
    wipe();
    await loadPieces(mine, id);
  } finally { mine.saving = false; }
}

// ───── 올리기 ─────
function closeSheet() { const s = document.querySelector('#agSheet'); if (s) { s.hidden = true; s.innerHTML = ''; } }
function openSheet() {
  const s = document.querySelector('#agSheet'), y = Number(today().slice(0, 4));
  const orgs = st.orgs.map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('');
  const kinds = M.DOC_KINDS.map(([k, n]) => `<option value="${k}">${esc(word(n))}</option>`).join('');
  s.innerHTML = `<form class="ag-sheet-card" data-ag-upload-form><div class="ag-lhead"><b>${esc(word('합의서 업로드'))}</b><span class="ag-grow"></span><button type="button" class="icon-btn" data-ag-sheet-close aria-label="닫기">×</button></div>`
    + '<dl class="ag-props"><dt>파일</dt><dd><input type="file" name="file" required aria-label="파일" accept=".hwp,.hwpx,.pdf,.doc,.docx"></dd>'
    + `<dt>조직</dt><dd><select class="ag-field" name="org" required aria-label="조직">${orgs}</select></dd><dt>종류</dt><dd><select class="ag-field" name="kind" aria-label="종류">${kinds}</select></dd>`
    + `<dt>연도</dt><dd><input class="ag-field ag-year" name="year" inputmode="numeric" pattern="20[0-9]{2}" maxlength="4" required value="${y}" aria-label="연도"></dd>`
    + '<dt>유효기간</dt><dd class="ag-range"><input type="date" class="ag-field" name="from" aria-label="유효기간 시작일"><span aria-hidden="true">~</span><input type="date" class="ag-field" name="to" aria-label="유효기간 끝일"></dd></dl>'
    + '<div class="ag-sheet-foot"><span class="ag-meta" data-ag-sheet-msg role="status"></span><button type="submit" class="row-act" data-ag-sheet-save>업로드</button></div></form>';
  s.hidden = false;
  s.querySelector('[name=file]').focus();
}
// 올리기: 맞는 교섭 건(조직·연도·구분)이 없으면 '체결' 건 한 줄을 함께 만든다 → 기존 자료실 올리기 길(교섭 건 파일 '합의서') → 종류·유효기간 적기 → 조항 나누기(뒤에서).
async function saveUpload(form) {
  const mine = st, msg = form.querySelector('[data-ag-sheet-msg]'), btn = form.querySelector('[data-ag-sheet-save]');
  const file = form.elements.file.files?.[0], orgId = form.elements.org.value, kind = form.elements.kind.value, year = Number(form.elements.year.value);
  const from = form.elements.from.value || '', to = form.elements.to.value || '';
  const say = (t, error = false) => { msg.textContent = t; msg.classList.toggle('ag-warn', !!error); };
  if (!file || !orgId || !(year >= 2000 && year <= 2100)) { say('파일·조직·연도를 확인해 주세요.', true); return; }
  if (from && to && from > to) { say('시작일이 끝보다 늦어요.', true); return; }
  btn.disabled = true; say('업로드 중…');
  try {
    const caseKind = M.caseKindFor(kind);
    let c = (mine.cases || []).find(x => x.organization_id === orgId && Number(x.year) === year && x.kind === caseKind);
    if (!c) {
      const rows = await mine.rt.api('/rest/v1/app_bargaining_cases?select=id,organization_id,year,kind,title,status,valid_from,valid_to,folder_id', {method: 'POST', prefer: 'return=representation',
        body: {workspace_id: mine.workspaceId, organization_id: orgId, year, kind: caseKind, title: defaultTitle(year, caseKind), status: 'concluded', valid_from: from || null, valid_to: to || null}});
      c = Array.isArray(rows) ? rows[0] : rows;
      if (!c?.id) throw new Error('교섭 건을 만들지 못했어요.');
      mine.cases = [...(mine.cases || []), {...c, app_bargaining_case_files: []}]; // 뒤에서 실패해 다시 눌러도 교섭 건을 또 만들지 않게
    }
    const box = {...c, files: (c.app_bargaining_case_files || []).map(f => ({id: f.id, document_id: f.document_id, file_kind: f.file_kind}))};
    const had = new Set(box.files.map(f => f.id));
    let failed = '';
    // 파일은 올라갔는데 종류 저장만 실패한 뒤 다시 누른 것이면 그 파일 줄을 이어 쓴다(같은 파일을 두 번 올리지 않게).
    let made = form.agMade?.file === file && form.agMade.caseId === c.id ? form.agMade : null;
    if (!made) {
      const {uploadFiles} = await import('./bargaining-files.js');
      await uploadFiles({rt: mine.rt, workspaceId: mine.workspaceId, orgId, live: () => live(mine), changed() {}, setMsg: (t, error) => { if (error) failed = t; }, busy() {}}, box, 'agreement', [file]);
      const row = box.files.find(f => f.file_kind === 'agreement' && !had.has(f.id));
      if (!row) throw new Error(failed || '파일을 업로드하지 못했어요.');
      made = form.agMade = {id: row.id, file, caseId: c.id};
    }
    await mine.rt.api(`/rest/v1/app_bargaining_case_files?id=eq.${enc(made.id)}`, {method: 'PATCH', body: {doc_kind: kind, valid_from: from || null, valid_to: to || null}});
    if (!live(mine)) return;
    closeSheet();
    notify(word('합의서를 업로드했어요. 조항을 나누는 중이에요.'));
    await load(mine);
    if (!live(mine)) return;
    st.view = 'docs'; st.docId = made.id; st.pieceId = ''; paint();
    try { await splitOnServer(mine, made.id); } catch (e) { console.warn('agreement split', e?.message || e); }
    if (!live(mine)) return;
    await load(mine);
    if (live(mine)) await loadPieces(mine, made.id);
  } catch (e) {
    if (!live(mine)) return;
    btn.disabled = false;
    say((e && e.message) || '업로드하지 못했어요.', true);
  }
}

// ───── 누르기 ─────
async function onClick(e) {
  const t = e.target;
  if (t.closest('[data-ag-close]')) { closeAgreements(); return; }
  if (!st) return;
  if (t.closest('[data-ag-sheet-close]')) { closeSheet(); return; }
  if (t.closest('[data-ag-upload]')) { openSheet(); return; }
  const v = t.closest('[data-ag-view]');
  if (v) { st.view = v.dataset.agView; st.cut = false; paint(); return; }
  if (t.closest('[data-ag-back]')) { back(); return; }
  const g = t.closest('[data-ag-group]');
  if (g) { st.group = g.dataset.agGroup; paint(); return; }
  const o = t.closest('[data-ag-open]');
  if (o) { openDoc(o.dataset.agOpen); return; }
  const po = t.closest('[data-ag-piece-open]');
  if (po) { st.pieceId = po.dataset.agPieceOpen; st.cut = false; paint(); return; }
  const go = t.closest('[data-ag-goto]');
  if (go) { openDoc(go.dataset.agGoto, go.dataset.agGotoPiece); return; }
  const tp = t.closest('[data-ag-topic]');
  if (tp) { st.find.topic = st.find.topic === tp.dataset.agTopic ? '' : tp.dataset.agTopic; void runFind(); return; }
  const sc = t.closest('[data-ag-scope]');
  if (sc) { st.find.scope = sc.dataset.agScope; paint(); return; }
  const d = doc(st.docId), p = d?.pieces?.find(x => x.id === st.pieceId) || null;
  const rs = t.closest('[data-ag-resplit]');
  if (rs && d) { await resplit(d, rs); return; }
  if (!d || !p) return;
  const i = d.pieces.indexOf(p);
  if (t.closest('[data-ag-ok]')) { await patchPiece(d, p, {flag: 'ok', flag_reason: null, edited_by_user: true}); return; }
  const un = t.closest('[data-ag-untag]');
  if (un) { const next = M.toggleTopic(p.topics || [], un.dataset.agUntag); if (next) await patchPiece(d, p, {topics: next, topics_by: 'user', edited_by_user: true}); return; }
  if (t.closest('[data-ag-merge]')) {
    const next = M.mergeWithPrev(d.pieces, i);
    if (!next) { notify('합치면 한 조항이 너무 길어져요.', {error: true}); return; }
    await replacePieces(d, next, i - 1); return;
  }
  if (t.closest('[data-ag-split]')) { st.cut = !st.cut; paint(); return; }
  const cut = t.closest('[data-ag-cut-at]');
  if (cut) { const next = M.splitPiece(d.pieces, i, Number(cut.dataset.agCutAt)); if (next) await replacePieces(d, next, i + 1); }
}
function openDoc(id, pieceId = '') {
  const d = doc(id);
  if (!d) return;
  st.view = 'docs'; st.docId = id; st.pieceId = pieceId; st.cut = false;
  paint();
  if (d.pieces === null) void loadPieces(st, id);
}
async function onChange(e) {
  if (!st) return;
  const el = e.target;
  if (el.matches('[data-ag-kind]')) { const d = doc(el.dataset.agKind); if (d && el.value) await patchDoc(d, {doc_kind: el.value}); return; }
  if (el.matches('[data-ag-from],[data-ag-to]')) { const d = doc(el.dataset.agFrom || el.dataset.agTo); if (d) await patchDoc(d, el.matches('[data-ag-from]') ? {valid_from: el.value} : {valid_to: el.value}, el); return; }
  if (el.matches('[data-ag-tag]') && el.value) {
    const d = doc(st.docId), p = d?.pieces?.find(x => x.id === st.pieceId);
    const next = p && M.toggleTopic(p.topics || [], el.value);
    if (next) await patchPiece(d, p, {topics: next, topics_by: 'user', edited_by_user: true});
  }
}
