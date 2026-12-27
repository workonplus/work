-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(저장한 글·메모 줄 없음).
-- expect: new migration absent = 예
-- expect: bot db applied = 예
-- expect: tool slot is the not ready placeholder = 예
-- expect: url helper absent = 예
-- expect: gate and input helpers exist = 예
-- expect: tool branch knows the tool = 예
-- expect: write log accepts tool kind and actions = 예
-- expect: saved posts table guarded as before = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261226030000') then '예' else '아니오' end as value
union all select 'bot db applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261226000000' and name='tg_bot_db')=1 then '예' else '아니오' end
union all select 'tool slot is the not ready placeholder',case when exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.app_mcp_w_tgb_reading_add(jsonb)') and not p.prosecdef and p.prosrc ~ 'NOT_READY' and p.prosrc !~ 'app_reading_items') then '예' else '아니오' end
union all select 'url helper absent',case when to_regprocedure('private.app_tgb_reading_url(text)') is null then '예' else '아니오' end
union all select 'gate and input helpers exist',case when to_regprocedure('private.app_mcp_write_gate(text)') is not null and to_regprocedure('private.app_mcp_w_keys(jsonb,text[])') is not null and to_regprocedure('private.app_mcp_w_text(jsonb,text,integer,boolean)') is not null and to_regprocedure('private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)') is not null then '예' else '아니오' end
union all select 'tool branch knows the tool',case when exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and p.prosrc ~ 'app_mcp_w_tgb_reading_add') then '예' else '아니오' end
union all select 'write log accepts tool kind and actions',case when (select count(*) from pg_constraint c where c.conrelid=to_regclass('public.app_mcp_write_log') and c.contype='c' and c.convalidated and ((c.conname='app_mcp_write_log_tool_check' and pg_get_constraintdef(c.oid) ~ '''tgb_reading_add''') or (c.conname='app_mcp_write_log_kind_check' and pg_get_constraintdef(c.oid) ~ '''reading''') or (c.conname='app_mcp_write_log_action_check' and pg_get_constraintdef(c.oid) ~ '''create''' and pg_get_constraintdef(c.oid) ~ '''append''' and pg_get_constraintdef(c.oid) ~ '''read''')))=3 then '예' else '아니오' end
union all select 'saved posts table guarded as before',case when (select count(*) from pg_class c where c.oid in (to_regclass('public.app_reading_items'),to_regclass('public.app_memos')) and c.relrowsecurity)=2 and (select count(*) from pg_policy p where p.polrelid=to_regclass('public.app_reading_items') and p.polname in ('reading_items_owner_all','app_reading_items_trash_hidden'))=2 and (select count(*) from pg_constraint c where c.conrelid=to_regclass('public.app_reading_items') and c.conname='app_reading_items_url_unique' and c.contype='u')=1 then '예' else '아니오' end;
