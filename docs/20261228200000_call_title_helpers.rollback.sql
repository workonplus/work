begin;
-- 20261228200000_call_title_helpers의 짝 되돌리기(= 바로잡기가 끝난 뒤 치우기). SQL Editor 새 쿼리 창(+)에서 실행한다. 글자 함수 열과 기록 1행만 지운다.
-- 표·자료는 이 migration이 바꾸지 않았다. 뒤의 바로잡기(20261228210000·20261228220000)를 아직 넣지 않았다면 그것들은 이 함수가 없어 사전 확인에서 멈춘다(자료는 그대로).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
-- 약속 바로잡기(20261228220000)가 한 번 쓴 함수도 함께 치운다(없으면 지나간다).
drop function if exists private.app_ledger_commitment_fix_run();
drop function if exists private.app_call_title_person(text, text, text);
drop function if exists private.app_call_person_part(text);
drop function if exists private.app_call_name_noun(text, text);
drop function if exists private.app_call_name_maybe(text);
drop function if exists private.app_call_name_sure(text);
drop function if exists private.app_call_name_is_label(text);
drop function if exists private.app_call_name_glued(text);
drop function if exists private.app_call_name_is_person(text);
drop function if exists private.app_call_name_clean(text, integer);
drop function if exists private.app_call_name_roles();
delete from supabase_migrations.schema_migrations where version = '20261228200000' and name = 'call_title_helpers';
commit;
