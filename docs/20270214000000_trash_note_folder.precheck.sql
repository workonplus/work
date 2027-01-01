-- SELECT only. 적용 전 pg_catalog·migration 기록만 읽는다(앱 표 줄·제목 없음). 적용 전 기대: 모두 예.
-- expect: new migration absent = 예
-- expect: document trash applied = 예
-- expect: notes table with used columns = 예
-- expect: owner check function exists = 예
-- expect: replaced function matches repository = 예
-- expect: function is for signed-in callers only = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270214000000') then '예' else '아니오' end as value
union all select 'document trash applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261218100000' and name='document_trash_db')=1 then '예' else '아니오' end
union all select 'notes table with used columns',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_notes') and not attisdropped and attname in ('id','workspace_id','kind','title','raw_text','metadata','attachments','occurred_at','deleted_at'))=9 and (select atttypid::regtype::text from pg_attribute where attrelid=to_regclass('public.app_notes') and attname='metadata')='jsonb' then '예' else '아니오' end
union all select 'owner check function exists',case when to_regprocedure('private.app_is_workspace_owner(uuid)') is not null then '예' else '아니오' end
union all select 'replaced function matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_trash_list(text)') and prosecdef and provolatile='s' and proconfig=array['search_path=""'] and md5(prosrc)='94017055beec012a65080d0960b4e8bd')=1 then '예' else '아니오' end
union all select 'function is for signed-in callers only',case when has_function_privilege('authenticated',to_regprocedure('public.app_trash_list(text)'),'execute') and not has_function_privilege('anon',to_regprocedure('public.app_trash_list(text)'),'execute') and not has_function_privilege('service_role',to_regprocedure('public.app_trash_list(text)'),'execute') and not exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where p.oid=to_regprocedure('public.app_trash_list(text)') and x.grantee=0) then '예' else '아니오' end;
