-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음). 적용 뒤 예/아니오는 모두 예, 권한 값은 적용 전과 같아야 한다.
-- expect: history row = 예
-- expect: three functions are new text = 예
-- expect: three functions authenticated only = 예
-- expect: function grants = 기록
select 'history row' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20270128000000' and name = 'brand_name_words') = 1 then '예' else '아니오' end as value
union all select 'three functions are new text', case when (select count(*) from (values ('public.app_mcp_google_where()', 'e2057b399daceb503078ade0e1b06b09'), ('public.app_mcp_day_get(date,integer)', 'b6bea6714ae3de5546533cdb0a159798'), ('private.app_tg_send_preview_text(uuid)', '8a913d36aad1e78221677a94a913d2a7')) v(f, h) join pg_proc p on p.oid = to_regprocedure(v.f) where not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) = 3 then '예' else '아니오' end
union all select 'three functions authenticated only', case when (select count(*) from (values ('public.app_mcp_google_where()'), ('public.app_mcp_day_get(date,integer)'), ('private.app_tg_send_preview_text(uuid)')) v(f) join pg_proc p on p.oid = to_regprocedure(v.f) where has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 3 then '예' else '아니오' end
union all select 'function grants', (select string_agg(p.oid::regprocedure::text || ' ' || coalesce(p.proacl::text, 'default'), '; ' order by p.oid::regprocedure::text) from pg_proc p where p.oid in (to_regprocedure('public.app_mcp_google_where()'), to_regprocedure('public.app_mcp_day_get(date,integer)'), to_regprocedure('private.app_tg_send_preview_text(uuid)')));
