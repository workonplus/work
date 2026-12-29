// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜 클라이언트 id·가상 폴더·지어낸 파일 id).
// 업무 자료에 바로 올리기(20270110000000_mcp_library_add, 설계 docs/design/mcp-claude-write.md 15절).
// 바탕: 쓰기 입구·문지기·기록·되돌리기·연결 표·자료 휴지통 트리거는 저장소 migration의 마지막 원문 그대로, 앱 표는 최소 모양.
// 지킬 것: 승인형 workflow 흐름, 위임 열쇠·주인·기능·스위치·봇 거절, 저장 함수는 서버 키만·기록 한 줄에 한 번만, 폴더 짐작 안 함, 두 번 올려도 자료 하나, 하루 상한은 첨부와 함께, 되돌리면 휴지통, 짝 rollback.
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {readdirSync,readFileSync} from 'node:fs';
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
const version='20270110000000',name='mcp_library_add',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CLAUDE='31000000-0000-4000-8000-0000000000c1',PHOTO='31000000-0000-4000-8000-0000000000c3',BOT='31000000-0000-4000-8000-0000000000b1',UNKNOWN='31000000-0000-4000-8000-0000000000c9';
const SESSION='40000000-0000-4000-8000-000000000002',SESSION_B='40000000-0000-4000-8000-000000000003';
const F=n=>`27000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const TOP=F(1),SUB=F(2),TOP2=F(3),SUB2=F(4),GONE=F(5),THEIRS=F(6),INBOX=F(7);

const DIR=new URL('../../supabase/migrations/',import.meta.url);
const files=readdirSync(DIR).filter(f=>f.endsWith('.sql')&&f<version).sort(),text=new Map();
const src=f=>{if(!text.has(f))text.set(f,readFileSync(new URL(f,DIR),'utf8'));return text.get(f);};
// 저장소에 있는 그 함수의 마지막 원문 + 운영과 같은 실행권(authenticated만).
function last(fname,sig){
 const re=new RegExp('create (?:or replace )?function '+fname.replace('.','\\.')+'\\(','g');
 for(const f of [...files].reverse()){const all=[...src(f).matchAll(re)];if(!all.length)continue;
  const i=all.at(-1).index,a=src(f).indexOf('$$',i),b=src(f).indexOf('$$',a+2)+2;
  return src(f).slice(i,b).replace(/^create function/,'create or replace function')+`;\nrevoke all on function ${fname}${sig} from public, anon, service_role; grant execute on function ${fname}${sig} to authenticated;`;}
 throw new Error('no source for '+fname);
}
const cut=(f,from,to)=>{const s=src(f),i=s.indexOf(from);assert.ok(i>=0,from);const j=s.indexOf(to,i);assert.ok(j>i,to);return s.slice(i,j+to.length);};
const BOTF='20261226000000_tg_bot_db.sql',CLI='20261217180000_mcp_clients.sql',NTP='20261211080000_note_properties.sql';
const logCheck=kind=>cut(kind==='action'?BOTF:'20261229090000_cloth_care_mcp.sql',`alter table public.app_mcp_write_log add constraint app_mcp_write_log_${kind}_check`,';');
const owner=(table,pol)=>`alter table public.${table} enable row level security;
  create policy ${pol} on public.${table} for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));`;
const prereq=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres; grant service_role to postgres; grant anon to postgres;
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.jwt() to anon, authenticated, service_role;
  create table auth.sessions(id uuid primary key, user_id uuid not null, created_at timestamptz not null default now());
  insert into auth.sessions values ('${SESSION}', '${OWNER}', now() - interval '1 hour'), ('${SESSION_B}', '${STRANGER}', now() - interval '1 hour');
  create table public.app_operator_features(workspace_id uuid not null, feature text not null, primary key (workspace_id, feature));
  alter table public.app_operator_features enable row level security;
  revoke all on table public.app_operator_features from public, anon, authenticated, service_role;
  create function private.app_workspace_has_feature(p_workspace uuid, p_feature text) returns boolean language sql stable security definer set search_path = '' as $$
    select p_workspace is not null and p_feature is not null and private.app_is_workspace_owner(p_workspace)
       and exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = p_feature) $$;
  revoke all on function private.app_workspace_has_feature(uuid, text) from public, anon, service_role;
  grant execute on function private.app_workspace_has_feature(uuid, text) to authenticated;
  create function private.app_mcp_note_locks() returns jsonb language sql stable security definer set search_path = '' as
    $$ select coalesce(nullif(current_setting('test.note_locks', true), ''), '{}')::jsonb $$;
  grant execute on function private.app_mcp_note_locks() to authenticated;
  ${cut(CLI,'create table public.app_mcp_clients (',"'client_id', '') = '');").replace(/create policy app_mcp_clients_owner_update[\s\S]*$/,'')}
  ${cut(BOTF,'alter table public.app_mcp_clients drop constraint app_mcp_clients_kind_check;',"where kind = 'bot';")}
  create table public.app_mcp_write_log(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    called_at timestamptz not null default now(), tool text not null, kind text not null, target_id uuid, target_day date, action text not null,
    chars_before integer, chars_after integer, after_version timestamptz, undone_at timestamptz, files jsonb, file_bytes bigint, client_key text not null);
  ${['tool','kind','action'].map(logCheck).join('\n')}
  create table public.app_mcp_write_before(log_id uuid primary key references public.app_mcp_write_log(id) on delete cascade,
    workspace_id uuid not null references public.app_workspaces(id) on delete cascade, created_at timestamptz not null default now(), vals jsonb not null);
  alter table public.app_mcp_write_log enable row level security;
  alter table public.app_mcp_write_before enable row level security;
  revoke all on table public.app_mcp_write_log, public.app_mcp_write_before from public, anon, authenticated, service_role;
  grant select on table public.app_mcp_write_log, public.app_mcp_write_before to authenticated;
  grant update (undone_at) on table public.app_mcp_write_log to authenticated;
  ${cut('20261128100000_mcp_claude_write.sql','create policy app_mcp_write_log_owner_select',';')}
  ${cut('20261128100000_mcp_claude_write.sql','create policy app_mcp_write_log_owner_update',';')}
  ${cut('20261128100000_mcp_claude_write.sql','create policy app_mcp_write_before_owner_select',';')}
  ${last('private.app_mcp_log_client_key','()').replace(/grant execute[^;]*;$/,'')}
  create trigger app_mcp_write_log_client_key before insert on public.app_mcp_write_log for each row execute function private.app_mcp_log_client_key();

  create table public.app_note_folders(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), parent_id uuid,
    name text not null, sort_order integer not null default 0, props_def jsonb, table_view jsonb);
  create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), kind text not null default 'note',
    title text, raw_text text, doc jsonb, metadata jsonb not null default '{}'::jsonb, attachments jsonb not null default '[]'::jsonb, journal_day date,
    ai_export_allowed boolean not null default true, occurred_at timestamptz not null default now(), parent_note_id uuid, deleted_at timestamptz,
    updated_at timestamptz not null default clock_timestamp());
  ${cut(NTP,'alter table public.app_notes add column props jsonb;',"\n);")}
  ${owner('app_note_folders','nf_owner')} ${owner('app_notes','n_owner')}
  create policy app_notes_trash_hidden on public.app_notes as restrictive for all to authenticated using (deleted_at is null) with check (deleted_at is null);
  revoke all on table public.app_notes, public.app_note_folders from anon, service_role;
  revoke insert, update, delete on table public.app_note_folders from authenticated;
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
  ${owner('app_library_folders','lf_owner')} ${owner('app_library_folder_items','li_owner')} ${owner('app_documents','task12a_owner_all')}
  create policy app_library_folders_trash_hidden on public.app_library_folders as restrictive for all to authenticated using (deleted_at is null) with check (deleted_at is null);
  create policy app_documents_trash_hidden on public.app_documents as restrictive for all to public using (deleted_at is null) with check (deleted_at is null);
  revoke all on public.app_library_folders, public.app_library_folder_items, public.app_documents from anon;
  ${cut('20261218100000_document_trash_db.sql','create function private.app_trash_document_before_delete()','execute function private.app_trash_document_before_delete();')}
  ${[['private.app_tgb_int','(jsonb, text, bigint, bigint, bigint)'],['private.app_tgb_lib_path','(uuid, uuid)'],['private.app_tgb_free_name','(uuid, uuid, text, text[])']].map(a=>last(...a)).join('\n')}
  ${[['private.app_mcp_arg','(text, integer)'],['private.app_mcp_uuid','(text)'],['private.app_mcp_words','(text)'],['private.app_mcp_hit','(text, text[])'],['private.app_mcp_page','(text, integer)'],
    ['private.app_mcp_w_text','(jsonb, text, integer, boolean)'],['private.app_mcp_w_version','(jsonb)'],['private.app_mcp_w_day','(jsonb)'],['private.app_mcp_w_keys','(jsonb, text[])'],
    ['private.app_mcp_w_note_blocked','(jsonb, boolean, jsonb)'],['private.app_mcp_tgb_read_tools','()'],['private.app_mcp_bot_write_tools','()'],['private.app_mcp_write_ext_tools','()'],
    ['private.app_mcp_write_check','(boolean)'],['private.app_mcp_write_gate','(text)'],['private.app_mcp_write_note','(uuid, text, text, uuid, date, text, jsonb, integer, integer, timestamptz)'],
    ['private.app_mcp_write_ext','(text, jsonb)'],['public.app_mcp_write','(text, jsonb)'],['public.app_mcp_write_undo_ext','(uuid)']].map(a=>last(...a)).join('\n')}
  insert into supabase_migrations.schema_migrations(version, name) values ('20261226000000', 'tg_bot_db'), ('20261226060000', 'tgb_commitment_close_open'),
    ('20261211080000', 'note_properties'), ('20261218091000', 'note_folder_life'), ('20261218100000', 'document_trash_db'), ('20261226020000', 'tg_bot_browse'), ('20261229090000', 'cloth_care_mcp');
  insert into public.app_operator_features values ('${WS_A}', 'mcp_write'), ('${WS_A}', 'full_app'), ('${WS_A}', 'tg_bot'), ('${WS_B}', 'mcp_write'), ('${WS_B}', 'full_app');
  insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on) values
    ('${WS_A}', '${CLAUDE}', 'claude', 'Claude', 'https://claude.example.test/cb', 'general', true, true),
    ('${WS_A}', '${PHOTO}', 'muse_photo', 'Muse photo', 'https://muse.example.test/cb', 'photo', true, false),
    ('${WS_A}', '${BOT}', 'tgbot', 'bot', 'https://bot.example.test/cb', 'bot', true, true),
    ('${WS_B}', '${CLAUDE}', 'claude', 'Claude', 'https://claude.example.test/cb', 'general', true, true);`;

