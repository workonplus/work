// TRASH-자료실자료 ④(요청 #3636): 휴지통에 든 지 30일이 지난 업무 자료의 자동 영구 삭제 — 대상 고르기·작업공간 경계·Drive 연결 없음·한도, drive-summary 동작(크론 비밀값만), 공용 영구 삭제 길, 스크립트·예약.
// 가짜 PostgREST·Drive만 쓴다. 자료·작업공간 모두 합성.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runDocumentTrashPurge, DOCUMENT_TRASH_PURGE } from '../../supabase/functions/drive-summary/document-trash-purge.mjs';
import { createDocumentPurger } from '../../supabase/functions/drive-summary/document-purger.ts';
import { createHandler } from '../../supabase/functions/drive-summary/core.mjs';
import { runPurge, PurgeFailure, KEYS, PURGE_URL } from '../../scripts/ops/document-trash-purge.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const NOW = new Date('2026-12-31T18:47:00Z'), ago = d => new Date(NOW.getTime() - d * 86400000).toISOString();
const WS = n => `1111111${n}-1111-4111-8111-111111111111`, id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const doc = (n, ws, days, extra = {}) => ({ id: id(n), workspace_id: WS(ws), file_id: 'file-' + n, classification_note: null, deleted_at: days === null ? null : ago(days), ...extra });

// 자료 표 하나를 흉내 낸다(deleted_at 거르기·순서·쪽).
function table(docs, owners = { 1: ['owner-1'], 2: ['owner-2'] }) {
  return { get: async path => {
    const u = new URL('https://x/' + path), q = u.searchParams;
    if (u.pathname === '/app_workspace_members') return (owners[q.get('workspace_id').slice(10, 11)] || []).map(user_id => ({ user_id }));
    const cut = q.get('deleted_at').replace(/^lt\./, ''), from = Number(q.get('offset'));
    return docs.filter(d => d.deleted_at && d.deleted_at < cut).sort((a, b) => a.deleted_at < b.deleted_at ? -1 : 1).slice(from, from + Number(q.get('limit'))).map(({ id, workspace_id, file_id }) => ({ id, workspace_id, file_id }));
  } };
}
const run = (db, purge, o = {}) => runDocumentTrashPurge({ db, purge, now: () => NOW, ...o });

test('30일이 지난 휴지통 자료만, 그 작업공간의 주인으로 지운다(살아 있는 자료·29일 자료는 그대로)', async () => {
  const calls = [];
  const r = await run(table([doc(1, 1, 31), doc(2, 1, 29), doc(3, 1, null), doc(4, 2, 40, { file_id: null })]), async i => { calls.push(i); return { drive_result: i.documentId === id(1) ? 'trashed' : 'no_file', drive_preserved: false }; });
  assert.deepEqual(calls.map(c => [c.documentId, c.workspaceId, c.userId]).sort(), [[id(1), WS(1), 'owner-1'], [id(4), WS(2), 'owner-2']]);
  assert.ok(calls.every(c => c.trashedBefore === ago(30)), '지우기 직전에 같은 시각으로 다시 본다');
  assert.deepEqual([r.due, r.workspaces, r.purged, r.drive_trashed, r.deferred], [2, 2, 2, 1, 0]);
  assert.doesNotMatch(JSON.stringify(r), /file-|owner-|1111|0000-4000/, '개수만');
});

test('시험 실행은 세기만 한다', async () => {
  const r = await run(table([doc(1, 1, 31)]), async () => { throw new Error('must not purge'); }, { dryRun: true });
  assert.deepEqual([r.dry_run, r.due, r.purged], [true, 1, 0]);
});

test('주인을 정할 수 없는 작업공간은 건너뛴다', async () => {
  const seen = [];
  const r = await run(table([doc(1, 1, 31), doc(2, 2, 31)], { 1: [], 2: ['a', 'b'] }), async i => { seen.push(i); });
  assert.deepEqual(seen, []); assert.equal(r.no_owner, 2);
});

test('Drive 연결이 끊긴 작업공간은 파일 달린 자료만 남기고, 다른 작업공간은 그대로 비운다', async () => {
  const docs = [...Array.from({ length: 30 }, (_, i) => doc(i + 1, 1, 60)), doc(40, 1, 35, { file_id: null }), doc(50, 2, 31)], tried = [];
  const r = await run(table(docs), async i => { tried.push(i.documentId); if (i.workspaceId === WS(1) && i.documentId !== id(40)) throw Object.assign(new Error('x'), { driveAuth: true }); return { drive_result: 'trashed' }; }, { limits: { ...DOCUMENT_TRASH_PURGE, parallel: 1 } });
  assert.deepEqual([r.purged, r.drive_unavailable, r.deferred], [2, 30, 0]);
  assert.ok(tried.length <= 4, '끊긴 작업공간에 거듭 부르지 않는다');
});

