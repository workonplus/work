// HAB-식사음주(요청 4184, 설계 docs/design/repeat-tracks.md 2-2·5-3·5-4·12·13절): 식사·음주 숫자·글자 계산 한 곳(순수 함수, DOM·서버 없음).
// 기록 줄 data 모양은 서버 검사 private.app_repeat_data_ok(migration 20261220090000)와 같다:
//   meal  = {slot:'breakfast'|'lunch'|'dinner'|'snack'|'day'(하루치를 한 번에), items:[{name 1~40, amount? ≤20, kcal? 0~5000, carb_g?·protein_g?·fat_g? 0~1000, ref? 1~30}]} 15줄까지
//           양은 이름에 쓴다('맥주 2병') — amount 칸은 새로 저장할 때 늘 '1인분' 하나. 옛 줄의 다른 양은 foodLabel이 이름 뒤에 붙여 보인다.
//   drink = {items:[{type:'beer'|'soju'|'wine'|'makgeolli'|'other', unit:'glass'|'bottle'|'can', n 0.5~50(0.5 단위)}]} 1~6줄
// 숫자는 화면이 기록 줄에서 계산한다(합계·주간). 목표·연속·경고는 두지 않는다(음주는 합계만).
import {addDays, weekStartOf, MEAL_GOAL_KEYS, MEAL_GOAL_NAMES} from './repeat-model.mjs';

export const SLOTS = Object.freeze([
  Object.freeze({id: 'breakfast', name: '아침'}), Object.freeze({id: 'lunch', name: '점심'}),
  Object.freeze({id: 'dinner', name: '저녁'}), Object.freeze({id: 'snack', name: '간식'}),
  Object.freeze({id: 'day', name: '하루'}), // MEALDAY(요청 4184): 나중에 몰아 적을 때 하루치를 한 번에
]);
export const DAY_SLOT = 'day';
export const ONE = '1인분'; // 새로 저장하는 amount 값 하나(화면에는 보이지 않는다)
export const MEAL_PHOTOS_MAX = 4; // 한 번에 보낼 사진 장수(서버 meal-photo.ts MEAL_IMAGES_MAX와 같다)
export const MEAL_ITEMS_MAX = 15, FOOD_NAME_MAX = 40, AMOUNT_MAX = 20;
export const DRINK_TYPES = Object.freeze([
  Object.freeze({id: 'beer', name: '맥주'}), Object.freeze({id: 'soju', name: '소주'}), Object.freeze({id: 'wine', name: '와인'}),
  Object.freeze({id: 'makgeolli', name: '막걸리'}), Object.freeze({id: 'other', name: '기타'}),
]);
export const DRINK_UNITS = Object.freeze([Object.freeze({id: 'glass', name: '잔'}), Object.freeze({id: 'bottle', name: '병'}), Object.freeze({id: 'can', name: '캔'})]);
export const DRINK_ITEMS_MAX = 6, DRINK_N_MAX = 50;

// 끼니는 지금 시각으로 미리 고른다: 11시 전 아침 · 16시 전 점심 · 21시 전 저녁 · 그 밖 간식.
export const slotByHour = h => (h < 4 ? 'snack' : h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'snack');
export const slotName = id => SLOTS.find(s => s.id === id)?.name || '';

// 그날 처음 보일 끼니: 오늘은 시각, 지난 날은 이미 적은 끼니(가장 나중에 적은 줄), 없으면 '하루'.
export function firstSlot(day, today, hour, dayEntries = []) {
  if (day >= today) return slotByHour(hour);
  const last = [...dayEntries].filter(e => slotName(e?.data?.slot)).sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''))).at(-1);
  return last ? last.data.slot : DAY_SLOT;
}
// '하루'와 끼니가 한날 함께 있으면 겹쳐 셀 수 있다: slot에 처음 음식 줄을 넣을 때 이미 있는 반대쪽 기록 줄들(없으면 []).
// 이쪽(하루 또는 끼니)에 음식 줄이 이미 있으면 앞서 '더하기'로 정한 날이라 다시 묻지 않는다. skip = 옮기는 줄 자신.
export function slotClash(dayEntries, slot, skip = '') {
  const list = (dayEntries || []).filter(e => e.id !== skip && e.data?.items?.length), same = e => (e.data.slot === DAY_SLOT) === (slot === DAY_SLOT);
  return list.some(same) ? [] : list.filter(e => !same(e));
}
// 기록 줄들의 끼니 이름(끼니 차례대로): '아침·점심'.
export const slotNames = entries => SLOTS.filter(s => entries.some(e => e.data?.slot === s.id)).map(s => s.name).join('·');
// 합계 줄 머리: 오늘이면 '오늘', 다른 날이면 '12월 19일'.
export const dayHead = (day, today) => (day === today ? '오늘' : `${+day.slice(5, 7)}월 ${+day.slice(8)}일`);

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const r1 = n => Math.round(n * 10) / 10;
export const fmtInt = n => Math.round(Number(n) || 0).toLocaleString('ko-KR');
export const fmtG = n => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('ko-KR', {maximumFractionDigits: 1});

