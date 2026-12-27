// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜 클라이언트 id·가상 약속·가상회사).
// TGBOT 지난 약속 봇 단추 열기(20261226060000_tgb_commitment_close_open, 2026-12-24 사용자 결정).
// 원장 틀과 닫기·되돌리기 함수(public.app_ledger_commitment_close / _undo)는 저장소 원문을 그대로 올린다(빈 흉내 함수 없음).
// 문지기·기록 함수·연결 표 migration과 입력 도우미도 저장소 원문이고, 나머지 앱 표만 최소 모양(합성)이다.
// 지킬 것: 승인형 workflow 흐름(사전 확인 → 시험 적용 → 적용 → 사후 확인), tg_bot 키 하나로 열림, 봇이 아닌 연결은 NOT_ALLOWED,
// 주인만·기다리는 약속만·대체 아닌 것만, 옛 줄은 대체됨으로 남고 새 줄이 더해짐(지우기 없음), 되돌리기는 이 봇 연결이 10분 안에 닫은 것만,
// 두 번 누름·그사이 앱에서 바뀐 줄은 거절, 끄는 스위치는 SQL로만, 되돌리기 차례(이 파일 → 알림 → 바탕).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B,PROJECT_A,ORG_A,MEETING_A} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
// 바탕 → 알림 → 지난 약속 봇 단추 열기. 앞 둘은 이 시험의 대상이 아니라 그대로 적용만 한다(각자 시험이 따로 있다).
const BASE='20261226000000_tg_bot_db',ALERTS='20261226010000_tgb_alerts',STEM='20261226060000_tgb_commitment_close_open',VERSION=STEM.slice(0,14);
const LEDGER=['20261021082000_ledger_schema','20261021150000_ledger_import','20261021190000_ledger_candidates','20261021234000_ledger_candidate_undo','20261024120000_ledger_auto_record','20261024200000_ledger_fix_add'];
const PREFIX={event:'EVT',change:'CHG',decision:'DEC',evidence:'EVD',commitment:'COM',source:'SRC',organization:'ORG',topic:'TOP'};
const SLIM='20261225020000_slim_users_ai_off';
const CLAUDE='31000000-0000-4000-8000-0000000000c1',BOT='31000000-0000-4000-8000-0000000000b1';
const SESSION_NEW='40000000-0000-4000-8000-000000000002',SESSION_B='40000000-0000-4000-8000-000000000003';
const T_CHECK='28000000-0000-4000-8000-000000000001',T_RUN='28000000-0000-4000-8000-000000000002',T_GYM='28000000-0000-4000-8000-000000000003';
const F_PLANTS='27000000-0000-4000-8000-000000000001',N_PLANT='26000000-0000-4000-8000-0000000000b1';
const TG_A=700001,CT='QUFBQUFBQUFBQUFBQUFBQUFBQUE.v1:ct';
const sha=s=>createHash('sha256').update(s).digest('hex');
const F22=['calls','telegram','gdrive_photos','files','dev_inbox','family','ai_no_cap','arsenal','outside','ppwu_forms','nojo_words','blog','photo_content',
 'mcp_write','brief_plus','photo_people','bargaining','tg_send','ledger_tidy_dry','ledger_tidy','life','weekly_report'];
const featureCheck=list=>`alter table public.app_operator_features drop constraint app_operator_features_feature_check;
  alter table public.app_operator_features add constraint app_operator_features_feature_check check (feature in (${list.map(f=>"'"+f+"'").join(', ')}))`;
const fnBlock=(src,fname)=>{
 const re=new RegExp('create (or replace )?function '+fname.replace('.','\\.')+'\\(','g');const all=[...src.matchAll(re)];
 if(!all.length)throw new Error('missing '+fname);const i=all.at(-1).index,a=src.indexOf('$$',i),b=src.indexOf('$$',a+2)+2;
 return src.slice(i,b).replace(/^create function/,'create or replace function')+';';
};
const softDelete=table=>`
  create function private.t_soft_${table}() returns trigger language plpgsql security definer set search_path = '' as $f$
    begin update public.${table} set deleted_at = pg_catalog.now() where id = old.id and deleted_at is null; return null; end $f$;
  create trigger ${table}_a_trash_before_delete before delete on public.${table} for each row execute function private.t_soft_${table}();`;
const ownerAll=(table,name)=>`alter table public.${table} enable row level security;
  create policy ${name} on public.${table} for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));`;
