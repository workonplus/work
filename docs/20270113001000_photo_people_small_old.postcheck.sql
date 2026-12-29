-- SELECT only. migration 기록과 개수만 본다(얼굴·이름 값 없음). 적용 뒤 모두 예.
-- expect: history row = 예
-- expect: no large vector left = 예
select 'history row' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270113001000' and name='photo_people_small_old')=1 then '예' else '아니오' end as value
union all select 'no large vector left',case when not exists(select 1 from public.app_photo_faces where octet_length(embedding)>128) then '예' else '아니오' end;
