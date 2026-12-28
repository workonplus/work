// GOALS-TAB: 생활 › 준비 칸의 계산·틀(app/goal-model.mjs, goal-templates.mjs). 가짜 값만.
// 지킬 것: 틀에 날짜가 없다(공식 날짜는 자료 파일에서, 회차가 지나면 쓰지 않음) · 이어 둔 할 일·일정은 번호만 · 늦어도 한 줄 글자뿐 · 기기 저장 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TEMPLATES, EXAM_PRESETS, shapeOf, startsOf, presetOf, firstBody, NO_DATE} from '../app/goal-templates.mjs';
import {B, officialDates, stepsOf, atOf, stepState, nextDate, summaryLine, checkCount, pace, paceText, nowDone, cleanBody, cleanName, bodyFits, groups, ddLabel, mdLabel, dateText, isDay, NOW_MAX} from '../app/goal-model.mjs';

const read = f => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8');
const FILE = JSON.parse(read('goal-exam-dates.json')), TODAY = '2026-12-24';
let n = 0; const uid = () => `u${++n}`;
const goal = (template, preset, start, extra = {}) => ({id: 'g', name: '가상 목표', template, preset: presetOf(template, preset), status: 'active', rev: 1, deleted_at: null, body: firstBody(template, preset, {start, today: TODAY, uid}), ...extra});
const off = (today = TODAY) => officialDates(FILE, 'tree_doctor', today).dates;

