// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up ids and names).
// 요청 #4954 11 자료실 드라이브 자동 등록: 본 파일만 묻기(20261227020000_library_auto_asks).
// 방법: 진짜 PostgreSQL의 두 함수 답을 가짜(tests/helpers/auto-asks-fake.mjs)와 여러 지어낸 판에서 견준다.
//   가짜 표 시험(tests/security/library-files-drive-auto.test.mjs)이 그 가짜로 '새 길 = 옛 길(전부 읽기)'을 모든 판에서 보이므로, 둘을 이으면 진짜 함수로도 같다.
//  - 지금 파일·옛 파일 기록·노트 첨부·휴지통 자료·휴지통 노트는 '아는 것', 남의 작업공간 것은 모른다. 내 토큰 쪽은 휴지통 자료를 못 본다(RLS).
//  - 권한: known은 service_role만, spots는 주인(authenticated)만. 빈 답이 아니라 오류로 멈춘다.
//  - 바이트: 새 파일 0개·모두 제자리면 두 답을 합쳐 1KB 아래(자료가 든 폴더 id 목록 40개 약 1.6KB는 따로 — 합쳐 2KB 아래).
//  - 적용 → 두 번째 적용 거절 → 되돌리기(함수 없음) → 다시 적용.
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
import {fakeKnown,fakeSpots} from '../helpers/auto-asks-fake.mjs';
const version='20261227020000',name='library_auto_asks',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CHAIN=['20260921231000_fix_project_delete_workstream_unlink','20261021053502_prj_depth_guard','20261022120000_library_folders','20261024193000_trash_projects_db','20261025100000_trash_org_report_db','20261025180000_trash_library_folder_db',
  '20260927103344_task_impl2_notes_record_links','20260928123601_task_meeting_followup_record_links','20261010120000_basket1_notes_links','20261011180000_basket4a_confirm_links','20261012100000_basket_link_view_db',
  '20261013034836_basket_photo_ocr_db','20261017052234_journal_memo_notes_kind','20261020051027_journal_work_lines','20261026100000_trash_notes_db',
  '20261020005000_share_pages_links','20261022130000_share_pages_doc_block','20261023110000_share_page_media','20261023160000_share_pages_archived_status',
  '20261026170000_library_folders_free','20261027050000_trash_share_pages_db','20261104213000_library_folder_color','20261124100000_library_folder_drive','20261126150000_library_item_moved_at','20261211010000_library_mirror_lock_trash'];

// Existing shapes copied from trash-share-pages-db.test.mjs (the chain above needs them). Nothing here comes from production.
const docsDDL=`create table public.app_documents(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    project_id uuid references public.app_spaces(id) on delete set null,workstream_id uuid references public.app_project_workstreams(id),title text,category text,visibility text default 'private');
  alter table public.app_documents enable row level security;
  create policy task12a_owner_all on public.app_documents for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  revoke all on public.app_documents from anon;
  revoke truncate, references, trigger on public.app_documents from authenticated;
`;
const shapes=`
  alter table public.app_spaces add column owner_id uuid default '${OWNER}', add column name text not null default 'p',
    add column parent_id uuid references public.app_spaces(id) on delete cascade, add column status text default 'active',
    add column sort_order integer default 0;
  create table public.app_project_workstreams(id uuid primary key, project_id uuid not null references public.app_spaces(id) on delete cascade, title text);
  create table public.app_project_progress_updates(id uuid primary key, project_id uuid not null references public.app_spaces(id) on delete cascade, body text);
  create table public.app_tasks(id uuid primary key, workspace_id uuid not null, project_id uuid references public.app_spaces(id),
    workstream_id uuid references public.app_project_workstreams(id), source_type text, source_id uuid, title text);
  create table public.app_events(id uuid primary key, workspace_id uuid not null, project_id uuid references public.app_spaces(id),
    workstream_id uuid references public.app_project_workstreams(id));
  alter table public.app_meetings add column project_id uuid references public.app_spaces(id), add column workstream_id uuid references public.app_project_workstreams(id);
  ${docsDDL}
  create table public.app_pages(id uuid primary key, workspace_id uuid not null, space_id uuid references public.app_spaces(id),
    workstream_id uuid references public.app_project_workstreams(id));
  grant select, insert, update, delete on public.app_spaces, public.app_project_workstreams, public.app_project_progress_updates,
    public.app_tasks, public.app_events, public.app_meetings, public.app_documents, public.app_pages to authenticated;
  alter table public.app_spaces enable row level security;
  create policy synthetic_spaces_owner on public.app_spaces for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));`;
