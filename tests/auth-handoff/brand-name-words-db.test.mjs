// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 함수가 돌려주는 안내 글 세 곳의 앱 이름을 '복둥닷컴'으로(20270128000000_brand_name_words, 요청 #5424).
// - 앞 상태는 저장소에 있는 그 함수의 마지막 정의(번호 순 전수로 찾음)를 그대로 넣는다. 앞 번호의 migration이 나중에 끼어들어 다시 만들면 이 시험이 먼저 떨어진다(뒤 번호의 옛 이름은 tests/brand-old-name-visible.test.mjs가 본다).
// - 지키는 것: 이름 글자 하나씩만 다름, INVOKER·search_path·실행권 그대로, 불러 보면 새 이름이 나옴, 원문이 다르면 멈춤, 되돌리면 앞과 글자까지 같음.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,WS_A,ORG_A} from './basket4-fixture.mjs';
import {prepareMigration,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
import {NAME} from '../../app/brand/faces.mjs';
const version='20270128000000',name='brand_name_words',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
// [함수, 실행권 서명, 앞 이름, 이 migration 앞의 마지막 정의가 든 파일]
const FUNCTIONS=[
 ['public.app_mcp_google_where','()','Web2는','20261120090000_mcp_claude_read.sql'],
 ['public.app_mcp_day_get','(date, integer)','Web2는','20270110001000_mcp_day_line_to_diary.sql'],
 ['private.app_tg_send_preview_text','(uuid)','WORK ON+','20261218190000_tg_send_files_db.sql'],
];
const block=(sql,fn)=>sql.match(new RegExp('create (?:or replace )?function '+fn.replace('.','\\.')+'\\([\\s\\S]*?\\n\\$\\$;'))?.[0];
const JOB='51000000-0000-4000-8000-000000000001',CONTACT='52000000-0000-4000-8000-000000000001';
// 세 함수가 읽는 칸만 가진 합성 표와 문지기 자리(문지기 자체는 각 migration의 DB 시험이 본다).
const prerequisites=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  create function private.app_mcp_gate(p_tool text) returns uuid language sql stable set search_path = '' as $$ select '${WS_A}'::uuid $$;
  create function private.app_mcp_gate_done(p_tool text, p_count integer, p_withheld integer) returns void language sql set search_path = '' as $$ select $$;
  create function private.app_mcp_clip(p_text text, p_max integer) returns text language sql immutable set search_path = '' as $$ select pg_catalog.left(p_text, p_max) $$;
  create function private.app_mcp_page(p_text text, p_page integer) returns jsonb language sql immutable set search_path = '' as $$ select pg_catalog.jsonb_build_object('text', p_text, 'page', p_page) $$;
  create table public.app_profiles(user_id uuid primary key, view_prefs jsonb);
  create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, kind text not null, journal_day date, raw_text text not null,
    attachments jsonb not null default '[]', deleted_at timestamptz);
  create table public.app_tg_sends(id uuid primary key, workspace_id uuid not null, text text not null, files jsonb not null default '[]', preview jsonb, confirm_level text);
  create table public.app_tg_send_items(id uuid primary key default gen_random_uuid(), job_id uuid not null, workspace_id uuid not null, position integer not null, tg_user_id bigint not null,
    name text not null, status text not null, reason text, contact_id uuid, peer_kind text not null default 'user');
  create table public.app_tg_contacts(id uuid primary key, workspace_id uuid not null, roles jsonb not null default '[]', trusted_at timestamptz not null, deleted_at timestamptz);
  grant select on public.app_profiles, public.app_notes, public.app_tg_sends, public.app_tg_send_items, public.app_tg_contacts, public.app_suborganizations to authenticated;
  insert into public.app_profiles values ('${OWNER}', '{"report_calendar":"가상 달력"}');
  insert into public.app_notes(workspace_id, kind, journal_day, raw_text) values ('${WS_A}', 'diary', '2026-12-01', '가상 일기');
  insert into public.app_tg_contacts values ('${CONTACT}', '${WS_A}', '[{"org_id":"${ORG_A}","title":"가상 직책"}]', now() - interval '3 days', null);
  insert into public.app_tg_sends(id, workspace_id, text, confirm_level) values ('${JOB}', '${WS_A}', '가상 글', 'strict');
  insert into public.app_tg_send_items(job_id, workspace_id, position, tg_user_id, name, status, contact_id) values ('${JOB}', '${WS_A}', 1, 1234567, '가상 사람', 'draft', '${CONTACT}');`;

test('앞 정의: 이 번호 앞에서 세 함수를 만드는 마지막 migration은 표에 적은 파일이고, 이 migration은 이름 글자 하나씩만 바꾼다',async()=>{
 const files=readdirSync(join(root,'supabase/migrations')).filter(f=>f.endsWith('.sql')).sort();
 const migration=await read('supabase/migrations/'+stem+'.sql'),rollback=await read('docs/'+stem+'.rollback.sql');
 const all=await Promise.all(files.map(async f=>[f,await read('supabase/migrations/'+f)]));
 for(const [fn,sig,old,last] of FUNCTIONS){
  const makers=all.filter(([f,s])=>f<stem&&block(s,fn)).map(([f])=>f);
  assert.equal(makers.at(-1),last,`${fn}: 앞 판이 표와 다르면 그 판에서 다시 만든다`);
  const source=block(all.find(([f])=>f===last)[1],fn).replace(/^create (?:or replace )?function/,'create or replace function');
  assert.equal(source.split(old).length,2,fn);
  assert.equal(block(migration,fn),source.replace(old,old==='Web2는'?NAME+'은':NAME),fn);
  assert.equal(block(rollback,fn),source,fn);
  for(const sql of [migration,rollback])assert.ok(sql.includes(`revoke all on function ${fn}${sig} from public, anon, service_role;\ngrant execute on function ${fn}${sig} to authenticated;`),fn);
 }
 const code=migration.replace(/--.*$/gm,'');
 assert.equal((code.match(/create or replace function/g)||[]).length,3);
 assert.doesNotMatch(code,/\bto (anon|public|service_role)\b|(create|drop|alter) (policy|table|trigger|index|role)|row level security|security definer|rtw_|storage\./i);
});

test('brand name words: plan, dry-run, apply, called text, changed source stops, rollback',{timeout:200000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'brand-name-words-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  const size=await read('supabase/migrations/20261218190000_tg_send_files_db.sql');
  await pool.query(block(size,'private.app_tg_file_size'));await pool.query('grant execute on function private.app_tg_file_size(jsonb) to authenticated');
  for(const [fn,sig,,last] of FUNCTIONS){
   await pool.query(block(await read('supabase/migrations/'+last),fn));
   await pool.query(`revoke all on function ${fn}${sig} from public, anon, service_role; grant execute on function ${fn}${sig} to authenticated;`);
  }
  const [migration,precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all([read('supabase/migrations/'+stem+'.sql'),...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k))]);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const call=async sql=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[OWNER]);await c.query('set local role authenticated');const r=await c.query(sql);await c.query('commit');return JSON.stringify(r.rows[0].r);}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const said=()=>Promise.all(['select public.app_mcp_google_where() as r',"select public.app_mcp_day_get('2026-12-01') as r",`select private.app_tg_send_preview_text('${JOB}') as r`].map(call));
  const attempt=async sql=>{const c=await pool.connect();try{await c.query(sql);}catch(e){await c.query('rollback');throw e;}finally{c.release();}};

  await t.test('plan: 확장 규칙으로 받고 짝 파일이 모양에 맞다',()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded',JSON.stringify(plan.reason||''));assert.equal(plan.functions.length,3);}
   assert.equal(summary.trim().split('\n').length,3);
  });
  const before=(await pool.query(snapshot)).rows,old=await said(),check=await readOnly(precheck);
  assert.match(old[0],/Web2는/);assert.match(old[1],/Web2는/);assert.match(old[2],/WORK ON\+ → 텔레그램 보내기/);
  await t.test('원문이 저장소와 다르면 멈추고 아무것도 바꾸지 않는다',async()=>{
   const src=block(await read('supabase/migrations/20261120090000_mcp_claude_read.sql'),'public.app_mcp_google_where').replace('create function','create or replace function');
   await pool.query(src.replace('Web2는 일정과','다른 글 일정과'));
   assert.equal((await run('apply','9000')).ok,false);
   await assert.rejects(attempt(migration),/BRAND_NAME_WORDS_PREREQUISITE_CHANGED/);
   await pool.query(src);assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  assert.deepEqual(check.filter(r=>r.value==='아니오'),[]);
  {const r=await run('dry-run','9001');assert.equal(r.ok,true,r.summary);}
  assert.deepEqual((await pool.query(snapshot)).rows,before);
  {const r=await run('apply','9002');assert.equal(r.ok,true,r.summary);}
  const after=await readOnly(postcheck);
  assert.deepEqual(after.filter(r=>r.value==='아니오'),[]);
  assert.equal(after.find(r=>r.item==='function grants').value,check.find(r=>r.item==='function grants').value);
  await t.test('불러 보면 이름만 새것이고 나머지 답은 같다',async()=>{
   const now=await said();
   assert.deepEqual(now,[old[0].replace('Web2는',NAME+'은'),old[1].replace('Web2는',NAME+'은'),old[2].replace('WORK ON+',NAME)]);
  });
  assert.equal((await run('apply','9003')).ok,false,'두 번 적용은 멈춘다');
  await attempt(rollbackSQL);
  assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await said(),old);
  await assert.rejects(attempt(rollbackSQL),/BRAND_NAME_WORDS_ROLLBACK_BLOCKED/);
 }finally{if(pool)await closePool(pool);await cluster.stop().catch(()=>{});}
});
