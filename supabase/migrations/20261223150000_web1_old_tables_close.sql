begin;
-- 쓰지 않는 옛 표 다섯의 접근 회수(2026-12-23 사용자 승인: 닫되 자료는 보존). 옛 공개 페이지(2026-11-10 삭제)가 쓰던 표이고 지금 부르는 화면·함수가 없다.
--
-- 무엇: 아래 다섯 표에서 anon·authenticated·PUBLIC의 표 권한을 모두 거둔다(표에서 거두면 칸 단위 권한도 함께 거둬진다).
-- 그대로: 행, 정책, RLS 켜짐, service_role 권한, 다른 표 전부. 권한은 좁히기만 한다.
-- 짝: docs/20261223150000_web1_old_tables_close.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223150000') or (select count(*) from pg_class c where c.relnamespace = to_regnamespace('public') and c.relname in ('checklist_state', 'private_rail_bargaining_summary', 'private_rail_bargaining_updates', 'rail_declaration_content', 'wedding_mc_shared') and c.relkind = 'r') <> 5 then
    raise exception 'WEB1_OLD_TABLES_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

revoke all on table public.checklist_state from public, anon, authenticated;
revoke all on table public.private_rail_bargaining_summary from public, anon, authenticated;
revoke all on table public.private_rail_bargaining_updates from public, anon, authenticated;
revoke all on table public.rail_declaration_content from public, anon, authenticated;
revoke all on table public.wedding_mc_shared from public, anon, authenticated;

-- 마지막 확인: 바깥 역할에 권한이 하나라도 남으면 전체 취소.
do $$
begin
  if (select count(*) from pg_class c cross join lateral aclexplode(c.relacl) a where c.relnamespace = to_regnamespace('public') and c.relname in ('checklist_state', 'private_rail_bargaining_summary', 'private_rail_bargaining_updates', 'rail_declaration_content', 'wedding_mc_shared') and (a.grantee = 0 or a.grantee in (to_regrole('anon'), to_regrole('authenticated')))) <> 0
     or (select count(*) from pg_class c join pg_attribute t on t.attrelid = c.oid cross join lateral aclexplode(t.attacl) a where c.relnamespace = to_regnamespace('public') and c.relname in ('checklist_state', 'private_rail_bargaining_summary', 'private_rail_bargaining_updates', 'rail_declaration_content', 'wedding_mc_shared') and (a.grantee = 0 or a.grantee in (to_regrole('anon'), to_regrole('authenticated')))) <> 0
     or (select count(*) from pg_class c cross join (values ('anon'), ('authenticated')) r(role) where c.relnamespace = to_regnamespace('public') and c.relname in ('checklist_state', 'private_rail_bargaining_summary', 'private_rail_bargaining_updates', 'rail_declaration_content', 'wedding_mc_shared') and (has_any_column_privilege(r.role, c.oid, 'select,insert,update,references') or has_table_privilege(r.role, c.oid, 'delete,truncate,trigger'))) <> 0 then
    raise exception 'WEB1_OLD_TABLES_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261223150000', 'web1_old_tables_close', array['Unused old tables: revoke all table and column privileges on five unused public tables from public, anon and authenticated. Rows, policies, RLS and service_role privileges unchanged.']);
commit;
