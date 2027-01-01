import test from 'node:test';
import assert from 'node:assert/strict';
import {withAiMonth, AI_MONTH_UNDER, withWeeklyFeature} from './helpers/ai-month-fake.mjs';

// STUDY-TAB(설계 docs/design/study-tab.md 5절): 진짜 ai-assist handler의 study_* 네 가지를 가짜 Supabase·가짜 OpenAI로 돌린다.
// 지키는 것: 로그인한 주인 + full_app만, 위임 열쇠 거절, 하루·한 달 상한, 소리·글이 로그·기록에 없음, 저장 없음, 정한 칸·크기만, 어긋난 AI 답은 버림.
const {createAiAssistHandler, DAILY_LIMITS, DAILY_TOTAL_LIMIT} = await import('../../supabase/functions/ai-assist/handler.ts');
const st = await import('../../supabase/functions/ai-assist/study.ts');
const {AI_ASSIST_KIND_FEATURES} = await import('../../supabase/functions/_shared/ai-features.mjs');

const SB = 'https://synthetic.supabase.test', FN = `${SB}/functions/v1/ai-assist`;
const WS = 'a0000000-0000-4000-8000-000000000001', OWNER = 'b0000000-0000-4000-8000-000000000001';
const NOW = Date.parse('2026-12-30T03:30:00Z');
const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
const DELEGATED = `${b64({alg: 'ES256'})}.${b64({sub: OWNER, client_id: 'synthetic-app'})}.sig`;
const respond = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});
const answer = obj => ({status: 'completed', output: [{type: 'message', content: [{type: 'output_text', text: typeof obj === 'string' ? obj : JSON.stringify(obj)}]}], usage: {input_tokens: 900, output_tokens: 120}});
function harness({openai = () => respond(answer({answer: '네'})), hear = () => respond({text: 'I am ready.'}), usage = [], aiMonth = AI_MONTH_UNDER, features = ['full_app'], role = 'owner'} = {}) {
  const calls = {openai: [], hear: [], rest: [], logs: []};
  const db = {app_workspace_members: role ? [{workspace_id: WS, user_id: OWNER, role}] : [], app_ai_daily_usage: structuredClone(usage), app_ai_usage_events: []};
  const doFetch = async (input, init = {}) => {
    const url = new URL(String(input)), method = init.method || 'GET', headers = new Headers(init.headers);
    if (url.href === 'https://api.openai.com/v1/audio/transcriptions') { calls.hear.push(init.body); return hear(init.body, calls.hear.length); }
    if (url.origin === 'https://api.openai.com') { calls.openai.push(JSON.parse(init.body)); return openai(calls.openai.at(-1)); }
    assert.equal(url.origin, SB, 'unexpected outbound host');
    const token = (headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (url.pathname === '/auth/v1/user') return ['owner-token', DELEGATED].includes(token) ? respond({id: OWNER}) : respond({msg: 'bad'}, 401);
    assert.equal(token, 'owner-token', 'REST only with the caller token');
    const table = url.pathname.replace('/rest/v1/', ''); calls.rest.push({table, method, body: init.body ?? null});
    const rows = db[table]; assert.ok(rows, 'unexpected table ' + table);
    if (method === 'GET') return respond(rows);
    if (method === 'POST' && table === 'app_ai_daily_usage') { const b = JSON.parse(init.body), i = rows.findIndex(r => r.user_id === b.user_id && r.day === b.day); if (i >= 0) rows[i] = {...rows[i], ...b}; else rows.push(b); return respond('', 201); }
    if (method === 'POST' && table === 'app_ai_usage_events') { rows.push(JSON.parse(init.body)); return respond('', 201); }
    throw new Error('unexpected write ' + method + ' ' + table);
  };
  const handler = createAiAssistHandler(withWeeklyFeature(withAiMonth({env: n => ({SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'synthetic-anon-key', WEB2_OPENAI_API_KEY: 'synthetic-web2-openai-key'})[n],
    fetch: doFetch, now: () => NOW, sleep: async () => {}, log: (code, detail) => calls.logs.push({code, detail})}, aiMonth), features));
  return {handler, calls, db};
}
const post = (handler, body, token = 'owner-token') => handler(new Request(FN, {method: 'POST', headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}));
const err = async (res, status, code) => { assert.equal(res.status, status); assert.equal((await res.json()).error, code); };
const clip = (extra = {}) => ({type: 'webm', sec: 20, data: Buffer.alloc(300, 7).toString('base64'), ...extra});
const HEAR = {kind: 'study_hear', clips: [clip()]};
const SAID = 'I agree because synthetic flexible hours help people focus.';
const item = (extra = {}) => ({no: 11, type: 'op', q: 'Do you agree that offices should close early?', about: '', ans: 60, start: 1.2, end: 41, pause: 2.4, cut: false, text: SAID, ...extra});
const GRADE = {kind: 'study_grade', items: [item()], images: []};
const graded = (n = 1, score = 3) => ({items: [{n, score, good: '입장이 바로 나와요.', cut: ['예가 없어요.'], fix: [{from: 'help people focus', to: 'help people stay focused'}], better: 'I agree.'}], level: 'IM3', why: '예가 없어서예요.', next: '예를 하나 넣어요.'});
const ASK = {kind: 'study_ask', about: '고려 광종은 노비안검법을 시행했다.', question: '왜 했어?'};
const NEW = {kind: 'study_new', type: 'op', old: []};
const PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(100, 1)]).toString('base64');

