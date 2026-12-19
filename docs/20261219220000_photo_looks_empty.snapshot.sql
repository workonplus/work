-- SELECT only. 적용 전 저장: 정책 정의·표 권한·줄 수·기록만(내용 없음).
select 'policy' as kind, policyname as name, cmd || ' ' || roles::text as definition from pg_policies where schemaname = 'public' and tablename = 'app_photo_looks'
union all select 'grants', 'app_photo_looks', coalesce(relacl::text, 'default') from pg_class where oid = 'public.app_photo_looks'::regclass
union all select 'rows', 'app_photo_looks', (select count(*) from public.app_photo_looks)::text
union all select 'history', version, name from supabase_migrations.schema_migrations where version = '20261219220000'
order by 1, 2;
