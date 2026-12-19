// 돌아보기 보고서 화면(?view=review, 요청 4182, 확정 시안 docs/design/approved/review-report.html). #reviewView의 유일한 그리기 주인.
// 들어오는 길: 홈 '지난달 돌아보기' 줄, 노트 '돌아보기' 폴더의 달 노트(basket-notes.js openReport), 한 주 노트의 [달], 이 화면의 ‹ ›. 뒤로가기 한 번 = 들어온 자리.
// - 저장된 보고서는 노트 읽기 한 번으로 통째로 그린다(사진 칸은 크기를 먼저 잡고 그림만 나중에 채움).
// - 처음 만드는 동안은 같은 차례·같은 크기의 자리를 잡아 두고, 다 받은 뒤 한 번에 바꾼다. 새로 쓰기는 [다시 만들기]뿐.
// - 재료가 없는 칸은 그리지 않는다. AI를 못 썼으면 사진 달력과 진행 그림은 그대로 두고 글 자리에 까닭 한 줄.
import {failHtml} from './wait-state.js';
import {seoulDateKey, seoulClock} from './meeting-time.js';
import {reviewPeriod, shiftReviewPeriod, REVIEW_MINE} from './my-review-model.mjs';
import {openReport, makeReport, making} from './review-report-data.js';
import {takeReviewRequest, showReviewNote, reviewPlace, placeOf} from './review-open.js';
import {calendarCells, dayNo, dayName, firstPick, gamesTitle, heroLabel, humanNodes, lanesNote, markBox, markLabel, MARK_NAME, native, refParts, weekRange, xOf} from './review-report-model.mjs';

const rt = window.KPTURuntime;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const today = () => seoulDateKey(new Date());
function install() {
  if (document.getElementById('reviewView')) return;
  document.getElementById('appView')?.insertAdjacentHTML('beforeend', '<section id="reviewView" class="view-panel hidden" aria-label="돌아보기"><div class="rr" data-rr></div></section>');
}
install();
const root = document.querySelector('#reviewView [data-rr]');
const st = {kind:'month', from:'', note:null, report:null, phase:'', run:0, pick:'', phone:false};