test('받아쓰기: 소리마다 전사를 부르고 글만 돌려준다. 저장 없음, 기록·로그는 숫자만, 하루 횟수는 묶음 하나', async () => {
  const h = harness({hear: (_, n) => n === 2 ? respond('{}', 500) : respond({text: ' ' + SAID + ' '})});
  const res = await post(h.handler, {kind: 'study_hear', clips: [clip(), clip({type: 'mp4'}), clip({sec: 10})]});
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {ok: true, kind: 'study_hear', texts: [SAID, null, SAID]}, '실패한 것만 null');
  assert.equal(h.calls.openai.length, 0); assert.equal(h.calls.hear.length, 3);
  const f = h.calls.hear[0]; assert.equal(f.get('model'), 'gpt-transcribe'); assert.equal(f.get('file').type, 'audio/webm'); assert.equal(f.get('file').size, 300);
  assert.equal(h.calls.hear[1].get('file').name, 'answer.mp4');
  assert.deepEqual([...new Set(h.calls.rest.filter(r => r.method !== 'GET').map(r => r.table))].sort(), ['app_ai_daily_usage', 'app_ai_usage_events']);
  assert.equal(h.db.app_ai_daily_usage[0].requests, 1); assert.equal(h.db.app_ai_daily_usage[0].input_tokens, 50 * st.HEAR_TOKENS_PER_SEC);
  assert.equal(h.db.app_ai_usage_events[0].model, 'gpt-transcribe'); assert.equal(h.db.app_ai_usage_events[0].calls, 3);
  assert.ok(!JSON.stringify([h.calls.logs, h.db.app_ai_daily_usage, h.db.app_ai_usage_events]).includes('synthetic flexible'));
  await err(await post(harness({hear: () => respond('{}', 500)}).handler, HEAR), 502, 'ai_invalid_response');
});

test('채점: 문항마다 점수·고칠 점을 돌려주고, 받은 글은 지시문에 섞이지 않는다. 사진 문제는 그 사진을 함께 보낸다', async () => {
  const h = harness({openai: () => respond(answer(graded()))}), res = await post(h.handler, GRADE), body = await res.json();
  assert.equal(res.status, 200); assert.equal(body.items[0].score, 3); assert.equal(body.items[0].max, 5); assert.deepEqual(body.items[0].fix, [['help people focus', 'help people stay focused']]); assert.equal(body.level, 'IM3');
  const o = h.calls.openai[0]; assert.equal(o.store, false); assert.equal(o.tools, undefined); assert.equal(o.text.format.strict, true);
  assert.equal(o.input[0].content, st.GRADE_INSTRUCTIONS); assert.ok(o.input[1].content.includes(SAID)); assert.match(o.input[1].content, /입 떼기까지 1\.2초, 끝난 때 41초, 가장 긴 멈춤 2\.4초/);
  assert.ok(!JSON.stringify([h.calls.logs, h.db]).includes('synthetic flexible'));
  const p = harness({openai: () => respond(answer(graded(1, 2)))});
  assert.equal((await post(p.handler, {kind: 'study_grade', items: [item({no: 3, type: 'photo', ans: 30})], images: [PNG]})).status, 200);
  assert.equal(p.calls.openai[0].input[1].content[1].image_url, PNG);
});

