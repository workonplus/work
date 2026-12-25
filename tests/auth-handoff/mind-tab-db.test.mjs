// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// MIND-TAB DB(20261226130000_mind_tab): 생활 › 마음챙김 칸의 표 넷 — through the approved DB workflow runner.
// 지킬 것: 전체 기능('full_app') 작업공간의 주인만 읽고 씀(허용 없는 이용자는 서버가 거절, 남의 작업공간 0줄·anon·service_role 권한 없음·위임 열쇠 0줄), 글자 수·개수·낱말 상한, 작업공간 못 옮김,
//   통째 지우기는 내 줄만, 작업공간과 함께 사라짐, DEFINER 없음, 되돌리기 = snapshot 그대로(줄이 있으면 멈춤).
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
const version='20261226130000',name='mind_tab',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const LONER='20000000-0000-4000-8000-000000000009',WS_C='21000000-0000-4000-8000-000000000009';
const TABLES=['app_mind_pauses','app_mind_controls','app_mind_moods','app_mind_texts','app_mind_prefs'];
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

test('mind tab db: plan, dry-run, apply, owner only, limits, delete all, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mind-tab-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  const pause=(ws,said='가짜 받은 말')=>[`insert into public.app_mind_pauses(workspace_id,said,review_at) values ($1,$2,now()+interval '10 minutes') returning id`,[ws,said]];
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);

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
  await t.test('owner writes and reads every table',async()=>{
   const id=(await q(owner,...pause(WS_A))).rows[0].id;
   assert.equal((await q(owner,`update public.app_mind_pauses set outcome='edit',final='가짜 고친 답',helped=array['time','write'],first=array['breath'],place='messenger' where id=$1`,[id])).rowCount,1);
   await q(owner,`insert into public.app_mind_controls(workspace_id,day,what,did,next,outside) values ($1,'2026-12-24','가짜 일',array['한 것 하나','한 것 둘'],'작은 것','밖의 것')`,[WS_A]);
   await q(owner,`insert into public.app_mind_moods(workspace_id,day,words,line) values ($1,'2026-12-24',array['calm','tired'],'가짜 한 줄')`,[WS_A]);
   assert.equal((await q(owner,`insert into public.app_mind_moods(workspace_id,day,words) values ($1,'2026-12-24',array['proud']) on conflict (workspace_id,day) do update set words=excluded.words,line='' returning words`,[WS_A])).rows[0].words[0],'proud');
   await q(owner,`insert into public.app_mind_texts(workspace_id,kind,tag,slot,body) values ($1,'phrase','refuse',0,'가짜 내 말')`,[WS_A]);
   await q(owner,`insert into public.app_mind_texts(workspace_id,kind,line_id) values ($1,'line',7)`,[WS_A]);
   await q(owner,`insert into public.app_mind_texts(workspace_id,kind,body,source) values ($1,'own','가짜 구절','가짜 책')`,[WS_A]);
   // 설정: 작업공간마다 한 줄, 기본 꺼짐
   assert.equal((await q(owner,`insert into public.app_mind_prefs(workspace_id) values ($1) returning remind`,[WS_A])).rows[0].remind,false);
   assert.equal((await q(owner,`update public.app_mind_prefs set remind=true where workspace_id=$1`,[WS_A])).rowCount,1);
   await assert.rejects(q(owner,`insert into public.app_mind_prefs(workspace_id) values ($1)`,[WS_A]),{code:'23505'});
   for(const [table,n] of [['app_mind_pauses',1],['app_mind_controls',1],['app_mind_moods',1],['app_mind_texts',3],['app_mind_prefs',1]])assert.equal((await q(owner,'select 1 from public.'+table)).rowCount,n,table);
   await assert.rejects(q(owner,`insert into public.app_mind_texts(workspace_id,kind,line_id) values ($1,'line',7)`,[WS_A]),{code:'23505'});
   await assert.rejects(q(owner,`insert into public.app_mind_texts(workspace_id,kind,tag,slot,body) values ($1,'phrase','refuse',0,'또')`,[WS_A]),{code:'23505'});
  });
  await t.test('other workspace sees and changes nothing; cannot write into it',async()=>{
   await q(stranger,...pause(WS_B,'남의 가짜 말'));
   for(const table of TABLES){
    assert.equal((await q(stranger,'select 1 from public.'+table)).rowCount,table==='app_mind_pauses'?1:0,table);
    assert.equal((await q(loner,'select 1 from public.'+table)).rowCount,0,table);
    assert.equal((await q(loner,'delete from public.'+table)).rowCount,0,table);
   }
   assert.equal((await q(stranger,`update public.app_mind_pauses set said='x' where workspace_id=$1`,[WS_A])).rowCount,0);
   await assert.rejects(q(stranger,...pause(WS_A)),{code:'42501'});
   await assert.rejects(q(stranger,`insert into public.app_mind_moods(workspace_id,day,line) values ($1,'2026-12-01','x')`,[WS_A]),{code:'42501'});
   assert.equal((await q(owner,'select 1 from public.app_mind_pauses')).rowCount,1);
  });
  // MINDBAK(2026-12-25 사용자 결정): 내 기록 백업이 실제로 보내는 조건·차례(record-backup/model.mjs)로 읽어도 주인 것만. 줄 세우는 칸이 표에 있는지도 함께 본다.
  await t.test('record backup reads: same condition and order as the backup list, owner rows only',async()=>{
   const M=await import('../../supabase/functions/record-backup/model.mjs');
   const tables=M.CATEGORIES.find(c=>c.key==='mind').tables;
   assert.deepEqual(tables.map(x=>x.name).sort(),TABLES.filter(x=>x!=='app_mind_prefs').sort());
   const mine={app_mind_pauses:1,app_mind_controls:1,app_mind_moods:1,app_mind_texts:3};
   for(const table of tables){
    const u=new URLSearchParams(M.tableQuery(table,{workspaceId:WS_A,userId:OWNER},{limit:500,offset:0}).split('?')[1]);
    assert.equal(u.get('workspace_id'),'eq.'+WS_A);
    const order=u.get('order').replace(/\.asc$/,'');assert.match(order,/^[a-z_,]+$/);
    const sql='select '+u.get('select')+' from public.'+table.name+' where workspace_id=$1 order by '+order;
    const rows=(await q(owner,sql,[WS_A])).rows;
    assert.equal(rows.length,mine[table.name],table.name);assert.ok(rows.every(r=>r.workspace_id===WS_A),table.name);
    for(const [who,name] of [[stranger,'stranger'],[loner,'loner'],[delegated,'delegated']])assert.equal((await q(who,sql,[WS_A])).rowCount,0,name+' '+table.name);
    assert.equal((await q(owner,sql,[WS_B])).rowCount,0,'owner cannot read another workspace: '+table.name);
   }
  });
  await t.test('a workspace without full_app is refused by the server on every table',async()=>{
   for(const table of TABLES)assert.equal((await q(loner,'select 1 from public.'+table)).rowCount,0,table);
   await assert.rejects(q(loner,...pause(WS_C)),{code:'42501'});
   await assert.rejects(q(loner,`insert into public.app_mind_controls(workspace_id,day,what) values ($1,'2026-12-01','x')`,[WS_C]),{code:'42501'});
   await assert.rejects(q(loner,`insert into public.app_mind_moods(workspace_id,day,line) values ($1,'2026-12-01','x')`,[WS_C]),{code:'42501'});
   await assert.rejects(q(loner,`insert into public.app_mind_texts(workspace_id,kind,line_id) values ($1,'line',1)`,[WS_C]),{code:'42501'});
   await assert.rejects(q(loner,`insert into public.app_mind_prefs(workspace_id,remind) values ($1,true)`,[WS_C]),{code:'42501'});
   await assert.rejects(q(stranger,`insert into public.app_mind_prefs(workspace_id,remind) values ($1,true)`,[WS_A]),{code:'42501'});
   await assert.rejects(q(loner,'select public.app_mind_delete_all()'),{code:'42501',message:'MIND_REFUSED'});
   // 허용이 꺼지면 적어 둔 줄도 그 순간부터 안 보이고 못 고친다(줄은 남는다).
   await pool.query(`delete from public.app_operator_features where workspace_id='${WS_B}'`);
   assert.equal((await q(stranger,'select 1 from public.app_mind_pauses')).rowCount,0);
   assert.equal((await q(stranger,`update public.app_mind_pauses set said='x'`)).rowCount,0);
   await pool.query(`insert into public.app_operator_features values ('${WS_B}','full_app')`);
   assert.equal((await q(stranger,'select 1 from public.app_mind_pauses')).rowCount,1);
  });
  await t.test('anon and service_role have no privilege; delegated client token gets nothing',async()=>{
   for(const role of ['anon','service_role'])for(const table of TABLES){
    for(const sql of ['select 1 from public.'+table,'delete from public.'+table+' where true'])await assert.rejects(as(role,'',c=>c.query(sql)),{code:'42501'},role+' '+table);
   }
   for(const role of ['anon','service_role'])await assert.rejects(as(role,'',c=>c.query('select public.app_mind_delete_all()')),{code:'42501'});
   for(const table of TABLES)assert.equal((await q(delegated,'select 1 from public.'+table)).rowCount,0,table);
   await assert.rejects(q(delegated,...pause(WS_A)),{code:'42501'});
   assert.equal((await q(delegated,`update public.app_mind_pauses set said='x'`)).rowCount,0);
   assert.equal((await q(delegated,`delete from public.app_mind_texts`)).rowCount,0);
   await assert.rejects(q(delegated,'select public.app_mind_delete_all()'),{code:'42501',message:'MIND_REFUSED'});
   await assert.rejects(as('authenticated','',c=>c.query('select public.app_mind_delete_all()')),{code:'42501'});
   await assert.rejects(q(owner,'select private.app_mind_cap()'),{code:'42501'});
  });
  await t.test('owner cannot move a row to another workspace or change its id',async()=>{
   for(const set of [`workspace_id='${WS_B}'`,'id=gen_random_uuid()',"created_at=now()"])await assert.rejects(q(owner,'update public.app_mind_pauses set '+set),{code:'42501'},set);
   await assert.rejects(q(owner,`update public.app_mind_texts set kind='own'`),{code:'42501'});
   await assert.rejects(q(owner,'truncate public.app_mind_texts'),{code:'42501'});
  });
  await t.test('length, count and fixed-word limits are refused by the server',async()=>{
   const bad=[
    [`insert into public.app_mind_pauses(workspace_id,said,review_at) values ($1,repeat('가',2001),now())`],
    [`insert into public.app_mind_pauses(workspace_id,review_at) values ($1,now())`],
    [`insert into public.app_mind_pauses(workspace_id,said,fact,review_at) values ($1,'a',repeat('a',501),now())`],
    [`insert into public.app_mind_pauses(workspace_id,said,place,review_at) values ($1,'a','elsewhere',now())`],
    [`insert into public.app_mind_pauses(workspace_id,said,outcome,review_at) values ($1,'a','sent',now())`],
    [`insert into public.app_mind_pauses(workspace_id,said,helped,review_at) values ($1,'a',array['score'],now())`],
    [`insert into public.app_mind_pauses(workspace_id,said,first,review_at) values ($1,'a',array['breath',null],now())`],
    [`insert into public.app_mind_controls(workspace_id,day,what) values ($1,'2026-12-01','')`],
    [`insert into public.app_mind_controls(workspace_id,day,what,did) values ($1,'2026-12-01','a',array(select 'x' from generate_series(1,11)))`],
    [`insert into public.app_mind_controls(workspace_id,day,what,did) values ($1,'2026-12-01','a',array[repeat('a',2001)])`],
    [`insert into public.app_mind_controls(workspace_id,day,what,outside) values ($1,'2026-12-01','a',repeat('a',501))`],
    [`insert into public.app_mind_moods(workspace_id,day,words) values ($1,'2026-12-02',array['depressed'])`],
    [`insert into public.app_mind_moods(workspace_id,day) values ($1,'2026-12-02')`],
    [`insert into public.app_mind_moods(workspace_id,day,line) values ($1,'2026-12-02',repeat('a',201))`],
    [`insert into public.app_mind_texts(workspace_id,kind,body) values ($1,'own',repeat('a',301))`],
    [`insert into public.app_mind_texts(workspace_id,kind,tag,body) values ($1,'phrase','threat','a')`],
    [`insert into public.app_mind_texts(workspace_id,kind,line_id,body) values ($1,'line',3,'남의 글을 옮겨 적음')`],
    [`insert into public.app_mind_texts(workspace_id,kind,body) values ($1,'note','a')`],
   ];
   for(const [sql] of bad)await assert.rejects(q(owner,sql,[WS_A]),{code:'23514'},sql);
  });
  await t.test('row cap: the 601st short text is refused with a message that carries no content',async()=>{
   await q(owner,`insert into public.app_mind_texts(workspace_id,kind,body) select $1,'own','가짜 '||g from generate_series(1,597) g`,[WS_A]);
   assert.equal((await q(owner,'select 1 from public.app_mind_texts')).rowCount,600);
   await assert.rejects(q(owner,`insert into public.app_mind_texts(workspace_id,kind,body) values ($1,'own','넘침')`,[WS_A]),{code:'54000',message:'MIND_FULL'});
   assert.equal((await q(stranger,`insert into public.app_mind_texts(workspace_id,kind,body) values ($1,'own','남의 것')`,[WS_B])).rowCount,1);
  });
  await t.test('delete all removes only my rows',async()=>{
   assert.equal((await q(owner,'select public.app_mind_delete_all() n')).rows[0].n,604);
   for(const table of TABLES)assert.equal((await q(owner,'select 1 from public.'+table)).rowCount,0,table);
   assert.equal((await q(stranger,'select 1 from public.app_mind_pauses')).rowCount,1);
   assert.equal((await q(stranger,'select 1 from public.app_mind_texts')).rowCount,1);
  });
  await t.test('gone with the workspace (account delete path)',async()=>{
   await pool.query(`insert into public.app_operator_features values ('${WS_C}','full_app')`);
   await q(loner,...pause(WS_C));await q(loner,`insert into public.app_mind_moods(workspace_id,day,line) values ($1,'2026-12-03','x')`,[WS_C]);
   await pool.query(`delete from public.app_workspace_members where workspace_id='${WS_C}'; delete from public.app_workspaces where id='${WS_C}'`);
   for(const table of TABLES)assert.equal((await pool.query(`select 1 from public.${table} where workspace_id='${WS_C}'`)).rowCount,0,table);
  });
  await t.test('no other function reads the tables (sharing and other server paths stay closed)',async()=>{
   const rows=(await pool.query(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prosrc like '%app_mind_%' order by 1`)).rows.map(r=>r.proname);
   assert.deepEqual(rows,['app_mind_cap','app_mind_delete_all']);
  });
  await t.test('rollback stops while rows exist, then returns to the snapshot',async()=>{
   await pool.query(`insert into public.app_mind_prefs(workspace_id,remind) values ('${WS_B}',true)`);
   await assert.rejects(pool.query(rollbackSQL),/MIND_TAB_ROLLBACK_BLOCKED: rows exist/);await pool.query('rollback');
   for(const table of TABLES.filter(t=>t!=='app_mind_prefs'))await pool.query('delete from public.'+table);
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});