// ---- 그리기(글자만, 서버를 기다리지 않음) ----
const photo = (ref, cls, label, big = false) => `<button type="button" class="icon-btn rr-ph${cls ? ` ${cls}` : ''}" data-rr-photo="${esc(ref)}"${big ? ' data-rr-big' : ''} aria-label="${esc(`${label || '사진'} 크게 보기`)}"></button>`;
function navHtml(period) {
  const next = shiftReviewPeriod(period.kind, period.from, 1), unit = period.kind === 'month' ? '달' : '주';
  const name = period.kind === 'month' ? `${period.year}년 ${period.month}월` : period.name;
  return `<div class="rr-nav"><button type="button" class="icon-btn" data-rr-go="-1" aria-label="지난${unit}">‹</button><b data-rr-name>${esc(name)}</b>`
    + `<button type="button" class="icon-btn" data-rr-go="1" aria-label="다음 ${unit}"${next.from > today() ? ' disabled' : ''}>›</button></div>`;
}
function heroHtml(period, r) {
  const head = `<small data-rr-when>${esc(heroLabel(period, r.today))}</small><h1 data-rr-title>${esc(r.title || `${period.kind === 'month' ? period.month + '월' : period.name} 돌아보기`)}</h1>`;
  return `<header class="rr-hero${r.hero ? '' : ' is-plain'}">${r.hero ? photo(r.hero.ref, 'rr-hero-ph', r.hero.cap || dayName(r.hero.day), true) : ''}<div class="rr-hero-text">${head}</div></header>`;
}
function lanesHtml(r, period) {
  const l = r.lanes; if (!l) return '';
  const month = Number(period.from.slice(5, 7)), kinds = new Set(l.lanes.flatMap(x => x.marks.map(m => (m.plan ? 'plan' : m.kind))));
  const key = [['ok', '합의'], ['no', '결렬'], ['vote', '투표'], ['plan', '예정'], ['done', '체결·종료']].filter(([k]) => kinds.has(k)).map(([k, t]) => `<span><i class="rr-m rr-${k === 'plan' ? 'vote rr-plan' : k}"></i>${t}</span>`).join('');
  const now = r.today >= l.from && r.today < l.to ? `<u class="rr-now" style="left:${xOf(r.today, l).toFixed(2)}%"></u>` : '';
  const hi = l.together ? `<u class="rr-hi" style="left:${xOf(l.together.day, l).toFixed(2)}%"></u>` : '';
  const rows = l.lanes.map(x => `<li class="rr-lane"><div class="rr-lane-head"><b>${esc(x.name)}</b><span>${esc(x.status)}</span></div><div class="rr-track">${hi}${now}${x.marks.map(m => {
    const b = markBox(m, l), wide = m.kind === 'vote' || m.to > m.from, say = `${markLabel(m, month)} ${MARK_NAME[m.kind]}${m.plan ? ' 예정' : ''}`;
    return `<i class="rr-m rr-${m.kind}${m.plan ? ' rr-plan' : ''}" role="img" aria-label="${esc(say)}" title="${esc(say)}" style="left:${b.left.toFixed(2)}%${wide ? `;width:${b.width.toFixed(2)}%` : ''}"></i><i class="rr-d" aria-hidden="true" style="left:${Math.min(97, Math.max(3, b.left)).toFixed(2)}%">${esc(markLabel(m, month))}</i>`;
  }).join('')}</div></li>`).join('');
  const votes = l.votes.length ? `<div class="rr-votes">${l.votes.map(v => `<div class="rr-vote"><span>${esc(v.name)} 찬성률</span><b>${esc(v.rate)}%</b><div><i style="width:${Number(v.rate)}%"></i></div></div>`).join('')}</div>` : '';
  return `<section data-rr-lanes><h2>${esc(l.headline)}</h2><p class="rr-why">${esc(lanesNote(l, r.today))}</p><div class="rr-lanes"><div class="rr-key">${key}</div><ul>${rows}</ul></div>${votes}</section>`;
}
const sayHtml = (r, day) => { const v = r?.days[day]; return day ? `<b>${dayNo(day)}일 ${esc(dayName(day).split(' ')[1])}</b>${esc(v?.t || v?.w || '')}` : ''; };
function calendarHtml(r, period) {
  const c = calendarCells(period, r, r.today);
  const cells = c.days.map(d => `<button type="button" class="icon-btn rr-day${d.ref ? ' has-ph' : ''}${d.mood ? ` is-${d.mood}` : ''}${d.future ? ' is-next' : ''}" data-rr-day="${d.day}" aria-pressed="${d.day === st.pick}" aria-label="${esc(`${dayName(d.day)}${d.word ? ' ' + d.word : ''}`)}">`
    + `${d.ref ? `<span class="rr-ph" data-rr-photo="${esc(d.ref)}"></span>` : ''}<b>${d.n}</b><span class="rr-word">${esc(d.word)}</span></button>`).join('');
  return `<section data-rr-calendar><h2>한 달을 한눈에</h2>${Object.keys(r.days).length ? '<p class="rr-why">날짜를 누르면 그날 이야기가 나옵니다.</p>' : ''}`
    + `<div class="rr-cal">${[...'일월화수목금토'].map(w => `<i aria-hidden="true">${w}</i>`).join('')}${'<span></span>'.repeat(c.lead)}${cells}</div>${Object.keys(r.days).length ? `<div class="rr-say" data-rr-say aria-live="polite">${sayHtml(r, st.pick)}</div>` : ''}</section>`;
}
function weeksHtml(r) {
  if (!r.weeks.length) return '';
  return `<div class="rr-weeks" data-rr-weeks>${r.weeks.map(w => {
    const pics = w.photos.length ? `<div class="rr-pics${w.photos.length > 1 ? ' is-two' : ''}">${w.photos.map(p => `<figure>${photo(p.ref, '', p.cap || dayName(p.day), true)}<figcaption>${esc([`${dayNo(p.day)}일`, p.cap].filter(Boolean).join(', '))}</figcaption></figure>`).join('')}</div>` : '';
    return `<article class="rr-week${pics ? '' : ' no-ph'}" data-rr-week="${w.from}">${pics}<div><small>${esc(weekRange(w))}</small>${w.title ? `<h3>${esc(w.title)}</h3>` : ''}${w.text.map(t => `<p>${esc(t)}</p>`).join('')}</div></article>`;
  }).join('')}</div>`;
}
const quotesHtml = r => (r.quotes.length ? `<section data-rr-quotes><h2>하루 기록 속 ${native(r.quotes.length)} 마디</h2><ul class="rr-quotes">${r.quotes.map(q => `<li><time>${dayNo(q.day)}일</time><div><b>“${esc(q.text)}”</b>${q.note ? `<span>${esc(q.note)}</span>` : ''}</div></li>`).join('')}</ul></section>` : '');
function foodsHtml(r) {
  const list = r.foods.filter(f => !f.ref.startsWith('ph:') || st.phone); // 폰 사진첩 사진은 폰 앱에서만 그릴 수 있다
  return list.length ? `<section data-rr-foods><h2>맛있었던 것</h2><div class="rr-foods">${list.map(f => `<figure>${photo(f.ref, '', f.name, true)}<figcaption>${dayNo(f.day)}일, ${esc(f.name)}</figcaption></figure>`).join('')}</div></section>` : '';
}
const gamesHtml = r => (r.games.length ? `<section data-rr-games><h2>${esc(gamesTitle(r.games))}</h2><div class="rr-games">${r.games.map(g => `<div class="is-${g.res}">${dayNo(g.day)}일<b>${esc(g.score)}</b>${esc(g.vs)}</div>`).join('')}</div></section>` : '');
const asksHtml = r => (r.asks.length ? `<section data-rr-asks><h2>기록에 빠진 것 ${native(r.asks.length)} 가지</h2><ul class="rr-asks">${r.asks.map(a => `<li><b>${esc(a.title)}</b>${a.why ? `<span>${esc(a.why)}</span>` : ''}</li>`).join('')}</ul></section>` : '');
const madeText = iso => (iso ? `${dayName(seoulDateKey(iso))} ${seoulClock(iso)} 만듦` : '');
function reportHtml(period, r, human) {
  const lead = r.lead ? `<p class="rr-lead" data-rr-lead>${esc(r.lead)}</p>` : r.message ? `<p class="rr-lead is-why" data-rr-why role="status">${esc(r.message)}</p>` : '';
  return navHtml(period) + heroHtml(period, r) + `<div class="rr-body">${lead}${lanesHtml(r, period)}${calendarHtml(r, period)}${weeksHtml(r)}${quotesHtml(r)}${foodsHtml(r)}${gamesHtml(r)}${asksHtml(r)}`
    + (human.length ? `<section data-rr-mine><h2>${REVIEW_MINE}</h2><div data-rr-mine-doc></div></section>` : '')
    + `<footer class="rr-foot"><span data-rr-made>${esc(madeText(r.made_at))}</span><span class="rr-status" data-rr-status role="status" aria-live="polite"></span>`
    + `<button type="button" class="row-act" data-rr-note>노트로 보기</button><button type="button" class="row-act" data-rr-again>다시 만들기</button></footer></div>`;
}
// 처음 만드는 동안의 자리: 최종 모양과 같은 차례·같은 크기(맨 위 사진 → 여는 글 → 진행 그림 → 달력 → 주별).
function waitHtml(period) {
  const c = calendarCells(period, null, today()), line = w => `<i class="rr-bone" style="width:${w}%"></i>`;
  return navHtml(period) + `<div data-rr-wait aria-busy="true"><header class="rr-hero is-wait"><div class="rr-hero-text"><small>${esc(heroLabel(period, today() < period.to ? today() : period.to))}</small><h1 role="status">기록을 읽고 쓰는 중이에요</h1></div></header>`
    + `<div class="rr-body"><div class="rr-lead">${line(96)}${line(90)}${line(58)}</div><section><h2>${line(62)}</h2><div class="rr-lanes rr-lanes-wait"></div></section>`
    + `<section><h2>한 달을 한눈에</h2><div class="rr-cal">${[...'일월화수목금토'].map(w => `<i aria-hidden="true">${w}</i>`).join('')}${'<span></span>'.repeat(c.lead)}${c.days.map(d => `<span class="rr-day${d.future ? ' is-next' : ''}"><b>${d.n}</b></span>`).join('')}</div></section></div></div>`;
}

