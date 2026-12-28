// APP-폰알림 N4: 내 프로필 '폰 알림' 칸 규칙(app/phone-push-model.mjs)과 폰 기기 등록 다리(app/phone-push-settings.js startDeviceSync).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {KINDS, KIND_KEYS, parsePrefs, serializePrefs, toggleKind, onCount, bridgeState, appVersion, isPhoneApp, errorText, testResultText, shortWhen, deviceLabel} from '../app/phone-push-model.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const TOKEN = 'fcm_token-abcdefghijklmnop:1234567890';

test('종류는 DB 검사 제약이 받는 키 안의 다섯 가지(다음 주 준비·원장 약속은 S62-27에서 뺐다)', () => {
  assert.deepEqual(KIND_KEYS, ['task_due', 'meeting_done', 'collect_stall', 'morning', 'evening']);
  const sql = read('supabase/migrations/20261101010000_phone_push.sql');
  for (const k of KIND_KEYS) assert.match(sql, new RegExp(`@\\.key == "${k}"`));
  assert.equal(KINDS.length, 5);
  assert.ok(!KINDS.some(([, label]) => /다음 주 준비|원장 약속/.test(label)));
});

// S62-27: 저장된 설정에 옛 키(next_week·commitment)가 남아 있어도 오류 없이 버리고, 다음 저장 값에는 넣지 않는다.
test('옛 키 next_week·commitment는 읽을 때 버리고 저장 값에서도 빠진다', () => {
  const p = parsePrefs({kinds: {task_due: false, next_week: false, commitment: true}});
  assert.equal(p.kinds.task_due, false);
  assert.equal('next_week' in p.kinds, false);
  assert.equal('commitment' in p.kinds, false);
  assert.equal(toggleKind(p, 'next_week'), p);
  assert.equal(toggleKind(p, 'commitment'), p);
  const saved = serializePrefs(p);
  assert.deepEqual(Object.keys(saved.kinds), KIND_KEYS);
});

test('비어 있으면 기본(전부 켬, 22:00~07:00), 모르는 칸은 버린다', () => {
  const p = parsePrefs(null);
  assert.equal(onCount(p), 5);
  assert.deepEqual(p.quiet, {from: '22:00', to: '07:00'});
  const q = parsePrefs({kinds: {morning: false, nope: true, evening: 'x'}, quiet: {from: '23:30', to: '06:00'}, other: 1});
  assert.equal(q.kinds.morning, false);
  assert.equal(q.kinds.evening, true);
  assert.equal('nope' in q.kinds, false);
  assert.deepEqual(q.quiet, {from: '23:30', to: '06:00'});
  assert.deepEqual(parsePrefs({quiet: {from: '25:00', to: '06:00'}}).quiet, {from: '22:00', to: '07:00'});
});

test('저장 값은 검사 제약 모양(kinds 다섯 개 + quiet from·to)만, 시간이 틀리면 저장하지 않는다', () => {
  const saved = serializePrefs(toggleKind(parsePrefs(null), 'collect_stall'));
  assert.deepEqual(Object.keys(saved), ['kinds', 'quiet']);
  assert.deepEqual(Object.keys(saved.kinds), KIND_KEYS);
  assert.equal(saved.kinds.collect_stall, false);
  assert.ok(Object.values(saved.kinds).every(v => typeof v === 'boolean'));
  assert.ok(JSON.stringify(saved).length <= 1000);
  assert.equal(serializePrefs({kinds: {}, quiet: {from: '7:00', to: '08:00'}}), null);
  const same = parsePrefs(null);
  assert.equal(toggleKind(same, 'nope'), same);
});

test('앱 다리 글: none·off·denied·fail·on:<토큰>만 읽고, 토큰 모양이 틀리면 fail', () => {
  assert.deepEqual(bridgeState('push:none'), {state: 'none'});
  assert.deepEqual(bridgeState('push:off'), {state: 'off'});
  assert.deepEqual(bridgeState('push:denied'), {state: 'denied'});
  assert.deepEqual(bridgeState('push:fail'), {state: 'fail'});
  assert.deepEqual(bridgeState('push:on:' + TOKEN), {state: 'on', token: TOKEN});
  assert.deepEqual(bridgeState('push:on:short'), {state: 'fail'});
  assert.deepEqual(bridgeState('push:on:' + TOKEN + '<x>'), {state: 'fail'});
  assert.equal(bridgeState('widget:status:on'), null);
  assert.equal(bridgeState(null), null);
});

