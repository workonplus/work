begin;
-- 나머지 표 읽기 빠르게(RLS-주인확인한번 ②): 정책이 '내 작업공간인가'·'기능 허용인가'를 줄마다 부르던 것을 질의마다 한 번만 확인하게 바꾼다.
--   - 표 137개의 정책 170개: 이름·명령·대상 역할(authenticated)·permissive/restrictive·WITH CHECK 그대로, USING 안의 확인 부분만 같은 뜻으로 바꾼다.
--       private.app_is_workspace_owner(workspace_id) → workspace_id = any (array(select private.app_my_owner_workspaces()))
--       private.app_workspace_has_feature(workspace_id, '기능') → workspace_id = any (array(select private.app_my_feature_workspaces('기능')))
--     바깥 칸을 참조하지 않아 질의마다 한 번(InitPlan)만 돌고, 작업공간 색인도 쓸 수 있다. 함께 붙은 다른 조건은 글자 그대로 둔다.
--   - WITH CHECK와 넣기 전용 정책은 쓰는 줄에서만 확인하므로 안 바꾼다.
-- 안 하는 것: 함수·표·칸·색인·표 권한·RLS 켜짐·자료 변경, anon·PUBLIC 권한, 새 정책, rtw_* 객체.
-- 운영의 지금 정책 식·함수 본문이 아래 해시와 하나라도 다르거나 모르는 정책이 더 있으면 아무것도 바꾸지 않고 멈춘다.
-- 앞 것: 20261219060000_rls_owner_once(적용됨). 줄 많은 표는 20261220070000_rls_owner_once_main(서로 순서 상관없음). 짝: docs/20261220070100_rls_owner_once_rest.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220070100')
     or (select count(*) from pg_proc where prosecdef and provolatile = 's' and (
         oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and md5(prosrc) = 'a46d5763112597f5fec472473a225ec0'
         or oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and md5(prosrc) = '8b3e9f624615470cc648fc4e9c8a286a'
         or oid = to_regprocedure('private.app_my_owner_workspaces()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = 'e3864a38fb0de57cb2dccd1ec6069095'
         or oid = to_regprocedure('private.app_my_feature_workspaces(text)') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = '6413f981d34593986898f8941d495b69')) <> 4
     or not coalesce(has_function_privilege('authenticated', to_regprocedure('private.app_my_owner_workspaces()'), 'execute')
       and has_function_privilege('authenticated', to_regprocedure('private.app_my_feature_workspaces(text)'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_owner_workspaces()'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_feature_workspaces(text)'), 'execute'), false)
     or (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity and relname in ('app_ai_conversations','app_ai_cost_entries','app_ai_daily_usage','app_ai_external_usage','app_ai_feedback','app_ai_workspace_settings',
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
           'app_tg_contacts','app_tg_personal_days','app_tg_send_items','app_tg_sends','app_todo_ask_rooms','app_todo_feedback',
           'app_todo_not_mine','app_todo_radar_state','app_todo_rules','app_waiting_items','app_weekly_exec_requests','app_weekly_forms',
           'app_weekly_org_lines','app_weekly_org_summaries','app_weekly_own_drafts','app_workspace_members','app_workspaces')) <> 137
     or (select count(*) from pg_policies where schemaname = 'public' and tablename in ('app_ai_conversations','app_ai_cost_entries','app_ai_daily_usage','app_ai_external_usage','app_ai_feedback','app_ai_workspace_settings',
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
           'app_tg_contacts','app_tg_personal_days','app_tg_send_items','app_tg_sends','app_todo_ask_rooms','app_todo_feedback',
           'app_todo_not_mine','app_todo_radar_state','app_todo_rules','app_waiting_items','app_weekly_exec_requests','app_weekly_forms',
           'app_weekly_org_lines','app_weekly_org_summaries','app_weekly_own_drafts','app_workspace_members','app_workspaces')) <> 194
     or (select count(*) from (values
         ('app_ai_conversations','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ai_daily_usage','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ai_workspace_settings','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_direct_messages','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_events','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_org_affiliation_tags','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_pages','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_invites','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_tasks','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','6b7cb75a83d61c91bb9e62026db608f3'),
         ('app_workspace_members','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_workspaces','task12a_owner_all','ALL','PERMISSIVE','13f2950e896e948a1be10ff31e946ae1','13f2950e896e948a1be10ff31e946ae1'),
         ('app_share_pages','share_pages_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','f139613f6c5fe1686cedaa2c85291a24'),
         ('app_share_page_links','share_page_links_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','42cf0b9a553cd0f4291e85886f48f9c2'),
         ('app_todo_radar_state','todo_radar_state_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_imports','ledger_imports_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_id_counters','ledger_id_counters_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_topics','ledger_topics_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','f139613f6c5fe1686cedaa2c85291a24'),
         ('app_ledger_organizations','ledger_organizations_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','dda3c4741a17d1d32311d024218d819b'),
         ('app_ledger_candidates','ledger_candidates_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_task_attachments','task_attachments_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_weekly_org_summaries','weekly_org_summaries_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','bc8a7bf74220c5af30ee6ce6fd07d7fb'),
         ('app_library_tidy_attempts','library_tidy_attempts_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','57b302bd7443512a8f8a325e911dbe8f'),
         ('app_share_page_media','share_page_media_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','7c811cfef3ed2cba604b5f0d37b1bd5f'),
         ('app_weekly_exec_requests','weekly_exec_requests_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_reference_bundles','reference_bundles_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_dispute_stages','dispute_stages_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_fix_requests','ledger_fix_requests_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_record_changes','ledger_record_changes_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_feed_days','feed_days_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_tg_personal_days','tg_personal_days_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_calendar_work_refs','calendar_work_refs_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_call_edits','call_edits_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_call_edit_history','call_edit_history_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_diary_stars','diary_stars_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_feed_folders','feed_folders_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_feed_summary_edits','feed_summary_edits_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_feed_summary_edit_history','feed_summary_edit_history_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_ai_external_usage','ai_external_usage_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_ai_cost_entries','ai_cost_entries_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_ai_cost_entries','ai_cost_entries_owner_delete','DELETE','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_journal_drafts','journal_drafts_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_org_key_people','org_key_people_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_org_key_people_briefs','org_key_people_briefs_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_journal_next_week_sheets','journal_next_week_sheets_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ask_answers','ask_answers_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_pre_meeting_sheets','pre_meeting_sheets_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_meeting_transcribe_jobs','meeting_transcribe_jobs_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_feed_days','op_feature_read','SELECT','RESTRICTIVE','5332ba803a8764e8b94a7dc0b95c8ba1','none'),
         ('app_call_edits','op_feature_read','SELECT','RESTRICTIVE','ba1ae237ee7bb0252048c75f5bbedf23','none'),
         ('app_call_edit_history','op_feature_read','SELECT','RESTRICTIVE','ba1ae237ee7bb0252048c75f5bbedf23','none'),
         ('app_feed_folders','op_feature_read','SELECT','RESTRICTIVE','ac9cc21fd5e85467a72d04f16c0c5e37','none'),
         ('app_feed_summary_edits','op_feature_read','SELECT','RESTRICTIVE','ac9cc21fd5e85467a72d04f16c0c5e37','none'),
         ('app_feed_summary_edit_history','op_feature_read','SELECT','RESTRICTIVE','ac9cc21fd5e85467a72d04f16c0c5e37','none'),
         ('app_share_page_html','share_page_html_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','f3cd3326610cb7de50fa63ea1d11fe1e'),
         ('app_share_page_slugs','share_page_slugs_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','c3d076c824b4916202e901047d2eeca0'),
         ('app_photo_tags','photo_tags_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_photo_tag_items','photo_tag_items_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_meeting_recordings','meeting_recordings_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_todo_ask_rooms','todo_ask_rooms_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_todo_not_mine','todo_not_mine_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_org_status_rows','org_status_rows_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_outside_sources','outside_sources_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_outside_seen','outside_seen_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_push_devices','push_devices_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_push_log','push_log_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_phone_trash_log','phone_trash_log_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_todo_feedback','todo_feedback_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','874e6b33671f420c31a57453435fc2db'),
         ('app_todo_rules','todo_rules_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_news_folders','news_folders_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_news_keywords','news_keywords_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_news_days','news_days_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_todo_ask_rooms','op_feature_read','SELECT','RESTRICTIVE','ac9cc21fd5e85467a72d04f16c0c5e37','none'),
         ('app_now_details','now_details_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_outside_marks','outside_marks_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_now_signals','now_signals_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_now_interests','now_interests_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_comments','note_comments_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','6ed59c73fd3119a77988dfe095cd4a16'),
         ('app_photo_info_edits','photo_info_edits_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_meeting_server_jobs','meeting_server_jobs_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_journal_memorable','journal_memorable_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_journal_memorable','op_feature_all','ALL','RESTRICTIVE','8757e5b824cf995bc5aa7be73dc04bc5','8757e5b824cf995bc5aa7be73dc04bc5'),
         ('app_journal_memorable_runs','journal_memorable_runs_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_journal_memorable_runs','op_feature_all','ALL','RESTRICTIVE','86932583c870dcad2565b4ce7901db57','86932583c870dcad2565b4ce7901db57'),
         ('app_call_contact_choice','app_call_contact_choice_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_call_contact_ref','app_call_contact_ref_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_weekly_org_lines','weekly_org_lines_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_folder_prefs','folder_prefs_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_feed_reads','feed_reads_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_feed_reads','feed_reads_owner_delete','DELETE','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_news_highlights','news_highlights_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_journal_memorable_picks','journal_memorable_picks_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','88627b354e7b509799a22c0b55cba41e'),
         ('app_journal_memorable_picks','op_feature_all','ALL','RESTRICTIVE','86932583c870dcad2565b4ce7901db57','86932583c870dcad2565b4ce7901db57'),
         ('app_report_line_marks','report_line_marks_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_report_snapshots','report_snapshots_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_business_records','business_records_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_business_now','business_now_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_home_day_picks','home_day_picks_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_calendar_report_plans','calendar_report_plans_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_meeting_join_jobs','meeting_join_jobs_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_document_briefs','document_briefs_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_news_marks','news_marks_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','b72700562a7ef6b2461b9a3dbcf8117b'),
         ('app_cloud_stars','cloud_stars_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_cloud_jobs','cloud_jobs_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_news_reads','news_reads_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_news_reads','news_reads_owner_delete','DELETE','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_news_now_details','news_now_details_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_news_now_signals','news_now_signals_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_outside_article_marks','outside_article_marks_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','02f81607c0a8e6f85dfb159c33565c68'),
         ('app_outside_reads','outside_reads_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_outside_reads','outside_reads_owner_delete','DELETE','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_outside_now_details','outside_now_details_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_outside_now_signals','outside_now_signals_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_weekly_forms','weekly_forms_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_weekly_own_drafts','weekly_own_drafts_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_mcp_settings','app_mcp_settings_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_mcp_settings','app_mcp_settings_owner_update','UPDATE','PERMISSIVE','08187aa783d75818a9e6b14d55f52bfd','08187aa783d75818a9e6b14d55f52bfd'),
         ('app_note_board_texts','note_board_texts_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_board_links','note_board_links_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','6d7c9430cf2a92b0056a22fbc68e3d6a'),
         ('app_library_move_log','library_move_log_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','23da09a2934d1a5b170aae0f9b889891'),
         ('app_note_share_pages','note_share_pages_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','d3f19eeb6df75c2a09e9a5afade173ac'),
         ('app_blogs','blogs_owner_select','SELECT','PERMISSIVE','e3b16b5c3a4fde6e1ab07ad564989508','none'),
         ('app_blogs','blogs_owner_update','UPDATE','PERMISSIVE','e3b16b5c3a4fde6e1ab07ad564989508','e3b16b5c3a4fde6e1ab07ad564989508'),
         ('app_blogs','blogs_owner_delete','DELETE','PERMISSIVE','e3b16b5c3a4fde6e1ab07ad564989508','none'),
         ('app_blog_boards','blog_boards_owner_select','SELECT','PERMISSIVE','e3b16b5c3a4fde6e1ab07ad564989508','none'),
         ('app_blog_boards','blog_boards_owner_update','UPDATE','PERMISSIVE','e3b16b5c3a4fde6e1ab07ad564989508','e3b16b5c3a4fde6e1ab07ad564989508'),
         ('app_blog_boards','blog_boards_owner_delete','DELETE','PERMISSIVE','e3b16b5c3a4fde6e1ab07ad564989508','none'),
         ('app_blog_posts','blog_posts_owner_select','SELECT','PERMISSIVE','e3b16b5c3a4fde6e1ab07ad564989508','none'),
         ('app_blog_posts','blog_posts_owner_update','UPDATE','PERMISSIVE','e3b16b5c3a4fde6e1ab07ad564989508','758357f48e10230e12bf7c296be3efa6'),
         ('app_blog_posts','blog_posts_owner_delete','DELETE','PERMISSIVE','e3b16b5c3a4fde6e1ab07ad564989508','none'),
         ('app_note_templates','note_templates_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_reading_folders','reading_folders_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_feed_body_edits','feed_body_edits_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_read_ratings','read_ratings_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_mcp_write_log','app_mcp_write_log_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_mcp_write_log','app_mcp_write_log_owner_update','UPDATE','PERMISSIVE','08187aa783d75818a9e6b14d55f52bfd','08187aa783d75818a9e6b14d55f52bfd'),
         ('app_mcp_write_before','app_mcp_write_before_owner_select','SELECT','PERMISSIVE','08187aa783d75818a9e6b14d55f52bfd','none'),
         ('app_ai_feedback','ai_feedback_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_board_folders','note_board_folders_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_boards','note_boards_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_photo_word_fixes','photo_word_fixes_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_photo_word_skips','photo_word_skips_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_related_hidden','note_related_hidden_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','3bc40a8fb66727fd0d499486a9bea70a'),
         ('app_photo_people','photo_people_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','282c72048f4d41c39ae47dea822bbffe'),
         ('app_photo_clusters','photo_clusters_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','282c72048f4d41c39ae47dea822bbffe'),
         ('app_photo_faces','photo_faces_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','282c72048f4d41c39ae47dea822bbffe'),
         ('app_repeat_tracks','repeat_tracks_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_repeat_checks','repeat_checks_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_bargaining_cases','bargaining_cases_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_bargaining_mandates','bargaining_mandates_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_bargaining_ratifications','bargaining_ratifications_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_bargaining_case_files','bargaining_case_files_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_bargaining_cases','bargaining_cases_feature','ALL','RESTRICTIVE','3eed78313086778ae341af365b50e594','7bf1ef783af5e4a7cd9b8857b6934eb7'),
         ('app_bargaining_mandates','bargaining_mandates_feature','ALL','RESTRICTIVE','3eed78313086778ae341af365b50e594','3eed78313086778ae341af365b50e594'),
         ('app_bargaining_ratifications','bargaining_ratifications_feature','ALL','RESTRICTIVE','3eed78313086778ae341af365b50e594','3eed78313086778ae341af365b50e594'),
         ('app_bargaining_case_files','bargaining_case_files_feature','ALL','RESTRICTIVE','3eed78313086778ae341af365b50e594','c08c7df93f9e5175fe06a4f60f4a01a1'),
         ('app_tg_sends','app_tg_sends_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_tg_sends','app_tg_sends_feature','SELECT','RESTRICTIVE','6fcefe5ec69356dfc7a5665edc14fa3b','none'),
         ('app_tg_send_items','app_tg_send_items_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_tg_send_items','app_tg_send_items_feature','SELECT','RESTRICTIVE','6fcefe5ec69356dfc7a5665edc14fa3b','none'),
         ('app_waiting_items','app_waiting_items_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_waiting_items','app_waiting_items_owner_update','UPDATE','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_waiting_items','op_feature_all','ALL','RESTRICTIVE','806840a7a903bc9569b07178f2e2693d','806840a7a903bc9569b07178f2e2693d'),
         ('app_body_measures','app_body_measures_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_body_shapes','app_body_shapes_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_tg_contacts','app_tg_contacts_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_tg_contacts','app_tg_contacts_owner_update','UPDATE','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_tg_contacts','app_tg_contacts_feature','ALL','RESTRICTIVE','6fcefe5ec69356dfc7a5665edc14fa3b','6fcefe5ec69356dfc7a5665edc14fa3b'),
         ('app_mcp_clients','app_mcp_clients_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_mcp_clients','app_mcp_clients_owner_update','UPDATE','PERMISSIVE','08187aa783d75818a9e6b14d55f52bfd','08187aa783d75818a9e6b14d55f52bfd'),
         ('app_ledger_task_outbox','ledger_task_outbox_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1')) as e(t, n, c, k, q, w)
       join pg_policies p on p.schemaname = 'public' and p.tablename = e.t and p.policyname = e.n and p.cmd = e.c and p.permissive = e.k
           and p.roles = array['authenticated']::name[] and md5(replace(p.qual, 'public.', '')) = e.q and coalesce(md5(replace(p.with_check, 'public.', '')), 'none') = e.w) <> 170 then
    raise exception 'RLS_OWNER_ONCE_REST_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

drop policy task12a_owner_all on public.app_ai_conversations;
create policy task12a_owner_all on public.app_ai_conversations for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task12a_owner_all on public.app_ai_daily_usage;
create policy task12a_owner_all on public.app_ai_daily_usage for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task12a_owner_all on public.app_ai_workspace_settings;
create policy task12a_owner_all on public.app_ai_workspace_settings for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task12a_owner_all on public.app_direct_messages;
create policy task12a_owner_all on public.app_direct_messages for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task12a_owner_all on public.app_events;
create policy task12a_owner_all on public.app_events for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task12a_owner_all on public.app_org_affiliation_tags;
create policy task12a_owner_all on public.app_org_affiliation_tags for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task12a_owner_all on public.app_pages;
create policy task12a_owner_all on public.app_pages for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task12a_owner_all on public.app_invites;
create policy task12a_owner_all on public.app_invites for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task12a_owner_all on public.app_tasks;
create policy task12a_owner_all on public.app_tasks for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_space_in_workspace(project_id, workspace_id) and private.app_workstream_in_context(workstream_id, project_id, workspace_id) and private.app_user_in_workspace(assignee_id, workspace_id) and ( coalesce(source_type, 'manual') = 'manual' or (source_type = 'meeting' and source_id is not null and private.app_meeting_in_workspace(source_id, workspace_id)) or (source_type = 'project' and project_id is not null and private.app_can_edit_space(project_id)) ));
drop policy task12a_owner_all on public.app_workspace_members;
create policy task12a_owner_all on public.app_workspace_members for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task12a_owner_all on public.app_workspaces;
create policy task12a_owner_all on public.app_workspaces for all to authenticated
  using (id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(id));
