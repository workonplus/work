begin;
-- 20261227010000_meeting_transcript_head의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다. 새로 만든 읽기 함수 하나와 기록 1행만 지운다.
-- 순서: 앱(Pages)을 앞 커밋으로 먼저 되돌리는 것이 좋다. 먼저 지워도 새 앱은 사업 보고 시각을 전처럼 전문에서 읽는다(받는 양이 늘 뿐 틀리지 않는다).
-- 표·칸·색인·정책·권한·자료는 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function if exists public.app_meetings_transcript_head(public.app_meetings);
delete from supabase_migrations.schema_migrations where version = '20261227010000' and name = 'meeting_transcript_head';
commit;
