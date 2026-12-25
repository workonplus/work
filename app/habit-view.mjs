// HABITAPPLY(확정 시안 docs/design/approved/habit-view.html, 사용자 결정 12/15: 카드 안 '가 다 펼침' · 식사 목표 4개 다 · 습관별 설정 화면):
// 습관 시트의 세 화면(카드 목록 · 세부(‹ 습관, 월 달력) · 설정([수정])) 글을 만드는 한 곳. 순수 함수(DOM·서버·저장 없음) — 상태·누름은 home-repeat.js.
// 글 구조·계산은 시안 파일의 함수(view·cardHtml·calHtml·editHtml)를 그대로 옮겼다. 클래스 이름은 시안 이름 앞에 'hv-'만 붙인다
// (앱 공용 이름 .card·.bar·.today 등과 부딪히지 않게, 모양은 journal.css '.hv' 한 곳). 시안과 똑같은지는 tests/app-e2e/habit-view-match.spec.mjs가 본다.
// 서버 값 → 시안 자료:
//   식사(meal)      = 기록 줄 items의 kcal·탄·단·지 합(하루), 목표 = fields.goal(4개 다, 단백질은 '이상').
//   음주(drink)     = 했음 줄 = 마신 날, 단계 = 했음 줄 num(1 조금·2 적당히·3 많이). 단계 없는 옛 기록(num 없음)은 '적당히'로 보인다(서버 값은 그대로).
//   거리(distance)  = 기록 줄 meters·seconds 합(하루). 주 n회 = per_week.
//   무게(sets)      = 했음 줄 = 한 날(칠하기). 옛 무게·횟수 기록 줄은 그대로 두고 보이지 않는다.
//   숫자 목표 체크  = 했음 줄 num(걸음 등), 목표 = fields.goal.num.
//   걷기(steps)     = 기록 줄 data(걸음·거리·운동 시간, 요청 4321번), 기록 줄이 없는 날은 전에 손으로 적은 했음 줄 num. 그림은 숫자 목표 체크와 같다.
//   그 밖의 체크    = 했음 줄 = 한 날(칠하기).
import {addDays, weekStartOf, isoWeekday, viewWeekIndex, WEEK_HEAD_NAMES, mealGoalOf, checkGoalOf, isLog, mealBaseOf, mealBand, MEAL_MAINT_KEY} from './repeat-model.mjs';
import {stepsValue, dayParts, fromPhone} from './repeat-steps-model.mjs';
import {emptyHtml} from './wait-state.js'; // 빈 칸 글은 공용 없음 부품(모양은 시안 empty-line — journal.css [data-hv-empty])

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const WD = WEEK_HEAD_NAMES; // 화면 주 순서 '일'…'토'(repeat-model 한 곳)
const wd = viewWeekIndex; // 화면 주의 몇째 칸(일=0)
const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const range = (from, n) => Array.from({length: n}, (_, i) => addDays(from, i));
const fmt = v => Math.round(v).toLocaleString('ko-KR');
const k1 = v => (v >= 10000 ? (Math.round(v / 1000) / 10).toLocaleString('ko-KR') + '만' : fmt(v)); // 만 단위 위만 줄임(1.1만), 그 아래는 숫자 그대로
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const f1 = v => (Math.round(v * 10) / 10).toLocaleString('ko-KR');

export const DRINK_LEVELS = Object.freeze(['', '조금', '적당히', '많이']);
export const DRINK_DEFAULT_LEVEL = 2; // 단계 없는 옛 음주 기록이 보이는 단계(사용자 결정 전 기본 — PR 댓글 '명진 결정 필요')
export const drinkLevelOf = check => { const n = Math.round(Number(check?.num)); return n >= 1 && n <= 3 ? n : DRINK_DEFAULT_LEVEL; };
export const nextDrinkLevel = cur => ((cur || 0) + 1) % 4; // 조금 → 적당히 → 많이 → 안 마심(0)

const MEAL_KEYS = [{id: 'kcal', n: '열량', u: 'kcal'}, {id: 'carb_g', n: '탄수', u: 'g'}, {id: 'protein_g', n: '단백질', u: 'g', min: true}, {id: 'fat_g', n: '지방', u: 'g'}];

// 서버 모양 → 시안 모양(띠 색·그림). 숫자 목표가 있는 체크 = 'check'(걸음), 그 밖의 체크 = 'read'(칠하기).
export function habitKind(track) {
  const s = track?.shape;
  if (s === 'meal' || s === 'drink' || s === 'distance' || s === 'sets') return s;
  return checkGoalOf(track) ? 'check' : 'read';
}
// 주 n회 목표(거리·무게·체크 주 몇 번). 매일 = 7, 요일 = 요일 수, 정하지 않음 = 3(시안 동그라미 수).
export function perOf(track) {
  if (track?.cadence === 'weekly_n') return Math.min(7, Math.max(1, Math.round(num(track.per_week)) || 1));
  if (track?.cadence === 'daily') return 7;
  if (track?.cadence === 'weekdays') return Math.max(1, (track.weekdays || []).length);
  return 3;
}

