-- SELECT only. 적용 전 저장(캡처): 바꿀 예약의 시각과 명령 해시, 매일 정리 함수의 본문 해시·실행권, 백업 사본 이름·크기. 명령 글자는 남기지 않는다(원문은 저장소 migration과 짝 rollback).
select 'cron' as kind, jobname as name, schedule || ' md5=' || md5(command) as definition from cron.job where jobname in ('web2_feed_tick','web2_tgb_alert_tick','web2_tg_contacts_auto_tick','web2_cron_history_trim')
union all select 'function', 'private.app_retention_daily()', 'prosrc_md5=' || md5(p.prosrc) || ' secdef=' || p.prosecdef::text || ' acl=' || coalesce(p.proacl::text, 'default') from pg_proc p where p.oid = to_regprocedure('private.app_retention_daily()')
union all select 'backup table', c.relname, (pg_total_relation_size(c.oid) / 1024)::text || 'KB' from pg_class c where c.relnamespace = to_regnamespace('ops_backup') and c.relkind = 'r'
union all select 'history', version, name from supabase_migrations.schema_migrations where version = '20270205000000'
order by 1, 2;
