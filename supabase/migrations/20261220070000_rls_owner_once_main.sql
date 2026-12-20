begin;
-- 자주 여는 화면의 표 읽기 빠르게(RLS-주인확인한번 ①): 정책이 '내 작업공간인가'·'기능 허용인가'를 줄마다 부르던 것을 질의마다 한 번만 확인하게 바꾼다.
--   - 표 30개의 정책 40개: 이름·명령·대상 역할(authenticated)·permissive/restrictive·WITH CHECK 그대로, USING 안의 확인 부분만 같은 뜻으로 바꾼다.
--       private.app_is_workspace_owner(workspace_id) → workspace_id = any (array(select private.app_my_owner_workspaces()))
--       private.app_workspace_has_feature(workspace_id, '기능') → workspace_id = any (array(select private.app_my_feature_workspaces('기능')))
--     바깥 칸을 참조하지 않아 질의마다 한 번(InitPlan)만 돌고, 작업공간 색인도 쓸 수 있다. 함께 붙은 다른 조건은 글자 그대로 둔다.
--   - WITH CHECK와 넣기 전용 정책은 쓰는 줄에서만 확인하므로 안 바꾼다.
-- 안 하는 것: 함수·표·칸·색인·표 권한·RLS 켜짐·자료 변경, anon·PUBLIC 권한, 새 정책, rtw_* 객체.
-- 운영의 지금 정책 식·함수 본문이 아래 해시와 하나라도 다르거나 모르는 정책이 더 있으면 아무것도 바꾸지 않고 멈춘다.
-- 앞 것: 20261219060000_rls_owner_once(적용됨). 나머지 표는 20261220070100_rls_owner_once_rest(서로 순서 상관없음). 짝: docs/20261220070000_rls_owner_once_main.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220070000')
     or (select count(*) from pg_proc where prosecdef and provolatile = 's' and (
         oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and md5(prosrc) = 'a46d5763112597f5fec472473a225ec0'
         or oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and md5(prosrc) = '8b3e9f624615470cc648fc4e9c8a286a'
         or oid = to_regprocedure('private.app_my_owner_workspaces()') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = 'e3864a38fb0de57cb2dccd1ec6069095'
         or oid = to_regprocedure('private.app_my_feature_workspaces(text)') and proretset and proconfig = array['search_path=""'] and md5(prosrc) = '6413f981d34593986898f8941d495b69')) <> 4
     or not coalesce(has_function_privilege('authenticated', to_regprocedure('private.app_my_owner_workspaces()'), 'execute')
       and has_function_privilege('authenticated', to_regprocedure('private.app_my_feature_workspaces(text)'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_owner_workspaces()'), 'execute')
       and not has_function_privilege('anon', to_regprocedure('private.app_my_feature_workspaces(text)'), 'execute'), false)
     or (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity and relname in ('app_ai_usage_events','app_call_personal','app_documents','app_family_notes','app_feed_rooms','app_ledger_audit',
           'app_ledger_auto_runs','app_ledger_auto_sources','app_ledger_links','app_ledger_record_sources','app_ledger_records','app_ledger_sources',
           'app_library_classify_attempts','app_library_folder_items','app_library_folders','app_library_tidy_backups','app_mcp_read_log','app_meetings',
           'app_memos','app_note_folders','app_note_timeline','app_notes','app_reading_items','app_record_links',
           'app_record_overlaps','app_repeat_entries','app_suborganizations','app_tg_archive_files','app_tg_archive_messages','app_todo_candidates')) <> 30
     or (select count(*) from pg_policies where schemaname = 'public' and tablename in ('app_ai_usage_events','app_call_personal','app_documents','app_family_notes','app_feed_rooms','app_ledger_audit',
           'app_ledger_auto_runs','app_ledger_auto_sources','app_ledger_links','app_ledger_record_sources','app_ledger_records','app_ledger_sources',
           'app_library_classify_attempts','app_library_folder_items','app_library_folders','app_library_tidy_backups','app_mcp_read_log','app_meetings',
           'app_memos','app_note_folders','app_note_timeline','app_notes','app_reading_items','app_record_links',
           'app_record_overlaps','app_repeat_entries','app_suborganizations','app_tg_archive_files','app_tg_archive_messages','app_todo_candidates')) <> 55
     or (select count(*) from (values
         ('app_documents','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','fd7b0553e383326d4dfa4da0f45d6073'),
         ('app_meetings','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_suborganizations','task12a_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_notes','notes_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_record_links','record_links_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','8c517db784c348d0e545b10b0ca3cddb'),
         ('app_todo_candidates','todo_candidates_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','f29afcb6e696a5c340db463548442b49'),
         ('app_ledger_sources','ledger_sources_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_records','ledger_records_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_record_sources','ledger_record_sources_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_links','ledger_links_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','659aa47cc20d8adf9acd4251f16b8a44'),
         ('app_ledger_audit','ledger_audit_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_ledger_audit','ledger_audit_owner_revert','DELETE','PERMISSIVE','b494385a7c6e5217939217d0a53b77ff','none'),
         ('app_library_folders','library_folders_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','ff27b4167abb25ebc885fdff82a0a54b'),
         ('app_library_tidy_backups','library_tidy_backups_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','e82f9d8b2fb49ef795ee10c343aefeb5'),
         ('app_library_classify_attempts','library_classify_attempts_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','586b9b5fb97d4daa5f82c23dcbaeb42f'),
         ('app_ledger_auto_runs','ledger_auto_runs_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_ledger_auto_sources','ledger_auto_sources_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_record_overlaps','record_overlaps_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_call_personal','call_personal_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_library_folder_items','library_folder_items_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','b6f9f36da4dd23b2678583483b4a9f8b'),
         ('app_feed_rooms','feed_rooms_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_note_folders','note_folders_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_call_personal','op_feature_read','SELECT','RESTRICTIVE','ba1ae237ee7bb0252048c75f5bbedf23','none'),
         ('app_feed_rooms','op_feature_read','SELECT','RESTRICTIVE','ac9cc21fd5e85467a72d04f16c0c5e37','none'),
         ('app_todo_candidates','op_feature_read','SELECT','RESTRICTIVE','4d471527ae1e6cce8acb46ba828edf78','none'),
         ('app_family_notes','app_family_notes_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_family_notes','app_family_notes_owner_update','UPDATE','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_family_notes','op_feature_read','SELECT','RESTRICTIVE','1b7d863c473015e7a7808929fb6c5986','none'),
         ('app_mcp_read_log','app_mcp_read_log_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_reading_items','reading_items_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','12fc147b93fbe77adc9e9d16429de635'),
         ('app_memos','memos_owner_select','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_memos','memos_owner_update','UPDATE','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_memos','memos_owner_delete','DELETE','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_ai_usage_events','ai_usage_events_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_tg_archive_messages','tg_archive_messages_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_tg_archive_messages','tg_archive_messages_feature_read','SELECT','RESTRICTIVE','ac9cc21fd5e85467a72d04f16c0c5e37','none'),
         ('app_tg_archive_files','tg_archive_files_owner_read','SELECT','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','none'),
         ('app_tg_archive_files','tg_archive_files_feature_read','SELECT','RESTRICTIVE','ac9cc21fd5e85467a72d04f16c0c5e37','none'),
         ('app_repeat_entries','repeat_entries_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1'),
         ('app_note_timeline','note_timeline_owner_all','ALL','PERMISSIVE','4f8aa758499fb5427fde61dec83cd0d1','4f8aa758499fb5427fde61dec83cd0d1')) as e(t, n, c, k, q, w)
       join pg_policies p on p.schemaname = 'public' and p.tablename = e.t and p.policyname = e.n and p.cmd = e.c and p.permissive = e.k
           and p.roles = array['authenticated']::name[] and md5(replace(p.qual, 'public.', '')) = e.q and coalesce(md5(replace(p.with_check, 'public.', '')), 'none') = e.w) <> 40 then
    raise exception 'RLS_OWNER_ONCE_MAIN_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

drop policy task12a_owner_all on public.app_documents;
create policy task12a_owner_all on public.app_documents for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and (organization_id is null or exists ( select 1 from public.app_suborganizations o where o.id = organization_id and o.workspace_id = app_documents.workspace_id)));
drop policy task12a_owner_all on public.app_meetings;
create policy task12a_owner_all on public.app_meetings for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy task12a_owner_all on public.app_suborganizations;
create policy task12a_owner_all on public.app_suborganizations for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy notes_owner_all on public.app_notes;
create policy notes_owner_all on public.app_notes for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy record_links_owner_all on public.app_record_links;
create policy record_links_owner_all on public.app_record_links for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and (project_id is null or private.app_space_in_workspace(project_id, workspace_id)) and (organization_id is null or exists ( select 1 from public.app_suborganizations o where o.id = organization_id and o.workspace_id = app_record_links.workspace_id)) and (meeting_id is null or private.app_meeting_in_workspace(meeting_id, workspace_id)) and (document_id is null or exists ( select 1 from public.app_documents d where d.id = document_id and d.workspace_id = app_record_links.workspace_id and private.app_is_workspace_owner(d.workspace_id))) and (note_id is null or exists ( select 1 from public.app_notes n where n.id = note_id and n.workspace_id = app_record_links.workspace_id and private.app_is_workspace_owner(n.workspace_id))));
drop policy todo_candidates_owner_all on public.app_todo_candidates;
create policy todo_candidates_owner_all on public.app_todo_candidates for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_space_in_workspace(project_id, workspace_id) and (organization_id is null or exists ( select 1 from public.app_suborganizations o where o.id = organization_id and o.workspace_id = app_todo_candidates.workspace_id)));
drop policy ledger_sources_owner_all on public.app_ledger_sources;
create policy ledger_sources_owner_all on public.app_ledger_sources for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy ledger_records_owner_all on public.app_ledger_records;
create policy ledger_records_owner_all on public.app_ledger_records for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy ledger_record_sources_owner_all on public.app_ledger_record_sources;
create policy ledger_record_sources_owner_all on public.app_ledger_record_sources for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy ledger_links_owner_all on public.app_ledger_links;
create policy ledger_links_owner_all on public.app_ledger_links for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_space_in_workspace(target_project_id, workspace_id) and private.app_meeting_in_workspace(target_meeting_id, workspace_id));
drop policy ledger_audit_owner_read on public.app_ledger_audit;
create policy ledger_audit_owner_read on public.app_ledger_audit for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy ledger_audit_owner_revert on public.app_ledger_audit;
create policy ledger_audit_owner_revert on public.app_ledger_audit for delete to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())) and event = 'legacy_write_request' and exists (select 1 from public.app_ledger_imports i where i.id = import_id and i.status = 'applied'));
drop policy library_folders_owner_all on public.app_library_folders;
create policy library_folders_owner_all on public.app_library_folders for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and (project_id is null or private.app_space_in_workspace(project_id, workspace_id)));
drop policy library_tidy_backups_owner_all on public.app_library_tidy_backups;
create policy library_tidy_backups_owner_all on public.app_library_tidy_backups for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_documents d where d.id = document_id and d.workspace_id = app_library_tidy_backups.workspace_id));
drop policy library_classify_attempts_owner_all on public.app_library_classify_attempts;
create policy library_classify_attempts_owner_all on public.app_library_classify_attempts for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_documents d where d.id = document_id and d.workspace_id = app_library_classify_attempts.workspace_id));
drop policy ledger_auto_runs_owner_all on public.app_ledger_auto_runs;
create policy ledger_auto_runs_owner_all on public.app_ledger_auto_runs for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy ledger_auto_sources_owner_all on public.app_ledger_auto_sources;
create policy ledger_auto_sources_owner_all on public.app_ledger_auto_sources for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy record_overlaps_owner_all on public.app_record_overlaps;
create policy record_overlaps_owner_all on public.app_record_overlaps for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy call_personal_owner_all on public.app_call_personal;
create policy call_personal_owner_all on public.app_call_personal for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy library_folder_items_owner_all on public.app_library_folder_items;
create policy library_folder_items_owner_all on public.app_library_folder_items for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and exists ( select 1 from public.app_library_folders f join public.app_documents d on d.id = app_library_folder_items.document_id where f.id = app_library_folder_items.folder_id and f.workspace_id = app_library_folder_items.workspace_id and d.workspace_id = app_library_folder_items.workspace_id));
drop policy feed_rooms_owner_read on public.app_feed_rooms;
create policy feed_rooms_owner_read on public.app_feed_rooms for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy note_folders_owner_all on public.app_note_folders;
create policy note_folders_owner_all on public.app_note_folders for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy op_feature_read on public.app_call_personal;
create policy op_feature_read on public.app_call_personal as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('calls'))));
drop policy op_feature_read on public.app_feed_rooms;
create policy op_feature_read on public.app_feed_rooms as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))));
drop policy op_feature_read on public.app_todo_candidates;
create policy op_feature_read on public.app_todo_candidates as restrictive for select to authenticated
  using (source_kind <> 'telegram' or workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))));
