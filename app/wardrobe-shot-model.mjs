// 옷장 '입은 옷' 기록(요청 5186번, 설계 docs/design/wardrobe-shot.md) — 화면·네트워크 없는 계산 한 곳.
// 기록 하나 = '옷장/코디' 폴더의 노트 하나: metadata.wardrobe = {shot: true, worn: [그날], outfit(정한 옷), guess(사진에서 읽었지만 아직 정하지 않은 옷), lay}, 사진 = 그 노트의 첨부.
// 코디 노트와 같은 저장 모양이라 그림·입은 날·휴지통이 그대로 되고, '내 코디' 목록과 코디 추천에는 나오지 않는다(note-wardrobe-model.mjs isShot).
import {TOPS, clothLayer, colorCss, isShot, partOfPly, wornDays} from './note-wardrobe-model.mjs';
import {ACC_MAX, PAIRS, SLOT_NAMES, outfitOf, sameLook, setSlot, shownSlots, wornBy} from './wardrobe-outfit-model.mjs';
import {cleanWorn} from './worn-days.mjs';

export {isShot};
export const PHOTOS_MAX = 4, CLOTHES_MAX = 300, ALIKE_MAX = 4, GUESS_MAX = 14, TEXT_MAX = 80, NAME_MAX = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, FILE = /^[\w-]{1,120}$/;
const most = slot => (slot === 'acc' ? ACC_MAX : PAIRS.includes(slot) ? 2 : 1);
const isSlot = s => typeof s === 'string' && Object.hasOwn(SLOT_NAMES, s);
const cut = (v, max) => (typeof v === 'string' ? [...v.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('') : '');

export const shotDay = note => (isShot(note) ? wornDays(note)[0] || null : null);
export const shotTitle = day => `${+day.slice(5, 7)}월 ${+day.slice(8, 10)}일 입은 옷`;
export const isShotTitle = title => /^\d{1,2}월 \d{1,2}일 입은 옷$/.test(String(title || ''));

// 고른 사진들 → 날마다 기록 하나(사진 PHOTOS_MAX장까지, 넘으면 기록을 더 만든다). 늦은 날 먼저. list = [{file, day}].
export function groupShots(list) {
  const days = new Map(); for (const x of list) days.set(x.day, [...(days.get(x.day) || []), x.file]);
  return [...days].sort(([a], [b]) => b.localeCompare(a)).flatMap(([day, files]) => Array.from({length: Math.ceil(files.length / PHOTOS_MAX)}, (_, i) => ({day, files: files.slice(i * PHOTOS_MAX, (i + 1) * PHOTOS_MAX)})));
}

// ---------- 사진 읽기에 보내는 내 옷 목록과 돌아온 답 ----------
// clothes = [{id, slot, color, name, info}](지금 옷만). 번호 = 차례 + 1. 옷 id는 보내지 않는다.
export function clothesList(clothes) {
  const list = clothes.filter(c => isSlot(c.slot)).slice(0, CLOTHES_MAX);
  return {ids: list.map(c => c.id), send: list.map(c => ({slot: c.slot, color: cut(c.color, 12), text: cut([c.name, c.info].filter(Boolean).join(' · '), TEXT_MAX)}))};
}
const boxOf = b => (Array.isArray(b) && b.length === 4 && b.every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1) && b[2] > 0 && b[3] > 0 && b[0] + b[2] <= 1.001 && b[1] + b[3] <= 1.001 ? b : null);
// 서버 답 → 저장할 모양. 번호는 보낸 목록 안의 것인지 앱에서도 다시 본다(서버도 봄). files = 보낸 사진의 첨부 id 차례대로.
export function guessFrom(items, ids, files) {
  const at = n => (Number.isInteger(n) && n >= 1 && n <= ids.length ? ids[n - 1] : null);
  return cleanGuess((Array.isArray(items) ? items : []).map(i => (i && typeof i === 'object' ? {slot: i.slot, name: i.name, color: i.color, look: [i.pattern, i.neck].filter(v => v && v !== '해당 없음').join(' · '), box: i.box, file: files[i.photo - 1] || null, id: at(i.no), alike: (Array.isArray(i.alike) ? i.alike : []).map(at).filter(Boolean)} : null)));
}
// 서버에 있는 값도 믿지 않고 모양을 맞춘다. 한 자리에 하나(겹쳐 입는 두 자리는 두 벌까지, 소품은 넷까지).
export function cleanGuess(list) {
  const out = [];
  for (const g of Array.isArray(list) ? list : []) {
    if (!g || typeof g !== 'object' || !isSlot(g.slot) || out.length >= GUESS_MAX || out.filter(x => x.slot === g.slot).length >= most(g.slot)) continue;
    const id = UUID.test(g.id) ? g.id.toLowerCase() : null, file = FILE.test(g.file) ? g.file : null, box = file ? boxOf(g.box) : null;
    out.push({slot: g.slot, name: cut(g.name, NAME_MAX), color: colorCss(g.color) ? cut(g.color, 12) : '', look: cut(g.look, 30), ...(box ? {box, file} : {}), id, alike: id ? [] : [...new Set((Array.isArray(g.alike) ? g.alike : []).filter(x => UUID.test(x)).map(x => x.toLowerCase()))].slice(0, ALIKE_MAX)});
  }
  return out;
}
export const guessOf = note => cleanGuess(note?.metadata?.wardrobe?.guess);

