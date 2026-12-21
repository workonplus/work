begin;
-- OPS-생활주간운영자만(요청 4882번, 2026-12-21 사용자 결정 "생활 메뉴는 운영자 전용" · "주간 보고도 운영자 전용"):
-- 운영자 기능 키 둘을 더하고 운영자 작업공간 한 곳에만 켠다 — 'life'([생활] 습관·옷장·식물), 'weekly_report'([조직·사업] › [주간 보고]·주간 보고 AI).
-- 무엇: (1) 허용 표 키 검사에 두 키를 더한다(옛 키 20개 그대로). (2) 허용 행은 '통화(calls)가 허용된 작업공간이 정확히 하나일 때'만 그 작업공간에 2행
--   (고정 id·이름·메일 없음, 20261214110000_bargaining_feature_on과 같은 방식).
-- 쓰는 곳: 화면의 app_my_features()(메뉴·하위 줄·주소 막기)와 Edge ai-assist(주간 보고 AI)·wardrobe-sheet(옷장 표)의 기능 확인 — 키가 있는 작업공간만 연다.
-- 권한: 바꾸지 않는다. app_operator_features는 RLS 켬·정책 없음·API 역할 권한 없음 그대로. 표·함수·정책·트리거·권한 변경 없음.
-- 안 하는 것: 기존 허용 행·생활·주간 보고 자료(노트·주간 보고 표) 변경, rtw_* 객체.
-- 순서: 이 DB 적용이 앱(같은 PR의 화면·Edge)보다 먼저다 — 운영자가 생활·주간 보고를 잠깐이라도 잃지 않게.
-- 짝: docs/20261221090000_life_weekly_features.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_operator_features in access exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261221090000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261218110000' and name = 'ledger_commitment_cols') <> 1
     or to_regclass('public.app_operator_features') is null
     or to_regprocedure('public.app_my_features()') is null
     or (select count(*) from pg_constraint where conrelid = 'public.app_operator_features'::regclass
         and conname = 'app_operator_features_feature_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''ledger_tidy'''
         and pg_get_constraintdef(oid) !~ '''(life|weekly_report)'''
         and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 40) <> 1 then
    raise exception 'LIFE_WEEKLY_PREREQUISITE_CHANGED; stop';
  end if;
  if exists (select 1 from public.app_operator_features where feature::text in ('life', 'weekly_report')) then
    raise exception 'LIFE_WEEKLY_ALREADY_ON; stop';
  end if;
  if (select count(*) from public.app_operator_features where feature = 'calls') <> 1 then
    raise exception 'LIFE_WEEKLY_SEED_WORKSPACE_NOT_SINGLE; stop';
  end if;
end
$$;

-- 1) 키 목록 넓히기(옛 키 20개 그대로, 권한·정책 아님)
alter table public.app_operator_features drop constraint app_operator_features_feature_check;
alter table public.app_operator_features add constraint app_operator_features_feature_check
  check (feature in ('calls', 'telegram', 'gdrive_photos', 'files', 'dev_inbox', 'family', 'ai_no_cap', 'arsenal', 'outside', 'ppwu_forms', 'nojo_words', 'blog', 'photo_content', 'mcp_write', 'brief_plus', 'photo_people', 'bargaining', 'tg_send', 'ledger_tidy_dry', 'ledger_tidy', 'life', 'weekly_report'));

-- 2) 운영자 작업공간(통화 허용 작업공간 하나)에만 켜기
insert into public.app_operator_features (workspace_id, feature)
  select f.workspace_id, k.feature from public.app_operator_features f
  cross join (values ('life'), ('weekly_report')) as k(feature)
  where f.feature = 'calls';

-- 사후 확인: 운영자 표는 RLS 켜짐·정책 없음·API 역할·PUBLIC 권한 없음 그대로, 두 키 행은 calls 작업공간에 하나씩뿐. 다르면 전체 취소.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.app_operator_features'::regclass)
     or exists (select 1 from pg_policy where polrelid = 'public.app_operator_features'::regclass)
     or exists (select 1 from pg_class where oid = 'public.app_operator_features'::regclass and relacl::text ~ '(^|[{,])(anon)?=')
     or has_table_privilege('authenticated', 'public.app_operator_features', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('anon', 'public.app_operator_features', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('service_role', 'public.app_operator_features', 'select,insert,update,delete,truncate,references,trigger')
     or (select count(*) from pg_constraint where conrelid = 'public.app_operator_features'::regclass
         and conname = 'app_operator_features_feature_check' and contype = 'c' and convalidated
         and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 44) <> 1
     or (select count(*) from public.app_operator_features where feature::text = 'life') <> 1
     or (select count(*) from public.app_operator_features where feature::text = 'weekly_report') <> 1
     or exists (select 1 from public.app_operator_features p where p.feature::text in ('life', 'weekly_report')
                and not exists (select 1 from public.app_operator_features c where c.workspace_id = p.workspace_id and c.feature = 'calls')) then
    raise exception 'LIFE_WEEKLY_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261221090000', 'life_weekly_features', array['OPS life/weekly: feature check adds life and weekly_report (old 20 keys kept); one allow row each on the single calls workspace; no grants, policies, functions or table changes']);
commit;
