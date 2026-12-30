-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 행 없음).
-- expect: briefs table grants = 기록
-- expect: briefs policies hash = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270131002000') then '예' else '아니오' end as value
union all select 'org_now_columns recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20261215230000' and name='org_now_columns')=1 then '예' else '아니오' end
union all select 'columns present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_org_key_people_briefs') and not attisdropped and attname in ('organization_id','workspace_id','now_text','now_at'))=4 then '예' else '아니오' end
union all select 'briefs rls on',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_org_key_people_briefs')) then '예' else '아니오' end
union all select 'server key has no table read',case when not has_table_privilege('service_role','public.app_org_key_people_briefs','select') and not has_any_column_privilege('service_role','public.app_org_key_people_briefs','select') and not has_table_privilege('anon','public.app_org_key_people_briefs','select') then '예' else '아니오' end
union all select 'new function absent',case when to_regprocedure('public.app_org_now_summaries(uuid)') is null then '예' else '아니오' end
union all select 'briefs table grants',(select coalesce(relacl::text,'default')||':'||relrowsecurity::text from pg_class where oid=to_regclass('public.app_org_key_people_briefs'))
union all select 'briefs policies hash',(select md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_org_key_people_briefs'));
