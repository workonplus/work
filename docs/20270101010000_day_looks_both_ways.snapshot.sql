-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 함수 본문 해시: 적용 전·되돌린 뒤 e9cc19e1161d70ad8fcbbf83ab8a18b6, 적용 뒤 ae30cb7fb76265c0c8de199058aabe6e.
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(p.proconfig::text,'none')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p where p.oid=to_regprocedure('public.app_day_looks(date,date,boolean)')
union all select 'trigger',t.tgname,md5(pg_get_triggerdef(t.oid)) from pg_trigger t where t.tgrelid=to_regclass('public.app_photo_alikes') and not t.tgisinternal
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261229120000','20270101010000','20270101011000')
order by 1,2,3;
