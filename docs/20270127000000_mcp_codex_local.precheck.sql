do $$ begin
  if (select count(*) from (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and exists (select 1 from public.app_operator_features f where f.workspace_id = c.workspace_id and f.feature = 'calls')) w) <> 1
    or (select count(*) from (select id, redirect_uris from auth.oauth_clients where client_name = 'Codex' and deleted_at is null) a) <> 1
    or not exists (select 1 from (select id, redirect_uris from auth.oauth_clients where client_name = 'Codex' and deleted_at is null) a where a.redirect_uris = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA')
    or exists (select 1 from public.app_mcp_clients where client_key = 'codex' or client_id in (select id::text from (select id, redirect_uris from auth.oauth_clients where client_name = 'Codex' and deleted_at is null) a))
    or exists (select 1 from supabase_migrations.schema_migrations where version = '20270127000000') then raise exception 'CODEX_REGISTRATION_MISMATCH'; end if;
end $$;
