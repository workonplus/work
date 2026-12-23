begin;
-- TGBOT 8-capture(텔레그램 봇 '바로 넣기' 기사 링크, 설계 docs/design/tg-bot-commands.md 2.4절·10절 12번, 약속 docs/design/tg-bot-build.md 2절).
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 20261226000000_tg_bot_db(봇 연결·문지기·도구 자리) 뒤. 이 도구를 부르는 Edge(tg-bot)보다 먼저.
-- 무엇:
--  1) private.app_tgb_reading_url(text)(새, 계산만): 받은 주소 → 저장할 주소 또는 null. https만(http는 https로), 사용자 정보·포트·숫자 주소·
--     안쪽 이름(local·internal·lan·home·corp·arpa·localhost·supabase)을 거절하고, 조각(#)과 추적 꼬리(utm_*·fbclid·gclid 등)를 뗀다.
--     Edge의 _shared/news-url.ts(openArticleUrl·cleanArticleUrl)와 같은 규칙을 DB가 한 번 더 본다. 표를 읽지 않는다.
--  2) private.app_mcp_w_tgb_reading_add(jsonb)(자리 → 실제): 봇 도구 tgb_reading_add. 입력 {url, memo?}.
--     앱의 '저장한 글' 넣기와 같은 줄(app_reading_items에 작업공간·주소·사이트만 넣기 — 원문 사본은 넣지 않는다, 저장한 글 화면이 열릴 때 기존 길이 채운다).
--     같은 주소(추적 꼬리·www·끝 '/'를 뗀 값)가 이미 있으면 새로 만들지 않고 그 줄을 돌려준다. memo가 있으면 그 줄의 메모(app_memos, 종류 reading)로
--     붙이되 같은 글의 메모가 이미 있으면 다시 붙이지 않는다(다시 보내도 한 번). 서버가 그 주소를 열지 않는다.
-- 권한: 둘 다 SECURITY INVOKER·search_path ''·authenticated만 실행. 줄 넣기는 부른 사람의 기존 주인 정책(RLS)과 기존 칸 단위 권한 그대로 —
--     새 표 권한·정책·DEFINER 없음. 첫 줄 문지기(private.app_mcp_write_gate)가 봇 연결·쓰기 스위치·끊김·상한을 본다. 쓰기 기록 1행(내용 없음).
-- 안 하는 것: 표·칸·정책·기존 줄 변경, 다른 도구 함수·문지기·묶음 갈래(app_mcp_write_ext*) 변경, 요청 전 함수 허용 목록 변경.
-- 짝 파일: docs/20261226030000_tg_bot_reading_add.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226030000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261226000000' and name = 'tg_bot_db') <> 1
     or to_regclass('public.app_reading_items') is null
     or to_regclass('public.app_memos') is null
     -- 도구 자리: 2-db가 만든 NOT_READY 자리여야 한다(INVOKER, 아직 표를 만지지 않음).
     or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.app_mcp_w_tgb_reading_add(jsonb)')
         and not p.prosecdef and p.prosrc ~ 'NOT_READY' and p.prosrc !~ 'app_reading_items')
     or to_regprocedure('private.app_tgb_reading_url(text)') is not null
     or to_regprocedure('private.app_mcp_write_gate(text)') is null
     or to_regprocedure('private.app_mcp_w_keys(jsonb,text[])') is null
     or to_regprocedure('private.app_mcp_w_text(jsonb,text,integer,boolean)') is null
     or to_regprocedure('private.app_mcp_write_note(uuid,text,text,uuid,date,text,jsonb,integer,integer,timestamptz)') is null
     -- 묶음 갈래가 이 도구 이름을 알고 있어야 한다.
     or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.app_mcp_write_ext(text,jsonb)') and p.prosrc ~ 'app_mcp_w_tgb_reading_add')
     -- 쓰기 기록 표가 이 도구·종류·동작을 받아야 한다.
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_mcp_write_log') and c.contype = 'c' and c.convalidated
         and ((c.conname = 'app_mcp_write_log_tool_check' and pg_get_constraintdef(c.oid) ~ '''tgb_reading_add''')
           or (c.conname = 'app_mcp_write_log_kind_check' and pg_get_constraintdef(c.oid) ~ '''reading''')
           or (c.conname = 'app_mcp_write_log_action_check' and pg_get_constraintdef(c.oid) ~ '''create''' and pg_get_constraintdef(c.oid) ~ '''append'''
               and pg_get_constraintdef(c.oid) ~ '''read'''))) <> 3
     -- 저장한 글: 주인 정책·휴지통 숨김 정책·같은 주소 한 줄 제약이 그대로여야 한다.
     or (select count(*) from pg_class c where c.oid in (to_regclass('public.app_reading_items'), to_regclass('public.app_memos')) and c.relrowsecurity) <> 2
     or (select count(*) from pg_policy p where p.polrelid = to_regclass('public.app_reading_items') and p.polname in ('reading_items_owner_all', 'app_reading_items_trash_hidden')) <> 2
     or (select count(*) from pg_constraint c where c.conrelid = to_regclass('public.app_reading_items') and c.conname = 'app_reading_items_url_unique' and c.contype = 'u') <> 1 then
    raise exception 'TGB_READING_ADD_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 주소 다듬기(계산만). 저장할 수 없는 주소는 null.
