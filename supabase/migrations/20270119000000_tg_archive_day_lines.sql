begin;
-- TG-원문화면(요청 #5420, 설계 docs/design/tg-ai-off.md): 업무 방 AI 정리를 끈 뒤 텔레그램 소식 화면이 새 날을 수집함 원문으로 보이게 한다.
-- 무엇:
--   새 함수 public.app_tg_archive_day_lines(p_from, p_to) — 수집함(app_tg_archive_messages)의 방·날마다 한 줄: 그날 메시지 수, 마지막 글 60자, 방 이름·종류·아이디.
--     SECURITY INVOKER라 수집함의 주인 정책과 운영자 기능(telegram) 정책이 그대로 걸린다. authenticated만 실행. 한 번에 7일·1,000줄까지.
--     AI 정리 소식이 있는(지운 것 포함) 방·날은 내지 않는다(그날은 화면이 이미 만든 요약을 그대로 쓴다). 가족 방은 내지 않는다.
--     원문 글은 화면이 연 방·날만 표에서 바로 읽는다(기존 주인 읽기 권한 그대로, 새 권한 없음).
--   함수 셋을 같은 이름·인자·DEFINER·실행권으로 다시 만든다. '그 방이 있는가'를 볼 때 소식 표에 없으면 수집함도 본다(그 줄만 더함):
--     app_feed_room_touch(서버 전용) · app_feed_room_set · app_feed_room_pin(화면). 고치지 않으면 AI 정리를 끈 뒤 생긴 방은 폴더·보관·고정·뉴스방을 쓸 수 없다.
-- 안 하는 것: 표·칸·정책·표 권한·자료 변경, anon·PUBLIC 권한, app_feed_room_news·app_feed_room_day_set·app_feed_room_day_seen, rtw 객체.
-- 앞 단계: 20261201153000_tg_archive · 20261030060000_tg_room_pin · 20261115100000_news_for_all · 20261105100000_family_notes.
-- 화면보다 늦게 적용해도 된다: 함수가 없으면 화면은 지금처럼 이미 만든 요약만 보인다.
-- 짝: docs/20270119000000_tg_archive_day_lines.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270119000000')
     or (select count(*) from supabase_migrations.schema_migrations where (version = '20261201153000' and name = 'tg_archive')
           or (version = '20261030060000' and name = 'tg_room_pin') or (version = '20261115100000' and name = 'news_for_all')) <> 3
     or to_regclass('public.app_family_notes') is null
     or to_regprocedure('public.app_tg_archive_day_lines(date,date)') is not null
     or (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and ((p.oid = to_regprocedure('public.app_feed_room_touch(uuid,text,text,text,text)') and md5(p.prosrc) = 'f0ddeb64f002d5880e0d85c001d5be24') or (p.oid = to_regprocedure('public.app_feed_room_set(text,uuid,boolean)') and md5(p.prosrc) = '395118de942f59071de83c72ba6efe3c') or (p.oid = to_regprocedure('public.app_feed_room_pin(text,boolean)') and md5(p.prosrc) = '15e64676aaf8b6644b9a3c9a7a7637fb'))) <> 3 then
    raise exception 'TG_ARCHIVE_DAY_LINES_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_tg_archive_day_lines(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  out_rows jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 6 then
    raise exception using errcode = '22023', message = 'TGDG_RANGE';
  end if;
  with g as (
    select m.workspace_id, m.room_key, m.day, pg_catalog.count(*)::integer as n,
           pg_catalog.min(m.message_id) as first_id, pg_catalog.max(m.message_id) as last_id, pg_catalog.max(m.sent_at) as last_at
      from public.app_tg_archive_messages m
     where m.day between p_from and p_to
     group by m.workspace_id, m.room_key, m.day),
  fam as (
    -- 가족 방: 잊지 말기 줄의 방 표(collector-feed familyRoomTag와 같은 계산, app_feed_room_news와 같은 판정)가 있는 방.
    select r.workspace_id, r.room_key
      from (select distinct g.workspace_id, g.room_key from g) r
     where exists (select 1 from public.app_family_notes f
                    where f.workspace_id = r.workspace_id
                      and pg_catalog.starts_with(f.source_ref, 'fam:tg:' || pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(
                            pg_catalog.convert_to('family-room|' || r.workspace_id::text || '|' || r.room_key, 'UTF8')), 'hex'), 16) || ':'))),
  k as (
    select g.*
      from g
     where not exists (select 1 from fam where fam.workspace_id = g.workspace_id and fam.room_key = g.room_key)
       and not exists (select 1 from public.app_feed_items i
                        where i.workspace_id = g.workspace_id and i.source = 'telegram' and i.room_key = g.room_key and i.day = g.day)
     order by g.day desc, g.last_at desc, g.room_key
     limit 1000)
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'room_key', k.room_key, 'room_label', coalesce(r.room_label, l.room_label), 'day', k.day, 'last_at', k.last_at,
           'message_count', k.n, 'first_id', k.first_id,
           'last_text', pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(l.body, ''), '[[:space:]]+', ' ', 'g')), 60),
           'last_file', case when l.body is null then l.file_kind end,
           'chat_kind', r.chat_kind, 'chat_username', r.chat_username)
         order by k.day desc, k.last_at desc, k.room_key)
    into out_rows
    from k
    join public.app_tg_archive_messages l on l.workspace_id = k.workspace_id and l.room_key = k.room_key and l.message_id = k.last_id
    left join public.app_feed_rooms r on r.workspace_id = k.workspace_id and r.room_key = k.room_key;
  return coalesce(out_rows, '[]'::jsonb);
