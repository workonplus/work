// 생활 › 식물의 장소 그림(요청 4187, 설계 docs/design/plants.md 5절, 확정 docs/design/approved/plants.md B①) — 화면 없는 계산 한 곳.
// 새 저장소 없음: 장소 하나 = 노트 보드 하나. 바탕(네모·동그라미·글자) = 그 보드의 칸(app_note_board_texts), 식물 점 자리 = 노트 metadata.boards[보드 id](다른 보드 카드와 같은 칸).
// 보드 id는 장소 고르기 항목 id에서 늘 같은 값으로 나온다 — 이음 칸을 따로 두지 않고, 두 기기에서 함께 만들어도 하나다.
// 판은 1000 × 700(보드 좌표와 1:1). 점 자리 x·y는 동그라미 가운데다.
import {boardPlaceOf} from './note-boards-model.mjs';
import {FREE_KINDS, SHAPE_KINDS, colorVar, lineVar, shapeSvgPoints, zFront, zBack, NONE} from './note-board-decor-model.mjs';

export const MAP_W = 1000, MAP_H = 700, GRID = 10;
export const SHAPE_MIN_W = 60, SHAPE_MIN_H = 30, SHAPE_MAX_W = 600, SHAPE_MAX_H = MAP_H; // 폭·높이 아래위는 서버 검사(app_note_board_texts w 60~600 · h 30~1200) 안
export const NAME_MAX = 20;
export const TONES = Object.freeze([[8, '흰색'], [0, '연두'], [3, '살구'], [1, '하늘']]);
const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

// 'o_' + 영문·숫자 8자 → 'b' + 소문자·숫자 10자. 서로 다른 항목은 서로 다른 보드(62^8 < 36^10 < 2^53). 사람이 만든 보드 id는 8자라 겹치지 않는다.
export function placeBoardId(optionId) {
  const m = /^o_([A-Za-z0-9]{8})$/.exec(String(optionId || '')); if (!m) return null;
  let n = 0; for (const ch of m[1]) n = n * 62 + ALNUM.indexOf(ch);
  return 'b' + n.toString(36).padStart(10, '0');
}
// 새 보드 이름: 장소 이름 그대로, 같은 이름의 보드가 이미 있으면 뒤에 '그림'.
export function placeBoardName(name, boards = []) {
  const base = [...String(name || '').trim()].slice(0, NAME_MAX).join('') || '장소', used = new Set(boards.map(b => b.name));
  return used.has(base) ? `${[...base].slice(0, NAME_MAX - 3).join('').trim()} 그림` : base;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const snap = v => Math.round(v / GRID) * GRID;
// 노트 보드 화면에서 판 밖에 그린 칸도 보이게: 1000 × 700과 그 칸들을 모두 감싸는 범위.
export function mapBox(shapes = []) {
  const x0 = Math.min(0, ...shapes.map(s => s.x)), y0 = Math.min(0, ...shapes.map(s => s.y));
  return {x: x0, y: y0, w: Math.max(MAP_W, ...shapes.map(s => s.x + s.w)) - x0, h: Math.max(MAP_H, ...shapes.map(s => s.y + s.h)) - y0};
}
export const pinAt = (x, y, box = mapBox()) => ({x: clamp(Math.round(x), box.x, box.x + box.w), y: clamp(Math.round(y), box.y, box.y + box.h), r: 0, z: 0});
export const pinOf = (note, boardId) => boardPlaceOf(note, boardId);

// 놓을 자리를 고르지 않고 놓을 때(누르기·Enter): 다른 점과 떨어진 첫 빈자리(왼쪽 위부터). 다 차면 가운데.
export function freeSpot(pins = [], gap = 110) {
  for (let y = 90; y < MAP_H; y += gap) for (let x = 80; x < MAP_W; x += gap) if (!pins.some(p => Math.abs(p.x - x) < gap * .8 && Math.abs(p.y - y) < gap * .8)) return pinAt(x, y);
  return pinAt(MAP_W / 2, MAP_H / 2);
}

// 서버 칸(note-board-mindmap-model.mjs nodeShape) → 지도에 그릴 모양. 사진 칸은 그리지 않는다. 겹침 순서 = 보드와 같은 z.
export const mapShapes = (rows = []) => rows.filter(r => r.kind !== 'photo').map(r => ({...r, w: r.w || (FREE_KINDS.includes(r.kind) ? 120 : 160), h: r.h || (r.kind === 'label' ? 30 : r.kind === 'shape' ? 80 : 40)}))
  .sort((a, b) => (a.z || 0) - (b.z || 0));
export const shapeLook = s => ({
  fill: s.kind === 'label' || s.color === NONE ? '' : colorVar(Number.isInteger(s.color) ? s.color : 8),
  line: s.kind === 'label' || s.stroke === NONE ? '' : Number.isInteger(s.stroke) ? lineVar(s.stroke) : 'var(--kptu-border-strong)',
  round: s.shape === 'ellipse' ? 'ellipse' : s.shape === 'rect' ? 'rect' : 'round',
  points: s.kind === 'shape' ? shapeSvgPoints(s.shape) : null,
});
export const shapeName = s => s.body || (s.kind === 'label' ? '글자' : s.shape === 'ellipse' ? '동그라미' : '네모');

// 새 바탕 칸: 판 가운데, 맨 앞. kind = 'rect' | 'ellipse' | 'label'.
export function newShape(boardId, kind, rows = []) {
  const label = kind === 'label', w = label ? 120 : 260, h = label ? 40 : 160, id = '__new';
  const n = rows.length % 5, z = zFront([...rows, {id, z: 0}], id) ?? 0;
  return {board_id: boardId, kind: label ? 'label' : 'shape', shape: label ? 'plain' : SHAPE_KINDS.includes(kind) ? kind : 'rect', body: label ? '글자' : '', color: label ? NONE : 8,
    x: (MAP_W - w) / 2 + n * GRID * 2, y: (MAP_H - h) / 2 + n * GRID * 2, w, h, z};
}
export const moveShape = (s, dx, dy) => ({x: clamp(snap(s.x + dx), 0, Math.max(0, MAP_W - s.w)), y: clamp(snap(s.y + dy), 0, Math.max(0, MAP_H - s.h))});
export const sizeShape = (s, dx, dy) => ({w: clamp(snap(s.w + dx), SHAPE_MIN_W, Math.max(SHAPE_MIN_W, Math.min(SHAPE_MAX_W, MAP_W - s.x))), h: clamp(snap(s.h + dy), SHAPE_MIN_H, Math.max(SHAPE_MIN_H, Math.min(SHAPE_MAX_H, MAP_H - s.y)))});
export const backZ = (rows, id) => zBack(rows, id);
// 칸에 적는 이름: 한 줄 20자. 비면 '' (글자 칸은 비울 수 없어 null = 바꾸지 않음).
export function shapeText(value, kind) {
  const text = [...String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/ {2,}/g, ' ').trim()].slice(0, NAME_MAX).join('');
  return text || (kind === 'label' ? null : '');
}
// 점 안 글자: 종류 첫 글자, 종류가 없으면 이름 첫 글자.
export const pinLetter = (kind, title) => [...String(kind || title || '').trim()][0] || '·';