create function private.app_tgb_reading_url(p_url text)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v text;
  v_host text;
  v_rest text;
begin
  if p_url is null or pg_catalog.char_length(p_url) > 2000 or p_url ~ '[[:space:][:cntrl:]]' then
    return null;
  end if;
  v := pg_catalog.regexp_replace(p_url, '^http://', 'https://', 'i');
  v_host := pg_catalog.lower(pg_catalog.substring(v, '^[Hh][Tt][Tt][Pp][Ss]://([^/?#]+)'));
  -- 호스트는 점으로 이은 이름만(사용자 정보 '@'·포트 ':'·IPv6 '['가 들어 있으면 여기서 떨어진다). 숫자·16진 주소와 안쪽 이름은 거절.
  if v_host is null
     or v_host !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
     or v_host ~ '^[0-9.]+$'
     or v_host ~ '^(0x[0-9a-f]*|[0-9]+)(\.(0x[0-9a-f]*|[0-9]+))*$'
     or v_host ~ '(^|\.)(local|localhost|internal|intranet|lan|home|corp|arpa|supabase\.co|supabase\.in|supabase\.net|supabase\.com)$' then
    return null;
  end if;
  v_rest := pg_catalog.substring(v, '^[^:]+://[^/?#]+(.*)$');
  v_rest := pg_catalog.regexp_replace(v_rest, '#.*$', '');
  v_rest := pg_catalog.regexp_replace(v_rest, '([?&])(utm_[a-z]+|fbclid|gclid|dclid|msclkid|igshid|mc_cid|mc_eid|ref|ref_src|cmpid|from)=[^&]*', '\1', 'gi');
  v_rest := pg_catalog.regexp_replace(v_rest, '&{2,}', '&', 'g');
  v_rest := pg_catalog.regexp_replace(v_rest, '\?&', '?');
  v_rest := pg_catalog.regexp_replace(v_rest, '[?&]$', '');
  if v_rest !~ '^/' then
    v_rest := '/' || v_rest;
  end if;
  v := 'https://' || v_host || v_rest;
  if pg_catalog.char_length(v) > 2000 then
    return null;
  end if;
  return v;
end
$$;
revoke all on function private.app_tgb_reading_url(text) from public, anon, service_role;
grant execute on function private.app_tgb_reading_url(text) to authenticated;

