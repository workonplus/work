-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
with t as (select c.oid from pg_class c where c.relnamespace='public'::regnamespace and c.relname in ('app_photo_people','app_photo_clusters','app_photo_faces','app_photo_face_nots','app_photo_people_scan') and c.relkind='r')
select 'table' as kind,t.oid::regclass::text as name,'rls '||(select relrowsecurity::text from pg_class where oid=t.oid) as definition from t
union all select 'column',a.attrelid::regclass::text||'.'||a.attname,format_type(a.atttypid,a.atttypmod)||' '||a.attnotnull::text||' '||coalesce(a.attacl::text,'') from pg_attribute a join t on t.oid=a.attrelid where a.attnum>0 and not a.attisdropped
union all select 'constraint',conrelid::regclass::text||'.'||conname,pg_get_constraintdef(c.oid) from pg_constraint c join t on t.oid=c.conrelid
union all select 'index',i.indexrelid::regclass::text,pg_get_indexdef(i.indexrelid) from pg_index i join t on t.oid=i.indrelid
union all select 'policy',polrelid::regclass::text||'.'||polname,polcmd::text||':'||polroles::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy p join t on t.oid=p.polrelid
union all select 'grants',t.oid::regclass::text,coalesce((select relacl::text from pg_class where oid=t.oid),'') from t
union all select 'function',p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('app_photo_people_known','app_photo_people_trim')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261224210000','20270113000000')
order by 1,2,3;
