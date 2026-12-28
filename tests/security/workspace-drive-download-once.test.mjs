// 자료 내려받기 링크: 파일을 받기 전에 '씀'으로 바꾸고, 같은 링크의 둘째 요청은 받지 않는다. 값은 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {claimDownload, releaseDownload} from '../../supabase/functions/workspace-drive/download-once.mjs';

function table(rows, {error = null} = {}) {
  return {from(name) {
    assert.equal(name, 'app_drive_download_tokens');
    let patch = null; const tests = [];
    const run = () => { if (error) return {data: null, error}; const hit = rows.filter(r => tests.every(f => f(r))); hit.forEach(r => Object.assign(r, patch)); return {data: hit.map(r => ({id: r.id})), error: null}; };
    const b = {update: p => { patch = p; return b; }, eq: (k, v) => { tests.push(r => r[k] === v); return b; }, is: (k, v) => { tests.push(r => (r[k] ?? null) === v); return b; }, select: () => b,
      then: (ok, no) => Promise.resolve().then(run).then(ok, no)};
    return b;
  }};
}

test('같은 링크를 동시에 두 번 눌러도 한 번만 받는다', async () => {
  const rows = [{id: 'a', used_at: null}, {id: 'b', used_at: null}], db = table(rows);
  const got = await Promise.all([claimDownload(db, 'a'), claimDownload(db, 'a')]);
  assert.equal(got.filter(Boolean).length, 1);
  assert.equal(await claimDownload(db, 'a'), null);
  assert.equal(rows[1].used_at, null);
});

test('파일을 받지 못했으면 내가 바꾼 줄만 되돌린다. 쓰지 못하면 던진다', async () => {
  const rows = [{id: 'a', used_at: null}], db = table(rows);
  const at = await claimDownload(db, 'a');
  await releaseDownload(db, 'a', '2000-01-01T00:00:00.000Z'); assert.equal(rows[0].used_at, at);
  await releaseDownload(db, 'a', at); assert.equal(rows[0].used_at, null);
  assert.ok(await claimDownload(db, 'a'));
  await assert.rejects(claimDownload(table(rows, {error: new Error('x')}), 'a'));
});

test('입구: 링크·자료 확인 → 씀으로 바꾸기 → Drive에서 받기 순서', () => {
  const src = readFileSync(new URL('../../supabase/functions/workspace-drive/index.ts', import.meta.url), 'utf8');
  const part = src.slice(src.indexOf("action==='download')"), src.indexOf('const user=await getUser(req)'));
  const at = ['checkDocumentAccess(', 'claimDownload(', "status:410})", 'driveAccessToken(', '?alt=media'].reduce((from, word) => { const i = part.indexOf(word, from); assert.ok(i >= from, word); return i; }, part.indexOf('checkDocumentAccess('));
  assert.ok(at > 0);
  assert.equal(part.match(/releaseDownload\(/g).length, 2);
});
