// Fresh local PostgreSQL only. No Supabase, Google, OpenAI or production credentials. All data synthetic.
// NTP-내틀 DB(20261226120000_note_prop_templates, 요청 #4332): 주인이면서 운영자 기능 full_app 작업공간만 읽기·쓰기(이슈 #5071), 다른 작업공간·anon·service_role 거절,
// 이름·칸 모양 검사, 작업공간마다 30개, 작업공간·id·시각 고치기 불가, id·시각 넣기 불가, 작업공간 안 이름 하나,
// 공유·다른 함수가 읽지 않음, 틀을 고치고 지워도 폴더 칸은 그대로, 되돌리기(저장한 틀이 있으면 멈춤).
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
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261226120000',name='note_prop_templates',stem=version+'_'+name,T='public.app_note_prop_templates';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const prerequisites=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  revoke usage on schema private from service_role;
  create table public.app_operator_features(workspace_id uuid not null references public.app_workspaces(id) on delete cascade,feature text not null,
   constraint app_operator_features_pkey primary key(workspace_id,feature),
   constraint app_operator_features_feature_check check (feature in ('calls','ai_no_cap','ai_on','full_app')));
  alter table public.app_operator_features enable row level security;
  revoke all on public.app_operator_features from public,anon,authenticated,service_role;
  create or replace function private.app_workspace_has_feature(p_workspace uuid,p_feature text) returns boolean language sql stable security definer set search_path='' as
   $$ select exists(select 1 from public.app_operator_features f where f.workspace_id=p_workspace and f.feature=p_feature) $$;
  revoke all on function private.app_workspace_has_feature(uuid,text) from public,anon,authenticated,service_role;
  grant execute on function private.app_workspace_has_feature(uuid,text) to authenticated;
  create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
   select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
  create function private.app_my_feature_workspaces(p_feature text) returns setof uuid language sql stable security definer set search_path='' as $$
   select f.workspace_id from public.app_operator_features f where f.feature=p_feature and f.workspace_id in (select private.app_my_owner_workspaces()) $$;
  revoke all on function private.app_my_owner_workspaces(), private.app_my_feature_workspaces(text) from public,anon,authenticated,service_role;
  grant execute on function private.app_my_owner_workspaces() to authenticated,service_role;
  grant execute on function private.app_my_feature_workspaces(text) to authenticated;`;
const FULL=ws=>`insert into public.app_operator_features(workspace_id,feature) values ('${ws}','full_app') on conflict do nothing`;
// 가짜 틀: '가상 산행' — 칸 id 없는 칸 모양 목록.
const props=(first='가상 산 이름')=>[{name:first,type:'text'},{name:'높이',type:'number',unit:'m'},{name:'번호',type:'autonum',prefix:'M-',digits:3},{name:'자리',type:'select',options:[['가상 북쪽',1],['가상 남쪽',2]]}];

test('note prop templates db: plan, dry-run, apply, owner boundary, checks, 30 per workspace, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'note-prop-templates-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);await pool.query(FULL(WS_A));await pool.query(FULL(WS_B));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),server=fn=>as('service_role','',fn),anon=fn=>as('anon','',fn);
  const ins=`insert into ${T}(workspace_id,name,props) values ($1,$2,$3::jsonb) returning id,created_at,updated_at`;
  const J=v=>JSON.stringify(v);
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);
  const allYes=rows=>{assert.ok(rows.length>0);for(const r of rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);};
  const expects=sql=>[...sql.matchAll(/^-- expect: (.+) = (.+)$/gm)].map(m=>m[1]);

  await t.test('files: expanded rules, one invoker trigger function, no definer, no anon/public grant, summary 3 lines, every item has an expect line',()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');
   assert.deepEqual([...plan.functions],['private.app_note_prop_templates_guard']);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');
   assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/security definer|rtw_|app_collab|\bto (anon|public|service_role)\b|alter table public\.app_note(s|_folders)\b|create or replace/i);
   assert.match(code,/insert into supabase_migrations\.schema_migrations[\s\S]*commit;\s*$/);
   assert.doesNotMatch(rollbackSQL.replace(/--.*$/gm,''),/app_notes|app_note_folders|truncate|cascade|grant /i);
   for(const sql of [precheck,postcheck]){const items=[...sql.matchAll(/select '([^']+)' as item|union all select '([^']+)',/g)].map(m=>m[1]||m[2]);assert.deepEqual(expects(sql).sort(),items.sort());}
  });
  await t.test('precheck yes, dry-run changes nothing, apply passes postcheck, second apply refused',async()=>{
   allYes(beforeCheck);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   const after=await readOnly(postcheck);allYes(after);assert.equal(after.length,7);
   assert.equal(beforeCheck.length,9);
   assert.equal((await run('apply','9993')).ok,false);
  });
  let first;
  await t.test('owner saves, lists, renames, edits, deletes; one name per workspace; server sets id and times',async()=>{
   const row=(await owner(c=>c.query(ins,[WS_A,'가상 산행',J(props())]))).rows[0];first=row.id;
   assert.match(row.id,/^[0-9a-f-]{36}$/);
   await owner(c=>c.query(ins,[WS_A,'가상 독서',J([{name:'지은이',type:'text'}])]));
   await owner(c=>c.query(ins,[WS_A,'가'.repeat(20),J(props())]));
   assert.equal((await owner(c=>c.query(`select 1 from ${T}`))).rows.length,3);
   await assert.rejects(owner(c=>c.query(ins,[WS_A,'가상 산행',J(props())])),{code:'23505'});
   await pool.query(`update ${T} set updated_at='2026-01-01T00:00:00Z' where id=$1`,[first]);
   await owner(c=>c.query(`update ${T} set name='가상 산행(새)',props=$2::jsonb where id=$1`,[first,J(props('바뀐 칸'))]));
   const got=(await owner(c=>c.query(`select name,props,updated_at,created_at from ${T} where id=$1`,[first]))).rows[0];
   assert.equal(got.name,'가상 산행(새)');assert.equal(got.props[0].name,'바뀐 칸');
   assert.ok(new Date(got.updated_at)>new Date('2026-06-01T00:00:00Z'),'고치면 updated_at은 서버가 지금으로');
   for(const col of ['workspace_id=$2','id=gen_random_uuid()','created_at=now()','updated_at=now()'])
    await assert.rejects(owner(c=>c.query(`update ${T} set ${col} where id=$1`,col.includes('$2')?[first,WS_B]:[first])),/permission denied/,col);
   await assert.rejects(owner(c=>c.query(`insert into ${T}(id,workspace_id,name,props) values (gen_random_uuid(),$1,'x',$2::jsonb)`,[WS_A,J(props())])),/permission denied/);
   await assert.rejects(owner(c=>c.query(`insert into ${T}(workspace_id,name,props,created_at) values ($1,'x',$2::jsonb,now())`,[WS_A,J(props())])),/permission denied/);
   await assert.rejects(owner(c=>c.query(`insert into ${T}(workspace_id,name,props,updated_at) values ($1,'x',$2::jsonb,now())`,[WS_A,J(props())])),/permission denied/);
   await assert.rejects(owner(c=>c.query(`truncate ${T}`)),/permission denied/);
   const extra=(await owner(c=>c.query(ins,[WS_A,'지울 틀',J(props())]))).rows[0].id;
   assert.equal((await owner(c=>c.query(`delete from ${T} where id=$1`,[extra]))).rowCount,1);
  });
  await t.test('shape checks: bad names and props refused, size cap 16384 bytes, same name in another workspace allowed',async()=>{
   for(const bad of ['','  ',' 앞빈칸','뒤빈칸 ','가'.repeat(21),'줄\n바꿈','탭\t글'])
    await assert.rejects(owner(c=>c.query(ins,[WS_A,bad,J(props())])),{code:'23514'},J(bad));
   const big=n=>[{name:'큰 칸',type:'text',pad:'a'.repeat(n)}];
   const bads=[{},'"글"','7','null',[],['글'],[1],[null],[[{name:'속',type:'text'}]],[{name:'가',type:'text'},'글'],Array.from({length:21},(_,i)=>({name:'칸'+i,type:'text'})),big(16384)];
   for(const d of bads)await assert.rejects(owner(c=>c.query(ins,[WS_A,'틀',typeof d==='string'?d:J(d)])),{code:'23514'},J(d).slice(0,60));
   await assert.rejects(owner(c=>c.query(`insert into ${T}(workspace_id,name,props) values ($1,'틀',null)`,[WS_A])),{code:'23502'});
   await assert.rejects(owner(c=>c.query(`update ${T} set name='' where id=$1`,[first])),{code:'23514'});
   await assert.rejects(owner(c=>c.query(`update ${T} set props='[]'::jsonb where id=$1`,[first])),{code:'23514'});
   await owner(c=>c.query(ins,[WS_A,'큰 틀',J(big(16000))]));
   await owner(c=>c.query(ins,[WS_A,'스무 칸',J(Array.from({length:20},(_,i)=>({name:'칸'+i,type:'text'})))]));
   await stranger(c=>c.query(ins,[WS_B,'가상 산행(새)',J(props())]));
  });
  await t.test('boundaries: other workspace id, stranger, anon and server blocked; no other function reads the table',async()=>{
   await assert.rejects(owner(c=>c.query(ins,[WS_B,'남의 틀',J(props())])),/row-level security/);
   await assert.rejects(stranger(c=>c.query(ins,[WS_A,'남의 틀',J(props())])),/row-level security/);
   assert.equal((await stranger(c=>c.query(`select 1 from ${T} where workspace_id=$1`,[WS_A]))).rows.length,0);
   assert.equal((await stranger(c=>c.query(`update ${T} set name='남' where workspace_id=$1`,[WS_A]))).rowCount,0);
   assert.equal((await stranger(c=>c.query(`delete from ${T} where workspace_id=$1`,[WS_A]))).rowCount,0);
   assert.equal((await owner(c=>c.query(`select 1 from ${T} where workspace_id=$1`,[WS_B]))).rows.length,0);
   assert.equal((await owner(c=>c.query(`delete from ${T} where workspace_id=$1`,[WS_B]))).rowCount,0);
   await assert.rejects(owner(c=>c.query(`update ${T} set name='옮김' where id=$1 returning workspace_id`,[first]).then(()=>c.query(`update ${T} set workspace_id=$1`,[WS_B]))),/permission denied/);
   for(const fn of [anon,server]){
    await assert.rejects(fn(c=>c.query(`select 1 from ${T}`)),/permission denied/);
    await assert.rejects(fn(c=>c.query(ins,[WS_A,'x',J(props())])),/permission denied/);
    await assert.rejects(fn(c=>c.query(`update ${T} set name='x'`)),/permission denied/);
    await assert.rejects(fn(c=>c.query(`delete from ${T}`)),/permission denied/);
   }
   // 로그인 없는 authenticated(주인 판정 실패)도 줄을 못 본다.
   assert.equal((await as('authenticated','',c=>c.query(`select 1 from ${T}`))).rows.length,0);
   for(const role of ['authenticated','anon','service_role'])
    await assert.rejects(as(role,OWNER,c=>c.query('select private.app_note_prop_templates_guard()')),/permission denied|trigger functions can only be called as triggers/);
   assert.equal((await pool.query("select has_function_privilege('authenticated','private.app_note_prop_templates_guard()','execute') ok")).rows[0].ok,false);
   // 이 표를 읽는 다른 함수·뷰가 없다(공유·AI 연결 길로 열리지 않음).
   assert.equal((await pool.query("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prosrc like '%app_note_prop_templates%' and p.proname<>'app_note_prop_templates_guard'")).rows[0].n,0);
   assert.equal((await pool.query("select count(*)::int n from pg_views where definition like '%app_note_prop_templates%'")).rows[0].n,0);
   assert.equal((await pool.query(`select count(*)::int n from ${T} where workspace_id=$1`,[WS_A])).rows[0].n,5);
  });
  await t.test('operator only: a workspace without full_app reads nothing and cannot insert, update or delete (server refuses, not the screen)',async()=>{
   const mine=(await stranger(c=>c.query(ins,[WS_B,'운영자일 때 만든 틀',J(props())]))).rows[0].id;
   const nB=(await pool.query(`select count(*)::int n from ${T} where workspace_id=$1`,[WS_B])).rows[0].n;
   await pool.query("delete from public.app_operator_features where workspace_id=$1",[WS_B]);
   assert.equal((await stranger(c=>c.query(`select 1 from ${T}`))).rows.length,0);
   await assert.rejects(stranger(c=>c.query(ins,[WS_B,'거절될 틀',J(props())])),/row-level security/);
   assert.equal((await stranger(c=>c.query(`update ${T} set name='바꿈' where id=$1`,[mine]))).rowCount,0);
   assert.equal((await stranger(c=>c.query(`delete from ${T} where id=$1`,[mine]))).rowCount,0);
   assert.equal((await pool.query(`select count(*)::int n from ${T} where workspace_id=$1`,[WS_B])).rows[0].n,nB); // 줄은 지워지지 않고 남는다
   // 다른 기능 키로는 열리지 않는다.
   await pool.query("insert into public.app_operator_features(workspace_id,feature) values ($1,'ai_on'),($1,'calls')",[WS_B]);
   assert.equal((await stranger(c=>c.query(`select 1 from ${T}`))).rows.length,0);
   await assert.rejects(stranger(c=>c.query(ins,[WS_B,'거절될 틀',J(props())])),/row-level security/);
   // 운영자 작업공간은 그대로.
   assert.ok((await owner(c=>c.query(`select 1 from ${T}`))).rows.length>0);
   await pool.query(FULL(WS_B));
   assert.equal((await stranger(c=>c.query(`select 1 from ${T}`))).rows.length,nB);
  });
  await t.test('prerequisite: without the full_app key in the allowed list the migration does not start',async()=>{
   const c=await pool.connect();
   try{await c.query('begin');await c.query('alter table public.app_note_prop_templates rename to app_note_prop_templates_x');await c.query('alter function private.app_note_prop_templates_guard() rename to app_note_prop_templates_guard_x');
    await c.query("delete from supabase_migrations.schema_migrations where version=$1",[version]);
    await c.query("delete from public.app_operator_features where feature='full_app'");
    await c.query("alter table public.app_operator_features drop constraint app_operator_features_feature_check");
    await c.query("alter table public.app_operator_features add constraint app_operator_features_feature_check check (feature in ('calls','ai_no_cap','ai_on'))");
    await c.query('savepoint s');
    await assert.rejects(c.query(migration.replace(/^begin;/,'').replace(/commit;\s*$/,'')),/NOTE_PROP_TEMPLATES_PREREQUISITE_CHANGED/);
   }finally{await c.query('rollback');c.release();}
   assert.equal((await pool.query(`select count(*)::int n from ${T}`)).rows[0].n>0,true);
  });
  await t.test('30 per workspace: the 31st is refused, another workspace is not affected, deleting frees a slot',async()=>{
   for(let i=5;i<30;i++)await owner(c=>c.query(ins,[WS_A,'채움 '+i,J([{name:'칸',type:'text'}])]));
   assert.equal((await pool.query(`select count(*)::int n from ${T} where workspace_id=$1`,[WS_A])).rows[0].n,30);
   await assert.rejects(owner(c=>c.query(ins,[WS_A,'서른한 번째',J(props())])),e=>e.code==='23514'&&/NOTE_PROP_TEMPLATES_FULL/.test(e.message));
   await stranger(c=>c.query(ins,[WS_B,'남은 자리',J(props())]));
   await owner(c=>c.query(`update ${T} set name='가득 찬 뒤 이름 바꾸기' where id=$1`,[first])); // 고치기는 개수와 무관
   await owner(c=>c.query(`delete from ${T} where name='채움 5'`));
   await owner(c=>c.query(ins,[WS_A,'다시 서른 번째',J(props())]));
   // 두 창이 함께 넣어도 30을 넘지 못한다(잠금으로 한 번에 하나씩 센다).
   await owner(c=>c.query(`delete from ${T} where name in ('채움 6','채움 7')`));
   const both=await Promise.allSettled(['함께 1','함께 2','함께 3'].map(n=>owner(c=>c.query(ins,[WS_A,n,J(props())]))));
   assert.equal(both.filter(r=>r.status==='fulfilled').length,2);
   assert.equal((await pool.query(`select count(*)::int n from ${T} where workspace_id=$1`,[WS_A])).rows[0].n,30);
  });
  await t.test('workspace removal takes its templates; rollback stops while templates exist, then removes table, function and record; re-apply works',async()=>{
   await pool.query("insert into public.app_workspaces(id,slug,name) values ('21000000-0000-4000-8000-0000000000ff','tmp','가상 임시')");
   await pool.query(`insert into ${T}(workspace_id,name,props) values ('21000000-0000-4000-8000-0000000000ff','임시 틀',$1::jsonb)`,[J(props())]);
   await pool.query("delete from public.app_workspaces where id='21000000-0000-4000-8000-0000000000ff'");
   assert.equal((await pool.query(`select count(*)::int n from ${T} where workspace_id='21000000-0000-4000-8000-0000000000ff'`)).rows[0].n,0);
   const ws=(await pool.query('select count(*)::int n from public.app_workspaces')).rows[0].n;
   await assert.rejects(pool.query(rollbackSQL),/saved templates exist/);await pool.query('rollback');
   assert.ok((await pool.query(`select count(*)::int n from ${T}`)).rows[0].n>=32); // 멈추면 한 줄도 사라지지 않는다
   await pool.query(`delete from ${T}`);
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'아니오',r.item);
   allYes(await readOnly(precheck));
   assert.equal((await pool.query('select count(*)::int n from public.app_workspaces')).rows[0].n,ws);
   await pool.query(migration);
   allYes(await readOnly(postcheck));
  });
 }finally{
  await closePool(pool);
  await cluster?.stop();
 }
});
