// ORGNOW ④ (요청 4511): 조직 상세 맨 위 '지금' 문단 #wdNow의 유일한 renderer(한 칸 한 renderer, AGENTS.md 5절).
// 설계 docs/design/org-now-summary.md 2-3~2-5절, 고른 안 docs/design/approved/org-now.md, 눌러 본 시안 docs/design/mockups/org-now/.
// 순서(열 때 한 번에 최종 모양): 조직 상세가 읽는 값과 함께 저장된 문단 행을 읽어 와(readNowRow) 첫 그리기에 바로 그린다 →
//   그 뒤 재료 지문을 계산해 저장된 것과 다르고 오늘 6번 안쪽이면 서버 AI(org_now)에 부탁 → 답이 오면 같은 자리에서 글만 바꾼다(머리 오른쪽 '정리 중' 자리는 늘 잡혀 있음).
// 저장은 서버 행 하나뿐(기기 저장 없음). 화면은 조직 id만 보낸다. 공유받은 조직 상세는 이 화면을 쓰지 않는다(서버 함수가 이 표를 열지 않음).
// ORGNOW-수정(요청 4608, 설계 3절): 머리 끝 ✎로 문단을 직접 더하기·수정·삭제한다. 내 글은 AI 칸과 따로(now_edited) 저장해 AI가 덮지 않고,
//   AI가 그 뒤 새로 정리하면 머리 오른쪽에 '새 정리 있음' → 누르면 새 정리와 [그대로]/[바꾸기]. 쓰기는 내 로그인(owner RLS)으로 새 칸 3개만.
import {callAiAssist} from './basket-ai-summary.js';
import {aiOn} from './ai-on.mjs';
import {emptyHtml} from './wait-state.js';
import {notify} from './small-notice.js';
import {createInlineEditBack} from './edit-back-inline.js';
import {fullApp} from './my-features.js';
import {kstDay} from './feed-model.mjs';
import {word} from './brand/brand.mjs';
import {chevHtml} from './fold-chevron.mjs'; // 접기 표시는 공용 꺾쇠 하나(UI-접기꺾쇠)
import {
  ORG_NOW_QUIET_MS, ORG_NOW_MAX_UPDATES, ORG_NOW_MAX_LINKED, ORG_NOW_MAX_PROMISES, ORG_NOW_IN_CHUNK,
  orgNowKey, keyInput, keepUpdates, keepLinks, keepDispute, isUuid, readSaved, fromServer, askPlan, isPast, md, mdRange, madeLabel, numberer, countToday,
  ORG_NOW_MINE_MAX, cleanMine, readMine, hasNewDraft, editedLabel,
} from './org-now-model.mjs';

const BRIEFS = '/rest/v1/app_org_key_people_briefs';
const NOW_COLS = 'organization_id,now_text,now_parts,now_evidence,now_key,now_at,now_day,now_count';
const MINE_COLS = 'now_edited,now_edited_at,now_edited_seen';
const enc = encodeURIComponent;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;'}[c]));

const WHY = {
  daily_limit: '오늘 정리할 수 있는 횟수를 다 썼어요. 저장된 문단은 그대로예요.',
  ai_busy: '지금은 AI가 바빠요. 다음에 열 때 다시 정리해요.',
  ai_timeout: '정리가 오래 걸려 멈췄어요. 다음에 열 때 다시 정리해요.',
  offline: '인터넷 연결을 확인해 주세요.',
  not_ready: '아직 준비 중이에요.',
};
const whyOf = code => WHY[code] || '다시 정리하지 못했어요. 다음에 열 때 다시 시도해요.';

let ui = null; // {host, orgId, workspaceId, canEdit, rt, row, saved, facts, phase, failCode, showWhy, open, run, sig, timer, today, editing, busyMine, mineErr, showNew, noMine, ...callbacks}

