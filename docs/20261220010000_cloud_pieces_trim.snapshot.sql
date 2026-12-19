-- SELECT only. 적용 전 저장: 출처·폴더·휴지통별 줄 수와 migration 기록만(파일 이름·작업공간 번호 없음).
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
select 'items' as kind, i.source || case when i.is_folder then ' folder' else ' file' end || case when i.trashed then ' trashed' else '' end as name, count(*)::text as value
 from public.app_cloud_items i group by 1, 2
union all select 'pieces', 'to delete', p.n::text from p
union all select 'history', version, name from supabase_migrations.schema_migrations where version = '20261220010000'
order by 1, 2;
