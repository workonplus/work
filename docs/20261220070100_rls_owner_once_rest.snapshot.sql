-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다.
-- 표가 많아 정책 조건은 지문(md5)만, 표 권한은 같은 값끼리 한 줄로 남긴다(응답 한도 64KB). 원래 조건 글자는 짝 rollback 파일에 그대로 있고, 그 파일이 같은 지문을 대조한다.
select 'policy' as kind, p.tablename||'.'||p.policyname as name, p.permissive||' '||p.cmd||' '||array_to_string(p.roles, ',')||' using '||coalesce(md5(p.qual), 'none')||' check '||coalesce(md5(p.with_check), 'none') as definition
  from pg_policies p where p.schemaname = 'public' and p.tablename in ('app_ai_conversations','app_ai_cost_entries','app_ai_daily_usage','app_ai_external_usage','app_ai_feedback','app_ai_workspace_settings',
           'app_ask_answers','app_bargaining_case_files','app_bargaining_cases','app_bargaining_mandates','app_bargaining_ratifications','app_blog_boards',
           'app_blog_posts','app_blogs','app_body_measures','app_body_shapes','app_business_now','app_business_records',
           'app_calendar_report_plans','app_calendar_work_refs','app_call_contact_choice','app_call_contact_ref','app_call_edit_history','app_call_edits',
           'app_cloud_jobs','app_cloud_stars','app_diary_stars','app_direct_messages','app_dispute_stages','app_document_briefs',
           'app_events','app_feed_body_edits','app_feed_days','app_feed_folders','app_feed_reads','app_feed_summary_edit_history',
           'app_feed_summary_edits','app_folder_prefs','app_home_day_picks','app_invites','app_journal_drafts','app_journal_memorable',
           'app_journal_memorable_picks','app_journal_memorable_runs','app_journal_next_week_sheets','app_ledger_candidates','app_ledger_fix_requests','app_ledger_id_counters',
           'app_ledger_imports','app_ledger_organizations','app_ledger_record_changes','app_ledger_task_outbox','app_ledger_topics','app_library_move_log',
           'app_library_tidy_attempts','app_mcp_clients','app_mcp_settings','app_mcp_write_before','app_mcp_write_log','app_meeting_join_jobs',
           'app_meeting_recordings','app_meeting_server_jobs','app_meeting_transcribe_jobs','app_news_days','app_news_folders','app_news_highlights',
           'app_news_keywords','app_news_marks','app_news_now_details','app_news_now_signals','app_news_reads','app_note_board_folders',
           'app_note_board_links','app_note_board_texts','app_note_boards','app_note_comments','app_note_related_hidden','app_note_share_pages',
           'app_note_templates','app_now_details','app_now_interests','app_now_signals','app_org_affiliation_tags','app_org_key_people',
           'app_org_key_people_briefs','app_org_status_rows','app_outside_article_marks','app_outside_marks','app_outside_now_details','app_outside_now_signals',
           'app_outside_reads','app_outside_seen','app_outside_sources','app_pages','app_phone_trash_log','app_photo_clusters',
           'app_photo_faces','app_photo_info_edits','app_photo_people','app_photo_tag_items','app_photo_tags','app_photo_word_fixes',
           'app_photo_word_skips','app_pre_meeting_sheets','app_push_devices','app_push_log','app_read_ratings','app_reading_folders',
           'app_reference_bundles','app_repeat_checks','app_repeat_tracks','app_report_line_marks','app_report_snapshots','app_share_page_html',
           'app_share_page_links','app_share_page_media','app_share_page_slugs','app_share_pages','app_task_attachments','app_tasks',
           'app_tg_contacts','app_tg_send_items','app_tg_sends','app_todo_ask_rooms','app_todo_feedback','app_todo_not_mine',
           'app_todo_radar_state','app_todo_rules','app_waiting_items','app_weekly_exec_requests','app_weekly_forms','app_weekly_org_lines',
           'app_weekly_org_summaries','app_weekly_own_drafts','app_workspace_members','app_workspaces')
