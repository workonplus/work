begin;
-- 업무 자료 ↔ 드라이브 양방향 ②(이슈 #5477, 설계 docs/design/library-drive-two-way.md 4절): 드라이브 '바뀐 것 목록'을 어디까지 읽었는지 적어 둘 칸 하나.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 무엇: public.app_drive_settings.library_drive_state jsonb(비어 있을 수 있음, 객체만, 64KB까지)
--   {cursor 바뀐 것 목록의 다음 자리, full_at 자료실 나무를 끝까지 훑은 때, gone [드라이브에서 지워져 확인을 기다리는 자료·폴더 번호], trashed {드라이브를 따라 휴지통에 넣은 자료·폴더 번호: 넣은 때}}
--   이름·제목·파일 내용은 담지 않는다. 읽고 쓰는 곳은 Edge 함수 library-files(쓰기)·workspace-drive(읽기)의 서버 키뿐이다.
-- 권한: 바꾸지 않는다. 새 칸은 이 표의 지금 권한·정책을 그대로 따른다(anon·PUBLIC 없음은 아래에서 다시 본다).
-- 안 하는 것: 새 표·함수·정책·예약, 기존 칸·행 변경, rtw_*.
-- 짝: docs/20270130000000_library_drive_state.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270130000000')
     or (select count(*) from supabase_migrations.schema_migrations where version in ('20261211010000', '20261227020000')) <> 2
     or to_regclass('public.app_drive_settings') is null
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_drive_settings'))
     or has_table_privilege('anon', 'public.app_drive_settings', 'select')
     or exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.app_drive_settings') and not a.attisdropped
          and a.attname = 'library_drive_state') then
    raise exception 'LIBRARY_DRIVE_STATE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_drive_settings add column library_drive_state jsonb;
alter table public.app_drive_settings add constraint app_drive_settings_library_drive_state_check check (
  library_drive_state is null
  or (jsonb_typeof(library_drive_state) = 'object' and octet_length(library_drive_state::text) <= 65536));

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270130000000', 'library_drive_state', array['issue 5477: app_drive_settings adds nullable jsonb library_drive_state (object, at most 64 KB) holding the Drive changes cursor and pending trash ids for the library tree; existing grants, policies, columns and rows unchanged']);
commit;
