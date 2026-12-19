-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
select 'function body md5' as kind,'public.app_note_folder_set_table_view' as name,coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_note_folder_set_table_view(uuid,jsonb)')),'absent') as definition
union all select 'table ACL',c.relname::text,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_note_folders')
union all select 'policy count',c.relname::text,(select count(*) from pg_policy p where p.polrelid=c.oid)::text from pg_class c where c.oid=to_regclass('public.app_note_folders')
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261220040000'
order by 1,2;
