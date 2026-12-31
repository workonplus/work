// Fresh local PostgreSQL only. No Supabase, pg_cron or production credentials. All data synthetic.
// 20270205000000_db_size_guard(요청 #4954, SQL Editor 전용): 잦은 예약 셋의 명령을 함수 한 줄로, 실행 기록 하루, 5MB 넘는 백업 사본 3일, 크기 기록·한도 알림.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
const version='20270205000000',stem=version+'_db_size_guard';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const OP='00000000-0000-4000-8000-000000000001',OTHER='00000000-0000-4000-8000-000000000002';
const JOBS=[['web2_feed_tick','supabase/migrations/20261106070000_feed_cron_schedule.sql','app_feed_tick'],['web2_tgb_alert_tick','supabase/migrations/20261226010100_tgb_alert_cron.sql','app_tgb_alert_tick'],
 ['web2_tg_contacts_auto_tick','supabase/migrations/20270107001000_tg_contacts_auto_cron.sql','app_tg_contacts_auto_tick'],['web2_cron_history_trim','supabase/migrations/20261124220000_cron_history_trim.sql',null]];
const setup=`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text);
  create schema cron;
  create table cron.job(jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
  create function cron.schedule(text,text,text) returns bigint language sql as 'insert into cron.job(jobname,schedule,command) values($1,$2,$3) returning jobid';
  create function cron.unschedule(text) returns boolean language sql as 'delete from cron.job where jobname=$1 returning true';
  create table cron.job_run_details(runid bigserial primary key, jobid bigint, command text, status text, start_time timestamptz, end_time timestamptz);
  create schema private; create schema ops_backup; create schema vault; create schema net;
  create table private.app_ops_backup_seen(name text primary key, first_seen_at timestamptz not null default now());
  create function public.app_news_prune(timestamptz, integer) returns integer language sql as 'select 0';
  create function public.app_news_trim_bodies(timestamptz, integer) returns integer language sql as 'select 0';
  create function public.app_outside_prune(timestamptz, integer) returns integer language sql as 'select 0';
  -- 예약 셋이 부르는 것들(부른 것을 적기만 한다)
  create table public.calls(at bigserial, what text);
  create table vault.decrypted_secrets(name text, decrypted_secret text);
  insert into vault.decrypted_secrets values('web2_feed_cron',repeat('a',64)),('web2_tgb_tick',repeat('b',64)),('web2_tg_contacts_tick',repeat('c',64)),('web2_feed_project_url','https://abcdefghijabcdefghij.supabase.co');
  create function net.http_post(url text, body jsonb, params jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as $$insert into public.calls(what) values('post '||$1) returning 7::bigint$$;
  create table net._http_response(id bigint, status_code integer, content text); insert into net._http_response values(5,200,'{}');
  create table public.app_feed_jobs(id uuid, state text, request_id bigint); insert into public.app_feed_jobs values(gen_random_uuid(),'sent',5);
  create function private.app_feed_settle(bigint,integer,text) returns void language sql as $$insert into public.calls(what) values('settle '||$1||' '||$2)$$;
  create function private.app_feed_tidy() returns void language sql as $$insert into public.calls(what) values('tidy')$$;
  create function private.app_feed_claim(text) returns jsonb language sql as $$select case when $1='news' then '{"id":"00000000-0000-4000-8000-00000000000a","action":"run","body":{}}'::jsonb end$$;
  create function private.app_feed_sent(uuid,bigint) returns void language sql as $$insert into public.calls(what) values('sent '||$2)$$;
  create function public.app_tg_bot_alerts_wake() returns jsonb language sql as $$select '["x"]'::jsonb$$;
  create function private.app_tg_contacts_auto_next() returns uuid language sql as $$select gen_random_uuid()$$;
  create table private.features(ws uuid, f text); insert into private.features values('${OP}','dev_inbox'),('${OP}','tg_bot'),('${OTHER}','tg_bot');
  create function private.app_workspace_has_feature(uuid,text) returns boolean language sql as 'select exists(select 1 from private.features where ws=$1 and f=$2)';
  create table public.app_tg_bot_links(workspace_id uuid, enabled boolean, tg_chat_id bigint); insert into public.app_tg_bot_links values('${OP}',true,1),('${OTHER}',true,2);
  create table public.app_tg_bot_alert_state(workspace_id uuid, wake_at timestamptz); insert into public.app_tg_bot_alert_state values('${OP}',now()+interval '3 days'),('${OTHER}',now()+interval '3 days');
  create table public.app_tg_bot_alert_items(id uuid default gen_random_uuid(), workspace_id uuid, kind text, body text check(char_length(body) between 1 and 200), due_at timestamptz, state text default 'waiting');`;

