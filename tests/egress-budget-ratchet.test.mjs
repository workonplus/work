// 받는 양 기준 문지기(이슈 #5560): 기준은 줄이기만 하고, 올리려면 까닭 한 줄이 새로 있어야 한다. 상한 견주기(helpers/egress-limit.mjs)도 함께 본다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loosened, unexplained, FILE} from './egress-budget-ratchet.mjs';
import {overBudget} from './app-e2e/helpers/egress-limit.mjs';
const base = {start: {stay: 100, requests: {stay: 10}, asks: {stay: ['a', 'b']}}, first: {total: 5}};
const change = edit => { const next = structuredClone(base); edit(next); return next; };
const why = (key, to, date = '2027-01-01') => ({date, key, to, why: '새 화면이 첫 목록을 한 번 받는다'});

test('줄이거나 새 칸을 더하는 것은 그대로 받는다', () => {
  assert.deepEqual(unexplained(base, base), []);
  assert.deepEqual(unexplained(base, change(b => { b.start.stay = 90; b.start.asks.stay = ['a']; b.start.back = 3; })), []);
});
test('늘어난 숫자·새로 묻는 곳·지운 칸은 까닭이 없으면 실패한다', () => {
  const next = change(b => { b.start.stay = 101; b.start.requests.stay = 11; b.start.asks.stay.push('c'); delete b.first.total; });
  assert.deepEqual(loosened(base, next), [{key: 'start.stay', to: 101}, {key: 'start.requests.stay', to: 11}, {key: 'start.asks.stay', to: 'c'}, {key: 'first.total', to: null}]);
  assert.equal(unexplained(base, next).length, 4);
  next.raised = [why('start.stay', 101), why('start.requests.stay', 11), why('start.asks.stay', ['c']), why('first.total', null)];
  assert.deepEqual(unexplained(base, next), []);
});
test('까닭은 이번 PR이 새로 적은 것이어야 하고, 숫자가 다르거나 빈 까닭이면 받지 않는다', () => {
  const next = change(b => { b.start.stay = 120; });
  assert.equal(unexplained(base, {...next, raised: [why('start.stay', 110)]}).length, 1);
  assert.equal(unexplained(base, {...next, raised: [{...why('start.stay', 120), why: '늘림'}]}).length, 1);
  assert.equal(unexplained({...base, raised: [why('start.stay', 120)]}, {...next, raised: [why('start.stay', 120)]}).length, 1, '전에 쓴 까닭은 다시 못 쓴다');
  assert.equal(unexplained({...base, raised: [why('start.stay', 100)]}, {...base, raised: []}).length, 1, '적어 둔 까닭은 지우지 않는다');
});
test('상한 견주기: 넘은 숫자·새로 묻는 곳·재지 못한 칸을 모두 알린다', () => {
  const limit = {stay: 100, requests: {stay: 10}, asks: {stay: ['a']}};
  assert.deepEqual(overBudget({stay: 100, requests: {stay: 10}, asks: {stay: ['a']}}, limit), []);
  assert.deepEqual(overBudget({stay: 101, requests: {stay: 11}, asks: {stay: ['a', 'x']}}, limit), ['stay: 101 > 100', 'requests.stay: 11 > 10', 'asks.stay: 새로 묻는 곳 x']);
  assert.deepEqual(overBudget({requests: {stay: 1}, asks: {stay: []}}, limit), ['stay: 재지 못함']);
});
test('기준 파일의 칸이 화면 시험이 재는 칸과 같다', () => {
  const {start} = JSON.parse(readFileSync(FILE, 'utf8'));
  assert.deepEqual(Object.keys(start), ['start', 'stay', 'back', 'start_and_round', 'second_round', 'back_late', 'requests', 'asks']);
  assert.deepEqual(Object.keys(start.requests), ['stay', 'back', 'round', 'second_round', 'back_late']);
  assert.deepEqual(Object.keys(start.asks), ['stay', 'back', 'back_late']);
  for (const list of Object.values(start.asks)) assert.deepEqual(list, [...new Set(list)].sort());
});
