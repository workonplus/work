// 돌아보기 보고서 화면(?view=review, 요청 4182·4878, 설계 docs/design/review-week-days.md, 눌러 본 모양 docs/design/prototypes/review-week-days/). #reviewView의 유일한 그리기 주인.
// 들어오는 길: 메뉴 [일정] › [돌아보기](늘 이번 주), 홈 '지난주·지난달 돌아보기' 줄, 노트 '돌아보기' 폴더의 노트(basket-notes.js openReportOf), 이 화면의 ‹ ›·[주|달]. 뒤로가기 한 번 = 들어온 자리.
// - 차례: 표지(사진·제목·부제) → 한눈에 보기(사진 달력, 날짜를 누르면 그 줄 아래 그날 돌아보기) → 하루하루(날짜순 제목·글·사진) → 테마 기사 → 진행 그림·마디·먹은 것·경기·빠진 것. 주·월 같은 한 부품.
//   하루하루의 제목·글·사진은 달력 칸·그날 펼침과 같은 값(d:<날>:w·t, p:d:<날>)이라 한쪽을 고치면 다른 쪽도 바로 같다.
// - 저장된 보고서는 노트 읽기 한 번으로 통째로 그린다(사진 칸은 크기를 먼저 잡고 그림만 나중에 채움).
// - 처음 만드는 동안은 같은 차례의 자리를 잡아 두고, 다 받은 뒤 한 번에 바꾼다. 새로 쓰기는 [다시 만들기]와 덩어리의 [다시 쓰기…]뿐.
// - AI는 초안(제목 후보·테마 덩어리), 사람이 마무리: 글을 누르면 그 자리에서 쓰고(Enter = 줄바꿈) 바깥을 누르면 저장(Esc = 취소), 차례·빼기·사진은 ⋯.
//   손댄 덩어리는 '초안' → '마무리'가 되고 다시 만들어도 남는다.
// - 덩어리(문단)를 AI가 다시 쓰는 동안에는 그 덩어리만 잠근다(수정·끌기·빼기·다시 쓰기, 그리고 [다시 만들기]). 결과는 받은 순간의 덩어리에 얹는다.
// - 고침의 주인은 review-edits.mjs 하나: 고침마다 어느 노트의 것이고 가는 중·됨·안 됨인지를 들고, 저장 차례와 되돌리기가 그것을 함께 쓴다. 이 파일은 그 결과(edits.shown)를 그린다.
// - 보는 책(st.book)은 새 기간을 다 읽은 뒤에 바뀐다. 가려는 기간(st.kind·from)만 먼저 바뀌므로, 그사이 고친 것도 보던 노트의 것이다.
// - 빠진 것 물음에 답을 쓰면 그날 하루 기록 끝에 한 줄로 더해진다.
// - 재료가 없는 칸은 그리지 않는다. AI를 못 썼으면 사진 달력과 진행 그림은 그대로 두고 글 자리에 까닭 한 줄.
import {failHtml, emptyHtml, waitHtml as waitHtmlRows} from './wait-state.js';
import {seoulDateKey, seoulClock} from './meeting-time.js';
import {fitAll} from './auto-grow.js';
import {mountReorder, dropIndex} from './reorder-drag.js';
import {notify, holdUndo, dropUndo, hideSmallNotices} from './small-notice.js';
import {reviewPeriod, reviewMonth, shiftReviewPeriod, weekForMonth, REVIEW_MINE} from './my-review-model.mjs';
import {openReport, makeReport, making, inLine, readReport, writeEdit, addAnswer, readReportPhotos, rewriteTheme} from './review-report-data.js';
import {createEdits, put, themeEdit, textEdit, dropTheme, moveTheme as themeTo, movedTo, findPara, newThemeId} from './review-edits.mjs';
import {openReviewDay} from './review-day-data.js';
import {dayPanelHtml, dayBoneHtml, dayFullHtml, dayPhotosHtml, foldStrip, dayTitle, insertAfterRow, holdRow} from './review-day-panel.js';
import {posAttr, watchFrame, placeFrame, openAdjust} from './review-photo-frame.js';
import {takeReviewRequest, showReviewNote, reviewPlace, placeOf} from './review-open.js';
import {ANSWER_MAX, ASK_MAX, PARAS_MAX, THEME_PHOTOS_MAX, calendarCells, cleanText, dayNo, dayName, gamesTitle, heroLabel, humanNodes, laneNow, lanesNote, markBox, markLabel, markShift, MARK_NAME, native, sortPick, refParts, textMax, themeKey, xOf, laneKey} from './review-report-model.mjs';

const rt = window.KPTURuntime;
const GLANCE = '한눈에 보기';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const today = () => seoulDateKey(new Date());
function install() {
  if (document.getElementById('reviewView')) return;
  document.getElementById('appView')?.insertAdjacentHTML('beforeend', '<section id="reviewView" class="view-panel hidden" aria-label="돌아보기"><div class="rr" data-rr></div></section>');
  // 폰 [일정] 전환 줄: 달력 칸의 것을 그대로 베껴 이 화면만 고른 표시로(칸 이름·차례는 index.html 한 곳). PC에서는 왼쪽 메뉴가 맡아 안 보인다(ui-standard.css).
  const row = document.querySelector('#calendarView > .schedule-switch')?.cloneNode(true);
  if (!row) return;
  for (const b of row.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === 'review'));
  document.getElementById('reviewView').prepend(row);
}
install();
const root = document.querySelector('#reviewView [data-rr]');
const st = {kind:'month', from:'' /* 가려는 기간 */, book:null /* 보고 있는 노트의 책(review-edits.mjs) */, report:null /* 화면에 그린 값 */, phase:'', run:0, phone:false,
  open:'' /* 펼친 날 */, day:null /* 펼친 날의 읽은 것 {day, size, full} */};
const writing = new Set(); // 다시 쓰는 중인 덩어리 '<노트 id>:<덩어리 id>' — 다른 기간에 다녀와도 남는다
const isWriting = id => writing.has(`${st.book?.id}:${id}`), anyWriting = () => [...writing].some(k => k.startsWith(`${st.book?.id}:`));

