// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #4977 서로 잇기 DB 보강(20261224090000_record_ties_more, 설계 docs/design/note-record-embed.md 4절):
// - 승인형 workflow plan·dry-run·apply 통과, dry-run은 아무것도 남기지 않음, 이미 있던 줄은 그대로(살아 있는 밑줄·메모의 home만 채움).
// - 끝점 reading: 잇기·읽기·휴지통 숨김·영구 삭제 글 사본, 직접 쓴 글 줄은 그 노트와 같은 기록.
// - 끝점 record_link: 업데이트를 조직·사업에 놓은 확정 줄만, 놓인 곳(place), 휴지통·끊기.
// - home: 지워진 밑줄·메모의 답에 달려 있던 기록이 실리고, 그 기록이 휴지통이면 줄이 숨는다. 옮기기는 home도 맞춘다.
// - 권한은 앞 단계 그대로. 되돌리기 = 앞 단계 snapshot 그대로(새 종류 줄이 있으면 멈춤), 다시 적용 가능.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,ORG_A,ORG_B,PROJECT_A,PROJECT_B,MEETING_A} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261224090000',stem=version+'_record_ties_more',base='20261222233000_record_ties';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=(k,n)=>`${k}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const NOTE=n=>id('a',n),HL=n=>id('b',n),MEMO=n=>id('c',n),REC=n=>id('d',n),DOC=n=>id('e',n),READ=n=>id('f',n),LINK=n=>id('7',n),UPD=n=>id('8',n),TG=id('6',1);
const note=n=>({type:'note',ref:NOTE(n)}),hl=n=>({type:'highlight',ref:HL(n)}),memo=n=>({type:'memo',ref:MEMO(n)}),rec=n=>({type:'org_record',ref:REC(n)}),
 reading=n=>({type:'reading',ref:READ(n)}),link=n=>({type:'record_link',ref:LINK(n)}),meeting={type:'meeting',ref:MEETING_A},doc=n=>({type:'document',ref:DOC(n)});