// 화면이 이미 읽어 둔 서버 기록 → 시안 자료 모양. data = {done: Set<day>, checks: Map<day,{num}>, entries: [기록 줄]}.
export function habitData(track, {done = new Set(), checks = new Map(), entries = []} = {}) {
  const kind = habitKind(track), mine = entries.filter(e => e.track_id === track.id);
  const out = {kind, done, MEAL: {}, DRINK: {}, RUN: {}, STEPS: {}, WALK: null, goal: null, mealGoal: {}, mealBase: null};
  if (kind === 'meal') {
    for (const e of mine) for (const it of e.data?.items || []) {
      const v = out.MEAL[e.day] ||= [0, 0, 0, 0];
      MEAL_KEYS.forEach((k, i) => { v[i] += num(it[k.id]); });
    }
    const g = mealGoalOf(track) || {};
    MEAL_KEYS.forEach((k, i) => { out.mealGoal[i] = g[k.id] > 0 ? g[k.id] : null; });
    out.mealBase = mealBaseOf(g); // 요청 4886: 달력 색 구간의 기준(유지 칼로리, 없으면 목표 kcal)
  }
  if (kind === 'drink') for (const d of done) out.DRINK[d] = drinkLevelOf(checks.get(d));
  if (kind === 'distance') for (const e of mine) {
    const r = out.RUN[e.day] ||= {km: 0, min: 0};
    r.km += num(e.data?.meters) / 1000; r.min += num(e.data?.seconds) / 60;
  }
  if (kind === 'check') {
    out.goal = checkGoalOf(track);
    if (track.shape === 'steps') {
      const byDay = new Map(mine.map(e => [e.day, e]));
      out.WALK = {};
      for (const d of new Set([...byDay.keys(), ...checks.keys()])) { const v = stepsValue(byDay.get(d), checks.get(d)); if (v) { out.WALK[d] = v; if (v.steps != null) out.STEPS[d] = v.steps; } }
    } else for (const [d, c] of checks) if (c && c.num != null && c.num !== '' && Number.isFinite(Number(c.num))) out.STEPS[d] = Number(c.num);
  }
  return out;
}
const hasAny = o => Object.keys(o).length > 0;
export function isEmpty(H) {
  if (H.kind === 'drink' || H.kind === 'sets') return false; // 카드 달력이 곧 적는 칸 — 기록이 없어도 보인다
  if (H.kind === 'meal') return !hasAny(H.MEAL);
  if (H.kind === 'distance') return !hasAny(H.RUN);
  if (H.kind === 'check') return !hasAny(H.WALK || H.STEPS);
  return H.done.size === 0;
}

// ---------- 그림 조각(시안 함수 그대로) ----------
const ctxOf = today => ({TODAY: today, L7: range(addDays(today, -6), 7), W8: Array.from({length: 8}, (_, i) => addDays(weekStartOf(today), (i - 7) * 7))});
const dlv = v => (v ? `hv-on${v > 1 ? ' hv-lv' + v : ''}` : '');
const dayNum = d => (d.slice(8) === '01' ? md(d) : +d.slice(8));
// 목표 대비 %(요청 4314, 사용자 결정 12/13: 9,900/10,000 = 99%, 넘으면 넘은 만큼 120%). 목표가 없거나 0, 기록이 없으면 null(그리지 않음).
// 버림: 모자란 값이 반올림으로 100%가 되지 않게.
export const goalPct = (v, g) => (v != null && g > 0 ? Math.floor((v * 100) / g) : null);
// 막대 아래 % 한 줄(달리기의 'n회' 줄과 같은 모양). 목표를 채운 칸은 진하게.
function pctRow(vals, goal, cols) {
  const ps = vals.map(v => goalPct(v, goal));
  if (ps.every(p => p == null)) return '';
  return `<div class="hv-axis hv-cnt" data-hv-goal-pct style="${cols}">${ps.map(p => `<span>${p == null ? '' : p >= 100 ? `<b>${p}%</b>` : `${p}%`}</span>`).join('')}</div>`;
}
const cmpRow = (label, vis, total) => `<div class="hv-cmp"><span class="hv-cmp-l">${label}</span>${vis}<span class="hv-cmp-v">${total}</span></div>`;
const dots = (n, per) => `<span class="hv-dots" aria-label="${n}/${per}">${Array.from({length: per}, (_, i) => `<i class="${i < n ? 'hv-f' : ''}"></i>`).join('')}</span>`;
const state = (v, g) => { if (v == null || !g) return ''; const r = v / g; return r < 0.9 ? 'under' : r > 1.1 ? 'over' : 'ok'; };
const pre = s => (s ? `hv-${s}` : '');
// 식사 색 = 좋고 나쁨: ok(초록) 좋음, over(노랑) 안 좋음 — 단백질은 부족, 나머지는 넘침, under(파랑) 열량·탄수·지방을 덜 먹음
const mealState = (i, v, g) => { if (v == null || !g) return ''; const r = v / g; if (MEAL_KEYS[i].min) return r < 0.9 ? 'over' : 'ok'; return r < 0.9 ? 'under' : r > 1.1 ? 'over' : 'ok'; };

