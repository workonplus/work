// 식사·식물 기록 DB 시험들이 함께 쓰는 바탕(mcp-life-add-db·mcp-photo-upload-db). 저장소 migration의 마지막 원문으로 표·함수를 세운다. 모두 가짜 자료.
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
export const version='20270115000000';
export const CLAUDE='31000000-0000-4000-8000-0000000000c1',PHOTO='31000000-0000-4000-8000-0000000000c3',BOT='31000000-0000-4000-8000-0000000000b1',UNKNOWN='31000000-0000-4000-8000-0000000000c9';
export const SESSION='40000000-0000-4000-8000-000000000002',SESSION_B='40000000-0000-4000-8000-000000000003';
export const F=n=>`27000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
export const MEAL=F(1),MEAL2=F(2),OLDMEAL=F(3),THEIRMEAL=F(4),ROOT=F(20),SUB=F(21),THEIRROOT=F(22),TREE=F(30),TWIN1=F(31),TWIN2=F(32),PAST=F(33),THEIRTREE=F(34),PLAIN=F(35);
export const DIR=new URL('../../supabase/migrations/',import.meta.url);
const files=readdirSync(DIR).filter(f=>f.endsWith('.sql')).sort(),text=new Map();
export const src=f=>{if(!text.has(f))text.set(f,readFileSync(new URL(f,DIR),'utf8'));return text.get(f);};
// 저장소에 있는 그 함수의(before 앞 migration까지) 마지막 원문 + 운영과 같은 실행권(authenticated만).
export function last(fname,sig,before=version){
 const re=new RegExp('create (?:or replace )?function '+fname.replace('.','\\.')+'\\(','g');
 for(const f of files.filter(f=>f<before).reverse()){const all=[...src(f).matchAll(re)];if(!all.length)continue;
  const i=all.at(-1).index,a=src(f).indexOf('$$',i),b=src(f).indexOf('$$',a+2)+2;
  return src(f).slice(i,b).replace(/^create function/,'create or replace function')+`;\nrevoke all on function ${fname}${sig} from public, anon, service_role; grant execute on function ${fname}${sig} to authenticated;`;}
 throw new Error('no source for '+fname);
}
export const cut=(f,from,to)=>{const s=src(f),i=s.indexOf(from);assert.ok(i>=0,from);const j=s.indexOf(to,i);assert.ok(j>i,to);return s.slice(i,j+to.length);};
// 표 묶음: 그 migration의 두 글자 사이 원문(표·색인·트리거·RLS·권한·정책).
export const part=(f,from,to)=>{const s=src(f),i=s.indexOf(from);assert.ok(i>=0,from);const j=s.indexOf(to,i);assert.ok(j>i,to);return s.slice(i,j);};
export const RPT='20261212110000_repeat_tracks.sql',BOTF='20261226000000_tg_bot_db.sql',CLI='20261217180000_mcp_clients.sql',NTP='20261211080000_note_properties.sql';
export const logCheck=kind=>cut(kind==='action'?BOTF:kind==='kind'?'20261229090000_cloth_care_mcp.sql':'20270110000000_mcp_library_add.sql',`alter table public.app_mcp_write_log add constraint app_mcp_write_log_${kind}_check`,';');
export const owner=(table,pol)=>`alter table public.${table} enable row level security;
  create policy ${pol} on public.${table} for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));`;
export const prereq=`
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
  ${cut('20261128120000_mcp_claude_attach.sql','alter table public.app_mcp_write_log add constraint app_mcp_write_log_files_check',';')}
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

export const PROPS=JSON.stringify([{id:'p_aaaaaaaa',name:'번호',type:'autonum',prefix:'P-',digits:3},{id:'p_bbbbbbbb',name:'심은 때',type:'date'},{id:'p_cccccccc',name:'보낸 사유',type:'select',options:[{id:'o_aaaaaa',name:'나눔'}]}]);
export const seed=`
  insert into public.app_repeat_tracks(id, workspace_id, name, shape, sort, archived_at) values ('${MEAL}', '${WS_A}', '식사', 'meal', 1, null), ('${OLDMEAL}', '${WS_A}', '옛 식사', 'meal', 2, now()), ('${THEIRMEAL}', '${WS_B}', '남의 식사', 'meal', 1, null);
  insert into public.app_note_folders(id, workspace_id, parent_id, name, props_def, table_view) values ('${ROOT}', '${WS_A}', null, '식물', '${PROPS}', '{"life":"plants"}'), ('${SUB}', '${WS_A}', '${ROOT}', '베란다', null, null),
    ('${THEIRROOT}', '${WS_B}', null, '식물', '${PROPS}', '{"life":"plants"}');
  insert into public.app_notes(id, workspace_id, title, raw_text, metadata, props) values
    ('${TREE}', '${WS_A}', '가상 나무', '', '{"folder_id":"${SUB}"}', '{"p_aaaaaaaa":"P-001"}'), ('${TWIN1}', '${WS_A}', '쌍둥이풀', '', '{"folder_id":"${ROOT}"}', '{"p_aaaaaaaa":"P-002"}'),
    ('${TWIN2}', '${WS_A}', '쌍둥이풀', '', '{"folder_id":"${ROOT}"}', '{"p_aaaaaaaa":"P-003"}'), ('${PAST}', '${WS_A}', '보낸풀', '', '{"folder_id":"${ROOT}"}', '{"p_aaaaaaaa":"P-004","p_cccccccc":"o_aaaaaa"}'),
    ('${THEIRTREE}', '${WS_B}', '남의 나무', '', '{"folder_id":"${THEIRROOT}"}', '{"p_aaaaaaaa":"P-001"}'), ('${PLAIN}', '${WS_A}', '그냥 노트', '', '{}', null);`;
export const CATALOG=`
  select 'f' as k, p.oid::regprocedure::text as n, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') as d from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
  union all select 'c', c.conrelid::regclass::text || c.conname, pg_get_constraintdef(c.oid) from pg_constraint c where c.connamespace = 'public'::regnamespace
  union all select 'p', p.polrelid::regclass::text || p.polname, coalesce(pg_get_expr(p.polqual, p.polrelid), '') from pg_policy p
  union all select 't', c.relname::text, c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  union all select 'm', version, name from supabase_migrations.schema_migrations order by 1, 2, 3`;
