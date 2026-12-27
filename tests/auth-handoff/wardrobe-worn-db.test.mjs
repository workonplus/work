// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 옷장 코디 그림 보기(20261220040000_wardrobe_worn, 요청 #4756): 노트 폴더 보기 설정이 wardrobe.worn(켬·끔)을 받음 — 주인만.
// 승인형 DB workflow 실행기로 계획 → 시험 적용 → 적용 → 되돌리기까지 본다.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261220040000',name='wardrobe_worn',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  create table public.app_note_folders(id uuid primary key, workspace_id uuid not null references public.app_workspaces(id), name text not null, table_view jsonb);
  alter table public.app_note_folders enable row level security;
  revoke all on public.app_note_folders from anon, authenticated, service_role;
  grant select on public.app_note_folders to authenticated;
  create policy test_owner_all on public.app_note_folders for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));`;
const SRC={sheet:'gasang_sheet_0001',folder:'gasang_folder_01',stamp:'2026-12-19T00:00:00.000Z',gone:['A-01']};
const A1='24000000-0000-4000-8000-0000000000a1',A2='24000000-0000-4000-8000-0000000000a2',B1='24000000-0000-4000-8000-0000000000b1';
// The folder view function as 20261219050000_wardrobe_source left it (cut from that file, so the hash check sees the production body).
const prior=await read('supabase/migrations/20261219050000_wardrobe_source.sql');
const priorFn=prior.slice(prior.indexOf('create or replace function public.app_note_folder_set_table_view'),prior.indexOf('-- 사후 확인'));

test('wardrobe worn db: plan, dry-run, apply, owner only, boolean only, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'wardrobe-worn-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);await pool.query(priorFn);await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261219050000','wardrobe_source')");
  await pool.query('insert into public.app_note_folders values ($1,$4,$5,null),($2,$4,$6,null),($3,$7,$8,null)',[A1,A2,B1,WS_A,'가상 옷장','가상 폴더',WS_B,'남의 폴더']);
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const setView=(id,v)=>c=>c.query('select public.app_note_folder_set_table_view($1,$2) r',[id,v===null?null:JSON.stringify(v)]).then(r=>r.rows[0].r);
  const viewOf=async id=>(await pool.query('select table_view from public.app_note_folders where id=$1',[id])).rows[0].table_view;
  const rowsNow=async()=>(await pool.query('select id,table_view from public.app_note_folders order by id')).rows;
  const before=(await pool.query(snapshot)).rows,rowsBefore=await rowsNow();

  await t.test('plan: full flow, the replaced folder view function is the only definer, no policy or trigger',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer,['public.app_note_folder_set_table_view']);
   assert.equal(plan.review.policies,0);assert.equal(plan.review.triggers,0);
  });
  await t.test('before apply: precheck all yes, worn is refused',async()=>{
   for(const r of await readOnly(precheck))if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   await assert.rejects(owner(setView(A1,{wardrobe:{on:true,worn:false,source:SRC}})),{code:'22023'});
  });
  await t.test('dry-run leaves schema, history and rows unchanged',async()=>{
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await rowsNow(),rowsBefore);
  });
  await t.test('apply passes postcheck without touching rows; second apply refused',async()=>{
   const apply=await run('apply','9972');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.deepEqual(await rowsNow(),rowsBefore);
   assert.equal((await run('apply','9973')).ok,false);
  });
  await t.test('owner sets worn next to look and source; only true or false; other checks stay',async()=>{
   for(const worn of [false,true]){const v={cols:['p_abcdefgh'],wardrobe:{on:true,look:'detail',region:'59,127 가상 지역',source:SRC,worn},life:'wardrobe'};assert.deepEqual((await owner(setView(A1,v))).table_view,v);assert.deepEqual(await viewOf(A1),v);}
   for(const worn of [null,'false',0,1,{},[],[false]])await assert.rejects(owner(setView(A2,{wardrobe:{on:true,worn}})),{code:'22023'},JSON.stringify(worn));
   await assert.rejects(owner(setView(A2,{wardrobe:{on:true,worns:false}})),{code:'22023'});
   await assert.rejects(owner(setView(A2,{wardrobe:{on:true,source:{...SRC,url:'x'}}})),{code:'22023'});
   await assert.rejects(owner(setView(A2,{worn:false})),{code:'22023'});
   await assert.rejects(owner(setView(A2,{life:'wardrobe'})),{code:'23505'});
   assert.equal(await viewOf(A2),null);
  });
  await t.test('owner only: another workspace and anon/server refused',async()=>{
   const mine=await rowsNow(),v={wardrobe:{on:true,worn:false,source:SRC}};
   await assert.rejects(owner(setView(B1,v)),{code:'42501'});await assert.rejects(stranger(setView(A1,v)),{code:'42501'});
   for(const role of ['anon','service_role'])await assert.rejects(as(role,'',setView(A1,v)),{code:'42501'});
   assert.deepEqual(await rowsNow(),mine);
  });
  await t.test('rollback returns the prior function and leaves rows alone',async()=>{
   const rows=await rowsNow();
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await rowsNow(),rows);
   for(const r of await readOnly(precheck))if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   await assert.rejects(owner(setView(A1,{wardrobe:{on:true,worn:false,source:SRC}})),{code:'22023'});
   await assert.rejects(pool.query(rollbackSQL),/WARDROBE_WORN_ROLLBACK_BLOCKED/);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});
