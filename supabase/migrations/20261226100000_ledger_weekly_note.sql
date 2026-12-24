begin;
-- LEDGER-주간점검노트(요청 4505번, 2026-12-23 사용자 결정 '(가) 매주 자동으로 생기는 노트', 설계 docs/design/ledger-weekly-note.md 6절):
-- 원장이 얼마나 잘 쓰이는지를 주마다 숫자와 정해진 글로 노트 한 장에 적는다. AI 호출 없음. 원장 화면·메뉴·경로 없음(AGENTS.md 2절 그대로).
-- 노트에는 개수·비율·추이만 들어간다. 원장 기록의 제목·요지·상대 이름은 읽지도 적지도 않는다.
-- 하는 것:
--   1) 운영자 기능 키 'ledger_weekly'를 허용 표 키 검사에 더한다(#5082 `20261225020000_slim_users_ai_off`와 봇 DB 뒤의 키 25개 그대로 — ai_on·full_app 포함, 하나도 빼지 않음). **허용 행은 넣지 않는다** — 켜기는 따로(SQL 한 줄, PR 글 '켜는 법').
--   2) 함수 4개(모두 private, SECURITY INVOKER, search_path 고정, 실행권 없음 — 예약만 부름):
--      · app_ledger_weekly_numbers(작업공간, 주 시작 일요일) → 숫자만 든 묶음(새 기록·종류별·출처 없음·대체·출처만 더함·Claude 읽기·앱 AI 부른 횟수)
--      · app_ledger_weekly_lines(작업공간, 주)   → 노트 글 줄들(결론 한 문장, 쌓인 기록, AI가 읽은 정도, 8주 추이, 바꿀 점). '## '로 시작하는 줄은 소제목
--      · app_ledger_weekly_note(작업공간, 주)    → 그 주 노트 하나 만들기. 이미 있으면 새로 만들지 않는다(두 번 돌아도 하나).
--          사람이 고친 노트(본문·제목이 우리가 쓴 것과 다름)와 휴지통에 든 노트는 건드리지 않는다. 손대지 않은 노트만 숫자가 달라졌을 때 다시 쓴다.
--        운영자 전용: 허용 표에 'ledger_weekly' 줄이 있고 **전체 기능 작업공간(public.app_workspace_is_full)** 일 때만 만든다. 둘 중 하나라도 아니면 'off'.
--      · app_ledger_weekly_run()                 → 허용 표에 'ledger_weekly'가 켜진 작업공간마다 '지난 주(일~토, 서울)' 노트를 만든다. 켜진 곳이 없으면 아무 일도 안 한다.
--   3) 예약 1개 'web2_ledger_weekly_note'(UTC '37 21 * * 6' = 서울 일요일 06:37, 다른 예약 7·13·22·27·43·53분과 겹치지 않음) = select private.app_ledger_weekly_run()
--   4) schema_migrations 기록 1행.
-- 규칙: 주 = 일요일 00:00 ~ 토요일 24:00(서울). 제목 = '원장 점검 M월 D일~D일'. 폴더 = 맨 위 '원장 점검'(지난 점검 노트가 든 폴더가 있으면 그 폴더, 없으면 이름으로 찾고, 없으면 만든다).
--       노트 날짜(occurred_at) = 그 주 다음 일요일 06:00(서울). 표시 = metadata.ledger_weekly {week, md5}.
-- 안 하는 것: 원장 표·읽기 기록 표·노트 표의 구조·정책·권한 변경, 기존 허용 행 변경, 다른 예약 변경, rtw_* 객체, cron.timezone 변경, 새 표.
-- 적용 차례: 20261225020000_slim_users_ai_off(#5082) → 이 파일. 그 기록이 없거나 키 목록이 25개가 아니면 멈춘다.
--   봇 DB(20261226000000_tg_bot_db~)도 같은 키 검사를 다시 만든다. 둘 중 **나중에 적용되는 쪽**이 먼저 들어간 쪽의 키를 목록에 넣어 다시 맞춰야 한다
--   (봇 DB `20261226000000_tg_bot_db`가 먼저 적용돼 'tg_bot'이 든 25개를 기대한다).
-- 적용: 승인형 DB workflow(apply·dry-run). 되돌리기(rollback)는 SQL Editor(폰 경로 C) — 승인형 rollback 모드는 cron 문을 받지 않는다.
-- 짝: docs/20261226100000_ledger_weekly_note.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_operator_features in access exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226100000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261225020000' and name = 'slim_users_ai_off') <> 1
     or to_regprocedure('public.app_workspace_is_full(uuid)') is null
     or to_regnamespace('private') is null
     or to_regprocedure('cron.schedule(text,text,text)') is null
     or to_regclass('cron.job') is null
     or coalesce(current_setting('cron.timezone', true), '') not in ('GMT', 'UTC', 'Etc/UTC')
     or exists (select 1 from cron.job where jobname = 'web2_ledger_weekly_note')
     or to_regclass('public.app_operator_features') is null
     or to_regclass('public.app_notes') is null
     or to_regclass('public.app_note_folders') is null
     or to_regclass('public.app_ledger_records') is null
     or to_regclass('public.app_ledger_record_sources') is null
     or to_regclass('public.app_ledger_record_changes') is null
     or to_regclass('public.app_mcp_read_log') is null
     or to_regclass('public.app_ai_usage_events') is null
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'private' and p.proname like 'app\_ledger\_weekly\_%')
     or (select count(*) from pg_constraint where conrelid = 'public.app_operator_features'::regclass
         and conname = 'app_operator_features_feature_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''full_app''' and pg_get_constraintdef(oid) ~ '''tg_bot''' and pg_get_constraintdef(oid) ~ '''ai_on'''
         and pg_get_constraintdef(oid) !~ '''ledger_weekly'''
         and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 50) <> 1 then
    raise exception 'LEDGER_WEEKLY_PREREQUISITE_CHANGED; stop';
  end if;
  if exists (select 1 from public.app_operator_features where feature::text = 'ledger_weekly') then
    raise exception 'LEDGER_WEEKLY_ALREADY_ON; stop';
  end if;
