import {waitHtml, waitInlineHtml, failHtml, emptyHtml} from './wait-state.js';
import {folderRowItems} from './folder-row-menu.mjs'; // V91-MU1 ③ 폴더 줄 ⋯ 한 표
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import {openFolderSheet} from './folder-dest-sheet.js'; // S69-62 폴더 고르기 = [파일] '옮길 곳' 창 하나
import {folderSiblings, nextSortOrder, cleanFolderName, folderErrorText} from './library-tree.js';
import {treeRows, folderPath, OUTSIDE, OUTSIDE_NAME} from './note-tree.mjs';
import {FOLDER_DEPTH_LIMIT} from './folder-limits.mjs';
import {askConfirm, askText} from './small-notice.js';
import {treeIconHtml} from './tree-icons.js';
import {takeNewsItem} from './news-request.mjs';
import {articleIdOf, readNewsArticles, readNewsOne, readNewsStarred, readNewsKeywordHits, writeNewsMark, writeSignal, findNewsArticles} from './feed-shared.js';
import {createFind} from './news-find.js';
import {FIND_LIMIT, FIND_EMPTY, FIND_SHORT, sinceIso, mergeFound} from './news-find-model.mjs';
import {newsPage} from './feed-shared-model.mjs';
import {sortByName} from './name-order.mjs';
import {ensureReads, onReads, readState} from './news-reads.js';
import {dayHtml, daysListHtml} from './news-row.mjs';
import {liftRelated, LIFT_LABEL} from './news-fold.mjs';
import {bindNowRows, hoverActsHtml, dropSaved, keyOf} from './now-row-acts.js';
import {quickAct, writesSettled, freshRead} from './quick-act.js';
import {canDeleteNews, setSaved} from './now-marks.js';
import {ALL, STAR, PAGE_SIZE, KEYWORD_MAX_CHARS, DEFAULT_LIMITS, REGIONS, laneFilter, orderOf, groupItems, errorNote, fillResult, needsAutoFill, cleanWord, normalizeCatalog, normalizeLimits, aiCapped, AI_CAP_NOTE, sourceNote, sourceOn, enabledSourceKeys, itemFolderId, KW_GROUP_SIZE, keywordGroups, keywordGroupLabel} from './news-clipping-model.mjs';
import {refreshScreenFind} from './screen-find.js';
// NEWS-클리핑 화면 C1·C2(설계 docs/design/news-clipping.md) → OUTSIDE-글상세 ③(11/01 23:16) → S51-8 News [언론] 탭 칸(#nowPanelNews 안 #newsRoot)의 유일한 그리기 주인.
// - 한 목록: 채널 기사 + 서버가 찾은 기사 = 하나의 스크랩. 탭 줄·좌우 밀기·위 찾기 칸·[매체 ▾]·⋯·상세 칸은 껍데기(outside-statements.js)가 갖는다.
// - 칸(같은 화면 안, 뒤로가기 한 번 = 목록, KPTURouter.layer): [키워드 고치기](app_news_keywords + 키워드에 걸린 글 모아 보기, S59-1) · [언론 매체 켜고 끄기](app_outside_sources의 news- 키)
//   · [별표 폴더](별표 기사 + 폴더 트리 note-tree.mjs treeRows, 폴더 고르기 창 folder-dest-sheet.js([파일] '옮길 곳' 창과 같은 창), 폴더 ⋯: 안에 폴더·이름 바꾸기·지우기).
// - [지금 채우기]는 news-feed fill_now. 목록을 열 때 읽기 전 채널 기사가 있으면 10분에 한 번 저절로.
// - 메모(= 노트, metadata.news_item_id)는 공용 상세(now-detail.js). 노트 [기사로 가기]는 news-request.mjs로 이 칸에서 그 기사 상세를 연다.
// - 저장은 모두 서버(작업공간 소유자 RLS · Edge는 사용자 로그인 확인). 기기 저장 없음. 하루 횟수는 서버 상수가 정하고 catalog limits로 받는다.
// 바깥에서 온 글은 모두 글자로만 그린다(esc). 로그에 기사 제목·본문·주소를 남기지 않는다. 별표는 환류 기록 한 줄을 남긴다.
// S51-8 NEWS-전면개편 P4b(설계 docs/design/news-overhaul.md 6.1절): 이 칸은 News [언론] 탭. 칩 줄([전체]·[별표])과 이 칸의 ⋯는 없앴다.
//   - 줄은 다른 탭과 같은 제목 중심 모양(news-row.mjs, 껍데기 KPTUNow.rowOf) — 요약·본문 접기·번역·메모는 목록에서 빼고 상세에서 본다.
//   - 매체 거르기는 껍데기 [매체: 전체 ▾](KPTUNow.newsKeys). 위 찾기 칸(KPTUNow.query)은 서버 찾기(S63-11, news-find.js — 최근 30일 + 별표 기사의 제목·한국어 제목·요약).
//     찾는 말이 있으면 목록 대신 찾은 기사를 같은 줄 모양으로. 안 읽은 글 굵게(news-reads.js).
//   - 줄 내용(제목 등)이 서버에서 새로 오면(열기·채우기, S63-11) 이 칸 줄을 고쳐 그리고 껍데기에 알린다(KPTUNow.newsFresh — [전체] 줄·상세 머리).
//   - 껍데기 ⋯가 act()로 부르는 칸: [지금 채우기]·[언론 매체 켜고 끄기]·[키워드 고치기]·[별표 폴더](옛 [별표] 칩의 폴더 트리, 같은 화면 안 한 칸).
//   - 언론 카탈로그·켠 매체는 meta()로 껍데기에 준다(매체 고르기·색).

