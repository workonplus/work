-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음).
-- expect: new migration absent = 예
-- expect: new table absent = 예
-- expect: new function absent = 예
-- expect: folder view column present = 예
-- expect: owner workspaces function present = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261220003000') then '예' else '아니오' end as value
union all select 'new table absent',case when to_regclass('public.app_weather_days') is null then '예' else '아니오' end
union all select 'new function absent',case when to_regprocedure('public.app_weather_today()') is null then '예' else '아니오' end
union all select 'folder view column present',case when exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_note_folders') and attname='table_view' and not attisdropped) then '예' else '아니오' end
union all select 'owner workspaces function present',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_owner_workspaces()') and prosecdef) then '예' else '아니오' end;
