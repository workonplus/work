-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음).
-- 적용 전 기대: 예/아니오 항목은 모두 예. 권한 항목은 사후 확인과 비교용 기록.
-- expect: new migration absent = 예
-- expect: three functions match repository = 예
-- expect: three functions authenticated only = 예
-- expect: function grants = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270128000000') then '예' else '아니오' end as value
union all select 'three functions match repository', case when (select count(*) from (values ('public.app_mcp_google_where()', '141acea69bac7166cfdc9ea6cb9d828b'), ('public.app_mcp_day_get(date,integer)', '7243d031704b081ded21deff4557572b'), ('private.app_tg_send_preview_text(uuid)', 'ed93212dcfdcb766dbf13121ec47ea0f')) v(f, h) join pg_proc p on p.oid = to_regprocedure(v.f) where not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) = 3 then '예' else '아니오' end
union all select 'three functions authenticated only', case when (select count(*) from (values ('public.app_mcp_google_where()'), ('public.app_mcp_day_get(date,integer)'), ('private.app_tg_send_preview_text(uuid)')) v(f) join pg_proc p on p.oid = to_regprocedure(v.f) where has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 3 then '예' else '아니오' end
union all select 'function grants', (select string_agg(p.oid::regprocedure::text || ' ' || coalesce(p.proacl::text, 'default'), '; ' order by p.oid::regprocedure::text) from pg_proc p where p.oid in (to_regprocedure('public.app_mcp_google_where()'), to_regprocedure('public.app_mcp_day_get(date,integer)'), to_regprocedure('private.app_tg_send_preview_text(uuid)')));
