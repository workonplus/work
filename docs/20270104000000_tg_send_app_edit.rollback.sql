begin;
-- 20270104000000_tg_send_app_edit의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수·칸 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 되돌리는 것: 함수 일곱을 앞 원문으로, 새 함수 넷·칸 하나·검사 하나 삭제, 기록 1행. 화면은 되돌리지 않아도 된다(editable이 없으면 [수정]을 보이지 않음).
-- 앱에서 고친 표시(app_edited_at)는 사라지지만 글·결과·엄격 등급은 남는다: 이미 고친 초안은 되돌린 뒤에도 앱의 [보내기]로만 나간다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270104000000' and name = 'tg_send_app_edit') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_w_tg_send_prepare(jsonb)') and not prosecdef and md5(prosrc) = '928b84a3cf1e44e09d93e6d679c1802c' and proconfig = array['search_path=""']) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_tg_send_prepare_files(uuid,text,jsonb,integer)') and prosecdef and md5(prosrc) = 'febc7a7b62619fcca44c164e0d29cdb2' and proconfig = array['search_path=""']) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_tg_send_files_put(uuid,jsonb)') and prosecdef and md5(prosrc) = '04d1f8e31c5273cb52bab322cc600746' and proconfig = array['search_path=""']) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_tg_send_drafts_expire(uuid)') and not prosecdef and md5(prosrc) = '455f05844107d658de4a379610d96742' and proconfig = array['search_path=""']) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_tg_send_confirm_core(uuid,uuid,text,text)') and prosecdef and md5(prosrc) = 'c42e55f2aafa9b8afcb2883abafc625e' and proconfig = array['search_path=""']) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_tg_send_drafts_open()') and not prosecdef and md5(prosrc) = '38caf70d686d41ec7ffab3311ba88e9c' and proconfig = array['search_path=""']) <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_w_tg_sends_list(jsonb)') and not prosecdef and md5(prosrc) = '78890104510860b2ee0d2166449b4a77' and proconfig = array['search_path=""']) <> 1 then
    raise exception 'TG_SEND_APP_EDIT_ROLLBACK_BLOCKED: migration record or function differs';
  end if;
end
$$;

drop function public.app_tg_send_app_edit(uuid,text,text);
drop function private.app_tg_send_edit_core(uuid,uuid,text,text);
create or replace function private.app_mcp_w_tg_send_prepare(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_text text;
  v_files integer := 0;
  v_r jsonb;
begin
  perform private.app_mcp_w_keys(p_args, array['text', 'to', 'file_count']);
  v_ws := private.app_mcp_write_gate('web2_tg_send_prepare');
  v_text := private.app_mcp_w_text(p_args, 'text', 4096, true);
  -- 첨부 개수만 받는다(1~10). 파일 이름·크기·md5는 Edge가 이 확인 뒤 사용자 드라이브에서 읽어 app_tg_send_files_put(서버 키)으로 채운다.
  if p_args ? 'file_count' then
    if pg_catalog.jsonb_typeof(p_args -> 'file_count') <> 'number' or (p_args ->> 'file_count') !~ '^([1-9]|10)$' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_files := (p_args ->> 'file_count')::integer;
  end if;
  if v_text is null and v_files = 0 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_text := coalesce(v_text, '');
  v_r := private.app_tg_send_prepare_files(v_ws, v_text, p_args -> 'to', v_files);
  perform private.app_mcp_write_note(v_ws, 'web2_tg_send_prepare', 'tg_send', (v_r ->> 'draft_id')::uuid, null, 'prepare', null,
    pg_catalog.jsonb_array_length(v_r -> 'recipients'), pg_catalog.char_length(v_text), null);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'tg_send', 'action', 'prepare') || v_r);
