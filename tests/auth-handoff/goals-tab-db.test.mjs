// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// GOALS-TAB DB(20261226150000_goals_tab): 생활 › 준비 칸의 표 하나 — through the approved DB workflow runner.
// 지킬 것: 전체 기능('full_app') 작업공간의 주인만 읽고 씀(허용 없는 이용자는 서버가 거절, 남의 작업공간 0줄·anon·service_role 권한 없음·위임 열쇠 0줄),
//   작업공간·틀 못 바꿈, 판 번호는 하나씩만(다른 기기가 먼저 고쳤으면 0줄), 삭제는 휴지통 표시이고 살아 있는 줄은 지워지지 않음, 휴지통 줄은 꺼내기만,
//   이름·내용 크기·줄 수 상한, 작업공간과 함께 사라짐, DEFINER 없음, 되돌리기 = snapshot 그대로(줄이 있으면 멈춤).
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
const version='20261226150000',name='goals_tab',stem=version+'_'+name;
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

test('goals tab db: plan, dry-run, apply, owner only, revision, trash, limits, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'goals-tab-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn,claims){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query("select set_config('request.jwt.claims',$1,true)",[claims?JSON.stringify(claims):'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),loner=fn=>as('authenticated',LONER,fn);
  const delegated=fn=>as('authenticated',OWNER,fn,{sub:OWNER,client_id:'fake-outside-app'});
  const q=(who,sql,args)=>who(c=>c.query(sql,args));
  const add=(ws,name='가짜 목표',template='blank')=>[`insert into public.app_goals(workspace_id,name,template,body) values ($1,$2,$3,'{"now":[{"t":"가짜 할 것"}]}') returning id,rev`,[ws,name,template]];
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);
  let id;

  await t.test('approval plan: expanded rules, full flow, no definer function',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer,[]);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.doesNotMatch(migration,/security\s+definer\s*$/im);
  });
  await t.test('precheck: all yes before apply',()=>{for(const r of beforeCheck)if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);});
  await t.test('dry-run leaves schema and history unchanged',async()=>{
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply passes postcheck; second apply refused',async()=>{
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('owner adds, reads and edits; revision must rise by exactly one',async()=>{
   const row=(await q(owner,...add(WS_A))).rows[0];id=row.id;assert.equal(row.rev,1);
   assert.equal((await q(owner,`update public.app_goals set name='가짜 고친 이름',body='{"now":[]}',rev=2 where id=$1 and rev=1`,[id])).rowCount,1);
   // 다른 기기가 옛 판(1)을 보고 고치면 0줄 — 덮어쓰지 않는다.
   assert.equal((await q(owner,`update public.app_goals set name='옛 기기',rev=2 where id=$1 and rev=1`,[id])).rowCount,0);
   // 판 번호를 올리지 않거나 건너뛰면 서버가 거절한다.
   await assert.rejects(q(owner,`update public.app_goals set name='x' where id=$1`,[id]),{code:'40001',message:'GOAL_STALE'});
   await assert.rejects(q(owner,`update public.app_goals set name='x',rev=9 where id=$1`,[id]),{code:'40001',message:'GOAL_STALE'});
   assert.equal((await q(owner,`update public.app_goals set status='paused',rev=3 where id=$1 and rev=2`,[id])).rowCount,1);
   const got=(await q(owner,'select name,status,rev,updated_at>=created_at ok from public.app_goals')).rows;
   assert.deepEqual(got,[{name:'가짜 고친 이름',status:'paused',rev:3,ok:true}]);
  });
  await t.test('insert cannot set revision, trash mark or times',async()=>{
   for(const col of ['rev','deleted_at','created_at','updated_at'])await assert.rejects(q(owner,`insert into public.app_goals(workspace_id,name,template,${col}) values ($1,'x','blank',${col==='rev'?'7':'now()'})`,[WS_A]),{code:'42501'},col);
  });
  await t.test('other workspace sees and changes nothing; cannot write into it',async()=>{
   await q(stranger,...add(WS_B,'남의 가짜 목표'));
   assert.equal((await q(stranger,'select 1 from public.app_goals')).rowCount,1);
   assert.equal((await q(loner,'select 1 from public.app_goals')).rowCount,0);
   assert.equal((await q(stranger,`update public.app_goals set name='x',rev=rev+1 where workspace_id=$1`,[WS_A])).rowCount,0);
   assert.equal((await q(stranger,`delete from public.app_goals where workspace_id=$1`,[WS_A])).rowCount,0);
   await assert.rejects(q(stranger,...add(WS_A)),{code:'42501'});
   assert.equal((await q(owner,'select 1 from public.app_goals')).rowCount,1);
  });
  await t.test('a workspace without full_app is refused by the server',async()=>{
   await assert.rejects(q(loner,...add(WS_C)),{code:'42501'});
   // 허용이 꺼지면 적어 둔 줄도 그 순간부터 안 보이고 못 고친다(줄은 남는다).
   await pool.query(`delete from public.app_operator_features where workspace_id='${WS_B}'`);
   assert.equal((await q(stranger,'select 1 from public.app_goals')).rowCount,0);
   assert.equal((await q(stranger,`update public.app_goals set name='x',rev=rev+1`)).rowCount,0);
   await pool.query(`insert into public.app_operator_features values ('${WS_B}','full_app')`);
   assert.equal((await q(stranger,'select 1 from public.app_goals')).rowCount,1);
  });
  await t.test('anon and service_role have no privilege; delegated client token gets nothing',async()=>{
   for(const role of ['anon','service_role'])for(const sql of ['select 1 from public.app_goals','delete from public.app_goals where true',`insert into public.app_goals(workspace_id,name,template) values ('${WS_A}','x','blank')`])
    await assert.rejects(as(role,'',c=>c.query(sql)),{code:'42501'},role+' '+sql);
   assert.equal((await q(delegated,'select 1 from public.app_goals')).rowCount,0);
   await assert.rejects(q(delegated,...add(WS_A)),{code:'42501'});
   assert.equal((await q(delegated,`update public.app_goals set name='x',rev=rev+1`)).rowCount,0);
   assert.equal((await q(delegated,`delete from public.app_goals`)).rowCount,0);
   await assert.rejects(q(owner,'select private.app_goal_guard()'),{code:'42501'});
  });
  await t.test('owner cannot move a row to another workspace, change its id, template or times',async()=>{
   for(const set of [`workspace_id='${WS_B}'`,'id=gen_random_uuid()',"template='job'","preset='x'",'created_at=now()','updated_at=now()'])await assert.rejects(q(owner,'update public.app_goals set rev=rev+1,'+set),{code:'42501'},set);
   await assert.rejects(q(owner,'truncate public.app_goals'),{code:'42501'});
  });
  await t.test('delete is the trash: a live row is never removed, a trashed row can only be restored or purged',async()=>{
   assert.equal((await q(owner,'delete from public.app_goals where id=$1',[id])).rowCount,0);
   assert.equal((await q(owner,'select 1 from public.app_goals where id=$1',[id])).rowCount,1);
   // 휴지통으로: 시각은 서버 값(화면이 보낸 옛 시각을 믿지 않는다).
   const trashed=(await q(owner,`update public.app_goals set deleted_at='2001-01-01',rev=4 where id=$1 and rev=3 returning deleted_at>now()-interval '1 minute' fresh`,[id])).rows[0];
   assert.equal(trashed.fresh,true);
   await assert.rejects(q(owner,`update public.app_goals set name='휴지통에서 고침',rev=5 where id=$1`,[id]),{code:'55000',message:'GOAL_IN_TRASH'});
   await assert.rejects(q(owner,`update public.app_goals set body='{}',deleted_at=null,rev=5 where id=$1`,[id]),{code:'55000',message:'GOAL_IN_TRASH'});
   assert.equal((await q(owner,`update public.app_goals set deleted_at=null,rev=5 where id=$1 and rev=4`,[id])).rowCount,1);
   assert.equal((await q(owner,'select name from public.app_goals where id=$1 and deleted_at is null',[id])).rows[0].name,'가짜 고친 이름');
   // 영구 삭제는 휴지통에 든 줄만.
   const other=(await q(owner,...add(WS_A,'가짜 지울 목표'))).rows[0].id;
   await q(owner,`update public.app_goals set deleted_at=now(),rev=2 where id=$1`,[other]);
   assert.equal((await q(stranger,'delete from public.app_goals where id=$1',[other])).rowCount,0);
   assert.equal((await q(owner,'delete from public.app_goals where id=$1',[other])).rowCount,1);
  });
  await t.test('name, pick and body limits are refused by the server',async()=>{
   const bad=[
    [`insert into public.app_goals(workspace_id,name,template) values ($1,'','blank')`],
    [`insert into public.app_goals(workspace_id,name,template) values ($1,' 앞 빈칸','blank')`],
    [`insert into public.app_goals(workspace_id,name,template) values ($1,repeat('가',81),'blank')`],
    [`insert into public.app_goals(workspace_id,name,template) values ($1,'x','project')`],
    [`insert into public.app_goals(workspace_id,name,template,preset) values ($1,'x','exam','Bad Preset')`],
    [`insert into public.app_goals(workspace_id,name,template,status) values ($1,'x','blank','shared')`],
    [`insert into public.app_goals(workspace_id,name,template,body) values ($1,'x','blank','[]')`],
    [`insert into public.app_goals(workspace_id,name,template,body) values ($1,'x','blank',jsonb_build_object('t',repeat('a',100001)))`],
   ];
   for(const [sql] of bad)await assert.rejects(q(owner,sql,[WS_A]),{code:'23514'},sql);
   await assert.rejects(q(owner,`update public.app_goals set status='public',rev=rev+1 where id=$1`,[id]),{code:'23514'});
  });
  await t.test('row cap: the 201st goal is refused with a message that carries no content',async()=>{
   await q(owner,`insert into public.app_goals(workspace_id,name,template) select $1,'가짜 '||g,'blank' from generate_series(1,199) g`,[WS_A]);
   assert.equal((await q(owner,'select 1 from public.app_goals')).rowCount,200);
   await assert.rejects(q(owner,...add(WS_A,'넘침')),{code:'54000',message:'GOAL_FULL'});
   assert.equal((await q(stranger,...add(WS_B,'남의 것'))).rowCount,1);
  });
  await t.test('gone with the workspace (account delete path), live rows included',async()=>{
   await pool.query(`insert into public.app_operator_features values ('${WS_C}','full_app')`);
   await q(loner,...add(WS_C));
   await pool.query(`delete from public.app_workspace_members where workspace_id='${WS_C}'; delete from public.app_workspaces where id='${WS_C}'`);
   assert.equal((await pool.query(`select 1 from public.app_goals where workspace_id='${WS_C}'`)).rowCount,0);
  });
  await t.test('no other function reads the table (sharing and other server paths stay closed)',async()=>{
   const rows=(await pool.query(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prosrc like '%app_goals%' order by 1`)).rows.map(r=>r.proname);
   assert.deepEqual(rows,['app_goal_guard']);
  });
  await t.test('rollback stops while rows exist (trashed ones too), then returns to the snapshot',async()=>{
   await assert.rejects(pool.query(rollbackSQL),/GOALS_TAB_ROLLBACK_BLOCKED: rows exist/);await pool.query('rollback');
   await pool.query('delete from public.app_goals');
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});
