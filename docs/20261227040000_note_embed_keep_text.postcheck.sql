-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 표 줄 없음). 적용 뒤 expect 줄이 없는 항목은 모두 예. 되돌린 뒤에는 아니오.
-- expect: note triggers = 기록
select 'migration recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261227040000' and name='note_embed_keep_text')=1 then '예' else '아니오' end as value
union all select 'keep function: invoker, empty search_path, nobody executes directly',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_note_embed_keep_text()') and not prosecdef and proconfig=array['search_path=""'] and not has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute'))=1 then '예' else '아니오' end
union all select 'keep trigger on and bound to the function',case when (select count(*) from pg_trigger where tgrelid=to_regclass('public.app_notes') and tgname='app_note_embed_keep_text' and tgenabled='O' and not tgisinternal and tgfoid=to_regprocedure('private.app_note_embed_keep_text()'))=1 then '예' else '아니오' end
union all select 'note RLS on',case when exists(select 1 from pg_class where oid=to_regclass('public.app_notes') and relrowsecurity) then '예' else '아니오' end
union all select 'note triggers',(select count(*)::text from pg_trigger where tgrelid=to_regclass('public.app_notes') and not tgisinternal);
