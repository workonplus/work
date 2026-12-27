// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가상공사·가상지부, 조항 글은 지어낸 것).
// AGREEMENT ① DB(20261226170000_agreement_clauses): 합의서 문서 칸 + 조항 줄 표 + 갈아 끼우기 함수 — through the approved DB workflow runner.
// 지킬 것: 조항 표는 주인 + bargaining 켠 작업공간만 읽고 씀(꺼지면 읽기·쓰기 모두 거절, 자료는 남음), 남의 작업공간 0·anon·service_role 없음,
// 조항은 겹 열쇠로 같은 작업공간 연결 줄만, 연결 열쇠·원문은 칸 권한으로 못 고침, 갈아 끼우기는 사람이 고친 줄이 있으면 덮기 확인 뒤에만,
// AI 연결 열쇠(client_id)는 거절, 스캔본·잠긴 파일은 조항 0줄로만 적힘, 교섭 건·연결 줄이 지워지면 조항도, 되돌리기는 줄이 있으면 멈추고 비면 snapshot 그대로.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B,ORG_A,ORG_B} from './basket4-fixture.mjs';
import {blogPrerequisites} from './blog-tables-fixture.mjs';
import {ensureOwnerOnceFunctions} from './owner-once-fns.mjs';
import {prepareMigration,toDryRun} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261226170000',name='agreement_clauses',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const base=readFileSync(new URL('./bargaining-cases-db.test.mjs',import.meta.url),'utf8');
const cut=n=>base.match(new RegExp('const '+n+'=`([\\s\\S]*?)`;'))[1];
const DOC_A='24000000-0000-4000-8000-0000000000a1',DOC_B='24000000-0000-4000-8000-0000000000b1';
const DOC_A2='24000000-0000-4000-8000-0000000000a2';
const prerequisites=cut('prerequisites').replaceAll('${OWNER}',OWNER).replaceAll('${STRANGER}',STRANGER)+`
  create or replace function auth.jwt() returns jsonb language sql stable
    as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;`;
const linkTargets=cut('linkTargets').replaceAll('${DOC_A}',DOC_A).replaceAll('${DOC_B}',DOC_B).replaceAll('${WS_A}',WS_A).replaceAll('${WS_B}',WS_B)
 .replaceAll('${FOLDER_A}','26000000-0000-4000-8000-0000000000a1').replaceAll('${FOLDER_B}','26000000-0000-4000-8000-0000000000b1')
 +`insert into public.app_documents(id,workspace_id) values ('${DOC_A2}','${WS_A}');`;
const photoPeopleState=cut('photoPeopleState');
const piece=(o={})=>({piece_type:'article',chapter:'제1장 총칙',in_addendum:false,article_no:'1',title:'목적',body:'이 협약은 가상지부와 가상공사가 맺는다.',topics:[],...o});