test('db size guard: 같은 일을 하는 짧은 예약, 실행 기록 하루, 큰 사본 3일, 450·480 한 번씩, 되돌리기',{timeout:120000},async t=>{
 const {default:EmbeddedPostgres}=await import('embedded-postgres');
 const directory=await mkdtemp(join(tmpdir(),'db-size-guard-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex');
 const cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
 await cluster.initialise();await cluster.start();let pool;
 try{
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  const run=async sql=>{const c=await pool.connect();try{return await c.query(sql);}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const rows=async(sql,v)=>(await pool.query(sql,v)).rows,kv=async sql=>Object.fromEntries((await rows(sql)).map(r=>[r.item,r.value]));
  await pool.query(setup);
  const old=[];
  for(const [job,file] of JOBS){const m=(await read(file)).match(new RegExp(`cron\\.schedule\\('${job}', '([^']+)',\\s*\\$cmd\\$([\\s\\S]*?)\\$cmd\\$\\);`));old.push([job,m[1],m[2]]);await pool.query('select cron.schedule($1,$2,$3)',[job,m[1],m[2]]);}
  await pool.query((await read('supabase/migrations/20261217130000_db_size_trim.sql')).match(/create or replace function private\.app_retention_daily\(\)[\s\S]*?\$retention\$;/)[0]);
  const [migration,precheck,postcheck,snapshot,rollback,summary]=await Promise.all([read('supabase/migrations/'+stem+'.sql'),...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k))]);

  await t.test('파일: SQL Editor 전용, 확인 셋은 읽기만, 요약 3줄, 권한을 주는 글·rtw 없음',()=>{
   for(const mode of ['apply','dry-run'])assert.throws(()=>prepareMigration({mode,version,runId:'1',root}));
   assert.equal((migration.match(/^begin;$/gm)||[]).length,1);assert.match(migration.trim(),/commit;$/);
   assert.doesNotMatch(migration.replace(/--.*$/gm,'').replace(/array\['#4954[\s\S]*?'\]/,''),/\bgrant\b|security definer|create policy|rtw_|drop index/i);
   for(const sql of [precheck,postcheck,snapshot])assert.doesNotMatch(sql.replace(/--.*$/gm,'').replace(/'[^']*'/g,"''"),/\b(insert|update|delete|create|drop|alter|begin|commit|perform)\b/i);
   assert.deepEqual(summary.trim().split('\n').map(l=>l.split(':')[0]),['무엇이 바뀌나','잘못되면','되돌리는 법']);
  });
  await t.test('명령이나 정리 함수가 저장소와 다르면 멈춘다',async()=>{
   const pre=await kv(precheck);for(const [k,v] of Object.entries(pre))if(!/MB|over 5/.test(k))assert.equal(v,'예',k);
   await pool.query(`update cron.job set command=command||'x' where jobname='web2_feed_tick'`);
   await assert.rejects(run(migration),/DB_SIZE_GUARD_PREREQUISITE_CHANGED/);assert.equal((await kv(precheck))['web2_feed_tick as in repository'],'아니오');
   await pool.query(`update cron.job set command=left(command,-1) where jobname='web2_feed_tick'`);
  });
  await t.test('적용: 새 예약이 옛 예약과 같은 일을 하고, 붙여 넣기로 줄 끝이 바뀐 명령도 같은 것으로 본다',async()=>{
   const did=async sql=>{await pool.query('truncate public.calls');await pool.query(sql);return (await rows('select what from public.calls order by at')).map(r=>r.what);};
   const before=[];for(const [,,cmd] of old.slice(0,3))before.push(await did(cmd));
   assert.deepEqual(before[0],['settle 5 200','tidy','post https://abcdefghijabcdefghij.supabase.co/functions/v1/news-feed?action=run','sent 7']);
   await pool.query(`update cron.job set command=replace(command,chr(10),chr(13)||chr(10)) where jobname='web2_tgb_alert_tick'`);
   await run(migration);
   for(const [i,[job,when,f]] of old.slice(0,3).map((o,i)=>[i,[o[0],o[1],JOBS[i][2]]])){
    const [j]=await rows('select schedule,command from cron.job where jobname=$1',[job]);assert.deepEqual(j,{schedule:when,command:`select private.${f}()`});
    assert.deepEqual(await did(j.command),before[i],job);
   }
   const post=await kv(postcheck);for(const [k,v] of Object.entries(post))if(!/MB|over 5|days recorded/.test(k))assert.equal(v,'예',k);
   await assert.rejects(run(migration),/DB_SIZE_GUARD_PREREQUISITE_CHANGED/);
  });
  await t.test('실행 기록: 성공은 하루, 실패는 이레, 도는 중인 것은 그대로',async()=>{
   await pool.query(`insert into cron.job_run_details(command,status,end_time) select 'c',s,now()-d*interval '1 day' from (values('succeeded',0.5),('succeeded',1.5),('failed',1.5),('failed',8)) v(s,d); insert into cron.job_run_details(command,status) values('c','running')`);
   await pool.query((await rows(`select command from cron.job where jobname='web2_cron_history_trim'`))[0].command);
   assert.deepEqual((await rows('select status from cron.job_run_details order by runid')).map(r=>r.status),['succeeded','failed','running']);
  });
  await t.test('매일 정리: 5MB 넘는 사본은 3일, 작은 것은 7일, 기록 없는 것은 남긴다. 끝에 크기를 적는다',async()=>{
   for(const [n,big,days,rec] of [['20261201000000_a_1',true,4,true],['20261202000000_b_1',true,2,true],['20261203000000_c_1',false,4,true],['20261204000000_d_1',false,8,true],['20261205000000_e_1',true,9,false]]){
    await pool.query(`create table ops_backup."${n}"(a text); insert into ops_backup."${n}" select repeat('x',900) from generate_series(1,${big?7000:1})`);
    await pool.query(`insert into private.app_ops_backup_seen values($1, now()-$2*interval '1 day')`,[n,days]);if(rec)await pool.query('insert into supabase_migrations.schema_migrations(version) values($1)',[n.slice(0,14)]);
   }
   const [{r}]=await rows('select private.app_retention_daily() r');assert.equal(r.backups,2);assert.equal(r.size.alerts,0);
   assert.deepEqual((await rows(`select left(relname,14) v from pg_class where relnamespace='ops_backup'::regnamespace and relkind='r' order by 1`)).map(x=>x.v),['20261202000000','20261203000000','20261205000000']);
   const [d]=await rows('select size_mb,told,jsonb_array_length(top) n from private.app_db_size_days');assert.ok(d.size_mb>0&&d.told===0&&d.n===5);
  });
  await t.test('알림: 450·480에서 한 번씩, 운영자에게만, 아침 9시, 내려갔다 다시 넘으면 또 한 번. 봇이 꺼져 있으면 다음 날 다시 본다',async()=>{
   const day=async mb=>{await pool.query('update private.app_db_size_days set day=day-1');return (await rows('select private.app_db_size_watch($1) r',[mb]))[0].r;};
   assert.deepEqual([(await day(449)).alerts,(await day(450)).alerts,(await day(479)).alerts,(await day(445)).alerts,(await day(451)).alerts],[0,1,0,0,0]);
   const items=await rows(`select workspace_id,kind,body,to_char(due_at at time zone 'Asia/Seoul','HH24:MI') h,due_at>now() later from public.app_tg_bot_alert_items`);
   assert.equal(items.length,1);assert.deepEqual([items[0].workspace_id,items[0].kind,items[0].h,items[0].later],[OP,'once','09:00',true]);assert.match(items[0].body,/450MB/);
   const woke=await rows(`select workspace_id,wake_at<now()+interval '25 hours' soon from public.app_tg_bot_alert_state order by 1`);assert.deepEqual(woke.map(w=>w.soon),[true,false]);
   assert.deepEqual([(await day(480)).alerts,(await day(495)).alerts,(await day(439)).alerts,(await day(485)).alerts],[1,0,0,1]);
   await day(400);await pool.query('update public.app_tg_bot_links set enabled=false');assert.deepEqual(await day(460),{mb:460,told:0,alerts:0});
   await pool.query('update public.app_tg_bot_links set enabled=true');assert.equal((await day(460)).alerts,1);
  });
  await t.test('크기 재기가 실패해도 정리는 남는다. API 역할은 부르지도 읽지도 못한다',async()=>{
   await pool.query('alter table private.app_db_size_days rename to x');const [{r}]=await rows('select private.app_retention_daily() r');assert.equal(r.size.error,'42P01');await pool.query('alter table private.x rename to app_db_size_days');
   for(const role of ['anon','authenticated','service_role'])for(const sql of ['select private.app_db_size_watch()','select private.app_feed_tick()','select * from private.app_db_size_days'])await assert.rejects(run(`begin; set local role ${role}; ${sql}; commit;`),/permission denied/);
  });
  await t.test('되돌리기: 예약·정리 함수가 처음과 같고 다시 적용할 수 있다',async()=>{
   await run(rollback);
   assert.deepEqual((await rows('select jobname,schedule,command from cron.job order by jobname')).map(r=>[r.jobname,r.schedule,r.command]),[...old].sort((a,b)=>a[0]<b[0]?-1:1));
   assert.equal((await rows(`select to_regclass('private.app_db_size_days') t`))[0].t,null);await assert.rejects(run(rollback),/not applied/);
   await run(migration);
  });
 }finally{await closePool(pool);await cluster.stop();}
});