test('틀과 화면 코드에는 날짜가 박혀 있지 않다 — 공식 날짜는 자료 파일 한 곳', () => {
  for (const f of ['goal-templates.mjs', 'goal-model.mjs', 'goal-view.js', 'goal-data.js']) assert.doesNotMatch(read(f), /20\d\d-\d\d-\d\d/, f);
  assert.match(FILE.tree_doctor.read, /^\d{4}-\d{2}-\d{2}$/); assert.ok(FILE.tree_doctor.round); assert.ok(FILE.tree_doctor.source);
  const last = Object.values(FILE.tree_doctor.dates).flatMap(d => [d.a, d.b]).filter(Boolean).sort().at(-1);
  assert.equal(FILE.tree_doctor.until, last, 'until은 그 회차의 마지막 날짜');
  for (const tpl of TEMPLATES) for (const p of [null, ...EXAM_PRESETS.map(x => x.id)]) assert.doesNotMatch(JSON.stringify(firstBody(tpl.id, p, {today: 'T', uid})), /20\d\d-/);
});
test('공식 날짜: 회차 안에서는 자료 파일 값, 회차가 지나거나 자료가 없으면 모두 공고 확인', () => {
  const g = goal('exam', 'tree_doctor', 'edu');
  const steps = stepsOf(g, off());
  assert.deepEqual(steps.map(s => s.id), ['elig', 'pre', 'edu', 'e1', 'e2', 'lic']);
  assert.equal(dateText(steps[3].d[0], g), '1/4(월)~1/8(금)'); assert.equal(dateText(steps[3].d[1], g), '2/27(토)');
  assert.equal(dateText(steps[2].d[0], g), '공고 확인'); assert.equal(dateText(steps[1].d[1], g), '공고 확인'); assert.equal(dateText(steps[5].d[0], g), '공고 확인');
  for (const dates of [off('2027-09-11'), officialDates(null, 'tree_doctor', TODAY).dates, officialDates(FILE, 'other', TODAY).dates, officialDates({tree_doctor: {until: 'x', dates: {}}}, 'tree_doctor', TODAY).dates]) {
    assert.deepEqual(dates, {}); assert.ok(stepsOf(g, dates).flatMap(s => s.d).every(x => dateText(x, g) === '공고 확인'));
  }
  assert.equal(Object.keys(off('2027-09-10')).length, 7, '마지막 날짜 당일까지는 쓴다');
  // 모양이 틀린 자료는 버린다.
  assert.deepEqual(officialDates({k: {until: '2099-01-01', dates: {'e1.0': {a: '01/04'}, 'bad key': {a: '2027-01-01'}, 'e1.1': {a: '2027-02-27'}}}}, 'k', TODAY).dates, {'e1.1': {a: '2027-02-27'}});
});
test('사람이 정한 날짜가 공식 날짜보다 먼저이고, 지우면 공식 날짜로 돌아간다', () => {
  let g = goal('exam', 'tree_doctor', 'edu');
  g = {...g, body: B.date(g.body, 'e1.1', '2027-03-06', '')};
  assert.equal(stepsOf(g, off())[3].d[1].a, '2027-03-06'); assert.equal(stepsOf(g, off())[3].d[1].own, true);
  g = {...g, body: B.date(g.body, 'e1.1', '', '')};
  assert.equal(stepsOf(g, off())[3].d[1].a, '2027-02-27'); assert.equal(stepsOf(g, off())[3].d[1].own, false);
  assert.equal(B.date(g.body, 'edu.0', '2027-01-10', '2027-01-05').dates['edu.0'].b, undefined, '끝 날이 앞이면 버린다');
});
test('시작 단계에 따라 지금 단계·처음 값이 달라진다', () => {
  assert.deepEqual(startsOf('exam', 'tree_doctor').map(s => [s.id, s.at]), [['elig', 0], ['edu', 2], ['exam', 3]]);
  const a = goal('exam', 'tree_doctor', 'elig'), b = goal('exam', 'tree_doctor', 'edu'), c = goal('exam', 'tree_doctor', 'exam');
  assert.deepEqual([atOf(a), atOf(b), atOf(c)], [0, 2, 3]);
  assert.deepEqual([0, 1, 2, 3].map(i => stepState(b, i)), ['done', 'done', 'now', 'next']);
  assert.equal(c.body.prog[0].done, 150); assert.equal(a.body.prog[0].done, 0);
  assert.deepEqual([a, b, c].map(g => checkCount(g).done), [0, 2, 4]);
  assert.equal(atOf({...b, body: B.start(b.body, 'exam')}), 3);
  assert.equal(atOf({...b, body: {...b.body, start: '없는 값'}}), 0, '모르는 시작 단계는 첫 단계');
  // 다른 틀: 한 번에 한 칸.
  const j = goal('job'); assert.equal(atOf(j), 0); assert.equal(atOf({...j, body: B.advance(j.body, 5)}), 1); assert.equal(B.advance({at: 5}, 5).at, 5);
  assert.equal(shapeOf('blank').steps, null); assert.equal(goal('blank').body.steps.length, 1); assert.equal(NO_DATE.job, '날짜 없음');
});
test('다음 날짜: 지금 단계부터 앞으로 오늘 뒤 가장 가까운 것, 취업 틀은 아직 내지 않은 곳의 마감도', () => {
  const g = goal('exam', 'tree_doctor', 'edu');
  assert.deepEqual(nextDate(g, TODAY, off()), {a: '2027-01-04', label: '1차 원서·시험 접수 시작'});
  assert.deepEqual(nextDate(g, '2027-01-06', off()), {a: '2027-01-08', label: '1차 원서·시험 접수 마감'});
  assert.equal(nextDate(g, TODAY, {}), null);
  assert.equal(ddLabel('2027-01-04', TODAY), 'D-11'); assert.equal(ddLabel(TODAY, TODAY), 'D-DAY'); assert.equal(ddLabel('2026-12-20', TODAY), 'D+4'); assert.equal(mdLabel('2027-01-04'), '1/4(월)');
  let j = goal('job');
  j = {...j, body: B.appSave(B.appSave(j.body, null, {co: '가상물산', due: '2026-12-30', stage: 1}), null, {co: '예시식품', due: '2026-12-26', stage: 2})};
  assert.deepEqual(nextDate(j, TODAY), {a: '2026-12-30', label: '가상물산 서류 마감'}, '지원함(2) 뒤의 마감은 후보가 아니다');
  assert.equal(summaryLine(g, off()), '단계 3/6 양성기관 교육 · 이번 주 교육 듣기');
  assert.equal(summaryLine({...g, status: 'paused'}), '쉬는 중'); assert.equal(summaryLine({...g, status: 'done', body: B.done(g.body, '2026-12-24')}), '끝냄 12/24(목)');
});
test('진도: 끝 날이 없으면 한 주 양을 말하지 않고, 늦으면 한 줄 글자뿐 · 다시 나누면 뒤가 없어진다', () => {
  const body = {prog: [{n: '교육', u: '시간', done: 96, total: 150, step: 8, fixed: true}, {n: '가', u: '단원', done: 10, total: 60, step: 1}, {n: '나', u: '단원', done: 0, total: 40, step: 1}], plan: {from: '2026-10-05', to: '', base: 0}};
  assert.equal(pace({body}, TODAY), null);
  const g = {body: B.planTo(body, '2027-02-20', TODAY)};
  const p = pace(g, TODAY);
  assert.equal(p.unit, '단원'); assert.equal(p.left, 90); assert.equal(p.weeks, 9); assert.equal(p.perWeek, 10); assert.ok(p.behind > 0, '고정 줄(교육 시간)은 세지 않는다');
  assert.equal(paceText(p), `한 주 10단원 · 남은 9주 · 계획보다 ${p.behind}단원 뒤`);
  const again = {body: B.replan(g.body, TODAY)};
  assert.deepEqual(again.body.plan, {from: TODAY, to: '2027-02-20', base: 10});
  assert.equal(pace(again, TODAY).behind, 0); assert.equal(paceText(pace(again, TODAY)), '한 주 10단원 · 남은 9주');
  assert.equal(pace({body: {...g.body, prog: g.body.prog.map(x => ({...x, done: x.total}))}}, TODAY), null, '다 했으면 말하지 않는다');
  // 늘리기·줄이기는 0과 전체 사이.
  assert.equal(B.prog(body, 1, 1).prog[1].done, 11); assert.equal(B.prog(body, 2, -1).prog[2].done, 0); assert.equal(B.prog(body, 0, 100).prog[0].done, 150);
  // 탓하는 낱말·빨강을 만드는 값이 없다.
  assert.doesNotMatch((read('goal-view.js') + read('goal-model.mjs')).replace(/\/\/.*$/gm, ''), /밀림|연속 \d|늦었|streak/);
  assert.doesNotMatch(read('goals.css').replace(/\/\*[\s\S]*?\*\//g, ''), /danger|error|#[cdef][0-9a-f]0000|\bred\b/i);
});
test('지금 할 것은 셋까지, 이어 둔 할 일은 번호만 · 끝냄은 Google 값이 먼저', () => {
  let b = {now: []};
  for (const t of ['하나', '둘', '셋', '넷']) b = B.nowAdd(b, uid(), t);
  assert.equal(b.now.length, NOW_MAX); assert.equal(B.nowAdd(b, 'x', '   '), b);
  b = B.nowTask(b, 1, 'task-1');
  assert.deepEqual(b.now[1].task, {id: 'task-1'}); assert.equal(B.nowTask(b, 0, 'bad id with space'), b);
  assert.equal(nowDone(b.now[1], new Map([['task-1', 'completed']])), true); assert.equal(nowDone({...b.now[1], done: true}, new Map([['task-1', 'needsAction']])), false);
  assert.equal(nowDone({...b.now[1], done: true}, new Map()), true, 'Google이 모르는 할 일이면 이 줄의 값'); assert.equal(nowDone(b.now[0], null), false);
  assert.equal(B.nowUntask(b, 1).now[1].task, undefined);
});
test('서버로 보내기 전 손질: 아는 칸만, 이은 것은 번호만(제목·시간 사본 없음), 길이·개수 상한', () => {
  const dirty = {now: [{id: 'a', t: '  가짜   할 것 ', task: {id: 't1', title: '할 일 제목 사본', due: '2027-01-01', status: 'completed'}, done: 1, extra: 'x'}, {id: 'b', t: ''}, {id: 'c', t: '셋'}, {id: 'd', t: '넷'}, {id: 'e', t: '다섯'}],
    cal: {'e1.0': {id: 'ev1', summary: '일정 제목 사본', start: '2027-01-04T09:00'}, 'bad': {id: 'x'}}, dates: {'e1.0': {a: '2027-01-04', b: 'x'}, 'e1.1': {a: 'nope'}},
    links: [{k: 'note', id: 'n1', title: '노트 제목 사본'}, {k: 'web', id: 'u'}, {k: 'file', id: 'f 1'}], check: [{g: '서류', t: '가', s: 9}], prog: [{n: '가', u: '단원', done: 99, total: 10}],
    plan: {from: 'x', to: '2027-02-20', base: -3}, secret: 'x', apps: [{co: '가상물산', stage: 9}, {co: ''}], mocks: [{d: '2026-12-19', s: [101, -1, 50]}, {d: 'x', s: []}]};
  const out = cleanBody(dirty);
  assert.deepEqual(out.now, [{id: 'a', t: '가짜 할 것', done: true, task: {id: 't1'}}, {id: 'c', t: '셋'}]);
  assert.deepEqual(out.cal, {'e1.0': {id: 'ev1'}}); assert.deepEqual(out.dates, {'e1.0': {a: '2027-01-04'}}); assert.deepEqual(out.links, [{k: 'note', id: 'n1'}]);
  assert.deepEqual(out.check, [{g: '서류', t: '가', s: 2}]); assert.deepEqual(out.prog, [{n: '가', u: '단원', done: 10, total: 10, step: 1}]);
  assert.deepEqual(out.plan, {from: '', to: '2027-02-20', base: 0}); assert.equal(out.secret, undefined);
  assert.deepEqual(out.apps, [{co: '가상물산', pos: '', due: '', stage: 4, next: ''}]); assert.deepEqual(out.mocks, [{d: '2026-12-19', s: [100, 0, 50]}]);
  assert.doesNotMatch(JSON.stringify(out), /사본/);
  assert.equal(cleanName('  가상   목표 '), '가상 목표'); assert.equal(cleanName('가'.repeat(120)).length, 80);
  assert.equal(bodyFits(out), true); assert.equal(bodyFits({now: [{t: 'x'.repeat(100000)}]}), false);
  // 새 목표의 처음 내용은 손질을 지나도 그대로다(틀과 손질이 같은 모양을 쓴다).
  for (const [t, p, s] of [['exam', 'tree_doctor', 'edu'], ['exam', 'plain', null], ['job', null, null], ['blank', null, null]]) { const first = firstBody(t, p, {start: s, today: TODAY, uid}); assert.deepEqual(cleanBody(first), first, t + p); }
});
test('목록 묶음과 기기 저장 없음', () => {
  const rows = [{id: 1, status: 'active'}, {id: 2, status: 'paused'}, {id: 3, status: 'done'}, {id: 4, status: 'active', deleted_at: 'x'}];
  const g = groups(rows);
  assert.deepEqual([g.active, g.paused, g.done, g.trash].map(x => x.map(r => r.id)), [[1], [2], [3], [4]]);
  for (const f of ['goal-view.js', 'goal-data.js', 'goal-model.mjs', 'goal-templates.mjs']) assert.doesNotMatch(read(f), /(?:local|session)(?:Storage)|(?:indexed)(?:DB)|document\.cookie/, f);
  assert.equal(isDay('2027-01-04'), true); assert.equal(isDay('2027-13-01'), false); assert.equal(isDay('x'), false);
});
test('추가한 것은 모두 고치고 지울 수 있다: 점검 · 진도 · 모의고사 · 서류 · 단계 (옛 내용은 그대로 — 되돌리기용)', () => {
  const b = {check: [{g: '서류', t: '가', s: 2}, {g: '돈', t: '나', s: 1}], prog: [{n: '가', u: '장', done: 1, total: 3, step: 1}], mocks: [{d: '2026-12-19', s: [60]}, {d: '2026-12-05', s: [50]}],
    docs: [{n: '이력서', v: 3, d: '2026-12-20', used: 1}], steps: [{id: 'a', n: '하나', m: '', d: [{k: ''}]}, {id: 'b', n: '둘', m: '', d: [{k: ''}]}, {id: 'ab', n: '셋', m: '', d: [{k: ''}]}], at: 1,
    dates: {'a.0': {a: '2026-12-25'}, 'b.0': {a: '2026-12-26'}, 'ab.0': {a: '2026-12-27'}}, cal: {'a.0': {id: 'ev1'}, 'ab.0': {id: 'ev2'}}};
  const was = JSON.stringify(b);
  assert.deepEqual(B.checkSet(b, 0, {t: ' 새  글 '}).check[0], {g: '서류', t: '새 글', s: 2}); assert.deepEqual(B.checkSet(b, 1, {g: '서류'}).check[1], {g: '서류', t: '나', s: 1});
  assert.equal(B.checkSet(b, 0, {t: '  '}), b, '빈 글이면 그대로'); assert.deepEqual(B.checkDrop(b, 0).check, [b.check[1]]);
  assert.deepEqual(B.progDrop(b, 0).prog, []); assert.deepEqual(B.mockDrop(b, 0).mocks, [b.mocks[1]]);
  assert.deepEqual(B.mockSet(b, 1, '2026-12-24', ['70']).mocks, [{d: '2026-12-24', s: [70]}, b.mocks[0]], '날짜를 바꾸면 차례도 맞춘다'); assert.equal(B.mockSet(b, 1, '', ['70']), b);
  assert.deepEqual(B.docSave(b, 0, {n: '이력서', v: '4', d: '', used: '2'}).docs, [{n: '이력서', v: 4, d: '', used: 2}]); assert.equal(B.docSave(b, null, {n: '새 서류', v: 1}).docs.length, 2);
  assert.equal(B.docSave(b, 0, {n: ' '}), b); assert.deepEqual(B.docDrop(b, 0).docs, []);
  // 단계: 앞 단계를 지우면 지금 단계는 같은 단계를 가리키고, 그 단계의 날짜·일정 연결만 빠진다('a'를 지워도 'ab'는 남는다).
  const d = B.stepDrop(b, 0); assert.deepEqual(d.steps.map(x => x.id), ['b', 'ab']); assert.equal(d.at, 0); assert.deepEqual(Object.keys(d.dates), ['b.0', 'ab.0']); assert.deepEqual(Object.keys(d.cal), ['ab.0']);
  assert.equal(B.stepDrop({...b, at: 2}, 2).at, 1); assert.deepEqual([B.stepDrop({steps: [b.steps[0]], at: 0}, 0).steps, B.stepDrop({steps: [b.steps[0]], at: 0}, 0).at], [[], 0]); assert.equal(B.stepDrop(b, 9), b);
  assert.deepEqual(cleanBody(d).dates, d.dates); assert.equal(JSON.stringify(b), was, '옛 내용을 바꾸지 않는다');
});

test('기능 점검 12/28: 모의고사 점수는 적은 그대로 — 소수를 반올림하지 않고, 범위 밖은 저장 전에 가른다', async () => {
  const {scoreOk, B: b, cleanBody: clean} = await import('../app/goal-model.mjs');
  const body = b.mockAdd({}, '2026-12-19', ['72.6', '100', '0']);
  assert.deepEqual(body.mocks[0].s, [72.6, 100, 0]); assert.deepEqual(clean(body).mocks[0].s, [72.6, 100, 0]);
  for (const ok of ['0', '100', '72.6', '66.66']) assert.equal(scoreOk(ok), true, ok);
  for (const no of ['', '150', '-1', '100.5', '1e2', '72.666', '오십']) assert.equal(scoreOk(no), false, no);
});

test('화면 글: 목표 줄에서 온 값은 숫자 칸도 모두 esc를 거친다', () => {
  const view = read('goal-view.js');
  for (const raw of ['x.done', 'x.total', 'd.v', 'd.used', "m.s[j] ?? ''"]) assert.ok(!view.includes('${' + raw + '}'), raw);
});
