import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): 본 줄은 목록에 남고 숫자에서만 빠진다. 새 줄·다시 떠오른 줄은 다시 센다. 가짜 자료만.
const m = await import('../app/forget-seen-model.mjs');
const {forgetOpenCount} = await import('../app/inbox-count.js');
const {validValue} = await import('../app/view-prefs.js');

const SEEN_AT = '2026-12-21T03:00:00.000Z'; // 서울 12:00에 목록을 봄
const NOW = new Date('2026-12-21T05:00:00Z');
const fam = at => ({id: 'f' + at, at});
const ev = (id, day = '2026-12-22') => ({kind: 'event', id, day});
const wait = over => ({id: 'w1', due: null, said: '2026-12-10', remindAt: null, created: '2026-12-10T01:00:00Z', ...over});

test('본 기록이 없으면 처리 전 줄을 모두 센다(지금과 같음), 업데이트를 모르면 null', () => {
  assert.equal(m.freshCount({family: [fam('2026-12-01T00:00:00Z')], updates: ['2026-12-01T00:00:00Z', ''], upcoming: [ev('a')], waiting: [wait()]}, null), 5);
  assert.equal(m.freshCount({updates: null}, {at: SEEN_AT}), null);
  assert.equal(m.freshCount({updates: []}, 'x'), 0, '모양이 틀린 본 기록은 없음으로 본다');
});

test('본 뒤에는 0, 본 뒤에 새로 생긴 줄만 다시 센다(가족·업데이트)', () => {
  const seen = {at: SEEN_AT};
  const before = '2026-12-21T02:59:59Z', after = '2026-12-21T03:00:01Z';
  assert.equal(m.freshCount({family: [fam(before)], updates: [before, before]}, seen), 0, '본 줄은 숫자에서 빠진다');
  assert.equal(m.freshCount({family: [fam(before), fam(after)], updates: [before, after]}, seen), 2, '새 줄 둘');
  assert.equal(m.freshCount({family: [{id: 'x'}], updates: ['']}, seen), 0, '만든 때를 모르는 줄은 본 것으로(늘 새것처럼 보이지 않게)');
});

test('기다리는 것: [다시 알림] 시각이 지나 다시 떠오르면 다시 센다, 기다림이 본 뒤에 끝나도 센다', () => {
  const seen = {at: SEEN_AT};
  assert.equal(m.freshCount({updates: [], waiting: [wait()]}, seen), 0, '본 때 이미 지난 줄');
  assert.equal(m.freshCount({updates: [], waiting: [wait({remindAt: '2026-12-21T04:00:00Z'})]}, seen), 1, '다시 알림 시각(본 뒤)이 와서 다시 떠오름');
  assert.equal(m.freshCount({updates: [], waiting: [wait({remindAt: '2026-12-20T23:00:00Z'})]}, seen), 0, '다시 알림이 본 전에 끝났으면 본 줄');
  // 기한 12/20 → 12/21 0시(서울)부터 지남. 본 때(12:00)보다 앞이면 본 줄, 기한 12/21 → 12/22 0시에 다시 셈.
  assert.equal(m.freshCount({updates: [], waiting: [wait({due: '2026-12-20'})]}, seen), 0);
  assert.equal(m.waitingSurface(wait({due: '2026-12-21'})), Date.parse('2026-12-22T00:00:00+09:00'));
  assert.equal(m.freshCount({updates: [], waiting: [wait({created: '2026-12-21T03:30:00Z'})]}, seen), 1, '본 뒤에 새로 들어온 기다림');
  // 요청 #4960: 같은 약속이 다시 나오면 새 줄 대신 있던 줄(만든 때 그대로)의 기한이 바뀐다 — 본 줄은 새 숫자로 뜨지 않고, 새 기한이 지나면 그때 다시 센다.
  assert.equal(m.freshCount({updates: [], waiting: [wait({due: '2026-12-20', said: '2026-12-21'})]}, seen), 0, '이미 지난 기한 그대로면 다시 세지 않음');
  assert.ok(m.waitingSurface(wait({due: '2026-12-23', said: '2026-12-21'})) > Date.parse(SEEN_AT), '새 기한이 지나는 날 다시 떠오름');
});

