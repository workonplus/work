-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(앱 표 줄 없음).
-- expect: new migration absent = 예
-- expect: new table absent = 예
-- expect: guard function absent = 예
-- expect: workspaces table = 예
-- expect: owner function = 예
-- expect: feature function = 예
-- expect: once-per-query functions = 예
-- expect: full_app key known = 예
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261226120000') then '예' else '아니오' end as value
union all select 'new table absent',case when to_regclass('public.app_note_prop_templates') is null then '예' else '아니오' end
union all select 'guard function absent',case when to_regprocedure('private.app_note_prop_templates_guard()') is null then '예' else '아니오' end
union all select 'workspaces table',case when to_regclass('public.app_workspaces') is not null
  and exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_workspaces') and attname='id' and atttypid='uuid'::regtype and not attisdropped) then '예' else '아니오' end
union all select 'owner function',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef) then '예' else '아니오' end
union all select 'feature function',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef) then '예' else '아니오' end
union all select 'once-per-query functions',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
  and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset) then '예' else '아니오' end
union all select 'full_app key known',case when exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_operator_features') and conname='app_operator_features_feature_check' and contype='c' and convalidated and pg_get_constraintdef(oid) ~ '''full_app''') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
