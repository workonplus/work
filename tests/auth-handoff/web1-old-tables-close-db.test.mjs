// Fresh local PostgreSQL only. No Supabase or production credentials. All data and policies synthetic.
// 쓰지 않는 옛 표 접근 회수(20261223150000_web1_old_tables_close) — through the approved DB workflow runner.
// 지킬 것: 다섯 표에서 anon·authenticated·PUBLIC의 표·칸 권한이 모두 사라짐, service_role·행·정책·RLS·다른 표(rtw_ 포함)는 그대로,
// 정책 식은 확인·snapshot 결과와 요약 어디에도 없음, 짝 rollback은 그대로 실행하면 멈추고 고른 표만 채우면 그 표만 열림.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {prepareMigration,toDryRun} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261223150000',name='web1_old_tables_close',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const TABLES=['checklist_state','private_rail_bargaining_summary','private_rail_bargaining_updates','rail_declaration_content','wedding_mc_shared'];
const OPEN='rail_declaration_content',OTHER=['rtw_synthetic','app_synthetic'];
const MARK='synthetic-policy-marker'; // 정책 식에만 있는 지어낸 글
const fixture=`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create role supabase_read_only_user login bypassrls; grant pg_read_all_data to supabase_read_only_user;
  grant usage on schema public to anon,authenticated,service_role;
  create schema private; create schema supabase_migrations;
  create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
  ${[...TABLES,...OTHER].map(t=>`create table public.${t}(id int primary key,body text);insert into public.${t} values(1,'a'),(2,'b');
  alter table public.${t} enable row level security;create policy p_${t} on public.${t} for all to public using (body<>'${MARK}') with check (body<>'${MARK}');
  revoke all on public.${t} from public;grant all on public.${t} to service_role;`).join('\n')}
  ${[...TABLES.filter(t=>t!==OPEN),...OTHER].map(t=>`grant select,insert,update,delete,truncate,references,trigger on public.${t} to anon;grant select,insert on public.${t} to authenticated;`).join('')}
  grant select,update on public.${OPEN} to anon;
  -- 칸 단위·PUBLIC 권한이 있어도 함께 사라져야 한다.
  grant update(body) on public.${OPEN} to authenticated;grant select on public.checklist_state to public;`;

