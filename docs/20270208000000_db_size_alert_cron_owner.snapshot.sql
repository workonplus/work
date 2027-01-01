-- SELECT only. 적용 전 저장(캡처): 바꿀 함수의 본문 해시·실행권과 migration 기록. 원문은 저장소 20270205000000과 짝 rollback에 있다.
select 'function' as kind, 'private.app_db_size_watch(integer)' as name, 'prosrc_md5=' || md5(p.prosrc) || ' secdef=' || p.prosecdef::text || ' acl=' || coalesce(p.proacl::text, 'default') as definition from pg_proc p where p.oid = to_regprocedure('private.app_db_size_watch(integer)')
union all select 'history', version, name from supabase_migrations.schema_migrations where version in ('20270205000000', '20270208000000')
order by 1, 2;
