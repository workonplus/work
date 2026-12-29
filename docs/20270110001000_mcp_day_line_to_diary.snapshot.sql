-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 바꾸는 함수 넷과 더하는 도우미 둘의 보안·설정·권한·정의 해시, migration 기록을 남긴다(되돌린 뒤 같은지 대조).
select 'function' as kind, p.oid::regprocedure::text as name, p.prosecdef::text || ':' || coalesce(array_to_string(p.proconfig, ','), '') || ':' || coalesce(p.proacl::text, 'default') || ':' || md5(p.prosrc) as definition
  from pg_proc p where p.oid in (to_regprocedure('public.app_mcp_write(text,jsonb)'), to_regprocedure('public.app_mcp_write_undo(uuid)'), to_regprocedure('public.app_mcp_day_list(date,date,text,integer)'), to_regprocedure('public.app_mcp_day_get(date,integer)'), to_regprocedure('private.app_mcp_w_day_lines(text)'), to_regprocedure('private.app_mcp_w_day_line_add(uuid,text,jsonb)'))
union all select 'history', version, name from supabase_migrations.schema_migrations where version in ('20261213020000', '20261214150000', '20270110001000')
order by 1, 2, 3;
