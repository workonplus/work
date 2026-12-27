-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(얼굴·이름 줄 없음).
-- expect: new migration absent = 예
-- expect: keep faces applied = 예
-- expect: function and column absent = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261224230000') then '예' else '아니오' end as value
union all select 'keep faces applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261224210000' and name='photo_people_keep_faces')=1 and to_regclass('public.app_photo_face_nots') is not null then '예' else '아니오' end
union all select 'function and column absent',case when to_regprocedure('public.app_photo_people_list()') is null and not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_photo_people') and attname='cover_face_id' and not attisdropped) then '예' else '아니오' end;
