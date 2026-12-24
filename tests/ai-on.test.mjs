import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {isAiOn, isFullApp, hasKey} from '../app/full-app.mjs';
import {aiOn, aiAllowed, isAiRequest, aiGate} from '../app/ai-on.mjs';
import {knownFeatures, seedFeatures, settledFeatures, fullApp, myFeaturesOrNull} from '../app/my-features.js';
import {callAiAssist, aiSummaryMarkup, newAiState} from '../app/basket-ai-summary.js';

// 이용자 기능 줄이기(#5071, docs/design/slim-users.md 1·2-3절): 화면 판정 한 곳과 AI 요청 안전망.
class RuntimeError extends Error { constructor(m, o) { super(m); Object.assign(this, o); } }
const rtOf = (list, user = 'u-' + Math.random()) => ({RuntimeError, calls: [], context: {read: () => ({user: {id: user}, workspace: {id: 'w'}})}, session: {read: () => ({access_token: 't', user: {id: user}}), ensure: async () => true},
  config: {url: 'https://x.test', key: 'k'}, async api(path) { this.calls.push(path); return typeof list === 'function' ? list() : list; }});

test('판정: 모르면(null) 켬, 운영자·통화 작업공간은 전체 기능, 키 없는 계정은 끔', () => {
  for (const v of [null, undefined, {}, 'x']) { assert.equal(isFullApp(v), true); assert.equal(isAiOn(v), true); }
  assert.equal(isFullApp([]), false); assert.equal(isAiOn([]), false);
  assert.equal(isFullApp(['full_app']), true); assert.equal(isFullApp(['calls']), true, 'DB보다 화면이 먼저 나가도 운영자가 잠기지 않게');
  assert.equal(isAiOn(['ai_no_cap']), true); assert.equal(isAiOn(['ai_on']), true); assert.equal(isAiOn(['full_app']), false);
  assert.equal(hasKey(['calls'], 'life'), false, 'calls가 대신하는 것은 full_app뿐');
});

test('아는 답: 묻기 전에는 null(켬), 받은 뒤 그 답, 다른 사람이면 버린다', async () => {
  const rt = rtOf(['outside']);
  assert.equal(knownFeatures(rt), null); assert.equal(aiOn(rt), true); assert.equal(fullApp(rt), true); assert.equal(rt.calls.length, 0, '판정은 새로 묻지 않는다');
  await myFeaturesOrNull(rt);
  assert.deepEqual(knownFeatures(rt), ['outside']); assert.equal(aiOn(rt), false); assert.equal(fullApp(rt), false);
  assert.equal(aiOn(rtOf([])), true, '다른 사람은 아직 모름');
  const seeded = rtOf([]); seedFeatures(['calls', 'ai_no_cap'], seeded); assert.equal(aiOn(seeded), true); assert.equal(fullApp(seeded), true);
});

test('보내기 직전 판정은 받는 중인 답을 기다린다(못 읽으면 켬)', async () => {
  let give; const rt = rtOf(() => new Promise(r => { give = r; }));
  const flight = myFeaturesOrNull(rt); const asked = aiAllowed(rt); await Promise.resolve(); await Promise.resolve();
  give([]); await flight; assert.equal(await asked, false);
  assert.equal(await settledFeatures(rtOf([])), null); assert.equal(await aiAllowed(rtOf([])), true);
});

test('AI 주소: AI를 부르는 것만(읽기·되돌리기·파일 올리기는 아님)', () => {
  for (const [p, b] of [['/functions/v1/ai-assist', {kind: 'ai_month'}], ['https://x.test/functions/v1/plant-info', null], ['/functions/v1/meeting-ai-draft', {}], ['/functions/v1/document-actions', {action: 'brief-start'}], ['/functions/v1/meeting-transcribe?action=join_start', {}]]) assert.equal(isAiRequest(p, b), true, p);
  for (const [p, b] of [['/rest/v1/app_notes', {}], ['/functions/v1/document-actions', {action: 'document-text'}], ['/functions/v1/meeting-transcribe?action=join_list', {}], ['/functions/v1/meeting-transcribe?action=join_undo', {}], ['/functions/v1/library-files', {}], ['/functions/v1/google-tasks', {}]]) assert.equal(isAiRequest(p, b), false, p);
});

test('안전망: AI가 꺼진 계정은 공용 요청 길·callAiAssist에서 보내지 않고 ai_off로 끝난다', async () => {
  const off = rtOf([]); await myFeaturesOrNull(off);
  assert.equal(aiGate('/rest/v1/app_notes', null, off), null, 'AI 주소가 아니면 기다리지 않는다');
  await assert.rejects(aiGate('/functions/v1/ai-assist', {kind: 'x'}, off), e => e.code === 'ai_off' && e.status === 403 && !e.retryable);
  let sent = 0; const fetcher = async () => { sent++; return new Response('{"ok":true,"kind":"x"}'); };
  assert.deepEqual(await callAiAssist({kind: 'x'}, {rt: off, fetcher}), {ok: false, code: 'ai_off'}); assert.equal(sent, 0);
  const on = rtOf(['ai_no_cap']); await myFeaturesOrNull(on);
  await aiGate('/functions/v1/ai-assist', {}, on);
  assert.equal((await callAiAssist({kind: 'x'}, {rt: on, fetcher})).ok, true); assert.equal(sent, 1);
});

test('공용 단추 줄: AI가 꺼진 계정에는 그리지 않는다', async t => {
  t.after(() => { delete globalThis.window; });
  const draw = () => aiSummaryMarkup(newAiState(), 'k', 'data-x', String);
  globalThis.window = {KPTURuntime: rtOf([])}; await myFeaturesOrNull(window.KPTURuntime); assert.equal(draw(), '');
  globalThis.window = {KPTURuntime: rtOf(['ai_on'])}; await myFeaturesOrNull(window.KPTURuntime); assert.match(draw(), /ai-summary-run/);
});

// 빠뜨림 막기: AI를 부르는 화면 파일은 ai-on.mjs로 단추를 가른다. 아래는 아직 판정을 읽지 않는 파일(대부분 운영자만 여는 화면) — 줄이기만 한다.
// 이 파일들도 요청은 위 안전망이 막는다.
const NOT_YET = ['feed-data.js', 'journal-data.js', 'journal-hwpx.js', 'life-plant-info.js', 'now-detail.js', 'outside-statements.js', 'overlap-data.js', 'overlap-weekly-data.js',
  'repeat-data.js', 'review-report-data.js', 'summary-ai-start.js', 'todo-radar-data.js', 'weekly-learn-panel.js', 'work-scope.js', 'workflow-ai-v3.js', 'note-ai-title.js', 'record-one-line-ai.js',
  'home-day-picks-data.js', 'library-ai-fill.js', 'library-sort.js', 'recs-data.js'];
test('AI를 부르는 파일은 ai-on.mjs를 읽는다(기준 목록은 줄이기만)', () => {
  const dir = new URL('../app/', import.meta.url);
  const code = f => readFileSync(new URL(f, dir), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const miss = readdirSync(dir).filter(f => /\.js$/.test(f)).filter(f => { const s = code(f); return /callAiAssist|functions\/v1\/(ai-assist|plant-info|meeting-ai-)|AI_SUMMARY_PATH|brief-start/.test(s) && !s.includes('./ai-on.mjs'); });
  assert.deepEqual(miss.filter(f => !NOT_YET.includes(f)), [], '새 AI 화면은 aiOn()으로 단추를 가른다');
  assert.deepEqual(NOT_YET.filter(f => !miss.includes(f)), [], '판정을 읽게 된 파일은 기준 목록에서 뺀다');
});