const seed=`
  insert into public.app_library_folders(id, workspace_id, parent_id, name, drive_folder_id, deleted_at) values
    ('${TOP}', '${WS_A}', null, '가상 자료', 'pairedfolder001', null), ('${SUB}', '${WS_A}', '${TOP}', '회의', null, null),
    ('${TOP2}', '${WS_A}', null, '다른 자료', null, null), ('${SUB2}', '${WS_A}', '${TOP2}', '회의', null, null),
    ('${GONE}', '${WS_A}', null, '지운 폴더', null, now()), ('${THEIRS}', '${WS_B}', null, '남의 폴더', null, null), ('${INBOX}', '${WS_A}', null, '받는 곳', null, null);`;
const CATALOG=`
  select 'f' as k, p.oid::regprocedure::text as n, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') as d from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
  union all select 'c', c.conrelid::regclass::text || c.conname, pg_get_constraintdef(c.oid) from pg_constraint c where c.connamespace = 'public'::regnamespace
  union all select 'p', p.polrelid::regclass::text || p.polname, coalesce(pg_get_expr(p.polqual, p.polrelid), '') from pg_policy p
  union all select 't', c.relname::text, c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  union all select 'm', version, name from supabase_migrations.schema_migrations order by 1, 2, 3`;

test('mcp library add db: check, server-only save, repeat upload, caps, undo to trash, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-library-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prereq);await pool.query(seed);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const catalog=async()=>(await pool.query(CATALOG)).rows;
  async function as(role,claims,sql,params=[],locks=''){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true), set_config('test.note_locks',$3,true)",[claims?.sub||'',claims?JSON.stringify(claims):'',locks]);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client=CLAUDE,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION});
  const normal=(sub=OWNER)=>({sub,role:'authenticated',session_id:sub===STRANGER?SESSION_B:SESSION});
  const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 days'"); // 상한(1분 10번·하루 100번)이 다른 시험을 막지 않게
  const call=async(claims,tool,args,locks)=>{await age();return (await as('authenticated',claims,'select public.app_mcp_write($1,$2::jsonb) as r',[tool,JSON.stringify(args)],locks))[0].r;};
  const D='web2_library_add_drive_file',U='web2_library_add_file',SHA='sha256:'+'a'.repeat(64);
  const check=(tool,args,claims=key())=>call(claims,tool,args);
  const direct=(x={})=>({source:SHA,file_name:'가상.csv',mime_type:'text/csv',size_bytes:3,...x});
  const drv=id=>({source:'drive:'+id});
  let n=0;const file=(x={})=>({drive_file_id:'madeindrive'+(++n),file_name:'가상.csv',mime_type:'text/csv',size_bytes:3,source:SHA,...x});
  const commit=(log,f,folder=null,title=null,user=OWNER,role='service_role')=>as(role,null,'select public.app_mcp_library_commit($1,$2,$3::jsonb,$4,$5) as r',[log,user,JSON.stringify(f),folder,title]).then(r=>r[0].r);
  const undo=(id,claims=normal())=>as('authenticated',claims,'select public.app_mcp_write_undo_ext($1) as r',[id]).then(r=>r[0].r);
  const refuse=(p,msg)=>assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});
  const docs=async()=>(await pool.query('select d.*, i.folder_id from public.app_documents d left join public.app_library_folder_items i on i.document_id=d.id order by d.created_at, d.id')).rows;
  const start=await catalog();

  await t.test('pairs pass; dry-run changes nothing; apply once',async()=>{
   await refuse(check(D,drv('sourcefile0001')),'NOT_ALLOWED');
   assert.deepEqual((await readOnly(await read(`docs/${stem}.precheck.sql`))).filter(r=>r.value!=='예'),[]);
   await readOnly(await read(`docs/${stem}.snapshot.sql`));
   const dry=await run('dry-run','9901');assert.equal(dry.ok,true,dry.summary);assert.deepEqual(await catalog(),start);
   const ap=await run('apply','9902');assert.equal(ap.ok,true,ap.summary);assert.equal((await run('apply','9903')).ok,false);
   assert.deepEqual((await readOnly(await read(`docs/${stem}.postcheck.sql`))).filter(r=>r.value!=='예'),[]);
  });

  await t.test('check then save makes one private document in the folder; a log row is used once',async()=>{
   const c=await check(D,{...drv('sourcefile0001'),folder:'가상 자료 > 회의'});assert.equal(c.again,false);assert.deepEqual(c.folder,{id:SUB,path:'가상 자료 › 회의',drive_folder_id:null});assert.equal((await docs()).length,0);
   const f=file({source:'drive:sourcefile0001'}),r=await commit(c.log_id,f,SUB,'가상 제목');
   const [d]=await docs();assert.deepEqual([d.id,d.workspace_id,d.title,d.file_id,d.visibility,d.uploaded_by,d.folder_id,d.auto_classified],[r.id,WS_A,'가상 제목',f.drive_file_id,'private',OWNER,SUB,false]);assert.equal(r.folder,'가상 자료 › 회의');
   await refuse(commit(c.log_id,file()),'NOT_FOUND');assert.equal((await docs()).length,1);
   const log=(await pool.query('select * from public.app_mcp_write_log where id=$1',[c.log_id])).rows[0];assert.equal(log.target_id,r.id);assert.equal(Number(log.file_bytes),3);assert.doesNotMatch(JSON.stringify(log.files),/가상/);
   // 같은 이름은 번호, 제목이 없으면 파일 이름.
   const c2=await check(U,direct({folder:'가상 자료 › 회의'}));const r2=await commit(c2.log_id,file(),SUB);assert.equal(r2.file_name,'가상 (2).csv');assert.equal(r2.title,'가상 (2).csv');
  });

  await t.test('folder: never guesses',async()=>{
   assert.equal((await check(D,{...drv('sourcefile0002'),folder:'가상 자료'})).folder.drive_folder_id,'pairedfolder001');
   await refuse(check(D,{...drv('sourcefile0002'),folder:'회의'}),'AMBIGUOUS');
   for(const folder of ['지운 폴더','남의 폴더','없는 폴더','자료'])await refuse(check(D,{...drv('sourcefile0002'),folder}),'FOLDER_NOT_FOUND');
   const c=await check(D,drv('sourcefile0002'));for(const id of [GONE,THEIRS])await refuse(commit(c.log_id,file(),id),'FOLDER_NOT_FOUND');
   // 폴더를 안 정하면 폴더 밖(받는 폴더가 있으면 그 규칙대로), 정하면 받는 폴더 줄을 고쳐 쓴다.
   await pool.query(`create function public.test_inbox() returns trigger language plpgsql security definer as $f$ begin insert into public.app_library_folder_items(document_id,folder_id,workspace_id) values (new.id,'${INBOX}',new.workspace_id); return null; end $f$;
     create trigger test_inbox after insert on public.app_documents for each row execute function public.test_inbox()`);
   assert.equal((await commit(c.log_id,file())).folder,'받는 곳');
   const c2=await check(D,{...drv('sourcefile0003'),folder:'다른 자료'});assert.equal((await commit(c2.log_id,file(),TOP2)).folder,'다른 자료');
   await pool.query('drop trigger test_inbox on public.app_documents; drop function public.test_inbox()');
  });

  await t.test('repeat: a library file or the same source within 10 minutes returns the same document',async()=>{
   const c=await check(D,drv('sourcefile0010')),f=file({source:'drive:sourcefile0010'}),r=await commit(c.log_id,f);
   const again=async src=>(await as('authenticated',key(),'select public.app_mcp_write($1,$2::jsonb) as r',[D,JSON.stringify(drv(src))]))[0].r;
   for(const src of ['sourcefile0010',f.drive_file_id]){const g=await again(src);assert.equal(g.again,true);assert.equal(g.document.id,r.id);}
   assert.equal((await check(D,drv('sourcefile0010'))).again,false); // 시간이 지나면(시험은 이틀 전으로 돌림) 새로 올릴 수 있다
  });

  await t.test('gate: delegated key, owner, features, switches, bot; save is server key only',async()=>{
   const before=(await docs()).length;
   for(const claims of [normal(),key(UNKNOWN),key(BOT),key(PHOTO)])await refuse(check(D,drv('sourcefile0020'),claims),'NOT_ALLOWED');
   for(const role of ['anon','authenticated'])await assert.rejects(commit(F(99),file(),null,null,OWNER,role),/permission denied/);
   for(const feature of ['full_app','mcp_write']){const c=await check(D,drv('sourcefile0020'));await pool.query('delete from public.app_operator_features where workspace_id=$1 and feature=$2',[WS_A,feature]);
    await refuse(check(D,drv('sourcefile0020')),'NOT_ALLOWED');await pool.query('update public.app_mcp_write_log set called_at=now() where id=$1',[c.log_id]);await refuse(commit(c.log_id,file()),'NOT_ALLOWED');await pool.query('insert into public.app_operator_features values ($1,$2)',[WS_A,feature]);}
   for(const [col,msg] of [['write_on','WRITE_OFF'],['enabled','DISCONNECTED']]){const c=await check(D,drv('sourcefile0020'));await pool.query(`update public.app_mcp_clients set ${col}=false where client_id=$1 and workspace_id=$2`,[CLAUDE,WS_A]);
    await refuse(commit(c.log_id,file()),msg);await refuse(check(D,drv('sourcefile0020')),msg);await pool.query(`update public.app_mcp_clients set ${col}=true where client_id=$1 and workspace_id=$2`,[CLAUDE,WS_A]);}
   const c=await check(D,drv('sourcefile0020'));await refuse(commit(c.log_id,file(),null,null,STRANGER),'NOT_ALLOWED');
   await pool.query("update public.app_mcp_write_log set called_at=now()-interval '11 minutes' where id=$1",[c.log_id]);await refuse(commit(c.log_id,file()),'NOT_FOUND');
   assert.equal((await docs()).length,before);
  });

  await t.test('input and size limits; daily caps are shared with note attachments; 10 a minute',async()=>{
   for(const [tool,args] of [[D,{}],[D,drv('x')],[D,{source:SHA}],[D,{...drv('sourcefile0030'),workspace_id:WS_A}],[U,direct({file_name:'a/b'})],[U,direct({mime_type:'x'})],[U,direct({size_bytes:0})],[U,{source:SHA}]])await refuse(check(tool,args),'BAD_INPUT');
   await refuse(check(U,direct({size_bytes:8388609})),'TOO_LARGE');
   const big=await check(U,direct());await refuse(commit(big.log_id,file({size_bytes:8388609})),'TOO_LARGE');await refuse(commit(big.log_id,file({drive_file_id:'a b'})),'BAD_INPUT');
   const c=await check(D,drv('sourcefile0030'));await refuse(commit(c.log_id,file({size_bytes:104857601})),'TOO_LARGE');
   const raw=()=>as('authenticated',key(),'select public.app_mcp_write($1,$2::jsonb) as r',[D,JSON.stringify(drv('sourcefile0031'))]);
   // 노트 첨부 한 줄이 하루 상한을 채웠을 때(줄 하나를 첨부 기록 모양으로 바꿔 흉내)
   await age();const {log_id}=(await raw())[0].r;
   const fill=bytes=>pool.query("update public.app_mcp_write_log set tool='web2_attach_file', kind='note', files='[{}]', file_bytes=$2 where id=$1",[log_id,bytes]);
   await fill(1073741824);await assert.doesNotReject(raw());await fill(1073741825);await refuse(raw(),'RATE_LIMITED');
   await age();for(let i=0;i<10;i++)await raw();await refuse(raw(),'RATE_LIMITED');
  });

  await t.test('undo sends the document to trash even after auto tidy changed it; screen only; once',async()=>{
   const c=await check(D,drv('sourcefile0040')),r=await commit(c.log_id,file());await pool.query("update public.app_documents set title='정리됨', updated_at=clock_timestamp() where id=$1",[r.id]);
   await refuse(undo(c.log_id,key()),'NOT_ALLOWED');await refuse(undo(c.log_id,normal(STRANGER)),'NOT_FOUND');
   assert.equal((await undo(c.log_id)).kind,'document');
   const d=(await pool.query('select title, deleted_at from public.app_documents where id=$1',[r.id])).rows[0];assert.equal(d.title,'정리됨');assert.ok(d.deleted_at);
   await refuse(undo(c.log_id),'NOT_FOUND');
   const failed=await check(D,drv('sourcefile0041'));await refuse(undo(failed.log_id),'NOT_FOUND');
  });

  await t.test('rollback restores the starting catalog and keeps documents',async()=>{
   const before=JSON.stringify(await docs());await query(await read(`docs/${stem}.rollback.sql`));
   assert.deepEqual(await catalog(),start);assert.equal(JSON.stringify(await docs()),before);await refuse(check(D,drv('sourcefile0050')),'NOT_ALLOWED');
   await assert.rejects(query(await read(`docs/${stem}.rollback.sql`)),/ROLLBACK_BLOCKED/);assert.equal((await run('apply','9910')).ok,true);
  });
 }finally{await closePool(pool);await cluster.stop();}
});
