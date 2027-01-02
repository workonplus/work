-- SELECT only. 적용 전 확인. pg_catalog·migration 기록만 읽는다(사진·위치 줄 없음).
-- expect: new migration absent = 예
-- expect: photo user places applied = 예
-- expect: owner and feature gate present = 예
-- expect: places table closed to writes = 예
-- expect: only the two argument to-do and it matches repository = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270220000000') then '예' else '아니오' end as value
union all select 'photo user places applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20270218000000' and name='photo_user_places')=1 then '예' else '아니오' end
union all select 'owner and feature gate present',case when exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.app_photo_place_workspace()') and p.prosecdef and p.prosrc ~ 'full_app' and not has_function_privilege('authenticated',p.oid,'execute')) then '예' else '아니오' end
union all select 'places table closed to writes',case when (select count(*) from pg_class c where c.oid=to_regclass('public.app_photo_user_places') and c.relrowsecurity and not has_table_privilege('authenticated',c.oid,'insert,update,delete,truncate,references,trigger') and not has_table_privilege('anon',c.oid,'select') and not has_table_privilege('service_role',c.oid,'select'))=1 then '예' else '아니오' end
union all select 'only the two argument to-do and it matches repository',case when (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname like 'app\_photo\_user\_places\_todo%')=1 and (select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_user_places_todo(uuid,integer)') and p.prosecdef and p.provolatile='v' and p.proconfig=array['search_path=""'] and md5(p.prosrc)='31d588f27fc350eaaeefad93a170f3b3' and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee=0))=1 then '예' else '아니오' end;
