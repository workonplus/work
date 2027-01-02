// STUDY-TAB(설계 docs/design/study-tab.md): 셈 모듈·문제 자료·저장기.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import * as M from '../app/study-model.mjs';
import {LESSONS, QUESTIONS, YEARS, NOTES} from '../app/study/history-items.mjs';
import {READ, QA, INFO, OP, PHOTOS} from '../app/study/speak-items.mjs';
import {stateBox, askStudy} from '../app/study-data.js';

test('복습 간격: 틀리면 내일, 맞힐수록 멀어지고, 오늘까지인 것만 틀린 것부터', () => {
  const s = M.cleanState(null);
  M.mark(s, 'q1', true, 100); M.mark(s, 'q2', false, 100); M.mark(s, 'k0-1', false, 100);
  assert.deepEqual(s.box.q1, {b: 2, d: 107, w: 0}); assert.deepEqual(s.box.q2, {b: 0, d: 101, w: 1});
  assert.deepEqual(s.qs, {1: [1, 1], 2: [0, 1]});
  assert.deepEqual(M.due(s, 100), []); assert.deepEqual(M.due(s, 101), ['k0-1', 'q2']); assert.equal(M.due(s, 107).at(-1), 'q1');
  for (let i = 0; i < 9; i++) M.mark(s, 'q1', true, 107); assert.equal(s.box.q1.d, 137);
});

test('오답: 마지막 결과가 틀림이면 오답, 다시 맞히면 맞힌 것. 마지막으로 틀린 날과 고른 답이 남고, 모르는 것은 지어내지 않는다', () => {
  const s = M.cleanState(null), at = id => M.wrongList(s).find(r => r.id === id);
  M.mark(s, 'q1', true, 100, 3); M.mark(s, 'q2', false, 100, 4); M.mark(s, 'q3', false, 102, M.NO_IDEA); M.mark(s, 'k0-1', false, 102);
  assert.deepEqual(s.box.q1, {b: 2, d: 107, w: 0}, '틀린 적 없는 것에는 고른 답을 남기지 않는다');
  assert.deepEqual(M.wrongList(s).map(r => r.id), ['k0-1', 'q3', 'q2']); assert.deepEqual(at('q2'), {id: 'q2', w: 1, day: 100, a: 4, now: true}); assert.equal(at('k0-1').a, undefined);
  M.mark(s, 'q2', true, 105, 2); assert.deepEqual(s.box.q2, {b: 1, d: 108, w: 1, l: 100, a: 4}); M.mark(s, 'q2', true, 108); assert.deepEqual(at('q2'), {id: 'q2', w: 1, day: 100, a: 4, now: false});
  M.mark(s, 'q2', false, 120); assert.deepEqual(s.box.q2, {b: 0, d: 121, w: 2}, '이번에 고른 답을 모르면 지난번 답을 남겨 두지 않는다'); assert.equal(at('q2').now, true);
  s.box.q9 = {b: 3, d: 90, w: 2}; assert.deepEqual(at('q9'), {id: 'q9', w: 2, day: null, a: undefined, now: false}, '옛 기록: 그 뒤에 맞힌 것은 틀린 날을 모른다');
  assert.deepEqual(M.wrongList(s, id => id[0] === 'k').map(r => r.id), ['k0-1']);
});
test('오답 다시 풀기: 틀린 지 오래된 것부터, 같은 지문의 문제는 붙어서 차례대로', () => {
  const r = (topic, id, day) => ({topic, id, day, w: 1});
  assert.deepEqual(M.redoOrder([r('ncs', 's01-3', 9), r('plant', 'q1', 7), r('history', 'q1', 5), r('ncs', 's01-1', 3), r('ncs', 'q4', null)]).map(x => `${x.topic}/${x.id}`), ['ncs/q4', 'ncs/s01-1', 'ncs/s01-3', 'history/q1', 'plant/q1']);
});

