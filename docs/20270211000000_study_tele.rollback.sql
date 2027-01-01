begin;
-- 20270211000000_study_tele의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다.
-- 되돌리는 것: 과목 이름 검사를 앞 판 문구로, 이번 기록 1행. 줄은 지우지 않는다.
-- 텔레마케팅 진도 줄이 하나라도 있으면 멈춘다(줄 수만 본다, 내용은 읽지 않는다). 지워도 되는지는 사용자가 정한 뒤에 다시 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

lock table public.app_study in access exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270211000000' and name = 'study_tele') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_study')
         and conname = 'app_study_key_check' and contype = 'c' and convalidated and pg_get_constraintdef(oid) like '%''tele''%') <> 1 then
    raise exception 'STUDY_TELE_ROLLBACK_BLOCKED: migration record or check differs';
  end if;
  if exists (select 1 from public.app_study where topic = 'tele') then
    raise exception 'STUDY_TELE_ROLLBACK_BLOCKED: rows exist';
  end if;
end
$$;

alter table public.app_study drop constraint app_study_key_check;
alter table public.app_study add constraint app_study_key_check
  check (topic in ('history', 'speaking', 'ncs', 'plant') and item ~ '^[a-z0-9][a-z0-9-]{0,39}$');
delete from supabase_migrations.schema_migrations where version = '20270211000000' and name = 'study_tele';
commit;
