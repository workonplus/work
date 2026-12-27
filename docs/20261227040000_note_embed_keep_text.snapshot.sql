-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 노트 표의 트리거 목록(이름·켜짐·함수)과 새 함수의 있음·없음을 남긴다(되돌린 뒤 같은지 대조).
select 'trigger' as kind,t.tgname::text as name,t.tgenabled::text||':'||t.tgtype::text||':'||p.proname as definition
  from pg_trigger t join pg_proc p on p.oid=t.tgfoid where t.tgrelid=to_regclass('public.app_notes') and not t.tgisinternal
union all select 'function',n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',p.prosecdef::text||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||coalesce(p.proacl::text,'default')
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='app_note_embed_keep_text'
union all select 'constraint',c.conname::text,pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid=to_regclass('public.app_notes') and c.conname='app_notes_doc_check'
union all select 'history',version,name from supabase_migrations.schema_migrations where version='20261227040000'
order by 1,2,3;
