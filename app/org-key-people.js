import {waitHtml, emptyHtml} from './wait-state.js';
// ORG-주요인물 화면: 담당조직 상세 맨 아래 작은 탭 [주요 인물][기본 정보][소속][이전 요약] 중 [주요 인물] 칸의 유일한 renderer.
// 칩 줄([모두][이름…][+ 인물]) → '요즘' 한 문장(조직 단위, 하루 한 번) → 열린 것(챙길 것) → 지난 기록(통화·텔레그램·회의).
// - 지정·찾을 이름(창에서는 이름만 받고, 저장된 찾을 이름은 보존)은 서버 표 app_org_key_people(20261029014700). 표가 없으면(적용 전) 조용히 '준비 중' 한 줄.
// - 기록은 기존 읽기 경로를 그대로 쓴다: feed-data.js(개인 통화함·텔레그램), contact-reads.js(통화·통화 고침·보낸 사람 — 조직끼리 나눠 씀),
//   tg-sender-data.js(그 사람들이 나온 방·날),
// - CC151-B: 이 칸은 상세 맨 아래라 화면 가까이 왔을 때 읽는다. 텔레그램은 다 받아 거르지 않고 이 조직 주요 인물이 나온 방·날과 이름이 든 소식만 읽는다.
//   todo-radar-data.js(챙길 것), 사업 보고(app_meetings 제목·내용). 고르는 규칙은 org-key-people-model.mjs.
// - 줄을 누르면 그 기록으로: 통화 KPTUCallFeed.show, 텔레그램 원문 창(tg-source-window.js), 회의 openReport, 챙길 것 정리함.
//   LEDGER-화면에서빼기(2026-11-25 사용자 결정): 원장 약속 줄은 지웠다(원장은 사용자 화면에 없는 AI용 뒤쪽 자료).
// - 칩 빼기·고치기: 칩 꾹 누르기(폰) 또는 우클릭(PC) → 칩 줄 아래 작은 메뉴.
import {readFeed, readPersonal, workspaceOf, scopeOf, LIST_DAYS, TELEGRAM_MAX, TELEGRAM_FIELDS} from './feed-data.js';
import {readTelegramAbout, mergeFeed} from './feed-about.js';
import {missingTable, kstDay, addDays} from './feed-model.mjs';
import {readSenderLinks} from './tg-sender-data.js';
import {keep, contactCalls, contactEdits, contactSenders, contactTelegramLast, withEdits} from './contact-reads.js';
import {whenNear} from './photo-queue.mjs';
import {readOpenCandidates} from './todo-radar-data.js';
import {callAiAssist} from './basket-ai-summary.js';
import {aiOn} from './ai-on.mjs';
import {openReport} from './report-open.js';
import {askConfirm, notify} from './small-notice.js';
import {freshRead} from './quick-act.js';
import {savedNamesDraft, collectRecords, collectOpen, recordPairs, senderIdsOf, needlesOf, onlyPerson, dday, shortDay, briefStale, recordTag, PEOPLE_MAX} from './org-key-people-model.mjs';
import {openCallSource, openTelegramSource} from './source-open.js';
import {word} from './brand/brand.mjs';
import {lockedLineHtml} from './locked-line.mjs';

const TABLE = '/rest/v1/app_org_key_people', BRIEFS = '/rest/v1/app_org_key_people_briefs';
const FIELDS = 'id,workspace_id,organization_id,name,match_names,sort_order,created_at';
const POOL_MS = 3 * 60 * 1000, KEY_PEOPLE_NEAR = '600px 0px';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const enc = encodeURIComponent;

let ui = null; // {host, orgId, orgName, workspaceId, canEdit, rt, people, status, brief, pick, menu, run}
let pool = null; // 기록 묶음(모든 조직 공통): {scope, at, promise}
const briefAsked = new Set(); // 이번 화면에서 '요즘'을 이미 부탁한 조직(하루 한 번 규칙은 서버 행의 day가 지킴)

