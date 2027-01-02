// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (합성 얼굴).
// PHOTO-사람 안 모으기를 미루기로(20270216000000_photo_people_snooze, 설계 docs/design/photo-people-snooze.md, 이슈 5625번 추가):
// - 미룬 묶음은 목록에서 빠지고, 30일이 지나거나 사진이 3장 늘면 다시 나온다. 다시 미루면 90일. 되돌리면 미루기 전 그대로.
// - 깔린 폰 앱의 정리(hidden_at만 봄)와 서버 상한 정리는 미룬 묶음을 지우지 않는다. 숫자값은 묶음마다 6개까지. 전에 숨긴 묶음은 그대로다.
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
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  create table if not exists public.app_operator_features(workspace_id uuid not null,feature text not null,primary key(workspace_id,feature));
  alter table public.app_operator_features enable row level security;
  revoke all on public.app_operator_features from public,anon,authenticated,service_role;
  create or replace function private.app_workspace_has_feature(p_workspace uuid,p_feature text) returns boolean language sql stable security definer set search_path='' as
   $$ select exists(select 1 from public.app_operator_features f where f.workspace_id=p_workspace and f.feature=p_feature) $$;
  create or replace function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as
   $$ select m.workspace_id from public.app_workspace_members m where m.user_id=(select auth.uid()) and m.role='owner' $$;
  grant execute on function private.app_workspace_has_feature(uuid,text),private.app_my_owner_workspaces() to authenticated;
  alter table public.app_workspace_members enable row level security;
  grant select on public.app_workspace_members to authenticated;
  create policy task12a_member_self_select on public.app_workspace_members for select to authenticated using (user_id = (select auth.uid()));`;
const sameAsProduction=`
  drop policy photo_faces_owner_all on public.app_photo_faces;
  create policy photo_faces_owner_all on public.app_photo_faces for all to authenticated
    using (workspace_id = any (array(select private.app_my_owner_workspaces())))
    with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'photo_people'));`;


const drive=`
  create table public.app_onedrive_connections(workspace_id uuid primary key,index_done_at timestamptz);
  create table public.app_onedrive_folders(workspace_id uuid not null,item_id text not null,parent_id text,enabled boolean not null default true,role text,primary key(workspace_id,item_id));
  create table public.app_onedrive_photos(workspace_id uuid not null,item_id text not null,parent_id text not null,name text not null,taken_day date not null,size_bytes bigint,kind text not null default 'photo',trashed_at timestamptz,primary key(workspace_id,item_id));
  alter table public.app_onedrive_connections enable row level security;alter table public.app_onedrive_folders enable row level security;alter table public.app_onedrive_photos enable row level security;
  revoke all on public.app_onedrive_connections,public.app_onedrive_folders,public.app_onedrive_photos from public,anon,authenticated;
  insert into supabase_migrations.schema_migrations(version,name) values ('20261028220000','photo_menu_index'),('20261209010000','photo_find_fast');
  create table public.app_photo_words(workspace_id uuid,source text,item_key text,hidden_at timestamptz,word_key text);alter table public.app_photo_words enable row level security;
  create table public.app_photo_tags(id uuid,workspace_id uuid,name text);alter table public.app_photo_tags enable row level security;
  create table public.app_photo_tag_items(tag_id uuid,workspace_id uuid,source text,item_key text);alter table public.app_photo_tag_items enable row level security;
  grant select on public.app_photo_words,public.app_photo_tags,public.app_photo_tag_items to authenticated;`;
const STEM='20270216000000_photo_people_snooze',DAY='2026-05-16';

test('photo people snooze: hidden for a while, offered again by time or new photos, never trimmed, owner only',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-snooze-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog(){},onError(){}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  const first=await read('supabase/migrations/20261212040000_photo_people.sql'),from=first.indexOf('create table public.app_photo_people ('),to=first.indexOf('-- 사후 확인: 새 표 3개');
  assert.ok(from>0&&to>from);await pool.query(first.slice(from,to));
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261212040000','photo_people')");
  await pool.query(`insert into public.app_operator_features(workspace_id,feature) values ('${WS_A}','photo_people')`);
  for(const f of ['20261224210000_photo_people_keep_faces','20261224220000_photo_people_merge_clash','20261224230000_photo_people_list'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(drive);
  for(const f of ['20261225000000_photo_people_find','20270113000000_photo_people_small','20270215000000_photo_people_moved'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(sameAsProduction);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(stem,mode,id)=>runMigrationPlan(prepareMigration({mode,version:stem.slice(0,14),runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,fn)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const owner=fn=>as('authenticated',OWNER,fn);
  const rows=async(sql,args)=>(await pool.query(sql,args)).rows,list=(who=owner)=>who(c=>c.query('select public.app_photo_people_list() v')).then(r=>r.rows[0].v),shown=async()=>(await list()).groups.map(g=>g.id);
  const snooze=(g,on=true,who=owner)=>who(c=>c.query('select public.app_photo_people_snooze($1,$2)',[g,on]));
  const group=()=>owner(c=>c.query('insert into public.app_photo_clusters(workspace_id) values ($1) returning id',[WS_A])).then(r=>r.rows[0].id);
  let k=0;const faces=(g,n,day=DAY)=>{const at=k;k+=n;return owner(c=>c.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,quality,state,cluster_id,taken_day) select $1,'phone','ms:'||($2::int+i),0,'{1,1,9,9}',decode(repeat('01',128),'hex'),'sface:1',0.5,'cluster',$3,$4 from generate_series(1,$5::int) i`,[WS_A,at,g,day,n]));};
  const days=async g=>Number((await rows('select round(extract(epoch from snooze_until-now())/86400)::int d from public.app_photo_clusters where id=$1',[g]))[0].d);

  await t.test('plan and flow: passes the workflow rules, dry-run leaves nothing, rollback returns',async()=>{
   assert.equal(prepareMigration({mode:'apply',version:STEM.slice(0,14),runId:'1',root}).flow,'full');
   const summary=await read('docs/'+STEM+'.summary.md');for(const w of ['무엇이 바뀌나','잘못되면','되돌리는 법'])assert.match(summary,new RegExp('^'+w+':','m'));
   const old=await group();await faces(old,3);await owner(c=>c.query('update public.app_photo_clusters set hidden_at=now() where id=$1',[old]));
   const snap=await read('docs/'+STEM+'.snapshot.sql'),before=(await pool.query(snap)).rows;
   for(const r of await readOnly(await read('docs/'+STEM+'.precheck.sql')))assert.equal(r.value,'예',r.item);
   const dry=await run(STEM,'dry-run','1');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snap)).rows,before);
   const first=await run(STEM,'apply','2');assert.equal(first.ok,true,first.summary);for(const r of await readOnly(await read('docs/'+STEM+'.postcheck.sql')))assert.equal(r.value,'예',r.item);
   await pool.query(await read('docs/'+STEM+'.rollback.sql'));assert.deepEqual((await pool.query(snap)).rows,before);assert.equal((await run(STEM,'apply','3')).ok,true);
   assert.equal((await list()).snooze,true);assert.deepEqual(await shown(),[],'전에 숨긴 묶음은 되살리지 않는다');await assert.rejects(snooze(old),/GONE/);
  });
  await t.test('30 days, then 90; comes back when due or when three photos are added; undo returns to before',async()=>{
   const g=await group();await faces(g,4);assert.deepEqual(await shown(),[g]);
   await snooze(g);assert.deepEqual(await shown(),[]);assert.equal(await days(g),30);await snooze(g,false);assert.deepEqual(await shown(),[g]);
   await snooze(g);assert.equal(await days(g),30,'되돌렸으면 다시 처음부터');await faces(g,2);assert.deepEqual(await shown(),[]);await faces(g,1);assert.deepEqual(await shown(),[g],'3장 늘면 다시');
   await snooze(g);assert.equal(await days(g),90);assert.deepEqual(await shown(),[],'다시 미루면 그때 장수부터 센다');
   await pool.query("update public.app_photo_clusters set snooze_until=now()-interval '1 minute' where id=$1",[g]);assert.deepEqual(await shown(),[g],'때가 지나면 다시');
   await pool.query("update public.app_photo_faces set gone_at=now() where cluster_id=$1",[g]);assert.deepEqual(await shown(),[],'사진이 모두 없어졌으면 다시 나오지 않는다');
  });
  await t.test('the installed phone app tidy does not touch it, the row cap does not delete it, six vectors stay',async()=>{
   const g=await group(),other=await group();await faces(g,40,'2001-01-01');await faces(other,40,'2001-01-01');await snooze(g);
   assert.equal((await owner(c=>c.query("select id from public.app_photo_clusters where hidden_at<now()+interval '1 day' and id=$1",[g]))).rows.length,0,'폰 앱 정리 조건(hidden_at)에 걸리지 않는다');
   await pool.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,model_ver,state,cand_person_id,taken_day,created_at) select $1,'onedrive','F'||i,0,'{1,1,9,9}','sface:1','pending',null,'2026-01-01',now()-interval '3 days' from generate_series(1,21000) i`,[WS_A]);
   const r=(await owner(c=>c.query('select public.app_photo_people_trim(null) v'))).rows[0].v;assert.ok(r.gone>0);
   const n=async id=>(await rows('select count(*)::int n,count(embedding)::int v from public.app_photo_faces where cluster_id=$1',[id]))[0];assert.deepEqual(await n(g),{n:40,v:6});
   const size=(await rows("select avg(pg_column_size(f.*)) filter (where embedding is not null)::int v,avg(pg_column_size(f.*)) filter (where embedding is null)::int e from public.app_photo_faces f where cluster_id=$1",[g]))[0];t.diagnostic(`얼굴 줄 숫자값 있음 ${size.v}B · 없음 ${size.e}B → 미룬 묶음 하나에 더 남는 것 ${6*(size.v-size.e)}B`);
  });
  await t.test('owner only, feature only',async()=>{
   const g=await group();await assert.rejects(snooze(g,true,fn=>as('authenticated',STRANGER,fn)),/GONE/);for(const role of ['anon','service_role'])await assert.rejects(snooze(g,true,fn=>as(role,OWNER,fn)),/permission denied/);
   await pool.query('delete from public.app_operator_features where workspace_id=$1',[WS_A]);await assert.rejects(snooze(g),/row-level security/);
  });
 }finally{if(pool)await closePool(pool);await cluster.stop().catch(()=>{});}
});