const prereq=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres; grant service_role to postgres; grant anon to postgres;
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create function auth.jwt() returns jsonb language sql stable
    as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.jwt() to anon, authenticated, service_role;
  create table auth.sessions(id uuid primary key, user_id uuid not null, created_at timestamptz not null default now());
  create table auth.oauth_clients(id uuid primary key, client_name text, redirect_uris text not null, client_type text not null default 'public', deleted_at timestamptz);
  insert into auth.oauth_clients(id, client_name, redirect_uris) values ('${CLAUDE}', 'Claude', 'https://claude.example.test/api/mcp/auth_callback');
  -- 예약·바깥 호출·금고(합성): 알림 예약 migration이 보는 모양만.
  create schema cron; create schema net; create schema vault;
  grant usage on schema cron, vault to supabase_read_only_user;
  create table cron.job(jobid bigserial primary key, schedule text not null, command text not null, active boolean default true, jobname text unique);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
    $f$ insert into cron.job(jobname, schedule, command) values (job_name, schedule, command) returning jobid $f$;
  create function cron.unschedule(job_name text) returns boolean language plpgsql as
    $f$ begin delete from cron.job where jobname = job_name; if not found then raise exception 'no job'; end if; return true; end $f$;
  select cron.schedule('web2_feed_tick', '* * * * *', 'select 1');
  create table net.sent(id bigserial primary key, url text, headers jsonb, body jsonb);
  create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 5000)
    returns bigint language sql as $f$ insert into net.sent(url, headers, body) values (url, headers, body) returning id $f$;
  create table vault.decrypted_secrets(name text primary key, decrypted_secret text not null);
  insert into vault.decrypted_secrets values ('web2_tgb_tick', '${'t'.repeat(40)}'), ('web2_feed_project_url', 'https://abcdefghijklmnopqrst.supabase.co');
  create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path = '' as
    $$ select workspace_id from public.app_workspace_members where user_id = (select auth.uid()) and role = 'owner' $$;
  grant execute on function private.app_my_owner_workspaces() to authenticated;
  create table public.app_operator_features(workspace_id uuid not null references public.app_workspaces(id) on delete cascade, feature text not null,
    primary key (workspace_id, feature),
    constraint app_operator_features_feature_check check (feature in (${F22.map(f=>"'"+f+"'").join(', ')})));
  alter table public.app_operator_features enable row level security;
  revoke all on table public.app_operator_features from public, anon, authenticated, service_role;
  create function private.app_workspace_has_feature(p_workspace uuid, p_feature text) returns boolean language sql stable security definer set search_path = '' as $$
    select p_workspace is not null and p_feature is not null and private.app_is_workspace_owner(p_workspace)
       and exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = p_feature) $$;
  revoke all on function private.app_workspace_has_feature(uuid, text) from public, anon, service_role;
  grant execute on function private.app_workspace_has_feature(uuid, text) to authenticated;
  create function private.app_mcp_locked_areas() returns text[] language sql stable security definer set search_path = '' as $$ select '{}'::text[] $$;
  revoke all on function private.app_mcp_locked_areas() from public, anon, authenticated, service_role;
  grant execute on function private.app_mcp_locked_areas() to authenticated;
  create function private.app_mcp_note_locks() returns jsonb language sql stable security definer set search_path = '' as
    $$ select coalesce(nullif(current_setting('test.note_locks', true), ''), '{}')::jsonb $$;
  grant execute on function private.app_mcp_note_locks() to authenticated;
  -- AI 한도(합성): 20261225020000이 보는 표·함수 모양만.
  create table public.app_workspace_ai_caps(workspace_id uuid primary key, monthly_cap_krw integer not null);
  create table public.app_ai_daily_usage(workspace_id uuid, day date, input_tokens bigint, output_tokens bigint);
  create table public.app_news_days(workspace_id uuid, day date, ai_input_tokens bigint, ai_output_tokens bigint);
  create table public.app_ai_external_usage(workspace_id uuid, day date, model text, input_tokens bigint, audio_tokens bigint, output_tokens bigint);
  revoke all on public.app_workspace_ai_caps, public.app_ai_daily_usage, public.app_news_days, public.app_ai_external_usage from anon, authenticated, service_role;
  create function private.app_ai_month_usage(p_workspace uuid) returns jsonb language sql stable security definer set search_path = '' as
    $$ select pg_catalog.jsonb_build_object('exempt', exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = 'ai_no_cap'), 'cap_krw', 3000) $$;
  revoke all on function private.app_ai_month_usage(uuid) from public, anon, authenticated, service_role;
  create function public.app_my_ai_month(p_workspace uuid) returns jsonb language sql stable security definer set search_path = '' as $$ select private.app_ai_month_usage(p_workspace) $$;
  create function public.app_workspace_ai_month(p_workspace uuid) returns jsonb language sql stable security definer set search_path = '' as $$ select private.app_ai_month_usage(p_workspace) $$;
  revoke all on function public.app_my_ai_month(uuid), public.app_workspace_ai_month(uuid) from public, anon, authenticated, service_role;
  -- 옛 설정 표·호출 기록 표(운영 모양).
  create table public.app_mcp_settings(workspace_id uuid primary key references public.app_workspaces(id) on delete cascade, enabled boolean not null default false,
    allowed_client_id text, revoked_before timestamptz, updated_at timestamptz not null default now(),
    area_diary boolean not null default true, area_calls boolean not null default true, area_recordings boolean not null default true,
    area_basket boolean not null default true, area_family boolean not null default true, area_telegram boolean not null default true,
    write_enabled boolean not null default false);
  alter table public.app_mcp_settings enable row level security;
  revoke all on table public.app_mcp_settings from public, anon, authenticated, service_role;
  grant select on table public.app_mcp_settings to authenticated;
  create policy app_mcp_settings_owner_select on public.app_mcp_settings for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create table public.app_mcp_read_log(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    called_at timestamptz not null default now(), tool text not null, status text not null, result_count integer, withheld_count integer,
    constraint app_mcp_read_log_tool_check check (tool in ('web2_org_status', 'web2_business_reports', 'web2_project_status',
      'ledger_search', 'ledger_get', 'web2_notes_search', 'google_where', 'web2_day_list', 'web2_day_get', 'web2_calls_list', 'web2_call_get',
      'web2_recordings_list', 'web2_recording_get', 'web2_basket_search', 'web2_basket_get', 'web2_family_list', 'web2_family_get',
      'web2_tg_search', 'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get')));
  alter table public.app_mcp_read_log enable row level security;
  revoke all on table public.app_mcp_read_log from public, anon, authenticated, service_role;
  grant select on table public.app_mcp_read_log to authenticated;
  create policy app_mcp_read_log_owner_select on public.app_mcp_read_log for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create table public.app_mcp_write_log(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    called_at timestamptz not null default now(), tool text not null, kind text not null, target_id uuid, target_day date, action text not null,
    chars_before integer, chars_after integer, after_version timestamptz, undone_at timestamptz, files jsonb, file_bytes bigint,
    constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit',
      'web2_trash', 'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit',
      'web2_attach_file', 'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set',
      'web2_tg_recipients_find', 'web2_tg_send', 'web2_tg_sends_list',
      'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare', 'web2_tg_send_confirm', 'web2_tg_send_cancel')),
    constraint app_mcp_write_log_kind_check check (kind in ('note', 'update', 'work', 'org_record', 'business_record', 'ledger', 'call', 'family_line', 'tg_send', 'tg_contact')),
    constraint app_mcp_write_log_action_check check (action in ('read', 'create', 'edit', 'trash', 'append', 'attach', 'supersede', 'find', 'send', 'prepare', 'confirm', 'cancel')));
  create table public.app_mcp_write_before(log_id uuid primary key references public.app_mcp_write_log(id) on delete cascade,
    workspace_id uuid not null references public.app_workspaces(id) on delete cascade, created_at timestamptz not null default now(), vals jsonb not null);
  alter table public.app_mcp_write_log enable row level security;
  alter table public.app_mcp_write_before enable row level security;
  revoke all on table public.app_mcp_write_log, public.app_mcp_write_before from public, anon, authenticated, service_role;
  grant select on table public.app_mcp_write_log to authenticated;
  create policy app_mcp_write_log_owner_select on public.app_mcp_write_log for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create table public.app_tg_send_sessions(workspace_id uuid primary key, status text not null);

  -- ── 앱 표(합성, 운영 칸 이름·정책 이름). 일곱 migration의 사전 조건과 함수가 닿는 칸만 ──
  create table public.app_profiles(user_id uuid primary key, view_prefs jsonb not null default '{}'::jsonb, meeting_name_sorts jsonb);
  ${ownerAll('app_spaces','spaces_owner')}
  alter table public.app_spaces add column name text, add column status text, add column deleted_at timestamptz;
  alter table public.app_suborganizations add column deleted_at timestamptz;
  create table public.app_suborganization_updates(id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.app_suborganizations(id),
    raw_text text, one_line text, occurred_at timestamptz not null default now(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz);
  create table public.app_business_records(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id),
    space_id uuid not null references public.app_spaces(id), day date not null default current_date, end_day date, body text, source_kind text not null default 'user',
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz);
  alter table public.app_meetings add column meeting_at timestamptz, add column created_at timestamptz not null default now(),
    add column updated_at timestamptz not null default clock_timestamp(), add column deleted_at timestamptz, add column activity_kind text, add column business_area_id uuid,
    add column business_area_none boolean not null default false, add column series_name text, add column round_no integer, add column notes text,
    add column transcript_text text, add column result_status text, add column finalized_at timestamptz, add column project_id uuid, add column location text,
    add column decisions jsonb, add column organization_id uuid;
  alter table public.app_meetings alter column id set default gen_random_uuid();
  ${ownerAll('app_meetings','meetings_owner')}
  create table public.app_record_links(id uuid primary key default gen_random_uuid(), workspace_id uuid, meeting_id uuid, note_id uuid, project_id uuid, organization_id uuid, status text);
  create function public.app_meeting_set_links(p_id uuid, p_base timestamptz, p_links jsonb) returns jsonb language plpgsql security invoker set search_path = '' as
    $$ begin return pg_catalog.jsonb_build_object('ok', true, 'id', p_id); end $$;
  revoke all on function public.app_meeting_set_links(uuid, timestamptz, jsonb) from public, anon;
  grant execute on function public.app_meeting_set_links(uuid, timestamptz, jsonb) to authenticated;
  create table public.app_note_folders(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), parent_id uuid,
    name text not null, sort_order integer not null default 0, props_def jsonb, table_view jsonb);
  create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), kind text not null default 'note',
    title text, raw_text text, doc jsonb, metadata jsonb not null default '{}'::jsonb, props jsonb, attachments jsonb not null default '[]'::jsonb,
    ai_export_allowed boolean not null default true, occurred_at timestamptz not null default now(), parent_note_id uuid, deleted_at timestamptz,
    updated_at timestamptz not null default clock_timestamp());
  create table public.app_library_folders(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    project_id uuid, parent_id uuid references public.app_library_folders(id) on delete cascade, name text not null, sort_order integer not null default 0,
    created_at timestamptz not null default now(), drive_folder_id text, deleted_at timestamptz, deleted_root_id uuid);
  create table public.app_documents(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    title text not null, category text, tags text[] not null default '{}', drive_url text, file_id text, file_name text, mime_type text, file_size bigint,
    visibility text not null default 'private', uploaded_by uuid, auto_classified boolean not null default false, classification_note text,
    reclassify_needed boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz);
  create table public.app_library_folder_items(document_id uuid primary key references public.app_documents(id) on delete cascade,
    folder_id uuid not null references public.app_library_folders(id) on delete cascade, workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    created_at timestamptz not null default now());
  ${ownerAll('app_note_folders','nf_owner')} ${ownerAll('app_notes','n_owner')} ${ownerAll('app_library_folders','lf_owner')}
  ${ownerAll('app_documents','task12a_owner_all')} ${ownerAll('app_library_folder_items','li_owner')}
  create policy app_library_folders_trash_hidden on public.app_library_folders as restrictive for all to authenticated using (deleted_at is null) with check (deleted_at is null);
  create policy app_documents_trash_hidden on public.app_documents as restrictive for all to public using (deleted_at is null) with check (deleted_at is null);
  create policy app_notes_trash_hidden on public.app_notes as restrictive for all to authenticated using (deleted_at is null) with check (deleted_at is null);
  create table public.app_reading_items(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    url text, title text, site text, saved_at timestamptz not null default now(), read_at timestamptz, body text, body_state text not null default 'pending', body_at timestamptz,
    business_area_id uuid, updated_at timestamptz not null default now(), origin text not null default 'direct', deleted_at timestamptz,
    constraint app_reading_items_url_unique unique (workspace_id, url));
  ${ownerAll('app_reading_items','reading_items_owner_all')}
  create policy app_reading_items_trash_hidden on public.app_reading_items as restrictive for all to public using (deleted_at is null) with check (deleted_at is null);
  create table public.app_memos(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    target_type text not null, target_id uuid not null, target_title text, body text not null, quote text, kind text,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  ${ownerAll('app_memos','memos_owner')}
  create table public.app_repeat_tracks(id uuid primary key, workspace_id uuid not null, name text not null, shape text not null, cadence text not null default 'daily',
    per_week smallint, weekdays smallint[], fields jsonb not null default '{}', sort integer not null default 0, archived_at timestamptz, deleted_at timestamptz,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create table public.app_repeat_checks(track_id uuid not null, workspace_id uuid not null, day date not null, num numeric, minutes integer, memo text,
    created_at timestamptz not null default now(), updated_at timestamptz not null default clock_timestamp(), primary key (track_id, day));
  create table public.app_repeat_entries(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, track_id uuid not null, day date not null, kind text not null,
    data jsonb not null, sort integer not null default 0, deleted_at timestamptz, created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp());
  ${ownerAll('app_repeat_tracks','rt_owner')} ${ownerAll('app_repeat_checks','repeat_checks_owner_all')} ${ownerAll('app_repeat_entries','repeat_entries_owner_all')}
  -- 운영 트리거와 같은 동작: 고치면 판(updated_at)이 바뀌고, 기록 줄을 넣으면 그 날짜의 '했음' 줄이 생긴다.
  create function private.t_touch() returns trigger language plpgsql as $f$ begin new.updated_at := clock_timestamp(); return new; end $f$;
  create function private.t_entry() returns trigger language plpgsql security definer set search_path = '' as $f$
  begin
    if tg_op = 'INSERT' then
      insert into public.app_repeat_checks(track_id, workspace_id, day) values (new.track_id, new.workspace_id, new.day) on conflict (track_id, day) do nothing;
      return new;
    end if;
    new.updated_at := clock_timestamp(); return new;
  end $f$;
  create trigger t1 before update on public.app_repeat_checks for each row execute function private.t_touch();
  create trigger t2 before insert or update on public.app_repeat_entries for each row execute function private.t_entry();
  create table public.app_note_timeline(id uuid primary key default gen_random_uuid(), workspace_id uuid, note_id uuid not null, day date not null, marks text[] not null default '{}',
    nums jsonb not null default '{}', memo text, photo_files jsonb not null default '[]', pieces jsonb, source text not null default 'app', version integer not null default 1,
    deleted_at timestamptz, created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp());
  ${ownerAll('app_note_timeline','note_timeline_owner_all')}
  create function private.t_timeline() returns trigger language plpgsql security definer set search_path = '' as $f$
  begin
    if tg_op = 'INSERT' then new.workspace_id := (select n.workspace_id from public.app_notes n where n.id = new.note_id);
    else new.version := old.version + 1; new.updated_at := clock_timestamp(); end if;
    return new;
  end $f$;
  create trigger app_note_timeline_before before insert or update on public.app_note_timeline for each row execute function private.t_timeline();
  ${['app_notes','app_suborganization_updates','app_business_records','app_meetings'].map(softDelete).join('')}
  revoke all on all tables in schema public from anon, service_role;
  grant select, insert, update, delete on public.app_notes, public.app_note_folders, public.app_suborganization_updates, public.app_business_records, public.app_meetings,
    public.app_library_folders, public.app_documents, public.app_library_folder_items, public.app_reading_items, public.app_memos, public.app_repeat_tracks,
    public.app_repeat_checks, public.app_repeat_entries, public.app_note_timeline, public.app_record_links to authenticated;
  grant select on public.app_spaces, public.app_suborganizations, public.app_profiles, public.app_workspaces, public.app_workspace_members to authenticated;

  update public.app_suborganizations set name = '가상지부' where id = '${ORG_A}';
  update public.app_spaces set name = '가상사업' where id = '${PROJECT_A}';
  update public.app_meetings set title = '가상회의', meeting_at = now() + interval '1 day' where id = '${MEETING_A}';
  insert into public.app_repeat_tracks(id, workspace_id, name, shape, fields, sort) values
    ('${T_CHECK}','${WS_A}','가상 독서','check','{"number_unit":"쪽"}',1), ('${T_RUN}','${WS_A}','가상 달리기','distance','{}',2), ('${T_GYM}','${WS_A}','가상 근력','sets','{}',3);
  insert into public.app_note_folders(id, workspace_id, parent_id, name, table_view) values ('${F_PLANTS}', '${WS_A}', null, '식물', '{"life":"plants"}');
  insert into public.app_notes(id, workspace_id, title, metadata) values ('${N_PLANT}', '${WS_A}', '가상 몬스테라', '{"folder_id":"${F_PLANTS}"}');
  insert into public.app_mcp_settings(workspace_id, enabled, allowed_client_id, write_enabled) values ('${WS_A}', true, '${CLAUDE}', true);
  -- 운영자 작업공간 하나(통화·AI 한도 없음 줄이 한 곳에) — 20261225020000의 안전판이 이것을 본다.
  insert into public.app_operator_features values ('${WS_A}', 'calls'), ('${WS_A}', 'ai_no_cap'), ('${WS_A}', 'mcp_write'), ('${WS_A}', 'life'), ('${WS_A}', 'family');
  insert into auth.sessions(id, user_id, created_at) values ('${SESSION_NEW}', '${OWNER}', now() - interval '1 hour'), ('${SESSION_B}', '${STRANGER}', now() - interval '1 hour');
  insert into supabase_migrations.schema_migrations(version, name) values ('20261128120000', 'mcp_claude_attach'), ('20261212130000', 'mcp_claude_open_all'),
    ('20261215030000', 'tg_send_db'), ('20261216220000', 'bargaining_mcp_read'), ('20261113160000', 'ai_user_cap'), ('20261221110000', 'life_weekly_features'),
    ('20261221090000', 'repeat_steps'), ('20261220110000', 'note_timeline_pieces'), ('20261218091000', 'note_folder_life');`;
// 쓰기 입구(합성): 운영 public.app_mcp_write의 앞머리(묶음 도구는 갈래로)만 흉내 낸다. 문지기·기록 함수는 운영 원문 그대로.
const writeEntry=`
  create function public.app_mcp_write(p_tool text, p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
  begin
    if p_tool = any (private.app_mcp_write_ext_tools()) then return private.app_mcp_write_ext(p_tool, coalesce(p_args, '{}'::jsonb)); end if;
    perform private.app_mcp_write_gate(p_tool);
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end $$;
  revoke all on function public.app_mcp_write(text, jsonb) from public, anon, service_role;
  grant execute on function public.app_mcp_write(text, jsonb) to authenticated;`;
// 카탈로그 지문(줄 값 없음): 함수·표·칸·제약·정책·트리거·색인·예약·migration 기록. 일곱을 적용하기 전과 모두 되돌린 뒤가 같아야 한다.
const FINGERPRINT=`
  select 'function' as kind, p.oid::regprocedure::text as name, md5(pg_get_functiondef(p.oid)) || ':' || coalesce(p.proacl::text, '') as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.prokind = 'f'
  union all select 'table', c.relname::text, c.relkind::text || c.relrowsecurity::text || ':' || coalesce(c.relacl::text, '')
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'i')
  union all select 'column', c.relname || '.' || a.attname, format_type(a.atttypid, a.atttypmod) || ':' || coalesce(a.attacl::text, '')
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
  union all select 'constraint', c.conrelid::regclass::text || '.' || c.conname, md5(pg_get_constraintdef(c.oid))
    from pg_constraint c join pg_namespace n on n.oid = c.connamespace where n.nspname = 'public'
  union all select 'policy', p.polrelid::regclass::text || '.' || p.polname, p.polcmd::text || p.polpermissive::text || md5(coalesce(pg_get_expr(p.polqual, p.polrelid), '') || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''))
    from pg_policy p
  union all select 'trigger', t.tgrelid::regclass::text || '.' || t.tgname, t.tgenabled::text || t.tgtype::text from pg_trigger t where not t.tgisinternal
  union all select 'cron', jobname::text, schedule || ':' || md5(command) from cron.job
  union all select 'history', version, name from supabase_migrations.schema_migrations
  order by 1, 2, 3`;

test('tg bot commitment close: gate opens with the tg_bot key, real ledger close and undo functions, owner only, undo within 10 minutes, rollback',{timeout:420000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-bot-close-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false,options:'-c cron.timezone=GMT'}));
  await pool.query(fixture);await pool.query(prereq);
  const M=Object.fromEntries(await Promise.all(['20261120090000_mcp_claude_read','20261127120000_mcp_claude_read_areas','20261128100000_mcp_claude_write','20261128120000_mcp_claude_attach',
   '20261212130000_mcp_claude_open_all','20261215030000_tg_send_db','20261217140000_tg_send_2_db','20261216220000_bargaining_mcp_read','20261217180000_mcp_clients',
   '20261212110000_repeat_tracks'].map(async f=>[f.slice(0,14),await read('supabase/migrations/'+f+'.sql')])));
  const lastSource=async fname=>{ // 저장소 migration 가운데 그 함수의 마지막 원문
   const {readdir}=await import('node:fs/promises');const files=(await readdir(new URL('../../supabase/migrations/',import.meta.url))).filter(f=>f<'20261226').sort().reverse();
   for(const f of files){const src=await read('supabase/migrations/'+f);if(new RegExp('create (or replace )?function '+fname.replace('.','\\.')+'\\(').test(src))return fnBlock(src,fname);}
   throw new Error('no source for '+fname);};
  const load=async(src,fname,sig,to='authenticated')=>{await pool.query(fnBlock(src,fname));
   await pool.query(to==='service_role'?`revoke all on function ${fname}${sig} from public, anon, authenticated; grant execute on function ${fname}${sig} to service_role;`
    :`revoke all on function ${fname}${sig} from public, anon, service_role; grant execute on function ${fname}${sig} to authenticated;`);};
  const r1=M['20261120090000'],r3=M['20261127120000'],w1=M['20261128100000'],att=M['20261128120000'],x1=M['20261212130000'],tg=M['20261215030000'],tg2=M['20261217140000'],bar=M['20261216220000'];
  for(const a of [[bar,'private.app_mcp_gate','(text)'],[w1,'private.app_mcp_write_check','(boolean)'],
    [w1,'private.app_mcp_write_note','(uuid, text, text, uuid, date, text, jsonb, integer, integer, timestamptz)'],[w1,'private.app_mcp_w_text','(jsonb, text, integer, boolean)'],
    [w1,'private.app_mcp_w_version','(jsonb)'],[x1,'private.app_mcp_w_keys','(jsonb, text[])'],[x1,'private.app_mcp_w_pick','(jsonb, text, text[])'],
    [x1,'private.app_mcp_w_note_blocked','(jsonb, boolean, jsonb)'],[r1,'private.app_mcp_arg','(text, integer)'],[r3,'private.app_mcp_uuid','(text)'],[r1,'private.app_mcp_clip','(text, integer)'],
    [tg,'private.app_mcp_write_ext_tools','()'],[x1,'private.app_mcp_write_gate','(text)'],[x1,'private.app_mcp_w_area_open','(text)'],
    [tg,'private.app_tg_send_ready','(uuid, boolean)'],[tg,'public.app_mcp_write_tools','()'],[att,'public.app_mcp_attach_commit','(uuid, uuid, timestamptz, jsonb)','service_role']])await load(...a);
  await pool.query(await lastSource('private.app_repeat_data_ok'));
  await pool.query('grant execute on function private.app_repeat_data_ok(text, jsonb) to authenticated');
  await pool.query(M['20261217180000']);
  await load(tg2,'private.app_mcp_write_ext_tools','()');await load(tg2,'private.app_mcp_write_ext','(text, jsonb)');
  await pool.query(writeEntry);
  await pool.query("insert into supabase_migrations.schema_migrations(version, name) values ('20261217140000', 'tg_send_2_db')");

  // 원장: 저장소 원문 그대로(틀 여섯 → 근거 → 약속 칸·함수 → 주인 정책 → 지난 약속 닫기·되돌리기 20261221193000). 빈 흉내 함수는 없다.
  for(const f of LEDGER)await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query('alter table public.app_profiles enable row level security');
  for(let i=(await pool.query("select count(*)::int n from pg_policy where polrelid='public.app_profiles'::regclass")).rows[0].n;i<2;i++)
   await pool.query(`create policy fake_self_${i} on public.app_profiles for ${i?'update':'select'} to authenticated using (user_id=(select auth.uid()))`);
  await pool.query('grant select, update on public.app_profiles to authenticated');
  await pool.query(await read('supabase/migrations/20261025110000_ledger_sources.sql'));
  await load(w1,'private.app_mcp_w_day','(jsonb)');await load(x1,'private.app_mcp_w_ledger_fields','(jsonb, text)');await load(x1,'private.app_mcp_w_ledger_supersede','(jsonb)');
  // 약속 칸 migration(20261218110000)은 그때의 기능 이름 18개를 전제로 본다: 잠깐 그 모양으로 맞췄다가 아래에서 24개로 올린다.
  await pool.query("delete from public.app_operator_features where feature = 'life'");
  await pool.query(featureCheck(F22.slice(0,18)));
  for(const f of ['20261218110000_ledger_commitment_cols','20261218110100_ledger_commitment_fns'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const main=await read('supabase/migrations/20261220070000_rls_owner_once_main.sql');
  for(const name of ['ledger_records_owner_all on public.app_ledger_records','ledger_audit_owner_read on public.app_ledger_audit']){
   const pol=main.match(new RegExp('drop policy '+name.replace(/\./g,'\\.')+';\\ncreate policy [\\s\\S]*?;\\n'));assert.ok(pol,name);await pool.query(pol[0]);
  }
  await pool.query(await read('supabase/migrations/20261221193000_ledger_commitment_close.sql'));
  // 기능 이름 24개(20261225020000과 같은 끝 모양)와 그 기록 1행.
  await pool.query(featureCheck([...F22,'ai_on','full_app']));
  await pool.query("insert into public.app_operator_features values ($1,'life')",[WS_A]);
  await pool.query("insert into supabase_migrations.schema_migrations(version, name) values ('20261225020000', 'slim_users_ai_off')");

  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,version,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const exec=async sql=>{const c=await pool.connect();try{await c.query(sql);}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  async function as(role,claims,sql,params=[]){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",[claims?.sub||'',claims?JSON.stringify(claims):'']);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION_NEW});
  const normal=(sub=OWNER)=>({sub,role:'authenticated',session_id:sub===STRANGER?SESSION_B:SESSION_NEW});
  const write=(claims,tool,args={})=>as('authenticated',claims,'select public.app_mcp_write($1,$2::jsonb) as r',[tool,JSON.stringify(args)]).then(r=>r[0].r.result??r[0].r);
  const svc=(fn,...args)=>as('service_role',null,`select public.${fn}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as r`,args).then(r=>r[0].r);
  const app=(claims,fn,...args)=>as('authenticated',claims,`select public.${fn}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as r`,args).then(r=>r[0].r);
  const refuse=async(p,msg)=>{await assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});};
  const count=async(sql,params=[])=>(await pool.query(sql,params)).rows[0].n;
  const no=rows=>rows.filter(r=>(r.value??r.ok)==='아니오').map(r=>r.item);
  const pair=async(stem,kind)=>read('docs/'+stem+'.'+kind);
  const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 minutes'");
  const fp=async()=>(await pool.query(FINGERPRINT)).rows;
  const colDefault=async()=>(await pool.query(`select pg_get_expr(d.adbin,d.adrelid) v from pg_attrdef d join pg_attribute a on a.attrelid=d.adrelid and a.attnum=d.adnum
    where a.attrelid='public.app_tg_bot_alert_state'::regclass and a.attname='promise_close_on'`)).rows[0].v;
  const rec=async id=>(await pool.query('select * from public.app_ledger_records where id=$1',[id])).rows[0];
  const records=()=>count('select count(*)::int n from public.app_ledger_records');
  const logs=action=>count("select count(*)::int n from public.app_mcp_write_log where tool='tgb_commitment_close' and action=$1",[action]);
  const start=await fp();
  let id=9700;

  // 가상 약속(주인 로그인으로, 실제 원장 표에).
  for(const [ws,who] of [[WS_A,OWNER],[WS_B,STRANGER]])
   await as('authenticated',normal(who),'insert into public.app_ledger_id_counters(workspace_id,scope,prefix) select $1,k,v from jsonb_each_text($2::jsonb) e(k,v)',[ws,JSON.stringify(PREFIX)]);
  const add=async(who,ws,title,o={})=>(await as('authenticated',normal(who),`insert into public.app_ledger_records(workspace_id,kind,title,summary,counterparty,commitment_status,follow_up_on,validity)
    values($1,'commitment',$2,'가상 요지','가상회사',$3,'2026-10-03',$4) returning id`,[ws,title,o.status||'waiting',o.validity||'current']))[0].id;
  const a1=await add(OWNER,WS_A,'가상 약속 1'),a2=await add(OWNER,WS_A,'가상 약속 2',{validity:'needs_check'}),a3=await add(OWNER,WS_A,'가상 약속 3',{status:'fulfilled'});
  const a4=await add(OWNER,WS_A,'가상 약속 4'),a5=await add(OWNER,WS_A,'가상 약속 5'),a6=await add(OWNER,WS_A,'가상 약속 6'),b1=await add(STRANGER,WS_B,'남의 가상 약속');
  const e1=(await as('authenticated',normal(),`insert into public.app_ledger_records(workspace_id,kind,title,event_status) values($1,'event','가상 사건','tracking') returning id`,[WS_A]))[0].id;
  const close=(k,rid,to)=>write(k,'tgb_commitment_close',{id:rid,to});

  await t.test('before this migration: base and alerts applied, the bot button stays closed even with the bot row and the tg_bot key',async()=>{
   for(const stem of [BASE,ALERTS]){
    assert.deepEqual(no(await readOnly(await pair(stem,'precheck.sql'))),[],stem+' precheck');
    const ap=await run('apply',stem.slice(0,14),String(++id));assert.equal(ap.ok,true,stem+' apply: '+ap.summary);
    assert.deepEqual(no(await readOnly(await pair(stem,'postcheck.sql'))),[],stem+' postcheck');
   }
   await pool.query(`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on)
     values ($1,$2,'tgbot','텔레그램 봇','https://bot.example.test/functions/v1/tg-bot','bot',true,true)`,[WS_A,BOT]);
   await pool.query("insert into public.app_operator_features values ($1,'tg_bot')",[WS_A]);
   await refuse(close(key(BOT),a1,'fulfilled'),'NOT_ALLOWED');
   assert.equal((await write(key(BOT),'tgb_waiting_list',{})).can_close,false);
   assert.equal(await records(),8);
  });

  let before;
  await t.test('file: precheck, dry-run changes nothing, apply, second apply refused, postcheck; earlier postchecks differ only where this file changes them',async()=>{
   before=await fp();
   const pre=await readOnly(await pair(STEM,'precheck.sql'));assert.deepEqual(no(pre),[],'precheck');assert.equal(pre.length,11);
   const dry=await run('dry-run',VERSION,String(++id));assert.equal(dry.ok,true,'dry-run: '+dry.summary);
   assert.deepEqual(await fp(),before,'dry-run changed something');assert.equal(await colDefault(),'false');
   await refuse(close(key(BOT),a1,'fulfilled'),'NOT_ALLOWED');
   const ap=await run('apply',VERSION,String(++id));assert.equal(ap.ok,true,'apply: '+ap.summary);
   const again=await run('apply',VERSION,String(++id));assert.equal(again.ok,false,'second apply must be refused');
   assert.deepEqual(no(await readOnly(await pair(STEM,'postcheck.sql'))),[],'postcheck');
   assert.equal(await colDefault(),'true');
   assert.equal(await count('select count(*)::int n from supabase_migrations.schema_migrations where version=$1 and name=$2',[VERSION,STEM.slice(15)]),1);
   // 앞 두 파일의 사후 확인은 '그 파일을 적용한 바로 뒤' 모양을 본다. 이 파일 뒤에는 이 파일이 일부러 바꾼 항목만 달라진다(다른 항목은 그대로 예).
   assert.deepEqual(no(await readOnly(await pair(ALERTS,'postcheck.sql'))),['switch column default off']);
   t.diagnostic('base postcheck after this file, items not 예: '+JSON.stringify(no(await readOnly(await pair(BASE,'postcheck.sql')))));
   // 바뀐 것은 네 함수의 글자뿐(권한·표·정책·제약·트리거 그대로)이고, 기록 1행이 늘었다.
   const diff=(await fp()).filter(r=>!before.some(b=>b.kind===r.kind&&b.name===r.name&&b.def===r.def));
   assert.deepEqual(diff.map(r=>r.kind+' '+r.name).sort(),['function private.app_mcp_w_tgb_alerts_due(jsonb)','function private.app_mcp_w_tgb_commitment_close(jsonb)',
    'function private.app_mcp_w_tgb_waiting_list(jsonb)','function private.app_mcp_write_gate(text)','history '+VERSION]);
   const acl=async()=>(await pool.query("select p.oid::regprocedure::text n, coalesce(p.proacl::text,'') a from pg_proc p where p.oid in ('private.app_mcp_write_gate(text)'::regprocedure,'private.app_mcp_w_tgb_alerts_due(jsonb)'::regprocedure,'private.app_mcp_w_tgb_waiting_list(jsonb)'::regprocedure,'private.app_mcp_w_tgb_commitment_close(jsonb)'::regprocedure) order by 1")).rows;
   for(const r of await acl()){assert.ok(!/anon=|service_role=|^\{=|,=/.test(r.a),r.n+' '+r.a);assert.match(r.a,/authenticated=X/);}
   // 기능 이름 제약은 그대로(별도 이름을 더하지 않았다): 24 + tg_bot.
   assert.equal(await count("select (length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) / 2)::int n from pg_constraint where conname='app_operator_features_feature_check'"),25);
  });

  let n1;
  await t.test('close: only the bot connection of the owner workspace, waiting and not superseded only; old row kept as superseded, new row added, nothing deleted',async()=>{
   assert.equal((await write(key(BOT),'tgb_waiting_list',{})).can_close,true);
   assert.equal((await write(key(BOT),'tgb_alerts_due',{})).waiting.can_close,true);
   // 봇이 아닌 연결·앱 로그인·남·비로그인.
   for(const to of ['fulfilled','cancelled','undo'])await refuse(close(key(CLAUDE),a1,to),'NOT_ALLOWED');
   await assert.rejects(close(normal(),a1,'fulfilled'));await assert.rejects(close(key(BOT,STRANGER),a1,'fulfilled'));
   await assert.rejects(as('anon',null,"select public.app_mcp_write('tgb_commitment_close',$1::jsonb)",[JSON.stringify({id:a1,to:'fulfilled'})]),/permission denied/);
   // 입력: 정해진 값만, 모르는 키 거절.
   await refuse(close(key(BOT),a1,'done'),'BAD_INPUT');await refuse(close(key(BOT),'x','fulfilled'),'BAD_INPUT');
   await assert.rejects(write(key(BOT),'tgb_commitment_close',{id:a1,to:'fulfilled',workspace_id:WS_B}));
   // 남의 약속·없는 id는 없는 것으로, 기다림이 아닌 줄·약속이 아닌 줄은 바뀐 것으로.
   await refuse(close(key(BOT),b1,'fulfilled'),'NOT_FOUND');await refuse(close(key(BOT),'00000000-0000-4000-8000-00000000dead','fulfilled'),'NOT_FOUND');
   await refuse(close(key(BOT),a3,'fulfilled'),'CHANGED');await refuse(close(key(BOT),e1,'cancelled'),'CHANGED');
   assert.equal(await records(),8);assert.equal(await logs('close'),0);
   // 지킴: 옛 줄은 제목·요지·상태 그대로 대체됨, 새 줄은 상태만 지킴.
   const old=await rec(a1),r=await close(key(BOT),a1,'fulfilled');
   assert.equal(r.ok,true);assert.equal(r.action,'close');assert.equal(r.status,'fulfilled');assert.equal(r.replaced,old.ledger_id);n1=r.id;assert.notEqual(n1,a1);
   const o=await rec(a1),x=await rec(n1);
   assert.equal(o.validity,'superseded');assert.equal(o.superseded_by,n1);assert.equal(o.title,old.title);assert.equal(o.summary,old.summary);assert.equal(o.commitment_status,'waiting');
   assert.equal(x.validity,'current');assert.equal(x.commitment_status,'fulfilled');assert.equal(x.title,old.title);assert.equal(x.workspace_id,WS_A);assert.equal(x.ledger_id,r.ledger_id);
   assert.equal(await records(),9);assert.equal(await logs('close'),1);
   assert.equal(await count("select count(*)::int n from public.app_mcp_write_log where tool='tgb_commitment_close' and client_key='tgbot' and target_id=$1 and kind='commitment'",[n1]),1);
   // 감사 기록에 옛 줄 바뀜이 남는다(앱 단추와 같은 길).
   assert.ok(await count("select count(*)::int n from public.app_ledger_audit where target_table='records' and target_id=$1 and event='row_update'",[a1])>=1);
   // 두 번 누름·이미 닫힌 새 줄.
   await refuse(close(key(BOT),a1,'fulfilled'),'CHANGED');await refuse(close(key(BOT),a1,'cancelled'),'CHANGED');await refuse(close(key(BOT),n1,'cancelled'),'CHANGED');
   assert.equal(await records(),9);
  });

  await t.test('undo: only what this bot connection closed within 10 minutes; changed in the app, pressed twice, closed in the app or expired are refused',async()=>{
   // 옛 약속 id로는 되돌릴 수 없다(닫을 때 받은 새 약속 id만). 봇이 아닌 연결은 거절.
   await refuse(close(key(BOT),a1,'undo'),'NOT_FOUND');await refuse(close(key(CLAUDE),n1,'undo'),'NOT_ALLOWED');
   const u=await close(key(BOT),n1,'undo');assert.equal(u.ok,true);assert.equal(u.action,'undo');assert.equal(u.id,a1);
   const o=await rec(a1),x=await rec(n1);
   assert.equal(o.validity,'current');assert.equal(o.superseded_by,null);assert.equal(o.commitment_status,'waiting');assert.equal(x.validity,'retired');
   assert.equal(await records(),9,'undo deletes nothing');assert.equal(await logs('undo'),1);
   await refuse(close(key(BOT),n1,'undo'),'NOT_FOUND');                      // 두 번 누름
   // 되돌린 약속은 다시 닫을 수 있다(확인필요 줄도).
   const r2=await close(key(BOT),a2,'cancelled');assert.equal((await rec(r2.id)).commitment_status,'cancelled');
   // 그사이 앱에서 바뀜(앱 알림 [되돌리기]로 이미 되돌림) → 봇 되돌리기는 바뀐 것으로 거절.
   assert.equal((await app(normal(),'app_ledger_commitment_close_undo',r2.id)).ok,true);assert.equal((await rec(a2)).validity,'needs_check');
   await refuse(close(key(BOT),r2.id,'undo'),'CHANGED');
   // 앱에서 닫은 것은 봇이 되돌리지 못하고(없는 것으로), 이미 닫힌 줄을 봇이 또 닫지도 못한다.
   const viaApp=await app(normal(),'app_ledger_commitment_close',a5,'fulfilled');
   await refuse(close(key(BOT),viaApp.id,'undo'),'NOT_FOUND');await refuse(close(key(BOT),a5,'cancelled'),'CHANGED');
   // 10분이 지나면 없는 것으로(닫힌 채 그대로).
   const r4=await close(key(BOT),a4,'fulfilled');
   await pool.query("update public.app_mcp_write_log set called_at=called_at-interval '11 minutes' where target_id=$1",[r4.id]);
   await refuse(close(key(BOT),r4.id,'undo'),'NOT_FOUND');assert.equal((await rec(a4)).validity,'superseded');assert.equal((await rec(r4.id)).validity,'current');
   // 다른 작업공간 주인이 같은 봇 클라이언트 id로 와도 닿지 않는다.
   const r6=await close(key(BOT),a6,'cancelled');await assert.rejects(close(key(BOT,STRANGER),r6.id,'undo'));assert.equal((await rec(r6.id)).validity,'current');
   // 한 줄도 지워지지 않았다: 처음 8 + 봇 닫기 4(a1·a2·a4·a6) + 앱 닫기 1.
   assert.equal(await records(),13);
  });

  await t.test('switches: the off switch is SQL only, write switch and feature key still gate the tool',async()=>{
   await age();
   await assert.rejects(as('authenticated',normal(),'insert into public.app_tg_bot_alert_state(workspace_id, promise_close_on) values ($1, true)',[WS_A]),/permission denied/);
   await pool.query('insert into public.app_tg_bot_alert_state(workspace_id) values ($1) on conflict do nothing',[WS_A]);
   assert.equal((await pool.query('select promise_close_on v from public.app_tg_bot_alert_state where workspace_id=$1',[WS_A])).rows[0].v,true,'new rows default on');
   await assert.rejects(as('authenticated',normal(),'update public.app_tg_bot_alert_state set promise_close_on=false where workspace_id=$1',[WS_A]),/permission denied/);
   await pool.query('update public.app_tg_bot_alert_state set promise_close_on=false where workspace_id=$1',[WS_A]);
   await refuse(close(key(BOT),a3,'fulfilled'),'CLOSED');assert.equal((await write(key(BOT),'tgb_waiting_list',{})).can_close,false);
   assert.equal((await write(key(BOT),'tgb_alerts_due',{})).waiting.can_close,false);
   await pool.query('update public.app_tg_bot_alert_state set promise_close_on=true where workspace_id=$1',[WS_A]);
   await refuse(close(key(BOT),a3,'fulfilled'),'CHANGED');
   await pool.query("update public.app_mcp_clients set write_on=false where kind='bot'");
   await assert.rejects(close(key(BOT),a3,'fulfilled'),e=>{assert.notEqual(e.message,'CHANGED');return true;});
   await pool.query("update public.app_mcp_clients set write_on=true where kind='bot'");
   await pool.query("delete from public.app_operator_features where feature='tg_bot'");
   await refuse(close(key(BOT),a3,'fulfilled'),'NOT_ALLOWED');
   await pool.query("insert into public.app_operator_features values ($1,'tg_bot')",[WS_A]);
   await refuse(close(key(BOT),a3,'fulfilled'),'CHANGED');
  });

  await t.test('rollback order: this file first, then alerts, then base; after this rollback the button is closed again and the file can be applied again',async()=>{
   await assert.rejects(exec(await pair(ALERTS,'rollback.sql')),/TGB_ALERTS_ROLLBACK_BLOCKED: roll back 20261226060000/);
   await assert.rejects(exec(await pair(BASE,'rollback.sql')),/TG_BOT_DB_ROLLBACK_BLOCKED/);
   const n=await records();
   // 뒤 번호라도 봇이 아닌 기록(예: 합의서 모음)은 이 되돌리기를 막지 않는다. 봇 기록은 막는다.
   await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261226990000','tgb_later_x'),('20261226170000','agreement_clauses')");
   await assert.rejects(exec(await pair(STEM,'rollback.sql')),/later bot migrations applied/);
   await pool.query("delete from supabase_migrations.schema_migrations where version='20261226990000'");
   await exec(await pair(STEM,'rollback.sql'));
   await pool.query("delete from supabase_migrations.schema_migrations where version='20261226170000'");
   assert.deepEqual(await fp(),before,'catalog back to the state before this file');assert.equal(await colDefault(),'false');
   assert.equal(await count('select count(*)::int n from public.app_tg_bot_alert_state where promise_close_on'),0);
   assert.equal(await records(),n,'ledger rows stay');assert.equal(await logs('close'),4,'write log stays');
   await refuse(close(key(BOT),a3,'fulfilled'),'NOT_ALLOWED');
   assert.deepEqual(no(await readOnly(await pair(ALERTS,'postcheck.sql'))),[]);
   assert.deepEqual(no(await readOnly(await pair(STEM,'precheck.sql'))),[],'precheck after rollback');
   const ap=await run('apply',VERSION,String(++id));assert.equal(ap.ok,true,'apply again: '+ap.summary);
   assert.deepEqual(no(await readOnly(await pair(STEM,'postcheck.sql'))),[]);
   // 끝까지 되돌리기: 이 파일 → 알림 → 바탕(봇 연결 줄·기능 줄·봇 기록을 먼저 정리).
   await exec(await pair(STEM,'rollback.sql'));await exec(await pair(ALERTS,'rollback.sql'));
   await pool.query("delete from public.app_mcp_clients where kind='bot'; delete from public.app_operator_features where feature='tg_bot'; delete from public.app_mcp_read_log; delete from public.app_mcp_write_log");
   await exec(await pair(BASE,'rollback.sql'));
   assert.deepEqual(await fp(),start);assert.equal(await records(),n);
  });
 }finally{
  if(pool)await closePool(pool).catch(()=>{});
  await cluster.stop().catch(()=>{});
 }
});
