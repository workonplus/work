// 식물 정보 채우기(Edge plant-info, 요청 4910번) 안전 범위. 네트워크 없음(지어낸 Auth·DB·OpenAI). 자료는 모두 가짜.
// 로그인이 몸통보다 먼저(401) · 위임 열쇠 거절 · owner 하나(403) · 몸통은 {name, sci?}만 · DB는 로그인 토큰만(서버 키 없음) ·
// 하루·월 한도 넘으면 AI 안 부름 · 웹 검색 못 쓰는 모델이면 도구 없이 한 번 더 · 답 칸 검사(지어낸 모양은 비움) · 로그는 코드만.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const H = await import('../../supabase/functions/plant-info/handler.ts');
const M = await import('../../supabase/functions/plant-info/model.mjs');
const SB = 'https://synthetic.supabase.test', FN = `${SB}/functions/v1/plant-info`;
const WS = 'a0000000-0000-4000-8000-000000000001', OWNER = 'b0000000-0000-4000-8000-000000000001';
const jwt = p => ['e30', Buffer.from(JSON.stringify(p)).toString('base64url'), 'sig'].join('.');
const TOKEN = jwt({ sub: OWNER, role: 'authenticated' }), DELEGATED = jwt({ sub: OWNER, role: 'authenticated', client_id: 'claude-connector' });
const send = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const GOOD = { sci: 'Nandina domestica', family: '매자나무과', origin: '중국·일본', life: '늘푸른 떨기나무', size: '키 1.5–2.5m · 폭 1–1.5m', winter: '실외 노지', tmin: -15, tmax: 35, year: '꽃 6–7월 흰색 · 열매 10–2월 빨강', grow: '씨앗 파종 · 포기나누기 · 꺾꽂이', story: '가상 이야기 첫 문장이에요. 둘째 문장이에요.' };
const aiAnswer = obj => ({ status: 'completed', model: 'gpt-test', usage: { input_tokens: 100, output_tokens: 50 }, output: [{ type: 'web_search_call', id: 'x' }, { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(obj) }] }] });

