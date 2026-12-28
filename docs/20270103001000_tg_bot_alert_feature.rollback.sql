begin;
-- 20270103001000_tg_bot_alert_feature의 짝 되돌리기. 이번에 더한 제한 정책 셋만 지운다. 처음부터 있던 주인 정책·권한·자료는 그대로다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270103001000' and name = 'tg_bot_alert_feature') <> 1
     or (select count(*) from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relname = any(array['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent']) and p.polname='tg_bot_alert_feature_only' and not p.polpermissive and p.polcmd='*' and p.polroles=array['authenticated'::regrole]::oid[]) <> 3 then
    raise exception 'TG_BOT_ALERT_FEATURE_ROLLBACK_BLOCKED: migration record or objects differ';
  end if;
end
$$;

drop policy tg_bot_alert_feature_only on public.app_tg_bot_alert_state;
drop policy tg_bot_alert_feature_only on public.app_tg_bot_alert_items;
drop policy tg_bot_alert_feature_only on public.app_tg_bot_alert_sent;
delete from supabase_migrations.schema_migrations where version = '20270103001000' and name = 'tg_bot_alert_feature';
commit;
