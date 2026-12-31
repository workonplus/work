// STUDY-TAB 직업기초능력(NCS) 실전 묶음 검산(설계 docs/design/study-tab.md 2-2절).
//  - 수리·문제해결 30문제: 답을 자료 파일의 표에서 다시 셈하거나 모든 경우를 세어, 셈한 값과 같은 보기가 꼭 하나이고 그 자리가 정답 번호와 같은지 본다. 표에 없는 규칙(지문 글)은 여기 식으로 옮겨 적었다.
//  - 의사소통 20문제: 글을 읽고 판단하는 문제라 사람이 읽어 확인했고, 정답 번호만 아래 READ에 적어 지킨다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../app/study-model.mjs';

const SETS = JSON.parse(readFileSync(new URL('../app/study/ncs-sets.json', import.meta.url), 'utf8'));

const S = Object.fromEntries(SETS.map(s => [s.id, s]));
const num = x => Number(String(x).replace(/[^0-9.\-]/g, ''));
const won = n => n.toLocaleString('en-US') + '원';
const rows = (id, t = 0) => S[id].tables[t].r.filter(r => r[0] !== '합계');
const argmax = (arr, f) => arr.reduce((b, x) => (f(x) > f(b) ? x : b));
const uniqMax = (arr, f) => { const m = Math.max(...arr.map(f)); const w = arr.filter(x => f(x) === m); if (w.length !== 1) throw new Error('가장 큰 값이 둘 이상'); return w[0]; };
const sum = a => a.reduce((x, y) => x + y, 0);
const gnd = (flags) => ['ㄱ', 'ㄴ', 'ㄷ'].filter((_, i) => flags[i]).join(', ');
const hm = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

// ---- 수리 ----
const s09 = () => { const a = rows('s09', 0), b = rows('s09', 1); return a.map((r, i) => ({ n: r[0], y0: num(r[1]), y1: num(r[2]), card: num(b[i][1]), pass: num(b[i][2]), free: num(b[i][3]) })); };
const s10 = () => { const a = rows('s10', 0), b = rows('s10', 1); return a.map((r, i) => ({ n: r[0], runs: num(r[1]), km: num(r[2]), kwh: num(b[i][1]) * 1000, pax: num(b[i][2]) * 1000 })); };
const s11 = () => rows('s11').map(r => ({ n: r[0], bud: num(r[1]), used: num(r[2]) }));
const s12 = () => { const a = rows('s12', 0), b = rows('s12', 1); return a.map((r, i) => ({ n: r[0], runs: num(r[1]), late: num(r[2]), car: num(b[i][1]) })); };
const s13 = () => rows('s13').map(r => ({ n: r[0], k: num(r[1]), avg: num(r[2]), pass: num(r[3]) }));
const s14 = () => { const a = rows('s14', 0), b = rows('s14', 1); return a.map((r, i) => ({ n: r[0], cnt: num(r[1]), y0: num(r[2]), y1: num(r[3]), h: num(b[i][1]) })); };

// ---- 문제해결 ----
function perms(a) { return a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p])); }
const DAYS = ['월요일', '화요일', '수요일', '목요일', '금요일'];
// 갑·을·병·정·무가 서는 요일 번호(0=월)
const duty = () => perms([0, 1, 2, 3, 4]).map(([갑, 을, 병, 정, 무]) => ({ 갑, 을, 병, 정, 무 }))
  .filter(d => d.갑 < d.을 && d.갑 !== 0 && d.을 !== 4 && Math.abs(d.정 - d.무) === 1);

const fareAdult = km => 1400 + (km > 10 ? Math.ceil((km - 10) / 5) * 100 : 0);
function fare(km, adult, teen, child) {
  const base = fareAdult(km), group = adult + teen + child >= 10 ? 0.1 : 0;
  const one = d => Math.round(base * (1 - Math.max(d, group)));
  return adult * one(0) + teen * one(0.2) + child * one(0.5);
}

function tasks() { return S.s17.tables[0].r.map(r => ({ k: r[0][0], d: num(r[1]), pre: r[2] === '없음' ? [] : r[2].split(',').map(x => x.trim()) })); }
// 가장 빠른 끝(근무일 번호). delay: 작업 시작을 늦추는 날 수, serial: 함께 못 하는 두 작업(차례 두 가지를 모두 해 보고 빠른 쪽)
function finish({ delay = {}, serial = null } = {}) {
  const run = order => { const T = tasks(); const end = {}; let left = T.slice();
    if (order) T.find(t => t.k === order[1]).pre.push(order[0]);
    while (left.length) { const t = left.find(t => t.pre.every(p => p in end)); if (!t) throw new Error('차례가 돌고 돎');
      end[t.k] = Math.max(0, ...t.pre.map(p => end[p])) + (delay[t.k] || 0) + t.d; left = left.filter(x => x !== t); }
    return Math.max(...Object.values(end)); };
  return serial ? Math.min(run(serial), run([serial[1], serial[0]])) : run(null);
}
// 3월 3일(월)이 근무일 1일째
const workday = n => { let d = 3, c = 1; while (c < n) { d++; const wd = (d - 3) % 7; if (wd !== 5 && wd !== 6) c++; } return `3월 ${d}일`; };

