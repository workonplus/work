// MCP-Claude읽기 M-5: 동의 화면·설정 칸 판정(app/mcp-read-model.mjs)과 화면 파일의 경계.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../app/mcp-read-model.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = claims => `${b64({alg: 'HS256'})}.${b64(claims)}.sig`;

test('되돌아갈 곳은 claude.ai만', () => {
  assert.equal(M.safeClaudeRedirect('https://claude.ai/api/mcp/auth_callback?code=1'), 'https://claude.ai/api/mcp/auth_callback?code=1');
  for (const bad of ['https://claude.ai.evil.example/x', 'http://claude.ai/x', 'javascript:alert(1)', 'https://evil.example/?https://claude.ai', 'https://u:p@claude.ai/x', '', null, '/relative'])
    assert.equal(M.safeClaudeRedirect(bad), '', String(bad));
});

test('요청 번호 모양', () => {
  assert.equal(M.validAuthorizationId('auth-0123456789abcdef'), true);
  for (const bad of ['', 'short', 'a/b/../../c-123456', 'x'.repeat(201), null]) assert.equal(M.validAuthorizationId(bad), false);
  assert.equal(M.consentPath('ab cd'), '/auth/v1/oauth/authorizations/ab%20cd/consent');
});

test('위임 열쇠(client_id 있음)는 동의 화면을 열 수 없다', () => {
  assert.equal(M.isDelegatedToken(jwt({sub: 'u', client_id: 'c'})), true);
  assert.equal(M.isDelegatedToken(jwt({sub: 'u'})), false);
  assert.equal(M.isDelegatedToken(jwt({sub: 'u', client_id: ''})), false);
  assert.equal(M.isDelegatedToken('not-a-jwt'), false);
});

test('동의 요청 정리: 이미 허락한 연결은 claude.ai 주소만', () => {
  assert.deepEqual(M.readDetails({redirect_url: 'https://claude.ai/cb?code=1'}), {kind: 'redirect', url: 'https://claude.ai/cb?code=1'});
  assert.deepEqual(M.readDetails({redirect_url: 'https://evil.example/cb'}), {kind: 'redirect', url: ''});
  const d = M.readDetails({authorization_id: 'a', redirect_uri: M.CLAUDE_CALLBACK, client: {client_id: 'cid', name: 'Claude'}, scope: 'openid'});
  assert.equal(d.kind, 'ask'); assert.equal(d.clientId, 'cid'); assert.equal(d.clientName, 'Claude');
  assert.deepEqual(M.readDetails(null), {kind: 'bad'});
});

test('화면 거절 판정: owner·설정 행·되돌아갈 곳·클라이언트. 스위치 꺼짐은 거절하지 않는다(설계 9.1 순서)', () => {
  const details = M.readDetails({authorization_id: 'a', redirect_uri: M.CLAUDE_CALLBACK, client: {client_id: 'cid', name: 'Claude'}});
  const settings = M.settingsState([{workspace_id: 'w', enabled: false}]);
  assert.equal(M.consentRefusal({details, owner: true, settings}), '');
  assert.equal(M.consentRefusal({details, owner: false, settings}), 'not_owner');
  assert.equal(M.consentRefusal({details, owner: true, settings: null}), 'not_ready');
  assert.equal(M.consentRefusal({details: {...details, redirectUri: 'https://claude.ai/other'}, owner: true, settings}), 'redirect');
  assert.equal(M.consentRefusal({details: {...details, clientName: 'Other'}, owner: true, settings}), 'client');
  const pinned = M.settingsState([{workspace_id: 'w', enabled: true, allowed_client_id: 'cid'}]);
  assert.equal(M.consentRefusal({details, owner: true, settings: pinned}), '');
  assert.equal(M.consentRefusal({details: {...details, clientId: 'other'}, owner: true, settings: pinned}), 'client');
  assert.equal(M.consentRefusal({details: {kind: 'redirect'}, owner: true, settings}), 'bad_request');
});

