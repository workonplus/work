// 탭끼리 나눠 쓰기(요청 4954번, app/tab-share.mjs): 같은 사람의 다른 탭이 든 것만 받고, 없거나 잠들었으면 기다리지 않는다. 네트워크 없음. 기기에 저장하지 않는 것은 browser-storage-audit이 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeShare} from '../app/tab-share.mjs';

function room() {
  const all = new Set();
  return () => { const me = {onmessage: null, asleep: false, sent: [], postMessage(data) { const copy = structuredClone(data); me.sent.push(copy); for (const c of all) if (c !== me && !c.asleep) setTimeout(() => c.onmessage?.({data: copy}), 1); }}; all.add(me); return me; };
}
const tab = (open, who, id) => { const channel = open(); return Object.assign(makeShare({channel, owner: () => who.now, id, hello: 15, give: 60}), {channel}); };

test('같은 사람의 탭이 든 것을 받고, 든 것이 없거나 다른 탭이 없으면 null', async () => {
  const open = room(), a = tab(open, {now: 'u:w'}, 'a'), b = tab(open, {now: 'u:w'}, 'b');
  assert.equal(await b.ask('list', {name: 'notes'}), null, '줄 것이 없음');
  a.serve('list', what => what.name === 'notes' ? [{id: 1}] : null);
  assert.deepEqual(await b.ask('list', {name: 'notes'}), [{id: 1}]);
  assert.equal(await b.ask('list', {name: 'x'}), null);
  const alone = tab(room(), {now: 'u:w'}, 'c'); assert.equal(await alone.ask('list', {name: 'notes'}), null);
});
test('주인이 다르거나 로그아웃했으면 주지도 받지도 않는다. 도는 사이 사람이 바뀌어도 버린다', async () => {
  const open = room(), who = {now: 'u:w'}, a = tab(open, who, 'a'), me = {now: 'u2:w'}, b = tab(open, me, 'b');
  a.serve('list', () => ['비밀']);
  assert.equal(await b.ask('list', {}), null);
  assert.ok(!JSON.stringify(a.channel.sent).includes('비밀'), '다른 사람 탭에는 값을 보내지도 않는다');
  me.now = ''; const before = b.channel.sent.length; assert.equal(await b.ask('list', {}), null); assert.equal(b.channel.sent.length, before);
  me.now = 'u:w'; const going = b.ask('list', {}); me.now = 'u3:w'; assert.equal(await going, null);
});
test('잠든 탭은 한 번만 기다리고, 닫힌 탭에는 묻지 않으며, 옮길 수 없는 값은 없는 것으로 본다', async () => {
  const open = room(), a = tab(open, {now: 'u:w'}, 'a'), b = tab(open, {now: 'u:w'}, 'b');
  a.serve('f', () => () => 1); await new Promise(r => setTimeout(r, 20));
  assert.equal(await b.ask('f', {}), null);
  a.channel.asleep = true;
  let at = performance.now(); assert.equal(await b.ask('f', {}), null); assert.ok(performance.now() - at >= 50);
  at = performance.now(); assert.equal(await b.ask('f', {}), null); assert.ok(performance.now() - at < 40, '잠든 탭에는 다시 묻지 않는다');
  a.channel.asleep = false; a.hi(); await new Promise(r => setTimeout(r, 5)); assert.equal(b.peers.size, 1);
  a.bye(); await new Promise(r => setTimeout(r, 5)); assert.equal(b.peers.size, 0);
});
test('다른 탭이 없다고 알면 조금도 기다리지 않는다(시계가 멈춰 있어도)', async () => {
  const alone = makeShare({channel: room()(), owner: () => 'u:w', id: 'a', others: Promise.resolve(false), hello: 1e9});
  assert.equal(await alone.ask('list', {}), null);
});
