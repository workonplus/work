// HOME-급한것(요청 #4510, 고른 안 docs/design/approved/home-urgent.md): 홈 맨 위 '급한 것' 한 줄 계산(app/home-urgent-model.mjs).
// 요청 4890번: 원장 '약속 지남'은 이 줄에서 빠졌다(잊지 말기 안 '지난 약속' 묶음 — tests/forget-promise-model.test.mjs). 가짜 자료만(가상지부·가상회사).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {daysLate, lateText, urgentLine} from '../app/home-urgent-model.mjs';

const TODAY = '2026-12-16';
const task = (id, title, due) => ({id, text: title, task: {id, title, due: `${due}T00:00:00.000Z`, status: 'needsAction'}, open: {type: 'task', id}});
const TASKS = {loading: false, todo: [task('t3', '홍보물 시안 검토', TODAY)], overdue: [task('t1', '교섭 자료 2차 수정', '2026-12-13'), task('t2', '가상지부 회비 정리', '2026-12-15')]};

test('B①: 지남 날수는 서울 날짜끼리 뺀다(지나지 않았거나 날짜가 아니면 0)', () => {
  assert.equal(daysLate('2026-12-13', TODAY), 3);
  assert.equal(daysLate('2026-12-15', TODAY), 1);
  assert.equal(daysLate(TODAY, TODAY), 0);
  assert.equal(daysLate('2026-12-20', TODAY), 0);
  assert.equal(daysLate('', TODAY), 0);
  assert.equal(daysLate('2026-11-30', '2026-12-01'), 1, '달이 바뀌어도');
  assert.equal(lateText(3), '3일 지남');
  assert.equal(lateText(0), '');
});

test('한 줄 = 지남 · 오늘 마감(다음 일정 글자·약속 지남 없음), 펼칠 항목은 지남 → 오늘 마감', () => {
  const line = urgentLine({tasks: TASKS, today: TODAY});
  assert.equal(line.ready, true);
  assert.equal(line.empty, false);
  assert.equal(line.text, '지남 2 · 오늘 마감 1');
  assert.doesNotMatch(JSON.stringify(line), /다음 \d|남은 일정|약속/);
  assert.deepEqual(line.parts.map(p => [p.key, p.count, p.late]), [['over', 2, true], ['due', 1, false]]);
  assert.deepEqual(line.items.map(i => [i.key, i.text]), [['over', '교섭 자료 2차 수정'], ['over', '가상지부 회비 정리'], ['due', '홍보물 시안 검토']]);
  assert.deepEqual(line.items[0].open, {type: 'task', id: 't1'}, '항목을 누르면 그 할 일로');
});

test('급한 것이 하나도 없으면 empty(화면은 줄을 그리지 않음) — 약속이 있어도 이 줄은 비어 있다', () => {
  const none = urgentLine({tasks: {loading: false, todo: [], overdue: []}, promises: {status: 'ok', count: 3, items: []}, today: TODAY});
  assert.equal(none.empty, true);
  assert.deepEqual(none.parts, []);
  assert.deepEqual(none.items, []);
  assert.equal(none.text, '');
});

test('RC5-01 처음 그리기: 할 일을 받는 중이면 ready:false(다 받은 뒤 한 번에), 약속은 기다리지 않는다', () => {
  assert.deepEqual(urgentLine({tasks: {loading: true}, today: TODAY}), {ready: false});
  assert.deepEqual(urgentLine({}), {ready: false});
  assert.equal(urgentLine({tasks: TASKS, promises: {status: 'loading'}, today: TODAY}).ready, true);
});

test('모델은 순수: DOM·기기 저장을 쓰지 않는다', () => {
  const src = readFileSync(new URL('../app/home-urgent-model.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /document\.|window\.|Storage\b/);
});
