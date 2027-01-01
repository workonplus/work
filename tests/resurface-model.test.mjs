// READ-밑줄다시보기(요청 4214, 5줄로 요청 #4294): 홈 '다시 볼 밑줄' 고르기 규칙(app/resurface-model.mjs). 글·id는 모두 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {itemKey, addDays, readResurface, savedResurface, currentKeys, poolOf, pickResurface, markSeen, addSkip, KEY_RE, PICK_COUNT, SEEN_DAYS, SEEN_KEYS_MAX, SKIP_MAX} from '../app/resurface-model.mjs';

const C = (n, source = `s${n}`) => ({key: itemKey('h', `id-${n}`), source, n});
const CANDS = Array.from({length: 16}, (_, i) => C(i + 1));
const EMPTY = readResurface(null);
const keysOf = r => r.picks.map(c => c.key).sort();

test('줄 수는 5줄 한 곳(PICK_COUNT) — 본 기록 상한은 14일 × 5줄 = 70', () => {
  assert.equal(PICK_COUNT, 5);
  assert.equal(SEEN_DAYS, 14);
  assert.equal(SEEN_KEYS_MAX, 70);
});

test('열쇠는 8자 소문자 영문·숫자, 같은 id면 같고 종류가 다르면 다르다', () => {
  assert.match(itemKey('h', 'a'), KEY_RE);
  assert.equal(itemKey('h', 'a'), itemKey('h', 'a'));
  assert.notEqual(itemKey('h', 'a'), itemKey('m', 'a'));
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('무작위 5줄 — 같은 날은 몇 번을 다시 골라도(새로고침·다른 기기) 같은 5줄, 날이 바뀌면 다르다', () => {
  const a = pickResurface(CANDS, EMPTY, '2026-12-12'), b = pickResurface([...CANDS].reverse(), EMPTY, '2026-12-12');
  assert.equal(a.picks.length, 5);
  assert.deepEqual(keysOf(a), keysOf(b)); // 후보 차례가 달라도(다른 기기) 같다
  const days = new Set(Array.from({length: 10}, (_, i) => keysOf(pickResurface(CANDS, EMPTY, addDays('2026-12-01', i))).join()));
  assert.ok(days.size > 1, '날마다 다른 5줄이 나온다');
  // 오래 못 본 것 먼저가 아니다: 아주 오래전에 본 줄과 한 번도 안 본 줄이 같은 확률(본 날이 섞는 차례에 들지 않음).
  const old = {seen: {'2026-01-01': [CANDS[0].key]}, skip: []};
  assert.deepEqual(keysOf(pickResurface(CANDS, old, '2026-12-12')), keysOf(a));
});

test('본 기록을 적은 뒤에도 그날은 같은 5줄 — 본 것으로 빠지지 않는다', () => {
  const day = '2026-12-12', first = pickResurface(CANDS, EMPTY, day);
  const rec = markSeen(EMPTY, day, first.picks.map(c => c.key));
  assert.deepEqual(currentKeys(rec, day).sort(), keysOf(first));
  assert.deepEqual(keysOf(pickResurface(CANDS, rec, day)), keysOf(first));
  assert.equal(markSeen(rec, day, first.picks.map(c => c.key)), null); // 같은 줄은 다시 쓰지 않음
  // 다음 날: 어제 본 5줄은 빠진다(14일 안에 본 것).
  const next = pickResurface(CANDS, rec, '2026-12-13');
  for (const c of next.picks) assert.ok(!keysOf(first).includes(c.key));
  // 15일 뒤에는 다시 후보.
  assert.equal(poolOf(CANDS, rec, '2026-12-27').length, 16);
  assert.equal(poolOf(CANDS, rec, '2026-12-26').length, 11);
});

test('[↻ 다른 것] = 지금 5줄 빼고 다음 5줄, 넘긴 줄은 그날 다시 안 나오고 새로 고쳐도 바꾼 5줄 그대로', () => {
  const day = '2026-12-12', first = pickResurface(CANDS, EMPTY, day);
  let rec = markSeen(EMPTY, day, first.picks.map(c => c.key));
  const other = pickResurface(CANDS, rec, day, {other: true});
  assert.equal(other.picks.length, 5);
  for (const c of other.picks) assert.ok(!keysOf(first).includes(c.key));
  rec = markSeen(rec, day, other.picks.map(c => c.key));
  assert.deepEqual(keysOf(pickResurface(CANDS, rec, day)), keysOf(other));
  const third = pickResurface(CANDS, rec, day, {other: true});
  for (const c of third.picks) assert.ok(![...keysOf(first), ...keysOf(other)].includes(c.key));
  assert.equal(third.picks.length, 5); // 16줄 = 5 + 5 + 5(+1 남음)
  assert.equal(pickResurface(CANDS, rec, day).more, true);
});

test('빼는 것: 다시 안 보기 · 같은 글은 하루 한 줄 · 후보가 적으면 있는 만큼, 없으면 0', () => {
  const day = '2026-12-12', first = pickResurface(CANDS, EMPTY, day);
  const gone = first.picks[0].key;
  let rec = markSeen(EMPTY, day, first.picks.map(c => c.key));
  rec = addSkip(rec, gone);
  const after = pickResurface(CANDS, rec, day);
  assert.equal(after.picks.length, 5);
  assert.ok(!after.picks.some(c => c.key === gone));
  assert.equal(after.picks.filter(c => keysOf(first).includes(c.key)).length, 4); // 나머지 넷은 그대로, 빈 자리만 채움
  assert.ok(!poolOf(CANDS, rec, '2027-02-01').some(l => l.key === gone)); // 다시 안 보기는 날이 지나도 빠짐
  // 같은 글(source)의 줄 넷 → 하루 한 줄.
  const same = [C(1, 'x'), C(2, 'x'), C(3, 'x'), C(4, 'x'), C(5, 'y')];
  assert.equal(pickResurface(same, EMPTY, day).picks.length, 2);
  // [↻]로 넘긴 글의 다른 줄도 그날은 나오지 않는다(같은 글은 하루 한 줄).
  const pairs = Array.from({length: 24}, (_, i) => C(i + 1, `p${Math.floor(i / 2)}`)); // 글 12개 × 밑줄 둘
  const one = pickResurface(pairs, EMPTY, day);
  const rec1 = markSeen(EMPTY, day, one.picks.map(c => c.key));
  const two = pickResurface(pairs, rec1, day, {other: true});
  const srcOne = new Set(one.picks.map(c => c.source));
  assert.ok(two.picks.every(c => !srcOne.has(c.source)), JSON.stringify(two.picks));
  assert.equal(pickResurface([], EMPTY, day).picks.length, 0);
  assert.equal(pickResurface(CANDS.slice(0, 2), EMPTY, day).more, false);
  assert.equal(pickResurface(CANDS.slice(0, 5), EMPTY, day).more, false); // 딱 5줄이면 [↻] 없음
  assert.equal(pickResurface(CANDS.slice(0, 6), EMPTY, day).more, true);
});

test('저장 모양: 서버 값 거르기, 14일 지난 날 버림, 열쇠 상한, 빈 것은 null', () => {
  assert.deepEqual(readResurface({seen: {'2026-12-01': ['abcdefgh', 'BAD', 'abcdefgh'], nope: ['abcdefgh']}, skip: ['abcdefgh', 1], x: 1}),
    {seen: {'2026-12-01': ['abcdefgh']}, skip: ['abcdefgh']});
  assert.equal(savedResurface(EMPTY), null);
  let rec = EMPTY;
  for (let i = 0; i < 30; i++) rec = markSeen(rec, addDays('2026-11-01', i), CANDS.slice(0, 5).map(c => c.key)) || rec;
  const saved = savedResurface(rec);
  const days = Object.keys(saved.seen);
  assert.ok(days.every(d => d >= addDays('2026-11-30', -14)));
  assert.ok(Object.values(saved.seen).flat().length <= SEEN_KEYS_MAX);
  assert.equal(Object.values(saved.seen).flat().length, SEEN_KEYS_MAX); // 14일 × 5줄이 꽉 참(오래된 날부터 버려도 상한까지는 남김)
  assert.ok(JSON.stringify(saved).length < 1200, JSON.stringify(saved).length); // 화면 기억 4000바이트 한도 안에서 작게
  let s = EMPTY;
  for (let i = 0; i < 40; i++) s = addSkip(s, itemKey('h', `z${i}`));
  assert.equal(s.skip.length, SKIP_MAX);
  // 가장 큰 경우(본 기록 70 + 다시 안 보기 30)도 이 칸만으로 4000바이트의 절반 안.
  assert.ok(JSON.stringify(savedResurface({seen: saved.seen, skip: s.skip})).length < 2000);
});

test('잠겨서 가린 지금 줄(held)만큼 덜 고른다 — 빈 자리를 채우지 않고, 본 기록도 그대로라 풀면 같은 5줄', () => {
  const day = '2026-12-12', first = pickResurface(CANDS, EMPTY, day), rec = markSeen(EMPTY, day, first.picks.map(c => c.key));
  const off = first.picks.slice(0, 2).map(c => c.key), open = CANDS.filter(c => !off.includes(c.key));
  const shut = pickResurface(open, rec, day, {held: 2});
  assert.deepEqual(keysOf(shut), first.picks.slice(2).map(c => c.key).sort());
  const after = markSeen(rec, day, shut.picks.map(c => c.key)) || rec;
  assert.equal(after.seen[day].length, 5); // 새로 적힌 줄 없음
  assert.deepEqual(keysOf(pickResurface(CANDS, after, day)), keysOf(first));
});
