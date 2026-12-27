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
// 지금 코디의 무지티 소매(없으면 null)와, 소매만 바꾼 번호.
export const sleeveOf = ids => ids.map(plainNote).find(Boolean)?.plain.sleeve || null;
export const withSleeve = (id, sleeve) => { const n = plainNote(id); return n ? plainId(n.plain.no, sleeve) : id; };
// 시트 '코디' 탭의 티셔츠 칸에 적을 수 있는 이름 → 번호: '흰색 무지티', '흰색 긴팔 무지티'. codeKey = 시트 옷 코드를 맞추는 규칙.
export const plainCodes = codeKey => SLEEVES.flatMap(s => plainNotes(s).flatMap(n => [`${n.plain.name} ${s} 무지티`, ...(s === HALF ? [`${n.plain.name} 무지티`] : [])].map(t => [codeKey(t), n.id])));
// 추천에 넣을 기본 무지티(wardrobe-weather-pick.mjs 옷 모양). 어디에나 어울리는 색만, 17도 아래는 긴팔.
const EASY = [1, 3, 5, 6];
export const plainPicks = sleeve => EASY.map(no => plainNote(plainId(no, sleeve))).map(plainPick);
export const plainPick = n => ({id: n.id, name: `${n.title} ${n.plain.sleeve}`, shape: 'tee', seasons: [], color: n.plain.name, thick: '', text: '', broken: false, favorite: false, worn: [], plain: true});

// ---------- 사용자가 넣은 무지티 그림(요청 5277번, 설계 docs/design/wardrobe-tee.md 3-1절) ----------
// 그림 폴더의 PLAIN 파일(wardrobe-worn-model.mjs wornFiles의 plain)을 옷 노트 한 벌의 metadata.wardrobe.plain = {on: {S01: {id, v}}, flat: {…}}에 적어 둔다
// (기준 몸 id가 옷 노트에 적히는 것과 같은 뜻 — 새 칸·새 표 없음, 그림을 주는 서버 함수가 '본인 노트에 적힌 파일인가'를 그대로 확인한다).
const FILE_ID = /^[A-Za-z0-9_-]{10,128}$/, MARK = /^[SLCBRQN]\d{2}$/; // 무지티 S·L과 기본 소품(wardrobe-prop-model.mjs의 mark)
const files = map => Object.fromEntries(Object.entries(map && typeof map === 'object' ? map : {}).filter(([k, f]) => MARK.test(k) && FILE_ID.test(f?.id)).map(([k, f]) => [k, {id: f.id, v: typeof f.v === 'string' ? f.v : ''}]));
export function plainArt(note) { const p = note?.metadata?.wardrobe?.plain; if (!p || typeof p !== 'object') return null; const out = {on: files(p.on), flat: files(p.flat)}; return Object.keys(out.on).length || Object.keys(out.flat).length ? out : null; }
// 그 그림들이 적힌 옷(여럿이면 늘 같은 하나). 없으면 null.
export const plainKeeper = notes => (notes || []).reduce((best, n) => (plainArt(n) && (!best || n.id < best.id) ? n : best), null);
// 이 무지티의 그림 파일: which = 'on'(입은 그림)·'flat'(펼친 그림) → {note: 적힌 옷 id, id, v} 또는 null(앱이 그린 그림을 쓴다).
export function plainFile(keeper, plain, which) { const f = keeper && plainArt(keeper)?.[which][`${plain.mark || (plain.sleeve === LONG ? 'L' : 'S')}${String(plain.no).padStart(2, '0')}`]; return f ? {note: keeper.id, ...f} : null; }
// 그림 폴더에서 읽은 것(want)을 적을 일: [{id(옷), plain(적을 값, null = 치움)}]. 옷 한 벌에만 두고, 이미 같으면 빈 목록. spare = 처음 적을 옷 id들.
export function plainJobs(notes, want, spare = []) {
  const text = p => JSON.stringify([p?.on, p?.flat].map(m => Object.entries(files(m)).map(([k, f]) => [k, f.id, f.v]).sort())), some = want && text(want) !== text(null) ? {on: files(want.on), flat: files(want.flat)} : null;
  const held = (notes || []).filter(n => n?.metadata?.wardrobe?.plain), to = some && (plainKeeper(held)?.id || [...spare].sort()[0]);
  return [...(to && text(held.find(n => n.id === to)?.metadata.wardrobe.plain) !== text(some) ? [{id: to, plain: some}] : []), ...held.filter(n => n.id !== to).map(n => ({id: n.id, plain: null}))];
}
// 이제 쓰지 않는 그림 [{id, v, which}](작은 사본을 치운다).
export const plainStale = (notes, want) => { const now = new Set(['on', 'flat'].flatMap(w => Object.values(files(want?.[w])).map(f => `${w} ${f.id} ${f.v}`))); return (notes || []).flatMap(n => ['on', 'flat'].flatMap(which => Object.values(plainArt(n)?.[which] || {}).filter(f => !now.has(`${which} ${f.id} ${f.v}`)).map(f => ({...f, which})))); };
