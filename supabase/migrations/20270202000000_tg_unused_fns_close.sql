begin;
-- 텔레그램 대화 사본을 앱 DB에 두지 않기로 하며(요청 #5420, 설계 docs/design/tg-ai-off.md 7절) 부르는 곳이 없어진 화면·AI 연결용 DB 함수 10개의 실행권을 거둔다.
--   수집함 읽기 둘(app_tg_archive_day_lines·app_mcp_tg_get) · 없앤 텔레그램 목록의 방 폴더·보관·고정·안 본 것·휴지통 여덟.
--   부르는 곳 없음: 앱·Edge Function·봇·폰 앱·PC 앱·scripts·workflow·다른 DB 함수(tests/security/unused-fns-no-callers.test.mjs가 지킴).
--   멈춤: 함수가 없음 · 다른 인자 모양이 있음 · 로그인 사용자에게 이미 닫힘(되돌리기가 앞 상태보다 넓어지지 않게) · 부르는 DB 함수가 있음 · 남길 함수가 이미 닫혀 있음.
-- 안 하는 것: 함수 지우기, 표·저장된 행·정책·RLS·표 권한 변경, 권한 넓히기, rtw_* 객체.
-- 남긴 것(부르는 곳 있음): app_mcp_tg_search(봇 명령 '텔레') · app_news_room_posts · private.app_reading_body, 그리고 설계 7절 '남겨야 하는 것' 모두.
-- 차례: 화면(이 PR까지)과 Edge mcp-read가 나간 뒤. 짝: docs/20270202000000_tg_unused_fns_close.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270202000000')
     or not ((select count(*) from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname in ('app_tg_archive_day_lines', 'app_mcp_tg_get', 'app_feed_room_set', 'app_feed_room_pin', 'app_feed_room_day_set', 'app_feed_room_day_seen', 'app_feed_set_state', 'app_feed_folder_create', 'app_feed_folder_rename', 'app_feed_folder_delete')) = 10)
     or not ((select count(*) from pg_proc p where p.oid = any (array[to_regprocedure('public.app_tg_archive_day_lines(date,date)'), to_regprocedure('public.app_mcp_tg_get(text,integer,boolean,integer)'), to_regprocedure('public.app_feed_room_set(text,uuid,boolean)'), to_regprocedure('public.app_feed_room_pin(text,boolean)'), to_regprocedure('public.app_feed_room_day_set(text,date,text)'), to_regprocedure('public.app_feed_room_day_seen(text,date)'), to_regprocedure('public.app_feed_set_state(uuid,text)'), to_regprocedure('public.app_feed_folder_create(text)'), to_regprocedure('public.app_feed_folder_rename(uuid,text)'), to_regprocedure('public.app_feed_folder_delete(uuid)')])) = 10)
     or not ((select count(*) from pg_proc p where p.oid = any (array[to_regprocedure('public.app_tg_archive_day_lines(date,date)'), to_regprocedure('public.app_mcp_tg_get(text,integer,boolean,integer)'), to_regprocedure('public.app_feed_room_set(text,uuid,boolean)'), to_regprocedure('public.app_feed_room_pin(text,boolean)'), to_regprocedure('public.app_feed_room_day_set(text,date,text)'), to_regprocedure('public.app_feed_room_day_seen(text,date)'), to_regprocedure('public.app_feed_set_state(uuid,text)'), to_regprocedure('public.app_feed_folder_create(text)'), to_regprocedure('public.app_feed_folder_rename(uuid,text)'), to_regprocedure('public.app_feed_folder_delete(uuid)')]) and has_function_privilege('authenticated', p.oid, 'execute')) = 10)
     or not ((select count(*) from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where p.prokind = 'f' and ns.nspname in ('public', 'private') and p.prosrc ~ '\y(app_tg_archive_day_lines|app_mcp_tg_get|app_feed_room_set|app_feed_room_pin|app_feed_room_day_set|app_feed_room_day_seen|app_feed_set_state|app_feed_folder_create|app_feed_folder_rename|app_feed_folder_delete)\y') = 0)
     or not ((select count(*) from pg_proc p where p.oid = any (array[to_regprocedure('public.app_mcp_tg_search(text,text,date,date,text,integer)'), to_regprocedure('public.app_feed_room_news_set(text,text)'), to_regprocedure('public.app_feed_room_ai(text,boolean)'), to_regprocedure('public.app_feed_room_day_lines(date,date)'), to_regprocedure('public.app_feed_summary_edit(uuid,text,date,jsonb)')]) and has_function_privilege('authenticated', p.oid, 'execute')) + (select count(*) from pg_proc p where p.oid = any (array[to_regprocedure('public.app_feed_room_touch(uuid,text,text,text,text)'), to_regprocedure('public.app_news_room_posts(uuid,text,jsonb)'), to_regprocedure('public.app_news_room_take(uuid,text,jsonb)'), to_regprocedure('public.app_tg_promise_scope(uuid,text,date,text)'), to_regprocedure('public.app_tg_promise_save(uuid,text,text,jsonb)')]) and has_function_privilege('service_role', p.oid, 'execute')) = 10) then
    raise exception 'TG_UNUSED_FNS_CLOSE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

revoke all on function public.app_tg_archive_day_lines(date, date) from public, anon, authenticated, service_role;
revoke all on function public.app_mcp_tg_get(text, integer, boolean, integer) from public, anon, authenticated, service_role;
revoke all on function public.app_feed_room_set(text, uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.app_feed_room_pin(text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.app_feed_room_day_set(text, date, text) from public, anon, authenticated, service_role;
revoke all on function public.app_feed_room_day_seen(text, date) from public, anon, authenticated, service_role;
revoke all on function public.app_feed_set_state(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.app_feed_folder_create(text) from public, anon, authenticated, service_role;
revoke all on function public.app_feed_folder_rename(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.app_feed_folder_delete(uuid) from public, anon, authenticated, service_role;

do $$
begin
  if not ((select count(*) from pg_proc p where p.oid = any (array[to_regprocedure('public.app_tg_archive_day_lines(date,date)'), to_regprocedure('public.app_mcp_tg_get(text,integer,boolean,integer)'), to_regprocedure('public.app_feed_room_set(text,uuid,boolean)'), to_regprocedure('public.app_feed_room_pin(text,boolean)'), to_regprocedure('public.app_feed_room_day_set(text,date,text)'), to_regprocedure('public.app_feed_room_day_seen(text,date)'), to_regprocedure('public.app_feed_set_state(uuid,text)'), to_regprocedure('public.app_feed_folder_create(text)'), to_regprocedure('public.app_feed_folder_rename(uuid,text)'), to_regprocedure('public.app_feed_folder_delete(uuid)')]) and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and coalesce(p.proacl::text, '=') !~ '(^|[{,])=') = 10)
     or not ((select count(*) from pg_proc p where p.oid = any (array[to_regprocedure('public.app_mcp_tg_search(text,text,date,date,text,integer)'), to_regprocedure('public.app_feed_room_news_set(text,text)'), to_regprocedure('public.app_feed_room_ai(text,boolean)'), to_regprocedure('public.app_feed_room_day_lines(date,date)'), to_regprocedure('public.app_feed_summary_edit(uuid,text,date,jsonb)')]) and has_function_privilege('authenticated', p.oid, 'execute')) + (select count(*) from pg_proc p where p.oid = any (array[to_regprocedure('public.app_feed_room_touch(uuid,text,text,text,text)'), to_regprocedure('public.app_news_room_posts(uuid,text,jsonb)'), to_regprocedure('public.app_news_room_take(uuid,text,jsonb)'), to_regprocedure('public.app_tg_promise_scope(uuid,text,date,text)'), to_regprocedure('public.app_tg_promise_save(uuid,text,text,jsonb)')]) and has_function_privilege('service_role', p.oid, 'execute')) = 10) then
    raise exception 'TG_UNUSED_FNS_CLOSE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270202000000', 'tg_unused_fns_close', array['execute revoked from PUBLIC, anon, authenticated and service_role on ten functions with no caller after the Telegram list and archive reading were removed (app_tg_archive_day_lines, app_mcp_tg_get, app_feed_room_set, app_feed_room_pin, app_feed_room_day_set, app_feed_room_day_seen, app_feed_set_state, app_feed_folder_create, app_feed_folder_rename, app_feed_folder_delete); function bodies, tables, policies and rows unchanged']);
commit;
