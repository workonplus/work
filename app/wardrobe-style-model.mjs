// 생활 › 옷장 [스타일](설계 docs/design/wardrobe-style.md, 승인 docs/design/approved/wardrobe-style.md)의 계산만. 화면·서버 없음(Node 시험이 돈다).
// 한 주 묶음은 서버가 만들어 그 주 월요일 줄에 둔다(app_home_day_picks.style): {v, tips, buys, reads}. 여기서는 모양이 틀린 줄을 버리고, 무엇을 보일지만 정한다.
import {partOfPly, shapeOf} from './note-wardrobe-model.mjs';

export const WEEKS_MAX = 12, FEW_CLOTHES = 4; // ‹ ›로 다시 보는 주 / 이보다 옷이 적으면 서버가 만들지 않는다(ai-assist STYLE_CLOTHES_MIN)
const DAY = /^\d{4}-\d{2}-\d{2}$/, DAY_MS = 864e5;
const list = v => (Array.isArray(v) ? v : []);
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const ids = v => [...new Set(list(v).filter(x => typeof x === 'string' && x))];

// 그 날이 든 주의 월요일(서버가 묶음을 두는 줄).
export function weekOf(day) {
  if (!DAY.test(String(day || ''))) return '';
  const at = Date.parse(`${day}T00:00:00Z`); return Number.isFinite(at) ? new Date(at - (new Date(at).getUTCDay() + 6) % 7 * DAY_MS).toISOString().slice(0, 10) : '';
}
// 바깥 글 주소: http(s)만.
export function linkOf(v) { try { const u = new URL(String(v || '')); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } }

const BUY_KEY = /^([a-z][a-z0-9_-]{0,39}):([a-z0-9_-]{1,20})$/i;
export const kindKeyOf = key => BUY_KEY.exec(key)?.[1] || '';
function tipOf(t) {
  const n = Number(t?.n), say = text(t?.say, 200), wear = ids(t?.wear);
  return Number.isInteger(n) && n > 0 && say && wear.length > 1 ? {n, say, wear, from: typeof t.from === 'string' ? t.from : '', how: list(t.how).map(h => ({part: text(h?.part, 20), text: text(h?.text, 300)})).filter(h => h.part && h.text),
    why: list(t.why).map(w => text(w?.text, 200)).filter(Boolean).slice(0, 3)} : null; // 고른 이유(서버가 자료와 견준 문장만). 옛 주에는 없다
}
function buyOf(b) {
  const key = BUY_KEY.test(String(b?.key || '')) ? b.key : '', kind = text(b?.kind, 30), low = Number(b?.low), high = Number(b?.high);
  if (!key || !kind) return null;
  const color = text(b.color, 20), name = [color, text(b.material, 20), kind].filter(Boolean).join(' ');
  return {key, kind, color, name, fit: text(b.fit, 20), why: text(b.why, 200), price: low > 0 && high >= low ? (low === high ? `${low}만 원` : `${low}만~${high}만 원`) : '', wear: ids(b.wear)};
}
function readOf(r) {
  const id = typeof r?.id === 'string' ? r.id : '', title = text(r?.title, 200), url = linkOf(r?.url);
  return id && title && url ? {id, title, url, publisher: text(r.publisher, 60), day: DAY.test(String(r.day || '')) ? r.day : '', line: text(r.line, 300)} : null;
}
const once = (rows, keyOf) => { const seen = new Set(); return rows.filter(r => r && !seen.has(keyOf(r)) && seen.add(keyOf(r))); };
// 저장된 묶음 → 화면이 쓰는 모양. 알아볼 줄이 하나도 없으면 null.
export function cleanStyle(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {tips: once(list(raw.tips).map(tipOf), t => t.n), buys: once(list(raw.buys).map(buyOf), b => b.key), reads: once(list(raw.reads).map(readOf), r => r.id)};
  return out.tips.length || out.buys.length || out.reads.length ? out : null;
}
// 표의 줄들 → 새 주부터 [{week, tips, buys, reads}].
export function weeksOf(rows) {
  return once(list(rows).map(r => { const week = weekOf(r?.day), style = week && week === r.day ? cleanStyle(r.style) : null; return style && {week, ...style}; }), w => w.week).sort((a, b) => b.week.localeCompare(a.week)).slice(0, WEEKS_MAX);
}

// ---------- 누른 것(공용 의견 표 app_ai_feedback, 곳 'wardrobe')의 열쇠 ----------
export const tipKey = (week, n) => `tip:${week}:${n}`, buyKey = key => `buy:${key}`;
export const HAVE = 'have', NO = 'skip';
// [이미 있음]은 그 종류·색을, [필요 없음]은 그 종류를 다시 보이지 않는다.
export const goneMark = (how, key) => (how === HAVE ? {key: `have:${key}`, value: 1} : {key: `skip:${kindKeyOf(key)}`, value: -1});
const isGone = (key, marks) => marks.has(goneMark(HAVE, key).key) || marks.has(goneMark(NO, key).key);

// ---------- 무엇을 보일지 ----------
// can(옷 id) = 지금 입을 수 있는 내 옷(지운 옷·지난 옷·잠긴 옷이 아님).
// 이렇게 입기는 글이 그 옷들을 그대로 말하므로, 한 벌이라도 없으면 보이지 않는다(옷을 되살리면 다시 보인다).
export const tipsShown = (week, can) => (week?.tips || []).filter(t => t.wear.every(can));
// 살 것은 [이미 있음]·[필요 없음]을 뺀 것. 함께 입을 옷은 지금 있는 것만.
export const buysShown = (week, marks, can) => (week?.buys || []).filter(b => !isGone(b.key, marks)).map(b => ({...b, wear: b.wear.filter(can)}));

// ---------- 바꿔 입어 보기 ----------
// 옷 하나(from)를 같은 자리의 다른 옷으로 한 벌씩 바꾼다. 윗옷(미드레이어·셔츠·티셔츠·맨투맨)은 한 자리로 보고, 겉옷·하의·신발·모자·소품은 저마다 한 자리.
// 옷 = {id, slot(코디 줄), part(겹의 갈래)}. 나머지 옷과 함께 입을 수 없는 옷(그 줄이 이미 찼거나 같은 갈래)은 뺀다 — 바꾼 옷 하나 말고는 아무것도 빠지지 않게.
const UPPER = ['knit', 'shirt', 'tee'], PAIRED = ['knit', 'tee'];
export const seatOf = slot => (UPPER.includes(slot) ? 'top' : slot);
export function swapsFor(wear, from, all) {
  const now = wear.find(c => c.id === from), rest = wear.filter(c => c.id !== from); if (!now) return [];
  const fits = c => { const same = rest.filter(r => r.slot === c.slot); return c.slot === 'acc' || !same.length || (PAIRED.includes(c.slot) && same.length === 1 && partOfPly(same[0].part) !== partOfPly(c.part)); };
  return all.filter(c => c.id === from || (seatOf(c.slot) === seatOf(now.slot) && !rest.some(r => r.id === c.id) && fits(c))).sort((a, b) => (b.id === from) - (a.id === from) || (b.slot === now.slot) - (a.slot === now.slot)); // 지금 입은 것이 맨 앞
}

// 살 것의 아이콘 모양: 종류 폴더 이름 판별(shapeOf)이 모르는 낱말(터틀넥·벨트 등)만 여기서.
export function buyShape(kind) { const s = shapeOf(kind); return s !== 'hanger' ? s : /블레이저|바람막이/.test(kind) ? 'outer' : /터틀|[가카]디건/.test(kind) ? 'top' : /슬랙스/.test(kind) ? 'bottom' : 'acc'; }
