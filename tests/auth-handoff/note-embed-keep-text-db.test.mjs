// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #4980 댓글 4번 — 글자만 다시 쓰는 저장의 지킴이(20261227040000_note_embed_keep_text):
// - 승인형 workflow plan·dry-run·apply 통과, dry-run은 아무것도 남기지 않음, 되돌리기 = snapshot 그대로.
// - 본문을 비우는 저장(doc null — AI 연결의 노트 고치기·자료 요약 다시 만들기)에서 옛 본문의 넣은 기록이 새 글 끝에 남는다.
// - 넣은 기록이 없던 노트·기록 노트·업데이트는 지금처럼 비워진다. 저장을 막지 않는다. 앞 지킴이와 함께 돌지 않는다.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,MEETING_A} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261227040000',stem=version+'_note_embed_keep_text',FIRST='20261223182000_note_embed_keep';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=(k,n)=>`${k}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const NOTE=n=>id('a',n),REC=n=>id('d',n),READ=n=>id('f',n);
const para=text=>({type:'paragraph',content:[{type:'text',text}]});
const embed=(kind,ref,look)=>({type:'record_embed',attrs:{kind,id:ref,...(look?{look}:{})}});
const ed=(content,more={})=>({v:'ed1',...more,doc:{type:'doc',content}});
const E_MEET=embed('meeting',MEETING_A),E_NOTE=embed('note',NOTE(8),'line'),E_REC=embed('org_record',REC(1),'full'),E_READ=embed('reading',READ(1));
// 넣은 기록 셋: 맨 위 단 하나, 접기 안 하나, 맨 위 단 하나(이 차례).
const START=[para('가'),E_MEET,{type:'toggle',content:[para('접은 글'),E_NOTE]},E_REC,para('나')];

const tables=`
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
  select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
 revoke all on function private.app_my_owner_workspaces() from public;
 grant execute on function private.app_my_owner_workspaces() to authenticated,service_role;
 create table public.app_notes(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,kind text not null default 'note',
  title text,raw_text text,doc jsonb,metadata jsonb not null default '{}',updated_at timestamptz not null default '2026-12-11T00:00:00Z',deleted_at timestamptz,record_kind text,record_ref uuid,
  constraint app_notes_doc_check check (doc is null or coalesce(jsonb_typeof(doc) = 'object' and doc ->> 'v' = 'ed1' and jsonb_typeof(doc -> 'doc' -> 'content') = 'array' and octet_length(doc::text) <= 1048576, false)));
 alter table public.app_notes enable row level security;
 revoke all on public.app_notes from anon,service_role;
 create policy own on public.app_notes for all to authenticated using (workspace_id = any (array(select private.app_my_owner_workspaces()))) with check (private.app_is_workspace_owner(workspace_id));
 create policy hid on public.app_notes as restrictive for all to authenticated using (deleted_at is null) with check (deleted_at is null);
 -- 운영처럼 노트 표에 다른 트리거가 이미 있다(이름 차례로 먼저·나중에 도는 것 하나씩).
 create function private.fixture_touch() returns trigger language plpgsql as $$ begin return new; end $$;
 create trigger a_fixture_first before update on public.app_notes for each row execute function private.fixture_touch();
 create trigger z_fixture_last before update on public.app_notes for each row execute function private.fixture_touch();`;
const rows=`insert into public.app_notes(id,workspace_id,kind,title,raw_text,doc,record_kind,record_ref) values
  ('${NOTE(1)}','${WS_A}','note','넣은 기록이 든 노트','가 나',$1,null,null),('${NOTE(2)}','${WS_A}','note','보통 노트','글',$2,null,null),
  ('${NOTE(3)}','${WS_A}','note','4차 준비','글',$3,'report','${MEETING_A}'),('${NOTE(4)}','${WS_A}','note','서식 없는 노트','글',null,null,null),
  ('${NOTE(5)}','${WS_A}','basket',null,'업데이트',$3,null,null),('${NOTE(6)}','${WS_A}','note','모양이 섞인 노트','글',$4,null,null),
  ('${NOTE(9)}','${WS_B}','note','남의 노트','글',$1,null,null)`;