test('설정 행·이번 달 시작(서울)·호출 수 글', () => {
  assert.equal(M.settingsState([]), null);
  assert.equal(M.settingsState(null), null);
  assert.equal(M.monthStartIso(new Date('2026-11-30T16:00:00Z')), '2026-11-30T15:00:00.000Z'); // 서울 12/1 01:00 → 12/1 0시
  assert.equal(M.monthStartIso(new Date('2026-11-19T01:00:00Z')), '2026-10-31T15:00:00.000Z');
  assert.equal(M.countText(42), '42번');
  assert.equal(M.countText(M.COUNT_CAP), '10,000번 넘음');
  assert.equal(M.toolLabel('ledger_search'), '원장 검색');
  assert.equal(M.statusLabel('limited'), '잠깐 멈춤');
});

test('③ 첨부 줄: 파일 수·크기(이름 없음), 못 붙인 시도는 첨부 못 함, 되돌리기 거절 문구', () => {
  assert.equal(M.writeLabel({kind: 'note', action: 'attach'}), '노트 파일 첨부');
  assert.equal(M.writeChars({action: 'attach', files: [{drive_file_id: 'a', size_bytes: 2097152}], file_bytes: 2097152}), '1개 · 2.0 MB');
  assert.equal(M.writeChars({action: 'attach', files: [{drive_file_id: 'a', size_bytes: 3000}], file_bytes: 3000}), '1개 · 3 KB');
  assert.equal(M.writeChars({action: 'attach', files: null, chars_before: 1000000}), '첨부 못 함');
  assert.equal(M.attachDone({action: 'attach', files: []}), false);
  assert.equal(M.fileSize(52 * 1024 * 1024), '52 MB');
  assert.match(M.undoError({message: 'STILL_ATTACHED'}), /아직 떼지 못했어요/);
});