// ───────────── 읽기 ─────────────
// 저장된 문단 행(조직 상세가 읽는 값과 같은 묶음에서 부른다). 실패하면 null이 아니라 {error:true}로 알려 '정리 못 함'을 그릴 수 있게 한다.
// 내 글 칸(20261217100000)이 아직 운영 DB에 없으면(화면이 DB 적용보다 먼저 배포된 사이) 칸 없이 한 번 더 읽고 ✎를 그리지 않는다(noMine).
// 지울 때: 20261217100000_org_now_edited 적용을 확인한 뒤 이 두 번째 읽기와 noMine을 걷어 낸다(PR 본문 '지울 때').
export async function readNowRow(rt, orgId) {
  const one = rows => (Array.isArray(rows) ? rows.find(x => String(x?.organization_id).toLowerCase() === String(orgId).toLowerCase()) : null) || null;
  const get = cols => rt.api(`${BRIEFS}?organization_id=eq.${enc(orgId)}&select=${cols}&limit=1`, {singleFlight: false});
  try { return {row: one(await get(`${NOW_COLS},${MINE_COLS}`))}; } catch (e) {
    if (e?.status !== 400) return {row: null, error: true};
  }
  try { return {row: one(await get(NOW_COLS)), noMine: true}; } catch { return {row: null, error: true, noMine: true}; }
}

// 재료(서버 runOrgNow와 같은 길·같은 상한, 내 로그인 owner RLS). 하나라도 못 읽으면 complete=false(지문을 믿을 수 없다).
async function readFacts({rt, workspaceId: ws, orgId: org, saved, today}) {
  let complete = true;
  const soft = async path => { try { const r = await rt.api(path, {singleFlight: false}); if (Array.isArray(r)) return r; } catch { /* 아래 */ } complete = false; return []; };
  const [upd, lnk, stg, ledgerOrgs] = await Promise.all([
    soft(`/rest/v1/app_suborganization_updates?organization_id=eq.${org}&select=id,organization_id,occurred_at,end_day,raw_text,one_line,created_at,updated_at&order=occurred_at.desc,id.desc&limit=${ORG_NOW_MAX_UPDATES}`),
    soft(`/rest/v1/app_record_links?workspace_id=eq.${ws}&organization_id=eq.${org}&status=eq.confirmed&note_id=not.is.null&note.workspace_id=eq.${ws}&note.kind=in.(basket,note)&select=id,workspace_id,organization_id,note_id,summary,created_at,note:app_notes!inner(id,workspace_id,kind,occurred_at,updated_at,raw_text)&order=created_at.desc,id.desc&limit=${ORG_NOW_MAX_LINKED}`),
    soft(`/rest/v1/app_suborganization_dispute_stages?organization_id=eq.${org}&select=id,organization_id,stage_name,stage_date,created_at&order=stage_date.desc,created_at.desc,id.desc&limit=1`),
    soft(`/rest/v1/app_ledger_organizations?workspace_id=eq.${ws}&suborganization_id=eq.${org}&status=eq.active&select=id,suborganization_id&limit=20`),
  ]);
  const promises = [];
  const lids = ledgerOrgs.filter(o => isUuid(o?.id) && String(o.suborganization_id).toLowerCase() === String(org).toLowerCase()).map(o => String(o.id).toLowerCase());
  if (lids.length) {
    const recIds = [...new Set((await soft(`/rest/v1/app_ledger_links?workspace_id=eq.${ws}&target_organization_id=in.(${lids.join(',')})&select=record_id&limit=500`))
      .map(r => r?.record_id).filter(isUuid).map(i => i.toLowerCase()))];
    for (let i = 0; i < recIds.length && promises.length < ORG_NOW_MAX_PROMISES; i += ORG_NOW_IN_CHUNK) {
      const rows = await soft(`/rest/v1/app_ledger_records?workspace_id=eq.${ws}&id=in.(${recIds.slice(i, i + ORG_NOW_IN_CHUNK).join(',')})&kind=eq.commitment&commitment_status=eq.waiting&validity=in.(current,needs_check)&select=id,workspace_id,title,counterparty,follow_up_on,updated_at&order=updated_at.desc&limit=${ORG_NOW_MAX_PROMISES}`);
      for (const r of rows) if (isUuid(r?.id) && String(r.workspace_id).toLowerCase() === String(ws).toLowerCase() && typeof r.title === 'string' && promises.length < ORG_NOW_MAX_PROMISES) promises.push(r);
    }
  }
  const updates = keepUpdates(upd, org), links = keepLinks(lnk, ws, org), dispute = keepDispute(stg, org);
  const key = orgNowKey(keyInput({updates, links, promises, dispute, saved: {now_parts: saved?.parts}, today}));
  return {complete, key, materials: updates.length + links.length + promises.length + (dispute ? 1 : 0)};
}

