// 기능 점검 12/28: 습관 '했음' 줄·기록 줄이 1,000개를 넘어도 최근 것이 빠지지 않는다.
// 서버는 한 번에 1,000줄까지만 준다(limit을 크게 적어도). 예전에는 날짜 오름차순 한 번 읽기라 넘치면 가장 최근 줄부터 잘렸다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readRepeat, readEntries} from '../app/repeat-data.js';

const MAX = 1000; // 서버가 한 번에 주는 줄 수
const day = n => new Date(Date.UTC(2025, 0, 1 + n)).toISOString().slice(0, 10);
// PostgREST 흉내: order 그대로 두고 offset·limit을 지키되 한 번에 MAX줄까지만.
function server({checks = [], entries = [], fail = null}) {
  const calls = [];
  const api = async path => {
    calls.push(path);
    const u = new URL(path, 'https://x.test'), q = u.searchParams;
    if (fail?.(path)) throw new Error('읽지 못함');
    if (u.pathname.endsWith('/app_repeat_tracks')) return [{id: 't1', name: '가상 걷기'}];
    const rows = u.pathname.endsWith('/app_repeat_checks') ? checks : entries;
    const offset = Number(q.get('offset') || 0), limit = Math.min(Number(q.get('limit') || MAX), MAX);
    return rows.slice(offset, offset + limit);
  };
  return {calls, rt: {api, context: {read: () => ({workspace: {id: 'ws'}})}}};
}

test('했음 줄이 1,000개를 넘어도 가장 최근 날까지 모두 읽는다', async () => {
  const checks = Array.from({length: 2350}, (_, i) => ({track_id: `t${i % 3}`, day: day(Math.floor(i / 3)), num: null, minutes: null, memo: null}));
  const s = server({checks});
  const got = await readRepeat({from: day(0), to: day(800)}, s.rt);
  assert.equal(got.ok, true);
  assert.equal(got.checks.length, 2350);
  assert.equal(got.checks.at(-1).day, checks.at(-1).day, '가장 최근 줄이 들어 있다');
  // 쪽마다 차례가 흔들리지 않게 유일한 차례(day, track_id)로 읽는다
  for (const path of s.calls.filter(p => p.includes('app_repeat_checks'))) assert.match(path, /order=day\.asc,track_id\.asc/);
});

test('줄이 적으면 지금처럼 한 번만 묻는다', async () => {
  const s = server({checks: [{track_id: 't1', day: day(1)}]});
  await readRepeat({from: day(0), to: day(10)}, s.rt);
  assert.equal(s.calls.filter(p => p.includes('app_repeat_checks')).length, 1);
});

test('쪽 하나라도 못 읽으면 일부만 보이지 않고 전체가 실패다', async () => {
  const checks = Array.from({length: 1500}, (_, i) => ({track_id: 't1', day: day(i)}));
  const s = server({checks, fail: p => p.includes('app_repeat_checks') && p.includes('offset=1000')});
  assert.equal((await readRepeat({from: day(0), to: day(1600)}, s.rt)).ok, false);
});

test('기록 줄(세트·식사·걸음)도 1,000개를 넘으면 이어 읽는다', async () => {
  const entries = Array.from({length: 1203}, (_, i) => ({id: `e${i}`, track_id: 't1', day: day(i), kind: 'sets', data: {}, updated_at: 'x'}));
  const s = server({entries});
  const got = await readEntries({from: day(0), to: day(1300), kinds: ['sets'], look: true}, s.rt);
  assert.equal(got.length, 1203);
  assert.equal(got.at(-1).id, 'e1202');
  for (const path of s.calls) assert.match(path, /order=day\.asc,sort\.asc,created_at\.asc,id\.asc/);
});
