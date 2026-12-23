-- SELECT only. Run before dry-run/apply. pg_catalog·migration 기록만 읽는다(행 값 없음).
-- 적용 전 기대: 모두 예. recent migrations는 기록만.
-- expect: recent migrations = 기록
-- expect: seen table policies = 기록
select 'biz record kind recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261110213000' and name='ledger_biz_records')=1 then '예' else '아니오' end as value
union all select 'unseen function absent',case when to_regprocedure('public.app_auto_ledger_unseen(uuid,timestamptz,timestamptz,timestamptz,text[])') is null then '예' else '아니오' end
union all select 'owner check present',case when to_regprocedure('private.app_is_workspace_owner(uuid)') is not null then '예' else '아니오' end
union all select 'source tables RLS on',case when (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_ledger_auto_sources'),to_regclass('public.app_notes'),to_regclass('public.app_meetings'),
  to_regclass('public.app_suborganizations'),to_regclass('public.app_suborganization_updates'),to_regclass('public.app_spaces'),to_regclass('public.app_project_progress_updates'),
  to_regclass('public.app_business_records'),to_regclass('public.app_feed_items'),to_regclass('public.app_documents'),to_regclass('public.app_profiles')))=11 then '예' else '아니오' end
-- 함수 본문의 칸 종류는 만들 때 검사되지 않으므로(plpgsql) 여기서 종류까지 확인한다.
union all select 'columns read by the function have expected types',case when (select count(*) from (values ('app_suborganization_updates','deleted_at','timestamp with time zone'),('app_project_progress_updates','deleted_at','timestamp with time zone'),('app_business_records','deleted_at','timestamp with time zone'),
  ('app_notes','archived_at','timestamp with time zone'),('app_notes','updated_at','timestamp with time zone'),('app_meetings','updated_at','timestamp with time zone'),('app_suborganization_updates','occurred_at','timestamp with time zone'),
  ('app_project_progress_updates','created_at','timestamp with time zone'),('app_business_records','updated_at','timestamp with time zone'),('app_feed_items','hidden_at','timestamp with time zone'),('app_feed_items','created_at','timestamp with time zone'),
  ('app_feed_items','moved_at','timestamp with time zone'),('app_documents','extracted_at','timestamp with time zone'),('app_ledger_auto_sources','seen_updated_at','timestamp with time zone'),('app_notes','kind','text'),
  ('app_notes','title','text'),('app_notes','raw_text','text'),('app_meetings','transcript_text','text'),('app_suborganization_updates','source_kind','text'),
  ('app_business_records','source_kind','text'),('app_feed_items','source','text'),('app_documents','category','text'),('app_documents','extraction_status','text'),
  ('app_ledger_auto_sources','source_kind','text'),('app_suborganization_updates','organization_id','uuid'),('app_spaces','owner_id','uuid'),('app_project_progress_updates','project_id','uuid'),
  ('app_business_records','space_id','uuid'),('app_ledger_auto_sources','source_id','uuid'),('app_notes','ai_export_allowed','boolean'),('app_profiles','view_prefs','jsonb')) v(t,c,k)
  join pg_attribute a on a.attrelid=to_regclass('public.'||v.t) and a.attname=v.c and not a.attisdropped and format_type(a.atttypid,null)=v.k)=31 then '예' else '아니오' end
union all select 'seen table policies',(select count(*)::text from pg_policy where polrelid=to_regclass('public.app_ledger_auto_sources'))
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261223090000') then '예' else '아니오' end
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