// 이슈 4877번: 문단을 수정하는 중 뒤로가기는 수정 칸만 닫는다(조직 창은 그대로).
const editBack = createInlineEditBack({editing: () => !!ui?.editing, dirty: () => nowDirty(), busy: () => !!ui?.busyMine, end: () => endEdit()});

// ───────────── 그리기 ─────────────
export function paintNow(opts) {
  const host = opts?.host;
  if (!host || !opts.orgId || !opts.rt?.api) return;
  const same = !!ui && ui.host === host && ui.orgId === opts.orgId && (ui.nowSrc === opts.now || nowDirty()); // 쓰던 중이면 뒤에서 온 다시 읽기가 칸을 지우지 않는다
  if (same) {
    // 같은 읽기(같은 열기)에서 다시 그릴 때는 진행 중인 부탁·기다리는 시간·펼침을 그대로 두고 값만 새로 받는다.
    const {sig, now, ...rest} = opts;
    Object.assign(ui, rest, {today: kstDay()});
    paint();
    return;
  }
  window.clearTimeout(ui?.timer);
  const row = opts.now?.row ?? null;
  ui = {none: false, open: false, phase: 'idle', failCode: '', showWhy: false, facts: null, timer: 0, row, saved: readSaved(row), editing: false, busyMine: false, mineErr: '', showNew: false,
    ...opts, noMine: !!opts.now?.noMine, run: (ui?.run || 0) + 1, today: kstDay(), sig: opts.sig ?? '', nowSrc: opts.now};
  if (opts.now?.error) ui.phase = 'failed';
  bind(host);
  paint();
  void settle(ui.run);
}
export function clearNow() { window.clearTimeout(ui?.timer); if (ui) { ui.host.replaceChildren(); ui.host.hidden = true; delete ui.host.dataset.nowState; } ui = null; editBack.sync(); }

// 쓰던 글이 처음 넣어 준 글과 다른가(조직 상세가 떠나기 전 확인에 쓴다).
export function nowDirty() { const input = ui?.editing && ui.host.querySelector('[data-now-input]'); return !!input && input.value !== ui.editStart; }

const mineOf = () => ui.noMine ? null : readMine(ui.row);
const mayEdit = () => !!ui.canEdit && !ui.noMine;

