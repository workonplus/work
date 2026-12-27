// HAB-운동(요청 4184, 설계 docs/design/repeat-tracks.md 2-2·5-3·5-4절): 웨이트(세트)·달리기·수영(거리·시간)·등산(산 이름·왕복 시간, 22절) 숫자 계산 한 곳(순수 함수).
// 기록 줄 data 모양은 서버 검사 private.app_repeat_data_ok(migration 20261212110000)와 같다:
//   sets     = {exercise, sets:[{kg, reps, body?}]}  kg 0~500(0.5 단위), reps 1~100, 세트 30줄까지
//   distance = {sport:'run'|'swim', meters, seconds, avg_hr?, start?}  meters 1~200000, seconds 1~86400
//   등산     = 같은 distance 줄에 {sport:'hike', mountain, seconds, avg_hr?, start?}  산 이름 1~30자, 거리(meters) 없음(migration 20261229150000)
// 숫자는 화면이 기록 줄에서 계산한다(AI 없음, 저장 칸 없음). 단위는 kg·km(수영 m) 고정.
import {addDays, weekStartOf} from './repeat-model.mjs';

export const KG_STEP = 2.5, REPS_STEP = 1, SETS_MAX = 30, EXERCISE_MAX = 30, RECENT_EXERCISES = 6, TREND_N = 12;
export const DEFAULT_SET = Object.freeze({kg: 20, reps: 10});
export const SPORTS = Object.freeze([Object.freeze({id: 'run', name: '달리기'}), Object.freeze({id: 'swim', name: '수영'}), Object.freeze({id: 'hike', name: '등산'})]);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const roundKg = v => clamp(Math.round(Number(v) * 2) / 2, 0, 500);
export const roundReps = v => clamp(Math.round(Number(v)), 1, 100);
export const fmtNum = n => Number(n).toLocaleString('ko-KR', {maximumFractionDigits: 1});
// 종목 이름: 앞뒤 빈칸·겹친 빈칸만 맞춘다(사람이 쓴 그대로 묶음, 설계 5-4).
export const exerciseName = v => [...String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, EXERCISE_MAX).join('');
export const sameExercise = (a, b) => exerciseName(a).toLowerCase() === exerciseName(b).toLowerCase();

// 세트 묶음 → {volume, sets, reps, maxKg, uniform}. 맨몸(무게 0)은 볼륨 0, 횟수 합만.
export function setsStat(sets) {
  const list = Array.isArray(sets) ? sets : [];
  let volume = 0, reps = 0, maxKg = 0;
  for (const s of list) { volume += (Number(s.kg) || 0) * (Number(s.reps) || 0); reps += Number(s.reps) || 0; maxKg = Math.max(maxKg, Number(s.kg) || 0); }
  const uniform = list.length > 0 && list.every(s => s.kg === list[0].kg && s.reps === list[0].reps && !s.body === !list[0].body);
  return {volume, sets: list.length, reps, maxKg, uniform};
}
// '60kg × 8회 × 5세트' (모두 같을 때) · '5세트 · 38회'. 맨몸은 '8회 × 3세트'.
export function setsSummary(sets) {
  const st = setsStat(sets), first = sets?.[0];
  if (!st.sets) return '';
  if (st.uniform) return first.kg ? `${first.body ? '맨몸+' : ''}${fmtNum(first.kg)}kg × ${first.reps}회 × ${st.sets}세트` : `${first.reps}회 × ${st.sets}세트`;
  return `${st.sets}세트 · ${st.reps}회`;
}
export const volumeText = sets => { const v = setsStat(sets).volume; return v ? `볼륨 ${fmtNum(v)}kg` : ''; };

// 한 줄 고치기: 세트 줄 i의 무게·횟수를 바꾼 새 묶음.
export function stepSet(sets, i, key, delta) {
  return sets.map((s, k) => (k !== i ? s : key === 'kg' ? {...s, kg: roundKg(s.kg + delta)} : {...s, reps: roundReps(s.reps + delta)}));
}
export const addSet = sets => (sets.length >= SETS_MAX ? sets : [...sets, {...(sets.at(-1) || DEFAULT_SET)}]);
export const removeSet = (sets, i) => sets.filter((_, k) => k !== i);

