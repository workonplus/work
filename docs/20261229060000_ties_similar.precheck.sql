-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록·줄 수만 읽는다(앱 기록 내용 없음).
-- 적용 전 기대: 아래 expect 줄이 없는 항목은 모두 예.
-- expect: recent migrations = 기록
-- expect: hidden rows = 기록
-- expect: full_app rows = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261229060000') then '예' else '아니오' end as value
union all select 'record_ties_more applied',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261223183000' and name='record_ties_more') then '예' else '아니오' end
union all select 'note_related_hidden applied',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261211091000' and name='note_related_hidden') then '예' else '아니오' end
union all select 'function name free',case when not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname='app_ties_similar') then '예' else '아니오' end
union all select 'hidden kinds are note and document',case when exists(select 1 from pg_constraint where conrelid=to_regclass('public.app_note_related_hidden') and conname='app_note_related_hidden_kind_check' and pg_get_constraintdef(oid)~'''document''' and pg_get_constraintdef(oid)!~'''meeting''') then '예' else '아니오' end
union all select 'one owner policy on hidden table',case when (select count(*) from pg_policy where polrelid=to_regclass('public.app_note_related_hidden') and pg_get_expr(polqual,polrelid)~'app_my_owner_workspaces')=1 then '예' else '아니오' end
union all select 'helpers callable',case when (select count(*) from pg_proc where oid in (to_regprocedure('public.app_my_features()'),to_regprocedure('private.app_mcp_note_locks()')) and has_function_privilege('authenticated',oid,'execute'))=2 then '예' else '아니오' end
union all select 'hidden rows',(select count(*)::text from public.app_note_related_hidden)
union all select 'full_app rows',(select count(*)::text from public.app_operator_features where feature='full_app')
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
