-- SELECT only. 적용 전 확인(SQL Editor). 카탈로그·migration 기록과 줄 수만 읽는다(낱말·열쇠 내용 없음).
-- 'id key scans'는 번호로 줄을 찾은 횟수(옛 화면의 고치기·삭제). 앞 PR 배포 뒤 하루 간격으로 두 번 재서 늘지 않아야 한다.
-- expect: new migration absent = 예
-- expect: old keys as expected = 예
-- expect: old word index as expected = 예
-- expect: find uses word_key index = 예
-- expect: nothing else uses id = 예
-- expect: no unknown function = 예
-- expect: RLS enabled = 예
-- expect: id key scans = 기록
-- expect: photo words rows = 기록
-- expect: photo words grants hash = 기록
-- expect: photo words policies hash = 기록
-- expect: photo words triggers hash = 기록
-- expect: photo words heap KB = 기록
-- expect: photo words index KB = 기록
-- expect: database size MB = 기록
-- expect: read only transaction = 기록
select 'new migration absent' as item, case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20261220013000') then '예' else '아니오' end as value
union all select 'old keys as expected' as item, case when coalesce((select pg_get_constraintdef(oid) = 'PRIMARY KEY (id)' from pg_constraint where conrelid = to_regclass('public.app_photo_words') and conname = 'app_photo_words_pkey'), false) and coalesce((select pg_get_constraintdef(oid) = 'UNIQUE (workspace_id, source, item_key, word)' from pg_constraint where conrelid = to_regclass('public.app_photo_words') and conname = 'app_photo_words_unique'), false) then '예' else '아니오' end as value
union all select 'old word index as expected' as item, case when pg_get_indexdef(to_regclass('public.app_photo_words_word_idx')) = 'CREATE INDEX app_photo_words_word_idx ON public.app_photo_words USING btree (workspace_id, lower(word) text_pattern_ops) WHERE (hidden_at IS NULL)' then '예' else '아니오' end as value
union all select 'find uses word_key index' as item, case when to_regclass('public.app_photo_words_key_idx') is not null and exists (select 1 from pg_proc where oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)') and prosrc like '%x.word_key ~>=~ q.w%') then '예' else '아니오' end as value
union all select 'nothing else uses id' as item, case when not exists (select 1 from pg_constraint where confrelid = to_regclass('public.app_photo_words')) and (select count(*) from pg_depend where refclassid = 'pg_class'::regclass and refobjid = to_regclass('public.app_photo_words') and refobjsubid = (select attnum from pg_attribute where attrelid = to_regclass('public.app_photo_words') and attname = 'id' and not attisdropped)) = 2 then '예' else '아니오' end as value
union all select 'no unknown function' as item, case when not exists (select 1 from pg_proc where prosrc ~ '\mapp_photo_words\M' and proname <> all (array['app_photo_find', 'app_photo_words_auto_fix', 'app_photo_words_hide_count'])) then '예' else '아니오' end as value
union all select 'RLS enabled' as item, case when exists (select 1 from pg_class where oid = to_regclass('public.app_photo_words') and relrowsecurity) then '예' else '아니오' end as value
union all select 'id key scans' as item, coalesce((select idx_scan::text from pg_stat_user_indexes where indexrelid = to_regclass('public.app_photo_words_pkey')), '없음') as value
union all select 'photo words rows' as item, (select count(*)::text from public.app_photo_words) as value
union all select 'photo words grants hash' as item, (select md5(coalesce(c.relacl::text, 'none') || '|' || coalesce((select string_agg(a.attname || ':' || a.attacl::text, ',' order by a.attname) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null), '')) from pg_class c where c.oid = to_regclass('public.app_photo_words')) as value
union all select 'photo words policies hash' as item, (select md5(string_agg(polname || ':' || polcmd::text || ':' || polpermissive::text || ':' || polroles::text || ':' || coalesce(pg_get_expr(polqual, polrelid), '') || ':' || coalesce(pg_get_expr(polwithcheck, polrelid), ''), '|' order by polname)) from pg_policy where polrelid = to_regclass('public.app_photo_words')) as value
union all select 'photo words triggers hash' as item, (select md5(string_agg(pg_get_triggerdef(oid), '|' order by tgname)) from pg_trigger where tgrelid = to_regclass('public.app_photo_words') and not tgisinternal) as value
union all select 'photo words heap KB' as item, (pg_relation_size('public.app_photo_words'::regclass) / 1024)::text as value
union all select 'photo words index KB' as item, (pg_indexes_size('public.app_photo_words'::regclass) / 1024)::text as value
union all select 'database size MB' as item, (pg_database_size(current_database()) / 1048576)::text as value
union all select 'read only transaction' as item, current_setting('transaction_read_only') as value;
