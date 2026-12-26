// 옷장 › 오늘 코디 세 벌(요청 4756번, 설계 docs/design/wardrobe.md 4-4·docs/design/wardrobe-outfit.md 2절) — 화면·네트워크·AI 없는 계산 한 곳.
// 날씨 숫자(없으면 날짜의 계절)와 옷 칸(종류·계절·두께·재질·색·입은 날)만으로 고른다. 같은 날·같은 자료면 늘 같은 세 벌이다.
// 오늘 적은 입은 날과 오늘 만든 코디는 셈에 넣지 않는다 — [오늘 입음]을 눌러도 보던 세 벌이 바뀌지 않게.
import {colorCss, neckWordOf} from './note-wardrobe-model.mjs';
import {isPlain, plainNote, plainPick, plainPicks, HALF, LONG} from './wardrobe-plain-model.mjs';
import {SLOT_NAMES, entry, cleanOutfit, shownSlots} from './wardrobe-outfit-model.mjs';

export const LOOKS = 3, SHARED_MAX = 2, REST_DAYS = 30;
const DAY = /^\d{4}-\d{2}-\d{2}$/, THICK = ['얇음', '중간', '두꺼움', '아주 두꺼움'];
// 옷 이름·재질에서 읽는 말(칸이 없을 때의 도움일 뿐, 모르면 셈에 넣지 않는다).
const W = {
  knit: /니트|스웨터|맨투맨|스웨트|후드|가디건|카디건|조끼|베스트|플리스|sweat|knit|hood|cardigan|vest|fleece/i,
  under: /이너|내의|히트텍|발열|런닝|언더/i, half: /반팔|반소매|민소매|나시|half|short sleeve/i, shorts: /반바지|쇼츠|버뮤다|shorts/i,
  warm: /울|니트|기모|다운|패딩|캐시미어|코듀로이|골덴|플란넬|플리스|털|wool|down|cashmere|corduroy|flannel/i, cool: /린넨|리넨|마 |시어서커|쿨|메쉬|linen/i,
  wet: /방수|레인|고어텍스|왁스|장화|rain|gore|waterproof|waxed/i, wind: /바람막이|방풍|윈드|wind/i, stain: /스웨이드|세무|suede/i,
};
const NEUTRAL = /흰|화이트|아이보리|크림|검|블랙|회색|그레이|차콜|남색|네이비|베이지|갈색|브라운|카멜/;
export const seasonOf = day => ['겨울', '봄', '여름', '가을'][Math.floor((+String(day).slice(5, 7) % 12) / 3)];
const daysFrom = (day, today) => Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
// 날마다 조금씩 다르게(늘 이름 앞 옷만 나오지 않게) — 무작위가 아니라 날짜와 옷에서 정해지는 값 0~1.
function turn(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return ((h ^ (h >>> 15)) >>> 0) / 4294967295; }

/**
 * 그날 옷차림: weather = {tmin, tmax, feel, pop, rain, wind, wet('비'|'눈'|'비눈'|'')}(숫자가 없으면 null) — 없으면 날짜의 계절로.
 * outer·inner = 'need'(입음)·'maybe'(있으면 좋음)·'no'. thick = 두께 칸 차례(0 얇음 ~ 3 아주 두꺼움).
 */
export function planFor({today, weather = null}) {
  const num = v => typeof v === 'number' && Number.isFinite(v), ok = num(weather?.tmin) && num(weather?.tmax), season = seasonOf(today);
  const low = ok ? (num(weather.feel) ? weather.feel : weather.tmin) : 0, snow = ok && /눈/.test(weather.wet || ''), rain = ok && (/비/.test(weather.wet || '') || weather.pop >= 60 || weather.rain >= 1);
  const temp = ok ? (weather.tmax + low) / 2 : {겨울: 2, 봄: 14, 여름: 29, 가을: 14}[season];
  const bands = [[4, 'need', 'need', 3, ['겨울']], [11, 'need', 'need', 2, ['가을', '겨울']], [16, 'need', 'maybe', 1, ['봄', '가을']], [22, 'maybe', 'maybe', 0, ['봄', '가을', '여름']], [99, 'no', 'no', 0, ['여름']]];
  let at = bands.findIndex(([max]) => Math.round(temp) <= max); if (snow && at > 0 && at < 3) at--;
  const [, outer, inner, thick, seasons] = bands[at], swing = ok && weather.tmax - weather.tmin >= 10;
  return {temp, season, seasons: ok ? seasons : [season], outer: swing && at === 3 ? 'need' : outer, inner, thick, rain, snow, wind: ok && weather.wind >= 7, swing, fromWeather: ok};
}

