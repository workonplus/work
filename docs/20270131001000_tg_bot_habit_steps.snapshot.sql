-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(p.proconfig::text,'none')||':'||coalesce(p.proacl::text,'none')||':'||md5(p.prosrc)||':'||pg_get_functiondef(p.oid) as definition
from pg_proc p where p.oid=to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261221090000','20261226040000','20270131001000')
order by 1,2;