// 끝점 표들: 함수가 읽는 칸만, 운영과 같은 주인 정책 + 휴지통 숨김 정책(restrictive).
const tables=`
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
  select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
 revoke all on function private.app_my_owner_workspaces() from public;
 grant execute on function private.app_my_owner_workspaces() to authenticated,service_role;
 alter table public.app_suborganizations add column deleted_at timestamptz;
 alter table public.app_spaces add column name text, add column deleted_at timestamptz;
 alter table public.app_meetings add column deleted_at timestamptz, add column meeting_at timestamptz default '2026-12-04T01:00:00Z';
 create table public.app_notes(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,kind text not null default 'note',
  title text,raw_text text,deleted_at timestamptz,record_kind text,record_ref uuid,occurred_at timestamptz not null default '2026-12-05T01:00:00Z');
 create table public.app_news_highlights(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  source_type text not null,source_id uuid not null,quote text not null,source_title text);
 create table public.app_memos(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  target_type text not null,target_id uuid not null,target_title text,body text not null);
 create table public.app_suborganization_updates(id uuid primary key,organization_id uuid not null references public.app_suborganizations(id) on delete cascade,
  raw_text text,occurred_at timestamptz default '2026-12-03T01:00:00Z',deleted_at timestamptz);
 create table public.app_documents(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,title text,file_name text,deleted_at timestamptz);
 create table public.app_reading_items(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,url text,title text,site text,
  saved_at timestamptz not null default '2026-12-06T01:00:00Z',note_id uuid references public.app_notes(id) on delete cascade,deleted_at timestamptz);
 create table public.app_feed_items(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,hidden_at timestamptz);
 create table public.app_record_links(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,note_id uuid references public.app_notes(id) on delete cascade,
  organization_id uuid references public.app_suborganizations(id),project_id uuid references public.app_spaces(id),meeting_id uuid,status text not null default 'confirmed',summary text);
 do $$ declare t text; begin
  foreach t in array array['app_notes','app_news_highlights','app_memos','app_suborganization_updates','app_documents','app_reading_items','app_feed_items','app_meetings','app_record_links','app_spaces'] loop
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
 update public.app_spaces set name=case id when '${PROJECT_A}' then '가상 사업' else '다른 사업' end;
 update public.app_meetings set title=case id when '${MEETING_A}' then '4차 준비' else '남의 보고' end;
 insert into public.app_notes(id,workspace_id,kind,title,raw_text,deleted_at,record_kind,record_ref) values
  ('${NOTE(1)}','${WS_A}','note','생각 노트','글',null,null,null),('${NOTE(2)}','${WS_A}','note','잠근 폴더 노트','비밀 글',null,null,null),
  ('${NOTE(3)}','${WS_A}','note','직접 쓴 글','내가 쓴 글',null,null,null),('${NOTE(4)}','${WS_A}','note','조직에 놓은 노트','글',null,null,null),
  ('${NOTE(5)}','${WS_A}','note','4차 준비','글',null,'report','${MEETING_A}'),
  ('${UPD(1)}','${WS_A}','basket',null,E'사진과 함께 쓴 기록\\n둘째 줄',null,null,null),('${UPD(2)}','${WS_A}','basket',null,'사업에 놓은 업데이트',null,null,null),
  ('${UPD(3)}','${WS_A}','basket',null,'확정 전 업데이트',null,null,null),('${NOTE(9)}','${WS_B}','note','남의 노트','글',null,null,null),('${UPD(9)}','${WS_B}','basket',null,'남의 업데이트',null,null,null);
 insert into public.app_reading_items(id,workspace_id,url,title,site,note_id) values
  ('${READ(1)}','${WS_A}','https://example.test/a','걷기 좋은 도시','가상신문',null),('${READ(2)}','${WS_A}',null,null,null,'${NOTE(3)}'),
  ('${READ(3)}','${WS_A}','https://example.test/c',null,'가상잡지',null),('${READ(4)}','${WS_A}','https://example.test/d','지울 글','가상신문',null),
  ('${READ(9)}','${WS_B}','https://example.test/z','남의 글','남의 신문',null);
 insert into public.app_feed_items values ('${TG}','${WS_A}',null);
 insert into public.app_news_highlights(id,workspace_id,source_type,source_id,quote,source_title) values
  ('${HL(1)}','${WS_A}','news','${id('1',1)}','기사 밑줄','가짜 기사'),('${HL(2)}','${WS_A}','note','${NOTE(2)}','잠근 노트 밑줄','잠근 폴더 노트'),
  ('${HL(3)}','${WS_A}','reading','${READ(1)}','저장한 글 밑줄','걷기 좋은 도시'),('${HL(4)}','${WS_A}','reading','${READ(2)}','직접 쓴 글 밑줄','직접 쓴 글'),
  ('${HL(5)}','${WS_A}','news','${id('1',2)}','먼저 지워진 밑줄','가짜 기사 2');
 insert into public.app_memos(id,workspace_id,target_type,target_id,target_title,body) values
  ('${MEMO(1)}','${WS_A}','note','${NOTE(2)}','잠근 폴더 노트','잠근 노트 메모'),('${MEMO(2)}','${WS_A}','record_link','${LINK(1)}','기록','연결 기록 메모'),
  ('${MEMO(3)}','${WS_A}','telegram','${TG}',null,'소식 메모');
 insert into public.app_suborganization_updates(id,organization_id,raw_text) values ('${REC(1)}','${ORG_A}','간담회 기록'),('${REC(9)}','${ORG_B}','남의 기록');
 insert into public.app_documents values ('${DOC(1)}','${WS_A}','초안','초안.hwp',null);
 insert into public.app_record_links(id,workspace_id,note_id,organization_id,project_id,status,summary) values
  ('${LINK(1)}','${WS_A}','${UPD(1)}','${ORG_A}',null,'confirmed',null),('${LINK(2)}','${WS_A}','${UPD(2)}',null,'${PROJECT_A}','confirmed','요약 한 줄'),
  ('${LINK(3)}','${WS_A}','${UPD(3)}','${ORG_A}',null,'suggested',null),('${LINK(4)}','${WS_A}','${NOTE(4)}','${ORG_A}',null,'confirmed',null),
  ('${LINK(5)}','${WS_A}','${NOTE(1)}',null,null,'confirmed',null),('${LINK(9)}','${WS_B}','${UPD(9)}','${ORG_B}',null,'confirmed',null);`;

