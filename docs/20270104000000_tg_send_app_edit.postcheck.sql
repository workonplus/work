-- SELECT only. pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음). 적용 뒤 예/아니오는 모두 예, 권한·정책 값은 적용 전과 같아야 한다.
-- expect: history row = 예
-- expect: tg send prepare is new text = 예
-- expect: tg send prepare files is new text = 예
-- expect: tg send files put is new text = 예
-- expect: tg send drafts expire is new text = 예
-- expect: tg send confirm core is new text = 예
-- expect: tg send drafts open is new text = 예
-- expect: tg sends list is new text = 예
-- expect: tg send text in is present = 예
-- expect: tg send text hash is present = 예
-- expect: tg send edit core is present = 예
-- expect: tg send edit is present = 예
-- expect: tg send hash unchanged = 예
-- expect: tg send confirm unchanged = 예
-- expect: tg send cancel core unchanged = 예
-- expect: edited column with chat block = 예
-- expect: no anon or public execute = 예
-- expect: edit is signed in only = 예
-- expect: send tables select only = 예
-- expect: send table policies = 기록
-- expect: tg send prepare grants = 기록
-- expect: tg send prepare files grants = 기록
-- expect: tg send files put grants = 기록
-- expect: tg send drafts expire grants = 기록
-- expect: tg send confirm core grants = 기록
-- expect: tg send drafts open grants = 기록
-- expect: tg sends list grants = 기록
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270104000000' and name='tg_send_app_edit')=1 then '예' else '아니오' end as value
union all select 'tg send prepare is new text',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_w_tg_send_prepare(jsonb)') and not prosecdef and md5(prosrc)='928b84a3cf1e44e09d93e6d679c1802c' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send prepare files is new text',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_prepare_files(uuid,text,jsonb,integer)') and prosecdef and md5(prosrc)='febc7a7b62619fcca44c164e0d29cdb2' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send files put is new text',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_tg_send_files_put(uuid,jsonb)') and prosecdef and md5(prosrc)='04d1f8e31c5273cb52bab322cc600746' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send drafts expire is new text',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_drafts_expire(uuid)') and not prosecdef and md5(prosrc)='455f05844107d658de4a379610d96742' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send confirm core is new text',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_confirm_core(uuid,uuid,text,text)') and prosecdef and md5(prosrc)='c42e55f2aafa9b8afcb2883abafc625e' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send drafts open is new text',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_tg_send_drafts_open()') and not prosecdef and md5(prosrc)='38caf70d686d41ec7ffab3311ba88e9c' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg sends list is new text',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_w_tg_sends_list(jsonb)') and not prosecdef and md5(prosrc)='78890104510860b2ee0d2166449b4a77' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send text in is present',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_text_in(jsonb,integer)') and not prosecdef and md5(prosrc)='e077f43cf0f99cfb48c713c9bc1abb2a' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send text hash is present',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_text_hash(text,jsonb)') and not prosecdef and md5(prosrc)='ce49ca472d38d23cf7ee2db7a73497e8' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send edit core is present',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_edit_core(uuid,uuid,text,text)') and prosecdef and md5(prosrc)='9bb2bda34cf8dda13b03a8fca8e96e74' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send edit is present',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_tg_send_app_edit(uuid,text,text)') and not prosecdef and md5(prosrc)='c473d423d226c3a9436223799bd66103' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send hash unchanged',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_hash(uuid)') and not prosecdef and md5(prosrc)='d825af0da2bd226d2a70f7eb170e0d4d' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send confirm unchanged',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_tg_send_app_confirm(uuid,text)') and not prosecdef and md5(prosrc)='76f3a96eb8ee3f71797c2d8e091decc5' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send cancel core unchanged',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_cancel_core(uuid,uuid)') and prosecdef and md5(prosrc)='d5499c361e3fdf1a9b55364789efdfe0' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'edited column with chat block',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_tg_sends') and attname='app_edited_at' and not attisdropped)=1 and (select count(*) from pg_constraint where conrelid=to_regclass('public.app_tg_sends') and conname='app_tg_sends_app_edited_check' and convalidated)=1 then '예' else '아니오' end
union all select 'no anon or public execute',case when (select count(*) from unnest(array['private.app_mcp_w_tg_send_prepare(jsonb)','private.app_tg_send_prepare_files(uuid,text,jsonb,integer)','public.app_tg_send_files_put(uuid,jsonb)','private.app_tg_send_drafts_expire(uuid)','private.app_tg_send_confirm_core(uuid,uuid,text,text)','public.app_tg_send_drafts_open()','private.app_mcp_w_tg_sends_list(jsonb)','private.app_tg_send_text_in(jsonb,integer)','private.app_tg_send_text_hash(text,jsonb)','private.app_tg_send_edit_core(uuid,uuid,text,text)','public.app_tg_send_app_edit(uuid,text,text)']) f join pg_proc p on p.oid=to_regprocedure(f) where has_function_privilege('anon',p.oid,'execute') or coalesce(p.proacl::text,'') ~ '(^|[{,])=X' or p.proacl is null)=0 then '예' else '아니오' end
union all select 'edit is signed in only',case when (select count(*) from unnest(array['private.app_tg_send_edit_core(uuid,uuid,text,text)','public.app_tg_send_app_edit(uuid,text,text)']) f join pg_proc p on p.oid=to_regprocedure(f) where has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute'))=2 then '예' else '아니오' end
union all select 'send tables select only',case when (select count(*) from unnest(array['public.app_tg_sends','public.app_tg_send_items']) t where has_table_privilege('authenticated',t,'select') and not has_table_privilege('authenticated',t,'insert') and not has_table_privilege('authenticated',t,'update') and not has_table_privilege('authenticated',t,'delete') and not has_table_privilege('anon',t,'select') and not has_table_privilege('service_role',t,'select'))=2 then '예' else '아니오' end
union all select 'send table policies',(select count(*)::text||':'||md5(string_agg(tablename||policyname||cmd||permissive||roles::text||coalesce(qual,'')||coalesce(with_check,''),'|' order by tablename,policyname)) from pg_policies where schemaname='public' and tablename in ('app_tg_sends','app_tg_send_items'))
union all select 'tg send prepare grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_mcp_w_tg_send_prepare(jsonb)'))
union all select 'tg send prepare files grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_tg_send_prepare_files(uuid,text,jsonb,integer)'))
union all select 'tg send files put grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('public.app_tg_send_files_put(uuid,jsonb)'))
union all select 'tg send drafts expire grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_tg_send_drafts_expire(uuid)'))
union all select 'tg send confirm core grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_tg_send_confirm_core(uuid,uuid,text,text)'))
union all select 'tg send drafts open grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('public.app_tg_send_drafts_open()'))
union all select 'tg sends list grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_mcp_w_tg_sends_list(jsonb)'));
