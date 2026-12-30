-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows, no auth rows).
-- 되돌아올 주소 검사(app_mcp_clients_redirect_check)의 앞 판도 여기에 해시로 남는다 — 되돌린 뒤 이 값과 같아야 한다.
-- 연결 표의 칸·검사·권한·정책·트리거, AI 연결 함수(app_mcp_*)의 본문·권한 값과 앞 단계·이번 기록을 남긴다(되돌린 뒤 같은지 대조). 줄 수·상태는 precheck·postcheck가 본다.
select 'column' as kind,a.attname::text as name,format_type(a.atttypid,a.atttypmod)||':'||coalesce(a.attacl::text,'none') as definition
  from pg_attribute a where a.attrelid=to_regclass('public.app_mcp_clients') and a.attnum>0 and not a.attisdropped
union all select 'constraint',c.conname::text,md5(pg_get_constraintdef(c.oid)) from pg_constraint c where c.conrelid=to_regclass('public.app_mcp_clients')
union all select 'table',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_mcp_clients')
union all select 'policy',p.polname::text,md5(p.polcmd::text||':'||p.polroles::text||':'||coalesce(pg_get_expr(p.polqual,p.polrelid),'')||':'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'')) from pg_policy p where p.polrelid=to_regclass('public.app_mcp_clients')
union all select 'trigger',t.tgname::text,md5(pg_get_triggerdef(t.oid)) from pg_trigger t where t.tgrelid=to_regclass('public.app_mcp_clients') and not t.tgisinternal
union all select 'function',p.oid::regprocedure::text,md5(p.prosrc)||':'||p.prosecdef::text||':'||coalesce(p.proconfig::text,'none')||':'||coalesce(p.proacl::text,'none') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and left(p.proname::text,8)='app_mcp_'
union all select 'history',version,name from supabase_migrations.schema_migrations where version in('20261217180000','20261228100000','20270116000000','20270117000000','20270118000000','20270129000000')
order by 1,2;
