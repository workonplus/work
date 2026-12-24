-- SELECT only. 적용 뒤 실행해 캡처한다. 예/아니오 항목은 모두 예, 'other cron jobs hash'는 precheck와 같은 값이어야 한다.
-- 'other cron jobs hash'는 기대 주석 없이 둔다: 승인형 workflow가 사전 값과 같은지 본다.
-- expect: rows past 30 days = 0
-- expect: purge ran ok (next day) = 기록
select 'purge job 1' as item, case when (select count(*) from cron.job where jobname = 'web2_tg_contacts_purge') = 1 then '예' else '아니오' end as value
union all select 'purge job schedule 19:37 UTC active', case when exists (select 1 from cron.job where jobname = 'web2_tg_contacts_purge'
  and schedule = '37 19 * * *' and active) then '예' else '아니오' end
-- 명령 글자는 md5로 비교한다. md5('select private.app_tg_contacts_trash_purge()')
union all select 'purge job command', case when exists (select 1 from cron.job where jobname = 'web2_tg_contacts_purge'
  and md5(command) = md5('select private.app_tg_contacts_trash_purge()')) then '예' else '아니오' end
union all select 'purge function present', case when to_regprocedure('private.app_tg_contacts_trash_purge()') is not null then '예' else '아니오' end
union all select 'purge function not callable by API roles', case when to_regprocedure('private.app_tg_contacts_trash_purge()') is not null
  and not has_function_privilege('anon', 'private.app_tg_contacts_trash_purge()', 'execute')
  and not has_function_privilege('authenticated', 'private.app_tg_contacts_trash_purge()', 'execute')
  and not has_function_privilege('service_role', 'private.app_tg_contacts_trash_purge()', 'execute') then '예' else '아니오' end
union all select 'migration recorded', case when (select count(*) from supabase_migrations.schema_migrations
  where version = '20261227130000' and name = 'tg_contacts_trash_purge') = 1 then '예' else '아니오' end
union all select 'other cron jobs hash', coalesce((select md5(string_agg(jobid::text || ':' || jobname || ':' || schedule || ':' || active::text || ':' || md5(command), ',' order by jobid))
  from cron.job where jobname is distinct from 'web2_tg_contacts_purge'), 'none')
union all select 'rows past 30 days', (select count(*) from public.app_tg_contacts where deleted_at < now() - interval '30 days')::text
-- 다음 날(04:37 KST 뒤) 다시 보면 좋은 것: 정리 예약이 한 번 돌았는가(성공).
union all select 'purge ran ok (next day)', case when exists (select 1 from cron.job_run_details d join cron.job j on j.jobid = d.jobid
  where j.jobname = 'web2_tg_contacts_purge' and d.status = 'succeeded') then '예' else '아니오(첫 실행 전이면 정상)' end;
