-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음).
-- 적용 전 기대: 예/아니오 항목은 모두 예. 권한 항목은 사후 확인과 비교용 기록.
-- expect: new migration absent = 예
-- expect: diary merge migration applied = 예
-- expect: four functions match repository = 예
-- expect: four functions authenticated only = 예
-- expect: two helpers absent = 예
-- expect: function grants = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270110001000') then '예' else '아니오' end as value
union all select 'diary merge migration applied', case when (select count(*) from supabase_migrations.schema_migrations where version = '20261213020000' and name = 'day_merge_work_to_diary') = 1 then '예' else '아니오' end
union all select 'four functions match repository', case when (select count(*) from (values ('public.app_mcp_write(text,jsonb)', 'e5929f85bfd609daca72eecde6c1564a'), ('public.app_mcp_write_undo(uuid)', '656467070a958372b8feac6d236fb5e7'), ('public.app_mcp_day_list(date,date,text,integer)', '26c6dd4d2fa176a22b7f390156b763f0'), ('public.app_mcp_day_get(date,integer)', 'd2d626460961e20e53e58729d7b71883')) v(f, h) join pg_proc p on p.oid = to_regprocedure(v.f) where not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) = 4 then '예' else '아니오' end
union all select 'four functions authenticated only', case when (select count(*) from (values ('public.app_mcp_write(text,jsonb)'), ('public.app_mcp_write_undo(uuid)'), ('public.app_mcp_day_list(date,date,text,integer)'), ('public.app_mcp_day_get(date,integer)')) v(f) join pg_proc p on p.oid = to_regprocedure(v.f) where has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 4 then '예' else '아니오' end
union all select 'two helpers absent', case when to_regprocedure('private.app_mcp_w_day_lines(text)') is null and to_regprocedure('private.app_mcp_w_day_line_add(uuid,text,jsonb)') is null then '예' else '아니오' end
union all select 'function grants', (select string_agg(p.oid::regprocedure::text || ' ' || coalesce(p.proacl::text, 'default'), '; ' order by p.oid::regprocedure::text) from pg_proc p where p.oid in (to_regprocedure('public.app_mcp_write(text,jsonb)'), to_regprocedure('public.app_mcp_write_undo(uuid)'), to_regprocedure('public.app_mcp_day_list(date,date,text,integer)'), to_regprocedure('public.app_mcp_day_get(date,integer)')));
