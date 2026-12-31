-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,'public.app_note_share_marks(uuid)' as name,coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_note_share_marks(uuid)')),'absent') as definition
union all select 'table acl',c.oid::regclass::text,coalesce(c.relacl::text,'default')||':'||c.relrowsecurity::text from pg_class c where c.oid in (to_regclass('public.app_note_share_pages'),to_regclass('public.app_news_highlights'),to_regclass('public.app_memos'))
union all select 'column',a.attname::text,a.atttypid::regtype::text||':'||a.attnotnull::text||':'||coalesce(a.attacl::text,'none') from pg_attribute a where a.attrelid=to_regclass('public.app_note_share_pages') and a.attnum>0 and not a.attisdropped
union all select 'policy',polname::text,md5(polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),'')) from pg_policy where polrelid=to_regclass('public.app_note_share_pages')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261124230000','20261125030000','20261209230000','20270204000000')
order by 1,2;
