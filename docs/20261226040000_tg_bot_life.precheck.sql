-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(습관·식물 줄 없음).
-- expect: new migration absent = 예
-- expect: bot base applied = 예
-- expect: five tool functions are still NOT_READY placeholders = 예
-- expect: bot gates exist = 예
-- expect: write log accepts habit and plant_record = 예
-- expect: helper functions absent = 예
-- expect: undo function is the base edition = 예
-- expect: life feature and app tables applied = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261226040000') then '예' else '아니오' end as value
union all select 'bot base applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261226000000')=1 then '예' else '아니오' end
union all select 'five tool functions are still NOT_READY placeholders',case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_mcp_w_tgb_habits_week(jsonb)'),to_regprocedure('private.app_mcp_w_tgb_habit_set(jsonb)'),to_regprocedure('private.app_mcp_w_tgb_plants_list(jsonb)'),to_regprocedure('private.app_mcp_w_tgb_plant_add(jsonb)'),to_regprocedure('private.app_mcp_w_tgb_plant_record_add(jsonb)')) and not p.prosecdef and p.proconfig=array['search_path=""'] and p.prosrc like '%NOT_READY%')=5 then '예' else '아니오' end
union all select 'bot gates exist',case when to_regprocedure('private.app_mcp_tgb_read_gate(text)') is not null and to_regprocedure('private.app_mcp_write_gate(text)') is not null and to_regprocedure('private.app_workspace_has_feature(uuid,text)') is not null then '예' else '아니오' end
union all select 'write log accepts habit and plant_record',case when (select count(*) from pg_constraint c where c.conrelid=to_regclass('public.app_mcp_write_log') and ((c.conname='app_mcp_write_log_kind_check' and pg_get_constraintdef(c.oid) like '%''habit''%' and pg_get_constraintdef(c.oid) like '%''plant_record''%') or (c.conname='app_mcp_write_log_action_check' and pg_get_constraintdef(c.oid) like '%''set''%' and pg_get_constraintdef(c.oid) like '%''add''%') or (c.conname='app_mcp_write_log_tool_check' and pg_get_constraintdef(c.oid) like '%''tgb_habit_set''%' and pg_get_constraintdef(c.oid) like '%''tgb_plant_add''%' and pg_get_constraintdef(c.oid) like '%''tgb_plant_record_add''%')))=3 then '예' else '아니오' end
union all select 'helper functions absent',case when to_regprocedure('private.app_mcp_w_tgb_life_day(jsonb,text)') is null and to_regprocedure('private.app_mcp_w_tgb_plant_ctx(uuid)') is null then '예' else '아니오' end
union all select 'life feature and app tables applied',case when (select count(*) from supabase_migrations.schema_migrations where (version='20261221110000' and name='life_weekly_features') or (version='20261221090000' and name='repeat_steps') or (version='20261220110000' and name='note_timeline_pieces') or (version='20261218091000' and name='note_folder_life'))=4 then '예' else '아니오' end
union all select 'undo function is the base edition',case when (select count(*) from pg_proc p where p.oid=to_regprocedure('private.app_mcp_w_tgb_undo(jsonb)') and not p.prosecdef and p.proconfig=array['search_path=""'] and md5(p.prosrc)='8b4e9678702f04e6a553784ca6662f0a')=1 then '예' else '아니오' end;
