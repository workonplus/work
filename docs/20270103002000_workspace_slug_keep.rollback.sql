begin;
-- 20270103002000_workspace_slug_keep의 짝 되돌리기. 이번에 만든 트리거와 함수만 지운다. 표·색인·자료는 그대로다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270103002000' and name = 'workspace_slug_keep') <> 1
     or to_regprocedure('private.app_workspace_slug_keep()') is null or not exists(select 1 from pg_trigger t where t.tgrelid=to_regclass('public.app_workspaces') and t.tgname='app_workspaces_slug_keep' and t.tgenabled='O' and t.tgfoid=to_regprocedure('private.app_workspace_slug_keep()')) then
    raise exception 'WORKSPACE_SLUG_KEEP_ROLLBACK_BLOCKED: migration record or objects differ';
  end if;
end
$$;

drop trigger app_workspaces_slug_keep on public.app_workspaces;
drop function private.app_workspace_slug_keep();
delete from supabase_migrations.schema_migrations where version = '20270103002000' and name = 'workspace_slug_keep';
commit;
