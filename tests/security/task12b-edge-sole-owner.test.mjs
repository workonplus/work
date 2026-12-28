import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (name) => fs.readFileSync(
  new URL(`../../supabase/functions/${name}/index.ts`, import.meta.url),
  'utf8',
);

const functionBody = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.notEqual(from, -1, `${start} must exist`);
  assert.notEqual(to, -1, `${end} must exist after ${start}`);
  return source.slice(from, to);
};

test('all five service-role Edge functions authenticate the caller before privileged work', () => {
  for (const name of [
    'document-actions',
    'workspace-drive',
    'library-files',
    'meeting-files',
    'meeting-ai-draft',
  ]) {
    const source = read(name);
    assert.match(source, /Authorization/);
    assert.match(source, /auth\.getUser\(|\/auth\/v1\/user/);
    assert.match(source, /app_workspace_members/);
    assert.match(source, /role\s*!==\s*['"]owner['"]/);
  }
});

test('document actions authorize against the target document workspace only', () => {
  const body = functionBody(read('document-actions'), 'async function assertDeleteAccess', 'async function trashDocuments');
  assert.match(body, /workspace_id=eq\.\$\{encodeURIComponent\(doc\.workspace_id\)\}/);
  assert.match(body, /members\?\.\[0\]\?\.role !== 'owner'/);
  assert.doesNotMatch(body, /admin|manager|editor|author|uploaded_by/);
  // TRASH-자료실자료 ②: 영구 삭제(공용 document-purge.ts)도 같은 주인 검사를 지나고, 자료의 작업공간이 부른 사람의 것과 다르면 거절한다.
  const purge = fs.readFileSync(new URL('../../supabase/functions/_shared/document-purge.ts', import.meta.url), 'utf8');
  assert.match(purge, /members\?\.\[0\]\?\.role !== 'owner'/);
  assert.match(purge, /doc\.workspace_id !== workspaceId\) throw fail\([^)]*'FORBIDDEN'\)/);
  assert.doesNotMatch(purge, /manager|editor|uploaded_by/);
});

test('workspace Drive gates upload, token minting, and token redemption by exact workspace owner', () => {
  const source = read('workspace-drive');
  const project = functionBody(source, 'async function projectAccess', 'async function ensureRoot');
  const document = functionBody(source, 'async function checkDocumentAccess', 'Deno.serve');
  assert.match(project, /wm\?\.role!==['"]owner['"]/);
  assert.doesNotMatch(project, /app_space_members/);
  assert.match(document, /doc\.workspace_id/);
  assert.match(document, /wm\?\.role!==['"]owner['"]/);
  assert.match(source, /checkDocumentAccess\(tok\.user_id,tok\.document_id\)/);
  assert.match(source, /checkDocumentAccess\(user\.id,id\)/);
});

test('library and meeting reject every non-owner role', () => {
  const library = read('library-files');
  assert.match(library, /import \{ HwpxReader, hwpToText \} from ['"]npm:@ssabrojs\/hwpxjs['"]/);
  assert.match(library, /workspaceFor[\s\S]*?wm\?\.role!==['"]owner['"]/);
  assert.match(library, /canEditProject[\s\S]*?wm\?\.role!==['"]owner['"]/);

  const meetingFiles = read('meeting-files');
  assert.match(meetingFiles, /if\(role!==['"]owner['"]\)throw new MeetingAuthError/);
  assert.doesNotMatch(meetingFiles.slice(meetingFiles.indexOf('Deno.serve')), /await canEditProject/);

  const meetingAi = read('meeting-ai-draft');
  assert.match(meetingAi, /member\?\.role!==['"]owner['"]/);
  assert.doesNotMatch(meetingAi.slice(meetingAi.indexOf('Deno.serve')), /await canEditMeeting/);

});