test('record ties more db: plan, dry-run, apply, existing rows, reading, record_link, home of gone marks, move, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'record-ties-more-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  // 운영과 같은 함수 기본 권한(새 public 함수에 API 역할 실행권이 딸려 옴)에서도 회수되는지 본다.
  await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role; alter default privileges in schema private grant execute on functions to anon,authenticated,service_role;');
  await pool.query(tables);await pool.query(rows);
  const [precheck,postcheck,snapshot,rollbackSQL,migration,baseSQL,baseSnapshot]=await Promise.all([...['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')),
   read('supabase/migrations/'+stem+'.sql'),read('supabase/migrations/'+base+'.sql'),read('docs/'+base+'.snapshot.sql')]);
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const me=fn=>as('authenticated',OWNER,fn),other=fn=>as('authenticated',STRANGER,fn);
  const call=(who,sql,args)=>who(c=>c.query('select '+sql+' r',args)).then(r=>r.rows[0].r);
  const add=(a,b,{origin='manual',dismiss=false,who=me}={})=>call(who,'public.app_tie_add($1::jsonb,$2::jsonb,$3,$4)',[JSON.stringify(a),JSON.stringify(b),origin,dismiss]);
  const ties=(refs,who=me)=>call(who,'public.app_ties_read($1::jsonb)',[JSON.stringify(refs)]);
  const move=(type,from,to,who=me)=>call(who,'public.app_tie_move($1,$2,$3)',[type,from,to]);
  const all=async()=>(await pool.query('select * from public.app_record_ties order by created_at,id')).rows;
  const clear=()=>pool.query('delete from public.app_record_ties');
  const bad=(p,message,code)=>assert.rejects(p,e=>{assert.equal(e.message,message);if(code)assert.equal(e.code,code);return true;});

  // 앞 단계(20261222233000)를 그대로 적용하고, 보강 전에 줄 몇 개를 이어 둔다(이미 있는 줄에 미치는 영향 시험).
  await pool.query(baseSQL);
  const oldA=await add(hl(1),note(1),{origin:'continue'}),oldB=await add(note(1),memo(1)),oldC=await add(hl(5),note(1)),oldD=await add(note(1),note(2),{origin:'ai',dismiss:true});
  await pool.query('delete from public.app_news_highlights where id=$1',[HL(5)]); // 보강 전에 이미 지워진 밑줄
  const before=(await pool.query(snapshot)).rows,baseBefore=(await pool.query(baseSnapshot)).rows,rowsBefore=await all();

  await t.test('plan: expanded rules, three definer functions, backs up the ties table',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer.sort(),['public.app_tie_add','public.app_tie_move','public.app_ties_read']);
   assert.deepEqual(plan.targets,['app_record_ties']);
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/\brtw_|\bto\s+(anon|public|service_role)\b/i);
  });
  await t.test('precheck yes; dry-run leaves nothing; apply passes; second apply refused',async()=>{
   for(const r of (await pool.query(precheck)).rows)if(!['recent migrations','tie rows','tie rows with highlight or memo end'].includes(r.item))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await all(),rowsBefore);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)if(r.item==='tie rows')assert.equal(r.value,String(rowsBefore.length));else if(r.item==='live highlight or memo ends without home')assert.equal(r.value,'0');else assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('이미 있던 줄: 그대로이고, 살아 있는 밑줄·메모의 home만 채워졌다',async()=>{
   const now=await all();assert.equal(now.length,rowsBefore.length);
   const strip=r=>{const {a_home_type,a_home_ref,b_home_type,b_home_ref,...rest}=r;return rest;};
   assert.deepEqual(now.map(strip),rowsBefore);
   const by=k=>now.find(r=>r.id===k.id);
   assert.deepEqual([by(oldA).a_home_type,by(oldA).a_home_ref,by(oldA).b_home_ref],['news',id('1',1),null]);
   assert.deepEqual([by(oldB).b_home_type,by(oldB).b_home_ref,by(oldB).a_home_ref],['note',NOTE(2),null]);
   assert.deepEqual([by(oldC).a_home_type,by(oldC).a_home_ref],[null,null],'보강 전에 이미 지워진 밑줄은 모름으로 남는다');
   assert.deepEqual([by(oldD).a_home_ref,by(oldD).b_home_ref,by(oldD).status],[null,null,'dismissed']);
   const gone=(await ties([note(1)])).rows.find(r=>r.other.ref===HL(5)).other;assert.deepEqual([gone.state,gone.quote,gone.home_type??null],['gone','먼저 지워진 밑줄',null]);
  });
  await t.test('저장한 글: 잇기·양쪽 읽기·제목(없으면 사이트)·휴지통 숨김·영구 삭제 글 사본',async()=>{
   await clear();
   const a=await add(reading(1),note(1));assert.equal(a.result,'added');
   const [row]=await all();assert.deepEqual([row.a_type,row.a_ref,row.a_title,row.b_title,row.a_home_ref],['reading',READ(1),'걷기 좋은 도시','생각 노트',null]);
   const fromNote=(await ties([note(1)])).rows[0].other;assert.deepEqual([fromNote.type,fromNote.ref,fromNote.state,fromNote.title,fromNote.at!=null],['reading',READ(1),'live','걷기 좋은 도시',true]);
   assert.equal((await ties([reading(1)])).rows[0].other.title,'생각 노트');
   await add(reading(3),reading(1));assert.equal((await ties([reading(1)])).rows.find(r=>r.other.ref===READ(3)).other.title,'가상잡지','제목이 없으면 사이트 이름');
   await add(reading(4),rec(1));await add(reading(1),doc(1));await add(reading(1),meeting);
   await pool.query('update public.app_reading_items set deleted_at=now() where id=$1',[READ(4)]);
   assert.equal((await ties([rec(1)])).rows.length,0,'휴지통에 든 저장한 글은 숨는다');
   await bad(add(reading(4),note(1)),'TIE_NOT_FOUND','42501');
   await pool.query('update public.app_reading_items set deleted_at=null where id=$1',[READ(4)]);assert.equal((await ties([rec(1)])).rows.length,1);
   await pool.query('delete from public.app_reading_items where id=$1',[READ(4)]);
   const g=(await ties([rec(1)])).rows[0].other;assert.deepEqual([g.state,g.title],['gone','지울 글']);
   await bad(add(reading(9),note(1)),'TIE_NOT_FOUND','42501');await bad(add(reading(1),note(9)),'TIE_NOT_FOUND','42501');
   await bad(add(reading(1),reading(1)),'TIE_SAME_RECORD','22023');
   assert.equal((await ties([reading(1)],other)).rows.length,0);
   // 저장한 글에 그은 밑줄과 그 글은 이을 수 없다(이미 그 표가 안다).
   await bad(add(hl(3),reading(1)),'TIE_SAME_RECORD','22023');
  });
  await t.test('직접 쓴 글의 저장한 글 줄은 그 노트와 같은 기록',async()=>{
   await clear();
   const a=await add(reading(2),rec(1));
   const [row]=await all();assert.deepEqual([row.a_type,row.a_ref],['note',NOTE(3)],'노트로 바꿔 저장');
   assert.deepEqual((await ties([reading(2)])).rows.map(r=>[r.for.type,r.for.ref,r.other.type]),[['reading',READ(2),'org_record']],'줄로 물어도 답한다');
   assert.equal((await ties([note(3)])).rows[0].id,a.id);
   assert.equal((await ties([rec(1)])).rows[0].other.type,'note');
   assert.equal((await add({type:'note',ref:NOTE(3)},rec(1))).result,'kept','노트로 다시 이어도 한 줄');
   await bad(add(reading(2),{type:'note',ref:NOTE(3)}),'TIE_SAME_RECORD','22023');
   await bad(add(reading(2),meeting),'USE_RECORD_LINKS','22023');await bad(add(doc(1),reading(2)),'USE_RECORD_LINKS','22023');
   await bad(add(hl(4),{type:'note',ref:NOTE(3)}),'TIE_SAME_RECORD','22023');
  });
  await t.test('연결 기록(record_link): 업데이트를 조직·사업에 놓은 확정 줄만',async()=>{
   await clear();
   const a=await add(link(1),note(1));assert.equal(a.result,'added');
   const [row]=await all();assert.deepEqual([row.a_type,row.a_ref,row.a_title],['record_link',LINK(1),'가상지부 · 사진과 함께 쓴 기록 둘째 줄']);
   const seen=(await ties([note(1)])).rows[0].other;assert.deepEqual([seen.type,seen.state,seen.place,seen.title,seen.at!=null],['record_link','live','organization','가상지부 · 사진과 함께 쓴 기록 둘째 줄',true]);
   await add(link(2),link(1));const biz=(await ties([link(1)])).rows.find(r=>r.other.ref===LINK(2)).other;assert.deepEqual([biz.place,biz.title],['project','가상 사업 · 요약 한 줄']);
   await add(link(1),rec(1));await add(link(1),meeting);await add(link(1),reading(1));await add(hl(1),link(2));
   for(const n of [3,4,5,9])await bad(add(link(n),note(1)),'TIE_NOT_FOUND','42501'); // 확정 전 · 노트를 놓은 줄 · 놓인 곳 없음 · 남의 줄
   await bad(add(memo(2),link(1)),'TIE_SAME_RECORD','22023');
   assert.equal((await ties([link(1)],other)).rows.length,0);
   // 업데이트나 놓인 조직이 휴지통이면 숨고, 되살리면 보인다. 줄을 끊으면(영구) 글 사본.
   await pool.query('update public.app_notes set deleted_at=now() where id=$1',[UPD(1)]);assert.equal((await ties([note(1)])).rows.length,0);
   await pool.query('update public.app_notes set deleted_at=null where id=$1',[UPD(1)]);
   await pool.query('update public.app_suborganizations set deleted_at=now() where id=$1',[ORG_A]);assert.equal((await ties([note(1)])).rows.length,0);
   await pool.query('update public.app_suborganizations set deleted_at=null where id=$1',[ORG_A]);assert.equal((await ties([note(1)])).rows.length,1);
   await pool.query('delete from public.app_memos where id=$1',[MEMO(2)]);await pool.query('delete from public.app_record_links where id=$1',[LINK(1)]);
   const g=(await ties([note(1)])).rows[0].other;assert.deepEqual([g.state,g.title],['gone','가상지부 · 사진과 함께 쓴 기록 둘째 줄']);
  });
  await t.test('지워진 밑줄·메모: 달려 있던 기록(home)이 답에 실리고, 그 기록이 휴지통이면 줄이 숨는다',async()=>{
   await clear();
   await add(hl(2),note(1),{origin:'continue'});await add(memo(1),note(1));await add(hl(3),rec(1));
   const live=(await ties([note(1)])).rows.map(r=>[r.other.type,r.other.state,r.other.home_type,r.other.home_ref]);
   assert.deepEqual(live,[['highlight','live','note',NOTE(2)],['memo','live','note',NOTE(2)]]);
   assert.deepEqual((await all()).map(r=>[r.a_home_type,r.a_home_ref]),[['note',NOTE(2)],['note',NOTE(2)],['reading',READ(1)]]);
   await pool.query('delete from public.app_news_highlights where id = any($1)',[[HL(2),HL(3)]]);await pool.query('delete from public.app_memos where id=$1',[MEMO(1)]);
   const gone=(await ties([note(1)])).rows.map(r=>[r.other.type,r.other.state,r.other.quote,r.other.home_type,r.other.home_ref]);
   assert.deepEqual(gone,[['highlight','gone','잠근 노트 밑줄','note',NOTE(2)],['memo','gone','잠근 노트 메모','note',NOTE(2)]],'화면이 잠금 판정에 쓸 home이 남는다');
   await pool.query('update public.app_notes set deleted_at=now() where id=$1',[NOTE(2)]);
   assert.equal((await ties([note(1)])).rows.length,0,'달려 있던 노트가 휴지통이면 회색 줄도 숨는다');
   await pool.query('update public.app_notes set deleted_at=null where id=$1',[NOTE(2)]);assert.equal((await ties([note(1)])).rows.length,2);
   await pool.query('update public.app_reading_items set deleted_at=now() where id=$1',[READ(1)]);assert.equal((await ties([rec(1)])).rows.length,0);
   await pool.query('update public.app_reading_items set deleted_at=null where id=$1',[READ(1)]);
   const r=(await ties([rec(1)])).rows[0].other;assert.deepEqual([r.state,r.home_type,r.home_ref],['gone','reading',READ(1)]);
   await pool.query('delete from public.app_notes where id=$1',[NOTE(2)]); // 달려 있던 노트까지 영구 삭제: 줄은 남고 home도 남는다(화면이 '모름'으로 가린다)
   assert.deepEqual((await ties([note(1)])).rows.map(r=>[r.other.state,r.other.home_ref]),[['gone',NOTE(2)],['gone',NOTE(2)]]);
  });
  await t.test('옮기기: 새 밑줄의 home으로 맞춘다',async()=>{
   await clear();
   await add(hl(1),note(1));await add(hl(1),rec(1),{origin:'ai',dismiss:true});
   await pool.query('delete from public.app_news_highlights where id=$1',[HL(1)]);
   const fresh=(await pool.query("insert into public.app_news_highlights(workspace_id,source_type,source_id,quote,source_title) values ($1,'reading',$2,'기사 밑줄','걷기 좋은 도시') returning id",[WS_A,READ(1)])).rows[0].id;
   assert.deepEqual(await move('highlight',HL(1),fresh),{ok:true,moved:2,merged:0});
   assert.deepEqual((await all()).map(r=>[r.status,r.a_ref,r.a_home_type,r.a_home_ref]).sort(),[['confirmed',fresh,'reading',READ(1)],['dismissed',fresh,null,null]]);
  });
  await t.test('모양·권한: 새 종류도 uuid만, 남은 0줄, 비로그인·service_role은 못 부르고, 주인도 직접 못 쓴다',async()=>{
   await clear();
   await bad(add({type:'reading',ref:'x'},note(1)),'TIE_BAD_INPUT','22023');await bad(add({type:'record_link',ref:'1'},note(1)),'TIE_BAD_INPUT','22023');
   await bad(add({type:'organization',ref:ORG_A},reading(1)),'TIE_BAD_INPUT','22023');
   await bad(ties([{type:'reading',ref:'x'}]),'TIE_BAD_INPUT','22023');
   await add(reading(1),note(1));
   assert.equal((await ties([reading(1)],other)).rows.length,0);
   for(const role of ['anon','service_role'])await assert.rejects(as(role,null,c=>c.query('select public.app_ties_read($1::jsonb)',[JSON.stringify([reading(1)])])),{code:'42501'});
   await assert.rejects(me(c=>c.query(`update public.app_record_ties set a_home_type='note'`)),{code:'42501'});
   await assert.rejects(me(c=>c.query(`insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) values ($1,'reading',$2,'note',$3,'manual')`,[WS_A,READ(3),NOTE(1)])),{code:'42501'});
   assert.equal((await me(c=>c.query('select a_home_type from public.app_record_ties'))).rows.length,1,'주인은 새 칸도 읽는다');
   await assert.rejects(me(c=>c.query(`select private.app_tie_end(array['${WS_B}']::uuid[],'reading','${READ(9)}')`)),{code:'42501'});
   await assert.rejects(pool.query(`insert into public.app_record_ties(workspace_id,a_type,a_ref,a_home_type,a_home_ref,b_type,b_ref,origin) values ($1,'note',$2,'note',$3,'note',$4,'manual')`,[WS_A,NOTE(1),NOTE(3),NOTE(4)]),{code:'23514'},'home은 밑줄·메모 끝점에만');
  });
  await t.test('되돌리기: 새 종류 줄이 있으면 멈춤, 없으면 앞 단계 모양 그대로, 다시 적용',async()=>{
   const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/ROLLBACK_BLOCKED: ties of the new kinds exist/);await c.query('rollback');}finally{c.release();}
   await clear();await add(hl(4),rec(1));await add(note(1),rec(1));
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before,'칸·검사·함수 본문이 보강 전과 같다');
   assert.deepEqual((await pool.query(baseSnapshot)).rows,baseBefore);
   assert.equal((await all()).length,2,'이은 줄은 남는다');
   await bad(add(reading(1),note(1)),'TIE_BAD_INPUT','22023');
   assert.equal((await ties([rec(1)])).rows.length,2);
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);
   assert.deepEqual((await all()).map(r=>r.a_home_type).sort(),[null,'reading'],'다시 적용하면 home을 다시 채운다');
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});
