begin;
-- 20270131003000_task_attachment_refs의 짝 되돌리기(SQL Editor 새 쿼리 창, 폰 경로 C). 새 함수와 이번 기록 1행만 지운다.
-- 함수가 없으면 Edge document-actions·drive-summary는 저절로 '확인하지 못함'으로 멈춘다(지우지 않음). Edge를 먼저 되돌리지 않아도 자료가 잘못 지워지지 않는다.
-- 이미 영구 삭제된 자료 행은 이 되돌리기로 살아나지 않는다(Drive 원본은 Drive 휴지통에 30일).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270131003000' and name = 'task_attachment_refs') <> 1 then
    raise exception 'TASK_ATTACHMENT_REFS_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop function public.app_task_attachment_refs(uuid, text[]);
delete from supabase_migrations.schema_migrations where version = '20270131003000' and name = 'task_attachment_refs';
commit;