// ---- 그리기(글자만, 서버를 기다리지 않음) ----
const photo = (ref, cls, label, key = '', pos = null) => `<button type="button" class="icon-btn rr-ph${cls ? ` ${cls}` : ''}" data-rr-photo="${esc(ref)}" data-rr-big${key ? ` data-rr-slot="${key}"` : ''}${posAttr(pos)} aria-label="${esc(label || '사진')}"></button>`;
const edit = (key, label) => `data-rr-edit="${key}" tabindex="0" role="button" aria-label="${label} 수정"`; // 글 자리: 누르거나 Enter = 그 자리에서 수정
const field = (tag, key, label, value, holder, attr = '') => `<${tag} ${attr} ${edit(key, label)}${value ? '' : ' class="is-empty"'}>${esc(value || holder)}</${tag}>`;
const off = busy => (busy ? ' disabled' : '');
const more = (key, label, cls = '', busy = false) => `<button type="button" class="icon-btn rr-menu${cls}" data-rr-menu="${key}" aria-haspopup="menu" aria-label="${esc(label)} 메뉴"${off(busy)}><span class="more-dots" aria-hidden="true">⋯</span></button>`;
const putPhoto = key => (st.report?.edits[key] === '' ? `<button type="button" class="row-act rr-put" data-rr-put="${key}">사진 넣기</button>` : ''); // 사진을 뺀 자리에만
function navHtml(period) {
  const next = shiftReviewPeriod(period.kind, period.from, 1), unit = period.kind === 'month' ? '달' : '주';
  const name = period.kind === 'month' ? `${period.year}년 ${period.month}월` : period.name;
  return `<div class="rr-nav"><button type="button" class="icon-btn" data-rr-go="-1" aria-label="지난${unit}">‹</button><b data-rr-name>${esc(name)}</b>`
    + `<button type="button" class="icon-btn" data-rr-go="1" aria-label="다음 ${unit}"${next.from > today() ? ' disabled' : ''}>›</button>`
    + `<span class="ds-seg rr-seg" role="group" aria-label="돌아보기 단위">${[['week', '주'], ['month', '월']].map(([k, t]) => `<button type="button" class="ds-seg-btn" data-rr-unit="${k}" aria-pressed="${k === period.kind}">${t}</button>`).join('')}</span></div>`;
}
const chipsHtml = r => (!r.head && r.titles.length ? `<div class="rr-chips" role="group" aria-label="AI 제목 후보">${r.titles.map((t, i) => `<button type="button" class="ds-chip rr-chip" data-rr-pick="${i}"><small>AI</small> ${esc(t)}</button>`).join('')}</div>` : '');
function heroHtml(period, r) {
  const head = `<small data-rr-when>${esc(heroLabel(period, r.today))}</small>${field('h1', 'title', '제목', r.head, '제목 짓기', 'data-rr-title')}${field('p', 'sub', '부제', r.sub, '부제 쓰기', 'data-rr-sub')}`;
  return `<header class="rr-hero${r.hero ? '' : ' is-plain'}">${r.hero ? photo(r.hero.ref, 'rr-hero-ph', r.hero.cap || dayName(r.hero.day), 'p:hero', r.hero.pos) + more('p:hero', '표지 사진', ' rr-on-photo') : ''}<div class="rr-hero-text">${head}${chipsHtml(r)}${putPhoto('p:hero')}</div></header>`;
}
// ---- 테마 기사 ----
function blockHtml(th, x, i, n, busy) {
  if (x.t === 'text') return `<div class="rr-block" data-rr-block="${i}" data-reorder-id="${esc(th.id)}:${i}">${field('p', `b:${th.id}:${i}`, '문단', x.text, '문단 쓰기')}${more(`b:${th.id}:${i}`, `${n}번째 문단`, '', busy)}</div>`;
  const cap = [`${dayNo(x.photo.day)}일`, x.photo.cap].filter(Boolean).join(', ');
  return `<figure class="rr-block" data-rr-block="${i}" data-reorder-id="${esc(th.id)}:${i}">${photo(x.photo.ref, 'rr-art-ph', x.photo.cap || dayName(x.photo.day), '', x.photo.pos)}${more(`b:${th.id}:${i}`, `${cap} 사진`, ' rr-on-photo', busy)}<figcaption>${esc(cap)}</figcaption></figure>`;
}
function themeHtml(th) {
  let n = 0;
  const busy = isWriting(th.id);
  return `<article class="rr-art${busy ? ' is-writing' : ''}" data-rr-theme="${esc(th.id)}"${busy ? ' aria-busy="true"' : ''}><div class="rr-art-head" data-reorder-id="${esc(th.id)}"><div><span class="rr-tag${th.done ? ' is-done' : ''}">${th.done ? '마무리' : '초안'}</span>${field('h2', `h:${th.id}`, '테마 제목', th.title, '제목 쓰기')}</div>${more(`h:${th.id}`, th.title || '테마', '', busy)}</div>`
    + `<div class="rr-art-body" data-reorder-list="${esc(th.id)}">${th.body.map((x, i) => blockHtml(th, x, i, x.t === 'text' ? ++n : n, busy)).join('') || emptyHtml('내용 없음')}${th.more ? `<p class="rr-more" data-rr-more>${esc(th.more)}</p>` : ''}</div>`
    + `<div class="rr-add"><button type="button" class="row-act" data-rr-add-text="${esc(th.id)}"${off(busy)}>문단 추가</button><button type="button" class="row-act" data-rr-add-photo="${esc(th.id)}"${off(busy)}>사진 넣기</button>`
    + `<span class="rr-writing" role="status">${busy ? '다시 쓰는 중이에요' : ''}</span></div></article>`;
}
const themesHtml = r => `<div class="rr-themes" data-rr-themes>${!r.themes.length && r.message ? `<p class="rr-why-none" data-rr-why role="status">${esc(r.message)}</p>` : ''}${r.themes.map(themeHtml).join('')}<div class="rr-add"><button type="button" class="row-act" data-rr-add-theme>테마 추가</button><button type="button" class="row-act" data-rr-again${off(anyWriting() || moving())}>다시 만들기</button><span class="rr-status" data-rr-status role="status" aria-live="polite"></span></div></div>`;
function lanesHtml(r, period) {
  const l = r.lanes; if (!l) return '';
  const month = Number(period.from.slice(5, 7)), kinds = new Set(l.lanes.flatMap(x => x.marks.map(m => (m.plan ? 'plan' : m.kind))));
  const key = [['ok', '합의'], ['no', '결렬'], ['vote', '투표'], ['plan', '예정'], ['done', '체결·종료']].filter(([k]) => kinds.has(k)).map(([k, t]) => `<span><i class="rr-m rr-${k === 'plan' ? 'vote rr-plan' : k}"></i>${t}</span>`).join('');
  // 오늘 = 그림 전체를 잇는 연한 세로 점선 하나와 맨 위 '오늘' 글자 하나. 함께 합의한 날 = 그날 합의 표시가 있는 줄에만(요청 4878: 표시 없는 줄의 빈 띠·끊긴 점선 조각).
  const day = laneNow(l, r.today), now = day ? `<u class="rr-now" style="left:${xOf(day, l).toFixed(2)}%"><b>오늘</b></u>` : '', t = l.together;
  const hi = x => (t && x.marks.some(m => m.kind === 'ok' && !m.plan && m.from <= t.day && m.to >= t.day) ? `<u class="rr-hi" style="left:${xOf(t.day, l).toFixed(2)}%"></u>` : '');
  const rate = new Map(l.votes.map(v => [v.name, v.rate])); // 찬성률은 그 줄 오른쪽 글자에(같은 조직을 아래에 한 번 더 쓰지 않는다)
  const rows = l.lanes.map(x => `<li class="rr-lane"><div class="rr-lane-head"><b>${esc(x.name)}</b><span>${esc(x.status)}${rate.has(x.name) ? ` · 찬성 ${esc(rate.get(x.name))}%` : ''}</span><button type="button" class="icon-btn rr-lane-menu" data-rr-lane="${esc(x.name)}" aria-haspopup="menu" aria-label="${esc(x.name)} 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button></div><div class="rr-track">${hi(x)}${x.marks.map((m, i, all) => {
    const b = markBox(m, l), push = (x.shift ||= markShift(all))[i], at = left => `left:${push ? `calc(${left.toFixed(2)}% + ${push}px)` : `${left.toFixed(2)}%`}`, wide = m.kind === 'vote' || m.to > m.from, say = `${markLabel(m, month)} ${MARK_NAME[m.kind]}${m.plan ? ' 예정' : ''}`;
    return `<i class="rr-m rr-${m.kind}${m.plan ? ' rr-plan' : ''}" role="img" aria-label="${esc(say)}" title="${esc(say)}" style="${at(b.left)}${wide ? `;width:${b.width.toFixed(2)}%` : ''}"></i>${all.slice(0, i).some(o => o.from === m.from && o.to === m.to) ? '' : `<i class="rr-d" aria-hidden="true" style="${all.some((o, k) => k !== i && o.from === m.from && o.to === m.to) ? `left:${Math.min(97, Math.max(3, b.left)).toFixed(2)}%` : at(Math.min(97, Math.max(3, b.left)))}">${esc(markLabel(m, month))}</i>`}`; // 같은 날 둘이면 날짜는 한 번
  }).join('')}</div></li>`).join('');
  return `<section data-rr-lanes><h2>${esc(l.headline)}</h2><p class="rr-why">${esc(lanesNote(l, r.today, period))}</p><div class="rr-lanes"><div class="rr-key">${key}</div><div class="rr-lane-box">${now}<ul>${rows}</ul></div></div></section>`;
}
// ---- 사진 달력과 그날 펼침 ----
function dayHtml() {
  const d = st.day?.day === st.open ? st.day : null;
  return dayPanelHtml(st.open, st.report.days[st.open], d?.full ? dayFullHtml(d.full, st.report.cover[st.open], (ref, label) => photo(ref, '', label)) : dayBoneHtml(d?.size));
}
function calendarHtml(r, period) {
  const c = calendarCells(period, r, r.today), week = period.kind === 'week', now = today();
  // 누를 수 있는 날은 오늘까지(보고서를 만든 뒤에 지난 날도). 앞날은 흐리게 글자만.
  const cells = c.days.map(d => {
    const future = d.day > now, tag = future ? 'span' : 'button';
    return `<${tag}${future ? '' : ' type="button"'} class="${future ? '' : 'icon-btn '}rr-day${d.ref ? ' has-ph' : ''}${d.mood ? ` is-${d.mood}` : ''}${future ? ' is-next' : ''}${d.cont ? ' is-cont' : ''}" ${future ? 'data-rr-next' : 'data-rr-day'}="${d.day}"${future ? '' : ` aria-expanded="${d.day === st.open}" aria-label="${esc(`${dayName(d.day)}${d.word ? ' ' + d.word : ''}${d.cont ? ' 일정 이어짐' : ''}`)}"`}>`
      + `${d.ref ? `<span class="rr-ph" data-rr-photo="${esc(d.ref)}"></span>` : ''}<b>${d.n}</b><span class="rr-word">${esc(d.word)}</span></${tag}>`;
  }).join('');
  return `<section data-rr-calendar><h2>${GLANCE}</h2>`
    + `<div class="rr-cal${week ? ' is-week' : ''}">${[...'일월화수목금토'].map(w => `<i aria-hidden="true">${w}</i>`).join('')}${'<span></span>'.repeat(week ? 0 : c.lead)}${cells}</div></section>`;
}
// ---- 하루하루: 날짜순으로 하루 한 토막(날짜·제목 → 글 → 사진). 셋 다 없는 날과 앞날은 뺀다. 값은 달력 칸·그날 펼침과 같은 것. ----
function storyList(r, period) {
  const now = today();
  return calendarCells(period, r, r.today).days.filter(d => d.day <= now).map(d => {
    const key = `p:d:${d.day}`, ref = d.ref.startsWith('ph:') && !st.phone ? '' : d.ref; // 폰 사진첩 사진은 폰 앱에서만
    return {day:d.day, w:d.word, t:r.days[d.day]?.t || '', ref, pos:ref ? r.edits[key]?.pos || null : null, put:!ref && r.edits[key] === ''};
  }).filter(x => x.w || x.t || x.ref);
}
const storySig = x => JSON.stringify([!!x.w, !!x.t, x.ref, x.pos, x.put]);
function storyHtml(x) {
  const key = `p:d:${x.day}`;
  return `<article class="rr-story" data-rr-story="${x.day}" data-rr-sig="${esc(storySig(x))}"><h3><time datetime="${x.day}">${dayTitle(x.day)}</time>${x.w ? ` ${field('span', `d:${x.day}:w`, '짧은 글', x.w, '')}` : ''}</h3>`
    + (x.t ? field('p', `d:${x.day}:t`, '그날 이야기', x.t, '') : '')
    + (x.ref ? `<figure class="rr-story-pic">${photo(x.ref, 'rr-story-ph', dayName(x.day), key, x.pos)}${more(key, `${dayNo(x.day)}일 사진`, ' rr-on-photo')}</figure>` : '')
    + (x.put ? putPhoto(key) : '') + `</article>`;
}
const daysHtml = (r, period) => `<section class="rr-days" data-rr-days aria-label="하루하루">${storyList(r, period).map(storyHtml).join('')}</section>`;
// 달라진 날의 토막만 넣고 빼고 다시 그린다(글만 바뀐 것은 fieldText가 그 자리에서).
function syncStories() {
  const section = root.querySelector('[data-rr-days]'); if (!section) return;
  const want = new Map(storyList(st.report, period()).map(x => [x.day, x])), have = new Map([...section.children].map(el => [el.dataset.rrStory, el]));
  let changed = false;
  for (const [day, el] of have) {
    const x = want.get(day); if (x && el.dataset.rrSig === storySig(x)) continue;
    if (adjusting && el.contains(adjusting.box)) adjusting.cancel();
    const had = keptPhotos(el); lift(el); changed = true;
    if (!x) { el.remove(); have.delete(day); continue; }
    el.outerHTML = storyHtml(x); mountPhotos(had);
  }
  for (const [day, x] of want) {
    if (have.has(day)) continue;
    const next = [...section.children].find(el => el.dataset.rrStory > day);
    if (next) next.insertAdjacentHTML('beforebegin', storyHtml(x)); else section.insertAdjacentHTML('beforeend', storyHtml(x));
    changed = true; mountPhotos();
  }
  if (changed) restoreCells();
}
const quotesHtml = r => (r.quotes.length ? `<section data-rr-quotes><h2>하루 기록 속 ${native(r.quotes.length)} 마디</h2><ul class="rr-quotes">${r.quotes.map(q => `<li><time>${dayNo(q.day)}일</time><div><b>“${esc(q.text)}”</b>${q.note ? `<span>${esc(q.note)}</span>` : ''}</div></li>`).join('')}</ul></section>` : '');
function foodsHtml(r) {
  const list = r.foods.filter(f => !f.ref.startsWith('ph:') || st.phone); // 폰 사진첩 사진은 폰 앱에서만 그릴 수 있다
  return list.length ? `<section data-rr-foods><h2>맛있었던 것</h2><div class="rr-foods">${list.map(f => `<figure>${photo(f.ref, '', f.name || dayName(f.day), `p:f:${f.day}`)}<figcaption>${esc([`${dayNo(f.day)}일`, f.name].filter(Boolean).join(', '))}</figcaption></figure>`).join('')}</div></section>` : '';
}
const gamesHtml = r => (r.games.length ? `<section data-rr-games><h2>${esc(gamesTitle(r.games))}</h2><div class="rr-games">${r.games.map(g => `<div class="is-${g.res}">${dayNo(g.day)}일<b>${esc(g.score)}</b>${esc(g.vs)}</div>`).join('')}</div></section>` : '');
const asksHtml = r => (r.asks.length ? `<section data-rr-asks><h2>기록에 빠진 것 ${native(r.asks.length)} 가지</h2><ul class="rr-asks">${r.asks.map((a, i) => `<li><b>${esc(a.title)}</b>${a.why ? `<span>${esc(a.why)}</span>` : ''}${a.answer ? `<p class="rr-answer">${esc(a.answer)}</p>` : a.day ? `<button type="button" class="row-act rr-ask-btn" data-rr-answer="${i}">답 쓰기</button>` : ''}</li>`).join('')}</ul></section>` : '');
const madeText = iso => (iso ? `${dayName(seoulDateKey(iso))} ${seoulClock(iso)} 만듦` : '');
function reportHtml(period, r, human) {
  return navHtml(period) + heroHtml(period, r) + `<div class="rr-body">${calendarHtml(r, period)}${daysHtml(r, period)}${themesHtml(r)}${lanesHtml(r, period)}${quotesHtml(r)}${foodsHtml(r)}${gamesHtml(r)}${asksHtml(r)}`
    + (human.length ? `<section data-rr-mine><h2>${REVIEW_MINE}</h2><div data-rr-mine-doc></div></section>` : '')
    + `<footer class="rr-foot"><span data-rr-made>${esc(madeText(r.made_at))}</span>`
    + `<button type="button" class="row-act" data-rr-note>노트로 보기</button></footer></div><div data-rr-hold aria-hidden="true"></div>`;
}
// 처음 만드는 동안의 자리: 최종 모양과 같은 차례(표지 → 테마 → 달력).
function waitHtml(period) {
  const week = period.kind === 'week', c = calendarCells(period, null, today()), line = w => `<i class="rr-bone" style="width:${w}%"></i>`;
  const cal = `<section><h2>${GLANCE}</h2><div class="rr-cal${week ? ' is-week' : ''}">${[...'일월화수목금토'].map(w => `<i aria-hidden="true">${w}</i>`).join('')}${'<span></span>'.repeat(week ? 0 : c.lead)}${c.days.map(d => `<span class="rr-day${d.future ? ' is-next' : ''}"><b>${d.n}</b></span>`).join('')}</div></section>`;
  return navHtml(period) + `<div data-rr-wait aria-busy="true"><header class="rr-hero is-wait"><div class="rr-hero-text"><small>${esc(heroLabel(period, today() < period.to ? today() : period.to))}</small><h1 role="status">기록을 읽고 쓰는 중이에요</h1></div></header>`
    + `<div class="rr-body">${cal}<div class="rr-themes"><article class="rr-art"><h2>${line(62)}</h2><p>${line(96)}${line(90)}${line(58)}</p></article></div></div></div>`;
}

