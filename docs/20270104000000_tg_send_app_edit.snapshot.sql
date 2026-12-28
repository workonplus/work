-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 바꾸는 함수·그대로인 함수의 정의 해시, 새 함수·새 칸이 없음(또는 있음), 검사, migration 기록(되돌린 뒤 같은지 대조).
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p where p.oid in (to_regprocedure('private.app_mcp_w_tg_send_prepare(jsonb)'),to_regprocedure('private.app_tg_send_prepare_files(uuid,text,jsonb,integer)'),to_regprocedure('public.app_tg_send_files_put(uuid,jsonb)'),to_regprocedure('private.app_tg_send_drafts_expire(uuid)'),to_regprocedure('private.app_tg_send_confirm_core(uuid,uuid,text,text)'),to_regprocedure('public.app_tg_send_drafts_open()'),to_regprocedure('private.app_mcp_w_tg_sends_list(jsonb)'),to_regprocedure('private.app_tg_send_hash(uuid)'),to_regprocedure('public.app_tg_send_app_confirm(uuid,text)'),to_regprocedure('private.app_tg_send_cancel_core(uuid,uuid)'))
union all select 'new function',f,coalesce(to_regprocedure(f)::text,'absent') from unnest(array['private.app_tg_send_text_in(jsonb,integer)','private.app_tg_send_text_hash(text,jsonb)','private.app_tg_send_edit_core(uuid,uuid,text,text)','public.app_tg_send_app_edit(uuid,text,text)']) f
union all select 'new column','app_edited_at',(select count(*) from pg_attribute where attrelid=to_regclass('public.app_tg_sends') and attname='app_edited_at' and not attisdropped)::text
union all select 'constraint',conrelid::regclass::text||'.'||conname,md5(pg_get_constraintdef(oid)) from pg_constraint
  where conrelid='public.app_tg_sends'::regclass and conname like 'app_tg_sends_%'
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261217140000','20261218190000','20261223120000','20270104000000')
order by 1,2,3;
