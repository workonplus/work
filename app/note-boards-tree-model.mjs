// NOTE-보드폴더(사용자 요청 2026-12-05 14:54, 시안 결정 15:25): 보드 목록을 폴더 나무로 정리하는 순수 부분(화면·저장소·네트워크 없음, node --test로 시험).
// 저장: 새 표 app_note_board_folders(폴더, 100단)·app_note_boards(보드, 작업공간마다 100개) — migration 20261205140000. 기기 저장 없음.
// 보드 id 모양은 옛 note-boards-model.mjs(BOARD_ID_RE)와 같아 보드 안 내용(노트 자리·선·글 상자)은 손대지 않는다.
// 폴더 순서·깊이·옮길 곳 규칙은 노트 폴더 나무와 같은 함수(library-tree.js·note-tree.mjs canMoveFolder)를 그대로 쓴다. 폴더 규칙(100단·들여쓰기 4단)은 folder-limits.mjs 한 곳.
// 폴더 펼침은 기억하지 않는다: 열 때 '지금 보는 보드가 든 폴더들'만 펼친다(openFolderIds).
import {canMoveFolder, folderPath} from './note-tree.mjs';
import {folderSiblings} from './library-tree.js';
import {FOLDER_DEPTH_LIMIT, folderIndent} from './folder-limits.mjs';
import {BOARD_ID_RE, BOARD_BGS, boardBgOk} from './note-boards-model.mjs';

export const BOARD_TREE_LIMITS = Object.freeze({count: 100, name: 20, folderName: 40});
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const STEP = 1024;

// 서버 행 → 보드(모양이 틀린 행·겹친 id는 버린다, 100개까지). folder_id가 없는 폴더를 가리키면 맨 위(폴더 밖)로 본다.
export function parseBoardRows(rows, folders = []) {
  if (!Array.isArray(rows)) return [];
  const seen = new Set(), out = [];
  for (const r of rows) {
    if (!plain(r) || typeof r.id !== 'string' || !BOARD_ID_RE.test(r.id) || seen.has(r.id)) continue;
    if (typeof r.name !== 'string' || !r.name || CONTROL.test(r.name) || [...r.name].length > BOARD_TREE_LIMITS.name) continue;
    seen.add(r.id);
    out.push({id: r.id, name: r.name, folder_id: typeof r.folder_id === 'string' && folders.some(f => f.id === r.folder_id) ? r.folder_id : null,
      sort_order: num(r.sort_order), bg: boardBgOk(r.bg) ? r.bg : null});
  }
  return out.sort(bySort).slice(0, BOARD_TREE_LIMITS.count);
}
export function parseFolderRows(rows) {
  if (!Array.isArray(rows)) return [];
  const seen = new Set(), out = [];
  for (const r of rows) {
    if (!plain(r) || typeof r.id !== 'string' || !UUID.test(r.id) || seen.has(r.id)) continue;
    if (typeof r.name !== 'string' || !r.name || CONTROL.test(r.name) || [...r.name].length > BOARD_TREE_LIMITS.folderName) continue;
    seen.add(r.id);
    out.push({id: r.id, name: r.name, parent_id: typeof r.parent_id === 'string' && UUID.test(r.parent_id) ? r.parent_id : null, sort_order: num(r.sort_order)});
  }
  // 없는 상위 폴더를 가리키면 맨 위로.
  return out.map(f => (f.parent_id && !seen.has(f.parent_id) ? {...f, parent_id: null} : f)).sort(bySort);
}
function bySort(a, b) { return num(a.sort_order) - num(b.sort_order) || String(a.id).localeCompare(String(b.id)); }

export const boardFolderOf = board => board?.folder_id || null;

