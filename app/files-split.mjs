// 드라이브 칸 폭 두 가지를 서버의 수 하나(split_ratio.files, 0~1)에 담는다 — 세 칸 화면이 경계 둘을 한 수에 담는 split-resize.js encodeTriple과 같은 방식.
// 앞 세 자리 = 폴더 나무 몫(천분율), 뒤 세 자리 = 두 목록 중 왼쪽 몫(천분율). 전에 저장한 나무 몫은 소수 네 자리라 뒤 세 자리가 늘 100의 배수다 → '왼쪽 몫 없음(반반)'.
// null = 기본. 나무 기본(22%)만 있는 채 왼쪽 몫을 담으면 나무 몫은 기본값 그대로 적는다.
export const TREE_DEFAULT = .22;
export function decodeFilesSplit(value) {
  if (!(value > 0 && value < 1)) return {tree: null, pane: null};
  const n = Math.round(value * 1e6), tree = Math.floor(n / 1000), pane = n % 1000;
  if (pane % 100 === 0) return {tree: value, pane: null};
  return {tree: tree === TREE_DEFAULT * 1000 ? null : tree / 1000, pane: pane / 1000};
}
export function encodeFilesSplit({tree = null, pane = null}) {
  if (pane == null) return tree == null ? null : Math.round(tree * 1e4) / 1e4;
  const t = Math.min(998, Math.max(1, Math.round((tree ?? TREE_DEFAULT) * 1000)));
  let p = Math.min(998, Math.max(1, Math.round(pane * 1000)));
  if (p % 100 === 0) p += 1;
  return (t * 1000 + p) / 1e6;
}