// ───────────── 읽기 ─────────────
async function readPeople(rt, orgId) {
  try {
    const rows = await rt.api(`${TABLE}?organization_id=eq.${enc(orgId)}&select=${FIELDS}&order=sort_order.asc,created_at.asc,id.asc&limit=${PEOPLE_MAX}`, {singleFlight:false});
    return {status:'ready', rows:(Array.isArray(rows) ? rows : []).filter(r => r?.id && r.organization_id === orgId)};
  } catch (e) { return {status:missingTable(e) ? 'missing' : 'error', rows:[]}; }
}
async function readBrief(rt, orgId) {
  try {
    const rows = await rt.api(`${BRIEFS}?organization_id=eq.${enc(orgId)}&select=organization_id,day,brief,detail,people_ids,updated_at&limit=1`, {singleFlight:false});
    return Array.isArray(rows) && rows[0]?.organization_id === orgId ? rows[0] : null;
  } catch { return null; }
}
// 통화·텔레그램·회의·챙길 것(몇 분 동안 다시 쓰고, 하나가 실패해도 나머지는 보인다). 조직과 상관없는 것은 모든 조직이 나눠 쓰고, 텔레그램만 이 조직 사람들로 읽는다.
const peopleKey = (orgId, people) => orgId + ':' + people.map(p => `${p.id}=${needlesOf(p).join('/')}`).join(',');
function readPool(rt, orgId, people) {
  let scope = '';
  try { scope = `${scopeOf(rt)}|${peopleKey(orgId, people)}`; } catch { return Promise.resolve(null); }
  if (pool && pool.scope === scope && Date.now() - pool.at < POOL_MS) return pool.promise;
  // 표가 아직 없는 것은 '못 읽음'이 아니다(예전처럼 조용히 뺀다). 그 밖의 실패는 '일부 기록을 불러오지 못했어요'로 알린다.
  let failed = false;
  const settle = p => p.then(v => v, error => { if (!missingTable(error)) failed = true; return null; });
  const promise = (async () => {
    const ws = workspaceOf(rt), today = kstDay(), since = addDays(today, -LIST_DAYS);
    const [calls, personal, edits, tg, meetings, todos] = await Promise.all([
      settle(contactCalls(rt)), settle(keep('personal', rt, () => readPersonal(rt, today, {fields:PERSONAL_LIGHT, size:1000}))), settle(contactEdits(rt)), readTelegram(rt, people, today, settle),
      settle(keep('meetings', rt, () => rt.api(`/rest/v1/app_meetings?workspace_id=eq.${enc(ws)}&deleted_at=is.null&select=id,title,series_name,round_no,meeting_at,notes,activity_kind&order=meeting_at.desc.nullslast&limit=300`, {singleFlight:false}))),
      settle(readOpenCandidates(rt, {places:false}))]);
    const partial = failed || [calls, personal, tg.rows, meetings].some(x => x === null) || !todos?.ok;
    if (partial && pool === row) pool = null; // 못 읽은 것이 있으면 다음에 열 때 다시 읽는다
    return {calls:(calls || []).filter(r => String(r.day || r.occurred_at) >= since), personal:withEdits(personal, edits), telegram:tg.rows || [], telegramFrom:tg.from, senders:tg.senders, meetings:Array.isArray(meetings) ? meetings : [],
      todos:todos?.ok ? todos.rows : [], partial};
  })();
  const row = pool = {scope, at:Date.now(), promise};
  return promise;
}
const PERSONAL_LIGHT = 'id,workspace_id,kind,day,occurred_at,title,summary,counterpart,hidden_at';
// 이 사람들의 텔레그램: 이름표로 찾은 방·날(최근 것부터 목록에 보일 만큼)의 소식 + 제목·요약에 이름이 든 소식.
async function readTelegram(rt, people, today, settle) {
  const since = addDays(today, -LIST_DAYS), needles = [...new Set(people.flatMap(needlesOf))];
  // 남은 기록이 모두 기간 밖이면 이름표도 소식도 읽지 않는다(요청 5420으로 새 기록은 생기지 않는다).
  const last = await settle(contactTelegramLast(rt));
  if (last !== null && last < since) return {rows:[], senders:null, from:''};
  const named = settle(readTelegramAbout({needles}, rt, today));
  const list = await settle(contactSenders(rt)), ids = senderIdsOf(list, people);
  const found = list && await settle(readSenderLinks({senderIds:ids, from:since}, rt)), links = found && (last ? found.filter(l => l.day <= last) : found), senders = links && {senders:list, links};
  const [byName, byDay] = await Promise.all([named.then(rows => rows || settle(readFeed('telegram', rt, today, {fields:TELEGRAM_FIELDS, max:TELEGRAM_MAX, size:1000})).then(all => all && Object.assign(all, {all:true}))),
    links?.length ? settle(readTelegramAbout({pairs:recordPairs(links)}, rt, today)) : []]);
  if (!byName || !byDay) return {rows:byName || byDay || null, senders, from:''};
  const from = byName.all && byName.length >= TELEGRAM_MAX ? byName.at(-1).day : '';
  return {rows:mergeFeed([byName, byDay], workspaceOf(rt)), senders, from};
}
export function dropKeyPeoplePool() { pool = null; }

