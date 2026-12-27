begin;
-- 이용자 기능 줄이기 PR 6(이슈 #5071, docs/design/slim-users.md 3-3·8절 물음 1): 줄인 작업공간(full_app 줄이 없는 곳)의 쓰기만 좁힌다. 읽기는 손대지 않는다.
-- 기존 정책·권한은 그대로 두고 좁히는 것만 더한다(restrictive 정책·트리거). 판정은 서버 허용 표 하나(private.app_workspace_has_feature(…, 'full_app')).
--   ① 사진 화면만 쓰는 표 다섯(app_photo_tags·app_photo_tag_items·app_photo_alikes·app_photo_word_skips·app_photo_info_edits):
--      로그인 역할의 넣기·고치기·지우기를 전체 기능 작업공간만(restrictive 정책 15개). 읽기 정책은 없다(전처럼 읽힘).
--      뺀 표: app_photo_thumbs(하루 기록이 씀)·app_photo_words(폰 앱이 뒤에서 넣음)·app_library_folders·app_library_folder_items(조직 화면이 씀) — 남기는 화면이 쓴다.
--   ② app_documents: 로그인 역할의 직접 지우기는 전체 기능만(restrictive 정책 1개 — 화면·Edge의 지우기는 서버 키·서버 함수로 한다).
--      로그인 역할의 직접 고치기는 줄인 작업공간에서 '파일 바꾸기 칸'(file_id·drive_url·mime_type·file_size)과 '자료 정보 칸'(tags·document_date·source·description)을 못 바꾼다(트리거).
--      잇는 칸(사업·조직·사업 보고)·종류·이름(file_name·title, 첨부 이름 바꾸기가 같이 맞춤)·글자 읽기 칸·휴지통 표시는 전과 같다.
--      넣기는 좁히지 않는다: 남기는 기능(녹음 파일 줄, 사업의 링크 자료)이 로그인 역할로 넣는다.
--   ③ AI 연결 읽기 문지기(private.app_mcp_gate): 전체 기능 작업공간만(작업공간 확인 바로 뒤 한 줄). 그 밖의 줄은 봇이 든 새 판(20261226000000_tg_bot_db)과 글자 그대로 같다(봇 읽기 도구·봇 연결·상한 줄을 그대로 둔다).
-- 운영자 작업공간(통화 기능 한 곳)은 full_app 줄이 있어 달라지지 않는다. 적용 스스로 그 줄이 정확히 하나이고 통화 작업공간과 같은 곳일 때만 진행한다.
-- 서버 키(service_role)·서버 함수(SECURITY DEFINER)의 쓰기는 이 정책·트리거에 걸리지 않는다(Edge 문 _shared/slim-gate.mjs가 맡는다).
-- 새 권한 없음(anon·PUBLIC·authenticated·service_role에 주는 권한 0), 자료 변경 없음.
-- rollback: docs/20261227070000_slim_users_write_gate.rollback.sql (정책·트리거·함수 지우기와 문지기 되돌리기라 SQL Editor 새 창에서 실행)
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227070000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261225020000' and name = 'slim_users_ai_off') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261217180000' and name = 'mcp_clients') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261226000000' and name = 'tg_bot_db') <> 1
     or to_regprocedure('private.app_workspace_has_feature(uuid,text)') is null
     or to_regprocedure('private.app_documents_slim_update()') is not null
     or to_regclass('public.app_documents') is null
     or exists (select 1 from unnest(array[to_regclass('public.app_photo_tags'), to_regclass('public.app_photo_tag_items'), to_regclass('public.app_photo_alikes'), to_regclass('public.app_photo_word_skips'), to_regclass('public.app_photo_info_edits')]) t(r) where t.r is null) then
    raise exception 'SLIM_WRITE_GATE_PREREQUISITE_CHANGED; stop';
  end if;
  if exists (select 1 from pg_policy where polname like 'slim\_full\_app\_%')
     or exists (select 1 from pg_trigger where tgrelid = 'public.app_documents'::regclass and tgname = 'app_documents_slim_update')
     or (select count(*) from pg_attribute where attrelid = 'public.app_documents'::regclass and not attisdropped
         and attname in ('workspace_id', 'file_id', 'drive_url', 'mime_type', 'file_size', 'tags', 'document_date', 'source', 'description')) <> 9
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_gate(text)')
         and prosecdef and prosrc ~ 'web2_bargaining_case_get' and prosrc ~ 'app_mcp_clients' and prosrc ~ 'app_mcp_tgb_read_tools' and prosrc !~ 'full_app') <> 1 then
    raise exception 'SLIM_WRITE_GATE_PREREQUISITE_CHANGED; stop';
  end if;
  if (select count(*) from public.app_operator_features where feature = 'calls') <> 1
     or (select count(*) from public.app_operator_features where feature = 'full_app') <> 1
     or (select count(*) from public.app_operator_features a join public.app_operator_features c
           on c.workspace_id = a.workspace_id and c.feature = 'calls' where a.feature = 'full_app') <> 1 then
    raise exception 'SLIM_WRITE_GATE_OPERATOR_NOT_SINGLE; stop';
  end if;
  if not has_function_privilege('authenticated', 'private.app_workspace_has_feature(uuid,text)', 'execute')
     or to_regprocedure('private.app_my_feature_workspaces(text)') is null
     or not has_function_privilege('authenticated', 'private.app_my_feature_workspaces(text)', 'execute')
     or not has_schema_privilege('authenticated', 'private', 'usage') then
    raise exception 'SLIM_WRITE_GATE_FEATURE_CHECK_NOT_CALLABLE; stop';
  end if;
