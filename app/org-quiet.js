// FEAT-1029묶음 ③ 오래 연락 안 한 담당조직: '연락 없는 조직' 줄의 유일한 renderer(설계 docs/design/feature-bundle-1029.md 3절, 시안 mockups/org-quiet-line.html).
// 2026-11-24 사용자 요청("홈화면에서 이거 없애고, 이거는 조직 관리 화면 맨 아래로"): 줄 자리는 조직 관리 목록 맨 아래 하나(suborganizations.js가 자리만 둔다). 홈에는 없다.
// 줄: '3주째 연락 없음: 가지부 25일 · 나지부 40일 · 다분회 62일 외 2곳 ›'. 이름을 누르면 그 담당조직 상세(목록 줄과 같은 [data-ps-workplace-org] 길), ›를 누르면 조직마다 '마지막 · 통화 10.3'.
// - 무엇을 '연락'으로 세는지는 org-quiet-model.mjs(사용자 결정 10/29·11/13): 주요 인물과의 통화, 텔레그램 단체방에서 내가 묻고 그쪽이 답한 것,
//   1:1 방(app_feed_rooms.chat_kind='user')에서 그쪽이 직접 쓴 글이 있는 날.
// - 내 담당조직만(my-organizations.js selectMyOrganizations). 담당 지정이 없어 전체로 물러난 경우(fallback)에는 줄을 그리지 않는다.
// - 읽기는 모두 로그인 토큰 REST(소유자 RLS 그대로): 담당조직·담당 행, 주요 인물(app_org_key_people), 업무 통화(손 고침 반영. 개인 통화함은 설계 3.2대로 읽지 않음),
//   텔레그램 보낸 사람 이름표(tg-sender-data.js — CC151-B: 전부가 아니라 주요 인물이 나온 방·날과, 그 방들에서 내가 말한 날만), 그리고 '나'와 주요 인물이 함께 있는 방·날의 원문만. 새 표·새 함수·AI 없음(비용 0원).
// - 통화·고침·보낸 사람·방 표는 조직 상세 [주요 인물]과 한 번 읽어 나눠 쓴다(contact-reads.js). 담당조직은 목록 화면이 이미 읽은 것을 받는다(mine).
//   줄이 화면 가까이 왔을 때 읽는다(suborganizations.js mountQuiet).
// - 통화·텔레그램 수집이 없는 작업공간(서버 운영자 기능)은 줄을 만들지 않는다(S67-51, 기준 칸도 그 사람에게만 보임).
// - 한 곳이라도 읽지 못하면 줄을 숨긴다(틀린 '연락 없음'을 보이지 않기 위해). 조용한 조직이 없거나 기준이 '끄기'면 줄을 그리지 않는다.
// - 기준 주 수는 서버 화면 기억(view_prefs.quiet_weeks, 조직 보고 화면 ⋯에서 선택 — MULTI-다른담당자맞춤 ⑥). 화면 사본은 두지 않는다(기기 저장 없음).
import {viewPrefs} from './view-prefs.js';
import {selectMyOrganizations} from './my-organizations.js';
import {myFeaturesOrNull} from './my-features.js';
import {readRecordPages, LIGHT_PAGE} from './basket-link-records.js';
import {filterChunks, roomDayFilters} from './feed-about.js';
import {readSenderLinks} from './tg-sender-data.js';
import {contactCalls, contactSenders, contactRooms} from './contact-reads.js';
import {whoIn} from './org-key-people-model.mjs';
import {missingTable, kstDay, telegramLines} from './feed-model.mjs';
import {quietAllowed, weeksOf, addDays, LOOKBACK_DAYS, talkDays, splitKey, orgsOfPeople, lastCallDays, contactedBy, directRooms, mergeLast, quietList, daysText, lastText, headParts} from './org-quiet-model.mjs';
import {word} from './brand/brand.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const enc = encodeURIComponent;
const RAW_BATCH = 12, RAW_CAP = 80; // 원문은 12개 방·날씩 판단하고, 모두 80개까지
const RAW_AHEAD = 40; // 판단은 12개씩이지만 읽기는 뒤이어 볼 것까지 이만큼 한 요청으로(앞뒤로 기다리는 단계를 줄인다)

class Hide extends Error {}
const ctxOf = rt => rt?.context?.read?.() || {};

