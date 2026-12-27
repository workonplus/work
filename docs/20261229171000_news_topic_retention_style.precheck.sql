-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수·해시 없음).
-- 적용 전 기대: 예/아니오 항목 모두 예. 크기(MB)는 값만 남긴다(용량 추정용, 판정 안 함).
-- expect: new migration absent = 예
-- expect: topic retention migration applied = 예
-- expect: news prune is the file text version = 예
-- expect: news prune definer, empty search_path, service_role only = 예
-- expect: news articles source key column = 예
-- expect: news articles size MB = 기록
-- expect: database size MB = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229171000') then '예' else '아니오' end as value
union all select 'topic retention migration applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261208230000' and name='news_topic_retention_more')=1 then '예' else '아니오' end
union all select 'news prune is the file text version',case when exists(select 1 from pg_proc where oid=to_regprocedure('public.app_news_prune(timestamptz,integer)')
  and prosecdef and proconfig=array['search_path=""'] and md5(prosrc)='af9fd0a90c73308849599084e986a09a') then '예' else '아니오' end
union all select 'news prune definer, empty search_path, service_role only',case when exists(select 1 from pg_proc where oid=to_regprocedure('public.app_news_prune(timestamptz,integer)')
  and prosecdef and proconfig=array['search_path=""'] and proacl is not null and proacl::text !~ '(^|[{,])=' and has_function_privilege('service_role',to_regprocedure('public.app_news_prune(timestamptz,integer)'),'execute') and not has_function_privilege('authenticated',to_regprocedure('public.app_news_prune(timestamptz,integer)'),'execute') and not has_function_privilege('anon',to_regprocedure('public.app_news_prune(timestamptz,integer)'),'execute')) then '예' else '아니오' end
union all select 'news articles source key column',case when exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_news_articles') and attname='source_key' and not attisdropped) then '예' else '아니오' end
union all select 'news articles size MB',(select round(pg_total_relation_size('public.app_news_articles')/1048576.0,1)::text)
union all select 'database size MB',(select round(pg_database_size(current_database())/1048576.0)::text);
