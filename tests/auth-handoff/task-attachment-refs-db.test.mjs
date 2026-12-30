// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (가짜 번호).
// 20270131003000_task_attachment_refs: 서버 키가 '이 파일을 할 일 첨부로 쓰나'만 묻는 좁은 길 하나.
// - 고치기 전 고장(서버 키로 표를 직접 읽으면 42501)이 그대로인지와, 새 함수로는 그 작업공간에서 물은 번호만 나오는지.
// - 잘못된 물음은 빈 답(= 지워도 됨)이 아니라 오류인지, 승인형 DB workflow 규칙 통과, dry-run 무변경, 표 권한·정책 그대로, 두 번째 apply 멈춤, rollback 뒤 다시 apply.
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
import {taskUsesFile} from '../../supabase/functions/_shared/task-file-refs.mjs';
const version='20270131003000',name='task_attachment_refs',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;`;

test('task attachment refs: one narrow question for the server key, table grants unchanged, reversible',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'task-refs-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  // 앞 단계 표는 저장소 migration 원문 그대로(운영에 적용된 대로).
  await pool.query(await read('supabase/migrations/20261022003000_task_attachments.sql'));
  const put=(ws,file)=>pool.query("insert into public.app_task_attachments(workspace_id,google_task_id,drive_file_id,file_name,size_bytes) values ($1,'task-1',$2,'가상.pdf',10)",[ws,file]);
  await put(WS_A,'file-A1');await put(WS_A,'file-A2');await put(WS_B,'file-B1');
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,sql,params=[]){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const refused=async(sql,re)=>{const c=await pool.connect();try{await assert.rejects(c.query(sql),re);await c.query('rollback');}finally{c.release();}};
  const allYes=rows=>{for(const r of rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);return rows.filter(r=>!/^(예|아니오)$/.test(r.value));};
  const CALL='select * from public.app_task_attachment_refs($1,$2::text[])',TABLE='select drive_file_id from public.app_task_attachments';
  // Edge가 만드는 주소를 그대로 풀어 PostgREST가 하듯 글자 인자로 부른다(배열 글자 모양까지 확인).
  const edgeRead=async path=>{const u=new URL('https://x/'+path);assert.equal(u.pathname,'/rpc/app_task_attachment_refs');return as('service_role','',CALL,[u.searchParams.get('p_workspace'),u.searchParams.get('p_file_ids')]);};
  const before=(await pool.query(snapshot)).rows;let recorded;

  await t.test('files: expanded rules, one definer function, service_role execute is the only grant, summary 3 lines',()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.flow,'full');assert.deepEqual(plan.functions,['public.app_task_attachment_refs']);}
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--.*$/gm,'');
   assert.deepEqual([...code.matchAll(/^grant .*$/gm)].map(m=>m[0]),['grant execute on function public.app_task_attachment_refs(uuid, text[]) to service_role;']);
   assert.doesNotMatch(code,/create policy|alter table|row level security|on table|rtw_/i);
   const lines=summary.trim().split('\n');
   assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
  });
  await t.test('before: the server key is refused on the table, and with no function the Edge question fails instead of saying "unused"',async()=>{
   await assert.rejects(as('service_role','',TABLE),{code:'42501'});
   await assert.rejects(taskUsesFile(edgeRead,WS_A,'file-none'),{code:'42883'});
  });
  await t.test('precheck yes; dry-run changes nothing; apply passes postcheck with the same table grants; second apply refused',async()=>{
   recorded=allYes(await readOnly(precheck));assert.equal(recorded.length,2);
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9972');assert.equal(apply.ok,true,apply.summary);
   assert.deepEqual(allYes(await readOnly(postcheck)),recorded);
   await refused(migration,/TASK_ATTACHMENT_REFS_PREREQUISITE_CHANGED/);
  });
  await t.test('server key learns only which asked files are used in that workspace',async()=>{
   assert.deepEqual(await as('service_role','',CALL,[WS_A,['file-A1','file-B1','file-none']]),[{drive_file_id:'file-A1'}]);
   assert.equal(await taskUsesFile(edgeRead,WS_A,'file-A2'),true);
   assert.equal(await taskUsesFile(edgeRead,WS_A,'file-B1'),false);
   assert.equal(await taskUsesFile(edgeRead,WS_B,'file-B1'),true);
   await assert.rejects(as('service_role','',TABLE),{code:'42501'});
  });
  await t.test('a malformed question is an error, never an empty answer',async()=>{
   for(const args of [[null,['file-A1']],[WS_A,null],[WS_A,[]],[WS_A,['file-A1',null]],[WS_A,Array.from({length:201},(_,i)=>'f'+i)]])await assert.rejects(as('service_role','',CALL,args),{code:'22023'});
  });
  await t.test('signed-in people and anon cannot call it, not even for their own workspace',async()=>{
   for(const [role,sub] of [['authenticated',OWNER],['authenticated',STRANGER],['anon',''],['public_probe','']])await assert.rejects(as(role,sub,CALL,[WS_A,['file-A1']]),{code:'42501'});
  });
  await t.test('rollback restores the snapshot; apply works again',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await refused(rollbackSQL,/TASK_ATTACHMENT_REFS_ROLLBACK_BLOCKED/);
   const again=await run('apply','9973');assert.equal(again.ok,true,again.summary);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});
