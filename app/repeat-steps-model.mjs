// HLTH-걷기 ③(요청 4321번, 설계 docs/design/health-steps.md 2·4·5절): '걷기'(걸음 수) 습관의 계산 한 곳. DOM·서버·앱 다리 없음(Node 시험이 돌림).
// 하루 값 = 기록 줄 data {steps, m, min, edited?, app?}(서버 검사 private.app_repeat_data_ok의 steps 갈래와 같은 범위).
// 옛 '걸음 수' 습관(했다·안 했다 + 숫자 칸 '보')에서 이어 쓴 날은 기록 줄이 없고 했음 줄 num만 있다 — 손으로 고친 값으로 본다(지우거나 옮기지 않음).
export const STEP_KEYS = Object.freeze(['steps', 'm', 'min']);
export const STEP_MAX = Object.freeze({steps: 200000, m: 300000, min: 1440});
export const STEP_DAYS = 7;          // 앱을 열 때 다시 읽는 날 수(늦게 들어온 숫자까지)
export const STEP_GAP_MS = 600000;   // 마지막으로 가져온 뒤 10분 안이면 건너뜀
export const STEP_BACK_DAYS = 29;    // 폰 자료함은 30일 전까지만 읽힌다(HealthRules.BACK_DAYS 안쪽)
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const clean = (k, v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= STEP_MAX[k] ? Math.round(v) : null);

