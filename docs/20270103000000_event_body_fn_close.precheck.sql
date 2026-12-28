-- SELECT only. Run before dry-run/apply (SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'function exists once' as item,case when to_regprocedure('public.app_update_event_body(uuid, text)') is not null and (select count(*) from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.proname='app_update_event_body') = 1 then '예' else '아니오' end as value
union all select 'open to authenticated now',case when has_function_privilege('authenticated',to_regprocedure('public.app_update_event_body(uuid, text)'),'execute') then '예' else '아니오' end
union all select 'no other function calls it',case when (select count(*) from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where p.prokind='f' and ns.nspname in ('public','private') and p.prosrc ~ 'app_update_event_body') = 0 then '예' else '아니오' end
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270103000000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