drop policy share_pages_owner_all on public.app_share_pages;
create policy share_pages_owner_all on public.app_share_pages for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_space_in_workspace(project_id, workspace_id));
drop policy share_page_links_owner_all on public.app_share_page_links;
create policy share_page_links_owner_all on public.app_share_page_links for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_share_pages p where p.id = page_id and p.workspace_id = app_share_page_links.workspace_id));
drop policy todo_radar_state_owner_all on public.app_todo_radar_state;
create policy todo_radar_state_owner_all on public.app_todo_radar_state for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy ledger_imports_owner_all on public.app_ledger_imports;
create policy ledger_imports_owner_all on public.app_ledger_imports for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy ledger_id_counters_owner_all on public.app_ledger_id_counters;
create policy ledger_id_counters_owner_all on public.app_ledger_id_counters for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy ledger_topics_owner_all on public.app_ledger_topics;
create policy ledger_topics_owner_all on public.app_ledger_topics for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_space_in_workspace(project_id, workspace_id));
drop policy ledger_organizations_owner_all on public.app_ledger_organizations;
create policy ledger_organizations_owner_all on public.app_ledger_organizations for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and (suborganization_id is null or exists (select 1 from public.app_suborganizations o where o.id = suborganization_id and o.workspace_id = app_ledger_organizations.workspace_id)));
drop policy ledger_candidates_owner_all on public.app_ledger_candidates;
create policy ledger_candidates_owner_all on public.app_ledger_candidates for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task_attachments_owner_all on public.app_task_attachments;
create policy task_attachments_owner_all on public.app_task_attachments for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy weekly_org_summaries_owner_all on public.app_weekly_org_summaries;
create policy weekly_org_summaries_owner_all on public.app_weekly_org_summaries for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_suborganizations o where o.id = organization_id and o.workspace_id = app_weekly_org_summaries.workspace_id));
drop policy library_tidy_attempts_owner_all on public.app_library_tidy_attempts;
create policy library_tidy_attempts_owner_all on public.app_library_tidy_attempts for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_documents d where d.id = document_id and d.workspace_id = app_library_tidy_attempts.workspace_id));
drop policy share_page_media_owner_all on public.app_share_page_media;
create policy share_page_media_owner_all on public.app_share_page_media for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_share_pages p where p.id = page_id and p.workspace_id = app_share_page_media.workspace_id));
drop policy weekly_exec_requests_owner_all on public.app_weekly_exec_requests;
create policy weekly_exec_requests_owner_all on public.app_weekly_exec_requests for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy reference_bundles_owner_all on public.app_reference_bundles;
create policy reference_bundles_owner_all on public.app_reference_bundles for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy dispute_stages_owner_all on public.app_dispute_stages;
create policy dispute_stages_owner_all on public.app_dispute_stages for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy ledger_fix_requests_owner_all on public.app_ledger_fix_requests;
create policy ledger_fix_requests_owner_all on public.app_ledger_fix_requests for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy ledger_record_changes_owner_all on public.app_ledger_record_changes;
create policy ledger_record_changes_owner_all on public.app_ledger_record_changes for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy feed_days_owner_all on public.app_feed_days;
create policy feed_days_owner_all on public.app_feed_days for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy tg_personal_days_owner_all on public.app_tg_personal_days;
create policy tg_personal_days_owner_all on public.app_tg_personal_days for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy calendar_work_refs_owner_all on public.app_calendar_work_refs;
create policy calendar_work_refs_owner_all on public.app_calendar_work_refs for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy call_edits_owner_read on public.app_call_edits;
create policy call_edits_owner_read on public.app_call_edits for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy call_edit_history_owner_read on public.app_call_edit_history;
create policy call_edit_history_owner_read on public.app_call_edit_history for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy diary_stars_owner_all on public.app_diary_stars;
create policy diary_stars_owner_all on public.app_diary_stars for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy feed_folders_owner_read on public.app_feed_folders;
create policy feed_folders_owner_read on public.app_feed_folders for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy feed_summary_edits_owner_read on public.app_feed_summary_edits;
create policy feed_summary_edits_owner_read on public.app_feed_summary_edits for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy feed_summary_edit_history_owner_read on public.app_feed_summary_edit_history;
create policy feed_summary_edit_history_owner_read on public.app_feed_summary_edit_history for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy ai_external_usage_owner_read on public.app_ai_external_usage;
create policy ai_external_usage_owner_read on public.app_ai_external_usage for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy ai_cost_entries_owner_read on public.app_ai_cost_entries;
create policy ai_cost_entries_owner_read on public.app_ai_cost_entries for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy ai_cost_entries_owner_delete on public.app_ai_cost_entries;
create policy ai_cost_entries_owner_delete on public.app_ai_cost_entries for delete to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy journal_drafts_owner_all on public.app_journal_drafts;
create policy journal_drafts_owner_all on public.app_journal_drafts for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy org_key_people_owner_all on public.app_org_key_people;
create policy org_key_people_owner_all on public.app_org_key_people for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy org_key_people_briefs_owner_all on public.app_org_key_people_briefs;
create policy org_key_people_briefs_owner_all on public.app_org_key_people_briefs for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy journal_next_week_sheets_owner_all on public.app_journal_next_week_sheets;
create policy journal_next_week_sheets_owner_all on public.app_journal_next_week_sheets for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy ask_answers_owner_all on public.app_ask_answers;
create policy ask_answers_owner_all on public.app_ask_answers for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy pre_meeting_sheets_owner_all on public.app_pre_meeting_sheets;
create policy pre_meeting_sheets_owner_all on public.app_pre_meeting_sheets for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy meeting_transcribe_jobs_owner_read on public.app_meeting_transcribe_jobs;
create policy meeting_transcribe_jobs_owner_read on public.app_meeting_transcribe_jobs for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy op_feature_read on public.app_feed_days;
create policy op_feature_read on public.app_feed_days as restrictive for select to authenticated
  using (case source when 'call' then workspace_id = any (array(select private.app_my_feature_workspaces('calls'))) when 'telegram' then workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))) end);
