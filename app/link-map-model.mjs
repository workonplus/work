// LINK-서로연결 3단계(요청 4325, 설계 5-3·17절): 연결 지도의 자리 계산 — DOM·네트워크 없음(node --test).
// 서버 app_ties_map 답 {nodes, edges, more} → 그릴 칸(가로 칸·세로 줄)과 선. 칸 하나에 상자 하나라 상자끼리 겹치지 않는다.
// 둘레: 가로 세 칸. 가운데 = 물은 기록, 그 둘레 여덟 칸 = 바로 이어진 것, 그 바깥 위아래 줄 = 한 다리 건너(제 이음에 가까운 칸부터).
// 전체: 가로 다섯 칸 = 종류 묶음(서버 col). 칸마다 위에서부터, 넘으면 맨 아래 '+N'.
import {linkKey} from './link-model.mjs';

export const MAP_MODES = Object.freeze(['ring', 'all']);
const INNER = [[-1, 1], [1, 1], [0, 0], [0, 2], [-1, 0], [1, 2], [-1, 2], [1, 0]]; // [줄, 칸] — 적을 때도 고르게
const OUTER = [[-2, 1], [2, 1], [-2, 0], [2, 2], [-2, 2], [2, 0], [-3, 1], [3, 1]];

export function mapNodes(answer) {
  return (Array.isArray(answer?.nodes) ? answer.nodes : []).filter(n => n?.type && n.ref).map(n => ({
    type: n.type, ref: n.ref, key: linkKey(n), state: n.type === 'event' ? 'event' : 'live', title: n.title || '', quote: n.type === 'highlight' || n.type === 'memo' ? n.title || '' : '',
    d: n.d, col: n.col, place: n.place || '', calendar: n.calendar || '', homeType: n.home_type || '', homeRef: n.home_ref || '',
    // 잠금 판정(source-lock.js)에 쓰는 폴더. 노트와, 노트에 달린 밑줄·메모에만.
    note: n.type === 'note' || n.home_type === 'note' ? {id: n.type === 'note' ? n.ref : n.home_ref, metadata: {folder_id: n.folder_id ?? null, folder: n.folder ?? null}} : null,
  }));
}
/** 돌려줌 {cols, rows, cells: [{node, row, col}], lines: [{a, b, hot}](cells 차례), more: [{col, row, n}]} */
export function mapLayout(answer, mode) {
  const nodes = mapNodes(answer), edges = (answer?.edges || []).filter(([a, b]) => nodes[a] && nodes[b]);
  if (mode === 'all') {
    const cells = [], used = [0, 0, 0, 0, 0];
    for (const node of nodes) { const col = Math.min(5, Math.max(1, node.col || 5)) - 1; cells.push({node, col, row: used[col]++}); }
    const more = Object.entries(answer?.more || {}).filter(([, n]) => n > 0).map(([c, n]) => ({col: Number(c) - 1, row: used[Number(c) - 1]++, n}));
    return {cols: 5, rows: Math.max(1, ...used), cells, more, lines: edges.map(([a, b]) => ({a, b, hot: nodes[a].d === 0 || nodes[b].d === 0}))};
  }
  const at = nodes.map(() => null), next = nodes.map(() => new Set());
  for (const [a, b] of edges) { next[a].add(b); next[b].add(a); }
  let inner = 0; const free = [...OUTER], parent = new Map();
  nodes.forEach((n, i) => { if (n.d === 0) at[i] = [0, 1]; else if (n.d === 1 && inner < INNER.length) at[i] = INNER[inner++]; });
  nodes.forEach((n, i) => {
    if (n.d !== 2 || !free.length) return;
    const up = [...next[i]].find(j => nodes[j].d === 1 && at[j]);
    if (up === undefined) return;
    // 제 이음과 가까운 빈칸. 세로를 더 무겁게(위의 것은 위쪽 바깥, 아래 것은 아래쪽 바깥).
    const far = ([r, c]) => Math.abs(r - at[up][0]) * 2 + Math.abs(c - at[up][1]);
    const spot = free.reduce((best, s) => far(s) < far(best) ? s : best);
    free.splice(free.indexOf(spot), 1); at[i] = spot; parent.set(i, up);
  });
  const put = nodes.map((node, i) => ({node, i})).filter(x => at[x.i]), top = Math.min(...put.map(x => at[x.i][0]), 0), bottom = Math.max(...put.map(x => at[x.i][0]), 0);
  const seat = new Map(put.map((x, k) => [x.i, k]));
  // 선은 가운데 ↔ 둘레, 둘레 ↔ 그 바깥만(둘레끼리의 선은 상자를 가로질러 어지럽다 — [전체]에서 보인다).
  const lines = put.flatMap(({node, i}) => node.d === 1 ? [{a: seat.get(put.find(x => x.node.d === 0)?.i), b: seat.get(i), hot: true}] : node.d === 2 ? [{a: seat.get(parent.get(i)), b: seat.get(i), hot: false}] : []).filter(l => l.a !== undefined);
  return {cols: 3, rows: bottom - top + 1, cells: put.map(({node, i}) => ({node, row: at[i][0] - top, col: at[i][1]})), lines, more: []};
}
