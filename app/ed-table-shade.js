// 표 칸 음영(요청 5535번): 고른 칸(한 칸·끌어 고른 칸·표 전체)에 바탕색 이름을 넣고 뺀다. 이름 목록은 ed-schema.mjs CELL_SHADES 하나, 화면 색은
// theme-tokens.css, 그리기는 ed-doc.css .ed-sh. 편집기(ed-editor.js)가 부르는 부품이며 ed-editor.js를 부르지 않는다.
// 저장: 칸의 attrs.shade(이름만). 칸을 나누면 나눈 칸 모두, 합치면 첫 칸의 음영. 더한 줄·열은 음영이 없다.
import {CELL_SHADES} from './ed-schema.mjs';
import {shadeCss} from './ed-text.mjs';

// 부르는 이름, CELL_SHADES와 같은 차례: 파스텔 여덟, 엷은 회색에서 진한 회색까지 다섯.
const LABELS = ['노랑', '살구', '분홍', '보라', '파랑', '하늘', '민트', '연두', '가장 엷은 회색', '엷은 회색', '회색', '진한 회색', '가장 진한 회색'];
export const shadeLabel = name => LABELS[CELL_SHADES.indexOf(name)] || '';
const cellShade = name => CELL_SHADES.includes(name);

const shadeOfClass = el => { const m = /\bed-sh-([a-z]+\d?)\b/.exec(el.className || ''); return m && cellShade(m[1]) ? m[1] : null; };
// prosemirror-tables cellAttributes: 화면·복사본에는 class로 싣는다(색 값이 아니라 이름이라 어두운 화면에서도 제 짝 색).
export const SHADE_ATTRIBUTE = {default: null, getFromDOM: shadeOfClass, setDOMAttr: (value, attrs) => { if (cellShade(value)) attrs.class = `ed-sh ed-sh-${value}`; }};

// 고른 칸들의 자리. 칸을 끌어 고르지 않았으면 커서가 있는 칸 하나.
export function chosenCells(pm, st) {
  const out = [], sel = st.selection;
  if (sel instanceof pm.CellSelection) sel.forEachCell((node, pos) => out.push({node, pos}));
  else for (let d = sel.$from.depth; d > 0; d--) if (sel.$from.node(d).type.spec.tableRole?.endsWith('cell')) { out.push({node: sel.$from.node(d), pos: sel.$from.before(d)}); break; }
  return out;
}
// 문서 자리 pos가 끌어 고른 칸 묶음 안인가.
export const inChosenCells = (pm, st, pos) => st.selection instanceof pm.CellSelection && chosenCells(pm, st).some(c => pos > c.pos && pos < c.pos + c.node.nodeSize);
// 고른 칸이 모두 같은 음영이면 그 이름('' = 없음), 섞여 있으면 null.
export function shadeNow(pm, st) {
  const all = new Set(chosenCells(pm, st).map(c => c.node.attrs.shade || ''));
  return all.size === 1 ? [...all][0] : null;
}
export function setShade(pm, name) {
  return (st, dispatch) => {
    const value = cellShade(name) ? name : null, tr = st.tr;
    for (const {node, pos} of chosenCells(pm, st)) if ((node.attrs.shade || null) !== value) tr.setNodeAttribute(pos, 'shade', value);
    if (dispatch && tr.docChanged) dispatch(pm.closeHistory(tr));
    return tr.docChanged;
  };
}
// 고르기 상자(다른 고르기 상자와 같은 .ed-pop)의 단추들: [음영 없음], 파스텔 한 줄, 회색 한 줄.
export function fillShadePanel(panel, btn, checkMark) {
  const none = btn('음영 없음', {edShade: ''}); none.append(checkMark()); panel.append(none);
  for (const name of CELL_SHADES) { const text = shadeLabel(name), b = btn('', {edShade: name}, `음영 ${text}`); b.append(Object.assign(document.createElement('span'), {className: `ed-shade-chip ed-sh ed-sh-${name}`})); b.title = text; panel.append(b); }
}
// 복사할 때만 칸에 실제 색을 함께 적는다(엑셀·한글·메일은 우리 이름을 모른다). 우리 편집기는 class를 읽는다.
export function shadeSerializer(pm, schema) {
  const base = pm.DOMSerializer.fromSchema(schema), nodes = {...base.nodes};
  for (const type of ['table_cell', 'table_header']) nodes[type] = node => {
    const [tag, attrs, hole] = base.nodes[type](node), css = shadeCss(node.attrs.shade).slice(1);
    return css ? [tag, {...attrs, style: [attrs.style, css].filter(Boolean).join(';')}, hole] : [tag, attrs, hole];
  };
  return new pm.DOMSerializer(nodes, base.marks);
}