end
$$;
revoke all on function private.app_mcp_w_tg_send_prepare(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.app_mcp_w_tg_send_prepare(jsonb) to authenticated;

create or replace function private.app_tg_send_prepare_files(p_ws uuid, p_text text, p_to jsonb, p_files integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ready text;
  v_n integer := coalesce(pg_catalog.jsonb_array_length(p_to), 0);
  v_pick jsonb;
  v_missing text;
  v_groups integer;
  v_strict boolean;
  v_hash text;
  v_new integer;
  v_today integer;
  v_gtoday integer;
  v_job uuid;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if coalesce((select auth.jwt()) ->> 'client_id', '') = '' then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_ready := private.app_tg_send_ready(p_ws, true);
  if v_ready <> 'ok' then
    raise exception using errcode = 'PT403', message = v_ready;
  end if;
  if p_files is null or p_files not between 0 and 10
     or p_text is null or pg_catalog.char_length(p_text) not between (case when p_files > 0 then 0 else 1 end) and 4096 or pg_catalog.jsonb_typeof(p_to) is distinct from 'array' or v_n not between 1 and 20
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_to) je(e)
                 where pg_catalog.jsonb_typeof(e) <> 'object'
                    or (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(e)) <> 1
                    or not (   (e ? 'contact_id' and pg_catalog.jsonb_typeof(e -> 'contact_id') = 'string'
                                and (e ->> 'contact_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
                            or (e ? 'candidate_user_id' and pg_catalog.jsonb_typeof(e -> 'candidate_user_id') = 'string'
                                and (e ->> 'candidate_user_id') ~ '^[1-9][0-9]{0,15}$'))) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  delete from public.app_tg_send_candidates c where c.workspace_id = p_ws and c.found_at < pg_catalog.now() - interval '60 minutes';
  -- 받는 곳 풀기: 주소록 줄(지우지 않음·아이디 있음) / 후보(같은 사람이 주소록에 있으면 그 줄로).
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('o', x.o, 'ok', r.peer_id is not null, 'raw', coalesce(x.e ->> 'contact_id', x.e ->> 'candidate_user_id'),
           'kind', r.peer_kind, 'peer', r.peer_id, 'name', r.name, 'username', r.username, 'contact', r.contact_id, 'trusted', coalesce(r.trusted, false)) order by x.o)
    into v_pick
    from pg_catalog.jsonb_array_elements(p_to) with ordinality x(e, o)
    left join lateral (
      select c.peer_kind, c.peer_id, c.name, c.tg_username username, c.id contact_id, c.trusted_at <= pg_catalog.now() trusted
        from public.app_tg_contacts c
       where x.e ? 'contact_id' and c.id::text = (x.e ->> 'contact_id') and c.workspace_id = p_ws and c.deleted_at is null and c.peer_id is not null
      union all
      select 'user', d.tg_user_id, coalesce(k.name, pg_catalog.left(d.name, 128)), d.username, k.id, coalesce(k.trusted_at <= pg_catalog.now(), false)
        from (select c.* from public.app_tg_send_candidates c
               where x.e ? 'candidate_user_id' and c.workspace_id = p_ws and c.tg_user_id::text = (x.e ->> 'candidate_user_id')
                 and c.found_at > pg_catalog.now() - interval '60 minutes'
               order by c.found_at desc limit 1) d
        left join public.app_tg_contacts k on k.workspace_id = p_ws and k.peer_kind = 'user' and k.peer_id = d.tg_user_id and k.deleted_at is null
    ) r on true;
  select pg_catalog.string_agg(e ->> 'raw', ',' order by (e ->> 'o')::integer) into v_missing
    from pg_catalog.jsonb_array_elements(v_pick) je(e) where not (e ->> 'ok')::boolean;
  if v_missing is not null then
    raise exception using errcode = 'PT403', message = 'NOT_CONFIRMED', detail = v_missing;
  end if;
  if (select pg_catalog.count(distinct (e ->> 'kind') || ':' || (e ->> 'peer')) from pg_catalog.jsonb_array_elements(v_pick) je(e)) <> v_n then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select pg_catalog.count(*) filter (where e ->> 'kind' <> 'user'),
         bool_or(e ->> 'kind' <> 'user' or not (e ->> 'trusted')::boolean)
    into v_groups, v_strict
    from pg_catalog.jsonb_array_elements(v_pick) je(e);
  -- 단체방은 한 초안에 하나만, 사람과 섞지 않음(설계 4절).
  if v_groups > 0 and v_n <> 1 then
    raise exception using errcode = '22023', message = 'BAD_INPUT', detail = 'GROUP_ALONE';
  end if;
  v_strict := v_strict or v_n > 5 or private.app_tg_send_always(p_ws);
  -- 열린 초안은 하나: 옛 초안은 안 보냄(cancelled). 지난 초안은 expired.
  perform private.app_tg_send_drafts_expire(p_ws);
  update public.app_tg_send_items i set status = 'skipped', reason = 'CANCELLED'
    from public.app_tg_sends s where i.job_id = s.id and s.workspace_id = p_ws and s.status = 'draft' and i.status = 'draft';
  update public.app_tg_sends s set status = 'cancelled', stop_reason = 'CANCELLED', finished_at = pg_catalog.now()
   where s.workspace_id = p_ws and s.status = 'draft';
  -- 같은 글·같은 곳 10분 안(줄 섬·보냄)은 미리 뺀다. 모두 겹치면 초안을 만들지 않는다. 첨부가 있으면 파일 정보를 채울 때(app_tg_send_files_put) 본다.
  v_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_text, 'UTF8')), 'hex');
  select pg_catalog.jsonb_agg(e || pg_catalog.jsonb_build_object('dup', p_files = 0 and exists (
           select 1 from public.app_tg_send_items i join public.app_tg_sends s on s.id = i.job_id
            where s.workspace_id = p_ws and s.text_hash = v_hash and i.tg_user_id = (e ->> 'peer')::bigint and i.peer_kind = e ->> 'kind'
              and i.status in ('queued', 'sent') and s.created_at > pg_catalog.now() - interval '10 minutes')) order by (e ->> 'o')::integer)
    into v_pick from pg_catalog.jsonb_array_elements(v_pick) je(e);
  select pg_catalog.count(*) filter (where not (e ->> 'dup')::boolean) into v_new from pg_catalog.jsonb_array_elements(v_pick) je(e);
  if v_new = 0 then
    raise exception using errcode = 'PT409', message = 'DUPLICATE';
  end if;
  -- 하루(서울 날짜) 50통·단체방 10통을 미리 셈(확인 때 다시 셈).
  select coalesce(pg_catalog.sum(private.app_tg_send_units(s.text, s.files)), 0), pg_catalog.count(*) filter (where i.peer_kind <> 'user') into v_today, v_gtoday
    from public.app_tg_send_items i join public.app_tg_sends s on s.id = i.job_id
   where s.workspace_id = p_ws and s.created_at >= v_day_start and i.status in ('queued', 'sent', 'failed');
  if v_today + v_new > 50 then
    raise exception using errcode = 'PT429', message = 'DAILY_LIMIT';
  end if;
  if v_groups > 0 and v_gtoday + v_groups > 10 then
    raise exception using errcode = 'PT429', message = 'DAILY_LIMIT', detail = 'GROUP';
  end if;
  insert into public.app_tg_sends(workspace_id, text, text_hash, recipient_count, status, drafted_at, draft_expires_at, content_hash, confirm_level, files)
  values (p_ws, p_text, v_hash, v_n, 'draft', pg_catalog.now(), pg_catalog.now() + interval '10 minutes', pg_catalog.repeat('0', 64),
          case when v_strict then 'strict' else 'normal' end,
          coalesce((select pg_catalog.jsonb_agg('{"pending": true}'::jsonb) from pg_catalog.generate_series(1, p_files)), '[]'::jsonb))
  returning id into v_job;
  begin
    insert into public.app_tg_send_items(job_id, workspace_id, position, tg_user_id, peer_kind, contact_id, name, username, status, reason)
    select v_job, p_ws, (e ->> 'o')::integer, (e ->> 'peer')::bigint, e ->> 'kind', (e ->> 'contact')::uuid, pg_catalog.left(e ->> 'name', 128),
           case when (e ->> 'username') ~ '^[A-Za-z0-9_]{4,32}$' then e ->> 'username' end,
           case when (e ->> 'dup')::boolean then 'skipped' else 'draft' end, case when (e ->> 'dup')::boolean then 'DUPLICATE' end
      from pg_catalog.jsonb_array_elements(v_pick) je(e);
  exception when check_violation then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end;
  update public.app_tg_sends s set content_hash = private.app_tg_send_hash(v_job) where s.id = v_job;
  return (select pg_catalog.jsonb_build_object('draft_id', s.id, 'content_hash', s.content_hash, 'confirm_level', s.confirm_level,
            'expires_at', s.draft_expires_at, 'preview_text', private.app_tg_send_preview_text(s.id),
            'recipients', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('item_id', i.id, 'peer_kind', i.peer_kind, 'id_tail', pg_catalog.right(i.tg_user_id::text, 4),
                             'name', i.name, 'contact_id', i.contact_id, 'status', i.status, 'reason', i.reason) order by i.position)
                             from public.app_tg_send_items i where i.job_id = s.id))
            from public.app_tg_sends s where s.id = v_job);