// 최근 종목(이 트랙 기록 줄에서, 최근 순, 이름 하나에 한 번).
export function recentExercises(entries, n = RECENT_EXERCISES) {
  const out = [], seen = new Set();
  for (const e of [...entries].sort((a, b) => (b.day + (b.created_at || '')).localeCompare(a.day + (a.created_at || '')))) {
    const name = exerciseName(e.data?.exercise), key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key); out.push(name);
    if (out.length >= n) break;
  }
  return out;
}
// 그 종목의 지난번 세트(그날보다 앞 가장 최근 줄). 없으면 기본 한 세트.
export function lastSets(entries, name, beforeDay) {
  const prev = entries.filter(e => e.day < beforeDay && sameExercise(e.data?.exercise, name))
    .sort((a, b) => (b.day + (b.created_at || '')).localeCompare(a.day + (a.created_at || '')))[0];
  return prev?.data?.sets?.length ? prev.data.sets.map(s => ({kg: s.kg, reps: s.reps})) : [{...DEFAULT_SET}];
}
// 종목 추이: 최근 n번(날 순) 볼륨·최고 무게, 최고 볼륨.
export function exerciseTrend(entries, name, n = TREND_N) {
  const byDay = new Map();
  for (const e of entries) if (sameExercise(e.data?.exercise, name)) {
    const st = setsStat(e.data.sets), d = byDay.get(e.day) || {day: e.day, volume: 0, maxKg: 0, reps: 0};
    d.volume += st.volume; d.maxKg = Math.max(d.maxKg, st.maxKg); d.reps += st.reps; byDay.set(e.day, d);
  }
  const points = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-n);
  return {points, bestKg: Math.max(0, ...points.map(p => p.maxKg)), bestVolume: Math.max(0, ...points.map(p => p.volume))};
}
// 이번 주 웨이트: 운동한 날 수 + 종목별 볼륨 합(큰 순).
export function weekSets(entries, today) {
  const from = weekStartOf(today), to = addDays(from, 6), days = new Set(), vol = new Map();
  for (const e of entries) if (e.day >= from && e.day <= to) {
    days.add(e.day);
    const name = exerciseName(e.data?.exercise), key = name.toLowerCase(), cur = vol.get(key) || {name, volume: 0, reps: 0};
    const st = setsStat(e.data?.sets); cur.volume += st.volume; cur.reps += st.reps; vol.set(key, cur);
  }
  return {days: days.size, items: [...vol.values()].sort((a, b) => b.volume - a.volume || b.reps - a.reps)};
}

// ---- 거리·시간 ----
// '28:04' · '1:02:30' · '28' (분) → 초. 틀리면 null.
export function parseDuration(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const parts = t.split(':');
  if (parts.length > 3 || parts.some(p => !/^\d{1,3}$/.test(p))) return null;
  const n = parts.map(Number);
  const sec = parts.length === 1 ? n[0] * 60 : parts.length === 2 ? n[0] * 60 + n[1] : n[0] * 3600 + n[1] * 60 + n[2];
  if (parts.length > 1 && n.slice(1).some(v => v > 59)) return null;
  return sec >= 1 && sec <= 86400 ? sec : null;
}
export function fmtDuration(sec) {
  const s = Math.round(Number(sec) || 0), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60, two = v => String(v).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}
