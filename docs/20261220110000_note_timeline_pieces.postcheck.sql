-- SELECT only. pg_catalog·migration 기록만 읽는다(기록 줄·글 없음). 예/아니오는 모두 예, 표 권한·정책·트리거는 적용 전과 같아야 한다.
-- expect: history row = 예
-- expect: pieces column present = 예
-- expect: pieces check present = 예
-- expect: authenticated may write pieces column only = 예
-- expect: scope columns fixed = 예
-- expect: no anon public or service role privilege = 예
-- expect: timeline table grants = 기록
-- expect: timeline policies hash = 기록
-- expect: timeline triggers = 기록
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261220110000' and name='note_timeline_pieces')=1 then '예' else '아니오' end as value
union all select 'pieces column present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_note_timeline') and not attisdropped and not attnotnull and attname='pieces' and atttypid='jsonb'::regtype)=1 then '예' else '아니오' end
union all select 'pieces check present',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_note_timeline') and contype='c' and convalidated and conname='app_note_timeline_pieces_check')=1 then '예' else '아니오' end
union all select 'authenticated may write pieces column only',case when has_column_privilege('authenticated','public.app_note_timeline','pieces','insert') and has_column_privilege('authenticated','public.app_note_timeline','pieces','update') and not has_table_privilege('authenticated','public.app_note_timeline','insert') and not has_table_privilege('authenticated','public.app_note_timeline','update') then '예' else '아니오' end
union all select 'scope columns fixed',case when not has_column_privilege('authenticated','public.app_note_timeline','workspace_id','insert') and not has_column_privilege('authenticated','public.app_note_timeline','workspace_id','update') and not has_column_privilege('authenticated','public.app_note_timeline','note_id','update') then '예' else '아니오' end
union all select 'no anon public or service role privilege',case when not has_table_privilege('anon','public.app_note_timeline','select,insert,update,delete,truncate,references,trigger') and not exists(select 1 from pg_class where oid=to_regclass('public.app_note_timeline') and relacl::text ~ '(^|[{,])(anon|service_role)?=') and not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_note_timeline') and attacl::text ~ '(^|[{,])(anon|service_role)?=') then '예' else '아니오' end
union all select 'timeline table grants',(select coalesce(relacl::text,'default')||':'||relrowsecurity::text from pg_class where oid=to_regclass('public.app_note_timeline'))
union all select 'timeline policies hash',(select md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_note_timeline'))
union all select 'timeline triggers',(select coalesce(string_agg(tgname::text||':'||tgfoid::regprocedure::text||':'||tgenabled::text,',' order by tgname),'') from pg_trigger where tgrelid=to_regclass('public.app_note_timeline') and not tgisinternal);