async function readMine(rt, ws, known) {
  if (known) { const mine = selectMyOrganizations(known.organizations, known.assignments); if (mine.fallback) throw new Hide(); return mine.organizations; }
  const userId = ctxOf(rt).user?.id || '';
  if (!userId) throw new Hide();
  const [orgs, assignees] = await Promise.all([
    readRecordPages(`/rest/v1/app_suborganizations?workspace_id=eq.${enc(ws)}&select=id,name,active&order=id.asc`, rt, {size:LIGHT_PAGE}),
    readRecordPages(`/rest/v1/app_suborganization_assignees?user_id=eq.${enc(userId)}&select=organization_id&order=organization_id.asc`, rt, {size:LIGHT_PAGE})]);
  const mine = selectMyOrganizations(orgs.filter(o => o?.id), assignees.filter(a => a?.organization_id));
  if (mine.fallback) throw new Hide();
  return mine.organizations;
}
async function readPeople(rt, ws) {
  try {
    const rows = await readRecordPages(`/rest/v1/app_org_key_people?workspace_id=eq.${enc(ws)}&select=id,organization_id,name,match_names&order=organization_id.asc,sort_order.asc,id.asc`, rt, {size:LIGHT_PAGE});
    return rows.filter(p => p?.id && p.organization_id);
  } catch (error) { if (missingTable(error)) throw new Hide(); throw error; }
}
// 이름표 줄: 주요 인물이 나온 방·날(기간 안) + 그 방들에서 '나'가 말한 줄. 다른 사람 줄은 판정에 쓰이지 않으므로 읽지 않는다.
// 그 조직의 마지막 통화보다 늦지 않은 방·날은 마지막 연락을 바꾸지 못하므로(뒤의 needed와 같은 판정) 처음부터 뺀다.
async function readTalkLinks(rt, senders, people, from, direct, callDays) {
  const orgsOf = orgsOfPeople(people), lasts = [...new Set(people.map(p => p.organization_id))].map(org => callDays.get(org) || '');
  const floor = lasts.reduce((a, b) => (a < b ? a : b)), since = floor > from ? floor : from;
  const orgsBySender = new Map(senders.filter(s => !s.is_self).map(s => [s.id, whoIn([s.name, s.auto_name], people).flatMap(id => orgsOf.get(id) || [])]).filter(([, orgs]) => orgs.length));
  const theirs = (await readSenderLinks({senderIds:[...orgsBySender.keys()], from:since}, rt)).filter(l => orgsBySender.get(l.sender_id)?.some(org => !(callDays.get(org) >= l.day)));
  const group = theirs.filter(l => !direct.has(l.room_key)), rooms = [...new Set(group.map(l => l.room_key))], selves = senders.filter(s => s.is_self).map(s => s.id);
  const mine = group.length && selves.length ? await readSenderLinks({senderIds:selves, rooms, from:group.reduce((d, l) => (l.day < d ? l.day : d), group[0].day)}, rt) : [];
  return [...theirs, ...mine];
}
// 고른 방·날(한 묶음 RAW_BATCH개)의 원문(지운 소식 제외). Map('방\0날' → 줄 목록).
// 방마다 한 요청씩 보내던 것을 묶음 하나에 한 요청으로 읽는다(고른 방·날 짝만 — 방 목록과 날 목록을 따로 걸면 안 고른 날의 글까지 온다).
async function readRaw(rt, ws, list) {
  const rooms = new Set(list.map(c => c.room_key)), out = new Map();
  const pages = await Promise.all(filterChunks(roomDayFilters(list)).map(part => readRecordPages(`/rest/v1/app_feed_items?workspace_id=eq.${enc(ws)}&source=eq.telegram&hidden_at=is.null&or=${enc(`(${part.join(',')})`)}&select=id,room_key,day,occurred_at,raw_text&order=day.asc,occurred_at.asc,id.asc`, rt)));
  const rows = pages.flat();
  for (const r of rows) {
    if (!r?.raw_text || !rooms.has(r.room_key)) continue;
    const k = `${r.room_key}\u0000${String(r.day).slice(0, 10)}`;
    out.set(k, [...(out.get(k) || []), ...telegramLines(r.raw_text)]);
  }
  return out;
}

