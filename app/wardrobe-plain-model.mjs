// 옷장의 기본 무지티(요청 12/26, 설계 docs/design/wardrobe-tee.md) — 화면·네트워크 없는 계산 한 곳.
// 등록하지 않아도 색만 골라 코디에 넣는 티셔츠다. 옷 노트가 아니라 정해진 번호(옷 id 모양)로 코디 줄(metadata.wardrobe.outfit)에 그대로 적힌다:
//   ffffffff-7ee0-4000-8000-0000000<소매 0 반팔·1 긴팔><색 번호 네 자리>
// - 새 칸·새 표가 없다. 이 번호를 모르는 옛 앱도 줄을 지우지 않고(모르는 옷으로 지나침) 다른 자리를 고쳐 저장해도 남는다.
// - 옷 목록(S.notes)에는 없으므로 옷 수·관리법·지난 옷·시트에 나오지 않는다. 코디를 그리는 곳만 plainNote로 옷처럼 읽는다.
import {PLAIN_COLORS} from './wardrobe-color-model.mjs';

export const HALF = '반팔', LONG = '긴팔', SLEEVES = Object.freeze([HALF, LONG]);
const HEAD = 'ffffffff-7ee0-4000-8000-0000000', ID = /^ffffffff-7ee0-4000-8000-0000000([01])(\d{4})$/;
export const plainId = (no, sleeve = HALF) => `${HEAD}${sleeve === LONG ? 1 : 0}${String(no).padStart(4, '0')}`;
export const isPlain = id => ID.test(String(id || ''));
const made = new Map();
// 번호 → 옷처럼 읽는 값(늘 같은 것). 모르는 번호면 null. 옷 노트가 아니므로 저장·메뉴·열기에는 쓰지 않는다.
export function plainNote(id) {
  const m = ID.exec(String(id || '').toLowerCase()), color = m && PLAIN_COLORS.find(c => c.no === +m[2]); if (!color) return null;
  if (!made.has(m[0])) { const sleeve = SLEEVES[+m[1]]; made.set(m[0], Object.freeze({id: m[0], kind: 'note', title: `${color.name} 무지티`, props: null, metadata: null, attachments: null, plain: Object.freeze({no: color.no, name: color.name, css: color.css, sleeve})})); }
  return made.get(m[0]);
}
export const plainNotes = sleeve => PLAIN_COLORS.map(c => plainNote(plainId(c.no, sleeve)));
// 한 자리에서 옷 하나를 누른 뒤 그 자리에 둘 옷: 고른 기본 무지티를 다시 누르면 뺀다.
export const tapPlain = (now, id) => (isPlain(id) && now.includes(id) ? null : id);
// 지금 코디의 무지티 소매(없으면 null)와, 소매만 바꾼 번호.
export const sleeveOf = ids => ids.map(plainNote).find(Boolean)?.plain.sleeve || null;
export const withSleeve = (id, sleeve) => { const n = plainNote(id); return n ? plainId(n.plain.no, sleeve) : id; };
// 시트 '코디' 탭의 티셔츠 칸에 적을 수 있는 이름 → 번호: '흰색 무지티', '흰색 긴팔 무지티'. codeKey = 시트 옷 코드를 맞추는 규칙.
export const plainCodes = codeKey => SLEEVES.flatMap(s => plainNotes(s).flatMap(n => [`${n.plain.name} ${s} 무지티`, ...(s === HALF ? [`${n.plain.name} 무지티`] : [])].map(t => [codeKey(t), n.id])));
// 추천에 넣을 기본 무지티(wardrobe-weather-pick.mjs 옷 모양). 어디에나 어울리는 색만, 17도 아래는 긴팔.
const EASY = [1, 3, 5, 6];
export const plainPicks = sleeve => EASY.map(no => plainNote(plainId(no, sleeve))).map(plainPick);
export const plainPick = n => ({id: n.id, name: `${n.title} ${n.plain.sleeve}`, shape: 'tee', seasons: [], color: n.plain.name, thick: '', text: '', broken: false, favorite: false, worn: [], plain: true});