end
$$;
revoke all on function private.app_tg_send_prepare_files(uuid, text, jsonb, integer) from public, anon, authenticated, service_role;
grant execute on function private.app_tg_send_prepare_files(uuid, text, jsonb, integer) to authenticated;

create or replace function public.app_tg_send_files_put(p_job uuid, p_files jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.app_tg_sends%rowtype;
  v_hash text;
  v_stale jsonb;
begin
  select s.* into v_s from public.app_tg_sends s where s.id = p_job and s.status = 'draft' and s.draft_expires_at > pg_catalog.now() for update;
  if v_s.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  -- 한 번만: 아직 확인 전인 초안에, 같은 개수로, 채워진 줄만.
  if not private.app_tg_files_pending(v_s.files) or not coalesce(private.app_tg_files_ok(p_files), false) or private.app_tg_files_pending(p_files)
     or p_files @> '[{"gone": true}]'::jsonb or pg_catalog.jsonb_array_length(p_files) <> pg_catalog.jsonb_array_length(v_s.files) then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  -- 중복 막기 해시: 글 + 파일 이름·크기·md5·보내는 모양(드라이브 id는 빼서, 대화에서 같은 파일을 다시 올려도 겹침으로 본다).
  select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_s.text || pg_catalog.chr(10) || pg_catalog.string_agg(
           pg_catalog.concat_ws('/', e ->> 'md5', e ->> 'size', e ->> 'as', e ->> 'name'), pg_catalog.chr(10) order by o), 'UTF8')), 'hex')
    into v_hash from pg_catalog.jsonb_array_elements(p_files) with ordinality x(e, o);
  update public.app_tg_send_items i set status = 'skipped', reason = 'DUPLICATE'
   where i.job_id = v_s.id and i.status = 'draft'
     and exists (select 1 from public.app_tg_send_items j join public.app_tg_sends s on s.id = j.job_id
                  where s.workspace_id = v_s.workspace_id and s.id <> v_s.id and s.text_hash = v_hash and j.tg_user_id = i.tg_user_id and j.peer_kind = i.peer_kind
                    and j.status in ('queued', 'sent') and s.created_at > pg_catalog.now() - interval '10 minutes');
  if not exists (select 1 from public.app_tg_send_items i where i.job_id = v_s.id and i.status = 'draft') then
    raise exception using errcode = 'PT409', message = 'DUPLICATE';
  end if;
  update public.app_tg_sends s set files = p_files, text_hash = v_hash where s.id = v_s.id;
  update public.app_tg_sends s set content_hash = private.app_tg_send_hash(v_s.id) where s.id = v_s.id;
  -- 남은 사본: 이 작업공간의 끝난·안 보낸 일(30일 안)에 붙었던 'temp' 사본 id를 한 번만 알려 준다(Edge가 사용자 드라이브 휴지통으로).
  select pg_catalog.jsonb_agg(distinct e ->> 'id') into v_stale
    from public.app_tg_sends s cross join lateral pg_catalog.jsonb_array_elements(s.files) je(e)
   where s.workspace_id = v_s.workspace_id and s.status not in ('draft', 'queued', 'sending') and s.created_at > pg_catalog.now() - interval '30 days'
     and e @> '{"src": "temp"}'::jsonb and not (e ? 'gone');
  update public.app_tg_sends s
     set files = (select pg_catalog.jsonb_agg(case when e @> '{"src": "temp"}'::jsonb then e || '{"gone": true}'::jsonb else e end order by o)
                    from pg_catalog.jsonb_array_elements(s.files) with ordinality x(e, o))
   where s.workspace_id = v_s.workspace_id and s.status not in ('draft', 'queued', 'sending') and s.created_at > pg_catalog.now() - interval '30 days'
     and exists (select 1 from pg_catalog.jsonb_array_elements(s.files) je(e) where e @> '{"src": "temp"}'::jsonb and not (e ? 'gone'));
  return (select pg_catalog.jsonb_build_object('ok', true, 'content_hash', s.content_hash, 'preview_text', private.app_tg_send_preview_text(s.id),
            'recipients', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('item_id', i.id, 'id_tail', pg_catalog.right(i.tg_user_id::text, 4),
                             'name', i.name, 'contact_id', i.contact_id, 'status', i.status, 'reason', i.reason) order by i.position)
                             from public.app_tg_send_items i where i.job_id = s.id),
            'stale', coalesce(v_stale, '[]'::jsonb))
            from public.app_tg_sends s where s.id = v_s.id);
