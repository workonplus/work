// [위치 없는 사진] 화면(이슈 5619번, 설계 docs/design/photo-location.md 2절, 고른 모양 docs/design/approved/photo-location.md): [지도] 끝 줄에서 연다.
// - 보기 셋: '묶음'(카메라로 이어 찍은 큰 묶음만, 큰 것부터 — 처음 보기) · '제안'(권할 곳이 있는 칸만) · '전체'(최근 날부터).
// - 제안은 칸 위 한 줄(근거 + [이 위치로]). 누른 것만 들어간다. 시계가 안 맞는 듯한 묶음은 맞추기 전에는 권하지 않는다(규칙은 photo-noloc-suggest.mjs, 창 둘은 photo-noloc-windows.js).
// - 많은 칸 묶음은 앞 두 줄만 그리고 '+n'으로 접는다. 순서(order)·고르기·넣기는 접힌 것까지 모두 본다.
// - 그리는 곳은 이 파일 하나. 칸·고르기·크게 보기는 사진 화면(photos.js)의 것을 그대로 쓴다(cx.cell·cx.select). 다시 그릴 때 있던 칸 요소를 다시 써서 그림이 깜박이지 않는다.
// - 화면 아래쪽은 보일 때 이어 붙인다. 칸이 많아지면 지나간 날은 브라우저가 계산하지 않게 재운다(photos.css [data-photos-park]).
import {runsOf, sectionsOf, orderOf, scopesOf, foldCount, runWhen, headText, MORE_ROWS, FOLD_ROWS, FOLD_OVER} from './photo-noloc-model.mjs';
import {evidenceOf, withSuggest, keepParts, clockOdd, guessShift, shiftText, WHY} from './photo-noloc-suggest.mjs';
import {spanText, countText, cellOf, NO_NAME} from './photo-places-model.mjs';
import {seoulDateKey} from './meeting-time.js';
import {waitHtml, waitInlineHtml, failHtml, emptyHtml} from './wait-state.js';
import {partStyles} from './part-styles.js';
await partStyles('photo-noloc');

const STEP = 240, PARK_OVER = 500;
const make = (tag, className = '', text = null) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== null) n.textContent = text; return n; };
const button = (className, attrs = {}, text = null) => { const b = make('button', className, text); b.type = 'button'; for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v); return b; };
const many = n => Number(n).toLocaleString('ko-KR');
const PIN = '<svg class="photos-nl-pin" viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="M6 0a4 4 0 0 0-4 4c0 3 4 8 4 8s4-5 4-8a4 4 0 0 0-4-4Zm0 5.6A1.6 1.6 0 1 1 6 2.4a1.6 1.6 0 0 1 0 3.2Z"/></svg>';

/**
 * cx: {body(그릴 칸), places(장소 화면 — 자료의 주인), cell(item, i), newGrid(), cols() → 한 줄 칸 수, painted()(칸 수·고르기 표시), select(고르기 상태), near(margin) → IntersectionObserver 설정,
 *  pick(scopes, trigger)(위치 창 열기), give(사진들, 점, 이름)·giveSets([{items, at}])(바로 넣기), photo(item) → 작은 그림, head(제목) → '‹ 지도' 한 줄, bare(글)(그 줄 + 기다림·못 읽음)}
 */
