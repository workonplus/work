-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다(되돌린 뒤 같은지 대조).
select 'column' as kind,a.attname::text as name,format_type(a.atttypid,a.atttypmod)||' notnull='||a.attnotnull||' acl='||coalesce(a.attacl::text,'') as definition
  from pg_attribute a where a.attrelid=to_regclass('public.app_news_highlights') and a.attnum>0 and not a.attisdropped
union all select 'constraint',c.conname::text,pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid=to_regclass('public.app_news_highlights')
union all select 'policy',p.polname::text,p.polcmd::text||' '||p.polroles::text||' '||coalesce(pg_get_expr(p.polqual,p.polrelid),'')||' | '||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'') from pg_policy p where p.polrelid=to_regclass('public.app_news_highlights')
union all select 'table acl','public.app_news_highlights',coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text from pg_class c where c.oid=to_regclass('public.app_news_highlights')
union all select 'function','public.app_note_share_marks(uuid)',coalesce((select md5(prosrc)||':'||prosecdef::text||':'||coalesce(proacl::text,'none') from pg_proc where oid=to_regprocedure('public.app_note_share_marks(uuid)')),'absent')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261208170000','20270204000000','20270206000000')
order by 1,2;
