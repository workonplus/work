// Fresh local PostgreSQL only. No Supabase, pg_cron or production credentials. All data synthetic.
// TGSEND2-주소록휴지통(요청 #4636, 20261227130000_tg_contacts_trash_purge): 함수 1개 + 예약 'web2_tg_contacts_purge' 1개 + 기록 1행.
// 시험 PostgreSQL에는 pg_cron이 없다 → 같은 이름·같은 모양의 가짜 cron 스키마(cron-history-trim-db.test.mjs와 같음).
// 지킬 것: 승인형 계획 통과(apply·dry-run), 사전 확인 모두 예, 30일 지난 휴지통 줄이 있으면 멈춤, 적용 때 줄을 지우지 않음,
//   예약 명령은 휴지통에서 30일 넘은 줄만(휴지통 밖·30일 안은 그대로, 한 번에 500줄), API 역할은 못 부름, 같은 이름 예약이 있으면 멈춤, rollback 두 번.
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
const version='20261227130000',name='tg_contacts_trash_purge',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const setup=`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema private;
  create schema supabase_migrations;
  create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text);
  insert into supabase_migrations.schema_migrations(version,name,statements) values('20261217140000','tg_send_2_db',array['x']);
  create schema cron;
  create table cron.job(jobid bigserial primary key, schedule text not null, command text not null, nodename text default 'localhost', nodeport int default 5432,
    database text default current_database(), username text default current_user, active boolean default true, jobname text unique);
  create table cron.job_run_details(jobid bigint, runid bigserial primary key, job_pid int, database text, username text, command text,
    status text, return_message text, start_time timestamptz, end_time timestamptz);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
    $f$ insert into cron.job(jobname,schedule,command) values(job_name,schedule,command)
        on conflict (jobname) do update set schedule=excluded.schedule, command=excluded.command returning jobid $f$;
  create function cron.unschedule(job_name text) returns boolean language plpgsql as
    $f$ begin delete from cron.job where jobname=job_name; if not found then raise exception 'could not find valid entry for job %', job_name; end if; return true; end $f$;
  select cron.schedule('web2_feed_tick','* * * * *','select 1');
  select cron.schedule('web2_trash_auto_purge','27 19 * * *','select 2');
  create table public.app_tg_contacts(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, kind text not null default 'person', name text, updated_at timestamptz not null default now(), deleted_at timestamptz);
  alter table public.app_tg_contacts enable row level security;
  create table public.app_tg_send_items(id bigserial primary key, contact_id uuid);`;

