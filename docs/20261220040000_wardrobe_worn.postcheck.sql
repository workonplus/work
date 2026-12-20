-- SELECT only. 적용 뒤 기대: 모두 예. 되돌린 뒤 기대: migration recorded 아니오 / folder view function accepts worn 아니오 / runs for authenticated only 예.
select 'migration recorded' as item,case when exists(select 1 from supabase_migrations.schema_migrations where version='20261220040000' and name='wardrobe_worn') then '예' else '아니오' end as value
union all select 'folder view function accepts worn',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_note_folder_set_table_view(uuid,jsonb)')
  and prosecdef and proconfig=array['search_path=""'] and md5(prosrc)='0b1f0dd00c86c47731fbad05fe21ede4')=1 then '예' else '아니오' end
union all select 'folder view function runs for authenticated only',case when has_function_privilege('authenticated',to_regprocedure('public.app_note_folder_set_table_view(uuid,jsonb)'),'execute')
  and not has_function_privilege('anon',to_regprocedure('public.app_note_folder_set_table_view(uuid,jsonb)'),'execute')
  and not has_function_privilege('service_role',to_regprocedure('public.app_note_folder_set_table_view(uuid,jsonb)'),'execute') then '예' else '아니오' end;
