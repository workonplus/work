// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (가짜 드라이브 id).
// LIBTWO ②(20270130000000_library_drive_state, 이슈 #5477): 드라이브 설정 표에 '바뀐 것 목록' 자리 칸 하나.
// - 승인형 DB workflow 규칙 통과(dry-run은 아무것도 안 바꿈), apply 뒤 사후 확인 모두 예, 두 번째 apply는 멈춤, rollback은 칸까지 지우고 다시 apply 됨.
// - 권한·정책·기존 줄은 그대로. 객체만·64KB까지. 서버가 실제로 저장하는 모양(driveStateRow)의 가장 큰 값이 들어간다. 주인은 읽기만, anon은 못 봄.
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
import {fixture,OWNER,WS_A} from './basket4-fixture.mjs';
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
import {driveStateRow,GONE_FOLDERS_MAX,GONE_MAX,parseDriveState,TRASHED_MAX} from '../../supabase/functions/_shared/drive-changes.mjs';
const version='20270130000000',name='library_drive_state',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
// 운영과 같은 앞 모양(설정 표는 저장소에 원 정의가 없어 운영 칸 모양을 본뜸: 주인 정책 + 서버 키).
const prerequisites=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  create table public.app_drive_settings(workspace_id uuid primary key references public.app_workspaces(id) on delete cascade,
    root_folder_id text, library_folder_id text, meetings_folder_id text, basket_folder_id text, updated_at timestamptz not null default now());
  alter table public.app_drive_settings enable row level security;
  revoke all on table public.app_drive_settings from public, anon, authenticated, service_role;
  grant select on table public.app_drive_settings to authenticated;
  grant select, insert, update, delete on table public.app_drive_settings to service_role;
  create policy synthetic_owner_read on public.app_drive_settings for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  insert into supabase_migrations.schema_migrations(version,name,statements) values ('20261211010000','library_mirror_lock_trash',array['fixture']),('20261227020000','library_auto_asks',array['fixture']);
`;

test('library drive state: one nullable jsonb column, existing grants kept, reversible',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'library-drive-state-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  await pool.query("insert into public.app_drive_settings(workspace_id,root_folder_id) values ($1,'SyntheticRootId_0001')",[WS_A]);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),server=fn=>as('service_role','',fn),anon=fn=>as('anon','',fn);
  const allYes=async sql=>{const rows=await readOnly(sql);for(const r of rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);return rows;};
  const refused=async(sql,re)=>{const c=await pool.connect();try{await assert.rejects(c.query(sql),re);await c.query('rollback');}finally{c.release();}};
  const before=(await pool.query(snapshot)).rows;
  const settingsRows=async()=>(await pool.query('select workspace_id,root_folder_id,library_folder_id,meetings_folder_id,basket_folder_id from public.app_drive_settings order by workspace_id')).rows;
  const rowsBefore=await settingsRows();

  await t.test('files: rules pass, summary 3 lines, checks read catalogs only',async()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run'])assert.equal(prepareMigration({mode,version,runId:'1',root}).flow,'full');
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');
   assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   assert.doesNotMatch(migration.replace(/--.*$/gm,''),/\bgrant\b|create policy|disable row level security|rtw_/i);
   assert.doesNotMatch(snapshot+precheck+postcheck,/from public\./i);
  });
  await t.test('precheck; dry-run changes nothing; apply passes postcheck; second apply refused',async()=>{
   const pre=await allYes(precheck);
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9972');assert.equal(apply.ok,true,apply.summary);
   const rec=rows=>rows.filter(r=>!/^(예|아니오)$/.test(r.value));
   assert.deepEqual(rec(await allYes(postcheck)),rec(pre),'grants and policies unchanged');
   assert.deepEqual(await settingsRows(),rowsBefore);
   await refused(migration,/LIBRARY_DRIVE_STATE_PREREQUISITE_CHANGED/);
  });
  await t.test('server saves the largest state it can make; other shapes refused; owner reads only; anon nothing',async()=>{
   const now=Date.now(),id=n=>'f'.repeat(27)+String(n).padStart(6,'0');
   const big=parseDriveState({cursor:'9'.repeat(200),full_at:new Date(now).toISOString(),held:5000,gone:{docs:Array.from({length:GONE_MAX+50},(_,n)=>id(n)),folders:Array.from({length:GONE_FOLDERS_MAX+50},(_,n)=>id(n))},
    trashed:Object.fromEntries(Array.from({length:TRASHED_MAX+50},(_,n)=>['00000000-0000-4000-8000-'+String(n).padStart(12,'0'),new Date(now-n).toISOString()]))});
   const save=v=>server(c=>c.query('update public.app_drive_settings set library_drive_state=$1 where workspace_id=$2 returning library_drive_state s',[JSON.stringify(v),WS_A]));
   const got=(await save(driveStateRow(big,now))).rows[0].s;
   assert.equal(got.gone.docs.length,GONE_MAX);assert.equal(Object.keys(got.trashed).length,TRASHED_MAX);
   for(const bad of [[],'x',{a:'x'.repeat(66000)}])await assert.rejects(save(bad),/app_drive_settings_library_drive_state_check/);
   await assert.rejects(owner(c=>c.query("update public.app_drive_settings set library_drive_state='{}'")),/permission denied/);
   await assert.rejects(anon(c=>c.query('select library_drive_state from public.app_drive_settings')),/permission denied/);
  });
  await t.test('rollback removes the column and the record; apply works again',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await settingsRows(),rowsBefore);
   await refused(rollbackSQL,/LIBRARY_DRIVE_STATE_ROLLBACK_BLOCKED/);
   const again=await run('apply','9973');assert.equal(again.ok,true,again.summary);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});