(() => {
if (window.KPTUNews) return;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const MORE = '<span class="more-dots" aria-hidden="true">⋯</span>';
const ITEM_COLS = 'id,lane,url,title,lang,publisher,source_key,keywords,published_at,scrapped_at,created_at,state,summary,body_kind,title_ko,translated_at,starred_at,folder_id,author,manual_at,origin';
const SOURCE_COLS = 'source_key,enabled,last_ok_at,last_error';
const KEYWORD_COLS = 'word,enabled,created_at';
const FOLDER_COLS = 'id,parent_id,name,sort_order';
const PHONE = window.matchMedia('(max-width:760px)');
const now = () => window.KPTUNow;

function install() {
  if (document.getElementById('newsRoot')) return;
  document.getElementById('nowPanelNews')?.insertAdjacentHTML('beforeend', `<div id="newsRoot" class="nc" data-mode="list">
<p class="nc-when" data-nc-when role="status" hidden></p>
<div class="nc-list" data-nc-list aria-label="언론 기사"></div>
<div class="nc-panel" data-nc-panel></div>
</div>`);
}
install();

const root = document.getElementById('newsRoot');
const $ = sel => root?.querySelector(sel);
const rt = () => window.KPTURuntime;
const workspaceOf = () => rt()?.context?.read?.()?.workspace?.id || '';
const scopeOf = () => { const c = rt()?.context?.read?.(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
const fresh = () => ({scope: '', tab: ALL, items: [], raw: 0, loaded: false, failed: false, end: true, more: false,
  busy: new Set(), notes: new Map(),
  limits: {...DEFAULT_LIMITS}, catalog: null, catalogFailed: false, aiCapped: false, sources: new Map(), sourcesLoaded: false, sourcesFailed: false,
  keywords: [], keywordsLoaded: false, keywordsFailed: false, kwHits: new Map(), kwHitsFailed: false, saving: new Set(), panelNote: '', draft: '',
  mode: 'list', filling: false, fillNote: '',
  folders: [], foldersLoaded: false, foldersFailed: false, openFolders: new Set(), treeNote: '', focus: ''});
let state = fresh(), loadSeq = 0, layer = null;

// ---------- 서버 읽기·쓰기 ----------
const q = v => encodeURIComponent(v);
const edge = (action, body = {}, timeoutMs = 60000) => rt().api(`/functions/v1/news-feed?action=${action}`, {method: 'POST', body, singleFlight: false, timeoutMs});
// 목록 읽기. [언론] 목록은 껍데기가 고른 매체(news- 키)만, 별표 폴더 칸은 별표한 기사 전부.
// NEWS-모두에게열기 ③: 기사는 공용 표(모두 같은 목록), 별표·폴더·숨김·키워드는 내 표시(feed-shared.js). 돌려줌: {rows(숨김 뺀 줄), raw(읽은 줄 수 = 다음 쪽 자리), end}.
async function readItems(w, tab, offset) {
  if (tab === STAR) {
    const got = await readNewsStarred(ITEM_COLS, PAGE_SIZE + 1, offset);
    return {rows: got.slice(0, PAGE_SIZE), raw: Math.min(got.length, PAGE_SIZE), end: got.length <= PAGE_SIZE};
  }
  const keys = now()?.newsKeys?.() ?? null;
  if (keys && !keys.length) return {rows: [], raw: 0, end: true};
  const filter = keys ? `&source_key=in.(${keys.map(q).join(',')})` : '';
  return newsPage(await readNewsArticles({cols: ITEM_COLS, filter: laneFilter(tab) + filter, order: orderOf(tab), limit: PAGE_SIZE + 1, offset}), PAGE_SIZE);
}
const readOne = (w, id, cols) => readNewsOne(id, cols);
const readSources = w => rt().api(`/rest/v1/app_outside_sources?workspace_id=eq.${q(w)}&source_key=like.news-*&select=${SOURCE_COLS}`, {singleFlight: false});
const readKeywords = w => rt().api(`/rest/v1/app_news_keywords?workspace_id=eq.${q(w)}&select=${KEYWORD_COLS}&order=created_at.asc&limit=100`, {singleFlight: false});
// 키워드 하나에 걸린 글(S59-1): 서버 키워드 단계가 내 표시 keywords 칸에 그 낱말을 적어 둔 글, 새 것부터 KW_GROUP_SIZE건(하나 더 읽어 '더 있음'을 안다). 숨긴 것은 뺀다.
const readKeywordHits = (w, word) => readNewsKeywordHits(word, ITEM_COLS, KW_GROUP_SIZE + 1);
const readFolders = w => rt().api(`/rest/v1/app_news_folders?workspace_id=eq.${q(w)}&select=${FOLDER_COLS}&order=sort_order.asc&limit=1000`, {singleFlight: false});
const patchItem = (w, id, body) => writeNewsMark(id, body);
// 환류 기록 한 줄(사람별 반응 표, 화면은 더하기만). 실패해도 누른 일은 그대로.
function signal(id, action) {
  if (!workspaceOf()) return;
  writeSignal({type: 'news', id}, action).then(() => now()?.signaled?.()).catch(() => {});
}
// 매체 표는 읽기(열 때·처음)와 쓰기(켜고 끄기)가 겹칠 수 있다. 쓰기가 시작·끝난 뒤에 도착한 '그 전에 시작한 읽기'는
// 옛 값이라 버린다(상태 주인 하나: 마지막에 서버가 확인해 준 쓰기 결과). 읽는 동안 쓰기가 있었는지는 이 번호로 안다.
let sourcesRev = 0;
async function writeSource(w, key, enabled) {
  const at = new Date().toISOString();
  const rows = state.sources.has(key)
    ? await rt().api(`/rest/v1/app_outside_sources?workspace_id=eq.${q(w)}&source_key=eq.${q(key)}&select=${SOURCE_COLS}`, {method: 'PATCH', body: {enabled, updated_at: at}, prefer: 'return=representation', singleFlight: false})
    : await rt().api(`/rest/v1/app_outside_sources?select=${SOURCE_COLS}`, {method: 'POST', body: {workspace_id: w, source_key: key, enabled}, prefer: 'return=representation', singleFlight: false});
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || row.source_key !== key) throw new Error('save');
  return row;
}

// ---------- 그리기(이 화면의 유일한 renderer) ----------
// S63-11 서버 찾기(위 찾기 칸): 최근 30일 기사 + 내 별표 기사(기간 없음)에서 제목·한국어 제목·요약. 고른 매체가 있으면 그 매체만.
const find = createFind({
  run: async words => {
    const keys = now()?.newsKeys?.() ?? null;
    if (keys && !keys.length) return [];
    const got = await findNewsArticles(words, ITEM_COLS, {since: sinceIso(Date.now()), limit: FIND_LIMIT, keys});
    const list = mergeFound(got.recent, got.kept, it => Date.parse(it?.created_at || ''));
    void ensureReads(list.map(it => ({type: 'news', id: it.id})));
    return list;
  },
  changed: () => { if (state.mode === 'list') paint(); },
});
const found = () => (find.active() && Array.isArray(find.get().result) ? find.get().result : []);
// 목록 줄: 제목 중심(껍데기 rowOf). 마우스 단추 [보관][숨기기]는 PC·중간 폭에서만(폰은 줄 밀기).
const itemHtml = it => now()?.rowOf?.('news', it, {openAttr: 'data-nc-open', rowAttr: 'data-nc-item', acts: hoverActsHtml({isSaved: !!it.starred_at, canDelete: canDeleteNews(it), canMemo: true})}) || '';
// 별표 폴더 칸의 줄: 같은 줄 + ☆(별표 빼기)·[폴더] 단추.
function treeItemHtml(it) {
  const starred = !!it.starred_at, fid = itemFolderId(it, state.folders), note = state.notes.get(it.id);
  const star = `<button type="button" class="nc-star" data-nc-star="${esc(it.id)}" aria-pressed="${starred}" aria-label="${starred ? '저장한 글에서 삭제' : '저장'}" title="${starred ? '저장한 글에서 삭제' : '저장'}"><span aria-hidden="true">${starred ? '★' : '☆'}</span></button>`;
  const folder = starred ? `<button type="button" class="nc-act" data-nc-folder="${esc(it.id)}">${esc(fid ? folderPath(state.folders, fid).map(f => f.name).join(' › ') : '폴더')}</button>` : '';
  return now()?.rowOf?.('news', it, {openAttr: 'data-nc-open', rowAttr: 'data-nc-item', acts: `<span class="nc-tree-acts">${folder}${star}${note ? `<span class="nc-faint">${esc(note)}</span>` : ''}</span>`}) || '';
}

const unreadOf = items => items.filter(it => readState({type: 'news', id: it.id}) === false).length;
const rowsHtml = items => (now()?.foldedHtml ? now().foldedHtml(items.map(row => ({type: 'news', row})), e => itemHtml(e.row)) : items.map(itemHtml).join(''));
// S71-27 NEWS-머리한줄: 목록 맨 위 '오늘' 묶음은 머리 없이 — 그 새 글 수는 껍데기 첫 줄(KPTUNow.lead)이 보인다. 아래 날짜 묶음 머리는 그대로.
let lead = null;
const daysOf = groups => { const d = daysListHtml(groups.map(g => ({label: g.label, rows: rowsHtml(g.items), unread: unreadOf(g.items)})), esc); lead = d.lead; return d.html; };
// 찾은 기사: 날짜 묶음(받은 날)만 — 관심 주제 위 칸은 목록에서만.
function findHtml() {
  const f = find.get();
  if (f.short) return emptyHtml(FIND_SHORT, {attrs: 'data-nc-empty'});
  if (f.failed) return failHtml({retry: 'data-nc-find-retry'});
  if (!f.done) return waitHtml({rows: 4, h: 44});
  const list = found();
  if (!list.length) return emptyHtml(FIND_EMPTY, {attrs: 'data-nc-empty'});
  return daysOf(groupItems(list, Date.now()));
}
function listHtml() {
  lead = null;
  if (find.active()) return findHtml();
  if (!state.loaded) return state.failed ? failHtml({retry: 'data-nc-retry'}) : waitHtml({rows: 6, h: 44});
  const list = state.items;
  const more = state.end ? '' : `<button type="button" class="nc-text-btn nc-more-items" data-nc-more-items${state.more ? ' disabled aria-busy="true"' : ''}>더 보기</button>`;
  if (!list.length) return `${emptyHtml('기사 없음', {attrs: 'data-nc-empty'})}${more}`;
  // NEWS-도배막기(A + C): 관심 주제에 걸린 최근 기사는 위 칸에 먼저, 같은 매체가 연달아 나오면 '○○ 외 N건'으로 묶는다.
  // 규칙·펼침 기억은 껍데기 하나(KPTUNow.hitOf·foldedHtml, news-fold.mjs) — [전체]·[사회운동]과 같은 길.
  const ts = Date.now();
  const {top, rest} = liftRelated(list, it => !!now()?.hitOf?.('news', it), it => Date.parse(it?.created_at || ''), ts);
  return daysOf([...(top.length ? [{label: LIFT_LABEL, items: top}] : []), ...groupItems(rest, ts)]) + more;
}

// 별표 폴더 칸: 폴더 트리(폴더 → 안 폴더·기사 들여쓰기, 맨 아래 '폴더 없음'). 폴더 줄 ⋯ = 안에 폴더·이름 바꾸기·지우기.
const folderOfItem = it => itemFolderId(it, state.folders);
function treeHtml() {
  const head = `<div class="nc-tree-head"><button type="button" class="nc-text-btn nc-new-folder" data-nc-new-folder>새 폴더</button>${state.treeNote ? `<span class="nc-panel-note" role="status">${esc(state.treeNote)}</span>` : ''}</div>`;
  if (!state.loaded) return head + (state.failed ? failHtml({retry: 'data-nc-retry'}) : waitHtml({rows: 4}));
  if (!state.foldersLoaded) return head + (state.foldersFailed ? failHtml({retry: 'data-nc-retry'}) : waitHtml({rows: 4})); // LOAD-끝있는불러오기: 못 읽으면 [다시]
  if (!state.items.length && !state.folders.length) return head + emptyHtml('저장한 기사 없음', {attrs: 'data-nc-empty'});
  const rows = treeRows({folders: state.folders, notes: state.items, folderOf: folderOfItem, isOpen: id => state.openFolders.has(id)});
  const html = rows.map(r => {
    if (r.type === 'note') return `<div class="nc-tree-item" style="--nc-indent:${r.indent}">${treeItemHtml(r.note)}</div>`;
    const name = r.type === 'outside' ? OUTSIDE_NAME : r.name;
    const more = r.type === 'folder' ? `<button type="button" class="nc-folder-more" data-nc-folder-more="${esc(r.id)}" data-ctx="off" aria-haspopup="true" aria-expanded="false" aria-label="${esc(name)} 폴더 메뉴">${MORE}</button>` : '';
    return `<div class="nc-folder-row" style="--nc-indent:${r.indent}"><button type="button" class="nc-folder" data-nc-folder-toggle="${esc(r.id)}" aria-expanded="${!!r.open}">${treeIconHtml(r.type === 'outside' ? 'outside' : 'folder', {row: r, open: !!r.open, className: 'nc-caret'})}<span class="nc-folder-name">${esc(name)}</span><span class="nc-faint">${r.count}</span></button>${more}</div>`;
  }).join('');
  const more = state.end ? '' : `<button type="button" class="nc-text-btn nc-more-items" data-nc-more-items${state.more ? ' disabled aria-busy="true"' : ''}>더 보기</button>`;
  return head + html + more;
}

const panelHead = (title, count) => `<div class="nc-panel-head"><button type="button" class="nc-back" data-nc-back aria-label="목록으로"><span aria-hidden="true">‹</span></button><b>${esc(title)}</b>${count ? `<span class="nc-faint">${esc(count)}</span>` : ''}</div>`;
const switchHtml = (attr, val, on, name, busy) => `<button type="button" class="nc-switch" role="switch" ${attr}="${esc(val)}" aria-checked="${on}"${busy ? ' disabled' : ''}><span class="nc-switch-dot" aria-hidden="true"></span><span class="nc-switch-name">${esc(name)}</span></button>`;
const panelFail = () => (state.panelNote ? `<p class="nc-panel-note" role="status">${esc(state.panelNote)}</p>` : '');

function keywordsHtml() {
  const max = state.limits.keywords;
  const head = panelHead('키워드 수정', state.keywordsLoaded ? `${state.keywords.length}/${max}` : '');
  if (!state.keywordsLoaded) return head + (state.keywordsFailed ? failHtml({retry: 'data-nc-retry'}) : waitHtml({rows: 4}));
  const full = state.keywords.length >= max;
  const add = `<form class="nc-kw-add" data-nc-kw-form><input type="text" data-nc-kw-input maxlength="${KEYWORD_MAX_CHARS}" placeholder="키워드" aria-label="새 키워드" value="${esc(state.draft)}"${full ? ' disabled' : ''}><button type="submit" class="secondary nc-kw-add-btn"${full ? ' disabled' : ''}>더하기</button></form>`;
  const rows = sortByName(state.keywords, k => k.word).map(k => `<div class="nc-row">${switchHtml('data-nc-kw', k.word, k.enabled === true, k.word, state.saving.has('kw:' + k.word))}<button type="button" class="nc-del" data-nc-kw-del="${esc(k.word)}" aria-label="${esc(k.word)} 삭제"${state.saving.has('kw:' + k.word) ? ' disabled' : ''}><span aria-hidden="true">×</span></button></div>`).join('');
  return head + add + panelFail() + (rows || emptyHtml('키워드 없음')) + keywordHitsHtml();
}
// 키워드에 걸린 글(S59-1 NEWS-키워드살리기): 켠 키워드마다 묶음 머리 '철도 · 12건' + 목록과 같은 줄(같은 매체 연달아는 접기). 누르면 공용 상세.
const kwItemHtml = it => now()?.rowOf?.('news', it, {openAttr: 'data-nc-open', rowAttr: 'data-nc-kw-item'}) || '';
// 묶음 칸 안쪽만 따로 그릴 수 있게(읽음 표시·늦게 온 읽기) 칸은 늘 둔다 — 키워드 입력 칸을 다시 그려 글 쓰던 자리를 잃지 않게.
const keywordHitsHtml = () => `<div class="nc-kw-hits" data-nc-kw-hits>${keywordHitsInner()}</div>`;
function keywordHitsInner() {
  if (!state.keywords.some(k => k.enabled === true)) return '';
  const groups = keywordGroups(state.keywords, state.kwHits);
  if (!groups.length) return state.kwHitsFailed ? failHtml({retry: 'data-nc-retry'}) : emptyHtml('키워드에 걸린 글 없음', {attrs: 'data-nc-kw-empty'});
  const unread = items => items.filter(it => readState({type: 'news', id: it.id}) === false).length;
  const rows = items => (now()?.foldedHtml ? now().foldedHtml(items.map(row => ({type: 'news', row})), e => kwItemHtml(e.row)) : items.map(kwItemHtml).join(''));
  return groups.map(g => dayHtml(keywordGroupLabel(g), rows(g.items), unread(g.items), esc)).join('');
}
function paintKeywordHits() {
  const box = state.mode === 'keywords' ? $('[data-nc-kw-hits]') : null;
  if (box) box.innerHTML = keywordHitsInner(); else if (state.mode === 'keywords') paint();
}

function sourcesHtml() {
  const on = enabledSourceKeys(state.catalog, state.sources).length;
  const head = panelHead('매체 선택', state.catalog && state.sourcesLoaded ? `켬 ${on}` : '');
  if (!state.catalog || !state.sourcesLoaded) return head + (state.catalogFailed || state.sourcesFailed ? failHtml({retry: 'data-nc-retry'}) : waitHtml({rows: 6}));
  const groups = REGIONS.map(g => {
    const members = sortByName(state.catalog.filter(s => s.region === g.key)); // 지역 안은 가나다(NEWS-출처목록가나다)
    if (!members.length) return '';
    return `<section class="nc-group" aria-label="${esc(g.label)}"><h3 class="nc-group-head">${esc(g.label)}</h3>${members.map(s => {
      const row = state.sources.get(s.key), note = sourceNote(row);
      return `<div class="nc-row">${switchHtml('data-nc-source', s.key, sourceOn(s, row), s.name, state.saving.has('src:' + s.key))}${note ? `<span class="nc-faint${row?.last_error ? ' is-bad' : ''}">${esc(note)}</span>` : ''}</div>`;
    }).join('')}</section>`;
  }).join('');
  return head + panelFail() + groups;
}

// FILES-다시그리기메뉴자리: 자동 채우기·읽음 표시 등으로 다시 그려도 열린 폴더 ⋯ 메뉴는 같은 폴더의 새 칸에 붙는다(공용 keepMenus).
var ncMenus; // 메뉴는 아래에서 만든다(그 전 그리기는 붙일 메뉴 없음)
// 줄을 밀어 연 칸([저장]·[숨기기]·[선택])도 늦게 온 읽기(읽음 표시·평가·매체)로 다시 그릴 때 같은 줄에 그대로 둔다(row-swipe.js keep).
var ncSwipe; // 줄 밀기는 아래에서 붙인다
function paint() { return keepMenus(ncMenus || [], {attrs:['data-nc-folder-more']}, () => (ncSwipe ? ncSwipe.keep(paintNow) : paintNow())); }
function paintNow() {
  if (!root) return;
  root.dataset.mode = state.mode; refreshScreenFind(); // S70-54: 목록이 아닌 칸(키워드·매체·폴더)에서는 맨 위 칸이 읽을 거리 찾기가 아니다
  const when = $('[data-nc-when]');
  if (when) {
    if (state.mode === 'list' && state.filling) when.innerHTML = `<span>채우는 중</span> ${waitInlineHtml()}`;
    else when.textContent = state.mode === 'list' ? [state.fillNote, state.aiCapped ? AI_CAP_NOTE : ''].filter(Boolean).join(' · ') : '';
    when.hidden = !(state.mode === 'list' && (state.filling || state.fillNote || state.aiCapped));
  }
  const list = $('[data-nc-list]'), panel = $('[data-nc-panel]');
  if (state.mode === 'keywords') { panel.innerHTML = keywordsHtml(); list.replaceChildren(); }
  else if (state.mode === 'sources') { panel.innerHTML = sourcesHtml(); list.replaceChildren(); }
  else if (state.mode === 'folders') { panel.innerHTML = panelHead('별표 폴더', state.loaded ? `${state.items.length}` : '') + treeHtml(); list.replaceChildren(); }
  else { list.innerHTML = listHtml(); panel.replaceChildren(); now()?.lead?.(lead); now()?.listed?.(); }
}
// 읽음 표시가 오거나 바뀌면 이 칸을 다시 그린다(목록·별표 폴더 칸만).
onReads(() => { if (state.mode === 'list' || state.mode === 'folders') paint(); else if (state.mode === 'keywords') paintKeywordHits(); });

// ---------- 불러오기 ----------
function resetIfOwnerChanged() {
  const scope = scopeOf();
  if (state.scope === scope) return;
  closeLayer();
  state = fresh(); state.scope = scope;
  find.reset();
}
async function loadItems({append = false, keep = false} = {}) {
  const w = workspaceOf(), seq = ++loadSeq;
  if (!w) return;
  if (append) { state.more = true; paint(); }
  else { state.failed = false; if (!keep || !state.loaded) { state.loaded = false; state.items = []; } paint(); }
  try {
    const got = await freshRead(() => readItems(w, state.tab, append ? state.raw : 0)); // UI-바로반영(이슈 3885): 누른 뜻이 들어간 뒤에 읽고, 읽는 사이 또 누르면 다시 읽는다(옛 목록이 방금 누른 화면을 덮지 않게)
    if (seq !== loadSeq) return;
    const page = got.rows;
    state.items = append ? [...state.items, ...page.filter(p => !state.items.some(x => x.id === p.id))] : page;
    state.raw = (append ? state.raw : 0) + got.raw;
    state.end = got.end;
    state.loaded = true;
    void ensureReads(page.map(it => ({type: 'news', id: it.id})));
    now()?.newsFresh?.(page, {from: 'news'});
    if (state.tab === STAR || page.some(it => it.starred_at)) ensureFolders().then(ok => { if (ok && state.mode === 'folders') paint(); });
    if (!append) maybeAutoFill();
  } catch {
    if (seq !== loadSeq) return;
    if (!append) state.failed = true;
  } finally {
    if (seq === loadSeq) { state.more = false; paint(); }
  }
}
async function ensureFolders() {
  if (state.foldersLoaded) return true;
  state.foldersFailed = false;
  const w = workspaceOf(), scope = state.scope;
  try { const rows = await readFolders(w); if (scope !== state.scope) return false; state.folders = Array.isArray(rows) ? rows : []; state.foldersLoaded = true; state.foldersFailed = false; return true; }
  catch { if (scope === state.scope) state.foldersFailed = true; return false; }
}
async function loadCatalog() {
  if (state.catalog) return;
  try {
    const data = await edge('catalog', {}, 20000);
    state.catalog = normalizeCatalog(data); state.limits = normalizeLimits(data); state.aiCapped = aiCapped(data); state.catalogFailed = false;
  } catch { state.catalogFailed = true; }
}
async function loadSources() {
  const w = workspaceOf(), scope = state.scope, rev = sourcesRev;
  if (!w) return;
  try {
    const rows = await readSources(w);
    if (scope !== state.scope || rev !== sourcesRev || !Array.isArray(rows)) return;
    state.sources = new Map(rows.filter(r => r && r.source_key).map(r => [r.source_key, r])); state.sourcesLoaded = true; state.sourcesFailed = false;
  } catch { if (scope === state.scope && !state.sourcesLoaded) state.sourcesFailed = true; }
}
// 껍데기에 주는 언론 매체 표: 카탈로그 + 켠 news- 키(매체 고르기·색·[전체] 거르기). 이 접속에서 한 번 읽고, 켜고 끄면 새로.
const metaOf = () => ({catalog: state.catalog || [], enabled: enabledSourceKeys(state.catalog, state.sources)});
let metaJob = null;
function meta() {
  resetIfOwnerChanged();
  if (state.catalog && state.sourcesLoaded) return Promise.resolve(metaOf());
  metaJob ||= Promise.allSettled([loadCatalog(), state.sourcesLoaded ? null : loadSources()]).then(() => { metaJob = null; return metaOf(); });
  return metaJob;
}
let entering = null;
async function load() {
  const scope = state.scope;
  await Promise.allSettled([meta().then(m => now()?.metaChanged?.(m)), loadItems({keep: true})]);
  if (scope !== state.scope) return;
  paint();
}
function enter() {
  resetIfOwnerChanged();
  find.set(now()?.query?.() || '');
  const want = takeNewsItem();
  if (want) { closeLayer(); state.mode = 'list'; state.tab = ALL; state.focus = want; }
  paint();
  entering ||= load().catch(() => {}).finally(() => { entering = null; });
  return want ? entering.then(() => showFocus(want)) : entering;
}
// 노트의 [기사로 가기]: 그 기사를 목록 맨 위에 두고(첫 쪽에 없으면 한 줄 읽어 앞에), 상세를 연다(메모는 상세에 있다).
// 노트에 남은 id가 옛 기사 id면 공용 기사 id로 바꿔 연다(feed-shared.js 지도).
async function showFocus(want) {
  const w = workspaceOf(), scope = state.scope;
  if (!w || state.focus !== want) return;
  let id = want;
  try { id = await articleIdOf('news', want); } catch { /* 그대로 */ }
  if (scope !== state.scope || state.focus !== want) return;
  state.focus = id;
  let it = state.items.find(x => x.id === id);
  if (!it) {
    try { const row = await readOne(w, id, ITEM_COLS); if (scope !== state.scope || !row) return; it = row; state.items = [row, ...state.items]; }
    catch { return; }
  }
  paint();
  root?.querySelector(`[data-nc-item="${CSS.escape(id)}"]`)?.scrollIntoView({block: 'start'});
  if (now()) now().open({type: 'news', id}, now().describe('news', it));
}

// ---------- 지금 채우기(채널 기사 대기 줄을 서버가 지금 채움) ----------
let lastAutoFill = NaN;
// 목록을 열었을 때 읽기 전 채널 기사가 보이면 새 것부터 몇 건 바로 채운다. 실패·한도는 조용히 넘기고 [지금 채우기]는 그대로 둔다.
function maybeAutoFill() {
  if (state.filling || !needsAutoFill(state.items, lastAutoFill, Date.now())) return;
  lastAutoFill = Date.now();
  fillNow({quiet: true});
}
async function fillNow({quiet = false} = {}) {
  if (state.filling) return;
  const scope = state.scope;
  state.filling = true; state.fillNote = ''; paint();
  try {
    const r = await edge('fill_now', {}, 120000);
    if (scope !== state.scope) return;
    state.fillNote = fillResult(r);
  } catch (e) {
    if (scope !== state.scope) return;
    state.fillNote = quiet ? '' : errorNote(e, '지금 채우기');
  } finally {
    if (scope === state.scope) { state.filling = false; paint(); loadItems({keep: true}); }
  }
}

// ---------- 키워드·매체 칸(같은 화면 안, 뒤로가기 한 번 = 목록) ----------
let listDirty = false;
async function openPanel(mode) {
  state.mode = mode; state.panelNote = '';
  layer ||= window.KPTURouter?.layer?.open('news-panel', {reopen: () => openPanel(state.mode === 'list' ? mode : state.mode), close: () => { layer = null; backToList(); return true; }}) || null;
  paint();
  window.scrollTo({top: 0, behavior: 'instant'});
  $('[data-nc-back]')?.focus({preventScroll: true});
  const w = workspaceOf(), scope = state.scope;
  if (!w) return;
  if (mode === 'folders') {
    // 별표 폴더 칸: 별표한 기사 전부 + 폴더 트리(옛 [별표] 칩). 닫으면 목록(고른 매체)으로 다시 읽는다.
    state.tab = STAR; state.treeNote = ''; state.openFolders.add(OUTSIDE); // '폴더 없음'은 펼친 채로 연다(방금 별표한 기사가 바로 보이게)
    await Promise.allSettled([ensureFolders(), loadItems()]);
  } else if (mode === 'keywords') {
    try { const rows = await readKeywords(w); if (scope !== state.scope) return; state.keywords = Array.isArray(rows) ? rows.filter(r => r && typeof r.word === 'string') : []; state.keywordsLoaded = true; state.keywordsFailed = false; }
    catch { if (scope === state.scope && !state.keywordsLoaded) state.keywordsFailed = true; }
    await Promise.allSettled([state.catalog ? null : loadCatalog(), loadKeywordHits(state.keywords.filter(k => k.enabled === true).map(k => k.word), {all: true})]);
  } else {
    const rev = sourcesRev;
    const [, rows] = await Promise.allSettled([loadCatalog(), readSources(w)]);
    if (scope !== state.scope) return;
    if (rev !== sourcesRev) { if (state.mode === mode) paint(); return; } // 읽는 동안 켜고 끈 것이 있으면 옛 표로 덮지 않는다
    if (rows.status === 'fulfilled' && Array.isArray(rows.value)) { state.sources = new Map(rows.value.filter(r => r && r.source_key).map(r => [r.source_key, r])); state.sourcesLoaded = true; state.sourcesFailed = false; }
    else if (!state.sourcesLoaded) state.sourcesFailed = true;
  }
  if (state.mode === mode) paint();
}
// 키워드에 걸린 글 읽기(켠 키워드마다 한 번). all: 칸을 열 때 — 그 사이 지운 키워드의 묶음도 비운다.
async function loadKeywordHits(words, {all = false} = {}) {
  const w = workspaceOf(), scope = state.scope;
  if (!w) return;
  if (all) state.kwHits = new Map([...state.kwHits].filter(([word]) => words.includes(word)));
  const got = await Promise.allSettled(words.map(word => readKeywordHits(w, word)));
  if (scope !== state.scope) return;
  let failed = false;
  got.forEach((r, i) => {
    if (r.status !== 'fulfilled' || !Array.isArray(r.value)) { failed = true; return; }
    const rows = r.value.filter(it => it && typeof it.id === 'string');
    state.kwHits.set(words[i], {items: rows.slice(0, KW_GROUP_SIZE), more: rows.length > KW_GROUP_SIZE});
  });
  state.kwHitsFailed = failed;
  void ensureReads([...state.kwHits.values()].flatMap(h => h.items).map(it => ({type: 'news', id: it.id})));
  paintKeywordHits();
}
function backToList() {
  if (state.mode === 'list') return;
  const fromFolders = state.mode === 'folders';
  state.mode = 'list'; state.panelNote = ''; state.tab = ALL;
  paint();
  document.querySelector('#outsideRoot [data-os-more]')?.focus({preventScroll: true});
  if (listDirty || fromFolders) { listDirty = false; loadItems({keep: !fromFolders}); }
}
function closeLayer() { const l = layer; layer = null; l?.close(); }
const saveFailNote = e => (e?.status ? `저장하지 못함 · HTTP ${e.status}` : '저장하지 못함 · 잠시 뒤 다시');
function focusAfter(sel) { root?.querySelector(sel)?.focus({preventScroll: true}); }

async function toggleSource(key) {
  const w = workspaceOf(), tag = 'src:' + key;
  if (!w || state.saving.has(tag) || !state.catalog?.some(s => s.key === key)) return;
  const next = !sourceOn(state.catalog.find(s => s.key === key), state.sources.get(key));
  state.saving.add(tag); state.panelNote = ''; sourcesRev++; paint();
  try { const row = await writeSource(w, key, next); sourcesRev++; state.sources.set(key, row); listDirty = true; now()?.metaChanged?.(metaOf()); }
  catch (e) { state.panelNote = saveFailNote(e); }
  finally { state.saving.delete(tag); paint(); focusAfter(`[data-nc-source="${CSS.escape(key)}"]`); }
}
// V93-MD5 매체 삭제(읽을 거리 [매체 ▾] 창 [매체 삭제]): 고른 언론 매체를 한 번에 끈다(서버 app_outside_sources의 news- 줄, 내 작업공간만 — RLS 소유자 전용).
// 다시 받기는 [언론 매체 켜고 끄기]에서 켠다. 이미 받은 기사는 지우지 않는다. 끈 키 목록을 돌려준다(실패한 키는 빠짐).
async function setSources(keys, enabled) {
  const w = workspaceOf();
  if (!w) return [];
  await meta();
  const done = [];
  for (const key of keys || []) {
    if (!state.catalog?.some(s => s.key === key)) continue;
    try { const row = await writeSource(w, key, enabled === true); sourcesRev++; state.sources.set(key, row); done.push(key); }
    catch { /* 하나 실패해도 나머지는 끈다 — 부른 쪽이 개수로 알린다 */ }
  }
  if (done.length) { listDirty = true; now()?.metaChanged?.(metaOf()); paint(); }
  return done;
}
async function addKeyword(raw) {
  const w = workspaceOf();
  if (!w) return;
  if (state.keywords.length >= state.limits.keywords) { state.panelNote = `키워드는 ${state.limits.keywords}개까지`; paint(); return; }
  const c = cleanWord(raw, state.keywords.map(k => k.word));
  if (!c.ok) { state.draft = String(raw ?? ''); state.panelNote = c.reason; paint(); focusAfter('[data-nc-kw-input]'); return; }
  const tag = 'kw:' + c.word;
  state.saving.add(tag); state.panelNote = ''; state.draft = '';
  try {
    const rows = await rt().api(`/rest/v1/app_news_keywords?select=${KEYWORD_COLS}`, {method: 'POST', body: {workspace_id: w, word: c.word, enabled: true}, prefer: 'return=representation', singleFlight: false});
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || row.word !== c.word) throw new Error('save');
    state.keywords = [...state.keywords, row];
    void loadKeywordHits([row.word]);
  } catch (e) { state.draft = c.word; state.panelNote = e?.status === 409 ? '이미 있음' : saveFailNote(e); }
  finally { state.saving.delete(tag); paint(); focusAfter('[data-nc-kw-input]'); }
}
async function toggleKeyword(word) {
  const w = workspaceOf(), tag = 'kw:' + word, k = state.keywords.find(x => x.word === word);
  if (!w || !k || state.saving.has(tag)) return;
  state.saving.add(tag); state.panelNote = ''; paint();
  try {
    const rows = await rt().api(`/rest/v1/app_news_keywords?workspace_id=eq.${q(w)}&word=eq.${q(word)}&select=${KEYWORD_COLS}`, {method: 'PATCH', body: {enabled: k.enabled !== true, updated_at: new Date().toISOString()}, prefer: 'return=representation', singleFlight: false});
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) throw new Error('save');
    Object.assign(k, row);
    if (k.enabled === true && !state.kwHits.has(word)) void loadKeywordHits([word]);
  } catch (e) { state.panelNote = saveFailNote(e); }
  finally { state.saving.delete(tag); paint(); focusAfter(`[data-nc-kw="${CSS.escape(word)}"]`); }
}
async function deleteKeyword(word) {
  const w = workspaceOf(), tag = 'kw:' + word;
  if (!w || state.saving.has(tag)) return;
  state.saving.add(tag); state.panelNote = ''; paint();
  try {
    await rt().api(`/rest/v1/app_news_keywords?workspace_id=eq.${q(w)}&word=eq.${q(word)}`, {method: 'DELETE', prefer: 'return=minimal', singleFlight: false});
    state.keywords = state.keywords.filter(k => k.word !== word);
    state.kwHits.delete(word);
  } catch (e) { state.panelNote = saveFailNote(e); }
  finally { state.saving.delete(tag); paint(); focusAfter('[data-nc-kw-input]'); }
}

// ---------- 별표·폴더(C2) ----------
async function toggleStar(id, trigger) {
  const w = workspaceOf(), it = state.items.find(x => x.id === id), scope = state.scope;
  if (!w || !it) return;
  // S67-11 NEWS-보관빼기: 별표 빼기는 줄 ★·밀기와 같은 길(5초 [되돌리기], 되돌리면 원래 폴더로).
  // UI-바로반영(이슈 3885): 켜기·빼기 모두 화면이 곧바로 바뀌고 서버는 뒤에서(같은 글은 한 줄로 — 빠르게 눌러도 마지막 뜻만). 실패하면 되돌리고 공용 알림.
  if (it.starred_at) { dropSaved({type: 'news', id}, {changed: rowChanged}); return; }
  // S68-27: 보관(별표) = 내 읽을 거리 한 줄(서버 함수 app_reading_keep, now-marks.js setSaved). 줄 칸 starred_at은 그 보관 시각.
  const here = () => scope === state.scope;
  quickAct({key: keyOf({type: 'news', id}),
    apply: () => { it.starred_at = it.starred_at || new Date().toISOString(); state.notes.delete(id); if (here()) paint(); },
    revert: () => { it.starred_at = null; it.folder_id = null; if (here()) paint(); },
    send: async opt => { await setSaved({type: 'news', id}, true, opt); signal(id, 'star'); }});
  // 별표하면 바로 폴더 고르기(고르지 않고 닫으면 '폴더 없음'). 폴더 쓰기는 별표 쓰기가 들어간 뒤에(putInFolder).
  await ensureFolders();
  if (here() && it.starred_at) pickFolder(id, root?.querySelector(`[data-nc-star="${CSS.escape(id)}"]`) || trigger);
}
// 글 줄 밀기·마우스 단추(NOW-줄밀기): 왼쪽 = 숨기기(hidden_at), 오른쪽 = 보관(= 별표, 다시 밀면 풀기). 사회운동·[보관] 탭과 같은 부품(now-row-acts.js).
// kind: 'hide'·'delete'(on = 목록에서 빠짐, false = 되돌림 → 다시 읽기) | 'save'(on = 별표 켜짐). 되돌린 별표는 원래 폴더로 서버가 되살리므로 다시 읽는다.
function rowChanged(item, kind, on) {
  const it = state.items.find(x => x.id === item.id), hit = found().find(x => x.id === item.id);
  const gone = kind === 'hide' || kind === 'delete';
  if (hit && !gone) { hit.starred_at = on ? new Date().toISOString() : null; if (!on) hit.folder_id = null; }
  if (hit && gone && on) { const r = find.get().result; r.splice(r.indexOf(hit), 1); }
  if (gone) { if (on) state.items = state.items.filter(x => x.id !== item.id); else load().catch(() => {}); }
  else if (it) { it.starred_at = on ? new Date().toISOString() : null; if (!on) it.folder_id = null; if (state.tab === STAR && !on) state.items = state.items.filter(x => x.id !== item.id); if (on && state.tab === STAR) load().catch(() => {}); }
  else if (!hit) load().catch(() => {});
  paint();
}
ncSwipe = bindNowRows(root?.querySelector('[data-nc-list]'), {row: '[data-nc-item]', itemOf: el => (el.dataset.ncItem ? {type: 'news', id: el.dataset.ncItem} : null), rate: true, // HOME-읽을거리평가
  enabled: () => state.mode === 'list',
  isSaved: item => !!itemById(item.id)?.starred_at,
  canDelete: item => canDeleteNews(itemById(item.id)),
  // S70-62: 줄 [수정] = 그 기사 글 보기 + 기존 ⋯ [수정] 창(껍데기 KPTUNow.edit — 다른 탭과 같은 길).
  canEdit: item => !!itemById(item.id), onEdit: item => { const it = itemById(item.id); if (it) window.KPTUNow?.edit?.(item, window.KPTUNow.describe('news', it)); },
  onMemo: item => { const it = itemById(item.id); if (it) window.KPTUNow?.memo?.(item, window.KPTUNow.describe('news', it)); }, // V91-HL5: 줄 아이콘·메뉴 [메모]
  // S71-69 SHARE-글공유: 줄 밀기·⋯·우클릭 [공유] = 제목 + 원래 주소(link-share.js).
  shareOf: item => { const it = itemById(item.id); return it && window.KPTUNow?.describe ? window.KPTUNow.describe('news', it) : null; },
  // V93-MD7: 줄 ⋯·우클릭 맨 끝 [매체 삭제] = 껍데기의 매체 삭제 한 곳(글 보기 ⋯·[매체 ▾] 창과 같은 확인·서버 끔·[되돌리기]).
  mediaOf: item => { const it = itemById(item.id), N = window.KPTUNow; return it && N?.mediaOf ? N.mediaOf(item, N.describe('news', it)) : null; },
  onRemoveMedia: (item, anchor) => { const it = itemById(item.id), N = window.KPTUNow; if (it && N?.removeMedia) N.removeMedia(item, N.describe('news', it), anchor); },
  changed: rowChanged});
async function putInFolder(id, folderId) {
  const w = workspaceOf(), it = state.items.find(x => x.id === id), scope = state.scope;
  if (!w || !it || !it.starred_at) return;
  await writesSettled(); // 방금 누른 별표 쓰기가 들어간 뒤에 폴더를(서버가 별표를 거절했으면 폴더도 넣지 않음)
  if (!it.starred_at) return;
  try { const row = await patchItem(w, id, {folder_id: folderId}); if (scope !== state.scope) return; Object.assign(it, row); if (folderId) for (const f of folderPath(state.folders, folderId)) state.openFolders.add(f.id); }
  catch (e) { if (scope === state.scope) state.notes.set(id, saveFailNote(e)); }
  if (scope === state.scope) paint();
}
function pickFolder(id, anchor) {
  if (!anchor) return;
  const it = state.items.find(x => x.id === id);
  openFolderSheet({anchor, title: '넣을 폴더', rootName: '별표', folders: () => state.folders, current: it ? it.folder_id || null : undefined, start: it?.folder_id || null,
    goLabel: '여기에 넣기', mkdir: (parent, name) => newFolderNamed(parent, name), onGo: fid => putInFolder(id, fid)});
}
// UI-알림창정리: 폴더 이름은 공용 작은 글 입력창(askText)으로 묻는다(브라우저 기본 prompt 없음).
const askName = async (text, value = '', anchor = null) => { const typed = await askText(anchor, {text: `${text} (40자까지)`, value, ok: value ? '바꾸기' : '만들기', max: 40}); if (typed === null) return null; const name = cleanFolderName(typed); if (!name) { state.treeNote = '폴더 이름은 1~40자로 써 주세요'; paint(); return null; } return name; };
async function newFolder(parentId, anchor = null) {
  const w = workspaceOf();
  if (!w || !await ensureFolders()) return null;
  if (parentId && folderPath(state.folders, parentId).length >= FOLDER_DEPTH_LIMIT) { state.treeNote = `폴더는 ${FOLDER_DEPTH_LIMIT}단까지`; paint(); return null; }
  const name = await askName('새 폴더 이름', '', anchor); if (!name) return null;
  return makeFolder(parentId, name);
}
// S69-62 고르기 창 [새 폴더]: 이름은 창이 묻는다. 잘못된 이름·실패는 Error(창이 한 줄 알림).
async function newFolderNamed(parentId, typed) {
  if (!workspaceOf() || !await ensureFolders()) throw new Error('폴더를 읽지 못했어요.');
  if (parentId && folderPath(state.folders, parentId).length >= FOLDER_DEPTH_LIMIT) throw new Error(`폴더는 ${FOLDER_DEPTH_LIMIT}단까지`);
  const name = cleanFolderName(typed); if (!name) throw new Error('폴더 이름은 1~40자로 써 주세요');
  const row = await makeFolder(parentId, name);
  if (!row) throw new Error(state.treeNote || '폴더를 만들지 못했어요');
  return row;
}
async function makeFolder(parentId, name) {
  const w = workspaceOf(), scope = state.scope;
  try {
    const rows = await rt().api(`/rest/v1/app_news_folders?select=${FOLDER_COLS}`, {method: 'POST', body: {workspace_id: w, parent_id: parentId || null, name, sort_order: nextSortOrder(folderSiblings(state.folders, {free: true, parentId: parentId || null}))}, prefer: 'return=representation', singleFlight: false});
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row?.id || scope !== state.scope) return null;
    state.folders = [...state.folders, row]; if (parentId) state.openFolders.add(parentId); state.treeNote = ''; paint();
    return row;
  } catch (e) { if (scope === state.scope) { state.treeNote = folderErrorText(e); paint(); } return null; }
}
async function renameFolder(id, anchor = null) {
  const w = workspaceOf(), f = state.folders.find(x => x.id === id), scope = state.scope;
  if (!w || !f) return;
  const name = await askName('폴더 이름 바꾸기', f.name, anchor); if (!name || name === f.name) return;
  try {
    const rows = await rt().api(`/rest/v1/app_news_folders?workspace_id=eq.${q(w)}&id=eq.${q(id)}&select=${FOLDER_COLS}`, {method: 'PATCH', body: {name}, prefer: 'return=representation', singleFlight: false});
    const row = Array.isArray(rows) ? rows[0] : null; if (!row || scope !== state.scope) return;
    state.folders = state.folders.map(x => (x.id === id ? {...x, ...row} : x)); state.treeNote = '';
  } catch (e) { if (scope === state.scope) state.treeNote = folderErrorText(e); }
  if (scope === state.scope) paint();
}
// 폴더 지우기: 안의 폴더·기사는 DB가 한 단 위로 올린다(기사는 지우지 않음). 다 끝나면 폴더·기사를 다시 읽는다.
async function deleteFolder(id, trigger) {
  const w = workspaceOf(), f = state.folders.find(x => x.id === id), scope = state.scope;
  if (!w || !f) return;
  const up = f.parent_id ? state.folders.find(x => x.id === f.parent_id) : null;
  if (!await askConfirm(trigger, {text: `'${f.name}' 폴더를 삭제할까요?`, note: `안의 기사·폴더는 ${up ? `'${up.name}'` : `'${OUTSIDE_NAME}'`}(으)로 가요. 기사는 삭제하지 않아요.`, ok: '삭제', danger: true})) return;
  try {
    await rt().api(`/rest/v1/app_news_folders?workspace_id=eq.${q(w)}&id=eq.${q(id)}`, {method: 'DELETE', prefer: 'return=minimal', singleFlight: false});
    if (scope !== state.scope) return;
    state.foldersLoaded = false; state.treeNote = '';
    await ensureFolders(); loadItems({keep: true});
  } catch (e) { if (scope === state.scope) { state.treeNote = folderErrorText(e); paint(); } }
}
const folderMenu = createAnchoredMenu({id: 'ncFolderMenu', className: 'topline-add-menu nc-menu', label: '폴더 메뉴', historyKey: 'kptuNewsFolderMenu', key: b => b.dataset.ncFolderMore,
  // V91-MU1 ③ 폴더 줄 ⋯ 한 표(folder-row-menu.mjs): 새 폴더(누른 폴더 안) · 이름 바꾸기 — 삭제.
  render: () => folderRowItems({newFolder: true, rename: true, delete: true}).map(it => `<button type="button" data-nc-fact="${{newFolder: 'child', rename: 'rename', delete: 'delete'}[it.key]}">${it.label}</button>`).join(''),
  onAction: (button, active) => { const trigger = active?.trigger, id = trigger?.dataset?.ncFolderMore; if (!id) return; const a = button.dataset.ncFact; if (a === 'child') newFolder(id, trigger); else if (a === 'rename') renameFolder(id, trigger); else if (a === 'delete') deleteFolder(id, trigger); }});
