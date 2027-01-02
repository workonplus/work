-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 함수 본문 해시 적용 전 → 뒤: 찾기 29c36ca240502926b9fb08c070dc44d5 → 77f3364d7b3c245b464b5c049344e95c, 트리거 fe87888b27f7cb3f62bbd9d53ebfffca → 3d21bddd7e740767e834bf442521433b. 새 규칙 함수 dcb406b18ef35d75643aab1fa0fae362.
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(p.proconfig::text,'none')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p where p.oid in (to_regprocedure('public.app_photo_find(text[],date,date,integer)'),to_regprocedure('private.app_photo_words_auto_fix()'),to_regprocedure('public.app_photo_word_shown(public.app_photo_words)'))
union all select 'trigger',t.tgname,md5(pg_get_triggerdef(t.oid)) from pg_trigger t where t.tgrelid=to_regclass('public.app_photo_words') and not t.tgisinternal
union all select 'table','app_photo_words',c.relrowsecurity::text||':'||coalesce(c.relacl::text,'none') from pg_class c where c.oid=to_regclass('public.app_photo_words')
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20261209010000','20261211081000','20270217000000')
order by 1,2,3;
