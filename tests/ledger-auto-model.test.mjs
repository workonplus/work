// LEDGER-자동기록 3단계(앱): 저장 뒤 묶음 호출·재시도·서버 없음 처리, 원장 화면 도우미, Drive 사본 상태 한 줄(순수 함수).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { affectsLedger, autoOutcome, callsRunDue, createAutoBatcher, WAIT_MS, MAX_WAIT_MS, RETRY_MS } from '../app/ledger-auto-model.mjs';
import { web2Source, web2OpenTarget, web2SourceLabel, changeInfo, retireRequest, undoErrorText } from '../app/ledger-browse-model.mjs';

const BASE = 'https://example.supabase.co';
const U = n => `e0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('재료 저장만 센다: 여섯 재료 표의 POST·PATCH, 삭제·다른 표·다른 주소는 아님', () => {
  for (const t of ['app_notes', 'app_meetings', 'app_suborganization_updates', 'app_project_progress_updates']) {
    assert.equal(affectsLedger({ path: `/rest/v1/${t}`, method: 'POST' }, BASE), true, t);
    assert.equal(affectsLedger({ path: `/rest/v1/${t}?id=eq.${U(1)}`, method: 'PATCH' }, BASE), true, t);
    assert.equal(affectsLedger({ path: `/rest/v1/${t}?id=eq.${U(1)}`, method: 'DELETE' }, BASE), false, t);
  }
  assert.equal(affectsLedger({ path: '/rest/v1/app_documents', method: 'POST' }, BASE), false);
  assert.equal(affectsLedger({ path: '/rest/v1/rpc/app_ledger_search', method: 'POST' }, BASE), false);
  assert.equal(affectsLedger({ path: 'https://evil.example/rest/v1/app_notes', method: 'POST' }, BASE), false);
  assert.equal(affectsLedger(null, BASE), false);
});

test('서버 답 해석: 끝남(바뀜 여부)·없음(끔)·잠깐 실패(재시도)·그 밖(이번만 버림)', () => {
  assert.deepEqual(autoOutcome({ ok: true, data: { skipped: true } }), { action: 'done', changed: false, runId: null });
  assert.deepEqual(autoOutcome({ ok: true, data: { run_id: U(9), records_new: 2, changes_linked: 0 } }), { action: 'done', changed: true, runId: U(9) });
  assert.equal(autoOutcome({ ok: true, data: { run_id: U(9), records_new: 0, sources_added: 0, changes_linked: 0, needs_check: 0 } }).changed, false);
  for (const c of ['not_ready', 'unsupported_kind', 'ledger_not_ready', 'daily_limit', 'monthly_limit', 'ai_not_configured', 'session_required']) assert.equal(autoOutcome({ ok: false, code: c }).action, 'off', c);
  for (const c of ['ai_busy', 'ai_timeout', 'ledger_busy', 'ledger_unavailable', 'offline']) assert.equal(autoOutcome({ ok: false, code: c }).action, 'retry', c);
  assert.equal(autoOutcome({ ok: false, code: 'ledger_record_failed' }).action, 'drop');
  assert.equal(autoOutcome(null).action, 'drop');
});

function clock() {
  let t = 0, seq = 0; const timers = new Map();
  return {
    now: () => t,
    setTimer: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + ms, fn }); return id; },
    clearTimer: id => timers.delete(id),
    async advance(ms) {
      const end = t + ms;
      for (;;) {
        const due = [...timers].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); t = due[1].at; due[1].fn();
        for (let i = 0; i < 5; i++) await Promise.resolve();
      }
      t = end;
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
    pending: () => timers.size,
  };
}
const make = (answers, extra = {}) => {
  const c = clock(), calls = [], logs = [], done = [];
  const b = createAutoBatcher({ call: async a => { calls.push(a); return answers.length ? answers.shift() : { ok: true, data: { skipped: true } }; },
    isOwner: () => true, onDone: o => done.push(o), log: l => logs.push(l), now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer, ...extra });
  return { b, c, calls, logs, done };
};

test('묶기: 마지막 저장 10분 뒤 한 번, 저장이 이어져도 처음부터 30분 안에 한 번', async () => {
  const { b, c, calls } = make([]);
  b.saved(); await c.advance(WAIT_MS - 1000); assert.equal(calls.length, 0);
  b.saved(); await c.advance(WAIT_MS - 1000); assert.equal(calls.length, 0);
  await c.advance(1000); assert.equal(calls.length, 1);
  const s = make([]);
  for (let i = 0; i < 40; i++) { s.b.saved(); await s.c.advance(60 * 1000); }
  assert.equal(s.calls.length >= 1 && s.c.now() >= MAX_WAIT_MS, true);
  assert.equal(s.calls.length, 1); // 30분에 한 번(그 뒤 저장은 다음 묶음)
});

test('부르는 중 저장은 끝난 뒤 한 번 더 묶는다, 원장이 바뀌면 onDone', async () => {
  let release; const gate = new Promise(r => { release = r; });
  const c = clock(), calls = [], done = [];
  const b = createAutoBatcher({ call: async () => { calls.push(1); if (calls.length === 1) { await gate; return { ok: true, data: { run_id: U(1), records_new: 1 } }; } return { ok: true, data: { skipped: true } }; },
    isOwner: () => true, onDone: o => done.push(o), now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer });
  b.saved(); await c.advance(WAIT_MS); assert.equal(calls.length, 1); assert.equal(b.busy(), true);
  b.saved(); release(); await c.advance(0);
  assert.deepEqual(done, [{ action: 'done', changed: true, runId: U(1) }]);
  await c.advance(WAIT_MS); assert.equal(calls.length, 2);
});

test('재시도: 잠깐 실패는 10분 뒤 한 번만, 그다음 실패는 버리고 다음 저장을 기다림', async () => {
  const { b, c, calls, logs } = make([{ ok: false, code: 'ai_busy' }, { ok: false, code: 'ai_busy' }]);
  b.saved(); await c.advance(WAIT_MS); assert.equal(calls.length, 1);
  await c.advance(RETRY_MS - 1); assert.equal(calls.length, 1);
  await c.advance(1); assert.equal(calls.length, 2);
  await c.advance(RETRY_MS * 5); assert.equal(calls.length, 2);
  assert.deepEqual(logs, ['ledger_auto_retry:ai_busy', 'ledger_auto_skip:ai_busy']);
  assert.equal(b.pending(), false);
});

test('서버 없음(배포 전·DB 함수 없음·한도): 이 탭에서 끄고 더 부르지 않음, 던지지 않음', async () => {
  for (const code of ['unsupported_kind', 'not_ready', 'ledger_not_ready', 'daily_limit']) {
    const { b, c, calls, logs } = make([{ ok: false, code }]);
    b.saved(); await c.advance(WAIT_MS);
    assert.equal(calls.length, 1); assert.equal(b.isOff(), true); assert.deepEqual(logs, [`ledger_auto_off:${code}`]);
    b.saved(); b.opened(); await c.advance(MAX_WAIT_MS * 2); assert.equal(calls.length, 1);
    b.reset(); assert.equal(b.isOff(), false); // 다른 계정·다시 로그인이면 다시 켬
  }
  const thrown = make([], { call: async () => { throw new Error('network'); } });
  thrown.b.saved(); await thrown.c.advance(WAIT_MS); assert.deepEqual(thrown.logs, ['ledger_auto_skip:internal_error']);
});

test('앱을 열면 한 번(서버 처리 표 기준 밀린 것), 화면을 떠나면 기다리던 것을 바로(keepalive)', async () => {
  const { b, c, calls } = make([]);
  b.opened(); await c.advance(0); assert.equal(calls.length, 1); assert.deepEqual(calls[0], { leaving: false });
  b.saved(); b.flush(); await c.advance(0); assert.deepEqual(calls[1], { leaving: true });
  const none = make([]); none.b.flush(); await none.c.advance(0); assert.equal(none.calls.length, 0);
  const other = make([], { isOwner: () => false }); other.b.saved(); other.b.opened(); await other.c.advance(MAX_WAIT_MS); assert.equal(other.calls.length, 0);
});

test('근거 web2:<종류>:<id> → 원문 열기, 삭제된 원문, 줄 글', () => {
  assert.deepEqual(web2Source(`web2:basket:${U(1).toUpperCase()}`), { kind: 'basket', id: U(1) });
  assert.equal(web2Source('web2:diary:' + U(1)), null);
  assert.equal(web2Source('https://x'), null);
  assert.deepEqual(web2OpenTarget({ kind: 'basket', id: U(1) }, { id: U(1) }), { view: 'basket', note: 'memo', id: U(1) });
  assert.equal(web2OpenTarget({ kind: 'basket', id: U(1) }, { id: U(1), archived_at: '2026-10-01T00:00:00Z' }), null);
  assert.deepEqual(web2OpenTarget({ kind: 'note', id: U(1) }, { id: U(1) }), { view: 'basket', note: 'doc', id: U(1) });
  assert.deepEqual(web2OpenTarget({ kind: 'work', id: U(1) }, { id: U(1), journal_day: '2026-10-22' }), { view: 'journal', day: '2026-10-22' });
  assert.deepEqual(web2OpenTarget({ kind: 'meeting', id: U(2) }, { id: U(2) }), { view: 'meetings', id: U(2) });
  assert.deepEqual(web2OpenTarget({ kind: 'org_update', id: U(3) }, { id: U(3), organization_id: U(4) }), { view: 'team', id: U(4) });
  assert.deepEqual(web2OpenTarget({ kind: 'project_update', id: U(3) }, { id: U(3), project_id: U(5) }), { view: 'projects', id: U(5) });
  assert.equal(web2OpenTarget({ kind: 'meeting', id: U(2) }, undefined), null);
  assert.equal(web2SourceLabel({ kind: 'meeting' }, { title: 'Web2 사업 보고 2026-10-21 (가 지부 3차)', source_date: '2026-10-21' }), '사업 보고 · 가 지부 3차 · 10/21');
  assert.equal(web2SourceLabel({ kind: 'basket' }, { title: 'Web2 업데이트 2026-10-22', source_date: '2026-10-22' }), '잊지 말기 · 10/22');
});

test('변경 기록 → 자동 꼬리표·실행 번호·한 줄 글, 틀린 기록 요청 모양, 거절 일상어', () => {
  const m = changeInfo([
    { record_id: U(1), action: 'created', route: 'auto', run_id: U(9), note: '자동 기록 · 2026-10-24' },
    { record_id: U(2), action: 'source_added', route: 'auto', run_id: U(9), note: '' },
    { record_id: 'x', action: 'created', route: 'auto' }, { record_id: U(3), action: 'bad', route: 'auto' },
  ]);
  assert.deepEqual(m.get(U(1)), { auto: true, manual: false, runId: U(9), notes: ['자동 기록 · 2026-10-24'] });
  assert.equal(m.get(U(2)).auto, false);
  assert.equal(m.size, 2);
  assert.deepEqual(retireRequest('EVT-0901', 'duplicate'), { format: 'kptu-ledger-fix', version: 1, received_from: 'user', items: [{ target: 'EVT-0901', do: 'retire', reason: '같은 기록이 이미 있어요' }] });
  assert.equal(retireRequest('EVT-0901', 'other'), null);
  assert.equal(retireRequest('<x>', 'wrong'), null);
  assert.match(undoErrorText({ message: 'LEDGER_AUTO_UNDO_CHANGED: x' }), /그 뒤에 수정한/);
  assert.match(undoErrorText({ status: 404, message: 'PGRST202' }), /준비 전/);
  assert.doesNotMatch(undoErrorText({ message: 'LEDGER_X' }), /LEDGER/);
});

test('모듈: 본문은 kind 하나, 브라우저 저장소·서버 키 없음, Claude용 원장 Drive 사본 없음', () => {
  const strip = f => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8').split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  const auto = strip('ledger-auto.js'), model = strip('ledger-auto-model.mjs');
  assert.match(auto, /\{ kind: 'ledger_auto' \}/);
  for (const src of [auto, model]) {
    // 브라우저 저장소 금지(이름은 browser-storage-audit가 따로 막으므로 여기서는 조각으로 만든다).
    assert.doesNotMatch(src, new RegExp(['local', 'session'].map(x => x + 'Storage').concat(['indexed' + 'DB']).join('|')));
    assert.doesNotMatch(src, /service_role|cron-secret/i);
  }
  // 2026-12-12 사용자 결정: Claude용 원장 Drive 사본(ledger-export.js)을 없앴다. 앱 어디서도 ledger_export·ledger_status를 부르지 않는다.
  for (const f of ['ledger-export.js', 'ledger-export-model.mjs']) assert.equal(existsSync(new URL(`../app/${f}`, import.meta.url)), false, f);
  const appDir = new URL('../app/', import.meta.url);
  const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(new URL(e.name + '/', d)) : /\.(m?js|html)$/.test(e.name) ? [new URL(e.name, d)] : []);
  for (const u of walk(appDir)) assert.doesNotMatch(readFileSync(u, 'utf8'), /action=ledger_(export|status)|KPTULedgerExport|ledger-export/, u.pathname);
  // 첫 화면 뒤에 시작하는 일은 after-first-screen.mjs가 맡고, loader-v2.js가 첫 화면 뒤에 그것을 부른다.
  assert.match(strip('after-first-screen.mjs'), /import\('\.\/ledger-auto\.js'\)/);
  assert.match(strip('loader-v2.js'), /import\('\.\/after-first-screen\.mjs'\)\.then\(m=>m\.startAfterFirstScreen\(window,viewLoader,defer\)\)/);
  // LEDGER-화면에서빼기(2026-11-25): 하루 카드의 '새로 기록된 약속' 줄 재료는 지웠다(자동 기록은 그대로).
  assert.equal(existsSync(new URL('../app/journal-ledger.js', import.meta.url)), false);
  assert.doesNotMatch(strip('journal.js'), /새로 기록된 약속|data-journal-ledger/);
});

test('통화 근거: web2:call:<id> → 통화 열기(삭제했으면 원문 없음), 줄 글', () => {
  assert.deepEqual(web2Source(`web2:call:${U(1)}`), { kind: 'call', id: U(1) });
  assert.deepEqual(web2OpenTarget({ kind: 'call', id: U(1) }, { id: U(1), hidden_at: null }), { view: 'calls', id: U(1) });
  assert.equal(web2OpenTarget({ kind: 'call', id: U(1) }, { id: U(1), hidden_at: '2026-10-25T00:00:00Z' }), null);
  assert.equal(web2OpenTarget({ kind: 'call', id: U(1) }, undefined), null);
  assert.equal(web2SourceLabel({ kind: 'call' }, { title: 'Web2 통화 2026-10-22 14:05 (가 지부)', source_date: '2026-10-22' }), '통화 · 가 지부 · 10/22');
  assert.equal(web2SourceLabel({ kind: 'call' }, { title: 'Web2 통화 2026-10-22 14:05', source_date: '2026-10-22' }), '통화 · 10/22');
  // 개인본·캘린더는 이 PR 범위 밖이라 아직 근거로 읽지 않는다.
  assert.equal(web2Source(`web2:weekly_personal:${U(1)}`), null);
  assert.equal(web2Source(`web2:calendar_ref:${U(1)}`), null);
});

// 2026-12-12 사용자 결정: 통화를 지울 때 원장 안내·[원장에서도 틀림으로]를 없앴다(원장 기록은 그대로 남는다).
test('통화 지우기: 원장 안내·원장 읽기 모듈 없음', () => {
  assert.equal(existsSync(new URL('../app/call-ledger.js', import.meta.url)), false);
  const feed = readFileSync(new URL('../app/call-feed.js', import.meta.url), 'utf8');
  assert.doesNotMatch(feed, /원장에 들어간 기록|원장에서도 틀림으로|data-cf-ledger-retire|ledgerAsk|call-ledger\.js/);
  const model = readFileSync(new URL('../app/ledger-browse-model.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(model, /soleSourceRecords|sourceRetireRequest/);
});

test('통화 메뉴를 열 때 실행 여부: 마지막 호출 뒤 저장된 통화가 있을 때만', () => {
  const rows = [{ created_at: '2026-10-25T01:00:00Z' }, { created_at: '2026-10-24T01:00:00Z' }];
  assert.equal(callsRunDue(rows, 0), true);
  assert.equal(callsRunDue(rows, Date.parse('2026-10-25T01:00:00Z')), false);
  assert.equal(callsRunDue(rows, Date.parse('2026-10-25T00:59:00Z')), true);
  assert.equal(callsRunDue([], 0), false);
  assert.equal(callsRunDue([{ created_at: 'x' }, {}, null], 0), false);
  assert.equal(callsRunDue(null, 0), false);
});

// 요청 #4696 2b: 보낼 줄(app_ledger_task_outbox) → 구글 할 일. 서버·구글을 흉내 낸 한 벌(조건부 고치기까지)로 실제 모듈을 돌린다. 글은 모두 지어낸 것.
const { createTaskSender, decide, sendable, taskNotes, DAILY_MAX, CLAIM_MS } = await import('../app/ledger-task-send.mjs');
const NOW = Date.parse('2026-12-18T12:00:00Z');
function taskWorld({ rows = [], tasks = [], notes = [{ id: U(1), deleted_at: null }], connected = true, table = true } = {}) {
  const w = { rows: rows.map(r => ({ counterparty: '가상회사', due_on: null, quote: '의견서를 보내 주기로 함', status: 'pending', google_list_id: null, google_task_id: null, done_at: null, source_kind: 'work', source_id: U(1), ...r })),
    tasks: structuredClone(tasks), notes: structuredClone(notes), calls: [], createFails: [], epoch: 1, t: NOW };
  const err = (status, message = 'x') => Object.assign(new Error(message), { status });
  w.rt = { session: { epoch: () => w.epoch }, context: { read: () => ({ user: { id: 'u' }, workspace: { id: U(99) } }) },
    async api(path, { method = 'GET', body = null } = {}) {
      const url = new URL(path, BASE), q = url.searchParams, at = url.pathname;
      w.calls.push({ at, method, q: url.search, body });
      await Promise.resolve();
      if (at === '/rest/v1/app_ledger_task_outbox') {
        if (!table) throw err(404);
        const ok = (r, k, v) => v === 'is.null' ? r[k] == null : v.startsWith('eq.') ? String(r[k]) === v.slice(3) : v.startsWith('in.(') ? v.slice(4, -1).split(',').includes(String(r[k])) : v.startsWith('gte.') ? r[k] != null && r[k] >= v.slice(4) : assert.fail(v);
        const hit = w.rows.filter(r => [...q].every(([k, v]) => ['select', 'order', 'limit'].includes(k) || ok(r, k, v)));
        if (method === 'PATCH') for (const r of hit) {
          Object.assign(r, body);
          assert.equal(r.status === 'pending', r.done_at === null, 'DB 검사: 끝난 줄만 끝난 때가 있다');
          assert.ok(!['sent', 'linked'].includes(r.status) || r.google_task_id, 'DB 검사: 보낸 줄은 할 일 번호가 있다');
        }
        return structuredClone(hit.slice(0, Number(q.get('limit') || 1e9)));
      }
      if (at === '/rest/v1/app_notes') {
        const n = w.notes.filter(x => `eq.${x.id}` === q.get('id'));
        if (method === 'PATCH') { n[0].metadata = body.metadata; return structuredClone(n); }
        return structuredClone(n.map(x => ({ updated_at: '2026-12-18T00:00:00Z', metadata: {}, ...x })));
      }
      if (at === '/rest/v1/app_meetings') return [{ id: U(7) }];
      if (at === '/rest/v1/app_suborganization_updates') return [{ organization_id: U(8) }];
      if (at === '/functions/v1/google-tasks') {
        const action = q.get('action');
        if (action === 'overview') return connected ? { connected: true, authorized: true, tasks: structuredClone(w.tasks) } : { connected: false, tasks: [] };
        if (action === 'link') return { ok: true };
        assert.equal(action, 'create');
        const fail = w.createFails.shift();
        if (fail?.status) throw err(fail.status);
        const t = { id: 'task' + (w.tasks.length + 1), title: body.title, notes: body.notes, due: body.due ? body.due + 'T00:00:00.000Z' : null, status: 'needsAction', taskListId: '@default' };
        w.tasks.push(t);
        if (fail?.lost) throw new Error('network');
        return { ok: true, task: t };
      }
      assert.fail(path);
    } };
  w.sender = (extra = {}) => createTaskSender({ rt: w.rt, now: () => w.t, ...extra });
  w.creates = () => w.calls.filter(c => c.q.includes('action=create'));
  return w;
}
const R = (n, over = {}) => ({ id: U(100 + n), title: '가상회사에 의견서 보내기', ...over });

test('보낼 줄 → 할 일 1개: 두 번 불러도·두 탭이 함께 열려도 하나, 상대·적어 둔 말·기한·원래 기록이 이어진다', async () => {
  const w = taskWorld({ rows: [R(1, { due_on: '2026-12-22' })] }), seen = [];
  const a = w.sender({ onSent: o => seen.push(o.created) }), b = w.sender();
  await Promise.all([a.send(), b.send(), a.send()]);
  await a.send(); await b.send();
  assert.equal(w.tasks.length, 1); assert.deepEqual(seen, [1]);
  assert.deepEqual(w.creates()[0].body, { action: 'create', task_id: null, title: '가상회사에 의견서 보내기', notes: '상대: 가상회사\n적어 둔 말: 의견서를 보내 주기로 함', due: '2026-12-22', links: [] });
  assert.equal(w.rows[0].status, 'sent'); assert.equal(w.rows[0].google_task_id, 'task1'); assert.equal(w.rows[0].google_list_id, '@default');
  assert.equal(w.notes[0].metadata.tasks[0].task_id, 'task1', "할 일 창의 '노트에서' 줄");
  const m = taskWorld({ rows: [R(1, { source_kind: 'meeting', source_id: U(7) }), R(2, { title: '자료 주기', source_kind: 'org_update', source_id: U(9) })] });
  await m.sender().send();
  assert.deepEqual(m.creates().map(c => c.body.links), [[{ meeting_id: U(7) }], [{ organization_id: U(8) }]]);
});

test('같은 이름의 열린 할 일 → 잇기만. 이미 끝냈거나 지운 같은 일은 다시 만들지 않고, 기한이 다른 새 회차만 만든다', async () => {
  const open = taskWorld({ rows: [R(1)], tasks: [{ id: 'mine', title: '가상회사에 의견서 보내기!', status: 'needsAction', due: null }] });
  await open.sender().send();
  assert.equal(open.creates().length, 0); assert.deepEqual([open.rows[0].status, open.rows[0].google_task_id], ['linked', 'mine']);
  const done = taskWorld({ rows: [R(1)], tasks: [{ id: 'old', title: '가상회사에 의견서 보내기', status: 'completed', due: '2026-12-15T00:00:00.000Z' }] });
  await done.sender().send(); assert.equal(done.creates().length, 0);
  const before = { status: 'sent', google_task_id: 'gone', google_list_id: '@default', done_at: '2026-12-10T00:00:00.000Z', due_on: '2026-12-11' };
  const deleted = taskWorld({ rows: [R(1, before), R(2, { source_id: U(1) })] });
  await deleted.sender().send(); assert.equal(deleted.creates().length, 0); assert.equal(deleted.rows[1].google_task_id, 'gone');
  const next = taskWorld({ rows: [R(1, before), R(2, { due_on: '2027-01-11' })] });
  await next.sender().send(); assert.equal(next.creates().length, 1);
});

test('통화·캘린더 재료 → 0개, 지운 글에서 나온 줄은 취소', async () => {
  const w = taskWorld({ rows: [R(1, { source_kind: 'call' }), R(2, { source_kind: 'calendar_ref' })] });
  await w.sender().send(); assert.equal(w.creates().length, 0); assert.equal(w.calls.length, 1);
  for (const notes of [[], [{ id: U(1), deleted_at: '2026-12-18T00:00:00Z' }]]) {
    const g = taskWorld({ rows: [R(1)], notes }); await g.sender().send();
    assert.equal(g.creates().length, 0); assert.equal(g.rows[0].status, 'cancelled');
  }
});

test('보내다 닫혀도·답을 못 받아도 다음에 이어지고 둘이 되지 않는다', async () => {
  const lost = taskWorld({ rows: [R(1)] }); lost.createFails.push({ lost: true });
  await lost.sender().send();
  assert.equal(lost.rows[0].status, 'pending'); assert.match(lost.rows[0].google_list_id, /^claim:/);
  await lost.sender().send(); assert.equal(lost.creates().length, 1, '5분 안에는 다시 잡지 않는다');
  lost.t += CLAIM_MS; await lost.sender().send();
  assert.equal(lost.tasks.length, 1); assert.deepEqual([lost.rows[0].status, lost.rows[0].google_task_id], ['linked', 'task1']);
  const no = taskWorld({ rows: [R(1)] }); no.createFails.push({ status: 400 });
  await no.sender().send(); assert.equal(no.rows[0].google_list_id, null, '안 됐다는 답이면 바로 놓는다');
  await no.sender().send(); assert.equal(no.rows[0].status, 'sent');
  const off = taskWorld({ rows: [R(1)], connected: false });
  assert.deepEqual(await off.sender().send(), { failed: true }); assert.deepEqual([off.rows[0].status, off.rows[0].google_list_id], ['pending', null], '구글 연결이 끊겼으면 그대로 기다린다');
  // 만드는 중에 다른 사람으로 로그인이 바뀌면 다음 줄을 만들지 않는다.
  let who = true; const two = taskWorld({ rows: [R(1), R(2, { title: '둘째 일' })] }), api = two.rt.api;
  two.rt.api = async (...a) => { const r = await api(...a); if (String(a[0]).includes('action=create')) who = false; return r; };
  await two.sender({ alive: () => who }).send(); assert.equal(two.tasks.length, 1);
});

test('하루에 만드는 것은 5건까지, 나머지는 다음 날. 표가 아직 없으면 조용히 쉰다', async () => {
  const w = taskWorld({ rows: Array.from({ length: 7 }, (_, i) => R(i, { title: '일 ' + '가나다라마바사'[i] })) });
  const s = w.sender(); await s.send(); await s.send();
  assert.equal(w.creates().length, DAILY_MAX); assert.equal(w.rows.filter(r => r.status === 'pending' && r.google_list_id === null).length, 2);
  w.t += 24 * 3600000; await s.send(); assert.equal(w.creates().length, 7);
  const logs = [], none = taskWorld({ table: false }), n = none.sender({ log: l => logs.push(l) });
  assert.deepEqual(await n.send(), { off: true }); await n.send(); assert.equal(none.calls.length, 1); assert.deepEqual(logs, []);
  n.reset(); await n.send(); assert.equal(none.calls.length, 2);
});

test('할 일 보내기 판단·글 모양: 로그와 저장소에 글을 남기지 않는다', () => {
  assert.equal(decide({ title: 'A 일' }, [], []).act, 'create');
  assert.equal(sendable({ ...R(1), source_kind: 'work', source_id: U(1), google_list_id: `claim:${NOW}:x` }, NOW + 1000), false);
  assert.equal(taskNotes({ counterparty: '', quote: '' }), '');
  const src = readFileSync(new URL('../app/ledger-task-send.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, new RegExp(['local', 'session'].map(x => x + 'Storage').join('|')));
  assert.deepEqual([...src.matchAll(/\blog\(([^)]*)/g)].map(m => m[1].startsWith('`ledger_task_send_failed:')), [true]);
  assert.equal(autoOutcome({ ok: true, data: { run_id: U(9), replaced: 1 } }).changed, true);
});