test('agreement clauses db: plan, dry-run, apply, owner + feature, replace, shape, cascade, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'agreement-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);await pool.query(blogPrerequisites);await pool.query(linkTargets);await pool.query(photoPeopleState);
  await ensureOwnerOnceFunctions(pool); // 조항 표 정책의 읽기 조건이 쓰는 '한 번만 묻기' 도우미(20261219060000 원문)
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn,claims){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);
    await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:sub||'',...(claims||{})})]);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const delegated=fn=>as('authenticated',OWNER,fn,{client_id:'claude-test-client-0001'});
  const allow=ws=>pool.query(`insert into public.app_operator_features(workspace_id,feature) values ('${ws}','bargaining') on conflict do nothing`);
  const disallow=ws=>pool.query(`delete from public.app_operator_features where workspace_id='${ws}' and feature='bargaining'`);
  const addCase=(who,ws,org,kind='collective')=>who(c=>c.query(`insert into public.app_bargaining_cases(workspace_id,organization_id,year,kind,title,status) values ($1,$2,2025,$3,'2025 단체교섭','concluded') returning id`,[ws,org,kind])).then(r=>r.rows[0].id);
  const file=(who,ws,cs,doc,kind='agreement',extra={})=>who(c=>c.query('insert into public.app_bargaining_case_files(workspace_id,case_id,document_id,file_kind,doc_kind,valid_from,valid_to) values ($1,$2,$3,$4,$5,$6,$7) returning id',
    [ws,cs,doc,kind,extra.doc_kind??null,extra.from??null,extra.to??null])).then(r=>r.rows[0].id);
  const replace=(who,id,state,pieces,force=false,rule=1)=>who(c=>c.query('select public.app_bargaining_clauses_replace($1,$2,$3,$4::jsonb,$5) j',[id,state,rule,JSON.stringify(pieces),force])).then(r=>r.rows[0].j);
  const count=(who,table)=>who(c=>c.query(`select count(*)::int n from public.${table}`)).then(r=>r.rows[0].n);

  // 앞 단계(교섭 건 표)가 없으면 바꾸지 않고 멈춘다.
  {const c=await pool.connect();try{await assert.rejects(c.query(migration),/AGREEMENT_CLAUSES_PREREQUISITE_CHANGED/);await c.query('rollback');}finally{c.release();}}
  await pool.query(await read('supabase/migrations/20261214100000_bargaining_cases.sql'));
  await allow(WS_A);
  const oldCase=await addCase(owner,WS_A,ORG_A),oldFile=await pool.query('insert into public.app_bargaining_case_files(workspace_id,case_id,document_id,file_kind) values ($1,$2,$3,$4) returning id',[WS_A,oldCase,DOC_A,'agreement']).then(r=>r.rows[0].id);
  await disallow(WS_A);
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);

  await t.test('approval plan: expanded rules, full flow, no definer, no trigger/extension/feature row',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer,[]);assert.equal(plan.review.policies,2);assert.equal(plan.review.restrictive,1);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/create\s+extension|security\s+definer|create\s+trigger|app_operator_features|rtw_|app_collab_|\bto\s+(anon|public|service_role)\b/i);
   assert.match(summary,/^무엇이 바뀌나:/m);assert.match(summary,/^잘못되면:/m);assert.match(summary,/^되돌리는 법:/m);
  });
  await t.test('precheck: all yes before apply',()=>{for(const r of beforeCheck)assert.equal(r.value,'예',r.item);});
  await t.test('dry-run leaves schema and history unchanged',async()=>{
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply passes postcheck; second apply refused; old file link keeps working with default state',async()=>{
   const apply=await run('apply','9972');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9973')).ok,false);
   const row=(await pool.query('select text_state,doc_kind,text_chars from public.app_bargaining_case_files where id=$1',[oldFile])).rows[0];
   assert.deepEqual(row,{text_state:'none',doc_kind:null,text_chars:null});
  });
  await t.test('without bargaining the server refuses reads and writes (table and function)',async()=>{
   assert.equal(await count(owner,'app_bargaining_clauses'),0);
   await assert.rejects(replace(owner,oldFile,'ready',[piece()]),/AGREEMENT_NOT_FOUND/);
   await assert.rejects(owner(c=>c.query('insert into public.app_bargaining_clauses(workspace_id,case_file_id,seq,piece_type,body) values ($1,$2,1,$3,$4)',[WS_A,oldFile,'raw','가'])),{code:'42501'});
  });
  let f1,f2,sep;
  await t.test('with bargaining: separate kind, document columns, replace stores clauses in order and writes the text state',async()=>{
   await allow(WS_A);
   sep=await addCase(owner,WS_A,ORG_A,'separate');
   f1=oldFile;f2=await file(owner,WS_A,sep,DOC_A2,'agreement',{doc_kind:'separate',from:'2025-04-01',to:'2027-03-31'});
   const bodies=['전문 글','이 협약은 가상지부와 가상공사가 맺는다.','휴일에 일하면 수당을 준다.','체결한 날부터.'];
   const res=await replace(owner,f1,'ready',[piece({piece_type:'preamble',chapter:null,article_no:null,title:null,body:bodies[0]}),piece(),
     piece({article_no:'2',title:'휴일근로수당',body:bodies[2],topics:['휴일수당'],flag:'doubt',flag_reason:'조 번호 건너뜀'}),
     piece({chapter:'부칙',in_addendum:true,article_no:'1',title:'시행일',body:bodies[3]})],false,3);
   assert.deepEqual(res,{ok:true,state:'ready',clauses:4,chars:bodies.join('').length});
   const rows=(await owner(c=>c.query('select seq,piece_type,article_no,in_addendum,topics,flag,workspace_id from public.app_bargaining_clauses where case_file_id=$1 order by seq',[f1]))).rows;
   assert.deepEqual(rows.map(r=>r.seq),[1,2,3,4]);assert.deepEqual(rows.map(r=>r.piece_type),['preamble','article','article','article']);
   assert.deepEqual(rows[2].topics,['휴일수당']);assert.equal(rows[2].flag,'doubt');assert.equal(rows[3].in_addendum,true);assert.ok(rows.every(r=>r.workspace_id===WS_A));
   const meta=(await owner(c=>c.query('select text_state,text_chars,split_rule,split_at is not null at from public.app_bargaining_case_files where id=$1',[f1]))).rows[0];
   assert.deepEqual(meta,{text_state:'ready',text_chars:res.chars,split_rule:3,at:true});
   // 다시 나누기: 사람이 고친 줄이 없으면 그냥 덮는다.
   assert.equal((await replace(owner,f1,'ready',[piece(),piece({article_no:'2',title:'휴일근로수당',body:bodies[2]})])).clauses,2);
   assert.equal(await count(owner,'app_bargaining_clauses'),2);
  });
  await t.test('scan, locked and error keep zero clauses; ready needs clauses',async()=>{
   for(const state of ['scan','locked','error']){
    const r=await replace(owner,f2,state,[]);assert.equal(r.clauses,0);
    const m=(await owner(c=>c.query('select text_state,text_chars from public.app_bargaining_case_files where id=$1',[f2]))).rows[0];
    assert.deepEqual(m,{text_state:state,text_chars:null});
    await assert.rejects(replace(owner,f2,state,[piece()]),/BAD_INPUT/);
   }
   await assert.rejects(replace(owner,f2,'ready',[]),/BAD_INPUT/);
   await assert.rejects(replace(owner,f2,'none',[]),/BAD_INPUT/);
   await assert.rejects(replace(owner,f2,'ready',[piece()],false,0),/BAD_INPUT/);
   await assert.rejects(replace(owner,f2,'ready',['글']),/BAD_INPUT/);
   await assert.rejects(replace(owner,f2,'ready',[{piece_type:'raw'}]),/BAD_INPUT/);
   await assert.rejects(replace(owner,f2,'ready',[piece({topics:'휴가'})]),/BAD_INPUT/);
  });
  await t.test('edited rows: refused without force, kept untouched; force replaces',async()=>{
   await owner(c=>c.query("update public.app_bargaining_clauses set topics='{휴일수당,수당}', topics_by='user', flag='ok', flag_reason=null, edited_by_user=true, updated_at=now() where case_file_id=$1 and seq=2",[f1]));
   await assert.rejects(replace(owner,f1,'ready',[piece()]),/AGREEMENT_EDITED/);
   await assert.rejects(replace(owner,f1,'scan',[]),/AGREEMENT_EDITED/);
   assert.equal(await count(owner,'app_bargaining_clauses'),2);
   // 글이 없는 결과는 덮기여도 있던 조항을 지우지 않는다(상태도 그대로).
   for(const state of ['scan','locked','error'])await assert.rejects(replace(owner,f1,state,[],true),/AGREEMENT_KEPT/);
   assert.equal(await count(owner,'app_bargaining_clauses'),2);
   assert.equal((await owner(c=>c.query('select text_state s from public.app_bargaining_case_files where id=$1',[f1]))).rows[0].s,'ready');
   assert.equal((await replace(owner,f1,'ready',[piece(),piece({article_no:'2',edited_by_user:true,topics_by:'user',topics:['휴일수당']}),piece({article_no:'3'})],true)).clauses,3);
   assert.equal(await count(owner,'app_bargaining_clauses'),3);
  });
  await t.test('shape checks on clause rows',async()=>{
   for(const o of [{piece_type:'chapter'},{chapter:'가'.repeat(81)},{article_no:'1'.repeat(13)},{title:'가'.repeat(81)},{title:'가\n나'},{body:'가'.repeat(8001)},
     {topics:['a','b','c','d','e','f']},{topics:['가'.repeat(21)]},{topics:['가\n나']},{topics_by:'ai'},{flag:'maybe'},{flag_reason:'가'.repeat(81)}])
    await assert.rejects(replace(owner,f1,'ready',[piece(o)],true),{code:'23514'},JSON.stringify(o).slice(0,40));
   assert.equal(await count(owner,'app_bargaining_clauses'),3); // 실패한 갈아 끼우기는 통째로 취소
   assert.equal((await replace(owner,f1,'ready',[piece({body:'가'.repeat(8000),topics:['가'.repeat(20),'나','다','라','마']}),piece({article_no:'2',body:''})],true)).clauses,2);
   for(const [sql,code] of [["insert into public.app_bargaining_case_files(workspace_id,case_id,document_id,file_kind,doc_kind) values ('"+WS_A+"','"+sep+"','"+DOC_A+"','agreement','memo')",'23514'],
     ["update public.app_bargaining_case_files set valid_from='2026-02-01', valid_to='2026-01-01' where id='"+f2+"'",'23514'],
     ["update public.app_bargaining_case_files set text_state='done' where id='"+f2+"'",'23514'],
     ["insert into public.app_bargaining_cases(workspace_id,organization_id,year,kind,title) values ('"+WS_A+"','"+ORG_A+"',2025,'memo','가상')",'23514']])
    await assert.rejects(owner(c=>c.query(sql)),{code},sql.slice(0,60));
  });
  await t.test('link keys and original text cannot be changed; labels and check marks can',async()=>{
   for(const sql of ['update public.app_bargaining_clauses set workspace_id=workspace_id','update public.app_bargaining_clauses set case_file_id=case_file_id',
     "update public.app_bargaining_clauses set body='바꾼 글'",'update public.app_bargaining_clauses set seq=seq+10','update public.app_bargaining_clauses set created_at=now()',
     'update public.app_bargaining_case_files set case_id=case_id','update public.app_bargaining_case_files set document_id=document_id'])
    await assert.rejects(owner(c=>c.query(sql)),{code:'42501'},sql);
   assert.equal((await owner(c=>c.query("update public.app_bargaining_clauses set flag='ok', topics='{휴가}', topics_by='user', title='고친 제목', edited_by_user=true where case_file_id=$1 and seq=1",[f1]))).rowCount,1);
   assert.equal((await owner(c=>c.query("update public.app_bargaining_case_files set doc_kind='collective', valid_from='2025-04-01', valid_to='2027-03-31' where id=$1",[f1]))).rowCount,1);
  });
  await t.test('stranger sees 0 and cannot write or point at the owner workspace; anon, service_role and delegated keys are refused',async()=>{
   await allow(WS_B);
   assert.equal(await count(stranger,'app_bargaining_clauses'),0);
   assert.equal((await stranger(c=>c.query('delete from public.app_bargaining_clauses'))).rowCount,0);
   assert.equal((await stranger(c=>c.query("update public.app_bargaining_clauses set flag='ok'"))).rowCount,0);
   await assert.rejects(replace(stranger,f1,'ready',[piece()],true),/AGREEMENT_NOT_FOUND/);
   await assert.rejects(stranger(c=>c.query('insert into public.app_bargaining_clauses(workspace_id,case_file_id,seq,piece_type,body) values ($1,$2,9,$3,$4)',[WS_A,f1,'raw','가'])),{code:'42501'});
   await assert.rejects(stranger(c=>c.query('insert into public.app_bargaining_clauses(workspace_id,case_file_id,seq,piece_type,body) values ($1,$2,9,$3,$4)',[WS_B,f1,'raw','가'])),{code:'23503'});
   for(const role of ['anon','service_role']){
    await assert.rejects(as(role,'',c=>c.query('select 1 from public.app_bargaining_clauses')),{code:'42501'});
    await assert.rejects(as(role,'',c=>c.query("select public.app_bargaining_clauses_replace($1,'scan',1,'[]'::jsonb,true)",[f1])),{code:'42501'});
   }
   await assert.rejects(replace(delegated,f1,'ready',[piece()],true),/NOT_ALLOWED/);
   // 합의서가 아닌 파일 줄은 조항을 받지 않는다.
   const demand=await file(owner,WS_A,sep,DOC_A,'demand');
   await assert.rejects(replace(owner,demand,'ready',[piece()]),/AGREEMENT_NOT_FOUND/);
   await disallow(WS_B);
   assert.equal(await count(owner,'app_bargaining_clauses'),2);
  });
  await t.test('feature off: owner reads nothing and cannot write; rows are kept and come back when on',async()=>{
   await disallow(WS_A);
   assert.equal(await count(owner,'app_bargaining_clauses'),0);
   await assert.rejects(replace(owner,f1,'ready',[piece()],true),/AGREEMENT_NOT_FOUND/);
   assert.equal((await pool.query('select count(*)::int n from public.app_bargaining_clauses')).rows[0].n,2);
   await allow(WS_A);
   assert.equal(await count(owner,'app_bargaining_clauses'),2);
  });
  await t.test('removing the file link or the case removes its clauses (library document stays)',async()=>{
   await replace(owner,f2,'ready',[piece()],true);
   assert.equal(await count(owner,'app_bargaining_clauses'),3);
   assert.equal((await owner(c=>c.query('delete from public.app_bargaining_case_files where id=$1',[f2]))).rowCount,1);
   assert.equal(await count(owner,'app_bargaining_clauses'),2);
   assert.equal((await owner(c=>c.query('delete from public.app_bargaining_cases where id=$1',[oldCase]))).rowCount,1);
   assert.equal(await count(owner,'app_bargaining_clauses'),0);
   assert.equal((await pool.query(`select count(*)::int n from public.app_documents where id in ('${DOC_A}','${DOC_A2}')`)).rows[0].n,2);
  });
  await t.test('rollback stops while rows exist, then returns to the snapshot; apply works again',async()=>{
   {const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/AGREEMENT_CLAUSES_ROLLBACK_BLOCKED/);await c.query('rollback');}finally{c.release();}}
   await pool.query('delete from public.app_bargaining_cases');
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await pool.query(migration);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});
