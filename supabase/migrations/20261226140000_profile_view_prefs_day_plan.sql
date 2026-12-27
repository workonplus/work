begin;
-- 시작 전 준비·퇴근 전 정리(DAY-열고닫기, 사용자 결정 2026-12-24 '추천안 전부', docs/design/approved/day-open-close.md):
--   아침에 고른 꼭 할 것 셋, 저녁에 하루를 닫은 때·넘긴 일·내일 첫 일을 내 프로필 화면 기억(view_prefs)에 둔다(기기 저장 없음). 그 칸(day_plan)을 검사가 받게 한다.
-- 바뀌는 것: 화면 기억 검사(app_profiles_view_prefs_check)에 칸 이름 day_plan 하나와 그 모양 규칙만 더한다. 허용 값 넓히기만.
--   다른 칸 규칙·전체 한도 16000바이트는 20261221170000 profile_view_prefs_forget_seen 판 그대로(지우고 같은 이름으로 다시 만듦). 기존 행은 고쳐 쓰지 않는다.
--   더하기: 운영자 작업공간 전용 문 — 판정 private.app_day_plan_allowed(uuid) 한 곳 + 트리거 app_profiles_day_plan_gate(허용 표 full_app 줄이 없으면 day_plan 쓰기 거절)
--   + 화면이 입구를 그릴지 묻는 public.app_day_plan_on()(로그인한 자신만, 참/거짓).
-- 권한: 정책·RLS·새 열·외래 키 변경 없음. 새 함수 셋의 실행권 회수와 app_day_plan_on의 authenticated 실행권 하나뿐(anon·PUBLIC 없음). 프로필 정책은 task12a 두 개 그대로(내 행만). 쓰기를 더 좁히기만 한다.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"으로만 한다(이 브랜치는 적용 직전 정지).
-- 앞 단계: 20261221170000_profile_view_prefs_forget_seen 기록이 있어야 한다(없으면 멈춘다). 그 뒤 다른 화면 기억 단계가 먼저 들어가면 사전 확인에서 멈추므로 그 판 위로 다시 줄 세운다.
-- 짝: docs/20261226140000_profile_view_prefs_day_plan.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_profiles in access exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226140000')
     or (select count(*) from supabase_migrations.schema_migrations
         where version = '20261221170000' and name = 'profile_view_prefs_forget_seen') <> 1
     or exists (select 1 from supabase_migrations.schema_migrations where version > '20261221170000' and name like 'profile_view_prefs%')
     or (select count(*) from pg_constraint where conrelid = 'public.app_profiles'::regclass and conname = 'app_profiles_view_prefs_check'
         and contype = 'c' and convalidated) <> 1
     or (select count(*) from information_schema.check_constraints
         where constraint_schema = 'public' and constraint_name = 'app_profiles_view_prefs_check'
           and check_clause ~ 'forget_seen' and check_clause ~ 'upcoming_done' and check_clause ~ '<= 16000' and check_clause ~ '"plants"' and check_clause ~ '"wardrobe"'
           and check_clause !~ 'day_plan') <> 1
     or (select count(*) from pg_attribute
         where attrelid = 'public.app_profiles'::regclass and not attisdropped and attname = 'view_prefs') <> 1
     or exists (select 1 from pg_class where oid = 'public.app_profiles'::regclass and not relrowsecurity)
     or exists (select 1 from pg_class where oid = 'public.app_profiles'::regclass and relacl::text ~ '(^|[{,])(anon)?=')
     or to_regprocedure('private.app_profile_day_plan_gate()') is not null or to_regprocedure('private.app_day_plan_allowed(uuid)') is not null or to_regprocedure('public.app_day_plan_on()') is not null
     or to_regprocedure('auth.uid()') is null
     or exists (select 1 from pg_trigger where tgrelid = 'public.app_profiles'::regclass and tgname = 'app_profiles_day_plan_gate')
     or to_regclass('public.app_operator_features') is null or to_regclass('public.app_workspace_members') is null
     or (select count(*) from pg_policy where polrelid = 'public.app_profiles'::regclass) <> 2
     or (select count(*) from pg_catalog.pg_policies
         where schemaname = 'public' and tablename = 'app_profiles' and policyname = 'task12a_owner_all'
           and permissive = 'PERMISSIVE' and cmd = 'ALL' and roles = array['authenticated']::name[]) <> 1
     or (select count(*) from pg_catalog.pg_policies
         where schemaname = 'public' and tablename = 'app_profiles' and policyname = 'task12a_profile_self_select'
           and permissive = 'PERMISSIVE' and cmd = 'SELECT' and roles = array['authenticated']::name[]) <> 1 then
    raise exception 'PROFILE_VIEW_PREFS_DAY_PLAN_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_profiles drop constraint app_profiles_view_prefs_check;