end
$$;

-- 1) 키 목록 넓히기(앞선 키 25개 그대로, 권한·정책 아님). 허용 행은 넣지 않는다.
alter table public.app_operator_features drop constraint app_operator_features_feature_check;
alter table public.app_operator_features add constraint app_operator_features_feature_check
  check (feature in ('calls', 'telegram', 'gdrive_photos', 'files', 'dev_inbox', 'family', 'ai_no_cap', 'arsenal', 'outside', 'ppwu_forms', 'nojo_words', 'blog', 'photo_content', 'mcp_write', 'brief_plus', 'photo_people', 'bargaining', 'tg_send', 'ledger_tidy_dry', 'ledger_tidy', 'life', 'weekly_report', 'ai_on', 'full_app', 'tg_bot', 'ledger_weekly'));

-- 2-1) 숫자만: 한 주(일요일 00:00 ~ 다음 일요일 00:00, 서울)의 개수. 글은 한 글자도 읽어 내지 않는다.
create function private.app_ledger_weekly_numbers(p_ws uuid, p_week date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $num$
  with b as (
    select (p_week::timestamp at time zone 'Asia/Seoul') as t0, ((p_week + 7)::timestamp at time zone 'Asia/Seoul') as t1
  ), r as (
    select x.id, x.kind from public.app_ledger_records x, b
     where x.workspace_id = p_ws and x.created_at >= b.t0 and x.created_at < b.t1
  ), c as (
    select y.action from public.app_ledger_record_changes y, b
     where y.workspace_id = p_ws and y.created_at >= b.t0 and y.created_at < b.t1 and y.action in ('replaced', 'source_added')
  ), m as (
    select l.result_count from public.app_mcp_read_log l, b
     where l.workspace_id = p_ws and l.called_at >= b.t0 and l.called_at < b.t1
       and l.tool in ('ledger_search', 'ledger_get') and l.status in ('ok', 'limited')
  ), a as (
    select e.feature, e.calls from public.app_ai_usage_events e
     where e.workspace_id = p_ws and e.day >= p_week and e.day < p_week + 7 and e.feature in ('ask', 'org')
  )
  select pg_catalog.jsonb_build_object(
    'new_total', (select pg_catalog.count(*) from r),
    'new_event', (select pg_catalog.count(*) from r where r.kind = 'event'),
    'new_change', (select pg_catalog.count(*) from r where r.kind = 'change'),
    'new_decision', (select pg_catalog.count(*) from r where r.kind = 'decision'),
    'new_evidence', (select pg_catalog.count(*) from r where r.kind = 'evidence'),
    'new_commitment', (select pg_catalog.count(*) from r where r.kind = 'commitment'),
    'no_source', (select pg_catalog.count(*) from r
                   where not exists (select 1 from public.app_ledger_record_sources s where s.workspace_id = p_ws and s.record_id = r.id)),
    'replaced', (select pg_catalog.count(*) from c where c.action = 'replaced'),
    'source_added', (select pg_catalog.count(*) from c where c.action = 'source_added'),
    'claude_reads', (select pg_catalog.count(*) from m),
    'claude_results', (select coalesce(pg_catalog.sum(m.result_count), 0) from m),
    'ask_calls', (select coalesce(pg_catalog.sum(a.calls), 0) from a where a.feature = 'ask'),
    'org_calls', (select coalesce(pg_catalog.sum(a.calls), 0) from a where a.feature = 'org'))
$num$;

-- 2-2) 노트 글 줄: 숫자에서 정해진 글을 만든다(AI 없음). 기준 값은 견본 값 그대로(기록 적음 5건 미만, 출처 없음 30% 초과, '변화' 45% 초과, '근거' 5건 미만) — 4주 돌려 보고 정한다.
create function private.app_ledger_weekly_lines(p_ws uuid, p_week date)
returns text[]
language plpgsql
stable
security invoker
set search_path = ''
as $lines$
declare
  n jsonb := private.app_ledger_weekly_numbers(p_ws, p_week);
  w jsonb;
  v_week date;
  v_total integer := (n ->> 'new_total')::integer;
  v_nosrc integer := (n ->> 'no_source')::integer;
  v_change integer := (n ->> 'new_change')::integer;
  v_evidence integer := (n ->> 'new_evidence')::integer;
  v_claude integer := (n ->> 'claude_reads')::integer;
  v_ask integer := (n ->> 'ask_calls')::integer;
  v_org integer := (n ->> 'org_calls')::integer;
  v_reads integer;
  v_sum integer := 0;
  v_issues text[] := '{}';
  v_sugs text[] := '{}';
  v_trend text[] := '{}';
  v_lines text[];
  v_verdict text;