// ---------- 정하기 전 모양 ----------
const roomFor = (now, slot, part, partOf) => PAIRS.includes(slot) && now.length < 2 && now.every(id => partOfPly(partOf(id)) !== partOfPly(part)); // 겹쳐 입는 자리에 이 갈래가 들어갈 틈이 있나
const guessPart = g => clothLayer('상의', g.name || '', g.slot).part; // 사진에서 읽은 이름의 갈래
// 정한 옷(rows) 위에 '바로 그 옷'으로 읽힌 것만 미리 얹는다. slotOf(옷 id) = 그 옷의 지금 자리(없는 옷이면 null). touched = 사람이 손댄 자리(덮지 않음).
// 겹쳐 입는 자리(partOf를 주면)는 갈래가 다른 옷이면 한 벌 더 얹는다.
export function withSure(rows, guess, slotOf, touched = new Set(), partOf = null) {
  let out = rows;
  for (const g of guess) {
    const slot = g.id && slotOf(g.id); if (!slot || touched.has(slot)) continue;
    const now = shownSlots(out)[slot]; if (slot === 'acc' ? !now.includes(g.id) : !now.length || (partOf && roomFor(now, slot, partOf(g.id), partOf))) out = setSlot(out, slot, g.id, partOf);
  }
  return out;
}
// 아직 사람이 골라야 하는 자리: 사진에서 읽었는데 그 자리에 옷이 없고 손대지 않은 곳. 윗옷은 종류를 달리 읽었을 수 있어, 고른 옷 id가 놓였으면 끝난 것이다.
export function openGuess(rows, guess, touched = new Set(), partOf = null) {
  const now = shownSlots(rows), on = new Set(Object.values(now).flat());
  return guess.filter(g => !touched.has(g.slot) && ![g.id, ...g.alike].some(id => on.has(id)) && (g.slot === 'acc' || !now[g.slot].length || (partOf && roomFor(now[g.slot], g.slot, guessPart(g), partOf))));
}
// 그 자리 줄의 맨 앞에 둘 옷: 읽힌 옷과 비슷한 옷(차례대로).
export const firstIn = (guess, slot) => [...new Set(guess.filter(g => g.slot === slot).flatMap(g => [g.id, ...g.alike]).filter(Boolean))];
// 새 옷 이름: 읽은 이름, 없으면 색 + 종류. 종류 폴더가 '상의' 하나여도 이름 낱말로 자리가 정해지므로 그 자리의 낱말을 꼭 담는다.
export const newName = (g, slot) => g?.name || [g?.color, slot === 'tee' ? '티셔츠' : SLOT_NAMES[slot]].filter(Boolean).join(' ');

