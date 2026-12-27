begin;
-- 20261226100000_ledger_weekly_note의 짝 되돌리기. SQL Editor(폰 경로 C) 전용(승인형 rollback 모드는 cron 문·자료 행 delete를 받지 않는다).
-- 하는 것: 예약 'web2_ledger_weekly_note' 지움 → 함수 4개 지움 → 'ledger_weekly' 허용 행(켰다면) 지움 → 키 검사를 앞선 25개(ai_on·full_app 포함)로 → 기록 1행 지움.
-- 안 하는 것: 이미 만들어진 '원장 점검' 노트·폴더 지우기(사용자 노트로 그대로 남는다. 필요하면 화면에서 휴지통으로), 다른 예약·허용 행·표·권한 변경.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_operator_features in access exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations
      where version = '20261226100000' and name = 'ledger_weekly_note') <> 1 then
    raise exception 'LEDGER_WEEKLY_ROLLBACK_BLOCKED: migration record differs';
  end if;
  -- 뒤에 더해진 기능 키가 있으면 멈춘다(아래에서 25개로 다시 쓰면 그 키가 조용히 빠진다). 그때는 지금 목록에서 ledger_weekly만 뺀 글로 다시 만든다.
  if (select count(*) from pg_constraint where conrelid = 'public.app_operator_features'::regclass
        and conname = 'app_operator_features_feature_check' and contype = 'c'
        and pg_get_constraintdef(oid) ~ '''ledger_weekly'''
        and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 52) <> 1 then
    raise exception 'LEDGER_WEEKLY_ROLLBACK_BLOCKED: feature keys differ';
  end if;
  if exists (select 1 from cron.job where jobname = 'web2_ledger_weekly_note') then
    perform cron.unschedule('web2_ledger_weekly_note');
  end if;
end
$$;

drop function if exists private.app_ledger_weekly_run();
drop function if exists private.app_ledger_weekly_note(uuid, date);
drop function if exists private.app_ledger_weekly_lines(uuid, date);
drop function if exists private.app_ledger_weekly_numbers(uuid, date);

delete from public.app_operator_features where feature::text = 'ledger_weekly';

alter table public.app_operator_features drop constraint app_operator_features_feature_check;
alter table public.app_operator_features add constraint app_operator_features_feature_check
  check (feature in ('calls', 'telegram', 'gdrive_photos', 'files', 'dev_inbox', 'family', 'ai_no_cap', 'arsenal', 'outside', 'ppwu_forms', 'nojo_words', 'blog', 'photo_content', 'mcp_write', 'brief_plus', 'photo_people', 'bargaining', 'tg_send', 'ledger_tidy_dry', 'ledger_tidy', 'life', 'weekly_report', 'ai_on', 'full_app', 'tg_bot'));

delete from supabase_migrations.schema_migrations
  where version = '20261226100000' and name = 'ledger_weekly_note';
commit;
