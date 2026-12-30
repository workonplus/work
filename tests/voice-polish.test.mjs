// REC-말로남기기 [다듬기](요청 5457): 화면 쪽 부름(app/voice-polish.js) — 글 하나만 보내고, 실패는 쉬운 한 줄, 던지지 않는다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canPolish, askPolish, POLISH_FAIL} from '../app/voice-polish.js';

test('[다듬기]는 운영자 기능(full_app)과 AI가 있는 계정만. 답을 못 읽었으면 그리지 않는다', () => {
  assert.equal(canPolish(['full_app', 'ai_no_cap'], true), true);
  assert.equal(canPolish(['full_app'], false), false, 'AI가 꺼진 계정');
  for (const no of [null, undefined, [], ['ai_no_cap'], ['calls', 'ai_no_cap']]) assert.equal(canPolish(no, true), false, JSON.stringify(no));
});

test('보내는 것은 쓰임과 글 하나뿐, 한 번만 부르고 받은 글을 돌려준다', async () => {
  const sent = [];
  const call = async body => { sent.push(body); return {ok: true, data: {text: ' 하나.\r\n\r\n둘. '}}; };
  assert.deepEqual(await askPolish('어 하나 둘', {call}), {ok: true, text: '하나.\n\n둘.'});
  assert.deepEqual(sent, [{kind: 'voice_polish', text: '어 하나 둘'}]);
});

test('실패·상한·꺼짐·배포 전은 쉬운 한 줄(코드·영어 없음), 던져도 받아 낸다', async () => {
  const say = async code => (await askPolish('글', {call: async () => ({ok: false, code})})).message;
  for (const code of ['offline', 'daily_limit', 'monthly_limit', 'ai_monthly_cap', 'ai_off', 'feature_off', 'not_ready', 'unsupported_kind', 'ai_busy', 'ai_timeout', 'session_required', 'ai_not_configured']) {
    const text = await say(code);
    assert.notEqual(text, POLISH_FAIL, code); assert.ok(!/[a-z_]{3,}/.test(text) && text.length <= 40, text);
  }
  assert.equal(await say('ai_invalid_response'), POLISH_FAIL);
  assert.equal(await say('toString_x'), POLISH_FAIL);
  assert.equal((await askPolish('글', {call: async () => { throw new Error('x'); }})).message, POLISH_FAIL);
  assert.equal((await askPolish('글', {call: async () => ({ok: true, data: {text: '  '}})})).ok, false);
});
