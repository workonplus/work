// 돌아보기 보고서 화면(?view=review, 요청 4182, 확정 시안 docs/design/approved/review-report.html). #reviewView의 유일한 그리기 주인.
// 들어오는 길: 메뉴 [일정] › [돌아보기](늘 이번 주), 홈 '지난주·지난달 돌아보기' 줄, 노트 '돌아보기' 폴더의 노트(basket-notes.js openReportOf), 이 화면의 ‹ ›·[주|달]. 뒤로가기 한 번 = 들어온 자리.
// - 저장된 보고서는 노트 읽기 한 번으로 통째로 그린다(사진 칸은 크기를 먼저 잡고 그림만 나중에 채움).
// - 처음 만드는 동안은 같은 차례·같은 크기의 자리를 잡아 두고, 다 받은 뒤 한 번에 바꾼다. 새로 쓰기는 [다시 만들기]뿐.
// - 고치기: 글을 누르면 그 자리에서 쓰고(Enter = 줄바꿈) 바깥을 누르면 저장(Esc = 취소), 사진을 누르면 [크게 보기]·[다른 사진]·[빼기]. 고친 곳은 다시 만들어도 남는다.
// - 빠진 것 물음에 답을 쓰면 그날 하루 기록 끝에 한 줄로 더해진다.
// - 주는 같은 화면의 짧은 모양: 이레 사진 줄, 이야기 한 묶음, 마디 셋, 빠진 것 둘까지.
// - 재료가 없는 칸은 그리지 않는다. AI를 못 썼으면 사진 달력과 진행 그림은 그대로 두고 글 자리에 까닭 한 줄.
import {failHtml, emptyHtml, waitHtml as waitHtmlRows} from './wait-state.js';
import {seoulDateKey, seoulClock} from './meeting-time.js';
import {fitAll} from './auto-grow.js';
import {notify} from './small-notice.js';
import {reviewPeriod, reviewMonth, shiftReviewPeriod, weekForMonth, reviewOf, REVIEW_MINE} from './my-review-model.mjs';
import {openReport, makeReport, making, saveEdit, answerAsk, readReportPhotos} from './review-report-data.js';
import {takeReviewRequest, showReviewNote, reviewPlace, placeOf} from './review-open.js';
import {applyEdits, ANSWER_MAX, calendarCells, cleanText, dayNo, dayName, firstPick, gamesTitle, heroLabel, humanNodes, laneNow, lanesNote, markBox, markLabel, markShift, MARK_NAME, native, sortPick, refParts, textMax, weekRange, withEdit, xOf, laneKey} from './review-report-model.mjs';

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
const st = {kind:'month', from:'', note:null, made:null /* 만든 값 + 고친 곳 */, report:null /* 화면에 보일 값 */, phase:'', run:0, pick:'', phone:false};