test('채점 답이 어긋나면(문항 빠짐·겹침·범위 밖 점수·모양 틀림) 통째로 버린다', async () => {
  for (const bad of [graded(2), graded(1, 6), graded(1, -1), graded(1, 2.5), {...graded(), items: []}, {...graded(), items: [graded().items[0], graded().items[0]]}, {...graded(), level: ''}, 'x'])
    await err(await post(harness({openai: () => respond(answer(bad))}).handler, GRADE), 502, 'ai_invalid_response');
  await err(await post(harness({openai: () => respond(answer(graded(1, 4)))}).handler, {kind: 'study_grade', items: [item({no: 7, type: 'qa', ans: 30})], images: []}), 502, 'ai_invalid_response');
});

test('묻기: 직업기초능력 내용도 같은 쓰임으로 받고, 지시문은 두 과목을 가려 답하게 하며 받은 글은 지시문에 섞이지 않는다', async () => {
  const h = harness({openai: () => respond(answer({answer: '1,000 ÷ 25로 구해요.'}))}), about = '과목: 직업기초능력(NCS) 수리 · 거리·속력·시간\nsynthetic flexible 1,000m\n정답: 40초';
  assert.deepEqual(await (await post(h.handler, {...ASK, about})).json(), {ok: true, kind: 'study_ask', answer: '1,000 ÷ 25로 구해요.'});
  const o = h.calls.openai[0]; assert.equal(o.input[0].content, st.ASK_INSTRUCTIONS); assert.match(st.ASK_INSTRUCTIONS, /직업기초능력\(NCS\)/); assert.match(st.ASK_INSTRUCTIONS, /한국사/); assert.match(st.ASK_INSTRUCTIONS, /식물보호산업기사/); assert.ok(o.input[1].content.includes(about)); assert.equal(o.tools, undefined);
});

test('묻기와 새 문제', async () => {
  const a = await (await post(harness({openai: () => respond(answer({answer: '호족의 힘을 빼려고 했어요.'}))}).handler, ASK)).json();
  assert.deepEqual(a, {ok: true, kind: 'study_ask', answer: '호족의 힘을 빼려고 했어요.'});
  const blank = {text: '', ctx: '', q: [], title: '', sub: [], rows: [], who: ''};
  const op = await (await post(harness({openai: () => respond(answer({...blank, text: 'Is it better to work alone?'}))}).handler, NEW)).json();
  assert.deepEqual(op.made, {text: 'Is it better to work alone?'});
  const info = {...blank, title: 'Synthetic Fair', sub: ['May 1'], rows: [['9:00', 'Opening', ''], ['10:00', 'Talk', 'Room 1'], ['11:00', 'Tour', ''], ['1:00', 'Lunch', '']], who: 'Hi.', q: ['a?', 'b?', 'c?']};
  assert.equal((await (await post(harness({openai: () => respond(answer(info))}).handler, {...NEW, type: 'info'})).json()).made.rows.length, 4);
  for (const [type, made] of [['op', blank], ['qa', {...blank, ctx: 'Imagine', q: ['a?']}], ['info', {...info, rows: []}]])
    await err(await post(harness({openai: () => respond(answer(made))}).handler, {...NEW, type}), 502, 'ai_invalid_response');
});

test('권한: 로그인 없음·남·위임 열쇠 401, 주인 아님·full_app 없음·AI 꺼짐 403 — 모두 AI 0번', async () => {
  for (const body of [HEAR, GRADE, ASK, NEW]) {
    for (const token of ['stranger-token', DELEGATED]) { const h = harness(); await err(await post(h.handler, body, token), 401, 'session_required'); assert.equal(h.calls.openai.length + h.calls.hear.length, 0); }
    for (const [opts, code] of [[{role: null}, 'forbidden'], [{role: 'member'}, 'forbidden'], [{features: []}, 'feature_off'], [{features: ['life', 'calls']}, 'feature_off'], [{features: () => new Response('{}', {status: 500})}, 'feature_off'], [{aiMonth: {...AI_MONTH_UNDER, cap_krw: 0, ai_off: true}}, 'ai_off']]) {
      const h = harness(opts); await err(await post(h.handler, body), 403, code); assert.equal(h.calls.openai.length + h.calls.hear.length, 0); assert.deepEqual(h.db.app_ai_daily_usage, []);
    }
    assert.equal(AI_ASSIST_KIND_FEATURES[body.kind], 'other'); assert.ok(DAILY_LIMITS[body.kind] > 0 && DAILY_LIMITS[body.kind] <= DAILY_TOTAL_LIMIT);
  }
});