// 조용한 조직 목록. null = 줄을 그리지 않음(끔·담당 없음·주요 인물 없음).
// mine: 목록 화면이 이미 읽은 담당조직({organizations, assignments} — 내 담당 줄만). 없으면 직접 읽는다.
export async function computeQuiet(rt = window.KPTURuntime, weeks = weeksOf(viewPrefs.get('quiet_weeks')), {mine:known = null} = {}) {
  if (!weeks) return null;
  const ws = ctxOf(rt).workspace?.id;
  if (!ws || !rt?.api) return null;
  // S67-51 D1: '연락'은 통화·텔레그램으로만 센다. 그 수집이 없는 사람(서버 app_my_features)에게는 모든 조직이 '연락 없음'으로 보이므로 줄을 만들지 않는다.
  // 기능 답을 못 읽어도(null) 그리지 않는다(틀린 '연락 없음'을 보이지 않기 위해). 기준 고르기 칸(suborganizations.js)과 같은 판정.
  if (!quietAllowed(await myFeaturesOrNull(rt))) return null;
  const today = kstDay(), from = addDays(today, -LOOKBACK_DAYS), cutoff = addDays(today, -(weeks * 7 - 1));
  try {
    // 주요 인물부터(한 번 읽기): 하나도 없으면 다른 읽기를 하지 않는다(홈 첫 화면 요청 수를 늘리지 않게).
    const everyone = await readPeople(rt, ws);
    if (!everyone.length) return null;
    const orgs = await readMine(rt, ws, known), mineIds = new Set(orgs.map(o => o.id));
    const people = everyone.filter(p => mineIds.has(p.organization_id));
    if (!people.length) return null;
    const [calls, senders, rooms] = await Promise.all([contactCalls(rt), contactSenders(rt), contactRooms(rt)]);
    const direct = directRooms([...rooms].map(([room_key, r]) => ({room_key, chat_kind:r.chat_kind})));
    const callDays = lastCallDays(calls, people), links = await readTalkLinks(rt, senders, people, from, direct, callDays);
    const talks = talkDays({senders, links}, people, from, direct), orgsOf = orgsOfPeople(people);
    const best = new Map(callDays), tgDays = new Map(), unsure = new Set();
    const bump = (org, day) => { if (!best.has(org) || best.get(org) < day) best.set(org, day); if (!tgDays.has(org) || tgDays.get(org) < day) tgDays.set(org, day); };
    // 방·날마다 그 날 이름표에 있는 주요 인물의 조직. 최신 날부터 본다(기준 안부터 확인됨).
    const queue = [...talks.entries()].map(([key, labels]) => {
      const o = new Set();
      for (const w of labels.values()) for (const pid of w.people) for (const org of orgsOf.get(pid) || []) o.add(org);
      return {key, ...splitKey(key), orgs:o};
    }).sort((a, b) => b.day.localeCompare(a.day) || a.key.localeCompare(b.key));
    const needed = c => [...c.orgs].some(org => !best.has(org) || best.get(org) < c.day);
    let checked = 0;
    const raws = new Map(); // 읽어 둔 원문. 판단 차례·상한은 묶음(RAW_BATCH)대로이고, 읽기만 뒤이어 볼 것까지 함께 한다.
    const readAhead = async (batch, at) => {
      const want = batch.filter(c => !raws.has(c.key)); if (!want.length) return;
      for (let j = at; j < queue.length && want.length < RAW_AHEAD && raws.size + want.length < RAW_CAP; j++) if (!raws.has(queue[j].key) && needed(queue[j])) want.push(queue[j]);
      const got = await readRaw(rt, ws, want);
      for (const c of want) raws.set(c.key, got.get(c.key) || []);
    };
    for (let i = 0; i < queue.length;) {
      const batch = [];
      while (i < queue.length && batch.length < RAW_BATCH) { const c = queue[i++]; if (needed(c)) batch.push(c); }
      if (!batch.length) break;
      if (checked + batch.length > RAW_CAP) {
        // 다 보지 못한 방·날: 기준 안이면 판단할 수 없어 줄을 숨기고, 기준보다 오래된 것이면 그 조직의 마지막 날만 '확인 못함'으로 둔다.
        for (const c of [...batch, ...queue.slice(i)].filter(needed)) {
          if (c.day >= cutoff) return null;
          for (const org of c.orgs) if (!best.has(org) || best.get(org) < c.day) unsure.add(org);
        }
        break;
      }
      checked += batch.length;
      await readAhead(batch, i);
      for (const c of batch) {
        const labels = talks.get(c.key);
        for (const pid of contactedBy(raws.get(c.key), label => labels.get(label) || null, direct.has(c.room_key))) for (const org of orgsOf.get(pid) || []) bump(org, c.day);
      }
    }
    return quietList({orgs, people, last:mergeLast(callDays, tgDays), unsure, today, weeks});
  } catch (error) {
    if (!(error instanceof Hide)) console.warn('org quiet', error?.message || error);
    return null;
  }
}

