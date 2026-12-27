// SPEEDNAV(요청 #4488): 여러 쪽 읽기 한 곳(app/page-reads.mjs) — 앞뒤로 기다리는 단계 수를 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readPages, eachLane, LANES} from '../app/page-reads.mjs';
const server = (total, size) => {
  const state = {calls: [], steps: 0, open: 0};
  const read = async offset => {
    state.calls.push(offset);
    if (!state.open++) state.steps++;
    await new Promise(r => setTimeout(r, 5));
    state.open--;
    return Array.from({length: Math.max(0, Math.min(size, total - offset))}, (_, i) => offset + i);
  };
  return {state, read};
};
const list = n => Array.from({length: n}, (_, i) => i);

test('한 쪽이 안 차면 한 번만 묻는다', async () => {
  const {state, read} = server(99, 100);
  assert.deepEqual(await readPages(read, {size: 100}), list(99));
  assert.deepEqual(state.calls, [0]);
});
test('1250줄(13쪽)은 앞뒤 세 단계 안에, 순서 그대로', async () => {
  const {state, read} = server(1250, 100);
  assert.deepEqual(await readPages(read, {size: 100}), list(1250));
  assert.ok(state.steps <= 3, `단계 ${state.steps}`);
});
test('같은 열쇠로 다시 읽으면 전에 센 쪽 수를 처음부터 함께 묻는다(한 단계), 줄이 늘어도 빠지지 않는다', async () => {
  await readPages(server(650, 100).read, {size: 100, key: 'k'});
  const again = server(650, 100);
  assert.deepEqual(await readPages(again.read, {size: 100, key: 'k'}), list(650));
  assert.equal(again.state.steps, 1); assert.equal(again.state.calls.length, 7);
  const more = server(900, 100);
  assert.deepEqual(await readPages(more.read, {size: 100, key: 'k'}), list(900));
});
test('쪽이 오는 대로 딸린 것을 이어 물을 수 있다', async () => {
  const seen = [];
  await readPages(server(250, 100).read, {size: 100, onPage: (rows, page) => seen.push([page, rows.length])});
  assert.deepEqual(seen.sort(), [[0, 100], [1, 100], [2, 50]]);
});
test('한 쪽이라도 실패하면 전체가 실패한다', async () => {
  const {read} = server(1000, 100);
  await assert.rejects(readPages(async o => { if (o === 300) throw new Error('끊김'); return read(o); }, {size: 100}), /끊김/);
  await assert.rejects(readPages(async () => null, {size: 100}), /읽지 못했어요/);
});
test('묶음 여럿은 정한 개수씩 함께, 순서 그대로', async () => {
  let now = 0, top = 0;
  assert.deepEqual(await eachLane(list(20), async n => { top = Math.max(top, ++now); await null; now--; return n * 2; }), list(20).map(n => n * 2));
  assert.equal(top, LANES);
});
