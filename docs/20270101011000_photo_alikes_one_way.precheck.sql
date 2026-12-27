-- SELECT only. 적용 전 확인. 개수만 센다(사진 열쇠는 내보이지 않음).
-- expect: new migration absent = 예
-- expect: photo looks recorded = 예
-- expect: day looks reads both ways = 예
-- expect: no trigger yet = 예
-- expect: row level security on = 예
-- expect: row count in range = 예
-- expect: rows now = 기록
-- expect: rows to delete = 기록
-- expect: database size MB = 기록
-- expect: photo alikes size MB = 기록
-- expect: policy and grant hash = 기록
-- expect: read only transaction = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270101011000') then '예' else '아니오' end as value
union all select 'photo looks recorded' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20261211230000' and name = 'photo_looks') = 1 then '예' else '아니오' end as value
union all select 'day looks reads both ways' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20270101010000' and name = 'day_looks_both_ways') = 1 and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_day_looks(date,date,boolean)') and md5(p.prosrc) = 'ae30cb7fb76265c0c8de199058aabe6e') then '예' else '아니오' end as value
union all select 'no trigger yet' as item, case when not exists (select 1 from pg_trigger t where t.tgrelid = 'public.app_photo_alikes'::regclass and not t.tgisinternal) and to_regprocedure('private.app_photo_alikes_one_way()') is null then '예' else '아니오' end as value
union all select 'row level security on' as item, case when (select c.relrowsecurity from pg_class c where c.oid = 'public.app_photo_alikes'::regclass) then '예' else '아니오' end as value
union all select 'row count in range' as item, case when (select count(*) from public.app_photo_alikes) <= 400000 then '예' else '아니오' end as value
union all select 'rows now' as item, ((select count(*) from public.app_photo_alikes))::text as value
union all select 'rows to delete' as item, ((select count(*) from public.app_photo_alikes a join public.app_photo_alikes b on b.workspace_id = a.workspace_id and b.source = a.other_source and b.item_key = a.other_key and b.kind = a.kind and b.other_source = a.source and b.other_key = a.item_key) / 2)::text as value
union all select 'database size MB' as item, (pg_database_size(current_database()) / 1048576)::text as value
union all select 'photo alikes size MB' as item, (pg_total_relation_size('public.app_photo_alikes'::regclass) / 1048576)::text as value
union all select 'policy and grant hash' as item, (pg_catalog.md5(
       (select string_agg(p.polname || ':' || p.polcmd::text || ':' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ':' || p.polroles::text, ',' order by p.polname) from pg_catalog.pg_policy p where p.polrelid = 'public.app_photo_alikes'::regclass)
       || (select c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_catalog.pg_class c where c.oid = 'public.app_photo_alikes'::regclass)
       || (select string_agg(x.attname || coalesce(x.attacl::text, ''), ',' order by x.attnum) from pg_catalog.pg_attribute x where x.attrelid = 'public.app_photo_alikes'::regclass and x.attnum > 0 and not x.attisdropped)))::text as value
union all select 'read only transaction' as item, (current_setting('transaction_read_only'))::text as value;