test('자료: 문제마다 보기 5개·정답 번호·해설, 하루치가 가리키는 문제·연도가 모두 있고 문제가 한 번씩 쓰인다', () => {
  assert.equal(QUESTIONS.length, 150); assert.equal(YEARS.length, 100); assert.ok(NOTES.length > 0);
  QUESTIONS.forEach((q, i) => { assert.equal(q[0], i + 1); assert.equal(q[3].length, 5, `문제 ${i + 1}`); assert.equal(new Set(q[3]).size, 5, `문제 ${i + 1}`); assert.ok(q[4] >= 1 && q[4] <= 5 && q[5], `문제 ${i + 1}`); });
  assert.deepEqual(LESSONS.flatMap(c => c.q).sort((a, b) => a - b), QUESTIONS.map(q => q[0]));
  for (const c of LESSONS) { assert.ok(M.ERAS.some(e => e[0] === c.e), c.t); for (const y of c.y) assert.ok(YEARS[y - 1], c.t); }
});

test('모의: 시대마다 정한 수로 겹치지 않는 25문제', () => {
  const ids = M.mockSet(M.cleanState(null)); assert.equal(ids.length, M.MOCK_COUNT); assert.equal(new Set(ids).size, 25);
  for (const [era, , count] of M.ERAS) assert.equal(ids.filter(n => M.eraOf(n) === era).length, count, era);
});

test('말하기: 문항 번호·준비·답변 시간이 정해진 대로이고 사진 파일이 모두 있다', () => {
  const all = [...M.makeSpeak.read({id: 'r', text: 'x'}), ...M.makeSpeak.photo({id: 'p', src: 's'}), ...M.makeSpeak.qa({id: 'q', ...QA[0]}), ...M.makeSpeak.info({id: 'i', ...INFO[0]}), ...M.makeSpeak.op({id: 'o', text: 'x'})];
  assert.deepEqual(all.map(x => [x.no, x.prep, x.ans]), [[1, 45, 45], [3, 45, 30], [5, 3, 15], [6, 3, 15], [7, 3, 30], [8, 3, 15], [9, 3, 15], [10, 3, 30], [11, 45, 60]]);
  assert.ok(READ.length && OP.length); for (const u of PHOTOS) assert.ok(existsSync(new URL(u)), String(u));
  // 사진 문제에는 장면을 적은 글이 딸리지 않는다(사진 주소뿐).
  for (const u of PHOTOS) assert.match(String(u), /\/photos\/[a-z-]+\.jpg$/);
});

test('소리 크기 → 입 떼기·끝난 때·멈춤. 쉬지 않고 말해도 재고, 조용하면 null', () => {
  const quiet = n => Array(n).fill(.002), loud = n => Array(n).fill(.1);
  assert.deepEqual(M.speechTimes([...quiet(10), ...loud(50), ...quiet(20), ...loud(20), ...quiet(50)], 15), {start: 1, end: 10, pause: 2});
  assert.deepEqual(M.speechTimes(loud(150), 15), {start: 0, end: 15, pause: 0});
  assert.deepEqual(M.speechTimes(quiet(150), 15), {start: null, end: null, pause: null});
});

const rtOf = rows => ({context: {read: () => ({workspace: {id: 'w1'}})}, api: async (url, o = {}) => {
  if (!o.method) return rows.length ? [structuredClone(rows[0])] : [];
  if (o.method === 'POST') { if (rows.length) throw new Error('duplicate'); rows.push({item: 'state', rev: 1, body: o.body.body}); return [structuredClone(rows[0])]; }
  if (Number(/rev=eq\.(\d+)/.exec(url)[1]) !== rows[0].rev) return [];
  rows[0] = {...rows[0], body: o.body.body, rev: o.body.rev}; return [structuredClone(rows[0])];
}});
test('저장기: 다른 기기가 먼저 고쳤으면 그 값 위에 내 고침을 다시 얹는다', async () => {
  const rows = [], a = stateBox('history', M.cleanState, {rt: rtOf(rows)}), b = stateBox('history', M.cleanState, {rt: rtOf(rows)});
  await a.load(); await b.load();
  a.change(v => { v.done[0] = {d: 1, ok: 1, all: 1}; }); await a.flush();
  b.change(v => { v.done[1] = {d: 1, ok: 1, all: 1}; }); await b.flush();
  a.change(v => { v.done[2] = {d: 1, ok: 1, all: 1}; }); await a.flush();
  assert.deepEqual(Object.keys(rows[0].body.done), ['0', '1', '2']); assert.equal(a.dirty || b.dirty, false);
});

