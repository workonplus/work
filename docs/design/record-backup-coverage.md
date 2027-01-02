# 내 기록 백업 — 표 전수표와 되살리기 시험 (요청 #4518)

2026-12-24 기준. 저장소 migration이 `public.app_*`로 만든(지우지 않은) 표를 기계로 모아 백업 목록(`supabase/functions/record-backup/model.mjs`)과 견줬다. 운영 DB는 보지 않았다(표 이름만, 줄 수·내용 없음).

## 1. 숫자

| 구분 | 표 수 |
| --- | --- |
| 저장소 migration이 만든 `public.app_*` 표 | 239 |
| 백업에 담김(이 가운데) | 62 |
| 담지 않는 까닭이 적힘(NOT_BACKED) | 4 |
| 아직 정하지 않은 옛 표 | 172 (+ 운영에 없는 옛 개인 텔레그램 요약 표 1 — 격리 시험이 이름 쓰기를 막아 목록에 적지 않음) |

백업 목록에는 이 밖에 `public.` 없이 처음 만들어진 바탕 표(노트·사업 보고·담당조직·자료 목록 등)가 더 있다 — 그 표들은 목록에 있으므로 담긴다.

## 2. 요청이 꼽은 기록은 담기는가

| 기록 | 백업 종류(`CATEGORIES` key) | 담는 표 |
| --- | --- | --- |
| 원장(대체됨 포함) | `ledger` | `app_ledger_*` 15개 전부 — 상태로 거르지 않고 줄 전부(대체됨·폐기 포함), 바뀐 기록(`app_ledger_record_changes`)·감사 기록 포함. 시험 '원장 표는 전부 백업 ledger 묶음에 있다'가 지킨다 |
| 노트·업데이트(잊지 말기) | `notes` | `app_notes`(업데이트·일기 줄도 이 표) · 폴더 · 날짜 기록 · 틀 · 보드 4개 · 댓글 · 메모 · 연결 |
| 조직 기록 | `reports` | `app_suborganizations` · `app_suborganization_updates` · 주요 인물 · 쟁의 단계 · 현황 · 교섭 4개 |
| 사업 기록 | `reports`·`projects` | `app_business_records` · `app_business_now` · `app_spaces` · `app_project_progress_updates` |
| 사업 보고·주간 보고 | `meetings` | `app_meetings` · 주간 보고 초안 3개 · 일지 초안 · 준비 한 장 2개 |

요청이 꼽은 다섯(원장·노트·업데이트·조직 기록·사업 기록)은 모두 담긴다. 빠진 것은 3절의 ★ 묶음(사용자가 만든 설정·고침류)에서 정한다.

### 2-1. 그 뒤 더한 종류