// ---- 사진 칸 채우기: 자리는 이미 잡혀 있고 그림만 붙인다(공용 사진 부품, 못 받으면 부품의 ↻) ----
const kit = {diary:null, od:null, phone:null};
const load = {diary:() => (kit.diary ||= import('./diary-data.js')), od:() => (kit.od ||= import('./diary-onedrive.js')), phone:() => (kit.phone ||= import('./phone-photos.js').then(m => m.phonePhotos()))};
const moduleOf = ref => ({att:load.diary, od:load.od, ph:load.phone})[refParts(ref)?.src];
// 모듈을 받은 뒤(moduleOf)에는 바로 칸을 만든다.
function elementOf(mod, ref, size, {label = '', retry = true, link = false} = {}) {
  const p = refParts(ref);
  if (p.src === 'att') return mod.photoElement({id:p.note}, {drive_file_id:p.file, file_name:label || '하루 기록 사진', mime_type:'image/jpeg'}, size, {label, rt, retry, link, lazy:true});
  if (p.src === 'od') return mod.odPhotoElement({id:p.id, name:label}, size, {label, rt, retry});
  return mod.element({kind:'phone', phoneId:p.id}, size, {label});
}
async function element(ref, size, options) { const get = moduleOf(ref); return get ? elementOf(await get(), ref, size, options) : null; }
const sizeOf = slot => (slot.hasAttribute('data-rr-big') && !slot.closest('.rr-strip') ? 'large' : 'small');
// 누르는 칸(BUTTON)과 달력 칸 바탕(SPAN)은 같은 사진이어도 그림을 바꿔 쓰지 않는다(↻ 모양·누름이 다르다).
const keyOf = slot => `${slot.tagName}:${sizeOf(slot)}:${slot.dataset.rrPhoto}`;
function mountPhotos(had = new Map()) { // had = keptPhotos(지금 없앨 칸)에서 모은 그림(글 하나 고쳤다고 사진을 새로 받거나 깜박이지 않게)
  foldDay();
  for (const slot of root.querySelectorAll('[data-rr-photo]:not([data-on])')) {
    slot.dataset.on = '1';
    const key = keyOf(slot), kept = had.get(key)?.shift();
    const framed = slot.matches('.rr-hero-ph, .rr-art-ph, .rr-story-ph'); // 위치를 맞추는 칸
    if (kept) { slot.prepend(kept); if (framed) watchFrame(slot); continue; }
    if (framed) watchFrame(slot);
    // 못 받으면 ↻: 사진 칸은 ↻를 눌러 다시 받고, 달력 칸은 누르면 그날이 열리므로 표시만.
    void element(slot.dataset.rrPhoto, sizeOf(slot), {label:slot.getAttribute('aria-label') || '', retry:slot.tagName === 'BUTTON'}).then(el => { if (el && slot.isConnected) { slot.prepend(el); if (framed) placeFrame(slot); } }).catch(() => {});
  }
}
// scope = 지금 없애고 새로 그릴 칸. 화면에 남는 칸의 그림은 모으지 않는다(옮겨 가면 남는 칸이 빈다).
function keptPhotos(scope) {
  const had = new Map();
  for (const slot of scope.querySelectorAll('[data-rr-photo][data-on]')) { const el = slot.querySelector(':scope > .diary-photo'); if (el) { const k = keyOf(slot); if (!had.has(k)) had.set(k, []); had.get(k).push(el); } }
  return had;
}
// 크게 보기는 사진 화면·하루 기록과 같은 부품(photo-strip.js): 위로 밀기·[별표] = 별표, 아래로 밀기 = 닫기. 여기서는 지우기가 없다.
// 별표 읽기: 사진마다 별표를 둘 자리(starTargets)를 만들고 그 달들의 별표를 읽는다.
async function readPhotoStars(items, od, diary, starTargets) {
  const notes = [...new Set(items.map(x => refParts(x.ref)).filter(p => p?.src === 'att').map(p => p.note))];
  const rows = new Map((notes.length ? await diary.readDiaryRowsById(notes, rt) : []).map(r => [r.id, r]));
  const targets = new Map(items.map(x => [x.ref, starTargets(x.ref, x.day, rows.get(refParts(x.ref)?.note))]));
  const months = [...new Set([...targets.values()].flat().map(t => t.day.slice(0, 7)))];
  const stars = (await Promise.all(months.map(m => od.readStars(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, rt)))).flat();
  return {targets, set:new Set(stars.map(s => od.starKey(s.source, s.item_key)))};
}
// 화면에 있는 사진의 날(별표를 저장할 때의 날짜).
function photoDays() {
  const r = st.report, list = [...Object.entries(r.cover).map(([day, ref]) => ({day, ref})), ...(st.day?.full?.photos || []), ...r.themes.flatMap(th => th.body.filter(x => x.t === 'photo').map(x => x.photo)), ...r.foods, ...(r.hero ? [r.hero] : [])];
  return new Map(list.filter(p => p.day).map(p => [p.ref, p.day]));
}
async function viewPhoto(slot) {
  // 넘기기: 그날 펼침 안 사진은 그날 것끼리, 나머지는 화면의 큰 사진끼리
  const strip = slot.closest('.rr-strip'), all = [...(strip || root).querySelectorAll('button[data-rr-photo]')].filter(b => !!b.closest('.rr-strip') === !!strip), at = all.indexOf(slot);
  const days = photoDays(), items = all.map(b => ({kind:'review', id:b.dataset.rrPhoto, ref:b.dataset.rrPhoto, name:b.getAttribute('aria-label'), day:days.get(b.dataset.rrPhoto) || ''}));
  const [viewer, od, diary, model, mods] = await Promise.all([import('./photo-strip.js'), load.od(), load.diary(), import('./review-photo-model.mjs'), Promise.all(items.map(x => moduleOf(x.ref)?.().catch(() => null)))]);
  if (window.KPTURouter?.current !== 'review' || viewer.photoStripOpen()) return;
  let stars = null, failed = false;
  const busy = new Set(), targetsOf = item => stars?.targets.get(item.ref) || [];
  const isStarred = item => targetsOf(item).some(t => stars.set.has(od.starKey(t.source, t.key)));
  async function toggleStar(item) {
    if (!stars) { viewer.photoStripNote(failed ? '별표를 지금은 쓸 수 없어요' : '별표를 아직 못 읽었어요. 잠시 뒤 다시 눌러 주세요.'); return; }
    if (!targetsOf(item).length) { viewer.photoStripNote('이 사진은 별표를 못 해요.'); return; }
    if (busy.has(item.ref)) return;
    busy.add(item.ref);
    const saved = await od.saveStars({set:stars.set, targets:targetsOf(item), on:!isStarred(item), rt, paint:viewer.photoStripRefresh});
    busy.delete(item.ref);
    viewer.photoStripNote(saved ? '' : '별표를 저장하지 못했어요. 다시 눌러 주세요.');
  }
  const order = new Map(items.map((x, i) => [x, i])), when = item => (item.day ? dayName(item.day) : '');
  slot.focus({preventScroll:true}); // 닫으면 초점이 누른 사진으로 돌아온다(우클릭 메뉴에서 연 때도)
  viewer.openPhotoStrip({host:document.getElementById('reviewView'), list:() => items, index:Math.max(0, at), title:'돌아보기 사진', layerName:'review-photo', ahead:false,
    element:(item, size, opts) => { const mod = mods[order.get(item)]; return mod ? elementOf(mod, item.ref, size, {label:opts.label}) : Object.assign(document.createElement('span'), {className:'diary-photo'}); },
    label:item => item.name, when, caption:item => item.name,
    info:item => [['찍은 때', when(item)], ['출처', {att:'하루 기록', od:'원드라이브', ph:'폰'}[refParts(item.ref)?.src]]],
    isStarred, toggleStar});
  void readPhotoStars(items, od, diary, model.starTargets).then(got => { stars = got; viewer.photoStripRefresh(); }, () => { failed = true; });
}