test('AI 답이 실패하면 던지지 않고 한 줄로 돌려준다', async () => {
  assert.deepEqual(await askStudy({}, {rt: {}, call: async () => ({ok: false, code: 'daily_limit'})}), {ok: false, message: '오늘 AI를 쓸 수 있는 횟수를 다 썼어요'});
  assert.equal((await askStudy({}, {rt: {}, call: async () => { throw new Error('x'); }})).ok, false);
});

test('공부 글 번호: 이름마다 다르고 늘 같으며 과목을 되읽을 수 있다(밑줄·메모 표의 번호 칸 모양)', async () => {
  const {cleanSource} = await import('../app/text-highlights-model.mjs'), {isMemoTarget} = await import('../app/memo-model.mjs');
  const {RELICS} = await import('../app/study/history-stories.mjs'), {ITEMS} = await import('../app/study/plant-items.mjs'), ncs = await import('../app/study/ncs-items.mjs');
  const items = {history: [...QUESTIONS.map(q => `q${q[0]}`), ...LESSONS.flatMap((c, i) => c.k.map((_, j) => `k${i}-${j}`)), ...Object.keys(RELICS).map(x => `p${x}`)],
    ncs: [...ncs.QUESTIONS.map(q => `q${q[0]}`), ...M.NCS_SETS.flatMap(x => [`set-${x.id}`, ...x.q])], plant: ITEMS.map(x => `q${x[0]}`)};
  const names = {history: [...LESSONS.map((_, i) => `lesson-${i + 1}`), ...NOTES.map((_, i) => `note-${i + 1}`)], ncs: ncs.LESSONS.map((_, i) => `lesson-${i + 1}`), plant: ['tips', 'twins']};
  const seen = new Set(); let count = 0;
  for (const topic of M.MARK_TOPICS) for (const name of [...names[topic], ...items[topic].flatMap(x => [x, M.whyName(x)])]) {
    const id = M.studyId(topic, name); count++; seen.add(id);
    assert.equal(M.studyTopicOf(id), topic, name); assert.equal(M.studyId(topic, name), id);
    assert.ok(cleanSource({type: 'study', id}), name); assert.ok(isMemoTarget('study', id), name);
  }
  assert.equal(seen.size, count, '겹치는 번호 없음'); assert.ok(count > 900);
  // 값이 바뀌면 이미 남긴 밑줄·댓글이 제 글을 잃는다: 셈을 고치지 않는다.
  assert.equal(M.studyId('history', 'lesson-3'), '57d00001-3799-490c-8e04-a35e39835284');
  assert.equal(M.studyId('speaking', 'x'), ''); assert.equal(M.studyId('plant', ''), '');
  for (const id of ['', 'x', '57d00000-3799-490c-8e04-a35e39835284', '57d00009-3799-490c-8e04-a35e39835284', 'e5000000-0000-4000-8000-000000000001']) assert.equal(M.studyTopicOf(id), '', id);
});

