begin;
set local lock_timeout = '3s';
lock table public.app_mcp_clients in access exclusive mode;
do $$ begin
  if (select count(*) from public.app_mcp_clients where client_key = 'codex') <> 1
    or not exists (select 1 from public.app_mcp_clients where client_key = 'codex' and kind = 'general' and name = 'Codex' and redirect_uri = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA'
      and not enabled and not write_on and not photo_on and workspace_id in (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and exists (select 1 from public.app_operator_features f where f.workspace_id = c.workspace_id and f.feature = 'calls'))
      and client_id in (select id::text from (select id, redirect_uris from auth.oauth_clients where client_name = 'Codex' and deleted_at is null) a where a.redirect_uris = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA')) then raise exception 'CODEX_ROW_MISMATCH'; end if;
end $$;
delete from public.app_mcp_clients where client_key = 'codex' and kind = 'general' and name = 'Codex' and redirect_uri = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA' and not enabled and not write_on;
alter table public.app_mcp_clients drop constraint app_mcp_clients_redirect_check,
  add constraint app_mcp_clients_redirect_check check (char_length(redirect_uri) between 9 and 500 and redirect_uri ~ '^https://[^[:space:][:cntrl:],]+$');
delete from supabase_migrations.schema_migrations where version = '20270127000000' and name = 'mcp_codex_local';
commit;
