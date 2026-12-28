// Fresh local PostgreSQL only. No Supabase or production credentials. 자료는 모두 합성(가상 작업공간·가짜 id).
// 접근 정리 셋을 승인형 DB workflow 실행기로 돌린다(사전 확인 → 시험 적용 → 적용 → 사후 확인 → 짝 rollback → 다시 적용):
// - 20270103000000_event_body_fn_close: 부르는 곳 없는 함수 하나의 실행권 거두기
// - 20270103001000_tg_bot_alert_feature: 봇 알림 표 셋은 봇 기능(tg_bot) 작업공간만
// - 20270103002000_workspace_slug_keep: 작업공간 slug는 만든 뒤 앱 역할로 바꾸지 못함(유일 색인이 없으면 멈춤)
// 지킬 것: 규칙 통과·시험 적용은 아무것도 안 바꿈·두 번째 적용 거절·모양이 다르면 멈춤·되돌리면 앞 모양(실행권은 더 넓어지지 않음).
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
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const FN=['20270103000000','event_body_fn_close'],BOT=['20270103001000','tg_bot_alert_feature'],SLUG=['20270103002000','workspace_slug_keep'];
const U1='10000000-0000-4000-8000-000000000001',U2='10000000-0000-4000-8000-000000000002',U3='10000000-0000-4000-8000-000000000003';
const W1='20000000-0000-4000-8000-000000000001',W2='20000000-0000-4000-8000-000000000002',EV='30000000-0000-4000-8000-000000000001';
const TABLES=['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent'];
// 저장소 원문에서 함수 하나를 꺼낸다(본문은 $$ … $$).
const fnOf=(src,name)=>{const i=src.search(new RegExp('create (or replace )?function '+name.replace('.','\\.')+'\\('));assert.ok(i>=0,name);const a=src.indexOf('$$',i),b=src.indexOf('$$',a+2)+2;return src.slice(i,b)+';';};
const cut=(src,from,to)=>{const i=src.indexOf(from),j=src.indexOf(';',src.indexOf(to,i))+1;assert.ok(i>=0&&j>i,from);return src.slice(i,j);};

