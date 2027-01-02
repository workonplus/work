// 위치 없는 사진의 위치 제안(이슈 5619번 4단계, 설계 docs/design/photo-location.md 2절)의 순수 규칙. DOM·네트워크 없음(단위 시험 대상).
// - 근거 = 같은 날 찍은, 원본에 위치가 있는 사진 가운데 시각이 가장 가까운 한 장. 내가 넣은 위치·어림 시각·동영상은 근거로 쓰지 않는다(틀린 위치가 번지지 않게).
// - 권하지 않는 사진: 시각이 어림인 것, 스크린샷·받은 사진(저장한 시각이 찍은 시각처럼 보인다), 시계가 안 맞는 듯한 묶음(맞추기 전).
// - 시계 차이(시간)는 권할 때만 쓴다. 찍은 시각을 바꾸지도 저장하지도 않는다.
import {groupPlaces} from './photo-places-model.mjs';
import {isShot} from './home-day-photos-model.mjs';
import {SHOT} from './photo-noloc-model.mjs';

const HOUR = 3600000, DAY = 86400000, KST = 9 * HOUR;
export const SHIFT_MAX = 14;
export const WHY = Object.freeze(['1시간 안에 찍음', '3시간 안에 찍음', '같은 날 찍음']); // why 0·1·2. 2(3시간 넘게)는 [한꺼번에 넣기]에서 처음에 체크가 꺼져 있다(사용자 결정).
const GOT = /^(kakaotalk|received[_-]|fb_img|telegram|signal-|line_\d|photo_\d{4}-)|-wa\d{4}\b|^카카오톡/i;
const dayNo = t => Math.floor((t + KST) / DAY);
const dayText = no => new Date(no * DAY).toISOString().slice(0, 10);
const placed = it => typeof it?.lat === 'number' && typeof it?.lon === 'number';
/** 시각을 믿고 권할 수 있는 사진인가. */
export const canSuggest = it => !it.approx && !it.video && !SHOT.test(it.name || '') && !isShot(it) && !GOT.test(it.name || '');

/** 위치 있는 사진들 → 근거 찾기. 날마다 처음 물을 때 한 번만 줄 세우고 장소로 묶는다. */
export function evidenceOf(items) {
  const days = new Map(), ready = new Map();
  for (const it of items) {
    if (!placed(it) || it.mine || it.video || it.approx) continue;
    const t = Date.parse(it.taken_at); if (!Number.isFinite(t)) continue;
    const no = dayNo(t), got = days.get(no); if (got) got.push([t, it]); else days.set(no, [[t, it]]);
  }
  const dayOf = no => {
    let d = ready.get(no); if (d !== undefined) return d;
    const list = days.get(no); d = null;
    if (list) {
      list.sort((a, b) => a[0] - b[0] || (a[1].id < b[1].id ? -1 : 1)); const place = new Map();
      for (const p of groupPlaces(list.map(x => x[1]))) for (const it of p.items) place.set(it.id, p.key);
      d = {ts: list.map(x => x[0]), items: list.map(x => x[1]), place};
    }
    ready.set(no, d); return d;
  };
  return {
    /** 그 시각(ms)에서 같은 날 가장 가까운 사진: {at, place, gap(ms), day} | null. 같은 거리면 앞선 것. */
    near(t) {
      const no = dayNo(t), d = dayOf(no); if (!d) return null;
      let lo = 0, hi = d.ts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (d.ts[m] < t) lo = m + 1; else hi = m; }
      const i = lo === d.ts.length || (lo > 0 && t - d.ts[lo - 1] <= d.ts[lo] - t) ? lo - 1 : lo, it = d.items[i];
      return {at: {lat: it.lat, lon: it.lon}, place: d.place.get(it.id), gap: Math.abs(d.ts[i] - t), day: no};
    },
    /** 그 사이 날들에 찍은 위치 있는 사진의 경도(가운데 값) | null. */
    lon(from, to) {
      const all = []; for (let no = dayNo(from); no <= dayNo(to); no++) for (const [, it] of days.get(no) || []) all.push(it.lon);
      return all.length ? all.sort((a, b) => a - b)[all.length >> 1] : null;
    },
  };
}
const whyOf = gap => (gap <= HOUR ? 0 : gap <= 3 * HOUR ? 1 : 2);

