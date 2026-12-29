// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// AI 연결로 사업 보고 올리기 + 조직 기록 2만 자(20270117000000_mcp_report_add, 요청 #5413, 설계 docs/design/record-inlets.md).
// 바탕: 쓰기 입구·문지기·기록·되돌리기·보고 몸통은 저장소 migration의 마지막 원문, 앱 표는 최소 모양.
// 지킬 것: 모자라거나 애매하면 만들지 않음(기록 줄도 없음), 앱 새 보고와 같은 칸, 두 번 보내도 하나, 남의 사업·보관한 사업 안 보임, 되돌리면 휴지통, 봇 도구 그대로, 짝 rollback.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,PROJECT_A,PROJECT_B,ORG_A} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270117000000',name='mcp_report_add',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CLAUDE='31000000-0000-4000-8000-0000000000c1',PHOTO='31000000-0000-4000-8000-0000000000c3',BOT='31000000-0000-4000-8000-0000000000b1',UNKNOWN='31000000-0000-4000-8000-0000000000c9';
const SESSION='40000000-0000-4000-8000-000000000002',SESSION_B='40000000-0000-4000-8000-000000000003';
const S2='27000000-0000-4000-8000-000000000002',S3='27000000-0000-4000-8000-000000000003',OLDS='27000000-0000-4000-8000-000000000004';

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
const logCheck=kind=>cut(kind==='action'?BOTF:kind==='tool'?'20270110000000_mcp_library_add.sql':'20261229090000_cloth_care_mcp.sql',`alter table public.app_mcp_write_log add constraint app_mcp_write_log_${kind}_check`,';');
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
  alter table public.app_spaces add column if not exists name text, add column if not exists parent_id uuid references public.app_spaces(id), add column if not exists status text not null default 'active',
    add column if not exists metadata jsonb not null default '{"project_system":"v2"}', add column if not exists deleted_at timestamptz;
  ${owner('app_spaces','sp_owner')} grant select on public.app_spaces to authenticated;
  create table public.app_profiles(user_id uuid primary key, meeting_name_sorts jsonb);
  alter table public.app_profiles enable row level security; create policy pr_own on public.app_profiles for all to authenticated using (user_id = (select auth.uid()));
  grant select, update on public.app_profiles to authenticated;
  alter table public.app_meetings alter column id set default gen_random_uuid(), add column activity_kind text not null default 'meeting', add column project_id uuid, add column business_area_id uuid,
    add column business_area_none boolean not null default false, add column series_name text, add column round_no integer, add column meeting_at timestamptz, add column notes text, add column transcript_text text,
    add column result_status text, add column finalized_at timestamptz, add column created_at timestamptz not null default now(), add column updated_at timestamptz not null default clock_timestamp(), add column deleted_at timestamptz;
  ${owner('app_meetings','m_owner')} grant select, insert, update, delete on public.app_meetings to authenticated;
  create function private.t_soft() returns trigger language plpgsql security definer set search_path = '' as $f$ begin update public.app_meetings set deleted_at = pg_catalog.now() where id = old.id; return null; end $f$;
  create trigger app_meetings_a_trash_before_delete before delete on public.app_meetings for each row execute function private.t_soft();
  create table public.app_suborganization_updates(id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.app_suborganizations(id), raw_text text not null check (length(raw_text) between 1 and 20000),
    doc jsonb, one_line text, occurred_at timestamptz not null default now(), created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz, deleted_at timestamptz);
  alter table public.app_suborganization_updates enable row level security;
  create policy ou_owner on public.app_suborganization_updates for all to authenticated using (exists (select 1 from public.app_suborganizations o where o.id = organization_id and private.app_is_workspace_owner(o.workspace_id)));
  grant select, insert, update, delete on public.app_suborganization_updates to authenticated; grant select on public.app_suborganizations to authenticated;
  create function private.app_mcp_w_diary_locked() returns boolean language sql stable security invoker set search_path = '' as $$ select false $$;
  alter table public.app_suborganizations add column if not exists deleted_at timestamptz, add column if not exists name text;
  ${[['private.app_mcp_arg','(text, integer)'],['private.app_mcp_uuid','(text)'],['private.app_mcp_words','(text)'],['private.app_mcp_hit','(text, text[])'],['private.app_mcp_page','(text, integer)'],
    ['private.app_mcp_w_text','(jsonb, text, integer, boolean)'],['private.app_mcp_w_version','(jsonb)'],['private.app_mcp_w_day','(jsonb)'],['private.app_mcp_w_keys','(jsonb, text[])'],
    ['private.app_mcp_w_note_blocked','(jsonb, boolean, jsonb)'],['private.app_mcp_tgb_read_tools','()'],['private.app_mcp_bot_write_tools','()'],['private.app_mcp_write_ext_tools','()'],
    ['private.app_mcp_write_check','(boolean)'],['private.app_mcp_write_gate','(text)'],['private.app_mcp_write_note','(uuid, text, text, uuid, date, text, jsonb, integer, integer, timestamptz)'],
    ['private.app_mcp_write_ext','(text, jsonb)'],['public.app_mcp_write','(text, jsonb)'],['private.app_mcp_w_pick','(jsonb, text, text[])'],['private.app_mcp_w_report_body','(uuid, text, jsonb)'],['private.app_mcp_w_tgb_report_add','(jsonb)'],['public.app_mcp_write_undo','(uuid)']].map(a=>last(...a)).join('\n')}
  insert into supabase_migrations.schema_migrations(version, name) values ('20261226000000', 'tg_bot_db'), ('20261226060000', 'tgb_commitment_close_open'),
    ('20261211080000', 'note_properties'), ('20261218091000', 'note_folder_life'), ('20261218100000', 'document_trash_db'), ('20261226020000', 'tg_bot_browse'), ('20261229090000', 'cloth_care_mcp'), ('20270116000000', 'no_one_line');
  insert into public.app_operator_features values ('${WS_A}', 'mcp_write'), ('${WS_A}', 'full_app'), ('${WS_A}', 'tg_bot'), ('${WS_B}', 'mcp_write'), ('${WS_B}', 'full_app');
  insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on) values
    ('${WS_A}', '${CLAUDE}', 'claude', 'Claude', 'https://claude.example.test/cb', 'general', true, true),
    ('${WS_A}', '${PHOTO}', 'muse_photo', 'Muse photo', 'https://muse.example.test/cb', 'photo', true, false),
    ('${WS_A}', '${BOT}', 'tgbot', 'bot', 'https://bot.example.test/cb', 'bot', true, true),
    ('${WS_B}', '${CLAUDE}', 'claude', 'Claude', 'https://claude.example.test/cb', 'general', true, true);`;

const seed=`
  update public.app_spaces set name='가상 사업' where id='${PROJECT_A}'; update public.app_spaces set name='남의 사업' where id='${PROJECT_B}';
  insert into public.app_spaces(id,workspace_id,name,parent_id,status) select x.id::uuid,'${WS_A}',x.name,x.parent::uuid,x.status from (values ('${S2}','겹친 이름','${PROJECT_A}','active'),('${S3}','겹친 이름',null,'active'),('${OLDS}','옛 사업',null,'archived')) x(id,name,parent,status);
  update public.app_suborganizations set name='가상지부' where id='${ORG_A}';
  insert into public.app_meetings(workspace_id,title,series_name,meeting_at) values ('${WS_A}','가상 정기 회의','가상 정기 회의',now()-interval '30 days');`;
const CATALOG=`
  select 'f' as k, p.oid::regprocedure::text as n, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') as d from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
  union all select 'c', c.conrelid::regclass::text || c.conname, pg_get_constraintdef(c.oid) from pg_constraint c where c.connamespace = 'public'::regnamespace
  union all select 'p', p.polrelid::regclass::text || p.polname, coalesce(pg_get_expr(p.polqual, p.polrelid), '') from pg_policy p
  union all select 't', c.relname::text, c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  union all select 'm', version, name from supabase_migrations.schema_migrations order by 1, 2, 3`;

test('mcp report add db: ask back, save like the app, once, undo to trash, org text limit, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-report-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  const key=(client,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION});
  const normal=(sub=OWNER)=>({sub,role:'authenticated',session_id:sub===STRANGER?SESSION_B:SESSION});
  const w=(tool,args,claims=key(CLAUDE))=>as('authenticated',claims,'select public.app_mcp_write($1,$2::jsonb) r',[tool,JSON.stringify(args)]).then(r=>r[0].r.result);
  const undo=(id,claims=normal())=>as('authenticated',claims,'select public.app_mcp_write_undo($1) r',[id]);
  const refuse=(p,msg)=>assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});
  const n=async()=>(await pool.query('select (select count(*) from public.app_meetings)::int m,(select count(*) from public.app_mcp_write_log)::int l')).rows[0];
  const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 minutes'");
  const pair=async k=>read('docs/'+stem+'.'+k);
  const good={project:'가상 사업',day:'2026-12-20',title:'가상 정기 회의',body:'첫 줄\n\n- 둘째 줄'};

  // 적용 전: 도구 없음, 조직 기록 4,000자.
  await refuse(w('web2_report_add',good),'NOT_ALLOWED');
  await refuse(w('web2_org_record_add',{organization:'가상지부',text:'가'.repeat(4001)}),'BAD_INPUT');
  const start=await catalog(),pre=await readOnly(await pair('precheck.sql'));
  assert.deepEqual(pre.filter(r=>r.value==='아니오').map(r=>r.item),[]);
  {const d=await run('dry-run','101');assert.equal(d.ok,true,d.summary);assert.deepEqual(await catalog(),start);}
  {const a=await run('apply','102');assert.equal(a.ok,true,a.summary);}
  assert.deepEqual((await readOnly(await pair('postcheck.sql'))).filter(r=>r.value==='아니오').map(r=>r.item),[]);
  assert.equal((await run('apply','103')).ok,false);

  await t.test('ask back: missing, unknown, twin, archived, other workspace and similar title save nothing and log nothing',async()=>{
   const before=await n();
   assert.deepEqual((await w('web2_report_add',{})).missing,['project','day','title','body']);
   assert.deepEqual(await w('web2_report_add',{...good,day:undefined,title:undefined}),{ok:false,kind:'report',need:'missing',missing:['day','title']});
   const near=await w('web2_report_add',{...good,project:'가상'});assert.equal(near.need,'project');assert.deepEqual(near.choices.map(c=>c.name),['가상 사업']);
   const twin=await w('web2_report_add',{...good,project:'겹친 이름'});assert.deepEqual(twin.choices.map(c=>c.name).sort(),['가상 사업 › 겹친 이름','겹친 이름']);
   for(const project of ['남의 사업',PROJECT_B,'옛 사업',OLDS]){const r=await w('web2_report_add',{...good,project});assert.equal(r.ok,false,project);assert.doesNotMatch(JSON.stringify(r),/남의|옛 사업/);}
   const like=await w('web2_report_add',{...good,title:'정기 회의'});assert.equal(like.need,'title');assert.deepEqual(like.similar,['가상 정기 회의']);
   assert.deepEqual(await n(),before);
   for(const bad of [{...good,day:'12/20'},{...good,kind:'oneline'},{...good,extra:1},{...good,new_title:'x'},{...good,body:'가'.repeat(20001)}])await refuse(w('web2_report_add',bad),'BAD_INPUT');
   assert.deepEqual(await n(),before);
   await refuse(w('web2_report_add',good,key(BOT)),'NOT_ALLOWED');await refuse(w('web2_report_add',good,normal()),'NOT_ALLOWED');
  });

  await t.test('save: same columns as a new report in the app, kept once, area may be a sub item, kinds, new title',async()=>{
   const made=await w('web2_report_add',good);assert.deepEqual([made.ok,made.kind,made.action,made.day,made.area],[true,'report','create','2026-12-20','가상 사업']);
   const row=(await pool.query('select * from public.app_meetings where id=$1',[made.id])).rows[0];
   assert.deepEqual([row.workspace_id,row.activity_kind,row.project_id,row.business_area_id,row.business_area_none,row.title,row.series_name,row.notes,row.transcript_text,row.result_status,row.created_by,row.meeting_at.toISOString()],
    [WS_A,'meeting',null,PROJECT_A,false,'가상 정기 회의','가상 정기 회의','',good.body,'final',OWNER,'2026-12-20T01:00:00.000Z']);assert.ok(row.finalized_at);
   const again=await w('web2_report_add',good);assert.deepEqual([again.already,again.id],[true,made.id]);
   const sub=await w('web2_report_add',{project:S2,day:'2026-12-21',title:'처음 쓰는 이름',body:'가'.repeat(20000),kind:'policy'});
   assert.deepEqual((await pool.query('select activity_kind,business_area_id,length(transcript_text) n from public.app_meetings where id=$1',[sub.id])).rows[0],{activity_kind:'policy',business_area_id:S2,n:20000});
   assert.equal((await w('web2_report_add',{...good,title:'정기 회의',new_title:true})).name,'정기 회의');
   await age();
   // 되돌리기: 위임 열쇠·남은 거절, 고친 보고는 CHANGED, 아니면 휴지통.
   const log=async id=>(await pool.query("select id from public.app_mcp_write_log where target_id=$1 and action='create'",[id])).rows[0].id;
   await refuse(undo(await log(made.id),key(CLAUDE)),'NOT_ALLOWED');await refuse(undo(await log(made.id),normal(STRANGER)),'NOT_FOUND');
   await undo(await log(made.id));assert.ok((await pool.query('select deleted_at from public.app_meetings where id=$1',[made.id])).rows[0].deleted_at);
   await refuse(undo(await log(made.id)),'NOT_FOUND');
   await pool.query('update public.app_meetings set updated_at=clock_timestamp() where id=$1',[sub.id]);
   await refuse(undo(await log(sub.id)),'CHANGED');
   await age();
  });

  await t.test('organization record: 20,000 letters like the app; bot report tool unchanged',async()=>{
   const a=await w('web2_org_record_add',{organization:'가상지부',text:'가'.repeat(20000)});assert.equal(a.ok,true);
   await refuse(w('web2_org_record_add',{organization:'가상지부',text:'가'.repeat(20001)}),'BAD_INPUT');
   assert.equal((await w('web2_org_record_edit',{record_id:a.id,base_version:a.version,text:'나'.repeat(20000)})).action,'edit');
   await age();
   const b=await w('tgb_report_add',{name:'가상 정기 회의',body:'봇 글',msg:7},key(BOT));assert.equal(b.ok,true);
   assert.deepEqual((await pool.query('select activity_kind,business_area_id from public.app_meetings where id=$1',[b.id])).rows[0],{activity_kind:'meeting',business_area_id:null});
   await refuse(w('tgb_report_add',{name:'가상 정기 회의',body:'x',msg:8,area_id:PROJECT_A},key(BOT)),'BAD_INPUT');
  });

  await pool.query(await pair('rollback.sql'));
  const strip=rows=>rows.filter(r=>r.n!=='app_mcp_write_logapp_mcp_write_log_tool_check');
  assert.deepEqual(strip(await catalog()),strip(start));
  await refuse(w('web2_report_add',good),'NOT_ALLOWED');
  assert.equal((await run('apply','104')).ok,true); // 되돌린 뒤 다시 적용할 수 있다
 }finally{await closePool(pool);await cluster.stop();}
});