ncMenus = [folderMenu];

// 목록 줄 또는 키워드 칸 줄(같은 기사가 두 곳에 있을 수 있다 — 목록 것을 먼저).
const itemById = id => state.items.find(x => x.id === id) || found().find(x => x.id === id) || [...state.kwHits.values()].flatMap(h => h.items).find(x => x.id === id) || null;
// S63-11: 서버에서 새로 온 줄 내용(열기·채우기 뒤 제목 등)을 이 칸의 같은 기사 줄 모두(목록·찾은 기사·키워드 묶음)에 고쳐 넣는다. 바뀐 것이 있으면 다시 그린다.
const FRESH_COLS = ['title', 'title_ko', 'state', 'publisher', 'published_at', 'summary', 'lang', 'body_kind', 'author', 'manual_at', 'origin'];
function freshRows(rows) {
  let changed = false;
  const lists = [state.items, found(), ...[...state.kwHits.values()].map(h => h.items)];
  for (const r of rows || []) {
    if (!r || typeof r.id !== 'string') continue;
    for (const list of lists) for (const it of list) {
      if (it.id !== r.id || it === r) continue;
      for (const k of FRESH_COLS) if (k in r && it[k] !== r[k]) { it[k] = r[k]; changed = true; }
    }
  }
  if (!changed) return;
  if (state.mode === 'list' || state.mode === 'folders') paint(); else if (state.mode === 'keywords') paintKeywordHits();
}

