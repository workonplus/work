begin;
-- 20270202000000_tg_unused_fns_close의 짝 되돌리기(SQL Editor 새 창). 로그인 사용자(authenticated) 실행권만 다시 준다 — 적용 전과 같은 상태다(PUBLIC·anon·service_role은 전에도 없었다).
-- 함수를 지우지 않았으므로 정의를 다시 만들 것이 없다(원문은 각 함수를 만든 migration, 해시는 snapshot). 화면·AI 연결 도구는 따로 되돌려야 다시 쓰인다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270202000000' and name = 'tg_unused_fns_close') <> 1
     or not ((select count(*) from pg_proc p where p.oid = any (array[to_regprocedure('public.app_tg_archive_day_lines(date,date)'), to_regprocedure('public.app_mcp_tg_get(text,integer,boolean,integer)'), to_regprocedure('public.app_feed_room_set(text,uuid,boolean)'), to_regprocedure('public.app_feed_room_pin(text,boolean)'), to_regprocedure('public.app_feed_room_day_set(text,date,text)'), to_regprocedure('public.app_feed_room_day_seen(text,date)'), to_regprocedure('public.app_feed_set_state(uuid,text)'), to_regprocedure('public.app_feed_folder_create(text)'), to_regprocedure('public.app_feed_folder_rename(uuid,text)'), to_regprocedure('public.app_feed_folder_delete(uuid)')])) = 10) then
    raise exception 'TG_UNUSED_FNS_CLOSE_ROLLBACK_BLOCKED: migration record or objects differ';
  end if;
end
$$;

grant execute on function public.app_tg_archive_day_lines(date, date) to authenticated;
grant execute on function public.app_mcp_tg_get(text, integer, boolean, integer) to authenticated;
grant execute on function public.app_feed_room_set(text, uuid, boolean) to authenticated;
grant execute on function public.app_feed_room_pin(text, boolean) to authenticated;
grant execute on function public.app_feed_room_day_set(text, date, text) to authenticated;
grant execute on function public.app_feed_room_day_seen(text, date) to authenticated;
grant execute on function public.app_feed_set_state(uuid, text) to authenticated;
grant execute on function public.app_feed_folder_create(text) to authenticated;
grant execute on function public.app_feed_folder_rename(uuid, text) to authenticated;
grant execute on function public.app_feed_folder_delete(uuid) to authenticated;
delete from supabase_migrations.schema_migrations where version = '20270202000000' and name = 'tg_unused_fns_close';
commit;
