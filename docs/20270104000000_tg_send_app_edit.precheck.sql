-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(앱 표 줄·행 수 없음).
-- 적용 전 기대: 예/아니오 항목은 모두 예. 권한·정책 항목은 사후 확인과 비교용 기록.
-- expect: new migration absent = 예
-- expect: tg send migrations applied = 예
-- expect: tg send prepare matches repository = 예
-- expect: tg send prepare files matches repository = 예
-- expect: tg send files put matches repository = 예
-- expect: tg send drafts expire matches repository = 예
-- expect: tg send confirm core matches repository = 예
-- expect: tg send drafts open matches repository = 예
-- expect: tg sends list matches repository = 예
-- expect: tg send hash matches repository = 예
-- expect: tg send confirm matches repository = 예
-- expect: tg send cancel core matches repository = 예
-- expect: new functions absent = 예
-- expect: new column absent = 예
-- expect: send tables select only = 예
-- expect: send table policies = 기록
-- expect: tg send prepare grants = 기록
-- expect: tg send prepare files grants = 기록
-- expect: tg send files put grants = 기록
-- expect: tg send drafts expire grants = 기록
-- expect: tg send confirm core grants = 기록
-- expect: tg send drafts open grants = 기록
-- expect: tg sends list grants = 기록
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270104000000') then '예' else '아니오' end as value
union all select 'tg send migrations applied',case when (select count(*) from supabase_migrations.schema_migrations where version in ('20261217140000','20261218190000','20261223120000'))=3 then '예' else '아니오' end
union all select 'tg send prepare matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_w_tg_send_prepare(jsonb)') and not prosecdef and md5(prosrc)='13684be39d2fb6b54bf262c621fde49d' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send prepare files matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_prepare_files(uuid,text,jsonb,integer)') and prosecdef and md5(prosrc)='8fd79108ddb050ecf6834cfcbef895d7' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send files put matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_tg_send_files_put(uuid,jsonb)') and prosecdef and md5(prosrc)='b5c413449bdd1ebfd05fa195a1b323b1' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send drafts expire matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_drafts_expire(uuid)') and not prosecdef and md5(prosrc)='e400abd52a022ba356ec5c2930abc50c' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send confirm core matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_confirm_core(uuid,uuid,text,text)') and prosecdef and md5(prosrc)='55b96db70d31b63ae9a3261ca973b600' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send drafts open matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_tg_send_drafts_open()') and not prosecdef and md5(prosrc)='1c6489424dd2c093fa1feb69ca3adefb' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg sends list matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_mcp_w_tg_sends_list(jsonb)') and not prosecdef and md5(prosrc)='004d1758b402c11901e03eb8a9035817' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send hash matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_hash(uuid)') and not prosecdef and md5(prosrc)='d825af0da2bd226d2a70f7eb170e0d4d' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send confirm matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('public.app_tg_send_app_confirm(uuid,text)') and not prosecdef and md5(prosrc)='76f3a96eb8ee3f71797c2d8e091decc5' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'tg send cancel core matches repository',case when (select count(*) from pg_proc where oid=to_regprocedure('private.app_tg_send_cancel_core(uuid,uuid)') and prosecdef and md5(prosrc)='d5499c361e3fdf1a9b55364789efdfe0' and proconfig=array['search_path=""'])=1 then '예' else '아니오' end
union all select 'new functions absent',case when (select count(*) from unnest(array['private.app_tg_send_text_in(jsonb,integer)','private.app_tg_send_text_hash(text,jsonb)','private.app_tg_send_edit_core(uuid,uuid,text,text)','public.app_tg_send_app_edit(uuid,text,text)']) f where to_regprocedure(f) is not null)=0 then '예' else '아니오' end
union all select 'new column absent',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_tg_sends') and attname='app_edited_at' and not attisdropped)=0 then '예' else '아니오' end
union all select 'send tables select only',case when (select count(*) from unnest(array['public.app_tg_sends','public.app_tg_send_items']) t where has_table_privilege('authenticated',t,'select') and not has_table_privilege('authenticated',t,'insert') and not has_table_privilege('authenticated',t,'update') and not has_table_privilege('authenticated',t,'delete') and not has_table_privilege('anon',t,'select') and not has_table_privilege('service_role',t,'select'))=2 then '예' else '아니오' end
union all select 'send table policies',(select count(*)::text||':'||md5(string_agg(tablename||policyname||cmd||permissive||roles::text||coalesce(qual,'')||coalesce(with_check,''),'|' order by tablename,policyname)) from pg_policies where schemaname='public' and tablename in ('app_tg_sends','app_tg_send_items'))
union all select 'tg send prepare grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_mcp_w_tg_send_prepare(jsonb)'))
union all select 'tg send prepare files grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_tg_send_prepare_files(uuid,text,jsonb,integer)'))
union all select 'tg send files put grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('public.app_tg_send_files_put(uuid,jsonb)'))
union all select 'tg send drafts expire grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_tg_send_drafts_expire(uuid)'))
union all select 'tg send confirm core grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_tg_send_confirm_core(uuid,uuid,text,text)'))
union all select 'tg send drafts open grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('public.app_tg_send_drafts_open()'))
union all select 'tg sends list grants',(select coalesce(proacl::text,'default') from pg_proc where oid=to_regprocedure('private.app_mcp_w_tg_sends_list(jsonb)'));
