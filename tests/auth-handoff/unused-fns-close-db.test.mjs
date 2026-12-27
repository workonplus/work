// Fresh local PostgreSQL only. No Supabase or production credentials. All functions here are synthetic stand-ins(가상 함수).
// 앱 점검 09 접근 회수(20261227110000_unused_fns_close): 화면이 없어진 기능의 함수 12개에서 authenticated 실행권만 거둔다 — 승인형 DB workflow 실행기로.
// 지킬 것:
// - 이 시험의 12개 모양(이름·인자 타입)이 저장소에서 그 함수를 만든 migration의 모양·권한 줄과 같다(가상 함수가 실제와 어긋나면 여기서 걸림).
// - 규칙 통과(확장 규칙, full 흐름), 시험 적용은 아무것도 안 바꿈, 적용 뒤 사후 확인 모두 예, 두 번째 적용 거절.
// - 적용 전 멈춤: 함수가 하나라도 없음 · anon에 열려 있음 · 로그인 사용자에게 이미 닫힌 것이 있음 · 같은 이름의 다른 인자 모양 · 12개 밖의 함수가 이 이름을 부름 → 아무것도 안 바꾸고 멈춘다. 12개끼리 부르는 것은 괜찮다.
// - 적용 뒤: authenticated·anon은 12개 모두 거절(42501), 소유자는 그대로 부름, service_role 권한·함수 원문·12개 밖 함수는 그대로.
// - 짝 rollback: 실행권이 앞 상태(snapshot과 같음)로 돌아오고 기록이 사라진다. 두 번째 rollback은 멈춘다.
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
const version='20261227110000',name='unused_fns_close',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
// 이름, 인자 타입, 그 함수를 만든 migration, 시험에서 부를 때 넣는 값.
const FNS=[
 ['app_import_ledger_apply','uuid, jsonb, boolean','20261021150000_ledger_import','null,null,null'],
 ['app_import_ledger_confirm','uuid','20261021150000_ledger_import','null'],
 ['app_import_ledger_counts','uuid','20261021150000_ledger_import','null'],
 ['app_import_ledger_revert','uuid','20261021150000_ledger_import','null'],
 ['app_confirm_ledger_candidate','uuid, jsonb','20261021190000_ledger_candidates','null,null'],
 ['app_queue_ledger_candidates','uuid, jsonb, boolean','20261021190000_ledger_candidates','null,null,null'],
 ['app_unconfirm_ledger_candidate','uuid','20261021234000_ledger_candidate_undo','null'],
 ['app_undo_ledger_fix','uuid','20261024120000_ledger_auto_record','null'],
 ['app_library_auto_tidy_revert','uuid','20261022212757_library_auto_tidy','null'],
 ['app_library_classify_revert_since','timestamptz','20261023120000_library_ai_classify','null'],
 ['app_document_brief_delete','uuid','20261116110000_document_brief_delete','null'],
 ['app_document_brief_edit','uuid, jsonb','20261125143000_document_brief_edit','null,null'],
];
const sig=([n,a])=>`public.${n}(${a})`;
const params=a=>a.split(', ').map((t,i)=>`p${i} ${t}`).join(', ');
// 실제와 같은 권한 모양: PUBLIC·anon·service_role에서 거두고 authenticated에만 준다. confirm은 12개 안의 counts를 부른다(12개끼리 부르는 것은 멈춤 사유가 아님).
const fixture=`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create role supabase_read_only_user login bypassrls; grant pg_read_all_data to supabase_read_only_user;
  grant usage on schema public to anon,authenticated,service_role;
  create schema private; create schema supabase_migrations;
  create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
  ${FNS.map(f=>`create function public.${f[0]}(${params(f[1])}) returns text language plpgsql security definer set search_path='' as $$ begin return ${f[0]==='app_import_ledger_confirm'?"'synthetic ' || public.app_import_ledger_counts(null::uuid)":"'synthetic'"}; end $$;
  revoke all on function ${sig(f)} from public, anon, service_role; grant execute on function ${sig(f)} to authenticated;`).join('\n')}
  create function public.app_synthetic_kept(p0 uuid) returns text language sql security definer set search_path='' as $$ select 'kept' $$;
  revoke all on function public.app_synthetic_kept(uuid) from public, anon, service_role; grant execute on function public.app_synthetic_kept(uuid) to authenticated;`;