- **휴식**(`mind`, 2026-12-25 사용자 결정): `app_mind_pauses`(잠깐 멈춤) · `app_mind_controls`(두 칸 적기) · `app_mind_moods`(하루 낱말) · `app_mind_texts`(내 말·담은 말·내 구절·오늘 마음 낱말, 지운 기본 예시 표시까지 — 이슈 #5215). 가족 기록과 같은 모양 — 기본 꺼짐이라 고를 때만 담고 매주 자동 백업에는 들어가지 않는다. 전체 기능(`full_app`) 작업공간에만 보인다. 알림 켬 설정(`app_mind_prefs`)은 담지 않는다. 이 칸의 [모두 삭제]는 이미 만든 드라이브 백업 파일을 지우지 않는다(날짜 폴더는 4주 뒤 휴지통).

- **사진 설명**(`life` 묶음, 2027-01-02, 이슈 #5643): `app_photo_descs`(원드라이브·폰 사진에 쓴 글). 구글 드라이브 사진의 설명은 드라이브 파일에 있어 담지 않는다. 사진은 번호로만 적히고 파일 이름은 없다.

## 3. 아직 정하지 않은 옛 표 (어림 분류)

이름으로 가른 어림이다. ★ 묶음만 사용자 결정이 필요하고(담을지), 나머지는 까닭을 NOT_BACKED로 옮겨 적으면 된다(따로 PR).

### ★사용자가 만든 설정·고침 — 담을지 정할 후보 — 59개

`app_ai_feedback` · `app_calendar_report_plans` · `app_calendar_work_refs` · `app_call_contact_choice` · `app_call_contact_ref` · `app_call_edits` · `app_cloud_stars` · `app_collab_groups` · `app_collab_invites` · `app_collab_join_requests` · `app_collab_members` · `app_document_date_fixes` · `app_feed_body_edits` · `app_feed_entity_fixes` · `app_feed_folders` · `app_feed_reads` · `app_feed_rooms` · `app_feed_summary_edits` · `app_feedback` · `app_feedback_photos` · `app_folder_prefs` · `app_home_day_picks` · `app_journal_memorable` · `app_journal_memorable_picks` · `app_mcp_settings` · `app_news_keywords` · `app_news_reads` · `app_note_related_hidden` · `app_note_share_pages` · `app_now_interests` · `app_outside_article_marks` · `app_outside_marks` · `app_outside_reads` · `app_outside_sources` · `app_outside_summary_fixes` · `app_outside_title_fixes` · `app_photo_info_edits` · `app_photo_people` · `app_photo_tag_items` · `app_photo_tags` · `app_photo_word_fixes` · `app_photo_word_skips` · `app_reference_bundles` · `app_report_line_marks` · `app_share_page_html` · `app_share_page_links` · `app_share_page_media` · `app_share_pages` · `app_suborganization_dispute_stages` · `app_task_attachments` · `app_tg_contacts` · `app_todo_ask_rooms` · `app_todo_feedback` · `app_todo_not_mine` · `app_todo_rules` · `app_update_news_reads` · `app_waiting_items` · `app_weekly_exec_requests` · `app_weekly_forms`

### 원본이 다른 곳에 있거나 다시 만들어지는 색인·요약·수집물 — 45개

`app_ask_answers` · `app_cloud_items` · `app_document_briefs` · `app_feed_bodies` · `app_feed_days` · `app_feed_room_days` · `app_gdrive_folders` · `app_gdrive_photos` · `app_meeting_recording_meetings` · `app_meeting_recordings` · `app_news_days` · `app_news_items` · `app_news_now_details` · `app_news_now_signals` · `app_now_details` · `app_now_signals` · `app_onedrive_folders` · `app_onedrive_photos` · `app_org_key_people_briefs` · `app_outside_now_details` · `app_outside_now_signals` · `app_outside_posts` · `app_outside_seen` · `app_outside_sentences` · `app_photo_alikes` · `app_photo_clusters` · `app_photo_faces` · `app_photo_looks` · `app_photo_words` · `app_project_public_blocks` · `app_project_publications` · `app_record_overlaps` · `app_report_area_fills` · `app_report_round_fills` · `app_report_snapshots` · `app_share_page_slugs` · `app_tg_archive_files` · `app_tg_archive_messages` · `app_tg_day_senders` · `app_tg_send_candidates` · `app_tg_send_items` · `app_tg_send_sessions` · `app_tg_senders` · `app_tg_sends` · `app_todo_candidates`

### 실행 기록·작업표(다시 생김) — 38개

`app_account_delete_runs` · `app_ai_cost_entries` · `app_ai_external_usage` · `app_ai_usage_events` · `app_call_edit_history` · `app_cloud_job_uploads` · `app_cloud_jobs` · `app_cloud_sync` · `app_collab_join_attempts` · `app_collab_member_log` · `app_csp_reports` · `app_feed_jobs` · `app_feed_pulls` · `app_feed_runs` · `app_feed_summary_edit_history` · `app_gdrive_sync` · `app_journal_memorable_runs` · `app_library_classify_attempts` · `app_library_mirror_leases` · `app_library_move_log` · `app_library_tidy_attempts` · `app_mcp_read_log` · `app_mcp_write_before` · `app_mcp_write_log` · `app_meeting_join_jobs` · `app_meeting_server_jobs` · `app_meeting_transcribe_jobs` · `app_phone_trash_log` · `app_push_log` · `app_record_note_backfill_runs` · `app_record_note_pending` · `app_record_note_sync_marks` · `app_record_note_top_blank_runs` · `app_report_area_fill_runs` · `app_report_series_runs` · `app_todo_radar_state` · `app_work_note_pending` · `app_work_note_trash_marks`

### 한 번 정리의 사본·대응표 — 6개

`app_cleanup_s71_40_orgs` · `app_cleanup_s71_40_profiles` · `app_library_tidy_backups` · `app_news_id_map` · `app_outside_id_map` · `app_report_series_backup`

### 모두가 같이 보는 공용 자료(내 기록 아님) — 10개

`app_food_ref` · `app_news_article_bodies` · `app_news_articles` · `app_outside_article_bodies` · `app_outside_article_sentences` · `app_outside_articles` · `app_release_notes` · `app_update_news` · `app_update_news_start` · `app_weather_days`

### 비밀값·권한·잠금(담지 않음이 맞음) — 14개

`app_auth_handoff_consumptions` · `app_cron_keys` · `app_drive_connection_clients` · `app_drive_connections` · `app_drive_folder_locks` · `app_feature_locks` · `app_mcp_clients` · `app_note_folder_locks` · `app_onedrive_connections` · `app_operator_features` · `app_push_devices` · `app_workspace_ai_caps` · `app_workspace_signup` · `app_workspace_signup_allow`

## 4. 되살리기 시험

- 자동 시험 `tests/record-backup-restore.test.mjs`: 백업 목록의 모든 표를 가짜 자료(쉼표·따옴표·줄바꿈·표 계산식 모양·빈 값·JSON·줄마다 다른 칸)로 내보냈다가 다시 읽어 표마다 줄 수·칸·값이 같은지 본다. 운영 DB·드라이브는 쓰지 않는다.
- 읽개 `scripts/ops/record-backup-restore.mjs <날짜 폴더>`: 내려받은 백업 폴더의 표별 줄 수(숫자만)를 낸다. 실제 백업으로 하는 확인(드라이브에서 폴더를 내려받아 이 읽개로 센 수와 화면이 알린 건수 견주기)은 CC·사용자 몫으로 남는다.
- DB 통째 백업(비공개 저장소, 매일)의 되살리기는 `.github/workflows/db-restore-test.yml`이 매달 빈 PostgreSQL에 되살려 표별 줄 수를 견준다(이미 있음).

### 되살릴 때 알려진 한계 (CSV)

- 빈 값(null)과 빈 글이 구별되지 않는다(둘 다 빈 칸). 숫자·참거짓·JSON은 글자로 오므로 DB에 넣을 때 칸 종류로 바꿔야 한다.
- 표 계산식 막이(`'`)는 읽개가 걷는다. 원래 글이 `'=`처럼 시작하면 그 `'`도 걷힌다(구별 못 함 — 드묾).
- 한 표 20,000줄을 넘으면 잘린 백업을 만들지 않고 실패한다(기존 동작).
- 파일 원본(자료실·사진)은 백업에 없다 — 원본은 사용자 드라이브에 있다.
