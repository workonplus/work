// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜 클라이언트 id·가상 폴더·지어낸 파일 id).
// AI 연결로 식사·식물 사진 기록 올리기(20270115000000_mcp_life_add, 설계 docs/design/mcp-claude-write.md 16절).
// 바탕: 쓰기 입구·문지기·기록·되돌리기·습관·기록 표와 트리거는 저장소 migration의 마지막 원문 그대로, 노트 표는 최소 모양.
// 지킬 것: 승인형 workflow 흐름, 위임 열쇠·주인·기능·스위치·봇 거절, 저장 함수는 서버 키만·기록 한 줄에 한 번만, 짐작해 저장하지 않음, 두 번 보내도 한 줄,
//   앱에서 손으로 넣은 것과 같은 모양(식물 더하기는 앱 계산과 견줌), 하루 상한은 첨부와 함께, 되돌리기, 짝 rollback.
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
import {placeEntry} from '../../app/note-timeline-model.mjs';
import {packPieces} from '../../app/note-timeline-pieces.mjs';
import {photoRefs,attRef,mealTotals} from '../../app/repeat-meal-model.mjs';
const version='20270115000000',name='mcp_life_add',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CLAUDE='31000000-0000-4000-8000-0000000000c1',PHOTO='31000000-0000-4000-8000-0000000000c3',BOT='31000000-0000-4000-8000-0000000000b1',UNKNOWN='31000000-0000-4000-8000-0000000000c9';
const SESSION='40000000-0000-4000-8000-000000000002',SESSION_B='40000000-0000-4000-8000-000000000003';
const F=n=>`27000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const MEAL=F(1),MEAL2=F(2),OLDMEAL=F(3),THEIRMEAL=F(4),ROOT=F(20),SUB=F(21),THEIRROOT=F(22),TREE=F(30),TWIN1=F(31),TWIN2=F(32),PAST=F(33),THEIRTREE=F(34),PLAIN=F(35);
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
// 표 묶음: 그 migration의 두 글자 사이 원문(표·색인·트리거·RLS·권한·정책).
const part=(f,from,to)=>{const s=src(f),i=s.indexOf(from);assert.ok(i>=0,from);const j=s.indexOf(to,i);assert.ok(j>i,to);return s.slice(i,j);};
const RPT='20261212110000_repeat_tracks.sql',BOTF='20261226000000_tg_bot_db.sql',CLI='20261217180000_mcp_clients.sql',NTP='20261211080000_note_properties.sql';
const logCheck=kind=>cut(kind==='action'?BOTF:kind==='kind'?'20261229090000_cloth_care_mcp.sql':'20270110000000_mcp_library_add.sql',`alter table public.app_mcp_write_log add constraint app_mcp_write_log_${kind}_check`,';');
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
    name text not null, sort_order integer not null default 0, props_def jsonb, table_view jsonb, timeline_def jsonb);
  create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), kind text not null default 'note',
    title text, raw_text text, doc jsonb, metadata jsonb not null default '{}'::jsonb, attachments jsonb not null default '[]'::jsonb, journal_day date,
    created_at timestamptz not null default now(), ai_export_allowed boolean not null default true, occurred_at timestamptz not null default now(), parent_note_id uuid, deleted_at timestamptz,
    updated_at timestamptz not null default clock_timestamp());
  ${cut(NTP,'alter table public.app_notes add column props jsonb;',"\n);")}
  ${owner('app_note_folders','nf_owner')} ${owner('app_notes','n_owner')}
  create policy app_notes_trash_hidden on public.app_notes as restrictive for all to authenticated using (deleted_at is null) with check (deleted_at is null);
  revoke all on table public.app_notes, public.app_note_folders from anon, service_role;
  revoke insert, update, delete on table public.app_note_folders from authenticated;
  alter table public.app_notes add constraint app_notes_raw_text_check check (case kind when 'note' then length(raw_text) <= 100000 else length(raw_text) <= 20000 and (length(raw_text) >= 1 or jsonb_array_length(attachments) >= 1) end);
  create unique index app_notes_journal_day_unique on public.app_notes (workspace_id, kind, journal_day) where journal_day is not null;
  ${last('private.app_repeat_data_ok','(text, jsonb)')} ${last('private.app_repeat_photo_ok','(jsonb)')}
  ${part(RPT,'create table public.app_repeat_tracks (','\ndo $$')}
  alter table public.app_repeat_entries drop constraint app_repeat_entries_photo_check; alter table public.app_repeat_entries add constraint app_repeat_entries_photo_check check (private.app_repeat_photo_ok(photo));
  ${part('20261212213000_repeat_track_reshape.sql','create function private.app_repeat_entry_kind_check()','-- 3) 모양 바꾸기')}
  ${part('20261213030000_repeat_track_trash.sql','alter table public.app_repeat_tracks add column deleted_at','-- 3) 휴지통에 든 항목은')}
  ${part('20261217030000_note_timeline.sql','create function private.app_note_timeline_shape_ok','-- 2) 폴더 기록 켜기')}
  ${part('20261220110000_note_timeline_pieces.sql','alter table public.app_note_timeline add column pieces','\ndo $$')}
  create function private.app_mcp_w_diary_locked() returns boolean language sql stable security definer set search_path = '' as $$ select coalesce(current_setting('test.diary_locked', true), '') = 'on' $$;
  grant execute on function private.app_mcp_w_diary_locked() to authenticated;
  ${[['private.app_tgb_int','(jsonb, text, bigint, bigint, bigint)'],['private.app_mcp_w_tgb_life_day','(jsonb, text)'],['private.app_mcp_w_tgb_plant_ctx','(uuid)']].map(a=>last(...a)).join('\n')}
  ${[['private.app_mcp_arg','(text, integer)'],['private.app_mcp_uuid','(text)'],['private.app_mcp_words','(text)'],['private.app_mcp_hit','(text, text[])'],['private.app_mcp_page','(text, integer)'],
    ['private.app_mcp_w_text','(jsonb, text, integer, boolean)'],['private.app_mcp_w_version','(jsonb)'],['private.app_mcp_w_day','(jsonb)'],['private.app_mcp_w_keys','(jsonb, text[])'],
    ['private.app_mcp_w_note_blocked','(jsonb, boolean, jsonb)'],['private.app_mcp_tgb_read_tools','()'],['private.app_mcp_bot_write_tools','()'],['private.app_mcp_write_ext_tools','()'],
    ['private.app_mcp_write_check','(boolean)'],['private.app_mcp_write_gate','(text)'],['private.app_mcp_write_note','(uuid, text, text, uuid, date, text, jsonb, integer, integer, timestamptz)'],
    ['private.app_mcp_write_ext','(text, jsonb)'],['public.app_mcp_write','(text, jsonb)'],['public.app_mcp_write_undo_ext','(uuid)']].map(a=>last(...a)).join('\n')}
  insert into supabase_migrations.schema_migrations(version, name) values ('20261226000000', 'tg_bot_db'), ('20261226060000', 'tgb_commitment_close_open'),
    ('20270110000000', 'mcp_library_add'), ('20261226040000', 'tg_bot_life'), ('20261220110000', 'note_timeline_pieces'), ('20261213120000', 'repeat_meal_photo_goal'), ('20261213030000', 'repeat_track_trash');
  insert into public.app_operator_features values ('${WS_A}', 'mcp_write'), ('${WS_A}', 'life'), ('${WS_A}', 'tg_bot'), ('${WS_B}', 'mcp_write'), ('${WS_B}', 'life');
  insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on) values
    ('${WS_A}', '${CLAUDE}', 'claude', 'Claude', 'https://claude.example.test/cb', 'general', true, true),
    ('${WS_A}', '${PHOTO}', 'muse_photo', 'Muse photo', 'https://muse.example.test/cb', 'photo', true, false),
    ('${WS_A}', '${BOT}', 'tgbot', 'bot', 'https://bot.example.test/cb', 'bot', true, true),
    ('${WS_B}', '${CLAUDE}', 'claude', 'Claude', 'https://claude.example.test/cb', 'general', true, true);`;