// ---------- 누르기·밀기 ----------
root?.addEventListener('click', event => {
  const b = event.target.closest('button');
  if (!b || !root.contains(b)) return;
  if (b.matches('[data-nc-open]')) { const it = itemById(b.dataset.ncOpen); if (it && now()) now().open({type: 'news', id: it.id}, now().describe('news', it)); return; }
  if (b.matches('[data-nc-back]')) { closeLayer(); backToList(); return; }
  if (b.matches('[data-nc-star]')) { toggleStar(b.dataset.ncStar, b); return; }
  if (b.matches('[data-nc-folder]')) { const id = b.dataset.ncFolder; ensureFolders().then(ok => { if (ok) pickFolder(id, b); }); return; }
  if (b.matches('[data-nc-folder-toggle]')) { const id = b.dataset.ncFolderToggle; if (state.openFolders.has(id)) state.openFolders.delete(id); else state.openFolders.add(id); paint(); root.querySelector(`[data-nc-folder-toggle="${CSS.escape(id)}"]`)?.focus({preventScroll: true}); return; }
  if (b.matches('[data-nc-folder-more]')) { folderMenu.open(b); return; }
  if (b.matches('[data-nc-new-folder]')) { newFolder(null, b); return; }
  if (b.matches('[data-nc-source]')) { toggleSource(b.dataset.ncSource); return; }
  if (b.matches('[data-nc-kw]')) { toggleKeyword(b.dataset.ncKw); return; }
  if (b.matches('[data-nc-kw-del]')) { deleteKeyword(b.dataset.ncKwDel); return; }
  if (b.matches('[data-nc-more-items]')) { loadItems({append: true}); return; }
  if (b.matches('[data-nc-find-retry]')) { find.again(); return; }
  if (b.matches('[data-nc-retry]')) { if (state.mode === 'list') load().catch(() => {}); else openPanel(state.mode); paint(); }
});
root?.addEventListener('submit', event => {
  if (!event.target.matches('[data-nc-kw-form]')) return;
  event.preventDefault();
  addKeyword(event.target.querySelector('[data-nc-kw-input]')?.value);
});
root?.addEventListener('input', event => { if (event.target.matches('[data-nc-kw-input]')) state.draft = event.target.value; });
// 좌우 밀기는 News 탭 이동(껍데기 outside-statements.js)이 갖는다.

