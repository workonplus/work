begin;
-- TGBOT 10-reports(설계 docs/design/tg-bot-commands.md 2.1절 `보고`·10절, 약속 docs/design/tg-bot-build.md 2절, 쓰기 설계 mcp-claude-write.md 12.2의 25번).
-- 텔레그램 봇 `보고` 명령의 DB 도구 tgb_report_add: 사업 보고 한 건(app_meetings)을 앱의 새 보고 창이 저장하는 것과 같은 칸·같은 값으로 만든다.
--
-- 무엇:
--   1) private.app_mcp_w_report_body(작업공간, 도구 이름, 입력) 새 함수 — 몸통. SECURITY INVOKER·search_path ''·실행권 authenticated만.
--      문지기를 지난 쪽만 부른다(작업공간은 문지기가 정한 값이고 여기서 다시 주인 확인). 나중에 Claude 연결용 도구가 같은 몸통을 부를 수 있게 따로 둔다
--      (이번에는 봇 도구 하나만 부른다 — 도구 목록·문지기·요청 전 함수 허용 목록은 바꾸지 않는다).
--   2) private.app_mcp_w_tgb_report_add(jsonb) — 20261226000000이 만든 NOT_READY 자리를 같은 이름·서명·INVOKER·search_path ''로 채운다.
--      첫 줄 문지기(private.app_mcp_write_gate) → 칸 이름 검사 → 몸통. 만들기(add)는 메시지 번호(msg)가 꼭 있어야 한다.
--   입력 칸 op(없으면 add):
--     add     {name, body, day?, as?, msg}  새 보고 한 건. 앱 새 보고 창(app/team.js saveMeeting)과 같은 칸: 칸 종류 meeting, 제목 = 회의 이름,
--             일시 = 그날 10:00(한국 시간, app/report-default-at.mjs — 날짜가 없으면 오늘), 특이사항 '', 결과 원문 = body(줄바꿈·글머리·빈 줄 그대로),
--             상태 final, 만든 사람 = 로그인. 사업영역·차수·종류 묶음·기록 노트 거울은 표의 기존 트리거가 앱 저장과 똑같이 한다
--             (app_meetings_area_fill·app_meetings_round_fill·app_meetings_report_group·app_record_note_meeting).
--             회의 이름 맞추기는 앱과 같은 열쇠(띄어쓰기 빼고 소문자): 내 [회의] 칸 보고의 회의 이름 + 미리 넣은 회의(프로필 meeting_name_sorts.presets).
--             열쇠가 같은 이름이 있으면(목록에서 지운 이름은 빼고) 그 이름 철자 그대로 만든다. 없으면 만들지 않고 need = 'name'과 비슷한 정기 회의 이름
--             (6개까지)을 돌려준다. as = 'existing'은 열쇠가 같은 이름이 있어야만, as = 'new'는 쓴 이름 그대로 새로 만든다.
--             목록에서 지운 이름을 다시 쓰면 앱과 같이 목록에 돌아온다(app/meeting-name-panel.js commitNewSort — 프로필의 그 열쇠 한 칸만, 실패해도 보고는 만든다).
--             같은 메시지로 두 번 만들지 않는다(설계 10절 5번): 보고 id를 (작업공간, 메시지 번호)에서 정해 넣으므로 두 번째는 표의 기본 열쇠에 걸려
--             action = 'duplicate'만 돌려주고 아무것도 만들지 않는다(동시에 둘이 와도 하나만 — 새 표·칸 없음).
--     list    {}                        최근 보고 10건(읽기만, 기록 없음).
--     choices {what: area|org}          [사업 달기]·[조직 달기]에 보일 맨 위 사업영역·담당조직 이름(읽기만, 기록 없음).
--     area    {id, base_version, area}  사업영역 꼬리표 달기 = 앱 '사업영역 달기'(app/business-area-fields.js saveReportArea)와 같은 칸
--             (business_area_id·business_area_none = false·updated_at). 이름이 하나로 안 정해지면 바꾸지 않고 need = 'area'와 후보를 돌려준다.
--     org     {id, base_version, organization}  담당조직 연결 = 앱 연결 저장 함수 public.app_meeting_set_links(지금 연결 + 이 조직)를 그대로 부른다.
--   쓰기(add·area·org)는 저마다 쓰기 기록 1행(private.app_mcp_write_note, 종류 report)을 남기고 상한(1분 10번·하루 100번)에 센다.
--   판 확인(base_version = updated_at): 그사이 앱에서 고쳤으면 CHANGED로 거절하고 덮지 않는다.
--   되돌리기·휴지통은 이 도구에 없다(설계 10절 2번: 봇 전용 좁은 길 tgb_undo — 방금 만든 것만·10분·고쳤으면 거절 — 이 맡는다). 완전 삭제 없음.
-- 권한: 두 함수 모두 INVOKER — 기존 주인만 RLS·휴지통 숨김 정책·같은 작업공간 검사 트리거가 그대로 걸린다. 클라이언트가 보낸 작업공간·주인 값은 받지 않는다.
--   anon·PUBLIC·service_role 실행권 없음. 표·칸·정책·표 권한·다른 함수·기존 자료는 바꾸지 않는다.
-- 안전: 20261226000000이 적용돼 있고, 자리 함수가 아직 NOT_READY 자리이며, 도구 이름·기록 종류(report)가 이미 받아들여질 때만 적용한다. 다르면 멈춘다.
-- 짝: docs/20261226050000_tgb_report_add.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226050000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261226000000') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_w_tgb_report_add(jsonb)')
           and not prosecdef and proconfig = array['search_path=""'] and prosrc like '%NOT_READY%'
           and prosrc not like '%app_mcp_w_report_body%') <> 1
     or to_regprocedure('private.app_mcp_w_report_body(uuid,text,jsonb)') is not null
     or to_regprocedure('private.app_mcp_write_gate(text)') is null
     or to_regprocedure('private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)') is null
     or to_regprocedure('public.app_meeting_set_links(uuid,timestamptz,jsonb)') is null
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_mcp_write_ext_tools()') and prosrc like '%''tgb_report_add''%') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_mcp_write_log') and contype = 'c'
           and ((conname = 'app_mcp_write_log_tool_check' and pg_get_constraintdef(oid) like '%''tgb_report_add''%')
             or (conname = 'app_mcp_write_log_kind_check' and pg_get_constraintdef(oid) like '%''report''%'))) <> 2
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_meetings') and not attisdropped
           and attname in ('activity_kind', 'business_area_id', 'business_area_none', 'series_name', 'round_no', 'meeting_at', 'notes',
             'transcript_text', 'result_status', 'finalized_at', 'created_by', 'deleted_at', 'updated_at')) <> 13
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_profiles') and not attisdropped
           and attname = 'meeting_name_sorts') <> 1 then
    raise exception 'TGB_REPORT_ADD_PREREQUISITE_CHANGED: schema differs; stop';
  end if;
