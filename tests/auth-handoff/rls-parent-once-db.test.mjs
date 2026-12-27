// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 딸린 표·기사 읽기 확인을 질의마다 한 번만(20270101050000_rls_parent_once): 사람 9 × 표 15의 읽기·넣기·고치기·옮기기·지우기 답을
// 적용 전·후·되돌린 뒤로 견주고, 승인형 DB workflow 실행기로 계획 → 시험 적용 → 적용까지 돌고, 확인 함수가 줄마다 불리지 않는지 센다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool, closePool} from './pg-close.mjs';
import {build, targets, once, VERSION, NAME, ORG_TABLES, NEWS_TABLES, TARGET_TABLES, BESIDE} from './rls-parent-once-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const root = new URL('../../', import.meta.url).pathname, doc = kind => readFile(`${root}docs/${VERSION}_${NAME}.${kind}.sql`, 'utf8');
for (const key of Object.keys(process.env)) if (key.startsWith('PG')) delete process.env[key];

const id = (kind, n) => `${kind}000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [A, B, C, D, E] = [1, 2, 3, 4, 5].map(n => id('21', n)), [OWNER, STRANGER, EDITOR, DOUBLE, NOBODY, BLOCKED] = [1, 2, 3, 4, 5, 6].map(n => id('20', n));
// OWNER: A의 owner(telegram 있음). STRANGER: B의 owner(기능 없음). EDITOR: A의 editor. DOUBLE: C·D의 owner이자 A의 editor(owner가 둘이라 공용 기사는 못 봄). BLOCKED: E의 owner인데 막힌 주소.
const ACTORS = [['owner', 'authenticated', OWNER], ['other owner', 'authenticated', STRANGER], ['member who is not owner', 'authenticated', EDITOR], ['owner of two', 'authenticated', DOUBLE],
  ['blocked owner', 'authenticated', BLOCKED], ['signed in without workspace', 'authenticated', NOBODY], ['authenticated without sub', 'authenticated', ''], ['service role', 'service_role', ''], ['anon', 'anon', '']];
const OUTSIDERS = ['member who is not owner', 'signed in without workspace', 'authenticated without sub', 'anon'];
const WS = [A, B, C, D, E], parent = (n, trashed) => id(trashed ? '31' : '30', n + 1); // 작업공간 n의 살아 있는·휴지통에 든 조직(자료도 같은 번호)
const PARENTS = [...WS.flatMap((_, n) => [parent(n, false), parent(n, true)]), id('39', 1), null]; // 끝 둘: 없는 id, 빈 칸
const stage = n => id('40', n + 1), article = n => id('50', n);
const keyOf = table => ORG_TABLES.includes(table) ? 'organization_id' : table === 'app_document_ai_index' ? 'document_id' : null;
const ALL = [...TARGET_TABLES, ...BESIDE];

test('rls parent once db: plan, dry-run, apply, same answers for everyone, one check per query, rollback', {timeout: 300000}, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'rls-parent-once-pg-')), sock = createServer(); await new Promise(r => sock.listen(0, '127.0.0.1', r)); const port = sock.address().port; await new Promise(r => sock.close(r));
  const password = randomBytes(24).toString('hex'), cluster = new EmbeddedPostgres({databaseDir: directory, user: 'postgres', password, port, persistent: false, createPostgresUser: false, initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-h', '127.0.0.1', '-c', 'log_statement=none', '-c', 'log_min_error_statement=panic', '-c', 'fsync=off'], onLog: () => {}, onError: () => {}});
  let pool;
  try {
    await cluster.initialise(); await cluster.start(); pool = trackPool(new pg.Pool({host: '127.0.0.1', port, user: 'postgres', password, database: 'postgres', ssl: false}));
    const setup = await pool.connect(); try { await build(sql => setup.query(sql)); } finally { setup.release(true); }
    for (const [n, ws] of WS.entries()) {
      await pool.query('insert into public.app_dispute_stages values ($1,$2,$3)', [stage(n), ws, '가상 단계']);
      for (const trashed of [false, true]) for (const table of ['app_suborganizations', 'app_documents'])
        await pool.query(`insert into public.${table}(id, workspace_id, deleted_at, memo) values ($1,$2,$3,'가짜')`, [parent(n, trashed), ws, trashed ? '2026-12-01' : null]);
    }
    const childRow = (table, key) => {
      const r = {[keyOf(table)]: key, memo: '가짜'}, n = PARENTS.indexOf(key);
      if (table === 'app_document_ai_index') r.workspace_id = A; // 줄에 적힌 작업공간은 정책이 보지 않는다(부모의 것만 본다)
      if (table === 'app_suborganization_dispute_stages') Object.assign(r, {stage_id: stage(n >= 0 && n < 10 ? n >> 1 : 0), stage_name: '가상 단계'});
      return r;
    };
    const insertSQL = (table, r) => [`insert into public.${table}(${Object.keys(r)}) values (${Object.keys(r).map((_, i) => '$' + (i + 1))})`, Object.values(r)];
    for (const table of TARGET_TABLES.filter(keyOf)) for (const key of PARENTS) {
      await pool.query(...insertSQL(table, childRow(table, key)));
      if (/_(updates|status_items|timeline)$/.test(table)) await pool.query(...insertSQL(table, {...childRow(table, key), deleted_at: '2026-12-01'}));
    }
    const ORIGINS = ['site', 'tg_room', 'tg_scrap', 'user', 'user', 'user', null];
    for (const [n, origin] of ORIGINS.entries()) {
      await pool.query('insert into public.app_news_articles values ($1,$2,$3)', [article(n), origin, '가짜']);
      await pool.query('insert into public.app_outside_articles values ($1,$2)', [article(n), '가짜']);
      await pool.query('insert into public.app_news_article_bodies values ($1,$2)', [article(n), '가짜']);
      await pool.query('insert into public.app_outside_article_bodies values ($1,$2)', [article(n), '가짜']);
      await pool.query('insert into public.app_outside_article_sentences values ($1,0,$2)', [article(n), '가짜']);
    }
    // 손으로 담은 기사: 3은 A가, 4는 B가 표시했고 5는 아무도 표시하지 않았다.
    await pool.query('insert into public.app_news_marks values ($1,$2),($3,$4),($5,$2)', [A, article(3), B, article(4), C]);
    await pool.query('insert into public.app_workspace_members values ($1,$2,$3)', [A, OWNER, 'owner']);
    for (const [ws, user, role] of [[B, STRANGER, 'owner'], [A, EDITOR, 'editor'], [C, DOUBLE, 'owner'], [D, DOUBLE, 'owner'], [A, DOUBLE, 'editor'], [E, BLOCKED, 'owner']]) await pool.query('insert into public.app_workspace_members values ($1,$2,$3)', [ws, user, role]);
    for (const [n, user] of [OWNER, STRANGER, EDITOR, DOUBLE, NOBODY, BLOCKED].entries()) await pool.query('insert into auth.users values ($1,$2)', [user, `fake${n}@example.test`]);
    await pool.query("insert into public.app_workspace_signup_allow values ('fake5@example.test','blocked')");
    for (const ws of [A, C, E]) await pool.query("insert into public.app_operator_features values ($1,'telegram')", [ws]);

    const readOnly = async sql => { const c = await pool.connect(); try { await c.query('begin read only'); await c.query('set local role supabase_read_only_user'); const r = await c.query(sql); await c.query('commit'); return r.rows; } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); } };
    const query = async (sql, options = {}) => { if (options.readOnly) return readOnly(sql); const c = await pool.connect(); try { const r = await c.query(sql); return Array.isArray(r) ? [] : r.rows; } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); } };
    const run = (mode, runId) => runMigrationPlan(prepareMigration({mode, version: VERSION, runId, root}), query, {saveSnapshot: async () => {}});
    const as = async (role, sub, work) => { const c = await pool.connect(); try { await c.query('begin'); await c.query("select set_config('request.jwt.claim.sub',$1,true)", [sub]); await c.query('set local role ' + role); return await work(c); } finally { await c.query('rollback'); c.release(); } };
    // 한 사람 × 한 표의 모든 답. 쓰기는 늘 되돌린다. 저절로 만든 id는 견줄 때 뺀다.
    async function answers(c, table) {
      const out = {}, key = keyOf(table);
      const show = r => { const x = {...r}; if (key) delete x.id; return JSON.stringify(x); };
      const ask = async (name, sql, args) => { await c.query('savepoint s'); try { const r = await c.query(sql, args); out[name] = r.command === 'SELECT' || / returning /.test(sql) ? r.rows.map(show).sort() : r.rowCount; } catch (e) { out[name] = e.code; } await c.query('rollback to savepoint s'); };
      await ask('read', `select * from public.${table}`);
      await ask('count', `select count(*)::int from public.${table}`);
      const news = {app_news_articles: {id: article(90), origin: 'site'}, app_outside_articles: {id: article(90)}, app_outside_article_sentences: {article_id: article(0), idx: 9}}[table];
      if (key) for (const p of PARENTS) {
        await ask(`read ${p}`, `select * from public.${table} where ${key} = $1`, [p]);
        if (table === 'app_document_ai_index') {
          // 이미 있는 줄 위에 덮어쓰기: USING이 '고칠 수 있는 줄인가'로도 쓰인다.
          await ask(`upsert ${p}`, insertSQL(table, childRow(table, p))[0] + " on conflict (document_id) do update set memo='덮음' returning *", Object.values(childRow(table, p)));
          await c.query('savepoint free'); await c.query('reset role'); await c.query(`delete from public.${table}`); await c.query('set local role ' + c.roleNow);
        }
        await ask(`insert ${p}`, ...insertSQL(table, childRow(table, p)));
        await ask(`insert returning ${p}`, insertSQL(table, childRow(table, p))[0] + ' returning *', Object.values(childRow(table, p)));
        if (table === 'app_document_ai_index') await c.query('rollback to savepoint free');
        await ask(`move to ${p}`, `update public.${table} set ${key}=$1 where memo='가짜' and ${key} = $2`, [p, parent(0, false)]);
      }
      if (news) { await ask('insert', ...insertSQL(table, news)); await ask('insert returning', insertSQL(table, news)[0] + ' returning *', Object.values(news)); }
      await ask('update', `update public.${table} set memo='고침'`);
      await ask('update returning', `update public.${table} set memo='고침' returning *`);
      await ask('delete', `delete from public.${table}`);
      await ask('delete returning', `delete from public.${table} returning *`);
      return out;
    }
    const matrix = async () => { const out = {}; for (const [who, role, sub] of ACTORS) await as(role, sub, async c => { c.roleNow = role; for (const table of ALL) out[`${who} / ${table}`] = await answers(c, table); }); return out; };
    // 주인이 줄 많은 표를 한 번 읽을 때 확인 함수가 몇 번 불렸나.
    const cost = async (table, rows) => { const c = await pool.connect(); try {
      await c.query('begin'); await c.query("set local track_functions='all'");
      const key = keyOf(table);
      if (table === 'app_document_ai_index') { await c.query(`insert into public.app_documents(id, workspace_id) select gen_random_uuid(), $1 from generate_series(1,${rows})`, [A]); await c.query(`insert into public.${table}(document_id) select d.id from public.app_documents d where not exists (select 1 from public.${table} x where x.document_id = d.id)`); }
      else if (key) await c.query(`insert into public.${table}(${key}) select $1 from generate_series(1,${rows})`, [parent(0, false)]);
      else if (table === 'app_news_articles') await c.query(`insert into public.${table}(id, origin) select gen_random_uuid(), 'site' from generate_series(1,${rows})`);
      else await c.query(`insert into public.${table}(${table === 'app_outside_articles' ? 'id' : 'article_id'}) select gen_random_uuid() from generate_series(1,${rows})`);
      const counted = async () => Object.fromEntries((await c.query("select funcname,calls::int from pg_stat_xact_user_functions where schemaname='private'")).rows.map(x => [x.funcname, x.calls]));
      const base = await counted();
      await c.query("select set_config('request.jwt.claim.sub',$1,true)", [OWNER]); await c.query('set local role authenticated');
      const start = process.hrtime.bigint(), n = (await c.query(`select count(*)::int n from public.${table}`)).rows[0].n, ms = Number(process.hrtime.bigint() - start) / 1e6;
      await c.query('reset role');
      const calls = Object.fromEntries(Object.entries(await counted()).map(([k, v]) => [k, v - (base[k] ?? 0)]).filter(([, v]) => v));
      return {n, ms, calls, total: Object.values(calls).reduce((a, b) => a + b, 0)};
    } finally { await c.query('rollback'); c.release(); } };
    const [precheck, postcheck, snapshot, rollback, inventory] = await Promise.all(['precheck', 'postcheck', 'snapshot', 'rollback', 'inventory'].map(doc)), sql = await readFile(`${root}supabase/migrations/${VERSION}_${NAME}.sql`, 'utf8');
    const snap = async () => (await pool.query(snapshot)).rows, bad = async () => (await readOnly(precheck)).filter(r => r.item !== 'recent migrations' && r.value !== '예').map(r => r.item);
    const unwrapped = async () => (await readOnly(inventory)).filter(r => TARGET_TABLES.includes(r.tablename) && r.unwrapped).map(r => `${r.tablename}.${r.policyname}: ${r.unwrapped}`);
    const before = await snap(), answersBefore = await matrix(), costBefore = {}; for (const table of TARGET_TABLES) costBefore[table] = await cost(table, 3000);

    await t.test('plan: accepted by the approved workflow, 12 policies replaced', () => {
      const p = prepareMigration({mode: 'apply', version: VERSION, runId: '1', root});
      assert.equal(p.flow, 'full'); assert.deepEqual(p.targets, []);
      assert.deepEqual(p.policyReplacements.map(r => `${r.table}.${r.name}`).sort(), targets().map(x => `${x.table}.${x.name}`).sort()); assert.equal(targets().length, 12);
    });
    await t.test('before: the matrix means something', () => {
      const keys = (who, table) => new Set(answersBefore[`${who} / ${table}`].read.map(x => JSON.parse(x)[keyOf(table)]));
      for (const table of TARGET_TABLES.filter(keyOf)) {
        // 휴지통에 든 부모에 딸린 줄도 지금은 보인다 — 부모 표를 정책에서 바로 읽게 바꾸면 이 줄이 사라진다.
        assert.deepEqual(keys('owner', table), new Set([parent(0, false), parent(0, true)]), table);
        assert.deepEqual(keys('other owner', table), new Set([parent(1, false), parent(1, true)]), table);
        assert.deepEqual(keys('owner of two', table), new Set([2, 3].flatMap(n => [parent(n, false), parent(n, true)])), table);
        for (const who of OUTSIDERS) { const r = answersBefore[`${who} / ${table}`]; assert.deepEqual(r.read, []); assert.equal(r.update, 0); assert.equal(r.delete, 0); for (const p of PARENTS) assert.equal(r[`insert ${p}`], '42501', who + table + p); }
        assert.equal(answersBefore[`owner / ${table}`][`insert ${parent(0, false)}`], 1, table); assert.equal(answersBefore[`owner / ${table}`][`insert ${parent(1, false)}`], '42501', table);
        assert.equal(answersBefore[`owner / ${table}`][`move to ${parent(1, false)}`], '42501', table);
      }
      const seen = who => answersBefore[`${who} / app_news_articles`].read.map(x => Number(JSON.parse(x).id.slice(-2)));
      assert.deepEqual(seen('owner'), [0, 1, 2, 3]); assert.deepEqual(seen('other owner'), [0, 1, 4]);
      for (const who of [...OUTSIDERS, 'owner of two', 'blocked owner']) for (const table of NEWS_TABLES) assert.deepEqual(answersBefore[`${who} / ${table}`].read, [], who + table);
      assert.equal(answersBefore['other owner / app_outside_articles'].read.length, 7);
      const up = answersBefore['owner / app_document_ai_index']; assert.equal(up[`upsert ${parent(0, true)}`].length, 1); assert.equal(up[`upsert ${parent(1, false)}`], '42501');
    });
    await t.test('precheck all yes; one changed or one extra policy, or a changed helper, stops it', async () => {
      assert.deepEqual(await bad(), []); assert.equal((await unwrapped()).length, 12);
      const stopped = async () => { await assert.rejects(pool.query(sql), /RLS_PARENT_ONCE_PREREQUISITE_CHANGED/); await pool.query('rollback').catch(() => {}); };
      await pool.query("alter policy outside_articles_reader_select on public.app_outside_articles using (private.app_news_reader_ok() and memo is not null)");
      assert.deepEqual(await bad(), ['policy app_outside_articles outside_articles_reader_select']); assert.equal((await run('apply', '9970')).ok, false); await stopped();
      await pool.query('alter policy outside_articles_reader_select on public.app_outside_articles using (private.app_news_reader_ok())');
      await pool.query("create policy unknown_extra on public.app_suborganization_updates for select to authenticated using (memo = '모르는 정책')");
      assert.deepEqual(await bad(), ['no other policy on these tables']); await stopped();
      await pool.query('drop policy unknown_extra on public.app_suborganization_updates');
      const [{def}] = (await pool.query("select pg_get_functiondef('private.app_is_owner_document(uuid)'::regprocedure) def")).rows;
      await pool.query(def.replace('false)', 'false) and true')); assert.deepEqual(await bad(), ['old helpers unchanged']); await stopped(); await pool.query(def);
      assert.deepEqual(await bad(), []); assert.deepEqual(await snap(), before);
    });
    await t.test('dry-run changes nothing, apply passes postcheck, second apply refused', async () => {
      const dry = await run('dry-run', '9971'); assert.equal(dry.ok, true, dry.summary); assert.deepEqual(await snap(), before);
      const apply = await run('apply', '9972'); assert.equal(apply.ok, true, apply.summary);
      for (const r of await readOnly(postcheck)) assert.equal(r.value, '예', r.item);
      assert.equal((await run('apply', '9973')).ok, false);
      assert.deepEqual(await unwrapped(), ['app_news_articles.news_articles_reader_select: app_news_marked_by_me']);
    });
    await t.test('after: grants, old functions, WITH CHECK, names, commands, roles and kinds are untouched', async () => {
      const strip = rows => rows.filter(r => r.kind !== 'history' && !/^app_my_owner_(organizations|documents)$/.test(r.name)).map(r => r.kind === 'policy' ? {...r, definition: r.definition.replace(/ using [\s\S]* check /, ' check ')} : r);
      assert.deepEqual(strip(await snap()), strip(before));
    });
    await t.test('after: every answer is the same for everyone on every table', async () => {
      const after = await matrix(); let count = 0;
      assert.equal(Object.keys(after).length, ACTORS.length * ALL.length);
      for (const key of Object.keys(answersBefore)) { assert.deepEqual(after[key], answersBefore[key], key); count += Object.keys(after[key]).length; }
      t.diagnostic(`${ACTORS.length} people, ${ALL.length} tables, ${count} answers compared`);
    });
    await t.test('the comparison notices a policy that reads the parent table directly', async () => {
      const c = await pool.connect(); try {
        await c.query('begin'); await c.query('alter policy task12a_owner_all on public.app_suborganization_updates using (exists (select 1 from public.app_suborganizations o where o.id = organization_id))');
        await c.query("select set_config('request.jwt.claim.sub',$1,true)", [OWNER]); await c.query('set local role authenticated');
        const keys = new Set((await c.query('select organization_id from public.app_suborganization_updates')).rows.map(r => r.organization_id));
        assert.deepEqual(keys, new Set([parent(0, false)])); // 휴지통에 든 조직의 기록이 빠진다 = 뜻이 달라진다
      } finally { await c.query('rollback'); c.release(); }
    });
    await t.test('reading no longer asks per row: helper calls stay the same small number for 300 and 3,000 rows', async () => {
      for (const table of TARGET_TABLES) {
        const small = await cost(table, 300), big = await cost(table, 3000), old = costBefore[table];
        assert.equal(big.n, old.n, table); assert.ok(old.total >= 3000, table + old.total); assert.deepEqual(big.calls, small.calls, table);
        // 언론 기사는 손으로 담은 기사(여기서는 3줄)에서만 표시를 묻는 함수가 더 불린다.
        assert.ok(big.total <= (table === 'app_news_articles' ? 10 : 2), table + JSON.stringify(big.calls));
        t.diagnostic(`${table} count over ${big.n} rows: helper calls ${old.total} → ${big.total}, ${old.ms.toFixed(1)}ms → ${big.ms.toFixed(1)}ms`);
      }
    });
    await t.test('the new helpers answer only for the caller; anon and service_role cannot run them', async () => {
      for (const f of ['app_my_owner_organizations', 'app_my_owner_documents']) {
        const list = async sub => as('authenticated', sub, async c => (await c.query(`select private.${f}() x order by 1`)).rows.map(r => r.x));
        assert.deepEqual(await list(OWNER), [parent(0, false), parent(0, true)]); assert.deepEqual(await list(STRANGER), [parent(1, false), parent(1, true)]);
        for (const sub of [EDITOR, NOBODY, '']) assert.deepEqual(await list(sub), []);
        for (const role of ['anon', 'service_role']) await assert.rejects(as(role, OWNER, c => c.query(`select private.${f}()`)), {code: '42501'});
      }
    });
    await t.test('rollback returns the original policies and removes the helpers', async () => {
      await pool.query(rollback); await assert.rejects(pool.query(rollback), /RLS_PARENT_ONCE_ROLLBACK_BLOCKED/); await pool.query('rollback').catch(() => {});
      assert.deepEqual(await snap(), before); assert.deepEqual(await bad(), []); assert.deepEqual(await matrix(), answersBefore);
    });
    assert.ok(targets().every(p => once(p.using) !== p.using));
  } finally {
    await closePool(pool);
    await cluster.stop().catch(() => {});
  }
});
