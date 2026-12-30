-- SELECT only. 연결 표·Auth 클라이언트의 개수·일치 여부·해시만 읽는다(ID·주소 값은 내지 않음). 적용 뒤 모두 예(해시와 다른 연결 줄 수는 precheck와 같음).
-- expect: history recorded = 예
-- expect: redirect check is the new one = 예
-- expect: codex row is exactly one = 예
-- expect: codex row off, write off, not revoked, general, on operator workspace = 예
-- expect: codex row id and redirect match auth = 예
-- expect: only the codex row has a non https redirect = 예
-- expect: operator claude rows = 1
-- expect: other connection rows = 기록
-- expect: other connection rows hash = 기록
-- expect: other constraints hash = 기록
-- expect: mcp functions hash = 기록
-- expect: clients policies hash = 기록
-- expect: clients grants hash = 기록
select 'history recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270129000000' and name='mcp_codex_local')=1 then '예' else '아니오' end as value
union all select 'redirect check is the new one',case when (select count(*) from pg_constraint k where k.conrelid = to_regclass('public.app_mcp_clients') and k.conname = 'app_mcp_clients_redirect_check' and k.contype = 'c' and k.convalidated and pg_get_constraintdef(k.oid) = 'CHECK (((((char_length(redirect_uri) >= 9) AND (char_length(redirect_uri) <= 500)) AND (redirect_uri ~ ''^https://[^[:space:][:cntrl:],]+$''::text)) OR ((client_key = ''codex''::text) AND (kind = ''general''::text) AND (redirect_uri = ''http://127.0.0.1:55437/callback/Xr0K-B7IDGHA''::text))))') = 1 then '예' else '아니오' end
union all select 'codex row is exactly one',case when (select count(*) from public.app_mcp_clients c where c.client_key='codex')=1 then '예' else '아니오' end
union all select 'codex row off, write off, not revoked, general, on operator workspace',case when not exists(select 1 from public.app_mcp_clients c where c.client_key='codex' and (c.enabled or c.write_on or c.photo_on or c.revoked_before is not null or c.kind<>'general' or c.workspace_id not in (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')))) then '예' else '아니오' end
union all select 'codex row id and redirect match auth',case when not exists(select 1 from public.app_mcp_clients c where c.client_key='codex' and not exists(select 1 from auth.oauth_clients o where o.id::text=c.client_id and o.redirect_uris=c.redirect_uri and o.client_name=c.name and o.client_name = 'Codex' and o.deleted_at is null and o.redirect_uris = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA')) then '예' else '아니오' end
union all select 'only the codex row has a non https redirect',case when not exists(select 1 from public.app_mcp_clients c where c.client_key<>'codex' and c.redirect_uri !~ '^https://') then '예' else '아니오' end
union all select 'operator claude rows',(select count(*) from (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')) w)::text
union all select 'other connection rows',(select count(*) from public.app_mcp_clients c where c.client_key<>'codex')::text
union all select 'other connection rows hash',md5(coalesce((select string_agg(md5(to_jsonb(c)::text),',' order by md5(to_jsonb(c)::text) collate "C") from public.app_mcp_clients c where c.client_key<>'codex'),''))
union all select 'other constraints hash',md5(coalesce((select string_agg(k.conname::text||':'||k.convalidated::text||':'||pg_get_constraintdef(k.oid),',' order by k.conname::text collate "C") from pg_constraint k where k.conrelid=to_regclass('public.app_mcp_clients') and k.conname<>'app_mcp_clients_redirect_check'),''))
union all select 'mcp functions hash',md5(coalesce(string_agg(p.oid::regprocedure::text||':'||p.prosecdef::text||':'||coalesce(p.proconfig::text,'')||':'||coalesce(p.proacl::text,'')||':'||md5(p.prosrc),',' order by p.oid::regprocedure::text collate "C"),''))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and left(p.proname::text,8)='app_mcp_'
union all select 'clients policies hash',md5(coalesce(string_agg(polname||polcmd::text||polroles::text||polpermissive::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),''))
  from pg_policy where polrelid=to_regclass('public.app_mcp_clients')
union all select 'clients grants hash',md5(coalesce((select c.relrowsecurity::text||':'||coalesce(c.relacl::text,'') from pg_class c where c.oid=to_regclass('public.app_mcp_clients')),'')
  ||'|'||coalesce((select string_agg(a.attname||'='||a.attacl::text,',' order by a.attname) from pg_attribute a where a.attrelid=to_regclass('public.app_mcp_clients') and a.attacl is not null),''));
