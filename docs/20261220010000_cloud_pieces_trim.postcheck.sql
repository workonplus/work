-- SELECT only. 적용 뒤 확인. 'policy and grant hash'는 precheck와 같아야 하고, 'rows to keep'은 precheck 값과 거의 같다(그 사이 맞추기만큼 차이).
-- 'no piece left'가 나중에 아니오가 되면 옛 Edge 판이 돌고 있는 것이다. MB는 docs/ops/cloud-pieces-vacuum.sql 뒤에 준다.
-- expect: migration recorded = 예
-- expect: no piece left = 예
-- expect: row level security on = 예
-- expect: rows to keep = 기록
-- expect: database size MB = 기록
-- expect: cloud items size MB = 기록
-- expect: policy and grant hash = 기록
with dirs as materialized (
    select m.workspace_id, m.item_id from public.app_cloud_items m
    join public.app_cloud_items h on h.workspace_id = m.workspace_id and h.source = 'gd' and h.item_id = m.parent_id and h.is_folder and h.name = 'messages'
    where m.source = 'gd' and m.is_folder and m.name ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
  ), p as materialized (
  select count(*) as n
    from public.app_cloud_items i join dirs on dirs.workspace_id = i.workspace_id and dirs.item_id = i.parent_id
   where i.source = 'gd' and not i.is_folder and i.name ~ '^[0-9]{1,20}\.json$' and i.size_bytes between 0 and 65536
  ), a as materialized (
  select count(*) as n, count(*) filter (where i.source = 'gd' and not i.is_folder and i.name ~ '^[0-9]{1,20}\.json$') as numeric_json from public.app_cloud_items i
  )
select 'migration recorded' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20261220010000' and name = 'cloud_pieces_trim') = 1 then '예' else '아니오' end as value
union all select 'no piece left' as item, case when p.n = 0 then '예' else '아니오' end as value from p
union all select 'row level security on' as item, case when (select c.relrowsecurity from pg_class c where c.oid = 'public.app_cloud_items'::regclass) then '예' else '아니오' end as value
union all select 'rows to keep' as item, (a.n - p.n)::text as value from a, p
union all select 'database size MB' as item, (pg_database_size(current_database()) / 1048576)::text as value
union all select 'cloud items size MB' as item, (pg_total_relation_size('public.app_cloud_items'::regclass) / 1048576)::text as value
union all select 'policy and grant hash' as item, (pg_catalog.md5(
       (select string_agg(p.polname || ':' || p.polcmd::text || ':' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ':' || p.polroles::text, ',' order by p.polname) from pg_catalog.pg_policy p where p.polrelid = 'public.app_cloud_items'::regclass)
       || (select c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_catalog.pg_class c where c.oid = 'public.app_cloud_items'::regclass)))::text as value;
