-- SELECT only. Aggregates and hashes; no board, note or page title, text or link value. Run after apply.
-- 적용 뒤 기대: 기록 1행 / 새 표 있음·RLS 켜짐 / 정책 1개(authenticated 읽기만) / anon·PUBLIC 권한 없음 / authenticated 쓰기 권한 없음·사본 칸 읽기 없음 /
--   service_role 지우기 없음 / 함수는 service_role만 실행·INVOKER / 새 표는 비어 있음. 기존 표 해시는 사전 확인과 같은 값.
-- expect: new table rows = 0
select 'migration recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261226110000' and name='board_share')=1 then '예' else '아니오' end as value
union all select 'new table with RLS',case when exists(select 1 from pg_class where oid=to_regclass('public.app_board_share_pages') and relrowsecurity) then '예' else '아니오' end
union all select 'one read policy for authenticated',case when (select count(*) from pg_policy where polrelid=to_regclass('public.app_board_share_pages'))=1
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_board_share_pages') and polcmd='r' and polroles=array['authenticated'::regrole]::oid[])=1 then '예' else '아니오' end
union all select 'no anon or public privilege',case when not exists(select 1 from pg_class where oid=to_regclass('public.app_board_share_pages') and relacl::text ~ '(^|[{,])(anon)?=')
  and not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_board_share_pages') and attacl::text ~ '(^|[{,])(anon)?=') then '예' else '아니오' end
union all select 'authenticated cannot write or read snapshot',case when not has_any_column_privilege('authenticated','public.app_board_share_pages','insert')
  and not has_any_column_privilege('authenticated','public.app_board_share_pages','update') and not has_table_privilege('authenticated','public.app_board_share_pages','delete')
  and not has_column_privilege('authenticated','public.app_board_share_pages','snapshot','select') then '예' else '아니오' end
union all select 'service_role cannot delete',case when not has_table_privilege('service_role','public.app_board_share_pages','delete') then '예' else '아니오' end
union all select 'seen function service_role only',case when has_function_privilege('service_role','public.app_board_share_seen(uuid)','execute')
  and not has_function_privilege('anon','public.app_board_share_seen(uuid)','execute') and not has_function_privilege('authenticated','public.app_board_share_seen(uuid)','execute')
  and exists(select 1 from pg_proc where oid=to_regprocedure('public.app_board_share_seen(uuid)') and not prosecdef and proconfig::text like '%search_path=%') then '예' else '아니오' end
union all select 'new table rows',count(*)::text from public.app_board_share_pages
union all select 'existing tables columns hash',md5(coalesce(string_agg(attrelid::regclass::text||'.'||attname||':'||format_type(atttypid,atttypmod),',' order by attrelid::regclass::text,attname),''))
  from pg_attribute where attrelid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards')) and attnum>0 and not attisdropped
union all select 'existing tables constraints hash',md5(coalesce(string_agg(conrelid::regclass::text||'.'||conname||':'||pg_get_constraintdef(oid),',' order by conrelid::regclass::text,conname),''))
  from pg_constraint where conrelid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards'))
union all select 'existing tables policies hash',md5(coalesce(string_agg(polrelid::regclass::text||'.'||polname||polcmd::text||polroles::text||polpermissive::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polrelid::regclass::text,polname),''))
  from pg_policy where polrelid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards'))
union all select 'existing tables grants hash',md5(coalesce(string_agg(c.relname||':'||c.relrowsecurity::text||':'||coalesce(c.relacl::text,'')||':'||coalesce((select string_agg(a.attname||'='||a.attacl::text,',' order by a.attname) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped and a.attacl is not null),''),'|' order by c.relname),''))
  from pg_class c where c.oid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards'))
union all select 'existing tables triggers hash',md5(coalesce(string_agg(tgrelid::regclass::text||'.'||tgname||':'||tgenabled::text||':'||pg_get_triggerdef(oid),',' order by tgrelid::regclass::text,tgname),''))
  from pg_trigger where tgrelid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards')) and not tgisinternal;
