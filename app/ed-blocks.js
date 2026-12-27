// NOTE-노션편집 ①(나) (사용자 2026-11-24 21:41 "노션의 자유로운 편집", 11-25 03:19 "블록 끌어오기는 켜고 끌 수 있게 / 때로는 블로그 글
// 쓰기처럼"): the note editor's block parts, mounted by ed-editor.js (createDocEditor blocks·slash options). Nothing here saves.
//   - Block handle ⋮⋮ (only while 블록 편집 is on, never on a phone): beside the block under the mouse — a top-level block or, TGN1, a line
//     inside an open 접기 (접기 안 접기도, 3단까지) (a finger on a wider
//     screen: the block with the cursor). Drag it to move the block (a finger: press and hold the handle, then drag); press it for the block menu (복제·지우기
//     and 바꾸기: 본문·제목 1~3·글머리·번호·할 일·인용·접기·코드). Off = no handle, no menu, no gutter: the text looks as before (블로그 글쓰기).
//     순서는 끌기 + 키보드 Alt+↑ / Alt+↓(글자 안 커서 또는 손잡이에 초점) — 메뉴에 순서 단추 없음(S70-04·S70-34, standard-interactions D6).
//   - '/' list (on or off, wherever the opener asks for slash): '/' typed on an empty line opens a small list (제목 1~3·글머리·번호·할 일 체크·
//     인용·구분선·표·사진·접기·코드); letters typed after it narrow the list; ↑ ↓ choose, Enter (or Tab) puts it in, Esc closes it.
//   - 접기 (toggle): Enter at the end of a folded ▸ line starts a new line after the fold (not a hidden one inside it).
//   - A phone (S71-66, P6 — PHONE_TOUCH_QUERY): no handle; hold a spot with no letters for HOLD_MS → the block lifts and its menu opens
//     beside the finger; drag on to move it. Letters keep the browser's own long press (낱말 고르기). The toolbar ⠿ opens the cursor block's menu.
// Every change is one ordinary editor step (↶ undoes it).
import {DEFAULT_BODY, CHECK_MARKER, PHOTO_ROW_MAX} from './ed-schema.mjs';
import {createEdgeScroll} from './drag-edge-scroll.js';
import {menuKindOf, menuKeysFor, COMMON_LABELS, DEL_LABELS, HEAD_TURNS, sectionEnd, canFoldAt} from './ed-block-menu-model.mjs';
import {blockIcon} from './ed-icons.js';
import {placeMenuBox, visibleRoom} from './anchored-popup.js';
import {placeAtCaret, followView} from './caret-pop.js';
import {gripSidesNow, ED_GRIPS_EVENT} from './ed-grips.js';
import {GRIP_SIDES} from './ed-grips-model.mjs';
import {setGripExclusion, inApp} from './app-gesture.js';

// NOTE-블록꾹눌러잡기(S71-66, P6): a phone = a narrow screen used with a finger. There the block handle is gone and a held block is grabbed.
export const PHONE_TOUCH_QUERY = '(max-width: 760px) and (pointer: coarse)';
export const phoneTouchMedia = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(PHONE_TOUCH_QUERY) : null);
// How long a finger holds still before the block is held (0.4초 — 브라우저 자체 길게 누르기(약 0.5초)보다 먼저, 2026-12-06).
export const HOLD_MS = 400;

// [key, name shown, words that also find it]
export const SLASH_ITEMS = [
  ['h1', '제목 1', 'h1 heading 제목 큰제목'], ['h2', '제목 2', 'h2 heading 제목'], ['h3', '제목 3', 'h3 heading 제목 작은제목'],
  ['bullet', '글머리 목록', 'bullet list ul 목록 글머리'], ['ordered', '번호 목록', 'number ordered ol 번호'], ['check', '할 일 체크', 'todo check task 할일 체크'],
  ['quote', '인용', 'quote 인용'], ['rule', '구분선', 'hr rule divider line 구분선'], ['vrule', '세로 구분선', 'vrule vertical divider line columns 세로 구분선 세로선 칸 두칸 좌우'], ['table', '표', 'table 표'],
  ['photo', '사진', 'image photo picture img 사진 그림'], ['toggle', '접기 블록', 'toggle fold details 접기 토글'], ['code', '코드', 'code pre 코드'],
  // NOTE-하위노트: 새 노트를 만들어 이 줄에 그 노트로 가는 제목 줄을 넣는다(노트 열기 화면에서만 — insert.subnote가 있을 때).
  ['subnote', '하위 노트', 'subnote child sub note 하위노트 하위 노트'],
  // 기록 넣기 07: 다른 노트·조직 기록·사업 보고·저장한 글을 골라 이 줄에 넣는다(여는 곳이 재료를 줄 때만 — insert.embed가 있을 때).
  ['embed', '기록 넣기', 'embed record link note 기록 넣기 기록넣기 노트 연결 넣은 기록'],
  // 노트 달력 블록(요청 4349): 구글 일정을 보여 주는 달력(노트에서만 — insert.calendar가 있을 때).
  ['calendar', '달력', 'calendar month week 달력 일정 캘린더'],
  // NRI2(요청 4088): 날짜 칩 + 한 줄 = 조직 기록 한 줄(조직 노트에서만 — insert.dateline이 있을 때).
  ['dateline', '날짜 줄', 'date record line 날짜줄 날짜 줄 기록'],
];
// What a top-level text block can be turned into from its menu (the same names as the '/' list).
export const TURN_ITEMS = [['p', '본문'], ['h1', '제목 1'], ['h2', '제목 2'], ['h3', '제목 3'], ['bullet', '글머리 목록'], ['ordered', '번호 목록'],
  ['check', '할 일 체크'], ['quote', '인용'], ['toggle', '접기 블록'], ['code', '코드']];

// NOTE-노트편집기PC ①(2026-12-06): '/' 목록은 두 묶음('글'·'넣기')으로 나뉘고, 줄 오른쪽에 바로 쓰기 기호를 회색으로 보인다.
// 기호는 실제로 되는 입력 규칙만 적는다(ed-editor.js shortcutRules). 묶음은 목록 위에서 이 순서로 그린다.
export const SLASH_GROUPS = [['text', '글'], ['insert', '넣기']];
export const SLASH_GROUP_OF = {h1: 'text', h2: 'text', h3: 'text', bullet: 'text', ordered: 'text', check: 'text', quote: 'text', toggle: 'text', code: 'text',
  rule: 'insert', vrule: 'insert', table: 'insert', photo: 'insert', subnote: 'insert', embed: 'insert', calendar: 'insert', dateline: 'insert'};
export const SLASH_HINT = {h1: '#', h2: '##', h3: '###', bullet: '-', ordered: '1.', check: '[]', quote: '>', rule: '---', code: '```'};
// 글자를 자모로 풀어 앞부분이 맞는지 본다 — 한글을 치는 중('ㅍ' → '표')에도 목록이 닫히지 않는다.
const jamo = s => String(s || '').normalize('NFKD').replace(/\s+/g, '').toLowerCase();

// The '/' list narrowed by what was typed after '/': a name or one of its words that starts with it, then ones that contain it.
export function slashMatches(query, items = SLASH_ITEMS) {
  const q = jamo(query);
  if (!q) return items.slice();
  const words = it => [it[1], ...it[2].split(' ')].map(jamo);
  const first = items.filter(it => words(it).some(w => w.startsWith(q)));
  const rest = items.filter(it => !first.includes(it) && words(it).some(w => w.includes(q)));
  return [...first, ...rest];
}
// 목록을 묶음 차례로(같은 묶음 안에서는 거른 차례 그대로) — 화면에 보이는 차례가 ↑↓ 차례다.
export function slashOrdered(list) {
  return SLASH_GROUPS.flatMap(([g]) => list.filter(it => SLASH_GROUP_OF[it[0]] === g));
}
// Where a block moved from index `from` to the gap `to` (0..count) ends up, or -1 when it stays where it is.
export function movedIndex(from, to) {
  if (to === from || to === from + 1) return -1;
  return to > from ? to - 1 : to;
}

const make = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };
const GRIP_PATH = [[9, 6], [15, 6], [9, 12], [15, 12], [9, 18], [15, 18]];
export function gripIcon() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({viewBox: '0 0 24 24', width: '16', height: '16', 'aria-hidden': 'true', focusable: 'false'})) svg.setAttribute(k, v);
  for (const [cx, cy] of GRIP_PATH) { const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', cx); c.setAttribute('cy', cy); c.setAttribute('r', '1.6'); c.setAttribute('fill', 'currentColor'); svg.append(c); }
  return svg;
}

