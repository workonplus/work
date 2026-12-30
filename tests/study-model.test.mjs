// STUDY-TAB(설계 docs/design/study-tab.md): 셈 모듈·문제 자료·저장기.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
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

test('기기 저장이 없다', () => {
  for (const f of ['study-view.js', 'study-data.js', 'study/speak.js', 'study/history.js', 'study/mic.js']) assert.doesNotMatch(readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8'), /localStorage|sessionStorage|indexedDB/, f);
});