begin
  v_reads := v_claude + v_ask + v_org;
  for i in 0..7 loop
    v_week := p_week - (7 - i) * 7;
    w := case when i = 7 then n else private.app_ledger_weekly_numbers(p_ws, v_week) end;
    v_sum := v_sum + (w ->> 'new_total')::integer;
    v_trend := v_trend || pg_catalog.format('%s~%s · 새 기록 %s · 출처 없음 %s · AI 읽기 %s',
      pg_catalog.to_char(v_week, 'FMMM/FMDD'), pg_catalog.to_char(v_week + 6, 'FMMM/FMDD'),
      w ->> 'new_total', w ->> 'no_source',
      (w ->> 'claude_reads')::integer + (w ->> 'ask_calls')::integer + (w ->> 'org_calls')::integer);
  end loop;

  if v_total < 5 then
    v_verdict := pg_catalog.format('새 기록이 %s건뿐이라 잘했는지 가리기 어렵습니다. AI가 원장을 읽은 것도 %s번입니다.', v_total, v_reads);
  else
    if v_nosrc::numeric / v_total > 0.30 then
      v_issues := v_issues || pg_catalog.format('새 기록 %s건 중 %s건(%s%%)이 출처가 없습니다.', v_total, v_nosrc, pg_catalog.round(100.0 * v_nosrc / v_total));
    end if;
    if v_reads = 0 then
      v_issues := v_issues || '이번 주에 AI가 원장을 한 번도 읽지 않았습니다.'::text;
    end if;
    v_verdict := case pg_catalog.cardinality(v_issues)
      when 0 then pg_catalog.format('잘했습니다. 새 기록 %s건 가운데 출처 없음은 %s건이고, AI가 원장을 %s번 읽었습니다.', v_total, v_nosrc, v_reads)
      when 1 then '대체로 잘했습니다. 다만 ' || v_issues[1]
      else '주의: 잘 못했습니다. ' || pg_catalog.array_to_string(v_issues, ' ') end;
    if v_nosrc >= 2 then
      v_sugs := v_sugs || pg_catalog.format('출처 없는 기록이 %s건입니다. 출처를 못 붙인 기록은 원장에 넣지 않고 다음 날 다시 읽게 하는 것을 권합니다.', v_nosrc);
    end if;
    if v_change::numeric / v_total > 0.45 then
      v_sugs := v_sugs || pg_catalog.format('새 기록의 %s%%가 ''변화''입니다. 사소한 진행 상황은 남기지 않게 기준을 높이는 것을 권합니다.', pg_catalog.round(100.0 * v_change / v_total));
    end if;
    if v_evidence < 5 then
      v_sugs := v_sugs || pg_catalog.format('''근거'' 기록이 %s건으로 적습니다. 수치·통계가 나오는 글에서 근거를 더 남기게 하는 것을 권합니다.', v_evidence);
    end if;
  end if;
  if pg_catalog.cardinality(v_sugs) = 0 then
    v_sugs := array['이번 주는 바꿀 점이 없습니다.'];
  end if;

  v_lines := array[
    pg_catalog.to_char(p_week + 7, 'FMMM"월" FMDD"일"') || ' 일요일 아침에 자동으로 쓰임',
    v_verdict,
    '## 쌓인 기록',
    case when v_total < 5
      then pg_catalog.format('새 기록 %s건. 8주 평균은 %s건입니다.', v_total, pg_catalog.round(v_sum / 8.0))
      else pg_catalog.format('새 기록 %s건 가운데 출처 없음 %s건입니다. 옛 기록을 대신한 것은 %s건, 이미 있는 기록에 출처만 더한 것은 %s건, 8주 평균은 %s건입니다.',
             v_total, v_nosrc, n ->> 'replaced', n ->> 'source_added', pg_catalog.round(v_sum / 8.0)) end,
    pg_catalog.format('사건 %s · 변화 %s · 결정 %s · 근거 %s · 약속 %s',
      n ->> 'new_event', n ->> 'new_change', n ->> 'new_decision', n ->> 'new_evidence', n ->> 'new_commitment'),
    '## AI가 읽은 정도',
    pg_catalog.format('Claude 연결 원장 찾기 %s번(찾은 기록 %s건), 앱 AI 질문 %s번, 조직 요약 %s번입니다.', v_claude, n ->> 'claude_results', v_ask, v_org),
    '## 8주 추이'];
  v_lines := v_lines || v_trend || array['## 바꿀 점'] || v_sugs;
  return v_lines;
end
$lines$;

-- 2-3) 그 주 노트 하나. 돌려주는 말: off(허용 안 됨) / created / same(그대로) / refreshed(손대지 않은 노트를 새 숫자로) / kept(사람이 고쳤거나 휴지통 — 건드리지 않음).
create function private.app_ledger_weekly_note(p_ws uuid, p_week date)
returns text
language plpgsql
security invoker
set search_path = ''
as $note$
declare
  v_lines text[];
  v_content jsonb;
  v_raw text;
  v_md5 text;
  v_title text;
  v_folder uuid;
  v_folder_name text;
  k record;
begin
  if p_ws is null or p_week is null or pg_catalog.date_part('dow', p_week) <> 0 then
    raise exception 'LEDGER_WEEKLY_BAD_WEEK: week must start on a Sunday';
  end if;
  -- 운영자 전용(서버 확인): 전체 기능 작업공간이고 이 기능 줄이 켜져 있을 때만.
  if not public.app_workspace_is_full(p_ws)
     or not exists (select 1 from public.app_operator_features f where f.workspace_id = p_ws and f.feature = 'ledger_weekly') then
    return 'off';
  end if;
  -- 같은 작업공간·같은 주는 한 번에 하나만(동시에 두 번 불려도 노트는 하나).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ledger_weekly:' || p_ws::text || ':' || p_week::text, 0));

  v_lines := private.app_ledger_weekly_lines(p_ws, p_week);
  select pg_catalog.jsonb_agg(case when u.l like '## %'
           then pg_catalog.jsonb_build_object('type', 'heading', 'attrs', pg_catalog.jsonb_build_object('level', 2),
                  'content', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('type', 'text', 'text', pg_catalog.substr(u.l, 4))))
           else pg_catalog.jsonb_build_object('type', 'paragraph',
                  'content', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('type', 'text', 'text', u.l))) end order by u.i),
         pg_catalog.string_agg(case when u.l like '## %' then pg_catalog.substr(u.l, 4) else u.l end, E'\n' order by u.i)
    into v_content, v_raw
    from pg_catalog.unnest(v_lines) with ordinality u(l, i);
  v_md5 := pg_catalog.md5(v_content::text);
  v_title := '원장 점검 ' || pg_catalog.to_char(p_week, 'FMMM"월" FMDD"일"') || '~'
    || case when pg_catalog.date_part('month', p_week) = pg_catalog.date_part('month', p_week + 6)
         then pg_catalog.to_char(p_week + 6, 'FMDD"일"') else pg_catalog.to_char(p_week + 6, 'FMMM"월" FMDD"일"') end;

  -- 그 주 노트가 이미 있나(휴지통 포함 — 사람이 버린 노트를 다시 만들지 않는다).
  select x.id, x.deleted_at, x.title, x.doc, x.metadata into k
    from public.app_notes x
   where x.workspace_id = p_ws and x.kind = 'note' and x.metadata #>> '{ledger_weekly,week}' = p_week::text
   order by x.created_at, x.id limit 1;

  if k.id is null then
    -- 폴더: 지난 점검 노트가 든 폴더(사람이 이름을 바꾸거나 옮겼어도 그 폴더) → 맨 위 '원장 점검' → 없으면 만든다.
    select f.id, f.name into v_folder, v_folder_name
      from public.app_notes x join public.app_note_folders f on f.id::text = x.metadata ->> 'folder_id' and f.workspace_id = p_ws
     where x.workspace_id = p_ws and x.kind = 'note' and x.deleted_at is null and x.metadata ? 'ledger_weekly'
     order by x.occurred_at desc, x.id limit 1;
    if v_folder is null then
      select f.id, f.name into v_folder, v_folder_name from public.app_note_folders f
       where f.workspace_id = p_ws and f.parent_id is null and f.name = '원장 점검' order by f.created_at, f.id limit 1;
    end if;
    if v_folder is null then
      insert into public.app_note_folders (workspace_id, name) values (p_ws, '원장 점검') returning id, name into v_folder, v_folder_name;
    end if;
    insert into public.app_notes (workspace_id, kind, title, raw_text, doc, metadata, occurred_at)
    values (p_ws, 'note', v_title, v_raw,
            pg_catalog.jsonb_build_object('v', 'ed1', 'doc', pg_catalog.jsonb_build_object('type', 'doc', 'content', v_content)),
            pg_catalog.jsonb_build_object('folder_id', v_folder::text, 'folder', v_folder_name,
              'ledger_weekly', pg_catalog.jsonb_build_object('week', p_week::text, 'md5', v_md5)),
            ((p_week + 7)::timestamp + interval '6 hours') at time zone 'Asia/Seoul');
    return 'created';
  end if;

  if k.deleted_at is not null
     or k.title is distinct from v_title
     or pg_catalog.md5((k.doc -> 'doc' -> 'content')::text) is distinct from (k.metadata #>> '{ledger_weekly,md5}') then
    return 'kept';
  end if;
  if (k.metadata #>> '{ledger_weekly,md5}') = v_md5 then
    return 'same';
  end if;
  update public.app_notes
     set raw_text = v_raw,
         doc = pg_catalog.jsonb_build_object('v', 'ed1', 'doc', pg_catalog.jsonb_build_object('type', 'doc', 'content', v_content)),
         metadata = pg_catalog.jsonb_set(metadata, '{ledger_weekly,md5}', pg_catalog.to_jsonb(v_md5)),
         updated_at = pg_catalog.now()
   where id = k.id;
  return 'refreshed';
end
$note$;

-- 2-4) 예약이 부르는 것: 켜진 작업공간마다 지난 주(서울 기준, 일~토) 노트. 숫자만 돌려준다.
create function private.app_ledger_weekly_run()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $run$
declare
  v_today date := (pg_catalog.now() at time zone 'Asia/Seoul')::date;
  v_week date;
  v_ws uuid;
  v_how text;
  v_created integer := 0;
  v_refreshed integer := 0;
  v_left integer := 0;
begin
  v_week := v_today - pg_catalog.date_part('dow', v_today)::integer - 7;
  for v_ws in select f.workspace_id from public.app_operator_features f where f.feature = 'ledger_weekly' order by f.workspace_id loop
    v_how := private.app_ledger_weekly_note(v_ws, v_week);
    if v_how = 'created' then v_created := v_created + 1;
    elsif v_how = 'refreshed' then v_refreshed := v_refreshed + 1;
    else v_left := v_left + 1;
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('created', v_created, 'refreshed', v_refreshed, 'left', v_left);
end
$run$;

revoke all on function private.app_ledger_weekly_numbers(uuid, date) from public, anon, authenticated, service_role;
revoke all on function private.app_ledger_weekly_lines(uuid, date) from public, anon, authenticated, service_role;
revoke all on function private.app_ledger_weekly_note(uuid, date) from public, anon, authenticated, service_role;
revoke all on function private.app_ledger_weekly_run() from public, anon, authenticated, service_role;

-- 3) 매주 예약(서울 일요일 06:37).
select cron.schedule('web2_ledger_weekly_note', '37 21 * * 6', $cmd$select private.app_ledger_weekly_run()$cmd$);

-- 사후 확인: 함수 4개 INVOKER·search_path 고정·실행권 없음, 키 26개, 허용 행 0개, 운영자 표 권한 그대로, 예약 1개. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc p where p.oid in (
        to_regprocedure('private.app_ledger_weekly_numbers(uuid,date)'), to_regprocedure('private.app_ledger_weekly_lines(uuid,date)'),
        to_regprocedure('private.app_ledger_weekly_note(uuid,date)'), to_regprocedure('private.app_ledger_weekly_run()'))
        and not p.prosecdef and p.proconfig = array['search_path=""'] and coalesce(p.proacl::text, '') !~ '(^|[{,])='
        and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('service_role', p.oid, 'execute')) <> 4
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'private' and p.proname like 'app\_ledger\_weekly\_%') <> 4
     or not (select relrowsecurity from pg_class where oid = 'public.app_operator_features'::regclass)
     or exists (select 1 from pg_policy where polrelid = 'public.app_operator_features'::regclass)
     or has_table_privilege('authenticated', 'public.app_operator_features', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('anon', 'public.app_operator_features', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('service_role', 'public.app_operator_features', 'select,insert,update,delete,truncate,references,trigger')
     or (select count(*) from pg_constraint where conrelid = 'public.app_operator_features'::regclass
         and conname = 'app_operator_features_feature_check' and contype = 'c' and convalidated
         and pg_get_constraintdef(oid) ~ '''ledger_weekly''' and pg_get_constraintdef(oid) ~ '''full_app''' and pg_get_constraintdef(oid) ~ '''tg_bot''' and pg_get_constraintdef(oid) ~ '''ai_on'''
         and length(regexp_replace(pg_get_constraintdef(oid), '[^'']', '', 'g')) = 52) <> 1
     or exists (select 1 from public.app_operator_features where feature::text = 'ledger_weekly')
     or (select count(*) from cron.job where jobname = 'web2_ledger_weekly_note') <> 1
     or not exists (select 1 from cron.job where jobname = 'web2_ledger_weekly_note' and schedule = '37 21 * * 6' and active
                      and command = $cmd$select private.app_ledger_weekly_run()$cmd$) then
    raise exception 'LEDGER_WEEKLY_POSTCONDITION_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226100000', 'ledger_weekly_note', array['LEDGER weekly note #4505: feature check adds ledger_weekly (25 keys after slim_users_ai_off and tg_bot_db kept, no allow row); private.app_ledger_weekly_numbers/lines/note/run (security invoker, empty search_path, no execute grants; counts only, one note per workspace and week, only for full_app workspaces with the ledger_weekly row, edited or trashed notes left alone); pg_cron job web2_ledger_weekly_note weekly 21:37 UTC Saturday calling the run function; no table, policy, privilege or other job change']);
commit;
