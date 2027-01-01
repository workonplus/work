-- SELECT only. 적용 전에 저장. 바꾸는 함수의 정의 해시·설정·권한과 기록을 남긴다(되돌린 뒤 같은지 대조). 앱 표 행은 읽지 않는다.
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p where p.oid=to_regprocedure('public.app_trash_list(text)')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261218100000','20270214000000')
order by 1,2,3;