const shapes2=`
  alter table public.app_suborganizations add column active boolean default true;
  alter table public.app_meetings add column series_name text, add column round_no integer, add column meeting_at timestamptz,
    add column activity_kind text not null default 'meeting';
  alter table public.app_suborganizations drop constraint app_suborganizations_workspace_id_fkey,
    add constraint app_suborganizations_workspace_id_fkey foreign key (workspace_id) references public.app_workspaces(id) on delete cascade;
  alter table public.app_meetings drop constraint app_meetings_workspace_id_fkey,
    add constraint app_meetings_workspace_id_fkey foreign key (workspace_id) references public.app_workspaces(id) on delete cascade;
  alter table public.app_meetings enable row level security;
  create policy task12a_owner_all on public.app_meetings for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  grant select, insert, update, delete on public.app_suborganizations, public.app_meetings to authenticated;
  -- 운영 모양: service_role에는 schema private USAGE가 없다.
  revoke usage on schema private from service_role;`;


const uid=(p,n)=>`${p}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const rng=seed=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const LONG='2026-11-01T00:00:00.123456+00:00';
const drv=(p,n)=>(p+'A1b2C3d4E5f6G7h8J9k0L1m2N3').slice(0,27)+String(n).padStart(6,'0'); // 운영과 같은 33자
const att=id=>({drive_file_id:id,file_name:'첨부.jpg',mime_type:'image/jpeg',size_bytes:204800});
const KNOWN='public.app_library_auto_known(uuid,text[])',SPOTS='public.app_library_auto_spots(uuid,jsonb,jsonb)';

// ── 지어낸 판: 폴더(짝 있음·없음·휴지통), 자료(제자리·딴 자리·폴더 밖·휴지통 자료·파일 없음·같은 파일 둘·옛 파일 기록), 노트(첨부·휴지통). ──
function world(seed,{folders=12,docs=140,notes=60}={}){
 const r=rng(seed),pick=a=>a[Math.floor(r()*a.length)],F=[],D=[],items=[],N=[];
 for(let i=1;i<=folders;i++)F.push({id:uid('f',i),parent_id:null,name:'폴더 '+i,sort_order:i,drive_folder_id:r()<0.8?drv('F',i):null,trash:r()<0.2});
 for(let i=1;i<=docs;i++){
  const d={id:uid('d',i),file_id:r()<0.05?null:r()<0.04&&i>5?D[i-3].file_id:drv('D',i),deleted_at:r()<0.08?LONG:null,
   previous_files:r()<0.15?[{file_id:drv('P',i),file_name:'옛 판.pdf'},...(r()<0.3?[{file_name:'번호 없는 줄'}]:[])]:[]};
  D.push(d);
  const f=r()<0.7?pick(F):null;if(f)items.push({document_id:d.id,folder_id:f.id,moved_at:LONG});
 }
 for(let i=1;i<=notes;i++)N.push({id:uid('e',i),attachments:r()<0.5?[att(r()<0.3?drv('D',1+Math.floor(r()*docs)):drv('A',i))]:[],deleted_at:r()<0.2?LONG:null});
 return {F,D,items,N};
}
// 드라이브에서 본 파일(등록된 것·처음 보는 것·노트 첨부·옛 파일)과 그 자리. 자리는 맞는 짝·다른 짝·맨 위·모르는 폴더·부모 둘(null).
function asks(seed,w){
 const r=rng(seed*7+1),pick=a=>a[Math.floor(r()*a.length)],spots={},pairs={},LIBID=drv('L',0);
 for(const f of w.F)if(!f.trash&&r()<0.95)pairs[f.id]=f.drive_folder_id;
 const places=[LIBID,...w.F.map(f=>f.drive_folder_id).filter(Boolean),drv('X',1)];
 const ids=[...w.D.map(d=>d.file_id).filter(Boolean),...w.D.flatMap(d=>d.previous_files.map(p=>p.file_id).filter(Boolean)),...w.N.flatMap(n=>n.attachments.map(a=>a.drive_file_id)),...Array.from({length:12},(_,i)=>drv('N',i))];
 for(const id of new Set(ids)){
  if(r()<0.15)continue;
  const doc=w.D.find(d=>d.file_id===id),item=doc&&w.items.find(i=>i.document_id===doc.id),right=item&&w.F.find(f=>f.id===item.folder_id)?.drive_folder_id;
  spots[id]=r()<0.05?null:right&&r()<0.6?right:pick(places);
 }
 return {spots,pairs};
}
async function load(pool,ws,w,{tag=''}={}){
 const other=id=>tag?id.replace(/-8000-/,'-9000-'):id;
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query('set local session_replication_role=replica'); // 휴지통 표시·옮긴 시각을 지어낸 값 그대로 넣는다
  for(const t of ['app_library_folder_items','app_library_folders','app_documents','app_notes'])await c.query(`delete from public.${t} where workspace_id=$1`,[ws]);
  await c.query(`insert into public.app_library_folders(id,workspace_id,parent_id,name,sort_order,drive_folder_id) select id,$1,parent_id,name,sort_order,drive_folder_id from json_populate_recordset(null::public.app_library_folders,$2::json)`,[ws,JSON.stringify(w.F.map(f=>({...f,id:other(f.id)})))]);
  await c.query(`insert into public.app_documents(id,workspace_id,title,file_id,deleted_at,previous_files) select id,$1,'예시',file_id,deleted_at,previous_files from json_populate_recordset(null::public.app_documents,$2::json)`,[ws,JSON.stringify(w.D.map(d=>({...d,id:other(d.id)})))]);
  await c.query(`insert into public.app_library_folder_items(document_id,folder_id,workspace_id,moved_at) select document_id,folder_id,$1,moved_at from json_populate_recordset(null::public.app_library_folder_items,$2::json)`,[ws,JSON.stringify(w.items.map(i=>({...i,document_id:other(i.document_id),folder_id:other(i.folder_id)})))]);
  await c.query(`insert into public.app_notes(id,workspace_id,raw_text,attachments,deleted_at) select id,$1,'지어낸 글',attachments,deleted_at from json_populate_recordset(null::public.app_notes,$2::json)`,[ws,JSON.stringify(w.N.map(n=>({...n,id:other(n.id)})))]);
  await c.query('commit');
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
// 가짜가 읽는 표 모양(작업공간 칸을 붙여서).
const tablesOf=(ws,w)=>({app_documents:w.D.map(d=>({...d,workspace_id:ws})),app_library_folder_items:w.items.map(i=>({...i,workspace_id:ws})),app_notes:w.N.map(n=>({...n,workspace_id:ws}))});
const sorted=v=>({...v,...(v.fresh?{fresh:[...v.fresh].sort(),noted:[...v.noted].sort()}:{}),...(v.filled?{filled:[...v.filled].sort()}:{}),...(v.rows?{rows:v.rows.map(x=>({...x,moved_at:x.moved_at&&new Date(x.moved_at).toISOString()}))}:{})});

test('library auto asks: real functions answer like the model on made-up libraries, right roles only, small answers, apply/rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'library-auto-asks-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 await cluster.initialise();await cluster.start();
 try{
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(shapes);await pool.query(shapes2);
  await pool.query("alter table public.app_spaces add column metadata jsonb default '{\"project_system\":\"v2\"}'");
  await pool.query('delete from public.app_spaces');await pool.query('delete from public.app_suborganizations');await pool.query('delete from public.app_meetings');
  for(const file of CHAIN)await pool.query(await read('supabase/migrations/'+file+'.sql'));
  // 운영 모양: 자료의 드라이브 파일 id·휴지통 칸·옛 파일 기록 칸과 휴지통 숨김 정책(앞 단계들과 같은 뜻), 옛 파일 기록 단계의 기록 1행.
  await pool.query(`alter table public.app_documents add column file_id text, add column deleted_at timestamptz, add column previous_files jsonb not null default '[]'::jsonb;
   create policy app_documents_trash_hidden on public.app_documents as restrictive for select to authenticated using (deleted_at is null);
   insert into supabase_migrations.schema_migrations(version,name,statements) values ('20261024030000','library_replace_file',array['synthetic']);`);
  await pool.query(await read('supabase/migrations/20261225010000_library_mirror_todo.sql'));
  const [migration,precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['supabase/migrations/'+stem+'.sql',...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>'docs/'+stem+'.'+k)].map(read));
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);return await fn(c);}finally{await c.query('rollback');c.release();}}
  const known=(c,ws,ids)=>c.query('select public.app_library_auto_known($1,$2::text[]) v',[ws,ids]).then(r=>r.rows[0].v);
  const spots=(c,ws,s,p)=>c.query('select public.app_library_auto_spots($1,$2::jsonb,$3::jsonb) v',[ws,s===null?null:JSON.stringify(s),p===null?null:JSON.stringify(p)]).then(r=>r.rows[0].v);
  const before=(await pool.query(snapshot)).rows;

  await t.test('approval plan, precheck, dry-run without change, apply, second apply refused',async()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,[]);assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.deepEqual(summary.trim().split('\n').map(l=>l.split(':')[0]),['무엇이 바뀌나','잘못되면','되돌리는 법']);
   for(const r of (await pool.query(precheck)).rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9982');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9983')).ok,false);
  });

  await t.test('same answers as the model: 30 made-up libraries, both functions',async()=>{
   const seen={rows:0,loose:0,fresh:0,noted:0,same:0};
   for(let seed=1;seed<=30;seed++){
    const w=world(seed,seed%5===0?{folders:25,docs:300,notes:120}:{});await load(pool,WS_A,w);
    const other=world(seed+100,{});await load(pool,WS_B,other,{tag:'b'}); // 남의 작업공간: 섞이면 바로 달라진다
    const a=asks(seed,w),T=tablesOf(WS_A,w),ids=Object.keys(a.spots);
    const k=await as('service_role','',c=>known(c,WS_A,ids));
    assert.deepEqual(sorted(k),sorted(fakeKnown(T,{p_workspace:WS_A,p_file_ids:ids})),'known '+seed);
    const s=await as('authenticated',OWNER,c=>spots(c,WS_A,a.spots,a.pairs));
    const want=fakeSpots(T,{p_workspace:WS_A,p_spots:a.spots,p_pairs:a.pairs});
    assert.deepEqual(sorted(s),sorted(want),'spots '+seed);
    const f=await as('authenticated',OWNER,c=>spots(c,WS_A,{},{}));
    assert.deepEqual(sorted(f),sorted(fakeSpots(T,{p_workspace:WS_A,p_spots:{},p_pairs:{}})),'filled '+seed);
    assert.ok(f.filled.length>0);
    seen.rows+=s.rows.length;seen.loose+=s.loose.length;seen.fresh+=k.fresh.length;seen.noted+=k.noted.length;
    seen.same+=w.D.filter(d=>!d.deleted_at&&d.file_id in a.spots).length-s.rows.length-s.loose.length;
   }
   for(const [key,v] of Object.entries(seen))assert.ok(v>0,'판에 '+key+' 경우가 있어야 한다');
  });

  await t.test('known: current file, previous file, note attachment, trashed document and trashed note are known; other workspace is not',async()=>{
   const w={F:[{id:uid('f',1),parent_id:null,name:'가',sort_order:1,drive_folder_id:drv('F',1)}],
    D:[{id:uid('d',1),file_id:drv('D',1),deleted_at:null,previous_files:[{file_id:drv('P',1)}]},{id:uid('d',2),file_id:drv('D',2),deleted_at:LONG,previous_files:[{file_id:drv('P',2)}]}],
    items:[{document_id:uid('d',1),folder_id:uid('f',1),moved_at:LONG}],
    N:[{id:uid('e',1),attachments:[att(drv('A',1))],deleted_at:null},{id:uid('e',2),attachments:[att(drv('A',2))],deleted_at:LONG}]};
   await load(pool,WS_A,w);
   await load(pool,WS_B,{F:[],D:[{id:uid('d',9),file_id:drv('B',1),deleted_at:null,previous_files:[{file_id:drv('B',2)}]}],items:[],N:[{id:uid('e',9),attachments:[att(drv('B',3))],deleted_at:null}]},{tag:'b'});
   const ids=[drv('D',1),drv('P',1),drv('D',2),drv('P',2),drv('A',1),drv('A',2),drv('B',1),drv('B',2),drv('B',3),drv('N',1),drv('D',1)];
   const k=await as('service_role','',c=>known(c,WS_A,ids));
   assert.deepEqual([...k.fresh].sort(),[drv('A',1),drv('A',2),drv('B',1),drv('B',2),drv('B',3),drv('N',1)].sort(),'자료로 등록된 적 없는 것(노트 첨부는 noted로 따로 안다, 남의 것은 모른다)');
   assert.deepEqual([...k.noted].sort(),[drv('A',1),drv('A',2)]);assert.equal(k.asked,11,'받은 수 그대로(같은 id 두 번 포함)');
   // 내 토큰 쪽: 휴지통 자료(d2)는 보이지 않는다. 제자리 자료(d1)는 빠진다.
   const s=await as('authenticated',OWNER,c=>spots(c,WS_A,{[drv('D',1)]:drv('F',1),[drv('D',2)]:drv('F',1),[drv('B',1)]:drv('F',1)},{[uid('f',1)]:drv('F',1)}));
   assert.deepEqual(s,{rows:[],loose:[],filled:[],asked:3});
   // 부모가 하나가 아니거나(null)·짝이 다르거나·폴더가 p_pairs에 없으면(휴지통 등) 돌려준다 — 판정은 서버 코드가 한다.
   for(const [spot,pairs] of [[null,{[uid('f',1)]:drv('F',1)}],[drv('F',2),{[uid('f',1)]:drv('F',1)}],[drv('F',1),{}],[drv('F',1),{[uid('f',1)]:null}]]){
    const r=await as('authenticated',OWNER,c=>spots(c,WS_A,{[drv('D',1)]:spot},pairs));
    assert.deepEqual(r.rows.map(x=>[x.d,x.f,x.folder]),[[uid('d',1),drv('D',1),uid('f',1)]],JSON.stringify([spot,pairs]));assert.equal(new Date(r.rows[0].moved_at).toISOString(),new Date(LONG).toISOString());
   }
  });

  await t.test('roles: known is service_role only, spots is the owner only; wrong input stops with an error, never an empty answer',async()=>{
   const fails=(role,sub,code,fn)=>assert.rejects(as(role,sub,fn),e=>e.code===code,role+' '+code);
   await fails('authenticated',OWNER,'42501',c=>known(c,WS_A,[]));await fails('anon','','42501',c=>known(c,WS_A,[]));
   await fails('service_role','','22023',c=>known(c,null,[]));await fails('service_role','','22023',c=>known(c,WS_A,null));await fails('service_role','','22023',c=>known(c,WS_A,['a',null]));
   assert.deepEqual(await as('service_role','',c=>known(c,WS_A,[])),{fresh:[],noted:[],asked:0});
   await fails('authenticated',STRANGER,'42501',c=>spots(c,WS_A,{},{}));await fails('authenticated','','42501',c=>spots(c,WS_A,{},{}));await fails('authenticated',OWNER,'42501',c=>spots(c,WS_B,{},{}));await fails('authenticated',OWNER,'42501',c=>spots(c,null,{},{}));
   await fails('anon','','42501',c=>spots(c,WS_A,{},{}));await fails('service_role','','42501',c=>spots(c,WS_A,{},{}));
   await fails('authenticated',OWNER,'22023',c=>spots(c,WS_A,[],{}));await fails('authenticated',OWNER,'22023',c=>spots(c,WS_A,{},[]));await fails('authenticated',OWNER,'22023',c=>spots(c,WS_A,null,{}));await fails('authenticated',OWNER,'22023',c=>spots(c,WS_A,{},null));
  });

  await t.test('bytes: 1,000 registered files all in place and no new file — the two answers under 1KB, plus the filled-folder id list',async()=>{
   const w={F:[],D:[],items:[],N:[]},sp={},pairs={};
   for(let i=1;i<=40;i++){w.F.push({id:uid('f',i),parent_id:null,name:'폴더 '+i,sort_order:i,drive_folder_id:drv('F',i)});pairs[uid('f',i)]=drv('F',i);}
   for(let i=1;i<=1000;i++){const f=w.F[i%40];w.D.push({id:uid('d',i),file_id:drv('D',i),deleted_at:null,previous_files:[]});w.items.push({document_id:uid('d',i),folder_id:f.id,moved_at:LONG});sp[drv('D',i)]=f.drive_folder_id;}
   for(let i=1;i<=500;i++)w.N.push({id:uid('e',i),attachments:[att(drv('A',i))],deleted_at:null});
   await load(pool,WS_A,w);
   const size=v=>Buffer.byteLength(JSON.stringify(v));
   const old=await as('service_role','',async c=>size((await c.query("select to_jsonb(t) j from (select id,file_id,null::bigint file_size,null::text mime_type,previous_files from public.app_documents where workspace_id=$1) t",[WS_A])).rows)+size((await c.query("select to_jsonb(t) j from (select id,attachments from public.app_notes where workspace_id=$1 and attachments is not null) t",[WS_A])).rows))
    +await as('authenticated',OWNER,async c=>size((await c.query("select to_jsonb(t) j from (select document_id,folder_id,moved_at from public.app_library_folder_items where workspace_id=$1) t",[WS_A])).rows));
   const s0=performance.now();
   const k=await as('service_role','',c=>known(c,WS_A,Object.keys(sp))),first=await as('authenticated',OWNER,c=>spots(c,WS_A,{},{})),s=await as('authenticated',OWNER,c=>spots(c,WS_A,sp,pairs));
   const ms=performance.now()-s0;
   assert.deepEqual([k.fresh.length,k.noted.length,s.rows.length,s.loose.length,first.filled.length],[0,0,0,0,40]);
   const now=size(k)+size(s),all=now+size(first);
   t.diagnostic(`bytes per call: full reads ${old}, new answers ${all} (known ${size(k)}, spots ${size(s)}, filled folders ${size(first)}), ${ms.toFixed(0)}ms for three asks of 1,000 files`);
   assert.ok(old>200000,String(old));assert.ok(now<1024,String(now));assert.ok(all<2048,'자료가 든 폴더 id 목록(40개 약 1.6KB)까지 합쳐도 2KB 아래: '+all);
   // 처음 보는 파일 셋·옮긴 자료 둘: 그것만 온다.
   const more={...sp,[drv('N',1)]:drv('F',1),[drv('N',2)]:drv('F',2),[drv('N',3)]:drv('L',0),[drv('D',5)]:drv('F',9),[drv('D',6)]:drv('L',0)};
   const k2=await as('service_role','',c=>known(c,WS_A,Object.keys(more))),s2=await as('authenticated',OWNER,c=>spots(c,WS_A,more,pairs));
   assert.deepEqual([...k2.fresh].sort(),[drv('N',1),drv('N',2),drv('N',3)]);assert.deepEqual(s2.rows.map(x=>x.f).sort(),[drv('D',5),drv('D',6)]);assert.equal(s2.asked,1003);
  });

  await t.test('rollback removes only the two functions, apply again',async()=>{
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   await assert.rejects(as('service_role','',c=>known(c,WS_A,[])),e=>e.code==='42883'); // 함수 없음 = PostgREST PGRST202 자리 → Edge는 옛 길
   await assert.rejects(as('authenticated',OWNER,c=>spots(c,WS_A,{},{})),e=>e.code==='42883');
   const again=await run('apply','9984');assert.equal(again.ok,true,again.summary);
   assert.equal((await pool.query('select has_function_privilege($1,$2,$3) v',['service_role',KNOWN,'execute'])).rows[0].v,true);
   assert.equal((await pool.query('select has_function_privilege($1,$2,$3) v',['authenticated',SPOTS,'execute'])).rows[0].v,true);
  });
 }finally{await closePool(pool);await cluster.stop();}
});
