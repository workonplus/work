// NOTE-하위노트(사용자 요청 2026-12-03 "노트 안에 노트 넣기"): 순수 계산. DOM 없음(node --test).
// 구조의 진실은 app_notes.parent_note_id(상위 노트 칸, migration 20261203120000 — 서버가 같은 작업공간·순환·깊이를 검사한다).
// 글 안의 하위 노트 줄은 새 블록이 아니라 '[[' 노트 연결과 같은 보통 링크 하나다(note-link-model.mjs noteLinkHref) — 저장된 옛 본문·공유 페이지·내보내기는 그대로다.
// 폴더는 분류하는 서랍, 하위 노트는 글 안의 구성: 하위 노트는 폴더 목록에는 상위 노트 안에서만 보이고, 찾는 중에는 나온다.
import {noteLinkId, noteLinkHref} from './note-link-model.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SUBNOTE_TITLE = '새 하위 노트';
export const PATH_MAX = 12;
// NT3(사용자 결정 2026-12-09 "3단계까지 바로"): 노트 › 하위 › 하위의 하위 = 세 단계. 서버(migration 20261209170000)가 같은 숫자로 거절한다.
export const SUBNOTE_DEPTH = 3;

// 한 노트의 상위 노트 id(소문자), 없거나 모양이 틀리면 ''.
export const parentIdOf = note => {
  const id = note?.parent_note_id;
  return typeof id === 'string' && UUID.test(id) ? id.toLowerCase() : '';
};
const byId = notes => { const map = new Map(); for (const n of Array.isArray(notes) ? notes : []) if (n?.id) map.set(String(n.id).toLowerCase(), n); return map; };

