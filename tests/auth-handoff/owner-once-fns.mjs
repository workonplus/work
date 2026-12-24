// 시험 바탕용: 정책이 쓰는 '한 번만 묻기' 도우미 둘(private.app_my_owner_workspaces · private.app_my_feature_workspaces)을
// 20261219060000_rls_owner_once 원문 그대로 올린다. 바탕에 이미 있는 함수는 건드리지 않는다. 합성 자료만 쓰는 로컬 PostgreSQL 전용.
import {readFile} from 'node:fs/promises';
const SOURCE = new URL('../../supabase/migrations/20261219060000_rls_owner_once.sql', import.meta.url);
const cut = (sql, head) => {
  const a = sql.indexOf(head), b = sql.indexOf('\n$$;', a);
  if (a < 0 || b < 0) throw new Error('owner-once source changed: ' + head);
  return sql.slice(a, b + 4);
};
export async function ensureOwnerOnceFunctions(pool) {
  const sql = await readFile(SOURCE, 'utf8');
  for (const [signature, head, grant] of [
    ['private.app_my_owner_workspaces()', 'create function private.app_my_owner_workspaces()', 'authenticated, service_role'],
    ['private.app_my_feature_workspaces(text)', 'create function private.app_my_feature_workspaces(p_feature text)', 'authenticated']]) {
    const present = (await pool.query('select to_regprocedure($1) is not null as present', [signature])).rows[0].present;
    if (present) continue;
    await pool.query(`${cut(sql, head)}\nrevoke all on function ${signature} from public, anon, authenticated, service_role;\ngrant execute on function ${signature} to ${grant};`);
  }
}
