// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #4325 서로 잇기 1단계 DB(20261222233000_record_ties, 설계 docs/design/highlight-note-link.md 4절·9절·10-2·11절):
// - 승인형 workflow plan·dry-run·apply 통과, dry-run은 아무것도 남기지 않음, 되돌리기 = snapshot 그대로, 다시 적용 가능(줄이 있으면 되돌리기가 멈춤).
// - 주인/남/비로그인/service_role 권한, 직접 쓰기 없음, '없음·남의 것·휴지통'은 같은 오류.
// - 기존 표가 맡는 짝 거절, 순서 바꾼 중복 한 줄, 거절 기억, 옮기기, 휴지통 숨김·영구 삭제 글 사본, 작업공간 삭제 때 정리.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,ORG_A,ORG_B,PROJECT_A,MEETING_A,MEETING_B} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261222233000',stem=version+'_record_ties';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=(k,n)=>`${k}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const NOTE=n=>id('a',n),HL=n=>id('b',n),MEMO=n=>id('c',n),REC=n=>id('d',n),DOC=n=>id('e',n),READING=id('f',1),TG=id('f',2);
const note=n=>({type:'note',ref:NOTE(n)}),hl=n=>({type:'highlight',ref:HL(n)}),memo=n=>({type:'memo',ref:MEMO(n)}),rec=n=>({type:'org_record',ref:REC(n)}),
 doc=n=>({type:'document',ref:DOC(n)}),meeting={type:'meeting',ref:MEETING_A},event=(ref='abc123_20261224T010000Z',calendar='primary')=>({type:'event',ref,calendar});

// 끝점 표들: 함수가 읽는 칸만, 운영과 같은 주인 정책 + 휴지통 숨김 정책(restrictive).
const tables=`
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
  select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
 revoke all on function private.app_my_owner_workspaces() from public;
 grant execute on function private.app_my_owner_workspaces() to authenticated,service_role;
 alter table public.app_suborganizations add column deleted_at timestamptz;
 alter table public.app_meetings add column deleted_at timestamptz, add column meeting_at timestamptz default '2026-12-04T01:00:00Z';
 create table public.app_notes(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,kind text not null default 'note',
  title text,raw_text text,deleted_at timestamptz,record_kind text,record_ref uuid);
 create table public.app_news_highlights(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  source_type text not null,source_id uuid not null,quote text not null,source_title text);
 create table public.app_memos(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  target_type text not null,target_id uuid not null,target_title text,body text not null);
 create table public.app_suborganization_updates(id uuid primary key,organization_id uuid not null references public.app_suborganizations(id) on delete cascade,
  raw_text text,occurred_at timestamptz default '2026-12-03T01:00:00Z',deleted_at timestamptz);
 create table public.app_documents(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,title text,file_name text,deleted_at timestamptz);
 create table public.app_reading_items(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,deleted_at timestamptz);
 create table public.app_feed_items(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,hidden_at timestamptz);
 do $$ declare t text; begin
  foreach t in array array['app_notes','app_news_highlights','app_memos','app_suborganization_updates','app_documents','app_reading_items','app_feed_items','app_meetings'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from anon,service_role',t);
  end loop;
  foreach t in array array['app_notes','app_documents','app_reading_items','app_meetings'] loop
   execute format('create policy own on public.%I for all to authenticated using (private.app_is_workspace_owner(workspace_id))',t);
   execute format('create policy hid on public.%I as restrictive for all to authenticated using (deleted_at is null)',t);
  end loop;
 end $$;`;
