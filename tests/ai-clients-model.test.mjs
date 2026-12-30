// MCP-다른AI(설계 docs/design/mcp-other-ai.md, 요청 #5427): 다른 AI 연결(ChatGPT·Gemini 등)의 화면 판정(app/ai-clients-model.mjs)과 되돌리기 한 곳(app/mcp-write-undo.js).
// 화면 판정은 편의다 — 실제 차단은 Auth와 DB 문지기(시험 tests/auth-handoff/mcp-other-ai-rows-db.test.mjs). 가짜 자료만.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../app/ai-clients-model.mjs';
import {readDetails, safeConsentRedirect, consentRefusal, botClients} from '../app/mcp-read-model.mjs';

const BACK = 'https://ai.example.test/oauth/back';
const ROW = {workspace_id: 'w1', client_id: 'cid-gpt', client_key: 'chatgpt', name: 'ChatGPT', redirect_uri: BACK, kind: 'general', enabled: false, write_on: false,
  revoked_before: null, area_diary: true, area_calls: false, area_recordings: true, area_basket: true, area_family: true, area_telegram: true, area_reading: true};
const ask = (clientId, redirectUri) => ({kind: 'ask', clientId, clientName: 'whatever', redirectUri, scope: ''});

test('연결 표 줄 → 다른 AI 연결: 일반 줄만, Claude 줄·봇·사진 줄·모양 틀린 줄은 뺀다', () => {
  const list = A.otherClients([ROW,
    {...ROW, client_id: 'cid-claude', client_key: 'claude', name: 'Claude'},
    {...ROW, client_id: 'cid-bot', client_key: 'tg_bot', kind: 'bot'},
    {...ROW, client_id: 'cid-photo', client_key: 'muse_photo', kind: 'photo'},
    {...ROW, client_id: '', client_key: 'gemini'},
    {...ROW, client_id: 'cid-x', client_key: 'Bad Key'},
    {...ROW, client_id: 'cid-http', client_key: 'gemini', redirect_uri: 'http://ai.example.test/back'},
    {...ROW, client_id: 'cid-hash', client_key: 'gemini', redirect_uri: BACK + '#x'},
    {...ROW, client_id: 'cid-user', client_key: 'gemini', redirect_uri: 'https://u:p@ai.example.test/back'},
    {...ROW, client_id: 'cid-space', client_key: 'gemini', redirect_uri: BACK + ' https://evil.example.test/'},
    null, 'x']);
  assert.equal(list.length, 1);
  const c = list[0];
  assert.deepEqual({workspaceId: c.workspaceId, clientId: c.clientId, key: c.key, name: c.name, redirectUri: c.redirectUri, enabled: c.enabled, writeOn: c.writeOn, revokedBefore: c.revokedBefore},
    {workspaceId: 'w1', clientId: 'cid-gpt', key: 'chatgpt', name: 'ChatGPT', redirectUri: BACK, enabled: false, writeOn: false, revokedBefore: null});
  // 영역: 꺼 둔 칸만 꺼짐. 켜짐·쓰기는 true일 때만 켜짐(모르는 값은 꺼진 쪽).
  assert.deepEqual(c.areas, {diary: true, calls: false, recordings: true, basket: true, family: true, telegram: true, reading: true});
  assert.equal(A.otherClients([{...ROW, enabled: 'true', write_on: 1}])[0].enabled, false);
  assert.equal(A.otherClients([{...ROW, enabled: 'true', write_on: 1}])[0].writeOn, false);
  // 늦게 생긴 칸(저장한 글)이 줄에 없으면 그 칸은 '없음'으로 본다(그 줄을 그리지 않는다).
  const {area_reading: _gone, ...old} = ROW;
  assert.equal(A.otherClients([old])[0].has.reading, false);
  assert.equal(c.has.reading, true);
  assert.deepEqual(A.otherClients(null), []);
  assert.equal(A.stateText(c), '꺼짐');
  assert.equal(A.stateText({...c, enabled: true}), '켜짐');
  assert.equal(A.stateText({...c, enabled: true, writeOn: true}), '읽기·쓰기 켜짐');
  assert.equal(A.hostOf(c), 'ai.example.test');
});

