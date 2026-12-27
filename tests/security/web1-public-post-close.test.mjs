// 20261220100000_web1_public_post_close(2026-12-20 사용자 결정): 옛 공개 글 함수는 로그인 없이(그리고 로그인해서도) 부를 수 없고, 앱·서버 코드가 다시 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { makePlan } from '../../scripts/ops/db-workflow.mjs';

const stem = '20261220100000_web1_public_post_close', root = new URL('../../', import.meta.url);
const read = p => readFile(new URL(p, root), 'utf8');

test('승인형 workflow가 받는 파일이고, 실행권 회수 말고는 아무것도 바꾸지 않는다', async () => {
  const sql = (await read(`supabase/migrations/${stem}.sql`)).replace(/--.*$/gm, '');
  assert.match(sql, /revoke execute on function public\.app_public_post\(text\) from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /\b(grant|create|alter|drop|update|delete|truncate)\b/i);
  for (const mode of ['dry-run', 'apply']) assert.doesNotThrow(() => makePlan(mode, '1', 'refs/heads/main', `${stem}.sql`));
});

test('뒤 migration이 이 문을 다시 열지 않고, 앱·공유 페이지·Edge가 부르지 않는다', async () => {
  for (const f of (await readdir(new URL('supabase/migrations/', root))).filter(f => f > `${stem}.sql`))
    assert.doesNotMatch(await read(`supabase/migrations/${f}`), /grant[^;]*app_public_post/i, f);
  const walk = async dir => (await Promise.all((await readdir(new URL(dir, root), { withFileTypes: true })).map(e =>
    e.isDirectory() ? walk(`${dir}${e.name}/`) : [`${dir}${e.name}`]))).flat();
  for (const dir of ['app/', 'share/', 'supabase/functions/'])
    for (const f of (await walk(dir)).filter(f => /\.(m?js|ts|html)$/.test(f) && !/hwp-lab|pdf-lib/.test(f))) assert.doesNotMatch(await read(f), /app_public_post/, f);
});