end
$$;

-- 몸통: 사업 보고 한 건 만들기·목록·사업영역 달기·조직 달기. 문지기를 지난 쪽만 부른다(p_ws = 문지기가 정한 작업공간).
create function private.app_mcp_w_report_body(p_ws uuid, p_tool text, p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_op text;
  v_as text;
  v_what text;
  v_name text;
  v_key text;
  v_body text;
  v_day date;
  v_msg bigint;
  v_sorts jsonb;
  v_exact text;
  v_similar jsonb;
  v_id uuid;
  v_base timestamptz;
  v_after timestamptz;
  v_row public.app_meetings%rowtype;
  v_q text;
  v_ids uuid[];
  v_target uuid;
  v_list jsonb;
  v_r jsonb;
begin
  if p_ws is null or (select auth.uid()) is null or not private.app_is_workspace_owner(p_ws) then
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
  end if;
  v_op := coalesce(private.app_mcp_w_pick(p_args, 'op', array['add', 'list', 'choices', 'area', 'org']), 'add');

  -- 최근 보고 10건(읽기만) --------------------------------------------------------------------
  if v_op = 'list' then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', k.id, 'version', k.updated_at,
        'name', pg_catalog.left(coalesce(nullif(k.series_name, ''), k.title, ''), 100),
        'title', pg_catalog.left(coalesce(k.title, ''), 100),
        'round_no', k.round_no, 'kind', k.activity_kind,
        'day', (k.meeting_at at time zone 'Asia/Seoul')::date,
        'area', pg_catalog.left(k.area_name, 100),
        'text', pg_catalog.left(coalesce(k.transcript_text, ''), 120))
        order by k.meeting_at desc nulls last, k.created_at desc, k.id), '[]'::jsonb) into v_list
      from (select m.id, m.updated_at, m.series_name, m.title, m.round_no, m.activity_kind, m.meeting_at, m.created_at, m.transcript_text,
                   s.name as area_name
              from public.app_meetings m
              left join public.app_spaces s on s.id = m.business_area_id and s.workspace_id = p_ws
             where m.workspace_id = p_ws and m.deleted_at is null
             order by m.meeting_at desc nulls last, m.created_at desc, m.id limit 10) k;
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'report', 'action', 'list', 'reports', v_list));
  end if;

  -- 단추에 보일 사업영역(맨 위)·담당조직 이름(읽기만) -------------------------------------------
  if v_op = 'choices' then
    v_what := private.app_mcp_w_pick(p_args, 'what', array['area', 'org']);
    if v_what is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    if v_what = 'area' then
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'name', pg_catalog.left(k.name, 100)) order by k.name, k.id), '[]'::jsonb)
        into v_list
        from (select s.id, s.name from public.app_spaces s
               where s.workspace_id = p_ws and s.deleted_at is null and s.parent_id is null and s.status is distinct from 'archived'
                 and (s.metadata ->> 'project_system' = 'v2' or s.metadata ->> 'management_version' = '2')
               order by s.name, s.id limit 24) k;
    else
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', k.id, 'name', pg_catalog.left(k.name, 100)) order by k.name, k.id), '[]'::jsonb)
        into v_list
        from (select o.id, o.name from public.app_suborganizations o
               where o.workspace_id = p_ws and o.deleted_at is null
               order by o.name, o.id limit 24) k;
    end if;
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'report', 'action', 'choices', 'what', v_what, 'choices', v_list));
  end if;

  -- 새 보고 한 건 ------------------------------------------------------------------------------
  if v_op = 'add' then
    v_name := private.app_mcp_w_text(p_args, 'name', 100, false);
    v_as := coalesce(private.app_mcp_w_pick(p_args, 'as', array['match', 'existing', 'new']), 'match');
    v_day := coalesce(private.app_mcp_w_day(p_args), (pg_catalog.now() at time zone 'Asia/Seoul')::date);
    -- 메시지 번호(있으면): 양의 정수. 같은 번호로는 한 번만 만든다.
    if p_args ? 'msg' then
      if pg_catalog.jsonb_typeof(p_args -> 'msg') <> 'number' or (p_args ->> 'msg') !~ '^[1-9][0-9]{0,15}$' then
        raise exception using errcode = '22023', message = 'BAD_INPUT';
      end if;
      v_msg := (p_args ->> 'msg')::bigint;
    end if;
    -- 본문: 줄바꿈·글머리·빈 줄·들여쓰기 그대로. 맨 앞 빈 줄과 맨 끝 빈칸만 뗀다.
    if not (p_args ? 'body') or pg_catalog.jsonb_typeof(p_args -> 'body') <> 'string' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_body := pg_catalog.replace(p_args ->> 'body', pg_catalog.chr(13) || pg_catalog.chr(10), pg_catalog.chr(10));
    v_body := pg_catalog.regexp_replace(pg_catalog.regexp_replace(v_body, '^([ \t]*\n)+', ''), '[ \t\n]+$', '');
    v_key := pg_catalog.lower(pg_catalog.regexp_replace(coalesce(v_name, ''), '\s+', '', 'g'));
    if v_name is null or v_key = '' or v_body = '' or pg_catalog.char_length(v_body) > 20000 or v_body ~ '[\x01-\x08\x0b-\x1f\x7f]' then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;

    select p.meeting_name_sorts into v_sorts from public.app_profiles p where p.user_id = (select auth.uid());
    if v_sorts is null or pg_catalog.jsonb_typeof(v_sorts) <> 'object' then
      v_sorts := '{}'::jsonb;
    end if;
    -- 아는 회의 이름: 내 [회의] 칸 보고의 회의 이름(없으면 제목) + 미리 넣은 회의. 열쇠가 같은 것 중 가장 최근에 쓴 철자.
    with known as (
      select pg_catalog.btrim(coalesce(nullif(m.series_name, ''), m.title, ''), E' \t\n\r') as name, m.meeting_at as at
        from public.app_meetings m
       where m.workspace_id = p_ws and m.deleted_at is null and coalesce(nullif(m.activity_kind, ''), 'meeting') = 'meeting'
      union all
      select pg_catalog.btrim(x.v, E' \t\n\r'), null::timestamptz
        from pg_catalog.jsonb_array_elements_text(
          case when pg_catalog.jsonb_typeof(v_sorts -> 'presets') = 'array' then v_sorts -> 'presets' else '[]'::jsonb end) x(v)
    ), keyed as (
      select distinct on (k.key) k.key, k.name, k.at
        from (select pg_catalog.lower(pg_catalog.regexp_replace(n.name, '\s+', '', 'g')) as key, n.name, n.at from known n where n.name <> '') k
       order by k.key, k.at desc nulls last, k.name
    )
    select (select y.name from keyed y where y.key = v_key),
           (select coalesce(pg_catalog.jsonb_agg(z.name order by z.at desc nulls last, z.name), '[]'::jsonb)
              from (select y.name, y.at from keyed y
                     where y.key <> v_key and pg_catalog.char_length(y.key) >= 2
                       and not (coalesce(v_sorts -> 'names', '{}'::jsonb) ? y.key)
                       and (pg_catalog.strpos(y.key, v_key) > 0 or pg_catalog.strpos(v_key, y.key) > 0)
                     order by y.at desc nulls last, y.name limit 6) z)
      into v_exact, v_similar;

    if v_as = 'existing' and v_exact is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    if v_exact is not null and (v_as <> 'match' or coalesce(v_sorts -> 'names' ->> v_key, '') <> 'del') then
      v_name := v_exact;
    elsif v_as <> 'new' then
      -- 맞는 이름이 없다: 만들지 않고 되묻게 한다(쓰기·기록 없음).
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
        'ok', false, 'kind', 'report', 'need', 'name', 'name', v_name, 'similar', coalesce(v_similar, '[]'::jsonb)));
    end if;

    -- 메시지 번호가 있으면 보고 id를 (작업공간, 메시지 번호)에서 정한다: 같은 메시지의 두 번째 넣기는 기본 열쇠에 걸린다(휴지통에 든 것도 걸림).
    v_id := case when v_msg is null then pg_catalog.gen_random_uuid()
                 else pg_catalog.md5('tgb_report_add:' || p_ws::text || ':' || v_msg::text)::uuid end;
    begin
      insert into public.app_meetings(id, workspace_id, activity_kind, project_id, business_area_id, business_area_none, title, series_name, round_no,
        meeting_at, notes, transcript_text, result_status, finalized_at, created_by)
      values (v_id, p_ws, 'meeting', null, null, false, v_name, v_name, null,
        (v_day::timestamp + time '10:00') at time zone 'Asia/Seoul', '', v_body, 'final', pg_catalog.clock_timestamp(), (select auth.uid()));
    exception when unique_violation then
      if v_msg is null then
        raise;
      end if;
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'report', 'action', 'duplicate'));
    end;
    select m.* into v_row from public.app_meetings m where m.id = v_id and m.workspace_id = p_ws;
    if v_row.id is null then
      raise exception using errcode = 'P0002', message = 'NOT_FOUND';
    end if;
    -- 목록에서 지웠던 이름을 다시 쓰면 목록에 돌아온다(앱과 같음). 프로필의 그 열쇠 한 칸만 — 실패해도 보고 저장은 그대로 둔다.
    if coalesce(v_sorts -> 'names' ->> v_key, '') = 'del' then
      begin
        update public.app_profiles p
           set meeting_name_sorts = p.meeting_name_sorts #- array['names', v_key]
         where p.user_id = (select auth.uid()) and p.meeting_name_sorts -> 'names' ->> v_key = 'del';
      exception when others then
        null;
      end;
    end if;
    perform private.app_mcp_write_note(p_ws, p_tool, 'report', v_id, v_day, 'create', null, 0, pg_catalog.char_length(v_body), v_row.updated_at);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
      'ok', true, 'kind', 'report', 'id', v_id, 'version', v_row.updated_at, 'action', 'create',
      'name', v_row.series_name, 'title', v_row.title, 'round_no', v_row.round_no, 'day', v_day,
      'area', (select pg_catalog.left(s.name, 100) from public.app_spaces s where s.id = v_row.business_area_id and s.workspace_id = p_ws)));
  end if;

  -- 아래는 있는 보고 한 건을 바꾼다: 판 확인 ----------------------------------------------------
  v_id := private.app_mcp_uuid(private.app_mcp_w_text(p_args, 'id', 36, false));
  v_base := private.app_mcp_w_version(p_args);
  select m.* into v_row from public.app_meetings m
   where m.id = v_id and m.workspace_id = p_ws and m.deleted_at is null
   for update;
  if v_row.id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  if v_row.updated_at <> v_base then
    raise exception using errcode = '40001', message = 'CHANGED';
  end if;

  -- 사업영역 달기 ------------------------------------------------------------------------------
  if v_op = 'area' then
    v_q := private.app_mcp_w_text(p_args, 'area', 100, false);
    if v_q is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select pg_catalog.array_agg(s.id order by s.name, s.id) into v_ids from public.app_spaces s
     where s.workspace_id = p_ws and s.deleted_at is null and s.parent_id is null and s.status is distinct from 'archived'
       and (s.metadata ->> 'project_system' = 'v2' or s.metadata ->> 'management_version' = '2')
       and (s.id::text = pg_catalog.lower(v_q) or pg_catalog.lower(s.name) = pg_catalog.lower(v_q));
    if v_ids is null then
      select pg_catalog.array_agg(k.id order by k.name, k.id) into v_ids
        from (select s.id, s.name from public.app_spaces s
               where s.workspace_id = p_ws and s.deleted_at is null and s.parent_id is null and s.status is distinct from 'archived'
                 and (s.metadata ->> 'project_system' = 'v2' or s.metadata ->> 'management_version' = '2')
                 and pg_catalog.strpos(pg_catalog.lower(s.name), pg_catalog.lower(v_q)) > 0
               order by s.name, s.id limit 6) k;
    end if;
    v_ids := coalesce(v_ids, '{}'::uuid[]);
    if pg_catalog.cardinality(v_ids) <> 1 then
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'name', pg_catalog.left(s.name, 100)) order by s.name, s.id), '[]'::jsonb)
        into v_list from public.app_spaces s where s.id = any (v_ids) and s.workspace_id = p_ws;
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
        'ok', false, 'kind', 'report', 'id', v_id, 'version', v_row.updated_at, 'need', 'area', 'choices', v_list));
    end if;
    v_target := v_ids[1];
    update public.app_meetings m
       set business_area_id = v_target, business_area_none = false, updated_at = pg_catalog.clock_timestamp()
     where m.id = v_id and m.workspace_id = p_ws and m.updated_at = v_base;
    select m.updated_at into v_after from public.app_meetings m where m.id = v_id and m.workspace_id = p_ws;
    if v_after is null or v_after = v_base then
      raise exception using errcode = '40001', message = 'CHANGED';
    end if;
    perform private.app_mcp_write_note(p_ws, p_tool, 'report', v_id, null, 'edit',
      pg_catalog.jsonb_build_object('business_area_id', v_row.business_area_id, 'business_area_none', v_row.business_area_none), null, null, v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
      'ok', true, 'kind', 'report', 'id', v_id, 'version', v_after, 'action', 'edit', 'what', 'area',
      'name', (select pg_catalog.left(s.name, 100) from public.app_spaces s where s.id = v_target and s.workspace_id = p_ws)));
  end if;

  -- 담당조직 달기 ------------------------------------------------------------------------------
  if v_op = 'org' then
    v_q := private.app_mcp_w_text(p_args, 'organization', 100, false);
    if v_q is null then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    select pg_catalog.array_agg(o.id order by o.name, o.id) into v_ids from public.app_suborganizations o
     where o.workspace_id = p_ws and o.deleted_at is null
       and (o.id::text = pg_catalog.lower(v_q) or pg_catalog.lower(o.name) = pg_catalog.lower(v_q));
    if v_ids is null then
      select pg_catalog.array_agg(k.id order by k.name, k.id) into v_ids
        from (select o.id, o.name from public.app_suborganizations o
               where o.workspace_id = p_ws and o.deleted_at is null
                 and pg_catalog.strpos(pg_catalog.lower(o.name), pg_catalog.lower(v_q)) > 0
               order by o.name, o.id limit 6) k;
    end if;
    v_ids := coalesce(v_ids, '{}'::uuid[]);
    if pg_catalog.cardinality(v_ids) <> 1 then
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', o.id, 'name', pg_catalog.left(o.name, 100)) order by o.name, o.id), '[]'::jsonb)
        into v_list from public.app_suborganizations o where o.id = any (v_ids) and o.workspace_id = p_ws;
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
        'ok', false, 'kind', 'report', 'id', v_id, 'version', v_row.updated_at, 'need', 'org', 'choices', v_list));
    end if;
    v_target := v_ids[1];
    -- 지금 연결을 그대로 두고 이 조직만 더한다(연결 저장 함수는 '목록 그대로 맞추기'라 지금 연결을 함께 보낸다. 첫 프로젝트 칸이 바뀌지 않게 그 프로젝트를 앞에).
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'kind', case when l.organization_id is not null then 'organization' else 'project' end,
        'target_id', coalesce(l.organization_id, l.project_id))
        order by (l.project_id is not null and l.project_id = v_row.project_id) desc, l.id), '[]'::jsonb) into v_list
      from public.app_record_links l
     where l.source_meeting_id = v_id and l.workspace_id = p_ws and (l.organization_id is not null or l.project_id is not null);
    if exists (select 1 from pg_catalog.jsonb_array_elements(v_list) e where e ->> 'kind' = 'organization' and e ->> 'target_id' = v_target::text) then
      return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
        'ok', true, 'kind', 'report', 'id', v_id, 'version', v_row.updated_at, 'action', 'none', 'what', 'org',
        'name', (select pg_catalog.left(o.name, 100) from public.app_suborganizations o where o.id = v_target and o.workspace_id = p_ws)));
    end if;
    if pg_catalog.jsonb_array_length(v_list) >= 20 then
      raise exception using errcode = '22023', message = 'BAD_INPUT';
    end if;
    v_r := public.app_meeting_set_links(v_id, v_base,
      v_list || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind', 'organization', 'target_id', v_target)));
    if coalesce(v_r ->> 'ok', '') <> 'true' then
      if v_r ->> 'error' = 'MEETING_CHANGED' then
        raise exception using errcode = '40001', message = 'CHANGED';
      elsif v_r ->> 'error' in ('MEETING_MISSING', 'TARGET_MISSING') then
        raise exception using errcode = 'P0002', message = 'NOT_FOUND';
      end if;
      raise exception using errcode = 'PT403', message = 'NOT_ALLOWED';
    end if;
    select m.updated_at into v_after from public.app_meetings m where m.id = v_id and m.workspace_id = p_ws;
    perform private.app_mcp_write_note(p_ws, p_tool, 'report', v_id, null, 'edit',
      pg_catalog.jsonb_build_object('links', v_list), null, null, v_after);
    return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object(
      'ok', true, 'kind', 'report', 'id', v_id, 'version', v_after, 'action', 'edit', 'what', 'org',
      'name', (select pg_catalog.left(o.name, 100) from public.app_suborganizations o where o.id = v_target and o.workspace_id = p_ws)));
  end if;

  raise exception using errcode = '22023', message = 'BAD_INPUT';
