// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가상공사·가상지부).
// FORGETWORK ③-a(20261227141000_bargaining_hints, 요청 #4411, 설계 docs/design/forget-work-repurpose.md 3절) — through the approved DB workflow runner.
// 지킬 것: 후보는 서버 키 함수로만 들어가고 교섭 건을 바꾸지 않는다(빈 칸·진행 중인 건·기능 둘이 켜진 작업공간만, 같은 후보는 한 번).
//   교섭 건에 날짜가 들어가는 길은 주인이 누르는 [넣기](INVOKER — 주인 RLS·기능 정책 그대로) 하나뿐이고, 찬 칸은 덮지 않는다. 남·기능 꺼짐·anon·서버 키는 못 부른다.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,ORG_A,ORG_B} from './basket4-fixture.mjs';
import {blogPrerequisites} from './blog-tables-fixture.mjs';
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261227141000',name='bargaining_hints',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  create function auth.jwt() returns jsonb language sql stable
    as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.jwt() to anon, authenticated, service_role;
  grant authenticated to postgres;
  grant service_role to postgres;`;
// 교섭 건 표가 연결하는 표(자료실 자료·폴더)의 합성 모양: 작업공간 칸 + 주인 RLS.
const linkTargets=`
  create table public.app_documents(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), title text);
  create table public.app_library_folders(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), name text);
  alter table public.app_documents enable row level security;
  alter table public.app_library_folders enable row level security;
  revoke all on public.app_documents, public.app_library_folders from public, anon, authenticated, service_role;
  grant select, delete on public.app_documents, public.app_library_folders to authenticated;
  create policy docs_owner_all on public.app_documents for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create policy folders_owner_all on public.app_library_folders for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));`;
// 질의마다 한 번만 묻는 주인·기능 확인(20261219060000이 만든 것과 같은 모양). 운영자 표가 생긴 뒤에 만든다.
const onceHelpers=`
  create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
   select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
  create function private.app_my_feature_workspaces(p_feature text) returns setof uuid language sql stable security definer set search_path='' as $$
   select f.workspace_id from public.app_operator_features f where f.feature=p_feature and f.workspace_id in (select private.app_my_owner_workspaces()) $$;
  revoke all on function private.app_my_owner_workspaces() from public; revoke all on function private.app_my_feature_workspaces(text) from public;
  grant execute on function private.app_my_owner_workspaces() to authenticated,service_role; grant execute on function private.app_my_feature_workspaces(text) to authenticated;`;
// 앞앞 단계 photo_people(20261212040000)가 남기는 운영자 표 모양.
const photoPeopleState=`
  alter table public.app_operator_features drop constraint app_operator_features_feature_check;
  alter table public.app_operator_features add constraint app_operator_features_feature_check
   check (feature in ('calls', 'telegram', 'gdrive_photos', 'files', 'dev_inbox', 'family', 'ai_no_cap', 'arsenal', 'outside', 'ppwu_forms', 'nojo_words', 'blog', 'photo_content', 'mcp_write', 'brief_plus', 'photo_people'));
  insert into supabase_migrations.schema_migrations(version,name) values ('20261212040000','photo_people');`;


test('bargaining hints db: plan, apply, server-only save into an empty date field, owner applies and undoes, feature + owner boundary, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'bargaining-hints-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);await pool.query(blogPrerequisites);await pool.query(linkTargets);await pool.query(photoPeopleState);await pool.query(onceHelpers);
  await pool.query(await read('supabase/migrations/20261214100000_bargaining_cases.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,sql,args=[]){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await c.query(sql,args);await c.query('commit');return r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const owner=(sql,args)=>as('authenticated',OWNER,sql,args),stranger=(sql,args)=>as('authenticated',STRANGER,sql,args),server=(sql,args)=>as('service_role','',sql,args);
  const feature=(ws,f)=>pool.query('insert into public.app_operator_features(workspace_id,feature) values ($1,$2) on conflict do nothing',[ws,f]);
  const addCase=async(ws,org,over={})=>(await pool.query(`insert into public.app_bargaining_cases(workspace_id,organization_id,year,kind,title,status,tentative_on,updated_at,deleted_at)
    values ($1,$2,2026,'wage',$3,$4,$5,$6,$7) returning id`,[ws,org,over.title||'2026 임금교섭',over.status||'bargaining',over.tentative_on||null,over.updated_at||new Date().toISOString(),over.deleted_at||null])).rows[0].id;
  const H=(org,o={})=>({organization_id:org,field:'tentative_on',day:'2026-12-12',basis:'가상지부가 12일에 잠정합의했다고 알림',origin:'telegram',source_ref:'hint:tg:abc123:1',...o});
  const save=(ws,rows)=>server('select public.app_bargaining_hints_save($1,$2::jsonb) r',[ws,JSON.stringify(rows)]).then(r=>r[0].r);
  const ready=ws=>server('select public.app_bargaining_hints_ready($1) r',[ws]).then(r=>r[0].r);
  const hints=async()=>(await pool.query("select id,workspace_id::text ws,case_id::text c,field,value_day::text d,basis,origin,status from public.app_bargaining_hints order by created_at,field")).rows;
  const caseRow=async id=>(await pool.query('select tentative_on::text t,signed_on::text s,status from public.app_bargaining_cases where id=$1',[id])).rows[0];
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);

  await t.test('plan: expanded rules, full flow, summary 3 lines, precheck all yes, nothing widened',async()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');}
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\bto (anon|public)\b|disable row level security|(create|alter|drop) trigger|drop policy|alter role|vault\.|cron\.|rtw_|create or replace/i);
   assert.equal(code.match(/create table/g).length,1);assert.doesNotMatch(code,/alter table (?!public\.app_bargaining_hints enable row level security)/);
   assert.doesNotMatch(code,/grant[^;]*on table public\.app_bargaining_(cases|mandates|ratifications)/);
   assert.equal(summary.trim().split('\n').length,3);
   for(const r of beforeCheck)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
  });
  await t.test('dry-run leaves everything, apply passes postcheck',async()=>{
   const dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const done=await run('apply','9982');assert.equal(done.ok,true,done.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
  });
  let caseA;
  await t.test('save: server key only, needs both features, only the newest open case of that organization, only an empty field, same suggestion once',async()=>{
   await pool.query("delete from public.app_operator_features where feature in ('bargaining','telegram','calls')");
   caseA=await addCase(WS_A,ORG_A,{updated_at:'2026-12-01T00:00:00Z'}); // 아래 '더 최근에 고친' 건(2027-01)보다 늘 앞선 때 — 실제 지금을 쓰면 2027년부터 순서가 뒤집힌다
   for(const fn of [owner,stranger]){await assert.rejects(fn('select public.app_bargaining_hints_save($1,$2::jsonb)',[WS_A,'[]']),{code:'42501'});await assert.rejects(fn('select public.app_bargaining_hints_ready($1)',[WS_A]),{code:'42501'});}
   await assert.rejects(as('anon','','select public.app_bargaining_hints_ready($1)',[WS_A]),{code:'42501'});
   await assert.rejects(server('select count(*) from public.app_bargaining_hints'),{code:'42501'});
   assert.deepEqual(await ready(WS_A),{on:false,organization_ids:[]});
   assert.deepEqual(await save(WS_A,[H(ORG_A)]),{ok:true,added:0,skipped:1,reason:'OFF'});
   await feature(WS_A,'bargaining');assert.deepEqual(await ready(WS_A),{on:false,organization_ids:[]});
   assert.deepEqual(await save(WS_A,[H(ORG_A)]),{ok:true,added:0,skipped:1}); // 텔레그램 기능 없음
   await feature(WS_A,'telegram');assert.deepEqual(await ready(WS_A),{on:true,organization_ids:[ORG_A]});assert.deepEqual(await ready(WS_B),{on:false,organization_ids:[]});
   for(const bad of [[H(ORG_A,{field:'status'})],[H(ORG_A,{field:'valid_to'})],[H(ORG_A,{day:'12/12'})],[H(ORG_A,{organization_id:'x'})],[H(ORG_A,{origin:'mail'})],[H(ORG_A,{extra:1})],[{}],Array.from({length:11},()=>H(ORG_A))])
    await assert.rejects(save(WS_A,bad),e=>e.message==='BAD_INPUT');
   await assert.rejects(server('select public.app_bargaining_hints_save($1,$2::jsonb)',[WS_A,'{}']),e=>e.message==='BAD_INPUT');
   // 남의 조직·없는 날짜·모양 틀린 참조는 조용히 건너뜀
   assert.deepEqual(await save(WS_A,[H(ORG_B),H(ORG_A,{day:'2026-02-31'}),H(ORG_A,{source_ref:'bad ref'}),H(ORG_A,{basis:''})]),{ok:true,added:0,skipped:4});
   assert.deepEqual(await save(WS_A,[H(ORG_A,{basis:'  가상지부가\n12일에 잠정합의 '+'가'.repeat(300)}),H(ORG_A),H(ORG_A,{field:'signed_on',day:'2026-12-20'})]),{ok:true,added:2,skipped:1});
   let rows=await hints();assert.equal(rows.length,2);
   assert.deepEqual(rows.map(r=>[r.ws,r.c,r.field,r.d,r.origin,r.status]),[[WS_A,caseA,'signed_on','2026-12-20','telegram','open'],[WS_A,caseA,'tentative_on','2026-12-12','telegram','open']]);
   assert.ok([...rows[1].basis].length===200&&!/\n/.test(rows[1].basis));
   assert.deepEqual(await caseRow(caseA),{t:null,s:null,status:'bargaining'}); // 후보만 — 교섭 건은 그대로
   // 더 최근에 고친 진행 중인 건이 생기면 그 건으로, 체결·지운 건은 고르지 않음, 칸이 차 있으면 묻지 않음
   await addCase(WS_A,ORG_A,{status:'concluded',updated_at:'2027-01-03T00:00:00Z'});await addCase(WS_A,ORG_A,{deleted_at:'2027-01-01T00:00:00Z',updated_at:'2027-01-02T00:00:00Z'});
   const newer=await addCase(WS_A,ORG_A,{title:'2026 단체교섭',updated_at:'2027-01-01T00:00:00Z',tentative_on:'2026-12-01'});
   assert.deepEqual(await save(WS_A,[H(ORG_A,{day:'2026-12-13'}),H(ORG_A,{field:'broke_off_on',day:'2026-11-30'})]),{ok:true,added:1,skipped:1});
   rows=await hints();assert.deepEqual(rows.filter(r=>r.c===newer).map(r=>[r.field,r.d]),[['broke_off_on','2026-11-30']]);
   await pool.query('update public.app_bargaining_cases set deleted_at=now() where id=$1',[newer]);
  });
  await t.test('owner sees and decides; stranger, feature-off and anon see nothing; columns other than status are closed',async()=>{
   const mine=await owner("select id,field,status from public.app_bargaining_hints where status='open' order by field");assert.equal(mine.length,3);
   assert.deepEqual(await stranger('select id from public.app_bargaining_hints'),[]);
   await assert.rejects(as('anon','','select id from public.app_bargaining_hints'),{code:'42501'});
   const id=mine.find(r=>r.field==='tentative_on').id,signed=mine.find(r=>r.field==='signed_on').id;
   await assert.rejects(owner("update public.app_bargaining_hints set value_day='2026-01-01' where id=$1",[id]),{code:'42501'});
   await assert.rejects(owner("insert into public.app_bargaining_hints(workspace_id,case_id,field,value_day,basis,origin,source_ref) values ($1,$2,'signed_on','2026-01-01','x','telegram','hint:tg:x:1')",[WS_A,caseA]),{code:'42501'});
   await assert.rejects(owner('delete from public.app_bargaining_hints where id=$1',[id]),{code:'42501'});
   // 남·서버 키·비로그인은 [넣기]를 못 부른다
   await assert.rejects(stranger('select public.app_bargaining_hint_apply($1) r',[id]),e=>e.message==='NOT_FOUND');
   await assert.rejects(server('select public.app_bargaining_hint_apply($1) r',[id]),{code:'42501'});await assert.rejects(as('anon','','select public.app_bargaining_hint_apply($1) r',[id]),{code:'42501'});
   assert.deepEqual(await caseRow(caseA),{t:null,s:null,status:'bargaining'});
   // [넣기]: 빈 칸에만, 한 번만. 진행상황은 건드리지 않는다
   // 위임 열쇠(AI 연결, client_id 있음)로는 넣기·되돌리기를 못 부른다 — 사람이 화면에서 누른 것만. 교섭 건은 그대로.
   const viaAi=async sql=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[OWNER]);await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:OWNER,role:'authenticated',client_id:'00000000-0000-4000-8000-00000000c11e'})]);await c.query('set local role authenticated');const r=await c.query(sql,[id]);await c.query('commit');return r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
   await assert.rejects(viaAi('select public.app_bargaining_hint_apply($1) r'),e=>e.message==='NOT_ALLOWED');await assert.rejects(viaAi('select public.app_bargaining_hint_undo($1) r'),e=>e.message==='NOT_ALLOWED');
   assert.deepEqual(await caseRow(caseA),{t:null,s:null,status:'bargaining'});
   assert.deepEqual((await owner('select public.app_bargaining_hint_apply($1) r',[id]))[0].r,{ok:true,case_id:caseA,field:'tentative_on',day:'2026-12-12'});
   assert.deepEqual(await caseRow(caseA),{t:'2026-12-12',s:null,status:'bargaining'});
   assert.deepEqual((await owner('select public.app_bargaining_hint_apply($1) r',[id]))[0].r,{ok:false,reason:'DECIDED'});
   // 같은 후보는 다시 묻지 않고(넣음·아님 뒤에도), 칸이 찼으니 다른 날짜도 묻지 않는다
   assert.deepEqual(await save(WS_A,[H(ORG_A),H(ORG_A,{day:'2026-12-14'})]),{ok:true,added:0,skipped:2});
   // [되돌리기]: 넣은 값 그대로일 때만
   assert.deepEqual((await owner('select public.app_bargaining_hint_undo($1) r',[id]))[0].r,{ok:true});assert.deepEqual(await caseRow(caseA),{t:null,s:null,status:'bargaining'});
   assert.deepEqual((await owner('select public.app_bargaining_hint_undo($1) r',[id]))[0].r,{ok:false,reason:'NOT_APPLIED'});
   await owner('select public.app_bargaining_hint_apply($1) r',[id]);await pool.query("update public.app_bargaining_cases set tentative_on='2026-12-15' where id=$1",[caseA]);
   assert.deepEqual((await owner('select public.app_bargaining_hint_undo($1) r',[id]))[0].r,{ok:false,reason:'CHANGED'});assert.equal((await caseRow(caseA)).t,'2026-12-15');
   // 그사이 사람이 칸을 채웠으면 [넣기]는 덮지 않는다
   await pool.query("update public.app_bargaining_cases set signed_on='2026-12-21' where id=$1",[caseA]);
   assert.deepEqual((await owner('select public.app_bargaining_hint_apply($1) r',[signed]))[0].r,{ok:false,reason:'FILLED'});assert.equal((await caseRow(caseA)).s,'2026-12-21');
   // [아님]: 상태 칸만 고친다
   await owner("update public.app_bargaining_hints set status='rejected',decided_at=now(),updated_at=now() where id=$1",[signed]);
   assert.equal((await hints()).find(r=>r.id===signed).status,'rejected');
   // 기능을 끄면 주인도 못 보고 못 넣는다(서버가 막음)
   await pool.query("delete from public.app_operator_features where workspace_id=$1 and feature='bargaining'",[WS_A]);
   assert.deepEqual(await owner('select id from public.app_bargaining_hints'),[]);
   await assert.rejects(owner('select public.app_bargaining_hint_undo($1) r',[id]),e=>e.message==='NOT_FOUND');
   await feature(WS_A,'bargaining');
  });
  await t.test('at most 50 open suggestions; rollback removes the table and functions and keeps the case dates',async()=>{
   const c2=await addCase(WS_A,ORG_A,{title:'가상 보충교섭',updated_at:'2028-01-01T00:00:00Z'});
   await pool.query(`insert into public.app_bargaining_hints(workspace_id,case_id,field,value_day,basis,origin,source_ref) select $1,$2,'demand_sent_on',date '2026-01-01'+g,'가상','telegram','hint:tg:fill:'||g from generate_series(1,50) g`,[WS_A,c2]);
   assert.deepEqual(await save(WS_A,[H(ORG_A,{field:'first_session_on',day:'2026-03-03'})]),{ok:true,added:0,skipped:1});
   const kept=await caseRow(caseA);await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await caseRow(caseA),kept);
   await assert.rejects(pool.query(rollbackSQL),/BARGAINING_HINTS_ROLLBACK_BLOCKED/);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});