// 읽어 둔 노트 안에 상위 노트가 있는 노트 = 하위 노트. 상위가 휴지통·지워짐·못 읽음이면 읽은 목록에 없으므로 최상위로 보인다(데이터는 그대로).
// 서버가 막는 순환은 여기서도 안전하게: 올라가다 되돌아오면 최상위로 본다.
export function isSubnote(note, notes, map = byId(notes)) {
  const first = parentIdOf(note);
  if (!first || !map.has(first)) return false;
  const self = String(note.id).toLowerCase();
  const seen = new Set([self]);
  for (let cur = first, i = 0; cur; i++) {
    if (seen.has(cur) || i > PATH_MAX * 4) return false;
    seen.add(cur);
    const up = parentIdOf(map.get(cur));
    if (!up || !map.has(up)) return true;
    cur = up;
  }
  return false;
}
// 폴더 목록에 보일 노트: 하위 노트를 뺀다(찾는 중에는 모두 — 그때는 이 함수를 쓰지 않는다).
export function listedNotes(notes) {
  const list = Array.isArray(notes) ? notes : [], map = byId(list);
  return list.some(n => parentIdOf(n)) ? list.filter(n => !isSubnote(n, list, map)) : list;
}
// 폴더 나무에 놓고 세는 노트(요청 5426) — 노트 [폴더] 목록·보드 왼쪽 목록·보드 [노트 붙이기] 창·잊지 말기 노트 고르기의 폴더 개수가 모두 이 함수 하나를 쓴다(같은 폴더 = 같은 수).
// 하위 노트는 상위 노트 안에서만 보이므로 세지 않고, savedOnly(저장한 글에만 두는 글)도 뺀다. 찾는 중에는 맞는 노트를 모두 찾게 전부.
export function folderNotes(notes, {searching = false, savedOnly = null, parents = true} = {}) {
  const list = Array.isArray(notes) ? notes : [];
  if (searching) return list;
  const top = parents ? listedNotes(list) : list;
  return savedOnly ? top.filter(n => !savedOnly(n)) : top;
}
// 한 노트의 하위 노트: 만든 순서(오래된 것이 위), 같으면 id.
export function childrenOf(notes, id) {
  const key = String(id || '').toLowerCase();
  if (!key) return [];
  return (Array.isArray(notes) ? notes : []).filter(n => n?.id && parentIdOf(n) === key && String(n.id).toLowerCase() !== key)
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id)));
}
// 위쪽 경로: 맨 위 노트부터 바로 위 노트까지 [{id, title}]. 못 읽는 상위(휴지통·잠김·지워짐)에서 멈춘다. 순환·너무 깊으면 거기서 멈춘다.
export function pathOf(notes, id, {titleOf = n => n?.title || ''} = {}) {
  const map = byId(notes), out = [], seen = new Set([String(id || '').toLowerCase()]);
  let cur = parentIdOf(map.get(String(id || '').toLowerCase()));
  while (cur && map.has(cur) && !seen.has(cur) && out.length < PATH_MAX) {
    seen.add(cur);
    const n = map.get(cur);
    out.unshift({id: n.id, title: String(titleOf(n) || '제목 없음')});
    cur = parentIdOf(n);
  }
  return out;
}
// 한 노트의 단계(맨 위 노트 = 1). 위쪽 경로를 못 읽는 상위(휴지통·잠김)에서 멈추면 서버 판정보다 얕게 나올 수 있다(서버가 최종 판단).
export function depthOf(notes, id) {
  return pathOf(notes, id).length + 1;
}
// 이 노트 아래에 하위 노트를 더 만들 수 있나: 세 단계째 노트에는 [하위 노트]가 없다.
export function canAddSubnote(notes, id) {
  return depthOf(notes, id) < SUBNOTE_DEPTH;
}
// 한 노트와 그 아래 모든 하위 노트 id(자기 포함, 순환이 와도 멈춘다). 휴지통에 보낼 때 목록에서 함께 빼는 데 쓴다(서버가 함께 휴지통에 넣는다).
export function subtreeIds(notes, id) {
  const list = Array.isArray(notes) ? notes : [], out = [String(id || '').toLowerCase()], seen = new Set(out);
  for (let i = 0; i < out.length && out.length < 10000; i++) {
    for (const n of list) {
      const key = String(n?.id || '').toLowerCase();
      if (key && !seen.has(key) && parentIdOf(n) === out[i]) { seen.add(key); out.push(key); }
    }
  }
  return out[0] ? out : [];
}
// 새 하위 노트를 만들 재료: 제목·본문은 기본 이름(본문은 칸 규칙상 한 글자 이상), 폴더는 상위 노트와 같게.
export function newSubnote(parent) {
  const meta = parent?.metadata && typeof parent.metadata === 'object' ? parent.metadata : {};
  const folder = typeof meta.folder_id === 'string' && UUID.test(meta.folder_id) && typeof meta.folder === 'string' && meta.folder.trim()
    ? {id: meta.folder_id, name: meta.folder.trim()} : null;
  return {parent_note_id: String(parent?.id || ''), title: SUBNOTE_TITLE, raw_text: SUBNOTE_TITLE, ...(folder ? {folder} : {})};
}
// 글(저장 모양 doc) 안 하위 노트 줄(그 노트로 가는 링크)의 글자를 지금 제목으로 맞춘다. 바뀐 게 없으면 같은 doc 그대로, 바뀌면 복사본과 바뀐 줄 수.
// 대상은 childIds에 든 노트로 가는 링크뿐(보통 링크·다른 노트 링크는 건드리지 않는다). 링크 글자가 한 덩어리일 때만 바꾼다.
export function syncSubnoteTitles(doc, childIds, titleOf) {
  const want = new Set([...(childIds || [])].map(x => String(x).toLowerCase()));
  if (!doc || typeof doc !== 'object' || !want.size) return {doc, changed: 0};
  let changed = 0;
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 40 || !Array.isArray(node.content)) return node;
    let touched = false;
    const content = node.content.map(c => {
      if (c?.type === 'text' && Array.isArray(c.marks)) {
        const link = c.marks.find(m => m?.type === 'link' && typeof m.attrs?.href === 'string');
        const id = link ? noteLinkId(link.attrs.href) : '';
        if (id && want.has(id)) {
          const title = String(titleOf(id) || '').replace(/\s+/g, ' ').trim();
          if (title && c.text !== title) { touched = true; changed++; return {...c, text: title}; }
        }
        return c;
      }
      const next = walk(c, depth + 1);
      if (next !== c) touched = true;
      return next;
    });
    return touched ? {...node, content} : node;
  };
  const root = doc.doc && typeof doc.doc === 'object' ? walk(doc.doc, 0) : walk(doc, 0);
  if (!changed) return {doc, changed: 0};
  return {doc: doc.doc && typeof doc.doc === 'object' ? {...doc, doc: root} : root, changed};
}
// 새 하위 노트로 가는 본문 한 줄(저장 모양의 문단). 주소를 못 만들면 null.
export function subnoteLine(id, title, base) {
  const href = noteLinkHref(id, base);
  if (!href) return null;
  return {type: 'paragraph', attrs: {style: 'body'}, content: [{type: 'text', text: String(title || SUBNOTE_TITLE), marks: [{type: 'link', attrs: {href}}]}]};
}
// 서버가 하위 노트를 거절하며 보내는 오류 이름(migration 20261203120000)을 일상어 안내로 바꾼다. 한글이 없는 글(영어 코드·원문)은 화면에 그대로 내지 않는다.
const SUBNOTE_ERRORS = [
  ['NOTE_PARENT_DEPTH', '하위 노트는 세 단계까지만 만들 수 있어요.'],
  ['NOTE_PARENT_CYCLE', '상위 노트를 자기 하위 노트 아래로 옮길 수 없어요.'],
  ['NOTE_PARENT_INVALID', '상위 노트를 찾지 못했어요. 휴지통에 있거나 삭제됐을 수 있어요.'],
  ['NOTE_PARENT_KIND', '노트에만 하위 노트를 만들 수 있어요.'],
];
export const SUBNOTE_FAIL = '하위 노트를 만들지 못했어요. 잠시 뒤 다시 해 주세요.';
// 화면에 낼 실패 글: 우리가 쓴 일상어 글만 그대로 쓰고, 서버 원문(영어·'요청 실패 500')은 fallback으로.
export function plainErrorText(error, fallback) {
  const message = String(error?.message || '').trim();
  return /[가-힣]/.test(message) && !/요청 실패/.test(message) ? message : fallback;
}
export function subnoteErrorText(error, fallback = SUBNOTE_FAIL) {
  const raw = `${error?.serverCode || ''} ${error?.code || ''} ${error?.message || ''}`.toUpperCase();
  const hit = SUBNOTE_ERRORS.find(([code]) => raw.includes(code));
  if (hit) return hit[1];
  return plainErrorText(error, fallback);
}

