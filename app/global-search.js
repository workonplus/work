// SEARCH-전체검색 S-3·S-4: 전체 검색 화면의 유일한 renderer(설계 docs/design/global-search.md 4절).
// - PC(761px~): 상단 줄 칸 자리([data-search-slot], topbar-actions.js 소유)에 검색칸만 붙이고, 칸 아래 결과 창을 연다.
// - 검색 결과 전용 화면(?view=search&q=…&kind=…): 이 모듈이 #searchView를 만들고 그린다. 폰에서는 같은 화면이
//   전체 화면 검색이다(왼쪽 위 ←, 메뉴 창 맨 위 검색칸이 입구). 홈에는 검색칸이 없다.
// - 결과 창·전용 화면·전체 화면은 같은 그리기 함수(paint)로 그린다. 형광은 textContent 조각 + <mark>(HTML 삽입 없음).
// - 결과를 누르면 source 칸 기준으로 원본 화면의 기존 여는 함수를 부른다. 상단 줄 ←→(앱 안 이동 기록)로 돌아온다.
// 저장하는 것 없음(최근 검색어 기억 안 함, 결정 7). 로그인이 바뀌면 메모리를 비운다.
// 옛 AI 묻기 줄·답 상자(FEAT-1029묶음 ①)는 2026-12-12 사용자 결정(요청 4189)으로 지웠다. 물어보기는 Claude 대화의 읽기 도구로 한다.
import {compileFind, markParts, wantsMeaning, looksSentence} from './find-match-model.mjs';
import {parseQuery, QUERY_MESSAGES, errorMessage, highlightParts, buildGroups, chipOptions, countLabel, GROUPS, groupOf, serverKindOf,
  groupKeyOfServer, openTarget, dateLabel, placeLabel, STATE_LABEL, PREVIEW, PAGE, byRecent, mergeServerGroups, TELEGRAM_KIND, TG_TEXT_KIND} from './global-search-model.mjs';
import {dayOfQuery, dayTitle, matchPeople} from './global-search-top-model.mjs';
import * as data from './global-search-data.js';
import {iconNode} from './tree-icons.js';
import {waitEl, waitInlineEl, emptyEl} from './wait-state.js';
import {renderFilterChips} from './filter-chips.js';
import {placeAnchored, clearAnchored, followAnchor} from './anchored-popup.js';
import {HABIT_KIND, lifeViewOf, lifeFolderMap} from './life-folders.mjs';
import {requestBasketNote, requestNoteDocOpen, requestTaskOpen, requestLifeOpen} from './basket-note-tasks.js';
import {requestLibraryDocument, requestLibrarySelection} from './basket-library-send.js';
import {fullApp, knownFeatures, settledFeatures} from './my-features.js';
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import {notify} from './small-notice.js';
import {openCallSource, openNote, openTelegramSource} from './source-open.js';
// SEC-기능PIN잠금 노트 폴더(S67-14): 잠근 노트 폴더(하위 포함)의 노트 결과는 제목·내용 대신 '잠김'. 판정은 feature-lock.js 한 곳.
import * as lock from './feature-lock.js';
import {word} from './brand/brand.mjs';
// UI-검색창하나로(S70-54): 지금 화면에 화면 찾기가 있으면 맨 위 칸이 그 찾기를 겸한다(등록표·단추 자리 주인은 screen-find.js).
import {onScreenFind, askMeaning} from './screen-find.js';
// S71-15 SEARCH-결과원문으로: 결과를 눌러 연 원문 자리에서 찾은 낱말 칠하기(공용 판정).
import {revealFound} from './found-mark.js';