// 나무 줄(폴더·보드). open: Set<폴더 id>. 폴더 줄 → (열렸으면) 그 안 폴더·보드 들여쓰기, 맨 위 폴더가 끝난 뒤 폴더 밖 보드(보드는 같은 폴더 안에서 sort_order 순).
// 노트 나무(note-tree.mjs treeRows)는 폴더 밖 노트를 '폴더 없음' 묶음으로 따로 접어 두지만 보드 목록은 폴더 밖 보드를 그대로 보여 주므로 걷는 법만 따로 둔다(폴더 순서·들여쓰기 한도는 같은 함수).
export function boardRows({folders, boards, open = new Set()}) {
  const byFolder = new Map();
  for (const b of boards) { const k = boardFolderOf(b); (byFolder.get(k) || byFolder.set(k, []).get(k)).push(b); }
  const total = new Map();
  const count = id => {
    if (total.has(id)) return total.get(id);
    total.set(id, 0); // 돌고 도는 값이 섞여도 멈춘다
    let c = (byFolder.get(id) || []).length;
    for (const k of folderSiblings(folders, {free: true, parentId: id})) c += count(k.id);
    total.set(id, c);
    return c;
  };
  const rows = [];
  const walk = (parent, depth) => {
    for (const f of folderSiblings(folders, {free: true, parentId: parent})) {
      const hasChildren = folderSiblings(folders, {free: true, parentId: f.id}).length > 0;
      const n = count(f.id), isOpen = open.has(f.id);
      rows.push({type: 'folder', id: f.id, name: f.name, depth, indent: folderIndent(depth), count: n, open: isOpen, hasContent: hasChildren || n > 0, parent});
      if (isOpen) walk(f.id, depth + 1);
    }
    for (const b of [...(byFolder.get(parent) || [])].sort(bySort)) rows.push({type: 'board', id: b.id, board: b, depth, indent: folderIndent(depth), parent});
  };
  walk(null, 0);
  return rows;
}
// 지금 보는 보드가 든 폴더들(위로 올라가며 전부) → 열 때 펼칠 폴더 id 집합.
export function openFolderIds(folders, boards, currentId) {
  const b = boards.find(x => x.id === currentId);
  return new Set(b?.folder_id ? folderPath(folders, b.folder_id).map(f => f.id) : []);
}
// 폴더 안(아래 폴더 포함) 보드 수.
export function folderBoardCount(folders, boards, folderId) {
  const row = boardRows({folders, boards, open: new Set(folders.map(f => f.id))}).find(r => r.type === 'folder' && r.id === folderId);
  return row ? row.count : 0;
}
// 지금 보드의 위치 줄('폴더 › 폴더 › 보드').
export function boardPathText(folders, boards, id) {
  const b = boards.find(x => x.id === id);
  if (!b) return '';
  return [...(b.folder_id ? folderPath(folders, b.folder_id).map(f => f.name) : []), b.name].join(' › ');
}

// 이름 검사(앞뒤 빈칸은 지우고, 가운데 겹친 빈칸은 하나로). 보드는 작업공간 안에서 이름이 겹치지 않게(옛 규칙 그대로), 폴더는 같은 상위 안에서만.
export function validateBoardName(name, boards = [], exceptId = null) {
  const raw = typeof name === 'string' ? name.trim() : '';
  if (!raw) throw new Error('보드 이름을 입력해 주세요.');
  if (CONTROL.test(raw)) throw new Error('보드 이름은 한 줄로 써 주세요.');
  const value = raw.replace(/ {2,}/g, ' ');
  if ([...value].length > BOARD_TREE_LIMITS.name) throw new Error(`보드 이름은 ${BOARD_TREE_LIMITS.name}자까지 쓸 수 있어요.`);
  if (boards.some(b => b.id !== exceptId && b.name === value)) throw new Error('같은 이름의 보드가 있어요.');
  return value;
}
export function validateFolderName(name, folders = [], parentId = null, exceptId = null) {
  const raw = typeof name === 'string' ? name.trim() : '';
  if (!raw) throw new Error('폴더 이름을 입력해 주세요.');
  if (CONTROL.test(raw)) throw new Error('폴더 이름은 한 줄로 써 주세요.');
  const value = raw.replace(/ {2,}/g, ' ');
  if ([...value].length > BOARD_TREE_LIMITS.folderName) throw new Error(`폴더 이름은 ${BOARD_TREE_LIMITS.folderName}자까지 쓸 수 있어요.`);
  if (folders.some(f => f.id !== exceptId && (f.parent_id || null) === (parentId || null) && f.name === value)) throw new Error('같은 이름의 폴더가 있어요.');
  return value;
}
// 새 보드 id: 옛 규칙과 같은 'b' + 소문자 영문·숫자 8자(목록에 있는 id와 겹치지 않게). random은 시험에서 바꿔 넣는다.
export function newBoardId(boards = [], random = Math.random) {
  for (let i = 0; i < 50; i++) {
    let id = 'b';
    while (id.length < 9) id += Math.floor(random() * 36).toString(36);
    if (BOARD_ID_RE.test(id) && !boards.some(b => b.id === id)) return id;
  }
  throw new Error('보드를 만들지 못했어요. 다시 시도해 주세요.');
}
// 같은 폴더(parentId) 맨 끝 순서 값.
const tailSort = list => (list.length ? Math.max(...list.map(x => num(x.sort_order))) + STEP : STEP);
export const nextBoardSort = (boards, folderId = null) => tailSort(boards.filter(b => (b.folder_id || null) === (folderId || null)));
export const nextFolderSort = (folders, parentId = null) => tailSort(folders.filter(f => (f.parent_id || null) === (parentId || null)));

