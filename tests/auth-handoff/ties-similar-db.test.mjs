// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #4325 비슷한 기록 찾기(20261229060000_ties_similar, 설계 docs/design/highlight-note-link.md 16절):
// - 승인형 workflow plan·dry-run·apply 통과, dry-run은 아무것도 남기지 않음, 되돌리기 = 앞 snapshot 그대로, 다시 적용 가능.
// - 겹치는 것만·많이 겹치는 것 먼저, 제목과 겹친 낱말만(본문 없음), 6개까지.
// - 안 나오는 것: 자기 자신·휴지통·남의 것·이은 것·거절한 것·잠근 폴더(하위·옛 이름)·생활 폴더·'잊지 말기'·거울 노트·직접 쓴 글 줄.
// - 권한: 운영자 기능이 없으면 거절, 남의 기록은 '없음', anon·service_role 실행 없음, 아무 표도 쓰지 않음.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,ORG_A,ORG_B,MEETING_A,MEETING_B} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
import {words} from '../../app/note-related-model.mjs';
const version='20261229060000',stem=version+'_ties_similar',HIDDEN='20261211091000_note_related_hidden';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=(k,n)=>`${k}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const NOTE=n=>id('a',n),REC=n=>id('d',n),DOC=n=>id('e',n),READ=n=>id('f',n),FOLD=n=>id('9',n);

const tables=`
 create role supabase_read_only_user login bypassrls;grant pg_read_all_data to supabase_read_only_user;grant authenticated to postgres;
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
  select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
 revoke all on function private.app_my_owner_workspaces() from public;grant execute on function private.app_my_owner_workspaces() to authenticated;
 create function private.app_is_owner_organization(p uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.app_suborganizations o where o.id=p and private.app_is_workspace_owner(o.workspace_id)) $$;
 revoke all on function private.app_is_owner_organization(uuid) from public;grant execute on function private.app_is_owner_organization(uuid) to authenticated;
 create table public.app_operator_features(user_id uuid,feature text);revoke all on public.app_operator_features from anon,authenticated,service_role;
 create function public.app_my_features() returns text[] language sql stable security definer set search_path='' as $$
  select coalesce(array_agg(f.feature),'{}') from public.app_operator_features f where f.user_id=(select auth.uid()) $$;
 revoke all on function public.app_my_features() from public,anon,service_role;grant execute on function public.app_my_features() to authenticated;
 alter table public.app_suborganizations add column deleted_at timestamptz;
 alter table public.app_meetings add column series_name text,add column meeting_at timestamptz,add column transcript_text text,add column notes text,add column next_plan text,add column deleted_at timestamptz;
 create table public.app_note_folders(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,parent_id uuid,name text not null,table_view jsonb);
 create table public.app_note_folder_locks(user_id uuid,folder_id uuid);
 create function private.app_mcp_note_locks() returns jsonb language sql stable security definer set search_path='' as $$
  with recursive locked as (select f.id,f.workspace_id from public.app_note_folder_locks l join public.app_note_folders f on f.id=l.folder_id where l.user_id=(select auth.uid()) and private.app_is_workspace_owner(f.workspace_id)),
  covered as (select * from locked union select c.id,c.workspace_id from public.app_note_folders c join covered p on c.parent_id=p.id and c.workspace_id=p.workspace_id)
  select jsonb_build_object('covered',coalesce((select jsonb_agg(id) from covered),'[]'),'top_names',coalesce((select jsonb_agg(distinct f.name) from covered c join public.app_note_folders f on f.id=c.id where f.parent_id is null),'[]')) $$;
 revoke all on function private.app_mcp_note_locks() from public;grant execute on function private.app_mcp_note_locks() to authenticated;
 create table public.app_notes(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,kind text not null default 'note',title text,raw_text text,
  metadata jsonb not null default '{}',updated_at timestamptz not null default '2026-12-11T00:00:00Z',deleted_at timestamptz,record_kind text,record_ref uuid);
 create table public.app_suborganization_updates(id uuid primary key,organization_id uuid not null references public.app_suborganizations(id) on delete cascade,raw_text text,detail_text text,one_line text,
  occurred_at timestamptz default '2026-12-03T01:00:00Z',deleted_at timestamptz);
 create table public.app_documents(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,title text,file_name text,description text,extracted_text text,
  extraction_status text,created_at timestamptz not null default '2026-12-02T00:00:00Z',deleted_at timestamptz);
 create table public.app_reading_items(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,url text,title text,site text,body text,
  saved_at timestamptz not null default '2026-12-06T01:00:00Z',note_id uuid references public.app_notes(id) on delete cascade,deleted_at timestamptz);
 create table public.app_record_links(id uuid primary key default gen_random_uuid(),workspace_id uuid not null,note_id uuid,meeting_id uuid,document_id uuid,status text not null default 'confirmed');
 create table public.app_record_ties(id uuid primary key default gen_random_uuid(),workspace_id uuid not null,a_type text,a_ref text,b_type text,b_ref text,status text not null default 'confirmed');
 do $$ declare t text; begin
  foreach t in array array['app_notes','app_documents','app_reading_items','app_meetings','app_note_folders','app_record_links','app_record_ties'] loop
   execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from anon,service_role',t);
   execute format('create policy own on public.%I for all to authenticated using (private.app_is_workspace_owner(workspace_id))',t);
  end loop;
  alter table public.app_suborganization_updates enable row level security;
  revoke all on public.app_suborganization_updates from anon,service_role;
  create policy own on public.app_suborganization_updates for all to authenticated using (private.app_is_owner_organization(organization_id));
  foreach t in array array['app_notes','app_documents','app_reading_items','app_meetings','app_suborganization_updates'] loop
   execute format('create policy hid on public.%I as restrictive for all to public using (deleted_at is null) with check (deleted_at is null)',t);
  end loop;
 end $$;
 insert into supabase_migrations.schema_migrations(version,name) values ('20261223183000','record_ties_more');`;
// 묻는 노트 1: '도서관 야간 개방 의견'. 같은 낱말이 든 기록들과 전혀 다른 기록들.
const T='도서관 야간 개방',X='도서관은 야간 개방을 늘리자는 의견이 많았다';
const rows=`
 insert into public.app_operator_features values ('${OWNER}','full_app');
 update public.app_suborganizations set name=case id when '${ORG_A}' then '가상지부' else '남의지부' end;
 update public.app_meetings set title=case id when '${MEETING_A}' then '도서관 야간 개방 회의' else '도서관 야간 개방 남의 회의' end,transcript_text='${X}';
 insert into public.app_note_folders values ('${FOLD(1)}','${WS_A}',null,'잠근 폴더',null),('${FOLD(2)}','${WS_A}','${FOLD(1)}','잠근 하위',null),('${FOLD(3)}','${WS_A}',null,'옷장','{"life":"wardrobe"}'),('${FOLD(4)}','${WS_A}','${FOLD(3)}','겨울',null),('${FOLD(5)}','${WS_A}',null,'보통',null);
 insert into public.app_note_folder_locks values ('${OWNER}','${FOLD(1)}');
 insert into public.app_notes(id,workspace_id,title,raw_text) values ('${NOTE(1)}','${WS_A}','도서관 야간 개방 의견','https://example.test/library 도서관에서 야간에 개방하자. 비밀본문표시'),
  ('${NOTE(2)}','${WS_A}','야간 개방 다시 생각',E'도서관 이야기 본문표시둘'),('${NOTE(3)}','${WS_A}','김장 재료','배추와 무'),('${NOTE(4)}','${WS_A}',null,E'도서관 야간 줄 제목\\n둘째 줄'),
  ('${NOTE(9)}','${WS_B}','${T} 남의 노트','${X}');
 insert into public.app_notes(id,workspace_id,title,raw_text,metadata) values ('${NOTE(10)}','${WS_A}','${T} 잠긴 하위','${X}','{"folder_id":"${FOLD(2)}"}'),('${NOTE(11)}','${WS_A}','${T} 잠긴 옛 이름','${X}','{"folder":" 잠근 폴더 "}'),
  ('${NOTE(12)}','${WS_A}','${T} 옷','${X}','{"folder_id":"${FOLD(4)}"}'),('${NOTE(13)}','${WS_A}','${T} 잊지 말기','${X}','{"family_list":true}'),('${NOTE(14)}','${WS_A}','야간 도서관 보통 폴더','${X}','{"folder_id":"${FOLD(5)}"}');
 insert into public.app_notes(id,workspace_id,title,raw_text,record_kind,record_ref) values ('${NOTE(15)}','${WS_A}','도서관 야간 개방 회의','${X}','report','${MEETING_A}'),('${NOTE(16)}','${WS_A}','도서관 야간 가상지부','${X}','org','${ORG_A}');
 insert into public.app_notes(id,workspace_id,title,raw_text,deleted_at) values ('${NOTE(17)}','${WS_A}','${T} 휴지통','${X}',now());
 insert into public.app_notes(id,workspace_id,kind,title,raw_text) values ('${NOTE(18)}','${WS_A}','diary','${T} 하루','${X}');
 insert into public.app_suborganization_updates(id,organization_id,raw_text,one_line,deleted_at) values ('${REC(1)}','${ORG_A}','${X}','야간 개방 요구',null),('${REC(2)}','${ORG_A}','${X} 휴지통',null,now()),('${REC(9)}','${ORG_B}','${X}',null,null);
 insert into public.app_documents(id,workspace_id,title,file_name,extracted_text,extraction_status,deleted_at) values ('${DOC(1)}','${WS_A}',null,'도서관 야간 계획.hwp',null,null,null),('${DOC(2)}','${WS_A}','초안','a.hwp','${X}','failed',null),('${DOC(3)}','${WS_A}','${T}','b.hwp',null,null,now());
 insert into public.app_reading_items(id,workspace_id,url,title,site,body,note_id) values ('${READ(1)}','${WS_A}','https://example.test/r','밤의 도서관','가상신문','야간 개방을 다룬 글',null),('${READ(2)}','${WS_A}',null,'${T} 직접 쓴 글',null,null,'${NOTE(14)}');`;

test('ties similar db: plan, dry-run, apply, who is found and who never is, permissions, rollback',{timeout:240000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'ties-similar-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;');
  await pool.query(tables);await pool.query(rows);await pool.query(await read('supabase/migrations/'+HIDDEN+'.sql'));
  // 운영의 지금 정책: 20261220070100(rls_owner_once_rest)이 읽기 조건만 한 번 묻기로 바꿨다. 그 전 모양이면 멈춘다.
  assert.equal((await runMigrationPlan(prepareMigration({mode:'dry-run',version,runId:'9',root}),async(sql,o={})=>{const c=await pool.connect();try{if(o.readOnly)await c.query('begin read only');const r=await c.query(sql);if(o.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}},{saveSnapshot:async()=>{}})).ok,false);
  await pool.query('alter policy note_related_hidden_owner_all on public.app_note_related_hidden using (workspace_id = any (array(select private.app_my_owner_workspaces())))');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,sql,args=[]){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await c.query(sql,args);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const ask=(type,ref,who=OWNER)=>as('authenticated',who,'select public.app_ties_similar($1,$2) r',[type,ref]).then(r=>r[0].r.rows);
  const keys=list=>list.map(x=>x.type+':'+x.ref),bad=(p,message,code)=>assert.rejects(p,e=>{assert.equal(e.message,message);assert.equal(e.code,code);return true;});
  const allYes=(list,skip)=>{for(const r of list)if(!skip.includes(r.item))assert.equal(r.value,'예',r.item);};

  allYes((await pool.query(precheck)).rows,['recent migrations','hidden rows','full_app rows']);
  const before=(await pool.query(snapshot)).rows;
  assert.equal((await run('dry-run','1')).ok,true);assert.deepEqual((await pool.query(snapshot)).rows,before,'dry-run은 아무것도 남기지 않는다');
  assert.equal((await run('apply','2')).ok,true);allYes((await pool.query(postcheck)).rows,['hidden rows']);

  // 겹치는 것만. 안 나와야 할 것은 하나도 없다.
  const got=await ask('note',NOTE(1)),want=['note:'+NOTE(2),'note:'+NOTE(4),'note:'+NOTE(14),'org_record:'+REC(1),'meeting:'+MEETING_A,'document:'+DOC(1),'reading:'+READ(1)];
  assert.equal(got.length,6,'여섯 개까지');for(const k of keys(got))assert.ok(want.includes(k),'나오면 안 되는 것: '+k);
  assert.equal(got[0].ref,MEETING_A,'가장 많이 겹치는 것이 먼저');
  for(const r of got){assert.deepEqual(Object.keys(r).sort(),['ref','title','type','why']);assert.ok(r.why.length>=1&&r.why.length<=2);}
  assert.ok(!JSON.stringify(got).includes('본문표시'),'본문은 나가지 않는다');
  // 앞의 것을 이으면 빠지고 다음 것이 올라온다(기존 연결 표·새 연결 표·거절·관련 ✕, 양쪽 방향).
  await pool.query(`insert into public.app_record_links(workspace_id,note_id,meeting_id) values ('${WS_A}','${NOTE(1)}','${MEETING_A}');
   insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,status) values ('${WS_A}','org_record','${REC(1)}','note','${NOTE(1)}','confirmed'),('${WS_A}','note','${NOTE(1)}','reading','${READ(1)}','dismissed');`);
  await as('authenticated',OWNER,`insert into public.app_note_related_hidden(workspace_id,note_id,target_kind,target_id) values ('${WS_A}','${NOTE(2)}','note','${NOTE(1)}')`);
  const next=await ask('note',NOTE(1));
  assert.deepEqual(keys(next).sort(),['document:'+DOC(1),'note:'+NOTE(4),'note:'+NOTE(14)].sort());
  assert.equal(next.find(r=>r.ref===NOTE(4)).title,'도서관 야간 줄 제목','제목 없는 노트는 첫 줄');
  assert.equal(next.find(r=>r.ref===DOC(1)).title,'도서관 야간 계획.hwp');
  await pool.query('delete from public.app_record_links;delete from public.app_record_ties;delete from public.app_note_related_hidden;');

  // 다른 종류에서 묻기. 거울 노트로 물으면 그 사업 보고, 직접 쓴 글 줄로 물으면 그 노트.
  const fromMeeting=await ask('meeting',MEETING_A);assert.ok(keys(fromMeeting).includes('note:'+NOTE(1)));assert.ok(!keys(fromMeeting).includes('meeting:'+MEETING_A));
  assert.deepEqual(await ask('note',NOTE(15)),fromMeeting);
  assert.deepEqual(await ask('reading',READ(2)),await ask('note',NOTE(14)));
  assert.equal((await ask('meeting',MEETING_A)).some(r=>r.ref===NOTE(15)),false);
  assert.ok((await ask('org_record',REC(1))).length>0);assert.ok((await ask('document',DOC(1))).length>0);assert.ok((await ask('reading',READ(1))).length>0);
  assert.ok(!keys(await ask('note',NOTE(16))).includes('org_record:'+REC(1)),'조직 노트에 이미 있는 기록은 답하지 않는다');
  assert.equal((await ask('org_record',REC(1))).length>0,true);
  assert.deepEqual(await ask('note',NOTE(3)),[],'겹치는 것이 없으면 빈 답');
  assert.equal((await ask('note',NOTE(10))).some(r=>[NOTE(11),NOTE(12),NOTE(13),NOTE(17),NOTE(18),NOTE(9)].includes(r.ref)),false);

  // 흔한 낱말: 스무 개 넘는 기록의 절반보다 많이 나오면 세지 않는다.
  await pool.query(`insert into public.app_notes(id,workspace_id,title,raw_text) select ('b0000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'${WS_A}','공통낱말 흔한표현 '||g,'글' from generate_series(1,60) g`);
  assert.deepEqual(await ask('note',id('b',1)),[]);
  assert.deepEqual(keys(await ask('note',NOTE(1))).sort(),keys(got).sort(),'다른 노트가 늘어도 찾는 것은 그대로');

  // 낱말 자르기는 화면(note-related-model.mjs words())과 같다: 답의 까닭은 모두 화면이 뽑는 낱말이다.
  const mine=new Set(words('도서관 야간 개방 의견 도서관에서 야간에 개방하자'));
  for(const r of got)for(const w of r.why)assert.ok(mine.has(w),'화면과 다른 낱말: '+w);

  // 권한.
  await bad(ask('note',NOTE(1),STRANGER),'TIE_NOT_ALLOWED','42501');
  await pool.query(`insert into public.app_operator_features values ('${STRANGER}','full_app')`);
  await bad(ask('note',NOTE(1),STRANGER),'TIE_NOT_FOUND','42501');
  for(const r of await ask('note',NOTE(9),STRANGER))assert.ok([MEETING_B,REC(9)].includes(r.ref),'남의 작업공간 기록: '+r.ref);
  await bad(ask('note',NOTE(9)),'TIE_NOT_FOUND','42501');await bad(ask('note',NOTE(17)),'TIE_NOT_FOUND','42501');await bad(ask('note',NOTE(18)),'TIE_NOT_FOUND','42501');
  await bad(ask('event',NOTE(1)),'TIE_BAD_INPUT','22023');await bad(ask('note',"x' or 1=1"),'TIE_BAD_INPUT','22023');await bad(ask('note',null),'TIE_BAD_INPUT','22023');
  for(const role of ['anon','service_role'])await assert.rejects(as(role,OWNER,'select public.app_ties_similar($1,$2)',['note',NOTE(1)]),/permission denied/);

  // 거절 자리: 노트 ↔ 사업 보고. 같은 작업공간의 보고만, 남은 규칙 그대로.
  const hide=(ws,note,kind,target,who=OWNER)=>as('authenticated',who,'insert into public.app_note_related_hidden(workspace_id,note_id,target_kind,target_id) values ($1,$2,$3,$4)',[ws,note,kind,target]);
  await hide(WS_A,NOTE(1),'meeting',MEETING_A);
  assert.ok(!keys(await ask('note',NOTE(1))).includes('meeting:'+MEETING_A));assert.ok(!keys(await ask('meeting',MEETING_A)).includes('note:'+NOTE(1)),'거꾸로도 빠진다');
  await assert.rejects(hide(WS_A,NOTE(1),'meeting',MEETING_B),/row-level security/);await assert.rejects(hide(WS_A,NOTE(1),'meeting',MEETING_A,STRANGER),/row-level security/);
  await assert.rejects(hide(WS_A,NOTE(1),'event',MEETING_A));

  // 되돌리기.
  await assert.rejects(pool.query(rollbackSQL),/meeting rows exist/);await pool.query('rollback');
  await pool.query('delete from public.app_note_related_hidden');await pool.query(rollbackSQL);
  assert.deepEqual((await pool.query(snapshot)).rows,before);
  assert.equal((await run('apply','3')).ok,true);allYes((await pool.query(postcheck)).rows,['hidden rows']);
 }finally{if(pool)await closePool(pool);await cluster.stop();}
});
