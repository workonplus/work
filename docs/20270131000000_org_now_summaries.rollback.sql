begin;
-- 20270131000000_org_now_summaries의 짝 되돌리기(SQL Editor 새 쿼리 창, 폰 경로 C). 새 함수와 이번 기록 1행만 지운다.
-- 함수가 없으면 Edge drive-summary는 저절로 옛 요약만 쓴다. Edge를 먼저 되돌리지 않아도 사본 갱신은 멈추지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270131000000' and name = 'org_now_summaries') <> 1 then
    raise exception 'ORG_NOW_SUMMARIES_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

drop function public.app_org_now_summaries(uuid);
delete from supabase_migrations.schema_migrations where version = '20270131000000' and name = 'org_now_summaries';
commit;
