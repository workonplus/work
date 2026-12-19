-- SELECT only. 줄 수·조각 수·크기만 본다(숫자 내용·사진 번호는 보이지 않음).
-- expect: new migration absent = 예
-- expect: one workspace = 예
-- expect: row count = 기록(드라이브 조각에 든 사진 수와 대조)
-- expect: part count = 기록(드라이브 조각 파일 수와 대조)
-- expect: alike rows = 기록
-- expect: table MB = 기록
-- expect: database size MB = 기록
-- expect: policies and grants hash = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20261219220000') then '예' else '아니오' end as value
union all select 'one workspace', case when (select count(distinct workspace_id) from public.app_photo_looks) <= 1 then '예' else '아니오' end
union all select 'row count', (select count(*) from public.app_photo_looks)::text
union all select 'part count', (select count(distinct substring(item_key from '([0-9]+)$')::bigint / 2048) from public.app_photo_looks)::text
union all select 'alike rows', (select count(*) from public.app_photo_alikes)::text
union all select 'table MB', (pg_total_relation_size('public.app_photo_looks'::regclass) / 1048576)::text
union all select 'database size MB', (pg_database_size(current_database()) / 1048576)::text
union all select 'policies and grants hash', md5(coalesce((select string_agg(policyname || ':' || cmd || ':' || roles::text || ':' || coalesce(qual, '') || ':' || coalesce(with_check, ''), ',' order by policyname) from pg_policies where schemaname = 'public' and tablename = 'app_photo_looks'), '') || coalesce((select relacl::text from pg_class where oid = 'public.app_photo_looks'::regclass), ''));