// 음식 이름: 제어 문자 빼고 빈칸 맞춤, 40자.
export const foodName = v => [...String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, FOOD_NAME_MAX).join('');

// ---- 양은 이름에(요청 4184, 사용자 결정 12/20) ----
// 이름 끝의 '숫자 + 단위'를 읽는다: '맥주 2병' → {base:'맥주', n:2, unit:'병'}, '김밥 한 줄 반' → 1.5줄, '밥 200g'. 없거나 한 이름에 양이 둘 이상이면 null.
const KO_N = new Map([['반', 0.5], ['한', 1], ['두', 2], ['세', 3], ['네', 4], ['다섯', 5], ['여섯', 6], ['일곱', 7], ['여덟', 8], ['아홉', 9], ['열', 10]]);
const UNITS = '인분|그릇|공기|접시|대접|사발|병|캔|잔|컵|조각|개|알|장|줄|마리|봉지|봉|토막|판|모|쪽|입|꼬치|통|팩|스푼|숟가락|숟갈|큰술|작은술|덩어리|덩이|묶음|세트|상자|송이|그램|리터|kg|g|ml|cc|l';
const KO = [...KO_N.keys()].join('|');
const QTY = new RegExp(`^(.+?)\\s*\\(?(?:(\\d[\\d,]*(?:\\.\\d+)?)?\\s*(½)?|(?<=[\\s(])(${KO}))\\s*(${UNITS})(\\s*반)?\\)?$`, 'i');
const HINT = new RegExp(`\\d|½|(?:^|[\\s(])(?:${KO})\\s*(?:${UNITS})(?:[\\s)]|$)`, 'i');
export function nameQty(name) {
  const m = QTY.exec(foodName(name));
  if (!m || (!m[2] && !m[3] && !m[4])) return null;
  const base = m[1].trim(), n = (m[4] ? KO_N.get(m[4]) : Number((m[2] || '0').replace(/,/g, '')) + (m[3] ? 0.5 : 0)) + (m[6] ? 0.5 : 0);
  return base && n > 0 && n <= 5000 && !HINT.test(base) ? {base, n, unit: m[5].toLowerCase()} : null;
}
// 서버 AI(meal_photo 글 입력)에 보낼 이름·양. 양을 못 나눈 이름에 숫자가 있으면 이름째 보내고 '이름에 적힌 만큼'으로 묻는다(1인분이라고 하지 않는다).
export function mealAsk(name) {
  const q = nameQty(name);
  return q ? {name: q.base, amount: `${q.n}${q.unit}`} : {name, amount: HINT.test(name) ? '이름에 적힌 만큼' : ONE};
}
// 참고 표로 셀 수 있는 양인가: 양이 없음(1인분)·인분·무게(g·ml)만. 병·줄·개 같은 단위는 무게를 몰라 서버 AI가 센다.
const GRAMS = new Map([['g', 1], ['그램', 1], ['ml', 1], ['cc', 1], ['kg', 1000], ['l', 1000], ['리터', 1000]]);
export const tableQty = q => !q || q.unit === '인분' || GRAMS.has(q.unit);
// 참고 표 한 줄 + 양(nameQty, 없으면 1인분) → 기록 줄 한 칸(숫자는 그때 값을 복사, ref는 식품코드만).
export function itemFromRef(ref, name = ref.name, q = null) {
  const base = Number(ref.base_g) || 100, grams = q && GRAMS.has(q.unit) ? q.n * GRAMS.get(q.unit) : (Number(ref.serving_g) || base) * (q ? q.n : 1), k = grams / base;
  return {name: foodName(name), amount: ONE, kcal: Math.min(5000, Math.round(num(+ref.kcal) * k)), carb_g: Math.min(1000, r1(num(+ref.carb_g) * k)),
    protein_g: Math.min(1000, r1(num(+ref.protein_g) * k)), fat_g: Math.min(1000, r1(num(+ref.fat_g) * k)), ref: String(ref.code)};
}
// 보이는 이름: 1인분이 아닌 양(옛 줄·AI·붙여 넣은 표)은 이름 뒤에 붙인다. 이름이 이미 그 양으로 끝나면 그대로. 40자를 넘으면 이름 쪽을 줄여 양을 남긴다.
export function foodLabel(item) {
  const name = foodName(item?.name), amount = foodName(item?.amount), tight = v => v.replace(/\s+/g, '').toLowerCase();
  if (!name || !amount || /^(?:1(?:\.0)?|한)\s*(?:인분)?$/.test(amount) || tight(name).endsWith(tight(amount))) return name;
  return `${[...name].slice(0, FOOD_NAME_MAX - [...amount].length - 1).join('').trim()} ${amount}`;
}
// 저장할 모양: 양을 이름으로 합치고 amount는 한 값(숫자는 그대로 — 이미 그 양의 숫자다).
export const mergeAmount = item => ({...item, name: foodLabel(item), amount: ONE});
// 서버 AI 답(이미 서버가 검사함)을 한 번 더 기록 줄 모양으로 거른다 — 맞지 않는 줄은 버림.
export function cleanItems(items) {
  const ok = (v, hi) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= hi;
  return (Array.isArray(items) ? items : []).slice(0, MEAL_ITEMS_MAX).map(it => {
    const name = foodName(it?.name), amount = typeof it?.amount === 'string' ? [...it.amount.trim()].slice(0, AMOUNT_MAX).join('') : '';
    if (!name || !ok(it?.kcal, 5000) || !ok(it?.carb_g, 1000) || !ok(it?.protein_g, 1000) || !ok(it?.fat_g, 1000)) return null;
    const out = {name: foodLabel({name, amount}), amount: ONE, kcal: Math.round(it.kcal), carb_g: r1(it.carb_g), protein_g: r1(it.protein_g), fat_g: r1(it.fat_g)};
    if (typeof it.ref === 'string' && /^[A-Za-z0-9_-]{1,30}$/.test(it.ref)) out.ref = it.ref;
    return out;
  }).filter(Boolean);
}
// 같은 음식 이름(빈칸·대소문자 무시)이 겹치면 첫 줄만(사진 여러 장에서 같은 음식이 여러 번 나온 경우 — 서버도 같은 규칙으로 한 번 거른다).
export function dedupeItems(items) {
  const seen = new Set();
  return (items || []).filter(it => { const k = foodName(it.name).replace(/\s+/g, '').toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}
// 끼니 하나(그날 그 끼니 줄들) 합계 글자: '점심 600kcal · 탄 …'. 줄이 없으면 0.
export const slotTotalText = (slot, entries) => `${slotName(slot)} ${totalText(mealTotals(entries.filter(e => e?.data?.slot === slot)))}`;
// 칸 하나 고치기: 숫자 칸은 범위 안 숫자(빈칸 = 0), 이름은 1~40자(비우면 그대로 둠). 고친 줄은 옛 양을 이름으로 합친다.
export function editItem(item, key, raw) {
  if (key === 'name') { const n = foodName(raw); return n ? {...item, name: n, amount: ONE} : item; }
  const hi = key === 'kcal' ? 5000 : 1000, v = Number(String(raw ?? '').replace(',', '.'));
  const val = !String(raw ?? '').trim() ? 0 : Number.isFinite(v) ? Math.min(hi, Math.max(0, key === 'kcal' ? Math.round(v) : r1(v))) : item[key] ?? 0;
  return {...mergeAmount(item), [key]: val};
}

// 하루(또는 줄 묶음) 합계.
export function mealTotals(entries) {
  const t = {kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0};
  for (const e of entries) for (const it of e?.data?.items || []) for (const k of Object.keys(t)) t[k] += num(it[k]);
  return t;
}
export const totalText = t => `${fmtInt(t.kcal)}kcal · 탄 ${fmtG(t.carb_g)} · 단 ${fmtG(t.protein_g)} · 지 ${fmtG(t.fat_g)}g`;
export const itemMacroText = it => `탄 ${fmtG(it.carb_g)} · 단 ${fmtG(it.protein_g)} · 지 ${fmtG(it.fat_g)}g`;
// ---- MEALPHOTO(요청 4344) 하루 목표 대비: 홈 칸 '오늘' 줄·시트 주간 줄이 함께 쓰는 계산 한 곳. 성과 = 목표 대비 %(4314 결정). ----
// goal = repeat-model.mjs mealGoalOf(track)(없으면 null). 칸마다 {key, name, cur, goal(없으면 null), pct(목표 대비 %, 없으면 null), over(넘김)}.
export function goalProgress(totals, goal) {
  return MEAL_GOAL_KEYS.map(key => {
    const cur = num(totals?.[key]), g = Number(goal?.[key]) > 0 ? Number(goal[key]) : null;
    return {key, name: MEAL_GOAL_NAMES[key], cur, goal: g, pct: g ? Math.round((cur / g) * 100) : null, over: !!g && cur > g};
  });
}
export const hasGoal = goal => !!goal && MEAL_GOAL_KEYS.some(k => Number(goal[k]) > 0);
// 칸 하나 글자: 'kcal 1,799 / 2,000'(목표 있음) · 'kcal 1,799'(없음) · '탄 199/250' · '탄 199g'.
export function goalPartText(p) {
  if (p.key === 'kcal') return p.goal ? `kcal ${fmtInt(p.cur)} / ${fmtInt(p.goal)}` : `kcal ${fmtInt(p.cur)}`;
  return p.goal ? `${p.name} ${fmtG(p.cur)}/${fmtG(p.goal)}` : `${p.name} ${fmtG(p.cur)}g`;
}
// 하루 합계 줄 글자(head = dayHead): 목표가 없으면 '오늘 1,850kcal · 탄 … g', 있으면 '오늘 kcal 1,799 / 2,000 · 탄 199/250 · …'.
export function dayGoalText(totals, goal, head = '오늘') {
  if (!hasGoal(goal)) return `${head} ${totalText(totals)}`;
  return `${head} ${goalProgress(totals, goal).map(goalPartText).join(' · ')}`;
}
// 막대 폭(%) — 0~100으로 자른다(넘으면 가득 + 넘김 표시).
export const goalBar = pct => Math.max(0, Math.min(100, Number(pct) || 0));

// ---- MEALPHOTO 사진 가리키기: 기록 줄 photo 칸(서버 검사 private.app_repeat_photo_ok와 같은 모양) ----
// 'ph' = 폰 사진첩 번호(폰 앱에서만 그림), 'att' = 일기 첨부 '<노트 id>:<파일 id>', 'gd' = 내 사진 목록 사진(이번 화면은 그리지 않음).
export const MEAL_PHOTO_REFS_MAX = 4;
const PHONE_ID = /^\d{1,18}$/, REF_ID = /^[^\s\u0000-\u001f\u007f]{1,300}$/;
export function photoRefs(photo) {
  const list = Array.isArray(photo) ? photo : photo && typeof photo === 'object' ? [photo] : [];
  return list.filter(r => r && typeof r === 'object' && typeof r.id === 'string'
    && ((r.src === 'ph' && PHONE_ID.test(r.id)) || ((r.src === 'att' || r.src === 'gd') && REF_ID.test(r.id)))).slice(0, MEAL_PHOTO_REFS_MAX).map(r => ({src: r.src, id: r.id}));
}
// 일기 첨부 열쇠 나누기: '<노트 id>:<파일 id>' → {note, file} (틀리면 null).
export function attRef(id) {
  const m = /^([0-9a-f-]{36}):([A-Za-z0-9_-]{1,255})$/i.exec(String(id || ''));
  return m ? {note: m[1], file: m[2]} : null;
}
export const attId = (noteId, fileId) => `${noteId}:${fileId}`;
// 저장할 값: 고른 순서대로(빈 칸 빼고) 1~4개, 없으면 null.
export function photoValue(refs) {
  const list = photoRefs(refs);
  return list.length ? list : null;
}

// MEALFIX4: 사진 한 장 빼기 — i번째 가리키기만 지운 새 값(다 빠지면 null). 폰 원본·일기 첨부 파일은 건드리지 않는다(번호만 지움).
export function photoWithout(photo, i) {
  return photoValue(photoRefs(photo).filter((_, k) => k !== i));
}

// 이번 주 식사: 기록한 날 수와 하루 평균 kcal.
export function weekMeal(entries, today) {
  const from = weekStartOf(today), to = addDays(from, 6), days = new Map();
  for (const e of entries) if (e.day >= from && e.day <= to) days.set(e.day, (days.get(e.day) || 0) + mealTotals([e]).kcal);
  const total = [...days.values()].reduce((a, b) => a + b, 0);
  return {days: days.size, avg: days.size ? Math.round(total / days.size) : 0};
}
// 시트 주간 줄: '이번 주 3일 기록 · 하루 평균 1,850kcal'(+ kcal 목표가 있으면 ' · 목표 대비 93%'). 계산은 goalProgress 한 곳.
export function weekMealText(w, goal) {
  if (!w.days) return '이번 주 없음';
  const base = `이번 주 ${w.days}일 기록 · 하루 평균 ${fmtInt(w.avg)}kcal`;
  const k = goalProgress({kcal: w.avg}, goal)[0];
  return k.goal ? `${base} · 목표 대비 ${k.pct}%` : base;
}

// ---- 음주 ----
export const fmtCount = n => { const w = Math.floor(n), h = n - w >= 0.5; return w ? `${w}${h ? '½' : ''}` : h ? '½' : '0'; };
export const drinkTypeName = id => DRINK_TYPES.find(t => t.id === id)?.name || '기타';
export const drinkUnitName = id => DRINK_UNITS.find(u => u.id === id)?.name || '잔';
export const drinkItemText = it => `${drinkTypeName(it.type)} ${fmtCount(it.n)}${drinkUnitName(it.unit)}`;
export const drinkText = items => (items || []).map(drinkItemText).join(' · ');
// 지난번 종류·단위: 가장 최근 줄의 마지막으로 더한 칸. 기록이 없으면 null(처음 한 번은 종류 칩을 연다).
export function lastDrink(entries) {
  const e = [...entries].filter(x => x.data?.items?.length).sort((a, b) => ((b.updated_at || b.created_at || '') + b.day).localeCompare((a.updated_at || a.created_at || '') + a.day))[0];
  const it = e?.data?.items?.at(-1);
  return it ? {type: it.type, unit: it.unit} : null;
}
// 그 종류의 지난번 단위(없으면 소주 = 병, 그 밖 = 잔).
export function unitFor(entries, type) {
  for (const e of [...entries].sort((a, b) => (b.day + (b.created_at || '')).localeCompare(a.day + (a.created_at || '')))) {
    const it = [...(e.data?.items || [])].reverse().find(x => x.type === type);
    if (it) return it.unit;
  }
  return type === 'soju' ? 'bottle' : 'glass';
}
// n잔 더하기(같은 종류·단위 줄에 합침, 맨 뒤로 옮겨 '지난번'이 되게). 줄이 6개 넘거나 50 넘으면 그대로(null).
export function drinkAdd(items, type, unit, n = 1) {
  const list = (items || []).map(x => ({...x})), i = list.findIndex(x => x.type === type && x.unit === unit);
  if (i >= 0) {
    const cur = list.splice(i, 1)[0], next = cur.n + n;
    if (next > DRINK_N_MAX) return null;
    if (next < 0.5) return list;
    return [...list, {...cur, n: next}];
  }
  if (n < 0.5) return list;
  if (list.length >= DRINK_ITEMS_MAX) return null;
  return [...list, {type, unit, n}];
}
// i번째 줄의 단위를 바꾼다(요청 issue 4344): 같은 종류·단위 줄이 이미 있으면 합치고(맨 뒤로 옮겨 '지난번'이 되게), 합이 50을 넘으면 null.
export function drinkRetag(items, i, unit) {
  const list = (items || []).map(x => ({...x})), cur = list[i];
  if (!cur || cur.unit === unit) return list;
  const j = list.findIndex((x, k) => k !== i && x.type === cur.type && x.unit === unit);
  if (j < 0) { list[i] = {...cur, unit}; return [...list.slice(0, i), ...list.slice(i + 1), list[i]]; }
  const n = list[j].n + cur.n;
  if (n > DRINK_N_MAX) return null;
  return [...list.filter((_, k) => k !== i && k !== j), {...list[j], n}];
}
// 잔 → 병 → 캔 → 잔.
export const nextDrinkUnit = id => DRINK_UNITS[(DRINK_UNITS.findIndex(u => u.id === id) + 1) % DRINK_UNITS.length].id;
// 이번 주 음주: 종류·단위별 합 + 마신 날 수.
export function weekDrink(entries, today) {
  const from = weekStartOf(today), to = addDays(from, 6), days = new Set(), sum = new Map();
  for (const e of entries) if (e.day >= from && e.day <= to && e.data?.items?.length) {
    days.add(e.day);
    for (const it of e.data.items) { const k = it.type + '/' + it.unit; sum.set(k, {type: it.type, unit: it.unit, n: (sum.get(k)?.n || 0) + it.n}); }
  }
  const items = DRINK_TYPES.flatMap(t => DRINK_UNITS.map(u => sum.get(t.id + '/' + u.id)).filter(Boolean));
  return {days: days.size, items};
}
export const weekDrinkText = w => (w.days ? `이번 주 ${drinkText(w.items)} · ${w.days}일` : '이번 주 없음');
// 그날 칩 글자: 식사 '1,850kcal', 음주 '맥주 2잔'(종류 하나일 때) · '3잔'(여럿).
export function chipExtraMd(shape, dayEntries) {
  if (!dayEntries.length) return '';
  if (shape === 'meal') { const t = mealTotals(dayEntries); return t.kcal ? `${fmtInt(t.kcal)}kcal` : ''; }
  if (shape === 'drink') {
    const items = dayEntries.flatMap(e => e.data?.items || []);
    if (!items.length) return '';
    const sum = new Map();
    for (const it of items) { const k = it.type + '/' + it.unit; sum.set(k, {...it, n: (sum.get(k)?.n || 0) + it.n}); }
    const last = items.at(-1), main = sum.get(last.type + '/' + last.unit);
    return drinkItemText(main) + (sum.size > 1 ? ' 외' : '');
  }
  return '';
}

// ---- 붙여 넣은 영양 글(repeat-meal-paste.mjs — 글을 읽을 때만 받는 큰 파일)과 화면이 함께 쓰는 작은 것 ----
export const PASTE_KEYS = Object.freeze(['kcal', 'carb_g', 'protein_g', 'fat_g']);
// 붙여 넣은 합계와 앱이 다시 더한 값이 10% 넘게 다른 칸들(붙여 넣은 합계가 0인 칸은 보지 않는다).
export function pasteTotalDiff(items, total) {
  if (!total) return [];
  const sum = {kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0};
  for (const it of items || []) for (const k of PASTE_KEYS) sum[k] += Number(it?.[k]) || 0;
  return PASTE_KEYS.filter(k => Number(total[k]) > 0 && Math.abs(sum[k] - total[k]) / total[k] > 0.1).map(k => ({key: k, pasted: total[k], sum: k === 'kcal' ? Math.round(sum[k]) : r1(sum[k])}));
}

// 사람이 준 값(붙여 넣음·손으로 넣음)인 칸인가: 참고 표 코드(ref) 없이 숫자가 하나라도 있는 칸. 이런 칸은 이름을 바꿔도
// 참고 표·AI 추정으로 덮지 않는다(요청 4323 결정 '붙여넣기 없을 때만 추측해서 채워'). 서버에 따로 표시 칸을 두지 않아 다시 불러와도 같은 판정.
export const userValues = it => !!it && !it.ref && PASTE_KEYS.some(k => Number(it[k]) > 0);
