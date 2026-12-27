// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (가상지부·가상회사 같은 가짜 글).
// DAY-타임라인 ①(20261216210000_day_lines): 일기 '그날 줄' 읽기 함수.
// 지키는 것: 내 작업공간 줄만(남의 작업공간 0), 휴지통·숨김·잠근 노트 폴더·기록 거울 제외, 통화·텔레그램은 운영자 기능 있는 작업공간만(없으면 줄 0·off),
// 앱 잠금(diary·photos·calls·telegram) 영역 줄 0, 원장 S2는 제목만(more null), 대체·폐기 원장 제외, 잘못된 입력 거절, 로그인 없음 거절,
// anon·service_role 실행 불가, 잠금 표는 여전히 API 역할에 닫힘, 되돌리기 뒤 카탈로그 원래대로.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,PROJECT_A,PROJECT_B,ORG_A,ORG_B} from './basket4-fixture.mjs';
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261216210000',name='day_lines',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const DAY='2026-12-16';
const LOCKED_FOLDER='26000000-0000-4000-8000-000000000001';
// 운영 표의 읽는 칸만 가진 시험용 표(같은 이름·같은 칸 이름). 정책은 운영과 같은 owner 경계 + 통화·텔레그램 운영자 기능 restrictive.
const prerequisites=`
  insert into supabase_migrations.schema_migrations(version,name) values ('20261120090000','mcp_claude_read');
  alter table public.app_spaces add column name text, add column deleted_at timestamptz;
  alter table public.app_suborganizations add column deleted_at timestamptz;
  alter table public.app_meetings add column meeting_at timestamptz, add column activity_kind text, add column deleted_at timestamptz;
  grant select on public.app_spaces, public.app_meetings to authenticated;
  alter table public.app_spaces enable row level security;
  create policy owner_all on public.app_spaces for all to authenticated using (private.app_is_workspace_owner(workspace_id));
  alter table public.app_meetings enable row level security;
  create policy owner_all on public.app_meetings for all to authenticated using (private.app_is_workspace_owner(workspace_id));
  create table public.app_operator_features(workspace_id uuid, feature text);
  alter table public.app_operator_features enable row level security;
  revoke all on public.app_operator_features from anon, authenticated, service_role;
  create function private.app_workspace_has_feature(p_workspace uuid, p_feature text) returns boolean
    language sql stable security definer set search_path = '' as $$
    select p_workspace is not null and p_feature is not null and private.app_is_workspace_owner(p_workspace)
       and exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = p_feature) $$;
  revoke all on function private.app_workspace_has_feature(uuid,text) from public, anon, service_role;
  grant execute on function private.app_workspace_has_feature(uuid,text) to authenticated;
  create table public.app_feature_locks(user_id uuid primary key, features text[] not null default '{}', pin_hash text);
  alter table public.app_feature_locks enable row level security;
  revoke all on public.app_feature_locks from anon, authenticated, service_role;
  create table private.note_locks(user_id uuid, covered jsonb, top_names jsonb);
  create function private.app_mcp_note_locks() returns jsonb language sql stable security definer set search_path = '' as $$
    select coalesce((select pg_catalog.jsonb_build_object('covered', l.covered, 'top_names', l.top_names) from private.note_locks l where l.user_id = (select auth.uid())), '{}'::jsonb) $$;
  revoke all on function private.app_mcp_note_locks() from public, anon, service_role;
  grant execute on function private.app_mcp_note_locks() to authenticated;
  create function private.app_mcp_clip(p_text text, p_max integer) returns text language sql immutable security invoker set search_path = '' as $$
    select nullif(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]+', ' ', 'g')),
      greatest(1, least(coalesce(p_max, 300), 2000))), '') $$;
  revoke all on function private.app_mcp_clip(text,integer) from public, anon, service_role;
  grant execute on function private.app_mcp_clip(text,integer) to authenticated;
  create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, kind text not null, journal_day date, title text,
    raw_text text, attachments jsonb not null default '[]', occurred_at timestamptz not null default now(), deleted_at timestamptz, metadata jsonb not null default '{}',
    record_kind text);
  create table public.app_ledger_records(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, kind text not null, title text not null,
    summary text not null default '', sensitivity text not null default 'S1', validity text not null default 'current', date_start date, date_end date,
    date_precision text not null default 'unknown', created_at timestamptz not null default now());
  create table public.app_business_records(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, space_id uuid not null, day date not null,
    end_day date, body text not null, deleted_at timestamptz, created_at timestamptz not null default now());
  create table public.app_suborganization_updates(id uuid primary key default gen_random_uuid(), organization_id uuid not null, occurred_at timestamptz not null,
    end_day date, day_none boolean not null default false, one_line text, raw_text text, deleted_at timestamptz);
  create table public.app_feed_items(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, source text not null, day date not null,
    occurred_at timestamptz not null, room_key text, room_label text, title text, summary text, pinned_at timestamptz, hidden_at timestamptz);
  create table public.app_call_personal(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, kind text not null, day date not null,
    occurred_at timestamptz not null, title text not null, summary text, hidden_at timestamptz);
  create table public.app_call_edits(call_id uuid primary key, workspace_id uuid not null, vals jsonb not null default '{}');
  create table public.app_journal_memorable(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, day date not null, feed_item_id uuid not null,
    line text not null, status text not null default 'suggested', final_line text);
  do $$ declare t text; begin
    foreach t in array array['app_notes','app_ledger_records','app_business_records','app_feed_items','app_call_personal','app_call_edits','app_journal_memorable'] loop
      execute format('alter table public.%I enable row level security', t);
      execute format('create policy owner_all on public.%I for all to authenticated using (private.app_is_workspace_owner(workspace_id))', t);
    end loop;
  end $$;
  create policy feature_only on public.app_feed_items as restrictive for select to authenticated
    using (private.app_workspace_has_feature(workspace_id, case when source = 'call' then 'calls' else 'telegram' end));
  create policy feature_only on public.app_call_personal as restrictive for select to authenticated
    using (private.app_workspace_has_feature(workspace_id, 'calls'));
  alter table public.app_suborganization_updates enable row level security;
  create policy owner_all on public.app_suborganization_updates for all to authenticated
    using (exists (select 1 from public.app_suborganizations o where o.id = organization_id and private.app_is_workspace_owner(o.workspace_id)));
`;
// 하루 자료: 두 작업공간에 같은 모양(남의 것은 글자에 '남의'가 들어감).
const seed=`
  insert into public.app_operator_features values ('${WS_A}','calls'),('${WS_A}','telegram'),('${WS_B}','calls'),('${WS_B}','telegram');
  update public.app_spaces set name='가상 사업' where id='${PROJECT_A}';
  update public.app_spaces set name='남의 사업' where id='${PROJECT_B}';
  update public.app_suborganizations set name='가상지부' where id='${ORG_A}';
  update public.app_suborganizations set name='남의 지부' where id='${ORG_B}';
  insert into public.app_meetings(id,workspace_id,title,meeting_at,activity_kind) values
    ('25000000-0000-4000-8000-000000000011','${WS_A}','가상 회의','2026-12-16 01:30+00','meeting'),
    ('25000000-0000-4000-8000-000000000012','${WS_A}','지운 회의','2026-12-16 02:30+00','meeting'),
    ('25000000-0000-4000-8000-000000000013','${WS_B}','남의 회의','2026-12-16 01:30+00','meeting');
  update public.app_meetings set deleted_at=now() where title='지운 회의';
  insert into public.app_notes(workspace_id,kind,journal_day,raw_text,attachments) values
    ('${WS_A}','diary','${DAY}',E'\\n오전 가상 자료 정리\\n둘째 줄','[{"mime_type":"image/jpeg"},{"mime_type":"image/png"},{"mime_type":"application/pdf"}]'),
    ('${WS_B}','diary','${DAY}','남의 하루','[{"mime_type":"image/jpeg"}]');
  insert into public.app_notes(workspace_id,kind,title,raw_text,occurred_at,metadata,record_kind,deleted_at) values
    ('${WS_A}','note','가상 노트','노트 글','2026-12-16 03:00+00','{}',null,null),
    ('${WS_A}','note','잠근 폴더 노트','x','2026-12-16 03:10+00','{"folder_id":"${LOCKED_FOLDER}"}',null,null),
    ('${WS_A}','note','이름 잠금 노트','x','2026-12-16 03:20+00','{"folder":"비밀"}',null,null),
    ('${WS_A}','note','기록 거울','x','2026-12-16 03:30+00','{}','org',null),
    ('${WS_A}','note','휴지통 노트','x','2026-12-16 03:40+00','{}',null,now()),
    ('${WS_A}','note','다른 날 노트','x','2026-12-14 03:00+00','{}',null,null),
    ('${WS_B}','note','남의 노트','x','2026-12-16 03:00+00','{}',null,null);
  insert into public.app_notes(workspace_id,kind,raw_text,occurred_at) values
    ('${WS_A}','basket',E'가상 업데이트 한 줄\\n세부','2026-12-16 04:00+00'),
    ('${WS_B}','basket','남의 업데이트','2026-12-16 04:00+00');
  insert into public.app_ledger_records(workspace_id,kind,title,summary,sensitivity,validity,date_start,date_end,date_precision) values
    ('${WS_A}','decision','가상 결정','결정 요지','S1','current','${DAY}',null,'day'),
    ('${WS_A}','commitment','가상 약속','약속 요지','S0','current','2026-12-15','2026-12-17','range'),
    ('${WS_A}','event','교섭 전략 사건','S2 비밀 요지','S2','current','${DAY}',null,'day'),
    ('${WS_A}','event','대체된 사건','x','S1','superseded','${DAY}',null,'day'),
    ('${WS_A}','evidence','근거 기록','x','S1','current','${DAY}',null,'day'),
    ('${WS_A}','event','달 정밀도','x','S1','current','2026-12-01',null,'month'),
    ('${WS_B}','decision','남의 결정','x','S1','current','${DAY}',null,'day');
  insert into public.app_business_records(workspace_id,space_id,day,end_day,body) values
    ('${WS_A}','${PROJECT_A}','2026-12-15','2026-12-16','가상 사업 기록'),('${WS_B}','${PROJECT_B}','${DAY}',null,'남의 사업 기록');
  insert into public.app_suborganization_updates(organization_id,occurred_at,one_line,raw_text,day_none,deleted_at) values
    ('${ORG_A}','2026-12-16 05:00+00','가상지부 현장 방문','본문',false,null),
    ('${ORG_A}','2026-12-16 05:00+00','날짜 없음','x',true,null),
    ('${ORG_A}','2026-12-16 05:00+00','지운 조직 기록','x',false,now()),
    ('${ORG_B}','2026-12-16 05:00+00','남의 조직 기록','x',false,null);
  insert into public.app_feed_items(id,workspace_id,source,day,occurred_at,title,summary,hidden_at) values
    ('27000000-0000-4000-8000-000000000001','${WS_A}','call','${DAY}','2026-12-16 01:12+00','가상 통화','통화 요약',null),
    ('27000000-0000-4000-8000-000000000002','${WS_A}','call','${DAY}','2026-12-16 01:20+00','숨긴 통화','x',now()),
    ('27000000-0000-4000-8000-000000000003','${WS_B}','call','${DAY}','2026-12-16 01:12+00','남의 통화','x',null);
  insert into public.app_call_edits values ('27000000-0000-4000-8000-000000000001','${WS_A}','{"title":"고친 통화 제목"}');
  insert into public.app_call_personal(workspace_id,kind,day,occurred_at,title,summary) values ('${WS_A}','personal','${DAY}','2026-12-16 08:00+00','개인 통화',null);
  insert into public.app_feed_items(id,workspace_id,source,day,occurred_at,room_key,room_label,title,summary,pinned_at,hidden_at) values
    ('27000000-0000-4000-8000-000000000011','${WS_A}','telegram','${DAY}','2026-12-16 01:40+00','room.a','가상 공동방',null,'집회 장소 바뀜',null,null),
    ('27000000-0000-4000-8000-000000000012','${WS_A}','telegram','${DAY}','2026-12-16 02:40+00','room.a','가상 공동방','고정 소식','두 번째 소식',now(),null),
    ('27000000-0000-4000-8000-000000000013','${WS_A}','telegram','${DAY}','2026-12-16 03:40+00','room.b','가상 둘째방',null,'담은 소식',null,null),
    ('27000000-0000-4000-8000-000000000014','${WS_A}','telegram','${DAY}','2026-12-16 04:40+00','room.c','숨긴 방',null,'숨김',null,now()),
    ('27000000-0000-4000-8000-000000000015','${WS_B}','telegram','${DAY}','2026-12-16 01:40+00','room.x','남의 방',null,'남의 소식',now(),null);
  insert into public.app_journal_memorable(workspace_id,day,feed_item_id,line,status,final_line) values
    ('${WS_A}','${DAY}','27000000-0000-4000-8000-000000000013','담을 줄','kept','주간 보고에 담은 줄'),
    ('${WS_A}','${DAY}','27000000-0000-4000-8000-000000000011','제안만','suggested',null);
  insert into private.note_locks values ('${OWNER}','["${LOCKED_FOLDER}"]','["비밀"]');
`;