alter table public.app_profiles
  add constraint app_profiles_view_prefs_check check (
    -- 시작 전 준비·퇴근 전 정리(day_plan) 한 칸만 더함. 전체 한도 16000과 다른 칸 규칙은 20261221170000 profile_view_prefs_forget_seen 그대로.
    case
      when view_prefs is null then true
      when jsonb_typeof(view_prefs) <> 'object' then false
      else
        octet_length(view_prefs::text) <= 16000
        and not jsonb_path_exists(view_prefs, 'strict $.keyvalue() ? (!(@.key == "theme" || @.key == "nav_collapsed" || @.key == "calendar_view" || @.key == "home_quick_mode" || @.key == "note_folder" || @.key == "split_ratio" || @.key == "collect_hidden_on" || @.key == "report_view" || @.key == "menu_layout" || @.key == "home_cards" || @.key == "photo_cols" || @.key == "photo_cols_wide" || @.key == "diary_view" || @.key == "diary_onedrive" || @.key == "photo_view" || @.key == "quiet_weeks" || @.key == "note_view" || @.key == "note_boards" || @.key == "note_board" || @.key == "photo_hint" || @.key == "photo_sources" || @.key == "org_tab" || @.key == "tg_view" || @.key == "phone_folders_off" || @.key == "album_view" || @.key == "now_tab" || @.key == "link_hidden_on" || @.key == "ed_more" || @.key == "phone_folders_known" || @.key == "col_widths" || @.key == "photo_sources_phone" || @.key == "photo_sources_pc" || @.key == "photo_level" || @.key == "report_period" || @.key == "files_sources" || @.key == "files_dest_recent" || @.key == "files_two" || @.key == "note_sort" || @.key == "photo_zoom" || @.key == "org_order" || @.key == "report_calendar" || @.key == "news_tab" || @.key == "news_font" || @.key == "files_look" || @.key == "recent_folded" || @.key == "files_panes" || @.key == "box_shut" || @.key == "files_tree" || @.key == "files_pins" || @.key == "files_last" || @.key == "category_roles" || @.key == "org_row_order" || @.key == "library_two" || @.key == "biz_week_open" || @.key == "note_zoom" || @.key == "record_backup" || @.key == "home_off" || @.key == "drive_import_folder" || @.key == "files_sort" || @.key == "note_blocks" || @.key == "row_size" || @.key == "note_list_sort" || @.key == "note_cols" || @.key == "files_prev_shut" || @.key == "brief_sort" || @.key == "note_board_bg" || @.key == "brief_lens" || @.key == "share_folder" || @.key == "pick_tone" || @.key == "note_open" || @.key == "rec_size" || @.key == "split_shut" || @.key == "forget_shut" || @.key == "phone_folders_new" || @.key == "resurface" || @.key == "voice_dest" || @.key == "voice_auto" || @.key == "ed_grips_off" || @.key == "upcoming_done" || @.key == "forget_seen" || @.key == "day_plan"))')
        and case when not (view_prefs ? 'theme') then true
              else jsonb_typeof(view_prefs -> 'theme') = 'string' and view_prefs ->> 'theme' in ('olive', 'khaki', 'army', 'beige', 'sage', 'mocha', 'navy', 'ink', 'teal', 'lavender', 'sky', 'mint', 'coral', 'lemon', 'red') end
        and case when not (view_prefs ? 'nav_collapsed') then true
              else jsonb_typeof(view_prefs -> 'nav_collapsed') = 'boolean' end
        and case when not (view_prefs ? 'calendar_view') then true
              else jsonb_typeof(view_prefs -> 'calendar_view') = 'string' and view_prefs ->> 'calendar_view' in ('list', 'week', 'month') end
        and case when not (view_prefs ? 'home_quick_mode') then true
              else jsonb_typeof(view_prefs -> 'home_quick_mode') = 'string' and view_prefs ->> 'home_quick_mode' in ('update', 'task') end
        and case when not (view_prefs ? 'note_folder') then true
              when jsonb_typeof(view_prefs -> 'note_folder') <> 'string' then false
              else jsonb_path_exists(view_prefs, 'lax $.note_folder ? (@ like_regex "^(all|none|f:[^[:cntrl:]]{1,20})$")') end
        and case when not (view_prefs ? 'split_ratio') then true
              when jsonb_typeof(view_prefs -> 'split_ratio') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.split_ratio.keyvalue() ? (!(@.key == "tasks" || @.key == "projects" || @.key == "team" || @.key == "reports" || @.key == "telegram" || @.key == "calls" || @.key == "refs" || @.key == "reports3" || @.key == "photos" || @.key == "arsenal" || @.key == "notes" || @.key == "noteboard" || @.key == "now" || @.key == "files" || @.key == "library" || @.key == "reading" || @.key == "brief" || @.key == "plants" || @.key == "wardrobe"))')
               and not jsonb_path_exists(view_prefs, 'strict $.split_ratio.* ? (@.type() != "number" || @ <= 0 || @ >= 1)') end
        and case when not (view_prefs ? 'report_view') then true
              else jsonb_typeof(view_prefs -> 'report_view') = 'string' and view_prefs ->> 'report_view' in ('list', 'calendar', 'photo') end
        and case when not (view_prefs ? 'collect_hidden_on') then true
              when jsonb_typeof(view_prefs -> 'collect_hidden_on') <> 'string' then false
              else jsonb_path_exists(view_prefs, 'lax $.collect_hidden_on ? (@ like_regex "^[0-9]{4}-[0-9]{2}-[0-9]{2}$")') end
        and case when not (view_prefs ? 'menu_layout') then true
              when jsonb_typeof(view_prefs -> 'menu_layout') <> 'object' then false
              when jsonb_typeof(view_prefs -> 'menu_layout' -> 'bar') is distinct from 'array'
                or jsonb_typeof(view_prefs -> 'menu_layout' -> 'rest') is distinct from 'array' then false
              else jsonb_array_length(view_prefs -> 'menu_layout' -> 'bar') <= 6
               and jsonb_array_length(view_prefs -> 'menu_layout' -> 'rest') <= 24
               and not jsonb_path_exists(view_prefs, 'strict $.menu_layout.keyvalue() ? (!(@.key == "bar" || @.key == "rest"))')
               and not jsonb_path_exists(view_prefs, 'strict $.menu_layout.bar[*] ? (@.type() != "string" || !(@ like_regex "^[a-z][a-z0-9_-]{0,29}$"))')
               and not jsonb_path_exists(view_prefs, 'strict $.menu_layout.rest[*] ? (@.type() != "string" || !(@ like_regex "^[a-z][a-z0-9_-]{0,29}$"))') end
        and case when not (view_prefs ? 'home_cards') then true
              when jsonb_typeof(view_prefs -> 'home_cards') <> 'array' then false
              else jsonb_array_length(view_prefs -> 'home_cards') <= 24
               and not jsonb_path_exists(view_prefs, 'strict $.home_cards[*] ? (@.type() != "string" || !(@ like_regex "^[a-z][a-z0-9_-]{0,29}$"))') end
        and case when not (view_prefs ? 'photo_cols') then true
              else jsonb_typeof(view_prefs -> 'photo_cols') = 'number' and view_prefs ->> 'photo_cols' in ('2', '3', '4', '6') end
        and case when not (view_prefs ? 'photo_cols_wide') then true
              else jsonb_typeof(view_prefs -> 'photo_cols_wide') = 'number' and view_prefs ->> 'photo_cols_wide' in ('6', '8', '10') end
        and case when not (view_prefs ? 'diary_view') then true
              else jsonb_typeof(view_prefs -> 'diary_view') = 'string' and view_prefs ->> 'diary_view' in ('calendar', 'list') end
        and case when not (view_prefs ? 'diary_onedrive') then true
              else jsonb_typeof(view_prefs -> 'diary_onedrive') = 'boolean' end
        and case when not (view_prefs ? 'photo_view') then true
              when jsonb_typeof(view_prefs -> 'photo_view') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.photo_view.keyvalue() ? (!(@.key == "filter" || @.key == "cols" || @.key == "sort" || @.key == "burst"))')
               and (not (view_prefs -> 'photo_view' ? 'filter')
                 or (jsonb_typeof(view_prefs -> 'photo_view' -> 'filter') = 'string'
                   and view_prefs -> 'photo_view' ->> 'filter' in ('all', 'star', 'video', 'shot')))
               and (not (view_prefs -> 'photo_view' ? 'cols')
                 or (jsonb_typeof(view_prefs -> 'photo_view' -> 'cols') = 'number'
                   and view_prefs -> 'photo_view' ->> 'cols' in ('3', '4', '5', '6', '7', '8', '9', '10', '11', '12')))
               and (not (view_prefs -> 'photo_view' ? 'sort')
                 or (jsonb_typeof(view_prefs -> 'photo_view' -> 'sort') = 'string'
                   and view_prefs -> 'photo_view' ->> 'sort' in ('taken_desc', 'taken_asc', 'uploaded_desc', 'name_asc', 'size_desc', 'duration_desc')))
               and (not (view_prefs -> 'photo_view' ? 'burst')
                 or jsonb_typeof(view_prefs -> 'photo_view' -> 'burst') = 'boolean') end
        and case when not (view_prefs ? 'quiet_weeks') then true
              else jsonb_typeof(view_prefs -> 'quiet_weeks') = 'number' and view_prefs ->> 'quiet_weeks' in ('0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12') end
        and case when not (view_prefs ? 'note_view') then true
              else jsonb_typeof(view_prefs -> 'note_view') = 'string' and view_prefs ->> 'note_view' in ('folder', 'list', 'board') end
        and case when not (view_prefs ? 'note_boards') then true
              when jsonb_typeof(view_prefs -> 'note_boards') <> 'array' then false
              when jsonb_array_length(view_prefs -> 'note_boards') > 12 then false
              when jsonb_path_exists(view_prefs, 'strict $.note_boards[*] ? (@.type() != "object")') then false
              else not jsonb_path_exists(view_prefs, 'strict $.note_boards[*].keyvalue() ? (!(@.key == "id" || @.key == "name"))')
               and jsonb_array_length(jsonb_path_query_array(view_prefs, 'lax $.note_boards[*] ? (@.id.type() == "string" && @.id like_regex "^b[0-9a-z]{6,12}$" && @.name.type() == "string" && @.name like_regex "^[^[:cntrl:]]{1,20}$")'))
                   = jsonb_array_length(view_prefs -> 'note_boards') end
        and case when not (view_prefs ? 'note_board') then true
              when jsonb_typeof(view_prefs -> 'note_board') <> 'string' then false
              else jsonb_path_exists(view_prefs, 'lax $.note_board ? (@ like_regex "^(all|b[0-9a-z]{6,12})$")') end
        and case when not (view_prefs ? 'photo_hint') then true
              else jsonb_typeof(view_prefs -> 'photo_hint') = 'number' and view_prefs ->> 'photo_hint' in ('0', '1', '2', '3', '4', '5', '6', '7', '8', '9') end
        and case when not (view_prefs ? 'photo_sources') then true
              when jsonb_typeof(view_prefs -> 'photo_sources') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.photo_sources.keyvalue() ? (!(@.key == "onedrive" || @.key == "gdrive" || @.key == "phone"))')
               and not jsonb_path_exists(view_prefs, 'strict $.photo_sources.* ? (@.type() != "boolean")') end
        and case when not (view_prefs ? 'org_tab') then true
              else jsonb_typeof(view_prefs -> 'org_tab') = 'string' and view_prefs ->> 'org_tab' in ('log', 'table') end
        and case when not (view_prefs ? 'tg_view') then true
              else jsonb_typeof(view_prefs -> 'tg_view') = 'string' and view_prefs ->> 'tg_view' in ('day', 'room') end
        and case when not (view_prefs ? 'phone_folders_off') then true
              when jsonb_typeof(view_prefs -> 'phone_folders_off') <> 'array' then false
              else jsonb_array_length(view_prefs -> 'phone_folders_off') <= 80
               and not jsonb_path_exists(view_prefs, 'strict $.phone_folders_off[*] ? (@.type() != "string" || !(@ like_regex "^[^[:cntrl:]]{0,255}$"))') end
        and case when not (view_prefs ? 'album_view') then true
              else jsonb_typeof(view_prefs -> 'album_view') = 'string' and view_prefs ->> 'album_view' in ('card', 'thumb', 'line') end
        and case when not (view_prefs ? 'now_tab') then true
              else jsonb_typeof(view_prefs -> 'now_tab') = 'string' and view_prefs ->> 'now_tab' in ('outside', 'news', 'saved', 'search') end
        and case when not (view_prefs ? 'link_hidden_on') then true
              when jsonb_typeof(view_prefs -> 'link_hidden_on') <> 'string' then false
              else jsonb_path_exists(view_prefs, 'lax $.link_hidden_on ? (@ like_regex "^[0-9]{4}-[0-9]{2}-[0-9]{2}$")') end
        and case when not (view_prefs ? 'ed_more') then true
              else jsonb_typeof(view_prefs -> 'ed_more') = 'boolean' end
        and case when not (view_prefs ? 'phone_folders_known') then true
              when jsonb_typeof(view_prefs -> 'phone_folders_known') <> 'array' then false
              else jsonb_array_length(view_prefs -> 'phone_folders_known') <= 120
               and not jsonb_path_exists(view_prefs, 'strict $.phone_folders_known[*] ? (@.type() != "string" || !(@ like_regex "^[0-9a-f]{8}$"))') end
        and case when not (view_prefs ? 'col_widths') then true
              when jsonb_typeof(view_prefs -> 'col_widths') <> 'object' then false
              when jsonb_path_exists(view_prefs, 'strict $.col_widths.* ? (@.type() != "object")') then false
              else jsonb_array_length(jsonb_path_query_array(view_prefs, 'strict $.col_widths.keyvalue().key')) <= 12
               and not jsonb_path_exists(view_prefs, 'strict $.col_widths.keyvalue() ? (!(@.key like_regex "^[a-z][a-z0-9_]{0,19}$"))')
               and not jsonb_path_exists(view_prefs, 'strict $.col_widths.*.keyvalue() ? (!(@.key like_regex "^[a-z][a-z0-9_]{0,19}$") || @.value.type() != "number" || @.value < 40 || @.value > 800)') end
        and case when not (view_prefs ? 'photo_sources_phone') then true
              when jsonb_typeof(view_prefs -> 'photo_sources_phone') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.photo_sources_phone.keyvalue() ? (!(@.key == "onedrive" || @.key == "gdrive" || @.key == "phone"))')
               and not jsonb_path_exists(view_prefs, 'strict $.photo_sources_phone.* ? (@.type() != "boolean")') end
        and case when not (view_prefs ? 'photo_sources_pc') then true
              when jsonb_typeof(view_prefs -> 'photo_sources_pc') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.photo_sources_pc.keyvalue() ? (!(@.key == "onedrive" || @.key == "gdrive" || @.key == "phone"))')
               and not jsonb_path_exists(view_prefs, 'strict $.photo_sources_pc.* ? (@.type() != "boolean")') end
        and case when not (view_prefs ? 'photo_level') then true
              else jsonb_typeof(view_prefs -> 'photo_level') = 'string' and view_prefs ->> 'photo_level' in ('year', 'month', 'day') end
        and case when not (view_prefs ? 'report_period') then true
              when jsonb_typeof(view_prefs -> 'report_period') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.report_period.keyvalue() ? (!(@.key == "mode" || @.key == "from" || @.key == "to"))')
               and jsonb_typeof(view_prefs -> 'report_period' -> 'mode') is not distinct from 'string'
               and view_prefs -> 'report_period' ->> 'mode' in ('all', 'week', 'range')
               and case when view_prefs -> 'report_period' ->> 'mode' = 'range'
                     then jsonb_typeof(view_prefs -> 'report_period' -> 'from') is not distinct from 'string'
                      and jsonb_typeof(view_prefs -> 'report_period' -> 'to') is not distinct from 'string'
                      and coalesce(view_prefs -> 'report_period' ->> 'from' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', false)
                      and coalesce(view_prefs -> 'report_period' ->> 'to' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', false)
                      and (view_prefs -> 'report_period' ->> 'from') <= (view_prefs -> 'report_period' ->> 'to')
                     else not (view_prefs -> 'report_period' ? 'from') and not (view_prefs -> 'report_period' ? 'to') end end
        and case when not (view_prefs ? 'files_sources') then true
              when jsonb_typeof(view_prefs -> 'files_sources') <> 'object' then false
              when jsonb_path_exists(view_prefs, 'strict $.files_sources.keyvalue() ? (!(@.key == "app" || @.key == "phone" || @.key == "pc"))') then false
              when jsonb_path_exists(view_prefs, 'strict $.files_sources.* ? (@.type() != "object")') then false
              else not jsonb_path_exists(view_prefs, 'strict $.files_sources.*.keyvalue() ? (!(@.key == "od" || @.key == "gd"))')
               and not jsonb_path_exists(view_prefs, 'strict $.files_sources.*.* ? (@.type() != "boolean")') end
        and case when not (view_prefs ? 'files_dest_recent') then true
              when jsonb_typeof(view_prefs -> 'files_dest_recent') <> 'array' then false
              when jsonb_array_length(view_prefs -> 'files_dest_recent') > 3 then false
              when jsonb_path_exists(view_prefs, 'strict $.files_dest_recent[*] ? (@.type() != "object")') then false
              else not jsonb_path_exists(view_prefs, 'strict $.files_dest_recent[*].keyvalue() ? (!(@.key == "source" || @.key == "id" || @.key == "name"))')
               and jsonb_array_length(jsonb_path_query_array(view_prefs, 'lax $.files_dest_recent[*] ? (@.source.type() == "string" && (@.source == "od" || @.source == "gd") && @.id.type() == "string" && @.id like_regex "^[A-Za-z0-9!_.-]{0,120}$" && @.name.type() == "string" && @.name like_regex "^[^[:cntrl:]]{1,40}$")'))
                   = jsonb_array_length(view_prefs -> 'files_dest_recent') end
        and case when not (view_prefs ? 'files_two') then true
              when jsonb_typeof(view_prefs -> 'files_two') <> 'object' then false
              when jsonb_path_exists(view_prefs, 'strict $.files_two.keyvalue() ? (!(@.key == "app" || @.key == "phone" || @.key == "pc"))') then false
              when jsonb_path_exists(view_prefs, 'strict $.files_two.* ? (@.type() != "object")') then false
              else not jsonb_path_exists(view_prefs, 'strict $.files_two.*.keyvalue() ? (!(@.key == "fold" || @.key == "wide" || @.key == "narrow"))')
               and not jsonb_path_exists(view_prefs, 'strict $.files_two.*.* ? (@.type() != "boolean")') end
        and case when not (view_prefs ? 'note_sort') then true
              else jsonb_typeof(view_prefs -> 'note_sort') = 'string' and view_prefs ->> 'note_sort' in ('changed', 'manual') end
        and case when not (view_prefs ? 'photo_zoom') then true
              when jsonb_typeof(view_prefs -> 'photo_zoom') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.photo_zoom.keyvalue() ? (!(@.key == "app" || @.key == "phone" || @.key == "pc"))')
               and not jsonb_path_exists(view_prefs, 'strict $.photo_zoom.* ? (@.type() != "string" || !(@ == "year" || @ == "month" || @ == "day"))') end
        and case when not (view_prefs ? 'org_order') then true
              when jsonb_typeof(view_prefs -> 'org_order') <> 'object' then false
              when jsonb_path_exists(view_prefs, 'strict $.org_order.keyvalue() ? (!(@.key == "groups" || @.key == "hidden"))') then false
              when jsonb_typeof(view_prefs -> 'org_order' -> 'groups') is distinct from 'array'
                or jsonb_typeof(view_prefs -> 'org_order' -> 'hidden') is distinct from 'array' then false
              when jsonb_array_length(view_prefs -> 'org_order' -> 'groups') > 12
                or jsonb_array_length(view_prefs -> 'org_order' -> 'hidden') > 40 then false
              when jsonb_path_exists(view_prefs, 'strict $.org_order.hidden[*] ? (@.type() != "string" || !(@ like_regex "^[^[:cntrl:]]{1,60}$"))') then false
              when jsonb_path_exists(view_prefs, 'strict $.org_order.groups[*] ? (@.type() != "object")') then false
              when jsonb_path_exists(view_prefs, 'strict $.org_order.groups[*].keyvalue() ? (!(@.key == "name" || @.key == "orgs"))') then false
              when jsonb_array_length(jsonb_path_query_array(view_prefs, 'strict $.org_order.groups[*] ? (exists(@.name) && exists(@.orgs))'))
                   <> jsonb_array_length(view_prefs -> 'org_order' -> 'groups') then false
              when jsonb_path_exists(view_prefs, 'strict $.org_order.groups[*] ? (@.name.type() != "string" || !(@.name like_regex "^[^[:cntrl:]]{1,20}$") || @.orgs.type() != "array" || @.orgs.size() > 40)') then false
              else not jsonb_path_exists(view_prefs, 'strict $.org_order.groups[*].orgs[*] ? (@.type() != "string" || !(@ like_regex "^[^[:cntrl:]]{1,60}$"))') end
        and case when not (view_prefs ? 'report_calendar') then true
              when jsonb_typeof(view_prefs -> 'report_calendar') <> 'string' then false
              else jsonb_path_exists(view_prefs, 'lax $.report_calendar ? (@ like_regex "^[^[:cntrl:]]{1,60}$")') end
        and case when not (view_prefs ? 'news_tab') then true
              else jsonb_typeof(view_prefs -> 'news_tab') = 'string' and view_prefs ->> 'news_tab' in ('all', 'movement', 'media', 'archive') end
        and case when not (view_prefs ? 'news_font') then true
              else jsonb_typeof(view_prefs -> 'news_font') = 'string' and view_prefs ->> 'news_font' in ('s', 'm', 'l', 'xl', 'xxl') end
        and case when not (view_prefs ? 'files_look') then true
              when jsonb_typeof(view_prefs -> 'files_look') <> 'object' then false
              when jsonb_path_exists(view_prefs, 'strict $.files_look.keyvalue() ? (!(@.key == "app" || @.key == "phone" || @.key == "pc"))') then false
              when jsonb_path_exists(view_prefs, 'strict $.files_look.* ? (@.type() != "object")') then false
              else not jsonb_path_exists(view_prefs, 'strict $.files_look.*.keyvalue() ? (!(@.key == "narrow" || @.key == "fold" || @.key == "wide"))')
               and not jsonb_path_exists(view_prefs, 'strict $.files_look.*.* ? (@.type() != "string" || !(@ == "list" || @ == "grid" || @ == "big"))') end
        and case when not (view_prefs ? 'recent_folded') then true
              when jsonb_typeof(view_prefs -> 'recent_folded') <> 'array' then false
              else jsonb_array_length(view_prefs -> 'recent_folded') <= 4
               and not jsonb_path_exists(view_prefs, 'strict $.recent_folded[*] ? (@.type() != "string" || !(@ == "files" || @ == "notes" || @ == "library"))') end
        and case when not (view_prefs ? 'files_panes') then true
              when jsonb_typeof(view_prefs -> 'files_panes') <> 'object' then false
              when jsonb_path_exists(view_prefs, 'strict $.files_panes.keyvalue() ? (!(@.key == "app" || @.key == "phone" || @.key == "pc"))') then false
              when jsonb_path_exists(view_prefs, 'strict $.files_panes.* ? (@.type() != "array" || @.size() != 2)') then false
              else not jsonb_path_exists(view_prefs, 'strict $.files_panes.*[*] ? (@.type() != "string" || !(@ == "od" || @ == "gd" || @ == "ph" || @ == "pc"))') end
        and case when not (view_prefs ? 'box_shut') then true
              when jsonb_typeof(view_prefs -> 'box_shut') <> 'object' then false
              when jsonb_path_exists(view_prefs, 'strict $.box_shut.keyvalue() ? (!(@.key == "app" || @.key == "phone" || @.key == "pc"))') then false
              when jsonb_path_exists(view_prefs, 'strict $.box_shut.* ? (@.type() != "object")') then false
              when jsonb_path_exists(view_prefs, 'strict $.box_shut.*.keyvalue() ? (!(@.key == "files" || @.key == "photos"))') then false
              when jsonb_path_exists(view_prefs, 'strict $.box_shut.*.* ? (@.type() != "array" || @.size() > 4)') then false
              else not jsonb_path_exists(view_prefs, 'strict $.box_shut.*.*[*] ? (@.type() != "string" || !(@ == "od" || @ == "gd" || @ == "ph" || @ == "pc"))') end
        and case when not (view_prefs ? 'files_tree') then true
              when jsonb_typeof(view_prefs -> 'files_tree') <> 'object' then false
              when jsonb_path_exists(view_prefs, 'strict $.files_tree.keyvalue() ? (!(@.key == "app" || @.key == "phone" || @.key == "pc"))') then false
              when jsonb_path_exists(view_prefs, 'strict $.files_tree.* ? (@.type() != "object")') then false
              else not jsonb_path_exists(view_prefs, 'strict $.files_tree.*.keyvalue() ? (!(@.key == "fold" || @.key == "wide"))')
               and not jsonb_path_exists(view_prefs, 'strict $.files_tree.*.* ? (@.type() != "boolean")') end
        and case when not (view_prefs ? 'files_pins') then true
              when jsonb_typeof(view_prefs -> 'files_pins') <> 'array' then false
              else jsonb_array_length(view_prefs -> 'files_pins') <= 12
               and not jsonb_path_exists(view_prefs, 'strict $.files_pins[*] ? (@.type() != "string" || !(@ like_regex "^(od|gd):.{1,200}$"))') end
        and case when not (view_prefs ? 'files_last') then true
              when jsonb_typeof(view_prefs -> 'files_last') <> 'array' then false
              when jsonb_array_length(view_prefs -> 'files_last') > 2 then false
              when jsonb_path_exists(view_prefs, 'strict $.files_last[*] ? (@.type() != "object")') then false
              when jsonb_path_exists(view_prefs, 'strict $.files_last[*].keyvalue() ? (!(@.key == "od" || @.key == "gd"))') then false
              else not jsonb_path_exists(view_prefs, 'strict $.files_last[*].* ? (@.type() != "string" || !(@ like_regex "^.{1,200}$"))') end
        and case when not (view_prefs ? 'category_roles') then true
              when jsonb_typeof(view_prefs -> 'category_roles') <> 'object' then false
              when jsonb_array_length(jsonb_path_query_array(view_prefs, 'strict $.category_roles.keyvalue().key')) > 8 then false
              else not jsonb_path_exists(view_prefs, 'strict $.category_roles.keyvalue() ? (!(@.key like_regex "^[a-z][a-z0-9_]{0,29}$"))')
               and not jsonb_path_exists(view_prefs, 'strict $.category_roles.* ? (@.type() != "string" || !(@ like_regex "^[^[:cntrl:]]{1,20}$"))') end
        and case when not (view_prefs ? 'org_row_order') then true
              else jsonb_typeof(view_prefs -> 'org_row_order') = 'string' and view_prefs ->> 'org_row_order' in ('asc', 'desc') end
        and case when not (view_prefs ? 'library_two') then true
              else jsonb_typeof(view_prefs -> 'library_two') = 'boolean' end
        and case when not (view_prefs ? 'biz_week_open') then true
              when jsonb_typeof(view_prefs -> 'biz_week_open') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.biz_week_open.keyvalue() ? (!(@.key == "app" || @.key == "phone" || @.key == "pc"))')
               and not jsonb_path_exists(view_prefs, 'strict $.biz_week_open.* ? (@.type() != "boolean")') end
        and case when not (view_prefs ? 'note_zoom') then true
              else jsonb_typeof(view_prefs -> 'note_zoom') = 'number' and (view_prefs ->> 'note_zoom') in ('80', '90', '100', '110', '125', '150') end
        and case when not (view_prefs ? 'record_backup') then true
              when jsonb_typeof(view_prefs -> 'record_backup') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.record_backup.keyvalue() ? (!(@.key == "auto" || @.key == "intro"))')
               and not jsonb_path_exists(view_prefs, 'strict $.record_backup.* ? (@.type() != "boolean")') end
        and case when not (view_prefs ? 'home_off') then true
              when jsonb_typeof(view_prefs -> 'home_off') <> 'array' then false
              else jsonb_array_length(view_prefs -> 'home_off') <= 12
               and not jsonb_path_exists(view_prefs, 'strict $.home_off[*] ? (@.type() != "string" || !(@ like_regex "^[a-z][a-z0-9_-]{0,29}$"))') end
        and case when not (view_prefs ? 'drive_import_folder') then true
              when jsonb_typeof(view_prefs -> 'drive_import_folder') <> 'string' then false
              else jsonb_path_exists(view_prefs, 'lax $.drive_import_folder ? (@ like_regex "^[A-Za-z0-9_-]{10,200}$")') end
        and case when not (view_prefs ? 'files_sort') then true
              when jsonb_typeof(view_prefs -> 'files_sort') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.files_sort.keyvalue() ? (!(@.key == "key" || @.key == "dir"))')
               and (view_prefs -> 'files_sort') ? 'key' and (view_prefs -> 'files_sort') ? 'dir'
               and jsonb_typeof(view_prefs -> 'files_sort' -> 'key') = 'string' and (view_prefs -> 'files_sort' ->> 'key') in ('name', 'modified', 'size', 'kind')
               and jsonb_typeof(view_prefs -> 'files_sort' -> 'dir') = 'string' and (view_prefs -> 'files_sort' ->> 'dir') in ('asc', 'desc') end
        and case when not (view_prefs ? 'note_blocks') then true
              else jsonb_typeof(view_prefs -> 'note_blocks') = 'boolean' end
        and case when not (view_prefs ? 'row_size') then true
              else jsonb_typeof(view_prefs -> 'row_size') = 'string' and view_prefs ->> 'row_size' in ('s', 'l', 'xl') end
        and case when not (view_prefs ? 'note_list_sort') then true
              when jsonb_typeof(view_prefs -> 'note_list_sort') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.note_list_sort.keyvalue() ? (!(@.key == "key" || @.key == "dir"))')
               and (view_prefs -> 'note_list_sort') ? 'key' and (view_prefs -> 'note_list_sort') ? 'dir'
               and jsonb_typeof(view_prefs -> 'note_list_sort' -> 'key') = 'string' and (view_prefs -> 'note_list_sort' ->> 'key') in ('title', 'folder', 'changed', 'created', 'clip', 'memo', 'chars')
               and jsonb_typeof(view_prefs -> 'note_list_sort' -> 'dir') = 'string' and (view_prefs -> 'note_list_sort' ->> 'dir') in ('asc', 'desc') end
        and case when not (view_prefs ? 'note_cols') then true
              when jsonb_typeof(view_prefs -> 'note_cols') <> 'array' then false
              else jsonb_array_length(view_prefs -> 'note_cols') <= 8
               and not jsonb_path_exists(view_prefs, 'strict $.note_cols[*] ? (@.type() != "string" || !(@ == "folder" || @ == "tags" || @ == "day" || @ == "made" || @ == "clip" || @ == "memo" || @ == "chars" || @ == "pub"))') end
        and case when not (view_prefs ? 'files_prev_shut') then true
              else jsonb_typeof(view_prefs -> 'files_prev_shut') = 'boolean' end
        and case when not (view_prefs ? 'brief_sort') then true
              when jsonb_typeof(view_prefs -> 'brief_sort') <> 'object' then false
              else not jsonb_path_exists(view_prefs, 'strict $.brief_sort.keyvalue() ? (!(@.key == "key" || @.key == "dir"))')
               and (view_prefs -> 'brief_sort') ? 'key' and (view_prefs -> 'brief_sort') ? 'dir'
               and jsonb_typeof(view_prefs -> 'brief_sort' -> 'key') = 'string' and (view_prefs -> 'brief_sort' ->> 'key') in ('name', 'modified', 'size', 'kind')
               and jsonb_typeof(view_prefs -> 'brief_sort' -> 'dir') = 'string' and (view_prefs -> 'brief_sort' ->> 'dir') in ('asc', 'desc') end
        -- 보드 바탕색(S71-50 NOTE-보드배경색): 객체 {보드 id: 색 이름}, 1~12칸. 보드 id는 note_boards와 같은 모양, 색은 여덟 가지 이름만(실제 색 값은 화면 CSS).
        -- 비면 칸을 지운다(빈 객체는 받지 않음). 보드 이름·노트 내용은 넣지 않는다. 없으면 모든 보드가 기본 바탕.
        and case when not (view_prefs ? 'note_board_bg') then true
              when jsonb_typeof(view_prefs -> 'note_board_bg') <> 'object' then false
              else jsonb_array_length(jsonb_path_query_array(view_prefs, 'strict $.note_board_bg.keyvalue()')) between 1 and 12
               and not jsonb_path_exists(view_prefs, 'strict $.note_board_bg.keyvalue() ? (!(@.key like_regex "^b[0-9a-z]{6,12}$") || @.value.type() != "string" || !(@.value == "sand" || @.value == "sage" || @.value == "sky" || @.value == "lilac" || @.value == "peach" || @.value == "mint" || @.value == "rose" || @.value == "gray"))') end
        -- 브리핑 쟁점 관점(BRIEF-품질올리기): 글자 1~200자, 제어 문자·꺾쇠 없음, 공백만인 글은 받지 않는다. 비우면 칸을 지운다(빈 글은 받지 않음).
        and case when not (view_prefs ? 'brief_lens') then true
              when jsonb_typeof(view_prefs -> 'brief_lens') <> 'string' then false
              else char_length(view_prefs ->> 'brief_lens') between 1 and 200
               and btrim(view_prefs ->> 'brief_lens') <> ''
               and (view_prefs ->> 'brief_lens') !~ '[[:cntrl:]<>]' end
        -- 공유한 글 폴더(SHARE-노트로): 공유로 받은 노트가 들어갈 '공유한 글' 노트 폴더(app_note_folders)의 id 하나. 소문자 uuid 글자만 받는다(폴더 이름·내용은 넣지 않음). 없으면 폴더 밖에 들어간다.
        and case when not (view_prefs ? 'share_folder') then true
              when jsonb_typeof(view_prefs -> 'share_folder') <> 'string' then false
              else (view_prefs ->> 'share_folder') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' end
        -- 탭·거르기 바탕색(VIEW-탭거르기통일, THEME-흙빛·탭색에서 khaki·mocha·army 더함): 정한 색 이름 중 하나. 화면에서 뺀 lilac·lavender·sky·mint는 옛 저장값 읽기 때문에 받아 둔다(실제 색 값은 화면 CSS theme-tokens.css). 없으면 기본 차분한 회색.
        and case when not (view_prefs ? 'pick_tone') then true
              else jsonb_typeof(view_prefs -> 'pick_tone') = 'string' and view_prefs ->> 'pick_tone' in ('gray', 'sand', 'beige', 'khaki', 'mocha', 'army', 'apricot', 'rose', 'slate', 'sage', 'olive', 'charcoal', 'navy', 'forest', 'lilac', 'lavender', 'sky', 'mint') end
        -- 노트 폴더 펼침(NOTE-펼침기억): {tree?: 왼쪽·폰 나무, pane?: 오른쪽 칸} — 칸마다 노트 폴더(app_note_folders) id(소문자 uuid) 1~12개. 폴더 이름·내용은 넣지 않는다. 없으면 모두 접힘.
        and case when not (view_prefs ? 'note_open') then true
              when jsonb_typeof(view_prefs -> 'note_open') <> 'object' then false
              when view_prefs -> 'note_open' = '{}'::jsonb then false
              when jsonb_path_exists(view_prefs, 'strict $.note_open.keyvalue() ? (!(@.key == "tree" || @.key == "pane"))') then false
              when jsonb_path_exists(view_prefs, 'strict $.note_open.* ? (@.type() != "array")') then false
              when jsonb_path_exists(view_prefs, 'strict $.note_open.* ? (@.size() < 1 || @.size() > 12)') then false
              else not jsonb_path_exists(view_prefs, 'strict $.note_open.*[*] ? (@.type() != "string" || !(@ like_regex "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"))') end
        -- 읽기 › 추천 하루 개수(READ-추천): 10·12·15·20 중 하나(숫자). 없으면 기본 15.
        and case when not (view_prefs ? 'rec_size') then true
              else jsonb_typeof(view_prefs -> 'rec_size') = 'number' and view_prefs ->> 'rec_size' in ('10', '12', '15', '20') end
        -- 두 칸 화면 왼쪽 칸 접기(UI-칸접기 S73-123): 접어 둔 화면 이름 배열 — 이름은 split_ratio 화면 이름과 같은 19개(plants·wardrobe 포함), 1~19개(겹침은 화면이 막는다 — note_cols처럼). 없으면 모두 펼침.
        and case when not (view_prefs ? 'split_shut') then true
              when jsonb_typeof(view_prefs -> 'split_shut') <> 'array' then false
              when jsonb_array_length(view_prefs -> 'split_shut') < 1 or jsonb_array_length(view_prefs -> 'split_shut') > 19 then false
              else not jsonb_path_exists(view_prefs, 'strict $.split_shut[*] ? (@.type() != "string" || !(@ == "tasks" || @ == "projects" || @ == "team" || @ == "reports" || @ == "telegram" || @ == "calls" || @ == "refs" || @ == "reports3" || @ == "photos" || @ == "arsenal" || @ == "notes" || @ == "noteboard" || @ == "now" || @ == "files" || @ == "library" || @ == "reading" || @ == "brief" || @ == "plants" || @ == "wardrobe"))') end
        -- 잊지 말기 두 묶음 접기(FORGET-두묶음 V89-HM2): 접어 둔 묶음 이름 배열 — 이름은 work·family 둘뿐, 겹침 없이 1~2개. 없으면 모두 펼침.
        and case when not (view_prefs ? 'forget_shut') then true
              when jsonb_typeof(view_prefs -> 'forget_shut') <> 'array' then false
              when jsonb_array_length(view_prefs -> 'forget_shut') < 1 or jsonb_array_length(view_prefs -> 'forget_shut') > 2 then false
              when jsonb_array_length(view_prefs -> 'forget_shut') = 2 and (view_prefs -> 'forget_shut' ->> 0) = (view_prefs -> 'forget_shut' ->> 1) then false
              else not jsonb_path_exists(view_prefs, 'strict $.forget_shut[*] ? (@.type() != "string" || !(@ == "work" || @ == "family"))') end
        -- 만든 빈 폰 폴더(PHOTO-빈폰폴더 요청 4195): 사진을 옮겨 넣기 전이라 폰 사진첩에 아직 없는 폴더 경로 1~20개 — 'DCIM/'·'Pictures/' 아래, 끝 '/', 제어문자 없음.
        -- 사진 이름·내용은 넣지 않는다(끈 폰 폴더 phone_folders_off와 같은 경로 글자). 없으면 만든 빈 폴더 없음.
        and case when not (view_prefs ? 'phone_folders_new') then true
              when jsonb_typeof(view_prefs -> 'phone_folders_new') <> 'array' then false
              when jsonb_array_length(view_prefs -> 'phone_folders_new') < 1 or jsonb_array_length(view_prefs -> 'phone_folders_new') > 20 then false
              else not jsonb_path_exists(view_prefs, 'strict $.phone_folders_new[*] ? (@.type() != "string" || !(@ like_regex "^(DCIM|Pictures)/[^[:cntrl:]]{1,240}/$"))') end
        -- 홈 '다시 볼 밑줄' 본 기록(READ-밑줄다시보기, 요청 4214): {seen?: {날짜: [열쇠 1~30개]}(날짜 1~15개), skip?: [열쇠 1~30개]}. 열쇠는 밑줄·메모 id의 짧은 해시(소문자 영문·숫자 8자)라 글 내용이 없다.
        -- 빈 객체·빈 목록은 받지 않는다(비면 화면이 칸을 지운다). 없으면 아직 본 것 없음.
        and case when not (view_prefs ? 'resurface') then true
              when jsonb_typeof(view_prefs -> 'resurface') <> 'object' then false
              when view_prefs -> 'resurface' = '{}'::jsonb then false
              when jsonb_path_exists(view_prefs, 'strict $.resurface.keyvalue() ? (!(@.key == "seen" || @.key == "skip"))') then false
              when (view_prefs -> 'resurface') ? 'skip' and jsonb_typeof(view_prefs -> 'resurface' -> 'skip') <> 'array' then false
              when (view_prefs -> 'resurface') ? 'skip' and (jsonb_array_length(view_prefs -> 'resurface' -> 'skip') < 1 or jsonb_array_length(view_prefs -> 'resurface' -> 'skip') > 30) then false
              when jsonb_path_exists(view_prefs, 'lax $.resurface.skip[*] ? (@.type() != "string" || !(@ like_regex "^[0-9a-z]{8}$"))') then false
              when not ((view_prefs -> 'resurface') ? 'seen') then true
              when jsonb_typeof(view_prefs -> 'resurface' -> 'seen') <> 'object' then false
              when jsonb_array_length(jsonb_path_query_array(view_prefs, 'strict $.resurface.seen.keyvalue()')) not between 1 and 15 then false
              when jsonb_path_exists(view_prefs, 'strict $.resurface.seen.keyvalue() ? (!(@.key like_regex "^[0-9]{4}-[0-9]{2}-[0-9]{2}$") || @.value.type() != "array" || @.value.size() < 1 || @.value.size() > 30)') then false
              else not jsonb_path_exists(view_prefs, 'strict $.resurface.seen.*[*] ? (@.type() != "string" || !(@ like_regex "^[0-9a-z]{8}$"))') end
        -- 말로 남기기 지난번 넣을 곳(REC-말로남기기 VOX-기억): 노트·업무 기억할 것 둘 중 하나. 기본 하루 기록은 칸을 지운다(저장하지 않음).
        and case when not (view_prefs ? 'voice_dest') then true
              else jsonb_typeof(view_prefs -> 'voice_dest') = 'string' and view_prefs ->> 'voice_dest' in ('note', 'work') end
        -- 운전용 '말하고 바로 넣기'(기본 꺼짐): 참/거짓.
        and case when not (view_prefs ? 'voice_auto') then true
              else jsonb_typeof(view_prefs -> 'voice_auto') = 'boolean' end
        -- 폰 노트 편집기 줄 손잡이 끈 쪽(EDGRIP2, 요청 4326): 'left'·'right' 중 겹침 없이 1~2개. 둘 다 켬(기본)이면 화면이 칸을 지운다. 없으면 양쪽 켬.
        and case when not (view_prefs ? 'ed_grips_off') then true
              when jsonb_typeof(view_prefs -> 'ed_grips_off') <> 'array' then false
              when jsonb_array_length(view_prefs -> 'ed_grips_off') < 1 or jsonb_array_length(view_prefs -> 'ed_grips_off') > 2 then false
              when jsonb_path_exists(view_prefs, 'strict $.ed_grips_off[*] ? (@.type() != "string" || !(@ == "left" || @ == "right"))') then false
              else jsonb_array_length(view_prefs -> 'ed_grips_off') = 1 or (view_prefs -> 'ed_grips_off' ->> 0) <> (view_prefs -> 'ed_grips_off' ->> 1) end
        -- 잊지 말기 '다가오는 것' [준비됨](d)·[알림 끄기](o) 표시(FW112, 요청 4411): '<d|o>:<일정 id 해시 소문자 영문·숫자 8자>:<YYYY-MM-DD>' 1~20개(열쇠 하나 21자).
        -- 일정 제목·id 원문은 없다. 빈 목록은 받지 않는다(비면 화면이 칸을 지운다). 없으면 표시한 것 없음.
        and case when not (view_prefs ? 'upcoming_done') then true
              when jsonb_typeof(view_prefs -> 'upcoming_done') <> 'array' then false
              when jsonb_array_length(view_prefs -> 'upcoming_done') < 1 or jsonb_array_length(view_prefs -> 'upcoming_done') > 20 then false
              else not jsonb_path_exists(view_prefs, 'strict $.upcoming_done[*] ? (@.type() != "string" || !(@ like_regex "^[do]:[0-9a-z]{8}:[0-9]{4}-[0-9]{2}-[0-9]{2}$"))') end
        -- 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): 잊지 말기 목록을 마지막으로 본 때 {at: 'YYYY-MM-DDTHH:MM:SS[.sss]Z'(UTC), keys?: '<줄 id 해시 소문자 영문·숫자 8자>:<YYYY-MM-DD>' 1~20개}.
        -- 줄 제목·id 원문은 없다. 다른 이름의 칸·빈 열쇠 목록은 받지 않는다. 없으면 본 기록 없음(처리 전 줄을 모두 센다).
        and case when not (view_prefs ? 'forget_seen') then true
              when jsonb_typeof(view_prefs -> 'forget_seen') <> 'object' then false
              when jsonb_path_exists(view_prefs, 'strict $.forget_seen.keyvalue() ? (!(@.key == "at" || @.key == "keys"))') then false
              when coalesce(jsonb_typeof(view_prefs -> 'forget_seen' -> 'at'), '') <> 'string' then false
              when not jsonb_path_exists(view_prefs, 'lax $.forget_seen.at ? (@ like_regex "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$")') then false
              when not ((view_prefs -> 'forget_seen') ? 'keys') then true
              when jsonb_typeof(view_prefs -> 'forget_seen' -> 'keys') <> 'array' then false
              when jsonb_array_length(view_prefs -> 'forget_seen' -> 'keys') < 1 or jsonb_array_length(view_prefs -> 'forget_seen' -> 'keys') > 20 then false
              else not jsonb_path_exists(view_prefs, 'strict $.forget_seen.keys[*] ? (@.type() != "string" || !(@ like_regex "^[0-9a-z]{8}:[0-9]{4}-[0-9]{2}-[0-9]{2}$"))') end
        -- 시작 전 준비·퇴근 전 정리(DAY-열고닫기): day_plan = {open?: {day, picks?}, close?: {day, at?, first?, moved?}} — 가장 최근 하루치만(쌓이지 않음).
        -- day = 서울 날짜 'YYYY-MM-DD', picks = 꼭 할 것 0~3개, moved = 넘긴 일 1~20개, first = 내일 첫 일, at = 하루 닫은 UTC ISO 시각(없으면 닫지 않음).
        -- picks·moved·first는 할 일 id 해시(소문자 영문·숫자 8자)뿐이다. 할 일 제목·id 원문은 없다. 빈 object는 받지 않는다(비면 화면이 칸을 지운다).
        and case when not (view_prefs ? 'day_plan') then true
              when jsonb_typeof(view_prefs -> 'day_plan') <> 'object' then false
              when view_prefs -> 'day_plan' = '{}'::jsonb then false
              when jsonb_path_exists(view_prefs, 'strict $.day_plan.keyvalue() ? (!(@.key == "open" || @.key == "close"))') then false
              else
                (case when not ((view_prefs -> 'day_plan') ? 'open') then true
                   when jsonb_typeof(view_prefs -> 'day_plan' -> 'open') <> 'object' then false
                   when jsonb_path_exists(view_prefs, 'strict $.day_plan.open.keyvalue() ? (!(@.key == "day" || @.key == "picks"))') then false
                   when coalesce(jsonb_typeof(view_prefs -> 'day_plan' -> 'open' -> 'day'), '') <> 'string' then false
                   when not jsonb_path_exists(view_prefs, 'lax $.day_plan.open.day ? (@ like_regex "^[0-9]{4}-[0-9]{2}-[0-9]{2}$")') then false
                   when not ((view_prefs -> 'day_plan' -> 'open') ? 'picks') then true
                   when jsonb_typeof(view_prefs -> 'day_plan' -> 'open' -> 'picks') <> 'array' then false
                   when jsonb_array_length(view_prefs -> 'day_plan' -> 'open' -> 'picks') > 3 then false
                   else not jsonb_path_exists(view_prefs, 'strict $.day_plan.open.picks[*] ? (@.type() != "string" || !(@ like_regex "^[0-9a-z]{8}$"))') end)
                and (case when not ((view_prefs -> 'day_plan') ? 'close') then true
                   when jsonb_typeof(view_prefs -> 'day_plan' -> 'close') <> 'object' then false
                   when jsonb_path_exists(view_prefs, 'strict $.day_plan.close.keyvalue() ? (!(@.key == "day" || @.key == "at" || @.key == "first" || @.key == "moved"))') then false
                   when coalesce(jsonb_typeof(view_prefs -> 'day_plan' -> 'close' -> 'day'), '') <> 'string' then false
                   when not jsonb_path_exists(view_prefs, 'lax $.day_plan.close.day ? (@ like_regex "^[0-9]{4}-[0-9]{2}-[0-9]{2}$")') then false
                   when (view_prefs -> 'day_plan' -> 'close') ? 'at' and (jsonb_typeof(view_prefs -> 'day_plan' -> 'close' -> 'at') <> 'string'
                     or not jsonb_path_exists(view_prefs, 'lax $.day_plan.close.at ? (@ like_regex "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$")')) then false
                   when (view_prefs -> 'day_plan' -> 'close') ? 'first' and (jsonb_typeof(view_prefs -> 'day_plan' -> 'close' -> 'first') <> 'string'
                     or not jsonb_path_exists(view_prefs, 'lax $.day_plan.close.first ? (@ like_regex "^[0-9a-z]{8}$")')) then false
                   when not ((view_prefs -> 'day_plan' -> 'close') ? 'moved') then true
                   when jsonb_typeof(view_prefs -> 'day_plan' -> 'close' -> 'moved') <> 'array' then false
                   when jsonb_array_length(view_prefs -> 'day_plan' -> 'close' -> 'moved') < 1 or jsonb_array_length(view_prefs -> 'day_plan' -> 'close' -> 'moved') > 20 then false
                   else not jsonb_path_exists(view_prefs, 'strict $.day_plan.close.moved[*] ? (@.type() != "string" || !(@ like_regex "^[0-9a-z]{8}$"))') end)
              end
    end
  );

-- 운영자 작업공간 전용(이슈 #5071, docs/design/slim-users.md): day_plan 칸을 새로 쓰거나 바꾸는 저장은 그 사람이 주인인 작업공간에 서버 허용 표의 full_app 줄이 있을 때만 받는다.
-- 화면 숨김이 아니라 서버가 거절한다(검사 위반과 같은 코드 23514 → 화면은 400으로 받아 그 칸만 되돌린다). 허용 표를 못 찾거나 줄이 없으면 닫힌다.
-- 값이 그대로인 저장(다른 칸만 바꿈)과 칸을 지우는 저장은 막지 않는다 — 허용이 빠진 뒤에도 다른 화면 기억 저장이 막히지 않게.
-- 허용 표(app_operator_features)는 API 역할에 권한이 없어 DEFINER로 읽는다(search_path 고정, 돌려주는 자료 없음 — 통과 또는 거절뿐).
create function private.app_day_plan_allowed(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and exists (
    select 1
    from public.app_workspace_members m
    join public.app_operator_features f on f.workspace_id = m.workspace_id and f.feature = 'full_app'
    where m.user_id = p_user and m.role = 'owner'
  )
$$;
revoke all on function private.app_day_plan_allowed(uuid) from public, anon, authenticated, service_role;

create function private.app_profile_day_plan_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (old.view_prefs -> 'day_plan') is not distinct from (new.view_prefs -> 'day_plan') then
    return new;
  end if;
  if not private.app_day_plan_allowed(new.user_id) then
    raise exception 'DAY_PLAN_NOT_ALLOWED' using errcode = '23514';
  end if;
  return new;
end
$$;
revoke all on function private.app_profile_day_plan_gate() from public, anon, authenticated, service_role;

-- 화면이 입구를 그릴지 묻는 한 곳: 로그인한 사람 자신에 대해서만 참/거짓(남의 것은 물을 수 없다 — 인자 없음). 이 함수가 없으면(적용 전) 화면은 입구를 만들지 않는다.
create function public.app_day_plan_on()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.app_day_plan_allowed((select auth.uid()))
$$;
revoke all on function public.app_day_plan_on() from public, anon, authenticated, service_role;
grant execute on function public.app_day_plan_on() to authenticated;

create trigger app_profiles_day_plan_gate before insert or update of view_prefs on public.app_profiles
  for each row when (new.view_prefs ? 'day_plan')
  execute function private.app_profile_day_plan_gate();

do $$
begin
  if (select count(*) from pg_trigger where tgrelid = 'public.app_profiles'::regclass and tgname = 'app_profiles_day_plan_gate' and tgenabled = 'O' and not tgisinternal
        and tgfoid = to_regprocedure('private.app_profile_day_plan_gate()')) <> 1
     or (select count(*) from pg_proc where oid in (to_regprocedure('private.app_profile_day_plan_gate()'), to_regprocedure('private.app_day_plan_allowed(uuid)'))
        and prosecdef and proconfig = array['search_path=""'] and coalesce(proacl::text, '') !~ '(^|[{,])(anon|authenticated|service_role)?=') <> 2
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_day_plan_on()') and prosecdef and proconfig = array['search_path=""']
        and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and coalesce(proacl::text, '') !~ '(^|[{,])(anon|service_role)?=') <> 1
     or exists (select 1 from pg_class where oid = 'public.app_profiles'::regclass and not relrowsecurity)
     or exists (select 1 from pg_class where oid = 'public.app_profiles'::regclass and relacl::text ~ '(^|[{,])(anon)?=')
     or (select count(*) from pg_policy where polrelid = 'public.app_profiles'::regclass) <> 2
     or (select count(*) from pg_constraint where conrelid = 'public.app_profiles'::regclass and conname = 'app_profiles_view_prefs_check'
         and convalidated) <> 1
     or (select count(*) from information_schema.check_constraints
         where constraint_schema = 'public' and constraint_name = 'app_profiles_view_prefs_check'
           and check_clause ~ 'day_plan' and check_clause ~ 'forget_seen' and check_clause ~ '"plants"' and check_clause ~ '"wardrobe"'
           and check_clause ~ 'upcoming_done' and check_clause ~ '<= 16000' and check_clause ~ 'split_shut' and check_clause ~ '"brief"' and check_clause ~ 'ed_grips_off' and check_clause ~ 'voice_dest' and check_clause ~ 'resurface' and check_clause ~ 'forget_shut') <> 1 then
    raise exception 'PROFILE_VIEW_PREFS_DAY_PLAN_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226140000', 'profile_view_prefs_day_plan', array['DAY plan: app_profiles_view_prefs_check rebuilt on the profile_view_prefs_forget_seen version with one more key day_plan (object: open = day + up to 3 hashed picks, close = day + optional UTC ISO at, hashed first, 1-20 hashed moved); every other key rule and the 16000 byte limit unchanged; new gate trigger app_profiles_day_plan_gate + definer functions private.app_profile_day_plan_gate() and private.app_day_plan_allowed(uuid) refuse day_plan writes unless the owner workspace has operator feature full_app; new public.app_day_plan_on() (authenticated only, boolean about the caller) tells the screen whether to draw the entry; no policy, RLS or row change']);
commit;