// ───────────── 그리기 ─────────────
export function paintKeyPeople(opts) {
  if (!opts?.host || !opts.orgId || !opts.rt?.api) return;
  const same = ui && ui.host === opts.host && ui.orgId === opts.orgId;
  ui = {people:[], status:'waiting', brief:null, pick:null, menu:null, data:null, ...(same ? {people:ui.people, status:ui.status, brief:ui.brief, pick:ui.pick, data:ui.data} : {}), ...opts, loaded:false, run:(ui?.run || 0) + 1};
  bind(ui.host);
  // 맨 아래 칸이라 화면 가까이 왔을 때 읽는다. 이미 읽은 조직을 다시 그리거나(고친 뒤) 기록을 보고 돌아온 때는 바로.
  // 읽기를 시작하기 전에는 빈 칸(waiting)이다 — 기다림(<kptu-wait>)을 미리 그려 두면 맨 위 진행 선이 끝없이 돈다.
  const run = ui.run, now = (same && ui.status !== 'waiting') || returnTo?.orgId === ui.orgId;
  const go = () => { if (ui?.run !== run) return; if (ui.status === 'waiting') { ui.status = 'loading'; paint(); } void load(run); };
  if (!now) ui.status = 'waiting';
  paint();
  if (now) go(); else whenNear(opts.host.closest('#wdMore') || opts.host, go, KEY_PEOPLE_NEAR);
}
export function clearKeyPeople() { if (ui) ui.host.replaceChildren(); ui = null; }

async function load(run) {
  if (!ui) return;
  const {rt, orgId} = ui;
  const [p, brief] = await freshRead(() => Promise.all([readPeople(rt, orgId), readBrief(rt, orgId)]), {on:/\/app_org_key_people$/});
  if (!ui || ui.run !== run) return;
  ui.status = p.status; ui.people = p.rows; ui.brief = brief;
  if (ui.pick && !ui.people.some(x => x.id === ui.pick)) ui.pick = null;
  paint();
  if (ui.status !== 'ready' || !ui.people.length) return;
  const data = await readPool(rt, orgId, ui.people).catch(() => null);
  if (!ui || ui.run !== run) return;
  ui.data = data || {calls:[], personal:[], telegram:[], senders:null, meetings:[], todos:[], partial:true};
  ui.loaded = true;
  paint();
  restorePlace();
  askBrief(run);
}
// '요즘': 오늘 것이 없거나 주요 인물이 바뀌었으면 서버 AI에 한 번 부탁한다(재료는 서버가 로그인으로 읽음). 실패하면 빈 상태 그대로.
function askBrief(run) {
  const {rt, orgId, people, brief} = ui, today = kstDay();
  if (!aiOn(rt) || !briefStale(brief, people, today) || briefAsked.has(orgId + ':' + today)) return;
  briefAsked.add(orgId + ':' + today);
  void callAiAssist({kind:'org_people_brief', organization_id:orgId}, {rt}).then(async r => {
    if (!r?.ok) return;
    const fresh = await readBrief(rt, orgId);
    if (!ui || ui.run !== run || !fresh) return;
    ui.brief = fresh; paint();
  }).catch(() => {});
}

const nameOf = id => ui.people.find(p => p.id === id)?.name || '';
const whoText = ids => (ids || []).map(nameOf).filter(Boolean).join(', ');
function setTabCount() {
  const n = ui.status === 'ready' ? ui.people.length : 0;
  const tab = document.querySelector('[data-wd-tab="people"] [data-wd-tab-count]');
  if (tab) tab.textContent = n ? String(n) : '';
}

// [+ 인물]: 사람이 있으면 칩 줄 끝 칩(okp-add), 0명이면 빈 글 옆 글자 단추(okp-link).
const addHtml = cls => `<button type="button" class="${cls}" data-okp-add>+ 인물</button>`;

