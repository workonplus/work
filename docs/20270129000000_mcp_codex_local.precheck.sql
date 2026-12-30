-- SELECT only. pg_catalog·migration 기록·개수·해시만 읽는다(작업공간·클라이언트 ID·되돌아올 주소 값은 내지 않음). Run before dry-run/apply.
-- 적용 전 기대: 앞 단계 기록 예 / 이번 기록 없음 예 / redirect_uris text 예 / 되돌아올 주소 검사가 20261217180000 원본 그대로 예 / 운영자 작업공간의 Claude 줄 1 /
--   같은 이름 둘 없음 예 / 이름 맞는 클라이언트의 주소가 정한 주소 하나와 글자까지 같음 예 / 넣을 클라이언트 1 / 이미 있는 줄 없음 예.
-- 'other connection rows hash'는 Codex 말고 다른 연결 줄(Claude·ChatGPT·텔레그램 봇 등) 전부의 값이다. 적용 뒤에도 같아야 한다.
--   시험 적용과 사후 확인 사이에 누가 내 프로필에서 다른 연결의 스위치를 바꾸면 달라져 멈춘다 — 그 사이에는 AI 연결 화면을 만지지 않는다.
-- 'mcp functions hash'는 AI 연결 함수(app_mcp_*) 전부의 본문·권한 값, 'other constraints hash'는 이 표의 나머지 검사·열쇠 값이다. 이 파일은 둘 다 건드리지 않는다.
-- 'clients to insert'가 0이면 Auth에 클라이언트가 없거나 주소가 다른 것이다(설계 docs/design/mcp-other-ai.md 10절).
-- expect: prerequisite recorded = 예
-- expect: new migration absent = 예
-- expect: redirect_uris column is text = 예
-- expect: redirect check is the original = 예
-- expect: operator claude rows = 1
-- expect: client names unique = 예
-- expect: named clients all have expected redirect = 예
-- expect: clients to insert = 1
-- expect: rows absent = 예
-- expect: other connection rows = 기록
-- expect: other connection rows hash = 기록
-- expect: other constraints hash = 기록
-- expect: mcp functions hash = 기록
-- expect: clients policies hash = 기록
-- expect: clients grants hash = 기록
select 'prerequisite recorded' as item,case when (select count(*) from supabase_migrations.schema_migrations where (version = '20261217180000' and name = 'mcp_clients') or (version = '20261228100000' and name = 'mcp_reading_read')) = 2 then '예' else '아니오' end as value
union all select 'new migration absent',case when not exists(select 1 from supabase_migrations.schema_migrations where version='20270129000000') then '예' else '아니오' end
union all select 'redirect_uris column is text',case when (select format_type(a.atttypid,a.atttypmod) from pg_attribute a where a.attrelid=to_regclass('auth.oauth_clients') and a.attname='redirect_uris' and a.attnum>0 and not a.attisdropped)='text' then '예' else '아니오' end
union all select 'redirect check is the original',case when (select count(*) from pg_constraint k where k.conrelid = to_regclass('public.app_mcp_clients') and k.conname = 'app_mcp_clients_redirect_check' and k.contype = 'c' and k.convalidated and pg_get_constraintdef(k.oid) = 'CHECK ((((char_length(redirect_uri) >= 9) AND (char_length(redirect_uri) <= 500)) AND (redirect_uri ~ ''^https://[^[:space:][:cntrl:],]+$''::text)))') = 1 then '예' else '아니오' end
union all select 'operator claude rows',(select count(*) from (select c.workspace_id from public.app_mcp_clients c where c.client_key = 'claude' and c.kind = 'general' and c.workspace_id in (select f.workspace_id from public.app_operator_features f where f.feature = 'calls')) w)::text
union all select 'client names unique',case when (select count(*) from auth.oauth_clients o where o.client_name = 'Codex' and o.deleted_at is null)<=1 then '예' else '아니오' end
union all select 'named clients all have expected redirect',case when (select count(*) from auth.oauth_clients o where o.client_name = 'Codex' and o.deleted_at is null)=(select count(*) from auth.oauth_clients o where o.client_name = 'Codex' and o.deleted_at is null and o.redirect_uris = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA') then '예' else '아니오' end
union all select 'clients to insert',(select count(*) from auth.oauth_clients o where o.client_name = 'Codex' and o.deleted_at is null and o.redirect_uris = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA')::text
union all select 'rows absent',case when not exists(select 1 from public.app_mcp_clients c where c.client_key='codex') and not exists(select 1 from public.app_mcp_clients c join auth.oauth_clients o on o.id::text=c.client_id where o.client_name = 'Codex' and o.deleted_at is null) then '예' else '아니오' end
union all select 'other connection rows',(select count(*) from public.app_mcp_clients c where c.client_key<>'codex')::text
union all select 'other connection rows hash',md5(coalesce((select string_agg(md5(to_jsonb(c)::text),',' order by md5(to_jsonb(c)::text) collate "C") from public.app_mcp_clients c where c.client_key<>'codex'),''))
union all select 'other constraints hash',md5(coalesce((select string_agg(k.conname::text||':'||k.convalidated::text||':'||pg_get_constraintdef(k.oid),',' order by k.conname::text collate "C") from pg_constraint k where k.conrelid=to_regclass('public.app_mcp_clients') and k.conname<>'app_mcp_clients_redirect_check'),''))
union all select 'mcp functions hash',md5(coalesce(string_agg(p.oid::regprocedure::text||':'||p.prosecdef::text||':'||coalesce(p.proconfig::text,'')||':'||coalesce(p.proacl::text,'')||':'||md5(p.prosrc),',' order by p.oid::regprocedure::text collate "C"),''))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and left(p.proname::text,8)='app_mcp_'
union all select 'clients policies hash',md5(coalesce(string_agg(polname||polcmd::text||polroles::text||polpermissive::text||coalesce(pg_get_expr(polqual,polrelid),'')||coalesce(pg_get_expr(polwithcheck,polrelid),''),',' order by polname),''))
  from pg_policy where polrelid=to_regclass('public.app_mcp_clients')
union all select 'clients grants hash',md5(coalesce((select c.relrowsecurity::text||':'||coalesce(c.relacl::text,'') from pg_class c where c.oid=to_regclass('public.app_mcp_clients')),'')
  ||'|'||coalesce((select string_agg(a.attname||'='||a.attacl::text,',' order by a.attname) from pg_attribute a where a.attrelid=to_regclass('public.app_mcp_clients') and a.attacl is not null),''));
