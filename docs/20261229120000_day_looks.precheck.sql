-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 기록 내용 없음).
-- 적용 전 기대: 아래 expect 줄이 없는 항목은 모두 예.
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229120000') then '예' else '아니오' end as value
union all select 'photo words, fast find and looks applied',case when (select count(*) from supabase_migrations.schema_migrations where (version,name) in (('20261130150000','photo_words'),('20261209010000','photo_find_fast'),('20261211230000','photo_looks')))=3 then '예' else '아니오' end
union all select 'function name free',case when not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname='app_day_looks') then '예' else '아니오' end
union all select 'feature list function ready',case when exists(select 1 from pg_proc where oid=to_regprocedure('public.app_my_features()') and prosecdef and has_function_privilege('authenticated',oid,'execute')) then '예' else '아니오' end
union all select 'both tables keep RLS',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_photo_words'),to_regclass('public.app_photo_alikes')))=2 then '예' else '아니오' end
union all select 'word index present',case when to_regclass('public.app_photo_words_key_idx') is not null then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
