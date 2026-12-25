-- SELECT only. Run before dry-run/apply. 개수와 pg_catalog·migration 기록만 읽는다(제목·이름·내용 없음).
-- 적용 전 기대: 예/아니오 줄은 모두 예. 개수 줄은 기록만(바뀔 줄 수는 docs/ops/call-title-person-count.sql로 먼저 센다).
-- expect: calls with a trusted counterpart = 기록
-- expect: calls with a user-edited title = 기록
-- expect: recent migrations = 기록
select 'counterpart basis recorded (20261215160000)' as item,case when exists(select 1 from supabase_migrations.schema_migrations where version='20261215160000') then '예' else '아니오' end as value
union all select 'title helpers recorded (20261228200000)',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261228200000') and to_regprocedure('private.app_call_title_person(text,text,text)') is not null then '예' else '아니오' end
union all select 'call edits table present',case when to_regclass('public.app_call_edits') is not null then '예' else '아니오' end
union all select 'copy table absent',case when to_regclass('public.app_call_title_copies') is null and to_regprocedure('private.app_call_title_fix_run()') is null then '예' else '아니오' end
union all select 'operator feature guards on both call tables',case when (select count(*) from pg_trigger where tgrelid in (to_regclass('public.app_feed_items'),to_regclass('public.app_call_personal')) and tgname='trg_op_feature_guard' and tgenabled='O')=2 then '예' else '아니오' end
union all select 'calls with a trusted counterpart',((select count(*) from public.app_feed_items where source='call' and counterpart_basis in ('contact','telegram'))+(select count(*) from public.app_call_personal where counterpart_basis in ('contact','telegram')))::text
union all select 'calls with a user-edited title',(select count(*)::text from public.app_call_edits where vals ? 'title')
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261228210000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
