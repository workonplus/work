// ED-표크기끌기: everything about a table's size in the editor, taken out of ed-editor.js (docs/rules/big-files.md): column widths (the
// column edge drag, a double click that fits a column, freezing shown widths), row heights, the handle at the table's bottom right
// corner that drags both, and the table and row drawing (TableView, RowView). The opener (ed-editor.js) passes the ProseMirror bundle
// and its view; this file never calls back into ed-editor.js. What is saved: the cells' colwidth and the rows' height (ed-schema.mjs),
// drawn the same by every reader (ed-render.mjs).
import {LIMITS, widthsOfRow, tableLayout, scaleWidths, rowHeightOf} from './ed-schema.mjs';

export const MIN_COL = 32;
// The corner handle: how far (px) the hand may drift across the way it drags before that way counts too.
export const DRAG_SLOP = 6;
// dx, dy = the hand's way since the press → which of the two sizes it changes. The longer way always counts (a 2px width fix
// still works); the other one only past DRAG_SLOP, so a sideways drag never touches the rows and an up-down drag never the columns.
export function dragAxes(dx, dy, slop = DRAG_SLOP) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  return {x: ax > slop || (ax > 0 && ax >= ay), y: ay > slop || (ay > 0 && ay > ax)};
}
// Row heights for a table dragged to `target` px in all: every row by the same factor, but none under what its letters need
// (least, px per row); the rows that stop there leave the rest to the others. Returns px per row, 0 = as high as its letters.
export function scaleHeights(heights, least, target) {
  const n = heights.length, fixed = Array(n).fill(false);
  const need = least.reduce((a, b) => a + b, 0), want = Math.max(need, Number.isFinite(target) ? target : 0);
  let left = want, sum = heights.reduce((a, b) => a + b, 0);
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < n; i++) {
      if (fixed[i] || heights[i] * left / sum >= least[i]) continue;
      fixed[i] = true; left -= least[i]; sum -= heights[i]; again = true;
    }
  }
  return heights.map((h, i) => {
    const px = fixed[i] ? 0 : Math.min(LIMITS.rowHeight, Math.round(h * left / sum));
    return px > least[i] + .5 ? px : 0; // half a pixel over the letters is only rounding
  });
}

