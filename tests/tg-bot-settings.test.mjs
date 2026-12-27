// TGBOT PR4: 내 프로필 '텔레그램 봇 연결' 장의 판정(app/tg-bot-model.mjs)과 화면 파일의 경계.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as B from '../app/tg-bot-model.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SERVER = 'https://server.example';

test('상태 답 → 화면 상태: 아는 네 값만, 그 밖은 장 없음', () => {
  assert.deepEqual(B.botState({ok: true, ready: true, state: 'ready', bot_username: 'gasang_bot', linked_at: '2026-12-24T01:00:00Z', paired_at: '2026-12-24T01:05:00Z'}),
    {state: 'ready', ready: true, botName: 'gasang_bot', linkedAt: '2026-12-24T01:00:00Z', pairedAt: '2026-12-24T01:05:00Z', tgName: ''});
  assert.deepEqual(B.botState({ok: true, state: 'off', bot_username: null}), {state: 'off', ready: false, botName: '', linkedAt: '', pairedAt: '', tgName: ''});
  for (const bad of [null, {}, {ok: false, state: 'off'}, {ok: true, state: 'connected'}, {ok: true}, {ok: 'true', state: 'off'}]) assert.equal(B.botState(bad), null);
  // 봇 이름은 모양이 맞을 때만(주소에 그대로 들어간다).
  for (const name of ['a/b', 'x', '../evil', 'bot?start=1', 'bot name', 7]) assert.equal(B.botState({ok: true, state: 'ready', bot_username: name}).botName, '', String(name));
});

test('요약·연결 줄 글', () => {
  const s = state => B.botState({ok: true, ready: true, state, bot_username: 'gasang_bot'});
  assert.deepEqual(['off', 'linked', 'ready', 'broken'].map(k => B.summaryText(s(k))), ['꺼짐', '연결하는 중', '연결됨', '다시 연결 필요']);
  assert.deepEqual(['off', 'linked', 'ready', 'broken'].map(k => B.stateText(s(k))), ['연결 안 됨', '연결하는 중', '연결됨 · @gasang_bot', '다시 연결 필요']);
  assert.equal(B.stateText(B.botState({ok: true, state: 'ready'})), '연결됨');
  assert.equal(B.summaryText(null), '');
});

test('연결 표의 봇 줄: 종류 bot만, 읽을 영역은 꺼 둔 칸만 꺼짐', () => {
  const row = B.botRow([{workspace_id: 'w', client_id: 'bot-cid', kind: 'bot', area_calls: false, area_family: true, revoked_before: null}]);
  assert.equal(row.workspaceId, 'w');
  assert.equal(row.clientId, 'bot-cid');
  assert.deepEqual(row.areas, {diary: true, calls: false, recordings: true, basket: true, family: true, telegram: true});
  assert.equal(B.botRow([{workspace_id: 'w', client_id: 'c', kind: 'general'}]), null);
  assert.equal(B.botRow([{workspace_id: 'w', kind: 'bot'}]), null);
  assert.equal(B.botRow([]), null);
  assert.equal(B.botRow(null), null);
  assert.equal(B.isArea('calls'), true);
  assert.equal(B.isArea('enabled'), false);
  assert.equal(B.isArea('write_on'), false);
});

test('동의 시작 주소: 우리 서버의 OAuth 입구만', () => {
  const ok = `${SERVER}/auth/v1/oauth/authorize?client_id=bot-cid&state=s1`;
  assert.equal(B.safeAuthorizeUrl(ok, SERVER), ok);
  for (const bad of [`${SERVER}.evil.test/auth/v1/oauth/authorize`, `http://server.example/auth/v1/oauth/authorize`, `${SERVER}/auth/v1/oauth/authorize/x`,
    `${SERVER}/functions/v1/tg-bot`, `https://u:p@server.example/auth/v1/oauth/authorize`, 'https://evil.test/?u=' + encodeURIComponent(ok), 'javascript:alert(1)', '', null, undefined])
    assert.equal(B.safeAuthorizeUrl(bad, SERVER), '', String(bad));
  assert.equal(B.safeAuthorizeUrl(ok, ''), '');
  assert.equal(B.safeAuthorizeUrl(ok), '');
});

