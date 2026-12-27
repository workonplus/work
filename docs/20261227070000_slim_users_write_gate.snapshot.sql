-- SELECT only. Save before apply. pg_catalog와 migration 기록만 읽고 행 값은 읽지 않는다(앱 표를 읽지 않음).
-- 대상 표 여섯의 정책(이름·종류·역할·식 md5)·트리거·권한과 문지기 함수의 본문·권한을 기록한다(되돌린 뒤 적용 전과 같아야 한다).
select 'table ACL' as kind,c.relname::text as name,c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') as definition
  from pg_class c where c.oid in (to_regclass('public.app_documents'),to_regclass('public.app_photo_tags'),to_regclass('public.app_photo_tag_items'),to_regclass('public.app_photo_alikes'),to_regclass('public.app_photo_word_skips'),to_regclass('public.app_photo_info_edits'))
union all select 'policy',c.relname::text||'.'||p.polname::text,p.polpermissive::text||':'||p.polcmd::text||':'||p.polroles::regrole[]::text||':'||md5(coalesce(pg_get_expr(p.polqual,p.polrelid),'')||'|'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),''))
  from pg_policy p join pg_class c on c.oid=p.polrelid where p.polrelid in (to_regclass('public.app_documents'),to_regclass('public.app_photo_tags'),to_regclass('public.app_photo_tag_items'),to_regclass('public.app_photo_alikes'),to_regclass('public.app_photo_word_skips'),to_regclass('public.app_photo_info_edits'))
union all select 'trigger',c.relname::text||'.'||t.tgname::text,t.tgenabled::text||':'||t.tgtype::text||':'||t.tgfoid::regprocedure::text
  from pg_trigger t join pg_class c on c.oid=t.tgrelid where t.tgrelid=to_regclass('public.app_documents') and not t.tgisinternal
union all select 'function',n,coalesce(to_regprocedure(n)::text,'absent')
  from unnest(array['private.app_mcp_gate(text)','private.app_documents_slim_update()','private.app_workspace_has_feature(uuid,text)']) n
union all select 'function body and ACL',p.proname::text,md5(p.prosrc)||':'||p.prosecdef::text||':'||coalesce(p.proacl::text,'none')
  from pg_proc p where p.oid in (to_regprocedure('private.app_mcp_gate(text)'),to_regprocedure('private.app_documents_slim_update()'),to_regprocedure('private.app_workspace_has_feature(uuid,text)'))
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261227070000'
order by 1,2;
