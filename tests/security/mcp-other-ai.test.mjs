// MCP-다른AI(설계 docs/design/mcp-other-ai.md, 요청 #5427): 다른 AI 연결(ChatGPT·Gemini)을 더하면서 보호 장치를 낮추지 않았는지 원문으로 본다.
// - 문지기의 마지막 판들이 연결 줄 찾기(작업공간 + 열쇠 client_id)·연결마다 세는 상한·기록의 연결 이름을 그대로 두고 있다(이 PR은 문지기를 바꾸지 않는다).
// - 누구나 클라이언트를 등록하는 길(DCR)·와일드카드 되돌아올 주소·anon/PUBLIC 권한을 더하지 않았다. 줄은 SQL로만, 꺼진 채로.
// - 같은 입구(mcp-read)가 AI에게 돌려주는 글에 특정 AI 이름이 없다(어느 연결이든 같은 글).
// 동작 시험은 tests/auth-handoff/mcp-other-ai-rows-db.test.mjs(DB)와 tests/app-e2e/ai-clients.spec.mjs(화면)에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import * as core from '../../supabase/functions/mcp-read/core.mjs';

const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const migrations = readdirSync(new URL('../../supabase/migrations/', import.meta.url)).filter(f => f.endsWith('.sql')).sort();
// 그 함수를 마지막으로 다시 만든 migration의 함수 원문.
function lastBody(fname) {
  const re = new RegExp('create (or replace )?function ' + fname.replace('.', '\\.') + '\\(');
  for (const file of [...migrations].reverse()) {
    const src = read('supabase/migrations/' + file), all = [...src.matchAll(new RegExp(re, 'g'))];
    if (!all.length) continue;
    const i = all.at(-1).index, a = src.indexOf('$$', i), b = src.indexOf('$$', a + 2);
    return {file, head: src.slice(i, a), body: src.slice(a + 2, b)};
  }
  throw new Error('missing ' + fname);
}
const flat = s => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ');

test('문지기 마지막 판: 연결 줄은 작업공간 + 열쇠 client_id로만 찾고, 없으면 거절, 상한·기록은 연결마다', () => {
  const gate = lastBody('private.app_mcp_gate'), g = flat(gate.body);
  assert.match(flat(gate.head), /security definer set search_path = ''/);
  // 일반 로그인 열쇠(client_id 없음) 거절 → 주인 작업공간 하나 → 그 작업공간의 이 열쇠 연결 줄(잠금) → 없거나 일반 줄이 아니면 거절.
  assert.match(g, /if v_uid is null or v_client = '' then raise exception using errcode = 'PT403', message = 'NOT_ALLOWED'/);
  assert.match(g, /if v_owned <> 1 or v_ws is null or not private\.app_is_workspace_owner\(v_ws\) then raise exception/);
  assert.match(g, /from public\.app_mcp_clients c where c\.workspace_id = v_ws and c\.client_id = v_client for update/);
  // 줄이 없으면 거절. 받는 종류는 일반 연결과 텔레그램 봇뿐(사진 전용 줄은 읽기 도구를 못 쓴다).
  assert.match(g, /if v_c\.workspace_id is null or v_c\.kind not in \('general', 'bot'\) or [^;]*then raise exception using errcode = 'PT403', message = 'NOT_ALLOWED'/);
  assert.match(g, /if v_enabled is not true then raise exception using errcode = 'PT403', message = 'DISCONNECTED'/);
  assert.match(g, /if v_started is null or v_started <= v_revoked then raise exception using errcode = 'PT403', message = 'DISCONNECTED'/);
  // 상한은 그 연결의 기록만 센다(다른 연결이 내 몫을 쓰지 못한다).
  assert.ok((g.match(/l\.workspace_id = v_ws and l\.client_key = v_c\.client_key/g) || []).length >= 1, gate.file);
  assert.match(g, /message = 'RATE_LIMITED'/);
  assert.doesNotMatch(g, /client_key = 'claude'|client_name|redirect_uri/);

  const check = lastBody('private.app_mcp_write_check'), c = flat(check.body);
  assert.match(flat(check.head), /security definer set search_path = ''/);
  assert.match(c, /if v_uid is null or v_client = '' then return pg_catalog\.jsonb_build_object\('status', 'NOT_ALLOWED'\)/);
  assert.match(c, /from public\.app_mcp_clients c where c\.workspace_id = v_ws and c\.client_id = v_client/);
  assert.match(c, /if v_c\.workspace_id is null then return pg_catalog\.jsonb_build_object\('status', 'NOT_ALLOWED'\)/);
  assert.match(c, /private\.app_workspace_has_feature\(v_ws, 'mcp_write'\)/);
  assert.match(c, /if v_c\.enabled is not true then return v_info \|\| pg_catalog\.jsonb_build_object\('status', 'DISCONNECTED'\)/);
  assert.match(c, /if v_c\.write_on is not true then return v_info \|\| pg_catalog\.jsonb_build_object\('status', 'WRITE_OFF'\)/);
  assert.doesNotMatch(c, /client_key = 'claude'/);

  const wgate = flat(lastBody('private.app_mcp_write_gate').body);
  assert.match(wgate, /v_c := private\.app_mcp_write_check\(true\)/);
  assert.ok((wgate.match(/l\.workspace_id = v_ws and l\.client_key = v_key/g) || []).length >= 1);

  // 기록의 연결 이름은 넣는 쪽 값이 아니라 서버가 열쇠로 채운다.
  const log = flat(lastBody('private.app_mcp_log_client_key').body);
  assert.match(log, /c\.client_id = coalesce\(\(select auth\.jwt\(\)\) ->> 'client_id', ''\) and private\.app_is_workspace_owner\(c\.workspace_id\)/);
  assert.match(log, /new\.client_key := v_key/);
});

