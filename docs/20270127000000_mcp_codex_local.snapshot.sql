select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.app_mcp_clients'::regclass and conname = 'app_mcp_clients_redirect_check';
select client_key, kind, enabled, write_on from public.app_mcp_clients order by client_key;