-- 2) 봇 도구 tgb_reading_add: 저장한 글에 넣기(이미 있으면 그 줄) + 메모 붙이기.
create or replace function private.app_mcp_w_tgb_reading_add(p_args jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_url text;
  v_key text;
  v_site text;
  v_memo text;
  v_id uuid;
  v_title text;
  v_after timestamptz;
  v_created boolean := false;
  v_memo_added boolean := false;
begin
  perform private.app_mcp_w_keys(p_args, array['url', 'memo']);
  v_ws := private.app_mcp_write_gate('tgb_reading_add');
  v_url := private.app_tgb_reading_url(private.app_mcp_w_text(p_args, 'url', 2000, false));
  v_memo := private.app_mcp_w_text(p_args, 'memo', 4000, true);
  if v_url is null then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  -- 같은 글인지: 스킴·www·끝 '/'를 뗀 값으로 견준다. 휴지통에 든 줄은 숨김 정책 때문에 보이지 않는다(다시 넣으면 기존 트리거가 그 줄을 치운다 — 앱과 같음).
  v_key := pg_catalog.regexp_replace(pg_catalog.regexp_replace(v_url, '^https://(www\.)?', ''), '/+(\?|$)', '\1');
  select r.id, r.title, r.site, r.updated_at into v_id, v_title, v_site, v_after
    from public.app_reading_items r
   where r.workspace_id = v_ws and r.url is not null
     and (r.url = v_url
       or pg_catalog.regexp_replace(pg_catalog.regexp_replace(private.app_tgb_reading_url(r.url), '^https://(www\.)?', ''), '/+(\?|$)', '\1') = v_key)
   order by r.saved_at
   limit 1;
  if v_id is null then
    v_site := pg_catalog.left(pg_catalog.regexp_replace(pg_catalog.substring(v_url, '^https://([^/?#]+)'), '^www\.', ''), 120);
    begin
      insert into public.app_reading_items (workspace_id, url, site)
      values (v_ws, v_url, v_site)
      returning id, updated_at into v_id, v_after;
      v_created := true;
    exception when unique_violation then
      -- 같은 순간에 다른 곳에서 같은 주소를 넣었다 → 그 줄을 쓴다.
      select r.id, r.title, r.site, r.updated_at into v_id, v_title, v_site, v_after
        from public.app_reading_items r where r.workspace_id = v_ws and r.url = v_url;
      if v_id is null then
        raise exception using errcode = '40001', message = 'CHANGED';
      end if;
    end;
  end if;
  if v_memo is not null and not exists (
       select 1 from public.app_memos m
        where m.workspace_id = v_ws and m.target_type = 'reading' and m.target_id = v_id and m.body = v_memo) then
    insert into public.app_memos (workspace_id, target_type, target_id, target_title, body)
    values (v_ws, 'reading', v_id, nullif(pg_catalog.btrim(pg_catalog.left(coalesce(v_title, v_site, ''), 300)), ''), v_memo);
    v_memo_added := true;
  end if;
  perform private.app_mcp_write_note(v_ws, 'tgb_reading_add', 'reading', v_id, null,
    case when v_created then 'create' when v_memo_added then 'append' else 'read' end,
    null, null, case when v_memo_added then pg_catalog.char_length(v_memo) else null end, v_after);
  return pg_catalog.jsonb_build_object('result', pg_catalog.jsonb_build_object('ok', true, 'kind', 'reading', 'id', v_id, 'version', v_after,
    'action', case when v_created then 'create' when v_memo_added then 'append' else 'read' end,
    'created', v_created, 'title', v_title, 'site', v_site,
    'memo_added', case when v_memo is null then null else v_memo_added end));
end
$$;
revoke all on function private.app_mcp_w_tgb_reading_add(jsonb) from public, anon, service_role;
grant execute on function private.app_mcp_w_tgb_reading_add(jsonb) to authenticated;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226030000', 'tg_bot_reading_add', array['TGBOT 8-capture: private.app_mcp_w_tgb_reading_add(jsonb) replaces the NOT_READY slot of the bot tool tgb_reading_add (security invoker, empty search_path, write gate first, authenticated only): adds one saved-post row (app_reading_items workspace, url, site) through the caller owner policy like the app, returns the existing row when the same address (tracking tail, www and trailing slash removed) is already saved, optionally attaches one memo (app_memos reading) once, one write-log row without content, never fetches the address; new immutable invoker helper private.app_tgb_reading_url(text) refuses non-https, userinfo, port, numeric and internal hosts and strips fragment and tracking parameters; no table, column, policy, grant on existing objects or definer change']);
commit;
