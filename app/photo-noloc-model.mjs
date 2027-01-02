// 위치 없는 사진에 위치 넣기(PHOTO-위치넣기, 이슈 5619번, 설계 docs/design/photo-location.md)의 순수 규칙. DOM·네트워크 없음(단위 시험 대상).
// - 묶음 = 파일 이름 앞글자가 같고 6시간 넘게 끊기지 않은 50장 이상. 자정을 넘겨도 한 묶음이고 시작한 날에 둔다.
// - 묶음은 원래 위치가 없는 사진 전부(내가 넣은 것 포함)로 나눈다: 일부에 넣어도 남은 것이 두 묶음으로 쪼개지거나 사라지지 않는다.
// - 격자는 많은 칸 묶음을 앞 두 줄만 그리지만, 순서(order)·고르기·넣기는 접힌 것까지 모두 본다.
// 제안(4단계)은 photo-noloc-suggest.mjs가 sectionsOf의 parts를 제안마다 나눠 얹는다.
import {seoulDateKey} from './meeting-time.js';

export const RUN_MIN = 50, RUN_GAP_MS = 6 * 3600000, FOLD_OVER = 60, FOLD_ROWS = 2, MORE_ROWS = 15;
export const PUT_MAX = 1000; // 서버 함수가 한 번에 받는 줄 수
export const SHOT = /screen ?shot|screen_?record|스크린샷|화면 ?캡처/i;
const num = n => Number(n || 0).toLocaleString('ko-KR');

/** 파일 이름 앞글자(숫자 앞까지). 숫자로 시작하거나 스크린샷이면 ''(묶지 않는다). */
export function headOf(name) {
  const s = String(name || '');
  if (SHOT.test(s)) return '';
  const head = (/^[^\d.]+/.exec(s)?.[0] || '').replace(/^[\s_-]+|[\s_-]+$/g, '');
  return /^[a-z]{1,5}$/i.test(head) ? head.toUpperCase() : head;
}
// 'GSA 카메라'. 카메라 이름 꼴(영문 다섯 자까지)이 아니면 카메라라고 부르지 않는다.
export const headText = head => (/^[A-Z]{1,5}$/.test(head) ? `${head} 카메라` : head);

/** 원래 위치가 없는 사진들 → 묶음들 [{key, head, approx, day(시작한 날), ids(최근 먼저), ts(찍은 시각 ms, 이른 것부터)}]. */
export function runsOf(items) {
  const by = new Map();
  for (const it of items) {
    const head = headOf(it.name), t = Date.parse(it.taken_at);
    if (!head || it.video || !Number.isFinite(t)) continue;
    const k = `${head}|${it.approx ? 1 : 0}`, got = by.get(k);
    if (got) got.push([t, it]); else by.set(k, [[t, it]]);
  }
  const out = [];
  for (const [k, list] of by) {
    list.sort((a, b) => a[0] - b[0] || (a[1].id < b[1].id ? -1 : 1));
    for (let i = 0, from = 0; i < list.length; i++) {
      if (i + 1 < list.length && list[i + 1][0] - list[i][0] <= RUN_GAP_MS) continue;
      const own = list.slice(from, i + 1); from = i + 1;
      if (own.length < RUN_MIN) continue;
      out.push({key: `${k}|${own[0][1].id}`, head: k.slice(0, k.lastIndexOf('|')), approx: own[0][1].approx === true, day: own[0][1].day, ids: own.map(x => x[1].id).reverse(), ts: own.map(x => x[0])});
    }
  }
  return out;
}

