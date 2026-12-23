-- SELECT only. 정책 개수만 센다(줄·제목·주소는 읽지 않음).
-- expect: reading policies = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20261223160000') then '예' else '아니오' end as value
union all select 'new function absent', case when to_regprocedure('public.app_news_share_link(uuid,text,text,jsonb,uuid)') is null then '예' else '아니오' end
union all select 'save function is the one store version', case when exists (select 1 from pg_proc where oid = to_regprocedure('public.app_news_user_save(uuid,text,text,jsonb)') and prosecdef and position('app_reading_keep_row' in prosrc) > 0) then '예' else '아니오' end
union all select 'reading row level security on', case when (select relrowsecurity from pg_class where oid = to_regclass('public.app_reading_items')) then '예' else '아니오' end
union all select 'service_role has no reading table rights', case when not has_table_privilege('service_role', 'public.app_reading_items', 'select,insert,update,delete') then '예' else '아니오' end
union all select 'reading policies', (select count(*) from pg_policy where polrelid = to_regclass('public.app_reading_items'))::text;
