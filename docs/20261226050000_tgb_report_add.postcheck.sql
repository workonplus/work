-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음). 적용 뒤 예/아니오는 모두 예, 도구 함수 권한 값은 적용 전과 같아야 한다.
-- expect: history row = 예
-- expect: tool function is new text = 예
-- expect: body function is repository text = 예
-- expect: tool function invoker authenticated only = 예
-- expect: body function invoker authenticated only = 예
-- expect: tool function grants = 기록
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261226050000' and name='tgb_report_add')=1 then '예' else '아니오' end as value
union all select 'tool function is new text',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_w_tgb_report_add(jsonb)') and md5(prosrc)='fe59f9de3917c58008c5121144536c3a')=1 then '예' else '아니오' end
union all select 'body function is repository text',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_w_report_body(uuid,text,jsonb)') and md5(prosrc)='7f3677c37cd09a532fe4dd116c9c323f')=1 then '예' else '아니오' end
union all select 'tool function invoker authenticated only',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_w_tgb_report_add(jsonb)') and not prosecdef and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=1 then '예' else '아니오' end
union all select 'body function invoker authenticated only',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_w_report_body(uuid,text,jsonb)') and not prosecdef and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=1 then '예' else '아니오' end
union all select 'tool function grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_mcp_w_tgb_report_add(jsonb)'));
