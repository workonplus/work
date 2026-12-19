-- SELECT only. 예/아니오는 모두 예, 'policies and grants hash'·'alike rows'는 precheck와 같아야 한다(새 사진이 들어온 만큼은 다를 수 있음).
-- expect: migration recorded = 예
-- expect: rls kept = 예
-- expect: row count = 기록(0 또는 그새 들어온 새 사진 몇 줄)
-- expect: alike rows = 기록
-- expect: table MB = 기록
-- expect: database size MB = 기록
-- expect: policies and grants hash = 기록
select 'migration recorded' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20261219220000' and name = 'photo_looks_empty') = 1 then '예' else '아니오' end as value
union all select 'rls kept', case when (select relrowsecurity from pg_class where oid = 'public.app_photo_looks'::regclass) then '예' else '아니오' end
union all select 'row count', (select count(*) from public.app_photo_looks)::text
union all select 'alike rows', (select count(*) from public.app_photo_alikes)::text
union all select 'table MB', (pg_total_relation_size('public.app_photo_looks'::regclass) / 1048576)::text
union all select 'database size MB', (pg_database_size(current_database()) / 1048576)::text
union all select 'policies and grants hash', md5(coalesce((select string_agg(policyname || ':' || cmd || ':' || roles::text || ':' || coalesce(qual, '') || ':' || coalesce(with_check, ''), ',' order by policyname) from pg_policies where schemaname = 'public' and tablename = 'app_photo_looks'), '') || coalesce((select relacl::text from pg_class where oid = 'public.app_photo_looks'::regclass), ''));
