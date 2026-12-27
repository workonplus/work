// LIFE-L2(요청 4634번, 설계 docs/design/life-tab.md 4-2·4-3절, 확정 5·6번): 생활 탭이 관리하는 노트 폴더 판정 한 곳(화면 없는 계산).
// 표시 = 폴더 보기 설정 table_view.life(서버 app_note_folder_set_table_view, 작업공간에 값마다 폴더 하나 — migration 20261218091000_note_folder_life).
// 자료는 노트 그대로다. 노트 화면은 이 폴더 나무와 그 안 노트를 자료 모델에서 빼고(CSS 숨김 아님), 찾기에서는 '생활' 표시로 남겨 생활 화면을 연다.
import {noteFolderId} from './note-tree.mjs';

// life 값 → 여는 화면(라우터 이름). 화면이 있는 값만 둔다(옷장 L2, 식물 L3).
export const LIFE_VIEWS = Object.freeze({wardrobe: 'wardrobe', plants: 'plants'});
export const lifeOf = folder => { const v = folder?.table_view?.life; return Object.hasOwn(LIFE_VIEWS, String(v)) ? v : null; };
export const lifeFolder = (folders, kind) => (folders || []).find(f => lifeOf(f) === kind) || null;

// 저장한 답(row)을 화면의 노트에 합친다. 새 판(updated_at)만 받고 칸 값은 옛것으로 두면, 다음 저장이 다른 기기가 적은 칸을 지운다 —
// 그래서 칸 값도 답의 것으로 바꾸고, 이 화면에서 아직 보내지 않은 칸(mark)만 화면 값을 남긴다. 옷장·식물이 함께 쓴다.
export function mergeSaved(note, row, mark = null) {
  if (!row) return note;
  const out = {...note, updated_at: row.updated_at || note.updated_at, ...(row.attachments ? {attachments: row.attachments} : {}), ...(row.metadata ? {metadata: row.metadata} : {})};
  if (!('props' in row)) return out;
  const props = {...(row.props || {})};
  for (const k of mark || []) { const v = note.props?.[k]; if (v == null) delete props[k]; else props[k] = v; }
  return {...out, props};
}

// 생활이 관리하는 폴더와 그 아래 모든 폴더: 폴더 id → life 값.
export function lifeFolderMap(folders = []) {
  const byId = new Map((folders || []).map(f => [f.id, f])), out = new Map();
  if (![...byId.values()].some(lifeOf)) return out;
  for (const f of byId.values()) {
    let at = f;
    for (let guard = 0; at && guard < 200; guard++) { const v = lifeOf(at); if (v) { out.set(f.id, v); break; } at = byId.get(at.parent_id); }
  }
  return out;
}
// 노트 화면이 그릴 폴더(생활 폴더 나무를 뺀 것).
export function withoutLife(folders = []) {
  const life = lifeFolderMap(folders);
  return life.size ? folders.filter(f => !life.has(f.id)) : folders;
}
// 노트를 노트 화면 것과 생활 것으로 가른다. folders = 빼기 전 폴더 전부. life 줄 = {note, kind}.
// 습관의 그날 내용(근력 운동, metadata.habit = {track, day}, habit-note.js)도 생활 것이다: 폴더 없이 노트에 붙은 표시로 가린다.
export const HABIT_KIND = 'habits', HABIT_VIEW = 'habits';
export const lifeViewOf = kind => (kind === HABIT_KIND ? HABIT_VIEW : LIFE_VIEWS[kind] || null);
export const isHabitNote = note => { const h = note?.metadata?.habit; return !!h && typeof h === 'object' && typeof h.track === 'string'; };
export function splitLife(notes = [], folders = []) {
  const map = lifeFolderMap(folders);
  if (!map.size && !notes.some(isHabitNote)) return {notes, life: []};
  const keep = [], life = [];
  for (const note of notes) { const kind = isHabitNote(note) ? HABIT_KIND : map.get(noteFolderId(note, folders)); if (kind) life.push({note, kind}); else keep.push(note); }
  return {notes: keep, life};
}
