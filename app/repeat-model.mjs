// HAB-홈(요청 4184, 설계 docs/design/repeat-tracks.md 2·5절): '습관' 숫자·글자 계산 한 곳(순수 함수, DOM·서버 없음).
// 날짜는 모두 서울 날짜 글자 'YYYY-MM-DD'. 주는 화면 기준(meeting-time.js VIEW_WEEK_START, 일요일 시작 — WEEK-일요일시작·요청 4599). 숫자는 화면이 서버 기록(했음 줄)에서 계산한다(AI 없음, 저장 칸 없음).
import {weekStartKey, VIEW_WEEK_START} from './meeting-time.js';
export const SHAPES = Object.freeze([
  Object.freeze({id: 'check', name: '했다·안 했다만', desc: '했다·안 했다만 적어요', cadence: 'daily'}),
  Object.freeze({id: 'sets', name: '무게·횟수', desc: '무게와 횟수를 적어요', cadence: 'weekly_n', perWeek: 3}),
  Object.freeze({id: 'distance', name: '거리·시간', desc: '거리와 시간을 적어요', cadence: 'weekly_n', perWeek: 3}),
  Object.freeze({id: 'meal', name: '먹은 음식', desc: '먹은 음식을 적어요', cadence: 'log'}),
  Object.freeze({id: 'drink', name: '마신 술', desc: '마신 술을 적어요', cadence: 'log', logOnly: true}), // 음주 = 기록만 고정(설계 13절, 서버 제약 20261212213000)
  Object.freeze({id: 'steps', name: '걸음 수', desc: '걸음 수를 폰 앱이 가져와요', cadence: 'daily', presetOnly: true}), // HLTH-걷기(요청 4321번): 본보기로만 만든다(한 사람에 하나, 서버 20261221090000)
]);
// 만들기 칸 본보기(요청 4312): 고르면 이름·기록 방식(서버 값 shape)·자주가 채워지고, 그 방식의 한 줄 설명만 보인다. '직접 만들기'만 방식을 직접 고른다.
export const PRESETS = Object.freeze([
  Object.freeze({id: 'walk', name: '걷기·달리기', title: '걷기', shape: 'distance'}),
  // 요청 4321번: 걸음 수 본보기 = 폰 앱이 삼성 헬스 걸음을 가져오는 'steps' 모양 + 하루 목표 7,000(fields.goal.num). 앞 본보기(숫자 칸 '보', 요청 4424)로 만든 습관은 그대로 쓰고, 폰에서 허용하면 이어 쓴다(repeat-steps.js).
  Object.freeze({id: 'steps', name: '걸음 수', title: '걷기', shape: 'steps', fields: Object.freeze({goal: Object.freeze({num: 7000})})}),
  Object.freeze({id: 'strength', name: '근력 운동', title: '근력 운동', shape: 'sets'}),
  Object.freeze({id: 'meal', name: '식사', title: '식사', shape: 'meal'}),
  Object.freeze({id: 'drink', name: '음주', title: '음주', shape: 'drink'}),
  Object.freeze({id: 'read', name: '독서', title: '독서', shape: 'check'}),
  Object.freeze({id: 'custom', name: '직접 만들기', title: '', shape: 'check', custom: true}),
]);
export const presetOf = id => PRESETS.find(p => p.id === id) || null;
export const CADENCES = Object.freeze([
  Object.freeze({id: 'daily', name: '매일'}),
  Object.freeze({id: 'weekly_n', name: '주 몇 번'}),
  Object.freeze({id: 'weekdays', name: '요일'}),
  Object.freeze({id: 'log', name: '정하지 않음'}),
]);
// WEEKDAY_NAMES·서버 weekdays 값은 월=1 … 일=7(저장 모양, 바꾸지 않음). 화면에 한 주를 늘어놓는 순서는 아래 VIEW_ISO_ORDER 한 곳이다.
export const WEEKDAY_NAMES = Object.freeze(['월', '화', '수', '목', '금', '토', '일']);
export const FIELD_KEYS = Object.freeze(['number_unit', 'minutes', 'memo']);
export const FIELD_NAMES = Object.freeze({number_unit: '숫자', minutes: '시간', memo: '내용'});
export const NAME_MAX = 20, MEMO_MAX = 100, UNIT_MAX = 6, FIELDS_MAX = 2;
export const STAT_DAYS = 400; // 연속·최근 숫자를 셀 때 읽는 기간(설계 3절: 한 것 하나당 많아야 400줄)

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const utc = day => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
const fmt = ms => new Date(ms).toISOString().slice(0, 10);
export const isDay = v => typeof v === 'string' && DAY.test(v) && fmt(utc(v)) === v;
export const addDays = (day, n) => fmt(utc(day) + n * 86400000);
export const diffDays = (a, b) => Math.round((utc(a) - utc(b)) / 86400000);
// 월=1 … 일=7
export const isoWeekday = day => ((new Date(utc(day)).getUTCDay() + 6) % 7) + 1;
// 화면 주(일요일~토요일): 한 주의 첫날 계산은 meeting-time.js weekStartKey 한 곳(주간보고 REPORT_WEEK_START와 따로).
export const weekStartOf = day => weekStartKey(day, VIEW_WEEK_START);
// 화면 주의 요일 순서(isoWeekday 값 [7,1,2,3,4,5,6]), 요일 머리 글자('일'…'토'), 그 날이 화면 주의 몇째 칸인지(0=첫 칸).
export const VIEW_ISO_ORDER = Object.freeze(Array.from({length: 7}, (_, i) => ((VIEW_WEEK_START + 6 + i) % 7) + 1));
export const WEEK_HEAD_NAMES = Object.freeze(VIEW_ISO_ORDER.map(n => WEEKDAY_NAMES[n - 1]));
export const viewWeekIndex = day => ((isoWeekday(day) % 7) - VIEW_WEEK_START + 7) % 7;
export const weekDaysOf = day => { const s = weekStartOf(day); return Array.from({length: 7}, (_, i) => addDays(s, i)); };

