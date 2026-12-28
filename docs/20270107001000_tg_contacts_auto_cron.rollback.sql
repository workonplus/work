begin;
-- 20270107001000_tg_contacts_auto_cron의 짝 되돌리기 = **저절로 넣기만 끄기**(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다.
-- 하는 것: 예약 web2_tg_contacts_auto_tick 지움 → 이 일에만 쓰는 금고 값·지문(web2_tg_contacts_tick) 지움 → 기록 1행 지움.
-- 결과: 텔레그램 연락처가 더는 저절로 들어오지 않는다. 이미 들어온 사람과 [텔레그램 연락처 모두 가져오기] 단추는 그대로다. 화면의 '저절로 들어와요' 줄은 이틀 안에 사라진다.
-- 다시 켜려면 20270107001000_tg_contacts_auto_cron.sql을 다시 실행한다(새 값이 만들어진다). 화면·Edge·앞 단계 DB는 그대로 두어도 된다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270107001000' and name = 'tg_contacts_auto_cron') <> 1 then
    raise exception 'TG_CONTACTS_AUTO_CRON_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from cron.job where jobname = 'web2_tg_contacts_auto_tick') then
    perform cron.unschedule('web2_tg_contacts_auto_tick');
  end if;
end
$$;
delete from vault.secrets where name = 'web2_tg_contacts_tick';
delete from public.app_cron_keys where name = 'web2_tg_contacts_tick';
delete from supabase_migrations.schema_migrations where version = '20270107001000' and name = 'tg_contacts_auto_cron';
commit;