const PROPS=JSON.stringify([{id:'p_aaaaaaaa',name:'번호',type:'autonum',prefix:'P-',digits:3},{id:'p_bbbbbbbb',name:'심은 때',type:'date'},{id:'p_cccccccc',name:'보낸 사유',type:'select',options:[{id:'o_aaaaaa',name:'나눔'}]}]);
const seed=`
  insert into public.app_repeat_tracks(id, workspace_id, name, shape, sort, archived_at) values ('${MEAL}', '${WS_A}', '식사', 'meal', 1, null), ('${OLDMEAL}', '${WS_A}', '옛 식사', 'meal', 2, now()), ('${THEIRMEAL}', '${WS_B}', '남의 식사', 'meal', 1, null);
  insert into public.app_note_folders(id, workspace_id, parent_id, name, props_def, table_view) values ('${ROOT}', '${WS_A}', null, '식물', '${PROPS}', '{"life":"plants"}'), ('${SUB}', '${WS_A}', '${ROOT}', '베란다', null, null),
    ('${THEIRROOT}', '${WS_B}', null, '식물', '${PROPS}', '{"life":"plants"}');
  insert into public.app_notes(id, workspace_id, title, raw_text, metadata, props) values
    ('${TREE}', '${WS_A}', '가상 나무', '', '{"folder_id":"${SUB}"}', '{"p_aaaaaaaa":"P-001"}'), ('${TWIN1}', '${WS_A}', '쌍둥이풀', '', '{"folder_id":"${ROOT}"}', '{"p_aaaaaaaa":"P-002"}'),
    ('${TWIN2}', '${WS_A}', '쌍둥이풀', '', '{"folder_id":"${ROOT}"}', '{"p_aaaaaaaa":"P-003"}'), ('${PAST}', '${WS_A}', '보낸풀', '', '{"folder_id":"${ROOT}"}', '{"p_aaaaaaaa":"P-004","p_cccccccc":"o_aaaaaa"}'),
    ('${THEIRTREE}', '${WS_B}', '남의 나무', '', '{"folder_id":"${THEIRROOT}"}', '{"p_aaaaaaaa":"P-001"}'), ('${PLAIN}', '${WS_A}', '그냥 노트', '', '{}', null);`;