function mealToday(H, C) {
  const v = H.MEAL[C.TODAY]; if (!v) return '<div class="hv-meta">오늘 기록 없음</div>';
  return '<div class="hv-td">' + MEAL_KEYS.map((k, i) => {
    const g = H.mealGoal[i], r = g ? v[i] / g : 0, st = !g ? '' : k.min ? (r >= 0.9 ? 'ok' : '') : r > 1.1 ? 'over' : '';
    return `<div class="hv-td-i"><span class="hv-td-l">${k.n}</span><span class="hv-td-v ${pre(st)}"><b>${fmt(v[i])}</b>${g ? `<i>/${fmt(g)}</i>` : ''}</span>${g ? `<span class="hv-td-b"><i class="${pre(st)}" style="width:${Math.min(r, 1) * 100}%"></i></span>` : ''}</div>`;
  }).join('') + '</div>';
}
function mealTrend(H, C) {
  const days = C.L7.map(d => ({d, v: H.MEAL[d] || null})), done = days.filter(x => x.v && x.d !== C.TODAY), n = done.length;
  let keys = MEAL_KEYS.map((_, i) => i).filter(i => H.mealGoal[i]);
  const noGoal = !keys.length; if (noGoal) keys = [0]; // 목표가 하나도 없으면 열량 줄만(막대 높이는 7일 중 가장 큰 날 기준)
  let h = '<div class="hv-mt"><span></span>' + days.map(x => `<span class="hv-h${x.d === C.TODAY ? ' hv-today' : ''}">${WD[wd(x.d)]}<br>${+x.d.slice(8)}</span>`).join('') + '<span></span>';
  keys.forEach(i => {
    const k = MEAL_KEYS[i], g = H.mealGoal[i] || Math.max(1, ...days.map(x => (x.v ? x.v[i] : 0))) / 1.5 * 1.0;
    const ss = days.map(x => (!x.v ? 'none' : x.d === C.TODAY ? 'today' : noGoal ? '' : mealState(i, x.v[i], g)));
    h += `<span class="hv-rl">${k.n}</span>` + days.map((x, j) => `<span class="hv-tb ${pre(ss[j])}" title="${md(x.d)} ${k.n} ${x.v ? fmt(x.v[i]) + k.u + (noGoal ? '' : ' / 목표 ' + fmt(g)) : '기록 없음'}">${x.v ? `<i style="height:${Math.min(x.v[i] / g, 1.5) / 1.5 * 100}%"></i>` : ''}${noGoal ? '' : `<s style="bottom:${100 / 1.5}%"></s>`}</span>`).join('')
      + `<span class="hv-cnt">${noGoal ? '' : `${ss.filter(s => s === 'ok').length}/${n}${n ? `<i title="${k.n} 지난 날 평균 · 목표 대비">${goalPct(done.reduce((a, x) => a + x.v[i], 0) / n, H.mealGoal[i])}%</i>` : ''}`}</span>`;
  });
  return h + '</div>';
}
// 걷기 오늘 줄(안 A: 걸음 · 거리 · 운동 시간 한 줄).
function walkToday(H, C) {
  const [a, ...rest] = dayParts(H.WALK[C.TODAY]);
  return a ? `<div class="hv-walk" data-walk-today><b>${esc(a)}</b>${rest.map(x => ` · ${esc(x)}`).join('')}</div>` : '<div class="hv-meta" data-walk-today>오늘은 아직 안 들어왔어요</div>';
}
// 꼬리표: 가장 최근에 폰에서 온 날의 앱 이름(예: 삼성 헬스).
function walkSource(H) {
  const day = H.WALK && Object.keys(H.WALK).filter(d => fromPhone(H.WALK[d]) && H.WALK[d].app).sort().at(-1);
  return day ? H.WALK[day].app : '';
}
// 걷기 달력 아래: 이 달 합계·하루 평균.
function walkMonth(H, month, read) {
  if (!read) return '<div class="hv-meta" data-walk-month>&nbsp;</div>'; // 아직 안 읽은 달: 자리만
  const v = Object.keys(H.WALK).filter(d => d.slice(0, 7) === month && H.STEPS[d] != null).map(d => H.STEPS[d]), sum = v.reduce((a, b) => a + b, 0);
  return `<div class="hv-meta" data-walk-month>${v.length ? `이 달 ${fmt(sum)}걸음 · 하루 평균 ${fmt(sum / v.length)}` : '이 달 기록 없음'}</div>`; // 줄 자리는 늘 있다(요청 5175)
}
function dayGrid(C, {hit, label, weeks = 4, due = () => false}) {
  let h = '<div class="hv-wg"><span></span>' + WD.map(x => `<span class="hv-h">${x}</span>`).join('') + '<span></span>';
  for (let w = 8 - weeks; w < 8; w++) {
    const ds = range(C.W8[w], 7);
    h += `<span class="hv-rl">${md(C.W8[w])}~</span>`;
    h += ds.map(d => {
      if (d > C.TODAY) return '<span class="hv-dc hv-future"></span>';
      const v = hit(d), cls = v.on ? `hv-on${v.lv ? ' hv-lv' + v.lv : ''}` : due(d) ? 'hv-due' : '';
      return `<span class="hv-dc ${cls}${d === C.TODAY ? ' hv-today' : ''}" title="${md(d)} ${v.on ? (v.tip || '함') : '안 함'}">${v.txt || ''}</span>`;
    }).join('');
    h += `<span class="hv-sum">${label(ds.filter(d => d <= C.TODAY))}</span>`;
  }
  return h + '</div>';
}
// 음주 최근 5주 달력. 칸을 누르면 조금 → 적당히 → 많이 → 안 마심(data-hv-drink).
function drinkCal(H, C, id) {
  let h = '<div class="hv-dcal">' + WD.map(x => `<span class="hv-h">${x}</span>`).join('');
  for (const d of range(C.W8[3], 35)) {
    const v = H.DRINK[d], day = dayNum(d);
    h += d > C.TODAY ? `<span class="hv-dc hv-future">${day}</span>` : `<button type="button" class="hv-dc ${dlv(v)}${d === C.TODAY ? ' hv-today' : ''}" data-hv-drink="${d}" data-repeat-track="${esc(id)}" title="${md(d)} ${v ? DRINK_LEVELS[v] : '안 마심'}" aria-label="${md(d)} ${v ? DRINK_LEVELS[v] : '안 마심'}">${day}</button>`;
  }
  return h + '</div>';
}
// 무게 최근 5주 달력: 한 날은 칠함, 오른쪽 = 그 주 횟수. 칸을 누르면 함 ↔ 안 함(data-hv-paint).
function setsCal(H, C, per, id) {
  let h = '<div class="hv-dcal hv-wc">' + WD.map(x => `<span class="hv-h">${x}</span>`).join('') + '<span class="hv-h"></span>';
  for (let w = 3; w < 8; w++) {
    const ds = range(C.W8[w], 7);
    h += ds.map(d => { const day = dayNum(d), on = H.done.has(d);
      return d > C.TODAY ? `<span class="hv-dc hv-future">${day}</span>` : `<button type="button" class="hv-dc ${on ? 'hv-on hv-lv3' : ''}${d === C.TODAY ? ' hv-today' : ''}" data-hv-paint="${d}" data-repeat-track="${esc(id)}" aria-label="${md(d)} ${on ? '함' : '안 함'}">${day}</button>`; }).join('');
    const n = ds.filter(d => d <= C.TODAY && H.done.has(d)).length;
    h += `<span class="hv-wn${n >= per ? ' hv-hit' : ''}">${n}회</span>`;
  }
  return h + '</div>';
}
function weekBars(C, {vals, hits, fmtv, cnt}) {
  const top = Math.max(...vals, 1), cols = `grid-template-columns:repeat(${vals.length},minmax(0,1fr))`;
  return `<div class="hv-bars" style="${cols}">${vals.map((v, i) => `<span class="hv-bar${hits[i] ? ' hv-hit' : ''}${!v ? ' hv-none' : ''}${i === vals.length - 1 ? ' hv-today' : ''}" style="height:${v / top * 100}%" title="${md(C.W8[i])} 주 ${fmtv(v)}km${cnt ? ` · ${cnt[i]}회` : ''}"><b>${v ? fmtv(v) : ''}</b></span>`).join('')}</div>`
    + (cnt ? `<div class="hv-axis hv-cnt" style="${cols}">${cnt.map((c, i) => `<span>${c ? (hits[i] ? `<b>${c}회</b>` : `${c}회`) : ''}</span>`).join('')}</div>` : '')
    + `<div class="hv-axis" style="${cols}">${C.W8.map((w, i) => `<span class="${i === 7 ? 'hv-today' : ''}">${i === 7 ? '이번 주' : md(w)}</span>`).join('')}</div>`;
}
function dayBars(C, {days, val, goal, unit}) {
  const vals = days.map(val), top = Math.max(goal || 0, ...vals.map(v => v || 0)), cols = `grid-template-columns:repeat(${days.length},minmax(0,1fr))`;
  return `<div class="hv-bars" style="${cols}">${goal ? `<i class="hv-goal" style="bottom:${goal / top * 100}%" role="img" aria-label="목표 ${k1(goal)}"></i>` : ''}${days.map((d, i) => { const v = vals[i];
    return `<span class="hv-bar${v != null && goal && v >= goal ? ' hv-hit' : ''}${v == null ? ' hv-none' : ''}${d === C.TODAY ? ' hv-today' : ''}" style="height:${v == null ? 0 : v / top * 100}%" title="${md(d)} ${v == null ? '안 적음' : fmt(v) + esc(unit)}"><b>${v == null ? '' : k1(v)}</b></span>`; }).join('')}</div>`
    + pctRow(vals, goal, cols)
    + `<div class="hv-axis" style="${cols}">${days.map(d => `<span class="${d === C.TODAY ? 'hv-today' : ''}">${WD[wd(d)]}<br>${+d.slice(8)}</span>`).join('')}</div>`;
}
function stepWeeks(H, C, goal, unit) { // 최근 5주: 주마다 하루 평균(오늘은 진행 중이라 뺌)
  const ws = C.W8.slice(3), vals = ws.map(w => { const ds = range(w, 7).filter(d => d < C.TODAY && H.STEPS[d] != null); return ds.length ? ds.reduce((a, d) => a + H.STEPS[d], 0) / ds.length : null; });
  const top = Math.max(goal, ...vals.map(v => v || 0)), cols = `grid-template-columns:repeat(${ws.length},minmax(0,1fr))`, L = ws.length - 1;
  return `<div class="hv-bars" style="${cols}"><i class="hv-goal" style="bottom:${goal / top * 100}%" role="img" aria-label="목표 ${k1(goal)}"></i>${vals.map((v, i) => `<span class="hv-bar${v != null && v >= goal ? ' hv-hit' : ''}${v == null ? ' hv-none' : ''}${i === L ? ' hv-today' : ''}" style="height:${v == null ? 0 : v / top * 100}%" title="${md(ws[i])}~ 하루 평균 ${v == null ? '기록 없음' : fmt(v) + esc(unit)}"><b>${v == null ? '' : k1(v)}</b></span>`).join('')}</div>`
    + pctRow(vals, goal, cols)
    + `<div class="hv-axis" style="${cols}">${ws.map((w, i) => `<span class="${i === L ? 'hv-today' : ''}">${i === L ? '이번 주' : md(w) + '~'}</span>`).join('')}</div>`;
}
function gauge(label, v, g, txt) {
  const M = 1.5, st = state(v, g), pos = g && v != null ? Math.min(v / g, M) / M * 100 : 0;
  return `<div class="hv-gg"><span class="hv-gg-l">${label}</span><span class="hv-gg-t${g ? '' : ' hv-off'}">${g ? `<i class="hv-gg-band" style="left:${0.9 / M * 100}%;width:${0.2 / M * 100}%"></i>${v != null ? `<i class="hv-gg-m ${pre(st)}" style="left:${pos}%"></i>` : ''}` : ''}</span><span class="hv-gg-v ${pre(st)}">${txt}</span></div>`;
}
function streak(set, today) { let d = set.has(today) ? today : addDays(today, -1), n = 0; while (set.has(d)) { n++; d = addDays(d, -1); } return n; }
const weekSum = (map, C, w, f) => range(C.W8[w], 7).filter(d => map[d] && d <= C.TODAY).reduce((a, d) => a + f(map[d]), 0);
const weekCount = (map, C, w) => range(C.W8[w], 7).filter(d => map[d] && d <= C.TODAY).length;

