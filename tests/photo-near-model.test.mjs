// PHOTO-더하기 P5: 사진 크게 보기 '그 무렵' 줄 계산(photo-near-model.mjs). 자료는 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import {nearRows, nearText, nearStep, nearSame, nearSwipe, NEAR_MAX} from '../app/photo-near-model.mjs';

const clock = v => String(v).slice(11, 16);
const got = {
  events: [{id: 'E1', calendarId: 'c1', title: '가상지부  간담회', start: '2026-10-05T09:00:00Z'}, {id: 'E2', title: '종일 행사', allDay: true, start: '2026-10-05'}],
  meetings: [{id: 'M1', title: '옛 제목', series_name: '가상 회의', meeting_at: '2026-10-05T05:00:00Z'}],
  updates: [{id: 'U1', organization_id: 'O1', occurred_at: '2026-10-05T04:30:00Z', organization: {name: 'A노조'}}, {id: 'U2', occurred_at: '2026-10-05T04:30:00Z'}],
  diary: true,
};

test('찍은 시각에 가까운 순서, 시각 없는 것은 뒤, 조직 없는 줄은 뺀다', () => {
  const rows = nearRows(got, {takenAt: '2026-10-05T05:10:00Z', clock});
  assert.deepEqual(rows.map(r => r.key), ['meeting:M1', 'org:U1', 'event:c1:E1', 'event:primary:E2', 'day']);
  assert.deepEqual(rows.map(nearText), ['05:00 · 사업 보고 · 가상 회의', '04:30 · 조직 기록 · A노조', '09:00 · 일정 · 가상지부 간담회', '종일 · 일정 · 종일 행사', '하루 기록']);
  assert.deepEqual(rows[2].open, {id: 'E1', calendarId: 'c1'});
  assert.deepEqual(rows[1].open, {id: 'O1'});
});
test('찍은 시각을 모르면 받은 순서 그대로, 빈 자료는 빈 목록, 많으면 NEAR_MAX까지', () => {
  assert.deepEqual(nearRows(got, {clock}).map(r => r.kind), ['event', 'event', 'meeting', 'org', 'day']);
  assert.deepEqual(nearRows(null), []); assert.deepEqual(nearRows({}), []);
  const many = {meetings: Array.from({length: 20}, (_, i) => ({id: `M${i}`, title: 't', meeting_at: '2026-10-05T05:00:00Z'}))};
  assert.equal(nearRows(many, {takenAt: '2026-10-05T05:00:00Z', clock}).length, NEAR_MAX);
  assert.equal(nearText(null), '');
});
test('넘기기는 끝에서 멈추고, 같은 목록은 같다고 본다', () => {
  assert.equal(nearStep(0, 3, 1), 1); assert.equal(nearStep(2, 3, 1), 2); assert.equal(nearStep(0, 3, -1), 0); assert.equal(nearStep(0, 0, 1), 0);
  const a = nearRows(got, {takenAt: '2026-10-05T05:10:00Z', clock}), b = nearRows(got, {takenAt: '2026-10-05T05:10:00Z', clock});
  assert.equal(nearSame(a, b), true); assert.equal(nearSame(a, b.slice(1)), false); assert.equal(nearSame(null, b), false);
});
test('줄 위 손가락: 가로로 충분히 밀 때만 넘기고 위아래는 아무것도 아니다', () => {
  assert.equal(nearSwipe(-40, 5), 1); assert.equal(nearSwipe(40, -5), -1); assert.equal(nearSwipe(10, 0), 0); assert.equal(nearSwipe(-40, 60), 0); assert.equal(nearSwipe(0, 80), 0);
});
