import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { parseAiUsageReport } from '../../supabase/functions/drive-summary/ai-usage.mjs';
import { createHandler } from '../../supabase/functions/drive-summary/core.mjs';

// AI-비용보기 2단계: 통화 전사·분석 앱 스크립트에 붙이는 사용량 보고(docs/ops/ai-usage-report.gs).
const source = fs.readFileSync(new URL('../../docs/ops/ai-usage-report.gs', import.meta.url), 'utf8');
function load() {
  const sent = [], logs = [];
  const props = { COLLECTOR_HEARTBEAT_SECRET: 'test-secret' };
  const ctx = {
    Utilities: {
      getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
      computeDigest: (_a, t) => [...crypto.createHash('sha256').update(t).digest()].map(b => (b > 127 ? b - 256 : b)),
    },
    Logger: { log: m => logs.push(String(m)) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null }) },
    UrlFetchApp: { fetch: (url, opt) => { sent.push({ url, opt }); return { getResponseCode: () => ctx.code ?? 200 }; } },
    JSON, Number, String, Math, Array, isFinite, code: 200,
  };
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  return { ctx, sent, logs, props };
}
const answer = { responseId: 'resp-1', modelVersion: 'models/gemini-2.5-flash', candidates: [{ content: { parts: [{ text: '전사 글은 보내지 않는다' }] } }],
  usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 40, thoughtsTokenCount: 10, promptTokensDetails: [{ modality: 'AUDIO', tokenCount: 300 }] } };

