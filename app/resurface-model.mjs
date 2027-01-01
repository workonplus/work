// READ-밑줄다시보기(요청 4214, 설계 docs/design/highlight-resurface.md, 사용자 결정 2026-12-12 — 이슈 4214 마지막 댓글):
// 홈 [하루] 매일 '다시 볼 밑줄' 5줄을 고르는 규칙. 화면·서버 호출 없이 node --test로 확인한다(tests/resurface-model.test.mjs).
// - 후보 = 밑줄(형광 포함)과 메모. AI를 쓰지 않는다.
// - 고르기 = 무작위 5줄(요청 4294 사용자 결정 '기본 5개' — 처음엔 3줄; 줄 수는 아래 PICK_COUNT 한 곳). 같은 날에는 같은 5줄 — 순서를 그날 날짜를 씨앗으로 섞으므로
//   새로고침·다른 기기에서도 그날은 같다(본 기록을 아직 저장하지 못했어도 같은 날짜·같은 후보면 같은 5줄).
// - 빼는 것: 지난 14일 안에 본 것 · 가족 노트(부르는 쪽이 후보를 만들 때 뺀다) · '다시 안 보기' · 지운 원문(부르는 쪽이 뺀다).
// - 같은 글에서는 하루 한 줄(같은 글에서 여럿이 나오지 않게).
// - 계산은 잊지 말기 고르기 부품(family-remind-model.mjs)의 pickToday·pickOther·lineKey를 그대로 부르되 줄 수 n만 PICK_COUNT로 넘긴다(설계 질문 6 '가' — 잊지 말기의 SHOW 3은 그대로). 섞은 차례를
//   줄 자리(index)로 넘기고 본 날 기록은 비워 넘기므로, 그 부품의 '오늘 이미 고른 줄은 그대로, 빈 자리만 다음 줄로'·'[↻] 지금 줄 빼고 다음 줄들'이
//   그대로 무작위 차례에 걸린다.
// - 본 기록은 서버 화면 기억 view_prefs.resurface(내 프로필 행, owner RLS)에 둔다(기기 저장 없음). 모양은 DB 검사
//   (migration 20261212170000_profile_view_prefs_resurface)와 같다:
//   {seen?: {'YYYY-MM-DD': [열쇠 8자, …]}, skip?: [열쇠 8자, …]}. 열쇠는 밑줄·메모 id의 짧은 해시라 글 내용은 저장하지 않는다.
//   seen[오늘]의 마지막 5개 = 오늘 보이는 5줄(따로 picks 칸을 두지 않아 화면 기억 4000바이트 한도 안에서 작게).
import {lineKey, pickToday, pickOther} from './family-remind-model.mjs';

export const PICK_COUNT = 5; // 하루에 보이는 줄 수(요청 4294) — 화면·본 기록 상한이 모두 이 숫자를 따른다
export const SEEN_DAYS = 14; // 이 날수 안에 본 것은 다시 고르지 않는다
export const SEEN_KEYS_MAX = SEEN_DAYS * PICK_COUNT; // 본 기록 열쇠 상한(14일 × 5줄 = 70) — 넘치면 오래된 날부터 버린다
export const SEEN_DAY_MAX = 30; // 하루에 남기는 열쇠 상한(DB 검사와 같음 — [↻]를 많이 눌러도)
export const SKIP_MAX = 30; // '다시 안 보기' 열쇠 상한(넘치면 오래된 것부터 버림 — 다시 후보가 될 뿐)
export const KEY_RE = /^[0-9a-z]{8}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);

// 후보 하나의 열쇠: kind 'h'(밑줄)·'m'(메모) + id의 짧은 해시 8자(소문자 영문·숫자).
export const itemKey = (kind, id) => lineKey(`${kind}:${id}`).padEnd(8, '0').slice(0, 8);
// 'YYYY-MM-DD'에 n일 더하기(달력 날짜만 — 시간대와 상관없음).
export function addDays(day, n) {
  const t = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) + n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

// 서버 값 → 믿을 수 있는 모양 {seen: {day: [keys]}, skip: [keys]}. 모양이 다른 부분만 버린다.
export function readResurface(value) {
  const r = plain(value) ? value : {};
  const seen = {};
  if (plain(r.seen)) {
    for (const [day, keys] of Object.entries(r.seen)) {
      if (!DAY_RE.test(day) || !Array.isArray(keys)) continue;
      const ok = [...new Set(keys.filter(k => typeof k === 'string' && KEY_RE.test(k)))];
      if (ok.length) seen[day] = ok;
    }
  }
  const skip = Array.isArray(r.skip) ? [...new Set(r.skip.filter(k => typeof k === 'string' && KEY_RE.test(k)))] : [];
  return {seen, skip};
}
// 저장 값(비면 null = 칸 지움). 날짜 차례대로, 오래된 날짜가 먼저.
export function savedResurface(rec) {
  const out = {};
  const days = Object.keys(rec.seen || {}).filter(d => (rec.seen[d] || []).length).sort();
  if (days.length) out.seen = Object.fromEntries(days.map(d => [d, [...rec.seen[d]]]));
  if ((rec.skip || []).length) out.skip = [...rec.skip];
  return Object.keys(out).length ? out : null;
}
const same = (a, b) => JSON.stringify(savedResurface(a)) === JSON.stringify(savedResurface(b));

