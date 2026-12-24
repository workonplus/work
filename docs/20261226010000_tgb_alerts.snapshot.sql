-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='private' and p.proname in ('app_mcp_w_tgb_alerts_get','app_mcp_w_tgb_alerts_set','app_mcp_w_tgb_alert_time_set','app_mcp_w_tgb_alerts_due','app_mcp_w_tgb_alert_mark','app_mcp_w_tgb_waiting_list','app_mcp_w_tgb_commitment_close','app_mcp_w_tgb_meeting_brief')) or (n.nspname='public' and p.proname in ('app_tg_bot_alerts_wake','app_ledger_commitment_close'))
union all select 'table acl',relname::text,relrowsecurity::text||':'||coalesce(relacl::text,'default') from pg_class where oid in (to_regclass('public.app_tg_bot_alert_state'),to_regclass('public.app_tg_bot_alert_items'),to_regclass('public.app_tg_bot_alert_sent'))
union all select 'policy',polrelid::regclass::text||'.'||polname,polcmd::text||':'||polpermissive::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'')
  from pg_policy where polrelid in (to_regclass('public.app_tg_bot_alert_state'),to_regclass('public.app_tg_bot_alert_items'),to_regclass('public.app_tg_bot_alert_sent'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261226000000','20261226010000')
order by 1,2,3;