test('텔레그램 주소: https://t.me/<봇 이름>과 start 값 하나까지만', () => {
  assert.equal(B.safeTelegramUrl('https://t.me/gasang_bot?start=Ab3_-xyz'), 'https://t.me/gasang_bot?start=Ab3_-xyz');
  assert.equal(B.safeTelegramUrl('https://t.me/gasang_bot'), 'https://t.me/gasang_bot');
  assert.equal(B.botChatUrl({botName: 'gasang_bot'}), 'https://t.me/gasang_bot');
  assert.equal(B.botChatUrl({botName: ''}), '');
  for (const bad of ['http://t.me/gasang_bot', 'https://t.me.evil.test/gasang_bot', 'https://evil.test/gasang_bot', 'https://t.me/gasang_bot/x', 'https://t.me/',
    'https://t.me/gasang_bot?start=a&x=1', 'https://t.me/gasang_bot?start=a&start=b', 'https://t.me/gasang_bot?start=a%20b', 'https://t.me/gasang_bot?url=x',
    'https://t.me/gasang_bot#x', 'https://u:p@t.me/gasang_bot', 'https://t.me:444/gasang_bot', 'tg://resolve?domain=gasang_bot', 'javascript:alert(1)', '', null])
    assert.equal(B.safeTelegramUrl(bad), '', String(bad));
});

test('돌아온 값·거절 글', () => {
  assert.deepEqual(B.backResult('linked'), {key: 'linked', text: '', error: false});
  assert.equal(B.backResult('failed').error, true);
  assert.match(B.backResult('denied').text, /허락하지 않아/);
  for (const bad of ['', 'ok', 'constructor', '__proto__', null, undefined]) assert.equal(B.backResult(bad), null, String(bad));
  assert.match(B.errorText({serverCode: 'NOT_READY'}), /서버 준비/);
  assert.match(B.errorText({status: 429, code: 'http_429'}), /너무 자주/);
  assert.match(B.errorText({status: 403, code: 'http_403'}), /쓸 수 없어요/);
  assert.match(B.errorText({code: 'BAD_URL'}), /열지 않았어요/);
  assert.match(B.errorText({code: 'DISCONNECT'}), /끊지 못했어요/);
  assert.match(B.errorText(new Error('x')), /하지 못했어요/);
});

test('화면 파일 경계: 허용 표에 없으면 묻지 않음, 고치는 칸은 영역·끊은 시각뿐, 주소는 판정을 거친 것만, 기기 저장 없음', () => {
  const src = read('app/tg-bot-settings.js');
  assert.doesNotMatch(src, /local[S]torage|session[S]torage|indexed[D]B|document\.cookie/);
  // 서버 길은 넷뿐.
  assert.deepEqual([...src.matchAll(/call\('([a-z-]+)'\)/g)].map(m => m[1]).sort(), ['disconnect', 'oauth-start', 'pair-code', 'status', 'status', 'status']);
  assert.match(src, /if \(list\.includes\(BOT_FEATURE\)\) \{/);
  // 연결 표 PATCH 몸통은 둘뿐: 영역 한 칸, 끊은 시각. 켜기·쓰기·사진 스위치와 넣기·지우기는 없다.
  assert.deepEqual([...src.matchAll(/method: 'PATCH', body: (\{.*?\}), prefer/g)].map(m => m[1]), ['{revoked_before: now().toISOString()}', '{[`area_${area}`]: want}']);
  assert.doesNotMatch(src, /method: '(POST|DELETE|PUT)'[^\n]*app_mcp_clients|write_on|photo_on|enabled:/);
  assert.doesNotMatch(src, /method: 'DELETE'/);
  assert.match(src, /if \(!area \|\| !isArea\(area\) \|\| busy \|\| !row\) return;/);
  // 브라우저를 보내거나 새 창을 여는 곳은 판정을 거친 url 하나씩.
  assert.match(src, /const url = safeAuthorizeUrl\(\(await call\('oauth-start'\)\)\?\.authorize_url, serverUrl\);\n\s+if \(!url\) throw \{code: 'BAD_URL'\};\n\s+go\(url\);/);
  assert.match(src, /const url = safeTelegramUrl\(\(await call\('pair-code'\)\)\?\.url\);\n\s+if \(!url\) throw \{code: 'BAD_URL'\};\n\s+openTab\(url\);/);
  assert.equal((src.match(/\bgo\(/g) || []).length, 1);
  assert.equal((src.match(/\bopenTab\(/g) || []).length, 1);
  // 끊기는 확인 뒤, 연결 줄 → 서버 순서.
  assert.ok(src.indexOf('askConfirm(off') < src.indexOf('revoked_before: now()') && src.indexOf('revoked_before: now()') < src.indexOf("call('disconnect')"));
  // 끊었다는 알림은 서버 답 확인(보관 줄 비움 + 다시 물은 상태 off) 뒤에만.
  const cut = src.slice(src.indexOf("call('disconnect')"));
  assert.match(cut, /^call\('disconnect'\)\)\) throw new Error\('not_cleared'\);/);
  assert.ok(cut.indexOf("after.state !== 'off'") > 0 && cut.indexOf("after.state !== 'off'") < cut.indexOf("notify('연결을 끊었어요')"));
  assert.equal((src.match(/notify\(/g) || []).length, 1);
  // 번호·코드를 손으로 적는 칸이 없다(묶기는 앱이 만든 한 번 쓰는 주소로만).
  assert.doesNotMatch(src, /<input|<textarea|contenteditable/);
  assert.equal((src.match(/'data-tgb-pair': true/g) || []).length, 2); // 처음 묶기 · 다시 묶기
  // 짝짓기 코드·주소를 화면에 그리지 않는다.
  assert.doesNotMatch(src, /\.code\b|expires_in/);
});

test('내 프로필: 줄은 서버 답이 정하고(숨길 수 있는 장), 돌아온 값은 주소에서 지운다', () => {
  const src = read('app/profile-settings.js');
  assert.match(src, /const HIDEABLE=\[[^\]]*'tgbot'[^\]]*\];/);
  assert.match(src, /show\('tgbot'\)&&nav\('tgbot',text\('tgbot'\)\)/);
  assert.match(src, /u\.searchParams\.delete\('tgbot'\);history\.replaceState/);
  assert.match(src, /tgbot:'텔레그램 봇 연결'/);
});

