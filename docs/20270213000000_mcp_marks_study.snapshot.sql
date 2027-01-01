-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind, p.oid::regprocedure::text as name, md5(pg_get_functiondef(p.oid)) as definition from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_w_marks_target(uuid,text,uuid,boolean)', 'private.app_mcp_w_marks_get(jsonb)', 'private.app_mcp_w_marks_edit(jsonb)']) h)
union all select 'constraint', c.conname::text, md5(pg_get_constraintdef(c.oid)) from pg_constraint c where c.conrelid in (to_regclass('public.app_memos'), to_regclass('public.app_news_highlights')) and c.contype = 'c'
union all select 'history', version, name from supabase_migrations.schema_migrations where version in ('20270210000000', '20270211000000', '20270213000000')
order by 1, 2, 3;
