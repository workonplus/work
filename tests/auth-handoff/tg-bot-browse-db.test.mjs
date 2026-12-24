// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가상폴더·가상노트).
// TGBOT 둘러보기와 파일(20261226020000_tg_bot_browse, 설계 docs/design/tg-bot-commands.md 2.3절).
// 이 갈래에는 20261226000000(봇 연결 표·문지기·자리 함수)이 없어서, 그 약속(docs/design/tg-bot-build.md 2절)대로의 가짜 자리와 가짜 문지기를 여기서 만든다.
//   - 문지기 가짜: 위임 열쇠 표시(request.jwt.claim.client)가 있고 부른 사람이 주인인 작업공간 하나 → 그 작업공간. 아니면 NOT_ALLOWED.
//   - 입력 도우미(app_mcp_w_keys·w_text·uuid·clip·w_note_blocked)는 저장소 migration 원문을 그대로 잘라 쓴다.
// 지키는 것: 목록 11개일 때 다음 쪽, 빈 폴더, 휴지통 줄·휴지통 폴더·잠근 노트 폴더는 안 보임, 받기 상한 바로 아래·위와 하루 합계, 올리기 계획은 저장 0건,
//   같은 이름 번호 붙이기, 같은 파일 두 번이면 한 줄, 남의 작업공간은 안 보임, anon·service_role 실행 거절, 합계 표는 API 역할에 닫힘.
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
const version='20261226020000',stem=version+'_tg_bot_browse';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const TOOLS=['tgb_library_list','tgb_library_find','tgb_library_file','tgb_library_file_add','tgb_note_folders','tgb_notes_list','tgb_note_open'];
// 저장소 migration에서 함수 하나의 원문(만들기 ~ 실행권)을 잘라 온다.
const cut=(sql,name)=>{const a=sql.search(new RegExp('create (or replace )?function private\\.'+name+'\\('));assert.ok(a>=0,name);const b=sql.indexOf('\n$$;',a);return sql.slice(a,b+4).replace('create or replace function','create function');};
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  grant anon to postgres;
  create table public.app_library_folders (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    project_id uuid, parent_id uuid references public.app_library_folders(id) on delete cascade, name text not null, sort_order integer not null default 0,
    created_at timestamptz not null default now(), drive_folder_id text, deleted_at timestamptz, deleted_root_id uuid);
  create table public.app_documents (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    title text not null, category text, tags text[] not null default '{}', drive_url text, file_id text, file_name text, mime_type text, file_size bigint,
    visibility text not null default 'private', uploaded_by uuid, auto_classified boolean not null default false, classification_note text,
    reclassify_needed boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz);
  create table public.app_library_folder_items (document_id uuid primary key references public.app_documents(id) on delete cascade,
    folder_id uuid not null references public.app_library_folders(id) on delete cascade, workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    created_at timestamptz not null default now());
  create table public.app_note_folders (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    parent_id uuid references public.app_note_folders(id) on delete cascade, name text not null, sort_order integer not null default 0);
  create table public.app_notes (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    kind text not null default 'basket', title text, raw_text text, doc jsonb, metadata jsonb not null default '{}'::jsonb, attachments jsonb not null default '[]'::jsonb,
    ai_export_allowed boolean not null default true, occurred_at timestamptz not null default now(), updated_at timestamptz, deleted_at timestamptz);
  alter table public.app_library_folders enable row level security;
  alter table public.app_library_folder_items enable row level security;
  alter table public.app_documents enable row level security;
  alter table public.app_note_folders enable row level security;
  alter table public.app_notes enable row level security;
  create policy lf_owner on public.app_library_folders for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create policy li_owner on public.app_library_folder_items for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create policy task12a_owner_all on public.app_documents for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create policy nf_owner on public.app_note_folders for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create policy n_owner on public.app_notes for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create policy app_library_folders_trash_hidden on public.app_library_folders as restrictive for all to authenticated using (deleted_at is null) with check (deleted_at is null);
  create policy app_documents_trash_hidden on public.app_documents as restrictive for all to public using (deleted_at is null) with check (deleted_at is null);
  create policy app_notes_trash_hidden on public.app_notes as restrictive for all to authenticated using (deleted_at is null) with check (deleted_at is null);
  revoke all on public.app_library_folders, public.app_library_folder_items, public.app_documents, public.app_note_folders, public.app_notes from anon;
  -- 가짜 잠금 목록·가짜 기록 표(운영의 app_note_folder_locks·app_mcp_write_log 자리).
  create table public.test_locked(folder_id uuid primary key);
  create table public.test_log(id uuid primary key default gen_random_uuid(), workspace_id uuid, tool text, kind text, target_id uuid, action text);
  revoke all on public.test_locked, public.test_log from anon, authenticated, service_role;
  create function private.app_mcp_note_locks() returns jsonb language sql stable security definer set search_path = '' as $$
    with recursive covered as (select l.folder_id as id from public.test_locked l
      union select c.id from public.app_note_folders c join covered p on c.parent_id = p.id)
    select pg_catalog.jsonb_build_object('covered', coalesce((select pg_catalog.jsonb_agg(c.id) from covered c), '[]'::jsonb),
      'top_names', coalesce((select pg_catalog.jsonb_agg(f.name) from covered c join public.app_note_folders f on f.id = c.id where f.parent_id is null), '[]'::jsonb)) $$;
  create function private.app_mcp_write_gate(p_tool text) returns uuid language plpgsql security definer set search_path = '' as $$
    declare v_ws uuid;
    begin
      if coalesce(pg_catalog.current_setting('request.jwt.claim.client', true), '') = '' or p_tool not like 'tgb\\_%' then
        raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
      end if;
      select m.workspace_id into v_ws from public.app_workspace_members m where m.user_id = (select auth.uid()) and m.role = 'owner';
      if v_ws is null then raise exception using errcode = 'PT403', message = 'NOT_ALLOWED'; end if;
      return v_ws;
    end $$;
  create function private.app_mcp_write_note(p_ws uuid, p_tool text, p_kind text, p_target uuid, p_day date, p_action text,
      p_before jsonb, p_chars_before integer, p_chars_after integer, p_after timestamptz) returns uuid language plpgsql security definer set search_path = '' as $$
    declare v_id uuid;
    begin
      if not private.app_is_workspace_owner(p_ws) then raise exception using errcode = 'PT403', message = 'NOT_ALLOWED'; end if;
      insert into public.test_log(workspace_id, tool, kind, target_id, action) values (p_ws, p_tool, p_kind, p_target, p_action) returning id into v_id;
      return v_id;
    end $$;
  revoke all on function private.app_mcp_note_locks(), private.app_mcp_write_gate(text),
    private.app_mcp_write_note(uuid, text, text, uuid, date, text, jsonb, integer, integer, timestamptz) from public;
  grant execute on function private.app_mcp_note_locks(), private.app_mcp_write_gate(text),
    private.app_mcp_write_note(uuid, text, text, uuid, date, text, jsonb, integer, integer, timestamptz) to authenticated;
  ${TOOLS.map(n=>`create function private.app_mcp_w_${n}(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
  revoke all on function private.app_mcp_w_${n}(jsonb) from public, anon, service_role;
  grant execute on function private.app_mcp_w_${n}(jsonb) to authenticated;`).join('\n')}