test('끊기 답 확인·함수가 아직 없을 때', () => {
  assert.equal(B.disconnectDone({ok: true, state: 'off'}), true);
  assert.equal(B.disconnectDone({ok: true, state: 'off', cleared: true}), true);
  for (const bad of [null, {}, {ok: true}, {ok: true, state: 'ready'}, {ok: true, state: 'off', cleared: false}, {ok: false, state: 'off'}, {state: 'off'}])
    assert.equal(B.disconnectDone(bad), false, JSON.stringify(bad));
  assert.equal(B.isAbsent({status: 404}), true);
  for (const e of [{status: 401}, {status: 403}, {status: 503}, {status: 0}, null]) assert.equal(B.isAbsent(e), false);
  assert.equal(B.summaryText(B.ABSENT_STATE), '준비 중');
  assert.equal(B.stateText(B.ABSENT_STATE), '준비 중');
  assert.equal(B.stateText(B.botState({ok: true, ready: true, state: 'off'})), '연결 안 됨');
  assert.equal(B.BOT_KIND, 'bot');
});

test('동의 화면: 봇 연결에 한 번 알리는 세 줄', () => {
  const consent = read('app/oauth-consent/consent.js');
  for (const line of ['텔레그램 계정이 곧 내 기록 열쇠가 돼요.', '읽은 답과 받은 파일은 텔레그램 서버와 로그인한 모든 기기에 남아요.', '텔레그램 2단계 인증과 앱 잠금을 켜 두세요.'])
    assert.ok(consent.includes(line), line);
});

test('연결된 텔레그램 계정 이름: 서버가 준 한 줄만, 보이지 않는 글자·줄바꿈은 지우고 80자까지', () => {
  assert.equal(B.botState({ok: true, state: 'ready', tg_name: '가상 사람 · @gasang_person'}).tgName, '가상 사람 · @gasang_person');
  assert.equal(B.botState({ok: true, state: 'ready'}).tgName, '');
  assert.equal(B.botState({ok: true, state: 'ready', tg_name: 12345}).tgName, '');
  assert.equal(B.accountName('가상\u202e사람\n둘째 줄\u200b'), '가상 사람 둘째 줄');
  assert.equal(B.accountName('가'.repeat(200)).length, 80);
  assert.equal(B.ABSENT_STATE.tgName, '');
});