function vendor(w) { const r = S.s18.tables[0].r.map(x => ({ n: x[0], v: x.slice(1).map(num) })).filter(x => x.v.every(p => p >= 60));
  return uniqMax(r, x => Math.round(sum(x.v.map((p, i) => p * w[i])) * 100)).n; }

// 환불: dep·arr·at은 출발일 0시부터의 분(전날은 음수)
function refund(price, dep, arr, at) {
  const rate = S.s19.tables[0].r.map(r => r[1]); const pct = i => num(rate[i]) / 100;
  if (rate[0] !== '없음' || rate[6] !== '환불 안 됨') throw new Error('환불 표 모양이 다름');
  let f; if (at < 0) f = 0; else if (at <= dep - 180) f = pct(1); else if (at < dep) f = pct(2);
  else if (at <= dep + 20) f = pct(3); else if (at <= dep + 60) f = pct(4); else if (at < arr) f = pct(5); else return 0;
  return price - price * f;
}

function trip(meet) { const ok = S.s20.tables[0].r.map(r => ({ n: r[0][0], dep: hm(r[1]), ride: num(r[2]), after: num(r[3]), fee: num(r[4]) }))
    .filter(x => x.dep - 30 >= hm('11:30') && x.dep + x.ride + x.after <= hm(meet) - 20);
  const m = Math.min(...ok.map(x => x.fee)); const w = ok.filter(x => x.fee === m); if (w.length !== 1) throw new Error('가장 싼 편이 둘'); return w[0]; }

// 묶음 id → 문제 차례대로 ‘정답 보기 글’을 내놓는 셈
const SOLVE = {
  s09: [
    () => uniqMax(s09(), x => (x.y1 - x.y0) / x.y0).n + ' 역',
    () => uniqMax(s09(), x => x.y1 * x.free).n + ' 역',
    () => { const d = s09(), t0 = sum(d.map(x => x.y0)), t1 = sum(d.map(x => x.y1)); const g = n => d.find(x => x.n === n);
      return gnd([(t1 - t0) / t0 > 0.05, g('다').y1 * g('다').pass > g('가').y1 * g('가').pass, sum(d.map(x => x.y1 * x.free / 100)) / t1 > 0.15]); },
  ],
  s10: [
    () => { const b = uniqMax(s10(), x => x.kwh / (x.runs * x.km)); return `${b.n} 노선, ${b.kwh / (b.runs * b.km)}kWh`; },
    () => { const c = s10().find(x => x.n === 'C'); const per = c.kwh / (c.runs * c.km); return Math.floor(60000 / per / c.km) - c.runs + '회'; },
    () => { const d = s10(), g = n => d.find(x => x.n === n), pp = x => x.kwh / x.pax, pr = x => x.pax / x.runs;
      return gnd([uniqMax(d, x => x.runs * x.km).n === 'A', pp(g('D')) < 2 * pp(g('A')), pr(g('C')) > pr(g('D'))]); },
  ],
  s11: [
    () => { const d = s11(); const v = d.find(x => x.n === '기술').used / sum(d.map(x => x.used)) * 100; return '약 ' + v.toFixed(1) + '%'; },
    () => { const r = s11().map(x => x.used / x.bud * 100); return Math.round(Math.max(...r) - Math.min(...r)) + '%p'; },
    () => { const e = s11().find(x => x.n === '영업'); const v = (e.bud * 0.95 - e.used) / 3 * 100; return v.toLocaleString('en-US') + '만 원'; },
  ],
  s12: [
    () => { const r = s12().map(x => x.late / x.runs); return (Math.max(...r) - Math.min(...r)).toFixed(1) + '건'; },
    () => { const d = s12(), c = n => { const x = d.find(y => y.n === n); return x.late * x.car / 100; }; return '약 ' + (c('3분기') / c('2분기')).toFixed(1) + '배'; },
  ],
  s13: [
    () => { const d = s13(); return (sum(d.map(x => x.k * x.avg)) / sum(d.map(x => x.k))).toFixed(1) + '점'; },
    () => { const c = s13().find(x => x.n === '다'); return c.k * (70 - c.avg) / (c.k - c.pass) + '점'; },
  ],
  s14: [
    () => uniqMax(s14(), x => x.y1 * x.h).n + ' 역',
    () => { const d = s14(), g = n => d.find(x => x.n === n);
      return gnd([d.filter(x => x.y1 < x.y0).length === 2, g('나').y1 / g('나').cnt > g('마').y1 / g('마').cnt, sum(d.map(x => x.y1 * x.h)) / sum(d.map(x => x.y1)) < 3.3]); },
  ],
  s15: [
    // 반드시 참: 보기 다섯 개를 식으로 옮겨, 모든 배치에서 참인 보기가 하나뿐인지 본다
    q => { const all = duty(); const P = [d => d.을 === d.갑 + 1, d => d.병 === 0, d => d.갑 === 1, d => d.정 < d.무, d => d.무 !== 4];
      const ok = P.map(p => all.every(p)); if (ok.filter(Boolean).length !== 1) throw new Error('반드시 참이 하나가 아님'); return q.o[ok.indexOf(true)]; },
    () => { const g = new Set(duty().filter(d => d.병 === 4).map(d => d.갑)); return g.size === 1 ? DAYS[[...g][0]] : '알 수 없다'; },
    () => duty().length + '가지',
  ],
  s16: [() => won(fare(27, 1, 0, 0)), () => won(fare(18, 2, 1, 2)), () => won(fare(23, 9, 3, 0))],
  s17: [
    () => workday(finish()),
    () => { const base = finish(); let k = 0; while (finish({ delay: { E: k + 1 } }) === base) k++; return k + '일'; },
    () => workday(finish({ serial: ['C', 'D'] })),
  ],
  s18: [() => vendor([0.4, 0.3, 0.2, 0.1]), () => vendor([0.5, 0.2, 0.2, 0.1])],
  s19: [
    () => won(refund(30000, hm('14:00'), hm('16:00'), hm('11:30'))),
    () => won(refund(24000, hm('09:00'), hm('11:00'), hm('20:00') - 1440) + refund(24000, hm('09:00'), hm('11:00'), hm('09:25'))),
  ],
  s20: [() => trip('15:00').n, () => won(trip('15:00').fee - trip('15:30').fee)],
};