// mine(): 목록 화면이 지금 갖고 있는 담당조직(없으면 null — 직접 읽는다).
export function mountOrgQuiet(el, {rt = window.KPTURuntime, mine = null} = {}) {
  if (!el) return null;
  let run = 0, open = false, data = null, alive = true;
  const today = () => kstDay();
  function paint() {
    const rows = data?.rows || [];
    if (!rows.length) { el.hidden = true; el.innerHTML = ''; return; }
    // SEC-기능PIN잠금(S67-14): 마지막 연락 날짜는 통화·텔레그램에서 온다 — 둘 중 하나라도 잠겼고 아직 안 풀었으면 '잠김' 한 줄만.
    const L = window.KPTUFeatureLock;
    if (L?.settings?.() && (L.hides?.('calls') || L.hides?.('telegram'))) {
      el.hidden = false; el.classList.remove('is-open');
      el.innerHTML = word('<h3 id="orgQuietTitle" class="a11y-only">연락 없는 조직</h3><div class="oq-line" data-oq-locked data-lock-here="calls telegram"><span class="oq-text">연락 없는 조직 · 잠김 <button type="button" class="row-act lk-open">풀기</button></span></div>');
      return;
    }
    const weeks = weeksOf(viewPrefs.get('quiet_weeks')), {shown, more} = headParts(rows), d = today();
    const name = r => `<button type="button" class="oq-org" data-oq-org="${esc(r.id)}" data-ps-workplace-org="${esc(r.id)}">${esc(r.name)}</button>`;
    const head = open
      ? `<span class="oq-text">${weeks}주째 연락 없음 ${rows.length}곳</span>`
      : `<span class="oq-text">${weeks}주째 연락 없음: ${shown.map(r => `<span class="oq-item">${name(r)} <span class="oq-d">${esc(daysText(r))}</span></span>`).join(' · ')}${more ? ` 외 ${more}곳` : ''}</span>`;
    el.hidden = false;
    el.classList.toggle('is-open', open);
    el.innerHTML = word`<h3 id="orgQuietTitle" class="a11y-only">연락 없는 조직</h3><div class="oq-line">${head}<button type="button" class="oq-toggle" data-oq-toggle aria-expanded="${open}" aria-controls="orgQuietList" aria-label="${open ? word('연락 없는 조직 접기') : word('연락 없는 조직 펼치기')}">${open ? '⌄' : '›'}</button></div>`
      + `<ul class="oq-list" id="orgQuietList"${open ? '' : ' hidden'}>${rows.map(r => `<li class="oq-row">${name(r)}<span class="oq-last">${esc(lastText(r, d))}</span><span class="oq-days">${esc(daysText(r))}</span></li>`).join('')}`
      + `${data.skipped ? word`<li class="oq-note">주요 인물이 없는 담당조직 ${data.skipped}곳은 세지 않음</li>` : ''}</ul>`;
  }
  async function refresh() {
    const turn = ++run;
    const out = await computeQuiet(rt, undefined, {mine:mine?.() || null});
    if (!alive || turn !== run) return;
    data = out; paint();
  }
  // 조직 이름은 [data-ps-workplace-org]라서 조직 관리 목록 줄과 같은 길(workplace-detail.js)로 열린다(PC는 오른쪽 상세 칸, 폰은 상세 창). 여기서는 펼치기만.
  el.addEventListener('click', event => {
    const toggle = event.target.closest('[data-oq-toggle]');
    if (toggle) { open = !open; paint(); el.querySelector('[data-oq-toggle]')?.focus({preventScroll: true}); }
  });
  const onPrefs = () => void refresh();
  const EVENTS = ['kptu:view-prefs-ready', 'kptu:quiet-weeks-changed'];
  EVENTS.forEach(name => window.addEventListener(name, onPrefs));
  const onLock = () => { if (alive) paint(); };
  window.addEventListener('kptu:feature-lock-changed', onLock);
  return {refresh, destroy() { alive = false; run++; EVENTS.forEach(name => window.removeEventListener(name, onPrefs)); window.removeEventListener('kptu:feature-lock-changed', onLock); }};
}
