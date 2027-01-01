// Fresh local PostgreSQL only. No Supabase or production credentials. 자료는 모두 합성.
// SEC-기능PIN잠금(20270214000000_trash_note_folder, 이슈 5595): 휴지통 목록의 노트 줄에 폴더 두 칸.
// - 더해지는 것은 두 칸뿐(다른 칸·주인 확인·실행권 그대로). 앞 판 함수가 다르면 멈추고, 시험 적용은 아무것도 안 바꾸고, 두 번째 적용은 거절, rollback 뒤 snapshot이 같다.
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

const version='20270214000000',stem=version+'_trash_note_folder',FOLDER='1e000000-0000-4000-8000-000000000001';
const root=new URL('../../',import.meta.url).pathname,read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const note=n=>'3f000000-0000-4000-8000-'+String(n).padStart(12,'0');

test('trash note folder db: two added fields only, owner boundary, drift guard, dry-run, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'trash-note-folder-db-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1'],onLog(){},onError(){}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  const q=(sql,p)=>pool.query(sql,p),prev=await read('supabase/migrations/20261218100000_document_trash_db.sql');
  const list=prev.slice(prev.indexOf('create or replace function public.app_trash_list('),prev.indexOf('\n',prev.indexOf('grant execute on function public.app_trash_list('))+1);
  await q(fixture);
  await q(`create role supabase_read_only_user nologin;grant pg_read_all_data to supabase_read_only_user;grant authenticated to postgres;
   create table if not exists public.app_notes(id uuid primary key,workspace_id uuid not null);
   alter table public.app_notes add column if not exists kind text,add column if not exists title text,add column if not exists raw_text text,add column if not exists metadata jsonb,add column if not exists attachments jsonb,add column if not exists occurred_at timestamptz,add column if not exists deleted_at timestamptz;
   create table if not exists public.app_record_links(id int,note_id uuid);
   insert into supabase_migrations.schema_migrations(version,name) values('20261218100000','document_trash_db');`);
  await q(list);
  const add=(n,ws,metadata,deleted='2027-01-01T00:00:00Z')=>q("insert into public.app_notes(id,workspace_id,kind,title,raw_text,metadata,attachments,deleted_at) values($1,$2,'note',$3,'가상 본문',$4,'[]',$5)",[note(n),ws,'가상 노트 '+n,metadata,deleted]);
  await add(1,WS_A,{folder_id:FOLDER,folder:'가상 폴더'});await add(2,WS_A,{folder:'가상 옛 이름'});await add(3,WS_A,{});await add(4,WS_A,{folder_id:FOLDER},null);await add(5,WS_B,{folder_id:FOLDER});
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const session=async(before,sql,args)=>{const c=await pool.connect();try{await c.query('begin');for(const s of before)await c.query(s);const r=await c.query(sql,args);await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const plain=async sql=>{const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const readOnly=sql=>session(['set transaction read only','set local role supabase_read_only_user'],sql);
  const query=(sql,options={})=>options.readOnly?readOnly(sql):plain(sql);
  const run=(mode,runId)=>runMigrationPlan(prepareMigration({mode,version,runId,root}),query,{saveSnapshot:async()=>{}});
  const trash=async(role,sub)=>(await session([`select set_config('request.jwt.claim.sub','${sub}',true)`,`set local role ${role}`],"select public.app_trash_list('note') j"))[0].j;
  const allYes=rows=>{for(const r of rows)assert.equal(r.value,'예',r.item);};
  const before=(await q(snapshot)).rows,old=await trash('authenticated',OWNER);
  assert.equal(old.length,3);assert.ok(old.every(r=>!('folder_id' in r)));

  await t.test('precheck yes, three-line summary, only this function and its own grant, dry-run changes nothing',async()=>{
   allYes(await readOnly(precheck));
   assert.equal(summary.trim().split('\n').length,3);assert.match(summary,/^무엇이 바뀌나:/m);assert.match(summary,/^잘못되면:/m);assert.match(summary,/^되돌리는 법:/m);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\bgrant\s+(?!execute on function public\.app_trash_list\(text\) to authenticated;)|\b(create|alter|drop)\s+(table|policy|trigger)|row level security|rtw_/i);
   assert.equal(code.match(/create or replace function/g).length,1);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const dry=await run('dry-run','8801');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await q(snapshot)).rows,before);
  });
  await t.test('guard stops when the function body or its grants drifted',async()=>{
   await q(list.replace("'note_kind', n.kind,","'note_kind', 'x',"));
   await assert.rejects(plain(migration),/TRASH_NOTE_FOLDER_PREREQUISITE_CHANGED/);
   await q(list);await q('grant execute on function public.app_trash_list(text) to anon');
   await assert.rejects(plain(migration),/TRASH_NOTE_FOLDER_PREREQUISITE_CHANGED/);
   await q(list);assert.deepEqual((await q(snapshot)).rows,before);
  });
  await t.test('apply once: same rows plus folder fields, owner only, signed-in only',async()=>{
   const apply=await run('apply','8802');assert.equal(apply.ok,true,apply.summary);allYes(await readOnly(postcheck));
   const rows=await trash('authenticated',OWNER);
   assert.deepEqual(rows.map(({folder_id,folder,...rest})=>rest),old);
   assert.deepEqual(Object.fromEntries(rows.map(r=>[r.id,[r.folder_id,r.folder]])),{[note(1)]:[FOLDER,'가상 폴더'],[note(2)]:[null,'가상 옛 이름'],[note(3)]:[null,null]});
   assert.ok(rows.every(r=>'folder_id' in r&&'folder' in r),'폴더가 없어도 칸은 있다(화면이 모름과 가른다)');
   assert.deepEqual((await trash('authenticated',STRANGER)).map(r=>r.id),[note(5)]);
   await assert.rejects(trash('anon',''),/permission denied/);await assert.rejects(trash('service_role',''),/permission denied/);
   assert.equal((await run('apply','8803')).ok,false);
  });
  await t.test('rollback restores the previous function exactly and the migration applies again',async()=>{
   await plain(rollbackSQL);assert.deepEqual((await q(snapshot)).rows,before);assert.deepEqual(await trash('authenticated',OWNER),old);
   await assert.rejects(plain(rollbackSQL),/TRASH_NOTE_FOLDER_ROLLBACK_BLOCKED/);
   assert.equal((await run('apply','8804')).ok,true);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});
