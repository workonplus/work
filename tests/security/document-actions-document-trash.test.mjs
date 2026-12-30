// TRASH-자료실자료 ②(요청 #3636, 설계 docs/design/library-document-trash.md 5절 ②): document-actions의 [삭제]는 휴지통으로(deleted_at만), 영구 삭제(purge)는 휴지통 자료만.
// 가짜 PostgREST·Drive만 쓴다(자료·이름 모두 합성).
import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, driveWrites, recordDeletes, DOC } from '../fixtures/document-actions-harness.mjs';

const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const doc = (n, extra = {}) => ({ id: uid(n), workspace_id: 'ws-1', file_id: `file-${n}`, deleted_at: null, ...extra });
const store = (...docs) => Object.fromEntries(docs.map(d => [d.id, d]));
const google = calls => calls.filter(c => /googleapis\.com/.test(c.path));
const docDeletes = calls => recordDeletes(calls).filter(c => c.path.includes('/app_documents'));
const docPatches = calls => calls.filter(c => c.method === 'PATCH' && c.path.includes('/rest/v1/app_documents'));

test('[삭제] 하나: deleted_at만 채우고 Drive도 자료 행도 지우지 않는다. 앞 화면이 사실대로 안내하는 답을 준다', async () => {
  const docsById = store(doc(1));
  const h = harness({ docsById });
  const r = await h.send({ action: 'delete', document_id: uid(1) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { id: uid(1), ok: true, trashed: true, drive_result: 'preserved', drive_preserved: true, reason: 'linked_original' });
  assert.ok(Date.parse(docsById[uid(1)].deleted_at) > 0);
  assert.equal(google(h.calls).length, 0, 'Drive를 부르지 않는다');
  assert.equal(docDeletes(h.calls).length, 0);
  assert.deepEqual(Object.keys(JSON.parse(docPatches(h.calls)[0].body)), ['deleted_at'], '다른 칸은 바꾸지 않는다');
  assert.equal(new URL(docPatches(h.calls)[0].path).searchParams.get('deleted_at'), 'is.null');
  assert.equal(recordDeletes(h.calls).length, 1, '내준 내려받기 열쇠만 지운다');
});

test('[삭제] 다시 눌러도 영구 삭제가 되지 않고, 휴지통에 든 시각도 그대로다', async () => {
  const at = '2026-12-01T00:00:00Z', docsById = store(doc(1, { deleted_at: at }));
  const h = harness({ docsById });
  assert.equal((await h.send({ action: 'delete', document_id: uid(1) })).body.trashed, true);
  assert.equal(docsById[uid(1)].deleted_at, at);
  assert.equal(docPatches(h.calls).length + docDeletes(h.calls).length + google(h.calls).length, 0);
});

test('여럿 [삭제]: 내 것만 휴지통으로, 남의 작업공간·없는 자료는 손대지 않는다', async () => {
  const docsById = store(doc(1), doc(2, { workspace_id: 'ws-other' }), doc(3), doc(4, { deleted_at: '2026-12-01T00:00:00Z' }));
  const h = harness({ docsById });
  const r = await h.send({ action: 'delete-many', document_ids: [1, 2, 3, 4, 5].map(uid) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.results.map(x => [x.ok, x.code ?? null]), [[true, null], [false, 'FORBIDDEN'], [true, null], [true, null], [false, 'NOT_FOUND']]);
  assert.equal(docsById[uid(2)].deleted_at, null);
  assert.equal(docPatches(h.calls).length, 1, '한 번에 표시한다');
  assert.doesNotMatch(docPatches(h.calls)[0].path, new RegExp(uid(2)));
  assert.equal(google(h.calls).length + docDeletes(h.calls).length, 0);
});

test('[삭제]: 주인 작업공간이 없거나 목록이 이상하면 아무것도 쓰지 않는다. 쓰기 결과를 모르면 RESULT_UNKNOWN', async () => {
  const none = harness({ docsById: store(doc(1)), owned: [] });
  // 이슈 #5071: owner 작업공간이 없는 사람은 전체 기능 문에서 먼저 403 feature_off로 닫힌다(전에는 400 FORBIDDEN) — 어느 쪽이든 아무것도 쓰지 않는다.
  assert.equal((await none.send({ action: 'delete', document_id: uid(1) })).status, 403);
  assert.equal(docPatches(none.calls).length, 0);
  for (const bad of [[], 'x', [uid(1), uid(1)], ['../x'], Array.from({ length: 51 }, (_, i) => uid(i + 1))]) {
    const h = harness({ docsById: store(doc(1)) });
    const r = await h.send({ action: 'delete-many', document_ids: bad });
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'INVALID_REQUEST');
    assert.equal(docPatches(h.calls).length, 0);
  }
  const lost = harness({ docsById: store(doc(1)), docPatchStatus: 503 });
  const r = await lost.send({ action: 'delete', document_id: uid(1) });
  assert.equal(r.body.code, 'RESULT_UNKNOWN');
});

test('영구 삭제: 살아 있는 자료는 거절한다(자료·Drive 그대로)', async () => {
  const h = harness({ documents: [{ id: 'doc-1', workspace_id: 'ws-1', file_id: 'file-1', deleted_at: null }] });
  const r = await h.purge();
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'NOT_IN_TRASH');
  assert.equal(driveWrites(h.calls).length + recordDeletes(h.calls).length, 0);
});