// ---- 고치기 ----
let adjusting = null; // 사진 위치를 맞추는 중(그동안 다른 것은 움직이지 않는다)
const remaking = book => !!book && !!making(book.kind, book.from, rt); // 다시 만드는 동안에는 고치지 않는다
const locked = () => st.phase !== 'shown' || !!adjusting || remaking(st.book);
function adjust(slot, button, save) {
  if (locked() || !slot?.isConnected) return;
  adjusting = openAdjust(slot, {save, done:() => { adjusting = null; syncLocks(); if (button.isConnected) button.focus({preventScroll:true}); }});
  if (adjusting) syncLocks(); else notify('사진을 불러온 뒤에 눌러 주세요.');
}
const movedPhoto = pos => (pos ? '사진 위치를 맞췄어요.' : '사진 위치를 처음으로 했어요.');
function saveHeroPos(book, pos) {
  const cur = st.report.hero, had = st.report.edits['p:hero']; if (!cur || st.book !== book) return;
  // 사람이 고른 표지면 그 값에 자리를, AI가 고른 표지면 자리만(사진은 붙박지 않는다)
  const value = had?.day ? {ref:had.ref, day:had.day, cap:had.cap, ...(pos ? {pos} : {})} : pos ? {ref:cur.ref, pos} : null;
  change(book, 'p:hero', value, movedPhoto(pos));
}
function saveDayPos(book, day, pos) {
  const ref = st.report.cover[day], had = st.report.edits[`p:d:${day}`]; if (!ref || st.book !== book) return;
  const value = had?.ref ? {ref:had.ref, day, cap:had.cap, ...(pos ? {pos} : {})} : pos ? {ref, day, cap:'', pos} : null;
  change(book, `p:d:${day}`, value, movedPhoto(pos));
}
// 그 책이 지금 화면에 보이는가. 기다린 뒤에는 이것으로 본다(다른 기간에 다녀와도 같은 노트면 같은 책이다).
const shows = book => st.phase === 'shown' && st.book === book;
// 다른 기간을 읽는 중(주소는 가려는 기간, 화면은 아직 보던 것). 그동안 [다시 만들기]는 누를 수 없다.
const moving = () => !!st.book && placeOf(st.book.kind, st.book.from) !== placeOf(st.kind, st.from);
const edits = createEdits({inLine, write:(note, key, make) => writeEdit(note, key, make, rt), read:note => readReport(note, rt),
  changed:(book, job) => { if (shows(book)) redraw(job); },
  healed:book => { if (shows(book)) paint(); }, // 저장 안 됨으로 남겼던 글이 서버에 있었다
  refuse:job => (job.theme && writing.has(`${job.book.id}:${job.theme}`) ? '다시 쓰는 중이라 되돌리지 않았어요.' : remaking(job.book) ? '다시 만드는 중이라 되돌리지 않았어요.' : ''),
  hold:holdUndo, drop:entry => dropUndo(entry.id), say:(text, {entry = null, error = false} = {}) => notify(text, {error, ...(entry ? {entry} : {})}), hide:hideSmallNotices,
  here:() => window.KPTURouter?.current === 'review'});
