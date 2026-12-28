import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (name) => fs.readFileSync(new URL(`../../supabase/functions/${name}/index.ts`, import.meta.url), 'utf8');

test('meeting AI reads and mutations stay in the caller RLS scope', () => {
  const draft = read('meeting-ai-draft');
  for (const source of [draft]) {
    assert.match(source, /SUPABASE_ANON_KEY/);
    assert.match(source, /userDb\.from\(['"]app_meetings['"]\)/);
    assert.match(source, /userDb\.from\(['"]app_documents['"]\)/);
    assert.doesNotMatch(source, /admin\.from\(['"]app_documents['"]\)/);
  }
  assert.match(draft, /userDb\.from\(['"]app_meetings['"]\)\.update/);
});

test('meeting file upload requires the sole workspace owner and keeps caller RLS for document insert', () => {
  const source = read('meeting-files');
  assert.match(source, /if\(role!==['"]owner['"]\)throw new MeetingAuthError\(403,['"]RESOURCE_FORBIDDEN['"]\)/);
  assert.doesNotMatch(source, /if\(meeting\.project_id&&!\(await canEditProject/);
  assert.match(source, /userDb\.from\(['"]app_meetings['"]\)/);
  assert.match(source, /userDb\.from\(['"]app_documents['"]\)\.insert/);
  assert.doesNotMatch(source, /admin\.from\(['"]app_documents['"]\)\.insert/);
});

