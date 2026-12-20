-- SELECT only. Run before dry-run/apply (SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'function body unchanged' as item,case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_public_post(text)') and md5(pg_get_functiondef(oid))='5b5577eba2fb6d44f336b912b0a26abe')=1 then '예' else '아니오' end as value
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261220100000') then '예' else '아니오' end
union all select 'open to anon and authenticated now',case when has_function_privilege('anon',to_regprocedure('public.app_public_post(text)'),'execute') and has_function_privilege('authenticated',to_regprocedure('public.app_public_post(text)'),'execute') then '예' else '아니오' end
union all select 'no other function calls it',case when not exists(select 1 from pg_proc p where p.prokind='f' and p.oid<>to_regprocedure('public.app_public_post(text)') and p.prosrc ilike '%app_public_post%') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