// 그날 맞지 않는 옷(계절 칸이 안 맞음·17도 아래 반팔·반바지·시원한 재질·23도 이상 니트·망가짐) — 판정은 이 한 곳. 점수의 큰 감점과 [다시 선택]의 후보 거르기가 같이 쓴다.
function unfit(c, plan) {
  const text = `${c.name} ${c.text || ''}`, has = re => re.test(text);
  return !!(c.broken || (c.seasons?.length && !c.seasons.some(s => plan.seasons.includes(s))) || (plan.temp < 17 && (has(W.half) || W.shorts.test(c.name) || has(W.cool))) || (plan.temp >= 23 && W.knit.test(c.name)));
}
// [다시 선택]이면 맞지 않는 옷은 후보에서 뺀다(그 종류에 맞는 옷이 하나도 없으면 그대로 두고 감점으로만). 흔들림은 맞는 옷 사이 순서만 바꾼다.
function candidates(clothes, plan) {
  const kind = c => /^(knit|shirt|tee)$/.test(c.shape) ? 'top' : c.shape, fits = new Set(); // 니트·셔츠·티셔츠는 같은 윗옷 종류
  for (const c of clothes) if (!unfit(c, plan)) fits.add(kind(c));
  return clothes.filter(c => !unfit(c, plan) || !fits.has(kind(c)));
}
// 옷 한 벌이 그날에 맞는 정도. cloth = {id, name, shape(자리 종류: outer·knit·shirt·tee·bottom·shoes·hat·acc), seasons, color, thick, text, broken, favorite, worn}
// 윗옷은 종류 자리(요청 4873번)로 고른다: 맨 위 윗옷(top) 하나 + 니트 줄 옷이면 그 안에 셔츠·티셔츠 하나(inner).
function fit(c, plan, today, shuffle = 0) {
  if (c.plain) return PLAIN_FIT + turn(`${today}:${shuffle}:${c.id}`); // 등록한 옷이 아니라 입은 날·계절이 없다: 맞는 옷들 사이 가운데 점수
  const text = `${c.name} ${c.text || ''}`, cold = plan.temp < 12, hot = plan.temp >= 23, has = re => re.test(text); let n = 0;
  if (c.seasons?.length) n += c.seasons.some(s => plan.seasons.includes(s)) ? 2 : -6;
  const level = THICK.indexOf(c.thick); if (level >= 0 && c.shape !== 'shoes') { const gap = Math.abs(level - plan.thick); n += gap ? -1.5 * gap : 1; }
  if (hot) n += (has(W.half) ? 2 : 0) + (has(W.cool) ? 1 : 0) - (W.knit.test(c.name) ? 4 : 0) + (W.shorts.test(c.name) ? 1 : 0);
  if (plan.temp < 17) n -= (has(W.half) ? 6 : 0) + (W.shorts.test(c.name) ? 8 : 0) + (has(W.cool) ? 2 : 0);
  if (cold && has(W.warm)) n += 1;
  if (plan.rain && /outer|shoes/.test(c.shape)) n += has(W.wet) ? 3 : 0;
  if (plan.rain && c.shape === 'shoes' && (has(W.stain) || /흰|화이트|아이보리/.test(c.color || ''))) n -= 3;
  if (plan.wind && c.shape === 'outer' && has(W.wind)) n += 2;
  const rest = restOf(c, today);
  n += rest === null ? 2 : rest <= 3 ? -6 : rest <= 7 ? -2 : Math.min(rest, REST_DAYS) / 10 + (rest >= REST_DAYS ? 1 : 0);
  return n + (c.broken ? -8 : 0) + (c.favorite ? 1 : 0) + (shuffle ? turn(`${today}:${shuffle}:${c.id}`) * 6 : turn(`${today}:${c.id}`) * 1.5);
}
// 마지막으로 입은 날부터 며칠(오늘 적은 것은 빼고). 적은 적이 없으면 null.
function restOf(c, today) { if (c.plain) return undefined; const last = (c.worn || []).filter(d => DAY.test(d) && d < today).sort().at(-1); return last ? daysFrom(last, today) : null; }