function verify(data) {
  const fails = []; let n = 0, pass = 0;
  for (const s of data) for (const [i, q] of s.questions.entries()) {
    if (s.area === '의사소통') continue; n++;
    try {
      const f = SOLVE[s.id] && SOLVE[s.id][i]; if (!f) throw new Error('셈이 없음');
      const want = f(q); const hit = q.o.map((o, k) => (o === want ? k + 1 : 0)).filter(Boolean);
      if (hit.length !== 1) throw new Error(`셈한 값 ‘${want}’과 같은 보기가 ${hit.length}개`);
      if (hit[0] !== q.a) throw new Error(`셈한 답은 ${hit[0]}번(${want}), 적힌 답은 ${q.a}번`);
      pass++;
    } catch (e) { fails.push(`${s.id}-${i + 1}: ${e.message}`); }
  }
  return { n, pass, fails };
}
// 읽고 판단하는 문제의 정답 번호(묶음마다 문제 차례대로)
const READ = {s01: [2, 3, 5], s02: [1, 3, 4], s03: [1, 2], s04: [5, 2, 4], s05: [3, 1, 5], s06: [2, 4], s07: [5, 1], s08: [3, 4]};

test('셈 검산: 수리·문제해결 30문제의 답이 다시 셈한 값과 같고, 같은 보기가 꼭 하나다', () => {
  assert.deepEqual(verify(SETS), {n: 30, pass: 30, fails: []});
});
test('의사소통 20문제의 정답 번호가 읽어 확인한 것과 같다', () => {
  const read = SETS.filter(s => s.area === '의사소통'); assert.deepEqual(Object.fromEntries(read.map(s => [s.id, s.questions.map(q => q.a)])), READ); assert.equal(Object.values(READ).flat().length, 20);
});
test('정답 번호를 다른 번호로 바꾸면 어느 문제든 실패로 잡힌다', () => {
  let tried = 0; SETS.forEach((s, si) => s.questions.forEach((q, qi) => { if (s.area === '의사소통') return; for (let a = 1; a <= 5; a++) { if (a === q.a) continue; tried++;
    const copy = structuredClone(SETS); copy[si].questions[qi].a = a; assert.equal(verify(copy).fails.length, 1, `${s.id}-${qi + 1}을 ${a}번으로`); } })); assert.equal(tried, 120);
});
test('자료 모양: 묶음 20개·문제 50개, 보기 5개, 표는 다섯 칸까지, 묶음마다 문제 수가 앱이 아는 것과 같다', () => {
  assert.deepEqual(SETS.map(s => ({id: s.id, area: s.area, q: s.questions.map((_, i) => `${s.id}-${i + 1}`)})), M.NCS_SETS.map(x => ({...x, q: [...x.q]})));
  assert.equal(M.NCS_SETS.flatMap(x => x.q).length, 50); assert.deepEqual(['의사소통', '수리', '문제해결'].map(a => SETS.filter(s => s.area === a).length), [8, 6, 6]);
  for (const s of SETS) {
    assert.ok(s.passage.length && s.questions.length >= 2 && s.questions.length <= 3, s.id); for (const t of s.tables) { assert.ok(t.cap && t.h.length <= 5, s.id); for (const r of t.r) assert.equal(r.length, t.h.length, s.id); }
    if (s.area === '의사소통') { const n = s.passage.join(' ').length; assert.ok(n >= 500 && n <= 900, `${s.id} 지문 길이 ${n}`); }
    for (const [i, q] of s.questions.entries()) { const at = `${s.id}-${i + 1}`; assert.equal(new Set(q.o).size, 5, at); assert.equal(q.o.length, 5, at); assert.ok(q.a >= 1 && q.a <= 5 && q.t && q.q && q.w && q.sec >= 60, at); }
  }
  const at = [1, 2, 3, 4, 5].map(k => SETS.flatMap(s => s.questions).filter(q => q.a === k).length); assert.ok(at.every(n => n >= 7 && n <= 13), `정답 번호 ${at}`);
});
test('다음 묶음: 문제를 모두 푼 묶음은 뒤로 가고, 다 풀었으면 덜 푼 것부터', () => {
  const s = M.cleanState(null); assert.deepEqual(s.sets, {}); assert.equal(M.leastSets(s, '의사소통')[0].id, 's01'); assert.equal(M.leastSets(s, '수리')[0].id, 's09');
  M.mark(s, 's01-1', true, 100); assert.equal(M.leastSets(s, '의사소통')[0].id, 's01'); for (const q of ['s01-2', 's01-3']) M.mark(s, q, false, 100); assert.equal(M.leastSets(s, '의사소통')[0].id, 's02');
  assert.deepEqual(s.qs, {'s01-1': [1, 1], 's01-2': [0, 1], 's01-3': [0, 1]}); assert.deepEqual(s.box['s01-2'], {b: 0, d: 101, w: 1}); assert.equal(M.areaOfKey('s01-2'), '의사소통'); assert.equal(M.areaOfKey('41'), '수리'); assert.equal(M.areaOfKey('s99-1'), '');
  for (const x of M.NCS_SETS) for (const q of x.q) M.mark(s, q, true, 100); assert.equal(M.leastSets(s, '의사소통')[0].id, 's02');
});
test('복습: 같은 지문의 문제는 붙어서 차례대로 나온다', () => {
  assert.deepEqual(M.together(['s09-3', 'q41', 's01-2', 's09-1', 'q7']), ['s09-1', 's09-3', 'q41', 's01-2', 'q7']); assert.deepEqual(M.together([]), []);
});
test('모의: 문제 수는 그대로, 세 영역마다 묶음이 1~2개 통째로 붙어 있고 나머지는 낱개', () => {
  for (let turn = 0; turn < 40; turn++) for (const [m, count, each, packs] of [[M.NCS_MOCKS[0], 30, 10, [2, 1, 1]], [M.NCS_MOCKS[1], 40, 4, [1, 1, 1]]]) {
    const ids = M.ncsMock(M.cleanState(null), m); assert.equal(ids.length, count); assert.equal(new Set(ids).size, count);
    const area = id => M.areaOfKey(id.replace(/^q/, '')), order = [...new Set(ids.map(area))]; assert.deepEqual(order, M.AREAS.slice(0, order.length).map(a => a[0])); assert.equal(order.length, count / each);
    for (const [i, a] of order.entries()) {
      const mine = ids.filter(id => area(id) === a), sets = [...new Set(mine.filter(id => id[0] === 's').map(id => M.setOf(id)))]; assert.equal(mine.length, each, a); assert.equal(sets.length, packs[i] || 0, a);
      for (const x of sets) { const from = ids.indexOf(x.q[0]); assert.deepEqual(ids.slice(from, from + x.q.length), [...x.q]); }
    }
  }
  assert.deepEqual(M.NCS_MOCKS.map(m => m.min), [30, 45]);
  // 덜 푼 묶음부터 나온다
  const s = M.cleanState(null); for (const x of M.NCS_SETS) if (!['s03', 's08', 's14', 's20'].includes(x.id)) for (const q of x.q) M.mark(s, q, true, 100);
  assert.deepEqual([...new Set(M.ncsMock(s, M.NCS_MOCKS[0]).map(id => M.setOf(id)?.id).filter(Boolean))].sort(), ['s03', 's08', 's14', 's20']);
});