test('access tidy db: event-body function closed, bot alert tables feature-only, workspace slug fixed',{timeout:300000},async t=>{
 const [task12a,once,features,alerts]=await Promise.all(['20260925084844_task12a_sole_owner_db','20261219060000_rls_owner_once','20261029090000_operator_features','20261226010000_tgb_alerts'].map(f=>read('supabase/migrations/'+f+'.sql')));
 const fixture=`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create role supabase_read_only_user login bypassrls; grant pg_read_all_data to supabase_read_only_user;
  create schema auth; create schema private; create schema supabase_migrations;
  grant usage on schema public,auth,private to anon,authenticated,service_role;
  create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
  grant execute on function auth.uid() to anon,authenticated,service_role;
  create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
  insert into supabase_migrations.schema_migrations values ('20261226010000','tgb_alerts',null);
  create table public.app_workspaces(id uuid primary key, slug text not null unique, name text not null);
  create table public.app_workspace_members(workspace_id uuid not null references public.app_workspaces(id), user_id uuid not null, role text not null, primary key(workspace_id,user_id));
  create table public.app_events(id uuid primary key, workspace_id uuid not null, body text, updated_at timestamptz);
  create table public.app_operator_features(workspace_id uuid not null, feature text not null, primary key(workspace_id,feature),
    constraint app_operator_features_feature_check check (feature in ('full_app','tg_bot')));
  alter table public.app_operator_features enable row level security;
  ${fnOf(task12a,'private.app_is_workspace_owner')}
  ${fnOf(once,'private.app_my_owner_workspaces')}
  ${fnOf(once,'private.app_my_feature_workspaces')}
  ${fnOf(features,'private.app_workspace_has_feature')}
  revoke all on function private.app_is_workspace_owner(uuid),private.app_my_owner_workspaces(),private.app_my_feature_workspaces(text),private.app_workspace_has_feature(uuid,text) from public;
  grant execute on function private.app_is_workspace_owner(uuid),private.app_my_owner_workspaces(),private.app_my_feature_workspaces(text),private.app_workspace_has_feature(uuid,text) to authenticated;
  alter table public.app_workspaces enable row level security;
  grant select,insert,update,delete on public.app_workspaces to authenticated; grant all on public.app_workspaces to service_role;
  create policy task12a_owner_all on public.app_workspaces for all to authenticated using (id = any (array(select private.app_my_owner_workspaces()))) with check (private.app_is_workspace_owner(id));
  ${fnOf(task12a,'public.app_update_event_body')}
  grant execute on function public.app_update_event_body(uuid,text) to anon,authenticated,service_role;
  create function public.app_synthetic_kept() returns text language sql as $f$ select 'kept' $f$;
  ${cut(alerts,'create table public.app_tg_bot_alert_state','create policy tg_bot_alert_sent_owner_all')}
  insert into public.app_workspaces values ('${W1}','kept-slug-one','가상 하나'),('${W2}','kept-slug-two','가상 둘');
  insert into public.app_workspace_members values ('${W1}','${U1}','owner'),('${W2}','${U2}','owner');
  insert into public.app_operator_features values ('${W1}','tg_bot'),('${W1}','full_app'),('${W2}','full_app');
  insert into public.app_events values ('${EV}','${W1}','처음',now());`;
 const directory=await mkdtemp(join(tmpdir(),'tidy-access-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  let runId=100;
  const run=([version],mode)=>runMigrationPlan(prepareMigration({mode,version,runId:String(++runId),root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,uid,sql,keep=false)=>{const c=await pool.connect();try{await c.query('begin');await c.query(`select set_config('request.jwt.claim.sub',$1,true)`,[uid||'']);if(role)await c.query('set local role '+role);const r=await c.query(sql);await c.query(keep?'commit':'rollback');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const files=async([v,n])=>{const stem=v+'_'+n;const [migration,...rest]=await Promise.all([read(`supabase/migrations/${stem}.sql`),...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read(`docs/${stem}.${k}`))]);const [precheck,postcheck,snapshot,rollback,summary]=rest;return {migration,precheck,postcheck,snapshot,rollback,summary};};
  const no=rows=>rows.filter(r=>r.value==='아니오').map(r=>r.item);
  // 다른 것을 먼저 바꿔 놓고(setup) 적용 원문을 돌리면 아무것도 바꾸지 않고 멈춘다.
  const stops=async(f,re,setup,undo)=>{await pool.query(setup);const c=await pool.connect();try{assert.ok(no(await readOnly(f.precheck)).length,'사전 확인도 아니오: '+setup);await assert.rejects(c.query(f.migration),re,setup);await c.query('rollback');}finally{c.release();await pool.query(undo);}};
  // 규칙 → 사전 확인 → 시험 적용(변화 없음) → 적용 → 사후 확인 → 두 번째 적용 거절.
  const applyAll=async step=>{
   const f=await files(step),before=(await pool.query(f.snapshot)).rows;
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version:step[0],runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');}
   assert.match(toDryRun(f.migration),/rollback;\s*$/);
   const code=f.migration.replace(/--[^\n]*/g,'');assert.doesNotMatch(code,/^\s*grant\b|rtw_|disable row level security|security definer|as permissive/im);
   assert.deepEqual(no(await readOnly(f.precheck)),[]);
   const dry=await run(step,'dry-run');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(f.snapshot)).rows,before);
   const ap=await run(step,'apply');assert.equal(ap.ok,true,ap.summary);
   assert.deepEqual(no(await readOnly(f.postcheck)),[]);
   assert.equal((await run(step,'apply')).ok,false);
   return {f,before};
  };
  const undo=async(f,re)=>{await pool.query(f.rollback);const c=await pool.connect();try{await assert.rejects(c.query(f.rollback),re);await c.query('rollback');}finally{c.release();}};

  await t.test('event body function: closed to every app role, owner and other functions unchanged',async()=>{
   const f=await files(FN),re=/EVENT_BODY_FN_CLOSE_PREREQUISITE_CHANGED/,call=`select public.app_update_event_body('${EV}','고침') v`;
   assert.equal((await as('authenticated',U1,call)).rows[0].v,true);
   await stops(f,re,'alter function public.app_update_event_body(uuid,text) rename to app_synthetic_moved','alter function public.app_synthetic_moved(uuid,text) rename to app_update_event_body');
   await stops(f,re,`create function public.app_update_event_body(p uuid) returns text language sql as $$ select 'x' $$`,'drop function public.app_update_event_body(uuid)');
   await stops(f,re,`create function private.app_synthetic_caller() returns boolean language sql as $$ select public.app_update_event_body(null::uuid,null::text) $$`,'drop function private.app_synthetic_caller()');
   await stops(f,re,'revoke execute on function public.app_update_event_body(uuid,text) from public,authenticated','grant execute on function public.app_update_event_body(uuid,text) to public,authenticated');
   const {before}=await applyAll(FN);
   for(const role of ['anon','authenticated'])await assert.rejects(as(role,U1,call),{code:'42501'},role);
   assert.equal((await as('authenticated',U1,'select public.app_synthetic_kept() v')).rows[0].v,'kept');
   assert.equal((await pool.query(f.snapshot)).rows[0].value.split(':')[0],before[0].value.split(':')[0],'함수 원문 그대로');
   // 되돌리면 로그인 사용자만 다시 부를 수 있다(PUBLIC·anon은 되살아나지 않는다). 그 뒤 다시 적용된다.
   await undo(f,/EVENT_BODY_FN_CLOSE_ROLLBACK_BLOCKED/);
   assert.equal((await as('authenticated',U1,call)).rows[0].v,true);await assert.rejects(as('anon',null,call),{code:'42501'});
   const again=await run(FN,'apply');assert.equal(again.ok,true,again.summary);
  });

  await t.test('bot alert tables: only a workspace with the bot feature reads and writes its own rows',async()=>{
   const f=await files(BOT),re=/TG_BOT_ALERT_FEATURE_PREREQUISITE_CHANGED/;
   const add=ws=>[`insert into public.app_tg_bot_alert_state(workspace_id) values ('${ws}')`,`insert into public.app_tg_bot_alert_items(workspace_id,kind,body,due_at) values ('${ws}','once','가상 알림',now())`,`insert into public.app_tg_bot_alert_sent(workspace_id,alert_key) values ('${ws}','once:abc')`];
   // 고치기 전: 봇 기능이 없는 작업공간도 자기 줄을 넣을 수 있었다.
   for(const sql of add(W2))assert.equal((await as('authenticated',U2,sql)).rowCount,1);
   await stops(f,re,'alter table public.app_tg_bot_alert_items disable row level security','alter table public.app_tg_bot_alert_items enable row level security');
   await stops(f,re,'create policy x on public.app_tg_bot_alert_sent for select to authenticated using (workspace_id is not null)','drop policy x on public.app_tg_bot_alert_sent');
   await stops(f,re,'revoke execute on function private.app_my_feature_workspaces(text) from authenticated','grant execute on function private.app_my_feature_workspaces(text) to authenticated');
   const {before}=await applyAll(BOT);
   for(const sql of add(W2))await assert.rejects(as('authenticated',U2,sql),{code:'42501'},sql);
   for(const sql of add(W1))assert.equal((await as('authenticated',U1,sql,true)).rowCount,1);
   for(const table of TABLES){
    assert.equal((await as('authenticated',U1,`select 1 from public.${table}`)).rowCount,1,table);
    for(const uid of [U2,U3])assert.equal((await as('authenticated',uid,`select 1 from public.${table}`)).rowCount,0,table);
    await assert.rejects(as('anon',null,`select 1 from public.${table}`),{code:'42501'});
   }
   assert.equal((await as('authenticated',U1,`update public.app_tg_bot_alert_items set body='바꿈'`)).rowCount,1);
   assert.equal((await as('authenticated',U1,`delete from public.app_tg_bot_alert_sent`)).rowCount,1);
   // 남의 작업공간 줄은 봇 기능이 있어도 못 넣는다(주인 정책 그대로).
   for(const sql of add(W2))await assert.rejects(as('authenticated',U1,sql),{code:'42501'});
   // 기능 줄을 빼면 바로 닫힌다.
   await pool.query(`delete from public.app_operator_features where feature='tg_bot'`);
   assert.equal((await as('authenticated',U1,'select 1 from public.app_tg_bot_alert_state')).rowCount,0);
   await pool.query(`insert into public.app_operator_features values ('${W1}','tg_bot')`);
   await undo(f,/TG_BOT_ALERT_FEATURE_ROLLBACK_BLOCKED/);assert.deepEqual((await pool.query(f.snapshot)).rows,before);
   const again=await run(BOT,'apply');assert.equal(again.ok,true,again.summary);
  });

  await t.test('workspace slug: fixed for app roles, name and server-made workspaces still work',async()=>{
   const f=await files(SLUG),re=/WORKSPACE_SLUG_KEEP_PREREQUISITE_CHANGED/,change=`update public.app_workspaces set slug='changed' where id='${W2}'`;
   assert.equal((await as('authenticated',U2,change)).rowCount,1);
   await stops(f,re,'alter table public.app_workspaces drop constraint app_workspaces_slug_key','alter table public.app_workspaces add constraint app_workspaces_slug_key unique (slug)');
   await stops(f,re,'alter table public.app_workspaces drop constraint app_workspaces_slug_key; create unique index app_part on public.app_workspaces(slug) where name is not null','drop index public.app_part; alter table public.app_workspaces add constraint app_workspaces_slug_key unique (slug)');
   await stops(f,re,'alter table public.app_workspaces alter column slug drop not null','alter table public.app_workspaces alter column slug set not null');
   await stops(f,re,'alter table public.app_workspaces disable row level security','alter table public.app_workspaces enable row level security');
   const {before}=await applyAll(SLUG);
   await assert.rejects(as('authenticated',U2,change),{code:'42501',message:'WORKSPACE_SLUG_FIXED'});
   await assert.rejects(as('authenticated',U2,`update public.app_workspaces set name='새 이름', slug='changed' where id='${W2}'`),{code:'42501'});
   await assert.rejects(as('service_role',null,change),{code:'42501'});
   // 화면이 고치는 이름, 같은 slug를 함께 보내는 저장, 남의 작업공간(0줄), 서버 함수(소유자)의 만들기는 그대로.
   assert.equal((await as('authenticated',U2,`update public.app_workspaces set name='새 이름' where id='${W2}'`)).rowCount,1);
   assert.equal((await as('authenticated',U2,`update public.app_workspaces set name='새 이름', slug='kept-slug-two' where id='${W2}'`)).rowCount,1);
   assert.equal((await as('authenticated',U2,`update public.app_workspaces set slug='changed' where id='${W1}'`)).rowCount,0);
   assert.equal((await as(null,null,`insert into public.app_workspaces values (gen_random_uuid(),'ws-new','가상 셋')`)).rowCount,1);
   await assert.rejects(as(null,null,`insert into public.app_workspaces values (gen_random_uuid(),'kept-slug-one','겹침')`),{code:'23505'});
   await assert.rejects(as('authenticated',U1,'select private.app_workspace_slug_keep()'),{code:'42501'});
   await undo(f,/WORKSPACE_SLUG_KEEP_ROLLBACK_BLOCKED/);assert.deepEqual((await pool.query(f.snapshot)).rows,before);
   const again=await run(SLUG,'apply');assert.equal(again.ok,true,again.summary);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});
