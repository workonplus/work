begin;
-- 20261226120000_note_prop_templates의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 지우는 것: 새 표 app_note_prop_templates(검사·정책·트리거 포함), 트리거 함수 하나, 기록 1행. 기존 표·정책·권한은 이 migration이 바꾸지 않아 되돌릴 것이 없다.
-- 주의: 저장해 둔 내 틀이 있으면 멈춘다(함께 사라지고 되살릴 수 없다). 화면이 쓰기 시작한 뒤라면 화면 PR을 먼저 되돌리고,
--   사용자가 내 틀을 버려도 된다고 정한 뒤 아래 '줄이 있으면 멈춤' 검사를 지우고 다시 실행한다. 틀로 이미 만든 폴더 칸(app_note_folders)은 그대로 남는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations
      where version = '20261226120000' and name = 'note_prop_templates') <> 1 then
    raise exception 'NOTE_PROP_TEMPLATES_ROLLBACK_BLOCKED: migration record differs';
  end if;
  -- 확인과 삭제 사이에 새 틀이 들어오지 않게 먼저 잠근다.
  lock table public.app_note_prop_templates in access exclusive mode;
  if exists (select 1 from public.app_note_prop_templates) then
    raise exception 'NOTE_PROP_TEMPLATES_ROLLBACK_BLOCKED: saved templates exist';
  end if;
end
$$;

drop table public.app_note_prop_templates;
drop function private.app_note_prop_templates_guard();

delete from supabase_migrations.schema_migrations
  where version = '20261226120000' and name = 'note_prop_templates';
commit;
