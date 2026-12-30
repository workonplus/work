// STUDY-TAB 직업기초능력(NCS) 자료 검산(설계 docs/design/study-tab.md 2-1절). 정답이 하나뿐이고 맞는지를 문제마다 다시 셈해 본다.
//  - 셈 문제(NUM): 식으로 다시 구한 값과 같은 보기가 꼭 하나이고 그것이 정답이다. 표가 있는 문제는 자료 파일의 표에서 값을 읽는다.
//  - 논리·판단 문제(OPT): 조건에 맞는 모든 경우(차례·자리·참거짓)를 세어, 물음에 맞는 보기가 꼭 하나이고 그것이 정답이다.
//  - 나머지(EYE)는 글을 읽고 판단하는 문제라 사람이 읽어 확인했다. 새 문제는 셋 가운데 하나에 반드시 든다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LESSONS, QUESTIONS} from '../app/study/ncs-items.mjs';
import * as M from '../app/study-model.mjs';

const Q = new Map(QUESTIONS.map(q => [q[0], q])), rows = n => Q.get(n)[6].r;
const num = t => { const [a, b] = String(t).replace(/,/g, '').replace('−', '-').match(/-?[\d.]+(?:\/[\d.]+)?/)[0].split('/').map(Number); return b ? a / b : a; };
const table = n => rows(n).map(r => r.map(c => (/\d/.test(c) ? num(c) : c)));
const sum = a => a.reduce((x, y) => x + y, 0), perms = a => (a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p])));
const range = n => Array.from({length: n}, (_, i) => i + 1), near = (a, b) => Math.abs(a - b) === 1;
const at = (hh, mm = 0) => hh * 60 + mm;

