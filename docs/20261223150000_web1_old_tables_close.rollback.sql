begin;
-- 20261223150000_web1_old_tables_close의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 실행한다. 표 권한만 되돌리고 행·정책·RLS는 바꾸지 않는다.
-- ★ 이 파일은 그대로 실행하면 아무것도 바꾸지 않고 멈춘다(아래 1번). 옛 표를 바깥에 다시 여는 일이라, 꼭 필요한 표만 골라 여는 것이 맞다.
-- 쓰는 법:
--   1) 적용 때 저장한 snapshot artifact에서 'table grant'·'column grant' 줄을 연다.
--   2) 다시 열 표의 grant 줄만 앞의 '-- '를 지운다. anon 줄은 적용 전 운영에서 본 값이고, snapshot과 다르면 snapshot이 맞다.
--      authenticated(그리고 PUBLIC·칸 단위)는 이 파일을 쓸 때 몰랐던 값이다: snapshot에 있는 것만 직접 적고, 없으면 적지 않는다. 짐작으로 넓게 주지 않는다.
--   3) 아래 'ROLLBACK_NOT_FILLED' do 덩어리를 지우고 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  raise exception 'ROLLBACK_NOT_FILLED; choose the tables and fill the grants from the snapshot first';
end
$$;

-- RLS가 꺼진 표가 있으면 열지 않고 멈춘다.
do $$
begin
  if (select count(*) from pg_class c where c.relnamespace = to_regnamespace('public') and c.relname in ('checklist_state', 'private_rail_bargaining_summary', 'private_rail_bargaining_updates', 'rail_declaration_content', 'wedding_mc_shared') and c.relrowsecurity) <> 5 then
    raise exception 'ROLLBACK_BLOCKED: row level security is off; stop';
  end if;
end
$$;

-- grant select, insert, update, delete, truncate, references, trigger on table public.checklist_state to anon;
-- (snapshot 값으로 채움) grant ... on table public.checklist_state to authenticated;
-- grant select, insert, update, delete, truncate, references, trigger on table public.private_rail_bargaining_summary to anon;
-- (snapshot 값으로 채움) grant ... on table public.private_rail_bargaining_summary to authenticated;
-- grant select, insert, update, delete, truncate, references, trigger on table public.private_rail_bargaining_updates to anon;
-- (snapshot 값으로 채움) grant ... on table public.private_rail_bargaining_updates to authenticated;
-- grant select, update on table public.rail_declaration_content to anon;
-- (snapshot 값으로 채움) grant ... on table public.rail_declaration_content to authenticated;
-- grant select, insert, update, delete, truncate, references, trigger on table public.wedding_mc_shared to anon;
-- (snapshot 값으로 채움) grant ... on table public.wedding_mc_shared to authenticated;

delete from supabase_migrations.schema_migrations where version = '20261223150000' and name = 'web1_old_tables_close';
commit;
