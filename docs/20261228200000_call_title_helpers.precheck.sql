-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'helper functions absent' as item,case when not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname in ('app_call_name_roles','app_call_name_clean','app_call_name_is_person','app_call_name_glued','app_call_name_is_label','app_call_name_sure','app_call_name_maybe','app_call_name_noun','app_call_person_part','app_call_title_person')) then '예' else '아니오' end as value
union all select 'private schema present',case when exists(select 1 from pg_namespace where nspname='private') then '예' else '아니오' end
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261228200000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