test('연결 표: 고치기는 주인·일반 로그인만(어느 AI 열쇠로도 못 바꿈), 넣기·지우기 권한 없음, 되돌아올 주소는 한 개·https만', () => {
  const src = flat(read('supabase/migrations/20261217180000_mcp_clients.sql'));
  assert.match(src, /revoke all on table public\.app_mcp_clients from public, anon, authenticated, service_role;/);
  assert.match(src, /create policy app_mcp_clients_owner_update on public\.app_mcp_clients for update to authenticated using \(private\.app_is_workspace_owner\(workspace_id\) and coalesce\(\(select auth\.jwt\(\)\) ->> 'client_id', ''\) = ''\)/);
  assert.match(src, /constraint app_mcp_clients_redirect_check check \(char_length\(redirect_uri\) between 9 and 500 and redirect_uri ~ '\^https:\/\/\[\^\[:space:\]\[:cntrl:\],\]\+\$'\)/);
  // 그 뒤 어느 migration도 이 표에 넣기·지우기 권한이나 anon·PUBLIC 권한을 주지 않았다.
  for (const file of migrations) {
    const code = flat(read('supabase/migrations/' + file));
    for (const m of code.matchAll(/grant ([^;]*?) on (?:table )?public\.app_mcp_clients to ([^;]*);/g)) {
      assert.doesNotMatch(m[1], /insert|delete|truncate|\ball\b/i, file);
      assert.doesNotMatch(m[2], /anon|public/i, file);
    }
  }
});