const hm = ms => { const m = Math.floor(ms / 60000 + 540) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const md = d => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
/** 묶음 시각 글: '10:10~18:34', 하루가 넘으면 날짜까지. 어림 시각이면 그렇다고. items는 남은 사진, shift = 시계를 맞춘 만큼(ms, 보이는 글만). */
export function runWhen(items, approx = false, shift = 0) {
  if (!items.length) return '';
  if (approx) return '찍은 시각 모름';
  const ts = items.map(x => Date.parse(x.taken_at) + shift), a = Math.min(...[ts[0], ts.at(-1)]), b = Math.max(...[ts[0], ts.at(-1)]);
  if (b - a >= 86400000) return `${md(seoulDateKey(new Date(a)))} ${hm(a)}~${md(seoulDateKey(new Date(b)))} ${hm(b)}`;
  return hm(a) === hm(b) ? hm(a) : `${hm(a)}~${hm(b)}`;
}

/**
 * 위치 없는 사진(최근 먼저)과 묶음 → 날짜 칸들 [{key(날), day, n, parts:[{key, run|null, items}]}].
 * mode 'run' = 묶음만 큰 것부터, 'all' = 모두 최근 날부터(한 날 안에서는 낱장 먼저).
 */
export function sectionsOf(items, runs, mode = 'all') {
  const runOf = new Map(), by = new Map(), days = new Map();
  for (const r of runs) for (const id of r.ids) runOf.set(id, r);
  for (const it of items) {
    const r = runOf.get(it.id) || null;
    if (mode === 'run' && !r) continue;
    const key = r ? r.key : `day|${it.day}`; let part = by.get(key);
    if (!part) {
      by.set(key, part = {key, run: r, items: []});
      const day = r ? r.day : it.day, got = days.get(day);
      if (got) got.push(part); else days.set(day, [part]);
    }
    part.items.push(it);
  }
  const size = p => p.items.length;
  return [...days].map(([day, parts]) => ({key: day, day, parts: parts.sort((a, b) => (a.run ? 1 : 0) - (b.run ? 1 : 0) || size(b) - size(a)), n: parts.reduce((s, p) => s + size(p), 0)}))
    .sort((a, b) => (mode === 'run' ? b.n - a.n : 0) || (a.day < b.day ? 1 : -1));
}
export const orderOf = sections => sections.flatMap(s => s.parts.flatMap(p => p.items));

/** [위치 넣기]를 누른 묶음에서 고를 수 있는 넓이: 이 묶음 | 이날 전체 | 이 카메라 모두(n일). 더 넓지 않은 것은 뺀다. */
export function scopesOf(run, items, runs) {
  const have = new Set(run.ids), mine = items.filter(x => have.has(x.id)), out = [{id: 'run', text: '이 묶음', items: mine}];
  const day = sectionsOf(items, runs, 'all').find(s => s.key === run.day), all = day ? day.parts.flatMap(p => p.items) : [];
  if (all.length > mine.length) out.push({id: 'day', text: '이날 전체', items: all});
  const same = items.filter(x => headOf(x.name) === run.head && !x.video);
  if (same.length > mine.length) out.push({id: 'head', text: `${run.head} 모두(${num(new Set(same.map(x => x.day)).size)}일)`, items: same});
  return out;
}

/** 접힌 칸 묶음에서 지금 그릴 장수. cols = 한 줄 칸 수, rows = 펼친 줄 수. 마지막 칸은 '+n'이 쓴다. */
export const foldCount = (n, cols, rows = FOLD_ROWS) => (n <= FOLD_OVER ? n : n <= cols * rows ? n : cols * rows - 1);

/** 최근 쓴 위치(같은 점·같은 동네(alike)는 한 번, 최근 먼저). 서버 줄 [{lat, lon}]. */
export function recentSpots(rows, max = 4, alike = () => false) {
  const out = [];
  for (const r of rows || []) {
    if (typeof r?.lat !== 'number' || typeof r?.lon !== 'number') continue;
    if (!out.some(x => near(x, r) || alike(x, r))) out.push({lat: r.lat, lon: r.lon});
    if (out.length === max) break;
  }
  return out;
}
/** 서버가 소수 다섯째 자리로 둔다: 그만큼 같으면 같은 점. */
export const near = (a, b) => Math.abs(a.lat - b.lat) < 0.000011 && Math.abs(a.lon - b.lon) < 0.000011;

/** 넣은 결과 한 줄. r = {done(들어간 장수), bad(원본 위치가 생긴 것 등), left(못 넣은 것), unsure(확인 못 한 것)}. name이 null이면 여러 곳에 한꺼번에 넣은 것. */
export function putText(r, name, clear = false) {
  const act = clear ? `${num(r.done)}장의 위치를 지웠어요` : name === null ? `${num(r.done)}장에 위치를 넣었어요` : `${num(r.done)}장을 ${name}에 넣었어요`, no = clear ? '지우지' : '넣지'; // ui-words-ok 사진을 삭제하는 것이 아니라 넣은 위치만 지운다(고른 시안의 말)
  const rest = [r.bad ? `${num(r.bad)}장은 이미 위치가 있거나 바뀐 사진이라 뺐어요` : '', r.left ? `${num(r.left)}장은 ${no} 못했어요` : '', r.unsure ? `${num(r.unsure)}장은 됐는지 확인하지 못했어요` : ''].filter(Boolean);
  return [r.done || !rest.length ? act : '', ...rest].filter(Boolean).join(' · ');
}
