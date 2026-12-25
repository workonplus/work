// NRC1 노트 읽기 화면 체크(읽는 화면에서 네모를 바로 눌러 체크·해제): 화면(DOM)을 모르는 계산만 — node --test로 시험한다.
//   서식 노트(doc): 체크 목록(marker 'check')의 줄을 글 차례대로 세어 n번째 줄의 checked만 바꾼다.
//   마크다운 노트(글자 그대로 저장): markdown-it이 체크 줄로 읽은 줄의 줄 번호를 모아, 그 줄의 `[ ]`↔`[x]` 한 글자만 바꾼다(다른 글자는 그대로).
//     코드 칸 속 `- [ ]`·글 중간의 `[ ]`는 markdown-it이 체크 줄로 읽지 않으므로 세지 않는다. 바꾼 뒤 다시 읽어 그 줄만 달라졌는지 확인한다.
//   누른 자리: 네모들의 자리와 누른 점으로 어느 네모인지(겹치면 가장 가까운 것).
import {CHECK_MARKER, GTASK_ID} from './ed-schema.mjs';

const listOf = value => (value && value.v === 'ed1' && value.doc && typeof value.doc === 'object' ? value.doc : value && value.type === 'doc' ? value : null);
function walk(node, parentCheck, visit) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'list_item' && parentCheck) visit(node);
  const check = node.type === 'bullet_list' && node.attrs?.marker === CHECK_MARKER;
  for (const child of Array.isArray(node.content) ? node.content : []) walk(child, check, visit);
}
// 체크 줄(글 차례): [{checked, gtask}] — gtask는 이어 둔 구글 할 일 id(아니면 null).
export function docChecks(value) {
  const out = [];
  walk(listOf(value), false, li => out.push({checked: !!li.attrs?.checked, gtask: typeof li.attrs?.gtask === 'string' && GTASK_ID.test(li.attrs.gtask) ? li.attrs.gtask : null}));
  return out;
}
// wants: Map(차례 → 체크 여부). 새 값(깊은 사본)을 돌려준다. 차례가 없으면 null.
export function setDocChecks(value, wants) {
  if (!listOf(value)) return null;
  const next = structuredClone(value);
  let n = 0, hit = 0;
  walk(listOf(next), false, li => { if (wants.has(n)) { li.attrs = {...(li.attrs || {}), checked: !!wants.get(n)}; hit++; } n++; });
  return hit === wants.size ? next : null;
}

