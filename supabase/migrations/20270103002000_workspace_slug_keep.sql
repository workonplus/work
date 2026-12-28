begin;
-- 작업공간 표(public.app_workspaces)의 slug 칸은 서버가 만들 때 한 번 정하고, 앱 역할로는 바꾸지 못하게 한다(고치기 전 트리거 하나).
--   slug를 고치는 화면·서버 함수는 없다. 이름(name) 같은 다른 칸 고치기와 새 작업공간 만들기는 그대로다.
--   slug가 서로 겹치지 않는 것은 이미 있는 유일 색인이 지킨다 — 그 색인이 없거나 모양이 다르면 아무것도 하지 않고 멈춘다(그때는 따로 계획한다).
-- 안 하는 것: 표·칸·색인·정책·RLS·권한·자료 변경, rtw_* 객체.
-- 짝: docs/20270103002000_workspace_slug_keep.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270103002000')
     or to_regclass('public.app_workspaces') is null
     or not (exists(select 1 from pg_attribute a where a.attrelid=to_regclass('public.app_workspaces') and a.attname='slug' and a.atttypid='text'::regtype and a.attnotnull and not a.attisdropped))
     or not (exists(select 1 from pg_index i where i.indrelid=to_regclass('public.app_workspaces') and i.indisunique and i.indisvalid and i.indpred is null and i.indexprs is null and i.indnkeyatts=1 and i.indkey[0]=(select a.attnum from pg_attribute a where a.attrelid=to_regclass('public.app_workspaces') and a.attname='slug' and not a.attisdropped)))
     or not coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.app_workspaces')),false)
     or to_regprocedure('private.app_workspace_slug_keep()') is not null
     or not (not exists(select 1 from pg_trigger t where t.tgrelid=to_regclass('public.app_workspaces') and t.tgname='app_workspaces_slug_keep')) then
    raise exception 'WORKSPACE_SLUG_KEEP_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function private.app_workspace_slug_keep() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.slug is distinct from old.slug and current_user in ('anon', 'authenticated', 'service_role') then
    raise exception 'WORKSPACE_SLUG_FIXED' using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function private.app_workspace_slug_keep() from public, anon, authenticated, service_role;
create trigger app_workspaces_slug_keep before update of slug on public.app_workspaces
  for each row execute function private.app_workspace_slug_keep();


do $$
begin
  if to_regprocedure('private.app_workspace_slug_keep()') is null
     or not (not has_function_privilege('authenticated',to_regprocedure('private.app_workspace_slug_keep()'),'execute') and not has_function_privilege('anon',to_regprocedure('private.app_workspace_slug_keep()'),'execute') and not has_function_privilege('service_role',to_regprocedure('private.app_workspace_slug_keep()'),'execute'))
     or not exists(select 1 from pg_trigger t where t.tgrelid=to_regclass('public.app_workspaces') and t.tgname='app_workspaces_slug_keep' and t.tgenabled='O' and t.tgfoid=to_regprocedure('private.app_workspace_slug_keep()'))
     or not (exists(select 1 from pg_index i where i.indrelid=to_regclass('public.app_workspaces') and i.indisunique and i.indisvalid and i.indpred is null and i.indexprs is null and i.indnkeyatts=1 and i.indkey[0]=(select a.attnum from pg_attribute a where a.attrelid=to_regclass('public.app_workspaces') and a.attname='slug' and not a.attisdropped)))
     or not coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.app_workspaces')),false) then
    raise exception 'WORKSPACE_SLUG_KEEP_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270103002000', 'workspace_slug_keep', array['before-update trigger on app_workspaces keeps slug unchanged for API roles (existing unique index required); no table, column, index, policy, RLS, privilege or row change']);
commit;