drop policy op_feature_read on public.app_call_edits;
create policy op_feature_read on public.app_call_edits as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('calls'))));
drop policy op_feature_read on public.app_call_edit_history;
create policy op_feature_read on public.app_call_edit_history as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('calls'))));
drop policy op_feature_read on public.app_feed_folders;
create policy op_feature_read on public.app_feed_folders as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))));
drop policy op_feature_read on public.app_feed_summary_edits;
create policy op_feature_read on public.app_feed_summary_edits as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))));
drop policy op_feature_read on public.app_feed_summary_edit_history;
create policy op_feature_read on public.app_feed_summary_edit_history as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))));
drop policy share_page_html_owner_all on public.app_share_page_html;
create policy share_page_html_owner_all on public.app_share_page_html for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_share_pages p where p.id = page_id and p.workspace_id = app_share_page_html.workspace_id));
drop policy share_page_slugs_owner_all on public.app_share_page_slugs;
create policy share_page_slugs_owner_all on public.app_share_page_slugs for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_share_page_links l where l.token_hash = app_share_page_slugs.token_hash and l.workspace_id = app_share_page_slugs.workspace_id));
drop policy photo_tags_owner_all on public.app_photo_tags;
create policy photo_tags_owner_all on public.app_photo_tags for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy photo_tag_items_owner_all on public.app_photo_tag_items;
create policy photo_tag_items_owner_all on public.app_photo_tag_items for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy meeting_recordings_owner_read on public.app_meeting_recordings;
create policy meeting_recordings_owner_read on public.app_meeting_recordings for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy todo_ask_rooms_owner_all on public.app_todo_ask_rooms;
create policy todo_ask_rooms_owner_all on public.app_todo_ask_rooms for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy todo_not_mine_owner_all on public.app_todo_not_mine;
create policy todo_not_mine_owner_all on public.app_todo_not_mine for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy org_status_rows_owner_all on public.app_org_status_rows;
create policy org_status_rows_owner_all on public.app_org_status_rows for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy outside_sources_owner_all on public.app_outside_sources;
create policy outside_sources_owner_all on public.app_outside_sources for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy outside_seen_owner_all on public.app_outside_seen;
create policy outside_seen_owner_all on public.app_outside_seen for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy push_devices_owner_all on public.app_push_devices;
create policy push_devices_owner_all on public.app_push_devices for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy push_log_owner_select on public.app_push_log;
create policy push_log_owner_select on public.app_push_log for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy phone_trash_log_owner_select on public.app_phone_trash_log;
create policy phone_trash_log_owner_select on public.app_phone_trash_log for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy todo_feedback_owner_all on public.app_todo_feedback;
create policy todo_feedback_owner_all on public.app_todo_feedback for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and (candidate_id is null or exists ( select 1 from public.app_todo_candidates c where c.id = candidate_id and c.workspace_id = app_todo_feedback.workspace_id)));
drop policy todo_rules_owner_all on public.app_todo_rules;
create policy todo_rules_owner_all on public.app_todo_rules for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy news_folders_owner_all on public.app_news_folders;
create policy news_folders_owner_all on public.app_news_folders for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy news_keywords_owner_all on public.app_news_keywords;
create policy news_keywords_owner_all on public.app_news_keywords for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy news_days_owner_select on public.app_news_days;
create policy news_days_owner_select on public.app_news_days for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy op_feature_read on public.app_todo_ask_rooms;
create policy op_feature_read on public.app_todo_ask_rooms as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))));
drop policy now_details_owner_select on public.app_now_details;
create policy now_details_owner_select on public.app_now_details for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy outside_marks_owner_all on public.app_outside_marks;
create policy outside_marks_owner_all on public.app_outside_marks for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy now_signals_owner_all on public.app_now_signals;
create policy now_signals_owner_all on public.app_now_signals for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy now_interests_owner_all on public.app_now_interests;
create policy now_interests_owner_all on public.app_now_interests for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy note_comments_owner_all on public.app_note_comments;
create policy note_comments_owner_all on public.app_note_comments for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_notes n where n.id = note_id and n.workspace_id = app_note_comments.workspace_id and n.kind = 'note'));
drop policy photo_info_edits_owner_all on public.app_photo_info_edits;
create policy photo_info_edits_owner_all on public.app_photo_info_edits for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy meeting_server_jobs_owner_read on public.app_meeting_server_jobs;
create policy meeting_server_jobs_owner_read on public.app_meeting_server_jobs for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy journal_memorable_owner_all on public.app_journal_memorable;
create policy journal_memorable_owner_all on public.app_journal_memorable for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy op_feature_all on public.app_journal_memorable;
create policy op_feature_all on public.app_journal_memorable as restrictive for all to authenticated
  using (case source when 'call' then workspace_id = any (array(select private.app_my_feature_workspaces('calls'))) else workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))) end)
  with check (private.app_workspace_has_feature(workspace_id, case source when 'call' then 'calls' else 'telegram' end));
