-- SELECT only. 적용 뒤 기대: 모두 예, cloud items policies는 precheck와 같은 값. added size KB·folder sums rows는 기록만(added size KB = 새 표·새 색인 둘이 차지한 크기).
-- 되돌린 뒤 기대: 새 표를 읽는 줄이 있어 이 파일은 오류로 멈춘다(표 없음) — 되돌린 뒤 확인은 snapshot을 적용 전과 견준다.
-- 줄 값은 보이지 않는다(어긋난 폴더가 있는지만 세어 예/아니오로). 뒤에도 언제든 다시 돌려 합이 어긋나지 않았는지 볼 수 있다.
-- expect: added size KB = 기록
-- expect: folder sums rows = 기록
select 'list function invoker, stable, empty search_path, authenticated only' as item,case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_cloud_list_page(text,text,text,boolean,integer,integer,text,text)')
  and not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute')
  and coalesce(proacl::text,'=X') !~ '(^|[{,])(anon|service_role)?=')=1 then '예' else '아니오' end as value
union all select 'plain function unchanged',case when (select md5(prosrc) from pg_proc where oid=to_regprocedure('public.app_cloud_list_page_plain(text,text,text,boolean,integer,integer,text,text)'))='7f17e0947dcdcff85e0fbbb4e75babe7' then '예' else '아니오' end
union all select 'keep and check functions closed to every API role',case when (select count(*) from pg_proc where oid in (to_regprocedure('private.app_cloud_folder_sums_keep()'),to_regprocedure('private.app_cloud_folder_sums_check(boolean)'))
  and proconfig=array['search_path=""'] and not has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute')
  and coalesce(proacl::text,'=X') !~ '(^|[{,])(anon|authenticated|service_role)?=')=2 then '예' else '아니오' end
union all select 'three triggers on',case when (select count(*) from pg_trigger where tgrelid=to_regclass('public.app_cloud_items') and tgenabled='O' and tgfoid=to_regprocedure('private.app_cloud_folder_sums_keep()'))=3 then '예' else '아니오' end
union all select 'folder sums RLS on, one owner read policy',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_cloud_folder_sums')) and (select count(*) from pg_policy where polrelid=to_regclass('public.app_cloud_folder_sums'))=1
  and (select count(*) from pg_policy where polrelid=to_regclass('public.app_cloud_folder_sums') and polcmd='r')=1 then '예' else '아니오' end
union all select 'folder sums read only for authenticated, closed to anon and server role',case when has_table_privilege('authenticated','public.app_cloud_folder_sums','select') and not has_table_privilege('authenticated','public.app_cloud_folder_sums','insert,update,delete,truncate')
  and not has_table_privilege('anon','public.app_cloud_folder_sums','select,insert,update,delete,truncate') and not has_table_privilege('service_role','public.app_cloud_folder_sums','select,insert,update,delete,truncate') then '예' else '아니오' end
union all select 'new indexes as written',case when pg_get_indexdef(to_regclass('public.app_cloud_items_in_idx'))='CREATE INDEX app_cloud_items_in_idx ON public.app_cloud_items USING btree (list_at, item_id) WHERE (NOT trashed)'
  and pg_get_indexdef(to_regclass('public.app_documents_live_file_idx'))='CREATE INDEX app_documents_live_file_idx ON public.app_documents USING btree (workspace_id, file_id, id) WHERE ((file_id IS NOT NULL) AND (deleted_at IS NULL))' then '예' else '아니오' end
union all select 'every folder sum equals its rows',case when not exists(select 1 from (select i.workspace_id,i.source,coalesce(i.parent_id,'') as parent_id,count(*) filter (where i.list_grp=0) as folders,count(*) filter (where i.list_grp=1) as others,count(*) filter (where i.list_grp=2) as images,count(*) filter (where i.list_grp=3) as locked,sum(i.list_mark) as mark_sum
    from public.app_cloud_items i where not i.trashed group by 1,2,3) r
  full join public.app_cloud_folder_sums s on s.workspace_id=r.workspace_id and s.source=r.source and s.parent_id=r.parent_id
  where (r.folders,r.others,r.images,r.locked,r.mark_sum) is distinct from (s.folders::bigint,s.others::bigint,s.images::bigint,s.locked::bigint,s.mark_sum)) then '예' else '아니오' end
union all select 'read tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_cloud_items'),to_regclass('public.app_cloud_stars'),to_regclass('public.app_documents')))=3 then '예' else '아니오' end
union all select 'cloud items policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_cloud_items'))
union all select 'folder sums rows',(select count(*)::text from public.app_cloud_folder_sums)
union all select 'added size KB',((pg_total_relation_size(to_regclass('public.app_cloud_folder_sums'))+pg_relation_size(to_regclass('public.app_cloud_items_in_idx'))+pg_relation_size(to_regclass('public.app_documents_live_file_idx')))/1024)::text
union all select 'migration recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20270105000000' and name='cloud_folder_sums')=1 then '예' else '아니오' end;
