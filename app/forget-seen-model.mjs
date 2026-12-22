// 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21: 잊지 말기에 두고 보는 줄이라도 한 번 본 뒤에는 '새 숫자'처럼 뜨지 않게)의 순수 계산(DOM·네트워크 없음).
// 숫자(메뉴 '홈' 옆·폰 하단바 점·홈 '잊지 말기 n ›')는 잊지 말기 목록의 처리 전 줄 가운데 '아직 안 본 줄'만 센다. 목록에는 그대로 남는다.
// '봄' = 잊지 말기 목록이 화면에 다 그려진 순간 그때 있는 줄 모두(forget-list.js가 markSeen 값을 저장한다).
// 저장: 서버 화면 기억 view_prefs.forget_seen(내 프로필 행, owner RLS — 기기 저장 없음) = {at: 본 시각(ISO, UTC), keys?: 다가오는 것 열쇠 1~20개}.
//   모양은 DB 검사(migration 20261221170000_profile_view_prefs_forget_seen)와 같다. 줄 제목·id 원문은 남기지 않는다.
// 줄마다 '떠오른 때'(surface)를 본 시각과 비교한다:
//   - 가족 제안·업데이트: 만든 때(created_at). 본 뒤에 새로 생긴 줄만 센다.
//   - 기다리는 것(지난 것만 셈): 만든 때·기다림이 끝난 날 0시(서울)·[다시 알림] 시각 가운데 가장 늦은 때 — 다시 알림 시각이 오면 다시 센다.
//   - 다가오는 것: 일정·할 일에는 만든 때가 없어(Google 원본) 본 열쇠(줄 id 해시 8자 + 날짜)로 가린다. 열쇠는 날짜가 지나면 버리고 20개까지.
// 본 기록이 없으면(처음, 또는 서버가 이 칸을 아직 모를 때) 지금처럼 처리 전 줄을 모두 센다.
import {seoulDateKey} from './meeting-time.js';
import {idKey} from './forget-upcoming-model.mjs';
import {lateFrom} from './forget-waiting-model.mjs';

export const SEEN_KEYS_MAX = 20;
export const SEEN_KEY_RE = /^[0-9a-z]{8}:\d{4}-\d{2}-\d{2}$/;
export const SEEN_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const ms = v => { const t = Date.parse(String(v || '')); return Number.isFinite(t) ? t : null; };
const keyDay = key => key.slice(-10);

// 다가오는 것 줄 하나의 본 열쇠(종류 첫 글자 + id의 해시 8자 + 줄 날짜). 같은 일정이라도 날짜가 바뀌면 새 줄이다.
export const upcomingSeenKey = item => `${idKey(`${String(item?.kind || '').slice(0, 1)}:${item?.id}`)}:${item?.day}`;

// 서버 값 → 믿을 수 있는 모양 {at: 밀리초 | null, keys: []}. 모양이 틀리면 본 기록 없음으로 본다.
export function readSeen(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !SEEN_AT_RE.test(String(value.at || ''))) return {at: null, keys: []};
  const keys = [];
  for (const k of Array.isArray(value.keys) ? value.keys : []) if (typeof k === 'string' && SEEN_KEY_RE.test(k) && !keys.includes(k)) keys.push(k);
  return {at: ms(value.at), keys: keys.slice(-SEEN_KEYS_MAX)};
}
// 두 본 기록 가운데 더 나중 것(이 기기 메모리 · 서버에서 새로 읽은 값). 열쇠는 둘을 합친다.
export function newerSeen(a, b) {
  const x = readSeen(a), y = readSeen(b);
  if (x.at === null) return y.at === null ? null : b;
  if (y.at === null) return a;
  const later = x.at >= y.at ? a : b, keys = [...new Set([...x.keys, ...y.keys])].slice(-SEEN_KEYS_MAX);
  return keys.length ? {at: later.at, keys} : {at: later.at};
}

// 기다리는 것 줄이 '지난 것'으로 떠오른 때(밀리초).
export function waitingSurface(item) {
  const from = lateFrom(item || {});
  return Math.max(ms(item?.created) ?? 0, /^\d{4}-\d{2}-\d{2}$/.test(from || '') ? ms(`${from}T00:00:00+09:00`) : 0, ms(item?.remindAt) ?? 0);
}

// 처리 전 줄 가운데 안 본 줄 수. updates = 미분류 업데이트의 만든 때 목록(모르면 null → 셈도 null, 표시를 내린다).
// family = 가족 제안 줄({at: 만든 때}) | null, upcoming = 다가오는 것 줄 | null, waiting = 지난 기다리는 것 줄 | null(null은 0줄).
export function freshCount({family = null, updates, upcoming = null, waiting = null} = {}, seenValue = null) {
  if (!Array.isArray(updates)) return null;
  const seen = readSeen(seenValue), list = v => (Array.isArray(v) ? v : []);
  if (seen.at === null) return list(family).length + updates.length + list(upcoming).length + list(waiting).length;
  const after = t => t !== null && t > seen.at;
  return list(family).filter(n => after(ms(n?.at))).length
    + updates.filter(t => after(ms(t))).length
    + list(waiting).filter(w => waitingSurface(w) > seen.at).length
    + list(upcoming).filter(it => !seen.keys.includes(upcomingSeenKey(it))).length;
}

// 목록을 본 뒤 저장할 값: 본 시각 = now와 지금 보이는 줄의 가장 늦은 '떠오른 때' 가운데 나중 것
//   (기기 시계가 서버보다 늦어도 방금 본 줄이 '본 뒤에 생긴 줄'로 남지 않게), 열쇠 = 오늘 이후 날짜의 옛 열쇠 + 지금 보이는 다가오는 것 열쇠(겹침 없음, 20개까지 — 넘치면 오래된 것부터 버림).
// family·updates·waiting은 freshCount와 같은 모양(지금 보이는 줄).
export function markSeen(prevValue, {now = new Date(), upcoming = [], family = null, updates = null, waiting = null} = {}) {
  const today = seoulDateKey(now), prev = readSeen(prevValue), list = v => (Array.isArray(v) ? v : []);
  const latest = Math.max(now.getTime(), ...list(family).map(n => ms(n?.at) ?? 0), ...list(updates).map(t => ms(t) ?? 0), ...list(waiting).map(waitingSurface));
  const at = new Date(latest).toISOString();
  const keys = [];
  for (const k of [...prev.keys, ...(Array.isArray(upcoming) ? upcoming : []).map(upcomingSeenKey)]) if (SEEN_KEY_RE.test(k) && keyDay(k) >= today && !keys.includes(k)) keys.push(k);
  const kept = keys.slice(-SEEN_KEYS_MAX);
  return kept.length ? {at, keys: kept} : {at};
}
// 서버 값이 이 모양인가(view-prefs.js 허용 검사, DB 검사와 같은 규칙).
export const forgetSeenOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(k => k === 'at' || k === 'keys') && SEEN_AT_RE.test(String(v.at || ''))
  && (!('keys' in v) || (Array.isArray(v.keys) && v.keys.length >= 1 && v.keys.length <= SEEN_KEYS_MAX && v.keys.every(k => typeof k === 'string' && SEEN_KEY_RE.test(k))));