test('판 번호·앱 판별·오류·결과 글', () => {
  assert.equal(appVersion('Mozilla/5.0 (Linux) KPTUAndroid/0.4.4'), '0.4.4');
  assert.equal(appVersion('Mozilla/5.0 Chrome'), undefined);
  assert.equal(isPhoneApp('x KPTUAndroid/0.4.4'), true);
  assert.equal(isPhoneApp('Chrome'), false);
  assert.equal(errorText('NO_DEVICE'), '등록된 폰이 없어요');
  assert.equal(errorText('PUSH_NOT_CONFIGURED'), '알림 서버 설정 전이에요');
  assert.equal(errorText('whatever'), '잠시 뒤 다시 해 주세요');
  assert.equal(testResultText({sent: 2, failed: 0, revoked: 0}), '시험 알림을 2대에 보냈어요');
  assert.equal(testResultText({sent: 1, failed: 1, revoked: 0}), '시험 알림을 1대에 보냈어요 · 못 보냄 1');
  assert.equal(testResultText({sent: 0, failed: 1}), '보내지 못했어요');
  assert.equal(shortWhen('2026-11-01T01:20:00Z'), '11/01 10:20');
  assert.equal(deviceLabel({app_version: '0.4.4', last_seen_at: '2026-11-01T01:20:00Z'}), '폰 앱 0.4.4 · 11/01 10:20');
  assert.equal(deviceLabel({app_version: '<b>'}), '폰 앱');
});

test('startDeviceSync: 웹 브라우저에서는 아무것도 하지 않고, 앱에서는 묻고, 켜짐이면 웹 세션으로 등록한다', async () => {
  const {startDeviceSync} = await import('../app/phone-push-settings.js');
  const plain = {navigator: {userAgent: 'Chrome'}};
  assert.equal(startDeviceSync(plain), false);
  const sent = [], calls = [];
  let onMessage = null;
  const win = {
    navigator: {userAgent: 'Mozilla/5.0 KPTUAndroid/0.4.4'},
    KPTUAppShell: {postMessage: m => sent.push(m), addEventListener: (t, fn) => { onMessage = fn; }},
    KPTURuntime: {api: async (path, opts) => { calls.push({path, opts}); return {ok: true, device: {id: 'd1', tail: 'ab'}}; }},
  };
  assert.equal(startDeviceSync(win), true);
  assert.equal(startDeviceSync(win), false);
  assert.deepEqual(sent, ['push:hello']);
  onMessage({data: 'push:off'});
  assert.equal(calls.length, 0);
  onMessage({data: 'push:on:' + TOKEN});
  await new Promise(r => setTimeout(r, 0));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/functions/v1/phone-push?action=register');
  assert.equal(calls[0].opts.method, 'POST');
  assert.deepEqual(calls[0].opts.body, {token: TOKEN, app_version: '0.4.4'});
});