test('노트 폴더로 읽는 과목: 권·과는 숫자 차례(10과가 2과 앞에 오지 않는다), 목차가 먼저, 번호 없는 노트는 그 밖', () => {
  const titles = ['가상과목 1권 10과 · 열', '가상과목 1권 2과 · 둘', '가상과목 1권 목차 · 차례', '가상과목 0권 1과 · 처음', '용어 모음', '가상과목 2권 · 머리말', '가상과목 1권 2과: 둘 다시', '가상과목 12권 1과 - 끝'];
  const shelf = M.noteShelf(titles.map((title, i) => ({id: `n${i}`, title})));
  assert.deepEqual(shelf.map(g => [g.name, g.rows.map(r => `${M.notePlace(r)}|${r.name}`)]), [['0권', ['0권 1과|처음']], ['1권', ['1권 목차|차례', '1권 2과|둘', '1권 2과|둘 다시', '1권 10과|열']], ['2권', ['2권|머리말']], ['12권', ['12권 1과|끝']], ['그 밖', ['|용어 모음']]]);
  assert.deepEqual(M.noteLine(''), {vol: 1e9, ch: 1e9, no: '', name: '제목 없음'}); assert.deepEqual(M.noteShelf(null), []);
});
test('진도 줄의 노트 폴더 칸: 폴더 번호·마지막 과·읽은 날만 두고, 모양이 틀린 값은 버린다', () => {
  const F = 'f5740000-0000-4000-8000-000000000001', N = 'e5740000-0000-4000-8000-000000000001';
  assert.deepEqual(M.cleanState(null).lib, {folder: '', last: '', read: {}, split: 0});
  assert.deepEqual(M.cleanState({lib: {folder: F, last: N, read: {[N]: 20457, x: 1, [F]: '어제'}, name: '가상 폴더', split: 0.3}}).lib, {folder: F, last: N, read: {[N]: 20457}, split: 0.3});
  assert.deepEqual(M.cleanLib({folder: '가상 폴더', last: 3, read: [], split: 7}), {folder: '', last: '', read: {}, split: 0});
});

test('과목 폴더 저절로 잇기: 과목 폴더가 모인 곳이 하나이고 그 과목 폴더가 하나뿐일 때만, 애매하면 잇지 않는다', () => {
  const f = (id, name, parent_id = null) => ({id, name, parent_id}), home = [f('home', '가상 공부'), f('h', '한국사 가상', 'home'), f('p', '식물보호 가상 노트', 'home'), f('t', ' 텔레마케팅관리사 가상', 'home')];
  assert.equal(M.guessLibFolder(home, 'plant'), 'p'); assert.equal(M.guessLibFolder(home, 'history'), 'h'); assert.equal(M.guessLibFolder(home, 'tele'), 't');
  assert.equal(M.guessLibFolder(home, 'ncs'), ''); assert.equal(M.guessLibFolder([], 'plant'), ''); assert.equal(M.guessLibFolder(null, 'plant'), '');
  // 과목 폴더 하나만 덩그러니: 다른 뜻의 폴더일 수 있어 잇지 않는다.
  assert.equal(M.guessLibFolder([f('x', '식물 사진')], 'plant'), ''); assert.equal(M.guessLibFolder([f('home', '가상'), f('p', '식물보호', 'home'), f('z', '가상 자료', 'home')], 'plant'), '');
  // 같은 곳에 그 과목 폴더가 둘: 사용자가 고른다.
  assert.equal(M.guessLibFolder([...home, f('p2', '식물 병 사진', 'home')], 'plant'), ''); assert.equal(M.guessLibFolder([...home, f('p2', '식물 병 사진', 'home')], 'history'), 'h');
  // 모인 곳이 둘(같은 수): 어느 쪽인지 모른다. 다른 곳에 같은 이름이 더 있어도 모인 곳이 하나면 그곳 것.
  assert.equal(M.guessLibFolder([...home, f('b', '가상 보관'), f('h2', '한국사 옛것', 'b'), f('p3', '식물보호 옛것', 'b'), f('t2', '텔레 옛것', 'b')], 'plant'), '');
  assert.equal(M.guessLibFolder([...home, f('p4', '식물보호 따로')], 'plant'), 'p');
});
