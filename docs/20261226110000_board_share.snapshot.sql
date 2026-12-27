-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- Schema snapshot of the three existing tables the new table refers to (app_share_pages: page FK; app_note_boards: board FK;
-- app_share_page_links: the link path the new table rides on). The new table and function are absent before apply.
select 'column' as kind,a.attrelid::regclass::text||'.'||a.attname as name,format_type(a.atttypid,a.atttypmod)||':required='||a.attnotnull::text||':default='||coalesce(pg_get_expr(d.adbin,d.adrelid),'none')||':acl='||coalesce(a.attacl::text,'none') as definition
from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
where a.attrelid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards')) and a.attnum>0 and not a.attisdropped
union all select 'constraint',conrelid::regclass::text||'.'||conname,pg_get_constraintdef(oid) from pg_constraint where conrelid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards'))
union all select 'policy',polrelid::regclass::text||'.'||polname,polcmd::text||polroles::text||polpermissive::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy where polrelid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards'))
union all select 'trigger',tgrelid::regclass::text||'.'||tgname,tgenabled::text||':'||pg_get_triggerdef(oid) from pg_trigger where tgrelid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards')) and not tgisinternal
union all select 'owner RLS grants',relname,relowner::text||':'||relrowsecurity::text||':'||relforcerowsecurity::text||':'||coalesce(relacl::text,'none') from pg_class where oid in (to_regclass('public.app_share_pages'),to_regclass('public.app_share_page_links'),to_regclass('public.app_note_boards'))
union all select 'new table','app_board_share_pages',case when to_regclass('public.app_board_share_pages') is null then 'absent' else 'present' end
union all select 'new function','app_board_share_seen',case when to_regprocedure('public.app_board_share_seen(uuid)') is null then 'absent' else 'present' end
union all select 'migration',version,name from supabase_migrations.schema_migrations where version in ('20261020005000','20261205140000','20261226110000')
order by 1,2;