// pm: the editor library; view, schema; root (.ed-editor), box (.ed-box); handles: initial 블록 편집 on/off; slash: '/' list on;
// insert: {block(node), table(), photo() | null} from the editor; changed(): a box opened or closed (the editor tells its opener).
// bar: the editor's button row box (.ed-bar) — the block menu and the '/' list sit in it as its other small boxes do (the same look, the same
// stacking above the bottom save row while open).
// grab: the opener gives 블록 편집 (notes) — on a phone a held block is grabbed there (P6); onPhone(isPhone): the phone state changed.
export function mountBlocks({pm, view, schema, root, box, bar = root, handles = false, grab = false, slash = false, insert, photoMove = null, changed = () => {}, onPhone = () => {}}) {
  const N = schema.nodes;
  let on = !!handles, gone = false;
  const para = content => N.paragraph.create({style: DEFAULT_BODY}, content || null);

  // ── blocks ──
  // TGN1(요청 4017, 노션처럼 접기 안팎 같은 규칙): 블록 = 문서 바로 아래 줄 + 펼친 접기 블록 안쪽 줄(▸ 머리 줄 다음부터, 접기 안 접기도).
  // 블록 하나는 문서에서 접기를 따라 내려간 자리 번호 길(path, 예: [2, 1] = 셋째 줄 접기의 안쪽 첫 줄)로 가리키고, 화면 표시(data-ed-block·data-ed-for)는
  // 그 길을 점으로 이은 글자(key, 맨 바깥 줄은 예전처럼 '3')다. folds = 그 블록을 감싼 접기 수(0 = 맨 바깥).
  // 표 칸·목록·인용 안쪽 줄은 이번에도 블록이 아니다(그 줄은 감싼 표·목록·인용 블록이 대신한다).
  const holds = n => n.type === N.doc || n.type === N.toggle;
  const firstOf = n => (n.type === N.toggle ? 1 : 0); // 접기의 첫 줄(▸ 머리 줄)은 접기 블록 자신의 줄이다
  const keyOf = path => path.join('.');
  const offsetIn = (parent, i) => { let off = 0; for (let k = 0; k < i; k++) off += parent.child(k).nodeSize; return off; };
  // key(또는 맨 바깥 번호) → {node, pos, index: path, key, folds, parent}. 없는 자리면 null. 글자만 보고 정한다(화면과 무관).
  const blockOf = key => {
    const path = Array.isArray(key) ? key : String(key).split('.').map(Number);
    if (!path.length || path.some(i => !Number.isInteger(i) || i < 0)) return null;
    let node = view.state.doc, start = 0, pos = -1, parent = null;
    for (const i of path) {
      if (!holds(node) || i < firstOf(node) || i >= node.childCount) return null;
      pos = start + offsetIn(node, i); parent = node; node = node.child(i); start = pos + 1;
    }
    return {node, pos, index: path, key: keyOf(path), folds: path.length - 1, parent};
  };
  // 보이는 블록 전부(문서 차례 — 접기 다음에 그 안쪽 줄). 접힌 접기의 안쪽은 안 보이므로 빠진다.
  const tops = () => {
    const out = [];
    const walk = (parent, start, path) => parent.forEach((node, offset, i) => {
      if (i < firstOf(parent)) return;
      const pos = start + offset, dom = view.nodeDOM(pos);
      if (!dom || dom.nodeType !== 1) return;
      const p = [...path, i];
      out.push({node, pos, index: p, key: keyOf(p), dom, folds: path.length, parent});
      if (node.type === N.toggle && node.attrs.open) walk(node, pos + 1, p);
    });
    walk(view.state.doc, 0, []);
    return out;
  };
  // y 높이의 가장 안쪽 블록(접기 안 줄이면 그 줄, 접기 머리 줄이면 그 접기).
  const topAtY = y => {
    const list = tops();
    for (const slack of [0, 4]) {
      let hit = null;
      for (const b of list) { const r = b.dom.getBoundingClientRect(); if (y >= r.top - slack && y <= r.bottom + slack) hit = b; }
      if (hit) return hit;
    }
    return null;
  };
  // 문서 자리 $p(그 자리에 골라진 노드 picked가 있으면 그것까지)를 감싼 가장 안쪽 블록. 문서 → 펼친 접기 → 펼친 접기…로 이어지는 줄만 블록이다.
  const blockAtResolved = ($p, picked = null) => {
    const path = [];
    let parent = view.state.doc;
    const levels = $p.depth + (picked ? 1 : 0);
    for (let d = 1; d <= levels; d++) {
      const i = $p.index(d - 1), node = d <= $p.depth ? $p.node(d) : picked;
      if (!(parent.type === N.doc || (parent.type === N.toggle && parent.attrs.open && path.length === d - 1)) || i < firstOf(parent)) break;
      if (path.length !== d - 1) break;
      path.push(i); parent = node;
    }
    return path.length ? blockOf(path) : null;
  };
  const withDom = b => { if (!b) return null; const dom = view.nodeDOM(b.pos); return dom && dom.nodeType === 1 ? {...b, dom} : null; };
  const topOfSelection = () => {
    const sel = view.state.selection;
    if (sel instanceof pm.NodeSelection) return withDom(blockAtResolved(sel.$from, sel.node));
    return withDom(blockAtResolved(sel.$head));
  };

  // NOTE-블록선택손잡이(노션 방식): a chosen block (a photo, a row of photos, a file, a rule, a table chosen whole) always shows the
  // handle — in 블록 모드 or not, on a phone too (inside the block's top left corner, since the left edge is the back swipe).
  const chosenTop = () => {
    const sel = view.state.selection;
    if (!(sel instanceof pm.NodeSelection)) return null;
    const t = topOfSelection();
    if (!t) return null;
    // 골라진 것이 블록 자신(문서·접기 안의 사진·선·표 등)이거나, 블록인 사진 묶음 안의 사진 한 장일 때만.
    if (t.pos === sel.from) { if (sel.node.type === N.image) t.photo = sel.from; return t; }
    if (sel.$from.parent.type === N.photo_row && t.node.type === N.photo_row && t.pos === sel.$from.before()) { t.photo = sel.from; return t; }
    return null;
  };
  // ── handle ──
  // NOTE-블록꾹눌러잡기(S71-66, 사용자 결정 2026-11-26: 폰 왼쪽 끝 손잡이는 누르기 어렵다 → 제안 1번 '폰은 블록 꾹 눌러 잡기',
  // standard-interactions P6): a phone (≤760px and a finger: PHONE_TOUCH_QUERY) has no handle at all — the left edge is the phone's
  // back swipe. There a block is held (꾹 누르기, HOLD_MS) on a spot with no letters, and the toolbar ⠿ opens the cursor block's menu.
  const media = grab ? phoneTouchMedia() : null;
  const phone = () => !!media?.matches;
  const grip = make('button', 'ed-grip');
  grip.type = 'button'; grip.setAttribute('aria-label', '블록 옮기기·메뉴');
  grip.setAttribute('aria-haspopup', 'true'); grip.setAttribute('aria-expanded', 'false'); grip.hidden = true;
  grip.append(gripIcon());
  const line = make('div', 'ed-drop-line'); line.hidden = true; line.setAttribute('aria-hidden', 'true');
  // The lifted look of a held block (a phone): a soft frame drawn over it, outside the text (the editor's own DOM is not touched).
  const lift = make('div', 'ed-block-lift'); lift.hidden = true; lift.setAttribute('aria-hidden', 'true');
  // 사진을 다른 사진 옆에 붙일 자리의 '붙은 모양' 미리보기(S87-02): 붙을 쪽 반쪽에 끄는 사진이 연하게 놓여 보인다. 끌기가 끝나면 사라진다.
  const preview = make('div', 'ed-join-preview'); preview.hidden = true; preview.setAttribute('aria-hidden', 'true');
  box.append(line, lift, preview);
  let shown = null; // the block the handle stands beside
  const refresh = () => { const c = chosenTop(); if (c) place(c, true); else place(topOfSelection()); };
  const place = (b, chosen = false) => {
    if (!b || (!chosen && (!on || phone()))) { grip.hidden = true; shown = null; if (phone() && grip.isConnected) grip.remove(); return; }
    if (chosen && !grip.isConnected) box.insertBefore(grip, line);
    shown = b; shown.chosen = chosen;
    shown.doc = view.state.doc; shown.sel = view.state.selection; // 이 손잡이를 놓았을 때의 글·커서(update가 마우스 자리를 쓸지 가름)
    const r = b.dom.getBoundingClientRect(), host = box.getBoundingClientRect();
    const lineH = parseFloat(getComputedStyle(b.dom).lineHeight) || 22;
    grip.hidden = false;
    grip.style.top = `${Math.round(r.top - host.top + Math.min(lineH, r.height) / 2 - 12)}px`;
    // 폰: 손잡이는 블록 안쪽 왼쪽 위. 화면 왼쪽 끝은 뒤로가기 제스처 자리라 화면 기준 24px 안쪽으로 둔다.
    const inside = chosen && phone();
    grip.style.left = `${Math.max(0, Math.round(inside ? Math.max(r.left - host.left + 4, 24 - host.left) : r.left - host.left - 26))}px`;
    grip.classList.toggle('ed-grip-chosen', chosen);
    grip.dataset.edBlock = b.key;
  };
  // A finger (or pen) press: the handle follows the cursor's block (there is no hover). The last press decides, so a touch screen that
  // also reports hover (a laptop with touch, a phone browser that says "hover") still gets the handle where it tapped.
  let lastPress = '';
  box.addEventListener('pointerdown', e => { if (!grip.contains(e.target)) lastPress = e.pointerType || ''; }, true);
  const touchy = () => (lastPress ? lastPress !== 'mouse' : !!window.matchMedia?.('(hover: none)').matches);
  box.addEventListener('pointermove', e => {
    if (!on || dragging || e.pointerType !== 'mouse' || grip.contains(e.target) || menu.contains(e.target)) return;
    const b = topAtY(e.clientY);
    if (b) place(b);
  });

  // ── dragging ──
  let dragging = false;
  // 놓을 자리(TGN1): {path: 담는 곳(문서 [] 또는 펼친 접기의 길), gap: 그 안의 틈 번호, y, left}. 펼친 접기는 머리 줄 위쪽 반 = 접기 앞,
  // 그 아래 = 안쪽(안쪽 줄들 사이, 마지막 안쪽 줄 아래 반 = 안쪽 끝, 안쪽이 비었으면 머리 줄 아래 = 안쪽 첫 자리). 접힌 접기는 한 덩어리.
  const gapAtY = y => {
    const doc = view.state.doc;
    const rectAt = pos => { const d = view.nodeDOM(pos); return d && d.nodeType === 1 ? d.getBoundingClientRect() : null; };
    const walk = (parent, start, path) => {
      let last = null;
      for (let i = firstOf(parent); i < parent.childCount; i++) {
        const node = parent.child(i), pos = start + offsetIn(parent, i), r = rectAt(pos);
        if (!r) continue;
        if (node.type === N.toggle && node.attrs.open) {
          const hr = rectAt(pos + 1) || r;
          if (y < hr.top + hr.height / 2) return {path, gap: i, y: r.top - 2, left: r.left};
          if (y < r.bottom) {
            const inner = walk(node, pos + 1, [...path, i]);
            if (inner?.gap != null) return inner;
            const lr = inner?.last;
            return {path: [...path, i], gap: node.childCount, y: (lr || hr).bottom + 2, left: lr ? lr.left : hr.left};
          }
        } else if (y < r.top + r.height / 2) return {path, gap: i, y: r.top - 2, left: r.left};
        last = r;
      }
      return {last};
    };
    const hit = walk(doc, 0, []);
    if (hit.gap != null) return hit;
    return {path: [], gap: doc.childCount, y: hit.last ? hit.last.bottom + 2 : 0, left: hit.last ? hit.last.left : 0, none: !hit.last};
  };
  const showLine = g => {
    const host = box.getBoundingClientRect();
    if (!g || g.none) { line.hidden = true; return; }
    line.hidden = false; line.classList.remove('ed-drop-line-v');
    line.style.top = `${Math.round(g.y - host.top)}px`; line.style.height = '';
    line.style.left = `${Math.round(g.left - host.left)}px`;
    line.style.width = `${Math.round(view.dom.getBoundingClientRect().right - g.left - 12)}px`;
  };
  // 사진 붙이기(노트 ②, 노션 방식): a photo dragged over another photo's left or right edge goes beside it (a vertical line at that edge);
  // over its middle, or between blocks, it goes to the line above or below (the horizontal line as before). Only a photo joins a photo:
  // a row holds nothing but photos (ed-schema photo_row), so a file, rule, table or text block dragged there only takes the line spots.
  const photoSourceAt = fig => {
    if (!photoMove || !fig || !view.dom.contains(fig)) return null;
    let pos; try { pos = view.posAtDOM(fig, 0); } catch { return null; }
    const node = view.state.doc.nodeAt(pos);
    return node && node.type === N.image ? {pos, dom: fig} : null;
  };
  const SIDE_MIN = 24, SIDE_MAX = 90, SIDE_PAD = 24, VERT_MIN = 16, VERT_MAX = 48;
  // → {pos, side, rect, full} for the photo under (x, y) whose left (-1) or right (+1) edge zone holds it, or null.
  const joinAt = (x, y, src) => {
    for (const fig of view.dom.querySelectorAll('.ed-photo')) {
      if (fig === src.dom) continue;
      const r = fig.getBoundingClientRect();
      if (y < r.top || y > r.bottom || x < r.left - SIDE_PAD || x > r.right + SIDE_PAD) continue;
      const zone = Math.max(SIDE_MIN, Math.min(SIDE_MAX, r.width / 4));
      const side = x < r.left + zone ? -1 : x > r.right - zone ? 1 : 0;
      // 위아래 붙임(S87-03): 옆 가장자리가 아니면 사진의 윗·아랫 가장자리(키의 1/4, 16~48px)가 그 사진 위·아래에 붙이는 자리다. 가운데는 지금처럼 줄 사이.
      const zoneY = Math.max(VERT_MIN, Math.min(VERT_MAX, r.height / 4));
      const vert = side ? 0 : y < r.top + zoneY ? -1 : y > r.bottom - zoneY ? 1 : 0;
      if (!side && !vert) return null;
      const t = photoSourceAt(fig);
      if (!t) return null;
      return {pos: t.pos, side, vert, rect: r, full: photoMove.full(t.pos, src.pos)};
    }
    return null;
  };
  const hidePreview = () => { preview.hidden = true; preview.replaceChildren(); delete preview.dataset.edSide; delete preview.dataset.edVert; delete preview.dataset.edFor; };
  const showJoinPreview = (j, src) => {
    const host = box.getBoundingClientRect(), r = j.rect, w = Math.max(40, Math.round(r.width / 2)), h = Math.max(30, Math.round(r.height / 2));
    preview.hidden = false;
    if (j.vert) {
      delete preview.dataset.edSide; preview.dataset.edVert = String(j.vert);
      preview.style.left = `${Math.round(r.left - host.left)}px`; preview.style.width = `${Math.round(r.width)}px`; preview.style.height = `${h}px`;
      preview.style.top = `${Math.round((j.vert < 0 ? r.top : r.bottom - h) - host.top)}px`;
    } else {
      delete preview.dataset.edVert; preview.dataset.edSide = String(j.side);
      preview.style.top = `${Math.round(r.top - host.top)}px`; preview.style.height = `${Math.round(r.height)}px`;
      preview.style.left = `${Math.round((j.side < 0 ? r.left : r.right - w) - host.left)}px`; preview.style.width = `${w}px`;
    }
    const img = src.dom.querySelector('img');
    if (img && preview.dataset.edFor !== String(src.pos)) { preview.dataset.edFor = String(src.pos); preview.replaceChildren(img.cloneNode(false)); }
    else if (!img) preview.replaceChildren();
  };
  const showJoinLine = j => {
    const host = box.getBoundingClientRect(), r = j.rect;
    if (j.vert) {
      line.hidden = false; line.classList.remove('ed-drop-line-v');
      line.style.top = `${Math.round((j.vert < 0 ? r.top - 2 : r.bottom + 1) - host.top)}px`; line.style.height = '';
      line.style.left = `${Math.round(r.left - host.left)}px`; line.style.width = `${Math.round(r.width)}px`;
      return;
    }
    line.hidden = false; line.classList.add('ed-drop-line-v');
    line.style.top = `${Math.round(r.top - host.top)}px`; line.style.height = `${Math.round(r.height)}px`;
    line.style.left = `${Math.round((j.side < 0 ? r.left - 3 : r.right + 1) - host.left)}px`; line.style.width = '';
  };
  // 놓을 자리 표시의 상태 소유자·최종 그리기는 이 함수 하나다(요청 3699): 끄는 길이 손잡이·꾹 눌러 끌기(dragBlock)든 사진을 직접 끄는 브라우저 끌기
  // (nativePhoto)든 같은 계산(joinAt·gapAtY)으로 같은 막대(line)·붙은 모양(preview)을 그리고, 놓을 때는 이 표시가 담은 값(dataset)을 그대로 쓴다 —
  // 그래서 보이는 자리와 놓은 결과가 같다.
  // from: 끄는 블록의 key — 자기 안(자기 접기의 안쪽)에는 놓지 않는다(줄을 숨김).
  const aimAt = (x, y, photo, from = null) => {
    const j = photo ? joinAt(x, y, photo) : null;
    delete line.dataset.edJoin;
    if (j) {
      line.dataset.edTo = '-1';
      if (j.full) { line.hidden = true; hidePreview(); line.dataset.edFull = '1'; return; }
      delete line.dataset.edFull; line.dataset.edJoin = `${j.pos}:${j.side}:${j.vert}`; showJoinLine(j); showJoinPreview(j, photo); return;
    }
    delete line.dataset.edFull; hidePreview();
    const g = gapAtY(y), src = from == null ? null : blockOf(from)?.index;
    if (src && g.path.length >= src.length && src.every((v, k) => g.path[k] === v)) { line.dataset.edTo = '-1'; line.hidden = true; return; }
    line.dataset.edTo = `${keyOf(g.path)}|${g.gap}`; showLine(g);
  };
  // 표시가 담은 놓을 자리를 꺼내(꺼낸 값은 지운다) 한 번의 옮기기로 적는다. photo = 끄는 사진({pos}) 또는 null, from = 끄는 블록의 맨 위 번호.
  const aimedTo = v => { if (!v || v === '-1') return null; const [p, g] = v.split('|'); return {path: p ? p.split('.').map(Number) : [], gap: +g}; };
  const takeAimed = () => { const a = {to: aimedTo(line.dataset.edTo), join: line.dataset.edJoin, full: line.dataset.edFull}; delete line.dataset.edTo; delete line.dataset.edJoin; delete line.dataset.edFull; return a; };
  const applyAimed = (a, photo, from) => {
    if (photo && a.join) { const [pos, side, vert] = a.join.split(':').map(Number); photoMove.move(photo.pos, {join: {pos, side, vert}}); }
    else if (photo && a.full) photoMove.move(photo.pos, {full: true});
    else if (photo && a.to) { const at = gapPos(a.to); if (at == null || !photoMove.move(photo.pos, {at})) moveBlock(from, a.to); }
    else if (a.to) moveBlock(from, a.to);
  };
  const clearAim = () => { line.hidden = true; line.classList.remove('ed-drop-line-v'); hidePreview(); delete line.dataset.edJoin; delete line.dataset.edFull; };
  // 사진을 직접 끌 때(사진 자체가 draggable — 브라우저 끌기): 끄는 동안 같은 표시(aimAt), 놓으면 표시가 가리킨 자리로(applyAimed). Esc는 이번 끌기를 취소한다(D4).
  let nativeCancelled = false, nativeShown = false;
  const nativePhoto = () => {
    // 끌려 오는 것(PM이 끌기 시작 때 적어 둔 view.dragging.node — 사진을 먼저 누르지 않고 바로 끌어도 있다)이 사진 하나일 때만.
    const sel = view.dragging?.node || view.state.selection;
    if (!photoMove || !view.dragging || !(sel instanceof pm.NodeSelection) || sel.node.type !== N.image) return null;
    const fig = view.nodeDOM(sel.from);
    return fig && fig.nodeType === 1 ? photoSourceAt(fig) : null;
  };
  const nativeEnd = () => { if (nativeShown) { nativeShown = false; clearAim(); } };
  const onNativeOver = e => {
    const photo = nativeCancelled ? null : nativePhoto();
    if (!photo) { nativeEnd(); return; }
    nativeShown = true; aimAt(e.clientX, e.clientY, photo);
  };
  const onNativeLeave = e => { if (!e.relatedTarget || !view.dom.contains(e.relatedTarget)) nativeEnd(); };
  const onNativeKey = e => { if (e.key === 'Escape' && (nativeShown || view.dragging)) { nativeCancelled = true; nativeEnd(); } };
  const onNativeStart = () => { nativeCancelled = false; };
  const onNativeDrop = () => nativeEnd(); // 놓기: 표시는 걷고, 취소 여부는 편집기의 drop 처리가 아직 읽어야 하므로 끌기가 끝난 뒤(dragend)에 푼다
  const onNativeDone = () => { nativeEnd(); nativeCancelled = false; };
  view.dom.addEventListener('dragstart', onNativeStart, true);
  view.dom.addEventListener('dragover', onNativeOver);
  view.dom.addEventListener('dragleave', onNativeLeave);
  document.addEventListener('dragend', onNativeDone, true);
  document.addEventListener('drop', onNativeDrop, true);
  document.addEventListener('keydown', onNativeKey, true);
  // 편집기의 drop 처리가 부른다: 끄던 사진을 (x, y)에 놓았다. 맞는 끌기면 표시가 가리킨 자리로 옮기고 true(취소된 끌기도 true: 아무것도 안 바꾼다), 아니면 false.
  const dropNativePhoto = (x, y) => {
    const photo = nativePhoto();
    if (!photo) return false;
    if (nativeCancelled) { nativeEnd(); return true; }
    aimAt(x, y, photo, blockAtResolved(view.state.doc.resolve(photo.pos), view.state.doc.nodeAt(photo.pos))?.key);
    const a = takeAimed(); nativeShown = false; clearAim();
    applyAimed(a, photo, blockAtResolved(view.state.doc.resolve(photo.pos), view.state.doc.nodeAt(photo.pos))?.key);
    view.focus(); refresh();
    return true;
  };
  // 틈 {path, gap} → 문서 자리(그 틈에 넣을 곳). 없는 틈이면 null.
  const gapPos = t => {
    const h = t.path.length ? blockOf(t.path) : {node: view.state.doc, pos: -1};
    if (!h || !holds(h.node) || t.gap < firstOf(h.node) || t.gap > h.node.childCount) return null;
    return h.pos + 1 + offsetIn(h.node, t.gap);
  };
  // 블록 from(key)을 틈 to로 옮긴다. to = {path, gap}(다른 접기 안·밖으로도) 또는 숫자(같은 곳 안의 틈 번호, Alt+↑↓). 접기 상한(3단)을 넘으면
  // 편집기의 정리(ed-editor.js foldLimit)가 넘친 안쪽 접기를 그 자리에 펼친다 — 글자는 잃지 않는다.
  function moveBlock(from, to) {
    const b = blockOf(from);
    if (!b) return false;
    const t = typeof to === 'number' ? {path: b.index.slice(0, -1), gap: to} : to;
    if (!t || !Array.isArray(t.path)) return false;
    const i = b.index[b.index.length - 1];
    if (keyOf(t.path) === keyOf(b.index.slice(0, -1)) && movedIndex(i, t.gap) < 0) return false;
    if (t.path.length >= b.index.length && b.index.every((v, k) => t.path[k] === v)) return false; // 자기 안으로는 못 옮김
    const target = gapPos(t);
    if (target == null) return false;
    const node = b.node, tr = view.state.tr.delete(b.pos, b.pos + node.nodeSize);
    const insertAt = tr.mapping.map(target), $in = tr.doc.resolve(insertAt);
    // 노트 달력 블록은 맨 위 단에만 놓인다: 접기 안에 놓으면 받지 않는다(제자리).
    if (node.type === N.calendar && !$in.parent.canReplaceWith($in.index(), $in.index(), node.type)) return false;
    tr.insert(insertAt, node);
    tr.setSelection(node.isTextblock || !node.isAtom ? pm.TextSelection.near(tr.doc.resolve(insertAt + 1)) : pm.NodeSelection.create(tr.doc, insertAt));
    view.dispatch(tr.scrollIntoView());
    return true;
  }
  // 기본 동작 기준표 D1~D4(docs/design/standard-interactions.md): 끄는 동안 반투명 조각이 따라오고(D1), 놓을 자리에 줄(D2),
  // 화면 가장자리에서 저절로 굴리고(D3, 공용 drag-edge-scroll.js), Esc는 끌기 취소(D4: 제자리, 아무것도 바꾸지 않음).
  // One drag of block `from` (its DOM `block`) started at (x, y), by the handle or by a held block (a phone). move(x, y) follows the
  // pointer; drop() puts the block at the line; cancel() leaves everything as it was.
  function dragBlock(from, block, x, y, photo = null) {
    let lastX = x, lastY = y, ghost = null, done = false;
    const gdom = photo ? photo.dom : block;
    const aim = () => aimAt(lastX, lastY, photo, from);
    const edge = createEdgeScroll({onScroll: () => { if (dragging) aim(); }});
    const shift = y - gdom.getBoundingClientRect().top, shiftX = x - gdom.getBoundingClientRect().left;
    // 사진은 손가락·마우스를 가로로도 따라온다(옆에 붙이려면 옆으로 끌어야 하므로). 글 블록은 세로로만.
    const follow = () => { if (ghost) { ghost.style.top = `${Math.round(lastY - shift)}px`; ghost.style.left = `${Math.round(photo ? lastX - shiftX : gdom.getBoundingClientRect().left)}px`; } };
    const finish = () => {
      if (done) return; done = true;
      dragging = false; root.classList.remove('ed-dragging'); line.hidden = true; line.classList.remove('ed-drop-line-v'); hidePreview(); ghost?.remove(); ghost = null; edge.stop();
      document.removeEventListener('keydown', escKey, true);
    };
    const escKey = ev => { if (ev.key !== 'Escape' || done) return; ev.preventDefault(); ev.stopPropagation(); ctl.cancelled = true; finish(); view.focus(); refresh(); };
    dragging = true; root.classList.add('ed-dragging'); closeMenu();
    ghost = make('div', 'ed-doc ed-drag-ghost' + (photo ? ' ed-drag-ghost-photo' : '')); ghost.setAttribute('aria-hidden', 'true');
    ghost.style.width = `${Math.round(gdom.getBoundingClientRect().width)}px`;
    ghost.append(gdom.cloneNode(true)); root.append(ghost); follow();
    document.addEventListener('keydown', escKey, true);
    const ctl = {
      cancelled: false,
      move(mx, my) { if (done) return; lastX = mx; lastY = my; follow(); aim(); edge.update(lastX, lastY); },
      drop() {
        if (done) return;
        const aimed = takeAimed();
        finish();
        applyAimed(aimed, photo, from);
        view.focus(); refresh();
      },
      cancel() { if (done) return; ctl.cancelled = true; finish(); view.focus(); refresh(); },
    };
    return ctl;
  }
  // 손잡이 누르기 한 곳(PC 손잡이·폰 줄 손잡이가 같이 쓴다): 마우스 = 움직이면 끌기·그냥 떼면 메뉴, 손가락 = 0.35초 머물면 끌기·짧게 떼면 메뉴.
  // el: 누른 손잡이, b: {index, dom, photo}. 폰 줄 손잡이(el !== grip)는 메뉴를 그 손잡이 아래(자리가 없으면 위)에 열고, 다시 누르면 닫는다.
  function pressHandle(e, el, b) {
    e.preventDefault();
    const from = b.key, block = b.dom, mouse = e.pointerType === 'mouse', startY = e.clientY, id = e.pointerId;
    const startX = e.clientX;
    let hold = null, armed = mouse, moved = false, drag = null, lastX = e.clientX, lastY = e.clientY;
    try { el.setPointerCapture(id); } catch { /* 끌기 없이 누르기만 */ }
    const photoPos = b.photo, begin = () => { const fig = photoPos != null ? view.nodeDOM(photoPos) : null; drag = dragBlock(from, block, lastX, startY, fig ? photoSourceAt(fig) : null); el.dataset.edArmed = '1'; drag.move(lastX, lastY); try { navigator.vibrate?.(10); } catch {} };
    if (!mouse) hold = setTimeout(() => { armed = true; begin(); }, 350);
    const move = ev => {
      if (ev.pointerId !== id || drag?.cancelled) return;
      lastX = ev.clientX; lastY = ev.clientY;
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) moved = true; // 옆으로만 끌어도(사진 옆에 붙이기) 끌기다
      if (!drag && armed && mouse && moved) begin();
      if (!drag) { if (!mouse && moved) { clearTimeout(hold); hold = null; } return; }
      ev.preventDefault();
      drag.move(lastX, lastY);
    };
    const end = ev => {
      if (ev.pointerId !== id) return;
      clearTimeout(hold); delete el.dataset.edArmed;
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
      try { el.releasePointerCapture(id); } catch {}
      if (drag) { if (drag.cancelled) return; if (ev.type === 'pointerup') drag.drop(); else drag.cancel(); }
      else if (ev.type === 'pointerup' && !moved) {
        if (el === grip) openMenu(from);
        else if (!menu.hidden && opener === el) closeMenu();
        else openMenu(from, {el});
      }
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  grip.addEventListener('contextmenu', e => e.preventDefault());
  grip.addEventListener('pointerdown', e => {
    if (!shown || e.button > 0) return;
    pressHandle(e, grip, shown);
  });

  // ── 폰 줄 손잡이(NOTE-폰줄손잡이, 요청 3723, 2026-12-09 추천안: docs/design/mockups/phone-line-grips.html) ──
  // 폰(PHONE_TOUCH_QUERY) 노트 편집기는 맨 위 블록마다 글 칸 왼쪽 여백(원래 있던 여백, 넓히지 않음) 안에 연한 ⠿를 늘 둔다.
  // 짧게 누름 = 그 블록 메뉴(손잡이 아래, 다시 누르면 닫힘), 0.35초 머물렀다 움직임 = 끌어 옮기기(PC 손잡이와 같은 pressHandle).
  // 자리는 이 한 곳(paintRail)이 정한다: 편집기 한 걸음마다·글 칸 크기가 바뀔 때(사진이 늦게 읽힘 등) 다시 잰다. 글 칸 안 위치라 스크롤에는 다시 그리지 않는다.
  // 꾹 눌러 잡기(P6)·도구 줄 ⠿ [블록 메뉴]는 그대로 둔다(키보드·보조기기 길은 도구 줄 ⠿).
  const rail = make('div', 'ed-line-grips'); rail.hidden = true; rail.setAttribute('aria-hidden', 'true');
  box.append(rail);
  const railGrip = side => {
    const g = make('button', 'ed-line-grip'); g.type = 'button'; g.tabIndex = -1; g.dataset.edSide = side; g.append(gripIcon());
    g.addEventListener('contextmenu', e => e.preventDefault());
    g.addEventListener('touchmove', e => { if (g.dataset.edArmed && e.cancelable) e.preventDefault(); }, {passive: false});
    g.addEventListener('pointerdown', e => {
      if (e.button > 0 || dragging) return;
      const b = tops().find(x => x.key === g.dataset.edBlock);
      if (b) pressHandle(e, g, b);
    });
    return g;
  };
  // EDGRIP2(요청 4326, 시안 docs/design/mockups/phone-grip-side.html ③ 양쪽 안): 손잡이는 왼쪽·오른쪽 각각 켜고 끈다(ed-grips.js, 기본 양쪽).
  // 켠 쪽만 글 칸 여백을 손잡이 폭만큼 넓혀(root 클래스 ed-grip-l·ed-grip-r, ed-doc.css 한 곳) 글과 겹치지 않게 한다. 누르는 칸은 가로 36 × 세로 44(기준값 --ds-line-grip-*),
  // 이웃 줄 칸과 겹치면 사이를 반씩 나눈다. 설정 값은 앱 시작 때 이미 받아 둔 서버 값이라 편집기를 여는 첫 그림부터 최종 모양이다.
  let sides = gripSidesNow();
  const syncSides = () => {
    const p = phone();
    root.classList.toggle('ed-grip-l', p && sides.left);
    root.classList.toggle('ed-grip-r', p && sides.right);
  };
  syncSides();
  const onSides = e => { sides = e.detail || gripSidesNow(); syncSides(); paintRail(); };
  window.addEventListener(ED_GRIPS_EVENT, onSides);
  // 폰 앱: 줄 손잡이 자리를 시스템 뒤로가기 제스처에서 빼 달라고 앱에 알린다(app-gesture.js → 앱 GestureRules). 웹 브라우저에서는 아무 일도 없다.
  // 화면 위치(보이는 화면 기준)라 그림을 다시 그리지 않는 스크롤·창 크기 바뀜에도 다시 잰다(한 틱에 한 번).
  const exclusionOwner = Symbol('ed-grips');
  let exclusionFrame = 0;
  const reportExclusion = () => {
    if (!inApp() || exclusionFrame) return;
    exclusionFrame = requestAnimationFrame(() => {
      exclusionFrame = 0;
      if (gone) return;
      const rects = rail.hidden ? [] : [...rail.children].map(g => g.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
      setGripExclusion(exclusionOwner, rects);
    });
  };
  if (inApp()) { window.addEventListener('scroll', reportExclusion, true); window.addEventListener('resize', reportExclusion); }
  function paintRail() {
    if (gone) return;
    const want = GRIP_SIDES.filter(s => sides[s]);
    if (!phone() || !want.length) { rail.hidden = true; rail.replaceChildren(); reportExclusion(); return; }
    const host = box.getBoundingClientRect();
    if (!host.height || !view.dom.getBoundingClientRect().height) { rail.hidden = true; return; }
    const list = tops(), cs = getComputedStyle(root);
    const gh = parseFloat(cs.getPropertyValue('--ds-line-grip-h')) || 44;
    const want2 = list.length * want.length;
    while (rail.children.length > want2) rail.lastChild.remove();
    for (let i = rail.children.length; i < want2; i++) rail.append(railGrip(want[i % want.length]));
    rail.style.left = `${Math.round(box.scrollLeft)}px`;
    rail.style.width = `${Math.round(box.clientWidth)}px`;
    const centers = list.map(b => {
      const r = b.dom.getBoundingClientRect();
      const lineH = parseFloat(getComputedStyle(b.dom).lineHeight) || 22;
      return r.top - host.top + box.scrollTop + Math.min(lineH, r.height || lineH) / 2;
    });
    list.forEach((b, i) => {
      const c = centers[i];
      const up = i ? Math.min(gh / 2, (c - centers[i - 1]) / 2) : gh / 2;
      const down = i < list.length - 1 ? Math.min(gh / 2, (centers[i + 1] - c) / 2) : gh / 2;
      want.forEach((side, k) => {
        const g = rail.children[i * want.length + k];
        g.dataset.edSide = side;
        g.style.top = `${Math.round(c - up)}px`;
        g.style.height = `${Math.max(1, Math.round(up + down))}px`;
        g.dataset.edBlock = b.key;
        g.setAttribute('aria-expanded', String(!menu.hidden && opener === g));
      });
    });
    rail.hidden = false;
    reportExclusion();
  }
  const railSize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!dragging) paintRail(); }) : null;
  railSize?.observe(view.dom);
  grip.addEventListener('keydown', e => {
    if (!shown) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openMenu(shown.key); }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const i = shown.index[shown.index.length - 1]; moveBlock(shown.key, e.key === 'ArrowUp' ? i - 1 : i + 2); }
  });

  // ── a held block (a phone, P6) ──
  // Where a finger holds still for HOLD_MS (or the browser's own long press, contextmenu, comes first): the block lifts and its menu opens
  // beside the finger (above it when there is room, so the finger does not cover it). Moving on without letting go drags the block
  // (the same drag as the handle: line, ghost, edge scroll). Letting go leaves the menu open. Which spots hold a block (holdable):
  //   - not on letters: a press on a letter is the browser's own (길게 눌러 낱말 고르기 그대로);
  //   - not inside a table cell (cell work as before) — the table's outer edge holds the table;
  //   - a photo, a line, anything without letters holds;
  //   - an empty line with the cursor in it stays the browser's (길게 눌러 붙여넣기).
  const blockOfTarget = (target, y) => {
    const el = target?.nodeType === 1 ? target : target?.parentElement;
    // TGN1: 누른 자리를 감싼 가장 안쪽 블록(접기 안 줄이면 그 줄).
    if (el && view.dom.contains(el)) { const list = tops(); for (let i = list.length - 1; i >= 0; i--) if (list[i].dom.contains(el)) return list[i]; }
    return view.dom.contains(target) ? topAtY(y) : null;
  };
  const onLetters = (x, y) => {
    let node = null, offset = 0;
    if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(x, y); node = c?.offsetNode; offset = c?.offset ?? 0; }
    else if (document.caretRangeFromPoint) { const c = document.caretRangeFromPoint(x, y); node = c?.startContainer; offset = c?.startOffset ?? 0; }
    if (!node || node.nodeType !== 3 || !view.dom.contains(node)) return false;
    const r = document.createRange();
    for (const i of [offset - 1, offset]) {
      if (i < 0 || i >= node.length) continue;
      r.setStart(node, i); r.setEnd(node, i + 1);
      for (const q of r.getClientRects()) if (x >= q.left - 2 && x <= q.right + 2 && y >= q.top - 2 && y <= q.bottom + 2) return true;
    }
    return false;
  };
  function holdable(b, e) {
    const t = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    if (t?.closest?.('td,th,.ed-toggle-btn,a,input,textarea,select,button')) return false;
    if (onLetters(e.clientX, e.clientY)) return false;
    const node = b.node, sel = view.state.selection;
    if (node.isTextblock && !node.content.size && sel.empty && blockAtResolved(sel.$head)?.key === b.key) return false;
    return true;
  }
  let holding = null; // {id, x, y, b, timer, grabbed, drag}
  const SLOP = 10;
  const showLift = b => {
    const r = b.dom.getBoundingClientRect(), host = box.getBoundingClientRect();
    lift.hidden = false;
    lift.style.top = `${Math.round(r.top - host.top - 3)}px`; lift.style.left = `${Math.round(r.left - host.left - 4)}px`;
    lift.style.width = `${Math.round(r.width + 8)}px`; lift.style.height = `${Math.round(r.height + 6)}px`;
  };
  const hideLift = () => { lift.hidden = true; };
  const stopHold = () => {
    if (!holding) return;
    clearTimeout(holding.timer);
    window.removeEventListener('pointermove', holdMove, true); window.removeEventListener('pointerup', holdEnd, true); window.removeEventListener('pointercancel', holdEnd, true);
    document.removeEventListener('touchmove', noScroll, {capture: true});
    holding = null;
  };
  const grabNow = () => {
    const h = holding;
    if (!h || h.grabbed) return;
    if (!h.b.dom.isConnected) { stopHold(); return; }
    h.grabbed = true;
    try { navigator.vibrate?.(10); } catch {}
    try { window.getSelection()?.removeAllRanges?.(); } catch {}
    // 꾹 누름 = 끌기 준비: 살짝 떠오르기만 한다(메뉴는 움직이지 않고 손을 뗄 때 뜬다 — standard-interactions P7).
    if (h.photo) { try { view.dispatch(view.state.tr.setSelection(pm.NodeSelection.create(view.state.doc, h.photo.pos))); } catch { /* 고르기 없이 */ } }
    showLift(h.b);
  };
  // While a block is held the page does not scroll under the finger (the finger moves the block instead).
  const noScroll = ev => { if (holding?.grabbed && ev.cancelable) ev.preventDefault(); };
  const holdMove = ev => {
    const h = holding;
    if (!h || ev.pointerId !== h.id) return;
    const far = Math.hypot(ev.clientX - h.x, ev.clientY - h.y) > SLOP;
    if (!h.grabbed) { if (far) stopHold(); return; }
    if (!h.drag && far) { hideLift(); h.drag = dragBlock(h.b.key, h.b.dom, h.x, h.y, h.photo ? photoSourceAt(h.photo.dom) : null); }
    if (h.drag) { ev.preventDefault(); h.drag.move(ev.clientX, ev.clientY); }
  };
  const holdEnd = ev => {
    const h = holding;
    if (!h || ev.pointerId !== h.id) return;
    stopHold();
    if (!h.grabbed) return;
    // The browser's own tap after a hold (a click on the spot) is not the editor's: the menu that opened stays.
    const eat = e2 => { if (view.dom.contains(e2.target)) { e2.preventDefault(); e2.stopPropagation(); } };
    view.dom.addEventListener('click', eat, true); setTimeout(() => view.dom.removeEventListener('click', eat, true), 400);
    if (h.drag) { if (!h.drag.cancelled) { if (ev.type === 'pointerup') h.drag.drop(); else h.drag.cancel(); } return; }
    // 움직이지 않고 뗌 = 메뉴. 브라우저가 꾹 누르기를 가로채 pointercancel을 내도 같다(실기기: contextmenu 뒤 취소).
    if (h.b.dom.isConnected) { hideLift(); openMenu(h.b.key, {x: h.x, y: h.y}); showLift(h.b); }
  };
  view.dom.addEventListener('pointerdown', e => {
    if (!phone() || gone || e.pointerType === 'mouse' || !e.isPrimary || e.button > 0 || dragging) return;
    stopHold();
    const b = blockOfTarget(e.target, e.clientY);
    if (!b || !holdable(b, e)) return;
    holding = {id: e.pointerId, x: e.clientX, y: e.clientY, b, photo: photoSourceAt(e.target?.closest?.('.ed-photo')), grabbed: false, drag: null, timer: setTimeout(grabNow, HOLD_MS)};
    window.addEventListener('pointermove', holdMove, true); window.addEventListener('pointerup', holdEnd, true); window.addEventListener('pointercancel', holdEnd, true);
    document.addEventListener('touchmove', noScroll, {capture: true, passive: false});
  }, true);
  // The browser's own long press (contextmenu, selectstart) on a holding spot: the block is held instead (no browser menu, no chosen word).
  view.dom.addEventListener('contextmenu', e => { if (holding) { e.preventDefault(); grabNow(); } }, true);
  view.dom.addEventListener('selectstart', e => { if (holding?.grabbed) e.preventDefault(); }, true);
  // 폰에서 사진(draggable 블록)을 꾹 누르면 브라우저가 자기 끌어가기(dragstart)를 시작하며 pointercancel을 낸다 → 막는다(끌기는 편집기가 한다).
  view.dom.addEventListener('dragstart', e => { if (phone() && (holding || e.target?.closest?.('.ed-photo, img'))) e.preventDefault(); }, true);

  // ── block menu ──
  const menu = make('div', 'ed-menu ed-pop ed-block-menu'); menu.hidden = true; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', '블록 메뉴');
  bar.append(menu);
  // 묶음 전체에 걸리는 항목(가리키는 사진이 없어도 나온다) — 이것만 있으면 묶음 메뉴, 사진 항목이 있으면 사진 메뉴.
  const ROW_WIDE_KEYS = new Set(['wide', 'lead']);
  let menuFor = null, opener = null, extras = [], menuPhoto = null; // menuPhoto: 메뉴가 가리키는 사진 한 장의 자리(없으면 null)
  // 메뉴 항목은 '메뉴가 열린 뒤 메뉴 안에서 시작한 누르기'(menuPressed) 또는 키보드(click detail 0)로만 눌린다(요청 4326, P8).
  // 손가락으로 손잡이를 짧게 누르면 손을 뗄 때(pointerup) 메뉴가 열리고, 브라우저는 그 뒤에 같은 누르기의 click을 손가락 자리에 보낸다.
  // 손잡이 바로 아래가 메뉴 첫 항목(복제)이라 그 click이 복제를 눌러, 그 블록 글이 아래에 한 번 더 붙었다. 메뉴를 여는 길(PC 손잡이·폰 줄 손잡이·
  // 꾹 눌러 잡기·도구 줄 ⠿·우클릭)이 모두 이 메뉴 하나를 쓰므로 여기 한 곳에서 막는다.
  let menuPressed = false;
  const item = (key, text) => { const b = make('button', '', text); b.type = 'button'; b.dataset.edBlockCmd = key; b.setAttribute('role', 'menuitem'); return b; };
  const turnName = new Map(TURN_ITEMS), headName = new Map(HEAD_TURNS);
  // at: null = beside the handle (below it, else above; the first item takes the focus); {x, y} = beside a finger (above it when it
  // fits, else below, never under it; the focus stays in the text); {el} = under a toolbar button (the focus stays in the text).
  // 메뉴가 가리키는 사진(NOTE-사진우클릭, 2026-12-07): 사진 한 장을 직접 가리킨 곳(우클릭)의 사진 → 아니면 이 블록 안에서 골라진 사진 → 한 줄 사진 블록은 그 사진.
  // '지금 선택'을 그대로 따르지 않는다: 다른 블록의 사진이 골라져 있어도 이 블록 메뉴가 그 사진에 적용되지 않게 한다(⠿ 메뉴와 우클릭 메뉴가 같은 대상 지정을 쓴다).
  function photoTarget(node, pos, photoPos) {
    if (node.type !== N.image && node.type !== N.photo_row) return null;
    const end = pos + node.nodeSize, inside = p => typeof p === 'number' && p > pos && p < end && view.state.doc.nodeAt(p)?.type === N.image;
    if (node.type === N.image) return pos;
    if (inside(photoPos)) return photoPos;
    const sel = view.state.selection;
    return sel instanceof pm.NodeSelection && inside(sel.from) ? sel.from : null;
  }
  // at.pointer: 마우스 오른쪽 클릭 — 누른 자리 오른쪽 아래에 열고(안 들어가면 위·왼쪽), 첫 항목에 초점을 준다(키보드로 오가기).
  function openMenu(key, at = null, photoPos = null) {
    const blk = blockOf(key);
    if (!blk) return;
    const node = blk.node, index = blk.key;
    if (!menu.hidden) closeMenu();
    menuFor = index; menuPressed = false;
    menuPhoto = photoTarget(node, blk.pos, photoPos);
    opener = at?.el || (at ? null : grip);
    const text = isTextual(node);
    // 블록 종류마다 적용되는 항목만(ed-block-menu-model.mjs의 표). 사진·표 항목은 편집기가 그 블록에 쓸 수 있을 때만 준다(insert.extras(node, index) → [{key, text, run, disabled}]).
    extras = insert.extras ? insert.extras(node, blk.pos, menuPhoto) : [];
    const kind = menuKindOf(node.type.name, {photoChosen: node.type.name === 'photo_row' && menuPhoto !== null && extras.some(e => !ROW_WIDE_KEYS.has(e.key))});
    menu.replaceChildren();
    let sepDone = false, headSep = false;
    for (const key of menuKeysFor(kind)) {
      if (key.startsWith('x:')) {
        const x = extras.find(e => 'x:' + e.key === key);
        if (!x) continue;
        const b = item(key, x.text); b.dataset.edBlockExtra = '1'; b.disabled = !!x.disabled;
        // 켜고 끄는 항목(글 폭 넘게 보기): 켜짐이면 ✓(CSS)로 보이고 보조기기에도 알린다.
        if (typeof x.on === 'boolean') { b.setAttribute('role', 'menuitemcheckbox'); b.setAttribute('aria-checked', x.on ? 'true' : 'false'); }
        menu.append(b);
      } else if (key.startsWith('head:')) {
        // TGH1(요청 3973): 접기 블록 ▸ 줄의 크기(본문·제목 1~3). 접기는 그대로, 지금 크기에 ✓.
        if (!headSep) { menu.append(make('span', 'ed-block-sep ed-block-sep-turn', '바꾸기')); headSep = true; }
        const b = item(key, headName.get(key.slice(5)) || key.slice(5));
        const now = node.type === N.toggle && key === 'head:' + kindOf(node.firstChild); b.setAttribute('aria-pressed', String(now)); b.dataset.edCurrent = now ? '1' : '';
        menu.append(b);
      } else if (key.startsWith('turn:')) {
        if (!sepDone) { menu.append(make('span', 'ed-block-sep ed-block-sep-turn', kind === 'text' ? '바꾸기' : '다른 블록으로')); sepDone = true; }
        // TGN1: 접기 상한(3단) 안쪽 줄은 '접기 블록'으로 바꾸기가 흐리다(눌러지지 않음).
        const b = item(key, turnName.get(key.slice(5)) || key.slice(5)); b.disabled = !text || (key === 'turn:toggle' && !canFoldAt(blk.folds));
        const now = text && key === 'turn:' + kindOf(node); b.setAttribute('aria-pressed', String(now)); b.dataset.edCurrent = now ? '1' : '';
        menu.append(b);
      } else { const b = item(key, key === 'del' && DEL_LABELS[kind] ? DEL_LABELS[kind] : COMMON_LABELS[key] || key); if (key === 'del' && kind !== 'embed') b.classList.add('ed-danger'); menu.append(b); }
    }
    menu.dataset.edKind = kind;
    menu.hidden = false; opener?.setAttribute('aria-expanded', 'true');
    menu.dataset.edFor = String(index);
    menu.style.left = '0px'; menu.style.top = '0px'; menu.style.maxHeight = '';
    // V89-BM1(이슈 3727): 위아래 자리·높이는 공용 placeMenuBox(STD-C12 — 안쪽 스크롤 없이 한 번에 다 보이게), 범위는 visibleRoom(보이는 화면에서
    // 하단바·자판을 뺀 곳 — 자판이 열려 하단바가 숨으면 그 자리도 쓴다). 폰(폭 760 이하)은 한 줄 목록이 그 범위에 다 안 들어가면 줄 높이 그대로 두 칸으로 편다.
    // 전에는 폭 760 이하면 하단바 몫 72px를 늘 빼고, 아래에 다 안 들어가면 위가 더 좁아도 위로 열어, 자판이 올라온 폰에서 도구 줄 ⠿ 메뉴가 화면 위 작은 칸에 갇혔다.
    const vw = innerWidth, room = visibleRoom(8);
    let rect, gap = 4, prefer = 'below';
    if (at?.pointer) { rect = {top: at.y, bottom: at.y}; gap = 2; }
    // A finger is about 2×24px around (x, y): the menu keeps out of that band (above it when it fits).
    else if (at && !at.el) { rect = {top: at.y - 28, bottom: at.y + 28}; gap = 0; prefer = 'above'; }
    else rect = (at?.el || grip).getBoundingClientRect();
    placeMenuBox(menu, rect, {margin: room.top, ceiling: room.top, floor: room.bottom, gap, prefer, cols: vw <= 760 ? 2 : 1});
    const top = parseFloat(menu.style.top), m = menu.getBoundingClientRect();
    const left = at?.pointer ? (at.x + m.width + 8 > vw ? at.x - m.width : at.x) : at && !at.el ? at.x - m.width / 2 : rect.left;
    menu.style.left = `${Math.round(Math.max(8, Math.min(left, vw - 8 - m.width)))}px`; menu.style.top = `${Math.round(top)}px`;
    const drawn = menu.getBoundingClientRect();
    if (Math.abs(drawn.top - top) > 1) menu.style.top = `${Math.round(top - (drawn.top - top))}px`;
    if (Math.abs(drawn.left - parseFloat(menu.style.left)) > 1) menu.style.left = `${Math.round(parseFloat(menu.style.left) - (drawn.left - parseFloat(menu.style.left)))}px`;
    if (!at || at.pointer) menu.querySelector('button:not([disabled])')?.focus({preventScroll: true});
    changed();
  }
  function closeMenu(refocus = false) {
    hideLift();
    if (menu.hidden) return false;
    menu.hidden = true; menuFor = null; menuPhoto = null; opener?.setAttribute('aria-expanded', 'false'); opener = null;
    delete menu.dataset.edFor;
    if (refocus) view.focus();
    changed();
    return true;
  }
  // The block the cursor (or the chosen photo, line, table) is in, for the toolbar ⠿ (a phone).
  const cursorIndex = () => {
    const sel = view.state.selection, doc = view.state.doc;
    if (!doc.childCount) return null;
    const b = sel instanceof pm.NodeSelection ? blockAtResolved(sel.$from, sel.node) : blockAtResolved(sel.$head);
    if (b) return b.key;
    return String(Math.min(sel.$head.index(0), doc.childCount - 1));
  };
  function toggleMenuAt(el) {
    if (!menu.hidden && opener === el) { closeMenu(); return false; }
    const i = cursorIndex();
    if (i == null) return false;
    openMenu(i, {el});
    return true;
  }
  menu.addEventListener('mousedown', e => e.preventDefault());
  menu.addEventListener('pointerdown', () => { menuPressed = true; });
  menu.addEventListener('click', e => {
    if (e.detail > 0 && !menuPressed) return; // 메뉴를 연 그 누르기의 click(손가락 자리) — 항목을 누른 것이 아니다
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const index = menuFor, cmd = b.dataset.edBlockCmd, target = menuPhoto;
    closeMenu();
    if (b.dataset.edCurrent === '1') { view.focus(); return; }
    blockCmd(index, cmd, target);
    view.focus();
    const c = chosenTop(); if (c) place(c, true); else place(topOfSelection());
  });
  menu.addEventListener('keydown', e => {
    const list = [...menu.querySelectorAll('button:not([disabled])')], i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus(); }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); list[e.key === 'Home' ? 0 : list.length - 1]?.focus(); }
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
  });
  const outside = e => {
    if (!menu.hidden && !menu.contains(e.target) && !grip.contains(e.target) && !opener?.contains(e.target) && !(holding && view.dom.contains(e.target))) closeMenu();
    if (!slashBox.hidden && !slashBox.contains(e.target)) closeSlash(true);
  };
  document.addEventListener('pointerdown', outside, true);

  // A phone has no handle in the box at all (not a hidden one); wider, the handle comes back.
  function syncPhone() {
    if (gone) return;
    const p = phone();
    root.classList.toggle('ed-blocks-touch', p);
    syncSides();
    if (p) { stopHold(); closeMenu(); grip.remove(); shown = null; const c = chosenTop(); if (c) place(c, true); }
    else if (!grip.isConnected) { box.insertBefore(grip, line); place(chosenTop() || topOfSelection(), !!chosenTop()); }
    paintRail();
    onPhone(p);
  }
  media?.addEventListener?.('change', syncPhone);

  // The letters of a block as lines (each a line's inline content), for turning it into another kind.
  const isTextual = node => {
    if (node.isTextblock) return true;
    let ok = true, any = false;
    node.descendants(n => { if (n.isTextblock) { any = true; return false; } if (n.isAtom || n.type.spec.tableRole) ok = false; return ok; });
    return ok && any;
  };
  const kindOf = node => {
    if (node.type === N.paragraph) return 'p';
    if (node.type === N.heading) return 'h' + node.attrs.level;
    if (node.type === N.bullet_list) return node.attrs.marker === CHECK_MARKER ? 'check' : 'bullet';
    if (node.type === N.ordered_list) return 'ordered';
    if (node.type === N.blockquote) return 'quote';
    if (node.type === N.toggle) return 'toggle';
    if (node.type === N.code_block) return 'code';
    return '';
  };
  const linesOf = node => {
    const out = [];
    const take = n => {
      if (n.type === N.code_block) for (const t of n.textContent.split('\n')) out.push(pm.Fragment.from(t ? schema.text(t) : null));
      else out.push(n.content);
    };
    if (node.isTextblock) take(node); else node.descendants(n => { if (n.isTextblock) { take(n); return false; } return true; });
    return out.length ? out : [pm.Fragment.empty];
  };
  function build(kind, lines) {
    const item = c => N.list_item.create(null, para(c));
    switch (kind) {
      case 'p': return lines.map(para);
      case 'h1': case 'h2': case 'h3': return lines.map(c => N.heading.create({level: +kind[1]}, c));
      case 'bullet': return [N.bullet_list.create(null, lines.map(item))];
      case 'check': return [N.bullet_list.create({marker: CHECK_MARKER}, lines.map(item))];
      case 'ordered': return [N.ordered_list.create(null, lines.map(item))];
      case 'quote': return [N.blockquote.create(null, lines.map(para))];
      case 'toggle': return [N.toggle.create(null, lines.map(para))];
      case 'code': { const text = lines.map(c => c.textBetween(0, c.size, '\n', '\n')).join('\n'); return [N.code_block.create(null, text ? schema.text(text) : null)]; }
      default: return null;
    }
  }
  // photo: 메뉴가 가리킨 사진 한 장의 자리(복제·삭제는 그 한 장에만, 없으면 블록 전체).
  function blockCmd(key, cmd, photo = null) {
    const doc = view.state.doc, blk = blockOf(key);
    if (!blk) return;
    const node = blk.node, pos = blk.pos;
    const end = pos + node.nodeSize, tr = view.state.tr;
    if (cmd.startsWith('x:')) { extras.find(x => 'x:' + x.key === cmd)?.run(); return; }
    if (cmd === 'copy' && node.type === N.photo_row && photo !== null && view.state.doc.nodeAt(photo)?.type === N.image) {
      // 묶음 안 사진 한 장 복제: 그 사진 바로 뒤에 같은 사진(묶음이 가득이면 묶음 아래 한 줄 사진으로).
      const one = view.state.doc.nodeAt(photo), full = node.childCount >= PHOTO_ROW_MAX;
      const at = full ? end : photo + one.nodeSize;
      tr.insert(at, full && one.attrs.row != null ? one.type.create({...one.attrs, row: null}) : one);
      try { tr.setSelection(pm.NodeSelection.create(tr.doc, at)); } catch { /* 선택은 그대로 */ }
    } else if (cmd === 'copy') {
      tr.insert(end, node);
      tr.setSelection(node.isAtom ? pm.NodeSelection.create(tr.doc, end) : pm.TextSelection.near(tr.doc.resolve(end + 1)));
    } else if (cmd === 'del') {
      // 사진 삭제는 어떤 경우에도 그 한 장만(S87-05): 묶음 안의 사진 한 장이 골라져 있으면 그 사진만 지운다(묶음 전체가 아니라). 묶음에 그 한 장뿐이면 묶음도 같이 간다.
      const sel = view.state.selection, one = photo !== null ? view.state.doc.nodeAt(photo) : (sel instanceof pm.NodeSelection && sel.node.type === N.image ? sel.node : null);
      const from = photo !== null ? photo : sel.from;
      if (node.type === N.photo_row && node.childCount > 1 && one?.type === N.image && from > pos && from + one.nodeSize < end) {
        tr.delete(from, from + one.nodeSize);
        try { tr.setSelection(pm.TextSelection.near(tr.doc.resolve(Math.min(from, tr.doc.content.size)), -1)); } catch { /* 선택은 그대로 */ }
        view.dispatch(tr.scrollIntoView());
        return;
      }
      if (!blk.folds && doc.childCount === 1) tr.replaceWith(pos, end, para()); else tr.delete(pos, end);
      tr.setSelection(pm.TextSelection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size)), -1));
    } else if (cmd.startsWith('head:')) {
      // TGH1: the ▸ line of a fold becomes body text or 제목 1~3 (the same heading node as anywhere else); the fold stays.
      const want = cmd.slice(5), first = node.type === N.toggle ? node.firstChild : null;
      if (!first || !first.isTextblock || first.type === N.code_block || kindOf(first) === want) return;
      const keep = {align: first.attrs.align ?? null, indent: first.attrs.indent || 0};
      tr.setNodeMarkup(pos + 1, want === 'p' ? N.paragraph : N.heading, want === 'p' ? {style: DEFAULT_BODY, ...keep} : {level: +want[1], ...keep});
      tr.setSelection(pm.TextSelection.near(tr.doc.resolve(pos + 2)));
    } else if (cmd.startsWith('turn:')) {
      if (!isTextual(node)) return;
      if (cmd === 'turn:toggle' && !canFoldAt(blk.folds)) return;
      // TGH1: a heading turned into a fold keeps its size as the ▸ line.
      // TGN1(요청 4017): 그리고 그 제목부터 다음 같은 급(또는 더 높은 급) 제목 앞까지를 안쪽으로 묶는다 — 문서 맨 바깥에서도, 접기 안에서도 같다.
      // 접기 안에 들어갈 수 없는 줄(기록 노트 날짜 줄·좌우 칸)을 만나면 그 앞에서 멈춘다.
      if (cmd === 'turn:toggle' && node.type === N.heading) {
        const parent = blk.parent, i = blk.index[blk.index.length - 1];
        const levels = []; parent.forEach(c => levels.push(c.type === N.heading ? c.attrs.level : c.type === N.toggle && c.firstChild?.type === N.heading ? c.firstChild.attrs.level : 0));
        const stop = sectionEnd(levels, i), parts = [node];
        let to = end;
        for (let k = i + 1; k < stop; k++) {
          const c = parent.child(k);
          if (!N.toggle.validContent(pm.Fragment.fromArray([...parts, c]))) break;
          parts.push(c); to += c.nodeSize;
        }
        tr.replaceWith(pos, to, N.toggle.create(null, parts));
        tr.setSelection(pm.TextSelection.near(tr.doc.resolve(pos + 2)));
        view.dispatch(tr.scrollIntoView());
        return;
      }
      const made = build(cmd.slice(5), linesOf(node));
      if (!made) return;
      tr.replaceWith(pos, end, made);
      tr.setSelection(pm.TextSelection.near(tr.doc.resolve(pos + 1)));
    } else return;
    view.dispatch(tr.scrollIntoView());
  }

  // ── '/' list ──
  const slashBox = make('div', 'ed-menu ed-pop ed-slash'); slashBox.hidden = true; slashBox.setAttribute('role', 'listbox'); slashBox.setAttribute('aria-label', '넣을 블록');
  bar.append(slashBox);
  let slashAt = null, dismissed = null, active = 0, matches = [];
  // TGN1: 커서 줄에서 접기를 만들 수 있나 — 접기 머리 줄(▸ 줄)이 아니고, 감싼 접기가 상한(3단)보다 적을 때.
  const foldHere = () => {
    const $f = view.state.selection.$from;
    if ($f.depth >= 2 && $f.node($f.depth - 1).type === N.toggle && $f.index($f.depth - 1) === 0) return false;
    const b = blockAtResolved($f);
    return canFoldAt(b ? b.folds : 0);
  };
  const available = () => SLASH_ITEMS.filter(it => (it[0] !== 'photo' || !!insert.photo) && (it[0] !== 'subnote' || !!insert.subnote) && (it[0] !== 'embed' || !!insert.embed) && (it[0] !== 'calendar' || !!insert.calendar) && (it[0] !== 'dateline' || !!insert.dateline) && (it[0] !== 'toggle' || foldHere()));
  // The '/' word at the end of a paragraph: {from, to, query, kept} when the cursor stands at the end of "/word" that starts the line or follows a space
  // ("12/1" 같은 글자 사이 '/'는 아님). from = the '/' position, kept = the letters before it on the line.
  const slashWord = st => {
    const sel = st.selection;
    if (!slash || !sel.empty) return null;
    const $f = sel.$from, p = $f.parent;
    if (p.type !== N.paragraph || $f.parentOffset !== p.content.size) return null;
    const text = p.textBetween(0, p.content.size, '', '\ufffc'), m = /(^|\s)\/((?:[^\s/\ufffc][^/\ufffc]{0,11})?)$/.exec(text);
    if (!m) return null;
    const at = m.index + m[1].length;
    return {from: $f.start() + at, to: $f.end(), query: m[2], kept: at};
  };
  function paintSlash() {
    const at = slashWord(view.state);
    if (!at || (dismissed && dismissed.from === at.from && dismissed.query === at.query)) { closeSlash(false); return; }
    if (dismissed && dismissed.from !== at.from) dismissed = null;
    const list = slashOrdered(slashMatches(at.query, available()));
    if (!list.length) { closeSlash(false); return; }
    const sameList = matches.length === list.length && matches.every((it, i) => it === list[i]);
    matches = list; slashAt = at; if (!sameList) active = 0;
    // 묶음 이름 줄 + 아이콘·이름·기호 한 줄 목록(고른 줄만 바탕) + 맨 아래 안내 한 줄.
    const rows = [];
    let group = '';
    list.forEach((it, i) => {
      const g = SLASH_GROUP_OF[it[0]];
      if (g !== group) { group = g; rows.push(make('div', 'ed-slash-group', SLASH_GROUPS.find(x => x[0] === g)[1])); }
      const b = make('div', i === active ? 'ed-slash-opt is-active' : 'ed-slash-opt');
      b.dataset.edSlash = it[0]; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(i === active));
      b.append(blockIcon(it[0]), make('span', 'ed-slash-name', it[1]));
      if (SLASH_HINT[it[0]]) b.append(make('span', 'ed-slash-hint', SLASH_HINT[it[0]]));
      rows.push(b);
    });
    rows.push(make('div', 'ed-slash-help', '↑↓ 이동 · Enter 넣기 · Esc 닫기'));
    slashBox.replaceChildren(...rows);
    const was = slashBox.hidden;
    slashBox.hidden = false;
    placeAtCaret(slashBox, view.coordsAtPos(at.to)); // V89-BM1 · 요청 4981: 늘 하단바·자판 위에 다 보이게(caret-pop.js 한 곳)
    slashBox.querySelector('.is-active')?.scrollIntoView?.({block: 'nearest'});
    if (was) changed();
  }
  function closeSlash(remember) {
    if (remember && slashAt) dismissed = {from: slashAt.from, query: slashAt.query};
    if (slashBox.hidden) return false;
    slashBox.hidden = true; slashAt = null; matches = []; active = 0;
    changed();
    return true;
  }
  function chooseSlash(key) {
    const at = slashWord(view.state);
    closeSlash(false);
    if (!at) return;
    view.dispatch(view.state.tr.delete(at.from, at.to));
    const st = () => view.state, go = cmd => cmd(st(), view.dispatch, view);
    switch (key) {
      case 'h1': case 'h2': case 'h3': go(pm.setBlockType(N.heading, {level: +key[1]})); break;
      case 'bullet': go(pm.wrapInList(N.bullet_list)); break;
      case 'ordered': go(pm.wrapInList(N.ordered_list)); break;
      case 'check': go(pm.wrapInList(N.bullet_list, {marker: CHECK_MARKER})); break;
      case 'quote': go(pm.wrapIn(N.blockquote)); break;
      case 'code': go(pm.setBlockType(N.code_block)); break;
      case 'rule': insert.block(N.horizontal_rule.create()); break;
      // NOTE-칸세로선(요청 3681): 세로 구분선 = 좌우 칸 둘 + 가운데 선(편집기 insert.columns). 없는 곳은 옛 낱개 세로선.
      case 'vrule': if (insert.columns) insert.columns(); else insert.block(N.vertical_rule.create()); break;
      case 'table': insert.table(); break;
      case 'photo': insert.photo?.(); break;
      case 'subnote': insert.subnote?.(); break;
      case 'embed': insert.embed?.(); break;
      case 'calendar': insert.calendar?.(); break;
      case 'dateline': insert.dateline?.(); break;
      case 'toggle': {
        if (!foldHere()) break;
        const $f = st().selection.$from, start = $f.before(), end = $f.after(), kept = $f.parent.content; // 줄 앞 글자는 접기 줄로 따라간다
        const tr = st().tr.replaceWith(start, end, N.toggle.create(null, para(kept)));
        view.dispatch(tr.setSelection(pm.TextSelection.create(tr.doc, start + 2 + kept.size)).scrollIntoView());
        break;
      }
      default: break;
    }
    view.focus();
  }
  slashBox.addEventListener('mousedown', e => e.preventDefault());
  slashBox.addEventListener('click', e => { const b = e.target.closest('[data-ed-slash]'); if (b) chooseSlash(b.dataset.edSlash); });
  // 한글 조합 중(예: '/표'의 '표'를 치는 중)에는 편집기 라이브러리가 키를 편집기 쪽 처리에 넘기지 않는다(handleKeyDown이 안 불림 → ↑↓·Enter가 입력기로만 가고
  // Enter는 줄바꿈이 됐다). 목록이 열려 있으면 여기서 먼저 받는다. Enter·Tab = 조합을 끝낸 뒤 고른 줄을 넣는다.
  const composeKey = e => {
    if (slashBox.hidden || !(view.composing || e.isComposing)) return;
    const name = ['ArrowDown', 'ArrowUp', 'Enter', 'NumpadEnter', 'Escape', 'Tab'].find(n => e.key === n || e.code === n);
    if (!name) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (name === 'ArrowDown' || name === 'ArrowUp') { active = (active + (name === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length; paintSlash(); return; }
    if (name === 'Escape') { closeSlash(true); return; }
    const it = matches[active];
    if (!it) return;
    view.dom.blur(); // 조합을 끝낸다(글자는 그대로 남는다)
    let tries = 0;
    const go = () => { if (view.composing && ++tries <= 20) { setTimeout(go, 25); return; } if (!gone) chooseSlash(it[0]); };
    go();
  };
  view.dom.addEventListener('keydown', composeKey, true);

  // Keys the editor hands here first (before its own keymap).
  function handleKey(v, e) {
    if (!slashBox.hidden && !v.composing) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { active = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length; paintSlash(); return true; }
      if (e.key === 'Enter' || e.key === 'Tab') { const it = matches[active]; if (it) chooseSlash(it[0]); return true; }
      if (e.key === 'Escape') { closeSlash(true); return true; }
    }
    // D6: Alt+↑ / Alt+↓ = 커서가 있는 블록을 한 칸 위·아래로(블록 편집이 켜져 있을 때). 커서는 글자 안 같은 자리에 남는다.
    if (on && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !v.composing && slashBox.hidden) {
      const sel = v.state.selection, $h = sel.$head, b = sel.empty ? blockAtResolved($h) : null;
      if (!b) return true;
      // TGN1: 접기 안 줄은 그 접기 안에서 한 칸씩(머리 줄 위로는 안 감).
      const i = b.index[b.index.length - 1], off = $h.pos - b.pos, up = e.key === 'ArrowUp';
      if (!moveBlock(b.key, up ? i - 1 : i + 2)) return true;
      const moved = blockOf([...b.index.slice(0, -1), up ? i - 1 : i + 1]);
      if (!moved) return true;
      const pos = Math.min(moved.pos + off, moved.pos + moved.node.nodeSize - 1);
      try { v.dispatch(v.state.tr.setSelection(pm.TextSelection.near(v.state.doc.resolve(pos))).scrollIntoView()); } catch { /* 블록 처음 자리 그대로 */ }
      return true;
    }
    // 접기: Enter at the end of a folded ▸ line goes on after the fold.
    if (e.key === 'Enter' && !e.shiftKey && !v.composing) {
      const sel = v.state.selection, $f = sel.$from;
      if (sel.empty && $f.depth >= 2 && $f.index($f.depth - 1) === 0) {
        const t = $f.node($f.depth - 1);
        if (t.type === N.toggle && !t.attrs.open && $f.parentOffset === $f.parent.content.size) {
          const after = $f.after($f.depth - 1), tr = v.state.tr.insert(after, para());
          v.dispatch(tr.setSelection(pm.TextSelection.create(tr.doc, after + 1)).scrollIntoView());
          return true;
        }
      }
    }
    return false;
  }

  // Called after every editor step.
  function update() {
    if (gone) return;
    paintSlash();
    if (dragging) return;
    paintRail();
    const c = chosenTop();
    if (c) { place(c, true); return; }
    if (!on) { place(null); return; }
    // 손잡이 자리는 여기 한 곳에서 정한다: 글이 바뀌었거나 커서가 움직였으면(Enter·글 입력·↑↓·붙여넣기·지우기·'/'·Alt+↑↓) 커서 블록이 이기고,
    // 둘 다 그대로면(마우스만 움직임) 마지막으로 마우스가 가리킨 블록(pointermove가 place)을 그대로 둔다.
    const hover = !touchy() && shown && !shown.chosen && shown.dom.isConnected && shown.doc === view.state.doc && shown.sel.eq(view.state.selection);
    if (hover) { const b = tops().find(x => x.key === shown.key); place(b || topOfSelection()); }
    else place(topOfSelection());
  }
  function setOn(next) {
    on = !!next;
    root.classList.toggle('ed-blocks-on', on);
    if (!on) { if (!phone()) closeMenu(); grip.hidden = true; shown = null; line.hidden = true; const c = chosenTop(); if (c) place(c, true); } else { const c = chosenTop(); if (c) place(c, true); else place(topOfSelection()); }
  }
  if (!phone()) box.insertBefore(grip, line);
  root.classList.toggle('ed-blocks-touch', phone());
  setOn(on);
  paintRail();
  // 창 안 스크롤(블록 메뉴·'/' 목록의 긴 목록)은 창을 닫지 않는다. 창 밖(편집기·문서) 스크롤일 때만 닫는다.
  const inPop = e => { const t = e?.target; return t instanceof Node && (menu.contains(t) || slashBox.contains(t)); };
  const onScroll = e => { if (inPop(e)) return; closeMenu(); if ((on || shown?.chosen) && shown?.dom?.isConnected) place(shown, !!shown.chosen); if (!slashBox.hidden) paintSlash(); };
  window.addEventListener('scroll', onScroll, true);
  const unfollow = followView(e => { if (e?.type !== 'scroll' && !slashBox.hidden) paintSlash(); }); // 자판이 열리고 닫히면 자리를 다시(구르기는 위 onScroll)
  return {
    update, handleKey, setOn, isOn: () => on, isPhone: phone, toggleMenuAt,
    // 블록 안 ⋯ 단추(노트 달력 블록): 그 자리(pos)의 맨 위 블록 메뉴를 단추 아래에 연다 — 손잡이·꾹 누르기와 같은 메뉴.
    toggleMenuFor(pos, el) { if (!menu.hidden && opener === el) { closeMenu(); return false; } openMenu(String(view.state.doc.resolve(pos).index(0)), {el}); return true; },
    menuOpenFor: el => !menu.hidden && opener === el,
    isOpen: () => !menu.hidden || !slashBox.hidden,
    close: () => { const a = closeMenu(); const b = closeSlash(true); return a || b; },
    moveBlock, blockCmd, dropNativePhoto,
    // 사진 한 장(.ed-photo 요소)을 가리켜 그 사진의 메뉴를 (x, y)에 연다(PC 우클릭). 열 수 없으면 false(브라우저 기본 메뉴가 그대로 뜬다).
    openPhotoMenu(fig, x, y) {
      const src = photoSourceAt(fig);
      if (!src) return false;
      const index = blockAtResolved(view.state.doc.resolve(src.pos), view.state.doc.nodeAt(src.pos))?.key;
      if (index == null) return false;
      try { view.dispatch(view.state.tr.setSelection(pm.NodeSelection.create(view.state.doc, src.pos))); } catch { return false; }
      // 사진을 고르면 브라우저가 그 사진을 화면 안으로 스크롤할 때가 있고, 스크롤은 열린 메뉴를 닫는다(위 onScroll). 그 스크롤이 지난 뒤(다음 그림 그리기)에 메뉴를 연다.
      requestAnimationFrame(() => {
        if (gone || view.isDestroyed || !view.dom.isConnected) return;
        openMenu(index, {x, y, pointer: true}, src.pos);
        if (menu.hidden) return;
        // 오른쪽 버튼을 놓을 때(브라우저·운영체제에 따라 메뉴 요청 뒤에 온다) 편집기가 초점을 도로 가져가므로, 놓은 뒤 첫 항목에 다시 준다.
        const focusFirst = () => { if (!menu.hidden && !menu.contains(document.activeElement)) menu.querySelector('button:not([disabled])')?.focus({preventScroll: true}); };
        const onUp = () => setTimeout(focusFirst, 0);
        window.addEventListener('mouseup', onUp, {once: true, capture: true});
        setTimeout(() => window.removeEventListener('mouseup', onUp, true), 600);
      });
      return true;
    },
    destroy() { gone = true; unfollow(); stopHold(); media?.removeEventListener?.('change', syncPhone); document.removeEventListener('pointerdown', outside, true); window.removeEventListener('scroll', onScroll, true); window.removeEventListener(ED_GRIPS_EVENT, onSides); window.removeEventListener('scroll', reportExclusion, true); window.removeEventListener('resize', reportExclusion); setGripExclusion(exclusionOwner, []); view.dom.removeEventListener('dragstart', onNativeStart, true); view.dom.removeEventListener('dragover', onNativeOver); view.dom.removeEventListener('dragleave', onNativeLeave); document.removeEventListener('dragend', onNativeDone, true); document.removeEventListener('drop', onNativeDrop, true); document.removeEventListener('keydown', onNativeKey, true); view.dom.removeEventListener('keydown', composeKey, true); railSize?.disconnect(); rail.remove(); menu.remove(); slashBox.remove(); grip.remove(); line.remove(); lift.remove(); },
  };
}
