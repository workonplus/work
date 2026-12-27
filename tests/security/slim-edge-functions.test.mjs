// 이용자 기능 줄이기(이슈 #5071, docs/design/slim-users.md 3-2): document-actions의 전체 기능 문을 실제 처리기로 본다(지어낸 Auth·DB·Drive, 자료는 모두 가짜).
// 줄인 작업공간: 한글 편집·드라이브 파일 등록·업무 자료 줄의 이름 바꾸기/휴지통/영구 삭제는 쓰기 전에 403 feature_off,
// 남기는 기록에 붙은 줄(사업 보고·사업·조직에 이어짐, 노트가 가리킴)과 노트·할 일 첨부, 보기 동작은 그대로. 운영자(full_app)는 전과 같다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../fixtures/document-actions-harness.mjs';

const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const doc = (n, extra = {}) => ({ id: uid(n), workspace_id: 'ws-1', file_id: `file-${n}`, meeting_id: null, project_id: null, organization_id: null, deleted_at: null, ...extra });
const byId = docs => Object.fromEntries(docs.map(d => [d.id, d]));
const writes = calls => calls.filter(c => c.method !== 'GET' && !c.path.includes('/auth/v1/') && !c.path.includes('/rpc/app_workspace_is_full'));
const refused = r => { assert.equal(r.status, 403); assert.deepEqual(r.body, { error: '이 계정에서는 쓰지 않는 기능이에요.', code: 'feature_off' }); };

test('줄인 작업공간: full 동작과 표에 없는 동작은 아무것도 쓰기 전에 403 feature_off', async () => {
  for (const full of [false, 0, 'true', { message: 'x' }]) {
    for (const body of [{ action: 'hwp-open', document_id: uid(1) }, { action: 'register-drive-file', drive_file_id: 'file-9' }, { action: 'some-new-action' }, { action: '' }, {}]) {
      const h = harness({ full, docsById: byId([doc(1)]) });
      refused(await h.send(body));
      assert.deepEqual(writes(h.calls), [], JSON.stringify(body));
      assert.equal(h.calls.some(c => c.path.includes('googleapis.com')), false, 'Drive에 닿지 않는다');
    }
  }
});

test('줄인 작업공간: 업무 자료 줄(이어진 곳 없음)의 휴지통·영구 삭제·이름 바꾸기는 403, 하나라도 섞이면 묶음 전체 거절', async () => {
  const plain = doc(1), meeting = doc(2, { meeting_id: uid(90) });
  for (const body of [
    { action: 'delete', document_id: plain.id },
    { action: 'delete-many', document_ids: [plain.id] },
    { action: 'delete-many', document_ids: [meeting.id, plain.id] },
    { action: 'purge', document_ids: [plain.id] },
    { action: 'rename-file', target: 'document', id: plain.id, drive_file_id: plain.file_id, base: '새 이름' },
    { action: 'delete-many', document_ids: [uid(77)] },                 // 없는 자료
    { action: 'delete-many', document_ids: 'not-a-list' },
    { action: 'rename-file', target: 'elsewhere', id: plain.id, drive_file_id: plain.file_id, base: 'x' },
  ]) {
    const h = harness({ full: false, docsById: byId([plain, meeting]), fileIds: ['file-1', 'file-2'] });
    refused(await h.send(body));
    assert.deepEqual(writes(h.calls), [], JSON.stringify(body));
    assert.equal(plain.deleted_at, null); assert.equal(meeting.deleted_at, null);
  }
  // 남의 작업공간 자료는 '남기는 줄'로 쳐 주지 않는다.
  const other = doc(3, { workspace_id: 'ws-other', meeting_id: uid(91) });
  const h = harness({ full: false, docsById: byId([other]) });
  refused(await h.send({ action: 'delete', document_id: other.id })); assert.equal(other.deleted_at, null);
});

test('줄인 작업공간: 남기는 기록에 붙은 줄(사업 보고·사업·조직·노트가 가리킴)의 휴지통은 그대로 된다', async () => {
  for (const extra of [{ meeting_id: uid(90) }, { project_id: uid(91) }, { organization_id: uid(92) }]) {
    const d = doc(1, extra), h = harness({ full: false, docsById: byId([d]) });
    const r = await h.send({ action: 'delete', document_id: d.id });
    assert.equal(r.status, 200, JSON.stringify(extra)); assert.equal(r.body.trashed, true); assert.ok(d.deleted_at);
  }
  // 노트가 그 파일을 가리키는 자료(노트 첨부를 자료로 보낸 것).
  const d = doc(1), h = harness({ full: false, docsById: byId([d]), notes: { 'ws-1': [{ id: uid(50), workspace_id: 'ws-1', attachments: [{ drive_file_id: 'file-1' }] }] } });
  const r = await h.send({ action: 'delete-many', document_ids: [d.id] });
  assert.equal(r.status, 200); assert.deepEqual(r.body.results.map(x => x.ok), [true]); assert.ok(d.deleted_at);
  const asked = h.calls.filter(c => c.path.includes('/rest/v1/app_notes') && c.path.includes('attachments=cs.'));
  assert.equal(asked.length, 1); assert.match(decodeURIComponent(asked[0].path), /workspace_id=eq\.ws-1&attachments=cs\.\[\{"drive_file_id":"file-1"\}\]/);
});

test('줄인 작업공간: keep 동작(노트·할 일 첨부 다루기, 보기)은 문에서 막히지 않고 판정도 읽지 않는다', async () => {
  for (const body of [
    { action: 'trash-file', target: 'note', id: uid(50), drive_file_id: 'file-1' },
    { action: 'restore-file', target: 'note', id: uid(50), drive_file_id: 'file-1' },
    { action: 'register-basket-attachment', note_id: uid(50), drive_file_id: 'file-1' },
    { action: 'link-event-photo' }, { action: 'dev-inbox' }, { action: 'dev-made' },
  ]) {
    const h = harness({ full: false });
    const r = await h.send(body);
    assert.notEqual(r.body?.code, 'feature_off', JSON.stringify(body));
    assert.equal(h.calls.some(c => c.path.includes('/rpc/app_workspace_is_full')), false, 'keep은 허용 표를 읽지 않는다');
  }
  // 노트·할 일 첨부의 이름 바꾸기는 split의 남기는 쪽(판정은 읽지만 자료 줄은 읽지 않고 지나간다).
  for (const target of ['note', 'task']) {
    const h = harness({ full: false });
    const r = await h.send({ action: 'rename-file', target, id: target === 'note' ? uid(50) : 'task-1', drive_file_id: 'file-1', base: '새 이름' });
    assert.notEqual(r.body?.code, 'feature_off', target);
  }
});

test('전체 기능 작업공간(운영자): 업무 자료 줄의 휴지통도 전과 같이 되고, 문은 자료 줄·노트를 따로 읽지 않는다', async () => {
  const d = doc(1), h = harness({ docsById: byId([d]) });
  const r = await h.send({ action: 'delete-many', document_ids: [d.id] });
  assert.equal(r.status, 200); assert.deepEqual(r.body.results.map(x => x.ok), [true]); assert.ok(d.deleted_at);
  assert.equal(h.calls.filter(c => c.path.includes('/rest/v1/app_notes')).length, 0);
  assert.equal(h.calls.filter(c => c.path.includes('select=id,workspace_id,file_id,meeting_id')).length, 0);
});
