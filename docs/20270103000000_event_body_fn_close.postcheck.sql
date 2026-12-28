-- SELECT only. 적용 뒤 기대: 모두 예.
select 'function still exists' as item,case when to_regprocedure('public.app_update_event_body(uuid, text)') is not null then '예' else '아니오' end as value
union all select 'closed to authenticated',case when not has_function_privilege('authenticated',to_regprocedure('public.app_update_event_body(uuid, text)'),'execute') then '예' else '아니오' end
union all select 'closed to anon',case when not has_function_privilege('anon',to_regprocedure('public.app_update_event_body(uuid, text)'),'execute') then '예' else '아니오' end
union all select 'owner keeps execute',case when has_function_privilege('postgres',to_regprocedure('public.app_update_event_body(uuid, text)'),'execute') then '예' else '아니오' end
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20270103000000' and name='event_body_fn_close') then '예' else '아니오' end;
