begin;
-- 20270119000000_tg_archive_day_lines의 짝 되돌리기(SQL Editor 새 창). 새 함수를 지우고 방 함수 셋을 앞 판 원문으로 돌린다. 자료는 바꾸지 않는다.
-- 되돌린 뒤 화면은 새 날의 수집함 줄 없이 이미 만든 요약만 보인다. 그사이 정한 폴더·보관·고정과 새로 뽑은 '기다리는 것' 줄은 남는다.
-- 'AI와 이야기하는 방' 표시와 마친 묶음 표는 칸과 함께 없어진다. 그 방에서 치운 '기다리는 것' 줄은 치운 채로 남는다. 새 Edge가 떠 있으면 약속 뽑기만 쉰다(함수 없음).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270119000000' and name = 'tg_archive_day_lines') <> 1
     or (select count(*) from pg_proc p where p.prosecdef and p.proconfig = array['search_path=""'] and ((p.oid = to_regprocedure('public.app_feed_room_touch(uuid,text,text,text,text)') and md5(p.prosrc) = 'd6a384d7388a8369850729e8df7dbb15') or (p.oid = to_regprocedure('public.app_feed_room_set(text,uuid,boolean)') and md5(p.prosrc) = '5f74df00013c748094e2374512cba0ab') or (p.oid = to_regprocedure('public.app_feed_room_pin(text,boolean)') and md5(p.prosrc) = '9c60d77631b0cf5a8f7566b7a5ae3e16'))) <> 3 then
    raise exception 'TG_ARCHIVE_DAY_LINES_ROLLBACK_BLOCKED; stop';
  end if;
end
$$;

drop function public.app_tg_archive_day_lines(date, date);
drop function public.app_tg_promise_scope(uuid, text, date, text);
drop function public.app_tg_promise_save(uuid, text, text, jsonb);
drop function public.app_feed_room_ai(text, boolean);
alter table public.app_feed_rooms drop column ai_at;
alter table public.app_feed_rooms drop column promise_batches;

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
  if not exists (select 1 from public.app_feed_items i where i.workspace_id = p_workspace and i.source = 'telegram' and i.room_key = p_room_key) then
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
    raise exception using errcode = 'P0002', message = 'TGDG_NOT_FOUND';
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
    raise exception using errcode = 'P0002', message = 'TGDG_NOT_FOUND';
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


delete from supabase_migrations.schema_migrations where version = '20270119000000' and name = 'tg_archive_day_lines';
commit;