function paint() {
  if (!ui) return;
  const {host, status, people, canEdit} = ui;
  setTabCount();
  if (status === 'waiting') { host.replaceChildren(); return; }
  if (status === 'loading' && !people.length) { host.innerHTML = waitHtml({rows:3}); return; }
  if (status === 'missing') { host.innerHTML = '<p class="okp-faint" data-okp-preparing>준비 중이에요.</p>'; return; }
  if (status === 'error') { host.innerHTML = '<p class="okp-faint" role="alert">주요 인물을 불러오지 못했어요. <button type="button" class="okp-link" data-okp-retry>다시 시도</button></p>'; return; }
  // ORG-주요인물칸다듬기(S60-21): 0명이면 거를 사람이 없으므로 [모두]·칩 줄 없이 '주요 인물 없음 · + 인물' 한 줄.
  if (!people.length) {
    host.innerHTML = `<div class="okp-zero">${emptyHtml('주요 인물 없음')}${canEdit ? addHtml('okp-link') : ''}</div>`;
    return;
  }
  const chips = [`<button type="button" class="ds-chip okp-chip" data-okp-pick="" aria-pressed="${!ui.pick}">모두</button>`]
    .concat(people.map(p => `<button type="button" class="ds-chip okp-chip" data-okp-pick="${esc(p.id)}" data-okp-person="${esc(p.id)}" aria-pressed="${ui.pick === p.id}" title="${esc((p.match_names || []).join(', '))}">${esc(p.name)}</button>`));
  if (canEdit && people.length < PEOPLE_MAX) chips.push(addHtml('okp-add'));
  let html = `<div class="okp-chips" role="group" aria-label="주요 인물 거르기">${chips.join('')}</div>`;
  if (ui.menu && canEdit) {
    const p = people.find(x => x.id === ui.menu);
    if (p) html += `<div class="okp-menu" role="group" aria-label="${esc(p.name)} 메뉴"><span>${esc(p.name)}</span><button type="button" class="okp-link" data-okp-edit="${esc(p.id)}">수정</button><button type="button" class="okp-link danger" data-okp-del="${esc(p.id)}">빼기</button><button type="button" class="okp-link" data-okp-menu-close>닫기</button></div>`;
  }
  html += briefHtml();
  const data = ui.data, today = kstDay();
  if (!data) { host.innerHTML = html + '<p class="okp-faint" role="status">기록을 모으는 중…</p>'; return; }
  const open = onlyPerson(collectOpen({people, todos:data.todos}), ui.pick);
  // SEC-기능PIN잠금(S67-14): 통화·텔레그램 소식을 잠갔고 아직 안 풀었으면 그 지난 기록 줄은 그리지 않고 '잠김' 한 줄만(몇 줄인지만).
  const lockOf = feature => !!window.KPTUFeatureLock?.hides?.(feature) && !!window.KPTUFeatureLock?.settings?.();
  const locked = {call: lockOf('calls'), personal: lockOf('calls'), telegram: lockOf('telegram')};
  const every = onlyPerson(collectRecords({people, calls:data.calls, personal:data.personal, telegram:data.telegram, senders:data.senders, meetings:data.meetings, since:addDays(today, -LIST_DAYS)}), ui.pick);
  const recs = every.filter(r => !locked[r.kind]), hiddenRecs = every.length - recs.length;
  const many = people.length > 1 && !ui.pick;
  html += `<h4 class="okp-h">열린 것<small>${open.length || ''}</small></h4>`;
  html += open.length ? `<ul class="okp-list">${open.map(r => `<li><button type="button" class="okp-row" data-okp-open="${esc(r.key)}"><span class="okp-tag ${r.kind}">${esc(recordTag(r))}</span><span class="okp-text">${esc(r.text)}</span>${many ? `<span class="okp-who">${esc(whoText(r.people))}</span>` : ''}<span class="okp-due${dday(r.due, today).startsWith('D+') ? ' late' : ''}">${esc(dday(r.due, today))}</span></button></li>${failHtml(r.key)}`).join('')}</ul>`
    : emptyHtml('잊지 말기 없음');
  html += `<h4 class="okp-h">지난 기록<small>${recs.length || ''}</small></h4>`;
  html += recs.length ? `<ul class="okp-list">${recs.map(r => `<li><button type="button" class="okp-row" data-okp-open="${esc(r.key)}"><span class="okp-day">${esc(shortDay(r.day, today))}</span><span class="okp-tag ${r.kind}">${esc(recordTag(r))}</span><span class="okp-text">${esc(r.text)}</span>${many ? `<span class="okp-who">${esc(whoText(r.people))}</span>` : ''}</button></li>${failHtml(r.key)}`).join('')}</ul>`
    : hiddenRecs ? '' : emptyHtml(data.telegramFrom ? '찾은 기록 없음' : '최근 120일 기록 없음');
  if (data.telegramFrom && !locked.telegram) html += `<p class="okp-faint" data-okp-cut>텔레그램은 ${esc(shortDay(data.telegramFrom, today))}부터만 봤어요</p>`;
  if (hiddenRecs) html += lockedLineHtml({features: ['calls', 'telegram'], label: '통화·텔레그램', count: hiddenRecs, cls: 'okp-faint', attrs: 'data-okp-locked'});
  if (data.partial) html += '<p class="okp-faint">일부 기록을 불러오지 못했어요.</p>';
  host.innerHTML = html;
  ui.rows = new Map([...open, ...recs].map(r => [r.key, r]));
}
window.addEventListener('kptu:feature-lock-changed', () => { if (ui?.host?.isConnected) paint(); });
const failHtml = key => failed && failed.orgId === ui.orgId && failed.key === key ? '<li class="okp-fail" role="alert">원문을 열지 못했어요.</li>' : '';
// '요즘' 줄은 늘 보인다. 문장이 없으면 빈 상태 글자. 세부(detail)는 접기.
function briefHtml() {
  if (!ui.brief?.brief && !aiOn(ui.rt)) return ''; // AI가 꺼진 계정(이슈 5071): 정리된 문장이 없으면 줄도 없다
  const b = ui.brief, text = b?.brief ? b.brief : '아직 정리된 문장이 없어요.';
  const head = `<span class="okp-brief-k">요즘</span><span class="okp-brief-t${b?.brief ? '' : ' okp-faint'}">${esc(text)}</span>`;
  return b?.detail ? `<details class="okp-brief"><summary>${head}</summary><p class="okp-brief-d">${esc(b.detail)}</p></details>` : `<p class="okp-brief">${head}</p>`;
}

