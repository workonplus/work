// AGREEMENT ②: document-actions action=agreement-split의 흐름(supabase/functions/document-actions/agreement-run.mjs). 가짜 DB·가짜 파일만 쓴다.
// 지키는 것: DB는 내 로그인 열쇠 길(userDb)만, 안 보이는 줄(남의 것·기능 꺼짐)은 AGREEMENT_NOT_FOUND, 글자 없는 PDF·사진은 scan(OCR 안 함·조항 0),
// 잠긴 파일 locked, 다시 해도 같은 실패만 error, 잠깐 못 읽은 것은 아무것도 적지 않음, HWP는 끝까지 이어 읽기, 사람이 고친 줄은 AGREEMENT_EDITED, 답에 글 없음, AI·바깥 호출 없음(정적).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agreementSplit, readAgreementText, AgreementError, SCAN_MIN_CHARS } from '../supabase/functions/document-actions/agreement-run.mjs';
import { SPLIT_RULE } from '../supabase/functions/_shared/agreement-split.mjs';

const LINK = '31000000-0000-4000-8000-000000000001', DOC = '32000000-0000-4000-8000-000000000001', WS = '33000000-0000-4000-8000-000000000001';
const TEXT = '제1조(목적) 이 협약은 가상지부와 가상공사가 맺는다.\n제2조(휴일근로수당) 휴일에 일하면 수당을 준다.\n제4조(정년) 정년은 만 60세로 한다.';
function world({ link = true, doc = { file_name: '가상지부_2025_단체협약.hwp', mime_type: 'application/x-hwp' }, extract, pdf = '', rpcStatus = 0 } = {}) {
  const calls = [];
  const deps = {
    userDb: async (path, opts = {}) => {
      calls.push({ path, opts });
      if (path.startsWith('app_bargaining_case_files?')) return link ? [{ id: LINK, workspace_id: WS, document_id: DOC }] : [];
      if (path.startsWith('app_documents?')) return doc ? [{ id: DOC, file_id: 'drive-file-1', file_size: 1000, ...doc }] : [];
      if (path === 'rpc/app_bargaining_clauses_replace') { if (rpcStatus) throw Object.assign(new Error('DB 요청 실패'), { status: rpcStatus }); return { ok: true }; }
      throw new Error('unexpected path ' + path);
    },
    extractFor: (ws) => { calls.push({ reader: ws }); return {
      extract: extract || (async () => ({ text: TEXT, source: 'content', reason: 'ok', cut: false, next: null })),
      pdfBytes: async () => ({ bytes: new Uint8Array([1]), reason: 'ok' }),
    }; },
    pdfText: async () => pdf,
  };
  const saved = () => calls.find((c) => c.path === 'rpc/app_bargaining_clauses_replace')?.opts.body;
  return { deps, calls, saved };
}

test('hwp with text: split and saved through the caller key; the answer carries counts only', async () => {
  const w = world();
  const r = await agreementSplit({ case_file_id: LINK }, w.deps);
  assert.deepEqual(r, { ok: true, state: 'ready', reason: 'ok', clauses: 3, articles: 3, doubts: 1, unsplit: false, cut: false });
  assert.doesNotMatch(JSON.stringify(r), /가상지부|수당/);
  const body = w.saved();
  assert.equal(body.p_case_file_id, LINK); assert.equal(body.p_state, 'ready'); assert.equal(body.p_rule, SPLIT_RULE); assert.equal(body.p_force, false);
  assert.deepEqual(body.p_pieces.map((p) => p.article_no), ['1', '2', '4']); assert.equal(body.p_pieces[2].flag, 'doubt');
  assert.match(w.calls[0].path, /^app_bargaining_case_files\?id=eq\.31000000-.*file_kind=eq\.agreement/);
  assert.match(w.calls[1].path, /workspace_id=eq\.33000000-.*deleted_at=is\.null/);
  assert.deepEqual(w.calls.find((c) => c.reader), { reader: WS }); // Drive 열쇠는 줄의 작업공간 것만
});

