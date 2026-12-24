-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. library table policies·recent migrations는 기록만.
-- expect: library table policies = 기록
-- expect: recent migrations = 기록
select 'previous files, moved time and mirror todo steps recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations
  where (version,name) in (('20261024030000','library_replace_file'),('20261126150000','library_item_moved_at'),('20261225010000','library_mirror_todo')))=3 then '예' else '아니오' end as value
union all select 'ask functions absent',case when not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in ('app_library_auto_known','app_library_auto_spots')) then '예' else '아니오' end
union all select 'owner check present',case when to_regprocedure('private.app_is_workspace_owner(uuid)') is not null and has_function_privilege('authenticated',to_regprocedure('private.app_is_workspace_owner(uuid)'),'execute') then '예' else '아니오' end
union all select 'tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_documents'),to_regclass('public.app_notes'),to_regclass('public.app_library_folder_items')))=3 then '예' else '아니오' end
-- 함수 본문의 칸 종류는 만들 때 검사되지 않으므로(plpgsql) 여기서 종류까지 확인한다. 읽는 역할마다 읽기 권한이 있어야 한다.
union all select 'columns read with the signed-in user have expected types and are readable',case when (select count(*) from (values
  ('app_documents','id','uuid'),('app_documents','workspace_id','uuid'),('app_documents','file_id','text'),
  ('app_library_folder_items','document_id','uuid'),('app_library_folder_items','folder_id','uuid'),('app_library_folder_items','workspace_id','uuid'),('app_library_folder_items','moved_at','timestamp with time zone')) v(t,c,k)
  join pg_attribute a on a.attrelid=to_regclass('public.'||v.t) and a.attname=v.c and not a.attisdropped and format_type(a.atttypid,null)=v.k and has_column_privilege('authenticated',a.attrelid,a.attnum,'select'))=7 then '예' else '아니오' end
union all select 'columns read with the service role have expected types and are readable',case when (select count(*) from (values
  ('app_documents','workspace_id','uuid'),('app_documents','file_id','text'),('app_documents','previous_files','jsonb'),
  ('app_notes','workspace_id','uuid'),('app_notes','attachments','jsonb')) v(t,c,k)
  join pg_attribute a on a.attrelid=to_regclass('public.'||v.t) and a.attname=v.c and not a.attisdropped and format_type(a.atttypid,null)=v.k and has_column_privilege('service_role',a.attrelid,a.attnum,'select'))=5 then '예' else '아니오' end
union all select 'one folder link per document',case when exists(select 1 from pg_index where indrelid=to_regclass('public.app_library_folder_items') and indisunique and indpred is null and indnkeyatts=1
  and indkey[0]=(select attnum from pg_attribute where attrelid=to_regclass('public.app_library_folder_items') and attname='document_id')) then '예' else '아니오' end
union all select 'library table policies',(select count(*)::text from pg_policy where polrelid in (to_regclass('public.app_documents'),to_regclass('public.app_notes'),to_regclass('public.app_library_folder_items')))
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261227020000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