test('이번 migration: 자료 줄만(꺼진 채), 권한·함수·정책·자동 등록 없음, 되돌아올 주소는 그 AI의 문서에 나온 모양 하나만', () => {
  const code = read('supabase/migrations/20270118000000_mcp_other_ai_rows.sql').replace(/--[^\n]*/g, '');
  assert.doesNotMatch(code, /\bgrant\b|\brevoke\b|create (or replace )?function|(alter|drop) function|create policy|alter table|security definer|\bto (anon|public)\b|registration_endpoint|dynamic/i);
  assert.match(code, /'general', false, false, false, null/);
  // 주소 모양은 처음(^)부터 끝($)까지 묶여 있고 와일드카드(.*)·빈칸·쉼표를 받지 않는다.
  const shapes = [...code.matchAll(/o\.redirect_uris ~ '([^']+)'/g)].map(m => m[1]);
  assert.ok(shapes.length >= 1);
  // 넣는 연결은 ChatGPT 하나뿐이다(다른 AI는 새 번호 migration으로 따로 — Gemini는 미룸).
  assert.deepEqual([...new Set([...code.matchAll(/client_name = '([^']+)'/g)].map(m => m[1]))], ['ChatGPT']);
  assert.doesNotMatch(code, /gemini/i);
  for (const s of shapes) { assert.ok(s.startsWith('^https://') && s.endsWith('$'), s); assert.doesNotMatch(s, /\.\*|\.\+|\[\^/, s); }
  const chat = new RegExp(shapes.find(s => s.includes('chatgpt')).replace(/\\\\/g, '\\'));
  for (const ok of ['https://chatgpt.com/connector_platform_oauth_redirect', 'https://chatgpt.com/connector/oauth/abc_123-x']) assert.match(ok, chat);
  for (const bad of ['https://chatgpt.com/', 'https://chatgpt.com/connector/oauth/', 'https://chatgpt.com/connector/oauth/a/b', 'https://chatgpt.com.evil.test/connector_platform_oauth_redirect',
    'https://evil.test/https://chatgpt.com/connector_platform_oauth_redirect', 'https://chatgpt.com/connector_platform_oauth_redirect?x=1', 'https://chatgpt.com/connector_platform_oauth_redirect,https://evil.test/',
    'http://chatgpt.com/connector_platform_oauth_redirect', 'https://xchatgpt.com/connector_platform_oauth_redirect']) assert.doesNotMatch(bad, chat, bad);
  // 저장소 어디에도 클라이언트 id·비밀값을 적지 않는다.
  for (const f of ['supabase/migrations/20270118000000_mcp_other_ai_rows.sql', 'docs/design/mcp-other-ai.md', 'app/ai-clients-model.mjs', 'app/ai-clients-settings.js'])
    assert.doesNotMatch(read(f), /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|client_secret\s*[:=]\s*['"][^'"]+/i, f);
});

test('같은 입구: 로그인 안내는 우리 인가 서버 하나만 가리키고, AI에게 돌려주는 글에 특정 AI 이름이 없다', () => {
  const meta = core.protectedResourceMetadata('https://server.example/functions/v1/mcp-read', 'https://server.example/auth/v1');
  assert.deepEqual(meta.authorization_servers, ['https://server.example/auth/v1']);
  assert.deepEqual(meta.bearer_methods_supported, ['header']);
  assert.equal(meta.registration_endpoint, undefined);
  // 도구 이름·설명·칸 설명, 연결 안내, 거절 글.
  const said = [JSON.stringify(core.publicToolList(true, true)), core.INSTRUCTIONS, JSON.stringify(core.SERVER_INFO),
    ...['DISCONNECTED', 'WRITE_OFF', 'LOCKED', 'AREA_OFF', 'NOT_ALLOWED', 'RATE_LIMITED', 'CHANGED', 'NOT_FOUND', 'x'].map(m => core.mapRpcFailure(403, {message: m}).join(' '))].join('\n');
  assert.doesNotMatch(said, /claude|chatgpt|gemini|openai|anthropic/i);
  // 코드 글자(주석 말고)에도 없다 — 쓰기 답의 되돌리기 안내 등.
  const code = read('supabase/functions/mcp-read/core.mjs').split('\n').filter(l => !/^\s*\/\//.test(l)).map(l => l.replace(/\s\/\/ .*$/, '')).join('\n');
  assert.doesNotMatch(code, /Claude|ChatGPT|Gemini/);
  assert.match(code, /\$\{APP_NAME\} 설정 > AI 연결 > 최근 수정한 것에서 되돌릴 수 있습니다/);
  // 요청 5505번: AI 연결 장은 설정 화면에 있다 — 도구 설명·거절 글·쓰기 답 어디에도 옛 자리 이름이 없다.
  assert.doesNotMatch(code, /내 프로필/);
  for (const m of ['DISCONNECTED', 'WRITE_OFF']) assert.match(core.mapRpcFailure(403, {message: m})[1], /설정 > AI 연결에서/, m);
  // 읽기 도구에는 읽기 표시가 있어야 다른 AI 앱이 읽기를 쓰기로 보고 매번 확인창을 띄우지 않는다. 쓰기 도구는 읽기 표시가 없어야 한다(확인창이 뜬다).
  for (const t of core.TOOLS) assert.equal(t.annotations?.readOnlyHint, true, t.name);
  // 쓰기 묶음의 도구는 모두 표시가 분명히 적혀 있고(빠지면 앱마다 다르게 본다), 기록을 바꾸는 도구는 읽기 표시가 없다(확인창이 뜬다).
  for (const t of [...core.WRITE_TOOLS, ...core.ATTACH_TOOLS, ...core.LIBRARY_TOOLS, ...core.LIFE_TOOLS, ...core.MEAL_TOOLS, ...core.MARK_TOOLS, ...core.TG_SEND_TOOLS]) assert.equal(typeof t.annotations?.readOnlyHint, 'boolean', t.name);
  for (const name of ['note_create', 'note_edit', 'update_create', 'update_edit', 'trash', 'ledger_add', 'tg_send_confirm']) assert.equal(core.findTool(name).annotations.readOnlyHint, false, name);
  // 이 입구는 열쇠 확인 없이 아무것도 하지 않고, 누구나 클라이언트를 만드는 주소를 부르지 않는다.
  assert.doesNotMatch(code, /oauth\/clients\/register|registration_endpoint|service_role|SERVICE_ROLE/);
});

test('화면: 다른 AI 묶음은 그 줄 하나의 정해진 칸만 고치고, 줄을 넣거나 지우거나 주소·클라이언트를 바꾸는 길이 없다', () => {
  const src = read('app/ai-clients-settings.js');
  assert.equal((src.match(/method: 'PATCH'/g) || []).length, 1);
  assert.doesNotMatch(src, /method: '(POST|DELETE|PUT)'/);
  // 저장을 부르는 곳은 넷(켜기·쓰기·영역 칸 하나·끊은 시각)뿐이다.
  assert.equal((src.match(/\bsave\(/g) || []).length, 5); // 정의 1 + 부르는 곳 4
  for (const call of ['save(on, {enabled: t.checked})', 'save(wr, {write_on: t.checked})', "save(el.getAttribute('data-ac-of'), {[`area_${area}`]: t.checked})", 'save(c.key, {revoked_before: now().toISOString()}'])
    assert.ok(src.includes(call), call);
  assert.match(src, /if \(area && READ_AREAS\.some\(a => a\.key === area\)\)/);
  assert.doesNotMatch(src, /redirect_uri\s*:|client_id\s*:|client_key\s*:|kind\s*:\s*'|local[S]torage|session[S]torage|indexed[D]B/);
  assert.match(read('app/ai-clients-model.mjs'), /workspace_id=eq\.\$\{encodeURIComponent\(c\.workspaceId\)\}&client_id=eq\.\$\{encodeURIComponent\(c\.clientId\)\}/);
  assert.match(read('app/settings-view.js'), /import\('\.\/ai-clients-settings\.js'\)\.then\(m=>m\.mountAiClientsSettings\(host,\{rt,onClients:list=>withPart\('mcp',part=>part\.setOthers\(list\)\)\}\)\)/);
});