// ---- 그리기(글자만, 서버를 기다리지 않음) ----
const photo = (ref, cls, label, key) => `<button type="button" class="icon-btn rr-ph${cls ? ` ${cls}` : ''}" data-rr-photo="${esc(ref)}" data-rr-big data-rr-slot="${key}" aria-haspopup="menu" aria-label="${esc(label || '사진')}"></button>`;
const edit = (key, label) => `data-rr-edit="${key}" tabindex="0" role="button" aria-label="${label} 수정"`; // 글 자리: 누르거나 Enter = 그 자리에서 수정
const putPhoto = key => (st.made?.edits[key] === '' ? `<button type="button" class="row-act rr-put" data-rr-put="${key}">사진 넣기</button>` : ''); // 사진을 뺀 자리에만
function navHtml(period) {
  const next = shiftReviewPeriod(period.kind, period.from, 1), unit = period.kind === 'month' ? '달' : '주';
  const name = period.kind === 'month' ? `${period.year}년 ${period.month}월` : period.name;
  return `<div class="rr-nav"><button type="button" class="icon-btn" data-rr-go="-1" aria-label="지난${unit}">‹</button><b data-rr-name>${esc(name)}</b>`
    + `<button type="button" class="icon-btn" data-rr-go="1" aria-label="다음 ${unit}"${next.from > today() ? ' disabled' : ''}>›</button>`
    + `<span class="ds-seg rr-seg" role="group" aria-label="돌아보기 단위">${[['week', '주'], ['month', '월']].map(([k, t]) => `<button type="button" class="ds-seg-btn" data-rr-unit="${k}" aria-pressed="${k === period.kind}">${t}</button>`).join('')}</span></div>`;
}
function heroHtml(period, r) {
  const head = `<small data-rr-when>${esc(heroLabel(period, r.today))}</small><h1 data-rr-title ${edit('title', '제목')}>${esc(r.title || `${period.kind === 'month' ? period.month + '월' : period.name} 돌아보기`)}</h1>`;
  return `<header class="rr-hero${r.hero ? '' : ' is-plain'}">${r.hero ? photo(r.hero.ref, 'rr-hero-ph', r.hero.cap || dayName(r.hero.day), 'p:hero') : ''}<div class="rr-hero-text">${head}${putPhoto('p:hero')}</div></header>`;
}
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
function sayHtml(r, day) {
  if (!day) return '';
  const v = r.days[day], ref = day <= r.today ? r.cover[day] : '';
  return `<b>${dayNo(day)}일 ${esc(dayName(day).split(' ')[1])}</b><span ${edit(`d:${day}:t`, '그날 이야기')}${v?.t ? '' : ' class="is-empty"'}>${esc(v?.t || v?.w || '그날 이야기 쓰기')}</span>`
    + `${ref ? `<button type="button" class="row-act" data-rr-photo-menu="${esc(ref)}" data-rr-slot="p:d:${day}" aria-haspopup="menu">사진</button>` : day <= r.today ? putPhoto(`p:d:${day}`) : ''}`;
}
function calendarHtml(r, period) {
  const c = calendarCells(period, r, r.today), week = period.kind === 'week';
  const cells = c.days.map(d => `<button type="button" class="icon-btn rr-day${d.ref ? ' has-ph' : ''}${d.mood ? ` is-${d.mood}` : ''}${d.future ? ' is-next' : ''}${d.cont ? ' is-cont' : ''}" data-rr-day="${d.day}" aria-pressed="${d.day === st.pick}" aria-label="${esc(`${dayName(d.day)}${d.word ? ' ' + d.word : ''}${d.cont ? ' 일정 이어짐' : ''}`)}">`
    + `${d.ref ? `<span class="rr-ph" data-rr-photo="${esc(d.ref)}"></span>` : ''}<b>${d.n}</b><span class="rr-word">${esc(d.word)}</span></button>`).join('');
  return `<section data-rr-calendar>${week ? '' : '<h2>한 달을 한눈에</h2>'}`
    + `<div class="rr-cal${week ? ' is-week' : ''}">${[...'일월화수목금토'].map(w => `<i aria-hidden="true">${w}</i>`).join('')}${'<span></span>'.repeat(week ? 0 : c.lead)}${cells}</div>${Object.keys(r.days).length ? `<div class="rr-say" data-rr-say aria-live="polite">${sayHtml(r, st.pick)}</div>` : ''}</section>`;
}
function weeksHtml(r) {
  if (!r.weeks.length) return '';
  return `<div class="rr-weeks" data-rr-weeks>${r.weeks.map(w => {
    const pics = w.photos.length ? `<div class="rr-pics${w.photos.length > 1 ? ' is-two' : ''}">${w.photos.map(p => `<figure>${photo(p.ref, '', p.cap || dayName(p.day), `p:w:${w.from}:${p.at}`)}<figcaption>${esc([`${dayNo(p.day)}일`, p.cap].filter(Boolean).join(', '))}</figcaption></figure>`).join('')}</div>` : '';
    return `<article class="rr-week${pics ? '' : ' no-ph'}" data-rr-week="${w.from}">${pics}<div><small>${esc(weekRange(w))}</small>${w.title ? `<h3 ${edit(`w:${w.from}:title`, '이야기 제목')}>${esc(w.title)}</h3>` : ''}${w.text.map(x => `<p ${edit(`w:${w.from}:${x.at}`, '이야기')}>${esc(x.t)}</p>`).join('')}${w.more ? `<p class="rr-more" data-rr-more>${esc(w.more)}</p>` : ''}${[0, 1].map(i => putPhoto(`p:w:${w.from}:${i}`)).join('')}</div></article>`;
  }).join('')}</div>`;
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
  const lead = r.lead ? `<p class="rr-lead" data-rr-lead ${edit('lead', '여는 글')}>${esc(r.lead)}</p>` : r.message ? `<p class="rr-lead is-why" data-rr-why role="status">${esc(r.message)}</p>` : '';
  return navHtml(period) + heroHtml(period, r) + `<div class="rr-body">${lead}${period.kind === 'week' ? calendarHtml(r, period) + lanesHtml(r, period) : lanesHtml(r, period) + calendarHtml(r, period)}${weeksHtml(r)}${quotesHtml(r)}${foodsHtml(r)}${gamesHtml(r)}${asksHtml(r)}`
    + (human.length ? `<section data-rr-mine><h2>${REVIEW_MINE}</h2><div data-rr-mine-doc></div></section>` : '')
    + `<footer class="rr-foot"><span data-rr-made>${esc(madeText(r.made_at))}</span><span class="rr-status" data-rr-status role="status" aria-live="polite"></span>`
    + `<button type="button" class="row-act" data-rr-note>노트로 보기</button><button type="button" class="row-act" data-rr-again>다시 만들기</button></footer></div>`;
}
// 처음 만드는 동안의 자리: 최종 모양과 같은 차례·같은 크기(맨 위 사진 → 여는 글 → 진행 그림 → 달력 → 주별).
function waitHtml(period) {
  const week = period.kind === 'week', c = calendarCells(period, null, today()), line = w => `<i class="rr-bone" style="width:${w}%"></i>`;
  const cal = `<section>${week ? '' : '<h2>한 달을 한눈에</h2>'}<div class="rr-cal${week ? ' is-week' : ''}">${[...'일월화수목금토'].map(w => `<i aria-hidden="true">${w}</i>`).join('')}${'<span></span>'.repeat(week ? 0 : c.lead)}${c.days.map(d => `<span class="rr-day${d.future ? ' is-next' : ''}"><b>${d.n}</b></span>`).join('')}</div></section>`;
  const lanes = `<section><h2>${line(62)}</h2><div class="rr-lanes rr-lanes-wait"></div></section>`;
  return navHtml(period) + `<div data-rr-wait aria-busy="true"><header class="rr-hero is-wait"><div class="rr-hero-text"><small>${esc(heroLabel(period, today() < period.to ? today() : period.to))}</small><h1 role="status">기록을 읽고 쓰는 중이에요</h1></div></header>`
    + `<div class="rr-body"><div class="rr-lead">${line(96)}${line(90)}${week ? '' : line(58)}</div>${week ? cal : lanes + cal}</div></div>`;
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
const sizeOf = slot => (slot.hasAttribute('data-rr-big') ? 'large' : 'small');
const keyOf = slot => `${sizeOf(slot)}:${slot.dataset.rrPhoto}`;
function mountPhotos(had = new Map()) { // had = 다시 그리기 전 그림 칸(글 하나 고쳤다고 사진을 새로 받거나 깜박이지 않게)
  for (const slot of root.querySelectorAll('[data-rr-photo]:not([data-on])')) {
    slot.dataset.on = '1';
    const key = keyOf(slot), kept = had.get(key)?.shift();
    if (kept) { slot.prepend(kept); continue; }
    void element(slot.dataset.rrPhoto, sizeOf(slot), {label:slot.getAttribute('aria-label') || '', retry:false}).then(el => { if (el && slot.isConnected) slot.prepend(el); }).catch(() => {});
  }
}
function keptPhotos() {
  const had = new Map();
  for (const slot of root.querySelectorAll('[data-rr-photo][data-on]')) { const el = slot.querySelector(':scope > .diary-photo'); if (el) { const k = keyOf(slot); if (!had.has(k)) had.set(k, []); had.get(k).push(el); } }
  return had;
}
async function viewPhoto(slot) {
  const all = [...root.querySelectorAll('button[data-rr-photo]')], at = all.indexOf(slot), refs = at < 0 ? [slot.dataset.rrPhotoMenu] : all.map(b => b.dataset.rrPhoto);
  const names = at < 0 ? [dayName(slot.dataset.rrSlot.slice(4))] : all.map(b => b.getAttribute('aria-label'));
  const [{openDocumentPhotoView}, els] = await Promise.all([import('./photo-view.js'), Promise.all(refs.map(ref => element(ref, 'large').catch(() => null)))]);
  const item = i => ({file:{name:names[i]}, make:() => ({shown:names[i], box:els[i] || document.createElement('span')})});
  openDocumentPhotoView({...item(Math.max(0, at)), trigger:slot, nav:refs.length > 1 ? {count:refs.length, index:at, item} : null});
}

// ---- 고치기 ----
// 지금 화면이 그 노트의 보고서인가. 고치기·저장은 칸을 연 때의 노트에 하고, 화면과 st는 그 노트를 보고 있을 때만 바꾼다(옮겨 간 뒤 늦게 오는 저장이 다른 기간을 덮지 않게).
const periodOf = note => { const m = reviewOf(note); return reviewPeriod(m.kind, m.from); };
const shows = note => st.phase === 'shown' && st.note?.id === note.id && periodOf(note).kind === st.kind && periodOf(note).from === st.from;
const locked = () => !st.note || !shows(st.note) || !!making(st.kind, st.from, rt); // 다음 기간을 읽는 동안·다시 쓰는 동안에는 고치지 않는다
// 화면에 바로 반영하고 저장은 뒤에서. 실패하면 되돌려 그리고 알린다.
// el = 그 자리에서 글만 바꾼 칸: 화면을 다시 그리지 않는다(쓰고 나서 바로 누른 다른 단추의 첫 누름을 잃지 않게).
// at = 고치기 시작한 노트와 그때의 보고서. 쓰는 채로 뒤로가기 하면 화면을 다시 그리며 칸이 닫히므로, 그때의 st는 이미 다른 기간이다.
async function change(key, value, label, el = null, at = {note:st.note, made:st.made}) {
  const {note} = at, run = st.run, before = (shows(note) ? st.made : at.made).edits[key];
  const set = (v, draw = true) => { if (!shows(note)) return; st.made = withEdit(st.made, key, v, periodOf(note)); if (draw) paint(); else st.report = applyEdits(st.made, periodOf(note)); };
  set(value, !el);
  const write = async v => { const got = await saveEdit(note, key, v, rt); if (shows(note)) st.note = got.note; return got; };
  const undo = async () => { set(before ?? null); try { await write(before ?? null); return {status:'done'}; } catch { return false; } };
  try { await write(value); notify(label, {label, undo}); }
  // 그사이 기간을 다시 열었으면 화면은 이미 서버에서 읽은 글이다: 되돌려 그리면 그 뒤에 쓴 글과 치던 칸을 덮는다.
  catch (error) { if (live(run)) set(before ?? null); notify(error?.message || '저장하지 못했어요.', {error:true}); }
}
// Enter는 어느 칸에서나 줄바꿈(요청 4844번 — 폰에서도 줄을 바꿀 수 있게). 끝내기 = 바깥 누르기·Ctrl+Enter, Esc = 취소.
function editText(el) {
  if (locked() || el.querySelector('textarea')) return;
  const key = el.dataset.rrEdit, day = /^d:(.{10}):t$/.exec(key)?.[1], was = day ? st.report.days[day]?.t || '' : key === 'title' ? st.report.title : el.textContent, before = el.textContent, at = {note:st.note, made:st.made};
  const box = document.createElement('textarea');
  box.className = 'rr-input'; box.rows = 1; box.dataset.autogrow = ''; box.value = was; box.maxLength = textMax(key); box.enterKeyHint = 'enter'; box.setAttribute('aria-label', el.getAttribute('aria-label'));
  let done = false;
  const end = save => {
    if (done) return; done = true;
    const value = cleanText(key, box.value);
    const shown = save ? value : was, stay = !!shown || was === value;
    if (stay) { box.remove(); el.replaceChildren(shown || before); el.setAttribute('role', 'button'); el.classList.toggle('is-empty', !!day && !shown && !at.made.days[day]?.w); }
    if (save && value !== was) void change(key, value, value ? '글을 수정했어요.' : '글을 뺐어요.', stay ? el : null, at);
  };
  box.addEventListener('blur', () => end(true));
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Escape') { e.preventDefault(); end(false); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); end(true); } });
  if (day) box.style.setProperty('--rr-after-day', `${Math.max(0, el.getClientRects()[0].left - el.parentElement.getBoundingClientRect().left - parseFloat(getComputedStyle(el.parentElement).paddingLeft))}px`); // 첫 줄은 날짜 뒤 제자리에서
  el.classList.remove('is-empty'); el.removeAttribute('role'); el.replaceChildren(box); fitAll(el); box.focus(); box.setSelectionRange(was.length, was.length);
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
function photoMenu(slot) {
  if (locked()) return;
  const key = slot.dataset.rrSlot;
  void import('./row-menu.js').then(({openRowMenu}) => openRowMenu(slot, {key, label:'사진', row:slot, items:[{id:'view', label:'크게 보기'}, {id:'other', label:'다른 사진'}, {id:'drop', label:'빼기', last:true}],
    run:id => { if (id === 'view') void viewPhoto(slot); else if (id === 'other') void pickPhoto(key, slot); else void change(key, '', '사진을 뺐어요.'); }}));
}
// 다른 사진: 그 자리의 기간(맨 위 = 전체, 주별 = 그 주, 달력·먹은 것 = 그날) 사진에서. 한 장뿐이면 기간 전체를 보인다.
async function pickPhoto(key, trigger) {
  const p = period(), day = /(\d{4}-\d{2}-\d{2})/.exec(key)?.[1], to = !day ? p.to : /^p:w:/.test(key) ? st.report.weeks.find(w => w.from === day)?.to || day : day;
  let modal = document.getElementById('reviewPhotoModal');
  if (!modal) {
    document.body.insertAdjacentHTML('beforeend', '<div id="reviewPhotoModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="reviewPhotoTitle"><div class="modal-card medium-card"><div class="modal-head"><h2 id="reviewPhotoTitle">사진 선택</h2><button type="button" class="icon-btn" data-rrp-close aria-label="닫기">×</button></div><div class="rrp-grid" data-rrp-grid></div></div></div>');
    modal = document.getElementById('reviewPhotoModal');
  }
  const grid = modal.querySelector('[data-rrp-grid]'), a11y = window.KPTUA11y?.dialog;
  const close = () => { modal.classList.add('hidden'); modal.setAttribute('aria-hidden', 'true'); a11y?.deactivate(modal, {restoreFocus:true}); modal.onclick = null; };
  grid.innerHTML = waitHtmlRows();
  modal.classList.remove('hidden'); modal.setAttribute('aria-hidden', 'false');
  a11y?.activate(modal, {trigger, initialFocus:modal.querySelector('[data-rrp-close]'), onRequestClose:close});
  modal.onclick = e => {
    if (e.target === modal || e.target.closest('[data-rrp-close]')) { close(); return; }
    const b = e.target.closest('[data-rrp-ref]'); if (!b) return;
    close(); void change(key, {ref:b.dataset.rrpRef, day:b.dataset.rrpDay, cap:b.dataset.rrpCap}, '사진을 다른 것으로 했어요.');
  };
  const all = await readReportPhotos(p, rt, st.report.today).catch(() => null);
  if (modal.classList.contains('hidden')) return;
  if (!all) { grid.innerHTML = failHtml(); return; }
  const near = all.filter(x => !day || (x.day >= day && x.day <= to)), list = sortPick(near.length > 1 || !day ? near : all, st.report.low);
  if (!list.length) { grid.innerHTML = emptyHtml('이 기간에 넣을 사진이 없어요'); return; }
  grid.replaceChildren(...list.map(x => { const b = document.createElement('button'); b.type = 'button'; b.className = 'icon-btn rrp-item'; b.dataset.rrpRef = x.ref; b.dataset.rrpDay = x.day; b.dataset.rrpCap = x.cap; b.setAttribute('aria-label', [dayName(x.day), x.cap].filter(Boolean).join(' ')); b.innerHTML = `<span class="rrp-pic"></span><span>${dayNo(x.day)}일</span>`; void element(x.ref, 'small', {retry:false}).then(el => el && b.firstChild.append(el)).catch(() => {}); return b; }));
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
    const text = box.value.replace(/\s+/g, ' ').trim(), note = st.note, run = st.run; if (!text || form.dataset.busy) return;
    form.dataset.busy = '1'; for (const b of form.querySelectorAll('button')) b.disabled = true;
    try { const got = await answerAsk(note, ask, text, rt); if (live(run) && shows(note)) { st.note = got.note; st.made = got.report; paint(); } notify(`${dayName(ask.day)} 하루 기록에 더했어요.`); }
    catch (error) { delete form.dataset.busy; for (const b of form.querySelectorAll('button')) b.disabled = false; notify(error?.message || '저장하지 못했어요.', {error:true}); } // 쓴 글은 그대로
  });
  button.replaceWith(form); box.focus();
}