end
$$;

revoke all on function public.app_tg_archive_day_lines(date, date) from public, anon, authenticated, service_role;
grant execute on function public.app_tg_archive_day_lines(date, date) to authenticated;

-- 아래 셋은 앞 판 원문에서 '수집함도 본다' 줄만 더했다. 실행권은 앞 판과 같은 사람에게만 다시 준다.
create or replace function public.app_feed_room_touch(p_workspace uuid, p_room_key text, p_room_label text, p_chat_kind text, p_chat_username text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  lbl text;
  n integer;
begin
  if p_workspace is null or p_room_key is null or p_room_key !~ '^[A-Za-z0-9_.:-]{1,100}$' then
    raise exception using errcode = '22023', message = 'TGDG_ARGS';
  end if;
  lbl := pg_catalog.btrim(coalesce(p_room_label, ''));
  if lbl = '' then lbl := null;
  elsif pg_catalog.char_length(lbl) > 100 or lbl ~ '[[:cntrl:]]' then raise exception using errcode = '22023', message = 'TGDG_LABEL'; end if;
  if p_chat_kind is not null and p_chat_kind not in ('user', 'group', 'channel') then
    raise exception using errcode = '22023', message = 'TGDG_CHAT_KIND';
  end if;
  if p_chat_username is not null and p_chat_username !~ '^[A-Za-z][A-Za-z0-9_]{4,31}$' then
    raise exception using errcode = '22023', message = 'TGDG_CHAT_USERNAME';
  end if;
  if not exists (select 1 from public.app_workspaces w where w.id = p_workspace) then
    raise exception using errcode = '22023', message = 'TGDG_WORKSPACE';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_feed_rooms:' || p_workspace::text, 0));
  if not exists (select 1 from public.app_feed_items i where i.workspace_id = p_workspace and i.source = 'telegram' and i.room_key = p_room_key)
     and not exists (select 1 from public.app_tg_archive_messages m where m.workspace_id = p_workspace and m.room_key = p_room_key) then
    raise exception using errcode = 'P0002', message = 'TGDG_NO_ROOM';
  end if;
  insert into public.app_feed_rooms as r (workspace_id, room_key, room_label, chat_kind, chat_username)
  values (p_workspace, p_room_key, lbl, p_chat_kind, p_chat_username)
  on conflict (workspace_id, room_key) do update
    set room_label = coalesce(excluded.room_label, r.room_label),
        chat_kind = coalesce(excluded.chat_kind, r.chat_kind),
        chat_username = coalesce(excluded.chat_username, r.chat_username),
        updated_at = pg_catalog.now()
    where excluded.room_label is distinct from r.room_label and excluded.room_label is not null
       or excluded.chat_kind is distinct from r.chat_kind and excluded.chat_kind is not null
       or excluded.chat_username is distinct from r.chat_username and excluded.chat_username is not null;
  get diagnostics n = row_count;
  return pg_catalog.jsonb_build_object('ok', true, 'changed', n > 0);
end
$$;

revoke all on function public.app_feed_room_touch(uuid, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.app_feed_room_touch(uuid, text, text, text, text) to service_role;

create or replace function public.app_feed_room_set(p_room_key text, p_folder uuid, p_archived boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
  lbl text;
  cur public.app_feed_rooms;
  want_arch timestamptz;
  changed boolean := false;
begin
  if p_room_key is null or p_room_key !~ '^[A-Za-z0-9_.:-]{1,100}$' or p_archived is null then
    raise exception using errcode = '22023', message = 'TGDG_ARGS';
  end if;
  ws := private.app_feed_owner_workspace();
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_feed_rooms:' || ws::text, 0));
  select i.room_label into lbl from public.app_feed_items i
    where i.workspace_id = ws and i.source = 'telegram' and i.room_key = p_room_key
    order by i.occurred_at desc limit 1;
  if not found then
    -- AI 정리 소식이 한 번도 없던 방: 수집함에 글이 있으면 그 방 이름으로 받는다.
    select m.room_label into lbl from public.app_tg_archive_messages m
      where m.workspace_id = ws and m.room_key = p_room_key
      order by m.message_id desc limit 1;
    if not found then
      raise exception using errcode = 'P0002', message = 'TGDG_NOT_FOUND';
    end if;
  end if;
  if p_folder is not null and not exists (select 1 from public.app_feed_folders f where f.id = p_folder and f.workspace_id = ws) then
    raise exception using errcode = 'P0002', message = 'TGDG_NOT_FOUND';
  end if;
  select * into cur from public.app_feed_rooms r where r.workspace_id = ws and r.room_key = p_room_key;
  if not found then
    insert into public.app_feed_rooms (workspace_id, room_key, room_label, folder_id, archived_at)
    values (ws, p_room_key, lbl, p_folder, case when p_archived then pg_catalog.now() end);
    changed := p_folder is not null or p_archived;
  else
    want_arch := case when p_archived then coalesce(cur.archived_at, pg_catalog.now()) end;
    if cur.folder_id is distinct from p_folder or cur.archived_at is distinct from want_arch then
      update public.app_feed_rooms r set folder_id = p_folder, archived_at = want_arch, updated_at = pg_catalog.now()
        where r.workspace_id = ws and r.room_key = p_room_key;
      changed := true;
    end if;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'changed', changed, 'room_key', p_room_key, 'folder_id', p_folder, 'archived', p_archived);
end
$$;

revoke all on function public.app_feed_room_set(text, uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.app_feed_room_set(text, uuid, boolean) to authenticated;

create or replace function public.app_feed_room_pin(p_room_key text, p_pinned boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  ws uuid;
  lbl text;
  cur public.app_feed_rooms;
  want timestamptz;
  changed boolean := false;
begin
  if p_room_key is null or p_pinned is null or p_room_key !~ '^[A-Za-z0-9_.:-]{1,100}$' then
    raise exception using errcode = '22023', message = 'TGDG_ARGS';
  end if;
  ws := private.app_feed_owner_workspace();
  if not private.app_workspace_has_feature(ws, 'telegram') then
    raise exception using errcode = '42501', message = 'OPERATOR_FEATURE_REQUIRED';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_feed_rooms:' || ws::text, 0));
  select i.room_label into lbl from public.app_feed_items i
    where i.workspace_id = ws and i.source = 'telegram' and i.room_key = p_room_key
    order by i.occurred_at desc limit 1;
  if not found then
    -- AI 정리 소식이 한 번도 없던 방: 수집함에 글이 있으면 그 방 이름으로 받는다.
    select m.room_label into lbl from public.app_tg_archive_messages m
      where m.workspace_id = ws and m.room_key = p_room_key
      order by m.message_id desc limit 1;
    if not found then
      raise exception using errcode = 'P0002', message = 'TGDG_NOT_FOUND';
    end if;
  end if;
  select * into cur from public.app_feed_rooms r where r.workspace_id = ws and r.room_key = p_room_key;
  if p_pinned then
    if cur.archived_at is not null then
      raise exception using errcode = '22023', message = 'TGPIN_ARCHIVED';
    end if;
    want := coalesce(cur.pinned_at, pg_catalog.now());
    if cur.pinned_at is null and (select count(*) from public.app_feed_rooms r
         where r.workspace_id = ws and r.pinned_at is not null and r.archived_at is null) >= 20 then
      raise exception using errcode = '22023', message = 'TGPIN_LIMIT';
    end if;
  end if;
  if cur.room_key is null then
    if p_pinned then
      insert into public.app_feed_rooms (workspace_id, room_key, room_label, pinned_at) values (ws, p_room_key, lbl, want);
      changed := true;
    end if;
  elsif cur.pinned_at is distinct from want then
    update public.app_feed_rooms r set pinned_at = want, updated_at = pg_catalog.now()
      where r.workspace_id = ws and r.room_key = p_room_key;
    changed := true;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'changed', changed, 'room_key', p_room_key, 'pinned_at', want);
end
$$;

revoke all on function public.app_feed_room_pin(text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.app_feed_room_pin(text, boolean) to authenticated;


do $$
begin
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_tg_archive_day_lines(date,date)') and not p.prosecdef
         and p.provolatile = 's' and p.proconfig = array['search_path=""'] and md5(p.prosrc) = '590c6816f681cf98870072ff49a51e1d' and coalesce(p.proacl::text, '') !~ '(^|[{,])=')
     or not has_function_privilege('authenticated', 'public.app_tg_archive_day_lines(date,date)', 'execute')
     or has_function_privilege('anon', 'public.app_tg_archive_day_lines(date,date)', 'execute')
     or has_function_privilege('service_role', 'public.app_tg_archive_day_lines(date,date)', 'execute')
     or not has_function_privilege('service_role', 'public.app_feed_room_touch(uuid,text,text,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.app_feed_room_touch(uuid,text,text,text,text)', 'execute')
     or not has_function_privilege('authenticated', 'public.app_feed_room_set(text,uuid,boolean)', 'execute')
     or not has_function_privilege('authenticated', 'public.app_feed_room_pin(text,boolean)', 'execute')
     or (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and ((p.oid = to_regprocedure('public.app_feed_room_touch(uuid,text,text,text,text)') and md5(p.prosrc) = 'd6a384d7388a8369850729e8df7dbb15') or (p.oid = to_regprocedure('public.app_feed_room_set(text,uuid,boolean)') and md5(p.prosrc) = '5f74df00013c748094e2374512cba0ab') or (p.oid = to_regprocedure('public.app_feed_room_pin(text,boolean)') and md5(p.prosrc) = '9c60d77631b0cf5a8f7566b7a5ae3e16'))) <> 3
     or exists (select 1 from pg_proc p where p.oid in (to_regprocedure('public.app_feed_room_touch(uuid,text,text,text,text)'), to_regprocedure('public.app_feed_room_set(text,uuid,boolean)'),
          to_regprocedure('public.app_feed_room_pin(text,boolean)')) and (has_function_privilege('anon', p.oid, 'execute') or coalesce(p.proacl::text, '') ~ '(^|[{,])=')) then
    raise exception 'TG_ARCHIVE_DAY_LINES_POSTCONDITION_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270119000000', 'tg_archive_day_lines', array['TG original-message screen: SECURITY INVOKER app_tg_archive_day_lines(date,date) returns one line per room and day from the archive (count, last 60 characters) for days without AI feed items, family rooms left out, 7 days and 1000 lines at most, authenticated only; app_feed_room_touch, app_feed_room_set and app_feed_room_pin also accept rooms known only from the archive; no table, policy, grant or data change']);
commit;
