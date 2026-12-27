// 지워진 Google 일정 판정(app/calendar-gone.mjs). 판정에 넣는 글은 서버 코드(googleReq)가 실제로 만드는 꼴에서 가져온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {goneEventError, goneEvent, seriesWhole} from '../app/calendar-gone.mjs';

const edge = readFileSync(new URL('../supabase/functions/google-calendar/index.ts', import.meta.url), 'utf8');
const template = edge.match(/`(Google Calendar 요청 실패 \(\$\{r\.status\}\))`/)?.[1];
const answer = status => new Error(template.replace('${r.status}', String(status)));

test('서버가 만드는 글 꼴이 그대로다(바뀌면 화면 판정도 같이 고친다)', () => {
  assert.ok(template);
});

test('404·410만 없음', () => {
  for (const status of [404, 410]) assert.equal(goneEventError(answer(status)), true, String(status));
  for (const status of [400, 401, 403, 409, 412, 429, 500, 503, 4040, 1410]) assert.equal(goneEventError(answer(status)), false, String(status));
});

test('일정과 상관없는 not found·deleted 글로는 빼지 않는다', () => {
  for (const text of ['Requested function was not found', 'Not Found', '요청 실패 404', 'deleted']) {
    assert.equal(goneEventError(Object.assign(new Error(text), {status: 404})), false, text);
  }
});

test("status 'cancelled'와 시작·끝 없는 껍데기는 없음, 살아 있는 일정은 아님", () => {
  assert.equal(goneEvent({id: 'e', status: 'cancelled', start: '2026-12-06', end: '2026-12-07'}), true);
  assert.equal(goneEvent({id: 'e', title: '(제목 없음)'}), true);
  assert.equal(goneEvent({id: 'e', start: '2026-12-06', end: '2026-12-07'}), false);
  assert.equal(goneEvent(undefined), false);
});

test('묶음째 고칠 수 있는 일정: 초대받음·본 일정을 못 읽음·옛 서버는 아님', () => {
  const ev = {id: 's_1', recurring: true, etag: '"e"', series: {locked: false}};
  assert.equal(seriesWhole(ev), true);
  for (const bad of [null, {...ev, recurring: false}, {...ev, series: null}, {...ev, series: {locked: true}}, {id: 's_1', recurring: true, series: {}}]) assert.equal(seriesWhole(bad), false);
});