function harness({ owner = true, requests = 0, monthTokens = 0, month = { month: '2026-12', exempt: false, cap_krw: 3000, openai_input_tokens: 0, openai_output_tokens: 0, gemini: [] }, ai = [send(aiAnswer(GOOD))], key = 'sk-synthetic', features = ['life'] } = {}) {
  const calls = { logs: [], ai: [], rest: [], usage: [], events: [] };
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.href === `${SB}/auth/v1/user`) return [TOKEN, DELEGATED].includes(init.headers.Authorization.slice(7)) ? send({ id: OWNER }) : send({}, 401);
    if (u.hostname === 'api.openai.com') { calls.ai.push(JSON.parse(init.body)); return ai.shift() ?? send({}, 500); }
    assert.equal(u.origin, SB);
    assert.equal(init.headers.Authorization, 'Bearer ' + TOKEN, 'DB는 로그인 토큰만');
    assert.equal(init.headers.apikey, 'anon-synthetic');
    calls.rest.push(u.pathname);
    if (u.pathname === '/rest/v1/app_workspace_members') return send(owner ? [{ workspace_id: WS, user_id: OWNER, role: 'owner' }] : []);
    if (u.pathname === '/rest/v1/app_ai_daily_usage' && (init.method ?? 'GET') === 'GET') return send([{ day: '2026-12-21', user_id: OWNER, requests, input_tokens: monthTokens, output_tokens: 0 }]);
    if (u.pathname === '/rest/v1/app_ai_daily_usage') { calls.usage.push(JSON.parse(init.body)); return new Response(null, { status: 201 }); }
    if (u.pathname === '/rest/v1/app_ai_usage_events') { calls.events.push(JSON.parse(init.body)); return new Response(null, { status: 201 }); }
    if (u.pathname === '/rest/v1/rpc/app_my_ai_month') return month instanceof Response ? month : send(month);
    if (u.pathname === '/rest/v1/rpc/app_my_features') { assert.equal(init.body, '{}', '기능 목록은 인자 없이 묻는다'); return features instanceof Response ? features : send(features); }
    throw new Error('unexpected ' + u.pathname);
  };
  const handler = H.createPlantInfoHandler({
    env: n => ({ SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'anon-synthetic', WEB2_OPENAI_API_KEY: key })[n],
    fetch, now: () => Date.parse('2026-12-21T03:00:00Z'), sleep: async () => {}, log: (c, d) => calls.logs.push([c, d]),
  });
  const req = async (body, { token = TOKEN, method = 'POST' } = {}) => {
    const r = await handler(new Request(FN, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' }, body: method === 'POST' ? JSON.stringify(body) : undefined }));
    return { status: r.status, body: await r.json() };
  };
  return { req, calls };
}

test('로그인이 먼저: 없음·틀림·위임 열쇠는 401, 주인 아님 403 — AI는 부르지 않음', async () => {
  for (const token of [null, 'bad', DELEGATED]) {
    const h = harness(); const r = await h.req({ name: '남천' }, { token });
    assert.equal(r.status, 401); assert.equal(h.calls.ai.length, 0);
  }
  const h = harness({ owner: false }); const r = await h.req({ name: '남천' });
  assert.equal(r.status, 403); assert.equal(h.calls.ai.length, 0);
  const g = harness(); assert.equal((await g.req(null, { method: 'GET' })).status, 405);
});

test('몸통: {name, sci?}만, 길이·모양 검사(다른 키·빈 이름·긴 이름·이상한 학명은 400)', async () => {
  for (const body of [{}, { name: '' }, { name: '남천', workspace_id: WS }, { name: 'ㄱ'.repeat(61) }, { name: '남천', sci: '<script>' }, { name: 3 }, ['남천']]) {
    const h = harness(); const r = await h.req(body);
    assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(h.calls.ai.length, 0);
  }
  assert.deepEqual(M.plantInput({ name: '  남천  ', sci: 'Nandina domestica' }), { name: '남천', sci: 'Nandina domestica' });
});

test('하루 횟수·월 상한·사람별 한도를 넘으면 AI를 부르지 않는다', async () => {
  let h = harness({ requests: 80 }); assert.equal((await h.req({ name: '남천' })).status, 429); assert.equal(h.calls.ai.length, 0);
  h = harness({ monthTokens: 200_000_000 }); assert.equal((await h.req({ name: '남천' })).body.error, 'monthly_limit'); assert.equal(h.calls.ai.length, 0);
  h = harness({ month: { month: '2026-12', exempt: false, cap_krw: 0, openai_input_tokens: 0, openai_output_tokens: 0, gemini: [] } });
  const r = await h.req({ name: '남천' }); assert.equal(r.status, 429); assert.equal(r.body.error, 'ai_monthly_cap'); assert.equal(h.calls.ai.length, 0);
  h = harness({ key: '' }); assert.equal((await h.req({ name: '남천' })).status, 503); assert.equal(h.calls.ai.length, 0);
});

test('정상: 웹 검색 도구로 묻고 검사한 칸을 돌려주며 사용량을 숫자만 더한다', async () => {
  const h = harness(); const r = await h.req({ name: '남천' });
  assert.equal(r.status, 200); assert.equal(r.body.searched, true);
  assert.deepEqual(r.body.info, GOOD);
  assert.equal(h.calls.ai.length, 1);
  assert.deepEqual(h.calls.ai[0].tools, [{ type: 'web_search' }]);
  assert.equal(h.calls.ai[0].text.format.type, 'json_schema');
  assert.equal(h.calls.ai[0].store, false);
  assert.deepEqual(JSON.parse(h.calls.ai[0].input[1].content), { name: '남천', sci: '' });
  assert.deepEqual(h.calls.usage, [{ workspace_id: WS, user_id: OWNER, day: '2026-12-21', requests: 1, input_tokens: 100100 /* 100 + 웹 검색 1번(0.01달러 = 입력 10만 토큰 값) */, output_tokens: 50, updated_at: '2026-12-21T03:00:00.000Z' }]);
  assert.equal(h.calls.events.length, 1); assert.equal(h.calls.events[0].feature, 'other');
  assert.ok(h.calls.rest.every(p => !/app_notes/.test(p)), '노트 표는 읽지도 쓰지도 않는다');
});

test('웹 검색을 못 쓰는 모델이면(400 거절) 도구 없이 한 번 더 묻는다', async () => {
  const h = harness({ ai: [send({ error: { message: 'tools not supported' } }, 400), send(aiAnswer(GOOD))] });
  const r = await h.req({ name: '남천', sci: 'Nandina domestica' });
  assert.equal(r.status, 200); assert.equal(r.body.searched, false);
  assert.equal(h.calls.ai.length, 2); assert.equal(h.calls.ai[1].tools, undefined);
  assert.equal(h.calls.usage[0].requests, 1, '부른 한 번만 센다');
});

test('답 검사: 지어낸 모양·긴 글·뒤집힌 기온은 그 칸만 비우고, 다 비면 502', async () => {
  const bad = M.cleanPlantInfo({ ...GOOD, sci: '남천<b>', winter: '온실', tmin: 40, tmax: 10, size: 'ㄱ'.repeat(200), story: '가. '.repeat(10) + '<img src=x>' });
  assert.equal(bad.sci, ''); assert.equal(bad.winter, ''); assert.equal(bad.tmin, null); assert.equal(bad.tmax, null); assert.equal(bad.size, '');
  assert.ok((bad.story.match(/\./g) || []).length <= 5); assert.doesNotMatch(bad.story, /</);
  assert.equal(M.cleanPlantInfo({ sci: '', family: '', origin: '', life: '', size: '', winter: '', tmin: null, tmax: null, year: '', grow: '', story: '' }), null);
  const h = harness({ ai: [send(aiAnswer({ sci: '', family: '', origin: '', life: '', size: '', winter: '', tmin: null, tmax: null, year: '', grow: '', story: '' }))] });
  const r = await h.req({ name: '가상풀' }); assert.equal(r.status, 502); assert.equal(h.calls.usage.length, 1, '부른 것은 센다');
});

test('로그는 코드만: 이름·AI 답·열쇠를 싣지 않는다', async () => {
  const h = harness({ ai: [send({}, 400), send({}, 500), send({}, 500)] });
  await h.req({ name: '가상비밀식물' });
  const text = JSON.stringify(h.calls.logs);
  assert.doesNotMatch(text, /가상비밀식물|sk-synthetic/);
  const src = ['handler.ts', 'index.ts', 'model.mjs'].map(f => readFileSync(new URL('../../supabase/functions/plant-info/' + f, import.meta.url), 'utf8')).join('\n');
  assert.doesNotMatch(src, /SERVICE_ROLE|service_role/, '서버 키를 읽지 않는다');
  assert.doesNotMatch(src, /Deno\.env\.get\("(?!SUPABASE_URL|SUPABASE_ANON_KEY|WEB2_)/);
});

// 이용자 기능 줄이기(이슈 #5071): 식물은 [생활](기능 키 life) 화면이다. 서버도 같은 키로 닫고, AI를 끈 작업공간·판정 함수 없음도 닫힌다.
test('life 키가 없거나 기능 목록을 못 읽으면 403 feature_off — 몸통·한도·AI 0번; AI 끔은 403 ai_off; 한도 함수가 없으면(404) 503', async () => {
  for (const features of [[], ['calls', 'full_app'], send({}, 404), send({}, 500), 'life', [1, 'life']]) {
    const h = harness({ features }); const r = await h.req({ name: '남천' });
    assert.equal(r.status, 403); assert.deepEqual(r.body, { ok: false, error: 'feature_off' });
    assert.equal(h.calls.ai.length, 0); assert.equal(h.calls.usage.length, 0);
    assert.deepEqual(h.calls.rest, ['/rest/v1/app_workspace_members', '/rest/v1/rpc/app_my_features']);
  }
  const off = harness({ month: { month: '2026-12', exempt: false, ai_off: true, cap_krw: 0, openai_input_tokens: 0, openai_output_tokens: 0, gemini: [] } });
  const r = await off.req({ name: '남천' });
  assert.equal(r.status, 403); assert.deepEqual(r.body, { ok: false, error: 'ai_off', message: '이 계정에서는 AI 기능을 쓰지 않아요.' });
  assert.equal(off.calls.ai.length, 0); assert.equal(off.calls.usage.length, 0);
  for (const status of [404, 500, 403]) {
    const gone = harness({ month: send({}, status) }); const g = await gone.req({ name: '남천' });
    assert.equal(g.status, 503, '한도 함수 ' + status); assert.equal(g.body.error, 'usage_unavailable'); assert.equal(gone.calls.ai.length, 0);
  }
  const ok = harness(); assert.equal((await ok.req({ name: '남천' })).status, 200, '운영자(life 키)는 그대로');
});

test('답을 못 받은 호출(시간 초과)도 추정으로 센다', async () => {
  const h = harness({ ai: [Object.assign(new Response('{"broken', { status: 200 }))] });
  assert.equal((await h.req({ name: '가상풀' })).status, 502);
  assert.equal(h.calls.usage.length, 1); assert.equal(h.calls.events.length, 1);
  assert.ok(h.calls.usage[0].input_tokens > 0 && h.calls.usage[0].output_tokens > 0);
});