// 습관 하나 → {verdict, full}. 기록이 하나도 없으면 null(카드 = 제목 줄 + '아직 기록 없음').
export function habitView(track, H, today) {
  if (isEmpty(H)) return null;
  const C = ctxOf(today), id = track.id;
  switch (H.kind) {
    case 'meal': return {verdict: mealToday(H, C), full: mealTrend(H, C)};
    case 'drink': return {verdict: '', full: drinkCal(H, C, id)};
    case 'distance': {
      const per = perOf(track), vals = C.W8.map((_, w) => weekSum(H.RUN, C, w, x => x.km)), cnt = C.W8.map((_, w) => weekCount(H.RUN, C, w));
      return {verdict: cmpRow('이번 주', dots(cnt[7], per), f1(vals[7]) + 'km') + cmpRow('지난주', dots(cnt[6], per), f1(vals[6]) + 'km'),
        full: weekBars(C, {vals, hits: cnt.map(c => c >= per), fmtv: f1, cnt})};
    }
    case 'sets': return {verdict: '', full: setsCal(H, C, perOf(track), id)};
    case 'check': {
      const unit = H.WALK ? '걸음' : track.fields?.number_unit || '', p7 = range(addDays(C.TODAY, -7), 7).filter(d => H.STEPS[d] != null);
      const avg = p7.length ? p7.reduce((a, d) => a + H.STEPS[d], 0) / p7.length : null;
      return {verdict: (H.WALK ? walkToday(H, C) : '') + gauge('지난 7일', avg, H.goal, avg == null ? '기록 없음' : `하루 ${k1(avg)}${esc(unit)}${H.goal > 0 ? ` · ${goalPct(avg, H.goal)}%` : ''}`),
        full: dayBars(C, {days: C.L7, val: d => H.STEPS[d] ?? null, goal: H.goal, unit}) + stepWeeks(H, C, H.goal, unit)};
    }
    default: {
      const set = H.done, s = streak(set, C.TODAY), last = range(addDays(C.TODAY, -6), 7).filter(d => set.has(d)).length, prev = range(addDays(C.TODAY, -13), 7).filter(d => set.has(d)).length;
      const due = d => !isLog(track) && (track.cadence === 'weekdays' ? (track.weekdays || []).includes(isoWeekday(d)) : track.cadence !== 'weekly_n');
      return {verdict: cmpRow('최근 7일', dots(last, 7), `연속 ${s}일`) + cmpRow('그 전 7일', dots(prev, 7), ''),
        full: dayGrid(C, {hit: d => ({on: set.has(d), lv: 3}), label: ds => `${ds.filter(d => set.has(d)).length}/${ds.length}일`, due})};
    }
  }
}

