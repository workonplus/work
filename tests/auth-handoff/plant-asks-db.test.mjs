// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// PLANTFIND ②(요청 #4187) DB(20261220130000_plant_asks): '이 식물 같은 사진' 물음 — through the approved DB workflow runner.
// 지킬 것: 넣기는 SQL로만, 주인만 읽고 답(state)만 고침(남의 작업공간 0·anon·service_role 없음), 다시 넣어도 '아님'은 그대로, 노트와 함께 사라짐, 되돌리기 = snapshot 그대로.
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
import {prepareMigration,toDryRun} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261220130000',name='plant_asks',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const N_A='30000000-0000-4000-8000-000000000001',N_B='30000000-0000-4000-8000-000000000002';
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;`;

test('plant asks db: plan, dry-run, apply, owner answers only, SQL insert, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'plant-asks-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  await pool.query(`create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
    select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
   revoke all on function private.app_my_owner_workspaces() from public; grant execute on function private.app_my_owner_workspaces() to authenticated;`);
  await pool.query(`create table public.app_notes(id uuid primary key, workspace_id uuid not null references public.app_workspaces(id), title text, deleted_at timestamptz);
   insert into public.app_notes values ('${N_A}','${WS_A}','가상 식물'), ('${N_B}','${WS_B}','남의 노트');`);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  // PR 본문의 '넣는 모양' 그대로(작업공간은 노트에서).
  const put=(note,rows)=>pool.query(`insert into public.app_plant_asks (workspace_id, note_id, item_key, score)
    select n.workspace_id, n.id, v.item_key, v.score from (values ${rows.map(([k,s])=>`('${k}', ${s})`).join(', ')}) as v(item_key, score)
    join public.app_notes n on n.id = '${note}' on conflict (note_id, item_key) do nothing`);
  const answer=(who,key,state)=>who(c=>c.query('update public.app_plant_asks set state=$2 where item_key=$1',[key,state]));
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);
  await t.test('approval plan: expanded rules, full flow, no definer function',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer,[]);
   assert.match(toDryRun(migration),/rollback;\s*$/);
  });
  await t.test('precheck: all yes before apply',()=>{for(const r of beforeCheck)assert.equal(r.value,'예',r.item);});
  await t.test('dry-run leaves schema and history unchanged',async()=>{
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply passes postcheck; second apply refused',async()=>{
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('SQL insert fills the workspace from the note; putting again keeps the answers',async()=>{
   assert.equal((await put(N_A,[['od!1',.9],['od!2',.8]])).rowCount,2);await put(N_B,[['od!9',.5]]);
   assert.equal((await answer(owner,'od!1','no')).rowCount,1);
   assert.equal((await put(N_A,[['od!1',.99],['od!3',.7]])).rowCount,1);
   const rows=(await owner(c=>c.query('select item_key,state,workspace_id from public.app_plant_asks order by item_key'))).rows;
   assert.deepEqual(rows.map(r=>[r.item_key,r.state]),[['od!1','no'],['od!2','ask'],['od!3','ask']]);assert.ok(rows.every(r=>r.workspace_id===WS_A));
   for(const bad of [["''",.5],["'od 1'",.5],["'od!4'",1.5]])await assert.rejects(pool.query(`insert into public.app_plant_asks(workspace_id,note_id,item_key,score) values ('${WS_A}','${N_A}',${bad[0]},${bad[1]})`),{code:'23514'});
  });
  await t.test('owner changes the answer only; no insert, delete or moving; undo to ask',async()=>{
   assert.equal((await answer(owner,'od!2','yes')).rowCount,1);assert.equal((await answer(owner,'od!2','ask')).rowCount,1);
   await assert.rejects(answer(owner,'od!2','later'),{code:'23514'});
   await assert.rejects(owner(c=>c.query(`insert into public.app_plant_asks(workspace_id,note_id,item_key) values ('${WS_A}','${N_A}','od!5')`)),{code:'42501'});
   await assert.rejects(owner(c=>c.query('delete from public.app_plant_asks')),{code:'42501'});
   for(const set of [`note_id='${N_B}'`,"item_key='x'",'score=1',`workspace_id='${WS_B}'`])await assert.rejects(owner(c=>c.query('update public.app_plant_asks set '+set)),{code:'42501'},set);
  });
  await t.test('other workspace, anon and service_role see nothing',async()=>{
   assert.deepEqual((await stranger(c=>c.query('select item_key from public.app_plant_asks'))).rows,[{item_key:'od!9'}]);
   assert.equal((await answer(stranger,'od!2','yes')).rowCount,0);
   for(const role of ['anon','service_role'])for(const sql of ['select 1 from public.app_plant_asks',"update public.app_plant_asks set state='yes'"])await assert.rejects(as(role,'',c=>c.query(sql)),{code:'42501'});
  });
  await t.test('gone with the note (purge), kept while the note is in the trash',async()=>{
   await pool.query(`update public.app_notes set deleted_at=now() where id='${N_A}'`);assert.equal((await pool.query(`select 1 from public.app_plant_asks where note_id='${N_A}'`)).rowCount,3);
   await pool.query(`delete from public.app_notes where id='${N_A}'`);assert.equal((await pool.query(`select 1 from public.app_plant_asks where note_id='${N_A}'`)).rowCount,0);
  });
  await t.test('rollback returns to the snapshot',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});
