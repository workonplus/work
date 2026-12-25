begin;
-- 20261228020000_call_title_person_fix의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다.
-- 이 migration은 통화 제목 글만 고쳤고 옛 제목을 따로 적어 두지 않는다. 옛 제목은 승인형 DB workflow가 적용 직전에 만든 사본 표에 있다:
--   ops_backup."20261228020000_app_feed_items_<run_id>", ops_backup."20261228020000_app_call_personal_<run_id>" (run_id = 적용한 실행 번호).
-- 되돌릴 때는 아래 두 update의 <run_id>를 실제 번호로 바꾼다(그 사이 사용자가 손으로 고친 제목은 app_call_edits에 따로 있어 영향 없음.
--   개인 통화함에서 업무로 옮겨 제목을 새로 채운 줄(refilled_at이 달라진 줄)은 새 제목을 그대로 둔다).
-- 사본 표가 없으면(이름을 안 바꾸면) 오류로 전체가 취소된다 — 기록 1행만 지우려면 update 두 줄을 빼고 실행한다(제목은 고친 채로 남음. 서버 규칙과 같은 결과라 해가 없다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
update public.app_feed_items t set title = b.title, updated_at = now()
  from ops_backup."20261228020000_app_feed_items_<run_id>" b where b.id = t.id and t.source = 'call' and t.title is distinct from b.title
   and t.refilled_at is not distinct from b.refilled_at;
update public.app_call_personal t set title = b.title, updated_at = now()
  from ops_backup."20261228020000_app_call_personal_<run_id>" b where b.id = t.id and t.title is distinct from b.title;
delete from supabase_migrations.schema_migrations where version = '20261228020000' and name = 'call_title_person_fix';
commit;
