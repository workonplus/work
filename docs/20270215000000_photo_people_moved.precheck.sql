-- SELECT only. 적용 전 pg_catalog·migration 기록만 읽는다(얼굴·이름·사진 줄 없음). 적용 전 기대: 모두 예.
-- expect: new migration absent = 예
-- expect: people list and find applied = 예
-- expect: small store applied = 예
-- expect: photo words filter applied first = 예
-- expect: onedrive index applied = 예
-- expect: new columns absent = 예
-- expect: new functions absent = 예
-- expect: replaced functions match repository = 예
-- expect: faces row security on with one policy = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270215000000') then '예' else '아니오' end as value
union all select 'people list and find applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261224230000' and name='photo_people_list')=1 and (select count(*) from supabase_migrations.schema_migrations where version='20261225000000' and name='photo_people_find')=1 then '예' else '아니오' end
union all select 'small store applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20270113000000' and name='photo_people_small')=1 then '예' else '아니오' end
union all select 'photo words filter applied first',case when (select count(*) from supabase_migrations.schema_migrations where version='20270217000000' and name='photo_words_shown')=1 and has_function_privilege('authenticated',to_regprocedure('public.app_photo_word_shown(public.app_photo_words)'),'execute') then '예' else '아니오' end
union all select 'onedrive index applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261028220000' and name='photo_menu_index')=1 and (select count(*) from pg_attribute where attrelid=to_regclass('public.app_onedrive_photos') and not attisdropped and attname in ('item_id','parent_id','name','taken_day','size_bytes','kind','trashed_at'))=7 then '예' else '아니오' end
union all select 'new columns absent',case when not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_photo_faces') and attname in ('gone_at','moved_key','photo_sig') and not attisdropped) then '예' else '아니오' end
union all select 'new functions absent',case when not exists(select 1 from pg_proc where proname in ('app_photo_people_sync','app_photo_people_phone','app_photo_people_drive','app_photo_people_drive_ready')) then '예' else '아니오' end
union all select 'replaced functions match repository',case when (select count(*) from pg_proc p where not p.prosecdef and p.proconfig=array['search_path=""'] and ((p.oid = to_regprocedure('public.app_photo_people_list()') and md5(p.prosrc) = 'ae246d6fcba2063cd9f377663c7722e1') or (p.oid = to_regprocedure('public.app_photo_people_find(jsonb,text[],date,date,integer)') and md5(p.prosrc) = '2c725ac69676661da98fdf06aa5454b5') or (p.oid = to_regprocedure('public.app_photo_people_with(uuid)') and md5(p.prosrc) = 'e19a13a2e7ac12b8c24403326008e194')))=3 then '예' else '아니오' end
union all select 'faces row security on with one policy',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_photo_faces')) and (select count(*) from pg_policy where polrelid=to_regclass('public.app_photo_faces'))=1 then '예' else '아니오' end;