test('하룻밤 한도: 작업공간을 돌아가며 집어 한 사람이 다른 사람 차례를 막지 않는다, 나머지는 다음 날', async () => {
  const docs = [...Array.from({ length: 10 }, (_, i) => doc(i + 1, 1, 90)), doc(50, 2, 31)], seen = [];
  const r = await run(table(docs), async i => { seen.push(i.workspaceId); return {}; }, { limits: { ...DOCUMENT_TRASH_PURGE, maxPerRun: 4, parallel: 1 } });
  assert.equal(r.purged, 4); assert.equal(r.deferred, 7); assert.ok(seen.includes(WS(2)));
});

test('그사이 되살린 자료는 실패가 아니라 바뀜으로 세고, 알 수 없는 실패는 다음 날 다시', async () => {
  const r = await run(table([doc(1, 1, 31), doc(2, 1, 32)]), async i => { throw Object.assign(new Error('x'), { code: i.documentId === id(1) ? 'NOT_IN_TRASH' : 'RESULT_UNKNOWN' }); });
  assert.deepEqual([r.changed, r.failed, r.purged], [1, 1, 0]);
  await assert.rejects(run({ get: async () => null }, async () => {}), /DB_READ_FAILED/);
});

// 공용 영구 삭제 길을 실제 코드로(자료 표·Drive는 가짜).
function world({ row, connected = true, taskRefs = [], taskRefsStatus = 200 }) {
  const calls = [];
  const fetchMock = async (url, init = {}) => {
    const u = new URL(String(url)), method = init.method || 'GET', t = u.pathname.split('/').at(-1);
    calls.push(`${method} ${u.host === 'sb.example' ? t : u.pathname}`);
    const ranged = rows => Response.json(rows, { headers: { 'Content-Range': rows.length ? `0-${rows.length - 1}/${rows.length}` : '*/0' } });
    if (t === 'app_documents') {
      if (method === 'DELETE') { assert.equal(u.searchParams.get('deleted_at'), 'not.is.null'); return Response.json([{ id: row.id }]); }
      return Response.json(u.searchParams.get('id')?.startsWith('eq.') ? [row] : []);
    }
    // 운영과 같이: 할 일 첨부 표는 서버 키에 권한이 없고(20261022003000), 좁은 함수(20270131003000)로만 답한다.
    if (t === 'app_task_attachments') return Response.json({ code: '42501' }, { status: 403 });
    if (t === 'app_task_attachment_refs') return Response.json(taskRefsStatus === 200 ? taskRefs : { code: 'PGRST202' }, { status: taskRefsStatus });
    if (t === 'app_workspace_members') return ranged([{ workspace_id: row.workspace_id, role: 'owner' }]);
    if (t === 'app_drive_connections') return Response.json(connected ? [{ workspace_id: row.workspace_id, google_refresh_token: 'r' }] : []);
    if (t === 'public_policy_drive_config') return Response.json([{ google_client_id: 'c', google_client_secret: 's' }]);
    if (u.host === 'oauth2.googleapis.com') return Response.json({ access_token: 'drive' });
    if (u.host === 'sb.example') return method === 'DELETE' ? new Response(null, { status: 204 }) : ranged([]);
    if (u.pathname === '/drive/v3/files') return Response.json({ files: [] });
    if (method === 'PATCH') { assert.deepEqual(JSON.parse(init.body), { trashed: true }); return Response.json({ trashed: true }); }
    return Response.json({ id: row.file_id, trashed: false, parents: ['library'], ownedByMe: true });
  };
  return { calls, purge: createDocumentPurger({ url: 'https://sb.example', key: 'service', fetch: fetchMock }) };
}
const input = (row, o = {}) => ({ userId: 'owner-1', workspaceId: row.workspace_id, documentId: row.id, trashedBefore: ago(30), ...o });

test('공용 길: Drive 원본을 휴지통으로 보낸 뒤 자료 행을 지운다. 되살렸다 다시 지운 자료(30일 안)는 남긴다', async () => {
  const w = world({ row: doc(1, 1, 31) });
  assert.equal((await w.purge(input(doc(1, 1, 31)))).drive_result, 'trashed');
  assert.ok(w.calls.findIndex(c => c.startsWith('PATCH /drive')) < w.calls.indexOf('DELETE app_documents'));
  const again = world({ row: doc(1, 1, 2) });
  await assert.rejects(again.purge(input(doc(1, 1, 2))), e => e.code === 'NOT_IN_TRASH');
  assert.ok(!again.calls.some(c => /PATCH|DELETE/.test(c)));
});

test('공용 길: 할 일 첨부로 쓰는 파일이면 Drive 원본은 두고 자료 행만 지운다. 물을 함수가 없거나 거절되면 아무것도 지우지 않는다', async () => {
  const used = world({ row: doc(1, 1, 31), taskRefs: [{ drive_file_id: 'file-1' }] }), r = await used.purge(input(doc(1, 1, 31)));
  assert.deepEqual([r.drive_result, r.reason], ['preserved', 'task_reference']);
  assert.ok(!used.calls.some(c => /^PATCH/.test(c)) && used.calls.includes('DELETE app_documents'));
  for (const taskRefsStatus of [404, 403, 500]) {
    const w = world({ row: doc(1, 1, 31), taskRefsStatus });
    await assert.rejects(w.purge(input(doc(1, 1, 31))), e => e.code === 'REFERENCE_UNKNOWN');
    assert.ok(!w.calls.some(c => /PATCH|DELETE/.test(c)));
  }
});