// ---------- 입은 날을 옷에도 ----------
// 기록 하나가 옷들에 적어 둔 날과 적어야 할 날의 차이 [{id, day, on}]. 기록이 원본이라, 저장 도중 멈췄어도 다음에 열 때 같은 계산으로 맞춘다.
// gone = 이 기록을 지우는 중(모두 뺀다). 사람이 옷에 직접 적은 날은 건드리지 않는다(putWorn).
export function wornGaps(shot, clothes, {gone = false} = {}) {
  const day = gone ? null : shotDay(shot), want = new Set(day ? outfitOf(shot).filter(r => !r.hidden).map(r => r.note_id) : []), out = [];
  for (const c of clothes) {
    const w = c.metadata?.wardrobe, id = c.id.toLowerCase(), days = Object.keys(w?.worn_by || {});
    for (const d of days) if (wornBy(w, d).includes(shot.id) && !(d === day && want.has(id))) out.push({id: c.id, day: d, on: false});
    if (!want.has(id) || wornBy(w, day).includes(shot.id)) continue;
    const old = wornDays(c); if (old.includes(day) && !wornBy(w, day).length) continue; // 사람이 직접 적은 날
    if (cleanWorn([...old, day]).includes(day)) out.push({id: c.id, day, on: true}); // 365개를 넘겨 밀려난 옛날은 다시 적지 않는다
  }
  return out;
}

// ---------- 달력 ----------
// 날 → 그날 입은 것들(기록 먼저, 만든 차례). outfits = 코디·기록 노트. 기록과 똑같은 옷의 코디는 한 번만 보인다.
export function wornByDay(outfits) {
  const days = new Map(), put = (day, note) => days.set(day, [...(days.get(day) || []), note]), made = (a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || (a.id < b.id ? -1 : 1);
  for (const n of outfits.filter(isShot).sort(made)) { const day = shotDay(n); if (day) put(day, n); }
  for (const n of outfits.filter(n => !isShot(n)).sort(made)) for (const day of wornDays(n)) if (!(days.get(day) || []).some(s => isShot(s) && outfitOf(n).length && sameLook(outfitOf(s), outfitOf(n)))) put(day, n);
  return days;
}

// 사진에서 그 옷만 잘라 낼 네모(그림 칸 단위). 둘레를 조금 넓히되 위로는 넓히지 않는다(윗옷 위는 얼굴).
export function cropRect(box, width, height, pad = .03) {
  const [x, y, w, h] = box, x0 = Math.max(0, Math.floor((x - pad) * width)), y0 = Math.max(0, Math.floor(y * height));
  return {x: x0, y: y0, w: Math.max(1, Math.min(width, Math.ceil((x + w + pad) * width)) - x0), h: Math.max(1, Math.min(height, Math.ceil((y + h + pad) * height)) - y0)};
}
// 새 티셔츠를 넣을 종류: 이름이 긴팔이면 긴팔 티셔츠, 아니면 반팔(소매를 말하지 않는 '티셔츠' 폴더도 된다). 종류로 정해 두면 이름에 티셔츠라는 말이 없어도 티셔츠 줄이다.
export function teeKind(kinds, name) { const long = /긴팔|긴소매/.test(name), ok = k => /티셔츠|반팔|긴팔/.test(k.name) && !(long ? /반팔/ : /긴팔/).test(k.name); return kinds.find(ok) || null; }
// 새 옷을 넣을 종류: 그 자리가 되는 첫 종류. kinds = kindChoices, slotOfKind(종류 이름) = 그 이름만으로 정해지는 자리.
export const kindForSlot = (kinds, slot, slotOfKind) => kinds.find(k => slotOfKind(k.name) === slot) || (TOPS.includes(slot) && kinds.find(k => TOPS.includes(slotOfKind(k.name)))) || kinds[0];
