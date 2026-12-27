// 이슈 4931(20270101040000_ledger_records_update_narrow): 원장 기록 표에서 authenticated가 직접 고칠 수 있는 칸은 넷뿐이다.
// 새 함수·새 화면이 다른 칸을 UPDATE하려 하면 운영에서 '권한 없음'으로 실패하므로 여기서 먼저 잡는다(파일만 읽는다, DB 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const KEPT = ['supersede_reason', 'superseded_by', 'topic_id', 'validity'];
const VERSION = '20270101040000';

async function walk(dir, out = []) {
  let entries;
  try { entries = await readdir(new URL(dir, root), {withFileTypes: true}); } catch { return out; }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    if (e.isDirectory()) await walk(dir + e.name + '/', out);
    else if (/\.(?:js|mjs|ts|kt|java|html)$/.test(e.name)) out.push(dir + e.name);
  }
  return out;
}

test('원장 기록 표를 UPDATE하는 SQL은 남긴 칸 넷만 바꾼다', async () => {
  const files = (await readdir(new URL('supabase/migrations/', root))).filter(f => f.endsWith('.sql')).sort();
  let seen = 0;
  for (const f of files) {
    const sql = (await readFile(new URL('supabase/migrations/' + f, root), 'utf8')).replace(/--.*$/gm, '');
    for (const m of sql.matchAll(/\bupdate\s+(?:only\s+)?public\.app_ledger_records\b([\s\S]*?)(?:\bwhere\b|\bfrom\b|\breturning\b|;)/gi)) {
      const flat = m[1].replace(/\([^()]*\)/g, '()').replace(/\([^()]*\)/g, '()');
      const cols = [...flat.matchAll(/(?:\bset\b|,)\s*([a-z_]+)\s*=/gi)].map(x => x[1].toLowerCase());
      assert.ok(cols.length > 0, f + ': SET 칸을 읽지 못함');
      for (const c of cols) assert.ok(KEPT.includes(c), `${f}: app_ledger_records.${c}는 직접 수정 권한이 없는 칸이다(새 기록 + 대체됨으로 고친다)`);
      seen++;
    }
    assert.doesNotMatch(sql, /insert\s+into\s+public\.app_ledger_records\b[^;]*\bon\s+conflict\b[^;]*\bdo\s+update\b/i, f);
    if (f.slice(0, 14) > VERSION) assert.doesNotMatch(sql, /\bgrant\b[^;]*\bupdate\b[^;]*\bon\s+(?:table\s+)?public\.app_ledger_records\b/i, f + ': 원장 기록 표의 UPDATE 권한을 다시 넓히지 않는다');
  }
  assert.ok(seen >= 20, '원장 기록 UPDATE 문을 찾지 못함: ' + seen);
});

test('앱·서버 함수·폰 앱은 원장 기록 표를 REST로 읽기만 한다', async () => {
  const files = (await Promise.all(['app/', 'supabase/functions/', 'android-app/', 'cloudflare/', 'basket-pc/'].map(d => walk(d)))).flat();
  let reads = 0;
  for (const f of files) {
    const src = await readFile(new URL(f, root), 'utf8');
    for (const m of src.matchAll(/app_ledger_records\?/g)) {
      const end = src.indexOf('\n', m.index), line = src.slice(src.lastIndexOf('\n', m.index) + 1, end < 0 ? src.length : end);
      const after = src.slice(m.index, m.index + 600).split(/\n\s*\n/)[0];
      assert.doesNotMatch(line + after.split(';')[0], /method:\s*['"`](?:PATCH|POST|PUT|DELETE)/, f + ': 원장 기록 표는 서버 함수로만 쓴다');
      reads++;
    }
    assert.doesNotMatch(src, /rest\/v1\/app_ledger_records['"`]/, f + ': 원장 기록 표에 바로 넣지 않는다');
  }
  assert.ok(reads >= 10, '원장 기록 읽기 자리를 찾지 못함: ' + reads);
});

test('짝 migration은 남긴 칸 넷과 같은 목록을 쓴다', async () => {
  const mig = await readFile(new URL(`supabase/migrations/${VERSION}_ledger_records_update_narrow.sql`, root), 'utf8');
  const kept = mig.match(/attname not in \(([^)]*)\)\)\s*\n\s*or has_table_privilege/);
  assert.ok(kept, 'kept list');
  assert.deepEqual(kept[1].split(',').map(x => x.trim().replace(/'/g, '')).sort(), KEPT);
});
