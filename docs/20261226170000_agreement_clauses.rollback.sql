begin;
-- 20261226170000_agreement_clauses의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 되돌리는 것: 조항 표, 갈아 끼우기 함수, 연결 표의 새 칸 7개·검사·유일 조건, 교섭 건 구분의 'separate', 기록 1행.
-- 조항 줄이 한 줄이라도 있거나, 구분이 '별도 합의'인 교섭 건이 있거나, 합의서 줄에 종류·유효기간·글 상태가 적혀 있으면 멈춘다
--   (사용자 자료가 생긴 뒤에는 되돌리기 대신 기능 끄기 — 자료 보존). 조항 줄은 Drive 원본에서 다시 만들 수 있는 사본이다.
-- 다른 표·허용 행·자료실 자료·Drive 원본은 그대로.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261226170000' and name = 'agreement_clauses') <> 1 then
    raise exception 'AGREEMENT_CLAUSES_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from public.app_bargaining_clauses)
     or exists (select 1 from public.app_bargaining_cases where kind = 'separate')
     or exists (select 1 from public.app_bargaining_case_files where doc_kind is not null or valid_from is not null or valid_to is not null or text_state <> 'none') then
    raise exception 'AGREEMENT_CLAUSES_ROLLBACK_BLOCKED: rows exist, turn the feature off instead';
  end if;
end
$$;

drop function if exists public.app_bargaining_clauses_replace(uuid, text, integer, jsonb, boolean);
drop table if exists public.app_bargaining_clauses;
alter table public.app_bargaining_case_files drop constraint app_bargaining_case_files_ws_id_key;
alter table public.app_bargaining_case_files drop column doc_kind;
alter table public.app_bargaining_case_files drop column valid_from;
alter table public.app_bargaining_case_files drop column valid_to;
alter table public.app_bargaining_case_files drop column text_state;
alter table public.app_bargaining_case_files drop column text_chars;
alter table public.app_bargaining_case_files drop column split_rule;
alter table public.app_bargaining_case_files drop column split_at;
alter table public.app_bargaining_cases drop constraint app_bargaining_cases_kind_check;
alter table public.app_bargaining_cases add constraint app_bargaining_cases_kind_check
  check (kind in ('wage', 'collective', 'supplement', 'subcontract'));
delete from supabase_migrations.schema_migrations where version = '20261226170000' and name = 'agreement_clauses';
commit;
