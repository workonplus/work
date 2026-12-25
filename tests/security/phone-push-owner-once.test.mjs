// 나가는 데이터 10(요청 #4954): 폰 알림 예약 한 번(한 부름) 안에서 작업공간 주인·알림 설정은 한 번만 읽는다.
// 고치기 전: 갈래(잊지 말기·이번 주 기억할 것·새 가입·노트 알림)마다 같은 줄을 다시 읽었다(갈래 수만큼).
// 네트워크 없음, 모두 지어낸 값(가짜 글).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync} from 'node:crypto';
const H = await import('../../supabase/functions/phone-push/handler.ts');
const N = await import('../../supabase/functions/phone-push/note-alarm.ts');
const src = readFileSync(new URL('../../supabase/functions/phone-push/handler.ts', import.meta.url), 'utf8');

const SB = 'https://synthetic.supabase.test', SERVICE = 'synthetic-service-role-key', SECRET = 'synthetic-phone-push-cron-secret-0123456789';
const WS = 'a0000000-0000-4000-8000-000000000001', USER = 'b0000000-0000-4000-8000-000000000001';
const WS2 = 'a0000000-0000-4000-8000-000000000002', USER2 = 'b0000000-0000-4000-8000-000000000002';
const FN = `${SB}/functions/v1/phone-push`;
const {privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const SA = JSON.stringify({type: 'service_account', project_id: 'web2-phone-test', client_email: 'push-sender@web2-phone-test.iam.gserviceaccount.com', private_key: privateKey.export({type: 'pkcs8', format: 'pem'})});
const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});
const para = text => ({type: 'paragraph', content: [{type: 'text', text}]});
const DOC = {v: 'ed1', doc: {type: 'doc', content: ['☐ 가짜 줄 하나', '가짜 줄 둘', '가짜 줄 셋', '가짜 줄 넷'].map(para)}};
const MON9 = Date.parse('2026-11-16T00:00:00Z'); // 월 09:00 KST — 네 갈래가 모두 보낼 것이 있는 때
const OWNER = {[WS]: USER, [WS2]: USER2};

