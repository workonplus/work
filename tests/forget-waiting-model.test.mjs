// FORGETWORK ①-c(요청 4411): '기다리는 것' 순수 계산 — 사용자 결정(12/14): 기한 없는 약속은 말한 날 + 3일, 기한이 있으면 기한 + 하루.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanWaiting, lateFrom, isLate, waitingGroups, waitingLateCount, waitingLine, waitingPatch, waitingSource} from '../app/forget-waiting-model.mjs';
import {remindChoices} from '../app/forget-waiting-open.js';

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (n, o = {}) => ({id: U(n), origin: 'telegram', who_name: '가상 위원장', what: `가상 자료 ${n}`, due_day: null, said_day: '2026-12-10', source_ref: `wait:tg:x:${n}`, status: 'waiting', remind_at: null, ...o});
const at = s => new Date(s);

test('끝나는 날: 기한 없으면 말한 날 + 3일, 있으면 기한 + 1일', () => {
  const [a, b] = cleanWaiting([row(1), row(2, {due_day: '2026-12-16'})]);
  assert.equal(lateFrom(a), '2026-12-13');
  assert.equal(lateFrom(b), '2026-12-17');
  assert.equal(isLate(a, at('2026-12-12T14:59:00Z')), false, '12/12 23:59 KST — 아직');
  assert.equal(isLate(a, at('2026-12-12T15:00:00Z')), true, '12/13 00:00 KST — 지남');
});

test('다시 알림으로 미룬 줄은 그때까지 아직 쪽(숫자에 안 셈)', () => {
  const items = cleanWaiting([row(1), row(2, {remind_at: '2026-12-18T23:00:00Z'})]);
  const now = at('2026-12-16T01:00:00Z');
  assert.equal(waitingLateCount(items, now), 1);
  const g = waitingGroups(items, now);
  assert.deepEqual([g.late.length, g.wait.length], [1, 1]);
});

test('줄 글: 누가 · 무엇, 아래 줄은 지난 날 수 / 기다리는 중', () => {
  const [a, b] = cleanWaiting([row(1), row(2, {due_day: '2026-12-20'})]);
  const now = at('2026-12-15T01:00:00Z'); // 12/15 KST
  assert.deepEqual(waitingLine(a, now), {body: '가상 위원장 · 가상 자료 1', meta: '12/10에 말함 · 3일 지남'});
  assert.equal(waitingLine({...a, room: '가상 방'}, now).meta, '12/10에 말함 · 3일 지남 · 가상 방');
  assert.match(waitingLine({...b, room: '가상 방'}, now).meta, /까지 기다림 · 가상 방 \d+\/\d+$/);
  assert.deepEqual(waitingLine(b, now), {body: '가상 위원장 · 가상 자료 2', meta: '12/20까지 기다림'});
});

test('모양이 다른 줄은 뺀다, 처리한 줄(waiting 아님)도 뺀다', () => {
  assert.equal(cleanWaiting([row(1, {id: 'x'}), row(2, {status: 'received'}), row(3, {said_day: ''}), row(4, {what: ''}), row(5)]).length, 1);
});

test('다시 알림: 내일 · 3일 뒤 · 다음 주 월요일 아침 8시(서울)', () => {
  const c = remindChoices(at('2026-12-16T03:00:00Z')); // 수요일
  assert.deepEqual(c.map(x => x[2]), ['2026-12-16T23:00:00.000Z', '2026-12-18T23:00:00.000Z', '2026-12-20T23:00:00.000Z']);
  assert.equal(remindChoices(at('2026-12-21T03:00:00Z'))[2][2], '2026-12-27T23:00:00.000Z', '월요일이면 다음 주 월요일');
});

test('고치는 칸은 status·remind_at·decided_at·updated_at뿐', () => {
  const t = '2026-12-16T00:00:00.000Z';
  assert.deepEqual(waitingPatch('received', t), {status: 'received', decided_at: t, updated_at: t});
  assert.deepEqual(waitingPatch('waiting', t), {status: 'waiting', decided_at: null, remind_at: null, updated_at: t});
  assert.deepEqual(waitingPatch('remind', t, 'x'), {remind_at: 'x', updated_at: t});
  assert.equal(waitingPatch('remind', t), null);
  assert.equal(waitingPatch('delete', t), null);
});

test('출처: 새 줄은 방·날과 텔레그램의 그 메시지 주소, 주소가 없는 방이면 빈 값, 옛 줄은 지난 요약의 소식', () => {
  assert.deepEqual(waitingSource('wait:tg:r:-100123:2026-12-30:4567'), {room: '-100123', day: '2026-12-30', url: 'https://t.me/c/123/4567'});
  assert.equal(waitingSource('wait:tg:r:-100123:2026-12-30:x9').url, '');
  assert.equal(waitingSource('wait:tg:r:-4567:2026-12-30:12').url, '');
  assert.deepEqual(waitingSource(`wait:tg:${'a'.repeat(32)}:1`), {feedRef: `tg:${'a'.repeat(32)}:1`});
  assert.equal(waitingSource('wait:call:x:1'), null);
});