test('비밀값·답 글은 코드에 없고, 숫자·모델·보고 번호만 서버 검사를 통과하는 모양으로 보낸다', () => {
  assert.doesNotMatch(source, /COLLECTOR_HEARTBEAT_SECRET\s*=\s*['"][^'"]/);
  const { ctx, sent } = load();
  assert.equal(ctx.web2AiUsage_report('transcript', answer), true);
  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /\/functions\/v1\/drive-summary\?action=ai_usage$/);
  assert.equal(sent[0].opt.headers['x-collector-heartbeat-secret'], 'test-secret');
  assert.doesNotMatch(sent[0].opt.payload, /전사 글|resp-1/);
  const body = parseAiUsageReport(sent[0].opt.payload);
  assert.ok(body);
  assert.match(body.ref, /^call-[0-9a-f]{32}$/);
  assert.deepEqual({ model: body.model, input: body.input_tokens, audio: body.audio_tokens, output: body.output_tokens }, { model: 'gemini-2.5-flash', input: 500, audio: 300, output: 50 });
});

test('분석은 calla-, 같은 답은 같은 번호(두 번 보내도 한 번만 셈), 전사·분석 번호는 다름', () => {
  const { ctx, sent } = load();
  ctx.web2AiUsage_report('analysis', JSON.stringify(answer));
  ctx.web2AiUsage_report('analysis', answer);
  ctx.web2AiUsage_report('transcript', answer);
  const refs = sent.map(s => JSON.parse(s.opt.payload).ref);
  assert.match(refs[0], /^calla-[0-9a-f]{32}$/);
  assert.equal(refs[0], refs[1]);
  assert.notEqual(refs[0].slice(6), refs[2].slice(5));
  assert.ok(parseAiUsageReport(sent[0].opt.payload));
});

test('실패해도 오류를 던지지 않는다(전사 흐름을 멈추지 않음): 비밀값 없음·사용량 없음·잘못된 source·HTTP 실패', () => {
  const a = load(); delete a.props.COLLECTOR_HEARTBEAT_SECRET;
  assert.equal(a.ctx.web2AiUsage_report('transcript', answer), false); assert.equal(a.sent.length, 0);
  const b = load();
  assert.equal(b.ctx.web2AiUsage_report('transcript', { candidates: [] }), false);
  assert.equal(b.ctx.web2AiUsage_report('meeting', answer), false);
  assert.equal(b.ctx.web2AiUsage_report('transcript', 'not json'), false);
  assert.equal(b.sent.length, 0);
  const c = load(); c.ctx.code = 401;
  assert.equal(c.ctx.web2AiUsage_report('transcript', answer), false);
  assert.ok(c.logs.every(l => !l.includes('test-secret')));
});

// 요청 #5421 ①: 통화 전사는 새 방식(interactions)으로 부른다. 그 답의 사용량 칸 이름은 usageMetadata가 아니라 usage다(docs/ops/call-prompts-patch.md ⑦).
const interaction = { id: '', model: 'gemini-3.5-transcribe', status: 'completed', output_text: '전사 글은 보내지 않는다',
  usage: { total_input_tokens: 900, input_tokens_by_modality: [{ modality: 'audio', tokens: 880 }, { modality: 'text', tokens: 20 }], total_output_tokens: 120, total_thought_tokens: 5, total_tokens: 1025 } };

test('새 방식(interactions) 답도 읽는다: 음성·생각 토큰, 답 번호가 비면 새 번호, 모델은 넘긴 이름으로도', () => {
  const { ctx, sent, logs } = load();
  assert.equal(ctx.web2AiUsage_report('transcript', interaction, 'gemini-3.5-transcribe'), true);
  assert.equal(ctx.web2AiUsage_report('transcript', { interaction: { ...interaction, model: undefined } }, 'models/gemini-3.5-transcribe'), true);
  const [a, b] = sent.map(s => parseAiUsageReport(s.opt.payload));
  for (const x of [a, b]) assert.deepEqual({ model: x.model, input: x.input_tokens, audio: x.audio_tokens, output: x.output_tokens }, { model: 'gemini-3.5-transcribe', input: 900, audio: 880, output: 125 });
  assert.notEqual(a.ref, b.ref);
  assert.doesNotMatch(sent.map(s => s.opt.payload).join(''), /전사 글/);
  assert.equal(ctx.web2AiUsage_report('transcript', { ...interaction, model: undefined }), false);
  assert.match(logs.at(-1), /모델 이름이 없어/);
});

test('지금 서버의 받는 길에 그대로 들어간다: 보고 200·한 행, 비밀값 확인 함수는 400을 정상으로 읽는다', async () => {
  const writes = [];
  const handler = createHandler({
    env: { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon', COLLECTOR_HEARTBEAT_SECRET: 'test-secret' },
    now: () => new Date('2026-12-29T05:00:00Z'),
    fetcher: async (input, init = {}) => { if (init.method === 'POST') { writes.push(JSON.parse(init.body)); return new Response(null, { status: 201 }); } return Response.json([{ id: 'ws' }]); },
  });
  const send = ({ url, opt }) => handler(new Request(url, { method: opt.method.toUpperCase(), headers: { ...opt.headers, 'Content-Type': opt.contentType }, body: opt.payload }));
  const { ctx, sent, logs } = load();
  ctx.web2AiUsage_report('transcript', interaction); ctx.web2AiUsage_report('analysis', answer);
  for (const s of sent) assert.equal((await send(s)).status, 200);
  assert.deepEqual(writes.map(w => [w.source, w.day, w.ref.split('-')[0]]), [['transcript', '2026-12-29', 'call'], ['analysis', '2026-12-29', 'calla']]);
  ctx.code = 400; ctx.web2AiUsage_test();
  assert.equal((await send(sent.at(-1))).status, 400); assert.match(logs.at(-1), /비밀값 정상/);
});

test('서버가 잠깐 막히면(5xx) 같은 번호로 한 번만 더 보내고, 4xx는 다시 보내지 않는다', () => {
  const a = load(); a.ctx.code = 503; assert.equal(a.ctx.web2AiUsage_report('transcript', interaction), false);
  assert.equal(a.sent.length, 2); assert.equal(a.sent[0].opt.payload, a.sent[1].opt.payload);
  const b = load(); b.ctx.code = 400; b.ctx.web2AiUsage_report('transcript', interaction); assert.equal(b.sent.length, 1);
});