// 갈래 넷이 모두 도는 가짜 DB: 잊지 말기 새 제안 1 · 가족 노트(이번 주 기억할 것) · 새 가입 1 · 때가 된 노트 알림 1. WS2는 노트 알림만.
function harness({prefs = null, failMembersOnce = false} = {}) {
  const state = {log: [], fcm: [], rest: [], bytes: 0, memberFails: failMembersOnce ? 1 : 0};
  const out = (status, body, table) => { if (table) state.bytes += Buffer.byteLength(JSON.stringify(body ?? null)); return reply(status, body); };
  const fetcher = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET';
    if (u.origin === 'https://oauth2.googleapis.com') return reply(200, {access_token: 'ya29.synthetic'});
    if (u.origin === 'https://fcm.googleapis.com') { state.fcm.push(JSON.parse(init.body).message?.data?.kind ?? 'x'); return reply(200, {name: 'projects/x/messages/1'}); }
    assert.equal(u.origin, SB);
    const table = u.pathname.slice('/rest/v1/'.length), q = u.searchParams, body = init.body ? JSON.parse(init.body) : undefined;
    state.rest.push({method, table, key: `${method} ${table}?${q}`});
    const ws = q.get('workspace_id')?.replace('eq.', '');
    if (table === 'rpc/app_operator_feature_workspace') return out(200, body?.p_feature === H.SIGNUP_FEATURE ? WS : null, table);
    if (table === 'rpc/app_signup_since') return out(200, {count: 1, newest: Math.floor(MON9 / 1000) - 600}, table);
    if (table === 'app_push_log' && method === 'DELETE') return out(200, [], table);
    if (table === 'app_push_devices' && method === 'GET') {
      const all = [WS, WS2].map((w, i) => ({id: `c0000000-0000-4000-8000-0000000000a${i}`, workspace_id: w, fcm_token: `devToken${i}AAAA_bbbb:cccc-000111`}));
      return out(200, ws ? all.filter(d => d.workspace_id === ws) : all, table);
    }
    if (table === 'app_push_devices' && method === 'PATCH') return reply(204);
    if (table === H.FAMILY_TABLE) return out(200, ws === WS ? [{id: 'f0000000-0000-4000-8000-000000000001', created_at: '2026-11-15T23:00:00Z'}] : [], table);
    if (table === 'app_notes' && method === 'GET' && q.get('select') === N.NOTE_SELECT) {
      const allowed = q.get('workspace_id').replace(/^in\.\(|\)$/g, '').split(',');
      const at = new Date(MON9 - 5 * 60000).toISOString();
      return out(200, [WS, WS2].filter(w => allowed.includes(w)).map((w, i) => ({id: `e0000000-0000-4000-8000-00000000001${i}`, workspace_id: w, alarm: {at}})), table);
    }
    if (table === 'app_notes' && method === 'GET') return out(200, ws === WS ? [{id: 'e0000000-0000-4000-8000-000000000001', doc: DOC, updated_at: '2026-11-10T01:00:00.000000+00:00', metadata: {family_list: true, folder: '가족'}}] : [], table);
    if (table === 'app_notes' && method === 'PATCH') return reply(204);
    if (table === 'app_workspace_members') {
      if (state.memberFails > 0) { state.memberFails--; return reply(500, {}); }
      return out(200, [{user_id: OWNER[ws]}], table);
    }
    if (table === 'app_profiles') { assert.equal(q.get('select'), 'notify_prefs', '15분 예약은 알림 설정 칸만 고른다'); return out(200, [{notify_prefs: prefs}], table); }
    if (table === 'app_push_log' && method === 'GET') {
      const kind = q.get('kind')?.replace('eq.', ''), raw = q.get('ref_key');
      const refs = raw === null ? null : raw.startsWith('in.(') ? raw.slice(4, -1).split(',').map(s => s.replace(/^"|"$/g, '')) : [decodeURIComponent(raw.replace('eq.', ''))];
      return out(200, state.log.filter(r => r.workspace_id === ws && r.kind === kind && (!refs || refs.includes(r.ref_key))), table);
    }
    if (table === 'app_push_log' && method === 'POST') {
      const i = state.log.findIndex(r => r.workspace_id === body.workspace_id && r.kind === body.kind && r.ref_key === body.ref_key && r.day === body.day);
      if (i >= 0) state.log[i] = {...state.log[i], ...body}; else state.log.push(body);
      return reply(201);
    }
    throw new Error('unexpected ' + method + ' ' + table);
  };
  const logs = [];
  const handler = H.createPhonePushHandler({env: n => ({SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: SERVICE, PHONE_PUSH_CRON_SECRET: SECRET, FCM_SERVICE_ACCOUNT_JSON: SA})[n], fetch: fetcher, now: () => MON9, log: (c, d) => logs.push(JSON.stringify([c, d]))});
  const cron = async slot => (await handler(new Request(`${FN}?action=run&slot=${slot}`, {method: 'POST', headers: {'Content-Type': 'application/json', 'x-phone-push-cron-secret': SECRET}, body: '{}'}))).json();
  const reads = t => state.rest.filter(r => r.method === 'GET' && r.table === t);
  return {cron, state, logs, reads};
}
const kinds = s => s.log.map(l => `${l.workspace_id.slice(-1)}:${l.kind}:${l.status}`).sort();

