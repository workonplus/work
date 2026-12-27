begin;
-- 20261223160000_reading_share_link의 짝 되돌리기. 함수 하나와 기록 1행만 없앤다. 이미 이은 줄은 그대로 남는다(옛 '저장'으로 넣은 줄과 같은 모양).
-- 먼저 news-feed를 이 변경 앞 커밋으로 되돌려 배포한 뒤 실행한다(거꾸로 해도 저장은 되고 잇기만 503으로 실패한다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function public.app_news_share_link(uuid, text, text, jsonb, uuid);
delete from supabase_migrations.schema_migrations where version = '20261223160000' and name = 'reading_share_link';
commit;