// NTR1 노트 나무(요청 #3984, docs/design/note-tree-records.md 1단계): 끌어서 노트 안·밖으로 옮기기의 순수 판정.
// 한 노트 아래로 몇 단계가 매달려 있나(자기 포함, 하위가 없으면 1). 순환이 와도 멈춘다.
export function heightOf(notes, id) {
  const list = Array.isArray(notes) ? notes : [];
  const walk = (key, seen) => {
    let best = 0;
    for (const n of list) {
      const k = String(n?.id || '').toLowerCase();
      if (k && !seen.has(k) && parentIdOf(n) === key) best = Math.max(best, walk(k, new Set([...seen, k])));
    }
    return best + 1;
  };
  const key = String(id || '').toLowerCase();
  return key ? walk(key, new Set([key])) : 0;
}
// 고른 노트들(ids)을 target 노트 아래로 넣을 수 있나. 자기·자기 아래로는 안 되고(서버 NOTE_PARENT_CYCLE),
// target 단계 + 옮길 노트 높이가 세 단계를 넘으면 안 된다(서버 NOTE_PARENT_DEPTH). 이미 그 아래인 노트만 고르면 바뀔 것이 없어 안 된다.
export function canNestUnder(notes, ids, target) {
  const list = Array.isArray(notes) ? notes : [], map = byId(list), to = String(target || '').toLowerCase();
  const keys = [...new Set((Array.isArray(ids) ? ids : []).map(x => String(x || '').toLowerCase()).filter(Boolean))];
  if (!to || !map.has(to) || !keys.length || keys.some(k => !map.has(k))) return false;
  if (keys.some(k => subtreeIds(list, k).includes(to))) return false;
  if (keys.every(k => parentIdOf(map.get(k)) === to)) return false;
  const base = depthOf(list, to);
  return keys.every(k => base + heightOf(list, k) <= SUBNOTE_DEPTH);
}
// 나무 줄 재료: 노트 → 펼칠 하위 노트(읽어 둔 노트 안에서). 폴더 목록 계산(note-tree.mjs treeRows·paneRows)이 받는 subs 묶음을 만든다.
export function subsFor(notes, isOpen = () => false, sort = list => list) {
  const list = Array.isArray(notes) ? notes : [];
  const kids = new Map();
  for (const n of list) { const p = parentIdOf(n); if (p) { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(n); } }
  return {
    kidsOf: id => { const got = kids.get(String(id || '').toLowerCase()); return got ? sort(childrenOf(got.concat(), id)) : []; },
    isOpen,
  };
}