window.addEventListener('kptu:view-changed', event => {
  if (event.detail?.view === 'outside') return;
  // 다른 화면으로 가면 키워드·매체 칸은 닫힌 것으로(라우터가 그 화면의 겹을 정리한다). 다음에 들어오면 목록부터.
  layer = null;
  if (state.mode !== 'list') { state.mode = 'list'; listDirty = true; }
  state.fillNote = ''; state.focus = '';
});
// News 껍데기가 [언론] 탭을 보일 때 enter()를 부른다(라우터 화면 이름은 outside). 이 모듈이 늦게 불러와졌으면 지금 들어간다.
// act(): 껍데기 ⋯의 언론 쪽 항목. meta(): 언론 매체 표. repaint(): 위 찾기 칸 글자가 바뀌면 제목 거르기만 다시.
// repaint({submit}): 찾는 말이 바뀌면 서버 찾기(Enter는 바로). fresh(rows): 다른 칸(상세·[전체])에서 새로 읽은 줄 내용을 이 칸 줄에 반영.
window.KPTUNews = {item: id => itemById(id), refresh: () => { if (find.active()) find.again(); return load(); }, enter: () => enter(), meta: () => meta(), setSources: (keys, enabled) => setSources(keys, enabled), fresh: rows => freshRows(rows),
  repaint: ({submit = false} = {}) => { find.set(now()?.query?.() || '', {now: submit}); if (state.mode === 'list') paint(); },
  act: mode => { resetIfOwnerChanged(); if (mode === 'fill') fillNow(); else if (mode === 'sources' || mode === 'keywords' || mode === 'folders') openPanel(mode); }};
if (window.KPTURouter?.current === 'outside' && now()?.tab?.() === 'media') enter();
})();
