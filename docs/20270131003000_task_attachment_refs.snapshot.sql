-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,'public.app_task_attachment_refs(uuid,text[])' as name,coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_task_attachment_refs(uuid,text[])')),'absent') as definition
union all select 'table acl',c.oid::regclass::text,coalesce(c.relacl::text,'default')||':'||c.relrowsecurity::text from pg_class c where c.oid=to_regclass('public.app_task_attachments')
union all select 'policy',polname::text,md5(polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),'')) from pg_policy where polrelid=to_regclass('public.app_task_attachments')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261022003000','20270131003000')
order by 1,2;
