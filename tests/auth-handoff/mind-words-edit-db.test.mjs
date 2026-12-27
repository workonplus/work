// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// MIND-고치기 DB(20261229110000_mind_words_edit): 오늘 마음 낱말·말해보기 예시를 더하고 고치고 지운 것을 담게 두 검사를 넓힘 — through the approved DB workflow runner.
// 지킬 것: 있던 줄 그대로(먼저 들어가도 지금 화면이 도는 꼴 모두 받음), 새 꼴 받기·넘치는 꼴 거절, 주인만(남의 작업공간·허용 없는 이용자·위임 열쇠 0줄), 백업이 새 줄도 담음,
//   되돌리기 = snapshot 그대로(새 꼴 줄이 있으면 멈춤).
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
const version='20261229110000',name='mind_words_edit',stem=version+'_'+name;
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

test('mind words edit db: plan, dry-run, apply, old and new shapes, owner only, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mind-words-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  await pool.query(await read('supabase/migrations/20261226130000_mind_tab.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn,claims){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query("select set_config('request.jwt.claims',$1,true)",[claims?JSON.stringify(claims):'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),loner=fn=>as('authenticated',LONER,fn);
  const delegated=fn=>as('authenticated',OWNER,fn,{sub:OWNER,client_id:'fake-outside-app'});
  const q=(who,sql,args)=>who(c=>c.query(sql,args));
  // 앞 단계 표에 이미 적은 줄(지금 화면이 쓰는 꼴 모두)
  await q(owner,`insert into public.app_mind_texts(workspace_id,kind,tag,slot,body) values ($1,'phrase','refuse',0,'가짜 내 말'),($1,'phrase','ask',null,'가짜 내 문장')`,[WS_A]);
  await q(owner,`insert into public.app_mind_texts(workspace_id,kind,line_id) values ($1,'line',7)`,[WS_A]);
  await q(owner,`insert into public.app_mind_texts(workspace_id,kind,body,source) values ($1,'own','가짜 구절','가짜 책')`,[WS_A]);
  await q(owner,`insert into public.app_mind_moods(workspace_id,day,words,line) values ($1,'2026-12-24',array['calm','tired'],'가짜 한 줄'),($1,'2026-12-23','{}','글만')`,[WS_A]);
  await q(stranger,`insert into public.app_mind_moods(workspace_id,day,words) values ($1,'2026-12-24',array['proud'])`,[WS_B]);
  const rowsOf=async()=>(await pool.query(`select to_jsonb(t) r from public.app_mind_texts t union all select to_jsonb(m) from public.app_mind_moods m order by 1`)).rows;
  const before=(await pool.query(snapshot)).rows,kept=await rowsOf();
  const word=(body,slot=null)=>[`insert into public.app_mind_texts(workspace_id,kind,slot,body) values ($1,'word',$2,$3) returning id`,[WS_A,slot,body]];

  await t.test('approval plan: accepted, no definer function; precheck all yes',async()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.flow,'full');assert.deepEqual(plan.review?.definer||[],[]);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   for(const r of await readOnly(precheck))if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
  });
  await t.test('before apply the new shapes are refused (why the screen PR waits)',async()=>{
   await assert.rejects(q(owner,...word('든든함')),{code:'23514'});
   await assert.rejects(q(owner,`insert into public.app_mind_moods(workspace_id,day,words) values ($1,'2026-12-20',array['든든함'])`,[WS_A]),{code:'23514'});
  });
  await t.test('dry-run leaves schema, history and rows unchanged',async()=>{
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await rowsOf(),kept);
  });
  await t.test('apply passes postcheck, changes no row; second apply refused',async()=>{
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.deepEqual(await rowsOf(),kept);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('current screen keeps working: every shape it writes is still accepted',async()=>{
   await q(owner,`insert into public.app_mind_texts(workspace_id,kind,tag,slot,body) values ($1,'phrase','pause',1,'가짜')`,[WS_A]);
   await q(owner,`insert into public.app_mind_moods(workspace_id,day,words) values ($1,'2026-12-22',array['lonely','low'])`,[WS_A]);
   assert.equal((await q(owner,`update public.app_mind_moods set words=array['angry'],line='' where day='2026-12-22'`)).rowCount,1);
  });
  await t.test('my words: add, edit, remove a built-in for good, one row per built-in',async()=>{
   const id=(await q(owner,...word('든든함'))).rows[0].id;
   assert.equal((await q(owner,`update public.app_mind_texts set body='든든' where id=$1`,[id])).rowCount,1);
   const base=(await q(owner,...word('편안함',0))).rows[0].id;
   assert.equal((await q(owner,`update public.app_mind_texts set body=null where id=$1`,[base])).rowCount,1);
   await q(owner,...word(null,3));
   await assert.rejects(q(owner,...word('또',0)),{code:'23505'});
   assert.equal((await q(owner,`delete from public.app_mind_texts where id=$1`,[id])).rowCount,1);
   await q(owner,`insert into public.app_mind_texts(workspace_id,kind,tag,slot,body) values ($1,'phrase','ask',34,null)`,[WS_A]);
   await q(owner,`insert into public.app_mind_moods(workspace_id,day,words) values ($1,'2026-12-21',array['든든함','calm'])`,[WS_A]);
  });
  await t.test('limits are still refused by the server',async()=>{
   const bad=[`insert into public.app_mind_texts(workspace_id,kind,body) values ($1,'word',repeat('가',21))`,`insert into public.app_mind_texts(workspace_id,kind,body) values ($1,'word','')`,
    `insert into public.app_mind_texts(workspace_id,kind) values ($1,'word')`,`insert into public.app_mind_texts(workspace_id,kind,slot,body) values ($1,'word',1000,'가')`,
    `insert into public.app_mind_texts(workspace_id,kind,tag,body) values ($1,'word','ask','가')`,`insert into public.app_mind_texts(workspace_id,kind,body,source) values ($1,'word','가','x')`,
    `insert into public.app_mind_texts(workspace_id,kind,tag) values ($1,'phrase','ask')`,`insert into public.app_mind_texts(workspace_id,kind,body) values ($1,'phrase','가')`,
    `insert into public.app_mind_texts(workspace_id,kind,tag,slot,body) values ($1,'phrase','threat',40,'가')`,`insert into public.app_mind_texts(workspace_id,kind,tag,slot,body) values ($1,'phrase','ask',40,repeat('가',201))`,
    `insert into public.app_mind_texts(workspace_id,kind) values ($1,'own')`,`insert into public.app_mind_texts(workspace_id,kind) values ($1,'line')`,`insert into public.app_mind_texts(workspace_id,kind,line_id,body) values ($1,'line',3,'x')`,
    `insert into public.app_mind_moods(workspace_id,day,words) values ($1,'2026-11-01',array['가',null])`,`insert into public.app_mind_moods(workspace_id,day,words) values ($1,'2026-11-01',array[''])`,
    `insert into public.app_mind_moods(workspace_id,day,words) values ($1,'2026-11-01',array(select '가'||g from generate_series(1,31) g))`,`insert into public.app_mind_moods(workspace_id,day,words) values ($1,'2026-11-01',array[repeat('가',601)])`,
    `insert into public.app_mind_moods(workspace_id,day) values ($1,'2026-11-01')`];
   for(const sql of bad)await assert.rejects(q(owner,sql,[WS_A]),{code:'23514'},sql);
  });
  await t.test('still owner only: another workspace, no full_app, delegated token, anon, service_role',async()=>{
   for(const table of ['app_mind_texts','app_mind_moods']){
    assert.equal((await q(stranger,`select 1 from public.${table} where workspace_id=$1`,[WS_A])).rowCount,0,table);
    assert.equal((await q(loner,'select 1 from public.'+table)).rowCount,0,table);
    assert.equal((await q(delegated,'select 1 from public.'+table)).rowCount,0,table);
    for(const role of ['anon','service_role'])await assert.rejects(as(role,'',c=>c.query('select 1 from public.'+table)),{code:'42501'},role);
   }
   await assert.rejects(q(stranger,...word('남의 낱말')),{code:'42501'});await assert.rejects(q(delegated,...word('위임')),{code:'42501'});
   await assert.rejects(q(loner,`insert into public.app_mind_texts(workspace_id,kind,body) values ($1,'word','가')`,[WS_C]),{code:'42501'});
  });
  await t.test('record backup carries the new rows with the list it already has (no backup change needed)',async()=>{
   const M=await import('../../supabase/functions/record-backup/model.mjs'),table=M.CATEGORIES.find(c=>c.key==='mind').tables.find(x=>x.name==='app_mind_texts');
   const u=new URLSearchParams(M.tableQuery(table,{workspaceId:WS_A,userId:OWNER},{limit:500,offset:0}).split('?')[1]);
   const rows=(await q(owner,'select '+u.get('select')+' from public.app_mind_texts where workspace_id=$1',[WS_A])).rows;
   assert.equal(rows.filter(r=>r.kind==='word').length,2);assert.ok(rows.some(r=>r.kind==='phrase'&&r.slot===34&&r.body===null));
  });
  await t.test('rollback stops while rows of the new shape exist, then returns to the snapshot',async()=>{
   await assert.rejects(pool.query(rollbackSQL),/MIND_WORDS_EDIT_ROLLBACK_BLOCKED: rows of the new shape exist/);await pool.query('rollback');
   await pool.query(`delete from public.app_mind_texts where kind='word' or body is null and kind='phrase'`);
   await assert.rejects(pool.query(rollbackSQL),/rows of the new shape exist/);await pool.query('rollback');
   await pool.query(`delete from public.app_mind_moods where day='2026-12-21'`);
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});
