// 글 칸 글자의 자리(start~end)를 <mark>로 감싸는 DOM 손질 한 곳(요청 5543번: 앱 글 칸 text-highlights.js와 공유 받은 화면·보내는 파일 share-marks.mjs가 같이 쓴다).
// 자리 계산은 순수 모델(text-highlights-model.mjs markRanges·memoSpots)이 하고, 여기는 받은 자리를 글자 마디에 옮기기만 한다. 칸 글자(textContent)는 바뀌지 않는다.
// ranges = [{start, end, id}] 앞에서 뒤 차례·서로 겹치지 않음. make({id, first}) → 감쌀 요소(first = 그 자리의 첫 조각). skip = 이 안의 글자는 감싸지 않는다(CSS 선택자).
export function wrapRanges(zoneEl, ranges, make, skip = '') {
  const nodes = [];
  const walker = zoneEl.ownerDocument.createTreeWalker(zoneEl, 4); // NodeFilter.SHOW_TEXT
  let pos = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) { nodes.push({n, start: pos, end: pos + n.data.length}); pos += n.data.length; }
  const segs = new Map(); // text node → [{s, e, id, first}]
  for (const r of ranges) {
    let first = true;
    for (const t of nodes) {
      const s = Math.max(r.start, t.start), e = Math.min(r.end, t.end);
      if (s >= e || (skip && t.n.parentElement?.closest(skip))) continue;
      if (!segs.has(t.n)) segs.set(t.n, []);
      segs.get(t.n).push({s: s - t.start, e: e - t.start, id: r.id, first});
      first = false;
    }
  }
  for (const [node, list] of segs) {
    for (const seg of list.sort((a, b) => b.s - a.s)) {
      if (seg.e < node.data.length) node.splitText(seg.e);
      const mid = seg.s > 0 ? node.splitText(seg.s) : node;
      const mark = make(seg);
      mid.replaceWith(mark);
      mark.append(mid);
      if (mid === node) break; // 이 마디 앞쪽은 더 없다
    }
  }
}
// 칸 글자의 pos번째 자리가 든 글자 마디와 그 안 자리. 없으면 null.
export function textAt(zoneEl, pos) {
  const w = zoneEl.ownerDocument.createTreeWalker(zoneEl, 4);
  let at = 0;
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (pos <= at + n.data.length) return {n, o: pos - at}; at += n.data.length; }
  return null;
}
