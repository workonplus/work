-- SELECT only. 적용 전 pg_catalog·migration 기록만 읽는다(묶음·얼굴 줄 없음). 적용 전 기대: 모두 예.
-- expect: new migration absent = 예
-- expect: moved photos applied = 예
-- expect: new columns and function absent = 예
-- expect: replaced functions match repository = 예
-- expect: groups row security on = 예
select 'new migration absent' as item,case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270216000000') then '예' else '아니오' end as value
union all select 'moved photos applied',case when (select count(*) from supabase_migrations.schema_migrations where version='20270215000000' and name='photo_people_moved')=1 then '예' else '아니오' end
union all select 'new columns and function absent',case when not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_photo_clusters') and attname like 'snooze%' and not attisdropped) and not exists(select 1 from pg_proc where proname='app_photo_people_snooze') then '예' else '아니오' end
union all select 'replaced functions match repository',case when (select count(*) from pg_proc p where not p.prosecdef and ((p.oid = to_regprocedure('public.app_photo_people_list()') and md5(p.prosrc) = 'b1d131baa15615d15f9ae6497ad9b558') or (p.oid = to_regprocedure('public.app_photo_people_trim(jsonb)') and md5(p.prosrc) = 'ad53ba01bfe54e718ad0ddbab701bec1')))=2 then '예' else '아니오' end
union all select 'groups row security on',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_photo_clusters')) and (select count(*) from pg_policy where polrelid=to_regclass('public.app_photo_clusters'))=1 then '예' else '아니오' end;
