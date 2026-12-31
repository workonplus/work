-- SELECT only. Run before dry-run/apply. pg_catalog와 migration 기록만 읽는다(행 값 없음).
-- expect: mark check definition = 기록
-- expect: highlights policy hash = 기록
-- expect: highlights table grants = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270206000000') then '예' else '아니오' end as value
union all select 'eight colors recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261208170000' and name='news_highlights_eight_colors') then '예' else '아니오' end
union all select 'note share marks recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20270204000000' and name='note_share_marks') then '예' else '아니오' end
union all select 'style column absent',case when not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_news_highlights') and attname='mark_style' and not attisdropped) then '예' else '아니오' end
union all select 'one owner policy, RLS on',case when (select count(*) from pg_policy where polrelid=to_regclass('public.app_news_highlights'))=1 and exists(select 1 from pg_policy where polrelid=to_regclass('public.app_news_highlights') and polname='news_highlights_owner_all' and polcmd='*' and polroles=array[to_regrole('authenticated')::oid]) and (select relrowsecurity from pg_class where oid=to_regclass('public.app_news_highlights')) then '예' else '아니오' end
union all select 'anon and service_role have nothing',case when not has_any_column_privilege('anon','public.app_news_highlights','select,insert,update,references') and not has_any_column_privilege('service_role','public.app_news_highlights','select,insert,update,references') then '예' else '아니오' end
union all select 'mark_kind stays insert-only',case when has_column_privilege('authenticated','public.app_news_highlights','mark_kind','insert') and not has_column_privilege('authenticated','public.app_news_highlights','mark_kind','update') then '예' else '아니오' end
union all select 'share function is the recorded one',case when (select md5(prosrc) from pg_proc where oid=to_regprocedure('public.app_note_share_marks(uuid)'))='4f885ba1173108cda3d430779ac6eaf9' then '예' else '아니오' end
union all select 'mark check definition',(select md5(pg_get_constraintdef(oid)) from pg_constraint where conrelid=to_regclass('public.app_news_highlights') and conname='app_news_highlights_mark_check')
union all select 'highlights policy hash',(select md5(polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),'')) from pg_policy where polrelid=to_regclass('public.app_news_highlights'))
union all select 'highlights table grants',(select coalesce(relacl::text,'default') from pg_class where oid=to_regclass('public.app_news_highlights'));
