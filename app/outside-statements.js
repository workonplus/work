import {waitHtml, waitInlineHtml, failHtml, emptyHtml} from './wait-state.js';
import {createAnchoredMenu, anyMenuOpen, whenMenusClosed} from './anchored-menu.js';
import {createOutsideSearch} from './outside-search.js';
import {createMovePicker} from './library-move-picker.js';
import {GROUPS, PAGE_SIZE, normalizeCatalog, enabledKeys, ownSourceRows, groupPosts, postView, sourceState, feedWhen, intlSplitOn, splitIntl, INTL_LABEL, OS_HEAD_MENU, OS_SET_ACT, OS_SET_TITLE, osSetItems} from './outside-statements-model.mjs';
import {isRoomKey, readNewsRooms, roomSources, withRooms, keysWithRooms} from './news-rooms.js';
import {viewPrefs} from './view-prefs.js';
import {mountSplitResize} from './split-resize.js';
import {paintReadWidth} from './reading-width.js'; // READ-본문폭
import {SPLIT_QUERY, NARROW_QUERY} from './screen-width.mjs';
import {followPane} from './follow-pane.js';
import {foldSpot} from './fold-spot.js';
import {hasNewsItem, takeNewsTab, takeNewsOpen} from './news-request.mjs';
import {itemView, whenOf} from './news-clipping-model.mjs';
import {TEXT_TABS, pickRows, pickName, pickIsSet, SAVED_TAB_IDS, keepNowTab, startTab, openTabFor, itemKey, isUuid, interestHit, dateText, MEDIA_ALL, keepMedia, outsideKeysOf, newsKeysOf, mergeFeed, tabForItem, removeRows, removePlan, mediaAfterRemove, mediaOfItem, MEDIA_REMOVE_LABEL} from './now-model.mjs';
import {outsideColor, outsideBar, newsColor, newsBar, postTag, newsTag, tagLabel} from './news-colors.mjs';
import {rowHtml, runsHtml, daysListHtml, leadText} from './news-row.mjs';
import {foldRuns, liftRelated, LIFT_LABEL} from './news-fold.mjs';
import {ensureReads, readState, markRead, onReads} from './news-reads.js';
import {createNowDetail} from './now-detail.js';
import {shortDay} from './text-highlights-model.mjs';
import {notify, askConfirm} from './small-notice.js';
import {openTelegramItem} from './source-open.js';
import {createNowInterests} from './now-interests.js';
import {createNowHidden} from './now-hidden.js';
import {bindNowRows, hoverActsHtml} from './now-row-acts.js';
import {freshRead} from './quick-act.js';
import {readOutsideMarks, canDeleteNews} from './now-marks.js';
import {readOutsideArticles, readOutsideOne, readNewsArticles, readNewsOne, findNewsArticles, findOutsideArticles} from './feed-shared.js';
import {createFind} from './news-find.js';
import {FIND_LIMIT, FIND_EMPTY, FIND_SHORT, findTab, sinceIso, mergeFound} from './news-find-model.mjs';
import {chevHtml} from './fold-chevron.mjs';
import {newsPage} from './feed-shared-model.mjs';
import {sortByName} from './name-order.mjs';
// UI-검색창하나로(S70-54): 찾기 칸은 맨 위 칸(화면 찾기 등록), [매체 ▾]·⋯는 맨 위 줄 단추 자리(screen-find.js 상자)로.
import {registerScreenFind, refreshScreenFind, toolsBox, noteBox, onScreenFind, finderOf} from './screen-find.js';
// OUTSIDE-바깥성명 ④ 화면 1(설계 docs/design/outside-statements.md 4절): #outsideView의 유일한 그리기 주인(News 메뉴 껍데기 — S51-17 P5에서 메뉴 이름 'News'·주소 ?view=news).
// S51-8 NEWS-전면개편 P4b(설계 docs/design/news-overhaul.md 6.1·6.3·6.4절, 시안 docs/design/mockups/news-overhaul.html ①·③):
// - RTB2(2026-12-10 사용자 결정, 요청 3992): 이 화면 안 [글|밑줄|메모] 탭 줄은 없앴다. 이 화면은 늘 글(안쪽 칸 전체·사회운동·언론, 묶음은 ▾ [매체: …] 맨 위 줄)이고,
//   밑줄·메모는 [읽기] 아래 막대(read-bar.js)의 [밑줄]·[메모] — 저장한 글 화면이 읽을 거리·저장한 글 어디서 남겼든 모아 본다.
//   좌우 밀기 = 탭 이동(글 줄 위 밀기는 숨기기·보관이 갖는다). 고른 탭은 서버 view_prefs.news_tab. news_tab이 없으면 옛 now_tab을 바꿔 한 번 옮긴다(옛 값은 지우지 않음).
// - 위 줄: 찾기 칸 하나 'News 찾기 — 제목·문장'. 탭마다 한 길(S63-11): [전체]·[언론]은 서버 찾기(news-find.js — 최근 30일 + 보관한 글의 제목·한국어 제목·요약),
//   [사회운동]·[보관]·[밑줄]은 지금 보이는 목록에서 제목 거르기 + Enter = 문장 찾기(app_outside_search·expand — 결과 칸은 outside-search.js)
//   + [매체: 전체 ▾](자료실 분류 창과 같은 부품 library-move-picker.js, 묶음 → 매체, 화면 메모리만) + ⋯(지금 채우기·단체 켜고 끄기·매체 켜고 끄기·키워드·별표 폴더·관심 주제).
// - 줄: 날짜 묶음 → 흰 상자 안 줄(news-row.mjs). 매체 색 띠·같은 색 이름·분류 꼬리표·시각·별표(news-colors.mjs). 안 읽은 글 굵게·읽은 글 흐리게(news-reads.js, 상세를 열면 읽음).
// - 각 칸 안: [전체]·[사회운동] 이 모듈, [언론] news-clipping.js. 상세 칸은 now-detail.js 하나(요약 · 시사점 · 원문 전체, S51-14 P4c — 연 글은 주소 ?item=). 관심 주제 칸은 now-interests.js.
// - 단체 켜고 끄기 칸: 카탈로그(서버 outside-feed ?action=catalog) 단체마다 켬/끔(서버 표 app_outside_sources) + 마지막으로 읽은 시각·실패 표시. 뒤로가기 한 번 = 목록(KPTURouter.layer).
// - 들어오면 본 시각(app_outside_seen, 알림 줄 '새 성명 n건'의 기준)을 지금 시각으로 바꿔 둔다(서버 저장). 줄의 '새' 표시는 읽음 굵기(news-reads.js)로 바뀌었다.
// - S63-11: [사회운동]은 국내 단체 글 먼저, 국제(외국 매체) 글은 아래 접힌 '국제' 묶음(펼침은 화면 메모리 — 새 서버 기억 칸은 DB 검사 변경이 필요해 이번엔 안 씀).
//   PC 두 칸의 오른쪽은 지금 탭 목록에 있는 글만 — 탭을 옮겨 그 탭 목록에 없는 글이면 비우고 한 줄 안내(data-detail="empty"). 주소 ?item= 글은 그 글의 탭으로 맞춘다.
// 바깥에서 온 글은 모두 글자로만 그린다(esc). 로그에 글 제목·본문을 남기지 않는다. 기기 저장 없음.

