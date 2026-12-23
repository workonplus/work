begin;
-- 20261223190000_input_drafts의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표·예약 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 지우는 것: 예약 'web2_input_drafts_expire', 함수 다섯, 새 표 app_input_drafts, 기록 1행. 기존 표·정책·권한은 이 migration이 바꾸지 않아 되돌릴 것이 없다.
-- 살아 있는 초안(쓰던 글)이 있으면 멈춘다. 화면이 쓰기 시작한 뒤라면 화면 PR을 먼저 되돌리고, 7일 안에 저절로 비거나
--   사용자가 버려도 된다고 정한 뒤에 다시 실행한다. 지운 표시만 남은 줄은 글이 없으므로 막지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261223190000' and name = 'input_drafts') <> 1 then
    raise exception 'INPUT_DRAFTS_ROLLBACK_BLOCKED: migration record differs';
  end if;
  -- 확인과 삭제 사이에 새 초안이 들어오지 않게 먼저 잠근다.
  lock table public.app_input_drafts in access exclusive mode;
  if exists (select 1 from public.app_input_drafts where body is not null) then
    raise exception 'INPUT_DRAFTS_ROLLBACK_BLOCKED: live drafts exist';
  end if;
  if exists (select 1 from cron.job where jobname = 'web2_input_drafts_expire') then
    perform cron.unschedule('web2_input_drafts_expire');
  end if;
end
$$;

drop function if exists public.app_input_draft_save(uuid, bigint, text, text, text, jsonb);
drop function if exists public.app_input_draft_drop(uuid);
drop function if exists public.app_input_draft_take(uuid, uuid);
drop function if exists public.app_input_draft_list();
drop function if exists private.app_input_draft_ws();
drop table if exists public.app_input_drafts;
delete from supabase_migrations.schema_migrations where version = '20261223190000' and name = 'input_drafts';
commit;
