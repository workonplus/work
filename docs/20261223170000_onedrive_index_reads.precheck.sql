-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. index table policies·recent migrations는 기록만.
-- expect: index table policies = 기록
-- expect: recent migrations = 기록
select 'photo index, menu and sort steps recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations
  where (version,name) in (('20261028010000','onedrive_photo_index'),('20261028220000','photo_menu_index'),('20261030150000','photo_sort')))=3 then '예' else '아니오' end as value
union all select 'read functions absent',case when not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in
  ('app_onedrive_visible_folders','app_onedrive_months','app_onedrive_month_rows','app_onedrive_recent','app_onedrive_folder_counts')) then '예' else '아니오' end
union all select 'index tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_onedrive_folders'),to_regclass('public.app_onedrive_photos')))=2 then '예' else '아니오' end
union all select 'service_role reads both tables',case when has_table_privilege('service_role','public.app_onedrive_folders','select') and has_table_privilege('service_role','public.app_onedrive_photos','select') then '예' else '아니오' end
union all select 'indexes used by the functions exist',case when to_regclass('public.app_onedrive_photos_recent_idx') is not null and to_regclass('public.app_onedrive_photos_day_idx') is not null
  and to_regclass('public.app_onedrive_photos_parent_idx') is not null and to_regclass('public.app_onedrive_folders_parent_idx') is not null then '예' else '아니오' end
-- 함수 본문의 칸 종류는 만들 때 검사되지 않으므로(plpgsql) 여기서 종류까지 확인한다.
union all select 'columns read by the functions have expected types',case when (select count(*) from (values
  ('app_onedrive_folders','workspace_id','uuid'),('app_onedrive_folders','item_id','text'),('app_onedrive_folders','parent_id','text'),('app_onedrive_folders','enabled','boolean'),('app_onedrive_folders','role','text'),
  ('app_onedrive_photos','workspace_id','uuid'),('app_onedrive_photos','item_id','text'),('app_onedrive_photos','parent_id','text'),('app_onedrive_photos','name','text'),
  ('app_onedrive_photos','taken_at','timestamp with time zone'),('app_onedrive_photos','approx','boolean'),('app_onedrive_photos','taken_day','date'),('app_onedrive_photos','trashed_at','timestamp with time zone'),
  ('app_onedrive_photos','lat','double precision'),('app_onedrive_photos','lon','double precision'),('app_onedrive_photos','kind','text'),('app_onedrive_photos','mime','text'),
  ('app_onedrive_photos','width','integer'),('app_onedrive_photos','height','integer'),('app_onedrive_photos','duration_ms','bigint'),('app_onedrive_photos','screenshot','boolean'),
  ('app_onedrive_photos','size_bytes','bigint'),('app_onedrive_photos','uploaded_at','timestamp with time zone')) v(t,c,k)
  join pg_attribute a on a.attrelid=to_regclass('public.'||v.t) and a.attname=v.c and not a.attisdropped and format_type(a.atttypid,null)=v.k)=23 then '예' else '아니오' end
union all select 'index table policies',(select count(*)::text from pg_policy where polrelid in (to_regclass('public.app_onedrive_folders'),to_regclass('public.app_onedrive_photos')))
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261223170000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
