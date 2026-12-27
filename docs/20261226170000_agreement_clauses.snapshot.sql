-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'table' as kind,coalesce(to_regclass('public.app_bargaining_clauses')::text,'absent clauses') as name,'' as definition
union all select 'column',attname::text,format_type(atttypid,atttypmod) from pg_attribute where attrelid=to_regclass('public.app_bargaining_case_files') and attnum>0 and not attisdropped
union all select 'constraint',conrelid::regclass::text||'.'||conname,pg_get_constraintdef(oid) from pg_constraint where conrelid in (to_regclass('public.app_bargaining_cases'),to_regclass('public.app_bargaining_case_files'),to_regclass('public.app_bargaining_clauses'))
union all select 'policy',polrelid::regclass::text||'.'||polname,polcmd::text||':'||polroles::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'')
  from pg_policy where polrelid in (to_regclass('public.app_bargaining_case_files'),to_regclass('public.app_bargaining_clauses'))
union all select 'column grant',table_name||'.'||column_name||'.'||privilege_type,grantee from information_schema.column_privileges where table_schema='public' and table_name='app_bargaining_case_files' and grantee in ('anon','authenticated','service_role')
union all select 'function',p.oid::regprocedure::text,md5(p.prosrc)||':'||p.prosecdef::text from pg_proc p where p.oid=to_regprocedure('public.app_bargaining_clauses_replace(uuid,text,integer,jsonb,boolean)')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261214100000','20261226170000')
order by 1,2,3;
