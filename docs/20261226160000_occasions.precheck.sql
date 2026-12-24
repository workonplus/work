-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261226160000') then '예' else '아니오' end as value
union all select 'new tables absent',case when not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and (c.relname='app_occasions' or c.relname like 'app\_occasions\_%' or c.relname like 'app\_occasion\_%')) then '예' else '아니오' end
union all select 'new functions absent',case when not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and (p.proname like 'app\_occasion\_%' or p.proname like 'app\_occasions\_%')) then '예' else '아니오' end
union all select 'full_app step recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20261225020000' and name='slim_users_ai_off')=1 then '예' else '아니오' end
union all select 'full_app key allowed',case when exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_operator_features') and conname='app_operator_features_feature_check' and pg_get_constraintdef(oid) ~ '''full_app''') then '예' else '아니오' end
union all select 'feature list function present',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset) then '예' else '아니오' end
union all select 'feature check function present',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef) then '예' else '아니오' end
union all select 'login functions present',case when to_regprocedure('auth.jwt()') is not null and to_regprocedure('auth.uid()') is not null then '예' else '아니오' end
union all select 'workspace table present',case when to_regclass('public.app_workspaces') is not null then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
