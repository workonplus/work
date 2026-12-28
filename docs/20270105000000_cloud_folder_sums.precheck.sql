-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음. 줄 수는 통계 어림값).
-- 적용 전 기대: 모두 예. cloud items policies·recent migrations는 기록만.
-- 줄 수 어림값이 200,000을 넘으면 migration이 스스로 멈춘다(늘어나는 크기가 20MB에 가까워진다).
-- 줄 수 어림값(reltuples)은 숫자로 보이지 않는다: 색인 만들기가 취소되어도 이 값은 새로 적혀, 시험 적용 앞뒤 견주기(값이 그대로인지)가 멈추기 때문이다.
-- expect: cloud items policies = 기록
-- expect: recent migrations = 기록
select 'cloud list fast recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270102000000' and name='cloud_list_fast')=1 then '예' else '아니오' end as value
union all select 'list page function is the recorded body',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_cloud_list_page(text,text,text,boolean,integer,integer,text,text)')
  and not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and md5(prosrc)='d2ea02c5befbba81a60cf877b97e294e')=1 then '예' else '아니오' end
union all select 'plain function is the recorded body',case when (select md5(prosrc) from pg_proc where oid=to_regprocedure('public.app_cloud_list_page_plain(text,text,text,boolean,integer,integer,text,text)'))='7f17e0947dcdcff85e0fbbb4e75babe7' then '예' else '아니오' end
union all select 'four stored columns present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_cloud_items') and attgenerated='s' and not attisdropped
  and (attname,format_type(atttypid,null)) in (('list_mark','bigint'),('list_at','bigint'),('list_grp','smallint'),('list_key','text')))=4 then '예' else '아니오' end
union all select 'new table absent',case when to_regclass('public.app_cloud_folder_sums') is null then '예' else '아니오' end
union all select 'new indexes absent',case when to_regclass('public.app_cloud_items_in_idx') is null and to_regclass('public.app_documents_live_file_idx') is null then '예' else '아니오' end
union all select 'new functions absent',case when not exists(select 1 from pg_proc where pronamespace='private'::regnamespace and proname in ('app_cloud_folder_sums_keep','app_cloud_folder_sums_check')) then '예' else '아니오' end
union all select 'owner workspaces helper present',case when to_regprocedure('private.app_my_owner_workspaces()') is not null and has_function_privilege('authenticated','private.app_my_owner_workspaces()','execute') then '예' else '아니오' end
union all select 'read tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_cloud_items'),to_regclass('public.app_cloud_stars'),to_regclass('public.app_documents')))=3 then '예' else '아니오' end
union all select 'documents trash column present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_documents') and attname='deleted_at' and not attisdropped)=1 then '예' else '아니오' end
union all select 'cloud items policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_cloud_items'))
union all select 'estimated rows within 200000',case when (select reltuples from pg_class where oid=to_regclass('public.app_cloud_items'))<=200000 then '예' else '아니오' end
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270105000000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