drop policy app_family_notes_owner_select on public.app_family_notes;
create policy app_family_notes_owner_select on public.app_family_notes for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy app_family_notes_owner_update on public.app_family_notes;
create policy app_family_notes_owner_update on public.app_family_notes for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy op_feature_read on public.app_family_notes;
create policy op_feature_read on public.app_family_notes as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('family'))));
drop policy app_mcp_read_log_owner_select on public.app_mcp_read_log;
create policy app_mcp_read_log_owner_select on public.app_mcp_read_log for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy reading_items_owner_all on public.app_reading_items;
create policy reading_items_owner_all on public.app_reading_items for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and (business_area_id is null or private.app_space_in_workspace(business_area_id, workspace_id)));
drop policy memos_owner_select on public.app_memos;
create policy memos_owner_select on public.app_memos for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy memos_owner_update on public.app_memos;
create policy memos_owner_update on public.app_memos for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy memos_owner_delete on public.app_memos;
create policy memos_owner_delete on public.app_memos for delete to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy ai_usage_events_owner_read on public.app_ai_usage_events;
create policy ai_usage_events_owner_read on public.app_ai_usage_events for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy tg_archive_messages_owner_read on public.app_tg_archive_messages;
create policy tg_archive_messages_owner_read on public.app_tg_archive_messages for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy tg_archive_messages_feature_read on public.app_tg_archive_messages;
create policy tg_archive_messages_feature_read on public.app_tg_archive_messages as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))));
drop policy tg_archive_files_owner_read on public.app_tg_archive_files;
create policy tg_archive_files_owner_read on public.app_tg_archive_files for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
drop policy tg_archive_files_feature_read on public.app_tg_archive_files;
create policy tg_archive_files_feature_read on public.app_tg_archive_files as restrictive for select to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('telegram'))));
drop policy repeat_entries_owner_all on public.app_repeat_entries;
create policy repeat_entries_owner_all on public.app_repeat_entries for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id));
drop policy note_timeline_owner_all on public.app_note_timeline;
create policy note_timeline_owner_all on public.app_note_timeline for all to authenticated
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
     or (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity and relname in ('app_ai_usage_events','app_call_personal','app_documents','app_family_notes','app_feed_rooms','app_ledger_audit',
           'app_ledger_auto_runs','app_ledger_auto_sources','app_ledger_links','app_ledger_record_sources','app_ledger_records','app_ledger_sources',
           'app_library_classify_attempts','app_library_folder_items','app_library_folders','app_library_tidy_backups','app_mcp_read_log','app_meetings',
           'app_memos','app_note_folders','app_note_timeline','app_notes','app_reading_items','app_record_links',
           'app_record_overlaps','app_repeat_entries','app_suborganizations','app_tg_archive_files','app_tg_archive_messages','app_todo_candidates')) <> 30
     or (select count(*) from pg_policies where schemaname = 'public' and tablename in ('app_ai_usage_events','app_call_personal','app_documents','app_family_notes','app_feed_rooms','app_ledger_audit',
           'app_ledger_auto_runs','app_ledger_auto_sources','app_ledger_links','app_ledger_record_sources','app_ledger_records','app_ledger_sources',
           'app_library_classify_attempts','app_library_folder_items','app_library_folders','app_library_tidy_backups','app_mcp_read_log','app_meetings',
           'app_memos','app_note_folders','app_note_timeline','app_notes','app_reading_items','app_record_links',
           'app_record_overlaps','app_repeat_entries','app_suborganizations','app_tg_archive_files','app_tg_archive_messages','app_todo_candidates')) <> 55
     or (select count(*) from (values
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
           and p.roles = array['authenticated']::name[] and md5(replace(p.qual, 'public.', '')) = e.q and coalesce(md5(replace(p.with_check, 'public.', '')), 'none') = e.w) <> 40 then
    raise exception 'RLS_OWNER_ONCE_MAIN_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261220070000', 'rls_owner_once_main', array['40 policies on 30 tables recreated with the same name, command, role, kind and WITH CHECK so the owner or feature check in USING runs once per query; no function, table, column, grant, RLS switch or row change']);
commit;
