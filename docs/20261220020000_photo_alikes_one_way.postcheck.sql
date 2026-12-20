-- SELECT only. 적용 뒤 확인. 'policy and grant hash'는 precheck와 같아야 하고, 'rows now'는 precheck의 (rows now - rows to delete)와 같다(그 사이 폰이 넣은 것만큼 차이). MB는 docs/ops/photo-alikes-vacuum.sql 뒤에 준다.
-- expect: migration recorded = 예
-- expect: one trigger on = 예
-- expect: function not callable = 예
-- expect: no pair twice = 예
-- expect: row level security on = 예
-- expect: rows now = 기록
-- expect: database size MB = 기록
-- expect: photo alikes size MB = 기록
-- expect: policy and grant hash = 기록
select 'migration recorded' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20261220020000' and name = 'photo_alikes_one_way') = 1 then '예' else '아니오' end as value
union all select 'one trigger on' as item, case when (select count(*) from pg_trigger t where t.tgrelid = 'public.app_photo_alikes'::regclass and not t.tgisinternal and t.tgname = 'app_photo_alikes_one_way' and t.tgenabled = 'O') = 1 then '예' else '아니오' end as value
union all select 'function not callable' as item, case when not has_function_privilege('anon', 'private.app_photo_alikes_one_way()', 'execute') and not has_function_privilege('authenticated', 'private.app_photo_alikes_one_way()', 'execute') and not has_function_privilege('service_role', 'private.app_photo_alikes_one_way()', 'execute') and not (select p.prosecdef from pg_proc p where p.oid = to_regprocedure('private.app_photo_alikes_one_way()')) then '예' else '아니오' end as value
union all select 'no pair twice' as item, case when (select count(*) from public.app_photo_alikes a join public.app_photo_alikes b on b.workspace_id = a.workspace_id and b.source = a.other_source and b.item_key = a.other_key and b.kind = a.kind and b.other_source = a.source and b.other_key = a.item_key) = 0 then '예' else '아니오' end as value
union all select 'row level security on' as item, case when (select c.relrowsecurity from pg_class c where c.oid = 'public.app_photo_alikes'::regclass) then '예' else '아니오' end as value
union all select 'rows now' as item, ((select count(*) from public.app_photo_alikes))::text as value
union all select 'database size MB' as item, (pg_database_size(current_database()) / 1048576)::text as value
union all select 'photo alikes size MB' as item, (pg_total_relation_size('public.app_photo_alikes'::regclass) / 1048576)::text as value
union all select 'policy and grant hash' as item, (pg_catalog.md5(
       (select string_agg(p.polname || ':' || p.polcmd::text || ':' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ':' || p.polroles::text, ',' order by p.polname) from pg_catalog.pg_policy p where p.polrelid = 'public.app_photo_alikes'::regclass)
       || (select c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_catalog.pg_class c where c.oid = 'public.app_photo_alikes'::regclass)
       || (select string_agg(x.attname || coalesce(x.attacl::text, ''), ',' order by x.attnum) from pg_catalog.pg_attribute x where x.attrelid = 'public.app_photo_alikes'::regclass and x.attnum > 0 and not x.attisdropped)))::text as value;