const BOX = /^\[([ xX])\](?:[ \t\u00a0]+|$)/;
// markdown-it 토큰 → 체크 줄 [{line(0부터), checked}], 글 차례.
//   mode 'view': 읽기용 markdown-it(markdown-render.mjs — 체크 줄에 task_checkbox 조각을 넣는다, 번호 목록도 체크 줄).
//   mode 'ed': 편집기 변환(ed-markdown.mjs)과 같은 규칙 — 글머리 목록의 줄만 체크 줄.
export function mdCheckLines(md, text, mode = 'view') {
  const tokens = md.parse(String(text == null ? '' : text), {}), out = [], lists = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'bullet_list_open' || t.type === 'ordered_list_open') lists.push(t.type);
    else if (t.type === 'bullet_list_close' || t.type === 'ordered_list_close') lists.pop();
    if (t.type !== 'list_item_open' || tokens[i + 1]?.type !== 'paragraph_open') continue;
    const inline = tokens[i + 2], first = inline?.type === 'inline' ? inline.children?.[0] : null;
    if (!first || !Array.isArray(inline.map)) continue;
    if (mode === 'view') { if (first.type === 'task_checkbox') out.push({line: inline.map[0], checked: !!first.meta?.checked}); continue; }
    const m = first.type === 'text' ? BOX.exec(first.content) : null;
    if (m && lists.at(-1) === 'bullet_list_open') out.push({line: inline.map[0], checked: m[1] !== ' '});
  }
  return out;
}
// 줄 앞머리(들여쓰기·인용 > ·목록 표시) 바로 뒤의 네모.
const LINE_BOX = /^((?:[ \t]*>)*[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*)\[([ xX])\]/;
// lines: mdCheckLines 결과(바꾸기 전), wants: Map(차례 → 체크 여부), read(text) → 바꾼 글을 다시 읽은 mdCheckLines.
// 그 줄의 네모 한 글자만 바꾼 글을 돌려준다. 줄을 찾지 못하거나, 다시 읽었을 때 그 줄 말고 달라진 것이 있으면 null(아무것도 바꾸지 않는다).
export function setMdChecks(text, lines, wants, read) {
  const raw = String(text == null ? '' : text), starts = [0];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '\r') { if (raw[i + 1] === '\n') i++; starts.push(i + 1); } else if (raw[i] === '\n') starts.push(i + 1);
  }
  const edits = [];
  for (const [n, want] of wants) {
    const item = lines[n];
    if (!item || item.line < 0 || item.line >= starts.length) return null;
    const from = starts[item.line], end = item.line + 1 < starts.length ? starts[item.line + 1] : raw.length;
    const m = LINE_BOX.exec(raw.slice(from, end));
    if (!m || (m[2] !== ' ') !== item.checked) return null;
    if (item.checked !== !!want) edits.push({at: from + m[1].length + 1, ch: want ? 'x' : ' '});
  }
  let next = raw;
  for (const e of edits) next = next.slice(0, e.at) + e.ch + next.slice(e.at + 1);
  if (next.length !== raw.length) return null;
  const after = read(next);
  if (!Array.isArray(after) || after.length !== lines.length) return null;
  for (let n = 0; n < lines.length; n++) {
    const want = wants.has(n) ? !!wants.get(n) : lines[n].checked;
    if (after[n].line !== lines[n].line || after[n].checked !== want) return null;
  }
  return next;
}

// 누른 점이 어느 네모인가. rects: 네모마다 {left, right, top, bottom}(화면 자리), reach: 누르는 자리 한 변(폰 44, PC 0 = 네모 그대로 + slop).
// 누르는 자리는 네모 오른쪽 끝(글이 시작하는 곳)을 넘지 않는다 — 글을 눌러서는 체크되지 않는다. 여러 자리에 들면 네모 가운데가 가장 가까운 것.
export function pickBox(point, rects, reach = 0, slop = 3) {
  let best = -1, bestD = Infinity;
  rects.forEach((r, i) => {
    if (!r) return;
    const cy = (r.top + r.bottom) / 2, cx = (r.left + r.right) / 2;
    const halfH = Math.max(reach / 2, (r.bottom - r.top) / 2 + slop), right = r.right + (reach ? 0 : slop), left = reach ? Math.min(r.left, r.right - reach) : r.left - slop;
    if (point.x < left || point.x > right || Math.abs(point.y - cy) > halfH) return;
    const d = Math.abs(point.y - cy) * 4 + Math.abs(point.x - cx);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

// 빠르게 여러 번 눌러도 마지막 상태가 저장되는 줄 세우기: 눌린 것을 모아(같은 줄은 마지막 값) 한 번에 하나씩 저장한다.
//   save(wants: Map) → Promise(성공) / 거절. 실패하면 그때까지 모인 것을 모두 버리고 onFail(error, 버린 차례들)을 부른다.
export function createCheckQueue({save, onFail = () => {}}) {
  let wants = new Map(), flight = null;
  async function run() {
    while (wants.size) {
      const batch = wants; wants = new Map();
      try { await save(batch); }
      catch (error) { const lost = new Set([...batch.keys(), ...wants.keys()]); wants = new Map(); onFail(error, [...lost]); break; }
    }
  }
  return {
    push(n, want) { wants.set(n, !!want); flight ||= Promise.resolve().then(run).finally(() => { flight = null; }); return flight; },
    going: () => !!flight,
    settled: () => flight || Promise.resolve(),
  };
}