drop policy journal_memorable_runs_owner_all on public.app_journal_memorable_runs;
create policy journal_memorable_runs_owner_all on public.app_journal_memorable_runs for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy op_feature_all on public.app_journal_memorable_runs;
create policy op_feature_all on public.app_journal_memorable_runs as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('calls'))) or workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))))
  with check (private.app_workspace_has_feature(workspace_id, 'calls') or private.app_workspace_has_feature(workspace_id, 'telegram'));
drop policy app_call_contact_choice_owner_select on public.app_call_contact_choice;
create policy app_call_contact_choice_owner_select on public.app_call_contact_choice for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy app_call_contact_ref_owner_select on public.app_call_contact_ref;
create policy app_call_contact_ref_owner_select on public.app_call_contact_ref for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy weekly_org_lines_owner_all on public.app_weekly_org_lines;
create policy weekly_org_lines_owner_all on public.app_weekly_org_lines for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy folder_prefs_owner_select on public.app_folder_prefs;
create policy folder_prefs_owner_select on public.app_folder_prefs for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy feed_reads_owner_select on public.app_feed_reads;
create policy feed_reads_owner_select on public.app_feed_reads for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy feed_reads_owner_delete on public.app_feed_reads;
create policy feed_reads_owner_delete on public.app_feed_reads for delete to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy news_highlights_owner_all on public.app_news_highlights;
create policy news_highlights_owner_all on public.app_news_highlights for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy journal_memorable_picks_owner_all on public.app_journal_memorable_picks;
create policy journal_memorable_picks_owner_all on public.app_journal_memorable_picks for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_journal_memorable m where m.id = memorable_id and m.workspace_id = app_journal_memorable_picks.workspace_id));
drop policy op_feature_all on public.app_journal_memorable_picks;
create policy op_feature_all on public.app_journal_memorable_picks as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('calls'))) or workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))))
  with check (private.app_workspace_has_feature(workspace_id, 'calls') or private.app_workspace_has_feature(workspace_id, 'telegram'));
