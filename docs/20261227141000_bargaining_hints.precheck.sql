-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261227141000') then '예' else '아니오' end as value
union all select 'bargaining_cases recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20261214100000' and name='bargaining_cases')=1 then '예' else '아니오' end
union all select 'case table has the six date columns',case when (select count(*) from information_schema.columns where table_schema='public' and table_name='app_bargaining_cases' and data_type='date' and column_name in ('demand_sent_on','first_session_on','broke_off_on','strike_right_on','tentative_on','signed_on'))=6 then '예' else '아니오' end
union all select 'helper functions present',case when to_regprocedure('private.app_workspace_has_feature(uuid,text)') is not null and to_regprocedure('private.app_is_workspace_owner(uuid)') is not null then '예' else '아니오' end
union all select 'new table and functions absent',case when to_regclass('public.app_bargaining_hints') is null and to_regprocedure('public.app_bargaining_hints_save(uuid,jsonb)') is null and to_regprocedure('public.app_bargaining_hints_ready(uuid)') is null and to_regprocedure('public.app_bargaining_hint_apply(uuid)') is null and to_regprocedure('public.app_bargaining_hint_undo(uuid)') is null then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
