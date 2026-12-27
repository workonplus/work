-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. meetings policies hash·meetings grants hash·recent migrations는 기록만(사후 확인에서 앞 둘은 같은 값이어야 한다).
-- expect: meetings policies hash = 기록
-- expect: meetings grants hash = 기록
-- expect: recent migrations = 기록
select 'meetings table with RLS on' as item,case when (select count(*) from pg_class where relkind='r' and relrowsecurity and oid=to_regclass('public.app_meetings'))=1 then '예' else '아니오' end as value
union all select 'authenticated reads meetings',case when has_table_privilege('authenticated',to_regclass('public.app_meetings'),'select') then '예' else '아니오' end
union all select 'meetings closed to anon',case when not has_table_privilege('anon',to_regclass('public.app_meetings'),'select') then '예' else '아니오' end
union all select 'result text column is text',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_meetings') and attname='transcript_text' and atttypid='text'::regtype and not attisdropped)=1 then '예' else '아니오' end
union all select 'no head column yet',case when not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_meetings') and attname='app_meetings_transcript_head') then '예' else '아니오' end
union all select 'head function absent',case when not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname='app_meetings_transcript_head') then '예' else '아니오' end
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261227010000') then '예' else '아니오' end
union all select 'meetings policies hash',md5(coalesce(string_agg(p.polname||':'||p.polcmd::text||':'||p.polpermissive::text||':'||p.polroles::text||':'||coalesce(pg_get_expr(p.polqual,p.polrelid),'')||':'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),''),'|' order by p.polname),''))
  from pg_policy p where p.polrelid=to_regclass('public.app_meetings')
union all select 'meetings grants hash',md5(string_agg(relname||':'||relrowsecurity::text||':'||coalesce(relacl::text,'default'),'|' order by relname)) from pg_class where oid=to_regclass('public.app_meetings')
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