drop policy report_line_marks_owner_all on public.app_report_line_marks;
create policy report_line_marks_owner_all on public.app_report_line_marks for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy report_snapshots_owner_all on public.app_report_snapshots;
create policy report_snapshots_owner_all on public.app_report_snapshots for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy business_records_owner_all on public.app_business_records;
create policy business_records_owner_all on public.app_business_records for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy business_now_owner_all on public.app_business_now;
create policy business_now_owner_all on public.app_business_now for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy home_day_picks_owner_all on public.app_home_day_picks;
create policy home_day_picks_owner_all on public.app_home_day_picks for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy calendar_report_plans_owner_all on public.app_calendar_report_plans;
create policy calendar_report_plans_owner_all on public.app_calendar_report_plans for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy meeting_join_jobs_owner_read on public.app_meeting_join_jobs;
create policy meeting_join_jobs_owner_read on public.app_meeting_join_jobs for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy document_briefs_owner_read on public.app_document_briefs;
create policy document_briefs_owner_read on public.app_document_briefs for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy news_marks_owner_all on public.app_news_marks;
create policy news_marks_owner_all on public.app_news_marks for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists (select 1 from public.app_news_articles a where a.id = article_id));
drop policy cloud_stars_owner_read on public.app_cloud_stars;
create policy cloud_stars_owner_read on public.app_cloud_stars for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy cloud_jobs_owner_read on public.app_cloud_jobs;
create policy cloud_jobs_owner_read on public.app_cloud_jobs for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy news_reads_owner_select on public.app_news_reads;
create policy news_reads_owner_select on public.app_news_reads for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy news_reads_owner_delete on public.app_news_reads;
create policy news_reads_owner_delete on public.app_news_reads for delete to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy news_now_details_owner_select on public.app_news_now_details;
create policy news_now_details_owner_select on public.app_news_now_details for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy news_now_signals_owner_select on public.app_news_now_signals;
create policy news_now_signals_owner_select on public.app_news_now_signals for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy outside_article_marks_owner_all on public.app_outside_article_marks;
create policy outside_article_marks_owner_all on public.app_outside_article_marks for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists (select 1 from public.app_outside_articles a where a.id = article_id));
drop policy outside_reads_owner_select on public.app_outside_reads;
create policy outside_reads_owner_select on public.app_outside_reads for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy outside_reads_owner_delete on public.app_outside_reads;
create policy outside_reads_owner_delete on public.app_outside_reads for delete to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy outside_now_details_owner_select on public.app_outside_now_details;
create policy outside_now_details_owner_select on public.app_outside_now_details for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy outside_now_signals_owner_select on public.app_outside_now_signals;
create policy outside_now_signals_owner_select on public.app_outside_now_signals for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy weekly_forms_owner_all on public.app_weekly_forms;
create policy weekly_forms_owner_all on public.app_weekly_forms for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy weekly_own_drafts_owner_all on public.app_weekly_own_drafts;
create policy weekly_own_drafts_owner_all on public.app_weekly_own_drafts for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy app_mcp_settings_owner_select on public.app_mcp_settings;
create policy app_mcp_settings_owner_select on public.app_mcp_settings for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy app_mcp_settings_owner_update on public.app_mcp_settings;
create policy app_mcp_settings_owner_update on public.app_mcp_settings for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (private.app_is_workspace_owner(workspace_id) and coalesce((select auth.jwt()) ->> 'client_id', '') = '');
drop policy note_board_texts_owner_all on public.app_note_board_texts;
create policy note_board_texts_owner_all on public.app_note_board_texts for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy note_board_links_owner_all on public.app_note_board_links;
create policy note_board_links_owner_all on public.app_note_board_links for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and (from_note is null or exists ( select 1 from public.app_notes n where n.id = from_note and n.workspace_id = app_note_board_links.workspace_id and n.kind = 'note')) and (to_note is null or exists ( select 1 from public.app_notes n where n.id = to_note and n.workspace_id = app_note_board_links.workspace_id and n.kind = 'note')));
drop policy library_move_log_owner_all on public.app_library_move_log;
create policy library_move_log_owner_all on public.app_library_move_log for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_documents d where d.id = document_id and d.workspace_id = app_library_move_log.workspace_id) and exists ( select 1 from public.app_library_folders f where f.id = to_folder_id and f.workspace_id = app_library_move_log.workspace_id) and (from_folder_id is null or exists ( select 1 from public.app_library_folders f where f.id = from_folder_id and f.workspace_id = app_library_move_log.workspace_id)));
drop policy note_share_pages_owner_all on public.app_note_share_pages;
create policy note_share_pages_owner_all on public.app_note_share_pages for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and note_id is not null and exists ( select 1 from public.app_notes n where n.id = note_id and n.workspace_id = app_note_share_pages.workspace_id and n.kind = 'note') and exists ( select 1 from public.app_share_pages p where p.id = page_id and p.workspace_id = app_note_share_pages.workspace_id));
drop policy blogs_owner_select on public.app_blogs;
create policy blogs_owner_select on public.app_blogs for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('blog'))));
drop policy blogs_owner_update on public.app_blogs;
create policy blogs_owner_update on public.app_blogs for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('blog'))))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'blog'));
drop policy blogs_owner_delete on public.app_blogs;
create policy blogs_owner_delete on public.app_blogs for delete to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('blog'))));
drop policy blog_boards_owner_select on public.app_blog_boards;
create policy blog_boards_owner_select on public.app_blog_boards for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('blog'))));
drop policy blog_boards_owner_update on public.app_blog_boards;
create policy blog_boards_owner_update on public.app_blog_boards for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('blog'))))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'blog'));
drop policy blog_boards_owner_delete on public.app_blog_boards;
create policy blog_boards_owner_delete on public.app_blog_boards for delete to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('blog'))));
drop policy blog_posts_owner_select on public.app_blog_posts;
create policy blog_posts_owner_select on public.app_blog_posts for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('blog'))));
drop policy blog_posts_owner_update on public.app_blog_posts;
create policy blog_posts_owner_update on public.app_blog_posts for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('blog'))))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'blog') and exists (select 1 from public.app_blog_boards g where g.id = board_id and g.workspace_id = app_blog_posts.workspace_id));
drop policy blog_posts_owner_delete on public.app_blog_posts;
create policy blog_posts_owner_delete on public.app_blog_posts for delete to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and workspace_id = any (array(select private.app_my_feature_workspaces('blog'))));
drop policy note_templates_owner_all on public.app_note_templates;
create policy note_templates_owner_all on public.app_note_templates for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy reading_folders_owner_all on public.app_reading_folders;
create policy reading_folders_owner_all on public.app_reading_folders for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy feed_body_edits_owner_all on public.app_feed_body_edits;
create policy feed_body_edits_owner_all on public.app_feed_body_edits for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy read_ratings_owner_all on public.app_read_ratings;
create policy read_ratings_owner_all on public.app_read_ratings for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy app_mcp_write_log_owner_select on public.app_mcp_write_log;
create policy app_mcp_write_log_owner_select on public.app_mcp_write_log for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy app_mcp_write_log_owner_update on public.app_mcp_write_log;
create policy app_mcp_write_log_owner_update on public.app_mcp_write_log for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (private.app_is_workspace_owner(workspace_id) and coalesce((select auth.jwt()) ->> 'client_id', '') = '');
drop policy app_mcp_write_before_owner_select on public.app_mcp_write_before;
create policy app_mcp_write_before_owner_select on public.app_mcp_write_before for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and coalesce((select auth.jwt()) ->> 'client_id', '') = '');
drop policy ai_feedback_owner_all on public.app_ai_feedback;
create policy ai_feedback_owner_all on public.app_ai_feedback for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy note_board_folders_owner_all on public.app_note_board_folders;
create policy note_board_folders_owner_all on public.app_note_board_folders for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy note_boards_owner_all on public.app_note_boards;
create policy note_boards_owner_all on public.app_note_boards for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy photo_word_fixes_owner_read on public.app_photo_word_fixes;
create policy photo_word_fixes_owner_read on public.app_photo_word_fixes for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy photo_word_skips_owner_all on public.app_photo_word_skips;
create policy photo_word_skips_owner_all on public.app_photo_word_skips for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy note_related_hidden_owner_all on public.app_note_related_hidden;
create policy note_related_hidden_owner_all on public.app_note_related_hidden for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_notes n where n.id = note_id and n.workspace_id = app_note_related_hidden.workspace_id and n.kind = 'note') and ( (target_kind = 'note' and exists ( select 1 from public.app_notes n where n.id = target_id and n.workspace_id = app_note_related_hidden.workspace_id and n.kind = 'note')) or (target_kind = 'document' and exists ( select 1 from public.app_documents d where d.id = target_id and d.workspace_id = app_note_related_hidden.workspace_id))));
drop policy photo_people_owner_all on public.app_photo_people;
create policy photo_people_owner_all on public.app_photo_people for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'photo_people'));
drop policy photo_clusters_owner_all on public.app_photo_clusters;
create policy photo_clusters_owner_all on public.app_photo_clusters for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'photo_people'));
drop policy photo_faces_owner_all on public.app_photo_faces;
create policy photo_faces_owner_all on public.app_photo_faces for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'photo_people'));
drop policy repeat_tracks_owner_all on public.app_repeat_tracks;
create policy repeat_tracks_owner_all on public.app_repeat_tracks for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy repeat_checks_owner_all on public.app_repeat_checks;
create policy repeat_checks_owner_all on public.app_repeat_checks for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy bargaining_cases_owner_all on public.app_bargaining_cases;
create policy bargaining_cases_owner_all on public.app_bargaining_cases for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy bargaining_mandates_owner_all on public.app_bargaining_mandates;
create policy bargaining_mandates_owner_all on public.app_bargaining_mandates for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy bargaining_ratifications_owner_all on public.app_bargaining_ratifications;
create policy bargaining_ratifications_owner_all on public.app_bargaining_ratifications for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy bargaining_case_files_owner_all on public.app_bargaining_case_files;
create policy bargaining_case_files_owner_all on public.app_bargaining_case_files for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy bargaining_cases_feature on public.app_bargaining_cases;
create policy bargaining_cases_feature on public.app_bargaining_cases as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('bargaining'))))
  with check (private.app_workspace_has_feature(workspace_id, 'bargaining') and exists (select 1 from public.app_suborganizations o where o.id = app_bargaining_cases.organization_id and o.workspace_id = app_bargaining_cases.workspace_id) and (app_bargaining_cases.folder_id is null or exists (select 1 from public.app_library_folders f where f.id = app_bargaining_cases.folder_id and f.workspace_id = app_bargaining_cases.workspace_id)));
