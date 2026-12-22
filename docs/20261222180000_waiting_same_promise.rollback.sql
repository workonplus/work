begin;
-- 20261222180000_waiting_same_promise의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다.
-- ★ 먼저 collector-feed를 이 변경 앞 커밋으로 되돌려 배포한 뒤 실행한다(아니면 새 약속이 저장되지 않는다).
-- 겹쳐서 치운 줄을 다시 '기다리는 중'으로 돌리고(두 줄이 다시 보임. 남긴 줄을 그사이 [받음]·[됐어] 했으면 함께 닫힌 채로 둠), 새 함수 셋·칸 둘·기록 1행을 없앤다. 줄은 지우지 않는다.
-- 남긴 줄이 치운 줄에서 이어받은 기한·다시 알림, 적용 뒤 새 메시지로 고친 기한은 그대로 둔다(적용 직전 값은 workflow 백업 표에 있음).
set local lock_timeout = '5s';
set local statement_timeout = '60s';
alter table public.app_waiting_items drop constraint app_waiting_items_merged_check;
update public.app_waiting_items t set status = 'waiting', decided_at = null, updated_at = now()
 where t.merged_into is not null and t.status = 'dropped' and exists (select 1 from public.app_waiting_items k where k.id = t.merged_into and k.status = 'waiting');
drop function public.app_waiting_save(uuid, jsonb);
drop function private.app_waiting_same_text(text);
drop function private.app_waiting_person(text, text, text);
alter table public.app_waiting_items drop column merged_into;
alter table public.app_waiting_items drop column said_at;
delete from supabase_migrations.schema_migrations where version = '20261222180000' and name = 'waiting_same_promise';
commit;
