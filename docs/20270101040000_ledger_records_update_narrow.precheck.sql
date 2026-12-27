-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 예/아니오 항목은 모두 예. 나머지는 기록만(사후 확인이 같은 이름 항목을 같은 값인지 본다).
-- expect: recent migrations = 기록
-- expect: ledger records policies = 2
-- expect: ledger records policies hash = 기록
-- expect: ledger records triggers = 기록
-- expect: insert columns hash = 기록
-- expect: other ledger tables column grants hash = 기록
select 'ledger schema recorded (20261021082000)' as item,case when exists(select 1 from supabase_migrations.schema_migrations where version='20261021082000') then '예' else '아니오' end as value
union all select 'update columns are the first 23',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_ledger_records') and attnum>0 and not attisdropped and has_column_privilege('authenticated',attrelid,attnum,'update'))=23 and not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_ledger_records') and attnum>0 and not attisdropped and has_column_privilege('authenticated',attrelid,attnum,'update') and attname not in ('commitment_status','confidence','counterparty','date_end','date_note','date_precision','date_start','decision_reason','decision_type','event_status','evidence_type','follow_up_on','importance','note','scope','sensitivity','summary','supersede_reason','superseded_by','title','topic_id','validity','verification')) then '예' else '아니오' end
union all select 'authenticated has no table-wide update',case when not has_table_privilege('authenticated',to_regclass('public.app_ledger_records'),'update') then '예' else '아니오' end
union all select 'authenticated keeps select and delete',case when has_table_privilege('authenticated',to_regclass('public.app_ledger_records'),'select') and has_table_privilege('authenticated',to_regclass('public.app_ledger_records'),'delete') then '예' else '아니오' end
union all select 'anon and service_role have no column privilege',case when not has_any_column_privilege('anon',to_regclass('public.app_ledger_records'),'select,insert,update') and not has_any_column_privilege('service_role',to_regclass('public.app_ledger_records'),'select,insert,update') then '예' else '아니오' end
union all select 'ledger records RLS on',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_ledger_records')) then '예' else '아니오' end
union all select 'ledger records policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_ledger_records'))
union all select 'ledger records policies hash',(select md5(coalesce(string_agg(polname||':'||polcmd::text||':'||polpermissive::text||':'||polroles::regrole[]::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),''),'|' order by polname),'')) from pg_policy where polrelid=to_regclass('public.app_ledger_records'))
union all select 'ledger records triggers',(select count(*)::text from pg_trigger where tgrelid=to_regclass('public.app_ledger_records') and not tgisinternal and tgenabled='O')
union all select 'insert columns hash',(select md5(coalesce(string_agg(attname::text,',' order by attnum),'')) from pg_attribute where attrelid=to_regclass('public.app_ledger_records') and attnum>0 and not attisdropped and has_column_privilege('authenticated',attrelid,attnum,'insert'))
union all select 'other ledger tables column grants hash',(select md5(coalesce(string_agg(attrelid::regclass::text||'.'||attname||':'||coalesce(attacl::text,'none'),'|' order by attrelid::regclass::text,attnum),'')) from pg_attribute where attrelid in (select oid from pg_class where relnamespace='public'::regnamespace and relkind='r' and relname like 'app\_ledger\_%' and relname<>'app_ledger_records') and attnum>0 and not attisdropped)
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270101040000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
