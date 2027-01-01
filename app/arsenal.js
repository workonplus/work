import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {followPane, unfollowPane} from './follow-pane.js';
import {registerScreenFind, refreshScreenFind, findFor} from './screen-find.js';
import {mountSplitResize} from './split-resize.js';
import {foldPanes, lifeListShown, listShare, onPanesChange, revealIn} from './life-split.js';
import {foldSpot} from './fold-spot.js';
import {SPLIT_QUERY} from './screen-width.mjs';
import {loadArsenalMatches} from './arsenal-data.js';
import {mount as mountMedia, release as releaseMedia} from './arsenal-media.js';
// 주소 개편 ② E1(docs/design/domain-move.md 2절, 시안 docs/design/mockups/domain-move.html): '아스날' 화면(?view=arsenal). #arsenalView의 유일한 그리기 주인.
// - 자료 app/arsenal/matches.js(window.ARSENAL_MATCHES)는 이 화면을 처음 열 때만 불러온다(view-loader가 이 모듈도 열 때만 부름 → 첫 화면 속도 영향 없음).
// - 위 줄: 시즌·대회 고르기·경기 수(상대 찾기는 맨 위 칸 '아스날에서 찾기', S70-57). 아래: 경기 목록(최신순) + 고른 경기 리뷰.
//   PC(761px~)는 목록 1/3 · 리뷰 2/3 두 칸, 폰은 목록 → 리뷰 한 칸(KPTURouter.layer, 뒤로 한 번 = 목록).
//   펼친 폴드(600~760px)는 폰처럼 목록이 먼저이고, 경기를 누르면 왼쪽에 목록이 남는 두 칸이다(판정은 life-split.js 한 곳, 뒤로 한 번 = 목록).
// - 리뷰: 날짜·대회·경기장 줄, 점수, 득점·도움, 판정(한 문장 요약, 늘 보임), 묶음 넷(한눈에 보기만 접는 칸, 나머지 셋은 늘 펼침), 주요 통계, 영상·참고 링크(https만, 새 탭).
// 저장하는 것 없음(읽기 전용 화면, 기기 저장 없음). 거르기 값은 이 탭 메모리에만.
import {ALL, normalizeMatches, seasonsOf, competitionsOf, competitionText, filterMatches, pickMatch, dateText, scoreText,
  goalsOf, reviewSections, statsOf, linksOf, safeUrl, mediaOf, photosOf, RESULT_KIND, upcomingOf, upcomingText, broadcastOf, kstToday} from './arsenal-model.mjs';