end
$$;

-- ① 사진 화면만 쓰는 표: 쓰기는 전체 기능 작업공간만(기존 owner 정책과 '그리고'로 묶인다).
-- USING은 한 번만 묻기(20261219060000_rls_owner_once의 app_my_feature_workspaces), WITH CHECK는 쓰는 줄에서만 묻는다.
create policy slim_full_app_insert on public.app_photo_tags as restrictive for insert to authenticated
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy slim_full_app_update on public.app_photo_tags as restrictive for update to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app')))) with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy slim_full_app_delete on public.app_photo_tags as restrictive for delete to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))));
create policy slim_full_app_insert on public.app_photo_tag_items as restrictive for insert to authenticated
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy slim_full_app_update on public.app_photo_tag_items as restrictive for update to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app')))) with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy slim_full_app_delete on public.app_photo_tag_items as restrictive for delete to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))));
create policy slim_full_app_insert on public.app_photo_alikes as restrictive for insert to authenticated
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy slim_full_app_update on public.app_photo_alikes as restrictive for update to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app')))) with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy slim_full_app_delete on public.app_photo_alikes as restrictive for delete to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))));
create policy slim_full_app_insert on public.app_photo_word_skips as restrictive for insert to authenticated
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy slim_full_app_update on public.app_photo_word_skips as restrictive for update to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app')))) with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy slim_full_app_delete on public.app_photo_word_skips as restrictive for delete to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))));
create policy slim_full_app_insert on public.app_photo_info_edits as restrictive for insert to authenticated
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy slim_full_app_update on public.app_photo_info_edits as restrictive for update to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app')))) with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy slim_full_app_delete on public.app_photo_info_edits as restrictive for delete to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))));

-- ② 업무 자료: 로그인 역할의 직접 지우기는 전체 기능만.
create policy slim_full_app_delete on public.app_documents as restrictive for delete to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))));

-- 로그인 역할의 직접 고치기: 줄인 작업공간은 파일 바꾸기 칸·자료 정보 칸을 못 바꾼다. 부른 역할 그대로 돈다(SECURITY INVOKER) —
-- 서버 키·서버 함수(주인 역할로 도는 SECURITY DEFINER) 안의 고치기는 current_user가 authenticated가 아니라 지나간다.
create function private.app_documents_slim_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- 문장을 나눠 둔다: 서버 키 역할에는 기능 확인 함수 실행 권한이 없으므로, 로그인 역할일 때만 그 함수가 있는 문장에 닿아야 한다.
  if pg_catalog.current_user() <> 'authenticated' then
    return new;
  end if;
  if new.file_id is not distinct from old.file_id and new.drive_url is not distinct from old.drive_url
     and new.mime_type is not distinct from old.mime_type and new.file_size is not distinct from old.file_size
     and new.tags is not distinct from old.tags and new.document_date is not distinct from old.document_date
     and new.source is not distinct from old.source and new.description is not distinct from old.description then
    return new;
  end if;
  if not private.app_workspace_has_feature(old.workspace_id, 'full_app') then
    raise exception using errcode = '42501', message = 'FEATURE_OFF';
  end if;
  return new;
end
$$;
revoke all on function private.app_documents_slim_update() from public, anon, authenticated, service_role;
create trigger app_documents_slim_update before update on public.app_documents
  for each row execute function private.app_documents_slim_update();