/** 경도로 본 시간대가 한국과 몇 시간 다른가(모르면 0). */
export function zoneGap(run, ev) { const lon = ev.lon(run.ts[0], run.ts.at(-1)); return lon === null ? 0 : 9 - Math.round(lon / 15); }
/** 카메라 시계가 안 맞는 듯한 묶음인가: 절반 넘게 밤 10시~새벽 5시이거나, 그날 위치 있는 사진의 시간대가 한국과 2시간 넘게 다르다. 어림 시각 묶음은 가르지 않는다(늘 권하지 않음). */
export function clockOdd(run, ev) {
  if (run.approx) return false;
  const night = run.ts.reduce((n, t) => { const h = Math.floor((t + KST) % DAY / HOUR); return n + (h >= 22 || h < 5 ? 1 : 0); }, 0);
  return night * 2 > run.ts.length || Math.abs(zoneGap(run, ev)) > 2;
}
/** 맞출 시간의 처음 값: 정각 단위로 밀어 1시간 안에 드는 장수가 가장 많은 값(같으면 덜 미는 쪽), 반이 안 되면 0. 시간대 차이가 있으면 그 값(양쪽)을 먼저 본다. */
export function guessShift(run, ev) {
  const hits = h => run.ts.reduce((n, t) => { const g = ev.near(t + h * HOUR); return n + (g && g.gap <= HOUR ? 1 : 0); }, 0), half = n => n > 0 && n * 2 >= run.ts.length;
  const z = zoneGap(run, ev);
  if (Math.abs(z) > 2 && Math.abs(z) <= SHIFT_MAX) { const a = hits(z), b = hits(-z), top = Math.max(a, b); if (half(top)) return a >= b ? z : -z; }
  let at = 0, top = hits(0);
  for (let d = 1; d <= SHIFT_MAX; d++) for (const h of [d, -d]) { const n = hits(h); if (n > top) { top = n; at = h; } }
  return half(top) ? at : 0;
}
export const shiftText = h => (h ? `${h > 0 ? '+' : '−'}${Math.abs(h)}시간` : '0시간');

/** 사진들 → 제안 묶음 [{key, sg: {at, why, day}|null, items}]. 권하지 않는 사진이 맨 앞(제안 줄이 없어 뒤에 두면 앞 제안에 드는 것처럼 보인다), 제안은 나온 차례 그대로. 3시간 넘게 차이 나는 것은 따로 묶는다. shift = 시간. */
export function splitBySuggest(items, ev, shift = 0) {
  const by = new Map();
  for (const it of items) {
    const n = canSuggest(it) ? ev.near(Date.parse(it.taken_at) + shift * HOUR) : null, far = n && whyOf(n.gap) === 2, key = n ? `${n.day}|${n.place}|${far ? 1 : 0}` : '';
    let g = by.get(key); if (!g) by.set(key, g = {key, sg: n ? {at: n.at, gap: n.gap, why: whyOf(n.gap), day: dayText(n.day)} : null, items: []});
    g.items.push(it); if (!n) continue;
    if (n.gap < g.sg.gap) { g.sg.gap = n.gap; g.sg.at = n.at; } // 넣을 점 = 시각이 가장 가까운 사진이 찍힌 자리
    g.sg.why = Math.max(g.sg.why, whyOf(n.gap)); // 말은 가장 먼 것 기준(부풀리지 않게)
  }
  return [...by.values()].sort((a, b) => (a.sg ? 1 : 0) - (b.sg ? 1 : 0));
}
/** 날짜 칸들(photo-noloc-model.mjs sectionsOf)의 묶음을 제안마다 나눈다. shiftOf(run) → 시간 | null(권하지 않음). 묶음의 첫 칸에 lead(묶음 줄을 그릴 자리)와 남은 사진 전부(whole). */
export function withSuggest(sections, ev, shiftOf) {
  return sections.map(s => ({...s, parts: s.parts.flatMap(p => {
    const shift = p.run ? shiftOf(p.run) : 0, out = shift === null ? [{key: '', sg: null, items: p.items}] : splitBySuggest(p.items, ev, shift);
    return out.map((g, i) => ({key: g.sg ? `${p.key}|${g.key}` : p.key, run: p.run, sg: g.sg, items: g.items, lead: !!p.run && i === 0, whole: p.items}));
  })}));
}
/** 골라낸 칸만 남긴 날짜 칸들(묶음만 · 제안만). 묶음 줄은 남은 첫 칸이 이어받는다. */
export function keepParts(sections, keep) {
  return sections.map(s => {
    const seen = new Set(), parts = s.parts.filter(keep).map(p => { const lead = !!p.run && !seen.has(p.run.key); if (p.run) seen.add(p.run.key); return {...p, lead}; });
    return {key: s.key, day: s.day, parts, n: parts.reduce((n, p) => n + p.items.length, 0)};
  }).filter(s => s.parts.length);
}
/** 시계 맞추기 창의 '제안': 그만큼 밀었을 때 3시간 안에 드는 곳 가운데 가장 많은 곳 {at, n} | null. */
export function topSuggest(items, ev, shift) {
  const by = new Map();
  for (const g of splitBySuggest(items, ev, shift)) { if (!g.sg || g.sg.why === 2) continue; const k = g.key.split('|')[1], had = by.get(k); if (had) { had.n += g.items.length; if (g.sg.gap < had.gap) { had.gap = g.sg.gap; had.at = g.sg.at; } } else by.set(k, {at: g.sg.at, gap: g.sg.gap, n: g.items.length}); }
  const top = [...by.values()].sort((a, b) => b.n - a.n)[0]; return top ? {at: top.at, n: top.n} : null;
}
