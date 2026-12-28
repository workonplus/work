-- SELECT only. Run before dry-run/apply (SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'slug column is text not null' as item,case when exists(select 1 from pg_attribute a where a.attrelid=to_regclass('public.app_workspaces') and a.attname='slug' and a.atttypid='text'::regtype and a.attnotnull and not a.attisdropped) then '예' else '아니오' end as value
union all select 'slug has a plain unique index',case when exists(select 1 from pg_index i where i.indrelid=to_regclass('public.app_workspaces') and i.indisunique and i.indisvalid and i.indpred is null and i.indexprs is null and i.indnkeyatts=1 and i.indkey[0]=(select a.attnum from pg_attribute a where a.attrelid=to_regclass('public.app_workspaces') and a.attname='slug' and not a.attisdropped)) then '예' else '아니오' end
union all select 'row security on',case when coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.app_workspaces')),false) then '예' else '아니오' end
union all select 'new trigger absent',case when to_regprocedure('private.app_workspace_slug_keep()') is null and not exists(select 1 from pg_trigger t where t.tgrelid=to_regclass('public.app_workspaces') and t.tgname='app_workspaces_slug_keep') then '예' else '아니오' end
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270103002000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
