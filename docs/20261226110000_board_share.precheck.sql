-- SELECT only. Aggregates and hashes; no board, note or page title, text or link value. Run before dry-run/apply (also the dry-run before/after comparison).
-- 적용 전 기대: 앞 단계 기록 있음 / 새 기록·새 표·새 함수 없음 / PostgreSQL 15 이상 / 기존 표 RLS 켜짐 / 주인 확인 함수 있음.
--   그 밖의 해시는 사후 확인과 같은 값이어야 한다(공유 페이지·링크·보드 표의 칸·제약·정책·권한·트리거는 바뀌지 않는다).
-- 이 값이 다르면 적용하지 않고 멈춘다(권한·정책을 넓히지 않는다).
-- expect: prerequisite recorded = 예
-- expect: new migration absent = 예
-- expect: new table absent = 예
-- expect: new function absent = 예
-- expect: server version 15 or later = 예
-- expect: RLS on existing tables = 예
-- expect: owner check function = 예
-- expect: existing tables columns hash = 기록
-- expect: existing tables constraints hash = 기록
-- expect: existing tables policies hash = 기록
-- expect: existing tables grants hash = 기록
-- expect: existing tables triggers hash = 기록
select 'prerequisite recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where (version='20261020005000' and name='share_pages_links') or (version='20261205140000' and name='note_boards_folders'))=2 then '예' else '아니오' end as value
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261226110000') then '예' else '아니오' end
union all select 'new table absent',case when to_regclass('public.app_board_share_pages') is null then '예' else '아니오' end
union all select 'new function absent',case when to_regprocedure('public.app_board_share_seen(uuid)') is null then '예' else '아니오' end
union all select 'server version 15 or later',case when current_setting('server_version_num')::integer>=150000 then '예' else '아니오' end
union all select 'RLS on existing tables',case when (select count(*) from pg_class where oid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards')) and relrowsecurity)=3 then '예' else '아니오' end
union all select 'owner check function',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset) then '예' else '아니오' end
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
