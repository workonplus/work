-- SELECT only. Run before dry-run/apply (SQL Editor, phone path C). Aggregates only; no row values. pg_catalog·migration 기록·개수만 읽는다(작업공간 id·이름·자료 없음).
-- 적용 전 기대: 예 8개, calls·full_app이 같은 1곳. 나머지 개수는 기록만(쓰기가 좁혀질 작업공간 수를 보는 재료).
-- expect: calls rows = 1
-- expect: full_app rows = 1
-- expect: full_app rows on calls workspace = 1
-- expect: workspaces = 기록
-- expect: workspaces without full_app = 기록
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261227070000') then '예' else '아니오' end as value
union all select 'prerequisites recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261225020000' and name='slim_users_ai_off')
  and exists(select 1 from supabase_migrations.schema_migrations where version='20261217180000' and name='mcp_clients')
  and exists(select 1 from supabase_migrations.schema_migrations where version='20261226000000' and name='tg_bot_db') then '예' else '아니오' end
union all select 'target tables present',case when to_regclass('public.app_documents') is not null and not exists(select 1 from unnest(array[to_regclass('public.app_photo_tags'),to_regclass('public.app_photo_tag_items'),to_regclass('public.app_photo_alikes'),to_regclass('public.app_photo_word_skips'),to_regclass('public.app_photo_info_edits')]) t(r) where t.r is null) then '예' else '아니오' end
union all select 'no slim policies yet',case when not exists(select 1 from pg_policy where polname like 'slim\_full\_app\_%') then '예' else '아니오' end
union all select 'no slim trigger or function yet',case when to_regprocedure('private.app_documents_slim_update()') is null
  and not exists(select 1 from pg_trigger where tgrelid=to_regclass('public.app_documents') and tgname='app_documents_slim_update') then '예' else '아니오' end
union all select 'document columns present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_documents') and not attisdropped
  and attname in ('workspace_id','file_id','drive_url','mime_type','file_size','tags','document_date','source','description'))=9 then '예' else '아니오' end
union all select 'connection gate is the old one',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_gate(text)')
  and prosecdef and prosrc ~ 'web2_bargaining_case_get' and prosrc ~ 'app_mcp_clients' and prosrc ~ 'app_mcp_tgb_read_tools' and prosrc !~ 'full_app')=1 then '예' else '아니오' end
union all select 'feature check callable by login role',case when has_function_privilege('authenticated','private.app_workspace_has_feature(uuid,text)','execute')
  and to_regprocedure('private.app_my_feature_workspaces(text)') is not null and has_function_privilege('authenticated',to_regprocedure('private.app_my_feature_workspaces(text)'),'execute')
  and has_schema_privilege('authenticated','private','usage') then '예' else '아니오' end
union all select 'calls rows',(select count(*) from public.app_operator_features where feature='calls')::text
union all select 'full_app rows',(select count(*) from public.app_operator_features where feature::text='full_app')::text
union all select 'full_app rows on calls workspace',(select count(*) from public.app_operator_features a join public.app_operator_features c
  on c.workspace_id=a.workspace_id and c.feature='calls' where a.feature::text='full_app')::text
union all select 'workspaces',(select count(*) from public.app_workspaces)::text
union all select 'workspaces without full_app',(select count(*) from public.app_workspaces w
  where not exists(select 1 from public.app_operator_features f where f.workspace_id=w.id and f.feature::text='full_app'))::text
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
