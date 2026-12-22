begin;
-- 20261221193000_ledger_commitment_close의 짝 되돌리기. 새 쿼리 창(+)에서 실행한다. 새로 만든 함수 둘과 기록 1행만 지운다.
-- 표·칸·정책·권한·자료는 이 migration이 바꾸지 않았으므로 되돌릴 것이 없다. 이 함수로 이미 닫은 약속(대체됨 + 새 기록)은 그대로 남는다(지우지 않음).
-- 화면이 이 함수를 쓰기 시작한 뒤라면 화면 PR을 먼저 되돌린다(아니면 [지킴]·[됐어]가 거절 알림만 낸다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function if exists public.app_ledger_commitment_close(uuid, text);
drop function if exists public.app_ledger_commitment_close_undo(uuid);
delete from supabase_migrations.schema_migrations where version = '20261221193000' and name = 'ledger_commitment_close';
commit;
