-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
select 'function' as kind,p.oid::regprocedure::text as name,md5(pg_get_functiondef(p.oid)) as definition from pg_proc p where p.pronamespace='private'::regnamespace and p.proname in ('app_mcp_w_tgb_undo','app_mcp_w_tgb_habits_week','app_mcp_w_tgb_habit_set','app_mcp_w_tgb_plants_list','app_mcp_w_tgb_plant_add','app_mcp_w_tgb_plant_record_add','app_mcp_w_tgb_life_day','app_mcp_w_tgb_plant_ctx','app_mcp_tgb_read_gate','app_mcp_write_gate')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261226000000','20261226040000')
order by 1,2,3;