// ---- 상태 → 화면 ----
const live = run => run === st.run;
const period = () => reviewPeriod(st.kind, st.from);
function paint() {
  const p = period();
  if (st.phase === 'wait') { root.innerHTML = waitHtml(p); return; }
  if (st.phase === 'fail') { root.innerHTML = navHtml(p) + failHtml({retry:'data-rr-retry'}); return; }
  const human = humanNodes(st.note), had = keptPhotos();
  st.report = applyEdits(st.made, p);
  if (!st.pick) st.pick = firstPick(st.report);
  root.innerHTML = reportHtml(p, st.report, human);
  if (human.length) void import('./ed-render.mjs').then(({renderDoc}) => root.querySelector('[data-rr-mine-doc]')?.replaceChildren(renderDoc({v:'ed1', doc:{type:'doc', content:human}})));
  mountPhotos(had);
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
  if (b.dataset.rrUnit) {
    if (b.dataset.rrUnit === st.kind) return;
    const p = period(), now = today();
    window.scrollTo(0, 0);
    // 주 → 달: 그 주가 오늘을 품으면 오늘의 달, 아니면 그 주 토요일의 달. 달 → 주: 오늘이 든 주, 지난 달이면 마지막 주.
    if (b.dataset.rrUnit === 'month') void show('month', reviewMonth(now >= p.from && now <= p.to ? now : p.to).from); else void show('week', weekForMonth(p, now).from);
    return;
  }
  if (b.dataset.rrPut) { void pickPhoto(b.dataset.rrPut, b); return; }
  if (b.dataset.rrAnswer) { askAnswer(b); return; }
  if (b.dataset.rrLane !== undefined) { laneMenu(b); return; }
  if (b.dataset.rrSlot) photoMenu(b);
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
window.addEventListener('popstate', () => setTimeout(() => {
  const at = window.KPTURouter?.current === 'review' ? reviewPlace(window.KPTURouter.place?.('review')?.rp) : null;
  if (at && placeOf(at.kind, at.from) !== placeOf(st.kind, st.from)) void show(at.kind, at.from);
}));
window.__KPTU_REVIEW_READY__ = enter();
