-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 새 표·검사·정책·권한·트리거·트리거 함수의 있음·없음과 migration 기록을 남긴다(되돌린 뒤 같은지 대조). 기존 표는 이 migration이 바꾸지 않는다.
select 'table' as kind,coalesce(to_regclass('public.app_note_prop_templates')::text,'absent') as name,'' as definition
union all select 'table acl','public.app_note_prop_templates',coalesce(relacl::text,'default') from pg_class where oid=to_regclass('public.app_note_prop_templates')
union all select 'column acl',attname::text,coalesce(attacl::text,'default') from pg_attribute where attrelid=to_regclass('public.app_note_prop_templates') and attnum>0 and not attisdropped
union all select 'constraint',conname::text,pg_get_constraintdef(oid) from pg_constraint where conrelid=to_regclass('public.app_note_prop_templates')
union all select 'policy',polname::text,polcmd::text||':'||polpermissive::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy where polrelid=to_regclass('public.app_note_prop_templates')
union all select 'trigger',tgname::text,tgtype::text from pg_trigger where tgrelid=to_regclass('public.app_note_prop_templates') and not tgisinternal
union all select 'function','private.app_note_prop_templates_guard()',p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default') from pg_proc p where p.oid=to_regprocedure('private.app_note_prop_templates_guard()')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261226120000'
order by 1,2,3;