function headHtml() {
  const mine = mineOf();
  const made = mine ? editedLabel(dayOfIso(mine.at)) : ui.saved ? madeLabel(dayOfIso(ui.saved.at)) : '';
  let busy = '<span class="wd-now-busy" data-now-busy role="status"></span>';
  if (ui.phase === 'asking') busy = '<span class="wd-now-busy" data-now-busy role="status">정리 중</span>';
  else if (mine && hasNewDraft(ui.row) && !ui.editing) busy = `<span role="button" tabindex="0" class="wd-now-busy wd-now-err" data-now-busy data-now-new aria-expanded="${ui.showNew}">새 정리 있음</span>`;
  else if (ui.phase === 'failed' && ui.saved && !mine) busy = `<span role="button" tabindex="0" class="wd-now-busy wd-now-err" data-now-busy data-now-why aria-expanded="${ui.showWhy}">다시 정리 못 함</span>`;
  // ✎(테두리 없는 아이콘 단추): 내 작업공간 조직을 고칠 수 있을 때만. 고치는 중에는 자리만 남긴다(머리 높이·폭 그대로).
  // 머리 줄 안 작은 글자 단추라 번호·'다시 정리 못 함'과 같이 role=button 글자로 둔다(단추 6가지 모양을 쓰면 32px로 머리 높이가 커진다).
  const pen = mayEdit() ? `<span role="button" tabindex="0" class="wd-now-pen" data-now-edit aria-label="지금 문단 수정" title="수정"${ui.editing ? ' aria-disabled="true"' : ''}><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M10.5 2.5l3 3-8 8h-3v-3z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg></span>` : '';
  return `<div class="wd-now-head" data-now-head><span class="wd-now-k">지금</span>${made ? `<span class="wd-now-at">${esc(made)}</span>` : ''}${busy}${pen}</div>`;
}

// 고치는 칸: 조직 기록 고치기와 같은 부품 모양(wd-up-editor, 자동 높이·Ctrl+Enter 저장). 처음 글은 내 글, 없으면 AI 글.
function editorHtml() {
  const mine = mineOf();
  return `<form class="wd-up-editor wd-now-editor" data-enter-save data-now-form><textarea data-autogrow data-now-input rows="3" maxlength="${ORG_NOW_MINE_MAX}" aria-label="지금 문단 수정" aria-keyshortcuts="Control+Enter" title="Enter는 줄바꿈, Ctrl+Enter로 저장"></textarea>`
    + `<p class="status${ui.mineErr ? ' error' : ''}" data-now-edit-state role="status" aria-live="polite">${esc(ui.mineErr)}</p>`
    + `<div class="wd-up-edit-actions">${mine ? '<button type="button" class="ghost wd-now-del" data-now-del>삭제</button>' : ''}<button type="button" class="ghost" data-now-cancel>취소</button><button type="submit" class="primary" data-now-save>저장</button></div></form>`;
}
function mineBody(mine) {
  let html = `<p class="wd-now-state wd-now-mine" data-now-mine>${esc(mine.text)}</p>`;
  if (ui.mineErr) html += `<p class="wd-now-why" data-now-mine-err role="status">${esc(ui.mineErr)}</p>`;
  if (ui.showNew && ui.saved && hasNewDraft(ui.row)) {
    html += `<div class="wd-now-new" data-now-new-box><div class="wd-now-sub">새 정리</div>${savedBody()}`
      + `<div class="wd-up-edit-actions wd-now-acts"><button type="button" class="ghost" data-now-keep>그대로</button><button type="button" class="secondary" data-now-take>바꾸기</button></div></div>`;
  }
  return html;
}

function refsHtml(evIdx, num) {
  const out = [];
  let ledger = false, numbered = false;
  for (const i of evIdx) {
    const e = ui.saved.evidence[i];
    if (!e) continue;
    if (e.kind === 'ledger') { ledger = true; continue; }
    if (e.kind === 'dispute' || !ui.canOpen?.(e.kind, e.id)) continue;
    numbered = true;
    const n = num(i);
    out.push(`<span role="button" tabindex="0" class="wd-now-ref" data-now-ref="${i}" aria-label="근거 ${n} 기록 열기">${n}</span>`);
  }
  if (ledger && !numbered) out.push('<span class="wd-now-ledger">원장</span>');
  return out.join('');
}

