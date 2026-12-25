begin;
-- 통화 제목 바로잡기(20261228210000)가 남긴 사본 표(바뀐 통화의 옛 제목·새 제목)와 그 함수를 지운다. SQL Editor 새 쿼리 창(+)에서 실행한다.
-- 되돌릴 일이 없다고 정해진 뒤에만: 지우고 나면 제목 되돌리기(docs/20261228210000_call_title_person_fix.rollback.sql)는 쓸 수 없다(표가 없어 전체 취소). 고친 제목은 그대로 남는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop table if exists public.app_call_title_copies;
drop function if exists private.app_call_title_fix_run();
commit;
