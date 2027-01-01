begin;
-- STUDY-TAB 텔레마케팅(설계 docs/design/study-tab.md 2-5·4절). '생활 › 공부' 칸에 텔레마케팅 보기(노트 폴더로 읽는 과목)의 진도 줄을 둘 수 있게 한다.
-- 바꾸는 것(기존 표의 검사 하나 — 새 표·칸·함수·색인·권한·정책 없음):
--   public.app_study의 app_study_key_check: 과목(topic) 이름에 'tele' 하나를 더 받는다. 줄 이름(item) 규칙은 앞 판(20270209000000) 그대로.
-- 앞 단계: 20270209000000_study_plant의 기록이 있어야 한다(없거나 검사가 앞 판과 다르면 멈춘다).
-- 기존 행: 한 줄도 바꾸지 않는다. 권한: RLS·정책·표 권한·칸 권한 그대로(전체 기능 작업공간의 주인만, anon·PUBLIC·service_role 없음).
-- 화면보다 먼저 적용한다. 화면이 먼저 나가면 텔레마케팅의 노트 폴더 고르기·읽음 저장만 거절되고('진도를 저장하지 못했어요') 다른 보기는 그대로다.
-- 짝: docs/20270211000000_study_tele.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 확인과 바꾸기 사이에 다른 저장이 끼어들지 않게 쓰기만 잠근다(읽기는 그대로).
lock table public.app_study in share row exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270211000000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20270209000000' and name = 'study_plant') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_study')
         and conname = 'app_study_key_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) like '%''history''%' and pg_get_constraintdef(oid) like '%''speaking''%'
         and pg_get_constraintdef(oid) like '%^[a-z0-9][a-z0-9-]{0,39}$%' and pg_get_constraintdef(oid) like '%''ncs''%' and pg_get_constraintdef(oid) like '%''plant''%' and pg_get_constraintdef(oid) not like '%''tele''%') <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_study'))
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_study')) <> 2 then
    raise exception 'STUDY_TELE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_study drop constraint app_study_key_check;
alter table public.app_study add constraint app_study_key_check
  check (topic in ('history', 'speaking', 'ncs', 'plant', 'tele') and item ~ '^[a-z0-9][a-z0-9-]{0,39}$');

-- 사후 확인: 검사만 바뀌고 권한·정책 그대로. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_constraint where conrelid = to_regclass('public.app_study')
         and conname = 'app_study_key_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) like '%''history''%' and pg_get_constraintdef(oid) like '%''speaking''%'
         and pg_get_constraintdef(oid) like '%^[a-z0-9][a-z0-9-]{0,39}$%' and pg_get_constraintdef(oid) like '%''ncs''%' and pg_get_constraintdef(oid) like '%''plant''%' and pg_get_constraintdef(oid) like '%''tele''%') <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_study'))
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_study')) <> 2
     or has_any_column_privilege('anon', 'public.app_study', 'select,insert,update,references')
     or has_any_column_privilege('service_role', 'public.app_study', 'select,insert,update,references')
     or has_table_privilege('authenticated', 'public.app_study', 'delete') then
    raise exception 'STUDY_TELE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270211000000', 'study_tele', array['STUDY-TAB tele: app_study_key_check accepts one more topic name, tele. Item-name rule unchanged. Requires 20270209000000 study_plant. No new table/column/function/index/grant/policy, no row change, no anon/PUBLIC/service_role.']);
commit;
