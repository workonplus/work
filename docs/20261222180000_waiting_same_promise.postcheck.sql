-- SELECT only. 개수만 센다. 'duplicate rows left' 0 · 'merged rows'는 precheck의 'duplicate rows to merge'와 같아야 한다(CC가 눈으로 대조).
-- expect: duplicate rows left = 0
-- expect: merged rows = 기록
-- expect: waiting rows = 기록
-- expect: waiting policies = 3
select 'migration recorded' as item, case when exists (select 1 from supabase_migrations.schema_migrations where version = '20261222180000' and name = 'waiting_same_promise') then '예' else '아니오' end as value
union all select 'save function definer, empty search_path, service_role only', case when (select count(*) from pg_proc where oid = to_regprocedure('public.app_waiting_save(uuid,jsonb)') and prosecdef and proconfig = array['search_path=""']
  and has_function_privilege('service_role', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')) = 1 then '예' else '아니오' end
union all select 'new columns present', case when (select count(*) from pg_attribute where attrelid = to_regclass('public.app_waiting_items') and attname in ('said_at', 'merged_into') and not attisdropped) = 2 then '예' else '아니오' end
union all select 'feature guard trigger on', case when (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_waiting_items') and tgname = 'trg_waiting_feature_guard' and tgenabled = 'O') = 1 then '예' else '아니오' end
union all select 'row level security on', case when (select relrowsecurity from pg_class where oid = to_regclass('public.app_waiting_items')) then '예' else '아니오' end
union all select 'anon nothing', case when not has_any_column_privilege('anon', 'public.app_waiting_items', 'select,insert,update') then '예' else '아니오' end
union all select 'waiting policies', (select count(*) from pg_policy where polrelid = to_regclass('public.app_waiting_items'))::text
union all select 'all rows', (select count(*) from public.app_waiting_items)::text
union all select 'waiting rows', (select count(*) from public.app_waiting_items where status = 'waiting')::text
union all select 'merged rows', (select count(*) from public.app_waiting_items i where to_jsonb(i) ->> 'merged_into' is not null)::text
union all select 'duplicate rows left', (select count(*) from (select x.id, row_number() over (partition by x.workspace_id, case when x.who_key is not null then 'k:' || x.who_key when btrim(x.who_name) !~ '^[A-Z]{1,3}$' then 'n:' || x.origin || ':' || btrim(x.who_name) end, coalesce(nullif(regexp_replace(regexp_replace(replace(regexp_replace(regexp_replace(lower(normalize(x.what, NFC)), '[][[:space:].,!?~…·''"‘’“”(){}<>「」『』:;_/|–—-]+', ' ', 'g'), '([0-9]) (?=[0-9])', '\1|', 'g'), ' ', ''), '(기로함|기로했음|기로하였음)$', '기'), '^(..+?)(해주기|해드리기|하기|해줌|해드림|해줄것|할것|함|해드리겠습니다|하겠습니다|해드릴게요|해줄게요|할게요|주기|드리기|줌|드림|줄것|드릴것|드리겠습니다|주겠습니다|드릴게요|줄게요|기)$', '\1'), ''), x.what)
    order by x.said_day desc, x.created_at desc, x.id) as n
   from public.app_waiting_items x
  where x.status = 'waiting' and (x.who_key is not null or btrim(x.who_name) !~ '^[A-Z]{1,3}$')
    and exists (select 1 from public.app_operator_features f where f.workspace_id = x.workspace_id and f.feature = case x.origin when 'call' then 'calls' else 'telegram' end)) d where d.n > 1)::text;
