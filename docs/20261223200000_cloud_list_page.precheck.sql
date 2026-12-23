-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. cloud items policies·recent migrations는 기록만.
-- expect: cloud items policies = 기록
-- expect: recent migrations = 기록
select 'cloud files index recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261102160000' and name='cloud_files_index')=1 then '예' else '아니오' end as value
union all select 'new functions absent',case when not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in ('app_cloud_list_page','app_cloud_names_in')) then '예' else '아니오' end
union all select 'old list function present',case when to_regprocedure('public.app_cloud_list(text,text)') is not null then '예' else '아니오' end
union all select 'read tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_cloud_items'),to_regclass('public.app_cloud_stars'),to_regclass('public.app_documents')))=3 then '예' else '아니오' end
union all select 'authenticated reads the tables, anon does not read the list copy',case when has_table_privilege('authenticated','public.app_cloud_items','select') and has_table_privilege('authenticated','public.app_cloud_stars','select')
  and has_table_privilege('authenticated','public.app_documents','select') and not has_table_privilege('anon','public.app_cloud_items','select') and not has_table_privilege('anon','public.app_cloud_stars','select') then '예' else '아니오' end
union all select 'folder index exists',case when to_regclass('public.app_cloud_items_parent_idx') is not null then '예' else '아니오' end
union all select 'unicode collation exists',case when exists(select 1 from pg_collation where collname='unicode' and collnamespace='pg_catalog'::regnamespace) then '예' else '아니오' end
-- 함수 본문의 칸 종류는 만들 때 검사되지 않으므로(plpgsql) 여기서 종류까지 확인한다.
union all select 'columns read by the functions have expected types',case when (select count(*) from (values
  ('app_cloud_items','workspace_id','uuid'),('app_cloud_items','source','text'),('app_cloud_items','item_id','text'),('app_cloud_items','parent_id','text'),('app_cloud_items','name','text'),
  ('app_cloud_items','is_folder','boolean'),('app_cloud_items','mime','text'),('app_cloud_items','size_bytes','bigint'),('app_cloud_items','modified_at','timestamp with time zone'),
  ('app_cloud_items','hash','text'),('app_cloud_items','trashed','boolean'),('app_cloud_stars','workspace_id','uuid'),('app_cloud_stars','source','text'),('app_cloud_stars','item_id','text'),
  ('app_documents','id','uuid'),('app_documents','workspace_id','uuid'),('app_documents','file_id','text')) v(t,c,k)
  join pg_attribute a on a.attrelid=to_regclass('public.'||v.t) and a.attname=v.c and not a.attisdropped and format_type(a.atttypid,null)=v.k)=17 then '예' else '아니오' end
union all select 'cloud items policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_cloud_items'))
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261223200000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
