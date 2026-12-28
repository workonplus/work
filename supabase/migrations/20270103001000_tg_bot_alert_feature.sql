begin;
-- 텔레그램 봇 알림 표 셋(app_tg_bot_alert_state·_items·_sent)에 '봇 기능(tg_bot) 작업공간만' 제한 정책을 더한다(같은 때 만든 다른 새 기능 표와 같은 모양).
--   봇의 읽기·쓰기 도구와 예약 알림은 지금도 tg_bot 허용이 있는 작업공간에서만 돌므로 봇 동작은 그대로다.
--   멈춤: 표 셋의 RLS가 꺼져 있음 · 정책이 처음 그대로(표마다 하나)가 아님 · 도우미 함수나 허용 키가 없음.
-- 안 하는 것: 있는 정책·권한·표·칸·함수·자료 변경, 허용 정책 더하기, rtw_* 객체.
-- 짝: docs/20270103001000_tg_bot_alert_feature.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270103001000')
     or not ((select count(*) from supabase_migrations.schema_migrations where version='20261226010000' and name='tgb_alerts') = 1)
     or not ((select count(*) from pg_class c join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relname = any(array['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent']) and c.relrowsecurity) = 3)
     or (select count(*) from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relname = any(array['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent'])) <> 3
     or (select count(*) from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relname = any(array['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent']) and p.polpermissive) <> 3
     or not (to_regprocedure('private.app_my_feature_workspaces(text)') is not null and to_regprocedure('private.app_workspace_has_feature(uuid, text)') is not null and has_function_privilege('authenticated',to_regprocedure('private.app_my_feature_workspaces(text)'),'execute') and has_function_privilege('authenticated',to_regprocedure('private.app_workspace_has_feature(uuid, text)'),'execute'))
     or not exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_operator_features') and conname='app_operator_features_feature_check' and pg_get_constraintdef(oid) ~ '''tg_bot''') then
    raise exception 'TG_BOT_ALERT_FEATURE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create policy tg_bot_alert_feature_only on public.app_tg_bot_alert_state as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('tg_bot'))))
  with check (private.app_workspace_has_feature(workspace_id, 'tg_bot'));
create policy tg_bot_alert_feature_only on public.app_tg_bot_alert_items as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('tg_bot'))))
  with check (private.app_workspace_has_feature(workspace_id, 'tg_bot'));
create policy tg_bot_alert_feature_only on public.app_tg_bot_alert_sent as restrictive for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('tg_bot'))))
  with check (private.app_workspace_has_feature(workspace_id, 'tg_bot'));


do $$
begin
  if (select count(*) from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relname = any(array['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent'])) <> 6
     or (select count(*) from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relname = any(array['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent']) and p.polname='tg_bot_alert_feature_only' and not p.polpermissive and p.polcmd='*' and p.polroles=array['authenticated'::regrole]::oid[]) <> 3
     or not ((select count(*) from pg_class c join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relname = any(array['app_tg_bot_alert_state','app_tg_bot_alert_items','app_tg_bot_alert_sent']) and c.relrowsecurity) = 3) then
    raise exception 'TG_BOT_ALERT_FEATURE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270103001000', 'tg_bot_alert_feature', array['one restrictive policy (workspace allowed tg_bot) added to each of the three bot alert tables; existing policies, grants, tables, functions and rows unchanged']);
commit;