// 목이 감싸인 니트(터틀넥·폴라·집업·스탠드카라)에는 깃 있는 옷(셔츠·카라티)을 받치지 않는다. 깃 없는 티셔츠는 어느 니트에나 받친다.
// 추천에서만 본다 — 사람이 직접 고르거나 저장한 코디는 막지 않는다. 추천은 그림을 받기 전이라 옷 이름으로 본다(낱말은 note-wardrobe-model.mjs neckWordOf 한 곳).
const goesUnder = (top, inner) => neckWordOf(top.name) !== 'wrap' || (inner.shape !== 'shirt' && !['collar', 'wrap'].includes(neckWordOf(inner.name)));

// 기본 무지티(등록하지 않은 옷, wardrobe-plain-model.mjs): 그날 입을 만한 티셔츠를 등록하지 않았을 때만 후보에 넣는다. 추운 날(12도 아래)은 있는 옷만으로 고르던 그대로다.
const PLAIN_FIT = 3.5, MILD = 12, HOT = 23;
const plainsFor = (clothes, plan) => (plan.temp < MILD || clothes.some(c => c.shape === 'tee' && !W.under.test(c.name) && !unfit(c, plan)) ? [] : plainPicks(plan.temp < 17 ? LONG : HALF));
const sameHue = (a, b) => !!a && !!b && (a === b || (colorCss(a) !== null && colorCss(a) === colorCss(b)));

const idsOf = look => Object.values(look.slots).filter(Boolean).map(c => c.id);
export function rowsOf({outer, top, inner, bottom, shoes}) {
  return cleanOutfit([bottom && entry(bottom.id, 'bottom'), inner && entry(inner.id, inner.shape), top && entry(top.id, top.shape), outer && entry(outer.id, 'outer'), shoes && entry(shoes.id, 'shoes')].filter(Boolean));
}

/**
 * clothes(위 모양), saved = 저장한 코디 [{name, rows, made(만든 날)}] → [{rows, why}] 세 벌까지.
 * 세 벌은 서로 겹치는 옷이 2벌 이하. 상의나 하의가 없으면 있는 옷으로 한 벌만, 입을 옷이 없으면 빈 목록.
 */
