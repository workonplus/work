-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음). 적용 뒤 예/아니오는 모두 예. 적용 순간에는 한 줄도 지우지 않는다.
-- expect: history row = 예
-- expect: prune definer, empty search_path, service_role only = 예
-- expect: prune has topic 35 day rule = 예
-- expect: prune is the file text version = 예
-- expect: news articles size MB = 기록
-- expect: database size MB = 기록
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261229171000' and name='news_topic_retention_style')=1 then '예' else '아니오' end as value
union all select 'prune definer, empty search_path, service_role only',case when exists(select 1 from pg_proc where oid=to_regprocedure('public.app_news_prune(timestamptz,integer)')
  and prosecdef and proconfig=array['search_path=""'] and proacl is not null and proacl::text !~ '(^|[{,])=' and has_function_privilege('service_role',to_regprocedure('public.app_news_prune(timestamptz,integer)'),'execute') and not has_function_privilege('authenticated',to_regprocedure('public.app_news_prune(timestamptz,integer)'),'execute') and not has_function_privilege('anon',to_regprocedure('public.app_news_prune(timestamptz,integer)'),'execute')) then '예' else '아니오' end
union all select 'prune has topic 35 day rule',case when exists(select 1 from pg_proc where oid=to_regprocedure('public.app_news_prune(timestamptz,integer)')
  and prosrc like '%v_cut_topic%' and prosrc like '%interval ''35 days''%' and prosrc like '%interval ''72 hours''%') then '예' else '아니오' end
union all select 'prune is the file text version',case when exists(select 1 from pg_proc where oid=to_regprocedure('public.app_news_prune(timestamptz,integer)') and md5(prosrc)='d9c1af2cef061a9d66598ab9d380a5ce') then '예' else '아니오' end
union all select 'news articles size MB',(select round(pg_total_relation_size('public.app_news_articles')/1048576.0,1)::text)
union all select 'database size MB',(select round(pg_database_size(current_database())/1048576.0)::text);
