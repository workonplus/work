import test from 'node:test';
import assert from 'node:assert/strict';
import { billedUsage, guessChargedUsage, openAiPriceFor, openAiPriceRow, OPENAI_PRICES } from '../../supabase/functions/_shared/ai-prices.mjs';
import { callOpenAi } from '../../supabase/functions/_shared/openai-responses.ts';
import { createAiUsageMeter } from '../../supabase/functions/_shared/ai-daily-usage.mjs';
import { summarizeAiUsage } from '../../supabase/functions/drive-summary/ai-usage.mjs';

// 요청 #5421 ②: OpenAI 추정이 실제보다 낮던 까닭(캐시 쓰기·웹 검색·모델별 단가·빠진 호출)을 세는지.
const LUNA = 'gpt-6-luna';
const usage = (input, details = {}, output = 0) => ({ usage: { input_tokens: input, output_tokens: output, input_tokens_details: details } });

test('캐시 쓰기는 1.25배(12시간 2.5배), 캐시 읽기는 모델 할인가로 환산하고, 생각 토큰은 두 번 더하지 않는다', () => {
  assert.deepEqual(billedUsage(usage(1000, {}, 50), LUNA), { input: 1000, output: 50 });
  assert.deepEqual(billedUsage(usage(12000, { cached_tokens: 4000, cache_write_tokens: 7000 }), LUNA), { input: 1000 + 400 + 8750, output: 0 });
  assert.equal(billedUsage(usage(1000, { cache_write_tokens: 1000, cache_write_tokens_details: { ttl_12h_tokens: 1000 } }), LUNA).input, 2500);
  assert.equal(billedUsage({ usage: { input_tokens: 10, output_tokens: 300, output_tokens_details: { reasoning_tokens: 200 } } }, LUNA).output, 300);
  // 단가를 모르는 모델은 할인을 빼지 않는다. 이상한 값은 0.
  assert.equal(billedUsage(usage(1000, { cached_tokens: 1000 }), 'gpt-test').input, 1000);
  for (const bad of [null, {}, { usage: null }, usage(-1), usage(1.5)]) assert.deepEqual(billedUsage(bad, LUNA), { input: 0, output: 0 });
});

test('웹 검색 1번 = 0.01달러만큼의 입력 토큰(글 열기는 뺌), 긴 입력은 2배·1.5배', () => {
  const out = [{ type: 'web_search_call', action: { type: 'search' } }, { type: 'web_search_call', action: { type: 'open_page' } }, { type: 'message' }];
  const n = billedUsage({ ...usage(100), output: out }, LUNA).input;
  assert.equal(n, 100100);
  assert.equal(Math.round((n - 100) * openAiPriceRow(LUNA).input) / 1e6, 0.01);
  assert.deepEqual(billedUsage(usage(300000, {}, 100), LUNA), { input: 600000, output: 150 });
});

test('모델 이름: 날짜 붙은 이름은 같은 단가, 비슷한 다른 이름은 모르는 모델, 기본 모델은 운영 단가', () => {
  assert.equal(openAiPriceRow('gpt-6-luna-2026-10-01').model, LUNA);
  assert.equal(openAiPriceRow('gpt-6-luna-pro'), null);
  const base = { input: 200, output: 900 };
  assert.equal(openAiPriceFor(LUNA, base), base);
  assert.equal(openAiPriceFor('gpt-x', base), base);
  assert.deepEqual(openAiPriceFor('gpt-6.1-terra', base), { input: 1400, output: 7000 });
  for (const p of OPENAI_PRICES) assert.ok(p.cached < p.input && p.input < p.output);
});

test('공용 호출·미터가 환산 토큰을 돌려주고, 답을 못 받은 호출은 추정으로 센다(글은 길이만)', async () => {
  const doFetch = async () => Response.json({ status: 'completed', output: [], ...usage(1000, { cache_write_tokens: 1000 }, 5) });
  const r = await callOpenAi({ doFetch, sleep: async () => {}, log: () => {} }, 'synthetic', { model: LUNA }, { url: 'https://x.invalid', timeoutMs: 1000, retryDelayMs: 0, maxResponseBytes: 9999 });
  assert.deepEqual(r.usage, { input: 1250, output: 5 });
  const m = createAiUsageMeter();
  m.addCharged({ model: LUNA, max_output_tokens: 300, input: [{ role: 'developer', content: '가나' }, { role: 'user', content: [{ type: 'input_text', text: '다라마' }, { type: 'input_file', file_data: 'x'.repeat(99999) }] }] });
  assert.deepEqual([m.calls, m.input, m.output, m.model], [1, 2010, 300, LUNA]);
  assert.deepEqual(guessChargedUsage({}), { input_tokens: 0, output_tokens: 0 });
});

test('합계: 모델별 단가 차이를 더하고, 하루 표에 없는 호출은 기능별 합까지 올린다. 상한 칸은 그대로', () => {
  const now = new Date('2026-12-29T05:00:00Z'), price = { input: 140, output: 700 };
  const base = { feed: [], news: [], external: [], entries: [] };
  const ev = (model, input, feature = 'library') => ({ day: '2026-12-28', feature, model, input_tokens: input, output_tokens: 0 });
  // 하루 표 100만 토큰 가운데 50만은 비싼 모델 → 140 − 70 + 700
  const a = summarizeAiUsage({ ...base, assist: [{ day: '2026-12-28', requests: 1, input_tokens: 1_000_000, output_tokens: 0 }], events: [ev('gpt-6.1-terra', 500_000)] }, now, price);
  assert.equal(a.openai.estimate_krw, 770); assert.equal(a.openai.assist_krw, 140); assert.deepEqual(a.openai.by_feature, { library: 700 });
  // 하루 표에 아예 없는 호출(예약 수집)
  const b = summarizeAiUsage({ ...base, assist: [], events: [ev(LUNA, 1_000_000, 'news'), ev('gpt-odd', 1_000_000)] }, now, price);
  assert.equal(b.openai.estimate_krw, 280); assert.equal(b.openai.news_krw, 0); assert.deepEqual(b.openai.unknown_models, ['gpt-odd']);
  // 기능별 표가 하루 표보다 적으면(기록 실패) 하루 표 그대로
  const c = summarizeAiUsage({ ...base, assist: [{ day: '2026-12-28', requests: 1, input_tokens: 2_000_000, output_tokens: 0 }], events: [ev(LUNA, 1_000_000)] }, now, price);
  assert.equal(c.openai.estimate_krw, 280);
});
