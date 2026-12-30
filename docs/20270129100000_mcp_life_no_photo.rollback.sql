begin;
-- 20270129100000_mcp_life_no_photo의 짝 되돌리기. 검사를 원래 글자로 돌리고 이번 기록 1행만 지운다.
-- 사진 없이 저장한 기록 줄(빈 목록)이 하나라도 있으면 멈춘다(기록을 고치거나 지워서 통과시키지 않는다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270129100000' and name = 'mcp_life_no_photo') <> 1 then
    raise exception 'MCP_LIFE_NO_PHOTO_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from public.app_mcp_write_log where files = '[]'::jsonb) then
    raise exception 'MCP_LIFE_NO_PHOTO_ROLLBACK_BLOCKED: records without photos exist; decide them first';
  end if;
end
$$;
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_files_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_files_check check (
  (files is null) = (file_bytes is null)
  and (files is null or (action = 'attach' and pg_catalog.jsonb_typeof(files) = 'array' and pg_catalog.jsonb_array_length(files) between 1 and 5
       and pg_catalog.octet_length(files::text) <= 4000))
  and (file_bytes is null or file_bytes between 1 and 524288000));
delete from supabase_migrations.schema_migrations where version = '20270129100000' and name = 'mcp_life_no_photo';
commit;
