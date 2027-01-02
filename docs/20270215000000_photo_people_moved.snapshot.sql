-- SELECT only. 적용 전에 저장. 시스템 목록과 migration 기록만(앱 표 줄 없음).
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition from pg_proc p where p.proname in ('app_photo_people_list','app_photo_people_find','app_photo_people_with','app_photo_people_sync','app_photo_people_phone','app_photo_people_drive','app_photo_people_drive_ready')
union all select 'column',a.attname,format_type(a.atttypid,a.atttypmod)||':'||coalesce(a.attacl::text,'default') from pg_attribute a where a.attrelid='public.app_photo_faces'::regclass and a.attnum>0 and not a.attisdropped
union all select 'constraint',c.conname,pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid='public.app_photo_faces'::regclass
union all select 'policy',p.polname,coalesce(pg_get_expr(p.polqual,p.polrelid),'')||'|'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'') from pg_policy p where p.polrelid='public.app_photo_faces'::regclass
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261224230000','20261225000000','20270113000000','20270217000000','20270215000000')
order by 1,2,3;
