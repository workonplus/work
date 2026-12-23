-- SELECT only. pg_catalog·migration 기록만 읽는다(얼굴·이름 줄 없음). 적용 뒤 모두 예.
-- expect: history row = 예
-- expect: list function read only, invoker and signed-in only = 예
-- expect: list function never names the vector column = 예
-- expect: cover link empties instead of delete = 예
-- expect: no anon or service_role on people = 예
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261224230000' and name='photo_people_list')=1 then '예' else '아니오' end as value
union all select 'list function read only, invoker and signed-in only',case when (select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_people_list()') and not p.prosecdef and p.provolatile='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute'))=1 then '예' else '아니오' end
union all select 'list function never names the vector column',case when (select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_people_list()') and p.prosrc !~ 'embedding')=1 then '예' else '아니오' end
union all select 'cover link empties instead of delete',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_photo_people') and conname='app_photo_people_cover_fkey' and confdeltype='n' and cardinality(confdelsetcols)=1 and convalidated)=1 then '예' else '아니오' end
union all select 'no anon or service_role on people',case when not has_any_column_privilege('anon','public.app_photo_people','select,insert,update') and not has_any_column_privilege('service_role','public.app_photo_people','select,insert,update') then '예' else '아니오' end;