// 오늘 보이는 줄의 열쇠 = seen[오늘]의 마지막 PICK_COUNT개.
export const currentKeys = (rec, today) => (rec.seen?.[today] || []).slice(-PICK_COUNT);
// 고르지 않을 열쇠: 지난 14일(오늘 빼고) 안에 본 것 + 오늘 [↻]로 넘긴 것(지금 줄 빼고) + 다시 안 보기.
function blocked(rec, today) {
  const from = addDays(today, -SEEN_DAYS), out = new Set(rec.skip || []);
  for (const [day, keys] of Object.entries(rec.seen || {})) if (day >= from && day < today) for (const k of keys) out.add(k);
  const now = new Set(currentKeys(rec, today));
  for (const k of rec.seen?.[today] || []) if (!now.has(k)) out.add(k);
  for (const k of now) if ((rec.skip || []).includes(k)) out.add(k);
  else out.delete(k);
  return out;
}
// 그날의 섞은 차례: 날짜 + 열쇠의 해시(씨앗 = 날짜). 같은 날·같은 후보면 어느 기기에서나 같은 차례.
const shuffleKey = (today, key) => lineKey(`${today}:${key}`);
// 후보 목록(cands: [{key, source, …}]) → 오늘 고를 줄들(부품에 넘길 모양 {key, index, item}). 같은 글(source)은 하나만 —
// 지금 보이는 줄이 있는 글은 그 줄을 남긴다.
export function poolOf(cands, rec, today) {
  const no = blocked(rec, today), now = new Set(currentKeys(rec, today));
  // 오늘 [↻]로 넘긴 줄의 글(source)도 그날은 다시 고르지 않는다(같은 글은 하루 한 줄 — 넘긴 뒤 같은 글의 다른 줄이 나오지 않게).
  const passed = new Set((rec.seen?.[today] || []).filter(k => !now.has(k)));
  const passedSources = new Set((cands || []).filter(c => c && passed.has(c.key)).map(c => c.source || c.key));
  const list = (cands || []).filter(c => c && KEY_RE.test(c.key) && !no.has(c.key) && !(passedSources.has(c.source || c.key) && !now.has(c.key)))
    .map(c => ({c, at: shuffleKey(today, c.key)}))
    .sort((a, b) => (now.has(a.c.key) !== now.has(b.c.key) ? (now.has(a.c.key) ? -1 : 1) : a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const seenSource = new Set(), out = [];
  for (const {c} of list) {
    const src = c.source || c.key;
    if (seenSource.has(src)) continue;
    seenSource.add(src); out.push(c);
  }
  // 줄 자리 = 그날 섞은 차례(지금 줄을 앞에 모은 것은 '같은 글 하나'를 고를 때만 — 자리는 다시 섞은 차례로).
  return out.map(c => ({c, at: shuffleKey(today, c.key)})).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    .map(({c}, index) => ({key: c.key, index, item: c}));
}
// 오늘의 5줄. other = [↻ 다른 것](지금 줄 빼고 다음 5줄). 반환 {picks: 후보들(섞은 차례), total: 고를 수 있는 수, more: [↻]로 바꿀 것이 있나}.
// held = 지금 보이는 줄 가운데 잠겨서 가린 수(후보에서 빠져 온다): 그만큼 덜 고른다 — 빈 자리를 채우지 않아 풀었을 때 그 줄이 그대로 돌아온다.
export function pickResurface(cands, rec, today, {other = false, held = 0} = {}) {
  const lines = poolOf(cands, rec, today);
  const remind = {day: today, picks: currentKeys(rec, today), seen: {}};
  const got = other ? pickOther(lines, remind, today, PICK_COUNT) : pickToday(lines, remind, today, PICK_COUNT - held);
  return {picks: got.picks.map(l => l.item), total: lines.length, more: lines.length > got.picks.length};
}
// 보인 줄을 오늘 본 것으로 적은 새 기록. 이미 오늘 마지막 줄이 이 줄들이면 null(서버에 다시 쓰지 않음).
// 14일보다 오래된 날은 버리고, 열쇠가 SEEN_KEYS_MAX를 넘으면 오래된 날부터 버린다.
export function markSeen(rec, today, keys) {
  const want = (keys || []).filter(k => KEY_RE.test(k));
  if (!want.length) return null;
  const from = addDays(today, -SEEN_DAYS), seen = {};
  for (const [day, list] of Object.entries(rec.seen || {})) if (day >= from && day <= today) seen[day] = [...list];
  const todayList = (seen[today] || []).filter(k => !want.includes(k)).concat(want).slice(-SEEN_DAY_MAX);
  seen[today] = todayList;
  let total = Object.values(seen).reduce((n, l) => n + l.length, 0);
  for (const day of Object.keys(seen).sort()) {
    if (total <= SEEN_KEYS_MAX || day === today) break;
    total -= seen[day].length; delete seen[day];
  }
  const next = {seen, skip: [...(rec.skip || [])]};
  return same(next, rec) ? null : next;
}
// '다시 안 보기': 빼기 목록 끝에 더한 새 기록(SKIP_MAX를 넘으면 오래된 것부터 버림).
export function addSkip(rec, key) {
  if (!KEY_RE.test(key) || (rec.skip || []).includes(key)) return null;
  return {seen: {...(rec.seen || {})}, skip: [...(rec.skip || []), key].slice(-SKIP_MAX)};
}
// 줄 한 줄 글: 밑줄 글(없으면 메모)을 한 줄로(줄바꿈·연속 공백 하나로).
export const oneLine = v => String(v ?? '').replace(/\s+/g, ' ').trim();