drop policy bargaining_mandates_feature on public.app_bargaining_mandates;
create policy bargaining_mandates_feature on public.app_bargaining_mandates as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('bargaining'))))
  with check (private.app_workspace_has_feature(workspace_id, 'bargaining'));
drop policy bargaining_ratifications_feature on public.app_bargaining_ratifications;
create policy bargaining_ratifications_feature on public.app_bargaining_ratifications as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('bargaining'))))
  with check (private.app_workspace_has_feature(workspace_id, 'bargaining'));
drop policy bargaining_case_files_feature on public.app_bargaining_case_files;
create policy bargaining_case_files_feature on public.app_bargaining_case_files as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('bargaining'))))
  with check (private.app_workspace_has_feature(workspace_id, 'bargaining') and exists (select 1 from public.app_documents d where d.id = app_bargaining_case_files.document_id and d.workspace_id = app_bargaining_case_files.workspace_id));
drop policy app_tg_sends_owner_select on public.app_tg_sends;
create policy app_tg_sends_owner_select on public.app_tg_sends for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy app_tg_sends_feature on public.app_tg_sends;
create policy app_tg_sends_feature on public.app_tg_sends as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('tg_send'))));
drop policy app_tg_send_items_owner_select on public.app_tg_send_items;
create policy app_tg_send_items_owner_select on public.app_tg_send_items for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy app_tg_send_items_feature on public.app_tg_send_items;
create policy app_tg_send_items_feature on public.app_tg_send_items as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('tg_send'))));
drop policy app_waiting_items_owner_select on public.app_waiting_items;
create policy app_waiting_items_owner_select on public.app_waiting_items for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy app_waiting_items_owner_update on public.app_waiting_items;
create policy app_waiting_items_owner_update on public.app_waiting_items for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy op_feature_all on public.app_waiting_items;
create policy op_feature_all on public.app_waiting_items as restrictive for all to authenticated
  using (case origin when 'call' then workspace_id = any (array(select private.app_my_feature_workspaces('calls'))) else workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))) end)
  with check (private.app_workspace_has_feature(workspace_id, case origin when 'call' then 'calls' else 'telegram' end));
drop policy app_body_measures_owner_all on public.app_body_measures;
create policy app_body_measures_owner_all on public.app_body_measures for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy app_body_shapes_owner_all on public.app_body_shapes;
create policy app_body_shapes_owner_all on public.app_body_shapes for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy app_tg_contacts_owner_select on public.app_tg_contacts;
create policy app_tg_contacts_owner_select on public.app_tg_contacts for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy app_tg_contacts_owner_update on public.app_tg_contacts;
create policy app_tg_contacts_owner_update on public.app_tg_contacts for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy app_tg_contacts_feature on public.app_tg_contacts;
create policy app_tg_contacts_feature on public.app_tg_contacts as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('tg_send'))))
  with check (private.app_workspace_has_feature(workspace_id, 'tg_send'));
drop policy app_mcp_clients_owner_select on public.app_mcp_clients;
create policy app_mcp_clients_owner_select on public.app_mcp_clients for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy app_mcp_clients_owner_update on public.app_mcp_clients;
create policy app_mcp_clients_owner_update on public.app_mcp_clients for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (private.app_is_workspace_owner(workspace_id) and coalesce((select auth.jwt()) ->> 'client_id', '') = '');
drop policy ledger_task_outbox_owner_all on public.app_ledger_task_outbox;
create policy ledger_task_outbox_owner_all on public.app_ledger_task_outbox for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));