test('note embed keep text db: plan, dry-run, apply, doc-clearing saves keep embeds as paragraphs + embeds, others untouched, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'note-embed-keep-text-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role; alter default privileges in schema private grant execute on functions to anon,authenticated,service_role;');
  await pool.query(tables);
  await pool.query(rows,[ed(START),ed([para('글')]),ed([{type:'record_body',content:[para('결과')]},E_MEET,para('메모')]),ed([E_READ,{type:'record_embed',attrs:{kind:'Bad kind',id:NOTE(8)}},E_READ])].map(v=>JSON.stringify(v)));
  const [precheck,postcheck,snapshot,rollbackSQL,migration,first]=await Promise.all([...['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')),read('supabase/migrations/'+stem+'.sql'),read('supabase/migrations/'+FIRST+'.sql')]);
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const me=fn=>as('authenticated',OWNER,fn);
  // 글자만 다시 쓰는 저장과 같은 모양: 글자를 새로 쓰고 본문을 비운다.
  const rewrite=(n,text,who=me)=>who(c=>c.query('update public.app_notes set raw_text=$1,doc=null,updated_at=now() where id=$2 returning doc,raw_text',[text,NOTE(n)])).then(r=>r.rows[0]);
  const set=async(n,doc)=>{await pool.query('alter table public.app_notes disable trigger user');try{await pool.query('update public.app_notes set doc=$1::jsonb where id=$2',[doc===null?null:JSON.stringify(doc),NOTE(n)]);}finally{await pool.query('alter table public.app_notes enable trigger user');}};
  const made=(lines,embeds)=>({v:'ed1',k:1,doc:{type:'doc',content:[...lines.map(l=>l===''?{type:'paragraph'}:para(l)),...embeds]}});

  await t.test('앞 지킴이가 없으면 멈춘다',async()=>{
   assert.equal((await pool.query(precheck)).rows.find(r=>r.item==='first keeper applied and on').value,'아니오');
   assert.equal((await run('apply','9990')).ok,false);
   await pool.query(first);
  });
  const before=(await pool.query(snapshot)).rows;
  await t.test('plan: expanded rules, one trigger, no definer, no grant',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,[]);assert.equal(Array.isArray(plan.review.triggers)?plan.review.triggers.length:plan.review.triggers,1);assert.deepEqual(plan.targets,[]);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.equal(Array.isArray(plan.review.grants)?plan.review.grants.length:plan.review.grants,0);
   assert.doesNotMatch(code,/\brtw_|security\s+definer|\bto\s+(anon|public|service_role|authenticated)\b/i);
   assert.match(code,/before update of doc on public\.app_notes/);
  });
  await t.test('적용 전: 글자만 다시 쓰는 저장은 넣은 기록을 잃는다(지금 동작)',async()=>{
   assert.equal((await rewrite(1,'새 글')).doc,null);
   await set(1,ed(START));
  });
  await t.test('precheck yes; dry-run leaves nothing; apply passes; second apply refused',async()=>{
   for(const r of (await pool.query(precheck)).rows)if(!['recent migrations','note triggers'].includes(r.item))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)if(r.item==='note triggers')assert.equal(r.value,'4');else assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('본문을 비우는 저장: 새 글이 줄마다 문단으로, 그 끝에 있던 넣은 기록이 있던 차례대로(접기 안 것도, 한 번씩)',async()=>{
   const got=await rewrite(1,'첫 줄\n\n셋째 줄\r\n넷째 줄');
   assert.deepEqual(got.doc,made(['첫 줄','','셋째 줄','넷째 줄'],[E_MEET,E_NOTE,E_REC]));
   assert.equal(got.raw_text,'첫 줄\n\n셋째 줄\r\n넷째 줄','글자 칸은 받은 그대로');
   // 다시 글자만 쓰는 저장: 넣은 기록은 그대로 남고 늘지 않는다.
   assert.deepEqual((await rewrite(1,'또 고침')).doc,made(['또 고침'],[E_MEET,E_NOTE,E_REC]));
   // 글자가 비면 넣은 기록만.
   assert.deepEqual((await rewrite(1,'  \n ')).doc,made([],[E_MEET,E_NOTE,E_REC]));
   // 모양이 틀린 것은 옮기지 않고 같은 기록은 한 번만.
   assert.deepEqual((await rewrite(6,'글')).doc,made(['글'],[E_READ]));
   // 다시 만든 본문은 본문 모양 검사를 지난다(저장됐다) + 그 뒤 새 판 저장(표시 있음)에서 사람이 빼면 빠진다.
   const next=ed([para('사람이 고침')],{g:2});
   assert.deepEqual((await me(c=>c.query('update public.app_notes set doc=$1::jsonb where id=$2 returning doc',[JSON.stringify(next),NOTE(1)]))).rows[0].doc,next);
  });
  await t.test('손대지 않는 것: 넣은 기록이 없던 노트, 서식 없던 노트, 기록 노트, 업데이트, 남의 노트, 다른 칸 저장',async()=>{
   assert.equal((await rewrite(2,'새 글')).doc,null,'넣은 기록이 없으면 지금처럼 비워진다');
   assert.equal((await rewrite(4,'새 글')).doc,null);
   assert.equal((await rewrite(3,'새 글')).doc,null,'기록 노트는 대상 아님');
   assert.equal((await rewrite(5,'새 글')).doc,null,'업데이트(kind basket)는 대상 아님');
   assert.equal(await rewrite(9,'남'),undefined,'남의 노트는 RLS가 막는다(줄 없음)');
   await set(1,ed(START));
   await me(c=>c.query(`update public.app_notes set title='제목만' where id=$1`,[NOTE(1)]));
   assert.deepEqual((await pool.query('select doc from public.app_notes where id=$1',[NOTE(1)])).rows[0].doc,ed(START));
  });
  await t.test('저장을 막지 않는다: 다시 만든 본문이 크기 검사를 넘기면 받은 그대로(비워서) 저장',async()=>{
   await set(1,ed(START));
   const got=await rewrite(1,'가'.repeat(400000));
   assert.equal(got.doc,null);assert.equal(got.raw_text.length,400000);
  });
  await t.test('함수는 아무도 직접 실행 못 한다',async()=>{
   for(const role of ['authenticated','anon','service_role'])assert.equal((await pool.query(`select has_function_privilege($1,'private.app_note_embed_keep_text()','execute') ok`,[role])).rows[0].ok,false,role);
  });
  await t.test('되돌리기: snapshot 그대로, 다시 적용 가능',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await set(1,ed(START));assert.equal((await rewrite(1,'되돌린 뒤')).doc,null);
   assert.equal((await run('apply','9994')).ok,true);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});