export const shapeOf = id => SHAPES.find(s => s.id === id) || SHAPES[0];
// 기록만으로 고정된 모양(음주): 주기 고르기를 그리지 않고, 서버 값이 무엇이든 목표·연속을 세지 않는다(요청 4270).
export const isLogOnlyShape = shape => SHAPES.some(s => s.id === shape && s.logOnly);
export const isLog = track => track?.cadence === 'log' || isLogOnlyShape(track?.shape);

// 주기 글자: '매일' · '주 3회' · '월·수·금' · '기록만'
export function cadenceLabel(track) {
  if (isLog(track)) return '정하지 않음';
  if (track?.cadence === 'weekly_n') return `주 ${track.per_week || 1}회`;
  if (track?.cadence === 'weekdays') return (track.weekdays || []).slice().sort((a, b) => VIEW_ISO_ORDER.indexOf(a) - VIEW_ISO_ORDER.indexOf(b)).map(d => WEEKDAY_NAMES[d - 1] || '').join('·');
  return '매일';
}
export function fieldsLabel(track) {
  const f = track?.fields || {};
  return FIELD_KEYS.filter(k => k in f).map(k => (k === 'number_unit' ? (f.number_unit || '숫자') : FIELD_NAMES[k])).join('·');
}

// 그 날에 '해야 할 것'으로 셀지(홈 줄의 n/m). 기록만은 세지 않는다(설계 15-2 A).
// 매일 = 늘, 요일 = 그 요일, 주 n회 = 그날 했거나 그 주 그날 앞까지 한 수가 n에 못 미침.
export function dueOn(track, day, doneDays) {
  if (!track || isLog(track)) return false;
  if (track.cadence === 'weekdays') return (track.weekdays || []).includes(isoWeekday(day));
  if (track.cadence === 'weekly_n') {
    if (doneDays.has(day)) return true;
    const before = weekDaysOf(day).filter(d => d < day && doneDays.has(d)).length;
    return before < (track.per_week || 1);
  }
  return true;
}
// 홈 줄 머리 숫자: {done, total} — 그날 해야 할 것 중 한 것.
export function lineCount(tracks, doneByTrack, day) {
  let done = 0, total = 0;
  for (const t of tracks) {
    const set = doneByTrack.get(t.id) || new Set();
    if (!dueOn(t, day, set)) continue;
    total++; if (set.has(day)) done++;
  }
  return {done, total};
}

