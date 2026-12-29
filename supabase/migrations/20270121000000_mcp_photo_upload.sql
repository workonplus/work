begin;
-- PC에서 도는 봇이 식사·식물 사진 파일을 그대로 보내는 길(설계 docs/design/mcp-claude-write.md 17절).
-- 무엇: 쓰기 묶음에 도구 이름 하나(web2_photo_upload)와, 사진을 저장 전까지 잠깐 두는 닫힌 표 하나.
--   ① private.app_mcp_w_photo_upload(DEFINER, 있는 입구 public.app_mcp_write로 불림): 문지기를 지난 뒤 올리기 표를 준다(5분·한 번·이 연결·이 사람·이 용도). 표 원문은 답에만, 저장은 해시만.
--      같은 도구에 번호(ids)를 주면 그 사진들의 상태·지문·크기만 답한다(basket-files가 저장 전에 같은 열쇠로 확인).
--   ② public.app_mcp_photo_claim → app_mcp_photo_store(service_role만): 표를 쓴 것으로 만들고 → 확인한 그림을 넣는다. 둘 다 연결 켜짐·끊김·쓰기 스위치·주인·기능을 다시 본다.
--   ③ public.app_mcp_photo_take(service_role만): 확인을 마친 식사·식물 기록 행에만 사진을 내준다.
--   ④ public.app_mcp_life_commit_uploads(service_role만): 있는 저장 함수 app_mcp_life_commit을 그대로 부르고, 같은 트랜잭션에서 사진을 '쓴 것'으로 만들고 내용을 지운다.
--   도우미 둘: private.app_mcp_photo_conn(연결이 지금도 쓸 수 있나), private.app_mcp_photo_purge(1시간 지난 줄 지우기, 예약 10분마다).
-- 지키는 것: 문지기·식사와 식물 확인 함수·저장 함수·되돌리기는 한 글자도 안 바꿈. 하루 30개·1 GB와 1분 10번 그대로, 봇·사진 연결은 못 씀.
-- 안 하는 것: 있는 표·정책·RLS·표 권한 변경, anon·PUBLIC 권한, 주소로 파일을 받아 오는 길, rtw_* 없음.
-- 호출 기록: 표를 준 줄의 chars_before = 준 표 수, chars_after = 받은 사진 수(글자 수 칸을 이 도구에서는 이렇게 쓴다).
-- 차례: 20270115000000·20270117000000 뒤. DB만 먼저 들어가도 지금 앱·연결은 그대로 돈다.
-- 짝: docs/20270121000000_mcp_photo_upload.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((not exists (select 1 from supabase_migrations.schema_migrations where version = '20270121000000'))
     and ((select count(*) from supabase_migrations.schema_migrations where (version = '20270115000000' and name = 'mcp_life_add') or (version = '20270117000000' and name = 'mcp_report_add')) = 2)
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '2ae4b4e22afa26e563224a5a9dac72aa') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '142473db7059683f9204a3aa3ef2de77') = 1))
     and ((select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_mcp_w_life_add(text,jsonb)'), to_regprocedure('public.app_mcp_life_commit(uuid,uuid,jsonb,jsonb)')) and md5(p.prosrc) in ('c1e6bd3dcf3592d45830348fe0bf8bb3', '33ee2d68f297b1be7736405e261efbb6')) = 2)
     and ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 118 and pg_get_constraintdef(c.oid) like '%''web2_report_add''%') = 1)
     and ((select count(*) from unnest(array['private.app_mcp_write_gate(text)', 'private.app_mcp_write_check(boolean)', 'private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)', 'private.app_workspace_has_feature(uuid,text)', 'private.app_mcp_w_keys(jsonb,text[])', 'private.app_tgb_int(jsonb,text,bigint,bigint,bigint)']) h where to_regprocedure(h) is not null) = 6)
     and ((to_regclass('public.app_mcp_photo_uploads') is null and not exists (select 1 from unnest(array['private.app_mcp_w_photo_upload(jsonb)', 'private.app_mcp_photo_conn(uuid,uuid,text,timestamptz)', 'public.app_mcp_photo_claim(text)', 'public.app_mcp_photo_store(text,text,timestamptz)', 'public.app_mcp_photo_take(uuid,uuid,uuid[])', 'public.app_mcp_life_commit_uploads(uuid,uuid,jsonb,jsonb,uuid[])', 'private.app_mcp_photo_purge()']) h where to_regprocedure(h) is not null)))
     and ((to_regprocedure('cron.schedule(text,text,text)') is not null and to_regclass('cron.job') is not null and not exists (select 1 from cron.job where jobname = 'web2_mcp_photo_purge')))) then
    raise exception 'MCP_PHOTO_UPLOAD_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 사진을 저장 전까지 잠깐 두는 표. API 역할은 아무것도 못 한다(정책 없음·권한 없음) — 아래 함수로만.
