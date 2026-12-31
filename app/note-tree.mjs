// NOTE-탐색기(사용자 요청 2026-10-28 09:24·10:34): 노트 폴더 나무의 순수 부분(화면·저장소·네트워크 없음, node --test로 시험).
// 폴더는 app_note_folders 행(migration 20261028170000, 폴더 안 폴더 100단), 노트가 어느 폴더에 있는지는 노트 metadata:
//   metadata.folder_id = 폴더 id(새 화면이 적음), metadata.folder = 폴더 이름(옛 화면·되돌리기 대비, 늘 함께 적음).
// folder_id가 없는 노트(이 표가 생기기 전 노트)는 이름이 같은 맨 위 폴더에 있는 것으로 본다(DB가 그 이름들을 맨 위 폴더로 옮겨 담음).
// 폴더 순서·깊이·옮길 곳 규칙은 자료실 폴더와 같은 함수(library-tree.js)를 그대로 쓰고, 숫자는 folder-limits.mjs 한 곳.
import {folderIndent} from './folder-limits.mjs';
import {folderSiblings, folderSubtree, folderDepth} from './library-tree.js';
import {plainInline} from './note-preview.mjs';
import {shortListDate} from './short-date.mjs';
import {colorOf} from './folder-look-model.mjs';
import {workErrorText} from './note-work-mirror.mjs';

const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isFolderId = v => typeof v === 'string' && UUID.test(v);
export const OUTSIDE = 'out';
// 폴더에 안 든 노트 묶음 이름(10/28 17:45 ④: '폴더 밖' → '폴더 없음', 나무 맨 아래).
export const OUTSIDE_NAME = '폴더 없음';

// NFT1(요청 4855번): 폴더 목록 하나에 찾기표 하나(id → 폴더, 맨 위 폴더 이름 → id, 위 폴더 → 형제 차례). 노트 1,500개마다 폴더 100개를 훑던 것을 없앤다.
// 폴더 목록은 바뀌면 새 배열이다(제자리에 더한 것은 길이로 알아본다).
const folderIndexes = new WeakMap();
function indexOf(folders) {
  let x = folderIndexes.get(folders);
  if (!x || x.size !== folders.length) { x = {size: folders.length, byId: new Map(folders.map(f => [f.id, f])), tops: null, kids: new Map()}; folderIndexes.set(folders, x); }
  return x;
}
const folderOfId = (folders, id) => indexOf(folders).byId.get(id);
function topByName(folders, name) {
  const x = indexOf(folders);
  if (!x.tops) { x.tops = new Map(); for (const f of folders.filter(f => !f.parent_id).sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0))) if (!x.tops.has(f.name)) x.tops.set(f.name, f.id); }
  return x.tops.get(name) ?? null;
}
function siblingsIn(folders, parentId) {
  const x = indexOf(folders), key = parentId || null;
  if (!x.kids.has(key)) x.kids.set(key, folderSiblings(folders, {free: true, parentId: key}));
  return x.kids.get(key);
}
// 노트 → 폴더 id(없으면 null = 폴더 밖). folder_id가 적혀 있으면 그것만 본다(그 폴더가 없으면 폴더 밖).
export function noteFolderId(note, folders) {
  const meta = plain(note?.metadata) ? note.metadata : {};
  if (meta.folder_id !== undefined && meta.folder_id !== null) return isFolderId(meta.folder_id) && folderOfId(folders, meta.folder_id) ? meta.folder_id : null;
  const name = typeof meta.folder === 'string' ? meta.folder : '';
  if (!name) return null;
  return topByName(folders, name);
}

