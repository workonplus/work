do $$ begin
  if (select count(*) from public.app_mcp_clients where client_key = 'codex') <> 1
    or not exists (select 1 from public.app_mcp_clients where client_key = 'codex' and kind = 'general' and name = 'Codex' and redirect_uri = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA'
      and not enabled and not write_on and not photo_on and workspace_id in (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and exists (select 1 from public.app_operator_features f where f.workspace_id = c.workspace_id and f.feature = 'calls'))
      and client_id in (select id::text from (select id, redirect_uris from auth.oauth_clients where client_name = 'Codex' and deleted_at is null) a where a.redirect_uris = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA')) then raise exception 'CODEX_ROW_MISMATCH'; end if;
end $$;