create table public.app_mcp_photo_uploads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  user_id uuid not null,
  client_key text not null,
  tool text not null,
  log_id uuid not null,
  ticket_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  claimed_at timestamptz,
  stored_at timestamptz,
  data bytea,
  size_bytes integer,
  sum text,
  taken_at timestamptz,
  used_at timestamptz,
  constraint app_mcp_photo_uploads_ticket_unique unique (ticket_hash),
  constraint app_mcp_photo_uploads_tool_check check (tool in ('web2_meal_add', 'web2_plant_record_add')),
  constraint app_mcp_photo_uploads_hash_check check (ticket_hash ~ '^[0-9a-f]{64}$'),
  constraint app_mcp_photo_uploads_size_check check (size_bytes is null or size_bytes between 1 and 8388608),
  constraint app_mcp_photo_uploads_state_check check ((stored_at is null or claimed_at is not null) and (stored_at is null) = (sum is null) and (stored_at is null) = (size_bytes is null)
    and (data is not null) = (stored_at is not null and used_at is null))
);
create index app_mcp_photo_uploads_scope_idx on public.app_mcp_photo_uploads(workspace_id, created_at);
create index app_mcp_photo_uploads_created_idx on public.app_mcp_photo_uploads(created_at);
alter table public.app_mcp_photo_uploads enable row level security;
revoke all on table public.app_mcp_photo_uploads from public, anon, authenticated, service_role;

-- 이 연결이 지금도 쓸 수 있나(서버 키 호출에는 로그인이 없으므로 표를 직접 본다 — app_mcp_life_commit과 같은 검사). p_at보다 뒤에 끊었으면 DISCONNECTED.
create function private.app_mcp_photo_conn(p_ws uuid, p_user uuid, p_key text, p_at timestamptz)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when not exists (select 1 from public.app_workspace_members m where m.workspace_id = p_ws and m.user_id = p_user and m.role = 'owner')
      or (select pg_catalog.count(*) from public.app_operator_features f where f.workspace_id = p_ws and f.feature in ('mcp_write', 'life')) <> 2
      or not exists (select 1 from public.app_mcp_clients c where c.workspace_id = p_ws and c.client_key = p_key and c.kind = 'general') then 'NOT_ALLOWED'
    when not exists (select 1 from public.app_mcp_clients c where c.workspace_id = p_ws and c.client_key = p_key and c.enabled
                        and (c.revoked_before is null or c.revoked_before < p_at)) then 'DISCONNECTED'
    when not exists (select 1 from public.app_mcp_clients c where c.workspace_id = p_ws and c.client_key = p_key and c.write_on) then 'WRITE_OFF'
    else 'ok' end
$$;
revoke all on function private.app_mcp_photo_conn(uuid, uuid, text, timestamptz) from public, anon, authenticated, service_role;

