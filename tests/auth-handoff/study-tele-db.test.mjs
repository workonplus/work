// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// STUDY-TAB 텔레마케팅 DB(20270211000000_study_tele): 공부 칸 표의 과목 이름에 tele 하나 더 — through the approved DB workflow runner.
// 지킬 것: 앞 단계가 없으면 멈춤, 이미 있는 줄 그대로, 다른 과목 이름은 여전히 거절, 허용 없는 작업공간·위임 열쇠 거절, 되돌리기 = snapshot 그대로(텔레마케팅 줄이 있으면 멈춤).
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
const version='20270211000000',name='study_tele',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const LONER='20000000-0000-4000-8000-000000000009',WS_C='21000000-0000-4000-8000-000000000009';
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}'), ('${LONER}');
  insert into public.app_workspaces values ('${WS_C}');
  insert into public.app_workspace_members values ('${WS_C}', '${LONER}', 'owner');
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
  create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
    select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
  revoke all on function private.app_my_owner_workspaces() from public; grant execute on function private.app_my_owner_workspaces() to authenticated;
  create table public.app_operator_features(workspace_id uuid not null references public.app_workspaces(id) on delete cascade, feature text not null,
    primary key (workspace_id, feature), constraint app_operator_features_feature_check check (feature in ('calls', 'ai_on', 'full_app')));
  alter table public.app_operator_features enable row level security;
  revoke all on table public.app_operator_features from public, anon, authenticated, service_role;
  create function private.app_workspace_has_feature(p_workspace uuid, p_feature text) returns boolean language sql stable security definer set search_path='' as $$
    select p_workspace is not null and p_feature is not null and private.app_is_workspace_owner(p_workspace)
       and exists (select 1 from public.app_operator_features f where f.workspace_id=p_workspace and f.feature=p_feature) $$;
  create function private.app_my_feature_workspaces(p_feature text) returns setof uuid language sql stable security definer set search_path='' as $$
    select f.workspace_id from public.app_operator_features f where f.feature=p_feature and f.workspace_id in (select private.app_my_owner_workspaces()) $$;
  revoke all on function private.app_workspace_has_feature(uuid,text), private.app_my_feature_workspaces(text) from public;
  grant execute on function private.app_workspace_has_feature(uuid,text), private.app_my_feature_workspaces(text) to authenticated;
  -- 전체 기능 작업공간 둘(서로 못 보는지 보려고 둘), 줄인 이용자 하나(LONER).
  insert into public.app_operator_features values ('${WS_A}','full_app'), ('${WS_B}','full_app'), ('${WS_C}','calls');
  insert into supabase_migrations.schema_migrations(version,name) values ('20261225020000','slim_users_ai_off');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;`;

test('study tele db: plan, dry-run, apply, one more topic only, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'study-tele-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  const migration=await read('supabase/migrations/'+stem+'.sql'),base=await read('supabase/migrations/20270131000000_study_tab.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn,claims){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query("select set_config('request.jwt.claims',$1,true)",[claims?JSON.stringify(claims):'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),loner=fn=>as('authenticated',LONER,fn);
  const delegated=fn=>as('authenticated',OWNER,fn,{sub:OWNER,client_id:'fake-outside-app'});
  const add=(who,ws,topic,item='state')=>who(c=>c.query(`insert into public.app_study(workspace_id,topic,item,body) values ($1,$2,$3,'{"done":{}}') returning rev`,[ws,topic,item]));

  await t.test('stops when the study table step has not been applied',async()=>{
   assert.equal((await run('dry-run','9990')).ok,false);
  });
  await pool.query(base);await pool.query(await read('supabase/migrations/20270131004000_study_ncs.sql'));assert.equal((await run('dry-run','9989')).ok,false);await pool.query(await read('supabase/migrations/20270209000000_study_plant.sql'));await add(owner,WS_A,'plant');await add(owner,WS_A,'ncs');await add(owner,WS_A,'history');await add(owner,WS_A,'speaking','a1');
  const before=(await pool.query(snapshot)).rows,data='select topic,item,body,rev,updated_at from public.app_study order by 1,2',rows=(await pool.query(data)).rows;
  await t.test('before apply the tele topic is refused; precheck is all yes',async()=>{
   await assert.rejects(add(owner,WS_A,'tele'),{code:'23514'});
   for(const r of await readOnly(precheck))if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
  });
  await t.test('plan has no definer function; dry-run leaves schema and history unchanged',async()=>{
   assert.deepEqual(prepareMigration({mode:'apply',version,runId:'1',root}).review.definer,[]);assert.match(toDryRun(migration),/rollback;\s*$/);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply passes postcheck, keeps rows; second apply refused',async()=>{
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.deepEqual((await pool.query(data)).rows,rows);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('owner can keep a tele row; other names, workspaces and tokens stay refused',async()=>{
   assert.equal((await add(owner,WS_A,'tele')).rows[0].rev,1);
   assert.equal((await owner(c=>c.query(`update public.app_study set body='{"done":{"0":1}}',rev=2 where topic='tele' and rev=1`))).rowCount,1);
   for(const topic of ['TELE','tele2','other',''])await assert.rejects(add(owner,WS_A,topic),{code:'23514'},topic);
   await assert.rejects(add(owner,WS_A,'tele','Bad Item'),{code:'23514'});
   await assert.rejects(add(loner,WS_C,'tele'),{code:'42501'});await assert.rejects(add(stranger,WS_A,'tele','x'),{code:'42501'});await assert.rejects(add(delegated,WS_A,'tele','x'),{code:'42501'});
   assert.equal((await stranger(c=>c.query('select 1 from public.app_study'))).rowCount,0);
   for(const role of ['anon','service_role'])await assert.rejects(as(role,'',c=>c.query('select 1 from public.app_study')),{code:'42501'},role);
   await assert.rejects(owner(c=>c.query(`delete from public.app_study where topic='tele'`)),{code:'42501'});
  });
  await t.test('rollback stops while tele rows exist, then returns to the snapshot and keeps the rest',async()=>{
   await assert.rejects(pool.query(rollbackSQL),/STUDY_TELE_ROLLBACK_BLOCKED: rows exist/);await pool.query('rollback');
   await pool.query(`delete from public.app_study where topic='tele'`);
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual((await pool.query(data)).rows,rows);
   await assert.rejects(add(owner,WS_A,'tele'),{code:'23514'});
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});
