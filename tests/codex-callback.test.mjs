// MCP-다른AI Codex(설계 docs/design/mcp-other-ai.md 10절): 이 PC에서 도는 Codex 연결의 화면 판정. 가짜 클라이언트만.
// 지킬 것: 이 PC 안(http 127.0.0.1)으로 돌아가는 길은 짧은 이름 codex인 일반 줄의 정한 주소 하나뿐이고 켜진 동안만 열린다. 다른 연결은 http·이 PC 안 주소로 돌아갈 길이 전혀 없다.
// 실제 차단은 Auth와 DB(시험 tests/auth-handoff/mcp-codex-local-db.test.mjs)다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {otherClients, otherConsentRefusal, codexRedirectRefusal, hostOf, OTHER_REFUSE} from '../app/ai-clients-model.mjs';
import {CODEX_CALLBACK, REFUSE, botClients, consentRefusal, isLocalHost, readDetails, safeConsentRedirect} from '../app/mcp-read-model.mjs';

const uri = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA';
const row = {kind: 'general', client_id: 'fixture', client_key: 'codex', name: 'Codex', enabled: true, redirect_uri: uri};
const on = otherClients([row]), off = otherClients([{...row, enabled: false}]);
const details = {kind: 'ask', clientId: 'fixture', clientName: 'Codex', redirectUri: uri};
const check = (d, {owner = true, client = on[0]} = {}) => otherConsentRefusal({details: d, owner, client});
const near = [uri + '/', uri.replace('55437', '55438'), uri.replace(':55437', ''), uri.replace('127.0.0.1', 'localhost'), uri.replace('127.0.0.1', '[::1]'), uri.replace('127.0.0.1', '127.0.0.2'),
  uri.replace('127.0.0.1', '127.0.0.1.example.org'), uri.replace('127.0.0.1', 'user@127.0.0.1'), uri.replace('http:', 'https:'), uri.replace('/callback/', '/other/'), uri + '?next=x', uri + '#x', uri.toUpperCase()];

test('Codex 줄: 등록된 주소와 글자 하나까지 같을 때만, 주인만, 그 클라이언트만', () => {
  assert.equal(CODEX_CALLBACK, uri);
  assert.equal(check(details), '');
  assert.equal(check(details, {owner: false}), 'not_owner');
  assert.equal(check({...details, clientId: 'other'}), 'other_redirect');
  for (const u of near) {
    assert.equal(check({...details, redirectUri: u}), 'other_redirect', u);
    assert.deepEqual(otherClients([{...row, redirect_uri: u}]), [], u);
    assert.equal(safeConsentRedirect(u + '?code=x&state=y', on), '', u);
  }
  assert.equal(hostOf(on[0]), '이 PC (127.0.0.1)');
});

test('꺼짐은 꺼졌다고 말한다: 주소가 틀리면 주소 까닭이 먼저', () => {
  assert.equal(check(details, {client: off[0]}), 'codex_off');
  assert.equal(check({...details, redirectUri: uri + '/'}, {client: off[0]}), 'other_redirect');
  assert.equal(OTHER_REFUSE.codex_off, '내 프로필 › AI 연결에서 Codex 연결을 먼저 켜 주세요.');
  // 이미 허락한 연결이면 Auth가 주소만 준다.
  const answer = {redirect_url: uri + '?code=x&state=y'};
  assert.equal(codexRedirectRefusal(answer, on), '');
  assert.equal(codexRedirectRefusal(answer, off), 'codex_off');
  assert.equal(codexRedirectRefusal(answer, []), 'other_redirect');
  assert.equal(codexRedirectRefusal({redirect_url: uri + '?code=x'}, on), 'other_redirect');
  // Codex 주소가 아니면 이 판정은 끼어들지 않는다(다른 연결의 거절 글은 전과 같다).
  for (const a of [null, {}, {authorization_id: 'a'}, {redirect_url: 'https://evil.example.test/?code=x'}, {redirect_url: 'https://claude.ai/api/mcp/auth_callback?code=x'}]) assert.equal(codexRedirectRefusal(a, off), '');
  // 다른 AI는 전처럼 꺼진 채로도 허락할 수 있다.
  const [gpt] = otherClients([{...row, client_key: 'chatgpt', enabled: false, redirect_uri: 'https://ai.example.test/back'}]);
  assert.equal(check({...details, redirectUri: 'https://ai.example.test/back'}, {client: gpt}), '');
});

