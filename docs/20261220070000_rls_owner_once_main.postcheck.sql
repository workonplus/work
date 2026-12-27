-- SELECT only. 적용 뒤 기대: 모두 예. 되돌린 뒤 기대: migration recorded·all policies 줄과 changed policy 줄은 아니오, 나머지는 예.
select 'migration recorded' as item, case when exists (select 1 from supabase_migrations.schema_migrations where version = '20261220070000' and name = 'rls_owner_once_main') then '예' else '아니오' end as value
union all select 'owner and feature helpers as known' as item, case when (select count(*) from pg_proc where prosecdef and provolatile = 's' and (
         oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and md5(prosrc) = 'a46d5763112597f5fec472473a225ec0'
         or oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and md5(prosrc) = '8b3e9f624615470cc648fc4e9c8a286a'
         or oid = to_regprocedure('private.app_my_owner_workspaces()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = 'e3864a38fb0de57cb2dccd1ec6069095'
         or oid = to_regprocedure('private.app_my_feature_workspaces(text)') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = '6413f981d34593986898f8941d495b69')) = 4 then '예' else '아니오' end as value
union all select 'new helpers for authenticated only, not anon' as item, case when coalesce(has_function_privilege('authenticated', to_regprocedure('private.app_my_owner_workspaces()'), 'execute')
       and has_function_privilege('authenticated', to_regprocedure('private.app_my_feature_workspaces(text)'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_owner_workspaces()'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_feature_workspaces(text)'), 'execute'), false) then '예' else '아니오' end as value
union all select 'RLS on for 30 tables' as item, case when (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity and relname in ('app_ai_usage_events','app_call_personal','app_documents','app_family_notes','app_feed_rooms','app_ledger_audit',
           'app_ledger_auto_runs','app_ledger_auto_sources','app_ledger_links','app_ledger_record_sources','app_ledger_records','app_ledger_sources',
           'app_library_classify_attempts','app_library_folder_items','app_library_folders','app_library_tidy_backups','app_mcp_read_log','app_meetings',
           'app_memos','app_note_folders','app_note_timeline','app_notes','app_reading_items','app_record_links',
           'app_record_overlaps','app_repeat_entries','app_suborganizations','app_tg_archive_files','app_tg_archive_messages','app_todo_candidates')) = 30 then '예' else '아니오' end as value
union all select 'no other policy on 30 tables' as item, case when (select count(*) from pg_policies where schemaname = 'public' and tablename in ('app_ai_usage_events','app_call_personal','app_documents','app_family_notes','app_feed_rooms','app_ledger_audit',
           'app_ledger_auto_runs','app_ledger_auto_sources','app_ledger_links','app_ledger_record_sources','app_ledger_records','app_ledger_sources',
           'app_library_classify_attempts','app_library_folder_items','app_library_folders','app_library_tidy_backups','app_mcp_read_log','app_meetings',
           'app_memos','app_note_folders','app_note_timeline','app_notes','app_reading_items','app_record_links',
           'app_record_overlaps','app_repeat_entries','app_suborganizations','app_tg_archive_files','app_tg_archive_messages','app_todo_candidates')) = 55 then '예' else '아니오' end as value
union all select 'all 40 policies as expected' as item, case when (select count(*) from (values
         ('app_documents','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','fd7b0553e383326d4dfa4da0f45d6073'),
         ('app_meetings','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_suborganizations','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_notes','notes_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_record_links','record_links_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','8c517db784c348d0e545b10b0ca3cddb'),
         ('app_todo_candidates','todo_candidates_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','f29afcb6e696a5c340db463548442b49'),
         ('app_ledger_sources','ledger_sources_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_records','ledger_records_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_record_sources','ledger_record_sources_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_links','ledger_links_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','659aa47cc20d8adf9acd4251f16b8a44'),
         ('app_ledger_audit','ledger_audit_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_ledger_audit','ledger_audit_owner_revert','DELETE','PERMISSIVE','9a59852c972abb89ed55a66a20890fcc','none'),
         ('app_library_folders','library_folders_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','ff27b4167abb25ebc885fdff82a0a54b'),
         ('app_library_tidy_backups','library_tidy_backups_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','e82f9d8b2fb49ef795ee10c343aefeb5'),
         ('app_library_classify_attempts','library_classify_attempts_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','586b9b5fb97d4daa5f82c23dcbaeb42f'),
         ('app_ledger_auto_runs','ledger_auto_runs_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_auto_sources','ledger_auto_sources_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_record_overlaps','record_overlaps_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_call_personal','call_personal_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_library_folder_items','library_folder_items_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','b6f9f36da4dd23b2678583483b4a9f8b'),
         ('app_feed_rooms','feed_rooms_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_note_folders','note_folders_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_call_personal','op_feature_read','SELECT','RESTRICTIVE','0d4a7c6d036b3fec52eee2e78d29d3b5','none'),
         ('app_feed_rooms','op_feature_read','SELECT','RESTRICTIVE','e9e313d93d3f8beae9472f5f69e67c80','none'),
         ('app_todo_candidates','op_feature_read','SELECT','RESTRICTIVE','e95d2c2949a36b9805dd03eeb41b02d8','none'),
         ('app_family_notes','app_family_notes_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_family_notes','app_family_notes_owner_update','UPDATE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_family_notes','op_feature_read','SELECT','RESTRICTIVE','3f66f9c6709636e6653e3d47e2cc3f44','none'),
         ('app_mcp_read_log','app_mcp_read_log_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_reading_items','reading_items_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','12fc147b93fbe77adc9e9d16429de635'),
         ('app_memos','memos_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_memos','memos_owner_update','UPDATE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_memos','memos_owner_delete','DELETE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_ai_usage_events','ai_usage_events_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_tg_archive_messages','tg_archive_messages_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_tg_archive_messages','tg_archive_messages_feature_read','SELECT','RESTRICTIVE','e9e313d93d3f8beae9472f5f69e67c80','none'),
         ('app_tg_archive_files','tg_archive_files_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_tg_archive_files','tg_archive_files_feature_read','SELECT','RESTRICTIVE','e9e313d93d3f8beae9472f5f69e67c80','none'),
         ('app_repeat_entries','repeat_entries_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_timeline','note_timeline_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1')) as e(t, n, c, k, q, w)
       join pg_policies p on p.schemaname = 'public' and p.tablename = e.t and p.policyname = e.n and p.cmd = e.c and p.permissive = e.k
           and p.roles = array['authenticated']::name[] and md5(replace(p.qual, 'public.', '')) = e.q and coalesce(md5(replace(p.with_check, 'public.', '')), 'none') = e.w) = 40 then '예' else '아니오' end as value
union all select * from (select 'changed policy '||e.t||' '||e.n, '아니오'
  from (values
         ('app_documents','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','fd7b0553e383326d4dfa4da0f45d6073'),
         ('app_meetings','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_suborganizations','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_notes','notes_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_record_links','record_links_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','8c517db784c348d0e545b10b0ca3cddb'),
         ('app_todo_candidates','todo_candidates_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','f29afcb6e696a5c340db463548442b49'),
         ('app_ledger_sources','ledger_sources_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_records','ledger_records_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_record_sources','ledger_record_sources_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_links','ledger_links_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','659aa47cc20d8adf9acd4251f16b8a44'),
         ('app_ledger_audit','ledger_audit_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_ledger_audit','ledger_audit_owner_revert','DELETE','PERMISSIVE','9a59852c972abb89ed55a66a20890fcc','none'),
         ('app_library_folders','library_folders_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','ff27b4167abb25ebc885fdff82a0a54b'),
         ('app_library_tidy_backups','library_tidy_backups_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','e82f9d8b2fb49ef795ee10c343aefeb5'),
         ('app_library_classify_attempts','library_classify_attempts_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','586b9b5fb97d4daa5f82c23dcbaeb42f'),
         ('app_ledger_auto_runs','ledger_auto_runs_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_auto_sources','ledger_auto_sources_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_record_overlaps','record_overlaps_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_call_personal','call_personal_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_library_folder_items','library_folder_items_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','b6f9f36da4dd23b2678583483b4a9f8b'),
         ('app_feed_rooms','feed_rooms_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_note_folders','note_folders_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_call_personal','op_feature_read','SELECT','RESTRICTIVE','0d4a7c6d036b3fec52eee2e78d29d3b5','none'),
         ('app_feed_rooms','op_feature_read','SELECT','RESTRICTIVE','e9e313d93d3f8beae9472f5f69e67c80','none'),
         ('app_todo_candidates','op_feature_read','SELECT','RESTRICTIVE','e95d2c2949a36b9805dd03eeb41b02d8','none'),
         ('app_family_notes','app_family_notes_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_family_notes','app_family_notes_owner_update','UPDATE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_family_notes','op_feature_read','SELECT','RESTRICTIVE','3f66f9c6709636e6653e3d47e2cc3f44','none'),
         ('app_mcp_read_log','app_mcp_read_log_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_reading_items','reading_items_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','12fc147b93fbe77adc9e9d16429de635'),
         ('app_memos','memos_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_memos','memos_owner_update','UPDATE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_memos','memos_owner_delete','DELETE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_ai_usage_events','ai_usage_events_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_tg_archive_messages','tg_archive_messages_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_tg_archive_messages','tg_archive_messages_feature_read','SELECT','RESTRICTIVE','e9e313d93d3f8beae9472f5f69e67c80','none'),
         ('app_tg_archive_files','tg_archive_files_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_tg_archive_files','tg_archive_files_feature_read','SELECT','RESTRICTIVE','e9e313d93d3f8beae9472f5f69e67c80','none'),
         ('app_repeat_entries','repeat_entries_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_timeline','note_timeline_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1')) as e(t, n, c, k, q, w)
  where not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = e.t and p.policyname = e.n and p.cmd = e.c and p.permissive = e.k
           and p.roles = array['authenticated']::name[] and md5(replace(p.qual, 'public.', '')) = e.q and coalesce(md5(replace(p.with_check, 'public.', '')), 'none') = e.w)
  order by 1 limit 40) d;