union all select 'table ACL', string_agg(c.relname::text, ',' order by c.relname::text), c.relrowsecurity::text||':'||c.relforcerowsecurity::text||':'||coalesce(c.relacl::text, 'none')
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname in ('app_ai_conversations','app_ai_cost_entries','app_ai_daily_usage','app_ai_external_usage','app_ai_feedback','app_ai_workspace_settings',
           'app_ask_answers','app_bargaining_case_files','app_bargaining_cases','app_bargaining_mandates','app_bargaining_ratifications','app_blog_boards',
           'app_blog_posts','app_blogs','app_body_measures','app_body_shapes','app_business_now','app_business_records',
           'app_calendar_report_plans','app_calendar_work_refs','app_call_contact_choice','app_call_contact_ref','app_call_edit_history','app_call_edits',
           'app_cloud_jobs','app_cloud_stars','app_diary_stars','app_direct_messages','app_dispute_stages','app_document_briefs',
           'app_events','app_feed_body_edits','app_feed_days','app_feed_folders','app_feed_reads','app_feed_summary_edit_history',
           'app_feed_summary_edits','app_folder_prefs','app_home_day_picks','app_invites','app_journal_drafts','app_journal_memorable',
           'app_journal_memorable_picks','app_journal_memorable_runs','app_journal_next_week_sheets','app_ledger_candidates','app_ledger_fix_requests','app_ledger_id_counters',
           'app_ledger_imports','app_ledger_organizations','app_ledger_record_changes','app_ledger_task_outbox','app_ledger_topics','app_library_move_log',
           'app_library_tidy_attempts','app_mcp_clients','app_mcp_settings','app_mcp_write_before','app_mcp_write_log','app_meeting_join_jobs',
           'app_meeting_recordings','app_meeting_server_jobs','app_meeting_transcribe_jobs','app_news_days','app_news_folders','app_news_highlights',
           'app_news_keywords','app_news_marks','app_news_now_details','app_news_now_signals','app_news_reads','app_note_board_folders',
           'app_note_board_links','app_note_board_texts','app_note_boards','app_note_comments','app_note_related_hidden','app_note_share_pages',
           'app_note_templates','app_now_details','app_now_interests','app_now_signals','app_org_affiliation_tags','app_org_key_people',
           'app_org_key_people_briefs','app_org_status_rows','app_outside_article_marks','app_outside_marks','app_outside_now_details','app_outside_now_signals',
           'app_outside_reads','app_outside_seen','app_outside_sources','app_pages','app_phone_trash_log','app_photo_clusters',
           'app_photo_faces','app_photo_info_edits','app_photo_people','app_photo_tag_items','app_photo_tags','app_photo_word_fixes',
           'app_photo_word_skips','app_pre_meeting_sheets','app_push_devices','app_push_log','app_read_ratings','app_reading_folders',
           'app_reference_bundles','app_repeat_checks','app_repeat_tracks','app_report_line_marks','app_report_snapshots','app_share_page_html',
           'app_share_page_links','app_share_page_media','app_share_page_slugs','app_share_pages','app_task_attachments','app_tasks',
           'app_tg_contacts','app_tg_send_items','app_tg_sends','app_todo_ask_rooms','app_todo_feedback','app_todo_not_mine',
           'app_todo_radar_state','app_todo_rules','app_waiting_items','app_weekly_exec_requests','app_weekly_forms','app_weekly_org_lines',
           'app_weekly_org_summaries','app_weekly_own_drafts','app_workspace_members','app_workspaces')
  group by c.relrowsecurity::text||':'||c.relforcerowsecurity::text||':'||coalesce(c.relacl::text, 'none')
union all select 'function', p.proname::text, md5(p.prosrc)||':'||p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(array_to_string(p.proconfig, ','), 'none')||':'||coalesce(p.proacl::text, 'none')
  from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('app_is_workspace_owner', 'app_workspace_has_feature', 'app_my_owner_workspaces', 'app_my_feature_workspaces')
union all select 'history', version, name from supabase_migrations.schema_migrations where version = '20261220070100'
order by 1, 2;