test('허락 뒤 주소: 켜진 Codex 줄에, state 하나와 code·error 중 하나만 붙은 것만 그대로', () => {
  const ok = uri + '?code=x&state=y', refused = uri + '?error=access_denied&state=y';
  assert.equal(safeConsentRedirect(ok, on), ok);
  assert.equal(safeConsentRedirect(refused, on), refused);
  assert.deepEqual(readDetails({redirect_url: ok}, on), {kind: 'redirect', url: ok});
  for (const list of [[], null, off, [{...on[0], key: 'other'}], [{...on[0], clientId: ''}], [{...on[0], redirectUri: uri + '/'}]]) assert.equal(safeConsentRedirect(ok, list), '');
  for (const tail of ['#fragment', '&state=z', '&code=y', '&error=x', ' ', '\n']) assert.equal(safeConsentRedirect(ok + tail, on), '', JSON.stringify(tail));
  for (const q of ['?code=x', '?state=y', '?code=&state=y', '?code=x&state=', '']) assert.equal(safeConsentRedirect(uri + q, on), '', q);
});

test('Codex 말고는 어떤 연결도 http나 이 PC 안 주소로 돌아가지 못한다', () => {
  const local = [uri, ...near, 'http://ai.example.test/back', 'http://localhost/cb', 'https://localhost/cb', 'https://a.localhost/cb', 'https://localhost./cb', 'https://127.0.0.1/cb', 'https://127.9.9.9/cb',
    'https://2130706433/cb', 'https://0x7f.1/cb', 'https://0.0.0.0/cb', 'https://[::1]/cb', 'https://[::]/cb', 'https://[::ffff:127.0.0.1]/cb'];
  for (const u of local) {
    const back = u + (u.includes('?') ? '&' : '?') + 'code=x&state=y';
    for (const key of ['chatgpt', 'gemini', 'muse', 'codex2', 'claude']) {
      assert.deepEqual(otherClients([{...row, client_key: key, redirect_uri: u}]), [], key + ' ' + u);
      // 목록을 거치지 않은 줄을 그대로 넣어도 따라가지 않는다.
      assert.equal(safeConsentRedirect(back, [{key, clientId: 'c', enabled: true, redirectUri: u}]), '', key + ' ' + u);
    }
    for (const key of ['tg_bot', 'codex']) assert.deepEqual(botClients([{...row, kind: 'bot', client_key: key, redirect_uri: u}]), [], u);
    assert.equal(safeConsentRedirect(back, [{clientId: 'b', name: '봇', redirectUri: u}]), '', u);
    assert.equal(safeConsentRedirect(back, []), '', u);
    // 표에 없는 클라이언트(이름이 Claude·Codex여도)는 Claude 검사에서 거절.
    for (const clientName of ['Claude', 'Codex']) assert.equal(consentRefusal({details: {kind: 'ask', clientId: 'x', clientName, redirectUri: u}, owner: true, settings: {allowedClientId: null}, bots: []}), 'redirect', u);
  }
  // 바깥 주소는 전과 같이 받는다(이름에 localhost·127이 섞였을 뿐인 곳).
  for (const h of ['claude.ai', 'chatgpt.com', 'notlocalhost', 'localhost.example.org', '127.example.org', '128.0.0.1']) assert.equal(isLocalHost(h), false, h);
  assert.equal(otherClients([{...row, client_key: 'chatgpt', redirect_uri: 'https://ai.example.test/back'}]).length, 1);
});

test('이 PC 안 주소는 화면·DB 파일에서 같은 글자 하나이고, 안내 글자가 깨지지 않았다', () => {
  const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  const sql = read('supabase/migrations/20270129000000_mcp_codex_local.sql');
  assert.deepEqual([...new Set(sql.match(/http:\/\/[^\s'"]+/g))], [uri]);
  assert.deepEqual([...new Set(read('app/mcp-read-model.mjs').match(/'http:\/\/[^']+'/g))], [`'${uri}'`]);
  const consent = read('app/oauth-consent/consent.js');
  assert.match(consent, /data-mc-local>허락하면 이 PC에서 도는 Codex 프로그램으로 돌아가요\. 이 PC에서 방금 직접 시작한 연결일 때만 허락하세요\.</);
  for (const f of ['app/oauth-consent/consent.js', 'app/ai-clients-model.mjs', 'app/mcp-read-model.mjs', 'supabase/migrations/20270129000000_mcp_codex_local.sql',
    ...['precheck.sql', 'postcheck.sql', 'snapshot.sql', 'rollback.sql', 'summary.md'].map(k => 'docs/20270129000000_mcp_codex_local.' + k)]) {
    const text = read(f);
    assert.doesNotMatch(text, /\ufeff|\ufffd|\?{3,}|\? PC/, f);
  }
  assert.doesNotMatch(Object.values({...REFUSE, ...OTHER_REFUSE}).join(' '), /\?\?/);
});
