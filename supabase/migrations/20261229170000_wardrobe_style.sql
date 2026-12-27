begin;
-- 옷장 스타일(설계 docs/design/wardrobe-style.md 5절): 이번 주 입는 법·살 것·옷차림 글 묶음과 평가를 두는 자리. 새 표·함수·정책·트리거·예약 없음.
--  1) public.app_home_day_picks(하루 묶음 표): 칸 셋 더함 — style(그 주 묶음 jsonb 객체, 24,000바이트까지)·style_at(만든 때)·style_run_at(만드는 중 차지).
--     그 주 월요일 줄에 둔다(읽기 추천 recs가 그날 줄에 두는 것과 같은 방식). 기존 줄은 빈 묶음 기본값.
--  2) public.app_ai_feedback(공용 의견 표): 곳 이름 'wardrobe' 하나 더 받음.
-- 권한: 새 칸은 authenticated 고치기만(읽기는 지금 표 읽기 권한). 행은 지금 정책 그대로 작업공간 주인만. anon·PUBLIC·service_role 권한 없음 그대로.
--   만드는 것은 ai-assist가 사용자 로그인으로 하고, 운영자 기능(life)은 그 서버 함수가 확인한다.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"으로만 한다. 이 브랜치는 적용 직전 정지.
-- 짝: docs/20261229170000_wardrobe_style.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229170000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261201170000' and name = 'read_recs') <> 1
     or to_regclass('public.app_home_day_picks') is null
     or to_regclass('public.app_ai_feedback') is null
     or exists (select 1 from pg_attribute where attrelid = 'public.app_home_day_picks'::regclass and attname in ('style', 'style_at', 'style_run_at') and not attisdropped)
     or not exists (select 1 from pg_constraint where conrelid = 'public.app_ai_feedback'::regclass and conname = 'app_ai_feedback_place_check'
          and pg_get_constraintdef(oid) ~ 'note_related' and pg_get_constraintdef(oid) !~ 'wardrobe')
     or not (select relrowsecurity from pg_class where oid = 'public.app_home_day_picks'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.app_ai_feedback'::regclass) then
    raise exception 'WARDROBE_STYLE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_home_day_picks add column style jsonb not null default '{}'::jsonb;
alter table public.app_home_day_picks add column style_at timestamptz;
alter table public.app_home_day_picks add column style_run_at timestamptz;
alter table public.app_home_day_picks add constraint app_home_day_picks_style_check check (
  jsonb_typeof(style) = 'object' and octet_length(style::text) <= 24000);
grant update (style, style_at, style_run_at) on table public.app_home_day_picks to authenticated;

alter table public.app_ai_feedback drop constraint app_ai_feedback_place_check;
alter table public.app_ai_feedback add constraint app_ai_feedback_place_check
  check (place in ('read', 'weekly', 'brief', 'basket', 'note_related', 'wardrobe'));

-- 사후 확인: 새 칸 권한 경계와 정책 수. 다르면 전체 취소.
do $$
declare
  d regclass := 'public.app_home_day_picks'::regclass;
  f regclass := 'public.app_ai_feedback'::regclass;
begin
  if exists (select 1 from pg_attribute where attrelid = d and attname in ('style', 'style_at', 'style_run_at') and attacl::text ~ '(^|[{,])(anon|service_role)?=')
     or not has_column_privilege('authenticated', d, 'style', 'select')
     or not has_column_privilege('authenticated', d, 'style', 'update')
     or not has_column_privilege('authenticated', d, 'style_at', 'update')
     or not has_column_privilege('authenticated', d, 'style_run_at', 'update')
     or has_column_privilege('authenticated', d, 'style', 'insert')
     or has_table_privilege('authenticated', d, 'insert,update,delete')
     or has_any_column_privilege('anon', d, 'select,insert,update,references')
     or has_any_column_privilege('service_role', d, 'select,insert,update,references')
     or (select count(*) from pg_policy where polrelid = d) <> 1
     or has_any_column_privilege('anon', f, 'select,insert,update,references')
     or has_any_column_privilege('service_role', f, 'select,insert,update,references')
     or has_column_privilege('authenticated', f, 'place', 'update')
     or (select count(*) from pg_policy where polrelid = f) <> 1
     or exists (select 1 from public.app_home_day_picks where style <> '{}'::jsonb or style_at is not null or style_run_at is not null) then
    raise exception 'WARDROBE_STYLE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229170000', 'wardrobe_style', array['wardrobe style: app_home_day_picks gets style jsonb object (max 24000 bytes, default empty), style_at, style_run_at (authenticated update only, owner RLS unchanged); app_ai_feedback place check also allows wardrobe; no new table, function, policy, trigger or schedule; no existing row changed']);
commit;