test('서버 함수 phone-push는 phone-push-settings.js 한 곳에서만, 토큰을 출력하지 않는다', () => {
  const src = read('app/phone-push-settings.js');
  assert.match(src, /'\/functions\/v1\/phone-push'/);
  assert.doesNotMatch(src, /console\.[a-z]+\([^)]*token/i);
  // 기기 저장소 이름은 글자를 나눠 만든다(저장소 감시 workflow가 시험 파일의 이름도 센다).
  assert.doesNotMatch(src, new RegExp(['local', 'session'].map(x => x + 'Storage').concat(['indexed' + 'DB']).join('|')));
  assert.doesNotMatch(read('app/phone-push-model.mjs'), /functions\/v1/);
  assert.match(read('app/profile-settings.js'), /import\('\.\/phone-push-settings\.js'\)\.then\(m=>m\.mountPhonePushSettings/);
  assert.match(read('app/after-first-screen.mjs'), /KPTUAndroid[^\n]*import\('\.\/phone-push-settings\.js'\)\.then\(m=>m\.startDeviceSync\(window\)\)/);
});

test('앱: 빌드 변수로만 Firebase를 켜고, 알림을 누르면 웹2 안쪽 주소만 연다', () => {
  const gradle = read('android-app/app/build.gradle');
  for (const name of ['WEB2_FCM_PROJECT_ID', 'WEB2_FCM_APP_ID', 'WEB2_FCM_SENDER_ID', 'WEB2_FCM_API_KEY']) assert.match(gradle, new RegExp(`fcmField\\('${name}'\\)`));
  assert.match(gradle, /implementation 'com\.google\.firebase:firebase-messaging:/);
  assert.doesNotMatch(gradle, /com\.google\.gms/);
  const manifest = read('android-app/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:name="\.PushService"\s+android:exported="false">\s*<intent-filter>\s*<action android:name="com\.google\.firebase\.MESSAGING_EVENT" \/>/);
  const main = read('android-app/app/src/main/java/kr/or/kptu/work/MainActivity.kt');
  assert.match(main, /load\(PushRules\.openUrl\(intent\.getStringExtra\(PushRules\.EXTRA_OPEN\)\), "push"\)/);
  // APP-다시열림: 앱이 떠 있으면 통째로 다시 열지 않고 화면 안에서 그 자리로만 옮긴다(못 옮기면 위 load).
  assert.match(main, /openInPlace\(PushRules\.openUrl\(intent\.getStringExtra\(PushRules\.EXTRA_OPEN\)\), "push"\)/);
  const setup = read('android-app/app/src/main/java/kr/or/kptu/work/PushSetup.kt');
  assert.match(setup, /setVisibility\(NotificationCompat\.VISIBILITY_PRIVATE\)/);
  assert.match(setup, /setPublicVersion\(hidden\)/);
});

test('FAMILY-잊지말기: 잊지 말기 종류는 기본 켬이라 저장 값에 넣지 않고, 끌 때만 kinds.family=false', async () => {
  const {FAMILY_KIND} = await import('../app/phone-push-model.mjs');
  assert.deepEqual([...FAMILY_KIND], ['family', '잊지 말기']);
  const p = parsePrefs(null);
  assert.equal(p.family, true);
  assert.equal('family' in serializePrefs(p).kinds, false);
  const off = toggleKind(p, 'family');
  assert.equal(off.family, false);
  assert.equal(serializePrefs(off).kinds.family, false);
  assert.deepEqual(Object.keys(serializePrefs(off).kinds), [...KIND_KEYS, 'family']);
  assert.equal(parsePrefs(serializePrefs(off)).family, false);
  assert.equal(toggleKind(off, 'family').family, true);
  assert.equal(onCount(off), 5, '기본 다섯 종류 수는 그대로');
  const sql = read('supabase/migrations/20261105120000_family_push_kind.sql');
  assert.match(sql, /@\.key == "family"/);
});

// S69-97 노트 알림: 모두에게 보이는 칩. family·signup과 같은 방식 — 기본 켬이라 저장 값에 넣지 않고, 끌 때만 kinds.note=false.
test('S69-97: 노트 알림 종류는 기본 켬, 끌 때만 kinds.note=false, 화면은 모두에게 칩을 보인다', async () => {
  const {NOTE_KIND} = await import('../app/phone-push-model.mjs');
  assert.deepEqual([...NOTE_KIND], ['note', '노트 알림']);
  const p = parsePrefs(null);
  assert.equal(p.note, true);
  assert.equal('note' in serializePrefs(p).kinds, false, '켬이면 칸을 만들지 않는다(DB 변경 전에도 저장 통과)');
  const off = toggleKind(p, 'note');
  assert.equal(off.note, false);
  assert.equal(serializePrefs(off).kinds.note, false);
  assert.deepEqual(Object.keys(serializePrefs(off).kinds), [...KIND_KEYS, 'note']);
  assert.equal(parsePrefs(serializePrefs(off)).note, false);
  assert.equal(toggleKind(off, 'note').note, true);
  assert.equal(onCount(off), 5, '기본 다섯 종류 수는 그대로');
  const both = toggleKind(toggleKind(p, 'family'), 'note');
  assert.deepEqual(serializePrefs(both).kinds, {...Object.fromEntries(KIND_KEYS.map(k => [k, true])), family: false, note: false});
  const sql = read('supabase/migrations/20261125130000_note_alarm_push_kind.sql');
  assert.match(sql, /@\.key == "note"/);
  const ui = read('app/phone-push-settings.js');
  assert.match(ui, /COLLECT_KINDS\.has\(key\)\), NOTE_KIND, \.\.\.\(state\.family/, '노트 알림 칩은 기능 확인 없이 모두에게');
});

// MULTI-처음쓰는사람 ⑤: 운영자(통화·텔레그램 수집) 계정에만 보이는 종류 셋. 저장 모양(KIND_KEYS)은 그대로.
test('운영자 알림 종류는 수집 멈춤·아침 묶음·저녁 묶음이고 모두 아는 종류다', async () => {
  const {COLLECT_KINDS} = await import('../app/phone-push-model.mjs');
  assert.deepEqual([...COLLECT_KINDS].sort(), ['collect_stall', 'evening'], "FORGETWORK ④-b: '아침 묶음'은 모두에게");
  for (const k of COLLECT_KINDS) assert.ok(KIND_KEYS.includes(k));
});

test('최근 알림: 구글 연결 끊김 알림(gl:)은 보낸 종류가 아니라 구글 연결로 보인다', async () => {
  const {recentItems} = await import('../app/phone-push-model.mjs'), {linkNamed} = await import('../app/phone-push-settings.js');
  const row = ref_key => ({kind: 'task_due', ref_key, at: '2026-12-16T23:03:00Z', open: '/work/app/?view=tasks', opened: false});
  assert.deepEqual(linkNamed(recentItems({items: [row('gl:2026-12-17'), row('td:2026-12-17')]})).map(i => i.line), ['12/17 08:03 · 구글 연결', '12/17 08:03 · 할 일 기한']);
});