test('다가오는 것: 본 열쇠로 가린다 — 새 일정·같은 일정의 다른 날은 새 줄', () => {
  const marked = m.markSeen(null, {now: NOW, upcoming: [ev('a'), {kind: 'task', id: 't', day: '2026-12-22'}]});
  assert.equal(marked.at, NOW.toISOString());
  assert.equal(marked.keys.length, 2);
  assert.ok(marked.keys.every(k => m.SEEN_KEY_RE.test(k)) && !marked.keys.some(k => k.includes('a:') || k.includes('t:')), '줄 id 원문은 남기지 않는다');
  assert.equal(m.freshCount({updates: [], upcoming: [ev('a'), {kind: 'task', id: 't', day: '2026-12-22'}]}, marked), 0);
  assert.equal(m.freshCount({updates: [], upcoming: [ev('a'), ev('b')]}, marked), 1, '새 일정');
  assert.equal(m.freshCount({updates: [], upcoming: [ev('a', '2026-12-23')]}, marked), 1, '같은 id라도 날짜가 다르면 새 줄');
  assert.equal(m.freshCount({updates: [], upcoming: [{kind: 'event', id: 't', day: '2026-12-22'}]}, marked), 1, '일정과 할 일은 같은 id라도 다른 줄');
});

test('markSeen: 지난 날짜 열쇠는 버리고 20개까지(오래된 것부터), 서버·화면 모양 검사를 통과한다', () => {
  const old = {at: SEEN_AT, keys: ['ab12cd34:2026-12-20', 'ab12cd35:2026-12-21']};
  const next = m.markSeen(old, {now: NOW, upcoming: Array.from({length: 25}, (_, i) => ev('e' + i))});
  assert.equal(next.keys.length, 20);
  assert.ok(!next.keys.includes('ab12cd34:2026-12-20'), '어제 열쇠는 버림');
  assert.ok(m.forgetSeenOk(next) && validValue('forget_seen', next));
  assert.deepEqual(m.markSeen(null, {now: NOW}), {at: NOW.toISOString()}, '열쇠가 없으면 칸을 두지 않는다(빈 목록 금지)');
  assert.ok(validValue('forget_seen', m.markSeen(null, {now: NOW})));
});

test('markSeen: 기기 시계가 서버보다 늦어도 방금 본 줄은 본 것으로(본 시각 = 지금 보이는 줄의 가장 늦은 때까지)', () => {
  const ahead = '2026-12-21T06:00:00Z'; // NOW(05:00)보다 늦게 찍힌 서버 시각
  const seen = m.markSeen(null, {now: NOW, updates: [ahead], family: [fam('2026-12-21T05:30:00Z')], waiting: [wait()]});
  assert.equal(seen.at, new Date(ahead).toISOString());
  assert.equal(m.freshCount({updates: [ahead], family: [fam('2026-12-21T05:30:00Z')], waiting: [wait()]}, seen), 0);
  assert.equal(m.freshCount({updates: [ahead, '2026-12-21T06:00:01Z']}, seen), 1);
});

test('newerSeen: 이 기기 값과 서버 값 가운데 나중 것(열쇠는 합침)', () => {
  const a = {at: '2026-12-21T01:00:00.000Z', keys: ['aaaaaaaa:2026-12-22']}, b = {at: '2026-12-21T02:00:00.000Z', keys: ['bbbbbbbb:2026-12-22']};
  assert.deepEqual(m.newerSeen(a, b), {at: b.at, keys: ['aaaaaaaa:2026-12-22', 'bbbbbbbb:2026-12-22']});
  assert.equal(m.newerSeen(null, b), b);
  assert.equal(m.newerSeen(a, null), a);
  assert.equal(m.newerSeen(null, null), null);
});

test('숫자 세는 곳은 한 곳: 홈(home-summary.js)과 목록(forget-list.js)이 같은 forgetOpenCount에 본 기록을 넘긴다', () => {
  const read = rel => readFileSync(new URL('../app/' + rel, import.meta.url), 'utf8');
  assert.equal(forgetOpenCount({updates: [SEEN_AT], seen: {at: SEEN_AT}}), 0);
  assert.equal(forgetOpenCount({updates: ['2026-12-21T03:00:01Z'], seen: {at: SEEN_AT}}), 1);
  assert.match(read('inbox-count.js'), /return freshCount\(\{family, updates, upcoming, waiting\}, seen\)/);
  assert.match(read('home-summary.js'), /readForgetCount\(rt, \{parts, family, upcoming, waiting, seen\}\)/);
  assert.match(read('forget-list.js'), /seen: seenValue\(rt\)/);
  assert.match(read('forget-list.js'), /countRows = \(\) => \(\{family: fOn \? notes : null, updates: updateStamps\(\)/);
  // 본 것 표시는 목록이 다 그려진 채 화면에 보일 때만, 찾기로 거른 때는 하지 않는다.
  assert.match(read('forget-list.js'), /!query\.trim\(\) && shown\(\)\) \{ markForgetSeen\(rt, countRows\(\)\)/);
  // 기기 저장 없음: 저장은 서버 화면 기억 한 칸뿐(기기 저장소 금지는 저장소 감사 audit이 지킨다).
  assert.match(read('forget-seen.js'), /viewPrefs\.set\('forget_seen', next, \{rejectable: true\}\)/);
});
