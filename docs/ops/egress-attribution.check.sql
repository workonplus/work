-- 요청 #4954: 나가는 데이터가 어디서 나오는지 가르는 확인(읽기만, 크기·줄 수·횟수만 — 기록 내용 없음). SQL Editor에서 하나씩 실행해 숫자만 이슈에 붙인다.

-- 1) 자동 백업이 켤 때마다 되풀이됐나: 켠 사람 수, 한 번에 읽는 양(어림), 한 표 20,000줄을 넘어 늘 실패할 표.
select (select count(*) from public.app_profiles where view_prefs #>> '{record_backup,auto}' = 'true') as auto_on,
  (sum(pg_table_size(relid)) / 1048576)::int as one_run_mb, coalesce(string_agg(relname || ' ' || n_live_tup, ', ') filter (where n_live_tup > 20000), '없음') as over_limit
from pg_stat_user_tables where schemaname = 'public' and relname in ('app_notes', 'app_note_folders', 'app_note_timeline', 'app_note_templates', 'app_note_prop_templates', 'app_note_boards', 'app_note_board_folders', 'app_note_board_links', 'app_note_board_texts', 'app_note_comments', 'app_memos', 'app_record_ties', 'app_suborganizations', 'app_suborganization_updates', 'app_business_records', 'app_org_key_people', 'app_dispute_stages', 'app_org_status_rows', 'app_business_now', 'app_bargaining_cases', 'app_bargaining_mandates', 'app_bargaining_ratifications', 'app_bargaining_case_files', 'app_bargaining_clauses', 'app_record_links', 'app_meetings', 'app_weekly_own_drafts', 'app_weekly_org_lines', 'app_weekly_org_summaries', 'app_journal_drafts', 'app_journal_next_week_sheets', 'app_pre_meeting_sheets', 'app_spaces', 'app_project_progress_updates', 'app_documents', 'app_library_folders', 'app_library_folder_items', 'app_repeat_tracks', 'app_repeat_entries', 'app_repeat_checks', 'app_diary_stars', 'app_body_measures', 'app_body_shapes', 'app_reading_items', 'app_reading_folders', 'app_news_folders', 'app_news_marks', 'app_read_ratings', 'app_blogs', 'app_blog_boards', 'app_blog_posts', 'app_ledger_records', 'app_ledger_topics', 'app_ledger_organizations', 'app_ledger_sources', 'app_ledger_record_sources', 'app_ledger_links', 'app_ledger_record_changes', 'app_ledger_fix_requests', 'app_ledger_imports', 'app_ledger_id_counters', 'app_ledger_candidates', 'app_ledger_audit', 'app_ledger_auto_runs', 'app_ledger_auto_sources', 'app_ledger_task_outbox', 'app_news_highlights', 'app_profiles');
-- 대시보드 Edge Functions › record-backup › Logs(또는 Invocations)에서 최근 7일 부름 수와 실패(5xx·546)를 함께 본다. 하루 몇 번씩 실패면 여기가 가장 큰 몫이다.

-- 2) 누가 어느 표를 몇 번, 얼마나 훑나. 하루 사이를 두고 두 번 돌려 뺀다(blocks x 8KB는 DB가 읽은 양이라 나간 양의 순위로만 본다).
select r.rolname, coalesce(substring(s.query from 'FROM "public"[.]"([a-z0-9_]+)"'), left(s.query, 50)) as target, sum(s.calls) as calls,
  (sum(s.shared_blks_hit + s.shared_blks_read) * 8 / 1024)::bigint as touched_mb
from extensions.pg_stat_statements s join pg_roles r on r.oid = s.userid
where r.rolname in ('authenticated', 'service_role', 'anon') and s.query like '%pgrst_source%' group by 1, 2 order by 4 desc limit 40;

-- 3) 목록 칸의 실제 크기(KB): 노트 글·서식, 업데이트 글, 자료 칸. 다음에 무엇을 뺄지 정한다.
select kind, count(*) as n, (sum(octet_length(raw_text)) / 1024)::int as text_kb, (sum(octet_length(doc::text)) / 1024)::int as doc_kb, (sum(octet_length(metadata::text) + octet_length(attachments::text)) / 1024)::int as meta_kb
from public.app_notes group by 1 order by 4 desc nulls last;
select count(*) as n, (sum(octet_length(description)) / 1024)::int as desc_kb, (sum(octet_length(classification_note)) / 1024)::int as note_kb, (sum(octet_length(field_origin::text)) / 1024)::int as origin_kb,
  (sum(octet_length(previous_files::text)) / 1024)::int as previous_kb, (sum(octet_length(drive_url)) / 1024)::int as url_kb from public.app_documents;
