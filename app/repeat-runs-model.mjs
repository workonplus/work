// HLTH-달리기(요청 4321번, 설계 docs/design/health-runs.md 3·4·7절): 폰 앱이 Health Connect에서 읽은 달리기 운동 기록을
// 거리 습관(달리기)에 넣는 계산 한 곳. DOM·서버·앱 다리 없음(Node 시험이 돌림).
// - 받는 습관 = fields.phone_run 이 true인 거리 습관 하나(서버 저장, 작업공간에 하나 — migration 20261227060000). 사용자가 카드의 [가져오기]를 누를 때 켠다.
// - 저장 모양은 손으로 적는 거리 기록 그대로 {sport:'run', meters, seconds, start:'HH:MM'}. 시작 시각(start)이 있는 줄 = 폰에서 온 줄.
// - 새 달리기만 넣는다. 이미 넣은 줄은 다시 고치지 않아 손으로 고친 숫자가 지켜진다(가민에서 나중에 고친 거리는 따라오지 않음).
export const RUN_DAYS = 7;          // 앱을 열 때 다시 읽는 날 수
export const RUN_FIRST_DAYS = 30;   // 처음 한 번(폰에서 온 줄이 아직 없을 때): 29일 전부터(폰 자료함 한도 안쪽)
export const RUN_GAP_MS = 600000;   // 마지막으로 가져온 뒤 10분 안이면 건너뜀
export const RUN_MAX = Object.freeze({meters: 200000, seconds: 86400});
const DAY = /^\d{4}-\d{2}-\d{2}$/, CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const NONE = ['no-app', 'no-permission', 'unsupported', 'failed', 'bad-range'];
const whole = (v, max) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max ? v : null);

