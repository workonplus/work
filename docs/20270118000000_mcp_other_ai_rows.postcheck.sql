-- SELECT only. 연결 표·Auth 클라이언트의 개수와 일치 여부만 읽는다(ID·주소 값은 내지 않음). 적용 뒤 모두 예(해시는 precheck와 같음).
-- expect: history recorded = 예
-- expect: new rows match registered clients = 예
-- expect: new rows off, write off, not revoked, general, on operator workspace = 예
-- expect: new rows id and redirect match auth = 예
-- expect: operator claude rows = 1
-- expect: mcp functions hash = 기록
-- expect: clients policies hash = 기록
-- expect: clients grants hash = 기록
select 'history recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where version='20270118000000' and name='mcp_other_ai_rows')=1 then '예' else '아니오' end as value
union all select 'new rows match registered clients',case when (select count(*) from public.app_mcp_clients c where c.client_key='chatgpt') =1
  and (select count(*) from public.app_mcp_clients c where c.client_key='chatgpt')=(select count(*) from auth.oauth_clients o where o.client_name = 'ChatGPT' and o.deleted_at is null) then '예' else '아니오' end
union all select 'new rows off, write off, not revoked, general, on operator workspace',case when not exists(select 1 from public.app_mcp_clients c where c.client_key='chatgpt'
  and (c.enabled or c.write_on or c.photo_on or c.revoked_before is not null or c.kind<>'general' or c.workspace_id not in (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')))) then '예' else '아니오' end
union all select 'new rows id and redirect match auth',case when not exists(select 1 from public.app_mcp_clients c where c.client_key='chatgpt'
  and not exists(select 1 from auth.oauth_clients o where o.id::text=c.client_id and o.redirect_uris=c.redirect_uri and o.client_name=c.name and o.deleted_at is null
    and ((o.client_name = 'ChatGPT' and o.deleted_at is null and o.redirect_uris ~ '^https://chatgpt\.com/(connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]{1,200})$')))) then '예' else '아니오' end
union all select 'operator claude rows',(select count(*) from (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')) w)::text
union all select 'mcp functions hash',md5(coalesce(string_agg(p.oid::regprocedure::text||':'||p.prosecdef::text||':'||coalesce(p.proconfig::text,'')||':'||coalesce(p.proacl::text,'')||':'||md5(p.prosrc),',' order by p.oid::regprocedure::text collate "C"),''))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and left(p.proname::text,8)='app_mcp_'
union all select 'clients policies hash',md5(coalesce(string_agg(polname||polcmd::text||polroles::text||polpermissive::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),''))
  from pg_policy where polrelid=to_regclass('public.app_mcp_clients')
union all select 'clients grants hash',md5(coalesce((select c.relrowsecurity::text||':'||coalesce(c.relacl::text,'') from pg_class c where c.oid=to_regclass('public.app_mcp_clients')),'')
  ||'|'||coalesce((select string_agg(a.attname||'='||a.attacl::text,',' order by a.attname) from pg_attribute a where a.attrelid=to_regclass('public.app_mcp_clients') and a.attacl is not null),''));