end
$$;
revoke all on function public.app_tg_send_files_put(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_tg_send_files_put(uuid, jsonb) to service_role;

create or replace function private.app_tg_send_drafts_expire(p_ws uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_n integer;
begin
  update public.app_tg_send_items i set status = 'skipped', reason = 'EXPIRED'
    from public.app_tg_sends s
   where i.job_id = s.id and s.workspace_id = p_ws and s.status = 'draft' and s.draft_expires_at <= pg_catalog.now() and i.status = 'draft';
  update public.app_tg_sends s set status = 'expired', stop_reason = 'EXPIRED', finished_at = pg_catalog.now()
   where s.workspace_id = p_ws and s.status = 'draft' and s.draft_expires_at <= pg_catalog.now();
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke all on function private.app_tg_send_drafts_expire(uuid) from public, anon, authenticated, service_role;
grant execute on function private.app_tg_send_drafts_expire(uuid) to authenticated;

create or replace function private.app_tg_send_confirm_core(p_ws uuid, p_job uuid, p_hash text, p_via text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delegated boolean := coalesce((select auth.jwt()) ->> 'client_id', '') <> '';
  v_s public.app_tg_sends%rowtype;
  v_ready text;
  v_new integer;
  v_today integer;
  v_gtoday integer;
  v_groups integer;
  v_units integer;
  v_day_start timestamptz := ((pg_catalog.now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if (select auth.uid()) is null or p_via is null or (p_via = 'chat') <> v_delegated or p_via not in ('chat', 'app') then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_ready := private.app_tg_send_ready(p_ws, true);
  if v_ready <> 'ok' then
    raise exception using errcode = 'PT403', message = v_ready;
  end if;
  if p_job is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  select s.* into v_s from public.app_tg_sends s where s.id = p_job and s.workspace_id = p_ws for update;
  if v_s.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if v_s.status <> 'draft' then
    raise exception using errcode = 'PT409', message = case when v_s.status = 'expired' and v_s.drafted_at is not null then 'DRAFT_EXPIRED'
                                                             when v_s.status = 'cancelled' then 'DRAFT_CANCELLED' else 'DRAFT_USED' end;
  end if;
  if v_s.draft_expires_at <= pg_catalog.now() then
    perform private.app_tg_send_drafts_expire(p_ws);
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'DRAFT_EXPIRED');
  end if;
  if p_hash <> v_s.content_hash or private.app_tg_send_hash(v_s.id) <> v_s.content_hash then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;
  -- 첨부 정보가 아직 안 채워진 초안은 확인할 수 없다(미리 보기에 파일이 안 보인 초안).
  if private.app_tg_files_pending(v_s.files) then
    raise exception using errcode = '22023', message = 'BAD_INPUT', detail = 'FILES_PENDING';
  end if;
  if p_via = 'chat' and (v_s.confirm_level <> 'normal' or private.app_tg_send_always(p_ws)) then
    raise exception using errcode = 'PT403', message = 'NEEDS_APP_CONFIRM';
  end if;
  -- 오래된 일 정리(1단계 줄 세우기와 같은 규칙) 뒤 보내는 중 하나.
  update public.app_tg_send_items i
     set status = 'skipped', reason = case s.status when 'queued' then 'EXPIRED' else 'INTERRUPTED' end
    from public.app_tg_sends s
   where i.job_id = s.id and s.workspace_id = p_ws and i.status = 'queued'
     and ((s.status = 'queued' and s.created_at < pg_catalog.now() - interval '2 minutes')
       or (s.status = 'sending' and s.claimed_at < pg_catalog.now() - interval '10 minutes'));
  update public.app_tg_sends s
     set status = case s.status when 'queued' then 'expired' else 'stopped' end,
         stop_reason = case s.status when 'queued' then 'EXPIRED' else 'INTERRUPTED' end,
         finished_at = pg_catalog.now()
   where s.workspace_id = p_ws
     and ((s.status = 'queued' and s.created_at < pg_catalog.now() - interval '2 minutes')
       or (s.status = 'sending' and s.claimed_at < pg_catalog.now() - interval '10 minutes'));
  if exists (select 1 from public.app_tg_sends s where s.workspace_id = p_ws and s.status in ('queued', 'sending')) then
    raise exception using errcode = 'PT409', message = 'BUSY';
  end if;
  -- 초안 뒤에 같은 글이 나간 곳은 뺀다.
  update public.app_tg_send_items i set status = 'skipped', reason = 'DUPLICATE'
   where i.job_id = v_s.id and i.status = 'draft'
     and exists (select 1 from public.app_tg_send_items j join public.app_tg_sends s on s.id = j.job_id
                  where s.workspace_id = p_ws and s.id <> v_s.id and s.text_hash = v_s.text_hash and j.tg_user_id = i.tg_user_id and j.peer_kind = i.peer_kind
                    and j.status in ('queued', 'sent') and s.created_at > pg_catalog.now() - interval '10 minutes');
  select pg_catalog.count(*), pg_catalog.count(*) filter (where i.peer_kind <> 'user') into v_new, v_groups
    from public.app_tg_send_items i where i.job_id = v_s.id and i.status = 'draft';
  if v_new = 0 then
    raise exception using errcode = 'PT409', message = 'DUPLICATE';
  end if;
  v_units := private.app_tg_send_units(v_s.text, v_s.files);
  select coalesce(pg_catalog.sum(private.app_tg_send_units(s.text, s.files)), 0), pg_catalog.count(*) filter (where i.peer_kind <> 'user') into v_today, v_gtoday
    from public.app_tg_send_items i join public.app_tg_sends s on s.id = i.job_id
   where s.workspace_id = p_ws and s.created_at >= v_day_start and i.status in ('queued', 'sent', 'failed');
  if v_today + v_new * v_units > 50 then
    raise exception using errcode = 'PT429', message = 'DAILY_LIMIT';
  end if;
  if v_groups > 0 and v_gtoday + v_groups > 10 then
    raise exception using errcode = 'PT429', message = 'DAILY_LIMIT', detail = 'GROUP';
  end if;
  -- 줄 세움: created_at은 '줄 선 시각'(1단계 잡기 2분 규칙이 그대로 돈다), 초안 시각은 drafted_at.
  update public.app_tg_send_items i set status = 'queued' where i.job_id = v_s.id and i.status = 'draft';
  update public.app_tg_sends s
     set status = 'queued', created_at = pg_catalog.now(), confirmed_at = pg_catalog.now(), confirm_via = p_via
   where s.id = v_s.id;
  update public.app_tg_contacts c set send_count = c.send_count + 1, last_sent_at = pg_catalog.now()
   where c.workspace_id = p_ws and c.id in (select i.contact_id from public.app_tg_send_items i where i.job_id = v_s.id and i.status = 'queued' and i.contact_id is not null);
  return pg_catalog.jsonb_build_object('ok', true, 'job_id', v_s.id, 'confirm_via', p_via,
    'recipients', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('item_id', i.id, 'peer_kind', i.peer_kind, 'name', i.name, 'username', i.username,
                     'status', case i.status when 'queued' then 'sending' else i.status end, 'reason', i.reason) order by i.position)
                     from public.app_tg_send_items i where i.job_id = v_s.id));
end
$$;
revoke all on function private.app_tg_send_confirm_core(uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function private.app_tg_send_confirm_core(uuid, uuid, text, text) to authenticated;

create or replace function public.app_tg_send_drafts_open()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt()) ->> 'client_id', '') <> '' then
    return pg_catalog.jsonb_build_object('allowed', false);
  end if;
  v_ws := private.app_tg_send_my_ws();
  if v_ws is null then
    return pg_catalog.jsonb_build_object('allowed', false);
  end if;
  return pg_catalog.jsonb_build_object('allowed', true, 'always_app', private.app_tg_send_always(v_ws),
    'drafts', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('draft_id', s.id, 'content_hash', s.content_hash, 'confirm_level', s.confirm_level,
                 'drafted_at', s.drafted_at, 'expires_at', s.draft_expires_at, 'text', s.text, 'preview', s.preview,
                 'preview_text', private.app_tg_send_preview_text(s.id),
                 'recipients', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('item_id', i.id, 'peer_kind', i.peer_kind, 'name', i.name,
                                  'contact_id', i.contact_id, 'id_tail', pg_catalog.right(i.tg_user_id::text, 4), 'status', i.status, 'reason', i.reason) order by i.position)
                                  from public.app_tg_send_items i where i.job_id = s.id)) order by s.drafted_at desc)
                 from public.app_tg_sends s
                where s.workspace_id = v_ws and s.status = 'draft' and s.draft_expires_at > pg_catalog.now()), '[]'::jsonb));
