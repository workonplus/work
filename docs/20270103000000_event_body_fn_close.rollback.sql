begin;
-- 20270103000000_event_body_fn_close의 짝 되돌리기. 로그인 사용자(authenticated) 실행권만 다시 준다. PUBLIC·anon은 되살리지 않는다(앞보다 좁은 상태).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270103000000' and name = 'event_body_fn_close') <> 1
     or to_regprocedure('public.app_update_event_body(uuid, text)') is null then
    raise exception 'EVENT_BODY_FN_CLOSE_ROLLBACK_BLOCKED: migration record or objects differ';
  end if;
end
$$;

grant execute on function public.app_update_event_body(uuid, text) to authenticated;
delete from supabase_migrations.schema_migrations where version = '20270103000000' and name = 'event_body_fn_close';
commit;
