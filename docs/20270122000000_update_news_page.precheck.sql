-- SELECT only. 20270122000000_update_news_page 적용 전. 개수·참거짓·migration 기록만, 소식·기록 내용은 읽지 않는다.
-- 기대: 앞 단계(update_news_auto) 기록 있음, 이번 기록·새 칸·새 함수 없음, 다시 정의할 함수가 저장소 원문 판.
-- notes with area: 0이면 분류는 다음 배포가 채운다(적용을 막지 않음).
-- expect: prerequisite recorded = 예
-- expect: new migration absent = 예
-- expect: new column and functions absent = 예
-- expect: replaced function is repository version = 예
-- expect: news table locked = 예
-- expect: news rows = 기록
-- expect: news hidden by start date = 기록
-- expect: notes with area = 기록
-- expect: recent migrations = 기록
select 'prerequisite recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20261123150000' and name='update_news_auto')=1 then '예' else '아니오' end as value
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270122000000') then '예' else '아니오' end
union all select 'new column and functions absent',case when not exists(select 1 from pg_attribute where attrelid=to_regclass('public.app_update_news') and attname='area' and not attisdropped) and to_regprocedure('private.app_update_news_area_sync(jsonb)') is null and to_regprocedure('public.app_update_news_page(text,text,timestamptz,uuid)') is null then '예' else '아니오' end
union all select 'replaced function is repository version',case when exists(select 1 from pg_proc where oid=to_regprocedure('public.app_release_notes_put(jsonb,text)') and md5(prosrc)='79064f2ea75a984db2d375950900235a') then '예' else '아니오' end
union all select 'news table locked',case when exists(select 1 from pg_class c where c.oid=to_regclass('public.app_update_news') and c.relrowsecurity and not exists(select 1 from pg_policy p where p.polrelid=c.oid) and not has_table_privilege('anon',c.oid,'select,insert,update,delete,truncate,references,trigger') and not has_table_privilege('authenticated',c.oid,'select,insert,update,delete,truncate,references,trigger') and not has_table_privilege('service_role',c.oid,'select,insert,update,delete,truncate,references,trigger')) then '예' else '아니오' end
union all select 'news rows',(select count(*) from public.app_update_news)::text
union all select 'news hidden by start date',(select count(*) from public.app_update_news u where u.withdrawn_at is null and u.sent_at < (select (s.start_on::timestamp at time zone 'Asia/Seoul') from public.app_update_news_start s where s.id=1))::text
union all select 'notes with area',(select count(*) from public.app_release_notes r, pg_catalog.jsonb_array_elements(r.notes->'notes') e where r.id=1 and (e->>'area') is not null)::text
union all select 'recent migrations',(select string_agg(version||':'||name,' / ' order by version desc) from (select version,name from supabase_migrations.schema_migrations order by version desc limit 3) r);
