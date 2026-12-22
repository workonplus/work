// 돌아보기 보고서 화면(?view=review, 요청 4182·4878, 설계 docs/design/review-week-days.md, 눌러 본 모양 docs/design/prototypes/review-week-days/). #reviewView의 유일한 그리기 주인.
// 들어오는 길: 메뉴 [일정] › [돌아보기](늘 이번 주), 홈 '지난주·지난달 돌아보기' 줄, 노트 '돌아보기' 폴더의 노트(basket-notes.js openReportOf), 이 화면의 ‹ ›·[주|달]. 뒤로가기 한 번 = 들어온 자리.
// - 차례: 표지(사진·제목·부제) → 테마 기사 → 사진 달력(날짜를 누르면 그 줄 아래 그날 돌아보기) → 진행 그림·마디·먹은 것·경기·빠진 것. 주·월 같은 한 부품.
// - 저장된 보고서는 노트 읽기 한 번으로 통째로 그린다(사진 칸은 크기를 먼저 잡고 그림만 나중에 채움).
// - 처음 만드는 동안은 같은 차례의 자리를 잡아 두고, 다 받은 뒤 한 번에 바꾼다. 새로 쓰기는 [다시 만들기]와 덩어리의 [다시 쓰기…]뿐.
// - AI는 초안(제목 후보·테마 덩어리), 사람이 마무리: 글을 누르면 그 자리에서 쓰고(Enter = 줄바꿈) 바깥을 누르면 저장(Esc = 취소), 차례·빼기·사진은 ⋯.
//   손댄 덩어리는 '초안' → '마무리'가 되고 다시 만들어도 남는다.
// - 덩어리(문단)를 AI가 다시 쓰는 동안에는 그 덩어리만 잠근다(수정·끌기·빼기·다시 쓰기, 그리고 [다시 만들기]). 결과는 받은 순간의 덩어리에 얹는다.
// - 기다린 뒤에 화면·서버에 쓸 때는 기다리기 전에 잡아 둔 값으로 통째 덮지 않는다(늘 그때의 값을 다시 읽어 그 자리만).
// - 빠진 것 물음에 답을 쓰면 그날 하루 기록 끝에 한 줄로 더해진다.
// - 재료가 없는 칸은 그리지 않는다. AI를 못 썼으면 사진 달력과 진행 그림은 그대로 두고 글 자리에 까닭 한 줄.
import {failHtml, emptyHtml, waitHtml as waitHtmlRows} from './wait-state.js';
import {seoulDateKey, seoulClock} from './meeting-time.js';
import {fitAll} from './auto-grow.js';
import {mountReorder, dropIndex} from './reorder-drag.js';
import {notify, hideSmallNotices} from './small-notice.js';
import {reviewPeriod, reviewMonth, shiftReviewPeriod, weekForMonth, REVIEW_MINE} from './my-review-model.mjs';
import {openReport, makeReport, making, saveEdit, answerAsk, readReportPhotos, rewriteTheme} from './review-report-data.js';
import {openReviewDay} from './review-day-data.js';
import {dayPanelHtml, dayBoneHtml, dayFullHtml, dayPhotosHtml, foldStrip, dayTitle, insertAfterRow, holdRow} from './review-day-panel.js';
import {posAttr, watchFrame, placeFrame, openAdjust} from './review-photo-frame.js';
import {takeReviewRequest, showReviewNote, reviewPlace, placeOf} from './review-open.js';
import {applyEdits, ANSWER_MAX, ASK_MAX, PARAS_MAX, THEME_PHOTOS_MAX, calendarCells, cleanText, dayNo, dayName, gamesTitle, heroLabel, humanNodes, laneNow, lanesNote, markBox, markLabel, markShift, MARK_NAME, native, sortPick, refParts, textMax, themeKey, withEdit, xOf, laneKey} from './review-report-model.mjs';

const rt = window.KPTURuntime;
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
const st = {kind:'month', from:'', note:null, made:null /* 만든 값 + 고친 곳 */, report:null /* 화면에 보일 값 */, phase:'', run:0, phone:false,
  open:'' /* 펼친 날 */, day:null /* 펼친 날의 읽은 것 {day, size, full} */};
const writing = new Set(); // 다시 쓰는 중인 덩어리 '<노트 id>:<덩어리 id>' — 다른 기간에 다녀와도 남는다
const isWriting = id => writing.has(`${st.note?.id}:${id}`), anyWriting = () => [...writing].some(k => k.startsWith(`${st.note?.id}:`));

