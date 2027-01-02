-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 찾기 함수 본문 해시 적용 전 → 뒤: 77f3364d7b3c245b464b5c049344e95c → d97db46191f0b64cfaaa953ebd9e7447.
with t as (select c.oid from pg_class c where c.relnamespace='public'::regnamespace and c.relname in ('app_photo_descs','app_photo_words','app_onedrive_photos') and c.relkind='r')
select 'table' as kind,t.oid::regclass::text as name,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') as definition from t join pg_class c on c.oid=t.oid
union all select 'policy',p.polrelid::regclass::text||'.'||p.polname,p.polcmd::text||':'||coalesce(pg_get_expr(p.polqual,p.polrelid),'')||':'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'') from pg_policy p join t on t.oid=p.polrelid
union all select 'function',p.oid::regprocedure::text,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(p.proconfig::text,'none')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) from pg_proc p where p.pronamespace in ('public'::regnamespace,'private'::regnamespace) and (p.proname='app_photo_find' or p.proname in ('app_photo_desc_save','app_photo_desc_drive'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20270217000000','20270221000000')
order by 1,2,3;
