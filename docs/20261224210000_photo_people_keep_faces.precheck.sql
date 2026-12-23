-- SELECT only. Run before dry-run/apply (approved DB workflow or SQL Editor, phone path C). pg_catalog·migration 기록만 읽는다(얼굴·이름 줄 없음).
-- 옮길 rejected 줄 수는 여기서 맞추지 않는다(0줄이어도, 있어도 통과). 옮기기 전후 수는 적용 파일이 스스로 확인하고 다르면 전체 취소한다.
-- expect: new migration absent = 예
-- expect: photo people applied = 예
-- expect: new table column and functions absent = 예
-- expect: owner and feature check functions present = 예
-- expect: three face links still cascade = 예
-- expect: state check still has rejected = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20261224210000') then '예' else '아니오' end as value
union all select 'photo people applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20261212040000' and name='photo_people')=1 and (select count(*) from pg_class where oid in (to_regclass('public.app_photo_people'),to_regclass('public.app_photo_clusters'),to_regclass('public.app_photo_faces')) and relrowsecurity)=3 then '예' else '아니오' end
union all select 'new table column and functions absent',case when to_regclass('public.app_photo_face_nots') is null and not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_photo_clusters') and attname='hidden_at' and not attisdropped) and not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in ('app_photo_people_merge','app_photo_people_unmerge')) then '예' else '아니오' end
union all select 'owner and feature check functions present',case when exists(select 1 from pg_proc where oid=to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef) and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset) and exists(select 1 from pg_proc where oid=to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef) then '예' else '아니오' end
union all select 'three face links still cascade',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_photo_faces') and contype='f' and confdeltype='c' and conname in ('app_photo_faces_person_fkey','app_photo_faces_cand_fkey','app_photo_faces_cluster_fkey'))=3 then '예' else '아니오' end
union all select 'state check still has rejected',case when (select count(*) from pg_constraint where conrelid=to_regclass('public.app_photo_faces') and conname='app_photo_faces_state_check' and convalidated and pg_get_constraintdef(oid) ~ '''rejected''')=1 then '예' else '아니오' end;
