// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// STUDY-TAB 공부 글 형광펜·밑줄·댓글 DB(20270210000000_study_marks): 밑줄 표와 메모 표의 종류 검사에 study 하나씩 — through the approved DB workflow runner.
// 지킬 것: 앞 단계가 없으면 멈춤, 이미 있는 줄 그대로, 다른 종류 이름은 여전히 거절, 남의 작업공간·익명·service_role 거절, 있던 종류의 조건(노트 메모는 내 노트만) 그대로,
// 되돌리기 = snapshot 그대로(공부 글 줄이 있으면 멈춤).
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
import {prepareMigration,toDryRun} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
import {studyId} from '../../app/study-model.mjs';
const version='20270210000000',name='study_marks',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
// 원문 표는 앞 단계가 읽는 칸만 갖춘 합성 모양이다(memos-record-link-db 시험과 같음). 밑줄·메모 표는 원래 migration 원문으로 만든다.
const prerequisites=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id),
    title text not null default '', raw_text text not null default '', kind text not null default 'note');
  alter table public.app_notes enable row level security;
  revoke all on table public.app_notes from public, anon, authenticated, service_role;
  grant select, insert, update, delete on table public.app_notes to authenticated;
  create policy notes_owner_all on public.app_notes for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create table public.app_documents(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), title text);
  create table public.app_feed_items(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), source text not null, title text);
  create table public.app_suborganization_updates(id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.app_suborganizations(id) on delete cascade, raw_text text);
  create table public.app_operator_features(workspace_id uuid not null references public.app_workspaces(id), feature text not null, primary key (workspace_id, feature));
  alter table public.app_operator_features enable row level security;
  revoke all on table public.app_operator_features from public, anon, authenticated, service_role;
  create function private.app_workspace_has_feature(p_workspace uuid, p_feature text) returns boolean
    language sql stable security definer set search_path = '' as $$
    select p_workspace is not null and p_feature is not null and private.app_is_workspace_owner(p_workspace)
       and exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = p_feature) $$;
  revoke all on function private.app_workspace_has_feature(uuid,text) from public;
  grant execute on function private.app_workspace_has_feature(uuid,text) to authenticated;
  create table public.app_record_links(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id),
    note_id uuid, organization_id uuid, project_id uuid, status text not null default 'confirmed');`;
const HL=['20261108070000_news_highlights.sql','20261115194000_news_highlights_note.sql'],HL_REST=['20261125010000_news_highlights_brief.sql'];
const MEMO=['20261102203000_note_comments.sql','20261125030000_memos.sql','20261125060000_memos_more_targets.sql'],MEMO_REST=['20261127030000_memos_record_link.sql'];
// 저장한 글 단계(20261122100000)는 다른 표를 많이 만들어, 그 단계가 밑줄 검사에 한 일(종류 reading 더하기)만 같은 문구로 옮긴다.
const readingStep=`alter table public.app_news_highlights drop constraint app_news_highlights_type_check;
  alter table public.app_news_highlights add constraint app_news_highlights_type_check check (source_type in ('news', 'outside', 'telegram', 'note', 'reading'));
  insert into supabase_migrations.schema_migrations(version,name) values('20261122100000','reading_items');`;
const LESSON=studyId('history','lesson-3'),WHY=studyId('plant','q7.why');

test('study marks db: plan, dry-run, apply, one more kind on two tables, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'study-marks-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const mark=(who,ws,type,id)=>who(c=>c.query("insert into public.app_news_highlights(workspace_id,source_type,source_id,quote) values ($1,$2,$3,'가상 글') returning id",[ws,type,id]));
  const memo=(who,ws,type,id)=>who(c=>c.query("insert into public.app_memos(workspace_id,target_type,target_id,target_title,body,quote) values ($1,$2,$3,'가상 제목','가상 댓글','가상 글') returning id",[ws,type,id]));

  await t.test('stops while either earlier step is missing',async()=>{
   assert.equal((await run('dry-run','9990')).ok,false);
   for(const f of HL)await pool.query(await read('supabase/migrations/'+f));await pool.query(readingStep);
   for(const f of MEMO)await pool.query(await read('supabase/migrations/'+f));
   assert.equal((await run('dry-run','9989')).ok,false);
   for(const f of HL_REST)await pool.query(await read('supabase/migrations/'+f));
   assert.equal((await run('dry-run','9988')).ok,false);
   for(const f of MEMO_REST)await pool.query(await read('supabase/migrations/'+f));
  });
  const noteA=(await pool.query("insert into public.app_notes(workspace_id,title) values ($1,'가상 노트') returning id",[WS_A])).rows[0].id;
  const noteB=(await pool.query("insert into public.app_notes(workspace_id,title) values ($1,'가상 노트') returning id",[WS_B])).rows[0].id;
  await mark(owner,WS_A,'note',noteA);await memo(owner,WS_A,'note',noteA);await memo(owner,WS_A,'reading',LESSON);
  const before=(await pool.query(snapshot)).rows,data="select 'h' k,id,source_type t,source_id s,quote,updated_at from public.app_news_highlights union all select 'm',id,target_type,target_id,body,updated_at from public.app_memos order by 1,2",rows=(await pool.query(data)).rows;
  await t.test('before apply the study kind is refused on both tables; precheck is all yes',async()=>{
   await assert.rejects(mark(owner,WS_A,'study',LESSON),{code:'23514'});await assert.rejects(memo(owner,WS_A,'study',LESSON),{code:'23514'});
   for(const r of await readOnly(precheck))if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
  });
  await t.test('files: constraints only, summary 3 lines; dry-run leaves schema and history unchanged',async()=>{
   assert.deepEqual(prepareMigration({mode:'apply',version,runId:'1',root}).review.definer,[]);assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--.*$/gm,'');
   assert.deepEqual([...code.matchAll(/alter table public\.(\w+) (drop|add) constraint (\w+)/g)].map(m=>m.slice(1).join(' ')),['app_news_highlights drop app_news_highlights_type_check','app_news_highlights add app_news_highlights_type_check','app_memos drop app_memos_target_type_check','app_memos add app_memos_target_type_check']);
   assert.doesNotMatch(code.replace(/insert into supabase_migrations[^;]*;/,""),/\bgrant\b|\brevoke\b|create (or replace )?function|create trigger|create policy|drop policy|rtw_|\bto (anon|public)\b|delete from public|update public|security definer|disable row level/i);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply passes postcheck, keeps rows; second apply refused',async()=>{
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.deepEqual((await pool.query(data)).rows,rows);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('owner keeps study marks and comments; other names, workspaces and roles stay refused; old kinds keep their rules',async()=>{
   const h=(await mark(owner,WS_A,'study',LESSON)).rows[0].id;await mark(owner,WS_A,'study',WHY);const m=(await memo(owner,WS_A,'study',LESSON)).rows[0].id;
   assert.equal((await owner(c=>c.query("update public.app_memos set body='고친 댓글' where id=$1",[m]))).rowCount,1);
   await assert.rejects(owner(c=>c.query("update public.app_memos set target_type='note' where id=$1",[m])),{code:'42501'});
   await assert.rejects(owner(c=>c.query("update public.app_news_highlights set source_type='note' where id=$1",[h])),{code:'42501'});
   for(const type of ['STUDY','study2','other',''])for(const add of [mark,memo])await assert.rejects(add(owner,WS_A,type,LESSON),{code:'23514'},type);
   for(const add of [mark,memo]){await assert.rejects(add(stranger,WS_A,'study',LESSON),/row-level security/);await assert.rejects(add(owner,WS_B,'study',LESSON),/row-level security/);}
   await memo(stranger,WS_B,'study',LESSON); // 같은 글 번호라도 작업공간마다 따로다
   assert.equal((await stranger(c=>c.query("select 1 from public.app_news_highlights"))).rowCount,0);
   assert.equal((await stranger(c=>c.query("select 1 from public.app_memos where workspace_id=$1",[WS_A]))).rowCount,0);
   assert.equal((await owner(c=>c.query("select 1 from public.app_memos where target_type='study'"))).rowCount,1);
   for(const role of ['anon','service_role'])for(const table of ['app_news_highlights','app_memos'])await assert.rejects(as(role,'',c=>c.query('select 1 from public.'+table)),{code:'42501'},role+table);
   await assert.rejects(memo(owner,WS_A,'note',noteB),/row-level security/); // 노트 댓글은 여전히 내 작업공간 노트만
   await memo(owner,WS_A,'note',noteA);
  });
  await t.test('rollback stops while study rows exist, then returns to the snapshot and keeps the rest',async()=>{
   await assert.rejects(pool.query(rollbackSQL),/STUDY_MARKS_ROLLBACK_BLOCKED: rows exist/);await pool.query('rollback');
   await pool.query("delete from public.app_news_highlights where source_type='study'");
   await assert.rejects(pool.query(rollbackSQL),/STUDY_MARKS_ROLLBACK_BLOCKED: rows exist/);await pool.query('rollback');
   await pool.query("delete from public.app_memos where target_type='study'");
   const kept=(await pool.query(data)).rows;
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual((await pool.query(data)).rows,kept);
   await assert.rejects(mark(owner,WS_A,'study',LESSON),{code:'23514'});await assert.rejects(memo(owner,WS_A,'study',LESSON),{code:'23514'});
   await pool.query(migration);for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
  });
 }finally{
  await closePool(pool);
  await cluster?.stop().catch(()=>{});
 }
});
