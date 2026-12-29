-- SELECT only. 적용 뒤 실행. 모두 예여야 한다. 글·방 이름은 읽지 않는다.
select 'migration recorded' as item,case when exists (select 1 from supabase_migrations.schema_migrations where version = '20270120000000' and name = 'news_rooms') then '예' else '아니오' end as value
union all select 'three functions replaced' as item,case when (select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
           (p.oid = to_regprocedure('public.app_news_room_take(uuid,text,jsonb)') and p.prosecdef and md5(p.prosrc) = 'f9fc2c3145ae6ee39ca40edff926ed59')
           or (p.oid = to_regprocedure('private.app_reading_body(text,uuid)') and not p.prosecdef and md5(p.prosrc) = '57c5275b91faabd178c4d309d352fe75')
           or (p.oid = to_regprocedure('public.app_reading_keep(uuid,text,uuid,boolean,timestamptz)') and p.prosecdef and md5(p.prosrc) = 'b15a125ce7651859467dad6df0bed219'))) = 3 then '예' else '아니오' end as value
union all select 'collector functions run for service_role only' as item,case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_news_room_posts(uuid,text,jsonb)'), to_regprocedure('public.app_news_room_take(uuid,text,jsonb)'))
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('service_role', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')) = 2 then '예' else '아니오' end as value
union all select 'screen functions run for authenticated only' as item,case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.app_feed_room_news_set(text,text)'), to_regprocedure('public.app_reading_keep(uuid,text,uuid,boolean,timestamptz)'))
           and p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) = 2 then '예' else '아니오' end as value
union all select 'helpers not callable by API roles' as item,case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_outside_title_key(text)'), to_regprocedure('private.app_outside_link_key(text)'),
             to_regprocedure('private.app_news_room_refused(uuid,text,text)'), to_regprocedure('private.app_outside_tg_same(text,text,timestamptz,text[],bigint)'),
             to_regprocedure('private.app_outside_tg_kept(uuid)'), to_regprocedure('private.app_outside_tg_tidy(uuid)'), to_regprocedure('private.app_reading_body(text,uuid)'))
           and not p.prosecdef and p.proconfig = array['search_path=""'] and not has_function_privilege('service_role', p.oid, 'execute')
           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')) = 7 then '예' else '아니오' end as value
union all select 'owner-only restrictive policy added, reader policy kept' as item,case when (select count(*) from pg_policies where schemaname = 'public' and tablename = 'app_outside_articles') = 2
           and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'app_outside_articles' and policyname = 'outside_articles_tg_owner' and permissive = 'RESTRICTIVE' and cmd = 'SELECT' and roles = array['authenticated']::name[])
           and exists (select 1 from pg_class where oid = to_regclass('public.app_outside_articles') and relrowsecurity) then '예' else '아니오' end as value
union all select 'new columns and checks present' as item,case when (select count(*) from pg_attribute where not attisdropped and ((attrelid = to_regclass('public.app_feed_rooms') and attname in ('news_mode', 'news_source', 'news_day', 'news_links_n', 'news_posts_n'))
           or (attrelid = to_regclass('public.app_outside_articles') and attname in ('tg_workspace_id', 'tg_room_key', 'tg_message_id', 'tg_links')))) = 9
           and (select count(*) from pg_constraint where convalidated and conname in ('app_feed_rooms_news_mode_check', 'app_feed_rooms_news_source_check', 'app_feed_rooms_news_count_check', 'app_outside_articles_tg_check')) = 4 then '예' else '아니오' end as value
union all select 'room and article columns not writable from the screen' as item,case when not has_any_column_privilege('authenticated', 'public.app_feed_rooms', 'insert,update') and not has_any_column_privilege('authenticated', 'public.app_outside_articles', 'insert,update')
           and not has_any_column_privilege('anon', 'public.app_outside_articles', 'select,insert,update') then '예' else '아니오' end as value;