const rows=`
 update public.app_suborganizations set name=case id when '${ORG_A}' then '가상지부' else '남의지부' end;
 update public.app_meetings set title=case id when '${MEETING_A}' then '4차 준비' else '남의 보고' end;
 insert into public.app_notes(id,workspace_id,kind,title,raw_text,deleted_at,record_kind,record_ref) values
  ('${NOTE(1)}','${WS_A}','note','생각 노트','글',null,null,null),('${NOTE(2)}','${WS_A}','note',null,E'제목 없는\\n노트',null,null,null),
  ('${NOTE(3)}','${WS_A}','note','휴지통 노트','글',now(),null,null),('${NOTE(4)}','${WS_A}','basket','잊지 말기','글',null,null,null),
  ('${NOTE(5)}','${WS_A}','note','4차 준비','글',null,'report','${MEETING_A}'),('${NOTE(6)}','${WS_A}','note','지울 노트','글',null,null,null),
  ('${NOTE(9)}','${WS_B}','note','남의 노트','글',null,null,null);
 insert into public.app_reading_items values ('${READING}','${WS_A}',null);
 insert into public.app_feed_items values ('${TG}','${WS_A}',null);
 insert into public.app_news_highlights(id,workspace_id,source_type,source_id,quote,source_title) values
  ('${HL(1)}','${WS_A}','news','${id('1',1)}',E'첫 줄\\n둘째\\t줄','가짜 기사'),('${HL(2)}','${WS_A}','note','${NOTE(1)}','노트 밑줄','생각 노트'),
  ('${HL(3)}','${WS_A}','reading','${READING}','${'가'.repeat(900)}',null),('${HL(4)}','${WS_A}','news','${id('1',2)}','다른 밑줄','가짜 기사 2'),
  ('${HL(9)}','${WS_B}','news','${id('1',1)}','남의 밑줄',null);
 insert into public.app_memos(id,workspace_id,target_type,target_id,target_title,body) values
  ('${MEMO(1)}','${WS_A}','document','${DOC(1)}','초안.hwp','파일 메모'),('${MEMO(2)}','${WS_A}','note','${NOTE(5)}','4차 준비','거울 노트 메모'),
  ('${MEMO(3)}','${WS_A}','telegram','${TG}',null,'소식 메모'),('${MEMO(9)}','${WS_B}','note','${NOTE(9)}',null,'남의 메모');
 insert into public.app_suborganization_updates(id,organization_id,raw_text,deleted_at) values
  ('${REC(1)}','${ORG_A}','간담회 기록',null),('${REC(2)}','${ORG_A}','휴지통 기록',now()),('${REC(9)}','${ORG_B}','남의 기록',null);
 insert into public.app_documents values ('${DOC(1)}','${WS_A}','초안','초안.hwp',null),('${DOC(2)}','${WS_A}','','수정본.hwp',null),
  ('${DOC(3)}','${WS_A}','휴지통 파일','x.hwp',now()),('${DOC(9)}','${WS_B}','남의 파일','y.hwp',null);`;

