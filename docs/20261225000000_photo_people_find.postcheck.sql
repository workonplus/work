-- SELECT only. pg_catalog·migration 기록만 읽는다(얼굴·이름 줄 없음). 적용 뒤 모두 예.
-- expect: history row = 예
-- expect: both functions read only, invoker and signed-in only = 예
-- expect: functions never name the vector column = 예
-- expect: photo find untouched = 예
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261225000000' and name='photo_people_find')=1 then '예' else '아니오' end as value
union all select 'both functions read only, invoker and signed-in only',case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_photo_people_find(jsonb,text[],date,date,integer)'),to_regprocedure('public.app_photo_people_with(uuid)')) and not p.prosecdef and p.provolatile='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute'))=2 then '예' else '아니오' end
union all select 'functions never name the vector column',case when (select count(*) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('app_photo_people_find','app_photo_people_with') and p.prosrc !~ 'embedding')=2 then '예' else '아니오' end
union all select 'photo find untouched',case when (select count(*) from pg_proc p where p.oid=to_regprocedure('public.app_photo_find(text[],date,date,integer)') and p.prosrc !~ 'app_photo_faces')=1 then '예' else '아니오' end;
