-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). migration 기록과 개수만 본다(얼굴·이름 값 없음).
-- expect: new migration absent = 예
-- expect: small store applied = 예
-- expect: every vector is one of the two known sizes = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270113001000') then '예' else '아니오' end as value
union all select 'small store applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20270113000000' and name='photo_people_small')=1 then '예' else '아니오' end
union all select 'every vector is one of the two known sizes',case when not exists(select 1 from public.app_photo_faces where embedding is not null and octet_length(embedding) not in (128,512)) then '예' else '아니오' end;