-- ③ AI 연결 읽기 문지기: 2-1 한 묶음만 더했다. 실행 권한은 그대로(다시 주지 않는다).
create or replace function private.app_mcp_gate(p_tool text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_claims jsonb := coalesce((select auth.jwt()), '{}'::jsonb);
  v_client text;
  v_session text;
  v_owned integer;
  v_ws uuid;
  v_enabled boolean;
  v_revoked timestamptz;
  v_started timestamptz;
  v_area text;
  v_area_on boolean;
  v_c public.app_mcp_clients%rowtype;
  v_tgb boolean;
  v_per_min integer;
  v_per_day integer;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  v_client := coalesce(v_claims ->> 'client_id', '');
  v_session := coalesce(v_claims ->> 'session_id', '');
  if p_tool is null or p_tool not in ('web2_org_status', 'web2_business_reports', 'web2_project_status',
      'ledger_search', 'ledger_get', 'web2_notes_search', 'google_where',
      'web2_day_list', 'web2_day_get', 'web2_calls_list', 'web2_call_get', 'web2_recordings_list', 'web2_recording_get',
      'web2_basket_search', 'web2_basket_get', 'web2_family_list', 'web2_family_get',
      'web2_tg_search', 'web2_tg_get', 'web2_bargaining_cases', 'web2_bargaining_case_get')
     and not (p_tool = any (private.app_mcp_tgb_read_tools())) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 1. 로그인 + OAuth 클라이언트 열쇠(일반 Web2 로그인 열쇠는 client_id가 없어 거절).
  if v_uid is null or v_client = '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 2. 부른 사람이 owner인 작업공간이 정확히 하나. 작업공간은 이 결과만 쓴다.
  select pg_catalog.count(*)::integer, (pg_catalog.array_agg(m.workspace_id))[1] into v_owned, v_ws
    from public.app_workspace_members m
   where m.user_id = v_uid and m.role = 'owner';
  if v_owned <> 1 or v_ws is null or not private.app_is_workspace_owner(v_ws) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 2-1. 이용자 기능 줄이기(이슈 #5071): AI 연결 읽기는 전체 기능(full_app) 작업공간만. 연결 줄·스위치를 보기 전에 닫는다(기록도 남기지 않음).
  if not private.app_workspace_has_feature(v_ws, 'full_app') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 1(이어서). 그 작업공간에 이 열쇠의 연결 줄이 있는지(없으면 등록하지 않은 연결). 줄을 잠가 같은 연결의 동시 호출을 한 줄로 세운다(상한 셈이 겹치지 않게).
  --   사진 전용 연결(kind photo)은 읽기 도구를 못 쓴다. 봇 연결(kind bot)은 읽기 도구를 쓰고, 봇 읽기 도구(tgb_*)는 봇 연결만 쓴다.
  select c.* into v_c
    from public.app_mcp_clients c
   where c.workspace_id = v_ws and c.client_id = v_client
     for update;
  v_tgb := p_tool = any (private.app_mcp_tgb_read_tools());
  if v_c.workspace_id is null or v_c.kind not in ('general', 'bot') or (v_tgb and v_c.kind <> 'bot')
     or (v_c.kind = 'bot' and not private.app_workspace_has_feature(v_ws, 'tg_bot')) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_enabled := v_c.enabled;
  v_revoked := v_c.revoked_before;
  -- 3. 스위치.
  if v_enabled is not true then
    raise exception using errcode = 'PT403', message = 'DISCONNECTED';
  end if;
  -- 4. [이 연결 끊기]·[모든 연결 끊기]: 열쇠의 로그인 세션이 그 시각 뒤에 만들어졌어야 한다.
  if v_revoked is not null then
    if v_session !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception using errcode = 'PT403', message = 'DISCONNECTED';
    end if;
    select se.created_at into v_started
      from auth.sessions se
     where se.id = v_session::uuid and se.user_id = v_uid;
    if v_started is null or v_started <= v_revoked then
      raise exception using errcode = 'PT403', message = 'DISCONNECTED';
    end if;
  end if;
  -- 4-1. 영역 도구: 영역 스위치(연결 줄)·운영자 기능·앱 잠금.
  v_area := case
    when p_tool in ('web2_day_list', 'web2_day_get') then 'diary'
    when p_tool in ('web2_calls_list', 'web2_call_get') then 'calls'
    when p_tool in ('web2_recordings_list', 'web2_recording_get') then 'recordings'
    when p_tool in ('web2_basket_search', 'web2_basket_get') then 'basket'
    when p_tool in ('web2_family_list', 'web2_family_get') then 'family'
    when p_tool in ('web2_tg_search', 'web2_tg_get') then 'telegram'
  end;
  if v_area is not null then
    if (v_area = 'calls' and not private.app_workspace_has_feature(v_ws, 'calls'))
       or (v_area = 'family' and not private.app_workspace_has_feature(v_ws, 'family'))
       or (v_area = 'telegram' and not private.app_workspace_has_feature(v_ws, 'telegram')) then
      raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
    end if;
    v_area_on := case v_area
      when 'diary' then v_c.area_diary when 'calls' then v_c.area_calls when 'recordings' then v_c.area_recordings
      when 'basket' then v_c.area_basket when 'family' then v_c.area_family when 'telegram' then v_c.area_telegram end;
    if v_area_on is not true or v_area = any (private.app_mcp_locked_areas()) then
      raise exception using errcode = 'PT403', message = 'AREA_OFF';
    end if;
  end if;
  -- 4-2. 교섭 건 도구: 운영자 기능 bargaining을 켠 작업공간만.
  if p_tool in ('web2_bargaining_cases', 'web2_bargaining_case_get') and not private.app_workspace_has_feature(v_ws, 'bargaining') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  -- 5. 상한(이 연결만 센다): 최근 1분 20번 미만, 오늘(KST) 300번 미만(통과한 호출만). 봇 연결은 1분 60번(목록 넘기기)이고 하루는 같은 300번이다 — 예약은 깰 시각이 된 사람만 돌려(app_tg_bot_alerts_wake) 하루 몫을 넘지 않는다.
  v_per_min := case when v_c.kind = 'bot' then 60 else 20 end;
  v_per_day := 300;
  if (select pg_catalog.count(*) from public.app_mcp_read_log l
       where l.workspace_id = v_ws and l.client_key = v_c.client_key and l.status = 'ok' and l.called_at > pg_catalog.now() - interval '1 minute') >= v_per_min
     or (select pg_catalog.count(*) from public.app_mcp_read_log l
       where l.workspace_id = v_ws and l.client_key = v_c.client_key and l.status = 'ok' and l.called_at >= v_day_start) >= v_per_day then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  -- 6. 기록 1행(연결 이름은 기록 표 트리거가 채움. 실패하면 읽기도 실패).
  insert into public.app_mcp_read_log(workspace_id, tool, status) values (v_ws, p_tool, 'ok');
  return v_ws;
end
$$;
revoke all on function private.app_mcp_gate(text) from public, anon, service_role;

do $$
begin
  if (select count(*) from pg_policy where polname in ('slim_full_app_insert', 'slim_full_app_update', 'slim_full_app_delete')
        and not polpermissive and polroles = array['authenticated'::regrole::oid]
        and polrelid in ('public.app_photo_tags'::regclass, 'public.app_photo_tag_items'::regclass, 'public.app_photo_alikes'::regclass, 'public.app_photo_word_skips'::regclass, 'public.app_photo_info_edits'::regclass)) <> 15
     or (select count(*) from pg_policy where polrelid = 'public.app_documents'::regclass and polname like 'slim\_full\_app\_%'
        and not polpermissive and polcmd = 'd' and polroles = array['authenticated'::regrole::oid]) <> 1
     or (select count(*) from pg_policy where polname like 'slim\_full\_app\_%') <> 16
     or exists (select 1 from pg_policy where polname like 'slim\_full\_app\_%' and polcmd in ('r', '*'))
     or (select count(*) from pg_trigger where tgrelid = 'public.app_documents'::regclass and tgname = 'app_documents_slim_update'
        and not tgisinternal and tgenabled = 'O' and tgfoid = to_regprocedure('private.app_documents_slim_update()')) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_documents_slim_update()')
        and not prosecdef and proconfig = array['search_path=""'] and proacl::text !~ '(^|[{,])(anon|authenticated|service_role)?=') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_gate(text)')
        and prosecdef and proconfig = array['search_path=""'] and prosrc ~ 'full_app' and prosrc ~ 'web2_bargaining_case_get' and prosrc ~ 'app_mcp_tgb_read_tools'
        and proacl::text !~ '(^|[{,])(anon|service_role)?=') <> 1
     or not has_function_privilege('authenticated', 'private.app_mcp_gate(text)', 'execute')
     or has_function_privilege('anon', 'private.app_mcp_gate(text)', 'execute')
     or has_function_privilege('service_role', 'private.app_mcp_gate(text)', 'execute')
     or has_function_privilege('anon', 'private.app_documents_slim_update()', 'execute')
     or has_function_privilege('authenticated', 'private.app_documents_slim_update()', 'execute') then
    raise exception 'SLIM_WRITE_GATE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227070000', 'slim_users_write_gate', array['Slim users step 6: restrictive insert/update/delete policies (full_app only) on five photo-screen tables; app_documents restrictive delete policy and an invoker update trigger that refuses file and info column changes outside full_app workspaces; private.app_mcp_gate requires full_app; reads unchanged, no grants, no data change']);
commit;
