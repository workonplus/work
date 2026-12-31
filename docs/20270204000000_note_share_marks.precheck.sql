-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 행 없음).
-- expect: pair table grants = 기록
-- expect: pair policies hash = 기록
-- expect: highlights table grants = 기록
-- expect: memos table grants = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270204000000') then '예' else '아니오' end as value
union all select 'note_share_pages recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20261124230000' and name='note_share_pages')=1 then '예' else '아니오' end
union all select 'memos recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20261125030000' and name='memos')=1 then '예' else '아니오' end
union all select 'highlights part recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20261209230000' and name='news_highlights_part')=1 then '예' else '아니오' end
union all select 'new columns absent',case when not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_note_share_pages') and not attisdropped and attname in ('share_highlights','share_comments')) then '예' else '아니오' end
union all select 'pair rls on',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_note_share_pages')) then '예' else '아니오' end
union all select 'pair has one owner policy',case when (select count(*) from pg_policy where polrelid=to_regclass('public.app_note_share_pages') and polname='note_share_pages_owner_all' and polroles=array['authenticated'::regrole]::oid[])=1 and (select count(*) from pg_policy where polrelid=to_regclass('public.app_note_share_pages'))=1 then '예' else '아니오' end
union all select 'pair has no update grant yet',case when not has_any_column_privilege('authenticated','public.app_note_share_pages','update') then '예' else '아니오' end
union all select 'pair has no anon grant',case when not has_any_column_privilege('anon','public.app_note_share_pages','select') and not has_any_column_privilege('anon','public.app_note_share_pages','update') then '예' else '아니오' end
union all select 'server key cannot read highlights or memos',case when not has_any_column_privilege('service_role','public.app_news_highlights','select') and not has_any_column_privilege('service_role','public.app_memos','select') then '예' else '아니오' end
union all select 'new function absent',case when to_regprocedure('public.app_note_share_marks(uuid)') is null then '예' else '아니오' end
union all select 'pair policies hash',(select md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_note_share_pages'))
union all select 'pair table grants',(select coalesce(relacl::text,'default')||':'||relrowsecurity::text from pg_class where oid=to_regclass('public.app_note_share_pages'))
union all select 'highlights table grants',(select coalesce(relacl::text,'default')||':'||relrowsecurity::text from pg_class where oid=to_regclass('public.app_news_highlights'))
union all select 'memos table grants',(select coalesce(relacl::text,'default')||':'||relrowsecurity::text from pg_class where oid=to_regclass('public.app_memos'));
