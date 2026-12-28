// HLTH-걷기 ③(요청 4321번, 설계 docs/design/health-steps.md 2·4·5절): '걷기'(걸음 수) 습관의 계산 한 곳. DOM·서버·앱 다리 없음(Node 시험이 돌림).
// 하루 값 = 기록 줄 data {steps, edited?, app?}(서버 검사 private.app_repeat_data_ok의 steps 갈래와 같은 범위). 걷기는 걸음 수만 쓴다(2026-12-26 사용자 결정).
// 전에 함께 저장하던 거리(m)·운동 시간(min)은 읽지도 보이지도 않지만 지우지도 않는다: 같은 줄을 고칠 때 그대로 옮겨 적는다(withSteps).
// 옛 '걸음 수' 습관(했다·안 했다 + 숫자 칸 '보')에서 이어 쓴 날은 기록 줄이 없고 했음 줄 num만 있다 — 손으로 고친 값으로 본다(지우거나 옮기지 않음).
export const STEP_MAX = 200000;
export const STEP_DAYS = 7;          // 앱을 열 때 다시 읽는 날 수(늦게 들어온 숫자까지)
export const STEP_GAP_MS = 600000;   // 마지막으로 가져온 뒤 10분 안이면 건너뜀
export const STEP_BACK_DAYS = 29;    // 폰 자료함은 30일 전까지만 읽힌다(HealthRules.BACK_DAYS 안쪽)
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const clean = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= STEP_MAX ? Math.round(v) : null);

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
const ALLOWED = ['steps', 'm', 'min']; // 앱이 알리는 허용 칸: 걸음(걷기) · 거리·운동 기록(달리기 repeat-runs.js)
export function parseHealth(data) {
  if (typeof data !== 'string' || !data.startsWith('health:')) return null;
  if (data.startsWith('health:state:')) {
    const [state, list = ''] = data.slice(13).split(':');
    if (!STATES.includes(state)) return null;
    return {type: 'state', state, fields: state === 'ready' ? ALLOWED.filter(k => list.split(',').includes(k)) : []};
  }
  if (data.startsWith('health:none:')) return {type: 'none', reason: data.slice(12)};
  if (!data.startsWith('health:days:')) return null;
  let got; try { got = JSON.parse(data.slice(12)); } catch { return null; }
  if (!Array.isArray(got?.days)) return null;
  const days = [], seen = new Set();
  for (const d of got.days) {
    if (!d || !DAY.test(d.d) || seen.has(d.d)) continue;
    const steps = clean(d.steps), was = clean(d.was?.steps);
    if (steps === null) continue; // 옛 앱(0.5.65까지)이 함께 보내는 거리·운동 시간은 읽지 않는다
    // was = 삼성 헬스 걸음이 0인 날의 옛 기준(모든 앱) 걸음. 전에 저장한 숫자가 다른 앱 것인지 가릴 때만 쓴다(mergeDay).
    const row = steps === 0 && was > 0 ? {day: d.d, steps, was} : {day: d.d, steps};
    seen.add(d.d); days.push(row);
  }
  const app = typeof got.app === 'string' ? got.app.trim() : '';
  // eslint-disable-next-line no-control-regex
  return {type: 'days', days, app: app && [...app].length <= 40 && !/[\u0000-\u001f\u007f]/.test(app) ? app : ''};
}

// 손으로 적어 둔 옛 했음 줄 → 하루 값(숫자가 없으면 null).
export function handData(check) {
  const v = check?.num, n = v == null || v === '' ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? {steps: Math.min(STEP_MAX, Math.round(n)), edited: ['steps']} : null;
}
export const stepsValue = (entry, check) => entry?.data || handData(check);