// ---------- 셈 문제: 번호 → 답(보기의 첫 숫자와 견줌) ----------
// 정수 답을 조건으로 찾는다(식을 뒤집어 푼 해설과 다른 길로 확인).
const solve = (from, to, ok, step = 1) => { const got = []; for (let x = from; x <= to + 1e-9; x += step) if (ok(x)) got.push(x); assert.equal(got.length, 1, `해가 하나가 아님: ${got}`); return got[0]; };
const close = (a, b) => Math.abs(a - b) < 1e-9;
const SEQ = n => Q.get(n)[1].match(/\d+|\(  \)|□/g).map(x => (/\d/.test(x) ? +x : null));
const NUM = {
  41: () => 60 * 2.5,
  42: () => solve(1, 400, d => close(d / 60 + d / 40, 5)),
  43: () => (800 + 200) / 25,
  44: () => solve(1, 60, t => 70 * t + 50 * t === 1200),
  45: () => solve(1, 60, t => 180 * t === 60 * (12 + t)),
  46: () => { const got = []; for (let b = 1; b < 60; b++) for (let w = 1; w < b; w++) if ((b + w) * 2 === 36 && (b - w) * 3 === 36) got.push(w); assert.equal(got.length, 1); return got[0]; },
  47: () => 30 / (170 + 30) * 100,
  48: () => 300 * .08 / 400 * 100,
  49: () => (200 * .05 + 300 * .1) / 500 * 100,
  50: () => solve(1, 399, w => close(400 * .12 / (400 - w), .16)),
  51: () => solve(1, 400, x => close((36 + x) / (360 + x), .2)),
  52: () => solve(1, 399, x => close((x * .06 + (400 - x) * .14) / 400, .09)),
  53: () => 1 / (1 / 12 + 1 / 6),
  54: () => (1 - 4 / 10) / (1 / 15),
  55: () => 1 / (1 / 20 + 1 / 30 - 1 / 60),
  56: () => 1 / (1 / 6 - 1 / 10),
  57: () => 600 / 5 / 8 * 3 * 12,
  58: () => solve(2, 40, t => close(t / 12 + (t - 2) / 18, 1)),
  59: () => 8000 * 1.25,
  60: () => 20000 * .85,
  61: () => 10000 * 1.4 * .75 - 10000,
  62: () => solve(5000, 10000, p => close(p * .8, 5000 * 1.12), 10),
  63: () => range(29).find(n => n * 12000 > 30 * 12000 * .8),
  64: () => solve(1000, 49000, a => close(a * .2 + (50000 - a) * .1, 8000), 1000),
  65: () => perms(range(6)).reduce((set, p) => set.add(p.slice(0, 2).join()), new Set()).size,
  66: () => { let c = 0; for (let m = 0; m < 128; m++) { const on = range(7).filter(i => m >> (i - 1) & 1); if (on.length === 3 && on.some(i => i > 4)) c++; } return c; },
  67: () => perms(range(5)).filter(p => near(p.indexOf(1), p.indexOf(2))).length,
  68: () => { let a = 0, b = 0; for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) { b++; if (i > 2 && j > 2) a++; } return a / b; },
  69: () => { let a = 0; for (const i of range(6)) for (const j of range(6)) if (i + j === 8) a++; return a / 36; },
  70: () => { let c = 0; for (let n = 100; n <= 999; n += 2) { const d = String(n); if (/^[0-4]{3}$/.test(d) && new Set(d).size === 3) c++; } return c; },
  71: () => .4 * .03 / (.6 * .02 + .4 * .03) * 100,
  72: () => { const s = SEQ(72); assert.ok(s.every((x, i) => x === null || x === 3 + 4 * i)); return 3 + 4 * s.indexOf(null); },
  73: () => { const s = SEQ(73); for (let i = 1; i < 5; i++) assert.equal(s[i] - s[i - 1], i); return s[4] + 5; },
  74: () => { const s = SEQ(74), x = s[3] + s[4]; for (let i = 2; i < 5; i++) assert.equal(s[i], s[i - 1] + s[i - 2]); assert.equal(s[6], s[4] + x); return x; },
  75: () => { const s = SEQ(75); for (let i = 1; i < 6; i++) assert.equal(s[i], i % 2 ? s[i - 1] * 2 : s[i - 1] - 2); return s[5] - 2; },
  76: () => { const s = SEQ(76); for (let i = 0; i < 7; i++) assert.equal(s[i], i % 2 ? 2 ** ((i + 1) / 2) : i + 1); return 2 ** 4; },
  77: () => { const s = SEQ(77); for (const i of [0, 3, 6]) assert.equal(s[i + 2], s[i] ** 2 + s[i + 1] ** 2); return s[9] ** 2 + s[10] ** 2; },
  79: () => { const t = table(79), w = sum(t.map(r => r[2])), all = sum(t.map(r => r[1] + r[2])); return Math.round(w / all * 1000) / 10; },
  80: () => { let won = 1000; for (let k = 1; k <= 250; k++) won += k <= 100 ? 100 : k <= 200 ? 150 : 200; return won; },
  82: () => sum(table(82).map(r => r[1] * r[2] / 100)),
  83: () => { const [a, b, c] = table(83); return (75 * (a[1] + b[1] + c[1]) - a[1] * a[2] - b[1] * b[2]) / c[1]; },
  85: () => (920 - 800) / 800 * 100,
  86: () => (1.2 * .9 - 1) * 100,
  88: () => solve(1, 499, m => close(m * 1.1 + (500 - m) * .95, 520)) * 1.1,
  90: () => { const [[, , a, b]] = table(90); return 300 * b / a; },
  118: () => { const need = {가: [], 나: ['가'], 다: ['가'], 라: ['다'], 마: ['나', '라']}, day = Object.fromEntries(table(118).map(r => [r[0], r[1]])); for (const r of rows(118)) assert.deepEqual(need[r[0]], r[2] === '없음' ? [] : r[2].split(', ')); const end = k => day[k] + Math.max(0, ...need[k].map(end)); return Math.max(...Object.keys(day).map(end)); },
  132: () => Math.min(15000, Math.ceil((165 - 30) / 10) * 500),
  133: () => Math.min(20, 12 + Math.floor(7 / 2)) - 5 - 3 * .5 - Math.floor(4 / 3) * .5,
  134: () => 2 * 20000 + 10000 + 3 * 25000 + Math.min(65000, 70000) + Math.min(82000, 70000) + 96000,
  136: () => { const late = due => Math.max(0, 20 - due); return 100 * (2 * late(2 + 14) + late(2 + 14 + 7)); },
  138: () => sum(rows(138).map(([, work, fee, end]) => (end === '예' ? Math.min(50, num(fee) * (/년/.test(work) ? .7 : .5)) : 0))),
  140: () => (60000 + Math.ceil((220 - 120) / 30) * 10000) * 1.2 * .7,
  141: () => Math.min(...range(20).concat(0).map(k => k * 5000 + Math.max(0, 130 - k * 11) * 500)),
  143: () => Math.ceil(240 / (6 * 60 / 15)),
  147: () => { const t = table(147), d = {회: t[0].slice(1), A: t[1].slice(1), B: t[2].slice(1)}, km = (a, b) => (a === '회' ? d.회['ABC'.indexOf(b)] : b === '회' ? d.회['ABC'.indexOf(a)] : a < b ? d[a]['ABC'.indexOf(b)] : d[b]['ABC'.indexOf(a)]); assert.equal(d.A[1], d.B[0]); return Math.min(...perms(['A', 'B', 'C']).map(p => ['회', ...p].reduce((s, x, i, a) => s + km(x, a[i + 1] || '회'), 0))); },
  148: () => (3000000 - 900000 - 200000 - 80 * 15000) / 80,
  157: () => [3, 8, 5, 10, 4].filter(x => x >= 5).length,
  160: () => { const s = sum([5, 2, 8, 1, 6].map((x, i) => x * [1, 3, 1, 3, 1][i])); return range(10).map(x => x - 1).find(x => (s + x) % 10 === 0); },
};

