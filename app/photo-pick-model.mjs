// 사진 고르기 창(photo-pick.js)의 계산(화면 없이 시험한다). 설계 docs/design/photo-picker.md.

export const PICK_FILTERS = Object.freeze(['all', 'star', 'shot']);

// 고른 차례. 앞에 고른 것은 그 차례 그대로, 새로 고른 것은 처음 누른 칸(anchor)에서 가까운 차례로 뒤에 붙는다 — 위로 끌어도 누른 칸이 먼저다.
// order = 화면 차례(고를 수 있는 칸만). 거기 없는 새 것은 버린다. max장에서 멈춘다. 반환 {keys, over(넘쳐 버린 수)}.
export function arrangePicks(prev, next, order, {anchor = null, max = Infinity} = {}) {
  const at = new Map(order.map((k, i) => [k, i])), had = new Set(prev), zero = at.get(anchor);
  const kept = prev.filter(k => next.has(k)), fresh = [...next].filter(k => !had.has(k) && at.has(k));
  if (zero === undefined) fresh.sort((a, b) => at.get(a) - at.get(b));
  else fresh.sort((a, b) => Math.abs(at.get(a) - zero) - Math.abs(at.get(b) - zero) || at.get(a) - at.get(b));
  const all = [...kept, ...fresh], keys = all.slice(0, Math.max(0, max));
  return {keys, over: all.length - keys.length};
}

// 창에 보일 사진: 동영상은 받지 않는 곳이라 뺀다. day = 그날만.
export function shownPhotos(items, {filter = 'all', day = '', starred = () => false} = {}) {
  return items.filter(it => !it.video && (!day || it.day === day) && (filter === 'all' || (filter === 'star' ? starred(it) : it.screenshot === true)));
}

// 앱 안 창을 열지(true), 폰·브라우저의 기본 고르기 창을 열지(false). 누른 그 순간 아는 값으로만 정한다(기본 창은 누른 순간에만 열린다).
// features: 서버 기능 목록(모르면 null), locked: 사진 화면이 잠겼거나 잠금 설정을 아직 모름, phone: 폰 앱 사진을 쓸 수 있음,
// drive: 원드라이브 연결(true·false, 아직 모르면 null), gdrive: 구글 드라이브 사진을 켜 둠.
export function picksInside({features = null, locked = false, phone = false, drive = null, gdrive = false} = {}) {
  if (!Array.isArray(features) || !features.includes('full_app') || locked) return false;
  return phone || gdrive || drive !== false;
}
