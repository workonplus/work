-- SELECT only. Run before dry-run/apply. pg_catalog·cron 예약 표·migration 기록만 읽는다(앱 표 줄 없음).
-- 적용 전 기대: 모두 예. recent migrations·other cron jobs hash는 기록만(사후 확인이 같은 값인지 본다).
-- expect: recent migrations = 기록
-- expect: other cron jobs hash = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261223190000') then '예' else '아니오' end as value
union all select 'new table absent',case when to_regclass('public.app_input_drafts') is null then '예' else '아니오' end
union all select 'new functions absent',case when not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname like 'app\_input\_draft%') then '예' else '아니오' end
union all select 'owner check function present',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset) then '예' else '아니오' end
union all select 'login claims function present',case when to_regprocedure('auth.jwt()') is not null then '예' else '아니오' end
union all select 'pg_cron ready',case when to_regprocedure('cron.schedule(text,text,text)') is not null and to_regprocedure('cron.unschedule(text)') is not null then '예' else '아니오' end
union all select 'cron timezone UTC',case when coalesce(current_setting('cron.timezone',true),'') in ('GMT','UTC','Etc/UTC') then '예' else '아니오' end
union all select 'expire job absent',case when not exists(select 1 from cron.job where jobname='web2_input_drafts_expire') then '예' else '아니오' end
union all select 'other cron jobs hash',coalesce((select md5(string_agg(jobid::text||':'||jobname||':'||schedule||':'||active::text||':'||md5(command),',' order by jobid)) from cron.job where jobname is distinct from 'web2_input_drafts_expire'),'none')
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
