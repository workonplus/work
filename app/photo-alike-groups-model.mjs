// PHOTO-더하기 P4b 비슷한 사진 정리(요청 4180번 ②, 고른 모양 docs/design/approved/photo-more.md A①): 묶음 계산 한 곳.
// 재료 = 서버 닮은 사진 줄(app_photo_alikes, 폰 앱이 계산해 적음). 점수가 높고(ALIKE_MIN 이상) 같은 날 찍은 폰 사진끼리만 이어 묶는다(이어진 사진끼리 한 묶음).
// 줄이 한 방향만 있어도(짝을 한 줄만 저장) 양쪽을 잇는다. 얼굴 줄(kind 'face')·동영상은 묶지 않는다. 묶음마다 남길 한 장을 고른다:
// ★ 별표 → 앨범에 든 사진 → (잘 나온 정도 — 점수 표가 생기면 여기) → 큰 사진. 앞 기준에서 갈리면 그 이유를 한 줄로 보인다.
// ★·앨범 사진은 남길 한 장이 아니어도 지울 것에 넣지 않는다(지킨 사진). 화면에 사진·숫자 묶음은 오지 않고 열쇠·점수만 쓴다.
export const ALIKE_FILTER = 'alike';
export const ALIKE_MIN = 0.93;
export const ALIKE_GROUPS_MAX = 60;   // 한 번에 보이는 묶음 수
export const ALIKE_GROUP_MAX = 12;    // 한 묶음 사진 수(넘으면 앞 12장만)
export const ALIKE_KEYS_MAX = 1500;   // 폰에 물어볼 사진 수 상한
export const KEEP_REASON = Object.freeze({star: '★ 별표한 사진이에요', album: '앨범에 넣은 사진이에요', big: '가장 큰 사진이에요', hand: '직접 선택했어요'});
const PHONE_KEY = /^ms:\d{1,18}$/;

// 서버 줄 → 이을 짝 [{a, b}](폰 사진끼리·생김새 줄·점수 ALIKE_MIN 이상, 같은 짝 한 번, 점수 높은 순).
export function alikeEdges(rows, {min = ALIKE_MIN} = {}) {
  const best = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || (r.kind && r.kind !== 'look') || (r.source && r.source !== 'phone') || (r.other_source && r.other_source !== 'phone')) continue;
    const a = String(r.item_key || ''), b = String(r.other_key || '');
    if (!PHONE_KEY.test(a) || !PHONE_KEY.test(b) || a === b || !Number.isFinite(r.score) || r.score < min) continue;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!best.has(k) || best.get(k).score < r.score) best.set(k, {a, b, score: r.score});
  }
  return [...best.values()].sort((x, y) => y.score - x.score);
}
// 짝에 나온 열쇠(점수 높은 짝부터 max개).
export function edgeKeys(edges, max = ALIKE_KEYS_MAX) {
  const out = new Set();
  for (const e of edges) { if (out.size + 2 > max) break; out.add(e.a); out.add(e.b); }
  return [...out];
}
// 짝 + 폰에서 받은 사진 칸(byKey: 열쇠 → 칸) → 묶음 [{id, day, items}]. 같은 날 사진끼리만 잇고, 두 장 이상만. 최근 날 먼저, 묶음 안은 찍은 순.
export function alikeGroups(edges, byKey, {groupsMax = ALIKE_GROUPS_MAX, groupMax = ALIKE_GROUP_MAX} = {}) {
  const parent = new Map();
  const find = k => { let r = k; while (parent.get(r) !== r) r = parent.get(r); let c = k; while (parent.get(c) !== r) { const n = parent.get(c); parent.set(c, r); c = n; } return r; };
  const ok = k => { const it = byKey.get(k); return !!it && !it.video; };
  for (const e of edges) {
    if (!ok(e.a) || !ok(e.b) || byKey.get(e.a).day !== byKey.get(e.b).day) continue;
    for (const k of [e.a, e.b]) if (!parent.has(k)) parent.set(k, k);
    const ra = find(e.a), rb = find(e.b);
    if (ra !== rb) parent.set(ra, rb);
  }
  const sets = new Map();
  for (const k of parent.keys()) { const r = find(k); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(byKey.get(k)); }
  const byTime = (a, b) => String(a.taken_at || '').localeCompare(String(b.taken_at || '')) || String(a.key).localeCompare(String(b.key));
  return [...sets.values()].filter(list => list.length > 1)
    .map(list => { const items = list.sort(byTime).slice(0, groupMax); return {id: items[0].key, day: items[0].day, items}; })
    .sort((a, b) => String(b.day).localeCompare(String(a.day)) || byTime(b.items[0], a.items[0])).slice(0, groupsMax);
}
// 남길 한 장과 이유. held(item) = 'star'|'album'|''(지킨 사진인지, 둘 다면 'star'). 답: {keep(칸), reason(KEEP_REASON 열쇠)}.
export function pickKeep(items, {held = () => ''} = {}) {
  let pool = items.slice(), reason = '';
  for (const kind of ['star', 'album']) {
    const got = pool.filter(it => held(it) === kind);
    if (got.length && got.length < pool.length) { pool = got; reason ||= kind; }
    if (pool.length === 1) break;
  }
  const px = it => (Number.isFinite(it.width) && Number.isFinite(it.height) ? it.width * it.height : 0);
  let keep = pool[0];
  for (const it of pool) if (px(it) > px(keep)) keep = it;
  return {keep, reason: reason || 'big'};
}
// 한 묶음의 화면 값: slots(자리 순서 — 맨 앞이 크게 보이는 남길 한 장), drop(지울 칸 id), safe(지킨 칸 id), why(이유 한 줄).
// hand = 사용자가 고른 남길 칸 id(없으면 자동). slots = 앞서 그린 자리 순서(있으면 남길 칸과 눌린 칸만 자리를 바꾼다 — 다른 칸은 제자리).
export function groupView(group, {held = () => '', hand = null, slots = null} = {}) {
  const ids = group.items.map(it => it.id), auto = pickKeep(group.items, {held});
  const keepId = hand && ids.includes(hand) ? hand : auto.keep.id;
  let order = Array.isArray(slots) && slots.length === ids.length && slots.every(id => ids.includes(id)) ? slots.slice() : [auto.keep.id, ...ids.filter(id => id !== auto.keep.id)];
  const at = order.indexOf(keepId);
  if (at > 0) { order[at] = order[0]; order[0] = keepId; }
  const safe = group.items.filter(it => it.id !== keepId && held(it)).map(it => it.id);
  const drop = ids.filter(id => id !== keepId && !safe.includes(id));
  return {keepId, slots: order, drop, safe, why: KEEP_REASON[hand && keepId === hand && hand !== auto.keep.id ? 'hand' : auto.reason]};
}
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
export const groupHead = group => { const m = DAY.exec(String(group?.day || '')); return {count: `${group.items.length}장`, day: m ? `${Number(m[2])}월 ${Number(m[3])}일` : ''}; };
export const alikeSummary = views => { const drop = views.reduce((n, v) => n + v.drop.length, 0); return views.length ? `비슷한 묶음 ${views.length} · 삭제할 사진 ${drop}장` : ''; };
export const dropLabel = n => `나머지 ${n}장 삭제`;