test('영구 삭제 사이에 되살리면 멈춘다(Drive 원본 그대로), 행 지우기에도 휴지통 조건이 붙는다', async () => {
  const d = { id: 'doc-1', workspace_id: 'ws-1', file_id: 'file-1' };
  const h = harness({ documents: [d, { ...d, deleted_at: null }] });
  assert.equal((await h.purge()).body.code, 'DOCUMENT_CHANGED');
  assert.equal(driveWrites(h.calls).length + recordDeletes(h.calls).length, 0);
  const ok = harness();
  assert.equal((await ok.purge()).body.drive_result, 'trashed');
  assert.equal(new URL(docDeletes(ok.calls)[0].path).searchParams.get('deleted_at'), 'not.is.null');
});

test('영구 삭제: 같은 파일을 다른 자료(휴지통·이전 파일 포함)나 할 일이 쓰면 Drive 원본은 두고 자료 행만 지운다', async () => {
  for (const [o, reason] of [
    [{ docRefs: [{ id: uid(9) }] }, 'document_reference'],
    [{ docRefs: u => (u.searchParams.has('previous_files') ? [{ id: uid(9) }] : []) }, 'document_reference'],
    [{ taskRefs: [{ drive_file_id: 'file-1' }] }, 'task_reference'],
  ]) {
    const h = harness(o);
    const r = await h.purge();
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.drive_result, r.body.reason], ['preserved', reason]);
    assert.equal(driveWrites(h.calls).length, 0);
    assert.equal(docDeletes(h.calls).length, 1);
    for (const c of h.calls.filter(c => c.path.includes('id=neq.'))) assert.doesNotMatch(c.path, /deleted_at/, '휴지통 자료도 센다');
  }
  // 확인하지 못하면(자료 읽기 실패 · 할 일 첨부 함수가 아직 없음·거절됨 · 답 모양이 다름) 아무것도 지우지 않는다.
  for (const o of [{ docRefStatus: 503 }, { taskRefsStatus: 404 }, { taskRefsStatus: 403 }, { taskRefs: {} }, { taskRefs: [{ drive_file_id: 'other' }] }]) {
    const unknown = harness(o);
    assert.equal((await unknown.purge()).body.code, 'REFERENCE_UNKNOWN', JSON.stringify(o));
    assert.equal(driveWrites(unknown.calls).length + recordDeletes(unknown.calls).length, 0);
  }
});

test('영구 삭제: 할 일 첨부는 좁은 함수로 그 작업공간·그 파일만 묻는다(표를 서버 키로 읽지 않는다)', async () => {
  const h = harness();
  assert.equal((await h.purge()).body.drive_result, 'trashed');
  const asked = h.calls.filter(c => c.path.includes('app_task_attachment')).map(c => new URL(c.path));
  assert.deepEqual(asked.map(u => u.pathname), ['/rest/v1/rpc/app_task_attachment_refs']);
  assert.deepEqual([...asked[0].searchParams], [['p_workspace', 'ws-1'], ['p_file_ids', '{"file-1"}']]);
});

test('영구 삭제: 남의 작업공간 자료는 거절한다', async () => {
  const h = harness({ documents: [{ id: 'doc-1', workspace_id: 'ws-other', file_id: 'file-1' }] });
  assert.equal((await h.purge({ document_ids: [DOC] })).body.code, 'FORBIDDEN');
  assert.equal(driveWrites(h.calls).length + recordDeletes(h.calls).length, 0);
});
