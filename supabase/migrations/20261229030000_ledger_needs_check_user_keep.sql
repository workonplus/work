begin;
-- 원장 자동 기록(ai-assist ledger_auto)이 기록을 '확인필요'로 바꿀 때, 사용자가 직접 손댄 기록은 건드리지 않게 한다(요청 #4696 — 약속 자동 정리의 보호 장치 채우기).
-- 지금(20261218110100): 약속 고치기(대체됨 + 새 기록)는 '사람이 고친 것 우선'을 보지만, 묶음의 needs_check(원문이 바뀜·AI가 자신 없음)는 그 기록을 사람이 고쳤는지 보지 않고 현재유효를 확인필요로 바꾼다.
--
-- 무엇: 같은 이름·같은 인자·같은 답 모양의 함수 하나를 다시 만든다(create or replace). 본문은 앞 판과 같고 needs_check 갱신에 조건 한 줄만 더한다:
--   private.app_ledger_user_touched_at(기록)이 빈 값일 때만(= 사용자가 그 기록이나 그 기록이 대체한 앞 기록을 수정 요청·AI 연결로 넣거나 고치거나 되돌린 적이 없을 때만) 바꾼다.
--   건너뛴 기록은 지금처럼 skipped 수에 들어간다. 근거 줄 더하기·새 기록·약속 고치기·할 일 줄은 그대로다.
-- 권한: 그대로(SECURITY INVOKER·search_path 빈칸·authenticated만 실행). 권한 줄은 앞 판과 같은 것을 다시 적는다(넓히지 않음).
-- 서버(ai-assist)는 두 판의 받는 묶음·답 모양이 같아 앞뒤 어느 판과도 돈다.
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·권한·행 변경, 다른 함수, rtw_* 객체.
-- 짝: docs/20261229030000_ledger_needs_check_user_keep.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229030000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261218110100' and name = 'ledger_commitment_fns') <> 1
     -- 바꿀 함수가 앞 판(20261218110100) 본문 그대로다(다른 판이 끼어 있으면 멈춤).
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)')
           and not prosecdef and provolatile = 'v' and proconfig = array['search_path=""'] and md5(prosrc) = '5bea7496cfff2fd1e20a58c7ad3c8206') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_ledger_user_touched_at(uuid)') and not prosecdef and provolatile = 's') <> 1
     or not has_function_privilege('authenticated', to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)'), 'execute')
     or has_function_privilege('anon', to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)'), 'execute')
     or has_function_privilege('service_role', to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)'), 'execute') then
    raise exception 'LEDGER_NEEDS_CHECK_USER_KEEP_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create or replace function public.app_auto_ledger_record(p_run_id uuid, p_batch jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  r public.app_ledger_auto_runs%rowtype;
  v_item jsonb;
  v_idx integer;
  v_src jsonb;
  v_op text;
  v_kind text;
  v_keys text[] := '{}';
  v_by_item uuid[] := '{}';
  v_kinds text[] := '{}';
  v_rec jsonb;
  v_rid uuid;
  v_target uuid;
  v_target_kind text;
  v_source uuid;
  v_line uuid;
  v_link jsonb;
  v_t_org uuid;
  v_t_project uuid;
  v_t_meeting uuid;
  v_dedup text;
  v_n integer;
  v_today text := pg_catalog.to_char((pg_catalog.now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD');
  v_new integer := 0;
  v_changes integer := 0;
  v_added integer := 0;
  v_flag integer := 0;
  v_skip integer := 0;
  v_seen integer := 0;
  v_excluded integer;
  v_tin integer;
  v_tout integer;
  v_msg text;
  v_state text;
  v_constraint text;
  v_code text;
  v_written timestamptz;
  v_res jsonb;
  v_task text;
  v_replaced integer := 0;
  v_held integer := 0;
  v_attached integer := 0;
  v_unlinked integer := 0;
  v_tasks integer := 0;
  v_tasks_dropped integer := 0;
  v_counts jsonb;
begin
  select * into r from public.app_ledger_auto_runs where id = p_run_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'LEDGER_AUTO_RUN_NOT_FOUND';
  end if;
  if not private.app_is_workspace_owner(r.workspace_id) then
    raise exception using errcode = '42501', message = 'LEDGER_AUTO_NOT_OWNER';
  end if;
  if r.status <> 'running' or r.run_kind <> 'record' then
    raise exception using errcode = '55000', message = 'LEDGER_AUTO_RUN_NOT_RUNNING';
  end if;

  begin
    if p_batch is null or pg_catalog.jsonb_typeof(p_batch) <> 'object' or octet_length(p_batch::text) > 400000
       or exists (select 1 from pg_catalog.jsonb_object_keys(p_batch) k
         where k not in ('sources', 'items', 'needs_check', 'our_tasks', 'counts', 'excluded', 'tokens_in', 'tokens_out'))
       or pg_catalog.jsonb_typeof(coalesce(p_batch -> 'sources', '[]'::jsonb)) <> 'array'
       or pg_catalog.jsonb_typeof(coalesce(p_batch -> 'items', '[]'::jsonb)) <> 'array'
       or pg_catalog.jsonb_typeof(coalesce(p_batch -> 'needs_check', '[]'::jsonb)) <> 'array'
       or pg_catalog.jsonb_array_length(coalesce(p_batch -> 'sources', '[]'::jsonb)) > 200
       or pg_catalog.jsonb_array_length(coalesce(p_batch -> 'items', '[]'::jsonb)) > 100
       or pg_catalog.jsonb_array_length(coalesce(p_batch -> 'needs_check', '[]'::jsonb)) > 50
       or pg_catalog.jsonb_typeof(coalesce(p_batch -> 'our_tasks', '[]'::jsonb)) <> 'array'
       or pg_catalog.jsonb_array_length(coalesce(p_batch -> 'our_tasks', '[]'::jsonb)) > 20
       or pg_catalog.jsonb_typeof(coalesce(p_batch -> 'counts', '{}'::jsonb)) <> 'object' then
      raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_BATCH: shape';
    end if;
    v_excluded := coalesce((p_batch ->> 'excluded')::integer, 0);
    v_tin := coalesce((p_batch ->> 'tokens_in')::integer, 0);
    v_tout := coalesce((p_batch ->> 'tokens_out')::integer, 0);

    -- 본 원문 목록(같은 원문이 두 번 있으면 거절).
    for v_src in select e from pg_catalog.jsonb_array_elements(coalesce(p_batch -> 'sources', '[]'::jsonb)) e loop
      if pg_catalog.jsonb_typeof(v_src) <> 'object'
         or exists (select 1 from pg_catalog.jsonb_object_keys(v_src) k where k not in ('kind', 'id', 'updated_at', 'written_at'))
         or (v_src ->> 'kind') is null or not private.app_auto_ledger_source_kind_ok(v_src ->> 'kind')
         or (v_src ->> 'id') is null or (v_src ->> 'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         or (v_src ->> 'updated_at') is null
         or (v_src ->> 'kind') || ':' || pg_catalog.lower(v_src ->> 'id') = any (v_keys) then
        raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_BATCH: sources';
      end if;
      v_keys := v_keys || ((v_src ->> 'kind') || ':' || pg_catalog.lower(v_src ->> 'id'));
      perform (v_src ->> 'updated_at')::timestamptz, (v_src ->> 'written_at')::timestamptz;
    end loop;

    -- 항목: 새 기록 / 근거 추가 / 약속 고치기(대체됨 + 새 기록).
    for v_item, v_idx in select e, o::integer from pg_catalog.jsonb_array_elements(coalesce(p_batch -> 'items', '[]'::jsonb))
      with ordinality as t(e, o) order by o loop
      v_by_item[v_idx] := null;
      v_kinds[v_idx] := null;
      if pg_catalog.jsonb_typeof(v_item) <> 'object' then
        raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_ITEM: shape';
      end if;
      v_op := v_item ->> 'op';
      v_src := v_item -> 'source';
      if v_op is null or v_op not in ('new', 'add_source', 'replace') or v_src is null or pg_catalog.jsonb_typeof(v_src) <> 'object'
         or ((v_src ? 'ledger_id') is false and ((v_src ->> 'kind') || ':' || pg_catalog.lower(coalesce(v_src ->> 'id', ''))) <> all (v_keys)) then
        raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_ITEM: source not in this batch';
      end if;

      if v_op = 'replace' then
        if v_src ? 'ledger_id' then
          raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_ITEM: replace source';
        end if;
        -- 그 글을 쓴 때: 보낸 written_at과 고친 때 가운데 이른 쪽(옛 글을 손봤다고 새 글이 되지 않게).
        select least((e ->> 'written_at')::timestamptz, (e ->> 'updated_at')::timestamptz) into v_written
          from pg_catalog.jsonb_array_elements(p_batch -> 'sources') e
          where (e ->> 'kind') = (v_src ->> 'kind') and pg_catalog.lower(e ->> 'id') = pg_catalog.lower(v_src ->> 'id');
        v_res := private.app_auto_ledger_replace(r.workspace_id, r.id, v_item, v_written);
        if v_res ->> 'result' = 'skipped' then
          v_skip := v_skip + 1;
        else
          v_by_item[v_idx] := (v_res ->> 'id')::uuid;
          v_kinds[v_idx] := 'commitment';
          if v_res ->> 'result' = 'replaced' then
            v_replaced := v_replaced + 1;
          else
            v_held := v_held + 1;
            if (v_res ->> 'added')::boolean then
              v_added := v_added + 1;
            end if;
          end if;
        end if;
        continue;
      end if;

      if v_op = 'add_source' then
        if exists (select 1 from pg_catalog.jsonb_object_keys(v_item) k where k not in (
             'op', 'target', 'target_item', 'source', 'locator', 'said_on', 'said_by', 'said_where'))
           or ((v_item ? 'target') and (v_item ? 'target_item')) then
          raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_ITEM: add_source keys';
        end if;
        v_target := null;
        if v_item ? 'target_item' then
          -- 같은 묶음 앞 항목이 만든(또는 고친) 기록에 붙인다. 앞 항목이 건너뛰어졌으면 이 항목도 건너뛴다.
          v_n := (v_item ->> 'target_item')::integer;
          if v_n is null or v_n < 1 or v_n >= v_idx then
            raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_ITEM: target_item';
          end if;
          v_target := v_by_item[v_n];
          if v_target is null then
            v_skip := v_skip + 1;
            continue;
          end if;
        else
          select x.id into v_target from public.app_ledger_records x
            where x.workspace_id = r.workspace_id and x.ledger_id = (v_item ->> 'target') and x.validity in ('current', 'needs_check', 'fulfilled');
        end if;
        if v_target is null then
          raise exception using errcode = '23503', message = 'LEDGER_AUTO_BROKEN_REF: target ' || coalesce(v_item ->> 'target', '?');
        end if;
        v_source := private.app_auto_ledger_source(r.workspace_id, v_src);
        v_line := private.app_ledger_add_line(r.workspace_id, v_target, v_source, v_item);
        if v_line is not null then
          perform private.app_auto_ledger_log(r.workspace_id, v_target, 'source_added', 'auto', r.id, null, 'record_sources', v_line, '', '{}'::jsonb, null);
          v_added := v_added + 1;
        else
          v_skip := v_skip + 1;
        end if;
        v_line := null;
        continue;
      end if;

      -- 새 기록
      if exists (select 1 from pg_catalog.jsonb_object_keys(v_item) k where k not in (
           'op', 'kind', 'title', 'sensitivity', 'dedup_key', 'record', 'source', 'locator', 'said_on', 'said_by', 'said_where',
           'belongs_to', 'belongs_to_item', 'links')) then
        raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_ITEM: new keys';
      end if;
      v_kind := v_item ->> 'kind';
      v_dedup := v_item ->> 'dedup_key';
      v_rec := coalesce(v_item -> 'record', '{}'::jsonb);
      if v_kind is null or v_kind not in ('event', 'change', 'decision', 'evidence', 'commitment')
         or v_dedup is null or pg_catalog.char_length(v_dedup) not between 1 and 300 or v_dedup ~ '[[:cntrl:]]'
         or ((v_item ? 'belongs_to') and (v_item ? 'belongs_to_item'))
         or ((v_item ? 'belongs_to' or v_item ? 'belongs_to_item') and v_kind = 'event')
         or (v_kind = 'change' and not (v_item ? 'belongs_to' or v_item ? 'belongs_to_item'))
         or pg_catalog.jsonb_typeof(coalesce(v_item -> 'links', '[]'::jsonb)) <> 'array'
         or pg_catalog.jsonb_array_length(coalesce(v_item -> 'links', '[]'::jsonb)) > 10 then
        raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_ITEM: new';
      end if;
      -- 중복 1겹: 같은 열쇠의 자동 기록이 이미 있으면 건너뜀(DB 유일 색인이 한 번 더 막는다).
      if exists (select 1 from public.app_ledger_record_changes c where c.workspace_id = r.workspace_id and c.dedup_key = v_dedup) then
        v_skip := v_skip + 1;
        -- 뒤 항목이 이 머리·약속을 가리킬 수 있으므로, 이미 있는 기록이 살아 있으면 그것을 가리키게 한다.
        select x.id, x.kind into v_rid, v_target_kind
          from public.app_ledger_record_changes c join public.app_ledger_records x on x.id = c.record_id
          where c.workspace_id = r.workspace_id and c.dedup_key = v_dedup and x.validity in ('current', 'needs_check', 'fulfilled');
        v_by_item[v_idx] := v_rid;
        v_kinds[v_idx] := v_target_kind;
        continue;
      end if;
      -- 매달 머리: 변화는 사건에만(꼭 있어야 함), 결정·약속·근거는 사건·변화에(없으면 매달지 않고 넣는다).
      v_target := null;
      if v_item ? 'belongs_to' then
        select x.id into v_target from public.app_ledger_records x
          where x.workspace_id = r.workspace_id and x.ledger_id = (v_item ->> 'belongs_to')
            and (x.kind = 'event' or (v_kind <> 'change' and x.kind = 'change'))
            and x.validity in ('current', 'needs_check');
      elsif v_item ? 'belongs_to_item' then
        v_n := (v_item ->> 'belongs_to_item')::integer;
        if v_n >= 1 and v_n < v_idx and (v_kinds[v_n] = 'event' or (v_kind <> 'change' and v_kinds[v_n] = 'change')) then
          v_target := v_by_item[v_n];
        end if;
      end if;
      if v_kind = 'change' and v_target is null then
        raise exception using errcode = '23503', message = 'LEDGER_AUTO_BROKEN_REF: belongs_to';
      end if;

      v_rec := private.app_auto_ledger_insert(r.workspace_id, v_kind, v_item ->> 'title', coalesce(v_item ->> 'sensitivity', 'S1'), v_rec);
      v_rid := (v_rec ->> 'id')::uuid;
      v_by_item[v_idx] := v_rid;
      v_kinds[v_idx] := v_kind;
      v_source := private.app_auto_ledger_source(r.workspace_id, v_src);
      perform private.app_ledger_add_line(r.workspace_id, v_rid, v_source, v_item);
      if v_target is not null then
        insert into public.app_ledger_links (workspace_id, record_id, target_record_id, relation)
        values (r.workspace_id, v_rid, v_target, 'belongs_to');
        if v_kind = 'change' then
          v_changes := v_changes + 1;
        else
          v_attached := v_attached + 1;
        end if;
      elsif v_item ? 'belongs_to' or v_item ? 'belongs_to_item' then
        v_unlinked := v_unlinked + 1;
      end if;
      for v_link in select e from pg_catalog.jsonb_array_elements(coalesce(v_item -> 'links', '[]'::jsonb)) e loop
        v_t_org := null; v_t_project := null; v_t_meeting := null;
        if pg_catalog.jsonb_typeof(v_link) <> 'object'
           or exists (select 1 from pg_catalog.jsonb_object_keys(v_link) k where k not in (
             'target_organization', 'target_project_id', 'target_meeting_id', 'relation', 'note'))
           or pg_catalog.num_nonnulls(v_link ->> 'target_organization', v_link ->> 'target_project_id', v_link ->> 'target_meeting_id') <> 1 then
          raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_ITEM: links';
        end if;
        if v_link ? 'target_organization' then
          select o.id into v_t_org from public.app_ledger_organizations o
            where o.workspace_id = r.workspace_id and o.ledger_id = (v_link ->> 'target_organization');
          if v_t_org is null then
            raise exception using errcode = '23503', message = 'LEDGER_AUTO_BROKEN_REF: organization ' || (v_link ->> 'target_organization');
          end if;
        elsif v_link ? 'target_project_id' then
          v_t_project := (v_link ->> 'target_project_id')::uuid;
        else
          v_t_meeting := (v_link ->> 'target_meeting_id')::uuid;
        end if;
        insert into public.app_ledger_links (workspace_id, record_id, target_organization_id, target_project_id, target_meeting_id, relation, note)
        values (r.workspace_id, v_rid, v_t_org, v_t_project, v_t_meeting,
          coalesce(v_link ->> 'relation', case when v_t_org is not null then 'reference' else 'related' end), coalesce(v_link ->> 'note', ''))
        on conflict on constraint app_ledger_links_unique do nothing;
      end loop;
      perform private.app_auto_ledger_log(r.workspace_id, v_rid, 'created', 'auto', r.id, null, null, null, '', '{}'::jsonb, v_dedup);
      v_new := v_new + 1;
      if coalesce(v_item -> 'record' ->> 'validity', 'current') = 'needs_check' then
        v_flag := v_flag + 1;
      end if;
    end loop;

    -- 원문이 바뀌어 이미 뽑은 내용이 틀려진 기록: 현재유효만 '확인필요'로 바꾼다. 사람이 손댄 기록은 그대로 두고 건너뛴 수(skipped)에 센다.
    for v_item in select e from pg_catalog.jsonb_array_elements(coalesce(p_batch -> 'needs_check', '[]'::jsonb)) e loop
      if pg_catalog.jsonb_typeof(v_item) <> 'object'
         or exists (select 1 from pg_catalog.jsonb_object_keys(v_item) k where k not in ('record')) or (v_item ->> 'record') is null then
        raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_ITEM: needs_check';
      end if;
      v_rid := null;
      -- 사용자가 직접 넣거나 고치거나 되돌린 기록(그 기록이 대체한 앞 기록 포함)은 자동으로 '확인필요'로 바꾸지 않는다(요청 #4696: 사람이 손댄 기록은 건드리지 않는다).
      update public.app_ledger_records set validity = 'needs_check'
        where workspace_id = r.workspace_id and ledger_id = (v_item ->> 'record') and validity = 'current'
          and private.app_ledger_user_touched_at(id) is null
        returning id into v_rid;
      if v_rid is null then
        v_skip := v_skip + 1;
      else
        perform private.app_auto_ledger_log(r.workspace_id, v_rid, 'needs_check', 'auto', r.id, null, null, null,
          '원문이 바뀌어 확인필요 · ' || v_today, pg_catalog.jsonb_build_object('prev_validity', 'current'), null);
        v_flag := v_flag + 1;
      end if;
    end loop;

    -- 우리 쪽 약속 → 할 일로 보낼 줄(설계 7절). 이번에 본 글에서 나온 것만. 통화·캘린더에서 나온 것·하루 5건 넘는 것은 버리고 수만 남긴다.
    for v_item in select e from pg_catalog.jsonb_array_elements(coalesce(p_batch -> 'our_tasks', '[]'::jsonb)) e loop
      if pg_catalog.jsonb_typeof(v_item) <> 'object'
         or exists (select 1 from pg_catalog.jsonb_object_keys(v_item) k where k not in ('title', 'counterparty', 'due_on', 'quote', 'source'))
         or pg_catalog.jsonb_typeof(v_item -> 'source') is distinct from 'object'
         or coalesce((v_item -> 'source' ->> 'kind') || ':' || pg_catalog.lower(v_item -> 'source' ->> 'id'), '') <> all (v_keys) then
        raise exception using errcode = '22023', message = 'LEDGER_AUTO_BAD_ITEM: our_tasks';
      end if;
      v_task := private.app_ledger_task_add(r.workspace_id, r.id, null, v_item);
      if v_task = 'added' then
        v_tasks := v_tasks + 1;
      elsif v_task = 'exists' then
        v_skip := v_skip + 1;
      else
        v_tasks_dropped := v_tasks_dropped + 1;
      end if;
    end loop;

    -- 원문별 처리 표(본 원문 전부): 새로 보거나 다시 본 때의 updated_at과 이 실행을 적는다.
    for v_src in select e from pg_catalog.jsonb_array_elements(coalesce(p_batch -> 'sources', '[]'::jsonb)) e loop
      insert into public.app_ledger_auto_sources (workspace_id, source_kind, source_id, seen_updated_at, last_run_id)
      values (r.workspace_id, v_src ->> 'kind', (v_src ->> 'id')::uuid, (v_src ->> 'updated_at')::timestamptz, r.id)
      on conflict (workspace_id, source_kind, source_id)
      do update set seen_updated_at = excluded.seen_updated_at, last_run_id = excluded.last_run_id, seen_at = pg_catalog.now()
      where public.app_ledger_auto_sources.workspace_id = excluded.workspace_id;
      v_seen := v_seen + 1;
    end loop;

    v_counts := coalesce(p_batch -> 'counts', '{}'::jsonb) || pg_catalog.jsonb_build_object('replaced', v_replaced, 'held', v_held,
      'attached', v_attached, 'unlinked', v_unlinked, 'tasks', v_tasks, 'tasks_dropped', v_tasks_dropped);
    update public.app_ledger_auto_runs
      set status = 'done', counts = v_counts, finished_at = pg_catalog.now(), sources_seen = v_seen, records_new = v_new, changes_linked = v_changes,
          sources_added = v_added, needs_check = v_flag, skipped = v_skip, excluded = v_excluded, tokens_in = v_tin, tokens_out = v_tout
      where id = r.id and status = 'running';
    return pg_catalog.jsonb_build_object('ok', true, 'run_id', r.id, 'sources_seen', v_seen, 'records_new', v_new,
      'changes_linked', v_changes, 'sources_added', v_added, 'needs_check', v_flag, 'skipped', v_skip, 'excluded', v_excluded,
      'replaced', v_replaced, 'held', v_held, 'attached', v_attached, 'tasks', v_tasks, 'tasks_dropped', v_tasks_dropped);
  exception
    when others then
      get stacked diagnostics v_msg = message_text, v_state = returned_sqlstate, v_constraint = constraint_name;
      v_code := coalesce(pg_catalog."substring"(v_msg, '^(LEDGER_[A-Z0-9_]+)'),
        case when v_state like '22%' or v_state like '23%' then 'LEDGER_AUTO_BAD_RECORD' else 'LEDGER_AUTO_ERROR' end);
      update public.app_ledger_auto_runs
        set status = 'failed', finished_at = pg_catalog.now(), fail_code = v_code,
            tokens_in = case when p_batch ->> 'tokens_in' ~ '^[0-9]{1,9}$' then least((p_batch ->> 'tokens_in')::bigint, 100000000)::integer else 0 end,
            tokens_out = case when p_batch ->> 'tokens_out' ~ '^[0-9]{1,9}$' then least((p_batch ->> 'tokens_out')::bigint, 100000000)::integer else 0 end
        where id = p_run_id and status = 'running';
      return pg_catalog.jsonb_build_object('ok', false, 'run_id', p_run_id, 'error', v_code, 'constraint', nullif(v_constraint, ''));
  end;
end
$$;
revoke all on function public.app_auto_ledger_record(uuid, jsonb) from public, anon, service_role;
grant execute on function public.app_auto_ledger_record(uuid, jsonb) to authenticated;

do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)')
           and not prosecdef and provolatile = 'v' and proconfig = array['search_path=""'] and md5(prosrc) = 'bafe6e8545362f209c9c34c5d2953234') <> 1
     or not has_function_privilege('authenticated', to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)'), 'execute')
     or has_function_privilege('anon', to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)'), 'execute')
     or has_function_privilege('service_role', to_regprocedure('public.app_auto_ledger_record(uuid,jsonb)'), 'execute') then
    raise exception 'LEDGER_NEEDS_CHECK_USER_KEEP_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229030000', 'ledger_needs_check_user_keep', array['Ledger auto record (request 4696): public.app_auto_ledger_record(uuid,jsonb) replaced in place. Same body as 20261218110100 except one added condition: the needs_check update skips records the user touched (private.app_ledger_user_touched_at is not null); skipped ones are counted in skipped. Still VOLATILE, SECURITY INVOKER, empty search_path, execute for authenticated only. No table, column, index, policy, RLS, trigger, grant or row change.']);
commit;
