begin;
-- AI 연결로 사진 없는 식사 기록 저장(고장, 설계 docs/design/mcp-claude-write.md 16절).
-- 까닭: public.app_mcp_life_commit은 사진이 없으면 기록 행 files에 빈 목록('[]', '저장을 마친 줄'이라는 표시)과 file_bytes null을 적는데,
--   검사 app_mcp_write_log_files_check(20261128120000)는 사진 1~5장만 받아 저장 전체가 취소됐다(20270115000000부터).
-- 무엇: 그 검사에 '식사·식물 도구의 붙이기 줄은 빈 목록 + 크기 없음'만 더한다. 나머지 규칙은 글자 그대로.
-- 함수가 아니라 검사를 고치는 까닭: files가 비어 있지 않음(not null)은 두 번 저장 막기·한도 셈·되돌리기가 함께 쓰는 표시다.
-- 안 하는 것: 함수·칸·정책·RLS·권한·행 변경 없음.
-- 짝: docs/20270129100000_mcp_life_no_photo.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270129100000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20270115000000' and name = 'mcp_life_add') <> 1
     or not ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_files_check' and c.contype = 'c' and c.convalidated and pg_get_constraintdef(c.oid) like '%524288000%' and pg_get_constraintdef(c.oid) like '%4000%' and pg_get_constraintdef(c.oid) not like '%web2_meal_add%') = 1)
     or not ((select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_life_commit(uuid,uuid,jsonb,jsonb)') and p.prosecdef) = 1) then
    raise exception 'MCP_LIFE_NO_PHOTO_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_mcp_write_log drop constraint app_mcp_write_log_files_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_files_check check (
    case when files = '[]'::jsonb then file_bytes is null and action = 'attach' and tool in ('web2_meal_add', 'web2_plant_record_add') else
  (files is null) = (file_bytes is null)
  and (files is null or (action = 'attach' and pg_catalog.jsonb_typeof(files) = 'array' and pg_catalog.jsonb_array_length(files) between 1 and 5
       and pg_catalog.octet_length(files::text) <= 4000))
  and (file_bytes is null or file_bytes between 1 and 524288000)
  end);

do $$
begin
  if not ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_files_check' and c.contype = 'c' and c.convalidated and pg_get_constraintdef(c.oid) like '%524288000%' and pg_get_constraintdef(c.oid) like '%4000%' and pg_get_constraintdef(c.oid) like '%web2_meal_add%' and pg_get_constraintdef(c.oid) like '%web2_plant_record_add%') = 1) then
    raise exception 'MCP_LIFE_NO_PHOTO_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270129100000', 'mcp_life_no_photo', array['app_mcp_write_log_files_check also accepts an empty files list with no bytes for the meal and plant record tools (a record saved without a photo); every other rule unchanged; no function, grant, policy, RLS or row change']);
commit;
