// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up lines).
// DAY-합치기 ①(요청 #4273): 20261213010000_diary_ai_open + 20261213020000_day_merge_work_to_diary through the approved DB workflow runner.
// 지키는 것: 일기 'AI에 보내지 않음' 검사가 빠지고 일기 AI 재료가 켜짐, 주인만 RLS 그대로(남의 작업공간 거절),
// 옛 '오늘 한 일'이 그날 일기 뒤에 붙음(글만·doc 있는 날·사진만 있던 날) 또는 새 일기가 됨, 옛 업무일지 행은 글 그대로(표시만),
// 개수(붙인 날·새로 만든 날·옮긴 줄), 20,000자 넘는 날이 있으면 멈춤, 짝 되돌리기는 손대지 않은 일기만 원래대로.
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
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const OPEN='20261213010000',MOVE='20261213020000';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const docOf=(...lines)=>JSON.stringify({v:'ed1',doc:{type:'doc',content:lines.map(text=>({type:'paragraph',attrs:{style:'body2'},content:[{type:'text',text}]}))}});

test('day merge: diary AI open, work lines into that day\'s diary, counts, owner RLS, guarded stop, rollback of untouched days',{timeout:120000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'day-merge-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  for(const file of ['20260927103344_task_impl2_notes_record_links.sql','20260928123601_task_meeting_followup_record_links.sql'])await pool.query(await read('supabase/migrations/'+file));
  await pool.query(`create table public.app_documents(id uuid primary key,workspace_id uuid);alter table public.app_spaces add column owner_id uuid default '${OWNER}',add column name text,add column parent_id uuid,add column status text default 'active',add column metadata jsonb default '{"project_system":"v2"}';grant select,update on public.app_spaces to authenticated;alter table public.app_spaces enable row level security;create policy synthetic_spaces_owner on public.app_spaces for all to authenticated using(private.app_is_workspace_owner(workspace_id)) with check(private.app_is_workspace_owner(workspace_id));`);
  for(const file of ['20261010120000_basket1_notes_links.sql','20261011180000_basket4a_confirm_links.sql','20261012100000_basket_link_view_db.sql','20261013034836_basket_photo_ocr_db.sql','20261017052234_journal_memo_notes_kind.sql','20261020051027_journal_work_lines.sql'])await pool.query(await read('supabase/migrations/'+file));
  // 운영과 같은 칸(새 편집기 저장형·휴지통 시각)만 합성으로 더한다.
  await pool.query('alter table public.app_notes add column doc jsonb,add column deleted_at timestamptz');
  await pool.query(`insert into public.app_workspace_members(workspace_id,user_id,role) values('${WS_B}','${STRANGER}','owner')`);
  const ins=(ws,kind,day,raw,extra={})=>pool.query('insert into public.app_notes(workspace_id,kind,journal_day,raw_text,ai_export_allowed,doc,attachments) values($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) returning id,updated_at',
   [ws,kind,day,raw,kind!=='diary',extra.doc||null,JSON.stringify(extra.attachments||[])]).then(r=>r.rows[0]);
  // 합성 자료: 글만 있는 일기 + 오늘 한 일 / doc 있는 일기 + 오늘 한 일 / 오늘 한 일만 / 사진만 있는 일기 + 오늘 한 일 / 일기만 / 다른 작업공간.
  const W1=await ins(WS_A,'work','2026-12-01','가짜 줄 하나\n가짜 줄 둘');
  const D1=await ins(WS_A,'diary','2026-12-01','가짜 일기 글');
  const W2=await ins(WS_A,'work','2026-12-02','가짜 줄 셋');
  const D2=await ins(WS_A,'diary','2026-12-02','가짜 문단',{doc:docOf('가짜 문단')});
  const W3=await ins(WS_A,'work','2026-12-03','가짜 줄 넷\n가짜 줄 다섯\n가짜 줄 여섯');
  const W4=await ins(WS_A,'work','2026-12-04','가짜 줄 일곱');
  const D4=await ins(WS_A,'diary','2026-12-04',' ',{attachments:[{drive_file_id:'fake1',file_name:'a.jpg',mime_type:'image/jpeg',size_bytes:1}]});
  const D5=await ins(WS_A,'diary','2026-12-05','가짜 일기만');
  const WB=await ins(WS_B,'work','2026-12-01','남의 가짜 줄');
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const plan=(version,mode,run)=>prepareMigration({mode,version,runId:run,root});
  const runPlan=(p,q)=>runMigrationPlan(p,q,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const v=rows=>Object.fromEntries(rows.map(r=>[r.item,r.value]));
  const row=id=>pool.query('select * from public.app_notes where id=$1',[id]).then(r=>r.rows[0]);
  const workHash=async()=>(await pool.query("select md5(string_agg(id::text||raw_text||updated_at::text,',' order by id)) h from public.app_notes where kind='work'")).rows[0].h;

  await t.test('before ①-가 the database refuses a diary sent to AI (the check being removed)',async()=>{
   await assert.rejects(pool.query("insert into public.app_notes(workspace_id,kind,journal_day,raw_text,ai_export_allowed) values($1,'diary','2026-12-09','가짜',true)",[WS_A]),{code:'23514'});
  });
  await t.test('①-가 precheck, dry-run, apply: check gone, every diary AI on, text and updated_at untouched',async()=>{
   const pre=v(await pool.query(await read(`docs/${OPEN}_diary_ai_open.precheck.sql`)).then(r=>r.rows));
   assert.equal(pre['diary private check validated'],'예');assert.equal(pre['diary rows'],'4');assert.equal(pre['diary rows AI off'],'4');
   const before=(await pool.query("select id,raw_text,updated_at from public.app_notes where kind='diary' order by id")).rows;
   const dry=await runPlan(plan(OPEN,'dry-run','9401'),query);assert.equal(dry.ok,true,dry.summary);
   assert.equal(v(await pool.query(await read(`docs/${OPEN}_diary_ai_open.precheck.sql`)).then(r=>r.rows))['diary rows AI off'],'4');
   const apply=await runPlan(plan(OPEN,'apply','9402'),query);assert.equal(apply.ok,true,apply.summary);assert.doesNotMatch(apply.summary.split('사후 검사:')[1]||'',/아니오/);
   assert.deepEqual((await pool.query("select id,raw_text,updated_at from public.app_notes where kind='diary' order by id")).rows,before);
   assert.equal((await pool.query("select count(*)::int n from public.app_notes where kind='diary' and not ai_export_allowed")).rows[0].n,0);
   // 주인은 AI 켜진 일기를 만들 수 있고, 남의 작업공간·비로그인은 여전히 막힌다.
   await as('authenticated',OWNER,c=>c.query("insert into public.app_notes(workspace_id,kind,journal_day,raw_text,ai_export_allowed) values($1,'diary','2026-12-09','가짜 새 하루',true)",[WS_A]));
   await assert.rejects(as('authenticated',OWNER,c=>c.query("insert into public.app_notes(workspace_id,kind,journal_day,raw_text) values($1,'diary','2026-12-09','남의 공간')",[WS_B])),{code:'42501'});
   assert.equal((await as('authenticated',STRANGER,c=>c.query("select count(*)::int n from public.app_notes where workspace_id=$1",[WS_A]))).rows[0].n,0);
   await assert.rejects(as('anon','',c=>c.query('select 1 from public.app_notes limit 1')),{code:'42501'});
   await pool.query("delete from public.app_notes where kind='diary' and journal_day='2026-12-09'");
  });
  await t.test('①-나 stops when appending would pass 20,000 characters (nothing written)',async()=>{
   const long=await ins(WS_A,'diary','2026-12-06','가'.repeat(19995));const lw=await ins(WS_A,'work','2026-12-06','가짜 줄 넘침');
   assert.equal(v(await pool.query(await read(`docs/${MOVE}_day_merge_work_to_diary.precheck.sql`)).then(r=>r.rows))['days over limit'],'1');
   await assert.rejects(pool.query(await read(`supabase/migrations/${MOVE}_day_merge_work_to_diary.sql`)),/DAY_MERGE_PREREQUISITE_CHANGED/);await pool.query('rollback');
   const res=await runPlan(plan(MOVE,'apply','9403'),query);assert.equal(res.ok,false);
   assert.equal((await pool.query("select count(*)::int n from public.app_notes where metadata ? 'day_merge' or metadata ? 'merged_to_diary'")).rows[0].n,0);
   await pool.query('delete from public.app_notes where id in ($1,$2)',[long.id,lw.id]);
  });
  await t.test('①-나 apply: lines appended or a new diary; work rows kept; counts match',async()=>{
   const wh=await workHash();
   const pre=v(await pool.query(await read(`docs/${MOVE}_day_merge_work_to_diary.precheck.sql`)).then(r=>r.rows));
   assert.deepEqual([pre['work days'],pre['work lines'],pre['work days with diary'],pre['work days without diary'],pre['days over limit']],['5','8','3','2','0']);
   const dry=await runPlan(plan(MOVE,'dry-run','9404'),query);assert.equal(dry.ok,true,dry.summary);
   const apply=await runPlan(plan(MOVE,'apply','9405'),query);assert.equal(apply.ok,true,apply.summary);assert.doesNotMatch(apply.summary.split('사후 검사:')[1]||'',/아니오/);
   const post=v(await pool.query(await read(`docs/${MOVE}_day_merge_work_to_diary.postcheck.sql`)).then(r=>r.rows));
   assert.deepEqual([post['merged diaries'],post['created diaries'],post['moved lines'],post['work days'],post['work lines']],['3','2','8','5','8']);
   assert.equal((await row(D1.id)).raw_text,'가짜 일기 글\n가짜 줄 하나\n가짜 줄 둘');
   const d2=await row(D2.id);assert.equal(d2.raw_text,'가짜 문단\n\n가짜 줄 셋');
   assert.deepEqual(d2.doc.doc.content.map(p=>p.content[0].text),['가짜 문단','가짜 줄 셋']);assert.equal(d2.doc.v,'ed1');
   const d4=await row(D4.id);assert.equal(d4.raw_text,'가짜 줄 일곱');assert.equal(d4.attachments.length,1);
   assert.equal((await row(D5.id)).raw_text,'가짜 일기만');assert.equal((await row(D5.id)).metadata.day_merge,undefined);
   const made=(await pool.query("select workspace_id,journal_day::text d,raw_text,ai_export_allowed from public.app_notes where kind='diary' and metadata->'day_merge'->>'created'='true' order by workspace_id,journal_day")).rows;
   assert.deepEqual(made.map(r=>[r.workspace_id,r.d,r.raw_text,r.ai_export_allowed]),[[WS_A,'2026-12-03','가짜 줄 넷\n가짜 줄 다섯\n가짜 줄 여섯',true],[WS_B,'2026-12-01','남의 가짜 줄',true]]);
   // 옛 업무일지 행은 글·고친 시각 그대로, 옮겨 간 일기 id만 남는다.
   assert.equal(await workHash(),wh);
   for(const w of [W1,W2,W3,W4,WB])assert.ok((await row(w.id)).metadata.merged_to_diary);
   assert.equal((await row(W1.id)).metadata.merged_to_diary,D1.id);
   // 주인만: 다른 작업공간 사람은 옮긴 일기를 못 보고 못 고친다.
   assert.equal((await as('authenticated',STRANGER,c=>c.query("select count(*)::int n from public.app_notes where kind='diary' and workspace_id=$1",[WS_A]))).rows[0].n,0);
   assert.equal((await as('authenticated',STRANGER,c=>c.query("update public.app_notes set raw_text='덮어쓰기' where id=$1",[D1.id]))).rowCount,0);
   assert.equal((await as('authenticated',OWNER,c=>c.query("select count(*)::int n from public.app_notes where kind='diary' and workspace_id=$1",[WS_A]))).rows[0].n,5);
  });
  await t.test('rollback (SQL Editor) restores days nobody touched and leaves edited ones, reporting their count',async()=>{
   await pool.query("update public.app_notes set raw_text=raw_text||E'\\n사람이 더한 가짜 줄',updated_at=now()+interval '1 minute' where id=$1",[D1.id]);
   const out=await pool.query(await read(`docs/${MOVE}_day_merge_work_to_diary.rollback.sql`));
   const last=out.filter(r=>r.command==='SELECT').pop().rows[0];assert.deepEqual(last,{item:'diaries left as edited',value:'1'});
   assert.equal((await row(D1.id)).raw_text,'가짜 일기 글\n가짜 줄 하나\n가짜 줄 둘\n사람이 더한 가짜 줄');
   const d2=await row(D2.id);assert.equal(d2.raw_text,'가짜 문단');assert.deepEqual(d2.doc.doc.content.map(p=>p.content[0].text),['가짜 문단']);assert.equal(d2.metadata.day_merge,undefined);
   assert.equal((await row(D4.id)).raw_text,' ');
   assert.equal((await pool.query("select count(*)::int n from public.app_notes where kind='diary' and journal_day='2026-12-03'")).rows[0].n,0);
   assert.equal((await pool.query("select count(*)::int n from public.app_notes where kind='work' and metadata ? 'merged_to_diary'")).rows[0].n,0);
   assert.equal((await pool.query("select count(*)::int n from supabase_migrations.schema_migrations where version=$1",[MOVE])).rows[0].n,0);
  });
  await t.test('①-가 rollback refuses while ①-나 is recorded, then restores the check',async()=>{
   await pool.query("delete from public.app_notes where id=$1",[D1.id]);
   await pool.query(`insert into supabase_migrations.schema_migrations(version,name) values('${MOVE}','day_merge_work_to_diary')`);
   await assert.rejects(pool.query(await read(`docs/${OPEN}_diary_ai_open.rollback.sql`)),/DIARY_AI_OPEN_ROLLBACK_BLOCKED/);await pool.query('rollback');
   await pool.query(`delete from supabase_migrations.schema_migrations where version='${MOVE}'`);
   await pool.query(await read(`docs/${OPEN}_diary_ai_open.rollback.sql`));
   await assert.rejects(pool.query("insert into public.app_notes(workspace_id,kind,journal_day,raw_text,ai_export_allowed) values($1,'diary','2026-12-10','가짜',true)",[WS_A]),{code:'23514'});
   assert.equal((await pool.query("select count(*)::int n from public.app_notes where kind='diary' and ai_export_allowed")).rows[0].n,0);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});