// ---- 그리기(글자만, 서버를 기다리지 않음) ----
const photo = (ref, cls, label, key = '', pos = null) => `<button type="button" class="icon-btn rr-ph${cls ? ` ${cls}` : ''}" data-rr-photo="${esc(ref)}" data-rr-big${key ? ` data-rr-slot="${key}"` : ''}${posAttr(pos)} aria-label="${esc(label || '사진')}"></button>`;
const edit = (key, label) => `data-rr-edit="${key}" tabindex="0" role="button" aria-label="${label} 수정"`; // 글 자리: 누르거나 Enter = 그 자리에서 수정
const field = (tag, key, label, value, holder, attr = '') => `<${tag} ${attr} ${edit(key, label)}${value ? '' : ' class="is-empty"'}>${esc(value || holder)}</${tag}>`;
const off = busy => (busy ? ' disabled' : '');
const more = (key, label, cls = '', busy = false) => `<button type="button" class="icon-btn rr-menu${cls}" data-rr-menu="${key}" aria-haspopup="menu" aria-label="${esc(label)} 메뉴"${off(busy)}><span class="more-dots" aria-hidden="true">⋯</span></button>`;
const putPhoto = key => (st.made?.edits[key] === '' ? `<button type="button" class="row-act rr-put" data-rr-put="${key}">사진 넣기</button>` : ''); // 사진을 뺀 자리에만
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
const themesHtml = r => `<div class="rr-themes" data-rr-themes>${!r.themes.length && r.message ? `<p class="rr-why-none" data-rr-why role="status">${esc(r.message)}</p>` : ''}${r.themes.map(themeHtml).join('')}<div class="rr-add"><button type="button" class="row-act" data-rr-add-theme>테마 추가</button></div></div>`;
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
  return `<section data-rr-calendar><h2>${week ? '날마다' : '한 달을 한눈에'}</h2>`
    + `<div class="rr-cal${week ? ' is-week' : ''}">${[...'일월화수목금토'].map(w => `<i aria-hidden="true">${w}</i>`).join('')}${'<span></span>'.repeat(week ? 0 : c.lead)}${cells}</div></section>`;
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
  return navHtml(period) + heroHtml(period, r) + `<div class="rr-body">${themesHtml(r)}${calendarHtml(r, period)}${lanesHtml(r, period)}${quotesHtml(r)}${foodsHtml(r)}${gamesHtml(r)}${asksHtml(r)}`
    + (human.length ? `<section data-rr-mine><h2>${REVIEW_MINE}</h2><div data-rr-mine-doc></div></section>` : '')
    + `<footer class="rr-foot"><span data-rr-made>${esc(madeText(r.made_at))}</span><span class="rr-status" data-rr-status role="status" aria-live="polite"></span>`
    + `<button type="button" class="row-act" data-rr-note>노트로 보기</button><button type="button" class="row-act" data-rr-again${off(anyWriting())}>다시 만들기</button></footer></div><div data-rr-hold aria-hidden="true"></div>`;
}
// 처음 만드는 동안의 자리: 최종 모양과 같은 차례(표지 → 테마 → 달력).
function waitHtml(period) {
  const week = period.kind === 'week', c = calendarCells(period, null, today()), line = w => `<i class="rr-bone" style="width:${w}%"></i>`;
  const cal = `<section><h2>${week ? '날마다' : '한 달을 한눈에'}</h2><div class="rr-cal${week ? ' is-week' : ''}">${[...'일월화수목금토'].map(w => `<i aria-hidden="true">${w}</i>`).join('')}${'<span></span>'.repeat(week ? 0 : c.lead)}${c.days.map(d => `<span class="rr-day${d.future ? ' is-next' : ''}"><b>${d.n}</b></span>`).join('')}</div></section>`;
  return navHtml(period) + `<div data-rr-wait aria-busy="true"><header class="rr-hero is-wait"><div class="rr-hero-text"><small>${esc(heroLabel(period, today() < period.to ? today() : period.to))}</small><h1 role="status">기록을 읽고 쓰는 중이에요</h1></div></header>`
    + `<div class="rr-body"><div class="rr-themes"><article class="rr-art"><h2>${line(62)}</h2><p>${line(96)}${line(90)}${line(58)}</p></article></div>${cal}</div></div>`;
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
    const framed = slot.matches('.rr-hero-ph, .rr-art-ph'); // 위치를 맞추는 칸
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
async function viewPhoto(slot) {
  // 넘기기: 그날 펼침 안 사진은 그날 것끼리, 나머지는 화면의 큰 사진끼리
  const strip = slot.closest('.rr-strip'), all = [...(strip || root).querySelectorAll('button[data-rr-photo]')].filter(b => !!b.closest('.rr-strip') === !!strip), at = all.indexOf(slot), refs = all.map(b => b.dataset.rrPhoto);
  const names = all.map(b => b.getAttribute('aria-label'));
  // 크게 보는 그림은 그 장을 펼칠 때 만든다(그날 사진이 많아도 원본을 한꺼번에 받지 않게).
  const [{openDocumentPhotoView}, mods] = await Promise.all([import('./photo-view.js'), Promise.all(refs.map(ref => moduleOf(ref)?.().catch(() => null)))]);
  const boxes = new Map(), box = i => boxes.get(i) || boxes.set(i, mods[i] ? elementOf(mods[i], refs[i], 'large') : document.createElement('span')).get(i);
  const item = i => ({file:{name:names[i]}, make:() => ({shown:names[i], box:box(i)})});
  openDocumentPhotoView({...item(Math.max(0, at)), trigger:slot, nav:refs.length > 1 ? {count:refs.length, index:at, item} : null});
}

// ---- 고치기 ----
let adjusting = null; // 사진 위치를 맞추는 중(그동안 다른 것은 움직이지 않는다)
const locked = () => st.phase !== 'shown' || !!adjusting || !!making(st.kind, st.from, rt); // 다시 쓰는 동안에는 고치지 않는다
function adjust(slot, button, save) {
  if (locked() || !slot?.isConnected) return;
  adjusting = openAdjust(slot, {save, done:() => { adjusting = null; if (button.isConnected) button.focus({preventScroll:true}); }});
  if (!adjusting) notify('사진을 불러온 뒤에 눌러 주세요.');
}
const movedPhoto = pos => (pos ? '사진 위치를 맞췄어요.' : '사진 위치를 처음으로 했어요.');
function saveHeroPos(pos) {
  const cur = st.report.hero, had = st.made.edits['p:hero']; if (!cur) return;
  // 사람이 고른 표지면 그 값에 자리를, AI가 고른 표지면 자리만(사진은 붙박지 않는다)
  const value = had?.day ? {ref:had.ref, day:had.day, cap:had.cap, ...(pos ? {pos} : {})} : pos ? {ref:cur.ref, pos} : null;
  void change('p:hero', value, movedPhoto(pos));
}
// 그 노트의 그 기간이 지금 화면에 보이는가. 기다린 뒤에는 이것으로 본다(다른 기간에 다녀와도 같은 노트면 화면에 반영).
const shows = (note, kind, from) => st.phase === 'shown' && st.note?.id === note.id && st.kind === kind && st.from === from;
// 덩어리 하나만 다시 그린다: 다른 덩어리·제목에 열어 둔 수정 칸과 초점은 그대로.
function redrawTheme(id) {
  st.report = applyEdits(st.made, period());
  const art = root.querySelector(`[data-rr-theme="${CSS.escape(id)}"]`), th = themeOf(id);
  if (!art || !th) { paint(); return; }
  if (adjusting && art.contains(adjusting.box)) adjusting.cancel();
  const had = keptPhotos(art);
  art.outerHTML = themeHtml(th);
  mountPhotos(had);
  restoreDrafts();
  const again = root.querySelector('[data-rr-again]'); if (again && !making(st.kind, st.from, rt)) again.disabled = anyWriting();
}
// 화면에 바로 반영하고 저장은 뒤에서. 실패하면 되돌려 그리고 알린다.
// el = 그 자리에서 글만 바꾼 칸: 화면을 다시 그리지 않는다(쓰고 나서 바로 누른 다른 단추의 첫 누름을 잃지 않게).
async function change(key, value, label, el = null, spot = null) {
  const note = st.note, kind = st.kind, from = st.from, before = st.made.edits[key], theme = key.startsWith('t:') ? key.slice(2) : '';
  const here = () => shows(note, kind, from);
  const set = (v, draw = true) => { st.made = withEdit(st.made, key, v, period()); st.report = applyEdits(st.made, period()); if (draw) { if (theme) redrawTheme(theme); else paint(); } };
  // 앞 일의 알림은 지금 내린다: 새 알림은 저장이 끝나야 떠서, 그사이 앞 [되돌리기]를 누르면 방금 한 것까지 옛 값으로 덮였다(Ctrl+Z 기록은 그대로).
  hideSmallNotices();
  set(value, !el);
  const mine = JSON.stringify(st.made.edits[key]); // 저장에 실패했을 때, 그 뒤에 같은 자리를 또 고쳤으면 되돌리지 않는다
  if (el) sync(key);
  const write = async v => { const got = await saveEdit(note, key, v, rt); if (here()) st.note = got.note; return got; };
  const undo = async () => {
    // 거절해도 되돌리기 기록은 남긴다(다시 쓰기가 끝난 뒤 누를 수 있게).
    if (theme && writing.has(`${note.id}:${theme}`)) { notify('다시 쓰는 중이라 되돌리지 않았어요.', {label, undo}); return {silent:true}; }
    if (here()) set(before ?? null);
    try { await write(before ?? null); return {status:'done'}; } catch { return false; }
  };
  const slot = `${note.id}:${key}`;
  let why = null;
  const saved = write(value).then(() => true, error => { why = error; return false; });
  lastSave.set(slot, saved);
  if (await saved) { notify(label, {label, undo}); return; }
  // 손으로 쓴 글(spot): 쓴 글이 든 칸을 다시 연다. 같은 덩어리를 그 뒤에 또 저장했고 그것이 됐으면 이 글도 함께 저장된 것.
  if (spot) {
    if (lastSave.get(slot) !== saved && await lastSave.get(slot)) return;
    keepDraft(note, key, spot, before, here());
  } else if (here() && JSON.stringify(st.made.edits[key]) === mine) {
    // 방금 더한 빈 테마의 제목을 쓰고 있으면 거두지 않는다(그 칸에서 저장하면 테마째 저장된다).
    const writingNew = theme && before === undefined && !value?.title && !value?.body?.length && root.querySelector(`[data-rr-theme="${CSS.escape(theme)}"] .rr-input`);
    if (!writingNew) set(before ?? null);
  }
  notify(why?.message || '저장하지 못했어요.', {error:true});
}
// ---- 저장하지 못한 글: 그 자리의 칸에 남겨 두고 [저장]·[취소]. 다시 그려도, 다른 기간에 다녀와도 남는다(화면 메모리만). ----
const lastSave = new Map(); // '<노트 id>:<자리 키>' → 마지막 저장의 성공 여부
const drafts = new Set(); // {note, key, kind, id, orig(저장돼 있는 글, 새 문단은 null), text, el, box}
// 자리 하나만 저장돼 있는 값으로 돌린다(다시 그리지 않아, 다른 곳에 열어 둔 칸·고친 것은 그대로).
function keepDraft(note, key, spot, before, shown) {
  const same = [...drafts].find(d => d.note === note.id && d.kind === spot.kind && d.id === spot.id && (spot.kind === 'b' ? d.orig === spot.text : d.key === spot.key));
  const put = v => { st.made = withEdit(st.made, key, v, period()); st.report = applyEdits(st.made, period()); };
  if (shown) {
    if (!key.startsWith('t:')) put(before ?? null);
    else {
      const th = themeOf(spot.id), i = th && spot.kind === 'b' ? th.body.findIndex(x => x.t === 'text' && x.text === spot.text) : -1;
      const next = !th ? null : spot.kind === 'h' ? (th.title === spot.text ? {title:spot.orig, body:th.body} : null)
        : i < 0 ? null : {title:th.title, body:spot.orig === null ? th.body.filter((_, k) => k !== i) : th.body.map((x, k) => (k === i ? {t:'text', text:spot.orig} : x))};
      if (next) {
        const old = applyEdits(withEdit(st.made, key, before ?? null, period()), period()).themes.find(t => t.id === spot.id);
        put(old && JSON.stringify([old.title, old.body]) === JSON.stringify([next.title, next.body]) ? before ?? null : next);
      }
    }
    unsync(key, spot);
  }
  if (same) { same.orig = spot.orig; return; } // 같은 자리에 더 나중에 쓴 글이 남아 있다
  drafts.add({...spot, note:note.id});
  restoreDrafts();
}
// sync로 따라 바꿨던 것을 저장돼 있는 값에 맞춘다.
function unsync(key, spot) {
  if (spot.kind === 'b' && spot.orig === null && spot.el?.isConnected) {
    const block = spot.el.closest('.rr-block');
    spot.el.dataset.rrEdit = `b:${spot.id}:new`; delete block.dataset.rrBlock; delete block.dataset.reorderId; block.querySelector('.rr-menu')?.remove();
  }
  if (!key.startsWith('t:')) { sync(key); return; }
  const art = root.querySelector(`[data-rr-theme="${CSS.escape(spot.id)}"]`), th = themeOf(spot.id), tag = art?.querySelector('.rr-tag');
  if (!tag || !th) return;
  tag.classList.toggle('is-done', !!th.done); tag.textContent = th.done ? '마무리' : '초안';
  if (th.more && !art.querySelector('[data-rr-more]')) art.querySelector('.rr-art-body').insertAdjacentHTML('beforeend', `<p class="rr-more" data-rr-more>${esc(th.more)}</p>`);
}
function newBlock(id) {
  const body = root.querySelector(`[data-rr-theme="${CSS.escape(id)}"] .rr-art-body`); if (!body) return null;
  body.querySelector(':scope > [data-wait-empty]')?.remove();
  body.insertAdjacentHTML('beforeend', `<div class="rr-block">${field('p', `b:${id}:new`, '문단', '', '문단 쓰기')}</div>`);
  return body.lastElementChild.firstElementChild;
}
// 다시 그린 뒤 남겨 둔 글의 칸을 다시 연다(초점은 옮기지 않는다).
function restoreDrafts() {
  if (st.phase !== 'shown' || !st.note) return;
  for (const d of drafts) {
    if (d.note !== st.note.id || d.box?.isConnected) continue;
    let el = null;
    if (d.kind === 'b') { // 문단은 차례가 아니라 저장돼 있는 글로 찾는다. 그 문단이 바뀌었거나 빠졌으면 새 문단 칸으로.
      const th = themeOf(d.id); if (!th || isWriting(d.id)) continue;
      const i = d.orig === null ? -1 : th.body.findIndex(x => x.t === 'text' && x.text === d.orig);
      if (i >= 0) el = root.querySelector(`[data-rr-edit="b:${CSS.escape(d.id)}:${i}"]`);
      else { d.orig = null; el = d.el?.isConnected && d.el.dataset.rrEdit.endsWith(':new') && !d.el.querySelector('textarea') ? d.el : newBlock(d.id); }
    } else if (!(d.kind === 'h' && isWriting(d.id))) el = root.querySelector(`[data-rr-edit="${CSS.escape(d.key)}"]`);
    if (el) editText(el, d);
  }
}
// 그 자리에서 글만 바꾼 뒤 따라 바뀌는 것만 고친다(제목 후보 칩, '마무리' 표시, 달력 칸의 짧은 글, 더한 테마의 첫 저장).
function sync(key) {
  if (key === 'title') {
    root.querySelector('.rr-chips')?.remove();
    root.querySelector('[data-rr-sub]')?.insertAdjacentHTML('afterend', chipsHtml(st.report));
  }
  if (key.startsWith('t:')) {
    const tag = root.querySelector(`[data-rr-theme="${CSS.escape(key.slice(2))}"] .rr-tag`);
    if (tag) { tag.classList.add('is-done'); tag.textContent = '마무리'; tag.closest('.rr-art').querySelector('[data-rr-more]')?.remove(); }
  }
  const day = /^d:(.{10}):w$/.exec(key)?.[1];
  if (day) { const cell = root.querySelector(`[data-rr-day="${day}"] .rr-word`); if (cell) cell.textContent = st.report.days[day]?.w || ''; }
}
// ---- 덩어리 고치기: 고친 덩어리 통째를 t:<id>에 둔다 ----
const themeOf = id => st.report.themes.find(t => t.id === id);
const saveTheme = (id, next, label, el = null, spot = null) => change(themeKey(id), {title:next.title, body:next.body}, label, el, spot);
// 메뉴·사진 고르기처럼 기다린 뒤에 고칠 때: 열 때 잡아 둔 덩어리가 아니라 지금 덩어리를 고친다.
function editTheme(id, work, label) {
  const th = themeOf(id); if (!th || isWriting(id)) return;
  const next = work(th); if (next) void saveTheme(id, next, label);
}
const newId = () => `u-${Math.random().toString(36).slice(2, 10)}`;
// 차례·빼기: 지금 보이는 덩어리 차례와 뺀 덩어리를 함께 적는다.
const saveOrder = (order, drop, label) => change('t-order', {order, drop}, label);
const dropped = () => st.made.edits['t-order']?.drop || [];
// 글 자리 키 → 지금 값. 문단 b:<id>:<차례>, 테마 제목 h:<id>.
function textValue(key) {
  if (key === 'title') return st.report.head;
  if (key === 'sub') return st.report.sub;
  const [kind, a, b] = key.split(':');
  if (kind === 'h') return themeOf(a)?.title || '';
  if (kind === 'b') return themeOf(a)?.body[Number(b)]?.text || '';
  return st.report.days[a]?.[b] || '';
}
const HOLDER = {title:'제목 짓기', sub:'부제 쓰기', h:'제목 쓰기', b:'문단 쓰기', w:'짧은 글 쓰기'};
const holderOf = key => HOLDER[key] || (key.startsWith('d:') ? HOLDER[key.split(':')[2]] : HOLDER[key.split(':')[0]]) || '';
// Enter는 어느 칸에서나 줄바꿈(요청 4844번 — 폰에서도 줄을 바꿀 수 있게). 끝내기 = 바깥 누르기·Ctrl+Enter, Esc = 취소.
function editText(el, draft = null) {
  if (locked() || el.querySelector('textarea')) return;
  const key = el.dataset.rrEdit, [kind, id, at] = key.split(':');
  if ((kind === 'h' || kind === 'b') && isWriting(id)) return;
  const add = kind === 'b' && at === 'new', was = add ? '' : textValue(key);
  const limit = kind === 'h' ? 't:title' : kind === 'b' ? 'lead' : key;
  const box = document.createElement('textarea');
  box.className = 'rr-input'; box.rows = 1; box.dataset.autogrow = ''; box.value = draft ? draft.text : was; box.maxLength = textMax(limit); box.enterKeyHint = 'enter'; box.setAttribute('aria-label', el.getAttribute('aria-label'));
  let done = false, row = null;
  const show = value => { box.remove(); el.textContent = value || holderOf(key); el.setAttribute('role', 'button'); el.classList.toggle('is-empty', !value); };
  const end = save => {
    if (done || (draft && locked())) return; done = true;
    const value = save ? cleanText(limit, box.value) : was;
    if (draft) { drafts.delete(draft); row.remove(); }
    const spot = {key:el.dataset.rrEdit, kind, id, orig:add ? null : was, text:value, el};
    if (value === was) { if (add) el.closest('.rr-block').remove(); else show(was); return; }
    const label = value ? '글을 수정했어요.' : '글을 뺐어요.';
    if (kind === 'h' || kind === 'b') {
      const th = themeOf(id), i = add ? th.body.length : Number(at);
      if (kind === 'h') { show(value); void saveTheme(id, {...th, title:value}, label, el, spot); return; }
      if (value) {
        const body = add ? [...th.body, {t:'text', text:value}] : th.body.map((x, k) => (k === i ? {t:'text', text:value} : x));
        show(value);
        if (add) { el.dataset.rrEdit = `b:${id}:${i}`; const block = el.closest('.rr-block'); block.dataset.rrBlock = i; block.dataset.reorderId = `${id}:${i}`; block.insertAdjacentHTML('beforeend', more(`b:${id}:${i}`, '문단')); }
        spot.key = el.dataset.rrEdit; void saveTheme(id, {...th, body}, label, el, spot); return;
      }
      void saveTheme(id, {...th, body:th.body.filter((_, k) => k !== i)}, label); return; // 문단이 빠지면 다시 그린다
    }
    show(value);
    void change(key, value, label, el, spot);
  };
  if (!draft) box.addEventListener('blur', () => end(true)); // 저장하지 못한 글은 [저장]·Ctrl+Enter로만 다시 보낸다(다시 그릴 때 저절로 나가지 않게)
  else box.addEventListener('input', () => { draft.text = box.value; });
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Escape') { e.preventDefault(); end(false); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); end(true); } });
  el.classList.remove('is-empty'); el.removeAttribute('role'); el.replaceChildren(box); fitAll(el);
  if (!draft) { box.focus(); box.setSelectionRange(was.length, was.length); return; }
  draft.box = box; draft.el = el; box.classList.add('is-unsaved');
  row = document.createElement('span'); row.className = 'rr-unsaved';
  row.innerHTML = '<span role="status">저장 안 됨</span><button type="button" class="row-act">저장</button><button type="button" class="row-act">취소</button>';
  const [ok, no] = row.querySelectorAll('button');
  ok.addEventListener('click', e => { e.stopPropagation(); end(true); }); no.addEventListener('click', e => { e.stopPropagation(); end(false); });
  el.after(row);
}
function addText(id) {
  if (locked() || isWriting(id)) return;
  const art = root.querySelector(`[data-rr-theme="${CSS.escape(id)}"]`), th = themeOf(id);
  if (th.body.filter(x => x.t === 'text').length >= PARAS_MAX) { notify(`문단은 ${PARAS_MAX}개까지예요.`); return; }
  const open = [...art.querySelectorAll(`[data-rr-edit="b:${CSS.escape(id)}:new"]`)].find(el => !el.nextElementSibling?.matches('.rr-unsaved'));
  editText(open || newBlock(id));
}
function addTheme() {
  if (locked()) return;
  const id = newId();
  void saveTheme(id, {title:'', body:[]}, '테마를 추가했어요.');
  const h = root.querySelector(`[data-rr-edit="h:${id}"]`); if (h) editText(h);
}
// ---- ⋯ 메뉴: 표지 사진 · 테마 · 문단/사진 ----
function openMenu(button) {
  if (locked()) return;
  const key = button.dataset.rrMenu, [kind, id, at] = key.split(':');
  if ((kind === 'h' || kind === 'b') && isWriting(id)) return;
  let items, run, row, label = button.getAttribute('aria-label').replace(/ 메뉴$/, '');
  if (key === 'p:hero') {
    const slot = root.querySelector('.rr-hero-ph'); row = button.closest('.rr-hero');
    items = [{id:'view', label:'크게 보기'}, {id:'other', label:'다른 사진'}, {id:'frame', label:'위치 맞추기'}, {id:'drop', label:'빼기', last:true}];
    run = a => { if (a === 'view') void viewPhoto(slot); else if (a === 'frame') adjust(slot, button, saveHeroPos); else if (a === 'other') void pickPhoto(button, {key, apply:x => change(key, x, '사진을 다른 것으로 했어요.')}); else void change(key, '', '사진을 뺐어요.'); };
  } else {
    const list = st.report.themes, i = list.findIndex(t => t.id === id), th = list[i];
    if (kind === 'h') {
      row = button.closest('.rr-art-head');
      items = [{id:'edit', label:'제목 수정'}, {id:'ai', label:'다시 쓰기', popup:true}, {id:'drop', label:'테마 빼기', last:true}];
      run = a => {
        if (a === 'edit') { const h = root.querySelector(`[data-rr-edit="h:${CSS.escape(id)}"]`); editText(h); h.querySelector('textarea')?.focus(); }
        else if (a === 'ai') void rewrite(button, id);
        else if (a === 'drop') void saveOrder(list.map(t => t.id).filter(x => x !== id), [...dropped(), id], '테마를 뺐어요.');
      };
    } else {
      const n = Number(at), block = th.body[n], pic = block.t === 'photo', part = th.body.slice(0, n).filter(x => x.t === 'text').length;
      const is = b => JSON.stringify(b) === JSON.stringify(block), find = body => (is(body[n]) ? n : body.findIndex(is)); // 고르는 사이 바뀌어도 누른 그 덩어리
      row = button.closest('.rr-block');
      items = [...(pic ? [{id:'view', label:'크게 보기'}, {id:'other', label:'다른 사진'}, {id:'frame', label:'위치 맞추기'}] : [{id:'edit', label:'수정'}, {id:'ai', label:'다시 쓰기', popup:true}]), {id:'drop', label:'빼기', last:true}];
      run = a => {
        if (a === 'view') void viewPhoto(row.querySelector('[data-rr-photo]'));
        else if (a === 'other') void pickPhoto(button, {key, apply:x => editTheme(id, now => { const i = find(now.body); return i < 0 ? null : {...now, body:now.body.map((b, k) => (k === i ? {t:'photo', photo:x} : b))}; }, '사진을 다른 것으로 했어요.')});
        else if (a === 'frame') adjust(row.querySelector('[data-rr-photo]'), button, pos => editTheme(id, now => {
          const i = find(now.body); if (i < 0) return null;
          const {pos:_old, ...shot} = now.body[i].photo;
          return {...now, body:now.body.map((b, k) => (k === i ? {t:'photo', photo:{...shot, ...(pos ? {pos} : {})}} : b))};
        }, movedPhoto(pos)));
        else if (a === 'edit') { const p = row.querySelector('[data-rr-edit]'); editText(p); p.querySelector('textarea')?.focus(); }
        else if (a === 'ai') void rewrite(button, id, part);
        else if (a === 'drop') editTheme(id, now => { const i = find(now.body); return i < 0 ? null : {...now, body:now.body.filter((_, k) => k !== i)}; }, '뺐어요.');
      };
    }
  }
  void import('./row-menu.js').then(({openRowMenu}) => openRowMenu(button, {key, label, row, items, run}));
}
// ---- 차례: 끌기(PC 마우스·폰 꾹 눌러)와 Alt+↑↓만(기준표 D6). 테마는 머리 줄, 문단·사진은 덩어리를 잡는다(같은 테마 안에서). ----
const movedTo = (list, from, to) => { const next = [...list], [x] = next.splice(from, 1); next.splice(to, 0, x); return next; };
function moveTheme(id, to) {
  if (locked() || isWriting(id)) return;
  const ids = st.report.themes.map(t => t.id), from = ids.indexOf(id);
  if (from < 0 || to < 0 || to >= ids.length || to === from) return;
  void saveOrder(movedTo(ids, from, to), dropped(), '차례를 바꿨어요.');
  root.querySelector(`[data-rr-edit="h:${CSS.escape(id)}"]`)?.focus({preventScroll:true});
}
function moveBlock(key, to) {
  if (locked()) return;
  const [id, at] = key.split(':'), th = themeOf(id), from = Number(at);
  if (isWriting(id) || !th?.body[from] || to < 0 || to >= th.body.length || to === from) return;
  void saveTheme(id, {...th, body:movedTo(th.body, from, to)}, '차례를 바꿨어요.');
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
  const note = st.note, kind = st.kind, from = st.from, key = `${note.id}:${id}`;
  const {askText} = await import('./small-notice.js');
  const ask = (await askText(trigger, {text:'어떻게 바꿀까요?', placeholder:'예: 더 짧게', ok:'다시 쓰기', max:ASK_MAX}))?.trim();
  if (!ask || !shows(note, kind, from) || locked() || writing.has(key)) return;
  root.querySelector(`[data-rr-theme="${CSS.escape(id)}"] .rr-input`)?.blur(); // 열어 둔 수정 칸은 먼저 저장하고 그 글로 다시 쓴다
  const th = themeOf(id); if (!th) return;
  writing.add(key); redrawTheme(id);
  const gone = '테마가 빠져 다시 쓴 글은 넣지 않았어요.';
  try {
    const onto = await rewriteTheme(kind, from, th, {ask, part}, rt);
    if (shows(note, kind, from)) {
      writing.delete(key);
      const now = themeOf(id);
      if (!now) { paint(); notify(gone); return; }
      await saveTheme(id, onto(now), '다시 썼어요.');
      return;
    }
    // 다른 기간을 보고 있다: 그 기간 노트의 지금 덩어리에 얹어 저장한다(저장이 끝날 때까지 잠가 둔다).
    const got = await saveEdit(note, themeKey(id), report => { const now = applyEdits(report, reviewPeriod(kind, from)).themes.find(t => t.id === id); if (!now) return undefined; const next = onto(now); return {title:next.title, body:next.body}; }, rt);
    writing.delete(key);
    notify(got.skipped ? gone : '다시 썼어요.');
    if (st.kind === kind && st.from === from) void show(kind, from); // 그사이 돌아왔으면 새로 읽어 보인다
  } catch (error) {
    writing.delete(key);
    if (shows(note, kind, from)) redrawTheme(id);
    notify(error?.message || '다시 쓰지 못했어요.', {error:true});
  }
}
// 진행 그림의 줄·표시 빼기(요청 4878 "틀린거 삭제도"): 돌아보기 화면에서만 빠지고 원본 기록은 그대로. [다시 만들기]에도 빠진 채로.
function laneMenu(button) {
  if (locked()) return;
  const lane = st.report.lanes?.lanes.find(l => l.name === button.dataset.rrLane); if (!lane) return;
  const month = Number(period().from.slice(5, 7)), say = m => `${markLabel(m, month)} ${MARK_NAME[m.kind]}${m.plan ? ' 예정' : ''}`;
  const items = [...lane.marks.map((m, i) => ({id:`m${i}`, label:`${say(m)} 빼기`})), {id:'lane', label:'이 줄 빼기', last:true}];
  void import('./row-menu.js').then(({openRowMenu}) => openRowMenu(button, {key:`lane:${lane.name}`, label:lane.name, row:button.closest('.rr-lane'), items,
    run:id => { const m = id === 'lane' ? null : lane.marks[Number(id.slice(1))]; void change(laneKey(lane.name, m), '', m ? `${say(m)} 표시를 뺐어요.` : `${lane.name} 줄을 뺐어요.`); }}));
}
// 먹은 것 사진의 메뉴
function photoMenu(slot) {
  if (locked()) return;
  const key = slot.dataset.rrSlot;
  void import('./row-menu.js').then(({openRowMenu}) => openRowMenu(slot, {key, label:'사진', row:slot, items:[{id:'view', label:'크게 보기'}, {id:'other', label:'다른 사진'}, {id:'drop', label:'빼기', last:true}],
    run:id => { if (id === 'view') void viewPhoto(slot); else if (id === 'other') void pickPhoto(slot, {key, apply:x => change(key, x, '사진을 다른 것으로 했어요.')}); else void change(key, '', '사진을 뺐어요.'); }}));
}
// 사진 고르기: 그 자리의 날(대표 사진·먹은 것) 또는 기간 전체(표지·테마) 사진에서. 그날에 한 장뿐이면 기간 전체를 보인다. drop = 대표 사진 빼기 버튼.
async function pickPhoto(trigger, {key, apply, drop = null, extra = []}) {
  const p = period(), note = st.note, day = /^p:[df]:(\d{4}-\d{2}-\d{2})$/.exec(key)?.[1];
  let modal = document.getElementById('reviewPhotoModal');
  if (!modal) {
    document.body.insertAdjacentHTML('beforeend', '<div id="reviewPhotoModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="reviewPhotoTitle"><div class="modal-card medium-card"><div class="modal-head"><h2 id="reviewPhotoTitle">사진 선택</h2><button type="button" class="icon-btn" data-rrp-close aria-label="닫기">×</button></div><div class="rrp-grid" data-rrp-grid></div><button type="button" class="row-act" data-rrp-drop></button></div></div>');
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
    if (st.note?.id !== note.id) { close(); return; } // 고르는 사이 다른 기간으로 옮겼으면 넣지 않는다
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
  void pickPhoto(button, {key:themeKey(id), apply:x => editTheme(id, now => ({...now, body:[...now.body, {t:'photo', photo:x}]}), '사진을 넣었어요.')});
}
function repPhoto(button, day) {
  if (locked()) return;
  const key = `p:d:${day}`;
  const extra = (st.day?.day === day ? st.day.full?.photos || [] : []).filter(x => !x.ref.startsWith('ph:'));
  void pickPhoto(button, {key, extra, apply:x => change(key, x, '대표 사진을 바꿨어요.'), drop:st.report.cover[day] ? () => change(key, '', '대표 사진을 뺐어요.') : null});
}

// ---- 날짜 누르기 → 그날 돌아보기 ----
const cellOf = day => () => root.querySelector(`[data-rr-day="${day}"]`);
// 펼친 날 사진 줄 접기(그릴 때마다·창 크기가 바뀔 때).
function foldDay() { const panel = st.open && root.querySelector('[data-rr-day-panel]'); if (panel) foldStrip(panel, st.day?.all); }
const holdAt = (day, work) => holdRow(cellOf(day), root.querySelector('[data-rr-hold]'), work);
function toggleDay(day) {
  holdAt(day, () => {
    root.querySelector('[data-rr-day-panel]')?.remove();
    st.open = st.open === day ? '' : day;
    st.day = null;
    for (const b of root.querySelectorAll('[data-rr-day]')) b.setAttribute('aria-expanded', String(b.dataset.rrDay === st.open));
    if (st.open) insertAfterRow(root.querySelector('.rr-cal'), day, dayHtml());
  });
  restoreDrafts();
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
    holdAt(day, () => { box.innerHTML = !data.full ? dayBoneHtml(data.size) : pics ? dayPhotosHtml(data.full, st.report.cover[day], dayPhoto) : dayFullHtml(data.full, st.report.cover[day], dayPhoto); foldDay(); });
    mountPhotos(had);
    restoreDrafts();
    const strip = box.querySelector('.rr-strip'); if (strip && left) strip.scrollLeft = left;
  };
  const got = full => { if (!still()) return; data.full = full; fill(); };
  const job = openReviewDay(day, rt, {today:today(), alive:still, ask, onPhotos:got});
  void job.size.then(size => { if (!still() || data.full) return; data.size = size; fill(); }).catch(() => {});
  void job.full.then(got).catch(() => got({day, diary:null, photos:[], records:[], failed:['day']}));
}

function askAnswer(button) {
  if (locked()) return;
  const ask = st.report.asks[Number(button.dataset.rrAnswer)], form = document.createElement('form');
  form.className = 'rr-answer-form';
  form.innerHTML = `<textarea class="rr-input" rows="2" data-autogrow maxlength="${ANSWER_MAX}" aria-label="${esc(ask.title)} 답"></textarea><span>${esc(`${dayName(ask.day)} 하루 기록에 더해져요`)}</span><button type="button" class="row-act" data-rr-answer-close>취소</button><button type="submit" class="row-act">저장</button>`;
  const box = form.firstChild;
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); paint(); } });
  form.querySelector('[data-rr-answer-close]').addEventListener('click', () => paint());
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const text = box.value.replace(/\s+/g, ' ').trim(), note = st.note, kind = st.kind, from = st.from; if (!text || form.dataset.busy) return;
    form.dataset.busy = '1'; for (const b of form.querySelectorAll('button')) b.disabled = true;
    try {
      const got = await answerAsk(note, ask, text, rt), k = `a:${ask.title}`;
      if (shows(note, kind, from)) { // 저장을 기다리는 사이 고친 다른 곳을 덮지 않게 답 자리만 반영한다
        st.note = got.note; st.made = withEdit(st.made, k, got.report.edits[k], period()); st.report = applyEdits(st.made, period());
        if (form.isConnected) form.outerHTML = `<p class="rr-answer">${esc(got.report.edits[k])}</p>`; else paint();
      }
      notify(`${dayName(ask.day)} 하루 기록에 더했어요.`); }
    catch (error) { delete form.dataset.busy; for (const b of form.querySelectorAll('button')) b.disabled = false; notify(error?.message || '저장하지 못했어요.', {error:true}); } // 쓴 글은 그대로
  });
  button.replaceWith(form); box.focus();
}

