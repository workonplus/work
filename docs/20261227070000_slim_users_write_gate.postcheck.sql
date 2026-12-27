-- SELECT only. pg_catalog·migration 기록·개수만 읽는다(작업공간 id 값·자료는 보이지 않음). 적용 뒤 모두 예, 되돌린 뒤·dry-run 뒤에도 모두 예.
-- 적용 뒤: 기록 1행 + 좁히는 정책 16개(사진 표 다섯 × 넣기·고치기·지우기, 업무 자료 지우기) + 트리거 1개 + 새 문지기 본문.
-- 되돌린 뒤·dry-run 뒤: 기록 없음 + 그 정책·트리거·함수 없음 + 옛 문지기 본문.
-- expect: workspaces = 기록
-- expect: workspaces with full_app = 1
with history as (select count(*) filter(where name='slim_users_write_gate') as named,count(*) as n from supabase_migrations.schema_migrations where version='20261227070000'),
pol as (select count(*) as n,
  count(*) filter(where not p.polpermissive and p.polroles=array['authenticated'::regrole::oid] and p.polcmd in ('a','w','d')
    and p.polname in ('slim_full_app_insert','slim_full_app_update','slim_full_app_delete') and p.polrelid in (to_regclass('public.app_photo_tags'),to_regclass('public.app_photo_tag_items'),to_regclass('public.app_photo_alikes'),to_regclass('public.app_photo_word_skips'),to_regclass('public.app_photo_info_edits'))) as photo,
  count(*) filter(where not p.polpermissive and p.polroles=array['authenticated'::regrole::oid] and p.polcmd='d' and p.polname='slim_full_app_delete' and p.polrelid=to_regclass('public.app_documents')) as doc,
  count(*) filter(where p.polcmd in ('r','*')) as reads
  from pg_policy p where p.polname like 'slim\_full\_app\_%'),
trg as (select count(*) as n from pg_trigger where tgrelid=to_regclass('public.app_documents') and tgname='app_documents_slim_update' and not tgisinternal and tgenabled='O'),
fn as (select count(*) filter(where p.oid=to_regprocedure('private.app_documents_slim_update()') and not p.prosecdef and p.proconfig=array['search_path=""']) as slim_fn,
  count(*) filter(where p.oid=to_regprocedure('private.app_mcp_gate(text)') and p.prosecdef and p.proconfig=array['search_path=""'] and p.prosrc ~ 'web2_bargaining_case_get') as gate,
  count(*) filter(where p.oid=to_regprocedure('private.app_mcp_gate(text)') and p.prosrc ~ 'full_app' and p.prosrc ~ 'app_mcp_tgb_read_tools') as gate_new
  from pg_proc p where p.oid in (to_regprocedure('private.app_documents_slim_update()'),to_regprocedure('private.app_mcp_gate(text)')))
select 'policies, trigger, functions and history agree' as item,case when fn.gate=1 and pol.reads=0 and (
  (history.n=0 and pol.n=0 and trg.n=0 and fn.slim_fn=0 and fn.gate_new=0)
  or (history.n=1 and history.named=1 and pol.n=16 and pol.photo=15 and pol.doc=1 and trg.n=1 and fn.slim_fn=1 and fn.gate_new=1))
  then '예' else '아니오' end as ok
  from history,pol,trg,fn
union all select 'read policies unchanged in kind: no slim policy covers select',case when not exists(select 1 from pg_policy where polname like 'slim\_full\_app\_%' and polcmd in ('r','*')) then '예' else '아니오' end
union all select 'connection gate: login role only',case when has_function_privilege('authenticated','private.app_mcp_gate(text)','execute')
  and not has_function_privilege('anon','private.app_mcp_gate(text)','execute')
  and not has_function_privilege('service_role','private.app_mcp_gate(text)','execute') then '예' else '아니오' end
union all select 'trigger function: absent, or closed to API roles',case when to_regprocedure('private.app_documents_slim_update()') is null or (
  not has_function_privilege('anon',to_regprocedure('private.app_documents_slim_update()'),'execute')
  and not has_function_privilege('authenticated',to_regprocedure('private.app_documents_slim_update()'),'execute')
  and not has_function_privilege('service_role',to_regprocedure('private.app_documents_slim_update()'),'execute')) then '예' else '아니오' end
union all select 'target tables: RLS still on',case when (select count(*) from pg_class where oid in (to_regclass('public.app_documents'),to_regclass('public.app_photo_tags'),to_regclass('public.app_photo_tag_items'),to_regclass('public.app_photo_alikes'),to_regclass('public.app_photo_word_skips'),to_regclass('public.app_photo_info_edits')) and relrowsecurity)=6 then '예' else '아니오' end
union all select 'workspaces',(select count(*) from public.app_workspaces)::text
union all select 'workspaces with full_app',(select count(*) from public.app_operator_features where feature::text='full_app')::text;
