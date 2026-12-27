// 옷장의 기본 소품(설계 docs/design/wardrobe-outfit.md 1-2절) — 화면·네트워크 없는 계산 한 곳.
// 기본 무지티(wardrobe-plain-model.mjs)와 같은 방식이다: 옷 노트를 만들지 않고 모양과 색만 골라 코디에 넣는다. 코디 줄(metadata.wardrobe.outfit)에는 정해진 번호가 그대로 적힌다:
//   ffffffff-7ee0-4000-8000-0000000<모양 2~6><색 번호 네 자리>  (모양 0·1은 무지티의 반팔·긴팔)
// - 새 칸·새 표가 없고, 이 번호를 모르는 옛 앱은 모르는 옷으로 지나칠 뿐 줄을 지우지 않는다.
// - note.plain이 있으면 '등록하지 않은 옷', note.plain.prop까지 있으면 소품이다. 무지티만 뜻하는 곳(추천·소매·목선)은 plainNote·isPlain을, 둘 다인 곳은 basicNote·isBasic을 쓴다.
import {FRAME_COLORS, PROP_COLORS} from './wardrobe-color-model.mjs';
import {plainNote} from './wardrobe-plain-model.mjs';
import {dropCloth, setSlot, shownSlots} from './wardrobe-outfit-model.mjs';

const HEAD = 'ffffffff-7ee0-4000-8000-0000000', ID = /^ffffffff-7ee0-4000-8000-0000000([2-6])(\d{4})$/;
// spot = 몸의 자리(note-wardrobe-model.mjs accSpot과 같은 말). 한 자리에는 기본 소품 하나. mark = 사용자가 넣는 그림 파일 이름의 글자(PLAIN-C01-w.png). 번호는 저장된 코디에 남으므로 바꾸거나 다시 쓰지 않는다.
const KINDS = [[2, 'cap', '볼캡', 'head', 'C'], [3, 'beanie', '비니', 'head', 'B'], [4, 'round', '둥근 안경', 'face', 'R'], [5, 'square', '네모 안경', 'face', 'Q'], [6, 'muffler', '목도리', 'neck', 'N']].map(([no, prop, name, spot, mark]) => Object.freeze({no, prop, name, spot, mark, slot: spot === 'head' ? 'hat' : 'acc'}));
const kindOf = prop => KINDS.find(k => k.prop === prop), colorsOf = kind => (kind.spot === 'face' ? FRAME_COLORS : PROP_COLORS);
// 화면의 줄: 자리(모자·소품)마다 기본 소품 줄들. 줄 하나 = 몸의 자리 하나.
export const PROP_LINES = Object.freeze({hat: [{spot: 'head', label: '기본 모자'}], acc: [{spot: 'face', label: '기본 안경'}, {spot: 'neck', label: '기본 목도리'}]});
export const formsOf = spot => KINDS.filter(k => k.spot === spot);
export const propId = (no, prop) => `${HEAD}${kindOf(prop).no}${String(no).padStart(4, '0')}`;
const made = new Map();
// 번호 → 옷처럼 읽는 값(늘 같은 것). 모르는 번호면 null.
export function propNote(id) {
  const m = ID.exec(String(id || '').toLowerCase()), kind = m && KINDS.find(k => k.no === +m[1]), color = kind && colorsOf(kind).find(c => c.no === +m[2]); if (!color) return null;
  if (!made.has(m[0])) made.set(m[0], Object.freeze({id: m[0], kind: 'note', title: `${color.name} ${kind.name}`, props: null, metadata: null, attachments: null, plain: Object.freeze({no: color.no, name: color.name, css: color.css, prop: kind.prop, slot: kind.slot, spot: kind.spot, mark: kind.mark})}));
  return made.get(m[0]);
}
export const propNotes = prop => colorsOf(kindOf(prop)).map(c => propNote(propId(c.no, prop)));
// 등록하지 않은 옷 모두: 기본 무지티와 기본 소품.
export const basicNote = id => plainNote(id) || propNote(id), isBasic = id => !!basicNote(id);
// 지금 코디에서 그 자리의 기본 소품 모양(없으면 null)과, 모양만 바꾼 번호(색은 그대로).
export const formIn = (ids, spot) => ids.map(propNote).find(n => n?.plain.spot === spot)?.plain.prop || null;
export const withForm = (id, prop) => { const n = propNote(id); return n && n.plain.spot === kindOf(prop)?.spot ? propId(n.plain.no, prop) : id; };
// 모자·소품 줄에서 하나를 누름. 기본 소품은 다시 누르면 빠지고, 몸의 같은 자리에 있던 것(기본 소품, 기본 소품을 새로 고를 때는 등록한 것도)은 바뀐다. spotOf(옷 id) = 그 옷의 몸 자리.
export function tapProp(rows, slot, id, spotOf) {
  const mine = propNote(id), on = !!id && shownSlots(rows)[slot].includes(id); if (on && mine) return dropCloth(rows, id);
  if (!id || on || slot !== 'acc') return setSlot(rows, slot, id);
  const spot = spotOf(id); return setSlot(['face', 'neck'].includes(spot) ? rows.filter(r => r.layer !== 'acc' || spotOf(r.note_id) !== spot || !(mine || propNote(r.note_id))) : rows, slot, id);
}
// 시트 '코디' 탭의 모자·소품 칸에 적을 수 있는 이름 → 번호: '검정 볼캡', '회색 목도리'.
export const propCodes = codeKey => KINDS.flatMap(k => propNotes(k.prop).map(n => [codeKey(n.title), n.id]));
