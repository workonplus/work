-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 행 없음).
-- expect: attachments table grants = 기록
-- expect: attachments policies hash = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270131003000') then '예' else '아니오' end as value
union all select 'task_attachments recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20261022003000' and name='task_attachments')=1 then '예' else '아니오' end
union all select 'columns present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_task_attachments') and not attisdropped and attname in ('workspace_id','drive_file_id'))=2 then '예' else '아니오' end
union all select 'attachments rls on',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_task_attachments')) then '예' else '아니오' end
union all select 'server key has no table read',case when not has_table_privilege('service_role','public.app_task_attachments','select') and not has_any_column_privilege('service_role','public.app_task_attachments','select') and not has_any_column_privilege('anon','public.app_task_attachments','select') then '예' else '아니오' end
union all select 'new function absent',case when to_regprocedure('public.app_task_attachment_refs(uuid,text[])') is null then '예' else '아니오' end
union all select 'attachments table grants',(select coalesce(relacl::text,'default')||':'||relrowsecurity::text from pg_class where oid=to_regclass('public.app_task_attachments'))
union all select 'attachments policies hash',(select md5(coalesce(string_agg(polname::text||polcmd::text||polroles::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_task_attachments'));
