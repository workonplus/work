-- SELECT only. Save before apply. System catalogs and the migration history only (no app table rows).
-- 함수 본문 해시 적용 전 → 뒤: 규칙 dcb406b18ef35d75643aab1fa0fae362 → 677da70e9dc4930d8d76e1d36779a54f, 트리거 3d21bddd7e740767e834bf442521433b → 5f417bc1eb436da8af5d884bf31de8f8.
select 'function' as kind,p.oid::regprocedure::text as name,p.prosecdef::text||':'||p.provolatile::text||':'||coalesce(p.proconfig::text,'none')||':'||coalesce(p.proacl::text,'default')||':'||md5(p.prosrc) as definition
  from pg_proc p where p.oid in (to_regprocedure('public.app_photo_find(text[],date,date,integer)'),to_regprocedure('private.app_photo_words_auto_fix()'),to_regprocedure('public.app_photo_word_shown(public.app_photo_words)'))
union all select 'trigger',t.tgname,md5(pg_get_triggerdef(t.oid)) from pg_trigger t where t.tgrelid=to_regclass('public.app_photo_words') and not t.tgisinternal
union all select 'history',version,name from supabase_migrations.schema_migrations where version in ('20270217000000','20270222000000')
order by 1,2,3;