test('day lines db: plan, dry-run, apply, own workspace only, server-side filters, S2 title only, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'day-lines-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query('create role supabase_read_only_user login bypassrls; grant pg_read_all_data to supabase_read_only_user; grant authenticated to postgres;');
  await pool.query(prerequisites);await pool.query(seed);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,sql,params=[]){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",[sub||'',JSON.stringify({sub:sub||undefined})]);await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const lines=(sub,kinds=null,day=DAY)=>as('authenticated',sub,'select public.app_day_lines($1::date,$2::text[]) as r',[day,kinds]).then(r=>r[0].r);
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);

  await t.test('files: expanded rules, 2 functions, grants to authenticated only, summary 3 lines',()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');
   assert.deepEqual([...plan.functions].sort(),['private.app_day_lines_scope','public.app_day_lines']);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');
   assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--.*$/gm,'');
   const grants=[...code.matchAll(/^grant [^;]*;/gim)].map(m=>m[0].replace(/\s+/g,' '));
   assert.deepEqual(grants,['grant execute on function private.app_day_lines_scope() to authenticated;','grant execute on function public.app_day_lines(date, text[]) to authenticated;']);
   assert.doesNotMatch(code,/create (table|policy)|alter table|insert into public|update public|delete from public/i);
  });
  await t.test('precheck yes, dry-run changes nothing, apply passes postcheck, second apply refused',async()=>{
   for(const r of beforeCheck)assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9982');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9983')).ok,false);
  });
  await t.test('owner gets own day lines in order, from every kind, with the right filters',async()=>{
   const r=await lines(OWNER);
   assert.equal(r.day,DAY);assert.deepEqual(r.off,[]);
   const titles=r.lines.map(l=>`${l.kind}:${l.title}`);
   const want=['diary:오전 가상 자료 정리','photo:사진 2장','ledger:가상 결정','ledger:가상 약속','ledger:교섭 전략 사건','business:가상 사업 기록',
'call:고친 통화 제목','report:가상 회의','telegram:가상 공동방 — 집회 장소 바뀜','telegram:가상 공동방 — 고정 소식',
    'note:가상 노트','telegram:가상 둘째방 — 담은 소식','telegram:가상 둘째방 — 주간 보고에 담은 줄','update:가상 업데이트 한 줄','org:가상지부 현장 방문','call:개인 통화'];
   assert.deepEqual([...titles].sort(),[...want].sort());
   // 시각 없는 줄 먼저, 그 뒤 시각순.
   const firstTimed=r.lines.findIndex(l=>l.at);
   assert.ok(r.lines.slice(0,firstTimed).every(l=>!l.at));
   const times=r.lines.slice(firstTimed).map(l=>Date.parse(l.at));
   assert.deepEqual(times,[...times].sort((a,b)=>a-b));
   const all=JSON.stringify(r);
   for(const gone of ['남의','휴지통','잠근 폴더','이름 잠금','기록 거울','다른 날','대체된','근거 기록','달 정밀도','숨긴','숨김','지운','날짜 없음','제안만'])assert.ok(!all.includes(gone),gone);
   const s2=r.lines.find(l=>l.title==='교섭 전략 사건');
   assert.equal(s2.s2,true);assert.equal(s2.more,null);assert.ok(!all.includes('S2 비밀 요지'));
   assert.equal(r.lines.find(l=>l.title==='가상 결정').more,'결정 요지');
   assert.equal(r.lines.find(l=>l.kind==='diary').more,'오전 가상 자료 정리 둘째 줄');
   assert.equal(r.lines.find(l=>l.kind==='org').sub,'가상지부');
  });
  await t.test('kinds filter, stranger sees only own, no login and bad input refused, anon cannot run',async()=>{
   const only=await lines(OWNER,['ledger']);
   assert.ok(only.lines.length===3&&only.lines.every(l=>l.kind==='ledger'));
   const other=await lines(STRANGER);
   assert.ok(JSON.stringify(other.lines).includes('남의'));
   assert.ok(!JSON.stringify(other).includes('가상'));
   await assert.rejects(as('authenticated','','select public.app_day_lines($1::date,null)',[DAY]),/NOT_SIGNED_IN/);
   await assert.rejects(lines(OWNER,['ledger','password']),/BAD_INPUT/);
   await assert.rejects(lines(OWNER,null,'1999-01-01'),/BAD_INPUT/);
   await assert.rejects(as('anon','','select public.app_day_lines($1::date,null)',[DAY]),/permission denied/);
   for(const fn of ['public.app_day_lines(date,text[])','private.app_day_lines_scope()']){
    const [{anon,svc,auth}]=(await pool.query(`select has_function_privilege('anon','${fn}','execute') anon,has_function_privilege('service_role','${fn}','execute') svc,has_function_privilege('authenticated','${fn}','execute') auth`)).rows;
    assert.deepEqual([anon,svc,auth],[false,false,true],fn);
   }
   await assert.rejects(as('authenticated',OWNER,'select count(*) from public.app_feature_locks'),/permission denied/);
   // scope 도우미는 부른 사람 자신의 것만(인자 없음).
   const scope=(await as('authenticated',STRANGER,'select private.app_day_lines_scope() as s'))[0].s;
   assert.deepEqual(scope,{ws:WS_B,locked:[]});
  });
  await t.test('operator features off or app locks on: those kinds are absent from the server answer',async()=>{
   await pool.query(`delete from public.app_operator_features where workspace_id='${WS_A}'`);
   let r=await lines(OWNER);
   assert.deepEqual(r.off,['call','telegram']);
   assert.ok(r.lines.every(l=>l.kind!=='call'&&l.kind!=='telegram'));
   assert.ok(!JSON.stringify(r).includes('통화')&&!JSON.stringify(r).includes('방 —'));
   await pool.query(`insert into public.app_operator_features values ('${WS_A}','calls'),('${WS_A}','telegram')`);
   await pool.query(`insert into public.app_feature_locks(user_id,features) values ('${OWNER}','{calls,telegram,diary}')`);
   r=await lines(OWNER);
   assert.deepEqual([...r.off].sort(),['call','diary','photo','telegram']);
   assert.deepEqual([...new Set(r.lines.map(l=>l.kind))].sort(),['business','ledger','note','org','report','update']);
   await pool.query(`update public.app_feature_locks set features='{photos}' where user_id='${OWNER}'`);
   r=await lines(OWNER);
   assert.deepEqual(r.off,['photo']);
   assert.ok(r.lines.some(l=>l.kind==='diary')&&!r.lines.some(l=>l.kind==='photo'));
   await pool.query(`delete from public.app_feature_locks`);
   // 주인 작업공간이 둘 이상이면(이상한 상태) 아무것도 주지 않는다.
   await pool.query(`insert into public.app_workspace_members values ('${WS_B}','${OWNER}','owner')`);
   r=await lines(OWNER);
   assert.deepEqual(r.lines,[]);
   await pool.query(`delete from public.app_workspace_members where workspace_id='${WS_B}' and user_id='${OWNER}'`);
  });
  await t.test('rollback restores the catalog',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
  });
 }finally{
  if(pool)await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});
