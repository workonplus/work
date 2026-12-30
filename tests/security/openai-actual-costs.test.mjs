import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../supabase/functions/drive-summary/core.mjs';
import { OPENAI_COSTS_URL } from '../../supabase/functions/drive-summary/openai-costs.mjs';

// 요청 #5421 ③: OpenAI 실제 청구 — 주인만, 6시간에 한 번, 열쇠는 OpenAI 주소로만, 실패하면 추정만.
const KEY = 'synthetic-admin-key-0123456789';
const sec = iso => Date.parse(iso) / 1000;
const bucket = (day, ...values) => ({ object: 'bucket', start_time: sec(`${day}T00:00:00Z`), end_time: sec(`${day}T00:00:00Z`) + 86400, results: values.map(value => ({ amount: { value, currency: 'usd' } })) });
const DATA = [bucket('2026-11-30', 2), bucket('2026-12-01', 0.5, '0.25'), bucket('2026-12-28', 0.25)];

function harness({ key = KEY, entries = [], costs = async () => Response.json({ data: DATA, has_more: false }), at = '2026-12-29T05:00:00Z', writeStatus = 201 } = {}) {
  const calls = [], clock = { at: new Date(at) }, table = [...entries];
  let n = 0;
  const fetcher = async (input, init = {}) => {
    const url = new URL(input), method = init.method || 'GET';
    calls.push({ url, method, init });
    if (url.hostname === 'api.openai.com') return costs(url, init);
    if (url.pathname === '/auth/v1/user') return ['Bearer owner-jwt', 'Bearer other-jwt'].includes(init.headers.Authorization) ? Response.json({ id: init.headers.Authorization.slice(7, 12) }) : Response.json({}, { status: 401 });
    const name = url.pathname.split('/').at(-1);
    if (name === 'app_workspaces') return Response.json([{ id: 'ws' }]);
    if (name === 'app_workspace_members') return Response.json(url.searchParams.get('user_id') === 'eq.owner' ? [{ user_id: 'owner', role: 'owner' }] : []);
    if (name === 'app_ai_daily_usage') return Response.json([{ day: '2026-12-10', requests: 1, input_tokens: 5_000_000, output_tokens: 0 }]);
    if (name === 'app_ai_cost_entries') {
      if (method === 'POST') { if (writeStatus < 300) table.push({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, created_at: clock.at.toISOString(), ...JSON.parse(init.body) }); return new Response(null, { status: writeStatus }); }
      if (method === 'DELETE') { const ids = url.searchParams.get('id').slice(4, -1).split(','); for (let i = table.length; i--;) if (ids.includes(table[i].id)) table.splice(i, 1); return new Response(null, { status: 204 }); }
      return Response.json([...table].reverse());
    }
    return Response.json([]);
  };
  const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon', WEB2_OPENAI_ADMIN_KEY: key };
  const handler = createHandler({ env, fetcher, now: () => clock.at });
  const get = async (jwt = 'owner-jwt') => { const r = await handler(new Request('https://edge.test/drive-summary?action=ai_usage', { headers: { Authorization: `Bearer ${jwt}` } })); const text = await r.text(); return { status: r.status, text, body: JSON.parse(text) }; };
  return { get, calls, table, clock, asks: () => calls.filter(c => c.url.hostname === 'api.openai.com') };
}
const mute = async fn => { const old = console.warn, logs = []; console.warn = (...a) => logs.push(a.join(' ')); try { await fn(logs); } finally { console.warn = old; } };

test('주인: 이번 달 실제 청구를 보이고, 열쇠는 OpenAI 비용 주소에만 간다', async () => {
  const h = harness(), r = await h.get();
  assert.equal(r.status, 200);
  assert.equal(r.body.openai.krw, 1400); // 1달러
  assert.equal(r.body.openai.actual, true); assert.equal(r.body.openai.actual_state, 'ok');
  assert.equal(r.body.openai.actual_read_at, '2026-12-29T05:00:00.000Z'); assert.equal(r.body.openai.estimate_krw, 700);
  const [ask] = h.asks();
  assert.equal(h.asks().length, 1); assert.equal(ask.method, 'GET');
  assert.equal(ask.url.origin + ask.url.pathname, OPENAI_COSTS_URL); assert.equal(ask.init.redirect, 'error');
  assert.equal(ask.url.searchParams.get('start_time'), String(sec('2026-11-01T00:00:00Z')));
  assert.equal(ask.init.headers.Authorization, `Bearer ${KEY}`);
  for (const c of h.calls.filter(c => c !== ask)) assert.ok(!(c.url.href + JSON.stringify(c.init)).includes(KEY));
  assert.ok(!r.text.includes(KEY));
  // 저장은 소유자 토큰으로 있는 표에: 지난달 확정 1줄 + 이번 달 1줄
  for (const c of h.calls.filter(c => c.method !== 'GET')) { assert.equal(c.init.headers.Authorization, 'Bearer owner-jwt'); assert.equal(c.init.headers.apikey, 'anon'); assert.ok(c.url.pathname.endsWith('/app_ai_cost_entries')); }
  assert.deepEqual(h.table.map(e => [e.month, e.amount_krw]), [['2026-11-01', 2800], ['2026-12-01', 1400]]);
});

