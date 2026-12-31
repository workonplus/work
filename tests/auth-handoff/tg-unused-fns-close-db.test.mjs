// Fresh local PostgreSQL only. No Supabase or production credentials. 자료 없음(함수 원문과 실행권만 본다).
// 20270202000000_tg_unused_fns_close(요청 #5420, 설계 docs/design/tg-ai-off.md 7절): 부르는 곳 없는 함수 10개의 실행권 거두기.
// 지킬 것: 규칙 통과·시험 적용은 아무것도 안 바꿈·두 번째 적용 거절·모양이 다르면 멈춤·남길 함수는 원문과 실행권 그대로·되돌리면 앞 상태와 똑같음.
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
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const version='20270202000000',stem=version+'_tg_unused_fns_close';
const LINES='20270119000000_tg_archive_day_lines',GROUP='20261027010000_tg_room_day_group',ARCH='20261201153000_tg_archive',NEWS='20270120000000_news_rooms';
// [만든 migration, 함수, 인자, 부르는 역할]
const CLOSE=[[LINES,'app_tg_archive_day_lines','date,date'],[ARCH,'app_mcp_tg_get','text,integer,boolean,integer'],[LINES,'app_feed_room_set','text,uuid,boolean'],[LINES,'app_feed_room_pin','text,boolean'],
 [GROUP,'app_feed_room_day_set','text,date,text'],['20261029170000_tg_room_day_seen','app_feed_room_day_seen','text,date'],['20261025210000_feed_item_archive','app_feed_set_state','uuid,text'],
 [GROUP,'app_feed_folder_create','text'],[GROUP,'app_feed_folder_rename','uuid,text'],[GROUP,'app_feed_folder_delete','uuid']];
const KEEP=[[ARCH,'app_mcp_tg_search','text,text,date,date,text,integer','authenticated'],[NEWS,'app_feed_room_news_set','text,text','authenticated'],[LINES,'app_feed_room_ai','text,boolean','authenticated'],
 [GROUP,'app_feed_room_day_lines','date,date','authenticated'],['20261027200000_tg_summary_edit','app_feed_summary_edit','uuid,text,date,jsonb','authenticated'],
 [LINES,'app_feed_room_touch','uuid,text,text,text,text','service_role'],[NEWS,'app_news_room_posts','uuid,text,jsonb','service_role'],[NEWS,'app_news_room_take','uuid,text,jsonb','service_role'],
 [LINES,'app_tg_promise_scope','uuid,text,date,text','service_role'],[LINES,'app_tg_promise_save','uuid,text,text,jsonb','service_role']];