test('공용 길: Drive 연결이 없으면 driveAuth로 알리고 아무것도 지우지 않는다', async () => {
  const w = world({ row: doc(1, 1, 31), connected: false });
  await assert.rejects(w.purge(input(doc(1, 1, 31))), e => e.driveAuth === true);
  assert.ok(!w.calls.some(c => /PATCH|DELETE/.test(c)));
});

const env = { SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'service', DRIVE_SUMMARY_CRON_SECRET: 's'.repeat(40) };
function handler({ docs = [doc(1, 1, 31)], purge = async () => ({ drive_result: 'trashed' }), ...o } = {}) {
  const purged = [];
  const fetcher = async url => {
    const u = new URL(String(url));
    if (u.pathname === '/rest/v1/app_workspaces') return Response.json([{ id: WS(1) }]);
    if (/app_documents|app_workspace_members/.test(u.pathname)) return Response.json(await table(docs).get(u.pathname.split('/').at(-1) + u.search));
    throw new Error('unexpected ' + u.pathname);
  };
  const h = createHandler({ env, fetcher, now: () => NOW, purgeDocument: async i => { purged.push(i.documentId); return purge(i); }, ...o });
  return { purged, call: (headers, q = '') => h(new Request('https://sb.example/functions/v1/drive-summary?action=document_trash_purge' + q, { method: 'POST', headers })) };
}
const cron = { 'x-drive-summary-cron-secret': env.DRIVE_SUMMARY_CRON_SECRET };

test('drive-summary document_trash_purge: 크론 비밀값만 받는다(없음·틀림·로그인 거절)', async () => {
  for (const headers of [{}, { 'x-drive-summary-cron-secret': 'wrong' }, { Authorization: 'Bearer user' }, { 'x-collector-heartbeat-secret': 'c' }]) {
    const h = handler(), r = await h.call(headers);
    assert.equal(r.status, 401, JSON.stringify(headers)); assert.deepEqual(h.purged, []);
  }
});

test('drive-summary document_trash_purge: 실제 실행은 개수로 답하고, dry_run=1은 지우지 않으며, 이상한 값은 거절', async () => {
  const h = handler(), r = await h.call(cron), body = await r.json();
  assert.equal(r.status, 200); assert.deepEqual(h.purged, [id(1)]);
  assert.deepEqual([body.ok, body.dry_run, body.purged], [true, false, 1]);
  for (const k of KEYS) assert.ok(Number.isInteger(body[k]), k);
  const dry = handler(); assert.equal((await (await dry.call(cron, '&dry_run=1')).json()).due, 1); assert.deepEqual(dry.purged, []);
  assert.equal((await handler().call(cron, '&dry_run=yes')).status, 400);
  assert.equal((await (await handler({ purgeDocument: null }).call(cron)).json()).error, 'SERVER_CONFIG_MISSING');
});

test('스크립트: 개수만 읽고, 옛 판 함수의 답이면 실패로 알린다. 5xx만 한 번 다시', async () => {
  const good = { ok: true, dry_run: false, ...Object.fromEntries(KEYS.map(k => [k, 0])) };
  const urls = [];
  assert.equal((await runPurge({ secret: 's', fetcher: async u => { urls.push(u); return Response.json(good); } })).purged, 0);
  assert.deepEqual(urls, [PURGE_URL]);
  await assert.rejects(runPurge({ secret: 's', fetcher: async () => Response.json({ ok: true, documents: {} }) }), /이 기능 전 판/);
  await assert.rejects(runPurge({ secret: '' }), PurgeFailure);
  let n = 0;
  await runPurge({ secret: 's', sleep: async () => {}, fetcher: async () => (n++ ? Response.json(good) : Response.json({ ok: false, error: 'DB_READ_FAILED' }, { status: 502 })) });
  assert.equal(n, 2);
  n = 0;
  await assert.rejects(runPurge({ secret: 's', sleep: async () => {}, fetcher: async () => { n++; return Response.json({}, { status: 401 }); } }), /비밀값 불일치/);
  assert.equal(n, 1);
});

test('예약: 이전 파일 정리와 같은 매일 예약 안의 따로 도는 일이고, 켜는 변수 없이 돈다. 비밀값은 환경변수로만', () => {
  const y = read('../../.github/workflows/library-prev-prune.yml'), job = y.slice(y.indexOf('\n  document-trash:'));
  assert.match(job, /^\n  document-trash:\n    if: github\.repository == 'workonplus\/work' && github\.ref == 'refs\/heads\/main'\n/);
  assert.doesNotMatch(job, /needs:|vars\./);
  assert.match(job, /DRIVE_SUMMARY_CRON_SECRET: \$\{\{ secrets\.DRIVE_SUMMARY_CRON_SECRET \}\}/);
  assert.match(job, /run: node scripts\/ops\/document-trash-purge\.mjs/);
  assert.match(y, /permissions:\n  contents: read\n/);
  assert.equal(DOCUMENT_TRASH_PURGE.days, 30);
});