// ───────────── 누르기 ─────────────
let pressTimer = 0, pressFired = false;
function bind(host) {
  if (host.dataset.okpBound) return;
  host.dataset.okpBound = '1';
  host.addEventListener('click', e => {
    const b = e.target.closest?.('button'); if (!b || !ui || ui.host !== host) return;
    if (pressFired) { pressFired = false; if (b.dataset.okpPerson) { e.preventDefault(); return; } }
    if ('okpRetry' in b.dataset) { ui.status = 'loading'; paint(); void load(ui.run); return; }
    if ('okpPick' in b.dataset) { ui.pick = b.dataset.okpPick || null; ui.menu = null; paint(); host.querySelector(`[data-okp-pick="${CSS.escape(b.dataset.okpPick)}"]`)?.focus({preventScroll:true}); return; }
    if ('okpAdd' in b.dataset) { openEditor(null, b); return; }
    if ('okpMenuClose' in b.dataset) { const id = ui.menu; ui.menu = null; paint(); host.querySelector(`[data-okp-person="${CSS.escape(id || '')}"]`)?.focus({preventScroll:true}); return; }
    if (b.dataset.okpEdit) { const p = ui.people.find(x => x.id === b.dataset.okpEdit); ui.menu = null; paint(); if (p) openEditor(p, host.querySelector(`[data-okp-person="${CSS.escape(p.id)}"]`)); return; }
    if (b.dataset.okpDel) { void removePerson(b.dataset.okpDel, b); return; }
    if (b.dataset.okpOpen) { const r = ui.rows?.get(b.dataset.okpOpen); if (r) void openRecord(r); }
  });
  // PC 우클릭·폰 꾹 누르기 → 칩 메뉴(고칠 수 있을 때만).
  host.addEventListener('contextmenu', e => {
    const chip = e.target.closest?.('[data-okp-person]'); if (!chip || !ui?.canEdit) return;
    e.preventDefault(); showMenu(chip.dataset.okpPerson);
  });
  host.addEventListener('pointerdown', e => {
    const chip = e.target.closest?.('[data-okp-person]'); if (!chip || !ui?.canEdit || e.pointerType === 'mouse') return;
    clearTimeout(pressTimer); pressFired = false;
    pressTimer = setTimeout(() => { pressFired = true; showMenu(chip.dataset.okpPerson); }, 550);
  });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) host.addEventListener(t, () => clearTimeout(pressTimer));
  host.addEventListener('keydown', e => {
    const chip = e.target.closest?.('[data-okp-person]');
    if (chip && ui?.canEdit && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); showMenu(chip.dataset.okpPerson); }
  });
}
function showMenu(id) {
  if (!ui) return;
  ui.menu = id; paint();
  ui.host.querySelector(`[data-okp-edit="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
}

// S61-53 ORG-주요인물기록열기: 줄을 누를 때의 자리(이 조직·누른 줄·그 줄의 화면 높이). 뒤로가기로 돌아오면 조직 상세를 다시 열고
// 그 줄을 같은 높이에 둔다. 기억은 이 화면 메모리에만(기기 저장 없음).
let returnTo = null; // {orgId, key, top}
let failed = null;   // {orgId, key} — 원문을 열지 못한 줄(그 줄 아래 한 줄 안내)
const rowEl = key => ui?.host.querySelector(`[data-okp-open="${CSS.escape(key)}"]`);
function placeNow(key) {
  return {orgId:ui.orgId, key, top:Math.round(rowEl(key)?.getBoundingClientRect().top ?? 0)};
}
// 라우터 openFrom의 back: 돌아온 조직 보고 화면에서 이 조직 상세를 다시 연다(이미 그 조직이 열려 있으면 자리만 맞춘다).
function reopenAt(place) {
  returnTo = place;
  const m = document.querySelector('#wdModal'), shown = m && !m.classList.contains('hidden');
  // 이미 그 조직이 열려 있으면(폴드·PC 칸은 조직 보고로 돌아오면 마지막 조직을 스스로 연다) 다시 열지 않는다: 기록을 다 읽었으면 바로, 아니면 읽은 뒤 맞춘다.
  if (shown && window.KPTURouter?.place?.('team')?.org === place.orgId) { if (ui?.orgId === place.orgId && ui.loaded && ui.host.isConnected) restorePlace(); return; }
  void window.KPTUWorkplace?.open?.(place.orgId);
}
// 줄을 off만큼 위로 올린다: 가까운 세로 스크롤 칸(폰 창 카드·폴드/PC 오른쪽 칸)부터, 끝에 닿으면 남은 만큼 바깥 칸·문서로.
function scrollBy(el, off) {
  const list = [];
  for (let n = el?.parentElement; n && n !== document.body; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY;
    if ((y === 'auto' || y === 'scroll') && n.scrollHeight > n.clientHeight) list.push(n);
  }
  list.push(document.scrollingElement || document.documentElement);
  for (const n of list) {
    if (Math.abs(off) <= 1) return;
    const before = n.scrollTop; n.scrollTop = before + off; off -= n.scrollTop - before;
  }
}
// 그 조직의 기록을 다 그린 뒤: [주요 인물] 탭으로, 누른 줄을 누를 때와 같은 화면 높이로. 위쪽 칸(업데이트·자료)이 늦게 그려져
// 줄이 밀리거나 다시 그려지면 프레임마다 다시 맞추고, 높이가 30프레임 그대로이거나 240프레임이 지나거나 사람이 만지면 멈춘다(타이머 없음).
function restorePlace() {
  const p = returnTo; if (!p || !ui || ui.orgId !== p.orgId || !ui.data || !rowEl(p.key)) return;
  returnTo = null;
  const tab = document.querySelector('#wdModal [data-wd-tab="people"]');
  if (tab?.getAttribute('aria-selected') === 'false') tab.click();
  const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  let frames = 0, still = 0, ended = false;
  const stop = () => { if (ended) return; ended = true; events.forEach(t => window.removeEventListener(t, stop, true)); };
  events.forEach(t => window.addEventListener(t, stop, true));
  const tick = () => {
    if (ended) return;
    if (ui?.orgId !== p.orgId || window.KPTURouter?.current !== 'team') { stop(); return; }
    // 조직 상세가 다시 읽는 중이면(줄이 잠깐 없음) 기다린다.
    const row = rowEl(p.key);
    if (!row) { still = 0; if (frames++ >= 240) stop(); else requestAnimationFrame(tick); return; }
    const off = Math.round(row.getBoundingClientRect().top) - p.top;
    if (Math.abs(off) > 1) { scrollBy(row, off); still = 0; } else still++;
    if (frames++ === 0) row.focus({preventScroll:true});
    if (still >= 30 || frames >= 240) { stop(); return; }
    requestAnimationFrame(tick);
  };
  tick();
}

async function openRecord(r) {
  const router = window.KPTURouter, o = r.open; if (!router || !o || !ui) return;
  const place = placeNow(r.key), back = () => reopenAt(place);
  failed = null;
  let opened = true;
  try {
    if (o.view === 'meetings') { await openReport(o.id); return; }
    // 쌓인 텔레그램 기록은 이 상세 위에 창으로 뜬다(닫으면 그 자리).
    if (o.view === 'telegram') { if (await openTelegramSource(o.room, o.day, o.item, {rt:ui.rt}) === false) throw Error('NOT_OPENED'); return; }
    await window.KPTUViewLoader?.load?.(o.view);
    // FORGET-원문열기·뒤로가기: 통화는 원문 열기 한 곳(source-open.js) — 뒤로가기 한 번이면 이 조직 상세 그 자리(back).
    if (o.view === 'calls') opened = await openCallSource(o.id, {back});
    else if (o.view === 'basket') opened = await router.openFrom('basket', null, {sub:'todo', back});
  } catch (e) { opened = false; console.warn('key people open failed', e?.name || 'Error'); }
  if (opened !== false) return;
  // 못 열었다: 화면을 옮긴 뒤면 뒤로 한 칸(이 조직 상세가 다시 열린다), 옮기지 못했으면 창은 그대로(또는 back이 다시 연다). 그 줄 아래 한 줄 안내.
  failed = {orgId:place.orgId, key:r.key};
  if (router.current === o.view && o.view !== 'team') history.back();
  else if (ui?.orgId === place.orgId) paint();
}

async function removePerson(id, anchor) {
  const p = ui?.people.find(x => x.id === id); if (!p) return;
  const ok = await askConfirm(anchor, {text:`${p.name}을(를) 주요 인물에서 뺄까요?`, ok:'빼기', danger:true, note:'통화·텔레그램 기록은 그대로예요.'});
  if (!ok || !ui) return;
  const {rt, orgId} = ui, run = ui.run;
  try {
    await rt.api(`${TABLE}?id=eq.${enc(id)}&organization_id=eq.${enc(orgId)}`, {method:'DELETE', prefer:'return=minimal'});
  } catch { notify('빼지 못했어요. 다시 시도해 주세요.', {error:true}); return; }
  if (!ui || ui.run !== run) return;
  ui.people = ui.people.filter(x => x.id !== id); ui.menu = null; if (ui.pick === id) ui.pick = null; paint();
  notify(`${p.name}을(를) 뺐어요.`, {undo:async () => {
    await rt.api(TABLE, {method:'POST', prefer:'return=minimal', body:{workspace_id:p.workspace_id, organization_id:p.organization_id, name:p.name, match_names:p.match_names || [], sort_order:p.sort_order ?? 0}});
    if (ui && ui.orgId === orgId) void load(ui.run);
    return true;
  }});
}

// ───────────── [+ 인물]·[수정] 창 ─────────────
// ORG-찾을이름칸삭제(S61-4): 창은 이름 칸 + [취소][저장]만. '찾을 이름' 칸(설명·직접 적기·[추가]·찾은 이름)은 뺐다.
// 이미 저장된 찾을 이름(match_names)은 지우지 않고 기록 찾기에 계속 쓴다 — 고쳐 저장할 때 그대로 이어 붙인다(savedNamesDraft).
let ed = null; // {person, back, busy, org}
function modal() {
  let m = document.getElementById('okpModal');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'okpModal'; m.className = 'modal hidden'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'okpTitle');
  m.innerHTML = '<div class="modal-card small-card okp-card"><div class="modal-head"><h2 id="okpTitle">주요 인물</h2><button type="button" class="icon-btn" data-okp-close aria-label="닫기">×</button></div>'
    + '<label class="okp-field">이름<input id="okpName" type="text" maxlength="40" autocomplete="off"></label>'
    + '<div class="modal-action-footer"><div id="okpStatus" class="status" role="status"></div><button type="button" class="secondary" data-okp-close>취소</button><button type="button" class="primary" data-okp-save>저장</button></div></div>';
  document.body.append(m);
  m.addEventListener('click', e => {
    if (e.target === m) { void requestClose(); return; }
    const b = e.target.closest?.('button'); if (!b) return;
    if ('okpClose' in b.dataset) { if (b.classList.contains('secondary')) closeEditor(); else void requestClose(); } // [취소]는 버리겠다는 뜻이라 묻지 않는다
    else if ('okpSave' in b.dataset) void saveEditor();
  });
  m.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.id === 'okpName' && !e.isComposing) { e.preventDefault(); void saveEditor(); }
  });
  return m;
}
function openEditor(person, back) {
  if (!ui?.canEdit) return;
  const m = modal();
  ed = {person, back, busy:false, org:ui.orgId};
  m.querySelector('#okpTitle').textContent = person ? '주요 인물 수정' : '주요 인물 추가';
  m.querySelector('#okpName').value = person?.name || '';
  m.querySelector('#okpStatus').textContent = '';
  m.classList.remove('hidden');
  // UI-Esc로창닫기: 공용 창 규칙(accessibility-dialog.js) — Esc = ✕(한글 입력 중이면 닫지 않음). 따로 두던 Esc 처리는 뺐다.
  window.KPTUA11y?.dialog?.activate?.(m, {trigger:back || document.activeElement, initialFocus:'#okpName', onRequestClose:() => void requestClose()});
  m.kptuBack = () => { if (!nameDirty()) { closeEditor(); return true; } void requestClose(); return false; }; // 뒤로가기(mobile-modal-history.js)
  m.kptuDrop = closeEditor; // 떠나기 물음에 [나가기]로 답한 뒤
  m.querySelector('#okpName').focus();
}
// INPUT-묻지않고버림(앱 점검 02 남은 줄): 이름을 쓰다가 닫으면(✕·취소·바깥·Esc·뒤로가기) 묻는다. 아니오면 창과 쓴 이름이 그대로.
const nameDirty = () => { const v = document.querySelector('#okpModal:not(.hidden) #okpName')?.value.trim(); return !!ed && !ed.busy && !!v && v !== String(ed.person?.name || '').trim(); };
let closeAsking = false;
async function requestClose() {
  if (closeAsking) return;
  if (nameDirty()) {
    const mine = ed; let yes = false; closeAsking = true;
    try { yes = await askConfirm(document.querySelector('#okpModal [data-okp-save]'), {text:'쓰던 내용을 저장하지 않고 닫을까요?', ok:'닫기', cancel:'계속 쓰기', danger:true}); } finally { closeAsking = false; }
    if (!yes || ed !== mine) return;
  }
  closeEditor();
}
function closeEditor() {
  const m = document.getElementById('okpModal'); if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  const back = ed?.back; ed = null;
  window.KPTUA11y?.dialog?.deactivate?.(m, {restoreFocus:false});
  if (back?.isConnected) back.focus({preventScroll:true});
}
async function saveEditor() {
  if (!ed || ed.busy || !ui) return;
  const m = document.getElementById('okpModal'), status = m.querySelector('#okpStatus');
  const d = savedNamesDraft({name:m.querySelector('#okpName').value, keep:ed.person?.match_names || []});
  if (!d.ok) { status.textContent = d.error; return; }
  if (ui.people.some(p => p.name === d.name && p.id !== ed.person?.id)) { status.textContent = word('이 조직에 같은 이름이 이미 있어요.'); return; }
  const {rt, orgId} = ui, run = ui.run;
  if (ed.org !== orgId) { closeEditor(); return; }
  ed.busy = true; status.textContent = '저장하는 중…';
  try {
    if (ed.person) await rt.api(`${TABLE}?id=eq.${enc(ed.person.id)}&organization_id=eq.${enc(orgId)}`, {method:'PATCH', prefer:'return=minimal', body:{name:d.name, match_names:d.match_names, updated_at:new Date().toISOString()}});
    else await rt.api(TABLE, {method:'POST', prefer:'return=minimal', body:{workspace_id:ui.workspaceId, organization_id:orgId, name:d.name, match_names:d.match_names, sort_order:(ui.people.reduce((n, p) => Math.max(n, p.sort_order || 0), 0) + 1024)}});
  } catch (e) {
    if (ed) { ed.busy = false; status.textContent = /23505|duplicate/i.test(String(e?.message || '') + (e?.code || '')) ? word('이 조직에 같은 이름이 이미 있어요.') : '저장하지 못했어요. 다시 시도해 주세요.'; }
    return;
  }
  closeEditor();
  if (ui && ui.run === run) void load(run);
}
