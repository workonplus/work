begin;
-- 20261221090000_life_weekly_features의 짝 되돌리기. life·weekly_report 허용 행 2개, 키 검사(옛 20개로), 이번 기록 1행만 되돌린다. 다른 허용 행·생활·주간 보고 자료는 그대로.
-- 되돌리면 운영자 작업공간도 생활·주간 보고 메뉴가 빠진다(앱이 이 키를 보는 판이 배포돼 있으면). 그때는 앱 판을 먼저 되돌리거나 키를 다시 켠다.
-- SQL Editor(폰 경로 C) 전용이다(승인형 DB workflow rollback 모드는 자료 행 delete를 받지 않는다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_operator_features in access exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations
      where version = '20261221090000' and name = 'life_weekly_features') <> 1 then
    raise exception 'LIFE_WEEKLY_ROLLBACK_BLOCKED: migration record differs';
  end if;
end
$$;

delete from public.app_operator_features where feature::text in ('life', 'weekly_report');

alter table public.app_operator_features drop constraint app_operator_features_feature_check;
alter table public.app_operator_features add constraint app_operator_features_feature_check
  check (feature in ('calls', 'telegram', 'gdrive_photos', 'files', 'dev_inbox', 'family', 'ai_no_cap', 'arsenal', 'outside', 'ppwu_forms', 'nojo_words', 'blog', 'photo_content', 'mcp_write', 'brief_plus', 'photo_people', 'bargaining', 'tg_send', 'ledger_tidy_dry', 'ledger_tidy'));

delete from supabase_migrations.schema_migrations
  where version = '20261221090000' and name = 'life_weekly_features';
commit;
