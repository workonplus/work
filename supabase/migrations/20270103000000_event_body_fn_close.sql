begin;
-- 부르는 곳이 없는 DB 함수 하나(public.app_update_event_body)의 실행권을 거둔다. 함수·표·자료는 그대로다.
--   부르는 곳 없음: 앱·Edge Function·폰 앱·PC 앱·scripts·workflow·다른 DB 함수(tests/security/unused-fns-no-callers.test.mjs가 지킴).
--   멈춤: 함수가 없음 · 다른 인자 모양이 있음 · 로그인 사용자에게 이미 닫힘(되돌리기가 앞 상태보다 넓어지지 않게) · 부르는 DB 함수가 있음.
-- 안 하는 것: 함수 지우기, 표·정책·RLS·자료 변경, 권한 넓히기, rtw_* 객체.
-- 짝: docs/20270103000000_event_body_fn_close.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270103000000')
     or to_regprocedure('public.app_update_event_body(uuid, text)') is null
     or not ((select count(*) from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.proname='app_update_event_body') = 1)
     or not has_function_privilege('authenticated', to_regprocedure('public.app_update_event_body(uuid, text)'), 'execute')
     or not ((select count(*) from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where p.prokind='f' and ns.nspname in ('public','private') and p.prosrc ~ 'app_update_event_body') = 0) then
    raise exception 'EVENT_BODY_FN_CLOSE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

revoke all on function public.app_update_event_body(uuid, text) from public, anon, authenticated;

do $$
begin
  if to_regprocedure('public.app_update_event_body(uuid, text)') is null
     or has_function_privilege('anon', to_regprocedure('public.app_update_event_body(uuid, text)'), 'execute')
     or has_function_privilege('authenticated', to_regprocedure('public.app_update_event_body(uuid, text)'), 'execute')
     or exists (select 1 from pg_proc p, unnest(p.proacl) a where p.oid = to_regprocedure('public.app_update_event_body(uuid, text)') and a::text like '=%') then
    raise exception 'EVENT_BODY_FN_CLOSE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270103000000', 'event_body_fn_close', array['execute revoked from PUBLIC, anon and authenticated on one function with no caller (app_update_event_body); function body, tables and rows unchanged']);
commit;