test('갈래 넷이 모두 보내는 한 번의 부름: 주인·알림 설정 읽기는 작업공간마다 한 번씩(고치기 전: 갈래 수만큼)', async () => {
  const h = harness();
  const out = await h.cron('quarter');
  assert.deepEqual([out.family.sent, out.remind.sent, out.signup.sent, out.note.sent], [1, 1, 1, 2], '네 갈래가 모두 보냈다');
  const members = h.reads('app_workspace_members').map(r => new URL(`x:/?${r.key.split('?')[1]}`).searchParams.get('workspace_id')).sort();
  assert.deepEqual(members, [`eq.${WS}`, `eq.${WS2}`], '주인 읽기: 작업공간마다 한 번(고치기 전 WS 4번 + WS2 1번 = 5번)');
  assert.equal(h.reads('app_profiles').length, 2, '알림 설정 읽기: 주인마다 한 번(고치기 전 5번)');
  // 보낸 알림·남긴 기록은 고치기 전과 같다(고치기 전 코드로 같은 가짜 자료를 돌려 적어 둔 값).
  assert.deepEqual(h.state.fcm.sort(), ['family', 'family', 'note', 'note', 'signup']);
  assert.deepEqual(kinds(h.state), ['1:family:sent', '1:family:sent', '1:note:sent', '1:signup:sent', '2:note:sent']);
  console.log(`# [재기] 15분 예약 한 번(갈래 넷이 모두 보냄): DB 요청 ${h.state.rest.length}건 · 주인 읽기 ${members.length}(전 5) · 설정 읽기 ${h.reads('app_profiles').length}(전 5)`);
});

test('알림을 끈 사람: 갈래마다 전과 같은 기록(끔)이 남고 아무것도 보내지 않는다 — 설정은 한 번만 읽는다', async () => {
  const h = harness({prefs: {kinds: {family: false, signup: false, [N.NOTE_KIND]: false}}});
  await h.cron('quarter');
  assert.deepEqual(h.state.fcm, []);
  assert.deepEqual(kinds(h.state), ['1:family:skipped_off', '1:family:skipped_off', '1:note:skipped_off', '1:signup:skipped_off', '2:note:skipped_off']);
  assert.equal(h.reads('app_profiles').length, 2);
});

test('보낼 것이 없는 부름은 주인·설정을 읽지 않는다(미리 읽지 않음), 실패한 읽기는 기억하지 않아 다음 갈래가 다시 읽는다', async () => {
  const h = harness();
  await h.cron('quarter');
  const before = h.state.rest.length;
  const again = await h.cron('quarter'); // 같은 열쇠로 이미 보냈다 → 네 갈래 모두 넘긴다
  assert.equal(again.sent, 0);
  const second = h.state.rest.slice(before);
  assert.equal(second.filter(r => r.table === 'app_workspace_members' || r.table === 'app_profiles').length, 0);
  // 첫 갈래(잊지 말기)의 주인 읽기가 실패 → 그 갈래만 넘기고, 다음 갈래가 다시 읽어 보낸다(전과 같음).
  const f = harness({failMembersOnce: true});
  const out = await f.cron('quarter');
  assert.deepEqual([out.family.sent, out.remind.sent, out.signup.sent], [0, 1, 1]);
  assert.match(f.logs.join('\n'), /family_push_failed/);
});

test('부름마다 새로 읽는다(인스턴스에 남기지 않는다), 로그인 확인 길은 건드리지 않는다', async () => {
  const h = harness();
  await h.cron('quarter');
  h.state.log.length = 0; // 기록을 비우면 다음 부름이 다시 보낸다
  await h.cron('quarter');
  assert.equal(h.reads('app_workspace_members').length, 4, '부름 둘 × 작업공간 둘');
  // 기억은 runSlot 안에서만 만든다(모듈 바닥에 Map을 두지 않는다).
  // 둘째 자리는 15분 예약이 조용한 시간에 보류한 아침 알림을 다시 볼 때만(설정 칸이 더 필요, 요청 #4504) — 이것도 부름 안에서만 산다.
  assert.equal(src.match(/ownerReads\(db, /g).length, 2);
  assert.match(src, /async function heldMorningPush[\s\S]{0,1200}ownerReads\(db, PROFILE_SELECT_MORNING\)/);
  assert.match(src, /async function runSlot[\s\S]{0,1500}const who = ownerReads\(db, /);
  // 사용자 요청의 owner 확인은 그대로 요청마다 읽는다.
  assert.match(src, /async function authorizeUser[\s\S]{0,1500}app_workspace_members\?user_id=eq\.\$\{user\.id\}&role=eq\.owner/);
  assert.equal(src.match(/app_workspace_members\?workspace_id=eq\./g).length, 1, '주인 읽기 주소는 한 곳');
});