// ---------- 논리 문제: 번호 → () => {보기: 물음에 맞는가} ----------
const every = (worlds, preds) => { assert.ok(worlds.length, '되는 경우가 없음'); return Object.fromEntries(Object.entries(preds).map(([k, f]) => [k, worlds.every(f)])); };
// 모든 경우에서 같은 하나의 답이 나와야 하는 물음(가운데 앉은 사람 등)
const only = (worlds, answer) => { const got = [...new Set(worlds.map(answer))]; assert.equal(got.length, 1, `답이 하나가 아님: ${got}`); return pickOf(got[0]); };
const pickOf = answer => ({[answer]: true});
const line = names => perms([...names]).map(p => Object.fromEntries(p.map((x, i) => [x, i + 1])));
// 명제: 성질 k개를 가진 사람 종류(2^k) 가운데 어떤 종류가 있는지의 모든 경우. 바른 결론은 언제나 참, 틀린 보기는 저마다 성질마다 사람이 있어도 거짓일 수 있어야 한다.
function logic(k, premises, preds) {
  const kinds = Array.from({length: 2 ** k}, (_, m) => Array.from({length: k}, (_, i) => !!(m >> i & 1))), out = [];
  for (let m = 1; m < 2 ** kinds.length; m++) { const w = kinds.filter((_, i) => m >> i & 1); if (premises.every(p => p(w))) out.push(w); }
  const full = out.filter(w => Array.from({length: k}, (_, i) => w.some(x => x[i]) && w.some(x => !x[i])).every(Boolean));
  const a = every(out, preds), b = every(full, preds); assert.deepEqual(a, b); return a;
}
const all = (p, q) => w => w.every(x => !p(x) || q(x)), some = (p, q) => w => w.some(x => p(x) && q(x));
const is = i => x => x[i], not = i => x => !x[i];
// 참말·거짓말: 말 = (범인, 참말인가[]) → 참? 서로를 가리키는 말은 모든 참·거짓 짝을 넣어 맞는 것만 남긴다.
function liars(names, says, suspects, rule) {
  const out = []; for (const c of suspects) for (let m = 0; m < 2 ** names.length; m++) { const t = Object.fromEntries(names.map((x, i) => [x, !!(m >> i & 1)])); if (names.every(x => t[x] === says[x](c, t)) && rule(c, t)) out.push({c, t}); }
  return out;
}
const truths = t => Object.values(t).filter(Boolean).length, five = ['갑', '을', '병', '정', '무'];
const ring = (n, d) => (a, b) => { const x = Math.abs(a - b); return x === d || x === n - d; };
const best = (list, score) => { const top = Math.max(...list.map(score)), win = list.filter(x => score(x) === top); assert.equal(win.length, 1, '가장 큰 것이 둘 이상'); return pickOf(win[0][0]); };
const OPT = {
  78: () => { const [a, b, c] = table(78).map(r => r.slice(1)); return {'4월 세 역의 이용객을 합한 수는 1월보다 많다.': a[3] + b[3] + c[3] > a[0] + b[0] + c[0], '이용객이 다달이 늘어난 역은 두 곳이다.': [a, b, c].filter(r => r.every((x, i) => !i || x > r[i - 1])).length === 2, 'A역의 이용객은 2월에 가장 많다.': Math.max(...a) === a[1], '3월 B역의 이용객은 A역의 80%가 넘는다.': b[2] > a[2] * .8, 'C역의 이용객은 다달이 B역의 1.5배가 넘는다.': c.every((x, i) => x > b[i] * 1.5)}; },
  81: () => { const t = table(81), r = t.map(x => x[2] / x[1]), rest = t.map(x => x[1] - x[2]); return {'생산량에서 수출량이 차지하는 비율은 해마다 높아졌다.': !r.every((x, i) => !i || x > r[i - 1]), '생산량은 해마다 늘었다.': !t.every((x, i) => !i || x[1] > t[i - 1][1]), '2024년에는 생산량의 절반을 수출했다.': r[3] !== .5, '2025년 생산량은 2021년의 1.4배이다.': !close(t[4][1] / t[0][1], 1.4), '생산량에서 수출량을 뺀 값은 2025년에 가장 크다.': Math.max(...rest) !== rest[4] || rest.filter(x => x === rest[4]).length > 1}; },
  84: () => { const t = table(84), [a, b] = [1, 2].map(i => sum(t.map(r => r[i]))), [sub, bus, car] = t, drop = t.map(r => (r[1] - r[2]) / r[1]);
    const ok = [['ㄱ', sub[2] / b === .5], ['ㄴ', close(bus[1] / a - bus[2] / b, .025)], ['ㄷ', Math.max(...drop) === drop[2]], ['ㄹ', sub[2] - sub[1] === sum(t.slice(1).map(r => r[1] - r[2]))]]; assert.ok(car); return pickOf(ok.filter(x => x[1]).map(x => x[0]).join(', ')); },
  87: () => best(table(87), r => (r[2] - r[1]) / r[1]),
  89: () => pickOf(`합격률은 ${50 - 40}%p 높아졌고, 증가율은 ${(50 - 40) / 40 * 100}%이다.`),
  // 명제
  91: () => logic(3, [all(is(0), is(1)), all(is(1), is(2))], {'성실한 사람은 시간을 아낀다.': all(is(0), is(2)), '시간을 아끼는 사람은 성실하다.': all(is(2), is(0)), '계획을 세우는 사람은 성실하다.': all(is(1), is(0)), '성실하지 않은 사람은 시간을 아끼지 않는다.': all(not(0), not(2)), '시간을 아끼는 사람은 계획을 세운다.': all(is(2), is(1))}),
  92: () => logic(3, [all(is(0), is(1)), all(is(2), not(1))], {'운동을 하는 사람은 커피를 마시지 않는다.': all(is(2), not(0)), '커피를 마시지 않는 사람은 운동을 한다.': all(not(0), is(2)), '늦게 자는 사람은 커피를 마신다.': all(is(1), is(0)), '운동을 하지 않는 사람은 늦게 잔다.': all(not(2), is(1)), '늦게 자지 않는 사람은 운동을 한다.': all(not(1), is(2))}),
  93: () => logic(4, [all(is(0), not(1)), all(not(1), not(2)), all(is(3), is(2))], {'낚시를 좋아하는 사람은 등산을 좋아하지 않는다.': all(is(3), not(0)), '바다를 좋아하는 사람은 낚시를 좋아한다.': all(is(1), is(3)), '등산을 좋아하지 않는 사람은 바다를 좋아한다.': all(not(0), is(1)), '수영을 좋아하는 사람은 낚시를 좋아한다.': all(is(2), is(3)), '등산을 좋아하는 사람은 수영을 좋아한다.': all(is(0), is(2))}),
  // 밤에 일함 0, 피곤 1, 집중력 떨어짐 2: 보기를 전제 2로 넣었을 때 결론이 늘 따라 나오는가
  94: () => Object.fromEntries(Object.entries({'피곤한 직원은 모두 집중력이 떨어진다.': all(is(1), is(2)), '집중력이 떨어진 직원은 모두 피곤하다.': all(is(2), is(1)), '피곤하지 않은 직원은 집중력이 떨어지지 않는다.': all(not(1), not(2)), '밤에 일하지 않는 직원은 피곤하지 않다.': all(not(0), not(1)), '집중력이 떨어진 직원은 모두 밤에 일한다.': all(is(2), is(0))}).map(([k, p]) => [k, logic(3, [all(is(0), is(1)), p], {x: all(is(0), is(2))}).x])),
  95: () => logic(3, [all(is(0), is(1)), some(is(2), is(0))], {'어떤 신입 직원은 외국어 시험을 보았다.': some(is(2), is(1)), '모든 신입 직원은 외국어 시험을 보았다.': all(is(2), is(1)), '외국어 시험을 본 직원은 모두 기획팀이다.': all(is(1), is(0)), '기획팀 직원은 모두 신입 직원이다.': all(is(0), is(2)), '어떤 신입 직원은 외국어 시험을 보지 않았다.': some(is(2), not(1))}),
  96: () => logic(3, [all(is(1), is(0)), some(is(2), not(0))], {'현장에 들어갈 수 없는 신입 직원이 있다.': some(is(2), not(1)), '안전 교육을 받은 직원은 모두 현장에 들어갈 수 있다.': all(is(0), is(1)), '신입 직원은 모두 현장에 들어갈 수 없다.': all(is(2), not(1)), '현장에 들어갈 수 있는 신입 직원이 있다.': some(is(2), is(1)), '현장에 들어갈 수 없는 직원은 모두 신입 직원이다.': all(not(1), is(2))}),
  97: () => { const w = Array.from({length: 16}, (_, m) => [0, 1, 2, 3].map(i => !!(m >> i & 1))).filter(([a, b, c, d]) => (!a || b) && (c || !b) && (!d || !c) && a); return every(w, {'C는 참가하고 D는 참가하지 않는다.': x => x[2] && !x[3], 'B는 참가하지 않는다.': x => !x[1], 'D는 참가한다.': x => x[3], 'C와 D가 모두 참가한다.': x => x[2] && x[3], 'B와 C 가운데 한 사람만 참가한다.': x => x[1] !== x[2]}); },
  98: () => Object.fromEntries(Object.entries(logic(4, [all(is(0), is(1)), all(is(1), is(2)), all(is(3), not(2))], {'차분한 사람은 글쓰기를 좋아한다.': all(is(2), is(1)), '독서를 좋아하는 사람은 차분하다.': all(is(0), is(2)), '운동을 좋아하는 사람은 글쓰기를 좋아하지 않는다.': all(is(3), not(1)), '차분하지 않은 사람은 독서를 좋아하지 않는다.': all(not(2), not(0)), '차분한 사람은 운동을 좋아하지 않는다.': all(is(2), not(3))})).map(([k, v]) => [k, !v])),
  // 참말과 거짓말
  99: () => only(liars(['갑', '을', '병'], {갑: c => c === '갑', 을: c => c !== '을', 병: c => c !== '갑'}, ['갑', '을', '병'], (c, t) => truths(t) === 1), w => `${w.c} – ${Object.keys(w.t).find(x => w.t[x])}`),
  100: () => only(liars(five, {갑: c => c !== '갑', 을: c => c === '병', 병: (c, t) => !t.을, 정: c => c === '갑' || c === '무', 무: c => c !== '정'}, five, (c, t) => truths(t) === 4), w => w.c),
  101: () => { const w = liars(['A', 'B', 'C'], {A: (c, t) => !t.B, B: (c, t) => t.A === t.C, C: c => c}, [true, false], () => true); return pickOf(['A', 'B', 'C'].filter(x => w.every(y => !y.t[x])).join('와 ')); },
  102: () => { const b = ['빨강', '파랑', '노랑', '초록', '하양']; return only(liars(b, {빨강: c => c !== '빨강', 파랑: c => c === '초록', 노랑: c => c === '노랑', 초록: (c, t) => !t.파랑, 하양: c => c === '노랑' || c === '초록'}, b, (c, t) => truths(t) === 1), w => w.c); },
  103: () => only(liars(five, {갑: c => c !== '병', 을: c => c === '갑', 병: (c, t) => !t.정, 정: c => c !== '정', 무: c => c === '병'}, five, (c, t) => truths(t) === 3), w => w.c),
  104: () => only(liars(five, {갑: c => c.includes('정'), 을: c => !c.includes('무'), 병: (c, t) => !t.정, 정: c => !c.includes('정'), 무: c => c.includes('병')}, five.flatMap((a, i) => five.slice(i + 1).map(b => [a, b])), (c, t) => five.every(x => t[x] === !c.includes(x))), w => w.c.join(', ')),
  105: () => only(liars(five, {갑: c => '을정'.includes(c), 을: c => '갑무'.includes(c), 병: c => '갑을'.includes(c), 정: c => '을무'.includes(c), 무: (c, t) => !t.정}, five, (c, t) => truths(t) === 1), w => w.c),
  106: () => { const w = line('갑을병정').filter(r => [[r.갑 === 2, r.병 === 1], [r.을 === 1, r.정 === 4], [r.병 === 4, r.을 === 2], [r.정 === 4, r.을 === 3]].every(([a, b]) => a !== b)); assert.equal(w.length, 1); return every(w, {'병이 1등이다.': r => r.병 === 1, '갑이 2등이다.': r => r.갑 === 2, '을이 1등이다.': r => r.을 === 1, '을이 3등이다.': r => r.을 === 3, '정이 2등이다.': r => r.정 === 2}); },
  // 자리 배치
  107: () => only(line('ABCDE').filter(w => w.A === 1 && w.B === w.C + 1 && w.D < w.E && w.E !== 5), w => 'ABCDE'.split('').find(x => w[x] === 3)),
  108: () => { const side = ring(6, 1), face = ring(6, 3); return only(line('ABCDEF').filter(w => face(w.A, w.D) && side(w.B, w.A) && face(w.C, w.B) && !side(w.E, w.A)), w => 'ABCDEF'.split('').filter(x => side(w[x], w.E)).join('와 ')); },
  109: () => { const col = x => (x - 1) % 3, up = x => x < 4, face = (a, b) => a !== b && col(a) === col(b), side = (a, b) => up(a) === up(b) && near(col(a), col(b)); return only(line('ABCDEF').filter(w => w.A === 1 && face(w.A, w.B) && side(w.C, w.B) && face(w.D, w.E) && up(w.E)), w => 'ABCDEF'.split('').find(x => face(w[x], w.F))); },
  110: () => every(line('총기영인개').filter(w => w.총 === 1 && w.기 > w.영 && near(w.인, w.개) && w.영 !== 2), {'기획 부서는 5층에 있다.': w => w.기 === 5, '인사 부서는 2층에 있다.': w => w.인 === 2, '개발 부서는 3층에 있다.': w => w.개 === 3, '영업 부서는 3층에 있다.': w => w.영 === 3, '기획 부서는 개발 부서의 바로 위층에 있다.': w => w.기 === w.개 + 1}),
  111: () => every(line('갑을병정무빈').filter(w => w.갑 === 1 && w.병 === w.을 + 3 && near(w.빈, w.정) && !near(w.무, w.갑)), {'무는 6번 칸에 있다.': w => w.무 === 6, '빈칸은 3번이다.': w => w.빈 === 3, '정은 4번 칸에 있다.': w => w.정 === 4, '을은 3번 칸에 있다.': w => w.을 === 3, '병은 6번 칸에 있다.': w => w.병 === 6}),
  112: () => { const s = ring(5, 1), pair = (a, b) => w => s(w[a], w[b]); return every(line('ABCDE').filter(w => !s(w.A, w.B) && s(w.B, w.C) && !s(w.C, w.D) && s(w.A, w.E)), {'B와 D는 바로 옆에 앉았다.': pair('B', 'D'), 'A와 C는 바로 옆에 앉았다.': pair('A', 'C'), 'A와 D는 바로 옆에 앉았다.': pair('A', 'D'), 'C와 E는 바로 옆에 앉았다.': pair('C', 'E'), 'D와 E는 바로 옆에 앉았다.': pair('D', 'E')}); },
  113: () => { const fl = x => Math.ceil(x / 2), ho = x => (x % 2 ? 1 : 2), next = (a, b) => a !== b && fl(a) === fl(b); return only(line('갑을병정무기').filter(w => w.병 === 1 && next(w.정, w.병) && fl(w.갑) === 3 && w.을 === w.갑 - 2 && w.을 !== w.병 + 2 && next(w.무, w.을)), w => '갑을병정무기'.split('').find(x => fl(w[x]) === 3 && ho(w[x]) === 1)); },
  114: () => every(line('ABCDEF').filter(w => w.E === 1 && w.C === w.A + 2 && w.D === w.B + 1), {'A와 C 사이에는 F가 섰다.': w => w.F === w.A + 1 && w.F === w.C - 1, 'B는 앞에서 두 번째이다.': w => w.B === 2, 'C는 앞에서 네 번째이다.': w => w.C === 4, '맨 뒤에 선 사람은 D이다.': w => w.D === 6, 'D는 F의 바로 뒤에 섰다.': w => w.D === w.F + 1}),
  // 순서·일정
  115: () => only(line('ABCDEF').filter(w => w.C === 6 && w.A === w.B + 2 && w.D < w.B && w.E > w.A), w => 'ABCDEF'.split('').find(x => w[x] === 3)),
  116: () => every(line('ABCDE').filter(w => w.B < w.A && w.C === w.A + 1 && w.D === 5 && w.E !== 1), {'B가 가장 먼저 진료를 받는다.': w => w.B === 1, 'A가 두 번째로 진료를 받는다.': w => w.A === 2, 'C는 E보다 먼저 진료를 받는다.': w => w.C < w.E, 'E가 네 번째로 진료를 받는다.': w => w.E === 4, 'D는 C의 바로 다음이다.': w => w.D === w.C + 1}),
  117: () => only(line('ABCDE').filter(w => w.A !== 1 && w.A !== 5 && Math.abs(w.B - w.C) === 3 && w.D < w.A && w.E === w.A + 1), w => 'ABCDE'.split('').find(x => w[x] === 3)),
  119: () => { const busy = rows(119).flatMap(r => r.slice(1).map(x => parseInt(x, 10))), free = [9, 10, 11, 13, 14, 15, 16, 17].filter(x => !busy.includes(x)); assert.equal(free.length, 1); return pickOf(`${free[0]}~${free[0] + 1}시`); },
  120: () => Object.fromEntries(Q.get(120)[3].map(o => { const w = Object.fromEntries(o.split(' – ').map((x, i) => [x, i + 1])); return [o, w.A < w.B && w.C !== 1 && w.C !== 5 && near(w.D, w.E) && w.B !== 4]; })),
  121: () => { const day = x => Math.ceil(x / 2); return every(line('갑을병정무기').map(w => Object.fromEntries(Object.entries(w).map(([k, x]) => [k, day(x)]))).filter(w => w.병 === 3 && w.을 === w.무 && w.정 < w.갑), {'갑은 수요일에 쉰다.': w => w.갑 === 3, '을은 월요일에 쉰다.': w => w.을 === 1, '정은 화요일에 쉰다.': w => w.정 === 2, '무는 화요일에 쉰다.': w => w.무 === 2, '기는 수요일에 쉰다.': w => w.기 === 3}); },
  122: () => every(line('갑을병정무').filter(w => w.을 === w.갑 + 2 && w.병 !== 1 && w.병 !== 5 && w.정 < w.갑 && w.무 !== 5), {'을은 5등이다.': w => w.을 === 5, '갑은 2등이다.': w => w.갑 === 2, '병은 4등이다.': w => w.병 === 4, '정은 1등이다.': w => w.정 === 1, '무는 병보다 등수가 앞선다.': w => w.무 < w.병}),
  // 조건에 맞는 선택
  123: () => best(table(123), r => r[1] * 4 + r[2] * 4 + r[3] * 2),
  124: () => best(table(124).filter(r => r[1] >= 20 && r[2] === '없음' && r[3] <= 15), r => -r[3]),
  125: () => best(table(125), r => -(r[1] + Math.ceil(Math.max(0, 120 - r[2]) / 10) * 500 + Math.max(0, 7 - r[3]) * 2000)),
  126: () => best(rows(126).filter(r => { const [h, m] = r[1].split(':').map(Number), [, a, b] = /(\d+)시간(?: (\d+)분)?/.exec(r[2]); return at(h, m) + at(+a, +(b || 0)) + 20 <= at(12) - 10; }), r => -num(r[3])),
  127: () => best(table(127).filter(r => r[1] >= 3 && r[2] >= 80), r => r[2] + r[3]),
  128: () => best(rows(128), r => { const size = num(r[1]), price = num(r[1].split(' ')[1]), room = price * (4 / size) * 3 * (/3박부터 방값 20% 할인/.test(r[3]) ? .8 : 1); return -(room + (r[2] === '무료' ? 0 : num(r[2])) * 12); }),
  129: () => { const t = table(129), sets = Array.from({length: 32}, (_, m) => t.filter((_, i) => m >> i & 1)).filter(s => sum(s.map(r => r[1])) <= 10).map(s => [s.map(r => r[0]).join(', '), sum(s.map(r => r[2]))]); return best(sets, s => s[1]); },
  130: () => { const got = {}; for (const r of rows(130)) r.slice(1).forEach((x, i) => { got[x] = (got[x] || 0) + [5, 3, 1][i]; }); return best(Object.entries(got), x => x[1]); },
  131: () => best(table(131), r => -(r[1] + Math.max(0, 3000 - r[2]) * r[3])),
  // 규정 적용
  135: () => { const ok = rows(135).filter(([, d, tag, flaw, sale]) => (num(d) <= 7 && tag === '있음' && sale !== '할인') || (flaw === '있음' && num(d) <= 30)); assert.equal(ok.length, 1); return pickOf(ok[0][0]); },
  137: () => { const D = '월화수목금', ok = rows(137).filter(([, work, week]) => { const d = D.indexOf(week[0]), fri = 4; if (/개월/.test(work) && num(work) < 6) return false; if (/당직/.test(week)) return fri - d > 3; if (/출장/.test(week)) return fri - d !== 1; return !/휴가/.test(week); }); assert.equal(ok.length, 1); return pickOf(ok[0][0]); },
  139: () => { const d = x => Number(/월 (\d+)일/.exec(x)[1]), s = [...rows(139)].sort((a, b) => (b[1] === '맞음') - (a[1] === '맞음') || d(a[2]) - d(b[2]) || d(a[3]) - d(b[3])); return pickOf(s[2][0]); },
  // 자원관리 · 조직이해 · 정보 · 기술 가운데 셈할 수 있는 것
  142: () => { const t = new Date(Date.UTC(2027, 2, 5, 10) + (11.5 - 7) * 36e5), h = t.getUTCHours(); return pickOf(`${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시 ${t.getUTCMinutes()}분`); },
  149: () => { const buy = n => (n <= 100 ? '팀장' : n <= 500 ? '부장' : '대표'); return pickOf(`${buy(450)} – 부장`); },
  158: () => pickOf(['2611', '2', 'CH', String(37).padStart(3, '0')].join('-')),
  159: () => Object.fromEntries(Q.get(159)[3].map(o => [o, /도서/.test(o) && /어린이|청소년/.test(o) && !/만화/.test(o)])),
  163: () => pickOf([...table(163)].sort((a, b) => a[1].localeCompare(b[1], 'ko') || b[2] - a[2])[2][0]),
  164: () => { const s = 2.5 * 300 / 5; return pickOf(`${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}`); },
  169: () => { let x = 0, y = 0, dx = 1, dy = 0; for (const [k, n] of [['F', 3], ['L'], ['F', 2], ['R'], ['F', 1]]) { if (k === 'F') { x += dx * n; y += dy * n; } else [dx, dy] = k === 'L' ? [-dy, dx] : [dy, -dx]; } return pickOf(`(${x}, ${y})`); },
  170: () => { const on = [true, true, false, false], flip = (...a) => a.forEach(i => { on[i - 1] = !on[i - 1]; }); flip(1, 3); flip(1, 2, 3, 4); flip(2, 4); return pickOf(on.flatMap((x, i) => (x ? [i + 1] : [])).join(', ')); },
  172: () => best(table(172), r => r[1] * 2 + r[2] + r[3]),
};