// ctx: pm (the bundle), N (node types), view() (the editor view, made later), measure (the hidden measuring box), touchPhone (media
// query or null), say(text) (the status line). Returns the parts ed-editor.js wires in; destroy() lets go of the media query.
export function mountTableSize({pm, N, view: viewNow, measure, touchPhone, say}) {
  // Column widths: before a column edge drag starts, every column gets its shown width (so nothing jumps), and when it
  // ends, a table wider than the text is scaled down to fit (the saved widths are what every reader shows, as shares).
  const textWidth = () => {
    const cs = getComputedStyle(viewNow().dom);
    return Math.max(120, viewNow().dom.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
  };
  // The table around pos (or right after it) in a state or a document.
  const tableAt = (stOrDoc, pos) => {
    const d0 = stOrDoc.doc || stOrDoc, $p = d0.resolve(pos);
    for (let d = $p.depth; d > 0; d--) if ($p.node(d).type === N.table) return {node: $p.node(d), pos: $p.before(d), start: $p.start(d)};
    const after = d0.nodeAt(pos);
    return after && after.type === N.table ? {node: after, pos, start: pos + 1} : null;
  };
  function shownWidths(t) {
    const dom = viewNow().nodeDOM(t.pos);
    const tableEl = dom && (dom.tagName === 'TABLE' ? dom : dom.querySelector?.('table'));
    const row = tableEl?.querySelector('tr');
    const out = [];
    if (!row) return out;
    for (const cell of row.children) { const span = +cell.getAttribute('colspan') || 1; for (let i = 0; i < span; i++) out.push(Math.round(cell.getBoundingClientRect().width / span)); }
    return out;
  }
  // Sets the columns' widths (px, one per column) on every cell of the table at t.
  function setWidths(tr, t, widths) {
    const map = pm.TableMap.get(t.node), seen = new Set();
    for (let i = 0; i < map.map.length; i++) {
      const pos = map.map[i];
      if (seen.has(pos)) continue;
      seen.add(pos);
      const cell = t.node.nodeAt(pos), rect = map.findCell(pos);
      const colwidth = [];
      for (let c = rect.left; c < rect.right; c++) colwidth.push(Math.max(0, Math.min(LIMITS.colWidth, Math.round(widths[c] || 0))));
      if (JSON.stringify(cell.attrs.colwidth) !== JSON.stringify(colwidth)) tr.setNodeMarkup(t.start + pos, null, {...cell.attrs, colwidth});
    }
    return tr;
  }
  const widthsOf = t => { const first = t.node.firstChild; const cells = []; first.forEach(c => cells.push(c.attrs)); return widthsOfRow(cells); };
  function freezeColumns(t) {
    const widths = widthsOf(t);
    if (widths.length && widths.every(w => w > 0)) return false;
    const shown = shownWidths(t);
    if (shown.length !== widths.length) return false;
    viewNow().dispatch(setWidths(viewNow().state.tr, t, widths.map((w, i) => w || shown[i])).setMeta('addToHistory', false));
    return true;
  }
  function fitToText(tr, t) {
    const widths = widthsOf(t), total = widths.reduce((a, b) => a + b, 0), room = textWidth();
    if (!total || total <= room) return tr;
    return setWidths(tr, t, widths.map(w => Math.max(24, Math.floor(w * room / total))));
  }
  // Double click on a column edge: that column as wide as its longest line (others keep their width).
  function fitColumn(handlePos) {
    const t = tableAt(viewNow().state, handlePos);
    if (!t) return;
    freezeColumns(t);
    const tt = tableAt(viewNow().state, handlePos), map = pm.TableMap.get(tt.node);
    const col = map.colCount(handlePos - tt.start) + tt.node.nodeAt(handlePos - tt.start).attrs.colspan - 1;
    let widest = 0;
    for (let r = 0; r < map.height; r++) {
      const pos = map.map[r * map.width + col], dom = viewNow().nodeDOM(tt.start + pos);
      if (!dom) continue;
      measure.textContent = '';
      for (const child of dom.childNodes) measure.append(child.cloneNode(true));
      widest = Math.max(widest, measure.getBoundingClientRect().width);
    }
    measure.textContent = '';
    const widths = widthsOf(tt);
    widths[col] = Math.max(40, Math.ceil(widest) + 24);
    const tr = setWidths(viewNow().state.tr, tt, widths);
    viewNow().dispatch(fitToText(tr, tableAt(tr.doc, tt.pos + 1) || tt));
  }
  const resizePlugin = new pm.Plugin({
    props: {
      handleDOMEvents: {
        mousedown(v, event) {
          const rs = pm.columnResizingPluginKey.getState(v.state);
          if (!rs || rs.activeHandle < 0 || rs.dragging || event.button !== 0 || event.detail > 1) return false;
          const t = tableAt(v.state, rs.activeHandle);
          if (t) freezeColumns(t);
          return false;
        },
        dblclick(v, event) {
          const rs = pm.columnResizingPluginKey.getState(v.state);
          if (!rs || rs.activeHandle < 0) return false;
          event.preventDefault();
          fitColumn(rs.activeHandle);
          return true;
        },
      },
    },
    appendTransaction(trs, old, st) {
      const ended = trs.some(tr => { const m = tr.getMeta(pm.columnResizingPluginKey); return m && 'setDragging' in m && m.setDragging === null; });
      if (!ended) return null;
      const was = pm.columnResizingPluginKey.getState(old);
      const t = was && was.activeHandle > -1 ? tableAt(st, Math.min(was.activeHandle, st.doc.content.size)) : null;
      if (!t) return null;
      const tr = fitToText(st.tr, t);
      return tr.docChanged ? tr : null;
    },
  });
  // ED-표크기끌기: a small handle at the table's bottom right corner, for a mouse. Sideways it scales every column by the same factor
  // (shares stay; the table is as wide as the columns' sum, never wider than the text, never under MIN_COL per column); up and
  // down it scales every row by the same factor, never under its letters. The table follows while dragging (nothing is saved),
  // letting go saves the colwidths and row heights that changed as one undo step, Esc puts the table back.
  const rowEls = tv => [...tv.contentDOM.children];
  const heightsOf = t => { const out = []; t.node.forEach(row => out.push(rowHeightOf(row.attrs.height) || 0)); return out; };
  const paintHeights = (tv, heights) => rowEls(tv).forEach((tr, i) => { tr.style.height = heights[i] ? `${heights[i]}px` : ''; });
  const shownHeights = tv => rowEls(tv).map(tr => tr.getBoundingClientRect().height);
  // Rows as high as their letters need at the width drawn now.
  const leastHeights = tv => { paintHeights(tv, []); return shownHeights(tv); };
  function paintWidths(tv, widths) {
    const lay = tableLayout(widths);
    [...tv.colgroup.children].forEach((col, i) => { col.style.width = lay ? lay.cols[i] : ''; });
    tv.table.classList.toggle('ed-fixed', !!lay);
    tv.table.style.width = lay ? `${lay.width}px` : '';
  }
  function setHeights(tr, t, heights) {
    t.node.forEach((row, offset, i) => { if ((row.attrs.height || 0) !== heights[i]) tr.setNodeAttribute(t.start + offset, 'height', heights[i] || null); });
    return tr;
  }
  const same = (a, b) => a.join() === b.join();
  function startTableResize(tv, event) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    const view = viewNow(), t = tableAt(view.state, view.posAtDOM(tv.contentDOM, 0));
    if (!t) return;
    const savedW = widthsOf(t), savedH = heightsOf(t), shownW = shownWidths(t), startH = shownHeights(tv);
    const startW = savedW.map((w, i) => w || shownW[i]), totalW = startW.reduce((a, b) => a + b, 0), totalH = startH.reduce((a, b) => a + b, 0);
    if (!totalW || !totalH || shownW.length !== savedW.length || startH.length !== savedH.length) return;
    const room = Math.max(textWidth(), totalW);
    // What the table shows now. Only the columns (rows) that the hand really changed are drawn and saved anew.
    let widths = savedW, heights = savedH, least = null, stopped = false;
    tv.dom.classList.add('is-resizing');
    tv.resizer.setPointerCapture?.(event.pointerId);
    const move = e => {
      const dx = e.clientX - event.clientX, dy = e.clientY - event.clientY, on = dragAxes(dx, dy);
      const next = on.x ? scaleWidths(startW, totalW + dx, {min: MIN_COL, max: room}).widths : savedW;
      if (!same(next, widths)) { widths = next; least = null; paintWidths(tv, widths); }
      if (on.y) least ||= leastHeights(tv); // the letters' own height changes only with the widths
      heights = on.y ? scaleHeights(startH, least, totalH + dy) : savedH;
      stopped = on.y && dy < 0 && same(heights, savedH);
      paintHeights(tv, heights);
    };
    const finish = save => {
      tv.resizer.removeEventListener('pointermove', move);
      tv.resizer.removeEventListener('pointerup', up);
      tv.resizer.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', esc, true);
      tv.dom.classList.remove('is-resizing');
      try { tv.resizer.releasePointerCapture?.(event.pointerId); } catch { /* already released */ }
      tv.layout(); paintHeights(tv, savedH); // back to the saved size; the change below draws the new one
      const now = save && tableAt(view.state, view.posAtDOM(tv.contentDOM, 0));
      if (!now) return;
      const tr = view.state.tr;
      if (!same(widths, savedW)) setWidths(tr, now, widths);
      if (!same(heights, savedH)) setHeights(tr, now, heights);
      if (tr.docChanged) { view.dispatch(pm.closeHistory(tr)); say('표 크기를 바꿨어요.'); }
      else if (stopped) say('글 높이보다 더 줄일 수 없어요.');
    };
    const up = () => finish(true), cancel = () => finish(false);
    const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } };
    tv.resizer.addEventListener('pointermove', move);
    tv.resizer.addEventListener('pointerup', up);
    tv.resizer.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', esc, true);
  }
  // [위·아래에 행 추가], Tab in the last cell: the new row is as high as the row it was made from (the other rows keep theirs).
  const addRow = dir => (state, dispatch) => (dir < 0 ? pm.addRowBefore : pm.addRowAfter)(state, dispatch && (tr => {
    const rect = pm.selectedRect(state), from = dir < 0 ? rect.top : rect.bottom - 1, at = dir < 0 ? rect.top : rect.bottom;
    const height = rect.table.child(from).attrs.height, table = tr.doc.nodeAt(rect.tableStart - 1);
    if (height && table?.childCount === rect.table.childCount + 1) {
      let pos = rect.tableStart;
      for (let i = 0; i < at; i++) pos += table.child(i).nodeSize;
      tr.setNodeAttribute(pos, 'height', height);
    }
    dispatch(tr);
  }));

  // The table as drawn in the editor: the same layout readers use (ed-render.mjs, ed-schema.mjs tableLayout), plus a small
  // grip at its top left corner that selects the whole table and a handle at its bottom right corner that resizes it.
  const tableViews = new Set();
  const syncTableGrips = () => { for (const t of tableViews) t.syncGrip(); };
  touchPhone?.addEventListener?.('change', syncTableGrips);
  class TableView {
    constructor(node) {
      this.node = node;
      this.dom = document.createElement('div'); this.dom.className = 'tableWrapper ed-table-wrap';
      this.grip = document.createElement('span'); this.grip.className = 'ed-table-grip'; this.grip.contentEditable = 'false';
      this.grip.setAttribute('aria-hidden', 'true'); this.grip.title = '표 전체 선택';
      this.box = document.createElement('div'); this.box.className = 'ed-table-box';
      this.resizer = document.createElement('span'); this.resizer.className = 'ed-table-resize'; this.resizer.contentEditable = 'false';
      this.resizer.setAttribute('aria-hidden', 'true');
      this.resizer.addEventListener('pointerdown', e => startTableResize(this, e));
      this.table = document.createElement('table'); this.table.className = 'ed-table';
      this.colgroup = this.table.appendChild(document.createElement('colgroup'));
      this.contentDOM = this.table.appendChild(document.createElement('tbody'));
      this.box.append(this.table, this.resizer);
      this.dom.append(this.box);
      tableViews.add(this); this.syncGrip();
      this.layout();
    }
    // NOTE-블록꾹눌러잡기(S71-66 ④): a phone (finger, ≤760px) has no corner grip — too small for a finger. There a table is chosen with
    // [표 선택] in the table row, and held by its outer edge for its block menu (notes). Not a hidden grip: it is not in the table at all.
    syncGrip() {
      if (touchPhone?.matches) this.grip.remove();
      else if (!this.grip.isConnected) this.dom.prepend(this.grip);
    }
    destroy() { tableViews.delete(this); }
    layout() {
      const cells = []; this.node.firstChild?.forEach(c => cells.push(c.attrs));
      const widths = widthsOfRow(cells), lay = tableLayout(widths);
      while (this.colgroup.childElementCount > widths.length) this.colgroup.lastChild.remove();
      while (this.colgroup.childElementCount < widths.length) this.colgroup.append(document.createElement('col'));
      [...this.colgroup.children].forEach((col, i) => { col.style.width = lay ? lay.cols[i] : ''; });
      this.dom.classList.toggle('ed-wide', this.node.attrs.wide === true);
      for (let i = 1; i <= LIMITS.indent; i++) this.dom.classList.toggle(`ed-indent-${i}`, this.node.attrs.indent === i);
      this.table.classList.toggle('ed-fixed', !!lay);
      this.table.style.minWidth = '';
      this.table.style.width = lay ? `${lay.width}px` : '';
    }
    update(node) { if (node.type !== this.node.type) return false; this.node = node; this.layout(); return true; }
    ignoreMutation(record) { return (record.type === 'childList' && record.target === this.dom) || record.type === 'attributes' && (record.target === this.dom || record.target === this.box || record.target === this.table || this.colgroup.contains(record.target) || this.resizer.contains(record.target)) || this.grip.contains(record.target) || this.resizer.contains(record.target); }
    stopEvent(event) { return this.grip.contains(event.target) || this.resizer.contains(event.target); }
  }
  // A table row: drawn by hand only so that the height painted while dragging is not read back as a change of the text.
  class RowView {
    constructor(node) { this.node = node; this.dom = this.contentDOM = document.createElement('tr'); this.paint(); }
    paint() { const h = rowHeightOf(this.node.attrs.height); this.dom.style.height = h ? `${h}px` : ''; }
    update(node) { if (node.type !== this.node.type) return false; this.node = node; this.paint(); return true; }
    ignoreMutation(record) { return record.type === 'attributes' && record.target === this.dom; }
  }
  const destroy = () => touchPhone?.removeEventListener?.('change', syncTableGrips);
  return {textWidth, tableAt, setWidths, widthsOf, freezeColumns, addRow, resizePlugin, TableView, RowView, destroy};
}