test('상한: 하루·한 달을 넘으면 429, AI 0번', async () => {
  const row = {workspace_id: WS, user_id: OWNER, day: '2026-12-30', requests: 1, input_tokens: 1, output_tokens: 1};
  for (const [extra, code] of [[{requests: DAILY_TOTAL_LIMIT}, 'daily_limit'], [{input_tokens: 9e9, output_tokens: 9e9}, 'monthly_limit']]) {
    const h = harness({usage: [{...row, ...extra}]}); await err(await post(h.handler, HEAR), 429, code); assert.equal(h.calls.hear.length, 0);
  }
});

test('몸통은 정한 칸·크기만', async () => {
  const bad = [
    {...HEAR, clips: []}, {...HEAR, clips: Array(12).fill(clip())}, {...HEAR, clips: [clip({type: 'wav'})]}, {...HEAR, clips: [clip({sec: 0})]}, {...HEAR, clips: [clip({sec: 71})]}, {...HEAR, clips: [clip({data: '!!!!'.repeat(50)})]}, {...HEAR, clips: [clip({url: 'x'})]}, {...HEAR, workspace_id: WS},
    {...GRADE, items: []}, {...GRADE, items: [item({text: ''})]}, {...GRADE, items: [item({type: 'essay'})]}, {...GRADE, items: [item({ans: 20})]}, {...GRADE, items: [item({no: 12})]}, {...GRADE, items: [item({end: 500})]}, {...GRADE, items: [item({text: 'a'.repeat(2501)})]}, {...GRADE, images: [PNG]}, {...GRADE, items: [item({type: 'photo'})]},
    {...ASK, question: ''}, {...ASK, question: '가'.repeat(301)}, {...ASK, about: ''}, {...ASK, id: 1}, {...NEW, type: 'photo'}, {...NEW, old: Array(9).fill('a')}, {kind: 'study_other'},
  ];
  for (const b of bad) { const h = harness(); await err(await post(h.handler, b), 400, 'invalid_request'); assert.equal(h.calls.openai.length + h.calls.hear.length, 0, JSON.stringify(b).slice(0, 80)); }
  await err(await post(harness().handler, {...ASK, about: '가'.repeat(30000)}), 413, 'invalid_request');
});

test('전체 모의 크기: 11문항을 시간껏 답한 소리(32kbps·330초)도 받는다. 상한을 넘으면 413', async () => {
  const secs = [45, 45, 30, 30, 15, 15, 30, 15, 15, 30, 60], sized = sec => clip({sec, data: Buffer.alloc(sec * 4000, 7).toString('base64')});
  assert.equal(secs.reduce((a, b) => a + b), 330);
  const h = harness(), res = await post(h.handler, {kind: 'study_hear', clips: secs.map(sized)});
  assert.equal(res.status, 200); assert.equal((await res.json()).texts.length, 11); assert.equal(h.calls.hear.length, 11);
  const big = harness(); assert.equal((await post(big.handler, {kind: 'study_hear', clips: Array.from({length: 11}, () => clip({sec: 60, data: 'A'.repeat(300 * 1024)}))})).status, 413); assert.equal(big.calls.hear.length, 0);
});
test('어떤 쓰임의 상한도 전체 상한에서 빠지지 않는다', async () => {
  const {readFileSync} = await import('node:fs'), src = readFileSync(new URL('../../supabase/functions/ai-assist/handler.ts', import.meta.url), 'utf8');
  const cap = /const BODY_CAP_BYTES = Math\.max\(([^)]*)\)/.exec(src)[1], own = /const own = ([^;]*);/.exec(src)[1];
  const small = new Set(['MAX_BODY_BYTES', 'AREA_SUGGEST_BODY_BYTES', 'HOME_DAY_BODY_BYTES', 'WEEKLY_LEARN_BODY_BYTES', 'MEAL_PARSE_BODY_BYTES', 'VOICE_POLISH_BODY_BYTES', 'STUDY_TEXT_BODY_BYTES']); // 100KB 아래라 HWP 상한 안
  const missing = [...new Set(own.match(/\b[A-Z_]+_BODY_BYTES\b/g))].filter(n => !small.has(n) && !cap.includes(n));
  assert.deepEqual(missing, []);
});