// 이 화면이 걸음을 가져올 수 있는 곳인가: 'yes' = 걷기 다리가 있는 폰 앱, 'old' = 다리가 없는 옛 폰 앱, '' = 브라우저·플레이 판(권한이 없는 판).
export function healthApp(ua) {
  const s = String(ua || '');
  if (!/KPTUAndroid\//.test(s) || /WorkOnPlay/.test(s)) return '';
  return /KPTUHealth\/[1-9]/.test(s) ? 'yes' : 'old'; // 다음 판(2 이상)도 걷기 다리를 가진다
}
// 걷기 숫자를 삼성 헬스 것만 넘기는 앱인가(KPTUHealth/3 이상, 2026-12-26 사용자 결정). 이 앱일 때만 지난 30일에 저장된 걷기를 새 기준으로 다시 맞춘다.
export const samsungOnlyApp = ua => healthApp(ua) === 'yes' && Number(/KPTUHealth\/(\d+)/.exec(String(ua))?.[1]) >= 3;

// 앱 → 웹 다리 글(HealthRules.kt와 같은 낱말). 모르는 글·깨진 글은 null.
const STATES = ['ready', 'ask', 'no-app', 'update', 'off'];
export function parseHealth(data) {
  if (typeof data !== 'string' || !data.startsWith('health:')) return null;
  if (data.startsWith('health:state:')) {
    const [state, list = ''] = data.slice(13).split(':');
    if (!STATES.includes(state)) return null;
    return {type: 'state', state, fields: state === 'ready' ? STEP_KEYS.filter(k => list.split(',').includes(k)) : []};
  }
  if (data.startsWith('health:none:')) return {type: 'none', reason: data.slice(12)};
  if (!data.startsWith('health:days:')) return null;
  let got; try { got = JSON.parse(data.slice(12)); } catch { return null; }
  if (!Array.isArray(got?.days)) return null;
  const days = [], seen = new Set();
  for (const d of got.days) {
    if (!d || !DAY.test(d.d) || seen.has(d.d)) continue;
    const row = {day: d.d};
    for (const k of STEP_KEYS) { const v = clean(k, d[k]); if (v !== null) row[k] = v; }
    // 삼성 헬스 것이 0인 칸의 옛 기준(모든 앱) 숫자. 전에 저장한 숫자가 다른 앱 것인지 가릴 때만 쓴다(mergeDay).
    const was = {}; for (const k of STEP_KEYS) if (row[k] === 0 && clean(k, d.was?.[k]) > 0) was[k] = clean(k, d.was[k]);
    if (Object.keys(was).length) row.was = was;
    seen.add(d.d); days.push(row);
  }
  const app = typeof got.app === 'string' ? got.app.trim() : '';
  // eslint-disable-next-line no-control-regex
  return {type: 'days', days, app: app && [...app].length <= 40 && !/[\u0000-\u001f\u007f]/.test(app) ? app : ''};
}

// 손으로 적어 둔 옛 했음 줄 → 하루 값(숫자가 없으면 null).
export function handData(check) {
  const out = {}, edited = [];
  for (const [k, col] of [['steps', 'num'], ['min', 'minutes']]) {
    const v = check?.[col], n = v == null || v === '' ? NaN : Number(v);
    if (Number.isFinite(n) && n >= 0) { out[k] = Math.min(STEP_MAX[k], Math.round(n)); edited.push(k); }
  }
  return edited.length ? {...out, edited} : null;
}
export const stepsValue = (entry, check) => entry?.data || handData(check);

const same = (a, b) => !!a && !!b && STEP_KEYS.every(k => a[k] === b[k]) && (a.app || '') === (b.app || '') && (a.edited || []).join() === (b.edited || []).join();
function build(values, edited, app) {
  const out = {};
  for (const k of STEP_KEYS) if (values[k] != null) out[k] = values[k];
  if (!STEP_KEYS.some(k => k in out)) return null;
  const e = STEP_KEYS.filter(k => edited.has(k) && k in out);
  if (e.length) out.edited = e;
  if (app) out.app = app;
  return out;
}
// 폰에서 온 하루(inc) → 저장할 data. 바뀐 것이 없으면 null(요청을 보내지 않음).
// 고친 칸은 건드리지 않고, 폰의 0은 이미 있는 숫자를 덮지 않는다(연결이 잠깐 끊긴 날). 걸음이 있는데 거리만 0이면 거리를 넣지 않는 앱이라 비워 둔다.
// 예외: 그 0에 옛 기준 숫자(inc.was)가 딸려 왔고 저장된 숫자가 그 안이면 다른 앱(가민 등) 것이 들어가 있던 칸이라 비운다.
//   저장된 숫자가 더 크면 새 폰처럼 폰 자료가 덜 찬 것일 수 있어 그대로 둔다. 비우고 나서 남는 숫자가 없으면 EMPTY_DAY(그날 기록을 휴지통으로).
export const EMPTY_DAY = Object.freeze({});
export function mergeDay(entry, check, inc, app = '') {
  const cur = stepsValue(entry, check), edited = new Set(cur?.edited || []), values = {};
  if (!entry && !STEP_KEYS.some(k => inc?.[k] > 0)) return null; // 숫자가 없는 날은 새 줄을 만들지 않는다
  let used = false, emptied = false;
  for (const k of STEP_KEYS) {
    const had = cur?.[k] ?? null, got = edited.has(k) ? null : clean(k, inc?.[k]);
    if (got === 0 && had > 0 && inc.was?.[k] >= had) { values[k] = k === 'min' && values.steps > 0 ? 0 : null; used = emptied = true; continue; }
    const skip = got === null || (got === 0 && (had > 0 || (k === 'm' && values.steps > 0)));
    values[k] = skip ? had : got;
    if (!skip) used = true;
  }
  if (!used) return null;
  if (emptied && !edited.size && !STEP_KEYS.some(k => values[k] > 0)) return EMPTY_DAY;
  const next = build(values, edited, app || cur?.app);
  return entry && same(next, entry.data) ? null : next;
}
// 손으로 고친 칸(changes: 숫자 = 그 값으로 고침, null = 비움 → 다음 가져오기가 채움) → 저장할 data. 숫자가 하나도 안 남으면 null.
export function editDay(cur, changes) {
  const edited = new Set(cur?.edited || []), values = {};
  for (const k of STEP_KEYS) {
    values[k] = k in changes ? changes[k] : cur?.[k] ?? null;
    if (k in changes) { if (changes[k] === null) edited.delete(k); else edited.add(k); }
  }
  return build(values, edited, cur?.app);
}
// 폰에서 온 칸이 하나라도 있는 날인가(모두 손으로 적은 날이면 false).
export const fromPhone = v => !!v && STEP_KEYS.some(k => k in v && !(v.edited || []).includes(k));

const fmt = n => n.toLocaleString('ko-KR');
export const kmText = m => (m / 1000).toLocaleString('ko-KR', {minimumFractionDigits: 1, maximumFractionDigits: 1}) + 'km';
export const kmInput = m => (m == null ? '' : String(Math.round(m / 10) / 100));
// 하루 숫자 셋 [걸음, 거리, 운동 시간] 글(안 A). 폰에서 온 날에 없는 칸은 '–', 손으로 적은 날에 없는 칸은 뺀다.
export function dayParts(v) {
  if (!v) return [];
  const dash = fromPhone(v);
  return [v.steps != null ? fmt(v.steps) + '걸음' : dash && '–', v.m != null ? kmText(v.m) : dash && '–', v.min != null ? `운동 ${fmt(v.min)}분` : dash && '–'].filter(Boolean);
}
export const dayText = v => dayParts(v).join(' · ');

// 입력 칸 글 → 값. {value: 숫자|null(빈 칸)} 또는 {error}. 거리 칸은 km로 받는다.
export function readInput(key, raw) {
  const s = String(raw ?? '').replace(/,/g, '').trim();
  if (!s) return {value: null};
  const n = clean(key, key === 'm' ? Number(s) * 1000 : Number(s));
  if (n === null) return {error: `0~${fmt(key === 'm' ? STEP_MAX.m / 1000 : STEP_MAX[key])} 사이 숫자로 넣어 주세요.`};
  return {value: n};
}

// 손으로 적던 '걸음 수' 습관(했다·안 했다 + 숫자 칸 '보'·'걸음'): 폰에서 허용하면 같은 습관을 그대로 걷기로 이어 쓴다.
export const isHandWalk = t => t?.shape === 'check' && !t.archived_at && ['보', '걸음'].includes(String(t.fields?.number_unit || '').trim());
export const isWalk = t => t?.shape === 'steps';
// 살아 있는 습관에서 {walk: 걷기 습관, hand: 이어 쓸 손 기록 습관(걷기가 아직 없을 때만)}.
export function pickWalk(tracks) {
  const live = (tracks || []).filter(t => !t.archived_at), walk = live.find(isWalk) || null;
  return {walk, hand: walk ? null : live.find(isHandWalk) || null};
}

// 상황마다 안내 한 줄(설계 5-3절): {text, act, label, how?} 또는 null(보일 것 없음).
// app = healthApp(), state·fields = 앱이 알린 상태(받기 전 ''), walk = 이미 걷기 습관인가, any = 숫자가 하나라도 있나,
// denied = 물어봤는데 꺼져 있음(또는 전에 들어오던 숫자가 있는데 꺼짐), zero = 7일 내내 0, fail = 마지막 가져오기 실패.
export function noteLine({app, state = '', fields = [], walk = true, any = false, denied = false, zero = false, fail = false}) {
  if (app === 'old') return {text: '폰 앱을 새 판으로 바꾸면 걸음이 저절로 들어와요'};
  if (app !== 'yes' || state === 'off') return walk && !any ? {text: '폰 앱에서 가져와요'} : null;
  if (state === 'no-app') return {text: 'Health Connect 앱이 있어야 해요', act: 'install', label: '설치'};
  if (state === 'update') return {text: 'Health Connect를 새 판으로 바꿔야 해요', act: 'install', label: '받기'};
  if (state === 'ask') return denied ? {text: '폰 건강 자료 읽기가 꺼져 있어요', act: 'settings', label: '설정 열기'}
    : {text: '걸음·거리·운동 기록을 폰에서 읽어요', act: 'ask', label: '허용'};
  if (state === 'failed' || fail) return {text: '걸음을 가져오지 못했어요', act: 'again', label: '다시'};
  if (state !== 'ready') return null;
  if (!walk) return {text: '걸음을 폰에서 저절로 가져올 수 있어요', act: 'start', label: '가져오기'};
  const off = [['steps', '걸음'], ['m', '거리'], ['min', '운동 시간']].filter(([k]) => !fields.includes(k)).map(([, n]) => n);
  if (off.length) return {text: `${off.join('·')} 읽기는 꺼져 있어요`, act: 'settings', label: '설정 열기'};
  if (zero) return {text: '삼성 헬스에서 Health Connect 연결을 켜 주세요', how: ['삼성 헬스 앱 열기', '설정 → Health Connect', '걸음·운동 켜기']};
  return null;
}