-- 사후 확인(하나라도 다르면 전체 취소)
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261219060000') <> 1
     or (select count(*) from pg_proc where prosecdef and provolatile = 's' and (
         oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and md5(prosrc) = 'a46d5763112597f5fec472473a225ec0'
         or oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and md5(prosrc) = '8b3e9f624615470cc648fc4e9c8a286a'
         or oid = to_regprocedure('private.app_my_owner_workspaces()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = 'e3864a38fb0de57cb2dccd1ec6069095'
         or oid = to_regprocedure('private.app_my_feature_workspaces(text)') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = '6413f981d34593986898f8941d495b69')) <> 4
     or not coalesce(has_function_privilege('authenticated', to_regprocedure('private.app_my_owner_workspaces()'), 'execute')
       and has_function_privilege('authenticated', to_regprocedure('private.app_my_feature_workspaces(text)'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_owner_workspaces()'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_feature_workspaces(text)'), 'execute'), false)
     or (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity and relname in ('app_ai_conversations','app_ai_cost_entries','app_ai_daily_usage','app_ai_external_usage','app_ai_feedback','app_ai_workspace_settings',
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
           'app_tg_contacts','app_tg_personal_days','app_tg_send_items','app_tg_sends','app_todo_ask_rooms','app_todo_feedback',
           'app_todo_not_mine','app_todo_radar_state','app_todo_rules','app_waiting_items','app_weekly_exec_requests','app_weekly_forms',
           'app_weekly_org_lines','app_weekly_org_summaries','app_weekly_own_drafts','app_workspace_members','app_workspaces')) <> 137
     or (select count(*) from pg_policies where schemaname = 'public' and tablename in ('app_ai_conversations','app_ai_cost_entries','app_ai_daily_usage','app_ai_external_usage','app_ai_feedback','app_ai_workspace_settings',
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
           'app_tg_contacts','app_tg_personal_days','app_tg_send_items','app_tg_sends','app_todo_ask_rooms','app_todo_feedback',
           'app_todo_not_mine','app_todo_radar_state','app_todo_rules','app_waiting_items','app_weekly_exec_requests','app_weekly_forms',
           'app_weekly_org_lines','app_weekly_org_summaries','app_weekly_own_drafts','app_workspace_members','app_workspaces')) <> 194
     or (select count(*) from (values
         ('app_ai_conversations','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ai_daily_usage','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ai_workspace_settings','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_direct_messages','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_events','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_org_affiliation_tags','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_pages','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_invites','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_tasks','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','6b7cb75a83d61c91bb9e62026db608f3'),
         ('app_workspace_members','task12a_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_workspaces','task12a_owner_all','ALL','PERMISSIVE','77bfad6dfb6602418ad54553160a37b0','13f2950e896e948a1be10ff31e946ae1'),
         ('app_share_pages','share_pages_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','f139613f6c5fe1686cedaa2c85291a24'),
         ('app_share_page_links','share_page_links_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','42cf0b9a553cd0f4291e85886f48f9c2'),
         ('app_todo_radar_state','todo_radar_state_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_imports','ledger_imports_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_id_counters','ledger_id_counters_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_topics','ledger_topics_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','f139613f6c5fe1686cedaa2c85291a24'),
         ('app_ledger_organizations','ledger_organizations_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','dda3c4741a17d1d32311d024218d819b'),
         ('app_ledger_candidates','ledger_candidates_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_task_attachments','task_attachments_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_weekly_org_summaries','weekly_org_summaries_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','bc8a7bf74220c5af30ee6ce6fd07d7fb'),
         ('app_library_tidy_attempts','library_tidy_attempts_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','57b302bd7443512a8f8a325e911dbe8f'),
         ('app_share_page_media','share_page_media_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','7c811cfef3ed2cba604b5f0d37b1bd5f'),
         ('app_weekly_exec_requests','weekly_exec_requests_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_reference_bundles','reference_bundles_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_dispute_stages','dispute_stages_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_fix_requests','ledger_fix_requests_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_record_changes','ledger_record_changes_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_feed_days','feed_days_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_tg_personal_days','tg_personal_days_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_calendar_work_refs','calendar_work_refs_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_call_edits','call_edits_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_call_edit_history','call_edit_history_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_diary_stars','diary_stars_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_feed_folders','feed_folders_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_feed_summary_edits','feed_summary_edits_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_feed_summary_edit_history','feed_summary_edit_history_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_ai_external_usage','ai_external_usage_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_ai_cost_entries','ai_cost_entries_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_ai_cost_entries','ai_cost_entries_owner_delete','DELETE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_journal_drafts','journal_drafts_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_org_key_people','org_key_people_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_org_key_people_briefs','org_key_people_briefs_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_journal_next_week_sheets','journal_next_week_sheets_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ask_answers','ask_answers_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_pre_meeting_sheets','pre_meeting_sheets_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_meeting_transcribe_jobs','meeting_transcribe_jobs_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_feed_days','op_feature_read','SELECT','RESTRICTIVE','4486ede9bea2b0a8525c931b50e32315','none'),
         ('app_call_edits','op_feature_read','SELECT','RESTRICTIVE','0d4a7c6d036b3fec52eee2e78d29d3b5','none'),
         ('app_call_edit_history','op_feature_read','SELECT','RESTRICTIVE','0d4a7c6d036b3fec52eee2e78d29d3b5','none'),
         ('app_feed_folders','op_feature_read','SELECT','RESTRICTIVE','e9e313d93d3f8beae9472f5f69e67c80','none'),
         ('app_feed_summary_edits','op_feature_read','SELECT','RESTRICTIVE','e9e313d93d3f8beae9472f5f69e67c80','none'),
         ('app_feed_summary_edit_history','op_feature_read','SELECT','RESTRICTIVE','e9e313d93d3f8beae9472f5f69e67c80','none'),
         ('app_share_page_html','share_page_html_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','f3cd3326610cb7de50fa63ea1d11fe1e'),
         ('app_share_page_slugs','share_page_slugs_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','c3d076c824b4916202e901047d2eeca0'),
         ('app_photo_tags','photo_tags_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_photo_tag_items','photo_tag_items_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_meeting_recordings','meeting_recordings_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_todo_ask_rooms','todo_ask_rooms_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_todo_not_mine','todo_not_mine_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_org_status_rows','org_status_rows_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_outside_sources','outside_sources_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_outside_seen','outside_seen_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_push_devices','push_devices_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_push_log','push_log_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_phone_trash_log','phone_trash_log_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_todo_feedback','todo_feedback_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','874e6b33671f420c31a57453435fc2db'),
         ('app_todo_rules','todo_rules_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_news_folders','news_folders_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_news_keywords','news_keywords_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_news_days','news_days_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_todo_ask_rooms','op_feature_read','SELECT','RESTRICTIVE','e9e313d93d3f8beae9472f5f69e67c80','none'),
         ('app_now_details','now_details_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_outside_marks','outside_marks_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_now_signals','now_signals_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_now_interests','now_interests_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_comments','note_comments_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','6ed59c73fd3119a77988dfe095cd4a16'),
         ('app_photo_info_edits','photo_info_edits_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_meeting_server_jobs','meeting_server_jobs_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_journal_memorable','journal_memorable_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_journal_memorable','op_feature_all','ALL','RESTRICTIVE','925d0145c918f2ed57c4a6fb11528db0','8757e5b824cf995bc5aa7be73dc04bc5'),
         ('app_journal_memorable_runs','journal_memorable_runs_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_journal_memorable_runs','op_feature_all','ALL','RESTRICTIVE','c980566badd3e3222a6a229c41a7c2a9','86932583c870dcad2565b4ce7901db57'),
         ('app_call_contact_choice','app_call_contact_choice_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_call_contact_ref','app_call_contact_ref_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_weekly_org_lines','weekly_org_lines_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_folder_prefs','folder_prefs_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_feed_reads','feed_reads_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_feed_reads','feed_reads_owner_delete','DELETE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_news_highlights','news_highlights_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_journal_memorable_picks','journal_memorable_picks_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','88627b354e7b509799a22c0b55cba41e'),
         ('app_journal_memorable_picks','op_feature_all','ALL','RESTRICTIVE','c980566badd3e3222a6a229c41a7c2a9','86932583c870dcad2565b4ce7901db57'),
         ('app_report_line_marks','report_line_marks_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_report_snapshots','report_snapshots_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_business_records','business_records_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_business_now','business_now_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_home_day_picks','home_day_picks_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_calendar_report_plans','calendar_report_plans_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_meeting_join_jobs','meeting_join_jobs_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_document_briefs','document_briefs_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_news_marks','news_marks_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','b72700562a7ef6b2461b9a3dbcf8117b'),
         ('app_cloud_stars','cloud_stars_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_cloud_jobs','cloud_jobs_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_news_reads','news_reads_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_news_reads','news_reads_owner_delete','DELETE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_news_now_details','news_now_details_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_news_now_signals','news_now_signals_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_outside_article_marks','outside_article_marks_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','02f81607c0a8e6f85dfb159c33565c68'),
         ('app_outside_reads','outside_reads_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_outside_reads','outside_reads_owner_delete','DELETE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_outside_now_details','outside_now_details_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_outside_now_signals','outside_now_signals_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_weekly_forms','weekly_forms_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_weekly_own_drafts','weekly_own_drafts_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_mcp_settings','app_mcp_settings_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_mcp_settings','app_mcp_settings_owner_update','UPDATE','PERMISSIVE','11e20921d23d92088848b5b5074d4c14','08187aa783d75818a9e6b14d55f52bfd'),
         ('app_note_board_texts','note_board_texts_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_board_links','note_board_links_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','6d7c9430cf2a92b0056a22fbc68e3d6a'),
         ('app_library_move_log','library_move_log_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','23da09a2934d1a5b170aae0f9b889891'),
         ('app_note_share_pages','note_share_pages_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','d3f19eeb6df75c2a09e9a5afade173ac'),
         ('app_blogs','blogs_owner_select','SELECT','PERMISSIVE','ac831c90214ad175bb5ec8a56e1dacdd','none'),
         ('app_blogs','blogs_owner_update','UPDATE','PERMISSIVE','ac831c90214ad175bb5ec8a56e1dacdd','e3b16b5c3a4fde6e1ab07ad564989508'),
         ('app_blogs','blogs_owner_delete','DELETE','PERMISSIVE','ac831c90214ad175bb5ec8a56e1dacdd','none'),
         ('app_blog_boards','blog_boards_owner_select','SELECT','PERMISSIVE','ac831c90214ad175bb5ec8a56e1dacdd','none'),
         ('app_blog_boards','blog_boards_owner_update','UPDATE','PERMISSIVE','ac831c90214ad175bb5ec8a56e1dacdd','e3b16b5c3a4fde6e1ab07ad564989508'),
         ('app_blog_boards','blog_boards_owner_delete','DELETE','PERMISSIVE','ac831c90214ad175bb5ec8a56e1dacdd','none'),
         ('app_blog_posts','blog_posts_owner_select','SELECT','PERMISSIVE','ac831c90214ad175bb5ec8a56e1dacdd','none'),
         ('app_blog_posts','blog_posts_owner_update','UPDATE','PERMISSIVE','ac831c90214ad175bb5ec8a56e1dacdd','758357f48e10230e12bf7c296be3efa6'),
         ('app_blog_posts','blog_posts_owner_delete','DELETE','PERMISSIVE','ac831c90214ad175bb5ec8a56e1dacdd','none'),
         ('app_note_templates','note_templates_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_reading_folders','reading_folders_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_feed_body_edits','feed_body_edits_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_read_ratings','read_ratings_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_mcp_write_log','app_mcp_write_log_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_mcp_write_log','app_mcp_write_log_owner_update','UPDATE','PERMISSIVE','11e20921d23d92088848b5b5074d4c14','08187aa783d75818a9e6b14d55f52bfd'),
         ('app_mcp_write_before','app_mcp_write_before_owner_select','SELECT','PERMISSIVE','11e20921d23d92088848b5b5074d4c14','none'),
         ('app_ai_feedback','ai_feedback_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_board_folders','note_board_folders_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_boards','note_boards_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_photo_word_fixes','photo_word_fixes_owner_read','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_photo_word_skips','photo_word_skips_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_related_hidden','note_related_hidden_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','3bc40a8fb66727fd0d499486a9bea70a'),
         ('app_photo_people','photo_people_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','282c72048f4d41c39ae47dea822bbffe'),
         ('app_photo_clusters','photo_clusters_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','282c72048f4d41c39ae47dea822bbffe'),
         ('app_photo_faces','photo_faces_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','282c72048f4d41c39ae47dea822bbffe'),
         ('app_repeat_tracks','repeat_tracks_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_repeat_checks','repeat_checks_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_bargaining_cases','bargaining_cases_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_bargaining_mandates','bargaining_mandates_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_bargaining_ratifications','bargaining_ratifications_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_bargaining_case_files','bargaining_case_files_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_bargaining_cases','bargaining_cases_feature','ALL','RESTRICTIVE','0b6b7ee6759c0ef5d23ed3f4ead0dcc5','7bf1ef783af5e4a7cd9b8857b6934eb7'),
         ('app_bargaining_mandates','bargaining_mandates_feature','ALL','RESTRICTIVE','0b6b7ee6759c0ef5d23ed3f4ead0dcc5','3eed78313086778ae341af365b50e594'),
         ('app_bargaining_ratifications','bargaining_ratifications_feature','ALL','RESTRICTIVE','0b6b7ee6759c0ef5d23ed3f4ead0dcc5','3eed78313086778ae341af365b50e594'),
         ('app_bargaining_case_files','bargaining_case_files_feature','ALL','RESTRICTIVE','0b6b7ee6759c0ef5d23ed3f4ead0dcc5','c08c7df93f9e5175fe06a4f60f4a01a1'),
         ('app_tg_sends','app_tg_sends_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_tg_sends','app_tg_sends_feature','SELECT','RESTRICTIVE','8b41e4576fadfd5d1a0873558404d9a1','none'),
         ('app_tg_send_items','app_tg_send_items_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_tg_send_items','app_tg_send_items_feature','SELECT','RESTRICTIVE','8b41e4576fadfd5d1a0873558404d9a1','none'),
         ('app_waiting_items','app_waiting_items_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_waiting_items','app_waiting_items_owner_update','UPDATE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_waiting_items','op_feature_all','ALL','RESTRICTIVE','af3475e48a24b61fe1d7287e9af64db6','806840a7a903bc9569b07178f2e2693d'),
         ('app_body_measures','app_body_measures_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_body_shapes','app_body_shapes_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_tg_contacts','app_tg_contacts_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_tg_contacts','app_tg_contacts_owner_update','UPDATE','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_tg_contacts','app_tg_contacts_feature','ALL','RESTRICTIVE','8b41e4576fadfd5d1a0873558404d9a1','6fcefe5ec69356dfc7a5665edc14fa3b'),
         ('app_mcp_clients','app_mcp_clients_owner_select','SELECT','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','none'),
         ('app_mcp_clients','app_mcp_clients_owner_update','UPDATE','PERMISSIVE','11e20921d23d92088848b5b5074d4c14','08187aa783d75818a9e6b14d55f52bfd'),
         ('app_ledger_task_outbox','ledger_task_outbox_owner_all','ALL','PERMISSIVE','7bf134c22cbbe0a416559e9351327575','4f8aa758499fb5427fde61dec83cd0d1')) as e(t, n, c, k, q, w)
       join pg_policies p on p.schemaname = 'public' and p.tablename = e.t and p.policyname = e.n and p.cmd = e.c and p.permissive = e.k
           and p.roles = array['authenticated']::name[] and md5(replace(p.qual, 'public.', '')) = e.q and coalesce(md5(replace(p.with_check, 'public.', '')), 'none') = e.w) <> 170 then
    raise exception 'RLS_OWNER_ONCE_REST_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261220070100', 'rls_owner_once_rest', array['170 policies on 137 tables recreated with the same name, command, role, kind and WITH CHECK so the owner or feature check in USING runs once per query; no function, table, column, grant, RLS switch or row change']);
commit;
