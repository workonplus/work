-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
select 'policy' as kind, p.tablename||'.'||p.policyname as name, p.permissive||' '||p.cmd||' '||array_to_string(p.roles, ',')||' using '||coalesce(p.qual, 'none')||' check '||coalesce(p.with_check, 'none') as definition
  from pg_policies p where p.schemaname = 'public' and p.tablename in ('app_ai_usage_events','app_call_personal','app_documents','app_family_notes','app_feed_rooms','app_ledger_audit',
           'app_ledger_auto_runs','app_ledger_auto_sources','app_ledger_links','app_ledger_record_sources','app_ledger_records','app_ledger_sources',
           'app_library_classify_attempts','app_library_folder_items','app_library_folders','app_library_tidy_backups','app_mcp_read_log','app_meetings',
           'app_memos','app_note_folders','app_note_timeline','app_notes','app_reading_items','app_record_links',
           'app_record_overlaps','app_repeat_entries','app_suborganizations','app_tg_archive_files','app_tg_archive_messages','app_todo_candidates')
union all select 'table ACL', c.relname::text, c.relrowsecurity::text||':'||c.relforcerowsecurity::text||':'||coalesce(c.relacl::text, 'none')
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname in ('app_ai_usage_events','app_call_personal','app_documents','app_family_notes','app_feed_rooms','app_ledger_audit',
           'app_ledger_auto_runs','app_ledger_auto_sources','app_ledger_links','app_ledger_record_sources','app_ledger_records','app_ledger_sources',
           'app_library_classify_attempts','app_library_folder_items','app_library_folders','app_library_tidy_backups','app_mcp_read_log','app_meetings',
           'app_memos','app_note_folders','app_note_timeline','app_notes','app_reading_items','app_record_links',
           'app_record_overlaps','app_repeat_entries','app_suborganizations','app_tg_archive_files','app_tg_archive_messages','app_todo_candidates')
union all select 'function', p.proname::text, md5(p.prosrc)||':'||p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(array_to_string(p.proconfig, ','), 'none')||':'||coalesce(p.proacl::text, 'none')
  from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('app_is_workspace_owner', 'app_workspace_has_feature', 'app_my_owner_workspaces', 'app_my_feature_workspaces')
union all select 'history', version, name from supabase_migrations.schema_migrations where version = '20261220070000'
order by 1, 2;
