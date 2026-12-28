import test from 'node:test';
import assert from 'node:assert/strict';
import {brokenLinks, onLinkState, reportGoogle, reportLink, resetLinks} from '../app/link-state.js';
import {tellCalendarLink} from '../app/home-first-reads.mjs';

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(done => setImmediate(done)); };

test('구글: 갱신 거절 = 끊김, 권한 칸 빠짐 = 그 기능만, 모르는 답은 아무것도 바꾸지 않음, 되면 꺼짐', () => {
  resetLinks();
  reportGoogle('tasks', 'expired'); assert.deepEqual(brokenLinks(), ['google']);
  reportGoogle('tasks', ''); reportGoogle('calendar', undefined); assert.deepEqual(brokenLinks(), ['google'], '잠깐의 오류로는 켜지지도 꺼지지도 않는다');
  reportGoogle('tasks', 'scope'); assert.deepEqual(brokenLinks(), ['google_tasks'], '연결은 됐다');
  reportGoogle('calendar', 'scope', 'events'); assert.deepEqual(brokenLinks(), ['google_tasks', 'google_calendar']);
  reportGoogle('tasks', 'ok'); assert.deepEqual(brokenLinks(), ['google_calendar'], '할 일이 돼도 캘린더 줄은 그대로');
  reportGoogle('tasks', 'expired'); assert.deepEqual(brokenLinks(), ['google'], '끊기면 끊김 하나만');
  reportGoogle('tasks', 'ok'); assert.deepEqual(brokenLinks(), []);
  reportGoogle('calendar', 'scope', 'events'); reportGoogle('tasks', 'none'); assert.deepEqual(brokenLinks(), [], '연결한 적 없음은 끊김이 아니다');
  reportLink('onedrive', true); reportGoogle('tasks', 'ok'); assert.deepEqual(brokenLinks(), ['onedrive']);
  resetLinks(); assert.deepEqual(brokenLinks(), []);
});

test('캘린더 목록 권한만 빠지면 일정이 읽혀도 줄이 깜박이지 않는다', () => {
  resetLinks();
  const seen = [], off = onLinkState((source, on) => seen.push([source, on]));
  reportGoogle('calendar', 'scope', 'status'); reportGoogle('calendar', 'ok', 'events');
  assert.deepEqual(seen, [['google_calendar', true]]);
  reportGoogle('calendar', 'ok', 'status'); assert.deepEqual(brokenLinks(), []);
  off();
});

test('캘린더 읽기의 답 → 상태(잠깐의 오류·사용량 제한은 알리지 않음)', async () => {
  resetLinks();
  tellCalendarLink('events', {events: []}); await settle(); assert.deepEqual(brokenLinks(), []);
  for (const error of [Object.assign(new Error('Google 토큰 갱신 실패'), {status: 400}), Object.assign(new Error('서버가 답하지 않아요'), {code: 'timeout'})]) tellCalendarLink('events', null, error);
  tellCalendarLink('events', {events: [], warning: 'Google Calendar 요청 실패 (403)'});
  await settle(); assert.deepEqual(brokenLinks(), []);
  tellCalendarLink('events', {events: [], warning: '권한이 필요합니다', scope_missing: true}); await settle(); assert.deepEqual(brokenLinks(), ['google_calendar']);
  tellCalendarLink('events', null, new Error('시간 초과')); await settle(); assert.deepEqual(brokenLinks(), ['google_calendar']);
  tellCalendarLink('events', null, new Error('Google 재인증이 필요합니다. (토큰 갱신 실패)')); await settle(); assert.deepEqual(brokenLinks(), ['google']);
  tellCalendarLink('events', {events: []}); await settle(); assert.deepEqual(brokenLinks(), [], '다시 연결하면 꺼진다');
});
