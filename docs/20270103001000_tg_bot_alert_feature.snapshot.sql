-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
select 'policy' as kind,c.relname||'.'||p.polname as name,p.polpermissive::text||':'||p.polcmd::text||':'||md5(coalesce(pg_get_expr(p.polqual,p.polrelid),'')||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'')) as value from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relname = any(array['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent'])
union all select 'table',c.relname,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relname = any(array['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent'])
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20270103001000'
order by 1,2;
