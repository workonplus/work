// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// CC130(20261219220000_photo_looks_empty, 요청 #3646, SQL Editor 전용): 사진 뜻 숫자 표만 비움. 닮은 사진 줄·정책·권한은 그대로, 작업공간이 둘이면 멈춤.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
const version='20261219220000',stem=version+'_photo_looks_empty';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const A='00000000-0000-0000-0000-00000000000a',B='00000000-0000-0000-0000-00000000000b';
const setup=`
  create role authenticated nologin;
  create schema supabase_migrations;
  create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text);
  create table public.app_photo_looks(workspace_id uuid not null, source text not null, item_key text not null, model_ver text not null, vec bytea not null, primary key(workspace_id,source,item_key,model_ver));
  alter table public.app_photo_looks enable row level security;
  create policy app_photo_looks_owner on public.app_photo_looks for all to authenticated using (true) with check (true);
  grant select, insert, delete on public.app_photo_looks to authenticated;
  create table public.app_photo_alikes(workspace_id uuid, item_key text, other_key text);
  insert into public.app_photo_looks select '${A}','phone','ms:'||g,'clip:1',decode(repeat('00ff',100),'hex') from generate_series(1,5000) g;
  insert into public.app_photo_alikes select '${A}','ms:'||g,'ms:'||(g+1) from generate_series(1,100) g;`;

test('photo looks empty: only that table, policies kept, stops with two workspaces, records once',{timeout:120000},async()=>{
 const {default:EmbeddedPostgres}=await import('embedded-postgres');
 const directory=await mkdtemp(join(tmpdir(),'photo-looks-empty-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex');let pool;
 const cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog(){},onError(){}});
 await cluster.initialise();await cluster.start();
 try{
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(setup);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const run=async sql=>{const c=await pool.connect();try{return await c.query(sql);}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const kv=async sql=>Object.fromEntries((await pool.query(sql)).rows.map(r=>[r.item,r.value]));
  for(const mode of ['apply','dry-run'])assert.throws(()=>prepareMigration({mode,version,runId:'1',root}),undefined,mode);
  assert.match(migration.trim(),/^begin;[\s\S]*commit;$/);
  assert.deepEqual(migration.replace(/--.*$/gm,'').match(/^truncate .*$/gm),['truncate table public.app_photo_looks;']);
  for(const sql of [precheck,postcheck,snapshot])assert.doesNotMatch(sql.replace(/--.*$/gm,'').replace(/'[^']*'/g,"''"),/\b(insert|update|delete|create|drop|alter|truncate|begin|commit)\b/i);
  assert.equal(summary.trim().split('\n').length,3);

  const pre=await kv(precheck);
  assert.equal(pre['new migration absent'],'예');assert.equal(pre['one workspace'],'예');
  assert.equal(pre['row count'],'5000');assert.equal(pre['part count'],'3'); // 1~5000 → 2048개 구간 셋
  await pool.query(`insert into public.app_photo_looks values ('${B}','phone','ms:1','clip:1','\\x00')`);
  await assert.rejects(run(migration),/PHOTO_LOOKS_EMPTY_PREREQUISITE_CHANGED/);
  assert.equal((await kv(precheck))['row count'],'5001');
  await pool.query(`delete from public.app_photo_looks where workspace_id='${B}'`);

  await run(migration);
  const post=await kv(postcheck);
  assert.equal(post['migration recorded'],'예');assert.equal(post['rls kept'],'예');
  assert.equal(post['row count'],'0');assert.equal(post['alike rows'],pre['alike rows']);
  assert.equal(post['policies and grants hash'],pre['policies and grants hash']);
  await assert.rejects(run(migration),/PHOTO_LOOKS_EMPTY_PREREQUISITE_CHANGED/);
  await run(rollbackSQL);
  assert.equal((await kv(precheck))['new migration absent'],'예');
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});
