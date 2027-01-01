// Fresh local PostgreSQL only. No Supabase, pg_cron or production credentials. All data synthetic.
// 20270208000000_db_size_alert_cron_owner(요청 #4954 뒤 고침): 로그인이 없는 예약에서도 DB 크기 알림이 들어가고, 봇이 보내러 갈 때까지 막히지 않는다.
// 앞 시험(db-size-guard-db)은 private.app_workspace_has_feature를 '허용 표만 보는' 가짜로 두어 이 고장을 보지 못했다.
//   그래서 여기서는 주인 확인·허용 확인·봇 깨우기 함수와 알림 표를 모두 저장소 migration에서 떼어 온 진짜로 쓰고, 최고 권한이 아닌 표 주인으로 접속한다(RLS가 켜진 그대로).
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
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270208000000',stem=version+'_db_size_alert_cron_owner';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
// 작업공간 넷: 운영자(둘 다 허용) · tg_bot만 · dev_inbox만 · 허용 줄 없음. 모두 봇을 켜고 방을 묶어 두었다.
const [OP,BOT_ONLY,INBOX_ONLY,NONE]=[1,2,3,4].map(id),userOf=ws=>ws.replace(/^0{8}/,'10000000');
const TOLD='operator can be told (bot on, dev_inbox and tg_bot rows)';

// 저장소 migration에서 함수·표 한 덩어리를 원문 그대로 떼어 온다.
async function piece(file,start,end){const s=await read('supabase/migrations/'+file+'.sql'),a=s.indexOf(start);assert.ok(a>=0,start);const b=s.indexOf(end,a);assert.ok(b>=0,end);return s.slice(a,b+end.length)+'\n';}
const BOT='20261226000000_tg_bot_db',ALERTS='20261226010000_tgb_alerts',GUARD='20270205000000_db_size_guard';