(() => {
if (window.KPTUArsenal) return;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pc = window.matchMedia('(min-width:761px)');

function install() {
  if (document.getElementById('arsenalView')) return;
  document.getElementById('appView')?.insertAdjacentHTML('beforeend', `<section id="arsenalView" class="view-panel hidden" aria-label="아스날">
<div id="arsenalRoot" class="ars">
<div class="ars-bar" role="group" aria-label="경기 거르기">
<label class="a11y-only" for="arsSeason">시즌</label><select id="arsSeason" class="ars-filter" data-ars-season><option value="${ALL}">전체 시즌</option></select>
<label class="a11y-only" for="arsCompetition">대회</label><select id="arsCompetition" class="ars-filter" data-ars-competition><option value="${ALL}">전체 대회</option></select>
<span class="ars-count" data-ars-count role="status" aria-live="polite"></span>
</div>
<div class="ars-body"><div class="ars-list" data-ars-list aria-label="경기 목록"></div><div class="ars-detail" data-ars-detail aria-label="경기 리뷰"></div></div>
</div></section>`);
}
install();

const root = document.getElementById('arsenalRoot');
const $ = sel => root?.querySelector(sel);
let matches = null, rawData = [], loading = null, failed = false, selected = null, detailOpen = false, layer = null, followed = null, listY = 0, seat = null;
const filters = {season: ALL, competition: ALL, query: ''};

// 자료 한 번 불러오기(고전 스크립트, window.ARSENAL_MATCHES). 실패하면 [다시]로 다시 부를 수 있다.
function loadData() {
  if (matches) return Promise.resolve(matches);
  if (loading) return loading;
  loading = loadArsenalMatches().then(raw => { rawData = raw; matches = normalizeMatches(raw); failed = false; fillFilters(); return matches; })
    .catch(err => { failed = true; throw err; })
    .finally(() => { loading = null; });
  return loading;
}

function fillFilters() {
  const season = $('[data-ars-season]'), comp = $('[data-ars-competition]');
  if (!season || !comp) return;
  season.length = 1; comp.length = 1;
  for (const s of seasonsOf(matches)) season.append(new Option(s, s));
  for (const c of competitionsOf(matches)) comp.append(new Option(competitionText(c), c));
  season.value = filters.season; comp.value = filters.competition;
  if (season.value !== filters.season) filters.season = season.value = ALL;
  if (comp.value !== filters.competition) filters.competition = comp.value = ALL;
}

const resultHtml = m => `<span class="ars-res ars-res-${RESULT_KIND[m.result] || 'draw'}">${esc(m.result)}</span>`;
function rowHtml(m, current) {
  return `<button type="button" class="ars-row" data-ars-row="${esc(m.id)}" aria-pressed="${current ? 'true' : 'false'}" aria-label="${esc(m.title)} 리뷰 보기">
<span class="ars-row-top"><span class="ars-date">${esc(dateText(m.date))}</span>${resultHtml(m)}<span class="ars-row-title">${esc(m.title)}</span></span>
<span class="ars-row-meta">${esc(competitionText(m.competition))} · ${esc(m.round)}${m.subtitle ? ` · ${esc(m.subtitle)}` : ''}</span></button>`;
}

function goalSide(m, side) {
  const goals = goalsOf(m, side), team = side === 'home' ? m.home : m.away;
  const body = goals.length ? `<ul>${goals.map(g => `<li class="goal-entry ${esc(g.type)}"><b>${esc(g.minute)}′</b> ${esc(g.scorer)}${g.kind ? ` <span class="ars-faint">(${g.kind})</span>` : ''} <span class="ars-faint">· 도움 ${esc(g.assist)}</span></li>`).join('')}</ul>`
    : '<p class="ars-faint">득점 없음</p>';
  return `<div class="goal-side ${side}"><p class="ars-k">${esc(team)}</p>${body}</div>`;
}
const linkHtml = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;

function reviewHtml(m) {
  const goalsUrl = safeUrl(m.goalsSource), timeUrl = safeUrl(m.goalsTimeSource);
  // '경기 한눈에 보기'만 접는 칸(처음 펼침), 나머지 셋은 늘 펼친 칸(제목 + 글머리 목록, 접기 단추 없음, 요청 3942).
  const sections = reviewSections(m).map(s => {
    const items = `<ul>${s.items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`;
    return s.fold ? `<details class="ars-sec" data-ars-sec="${s.key}" open><summary>${esc(s.title)}</summary>${items}</details>`
      : `<section class="ars-sec" data-ars-sec="${s.key}" aria-label="${esc(s.title)}"><h3 class="ars-sec-title">${esc(s.title)}</h3>${items}</section>`;
  }).join('');
  const media = mediaOf(m).rest, sources = linksOf(m.sources), hasMedia = mediaOf(m).videos.length || photosOf(m).length;
  return `<article class="ars-review" data-ars-review="${esc(m.id)}">
${pc.matches ? '' : '<button type="button" class="ars-back" data-ars-back>‹ 목록</button>'}
<p class="ars-meta">${[m.season, dateText(m.date), `${competitionText(m.competition)} · ${m.round}`, m.venue, `결과 ${m.result}`].filter(Boolean).map(v => `<span>${esc(v)}</span>`).join('')}</p>
<div class="ars-score"><span class="ars-team">${esc(m.home)}</span><b class="ars-score-num">${esc(scoreText(m))}</b><span class="ars-team away">${esc(m.away)}</span></div>
<section class="goal-summary" aria-label="득점·도움 기록">${goalSide(m, 'home')}${goalSide(m, 'away')}</section>
${goalsUrl ? `<p class="goal-source ars-faint">${linkHtml(goalsUrl, '공식 득점·도움 기록')}${timeUrl ? ` · ${linkHtml(timeUrl, 'UEFA 공식 득점 시간')}` : ''} · 도움 —: 공식 기록상 도움 배정 없음</p>` : ''}
${m.verdict ? `<p class="ars-verdict">${esc(m.verdict)}</p>` : ''}
${hasMedia ? '<div class="ars-media" data-ars-media-box></div>' : ''}
${sections}
<div class="ars-stats" aria-label="아스날 주요 통계">${statsOf(m).map(s => `<span class="ars-stat"><b>${esc(s.value)}</b><span>${esc(s.label)}</span></span>`).join('')}</div>
${media.length ? `<p class="ars-links" data-ars-media><span class="ars-k">영상·링크</span>${media.map(l => linkHtml(l.url, l.label || '미디어 보기')).join('')}</p>` : ''}
<p class="ars-links" data-ars-sources><span class="ars-k">참고 자료</span>${sources.length ? sources.map(l => linkHtml(l.url, l.label || '출처')).join('') : '<span class="ars-faint">출처 정리 중</span>'}</p>
</article>`;
}

function paint() {
  if (!root) return;
  const list = $('[data-ars-list]'), detail = $('[data-ars-detail]'), count = $('[data-ars-count]');
  if (!matches) {
    count.textContent = '';
    list.innerHTML = failed ? failHtml({retry: 'data-ars-retry'}) : waitHtml({rows:5});
    detail.replaceChildren();
    root.dataset.open = 'false';
    releaseMedia();
    return;
  }
  const shown = filterMatches(matches, {...filters, find: String(filters.query || '').trim() ? findFor('arsenal', filters.query) : null});
  // 펼친 폴드에서 리뷰를 보며 목록을 거르면 읽던 리뷰는 그대로다(거른 첫 경기를 저절로 열지 않는다).
  const current = (foldPanes() && detailOpen && matches.find(m => m.id === selected)) || pickMatch(shown, selected);
  selected = current?.id || null;
  if (!current) closeLayer();
  count.textContent = `경기 ${shown.length}`;
  // S46-26: 예정 경기는 목록 위 작은 줄(누를 수 없음, 기록·개수에 안 들어감). 시즌·대회 거르기는 같이 받는다.
  const next = filterMatches(upcomingOf(rawData, kstToday()), {...filters, query: ''});
  const nextHtml = next.length ? `<div class="ars-next" data-ars-next aria-label="예정 경기">${next.map(m => `<p class="ars-next-row" data-ars-upcoming="${esc(m.id)}">${esc(upcomingText(m))} <span class="ars-faint">${esc(competitionText(m.competition))}${broadcastOf(m) ? ` · 중계 ${esc(broadcastOf(m))}` : ''}</span></p>`).join('')}</div>` : '';
  list.innerHTML = nextHtml + (shown.length ? shown.map(m => rowHtml(m, m === current)).join('') : emptyHtml('맞는 경기 없음'));
  detail.innerHTML = current ? reviewHtml(current) : '';
  root.dataset.open = String(!!current && (pc.matches || detailOpen));
  // 영상 카드·사진 줄은 리뷰가 보일 때만 그린다(arsenal-media.js가 한 곳에서 그림). 보이지 않으면 받아 둔 사진 주소도 놓는다(revoke).
  const mediaBox = detail.querySelector('[data-ars-media-box]');
  if (current && mediaBox && root.dataset.open === 'true') mountMedia(mediaBox, current, {videos: mediaOf(current).videos, photos: photosOf(current)});
  else releaseMedia();
  refreshScreenFind();
  // UI-칸안스크롤하나로: PC는 화면 스크롤 하나. 목록은 화면과 같이 내려가고 리뷰 칸은 위 줄(.ars-bar, 위에 붙음) 바로 아래에 붙어 따라온다.
  // 다른 경기를 고르면 리뷰 머리부터 보인다.
  if (current && (pc.matches || (foldPanes() && detailOpen))) {
    const bar = $('.ars-bar');
    followPane(detail, {top: (bar?.offsetHeight || 40) + 8, reset: followed !== current.id});
    followed = current.id;
  } else if (!pc.matches) { unfollowPane(detail); followed = null; }
  // UI-칸폭끌기전수(요청함 10/30 10:29): PC는 목록 | 리뷰 사이 경계를 끌어 폭을 바꾼다(공용 split-resize.js, 기본 1:2). 폭은 서버
  // (view_prefs.split_ratio.arsenal)에 기억한다. 칸(.ars-body)은 그대로 있고 안만 다시 그리므로 다시 불러도 경계는 하나다.
  const grid = $('.ars-body');
  if (grid) mountSplitResize({container:grid, name:'arsenal', label:'경기 목록과 리뷰 칸 폭 조절', defaultShare:listShare, list:() => list, pane:() => detail,
    active:() => lifeListShown(true) && root.dataset.open === 'true' && grid.isConnected && !document.getElementById('arsenalView')?.classList.contains('hidden')});
}

const rowOf = id => $(`[data-ars-row="${CSS.escape(id || '')}"]`);
// 리뷰를 닫은 뒤: 펼친 폴드는 목록이 다시 화면을 다 쓰므로 열기 전에 보던 자리로 돌린다.
function backToList(id) {
  if (foldPanes()) window.scrollTo({top:listY, behavior:'instant'});
  rowOf(id)?.focus({preventScroll:true});
}
function closeLayer() {
  detailOpen = false;
  const l = layer; layer = null; l?.close();
}
// NAV-PC뒤로직전2: picked = 사람이 PC 목록에서 누른 경기 → 뒤로 한 칸(router pick, 한 주인). 주소·위젯으로 연 경기는 자리만 적는다.
// PC는 고른 것이 없어도 첫 경기를 스스로 보여 주므로 그 첫 경기는 한 칸이 아니다(첫 누름은 들어온 칸에 적힌다).
function openMatch(id, {picked = false} = {}) {
  selected = id;
  // APP-아스날위젯알차게: 고른 경기를 주소(?match=)에 적어 새로고침·폰 위젯 '지난 경기' 줄에서 같은 리뷰가 열리게 한다(기존 자리 기억 길).
  window.KPTURouter?.setPlace?.('arsenal', {match:id});
  if (picked && pc.matches) window.KPTURouter?.pick?.record?.('arsenal', {match:id});
  const first = foldPanes() && !detailOpen;
  if (first) listY = window.scrollY;
  if (!pc.matches) {
    detailOpen = true;
    // 겹 하나에서 여러 경기를 이어 볼 수 있다: 앞으로 가면 그 겹에서 마지막에 본 경기를 다시 연다.
    if (!layer) seat = {id};
    const at = seat; at.id = id;
    layer ||= window.KPTURouter?.layer?.open('arsenal-review', {reopen:() => openMatch(at.id), close:() => { layer = null; detailOpen = false; window.KPTURouter?.setPlace?.('arsenal', {match:null}); paint(); backToList(selected); return true; }}) || null;
  }
  if (first) window.scrollTo({top:0, behavior:'instant'}); // 이제 두 칸이 굴러간다
  paint();
  if (first) revealIn($('[data-ars-list]'), rowOf(id));
  if (lifeListShown(true)) rowOf(id)?.focus({preventScroll:true});
  else { $('[data-ars-back]')?.focus({preventScroll:true}); window.scrollTo({top:0, behavior:'instant'}); }
}

root?.addEventListener('click', event => {
  const b = event.target.closest('button');
  if (!b || !root.contains(b)) return;
  if (b.matches('[data-ars-row]')) return openMatch(b.dataset.arsRow, {picked:true});
  if (b.matches('[data-ars-back]')) { const id = selected; closeLayer(); window.KPTURouter?.setPlace?.('arsenal', {match:null}); paint(); backToList(id); return; }
  if (b.matches('[data-ars-retry]')) { paint(); loadData().then(paint, paint); }
});
root?.addEventListener('change', event => {
  if (event.target.matches('[data-ars-season]')) filters.season = event.target.value;
  else if (event.target.matches('[data-ars-competition]')) filters.competition = event.target.value;
  else return;
  paint();
});
// S70-57 UI-검색창하나로: 상대 찾기는 맨 위 칸 '아스날에서 찾기'(옛 화면 안 '상대 검색' 칸을 뺐다). 같은 filters.query → filterMatches 그대로.
// 목록이 보일 때만(두 칸은 늘, 폰은 리뷰 한 칸을 연 동안은 아님).
registerScreenFind('arsenal', {
  label: '아스날에서 찾기',
  active: () => window.KPTURouter?.current === 'arsenal' && lifeListShown(detailOpen),
  value: () => filters.query,
  apply: (raw, {again} = {}) => { const q = String(raw ?? ''); if (q === filters.query && !again) return; filters.query = q; paint(); },
});
// 폴드를 돌리거나 접었다 펴 폰 틀 ↔ PC 틀이 바뀌어도 보던 리뷰는 그대로(요청 5553번): PC에서는 두 칸이라 겹을 놓고, 폰 틀로 돌아오면
// 주소에 적힌(사람이 연) 경기를 다시 연다 — 뒤로 한 번이 목록이다. PC가 스스로 보여 준 첫 경기는 주소에 없으니 목록 그대로.
pc.addEventListener('change', () => {
  if (pc.matches) closeLayer();
  if (window.KPTURouter?.current !== 'arsenal') return;
  const open = !pc.matches && matches ? window.KPTURouter?.place?.('arsenal')?.match : null;
  if (open && open === selected) openMatch(open); else paint();
  readingAt.restore();
});
// 펼친 폴드 ↔ 접은 폰: 연 리뷰(뒤로 한 칸)는 그대로 두고 칸 수만 바꾼다. 읽던 줄은 같은 높이에(NRS2).
const readingAt = foldSpot({query:window.matchMedia(SPLIT_QUERY), box:() => $('[data-ars-detail]'), text:() => $('[data-ars-review]'), key:() => (root?.dataset.open === 'true' && selected) || ''});
onPanesChange(() => {
  if (window.KPTURouter?.current !== 'arsenal' || !matches) return;
  paint(); readingAt.restore();
  if (lifeListShown(true) && root.dataset.open === 'true') revealIn($('[data-ars-list]'), rowOf(selected));
});

// 주소에 적힌 경기(?match=, 폰 위젯·새로고침)가 있으면 거르기를 풀고 그 리뷰를 연다. 없는 id면 지금처럼 목록만.
function openWritten(want) {
  if (!want || !matches?.some(m => m.id === want)) return;
  filters.season = ALL; filters.competition = ALL; filters.query = '';
  fillFilters();
  refreshScreenFind();
  openMatch(want);
}
function enter() {
  const want = window.KPTURouter?.place?.('arsenal')?.match || null;
  paint();
  if (!matches) loadData().then(() => { paint(); openWritten(want); }, paint);
  else openWritten(want);
}
window.addEventListener('kptu:view-changed', event => {
  if (event.detail?.view === 'arsenal') return;
  layer = null; detailOpen = false;
  releaseMedia();
});
// ‹ › over a picked match shows that review again; one no longer listed (or the "no item" step) shows the list's first match.
window.KPTURouter?.pick?.on?.('arsenal', ({match = null} = {}) => {
  if (!pc.matches) return true;
  if (match && match === selected) return true;
  if (match && matches?.some(m => m.id === match)) openMatch(match);
  else { selected = null; window.KPTURouter?.setPlace?.('arsenal', {match:null}); paint(); }
  return true;
}, {inPane: () => pc.matches});
window.KPTURouter?.on?.('arsenal', enter);
window.KPTUArsenal = {refresh: () => loadData().then(paint, paint)};
if (window.KPTURouter?.current === 'arsenal') enter();
})();
