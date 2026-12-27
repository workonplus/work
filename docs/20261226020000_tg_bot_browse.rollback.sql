begin;
-- 20261226020000_tg_bot_browse의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 봇 함수(Edge tg-bot)가 이 도구를 부르고 있으면 그 배포를 먼저 되돌린다.
-- 하는 일: 채운 함수 일곱을 '아직 준비 안 됨' 자리로 돌리고(같은 이름·서명·실행권 — 20261226000000이 만든 자리와 같은 뜻), 도우미 다섯과 받기 합계 표, 기록 1행을 지운다.
-- 자료·노트·폴더 줄은 하나도 건드리지 않는다. 봇으로 이미 올린 자료 줄과 드라이브 파일도 그대로 남는다. 받기 합계(숫자뿐)는 표와 함께 없어진다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261226020000' and name = 'tg_bot_browse') <> 1 then
    raise exception 'TG_BOT_BROWSE_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

create or replace function private.app_mcp_w_tgb_library_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_library_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_list(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_library_find(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_library_find(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_find(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_library_file(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_library_file(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_file(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_library_file_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_library_file_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_library_file_add(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_note_folders(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_note_folders(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_note_folders(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_notes_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_notes_list(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_notes_list(jsonb) to authenticated;

create or replace function private.app_mcp_w_tgb_note_open(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'PT503', message = 'NOT_READY';
end
$$;
revoke all on function private.app_mcp_w_tgb_note_open(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_note_open(jsonb) to authenticated;

drop function private.app_tgb_free_name(uuid, uuid, text, text[]);
drop function private.app_tgb_note_path(uuid, uuid);
drop function private.app_tgb_lib_path(uuid, uuid);
drop function private.app_tgb_int(jsonb, text, bigint, bigint, bigint);
drop function private.app_tgb_download_take(uuid, bigint);
drop table public.app_tg_bot_downloads;
delete from supabase_migrations.schema_migrations where version = '20261226020000' and name = 'tg_bot_browse';
commit;
