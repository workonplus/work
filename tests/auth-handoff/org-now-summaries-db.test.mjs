// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (가짜 글).
// ORGNOW ⑤ 고침(20270131002000_org_now_summaries): Drive 읽기용 사본이 서버 키로 조직 '지금' 문단을 읽는 좁은 길 하나.
// - 고치기 전 고장(서버 키로 표를 직접 읽으면 42501)이 그대로인지와, 새 함수로는 그 작업공간의 세 칸만 나오는지.
// - 승인형 DB workflow 규칙 통과, dry-run 무변경, 표 권한·정책 그대로, 두 번째 apply 멈춤, rollback 뒤 다시 apply.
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
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270131002000',name='org_now_summaries',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const ORG_EMPTY='23000000-0000-4000-8000-000000000022';
const prerequisites=`
  revoke all on public.app_suborganizations from public, anon;
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  insert into public.app_suborganizations(id,workspace_id) values ('${ORG_EMPTY}','${WS_A}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;`;

test('org now summaries: one narrow read for the server key, table grants unchanged, reversible',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'org-now-summaries-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  // 앞 단계 표는 저장소 migration 원문 그대로(운영에 적용된 대로).
  for(const f of ['20261029014700_org_key_people','20261215230000_org_now_columns'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const put=(org,ws,text,brief=null)=>pool.query("insert into public.app_org_key_people_briefs(organization_id,workspace_id,day,brief,now_text,now_at,now_day) values ($1,$2,'2026-12-16',$3,$4,$5,$6)",[org,ws,brief,text,text?'2026-12-15T01:00:00Z':null,text?'2026-12-15':null]);
  await put(ORG_A,WS_A,'가상 지금 문단임.','가상 요즘 문장.');await put(ORG_EMPTY,WS_A,null,'가상 요즘만 있음.');await put(ORG_B,WS_B,'남의 지금 문단.');
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,sql,params=[]){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const refused=async(sql,re)=>{const c=await pool.connect();try{await assert.rejects(c.query(sql),re);await c.query('rollback');}finally{c.release();}};
  const allYes=rows=>{for(const r of rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);return rows.filter(r=>!/^(예|아니오)$/.test(r.value));};
  const CALL='select * from public.app_org_now_summaries($1)',TABLE='select organization_id,now_text,now_at from public.app_org_key_people_briefs';
  const before=(await pool.query(snapshot)).rows;let recorded;

  await t.test('files: expanded rules, one definer function, service_role execute is the only grant, summary 3 lines',()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.flow,'full');assert.deepEqual(plan.functions,['public.app_org_now_summaries']);}
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--.*$/gm,'');
   assert.deepEqual([...code.matchAll(/^grant .*$/gm)].map(m=>m[0]),['grant execute on function public.app_org_now_summaries(uuid) to service_role;']);
   assert.doesNotMatch(code,/app_suborganizations|create policy|alter table|row level security|rtw_/i);
   const lines=summary.trim().split('\n');
   assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
  });
  await t.test('before: the server key is refused on the table and the function does not exist',async()=>{
   await assert.rejects(as('service_role','',TABLE),{code:'42501'});
   await assert.rejects(as('service_role','',CALL,[WS_A]),{code:'42883'});
  });
  await t.test('precheck yes; dry-run changes nothing; apply passes postcheck with the same table grants; second apply refused',async()=>{
   recorded=allYes(await readOnly(precheck));assert.equal(recorded.length,2);
   const dry=await run('dry-run','9961');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9962');assert.equal(apply.ok,true,apply.summary);
   assert.deepEqual(allYes(await readOnly(postcheck)),recorded);
   await refused(migration,/ORG_NOW_SUMMARIES_PREREQUISITE_CHANGED/);
  });
  await t.test('server key gets three columns of one workspace: no empty paragraph, no other workspace',async()=>{
   assert.deepEqual(await as('service_role','',CALL,[WS_A]),[{organization_id:ORG_A,now_text:'가상 지금 문단임.',now_at:new Date('2026-12-15T01:00:00Z')}]);
   assert.deepEqual((await as('service_role','',CALL,[WS_B])).map(r=>r.organization_id),[ORG_B]);
   assert.deepEqual(await as('service_role','',CALL,[null]),[]);
   await assert.rejects(as('service_role','',TABLE),{code:'42501'});
  });
  await t.test('signed-in people and anon cannot call it, not even for their own workspace',async()=>{
   for(const [role,sub] of [['authenticated',OWNER],['authenticated',STRANGER],['anon',''],['public_probe','']])await assert.rejects(as(role,sub,CALL,[WS_A]),{code:'42501'});
  });
  await t.test('rollback restores the snapshot; apply works again',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await refused(rollbackSQL,/ORG_NOW_SUMMARIES_ROLLBACK_BLOCKED/);
   const again=await run('apply','9963');assert.equal(again.ok,true,again.summary);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});
