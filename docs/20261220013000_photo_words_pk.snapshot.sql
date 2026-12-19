-- SELECT only. 적용 전 저장: 칸·제약·색인 정의·정책·권한과 migration 기록만(줄 내용 없음).
select 'column' as kind, a.attname::text as name, format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' not null' else '' end || coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '') || ' acl ' || coalesce(a.attacl::text, 'none') as definition
  from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where a.attrelid = to_regclass('public.app_photo_words') and a.attnum > 0 and not a.attisdropped
union all select 'constraint', conname::text, pg_get_constraintdef(oid) from pg_constraint where conrelid = to_regclass('public.app_photo_words')
union all select 'index', indexname::text, indexdef from pg_indexes where schemaname = 'public' and tablename = 'app_photo_words'
union all select 'policy', policyname::text, permissive || ' ' || cmd || ' ' || array_to_string(roles, ',') || ' using ' || coalesce(qual, 'none') || ' check ' || coalesce(with_check, 'none') from pg_policies where schemaname = 'public' and tablename = 'app_photo_words'
union all select 'table ACL', relname::text, relrowsecurity::text || ':' || coalesce(relacl::text, 'none') from pg_class where oid = to_regclass('public.app_photo_words')
union all select 'history', version, name from supabase_migrations.schema_migrations where version = '20261220013000'
order by 1, 2;
