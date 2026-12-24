-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수·이름·본문 없음).
-- 적용 전 기대: 예/아니오 항목은 모두 예. 권한 항목은 사후 확인과 비교용으로 값만 남긴다(기록).
-- expect: new migration absent = 예
-- expect: bot db migration applied = 예
-- expect: tool function is the placeholder = 예
-- expect: tool function invoker authenticated only = 예
-- expect: body function absent = 예
-- expect: tool name accepted by gate list = 예
-- expect: write log accepts tool and kind = 예
-- expect: link save function present = 예
-- expect: tool function grants = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261226050000') then '예' else '아니오' end as value
union all select 'bot db migration applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261226000000')=1 then '예' else '아니오' end
union all select 'tool function is the placeholder',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_w_tgb_report_add(jsonb)') and prosrc like '%NOT_READY%' and prosrc not like '%app_mcp_w_report_body%')=1 then '예' else '아니오' end
union all select 'tool function invoker authenticated only',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_w_tgb_report_add(jsonb)') and not prosecdef and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=1 then '예' else '아니오' end
union all select 'body function absent',case when to_regprocedure('private.app_mcp_w_report_body(uuid,text,jsonb)') is null then '예' else '아니오' end
union all select 'tool name accepted by gate list',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_write_ext_tools()') and prosrc like '%''tgb_report_add''%')=1 then '예' else '아니오' end
union all select 'write log accepts tool and kind',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_mcp_write_log') and contype='c' and ((conname='app_mcp_write_log_tool_check' and pg_get_constraintdef(oid) like '%''tgb_report_add''%') or (conname='app_mcp_write_log_kind_check' and pg_get_constraintdef(oid) like '%''report''%')))=2 then '예' else '아니오' end
union all select 'link save function present',case when to_regprocedure('public.app_meeting_set_links(uuid,timestamptz,jsonb)') is not null then '예' else '아니오' end
union all select 'tool function grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_mcp_w_tgb_report_add(jsonb)'));