test('db size alert: 로그인 없는 예약에서도 한 줄, 되풀이해도 한 줄, 허용 줄 없는 곳에는 없음, 봇이 깰 때까지 이어짐',{timeout:120000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'db-size-alert-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex');
 const cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
 await cluster.initialise();await cluster.start();let boss,pool;
 try{
  const connect=user=>trackPool(new pg.Pool({host:'127.0.0.1',port,user,password,database:'postgres',ssl:false}));
  boss=connect('postgres');
  await boss.query(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
   create role supabase_read_only_user nologin bypassrls; grant pg_read_all_data to supabase_read_only_user;
   create role table_owner login password '${password}'; grant anon,authenticated,service_role,supabase_read_only_user to table_owner; grant create on database postgres to table_owner; grant create on schema public to table_owner;`);
  pool=connect('table_owner'); // 예약이 도는 자리: 표 주인, 최고 권한 아님, 로그인한 사람 없음
  const rows=async(sql,v)=>(await pool.query(sql,v)).rows,kv=async sql=>Object.fromEntries((await rows(sql)).map(r=>[r.item,r.value]));
  const within=async(before,sql)=>{const c=await pool.connect();try{await c.query('begin');for(const b of before)await c.query(b);const r=await c.query(sql);await c.query('rollback');return Array.isArray(r)?r.at(-1).rows:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=async sql=>{const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  await pool.query(`create schema private; create schema auth; create schema supabase_migrations;
   grant usage on schema private,auth to authenticated,service_role;
   create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text);
   insert into supabase_migrations.schema_migrations(version,name) values('20270205000000','db_size_guard');
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create table public.app_workspaces(id uuid primary key);
   create table public.app_workspace_members(workspace_id uuid, user_id uuid, role text);
   create table public.app_operator_features(workspace_id uuid not null, feature text not null, primary key(workspace_id,feature)); alter table public.app_operator_features enable row level security;
   create table public.app_mcp_clients(workspace_id uuid, kind text, enabled boolean, revoked_before timestamptz); alter table public.app_mcp_clients enable row level security;`);
  await pool.query(await piece('20260925084844_task12a_sole_owner_db','create or replace function private.app_is_workspace_owner(','$$;'));
  await pool.query(await piece('20261029090000_operator_features','create function private.app_workspace_has_feature(','$$;'));
  await pool.query(await piece('20261219060000_rls_owner_once','create function private.app_my_owner_workspaces(','$$;'));
  for(const t of ['app_tg_bot_links','app_tg_bot_keys'])await pool.query(await piece(BOT,`create table public.${t} (`,'\n);')+`alter table public.${t} enable row level security;`);
  for(const f of ['app_tg_bot_ws','app_tg_bot_allowed','app_tg_bot_on'])await pool.query(await piece(BOT,`create function private.${f}(`,'$$;'));
  await pool.query(await piece(BOT,'create function public.app_tg_bot_links_active(','$$;'));
  await pool.query(await piece(ALERTS,'create table public.app_tg_bot_alert_state (','-- 2) 읽기 도구'));
  await pool.query(await piece(ALERTS,'create function public.app_tg_bot_alerts_wake(','to service_role;'));
  await pool.query(await piece(GUARD,'create table private.app_db_size_days (','from public, anon, authenticated, service_role;'));
  await pool.query(await piece(GUARD,'create function private.app_db_size_watch(','$watch$;')+'revoke all on function private.app_db_size_watch(integer) from public, anon, authenticated, service_role;');
  for(const [i,ws] of [OP,BOT_ONLY,INBOX_ONLY,NONE].entries()){
   await pool.query(`insert into public.app_workspaces values('${ws}'); insert into public.app_workspace_members values('${ws}','${userOf(ws)}','owner');
    insert into public.app_mcp_clients values('${ws}','bot',true,null);
    insert into public.app_tg_bot_links(workspace_id,user_id,tg_user_id,tg_chat_id,enabled,linked_at,paired_at,last_direct_at) values('${ws}','${userOf(ws)}',${i+1},${i+1},true,now(),now(),now());
    insert into public.app_tg_bot_keys(workspace_id,refresh_ct) values('${ws}',repeat('a',32));
    insert into public.app_tg_bot_alert_state(workspace_id,wake_at) values('${ws}',now()+interval '3 days');`);
  }
  await pool.query('insert into public.app_operator_features values($1,$2),($1,$3),($4,$3),($5,$2)',[OP,'dev_inbox','tg_bot',BOT_ONLY,INBOX_ONLY]);
  const watch=mb=>`select private.app_db_size_watch(${mb}) r`,items=()=>rows(`select workspace_id,kind,body,state from public.app_tg_bot_alert_items`);
  const [migration,precheck,postcheck,snapshot,rollback,summary]=await Promise.all([read('supabase/migrations/'+stem+'.sql'),...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k))]);

  await t.test('파일: 확인 셋은 읽기만, 요약 3줄, 권한을 주는 글 없음',()=>{
   assert.equal((migration.match(/^begin;$/gm)||[]).length,1);assert.match(migration.trim(),/commit;$/);
   for(const sql of [migration,rollback])assert.doesNotMatch(sql.replace(/--.*$/gm,'').replace(/array\['#4954[\s\S]*?'\]/,''),/\bgrant\b|security definer|\bpolicy\b|rtw_|cron\./i);
   for(const sql of [precheck,postcheck,snapshot])assert.doesNotMatch(sql.replace(/--.*$/gm,'').replace(/'[^']*'/g,"''"),/\b(insert|update|delete|create|drop|alter|begin|commit|perform)\b/i);
   assert.deepEqual(summary.trim().split('\n').map(l=>l.split(':')[0]),['무엇이 바뀌나','잘못되면','되돌리는 법']);
  });
  await t.test('고치기 전: 예약(로그인 없음)에서는 받을 사람이 없다. 주인으로 로그인한 척할 때만 들어가 앞 확인이 속았다',async()=>{
   assert.equal((await within([],watch(460)))[0].r.alerts,0);
   assert.equal((await within([`set local request.jwt.claim.sub='${userOf(OP)}'`],watch(460)))[0].r.alerts,1);
   assert.equal((await kv(precheck))[TOLD],'예'); // 새 사전 확인은 로그인 없이도 허용 표를 바로 본다
  });
  await t.test('승인형 DB workflow 길: 시험 적용은 흔적이 없고, 적용하면 사후 확인까지 통과. 앞 판과 다르면 멈춘다',async()=>{
   const query=async(sql,o={})=>o.readOnly?within(['set transaction read only','set local role supabase_read_only_user'],sql):run(sql);
   const go=(mode,runId)=>runMigrationPlan(prepareMigration({mode,version,runId,root}),query,{saveSnapshot:async()=>{}});
   await pool.query("update supabase_migrations.schema_migrations set name='x'");await assert.rejects(run(migration),/PREREQUISITE_CHANGED/);await pool.query("update supabase_migrations.schema_migrations set name='db_size_guard'");
   const dry=await go('dry-run','1');assert.equal(dry.ok,true,JSON.stringify(dry));assert.equal((await kv(precheck))['size watch as in repository'],'예');
   const applied=await go('apply','2');assert.equal(applied.ok,true,JSON.stringify(applied));
   for(const [k,v] of Object.entries(await kv(postcheck)))assert.equal(v,'예',k);
   await assert.rejects(run(migration),/PREREQUISITE_CHANGED/);
  });
  await t.test('로그인 없이 450MB를 넘으면 운영자에게 한 줄, 같은 날·다음 날 되풀이해도 한 줄, 480에서 한 줄 더',async()=>{
   assert.deepEqual((await rows(watch(449)))[0].r,{mb:449,told:0,alerts:0});assert.equal((await items()).length,0);
   assert.deepEqual((await rows(watch(450)))[0].r,{mb:450,told:1,alerts:1});
   for(let i=0;i<3;i++)assert.equal((await rows(watch(455)))[0].r.alerts,0);
   await pool.query('update private.app_db_size_days set day=day-1');assert.equal((await rows(watch(460)))[0].r.alerts,0);
   const one=await items();assert.equal(one.length,1);assert.deepEqual([one[0].workspace_id,one[0].kind,one[0].state],[OP,'once','waiting']);assert.match(one[0].body,/450MB/);
   assert.deepEqual((await rows('select size_mb,told from private.app_db_size_days order by day')).map(r=>[r.size_mb,r.told]),[[455,1],[460,1]]);
   assert.equal((await rows(watch(480)))[0].r.alerts,1);assert.deepEqual((await items()).map(r=>r.workspace_id),[OP,OP]);
  });
  await t.test('보내는 길: 깰 시각이 당겨지고, 그때 로그인 없이도(예약·서버 키) 깨울 목록과 보낼 연결에 운영자가 있다',async()=>{
   const woke=()=>rows('select public.app_tg_bot_alerts_wake() w');
   assert.deepEqual((await woke())[0].w,[]);
   assert.equal((await rows(`select count(*)::int n from public.app_tg_bot_alert_state s join public.app_tg_bot_alert_items i on i.workspace_id=s.workspace_id and i.due_at=s.wake_at where s.workspace_id='${OP}'`))[0].n,2);
   await pool.query(`update public.app_tg_bot_alert_state set wake_at=wake_at-interval '25 hours' where wake_at<now()+interval '25 hours'`); // 아침 9시가 된 셈
   assert.deepEqual((await woke())[0].w,[OP]);
   assert.deepEqual((await within(['set local role service_role'],'select public.app_tg_bot_alerts_wake() w'))[0].w,[OP]);
   assert.ok((await rows('select public.app_tg_bot_links_active() l'))[0].l.some(l=>l.workspace_id===OP));
  });
  await t.test('허용 줄을 거두면 넣지 않고 알렸다고 적지도 않는다. API 역할은 여전히 부르지 못한다',async()=>{
   await pool.query(`delete from public.app_tg_bot_alert_items; delete from private.app_db_size_days; delete from public.app_operator_features where workspace_id='${OP}' and feature='dev_inbox'`);
   assert.deepEqual((await rows(watch(490)))[0].r,{mb:490,told:0,alerts:0});assert.equal((await kv(precheck))[TOLD],'아니오');
   await pool.query(`insert into public.app_operator_features values('${OP}','dev_inbox')`);assert.equal((await rows(watch(490)))[0].r.alerts,1);
   for(const role of ['anon','authenticated','service_role'])await assert.rejects(within([`set local role ${role}`],watch(490)),/permission denied/);
  });
  await t.test('되돌리기: 앞 판으로 돌아가고 다시 적용할 수 있다',async()=>{
   await run(rollback);assert.equal((await kv(precheck))['size watch as in repository'],'예');await assert.rejects(run(rollback),/not applied/);
   await run(migration);
  });
 }finally{if(pool)await closePool(pool);if(boss)await closePool(boss);await cluster.stop();}
});