`;

test('telegram bot browse and files: lists, trash and locks hidden, download limits, upload rows, owner only',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tgb-browse-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:process.getuid?.()===0,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  const [read3,write1,areas,openAll]=await Promise.all(['20261120090000_mcp_claude_read.sql','20261128100000_mcp_claude_write.sql','20261127120000_mcp_claude_read_areas.sql','20261212130000_mcp_claude_open_all.sql'].map(f=>read('supabase/migrations/'+f)));
  await pool.query([cut(read3,'app_mcp_arg'),cut(read3,'app_mcp_clip'),cut(areas,'app_mcp_uuid'),cut(write1,'app_mcp_w_text'),cut(openAll,'app_mcp_w_keys'),cut(openAll,'app_mcp_w_note_blocked')].join('\n')
   +"\ngrant execute on all functions in schema private to authenticated;");
  await pool.query(prerequisites);
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,sql,args,client='bot')=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.client',$2,true)",[sub||'',client||'']);await c.query('set local role '+role);const r=await c.query(sql,args);await c.query('commit');return r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const tool=async(name,args={},{sub=OWNER,role='authenticated',client='bot'}={})=>(await as(role,sub,`select private.app_mcp_w_${name}($1::jsonb) v`,[JSON.stringify(args)],client))[0].v;
  const sql=(text,args)=>pool.query(text,args).then(r=>r.rows);
  const folder=async(name,parent=null,f={})=>(await sql('insert into public.app_library_folders(workspace_id,parent_id,name,sort_order,drive_folder_id,deleted_at) values ($1,$2,$3,$4,$5,$6) returning id',[f.ws??WS_A,parent,name,f.sort??0,f.drive??null,f.deleted??null]))[0].id;
  const doc=async(name,inFolder=null,f={})=>{const id=(await sql('insert into public.app_documents(workspace_id,title,file_id,file_name,mime_type,file_size,updated_at,deleted_at) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id',[f.ws??WS_A,f.title??name,f.file===null?null:(f.file??'drivefile_'+randomBytes(6).toString('hex')),name,f.mime??'application/pdf',f.size??1000,f.at??'2026-12-01T00:00:00Z',f.deleted??null]))[0].id;if(inFolder)await sql('insert into public.app_library_folder_items(document_id,folder_id,workspace_id) values ($1,$2,$3)',[id,inFolder,f.ws??WS_A]);return id;};
  const nfolder=async(name,parent=null,ws=WS_A)=>(await sql('insert into public.app_note_folders(workspace_id,parent_id,name) values ($1,$2,$3) returning id',[ws,parent,name]))[0].id;
  const note=async(title,text,f={})=>(await sql("insert into public.app_notes(workspace_id,kind,title,raw_text,doc,metadata,attachments,updated_at,deleted_at) values ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9) returning id",[f.ws??WS_A,f.kind??'note',title,text,f.doc?JSON.stringify(f.doc):null,JSON.stringify(f.folder?{folder_id:f.folder}:(f.label?{folder:f.label}:{})),JSON.stringify(f.files??[]),f.at??'2026-12-01T00:00:00Z',f.deleted??null]))[0].id;

  await t.test('stops before the bot base; dry-run changes nothing; apply passes; rollback returns placeholders',async()=>{
   assert.equal((await run('dry-run','9971')).ok,false,'봇 바탕(20261226000000) 기록이 없으면 멈춘다');
   await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261226000000','tg_bot_db')");
   const before=(await pool.query(snapshot)).rows;
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   await assert.rejects(tool('tgb_library_list'),/NOT_READY/);
   const dry=await run('dry-run','9972');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9973');assert.equal(apply.ok,true,apply.summary);for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);await assert.rejects(tool('tgb_library_list'),/NOT_READY/);
   assert.equal((await run('apply','9974')).ok,true);
  });

  let top,sub,empty,trashed,same1,same2,strangerFolder,strangerDoc;
  await t.test('library list: folders first then newest files, 10 a page, two pages at once, empty folder',async()=>{
   top=await folder('가상폴더',null,{sort:1,drive:'drivefolder_top_0001'});sub=await folder('가상하위',top);empty=await folder('빈폴더',null,{sort:2});
   trashed=await folder('버린폴더',null,{sort:3,deleted:'2026-12-02T00:00:00Z'});strangerFolder=await folder('남의폴더',null,{ws:WS_B});strangerDoc=await doc('남의자료.pdf',strangerFolder,{ws:WS_B});
   for(let i=1;i<=11;i++)await doc(`가상자료${String(i).padStart(2,'0')}.pdf`,top,{at:`2026-12-${String(i).padStart(2,'0')}T00:00:00Z`});
   await doc('버린자료.pdf',top,{deleted:'2026-12-03T00:00:00Z'});await doc('휴지통폴더속.pdf',trashed);await doc('폴더밖.hwp',null,{mime:'application/x-hwp'});
   const home=await tool('tgb_library_list');
   assert.deepEqual(home.rows.map(r=>[r.type,r.name]),[['folder','가상폴더'],['folder','빈폴더'],['file','폴더밖.hwp']],'휴지통 폴더·남의 폴더는 없다');
   assert.deepEqual([home.rows[0].folders,home.rows[0].files,home.folder,home.total,home.pages],[1,11,null,3,1],'휴지통 자료는 세지 않는다');
   const p1=await tool('tgb_library_list',{folder_id:top});
   assert.deepEqual([p1.total,p1.pages,p1.rows.length,p1.rows[0].type,p1.rows[0].name,p1.rows[1].name,p1.folder.path],[12,2,10,'folder','가상하위','가상자료11.pdf','가상폴더']);
   const p2=await tool('tgb_library_list',{folder_id:top,page:2});assert.deepEqual(p2.rows.map(r=>r.name),['가상자료02.pdf','가상자료01.pdf']);
   const both=await tool('tgb_library_list',{folder_id:top,per:20});assert.equal(both.rows.length,12,'한 번에 두 쪽');assert.deepEqual(both.rows.slice(10),p2.rows);
   const none=await tool('tgb_library_list',{folder_id:empty});assert.deepEqual([none.rows,none.total,none.pages],[[],0,1]);
   assert.equal((await tool('tgb_library_list',{folder_id:sub})).folder.path,'가상폴더 › 가상하위');
   await assert.rejects(tool('tgb_library_list',{folder_id:trashed}),/NOT_FOUND/);await assert.rejects(tool('tgb_library_list',{folder_id:strangerFolder}),/NOT_FOUND/);
  });
  await t.test('library by name: one goes in, several ask with paths, none shows near names',async()=>{
   assert.equal((await tool('tgb_library_list',{name:'가상하위'})).folder.id,sub);
   same1=await folder('회의자료',top);same2=await folder('회의자료',empty);
   const many=await tool('tgb_library_list',{name:'회의자료'});assert.equal(many.found,2);assert.deepEqual(many.choices.map(c=>c.path).sort(),['가상폴더 › 회의자료','빈폴더 › 회의자료']);
   const near=await tool('tgb_library_list',{name:'가상'});assert.equal(near.found,0);assert.deepEqual(near.near.map(c=>c.path).sort(),['가상폴더','가상폴더 › 가상하위']);
   assert.deepEqual(await tool('tgb_library_list',{name:'버린폴더'}),{found:0,near:[]});assert.deepEqual(await tool('tgb_library_list',{name:'남의폴더'}),{found:0,near:[]});
   await assert.rejects(tool('tgb_library_list',{name:'가상',folder_id:top}),/BAD_INPUT/);await assert.rejects(tool('tgb_library_list',{page:0}),/BAD_INPUT/);await assert.rejects(tool('tgb_library_list',{other:1}),/BAD_INPUT/);
  });
  await t.test('library find: every word, no trash, no trashed folder, path shown',async()=>{
   const hit=await tool('tgb_library_find',{query:'가상자료 pdf'});assert.equal(hit.total,11);assert.equal(hit.rows.length,10);assert.equal(hit.rows[0].path,'가상폴더');
   assert.deepEqual((await tool('tgb_library_find',{query:'버린자료'})).rows,[]);assert.deepEqual((await tool('tgb_library_find',{query:'휴지통폴더속'})).rows,[],'휴지통 폴더에 든 자료');
   assert.deepEqual((await tool('tgb_library_find',{query:'남의자료'})).rows,[]);assert.deepEqual((await tool('tgb_library_find',{query:'폴더밖'})).rows.map(r=>[r.name,r.path]),[['폴더밖.hwp',null]]);
   await assert.rejects(tool('tgb_library_find',{}),/BAD_INPUT/);
  });
  await t.test('file and download count: just under and over 10 MB, 30 MB a day, link after that',async()=>{
   const id=await doc('받을자료.pdf',top,{file:'drivefile_download_01',size:5000});
   const info=await tool('tgb_library_file',{id});assert.deepEqual([info.file.drive_file_id,info.file.name,info.file.size,info.file.path,info.take],['drivefile_download_01','받을자료.pdf',5000,'가상폴더',undefined]);
   assert.deepEqual((await sql('select count(*)::int n from public.app_tg_bot_downloads'))[0].n,0,'물어보기만 하면 세지 않는다');
   const over=await tool('tgb_library_file',{id,take:10485761});assert.deepEqual([over.take.ok,over.take.why],[false,'FILE_LIMIT']);
   const ok=await tool('tgb_library_file',{id,take:10485760});assert.deepEqual([ok.take.ok,ok.take.used],[true,10485760]);
   await tool('tgb_library_file',{id,take:10485760});const edge=await tool('tgb_library_file',{id,take:10485760});assert.deepEqual([edge.take.ok,edge.take.used],[true,31457280],'꼭 30 MB까지');
   const day=await tool('tgb_library_file',{id,take:1});assert.deepEqual([day.take.ok,day.take.why,day.take.used],[false,'DAY_LIMIT',31457280]);
   assert.deepEqual(await sql('select bytes::int,files from public.app_tg_bot_downloads'),[{bytes:31457280,files:3}]);
   await sql("update public.app_tg_bot_downloads set day = day - 1");assert.equal((await tool('tgb_library_file',{id,take:100})).take.ok,true,'날이 바뀌면 다시');
   for(const bad of [strangerDoc,(await sql("select id from public.app_documents where file_name='버린자료.pdf'"))[0].id,(await sql("select id from public.app_documents where file_name='휴지통폴더속.pdf'"))[0].id])await assert.rejects(tool('tgb_library_file',{id:bad,take:10}),/NOT_FOUND/);
   const nofile=await doc('파일없음',top,{file:null});assert.equal((await tool('tgb_library_file',{id:nofile})).file.drive_file_id,null);await assert.rejects(tool('tgb_library_file',{id:nofile,take:10}),/NOT_FOUND/);
   await assert.rejects(tool('tgb_library_file',{}),/BAD_INPUT/);await assert.rejects(tool('tgb_library_file',{id,note_id:id,index:0}),/BAD_INPUT/);
   await assert.rejects(as('authenticated',OWNER,'select * from public.app_tg_bot_downloads'),{code:'42501'});await assert.rejects(as('authenticated',OWNER,"select private.app_tgb_download_take($1,10)",[WS_B]),/NOT_ALLOWED/);
  });
  await t.test('upload: plan saves nothing and numbers same names, save makes one row and one log, twice is one row',async()=>{
   await doc('보고.pdf',top);const rowsBefore=(await sql('select count(*)::int n from public.app_documents'))[0].n;
   const plan=await tool('tgb_library_file_add',{plan:true,folder_id:top,names:['보고.pdf','보고.pdf','새파일.jpg','이름만']});
   assert.deepEqual(plan.names,['보고 (2).pdf','보고 (3).pdf','새파일.jpg','이름만']);assert.deepEqual([plan.folder.drive_folder_id,plan.folder.path,plan.size_limit],['drivefolder_top_0001','가상폴더',8388608]);
   assert.equal((await sql('select count(*)::int n from public.app_documents'))[0].n,rowsBefore,'계획은 저장 0건');assert.equal((await sql('select count(*)::int n from public.test_log'))[0].n,0);
   assert.deepEqual((await tool('tgb_library_file_add',{plan:true,names:['폴더밖.hwp']})).names,['폴더밖 (2).hwp'],'폴더 밖 자료끼리도');
   const saved=await tool('tgb_library_file_add',{folder_id:top,file_id:'drivefile_upload_0001',name:'보고.pdf',mime:'application/pdf',size:8388608});
   assert.deepEqual([saved.again,saved.document.name,saved.document.title,saved.document.folder_id],[false,'보고 (2).pdf','보고 (2).pdf',top],'저장 때도 번호를 다시 본다');
   const row=(await sql('select workspace_id,visibility,uploaded_by,file_size::int,reclassify_needed,drive_url from public.app_documents where id=$1',[saved.document.id]))[0];
   assert.deepEqual(row,{workspace_id:WS_A,visibility:'private',uploaded_by:OWNER,file_size:8388608,reclassify_needed:true,drive_url:'https://drive.google.com/file/d/drivefile_upload_0001/view'});
   assert.deepEqual(await sql('select tool,kind,action,target_id from public.test_log'),[{tool:'tgb_library_file_add',kind:'document',action:'create',target_id:saved.document.id}]);
   const again=await tool('tgb_library_file_add',{folder_id:top,file_id:'drivefile_upload_0001',name:'보고.pdf',mime:'application/pdf',size:8388608});
   assert.deepEqual([again.again,again.document.id],[true,saved.document.id]);assert.equal((await sql('select count(*)::int n from public.test_log'))[0].n,1,'두 번 와도 한 줄');
   const loose=await tool('tgb_library_file_add',{file_id:'drivefile_upload_0002',name:'현장.jpg',mime:'image/jpeg',size:10,title:'가상 현장'});assert.deepEqual([loose.document.folder_id,loose.document.title],[null,'가상 현장']);
   await assert.rejects(tool('tgb_library_file_add',{file_id:'drivefile_upload_0003',name:'큰파일.zip',mime:'application/zip',size:8388609}),/TOO_LARGE/);
   await assert.rejects(tool('tgb_library_file_add',{folder_id:trashed,file_id:'drivefile_upload_0004',name:'a.txt',mime:'text/plain',size:1}),/NOT_FOUND/);
   await assert.rejects(tool('tgb_library_file_add',{folder_id:strangerFolder,plan:true,names:['a.txt']}),/NOT_FOUND/);
   for(const bad of [{file_id:'short',name:'a.txt',mime:'text/plain',size:1},{file_id:'drivefile_upload_0005',name:'a/b.txt',mime:'text/plain',size:1},{file_id:'drivefile_upload_0005',name:'a.txt',mime:'plain',size:1},{file_id:'drivefile_upload_0005',name:'a.txt',mime:'text/plain'},{plan:true,names:[]},{plan:true,names:['a.txt'],file_id:'drivefile_upload_0005'}])await assert.rejects(tool('tgb_library_file_add',bad),/BAD_INPUT/);
   assert.equal((await sql("select count(*)::int n from public.app_documents where file_id like 'drivefile_upload_%'"))[0].n,2,'거절된 것은 0건');
  });

  let nf,nsub,locked,lockedSub,lockedNote,openNote;
  await t.test('notes: folders, recent list, locked folders and trash left out',async()=>{
   nf=await nfolder('가상노트폴더');nsub=await nfolder('가상노트하위',nf);locked=await nfolder('잠근폴더');lockedSub=await nfolder('잠근하위',locked);await nfolder('남의노트폴더',null,WS_B);
   await sql('insert into public.test_locked values ($1)',[locked]);
   for(let i=1;i<=11;i++)await note(`가상노트${String(i).padStart(2,'0')}`,'본문 '+i,{folder:nf,at:`2026-12-${String(i).padStart(2,'0')}T00:00:00Z`});
   lockedNote=await note('잠근노트','비밀 글',{folder:lockedSub,at:'2026-12-20T00:00:00Z',files:[{drive_file_id:'drivefile_locked_001',file_name:'잠근첨부.pdf',mime_type:'application/pdf',size_bytes:10}]});
   await note('옛잠근노트','옛 글',{label:'잠근폴더'});await note('버린노트','x',{deleted:'2026-12-05T00:00:00Z'});await note('남의노트','x',{ws:WS_B});await note('정리함글','x',{kind:'basket'});
   await note('','첫 줄이 제목\n둘째 줄',{at:'2026-12-21T00:00:00Z'});
   const folders=await tool('tgb_note_folders');assert.deepEqual(folders.rows.map(r=>[r.name,r.folders,r.notes]),[['가상노트폴더',1,11]]);assert.equal(folders.total,1);
   const recent=await tool('tgb_notes_list');assert.equal(recent.total,12,'잠근 폴더·옛 잠근 이름·휴지통·남의 것·정리함 글은 없다');assert.deepEqual([recent.rows[0].title,recent.rows[0].folder,recent.rows[1].title,recent.rows[1].folder],['첫 줄이 제목',null,'가상노트11','가상노트폴더']);
   const inside=await tool('tgb_notes_list',{folder_id:nf,per:20});assert.deepEqual([inside.total,inside.pages,inside.rows.length,inside.rows[0].type,inside.rows[0].name,inside.rows[1].title,inside.folder.path],[12,2,12,'folder','가상노트하위','가상노트11','가상노트폴더']);
   assert.deepEqual((await tool('tgb_notes_list',{folder_id:nf,page:2})).rows.map(r=>r.title),['가상노트02','가상노트01']);
   assert.deepEqual(await tool('tgb_notes_list',{name:'잠근폴더'}),{found:0,near:[]});await assert.rejects(tool('tgb_notes_list',{folder_id:locked}),/LOCKED/);await assert.rejects(tool('tgb_notes_list',{folder_id:lockedSub}),/LOCKED/);
   assert.equal((await tool('tgb_notes_list',{name:'가상노트하위'})).folder.path,'가상노트폴더 › 가상노트하위');
  });
  await t.test('note open: body pages, counts of what letters do not show, attachments, locked and title lookup',async()=>{
   const doc1={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'글',marks:[{type:'strong'}]}]},{type:'table',content:[]},{type:'table',content:[]},{type:'photo_row',content:[{type:'image',attrs:{}},{type:'image',attrs:{}}]},{type:'image',attrs:{}},{type:'file',attrs:{name:'a'}},{type:'record_embed',attrs:{}}]};
   openNote=await note('가상회의 준비','가'.repeat(6500),{folder:nf,doc:doc1,at:'2026-12-22T00:00:00Z',files:[{drive_file_id:'drivefile_note_0001',file_name:'첨부1.pdf',mime_type:'application/pdf',size_bytes:1234},{file_name:'번호없음.txt'}]});
   const a=(await tool('tgb_note_open',{id:openNote})).note;
   assert.deepEqual([a.title,a.folder,a.page,a.pages,a.length,a.text.length,a.blocks,a.attachment_count],['가상회의 준비','가상노트폴더',1,3,6500,3000,{table:2,image:3,file:1,record_embed:1},2]);
   assert.deepEqual(a.attachments,[{index:0,name:'첨부1.pdf',size:1234,has_file:true},{index:1,name:'번호없음.txt',size:null,has_file:false}]);
   assert.equal((await tool('tgb_note_open',{id:openNote,page:3})).note.text.length,500);assert.equal((await tool('tgb_note_open',{id:openNote,page:4})).note.text,null);
   assert.equal((await tool('tgb_note_open',{title:'가상회의 준비'})).note.id,openNote);assert.equal((await tool('tgb_note_open',{title:'첫 줄이 제목'})).note.blocks.table,undefined);
   await note('가상회의 준비','다른 글',{at:'2026-12-23T00:00:00Z'});const many=await tool('tgb_note_open',{title:'가상회의 준비'});assert.equal(many.found,2);assert.deepEqual(many.choices.map(c=>c.folder),[null,'가상노트폴더']);
   const near=await tool('tgb_note_open',{title:'가상노트0'});assert.equal(near.found,0);assert.equal(near.near.length,6);
   assert.deepEqual(await tool('tgb_note_open',{title:'잠근노트'}),{found:0,near:[]},'잠근 폴더의 노트는 제목으로 찾아지지 않는다');await assert.rejects(tool('tgb_note_open',{id:lockedNote}),/LOCKED/);
   await assert.rejects(tool('tgb_library_file',{note_id:lockedNote,index:0}),/LOCKED/);
   const att=await tool('tgb_library_file',{note_id:openNote,index:0,take:1234});assert.deepEqual([att.file.kind,att.file.drive_file_id,att.file.name,att.take.ok],['note_attachment','drivefile_note_0001','첨부1.pdf',true]);
   await assert.rejects(tool('tgb_library_file',{note_id:openNote,index:5}),/NOT_FOUND/);await assert.rejects(tool('tgb_library_file',{note_id:openNote,index:1,take:5}),/NOT_FOUND/);
   const trashedNote=(await sql("select id from public.app_notes where title='버린노트'"))[0].id;await assert.rejects(tool('tgb_note_open',{id:trashedNote}),/NOT_FOUND/);
   await assert.rejects(tool('tgb_note_open',{}),/BAD_INPUT/);await assert.rejects(tool('tgb_note_open',{id:openNote,title:'x'}),/BAD_INPUT/);
  });
  await t.test('owner only: another workspace sees its own, no bot key is refused, anon and service role cannot run',async()=>{
   const other=await tool('tgb_library_list',{},{sub:STRANGER});assert.deepEqual(other.rows.map(r=>r.name),['남의폴더']);
   assert.deepEqual((await tool('tgb_notes_list',{},{sub:STRANGER})).rows.map(r=>r.title),['남의노트']);await assert.rejects(tool('tgb_note_open',{id:openNote},{sub:STRANGER}),/NOT_FOUND/);
   await assert.rejects(tool('tgb_library_file',{id:strangerDoc}),/NOT_FOUND/);
   for(const name of TOOLS){await assert.rejects(tool(name,{},{client:''}),/NOT_ALLOWED/,name+' 일반 로그인 열쇠');for(const role of ['anon','service_role'])await assert.rejects(tool(name,{},{role,sub:''}),{code:'42501'},name+' '+role);}
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});
