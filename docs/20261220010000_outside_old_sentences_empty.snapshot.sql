-- SELECT only. 적용 전 저장: 정책·권한·제약·기록만(앱 표의 줄은 읽지 않음).
select 'policy' as kind, policyname as name, cmd || ' ' || roles::text as definition from pg_policies where schemaname = 'public' and tablename = 'app_outside_sentences'
union all select 'grants', 'app_outside_sentences', coalesce(relacl::text, 'default') from pg_class where oid = 'public.app_outside_sentences'::regclass
union all select 'constraint', conname::text, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.app_outside_sentences'::regclass
union all select 'history', version, name from supabase_migrations.schema_migrations where version = '20261220010000'
order by 1, 2;