const CATALOG=`
  select 'f' as k, p.oid::regprocedure::text as n, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') as d from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
  union all select 'c', c.conrelid::regclass::text || c.conname, pg_get_constraintdef(c.oid) from pg_constraint c where c.connamespace = 'public'::regnamespace
  union all select 'p', p.polrelid::regclass::text || p.polname, coalesce(pg_get_expr(p.polqual, p.polrelid), '') from pg_policy p
  union all select 't', c.relname::text, c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  union all select 'm', version, name from supabase_migrations.schema_migrations order by 1, 2, 3`;

test('mcp life add db: meal and plant photo records — check, server-only save, no guessing, repeat, caps, undo, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-life-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prereq);await pool.query(seed);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const catalog=async()=>(await pool.query(CATALOG)).rows;
  async function as(role,claims,sql,params=[],locks='',diary=''){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true), set_config('test.note_locks',$3,true), set_config('test.diary_locked',$4,true)",[claims?.sub||'',claims?JSON.stringify(claims):'',locks,diary]);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client=CLAUDE,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION});
  const normal=(sub=OWNER)=>({sub,role:'authenticated',session_id:sub===STRANGER?SESSION_B:SESSION});
  const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 days'"); // 상한(1분 10번·하루 100번)이 다른 시험을 막지 않게
  const raw=async(tool,args,claims=key(),locks='',diary='')=>(await as('authenticated',claims,'select public.app_mcp_write($1,$2::jsonb) as r',[tool,JSON.stringify(args)],locks,diary))[0].r;
  const check=async(...a)=>{await age();return raw(...a);};
  const M='web2_meal_add',P='web2_plant_record_add';
  const sha=()=>'sha256:'+randomBytes(32).toString('hex');
  const today=(await pool.query("select to_char((now() at time zone 'Asia/Seoul')::date,'YYYY-MM-DD') d")).rows[0].d,D1='2026-03-01',D2='2026-03-02',D3='2026-03-03';
  const meal=(x={})=>({source:sha(),photos:1,size_bytes:10,day:D1,slot:'lunch',...x}),plant=(x={})=>({source:sha(),photos:1,size_bytes:10,day:D1,plant:'가상 나무',...x});
  const food=(name='가상볶음 1접시',kcal=420)=>({name,amount:'1인분',kcal,carb_g:50.5,protein_g:18,fat_g:15});
  let n=0;const file=(x={})=>({drive_file_id:'made-in-drive_'+(++n),file_name:'가상.jpg',mime_type:'image/jpeg',size_bytes:10,...x});
  const commit=(log,files,data,user=OWNER,role='service_role')=>as(role,null,'select public.app_mcp_life_commit($1,$2,$3::jsonb,$4::jsonb) as r',[log,user,JSON.stringify(files),JSON.stringify(data)]).then(r=>r[0].r);
  const eat=async(args={},files=[file()],data={items:[food()],estimated:true})=>{const c=await check(M,meal({photos:files.length,size_bytes:files.length*10,...args}));assert.ok(c.log_id,JSON.stringify(c));return {log:c.log_id,files,row:await commit(c.log_id,files,data)};};
  const grow=async(args={},files=[file()],data={})=>{const c=await check(P,plant({photos:files.length,size_bytes:files.length*10,...args}));assert.ok(c.log_id,JSON.stringify(c));return {log:c.log_id,files,row:await commit(c.log_id,files,data)};};
  const undo=(id,claims=normal())=>as('authenticated',claims,'select public.app_mcp_write_undo_ext($1) as r',[id]).then(r=>r[0].r);
  const refuse=(p,msg)=>assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});
  const all=async(sql,p=[])=>(await pool.query(sql,p)).rows,one=async(sql,p)=>(await all(sql,p))[0];
  const entry=id=>one('select *, day::text as d from public.app_repeat_entries where id=$1',[id]),line=id=>one('select *, day::text as d from public.app_note_timeline where id=$1',[id]);
  const diary=day=>one("select * from public.app_notes where kind='diary' and workspace_id=$1 and journal_day=$2",[WS_A,day]),note=id=>one('select * from public.app_notes where id=$1',[id]);
  const count=async()=>[Number((await one('select count(*) c from public.app_repeat_entries')).c),Number((await one('select count(*) c from public.app_note_timeline')).c),Number((await one("select count(*) c from public.app_notes")).c)];
  const start=await catalog();

  await t.test('pairs pass; dry-run changes nothing; apply once',async()=>{
   await refuse(check(M,meal()),'NOT_ALLOWED');
   assert.deepEqual((await readOnly(await read(`docs/${stem}.precheck.sql`))).filter(r=>r.value!=='예'),[]);
   await readOnly(await read(`docs/${stem}.snapshot.sql`));
   const dry=await run('dry-run','9901');assert.equal(dry.ok,true,dry.summary);assert.deepEqual(await catalog(),start);
   const ap=await run('apply','9902');assert.equal(ap.ok,true,ap.summary);assert.equal((await run('apply','9903')).ok,false);
   assert.deepEqual((await readOnly(await read(`docs/${stem}.postcheck.sql`))).filter(r=>r.value!=='예'),[]);
  });

  await t.test('meal: same rows as the app — photo on that day diary, one estimated entry, day marked done',async()=>{
   const c=await check(M,meal({photos:2,size_bytes:20}));assert.deepEqual([c.again,c.day],[false,D1]);assert.equal((await count())[0],0);
   const files=[file({taken_at:'2026-03-01T03:00:00.000Z'}),file()],r=await commit(c.log_id,files,{items:[food(),food('가상국 1그릇',80)],estimated:true});
   assert.deepEqual({...r,id:0,version:0},{id:0,version:0,day:D1,slot:'lunch',estimated:true,photos:2,habit:'식사',items:['가상볶음 1접시','가상국 1그릇'],total:{kcal:500,carb_g:101,protein_g:36,fat_g:30},again:false,action:'create'});
   const e=await entry(r.id),d=await diary(D1);assert.deepEqual([e.workspace_id,e.track_id,e.d,e.kind,e.estimated,e.sort,e.memo],[WS_A,MEAL,D1,'meal',true,0,null]);
   assert.deepEqual(d.attachments,files);assert.equal(d.raw_text,'');assert.equal(d.ai_export_allowed,true);
   // 앱의 읽기 함수로 그대로 풀린다.
   assert.deepEqual(photoRefs(e.photo).map(x=>attRef(x.id)),files.map(f=>({note:d.id,file:f.drive_file_id})));assert.equal(mealTotals([e]).kcal,500);
   assert.equal((await all('select 1 from public.app_repeat_checks where track_id=$1 and day=$2',[MEAL,D1])).length,1);
   // 같은 끼니에 한 번 더: 덮지 않고 줄 하나 더, 일기는 그대로 하나.
   const r2=await eat();assert.notEqual(r2.row.id,r.id);assert.equal((await entry(r.id)).data.items.length,2);assert.equal((await diary(D1)).attachments.length,3);
   // 글이 있던 일기의 글·서식은 그대로.
   await pool.query("insert into public.app_notes(workspace_id,kind,journal_day,raw_text,doc) values ($1,'diary',$2,'가상 하루','{\"v\":1}')",[WS_A,D2]);
   await eat({day:D2,slot:'snack'});const d2=await diary(D2);assert.deepEqual([d2.raw_text,d2.doc,d2.attachments.length],['가상 하루',{v:1},1]);
   // 사진 없이도(글로만 말한 식사) 한 줄. 일기는 만들지 않는다.
   const r3=await eat({day:D3},[],{items:[food()],estimated:false});assert.equal((await entry(r3.row.id)).photo,null);assert.equal(await diary(D3),undefined);
   const log=await one('select * from public.app_mcp_write_log where id=$1',[c.log_id]);assert.equal(log.target_id,r.id);assert.doesNotMatch(JSON.stringify(log),/가상/);
   await refuse(commit(c.log_id,[file()],{items:[food()],estimated:true}),'NOT_FOUND');
  });

  await t.test('plant: new line, then the same day line grows exactly like the app',async()=>{
   const a=await grow({plant:'가상나무'},[file()],{memo:'첫 글'});assert.deepEqual(a.row.plant,{id:TREE,name:'가상 나무',number:'P-001'});assert.equal(a.row.action,'create');
   // 앱 [+ 기록] 판의 몸통: 글 다음 사진(note-timeline-pieces.mjs packPieces).
   const hand=(memo,files)=>packPieces([...(memo?[{t:'text',text:memo}]:[]),...files.map(f=>({t:'photo',id:f.drive_file_id}))]).pieces;
   let row=await line(a.row.id);assert.deepEqual(row.pieces,hand('첫 글',a.files));assert.deepEqual([row.workspace_id,row.note_id,row.d,row.memo,row.photo_files,row.pieces,row.marks],[WS_A,TREE,D1,'첫 글',[a.files[0].drive_file_id],[{t:'text',text:'첫 글'},{t:'photo',id:a.files[0].drive_file_id}],[]]);
   assert.deepEqual((await note(TREE)).attachments,a.files);
   for(const memo of ['둘째 글',null,'둘째 글','셋째'] ){
    const files=[file(),file()],before={...row,day:row.d},want=placeEntry([before],{day:D1,marks:[],nums:{},memo,photo_files:files.map(f=>f.drive_file_id),pieces:hand(memo,files)},null);
    const g=await grow({plant:'P-001'},files,memo?{memo}:{});assert.equal(g.row.action,'append');assert.equal(g.row.id,a.row.id);row=await line(g.row.id);
    assert.deepEqual({memo:row.memo,photo_files:row.photo_files,pieces:row.pieces},{memo:want.body.memo,photo_files:want.body.photo_files,pieces:want.body.pieces},memo||'-');
   }
   // 표시·숫자는 그대로 두고, 상한(20장)을 넘거나 조각이 어긋난 줄이면 새 줄.
   await pool.query("update public.app_note_timeline set marks='{measure}', nums='{\"measure\":10}' where id=$1",[row.id]);
   const m=await grow({},[file()]);assert.equal(m.row.action,'append');assert.deepEqual((await line(m.row.id)).nums,{measure:10});
   await pool.query('update public.app_note_timeline set pieces=$2::jsonb where id=$1',[row.id,JSON.stringify([{t:'text',text:'어긋남'}])]);
   const b=await grow({},[file()]);assert.equal(b.row.action,'create');assert.notEqual(b.row.id,row.id);
   // 날짜를 비우면 오늘. 글만 있는 기록은 늘 새 줄.
   const c=await grow({day:undefined,plant:TREE},[],{memo:'글만'});assert.equal(c.row.day,today);assert.equal((await grow({day:undefined},[],{memo:'글만 또'})).row.action,'create');
  });

  await t.test('never guesses: missing, similar, twin, past and foreign names save nothing and list candidates',async()=>{
   const before=await count(),names=r=>r.candidates.map(c=>c.number).sort();
   let r=await check(P,plant({plant:'쌍둥이풀'}));assert.equal(r.need,'PLANT_AMBIGUOUS');assert.deepEqual(names(r),['P-002','P-003']);assert.deepEqual(Object.keys(r.candidates[0]).sort(),['id','name','number','past']);
   r=await check(P,plant({plant:'쌍둥이'}));assert.equal(r.need,'PLANT_NOT_FOUND');assert.deepEqual(names(r),['P-002','P-003']);
   r=await check(P,plant({plant:'나무'}));assert.deepEqual([r.need,names(r)],['PLANT_NOT_FOUND',['P-001']]);
   r=await check(P,plant({plant:'보낸풀'}));assert.deepEqual([r.need,r.candidates[0].past],['PLANT_NOT_FOUND',true]);
   for(const x of ['남의 나무',THEIRTREE,'그냥 노트',PLAIN,'없는 것']){r=await check(P,plant({plant:x}));assert.deepEqual([r.need,r.candidates],['PLANT_NOT_FOUND',[]]);}
   r=await check(P,plant({plant:undefined}));assert.equal(r.need,'PLANT_MISSING');assert.deepEqual(names(r),['P-001','P-002','P-003']);
   assert.equal((await check(P,plant({plant:'P-003'}))).again,false);
   // 식사 습관이 둘이면 묻고, 이름을 주면 그것. 보관·남의 습관은 후보가 아니다.
   await pool.query("insert into public.app_repeat_tracks(id,workspace_id,name,shape,sort) values ($1,$2,'가상 식단','meal',3)",[MEAL2,WS_A]);
   r=await check(M,meal());assert.deepEqual([r.need,r.candidates.map(c=>c.name)],['WHICH_HABIT',['식사','가상 식단']]);
   assert.equal((await check(M,meal({habit:'옛 식사'}))).need,'WHICH_HABIT');assert.equal((await eat({habit:'가상 식단',day:'2026-03-05'})).row.habit,'가상 식단');
   await pool.query('update public.app_repeat_tracks set archived_at=now() where id=$1',[MEAL2]);
   await pool.query('update public.app_repeat_tracks set archived_at=now() where id=$1',[MEAL]);assert.equal((await check(M,meal())).need,'NO_MEAL_HABIT');await pool.query('update public.app_repeat_tracks set archived_at=null where id=$1',[MEAL]);
   // '하루' 기록이 있는 날에는 물은 뒤에만.
   await pool.query("insert into public.app_repeat_entries(workspace_id,track_id,day,kind,data) values ($1,$2,'2026-03-06','meal',$3)",[WS_A,MEAL,JSON.stringify({slot:'day',items:[food()]})]);
   assert.equal((await check(M,meal({day:'2026-03-06'}))).need,'FULL_DAY_EXISTS');await eat({day:'2026-03-06',add_to_full_day:true});assert.equal((await check(M,meal({day:'2026-03-06'}))).again,false);
   const after=await count();assert.deepEqual([after[0]-before[0],after[1]-before[1]],[3,0]);
   // 되묻기도 1분 상한에 든다.
   await age();for(let i=0;i<10;i++)await raw(P,plant({plant:'없는 것'}));await refuse(raw(P,plant({plant:'없는 것'})),'RATE_LIMITED');
  });

  await t.test('the same request twice is saved once, also when both passed the check',async()=>{
   for(const [tool,args,data,photos] of [[M,meal({day:'2026-03-07'}),{items:[food()],estimated:true},1],[P,plant({day:'2026-03-07'}),{memo:'두 번'},1],[M,meal({day:'2026-03-08',photos:0,size_bytes:0}),{items:[food()],estimated:true},0]]){
    const before=await count(),files=()=>photos?[file()]:[];
    const [c1,c2]=[await check(tool,args),await raw(tool,args)];assert.ok(c1.log_id&&c2.log_id);
    const [r1,r2]=await Promise.all([commit(c1.log_id,files(),data),commit(c2.log_id,files(),data)]);
    assert.equal(r1.id,r2.id);assert.deepEqual([r1.again,r2.again].sort(),[false,true]);
    if(photos){const r3=await raw(tool,args);assert.equal(r3.again,true);assert.equal(r3.row.id,r1.id);}
    const after=await count();assert.equal(after[0]+after[1]-before[0]-before[1],1);
    // 지운 기록이면 다시 올릴 수 있다.
    await pool.query(`update public.${tool===M?'app_repeat_entries':'app_note_timeline'} set deleted_at=now() where id=$1`,[r1.id]);assert.equal((await raw(tool,args)).again,false);
   }
  });

  await t.test('gate: delegated key, owner, features, switches, bot, locks; save is server key only',async()=>{
   const before=await count();
   for(const [tool,args] of [[M,meal()],[P,plant()]]){
    for(const claims of [normal(),key(UNKNOWN),key(BOT),key(PHOTO)])await refuse(check(tool,args,claims),'NOT_ALLOWED');
    const data=tool===M?{items:[food()],estimated:true}:{memo:'x'};
    for(const role of ['anon','authenticated'])await assert.rejects(commit(F(99),[file()],data,OWNER,role),/permission denied/);
    for(const feature of ['life','mcp_write']){const c=await check(tool,args);await pool.query('delete from public.app_operator_features where workspace_id=$1 and feature=$2',[WS_A,feature]);
     await refuse(check(tool,args),'NOT_ALLOWED');await pool.query('update public.app_mcp_write_log set called_at=now() where id=$1',[c.log_id]);await refuse(commit(c.log_id,[file()],data),'NOT_ALLOWED');await pool.query('insert into public.app_operator_features values ($1,$2)',[WS_A,feature]);}
    for(const [col,msg] of [['write_on','WRITE_OFF'],['enabled','DISCONNECTED']]){const c=await check(tool,args);await pool.query(`update public.app_mcp_clients set ${col}=false where client_id=$1 and workspace_id=$2`,[CLAUDE,WS_A]);
     await refuse(commit(c.log_id,[file()],data),msg);await refuse(check(tool,args),msg);await pool.query(`update public.app_mcp_clients set ${col}=true where client_id=$1 and workspace_id=$2`,[CLAUDE,WS_A]);}
    const c=await check(tool,args);await refuse(commit(c.log_id,[file()],data,STRANGER),'NOT_ALLOWED');
    await pool.query("update public.app_mcp_write_log set called_at=now()-interval '11 minutes' where id=$1",[c.log_id]);await refuse(commit(c.log_id,[file()],data),'NOT_FOUND');
   }
   // 다른 작업공간 주인은 자기 것만: 같은 이름·id로도 남의 식물·습관에 닿지 않는다.
   assert.equal((await check(P,plant({plant:TREE}),key(CLAUDE,STRANGER))).need,'PLANT_NOT_FOUND');
   await refuse(check(M,meal(),key(),'','on'),'LOCKED');assert.equal((await check(M,meal({photos:0,size_bytes:0}),key(),'','on')).again,false);
   await refuse(check(P,plant(),key(),JSON.stringify({covered:[ROOT]})),'LOCKED');
   assert.deepEqual(await count(),before);
  });

  await t.test('input, photo and daily limits (shared with note attachments)',async()=>{
   for(const x of [{source:'x'},{day:undefined},{day:'2026-02-30'},{day:'2999-01-01'},{slot:'day'},{slot:undefined},{photos:5},{photos:0},{size_bytes:0},{workspace_id:WS_A},{add_to_full_day:'yes'}])await refuse(check(M,meal(x)),'BAD_INPUT');
   for(const x of [{day:'2999-01-01'},{slot:'lunch'},{photos:-1}])await refuse(check(P,plant(x)),'BAD_INPUT');
   await refuse(check(M,meal({size_bytes:8388609})),'TOO_LARGE');
   const c=await check(M,meal({day:'2026-03-09'})),ok={items:[food()],estimated:true},before=await count();
   for(const f of [[file({drive_file_id:'a b'})],[file({mime_type:'image/png'})],[file({size_bytes:0})],[file({taken_at:'어제'})],[file({link:'x'})],Array.from({length:5},()=>file()),[file({drive_file_id:'same'}),file({drive_file_id:'same'})]])await refuse(commit(c.log_id,f,ok),'BAD_INPUT');
   await refuse(commit(c.log_id,[file({size_bytes:8388609})],ok),'TOO_LARGE');
   for(const d of [{},{items:[],estimated:true},{items:[food()]},{items:[{...food(),kcal:5001}],estimated:true},{items:[food('')],estimated:true},{items:[{...food(),memo:'x'}],estimated:true},{...ok,slot:'day'}])await refuse(commit(c.log_id,[file()],d),'BAD_INPUT');
   const p=await check(P,plant());for(const [f,d] of [[[],{}],[[file()],{memo:''}],[[file()],{memo:'가'.repeat(1001)}],[[file()],{marks:['bloom']}]])await refuse(commit(p.log_id,f,d),'BAD_INPUT');
   // 저장이 거절되면 일기·사진도 남지 않는다(한 트랜잭션).
   assert.deepEqual(await count(),before);assert.equal(await diary('2026-03-09'),undefined);
   // 일기 사진은 앱과 같이 20장까지.
   await pool.query("insert into public.app_notes(workspace_id,kind,journal_day,raw_text,attachments) values ($1,'diary','2026-03-10','',$2)",[WS_A,JSON.stringify(Array.from({length:19},()=>file()))]);
   await refuse(check(M,meal({day:'2026-03-10',photos:2,size_bytes:20})),'TOO_MANY');assert.equal((await eat({day:'2026-03-10'})).row.photos,1);
   const fill=async(files,bytes)=>{await age();const {log_id}=await raw(P,plant());await pool.query("update public.app_mcp_write_log set tool='web2_attach_file', kind='note', files=$2, file_bytes=$3 where id=$1",[log_id,JSON.stringify(Array.from({length:files},()=>({}))),bytes]);};
   await fill(28,1);await refuse(raw(M,meal({photos:3,size_bytes:30})),'RATE_LIMITED');await assert.doesNotReject(raw(M,meal({photos:2,size_bytes:20})));
   await fill(1,1073741824);await refuse(raw(P,plant()),'RATE_LIMITED');await assert.doesNotReject(raw(P,plant({photos:0,size_bytes:0})));
  });

  await t.test('undo: takes back only what this upload did; screen only; once; changed rows stay',async()=>{
   // 새로 만든 날: 기록 휴지통 + 일기·했음까지 원래대로.
   const a=await eat({day:'2026-04-01'});await refuse(undo(a.log,key()),'NOT_ALLOWED');await refuse(undo(a.log,normal(STRANGER)),'NOT_FOUND');
   const r=await undo(a.log);assert.equal(r.kind,'habit');assert.deepEqual(r.photos,[a.files[0].drive_file_id]);
   assert.ok((await entry(a.row.id)).deleted_at);assert.equal(await diary('2026-04-01'),undefined);assert.equal((await all("select 1 from public.app_repeat_checks where day='2026-04-01'")).length,0);await refuse(undo(a.log),'NOT_FOUND');
   // 다른 사진·글이 있던 날: 이 사진만 빠진다.
   const b=await eat({day:'2026-04-02'}),b2=await eat({day:'2026-04-02',slot:'dinner'});await undo(b.log);
   assert.deepEqual((await diary('2026-04-02')).attachments.map(f=>f.drive_file_id),b2.files.map(f=>f.drive_file_id));assert.equal((await all("select 1 from public.app_repeat_checks where day='2026-04-02'")).length,1);
   await pool.query("update public.app_notes set raw_text='나중에 쓴 글' where kind='diary' and journal_day='2026-04-02'");await undo(b2.log);const d=await diary('2026-04-02');assert.deepEqual([d.raw_text,d.attachments],['나중에 쓴 글',[]]);
   // 사람이 고쳤으면 그대로.
   const c=await eat({day:'2026-04-03'});await pool.query('update public.app_repeat_entries set estimated=false where id=$1',[c.row.id]);await refuse(undo(c.log),'CHANGED');assert.equal((await diary('2026-04-03')).attachments.length,1);
   // 식물: 새 줄은 휴지통, 더한 것은 더하기 전 값으로. 옛 사진은 남는다.
   const p=await grow({day:'2026-04-01',plant:'P-002'},[file()],{memo:'처음'}),was=await line(p.row.id),q=await grow({day:'2026-04-01',plant:'P-002'},[file()],{memo:'더함'});assert.equal(q.row.action,'append');
   await undo(q.log);const now=await line(p.row.id);assert.deepEqual([now.memo,now.photo_files,now.pieces,now.deleted_at],[was.memo,was.photo_files,was.pieces,null]);assert.deepEqual((await note(TWIN1)).attachments,p.files);
   await refuse(undo(p.log),'CHANGED'); // 더했다 되돌려 판이 바뀐 줄은 사람이 본다
   const s=await grow({day:'2026-04-02',plant:'P-002'});await undo(s.log);assert.ok((await line(s.row.id)).deleted_at);assert.deepEqual((await note(TWIN1)).attachments,p.files);
   const failed=await check(P,plant());await refuse(undo(failed.log_id),'NOT_FOUND');
  });

  await t.test('rollback restores the starting catalog and keeps records',async()=>{
   const before=await count();await query(await read(`docs/${stem}.rollback.sql`));
   assert.deepEqual(await catalog(),start);assert.deepEqual(await count(),before);await refuse(check(M,meal()),'NOT_ALLOWED');
   await assert.rejects(query(await read(`docs/${stem}.rollback.sql`)),/ROLLBACK_BLOCKED/);assert.equal((await run('apply','9910')).ok,true);
  });
 }finally{await closePool(pool);await cluster.stop();}
});
