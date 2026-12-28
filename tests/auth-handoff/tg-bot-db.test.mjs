// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜 클라이언트 id·가상지부·가상회의).
// TGBOT-2-db(20261226000000_tg_bot_db, 설계 docs/design/tg-bot-db.md): 텔레그램 봇의 DB 바탕.
// 지킬 것: 승인형 workflow 확장 규칙·전체 흐름(dry-run 무변화·apply·postcheck·두 번째 apply 거절), 앞 원문·기능 이름 수·휴지통 트리거가 다르면 멈춤,
// Claude 연결은 적용 전후 똑같이 통과(봇 도구는 NOT_ALLOWED·목록 답 tgb false), 봇 연결은 기존 읽기 도구와 봇 쓰기 목록만(원장 쓰기·통화 고치기·텔레그램 보내기 거절),
// 읽기 봇 도구는 읽기 기록에만 세고 쓰기 상한과 따로, 상한은 연결마다, 자리 함수는 NOT_READY, tgb_commitment_close는 닫힘,
// 이름 찾기·최근 대상, 되돌리기(이 연결이 방금 만든 것만·10분·고쳤으면 CHANGED·휴지통으로), 구글 문지기(읽기·쓰기 가름),
// 짝짓기 코드(일반 로그인만 만들고 한 번·10분), 받은 번호·만들기 한 번, 단추(누른 사람·방·만료·한 번), 기다리는 답, 맡은 글, 보낸 메시지 표,
// 갱신 열쇠 잡기→저장, 끊기 때 비움, 30일 직접 안 쓰면 비움(예약 알림은 쓴 것으로 안 셈), 암호문은 화면 쪽에 안 나감, 봇 표는 API 역할이 직접 못 고침, 되돌리기 뒤 snapshot 그대로.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B,PROJECT_A,PROJECT_A2,ORG_A,MEETING_A} from './basket4-fixture.mjs';
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261226000000',name='tg_bot_db',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CLAUDE='31000000-0000-4000-8000-0000000000c1',BOT='31000000-0000-4000-8000-0000000000b1',PHOTO='31000000-0000-4000-8000-0000000000c3';
const SESSION_NEW='40000000-0000-4000-8000-000000000002',SESSION_B='40000000-0000-4000-8000-000000000003';
const ORG_A2='23000000-0000-4000-8000-0000000000a2',FOLDER_PLANTS='27000000-0000-4000-8000-000000000001',FOLDER_SUB='27000000-0000-4000-8000-000000000002';
const TG_A=700001,TG_B=700002,CT='QUFBQUFBQUFBQUFBQUFBQUFBQUE.v1:ct',CT2='QkJCQkJCQkJCQkJCQkJCQkJCQkI.v1:ct';
const sha=s=>createHash('sha256').update(s).digest('hex');
const FEATURES=['calls','telegram','gdrive_photos','files','dev_inbox','family','ai_no_cap','arsenal','outside','ppwu_forms','nojo_words','blog','photo_content',
 'mcp_write','brief_plus','photo_people','bargaining','tg_send','ledger_tidy_dry','ledger_tidy','life','weekly_report','ai_on','full_app'];
const featureCheck=list=>`alter table public.app_operator_features drop constraint app_operator_features_feature_check;
  alter table public.app_operator_features add constraint app_operator_features_feature_check check (feature in (${list.map(f=>"'"+f+"'").join(', ')}))`;

// 앞 단계 함수 원문은 저장소 migration 파일에서 그대로 가져온다(운영 원문 해시와 같게 — 사전 확인이 md5를 본다).
const fnBlock=(src,fname)=>{
 const re=new RegExp('create (or replace )?function '+fname.replace('.','\\.')+'\\(','g');const all=[...src.matchAll(re)];
 if(!all.length)throw new Error('missing '+fname);const i=all.at(-1).index,a=src.indexOf('$$',i),b=src.indexOf('$$',a+2)+2;
 return src.slice(i,b).replace(/^create function/,'create or replace function')+';';
};
// 휴지통 트리거(합성, 운영과 같은 모양: BEFORE DELETE 줄마다 — 삭제를 가로채 deleted_at만 채운다).
const softDelete=table=>`
  create function private.t_soft_${table}() returns trigger language plpgsql security definer set search_path = '' as $f$
    begin update public.${table} set deleted_at = pg_catalog.now() where id = old.id and deleted_at is null; return null; end $f$;
  create trigger ${table}_a_trash_before_delete before delete on public.${table} for each row execute function private.t_soft_${table}();`;