(() => {
'use strict';
if (window.KPTUGlobalSearch) return;
const DEBOUNCE = 250, PC = window.matchMedia('(min-width:761px)');
const router = () => window.KPTURouter;

// ---------- 상태(이 탭 메모리만) ----------
let state = fresh();
let seq = 0, timer = 0;
function fresh() {
  return {text: '', words: [], also: [], hint: '', phase: 'idle', error: '', groups: null, server: null, kind: 'all',
    kindRows: null, kindTotal: 0, kindCapped: false, kindOffset: 0, kindMore: false, kindBusy: false, local: null,
    day: '', dayRead: null, people: [], tg: null}; // tg: 텔레그램 {query, busy, group(요약), text(글), failed(못 찾은 묶음 이름들), old}(askTelegram). day: 검색어가 날짜 하나면 그날, dayRead: 그날 줄(null = 아직), people: 이름이 맞은 사람
}

// ---------- 아이콘 ----------
const ICON = {
  update: 'M4 5h16v11H9l-5 4z', note: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5', task: 'M4 12l5 5L20 6',
  document: 'M4 4h16v5H4zM5 9v11h14V9M10 13h4', meeting: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', schedule: 'M5 5h14v16H5zM8 3v4m8-4v4M5 10h14',
  work: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5', reading: 'M6 3h12v18l-6-4-6 4zM9 8h6M9 11h4', project: 'M3 7h7l2 2h9v12H3zM3 7V4h7l2 3',
  organization: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v2',
  telegram: 'M21 4 3 11l6 2 2 6 3-4 5 4z', person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4'
};
function icon(name, cls = 'gs-icon') {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', cls);
  path.setAttribute('d', ICON[name] || ICON.search); svg.append(path); return svg;
}
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
// S70-67 SEARCH-비슷한것찾기: 형광은 글자 그대로 맞은 낱말, 없으면 공용 판정의 맞은 부분(띄어쓰기·초성·오타). 낱말 묶음마다 한 번만 만든다.
// S71-15: 비슷한 말로 넓혀 찾았으면(state.also) 그 말도 칠한다.
let markFind = null, markKey = '';
const findFor = words => { const k = (words || []).join(' ') + '|' + state.also.join(' '); if (markKey !== k) { markKey = k; markFind = compileFind((words || []).join(' '), {also: state.also}); } return markFind; };
function marked(text, words, cls) {
  const box = el('span', cls);
  // 글자 그대로 맞은 낱말이 있으면 지금처럼 낱말마다 형광, 없을 때만(띄어쓰기·초성·오타로 맞음) 공용 판정의 구간.
  const exact = highlightParts(text, [...(words || []), ...state.also]);
  for (const part of (exact.some(p => p.mark) ? exact : markParts(text, findFor(words)))) box.append(part.mark ? el('mark', 'gs-mark', part.text) : document.createTextNode(part.text));
  return box;
}

// 텔레그램 글은 서버가 맞은 자리를 함께 준다(오타·비슷한 말도 그 글자가 칠해지게).
function markedAt(text, marks) {
  const box = el('span', 'gs-row-snippet'); let at = 0;
  for (const [a, b] of marks) { if (a < at) continue; box.append(text.slice(at, a), el('mark', 'gs-mark', text.slice(a, b))); at = b; }
  box.append(text.slice(at)); return box;
}

// ---------- 찾기 ----------
function setText(text) {
  state.text = String(text ?? '');
  syncInputs(); syncAddress();
  clearTimeout(timer);
  const parsed = parseQuery(state.text);
  if (state.text.trim()) { void readPeople(); void data.loadEvents().then(repaintLocal); void data.loadTasks().then(repaintLocal); }
  if (parsed.error) {
    seq++;
    Object.assign(state, {words: [], also: [], day: '', dayRead: null, people: [], tg: null, groups: null, server: null, phase: state.text.trim() ? 'hint' : 'idle',
      hint: state.text.trim() ? QUERY_MESSAGES[parsed.error] : '', error: '', kindRows: null});
    paintAll(); return;
  }
  state.hint = '';
  if (parsed.words.join(' ') === state.words.join(' ') && state.phase === 'ready') { paintAll(); return; }
  const day = dayOfQuery(state.text);
  if (day !== state.day) { state.day = day; state.dayRead = null; }
  // 맨 위 사람 묶음은 아래 결과 묶음처럼 새 답이 올 때까지 그대로 둔다(글자마다 사라졌다 생기며 줄을 밀지 않게).
  if (day) state.people = [];
  state.phase = 'loading'; state.words = parsed.words; state.also = []; paintAll();
  timer = setTimeout(() => run(parsed.query), DEBOUNCE);
}
// ---------- 그날·그 사람(결과 맨 위) ----------
// 날짜를 넣으면 그날의 일정·할 일·일기·기록, 사람 이름이면 그 사람. 둘 다 쓸 때만 받는 모듈(첫 화면 무게에 넣지 않는다).
let peoplePart = null, dayPart = null;
const peopleModule = () => peoplePart ||= import('./global-search-people.js').catch(() => { peoplePart = null; return null; });
const dayModule = () => dayPart ||= import('./global-search-day.js').catch(e => { dayPart = null; throw e; });
const PEOPLE_WAIT_MS = 300; // 검색 답이 온 뒤 사람 목록을 더 기다리는 한도. 넘으면 이번 결과는 사람 없이 그린다(그린 뒤 끼워 넣어 줄을 밀지 않는다)
const readPeople = () => peopleModule().then(m => m?.loadPeople()).catch(() => []);
const findPeople = async (read, query) => matchPeople(await Promise.race([read, new Promise(r => setTimeout(r, PEOPLE_WAIT_MS, []))]) || [], query);
async function readDay(day, mine) {
  let got;
  try { const [m, tasks] = await Promise.all([dayModule(), data.loadTasks()]); got = await m.readDay(day, tasks.list); got.failed ||= !!tasks.failed; }
  catch { got = {rows: [], failed: true}; }
  if (mine !== seq || state.day !== day) return;
  state.dayRead = got; paintAll();
}
async function run(query) {
  const mine = ++seq;
  resetFolders();
  if (state.day) void readDay(state.day, mine);
  try {
    const reading = state.day ? null : readPeople(), r = await data.searchRecords(query, {per: PREVIEW});
    const people = reading && mine === seq ? await findPeople(reading, query) : [];
    if (mine !== seq) return;
    state.people = people;
    state.server = r.groups; state.words = r.words?.length ? r.words : state.words;
    state.phase = 'ready'; state.error = '';
    if (state.tg) Object.assign(state.tg, {query: null, busy: false, failed: [], old: true}); // 앞 낱말의 줄은 새 답이 올 때까지 자리만 지킨다
    rebuild();
    if (state.kind !== 'all') await loadKind(state.kind, {reset: true, mine});
  } catch (e) {
    if (mine !== seq) return;
    state.phase = 'error'; state.error = errorMessage(e); state.groups = null; state.tg = null;
  }
  if (mine !== seq) return;
  if (state.phase !== 'ready') { paintAll(); return; }
  widening = null;
  void askTelegram(); paintAll();
  widening = widen(query, mine).catch(() => {});
}
// 텔레그램 글(tg-search-d1.md 7절, global-search-tg.js)과 지난 요약(tg-ai-off.md 7절): 다른 결과를 다 받은 뒤 찾는 말마다 한 번 따로 묻는다(요약은 세 줄). '전체'를 볼 때, 또는 다른 결과가 하나도 없을 때('전체 0'이라 하지 않게)만.
// 위 물음에 섞지 않는 까닭: 그만큼 모든 결과가 늦어진다. 비슷한 말 넓히기(낱말마다 50줄)에도 넣지 않는다 — 요약 줄은 글이 길다.
// 답은 비슷한 말 결과가 정해진 뒤에 붙인다(먼저 붙이면 그 결과가 위에 끼어들어 줄이 내려간다). AI가 늦으면 이 한도까지만 기다린다.
const WIDEN_WAIT_MS = 3000;
let widening = null;
const tgPart = () => import('./global-search-tg.js').catch(() => null);
const TG_KINDS = [TELEGRAM_KIND, TG_TEXT_KIND]; // 보이는 차례와 같다: 늦게 오는 글이 맨 아래라 위 줄을 밀지 않는다
const telegramOn = list => Array.isArray(list) && list.includes(TELEGRAM_KIND);
const otherTotal = () => (state.groups || []).reduce((n, g) => n + (TG_KINDS.includes(g.key) ? 0 : g.total || 0), 0);
async function askTelegram() {
  const query = state.words.join(' '), mine = seq, known = knownFeatures();
  if (state.phase !== 'ready' || TG_KINDS.includes(state.kind) || state.tg?.query === query) return;
  if ((known && !telegramOn(known)) || (state.kind !== 'all' && otherTotal())) { if (state.tg) { state.tg = null; rebuild(); } return; }
  const tg = state.tg = {query, busy: !!known, group: state.tg?.group || null, text: state.tg?.text || null, failed: [], old: !!(state.tg?.group || state.tg?.text)};
  if (!known && !telegramOn(await settledFeatures())) return;
  const failed = [], findText = also => tgPart().then(m => m?.find(query, also) || {group: null, failed: true});
  const asked = findText([]), live = () => mine === seq && state.tg === tg && state.phase === 'ready';
  const group = await data.searchRecords(query, {per: PREVIEW, kind: TELEGRAM_KIND}).then(r => r.groups.get(TELEGRAM_KIND) || null, () => { failed.push('텔레그램 요약은'); return null; });
  if (widening) await Promise.race([widening, new Promise(r => setTimeout(r, WIDEN_WAIT_MS))]);
  // 요약은 글 찾기(다른 서버, 한도 6초)를 기다리지 않고 먼저 보인다.
  if (live()) { Object.assign(tg, {group, fresh: true}); showTelegram(); }
  let text = await asked;
  if (mine === seq && state.tg === tg && state.also.length && text.group) { const wide = await findText(state.also); if (!wide.failed) text = wide; } // 앱이 받아 둔 비슷한 말로도
  if (text.failed) failed.unshift('텔레그램 글은');
  Object.assign(tg, {busy: false, group, text: text.group, failed, old: false});
  if (live()) showTelegram();
}
function showTelegram() {
  rebuild();
  if (panelOpen) paintTelegram(panelBody, 'panel');
  if (view && router()?.current === 'search') paintTelegram(viewBody, 'view');
}
// S71-15 SEARCH-비슷한말전체검색(사용자 11/26 15:34 "유사한 의미의 다른 단어를 검색해도 야간 총회가 나왔으면"): 화면 찾기와 같은 규칙·같은 길.
// 결과가 3개 미만이거나 문장이면 서버 AI 찾기 풀이(screen-find.js askMeaning — ai-assist find_expand, 친 글 하나만 보냄)로 비슷한 말을 받아
// 검색어와 비슷한 말 4개까지로 서버 검색을 다시 해 합친다(같은 줄은 한 번). 맨 위에 '비슷한 말로도 찾았어요: …' 한 줄. AI를 못 쓰면 지금 결과 그대로.
const ALSO_MAX = 4, ALSO_PER = 50;
const squash = t => String(t ?? '').replace(/\s+/g, '').toLowerCase();
async function widen(query, mine) {
  if (state.day) return; // 날짜는 비슷한 말이 없다
  const found = otherTotal();
  if (!wantsMeaning(query, looksSentence(query) ? 0 : found)) return;
  const ask = askMeaning(query);
  if (!ask) return;
  const got = await ask;
  if (mine !== seq || state.phase !== 'ready' || !got?.words?.length) return;
  const seen = new Set([squash(query)]), alts = [];
  for (const w of got.words) {
    const p = parseQuery(w);
    if (p.error || seen.has(squash(p.query))) continue;
    seen.add(squash(p.query)); alts.push(p.query);
    if (alts.length >= ALSO_MAX) break;
  }
  if (!alts.length) return;
  let rs;
  try { rs = await Promise.all([query, ...alts].map(q => data.searchRecords(q, {per: ALSO_PER}))); } catch { return; }
  if (mine !== seq) return;
  state.server = mergeServerGroups(rs.map(r => r.groups));
  state.also = alts;
  rebuild();
  if (state.kind !== 'all') await loadKind(state.kind, {reset: true, mine});
  if (mine === seq) paintAll();
}
function rebuild() {
  const local = data.localMatches(state.words);
  state.local = local;
  const server = state.server && state.tg ? new Map([...state.server, ...[[TG_TEXT_KIND, state.tg.text], [TELEGRAM_KIND, state.tg.group]].filter(x => x[1])]) : state.server;
  state.groups = server ? buildGroups(server, {task: local.task, schedule: local.schedule}, PREVIEW) : null;
}
function repaintLocal() { if (state.phase !== 'ready') return; rebuild(); if (state.kind !== 'all') mergeKind(); paintAll(); }

// 한 종류 모두 보기: 서버 종류는 PAGE줄씩 이어 읽고, 브라우저 묶음(할 일·Google 일정)은 이미 거른 전부를 섞는다.
let kindServer = [];
async function loadKind(key, {reset = false, mine = seq} = {}) {
  const kind = serverKindOf(key);
  if (reset) { kindServer = []; state.kindOffset = 0; state.kindMore = false; state.kindTotal = 0; state.kindCapped = false; }
  if (kind && state.also.length && !TG_KINDS.includes(kind)) {
    // 비슷한 말로 넓혀 찾은 뒤에는 이미 합쳐 받은 줄(종류마다 낱말당 50줄까지)을 그대로 보인다.
    const g = state.server?.get?.(kind);
    kindServer = g?.items || []; state.kindOffset = kindServer.length; state.kindTotal = g?.total || 0; state.kindCapped = !!g?.capped; state.kindMore = false;
  } else if (kind && state.words.length) {
    state.kindBusy = true; state.error = ''; paintAll();
    try {
      const words = state.words.join(' '), same = state.tg?.query === words && !state.tg.busy ? state.tg.text : null;
      const r = kind === TG_TEXT_KIND ? {groups: new Map([[kind, same || await (await tgPart()).find(words, state.also).then(x => { if (x.failed) throw new Error('TG_FIND_FAILED'); return x.group; })]])} : await data.searchRecords(words, {per: PAGE, kind, offset: state.kindOffset});
      if (mine !== seq || state.kind !== key) return;
      const g = r.groups.get(kind);
      if (reset && g && TG_KINDS.includes(kind) && !same) { state.tg = {query: null, busy: false, group: null, text: null, [kind === TG_TEXT_KIND ? 'text' : 'group']: g, failed: [], old: false}; rebuild(); } // 건수도 이 답에서('전체'에서 묻지 않고 바로 온 길)
      kindServer = [...kindServer, ...(g?.items || [])];
      state.kindOffset = kindServer.length; state.kindTotal = g?.total || 0; state.kindCapped = !!g?.capped;
      state.kindMore = kind !== TG_TEXT_KIND && kindServer.length < Math.min(state.kindTotal, 200); // 텔레그램 글은 한 번에 60줄이 전부
    } catch (e) {
      if (mine !== seq) return;
      state.error = errorMessage(e);
      if (TG_KINDS.includes(kind) && state.tg?.old) { state.tg = null; rebuild(); } // 앞 낱말의 건수를 남기지 않는다
    } finally { if (mine === seq) state.kindBusy = false; }
  }
  mergeKind();
  if (mine === seq) paintAll();
}
function mergeKind() {
  const key = state.kind, extra = state.local?.[key] || [];
  let rows = key === TG_TEXT_KIND ? kindServer : [...kindServer, ...extra].sort(byRecent);
  // 서버에 더 있는 동안은 마지막 서버 줄보다 오래된 브라우저 줄을 아직 보이지 않는다(순서가 어긋나지 않게).
  if (state.kindMore && kindServer.length) { const cut = Date.parse(kindServer.at(-1).occurred_at || '') || -Infinity; rows = rows.filter(r => (Date.parse(r.occurred_at || '') || -Infinity) >= cut); }
  state.kindRows = rows;
}
function chooseKind(key) {
  if (state.kind === key) return;
  state.kind = key; state.kindRows = null; state.error = state.phase === 'error' ? state.error : '';
  syncAddress();
  if (key === 'all') { void askTelegram(); paintAll(); return; }
  if (state.phase === 'ready') void loadKind(key, {reset: true}); else paintAll();
}

// ---------- 그리기(결과 창·전용 화면·전체 화면 공용) ----------
let optionSeq = 0;
function paint(host, where) {
  if (!host) return;
  const prevActive = host.querySelector('[role="option"].is-active')?.dataset.gsKey;
  host.replaceChildren();
  const box = el('div', 'gs-results');
  box.dataset.gsWhere = where;
  const statusLine = el('div', 'gs-status'); statusLine.setAttribute('role', 'status'); statusLine.setAttribute('aria-live', 'polite');
  if (state.phase === 'idle') {
    statusLine.textContent = word('두 글자 이상 입력하면 잊지 말기·노트·할 일·업무 자료·사업 보고·일정을 함께 찾아요.');
    box.append(statusLine);
    host.append(box); return;
  }
  if (state.phase === 'hint') { statusLine.textContent = state.hint; box.append(statusLine); host.append(box); return; }
  if (state.groups) {
    const chips = el('div', 'gs-chips');
    const options = chipOptions(state.groups);
    if (state.kind !== 'all' && !options.some(o => o.value === state.kind)) {
      const g = state.groups.find(x => x.key === state.kind);
      options.push({value: state.kind, label: `${groupOf(state.kind)?.label || ''} ${countLabel(g?.total, g?.capped)}`});
    }
    renderFilterChips(chips, {options, value: state.kind, label: '찾을 종류', small: true, onChange: v => chooseKind(v)});
    box.append(chips);
  }
  // UI-기다림표시통일 2차: 찾는 동안은 글자 없이 가는 줄 + 회색 빈 줄(wait-state.js).
  const searching = () => statusLine.replaceChildren(waitEl({rows: state.groups ? 1 : 3}));
  if (state.phase === 'loading') searching();
  else if (state.phase === 'error' || (state.kind !== 'all' && state.error && !state.kindBusy)) statusLine.textContent = state.error; // 한 종류만 못 읽은 때도 '없음'이라 하지 않는다
  box.append(statusLine);
  if (state.phase === 'ready' && state.also.length) { const also = el('p', 'gs-also', `비슷한 말로도 찾았어요: ${state.also.join(' · ')}`); also.dataset.gsAlso = '1'; box.append(also); }
  const list = el('div', 'gs-list'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', '검색 결과');
  list.id = `gsList-${where}`;
  const day = state.kind === 'all' && state.day, people = state.kind === 'all' && state.groups ? state.people : [];
  if (day) list.append(dayNode(day, where));
  if (people.length) list.append(peopleNode(people, where));
  if (state.groups) {
    const groups = state.kind === 'all' ? state.groups.filter(g => g.total > 0)
      : [{...state.groups.find(g => g.key === state.kind), items: state.kindRows || [], kindMode: true}];
    if (!groups.length || (state.kind !== 'all' && !groups[0]?.items?.length && !state.kindBusy && state.kindRows)) {
      if (state.phase === 'ready' && !state.error && !day && !people.length) { if (state.kind === 'all' && state.tg?.busy) searching(); else statusLine.replaceChildren(emptyEl()); }
    }
    for (const g of groups) if (g?.key && !(g.kindMode && state.error && !g.items.length)) list.append(groupNode(g, where));
    if (state.kind !== 'all' && state.kindBusy && !state.kindRows?.length) searching();
  }
  box.append(list);
  const notes = [];
  if (state.local?.eventsFailed) notes.push('일정은 이번에 찾지 못했어요.');
  if (state.local?.tasksFailed) notes.push('할 일은 이번에 찾지 못했어요.');
  if (state.kind === 'all') notes.push(...telegramFails());
  if (state.kind === TG_TEXT_KIND && state.tg?.text?.more) notes.push(`가장 잘 맞는 것부터 ${state.kindTotal}건까지 보여요. 낱말을 더 쓰면 좁혀져요.`);
  if (state.groups) notes.push('할 일은 미완료와 최근 완료만, Google 일정은 지난 3개월~앞 6개월의 제목·장소만 찾아요. 더 오래된 일정은 달력에서 찾아 주세요.');
  for (const n of notes) box.append(el('p', 'gs-foot', n));
  host.append(box);
  const again = prevActive && host.querySelector(`[role="option"][data-gs-key="${CSS.escape(prevActive)}"]`);
  if (again) setActive(host, again, {scroll: false});
  if (folderAsk.size) void loadFolders();
  if (noteAsk.size) void loadNoteMeta();
}
// 늦게 온 텔레그램 답은 그 묶음만 바꾸거나 맨 아래에 붙인다. 다시 다 그리면 누르고 있던 줄이 새 줄로 바뀌어 그 누름이 버려진다(PC).
const telegramFails = () => (state.tg?.failed || []).map(name => `${name} 이번에 찾지 못했어요.`);
function paintTelegram(host, where) {
  const all = host?.querySelector('.gs-chips [data-filter-value="all"]');
  if (all) all.textContent = chipOptions(state.groups)[0].label;
  const list = state.kind === 'all' && host?.querySelector('.gs-list'); if (!list) return;
  for (const key of TG_KINDS) {
    const old = list.querySelector(`[data-gs-group="${key}"]`), g = state.groups.find(x => x.key === key);
    if (!g?.total) old?.remove();
    else if (old) old.replaceWith(groupNode(g, where));
    else if (key === TELEGRAM_KIND && list.querySelector(`[data-gs-group="${TG_TEXT_KIND}"]`)) list.querySelector(`[data-gs-group="${TG_TEXT_KIND}"]`).before(groupNode(g, where));
    else list.append(groupNode(g, where));
  }
  host.querySelector('.gs-status')?.replaceChildren(...(list.children.length ? [] : [emptyEl()]));
  for (const text of telegramFails()) [...host.querySelectorAll('.gs-foot')].at(-1)?.before(el('p', 'gs-foot', text));
}
// 맨 위 묶음 하나(그날·사람): 다른 묶음과 같은 띠·줄 모양.
function topNode(key, iconName, label, count, where) {
  const sec = el('section', 'gs-group'); sec.setAttribute('role', 'group'); sec.dataset.gsGroup = key;
  const band = el('div', 'gs-band'); band.id = `gsBand-${where}-${key}`;
  band.append(icon(iconName), el('b', 'gs-band-name', label), el('span', 'gs-band-count', count));
  sec.setAttribute('aria-labelledby', band.id); sec.append(band); return sec;
}
function topRow(item, where, {iconName, title, meta = '', state: mark = ''}) {
  const row = el(item.run ? 'div' : 'p', 'gs-row'); row.id = `gsOpt-${where}-${++optionSeq}`;
  if (item.run) { row.setAttribute('role', 'option'); row.dataset.gsKey = item.key; rowsByKey.set(item.key, item); }
  const main = el('span', 'gs-row-main'), head = el('span', 'gs-row-head');
  head.append(title);
  if (mark) head.append(el('span', `gs-state gs-state-${mark}`, STATE_LABEL[mark]));
  main.append(head); if (meta) main.append(el('span', 'gs-row-meta', meta));
  row.append(icon(iconName), main); return row;
}
function dayNode(day, where) {
  const got = state.dayRead, sec = topNode('day', 'schedule', dayTitle(day), got ? String(got.rows.length) : '', where);
  if (!got) { sec.setAttribute('aria-busy', 'true'); sec.append(waitEl({rows: 3})); return sec; }
  for (const r of got.rows) sec.append(topRow({key: r.key, run: r.open && (() => dayModule().then(m => m.openDayRow(r, day)))}, where,
    {iconName: r.icon, title: el('span', 'gs-row-title', r.title), meta: r.meta, state: r.off ? 'cancelled' : r.done ? 'done' : ''}));
  if (got.failed) sec.append(el('p', 'gs-foot', '그날 기록 일부를 불러오지 못했어요.'));
  else if (!got.rows.length) sec.append(emptyEl());
  return sec;
}
function peopleNode(people, where) {
  const sec = topNode('people', 'person', '사람', String(people.length), where);
  for (const p of people) sec.append(topRow({key: `person:${p.id}`, run: () => peopleModule().then(m => m?.openPerson(p))}, where,
    {iconName: 'person', title: marked(p.name, state.words, 'gs-row-title'), meta: p.desc}));
  return sec;
}
function groupNode(g, where) {
  const sec = el('section', 'gs-group'); sec.setAttribute('role', 'group'); sec.dataset.gsGroup = g.key;
  const band = el('div', 'gs-band'); band.id = `gsBand-${where}-${g.key}`;
  band.append(icon(groupOf(g.key)?.icon), el('b', 'gs-band-name', g.label || groupOf(g.key)?.label), el('span', 'gs-band-count', countLabel(g.total, g.capped)));
  sec.setAttribute('aria-labelledby', band.id); sec.append(band);
  for (const item of g.items || []) sec.append(rowNode(item, g.key, where));
  if (!g.kindMode && g.total > (g.items?.length || 0)) {
    const more = el('div', 'gs-more', `${countLabel(g.total, g.capped)}건 모두 보기`);
    more.setAttribute('role', 'option'); more.id = `gsOpt-${where}-${++optionSeq}`; more.dataset.gsKey = `more:${g.key}`; more.dataset.gsMore = g.key;
    sec.append(more);
  }
  // 새 낱말의 답을 기다리는 앞 낱말의 줄: 자리와 건수만 지키고 누를 수 없다(다른 묶음은 이미 새 결과라 틀린 줄을 열 수 있다).
  if (TG_KINDS.includes(g.key) && !g.kindMode && state.phase === 'ready' && state.tg?.old && !(state.tg.fresh && g.key === TELEGRAM_KIND)) {
    sec.classList.add('is-old'); sec.setAttribute('aria-busy', 'true');
    for (const row of sec.querySelectorAll('[role="option"]')) { row.removeAttribute('role'); delete row.dataset.lockHere; }
  }
  if (g.kindMode && state.kindMore) {
    const more = el('div', 'gs-more', '더 보기');
    if (state.kindBusy) { more.setAttribute('aria-busy', 'true'); more.append(' ', waitInlineEl()); }
    more.setAttribute('role', 'option'); more.id = `gsOpt-${where}-${++optionSeq}`; more.dataset.gsKey = `next:${g.key}`; more.dataset.gsNext = g.key;
    sec.append(more);
  }
  return sec;
}
const rowsByKey = new Map();
// SEARCH-선택옮기기 ③(2026-10-28 10:44): 자료실 결과 줄마다 지금 들어 있는 폴더를 작게 '📁 회의자료'. 화면에 그린 자료의 폴더만 한 번에 읽는다
// (자료실과 같은 소유자 표 app_library_folder_items·app_library_folders, 읽기만). 검색할 때마다·자료가 바뀌면(옮긴 뒤) 다시 읽어 바로 바뀐다. 메모리만.
const docFolder = new Map(); let folderAsk = new Set(), folderSeq = 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function resetFolders() { docFolder.clear(); folderAsk = new Set(); folderSeq++; }
async function loadFolders() {
  const ids = [...folderAsk].filter(id => !docFolder.has(id) && UUID.test(id)); folderAsk = new Set();
  const api = window.KPTURuntime?.api; if (!ids.length || typeof api !== 'function') return;
  const mine = folderSeq; for (const id of ids) docFolder.set(id, '');
  try {
    const items = await api(`/rest/v1/app_library_folder_items?document_id=in.(${ids.map(encodeURIComponent).join(',')})&select=document_id,folder_id`);
    const fids = [...new Set((Array.isArray(items) ? items : []).map(x => x.folder_id).filter(id => UUID.test(id || '')))];
    const folders = fids.length ? await api(`/rest/v1/app_library_folders?id=in.(${fids.map(encodeURIComponent).join(',')})&select=id,name`) : [];
    if (mine !== folderSeq) return;
    const name = new Map((Array.isArray(folders) ? folders : []).map(f => [f.id, String(f.name || '')]));
    let any = false; for (const x of items || []) if (name.get(x.folder_id)) { docFolder.set(x.document_id, name.get(x.folder_id)); any = true; }
    if (any) paintAll();
  } catch { /* 폴더 표시는 덤이다. 못 읽으면 표시 없이 둔다. */ }
}
window.addEventListener('kptu:documents-changed', () => { if (docFolder.size) { resetFolders(); if (state.groups) paintAll(); } });
// 노트 결과의 폴더(노트 행 metadata의 folder_id·folder만, 자기 노트 owner 읽기 그대로). 잠근 노트 폴더가 있을 때만 읽는다. 메모리만.
const noteMeta = new Map(); let noteAsk = new Set(), noteSeq = 0;
async function loadNoteMeta() {
  const ids = [...noteAsk].filter(id => !noteMeta.has(id) && UUID.test(id)); noteAsk = new Set();
  const api = window.KPTURuntime?.api; if (!ids.length || typeof api !== 'function') return;
  const mine = noteSeq;
  try {
    const rows = await api(`/rest/v1/app_notes?kind=eq.note&id=in.(${ids.map(encodeURIComponent).join(',')})&select=id,folder_id:metadata->>folder_id,folder:metadata->>folder,habit:metadata->habit->>track,props`);
    if (mine !== noteSeq) return;
    for (const id of ids) noteMeta.set(id, {});
    for (const r of Array.isArray(rows) ? rows : []) noteMeta.set(r.id, {...(r.folder_id ? {folder_id: r.folder_id} : {}), ...(r.folder ? {folder: r.folder} : {}), ...(r.habit ? {habit: r.habit} : {}), ...(r.props ? {props: r.props} : {})});
    paintAll();
  } catch { /* 못 읽으면 잠근 폴더가 있는 동안 노트 결과는 '잠김'으로 둔다 */ }
}
// 노트 결과 하나를 가려야 하나: 잠근 폴더가 없거나 풀려 있으면 아니다. 폴더를 아직 모르면 가린다(읽은 뒤 다시 그림).
function noteLocked(item) {
  if (item.source !== 'note' || !lock.notesHidden()) return false;
  const meta = noteMeta.get(item.id);
  if (!meta) { noteAsk.add(item.id); return true; }
  return lock.noteHidden({metadata: meta});
}
// LIFE-L2(요청 4634, 확정 6번 '찾기에는 생활 표시로 남아 누르면 생활 화면'): 생활이 관리하는 폴더(옷장) 안 노트인지. 폴더 표는 노트 결과가 처음 그려질 때 한 번 읽고,
// 그런 폴더가 하나도 없는 사람은 더 읽지 않는다. 노트의 폴더는 위 noteMeta를 같이 쓴다.
let lifeMap = null, lifeRun = null, pastTag = () => ''; // pastTag(노트 meta) = 지난 식물·지난 옷이면 그 표시(계산은 life-plants-model.mjs·note-wardrobe-model.mjs, 생활 폴더가 있을 때만 불러온다)
function noteLife(item) {
  if (item.source !== 'note' || item.kind !== 'note') return null;
  if (!lifeMap) { void loadLife(); return null; }
  if (!lifeMap.size) return null;
  const meta = noteMeta.get(item.id);
  if (!meta) { noteAsk.add(item.id); return null; }
  return meta.habit ? HABIT_KIND : lifeMap.get(meta.folder_id) || null; // habit = 습관 근력 운동의 그날 내용(life-folders.mjs)
}
function loadLife() {
  return lifeRun ||= (async () => {
    const mine = noteSeq;
    try {
      const {readNoteFolders} = await import('./note-folders-data.js');
      const got = await readNoteFolders(window.KPTURuntime);
      if (mine !== noteSeq) return;
      if (got.ready && lifeFolderMap(got.folders).size) {
        const [{PAST, isPast}, {PAST_CLOTH, isPastCloth}, {effectiveProps}] = await Promise.all([import('./life-plants-model.mjs'), import('./note-wardrobe-model.mjs'), import('./note-props-model.mjs')]);
        if (mine !== noteSeq) return;
        pastTag = meta => { const kind = lifeMap?.get(meta.folder_id); return kind === 'plants' && isPast({props: meta.props}, effectiveProps(meta.folder_id, got.folders)) ? PAST : kind === 'wardrobe' && isPastCloth(meta, got.folders) ? PAST_CLOTH : ''; };
      }
      lifeMap = got.ready ? lifeFolderMap(got.folders) : new Map();
      if (lifeMap.size && state.groups) paintAll();
    } catch { lifeMap = new Map(); } finally { lifeRun = null; }
  })();
}
window.addEventListener('kptu:feature-lock-changed', () => { if (state.groups) paintAll(); });
window.addEventListener('kptu:basket-notes-restored', () => { noteMeta.clear(); noteSeq++; lifeMap = null; });
window.addEventListener('kptu:session-changed', () => { resetFolders(); noteMeta.clear(); noteSeq++; lifeMap = null; });
function rowNode(item, key, where) {
  const row = el('div', 'gs-row'); row.setAttribute('role', 'option'); row.id = `gsOpt-${where}-${++optionSeq}`;
  const k = `${item.source}:${item.id}`; row.dataset.gsKey = k; rowsByKey.set(k, item);
  row.append(icon(groupOf(groupKeyOfServer(item.kind) || key)?.icon || groupOf(key)?.icon));
  const main = el('span', 'gs-row-main');
  const head = el('span', 'gs-row-head');
  const locked = noteLocked(item) ? 'notes' : (item.source === 'telegram' || item.source === TG_TEXT_KIND) && lock.hides('telegram') ? 'telegram' : '';
  if (locked) { row.dataset.gsLocked = ''; row.dataset.lockHere = locked; head.append(el('span', 'gs-row-title', '잠김'), el('span', 'lk-open', '풀기')); main.append(head); row.append(main); return row; }
  head.append(marked(item.title, state.words, 'gs-row-title'));
  if (item.state && STATE_LABEL[item.state]) head.append(el('span', `gs-state gs-state-${item.state}`, STATE_LABEL[item.state]));
  if (noteLife(item)) head.append(el('span', 'row-tail gs-row-folder', pastTag(noteMeta.get(item.id)) || '생활'));
  if (item.source === 'document') { const f = docFolder.get(item.id); if (f) { const tail = el('span', 'row-tail gs-row-folder'); tail.append(iconNode('folder', {className: 'gs-folder-ico'}), ` ${f}`); head.append(tail); } else if (f === undefined) folderAsk.add(item.id); }
  main.append(head);
  const meta = [dateLabel(item), placeLabel(item)].filter(Boolean).join(' · ');
  if (meta) main.append(el('span', 'gs-row-meta', meta));
  if (item.snippet && item.matched_in !== 'title') {
    const snip = item.marks ? markedAt(item.snippet, item.marks) : marked(item.snippet, state.words, 'gs-row-snippet');
    if (item.where) snip.prepend(el('span', 'gs-row-where', item.where));
    // ② 첨부 안 글자: 자료(document)는 파일 안 글자(extracted_text), 메모는 사진 글자(ocr). 작은 글자 한 줄로만 밝힌다.
    if (item.matched_in === 'attachment') snip.prepend(el('span', 'gs-row-where', item.source === 'document' ? '파일 안 글자에서 찾음 · ' : '사진 글자 · '));
    main.append(snip);
  }
  row.append(main);
  return row;
}

// ---------- 활성 줄(↑↓) ----------
const options = host => [...(host?.querySelectorAll('[role="option"]') || [])];
function setActive(host, option, {scroll = true} = {}) {
  for (const o of options(host)) { o.classList.toggle('is-active', o === option); o.setAttribute('aria-selected', String(o === option)); }
  const input = inputFor(host);
  if (input) { if (option) input.setAttribute('aria-activedescendant', option.id); else input.removeAttribute('aria-activedescendant'); }
  if (option && scroll) option.scrollIntoView({block: 'nearest'});
}
function moveActive(host, step) {
  const list = options(host); if (!list.length) return;
  const at = list.findIndex(o => o.classList.contains('is-active'));
  const next = at < 0 ? (step > 0 ? 0 : list.length - 1) : Math.max(0, Math.min(list.length - 1, at + step));
  setActive(host, list[next]);
}
function activate(option) {
  if (!option) return;
  if (option.dataset.gsMore) { showAll(option.dataset.gsMore); return; }
  if (option.dataset.gsNext) { if (!state.kindBusy) void loadKind(option.dataset.gsNext); return; }
  if (option.dataset.lockHere != null) { lock.askHereFrom(option); return; } // S67-25: 잠긴 줄은 그 자리 PIN 창
  const item = rowsByKey.get(option.dataset.gsKey);
  if (item) openItem(item);
}

// ---------- 원본 열기(source 기준, 각 화면의 기존 여는 함수) ----------
let opening = 0;
function openItem(item) {
  if (item.href) { window.open(item.href, '_blank', 'noopener,noreferrer'); return undefined; } // 텔레그램의 그 메시지(찾기 화면은 그대로)
  if (item.run) { opening++; return closePanel().then(() => item.run()).catch(e => { console.error('search open', e?.name || 'Error'); }); }
  const life = noteLife(item);
  return openView(life ? {view: lifeViewOf(life), life: item.id} : openTarget(item));
}
async function openView(target) {
  if (!target) return;
  const mine = ++opening, find = {words: [...state.words], also: [...state.also]}; // 창을 닫기 전에 찾은 낱말을 받아 둔다
  await closePanel();
  const r = router(); if (!r) return;
  const loader = window.KPTUViewLoader;
  try {
    await loader?.load?.(target.view);
    if (mine !== opening) return;
    // NAV-원문열기나머지(S56-14): 다른 화면으로 가는 길은 모두 라우터 openFrom 한 길 — 그 화면이 처음 여는 상세(겹·창)가 같은 기록 칸을 써서
    // 뒤로가기 한 번이면 검색을 연 화면 그 자리로 돌아온다.
    if (target.life) { requestLifeOpen(target.life); await r.openFrom(target.view); }
    else if (target.view === 'basket') {
      // 생활 노트인지 아직 모르면(폴더 자리를 읽기 전에 누름) 여는 곳이 읽고 가른다.
      if (target.note === 'doc' && !(lifeMap && (!lifeMap.size || noteMeta.get(target.id)))) { await openNote(target.id); if (mine === opening) void revealFound(find.words, {also: find.also, view: router()?.current}); return; }
      if (target.note === 'doc') requestNoteDocOpen(target.id); else requestBasketNote(target.id);
      await r.openFrom('basket');
    } else if (target.view === 'library') { requestLibraryDocument(target.id); await r.openFrom('library'); }
    else if (target.view === 'reading') { window.KPTUReadingOpen = {id: target.id}; await r.openFrom('reading'); }
    else if (target.view === 'tasks') { requestTaskOpen(target.id); await r.openFrom('tasks'); }
    else if (target.view === 'projects') await window.KPTUAreaWindow?.open?.({id: target.id}); // MTG-프로젝트합치기 ①: 사업영역 관리 창
    else if (target.view === 'team') await r.openFrom('team', async () => {
      // S71-15 SEARCH-결과원문으로: 조직 기록·타임라인 결과는 그 기록 하나로(펴고·가운데·찾은 낱말 칠). 조직 결과는 조직만.
      if (!target.record) return window.KPTUWorkplace?.open?.(target.id);
      if (!window.KPTUWorkplace?.openRecord) await window.KPTUWorkplace?.load?.();
      return window.KPTUWorkplace?.openRecord?.(target.id, target.record, find);
    });
    else if (target.view === 'meetings') await r.openFrom('meetings', async () => {
      await window.__KPTU_MEETING_ROUND_DETAIL_READY__;
      await window.KPTUMeetingRoundDetail?.open?.(target.id);
    });
    else if (target.view === 'calls') await openCallSource(target.id, {workOnly: true}); // FORGET-원문열기·뒤로가기: 뒤로가기 한 번 = 검색 결과
    else if (target.view === 'telegram') await openTelegramSource(target.room, target.day, target.item);
    else if (target.view === 'calendar') await r.openFrom('calendar', async () => {
      await window.__KPTU_CALENDAR_INTERACTIONS_READY__;
      window.KPTUCalendarEvents?.open?.(target.id, target.calendarId);
    });
    // S71-15: 조직 기록(위)·통화·텔레그램(자기 원문 화면) 밖의 종류도 연 원문 자리에서 찾은 낱말을 칠하고 보이게 맞춘다.
    if (mine === opening && !['team', 'calls', 'telegram'].includes(target.view)) void revealFound(find.words, {also: find.also, view: target.view});
  } catch (e) { console.error('search open', e?.name || 'Error'); }
}

// ---------- 전용 화면(#searchView) ----------
// SEARCH-누른자리그대로(S71-07, 사용자 11/26 13:51 "노트에서처럼 검색창 클릭하고 검색 화면에서 검색창 위치가 같아야 함"): 폰 틀(~760px)에는
// 이 화면 안 검색 줄(← · 칸)이 없다. 칸은 앱 머리 줄 '전체 검색' 칸(#gsHeadInput) 하나이고, 홈에서 누른 그 칸이 같은 자리·같은 크기로 이 화면에서도
// 입력 칸이다(결과·안내만 아래 #searchView 본문에). 뒤로는 기기 뒤로가기·Esc(빈 칸). PC 틀은 상단 줄 칸 하나 + 이 화면 제목 줄(← · '검색 결과').
let view = null, viewBody = null;
function installView() {
  if (view) return view;
  const app = document.querySelector('#appView'); if (!app) return null;
  view = el('section', 'view-panel hidden gs-view'); view.id = 'searchView'; view.setAttribute('aria-label', '검색');
  const bar = el('div', 'gs-view-bar');
  const back = el('button', 'gs-back'); back.type = 'button'; back.setAttribute('aria-label', '검색 닫기'); back.append(el('span', null, '←')); back.firstChild.setAttribute('aria-hidden', 'true');
  back.addEventListener('click', () => { if (!router()?.back?.()) router()?.go?.('home', {source: 'delegated'}); });
  const head = el('h2', 'gs-view-title', '검색 결과');
  bar.append(back, head);
  viewBody = el('div', 'gs-view-body');
  view.append(bar, viewBody);
  app.append(view);
  router()?.on?.('search', enterView);
  return view;
}
// 주소의 종류(kind). 텔레그램은 그 기능이 있는 계정만.
const kindOf = kind => GROUPS.some(g => g.key === kind) && (!TG_KINDS.includes(kind) || telegramOn(knownFeatures())) ? kind : 'all';
function enterView() {
  const params = new URLSearchParams(location.search);
  const q = params.get('q'), kind = params.get('kind');
  if (q != null && q !== state.text) { state.kind = kindOf(kind); setText(q); }
  else if (kind && kind !== state.kind && kindOf(kind) === kind) chooseKind(kind);
  syncAddress();
  paintAll();
  if (!PC.matches && headInput && document.activeElement !== headInput.input) requestAnimationFrame(() => { if (router()?.current === 'search') headInput.input.focus({preventScroll: true}); });
}
function showAll(key) {
  state.kind = key; state.kindRows = null;
  if (state.phase === 'ready') void loadKind(key, {reset: true});
  if (router()?.current === 'search') { syncAddress(); paintAll(); return; }
  void closePanel().then(async () => {
    await window.KPTUViewLoader?.load?.('search');
    const u = new URL(location.href); u.searchParams.set('q', state.text.trim()); u.searchParams.set('kind', key);
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    router()?.go?.('search', {source: 'delegated'});
  });
}
// 검색 화면에 있는 동안 주소에 q·kind를 둔다(새로고침·뒤로 가기 복원). 다른 화면으로 가면 지운다.
function syncAddress() {
  if (router()?.current !== 'search') return;
  const u = new URL(location.href);
  if (state.text.trim()) u.searchParams.set('q', state.text.trim()); else u.searchParams.delete('q');
  if (state.kind !== 'all') u.searchParams.set('kind', state.kind); else u.searchParams.delete('kind');
  const next = u.pathname + u.search + u.hash;
  if (next !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', next);
}
window.addEventListener('kptu:view-changed', e => {
  if (e.detail?.view === 'search') return;
  const u = new URL(location.href);
  if (u.searchParams.has('q') || u.searchParams.has('kind')) { u.searchParams.delete('q'); u.searchParams.delete('kind'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); }
  if (panelOpen) void closePanel();
});

// ---------- 검색칸(상단 줄·전용 화면 공용 모양) ----------
const inputs = new Set();
function makeInput(id, cls) {
  const wrap = el('div', `gs-field ${cls}`);
  const label = el('label', 'a11y-only', '전체 검색'); label.htmlFor = id;
  const input = el('input', 'gs-input'); input.id = id; input.type = 'search'; input.placeholder = '전체 검색'; input.autocomplete = 'off';
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false');
  input.enterKeyHint = 'search'; input.spellcheck = false;
  // 요청 4512번(2026-12-16 사용자 '어디서든 범위를 예측할 수 있게, 화면 안 검색이면 범위를 검색창에 분명히'): 화면 찾기 칸에 글자를 치면
  // 안내글(‘노트에서 찾기’)이 사라져도 칸 오른쪽 끝에 작은 회색 '노트에서'가 남는다(전체 검색 칸에는 없음). 글자는 syncScope가 채운다.
  const tag = el('span', 'gs-scope-tag'); tag.setAttribute('aria-hidden', 'true');
  wrap.append(icon('search', 'gs-field-icon'), label, input, tag);
  const entry = {wrap, input, tag};
  inputs.add(entry);
  input.addEventListener('input', () => {
    wrap.classList.toggle('gs-has-text', !!input.value);
    if (scoped(input)) { entry.sent = input.value; scope.apply(input.value); return; }
    if (input === sfInput?.input) return;
    setText(input.value); if (input === slotInput?.input && router()?.current !== 'search') openPanel();
  });
  input.addEventListener('keydown', e => { if (scoped(input)) scopeKey(e, input); else onKey(e, input); });
  return entry;
}
function syncInputs() { for (const {input} of inputs) if (!scoped(input) && input !== sfInput?.input && input.value !== state.text && document.activeElement !== input) input.value = state.text; }
function hostFor(input) { return input === slotInput?.input && router()?.current !== 'search' ? panelBody : viewBody; }
function inputFor(host) { return host === panelBody ? slotInput?.input : host === viewBody ? (PC.matches && slotInput ? slotInput.input : headInput?.input) : null; }
function onKey(e, input) {
  const host = hostFor(input);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (host === panelBody && !panelOpen) { if (state.text.trim()) openPanel(); return; }
    e.preventDefault(); moveActive(host, e.key === 'ArrowDown' ? 1 : -1); return;
  }
  if (e.key === 'Enter') {
    const active = host?.querySelector('[role="option"].is-active');
    e.preventDefault();
    if (active) activate(active);
    return;
  }
  if (e.key === 'Escape') {
    if (host === panelBody && panelOpen) { e.preventDefault(); e.stopPropagation(); void closePanel(); return; }
    if (input.value) { e.preventDefault(); input.value = ''; setText(''); return; }
    // 폰 틀 머리 줄 칸(S71-07): 빈 칸에서 Esc = 뒤로(전체 검색 화면을 닫고 이전 화면 — 기기 뒤로가기와 같음).
    if (input === headInput?.input && router()?.current === 'search') { e.preventDefault(); input.blur(); if (!router()?.back?.()) router()?.go?.('home', {source: 'delegated'}); }
  }
}

// ---------- 상단 줄 결과 창(PC) ----------
let slotInput = null, panel = null, panelBody = null, panelOpen = false, stopFollow = null, panelLayer = null;
function mountSlot() {
  const slot = document.querySelector('[data-search-slot]');
  if (!slot || slotInput) return;
  slotInput = makeInput('gsTopInput', 'gs-top-field');
  slot.append(slotInput.wrap);
  panel = el('div', 'gs-panel'); panel.id = 'gsPanel'; panel.hidden = true; panel.setAttribute('aria-label', '검색 결과 창');
  panelBody = el('div', 'gs-panel-body'); panel.append(panelBody);
  document.body.append(panel);
  slotInput.input.setAttribute('aria-controls', 'gsList-panel');
  slotInput.input.addEventListener('focus', () => { if (scoped(slotInput.input)) return; if (state.text.trim() && router()?.current !== 'search') openPanel(); });
  panel.addEventListener('mousedown', e => { if (e.target.closest('[role="option"],button')) e.preventDefault(); });
}
function placePanel() { if (panel && slotInput) placeAnchored(panel, slotInput.wrap, {maxWidth: 560, maxHeight: 560, minHeight: 200}); }
function openPanel() {
  if (!panel || panelOpen || !PC.matches || router()?.current === 'search' || scope) { paintAll(); return; }
  panelOpen = true; panel.hidden = false; slotInput.input.setAttribute('aria-expanded', 'true');
  placePanel();
  stopFollow = followAnchor(panel, slotInput.wrap, {place: placePanel, lost: () => void closePanel()});
  panelLayer = router()?.layer?.open?.('search-panel', {close: () => { panelLayer = null; hidePanel(); return true; }}) || null;
  paintAll();
}
function hidePanel() {
  if (!panelOpen) return;
  panelOpen = false; panel.hidden = true; clearAnchored(panel); stopFollow?.(); stopFollow = null;
  slotInput?.input.setAttribute('aria-expanded', 'false'); slotInput?.input.removeAttribute('aria-activedescendant');
}
// 닫고, 기록 1칸이 되돌아간 뒤 끝난다(다음 화면 이동이 되돌림과 섞이지 않게).
function closePanel() {
  const layer = panelLayer; panelLayer = null;
  const wasOpen = panelOpen; hidePanel();
  if (!wasOpen || !layer) return Promise.resolve();
  const onTop = history.state?.kptuLayers?.at?.(-1) === 'search-panel';
  return new Promise(resolve => {
    if (!onTop) { layer.close(); resolve(); return; }
    let done = false; const finish = () => { if (done) return; done = true; queueMicrotask(resolve); };
    window.addEventListener('popstate', finish, {once: true});
    setTimeout(finish, 600);
    layer.close();
  });
}
document.addEventListener('pointerdown', e => {
  if (!panelOpen) return;
  if (panel.contains(e.target) || slotInput?.wrap.contains(e.target)) return;
  // 노트 [폴더로 옮기기 ›]의 폴더 고르기 창과, 그 창 [+ 새 폴더 만들어 넣기]의 이름 묻는 작은 창(S61-46) — 결과 창은 그대로 둔다
  // (작은 창은 자기 기록 칸을 따로 걷어 내므로, 여기서 결과 창까지 닫으면 뒤로가기가 두 번 겹친다).
  if (e.target.closest?.('.lu-move-picker, [data-fd-sheet], .kptu-ask, .lk-here')) return; // S67-25: 그 자리 PIN 창도 · S69-62 폴더 고르기 창(folder-dest-sheet.js)
  void closePanel();
}, true);
PC.addEventListener('change', () => { if (!PC.matches && panelOpen) void closePanel(); paintAll(); });

// MENU-자리나머지: 결과 줄 메뉴를 연 채 다시 그려도(다시 찾기·자료 바뀜 알림) 열린 메뉴는 같은 결과 창(결과 창·전용 화면)의 같은 줄 새 칸에 붙는다(공용 keepMenus).
let rowMenu = null; // 결과 줄 메뉴(처음 열 때 만든다)
function paintAll() { keepMenus(rowMenu ? [rowMenu] : [], {attrs: ['data-gs-key'], zones: ['.gs-panel, #searchView']}, paintAllNow); }
function paintAllNow() {
  if (panelOpen) paint(panelBody, 'panel');
  if (view && router()?.current === 'search') paint(viewBody, 'view');
  const where = view?.querySelector('.gs-view-title');
  if (where) where.textContent = state.text.trim() ? `‘${state.text.trim()}’ 검색 결과` : '검색 결과';
}
// SEARCH-선택옮기기(1차, LIB-후속1 ②): 자료실 결과 줄을 우클릭(폰은 꾹 누르기 = 브라우저 contextmenu)하면 작은 메뉴.
// 맨 위 [선택], 자료실 결과가 여럿이면 [자료실 결과 n개 모두 고르기], [열기]. 고르면 자료실 화면의 같은 선택 모드(같은 메뉴·폴더로 옮기기·분류 바꾸기·지우기)로
// 넘어가 그 자료들이 고른 채로 열린다(선택·옮기기 부품을 따로 만들지 않음).
// NOTE-탐색기 후속 ⑥(10:44 ②): 노트 결과 줄도 같은 메뉴를 연다. 노트는 노트 폴더, 자료실 자료는 자료실 폴더라 종류별로 나눠 묻는다 —
// 노트는 [폴더로 옮기기 ›]·[노트 결과 n개 폴더로 옮기기 ›]가 노트 화면과 같은 폴더 나무 고르기 창(note-folder-pick.js → folder-dest-sheet.js, [파일] '옮길 곳' 창과 같은 창)을 열어
// 그 자리에서 옮기고('옮겼어요 노트 n개 → 📁 이름 · 되돌리기'), 자료실 자료는 [자료실 결과 n개 모두 고르기](노트 줄 메뉴에도 있음)로 자료실 선택 모드에
// 넘겨 자료실 폴더를 고른다. 자료실 줄 메뉴는 그대로([선택]·[모두 고르기]·[열기]).
// 할 일·일정 등 폴더 없는 종류의 결과는 메뉴가 없다(고를 수 없음).
const docKeys = host => [...(host?.querySelectorAll('[role="option"][data-gs-key^="document:"]') || [])].map(o => o.dataset.gsKey);
const isNoteDoc = key => rowsByKey.get(key)?.source === 'note' && rowsByKey.get(key)?.kind === 'note';
const noteKeys = host => [...(host?.querySelectorAll('[role="option"][data-gs-key^="note:"]') || [])].map(o => o.dataset.gsKey).filter(isNoteDoc);
const resultsHost = key => document.querySelector(`[role="option"][data-gs-key="${CSS.escape(key)}"]`)?.closest('.gs-panel, #searchView');
const OPEN_ROW = '<button type="button" data-gs-act="open">열기</button>';
function gsRowMenu() {
  if (rowMenu) return rowMenu;
  rowMenu = createAnchoredMenu({id: 'gsRowMenu', className: 'lu-more-panel gs-row-menu', label: '검색 결과 메뉴', historyKey: 'kptuSearchRowMenu',
    parent: t => t.closest('.gs-panel, #searchView') || document.body, key: t => t.dataset.gsKey,
    render: key => {
      const host = resultsHost(key), docs = docKeys(host), notes = noteKeys(host);
      if (isNoteDoc(key)) {
        return `<button type="button" data-gs-act="note-move">폴더로 옮기기…</button>${notes.length > 1 ? `<button type="button" data-gs-act="note-all">노트 결과 ${notes.length}개 폴더로 옮기기…</button>` : ''}${docs.length && fullApp() ? `<button type="button" data-gs-act="all">업무 자료 결과 ${docs.length}개 모두 선택</button>` : ''}${OPEN_ROW}`;
      }
      if (!fullApp()) return OPEN_ROW; // 이용자 기능 줄이기(이슈 5071): 업무 자료는 보기만
      // 빠짐11: 자료실 자료도 검색 결과 안에서 바로 폴더로(자료실 화면으로 넘어가지 않음) — 이 자료 하나, 또는 자료실 결과 모두.
      return `<button type="button" data-gs-act="pick">선택</button><button type="button" data-gs-act="doc-move">폴더로 옮기기…</button>${docs.length > 1 ? `<button type="button" data-gs-act="doc-all">업무 자료 결과 ${docs.length}개 폴더로 옮기기…</button><button type="button" data-gs-act="all">업무 자료 결과 ${docs.length}개 모두 선택</button>` : ''}${OPEN_ROW}`;
    },
    onAction: (button, active) => {
      const act = button.dataset.gsAct, option = active.trigger, item = rowsByKey.get(active.id);
      if (!item) return;
      if (act === 'open') { activate(option); return; }
      const host = option.closest('.gs-panel, #searchView');
      if (act === 'note-move' || act === 'note-all') {
        const keys = act === 'note-all' ? noteKeys(host) : [active.id];
        void moveNoteResults(option, keys.map(k => rowsByKey.get(k)?.id).filter(Boolean));
        return;
      }
      if (act === 'doc-move' || act === 'doc-all') {
        const keys = act === 'doc-all' ? docKeys(host) : [active.id];
        void moveDocResults(option, keys.map(k => rowsByKey.get(k)?.id).filter(Boolean));
        return;
      }
      const keys = act === 'all' ? docKeys(host) : [active.id];
      void selectInLibrary(keys.map(k => rowsByKey.get(k)?.id).filter(Boolean));
    }});
  return rowMenu;
}
// 노트 결과를 노트 폴더로(그 자리에서). 폴더 표가 아직 없으면 노트 화면과 같은 안내 한 줄.
async function moveNoteResults(anchor, ids) {
  if (!ids.length) return;
  const rt = window.KPTURuntime, owner = rt?.session?.read?.()?.user?.id;
  const {loadNoteFolders, openNoteFolderPicker, moveNotesToFolder} = await import('./note-folder-pick.js');
  const {ready, folders} = await loadNoteFolders(rt).catch(() => ({ready: false, folders: []}));
  if (owner !== rt?.session?.read?.()?.user?.id || !anchor.isConnected) return;
  if (!ready) { notify('노트 폴더를 읽지 못했어요. 잠시 뒤 다시 해 주세요.', {error: true}); return; }
  openNoteFolderPicker({anchor, folders, count: ids.length, onPick: async folder => {
    const result = await moveNotesToFolder(ids, folder, {rt, folders});
    if (owner !== rt?.session?.read?.()?.user?.id) return;
    const n = result.done.length;
    if (!n) { notify('노트를 옮기지 못했어요. 다시 해 주세요.', {error: true}); return; }
    window.dispatchEvent(new CustomEvent('kptu:basket-notes-restored'));
    notify(`옮겼어요 노트 ${n}개 → ${result.place}${result.failed.length ? ` · ${result.failed.length}개는 못 옮김` : ''}`, {label: `노트 폴더 옮기기 ${n}개`,
      undo: result.undo ? async () => { const ok = await result.undo(); window.dispatchEvent(new CustomEvent('kptu:basket-notes-restored')); return ok; } : null});
  }});
}
// 자료실 결과를 자료실 폴더로(그 자리에서). 옮긴 뒤 결과 줄의 '📁 이름'이 바로 바뀌고 자료실 화면도 새 폴더 자리로 다시 그린다.
async function moveDocResults(anchor, ids) {
  if (!ids.length) return;
  const rt = window.KPTURuntime, owner = rt?.session?.read?.()?.user?.id;
  const {loadLibraryFolders, openLibraryFolderPicker, moveLibraryDocsToFolder} = await import('./library-folder-pick.js');
  const loaded = await loadLibraryFolders(ids, rt);
  if (owner !== rt?.session?.read?.()?.user?.id || !anchor.isConnected) return;
  if (!loaded.ready) { notify('업무 자료 폴더를 읽지 못했어요. 잠시 뒤 다시 해 주세요.', {error: true}); return; }
  const changed = () => { window.dispatchEvent(new CustomEvent('kptu:library-folders-changed')); window.dispatchEvent(new CustomEvent('kptu:documents-changed')); };
  // S69-62: 고르기 창은 [파일] '옮길 곳' 창과 같은 창 — [새 폴더]는 고른 폴더 안에 만들고 그 폴더를 고른다(옮기기는 [여기에 옮기기]로만).
  const put = async folder => {
    const result = await moveLibraryDocsToFolder(ids, folder, {rt, loaded});
    if (owner !== rt?.session?.read?.()?.user?.id) return;
    const n = result.done.length;
    if (!n && !result.failed.length) { notify(`이미 ${result.place}에 있어요.`); return; }
    if (!n) { notify('자료를 옮기지 못했어요. 다시 해 주세요.', {error: true}); return; }
    changed();
    notify(`옮겼어요 ${n}개 → ${result.place}${result.failed.length ? ` · ${result.failed.length}개는 못 옮김` : ''}`, {label: `자료 폴더 옮기기 ${n}개`,
      undo: result.undo ? async () => { const ok = await result.undo(); changed(); return ok; } : null});
  };
  openLibraryFolderPicker({anchor, folders: loaded.folders, itemFolder: loaded.itemFolder, docs: ids, loaded, onPick: put});
}
async function selectInLibrary(ids) {
  if (!ids.length) return;
  const mine = ++opening;
  await closePanel();
  const r = router(); if (!r) return;
  try { await window.KPTUViewLoader?.load?.('library'); } catch { return; }
  if (mine !== opening) return;
  requestLibrarySelection(ids); r.go('library', {source: 'delegated'});
}
document.addEventListener('contextmenu', e => {
  const option = e.target.closest?.('.gs-panel [role="option"][data-gs-key^="document:"], #searchView [role="option"][data-gs-key^="document:"], .gs-panel [role="option"][data-gs-key^="note:"], #searchView [role="option"][data-gs-key^="note:"]');
  if (!option || e.shiftKey || !rowsByKey.has(option.dataset.gsKey)) return;
  if (option.dataset.gsKey.startsWith('note:') && !isNoteDoc(option.dataset.gsKey)) return;
  e.preventDefault(); e.stopPropagation();
  window.KPTUContextMenu?.pinAt?.(option, e.clientX, e.clientY);
  gsRowMenu().open(option);
}, true);
// 결과 줄 누르기(결과 창·전용 화면 공용).
document.addEventListener('click', e => {
  const option = e.target.closest?.('.gs-panel [role="option"], #searchView [role="option"]');
  if (!option) return;
  e.preventDefault(); activate(option);
});

// ---------- 화면 찾기(UI-검색창하나로 S70-54 → S70-57, 설계 docs/design/one-search-bar.md) ----------
// 2026-11-26 사용자: "전체 검색은 홈에만 있으면 됨 / 메뉴별 검색창은 그 메뉴에서 찾기로 통일 / 검색창은 하나로만".
// 지금 화면에 등록된 찾기(screen-find.js)가 있으면 맨 위 칸(PC 상단 줄 #gsTopInput, 폰 틀 앱 머리 줄 #gsScreenInput)은 그 화면 찾기다:
// 안내글은 그 화면 것('노트에서 찾기'), 치면 그 화면이 원래 쓰던 걸러 내기 함수(apply), Enter는 화면 몫(apply(q, {submit: true})).
// '전체 검색'은 홈(과 전체 검색 화면 자신)에서만이다. 찾기가 등록되지 않은 다른 화면(내 프로필·쓰는 법 등)은 맨 위 칸 자체가 없다(hidden).
// 폰(600px 미만)은 머리 줄이 좁아 돋보기 하나 → 누르면 화면 이름 자리에 칸이 펼쳐진다(비운 채 머리 줄 밖을 누르거나 Esc면 다시 돋보기).
let scope = null, scopeKeyNow = null, sfInput = null, sfOpen = null;
const ALL_VIEWS = new Set(['home', 'search']);
function scoped(input) { return !!scope && !!input && (input === slotInput?.input || input === sfInput?.input); }
const shellHead = () => sfInput?.wrap.closest('.mobile-shell-header');
function mountScreenFind() {
  const slot = document.querySelector('[data-screen-find-slot]');
  if (!slot || sfInput) return;
  sfInput = makeInput('gsScreenInput', 'gs-screen-field');
  sfOpen = el('button', 'sf-open'); sfOpen.type = 'button'; sfOpen.append(icon('search', 'gs-icon'));
  sfOpen.addEventListener('click', openPhoneFind);
  slot.append(sfOpen, sfInput.wrap);
  // V93-FT1: 앱 머리 줄에 돋보기가 붙었다 — 같은 머리 줄에 단추를 올리는 menu-sub-tabs.js가 같은 일 안에서 다시 잰다(screen-find.js와 같은 알림).
  window.dispatchEvent(new CustomEvent('kptu:head-tools-changed'));
}
function openPhoneFind() { shellHead()?.classList.add('sf-open'); sfInput?.input.focus({preventScroll: true}); }
function closePhoneFind() { shellHead()?.classList.remove('sf-open'); }
function syncScope(next) {
  const current = router()?.current;
  scope = current === 'search' ? null : next;
  const key = scope?.key || null, moved = key !== scopeKeyNow;
  const label = scope ? scope.label : '전체 검색';
  // 맨 위 칸이 아무 찾기도 아닌 화면(홈·전체 검색 밖이면서 화면 찾기 없음)은 칸을 두지 않는다.
  // 요청 4512번: 메뉴 화면은 자기 찾기가 없어도 screen-find.js가 '<화면 이름>에서 찾기'(화면 안 글자 찾기)를 주므로 칸이 사라지지 않는다 —
  // 칸이 없는 곳은 메뉴 밖 화면(내 프로필·설정 등)뿐이다.
  if (slotInput) slotInput.wrap.hidden = !scope && !ALL_VIEWS.has(current || 'home');
  const where = scope ? scopeWhere(scope.label) : '';
  const sfBefore = sfInput?.input.value ?? '';
  for (const entry of [slotInput, sfInput]) {
    if (!entry) continue;
    const {input, wrap} = entry;
    input.placeholder = label;
    const tag = wrap.querySelector('label'); if (tag) tag.textContent = label;
    if (key) input.dataset.screenFind = key; else delete input.dataset.screenFind;
    if (scope) input.removeAttribute('aria-controls'); else if (entry === slotInput) input.setAttribute('aria-controls', 'gsList-panel');
    // 화면이 스스로 찾기 글자를 바꿨으면(다른 화면이 걸러 열기·로그인 바뀜 등) 칸에 커서가 있어도 맞춘다.
    const want = scope ? String(scope.value() ?? '') : entry === sfInput ? '' : state.text;
    if (moved || document.activeElement !== input || (scope && input.value !== want && input.value === entry.sent)) input.value = want;
    entry.sent = scope ? want : '';
    if (entry.tag) { entry.tag.textContent = where; wrap.style.setProperty('--gs-tag-ch', String([...entry.tag.textContent].length)); }
    wrap.classList.toggle('gs-has-text', !!input.value);
  }
  if (sfOpen) sfOpen.setAttribute('aria-label', label);
  if (scope && panelOpen) void closePanel();
  // S73-140: 화면이 스스로 찾기 글자를 넣으면(사진 정보 칸 '찾는 말' 칩 누르기 등) 폰 머리 줄 칸도 열어 그 글자가 보이게 한다.
  const sfSet = !!scope && !!sfInput?.input.value && sfInput.input.value !== sfBefore;
  if (moved || sfSet) shellHead()?.classList.toggle('sf-open', !!scope && !!sfInput?.input.value);
  scopeKeyNow = key;
}
// '노트에서 찾기' → '노트에서'(칸 오른쪽 끝 작은 범위 글자). '…에서 찾기' 꼴이 아니면 그대로.
function scopeWhere(label) { const t = String(label || '').trim(); return /에서 찾기$/.test(t) ? t.replace(/ 찾기$/, '') : t; }
function scopeKey(e, input) {
  if (e.isComposing) return;
  if (e.key === 'Enter') { e.preventDefault(); scope.apply(input.value, {submit: true}); return; }
  if (e.key === 'Escape') {
    if (input.value) { e.preventDefault(); input.value = ''; scope.apply(''); return; }
    if (input === sfInput?.input) { input.blur(); closePhoneFind(); }
  }
}
document.addEventListener('pointerdown', e => {
  // 폰: 비운 칸은 머리 줄 밖을 누르면 다시 돋보기(포커스가 저절로 옮겨 가는 것으로는 접지 않는다 — 화면이 다시 그리며 커서를 옮겨도 칸은 그대로).
  const head = shellHead();
  if (head?.classList.contains('sf-open') && !sfInput.input.value && !head.contains(e.target)) closePhoneFind();
}, true);
window.addEventListener('kptu:view-changed', () => { if (!sfInput?.input.value) closePhoneFind(); });
// '/'·Ctrl+K(keyboard-keys.js): 폰 틀에서 지금 화면에 찾기가 있으면 그 칸을 연다.
function focusScreenFind() {
  if (!scope || PC.matches || !sfInput) return false;
  openPhoneFind(); sfInput.input.select?.();
  return true;
}

// ---------- 폰 틀 머리 줄 '전체 검색' 칸 ----------
// S70-57(사용자 11/26 "전체 검색은 홈에만"): 칸은 폰 틀(~760px) 앱 머리 줄 하나이고 홈과 전체 검색 화면에서만 보인다(topbar-actions.css). PC 틀은 상단 줄 검색칸.
// S71-41 HOME-머리한줄: 홈에서는 이 칸 줄을 그리지 않는다(머리 줄 자체가 없음, topbar-actions.js) — 입구는 홈 날짜 머리줄 끝 돋보기(openHere).
// S71-07 SEARCH-누른자리그대로: 누르는 단추가 아니라 처음부터 입력 칸이다. 홈에서 누르면(포커스) 그 칸 그대로 전체 검색 화면으로 가고(결과·안내는 아래),
// 칸은 자리·크기가 바뀌지 않는다(노트 '노트에서 찾기'와 같은 머리 줄 칸 — 같은 makeInput 부품). 홈으로 돌아오면 칸은 비운 원래 상태.
let headInput = null;
function mountMenuEntry() {
  const host = document.querySelector('[data-search-entry]');
  if (!host || headInput) return;
  headInput = makeInput('gsHeadInput', 'gs-menu-entry');
  headInput.input.setAttribute('aria-controls', 'gsList-view');
  headInput.input.addEventListener('focus', () => { if (!PC.matches && router()?.current !== 'search') void openSearchView(); });
  host.append(headInput.wrap);
}
// S71-41 HOME-머리한줄: 폰 틀 홈에는 이 칸 줄이 없고 날짜 머리줄 끝 돋보기(journal.js)가 입구다. 누르면 전체 검색 화면으로 바꾸고(같은 첫 줄 자리)
// 이 칸에 바로 커서를 둔다 — 누른 그 순간에 커서를 두어야 폰 자판이 뜬다(화면 바꾸기는 모듈을 받았으면 바로 끝남). PC 틀은 맨 위 줄 칸에 커서.
function openHere() {
  if (PC.matches) { slotInput?.input.focus(); return; }
  if (router()?.current !== 'search') router()?.go?.('search', {source: 'delegated'});
  headInput?.input.focus({preventScroll: true});
}
async function openSearchView() {
  await window.KPTUViewLoader?.load?.('search');
  if (router()?.current !== 'search') router()?.go?.('search', {source: 'delegated'});
}
// 전체 검색 화면에서 다른 화면(뒤로가기로 홈 등)으로 가면 머리 줄 칸은 처음 상태(빈 칸·커서 없음)로 돌아간다. PC 틀은 상단 줄 칸이 화면을 넘어 이어지므로 그대로.
let lastView = null;
window.addEventListener('kptu:view-changed', e => {
  const next = e.detail?.view || null, was = lastView; lastView = next;
  if (was !== 'search' || next === 'search' || PC.matches || !headInput) return;
  if (document.activeElement === headInput.input) headInput.input.blur();
  if (state.text) setText('');
  headInput.input.value = '';
});

window.addEventListener('kptu:session-changed', () => { seq++; clearTimeout(timer); state = fresh(); kindServer = []; rowsByKey.clear(); for (const {input} of inputs) input.value = ''; void closePanel(); paintAll(); });

mountSlot();
mountMenuEntry();
mountScreenFind();
installView();
onScreenFind(syncScope);
window.KPTUGlobalSearch = {set: setText, state: () => ({...state}), focusScreenFind, openHere};
window.__KPTU_GLOBAL_SEARCH_READY__ = Promise.resolve(true);
})();