test('자료: 196문제, 번호 차례·보기 5개·정답 번호·해설, 유형마다 6~9문제이고 문제가 한 번씩 쓰인다', () => {
  assert.equal(QUESTIONS.length, 196); assert.equal(LESSONS.length, 27);
  QUESTIONS.forEach((q, i) => { const at = `문제 ${i + 1}`; assert.equal(q[0], i + 1, at); assert.equal(q[3].length, 5, at); assert.equal(new Set(q[3].map(x => x.trim())).size, 5, at); assert.ok(Number.isInteger(q[4]) && q[4] >= 1 && q[4] <= 5 && q[2] && q[5], at); if (q[6]) for (const r of q[6].r) assert.equal(r.length, q[6].h.length, at); });
  assert.deepEqual(LESSONS.flatMap(c => c.q).sort((a, b) => a - b), QUESTIONS.map(q => q[0]));
  for (const c of LESSONS) { assert.ok(c.q.length >= 6 && c.q.length <= 9, c.t); assert.ok(c.s.length >= 3 && c.x.q && c.x.a && c.x.w, c.t); for (const n of c.q) assert.equal(M.areaOf(n), c.e, `문제 ${n}`); }
  assert.deepEqual(M.AREAS.map(([a]) => QUESTIONS.filter(q => M.areaOf(q[0]) === a).length), [40, 50, 50, 8, 8, 8, 8, 8, 8, 8]);
});