const prereq=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create function auth.jwt() returns jsonb language sql stable
    as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.jwt() to anon, authenticated, service_role;
  create table auth.sessions(id uuid primary key, user_id uuid not null, created_at timestamptz not null default now());
  create table auth.oauth_clients(id uuid primary key, client_name text, redirect_uris text not null, client_type text not null default 'public', deleted_at timestamptz);
  insert into auth.oauth_clients(id, client_name, redirect_uris) values ('${CLAUDE}', 'Claude', 'https://claude.example.test/api/mcp/auth_callback');
  create schema cron;
  grant usage on schema cron to supabase_read_only_user;
  create table cron.job(jobid bigserial primary key, schedule text not null, command text not null, active boolean default true, jobname text unique);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
    $f$ insert into cron.job(jobname, schedule, command) values (job_name, schedule, command) returning jobid $f$;
  create function cron.unschedule(job_name text) returns boolean language plpgsql as
    $f$ begin delete from cron.job where jobname = job_name; if not found then raise exception 'no job'; end if; return true; end $f$;
  select cron.schedule('web2_feed_tick', '* * * * *', 'select 1');
  create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path = '' as
    $$ select workspace_id from public.app_workspace_members where user_id = (select auth.uid()) and role = 'owner' $$;
  grant execute on function private.app_my_owner_workspaces() to authenticated;
  create table public.app_operator_features(workspace_id uuid not null references public.app_workspaces(id) on delete cascade, feature text not null,
    primary key (workspace_id, feature),
    constraint app_operator_features_feature_check check (feature in (${FEATURES.map(f=>"'"+f+"'").join(', ')})));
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
  -- 잠근 노트 폴더(합성): 시험이 바꿀 수 있게 설정 값에서 읽는다.
  create function private.app_mcp_note_locks() returns jsonb language sql stable security definer set search_path = '' as
    $$ select coalesce(nullif(current_setting('test.note_locks', true), ''), '{}')::jsonb $$;
  grant execute on function private.app_mcp_note_locks() to authenticated;
  create table public.app_mcp_settings(workspace_id uuid primary key references public.app_workspaces(id) on delete cascade, enabled boolean not null default false,
    allowed_client_id text, revoked_before timestamptz, updated_at timestamptz not null default now(),
    area_diary boolean not null default true, area_calls boolean not null default true, area_recordings boolean not null default true,
    area_basket boolean not null default true, area_family boolean not null default true, area_telegram boolean not null default true,
    write_enabled boolean not null default false);
  alter table public.app_mcp_settings enable row level security;
  revoke all on table public.app_mcp_settings from public, anon, authenticated, service_role;
  grant select on table public.app_mcp_settings to authenticated;
  grant update (enabled, revoked_before, updated_at, area_diary, area_calls, area_recordings, area_basket, area_family, area_telegram, write_enabled)
    on table public.app_mcp_settings to authenticated;
  create policy app_mcp_settings_owner_select on public.app_mcp_settings for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create policy app_mcp_settings_owner_update on public.app_mcp_settings for update to authenticated
    using (private.app_is_workspace_owner(workspace_id) and coalesce((select auth.jwt()) ->> 'client_id', '') = '')
    with check (private.app_is_workspace_owner(workspace_id) and coalesce((select auth.jwt()) ->> 'client_id', '') = '');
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
  grant update (undone_at) on table public.app_mcp_write_log to authenticated;
  create policy app_mcp_write_log_owner_select on public.app_mcp_write_log for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  -- 기록 표(합성, 운영 칸 이름).
  create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), kind text not null default 'note',
    title text, raw_text text, metadata jsonb not null default '{}'::jsonb, deleted_at timestamptz, attachments jsonb not null default '[]'::jsonb,
    updated_at timestamptz not null default now());
  create table public.app_note_folders(id uuid primary key, workspace_id uuid not null references public.app_workspaces(id), parent_id uuid, name text not null, table_view jsonb);
  alter table public.app_suborganizations add column deleted_at timestamptz;
  create table public.app_suborganization_updates(id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.app_suborganizations(id),
    raw_text text, occurred_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz);
  alter table public.app_spaces add column name text, add column deleted_at timestamptz;
  create table public.app_business_records(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id),
    space_id uuid not null references public.app_spaces(id), body text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz);
  alter table public.app_meetings add column meeting_at timestamptz, add column created_at timestamptz not null default now(),
    add column updated_at timestamptz not null default now(), add column deleted_at timestamptz;
  revoke all on public.app_notes, public.app_note_folders, public.app_suborganization_updates, public.app_business_records, public.app_meetings from anon, authenticated, service_role;
  grant select, delete on public.app_notes, public.app_suborganization_updates, public.app_business_records, public.app_meetings to authenticated;
  grant insert, update on public.app_notes to authenticated;
  grant insert on public.app_suborganization_updates, public.app_business_records to authenticated;
  grant select on public.app_spaces, public.app_note_folders, public.app_suborganizations to authenticated;
  ${['app_notes','app_suborganization_updates','app_business_records','app_meetings'].map(softDelete).join('')}
  create table public.app_tg_send_sessions(workspace_id uuid primary key, status text not null);
  update public.app_suborganizations set name = '가상지부' where id = '${ORG_A}';
  insert into public.app_suborganizations(id, workspace_id, name) values ('${ORG_A2}', '${WS_A}', '가상지부 준비위');
  update public.app_suborganizations set name = '다른 가상지부' where workspace_id = '${WS_B}';
  update public.app_spaces set name = '가상사업' where id = '${PROJECT_A}';
  update public.app_spaces set name = '가상 사업 둘' where id = '${PROJECT_A2}';
  update public.app_meetings set title = '가상회의', meeting_at = '2026-12-20T05:00:00Z' where id = '${MEETING_A}';
  insert into public.app_suborganization_updates(organization_id, raw_text, occurred_at) values ('${ORG_A2}', 'x', now() - interval '1 day'), ('${ORG_A}', 'y', now() - interval '3 days');
  insert into public.app_business_records(workspace_id, space_id, body, created_at) values ('${WS_A}', '${PROJECT_A2}', 'z', now() - interval '2 days');
  insert into public.app_note_folders(id, workspace_id, parent_id, name, table_view) values
    ('${FOLDER_PLANTS}', '${WS_A}', null, '식물', '{"life":"plants"}'), ('${FOLDER_SUB}', '${WS_A}', '${FOLDER_PLANTS}', '베란다', null);
  insert into public.app_notes(workspace_id, title, metadata, updated_at) values
    ('${WS_A}', '가상 몬스테라', '{"folder_id":"${FOLDER_PLANTS}"}', now() - interval '1 hour'),
    ('${WS_A}', '가상 고무나무', '{"folder_id":"${FOLDER_SUB}"}', now() - interval '2 hours'),
    ('${WS_A}', '식물 아닌 노트', '{}', now());
  insert into public.app_mcp_settings(workspace_id, enabled, allowed_client_id, write_enabled) values ('${WS_A}', true, '${CLAUDE}', true), ('${WS_B}', true, '${CLAUDE}', true);
  insert into public.app_operator_features values ('${WS_A}', 'mcp_write'), ('${WS_A}', 'family'), ('${WS_B}', 'mcp_write');
  insert into auth.sessions(id, user_id, created_at) values ('${SESSION_NEW}', '${OWNER}', now() - interval '1 hour'), ('${SESSION_B}', '${STRANGER}', now() - interval '1 hour');
  insert into supabase_migrations.schema_migrations(version, name) values ('20261128120000', 'mcp_claude_attach'), ('20261212130000', 'mcp_claude_open_all'),
    ('20261215030000', 'tg_send_db'), ('20261216220000', 'bargaining_mcp_read');`;
// 쓰기 입구(합성): 운영 public.app_mcp_write의 앞머리(묶음 도구는 갈래로)와, 되돌리기 시험에 쓸 만들기 셋만 흉내 낸다. 문지기·기록 함수는 운영 원문 그대로 부른다.
const writeEntry=`
  create function public.app_mcp_write(p_tool text, p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
  declare v_args jsonb := coalesce(p_args, '{}'::jsonb); v_ws uuid; v_id uuid; v_after timestamptz; v_kind text;
  begin
    if p_tool = any (private.app_mcp_write_ext_tools()) then return private.app_mcp_write_ext(p_tool, v_args); end if;
    v_ws := private.app_mcp_write_gate(p_tool);
    if p_tool = 'web2_note_create' then
      v_kind := 'note';
      insert into public.app_notes(workspace_id, kind, title, raw_text) values (v_ws, 'note', v_args ->> 'title', v_args ->> 'body') returning id, updated_at into v_id, v_after;
    elsif p_tool = 'web2_org_record_add' then
      v_kind := 'org_record';
      insert into public.app_suborganization_updates(organization_id, raw_text) values ((v_args ->> 'org_id')::uuid, v_args ->> 'text') returning id, updated_at into v_id, v_after;
    elsif p_tool = 'web2_business_record_add' then
      v_kind := 'business_record';
      insert into public.app_business_records(workspace_id, space_id, body) values (v_ws, (v_args ->> 'space_id')::uuid, v_args ->> 'body') returning id, updated_at into v_id, v_after;
    else
      raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
    end if;
    perform private.app_mcp_write_note(v_ws, p_tool, v_kind, v_id, null, 'create', null, 0, 1, v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', v_kind, 'id', v_id, 'version', v_after, 'action', 'create'));
  end $$;
  revoke all on function public.app_mcp_write(text, jsonb) from public, anon, service_role;
  grant execute on function public.app_mcp_write(text, jsonb) to authenticated;
  -- 묶음 갈래가 부르는 기존 도구 함수 둘(합성): 운영 함수처럼 첫머리에서 자기 이름으로 쓰기 문지기를 부른다.
  create function private.app_mcp_w_ledger_add(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as
    $$ begin perform private.app_mcp_write_gate('web2_ledger_add'); return '{"result":{"ok":true}}'::jsonb; end $$;
  create function private.app_mcp_w_tg_send(p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as
    $$ begin perform private.app_mcp_write_gate('web2_tg_send'); return '{"result":{"ok":true}}'::jsonb; end $$;
  grant execute on function private.app_mcp_w_ledger_add(jsonb), private.app_mcp_w_tg_send(jsonb) to authenticated;`;

test('tg bot db: plan, dry-run, apply, bot gate list, limits, placeholders, names, undo, google gate, pairing, claims, buttons, holds, key lock, unlink, auto lock, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-bot-db-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false,options:'-c cron.timezone=GMT'}));
  await pool.query(fixture);await pool.query(prereq);
  const [r1,r3,w1,att,x1,tg,tg2,bar,clients]=await Promise.all(['20261120090000_mcp_claude_read','20261127120000_mcp_claude_read_areas','20261128100000_mcp_claude_write',
   '20261128120000_mcp_claude_attach','20261212130000_mcp_claude_open_all','20261215030000_tg_send_db','20261217140000_tg_send_2_db','20261216220000_bargaining_mcp_read',
   '20261217180000_mcp_clients'].map(f=>read('supabase/migrations/'+f+'.sql')));
  const load=async(src,fname,sig,to='authenticated')=>{await pool.query(fnBlock(src,fname));
   await pool.query(to==='service_role'?`revoke all on function ${fname}${sig} from public, anon, authenticated; grant execute on function ${fname}${sig} to service_role;`
    :`revoke all on function ${fname}${sig} from public, anon, service_role; grant execute on function ${fname}${sig} to authenticated;`);};
  // 20261217180000(연결 표)의 앞 판 원문 → 그 migration을 그대로 적용 → 텔레그램 보내기 2단계의 묶음 목록·갈래.
  for(const a of [[bar,'private.app_mcp_gate','(text)'],[w1,'private.app_mcp_write_check','(boolean)'],
    [w1,'private.app_mcp_write_note','(uuid, text, text, uuid, date, text, jsonb, integer, integer, timestamptz)'],[w1,'private.app_mcp_w_text','(jsonb, text, integer, boolean)'],
    [x1,'private.app_mcp_w_keys','(jsonb, text[])'],[r1,'private.app_mcp_arg','(text, integer)'],[r3,'private.app_mcp_uuid','(text)'],[r1,'private.app_mcp_clip','(text, integer)'],
    [tg,'private.app_mcp_write_ext_tools','()'],[x1,'private.app_mcp_write_gate','(text)'],[x1,'private.app_mcp_w_area_open','(text)'],
    [tg,'private.app_tg_send_ready','(uuid, boolean)'],[tg,'public.app_mcp_write_tools','()'],[att,'public.app_mcp_attach_commit','(uuid, uuid, timestamptz, jsonb)','service_role']])await load(...a);
  await pool.query(clients);
  await load(tg2,'private.app_mcp_write_ext_tools','()');await load(tg2,'private.app_mcp_write_ext','(text, jsonb)');
  await pool.query(writeEntry);
  await pool.query("insert into supabase_migrations.schema_migrations(version, name) values ('20261217140000', 'tg_send_2_db'), ('20261225020000', 'slim_users_ai_off')");

  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,claims,sql,params=[],pre=''){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",[claims?.sub||'',claims?JSON.stringify(claims):'']);
   if(pre)await c.query(pre);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION_NEW});
  const normal=(sub=OWNER)=>({sub,role:'authenticated',session_id:sub===STRANGER?SESSION_B:SESSION_NEW});
  const gate=(claims,tool='web2_org_status')=>as('authenticated',claims,'select private.app_mcp_gate($1) as r',[tool]).then(r=>r[0].r);
  const wgate=(claims,tool='web2_note_create')=>as('authenticated',claims,'select private.app_mcp_write_gate($1) as r',[tool]).then(r=>r[0].r);
  const tools=claims=>as('authenticated',claims,'select public.app_mcp_write_tools() as r').then(r=>r[0].r);
  const write=(claims,tool,args={},pre='')=>as('authenticated',claims,'select public.app_mcp_write($1,$2::jsonb) as r',[tool,JSON.stringify(args)],pre).then(r=>r[0].r.result);
  const svc=(fn,...args)=>as('service_role',null,`select public.${fn}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as r`,args).then(r=>r[0].r);
  const app=(claims,fn,...args)=>as('authenticated',claims,`select public.${fn}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as r`,args).then(r=>r[0].r);
  const refuse=async(p,msg)=>{await assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});};
  const count=async(sql,params=[])=>(await pool.query(sql,params)).rows[0].n;
  const clearLogs=()=>pool.query('delete from public.app_mcp_read_log; delete from public.app_mcp_write_log');
  const stopAt=async re=>{const c=await pool.connect();try{await assert.rejects(c.query(migration),re);await c.query('rollback');}finally{c.release();}};
  // 상한 시험용: 기록 줄을 연결 이름까지 직접 넣는다(넣는 동안만 연결 이름 트리거를 끈다).
  const seed=async(table,sql,params)=>{const trg=table+'_client_key';await pool.query(`alter table public.${table} disable trigger ${trg}`);
   try{await pool.query(sql,params);}finally{await pool.query(`alter table public.${table} enable trigger ${trg}`);}};

  await t.test('files: expanded rules, full flow, grants only authenticated or service role, summary 3 lines, no ids or addresses, server functions never touch record tables',()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded',JSON.stringify(plan.reason||''));
    assert.equal(plan.flow,'full');assert.equal(plan.createdTables.length,9);assert.ok(plan.createdTables.every(x=>x.startsWith('app_tg_bot_')));const n=v=>Array.isArray(v)?v.length:v;assert.equal(n(plan.review.cron),1);assert.equal(n(plan.review.policies),2);}
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--[^\n]*/g,'');
   for(const g of [...code.matchAll(/^grant [^;]*;/gim)].map(m=>m[0].replace(/\s+/g,' '))){
    assert.ok(/ to (authenticated|service_role);$/.test(g),g);
    // 서버 키에 주는 것은 함수 실행권뿐(표 권한 없음), 봇 표에는 읽기 권한만.
    if(/ to service_role;$/.test(g))assert.match(g,/^grant execute on function public\.app_(tg_bot_|mcp_attach_commit)/,g);
    if(/ on table /.test(g))assert.match(g,/^grant select /,g);}
   assert.doesNotMatch(code,/\bto (anon|public)\b|disable row level|alter role|app_mcp_pre_request|rtw_|app_collab_|insert into public\.app_operator_features|insert into public\.app_mcp_clients|drop policy|alter policy|net\.http|vault\./i);
   for(const sql of [migration,rollbackSQL,summary,precheck,postcheck,snapshot])assert.doesNotMatch(sql,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|https?:\/\//i);
   const svcPart=code.slice(code.indexOf('create function private.app_tg_bot_ws('),code.indexOf('create function public.app_tg_bot_status('));
   assert.ok(svcPart.length>10000);
   assert.doesNotMatch(svcPart,/public\.app_(notes|note_folders|suborganization|spaces|business_records|meetings|ledger|mcp_write_log|mcp_read_log|family|calls|feed)/);
  });

  await t.test('before apply: Claude passes, a bot kind row cannot exist, tgb tools are unknown',async()=>{
   assert.equal(await gate(key(CLAUDE)),WS_A);assert.equal(await wgate(key(CLAUDE)),WS_A);
   await assert.rejects(pool.query(`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind) values ($1,$2,'tgbot','텔레그램 봇','https://bot.example.test/cb','bot')`,[WS_A,BOT]),/app_mcp_clients_kind_check/);
   await refuse(write(key(CLAUDE),'tgb_names_find',{kind:'org',query:'가상'}),'NOT_ALLOWED');
   assert.deepEqual(await tools(key(CLAUDE)),{allowed:true,tg_send:false,kind:'general',photo:false});
   await clearLogs();
  });

  await t.test('stops when a prerequisite changed: history, previous source, feature name count, missing trash trigger',async()=>{
   await pool.query("update supabase_migrations.schema_migrations set name='other' where version='20261217180000'");await stopAt(/TG_BOT_DB_PREREQUISITE_CHANGED/);
   await pool.query("update supabase_migrations.schema_migrations set name='mcp_clients' where version='20261217180000'");
   await pool.query("create or replace function private.app_mcp_write_ext_tools() returns text[] language sql immutable security invoker set search_path = '' as $$ select '{}'::text[] $$");
   await stopAt(/TG_BOT_DB_PREREQUISITE_CHANGED/);await pool.query(fnBlock(tg2,'private.app_mcp_write_ext_tools'));
   // 기준은 20261225020000이 넓힌 24개. 다른 migration이 기능 이름을 먼저 더했으면(24개가 아니면) 멈춘다 — 그때는 이 파일의 목록·개수·되돌리기를 함께 고친다.
   await pool.query(featureCheck([...FEATURES,'ledger_weekly']));await stopAt(/TG_BOT_DB_PREREQUISITE_CHANGED/);await pool.query(featureCheck(FEATURES));
   // 휴지통 트리거가 꺼져 있으면(되돌리기가 완전 삭제가 될 수 있으면) 멈춘다.
   await pool.query('alter table public.app_meetings disable trigger app_meetings_a_trash_before_delete');await stopAt(/TG_BOT_DB_PREREQUISITE_CHANGED/);
   await pool.query('alter table public.app_meetings enable trigger app_meetings_a_trash_before_delete');
  });

  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);
  await t.test('precheck yes, dry-run changes nothing, apply passes postcheck, second apply refused',async()=>{
   assert.deepEqual(beforeCheck.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const ap=await run('apply','9972');assert.equal(ap.ok,true,ap.summary);
   const after=await readOnly(postcheck);
   assert.deepEqual(after.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   for(const k of ['connection rows','existing boundary hash','other cron jobs hash'])assert.equal(after.find(r=>r.item===k).value,beforeCheck.find(r=>r.item===k).value,k);
   const again=await run('apply','9973');assert.equal(again.ok,false);
   assert.equal(await count("select count(*)::int n from public.app_mcp_clients where kind='bot'"),0);
  });

  await t.test('Claude connection is unchanged: old tools pass, tgb tools refused and hidden, read limit as before',async()=>{
   assert.equal(await gate(key(CLAUDE)),WS_A);assert.equal(await wgate(key(CLAUDE)),WS_A);assert.equal(await wgate(key(CLAUDE),'web2_ledger_add'),WS_A);
   assert.equal(await wgate(key(CLAUDE),'web2_tg_send_prepare'),WS_A);assert.equal(await wgate(key(CLAUDE),'web2_call_edit'),WS_A);
   assert.equal((await write(key(CLAUDE),'web2_ledger_add',{})).ok,true);assert.equal((await write(key(CLAUDE),'web2_tg_send',{})).ok,true);   // 기존 갈래 그대로
   assert.deepEqual(await tools(key(CLAUDE)),{allowed:true,tg_send:false,kind:'general',photo:false,tgb:false});
   for(const tool of ['tgb_names_find','tgb_undo','tgb_google_gate','tgb_report_add','tgb_alerts_due','tgb_commitment_close'])await refuse(write(key(CLAUDE),tool,{}),'NOT_ALLOWED');
   await refuse(gate(key(CLAUDE),'tgb_names_find'),'NOT_ALLOWED');await refuse(wgate(key(CLAUDE),'tgb_undo'),'NOT_ALLOWED');await refuse(wgate(key(CLAUDE),'tgb_alerts_due'),'NOT_ALLOWED');
   await refuse(as('authenticated',key(CLAUDE),"select private.app_mcp_tgb_read_gate('tgb_names_find')"),'NOT_ALLOWED');
   await clearLogs();
   await seed('app_mcp_read_log',"insert into public.app_mcp_read_log(workspace_id, tool, status, client_key) select $1, 'web2_org_status', 'ok', 'claude' from generate_series(1,20)",[WS_A]);
   await refuse(gate(key(CLAUDE)),'RATE_LIMITED');await clearLogs();
  });

  const addBot=(ws=WS_A,on=true)=>pool.query(`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on)
    values ($1,$2,'tgbot','텔레그램 봇','https://bot.example.test/functions/v1/tg-bot','bot',$3,$3)`,[ws,BOT,on])
   .then(()=>pool.query("insert into public.app_operator_features values ($1,'tg_bot') on conflict do nothing",[ws]));
  await t.test('bot row: by SQL only, starts off, one per workspace, no photo tools, delegated keys cannot switch it on',async()=>{
   await addBot(WS_A,false);
   await assert.rejects(pool.query(`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind) values ($1,$2,'tgbot2','봇 둘','https://bot.example.test/cb','bot')`,[WS_A,PHOTO]),/app_mcp_clients_one_bot_idx/);
   await assert.rejects(pool.query("update public.app_mcp_clients set photo_on=true where kind='bot'"),/app_mcp_clients_bot_photo_check/);
   await refuse(gate(key(BOT)),'DISCONNECTED');await refuse(wgate(key(BOT)),'DISCONNECTED');
   assert.deepEqual(await tools(key(BOT)),{allowed:false,tg_send:false,kind:'bot',photo:false,tgb:false});
   for(const k of [key(BOT),key(CLAUDE)])assert.equal((await as('authenticated',k,"update public.app_mcp_clients set enabled=true, write_on=true where kind='bot' returning 1")).length,0);
   await refuse(as('authenticated',normal(),`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind) values ('${WS_B}','x','x','x','https://bot.example.test/cb','bot')`),'permission denied for table app_mcp_clients');
   await pool.query("update public.app_mcp_clients set enabled=true, write_on=true where kind='bot'");
   assert.deepEqual(await tools(key(BOT)),{allowed:true,tg_send:false,kind:'bot',photo:false,tgb:true});
  });

  await t.test('bot gate: existing read tools, the bot write list only; ledger writes, call edit and Telegram send refused; commitment close shut',async()=>{
   assert.equal(await gate(key(BOT)),WS_A);assert.equal(await gate(key(BOT),'web2_family_list'),WS_A);assert.equal(await gate(key(BOT),'ledger_search'),WS_A);
   for(const tool of ['web2_record_get','web2_note_create','web2_note_edit','web2_update_create','web2_update_edit','web2_trash','web2_work_line_add','web2_org_record_add',
     'web2_org_record_edit','web2_business_record_add','web2_business_record_edit','web2_attach_file','web2_attach_drive_file','web2_family_line_set','tgb_undo','tgb_google_gate',
     'tgb_report_add','tgb_library_file_add','tgb_reading_add','tgb_alert_time_set'])
    assert.equal(await wgate(key(BOT),tool),WS_A,tool);
   for(const tool of ['web2_ledger_add','web2_ledger_supersede','web2_call_edit','web2_tg_recipients_find','web2_tg_send','web2_tg_sends_list','web2_tg_contacts_resolve',
     'web2_tg_contact_save','web2_tg_contact_trash','web2_tg_send_prepare','web2_tg_send_confirm','web2_tg_send_cancel','photo_tags_set','nope'])
    await refuse(wgate(key(BOT),tool),'NOT_ALLOWED');
   await refuse(write(key(BOT),'web2_ledger_add',{}),'NOT_ALLOWED');await refuse(write(key(BOT),'web2_tg_send',{}),'NOT_ALLOWED');
   // 봇 연결도 영역 스위치·운영자 기능을 그대로 따른다.
   await refuse(gate(key(BOT),'web2_calls_list'),'NOT_ALLOWED');
   await pool.query("update public.app_mcp_clients set area_family=false where kind='bot'");await refuse(gate(key(BOT),'web2_family_list'),'AREA_OFF');
   assert.equal((await as('authenticated',key(BOT),"select private.app_mcp_w_area_open('family') as r"))[0].r,false);
   await pool.query("update public.app_mcp_clients set area_family=true where kind='bot'");
   assert.equal((await as('authenticated',key(BOT),"select private.app_mcp_w_area_open('family') as r"))[0].r,true);
   // 지난 약속 닫기의 봇 판: 스위치 이름을 표가 아직 받지 않으므로 닫혀 있고, 줄을 넣을 수도 없다.
   await refuse(wgate(key(BOT),'tgb_commitment_close'),'NOT_ALLOWED');await refuse(write(key(BOT),'tgb_commitment_close',{}),'NOT_ALLOWED');
   await assert.rejects(pool.query("insert into public.app_operator_features values ($1,'tgb_commitment_close')",[WS_A]),/app_operator_features_feature_check/);
   // 운영자 작업공간 전용: tg_bot 기능 줄이 없으면 봇 열쇠는 읽기·쓰기 모두 거절되고 목록 답도 닫힌다(줄은 SQL로만).
   await pool.query("delete from public.app_operator_features where feature='tg_bot'");
   await refuse(gate(key(BOT)),'NOT_ALLOWED');await refuse(wgate(key(BOT)),'NOT_ALLOWED');await refuse(write(key(BOT),'tgb_names_find',{kind:'org',query:'가상'}),'NOT_ALLOWED');
   assert.deepEqual(await tools(key(BOT)),{allowed:false,tg_send:false,kind:'bot',photo:false,tgb:false});
   assert.equal(await gate(key(CLAUDE)),WS_A);
   await pool.query("insert into public.app_operator_features values ($1,'tg_bot')",[WS_A]);
   assert.equal(await gate(key(BOT)),WS_A);
   // 봇 줄이 없는 작업공간의 봇 열쇠는 거절.
   await refuse(gate(key(BOT,STRANGER)),'NOT_ALLOWED');await refuse(write(key(BOT,STRANGER),'tgb_names_find',{kind:'org',query:'가상'}),'NOT_ALLOWED');
   await clearLogs();
  });

  await t.test('placeholders raise NOT_READY after the gate; read tools count on the read log only; limits are per connection',async()=>{
   const holders=(await pool.query("select proname from pg_proc where pronamespace='private'::regnamespace and proname like 'app\\_mcp\\_w\\_tgb\\_%' and proname <> 'app_mcp_w_tgb_undo' and prosrc ~ 'NOT_READY' order by 1")).rows.map(r=>r.proname);
   assert.equal(holders.length,22);for(const n of ['reading_add','report_add','alert_time_set','library_file_add','habit_set','plant_record_add','alerts_due'])assert.ok(holders.includes('app_mcp_w_tgb_'+n),n);
   for(const tool of ['tgb_alerts_get','tgb_library_list','tgb_note_open','tgb_habits_week','tgb_alerts_set','tgb_reading_add','tgb_plant_record_add','tgb_report_add','tgb_library_file_add','tgb_alert_time_set'])
    await refuse(write(key(BOT),tool,{}),'NOT_READY');
   // 기능 갈래가 읽기 도구 이름으로 쓰기 문지기를 불러도 읽기 문지기로 넘어간다: 읽기 기록 1줄, 쓰기 기록 0줄, 쓰기 스위치가 꺼져도 통과.
   await clearLogs();
   assert.equal(await wgate(key(BOT),'tgb_alerts_due'),WS_A);
   assert.equal((await as('authenticated',key(BOT),"select private.app_mcp_tgb_read_gate('tgb_library_list') as r"))[0].r,WS_A);
   await refuse(as('authenticated',key(BOT),"select private.app_mcp_tgb_read_gate('tgb_undo')"),'NOT_ALLOWED');
   assert.equal(await count("select count(*)::int n from public.app_mcp_read_log where tool in ('tgb_alerts_due','tgb_library_list') and client_key='tgbot'"),2);
   assert.equal(await count('select count(*)::int n from public.app_mcp_write_log'),0);
   await pool.query("update public.app_mcp_clients set write_on=false where kind='bot'");
   assert.equal(await wgate(key(BOT),'tgb_notes_list'),WS_A);
   assert.equal((await write(key(BOT),'tgb_names_find',{kind:'org',query:'가상지부'})).ok,true);
   await refuse(wgate(key(BOT),'tgb_undo'),'WRITE_OFF');assert.deepEqual(await tools(key(BOT)),{allowed:false,tg_send:false,kind:'bot',photo:false,tgb:true});
   await pool.query("update public.app_mcp_clients set write_on=true where kind='bot'");
   // 쓰기 상한(1분 10번)이 찬 뒤에도 읽기 봇 도구는 된다. 봇이 쓴 횟수는 Claude 몫을 깎지 않는다(연결마다 따로).
   await clearLogs();
   await seed('app_mcp_write_log',"insert into public.app_mcp_write_log(workspace_id, tool, kind, action, client_key) select $1, 'web2_note_create', 'note', 'create', 'tgbot' from generate_series(1,10)",[WS_A]);
   await refuse(wgate(key(BOT)),'RATE_LIMITED');await refuse(write(key(BOT),'tgb_google_gate',{op:'write'}),'RATE_LIMITED');
   assert.equal(await wgate(key(CLAUDE)),WS_A);
   assert.equal((await write(key(BOT),'tgb_names_find',{kind:'org',query:'가상지부'})).ok,true);
   assert.equal((await write(key(BOT),'tgb_google_gate',{op:'read'})).ok,true);
   // 봇 읽기 상한: 1분 60번(일반 연결 20번보다 넓음). 봇이 읽은 횟수도 Claude 몫을 깎지 않는다.
   await clearLogs();
   await seed('app_mcp_read_log',"insert into public.app_mcp_read_log(workspace_id, tool, status, client_key) select $1, 'tgb_alerts_due', 'ok', 'tgbot' from generate_series(1,59)",[WS_A]);
   assert.equal(await gate(key(BOT)),WS_A);await refuse(gate(key(BOT)),'RATE_LIMITED');await refuse(write(key(BOT),'tgb_recent_targets',{}),'RATE_LIMITED');
   assert.equal(await gate(key(CLAUDE)),WS_A);
   // 하루 300번(일반 연결과 같음 — 예약은 깰 사람만 돌린다): 오늘(한국 날짜) 299줄이면 통과, 300줄이면 거절.
   await clearLogs();
   const dayStart="((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul'";
   await seed('app_mcp_read_log',`insert into public.app_mcp_read_log(workspace_id, tool, status, client_key, called_at) select $1, 'tgb_alerts_due', 'ok', 'tgbot', least(${dayStart} + g * interval '1 millisecond', now() - interval '2 minutes') from generate_series(1,299) g`,[WS_A]);
   const today=await count(`select count(*)::int n from public.app_mcp_read_log where called_at >= ${dayStart}`);
   if(today===299){assert.equal(await gate(key(BOT)),WS_A);await refuse(gate(key(BOT)),'RATE_LIMITED');}        // 자정 직후 2분은 날짜 창 밖이라 건너뜀
   await clearLogs();
  });

  await t.test('tgb_names_find and tgb_recent_targets: own workspace only, exact and near, never creates, locked plant folder hidden',async()=>{
   assert.deepEqual(await write(key(BOT),'tgb_names_find',{kind:'org',query:' 가상 지부 '}),
    {ok:true,kind:'org',exact:[{id:ORG_A,name:'가상지부'}],near:[{id:ORG_A2,name:'가상지부 준비위'}],more:false});
   const biz=await write(key(BOT),'tgb_names_find',{kind:'business',query:'가상사업'});
   assert.deepEqual(biz.exact,[{id:PROJECT_A,name:'가상사업'}]);assert.deepEqual(biz.near,[{id:PROJECT_A2,name:'가상 사업 둘'}]);
   const meet=await write(key(BOT),'tgb_names_find',{kind:'meeting',query:'가상회의',limit:3});
   assert.deepEqual(meet.exact,[{id:MEETING_A,name:'가상회의',day:'2026-12-20'}]);
   assert.deepEqual(await write(key(BOT),'tgb_names_find',{kind:'org',query:'없는이름'}),{ok:true,kind:'org',exact:[],near:[],more:false});
   assert.equal((await write(key(BOT),'tgb_names_find',{kind:'org',query:'가상',limit:1})).more,true);
   for(const bad of [{kind:'person',query:'가상'},{kind:'org'},{kind:'org',query:'가상',limit:11},{kind:'org',query:'가상',extra:1},{kind:'org',query:'   '}])
    await refuse(write(key(BOT),'tgb_names_find',bad),'BAD_INPUT');
   await pool.query('update public.app_suborganizations set deleted_at=now() where id=$1',[ORG_A2]);
   assert.deepEqual((await write(key(BOT),'tgb_names_find',{kind:'org',query:'가상지부'})).near,[]);
   await pool.query('update public.app_suborganizations set deleted_at=null where id=$1',[ORG_A2]);
   const recent=await write(key(BOT),'tgb_recent_targets',{});
   assert.deepEqual(recent.orgs.map(o=>o.name),['가상지부 준비위','가상지부']);assert.deepEqual(recent.businesses.map(o=>o.name),['가상 사업 둘']);
   assert.deepEqual(recent.plants.map(o=>o.name),['가상 몬스테라','가상 고무나무']);
   const locked=await write(key(BOT),'tgb_recent_targets',{limit:5},`select set_config('test.note_locks','{"covered":["${FOLDER_SUB}"]}',true)`);
   assert.deepEqual(locked.plants.map(o=>o.name),['가상 몬스테라']);
   assert.equal(await count("select count(*)::int n from public.app_suborganizations where workspace_id=$1",[WS_A]),2);
   await clearLogs();
  });

  await t.test('tgb_undo: only what this connection just created, within 10 minutes, CHANGED after an edit, to trash not purge',async()=>{
   // 이 시험이 쓰는 횟수가 1분 10번 상한을 넘지 않게, 끝난 줄은 2분 전으로 민다(10분 안이라 되돌리기 판정에는 영향 없음).
   const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 minutes'");
   const n1=await write(key(BOT),'web2_note_create',{title:'가상 노트',body:'x'});
   assert.deepEqual(await write(key(BOT),'tgb_undo',{kind:'note',id:n1.id,version:n1.version,day:'2026-12-24'}),{ok:true,kind:'note',id:n1.id,action:'undo'});
   assert.equal(await count('select count(*)::int n from public.app_notes where id=$1 and deleted_at is not null',[n1.id]),1);          // 줄은 남고 휴지통 표시만
   assert.equal(await count("select count(*)::int n from public.app_mcp_write_log where tool='tgb_undo' and action='undo' and client_key='tgbot' and target_id=$1",[n1.id]),1);
   await refuse(write(key(BOT),'tgb_undo',{kind:'note',id:n1.id}),'CHANGED');                       // 두 번 되돌리기
   // 만든 뒤 고쳤으면 거절(덮지 않는다).
   await age();const n2=await write(key(BOT),'web2_note_create',{title:'가상 노트 둘',body:'x'});
   await pool.query("update public.app_notes set raw_text='앱에서 고침', updated_at=clock_timestamp() where id=$1",[n2.id]);
   await refuse(write(key(BOT),'tgb_undo',{kind:'note',id:n2.id}),'CHANGED');
   assert.equal(await count('select count(*)::int n from public.app_notes where id=$1 and deleted_at is null',[n2.id]),1);
   // 10분이 지난 것은 없는 것으로(9분은 됨).
   const n3=await write(key(BOT),'web2_note_create',{title:'가상 노트 셋',body:'x'});
   await pool.query("update public.app_mcp_write_log set called_at=now()-interval '11 minutes' where target_id=$1",[n3.id]);
   await refuse(write(key(BOT),'tgb_undo',{kind:'note',id:n3.id}),'NOT_FOUND');
   assert.equal(await count('select count(*)::int n from public.app_notes where id=$1 and deleted_at is null',[n3.id]),1);
   await pool.query("update public.app_mcp_write_log set called_at=now()-interval '9 minutes' where target_id=$1",[n3.id]);
   assert.equal((await write(key(BOT),'tgb_undo',{kind:'note',id:n3.id})).ok,true);
   // 다른 연결(Claude)이 만든 것·앱이 만든 것은 봇이 못 되돌린다. 종류가 다르면 못 찾는다.
   await age();const c1=await write(key(CLAUDE),'web2_note_create',{title:'클로드 노트',body:'x'});
   await refuse(write(key(BOT),'tgb_undo',{kind:'note',id:c1.id}),'NOT_FOUND');
   const appNote=(await pool.query("insert into public.app_notes(workspace_id, title) values ($1,'앱 노트') returning id",[WS_A])).rows[0].id;
   await refuse(write(key(BOT),'tgb_undo',{kind:'note',id:appNote}),'NOT_FOUND');
   const n4=await write(key(BOT),'web2_note_create',{title:'가상 노트 넷',body:'x'});await refuse(write(key(BOT),'tgb_undo',{kind:'update',id:n4.id}),'NOT_FOUND');
   assert.equal(await count('select count(*)::int n from public.app_notes where id = any($1) and deleted_at is null',[[c1.id,appNote,n4.id]]),3);
   // 조직 기록·사업 기록.
   await age();const o1=await write(key(BOT),'web2_org_record_add',{org_id:ORG_A,text:'가상 기록'});
   assert.equal((await write(key(BOT),'tgb_undo',{kind:'org_record',id:o1.id})).ok,true);
   assert.equal(await count('select count(*)::int n from public.app_suborganization_updates where id=$1 and deleted_at is not null',[o1.id]),1);
   const b1=await write(key(BOT),'web2_business_record_add',{space_id:PROJECT_A,body:'가상 줄'});
   assert.equal((await write(key(BOT),'tgb_undo',{kind:'business_record',id:b1.id})).ok,true);
   assert.equal(await count('select count(*)::int n from public.app_business_records where id=$1 and deleted_at is not null',[b1.id]),1);
   // 사업 보고(회의 한 건): 기능 갈래가 종류 report·동작 create로 남긴 것만. 휴지통 트리거 길이라 줄은 남는다.
   await age();const m1=(await pool.query("insert into public.app_meetings(id, workspace_id, title) values (gen_random_uuid(), $1, '가상 보고') returning id, updated_at::text as updated_at",[WS_A])).rows[0];
   await refuse(write(key(BOT),'tgb_undo',{kind:'report',id:m1.id}),'NOT_FOUND');
   await as('authenticated',key(BOT),"select private.app_mcp_write_note($1,'tgb_report_add','report',$2,null,'create',null,null,null,$3::timestamptz)",[WS_A,m1.id,m1.updated_at]);
   assert.deepEqual(await write(key(BOT),'tgb_undo',{kind:'report',id:m1.id,version:'x'}),{ok:true,kind:'report',id:m1.id,action:'undo'});
   assert.equal(await count('select count(*)::int n from public.app_meetings where id=$1 and deleted_at is not null',[m1.id]),1);
   assert.equal(await count('select count(*)::int n from public.app_meetings where id=$1 and deleted_at is null',[MEETING_A]),1);
   // 습관·식물 기록 줄은 이 판에 없다(생활 migration 몫).
   for(const kind of ['habit','plant_record'])await refuse(write(key(BOT),'tgb_undo',{kind,id:n1.id}),'NOT_READY');
   for(const bad of [{kind:'work',id:n1.id},{kind:'note'},{kind:'note',id:'x'},{kind:'note',id:n1.id,log_id:'x'}])await refuse(write(key(BOT),'tgb_undo',bad),'BAD_INPUT');
   await clearLogs();
  });

  await t.test('tgb_google_gate: read counts on the read log, write needs the write switch and leaves a contentless write row',async()=>{
   assert.deepEqual(await write(key(BOT),'tgb_google_gate',{op:'read'}),{ok:true,op:'read',user_id:OWNER,workspace_id:WS_A});
   assert.deepEqual(await write(key(BOT),'tgb_google_gate',{mode:'read'}),{ok:true,op:'read',user_id:OWNER,workspace_id:WS_A});
   assert.equal(await count("select count(*)::int n from public.app_mcp_read_log where tool='tgb_google_read' and client_key='tgbot'"),2);
   assert.equal(await count('select count(*)::int n from public.app_mcp_write_log'),0);
   assert.deepEqual(await write(key(BOT),'tgb_google_gate',{op:'write'}),{ok:true,op:'write',user_id:OWNER,workspace_id:WS_A});
   assert.equal((await write(key(BOT),'tgb_google_gate',{mode:'write',what:'task',action:'create'})).ok,true);
   assert.equal((await write(key(BOT),'tgb_google_gate',{mode:'write',what:'event',action:'undo'})).ok,true);
   assert.deepEqual((await pool.query("select tool, kind, action, target_id, chars_after from public.app_mcp_write_log order by called_at")).rows,
    ['edit','create','undo'].map(action=>({tool:'tgb_google_gate',kind:'google',action,target_id:null,chars_after:0})));
   for(const bad of [{},{op:'delete'},{op:'read',title:'x'},{op:'read',mode:'write'},{mode:'write',what:'mail'},{mode:'write',action:'delete'},{mode:'read',action:'create'}])
    await refuse(write(key(BOT),'tgb_google_gate',bad),'BAD_INPUT');
   await pool.query("update public.app_mcp_clients set write_on=false where kind='bot'");
   await refuse(write(key(BOT),'tgb_google_gate',{op:'write'}),'WRITE_OFF');assert.equal((await write(key(BOT),'tgb_google_gate',{op:'read'})).ok,true);
   await pool.query("update public.app_mcp_clients set write_on=true where kind='bot'");
   await refuse(write(key(CLAUDE),'tgb_google_gate',{op:'read'}),'NOT_ALLOWED');await refuse(write(key(CLAUDE),'tgb_google_gate',{op:'write'}),'NOT_ALLOWED');
   await refuse(write(key(BOT),'tgb_google_read',{}),'NOT_ALLOWED');                                 // 읽기 쪽 기록 이름은 도구가 아니다
   await clearLogs();
  });

  await t.test('service functions are closed to signed-in and anon callers; bot tables cannot be written or read directly',async()=>{
   for(const [fn,args] of [['app_tg_bot_link_find','700001,700001'],['app_tg_bot_key_take',`'${WS_A}'`],['app_tg_bot_links_active',''],['app_tg_bot_code_take',`'oauth','${sha('x')}'`],
     ['app_tg_bot_link_save',`'${OWNER}','${BOT}','${CT}'`],['app_tg_bot_pair_claim',`'${sha('x')}',1,1`],['app_tg_bot_button_use',`1,1,'${sha('x')}'`],['app_tg_bot_hold_put',`'${WS_A}','{}'`]])
    for(const [role,claims] of [['authenticated',normal()],['authenticated',key(BOT)],['anon',null]])await refuse(as(role,claims,`select public.${fn}(${args})`),`permission denied for function ${fn}`);
   for(const fn of ['app_tg_bot_ws(null)','app_tg_bot_on(null)','app_tg_bot_wipe(null,false)','app_tg_bot_cleanup()'])
    for(const role of ['authenticated','service_role'])await refuse(as(role,role==='authenticated'?normal():null,`select private.${fn}`),`permission denied for function ${fn.split('(')[0]}`);
   for(const fn of ['app_tg_bot_status()',"app_tg_bot_code_start('pair')",'app_tg_bot_unlink()'])await refuse(as('service_role',null,`select public.${fn}`),`permission denied for function ${fn.split('(')[0]}`);
   for(const tbl of ['links','keys','codes','updates','creates','buttons','expect','holds','messages'])for(const [role,claims] of [['authenticated',normal()],['authenticated',key(BOT)],['service_role',null],['anon',null]]){
    await refuse(as(role,claims,`insert into public.app_tg_bot_${tbl} default values`),`permission denied for table app_tg_bot_${tbl}`);
    await refuse(as(role,claims,`delete from public.app_tg_bot_${tbl}`),`permission denied for table app_tg_bot_${tbl}`);}
   for(const tbl of ['keys','codes','creates','buttons','expect','holds','messages'])for(const [role,claims] of [['authenticated',normal()],['service_role',null]])
    await refuse(as(role,claims,`select * from public.app_tg_bot_${tbl}`),`permission denied for table app_tg_bot_${tbl}`);
   await refuse(as('authenticated',normal(),'select tg_user_id from public.app_tg_bot_links'),'permission denied for table app_tg_bot_links');
   await refuse(as('authenticated',normal(),'select * from public.app_tg_bot_links'),'permission denied for table app_tg_bot_links');
  });

  let pairCode;
  await t.test('link and pairing: codes only from a normal login, once, 10 minutes; link_save needs the bot row and never flips its switches',async()=>{
   assert.deepEqual(await app(normal(),'app_tg_bot_status'),{available:true,state:'off',locked:false,client_id:BOT,enabled:true,linked_at:null,paired_at:null});
   assert.deepEqual(await app(normal(STRANGER),'app_tg_bot_status'),{available:false,state:'off'});
   // 기능 줄이 없으면(봇 줄만 있으면) 화면 함수도 닫힌다.
   await pool.query("delete from public.app_operator_features where feature='tg_bot'");
   assert.deepEqual(await app(normal(),'app_tg_bot_status'),{available:false,state:'off'});
   assert.deepEqual(await app(normal(),'app_tg_bot_code_start','oauth'),{status:'NOT_ALLOWED'});
   assert.deepEqual(await svc('app_tg_bot_link_save',OWNER,BOT,CT),{status:'NOT_ALLOWED'});
   await pool.query("insert into public.app_operator_features values ($1,'tg_bot')",[WS_A]);
   for(const fn of ['app_tg_bot_status()',"app_tg_bot_code_start('pair')","app_tg_bot_code_start('oauth')",'app_tg_bot_unlink()'])for(const k of [key(BOT),key(CLAUDE)])
    await refuse(as('authenticated',k,`select public.${fn}`),'NOT_ALLOWED');
   assert.deepEqual(await app(normal(STRANGER),'app_tg_bot_code_start','oauth'),{status:'NOT_ALLOWED'});       // 봇 줄 없는 작업공간
   assert.deepEqual(await app(normal(),'app_tg_bot_code_start','pair'),{status:'NOT_LINKED'});                  // 동의 전
   await refuse(app(normal(),'app_tg_bot_code_start','other'),'BAD_INPUT');
   const st=await app(normal(),'app_tg_bot_code_start','oauth');assert.equal(st.status,'ok');assert.match(st.code,/^[0-9a-f]{32}$/);assert.equal(st.expires_in,600);
   assert.equal(await count('select count(*)::int n from public.app_tg_bot_codes where code_hash=$1',[sha(st.code)]),1);          // 해시만 저장
   const st2=await app(normal(),'app_tg_bot_code_start','oauth');                                                // 앞 코드는 버려진다
   assert.deepEqual(await svc('app_tg_bot_code_take','oauth',sha(st.code)),{status:'NONE'});
   assert.deepEqual(await svc('app_tg_bot_code_take','oauth',sha(st2.code)),{status:'ok',user_id:OWNER,workspace_id:WS_A});
   assert.deepEqual(await svc('app_tg_bot_code_take','oauth',sha(st2.code)),{status:'NONE'});                   // 한 번만
   await refuse(svc('app_tg_bot_code_take','pair',sha(st2.code)),'BAD_INPUT');
   assert.deepEqual(await svc('app_tg_bot_link_save',STRANGER,BOT,CT),{status:'NOT_ALLOWED'});
   assert.deepEqual(await svc('app_tg_bot_link_save',OWNER,CLAUDE,CT),{status:'NOT_ALLOWED'});
   await refuse(svc('app_tg_bot_link_save',OWNER,BOT,'plain token with spaces'),'BAD_INPUT');
   // 연결 저장은 봇 줄의 스위치를 켜지 않는다(SQL로만).
   await pool.query("update public.app_mcp_clients set enabled=false, write_on=false where kind='bot'");
   assert.deepEqual(await svc('app_tg_bot_link_save',OWNER,BOT,CT),{status:'ok',workspace_id:WS_A});
   assert.deepEqual((await pool.query("select enabled, write_on from public.app_mcp_clients where kind='bot'")).rows,[{enabled:false,write_on:false}]);
   assert.equal((await app(normal(),'app_tg_bot_status')).state,'off');                                        // 스위치가 꺼져 있으면 아직 꺼짐
   await pool.query("update public.app_mcp_clients set enabled=true, write_on=true where kind='bot'");
   assert.equal((await app(normal(),'app_tg_bot_status')).state,'linked');
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'NONE'});                              // 짝짓기 전
   // 짝짓기 코드: 틀린 코드·만료·한 번·1:1 방만(사람 번호 = 방 번호).
   pairCode=(await app(normal(),'app_tg_bot_code_start','pair')).code;
   assert.deepEqual(await svc('app_tg_bot_pair_claim',sha('wrong'),TG_A,TG_A),{status:'NONE'});
   await refuse(svc('app_tg_bot_pair_claim',sha(pairCode),TG_A,-100123),'BAD_INPUT');
   await pool.query("update public.app_tg_bot_codes set expires_at=now()-interval '1 second'");
   assert.deepEqual(await svc('app_tg_bot_pair_claim',sha(pairCode),TG_A,TG_A),{status:'NONE'});
   pairCode=(await app(normal(),'app_tg_bot_code_start','pair')).code;
   assert.deepEqual(await svc('app_tg_bot_pair_claim',sha(pairCode),TG_A,TG_A),{status:'ok',workspace_id:WS_A});
   assert.deepEqual(await svc('app_tg_bot_pair_claim',sha(pairCode),TG_B,TG_B),{status:'NONE'});               // 이미 쓴 코드로 다른 사람이 묶지 못함
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'ok',workspace_id:WS_A,user_id:OWNER});
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_B,TG_B),{status:'NONE'});assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_B),{status:'NONE'});
   const s=await app(normal(),'app_tg_bot_status');assert.equal(s.state,'ready');assert.ok(s.linked_at&&s.paired_at);
   assert.doesNotMatch(JSON.stringify([s,await svc('app_tg_bot_link_find',TG_A,TG_A),await svc('app_tg_bot_links_active')]),/QUFB|refresh|code_hash/);
   assert.doesNotMatch(JSON.stringify(s),/700001/);
   assert.deepEqual(await svc('app_tg_bot_links_active'),[{workspace_id:WS_A,user_id:OWNER,tg_chat_id:TG_A}]);
   // 주인은 연결 상태의 시각만 읽는다(번호·암호문 없음). 남은 못 본다.
   assert.equal((await as('authenticated',normal(),'select workspace_id, enabled, linked_at, paired_at, disconnected_at, broken_at, last_direct_at, locked_at, updated_at from public.app_tg_bot_links')).length,1);
   assert.equal((await as('authenticated',normal(STRANGER),'select workspace_id from public.app_tg_bot_links')).length,0);
  });

  await t.test('update id once, create once per message, direct-use stamp only for direct updates',async()=>{
   await pool.query("update public.app_tg_bot_links set last_direct_at=now()-interval '5 days'");
   const old=()=>count("select count(*)::int n from public.app_tg_bot_links where last_direct_at < now()-interval '4 days'");
   assert.deepEqual(await svc('app_tg_bot_update_claim',WS_A,9001,false),{status:'ok'});assert.equal(await old(),1);          // 예약은 직접 사용이 아니다
   assert.deepEqual(await svc('app_tg_bot_update_claim',WS_A,9001,true),{status:'DUPLICATE'});assert.equal(await old(),1);    // 중복도 세지 않는다
   assert.deepEqual(await svc('app_tg_bot_update_claim',WS_A,9002,true),{status:'ok'});assert.equal(await old(),0);
   const both=await Promise.all([svc('app_tg_bot_update_claim',WS_A,9003,true),svc('app_tg_bot_update_claim',WS_A,9003,true)]);
   assert.deepEqual(both.map(r=>r.status).sort(),['DUPLICATE','ok']);
   assert.deepEqual(await svc('app_tg_bot_update_done',WS_A,9002,'done'),{status:'ok'});assert.deepEqual(await svc('app_tg_bot_update_done',WS_A,9999,'done'),{status:'NONE'});
   await refuse(svc('app_tg_bot_update_done',WS_A,9002,'whatever'),'BAD_INPUT');
   assert.deepEqual(await svc('app_tg_bot_update_claim',WS_B,9100,true),{status:'OFF'});                       // 연결 없는 작업공간
   assert.deepEqual((await as('authenticated',normal(),'select status from public.app_tg_bot_updates order by update_id')).map(r=>r.status),['taken','done','taken']);
   assert.deepEqual((await pool.query("select column_name from information_schema.columns where table_name='app_tg_bot_updates' order by 1")).rows.map(r=>r.column_name),
    ['created_at','done_at','status','update_id','workspace_id']);                                             // 본문 칸 없음
   // 만들기는 메시지 번호로 한 번: 고친 글(새 update_id, 같은 message_id)이 새 기록을 만들지 못한다.
   assert.deepEqual(await svc('app_tg_bot_create_claim',WS_A,501),{status:'ok'});assert.deepEqual(await svc('app_tg_bot_create_claim',WS_A,501),{status:'DUPLICATE'});
   assert.deepEqual(await svc('app_tg_bot_create_release',WS_A,501),{status:'ok'});assert.deepEqual(await svc('app_tg_bot_create_claim',WS_A,501),{status:'ok'});
   assert.deepEqual(await svc('app_tg_bot_create_claim',WS_B,501),{status:'OFF'});
  });

  await t.test('buttons: random value hash only, the registered presser and chat, expiry, one use, reuse for paging',async()=>{
   const k1=sha('b1'),k2=sha('b2'),k3=sha('b3');
   assert.deepEqual(await svc('app_tg_bot_buttons_make',WS_A,JSON.stringify([{key_hash:k1,action:'records.undo',data:{hold:'h'}},{key_hash:k2,action:'browse.open',data:{p:2},reuse:true},
     {key_hash:k3,action:'google.task.done',ttl_seconds:86400}])),{status:'ok',count:3});
   assert.deepEqual(await svc('app_tg_bot_button_use',TG_B,TG_B,k1),{status:'NONE'});                           // 모르는 사람
   assert.deepEqual(await svc('app_tg_bot_button_use',TG_A,TG_B,k1),{status:'NONE'});                           // 다른 방
   assert.deepEqual(await svc('app_tg_bot_button_use',TG_A,TG_A,sha('nope')),{status:'NONE'});
   assert.deepEqual(await svc('app_tg_bot_button_use',TG_A,TG_A,k1),{status:'ok',workspace_id:WS_A,user_id:OWNER,action:'records.undo',data:{hold:'h'},reuse:false});
   assert.deepEqual(await svc('app_tg_bot_button_use',TG_A,TG_A,k1),{status:'USED'});
   for(let i=0;i<3;i++)assert.equal((await svc('app_tg_bot_button_use',TG_A,TG_A,k2)).status,'ok');               // 목록 넘기기도 같은 확인을 거친다
   const twice=await Promise.all([svc('app_tg_bot_button_use',TG_A,TG_A,k3),svc('app_tg_bot_button_use',TG_A,TG_A,k3)]);
   assert.deepEqual(twice.map(r=>r.status).sort(),['USED','ok']);
   await pool.query("update public.app_tg_bot_buttons set expires_at=now()-interval '1 second' where key_hash=$1",[k2]);
   assert.deepEqual(await svc('app_tg_bot_button_use',TG_A,TG_A,k2),{status:'EXPIRED'});
   for(const bad of [[{key_hash:'x',action:'a.b'}],[{key_hash:k1,action:'Bad Action'}],[{key_hash:k1,action:'a.b',data:{t:'가'.repeat(900)}}],[{key_hash:k1,action:'a.b',ttl_seconds:86401}],
     [{key_hash:k1,action:'a.b',title:'x'}],[]])await refuse(svc('app_tg_bot_buttons_make',WS_A,JSON.stringify(bad)),'BAD_INPUT');
   assert.deepEqual(await svc('app_tg_bot_buttons_make',WS_B,JSON.stringify([{key_hash:sha('b9'),action:'a.b'}])),{status:'OFF'});
  });

  await t.test('expected reply, short holds and the sent-message map',async()=>{
   assert.deepEqual(await svc('app_tg_bot_expect_take',WS_A),{status:'NONE'});
   assert.deepEqual(await svc('app_tg_bot_expect_set',WS_A,'records.title',JSON.stringify({kind:'note'}),null),{status:'ok'});
   assert.deepEqual(await svc('app_tg_bot_expect_set',WS_A,'google.taskTitle',JSON.stringify({}),300),{status:'ok'});         // 덮어씀
   assert.deepEqual(await svc('app_tg_bot_expect_take',WS_A),{status:'ok',action:'google.taskTitle',data:{}});
   assert.deepEqual(await svc('app_tg_bot_expect_take',WS_A),{status:'NONE'});
   await svc('app_tg_bot_expect_set',WS_A,'records.title','{}',1);await pool.query("update public.app_tg_bot_expect set expires_at=now()-interval '1 second'");
   assert.deepEqual(await svc('app_tg_bot_expect_take',WS_A),{status:'NONE'});
   await refuse(svc('app_tg_bot_expect_set',WS_A,'records.title','{}',601),'BAD_INPUT');assert.deepEqual(await svc('app_tg_bot_expect_clear',WS_A),{status:'ok'});
   const h=await svc('app_tg_bot_hold_put',WS_A,JSON.stringify({raw:'가상 전달 글',files:[{fileId:'f1'}]}));assert.equal(h.status,'ok');
   assert.deepEqual(await svc('app_tg_bot_hold_take',WS_A,h.hold_id,true),{status:'ok',body:{raw:'가상 전달 글',files:[{fileId:'f1'}]}});
   assert.deepEqual(await svc('app_tg_bot_hold_take',WS_B,h.hold_id,false),{status:'OFF'});
   assert.equal((await svc('app_tg_bot_hold_take',WS_A,h.hold_id,false)).status,'ok');assert.deepEqual(await svc('app_tg_bot_hold_take',WS_A,h.hold_id,false),{status:'NONE'});
   const h2=await svc('app_tg_bot_hold_put',WS_A,'{"raw":"x"}');await pool.query("update public.app_tg_bot_holds set expires_at=now()-interval '1 second'");
   assert.deepEqual(await svc('app_tg_bot_hold_take',WS_A,h2.hold_id,true),{status:'NONE'});                    // 10분 지난 글
   await refuse(svc('app_tg_bot_hold_put',WS_A,JSON.stringify({raw:'가'.repeat(30000)})),'BAD_INPUT');
   const rec={kind:'note',id:'26000000-0000-4000-8000-0000000000a1',version:'2026-12-24T00:00:00Z'};
   assert.deepEqual(await svc('app_tg_bot_message_save',WS_A,7001,JSON.stringify(rec)),{status:'ok'});
   const found=await svc('app_tg_bot_message_find',WS_A,7001);
   assert.equal(found.status,'ok');assert.deepEqual(found.record,rec);assert.ok(Date.parse(found.now)-Date.parse(found.created_at)<60000&&Date.parse(found.now)>=Date.parse(found.created_at));
   assert.deepEqual(await svc('app_tg_bot_message_find',WS_A,7002),{status:'NONE'});assert.deepEqual(await svc('app_tg_bot_message_find',WS_B,7001),{status:'OFF'});
   // 0번은 '가장 최근 할 일 목록' 자리(2026-12-28, tg-bot-commands.md 2.7절): 덮어쓰면 새 값·새 시각만 남는다. 할 일 번호 8개짜리 목록도 1 KB 안에 든다.
   await svc('app_tg_bot_message_save',WS_A,0,'{"kind":"task_latest","any":7001,"numbered":null}');
   assert.deepEqual(await svc('app_tg_bot_message_save',WS_A,0,'{"kind":"task_latest","any":7005,"numbered":7001}'),{status:'ok'});
   assert.deepEqual((await svc('app_tg_bot_message_find',WS_A,0)).record,{kind:'task_latest',any:7005,numbered:7001});
   const eight={kind:'task_list',tasks:Array.from({length:8},()=>({id:'M'.repeat(44)})),numbered:true,more:12};
   assert.deepEqual(await svc('app_tg_bot_message_save',WS_A,7005,JSON.stringify(eight)),{status:'ok'});
   await refuse(svc('app_tg_bot_message_save',WS_A,7003,JSON.stringify({t:'가'.repeat(500)})),'BAD_INPUT');
  });

  // Edge 몸통(core.mjs)을 진짜 DB 함수에 물려 본다: 전달한 글 묶음(기다리는 답 자리 2,048바이트의 열 배)을 맡기고 그대로 다시 꺼낸다.
  await t.test('core on the real database: a forwarded bundle far larger than the expect slot is held and taken back whole',async()=>{
   const {createTgBot,SECRET_HEADER}=await import('../../supabase/functions/_shared/tg-bot/core.mjs');
   assert.equal((await svc('app_tg_bot_link_find',TG_A,TG_A)).status,'ok');
   const big={s:{b:'batch01',i:Array.from({length:40},(_,n)=>({t:`전달한 가상 글 ${n} ${'가'.repeat(220)}`}))}};
   assert.ok(Buffer.byteLength(JSON.stringify(big))>25000);
   await refuse(svc('app_tg_bot_expect_set',WS_A,'capture.pick',JSON.stringify(big),600),'BAD_INPUT');          // 기다리는 답 자리에는 안 들어간다
   const got=[],sent=[],fns=[];
   const feature={id:'capture',commands:{},actions:{
    'capture.forward':()=>({text:'어디에 넣을까요?',expect:{action:'capture.pick',data:big}}),
    'capture.pick':(ctx,data)=>{got.push(data);return {text:'받았어요'};}}};
   const fetchImpl=async(url,init={})=>{
    const u=String(url);
    if(u.startsWith('https://api.telegram.org/')){sent.push(JSON.parse(init.body));return new Response(JSON.stringify({ok:true,result:{message_id:8000+sent.length}}),{status:200});}
    const m=/\/rest\/v1\/rpc\/(app_tg_bot_[a-z_]+)$/.exec(u);
    assert.ok(m,'server functions only');assert.equal(init.headers.Authorization,'Bearer service-key');
    const args=JSON.parse(init.body),keys=Object.keys(args);fns.push(m[1]);
    const rows=await as('service_role',null,`select public.${m[1]}(${keys.map((k,i)=>`${k} => $${i+1}`).join(', ')}) as r`,keys.map(k=>args[k]!==null&&typeof args[k]==='object'?JSON.stringify(args[k]):args[k]));
    return new Response(JSON.stringify(rows[0].r),{status:200,headers:{'Content-Type':'application/json'}});};
   const bot=createTgBot({env:{supabaseUrl:'https://project.example',anonKey:'anon',serviceKey:'service-key',botToken:'1:tok',webhookSecret:'webhook-secret-0123456789',
     sessionKey:'ab'.repeat(32),tickSecret:'tick-secret-0123456789abcdef',oauthClientId:BOT,botUsername:'gasang_bot'},fetchImpl,
    commands:{parseMessage:text=>({name:null,title:'',body:text,prefix:''})},features:[feature]});
   const hook=(update)=>bot.handle(new Request('https://project.example/functions/v1/tg-bot',{method:'POST',headers:{[SECRET_HEADER]:'webhook-secret-0123456789'},body:JSON.stringify(update)}));
   const from={id:TG_A,is_bot:false},chat={id:TG_A,type:'private'};
   assert.equal((await hook({update_id:990001,message:{message_id:99001,date:1,from,chat,text:'전달한 가상 글',forward_date:1}})).status,200);
   const slot=(await pool.query('select action, data, octet_length(data::text) as n from public.app_tg_bot_expect where workspace_id=$1',[WS_A])).rows;
   assert.equal(slot.length,1);assert.equal(slot[0].action,'capture.pick');assert.deepEqual(Object.keys(slot[0].data),['_hold']);assert.ok(slot[0].n<100);
   const held=(await pool.query('select id, octet_length(body::text) as n from public.app_tg_bot_holds where workspace_id=$1 and id=$2',[WS_A,slot[0].data._hold])).rows;
   assert.equal(held.length,1);assert.ok(held[0].n>25000&&held[0].n<=65536);
   assert.equal(sent.at(-1).text,'어디에 넣을까요?');
   // 다음 글(낱말로 고르기): 맡긴 묶음이 글자 하나 다르지 않게 돌아오고, 맡긴 줄·기다리는 답은 비워진다.
   assert.equal((await hook({update_id:990002,message:{message_id:99002,date:2,from,chat,text:'노트'}})).status,200);
   assert.equal(got.length,1);assert.deepEqual(got[0].s,big.s);assert.equal(got[0].input.raw,'노트');
   assert.equal(await count('select count(*)::int n from public.app_tg_bot_holds where id=$1',[slot[0].data._hold]),0);
   assert.equal(await count('select count(*)::int n from public.app_tg_bot_expect where workspace_id=$1',[WS_A]),0);
   assert.equal(sent.at(-1).text,'받았어요');
   assert.ok(fns.includes('app_tg_bot_hold_put')&&fns.includes('app_tg_bot_hold_take')&&fns.includes('app_tg_bot_expect_set')&&fns.includes('app_tg_bot_expect_take'));
   assert.ok(fns.every(n=>!/key_take|key_save/.test(n)),'도구를 부르지 않으면 열쇠도 꺼내지 않는다');
  });

  await t.test('refresh key: take then save, one holder at a time, a stale holder cannot save, ciphertext only from key_take',async()=>{
   const a=await svc('app_tg_bot_key_take',WS_A);assert.equal(a.status,'ok');assert.equal(a.refresh_ct,CT);
   assert.deepEqual(await svc('app_tg_bot_key_take',WS_A),{status:'BUSY'});
   assert.deepEqual(await svc('app_tg_bot_key_save',WS_A,'00000000-0000-4000-8000-000000000000',CT2),{status:'LOST'});
   assert.deepEqual(await svc('app_tg_bot_key_save',WS_A,a.lock,CT2),{status:'ok'});
   const b=await svc('app_tg_bot_key_take',WS_A);assert.equal(b.refresh_ct,CT2);
   assert.deepEqual(await svc('app_tg_bot_key_release',WS_A,b.lock),{status:'ok'});
   const two=await Promise.all([svc('app_tg_bot_key_take',WS_A),svc('app_tg_bot_key_take',WS_A)]);assert.deepEqual(two.map(r=>r.status).sort(),['BUSY','ok']);   // 동시에 둘 → 하나만
   // 30초 넘게 잡힌 것은 풀리고, 늦게 온 옛 잡은 쪽은 저장하지 못한다(새 값을 덮지 않음).
   const stale=two.find(r=>r.status==='ok');await pool.query("update public.app_tg_bot_keys set lock_until=now()-interval '1 second'");
   const c=await svc('app_tg_bot_key_take',WS_A);assert.equal(c.status,'ok');
   assert.deepEqual(await svc('app_tg_bot_key_save',WS_A,stale.lock,CT2),{status:'LOST'});
   assert.deepEqual(await svc('app_tg_bot_key_save',WS_A,c.lock,CT),{status:'ok'});
   assert.deepEqual(await svc('app_tg_bot_key_take',WS_B),{status:'OFF'});
   await refuse(svc('app_tg_bot_key_save',WS_A,c.lock,'not a cipher!'),'BAD_INPUT');
   assert.equal(await count("select count(*)::int n from information_schema.columns where table_name like 'app_tg_bot_%' and column_name ~ 'access'"),0);   // 접근 열쇠 칸 없음
  });

  await t.test('disconnect: the existing switch stops everything at once; unlink wipes key, pairing, buttons, holds; old buttons stay dead after relink',async()=>{
   const kOld=sha('old-button');await svc('app_tg_bot_buttons_make',WS_A,JSON.stringify([{key_hash:kOld,action:'records.undo',ttl_seconds:86400}]));
   // ① 설정 화면의 기존 [이 연결 끊기](끊은 시각)만 찍어도 서버 함수가 모두 OFF.
   await as('authenticated',normal(),"update public.app_mcp_clients set revoked_before=now() where kind='bot'");
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'OFF'});assert.deepEqual(await svc('app_tg_bot_button_use',TG_A,TG_A,kOld),{status:'OFF'});
   assert.deepEqual(await svc('app_tg_bot_key_take',WS_A),{status:'OFF'});assert.deepEqual(await svc('app_tg_bot_links_active'),[]);
   assert.deepEqual(await svc('app_tg_bot_update_claim',WS_A,9500,true),{status:'OFF'});assert.deepEqual(await svc('app_tg_bot_hold_put',WS_A,'{}'),{status:'OFF'});
   assert.equal((await app(normal(),'app_tg_bot_status')).state,'off');
   await refuse(gate(key(BOT)),'DISCONNECTED');await refuse(write(key(BOT),'tgb_names_find',{kind:'org',query:'가상'}),'DISCONNECTED');
   await refuse(write(key(BOT),'tgb_google_gate',{op:'read'}),'DISCONNECTED');
   assert.equal(await gate(key(CLAUDE)),WS_A);                                                                // Claude는 그대로
   await pool.query("update public.app_mcp_clients set revoked_before=null where kind='bot'");
   assert.equal((await svc('app_tg_bot_link_find',TG_A,TG_A)).status,'ok');
   // ②-0 기능 줄을 지우면(운영자가 SQL로 끔) 멈춤.
   await pool.query("delete from public.app_operator_features where workspace_id=$1 and feature='tg_bot'",[WS_A]);
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'OFF'});assert.deepEqual(await svc('app_tg_bot_key_take',WS_A),{status:'OFF'});
   await pool.query("insert into public.app_operator_features values ($1,'tg_bot')",[WS_A]);
   // ② 연결 스위치를 끄면 멈춤.
   await as('authenticated',normal(),"update public.app_mcp_clients set enabled=false where kind='bot'");
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'OFF'});
   await as('authenticated',normal(),"update public.app_mcp_clients set enabled=true where kind='bot'");
   // ③ 끊기 함수: 보관 줄을 비운다.
   await svc('app_tg_bot_hold_put',WS_A,'{"raw":"x"}');await svc('app_tg_bot_expect_set',WS_A,'a.b','{}',null);
   assert.deepEqual(await app(normal(),'app_tg_bot_unlink'),{ok:true,state:'off'});
   for(const tbl of ['keys','codes','buttons','expect','holds'])assert.equal(await count(`select count(*)::int n from public.app_tg_bot_${tbl} where workspace_id=$1`,[WS_A]),0,tbl);
   assert.deepEqual((await pool.query('select enabled, tg_user_id, tg_chat_id, paired_at is null as unpaired, disconnected_at is not null as off from public.app_tg_bot_links')).rows,
    [{enabled:false,tg_user_id:null,tg_chat_id:null,unpaired:true,off:true}]);
   assert.equal(await count("select count(*)::int n from public.app_mcp_clients where kind='bot' and revoked_before is not null and enabled and write_on"),1);   // 끊은 시각만, 스위치는 그대로
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'NONE'});
   await refuse(gate(key(BOT)),'DISCONNECTED');                                                                // 그 전에 받은 위임 열쇠는 거절
   assert.deepEqual(await app(normal(),'app_tg_bot_unlink'),{ok:true,state:'off'});                             // 여러 번
   // ④ 다시 연결: 새 동의 + 새 짝짓기 코드가 있어야 하고, 옛 단추는 살아나지 않는다.
   assert.deepEqual(await app(normal(),'app_tg_bot_code_start','pair'),{status:'NOT_LINKED'});
   assert.deepEqual(await svc('app_tg_bot_pair_claim',sha(pairCode),TG_A,TG_A),{status:'NONE'});
   await svc('app_tg_bot_link_save',OWNER,BOT,CT);const code=(await app(normal(),'app_tg_bot_code_start','pair')).code;
   assert.deepEqual(await svc('app_tg_bot_pair_claim',sha(code),TG_A,TG_A),{status:'ok',workspace_id:WS_A});
   assert.equal((await svc('app_tg_bot_link_find',TG_A,TG_A)).status,'ok');assert.deepEqual(await svc('app_tg_bot_button_use',TG_A,TG_A,kOld),{status:'NONE'});
   // 한 텔레그램 사람은 한 작업공간에만. 남의 단추는 누를 수 없다.
   await addBot(WS_B,true);await svc('app_tg_bot_link_save',STRANGER,BOT,CT2);const codeB=(await app(normal(STRANGER),'app_tg_bot_code_start','pair')).code;
   assert.deepEqual(await svc('app_tg_bot_pair_claim',sha(codeB),TG_A,TG_A),{status:'TAKEN'});
   assert.deepEqual(await svc('app_tg_bot_pair_claim',sha(codeB),TG_B,TG_B),{status:'ok',workspace_id:WS_B});
   const kB=sha('b-button');await svc('app_tg_bot_buttons_make',WS_B,JSON.stringify([{key_hash:kB,action:'a.b'}]));
   assert.deepEqual(await svc('app_tg_bot_button_use',TG_A,TG_A,kB),{status:'NONE'});assert.equal((await svc('app_tg_bot_button_use',TG_B,TG_B,kB)).status,'ok');
  });

  await t.test('cleanup job: expired rows go; auto lock after 30 days without direct use (ticks do not count), records stay',async()=>{
   const job=(await pool.query("select schedule, command from cron.job where jobname='web2_tg_bot_cleanup'")).rows[0];
   assert.deepEqual(job,{schedule:'*/5 * * * *',command:'select private.app_tg_bot_cleanup()'});
   await svc('app_tg_bot_hold_put',WS_A,'{"raw":"x"}');await svc('app_tg_bot_expect_set',WS_A,'a.b','{}',null);await app(normal(),'app_tg_bot_code_start','oauth');
   await svc('app_tg_bot_buttons_make',WS_A,JSON.stringify([{key_hash:sha('c1'),action:'a.b'},{key_hash:sha('c2'),action:'a.b',ttl_seconds:86400}]));
   await svc('app_tg_bot_message_save',WS_A,8001,'{"kind":"note"}');await svc('app_tg_bot_message_save',WS_A,8002,'{"kind":"note"}');
   await svc('app_tg_bot_update_claim',WS_A,9601,true);await svc('app_tg_bot_create_claim',WS_A,601);
   await pool.query(`update public.app_tg_bot_holds set expires_at=now()-interval '1 second';update public.app_tg_bot_expect set expires_at=now()-interval '1 second';
     update public.app_tg_bot_codes set expires_at=now()-interval '1 second';update public.app_tg_bot_buttons set expires_at=now()-interval '1 second' where key_hash='${sha('c1')}';
     update public.app_tg_bot_messages set created_at=now()-interval '31 days' where message_id=8001;
     update public.app_tg_bot_updates set created_at=now()-interval '15 days' where update_id=9601;update public.app_tg_bot_creates set created_at=now()-interval '15 days' where message_id=601;`);
   const notes=await count('select count(*)::int n from public.app_notes'),orgRecords=await count('select count(*)::int n from public.app_suborganization_updates');
   await pool.query(job.command);
   for(const tbl of ['holds','expect','codes'])assert.equal(await count(`select count(*)::int n from public.app_tg_bot_${tbl} where workspace_id=$1`,[WS_A]),0,tbl);
   assert.equal(await count('select count(*)::int n from public.app_tg_bot_buttons where key_hash = any($1)',[[sha('c1'),sha('c2')]]),1);
   assert.equal(await count('select count(*)::int n from public.app_tg_bot_messages where message_id in (8001,8002)'),1);
   assert.equal(await count('select count(*)::int n from public.app_tg_bot_updates where update_id=9601'),0);assert.equal(await count('select count(*)::int n from public.app_tg_bot_creates where message_id=601'),0);
   assert.equal((await svc('app_tg_bot_link_find',TG_A,TG_A)).status,'ok');
   // 경우 1: 29일 전에 직접 썼다 → 잠기지 않는다.
   await pool.query("update public.app_tg_bot_links set last_direct_at=now()-interval '29 days' where workspace_id=$1",[WS_A]);
   await pool.query(job.command);assert.equal((await svc('app_tg_bot_link_find',TG_A,TG_A)).status,'ok');
   // 경우 2: 직접 쓴 지 31일. 그사이 예약 알림이 열쇠를 갱신하고 받은 번호를 잡아도(직접 아님) '쓴 것'으로 세지 않는다 → 보관 열쇠를 비운다.
   await pool.query("update public.app_tg_bot_links set last_direct_at=now()-interval '31 days' where workspace_id=$1",[WS_A]);
   const tick=await svc('app_tg_bot_key_take',WS_A);assert.deepEqual(await svc('app_tg_bot_key_save',WS_A,tick.lock,CT2),{status:'ok'});
   assert.deepEqual(await svc('app_tg_bot_update_claim',WS_A,9700,false),{status:'ok'});
   assert.equal(await count("select count(*)::int n from public.app_tg_bot_links where workspace_id=$1 and last_direct_at < now()-interval '30 days'",[WS_A]),1);
   await pool.query(job.command);
   assert.equal(await count('select count(*)::int n from public.app_tg_bot_keys where workspace_id=$1',[WS_A]),0);
   // 잠긴 연결: 등록된 그 사람이 그 방에서 말을 걸면 LOCKED(작업공간·사용자 값 없음 — Edge가 '앱에서 다시 연결' 안내만 보낸다). 다른 사람·다른 방은 NONE 그대로.
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'LOCKED'});
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_B),{status:'NONE'});assert.deepEqual(await svc('app_tg_bot_link_find',700009,700009),{status:'NONE'});
   // 잠긴 동안에는 다른 서버 함수가 모두 OFF이고(단추·열쇠·받은 번호), 잠금 말고 다른 까닭으로도 꺼져 있으면 OFF 그대로다.
   assert.deepEqual(await svc('app_tg_bot_key_take',WS_A),{status:'OFF'});assert.deepEqual(await svc('app_tg_bot_update_claim',WS_A,9750,true),{status:'OFF'});
   assert.deepEqual(await svc('app_tg_bot_button_use',TG_A,TG_A,sha('c2')),{status:'OFF'});
   assert.equal(await count('select count(*)::int n from public.app_tg_bot_buttons where workspace_id=$1',[WS_A]),0);
   await pool.query("update public.app_mcp_clients set enabled=false where workspace_id=$1 and kind='bot'",[WS_A]);
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'OFF'});                               // 스위치를 끈 연결
   await pool.query("update public.app_mcp_clients set enabled=true, revoked_before=now() where workspace_id=$1 and kind='bot'",[WS_A]);
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'OFF'});                               // 끊은 연결
   await pool.query("update public.app_mcp_clients set revoked_before=null where workspace_id=$1 and kind='bot'",[WS_A]);
   await pool.query("delete from public.app_operator_features where workspace_id=$1 and feature='tg_bot'",[WS_A]);
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'OFF'});                               // 기능 줄이 없는 작업공간
   await pool.query("insert into public.app_operator_features values ($1,'tg_bot')",[WS_A]);
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'LOCKED'});
   assert.deepEqual(await svc('app_tg_bot_links_active'),[{workspace_id:WS_B,user_id:STRANGER,tg_chat_id:TG_B}]);   // 알림도 멈춤(남의 연결은 그대로)
   const lockedState=await app(normal(),'app_tg_bot_status');assert.equal(lockedState.state,'broken');assert.equal(lockedState.locked,true);
   assert.deepEqual(await app(normal(),'app_tg_bot_code_start','pair'),{status:'NOT_LINKED'});                  // 앱에서 다시 동의부터
   assert.equal(await count('select count(*)::int n from public.app_notes'),notes);assert.equal(await count('select count(*)::int n from public.app_suborganization_updates'),orgRecords);   // 기록은 지우지 않는다
   // 다시 묶고, 직접 한 번 쓰면 다시 30일.
   await svc('app_tg_bot_link_save',OWNER,BOT,CT);const code=(await app(normal(),'app_tg_bot_code_start','pair')).code;await svc('app_tg_bot_pair_claim',sha(code),TG_A,TG_A);
   await pool.query("update public.app_tg_bot_links set last_direct_at=now()-interval '31 days' where workspace_id=$1",[WS_A]);
   assert.deepEqual(await svc('app_tg_bot_update_claim',WS_A,9701,true),{status:'ok'});
   await pool.query(job.command);assert.equal((await svc('app_tg_bot_link_find',TG_A,TG_A)).status,'ok');
   // 다시 묶으면 잠금 표시가 지워진다. 갱신 열쇠가 거절됐을 때(key_broken)는 잠금이 아니라 고장: 번호를 비우므로 NONE.
   assert.equal((await app(normal(),'app_tg_bot_status')).locked,false);
   assert.deepEqual(await svc('app_tg_bot_key_broken',WS_A),{status:'ok'});const brokenState=await app(normal(),'app_tg_bot_status');
   assert.equal(brokenState.state,'broken');assert.equal(brokenState.locked,false);
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'NONE'});
   // 끊기는 잠긴 연결의 번호도 비운다(그 뒤에는 LOCKED도 없다).
   await svc('app_tg_bot_link_save',OWNER,BOT,CT);const code3=(await app(normal(),'app_tg_bot_code_start','pair')).code;await svc('app_tg_bot_pair_claim',sha(code3),TG_A,TG_A);
   await pool.query("update public.app_tg_bot_links set last_direct_at=now()-interval '31 days' where workspace_id=$1",[WS_A]);await pool.query(job.command);
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'LOCKED'});
   await pool.query("update public.app_mcp_clients set revoked_before=null where workspace_id=$1 and kind='bot'",[WS_A]);
   assert.deepEqual(await app(normal(),'app_tg_bot_unlink'),{ok:true,state:'off'});
   assert.deepEqual(await svc('app_tg_bot_link_find',TG_A,TG_A),{status:'NONE'});
  });

  await t.test('rollback: blocked while bot rows, feature rows, bot log rows or later migrations remain; then restores the snapshot and Claude keeps passing',async()=>{
   const tryRollback=async()=>{const c=await pool.connect();try{await c.query(rollbackSQL);}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
   await assert.rejects(tryRollback(),/TG_BOT_DB_ROLLBACK_BLOCKED: bot connection rows exist/);
   await pool.query("delete from public.app_mcp_clients where kind='bot'");
   await assert.rejects(tryRollback(),/TG_BOT_DB_ROLLBACK_BLOCKED: bot feature rows exist/);
   await pool.query("delete from public.app_operator_features where feature='tg_bot'");
   await seed('app_mcp_read_log',"insert into public.app_mcp_read_log(workspace_id, tool, status, client_key) values ($1, 'tgb_names_find', 'ok', 'tgbot')",[WS_A]);
   await assert.rejects(tryRollback(),/TG_BOT_DB_ROLLBACK_BLOCKED: bot tool log rows exist/);
   await clearLogs();
   await pool.query("insert into supabase_migrations.schema_migrations(version, name) values ('20261226010000', 'later')");
   await assert.rejects(tryRollback(),/TG_BOT_DB_ROLLBACK_BLOCKED: feature migrations applied/);
   await pool.query("delete from supabase_migrations.schema_migrations where version='20261226010000'");
   await pool.query(featureCheck([...FEATURES,'tg_bot','ledger_weekly']));
   await assert.rejects(tryRollback(),/TG_BOT_DB_ROLLBACK_BLOCKED: operator feature list changed later/);
   await pool.query(featureCheck([...FEATURES,'tg_bot']));
   await tryRollback();
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.deepEqual((await readOnly(precheck)).filter(r=>r.value==='아니오').map(r=>r.item),[]);
   assert.equal(await gate(key(CLAUDE)),WS_A);assert.equal(await wgate(key(CLAUDE)),WS_A);
   assert.deepEqual(await tools(key(CLAUDE)),{allowed:true,tg_send:false,kind:'general',photo:false});
   await refuse(write(key(CLAUDE),'tgb_names_find',{kind:'org',query:'가상'}),'NOT_ALLOWED');
   assert.equal(await count("select count(*)::int n from pg_class where relname like 'app\\_tg\\_bot\\_%'"),0);
  });
 }finally{
  if(pool)await closePool(pool).catch(()=>{});
  await cluster.stop().catch(()=>{});
 }
});