test('rows the caller cannot see (other workspace, feature off, not an agreement, trashed file) are not found; nothing is read or saved', async () => {
  for (const o of [{ link: false }, { doc: null }]) {
    const w = world(o);
    await assert.rejects(agreementSplit({ case_file_id: LINK }, w.deps), (e) => e instanceof AgreementError && e.code === 'AGREEMENT_NOT_FOUND' && e.status === 404);
    assert.equal(w.saved(), undefined); assert.equal(w.calls.some((c) => c.reader), false);
  }
  const denied = world(); denied.deps.userDb = async () => { throw Object.assign(new Error('x'), { status: 403 }); };
  await assert.rejects(agreementSplit({ case_file_id: LINK }, denied.deps), /AGREEMENT_NOT_FOUND/);
  for (const bad of [{}, { case_file_id: 'x' }, { case_file_id: LINK, force: 'yes' }, null])
    await assert.rejects(agreementSplit(bad, world().deps), /INVALID_REQUEST/);
});

test('pdf: text layer only; no text means scan with zero clauses (no OCR path is called)', async () => {
  let extractCalled = 0;
  const pdfDoc = { file_name: '가상지부_2019_단체협약.pdf', mime_type: 'application/pdf' };
  const scan = world({ doc: pdfDoc, pdf: '  \n ', extract: async () => { extractCalled += 1; return { text: 'OCR 글', source: 'content', reason: 'ok' }; } });
  const r = await agreementSplit({ case_file_id: LINK }, scan.deps);
  assert.equal(r.state, 'scan'); assert.equal(r.clauses, 0); assert.equal(r.reason, 'no_text_layer');
  assert.deepEqual(scan.saved().p_pieces, []); assert.equal(scan.saved().p_state, 'scan'); assert.equal(extractCalled, 0);
  const few = world({ doc: pdfDoc, pdf: '가'.repeat(SCAN_MIN_CHARS - 1) });
  assert.equal((await agreementSplit({ case_file_id: LINK }, few.deps)).state, 'scan');
  const text = world({ doc: pdfDoc, pdf: TEXT });
  const ok = await agreementSplit({ case_file_id: LINK }, text.deps);
  assert.equal(ok.state, 'ready'); assert.equal(ok.clauses, 3);
  const photo = world({ doc: { file_name: '합의서 사진.jpg', mime_type: 'image/jpeg' }, extract: async () => { extractCalled += 1; return { text: TEXT, source: 'content', reason: 'ok' }; } });
  assert.equal((await agreementSplit({ case_file_id: LINK }, photo.deps)).state, 'scan'); assert.equal(extractCalled, 0);
});

test('locked, failed, preview-only and empty files are recorded as such with zero clauses', async () => {
  const none = (reason) => async () => ({ text: '', source: 'none', reason, cut: false });
  for (const [extract, state] of [[none('locked'), 'locked'], [none('unsupported'), 'error'], [none('too_large'), 'error'], [none('empty'), 'error'],
    [async () => ({ text: '앞부분만', source: 'content', reason: 'ok', partial: 'preview', next: null }), 'error']]) {
    const w = world({ extract });
    const r = await agreementSplit({ case_file_id: LINK }, w.deps);
    assert.equal(r.state, state); assert.equal(r.clauses, 0); assert.equal(w.saved().p_state, state); assert.deepEqual(w.saved().p_pieces, []);
  }
  const noDrive = world({ extract: async () => { throw Object.assign(new Error('x'), { code: 'DRIVE_NOT_CONNECTED' }); } });
  await assert.rejects(agreementSplit({ case_file_id: LINK }, noDrive.deps), /DRIVE_NOT_CONNECTED/);
  assert.equal(noDrive.saved(), undefined);
});

test('hwp is read to the end across parts; a document with no articles is kept whole and marked', async () => {
  const parts = ['제1조(목적) 가.\n', '제2조(정의) 나.\n', '제3조(휴가) 다.'];
  const seen = [];
  const r = await readAgreementText({ fileId: 'f', name: 'a.hwp', mime: '', size: 1 }, {
    extract: async (_f, o) => { seen.push(o.from); const i = o.from ? o.from.sec : 0; return { text: parts[i], source: 'content', reason: 'ok', next: i < 2 ? { sec: i + 1, para: 0 } : null }; },
  });
  assert.equal(r.state, 'ready'); assert.equal(r.text, parts.join('')); assert.deepEqual(seen, [null, { sec: 1, para: 0 }, { sec: 2, para: 0 }]);
  const w = world({ extract: async () => ({ text: '조 번호 없이 문단만 있는 가상 합의문.', source: 'content', reason: 'ok', next: null }) });
  const whole = await agreementSplit({ case_file_id: LINK }, w.deps);
  assert.equal(whole.state, 'ready'); assert.equal(whole.unsplit, true); assert.equal(whole.clauses, 1); assert.equal(w.saved().p_pieces[0].flag, 'unsplit');
});

