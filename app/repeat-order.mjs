// 습관 순서 계산 한 곳(순수 함수 — DOM·서버 없음). 순서 값은 습관 줄의 sort(정수) 하나이고, 습관을 늘어놓는 모든 화면이 이 차례를 쓴다.
// 차례: sort → 만든 때 → id. sort가 같거나 비어 있는 옛 자료도 늘 한 가지로 정해진다.
// 옮기기: 앞뒤 습관 사이의 빈 값 하나를 골라 그 습관 한 줄만 고친다(한 줄 고치기 = 다 되거나 안 되거나). 사이에 빈 값이 없을 때만 먼저 모두 GAP 간격으로 벌린다.
// 벌리기는 한 줄씩 저장해도 도중 어느 순간이든 차례가 그대로인 순서로 낸다 — 도중에 끊겨도, 그때 다른 기기가 읽어도 원래 순서다. 맨 끝 한 줄이 실제 옮기기다.
export const GAP = 1024, SORT_MAX = 1000000; // 서버 표 제약 app_repeat_tracks_sort_check와 같은 범위(-SORT_MAX~SORT_MAX)
export const sortOf = t => (Number.isInteger(t?.sort) ? t.sort : 0);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const compareTracks = (a, b) => sortOf(a) - sortOf(b) || cmp(String(a?.created_at || ''), String(b?.created_at || '')) || cmp(String(a?.id), String(b?.id));
export const orderTracks = tracks => [...(tracks || [])].sort(compareTracks);

// 놓을 자리는 번호가 아니라 옆 습관으로 적는다 {after: 바로 앞 습관 id, before: 바로 뒤 습관 id} — 다른 기기에서 줄이 늘거나 순서가 바뀌었어도 뜻이 남는다.
// 앞 습관이 있으면 그 바로 뒤, 없으면 뒤 습관 바로 앞, 둘 다 없어졌으면 맨 아래.
export function placeTrack(tracks, id, {after = null, before = null} = {}) {
  const me = tracks.find(t => t.id === id); if (!me) return [...tracks];
  const rest = tracks.filter(t => t.id !== id), a = rest.findIndex(t => t.id === after), b = rest.findIndex(t => t.id === before);
  const at = after && a >= 0 ? a + 1 : before && b >= 0 ? b : rest.length;
  return [...rest.slice(0, at), me, ...rest.slice(at)];
}
export function placeOf(tracks, id) {
  const i = tracks.findIndex(t => t.id === id);
  return {after: tracks[i - 1]?.id ?? null, before: tracks[i + 1]?.id ?? null};
}
// rows를 shown에 보이던 차례로(저장이 끝나기 전에 목록을 다시 읽은 때). shown에 없는 줄은 맨 뒤.
export function keepOrder(rows, shown) {
  const at = new Map(shown.map((t, i) => [t.id, i])), of = t => at.get(t.id) ?? shown.length;
  return [...rows].sort((a, b) => of(a) - of(b));
}

function between(prev, next) {
  if (!prev && !next) return 0;
  if (!next) { const v = sortOf(prev) + GAP; return v <= SORT_MAX ? v : null; }
  if (!prev) { const v = sortOf(next) - GAP; return v >= -SORT_MAX ? v : null; }
  const v = Math.floor((sortOf(prev) + sortOf(next)) / 2);
  return v > sortOf(prev) && v < sortOf(next) ? v : null;
}
// rows(보관한 것까지 서버의 모든 습관)에서 id를 place로 옮기는 저장 차례 [{id, from, sort}]. from = 지금 서버 값(그 값일 때만 고친다). 이미 그 자리면 [].
export function planMove(rows, id, place) {
  const now = orderTracks(rows), to = placeTrack(now, id, place), i = to.findIndex(t => t.id === id);
  if (i < 0 || now.every((t, k) => t.id === to[k].id)) return [];
  const me = to[i], one = between(to[i - 1], to[i + 1]);
  if (one !== null) return [{id, from: me.sort, sort: one}];
  const wide = new Map(now.map((t, k) => [t.id, (k + 1) * GAP])), change = now.filter(t => t.sort !== wide.get(t.id));
  const step = t => ({id: t.id, from: t.sort, sort: wide.get(t.id)});
  // 커지는 줄은 뒤에서부터, 작아지는 줄은 앞에서부터.
  const up = change.filter(t => wide.get(t.id) >= sortOf(t)).reverse(), down = change.filter(t => wide.get(t.id) < sortOf(t));
  const at = t => t && {sort: wide.get(t.id)};
  return [...up.map(step), ...down.map(step), {id, from: wide.get(id), sort: between(at(to[i - 1]), at(to[i + 1]))}];
}
