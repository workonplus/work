-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(기록 줄·글 없음).
-- expect: new migration absent = 예
-- expect: note timeline migration applied = 예
-- expect: timeline table present with rls = 예
-- expect: pieces column absent = 예
-- expect: pieces check absent = 예
-- expect: timeline table grants = 기록
-- expect: timeline policies hash = 기록
-- expect: timeline triggers = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261220110000') then '예' else '아니오' end as value
union all select 'note timeline migration applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261217030000' and name='note_timeline')=1 then '예' else '아니오' end
union all select 'timeline table present with rls',case when to_regclass('public.app_note_timeline') is not null and (select relrowsecurity from pg_class where oid=to_regclass('public.app_note_timeline')) then '예' else '아니오' end
union all select 'pieces column absent',case when not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_note_timeline') and not attisdropped and attname='pieces') then '예' else '아니오' end
union all select 'pieces check absent',case when not exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_note_timeline') and conname='app_note_timeline_pieces_check') then '예' else '아니오' end
union all select 'timeline table grants',(select coalesce(relacl::text,'default')||':'||relrowsecurity::text from pg_class where oid=to_regclass('public.app_note_timeline'))
union all select 'timeline policies hash',(select md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_note_timeline'))
union all select 'timeline triggers',(select coalesce(string_agg(tgname::text||':'||tgfoid::regprocedure::text||':'||tgenabled::text,',' order by tgname),'') from pg_trigger where tgrelid=to_regclass('public.app_note_timeline') and not tgisinternal);