const change = (book, key, value, label) => edits.submit(book, put(key, value), {label});
// 고침·저장 결과를 화면에: 달라진 곳만 다시 그린다(다른 곳에서 막 누르려던 단추의 첫 누름을 잃지 않게). job = 그 자리에서 글만 바꾼 고침(칸은 이미 그 글이다).
function redraw(job = null) {
  const was = st.report, now = st.report = edits.shown(st.book), text = v => JSON.stringify(v);
  const wordOnly = d => text({...was.days[d], w:''}) === text({...now.days[d], w:''}), days = [...new Set([...Object.keys(was.days), ...Object.keys(now.days)])].filter(d => text(was.days[d]) !== text(now.days[d]));
  const frame = r => text({...r, edits:0, made_at:0, title:0, head:0, sub:0, titles:0, days:0, themes:r.themes.map(t => [t.id, !!t.loose])});
  if (job && text(was.themes.map(t => t.id)) === text(now.themes.map(t => t.id))) { sync(job.key); return; }
  if (frame(was) !== frame(now) || !days.every(wordOnly)) { paint(); return; }
  for (const key of ['title', 'sub']) if (textOf(was, key) !== textOf(now, key)) { fieldText(key); sync(key); }
  for (const d of days) sync(`d:${d}:w`);
  syncStories();
  now.themes.forEach((th, i) => { if (text(th) !== text(was.themes[i])) redrawTheme(th.id); });
  restoreCells();
}
// 덩어리 하나만 다시 그린다: 다른 덩어리·제목에 열어 둔 수정 칸과 초점은 그대로.
function redrawTheme(id) {
  const art = root.querySelector(`[data-rr-theme="${CSS.escape(id)}"]`), th = themeOf(id);
  if (!art || !th) { paint(); return; }
  if (adjusting && art.contains(adjusting.box)) adjusting.cancel();
  const had = keptPhotos(art);
  lift(art);
  art.outerHTML = themeHtml(th);
  mountPhotos(had);
  restoreCells();
  const again = root.querySelector('[data-rr-again]'); if (again && !remaking(st.book)) again.disabled = anyWriting() || moving();
}
const fieldEl = key => root.querySelector(`[data-rr-edit="${CSS.escape(key)}"]`);
const showText = (el, key, value) => { el.textContent = value || holderOf(key); el.setAttribute('role', 'button'); el.classList.toggle('is-empty', !value); };
// 같은 글(그날 짧은 글·이야기)은 펼침 칸과 하루하루 두 곳에 있을 수 있다: 모두 맞춘다.
function fieldText(key) { for (const el of root.querySelectorAll(`[data-rr-edit="${CSS.escape(key)}"]`)) if (!el.querySelector('textarea')) showText(el, key, textValue(key)); }
// ---- 글 칸(cell): 쓰는 중(open)이거나 저장하지 못한(unsaved) 글 하나. 주인은 책(book.cells)이고, 화면의 입력 칸은 그것을 보여 줄 뿐이라 다시 그려도, 다른 기간에 다녀와도 남는다. ----
const mounted = new Set(); // 지금 입력 칸이 붙어 있는 글 칸·답 칸
// 없앨 칸(scope) 안의 입력 칸을 거둔다: 쓴 글과 커서를 옮겨 적고, 칸이 사라지며 나는 blur는 저장이 아니게 한다.
function lift(scope) {
  for (const c of mounted) {
    if (!scope.contains(c.box)) continue;
    c.story = !!c.box.closest('[data-rr-days]'); // 하루하루에서 쓰던 칸은 다시 그려도 거기에
    c.text = c.box.value; c.caret = document.activeElement === c.box ? [c.box.selectionStart, c.box.selectionEnd] : null;
    c.box = c.row = c.el = null; mounted.delete(c);
  }
}
// ord = 그 칸을 쓴 차례: 뒤에 쓴 새 문단(저장됐든 아직 칸이든) 앞에 둔다.
function newBlock(id, ord = Infinity) {
  const body = root.querySelector(`[data-rr-theme="${CSS.escape(id)}"] .rr-art-body`); if (!body) return null;
  body.querySelector(':scope > [data-wait-empty]')?.remove();
  const at = edits.placeOf(st.book, id, ord, themeOf(id)?.body || []);
  const next = [...body.querySelectorAll(':scope > .rr-block')].find(b => (b.dataset.rrOrd ? Number(b.dataset.rrOrd) > ord : Number(b.dataset.rrBlock) >= at));
  const block = document.createElement('div'); block.className = 'rr-block'; if (ord !== Infinity) block.dataset.rrOrd = ord;
  block.innerHTML = field('p', `b:${id}:new`, '문단', '', '문단 쓰기');
  body.insertBefore(block, next || null);
  return block.firstElementChild;
}
const DAY_NAMES = {w:'짧은 글', t:'이야기'};
// 제자리가 지금 화면에 없는 글(접어 둔 날, 다시 만들며 빠진 물음)은 달력 아래에 같은 칸 모양으로 둔다.
function lostSlot(name, html) {
  let box = root.querySelector('[data-rr-lost]');
  if (!box) { root.querySelector('[data-rr-calendar]').insertAdjacentHTML('beforeend', '<div class="rr-lost" data-rr-lost></div>'); box = root.querySelector('[data-rr-lost]'); }
  box.insertAdjacentHTML('beforeend', `<div class="rr-lost-item"><small>${esc(name)}</small>${html}</div>`);
  return box.lastElementChild.lastElementChild;
}
function slotOf(c) {
  if (c.kind === 'b') { // 문단은 차례가 아니라 저장돼 있는 글로 찾는다. 그 문단이 바뀌었거나 빠졌으면 새 문단 칸으로.
    const i = c.was === null ? -1 : findPara(themeOf(c.id)?.body || [], c.was, c.at), el = i < 0 ? null : fieldEl(`b:${c.id}:${i}`);
    if (el && !el.querySelector('textarea')) { c.at = i; return el; }
    c.was = null; return newBlock(c.id, c.ord);
  }
  const el = (c.story && root.querySelector(`[data-rr-days] [data-rr-edit="${CSS.escape(c.key)}"]`)) || fieldEl(c.key); if (el && !el.querySelector('textarea')) return el;
  const [kind, day, part] = c.key.split(':');
  return lostSlot(kind === 'd' ? `${dayName(day)} ${DAY_NAMES[part] || '글'}` : HOLDER[kind] || '글', field('p', c.key, '글', '', '글 쓰기'));
}
// 화면에 없는 글 칸을 모두 다시 붙인다(초점은 있던 칸에만).
function restoreCells() {
  if (st.phase !== 'shown') return;
  const lost = root.querySelector('[data-rr-lost]'); if (lost) { lift(lost); lost.remove(); }
  for (const c of [...st.book.cells].sort((a, b) => a.ord - b.ord)) {
    if (c.box) { if (c.state === 'unsaved' && !c.row) addRow(c); continue; }
    if (c.state === 'open' && c.key.startsWith('d:') && !fieldEl(c.key)) { st.book.cells.delete(c); const spot = {...c}; edits.submit(st.book, textEdit(spot), {label:'글을 수정했어요.', cell:spot}); continue; } // 쓰던 채 날을 접었다 = 바깥 누르기
    const el = slotOf(c); if (el) mountCell(c, el);
  }
  for (const a of st.book.asks.values()) if (!a.box) {
    const i = st.report.asks.findIndex(x => x.title === a.ask.title), button = i >= 0 && root.querySelector(`[data-rr-answer="${i}"]`);
    if (button) mountAsk(a, button); else if (!a.busy) mountAsk(a, lostSlot(a.ask.title, '<span></span>'));
  }
  syncLocks();
}
// 지금 누를 수 없는 [저장]·[취소]·답 단추는 누를 수 없게 보인다(다시 만들기·위치 맞추기·그 덩어리 다시 쓰기 중).
const cellLocked = c => locked() || ((c.kind === 'h' || c.kind === 'b') && isWriting(c.id));
function syncLocks() {
  for (const c of mounted) {
    if (c.ask) { for (const b of c.form.querySelectorAll('button')) b.disabled = !!c.busy || locked(); continue; }
    if (c.state !== 'unsaved') continue;
    const off = cellLocked(c); c.box.readOnly = off; for (const b of c.row?.querySelectorAll('button') || []) b.disabled = off;
  }
}
// 그 자리에서 글만 바꾼 뒤 따라 바뀌는 것만 고친다(제목 후보 칩, '마무리' 표시, 달력 칸의 짧은 글).
function sync(key) {
  if (key === 'title') {
    root.querySelector('.rr-chips')?.remove();
    const sub = root.querySelector('[data-rr-sub]'); (sub?.nextElementSibling?.matches('.rr-unsaved') ? sub.nextElementSibling : sub)?.insertAdjacentHTML('afterend', chipsHtml(st.report));
  }
  if (key.startsWith('t:')) {
    const tag = root.querySelector(`[data-rr-theme="${CSS.escape(key.slice(2))}"] .rr-tag`);
    if (tag) { tag.classList.add('is-done'); tag.textContent = '마무리'; tag.closest('.rr-art').querySelector('[data-rr-more]')?.remove(); }
  }
  const day = /^d:(.{10}):[wt]$/.exec(key)?.[1];
  if (day) {
    const cell = root.querySelector(`[data-rr-day="${day}"] .rr-word`); if (cell) cell.textContent = st.report.days[day]?.w || '';
    fieldText(`d:${day}:w`); fieldText(`d:${day}:t`); syncStories();
  }
}
// ---- 덩어리 고치기: 고친 덩어리 통째를 t:<id>에 둔다. 메뉴·사진 고르기처럼 기다린 뒤에도 그때의 덩어리를 고친다(work). ----
const themeOf = id => st.report.themes.find(t => t.id === id);
function editTheme(book, id, work, label) {
  if (writing.has(`${book.id}:${id}`)) { notify('다시 쓰는 중이라 수정하지 않았어요.', {error:true}); return; }
  edits.submit(book, themeEdit(id, work, {create:shows(book) && !!themeOf(id)?.loose}), {label});
}
// 글 자리 키 → 지금 값. 문단 b:<id>:<차례>, 테마 제목 h:<id>.
function textOf(report, key) {
  if (key === 'title') return report.head;
  if (key === 'sub') return report.sub;
  const [kind, a, b] = key.split(':');
  if (kind === 'h') return report.themes.find(t => t.id === a)?.title || '';
  if (kind === 'b') return report.themes.find(t => t.id === a)?.body[Number(b)]?.text || '';
  return report.days[a]?.[b] || '';
}
const textValue = key => textOf(st.report, key);
const HOLDER = {title:'제목 짓기', sub:'부제 쓰기', h:'제목 쓰기', b:'문단 쓰기', w:'짧은 글 쓰기'};
const holderOf = key => HOLDER[key] || (key.startsWith('d:') ? HOLDER[key.split(':')[2]] : HOLDER[key.split(':')[0]]) || '';
const limitOf = c => (c.kind === 'h' ? 't:title' : c.kind === 'b' ? 'lead' : c.key);
// 글 자리를 눌렀다: 그 자리에 글 칸을 연다.
function editText(el) {
  if (locked() || el.querySelector('textarea')) return;
  const key = el.dataset.rrEdit, [kind, id, at] = key.split(':');
  if ((kind === 'h' || kind === 'b') && isWriting(id)) return;
  const add = kind === 'b' && at === 'new', was = add ? null : textValue(key);
  const c = {kind, id, at:add ? 0 : Number(at) || 0, key, was, text:was || '', state:'open', create:!!themeOf(id)?.loose, ord:edits.nextOrd()};
  if (add) el.closest('.rr-block').dataset.rrOrd = c.ord;
  c.caret = [c.text.length, c.text.length];
  st.book.cells.add(c); mountCell(c, el);
}
// Enter는 어느 칸에서나 줄바꿈(요청 4844번 — 폰에서도 줄을 바꿀 수 있게). 끝내기 = 바깥 누르기·Ctrl+Enter, Esc = 취소. 저장하지 못한 글은 [저장]·Ctrl+Enter로만 다시 보낸다.
function mountCell(c, el) {
  const box = document.createElement('textarea');
  box.className = 'rr-input'; box.rows = 1; box.dataset.autogrow = ''; box.value = c.text; box.maxLength = textMax(limitOf(c)); box.enterKeyHint = 'enter'; box.setAttribute('aria-label', el.getAttribute('aria-label'));
  Object.assign(c, {box, el, row:null}); mounted.add(c);
  box.addEventListener('blur', e => { if (c.box === box && c.state === 'open') endCell(c, true, noticePress(e.relatedTarget)); });
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Escape') { e.preventDefault(); endCell(c, false); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); endCell(c, true); } });
  el.classList.remove('is-empty'); el.removeAttribute('role'); el.replaceChildren(box); fitAll(el);
  if (c.state === 'unsaved') addRow(c);
  if (c.caret) { box.focus({preventScroll:c.state === 'unsaved'}); box.setSelectionRange(...c.caret); c.caret = null; }
}
function addRow(c) {
  c.box.classList.add('is-unsaved');
  const row = c.row = document.createElement('span'); row.className = 'rr-unsaved';
  row.innerHTML = '<span role="status">저장 안 됨</span><button type="button" class="row-act">저장</button><button type="button" class="row-act">취소</button>';
  const [ok, no] = row.querySelectorAll('button');
  ok.addEventListener('click', e => { e.stopPropagation(); endCell(c, true); }); no.addEventListener('click', e => { e.stopPropagation(); endCell(c, false); });
  c.el.after(row);
}
// 글 칸을 끝낸다. 글은 칸을 연 책(지금 보고 있는 책)에 저장된다: 다른 기간·다른 화면으로 가기 전에 commitOpen이 먼저 부른다.
function endCell(c, save, gate = null) {
  if (!c.box || (c.state === 'unsaved' && cellLocked(c))) return;
  const book = st.book, {box, el, row, kind, id} = c, was = kind === 'b' ? c.was || '' : textValue(c.key), value = save ? cleanText(limitOf(c), box.value) : was;
  const lost = !!el.closest('[data-rr-lost]'), block = el.closest('.rr-block'), fresh = kind === 'b' && c.was === null;
  mounted.delete(c); c.box = null; book.cells.delete(c); row?.remove(); box.remove();
  if (value === was) {
    if (fresh) block.remove(); else showText(el, c.key, was);
    redraw(); return; // 글 칸 때문에 두었던 빈 테마·달력 아래 칸도 걷는다
  }
  const spot = {kind, id, at:c.at, key:c.key, was:fresh ? null : was, text:value, create:c.create, ord:c.ord};
  const body = fresh ? themeOf(id).body : null; // 뒤에 쓴 새 문단이 먼저 저장돼 있으면 그 앞에 들어가니 덩어리를 다시 그린다
  const inPlace = !lost && !(kind === 'b' && !value) && !(fresh && edits.placeOf(book, id, c.ord, body) < body.length);
  if (inPlace) {
    showText(el, c.key, value);
    if (fresh) { // 새 문단은 맨 뒤에 붙는다: 칸에도 그 차례를 적는다
      const i = spot.at = themeOf(id).body.length;
      el.dataset.rrEdit = `b:${id}:${i}`; delete block.dataset.rrOrd; block.dataset.rrBlock = i; block.dataset.reorderId = `${id}:${i}`; block.insertAdjacentHTML('beforeend', more(`b:${id}:${i}`, '문단'));
    }
  }
  edits.submit(book, textEdit(spot), {label:value ? '글을 수정했어요.' : '글을 뺐어요.', cell:spot, inPlace, gate});
}
// 열어 둔 글 칸을 지금 저장한다(다른 기간·다른 화면으로 가기, 다시 만들기·다시 쓰기 앞).
function commitOpen(id = null) { for (const c of [...mounted]) if (c.state === 'open' && (!id || c.id === id)) endCell(c, true); }
// 글 칸에서 앞 알림의 단추([되돌리기] 등)로 곧장 갔다: 쓴 글은 저장하되 그 알림은 누름이 끝날 때까지 둔다. 그래야 누른 단추가 제 일을 한다. 돌려주는 약속 = 누름이 끝남.
function noticePress(target) {
  const box = target?.closest?.('.kptu-notice'); if (!box) return null;
  return new Promise(resolve => {
    const end = e => { if (e.type === 'focusout' && box.contains(e.relatedTarget)) return; window.removeEventListener('click', end); box.removeEventListener('focusout', end); resolve(); };
    window.addEventListener('click', end); box.addEventListener('focusout', end);
  });
}
function addText(id) {
  if (locked() || isWriting(id)) return;
  const art = root.querySelector(`[data-rr-theme="${CSS.escape(id)}"]`), th = themeOf(id);
  if (th.body.filter(x => x.t === 'text').length >= PARAS_MAX) { notify(`문단은 ${PARAS_MAX}개까지예요.`); return; }
  const open = [...art.querySelectorAll(`[data-rr-edit="b:${CSS.escape(id)}:new"]`)].find(el => !el.querySelector('textarea'));
  editText(open || newBlock(id));
}
function addTheme() {
  if (locked()) return;
  const id = newThemeId();
  edits.submit(st.book, themeEdit(id, th => th, {create:true}), {label:'테마를 추가했어요.'});
  const h = fieldEl(`h:${id}`); if (h) editText(h);
}
// ---- ⋯ 메뉴: 표지 사진 · 테마 · 문단/사진 ----
function openMenu(button) {
  if (locked()) return;
  const book = st.book, key = button.dataset.rrMenu, [kind, id, at] = key.split(':');
  if ((kind === 'h' || kind === 'b') && isWriting(id)) return;
  let items, run, row, label = button.getAttribute('aria-label').replace(/ 메뉴$/, '');
  if (key === 'p:hero') {
    const slot = root.querySelector('.rr-hero-ph'); row = button.closest('.rr-hero');
    items = [{id:'view', label:'크게 보기'}, {id:'other', label:'다른 사진'}, {id:'frame', label:'위치 맞추기'}, {id:'drop', label:'빼기', last:true}];
    run = a => { if (a === 'view') void viewPhoto(slot); else if (a === 'frame') adjust(slot, button, pos => saveHeroPos(book, pos)); else if (a === 'other') void pickPhoto(button, {key, apply:x => change(book, key, x, '사진을 다른 것으로 했어요.')}); else change(book, key, '', '사진을 뺐어요.'); };
  } else if (key.startsWith('p:d:')) { // 하루하루의 그날 사진(달력 칸의 대표 사진과 같은 것)
    const day = key.slice(4), slot = root.querySelector(`[data-rr-slot="${key}"]`); row = button.closest('.rr-story-pic');
    items = [{id:'view', label:'크게 보기'}, {id:'other', label:'다른 사진'}, {id:'frame', label:'위치 맞추기'}, {id:'drop', label:'빼기', last:true}];
    run = a => { if (a === 'view') void viewPhoto(slot); else if (a === 'frame') adjust(slot, button, pos => saveDayPos(book, day, pos)); else if (a === 'other') void pickPhoto(button, {key, apply:x => change(book, key, x, '사진을 다른 것으로 했어요.')}); else change(book, key, '', '사진을 뺐어요.'); };
  } else {
    const th = themeOf(id);
    if (kind === 'h') {
      row = button.closest('.rr-art-head');
      items = [{id:'edit', label:'제목 수정'}, {id:'ai', label:'다시 쓰기', popup:true}, {id:'drop', label:'테마 빼기', last:true}];
      run = a => {
        if (a === 'edit') { const h = fieldEl(`h:${id}`); editText(h); h.querySelector('textarea')?.focus(); }
        else if (a === 'ai') void rewrite(button, id);
        else if (a === 'drop') {
          if (!th.loose) { edits.submit(book, dropTheme(id), {label:'테마를 뺐어요.'}); return; }
          for (const c of [...book.cells]) if (c.id === id) { mounted.delete(c); c.box = null; book.cells.delete(c); } // 저장하지 못한 글만 든 테마: 빼기 = 그 글 취소
          redraw();
        }
      };
    } else {
      const n = Number(at), block = th.body[n], pic = block.t === 'photo', part = th.body.slice(0, n).filter(x => x.t === 'text').length;
      const is = b => JSON.stringify(b) === JSON.stringify(block), find = body => (is(body[n]) ? n : body.findIndex(is)); // 고르는 사이 바뀌어도 누른 그 덩어리
      row = button.closest('.rr-block');
      items = [...(pic ? [{id:'view', label:'크게 보기'}, {id:'other', label:'다른 사진'}, {id:'frame', label:'위치 맞추기'}] : [{id:'edit', label:'수정'}, {id:'ai', label:'다시 쓰기', popup:true}]), {id:'drop', label:'빼기', last:true}];
      run = a => {
        if (a === 'view') void viewPhoto(row.querySelector('[data-rr-photo]'));
        else if (a === 'other') void pickPhoto(button, {key, apply:x => editTheme(book, id, now => { const i = find(now.body); return i < 0 ? null : {...now, body:now.body.map((b, k) => (k === i ? {t:'photo', photo:x} : b))}; }, '사진을 다른 것으로 했어요.')});
        else if (a === 'frame') adjust(row.querySelector('[data-rr-photo]'), button, pos => editTheme(book, id, now => {
          const i = find(now.body); if (i < 0) return null;
          const {pos:_old, ...shot} = now.body[i].photo;
          return {...now, body:now.body.map((b, k) => (k === i ? {t:'photo', photo:{...shot, ...(pos ? {pos} : {})}} : b))};
        }, movedPhoto(pos)));
        else if (a === 'edit') { const p = row.querySelector('[data-rr-edit]'); editText(p); p.querySelector('textarea')?.focus(); }
        else if (a === 'ai') void rewrite(button, id, part);
        else if (a === 'drop') editTheme(book, id, now => { const i = find(now.body); return i < 0 ? null : {...now, body:now.body.filter((_, k) => k !== i)}; }, '뺐어요.');
      };
    }
  }
  void import('./row-menu.js').then(({openRowMenu}) => openRowMenu(button, {key, label, row, items, run}));
}
// ---- 차례: 끌기(PC 마우스·폰 꾹 눌러)와 Alt+↑↓만(기준표 D6). 테마는 머리 줄, 문단·사진은 덩어리를 잡는다(같은 테마 안에서). ----
function moveTheme(id, to) {
  if (locked() || isWriting(id) || themeOf(id)?.loose) return;
  const ids = st.report.themes.filter(t => !t.loose).map(t => t.id), from = ids.indexOf(id);
  if (from < 0 || to < 0 || to >= ids.length || to === from) return;
  edits.submit(st.book, themeTo(id, to), {label:'차례를 바꿨어요.'});
  fieldEl(`h:${id}`)?.focus({preventScroll:true});
}
function moveBlock(key, to) {
  if (locked()) return;
  const [id, at] = key.split(':'), th = themeOf(id), from = Number(at), block = th?.body[from];
  if (isWriting(id) || !block || to < 0 || to >= th.body.length || to === from) return;
  const is = b => JSON.stringify(b) === JSON.stringify(block);
  editTheme(st.book, id, now => { const i = is(now.body[from]) ? from : now.body.findIndex(is); return i < 0 ? null : {...now, body:movedTo(now.body, i, Math.min(to, now.body.length - 1))}; }, '차례를 바꿨어요.');
  root.querySelector(`[data-reorder-id="${CSS.escape(`${id}:${to}`)}"] :is([data-rr-edit], [data-rr-photo])`)?.focus({preventScroll:true});
}
mountReorder(root, {listSelector:'.rr-themes', itemSelector:'.rr-art-head', handleSelector:'.rr-art-head', altStep:true, escape:true, canDrag:id => !locked() && !isWriting(id),
  ghost:(el, id) => themeOf(id)?.title || '테마', onDrop:({id, index}) => moveTheme(id, index), onStep:(id, dir) => moveTheme(id, st.report.themes.findIndex(t => t.id === id) + dir)});