test('tg contacts trash purge: plan, guards, apply deletes nothing, job removes only rows trashed over 30 days, no API execute, rollback',{timeout:180000},async t=>{
 let cluster,pool,port,password;
 const {default:EmbeddedPostgres}=await import('embedded-postgres');
 const directory=await mkdtemp(join(tmpdir(),'tg-contacts-purge-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));port=sock.address().port;await new Promise(r=>sock.close(r));
 password=randomBytes(24).toString('hex');
 cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 await cluster.initialise();await cluster.start();
 try{
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false,options:'-c cron.timezone=GMT'}));
  await pool.query(setup);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const items=rows=>Object.fromEntries(rows.map(r=>[r.item,r.value]));
  const run=async sql=>{const c=await pool.connect();try{return await c.query(sql);}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const snap=async()=>(await pool.query(snapshot)).rows.map(r=>[r.kind,r.name,r.definition].join(' | ')).join('\n');
  const WS='a0000000-0000-4000-8000-000000000001';
  const add=(label,ago)=>pool.query(`insert into public.app_tg_contacts(workspace_id,name,deleted_at,updated_at) values($1,$2,${ago===null?'null,now()':`now()-interval '${ago}',now()-interval '${ago}'`}) returning id`,[WS,label]).then(r=>r.rows[0].id);
  const names=async()=>(await pool.query('select name from public.app_tg_contacts order by name')).rows.map(r=>r.name);

  await t.test('files: approved plan for apply and dry-run, one schedule, nothing widened, summary 3 lines',()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.flow,'full',mode);assert.deepEqual(plan.review.cron,['web2_tg_contacts_purge']);}
   assert.throws(()=>prepareMigration({mode:'rollback',version,runId:'1',root}),undefined,'rollback');
   assert.equal((migration.match(/^begin;$/gm)||[]).length,1);assert.equal((migration.match(/^commit;$/gm)||[]).length,1);
   assert.equal((migration.match(/insert into supabase_migrations\.schema_migrations/g)||[]).length,1);
   assert.match(migration,/^select cron\.schedule\('web2_tg_contacts_purge', '37 19 \* \* \*', \$cmd\$select private\.app_tg_contacts_trash_purge\(\)\$cmd\$\);$/m);
   const code=[migration,precheck,postcheck,snapshot,rollbackSQL].join('\n').replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/security definer|\bgrant\b|\bto (anon|public|authenticated)\b|disable row level security|create policy|rtw_|extension|vault|https?:\/\//i);
   assert.equal((code.match(/select cron\.schedule\(/g)||[]).length,1,'only one schedule call');
   for(const sql of [precheck,postcheck,snapshot])assert.doesNotMatch(sql.replace(/--.*$/gm,''),/\b(insert|update|delete from|create|drop|alter|begin|commit|perform)\b/i);
   const lines=summary.trim().split('\n');
   assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
  });

  let pre,before;
  await t.test('precheck all yes; rows already past 30 days stop the apply and nothing changes',async()=>{
   const old=await add('가상 옛 줄','31 days');
   assert.equal(items((await pool.query(precheck)).rows)['rows past 30 days'],'1');
   before=await snap();
   await assert.rejects(run(migration),/TG_CONTACTS_PURGE_OLD_ROWS_PRESENT/);
   assert.equal(await snap(),before);
   await pool.query('delete from public.app_tg_contacts where id=$1',[old]);
   pre=items((await pool.query(precheck)).rows);
   for(const k of ['pg_cron ready','cron timezone UTC','contacts table with trash column','no foreign key to contacts','purge function absent','purge job absent','new migration absent'])assert.equal(pre[k],'예',k);
   assert.equal(pre['rows past 30 days'],'0');
  });

  await t.test('apply: one job, other jobs unchanged, no row deleted; postcheck yes; API roles cannot call',async()=>{
   await add('가상 살아 있는 줄',null);await add('가상 휴지통 29일','29 days');
   await run(migration);
   const post=items((await pool.query(postcheck)).rows);
   for(const k of ['purge job 1','purge job schedule 19:37 UTC active','purge job command','purge function present','purge function not callable by API roles','migration recorded'])assert.equal(post[k],'예',k);
   assert.equal(post['other cron jobs hash'],pre['other cron jobs hash']);
   assert.deepEqual(await names(),['가상 살아 있는 줄','가상 휴지통 29일']);
   for(const role of ['anon','authenticated','service_role']){
    const c=await pool.connect();
    try{await c.query('begin');await c.query(`set local role ${role}`);await assert.rejects(c.query('select private.app_tg_contacts_trash_purge()'),/permission denied/,role);}finally{await c.query('rollback');c.release();}
   }
  });

  await t.test('job command deletes only rows trashed over 30 days; live rows, fresh trash and send history stay; 500 a run',async()=>{
   const gone=await add('가상 휴지통 31일','31 days');
   await pool.query('insert into public.app_tg_send_items(contact_id) values($1)',[gone]);
   const cmd=(await pool.query(`select command from cron.job where jobname='web2_tg_contacts_purge'`)).rows[0].command;
   assert.equal((await pool.query(cmd)).rows[0].app_tg_contacts_trash_purge,1);
   assert.deepEqual(await names(),['가상 살아 있는 줄','가상 휴지통 29일']);
   assert.equal((await pool.query('select count(*)::int n from public.app_tg_send_items')).rows[0].n,1,'보낸 기록은 그대로');
   assert.equal((await pool.query(cmd)).rows[0].app_tg_contacts_trash_purge,0);
   // 기기 날짜가 틀려 옛 날짜로 휴지통에 들어온 줄: 서버 시각으로 방금이면 지우지 않는다.
   const wrong=(await pool.query("insert into public.app_tg_contacts(workspace_id,name,deleted_at,updated_at) values($1,'가상 틀린 날짜',now()-interval '90 days',now()) returning id",[WS])).rows[0].id;
   assert.equal((await pool.query(cmd)).rows[0].app_tg_contacts_trash_purge,0);
   await pool.query('delete from public.app_tg_contacts where id=$1',[wrong]);
   await pool.query(`insert into public.app_tg_contacts(workspace_id,name,deleted_at,updated_at) select $1,'가상 묶음',now()-interval '40 days',now()-interval '40 days' from generate_series(1,520)`,[WS]);
   assert.equal((await pool.query(cmd)).rows[0].app_tg_contacts_trash_purge,500);
   assert.equal((await pool.query(cmd)).rows[0].app_tg_contacts_trash_purge,20);
   assert.deepEqual(await names(),['가상 살아 있는 줄','가상 휴지통 29일']);
  });

  await t.test('second apply stops; a same-name job stops even without history and is not changed',async()=>{
   await assert.rejects(run(migration),/TG_CONTACTS_PURGE_PREREQUISITE_CHANGED/);
   await run(rollbackSQL);
   await pool.query(`select cron.schedule('web2_tg_contacts_purge','0 0 * * *','select 1')`);
   await assert.rejects(run(migration),/TG_CONTACTS_PURGE_PREREQUISITE_CHANGED/);
   assert.equal((await pool.query(`select schedule from cron.job where jobname='web2_tg_contacts_purge'`)).rows[0].schedule,'0 0 * * *');
   await pool.query(`select cron.unschedule('web2_tg_contacts_purge')`);
   // 이 표를 가리키는 외래키가 생기면 멈춘다(지우기가 딸린 줄을 건드리지 않게).
   await pool.query('alter table public.app_tg_send_items add constraint t_fk foreign key (contact_id) references public.app_tg_contacts(id) not valid');
   await assert.rejects(run(migration),/TG_CONTACTS_PURGE_PREREQUISITE_CHANGED/);
   await pool.query('alter table public.app_tg_send_items drop constraint t_fk');
   await run(migration);
  });

  await t.test('rollback removes only this job, function and history row, twice ok; snapshot back to before',async()=>{
   await run(rollbackSQL);
   await run(rollbackSQL);
   assert.equal(await snap(),before);
   const again=items((await pool.query(precheck)).rows);
   assert.equal(again['other cron jobs hash'],pre['other cron jobs hash']);
   assert.equal(again['purge job absent'],'예');assert.equal(again['new migration absent'],'예');
   assert.deepEqual(await names(),['가상 살아 있는 줄','가상 휴지통 29일']);
  });
 }finally{
  await closePool(pool);
  if(cluster)await cluster.stop().catch(()=>{});
 }
});