end
$$;
revoke all on function private.app_mcp_w_report_body(uuid, text, jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_report_body(uuid, text, jsonb) to authenticated;

-- 봇 도구 tgb_report_add: 자리 함수를 채운다. 첫 줄 문지기(봇 연결·쓰기 스위치·상한) → 칸 이름 검사 → 몸통. 만들기는 메시지 번호가 꼭 있어야 한다.
create or replace function private.app_mcp_w_tgb_report_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  v_ws := private.app_mcp_write_gate('tgb_report_add');
  perform private.app_mcp_w_keys(p_args, array['op', 'name', 'body', 'day', 'as', 'msg', 'what', 'id', 'base_version', 'area', 'organization']);
  if coalesce(p_args ->> 'op', 'add') = 'add' and not (p_args ? 'msg') then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  return private.app_mcp_w_report_body(v_ws, 'tgb_report_add', p_args);
end
$$;
revoke all on function private.app_mcp_w_tgb_report_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_report_add(jsonb) to authenticated;

-- 사후 확인: 두 함수 모두 INVOKER·search_path 고정·authenticated만. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc p
       where p.oid in (to_regprocedure('private.app_mcp_w_report_body(uuid,text,jsonb)'), to_regprocedure('private.app_mcp_w_tgb_report_add(jsonb)'))
         and not p.prosecdef and p.proconfig = array['search_path=""']
         and has_function_privilege('authenticated', p.oid, 'execute')
         and not has_function_privilege('anon', p.oid, 'execute')
         and not has_function_privilege('service_role', p.oid, 'execute')) <> 2 then
    raise exception 'TGB_REPORT_ADD_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226050000', 'tgb_report_add', array['TGBOT 10-reports: private.app_mcp_w_report_body(uuid, text, jsonb) created (SECURITY INVOKER, empty search_path, authenticated-only execute) and the placeholder private.app_mcp_w_tgb_report_add(jsonb) replaced with the same name, signature, invoker and search_path: gate first, then one business report row in app_meetings with the same columns the app writes (existing triggers fill area, round, group and the record note), once per telegram message by a derived primary key, recent list, area tag, and organization link through app_meeting_set_links; version checks and one write log row per write; no undo or trash here; no table, column, policy, grant or other function change']);
commit;
