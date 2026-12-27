import test from 'node:test';
import assert from 'node:assert/strict';

// BASKET-정리함이름 → FORGETWORK: "정리 안 된 것" = 업데이트 미분류(+ 가족 제안). Synthetic data only.
const count = await import('../app/inbox-count.js');
const radar = await import('../app/todo-radar-data.js');
const id = n => `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cand = (n, over = {}) => ({id: id(n), kind: 'request', summary: `A 사업장 자료 회신 ${n}`, due: null, source_kind: 'basket', source_id: id(100 + n), source_day: '2026-10-21', evidence: '근거', project_id: null, organization_id: null, status: 'open', task_id: null, created_at: '2026-10-21T01:00:00Z', decided_at: null, ...over});
const note = (n, over = {}) => ({id: `n${n}`, raw_text: `메모 ${n}`, attachments: [], metadata: {}, archived_at: null, ...over});

test('update count: unclassified only (classified and 보류 are not counted)', () => {
  const notes = [note(1), note(2), note(3, {archived_at: '2026-10-20T00:00:00Z'}), note(4)];
  const links = [{note_id: 'n2', status: 'confirmed', organization_id: 'o1'}];
  assert.equal(count.unsortedUpdates(notes, links), 2);
  // 보류로 보내면 바로 줄어든다.
  assert.equal(count.unsortedUpdates(notes.map(n => n.id === 'n1' ? {...n, archived_at: 'x'} : n), links), 1);
  assert.equal(count.unsortedUpdates(), 0);
});

// FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 업무 쪽 잊지 말기 제안(챙길 것 후보·소식)은 세지 않는다 — 후보 표를 읽지도 않는다.
test('readForgetCount: 미분류 업데이트 + 가족 제안만 센다(후보 표는 읽지 않음), 읽기 실패는 null', async () => {
  assert.equal(count.forgetOpenCount({updates: count.unsortedUpdateStamps([note(1)], [])}), 1);
  const calls = [];
  const rtWith = api => ({context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, session: {ensure: async () => true, read: () => ({access_token: 't'}), epoch: () => 1}, api: async (path, opts) => { calls.push(path); return api(path, opts); }});
  const ok = rtWith(async path => path.includes('app_todo_candidates') ? [cand(1), cand(2)] : []);
  assert.equal(await count.readForgetCount(ok), 0, '후보 줄이 있어도 세지 않는다');
  assert.equal(await count.readForgetCount(ok, {family: [{}]}), 1, '가족 제안은 센다');
  assert.ok(!calls.some(p => /app_todo_candidates|app_journal_memorable/.test(p)), calls.join('\n'));
  const down = rtWith(async () => { throw Object.assign(new Error('x'), {status: 500}); });
  assert.equal(await count.readForgetCount(down), null);
});

test('PERF 요청 합치기(S48-59): 미리 시작한 읽기(parts)로 세면 다시 읽지 않는다', async () => {
  const calls = [];
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async path => { calls.push(path); return []; }};
  const parts = count.readInboxParts(rt);
  assert.ok(calls.length > 0, '부르는 즉시 읽기를 시작한다');
  await parts;
  const read = calls.length;
  assert.equal(await count.readForgetCount(rt, {parts}), 0);
  assert.equal(calls.length, read, 'parts를 넘기면 readForgetCount가 따로 읽지 않는다');
  const failed = Promise.reject(new Error('x')); failed.catch(() => {});
  assert.equal(await count.readForgetCount(rt, {parts: failed}), null);
});

test('PERF 요청 합치기(S48-59): 홈 요약은 들어올 때 숫자 재료 읽기를 할 일 읽기보다 먼저 시작하고, 업무일지 읽기보다 먼저 부른다', async () => {
  const {readFileSync} = await import('node:fs');
  const src = readFileSync(new URL('../app/home-summary.js', import.meta.url), 'utf8');
  const enter = src.slice(src.indexOf('enter() {'), src.indexOf('refresh,', src.indexOf('enter() {')));
  assert.ok(enter.indexOf('readInboxParts(rt)') > 0 && enter.indexOf('readInboxParts(rt)') < enter.indexOf('listTasks'), enter);
  assert.match(enter, /refresh\(\{parts, tasks:/); // LEDGER-화면에서빼기: 내일 약속(원장) 읽기 없음
  const journal = readFileSync(new URL('../app/journal.js', import.meta.url), 'utf8');
  const jEnter = journal.slice(journal.indexOf('function enter(detail'));
  assert.ok(jEnter.indexOf('homeTop?.enter()') < jEnter.indexOf('loadWeek('), '홈 요약 enter가 loadWeek보다 먼저(같은 주소 읽기가 함께 나가 한 번으로 합쳐짐)');
});

test('readInboxCandidates: open rows and handled rows in two reads, malformed rows skipped', async () => {
  const calls = [];
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async path => { calls.push(path); return path.includes('status=eq.open') ? [cand(1), {...cand(2), id: 'x'}] : [cand(3, {status: 'tasked'}), cand(4, {status: 'dismissed'})]; }};
  const result = await radar.readInboxCandidates(rt);
  assert.deepEqual(result.rows.map(r => r.status), ['open', 'tasked', 'dismissed']);
  // TODO-이미함·환류: 처리한 줄의 결과(무시/내 일 아님)를 결과 기록에서 한 번 더 읽는다.
  assert.equal(calls.length, 3);
  assert.match(calls[0], /workspace_id=eq\.w&status=eq\.open/);
  assert.match(calls[1], /status=in\.\(tasked,dismissed,done\)/);
  assert.match(calls[2], /app_todo_feedback\?workspace_id=eq\.w&candidate_id=in\./);
});
