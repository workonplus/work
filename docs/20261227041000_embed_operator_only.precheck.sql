-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록·허용 표의 줄 수만 읽는다(앱 기록 내용 없음).
-- 적용 전 기대: 아래 expect 줄이 없는 항목은 모두 예.
-- expect: recent migrations = 기록
-- expect: full_app rows = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261227041000') then '예' else '아니오' end as value
union all select 'embed read applied',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261223181000' and name='note_embed_read') then '예' else '아니오' end
union all select 'two functions: invoker, stable, authenticated only',case when (select count(*) from pg_proc where oid in (to_regprocedure('public.app_embed_read(jsonb)'),to_regprocedure('public.app_embed_pick(text,text)')) and not prosecdef and proconfig=array['search_path=""'] and provolatile='s' and has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=2 then '예' else '아니오' end
union all select 'gate not there yet',case when not exists(select 1 from pg_proc where oid in (to_regprocedure('public.app_embed_read(jsonb)'),to_regprocedure('public.app_embed_pick(text,text)')) and strpos(prosrc,'EMBED_NOT_ALLOWED')>0) then '예' else '아니오' end
union all select 'feature list function ready',case when exists(select 1 from pg_proc where oid=to_regprocedure('public.app_my_features()') and prosecdef and prorettype='text[]'::regtype and has_function_privilege('authenticated',oid,'execute')) then '예' else '아니오' end
union all select 'full_app rows',(select count(*)::text from public.app_operator_features where feature='full_app')
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