// 안 끝난 약속 줄: 근거가 원장 약속이면 누르면 약속 이력 한 장(요청 4696번, 잊지 말기 '지난 약속' 줄과 같은 창). 아니면 글.
function promiseHtml(p) {
  const id = p.ev.map(i => ui.saved.evidence[i]).find(e => e?.kind === 'ledger')?.id;
  return id && fullApp(ui.rt) ? `<span role="button" tabindex="0" class="wd-now-promise" data-now-promise="${esc(id)}" aria-haspopup="dialog">${esc(p.text)}</span>` : esc(p.text);
}
async function openPromise(el) {
  const id = el.dataset.nowPromise, host = ui.host;
  try { (await import('./promise-history.js')).openPromiseHistory({id, title: el.textContent, trigger: el, rt: ui.rt, refocus: () => host.querySelector(`[data-now-promise="${CSS.escape(id)}"]`)}); }
  catch { notify('약속 이력을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); }
}
function savedBody() {
  const s = ui.saved, num = numberer();
  const stateHtml = `<p class="wd-now-state" data-now-state>${esc(s.state.text)}${refsHtml(s.state.ev, num)}</p>`;
  if (!s.next.length && !s.promises.length) return stateHtml;
  const nextRows = s.next.map(n => `<li${isPast(n.end, ui.today) ? ' class="wd-now-past"' : ''}><span class="wd-now-d">${esc(mdRange(n.day, n.end))}</span><span>${esc(n.text)}${refsHtml(n.ev, num)}</span></li>`).join('');
  const proRows = s.promises.map(p => `<li><span class="wd-now-d">${esc(p.due ? md(p.due) : '')}</span><span>${promiseHtml(p)}${refsHtml(p.ev, num)}</span></li>`).join('');
  const sum = `다음 일정 ${s.next.length} · 약속 ${s.promises.length}`;
  return stateHtml + `<details class="wd-now-more" data-now-more${ui.open ? ' open' : ''}><summary>${sum}${chevHtml()}</summary>`
    + (s.next.length ? `<div class="wd-now-sub">다음 일정</div><ul class="wd-now-rows" data-now-next>${nextRows}</ul>` : '')
    + (s.promises.length ? `<div class="wd-now-sub">안 끝난 약속</div><ul class="wd-now-rows" data-now-promises>${proRows}</ul>` : '')
    + '</details>';
}

function paint() {
  if (!ui) return;
  editBack.sync();
  const {host, saved, facts, phase} = ui;
  // 고치는 중에는 쓰던 글을 지우지 않도록 머리만 새로 그린다(뒤에서 AI 답이 와도 칸은 그대로).
  const form = ui.editing && host.querySelector('[data-now-form]');
  if (form) {
    host.querySelector('[data-now-head]')?.replaceWith(htmlNode(word(headHtml())));
    const st = form.querySelector('[data-now-edit-state]');
    if (st) { st.textContent = ui.mineErr; st.classList.toggle('error', !!ui.mineErr); }
    form.querySelectorAll('button').forEach(b => { b.disabled = ui.busyMine; });
    return;
  }
  const mine = mineOf();
  const nothing = ui.none || !!(facts && facts.complete && !facts.materials); // 정리할 재료 없음(화면이 셈 또는 서버 답)
  let body;
  if (ui.editing) body = editorHtml();
  else if (mine) body = mineBody(mine);
  else if (saved) body = savedBody() + (ui.phase === 'failed' && ui.showWhy ? `<p class="wd-now-why" data-now-why-text>${esc(whyOf(ui.failCode))}</p>` : '');
  else if (!aiOn(ui.rt)) body = emptyHtml('없음', {attrs: 'data-now-empty'});
  else if (phase === 'failed') body = '<p class="wd-now-empty wd-now-fixed" data-now-failed>지금은 정리하지 못했어요.</p>';
  else if (nothing) body = '<p class="wd-now-empty wd-now-fixed" data-now-empty>기록이 쌓이면 지금 상태를 정리해 보여 줘요.</p>';
  else body = '<div class="wd-now-skel wd-now-fixed" data-now-skel aria-hidden="true"><i></i><i></i></div>';
  host.dataset.nowState = ui.editing ? 'editing' : mine ? 'mine' : saved ? 'saved' : !aiOn(ui.rt) ? 'empty' : phase === 'failed' ? 'failed' : nothing ? 'empty' : 'making';
  host.innerHTML = word(headHtml() + body);
  host.hidden = false;
  if (ui.editing) {
    const input = host.querySelector('[data-now-input]');
    input.value = mine ? mine.text : saved ? saved.text : '';
    ui.editStart = input.value;
    input.dispatchEvent(new Event('input', {bubbles: true})); // 자동 높이
    input.focus({preventScroll: true});
  }
}
const htmlNode = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild; };

// ───────────── 재료 읽고 부탁하기 ─────────────
async function settle(run) {
  if (!ui || ui.run !== run) return;
  const facts = await readFacts(ui).catch(() => ({complete: false, key: '', materials: 0}));
  if (!ui || ui.run !== run) return;
  await decide(run, facts);
}

// 지문을 보고 부탁할지 정한다(처음 열 때·기록이 바뀐 뒤 조용해졌을 때 같은 길).
async function decide(run, facts) {
  ui.facts = facts; ui.none = false;
  if (!aiOn(ui.rt)) { ui.phase = 'idle'; paint(); return; } // AI가 꺼진 계정(이슈 5071): 저장된 글·내 글만 보인다
  const plan = askPlan({saved: ui.saved, key: facts.key, complete: facts.complete, materials: facts.materials, today: ui.today, row: ui.row});
  if (ui.canEdit && plan !== 'none') { await ask(run); return; }
  // 부탁하지 않는 경우: 저장된 문단이 있으면 그대로. 없는데 기록은 있으면(덜 읽음·오늘 횟수 다 씀·읽기용) 실패 한 줄, 기록이 아예 없으면 '기록 없음' 한 줄.
  if (!ui.saved && (!facts.complete || facts.materials)) ui.phase = 'failed';
  else if (ui.phase === 'asking') ui.phase = 'idle';
  paint();
}

async function ask(run) {
  if (!ui || ui.run !== run) return;
  ui.phase = 'asking'; ui.showWhy = false;
  paint();
  const {rt, orgId} = ui;
  const r = await callAiAssist({kind: 'org_now', organization_id: orgId}, {rt}).catch(() => ({ok: false, code: 'internal_error'}));
  if (!ui || ui.run !== run || ui.orgId !== orgId) return;
  if (!r?.ok) { ui.phase = 'failed'; ui.failCode = r?.code || ''; paint(); return; }
  const d = r.data || {};
  ui.phase = 'idle'; ui.failCode = '';
  if (d.empty) {
    ui.saved = null; ui.row = ui.row && readMine(ui.row) ? {...ui.row, now_text: null, now_at: null} : null;
    // 서버가 '정리할 재료가 없다'고 답함(기록이 모두 60일보다 오래됨 등). 화면이 센 기록 수는 기간을 거르지 않아 0이 아닐 수 있으므로
    // 답을 따라 끝난 모양으로 둔다 — 안 그러면 문단도 실패도 아닌 채 회색 줄(만드는 중)이 영원히 남는다. 서버가 덜 읽은 답이면 '정리하지 못함'.
    if (d.partial) ui.phase = 'failed'; else ui.none = true;
  } else {
    const next = fromServer(d);
    if (!next && !ui.saved) ui.phase = 'failed'; // 읽을 수 없는 답도 기다림으로 남기지 않는다
    if (next) ui.saved = next;
    // 새 AI 정리 시각(now_at)도 행에 맞춰 둔다 — 내 글이 있으면 이 시각으로 '새 정리 있음'을 판정한다.
    if (next) ui.row = {...(ui.row || {}), organization_id: orgId, now_text: d.text, now_at: typeof d.at === 'string' ? d.at : ui.row?.now_at ?? null};
    if (!d.cached && next) ui.row = {...ui.row, now_day: ui.today, now_count: countToday(ui.row, ui.today) + 1};
  }
  paint();
}
const dayOfIso = iso => iso ? kstDay(iso) : '';

// 기록이 바뀌면(저장·고침·지움·연결) 조직 상세가 열린 채로 마지막 변화 뒤 3초 조용할 때 한 번 다시 본다.
// 부르는 쪽(workplace-detail)은 기록 목록이 다시 그려질 때마다 지금의 '기록 서명'을 넘긴다. 서명이 처음 그릴 때와 같으면 아무것도 하지 않는다.
export function nowRecordsTouched(orgId, sig) {
  if (!ui || ui.orgId !== orgId) return;
  if (ui.sig === '' || ui.sig == null) { ui.sig = sig; return; }
  if (ui.sig === sig) return;
  ui.sig = sig;
  window.clearTimeout(ui.timer);
  const run = ui.run;
  ui.timer = window.setTimeout(async () => {
    if (!ui || ui.run !== run) return;
    ui.timer = 0;
    ui.today = kstDay();
    const facts = await readFacts(ui).catch(() => ({complete: false, key: '', materials: 0}));
    if (!ui || ui.run !== run) return;
    await decide(run, facts);
  }, ORG_NOW_QUIET_MS);
}
export const nowQuietMs = () => ORG_NOW_QUIET_MS;

// ───────────── 누르기 ─────────────
function bind(host) {
  if (host.dataset.nowBound) return;
  host.dataset.nowBound = '1';
  host.addEventListener('click', e => {
    if (!ui) return;
    const ref = e.target.closest?.('[data-now-ref]');
    if (ref) {
      const ev = ui.saved?.evidence?.[Number(ref.dataset.nowRef)];
      if (ev) ui.openEvidence?.(ev.kind, ev.id, ref);
      return;
    }
    const promise = e.target.closest?.('[data-now-promise]');
    if (promise) { void openPromise(promise); return; }
    if (e.target.closest?.('[data-now-why]')) { ui.showWhy = !ui.showWhy; paint(); host.querySelector('[data-now-why]')?.focus({preventScroll: true}); return; }
    if (e.target.closest?.('[data-now-new]')) { ui.showNew = !ui.showNew; paint(); host.querySelector('[data-now-new]')?.focus({preventScroll: true}); return; }
    if (e.target.closest?.('[data-now-edit]')) { if (mayEdit() && !ui.editing) { ui.editing = true; ui.mineErr = ''; ui.showNew = false; paint(); } return; }
    if (e.target.closest?.('[data-now-cancel]')) { endEdit(); return; }
    if (e.target.closest?.('[data-now-del]')) { void writeMine(null); return; }
    if (e.target.closest?.('[data-now-take]')) { void writeMine(null); return; }
    if (e.target.closest?.('[data-now-keep]')) { void keepMine(); return; }
  });
  host.addEventListener('submit', e => {
    if (!ui || !e.target?.matches?.('[data-now-form]')) return;
    e.preventDefault();
    const c = cleanMine(e.target.querySelector('[data-now-input]')?.value);
    if (c.tooLong) { ui.mineErr = `${ORG_NOW_MINE_MAX}자까지 쓸 수 있어요.`; paint(); return; }
    if (c.empty) { if (mineOf()) void writeMine(null); else endEdit(); return; }
    void writeMine(c.text);
  });
  host.addEventListener('keydown', e => {
    if (e.key === 'Escape' && ui?.editing && e.target?.matches?.('[data-now-input]')) { e.preventDefault(); e.stopPropagation(); endEdit(); }
  });
  // 글자 단추(번호·'다시 정리 못 함')는 줄 안 작은 글자라 단추 6가지 모양을 쓰지 않고 role=button 글자로 둔다 — Enter·Space로도 눌린다.
  host.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('[role="button"][data-now-ref], [role="button"][data-now-promise], [role="button"][data-now-why], [role="button"][data-now-new], [role="button"][data-now-edit]')) { e.preventDefault(); e.target.click(); }
  });
  host.addEventListener('toggle', e => {
    if (ui && e.target?.matches?.('[data-now-more]')) ui.open = e.target.open;
  }, true);
}