mountReorder(root, {listSelector:'.rr-art-body', itemSelector:'.rr-block[data-reorder-id]', whole:true, wholeExcept:'.rr-menu', altStep:true, escape:true, canDrag:id => !locked() && !isWriting(id.split(':')[0]),
  ghost:el => el.querySelector('p')?.textContent.slice(0, 20) || '사진',
  resolve:(x, y, el) => { // 같은 테마 안에서만
    const box = el.parentElement, r = box.getBoundingClientRect(); if (y < r.top - 40 || y > r.bottom + 40) return null;
    const items = [...box.querySelectorAll(':scope > .rr-block')].filter(b => b !== el), index = dropIndex(items.map(b => { const c = b.getBoundingClientRect(); return c.top + c.height / 2; }), y);
    return {listId:box.dataset.reorderList, index, before:items[index] || null, after:items.at(-1) || null};
  },
  onDrop:({id, index}) => moveBlock(id, index), onStep:(id, dir) => moveBlock(id, Number(id.split(':')[1]) + dir)});
// 덩어리(또는 문단 하나) 다시 쓰기: 한 줄 요청을 받아 서버가 다시 쓴다. 다 오기 전까지 지금 글은 흐리게 그대로 보이고 그 덩어리만 잠긴다.
async function rewrite(trigger, id, part = null) {
  const book = st.book, key = `${book.id}:${id}`;
  const {askText} = await import('./small-notice.js');
  const ask = (await askText(trigger, {text:'어떻게 바꿀까요?', placeholder:'예: 더 짧게', ok:'다시 쓰기', max:ASK_MAX}))?.trim();
  if (!ask || !shows(book) || locked() || writing.has(key)) return;
  commitOpen(id); // 열어 둔 수정 칸은 먼저 저장하고 그 글로 다시 쓴다
  const th = themeOf(id); if (!th) return;
  writing.add(key); redrawTheme(id);
  let onto = null, why = null;
  try { onto = await rewriteTheme(book.kind, book.from, th, {ask, part}, rt); } catch (error) { why = error; }
  writing.delete(key);
  if (shows(book)) redrawTheme(id);
  // 다른 기간을 보고 있어도 그 책의 그때 덩어리에 얹는다.
  if (onto) edits.submit(book, themeEdit(id, onto, {gone:'테마가 빠져 다시 쓴 글은 넣지 않았어요.'}), {label:'다시 썼어요.'});
  else notify(why?.message || '다시 쓰지 못했어요.', {error:true});
}
// 진행 그림의 줄·표시 빼기(요청 4878 "틀린거 삭제도"): 돌아보기 화면에서만 빠지고 원본 기록은 그대로. [다시 만들기]에도 빠진 채로.
function laneMenu(button) {
  if (locked()) return;
  const book = st.book, lane = st.report.lanes?.lanes.find(l => l.name === button.dataset.rrLane); if (!lane) return;
  const month = Number(period().from.slice(5, 7)), say = m => `${markLabel(m, month)} ${MARK_NAME[m.kind]}${m.plan ? ' 예정' : ''}`;
  const items = [...lane.marks.map((m, i) => ({id:`m${i}`, label:`${say(m)} 빼기`})), {id:'lane', label:'이 줄 빼기', last:true}];
  void import('./row-menu.js').then(({openRowMenu}) => openRowMenu(button, {key:`lane:${lane.name}`, label:lane.name, row:button.closest('.rr-lane'), items,
    run:id => { const m = id === 'lane' ? null : lane.marks[Number(id.slice(1))]; change(book, laneKey(lane.name, m), '', m ? `${say(m)} 표시를 뺐어요.` : `${lane.name} 줄을 뺐어요.`); }}));
}
// 먹은 것 사진의 메뉴
function photoMenu(slot) {
  if (locked()) return;
  const book = st.book, key = slot.dataset.rrSlot;
  void import('./row-menu.js').then(({openRowMenu}) => openRowMenu(slot, {key, label:'사진', row:slot, items:[{id:'view', label:'크게 보기'}, {id:'other', label:'다른 사진'}, {id:'drop', label:'빼기', last:true}],
    run:id => { if (id === 'view') void viewPhoto(slot); else if (id === 'other') void pickPhoto(slot, {key, apply:x => change(book, key, x, '사진을 다른 것으로 했어요.')}); else change(book, key, '', '사진을 뺐어요.'); }}));
}
// 사진 고르기: 그 자리의 날(대표 사진·먹은 것) 또는 기간 전체(표지·테마) 사진에서. 그날에 한 장뿐이면 기간 전체를 보인다. drop = 대표 사진 빼기 버튼.
async function pickPhoto(trigger, {key, apply, drop = null, extra = []}) {
  const p = period(), book = st.book, day = /^p:[df]:(\d{4}-\d{2}-\d{2})$/.exec(key)?.[1];
  let modal = document.getElementById('reviewPhotoModal');
  if (!modal) {
    document.body.insertAdjacentHTML('beforeend', '<div id="reviewPhotoModal" data-kptu-history-all="1" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="reviewPhotoTitle"><div class="modal-card medium-card"><div class="modal-head"><h2 id="reviewPhotoTitle">사진 선택</h2><button type="button" class="icon-btn" data-rrp-close data-close="reviewPhotoModal" aria-label="닫기">×</button></div><div class="rrp-grid" data-rrp-grid></div><button type="button" class="row-act" data-rrp-drop></button></div></div>');
    modal = document.getElementById('reviewPhotoModal');
  }
  const grid = modal.querySelector('[data-rrp-grid]'), off = modal.querySelector('[data-rrp-drop]'), a11y = window.KPTUA11y?.dialog;
  const close = () => { modal.classList.add('hidden'); modal.setAttribute('aria-hidden', 'true'); a11y?.deactivate(modal, {restoreFocus:true}); modal.onclick = null; };
  off.hidden = !drop; off.textContent = '대표 사진 빼기';
  grid.innerHTML = waitHtmlRows();
  modal.classList.remove('hidden'); modal.setAttribute('aria-hidden', 'false');
  a11y?.activate(modal, {trigger, initialFocus:modal.querySelector('[data-rrp-close]'), onRequestClose:close});
  modal.onclick = e => {
    if (e.target === modal || e.target.closest('[data-rrp-close]')) { close(); return; }
    if (!shows(book)) { close(); return; } // 고르는 사이 다른 기간으로 옮겼으면 넣지 않는다
    if (e.target.closest('[data-rrp-drop]')) { close(); void drop(); return; }
    const b = e.target.closest('[data-rrp-ref]'); if (!b) return;
    close(); void apply({ref:b.dataset.rrpRef, day:b.dataset.rrpDay, cap:b.dataset.rrpCap});
  };
  const read = await readReportPhotos(p, rt, today()).catch(() => null);
  if (modal.classList.contains('hidden')) return;
  if (!read) { grid.innerHTML = failHtml(); return; }
  const have = new Set(read.map(x => x.ref)), all = [...read, ...extra.filter(x => !have.has(x.ref))]; // extra = 펼친 날에 보이는 원드라이브 사진
  const near = all.filter(x => !day || x.day === day), list = sortPick(near.length > 1 || !day ? near : all, st.report.low);
  if (!list.length) { grid.innerHTML = emptyHtml('이 기간에 넣을 사진이 없어요'); return; }
  grid.replaceChildren(...list.map(x => { const b = document.createElement('button'); b.type = 'button'; b.className = 'icon-btn rrp-item'; b.dataset.rrpRef = x.ref; b.dataset.rrpDay = x.day; b.dataset.rrpCap = x.cap; b.setAttribute('aria-label', [dayName(x.day), x.cap].filter(Boolean).join(' ')); b.innerHTML = `<span class="rrp-pic"></span><span>${dayNo(x.day)}일</span>`; void element(x.ref, 'small', {retry:false}).then(el => el && b.firstChild.append(el)).catch(() => {}); return b; }));
}
function addPhoto(button, id) {
  if (locked() || isWriting(id)) return;
  const th = themeOf(id);
  if (th.body.filter(x => x.t === 'photo').length >= THEME_PHOTOS_MAX) { notify(`사진은 ${THEME_PHOTOS_MAX}장까지예요.`); return; }
  const book = st.book;
  void pickPhoto(button, {key:themeKey(id), apply:x => editTheme(book, id, now => ({...now, body:[...now.body, {t:'photo', photo:x}]}), '사진을 넣었어요.')});
}
function repPhoto(button, day) {
  if (locked()) return;
  const book = st.book, key = `p:d:${day}`;
  const extra = (st.day?.day === day ? st.day.full?.photos || [] : []).filter(x => !x.ref.startsWith('ph:'));
  void pickPhoto(button, {key, extra, apply:x => change(book, key, x, '대표 사진을 바꿨어요.'), drop:st.report.cover[day] ? () => change(book, key, '', '대표 사진을 뺐어요.') : null});
}

