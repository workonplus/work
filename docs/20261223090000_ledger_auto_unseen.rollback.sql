begin;
-- 20261223090000_ledger_auto_unseen의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다. 새로 만든 읽기 함수 하나와 기록 1행만 지운다.
-- ★ 먼저 ai-assist를 이 변경 앞 커밋으로 되돌려 배포한 뒤 실행한다(아니면 원장 자동 기록이 멈춘다. 안 본 글은 처리 표에 적히지 않으므로 잃지 않고, 다시 켜면 이어서 기록된다).
-- 표·칸·정책·권한·자료는 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function if exists public.app_auto_ledger_unseen(uuid, timestamptz, timestamptz, timestamptz, text[]);
delete from supabase_migrations.schema_migrations where version = '20261223090000' and name = 'ledger_auto_unseen';
commit;