test('record ties db: plan, dry-run, apply, owner only, refused pairs, one row per pair, dismissed memory, move, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'record-ties-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  // 운영과 같은 함수 기본 권한(새 public 함수에 API 역할 실행권이 딸려 옴)에서도 회수되는지 본다.
  await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role; alter default privileges in schema private grant execute on functions to anon,authenticated,service_role;');
  await pool.query(tables);await pool.query(rows);
  const [precheck,postcheck,snapshot,rollbackSQL,migration]=await Promise.all([...['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')),read('supabase/migrations/'+stem+'.sql')]);
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const me=fn=>as('authenticated',OWNER,fn),other=fn=>as('authenticated',STRANGER,fn);
  const call=(who,sql,args)=>who(c=>c.query('select '+sql+' r',args)).then(r=>r.rows[0].r);
  const add=(a,b,{origin='manual',dismiss=false,who=me}={})=>call(who,'public.app_tie_add($1::jsonb,$2::jsonb,$3,$4)',[a==null?null:JSON.stringify(a),b==null?null:JSON.stringify(b),origin,dismiss]);
  const ties=(refs,who=me)=>call(who,'public.app_ties_read($1::jsonb)',[JSON.stringify(refs)]);
  const remove=(tid,who=me)=>call(who,'public.app_tie_remove($1)',[tid]);
  const move=(type,from,to,who=me)=>call(who,'public.app_tie_move($1,$2,$3)',[type,from,to]);
  const all=async()=>(await pool.query('select * from public.app_record_ties order by created_at,id')).rows;
  const clear=()=>pool.query('delete from public.app_record_ties');
  const before=(await pool.query(snapshot)).rows;
  const bad=(p,message,code)=>assert.rejects(p,e=>{assert.equal(e.message,message);if(code)assert.equal(e.code,code);return true;});

  await t.test('plan: expanded rules, four definer functions',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.ok(plan&&!plan.rejected,JSON.stringify(plan).slice(0,400));assert.equal(plan.rules,'expanded');
   assert.equal(plan.review.definer.length,4);
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/\brtw_|\bto\s+(anon|public|service_role)\b/i);
  });
  await t.test('precheck yes; dry-run leaves nothing; apply passes; second apply refused',async()=>{
   for(const r of (await pool.query(precheck)).rows)if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });

  let first;
  await t.test('잇기: 서버가 제목·글 사본을 뜨고, 양쪽에서 보인다',async()=>{
   first=await add(hl(1),note(1),{origin:'continue'});
   assert.deepEqual({...first,id:0},{ok:true,id:0,status:'confirmed',origin:'continue',result:'added'});
   const [row]=await all();assert.deepEqual([row.workspace_id,row.a_title,row.a_quote,row.b_title,row.b_quote],[WS_A,'가짜 기사','첫 줄 둘째 줄','생각 노트',null]);
   const a=await ties([hl(1)]);assert.equal(a.more,false);assert.equal(a.rows.length,1);
   assert.deepEqual([a.rows[0].id,a.rows[0].for,a.rows[0].other.type,a.rows[0].other.ref,a.rows[0].other.state,a.rows[0].other.title,a.rows[0].started],[first.id,hl(1),'note',NOTE(1),'live','생각 노트',true]);
   const b=(await ties([note(1)])).rows[0];assert.deepEqual([b.other.type,b.other.quote,b.other.home_type,b.started,'ws' in b.other],['highlight','첫 줄 둘째 줄','news',false,false]);
   assert.equal((await ties([hl(1),note(1),note(2)])).rows.length,2,'둘 다 물으면 각각의 줄');
   await add(hl(3),note(2));assert.equal((await all()).find(r=>r.a_ref===HL(3)).a_quote.length,300);
   assert.equal((await ties([hl(3)])).rows[0].other.title,'제목 없는 노트');
  });
  await t.test('같은 두 기록은 순서 없이 한 줄(동시에 눌러도)',async()=>{
   assert.deepEqual(await add(note(1),hl(1)),{...first,result:'kept'});
   assert.equal((await add({type:'highlight',ref:HL(1).toUpperCase()},note(1))).id,first.id,'대문자 id도 같은 기록');
   const many=await Promise.all(Array.from({length:6},(_,i)=>i%2?add(note(1),note(2)):add(note(2),note(1))));
   assert.equal(new Set(many.map(m=>m.id)).size,1);assert.equal(many.filter(m=>m.result==='added').length,1);
   await assert.rejects(pool.query(`insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) values ($1,'note',$2,'highlight',$3,'manual')`,[WS_A,NOTE(1),HL(1)]),{code:'23505'});
  });
  await t.test('종류마다: 조직 기록·사업 보고·파일·메모·일정',async()=>{
   await add(rec(1),meeting);await add(doc(1),doc(2));await add(doc(1),event());await add(memo(1),event());await add(memo(1),note(1));await add(memo(3),rec(1));
   const d=(await ties([doc(1)])).rows;assert.deepEqual(d.map(r=>[r.other.type,r.other.state,r.other.title??null]),[['document','live','수정본.hwp'],['event','event',null]]);
   assert.deepEqual([d[1].other.calendar,d[1].other.ref],['primary','abc123_20261224T010000Z']);
   const e=(await ties([{type:'event',ref:event().ref}])).rows;assert.deepEqual(e.map(r=>r.other.type).sort(),['document','memo']);
   assert.equal((await ties([meeting])).rows[0].other.title,'가상지부 · 간담회 기록');
   assert.equal((await add(event(event().ref,'다른이름@group'),doc(1))).result,'kept','캘린더 이름이 달라도 같은 일정');
   assert.deepEqual((await pool.query("select * from public.app_record_ties where 'event' in (a_type,b_type)")).rows.flatMap(r=>r.a_type==='event'?[r.a_title,r.a_quote]:[r.b_title,r.b_quote]).filter(Boolean),[],'일정 글 사본 없음');
  });
  await t.test('기존 표가 맡는 짝은 USE_RECORD_LINKS',async()=>{
   const org={type:'organization',ref:ORG_A},project={type:'project',ref:PROJECT_A},n=(await all()).length;
   for(const [a,b] of [[note(1),org],[note(1),project],[note(1),meeting],[note(1),doc(1)],[doc(1),org],[doc(1),project]])for(const p of [[a,b],[b,a]])await bad(add(...p),'USE_RECORD_LINKS','22023');
   await bad(add(note(1),doc(1),{origin:'ai',dismiss:true}),'USE_RECORD_LINKS','22023');
   // 사업 보고의 거울 노트 = 그 사업 보고.
   await bad(add(note(1),note(5)),'USE_RECORD_LINKS','22023');
   await bad(add(hl(1),org),'TIE_BAD_INPUT','22023');
   assert.equal((await all()).length,n);
   const m=await add(hl(4),note(5));assert.deepEqual((await all()).filter(r=>r.id===m.id).map(r=>[r.b_type,r.b_ref]),[['meeting',MEETING_A]]);
   assert.equal((await add(meeting,hl(4))).id,m.id,'거울 노트로 이은 것과 보고로 이은 것이 한 줄');
   const viaNote=(await ties([note(5)])).rows,viaMeeting=(await ties([meeting])).rows;
   assert.deepEqual(viaNote.map(r=>r.id),viaMeeting.map(r=>r.id));assert.deepEqual(viaNote[0].for,note(5));
   await assert.rejects(pool.query(`insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) values ($1,'document',$2,'note',$3,'manual')`,[WS_A,DOC(1),NOTE(1)]),{code:'23514'});
  });
  await t.test('자기 자신, 밑줄·메모와 그것이 달린 기록은 거절',async()=>{
   for(const [a,b] of [[note(1),note(1)],[hl(2),note(1)],[note(1),hl(2)],[memo(1),doc(1)],[memo(2),note(5)],[memo(2),meeting],[note(5),meeting]])
    await bad(add(a,b),a.ref===NOTE(5)&&b===meeting?'USE_RECORD_LINKS':'TIE_SAME_RECORD','22023');
  });
  await t.test('없음·남의 것·휴지통·잊지 말기는 모두 같은 오류',async()=>{
   for(const x of [note(8),note(9),note(3),note(4),hl(8),hl(9),memo(8),memo(9),rec(8),rec(9),rec(2),{type:'meeting',ref:MEETING_B},doc(8),doc(9),doc(3)])for(const p of [[hl(1),x],[x,hl(1)]])await bad(add(...p),'TIE_NOT_FOUND','42501');
   await bad(add(hl(9),note(9)),'TIE_NOT_FOUND','42501');
   await bad(add(hl(1),note(1),{who:other}),'TIE_NOT_FOUND','42501');
   await bad(add(hl(1),note(9),{who:other}),'TIE_NOT_FOUND','42501');
   await bad(add(hl(1),note(1),{who:fn=>as('authenticated','',fn)}),'TIE_NOT_FOUND','42501');
  });
  await t.test('모양이 틀린 값',async()=>{
   const long='a'.repeat(1025);
   for(const [a,b,o] of [[null,note(1)],[[],note(1)],[{type:'note'},hl(1)],[{type:'note',ref:1},hl(1)],[{type:'note',ref:'x'},hl(1)],[{type:'telegram',ref:TG},note(1)],[{type:'call',ref:TG},note(1)],[{type:'mail',ref:TG},note(1)],
     [{type:'event',ref:'e1'},doc(1)],[event('빈 칸'),doc(1)],[event(long),doc(1)],[event('e1','c'.repeat(256)),doc(1)],[event('e1','a b'),doc(1)],[event('e1'),event('e2')],[hl(1),note(2),{origin:'auto'}],[hl(1),note(2),{origin:null}],[hl(1),note(2),{origin:'manual',dismiss:true}]])
    await bad(add(a,b,o),'TIE_BAD_INPUT','22023');
   for(const refs of [[],{},Array.from({length:201},()=>note(1)),[{type:'note'}],[{type:'telegram',ref:TG}],['x']])await bad(ties(refs),'TIE_BAD_INPUT','22023');
   await bad(call(me,'public.app_ties_read(null)',[]),'TIE_BAD_INPUT','22023');
  });
  await t.test('권한: 남은 0줄, 비로그인·service_role은 실행도 읽기도 못 함, 주인도 직접 쓰기 못 함',async()=>{
   assert.deepEqual(await ties([hl(1),note(1),doc(1),{type:'event',ref:event().ref}],other),{rows:[],more:false});
   assert.deepEqual(await remove(first.id,other),{ok:true,removed:0});
   const direct=who=>who(c=>c.query('select count(*)::int n from public.app_record_ties')).then(r=>r.rows[0].n);
   assert.equal(await direct(other),0);assert.equal(await direct(me),(await all()).length);
   for(const role of ['anon','service_role']){
    const who=fn=>as(role,OWNER,fn);
    await assert.rejects(direct(who),{code:'42501'});await assert.rejects(add(hl(1),note(2),{who}),{code:'42501',message:/permission denied/});
    await assert.rejects(ties([hl(1)],who),{code:'42501'});await assert.rejects(remove(first.id,who),{code:'42501'});await assert.rejects(move('highlight',HL(8),HL(1),who),{code:'42501'});
   }
   for(const sql of [`insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) values ('${WS_A}','note','${NOTE(1)}','note','${NOTE(6)}','manual')`,
     "update public.app_record_ties set origin='ai'",'delete from public.app_record_ties','truncate public.app_record_ties'])await assert.rejects(me(c=>c.query(sql)),{code:'42501'});
   for(const sql of [`select private.app_tie_end(array['${WS_B}']::uuid[],'note','${NOTE(9)}')`,`select private.app_tie_home_trashed('${WS_B}','note','${NOTE(9)}')`])await assert.rejects(me(c=>c.query(sql)),{code:'42501'});
  });
  await t.test('거절 기억: 읽기에 안 나오고 글 사본 없음, 사람이 이으면 연결, 이은 것은 거절로 안 없어짐',async()=>{
   await clear();
   const d=await add(note(1),note(2),{origin:'ai',dismiss:true});assert.deepEqual([d.status,d.result],['dismissed','dismissed']);
   assert.deepEqual((await all()).map(r=>[r.a_title,r.b_title]),[[null,null]]);
   assert.equal((await ties([note(1)])).rows.length,0);
   assert.equal((await me(c=>c.query("select count(*)::int n from public.app_record_ties where status='dismissed'"))).rows[0].n,1,'다음에 제안할 때 거를 수 있음');
   assert.equal((await add(note(2),note(1),{origin:'ai',dismiss:true})).result,'kept');
   const c=await add(note(2),note(1));assert.deepEqual([c.id,c.status,c.origin,c.result],[d.id,'confirmed','manual','confirmed']);
   assert.deepEqual((await all()).map(r=>[r.a_ref,r.a_title,r.b_title]),[[NOTE(2),'제목 없는 노트','생각 노트']]);
   assert.deepEqual([(await add(note(1),note(2),{origin:'ai',dismiss:true})).status,(await ties([note(1)])).rows.length],['confirmed',1]);
   assert.deepEqual(await remove(d.id),{ok:true,removed:1});assert.deepEqual(await remove(d.id),{ok:true,removed:0});assert.equal((await all()).length,0,'끊기는 거절 기억을 남기지 않음');
  });
  await t.test('휴지통에 든 반대쪽은 숨고 되살리면 보임(밑줄·메모는 달린 기록을 따라감), 영구 삭제는 글 사본',async()=>{
   await clear();
   await add(hl(4),note(6));await add(hl(4),memo(1));await add(hl(4),rec(1));await add(hl(3),hl(4));await add(hl(4),memo(3));
   const seen=async()=>(await ties([hl(4)])).rows.map(r=>r.other.type+':'+r.other.state).sort();
   const full=['highlight:live','memo:live','memo:live','note:live','org_record:live'];assert.deepEqual(await seen(),full);
   const on="now()",off='null',set=async v=>{await pool.query(`update public.app_notes set deleted_at=${v} where id='${NOTE(6)}'`);await pool.query(`update public.app_documents set deleted_at=${v} where id='${DOC(1)}'`);
    await pool.query(`update public.app_suborganizations set deleted_at=${v} where id='${ORG_A}'`);await pool.query(`update public.app_reading_items set deleted_at=${v}`);await pool.query(`update public.app_feed_items set hidden_at=${v}`);};
   await set(on);assert.deepEqual(await seen(),[]);await set(off);assert.deepEqual(await seen(),full);
   await pool.query('update public.app_notes set title=$1 where id=$2',['바뀐 제목',NOTE(6)]);
   assert.equal((await ties([hl(4)])).rows.find(r=>r.other.type==='note').other.title,'바뀐 제목','살아 있으면 지금 제목');
   await pool.query('delete from public.app_news_highlights where id=$1',[HL(4)]);
   const g=(await ties([note(6)])).rows[0].other;assert.deepEqual([g.state,g.title,g.quote],['gone','가짜 기사 2','다른 밑줄']);
  });
  await t.test('옮기기: 되돌리기로 바뀐 id, 겹치면 한 줄(이은 줄 우선), 자기 자신은 없앰',async()=>{
   // 앞 시험에서 HL(4)는 지워졌다. 새 id로 다시 저장된 밑줄:
   const fresh=(await pool.query("insert into public.app_news_highlights(workspace_id,source_type,source_id,quote,source_title) values ($1,'news',$2,'다른 밑줄','가짜 기사 2') returning id",[WS_A,id('1',2)])).rows[0].id,f={type:'highlight',ref:fresh};
   const kept=await add(f,note(6),{origin:'ai',dismiss:true}),dup=await add(memo(1),f);
   await pool.query(`insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) values ($1,'highlight',$2,'highlight',$3,'manual')`,[WS_A,HL(4),fresh]);
   await bad(move('highlight',HL(4),HL(9)),'TIE_NOT_FOUND','42501');await bad(move('highlight',HL(4),HL(8)),'TIE_NOT_FOUND','42501');
   await bad(move('highlight',HL(1),fresh),'TIE_MOVE_SOURCE','22023');
   await bad(move('note',NOTE(6),NOTE(1)),'TIE_BAD_INPUT','22023');await bad(move('highlight',fresh,fresh),'TIE_BAD_INPUT','22023');
   assert.deepEqual(await move('highlight',HL(9),fresh),{ok:true,moved:0,merged:0},'남의 id는 없는 것과 같다');
   await bad(move('highlight',HL(4),fresh,other),'TIE_NOT_FOUND','42501');
   // 줄 다섯 + 자기 자신 하나: 노트(거절 기억을 이김) · 메모1(이미 이은 줄 유지) · 조직 기록 · 밑줄3 · 메모3
   assert.deepEqual(await move('highlight',HL(4),fresh),{ok:true,moved:4,merged:3});
   const left=await all();assert.equal(left.filter(r=>r.a_ref===HL(4)||r.b_ref===HL(4)).length,0);
   assert.equal(left.filter(r=>r.id===kept.id).length,0);assert.equal(left.filter(r=>r.id===dup.id).length,1);
   assert.deepEqual((await ties([f])).rows.map(r=>r.other.type).sort(),['highlight','memo','memo','note','org_record']);
   assert.equal((await ties([note(6)])).rows[0].other.state,'live');
   assert.deepEqual(await move('highlight',HL(4),fresh),{ok:true,moved:0,merged:0},'두 번 불러도 그대로');
   // 메모도 같은 길, 거절 기억은 글 사본 없이 옮김.
   await add(memo(3),note(1),{origin:'ai',dismiss:true});
   const m2=(await pool.query("insert into public.app_memos(workspace_id,target_type,target_id,body) values ($1,'telegram',$2,'소식 메모') returning id",[WS_A,TG])).rows[0].id;
   await pool.query('delete from public.app_memos where id=$1',[MEMO(3)]);
   assert.equal((await move('memo',MEMO(3),m2)).moved,2);
   assert.deepEqual((await all()).filter(r=>r.status==='dismissed').map(r=>[r.a_ref,r.a_quote]),[[m2,null]]);
  });
  await t.test('한 기록 500줄, 읽기 1,000줄 상한',async()=>{
   await clear();
   await pool.query(`insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) select $1,'note',$2,'note',gen_random_uuid()::text,'manual' from generate_series(1,500)`,[WS_A,NOTE(1)]);
   await bad(add(note(1),note(2)),'TIE_LIMIT','23514');await bad(add(note(2),note(1)),'TIE_LIMIT','23514');
   await pool.query(`insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) select $1,'note',$2,'note',gen_random_uuid()::text,'manual' from generate_series(1,501)`,[WS_A,NOTE(2)]);
   const r=await ties([note(1),note(2)]);assert.deepEqual([r.rows.length,r.more],[1000,true]);
  });
  await t.test('작업공간이 지워지면 줄도 함께 사라진다',async()=>{
   const ws=id('9',1);await pool.query('insert into public.app_workspaces(id) values ($1)',[ws]);
   await pool.query(`insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) values ($1,'note',$2,'note',$3,'manual')`,[ws,NOTE(1),NOTE(2)]);
   await pool.query('delete from public.app_workspaces where id=$1',[ws]);
   assert.equal((await pool.query('select count(*)::int n from public.app_record_ties where workspace_id=$1',[ws])).rows[0].n,0);
  });
  await t.test('되돌리기: 줄이 있으면 멈춤, 비우면 snapshot 그대로, 다시 적용',async()=>{
   const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/ROLLBACK_BLOCKED: ties exist/);await c.query('rollback');}finally{c.release();}
   await clear();await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const r of (await pool.query(postcheck)).rows)assert.equal(r.value,'아니오',r.item);
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});
