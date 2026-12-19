-- SELECT only. 적용 뒤 한 번, VACUUM 뒤 한 번 더. 예/아니오는 모두 예, 'grants·policies·triggers hash'는 precheck와 같아야 한다.
-- 줄 수는 그사이 사용자가 더하거나 지운 만큼만 다를 수 있다. 표(heap) 크기는 VACUUM 뒤에 준다.
-- expect: migration recorded = 예
-- expect: new primary key = 예
-- expect: id column gone = 예
-- expect: only two valid indexes = 예
-- expect: RLS enabled = 예
-- expect: photo words rows = 기록
-- expect: photo words grants hash = 기록
-- expect: photo words policies hash = 기록
-- expect: photo words triggers hash = 기록
-- expect: photo words heap KB = 기록
-- expect: photo words index KB = 기록
-- expect: database size MB = 기록
select 'migration recorded' as item, case when (select count(*) from supabase_migrations.schema_migrations where version = '20261220013000' and name = 'photo_words_pk') = 1 then '예' else '아니오' end as value
union all select 'new primary key' as item, case when coalesce((select pg_get_constraintdef(oid) = 'PRIMARY KEY (workspace_id, source, item_key, word)' from pg_constraint where conrelid = to_regclass('public.app_photo_words') and conname = 'app_photo_words_pkey'), false) then '예' else '아니오' end as value
union all select 'id column gone' as item, case when not exists (select 1 from pg_attribute where attrelid = to_regclass('public.app_photo_words') and attname = 'id' and not attisdropped) then '예' else '아니오' end as value
union all select 'only two valid indexes' as item, case when (select count(*) from pg_index where indrelid = to_regclass('public.app_photo_words')) = 2 and not exists (select 1 from pg_index where indrelid = to_regclass('public.app_photo_words') and not (indisvalid and indisready)) and to_regclass('public.app_photo_words_key_idx') is not null then '예' else '아니오' end as value
union all select 'RLS enabled' as item, case when exists (select 1 from pg_class where oid = to_regclass('public.app_photo_words') and relrowsecurity) then '예' else '아니오' end as value
union all select 'photo words rows' as item, (select count(*)::text from public.app_photo_words) as value
union all select 'photo words grants hash' as item, (select md5(coalesce(c.relacl::text, 'none') || '|' || coalesce((select string_agg(a.attname || ':' || a.attacl::text, ',' order by a.attname) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null), '')) from pg_class c where c.oid = to_regclass('public.app_photo_words')) as value
union all select 'photo words policies hash' as item, (select md5(string_agg(polname || ':' || polcmd::text || ':' || polpermissive::text || ':' || polroles::text || ':' || coalesce(pg_get_expr(polqual, polrelid), '') || ':' || coalesce(pg_get_expr(polwithcheck, polrelid), ''), '|' order by polname)) from pg_policy where polrelid = to_regclass('public.app_photo_words')) as value
union all select 'photo words triggers hash' as item, (select md5(string_agg(pg_get_triggerdef(oid), '|' order by tgname)) from pg_trigger where tgrelid = to_regclass('public.app_photo_words') and not tgisinternal) as value
union all select 'photo words heap KB' as item, (pg_relation_size('public.app_photo_words'::regclass) / 1024)::text as value
union all select 'photo words index KB' as item, (pg_indexes_size('public.app_photo_words'::regclass) / 1024)::text as value
union all select 'database size MB' as item, (pg_database_size(current_database()) / 1048576)::text as value;
