-- SELECT only. 적용 전 실행. 모두 예여야 한다. 글·방 이름은 읽지 않는다(있음·없음만).
select 'new migration absent' as item,case when not exists (select 1 from supabase_migrations.schema_migrations where version = '20270120000000') then '예' else '아니오' end as value
union all select 'earlier migrations recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where (version, name) in (('20261115100000', 'news_for_all'), ('20261115150000', 'outside_for_all'),
           ('20261122230000', 'reading_one_store'), ('20261201153000', 'tg_archive'), ('20261128071000', 'read_ratings'), ('20261126233000', 'feed_body_edits'))) = 6 then '예' else '아니오' end as value
union all select 'three replaced functions are the expected editions' as item,case when (select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
           (p.oid = to_regprocedure('public.app_news_room_take(uuid,text,jsonb)') and p.prosecdef and md5(p.prosrc) = '86076ccc9bacc48fa3dad04e96cb0d06')
           or (p.oid = to_regprocedure('private.app_reading_body(text,uuid)') and not p.prosecdef and md5(p.prosrc) = '8a246b511ca040a00d1dfab3fcd93ce9')
           or (p.oid = to_regprocedure('public.app_reading_keep(uuid,text,uuid,boolean,timestamptz)') and p.prosecdef and md5(p.prosrc) = '7da28e00d13d9709b8fcbb42dd9bc5bb'))) = 3 then '예' else '아니오' end as value
union all select 'contacts, archive and owner helpers present' as item,case when to_regclass('public.app_tg_archive_messages') is not null and to_regclass('public.app_tg_contacts') is not null and to_regprocedure('private.app_my_owner_workspaces()') is not null
           and to_regprocedure('private.app_feed_owner_workspace()') is not null and to_regprocedure('private.app_workspace_has_feature(uuid,text)') is not null then '예' else '아니오' end as value
union all select 'new columns absent' as item,case when not exists (select 1 from pg_attribute where not attisdropped and ((attrelid = to_regclass('public.app_feed_rooms') and attname in ('news_mode', 'news_source', 'news_day', 'news_links_n', 'news_posts_n'))
           or (attrelid = to_regclass('public.app_outside_articles') and attname like 'tg\_%'))) then '예' else '아니오' end as value
union all select 'new functions absent' as item,case when not exists (select 1 from pg_proc where proname in ('app_news_room_refused', 'app_feed_room_news_set', 'app_news_room_posts', 'app_outside_tg_tidy', 'app_outside_tg_same', 'app_outside_tg_kept', 'app_outside_title_key', 'app_outside_link_key')
           and pronamespace in ('public'::regnamespace, 'private'::regnamespace)) then '예' else '아니오' end as value
union all select 'one reader policy on outside articles' as item,case when (select count(*) from pg_policies where schemaname = 'public' and tablename = 'app_outside_articles') = 1 then '예' else '아니오' end as value
union all select 'no source key starts with tg-' as item,case when not exists (select 1 from public.app_outside_articles where source_key like 'tg-%') then '예' else '아니오' end as value;
