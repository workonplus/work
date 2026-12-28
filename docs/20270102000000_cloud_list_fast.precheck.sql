-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음. 줄 수는 통계 어림값).
-- 적용 전 기대: 모두 예. cloud items policies·estimated rows·table size MB·recent migrations는 기록만.
-- estimated rows가 110,000을 넘으면 migration이 스스로 멈춘다(늘어나는 크기가 20MB를 넘는다). 그때는 커맨드센터가 다시 정한다.
-- expect: cloud items policies = 기록
-- expect: estimated rows = 기록
-- expect: table size MB = 기록
-- expect: recent migrations = 기록
select 'cloud list page recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261223200000' and name='cloud_list_page')=1 then '예' else '아니오' end as value
union all select 'list page function is the recorded body',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_cloud_list_page(text,text,text,boolean,integer,integer,text,text)')
  and not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and md5(prosrc)='7f17e0947dcdcff85e0fbbb4e75babe7')=1 then '예' else '아니오' end
union all select 'new functions absent',case when not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in ('app_cloud_list_page_plain','app_cloud_name_key')) then '예' else '아니오' end
union all select 'new columns absent',case when not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_cloud_items') and attname in ('list_mark','list_at','list_grp','list_key')) then '예' else '아니오' end
union all select 'new index absent',case when to_regclass('public.app_cloud_items_list_idx') is null then '예' else '아니오' end
union all select 'owner workspaces helper present',case when to_regprocedure('private.app_my_owner_workspaces()') is not null and has_function_privilege('authenticated','private.app_my_owner_workspaces()','execute') then '예' else '아니오' end
union all select 'unicode collation exists',case when exists(select 1 from pg_collation where collname='unicode' and collnamespace='pg_catalog'::regnamespace) then '예' else '아니오' end
union all select 'read tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_cloud_items'),to_regclass('public.app_cloud_stars'),to_regclass('public.app_documents')))=3 then '예' else '아니오' end
union all select 'list copy read only for authenticated and closed to anon',case when has_table_privilege('authenticated','public.app_cloud_items','select') and not has_table_privilege('authenticated','public.app_cloud_items','insert')
  and not has_table_privilege('authenticated','public.app_cloud_items','update') and not has_table_privilege('authenticated','public.app_cloud_items','delete') and not has_table_privilege('anon','public.app_cloud_items','select') then '예' else '아니오' end
union all select 'server role writes the list copy',case when has_table_privilege('service_role','public.app_cloud_items','insert') and has_table_privilege('service_role','public.app_cloud_items','update') then '예' else '아니오' end
-- 함수 본문의 칸 종류는 만들 때 검사되지 않으므로(plpgsql) 여기서 종류까지 확인한다.
union all select 'columns read by the functions have expected types',case when (select count(*) from (values
  ('app_cloud_items','workspace_id','uuid'),('app_cloud_items','source','text'),('app_cloud_items','item_id','text'),('app_cloud_items','parent_id','text'),('app_cloud_items','name','text'),
  ('app_cloud_items','is_folder','boolean'),('app_cloud_items','mime','text'),('app_cloud_items','size_bytes','bigint'),('app_cloud_items','modified_at','timestamp with time zone'),
  ('app_cloud_items','hash','text'),('app_cloud_items','trashed','boolean'),('app_cloud_stars','workspace_id','uuid'),('app_cloud_stars','source','text'),('app_cloud_stars','item_id','text'),
  ('app_documents','id','uuid'),('app_documents','workspace_id','uuid'),('app_documents','file_id','text')) v(t,c,k)
  join pg_attribute a on a.attrelid=to_regclass('public.'||v.t) and a.attname=v.c and not a.attisdropped and format_type(a.atttypid,null)=v.k)=17 then '예' else '아니오' end
union all select 'cloud items policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_cloud_items'))
union all select 'estimated rows',(select greatest(reltuples,0)::bigint::text from pg_class where oid=to_regclass('public.app_cloud_items'))
union all select 'table size MB',(pg_total_relation_size(to_regclass('public.app_cloud_items'))/1048576)::text
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270102000000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
