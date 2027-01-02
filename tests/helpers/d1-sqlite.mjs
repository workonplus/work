// 시험용 D1 흉내: node:sqlite(메모리) 위에 Cloudflare D1의 prepare·bind·first·all·run·batch만 얹는다(node 22.13 이상, CI authz-security-check는 24).
// 실제 workerd에서의 확인은 scripts/ops/tg-search-local.mjs(wrangler의 miniflare)가 맡는다.
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

export function openD1({size = 0, schema = 'cloudflare/tg-search/schema.sql'} = {}) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL(`../../${schema}`, import.meta.url), 'utf8'));
  const box = {size, statements: []};
  const statement = (text, args = []) => {
    if (args.length > 100) throw new Error('D1: 묶는 값은 100개까지');
    if (Buffer.byteLength(text) > 100000) throw new Error('D1: 물음은 100KB까지');
    const go = () => {
      box.statements.push(text);
      const st = sql.prepare(text), before = sql.prepare('select total_changes() as n').get().n;
      const results = st.all(...args).map(r => ({...r}));
      return {success: true, results, meta: {rows_written: sql.prepare('select total_changes() as n').get().n - before, size_after: box.size}};
    };
    return {bind: (...next) => statement(text, next), all: async () => go(), run: async () => go(), first: async () => go().results[0] ?? null, go};
  };
  return Object.assign(box, {
    sql,
    prepare: text => statement(text),
    async batch(list) {
      sql.exec('begin');
      try { const out = list.map(s => s.go()); sql.exec('commit'); return out; } catch (e) { sql.exec('rollback'); throw e; }
    },
  });
}