// 매일: 연속 일수(오늘 아직이면 어제까지로 — 오늘 밤까지 꺾이지 않음, 설계 5-1).
export function dailyStreak(doneDays, today) {
  let d = doneDays.has(today) ? today : addDays(today, -1), n = 0;
  while (doneDays.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
export const countIn = (doneDays, from, to) => { let n = 0; for (const d of doneDays) if (d >= from && d <= to) n++; return n; };
// 주 n회: 지난주부터 거꾸로 '목표를 채운 주' 연속 수(이번 주를 이미 채웠으면 이번 주도 셈).
export function filledWeeks(doneDays, today, perWeek) {
  const thisWeek = weekStartOf(today);
  const filled = ws => countIn(doneDays, ws, addDays(ws, 6)) >= perWeek;
  let ws = filled(thisWeek) ? thisWeek : addDays(thisWeek, -7), n = 0;
  while (n < 60 && filled(ws)) { n++; ws = addDays(ws, -7); }
  return n;
}
// 시트 줄의 큰 숫자·작은 숫자(설계 5-1). 꺾였을 때 '연속 0일' 대신 횟수만(탓하지 않음).
export function trackStat(track, doneDays, today) {
  const last30 = countIn(doneDays, addDays(today, -29), today);
  const week = weekDaysOf(today), weekDone = week.filter(d => doneDays.has(d)).length;
  if (isLog(track)) return {big: `이번 주 ${weekDone}일`, small: `최근 30일 ${last30}일`}; // 기록만: 합계만(목표·연속 없음)
  if (track.cadence === 'weekly_n') {
    const n = track.per_week || 1, w = filledWeeks(doneDays, today, n);
    return {big: `이번 주 ${weekDone}/${n}`, small: w ? `연속 ${w}주 채움` : `최근 30일 ${last30}번`};
  }
  if (track.cadence === 'weekdays') {
    const set = new Set(track.weekdays || []);
    const planned = week.filter(d => set.has(isoWeekday(d)));
    const from = addDays(weekStartOf(today), -21), span = Array.from({length: 28}, (_, i) => addDays(from, i)).filter(d => d <= today && set.has(isoWeekday(d)));
    return {big: `이번 주 ${planned.filter(d => doneDays.has(d)).length}/${planned.length}`, small: `최근 4주 ${span.filter(d => doneDays.has(d)).length}/${span.length}`};
  }
  const s = dailyStreak(doneDays, today);
  return s ? {big: `연속 ${s}일`, small: `최근 30일 ${last30}번`} : {big: `최근 30일 ${last30}번`, small: ''};
}

// 칩 뒤 작은 값 글자(체크 모양 기록 칸): '30분' · '6잔' · 메모는 칩에 안 보임.
export function chipValue(track, check) {
  if (!check) return '';
  const f = track?.fields || {}, out = [];
  if ('number_unit' in f && check.num != null && check.num !== '') out.push(`${trimNum(check.num)}${f.number_unit || ''}`);
  if ('minutes' in f && check.minutes != null) out.push(`${check.minutes}분`);
  return out.join(' · ');
}
export const trimNum = v => { const n = Number(v); return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : ''; };

// 달 격자(화면 주 첫날 시작): 칸마다 {day, inMonth, done, today, future}. month = 'YYYY-MM'.
// 늘 여섯 주(42칸): 달마다 주 수(4~6)가 달라도 달력 높이가 같아 ‹ › 가 제자리에 있다(요청 5175와 같은 방식, 옷장은 요청 5186).
export function monthCells(month, doneDays, today) {
  const from = weekStartOf(`${month}-01`);
  return Array.from({length: 42}, (_, i) => { const d = addDays(from, i); return {day: d, inMonth: d.slice(0, 7) === month, done: doneDays.has(d), today: d === today, future: d > today}; });
}
export const monthOf = day => day.slice(0, 7);
export const shiftMonth = (month, n) => { const y = +month.slice(0, 4), m = +month.slice(5, 7) - 1 + n; const d = new Date(Date.UTC(y, m, 1)); return d.toISOString().slice(0, 7); };
export const monthLabel = month => `${+month.slice(0, 4)}년 ${+month.slice(5, 7)}월`;

// 만들기·고치기 칸 → 서버로 보낼 값(틀리면 {error}). 서버 제약(migration 20261212110000)과 같은 규칙.
// ---- MEALPHOTO: 식사 하루 목표(kcal·탄·단·지). 저장 자리 = 기존 fields 칸의 goal(식사 모양만). ----
export const MEAL_GOAL_KEYS = Object.freeze(['kcal', 'carb_g', 'protein_g', 'fat_g']);
export const MEAL_GOAL_NAMES = Object.freeze({kcal: 'kcal', carb_g: '탄', protein_g: '단', fat_g: '지'});
export const MEAL_MAINT_KEY = 'maintain_kcal';
export const MEAL_GOAL_MAX = Object.freeze({kcal: 10000, carb_g: 2000, protein_g: 2000, fat_g: 2000});
// 칸 글 → {goal}(빈 칸만이면 goal null = 목표 없음) 또는 {error}. 숫자는 소수 한 자리까지.
export function cleanMealGoal(raw) {
  const out = {};
  for (const k of MEAL_GOAL_KEYS) {
    const v = raw?.[k];
    if (v === '' || v == null) continue;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim());
    const unit = k === 'kcal' ? 'kcal' : 'g';
    if (!Number.isFinite(n) || n < 1 || n > MEAL_GOAL_MAX[k]) return {error: `하루 목표 ${MEAL_GOAL_NAMES[k]}는 1~${MEAL_GOAL_MAX[k].toLocaleString('ko-KR')}${unit}로 넣어 주세요.`};
    out[k] = Math.round(n * 10) / 10;
  }
  // 요청 4886: 유지 칼로리(하루 이만큼 먹으면 몸무게 유지) — 식사 달력 색 구간의 기준. 목표 칸(kcal·탄·단·지)과 따로 저장한다.
  const m = raw?.[MEAL_MAINT_KEY];
  if (m !== '' && m != null) {
    const n = typeof m === 'number' ? m : Number(String(m).replace(/,/g, '').trim());
    if (!Number.isFinite(n) || n < 1 || n > MEAL_GOAL_MAX.kcal) return {error: `유지 칼로리는 1~${MEAL_GOAL_MAX.kcal.toLocaleString('ko-KR')}kcal로 넣어 주세요.`};
    out[MEAL_MAINT_KEY] = Math.round(n * 10) / 10;
  }
  return {goal: Object.keys(out).length ? out : null};
}
// 저장된 목표 읽기(이상한 값은 버림). 없으면 null.
export function mealGoalOf(track) {
  if (track?.shape !== 'meal') return null;
  const g = track?.fields?.goal;
  if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
  const got = cleanMealGoal(Object.fromEntries([...MEAL_GOAL_KEYS, MEAL_MAINT_KEY].filter(k => typeof g[k] === 'number').map(k => [k, g[k]])));
  return got.goal || null;
}

// ---- 요청 4886: 식사 달력 색 구간. 기준 = 유지 칼로리(없으면 목표 kcal). 기준 ±10% 안 = 유지(색 없음), 넘게 적음 = 감량(초록 1~3), 넘게 많음 = 증가(빨강 1~3). ----
export const MEAL_KEEP_PCT = 10;
export const MEAL_DOWN_STEPS = Object.freeze([10, 20, 30]); // 기준보다 이만큼(%) 넘게 적으면 1·2·3단계(경계값은 윗 단계)
export const MEAL_UP_STEPS = Object.freeze([10, 25, 40]);   // 기준보다 이만큼(%) 넘게 많으면 1·2·3단계
export function mealBaseOf(goal) {
  const n = [goal?.[MEAL_MAINT_KEY], goal?.kcal].find(v => typeof v === 'number' && v > 0);
  return n ?? null;
}
// 그날 kcal·기준 → {band: 'down'|'keep'|'up', level: 0~3}. 기록 없음(0 이하)·기준 없음 = null(색 없음·옛 모양).
export function mealBand(kcal, base) {
  if (!(kcal > 0) || !(base > 0)) return null;
  const pct = Math.round((kcal - base) / base * 1e8) / 1e6; // 기준 대비 %(부동소수 오차 제거)
  if (Math.abs(pct) <= MEAL_KEEP_PCT) return {band: 'keep', level: 0};
  const [band, steps, mag] = pct < 0 ? ['down', MEAL_DOWN_STEPS, -pct] : ['up', MEAL_UP_STEPS, pct];
  return {band, level: steps.filter(t => mag >= t).length};
}

// ---- 요청 4424: 숫자 칸(했음 줄 number_unit)이 있는 '했다·안 했다' 습관의 하루 목표(예: 걸음 10,000보). 저장 자리 = 기존 fields.goal 의 num 하나. ----
export const CHECK_GOAL_MAX = 1000000;
export const STEPS_GOAL = 7000; // 걷기 하루 목표를 비웠을 때(요청 4321번 D5)
export function cleanCheckGoal(raw) {
  const v = raw?.num;
  if (v === '' || v == null) return {goal: null};
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim());
  if (!Number.isFinite(n) || n < 1 || n > CHECK_GOAL_MAX) return {error: `하루 목표는 1~${CHECK_GOAL_MAX.toLocaleString('ko-KR')}로 넣어 주세요.`};
  return {goal: {num: Math.round(n * 10) / 10}};
}
// 저장된 목표 읽기(숫자 칸이 있는 했다·안 했다 습관과 걷기). 없으면 null, 걷기는 기본 목표.
export function checkGoalOf(track) {
  if (track?.shape === 'steps') return cleanCheckGoal({num: track.fields?.goal?.num}).goal?.num ?? STEPS_GOAL;
  if (track?.shape !== 'check' || !track?.fields || !('number_unit' in track.fields)) return null;
  const g = track.fields.goal;
  if (!g || typeof g !== 'object' || Array.isArray(g) || typeof g.num !== 'number') return null;
  return cleanCheckGoal({num: g.num}).goal?.num ?? null;
}