-- 표 주기({use, count}) 또는 올린 사진 상태 보기({use, ids}). 맨 먼저 문지기를 지나고, 작업공간·사람·연결은 모두 열쇠에서 정한다.
create function private.app_mcp_w_photo_upload(p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_key text;
  v_uid uuid := (select auth.uid());
  v_tool text := case p_args ->> 'use' when 'meal' then 'web2_meal_add' when 'plant' then 'web2_plant_record_add' end;
  v_kind text := case p_args ->> 'use' when 'meal' then 'habit' when 'plant' then 'plant_record' end;
  v_count integer;
  v_ids uuid[];
  v_out jsonb := '[]'::jsonb;
  v_log uuid;
  v_id uuid;
  v_ticket text;
  v_until timestamptz := pg_catalog.now() + interval '5 minutes';
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  v_ws := private.app_mcp_write_gate('web2_photo_upload');
  if not private.app_workspace_has_feature(v_ws, 'life') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_key := private.app_mcp_write_check(false) ->> 'client_key';
  perform private.app_mcp_w_keys(p_args, array['use', 'count', 'ids']);
  if v_tool is null or v_key is null or (p_args ? 'count' and p_args ? 'ids') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;

  if p_args ? 'ids' then
    if pg_catalog.jsonb_typeof(p_args -> 'ids') <> 'array' or pg_catalog.jsonb_array_length(p_args -> 'ids') not between 1 and 4
       or exists (select 1 from pg_catalog.jsonb_array_elements(p_args -> 'ids') as x(v)
                   where pg_catalog.jsonb_typeof(x.v) <> 'string' or x.v #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    -- 남의 것·다른 연결 것·다른 용도·시간 지난 것·없는 것은 모두 똑같이 gone.
    select pg_catalog.jsonb_agg(case
             when u.id is null or (u.stored_at is null and (u.claimed_at is not null or u.expires_at <= pg_catalog.now())) then pg_catalog.jsonb_build_object('id', x.id, 'state', 'gone')
             when u.stored_at is null then pg_catalog.jsonb_build_object('id', x.id, 'state', 'waiting')
             else pg_catalog.jsonb_build_object('id', x.id, 'state', case when u.used_at is null then 'ready' else 'used' end, 'sum', u.sum, 'size_bytes', u.size_bytes,
                    'taken_at', pg_catalog.to_char(u.taken_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) end order by x.ord)
      into v_out
      from pg_catalog.jsonb_array_elements_text(p_args -> 'ids') with ordinality as x(id, ord)
      left join public.app_mcp_photo_uploads u on u.id = x.id::uuid and u.workspace_id = v_ws and u.user_id = v_uid and u.client_key = v_key and u.tool = v_tool
            and u.created_at > pg_catalog.now() - interval '1 hour' and private.app_mcp_photo_conn(v_ws, v_uid, v_key, u.created_at) = 'ok';
    perform private.app_mcp_write_note(v_ws, 'web2_photo_upload', v_kind, null, null, 'read', null, null, null, null);
    return pg_catalog.jsonb_build_object('photos', v_out);
  end if;

  v_count := private.app_tgb_int(p_args, 'count', 1, 4, 1);
  -- 한 연결이 한 시간에 받는 표는 40개까지. 하루 파일 상한(30개·1 GB)에 이미 닿았으면 표도 주지 않는다. 문지기가 연결 줄을 잠가 함께 와도 차례로 센다.
  if (select pg_catalog.count(*) from public.app_mcp_photo_uploads u
       where u.workspace_id = v_ws and u.client_key = v_key and u.created_at > pg_catalog.now() - interval '1 hour') + v_count > 40
     or (select coalesce(pg_catalog.sum(pg_catalog.jsonb_array_length(l.files)), 0) + v_count > 30 or coalesce(pg_catalog.sum(l.file_bytes), 0) >= 1073741824
           from public.app_mcp_write_log l where l.workspace_id = v_ws and l.action = 'attach' and l.called_at >= v_day_start and l.files is not null) then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  v_log := private.app_mcp_write_note(v_ws, 'web2_photo_upload', v_kind, null, null, 'read', null, v_count, 0, null);
  for i in 1..v_count loop
    -- 추측할 수 없는 값(난수 244비트). 원문은 이 답에만 있고 표에는 해시만 남는다.
    v_ticket := pg_catalog.replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', '');
    insert into public.app_mcp_photo_uploads (workspace_id, user_id, client_key, tool, log_id, ticket_hash, expires_at)
    values (v_ws, v_uid, v_key, v_tool, v_log, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_ticket, 'UTF8')), 'hex'), v_until)
    returning id into v_id;
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('photo_id', v_id, 'ticket', v_ticket));
  end loop;
  return pg_catalog.jsonb_build_object('use', p_args -> 'use', 'expires_at', v_until, 'tickets', v_out);
