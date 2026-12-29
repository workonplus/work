-- SELECT only. 20270122000000_update_news_page 적용 뒤. 개수·참거짓만(소식 내용 없음).
-- 기대: 기록 1행, 새 칸, 표 RLS 켬·정책 없음·API 권한 없음, 함수 셋 DEFINER·빈 search_path, 옮기기 함수는 API 실행 없음, 묶음 저장은 service_role만, 이어 읽기는 authenticated만.
-- news without area: 저장된 묶음에 area가 없었으면 소식 수와 같다 — 다음 배포가 채운다.
-- expect: history recorded = 예
-- expect: new column present = 예
-- expect: news table locked = 예
-- expect: functions definer = 예
-- expect: area helper closed = 예
-- expect: store server only = 예
-- expect: page authenticated only = 예
-- expect: list kept = 예
-- expect: news rows = 기록
-- expect: news without area = 기록
select 'history recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270122000000' and name='update_news_page')=1 then '예' else '아니오' end as value
union all select 'new column present',case when (select count(*) from pg_attribute where attrelid=to_regclass('public.app_update_news') and attname='area' and not attisdropped)=1 then '예' else '아니오' end
union all select 'news table locked',case when exists(select 1 from pg_class c where c.oid=to_regclass('public.app_update_news') and c.relrowsecurity and not exists(select 1 from pg_policy p where p.polrelid=c.oid) and not has_table_privilege('anon',c.oid,'select,insert,update,delete,truncate,references,trigger') and not has_table_privilege('authenticated',c.oid,'select,insert,update,delete,truncate,references,trigger') and not has_table_privilege('service_role',c.oid,'select,insert,update,delete,truncate,references,trigger')) then '예' else '아니오' end
union all select 'functions definer',case when (select count(*) from pg_proc where oid in(to_regprocedure('private.app_update_news_area_sync(jsonb)'),to_regprocedure('public.app_release_notes_put(jsonb,text)'),to_regprocedure('public.app_update_news_page(text,text,timestamptz,uuid)')) and prosecdef and proconfig=array['search_path=""'])=3 then '예' else '아니오' end
union all select 'area helper closed',case when to_regprocedure('private.app_update_news_area_sync(jsonb)') is not null and not has_function_privilege('anon','private.app_update_news_area_sync(jsonb)','execute') and not has_function_privilege('authenticated','private.app_update_news_area_sync(jsonb)','execute') and not has_function_privilege('service_role','private.app_update_news_area_sync(jsonb)','execute') then '예' else '아니오' end
union all select 'store server only',case when has_function_privilege('service_role','public.app_release_notes_put(jsonb,text)','execute') and not has_function_privilege('anon','public.app_release_notes_put(jsonb,text)','execute') and not has_function_privilege('authenticated','public.app_release_notes_put(jsonb,text)','execute') then '예' else '아니오' end
union all select 'page authenticated only',case when has_function_privilege('authenticated','public.app_update_news_page(text,text,timestamptz,uuid)','execute') and not has_function_privilege('anon','public.app_update_news_page(text,text,timestamptz,uuid)','execute') and not has_function_privilege('service_role','public.app_update_news_page(text,text,timestamptz,uuid)','execute') then '예' else '아니오' end
union all select 'list kept',case when has_function_privilege('authenticated','public.app_update_news_list()','execute') and not has_function_privilege('anon','public.app_update_news_list()','execute') then '예' else '아니오' end
union all select 'news rows',(select count(*) from public.app_update_news)::text
union all select 'news without area',(select count(*) from public.app_update_news where area is null)::text;
