begin;
-- 20261228210000_call_title_person_fix의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다.
-- 바뀐 통화의 옛 제목은 이 migration이 만든 사본 표 public.app_call_title_copies에 있다(바뀐 줄만). 실행 번호를 바꿔 넣을 곳은 없다.
-- 지금 제목이 이 migration이 써 넣은 제목 그대로인 줄만 옛 제목으로 돌린다: 그사이 제목이 달라졌거나, 개인 통화함에서 업무로 옮겨 새로 채운 줄(refilled_at이 달라진 줄)은 그대로 둔다.
--   사용자가 손으로 고친 제목은 app_call_edits에 따로 있어 영향 없음. 통화함을 옮긴 줄은 id가 같으므로 두 표에서 모두 찾는다.
-- 사본 표가 없으면(이미 치웠거나 적용한 적이 없으면) 오류로 전체가 취소된다. 다 돌리면 사본 표·함수와 기록 1행을 지운다.
-- 약속 바로잡기(20261228220000)를 이미 넣었으면 그것부터 되돌린다(나중 것부터).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_feed_items, public.app_call_personal in share row exclusive mode;
update public.app_feed_items t set title = k.old_title
  from public.app_call_title_copies k where k.call_id = t.id and t.source = 'call' and t.title = k.new_title
   and t.refilled_at is not distinct from k.refilled_at;
update public.app_call_personal t set title = k.old_title
  from public.app_call_title_copies k where k.call_id = t.id and t.title = k.new_title;
drop table public.app_call_title_copies;
drop function if exists private.app_call_title_fix_run();
delete from supabase_migrations.schema_migrations where version = '20261228210000' and name = 'call_title_person_fix';
commit;