// ---------- 화면 ----------
const head = (t, src = '') => `<button type="button" class="hv-c-head" data-repeat-card="${esc(t.id)}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" aria-label="${esc(t.name)} 자세히"><span class="hv-c-name">${esc(t.name)}</span><span class="hv-c-sp"></span>${src ? `<span class="hv-c-src">${esc(src)}</span>` : ''}<span class="hv-c-go" aria-hidden="true">›</span></button>`;
// note = 걷기 습관의 안내 한 줄 자리(repeat-steps.js noteHtml, 다른 습관은 '').
export function cardHtml(track, H, today, note = '') {
  const v = habitView(track, H, today), sh = H.kind;
  if (!v) return `<li class="hv-card" data-shape="${sh}" data-repeat-card-item="${esc(track.id)}" data-reorder-id="${esc(track.id)}">${head(track)}${emptyHtml('아직 기록 없음', {attrs: 'data-hv-empty'})}${note}</li>`;
  return `<li class="hv-card" data-shape="${sh}" data-repeat-card-item="${esc(track.id)}" data-reorder-id="${esc(track.id)}">${head(track, walkSource(H))}<div class="hv-c-body">${v.verdict ? `<div class="hv-verdict">${v.verdict}</div>` : ''}${v.full}${note}</div></li>`;
}
// 카드 목록 화면(머리 '습관' + [+ 습관] + 카드들).
export const listHeadHtml = () => '<div class="hv-sheet-head"><b>습관</b><span class="hv-sp"></span></div>';
export const cardsHtml = cards => `<ul class="hv-cards">${cards.join('')}</ul>`;

