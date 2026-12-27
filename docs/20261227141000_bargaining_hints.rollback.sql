begin;
-- 20261227141000_bargaining_hints의 짝 되돌리기(SQL Editor 새 쿼리 창, 폰 경로 C). 새 함수 넷·새 표(후보 줄)·이번 기록 1행만 지운다.
-- 이미 [넣기]로 교섭 건에 들어간 날짜는 그대로 남는다(교섭 건 표는 건드리지 않음). 먼저 화면(잊지 말기 '교섭 건에 넣을까요?')과 Edge collector-feed를 앞 판으로 되돌린다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261227141000' and name = 'bargaining_hints') <> 1 then
    raise exception 'BARGAINING_HINTS_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop function public.app_bargaining_hint_undo(uuid);
drop function public.app_bargaining_hint_apply(uuid);
drop function public.app_bargaining_hints_save(uuid, jsonb);
drop function public.app_bargaining_hints_ready(uuid);
drop table public.app_bargaining_hints;
delete from supabase_migrations.schema_migrations where version = '20261227141000' and name = 'bargaining_hints';
commit;
