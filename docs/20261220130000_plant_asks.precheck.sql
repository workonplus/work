-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(앱 표 줄 없음).
-- expect: new migration absent = 예
-- expect: new table absent = 예
-- expect: owner check function present = 예
-- expect: workspaces and notes present = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261220130000') then '예' else '아니오' end as value
union all select 'new table absent',case when to_regclass('public.app_plant_asks') is null then '예' else '아니오' end
union all select 'owner check function present',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef) then '예' else '아니오' end
union all select 'workspaces and notes present',case when to_regclass('public.app_workspaces') is not null and to_regclass('public.app_notes') is not null then '예' else '아니오' end;
