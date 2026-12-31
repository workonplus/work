import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHandler, TOOLS, TG_SEND_TOOLS, LEGACY_NAMES, findTool, envelope, NOTICE } from '../../supabase/functions/mcp-read/core.mjs';

// 요청 #5420(설계 docs/design/tg-ai-off.md 7절): 텔레그램 수집함 찾기 도구 tg_search·tg_get은 내렸다. 보내기·주소록 도구는 그대로다.
const env = { supabaseUrl: 'https://example.supabase.co', anonKey: 'public-anon', resourceUrl: 'https://example.supabase.co/functions/v1/mcp-read' };
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const token = `${b64({ alg: 'none' })}.${b64({ sub: 'u1', client_id: 'claude' })}.signature-part-xx`;
const GONE = ['tg_search', 'tg_get', 'web2_tg_search', 'web2_tg_get'];
const fake = (calls, allowed = false) => async (url, init = {}) => {
  calls.push({ url, init });
  if (url.endsWith('/auth/v1/oauth/userinfo')) return new Response(JSON.stringify({ sub: 'u1' }), { status: 200 });
  if (url.endsWith('/rpc/app_mcp_write_tools')) return new Response(JSON.stringify({ allowed, tg_send: allowed }), { status: 200 });
  return new Response(JSON.stringify({ records: [] }), { status: 200 });
};
const post = (body) => new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }) });
const list = async (allowed) => (await (await createHandler({ env, fetchImpl: fake([], allowed) })(post({ method: 'tools/list' }))).json()).result.tools;

test('도구 목록: 읽기 24개, 수집함 도구 둘은 없고 다른 설명에도 이름이 없다', async () => {
  const tools = await list(false);
  assert.equal(tools.length, 24);
  assert.equal(TOOLS.length, 24);
  assert.deepEqual(tools.filter((t) => t.name.startsWith('tg_')), []);
  assert.doesNotMatch(JSON.stringify(await list(true)), /tg_search|tg_get\b|수집함/);
  for (const name of GONE) { assert.equal(findTool(name), null, name); assert.equal(Object.hasOwn(LEGACY_NAMES, name), false, name); }
});

test('보내기·주소록 도구는 그대로 보인다', async () => {
  assert.deepEqual((await list(true)).filter((t) => t.name.startsWith('tg_')).map((t) => t.name), TG_SEND_TOOLS.map((t) => t.name));
  for (const name of ['tg_recipients_find', 'tg_sends_list', 'tg_contacts_resolve', 'tg_contact_save', 'tg_contact_trash', 'tg_send_prepare', 'tg_send_confirm', 'tg_send_cancel']) assert.ok(findTool(name), name);
});

test('목록을 다시 받지 않은 대화가 옛 이름으로 불러도 DB에 가지 않고 없어진 까닭과 원문 자리만 답한다', async () => {
  for (const name of GONE) {
    const calls = [];
    const { result } = await (await createHandler({ env, fetchImpl: fake(calls) })(post({ method: 'tools/call', params: { name, arguments: { query: '가상 낱말' } } }))).json();
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /^CLOSED: 텔레그램 수집함 찾기는 없어졌습니다\..*구글 드라이브/);
    assert.deepEqual(calls.filter((c) => c.url.includes('/rest/v1/')), [], name);
  }
});

test('봉투: 남은 도구의 안내는 그대로, 수집함 전용 안내·칸이 없다', () => {
  const body = envelope({ records: [], period: { from: '2026-09-02', to: '2026-12-01' }, hint: 'x' }, 't', TOOLS.find((t) => t.name === 'calls_list')).structuredContent;
  assert.equal(body.notice, NOTICE);
  assert.equal('hint' in body || 'period' in body || 'untrusted_text' in body, false);
  assert.doesNotMatch(readFileSync(new URL('../../supabase/functions/mcp-read/core.mjs', import.meta.url), 'utf8'), /app_mcp_tg_|TG_NOTICE/);
});
