begin;
-- 경조사: 음력 생일을 '이번 한 번만'(해마다 끔)으로도 적을 수 있게 한다(이슈 #5215, 결정 docs/design/approved/occasions.md).
-- 앞 단계: 20261226160000_occasions(그 기록이 없거나 날짜 검사 모양이 그 판과 다르면 멈춘다).
-- 무엇: public.app_occasions의 날짜 검사(app_occasions_date_check) 하나만 바꾼다.
--   앞: 음력 월·일이 있으면 늘 해마다(yearly). 뒤: 해마다이거나, 해마다가 아니면 양력 날짜(on_date)가 함께 있어야 한다.
--   앞 판을 지킨 줄은 새 검사도 모두 지킨다(넓히기만). 줄은 바꾸지 않는다.
-- 지금 화면: 음력 줄을 늘 해마다로 넣으므로 앞뒤 어느 판과도 그대로 돈다.
-- 안 하는 것: 권한·정책·RLS·트리거·함수·칸·줄 변경, 다른 표, rtw 객체.
-- 짝: docs/20261229100000_occasion_lunar_once.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229100000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261226160000' and name = 'occasions') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_occasions') and conname = 'app_occasions_date_check'
           and contype = 'c' and convalidated and pg_get_constraintdef(oid) ~ 'AND yearly\)') <> 1 then
    raise exception 'OCCASION_LUNAR_ONCE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_occasions drop constraint app_occasions_date_check;
alter table public.app_occasions add constraint app_occasions_date_check check (
  (lunar_month is null) = (lunar_day is null)
  and (lunar_month is null or (lunar_month between 1 and 12 and lunar_day between 1 and 30 and kind = 'birthday' and (yearly or on_date is not null)))
  and (on_date is not null or lunar_month is not null)
  and (on_date is null or on_date between date '1900-01-01' and date '2200-12-31')
  and (at_time is null or on_date is not null));

-- 적용 뒤 모양 확인(읽기만). 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_constraint where conrelid = 'public.app_occasions'::regclass and conname = 'app_occasions_date_check'
        and contype = 'c' and convalidated and pg_get_constraintdef(oid) ~ 'yearly OR \(on_date IS NOT NULL\)') <> 1
     or not (select relrowsecurity from pg_class where oid = 'public.app_occasions'::regclass)
     or (select count(*) from pg_policy where polrelid = 'public.app_occasions'::regclass) <> 3
     or has_column_privilege('authenticated', 'public.app_occasions', 'person_id', 'update')
     or has_column_privilege('authenticated', 'public.app_occasions', 'whose', 'update')
     or has_table_privilege('anon', 'public.app_occasions', 'select,insert,update,delete') then
    raise exception 'OCCASION_LUNAR_ONCE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229100000', 'occasion_lunar_once', array['OCCASIONS: app_occasions_date_check also accepts a lunar birthday that is not yearly when on_date is present (widening only; no privilege, policy, trigger, function, column or row change)']);
commit;