// ---- NTB2 하위 노트 블록(docs/design/note-child-blocks.md 3·5절, 사용자 결정 2026-12-10 "노션처럼") ----
// 본문의 subnote 블록 {type:'subnote', attrs:{id}}은 하위 노트가 '어디에 보일지' 자리만 든다. 관계의 진실은 parent_note_id.
// 읽기·편집이 같은 계산(placeSubnotes)으로 그린다: 지금 하위 노트를 가리키는 첫 블록만 남기고, 옛 링크 줄(그 하위 노트로 가는 링크 하나만 든 문단)은
// 같은 블록으로 보고, 본문에 없는 하위 노트는 끝에 이어 붙인다. 저장할 때 사라진 블록 = 그 하위 노트 휴지통(removedSubnotes).
export const SUBNOTE_NODE = 'subnote';
export const subnoteBlock = id => ({type:SUBNOTE_NODE, attrs:{id:String(id || '').toLowerCase()}});
const lowerId = v => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : '');
// 서버가 만든 사업 보고 회차 노트(migration 20261210100000: 본문 맨 위 단에 record_body 블록). 화면은 record_kind를 읽지 않으므로 본문 모양으로 안다.
export function isReportNote(note) {
  const root = note?.doc?.doc && typeof note.doc.doc === 'object' ? note.doc.doc : note?.doc;
  const list = Array.isArray(root?.content) ? root.content : [];
  return list.some(n => n?.type === 'record_body' && lowerId(n.attrs?.rid));
}
// 본문 끝에 이어 붙일 차례: 보통은 만든 차례(childrenOf 그대로), 하위가 모두 회차 노트(사업 보고 묶음)면 회차 날짜(occurred_at) 최신이 위.
export function endOrder(kids) {
  const list = Array.isArray(kids) ? kids.slice() : [];
  if (!list.length || !list.every(isReportNote)) return list;
  return list.sort((a, b) => String(b.occurred_at || '').localeCompare(String(a.occurred_at || '')) || String(a.id).localeCompare(String(b.id)));
}
// 옛 링크 줄: 문단의 글이 모두 같은 노트로 가는 링크(빈칸만 든 글은 링크 없어도 됨)면 그 노트 id, 아니면 ''.
export function linkLineId(node) {
  if (node?.type !== 'paragraph' || !Array.isArray(node.content) || !node.content.length) return '';
  let id = '';
  for (const c of node.content) {
    if (c?.type !== 'text') return '';
    const link = Array.isArray(c.marks) ? c.marks.find(m => m?.type === 'link' && typeof m.attrs?.href === 'string') : null;
    const got = link ? noteLinkId(link.attrs.href) : '';
    if (!got) { if (String(c.text || '').trim()) return ''; continue; }
    if (id && id !== got) return '';
    id = got;
  }
  return id;
}
const rootOf = value => (value?.doc && typeof value.doc === 'object' ? value.doc : value);
const emptyLine = n => n?.type === 'paragraph' && !(Array.isArray(n.content) && n.content.some(c => c?.type !== 'text' || String(c.text || '').length));
// 본문(저장 모양 {v, doc} 또는 doc)에 하위 노트 블록을 놓은 새 본문. kids = 지금 하위 노트(childrenOf 차례). value가 없으면 블록만 든 새 본문.
// 반환 {value, ids(본문에 보일 차례), changed}. 하위 노트가 없고 고칠 블록도 없으면 같은 value 그대로.
export function placeSubnotes(value, kids) {
  const order = endOrder(kids), want = new Set(order.map(k => String(k.id).toLowerCase()));
  const root = rootOf(value);
  const list = Array.isArray(root?.content) ? root.content : [];
  const seen = [], has = new Set();
  let changed = false;
  const take = id => { has.add(id); seen.push(id); };
  const walk = (nodes, inToggle) => {
    const out = [];
    nodes.forEach((n, i) => {
      if (n?.type === SUBNOTE_NODE) {
        const id = lowerId(n.attrs?.id);
        if (id && want.has(id) && !has.has(id)) { take(id); out.push(subnoteBlock(id)); } else changed = true;
        return;
      }
      if (!(inToggle && i === 0)) {
        const lid = linkLineId(n);
        if (lid && want.has(lid) && !has.has(lid)) { take(lid); out.push(subnoteBlock(lid)); changed = true; return; }
      }
      if (n?.type === 'toggle' && Array.isArray(n.content)) {
        const inner = walk(n.content, true);
        out.push(inner.length === n.content.length && inner.every((x, k) => x === n.content[k]) ? n : {...n, content:inner});
        return;
      }
      out.push(n);
    });
    return out;
  };
  let content = walk(list, false);
  const missing = order.map(k => String(k.id).toLowerCase()).filter(id => !has.has(id));
  if (missing.length) {
    changed = true;
    // 빈 본문 하나뿐이면 블록만 — 다만 사업 보고 묶음 노트(하위가 모두 회차 노트)는 맨 위 빈 줄을 남긴다(NTB3: 눌러 바로 쓰는 자리, 서버가 만들 때 둠).
    if (content.length === 1 && emptyLine(content[0]) && !(order.length && order.every(isReportNote))) content = [];
    content = content.concat(missing.map(subnoteBlock));
    missing.forEach(id => seen.push(id));
  }
  if (!changed) return {value, ids:seen, changed:false};
  const doc = {...(root && typeof root === 'object' ? root : {}), type:'doc', content};
  return {value:value?.doc && typeof value.doc === 'object' ? {...value, doc} : {v:'ed1', doc}, ids:seen, changed:true};
}
// 본문에 든 하위 노트 블록 id(맨 위 단·접기 안). links: 옛 링크 줄(linkLineId)도 센다 — 편집기에서 블록을 잘라 붙이면 링크 줄이 되므로 저장 판정에 쓴다.
export function subnoteIdsIn(value, {links = false} = {}) {
  const out = [];
  const add = id => { if (id && !out.includes(id)) out.push(id); };
  const walk = nodes => {
    for (const n of Array.isArray(nodes) ? nodes : []) {
      if (n?.type === SUBNOTE_NODE) add(lowerId(n.attrs?.id));
      else if (n?.type === 'toggle') walk(n.content);
      else if (links) add(linkLineId(n));
    }
  };
  walk(rootOf(value)?.content);
  return out;
}
// 저장 때 판정: 연 때 본 블록(before) 중 저장할 본문(after)에 없는 것 = 휴지통으로 보낼 하위 노트. 같은 노트 안에서 자리만 바뀐 것
// (끌어 옮기기·잘라 붙이기로 링크 줄이 된 것 포함)은 남는다. keep(id) = 아직 이 노트의 하위 노트이고 지울 수 있는 것(회차 노트·다른 곳으로 옮겨진 노트는 빼고 판정).
export function removedSubnotes(before, after, keep = () => true) {
  const now = new Set(subnoteIdsIn(after, {links:true}));
  return subnoteIdsIn(before).filter(id => !now.has(id) && keep(id));
}