// ---- 사진 칸 채우기: 자리는 이미 잡혀 있고 그림만 붙인다(공용 사진 부품, 못 받으면 부품의 ↻) ----
const kit = {diary:null, od:null, phone:null};
const load = {diary:() => (kit.diary ||= import('./diary-data.js')), od:() => (kit.od ||= import('./diary-onedrive.js')), phone:() => (kit.phone ||= import('./phone-photos.js').then(m => m.phonePhotos()))};
async function element(ref, size, {label = '', retry = true, link = false} = {}) {
  const p = refParts(ref); if (!p) return null;
  if (p.src === 'att') return (await load.diary()).photoElement({id:p.note}, {drive_file_id:p.file, file_name:label || '하루 기록 사진', mime_type:'image/jpeg'}, size, {label, rt, retry, link, lazy:true});
  if (p.src === 'od') return (await load.od()).odPhotoElement({id:p.id, name:label}, size, {label, rt, retry});
  return (await load.phone()).element({kind:'phone', phoneId:p.id}, size, {label});
}
function mountPhotos() {
  for (const slot of root.querySelectorAll('[data-rr-photo]:not([data-on])')) {
    slot.dataset.on = '1';
    const big = slot.hasAttribute('data-rr-big');
    void element(slot.dataset.rrPhoto, big ? 'large' : 'small', {label:slot.getAttribute('aria-label')?.replace(/ 크게 보기$/, '') || '', retry:big}).then(el => { if (el && slot.isConnected) slot.prepend(el); }).catch(() => {});
  }
}
async function openPhoto(slot) {
  const all = [...root.querySelectorAll('button[data-rr-photo]')], at = all.indexOf(slot);
  const [{openDocumentPhotoView}, els] = await Promise.all([import('./photo-view.js'), Promise.all(all.map(b => element(b.dataset.rrPhoto, 'large').catch(() => null)))]);
  const item = i => { const name = all[i].getAttribute('aria-label').replace(/ 크게 보기$/, ''); return {file:{name}, make:() => ({shown:name, box:els[i] || document.createElement('span')})}; };
  openDocumentPhotoView({...item(at), trigger:slot, nav:all.length > 1 ? {count:all.length, index:at, item} : null});
}