test('unused fns close db: plan, guards, dry-run, apply, authenticated refused on the twelve only, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'unused-fns-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  const [migration,precheck,postcheck,snapshot,rollback,summary]=await Promise.all([read('supabase/migrations/'+stem+'.sql'),...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k))]);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sql)=>{const c=await pool.connect();try{await c.query('begin');if(role)await c.query('set local role '+role);return (await c.query(sql)).rows;}finally{await c.query('rollback');c.release();}};
  const call=f=>`select public.${f[0]}(${f[3]}) v`;
  // 다른 것을 먼저 바꿔 놓고(setup) 적용 SQL 원문을 돌리면 멈추는지 본다. 끝나면 setup을 되돌린다.
  const stops=async(setup,undo)=>{await pool.query(setup);const c=await pool.connect();try{await assert.rejects(c.query(migration),/UNUSED_FNS_CLOSE_PREREQUISITE_CHANGED/);await c.query('rollback');}finally{c.release();await pool.query(undo);}};
  const defs=async()=>(await pool.query(`select p.oid::regprocedure::text f,md5(pg_get_functiondef(p.oid)) d,(select array_agg(a::text order by a::text) from unnest(p.proacl) a where a::text like 'service_role=%' or a::text like 'postgres=%') keep from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'app_%' order by 1`)).rows;
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck),beforeDefs=await defs();

  await t.test('files: expanded rules, only twelve revokes from authenticated, same shapes as the migrations that made the functions',async()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');}
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--[^\n]*/g,'').replace(/insert into supabase_migrations\.schema_migrations[\s\S]*?\]\);/,'');
   assert.deepEqual([...code.matchAll(/^revoke [^;]*;/gim)].map(m=>m[0]),FNS.map(f=>`revoke execute on function ${sig(f)} from authenticated;`));
   assert.doesNotMatch(code,/^\s*(grant|alter|drop|create|update|delete|truncate)\b/im);
   assert.doesNotMatch(code,/rtw_|service_role|disable row level security|policy/i);
   // 되돌리기는 같은 12개에만 authenticated 실행권을 다시 준다(다른 역할·다른 함수 없음).
   const back=rollback.replace(/--[^\n]*/g,'');
   assert.deepEqual([...back.matchAll(/^grant [^;]*;/gim)].map(m=>m[0]),FNS.map(f=>`grant execute on function ${sig(f)} to authenticated;`));
   assert.doesNotMatch(back,/\b(anon|public,|service_role)\b|^\s*(alter|drop|create|update|truncate)\b/im);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   for(const sql of [precheck,postcheck,snapshot])assert.doesNotMatch(sql.replace(/--[^\n]*/g,''),/\b(insert|update|delete|grant|revoke|alter|drop|create)\b/i);
   // 가상 함수의 모양이 실제 migration과 같은지: 만든 줄의 인자 타입, authenticated에 준 줄.
   for(const f of FNS){
    const made=await read('supabase/migrations/'+f[2]+'.sql');
    const m=made.match(new RegExp(`create (?:or replace )?function public\\.${f[0]}\\(([^)]*)\\)`));
    assert.ok(m,f[0]+': 만든 줄 없음');
    assert.equal(m[1].split(',').map(p=>p.trim().split(/\s+/).slice(1).join(' ')).join(', '),f[1],f[0]+': 인자 타입');
    assert.ok(made.includes(`grant execute on function ${sig(f)} to authenticated;`),f[0]+': 권한 줄');
    assert.ok(made.includes(`revoke all on function ${sig(f)} from public, anon, service_role;`),f[0]+': 거둔 줄');
   }
   // 적용 전에는 로그인 사용자가 부를 수 있다(시험 재료가 실제로 열려 있음).
   for(const f of FNS)assert.match((await as('authenticated',call(f)))[0].v,/^synthetic/);
  });
  await t.test('guards: a missing function, an anon grant, or a caller outside the twelve stops the apply with nothing changed',async()=>{
   const last=FNS[FNS.length-1];
   await stops(`alter function ${sig(last)} rename to app_synthetic_moved`,`alter function public.app_synthetic_moved(${last[1]}) rename to ${last[0]}`);
   await stops(`grant execute on function ${sig(FNS[0])} to anon`,`revoke execute on function ${sig(FNS[0])} from anon`);
   await stops(`create function public.app_synthetic_caller() returns text language sql as $$ select public.app_undo_ledger_fix(null::uuid) $$`,'drop function public.app_synthetic_caller()');
   await stops(`create function private.app_synthetic_caller() returns text language sql as $$ select public.app_document_brief_edit(null::uuid,null::jsonb) $$`,'drop function private.app_synthetic_caller()');
   // 이미 닫힌 것이 있으면 멈춘다(되돌리기가 12개 모두 다시 열기 때문에 앞 상태보다 넓어지지 않게). 같은 이름의 다른 인자 모양이 있어도 멈춘다.
   await stops(`revoke execute on function ${sig(FNS[3])} from authenticated`,`grant execute on function ${sig(FNS[3])} to authenticated`);
   await stops(`create function public.app_undo_ledger_fix(p0 uuid, p1 text) returns text language sql as $$ select 'synthetic' $$`,'drop function public.app_undo_ledger_fix(uuid, text)');
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.deepEqual(await defs(),beforeDefs);
  });
  await t.test('precheck passes; dry-run changes nothing; apply passes postcheck; a second apply is refused',async()=>{
   assert.deepEqual(beforeCheck.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const f of FNS)assert.match((await as('authenticated',call(f)))[0].v,/^synthetic/);
   const ap=await run('apply','9992');assert.equal(ap.ok,true,ap.summary);
   assert.deepEqual((await readOnly(postcheck)).filter(r=>r.value==='아니오').map(r=>r.item),[]);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('after apply: authenticated and anon refused on all twelve; owner still calls; bodies, service_role and other functions unchanged',async()=>{
   for(const role of ['authenticated','anon','service_role'])for(const f of FNS)await assert.rejects(as(role,call(f)),{code:'42501'},role+' '+f[0]);
   for(const f of FNS)assert.match((await as(null,call(f)))[0].v,/^synthetic/);
   assert.equal((await as('authenticated','select public.app_synthetic_kept(null) v'))[0].v,'kept');
   assert.deepEqual((await defs()).map(r=>[r.f,r.d,r.keep]),beforeDefs.map(r=>[r.f,r.d,r.keep]));
   assert.equal((await pool.query(`select count(*)::int n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.proname like 'app_%'`)).rows[0].n,FNS.length+1);
  });
  await t.test('rollback: execute comes back for authenticated only, the record is gone, and a second rollback stops',async()=>{
   await pool.query(rollback);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const f of FNS){assert.match((await as('authenticated',call(f)))[0].v,/^synthetic/);for(const role of ['anon','service_role'])await assert.rejects(as(role,call(f)),{code:'42501'});}
   assert.equal((await pool.query('select 1 from supabase_migrations.schema_migrations where version=$1',[version])).rows.length,0);
   const c=await pool.connect();try{await assert.rejects(c.query(rollback),/UNUSED_FNS_CLOSE_ROLLBACK_BLOCKED/);await c.query('rollback');}finally{c.release();}
   // 되돌린 뒤 다시 적용할 수 있다.
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});
