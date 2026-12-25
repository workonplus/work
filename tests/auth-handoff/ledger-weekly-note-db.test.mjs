// Fresh local PostgreSQL only. No Supabase, Edge, AI or production credentials. All data synthetic (made-up names).
// 요청 4505번(20261226100000_ledger_weekly_note): 원장이 얼마나 잘 쓰이는지를 매주 노트 한 장으로(숫자와 정해진 글, AI 없음).
// 시험 PostgreSQL에는 pg_cron이 없다 → 같은 이름·같은 모양의 가짜 cron 스키마(forget-auto-expire-db.test.mjs와 같음).
// 함수가 읽고 쓰는 칸만 흉내 낸 앞선 표를 쓴다(원장·읽기 기록·노트·노트 폴더·허용 표).
// - 파일: 확장 규칙(cron 포함) 통과, DEFINER·grant 없음, dry-run은 아무것도 안 바꿈, apply 뒤 사후 확인 모두 예, 두 번째 apply 거절.
// - 켜기 전: 허용 줄이 없으면 노트가 생기지 않는다. 운영자 전용: 키가 있어도 전체 기능 작업공간(full_app)이 아니면 서버가 거절.
// - 숫자: 주 경계(서울 일~토)·내 작업공간만·셀 것만 센다. 글은 정해진 문장 그대로이고 기록 제목은 노트에 없다.
// - 한 주에 하나: 두 번·동시에 불러도 하나. 손대지 않은 노트만 새 숫자로 다시 쓰고, 고친 노트·제목 바꾼 노트·휴지통 노트는 건드리지 않는다.
// - 권한: 누구도 직접 부를 수 없다(예약만). rollback 뒤 예약·함수 없음, 노트는 남음, snapshot 같음, 다시 적용 가능.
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
import {fixture,OWNER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261226100000',name='ledger_weekly_note',stem=version+'_'+name,JOB='web2_ledger_weekly_note';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const KEYS25=['calls','telegram','gdrive_photos','files','dev_inbox','family','ai_no_cap','arsenal','outside','ppwu_forms','nojo_words','blog','photo_content','mcp_write','brief_plus','photo_people','bargaining','tg_send','ledger_tidy_dry','ledger_tidy','life','weekly_report','ai_on','full_app','tg_bot'];
const cronSetup=`
  create schema cron;
  create table cron.job(jobid bigserial primary key, schedule text not null, command text not null, nodename text default 'localhost', nodeport int default 5432,
    database text default current_database(), username text default current_user, active boolean default true, jobname text unique);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
    $f$ insert into cron.job(jobname,schedule,command) values(job_name,schedule,command)
        on conflict (jobname) do update set schedule=excluded.schedule, command=excluded.command returning jobid $f$;
  create function cron.unschedule(job_name text) returns boolean language plpgsql as
    $f$ begin delete from cron.job where jobname=job_name; if not found then raise exception 'could not find valid entry for job %', job_name; end if; return true; end $f$;
  select cron.schedule('web2_feed_tick','* * * * *','select 1');`;
const tables=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres; grant service_role to postgres; grant anon to postgres;
  insert into supabase_migrations.schema_migrations(version,name) values('20261225020000','slim_users_ai_off');
  create table public.app_operator_features(workspace_id uuid not null references public.app_workspaces(id), feature text not null, primary key(workspace_id,feature),
    constraint app_operator_features_feature_check check (feature in (${KEYS25.map(k=>`'${k}'`).join(', ')})));
  alter table public.app_operator_features enable row level security;
  revoke all on public.app_operator_features from public, anon, authenticated, service_role;
  insert into public.app_operator_features values('${WS_A}','calls'),('${WS_A}','full_app');
  -- 20261225020000의 함수와 같은 본문(전체 기능 작업공간인가, service_role만).
  create function public.app_workspace_is_full(p_workspace uuid) returns boolean language sql stable security definer set search_path = '' as
    $f$ select p_workspace is not null and exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = 'full_app') $f$;
  revoke all on function public.app_workspace_is_full(uuid) from public, anon, authenticated, service_role;
  grant execute on function public.app_workspace_is_full(uuid) to service_role;
  create table public.app_note_folders(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, parent_id uuid, name text not null,
    sort_order integer not null default 0, created_at timestamptz not null default now());
  create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, kind text not null default 'basket', title text,
    raw_text text not null, doc jsonb, metadata jsonb not null default '{}', occurred_at timestamptz not null default now(),
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
    check (case when kind='note' then title is not null and length(btrim(title))>=1 and length(title)<=200 and title !~ '[\\r\\n]' else title is null end));
  create table public.app_ledger_records(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, kind text not null, title text not null, created_at timestamptz not null);
  create table public.app_ledger_record_sources(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, record_id uuid not null);
  create table public.app_ledger_record_changes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, record_id uuid, action text not null, created_at timestamptz not null);
  create table public.app_mcp_read_log(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, called_at timestamptz not null, tool text not null, status text not null, result_count integer);
  create table public.app_ai_usage_events(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, day date not null, feature text not null, calls integer not null);
  revoke all on public.app_notes, public.app_note_folders, public.app_ledger_records, public.app_ledger_record_sources, public.app_ledger_record_changes,
    public.app_mcp_read_log, public.app_ai_usage_events from public, anon, authenticated, service_role;`;
const WEEK='2026-12-13',SECRET='가상지부 비밀 제목';

test('ledger weekly note: plan, off by default, counts, fixed text, one note per week, edited notes kept, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ledger-weekly-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false,options:'-c cron.timezone=GMT'}));
  await pool.query(cronSetup);await pool.query(fixture);await pool.query(tables);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,fn)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const values=rows=>Object.fromEntries(rows.map(r=>[r.item,r.value]));
  const allYes=rows=>{for(const r of rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);};
  const note=(ws,week=WEEK)=>pool.query('select private.app_ledger_weekly_note($1,$2::date) r',[ws,week]).then(r=>r.rows[0].r);
  const notes=(ws=WS_A)=>pool.query("select id,title,raw_text,doc,metadata,occurred_at,deleted_at from public.app_notes where workspace_id=$1 order by occurred_at,id",[ws]).then(r=>r.rows);
  const rec=async(ws,kind,at,sourced=true)=>{const id=(await pool.query('insert into public.app_ledger_records(workspace_id,kind,title,created_at) values($1,$2,$3,$4) returning id',[ws,kind,SECRET,at])).rows[0].id;
   if(sourced)await pool.query('insert into public.app_ledger_record_sources(workspace_id,record_id) values($1,$2)',[ws,id]);return id;};
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);

  await t.test('파일: 확장 규칙(cron) 통과, DEFINER·grant·새 표 없음, 3줄 요약',()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run']){
    const plan=prepareMigration({mode,version,runId:'1',root});
    assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
    assert.deepEqual(plan.review.cron,[JOB]);assert.equal(plan.review.definer.length,0);assert.equal(plan.review.grants,0);assert.equal(plan.review.policies,0);
    assert.deepEqual(plan.createdTables,[]);
   }
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);
   ['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/security definer|^grant |create table|create policy|alter policy|drop policy|create trigger|create or replace|row level security|rtw_|http|net\./im);
   // 원장 기록의 글 칸은 읽지 않는다(숫자만).
   const num=code.split('$num$')[1];assert.ok(num.includes('app_ledger_records'));
   assert.doesNotMatch(num,/title|summary|counterparty|\bnote\b|locator|detail/);
   assert.equal(code.split('app_ledger_records').length,3,'원장 기록 표는 숫자 함수(와 앞선 표 확인)에서만 읽는다');
   // 허용 줄은 이 파일이 넣지 않는다.
   assert.doesNotMatch(code,/insert into public\.app_operator_features/);
  });

  await t.test('사전 확인 예 → dry-run 그대로 → apply → 사후 확인 예·예약 1개 → 두 번째 apply 거절',async()=>{
   const v=values(beforeCheck);allYes(beforeCheck);
   assert.equal((await run('dry-run','9981')).ok,true);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9982');assert.equal(apply.ok,true,apply.summary);
   const post=values(await readOnly(postcheck));
   for(const [item,value] of Object.entries(post)){if(/^(예|아니오)$/.test(value))assert.equal(value,'예',item);else if(v[item]!==undefined)assert.equal(value,v[item],item);}
   assert.deepEqual((await pool.query("select schedule,command,active from cron.job where jobname=$1",[JOB])).rows,[{schedule:'37 21 * * 6',command:'select private.app_ledger_weekly_run()',active:true}]);
   assert.equal((await run('apply','9983')).ok,false);
   assert.equal((await pool.query("select count(*)::int n from public.app_operator_features where feature='ledger_weekly'")).rows[0].n,0,'적용만으로는 켜지지 않는다');
  });

  await t.test('켜기 전: 허용 줄이 없으면 노트도 폴더도 생기지 않는다',async()=>{
   await rec(WS_A,'event','2026-12-14T03:00:00Z');
   assert.equal(await note(WS_A),'off');
   assert.deepEqual((await pool.query('select private.app_ledger_weekly_run() r')).rows[0].r,{created:0,refreshed:0,left:0});
   assert.equal((await notes()).length,0);
   assert.equal((await pool.query('select count(*)::int n from public.app_note_folders')).rows[0].n,0);
   await pool.query('delete from public.app_ledger_record_sources; delete from public.app_ledger_records');
  });

  await t.test('권한: 로그인 사용자·service_role·비로그인 모두 직접 부를 수 없다',async()=>{
   for(const role of ['authenticated','service_role','anon'])for(const call of ['private.app_ledger_weekly_run()',`private.app_ledger_weekly_note('${WS_A}','${WEEK}')`,`private.app_ledger_weekly_numbers('${WS_A}','${WEEK}')`,`private.app_ledger_weekly_lines('${WS_A}','${WEEK}')`])
    await assert.rejects(as(role,OWNER,c=>c.query('select '+call)),{code:'42501'},role+' '+call);
  });

  await pool.query("insert into public.app_operator_features values($1,'ledger_weekly'),($2,'ledger_weekly')",[WS_A,WS_B]);

  await t.test('운영자 전용: 키가 켜져 있어도 전체 기능 작업공간이 아니면 서버가 만들지 않는다',async()=>{
   await rec(WS_B,'event','2026-12-14T03:00:00Z');
   assert.equal(await note(WS_B),'off');
   assert.equal((await notes(WS_B)).length,0);
   assert.equal((await pool.query('select count(*)::int n from public.app_note_folders')).rows[0].n,0);
   await pool.query('delete from public.app_ledger_record_sources; delete from public.app_ledger_records');
  });

  await t.test('숫자와 글: 주 경계·내 작업공간만, 정해진 문장, 기록 제목은 노트에 없다',async()=>{
   // 이번 주(12/13 일 00:00 ~ 12/20 일 00:00 서울 = 12/12 15:00Z ~ 12/19 15:00Z): 10건(사건 2·변화 5·결정 1·약속 2), 출처 없음 4.
   const ids=[];
   ids.push(await rec(WS_A,'event','2026-12-12T15:00:00Z'));          // 경계 안(첫 순간)
   ids.push(await rec(WS_A,'event','2026-12-19T14:59:59Z',false));    // 경계 안(끝 순간)
   for(let i=0;i<5;i++)ids.push(await rec(WS_A,'change','2026-12-15T01:00:00Z',i>=3));   // 3건 출처 없음
   ids.push(await rec(WS_A,'decision','2026-12-16T01:00:00Z'));
   ids.push(await rec(WS_A,'commitment','2026-12-17T01:00:00Z'));
   ids.push(await rec(WS_A,'commitment','2026-12-18T01:00:00Z'));
   // 세지 않는 것: 경계 밖, 남의 작업공간.
   await rec(WS_A,'evidence','2026-12-19T15:00:00Z',false);           // 다음 주
   await rec(WS_A,'change','2026-12-12T14:59:59Z');                   // 지난 주(12/6~12/12)
   await rec(WS_A,'change','2026-12-08T01:00:00Z');                   // 지난 주
   for(let i=0;i<7;i++)await rec(WS_B,'evidence','2026-12-15T01:00:00Z',false);
   const chg=(ws,action,at)=>pool.query('insert into public.app_ledger_record_changes(workspace_id,record_id,action,created_at) values($1,$2,$3,$4)',[ws,ids[0],action,at]);
   await chg(WS_A,'replaced','2026-12-15T02:00:00Z');await chg(WS_A,'source_added','2026-12-15T02:00:00Z');await chg(WS_A,'source_added','2026-12-16T02:00:00Z');
   await chg(WS_A,'created','2026-12-15T02:00:00Z');await chg(WS_A,'replaced','2026-12-21T02:00:00Z');await chg(WS_B,'replaced','2026-12-15T02:00:00Z');
   const log=(ws,tool,status,n,at='2026-12-15T05:00:00Z')=>pool.query('insert into public.app_mcp_read_log(workspace_id,called_at,tool,status,result_count) values($1,$2,$3,$4,$5)',[ws,at,tool,status,n]);
   await log(WS_A,'ledger_search','ok',3);await log(WS_A,'ledger_get','ok',null);await log(WS_A,'ledger_search','limited',4);
   await log(WS_A,'ledger_search','denied',null);await log(WS_A,'web2_notes_search','ok',9);await log(WS_B,'ledger_search','ok',5);await log(WS_A,'ledger_search','ok',8,'2026-12-20T05:00:00Z');
   const use=(ws,day,feature,calls)=>pool.query('insert into public.app_ai_usage_events(workspace_id,day,feature,calls) values($1,$2,$3,$4)',[ws,day,feature,calls]);
   await use(WS_A,'2026-12-13','ask',2);await use(WS_A,'2026-12-19','ask',3);await use(WS_A,'2026-12-16','org',1);
   await use(WS_A,'2026-12-16','todo',9);await use(WS_A,'2026-12-20','ask',7);await use(WS_B,'2026-12-16','ask',4);

   assert.deepEqual((await pool.query('select private.app_ledger_weekly_numbers($1,$2::date) r',[WS_A,WEEK])).rows[0].r,
    {new_total:10,new_event:2,new_change:5,new_decision:1,new_evidence:0,new_commitment:2,no_source:4,replaced:1,source_added:2,claude_reads:3,claude_results:7,ask_calls:5,org_calls:1});
   assert.equal(await note(WS_A),'created');
   const [n,...rest]=await notes();assert.equal(rest.length,0);
   assert.equal(n.title,'원장 점검 12월 13일~19일');
   assert.equal(new Date(n.occurred_at).toISOString(),'2026-12-19T21:00:00.000Z','다음 일요일 06:00(서울)');
   const want=['12월 20일 일요일 아침에 자동으로 쓰임',
    '대체로 잘했습니다. 다만 새 기록 10건 중 4건(40%)이 출처가 없습니다.',
    '쌓인 기록',
    '새 기록 10건 가운데 출처 없음 4건입니다. 옛 기록을 대신한 것은 1건, 이미 있는 기록에 출처만 더한 것은 2건, 8주 평균은 2건입니다.',
    '사건 2 · 변화 5 · 결정 1 · 근거 0 · 약속 2',
    'AI가 읽은 정도',
    'Claude 연결 원장 찾기 3번(찾은 기록 7건), 앱 AI 질문 5번, 조직 요약 1번입니다.',
    '8주 추이',
    '10/25~10/31 · 새 기록 0 · 출처 없음 0 · AI 읽기 0','11/1~11/7 · 새 기록 0 · 출처 없음 0 · AI 읽기 0','11/8~11/14 · 새 기록 0 · 출처 없음 0 · AI 읽기 0',
    '11/15~11/21 · 새 기록 0 · 출처 없음 0 · AI 읽기 0','11/22~11/28 · 새 기록 0 · 출처 없음 0 · AI 읽기 0','11/29~12/5 · 새 기록 0 · 출처 없음 0 · AI 읽기 0',
    '12/6~12/12 · 새 기록 2 · 출처 없음 0 · AI 읽기 0','12/13~12/19 · 새 기록 10 · 출처 없음 4 · AI 읽기 9',
    '바꿀 점',
    '출처 없는 기록이 4건입니다. 출처를 못 붙인 기록은 원장에 넣지 않고 다음 날 다시 읽게 하는 것을 권합니다.',
    "새 기록의 50%가 '변화'입니다. 사소한 진행 상황은 남기지 않게 기준을 높이는 것을 권합니다.",
    "'근거' 기록이 0건으로 적습니다. 수치·통계가 나오는 글에서 근거를 더 남기게 하는 것을 권합니다."];
   assert.equal(n.raw_text,want.join('\n'));
   assert.equal(n.doc.v,'ed1');assert.equal(n.doc.doc.type,'doc');
   const heads=new Set(['쌓인 기록','AI가 읽은 정도','8주 추이','바꿀 점']);
   assert.deepEqual(n.doc.doc.content,want.map(l=>heads.has(l)?{type:'heading',attrs:{level:2},content:[{type:'text',text:l}]}:{type:'paragraph',content:[{type:'text',text:l}]}));
   assert.ok(!JSON.stringify(n).includes(SECRET),'기록 제목은 노트에 없다');
   const f=(await pool.query('select id::text,name,parent_id,workspace_id::text from public.app_note_folders')).rows;
   assert.deepEqual(f.map(x=>[x.name,x.parent_id,x.workspace_id]),[['원장 점검',null,WS_A]]);
   assert.equal(n.metadata.folder_id,f[0].id);assert.equal(n.metadata.folder,'원장 점검');
   assert.equal(n.metadata.ledger_weekly.week,WEEK);assert.match(n.metadata.ledger_weekly.md5,/^[0-9a-f]{32}$/);
   assert.equal((await notes(WS_B)).length,0);
  });

  await t.test('한 주에 하나: 다시·동시에 불러도 하나, 손대지 않은 노트만 새 숫자로',async()=>{
   assert.equal(await note(WS_A),'same');
   assert.deepEqual((await Promise.all([note(WS_A),note(WS_A),note(WS_A)])).sort(),['same','same','same']);
   // 새 주를 동시에 세 번: 하나만 만든다.
   const many=(await Promise.all([note(WS_A,'2026-12-06'),note(WS_A,'2026-12-06'),note(WS_A,'2026-12-06')])).sort();
   assert.deepEqual(many,['created','same','same']);
   let all=await notes();assert.equal(all.length,2);
   assert.equal(all[0].title,'원장 점검 12월 6일~12일');assert.match(all[0].raw_text,/새 기록이 2건뿐이라 잘했는지 가리기 어렵습니다\. AI가 원장을 읽은 것도 0번입니다\./);
   assert.match(all[0].raw_text,/이번 주는 바꿀 점이 없습니다\./);
   assert.equal(all[0].metadata.folder_id,all[1].metadata.folder_id,'같은 폴더');
   assert.equal((await pool.query('select count(*)::int n from public.app_note_folders')).rows[0].n,1);
   // 숫자가 달라지고 사람이 손대지 않았으면 다시 쓴다(노트는 그대로 하나).
   const id=all[1].id;await rec(WS_A,'evidence','2026-12-18T05:00:00Z');
   assert.equal(await note(WS_A),'refreshed');
   all=await notes();assert.equal(all.length,2);assert.equal(all[1].id,id);assert.match(all[1].raw_text,/새 기록 11건 가운데 출처 없음 4건/);
   assert.equal(await note(WS_A),'same');
  });

  await t.test('사람이 고친 노트·제목 바꾼 노트·휴지통 노트는 건드리지 않고, 다시 만들지도 않는다',async()=>{
   const [old,cur]=await notes();
   // 본문을 고침.
   const mine={v:'ed1',doc:{type:'doc',content:[...cur.doc.doc.content,{type:'paragraph',content:[{type:'text',text:'가상 메모 한 줄'}]}]}};
   await pool.query('update public.app_notes set doc=$1 where id=$2',[JSON.stringify(mine),cur.id]);
   await rec(WS_A,'evidence','2026-12-18T06:00:00Z');
   assert.equal(await note(WS_A),'kept');
   let after=(await notes())[1];assert.deepEqual(after.doc,mine);assert.equal(after.raw_text,cur.raw_text);
   // 제목만 바꿈.
   await pool.query("update public.app_notes set title='가상 제목' where id=$1",[old.id]);
   await rec(WS_A,'change','2026-12-09T01:00:00Z');
   assert.equal(await note(WS_A,'2026-12-06'),'kept');
   assert.equal((await notes())[0].raw_text,old.raw_text);
   // 휴지통에 넣음: 다시 만들지 않는다.
   await pool.query('update public.app_notes set deleted_at=now() where id=$1',[cur.id]);
   assert.equal(await note(WS_A),'kept');
   assert.equal((await notes()).length,2);
  });

  await t.test('폴더: 이름을 바꿔도 그 폴더에 이어 넣고, 달을 넘는 주의 제목',async()=>{
   await pool.query("update public.app_note_folders set name='가상 폴더'");
   assert.equal(await note(WS_A,'2026-12-27'),'created');
   const n=(await notes()).at(-1);
   assert.equal(n.title,'원장 점검 12월 27일~1월 2일');assert.equal(n.metadata.folder,'가상 폴더');
   assert.match(n.raw_text,/^1월 3일 일요일 아침에 자동으로 쓰임\n/);
   assert.equal((await pool.query('select count(*)::int n from public.app_note_folders')).rows[0].n,1);
   await assert.rejects(note(WS_A,'2026-12-28'),/LEDGER_WEEKLY_BAD_WEEK/);
  });

  await t.test('예약 명령: 켜진 작업공간의 지난 주(서울) 노트 하나, 두 번 돌아도 하나, 남의 작업공간은 그대로',async()=>{
   const cmd=(await pool.query('select command from cron.job where jobname=$1',[JOB])).rows[0].command;
   const kst=new Date(Date.now()+9*3600e3),sunday=new Date(Date.UTC(kst.getUTCFullYear(),kst.getUTCMonth(),kst.getUTCDate()-kst.getUTCDay()-7)),week=sunday.toISOString().slice(0,10);
   const count=async()=>(await pool.query("select count(*)::int n from public.app_notes where workspace_id=$1 and metadata #>> '{ledger_weekly,week}'=$2",[WS_A,week])).rows[0].n;
   const had=await count();
   assert.deepEqual((await pool.query(cmd)).rows[0].app_ledger_weekly_run,had?{created:0,refreshed:0,left:2}:{created:1,refreshed:0,left:1});
   assert.equal(await count(),1);
   assert.deepEqual((await pool.query(cmd)).rows[0].app_ledger_weekly_run,{created:0,refreshed:0,left:2});
   assert.equal(await count(),1);
   assert.equal((await notes(WS_B)).length,0);
  });

  await t.test('rollback: 예약·함수·열쇠 이름·허용 줄·기록 걷어 냄, 노트는 남음, snapshot 같음, 다시 적용 가능',async()=>{
   const kept=(await notes()).length;
   const check=(await pool.query("select pg_get_constraintdef(oid) d from pg_constraint where conname='app_operator_features_feature_check'")).rows[0].d;
   const setCheck=d=>pool.query('alter table public.app_operator_features drop constraint app_operator_features_feature_check; alter table public.app_operator_features add constraint app_operator_features_feature_check '+d);
   await setCheck(check.replace("'ledger_weekly'","'later_key'::text, 'ledger_weekly'"));
   await assert.rejects(pool.query(rollbackSQL),/LEDGER_WEEKLY_ROLLBACK_BLOCKED: feature keys differ/);await pool.query('rollback');
   await setCheck(check);
   await pool.query(rollbackSQL);
   assert.equal((await pool.query('select count(*)::int n from supabase_migrations.schema_migrations where version=$1',[version])).rows[0].n,0);
   assert.equal((await pool.query('select count(*)::int n from cron.job where jobname=$1',[JOB])).rows[0].n,0);
   assert.equal((await pool.query("select count(*)::int n from pg_proc where proname like 'app\\_ledger\\_weekly\\_%'")).rows[0].n,0);
   assert.equal((await pool.query("select count(*)::int n from public.app_operator_features where feature='ledger_weekly'")).rows[0].n,0);
   await assert.rejects(pool.query("insert into public.app_operator_features values($1,'ledger_weekly')",[WS_A]),{code:'23514'});
   assert.equal((await notes()).length,kept);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   allYes(await pool.query(postcheck).then(r=>r.rows));
   await pool.query(migration);
   allYes(await pool.query(postcheck).then(r=>r.rows));
  });
 }finally{
  await closePool(pool);
  await cluster?.stop();
 }
});