test('셈 문제: 다시 셈한 값과 같은 보기가 꼭 하나이고 그것이 정답', () => {
  for (const [n, f] of Object.entries(NUM)) { const [, , , opts, a] = Q.get(+n), v = f(), hit = opts.flatMap((o, i) => (Math.abs(num(o) - v) < 1e-6 ? [i + 1] : [])); assert.deepEqual(hit, [a], `문제 ${n}: 셈 ${v}, 보기 ${opts}`); }
});

test('논리·판단 문제: 모든 경우를 세어 물음에 맞는 보기가 꼭 하나이고 그것이 정답', () => {
  for (const [n, f] of Object.entries(OPT)) {
    const [, , , opts, a] = Q.get(+n); let got; try { got = f(); } catch (e) { e.message = `문제 ${n}: ${e.message}`; throw e; }
    // 답 하나를 구한 것(칸 하나)이 아니면 보기 다섯을 저마다 따져 보아야 한다.
    if (Object.keys(got).length > 1) assert.deepEqual(Object.keys(got).sort(), [...opts].sort(), `문제 ${n}: 보기마다 검산`);
    assert.deepEqual(opts.flatMap((o, i) => (got[o] ? [i + 1] : [])), [a], `문제 ${n}`);
  }
});

test('수리·문제해결은 한 문제도 빠짐없이 검산한다. 읽고 판단하는 문제는 정한 자리에만 있다', () => {
  const checked = new Set([...Object.keys(NUM), ...Object.keys(OPT)].map(Number)); assert.equal(checked.size, Object.keys(NUM).length + Object.keys(OPT).length);
  for (let n = 41; n <= 140; n++) assert.ok(checked.has(n), `문제 ${n} 검산 없음`);
  const eye = QUESTIONS.map(q => q[0]).filter(n => !checked.has(n));
  assert.deepEqual(eye, [...range(40), 144, 145, 146, 150, 151, 152, 153, 154, 155, 156, 161, 162, 165, 166, 167, 168, 171, ...range(24).map(x => x + 172)]);
});