test('tg unused functions: ten closed to every app role, kept functions and bodies unchanged, rollback restores',{timeout:300000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-unused-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
   create role supabase_read_only_user login bypassrls; grant pg_read_all_data to supabase_read_only_user;
   create schema private; create schema supabase_migrations; grant usage on schema public,private to anon,authenticated,service_role;
   create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);`);
  // 저장소 원문 그대로 만든다. 표가 없는 빈 DB라 본문 검사만 끈다(부르지 않고 실행권만 본다).
  const client=await pool.connect();
  try{
   await client.query('set check_function_bodies=off');
   for(const [file,name,args,role='authenticated'] of [...CLOSE,...KEEP]){
    const src=await read('supabase/migrations/'+file+'.sql'),i=src.search(new RegExp('create (or replace )?function public\\.'+name+'\\('));assert.ok(i>=0,name);
    const tag=/\bas (\$\w*\$)/.exec(src.slice(i))[1],a=src.indexOf(tag,i),b=src.indexOf(tag,a+tag.length)+tag.length;
    await client.query(src.slice(i,b).replace(/%rowtype/g,'').replace(/(\sv_m|\sv_s) public\.\w+;/g,'$1 record;')+';');
    await client.query(`revoke all on function public.${name}(${args}) from public,anon,authenticated,service_role; grant execute on function public.${name}(${args}) to ${role};`);
   }
  }finally{client.release();}
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  let runId=100;
  const run=mode=>runMigrationPlan(prepareMigration({mode,version,runId:String(++runId),root}),query,{saveSnapshot:async()=>{}});
  const [migration,precheck,postcheck,snapshot,rollback]=await Promise.all([read(`supabase/migrations/${stem}.sql`),...['precheck','postcheck','snapshot','rollback'].map(k=>read(`docs/${stem}.${k}.sql`))]);
  const no=rows=>rows.filter(r=>r.value==='아니오').map(r=>r.item);
  const can=async(role,[,name,args])=>(await pool.query('select has_function_privilege($1,$2,\'execute\') v',[role,`public.${name}(${args})`])).rows[0].v;
  const stops=async(setup,undo)=>{await pool.query(setup);const c=await pool.connect();try{assert.ok(no(await readOnly(precheck)).length,'사전 확인도 아니오: '+setup);await assert.rejects(c.query(migration),/TG_UNUSED_FNS_CLOSE_PREREQUISITE_CHANGED/,setup);await c.query('rollback');}finally{c.release();await pool.query(undo);}};

  const code=migration.replace(/--[^\n]*/g,'');
  assert.doesNotMatch(code,/^\s*(grant|drop|delete|update|truncate|alter)\b|rtw_/im,'실행권 거두기뿐');
  assert.equal(prepareMigration({mode:'apply',version,runId:'1',root}).rules,'expanded');
  assert.deepEqual(no(await readOnly(precheck)),[]);
  const before=(await pool.query(snapshot)).rows;assert.equal(before.length,20);
  await stops('alter function public.app_feed_set_state(uuid,text) rename to app_synthetic_moved','alter function public.app_synthetic_moved(uuid,text) rename to app_feed_set_state');
  await stops("create function public.app_feed_room_pin(p text) returns text language sql as $f$ select 'x' $f$",'drop function public.app_feed_room_pin(text)');
  await stops('create function private.app_synthetic_caller() returns jsonb language plpgsql as $f$ begin return public.app_mcp_tg_get(null); end $f$','drop function private.app_synthetic_caller()');
  await stops('revoke execute on function public.app_feed_folder_create(text) from authenticated','grant execute on function public.app_feed_folder_create(text) to authenticated');
  await stops('revoke execute on function public.app_mcp_tg_search(text,text,date,date,text,integer) from authenticated','grant execute on function public.app_mcp_tg_search(text,text,date,date,text,integer) to authenticated');
  const dry=await run('dry-run');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
  const ap=await run('apply');assert.equal(ap.ok,true,ap.summary);
  assert.deepEqual(no(await readOnly(postcheck)),[]);assert.equal((await run('apply')).ok,false);
  for(const f of CLOSE)for(const role of ['anon','authenticated','service_role'])assert.equal(await can(role,f),false,f[1]+' '+role);
  for(const f of KEEP)for(const role of ['anon','authenticated','service_role'])assert.equal(await can(role,f),role===f[3],f[1]+' '+role);
  const c=await pool.connect();try{await c.query('begin');await c.query('set local role authenticated');await assert.rejects(c.query("select public.app_feed_folder_create('x')"),{code:'42501'});}finally{await c.query('rollback');c.release();}
  const hash=rows=>rows.filter(r=>r.kind==='function').map(r=>[r.name,r.value.split(':')[0]]);
  assert.deepEqual(hash((await pool.query(snapshot)).rows),hash(before),'함수 원문 그대로');
  await pool.query(rollback);assert.deepEqual((await pool.query(snapshot)).rows,before,'되돌리면 앞 상태와 같다');
  {const c2=await pool.connect();try{await assert.rejects(c2.query(rollback),/TG_UNUSED_FNS_CLOSE_ROLLBACK_BLOCKED/);await c2.query('rollback');}finally{c2.release();}}
  const again=await run('apply');assert.equal(again.ok,true,again.summary);
 }finally{if(pool)await closePool(pool);await cluster.stop().catch(()=>{});}
});