(() => {
if (window.KPTUOutside) return;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const MORE = '<span class="more-dots" aria-hidden="true">⋯</span>';
const POST_COLS = 'id,source_key,kind,lang,title,title_ko,url,published_at,fetched_at,summary_ko,key_sentences,has_body,author';
const NEWS_COLS = 'id,lane,url,title,lang,publisher,source_key,published_at,scrapped_at,created_at,state,summary,body_kind,title_ko,starred_at,author,manual_at,origin';
const SOURCE_COLS = 'source_key,enabled,last_ok_at,last_error';
const PANEL = Object.freeze({all: 'nowPanelAll', movement: 'osPanelNew', media: 'nowPanelNews'});

// S68-28(사용자 11/23 "여기서 보관 자체를 없앴으면"): 탭 줄 끝 보관 길(옛 [보관] 탭 자리)은 없앴다 — 읽을 거리로 보낸 글은 메뉴 '읽을 거리'에서 본다.
function install() {
  if (document.getElementById('outsideView')) return;
  document.getElementById('appView')?.insertAdjacentHTML('beforeend', `<section id="outsideView" class="view-panel hidden" aria-labelledby="osTitle">
<h2 id="osTitle" class="screen-title">읽을 거리</h2>
<div id="outsideRoot" class="os now" data-mode="list" data-tab="all" data-detail="closed">
<div class="now-main" id="nowMain">
<div id="osPanelSearch" class="osq" data-os-search aria-label="문장 찾기" hidden></div>
<div id="nowPanelAll" data-now-panel-all><div class="os-list" data-nw-all aria-label="새로 온 글"></div></div>
<div id="osPanelNew" data-os-panel-new hidden>
<p class="os-when" data-os-when hidden></p>
<div class="os-list" data-os-list aria-label="사회운동 글"></div>
<div class="os-sources" data-os-sources aria-label="단체 켜고 끄기"></div>
</div>
<div id="nowPanelNews" data-now-panel-news hidden></div>
<div class="now-interests now-hidden" data-now-hidden hidden><div class="os-src-head"><button type="button" class="os-back" data-now-hidden-back aria-label="목록으로"><span aria-hidden="true">‹</span></button><b>숨긴 글</b><span class="os-faint" data-now-hidden-count></span></div><div data-now-hidden-box></div></div>
<div class="now-interests" data-now-interests hidden><div class="os-src-head"><button type="button" class="os-back" data-now-interests-back aria-label="목록으로"><span aria-hidden="true">‹</span></button><b>관심 주제</b></div><div data-now-interests-box></div></div>
</div>
<div class="now-detail" id="nowDetail" data-now-detail aria-label="글 상세"></div>
</div></section>`);
}
install();

const root = document.getElementById('outsideRoot');
// S70-54: 옛 찾기 줄(.nw-top)의 [매체 ▾]·⋯는 맨 위 줄 단추 상자에 산다(그리기·누르기는 이 모듈 그대로). 찾기 칸은 맨 위 칸이 겸한다.
const tools = toolsBox('outside', 'outside');
tools.innerHTML = `<button type="button" class="nw-dd ds-pick sf-chip" data-nw-media aria-haspopup="dialog" aria-expanded="false"></button><button type="button" class="os-more icon-btn sf-more" data-os-more data-ctx="screen" aria-haspopup="true" aria-expanded="false" aria-label="읽을 거리 메뉴">${MORE}</button>`;
const $ = sel => root?.querySelector(sel) || tools.querySelector(sel);
// S71-27 NEWS-머리한줄: 화면 첫 줄 '읽을 거리 · 새 글 N'의 숫자 자리(screen-find.js noteBox — 화면 이름 바로 뒤). 숫자는 탭마다 그 목록 맨 위 '오늘' 묶음(머리를 뺀 것)의 새 글 수.
// [전체]·[사회운동]은 이 모듈이, [언론]은 그 칸 주인(news-clipping.js)이 KPTUNow.lead로 알린다. 머리를 빼지 않은 목록·[밑줄]·[메모]는 빈 글자(자리째 없음).
const note = noteBox('outside');
const leads = {all: null, movement: null, media: null};
function paintLead() { note.textContent = state.mode === 'list' ? leadText(leads[state.tab || 'all']) : ''; fitHead(); }
// 첫 줄이 모자라면(좁은 폰·긴 매체 이름) [매체: 전체 ▾]를 [전체 ▾]로 줄인다(글자 원문·읽는 이름은 그대로, 보이는 앞말만 — CSS .is-tight).
// 그래도 넘치면 칩 폭을 남은 만큼으로 줄이고 매체 이름 끝을 말줄임(…)한다(--nw-dd-max). 머리 줄 실제 폭을 잰다.
function fitHead() {
  const b = tools.querySelector('[data-nw-media]'), line = tools.closest('.mobile-shell-header, [data-app-topline]');
  if (!b) return;
  b.classList.remove('is-tight'); b.style.removeProperty('--nw-dd-max');
  line?.removeAttribute('data-head-tight');
  if (!line || tools.hidden || !line.offsetParent) return;
  // 모자란 폭 = 머리 줄 밖으로 넘친 만큼 + 화면 이름·새 글 수가 잘린 만큼 + 찾기 자리(돋보기)가 눌린 만큼(줄어들 수 있는 칸은 넘치기 전에 먼저 눌린다).
  const name = line.querySelector('[data-mobile-view-name], .topline-where [aria-current]'), find = line.querySelector('.mobile-shell-find');
  const cut = el => (el?.offsetParent ? Math.max(0, el.scrollWidth - el.clientWidth) : 0);
  const squeezed = el => (el?.offsetParent ? Math.max(0, [...el.children].reduce((w, c) => w + (c.offsetParent && !c.matches('.gs-field') ? c.offsetWidth : 0), 0) - el.clientWidth) : 0);
  // 넘침은 scrollWidth로 재지 않는다(단추의 누르는 범위 ::after가 줄 밖까지 나가 있어 늘 넘쳐 보임) — 마지막 단추(⋯) 오른쪽 끝과 줄 안쪽 끝을 비교한다.
  const out = () => { const r = line.getBoundingClientRect(), last = tools.lastElementChild?.getBoundingClientRect(); return last ? Math.max(0, last.right - (r.right - parseFloat(getComputedStyle(line).paddingRight || '0'))) : 0; };
  const over = () => out() + cut(name) + cut(note) + squeezed(find);
  if (over() <= 1) return;
  b.classList.add('is-tight');
  // RTB2: 제목이 '읽을 거리 ▾' 단추라 아주 좁은 폰(344 등)에서는 머리 줄 칸 사이를 한 단계 좁힌다(글자·단추 크기는 그대로, CSS topbar-actions.css).
  if (over() > 1) line.setAttribute('data-head-tight', '');
  for (let i = 0; i < 3; i++) { // 칩을 줄이면 다른 칸이 다시 펴지므로 두세 번 맞춘다
    const left = over();
    if (left <= 1) break;
    b.style.setProperty('--nw-dd-max', `${Math.max(56, Math.floor(b.getBoundingClientRect().width - left))}px`);
  }
}
window.addEventListener('resize', () => { if (window.KPTURouter?.current === 'outside') fitHead(); });
onScreenFind(cur => { if (cur?.key === 'outside') requestAnimationFrame(fitHead); });
function setLead(tab, n) { if (leads[tab] === n) return; leads[tab] = n; paintLead(); }
const rt = () => window.KPTURuntime;
const workspaceOf = () => rt()?.context?.read?.()?.workspace?.id || '';
const scopeOf = () => { const c = rt()?.context?.read?.(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
const fresh = () => ({scope: '', catalog: null, catalogFailed: false, rooms: [], sources: new Map(), sourcesLoaded: false, sourcesFailed: false,
  posts: [], postsLoaded: false, postsFailed: false, end: true, more: false, seenRead: false, media: MEDIA_ALL,
  news: [], newsRaw: 0, newsLoaded: false, newsFailed: false, newsEnd: true, newsMeta: {catalog: [], enabled: []},
  query: '', searching: false, saving: new Set(), saveFailed: '', mode: 'list', reading: new Set(), readNote: new Map(), tab: '', textTab: 'all', tabSet: false, marks: new Map(), intlOpen: false});
let state = fresh(), loadSeq = 0, newsSeq = 0, layer = null;

// ---------- 서버 읽기·쓰기(모두 작업공간 소유자 RLS · Edge는 사용자 로그인 확인) ----------
const q = v => encodeURIComponent(v);
async function readCatalog() {
  const data = await rt().api('/functions/v1/outside-feed?action=catalog', {method: 'POST', body: {}, singleFlight: false, timeoutMs: 20000});
  return normalizeCatalog(data);
}
// 뉴스 클리핑 매체(news- 키)는 같은 표에 있지만 이 화면 단체가 아니다 → 서버에서 빼고 읽는다(화면 계산도 ownSourceRows로 한 번 더).
const readSources = w => rt().api(`/rest/v1/app_outside_sources?workspace_id=eq.${q(w)}&source_key=not.like.news-*&select=${SOURCE_COLS}`, {singleFlight: false});
// NEWS-모두에게열기 ③: 사회운동 글·언론 기사는 공용 표(모두 같은 목록), 별표·보관·숨김·읽음은 내 표시(feed-shared.js 한 길).
function readPosts(w, keys, offset) {
  if (keys && !keys.length) return Promise.resolve([]);
  const filter = keys ? `&source_key=in.(${keys.map(q).join(',')})` : '';
  return readOutsideArticles({cols: POST_COLS, filter, order: 'published_at.desc.nullslast,fetched_at.desc,id.desc', limit: PAGE_SIZE + 1, offset});
}
// [전체] 탭의 언론 기사(내가 숨긴 것 빼고, 최신 먼저). 매체를 고르면 그 news- 키만. 돌려줌: {rows, raw, end}(newsPage).
async function readNews(w, keys, offset) {
  if (keys && !keys.length) return {rows: [], raw: 0, end: true};
  const filter = keys ? `&source_key=in.(${keys.map(q).join(',')})` : '';
  return newsPage(await readNewsArticles({cols: NEWS_COLS, filter, order: 'created_at.desc,id.desc', limit: PAGE_SIZE + 1, offset}), PAGE_SIZE);
}
// 바로 읽기(OUTSIDE-이름·바로읽기): 켠 단체 하나를 서버가 지금 한 번 읽는다(사용자 로그인·owner·켬 확인·하루 횟수는 서버).
const readNowApi = key => rt().api('/functions/v1/outside-feed?action=read_now', {method: 'POST', body: {source: key}, singleFlight: false, timeoutMs: 120000});
// 본 시각: 줄이 있으면 고치고, 없으면 넣는다(화면 권한은 넣기 workspace_id·seen_at, 고치기 seen_at·updated_at뿐).
async function writeSeen(w, at) {
  const rows = await rt().api(`/rest/v1/app_outside_seen?workspace_id=eq.${q(w)}&select=seen_at`, {method: 'PATCH', body: {seen_at: at, updated_at: at}, prefer: 'return=representation', singleFlight: false});
  if (Array.isArray(rows) && rows.length) return;
  await rt().api('/rest/v1/app_outside_seen', {method: 'POST', body: {workspace_id: w, seen_at: at}, prefer: 'return=minimal', singleFlight: false});
}
// 켜고 끄기: 줄이 있으면 enabled만 고치고, 없으면 새 줄(켬)을 넣는다.
async function writeSource(w, key, enabled) {
  const at = new Date().toISOString();
  const rows = state.sources.has(key)
    ? await rt().api(`/rest/v1/app_outside_sources?workspace_id=eq.${q(w)}&source_key=eq.${q(key)}&select=${SOURCE_COLS}`, {method: 'PATCH', body: {enabled, updated_at: at}, prefer: 'return=representation', singleFlight: false})
    : await rt().api(`/rest/v1/app_outside_sources?select=${SOURCE_COLS}`, {method: 'POST', body: {workspace_id: w, source_key: key, enabled}, prefer: 'return=representation', singleFlight: false});
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || row.source_key !== key) throw new Error('save');
  return row;
}

// ---------- 매체 고르기(이 화면 메모리) ----------
const catalogOf = key => state.catalog?.find(s => s.key === key) || null;
// 뉴스방 글(이슈 5430): 정해 둔 텔레그램 방의 글은 'tg-…' 키. 이름·색은 같은 단체가 카탈로그에 있으면 그것, 없으면 방 이름.
const roomOf = key => state.rooms.find(r => r.key === key) || null;
const nameOf = key => catalogOf(key)?.name || roomOf(key)?.name || key;
const colorKey = key => roomOf(key)?.source || key;
const orgs = () => withRooms(state.catalog, state.rooms);
const orgsOn = () => [...enabledNow(), ...state.rooms.filter(r => !r.source).map(r => r.key)];
const enabledNow = () => enabledKeys([...state.sources.values()]);
const newsCatalog = () => state.newsMeta.catalog || [];
const outsideKeys = () => keysWithRooms(outsideKeysOf(state.media, orgs(), orgsOn()), state.rooms);
const newsKeys = () => newsKeysOf(state.media, newsCatalog());
// 방 이름표는 쓸 때만 읽는다(첫 요청을 늘리지 않게): 받은 글에 방 글이 있을 때(그리기 전에 기다림)·매체를 골라 둔 때·[매체 ▾] 창을 열 때. 화면에 다시 들어오면 다시 읽는다.
let roomsWait = null;
function needRooms() {
  const scope = state.scope;
  return (roomsWait ||= readNewsRooms().then(rows => { if (scope === state.scope) state.rooms = roomSources(rows, state.catalog); }));
}
const roomsFor = async rows => { if ((rows || []).some(r => isRoomKey(r?.source_key))) await needRooms(); return rows; };
const search = createOutsideSearch({box: $('[data-os-search]'), nameOf, workspaceOf, keysOf: () => outsideKeys()});
// S63-11 [전체] 서버 찾기(위 찾기 칸): 언론 기사 + 사회운동 글, 최근 30일 + 보관한 글(기간 없음)의 제목·한국어 제목·요약. 고른 매체가 있으면 그것만.
const NO_FOUND = Object.freeze({recent: [], kept: []});
const allFind = createFind({
  run: async words => {
    const since = sinceIso(Date.now()), nk = newsKeys(), ok = outsideKeys();
    const [n, p] = await Promise.all([
      nk && !nk.length ? NO_FOUND : findNewsArticles(words, NEWS_COLS, {since, limit: FIND_LIMIT, keys: nk}),
      ok && !ok.length ? NO_FOUND : findOutsideArticles(words, POST_COLS, {since, limit: FIND_LIMIT, keys: ok}),
    ]);
    const news = mergeFound(n.recent, n.kept, r => Date.parse(r?.created_at || ''));
    const posts = await roomsFor(mergeFound(p.recent, p.kept, r => Date.parse(r?.published_at || r?.fetched_at || '')));
    void ensureReads([...news.map(r => ({type: 'news', id: r.id})), ...posts.map(r => ({type: 'outside', id: r.id}))]);
    return {news, posts};
  },
  changed: () => { if (state.mode === 'list' && state.tab === 'all') paintList(); },
});
const findNews = () => allFind.get().result?.news || [];
const findPosts = () => allFind.get().result?.posts || [];
let mediaPicker = null;
const picker = () => (mediaPicker ||= createMovePicker({esc, id: 'nwMediaPicker', label: '매체 선택', findLabel: '매체 찾기', foot: false, currentTag: '선택됨', folderIcons: false, panes: true}));
function paintMediaButton() {
  const b = $('[data-nw-media]');
  if (!b) return;
  const name = pickName(state.textTab, state.media, {oc: orgs(), nc: newsCatalog()});
  // 공용 ▾ 거르기 상자(.ds-pick): '이름: 지금 고른 것' + 가는 꺾쇠(CSS). 전체 글이 아니면 고른 상태(.is-set).
  b.innerHTML = `<span class="ds-pick-k nw-dd-k">매체:</span> <span class="ds-pick-v nw-dd-v">${esc(name)}</span>`;
  b.classList.toggle('is-set', pickIsSet(state.textTab, state.media));
  b.setAttribute('aria-label', `매체: ${name}`);
  fitHead();
  // 매체 표(사회운동 단체·언론 매체)가 창을 연 뒤에 도착하면 열린 창도 지금 값으로 다시 그린다(창 주인 하나가 같은 rows로 — 늦게 온 자료로 빈 창이 남지 않게).
  mediaPicker?.refresh();
}
// ▾ 창: 맨 위 묶음 줄(전체 글·사회운동 전체·언론 전체 — 고르면 그 글 칸) + 지금 글 칸의 매체 줄. [밑줄]·[메모]에서 고르면 '글' 탭으로 돌아온다.
// V91-MD1 ② C안(사용자 선택): 두 칸 — 왼쪽 묶음·중분류(개수), 오른쪽 그 묶음의 매체(이름 앞 첫 글자 네모). 폰은 위 묶음 두 줄 격자 + 아래 매체. 찾을 때는 한 줄 목록(library-move-picker.js panes).
function openMediaPicker(anchor) {
  const tab = state.textTab;
  anchor.setAttribute('aria-expanded', 'true');
  picker().open({anchor, place: 'below', width: 560, history: PHONE.matches, canNew: false, canOut: false,
    rows: query => pickRows({tab, oc: orgs(), on: orgsOn(), nc: newsCatalog(), non: state.newsMeta.enabled || [], pick: state.media, query}),
    act: {label: MEDIA_REMOVE_LABEL, run: () => openRemovePicker(anchor)},
    onPick: id => pickFrom(id), onClosed: () => anchor.setAttribute('aria-expanded', 'false')});
}
// V93-MD5 매체 삭제(2026-12-09 사용자 요청 "매체 수집을 아예 멈추는 기능도 … 골라서 멈출 수 있게 아예 목록에서 삭제"):
// [매체 ▾] 창 아래 [매체 삭제] → 같은 창이 여러 개 고르기(켠 매체 한 줄 목록 '묶음 › 매체')로 열리고 [삭제 n개] → 확인 한 번 →
// 고른 매체를 서버에서 끈다(app_outside_sources.enabled=false, 내 작업공간 줄만). 끈 매체는 [매체 ▾] 창에서 빠지고 내 쪽 새 글 받기가 멈춘다
// (수집 함수가 켠 작업공간에만 넣고, 아무도 안 켠 매체는 읽지 않는다). 이미 받은 글은 지우지 않는다. 다시 받기 = ⋯ [단체 켜고 끄기]·[언론 매체 켜고 끄기]에서 켬.
function openRemovePicker(anchor) {
  anchor.setAttribute('aria-expanded', 'true');
  picker().open({anchor, place: 'below', width: 360, history: PHONE.matches, multi: true, doneDanger: true,
    sections: {all: '켠 매체', found: '찾은 매체'}, doneLabel: n => `삭제 ${n}개`,
    rows: query => removeRows({oc: state.catalog || [], on: enabledNow(), nc: newsCatalog(), non: state.newsMeta.enabled || [], query}),
    onPickMany: ids => removeMedia(ids, anchor), onClosed: () => anchor.setAttribute('aria-expanded', 'false')});
}
let removing = false;
// name: 매체 하나만 지울 때 확인 창에 보일 이름(글 읽기 ⋯ [매체 삭제], V93-MD6).
async function removeMedia(ids, anchor, {name = ''} = {}) {
  const plan = removePlan(ids), n = plan.outside.length + plan.news.length;
  if (!workspaceOf() || !n || removing) return;
  const ok = await askConfirm(anchor, {text: n === 1 && name ? `'${name}' 매체를 목록에서 삭제할까요?` : `매체 ${n}곳을 목록에서 삭제할까요?`, note: '새 글 받기가 멈춥니다. 받은 글은 그대로이고, 다시 받기는 ⋯ 메뉴의 켜고 끄기에서 켭니다.', ok: '삭제', danger: true});
  if (!ok) return;
  const done = await setMediaOn(plan, false);
  const back = {outside: plan.outside.filter(k => done.includes('s:' + k)), news: plan.news.filter(k => done.includes('n:' + k))};
  // 표준 R2: 지운 직후 알림의 [되돌리기] = 끈 매체를 다시 켬(다시 받기).
  if (done.length === n) notify(`매체 ${n}곳 삭제함`, {deleted: true, label: `매체 삭제 ${n}곳`, undo: async () => (await setMediaOn(back, true)).length === done.length});
  else notify(`매체 ${n}곳 중 ${done.length}곳만 삭제함 · 잠시 뒤 다시`, {error: true, record: false});
}
// 고른 매체 켜고 끄기 한 곳(삭제·되돌리기). 사회운동 단체는 이 화면 표(writeSource), 언론 매체는 그 칸 주인(KPTUNews.setSources). 내 작업공간 줄만.
// 바뀐 줄 id(s:·n:)를 돌려준다. 끈 뒤 고른 매체가 사라졌으면 '전체'로.
async function setMediaOn(plan, on) {
  const w = workspaceOf(), done = [];
  if (!w) return done;
  removing = true;
  try {
    for (const key of plan.outside) {
      if (!catalogOf(key) || (state.sources.get(key)?.enabled === true) === on) continue;
      try { state.sources.set(key, await writeSource(w, key, on)); state.readNote.delete(key); done.push('s:' + key); } catch { /* 나머지는 계속 */ }
    }
    if (plan.news.length) for (const key of (await window.KPTUNews?.setSources?.(plan.news, on)) || []) done.push('n:' + key);
  } finally { removing = false; }
  if (done.length) {
    const next = on ? state.media : mediaAfterRemove(state.media, done, {oc: state.catalog || [], on: enabledNow(), nc: newsCatalog(), non: state.newsMeta.enabled || []});
    if (next !== state.media) setMedia(next); else { paintMediaButton(); reloadLists(); }
    paint();
  }
  return done;
}
// V93-MD6 글 읽기 ⋯ [매체 삭제](2026-12-09 사용자 요청 "글을 읽다가 그 위에 메뉴에서 그 점점점 누르면은 매체 삭제가 나오고 거기서 삭제를 누르면은
// 그 해당 글 매체가 삭제되는 방식으로"): 지금 읽는 글의 매체(켠 매체만 — 없거나 이미 끈 매체면 null이라 메뉴에 항목이 없다).
// 누르면 위 매체 창 [매체 삭제]와 같은 removeMedia 한 곳(확인 → 서버 끔 → 알림 [되돌리기]). 보던 글은 그대로 둔다.
const mediaOfHead = (item, head) => mediaOfItem(item?.type, head?.sourceKey, {oc: state.catalog || [], on: enabledNow(), nc: newsCatalog(), non: state.newsMeta.enabled || []});
function removeMediaOf(item, head, anchor) {
  const m = mediaOfHead(item, head);
  if (m) void removeMedia([m.id], anchor, {name: m.name});
}
function pickFrom(id) {
  if (String(id).startsWith('t:')) { const text = id.slice(2); if (!TEXT_TABS.includes(text)) return; setTab(text); setMedia(MEDIA_ALL); return; }
  if (!TEXT_TABS.includes(state.tab)) setTab(state.textTab, {save: false});
  setMedia(id);
}
function setMedia(id) {
  const next = keepMedia(state.tab || 'all', id);
  if (next === state.media) return;
  state.media = next;
  paintMediaButton();
  reloadLists();
}
// 매체·탭이 바뀌면 보이는 목록만 다시 읽는다([언론]은 그 칸 주인이, [사회운동]·[전체]는 이 모듈이).
function reloadLists() {
  if (state.tab === 'media') window.KPTUNews?.refresh?.();
  else if (state.tab === 'movement' || state.tab === 'all') { loadPosts(); if (state.tab === 'all') loadNews(); }
  if (state.query && state.searching && !findTab(state.tab)) search.run(state.query);
  if (state.tab === 'all' && allFind.active()) allFind.again();
}

// ---------- 상세·보관·관심 주제(공용 부품, 각 칸의 그리기 주인) ----------
// S70-58 READ-두칸보기(사용자 11/26 "왼쪽 목록 오른쪽 본문 · 드래그 폭 조절 · 폴드 펼침"): 목록 | 상세 두 칸은 앱 공용 칸 나누기 폭(screen-width.mjs, 600px~ —
// 조직 관리·자료실과 같은 값)부터. 그 아래(폰·접은 폴드)만 한 칸(누르면 상세 전체 화면, 뒤로 = 목록). PHONE(~760px)은 폰 틀 판정(메뉴 창 기록)에만 남는다.
const PC = window.matchMedia(SPLIT_QUERY);
const NARROW = window.matchMedia(NARROW_QUERY);
const FRAME_PC = window.matchMedia('(min-width:761px)'); // 앱 틀이 PC인가(아니면 폴드 펼침 — 상세 칸 붙이기를 follow-pane narrow로)
const PHONE = window.matchMedia('(max-width:760px)');
const mainBox = root?.querySelector('#nowMain'), detailBox = root?.querySelector('[data-now-detail]');
// 글 하나 → 상세 머리(꼬리 줄·제목·원문). 사회운동 글과 뉴스 기사 두 쪽 모두 여기서(보관 탭·함께 볼 것도 같은 길).
function describe(type, row) {
  if (type === 'news') {
    const v = itemView(row || {});
    // 꼬리 줄 = 매체 · 분류 · 날짜 · 기자(손으로 넣은 기사만, S67-02). 손으로 넣은 기사는 머리 줄에 작은 '직접 넣음'(now-detail.js).
    return {meta: [v.publisher, tagLabel(newsTag(row)) || '기사', dateText(row?.published_at || row?.created_at), typeof row?.author === 'string' ? row.author.trim().slice(0, 60) : ''], title: v.title, origTitle: v.origTitle, titleLang: v.titleLang, lang: row?.lang || 'ko', url: v.url, at: row?.published_at || row?.created_at || null, manual: !!row?.manual_at, mine: canDeleteNews(row), sourceKey: row?.manual_at ? '' : (row?.source_key || '')};
  }
  const v = postView(row || {}), tag = postTag(row || {});
  // 꼬리 줄 = 매체 · 분류(성명은 글 종류 그대로, 국제는 '국제 · 종류') · 날짜 · 글쓴이(있을 때만).
  const kind = tag === 'intl' ? `${tagLabel(tag)} · ${v.kind}` : (tag && tag !== 'statement' ? tagLabel(tag) : v.kind);
  return {meta: [nameOf(row?.source_key), kind, dateText(row?.published_at), typeof row?.author === 'string' ? row.author.trim().slice(0, 60) : ''], title: v.title, origTitle: v.origTitle, titleLang: row?.lang === 'en' && !row?.title_ko ? 'en' : '', lang: row?.lang || 'ko', url: v.url, at: row?.published_at || row?.fetched_at || null, sourceKey: row?.source_key || ''};
}
// 줄 하나(세 목록 공통 모양 news-row.mjs). 사회운동 글·언론 기사 → 그릴 값.
// memo = [메모] 탭 줄의 메모 첫 줄(S69-70, 꼬리 줄 아래 작게). day = 시각 대신 날짜(MM/DD — 날짜 묶음 머리가 없는 [메모] 탭).
function rowOf(type, row, {openAttr, rowAttr, acts = '', star = false, memo = '', day = false} = {}) {
  const item = {type, id: row.id}, sel = detail.current();
  const base = {key: itemKey(item), openAttr, openId: row.id, rowAttr, rowId: row.id, read: readState(item), open: !!sel && itemKey(sel) === itemKey(item), acts, star, memo};
  if (type === 'news') {
    const v = itemView(row);
    return rowHtml({...base, title: v.title, titleLang: v.titleLang, src: v.publisher, color: newsColor(row, newsCatalog()), bar: newsBar(row, newsCatalog()), tag: newsTag(row), time: day ? shortDay(row.published_at || row.created_at) : v.time, star: !!row.starred_at, hit: hitOf(type, row)}, esc);
  }
  const v = postView(row);
  return rowHtml({...base, title: v.title, titleLang: row.lang === 'en' && !row.title_ko ? 'en' : '', src: nameOf(row.source_key), badge: v.tag, color: outsideColor(colorKey(row.source_key), orgs()), bar: outsideBar(colorKey(row.source_key), orgs()), tag: postTag(row), time: day ? shortDay(row.published_at || row.fetched_at) : v.time, star: star || !!state.marks?.get(row.id)?.starred, hit: hitOf(type, row)}, esc);
}
// 확정 관심 주제에 걸린 주제 이름(줄 끝 작은 표시). NEWS-도배막기 C: 같은 값으로 위 칸 '관심 주제'에 올린다(news-fold.mjs liftRelated).
function hitOf(type, row) {
  const v = type === 'news' ? itemView(row || {}) : postView(row || {});
  return interestHit([v.title, v.origTitle, v.summary], interests.topics());
}
// NEWS-도배막기 A: 펼친 매체 묶음(화면 메모리만, 다시 그려도 그대로). [전체]·[사회운동]·[언론] 세 목록이 이 하나를 쓴다(KPTUNow.foldOpen).
const folds = new Set();
// 줄 묶음 → HTML. 같은 언론 매체가 연달아 나오면 '○○ 외 N건'으로 접는다(news-row.mjs runsHtml). rowFn = 줄 하나 그리기.
function foldedHtml(entries, rowFn) {
  return runsHtml(foldRuns(entries), {rowOf: rowFn, keyOf: e => itemKey({type: e.type, id: e.row.id}), nameOf: e => (e.type === 'news' ? itemView(e.row).publisher : ''), isOpen: key => folds.has(key)}, esc);
}
// S63-11(사용자 11/16 '3 고쳐'): 서버에서 새로 온 뉴스 줄 내용(열기·채우기 뒤 제목 등) → 이 화면의 같은 기사 줄([전체] 목록·찾은 글)과 열린 상세 머리를 고친다.
// [언론] 칸 줄은 그 칸 주인(news-clipping.js fresh)이 고친다. from='news'는 그 칸이 보낸 것이라 되돌려 보내지 않는다.
const FRESH_COLS = ['title', 'title_ko', 'state', 'publisher', 'published_at', 'summary', 'lang', 'body_kind', 'author', 'manual_at', 'origin'];
function newsFresh(rows, {from = ''} = {}) {
  const list = (rows || []).filter(r => r && typeof r.id === 'string');
  if (!list.length) return;
  let changed = false;
  const lists = [state.news, findNews()];
  for (const r of list) for (const rowsOf of lists) for (const it of rowsOf) {
    if (it.id !== r.id || it === r) continue;
    for (const k of FRESH_COLS) if (k in r && it[k] !== r[k]) { it[k] = r[k]; changed = true; }
  }
  const c = detail.current(), mine = c?.type === 'news' ? list.find(r => r.id === c.id) : null;
  if (mine) { const head = describe('news', {...(state.news.find(x => x.id === c.id) || {}), ...mine}); if (JSON.stringify(head) !== JSON.stringify(detail.head())) detail.setHead(head); }
  if (changed) paintList();
  if (from !== 'news') window.KPTUNews?.fresh?.(list);
}
// READ-번역기본(이슈 3806): [번역] 뒤 서버가 저장한 한국어 제목(사회운동 글)을 이 화면의 같은 글 줄과 열린 상세 머리에 반영한다(한국어 제목이 없던 글만 — 있는 제목은 안 덮음).
function postFresh(item, row) {
  const ko = typeof row?.title_ko === 'string' ? row.title_ko.trim() : '';
  if (!ko) return;
  let changed = false;
  for (const it of [...state.posts, ...findPosts()]) if (it.id === item.id && !it.title_ko) { it.title_ko = ko; changed = true; }
  const c = detail.current();
  if (c?.type === 'outside' && c.id === item.id) {
    const mine = state.posts.find(x => x.id === c.id) || findPosts().find(x => x.id === c.id);
    if (mine) { const head = describe('outside', mine); if (JSON.stringify(head) !== JSON.stringify(detail.head())) detail.setHead(head); }
  }
  if (changed) paintList();
}
let detailLayer = null, interestsLayer = null, hiddenLayer = null, interestsAsk = 0;
const detail = createNowDetail({box: detailBox, topics: () => interests.topics(),
  onClose: () => closeDetail(),
  onChanged: (item, act) => {
    // 뉴스 별표·관심 없음은 뉴스 목록 줄과 같은 칸이라 그 목록을 다시 읽는다.
    // S67-11: [삭제]는 다른 탭에서 해도 [전체] 목록에서 빠져야 하므로 늘 다시 읽는다.
    if (item.type === 'news' && act !== 'memo') { window.KPTUNews?.refresh?.(); if (state.tab === 'all' || act === 'delete') loadNews({keep: true}); }
    if (item.type === 'outside' && act !== 'memo') loadMarks().then(() => { if (state.mode === 'list') paintList(); });
  },
  onSignal: () => askInterests(),
  onRead: (item, row) => { if (item.type === 'outside') postFresh(item, row); else newsFresh([{...row, id: item.id}]); },
  onRelated: r => openRelated(r),
  mediaOf: (item, head) => mediaOfHead(item, head), onRemoveMedia: (item, head, anchor) => removeMediaOf(item, head, anchor)});
// 밑줄 자리로 열기(다른 화면 — 노트·저장한 글 [밑줄] — 이 연 글): 그 글을 읽어 상세를 열고 그 밑줄 자리로. 텔레그램 원문 밑줄은 텔레그램 화면에서 그 방·날·소식 원문을 열고 그 밑줄 자리로
// (S61-51a, source-open.js openTelegramItem).
async function openHighlight(h) {
  if (h.source_type === 'telegram') {
    let ok = false;
    try { ok = await openTelegramItem(h.source_id, {highlight: h.id}); } catch { ok = false; }
    if (!ok) notify('원래 글을 찾지 못했어요 · 밑줄은 그대로 있어요', {record: false});
    return;
  }
  let row = null;
  try { row = await fetchItem(h.source_type, h.source_id); } catch { row = null; }
  if (!row) { notify('원래 글을 찾지 못했어요 · 밑줄은 그대로 있어요', {record: false}); return; }
  openDetail({type: h.source_type, id: row.id}, describe(h.source_type, row), {highlight: h.id});
}
// S70-62 [숨긴 글] 칸(머리 ⋯ [숨긴 글], 뒤로가기 한 번 = 목록): 다시 보이면 보이는 목록을 다시 읽는다.
const hidden = createNowHidden({box: root?.querySelector('[data-now-hidden-box]'),
  rowOf: (type, row, o) => rowOf(type, row, o), colsOf: type => (type === 'news' ? NEWS_COLS : POST_COLS),
  onOpen: (item, row) => openDetail(item, describe(item.type, row)),
  onCount: n => { const c = root?.querySelector('[data-now-hidden-count]'); if (c) c.textContent = n == null ? '' : String(n); },
  onChanged: () => { loadNews({keep: true}); loadMarks().then(() => { if (state.mode === 'list') paintList(); }); window.KPTUNews?.refresh?.(); }});
const interests = createNowInterests({box: root?.querySelector('[data-now-interests-box]'), onChanged: () => { if (state.mode === 'list') { paintList(); paintNewsTab(); } detail.paint(); }});
// 관심 주제가 바뀌면 [언론] 칸도 위 칸·표시를 다시(그 칸 주인 news-clipping.js가 그린다).
const paintNewsTab = () => { if (state.tab === 'media') window.KPTUNews?.repaint?.(); };
// 환류 기록이 쌓이면 서버가 후보를 만들지 정한다(10건 또는 저녁 6시 뒤 그날 처음 — 서버 규칙, AI를 안 부르면 한도도 안 씀). 화면은 1분에 한 번만 묻는다.
function askInterests() {
  if (Date.now() - interestsAsk < 60000) return;
  interestsAsk = Date.now();
  rt().api('/functions/v1/ai-assist', {method: 'POST', body: {kind: 'now_interests'}, singleFlight: false, timeoutMs: 60000})
    .then(r => { if (r?.added) interests.load(); }).catch(() => {});
}
let autoOpening = false;
// S63-11 PC 두 칸: 상세를 연 탭(detailFrom)과 다른 탭으로 옮기면 그 탭 목록이 다 그려진 뒤 한 번(fitWanted) 열린 글이 그 목록에 있는지 본다.
let detailFrom = '', fitWanted = false;
// 오른쪽 칸을 화면 위에 붙인다(공용 follow-pane): 폴드 펼침(600~760px, 폰 틀)은 narrow, PC 틀은 UI-두칸높이(칸 높이 = 창 남은 높이, 2026-11-26) 규칙.
function seatDetail({reset = false} = {}) { if (PC.matches && detailBox) followPane(detailBox, {narrow: !FRAME_PC.matches, reset}); }
let opened = null; // 지금 연 글 {item, head, from} — 접어서 한 칸이 되면 뒤로가기 겹을 이 글로 만든다
function openDetailLayer() {
  const o = opened; if (detailLayer || !o) return;
  detailLayer = window.KPTURouter?.layer?.open('now-detail', {reopen: () => openDetail(o.item, o.head, {from: o.from}), close: () => { detailLayer = null; closeDetail({fromLayer: true}); return true; }}) || null;
}
function openDetail(item, head, opts = {}) {
  if (!item || !head) return;
  const shown = !!detail.current();
  detailFrom = state.tab; fitWanted = false;
  detail.open(item, head, opts);
  // 상세를 열면 읽음(app_outside_reads, 이미 있으면 서버가 그대로 둔다). PC에서 맨 위 글을 저절로 연 것은 읽은 것으로 치지 않는다.
  if (!autoOpening) markRead(item);
  if (root) root.dataset.detail = 'open'; refreshScreenFind();
  mountSplit();
  seatDetail({reset: !shown});
  // 폰(좁은 화면): 상세가 전체 화면 — 뒤로가기 한 번 = 목록(라우터 겹). PC·폴드 펼침은 오른쪽 칸이라 겹 없음.
  opened = {item, head, from: opts.from};
  if (!PC.matches) { openDetailLayer(); window.scrollTo({top: 0, behavior: 'instant'}); }
  // 주소에 연 글(?item=outside:<id>) — 새로고침해도 같은 글. PC에서 맨 위 글을 저절로 연 것은 남기지 않는다.
  if (!autoOpening) window.KPTURouter?.setPlace?.('outside', {item: itemKey(item)});
  // NAV-PC뒤로직전: on PC·the unfolded Fold a post the person picked in the list is a back step of its own (router pick).
  if (opts.picked && PC.matches && !autoOpening) window.KPTURouter?.pick?.record?.('outside', {item: itemKey(item)}, {fromNone: !shown});
  markOpen();
}
// ‹ › over a picked post opens it again; a post no longer there, or the "no post" step, leaves the list only.
window.KPTURouter?.pick?.on?.('outside', ({item = null} = {}) => {
  if (!PC.matches) return true;
  const m = /^(outside|news):(.+)$/.exec(item || ''), now = detail.current();
  if (!m || !isUuid(m[2])) { if (now) closeDetail(); return true; }
  if (now && itemKey(now) === item) return true;
  fetchItem(m[1], m[2]).then(row => {
    if (window.KPTURouter?.current !== 'outside') return;
    if (row) openDetail({type: m[1], id: row.id}, describe(m[1], row)); else if (detail.current()) closeDetail();
  }).catch(() => {});
  return true;
});
function closeDetail({fromLayer = false} = {}) {
  const was = detail.current();
  detail.close();
  if (root) root.dataset.detail = 'closed'; refreshScreenFind();
  mountSplit();
  if (!fromLayer) { const l = detailLayer; detailLayer = null; l?.close(); }
  window.KPTURouter?.setPlace?.('outside', {item: null});
  markOpen();
  if (was) root?.querySelector(`[data-nw-key="${CSS.escape(itemKey(was))}"] .now-open`)?.focus({preventScroll: true});
}
// 고른 줄 표시(PC 두 칸에서 어느 글이 열렸는지). 줄만 고친다(다시 그리지 않음).
function markOpen() {
  const c = detail.current(), key = c ? itemKey(c) : '';
  root?.querySelectorAll('.now-row[data-nw-key]').forEach(el => el.classList.toggle('is-open', !!key && el.dataset.nwKey === key));
}
// 글 하나를 id로 읽는다(함께 볼 것·주소·밑줄에 남은 글 — 옛 id면 공용 id로 바꿔 읽음, 돌려준 줄의 id가 공용 id). 없으면 null.
const fetchItem = (type, id) => (type === 'news' ? readNewsOne(id, NEWS_COLS) : readOutsideOne(id, POST_COLS).then(async row => (await roomsFor([row]))[0]));
async function openRelated(r) {
  if (r.kind === 'outside' || r.kind === 'news') {
    try {
      const row = await fetchItem(r.kind, r.id);
      if (row) openDetail({type: r.kind, id: row.id}, describe(r.kind, row));
    } catch { /* 못 읽으면 그대로 */ }
    return;
  }
  const view = {update: 'home', library: 'library'}[r.kind];
  if (view) window.KPTURouter?.go?.(view, {source: 'delegated'});
}
function mountSplit() {
  if (!root) return;
  // S70-58: 기본 몫은 PC 틀 3 : 2(목록 넓게), 펼친 폴드(약 690px) 2 : 3(글 칸이 너무 좁지 않게 — 폴드 칸 최소 폭은 now.css). 끈 폭은 같은 서버 값(split_ratio.now) 하나.
  const fold = !FRAME_PC.matches;
  root.dataset.readWidthPane = ''; paintReadWidth(root); // READ-본문폭: 글 칸 몫도 [↔] 단계가 함께 정한다 — 칸을 붙이기 전에 단계 속성을 먼저 칠한다
  mountSplitResize({container: root, name: 'now', label: '목록과 상세 칸 폭 조절', query: SPLIT_QUERY, columns: [
    {el: () => mainBox, varName: '--ds-split-list', minVar: '--ds-split-list-min', minFallback: 320, share: fold ? 2 : 3, id: 'nowMain'},
    {el: () => detailBox, varName: '--ds-split-detail', minVar: '--ds-split-detail-min', minFallback: 320, share: fold ? 3 : 2},
  ], active: () => PC.matches && (root.dataset.detail === 'open' || root.dataset.detail === 'empty') && root.isConnected && !document.getElementById('outsideView')?.classList.contains('hidden')});
}
// 폴드를 펼치거나 창을 넓혀 두 칸 폭이 되면: 경계를 붙이고, 열린 글은 오른쪽 칸에 붙이고(요청 5553번 — 접은 채 연 글은 칸이 붙지 않아 왼쪽·오른쪽이
// 화면째 같이 굴러갔다), 열린 글이 없으면 맨 위 글을 오른쪽에(탭마다 한 번 — autoOpenTop 규칙 그대로).
// 접어서 한 칸이 되면: 글이 화면 전체이므로 뒤로가기 한 번 = 목록이 되게 겹을 연다(전에는 겹이 없어 앞 화면으로 나갔다 — 저장한 글과 같은 규칙).
const readingAt = foldSpot({query: PC, box: () => detailBox, text: () => detailBox?.querySelector('[data-nd-prose]'), key: () => { const c = detail.current(); return c ? itemKey(c) : ''; }});
PC.addEventListener?.('change', () => {
  if (window.KPTURouter?.current !== 'outside') return;
  const on = !!detail.current();
  if (PC.matches) { mountSplit(); if (on) seatDetail(); }
  else if (on) openDetailLayer();
  if (on) readingAt.restore(); else if (PC.matches) autoOpenTop();
});
FRAME_PC.addEventListener?.('change', () => { if (window.KPTURouter?.current === 'outside' && detail.current()) seatDetail(); }); // 돌려서 앱 틀(폰 ↔ PC)이 바뀌면 칸 모양도 다시

// ---------- 관심 주제 칸(같은 화면 안, 뒤로가기 한 번 = 목록) ----------
function openInterests() {
  if (state.mode === 'sources') { closeLayer(); state.mode = 'list'; }
  if (state.mode === 'hidden') closeHiddenLayer();
  state.mode = 'interests';
  interestsLayer ||= window.KPTURouter?.layer?.open('now-interests', {reopen: () => openInterests(), close: () => { interestsLayer = null; backFromInterests(); return true; }}) || null;
  paint();
  interests.paint();
  interests.load();
  $('[data-now-interests-back]')?.focus({preventScroll: true});
}
// ---------- 숨긴 글 칸(S70-62, 같은 화면 안, 뒤로가기 한 번 = 목록) ----------
function openHidden() {
  if (state.mode === 'sources') { closeLayer(); state.mode = 'list'; }
  if (state.mode === 'interests') { const l = interestsLayer; interestsLayer = null; l?.close(); }
  state.mode = 'hidden';
  hiddenLayer ||= window.KPTURouter?.layer?.open('now-hidden', {reopen: () => openHidden(), close: () => { hiddenLayer = null; backFromHidden(); return true; }}) || null;
  paint();
  hidden.paint();
  void hidden.load();
  window.scrollTo({top: 0, behavior: 'instant'});
  $('[data-now-hidden-back]')?.focus({preventScroll: true});
}
function closeHiddenLayer() { const l = hiddenLayer; hiddenLayer = null; l?.close(); }
function backFromHidden() {
  if (state.mode !== 'hidden') return;
  state.mode = 'list';
  paint();
  $('[data-os-more]')?.focus({preventScroll: true});
}
function backFromInterests() {
  if (state.mode !== 'interests') return;
  state.mode = 'list';
  paint();
  $('[data-os-more]')?.focus({preventScroll: true});
}

// ---------- 목록 그리기 ----------
// 날짜 묶음 → 흰 상자 안 줄. entries = [{type, row}] (그려 둘 순서대로). 묶음 머리에 안 읽은 글 수.
// 돌려줌 {html, lead}: lead=true(목록 맨 위)면 맨 위 '오늘' 묶음은 머리 없이 그리고 그 새 글 수를 lead로(S71-27, news-row.mjs daysListHtml).
function daysHtml(entries, now, {lift = true, lead = true} = {}) {
  const rowFn = e => rowOf(e.type, e.row, {openAttr: 'data-now-open', acts: hoverActsHtml({isSaved: e.type === 'news' ? !!e.row.starred_at : markOf(e.row.id).starred, canDelete: e.type === 'news' && canDeleteNews(e.row), canMemo: true})});
  const unreadOf = list => list.filter(e => readState({type: e.type, id: e.row.id}) === false).length;
  // NEWS-도배막기 C: 관심 주제에 걸린 최근 글은 위 칸에 먼저(시간순 그대로), 나머지는 아래 날짜별.
  const atOf = e => (e.type === 'news' ? whenOf(e.row) : Date.parse(e.row.published_at || ''));
  const {top, rest} = lift ? liftRelated(entries, e => !!hitOf(e.type, e.row), atOf, now) : {top: [], rest: entries};
  const wrapped = rest.map(e => ({...e, published_at: e.type === 'news' ? (whenOf(e.row) ? new Date(whenOf(e.row)).toISOString() : '') : e.row.published_at}));
  const groups = [...(top.length ? [{label: LIFT_LABEL, items: top}] : []), ...groupPosts(wrapped, now)];
  return daysListHtml(groups.map(g => ({label: g.label, rows: foldedHtml(g.items, rowFn), unread: unreadOf(g.items)})), esc, {lead});
}
// S70-67 SEARCH-비슷한것찾기: 제목 거르기는 공용 판정(띄어쓰기 무시·오타·초성·앞부분, 비슷한 말). 서버 찾기·Enter 문장 찾기는 그대로.
const osFinder = finderOf('outside', () => state.query);
const osHit = texts => !state.query || !!osFinder().hit(...texts);
const shownPosts = () => state.posts.filter(p => !markOf(p.id).dismissed && osHit([postView(p).title, p.title]));
const shownNews = () => state.news.filter(n => osHit([itemView(n).title, n.title]));
const moreBtn = (attr, busy) => `<button type="button" class="os-text-btn os-more-posts" ${attr}${busy ? ' disabled aria-busy="true"' : ''}>더 보기</button>`;
function listHtml() {
  leads.movement = null;
  if (!state.postsLoaded) return state.postsFailed ? failHtml({retry: 'data-os-retry'}) : waitHtml({rows: 6, h: 44});
  if (!state.posts.length) {
    if (!state.sourcesLoaded) return emptyHtml();
    if (!enabledNow().length) return `${emptyHtml('켠 단체 없음', {attrs: 'data-os-empty="none"'})}<button type="button" class="os-text-btn" data-os-open-sources>단체 켜고 끄기</button>`;
    return emptyHtml('새 글 없음', {attrs: 'data-os-empty="posts"'});
  }
  const shown = shownPosts();
  const more = state.end ? '' : moreBtn('data-os-more-posts', state.more);
  if (!shown.length) return `${emptyHtml(state.query ? '제목에서 찾은 글 없음' : '새 글 없음', {attrs: 'data-os-empty="posts"'})}${more}`;
  const ts = Date.now(), entries = list => list.map(row => ({type: 'outside', row}));
  if (!intlSplitOn(state.media, state.catalog || [])) { const d = daysHtml(entries(shown), ts); leads.movement = d.lead; return d.html + more; }
  // S63-11: 국내 단체 글 먼저, 국제 글은 아래 접힌 '국제' 묶음(펼쳤을 때만 줄을 그린다 — 접힌 글이 PC 맨 위 글로 저절로 열리지 않게).
  const {home, intl} = splitIntl(shown, state.catalog || []);
  const unread = intl.filter(p => readState({type: 'outside', id: p.id}) === false).length;
  const fold = intl.length ? `<details class="os-intl" data-os-intl${state.intlOpen ? ' open' : ''}><summary class="os-intl-sum">${esc(INTL_LABEL)} · ${intl.length}건${unread ? ` · 새 글 ${unread}` : ''}${chevHtml(false)}</summary>${state.intlOpen ? daysHtml(entries(intl), ts, {lift: false, lead: false}).html : ''}</details>` : '';
  const d = home.length ? daysHtml(entries(home), ts) : {html: '', lead: null};
  leads.movement = d.lead;
  return d.html + fold + more;
}
// [전체] 찾은 글(서버 찾기): 사회운동 글 + 언론 기사를 시각 최신 순으로, 날짜 묶음만(관심 주제 위 칸은 목록에서만).
function allFindHtml() {
  const f = allFind.get();
  if (f.short) return emptyHtml(FIND_SHORT, {attrs: 'data-nw-empty'});
  if (f.failed) return failHtml({retry: 'data-nw-find-retry'});
  if (!f.done) return waitHtml({rows: 4, h: 44});
  const posts = findPosts().filter(p => !markOf(p.id).dismissed).map(row => ({id: row.id, at: row.published_at || row.fetched_at || '', row}));
  const news = findNews().map(row => ({id: row.id, at: whenOf(row) ? new Date(whenOf(row)).toISOString() : '', row}));
  const merged = mergeFeed(posts, news);
  if (!merged.length) return emptyHtml(FIND_EMPTY, {attrs: 'data-nw-empty'});
  const d = daysHtml(merged, Date.now(), {lift: false});
  leads.all = d.lead;
  return d.html;
}
// [전체]: 사회운동 글 + 언론 기사를 한 줄로(시각 최신 순).
function allHtml() {
  leads.all = null;
  if (allFind.active()) return allFindHtml();
  if (!state.postsLoaded && !state.newsLoaded) return state.postsFailed && state.newsFailed ? failHtml({retry: 'data-os-retry'}) : waitHtml({rows: 6, h: 44});
  const posts = shownPosts().map(row => ({id: row.id, at: row.published_at || '', row}));
  const news = shownNews().map(row => ({id: row.id, at: whenOf(row) ? new Date(whenOf(row)).toISOString() : '', row}));
  const merged = mergeFeed(posts, news);
  const more = state.end && state.newsEnd ? '' : moreBtn('data-nw-all-more', state.more);
  if (!merged.length) return `${emptyHtml(state.query ? '제목에서 찾은 글 없음' : '새 글 없음', {attrs: 'data-nw-empty'})}${more}`;
  const d = daysHtml(merged, Date.now());
  leads.all = d.lead;
  return d.html + more;
}

function sourcesHtml() {
  const head = `<div class="os-src-head"><button type="button" class="os-back" data-os-back aria-label="목록으로"><span aria-hidden="true">‹</span></button><b>단체 켜고 끄기</b><span class="os-faint" data-os-on-count>${state.catalog ? `켬 ${enabledNow().length}` : ''}</span></div>`;
  if (!state.catalog) return head + (state.catalogFailed || state.sourcesFailed ? failHtml({retry: 'data-os-retry'}) : waitHtml({rows: 6}));
  if (!state.sourcesLoaded) return head + (state.sourcesFailed ? failHtml({retry: 'data-os-retry'}) : waitHtml({rows: 6}));
  const groups = GROUPS.map(g => {
    const members = sortByName(state.catalog.filter(s => s.group === g.key)); // 묶음 안은 가나다(NEWS-출처목록가나다), 묶음 순서는 GROUPS 그대로
    if (!members.length) return '';
    return `<section class="os-src-group" aria-label="${esc(g.label)}"><h3 class="os-src-group-head">${esc(g.label)}</h3>${members.map(s => {
      const row = state.sources.get(s.key), on = row?.enabled === true, busy = state.saving.has(s.key);
      const reading = state.reading.has(s.key), note = reading ? '' : state.readNote.get(s.key) || sourceState(row);
      const bad = row?.last_error ? ' is-bad' : '';
      return `<div class="os-src-row"><button type="button" class="os-switch" role="switch" data-os-source="${esc(s.key)}" aria-checked="${on}"${busy ? ' disabled' : ''}><span class="os-switch-dot" aria-hidden="true"></span><span class="os-src-name">${esc(s.name)}</span></button>${reading ? `<span class="os-src-note" data-os-reading>${waitInlineHtml()}</span>` : note ? `<span class="os-src-note${bad}">${esc(note)}</span>` : ''}</div>`;
    }).join('')}</section>`;
  }).join('');
  return head + (state.saveFailed ? failHtml({text: '저장하지 못했어요', reason: state.saveFailed}) : '') + groups;
}

// 칸 보이기(단체 켜고 끄기·관심 주제 칸에서는 목록 칸을 감춘다).
function paintTabs() {
  if (!root) return;
  const tab = state.tab || 'all';
  root.dataset.tab = tab;
  const list = state.mode === 'list';
  refreshScreenFind();
  // 단체 켜고 끄기 칸은 [사회운동] 칸 안이다.
  const show = (sel, on) => { const el = $(sel); if (el) el.hidden = !on; };
  show('[data-os-panel-new]', state.mode === 'sources' || (list && tab === 'movement'));
  show('[data-now-panel-all]', list && tab === 'all');
  show('[data-now-panel-news]', list && tab === 'media');
  show('[data-os-search]', list && state.searching && !!state.query && !findTab(tab));
  show('[data-now-interests]', state.mode === 'interests');
  show('[data-now-hidden]', state.mode === 'hidden');
  paintMediaButton();
  paintLead();
}
// 관심 주제 후보는 목록 위 줄이 아니라 화면 머리 ⋯ 메뉴 안 '관심 주제 후보 n' 한 줄(S69-70, 사용자 11/24 20:45 "줄 차지하는게 보기싫음 / ... 안에 넣어줘"). 0개면 그 줄도 없다.
// 탭 하나 보이기. save=true면 서버에 마지막 탭으로 기억(view_prefs.news_tab). [언론]은 처음 보일 때 그 칸 주인이 불러온다.
// RTB2: 안쪽 칸은 글 세 칸(전체·사회운동·언론)뿐 — 옛 [밑줄]·[메모] 값이 오면 마지막 글 칸으로 연다(밑줄·메모는 아래 막대).
function setTab(tab, {save = true} = {}) {
  tab = keepNowTab(tab);
  if (!TEXT_TABS.includes(tab)) tab = state.textTab || 'all';
  const changed = state.tab !== tab;
  state.tab = tab; state.tabSet = true;
  if (TEXT_TABS.includes(tab)) state.textTab = tab;
  const media = keepMedia(tab, state.media), mediaChanged = media !== state.media;
  state.media = media;
  if (changed && detail.current() && detailFrom !== tab) fitWanted = true;
  if (tab === 'all') allFind.set(state.query);
  paintTabs();
  if (changed || mediaChanged) {
    if (tab === 'media') window.KPTUNews?.enter?.();
    else if (tab === 'all') { if (mediaChanged || !state.newsLoaded) loadNews(); if (mediaChanged) loadPosts(); else paint(); }
    else if (mediaChanged) loadPosts(); else paint();
  }
  if (save && SAVED_TAB_IDS.includes(tab) && viewPrefs.get('news_tab') !== tab) { viewPrefs.set('news_tab', tab, {rejectable: true}); void viewPrefs.flush?.(); }
  autoOpenTop();
}
// 처음 탭: 서버에 기억한 news_tab, 없으면 옛 now_tab을 바꿔 한 번 옮겨 적는다(옛 값은 그대로 둔다).
function restoreTab() {
  const start = startTab(viewPrefs.get('news_tab'), viewPrefs.get('now_tab'));
  setTab(start.tab, {save: start.migrate});
}

// 줄을 밀어 연 칸은 늦게 온 읽기로 목록을 다시 그려도 같은 줄에 그대로 둔다(row-swipe.js keep — [언론] 칸 news-clipping.js와 같음).
var rowSwipes; // 줄 밀기는 아래에서 붙인다
function keepSwipes(draw) { return (rowSwipes || []).reduce((next, swipe) => () => swipe.keep(next), draw)(); }
function paint() { return keepSwipes(paintNow); }
function paintNow() {
  if (!root) return;
  root.dataset.mode = state.mode;
  paintTabs();
  // 위쪽 작은 줄: 마지막으로 읽은 시각 · 다음 읽기(켠 단체가 있을 때만, 목록 칸에서만).
  const when = $('[data-os-when]');
  if (when) {
    const reading = [...state.reading].map(nameOf).join(', ');
    const text = state.mode !== 'list' || reading ? '' : state.sourcesLoaded ? feedWhen([...state.sources.values()]) : '';
    if (state.mode === 'list' && reading) when.innerHTML = `<span class="os-reading">${esc(reading)}</span> ${waitInlineHtml()}`;
    else when.textContent = text;
    when.hidden = !(text || (state.mode === 'list' && reading));
  }
  const list = $('[data-os-list]'), sources = $('[data-os-sources]'), all = $('[data-nw-all]');
  if (state.mode === 'sources') { sources.innerHTML = sourcesHtml(); list.replaceChildren(); }
  else { list.innerHTML = state.mode === 'list' && state.tab === 'movement' ? listHtml() : ''; sources.replaceChildren(); }
  if (all) all.innerHTML = state.mode === 'list' && state.tab === 'all' ? allHtml() : '';
  paintLead();
  mountSplit();
  autoOpenTop();
}
function paintList() { return keepSwipes(paintListNow); }
function paintListNow() {
  if (state.mode !== 'list') return;
  if (state.tab === 'movement') { const list = $('[data-os-list]'); if (list) list.innerHTML = listHtml(); }
  else if (state.tab === 'all') { const all = $('[data-nw-all]'); if (all) all.innerHTML = allHtml(); }
  paintLead();
  autoOpenTop();
}
// 읽음 표시가 서버에서 오면(또는 상세를 열어 읽음이 되면) 보이는 목록을 다시 그린다(각 칸 주인이 자기 칸만).
onReads(() => { paintList(); });
// UI-Now PC정돈(사용자 11/03 09:39): PC·폴드 펼침에서 상세 칸이 비어 안내문만 있지 않게 — 목록이 보이면 맨 위 글을 바로 연다(탭마다 이 화면에 들어온 뒤 한 번,
// 닫으면 다시 열지 않음). 글이 없는 탭(빈 목록)은 상세 칸을 열지 않고 목록이 폭을 쓴다(CSS가 data-detail="closed"일 때 한 칸).
const autoOpened = new Set();
let autoOpenWaiting = false; // 열린 메뉴가 닫힌 뒤 맨 위 글 열기를 한 번만 걸어 둠
let restoring = false; // 주소에 남은 글을 다시 열기(restorePlaced)
// S63-11: 탭 목록이 다 그려졌으면(줄·빈 목록·실패 표시) 열린 글이 그 목록에 있는지 한 번 본다. 없으면 오른쪽을 비우고 한 줄 안내.
const settled = panel => !!panel.querySelector('.now-row, details[data-os-intl], [data-wait-empty], [data-wait-fail]') && !panel.querySelector('kptu-wait:not(.wait-inline)');
function fitDetail() {
  if (!fitWanted || restoring) return;
  const c = detail.current(), panel = $(`#${PANEL[state.tab] || ''}`);
  if (!c || detailFrom === state.tab) { fitWanted = false; return; }
  if (!panel || !settled(panel)) return;
  fitWanted = false;
  if (panel.querySelector(`.now-row[data-nw-key="${CSS.escape(itemKey(c))}"]`)) { detailFrom = state.tab; return; }
  clearDetail(panel);
}
function clearDetail(panel) {
  detail.close();
  if (root) root.dataset.detail = PC.matches && panel?.querySelector('.now-row') ? 'empty' : 'closed'; refreshScreenFind();
  mountSplit();
  window.KPTURouter?.setPlace?.('outside', {item: null});
  markOpen();
}
function autoOpenTop() {
  if (PC.matches && state.mode === 'list') fitDetail();
  if (!PC.matches || state.mode !== 'list' || detail.current() || autoOpened.has(state.tab) || restoring) return;
  // STAB-갈래4흔들림: 목록이 오기 전에 ⋯ 같은 메뉴를 열어 두었으면 그 메뉴가 닫힌 뒤에 한 번 다시 본다(고르는 동안 화면을 바꾸지 않게).
  if (anyMenuOpen()) { if (!autoOpenWaiting) { autoOpenWaiting = true; whenMenusClosed(() => { autoOpenWaiting = false; autoOpenTop(); }); } return; }
  const panel = $(`#${PANEL[state.tab] || ''}`);
  const btn = panel?.querySelector('.now-row .now-open');
  if (!btn) return;
  autoOpened.add(state.tab);
  autoOpening = true;
  // 단추 누르기(btn.click())를 흉내 내지 않는다: 그 누름은 '바깥 누름'으로 퍼져, 목록이 오기 전에 연 폰·펼친 폴드 [메뉴] 창을 저절로 닫았다.
  try { openRow(btn); } finally { autoOpening = false; }
}
// 목록 줄 하나의 글 열기: 사람이 누른 줄(onClick)과 저절로 여는 맨 위 줄(autoOpenTop)이 같이 쓴다.
function openRow(b) {
  const [type, id] = (b.closest('[data-nw-key]')?.dataset.nwKey || '').split(':');
  // [언론] 칸의 글은 그 칸 주인(news-clipping.js)의 목록에 있다.
  const row = (state.tab === 'media' && type === 'news' && window.KPTUNews?.item?.(id)) || rowById(type, id);
  if (row) openDetail({type, id}, describe(type, row));
}

// ---------- 불러오기 ----------
function resetIfOwnerChanged() {
  const scope = scopeOf();
  if (state.scope === scope) return;
  closeLayer();
  state = fresh(); state.scope = scope; roomsWait = null; leads.all = leads.movement = leads.media = null;
  search.reset(); allFind.reset();
  detail.reset(); interests.reset(); folds.clear();
  detailFrom = ''; fitWanted = false;
  if (root) root.dataset.detail = 'closed'; refreshScreenFind();
  refreshScreenFind();
}

// 숨기거나 별표(= 보관)한 사회운동 글 표시(줄 밀기·상세 단추가 같은 서버 표시를 쓴다). 숨긴 글은 목록에서 감추고, 별표한 글은 ★와 오른쪽 밀기 '보관 풀기'.
async function loadMarks() {
  const scope = state.scope;
  try {
    const rows = await freshRead(() => readOutsideMarks()); // UI-바로반영(이슈 3885): 누른 뜻이 들어간 뒤에 읽고, 읽는 사이 또 누르면 다시 읽는다(옛 목록이 방금 누른 화면을 덮지 않게)
    if (scope !== state.scope || !Array.isArray(rows)) return;
    state.marks = new Map(rows.map(r => [r.post_id, {starred: !!r.starred_at, dismissed: !!r.dismissed_at}]));
  } catch { /* 표시를 못 읽으면 목록은 그대로 */ }
}
const markOf = id => state.marks.get(id) || {starred: false, dismissed: false};
async function loadPosts({append = false, keep = false} = {}) {
  const w = workspaceOf(), seq = ++loadSeq;
  if (!w) return;
  const keys = outsideKeys();
  if (append) { state.more = true; paint(); }
  else { state.postsFailed = false; if (!keep || !state.postsLoaded) { state.postsLoaded = false; state.posts = []; } paint(); }
  try {
    if (!append) await loadMarks();
    const rows = await freshRead(() => readPosts(w, keys, append ? state.posts.length : 0)); // UI-바로반영(이슈 3885): 누른 뜻이 들어간 뒤에 읽고, 읽는 사이 또 누르면 다시 읽는다(옛 목록이 방금 누른 화면을 덮지 않게)
    await roomsFor(Array.isArray(rows) ? rows : []);
    if (seq !== loadSeq) return;
    const got = Array.isArray(rows) ? rows : [];
    const page = got.slice(0, PAGE_SIZE);
    state.posts = append ? [...state.posts, ...page.filter(p => !state.posts.some(x => x.id === p.id))] : page;
    state.end = got.length <= PAGE_SIZE;
    state.postsLoaded = true;
    void ensureReads(page.map(p => ({type: 'outside', id: p.id})));
  } catch {
    if (seq !== loadSeq) return;
    if (!append) state.postsFailed = true;
  } finally {
    if (seq === loadSeq) { state.more = false; paint(); }
  }
}
async function loadNews({append = false, keep = false} = {}) {
  const w = workspaceOf(), seq = ++newsSeq;
  if (!w) return;
  if (!append) { state.newsFailed = false; if (!keep || !state.newsLoaded) { state.newsLoaded = false; state.news = []; } }
  try {
    await newsMeta();
    const got = await freshRead(() => readNews(w, newsKeys(), append ? state.newsRaw : 0)); // UI-바로반영(이슈 3885): 누른 뜻이 들어간 뒤에 읽고, 읽는 사이 또 누르면 다시 읽는다(옛 목록이 방금 누른 화면을 덮지 않게)
    if (seq !== newsSeq) return;
    const page = got.rows;
    state.news = append ? [...state.news, ...page.filter(p => !state.news.some(x => x.id === p.id))] : page;
    state.newsRaw = (append ? state.newsRaw : 0) + got.raw;
    state.newsEnd = got.end;
    state.newsLoaded = true;
    void ensureReads(page.map(p => ({type: 'news', id: p.id})));
  } catch {
    if (seq !== newsSeq) return;
    if (!append) { state.newsFailed = true; state.newsLoaded = true; }
  } finally {
    if (seq === newsSeq) paint();
  }
}
// 언론 매체 카탈로그·켠 매체(뉴스 칸 주인 news-clipping.js가 서버에서 한 번 읽어 둔 것). 매체 고르기·색·[전체] 거르기에 쓴다.
async function newsMeta() {
  try { const m = await window.KPTUNews?.meta?.(); if (m) state.newsMeta = {catalog: m.catalog || [], enabled: m.enabled || []}; } catch { /* 없으면 언론 매체 없이 */ }
  return state.newsMeta;
}
async function loadMore() {
  if (state.more) return;
  state.more = true; paint();
  await Promise.allSettled([state.end ? null : loadPosts({append: true}), state.newsEnd ? null : loadNews({append: true})]);
  state.more = false; paint();
}

let entering = null;
async function load() {
  const w = workspaceOf();
  if (!w) return;
  const scope = state.scope;
  const [catalog, sources] = await Promise.allSettled([
    state.catalog ? Promise.resolve(state.catalog) : readCatalog(),
    readSources(w),
  ]);
  if (scope !== state.scope) return;
  if (catalog.status === 'fulfilled') { state.catalog = catalog.value; state.catalogFailed = false; } else state.catalogFailed = true;
  roomsWait = null;
  if (state.media !== MEDIA_ALL) await needRooms();
  if (scope !== state.scope) return;
  if (sources.status === 'fulfilled' && Array.isArray(sources.value)) {
    state.sources = new Map(ownSourceRows(sources.value).map(r => [r.source_key, r]));
    state.sourcesLoaded = true; state.sourcesFailed = false;
  } else if (!state.sourcesLoaded) state.sourcesFailed = true;
  if (!state.seenRead) {
    state.seenRead = true;
    // 지금 본 것으로 둔다(알림 줄 '새 성명 n건'이 이 시각 뒤 글만 센다). 실패해도 화면은 그대로.
    writeSeen(w, new Date().toISOString()).catch(() => {});
  }
  paintMediaButton();
  await Promise.allSettled([loadPosts({keep: true}), state.tab === 'all' ? loadNews({keep: true}) : newsMeta()]);
  paintMediaButton();
}
// 주소에 남은 글(새로고침·되돌아온 주소)을 다시 연다. 그동안 PC 맨 위 글 저절로 열기는 쉰다.
function restorePlaced() {
  const placed = () => window.KPTURouter?.place?.('outside')?.item || '', key = placed();
  const m = /^(outside|news):(.+)$/.exec(key);
  if (!m || !isUuid(m[2]) || detail.current() || restoring) return;
  restoring = true;
  fetchItem(m[1], m[2]).then(row => {
    // 글을 읽는 동안 뒤로가기로 목록에 갔으면(주소에 그 글이 없음) 열지 않는다 — 방금 닫은 글이 다시 뜨지 않게.
    if (!row || detail.current() || placed() !== key || window.KPTURouter?.current !== 'outside') return;
    // S63-11: 그 글이 들어 있는 탭으로 맞춘다(기억한 마지막 탭은 그대로 — 저장하지 않음).
    const want = tabForItem(m[1], state.tab || 'all');
    if (want !== (state.tab || 'all')) setTab(want, {save: false});
    autoOpened.add(state.tab);
    openDetail({type: m[1], id: row.id}, describe(m[1], row));
  }).catch(() => {}).finally(() => { restoring = false; autoOpenTop(); });
}
async function openWanted(w, {picked = true, from = ''} = {}) {
  if (w.highlight) { void openHighlight({id: w.highlight, source_type: w.type, source_id: w.id}); return; }
  let row = null;
  try { row = await fetchItem(w.type, w.id); } catch { row = null; }
  if (!row) { notify('원래 글을 찾지 못했어요', {record: false}); return; }
  openDetail({type: w.type, id: row.id}, describe(w.type, row), {picked, from});
}
// S68-54 읽을 거리 줄에서 바로 글 보기: 라우터 openFrom의 ready에서 글을 미리 읽어 둔다(prepareItem). 들어올 때(enter)는 그 글이 든 탭만 맞추고
// 맨 위 글 저절로 열기·주소 글 다시 열기를 쉬며, 같은 순간 openItem이 상세를 연다 — 목록이 한 번도 그려져 보이지 않는다(화면 메모리만).
let prepared = null;
const preparedFor = item => !!prepared && prepared.type === item?.type && (prepared.id === item.id || prepared.row.id === item.id);
function enter() {
  resetIfOwnerChanged();
  if (prepared) {
    const tab = keepNowTab(openTabFor(prepared.type));
    autoOpened.add(tab);
    setTab(tab, {save: false});
  } else restorePlaced();
  // 처음 들어올 때 탭: 노트 [기사로 가기]면 [언론], 아니면 서버에 기억한 마지막 탭(news_tab, 없으면 옛 now_tab을 옮김, 둘 다 없으면 전체).
  // 주소 ?view=news(옛 ?view=outside·?view=now 포함, S51-17 P5)는 탭을 정하지 않는다. 알림 줄 [보기]는 [사회운동](requestNewsTab).
  const asked = takeNewsTab(), wanted = takeNewsOpen();
  if (hasNewsItem()) { state.tab = ''; setTab('media', {save: false}); }
  // NOTE-News밑줄보관보기: 노트 'News에서'의 밑줄 → [밑줄] 탭 + 그 글 그 자리로, 보관한 글 → 그 글이 든 탭([언론]·[사회운동]) + 그 글 상세(S68-24 [보관] 탭 없앰).
  // HLJ1: 다른 화면(노트 [메모]·'News에서')이 연 글은 목록에서 고른 글이 아니다 — PC에서도 뒤로가기 한 번 = 그 화면(openFrom 한 걸음), 고르기 걸음(pick)을 더하지 않는다.
  else if (wanted) { setTab(openTabFor(wanted.type, !!wanted.highlight), {save: false}); void openWanted(wanted, {picked: false}); }
  else if (asked) setTab(asked, {save: false});
  else if (!state.tabSet) {
    restoreTab();
    // 화면 기억을 아직 서버에서 못 읽었으면(첫 로딩) 읽은 뒤 한 번 더 — 그사이 사용자가 탭을 고르면 그대로 둔다.
    if (viewPrefs.status?.() !== 'ok') state.tabSet = false;
  }
  // 다시 들어온 때도 보이는 탭 칸을 새로 읽는다([언론]은 그 모듈이).
  else if (state.tab === 'media') window.KPTUNews?.enter?.();
  if (!interests.loaded()) interests.load().then(() => { if (state.mode === 'list') { paintList(); paintNewsTab(); } });
  askInterests();
  paint();
  entering ||= load().catch(() => {}).finally(() => { entering = null; });
  return entering;
}

// ---------- 단체 켜고 끄기 칸(같은 화면 안, 뒤로가기 한 번 = 목록) ----------
function openSources() {
  state.mode = 'sources'; state.saveFailed = '';
  layer ||= window.KPTURouter?.layer?.open('outside-sources', {reopen: () => openSources(), close: () => { layer = null; backToList(); return true; }}) || null;
  paint();
  window.scrollTo({top: 0, behavior: 'instant'});
  $('[data-os-back]')?.focus({preventScroll: true});
  if (!state.catalog || !state.sourcesLoaded) load().catch(() => {});
}
let listDirty = false;
function backToList() {
  if (state.mode !== 'sources') return;
  state.mode = 'list'; state.saveFailed = '';
  paint();
  $('[data-os-more]')?.focus({preventScroll: true});
  if (listDirty) { listDirty = false; loadPosts(); }
}
function closeLayer() { const l = layer; layer = null; l?.close(); }

async function toggleSource(key) {
  const w = workspaceOf();
  if (!w || state.saving.has(key) || !catalogOf(key)) return;
  const next = state.sources.get(key)?.enabled !== true;
  state.saving.add(key); state.saveFailed = ''; paint();
  try {
    const row = await writeSource(w, key, next);
    state.sources.set(key, row);
    listDirty = true;
    state.readNote.delete(key);
    if (next) readNow(key);
  } catch (e) {
    state.saveFailed = e?.status ? `HTTP ${e.status}` : '';
    if (!state.saveFailed) state.saveFailed = '잠시 뒤 다시';
  } finally {
    state.saving.delete(key);
    paint();
    root?.querySelector(`[data-os-source="${CSS.escape(key)}"]`)?.focus({preventScroll: true});
  }
}

// 켜면 그 단체만 바로 한 번 읽는다. 기다리는 동안 공용 작은 기다림 표시, 끝나면 단체 줄(마지막 읽은 시각)과 목록을 다시 읽는다.
// 실패해도 켬은 그대로이고 다음 예약 실행이 읽는다.
async function readNow(key) {
  if (state.reading.has(key)) return;
  const scope = state.scope;
  state.reading.add(key); paint();
  let note = '';
  try {
    const r = await readNowApi(key);
    // 공공운수노조는 하루 3번 예약 때만 읽는다(서버가 바로 읽기를 하지 않음, 사용자 결정 11/01 16:49).
    if (r?.status === 'scheduled_only') note = '예약 때 읽음';
  } catch (e) {
    note = e?.status === 429 ? '오늘 바로 읽기를 다 씀 · 예약 때 읽음' : '바로 읽기 실패 · 예약 때 읽음';
  }
  if (scope !== state.scope) return;
  state.reading.delete(key);
  if (note) state.readNote.set(key, note);
  const w = workspaceOf();
  try {
    const rows = w ? await readSources(w) : null;
    if (scope !== state.scope) return;
    if (Array.isArray(rows)) state.sources = new Map(ownSourceRows(rows).map(r => [r.source_key, r]));
  } catch { /* 단체 줄은 그대로 */ }
  if (scope !== state.scope) return;
  if (state.mode === 'list') { listDirty = false; loadPosts({keep: true}); } else { listDirty = true; paint(); }
}

// [지금 채우기](NEWS-클리핑 C1, 사용자 11/01 22:34): 켠 단체를 하나씩 바로 읽고, 언론 쪽은 뉴스 칸 주인이 서버 fill_now로 채운다.
// 마지막으로 읽은 지 얼마 안 된 단체·하루 횟수는 서버가 거른다(새 읽기 길을 만들지 않음).
let filling = false;
async function fillNow() {
  if (filling) return;
  const scope = state.scope;
  filling = true;
  window.KPTUNews?.act?.('fill');
  try {
    if (!state.sourcesLoaded) await load().catch(() => {});
    for (const key of enabledNow().filter(k => catalogOf(k))) { // news- 키(뉴스 클리핑 매체)는 같은 표에 있지만 이 화면 단체가 아님
      if (scope !== state.scope) break;
      await readNow(key);
    }
  } finally { filling = false; }
}
// 언론 쪽 칸(매체 켜고 끄기·키워드·별표 폴더)은 [언론] 칸 안이라 그 탭을 보인 뒤 칸 주인이 연다.
function newsPanel(mode) { if (state.tab !== 'media') setTab('media'); window.KPTUNews?.act?.(mode); }

// ---------- 찾기 칸 ----------
// 글자를 바꾸면 보이는 목록을 제목으로 바로 거른다(화면 목록에서). Enter를 누르면 문장 찾기 결과 칸이 목록 위에 열린다(지운 칸은 닫힘).
function setQuery(raw, {submit = false} = {}) {
  const query = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const changed = query !== state.query;
  state.query = query;
  const server = findTab(state.tab); // [전체]·[언론] = 서버 찾기(Enter는 바로), 그 밖 탭 = 제목 거르기 + Enter 문장 찾기
  if (!query) state.searching = false;
  else if (submit && !server) state.searching = true;
  if (state.tab === 'all') allFind.set(query, {now: submit});
  paintTabs();
  if (changed || (submit && server)) { paintList(); if (state.tab === 'media') window.KPTUNews?.repaint?.({submit}); }
  if (submit && query && !server) search.run(query);
  if (!query) search.clear();
}

// ---------- 누르기 ----------
// MU2-5 READ-수집설정: 머리 ⋯ = [지금 채우기] · [수집 설정…] · [숨긴 글](OS_HEAD_MENU 한 표). [수집 설정…]은 공용 고르기 창(choice-sheet.js — 폰은 누른 ⋯ 아래 작은 창·
// 자리가 없으면 아래에서 올라오는 판, PC는 ⋯ 옆 작은 창, Esc·뒤로가기·바깥 누름으로 닫힘) 하나에 '무엇을 모을지' 줄(osSetItems — 관심 주제 후보가 있으면 '관심 주제 후보 n' 한 줄 더).
// 창 줄을 누르면 창이 닫힌 뒤(뒤로가기 기록 정리·초점 복귀 뒤) 예전 머리 ⋯ 줄과 같은 길(runAct)로 그 칸을 연다.
function runAct(a) {
  if (a === 'sources') openSources(); else if (a === 'fill') fillNow(); else if (a === 'interests') openInterests(); else if (a === 'hidden') openHidden();
  else if (a === 'news-sources') newsPanel('sources'); else if (a === 'keywords' || a === 'folders') newsPanel(a);
}
const SET_ACTS = new Set(osSetItems(1).map(it => it.act));
// 창 부품은 처음 [수집 설정…]을 누를 때 불러온다(읽을 거리 첫 화면 사슬에 넣지 않음 — 모양 파일은 부품이 스스로 붙임, part-styles.js).
let setSheet = null;
async function openSettings(trigger) {
  const {createChoiceSheet} = await import('./choice-sheet.js');
  setSheet ||= createChoiceSheet({id: 'osSetSheet', titleId: 'osSetSheetTitle', historyKey: 'kptuOutsideSettings', canOpen: () => !!root?.isConnected, choices: async () => {},
    render: () => ({title: OS_SET_TITLE, html: osSetItems(interests.candidates()).map(it => `<button type="button" class="home-choice-row" style="--home-choice-depth:0" data-depth="0" data-sheet-value="${esc(it.act)}" data-os-set="${esc(it.act)}"${it.cand ? ' data-os-cand' : ''}><span class="home-choice-name">${esc(it.label)}</span></button>`).join('')}),
    onSelect: (kind, act) => { if (SET_ACTS.has(act)) queueMicrotask(() => setSheet.close().then(() => runAct(act))); }});
  return setSheet.open('settings', trigger);
}
const menu = createAnchoredMenu({id: 'osMenu', className: 'topline-add-menu os-menu', label: '읽을 거리 메뉴', historyKey: 'kptuOutsideMenu', key: () => 'head',
  render: () => OS_HEAD_MENU.map(it => `<button type="button" data-os-act="${it.act}"${it.popup ? ' aria-haspopup="dialog"' : ''}${it.act === 'fill' && filling ? ' disabled' : ''}>${esc(it.label)}</button>`).join(''),
  onAction: (button, active) => {
    const a = button.dataset.osAct;
    if (a === OS_SET_ACT) { void openSettings(active?.trigger?.isConnected ? active.trigger : tools.querySelector('[data-os-more]') || root.querySelector('[data-os-more]')); return; }
    runAct(a);
  }});

function onClick(event) {
  const b = event.target.closest('button');
  if (!b || !(root.contains(b) || tools.contains(b))) return;
  if (b.matches('[data-now-open]')) { openRow(b); return; }
  if (b.matches('[data-nw-media]')) { void needRooms().then(() => { if (b.isConnected && window.KPTURouter?.current === 'outside') openMediaPicker(b); }); return; }
  if (b.matches('[data-now-hidden-back]')) { closeHiddenLayer(); backFromHidden(); return; }
  if (b.matches('[data-now-interests-back]')) { const l = interestsLayer; interestsLayer = null; l?.close(); backFromInterests(); return; }
  if (b.matches('[data-os-more]')) { menu.open(b); return; }
  if (b.matches('[data-os-open-sources]')) { openSources(); return; }
  if (b.matches('[data-os-back]')) { closeLayer(); backToList(); return; }
  if (b.matches('[data-os-source]')) { toggleSource(b.dataset.osSource); return; }
  if (b.matches('[data-os-more-posts]')) { loadPosts({append: true}); return; }
  if (b.matches('[data-nw-all-more]')) { loadMore(); return; }
  if (b.matches('[data-nw-find-retry]')) { allFind.again(); return; }
  if (b.matches('[data-os-retry]')) { load().catch(() => {}); paint(); }
}
root?.addEventListener('click', onClick);
// S71-59: PC 틀은 상자가 화면 안 탭 줄 옆(root 안)이라 위 root 처리가 받는다 — 두 번 받지 않게 root 밖(폰 머리 줄)일 때만.
tools.addEventListener('click', e => { if (!root?.contains(tools)) onClick(e); });
// 매체 묶음 펼침·접힘을 기억. [언론] 칸(news-clipping.js)도 이 화면 안이라 같이 잡힌다.
// 누른 순간(클릭·Enter·Space 모두 click)에 바로 적는다 — toggle 알림은 늦게 와서 그사이 목록을 다시 그리면 떨어진 줄에 가 버린다.
// toggle(거품 없음 → 잡기 단계)은 그 밖의 길(브라우저 찾기로 열림 등)을 맞춘다.
const keepFold = (d, open) => { if (open) folds.add(d.dataset.nwFold); else folds.delete(d.dataset.nwFold); };
root?.addEventListener('click', event => {
  const d = event.target.closest?.('summary')?.parentElement;
  if (d?.matches?.('details[data-nw-fold]') && root.contains(d)) keepFold(d, !d.open);
}, true);
root?.addEventListener('toggle', event => {
  const d = event.target;
  if (d?.matches?.('details[data-nw-fold]') && d.isConnected) keepFold(d, d.open);
}, true);
// S63-11 '국제' 묶음 펼침(화면 메모리). 펼치면 그 안 줄을 그린다.
root?.addEventListener('toggle', event => {
  const d = event.target;
  if (!d?.matches?.('details[data-os-intl]') || !d.isConnected || d.open === state.intlOpen) return;
  state.intlOpen = d.open;
  paintList();
}, true);
// S70-54 UI-검색창하나로: 찾기는 맨 위 칸(화면 찾기). 치면 setQuery, Enter면 setQuery(…, {submit}) — 옛 찾기 줄이 하던 그대로.
// 목록 화면일 때만(단체 켜고 끄기·관심 주제 칸, [언론] 안 키워드·폴더 칸, 폰에서 글을 연 화면은 옛 줄도 없었다).
let findText = '';
registerScreenFind('outside', {
  label: '읽을 거리에서 찾기',
  foot: () => mainBox, // '전체에서 「…」 찾기 →' 줄은 목록 칸(#nowMain) 맨 아래
  meaning: false, // 문장은 이 화면의 Enter 문장 찾기(서버)가 이미 맡는다 — AI 찾기 풀이를 겹쳐 부르지 않는다
  active: () => window.KPTURouter?.current === 'outside' && state.mode === 'list' && !(NARROW.matches && root?.dataset.detail === 'open')
    && !(state.tab === 'media' && document.getElementById('newsRoot')?.dataset.mode && document.getElementById('newsRoot').dataset.mode !== 'list'),
  value: () => (state.query ? findText : ''),
  apply: (raw, {submit = false} = {}) => { findText = String(raw ?? ''); setQuery(findText, {submit}); },
});

// RSW1(2026-12-10 사용자 결정, 요청 3976번): 좌우 밀기로 보기를 넘기던 것(NEWS P4b·V93-SW1)과 그 밀기 칸(S51-24 gesture-fill.js)은 없앴다.
// RTB2: [글|밑줄|메모] 탭 줄도 없앴다(아래 막대 read-bar.js). 글 줄 밀기(아래)는 그대로.

// 글 줄 밀기·마우스 단추(왼쪽 = 숨기기, 오른쪽 = 보관). [전체]·[사회운동]은 여기서, [언론]은 news-clipping.js가 같은 부품(now-row-acts.js)을 붙인다.
const itemOfRow = el => { const [type, id] = String(el.dataset.nwKey || '').split(':'); return (type === 'outside' || type === 'news') && id ? {type, id} : null; };
function rowChanged(item, kind, on) {
  if (item.type === 'news') {
    const it = state.news.find(x => x.id === item.id), hit = findNews().find(x => x.id === item.id);
    const gone = kind === 'hide' || kind === 'delete'; // S67-11: [삭제](내가 넣은 기사)도 목록에서 빠지고, 되돌리면 다시 읽는다
    if (gone) { if (on) state.news = state.news.filter(x => x.id !== item.id); else loadNews({keep: true}); }
    else if (it) it.starred_at = on ? new Date().toISOString() : null;
    if (hit && gone && on) { const r = findNews(); r.splice(r.indexOf(hit), 1); }
    else if (hit && !gone) hit.starred_at = on ? new Date().toISOString() : null;
    if (kind === 'delete') { window.KPTUNews?.refresh?.(); if (on && detail.current()?.type === 'news' && detail.current().id === item.id) closeDetail(); }
  } else {
    const m = {...markOf(item.id)};
    if (kind === 'hide') m.dismissed = on; else m.starred = on;
    state.marks.set(item.id, m);
  }
  paintList();
}
rowSwipes = ['[data-os-list]', '[data-nw-all]'].map(sel =>
  bindNowRows(root?.querySelector(sel), {row: '[data-nw-key]', itemOf: itemOfRow, rate: true, // HOME-읽을거리평가: 밀기·⋯ [좋아요]·[별로예요]
    isSaved: item => (item.type === 'news' ? !!(state.news.find(x => x.id === item.id) || findNews().find(x => x.id === item.id))?.starred_at : markOf(item.id).starred),
    canDelete: item => item.type === 'news' && canDeleteNews(state.news.find(x => x.id === item.id) || findNews().find(x => x.id === item.id)), changed: rowChanged,
    canEdit: item => item.type === 'news', onEdit: item => editRow(item), onMemo: item => memoRow(item), // V91-HL5: 줄 아이콘·메뉴 [메모]
    // S71-69 SHARE-글공유: 줄 밀기·⋯·우클릭 [공유] = 제목 + 원래 주소(link-share.js).
    shareOf: item => { const row = rowById(item.type, item.id); return row ? describe(item.type, row) : null; },
    // V93-MD7: 줄 ⋯·우클릭 맨 끝 [매체 삭제] = 글 보기 ⋯와 같은 removeMedia 한 곳(켠 매체의 글만).
    mediaOf: item => { const row = rowById(item.type, item.id); return row ? mediaOfHead(item, describe(item.type, row)) : null; },
    onRemoveMedia: (item, anchor) => { const row = rowById(item.type, item.id); if (row) removeMediaOf(item, describe(item.type, row), anchor); }}));
// 목록에 있는 글 하나(뉴스·사회운동, 찾기 결과 포함).
function rowById(type, id) {
  return type === 'news' ? state.news.find(x => x.id === id) || findNews().find(x => x.id === id) || null : state.posts.find(x => x.id === id) || findPosts().find(x => x.id === id) || null;
}
// S70-62 READ-밀기메뉴: 줄 [수정] = 그 글 보기를 열고 기존 ⋯ [수정] 창(now-detail edit — 뉴스 기사만: 제목·매체·본문). 사회운동 글은 수집한 그대로라 [수정]이 없다.
function editRow(item, head = null) {
  if (item?.type !== 'news') return;
  const row = state.news.find(x => x.id === item.id) || findNews().find(x => x.id === item.id);
  const h = head || (row ? describe('news', row) : null);
  if (!h) return;
  openDetail(item, h, {picked: true});
  if (detail.current()) void detail.edit();
}
// V91-HL5 줄 [메모]: 그 글 보기를 열고 메모 쓰기 칸으로(글 보기 아래 기존 메모 칸 — 새 창 없음). 뉴스·사회운동 글 모두.
function memoRow(item, head = null) {
  const row = rowById(item?.type, item?.id);
  const h = head || (row ? describe(item.type, row) : null);
  if (!h) return;
  openDetail(item, h, {picked: true});
  if (detail.current()) void detail.memo();
}
window.addEventListener('kptu:view-changed', event => {
  if (event.detail?.view === 'outside') return;
  prepared = null; // S68-54: 미리 읽은 글은 이 화면으로 오는 그 걸음에만 쓴다
  // 다른 화면으로 가면 켜고 끄기 칸은 닫힌 것으로(라우터가 그 화면의 겹을 정리한다). 다음에 들어오면 목록부터, 새 표시는 다시 읽는다.
  layer = null; detailLayer = null; interestsLayer = null; hiddenLayer = null; autoOpened.clear();
  if (mediaPicker?.isOpen) void mediaPicker.close();
  if (state.mode !== 'list') { state.mode = 'list'; listDirty = false; }
  state.seenRead = false;
  if (detail.current()) { detail.close(); if (root) root.dataset.detail = 'closed'; refreshScreenFind(); }
});
window.KPTURouter?.on?.('outside', () => { enter(); });
window.addEventListener('kptu:view-prefs-ready', () => {
  if (state.tabSet || window.KPTURouter?.current !== 'outside') return;
  restoreTab();
});
// sourceName: 사회운동 글 매체 이름(목록을 읽은 뒤에만, 아니면 null — 노트 'News에서 › 보관한 글' 줄이 쓴다).
// prepareItem: 같은 줄이 openFrom의 ready에서 먼저 불러 글을 읽어 둔다(못 읽으면 false — 화면을 옮기지 않음). openItem은 그 글을 바로 연다.
// openItem: 읽을 거리 [News] 줄(reading.js)이 라우터 openFrom 안에서 부른다 — 그 글이 든 탭 + 지금 상세(원문·밑줄) 그대로.
// 저장한 글에서 연 글이라 상세에 from 'saved'를 넘긴다(아래 줄 [관심 없음] 없음, S69-03). 폰 상세 겹은 openFrom이 남긴 칸을 쓰고,
// PC는 목록 고름 기록(pick)을 남기지 않아 뒤로 한 번 = 읽을 거리.
window.KPTUOutside = {refresh: () => load(), sourceName: key => catalogOf(key)?.name || roomOf(key)?.name || null,
  prepareItem: async item => {
    prepared = null;
    if (!item || !['news', 'outside'].includes(item.type) || !isUuid(item.id)) return false;
    let row = null;
    try { row = await fetchItem(item.type, item.id); } catch { row = null; }
    if (!row) return false;
    prepared = {type: item.type, id: item.id, row};
    return true;
  },
  dropItem: () => { prepared = null; },
  // edit(S69 저장한 글 ⋯ [수정]): 연 뒤 그 글 보기의 ⋯ [수정] 창을 바로 연다(같은 부품 now-detail edit — 뉴스 기사만).
  openItem: async (item, {edit = false} = {}) => {
    if (!item || !['news', 'outside'].includes(item.type) || !isUuid(item.id)) { prepared = null; return false; }
    if (preparedFor(item)) {
      // 미리 읽은 글: 기다림 없이 이 자리에서 연다(라우터가 화면을 옮긴 같은 순간).
      const {type, row} = prepared; prepared = null;
      setTab(openTabFor(type), {save: false});
      openDetail({type, id: row.id}, describe(type, row), {picked: false, from: 'saved'});
      if (edit && detail.current()) void detail.edit();
      return !!detail.current();
    }
    prepared = null;
    setTab(openTabFor(item.type), {save: false}); await openWanted(item, {picked: false, from: 'saved'});
    if (edit && detail.current()) void detail.edit();
    return !!detail.current();
  }};
// [언론] 탭 칸 주인(news-clipping.js)이 쓰는 입구: 상세 열기·머리 만들기·줄 그리기·확정 관심 주제·환류 기록 뒤 후보 묻기·지금 탭·찾는 말·고른 매체.
window.KPTUNow = {
  open: (item, head) => openDetail(item, head), edit: (item, head) => editRow(item, head), memo: (item, head) => memoRow(item, head), listed: () => autoOpenTop(), describe, rowOf, topics: () => interests.topics(), hitOf, foldedHtml, selected: () => { const c = detail.current(); return c ? itemKey(c) : ''; },
  signaled: () => askInterests(), tab: () => state.tab, lead: n => setLead('media', n), newsFresh: (rows, o) => newsFresh(rows, o), openInterests: () => openInterests(), query: () => state.query, newsKeys: () => newsKeys(),
  mediaOf: (item, head) => mediaOfHead(item, head), removeMedia: (item, head, anchor) => removeMediaOf(item, head, anchor), // V93-MD7 [언론] 탭 줄 메뉴 [매체 삭제]
  metaChanged: m => { if (m) state.newsMeta = {catalog: m.catalog || [], enabled: m.enabled || []}; state.media = keepMedia(state.tab || 'all', state.media); paintMediaButton(); },
};
if (window.KPTURouter?.current === 'outside') enter();
})();
