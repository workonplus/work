-- SELECT only. 적용 전에 실행해 캡처한다. 카탈로그·cron 예약 표·migration 기록·주소록 휴지통의 '30일 지난 줄 수'만 읽는다(줄 내용은 읽지 않음).
-- expect: pg_cron ready = 예
-- expect: cron timezone UTC = 예
-- expect: contacts table with trash column = 예
-- expect: no foreign key to contacts = 예
-- expect: purge function absent = 예
-- expect: purge job absent = 예
-- expect: new migration absent = 예
-- expect: rows past 30 days = 0
-- expect: other cron jobs hash = 기록
-- 30일 지난 줄이 0이 아니면 적용하지 말고 멈춘다(그 줄을 복구할지 지울지 먼저 정한다).
select 'pg_cron ready' as item, case when to_regprocedure('cron.schedule(text,text,text)') is not null
  and to_regprocedure('cron.unschedule(text)') is not null then '예' else '아니오' end as value
union all select 'cron timezone UTC', case when coalesce(current_setting('cron.timezone', true), '') in ('GMT', 'UTC', 'Etc/UTC') then '예' else '아니오' end
union all select 'contacts table with trash column', case when (select count(*) from pg_attribute where attrelid = to_regclass('public.app_tg_contacts')
  and attname = 'deleted_at' and atttypid = 'timestamptz'::regtype and not attisdropped) = 1 then '예' else '아니오' end
union all select 'no foreign key to contacts', case when not exists (select 1 from pg_constraint where contype = 'f' and confrelid = to_regclass('public.app_tg_contacts')) then '예' else '아니오' end
union all select 'purge function absent', case when to_regprocedure('private.app_tg_contacts_trash_purge()') is null then '예' else '아니오' end
union all select 'purge job absent', case when not exists (select 1 from cron.job where jobname = 'web2_tg_contacts_purge') then '예' else '아니오' end
union all select 'new migration absent', case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20261227130000') then '예' else '아니오' end
union all select 'rows past 30 days', (select count(*) from public.app_tg_contacts where deleted_at < now() - interval '30 days')::text
union all select 'other cron jobs hash', coalesce((select md5(string_agg(jobid::text || ':' || jobname || ':' || schedule || ':' || active::text || ':' || md5(command), ',' order by jobid))
  from cron.job where jobname is distinct from 'web2_tg_contacts_purge'), 'none');