// ---- 상태 → 화면 ----
const live = run => run === st.run;
const period = () => reviewPeriod(st.kind, st.from);
function paint() {
  adjusting?.cancel();
  const p = period();
  if (st.phase === 'wait') { root.innerHTML = waitHtml(p); return; }
  if (st.phase === 'fail') { root.innerHTML = navHtml(p) + failHtml({retry:'data-rr-retry'}); return; }
  const human = humanNodes(st.note), had = keptPhotos(root), hold = root.querySelector('[data-rr-hold]')?.style.height || '';
  st.report = applyEdits(st.made, p);
  root.innerHTML = reportHtml(p, st.report, human);
  root.querySelector('[data-rr-hold]').style.height = hold;
  if (st.open) insertAfterRow(root.querySelector('.rr-cal'), st.open, dayHtml()); // 펼친 날은 다시 그려도 그대로(읽은 것 재사용)
  if (human.length) void import('./ed-render.mjs').then(({renderDoc}) => root.querySelector('[data-rr-mine-doc]')?.replaceChildren(renderDoc({v:'ed1', doc:{type:'doc', content:human}})));
  mountPhotos(had);
  restoreDrafts();
}
const status = text => { const el = root.querySelector('[data-rr-status]'); if (el) el.textContent = text; };
async function phoneOn() { // 폰 앱에서만 폰 사진첩 사진을 그린다(그리기 전에 안다 — 나중에 칸이 빠지지 않게)
  try { const p = await load.phone(); if (!p?.usable) return false; return !!(await p.hello())?.key; } catch { return false; }
}
// 기간 하나를 연다: 저장된 것이 있으면 그대로, 없으면 자리를 그린 뒤 만든다. 돌려주는 약속은 '첫 그림'까지만 기다린다.
async function show(kind, from) {
  const run = ++st.run, same = st.kind === kind && st.from === from;
  Object.assign(st, {kind, from, ...(same ? {} : {open:'', day:null})});
  window.KPTURouter?.setPlace?.('review', {rp:placeOf(kind, from)});
  const busy = making(kind, from, rt);
  try {
    if (!busy) {
      const got = await openReport(kind, from, rt);
      if (!live(run)) return;
      if (got.report) { if (got.report.foods.some(f => f.ref.startsWith('ph:'))) st.phone = await phoneOn(); if (!live(run)) return; Object.assign(st, {note:got.note, made:got.report, phase:'shown'}); paint(); return; }
    }
    Object.assign(st, {note:null, made:null, report:null, phase:'wait'}); paint();
    void finish(busy || makeReport(kind, from, rt), run);
  } catch { if (live(run)) { st.phase = 'fail'; paint(); } }
}
async function finish(flight, run) {
  try {
    const made = await flight;
    if (!live(run)) return;
    if (made.report.foods.some(f => f.ref.startsWith('ph:'))) st.phone = await phoneOn();
    if (!live(run)) return;
    Object.assign(st, {note:made.note, made:made.report, phase:'shown'}); paint();
    if (made.kept) status(made.kept);
  } catch (error) {
    if (!live(run)) return;
    if (st.made) { again(false); status(error?.message || '다시 만들지 못했어요.'); } else { st.phase = 'fail'; paint(); }
  }
}
function again(on) {
  for (const b of root.querySelectorAll('[data-rr-again],[data-rr-note],[data-rr-go]')) { if (on) { b.dataset.was = b.disabled ? '1' : ''; b.disabled = true; } else { b.disabled = b.dataset.was === '1'; delete b.dataset.was; } }
  status(on ? '다시 쓰는 중이에요' : '');
}
function remake() {
  if (st.phase !== 'shown' || making(st.kind, st.from, rt) || anyWriting()) return;
  again(true); // 보던 보고서는 그대로 두고, 다 되면 한 번에 바꾼다
  void finish(makeReport(st.kind, st.from, rt), st.run);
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
  if (b.dataset.rrPick !== undefined) { if (!locked()) void change('title', st.report.titles[Number(b.dataset.rrPick)], '제목을 정했어요.'); return; }
  if (b.dataset.rrAddText) { addText(b.dataset.rrAddText); return; }
  if (b.dataset.rrAddPhoto) { addPhoto(b, b.dataset.rrAddPhoto); return; }
  if (b.hasAttribute('data-rr-add-theme')) { addTheme(); return; }
  if (b.dataset.rrGo) { window.scrollTo(0, 0); void show(st.kind, shiftReviewPeriod(st.kind, st.from, Number(b.dataset.rrGo)).from); return; }
  if (b.hasAttribute('data-rr-again')) { remake(); return; }
  if (b.hasAttribute('data-rr-note')) { void showReviewNote(st.note.id, rt); return; }
  if (b.hasAttribute('data-rr-retry')) { void show(st.kind, st.from); return; }
  if (b.dataset.rrUnit) {
    if (b.dataset.rrUnit === st.kind) return;
    const p = period(), now = today();
    window.scrollTo(0, 0);
    // 주 → 달: 그 주가 오늘을 품으면 오늘의 달, 아니면 그 주 토요일의 달. 달 → 주: 오늘이 든 주, 지난 달이면 마지막 주.
    if (b.dataset.rrUnit === 'month') void show('month', reviewMonth(now >= p.from && now <= p.to ? now : p.to).from); else void show('week', weekForMonth(p, now).from);
    return;
  }
  if (b.dataset.rrPut) { const key = b.dataset.rrPut; if (!locked()) void pickPhoto(b, {key, apply:x => change(key, x, '사진을 넣었어요.')}); return; }
  if (b.dataset.rrAnswer) { askAnswer(b); return; }
  if (b.dataset.rrLane !== undefined) { laneMenu(b); return; }
  if (b.dataset.rrSlot?.startsWith('p:f:')) { photoMenu(b); return; }
  if (b.hasAttribute('data-rr-photo')) void viewPhoto(b); // 표지·테마·그날 사진 = 크게 보기(바꾸기·빼기는 ⋯)
});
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
window.addEventListener('popstate', () => setTimeout(() => {
  const at = window.KPTURouter?.current === 'review' ? reviewPlace(window.KPTURouter.place?.('review')?.rp) : null;
  if (at && placeOf(at.kind, at.from) !== placeOf(st.kind, st.from)) void show(at.kind, at.from);
}));
window.__KPTU_REVIEW_READY__ = enter();