// 표가 아직 없을 때(DB 적용 전): 노트에 적힌 이름으로 맨 위 폴더만 읽기 전용으로 만든다(id는 'name:<이름>').
export function foldersFromNames(notes) {
  const names = [...new Set(notes.map(n => plain(n?.metadata) && typeof n.metadata.folder === 'string' ? n.metadata.folder.trim() : '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  return names.map((name, i) => ({id: 'name:' + name, parent_id: null, name, sort_order: (i + 1) * 1024, legacy: true}));
}
export function noteFolderIdLegacy(note, folders) {
  const name = plain(note?.metadata) && typeof note.metadata.folder === 'string' ? note.metadata.folder.trim() : '';
  return name && folders.some(f => f.id === 'name:' + name) ? 'name:' + name : null;
}

// 노트 줄 제목: 직접 쓴 제목 → (AI 요약 제목 metadata.ai_title, 다음 단계) → 본문 첫 줄. 기호 없이 한 줄.
// NOTE-탐색기 ③: 제목 칸이 본문 첫 줄로 자동으로 채운 것(basket-data.js noteTitleFromText와 같은 규칙)이면 직접 쓴 제목이 아니다 → AI 요약 제목이 먼저.
// 서버(ai-assist note-title.ts hasOwnTitle)도 같은 규칙으로 직접 쓴 제목이 있는 노트에는 AI 제목을 만들지 않는다.
export function autoNoteTitle(text) {
  const line = String(text ?? '').split(/\r?\n/).map(v => v.trim()).find(Boolean) || '';
  return [...line.replace(/^#{1,6}\s+/, '')].slice(0, 200).join('').trim();
}
// 줄 제목: 직접 쓴 제목 → AI 제목 → 첫 줄 → 첫 첨부 이름. 비밀 모양 글도 가리지 않는다(NOTE-AI제외정리 11/10 결정 A, 가림은 AI로 보낼 때 서버만).
export function noteLineTitle(note) {
  const own = String(note?.title || '').trim();
  const ai = plain(note?.metadata) && typeof note.metadata.ai_title === 'string' ? note.metadata.ai_title.trim() : '';
  if (own && (!ai || own !== autoNoteTitle(note?.raw_text))) return own;
  if (ai) return ai;
  const first = String(note?.raw_text || '').split('\n').map(l => plainInline(l.replace(/^\s{0,3}(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)/, ''))).find(Boolean) || '';
  if (first) return first;
  const file = (note?.attachments || [])[0];
  return file ? String(file.name || file.title || '첨부') : '제목 없음';
}
// 날짜 칸: 올해면 '10.28', 다른 해면 '25.10.28'(서울 시간). 표기는 공용 short-date.mjs 한 곳(S68-44, 브리핑 룸도 같은 것).
export const noteLineDate = shortListDate;

// 폴더별 노트 수(아래 폴더 포함)와 폴더 → 노트 목록.
export function placeNotes(notes, folders, folderOf) {
  const byFolder = new Map([[null, []]]);
  for (const f of folders) byFolder.set(f.id, []);
  for (const n of notes) { const id = folderOf(n); (byFolder.get(id) || byFolder.get(null)).push(n); }
  const total = new Map();
  const count = id => { if (total.has(id)) return total.get(id); total.set(id, 0); let c = (byFolder.get(id) || []).length; for (const k of siblingsIn(folders, id)) c += count(k.id); total.set(id, c); return c; };
  for (const f of folders) count(f.id);
  return {byFolder, total};
}

// 화면에 그릴 줄(한 화면 나무, 폰): 맨 위 폴더 → (열린 폴더면) 그 안 폴더·노트 들여쓰기 → 맨 아래 '폴더 밖' 노트.
// root: 들어간 폴더 id(null = 맨 위). isOpen(id): 그 폴더가 열려 있나. 닫힌 폴더 안은 만들지 않는다(폴더가 많아도 느려지지 않게).
// 찾는 중(query)이면 맞는 노트가 든 폴더만 열어 보인다. foldersOnly: PC 왼쪽 나무(노트 없이 폴더만).
// FOLDER-나무새기준(S51-12): limit(폴더 id, OUTSIDE 포함) → 그 폴더에 처음 보일 노트 수(Infinity = 다). 넘치면 {type:'more'} 줄 하나(n개 더 보기).
// 폴더 줄의 hasContent = 안에 폴더나 노트가 있나(없으면 늘 닫힌 그림).
// emptyRows(UI-폴더이름펼치기 11/24): 펼친 빈 폴더 아래 {type:'empty'} 한 줄('빈 폴더') — 폰 그 자리 펼침 목록만 켠다.
// NTR1 노트 나무(docs/design/note-tree-records.md 1단계): subs = {kidsOf(id) → 하위 노트 목록, isOpen(id)}(note-subnote-model.mjs subsFor)를 주면
// 노트 줄에 hasSubs·subCount·open을 붙이고, 펼친 노트는 바로 아래에 하위 노트 줄(한 칸 들여, parentNote = 상위 노트 id)을 잇는다. 찾는 중에는 쓰지 않는다.
const SUB_GUARD = 6;
function noteRowsOf(n, depth, parent, subs, rows, indentOf, seen = new Set(), parentNote = null) {
  const kids = subs && !seen.has(n.id) && seen.size < SUB_GUARD ? subs.kidsOf(n.id) : [];
  const open = kids.length > 0 && !!subs.isOpen(n.id);
  const row = {type: 'note', id: n.id, note: n, depth, indent: indentOf(depth), parent};
  if (subs) Object.assign(row, {hasSubs: kids.length > 0, subCount: kids.length, open});
  if (parentNote) row.parentNote = parentNote;
  rows.push(row);
  if (open) { const next = new Set([...seen, n.id]); for (const k of kids) noteRowsOf(k, depth + 1, parent, subs, rows, indentOf, next, n.id); }
  return rows;
}
export function treeRows({folders, notes, folderOf, root = null, isOpen = () => false, matches = null, isShut = () => false, foldersOnly = false, sort = list => list, limit = () => Infinity, emptyRows = false, subs = null}) {
  const {byFolder, total} = placeNotes(notes, folders, folderOf);
  const hits = matches ? new Map() : null;
  if (matches) {
    const up = id => { for (let cur = id, guard = 0; cur && guard < 200; guard++) { hits.set(cur, (hits.get(cur) || 0) + 1); cur = folderOfId(folders, cur)?.parent_id || null; } };
    for (const n of notes) if (matches(n)) up(folderOf(n));
  }
  const rows = [];
  const walk = (parent, depth) => {
    for (const f of siblingsIn(folders, parent)) {
      if (hits && !hits.has(f.id)) continue;
      const open = hits ? !isShut(f.id) : isOpen(f.id);
      const hasChildren = siblingsIn(folders, f.id).length > 0;
      rows.push({type: 'folder', id: f.id, name: f.name, depth, indent: folderIndent(depth), count: (hits || total).get(f.id) || 0, color: colorOf(f), open, hasChildren, hasContent: hasChildren || (total.get(f.id) || 0) > 0, parent});
      if (open) walk(f.id, depth + 1);
      if (open && emptyRows && !foldersOnly && !hasChildren && !(total.get(f.id) || 0)) rows.push({type: 'empty', id: f.id, depth: depth + 1, indent: folderIndent(depth + 1), parent: f.id});
    }
    if (foldersOnly) return;
    if (parent === null && root === null) return; // 맨 위의 '폴더 밖' 노트는 맨 아래 따로
    const own = sort((byFolder.get(parent) || []).filter(n => !matches || matches(n)));
    const cap = matches ? Infinity : limit(parent);
    for (const n of own.slice(0, cap)) noteRowsOf(n, depth, parent, matches ? null : subs, rows, folderIndent);
    if (own.length > cap) rows.push({type: 'more', id: parent, rest: own.length - cap, depth, indent: folderIndent(depth), parent});
  };
  walk(root, 0);
  if (root === null && !foldersOnly) {
    const out = sort((byFolder.get(null) || []).filter(n => !matches || matches(n)));
    if (out.length) {
      const open = matches ? true : isOpen(OUTSIDE);
      rows.push({type: 'outside', id: OUTSIDE, name: OUTSIDE_NAME, depth: 0, indent: 0, count: out.length, open, hasContent: true});
      const cap = matches ? Infinity : limit(OUTSIDE);
      if (open) for (const n of out.slice(0, cap)) noteRowsOf(n, 1, OUTSIDE, matches ? null : subs, rows, d => d);
      if (open && out.length > cap) rows.push({type: 'more', id: OUTSIDE, rest: out.length - cap, depth: 1, indent: 1, parent: OUTSIDE});
    }
  }
  return rows;
}
// PC 오른쪽: 지금 폴더(null = 맨 위: 맨 위 폴더 + 폴더 밖 노트)의 바로 아래 폴더 + 그 폴더 노트.
export function folderContents({folders, notes, folderOf, at = null, matches = null, sort = list => list}) {
  const {byFolder, total} = placeNotes(notes, folders, folderOf);
  if (matches) {
    // 찾는 중이면 폴더와 상관없이 맞는 노트 전부(줄마다 폴더 경로).
    return sort(notes.filter(matches)).map(n => ({type: 'note', id: n.id, note: n, depth: 0, indent: 0, path: folderPath(folders, folderOf(n)).map(f => f.name).join(' › ')}));
  }
  const rows = siblingsIn(folders, at).map(f => ({type: 'folder', id: f.id, name: f.name, depth: 0, indent: 0, count: total.get(f.id) || 0, color: colorOf(f), open: false}));
  for (const n of sort(byFolder.get(at) || [])) rows.push({type: 'note', id: n.id, note: n, depth: 0, indent: 0});
  return rows;
}
// 10/28 17:45·17:55 화면 정리: 한 화면에 그릴 줄.
// PC 오른쪽(phone=false): 고른 폴더의 노트만(폴더 줄 없음 — 폴더는 왼쪽 나무에만). at null·OUTSIDE = '폴더 없음' 노트.
// 폰(phone=true): at null = 첫 화면 폴더 목록(맨 위 폴더 + 맨 아래 '폴더 없음'; 폴더가 하나도 없으면 바로 노트),
//   at OUTSIDE = '폴더 없음' 노트, at 폴더 = 하위 폴더 줄 먼저 + 그 폴더 노트.
// 찾는 중(matches)이면 둘 다 폴더와 상관없이 맞는 노트 전부(줄마다 폴더 경로).
export function paneRows({folders, notes, folderOf, at = null, matches = null, phone = false, sort = list => list, subs = null}) {
  if (matches) return folderContents({folders, notes, folderOf, at, matches, sort});
  const {byFolder, total} = placeNotes(notes, folders, folderOf);
  const noteRows = list => { const rows = []; for (const n of sort(list)) noteRowsOf(n, 0, undefined, subs, rows, d => d); for (const r of rows) if (r.parent === undefined) delete r.parent; return rows; };
  const folderRows = parent => siblingsIn(folders, parent).map(f => ({type: 'folder', id: f.id, name: f.name, depth: 0, indent: 0, count: total.get(f.id) || 0, color: colorOf(f), open: false}));
  const inFolder = at && at !== OUTSIDE && folders.some(f => f.id === at) ? at : null;
  // S69-38 UI-탐색기나무누르기: PC·폴드 오른쪽 칸도 그 폴더 바로 안 하위 폴더 줄(누르면 들어감) → 그 폴더 노트. 맨 위·'폴더 없음'은 노트만.
  if (!phone) return inFolder ? [...folderRows(inFolder), ...noteRows(byFolder.get(inFolder) || [])] : noteRows(byFolder.get(inFolder) || []);
  if (inFolder) return [...folderRows(inFolder), ...noteRows(byFolder.get(inFolder) || [])];
  if (at === OUTSIDE || !folders.length) return noteRows(byFolder.get(null) || []);
  return [...folderRows(null), {type: 'outside', id: OUTSIDE, name: OUTSIDE_NAME, depth: 0, indent: 0, count: (byFolder.get(null) || []).length, open: false}];
}
// 지금 보는 곳의 이름과 노트 수(위에 작게 '개발 · 7'). 폴더 수는 아래 폴더 포함.
export function paneHead({folders, notes, folderOf, at = null}) {
  const {byFolder, total} = placeNotes(notes, folders, folderOf);
  const f = at && at !== OUTSIDE ? folders.find(x => x.id === at) : null;
  return f ? {name: f.name, count: total.get(f.id) || 0} : {name: OUTSIDE_NAME, count: (byFolder.get(null) || []).length};
}
// 위치 줄: 맨 위부터 그 폴더까지(돌고 도는 값이 섞여도 200번에서 멈춤).
export function folderPath(folders, id) {
  const out = [], seen = new Set();
  for (let f = folderOfId(folders, id); f && !seen.has(f.id) && out.length < 200; f = f.parent_id ? folderOfId(folders, f.parent_id) : null) { seen.add(f.id); out.unshift(f); }
  return out;
}
// 폴더를 옮길 수 있나: 자기·자기 아래로는 안 됨(DB 트리거가 다시 지킴), 합친 깊이가 한도 안.
export function canMoveFolder(folders, id, to, limit) {
  if (!id || id === to) return false;
  if (to && folderSubtree(folders, id).has(to)) return false;
  const height = (function h(x, seen = new Set()) { if (seen.has(x)) return 0; seen.add(x); const kids = folders.filter(f => f.parent_id === x); return 1 + (kids.length ? Math.max(...kids.map(k => h(k.id, seen))) : 0); })(id);
  return (to ? folderDepth(folders, to) : 0) + height <= limit;
}
// DB 거절(23514 + NOTE_FOLDER_*)을 일상어로.
export function noteFolderErrorText(e) {
  const m = String(e?.message || '');
  const work = workErrorText(e); // WORKNOTE PR-2: 업무 자료 거울 폴더 거절(다른 곳에서 바뀜·서버 몫)
  if (work) return work;
  if (/NOTE_FOLDER_DEPTH/.test(m)) { const n = /limited to (\d+) levels/.exec(m)?.[1]; return `폴더는 ${n || 100}단까지만 만들 수 있어요.`; }
  if (/NOTE_FOLDER_CYCLE/.test(m)) return '폴더를 자기 안으로 옮길 수 없어요.';
  if (/name_check|23514/.test(m)) return '폴더 이름은 1~40자로 써 주세요.';
  return '저장하지 못했어요. 잠시 뒤 다시 해 주세요.';
}
// NOTE-최근5개(사용자 10/29 08:57·09:01): 노트 첫 화면 맨 위 '최근' — 폴더와 상관없이 최근 고친 순(새로 만든 것 포함, 고정과 상관없음) n개.
// 서버에서 읽은 updated_at(없으면 created_at)만 본다. 기기에 따로 적어 두지 않는다.
export const RECENT = 'recent';
export const RECENT_NAME = '최근';
export const RECENT_COUNT = 5;
const changedAt = n => { const t = Date.parse(n?.updated_at || n?.created_at || ''); return Number.isNaN(t) ? -Infinity : t; };
export function recentNotes(notes, count = RECENT_COUNT) {
  const at = new Map((notes || []).map(n => [n, changedAt(n)])); // 날짜 글은 노트마다 한 번만 읽는다(견줄 때마다 아님)
  return [...(notes || [])].sort((a, b) => at.get(b) - at.get(a) || String(a?.id || '').localeCompare(String(b?.id || ''))).slice(0, Math.max(0, count));
}
// 줄로: 오른쪽에 작은 폴더 이름(폴더에 안 든 노트는 비움).
export function recentRows({folders, notes, folderOf, count = RECENT_COUNT}) {
  return homeRows({folders, folderOf, notes: recentNotes(notes, count)});
}
// NOTE-즐겨찾기(요청 5544번): 폴더와 상관없이 즐겨찾기한 노트(metadata.favorite_at), 새로 넣은 것이 위. 하위 노트도 직접 넣었으면 보인다. 줄 모양은 '최근'과 같다.
export const FAVORITE = 'favorite';
export const FAVORITE_NAME = '즐겨찾기';
export const FAVORITE_PREVIEW = 15; // 폰 상자에 처음 보이는 수(넘으면 [더보기])
export const noteFavoriteAt = note => { const v = note?.metadata && typeof note.metadata === 'object' ? note.metadata.favorite_at : null; return typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null; };
export const favoriteNotes = notes => (notes || []).filter(noteFavoriteAt).sort((a, b) => Date.parse(noteFavoriteAt(b)) - Date.parse(noteFavoriteAt(a)) || String(a.id).localeCompare(String(b.id)));
export const favoriteRows = ({folders, notes, folderOf}) => homeRows({folders, folderOf, notes: favoriteNotes(notes)});
function homeRows({folders, notes, folderOf}) {
  return notes.map(n => { const f = folderOfId(folders, folderOf(n)); return {type: 'note', id: n.id, note: n, depth: 0, indent: 0, path: f ? f.name : '', fc: f ? colorOf(f) : null, recent: true}; });
}
