begin;
-- 20261227130000_tg_contacts_trash_purge의 짝 되돌리기. SQL Editor(폰 경로 C) 전용(cron 문이 있어 승인형 workflow rollback 모드가 받지 않는다).
-- 하는 것: 예약 'web2_tg_contacts_purge' 지움 → 함수 private.app_tg_contacts_trash_purge() 지움 → 기록 1행 지움. 두 번 실행해도 된다(없으면 건너뜀).
-- 안 하는 것: 이미 지워진 주소록 줄 되살리기(이 파일은 적용 때 지우지 않고, 예약이 지운 줄은 되살릴 수 없다 — 지울 줄은 휴지통에서 30일 넘은 것뿐), 다른 예약, 표·권한 변경.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from cron.job where jobname = 'web2_tg_contacts_purge') then
    perform cron.unschedule('web2_tg_contacts_purge');
  end if;
  drop function if exists private.app_tg_contacts_trash_purge();
  delete from supabase_migrations.schema_migrations where version = '20261227130000' and name = 'tg_contacts_trash_purge';
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227130000')
     or to_regprocedure('private.app_tg_contacts_trash_purge()') is not null
     or (to_regclass('cron.job') is not null and exists (select 1 from cron.job where jobname = 'web2_tg_contacts_purge')) then
    raise exception 'TG_CONTACTS_PURGE_ROLLBACK_INCOMPLETE; stop';
  end if;
end
$$;
commit;