test('정답 번호가 한쪽에 몰리지 않는다(전체 15~25%, 세 영역 저마다 40% 아래)', () => {
  const share = list => range(5).map(k => list.filter(q => q[4] === k).length / list.length);
  for (const x of share(QUESTIONS)) assert.ok(x >= .15 && x <= .25, String(share(QUESTIONS)));
  for (const [a] of M.AREAS.slice(0, 3)) for (const x of share(QUESTIONS.filter(q => M.areaOf(q[0]) === a))) assert.ok(x >= .1 && x <= .4, `${a} ${x}`);
});

test('정답이 길이로 티 나지 않는다: 정답 하나만 가장 긴 문제는 넷에 하나 아래, 둘째로 긴 보기보다 15% 넘게 길지 않다', () => {
  // 짧은 보기(숫자·이름)뿐인 문제는 길이가 뜻이 없어 뺀다.
  const long = QUESTIONS.filter(q => q[3].some(o => o.length >= 12)).map(([n, , , opts, a]) => [n, opts[a - 1].length, Math.max(...opts.filter((_, i) => i !== a - 1).map(o => o.length))]);
  const lead = long.filter(([, right, wrong]) => right > wrong); assert.ok(long.length > 80 && lead.length / long.length <= .25, `${lead.length}/${long.length}: ${lead.map(x => x[0])}`);
  assert.deepEqual(lead.filter(([, right, wrong]) => right > wrong * 1.15).map(x => x[0]), []);
});