export function trackDraft({name, shape = 'check', cadence, perWeek, weekdays, fields}) {
  const nm = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!nm) return {error: '이름을 적어 주세요.'};
  if ([...nm].length > NAME_MAX) return {error: `이름은 ${NAME_MAX}자까지예요.`};
  if (!SHAPES.some(s => s.id === shape)) return {error: '모양을 선택해 주세요.'};
  const cad = isLogOnlyShape(shape) ? 'log' : CADENCES.some(c => c.id === cadence) ? cadence : shapeOf(shape).cadence;
  const out = {name: nm, cadence: cad, per_week: null, weekdays: null, fields: {}};
  if (cad === 'weekly_n') {
    const n = Math.round(Number(perWeek));
    if (!(n >= 1 && n <= 7)) return {error: '주 몇 회인지 1~7로 선택해 주세요.'};
    out.per_week = n;
  }
  if (cad === 'weekdays') {
    const days = [...new Set((weekdays || []).map(Number))].filter(d => d >= 1 && d <= 7).sort((a, b) => a - b);
    if (!days.length) return {error: '요일을 하나 이상 선택해 주세요.'};
    out.weekdays = days;
  }
  // MEALPHOTO(요청 4344): 식사 모양만 하루 목표(fields.goal, 서버 검사 private.app_repeat_goal_ok와 같은 범위). 비운 칸 = 그 목표 없음.
  if (shape === 'meal' && fields?.goal) {
    const g = cleanMealGoal(fields.goal);
    if (g.error) return {error: g.error};
    if (g.goal) out.fields = {goal: g.goal};
  }
  if (shape === 'steps' && fields?.goal) {
    const g = cleanCheckGoal(fields.goal);
    if (g.error) return {error: g.error};
    if (g.goal) out.fields = {goal: g.goal};
  }
  // HLTH-걷기(요청 4321번): '지난 30일을 새 기준으로 맞췄음' 표시(fields.walk_basis)는 설정을 저장해도 그대로 둔다(남기기는 repeat-steps-pull.js).
  if (shape === 'steps' && fields?.walk_basis === 3) out.fields = {...out.fields, walk_basis: 3};
  // HLTH-달리기(요청 4321번): 거리 습관의 '폰에서 달리기 받기' 표시(fields.phone_run)는 설정을 저장해도 그대로 둔다(켜기는 카드의 [가져오기]).
  if (shape === 'distance' && fields?.phone_run === true) out.fields = {phone_run: true};
  if (shape === 'check' && fields) {
    const f = {};
    for (const k of FIELD_KEYS) if (fields[k] != null && fields[k] !== false) {
      if (k === 'number_unit') { const u = String(fields[k] === true ? '' : fields[k]).trim(); f.number_unit = u ? [...u].slice(0, UNIT_MAX).join('') : '번'; }
      else f[k] = true;
    }
    if (Object.keys(f).length > FIELDS_MAX) return {error: `기록 칸은 ${FIELDS_MAX}개까지예요.`};
    if ('number_unit' in f && fields.goal) { // 하루 목표는 숫자 칸이 있을 때만(서버 검사와 같다)
      const g = cleanCheckGoal(fields.goal);
      if (g.error) return {error: g.error};
      if (g.goal) f.goal = g.goal;
    }
    out.fields = f;
  }
  return {value: out};
}
// 숫자 칸이 있는 체크(걸음 수·잔 수 등): 숫자가 곧 그날 기록이다('했음' 단추 없음, 요청 4707).
export const isNumberCheck = track => track?.shape === 'check' && 'number_unit' in (track.fields || {});
// 적을 칸(숫자·시간·메모)이 하나라도 있는 체크: 날짜·칩을 누르면 바로 입력 칸, 저장 = 그날 기록됨(요청 4732). 칸이 없는 체크는 한 번 눌러 했음.
export const isEntryCheck = track => track?.shape === 'check' && FIELD_KEYS.some(k => k in (track.fields || {}));
export const CHECK_NUM_MAX = 1000000;
// 체크 기록 칸 값 → 서버 값(빈 칸은 null).
export function checkValues(track, {num, minutes, memo}) {
  const f = track?.fields || {}, out = {};
  if ('number_unit' in f) { const n = num === '' || num == null ? null : Number(num); out.num = Number.isFinite(n) && n >= 0 && n <= CHECK_NUM_MAX ? n : null; }
  if ('minutes' in f) { const m = minutes === '' || minutes == null ? null : Math.round(Number(minutes)); out.minutes = Number.isFinite(m) && m >= 0 && m <= 1440 ? m : null; }
  if ('memo' in f) { const t = String(memo ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim(); out.memo = t ? [...t].slice(0, MEMO_MAX).join('') : null; }
  return out;
}