test('a read that failed for the moment writes nothing, so clauses already there stay (also with force)', async () => {
  const none = (reason) => async () => ({ text: '', source: 'none', reason, cut: false });
  const pdf = { file_name: '가상지부_2019_단체협약.pdf', mime_type: 'application/pdf' };
  const cut = world({ doc: pdf });
  cut.deps.extractFor = () => ({ extract: none('read_failed'), pdfBytes: async () => ({ bytes: null, reason: 'read_failed' }) });
  let turn = 0; // 긴 HWP를 읽다가 둘째 몫에서 끊김
  const half = world({ extract: async () => (turn++ ? { text: '', source: 'none', reason: 'read_failed' } : { text: TEXT, source: 'content', reason: 'ok', next: { sec: 1, para: 0 } }) });
  for (const w of [world({ extract: none('read_failed') }), world({ extract: async () => { throw new Error('boom'); } }), cut, half]) {
    await assert.rejects(agreementSplit({ case_file_id: LINK, force: true }, w.deps), (e) => e instanceof AgreementError && e.code === 'AGREEMENT_READ_FAILED' && e.status === 503);
    assert.equal(w.saved(), undefined);
  }
  // 글이 없는 결과를 저장 함수가 거절하면(있던 조항이 있음) 고친 줄 때문이 아니라 '그대로 둠'으로 답한다.
  await assert.rejects(agreementSplit({ case_file_id: LINK, force: true }, world({ extract: none('locked'), rpcStatus: 409 }).deps), (e) => e.code === 'AGREEMENT_KEPT' && e.status === 409);
});

test('edited rows: refused unless force; save failures are reported, not swallowed', async () => {
  await assert.rejects(agreementSplit({ case_file_id: LINK }, world({ rpcStatus: 409 }).deps), (e) => e.code === 'AGREEMENT_EDITED' && e.status === 409);
  await assert.rejects(agreementSplit({ case_file_id: LINK }, world({ rpcStatus: 404 }).deps), /AGREEMENT_NOT_FOUND/);
  await assert.rejects(agreementSplit({ case_file_id: LINK }, world({ rpcStatus: 500 }).deps), /AGREEMENT_SAVE_FAILED/);
  const w = world();
  await agreementSplit({ case_file_id: LINK, force: true }, w.deps);
  assert.equal(w.saved().p_force, true);
});

test('static: no AI, no server key, no outside address; index wires the action through the caller key', () => {
  const run = readFileSync(new URL('../supabase/functions/document-actions/agreement-run.mjs', import.meta.url), 'utf8');
  const split = readFileSync(new URL('../supabase/functions/_shared/agreement-split.mjs', import.meta.url), 'utf8');
  for (const src of [run, split]) {
    const code = src.replace(/\/\/[^\n]*/g, '');
    assert.doesNotMatch(code, /openai|anthropic|fetch\(|https?:\/\/|SERVICE_ROLE|Deno\.env|console\.log/i);
  }
  const index = readFileSync(new URL('../supabase/functions/document-actions/index.ts', import.meta.url), 'utf8');
  const at = index.indexOf("if (action === 'agreement-split')"), block = index.slice(at, index.indexOf('// BRIEF-브리핑룸', at));
  assert.ok(at > index.indexOf('const user = await getUser(req);'));
  assert.match(block, /agreementSplit\(body, \{ userDb: userDbFor\(token\), extractFor: \(workspaceId: string\) => textReader\(user\.id, workspaceId\), pdfText \}\)/);
  assert.doesNotMatch(block, /\bdb\(|SERVICE/);
});