// 이 화면이 달리기를 가져올 수 있는 곳인가: 'yes' = 달리기 다리가 있는 폰 앱(KPTUHealth/2 이상), 'old' = 그 앞 판 폰 앱, '' = 브라우저·플레이 판.
export function runApp(ua) {
  const s = String(ua || '');
  if (!/KPTUAndroid\//.test(s) || /WorkOnPlay/.test(s)) return '';
  const v = Number(/KPTUHealth\/(\d+)/.exec(s)?.[1] || 0);
  return v >= 2 ? 'yes' : 'old';
}

// 앱 → 웹 'health:runs:<JSON>'(HealthRules.kt runsMessage·runsNone). 모르는 글·깨진 글은 null.
// 돌려줌: {runs: [{day, start, seconds, meters}]}(날짜·시작 순, 같은 날 같은 시작은 하나) 또는 {none: 이유}.
export function parseRuns(data) {
  if (typeof data !== 'string' || !data.startsWith('health:runs:')) return null;
  let got; try { got = JSON.parse(data.slice(12)); } catch { return null; }
  if (typeof got?.none === 'string') return {none: NONE.includes(got.none) ? got.none : 'failed'};
  if (!Array.isArray(got?.runs)) return null;
  const runs = [], seen = new Set();
  for (const r of got.runs.slice(0, 200)) {
    if (!r || !DAY.test(r.d) || !CLOCK.test(r.start) || seen.has(`${r.d} ${r.start}`)) continue;
    const seconds = whole(r.sec, RUN_MAX.seconds), meters = whole(r.m, RUN_MAX.meters);
    if (seconds === null || meters === null) continue;
    seen.add(`${r.d} ${r.start}`); runs.push({day: r.d, start: r.start, seconds, meters});
  }
  runs.sort((a, b) => (a.day + a.start < b.day + b.start ? -1 : 1));
  return {runs};
}

const liveDistance = t => t?.shape === 'distance' && !t.archived_at;
export const isRunTrack = t => liveDistance(t) && t.fields?.phone_run === true;
// 살아 있는 습관에서 {on: 달리기를 받는 습관, offer: [가져오기]를 보일 습관들(받는 습관이 아직 없을 때만)}.
// offer = 거리 습관 가운데 읽어 둔 기록에 수영만 있는 것을 뺀 것(달리기 기록이 있거나 아직 기록이 없는 습관). 등산 줄은 세지 않는다.
export function pickRun(tracks, entries = []) {
  const live = (tracks || []).filter(liveDistance), on = live.find(isRunTrack) || null;
  if (on) return {on, offer: []};
  const sports = id => entries.filter(e => e.track_id === id && e.kind === 'distance' && e.data?.sport !== 'hike').map(e => e.data?.sport);
  return {on: null, offer: live.filter(t => { const s = sports(t.id); return !s.length || s.includes('run'); })};
}

const minutes = clock => +clock.slice(0, 2) * 60 + +clock.slice(3);
// 같은 날 두 운동이 같은 달리기인가: 겹친 시간이 짧은 쪽의 절반 이상(HealthRules.sameRun과 같은 규칙, 분 단위).
function overlaps(aStart, aSec, bStart, bSec) {
  const a0 = minutes(aStart), a1 = a0 + aSec / 60, b0 = minutes(bStart), b1 = b0 + bSec / 60;
  const shorter = Math.min(a1 - a0, b1 - b0);
  return shorter > 0 && (Math.min(a1, b1) - Math.max(a0, b0)) * 2 >= shorter;
}
// 폰에서 온 달리기(runs) + 서버의 거리 기록 줄(rows: 휴지통 포함 [{id, track_id, day, data, deleted_at, updated_at}]) → 할 일.
//   add  = 새로 넣을 줄 [{day, data}]
//   mark = 손으로 적은 달리기에 시작 시각만 채울 줄 [{id, updatedAt, data}] (적어 둔 거리·시간은 그대로)
// 규칙(설계 4절): 같은 날 같은 시작 시각이거나 절반 이상 겹치는 줄이 있으면(휴지통·다른 습관 포함) 넣지 않는다 — 지운 달리기가 되살아나지 않는다.
// 받는 습관의 살아 있는 손 기록(시작 시각 없음, 달리기) 가운데 같은 날 거리 차이가 10% 안인 것은 같은 달리기로 본다(한 줄은 한 번만).
export function planRuns(runs, rows, trackId) {
  const add = [], mark = [], used = new Set();
  const timed = (rows || []).filter(x => x?.data && CLOCK.test(x.data.start || '') && x.data.seconds > 0).map(x => ({day: x.day, start: x.data.start, seconds: x.data.seconds}));
  for (const r of runs || []) {
    if (timed.some(x => x.day === r.day && (x.start === r.start || overlaps(x.start, x.seconds, r.start, r.seconds)))) continue;
    const hand = (rows || []).find(x => x.track_id === trackId && !x.deleted_at && x.day === r.day && x.data?.sport === 'run' && !x.data.start && !used.has(x.id)
      && Math.abs(x.data.meters - r.meters) <= Math.max(x.data.meters, r.meters) * 0.1);
    if (hand) { used.add(hand.id); mark.push({id: hand.id, updatedAt: hand.updated_at, data: {...hand.data, start: r.start}}); }
    else add.push({day: r.day, data: {sport: 'run', meters: r.meters, seconds: r.seconds, start: r.start}});
    timed.push({day: r.day, start: r.start, seconds: r.seconds});
  }
  return {add, mark};
}

// 상황마다 안내 한 줄(설계 7절, 걷기 noteLine과 같은 자리·같은 말): {text, act, label} 또는 null(보일 것 없음).
// app = runApp(), state·fields = 앱이 알린 상태(받기 전 ''), on = 이 습관이 달리기를 받는 습관인가, offer = [가져오기]를 보일 습관인가,
// denied = 물어봤는데 꺼져 있음, fail = 마지막 가져오기 실패.
export function runNote({app, state = '', fields = [], on = false, offer = false, denied = false, fail = false}) {
  if (!on && !offer) return null;
  if (app === 'old') return on ? {text: '폰 앱을 새 판으로 바꾸면 달리기가 저절로 들어와요'} : null;
  if (app !== 'yes' || state === 'off') return null;
  if (!on) return state === 'no-app' || state === 'update' || state === '' ? null : {text: '달리기를 폰에서 저절로 가져올 수 있어요', act: 'start', label: '가져오기'};
  if (state === 'no-app') return {text: 'Health Connect 앱이 있어야 해요', act: 'install', label: '설치'};
  if (state === 'update') return {text: 'Health Connect를 새 판으로 바꿔야 해요', act: 'install', label: '받기'};
  if (state === 'ask') return denied ? {text: '폰 건강 자료 읽기가 꺼져 있어요', act: 'settings', label: '설정 열기'}
    : {text: '운동·거리 기록을 폰에서 읽어요', act: 'ask', label: '허용'};
  if (state === 'failed' || fail) return {text: '달리기를 가져오지 못했어요', act: 'again', label: '다시'};
  if (state !== 'ready') return null;
  const off = [['m', '거리'], ['min', '운동']].filter(([k]) => !fields.includes(k)).map(([, n]) => n);
  if (off.length) return {text: `${off.join('·')} 읽기는 꺼져 있어요`, act: 'settings', label: '설정 열기'};
  return null;
}