// 그날의 저장된 값(cur)에 걸음 수만 바꿔 적은 data. steps = null이면 걸음만 뺀다. hand = 손으로 고친 숫자. 남는 것이 없으면 null.
export function withSteps(cur, steps, {hand = false, app = cur?.app} = {}) {
  const out = steps == null ? {} : {steps};
  for (const k of ['m', 'min']) if (cur?.[k] != null) out[k] = cur[k]; // 옛 거리·운동 시간은 그대로
  if (steps == null && !(out.m > 0 || out.min > 0)) return null;
  const edited = [...(hand ? ['steps'] : []), ...(cur?.edited || []).filter(k => k !== 'steps' && k in out)];
  if (edited.length) out.edited = edited;
  if (app) out.app = app;
  return out;
}
export const byHand = v => !!v?.edited?.includes('steps'); // 걸음을 손으로 고친(적은) 날
// 폰에서 온 하루(inc) → 저장할 data. 바뀐 것이 없으면 null(요청을 보내지 않음). 손으로 고친 날은 건드리지 않는다.
// 폰의 0은 이미 있는 숫자를 덮지 않고(연결이 잠깐 끊긴 날) 새로 적지도 않는다.
// 예외: 그 0에 옛 기준 숫자(inc.was)가 딸려 왔고 저장된 숫자가 그 안이면 다른 앱(가민 등) 걸음이 들어가 있던 날이라 걸음을 비운다.
//   저장된 숫자가 더 크면 새 폰처럼 폰 자료가 덜 찬 것일 수 있어 그대로 둔다. 비우고 나서 남는 것이 없으면 EMPTY_DAY(그날 기록을 휴지통으로).
export const EMPTY_DAY = Object.freeze({});
export function mergeDay(entry, check, inc, app = '') {
  const cur = stepsValue(entry, check), had = cur?.steps ?? null, got = clean(inc?.steps);
  if (got === null || byHand(cur)) return null;
  if (got === 0) return had > 0 && inc.was >= had ? withSteps(cur, null) || EMPTY_DAY : null;
  const name = app || cur?.app;
  return got === had && (name || '') === (cur.app || '') ? null : withSteps(cur, got, {app: name});
}
// 폰에서 온 걸음이 있는 날인가(손으로 적은 날이면 false).
export const fromPhone = v => v?.steps != null && !byHand(v);

const fmt = n => n.toLocaleString('ko-KR');
// 하루 글: 걸음 수만. 걸음이 없으면 ''.
export const dayText = v => (v?.steps != null ? fmt(v.steps) + '걸음' : '');

// 입력 칸 글 → {value: 숫자|null(빈 칸)} 또는 {error}.
export function readInput(raw) {
  const s = String(raw ?? '').replace(/,/g, '').trim();
  if (!s) return {value: null};
  const n = clean(Number(s));
  return n === null ? {error: `0~${fmt(STEP_MAX)} 사이 숫자로 넣어 주세요.`} : {value: n};
}

// 손으로 적던 '걸음 수' 습관(했다·안 했다 + 숫자 칸 '보'·'걸음'): 폰에서 허용하면 같은 습관을 그대로 걷기로 이어 쓴다.
export const isHandWalk = t => t?.shape === 'check' && !t.archived_at && ['보', '걸음'].includes(String(t.fields?.number_unit || '').trim());
export const isWalk = t => t?.shape === 'steps';
// 저절로 들어오는 습관(걷기 = 폰 걸음, 달리기 = 가민·폰)은 홈 습관 줄에 칩이 없다(2026-12-28 사용자 결정). 받아 오기·습관 화면·일기는 그대로. 이름이 아니라 모양으로만 가른다.
export const onHomeLine = t => !!t && !isWalk(t) && t.shape !== 'distance';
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
    : {text: '걸음을 폰에서 읽어요', act: 'ask', label: '허용'};
  if (state === 'failed' || fail) return {text: '걸음을 가져오지 못했어요', act: 'again', label: '다시'};
  if (state !== 'ready') return null;
  if (!walk) return {text: '걸음을 폰에서 저절로 가져올 수 있어요', act: 'start', label: '가져오기'};
  if (!fields.includes('steps')) return {text: '걸음 읽기는 꺼져 있어요', act: 'settings', label: '설정 열기'};
  if (zero) return {text: '삼성 헬스에서 Health Connect 연결을 켜 주세요', how: ['삼성 헬스 앱 열기', '설정 → Health Connect', '걸음 켜기']};
  return null;
}