const CAL_TAP = {drink: 'drink', sets: 'paint', read: 'paint'};
// 세부 달력(그 달). 음주·무게·체크(칠하기)는 칸을 눌러 바로 바꾸고, 식사·거리·숫자 칸 습관은 칸을 누르면 그날 기록 칸(pick, 지금 동작 그대로).
export function calHtml(track, H, month, today, picked = '', read = true) {
  const first = `${month}-01`;
  const tap = CAL_TAP[H.kind], fields = Object.keys(track.fields || {}).length > 0, id = esc(track.id);
  let x = '<div class="hv-cal">' + WD.map(w => `<span class="hv-wd">${w}</span>`).join('');
  // 늘 여섯 주 자리(42칸): 달마다 주 수(4~6)가 달라도 창 높이가 같아 ‹ › 가 제자리에 있다(요청 5175). 남는 칸은 다음 달 날짜(흐린 칸).
  for (const d of range(weekStartOf(first), 42)) {
    const inM = d.slice(0, 7) === month, live = read && inM && d <= today, cls = `${inM ? '' : ' hv-out'}${d > today ? ' hv-fut' : ''}${d === today ? ' hv-today' : ''}`;
    if (tap && !(H.kind === 'read' && fields)) {
      const on = H.kind === 'drink' ? dlv(H.DRINK[d]) : H.done.has(d) ? 'hv-on hv-lv3' : '';
      const lab = H.kind === 'drink' ? (H.DRINK[d] ? DRINK_LEVELS[H.DRINK[d]] : '안 마심') : H.done.has(d) ? '함' : '안 함';
      x += live
        ? `<button type="button" data-hv-${tap}="${d}" data-repeat-track="${id}" class="hv-cd hv-dc ${on}${cls}" style="height:auto;align-items:flex-start;justify-content:flex-start" aria-label="${md(d)} ${lab}"><span style="color:inherit">${+d.slice(8)}</span></button>`
        : `<span class="hv-cd hv-dc ${on}${cls}" style="height:auto;align-items:flex-start;justify-content:flex-start"><span style="color:inherit">${+d.slice(8)}</span></span>`;
      continue;
    }
    const val = H.kind === 'meal' ? H.MEAL[d] && k1(H.MEAL[d][0]) : H.kind === 'distance' ? H.RUN[d] && f1(H.RUN[d].km) + 'km'
      : H.kind === 'check' ? H.STEPS[d] != null && k1(H.STEPS[d]) : H.done.has(d) && '✓';
    // 요청 4886: 식사 칸은 기준(유지 칼로리) 대비 구간 색 — 감량 초록·증가 빨강(많이 벗어날수록 진하게), 유지는 칠하지 않음. 기준이 없으면 옛 모양(hv-on).
    const mb = H.kind === 'meal' && val ? mealBand(H.MEAL[d][0], H.mealBase) : null;
    const inner = `<span>${+d.slice(8)}</span>${val ? `<b>${val}</b>` : ''}`, onc = `${cls}${mb ? ` hv-mb hv-mb-${mb.band}${mb.level || ''}` : val && !(H.WALK && H.STEPS[d] < H.goal) ? ' hv-on' : ''}`; // 걷기는 목표를 넘긴 날만 칠한다
    // 날짜를 누르면 그날 기록 칸(홈 칸과 같은 공용 칸 부품) — 지난 날도 넣고 고친다. 미래 날짜·다른 달 칸은 누르지 않는다.
    x += live ? `<button type="button" class="hv-cd${onc}" data-repeat-day="${d}" data-repeat-track="${id}" aria-expanded="${d === picked}"${d === today ? ' aria-current="date"' : ''} aria-label="${md(d)} 기록">${inner}</button>`
      : `<span class="hv-cd${onc}">${inner}</span>`;
  }
  return x + '</div>';
}
// 요청 4886: 달력 아래 범례 한 줄 — 칩만(감량 초록 3단계·유지 무색·증가 빨강 3단계).
const mealLegend = `<div class="hv-mlg" data-hv-meal-legend><span class="hv-mlg-c"><i class="hv-mb-down1"></i><i class="hv-mb-down2"></i><i class="hv-mb-down3"></i>감량</span><span class="hv-mlg-c"><i class="hv-mb-keep"></i>유지</span><span class="hv-mlg-c"><i class="hv-mb-up1"></i><i class="hv-mb-up2"></i><i class="hv-mb-up3"></i>증가</span></div>`;
// 세부 화면(한 겹 묶음 data-repeat-item, 모양 없음 display:contents): 머리(‹ 습관 · 이름 · [수정]) + 판단 줄 + 그림(달력만 쓰는 모양은 빼고) + 달 넘기기 + 달력 + 그날 기록 칸(pickHtml).
export function detailHtml(track, H, {month, today, monthLabel, canNext, picked = '', pickHtml = '', note = '', monthRead = true, monthNote = ''}) {
  const v = habitView(track, H, today), sh = H.kind, calOnly = sh === 'drink' || sh === 'sets' || sh === 'read';
  return `<div class="hv-top" data-repeat-item="${esc(track.id)}"><div class="hv-detail-head hv-card" data-shape="${sh}" style="border-left:0"><button type="button" class="hv-row-act" data-repeat-detail-back aria-label="습관 목록으로">‹ 습관</button><b class="hv-c-name">${esc(track.name)}</b><span class="hv-c-sp"></span><button type="button" class="hv-row-act" data-repeat-edit="${esc(track.id)}">수정</button></div>`
    + `<div class="hv-detail-body hv-card" data-shape="${sh}" style="border-left:0">${v ? `${v.verdict ? `<div class="hv-verdict">${v.verdict}</div>` : ''}${calOnly ? '' : v.full}` : '<div class="hv-meta">아직 기록 없음</div>'}${note}`
    + `<div class="hv-cal-head"><button type="button" class="hv-row-act" data-repeat-month="-1" aria-label="이전 달">‹</button><b data-repeat-month-label>${esc(monthLabel)}</b><button type="button" class="hv-row-act" data-repeat-month="1" aria-label="다음 달"${canNext ? '' : ' disabled'}>›</button>${monthNote ? `<span class="hv-cal-note" data-repeat-month-note>${monthNote}</span>` : ''}</div>${calHtml(track, H, month, today, picked, monthRead)}${H.kind === 'meal' && H.mealBase ? mealLegend : ''}${H.WALK ? walkMonth(H, month, monthRead) : ''}${pickHtml}</div></div>`;
}