// plain = 기본 무지티를 후보에 넣나(화면이 켠다).
// shuffle = [다시 고르기]를 누를 때 화면이 정한 정수(0이면 그날 기본 세 벌), avoid = 바로 앞 세 벌에 쓴 옷 id(되도록 다른 조합).
export function pickLooks({clothes, saved = [], today, weather = null, count = LOOKS, shuffle = 0, avoid = [], plain = false}) {
  const plan = planFor({today, weather}), prior = new Set(avoid), hot = plan.temp >= HOT, mild = !hot && plan.temp >= MILD;
  if (shuffle) clothes = candidates(clothes, plan);
  const basics = plain ? plainsFor(clothes, plan) : [], own = clothes.length; clothes = [...clothes, ...basics];
  // 저장한 코디에 든 기본 무지티도 옷처럼 읽는다(그 코디가 후보에서 빠지지 않게).
  const kept = [...new Set(saved.flatMap(s => s.rows.map(r => r.note_id)).filter(id => isPlain(id) && !basics.some(b => b.id === id)))].map(plainNote).filter(Boolean).map(plainPick);
  const score = new Map([...clothes, ...kept].map(c => [c.id, fit(c, plan, today, shuffle)])), byId = new Map([...clothes, ...kept].map(c => [c.id, c]));
  const best = (list, n) => [...list].sort((a, b) => score.get(b.id) - score.get(a.id) || (a.id < b.id ? -1 : 1)).slice(0, n), of = shape => clothes.filter(c => c.shape === shape), mine = list => list.filter(c => !c.plain);
  const tops = [...of('knit'), ...of('shirt'), ...of('tee')], worn = c => c.shape === 'knit', mains = best(mine(tops).filter(c => !W.under.test(c.name)), 8), inners = best(mine(tops).filter(c => !worn(c)), 4);
  if (own && (hot || !mains.length)) mains.push(...basics); // 더운 날은 티셔츠 한 장으로도
  // 그 니트 안에 받칠 옷 네 벌까지(받칠 수 있는 것 가운데서 고른다 — 셔츠가 많아도 티셔츠가 밀려나지 않게)
  // 봄·가을(12~22도)의 셔츠 안에는 깃 없는 티셔츠를 받친다. 등록한 것이 있으면 그것, 없으면 기본 무지티.
  const tees = mild ? best(mine(of('tee')).filter(c => !unfit(c, plan) && !['collar', 'wrap'].includes(neckWordOf(c.name))), 4) : [];
  const pads = top => best(basics.filter(b => !sameHue(b.color, top.color)), 3);
  const under = new Map(mains.map(top => [top.id, worn(top) ? [...best(mine(tops).filter(c => !worn(c) && goesUnder(top, c)), 4), ...pads(top)] : top.shape === 'shirt' && mild ? [...tees, ...pads(top)] : []]));
  const outers = best(of('outer'), 6), bottoms = best(of('bottom'), 6), shoes = best(of('shoes'), 4);
  if (!mains.length || !bottoms.length) {
    const slots = {outer: plan.outer === 'no' ? null : outers[0], top: mains[0] || inners[0], bottom: bottoms[0], shoes: shoes[0]}; if (!slots.outer && !slots.top) slots.outer = outers[0];
    const rows = rowsOf(slots); return rows.length ? [{rows, why: slots.top ? '하의가 없어요' : bottoms.length ? '상의가 없어요' : '상의와 하의가 없어요'}] : [];
  }
  const all = [], push = (slots, from = null) => {
    const list = Object.values(slots).filter(Boolean), colors = new Set(list.map(c => c.color).filter(c => c && !NEUTRAL.test(c))), base = slots.inner && (slots.inner.plain || (mild && slots.top.shape === 'shirt')), counted = base ? list.filter(c => c !== slots.inner) : list;
    let n = counted.reduce((s, c) => s + score.get(c.id), 0) / counted.length * 2 + [1, 1, 0, -3, -4, -5][colors.size];
    if (!slots.outer) n -= plan.outer === 'need' && outers.length ? 5 : plan.outer === 'maybe' && !slots.inner ? 2 : 0;
    if (!slots.inner) n -= (plan.inner === 'need' && !(worn(slots.top) && inners.length && !under.get(slots.top.id)?.length) ? 1.5 : 0) + (/가디건|카디건|조끼|베스트/.test(slots.top.name) && inners.length ? 3 : 0);
    if (slots.top.color && slots.top.color === slots.bottom.color) n -= .5;
    // 받쳐 입는 티셔츠: 겹쳐 입기에 조금 더하고, 바로 바깥 옷과 같은 색은 뺀다. 한 장으로 입는 무지티는 바지와 같은 색을 피한다.
    if (base) n += .6 + (score.get(slots.inner.id) - PLAIN_FIT) * .3 - (sameHue(slots.inner.color, slots.top.color) ? 1 : 0);
    if (slots.top.plain && sameHue(slots.top.color, slots.bottom.color)) n -= 1.5;
    if (prior.size) n -= list.filter(c => !c.plain && prior.has(c.id)).length * 1.5;
    all.push({slots, n: n + (from ? 1.5 : 0), from, key: list.map(c => c.id).join()});
  };
  for (const outer of plan.outer === 'no' ? [null] : plan.outer === 'need' && outers.length ? outers : [null, ...outers]) for (const top of mains)
    for (const inner of plan.inner !== 'no' ? [null, ...under.get(top.id)] : [null]) for (const bottom of bottoms) for (const shoe of shoes.length ? shoes : [null]) push({outer, top, inner, bottom, shoes: shoe});
  // 사람이 저장해 둔 조합도 후보(오늘 만든 것은 내일부터). 그날 안 입을 겉옷이 든 것은 뺀다.
  for (const s of saved) {
    if (s.made >= today) continue;
    const at = shownSlots(s.rows), ups = [...at.knit, ...at.shirt, ...at.tee], one = k => byId.get(at[k].at(-1)) || null, slots = {outer: one('outer'), top: byId.get(ups[0]) || null, inner: byId.get(ups[1]) || null, bottom: one('bottom'), shoes: one('shoes')};
    if (Object.values(at).flat().some(id => !byId.has(id)) || !slots.top || !slots.bottom || at.acc.length || at.hat.length || (plan.outer === 'no' && slots.outer) || ups.length > 2 || ['outer', 'knit', 'shirt', 'tee', 'bottom', 'shoes'].some(k => at[k].length > 1)) continue;
    push(slots, s.name);
  }
  all.sort((a, b) => b.n - a.n || (a.key < b.key ? -1 : a.key > b.key ? 1 : a.from ? -1 : 1));
  const got = [], rested = c => c && restOf(c, today) >= REST_DAYS && score.get(c.id) > 0, anyRested = look => Object.values(look.slots).some(rested), teeOnly = look => look.slots.top.shape === 'tee';
  const next = test => {
    let top = null;
    for (const look of all) {
      if (top && look.n <= top.n) break; // 뒤는 모두 더 낮다
      const ids = idsOf(look).filter(id => id !== (look.slots.inner?.plain && look.slots.inner.id)), shared = got.map(g => idsOf(g).filter(id => ids.includes(id)).length); if (shared.some(x => x > SHARED_MAX) || (test && !test(look))) continue;
      const n = look.n - shared.reduce((s, x) => s + x * 1.2, 0) - (look.slots.inner?.plain ? got.filter(g => g.slots.inner?.id === look.slots.inner.id).length * .4 : 0); // 받치는 무지티는 벌마다 다른 색으로
      if (!top || n > top.n) top = {look, n};
    }
    return top?.look || null;
  };
  while (got.length < count) {
    // 한 달 넘게 안 입은 옷이 그날에 맞으면 세 벌 중 하나에는 꼭 넣는다. 더운 날은 티셔츠 한 장 코디도 하나는 꼭(기본 무지티를 쓸 때).
    const left = count - got.length, needRest = !got.some(anyRested), needTee = hot && basics.length > 0 && !got.some(teeOnly);
    const look = (left === 1 && needRest && needTee && next(l => anyRested(l) && teeOnly(l))) || (left === 1 && needTee && next(teeOnly)) || (left <= (needTee ? 2 : 1) && needRest && next(anyRested)) || next(); if (!look) break;
    got.push(look);
  }
  const used = new Set(); return got.map(look => ({rows: rowsOf(look.slots), why: whyOf(look, {plan, today, used, history: clothes.some(c => typeof restOf(c, today) === 'number')})}));
}
// 고른 이유 한 줄: 계산에서 나온 사실만. 세 벌이 같은 말을 되풀이하지 않게 아직 안 쓴 것부터.
function whyOf({slots, from}, {plan, today, used, history}) {
  const name = c => SLOT_NAMES[c.shape] || '옷', list = ['outer', 'top', 'bottom', 'shoes', 'inner'].filter(k => slots[k]).map(k => ({k, c: slots[k], rest: restOf(slots[k], today)})), wet = ['outer', 'shoes'].find(k => slots[k] && W.wet.test(`${slots[k].name} ${slots[k].text || ''}`));
  const says = [from && `내 코디 · ${from}`, plan.rain && wet && `비 오는 날 ${name(slots[wet])}`,
    ...list.filter(x => x.rest >= 7).sort((a, b) => b.rest - a.rest).map(x => `${name(x.c)} ${x.rest}일째 안 입음`), ...(history ? list.filter(x => x.rest === null).map(x => `${name(x.c)} 아직 안 입음`) : []),
    slots.outer ? (slots.inner ? '겉옷까지 세 겹' : '겉옷 하나 걸치기') : slots.inner ? '겉옷 없이 두 겹' : '한 겹으로',
    slots.top?.plain && `${slots.top.color} 티셔츠 한 장`,
    slots.top?.color && slots.bottom?.color && `${slots.top.color} 상의에 ${slots.bottom.color} 하의`, list.every(x => x.c.seasons?.includes(plan.season)) && `모두 ${plan.season} 옷`, slots.outer?.thick && `겉옷 두께 ${slots.outer.thick}`].filter(Boolean);
  const say = says.find(s => !used.has(s)) || says[0]; used.add(say); return say;
}
