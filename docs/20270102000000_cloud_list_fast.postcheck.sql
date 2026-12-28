-- SELECT only. 적용 뒤 기대: 모두 예, cloud items policies는 precheck와 같은 값. table size MB after는 기록만(precheck의 table size MB와 견주어 늘어난 크기를 본다).
-- 되돌린 뒤 기대: 새 함수·칸·색인 줄과 migration recorded 아니오 / 나머지 예.
-- 줄 값은 읽지 않는다(어긋난 줄의 수만 세어 예/아니오로).
-- expect: table size MB after = 기록
with f as (
  select oid,prosecdef,provolatile,proconfig,proacl,prosrc from pg_proc where oid in
   (to_regprocedure('public.app_cloud_list_page(text,text,text,boolean,integer,integer,text,text)'),to_regprocedure('public.app_cloud_list_page_plain(text,text,text,boolean,integer,integer,text,text)'))
)
select 'two list functions present' as item,case when (select count(*) from f)=2 then '예' else '아니오' end as value
union all select 'list functions invoker, stable, empty search_path, authenticated only',case when (select count(*) from f
  where not prosecdef and provolatile='s' and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('service_role',oid,'execute')
  and coalesce(proacl::text,'=X') !~ '(^|[{,])(anon|service_role)?=')=2 then '예' else '아니오' end
union all select 'earlier body kept as the plain function',case when (select md5(prosrc) from f where oid=to_regprocedure('public.app_cloud_list_page_plain(text,text,text,boolean,integer,integer,text,text)'))='7f17e0947dcdcff85e0fbbb4e75babe7' then '예' else '아니오' end
union all select 'name key helper immutable, invoker, empty search_path, authenticated and server role only',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_cloud_name_key(text)')
  and not prosecdef and provolatile='i' and proconfig=array['search_path=""'] and has_function_privilege('authenticated',oid,'execute') and has_function_privilege('service_role',oid,'execute')
  and not has_function_privilege('anon',oid,'execute') and coalesce(proacl::text,'=X') !~ '(^|[{,])(anon)?=')=1 then '예' else '아니오' end
union all select 'four stored columns present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_cloud_items') and attgenerated='s' and not attisdropped
  and (attname,format_type(atttypid,null)) in (('list_mark','bigint'),('list_at','bigint'),('list_grp','smallint'),('list_key','text')))=4 then '예' else '아니오' end
union all select 'list index as written',case when pg_get_indexdef(to_regclass('public.app_cloud_items_list_idx'))='CREATE INDEX app_cloud_items_list_idx ON public.app_cloud_items USING btree (list_at, list_grp, list_key) WHERE (NOT trashed)' then '예' else '아니오' end
union all select 'stored marks equal the earlier formula on every row',case when not exists(select 1 from public.app_cloud_items i where i.list_mark is distinct from hashtextextended(concat(i.item_id, '|', i.is_folder, '|', i.mime, '|', i.size_bytes, '|', extract(epoch from i.modified_at), '|', i.hash, '|', false, '|', null::uuid, '|', i.name), 0)) then '예' else '아니오' end
union all select 'stored name keys equal the earlier formula on every row',case when not exists(select 1 from public.app_cloud_items i where i.list_key is distinct from (select string_agg(case when c.o % 2 = 0 and length(c.x) < 20 then lpad(c.x, 20, '0') else c.x end, '' order by c.o)
        from unnest(string_to_array(regexp_replace(translate(lower(i.name), 'abcdefghijklmnopqrstuvwxyz', 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄚㄛㄜㄝㄞ'), '([0-9]+)', chr(1) || '\1' || chr(1), 'g'), chr(1))) with ordinality c(x, o))) then '예' else '아니오' end
union all select 'old list function present',case when to_regprocedure('public.app_cloud_list(text,text)') is not null then '예' else '아니오' end
union all select 'read tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_cloud_items'),to_regclass('public.app_cloud_stars'),to_regclass('public.app_documents')))=3 then '예' else '아니오' end
union all select 'list copy read only for authenticated and closed to anon',case when has_table_privilege('authenticated','public.app_cloud_items','select') and not has_table_privilege('authenticated','public.app_cloud_items','insert')
  and not has_table_privilege('authenticated','public.app_cloud_items','update') and not has_table_privilege('authenticated','public.app_cloud_items','delete') and not has_table_privilege('anon','public.app_cloud_items','select') then '예' else '아니오' end
union all select 'cloud items policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_cloud_items'))
union all select 'table size MB after',(pg_total_relation_size(to_regclass('public.app_cloud_items'))/1048576)::text
union all select 'migration recorded',case when (select count(*) from supabase_migrations.schema_migrations where version='20270102000000' and name='cloud_list_fast')=1 then '예' else '아니오' end;