// 새 보드(저장할 행 + 바뀐 목록). 폴더 안에 만들면 그 폴더 맨 끝.
export function addBoardTo({boards, folders = []}, name, folderId = null, random) {
  if (boards.length >= BOARD_TREE_LIMITS.count) throw new Error(`보드는 ${BOARD_TREE_LIMITS.count}개까지 만들 수 있어요.`);
  if (folderId && !folders.some(f => f.id === folderId)) throw new Error('폴더를 찾지 못했어요.');
  const board = {id: newBoardId(boards, random), name: validateBoardName(name, boards), folder_id: folderId || null, sort_order: nextBoardSort(boards, folderId), bg: null};
  return {boards: [...boards, board], board};
}
export const renameBoardIn = (boards, id, name) => boards.map(b => (b.id === id ? {...b, name: validateBoardName(name, boards, id)} : b));
// 보드를 다른 폴더로(null = 맨 위). 그 폴더 맨 끝으로 간다. 바뀐 것이 없으면 null.
export function moveBoardTo({boards, folders = []}, id, folderId) {
  const b = boards.find(x => x.id === id);
  if (!b) throw new Error('보드를 찾지 못했어요.');
  if (folderId && !folders.some(f => f.id === folderId)) throw new Error('폴더를 찾지 못했어요.');
  if ((b.folder_id || null) === (folderId || null)) return null;
  const moved = {...b, folder_id: folderId || null, sort_order: nextBoardSort(boards.filter(x => x.id !== id), folderId)};
  return {boards: boards.map(x => (x.id === id ? moved : x)), board: moved};
}
export const removeBoardFrom = (boards, id) => boards.filter(b => b.id !== id);

export function addFolderTo(folders, name, parentId = null, id) {
  if (parentId && !folders.some(f => f.id === parentId)) throw new Error('폴더를 찾지 못했어요.');
  const depth = parentId ? folderPath(folders, parentId).length : 0;
  if (depth + 1 > FOLDER_DEPTH_LIMIT) throw new Error(`폴더는 ${FOLDER_DEPTH_LIMIT}단까지만 만들 수 있어요.`);
  const folder = {id, name: validateFolderName(name, folders, parentId), parent_id: parentId || null, sort_order: nextFolderSort(folders, parentId)};
  return {folders: [...folders, folder], folder};
}
export const renameFolderIn = (folders, id, name) => {
  const f = folders.find(x => x.id === id);
  return folders.map(x => (x.id === id ? {...x, name: validateFolderName(name, folders, f?.parent_id || null, id)} : x));
};
// 폴더를 다른 폴더 안(null = 맨 위)으로. 자기·자기 아래·100단 넘기기는 거절(서버 트리거가 다시 지킨다).
export function moveFolderTo(folders, id, parentId) {
  const f = folders.find(x => x.id === id);
  if (!f) throw new Error('폴더를 찾지 못했어요.');
  if ((f.parent_id || null) === (parentId || null)) return null;
  if (!canMoveFolder(folders, id, parentId || null, FOLDER_DEPTH_LIMIT)) throw new Error('폴더를 그 안으로 옮길 수 없어요.');
  validateFolderName(f.name, folders, parentId, id);
  const rest = folders.filter(x => x.id !== id);
  return folders.map(x => (x.id === id ? {...x, parent_id: parentId || null, sort_order: nextFolderSort(rest, parentId)} : x));
}
// 폴더 지우기: 안의 폴더·보드는 한 단 위로(서버 트리거와 같은 규칙, 화면이 먼저 보여 주기용).
export function removeFolderFrom({folders, boards}, id) {
  const f = folders.find(x => x.id === id);
  if (!f) return {folders, boards};
  const up = f.parent_id || null;
  return {folders: folders.filter(x => x.id !== id).map(x => (x.parent_id === id ? {...x, parent_id: up} : x)),
    boards: boards.map(b => (b.folder_id === id ? {...b, folder_id: up} : b))};
}

