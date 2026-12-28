// 생활 › 식물의 장소 그림(요청 4187) 서버 길. 새 표 없음 — 노트 보드 표(app_note_boards·app_note_board_texts)와 노트 metadata.boards를 있는 함수로 읽고 쓴다(주인만 RLS 그대로).
import {parseText} from './note-board-links-model.mjs';
import {nodeShape} from './note-board-mindmap-model.mjs';
import {addBoardText, updateBoardText, deleteBoardTexts} from './note-board-links-data.js';
import {readBoardData, createBoardRow} from './note-boards-data.js';
import {setNoteBoardPlace} from './basket-data.js';
import {placeBoardName} from './life-plants-map-model.mjs';
import {readRows} from './page-reads.mjs';

const ALL = {mindmap: true, frame: true, decor: true, branch: false, photo: false};
const FIELDS = 'id,board_id,body,x,y,kind,color,shape,font,w,h,z,stroke,stroke_w,dash,alpha,bold,align,ink';
const enc = encodeURIComponent;

// 식물 장소 보드들의 바탕 칸만 읽는다(작업공간 보드 전부를 받지 않음). 돌려줌 Map(보드 id → 칸들).
export async function readPlaceMaps(boardIds, rt = window.KPTURuntime) {
  const out = new Map(boardIds.map(id => [id, []])); if (!boardIds.length) return out;
  const ws = rt.context.read()?.workspace?.id; if (!ws) throw new Error('작업공간을 확인하지 못했어요.');
  const rows = await readRows(rt, `/rest/v1/app_note_board_texts?workspace_id=eq.${enc(ws)}&board_id=in.(${boardIds.map(enc).join(',')})&select=${FIELDS}&order=created_at.asc,id.asc`, {soft: true});
  for (const row of rows) { const s = nodeShape(parseText(row), row); if (s) out.get(s.board_id)?.push(s); }
  return out;
}
// 보드 줄이 없으면 만든다(첫 바탕 칸을 그릴 때 한 번). 그사이 다른 기기가 만들었으면(같은 id) 그것을 쓴다.
export async function ensurePlaceBoard(id, name, rt = window.KPTURuntime) {
  const got = await readBoardData(rt); if (!got.ready) throw new Error('보드를 확인하지 못했어요.');
  if (got.boards.some(b => b.id === id)) return;
  const last = got.boards.reduce((n, b) => Math.max(n, b.sort_order || 0), 0);
  try { await createBoardRow({id, name: placeBoardName(name, got.boards), sort_order: last + 1024}, rt); }
  catch (error) { const again = await readBoardData(rt); if (!again.boards.some(b => b.id === id)) throw error; }
}
export const addMapShape = (spec, rt = window.KPTURuntime) => addBoardText(spec, rt, ALL);
export const updateMapShape = (id, patch, rt = window.KPTURuntime) => updateBoardText(id, patch, rt, ALL);
export const deleteMapShape = (id, rt = window.KPTURuntime) => deleteBoardTexts({id}, rt);
// 점 자리(null = 그림에서 뺌). 읽은 뒤 노트가 그사이 바뀌었으면 한 번 다시 읽어 쓴다 — 자리 말고 다른 칸은 건드리지 않는다.
export async function savePin(note, boardId, place, rt = window.KPTURuntime) {
  try { return await setNoteBoardPlace(note, boardId, place, rt); }
  catch (error) { if (error?.code !== 'note_changed') throw error; return setNoteBoardPlace(note, boardId, place, rt); }
}