test('말하는 이의 ‘나’와 사람 이름 ‘나’가 겹치지 않는다(참말·거짓말, 참가)', () => {
  // 이름을 가·나·다로 지으면 “나는 …”이 두 뜻으로 읽혀 답이 갈린다. 이 유형의 말하는 사람은 갑·을·병이나 A·B·C로 짓는다.
  for (const c of LESSONS.filter(c => ['명제', '참말과 거짓말', '자리 배치', '순서·일정'].includes(c.t))) for (const [at, text] of [[c.t, c.x.s], ...c.q.map(n => [n, Q.get(n)[1]])]) assert.doesNotMatch(text, /(^|\n)(· )?나(:|는 |가 )/, `${at}`);
});

test('모의: 세 영역 10문항씩 30, 열 영역 4문항씩 40. 다음 유형은 안 한 것 → 가장 오래된 것', () => {
  const [three, ten] = M.NCS_MOCKS.map(m => M.mockSet(M.cleanState(null), undefined, m.parts)), per = ids => M.AREAS.map(([a]) => ids.filter(n => M.areaOf(n) === a).length);
  assert.equal(new Set(three).size, 30); assert.deepEqual(per(three), [10, 10, 10, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(new Set(ten).size, 40); assert.deepEqual(per(ten), Array(10).fill(4));
  assert.equal(M.nextTopic({done: {0: {d: 5}}}, 3), 1); assert.equal(M.nextTopic({done: {0: {d: 5}, 1: {d: 3}, 2: {d: 4}}}, 3), 1);
  assert.equal(M.clockText(65.4), '1:05'); assert.equal(M.clockText(0), '0:00');
});