// 처음 열 보드: 마지막에 연 보드가 목록에 있으면 그것, 아니면 목록 맨 위 보드(없으면 null). 마지막에 연 보드는 서버 화면 기억(view_prefs.note_board)에 이미 있다.
export function pickBoardIn(value, boards, folders = []) {
  if (typeof value === 'string' && boards.some(b => b.id === value)) return value;
  const first = boardRows({folders, boards, open: new Set(folders.map(f => f.id))}).find(r => r.type === 'board');
  return first ? first.id : null;
}
// 바탕색(없으면 기본): 보드 행의 bg 한 칸.
export const BOARD_TREE_BGS = BOARD_BGS;
export const boardBgOfRow = b => (boardBgOk(b?.bg) ? b.bg : null);

// DB 거절(23514 + BOARD_*)을 일상어로.
export function boardErrorText(e) {
  const m = String(e?.message || '');
  if (/BOARD_LIMIT/.test(m)) return `보드는 ${BOARD_TREE_LIMITS.count}개까지 만들 수 있어요.`;
  if (/BOARD_FOLDER_DEPTH/.test(m)) { const n = /limited to (\d+) levels/.exec(m)?.[1]; return `폴더는 ${n || FOLDER_DEPTH_LIMIT}단까지만 만들 수 있어요.`; }
  if (/BOARD_FOLDER_CYCLE/.test(m)) return '폴더를 자기 안으로 옮길 수 없어요.';
  if (/BOARD_(FOLDER_)?SCOPE/.test(m)) return '폴더를 찾지 못했어요. 최신화한 뒤 다시 해 주세요.';
  if (/app_note_boards_name_check|app_note_board_folders_name_check|23514/.test(m)) return '이름을 확인해 주세요(보드 20자·폴더 40자까지).';
  return '저장하지 못했어요. 잠시 뒤 다시 해 주세요.';
}

// 끌어 순서 바꾸기: items(같은 폴더 안 형제, 순서대로) 가운데 id를 overId 앞(after=false)·뒤(after=true)로. 바뀐 순서 값만 [{id, sort_order}]로.
// 앞뒤 사이가 비어 있으면 가운데 값 하나만, 사이가 없으면(1 이하) 형제 전체를 1024 간격으로 다시 매긴다.
export function placeAmong(items, id, overId, after = false) {
  const rest = [...items].sort(bySort).filter(x => x.id !== id);
  const at = rest.findIndex(x => x.id === overId);
  if (at < 0) return [];
  const index = at + (after ? 1 : 0);
  const prev = rest[index - 1], next = rest[index];
  const lo = prev ? num(prev.sort_order) : 0, hi = next ? num(next.sort_order) : null;
  const value = hi === null ? lo + STEP : Math.floor((lo + hi) / 2);
  if (hi === null || (value > lo && value < hi)) return [{id, sort_order: value}];
  const order = [...rest.slice(0, index), {id}, ...rest.slice(index)];
  return order.map((x, i) => ({id: x.id, sort_order: (i + 1) * STEP})).filter(x => x.id === id || num(rest.find(r => r.id === x.id)?.sort_order) !== x.sort_order);
}