// 거리 칸 글자 → 미터. 달리기는 km(소수 2자리), 수영은 m.
export function parseDistance(sport, text) {
  const v = Number(String(text ?? '').trim().replace(',', '.'));
  if (!Number.isFinite(v) || v <= 0) return null;
  const m = sport === 'swim' ? Math.round(v) : Math.round(v * 1000);
  return m >= 1 && m <= 200000 ? m : null;
}
export const distanceInput = (sport, meters) => (meters == null ? '' : sport === 'swim' ? String(meters) : String(Math.round(meters / 10) / 100));
export const distanceText = (sport, meters) => (sport === 'swim' ? `${fmtNum(meters)}m` : `${(Math.round(meters / 10) / 100).toFixed(2)}km`);
// 페이스: 달리기 5'35"/km, 수영 2'05"/100m.
export function paceText(sport, meters, seconds) {
  if (!(meters > 0 && seconds > 0)) return '';
  const per = sport === 'swim' ? seconds / (meters / 100) : seconds / (meters / 1000);
  const s = Math.round(per), m = Math.floor(s / 60), r = s % 60;
  return `${m}'${String(r).padStart(2, '0')}"/${sport === 'swim' ? '100m' : 'km'}`;
}
// ---- 등산(산 이름·왕복 시간) ---- 거리·페이스는 없다.
export const isHike = d => d?.sport === 'hike';
export const mountainName = v => exerciseName(v).trim(); // 30자에서 잘린 끝 빈칸까지 걷는다(서버가 앞뒤 빈칸을 거절)
// '3:20' · '3시간 20분' · '320'(쌍점 없는 숫자판) → 초. 한두 자리 숫자만 쓰면 24까지는 시간, 그 위는 분. 틀리면 null.
export function parseHikeTime(text) {
  const t = String(text ?? '').trim();
  const m = /^(\d{1,2})\s*(?::|시간)\s*(?:(\d{1,2})\s*분?)?$/.exec(t) || /^(\d{1,2})(\d{2})$/.exec(t);
  const one = m ? null : /^(\d{1,2})(\s*분)?$/.exec(t);
  if (!m && !one) return null;
  const h = m ? +m[1] : one[2] || +one[1] > 24 ? 0 : +one[1], min = m ? +(m[2] || 0) : one[2] || +one[1] > 24 ? +one[1] : 0;
  const sec = h * 3600 + min * 60;
  return (m && min > 59) || sec < 60 || sec > 86400 ? null : sec;
}
const hourMin = sec => { const n = Math.max(1, Math.round((Number(sec) || 0) / 60)); return [Math.floor(n / 60), n % 60]; };
export const hikeTimeInput = sec => { const [h, m] = hourMin(sec); return `${h}:${String(m).padStart(2, '0')}`; };
export const hikeTimeText = sec => { const [h, m] = hourMin(sec); return [h ? `${h}시간` : '', m ? `${m}분` : ''].filter(Boolean).join(' '); };
export const hikeLine = d => `${mountainName(d?.mountain)} ${hikeTimeText(d?.seconds)}`.trim();
// 전에 적은 산(최근 순, 이름 하나에 한 번). rows = 기록 줄 [{day, created_at?, data}].
export function recentMountains(rows) {
  const out = new Map();
  for (const e of (rows || []).filter(e => isHike(e?.data)).sort((a, b) => (b.day + (b.created_at || '')).localeCompare(a.day + (a.created_at || '')))) {
    const name = mountainName(e.data.mountain); if (name && !out.has(name.toLowerCase())) out.set(name.toLowerCase(), name);
  }
  return [...out.values()];
}
export const distanceLine = d => isHike(d) ? hikeLine(d) : [distanceText(d.sport, d.meters), fmtDuration(d.seconds), paceText(d.sport, d.meters, d.seconds)].filter(Boolean).join(' · ');
// 이번 주 달리기·수영·등산: 종류마다 {count, meters, seconds, pace, longest}(등산은 횟수·시간만, 거리 0·페이스 '').
export function weekDistance(entries, today) {
  const from = weekStartOf(today), to = addDays(from, 6), out = new Map();
  for (const e of entries) if (e.day >= from && e.day <= to && e.data) {
    const s = e.data.sport, cur = out.get(s) || {sport: s, count: 0, meters: 0, seconds: 0, longest: 0};
    cur.count++; cur.meters += e.data.meters || 0; cur.seconds += e.data.seconds; cur.longest = Math.max(cur.longest, e.data.meters || 0);
    out.set(s, cur);
  }
  return SPORTS.map(s => out.get(s.id)).filter(Boolean).map(w => ({...w, pace: paceText(w.sport, w.meters, w.seconds)}));
}
// 그날 칩 글자: 웨이트 '2종목', 거리 '5.02km'(그날 합, 종류 하나일 때), 등산 '가상산 3시간 20분'(여럿이면 '등산 2번 5시간'). 등산은 거리 합에 섞지 않는다.
export function chipExtra(shape, dayEntries) {
  if (!dayEntries.length) return '';
  if (shape === 'sets') { const n = new Set(dayEntries.map(e => exerciseName(e.data?.exercise).toLowerCase())).size; return n ? `${n}종목` : ''; }
  if (shape === 'distance') {
    const hikes = dayEntries.filter(e => isHike(e.data)), far = dayEntries.filter(e => !isHike(e.data));
    const sports = new Set(far.map(e => e.data?.sport)), meters = far.reduce((a, e) => a + (e.data?.meters || 0), 0);
    const hike = hikes.length === 1 ? hikeLine(hikes[0].data) : hikes.length ? `등산 ${hikes.length}번 ${hikeTimeText(hikes.reduce((a, e) => a + e.data.seconds, 0))}` : '';
    return [!far.length ? '' : sports.size === 1 ? distanceText([...sports][0], meters) : `${far.length}번`, hike].filter(Boolean).join(', ');
  }
  return '';
}
