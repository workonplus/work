-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록·줄 수만 읽는다(앱 기록 내용 없음).
-- 적용 전 기대: 아래 expect 줄이 없는 항목은 모두 예.
-- expect: tie rows = 기록
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229061000') then '예' else '아니오' end as value
union all select 'record_ties_more applied',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261223183000' and name='record_ties_more') then '예' else '아니오' end
union all select 'function name free',case when not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname='app_ties_map') then '예' else '아니오' end
union all select 'feature list function ready',case when exists(select 1 from pg_proc where oid=to_regprocedure('public.app_my_features()') and prosecdef and has_function_privilege('authenticated',oid,'execute')) then '예' else '아니오' end
union all select 'tie rows',(select count(*)::text from public.app_record_ties)
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