test('동의 요청: client_id가 정확히 같은 줄만, 되돌아갈 곳도 글자 하나까지 같아야 통과', () => {
  const others = A.otherClients([ROW, {...ROW, client_id: 'cid-gem', client_key: 'gemini', name: 'Gemini', redirect_uri: 'https://gem.example.test/r/one'}]);
  const c = A.otherClientFor(ask('cid-gpt', BACK), others);
  assert.equal(c.key, 'chatgpt');
  assert.equal(A.otherConsentRefusal({details: ask('cid-gpt', BACK), owner: true, client: c}), '');
  // 등록 안 된 클라이언트(이름만 같거나 주소만 같음)는 다른 AI 연결로 받지 않는다 → 전부터 있던 Claude 검사가 거절한다.
  assert.equal(A.otherClientFor(ask('cid-unknown', BACK), others), null);
  assert.equal(A.otherClientFor(ask('', BACK), others), null);
  assert.equal(A.otherClientFor({kind: 'redirect', url: BACK}, others), null);
  assert.equal(consentRefusal({details: ask('cid-unknown', BACK), owner: true, settings: {allowedClientId: 'cid-claude'}, bots: []}), 'redirect');
  assert.equal(consentRefusal({details: ask('cid-unknown', BACK), owner: true, settings: null, bots: []}), 'not_ready');
  // 되돌아갈 곳이 다르면(뒤에 글자 하나, 다른 길, 다른 AI의 주소, 물음표 값) 거절.
  for (const uri of [BACK + '/', BACK + '?x=1', 'https://ai.example.test/oauth/other', 'https://gem.example.test/r/one', 'https://evil.example.test/oauth/back', BACK.toUpperCase(), ''])
    assert.equal(A.otherConsentRefusal({details: ask('cid-gpt', uri), owner: true, client: c}), 'other_redirect', uri);
  assert.equal(A.otherConsentRefusal({details: ask('cid-gpt', BACK), owner: false, client: c}), 'not_owner');
  assert.equal(A.otherConsentRefusal({details: ask('cid-gpt', BACK), owner: true, client: null}), 'bad_request');
  assert.equal(A.otherConsentRefusal({details: {kind: 'bad'}, owner: true, client: c}), 'bad_request');
  assert.match(A.OTHER_REFUSE.other_redirect, /허락하지 마세요/);
});

test('허락 뒤 따라갈 주소: 등록된 그 주소(뒤에 code·state)만, 다른 곳은 따라가지 않는다', () => {
  const others = A.otherClients([ROW]);
  assert.equal(safeConsentRedirect(BACK + '?code=abc&state=s', others), BACK + '?code=abc&state=s');
  for (const raw of ['https://evil.example.test/oauth/back?code=abc', 'https://ai.example.test/oauth/back/more?code=abc', 'http://ai.example.test/oauth/back?code=abc',
    'https://u:p@ai.example.test/oauth/back?code=abc', 'javascript:alert(1)', '']) assert.equal(safeConsentRedirect(raw, others), '', raw);
  // 등록된 줄이 없으면(주인 아님·못 읽음) 다른 AI 주소로는 가지 않는다.
  assert.equal(safeConsentRedirect(BACK + '?code=abc', []), '');
  // 이미 허락한 연결이면 Auth가 주소만 준다 — 그때도 등록된 주소일 때만.
  assert.deepEqual(readDetails({redirect_url: BACK + '?code=abc'}, others), {kind: 'redirect', url: BACK + '?code=abc'});
  assert.deepEqual(readDetails({redirect_url: 'https://evil.example.test/?code=abc'}, others), {kind: 'redirect', url: ''});
  // 다른 AI 줄은 봇 줄 목록에 섞이지 않는다(봇 검사는 종류 bot만).
  assert.deepEqual(botClients([ROW]), []);
});

test('고치기 주소는 그 줄 하나만, 기록은 그 연결 것만', () => {
  const c = A.otherClients([{...ROW, workspace_id: 'w 1', client_id: 'cid&gpt'}])[0];
  assert.equal(A.clientRowUrl(c), '/rest/v1/app_mcp_clients?workspace_id=eq.w%201&client_id=eq.cid%26gpt');
  assert.equal(A.logFilter('chatgpt'), 'client_key=eq.chatgpt');
  // 모양이 틀린 이름은 조건에 그대로 넣지 않는다(아무 줄도 고르지 않는 조건).
  for (const bad of ['', null, 'a,b', 'x)&or=(', 'Chat GPT']) assert.equal(A.logFilter(bad), 'client_key=eq.none', String(bad));
  assert.equal(A.exceptFilter(['chatgpt', 'gemini']), '&client_key=not.in.(chatgpt,gemini)');
  assert.equal(A.exceptFilter(['chatgpt', 'claude', 'x)&y', null]), '&client_key=not.in.(chatgpt)');
  assert.equal(A.exceptFilter([]), '');
  assert.equal(A.exceptFilter(null), '');
});

test('첫 화면 AI 연결 줄: 하나라도 켜져 있으면 켜짐, 연결이 둘 이상이면 켜진 이름을 짧게', () => {
  const c = (name, enabled) => ({name, enabled});
  assert.deepEqual(A.connectionSummary({}), {show: false});
  assert.deepEqual(A.connectionSummary({claude: null, others: []}), {show: false});
  assert.deepEqual(A.connectionSummary({claude: true}), {text: '켜짐'});
  assert.deepEqual(A.connectionSummary({claude: false}), {text: '꺼짐'});
  assert.deepEqual(A.connectionSummary({claude: false, others: [c('가상AI', true)]}), {text: '가상AI 켜짐'});
  assert.deepEqual(A.connectionSummary({claude: true, others: [c('가상AI', true)]}), {text: 'Claude·가상AI 켜짐'});
  assert.deepEqual(A.connectionSummary({claude: true, others: [c('가상AI', true), c('다른AI', true)]}), {text: 'Claude 외 2개 켜짐'});
  assert.deepEqual(A.connectionSummary({claude: false, others: [c('가상AI', false)]}), {text: '꺼짐'});
  assert.deepEqual(A.connectionSummary({claude: null, others: [c('가상AI', false)]}), {text: '꺼짐'});
});