// 그날 작은 사진의 메뉴(우클릭·Shift+F10·꾹 누르기): 대표 사진으로 / 빼기. 저장·되돌리기는 [대표 사진 바꾸기]와 같은 고침 길.
function thumbMenu(slot, at) {
  if (locked()) return;
  const book = st.book, day = st.open, ref = slot.dataset.rrPhoto, key = `p:d:${day}`, mine = st.report.cover[day] === ref;
  const shot = st.day?.day === day ? st.day.full?.photos.find(p => p.ref === ref) : null; if (!shot) return;
  const phone = ref.startsWith('ph:'); // 폰 사진첩 사진은 다른 기기에서 안 보인다
  const done = () => root.querySelector(`.rr-strip [data-rr-photo="${CSS.escape(ref)}"]`)?.focus({preventScroll:true});
  void import('./row-menu.js').then(({openRowMenu}) => openRowMenu(slot, {key:`rep:${ref}`, label:'사진', at, row:slot, items:[mine ? {id:'unrep', label:'대표 사진 빼기'} : {id:'rep', label:'대표 사진으로', off:phone}],
    run:id => {
      if (!shows(book)) return;
      if (id === 'unrep') change(book, key, '', '대표 사진을 뺐어요.');
      else if (phone) { notify('폰에만 있는 사진은 대표로 정할 수 없어요.'); return; }
      else change(book, key, {ref, day, cap:shot.cap || ''}, '대표 사진을 바꿨어요.');
      done();
    }}));
}
void import('./row-menu.js').then(({bindRowMenuInput}) => bindRowMenuInput(root, {item:'.rr-strip button[data-rr-photo]', open:thumbMenu}));

// ---- 날짜 누르기 → 그날 돌아보기 ----
const cellOf = day => () => root.querySelector(`[data-rr-day="${day}"]`);
// 펼친 날 사진 줄 접기(그릴 때마다·창 크기가 바뀔 때).
function foldDay() { const panel = st.open && root.querySelector('[data-rr-day-panel]'); if (panel) foldStrip(panel, st.day?.all); }
const holdAt = (day, work) => holdRow(cellOf(day), root.querySelector('[data-rr-hold]'), work);
function toggleDay(day) {
  holdAt(day, () => {
    const old = root.querySelector('[data-rr-day-panel]'); if (old) { lift(old); old.remove(); }
    st.open = st.open === day ? '' : day;
    st.day = null;
    for (const b of root.querySelectorAll('[data-rr-day]')) b.setAttribute('aria-expanded', String(b.dataset.rrDay === st.open));
    if (st.open) insertAfterRow(root.querySelector('.rr-cal'), day, dayHtml());
    restoreCells();
  });
  if (st.open) loadDay(day);
}
// 자리(size)를 먼저 잡고, 다 받으면 안쪽만 한 번에 바꾼다. 늦게 오는 원드라이브·폰 사진은 사진 칸만 바꾼다. 그사이 다른 날을 눌렀거나 닫았으면 버린다.
const dayPhoto = (ref, label) => photo(ref, '', label);
function loadDay(day, {ask = false} = {}) {
  const data = st.day = {day, size:null, full:null}, run = st.run;
  const still = () => live(run) && st.open === day && st.day === data;
  const fill = () => {
    const body = root.querySelector(`[data-rr-day-panel="${day}"] [data-rr-day-body]`); if (!body) return;
    const pics = data.full && body.querySelector(':scope > [data-rr-day-photos]'), box = pics || body; // 새로 그릴 칸
    const had = keptPhotos(box), left = box.querySelector('.rr-strip')?.scrollLeft || 0;
    lift(box);
    holdAt(day, () => { box.innerHTML = !data.full ? dayBoneHtml(data.size) : pics ? dayPhotosHtml(data.full, st.report.cover[day], dayPhoto) : dayFullHtml(data.full, st.report.cover[day], dayPhoto); foldDay(); });
    mountPhotos(had);
    restoreCells();
    const strip = box.querySelector('.rr-strip'); if (strip && left) strip.scrollLeft = left;
  };
  const got = full => { if (!still()) return; data.full = full; fill(); };
  const job = openReviewDay(day, rt, {today:today(), alive:still, ask, onPhotos:got});
  void job.size.then(size => { if (!still() || data.full) return; data.size = size; fill(); }).catch(() => {});
  void job.full.then(got).catch(() => got({day, diary:null, photos:[], records:[], failed:['day']}));
}

// 답 칸도 책이 들고 있다(book.asks): 다시 그려도, 다른 기간에 다녀와도 쓰던 답이 남는다.
function askAnswer(button) {
  if (locked()) return;
  const ask = st.report.asks[Number(button.dataset.rrAnswer)], a = {ask, text:'', busy:false, told:'' /* 하루 기록에 이미 더한 글 */, caret:[0, 0], box:null};
  st.book.asks.set(ask.title, a); mountAsk(a, button);
}
function mountAsk(a, slot) {
  const {ask} = a, book = st.book, form = document.createElement('form');
  form.className = 'rr-answer-form';
  form.innerHTML = `<textarea class="rr-input" rows="2" data-autogrow maxlength="${ANSWER_MAX}" aria-label="${esc(ask.title)} 답"></textarea><span>${esc(`${dayName(ask.day)} 하루 기록에 더해져요`)}</span><button type="button" class="row-act" data-rr-answer-close>취소</button><button type="submit" class="row-act">저장</button>`;
  const box = form.firstChild; box.value = a.text;
  Object.assign(a, {box, form}); mounted.add(a);
  const close = () => { if (a.busy) return; book.asks.delete(ask.title); mounted.delete(a); a.box = null; paint(); };
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); close(); } });
  form.querySelector('[data-rr-answer-close]').addEventListener('click', close);
  form.addEventListener('submit', e => { e.preventDefault(); void sendAnswer(book, a); });
  slot.replaceWith(form); fitAll(form); syncLocks();
  if (a.caret) { box.focus(); box.setSelectionRange(...a.caret); a.caret = null; }
}
async function sendAnswer(book, a) {
  const {ask} = a, text = a.box.value.replace(/\s+/g, ' ').trim(); if (!text || a.busy || locked()) return;
  a.busy = true; syncLocks();
  try {
    if (a.told !== text) { await addAnswer(ask, text, rt); a.told = text; } // 보고서 저장만 실패했으면 [저장]을 다시 눌러도 하루 기록에 두 번 더하지 않는다
    const job = edits.submit(book, put(`a:${ask.title}`, text), {undo:false, tell:false, wait:true});
    if (await job.done !== 'saved') throw job.why;
    book.asks.delete(ask.title); mounted.delete(a); a.box = null;
    notify(`${dayName(ask.day)} 하루 기록에 더했어요.`);
  } catch (error) { a.busy = false; if (shows(book)) restoreCells(); notify(error?.message || '저장하지 못했어요.', {error:true}); } // 쓴 글은 그대로
}

async function openLine(key) {
  const line = st.day?.full?.records.find(r => r.key === key); if (!line) return;
  try { await (await import('./review-day-open.js')).openDayRecord(line.open, rt); }
  catch { notify('원래 기록을 열지 못했어요. 다시 눌러 주세요.', {error:true}); }
}

