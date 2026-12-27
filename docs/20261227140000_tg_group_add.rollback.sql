begin;
-- 20261227140000_tg_group_add의 짝 되돌리기(SQL Editor 새 쿼리 창, 폰 경로 C). 새 함수 넷·후보 표(60분짜리 임시 줄)·이번 기록 1행만 지운다.
-- 화면에서 넣은 주소록 단체방 줄은 그대로 남는다. 먼저 화면 [+ 단체방]과 Edge tg-send를 앞 판으로 되돌린다(앞 판 Edge는 단체방 초안을 거절한다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261227140000' and name = 'tg_group_add') <> 1 then
    raise exception 'TG_GROUP_ADD_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop function public.app_tg_send_group_base(uuid);
drop function public.app_tg_contact_app_add_group(text, text);
drop function public.app_tg_app_groups_put(uuid, jsonb);
drop function public.app_tg_app_groups_open(uuid);
drop table public.app_tg_group_candidates;
delete from supabase_migrations.schema_migrations where version = '20261227140000' and name = 'tg_group_add';
commit;
