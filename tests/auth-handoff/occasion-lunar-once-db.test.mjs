// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// OCCASIONS(20261229100000_occasion_lunar_once): 음력 생일을 한 번만(해마다 끔)으로도 — through the approved DB workflow runner.
// 지킬 것: 날짜 검사 하나만 넓힘(양력 날짜가 있을 때만), 앞 판 줄·앞 판 화면의 저장은 그대로, 권한·정책 그대로, 되돌리기 = snapshot 그대로(새 모양 줄이 있으면 멈춤).
// 함께 본다(이슈 #5215 화면이 기대는 서버 동작): 사람만 휴지통에 넣어도 이어진 경조사·돈 줄은 남고 꺼내면 그대로, 이은 사람은 못 고치므로 새 줄로 옮기기, 사람 영구 삭제 차례.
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
const version='20261229100000',name='occasion_lunar_once',stem=version+'_'+name;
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
const P='public.app_occasion_people',O='public.app_occasions',M='public.app_occasion_money',TABLES=[P,O,M];

test('occasion lunar once: plan, dry-run, apply, widened date check, same privileges, person trash, move, purge order, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'occasion-lunar-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);await pool.query(await read('supabase/migrations/20261226160000_occasions.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn,claims){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query("select set_config('request.jwt.claims',$1,true)",[claims?JSON.stringify(claims):'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),loner=fn=>as('authenticated',LONER,fn);
  const delegated=fn=>as('authenticated',OWNER,fn,{sub:OWNER,client_id:'fake-outside-app'});
  const q=(who,sql,args)=>who(c=>c.query(sql,args));
  const person=(ws,name='한가람',relation='가짜 동기')=>[`insert into ${P}(workspace_id,name,relation) values ($1,$2,$3) returning id,rev,name,relation`,[ws,name,relation]];
  const occ=(ws,pid,o={})=>[`insert into ${O}(workspace_id,person_id,whose,kind,on_date,at_time,place,memo) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id,rev,place,memo`,[ws,pid,o.whose||(pid?'theirs':'mine'),o.kind||'wedding',o.date||'2027-03-13',o.time||null,o.place||'',o.memo||'']];
  const money=(ws,oid,pid,dir,amount)=>[`insert into ${M}(workspace_id,occasion_id,person_id,dir,amount) values ($1,$2,$3,$4,$5) returning id,rev`,[ws,oid,pid,dir,amount]];
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);
  const bday=(pid,o)=>[`insert into ${O}(workspace_id,person_id,kind,yearly,lunar_month,lunar_day,on_date) values ($1,$2,$3,$4,$5,$6,$7) returning id,rev`,[WS_A,pid,o.kind||'birthday',o.yearly,o.m??9,o.d??15,o.date??null]];
  let pid,pid2;

  await t.test('approval plan and precheck',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.flow,'full');assert.match(toDryRun(migration),/rollback;\s*$/);
   const sql=migration.replace(/--.*$/gm,'');assert.doesNotMatch(sql,/\b(grant|revoke|policy|function|trigger)\b\s+(on|all|execute|public|private)/i);assert.doesNotMatch(sql,/security\s+definer/i);
   for(const r of beforeCheck)if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
  });
  await t.test('before: a lunar row that is not yearly is refused; rows the current screen writes are accepted',async()=>{
   pid=(await q(owner,...person(WS_A))).rows[0].id;pid2=(await q(owner,...person(WS_A,'서다온',''))).rows[0].id;
   await assert.rejects(q(owner,...bday(pid,{yearly:false,date:'2026-10-25'})),{code:'23514'});
   assert.equal((await q(owner,...bday(pid,{yearly:true}))).rowCount,1);
  });
  await t.test('dry-run leaves schema and history unchanged; apply passes postcheck; second apply refused',async()=>{
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('after: only the date check differs from the snapshot',async()=>{
   const now=(await pool.query(snapshot)).rows,key=r=>r.kind+' '+r.name,old=new Map(before.map(r=>[key(r),r.definition]));
   assert.deepEqual(now.filter(r=>old.get(key(r))!==r.definition).map(key),['constraint app_occasions_date_check','history '+version]);
  });
  await t.test('after: lunar once needs a date, still birthdays only; yearly can be turned off and on',async()=>{
   await assert.rejects(q(owner,...bday(pid,{yearly:false})),{code:'23514'});
   await assert.rejects(q(owner,...bday(pid,{yearly:false,date:'2026-10-25',kind:'other'})),{code:'23514'});
   await assert.rejects(q(owner,...bday(pid,{yearly:true,m:13})),{code:'23514'});
   assert.equal((await q(owner,...bday(pid,{yearly:true}))).rowCount,1);
   const id=(await q(owner,...bday(pid,{yearly:false,date:'2026-10-25'}))).rows[0].id;
   assert.equal((await q(owner,`update ${O} set yearly=true,rev=2 where id=$1 and rev=1`,[id])).rowCount,1);
   assert.equal((await q(owner,`update ${O} set yearly=false,on_date='2027-10-14',rev=3 where id=$1 and rev=2`,[id])).rowCount,1);
   assert.equal((await q(owner,`update ${O} set yearly=false,lunar_month=null,lunar_day=null,kind='other',rev=4 where id=$1 and rev=3`,[id])).rowCount,1);
   assert.equal((await q(stranger,`select 1 from ${O}`)).rowCount,0);assert.equal((await q(delegated,`select 1 from ${O}`)).rowCount,0);
  });
  await t.test('a person alone goes to the trash and comes back; linked occasions and received money stay as they were',async()=>{
   const o1=(await q(owner,...occ(WS_A,pid2,{date:'2026-06-13'}))).rows[0].id,mine=(await q(owner,...occ(WS_A,null,{date:'2025-05-24'}))).rows[0].id;
   await q(owner,...money(WS_A,o1,pid2,'out',100000));const gift=(await q(owner,...money(WS_A,mine,pid2,'in',50000))).rows[0].id;
   assert.equal((await q(owner,`update ${P} set deleted_at=now(),rev=2 where id=$1 and rev=1`,[pid2])).rowCount,1);
   assert.equal((await q(owner,`select 1 from ${O} where person_id=$1 and deleted_at is null`,[pid2])).rowCount,1);
   assert.equal((await q(owner,`select 1 from ${M} where person_id=$1`,[pid2])).rowCount,2);
   // 휴지통인 사람의 경조사도 구글 일정 이음은 풀 수 있다
   assert.equal((await q(owner,`update ${O} set cal_id=null,event_id=null,rev=2 where id=$1 and rev=1`,[o1])).rowCount,1);
   assert.equal((await q(owner,`update ${P} set deleted_at=null,rev=3 where id=$1 and rev=2`,[pid2])).rowCount,1);
   assert.equal((await q(owner,`update ${M} set amount=70000,rev=2 where id=$1 and rev=1`,[gift])).rowCount,1);
  });
  await t.test('the linked person cannot be updated; moving is a new row, then the old one through the trash',async()=>{
   const id=(await q(owner,`select id from ${O} where person_id=$1`,[pid2])).rows[0].id;
   await assert.rejects(q(owner,`update ${O} set person_id=$2,rev=rev+1 where id=$1`,[id,pid]),{code:'42501'});
   const nu=(await q(owner,...occ(WS_A,pid,{date:'2026-06-13'}))).rows[0].id;
   await q(owner,...money(WS_A,nu,pid,'out',100000));
   assert.equal((await q(owner,`delete from ${O} where id=$1`,[id])).rowCount,0,'살아 있는 줄은 지워지지 않는다');
   assert.equal((await q(owner,`update ${O} set deleted_at=now(),rev=rev+1 where id=$1`,[id])).rowCount,1);
   assert.equal((await q(owner,`delete from ${O} where id=$1 and deleted_at is not null`,[id])).rowCount,1);
   assert.equal((await q(owner,`select sum(amount)::int s from ${M} where dir='out'`)).rows[0].s,100000,'두 번 세이지 않는다');
  });
  await t.test('purging a person: refused while linked rows remain, done after money and occasions',async()=>{
   await q(owner,`update ${P} set deleted_at=now(),rev=rev+1 where id=$1`,[pid2]);
   await assert.rejects(q(owner,`delete from ${P} where id=$1`,[pid2]),{code:'23503'});
   await q(owner,`delete from ${M} where person_id=$1`,[pid2]);
   assert.equal((await q(owner,`delete from ${P} where id=$1`,[pid2])).rowCount,1);
  });
  await t.test('rollback stops while a lunar-once row exists, then returns to the snapshot',async()=>{
   const id=(await q(owner,...bday(pid,{yearly:false,date:'2026-10-25'}))).rows[0].id;
   await assert.rejects(pool.query(rollbackSQL),/OCCASION_LUNAR_ONCE_ROLLBACK_BLOCKED: rows exist/);await pool.query('rollback');
   await q(owner,`update ${O} set yearly=true,rev=2 where id=$1`,[id]);
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});