test('web1 old tables close db: plan, dry-run, apply, outside roles refused, service_role and other tables unchanged, guarded rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'web1-close-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  const [migration,precheck,postcheck,snapshot,rollback,summary]=await Promise.all([read('supabase/migrations/'+stem+'.sql'),...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k))]);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const saved=[];
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async(...a)=>{saved.push(JSON.stringify(a));}});
  const as=async(role,sql)=>{const c=await pool.connect();try{await c.query('begin');await c.query('set local role '+role);return (await c.query(sql)).rows;}finally{await c.query('rollback');c.release();}};
  const tries=t=>[`select * from public.${t}`,`insert into public.${t} values(9,'z')`,`update public.${t} set body='z'`,`delete from public.${t}`,`truncate public.${t}`,`select id from public.${t}`,`update public.${t} set body='z' where false`];
  const state=async tables=>(await pool.query(`select c.relname,c.relrowsecurity,(select array_agg(a::text order by a::text) from unnest(c.relacl) a where a::text like 'service_role=%') svc,
    (select string_agg(polname||polcmd::text||pg_get_expr(polqual,polrelid)||pg_get_expr(polwithcheck,polrelid)||polroles::text,',') from pg_policy where polrelid=c.oid) pol from pg_class c where relname=any($1) order by 1`,[tables])).rows;
  const acl=async tables=>(await pool.query('select relname,relacl::text from pg_class where relname=any($1) order by 1',[tables])).rows;
  const rows=async()=>{const o={};for(const t of [...TABLES,...OTHER])o[t]=(await pool.query(`select * from public.${t} order by id`)).rows;return o;};
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck),beforeState=await state([...TABLES,...OTHER]),beforeAcl=await acl(OTHER),beforeRows=await rows();

  await t.test('files: expanded rules, only revokes on the five tables, no policy text anywhere',async()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');}
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.deepEqual([...code.matchAll(/^revoke [^;]*;/gim)].map(m=>m[0]),TABLES.map(t=>`revoke all on table public.${t} from public, anon, authenticated;`));
   assert.doesNotMatch(code,/^\s*(grant|alter|drop|create|update|delete|truncate)\b/im);
   for(const sql of [migration,precheck,postcheck,snapshot,rollback]){assert.doesNotMatch(sql,/polqual|polwithcheck|pg_get_expr|pg_policies|\bqual\b/i);assert.doesNotMatch(sql.replace(/--[^\n]*/g,''),/rtw_/);}
   assert.equal(summary.trim().split('\n').length,3);
   // 적용 전에는 바깥에서 닿는다(시험 재료가 실제로 열려 있음).
   assert.equal((await as('anon','select * from public.checklist_state')).length,2);
   assert.equal((await as('authenticated','select * from public.wedding_mc_shared')).length,2);
   assert.ok(before.some(r=>r.kind==='column grant'&&r.name===OPEN+'.body / authenticated'));
   assert.ok(before.some(r=>r.kind==='table grant'&&r.name==='checklist_state / PUBLIC'));
  });
  await t.test('precheck passes; dry-run leaves the catalog; apply passes postcheck; results never carry policy text',async()=>{
   assert.deepEqual(beforeCheck.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const ap=await run('apply','9992');assert.equal(ap.ok,true,ap.summary);
   assert.ok(saved.length>0);
   const after=await readOnly(postcheck);
   assert.deepEqual(after.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   for(const text of [dry.summary,ap.summary,...saved,JSON.stringify([before,beforeCheck,after])])assert.ok(!text.includes(MARK));
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('anon and authenticated are refused everywhere; service_role still reads and writes; rows, policies, RLS and other tables unchanged',async()=>{
   for(const role of ['anon','authenticated'])for(const t of TABLES)for(const sql of tries(t))await assert.rejects(as(role,sql),{code:'42501'},role+' '+sql);
   for(const t of TABLES){assert.equal((await as('service_role',`select * from public.${t}`)).length,2);await as('service_role',`update public.${t} set body='z' where id=1`);await as('service_role',`insert into public.${t} values(9,'z')`);await as('service_role',`delete from public.${t} where id=1`);}
   assert.deepEqual(await state([...TABLES,...OTHER]),beforeState);
   assert.deepEqual(await acl(OTHER),beforeAcl);
   for(const t of OTHER)assert.equal((await as('anon',`select * from public.${t}`)).length,2);
   assert.deepEqual(await rows(),beforeRows);
  });
  await t.test('rollback: refuses as shipped, then opens only the chosen table',async()=>{
   const c=await pool.connect();try{await assert.rejects(c.query(rollback),/ROLLBACK_NOT_FILLED/);await c.query('rollback');}finally{c.release();}
   assert.doesNotMatch(rollback.replace(/--[^\n]*/g,''),/\bgrant\b/i);
   const line=`grant select, update on table public.${OPEN} to anon;`;assert.ok(rollback.includes('-- '+line));
   const filled=rollback.replace(/do \$\$\nbegin\n  raise exception 'ROLLBACK_NOT_FILLED[\s\S]*?\$\$;\n/,'').replace('-- '+line,line);
   await pool.query(filled);
   assert.equal((await as('anon',`select * from public.${OPEN}`)).length,2);
   await assert.rejects(as('authenticated',`select * from public.${OPEN}`),{code:'42501'});
   for(const t of TABLES.filter(t=>t!==OPEN))await assert.rejects(as('anon',`select * from public.${t}`),{code:'42501'});
   assert.equal((await pool.query('select 1 from supabase_migrations.schema_migrations where version=$1',[version])).rows.length,0);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});
