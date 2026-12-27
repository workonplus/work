-- SELECT only. 실행 전에 저장한다. 예약 표와 migration 기록만 읽는다. 예약 명령 글자는 md5로만(본문을 남기지 않는다).
select 'cron job' as kind,jobname::text as name,schedule||':'||active::text||':'||md5(command) as definition from cron.job where jobname like 'web2\_%'
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261226010000','20261226010100')
order by 1,2,3;
