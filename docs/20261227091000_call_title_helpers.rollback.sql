begin;
-- 20261227091000_call_title_helpers의 짝 되돌리기(= 바로잡기가 끝난 뒤 치우기). SQL Editor 새 쿼리 창(+)에서 실행한다. 글자 함수 일곱과 기록 1행만 지운다.
-- 표·자료는 이 migration이 바꾸지 않았다. 뒤의 바로잡기(20261227092000·20261227093000)를 아직 넣지 않았다면 그것들은 이 함수가 없어 사전 확인에서 멈춘다(자료는 그대로).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function if exists private.app_call_title_person(text, text, text);
drop function if exists private.app_call_person_part(text);
drop function if exists private.app_call_name_of(text);
drop function if exists private.app_call_name_glued(text);
drop function if exists private.app_call_name_is_person(text);
drop function if exists private.app_call_name_clean(text, integer);
drop function if exists private.app_call_name_roles();
delete from supabase_migrations.schema_migrations where version = '20261227091000' and name = 'call_title_helpers';
commit;