// ---------- 설정([수정]) 화면 ----------
// 시안 editHtml 그대로: 이름 · 적는 것 · 모양별 줄(식사 하루 목표 4칸 · 음주 목표·적는 법 · 주 n회 − + · 걸음 하루 목표 · 독서 자주) + [휴지통으로] [취소] [저장].
// draft = {name, per, goal, cad, g0..g3}(화면 메모리, home-repeat.js sheet.form.draft). 저장 값 만들기는 editValue.
const MEAL_GOAL_IDS = MEAL_KEYS.map(k => k.id);
export function editDraft(track) {
  const g = mealGoalOf(track) || {}, d = {name: track.name, per: track.cadence === 'daily' && habitKind(track) === 'read' ? 3 : perOf(track), // 매일 독서에서 '주 몇 번'을 고르면 3부터
    goal: checkGoalOf(track) ?? '', cad: track.cadence};
  MEAL_GOAL_IDS.forEach((k, i) => { d['g' + i] = g[k] ?? ''; });
  d.maint = g[MEAL_MAINT_KEY] ?? '';
  return d;
}
const unitOf = track => (track.shape === 'steps' ? '걸음' : track.fields?.number_unit || '');
const kindText = (track, kind) => {
  if (track.shape === 'steps') return '하루 걸음·거리·운동 시간';
  if (track.shape === 'check' && 'number_unit' in (track.fields || {})) return track.fields.number_unit === '보' ? '하루 걸음 수' : `하루 ${track.fields.number_unit || '숫자'}`;
  return {meal: '먹은 음식', drink: '마신 날(조금·적당히·많이)', distance: '거리·시간', sets: '한 날 칠하기', read: '한 날 칠하기'}[kind];
};
const edRow = (l, body, note = '') => `<div class="hv-ed-row"><span class="hv-ed-l">${l}</span><div class="hv-ed-v">${body}${note ? `<span class="hv-ed-n">${note}</span>` : ''}</div></div>`;
const stepper = v => `<span class="hv-ed-step"><button type="button" data-hv-step="-1" aria-label="줄이기">−</button><b>${v}</b><button type="button" data-hv-step="1" aria-label="늘리기">+</button></span>`;
const CAD_NAMES = {daily: '매일', weekly_n: '주 몇 번', weekdays: '요일', log: '정하지 않음'};
export function editHtml(track, e, {canTrash = true, error = ''} = {}) {
  const kind = habitKind(track); let b = '';
  b += edRow('이름', `<input class="hv-ed-in" data-hv-f="name" value="${esc(e.name)}" maxlength="20" aria-label="이름">`);
  b += edRow('적는 것', `<span>${esc(kindText(track, kind))}</span>`, '띠 색은 종류마다 저절로 정해져요');
  if (kind === 'meal') b += edRow('하루 목표', `<div class="hv-ed-goals">${MEAL_KEYS.map((k, i) => `<label class="hv-ed-g"><span>${k.n}</span><input class="hv-ed-in hv-num" inputmode="numeric" data-hv-f="g${i}" value="${esc(e['g' + i])}" aria-label="${k.n} 목표"><i>${k.u}${k.min ? ' 이상' : ''}</i></label>`).join('')}</div>`, '목표 ±10% 안이면 알맞음(초록). 단백질은 모자라면 노랑, 나머지는 넘치면 노랑 · 덜 먹으면 파랑');
  if (kind === 'meal') b += edRow('유지 칼로리', `<input class="hv-ed-in hv-num" inputmode="numeric" data-hv-f="maint" value="${esc(e.maint)}" aria-label="유지 칼로리"><i class="hv-ed-u">kcal</i>`, '하루 이만큼 먹으면 몸무게가 그대로예요. 달력 색의 기준이고, 비우면 위 열량 목표가 기준이에요');
  if (kind === 'drink') {
    b += edRow('목표', '<span>정하지 않음</span>', '최근 7일을 그 전 7일과 견줘요');
    b += edRow('적는 법', `<span class="hv-ed-lv">${[1, 2, 3].map(n => `<span class="hv-dc hv-on${n > 1 ? ' hv-lv' + n : ''}">${DRINK_LEVELS[n]}</span>`).join('')}</span>`, '달력 칸을 누를 때마다 조금 → 적당히 → 많이 → 안 마심');
  }
  if (kind === 'distance' || kind === 'sets') b += edRow('목표', `주 ${stepper(e.per)} 회`, '이번 주 동그라미·달력 오른쪽 숫자가 이 목표로 바뀌어요');
  if (kind === 'sets') b += edRow('적는 법', '<span>달력에서 한 날을 눌러 칠하기</span>', '무게·횟수는 적지 않아요');
  if (kind === 'check' || (kind === 'read' && 'number_unit' in (track.fields || {}))) b += edRow('하루 목표', `<input class="hv-ed-in hv-num" inputmode="numeric" data-hv-f="goal" value="${esc(e.goal)}" aria-label="하루 목표 ${esc(unitOf(track))}"><i class="hv-ed-u">${esc(unitOf(track))}</i>`, '막대의 목표 점선과 진한 막대가 이 값으로 바뀌어요');
  if (kind === 'read') {
    const cads = ['daily', 'weekly_n', ...(['weekdays', 'log'].includes(e.cad) ? [e.cad] : [])]; // 요일·정하지 않음으로 쓰던 습관은 그 칸도 보인다(저장해도 그대로)
    b += edRow('자주', `<span class="hv-ed-seg">${cads.map(v => `<button type="button" data-hv-cad="${v}" aria-pressed="${e.cad === v}">${CAD_NAMES[v]}</button>`).join('')}</span>${e.cad === 'weekly_n' ? ` 주 ${stepper(e.per)} 회` : ''}`, '적는 법: 달력에서 읽은 날을 눌러 칠하기');
  }
  return `<div class="hv-detail-head hv-card" data-shape="${kind}" style="border-left:0"><button type="button" class="hv-row-act" data-hv-ed-cancel>‹ ${esc(track.name)}</button><b class="hv-c-name">설정</b><span class="hv-c-sp"></span></div>`
    + `<div class="hv-ed hv-card" data-shape="${kind}" data-repeat-edit-box="${esc(track.id)}" style="border-left:0">${b}${error ? `<p class="hv-ed-err" data-repeat-form-err role="alert">${esc(error)}</p>` : ''}<div class="hv-ed-foot">${canTrash ? `<button type="button" class="hv-ed-del" data-repeat-trash-track="${esc(track.id)}">휴지통으로</button>` : ''}<span class="hv-c-sp"></span><button type="button" class="hv-ed-btn" data-hv-ed-cancel>취소</button><button type="button" class="hv-ed-btn hv-pri" data-hv-ed-save>저장</button></div></div>`;
}
// 설정 칸 → 서버에 보낼 {name, cadence, per_week, weekdays, fields} 재료(repeat-model trackDraft가 검사). 모양은 바꾸지 않는다.
export function editValue(track, e) {
  const kind = habitKind(track), fields = {...(track.fields || {})};
  let cadence = track.cadence, perWeek = e.per;
  if (kind === 'distance' || kind === 'sets') cadence = 'weekly_n';
  if (kind === 'read') cadence = e.cad;
  if (kind === 'meal') fields.goal = {...Object.fromEntries(MEAL_GOAL_IDS.map((k, i) => [k, e['g' + i]])), [MEAL_MAINT_KEY]: e.maint};
  if ('number_unit' in fields || track.shape === 'steps') fields.goal = {num: e.goal}; // 숫자 칸 습관의 하루 목표(비우면 목표 없음)
  return {name: e.name, shape: track.shape, cadence, perWeek, weekdays: track.weekdays || [], fields};
}
