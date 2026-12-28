// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜 클라이언트 id·가상지부·가상 습관).
// TGBOT DB 모음: 봇 migration 여덟(20261226000000 바탕 → 010000 알림 → 010100 알림 예약 → 020000 둘러보기 → 030000 바로 넣기 → 040000 생활 → 050000 보고 → 060000 지난 약속 단추 열기)을
// 번호 차례로 한 DB에 통째 적용하고(사전 확인 → 시험 적용 → 적용 → 사후 확인), 번호 거꾸로 짝 rollback으로 되돌려 처음 모양과 같은지 본다.
// 앞 단계 20261225020000_slim_users_ai_off(기능 이름 24개)는 그 파일이 이 갈래에 있으면 실제 파일로, 없으면 같은 결과(이름 24개 + 기록 1행)를 손으로 만든다.
// 앱 표는 최소 모양(합성)이고, 문지기·기록 함수·연결 표 migration(20261217180000)과 입력 도우미는 저장소 원문 그대로다.
// 함께 지킬 것: 채운 뒤 봇 도구 26개 가운데 NOT_READY가 남지 않음, 알림·보고 도구가 실제로 돌아감, Claude 연결은 봇 도구 NOT_ALLOWED,
// 되돌리기(tgb_undo)의 습관·식물: 이 연결이 방금 더한 줄만·10분·바뀌었으면 CHANGED — 습관 '했음'은 앱의 체크 풀기와 같이 그 줄 지우기, 습관 기록 줄·식물 기록 줄은 휴지통.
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
// 승인형 workflow로 적용하는 여섯(번호 차례)과 SQL Editor 전용 하나(알림 예약 — Edge 배포 뒤에 적용하지만 여기서는 번호 자리에서).
const STEPS=[['20261226000000','tg_bot_db'],['20261226010000','tgb_alerts'],['20261226010100','tgb_alert_cron','editor'],['20261226020000','tg_bot_browse'],
 ['20261226030000','tg_bot_reading_add'],['20261226040000','tg_bot_life'],['20261226050000','tgb_report_add'],['20261226060000','tgb_commitment_close_open'],
 // 봇 알림 표 셋의 '봇 기능 작업공간만' 제한(20270103001000)도 함께 걸고, 아래 봇 도구·예약 시험이 그대로 도는지 본다.
 ['20270103001000','tg_bot_alert_feature']];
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
  create function private.app_my_feature_workspaces(p_feature text) returns setof uuid language sql stable security definer set search_path = '' as
    $$ select f.workspace_id from public.app_operator_features f where f.feature = p_feature and f.workspace_id in (select private.app_my_owner_workspaces()) $$;
  revoke all on function private.app_my_feature_workspaces(text) from public, anon, service_role;
  grant execute on function private.app_my_feature_workspaces(text) to authenticated;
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

  -- ── 앱 표(합성, 운영 칸 이름·정책 이름). 여덟 migration의 사전 조건과 함수가 닿는 칸만 ──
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
  -- 원장(칸 이름은 저장소 20261021082000_ledger_schema의 것 그대로, 검사·외래 키는 뺌).
  create table public.app_ledger_records(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, kind text not null default 'commitment', ledger_id text,
    title text, summary text, scope text, topic_id uuid, sensitivity text, importance text, validity text, confidence text, verification text, date_start date, date_end date,
    date_precision text, date_note text, event_status text, decision_type text, decision_reason text, evidence_type text, counterparty text, commitment_status text,
    follow_up_on date, superseded_by uuid, supersede_reason text, note text, import_id uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  ${ownerAll('app_ledger_records','ledger_owner')}
  create function public.app_ledger_commitment_close(p_id uuid, p_to text) returns jsonb language plpgsql security invoker set search_path = '' as
    $$ begin return pg_catalog.jsonb_build_object('ok', true, 'id', p_id, 'status', p_to); end $$;
  -- 되돌리기도 이 시험에서는 빈 흉내다(실제 원문으로 보는 시험은 tg-bot-commitment-close-db.test.mjs).
  create function public.app_ledger_commitment_close_undo(p_new_id uuid) returns jsonb language plpgsql security invoker set search_path = '' as
    $$ begin return pg_catalog.jsonb_build_object('ok', true, 'id', p_new_id); end $$;
  revoke all on function public.app_ledger_commitment_close_undo(uuid) from public, anon;
  grant execute on function public.app_ledger_commitment_close_undo(uuid) to authenticated;
  create function public.app_meeting_set_links(p_id uuid, p_base timestamptz, p_links jsonb) returns jsonb language plpgsql security invoker set search_path = '' as
    $$ begin return pg_catalog.jsonb_build_object('ok', true, 'id', p_id); end $$;
  revoke all on function public.app_ledger_commitment_close(uuid, text), public.app_meeting_set_links(uuid, timestamptz, jsonb) from public, anon;
  grant execute on function public.app_ledger_commitment_close(uuid, text), public.app_meeting_set_links(uuid, timestamptz, jsonb) to authenticated;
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
    public.app_repeat_checks, public.app_repeat_entries, public.app_note_timeline, public.app_ledger_records, public.app_record_links to authenticated;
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
// 카탈로그 지문(줄 값 없음): 함수·표·칸·제약·정책·트리거·색인·예약·migration 기록. 여덟을 적용하기 전과 모두 되돌린 뒤가 같아야 한다.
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

test('tg bot db all: eight migrations applied in order on one database, postchecks, tools run, undo for habit and plant rows, rollbacks in reverse restore the start',{timeout:420000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-bot-all-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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

  await t.test('step 0: the slim-users migration (24 feature names) is applied before the bot migrations',async()=>{
   if(existsSync(new URL('../../supabase/migrations/'+SLIM+'.sql',import.meta.url))){
    await exec(await read('supabase/migrations/'+SLIM+'.sql'));t.diagnostic('20261225020000: real file applied');
   }else{
    // 그 파일은 다른 PR(#5082) 것이라 이 갈래에 없다: 같은 결과(이름 24개·기록 1행·운영자 작업공간에 full_app 줄)를 손으로 만든다.
    await pool.query(featureCheck([...F22,'ai_on','full_app']));
    await pool.query("insert into public.app_operator_features select workspace_id, 'full_app' from public.app_operator_features where feature = 'calls'");
    await pool.query("insert into supabase_migrations.schema_migrations(version, name) values ('20261225020000', 'slim_users_ai_off')");t.diagnostic('20261225020000: file absent here, same end state built by hand');
   }
   assert.equal(await count("select count(*)::int n from supabase_migrations.schema_migrations where version='20261225020000' and name='slim_users_ai_off'"),1);
   assert.equal(await count("select (length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) / 2)::int n from pg_constraint where conname='app_operator_features_feature_check'"),24);
  });

  const start=(await pool.query(FINGERPRINT)).rows;
  await t.test('steps 1-8: each migration passes its precheck, dry-run, apply and postcheck on top of the ones before it',async()=>{
   let id=9900;
   for(const [version,name,how] of STEPS){
    const stem=version+'_'+name,[precheck,postcheck]=await Promise.all([pair(stem,'precheck.sql'),pair(stem,'postcheck.sql')]);
    assert.deepEqual(no(await readOnly(precheck)),[],stem+' precheck');
    if(how==='editor'){
     await exec(await read('supabase/migrations/'+stem+'.sql'));                                  // SQL Editor 전용(예약 등록)
    }else{
     const before=(await pool.query(FINGERPRINT)).rows;
     const dry=await run('dry-run',version,String(++id));assert.equal(dry.ok,true,stem+' dry-run: '+dry.summary);
     assert.deepEqual((await pool.query(FINGERPRINT)).rows,before,stem+' dry-run changed something');
     const ap=await run('apply',version,String(++id));assert.equal(ap.ok,true,stem+' apply: '+ap.summary);
     const again=await run('apply',version,String(++id));assert.equal(again.ok,false,stem+' second apply must be refused');
    }
    assert.deepEqual(no(await readOnly(postcheck)),[],stem+' postcheck');
    assert.equal(await count('select count(*)::int n from supabase_migrations.schema_migrations where version=$1 and name=$2',[version,name]),1,stem);
   }
   // 앞 migration의 사후 확인이 뒤 migration 때문에 깨지지 않는다(바탕은 자리 함수 수를 보므로 빼고 본다).
   // 알림의 두 항목만 예외: '스위치 처음 값 꺼짐'은 지난 약속 단추 열기(060000)가 켜짐으로 바꾸고, '표마다 정책 하나'는 20270103001000이 제한 정책을 하나씩 더해 둘이 된다.
   for(const [version,name] of STEPS.slice(1))assert.deepEqual(no(await readOnly(await pair(version+'_'+name,'postcheck.sql'))),version==='20261226010000'?['one owner policy per table for authenticated','switch column default off']:[],version+' postcheck after all');
  });

  await t.test('after all eight: no bot tool is left NOT_READY, Claude is refused everywhere, the bot key reaches every tool',async()=>{
   const left=(await pool.query("select proname from pg_proc where pronamespace='private'::regnamespace and proname like 'app\\_mcp\\_w\\_tgb\\_%' and prosrc ~ 'NOT_READY' order by 1")).rows.map(r=>r.proname);
   assert.deepEqual(left,[]);
   const tools=(await pool.query("select unnest(private.app_mcp_write_ext_tools()) as t")).rows.map(r=>r.t).filter(x=>x.startsWith('tgb_'));assert.equal(tools.length,26);
   await pool.query(`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on)
     values ($1,$2,'tgbot','텔레그램 봇','https://bot.example.test/functions/v1/tg-bot','bot',true,true)`,[WS_A,BOT]);
   // 기능 줄이 없으면 봇 열쇠는 모두 거절(운영자 작업공간 전용).
   const answer=async(k,tool)=>{try{await write(k,tool,{});return 'ok';}catch(e){return e.message;}};
   const noKey={};for(const tool of tools){const v=await answer(key(BOT),tool);if(v!=='NOT_ALLOWED')noKey[tool]=v;}
   assert.deepEqual(noKey,{},'bot key without the tg_bot feature row');
   await pool.query("insert into public.app_operator_features values ($1,'tg_bot')",[WS_A]);
   // 봇이 아닌 연결은 입력을 보기 전에 거절된다(다른 연결에는 없는 도구와 같다).
   const claude={};for(const tool of tools){const v=await answer(key(CLAUDE),tool);if(v!=='NOT_ALLOWED')claude[tool]=v;}
   assert.deepEqual(claude,{},'Claude key');
   const seen={};
   for(const tool of tools){
    try{const r=await write(key(BOT),tool,{});seen[tool]=r&&r.ok===false?'refused':'ok';}catch(e){seen[tool]=e.message;}
    await age();await pool.query("update public.app_mcp_read_log set called_at=called_at-interval '2 minutes'");
   }
   // 빈 입력으로 불렀을 때 봇 열쇠가 받는 답: 됨 또는 입력·대상 오류뿐(문지기 거절·준비 안 됨·없는 표/함수 오류가 아니어야 한다). tgb_commitment_close도 열려 있다(060000).
   const allowed=['ok','refused','BAD_INPUT','NOT_FOUND'];
   const bad=Object.entries(seen).filter(([,v])=>!allowed.includes(v));
   assert.deepEqual(bad,[],JSON.stringify(seen));
   t.diagnostic('bot key, empty input: '+JSON.stringify(seen));
  });

  await t.test('alerts and reports run for real on this database (never applied before this test)',async()=>{
   // 알림 설정 읽기·깰 사람 목록·오늘 보낼 것.
   const got=await write(key(BOT),'tgb_alerts_get',{});assert.equal(got.ok,true,JSON.stringify(got));
   const wake=await svc('app_tg_bot_alerts_wake');assert.ok(Array.isArray(wake),JSON.stringify(wake));
   for(const role of ['authenticated','anon'])await refuse(as(role,role==='anon'?null:normal(),'select public.app_tg_bot_alerts_wake()'),'permission denied for function app_tg_bot_alerts_wake');
   const due=await write(key(BOT),'tgb_alerts_due',{});assert.equal(due.ok,true,JSON.stringify(due));
   const waiting=await write(key(BOT),'tgb_waiting_list',{});assert.equal(waiting.ok,true,JSON.stringify(waiting));
   // 알림 표 셋: 서버 키·비로그인은 닿지 못하고, 남(다른 작업공간 주인)에게는 한 줄도 보이지 않는다(주인 RLS — 도구 함수가 INVOKER라 주인 권한으로 쓴다).
   await write(key(BOT),'tgb_alerts_due',{});
   for(const tbl of ['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent']){
    for(const role of ['service_role','anon'])await assert.rejects(as(role,null,`select count(*) from public.${tbl}`),/permission denied/,tbl+' '+role);
    assert.equal((await as('authenticated',normal(STRANGER),`select count(*)::int n from public.${tbl}`))[0].n,0,tbl);}
   // 예약: 깰 사람이 없으면 바깥을 부르지 않는다(등록된 명령을 그대로 한 번 돌려 본다).
   const job=(await pool.query("select schedule, command from cron.job where jobname='web2_tgb_alert_tick'")).rows[0];assert.equal(job.schedule,'*/5 * * * *');
   const sentBefore=await count('select count(*)::int n from net.sent');await pool.query(job.command);
   if((await svc('app_tg_bot_alerts_wake')).length===0)assert.equal(await count('select count(*)::int n from net.sent'),sentBefore);
   for(const s of (await pool.query('select decrypted_secret from vault.decrypted_secrets')).rows)assert.ok(!job.command.includes(s.decrypted_secret));   // 예약 명령에 비밀값·주소 값이 없다(금고에서 읽음)
   // 보고: 목록 읽기(op list)는 기록을 남기지 않고, 봇 열쇠가 아니면 거절.
   const before=await count('select count(*)::int n from public.app_mcp_write_log');
   const list=await write(key(BOT),'tgb_report_add',{op:'list'});assert.equal(list.ok,true,JSON.stringify(list));
   assert.equal(await count('select count(*)::int n from public.app_mcp_write_log'),before);
   await refuse(write(key(CLAUDE),'tgb_report_add',{op:'list'}),'NOT_ALLOWED');
  });

  await t.test('tgb_undo for life: habit check row removed like unchecking in the app, entry and plant rows to trash; only what this connection just added',async()=>{
   const day=(await pool.query("select ((now() at time zone 'Asia/Seoul')::date)::text d")).rows[0].d;
   await pool.query('delete from public.app_mcp_write_log');
   // ① 습관 '했음'(했다·안 했다 꼴): 봇이 방금 체크한 줄 → 되돌리기 = 그 날짜 줄이 없어짐(앱에서 체크를 푼 것과 같음).
   const h1=await write(key(BOT),'tgb_habit_set',{track_id:T_CHECK,day,mode:'new'});assert.equal(h1.action,'set');assert.equal(h1.id,T_CHECK);
   assert.equal(await count('select count(*)::int n from public.app_repeat_checks where track_id=$1 and day=$2',[T_CHECK,day]),1);
   assert.deepEqual(await write(key(BOT),'tgb_undo',{kind:'habit',id:T_CHECK,day,version:h1.version}),{ok:true,kind:'habit',id:T_CHECK,action:'undo'});
   assert.equal(await count('select count(*)::int n from public.app_repeat_checks where track_id=$1 and day=$2',[T_CHECK,day]),0);
   assert.equal(await count("select count(*)::int n from public.app_mcp_write_log where tool='tgb_undo' and kind='habit' and action='undo' and target_id=$1 and target_day=$2",[T_CHECK,day]),1);
   await refuse(write(key(BOT),'tgb_undo',{kind:'habit',id:T_CHECK,day}),'CHANGED');                // 두 번 되돌리기
   // 다시 체크할 수 있다(되돌린 뒤 같은 날).
   await age();const h2=await write(key(BOT),'tgb_habit_set',{track_id:T_CHECK,day,mode:'new'});assert.equal(h2.action,'set');
   // ② 그 뒤 앱에서 고친 줄(쪽 수를 적음)은 되돌리지 않는다 — 줄이 남는다.
   await pool.query('update public.app_repeat_checks set num=12 where track_id=$1 and day=$2',[T_CHECK,day]);
   await refuse(write(key(BOT),'tgb_undo',{kind:'habit',id:T_CHECK,day}),'CHANGED');
   assert.equal(await count('select count(*)::int n from public.app_repeat_checks where track_id=$1 and day=$2 and num=12',[T_CHECK,day]),1);
   // ③ 앱이 먼저 체크해 둔 날(봇이 더한 줄이 아님)은 봇이 지우지 못한다: 봇의 'new'는 아무것도 쓰지 않으므로 되돌릴 기록도 없다.
   await pool.query("insert into public.app_repeat_checks(track_id, workspace_id, day) values ($1,$2,$3::date - 1)",[T_GYM,WS_A,day]);
   const yday=(await pool.query('select ($1::date - 1)::text d',[day])).rows[0].d;
   await refuse(write(key(BOT),'tgb_undo',{kind:'habit',id:T_GYM,day:yday}),'NOT_FOUND');
   assert.equal(await count('select count(*)::int n from public.app_repeat_checks where track_id=$1',[T_GYM]),1);
   // ④ 10분이 지난 것·다른 연결이 남긴 것·날짜가 다른 것은 없는 것으로.
   await age();const h3=await write(key(BOT),'tgb_habit_set',{track_id:T_GYM,day,mode:'new'});assert.equal(h3.action,'set');
   await refuse(write(key(BOT),'tgb_undo',{kind:'habit',id:T_GYM,day:yday}),'NOT_FOUND');
   await pool.query("update public.app_mcp_write_log set called_at=now()-interval '11 minutes' where tool='tgb_habit_set' and target_id=$1",[T_GYM]);
   await refuse(write(key(BOT),'tgb_undo',{kind:'habit',id:T_GYM,day}),'NOT_FOUND');
   assert.equal(await count('select count(*)::int n from public.app_repeat_checks where track_id=$1 and day=$2',[T_GYM,day]),1);
   await pool.query("update public.app_mcp_write_log set called_at=now()-interval '9 minutes' where tool='tgb_habit_set' and target_id=$1",[T_GYM]);
   await refuse(write(key(CLAUDE),'tgb_undo',{kind:'habit',id:T_GYM,day}),'NOT_ALLOWED');
   assert.equal((await write(key(BOT),'tgb_undo',{kind:'habit',id:T_GYM,day})).ok,true);            // 9분은 됨, 날짜를 안 줘도 기록의 날짜로
   assert.equal(await count('select count(*)::int n from public.app_repeat_checks where track_id=$1 and day=$2',[T_GYM,day]),0);
   // ⑤ 습관 기록 줄(거리): 휴지통으로(줄은 남고 deleted_at). 고친 뒤에는 거절.
   await age();const e1=await write(key(BOT),'tgb_habit_set',{track_id:T_RUN,day,mode:'new',distance:5.2,seconds:1800});assert.equal(e1.action,'create');
   assert.deepEqual(await write(key(BOT),'tgb_undo',{kind:'habit',id:e1.id,version:e1.version}),{ok:true,kind:'habit',id:e1.id,action:'undo'});
   assert.equal(await count('select count(*)::int n from public.app_repeat_entries where id=$1 and deleted_at is not null',[e1.id]),1);
   await refuse(write(key(BOT),'tgb_undo',{kind:'habit',id:e1.id}),'CHANGED');
   await age();const e2=await write(key(BOT),'tgb_habit_set',{track_id:T_RUN,day,mode:'new',distance:3,seconds:1200});
   await pool.query("update public.app_repeat_entries set sort=5 where id=$1",[e2.id]);
   await refuse(write(key(BOT),'tgb_undo',{kind:'habit',id:e2.id}),'CHANGED');
   assert.equal(await count('select count(*)::int n from public.app_repeat_entries where id=$1 and deleted_at is null',[e2.id]),1);
   // ⑥ 식물 기록 줄: 휴지통으로. 붙여 쓴 것(append)·앱이 만든 줄은 되돌리지 않는다.
   await age();const p1=await write(key(BOT),'tgb_plant_record_add',{note_id:N_PLANT,day,memo:'가상 새잎'});assert.equal(p1.action,'create');
   assert.deepEqual(await write(key(BOT),'tgb_undo',{kind:'plant_record',id:p1.id,day}),{ok:true,kind:'plant_record',id:p1.id,action:'undo'});
   assert.equal(await count('select count(*)::int n from public.app_note_timeline where id=$1 and deleted_at is not null',[p1.id]),1);
   await refuse(write(key(BOT),'tgb_undo',{kind:'plant_record',id:p1.id}),'CHANGED');
   const appRow=(await pool.query("insert into public.app_note_timeline(note_id, day, memo) values ($1,$2,'앱에서 적음') returning id",[N_PLANT,day])).rows[0].id;
   await refuse(write(key(BOT),'tgb_undo',{kind:'plant_record',id:appRow}),'NOT_FOUND');
   assert.equal(await count('select count(*)::int n from public.app_note_timeline where id=$1 and deleted_at is null',[appRow]),1);
   // ⑦ 생활 기능이 꺼진 작업공간이면 거절. 노트 등 바탕 갈래는 그대로(없는 기록은 NOT_FOUND).
   await pool.query("delete from public.app_operator_features where workspace_id=$1 and feature='life'",[WS_A]);
   await refuse(write(key(BOT),'tgb_undo',{kind:'habit',id:T_CHECK,day}),'NOT_ALLOWED');
   await pool.query("insert into public.app_operator_features values ($1,'life')",[WS_A]);
   await refuse(write(key(BOT),'tgb_undo',{kind:'note',id:N_PLANT}),'NOT_FOUND');
   for(const bad of [{kind:'habit'},{kind:'habit',id:T_CHECK,day:'2099-01-01'},{kind:'habit',id:T_CHECK,day:'x'},{kind:'plant',id:N_PLANT}])await refuse(write(key(BOT),'tgb_undo',bad),'BAD_INPUT');
  });

  await t.test('rollbacks in reverse order restore the starting catalog; a rollback out of order is refused',async()=>{
   // 차례를 건너뛴 되돌리기(바탕 먼저)는 멈춘다.
   await assert.rejects(exec(await pair('20261226000000_tg_bot_db','rollback.sql')),/TG_BOT_DB_ROLLBACK_BLOCKED/);
   for(const [version,name] of [...STEPS].reverse()){
    const stem=version+'_'+name;
    if(version==='20261226000000'){
     // 바탕은 봇 연결 줄·기능 줄·봇 도구 기록이 남아 있으면 멈춘다 — 운영에서 먼저 정리하는 것들.
     await assert.rejects(exec(await pair(stem,'rollback.sql')),/TG_BOT_DB_ROLLBACK_BLOCKED/);
     await pool.query("delete from public.app_mcp_clients where kind='bot'; delete from public.app_operator_features where feature='tg_bot'; delete from public.app_mcp_read_log; delete from public.app_mcp_write_log");
    }
    await exec(await pair(stem,'rollback.sql'));
    assert.equal(await count('select count(*)::int n from supabase_migrations.schema_migrations where version=$1',[version]),0,stem+' history row');
    assert.deepEqual(no(await readOnly(await pair(stem,'precheck.sql'))),[],stem+' precheck after rollback (can be applied again)');
   }
   assert.deepEqual((await pool.query(FINGERPRINT)).rows,start);
   assert.equal(await count("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname like 'app\\_tg\\_bot\\_%'"),0);
   assert.equal(await count("select count(*)::int n from cron.job where jobname like 'web2_tg%'"),0);
   // 앱이 적어 둔 줄과 봇이 적은 줄은 되돌리기로 지워지지 않는다(휴지통 표시도 그대로).
   assert.equal(await count('select count(*)::int n from public.app_repeat_entries')>=2,true);assert.equal(await count('select count(*)::int n from public.app_note_timeline')>=2,true);
  });
 }finally{
  if(pool)await closePool(pool).catch(()=>{});
  await cluster.stop().catch(()=>{});
 }
});