end
$$;
revoke all on function public.app_tg_send_drafts_open() from public, anon, authenticated, service_role;
grant execute on function public.app_tg_send_drafts_open() to authenticated;

create or replace function private.app_mcp_w_tg_sends_list(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_ready text;
  v_job uuid;
  v_q text;
  v_from date;
  v_to date;
  v_page integer := 1;
  v_rows jsonb;
  v_more boolean;
begin
  perform private.app_mcp_w_keys(p_args, array['job_id', 'query', 'from', 'to', 'page']);
  v_ws := private.app_mcp_write_gate('web2_tg_sends_list');
  v_ready := private.app_tg_send_ready(v_ws, false);
  if v_ready <> 'ok' then
    raise exception using errcode = 'PT403', message = v_ready;
  end if;
  if p_args ? 'job_id' then
    v_job := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'job_id', 36, false));
    if v_job is null or p_args ?| array['query', 'from', 'to', 'page'] then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
  end if;
  v_q := private.app_mcp_w_text(p_args, 'query', 64, false);
  v_from := private.app_tg_w_date(p_args, 'from');
  v_to := private.app_tg_w_date(p_args, 'to');
  if p_args ? 'page' then
    if pg_catalog.jsonb_typeof(p_args -> 'page') <> 'number' or (p_args ->> 'page') !~ '^[1-9][0-9]?$' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_page := (p_args ->> 'page')::integer;
  end if;
  if v_from is not null and v_to is not null and v_from > v_to then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  with picked as (
    select s.* from public.app_tg_sends s
     where s.workspace_id = v_ws
       and (v_job is null or s.id = v_job)
       and (v_q is null or pg_catalog.strpos(pg_catalog.lower(s.text), pg_catalog.lower(v_q)) > 0)
       and (v_from is null or (s.created_at at time zone 'Asia/Seoul')::date >= v_from)
       and (v_to is null or (s.created_at at time zone 'Asia/Seoul')::date <= v_to)
     order by s.created_at desc, s.id
     limit 21 offset (v_page - 1) * 20)
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'job_id', p.id, 'created_at', p.created_at, 'status', p.status, 'stop_reason', p.stop_reason,
           'text', case when v_job is null then pg_catalog.left(p.text, 300) else p.text end, 'text_chars', pg_catalog.char_length(p.text),
           'files', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('name', e ->> 'name', 'size', e -> 'size', 'as', e ->> 'as') order by o), '[]'::jsonb)
                       from pg_catalog.jsonb_array_elements(p.files) with ordinality x(e, o) where not (e ? 'pending')),
           'recipients', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('user_id', i.tg_user_id::text, 'name', i.name, 'username', i.username,
                            'status', i.status, 'reason', i.reason, 'detail', i.reason_detail, 'sent_at', i.sent_at) order by i.position)
                            from public.app_tg_send_items i where i.job_id = p.id and i.workspace_id = v_ws))
           order by p.created_at desc, p.id) filter (where p.rn <= 20), '[]'::jsonb),
         pg_catalog.count(*) > 20
    into v_rows, v_more
    from (select picked.*, pg_catalog.row_number() over (order by picked.created_at desc, picked.id) rn from picked) p;
  if v_job is not null and pg_catalog.jsonb_array_length(v_rows) = 0 then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  perform private.app_mcp_write_note(v_ws, 'web2_tg_sends_list', 'tg_send', v_job, null, 'read', null, null, null, null);
  return pg_catalog.jsonb_build_object('untrusted_text', true, 'records', v_rows, 'page', v_page, 'has_more', v_more);
end
$$;
revoke all on function private.app_mcp_w_tg_sends_list(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.app_mcp_w_tg_sends_list(jsonb) to authenticated;

drop function private.app_tg_send_text_hash(text,jsonb);
drop function private.app_tg_send_text_in(jsonb,integer);
alter table public.app_tg_sends drop constraint app_tg_sends_app_edited_check;
alter table public.app_tg_sends drop column app_edited_at;
delete from supabase_migrations.schema_migrations where version = '20270104000000' and name = 'tg_send_app_edit';
commit;