// ───────────── 내 글 쓰기(ORGNOW-수정) ─────────────
function endEdit() {
  if (!ui) return;
  ui.editing = false; ui.mineErr = ''; ui.busyMine = false;
  paint();
  ui.host.querySelector('[data-now-edit]')?.focus({preventScroll: true});
}
const whereRow = () => `${BRIEFS}?organization_id=eq.${enc(ui.orgId)}&workspace_id=eq.${enc(ui.workspaceId)}`;
const SELECT_BACK = `&select=${NOW_COLS},${MINE_COLS}`;

// text: 새 내 글(더하기·수정), null: 내 글 지우기([삭제]·[바꾸기] — AI 글로 돌아감).
// 내 로그인(owner RLS)으로 새 칸 3개만 쓴다. 행이 없으면 새로 넣고(day는 오늘 — '지금'만 있는 행과 같은 규칙), AI 글도 주요 인물 문장도 없는 행에서 내 글을 지우면 행을 지운다.
async function writeMine(text) {
  if (!ui || !mayEdit() || ui.busyMine) return;
  const run = ui.run;
  ui.busyMine = true; ui.mineErr = ''; paint();
  const body = text == null ? {now_edited: null, now_edited_at: null, now_edited_seen: null}
    : {now_edited: text, now_edited_at: new Date().toISOString(), now_edited_seen: typeof ui.row?.now_at === 'string' ? ui.row.now_at : null};
  let row;
  try { row = await saveRow(body, text == null); } catch { row = undefined; }
  if (!ui || ui.run !== run) return;
  ui.busyMine = false;
  if (row === undefined) { ui.mineErr = text == null ? '삭제하지 못했어요. 다시 해 주세요.' : '저장하지 못했어요. 다시 해 주세요.'; if (!ui.editing) ui.editing = text != null; paint(); return; }
  ui.row = row; ui.saved = readSaved(row) || (row ? ui.saved : null); ui.showNew = false;
  endEdit();
}
async function keepMine() {
  if (!ui || !mayEdit() || ui.busyMine || typeof ui.row?.now_at !== 'string') return;
  const run = ui.run;
  ui.busyMine = true;
  let row;
  try { row = await saveRow({now_edited_seen: ui.row.now_at}, false); } catch { row = undefined; }
  if (!ui || ui.run !== run) return;
  ui.busyMine = false;
  if (row) { ui.row = row; ui.showNew = false; ui.mineErr = ''; } else ui.mineErr = '저장하지 못했어요. 다시 해 주세요.';
  paint();
  ui.host.querySelector('[data-now-edit]')?.focus({preventScroll: true});
}
// 돌려주는 값: 저장 뒤 행(지웠으면 null). 실패면 throw.
async function saveRow(body, clearing) {
  const {rt} = ui;
  const first = rows => Array.isArray(rows) ? rows[0] || null : null;
  const patch = async () => first(await rt.api(whereRow() + SELECT_BACK, {method: 'PATCH', body, prefer: 'return=representation', singleFlight: false}));
  if (clearing) {
    // AI 글·주요 인물 문장 없이 내 글만 있던 행은 행째 지운다(셋 다 빈 행은 DB가 거절).
    const gone = first(await rt.api(`${whereRow()}&brief=is.null&now_text=is.null&select=organization_id`, {method: 'DELETE', prefer: 'return=representation', singleFlight: false}));
    if (gone) return null;
    return patch();
  }
  const got = await patch();
  if (got) return got;
  try {
    return first(await rt.api(`${BRIEFS}?${SELECT_BACK.slice(1)}`, {method: 'POST', body: {organization_id: ui.orgId, workspace_id: ui.workspaceId, day: ui.today, ...body}, prefer: 'return=representation', singleFlight: false}));
  } catch (e) {
    if (e?.status === 409) return patch(); // 그 사이 AI 정리가 행을 만들었다
    throw e;
  }
}