test('화면 파일 경계: 설정 칸은 enabled·revoked_before·영역 칸(area_*)·쓰기 스위치(write_enabled)만 PATCH, 기록은 읽기만(되돌리기 RPC 하나), 기기 저장 없음', () => {
  const src = read('app/mcp-read-settings.js');
  assert.match(src, /patch\(area \? \{\[`area_\$\{area\}`\]: want\} : \{enabled: want\}\)/);
  assert.match(src, /if \(area && !READ_AREAS\.some\(a => a\.key === area\)\) return;/);
  assert.match(src, /patch\(\{revoked_before: now\(\)\.toISOString\(\)\}\)/);
  // PATCH는 둘: 읽기 칸(위 셋)과 쓰기 스위치(write_enabled 하나만, MCP-Claude쓰기). POST는 되돌리기 RPC 하나뿐.
  assert.equal((src.match(/method: 'PATCH'/g) || []).length, 2);
  assert.match(src, /method: 'PATCH', body: \{write_enabled: want\}/);
  // POST는 셋: 되돌리기 RPC, ③ 첨부 되돌리기의 첨부 [삭제] 길(trash-file만, 노트 대상)과 되돌림 표시 RPC.
  // MCP-다른AI(요청 #5427): 이 셋은 다른 AI 묶음과 같이 쓰는 한 곳(mcp-write-undo.js)으로 옮겼다 — 화면 파일에는 POST가 없고 그 한 곳만 부른다.
  assert.equal((src.match(/method: 'POST'/g) || []).length, 0);
  assert.match(src, /if \(!canUndo\(row\)\) return;\n      if \(!\(await confirmUndo\(undoBtn, row, 'Claude'\)\)\) return;/);
  assert.match(src, /await runUndo\(rt, row\);/);
  const undo = read('app/mcp-write-undo.js');
  assert.equal((undo.match(/method: 'POST'/g) || []).length, 3);
  // MCX 열기: 원장·통화·가족 줄 줄은 새 되돌리기 RPC(app_mcp_write_undo_ext, 일반 로그인만)로. 같은 POST 한 자리에서 기록 종류로 고른다.
  assert.match(undo, /rt\.api\(isExtRow\(row\) \? UNDO_EXT : UNDO, \{method: 'POST', body: \{p_log_id: row\.id\}/);
  assert.match(undo, /const UNDO_EXT = '\/rest\/v1\/rpc\/app_mcp_write_undo_ext';/);
  assert.match(undo, /rt\.api\(FILE_TRASH, \{method: 'POST', body: \{action: 'trash-file', target: 'note', id: row\.target_id, drive_file_id: f\.drive_file_id\}/);
  assert.match(undo, /rt\.api\(ATTACH_UNDONE, \{method: 'POST', body: \{p_log_id: row\.id\}/);
  assert.match(undo, /const ATTACH_UNDONE = '\/rest\/v1\/rpc\/app_mcp_attach_undone';/);
  assert.match(undo, /const UNDO = '\/rest\/v1\/rpc\/app_mcp_write_undo';/);
  assert.doesNotMatch(undo, /method: '(DELETE|PUT|PATCH)'/);
  // Claude 칸의 기록에는 다른 AI 연결 줄을 섞지 않는다(그 연결의 짧은 이름만 받아 뺀다 — 못 읽으면 전과 같은 모양).
  assert.match(src, /others = otherClients\(more\);\n\s+except = exceptFilter\(others\.map\(c => c\.key\)\);/);
  assert.doesNotMatch(src, /method: '(DELETE|PUT)'/);
  assert.doesNotMatch(src, /allowed_client_id\s*:/);
  const consent = read('app/oauth-consent/consent.js');
  for (const s of [src, consent]) assert.doesNotMatch(s, /local[S]torage|session[S]torage|indexed[D]B/);
  assert.match(consent, /window\.top !== window\.self/);
  // 되돌아갈 곳은 판정 한 곳(claude.ai 또는 등록된 봇 주소)을 거친 주소만.
  assert.match(consent, /const url = safeConsentRedirect\(raw, bots\);\n  if \(!url\) \{ refuse\('redirect'\); return; \}\n  location\.replace\(url\);/);
  assert.doesNotMatch(consent, /redirect_url(?![,)]\s*bots\)|, bots\))/);
  assert.doesNotMatch(consent, /location\.(assign|replace|href\s*=)\((?!url\)|window\.KPTUAuth\.loginUrl)/);
  assert.match(read('app/settings-view.js'), /import\('\.\/mcp-read-settings\.js'\)\.then\(m=>m\.mountMcpReadSettings/);
});

test('3판 영역: 봇 설정 여섯 칸(텔레그램 수집함은 기능 telegram 계정에만)·AI 연결은 텔레그램 수집함 없이 여섯 칸, 가족 방만 기본 꺼짐, 칸이 없으면 기본값, 기록 도구 이름', () => {
  // 여섯 영역(봇 설정과 함께 쓰는 목록)은 그대로, AI 연결 칸은 텔레그램 수집함을 빼고 '저장한 글'(늦게 생기는 칸)을 더 본다.
  assert.deepEqual(M.AREAS.map(a => a.key), ['diary', 'calls', 'recordings', 'basket', 'family', 'telegram']);
  assert.deepEqual(M.AREA_COLUMNS, ['area_diary', 'area_calls', 'area_recordings', 'area_basket', 'area_family', 'area_telegram']);
  assert.deepEqual(M.READ_AREAS.map(a => a.key), ['diary', 'calls', 'recordings', 'basket', 'family', 'reading']); // 텔레그램 수집함 스위치는 내렸다(요청 #5420)
  assert.deepEqual(M.READ_AREA_COLUMNS, [...M.AREA_COLUMNS.filter(c => c !== 'area_telegram'), 'area_reading']);
  assert.deepEqual(M.shownAreas(['telegram']).map(a => a.key), ['diary', 'calls', 'recordings', 'basket', 'family', 'telegram']); // 봇 설정: 칸 정보 없이 부름 — 저장한 글 줄 없음
  assert.deepEqual(M.settingsState([{workspace_id: 'w', enabled: false}]).areas, {diary: true, calls: true, recordings: true, basket: true, family: false, reading: true});
  assert.deepEqual(M.settingsState([{workspace_id: 'w', enabled: true, area_diary: false, area_family: true, area_telegram: false}]).areas,
    {diary: false, calls: true, recordings: true, basket: true, family: true, reading: true});
  // TG-수집함찾기 ⑥(요청 #3657): 봇 설정의 텔레그램 수집함 줄은 기능 telegram이 있을 때만(없으면 다섯 줄 그대로).
  assert.deepEqual(M.shownAreas([]).map(a => a.key), ['diary', 'calls', 'recordings', 'basket', 'family']);
  assert.deepEqual(M.shownAreas(['calls', 'mcp_write']).map(a => a.key), ['diary', 'calls', 'recordings', 'basket', 'family']);
  assert.deepEqual(M.shownAreas(['telegram']).map(a => a.key), ['diary', 'calls', 'recordings', 'basket', 'family', 'telegram']);
  assert.deepEqual(M.shownAreas(null).map(a => a.key), ['diary', 'calls', 'recordings', 'basket', 'family']);
  // 저장한 글(요청 #4994): 칸 area_reading이 설정 행에 있을 때만 줄을 그린다(DB 적용 전에는 줄 없음 — 다른 줄은 그대로). 기본 켬.
  const withCol = M.settingsState([{workspace_id: 'w', enabled: true, area_reading: false}]), noCol = M.settingsState([{workspace_id: 'w', enabled: true}]);
  assert.equal(withCol.areas.reading, false);
  assert.equal(withCol.has.reading, true);
  assert.equal(noCol.has.reading, false);
  assert.deepEqual(M.shownAreas([], withCol.has).map(a => a.key), ['diary', 'calls', 'recordings', 'basket', 'family', 'reading']);
  assert.deepEqual(M.shownAreas(['telegram'], withCol.has).map(a => a.key), ['diary', 'calls', 'recordings', 'basket', 'family', 'reading']);
  assert.deepEqual(M.shownAreas(['telegram'], noCol.has).map(a => a.key), ['diary', 'calls', 'recordings', 'basket', 'family']);
  assert.equal(M.toolLabel('reading_list'), '저장한 글 목록');
  assert.equal(M.toolLabel('reading_get'), '저장한 글 한 건');
  assert.equal(M.toolLabel('web2_bargaining_cases'), '교섭 건 찾기');
  assert.deepEqual(['web2_agreement_outline', 'web2_agreement_clauses_find', 'web2_agreement_clause_get'].map(M.toolLabel), ['합의서 목록', '합의서 조항 찾기', '합의서 조항 전문']);
  assert.equal(M.toolLabel('web2_tg_search'), '텔레그램 수집함 찾기');
  assert.equal(M.toolLabel('web2_tg_get'), '텔레그램 메시지 앞뒤');
  assert.equal(M.toolLabel('web2_call_get'), '통화 한 건');
  assert.equal(M.toolLabel('web2_family_list'), '가족 방 목록');
});

test('쓰기 기록 한 줄: 종류·동작·글자 수만, 되돌리기 거절 문구', () => {
  assert.equal(M.writeLabel({kind: 'note', action: 'edit'}), '노트 수정');
  assert.equal(M.writeLabel({kind: 'update', action: 'trash'}), '잊지 말기 휴지통으로');
  assert.equal(M.writeChars({action: 'create', chars_before: 0, chars_after: 1200}), '1,200자');
  assert.equal(M.writeChars({action: 'edit', chars_before: 10, chars_after: 20}), '10→20자');
  assert.equal(M.undoError({message: 'CHANGED'}), '그 뒤에 또 바뀌어서 되돌리지 않았어요.');
  assert.equal(M.undoError({message: 'TRASH_NOT_FOUND'}), '그 뒤에 또 바뀌어서 되돌리지 않았어요.');
  assert.equal(M.undoError({message: 'NOT_FOUND'}), '이미 되돌렸거나 찾을 수 없어요.');
  assert.equal(M.undoError(new Error('network')), '되돌리지 못했어요. 잠시 뒤 다시 해 주세요.');
});

test('MCX 열기: 최근 Claude가 수정한 것 — 원장·통화·가족 줄 이름과 되돌리기 길', () => {
  assert.equal(M.writeLabel({kind: 'ledger', action: 'create'}), '원장 새로 씀');
  assert.equal(M.writeLabel({kind: 'ledger', action: 'supersede'}), '원장 대체');
  assert.equal(M.writeLabel({kind: 'call', action: 'edit'}), '통화 수정');
  assert.equal(M.writeLabel({kind: 'family_line', action: 'edit'}), '가족 줄 수정');
  assert.equal(M.writeLabel({kind: 'cloth', action: 'edit'}), '옷 수정');
  assert.equal(M.writeLabel({kind: 'document', action: 'attach'}), '업무 자료 올림');
  assert.equal(M.isExtRow({kind: 'document'}), true);
  // 식사·식물 기록 올리기(16절): 같은 종류의 텔레그램 봇 줄(동작이 다름)은 이 길이 아니다.
  const photos = [{size_bytes: 1024}, {size_bytes: 1024}];
  assert.equal(M.writeLabel({kind: 'habit', action: 'attach'}), '식사 기록 올림');
  assert.equal(M.writeLabel({kind: 'plant_record', action: 'attach'}), '식물 기록 올림');
  assert.deepEqual([M.writeLabel({kind: 'outfit', action: 'attach'}), M.isExtRow({kind: 'outfit', action: 'attach'})], ['입은 옷 사진 올림', true]);
  assert.equal(M.isExtRow({kind: 'habit', action: 'attach'}), true);
  assert.equal(M.isExtRow({kind: 'habit', action: 'set'}), false);
  assert.deepEqual([M.writeLabel({kind: 'marks', action: 'edit'}), M.isExtRow({kind: 'marks', action: 'edit'}), M.writeChars({kind: 'marks', action: 'edit', chars_before: 1000000, chars_after: 1000000})], ['형광펜·댓글 수정', true, '']); // 21절
  // AI 연결이 고치거나 지운 식사(18절)는 종류가 meal이라 봇의 습관 고침(habit·edit)과 섞이지 않는다.
  assert.deepEqual(['edit', 'trash'].map(action => [M.writeLabel({kind: 'meal', action}), M.isExtRow({kind: 'meal', action}), M.writeChars({kind: 'meal', action})]), [['식사 기록 수정', true, ''], ['식사 기록 휴지통으로', true, '']]);
  // 글자 수가 없는 줄을 기록 함수가 상한 숫자(1,000,000)로 적는다: 어느 종류든 글자 수로 보이지 않는다.
  for (const kind of ['meal', 'call', 'family_line', 'plant_record', 'cloth']) assert.equal(M.writeChars({kind, action: 'edit', chars_before: 1000000, chars_after: 1000000}), '', kind);
  assert.equal(M.writeChars({kind: 'note', action: 'edit', chars_before: 1000000, chars_after: 120}), '120자');
  assert.equal(M.writeChars({kind: 'note', action: 'edit', chars_before: 999999, chars_after: 120}), '999,999→120자');
  assert.equal(M.isExtRow({kind: 'habit', action: 'edit'}), false);
  assert.equal(M.writeChars({kind: 'habit', action: 'attach', files: photos}), '사진 2장 · 2 KB');
  assert.equal(M.writeChars({kind: 'habit', action: 'attach', files: []}), '사진 없음');
  assert.equal(M.writeChars({kind: 'plant_record', action: 'attach', files: null}), '저장 못 함');
  assert.equal(M.attachDone({kind: 'habit', action: 'attach', files: []}), true);
  assert.equal(M.attachDone({kind: 'note', action: 'attach', files: []}), false);
  assert.deepEqual(['ledger', 'call', 'family_line', 'cloth', 'note', 'update', 'work', 'org_record', 'business_record'].map(kind => M.isExtRow({kind})),
    [true, true, true, true, false, false, false, false, false]);
  assert.equal(M.writeChars({kind: 'call', action: 'edit', chars_before: null, chars_after: null}), '');
  assert.equal(M.AREAS.find(a => a.key === 'family').desc.includes('꺼짐'), false);
});

// TGBOT PR4: 동의 화면이 텔레그램 봇 연결을 받는 판정. 봇은 연결 표의 등록 값(client_id·redirect_uri)과 글자 하나까지 같을 때만.
const BOT_URI = 'https://server.example/functions/v1/tg-bot?action=oauth-callback';
const botRows = [{kind: 'bot', client_id: 'bot-cid', name: '텔레그램 봇', redirect_uri: BOT_URI}];
const botAsk = (over = {}) => ({kind: 'ask', clientId: 'bot-cid', clientName: '텔레그램 봇', redirectUri: BOT_URI, scope: '', ...over});

test('봇 줄 읽기: 종류 bot·https·# 없는 주소만 믿는다', () => {
  assert.deepEqual(M.botClients(botRows), [{clientId: 'bot-cid', name: '텔레그램 봇', redirectUri: BOT_URI}]);
  for (const bad of [
    {...botRows[0], kind: 'general'}, {...botRows[0], kind: 'photo'}, {...botRows[0], client_id: ''}, {...botRows[0], client_id: 7},
    {...botRows[0], redirect_uri: 'http://server.example/functions/v1/tg-bot'}, {...botRows[0], redirect_uri: 'https://u:p@server.example/x'},
    {...botRows[0], redirect_uri: 'https://server.example/x#frag'}, {...botRows[0], redirect_uri: 'javascript:alert(1)'},
    {...botRows[0], redirect_uri: 'https://server.example/a b'}, {...botRows[0], redirect_uri: 'HTTPS://Server.Example/x'}, null, 'x',
  ]) assert.deepEqual(M.botClients([bad]), [], JSON.stringify(bad));
  assert.deepEqual(M.botClients(null), []);
});

test('봇 동의: client_id와 되돌아갈 곳이 등록 값과 정확히 같을 때만 허용, Claude 설정 행은 없어도 됨', () => {
  const bots = M.botClients(botRows);
  assert.equal(M.consentRefusal({details: botAsk(), owner: true, settings: null, bots}), '');
  assert.equal(M.consentRefusal({details: botAsk(), owner: false, settings: null, bots}), 'not_owner');
  for (const uri of [BOT_URI + '&x=1', BOT_URI.replace('server.example', 'server.example.evil.test'), 'https://server.example/functions/v1/tg-bot',
    BOT_URI + '/', BOT_URI.toUpperCase(), 'https://claude.ai/api/mcp/auth_callback', ''])
    assert.equal(M.consentRefusal({details: botAsk({redirectUri: uri}), owner: true, settings: null, bots}), 'bot_redirect', uri);
  assert.ok(M.REFUSE.bot_redirect);
});

test('봇 주소를 빌린 다른 클라이언트·봇 줄이 없는 작업공간은 Claude 검사 그대로 거절', () => {
  const bots = M.botClients(botRows);
  const settings = M.settingsState([{workspace_id: 'w', enabled: true, allowed_client_id: 'cid'}]);
  // 이름만 봇이고 client_id가 다름 → 봇으로 보지 않는다.
  assert.equal(M.consentRefusal({details: botAsk({clientId: 'other'}), owner: true, settings, bots}), 'redirect');
  assert.equal(M.consentRefusal({details: botAsk({clientId: 'other'}), owner: true, settings: null, bots}), 'not_ready');
  // 등록된 Claude 클라이언트가 봇 주소로 돌아가려 함 → 거절.
  assert.equal(M.consentRefusal({details: botAsk({clientId: 'cid', clientName: 'Claude'}), owner: true, settings, bots}), 'redirect');
  // 봇 줄이 없으면(허용 안 된 작업공간) 봇 요청도 거절.
  assert.equal(M.consentRefusal({details: botAsk(), owner: true, settings, bots: []}), 'redirect');
  assert.equal(M.consentRefusal({details: botAsk(), owner: true, settings: null}), 'not_ready');
  assert.equal(M.botClientFor(botAsk({clientId: ''}), bots), null);
  // Claude 요청은 봇 줄이 있어도 앞과 같다.
  const claude = {kind: 'ask', clientId: 'cid', clientName: 'Claude', redirectUri: M.CLAUDE_CALLBACK, scope: ''};
  assert.equal(M.consentRefusal({details: claude, owner: true, settings, bots}), '');
  assert.equal(M.consentRefusal({details: {...claude, redirectUri: 'https://claude.ai/other'}, owner: true, settings, bots}), 'redirect');
});

test('허락 뒤 따라갈 주소: claude.ai 또는 등록된 봇 주소(같은 곳·같은 길·등록된 물음표 값 그대로)만', () => {
  const bots = M.botClients(botRows);
  assert.equal(M.safeConsentRedirect(BOT_URI + '&code=abc&state=s1', bots), BOT_URI + '&code=abc&state=s1');
  assert.equal(M.safeConsentRedirect('https://claude.ai/api/mcp/auth_callback?code=1', bots), 'https://claude.ai/api/mcp/auth_callback?code=1');
  assert.equal(M.safeConsentRedirect('https://claude.ai/api/mcp/auth_callback?code=1'), 'https://claude.ai/api/mcp/auth_callback?code=1');
  for (const bad of [
    'https://server.example/functions/v1/tg-bot?code=abc', // 등록된 action 값이 빠짐
    'https://server.example/functions/v1/tg-bot?action=tick&code=abc', 'https://server.example/functions/v1/tg-bot?action=oauth-callback&action=tick',
    'https://server.example/functions/v1/other?action=oauth-callback', 'https://server.example.evil.test/functions/v1/tg-bot?action=oauth-callback',
    'http://server.example/functions/v1/tg-bot?action=oauth-callback', 'https://u:p@server.example/functions/v1/tg-bot?action=oauth-callback',
    'https://evil.test/?next=' + encodeURIComponent(BOT_URI), 'javascript:alert(1)', '', null,
  ]) assert.equal(M.safeConsentRedirect(bad, bots), '', String(bad));
  assert.equal(M.safeConsentRedirect(BOT_URI + '&code=abc', []), '');
  assert.equal(M.safeBotRedirect(BOT_URI + '&code=abc', [{redirectUri: 'https://server.example/x#y'}]), '');
  // 이미 허락한 연결이라 Auth가 주소만 줄 때도 같은 판정.
  assert.deepEqual(M.readDetails({redirect_url: BOT_URI + '&code=1'}, bots), {kind: 'redirect', url: BOT_URI + '&code=1'});
  assert.deepEqual(M.readDetails({redirect_url: BOT_URI + '&code=1'}), {kind: 'redirect', url: ''});
});

test('동의 화면 파일: 봇 줄은 주인일 때만 믿고, 글은 읽기와 내가 명령한 쓰기', () => {
  const consent = read('app/oauth-consent/consent.js');
  // 주인이 아니면 봇 줄도 다른 AI 줄도 믿지 않는다(MCP-다른AI, 요청 #5427). 이미 허락한 연결의 되돌아갈 주소도 등록된 줄일 때만.
  assert.match(consent, /if \(!owner\) \{ bots = \[\]; others = \[\]; \}/);
  assert.match(consent, /const registered = \[\.\.\.bots, \.\.\.others\];\n  const details = readDetails\(raw, registered\);\n  if \(details\.kind === 'redirect'\) \{ go\(details\.url, registered\); return; \}/);
  // 다른 AI 연결은 client_id가 정확히 같은 줄일 때만, 되돌아갈 곳 판정을 지난 뒤에만 [허락]을 그린다. 허락 뒤 따라갈 주소는 그 줄 하나.
  assert.match(consent, /const other = otherClientFor\(details, others\);\n  if \(other\) \{[\s\S]{0,260}const stop = otherConsentRefusal\(\{details, owner, client: other\}\);\n    if \(stop\) \{ refuse\(stop\); return; \}\n    await renderOther\(other, id, rt\);\n    return;/);
  assert.match(consent, /bindActions\(id, rt, \[c\]\);/);
  assert.match(consent, /app_mcp_clients\?kind=eq\.general&client_key=neq\.claude&select=/);
  assert.match(consent, /app_mcp_clients\?kind=eq\.\$\{BOT_KIND\}&select=client_id,name,redirect_uri,kind/);
  assert.match(consent, /<b>읽기와 내가 명령한 쓰기<\/b>/);
  assert.match(consent, /consentRefusal\(\{details, owner, settings, bots\}\)/);
});
