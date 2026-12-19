-- SELECT only. 적용 전 확인. 개수만 센다(파일 이름·내용은 내보이지 않음).
-- ★ Edge cloud-files 배포 10분 뒤에 돌린다 ★ 'numeric json kept'가 수만 개면 수집 폴더 모양이 다른 것이니 멈추고 알린다.
-- expect: new migration absent = 예
-- expect: row level security on = 예
-- expect: piece count in range = 예
-- expect: one workspace = 예
-- expect: no piece written in 10 minutes = 예
-- expect: no starred piece = 예
-- expect: no library piece = 예
-- expect: no open transfer piece = 예
-- expect: pieces to delete = 기록
-- expect: numeric json kept = 기록
-- expect: rows to keep = 기록
-- expect: database size MB = 기록
-- expect: cloud items size MB = 기록
-- expect: policy and grant hash = 기록
-- expect: read only transaction = 기록
with dirs as materialized (
    select m.workspace_id, m.item_id from public.app_cloud_items m
    join public.app_cloud_items h on h.workspace_id = m.workspace_id and h.source = 'gd' and h.item_id = m.parent_id and h.is_folder and h.name = 'messages'
    where m.source = 'gd' and m.is_folder and m.name ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
  ), p as materialized (
  select count(*) as n, count(distinct i.workspace_id) as spaces, count(*) filter (where i.seen_at > now() - interval '10 minutes') as recent,
         count(*) filter (where exists (select 1 from public.app_cloud_stars s where s.workspace_id = i.workspace_id and s.source = 'gd' and s.item_id = i.item_id)) as starred,
         count(*) filter (where exists (select 1 from public.app_documents d where d.workspace_id = i.workspace_id and d.file_id = i.item_id)) as docs,
         count(*) filter (where exists (select 1 from public.app_cloud_jobs j where j.workspace_id = i.workspace_id and j.src_source = 'gd' and j.src_id = i.item_id and j.status in ('queued', 'running', 'paused'))) as jobs
    from public.app_cloud_items i join dirs on dirs.workspace_id = i.workspace_id and dirs.item_id = i.parent_id
   where i.source = 'gd' and not i.is_folder and i.name ~ '^[0-9]{1,20}\.json$' and i.size_bytes between 0 and 65536
  ), a as materialized (
  select count(*) as n, count(*) filter (where i.source = 'gd' and not i.is_folder and i.name ~ '^[0-9]{1,20}\.json$') as numeric_json from public.app_cloud_items i
  )
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20261220010000') then '예' else '아니오' end as value
union all select 'row level security on' as item, case when (select c.relrowsecurity from pg_class c where c.oid = 'public.app_cloud_items'::regclass) then '예' else '아니오' end as value
union all select 'piece count in range' as item, case when p.n between 1 and 400000 then '예' else '아니오' end as value from p
union all select 'one workspace' as item, case when p.spaces = 1 then '예' else '아니오' end as value from p
union all select 'no piece written in 10 minutes' as item, case when p.recent = 0 then '예' else '아니오' end as value from p
union all select 'no starred piece' as item, case when p.starred = 0 then '예' else '아니오' end as value from p
union all select 'no library piece' as item, case when p.docs = 0 then '예' else '아니오' end as value from p
union all select 'no open transfer piece' as item, case when p.jobs = 0 then '예' else '아니오' end as value from p
union all select 'pieces to delete' as item, (p.n)::text as value from p
union all select 'numeric json kept' as item, (a.numeric_json - p.n)::text as value from a, p
union all select 'rows to keep' as item, (a.n - p.n)::text as value from a, p
union all select 'database size MB' as item, (pg_database_size(current_database()) / 1048576)::text as value
union all select 'cloud items size MB' as item, (pg_total_relation_size('public.app_cloud_items'::regclass) / 1048576)::text as value
union all select 'policy and grant hash' as item, (pg_catalog.md5(
       (select string_agg(p.polname || ':' || p.polcmd::text || ':' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ':' || p.polroles::text, ',' order by p.polname) from pg_catalog.pg_policy p where p.polrelid = 'public.app_cloud_items'::regclass)
       || (select c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_catalog.pg_class c where c.oid = 'public.app_cloud_items'::regclass)))::text as value
union all select 'read only transaction' as item, (current_setting('transaction_read_only'))::text as value;
