// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up ids and names).
// 요청 #4954 07 자료실↔드라이브 맞추기: 어긋난 자료만 받기(20261225010000_library_mirror_todo).
// 방법: 진짜 맞추기 코드(_shared/library-mirror.mjs)를 진짜 PostgreSQL에 붙여 같은 판을 '옛 길'(자료·연결 줄 전부 읽기)과 '새 길'(DB 함수)로 돌린다.
//  - 여러 지어낸 판에서 숫자 답·드라이브에 보낸 요청(차례까지)·드라이브 끝 모양이 같아야 한다. 판마다 끝나면 되돌려(rollback) 두 길이 같은 데서 시작한다.
//  - 바이트: 어긋난 것이 없으면 자료·연결 줄 대신 1KB 아래. 남의 작업공간·anon·service_role 거절(빈 답이 아니라 오류).
//  - 적용 → 두 번째 적용 거절 → 되돌리기(함수가 없으면 옛 길) → 다시 적용.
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
import {DriveFail,FOLDER_MIME,MIRROR_MARK,mirrorLibrary} from '../../supabase/functions/_shared/library-mirror.mjs';
const version='20261225010000',name='library_mirror_todo',stem=version+'_'+name;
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

const LIB='libraryFolder0001',NOW=Date.parse('2026-12-24T03:00:00Z'),QUIET=new Date(NOW-60e3).toISOString(),LONG='2026-11-01T00:00:00.123456Z';
const uid=(p,n)=>`${p}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const rng=seed=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const FN='public.app_library_mirror_todo(uuid,text,jsonb,jsonb,text[])';

// ── 지어낸 판: 살아 있는 폴더·휴지통 폴더(아래 폴더까지)·짝 없는 폴더·드라이브에서 못 만드는 폴더, 자료는 제자리·딴 자리·나무 밖·휴지통·파일 없음·같은 파일 둘. ──
function world(seed,{folders=14,docs=160,wrong=0.35}={}){
 const r=rng(seed),pick=a=>a[Math.floor(r()*a.length)],F=[],D=[],items=[],disk={[LIB]:{name:'자료실',parents:['rootFolder000001'],mimeType:FOLDER_MIME,appProperties:{[MIRROR_MARK]:'1'}}},failing=new Set();
 for(let i=1;i<=folders;i++){
  const up=i>3&&r()<0.5?pick(F):null,paired=r()<0.8,f={id:uid('f',i),parent_id:up?.id??null,name:'폴더 '+i,sort_order:Math.floor(r()*5),drive_folder_id:paired?'pairFolder'+String(i).padStart(6,'0'):null,trash:r()<0.2};
  F.push(f);
  if(paired&&r()<0.9)disk[f.drive_folder_id]={name:r()<0.8?f.name:'드라이브 이름 '+i,parents:[up?.drive_folder_id&&r()<0.8?up.drive_folder_id:LIB],mimeType:FOLDER_MIME};
  if(!paired&&r()<0.5)failing.add(f.name); // 드라이브가 새 폴더 만들기를 거절 → 짝 없음(대기)
 }
 const spots=[LIB,...F.map(f=>f.drive_folder_id).filter(Boolean)];
 for(let i=1;i<=docs;i++){
  const d={id:uid('d',i),file_id:r()<0.06?null:r()<0.04&&i>5?D[i-3].file_id:'driveFile'+String(9999-i).padStart(6,'0'),deleted_at:r()<0.06?LONG:null};D.push(d);
  const f=r()<0.75?pick(F):null;
  if(f)items.push({document_id:d.id,folder_id:f.id,moved_at:r()<0.3?QUIET:LONG});
  if(!d.file_id||disk[d.file_id])continue;
  const right=f?f.drive_folder_id??LIB:LIB,at=r()<wrong?pick([...spots,'outsideFolder0001']):right;
  disk[d.file_id]={name:'f',parents:[at],mimeType:'application/pdf',...(r()<0.1?{ownedByMe:false}:{})};
 }
 for(let i=0;i<5;i++)disk['strangerFile'+String(i).padStart(4,'0')]={name:'앱에 없는 파일',parents:[pick(spots)],mimeType:'application/pdf'};
 return {F,D,items,disk,failing};
}
async function load(pool,ws,w,{tag=''}={}){
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query('set local session_replication_role=replica'); // 옮긴 시각·휴지통 표시를 지어낸 값 그대로 넣는다
  await c.query('delete from public.app_library_folder_items where workspace_id=$1',[ws]);await c.query('delete from public.app_library_folders where workspace_id=$1',[ws]);await c.query('delete from public.app_documents where workspace_id=$1',[ws]);
  const other=id=>tag?id.replace(/-8000-/,'-9000-'):id;
  await c.query(`insert into public.app_library_folders(id,workspace_id,parent_id,name,sort_order,drive_folder_id) select id,$1,parent_id,name,sort_order,drive_folder_id from json_populate_recordset(null::public.app_library_folders,$2::json)`,[ws,JSON.stringify(w.F.map(f=>({...f,id:other(f.id),parent_id:f.parent_id&&other(f.parent_id)})))]);
  await c.query(`insert into public.app_documents(id,workspace_id,title,file_id,deleted_at) select id,$1,'예시',file_id,deleted_at from json_populate_recordset(null::public.app_documents,$2::json)`,[ws,JSON.stringify(w.D.map(d=>({...d,id:other(d.id)})))]);
  await c.query(`insert into public.app_library_folder_items(document_id,folder_id,workspace_id,moved_at) select document_id,folder_id,$1,moved_at from json_populate_recordset(null::public.app_library_folder_items,$2::json)`,[ws,JSON.stringify(w.items.map(i=>({...i,document_id:other(i.document_id),folder_id:other(i.folder_id)})))]);
  await c.query('commit');
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
 for(const f of w.F)if(f.trash)await pool.query('delete from public.app_library_folders where id=$1 and deleted_at is null',[tag?f.id.replace(/-8000-/,'-9000-'):f.id]); // 휴지통 넣기(진짜 트리거 — 아래 폴더까지)
}
function fakeDrive(w){
 const items=new Map(Object.entries(structuredClone(w.disk))),calls=[];let made=0;
 const gone=id=>{for(let cur=id,i=0;cur&&i<30;i++){const m=items.get(cur);if(!m)return false;if(m.trashed)return true;cur=m.parents[0];}return false;};
 const view=(id,m)=>({id,name:m.name,mimeType:m.mimeType,parents:[...m.parents],appProperties:m.appProperties,ownedByMe:m.ownedByMe??true});
 return {items,calls,
  async get(id){calls.push(['get',id]);const m=items.get(id);return m?{...view(id,m),trashed:gone(id)}:null;},
  async list(parents){calls.push(['list',...parents]);return [...items].filter(([id,m])=>parents.some(p=>m.parents.includes(p))&&!gone(id)).map(([id,m])=>view(id,m));},
  async createFolder(name,parent,appProperties){calls.push(['create',name,parent]);if(w.failing.has(name))throw new DriveFail(500);const id='madeFolder'+String(++made).padStart(6,'0');items.set(id,{name,parents:[parent],mimeType:FOLDER_MIME,appProperties});return id;},
  async patch(id,p){calls.push(['patch',id,p]);const m=items.get(id);if(!m)throw new DriveFail(404);if(/7$/.test(id)&&p.addParents&&m.mimeType!==FOLDER_MIME)throw new DriveFail(403);if(/8$/.test(id)&&p.addParents&&m.mimeType!==FOLDER_MIME)throw new DriveFail(500);
   if(p.name)m.name=p.name;if('trashed' in p)m.trashed=p.trashed;if(p.appProperties)m.appProperties={...m.appProperties,...p.appProperties};
   if(p.addParents){const rm=String(p.removeParents||'').split(',');m.parents=[...m.parents.filter(x=>!rm.includes(x)),p.addParents];}}};
}
// workspace-drive libraryDb와 같은 읽기·쓰기를 로그인한 본인 권한의 한 연결로. bytes = DB가 돌려준 글자 수.
function libraryDb(c,ws,{less}){
 const stat={bytes:{},rows:{},asks:[]};
 const q=async(label,sql,args)=>{const rows=(await c.query(`select to_jsonb(t) j from (${sql}) t`,args)).rows.map(x=>x.j);stat.bytes[label]=(stat.bytes[label]||0)+Buffer.byteLength(JSON.stringify(rows));stat.rows[label]=rows.length;return rows;};
 const rpc=async(label,sql,args)=>{const v=(await c.query(`select ${sql} v`,args)).rows[0].v;if(label==='todo')stat.asks.push(Buffer.byteLength(JSON.stringify(v)));stat.bytes[label]=(stat.bytes[label]||0)+Buffer.byteLength(JSON.stringify(v));return v;};
 const db={stat,
  folders:()=>q('folders','select id,parent_id,name,sort_order,drive_folder_id from public.app_library_folders where workspace_id=$1 order by id',[ws]),
  items:()=>q('items','select document_id,folder_id,moved_at from public.app_library_folder_items where workspace_id=$1 order by document_id',[ws]),
  documents:()=>q('documents','select id,file_id from public.app_documents where workspace_id=$1 and file_id is not null order by id',[ws]),
  trashedFolders:()=>rpc('trashed','public.app_library_trashed_drive_folders($1)',[ws]),
  setDrive:(id,drive,expect)=>rpc('set','public.app_library_folder_set_drive($1,$2,$3)',[id,drive,expect]),
 };
 if(less)db.todo=(where,pairs,library,gone)=>rpc('todo','public.app_library_mirror_todo($1,$2,$3::jsonb,$4::jsonb,$5::text[])',[ws,library,JSON.stringify(where),JSON.stringify(pairs),gone]);
 return db;
}

test('library mirror todo: same moves as reading every row on real PostgreSQL, owner only, small answers, apply/rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'library-mirror-todo-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 await cluster.initialise();await cluster.start();
 try{
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(shapes);await pool.query(shapes2);
  await pool.query("alter table public.app_spaces add column metadata jsonb default '{\"project_system\":\"v2\"}'");
  await pool.query('delete from public.app_spaces');await pool.query('delete from public.app_suborganizations');await pool.query('delete from public.app_meetings');
  for(const file of CHAIN)await pool.query(await read('supabase/migrations/'+file+'.sql'));
  // 운영 모양: 자료의 드라이브 파일 id·휴지통 칸과 휴지통 숨김 정책(20261218100000 앞 단계와 같은 뜻).
  await pool.query(`alter table public.app_documents add column file_id text, add column deleted_at timestamptz;
   create policy app_documents_trash_hidden on public.app_documents as restrictive for select to authenticated using (deleted_at is null)`);
  const [migration,precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['supabase/migrations/'+stem+'.sql',...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>'docs/'+stem+'.'+k)].map(read));
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);return await fn(c);}finally{await c.query('rollback');c.release();}}
  const mirror=(w,less,opts={})=>as('authenticated',OWNER,async c=>{const drive=fakeDrive(w),db=libraryDb(c,WS_A,{less});const out=await mirrorLibrary({libraryId:LIB,db,drive,clock:()=>NOW,...opts});return {out,calls:drive.calls,end:[...drive.items],stat:db.stat};});
  const ask=(c,args={})=>c.query('select public.app_library_mirror_todo($1,$2,$3::jsonb,$4::jsonb,$5::text[]) v',[args.ws===undefined?WS_A:args.ws,args.library===undefined?LIB:args.library,JSON.stringify(args.where??{}),JSON.stringify(args.pairs??{}),args.gone===undefined?[]:args.gone]).then(r=>r.rows[0].v);
  const before=(await pool.query(snapshot)).rows;

  await t.test('approval plan, precheck, dry-run without change, apply, second apply refused',async()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,[]);assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.deepEqual(summary.trim().split('\n').map(l=>l.split(':')[0]),['무엇이 바뀌나','잘못되면','되돌리는 법']);
   for(const r of (await pool.query(precheck)).rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9972');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9973')).ok,false);
  });

  const total={files_moved:0,drive_wins:0,not_owned:0,cant:0,pending:0,folders_trashed:0,trash_kept:0,folders_made:0};
  await t.test('same moves: 40 made-up libraries, old path and new path',async()=>{
   for(let seed=1;seed<=40;seed++){
    const w=world(seed,seed%4===0?{folders:30,docs:320}:{});await load(pool,WS_A,w);
    const other=world(seed,{});other.items=[];await load(pool,WS_B,other,{tag:'b'}); // 남의 작업공간: 같은 파일 id인데 모두 폴더 밖 — 섞이면 바로 달라진다
    const old=await mirror(w,false),less=await mirror(w,true);
    assert.deepEqual(less.out,old.out,'숫자 답 '+seed);assert.deepEqual(less.calls,old.calls,'드라이브 요청 '+seed);assert.deepEqual(less.end,old.end,'드라이브 끝 모양 '+seed);
    assert.equal(old.out.ok,true);assert.ok(!less.stat.bytes.items&&!less.stat.bytes.documents,'새 길은 전부 읽기 없음');
    for(const k of Object.keys(total))total[k]+=old.out[k];
    // 시간 한도에 걸려 앞의 몇 개만 옮길 때도 같은 것부터.
    const step=()=>{let n=0;return ()=>n+=1;},a=await mirror(w,false,{now:step(),budgetMs:60}),b=await mirror(w,true,{now:step(),budgetMs:60});
    assert.deepEqual([b.out,b.calls],[a.out,a.calls],'시간 한도 '+seed);
   }
   for(const [k,v] of Object.entries(total))assert.ok(v>0,'판에 '+k+' 경우가 있어야 한다');
  });

  await t.test('changed in the app while mirroring: that document stays, trashed folder with a revived document stays',async()=>{
   const w={F:[{id:uid('f',1),parent_id:null,name:'가',sort_order:1,drive_folder_id:'pairFolder000001'},{id:uid('f',2),parent_id:null,name:'지움',sort_order:2,drive_folder_id:'pairFolder000002',trash:true}],
    D:[1,2,3,4].map(i=>({id:uid('d',i),file_id:'driveFile00000'+i,deleted_at:null})),items:[1,2,3].map(i=>({document_id:uid('d',i),folder_id:uid('f',1),moved_at:LONG})).concat({document_id:uid('d',4),folder_id:uid('f',2),moved_at:LONG}),
    disk:{[LIB]:{name:'자료실',parents:['rootFolder000001'],mimeType:FOLDER_MIME,appProperties:{[MIRROR_MARK]:'1'}},pairFolder000001:{name:'가',parents:[LIB],mimeType:FOLDER_MIME},pairFolder000002:{name:'지움',parents:[LIB],mimeType:FOLDER_MIME},
     driveFile000001:{name:'f',parents:[LIB]},driveFile000002:{name:'f',parents:[LIB]},driveFile000003:{name:'f',parents:[LIB]},driveFile000004:{name:'f',parents:['pairFolder000002']}},failing:new Set()};
   await load(pool,WS_A,w);
   const plain=await mirror(w,true);assert.deepEqual([plain.out.files_moved,plain.out.folders_trashed],[3,1],'아무도 안 바꾸면 셋 옮기고 폴더 하나 보냄');
   const c=await pool.connect();
   try{
    await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[OWNER]);await c.query('set local role authenticated');
    const drive=fakeDrive(w),patch=drive.patch;
    drive.patch=async(id,p)=>{if(id==='driveFile000001'){ // 첫 자료를 옮기는 사이: 2번은 폴더 밖으로, 3번은 휴지통으로, 4번은 산 폴더로
      await c.query('delete from public.app_library_folder_items where document_id=$1',[uid('d',2)]);
      await c.query('reset role');await c.query('set local session_replication_role=replica');
      await c.query('update public.app_documents set deleted_at=now() where id=$1',[uid('d',3)]);await c.query('update public.app_library_folder_items set folder_id=$2 where document_id=$1',[uid('d',4),uid('f',1)]);
      await c.query('set local session_replication_role=origin');await c.query('set local role authenticated');}
     return patch(id,p);};
    const out=await mirrorLibrary({libraryId:LIB,db:libraryDb(c,WS_A,{less:true}),drive,clock:()=>NOW});
    assert.deepEqual([out.files_moved,out.folders_trashed,out.trash_kept,out.pending],[1,0,1,2]);
    assert.deepEqual(['driveFile000002','driveFile000003'].map(f=>drive.items.get(f).parents[0]),[LIB,LIB]);assert.ok(!drive.items.get('pairFolder000002').trashed);
   }finally{await c.query('rollback');c.release();}
  });

  await t.test('bytes: nothing misplaced under 1KB, three misplaced only those three',async()=>{
   const w={F:[],D:[],items:[],disk:{},failing:new Set()};
   w.disk[LIB]={name:'자료실',parents:['rootFolder000001'],mimeType:FOLDER_MIME,appProperties:{[MIRROR_MARK]:'1'}};
   const drv=(p,n)=>(p+'A1b2C3d4E5f6G7h8J9k0L1m2N3').slice(0,27)+String(n).padStart(6,'0'); // 운영과 같은 33자
   for(let i=1;i<=40;i++){w.F.push({id:uid('f',i),parent_id:null,name:'폴더 '+i,sort_order:i,drive_folder_id:drv('F',i)});w.disk[drv('F',i)]={name:'폴더 '+i,parents:[LIB],mimeType:FOLDER_MIME};}
   for(let i=1;i<=1000;i++){const f=w.F[i%40];w.D.push({id:uid('d',i),file_id:drv('D',i),deleted_at:null});w.items.push({document_id:uid('d',i),folder_id:f.id,moved_at:LONG});w.disk[drv('D',i)]={name:'f',parents:[f.drive_folder_id],mimeType:'application/pdf'};}
   await load(pool,WS_A,w);
   const old=await mirror(w,false),less=await mirror(w,true);assert.deepEqual(less.calls,old.calls);
   const sum=s=>Object.values(s.bytes).reduce((a,b)=>a+b,0);
   t.diagnostic(`bytes per call: old ${sum(old.stat)} (rows items ${old.stat.rows.items}, documents ${old.stat.rows.documents}), new ${sum(less.stat)} (folders ${less.stat.bytes.folders}, todo ${less.stat.bytes.todo})`);
   assert.ok(sum(old.stat)>200000,String(sum(old.stat)));assert.ok(sum(less.stat)-less.stat.bytes.folders<1024,JSON.stringify(less.stat.bytes));
   for(const i of [5,500,900])w.disk[drv('D',i)].parents=[LIB];
   const three=await mirror(w,true);assert.equal(three.out.files_moved,3);assert.equal(three.stat.asks.length,4,'한 번 묻고, 옮길 셋은 옮기기 바로 앞에서 하나씩 다시');assert.ok(three.stat.asks[0]<1024);assert.ok(three.stat.bytes.todo<2048);
   t.diagnostic(`three misplaced: todo ${three.stat.asks.join('+')} = ${three.stat.bytes.todo}`);
   const plan=await as('authenticated',OWNER,async c=>{const s=performance.now();await ask(c,{where:Object.fromEntries(w.F.map(f=>[f.drive_folder_id,w.D.filter((d,i)=>w.items[i].folder_id===f.id).map(d=>d.file_id)])),pairs:Object.fromEntries(w.F.map(f=>[f.id,f.drive_folder_id]))});return performance.now()-s;});
   t.diagnostic('function ms for 1,000 files: '+plan.toFixed(1));
  });

  await t.test('short or wrong reads stop with an error, never an empty answer; live documents are kept',async()=>{
   const w={F:[{id:uid('f',1),parent_id:null,name:'가',sort_order:1,drive_folder_id:'pairFolder000001'},{id:uid('f',2),parent_id:null,name:'지움',sort_order:2,drive_folder_id:'pairFolder000002',trash:true}],
    D:[1,2,3,4].map(i=>({id:uid('d',i),file_id:'driveFile00000'+i,deleted_at:i===4?LONG:null})),items:[{document_id:uid('d',1),folder_id:uid('f',1),moved_at:LONG},{document_id:uid('d',2),folder_id:uid('f',2),moved_at:LONG}],disk:{},failing:new Set()};
   await load(pool,WS_A,w);
   const gone=['driveFile000001','driveFile000002','driveFile000003','driveFile000004','unknownFile00001'];
   // 폴더 목록이 덜 와서 p_pairs가 비어도 1번(산 폴더)·3번(폴더 밖)은 산 자료. 2번(휴지통 폴더)·4번(휴지통 자료)은 아님.
   const r=await as('authenticated',OWNER,c=>ask(c,{gone,where:{pairFolder000002:gone}}));
   assert.deepEqual(r.live,['driveFile000001','driveFile000003']);assert.deepEqual([r.asked,r.asked_gone],[5,5]);
   assert.deepEqual(r.todo.map(x=>x.f),['driveFile000003'],'모르는 폴더의 자료는 옮기지 않는다(폴더 밖 자료만)');
   const fails=(role,sub,code,args)=>assert.rejects(as(role,sub,c=>ask(c,args)),e=>e.code===code,role+' '+code);
   await fails('authenticated',STRANGER,'42501');await fails('authenticated','','42501');await fails('authenticated',OWNER,'42501',{ws:null});await fails('authenticated',OWNER,'42501',{ws:WS_B});
   await fails('anon','','42501');await fails('service_role','','42501');
   await fails('authenticated',OWNER,'22023',{gone:null});await fails('authenticated',OWNER,'22023',{library:''});await fails('authenticated',OWNER,'22023',{library:null});await fails('authenticated',OWNER,'22023',{where:[]});await fails('authenticated',OWNER,'22023',{pairs:[]});
   for(const n of ['null'])await assert.rejects(as('authenticated',OWNER,c=>c.query(`select public.app_library_mirror_todo($1,$2,${n},'{}'::jsonb,'{}')`,[WS_A,LIB])),e=>e.code==='22023');
  });

  await t.test('rollback removes only the function, mirror goes back to the old path, apply again',async()=>{
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const w=world(77);await load(pool,WS_A,w);
   const old=await mirror(w,false),gone=await as('authenticated',OWNER,async c=>{const drive=fakeDrive(w),db=libraryDb(c,WS_A,{less:true}),real=db.todo;let missing=0;
    db.todo=async(...a)=>{await c.query('savepoint s');try{return await real(...a);}catch(e){await c.query('rollback to savepoint s');if(e.code!=='42883')throw e;missing++;return null;}}; // PostgREST 404와 같은 자리
    const out=await mirrorLibrary({libraryId:LIB,db,drive,clock:()=>NOW});assert.ok(missing>0);return {out,calls:drive.calls};});
   assert.deepEqual([gone.out,gone.calls],[old.out,old.calls]);
   const again=await run('apply','9974');assert.equal(again.ok,true,again.summary);
   assert.equal((await pool.query('select has_function_privilege($1,$2,$3) v',['authenticated',FN,'execute'])).rows[0].v,true);
  });
 }finally{await closePool(pool);await cluster.stop();}
});