// ---- 상태 → 화면 ----
const live = run => run === st.run;
const period = () => (st.phase === 'shown' ? st.book.period : reviewPeriod(st.kind, st.from));
function paint() {
  adjusting?.cancel();
  lift(root);
  const p = period();
  if (st.phase === 'wait') { root.innerHTML = waitHtml(p); return; }
  if (st.phase === 'fail') { root.innerHTML = navHtml(p) + failHtml({retry:'data-rr-retry'}); return; }
  const human = humanNodes(st.book.note), had = keptPhotos(root), hold = root.querySelector('[data-rr-hold]')?.style.height || '';
  const side = root.querySelector('[data-rr-day-panel] .rr-strip')?.scrollLeft || 0; // 옆으로 밀어 둔 그날 사진 줄의 자리
  const on = root.contains(document.activeElement) && document.activeElement.closest('.rr-strip') ? document.activeElement.dataset.rrPhoto : ''; // 초점이 있던 그날 사진
  st.report = edits.shown(st.book);
  root.innerHTML = reportHtml(p, st.report, human);
  root.querySelector('[data-rr-hold]').style.height = hold;
  if (st.open) insertAfterRow(root.querySelector('.rr-cal'), st.open, dayHtml()); // 펼친 날은 다시 그려도 그대로(읽은 것 재사용)
  if (human.length) void import('./ed-render.mjs').then(({renderDoc}) => root.querySelector('[data-rr-mine-doc]')?.replaceChildren(renderDoc({v:'ed1', doc:{type:'doc', content:human}})));
  mountPhotos(had);
  restoreCells();
  const strip = side && root.querySelector('[data-rr-day-panel] .rr-strip'); if (strip) strip.scrollLeft = side;
  if (on) root.querySelector(`.rr-strip [data-rr-photo="${CSS.escape(on)}"]`)?.focus({preventScroll:true});
}
const status = text => { const el = root.querySelector('[data-rr-status]'); if (el) el.textContent = text; };
async function phoneOn() { // 폰 앱에서만 폰 사진첩 사진을 그린다(그리기 전에 안다 — 나중에 칸이 빠지지 않게)
  try { const p = await load.phone(); if (!p?.usable) return false; return !!(await p.hello())?.key; } catch { return false; }
}
// 기간 하나를 연다: 저장된 것이 있으면 그대로, 없으면 자리를 그린 뒤 만든다. 돌려주는 약속은 '첫 그림'까지만 기다린다.
async function show(kind, from) {
  const run = ++st.run;
  commitOpen(); // 쓰던 글은 보던 노트의 것이다: 기간이 바뀌기 전에 저장한다
  Object.assign(st, {kind, from});
  window.KPTURouter?.setPlace?.('review', {rp:placeOf(kind, from)});
  const againButton = root.querySelector('[data-rr-again]'); if (againButton && moving()) againButton.disabled = true;
  const busy = making(kind, from, rt);
  try {
    if (!busy) {
      const got = await openReport(kind, from, rt, async report => { if (live(run) && report.foods.some(f => f.ref.startsWith('ph:'))) st.phone = await phoneOn(); });
      if (!live(run)) return;
      if (got.report) { turn(got); return; }
    }
    commitOpen(); Object.assign(st, {book:null, report:null, phase:'wait'}); paint();
    void finish(busy || makeReport(kind, from, rt), run);
  } catch { if (live(run)) { commitOpen(); Object.assign(st, {book:null, report:null, phase:'fail'}); paint(); } }
}
// 읽은(만든) 노트의 책으로 화면을 바꾼다. 읽는 사이 보던 책에 연 글 칸은 그 책에 먼저 저장한다.
let lastBook = null;
function turn({note, report}) {
  if (st.book?.id !== note.id) commitOpen();
  const book = edits.open(period0(), note, report);
  if (book !== lastBook) Object.assign(st, {open:'', day:null});
  lastBook = book; Object.assign(st, {book, phase:'shown'}); paint();
}
const period0 = () => reviewPeriod(st.kind, st.from); // 가려는 기간
async function finish(flight, run) {
  try {
    const made = await flight;
    if (!live(run)) return;
    if (made.report.foods.some(f => f.ref.startsWith('ph:'))) st.phone = await phoneOn();
    if (!live(run)) return;
    turn(made);
    if (made.kept) status(made.kept);
  } catch (error) {
    if (!live(run)) return;
    if (st.phase === 'shown') { again(false); status(error?.message || '다시 만들지 못했어요.'); } else { st.phase = 'fail'; paint(); }
  }
}
function again(on) {
  for (const b of root.querySelectorAll('[data-rr-again],[data-rr-note],[data-rr-go]')) { if (on) { b.dataset.was = b.disabled ? '1' : ''; b.disabled = true; } else { b.disabled = b.dataset.was === '1'; delete b.dataset.was; } }
  status(on ? '다시 쓰는 중이에요' : ''); syncLocks();
}
function remake() {
  if (st.phase !== 'shown' || moving() || remaking(st.book) || anyWriting()) return;
  commitOpen(); // 쓰던 글의 저장이 끝난 뒤에 만든다(makeReport가 그 차례 뒤에 선다)
  const flight = makeReport(st.book.kind, st.book.from, rt);
  again(true); // 보던 보고서는 그대로 두고, 다 되면 한 번에 바꾼다
  void finish(flight, st.run);
}
// 위치를 맞추는 동안에는 그 밖의 누름을 받지 않는다(달 넘기기·글 수정·크게 보기).
root.addEventListener('click', event => { if (adjusting && !adjusting.box.contains(event.target)) { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
root.addEventListener('click', event => {
  const b = event.target.closest?.('button'); if (!b || b.disabled) return;
  if (b.dataset.rrDay) { toggleDay(b.dataset.rrDay); return; }
  if (b.hasAttribute('data-rr-day-close')) { const day = st.open; toggleDay(day); cellOf(day)()?.focus({preventScroll:true}); return; }
  if (b.hasAttribute('data-rr-more')) { if (st.day) { st.day.all = true; foldDay(); } return; }
  if (b.hasAttribute('data-rr-day-retry')) { loadDay(st.open, {ask:true}); return; }
  if (b.dataset.rrRep) { repPhoto(b, b.dataset.rrRep); return; }
  if (b.dataset.rrMenu) { openMenu(b); return; }
  if (b.dataset.rrPick !== undefined) { if (!locked()) change(st.book, 'title', st.report.titles[Number(b.dataset.rrPick)], '제목을 정했어요.'); return; }
  if (b.dataset.rrAddText) { addText(b.dataset.rrAddText); return; }
  if (b.dataset.rrAddPhoto) { addPhoto(b, b.dataset.rrAddPhoto); return; }
  if (b.hasAttribute('data-rr-add-theme')) { addTheme(); return; }
  if (b.dataset.rrGo) { window.scrollTo(0, 0); void show(st.kind, shiftReviewPeriod(st.kind, st.from, Number(b.dataset.rrGo)).from); return; }
  if (b.hasAttribute('data-rr-again')) { remake(); return; }
  if (b.hasAttribute('data-rr-note')) { void showReviewNote(st.book.id, rt); return; }
  if (b.hasAttribute('data-rr-retry')) { void show(st.kind, st.from); return; }
  if (b.dataset.rrUnit) {
    if (b.dataset.rrUnit === st.kind) return;
    const p = period0(), now = today();
    window.scrollTo(0, 0);
    // 주 → 달: 그 주가 오늘을 품으면 오늘의 달, 아니면 그 주 토요일의 달. 달 → 주: 오늘이 든 주, 지난 달이면 마지막 주.
    if (b.dataset.rrUnit === 'month') void show('month', reviewMonth(now >= p.from && now <= p.to ? now : p.to).from); else void show('week', weekForMonth(p, now).from);
    return;
  }
  if (b.dataset.rrPut) { const key = b.dataset.rrPut, book = st.book; if (!locked()) void pickPhoto(b, {key, apply:x => change(book, key, x, '사진을 넣었어요.')}); return; }
  if (b.dataset.rrAnswer) { askAnswer(b); return; }
  if (b.dataset.rrLane !== undefined) { laneMenu(b); return; }
  if (b.dataset.rrSlot?.startsWith('p:f:')) { photoMenu(b); return; }
  if (b.hasAttribute('data-rr-photo')) void viewPhoto(b); // 표지·테마·그날 사진 = 크게 보기(바꾸기·빼기는 ⋯)
});
// 그날 줄(원래 기록 열기): 누르거나 Enter.
root.addEventListener('click', event => { const el = event.target.closest?.('[data-rr-open]'); if (el && !String(getSelection?.() || '')) void openLine(el.dataset.rrOpen); });
root.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches?.('[data-rr-open]')) { event.preventDefault(); void openLine(event.target.dataset.rrOpen); } });
root.addEventListener('click', event => { const el = event.target.closest?.('[data-rr-edit]'); if (el && !String(getSelection?.() || '')) editText(el); }); // 글자를 긁어 고르는 중이면 수정하지 않는다
root.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches?.('[data-rr-edit]')) { event.preventDefault(); editText(event.target); } });

// 들어온 자리: 부르는 화면이 남긴 요청 → 주소(새로고침·뒤로가기) → 이번 주. 메뉴로 열면 요청도 주소의 기간도 없어 늘 이번 주다(전에 본 주·달을 기억해 열지 않는다).
function enter() {
  const want = takeReviewRequest(rt) || reviewPlace(window.KPTURouter?.place?.('review')?.rp) || {kind:'week', from:today()};
  return show(want.kind, reviewPeriod(want.kind, want.from > today() ? today() : want.from).from);
}
let first = true;
window.KPTURouter?.on?.('review', () => {
  if (first && window.KPTUViewLoader?.justLoaded?.('review')) { first = false; window.KPTURouter.setPlace('review', {rp:placeOf(st.kind, st.from)}); return; } // 모듈을 불러오며 막 그린 첫 들어오기
  first = false; void enter();
});
// 이 화면 안에서 메뉴 [돌아보기]를 또 누르면 기록 칸이 하나 는다. 뒤로가기로 앞 칸에 오면 그 칸의 기간을 다시 그린다(라우터가 자리를 다 고쳐 쓴 다음에 본다).
window.addEventListener('resize', foldDay);
// 다른 화면으로 간다: 쓰던 글은 저장하고 위치 맞추기는 그만둔다(숨은 화면에 남지 않게).
window.addEventListener('kptu:view-changed', event => { if (event.detail?.view === 'review') return; if (document.querySelector('#reviewView > .diary-viewer')) void import('./photo-strip.js').then(m => m.closePhotoStrip({fromBack:true, restore:false})); adjusting?.cancel(); commitOpen(); edits.leave(); });
window.addEventListener('popstate', () => setTimeout(() => {
  const at = window.KPTURouter?.current === 'review' ? reviewPlace(window.KPTURouter.place?.('review')?.rp) : null;
  if (at && placeOf(at.kind, at.from) !== placeOf(st.kind, st.from)) void show(at.kind, at.from);
}));
window.__KPTU_REVIEW_READY__ = enter();