test('주인이 아니면 OpenAI를 부르지 않는다', async () => {
  for (const [jwt, status] of [['other-jwt', 403], ['nobody', 401]]) { const h = harness(); assert.equal((await h.get(jwt)).status, status); assert.equal(h.asks().length, 0); assert.equal(h.table.length, 0); }
});

test('6시간 안에는 저장한 값을 쓰고(다른 인스턴스도), 지나면 다시 읽어 이번 달 줄은 하나만 남긴다', async () => {
  const h = harness();
  await h.get(); h.clock.at = new Date('2026-12-29T10:00:00Z');
  assert.equal((await h.get()).body.openai.actual_read_at, '2026-12-29T05:00:00.000Z'); assert.equal(h.asks().length, 1);
  const other = harness({ entries: h.table, at: '2026-12-29T10:30:00Z' });
  assert.equal((await other.get()).body.openai.krw, 1400); assert.equal(other.asks().length, 0);
  h.clock.at = new Date('2026-12-29T11:30:00Z');
  assert.equal((await h.get()).body.openai.actual_read_at, '2026-12-29T11:30:00.000Z'); assert.equal(h.asks().length, 2);
  assert.equal(h.table.filter(e => e.month === '2026-12-01').length, 1); assert.equal(h.table.filter(e => e.month === '2026-11-01').length, 1);
});

test('달이 끝난 뒤 손으로 넣은 지난달 청구는 지우거나 덧쓰지 않는다', async () => {
  const manual = { id: 'a0000000-0000-4000-8000-000000000001', provider: 'openai', kind: 'bill', amount_krw: 3333, month: '2026-11-01', created_at: '2026-12-05T00:00:00Z' };
  const h = harness({ entries: [manual] }); await h.get();
  assert.deepEqual(h.table.filter(e => e.month === '2026-11-01'), [manual]);
});

test('키 없음·거절·장애·모양 틀림: 추정만 보이고 까닭을 알리며, 6시간 안에는 다시 부르지 않는다', () => mute(async logs => {
  const old = { id: 'a0000000-0000-4000-8000-000000000002', provider: 'openai', kind: 'bill', amount_krw: 9999, month: '2026-12-01', created_at: '2026-12-28T05:00:00Z' };
  const none = harness({ key: '', entries: [old] }), n = await none.get();
  assert.deepEqual([n.body.openai.actual_state, n.body.openai.actual, n.body.openai.krw, none.asks().length], ['no_key', false, 700, 0]);
  for (const [costs, state] of [
    [async () => Response.json({ error: { message: `Incorrect key ${KEY}` } }, { status: 401 }), 'rejected'],
    [async () => Response.json({}, { status: 403 }), 'rejected'],
    [async () => Response.json({}, { status: 500 }), 'unavailable'],
    [async () => { throw new Error(`network ${KEY}`); }, 'unavailable'],
    [async () => Response.json({ data: [{ ...DATA[1], results: [{ amount: { value: 1, currency: 'eur' } }] }] }), 'unavailable'],
    [async () => Response.json({ data: [], has_more: true, next_page: 'same' }), 'unavailable'],
    [async () => Response.json({ data: [], has_more: false }), 'waiting'],
  ]) {
    const h = harness({ costs }), r = await h.get(), asked = h.asks().length;
    assert.deepEqual([r.status, r.body.openai.actual_state, r.body.openai.actual, r.body.openai.krw], [200, state, false, 700]);
    assert.ok(!r.text.includes(KEY)); await h.get(); assert.equal(h.asks().length, asked, '다시 부르지 않음');
    assert.equal(h.table.filter(e => e.month === '2026-12-01').length, 0);
  }
  // 잠깐 장애면 사흘 안에 읽은 값을 그 시각과 함께 계속 보인다. 거절이면 추정만.
  const down = await harness({ entries: [old], costs: async () => Response.json({}, { status: 503 }) }).get();
  assert.deepEqual([down.body.openai.krw, down.body.openai.actual_read_at], [9999, '2026-12-28T05:00:00.000Z']);
  assert.equal((await harness({ entries: [old], costs: async () => Response.json({}, { status: 401 }) }).get()).body.openai.actual, false);
  assert.ok(logs.length > 0 && logs.every(l => !l.includes(KEY) && !l.includes('Incorrect')));
}));

test('저장에 실패해도 읽은 값은 보이고 바로 다시 부르지 않는다. 여러 쪽은 이어 읽는다', () => mute(async () => {
  const h = harness({ writeStatus: 403, costs: async url => url.searchParams.get('page') ? Response.json({ data: [DATA[2]], has_more: false }) : Response.json({ data: [DATA[1]], has_more: true, next_page: 'p2' }) });
  assert.equal((await h.get()).body.openai.krw, 1400); assert.equal(h.asks().length, 2);
  assert.equal((await h.get()).body.openai.krw, 1400); assert.equal(h.asks().length, 2);
}));
