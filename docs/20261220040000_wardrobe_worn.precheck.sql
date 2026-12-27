-- SELECT only. Run before dry-run/apply (SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261220040000') then '예' else '아니오' end as value
union all select 'owner helper',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef) then '예' else '아니오' end
union all select 'folder view function is the wardrobe_source version',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_note_folder_set_table_view(uuid,jsonb)')
  and prosecdef and proconfig=array['search_path=""'] and md5(prosrc)='ee3b68f5714636f545241e8559920409')=1 then '예' else '아니오' end
union all select 'folder view function runs for authenticated only',case when has_function_privilege('authenticated',to_regprocedure('public.app_note_folder_set_table_view(uuid,jsonb)'),'execute')
  and not has_function_privilege('anon',to_regprocedure('public.app_note_folder_set_table_view(uuid,jsonb)'),'execute')
  and not has_function_privilege('service_role',to_regprocedure('public.app_note_folder_set_table_view(uuid,jsonb)'),'execute') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