// ---- 상태 → 화면 ----
const live = run => run === st.run;
const period = () => reviewPeriod(st.kind, st.from);
function paint() {
  const p = period();
  if (st.phase === 'wait') { root.innerHTML = waitHtml(p); return; }
  if (st.phase === 'fail') { root.innerHTML = navHtml(p) + failHtml({retry:'data-rr-retry'}); return; }
  const human = humanNodes(st.note);
  if (!st.report.days[st.pick]) st.pick = firstPick(st.report);
  root.innerHTML = reportHtml(p, st.report, human);
  if (human.length) void import('./ed-render.mjs').then(({renderDoc}) => root.querySelector('[data-rr-mine-doc]')?.replaceChildren(renderDoc({v:'ed1', doc:{type:'doc', content:human}})));
  mountPhotos();
}
const status = text => { const el = root.querySelector('[data-rr-status]'); if (el) el.textContent = text; };
async function phoneOn() { // 폰 앱에서만 폰 사진첩 사진을 그린다(그리기 전에 안다 — 나중에 칸이 빠지지 않게)
  try { const p = await load.phone(); if (!p?.usable) return false; return !!(await p.hello())?.key; } catch { return false; }
}
// 기간 하나를 연다: 저장된 것이 있으면 그대로, 없으면 자리를 그린 뒤 만든다. 돌려주는 약속은 '첫 그림'까지만 기다린다.
async function show(kind, from, {pick = ''} = {}) {
  const run = ++st.run, same = st.kind === kind && st.from === from;
  Object.assign(st, {kind, from, pick:pick || (same ? st.pick : '')});
  window.KPTURouter?.setPlace?.('review', {rp:placeOf(kind, from)});
  const busy = making(kind, from, rt);
  try {
    if (!busy) {
      const got = await openReport(kind, from, rt);
      if (!live(run)) return;
      if (got.report) { if (got.report.foods.some(f => f.ref.startsWith('ph:'))) st.phone = await phoneOn(); if (!live(run)) return; Object.assign(st, {note:got.note, report:got.report, phase:'shown'}); paint(); return; }
    }
    Object.assign(st, {note:null, report:null, phase:'wait'}); paint();
    void finish(busy || makeReport(kind, from, rt), run);
  } catch { if (live(run)) { st.phase = 'fail'; paint(); } }
}
async function finish(flight, run) {
  try {
    const made = await flight;
    if (!live(run)) return;
    if (made.report.foods.some(f => f.ref.startsWith('ph:'))) st.phone = await phoneOn();
    if (!live(run)) return;
    Object.assign(st, {note:made.note, report:made.report, phase:'shown'}); paint();
    if (made.kept) status(made.kept);
  } catch (error) {
    if (!live(run)) return;
    if (st.report) { again(false); status(error?.message || '다시 만들지 못했어요.'); } else { st.phase = 'fail'; paint(); }
  }
}
function again(on) {
  for (const b of root.querySelectorAll('[data-rr-again],[data-rr-note],[data-rr-go]')) { if (on) { b.dataset.was = b.disabled ? '1' : ''; b.disabled = true; } else { b.disabled = b.dataset.was === '1'; delete b.dataset.was; } }
  status(on ? '다시 쓰는 중이에요' : '');
}
function remake() {
  if (st.phase !== 'shown' || making(st.kind, st.from, rt)) return;
  again(true); // 보던 보고서는 그대로 두고, 다 되면 한 번에 바꾼다
  void finish(makeReport(st.kind, st.from, rt), st.run);
}
root.addEventListener('click', event => {
  const b = event.target.closest?.('button'); if (!b || b.disabled) return;
  if (b.dataset.rrDay) {
    st.pick = b.dataset.rrDay;
    for (const d of root.querySelectorAll('[data-rr-day]')) d.setAttribute('aria-pressed', String(d === b));
    const say = root.querySelector('[data-rr-say]'); if (say) say.innerHTML = sayHtml(st.report, st.pick);
    return;
  }
  if (b.dataset.rrGo) { window.scrollTo(0, 0); void show(st.kind, shiftReviewPeriod(st.kind, st.from, Number(b.dataset.rrGo)).from); return; }
  if (b.hasAttribute('data-rr-again')) { remake(); return; }
  if (b.hasAttribute('data-rr-note')) { void showReviewNote(st.note.id, rt); return; }
  if (b.hasAttribute('data-rr-retry')) { void show(st.kind, st.from); return; }
  if (b.dataset.rrPhoto) void openPhoto(b);
});

// 들어온 자리: 부르는 화면이 남긴 요청 → 주소 → 이번 달.
function enter() {
  const want = takeReviewRequest(rt) || reviewPlace(window.KPTURouter?.place?.('review')?.rp) || {kind:'month', from:today()};
  return show(want.kind, reviewPeriod(want.kind, want.from > today() ? today() : want.from).from);
}
let first = true;
window.KPTURouter?.on?.('review', () => {
  if (first && window.KPTUViewLoader?.justLoaded?.('review')) { first = false; window.KPTURouter.setPlace('review', {rp:placeOf(st.kind, st.from)}); return; } // 모듈을 불러오며 막 그린 첫 들어오기
  first = false; void enter();
});
window.__KPTU_REVIEW_READY__ = enter();