end
$$;
revoke all on function private.app_mcp_w_photo_upload(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_photo_upload(jsonb) to authenticated;

-- 표 쓰기(파일을 받기 전): 한 표는 한 번만. 받다가 끊기거나 그림이 아니어도 그 표는 끝이다(새 표를 받는다).
create function public.app_mcp_photo_claim(p_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_u public.app_mcp_photo_uploads%rowtype;
  v_state text;
begin
  select u.* into v_u from public.app_mcp_photo_uploads u where u.ticket_hash = p_hash for update;
  if v_u.id is null then
    raise exception using errcode = 'P0002', message = 'TICKET_BAD';
  end if;
  if v_u.claimed_at is not null then
    raise exception using errcode = 'P0002', message = 'TICKET_USED';
  end if;
  if v_u.expires_at <= pg_catalog.now() then
    raise exception using errcode = 'P0002', message = 'TICKET_EXPIRED';
  end if;
  v_state := private.app_mcp_photo_conn(v_u.workspace_id, v_u.user_id, v_u.client_key, v_u.created_at);
  if v_state <> 'ok' then
    raise exception using errcode = 'PT403', message = v_state;
  end if;
  update public.app_mcp_photo_uploads u set claimed_at = pg_catalog.now() where u.id = v_u.id;
  return pg_catalog.jsonb_build_object('photo_id', v_u.id);
end
$$;
revoke all on function public.app_mcp_photo_claim(text) from public, anon, authenticated;
grant execute on function public.app_mcp_photo_claim(text) to service_role;

-- 확인한 그림 넣기(basket-files가 JPEG·크기를 본 뒤). 방금(5분 안) 쓴 표에 한 번만. 스위치·상한을 다시 본다.
create function public.app_mcp_photo_store(p_hash text, p_data text, p_taken timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_u public.app_mcp_photo_uploads%rowtype;
  v_state text;
  v_data bytea;
  v_size integer;
  v_files bigint;
  v_bytes bigint;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if p_data is null or pg_catalog.length(p_data) > 11184812 then
    raise exception using errcode = '22023', message = 'TOO_LARGE';
  end if;
  v_data := pg_catalog.decode(p_data, 'base64');
  v_size := pg_catalog.octet_length(v_data);
  if v_size > 8388608 then
    raise exception using errcode = '22023', message = 'TOO_LARGE';
  end if;
  if v_size < 4 or pg_catalog.encode(pg_catalog.substring(v_data, 1, 3), 'hex') <> 'ffd8ff' then
    raise exception using errcode = '22023', message = 'BAD_IMAGE';
  end if;
  select u.* into v_u from public.app_mcp_photo_uploads u where u.ticket_hash = p_hash for update;
  if v_u.id is null then
    raise exception using errcode = 'P0002', message = 'TICKET_BAD';
  end if;
  if v_u.claimed_at is null or v_u.stored_at is not null then
    raise exception using errcode = 'P0002', message = 'TICKET_USED';
  end if;
  if v_u.claimed_at < pg_catalog.now() - interval '5 minutes' then
    raise exception using errcode = 'P0002', message = 'TICKET_EXPIRED';
  end if;
  v_state := private.app_mcp_photo_conn(v_u.workspace_id, v_u.user_id, v_u.client_key, v_u.created_at);
  if v_state <> 'ok' then
    raise exception using errcode = 'PT403', message = v_state;
  end if;
  -- 하루 상한(30개·1 GB)과, 저장 전에 한꺼번에 둘 수 있는 몫(작업공간마다 64 MB). 함께 와도 차례로 센다.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_mcp_photo_store:' || v_u.workspace_id::text, 0));
  select coalesce(pg_catalog.sum(pg_catalog.jsonb_array_length(l.files)), 0), coalesce(pg_catalog.sum(l.file_bytes), 0) into v_files, v_bytes
    from public.app_mcp_write_log l where l.workspace_id = v_u.workspace_id and l.action = 'attach' and l.called_at >= v_day_start and l.files is not null;
  if v_files >= 30 or v_bytes + v_size > 1073741824
     or (select coalesce(pg_catalog.sum(u.size_bytes), 0) from public.app_mcp_photo_uploads u where u.workspace_id = v_u.workspace_id and u.data is not null) + v_size > 67108864 then
    raise exception using errcode = 'PT429', message = 'RATE_LIMITED';
  end if;
  update public.app_mcp_photo_uploads u
     set stored_at = pg_catalog.now(), data = v_data, size_bytes = v_size, sum = pg_catalog.encode(pg_catalog.sha256(v_data), 'hex'), taken_at = p_taken
   where u.id = v_u.id;
  update public.app_mcp_write_log l set chars_after = coalesce(l.chars_after, 0) + 1 where l.id = v_u.log_id;
  return pg_catalog.jsonb_build_object('photo_id', v_u.id, 'size_bytes', v_size);
end
$$;
revoke all on function public.app_mcp_photo_store(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.app_mcp_photo_store(text, text, timestamptz) to service_role;

-- 사진 내주기: 문지기를 지나 남은 기록 행(10분 안·아직 안 채움)의 작업공간·연결·도구와 같은 사람의 안 쓴 사진만. 하나라도 어긋나면 아무것도 안 준다.
create function public.app_mcp_photo_take(p_log_id uuid, p_user_id uuid, p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_log public.app_mcp_write_log%rowtype;
  v_state text;
  v_out jsonb;
begin
  select l.* into v_log from public.app_mcp_write_log l where l.id = p_log_id;
  if v_log.id is null or v_log.action <> 'attach' or v_log.tool not in ('web2_meal_add', 'web2_plant_record_add')
     or v_log.files is not null or v_log.target_id is not null or v_log.called_at < pg_catalog.now() - interval '10 minutes' then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  v_state := private.app_mcp_photo_conn(v_log.workspace_id, p_user_id, v_log.client_key, v_log.called_at);
  if v_state <> 'ok' then
    raise exception using errcode = 'PT403', message = v_state;
  end if;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', u.id, 'data', pg_catalog.replace(pg_catalog.encode(u.data, 'base64'), E'\n', '')) order by x.ord)
    into v_out
    from pg_catalog.unnest(p_ids) with ordinality as x(id, ord)
    join public.app_mcp_photo_uploads u on u.id = x.id
   where u.workspace_id = v_log.workspace_id and u.user_id = p_user_id and u.client_key = v_log.client_key and u.tool = v_log.tool
     and u.data is not null and u.used_at is null and u.created_at > pg_catalog.now() - interval '1 hour'
     and private.app_mcp_photo_conn(u.workspace_id, u.user_id, u.client_key, u.created_at) = 'ok';
  if v_out is null or pg_catalog.jsonb_array_length(v_out) <> pg_catalog.cardinality(p_ids) then
    raise exception using errcode = 'P0002', message = 'PHOTO_GONE';
  end if;
  return v_out;
end
$$;
revoke all on function public.app_mcp_photo_take(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.app_mcp_photo_take(uuid, uuid, uuid[]) to service_role;

-- 저장: 있는 저장 함수를 그대로 부른 뒤, 같은 트랜잭션에서 사진을 쓴 것으로 만들고 내용을 지운다. 사진 하나라도 이미 쓴 것이면 기록까지 통째로 취소된다.
create function public.app_mcp_life_commit_uploads(p_log_id uuid, p_user_id uuid, p_files jsonb, p_data jsonb, p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_n integer;
begin
  if coalesce(pg_catalog.cardinality(p_ids), 0) not between 1 and 4 or pg_catalog.jsonb_typeof(p_files) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_files) <> pg_catalog.cardinality(p_ids) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_row := public.app_mcp_life_commit(p_log_id, p_user_id, p_files, p_data);
  -- 같은 요청이 먼저 저장돼 있었다: 사진은 그때 이미 쓴 것이 됐다.
  if (v_row ->> 'again')::boolean then
    return v_row;
  end if;
  update public.app_mcp_photo_uploads u set used_at = pg_catalog.now(), data = null
   where u.id = any (p_ids) and u.user_id = p_user_id and u.data is not null and u.used_at is null and u.created_at > pg_catalog.now() - interval '1 hour'
     and exists (select 1 from public.app_mcp_write_log l where l.id = p_log_id and l.workspace_id = u.workspace_id and l.client_key = u.client_key and l.tool = u.tool)
     and u.size_bytes = (p_files -> (pg_catalog.array_position(p_ids, u.id) - 1) ->> 'size_bytes')::integer;
  get diagnostics v_n = row_count;
  if v_n <> pg_catalog.cardinality(p_ids) then
    raise exception using errcode = 'P0002', message = 'PHOTO_GONE';
  end if;
  return v_row;
end
$$;
revoke all on function public.app_mcp_life_commit_uploads(uuid, uuid, jsonb, jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.app_mcp_life_commit_uploads(uuid, uuid, jsonb, jsonb, uuid[]) to service_role;

-- 치우기: 표를 준 지 1시간이 지난 줄은 썼든 안 썼든 지운다(안 쓴 사진 내용도 함께).
create function private.app_mcp_photo_purge()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.app_mcp_photo_uploads u where u.created_at <= pg_catalog.now() - interval '1 hour';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke all on function private.app_mcp_photo_purge() from public, anon, authenticated, service_role;

select cron.schedule('web2_mcp_photo_purge', '*/10 * * * *', $cmd$select private.app_mcp_photo_purge()$cmd$);

-- 도구 이름(59 → 60)·갈래: 앞 판(20270117000000의 목록, 20270115000000의 두 함수) 그대로에 하나씩만 더한다.
alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get', 'web2_note_create', 'web2_note_edit', 'web2_update_create', 'web2_update_edit', 'web2_trash',
    'web2_work_line_add', 'web2_org_record_add', 'web2_org_record_edit', 'web2_business_record_add', 'web2_business_record_edit', 'web2_attach_file',
    'web2_attach_drive_file', 'web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set', 'web2_tg_recipients_find',
    'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve', 'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare',
    'web2_tg_send_confirm', 'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file', 'web2_meal_add', 'web2_plant_record_add', 'web2_report_add', 'web2_photo_upload', 'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
    'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find', 'tgb_library_file', 'tgb_note_folders',
    'tgb_notes_list', 'tgb_note_open', 'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
    'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close', 'tgb_library_file_add', 'tgb_reading_add',
    'tgb_habit_set', 'tgb_plant_add', 'tgb_plant_record_add', 'tgb_report_add'));

create or replace function private.app_mcp_write_ext_tools()
returns text[]
language sql
immutable
security invoker
set search_path = ''
as $$
  select array['web2_ledger_add', 'web2_ledger_supersede', 'web2_call_edit', 'web2_family_line_set',
               'web2_tg_recipients_find', 'web2_tg_send', 'web2_tg_sends_list', 'web2_tg_contacts_resolve',
               'web2_tg_contact_save', 'web2_tg_contact_trash', 'web2_tg_send_prepare', 'web2_tg_send_confirm',
               'web2_tg_send_cancel', 'web2_clothes_find', 'web2_cloth_care_set', 'web2_library_add_file', 'web2_library_add_drive_file',
               'web2_meal_add', 'web2_plant_record_add', 'web2_photo_upload',
               'tgb_names_find', 'tgb_recent_targets', 'tgb_alerts_get', 'tgb_alerts_due',
               'tgb_waiting_list', 'tgb_meeting_brief', 'tgb_library_list', 'tgb_library_find',
               'tgb_library_file', 'tgb_note_folders', 'tgb_notes_list', 'tgb_note_open',
               'tgb_habits_week', 'tgb_plants_list', 'tgb_undo', 'tgb_google_gate',
               'tgb_alerts_set', 'tgb_alert_time_set', 'tgb_alert_mark', 'tgb_commitment_close',
               'tgb_library_file_add', 'tgb_reading_add', 'tgb_habit_set', 'tgb_plant_add',
               'tgb_plant_record_add', 'tgb_report_add']::text[]
$$;
revoke all on function private.app_mcp_write_ext_tools() from public, anon, service_role;
grant execute on function private.app_mcp_write_ext_tools() to authenticated;

create or replace function private.app_mcp_write_ext(p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_tool = 'web2_ledger_add' then
    return private.app_mcp_w_ledger_add(p_args);
  elsif p_tool = 'web2_ledger_supersede' then
    return private.app_mcp_w_ledger_supersede(p_args);
  elsif p_tool = 'web2_call_edit' then
    return private.app_mcp_w_call_edit(p_args);
  elsif p_tool = 'web2_family_line_set' then
    return private.app_mcp_w_family_line_set(p_args);
  elsif p_tool = 'web2_tg_recipients_find' then
    return private.app_mcp_w_tg_find(p_args);
  elsif p_tool = 'web2_tg_send' then
    return private.app_mcp_w_tg_send(p_args);
  elsif p_tool = 'web2_tg_sends_list' then
    return private.app_mcp_w_tg_sends_list(p_args);
  elsif p_tool = 'web2_tg_contacts_resolve' then
    return private.app_mcp_w_tg_contacts_resolve(p_args);
  elsif p_tool = 'web2_tg_contact_save' then
    return private.app_mcp_w_tg_contact_save(p_args);
  elsif p_tool = 'web2_tg_contact_trash' then
    return private.app_mcp_w_tg_contact_trash(p_args);
  elsif p_tool = 'web2_tg_send_prepare' then
    return private.app_mcp_w_tg_send_prepare(p_args);
  elsif p_tool = 'web2_tg_send_confirm' then
    return private.app_mcp_w_tg_send_confirm(p_args);
  elsif p_tool = 'web2_tg_send_cancel' then
    return private.app_mcp_w_tg_send_cancel(p_args);
  elsif p_tool = 'web2_clothes_find' then
    return private.app_mcp_w_clothes_find(p_args);
  elsif p_tool = 'web2_cloth_care_set' then
    return private.app_mcp_w_cloth_care_set(p_args);
  elsif p_tool in ('web2_library_add_file', 'web2_library_add_drive_file') then
    return private.app_mcp_w_library_add(p_tool, p_args);
  elsif p_tool in ('web2_meal_add', 'web2_plant_record_add') then
    return private.app_mcp_w_life_add(p_tool, p_args);
  elsif p_tool = 'web2_photo_upload' then
    return private.app_mcp_w_photo_upload(p_args);
  elsif p_tool = 'tgb_names_find' then
    return private.app_mcp_w_tgb_names_find(p_args);
  elsif p_tool = 'tgb_recent_targets' then
    return private.app_mcp_w_tgb_recent_targets(p_args);
  elsif p_tool = 'tgb_alerts_get' then
    return private.app_mcp_w_tgb_alerts_get(p_args);
  elsif p_tool = 'tgb_alerts_due' then
    return private.app_mcp_w_tgb_alerts_due(p_args);
  elsif p_tool = 'tgb_waiting_list' then
    return private.app_mcp_w_tgb_waiting_list(p_args);
  elsif p_tool = 'tgb_meeting_brief' then
    return private.app_mcp_w_tgb_meeting_brief(p_args);
  elsif p_tool = 'tgb_library_list' then
    return private.app_mcp_w_tgb_library_list(p_args);
  elsif p_tool = 'tgb_library_find' then
    return private.app_mcp_w_tgb_library_find(p_args);
  elsif p_tool = 'tgb_library_file' then
    return private.app_mcp_w_tgb_library_file(p_args);
  elsif p_tool = 'tgb_note_folders' then
    return private.app_mcp_w_tgb_note_folders(p_args);
  elsif p_tool = 'tgb_notes_list' then
    return private.app_mcp_w_tgb_notes_list(p_args);
  elsif p_tool = 'tgb_note_open' then
    return private.app_mcp_w_tgb_note_open(p_args);
  elsif p_tool = 'tgb_habits_week' then
    return private.app_mcp_w_tgb_habits_week(p_args);
  elsif p_tool = 'tgb_plants_list' then
    return private.app_mcp_w_tgb_plants_list(p_args);
  elsif p_tool = 'tgb_undo' then
    return private.app_mcp_w_tgb_undo(p_args);
  elsif p_tool = 'tgb_google_gate' then
    return private.app_mcp_w_tgb_google_gate(p_args);
  elsif p_tool = 'tgb_alerts_set' then
    return private.app_mcp_w_tgb_alerts_set(p_args);
  elsif p_tool = 'tgb_alert_time_set' then
    return private.app_mcp_w_tgb_alert_time_set(p_args);
  elsif p_tool = 'tgb_alert_mark' then
    return private.app_mcp_w_tgb_alert_mark(p_args);
  elsif p_tool = 'tgb_commitment_close' then
    return private.app_mcp_w_tgb_commitment_close(p_args);
  elsif p_tool = 'tgb_library_file_add' then
    return private.app_mcp_w_tgb_library_file_add(p_args);
  elsif p_tool = 'tgb_reading_add' then
    return private.app_mcp_w_tgb_reading_add(p_args);
  elsif p_tool = 'tgb_habit_set' then
    return private.app_mcp_w_tgb_habit_set(p_args);
  elsif p_tool = 'tgb_plant_add' then
    return private.app_mcp_w_tgb_plant_add(p_args);
  elsif p_tool = 'tgb_plant_record_add' then
    return private.app_mcp_w_tgb_plant_record_add(p_args);
  elsif p_tool = 'tgb_report_add' then
    return private.app_mcp_w_tgb_report_add(p_args);
  end if;
  raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
end
$$;
revoke all on function private.app_mcp_write_ext(text, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_write_ext(text, jsonb) to authenticated;

do $$
begin
  if not ((((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext_tools()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '23961f1b247bcc05edfd76639ed3398b') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '152921af0d49064e40dde10e01c8a924') = 1))
     and (((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_photo_upload(jsonb)') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'feca2136c95546a9db7338f748c49dcf') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_photo_conn(uuid,uuid,text,timestamptz)') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '9135ae2059e2b929871173ce7d6920c3') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_photo_claim(text)') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'db418d2f85bd7fad942159d1b249f3f1') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_photo_store(text,text,timestamptz)') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '4a8220f18cc534072ecd811c49b6b0b2') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_photo_take(uuid,uuid,uuid[])') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'd27fb8f700bae01d15ff72d790bc18fc') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('public.app_mcp_life_commit_uploads(uuid,uuid,jsonb,jsonb,uuid[])') and p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '278b480fd54e854e10ce591bc46e835c') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_photo_purge()') and not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = 'd2b9e6dfbc717f595fad05e7a97c5556') = 1))
     and (((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_w_photo_upload(jsonb)']) h) and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 1 and (select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_photo_upload(jsonb)') and p.prosrc like '%private.app_mcp_write_gate(''web2_photo_upload'')%') = 1))
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['public.app_mcp_photo_claim(text)', 'public.app_mcp_photo_store(text,text,timestamptz)', 'public.app_mcp_photo_take(uuid,uuid,uuid[])', 'public.app_mcp_life_commit_uploads(uuid,uuid,jsonb,jsonb,uuid[])']) h) and p.proconfig = array['search_path=""'] and not has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 4)
     and ((select count(*) from pg_proc p where p.oid = any (select to_regprocedure(h) from unnest(array['private.app_mcp_photo_conn(uuid,uuid,text,timestamptz)', 'private.app_mcp_photo_purge()']) h) and p.proconfig = array['search_path=""'] and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and coalesce(p.proacl::text, '') !~ '(^|[{,])=') = 2)
     and (((select count(*) from pg_class c where c.oid = to_regclass('public.app_mcp_photo_uploads') and c.relrowsecurity) = 1 and not exists (select 1 from pg_policy p where p.polrelid = to_regclass('public.app_mcp_photo_uploads')) and (select count(*) from unnest(array['anon', 'authenticated', 'service_role']) r where has_table_privilege(r, to_regclass('public.app_mcp_photo_uploads'), 'select,insert,update,delete,truncate,references,trigger')) = 0 and not exists (select 1 from pg_class c, aclexplode(c.relacl) a where c.oid = to_regclass('public.app_mcp_photo_uploads') and a.grantee = 0)))
     and ((select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.conname = 'app_mcp_write_log_tool_check' and c.contype = 'c' and c.convalidated and length(regexp_replace(pg_get_constraintdef(c.oid), '[^'']', '', 'g')) = 120 and pg_get_constraintdef(c.oid) like '%''web2_photo_upload''%') = 1)
     and ((select count(*) from pg_proc p where p.oid = to_regprocedure('private.app_mcp_bot_write_tools()') and p.prosrc not like '%web2_photo%') = 1)
     and ((select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_mcp_w_life_add(text,jsonb)'), to_regprocedure('public.app_mcp_life_commit(uuid,uuid,jsonb,jsonb)')) and md5(p.prosrc) in ('c1e6bd3dcf3592d45830348fe0bf8bb3', '33ee2d68f297b1be7736405e261efbb6')) = 2)
     and ((select count(*) from cron.job where jobname = 'web2_mcp_photo_purge' and schedule = '*/10 * * * *' and active) = 1)) then
    raise exception 'MCP_PHOTO_UPLOAD_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270121000000', 'mcp_photo_upload', array['MCP photo file upload for meal and plant records: one bundle tool web2_photo_upload behind the existing write entry public.app_mcp_write. New closed table public.app_mcp_photo_uploads (RLS on, no policy, no API role privilege) holding a photo for at most one hour. private.app_mcp_w_photo_upload (definer, authenticated, gate first) issues single-use five minute upload tickets stored as hashes and bound to workspace, user, connection and purpose, or reports the state of uploaded photos. Four service_role only definer functions claim a ticket, store a checked JPEG, hand photos to a checked record attempt, and save through the unchanged public.app_mcp_life_commit while marking the photos used. Two closed helpers and cron job web2_mcp_photo_purge every ten minutes. Tool name check 59 to 60. No existing policy, RLS, table grant, gate, save or undo function change and no anon or PUBLIC privilege.']);
commit;