export function createNoloc(cx) {
  const {body, places} = cx;
  let mode = '', sections = [], order = [], runs = [], src = null, built = 0, want = STEP, cells = 0, io = null;
  let all = [], sgDays = 0, ev = null, evOf = null, win = null, winTurn = 0;
  const rows = new Map(), shifts = new Map(); // 칸 묶음 → 펼친 줄 수 · 카메라 묶음 → 맞춘 시계 차이(시간, 이 화면 메모리에만 — 권할 때만 쓴다)
  const list = make('div', 'photos-nl-list'); list.dataset.photosNoloc = '';
  const top = make('div', 'photos-nl-top'), foot = make('span', 'photos-nl-foot');

  // 자료가 그대로면(같은 배열) 다시 세지 않는다.
  function calc() {
    const items = places.noloc.slice().sort((a, b) => (a.taken_at < b.taken_at ? 1 : a.taken_at > b.taken_at ? -1 : a.id < b.id ? 1 : -1));
    runs = runsOf(places.bare()); src = items;
    if (evOf !== places.items()) { evOf = places.items(); ev = evidenceOf(evOf); }
    odd = new Map(runs.map(r => [r.key, clockOdd(r, ev)]));
    all = withSuggest(sectionsOf(items, runs, 'all'), ev, shiftOf);
    const some = keepParts(all, p => p.run).sort((a, b) => b.n - a.n || (a.day < b.day ? 1 : -1)), sg = keepParts(all, p => p.sg);
    if (!mode) mode = some.length ? 'run' : 'all'; if ((mode === 'run' && !some.length) || (mode === 'sg' && !sg.length)) mode = 'all';
    runCount = some.reduce((s, d) => s + d.parts.filter(p => p.lead).length, 0); sgDays = sg.length;
    sections = mode === 'run' ? some : mode === 'sg' ? sg : all; order = orderOf(sections);
    byDay = new Map(sections.map(s => [s.key, s]));
    let i = 0; for (const s of sections) for (const p of s.parts) { p.start = i; i += p.items.length; }
  }
  let runCount = 0, byDay = new Map(), odd = new Map();
  const shiftOf = run => (run.approx ? null : shifts.get(run.key) ?? (odd.get(run.key) ? null : 0));
  // 이름: 아는 것은 바로, 모르면 '…' 자리를 잡아 두고 그 칸 하나를 차례로 묻는다(그린 줄만, 같은 칸은 한 번).
  const nameJobs = new Map(); let nameLine = Promise.resolve();
  function putName(el, at) {
    const known = places.knownName(at); if (known !== null) { el.textContent = known; return; }
    const k = cellOf(at.lat, at.lon); el.innerHTML = waitInlineHtml();
    if (!nameJobs.has(k)) nameJobs.set(k, nameLine = nameLine.then(() => places.nameOfSpot(at)).catch(() => ''));
    void nameJobs.get(k).then(n => { el.textContent = n || NO_NAME; });
  }
  const dayText = d => spanText(d, d, seoulDateKey(new Date())) || '날짜 없음';

  function paintTop() {
    const line = cx.head('위치 없는 사진'), n = make('span', 'photos-nl-total', countText(places.total())); n.dataset.nlTotal = ''; line.append(n);
    // 줄 오른쪽 끝: 지금은 저장하는 동안의 수만. '원본에 적는 중 n장'은 적는 프로그램이 나오는 3단계에서 이 자리에 온다(그 전에는 적는다고 말하지 않는다).
    const go = make('span', 'photos-nl-busy'); go.dataset.nlBusy = ''; go.setAttribute('role', 'status'); line.append(go);
    const out = [line];
    if (runCount || sgDays) {
      const seg = make('span', 'ds-seg photos-nl-tabs'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '보기');
      for (const [id, text] of [runCount && ['run', `묶음 ${many(runCount)}`], sgDays && ['sg', `제안 ${many(sgDays)}일`], ['all', '전체']].filter(Boolean)) seg.append(button('ds-seg-btn', {'data-nl-mode': id, 'aria-pressed': String(mode === id)}, text));
      out.push(seg);
    }
    if (sgDays) out.push(button('secondary photos-nl-bulk', {'data-nl-bulk': ''}, '한꺼번에 넣기'));
    if (places.phoneNone) out.push(make('p', 'photos-muted photos-nl-phone', `폰에만 있는 사진 ${countText(places.phoneNone)}은 아직 여기서 넣을 수 없어요`));
    top.replaceChildren(...out); progress();
  }
  function progress() { const el = top.querySelector('[data-nl-busy]'), b = places.busy; if (el) el.textContent = b ? `저장 중 ${many(b.done)}/${many(b.n)}` : ''; }

  // ---- 날짜 칸 ----
  const shownOf = part => foldCount(part.items.length, cx.cols(), rows.get(part.key) || FOLD_ROWS);
  function fillGrid(grid, part, pool = null) {
    const n = shownOf(part), have = new Map([...grid.querySelectorAll('[data-photos-id]')].map(b => [b.dataset.photosId, b])), out = [];
    for (let k = 0; k < n; k++) { const it = part.items[k], el = have.get(it.id) || pool?.get(it.id) || cx.cell(it, part.start + k); el.dataset.photosOpen = String(part.start + k); out.push(el); }
    if (n < part.items.length) out.push(button('photos-nl-more', {'data-nl-more': part.key, 'aria-label': `사진 ${many(part.items.length - n)}장 더 보기`}, `+${many(part.items.length - n)}`));
    grid.replaceChildren(...out); return n;
  }
  function sectionEl(s, pool) {
    const el = make('section', 'photos-nl-day'); el.dataset.nlDay = s.key;
    const head = make('div', 'photos-day'); head.append(make('b', '', dayText(s.day)), make('span', '', `· ${countText(s.n)}`), button('photos-day-pick', {'data-nl-pick': s.key, 'aria-label': `${dayText(s.day)} 모두 선택`, hidden: ''}));
    el.append(head);
    for (const p of s.parts) {
      if (p.lead) {
        const h = shifts.get(p.run.key), off = odd.get(p.run.key), acts = make('div', 'head-btns'); acts.append(button('primary', {'data-nl-put': p.run.key, 'aria-label': `${headText(p.run.head)} ${countText(p.whole.length)} 위치 넣기`}, '위치 넣기')); // 공용 단추 줄(낮은 단추)
        const line = make('div', 'photos-nl-run'); line.dataset.nlRun = p.run.key;
        line.append(make('b', '', headText(p.run.head)), make('span', '', `${countText(p.whole.length)} · ${runWhen(p.whole, p.run.approx, (h || 0) * 3600000)}`));
        if (off || h !== undefined) line.append(button(`photos-nl-clock${h === undefined ? ' is-odd' : ''}`, {'data-nl-clock': p.run.key, 'aria-label': `시계 맞추기, ${headText(p.run.head)}`}, h === undefined ? '시계가 안 맞는 듯' : `시계 ${shiftText(h)}`));
        line.append(acts); el.append(line);
      }
      if (p.sg) {
        const line = make('div', 'photos-nl-sg'), name = make('b'); line.dataset.nlSg = p.key; line.innerHTML = PIN; putName(name, p.sg.at);
        const say = make('span'), [, near, rest] = /^(.*?)(에? 찍음)$/.exec(WHY[p.sg.why]); say.append(make('span', '', near), make('span', 'photos-nl-rest', rest), make('span', '', ` · ${countText(p.items.length)}`)); // 좁으면 '에 찍음'만 빠지고 '3시간 안 · 장수'는 늘 다 보인다
        line.append(name, say, button('secondary', {'data-nl-give': p.key, 'aria-label': `${countText(p.items.length)} 이 위치로`}, '이 위치로')); el.append(line);
      }
      const grid = cx.newGrid(); grid.dataset.nlPart = p.key; cells += fillGrid(grid, p, pool); el.append(grid);
    }
    return el;
  }
  function grow(pool = null) {
    const fresh = [];
    while (built < sections.length && cells < want) { const el = sectionEl(sections[built++], pool); fresh.push(el); }
    if (!fresh.length) return;
    list.append(...fresh);
    if (cells > PARK_OVER) park(fresh);
  }
  // 칸이 많으면: 잰 높이를 적어 두고 화면 밖 날은 브라우저가 그리지도 계산하지도 않게.
  function park(els) { const hs = els.map(e => e.getBoundingClientRect().height); els.forEach((e, i) => { e.style.containIntrinsicBlockSize = `auto ${hs[i]}px`; e.dataset.photosPark = ''; }); }
  function repark() { const els = [...list.children]; if (!els.some(e => 'photosPark' in e.dataset)) return; els.forEach(e => { delete e.dataset.photosPark; }); park(els); }
  function watch() {
    io?.disconnect(); io = null;
    if (built >= sections.length || !globalThis.IntersectionObserver) return;
    io = new IntersectionObserver(es => { if (!es.some(e => e.isIntersecting)) return; want = cells + STEP; grow(); cx.painted(); watch(); }, cx.near('800px 0px')); io.observe(foot);
  }

  function render() {
    if (places.failed) { io?.disconnect(); cx.bare(failHtml({text: '위치 없는 사진을 읽지 못했어요.', retry: 'data-nl-retry'})); return; }
    if (!places.full) { io?.disconnect(); cx.bare(waitHtml({rows: 4, h: 72})); return; }
    calc(); paintTop();
    const pool = new Map([...list.querySelectorAll('[data-photos-id]')].map(b => [b.dataset.photosId, b])), until = Math.max(STEP, Math.min(cells, want));
    list.replaceChildren(); built = cells = 0; want = until; grow(pool);
    if (!sections.length) list.innerHTML = emptyHtml('위치 없는 사진이 없어요');
    if (list.parentElement !== body || body.childElementCount !== 3) body.replaceChildren(top, list, foot);
    cx.painted(); watch();
  }
  const partOf = key => { for (const s of sections) for (const p of s.parts) if (p.key === key) return p; return null; };
  const runPart = key => { for (const s of sections) for (const p of s.parts) if (p.lead && p.run.key === key) return p; return null; };
  function openWin(open) { const mine = ++winTurn; void import('./photo-noloc-windows.js').then(m => { if (mine === winTurn && list.isConnected) win = open(m); }, () => {}); }
  const dayIds = key => { const s = byDay.get(key); return s ? s.ids ||= s.parts.flatMap(p => p.items.map(x => x.id)) : []; };
  return {
    render, progress,
    get order() { return order; },
    // 두 손가락·[－＋]·화면 폭으로 한 줄 칸 수가 바뀜: 접힌 묶음은 늘 꽉 찬 두 줄.
    resized() {
      if (!list.isConnected) return;
      cells = 0;
      for (const g of list.querySelectorAll('[data-nl-part]')) { const p = partOf(g.dataset.nlPart); if (p) cells += p.items.length > FOLD_OVER ? fillGrid(g, p) : p.items.length; }
      repark(); cx.painted();
    },
    paintPicks(on) {
      for (const b of body.querySelectorAll('[data-nl-put],[data-nl-give],[data-nl-bulk]')) b.disabled = on; // 고르는 동안 넣기는 아래 막대 하나(고른 것만) — 묶음 줄 단추가 묶음 전체를 열어 헷갈리지 않게
      for (const b of list.querySelectorAll('[data-nl-pick]')) { b.hidden = !on; b.setAttribute('aria-pressed', String(on && dayIds(b.dataset.nlPick).every(id => cx.select.has(id)))); }
    },
    click(b) {
      const D = b.dataset;
      if ('nlRetry' in D) { void places.ready({full: true}).then(render); return true; }
      if (D.nlMode) { if (mode !== D.nlMode) { mode = D.nlMode; want = STEP; cells = 0; cx.select.stop(); render(); window.scrollTo?.(0, 0); } return true; }
      if (D.nlMore) { const p = partOf(D.nlMore), g = b.closest('[data-nl-part]'); rows.set(D.nlMore, (rows.get(D.nlMore) || FOLD_ROWS) + MORE_ROWS); cells += fillGrid(g, p) - foldCount(p.items.length, cx.cols(), rows.get(D.nlMore) - MORE_ROWS); const day = g.closest('[data-nl-day]'); if ('photosPark' in day.dataset) { delete day.dataset.photosPark; park([day]); } cx.painted(); return true; }
      if (D.nlPick) { cx.select.toggle(dayIds(D.nlPick), {anchor: false}); cx.painted(); return true; }
      if (D.nlPut) { const p = runPart(D.nlPut); if (p) cx.pick(scopesOf(p.run, src, runs), b); return true; }
      if (D.nlGive) { const p = partOf(D.nlGive); if (p?.sg) cx.give(p.items, p.sg.at, places.knownName(p.sg.at) || ''); return true; }
      if (D.nlClock) { const p = runPart(D.nlClock); if (p) openWin(m => m.openClock({run: p.run, items: p.whole, ev, shift: shifts.get(p.run.key) ?? guessShift(p.run, ev), photo: cx.photo, name: putName, trigger: b, done: h => { shifts.set(p.run.key, h); render(); }})); return true; }
      if ('nlBulk' in D) { openWin(m => m.openBulk({groups: all.flatMap(s => s.parts.filter(p => p.sg).map(p => ({day: dayText(s.day), at: p.sg.at, why: p.sg.why, items: p.items}))), photo: cx.photo, name: putName, trigger: b, done: sets => { cx.giveSets(sets); window.scrollTo?.(0, 0); }})); return true; }
      return false;
    },
    close() { winTurn++; win?.close(); win = null; io?.disconnect(); io = null; list.replaceChildren(); built = cells = 0; },
    reset() { io?.disconnect(); io = null; mode = ''; rows.clear(); shifts.clear(); nameJobs.clear(); winTurn++; win?.close(); win = null; all = []; sgDays = 0; ev = evOf = null; sections = []; order = []; runs = []; src = null; want = STEP; list.replaceChildren(); },
  };
}
