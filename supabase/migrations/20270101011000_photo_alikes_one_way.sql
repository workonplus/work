begin;
-- DBSIZE130(요청 #3646 'DB 용량 정리', docs/qa/db-size-20261217.md 7절 ⑥): 닮은 사진 짝(A-B)을 한 줄로만 둔다.
-- 지금은 폰 앱이 A→B와 B→A를 둘 다 넣어 같은 짝이 두 줄인 것이 많다. 읽는 화면 둘(app/photo-words.js readAlikes, app/photo-alike.js)은 처음부터 방향을 안 가리고,
--   데일리룩 후보 함수(app_day_looks)는 바로 앞 20270101010000_day_looks_both_ways부터 두 방향을 다 보므로 한 줄이어도 결과가 같다. ★ 그 파일이 먼저다 — 기록이나 함수 본문이 다르면 멈춘다 ★ 폰 앱(옛 판 포함)은 고치지 않는다 — 넣을 때 트리거가 거꾸로 짝이 이미 있으면 그 줄만 조용히 건너뛴다.
-- 하는 것:
--  1) 넣기 전 트리거 하나(private.app_photo_alikes_one_way, 부른 사람 권한·빈 search_path): 거꾸로 짝이 있으면 넣지 않음.
--     방향을 뒤집어 넣지 않는다 — 폰 앱은 '내 사진 열쇠(item_key)'로 지우고 다시 넣으므로, 뒤집으면 지울 줄을 못 찾는다.
--  2) 이미 두 줄인 짝에서 옛 줄 하나를 지운다(새 줄은 남김, 점수는 어느 쪽에서 재도 같음).
-- 안 하는 것: 표·칸·색인·정책·RLS·권한 변경 없음, 다른 표·사진 자체 변경 없음, rtw 객체 없음.
-- ★ SQL Editor(폰 경로 C) 전용 ★ 승인형 DB workflow로 하면 적용 직전 표 사본(약 13MB)이 새로 생긴다. 크기는 이 뒤 docs/ops/photo-alikes-vacuum.sql 한 줄을 따로 실행해야 준다.
-- 짝: docs/20270101011000_photo_alikes_one_way.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270101011000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261211230000' and name = 'photo_looks') <> 1
     -- 두 방향을 다 읽는 데일리룩 함수가 먼저 있어야 한다(없으면 짝을 줄일 때 후보가 빠진다).
     or (select count(*) from supabase_migrations.schema_migrations where version = '20270101010000' and name = 'day_looks_both_ways') <> 1
     or not exists (select 1 from pg_catalog.pg_proc p where p.oid = to_regprocedure('public.app_day_looks(date,date,boolean)') and pg_catalog.md5(p.prosrc) = 'ae30cb7fb76265c0c8de199058aabe6e')
     or to_regclass('public.app_photo_alikes') is null
     or to_regprocedure('private.app_photo_alikes_one_way()') is not null
     or exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = to_regclass('public.app_photo_alikes') and not t.tgisinternal)
     or not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = to_regclass('public.app_photo_alikes'))
     or pg_catalog.pg_get_constraintdef((select k.oid from pg_catalog.pg_constraint k where k.conrelid = to_regclass('public.app_photo_alikes') and k.contype = 'p'))
        is distinct from 'PRIMARY KEY (workspace_id, source, item_key, kind, other_source, other_key)' then
    raise exception 'PHOTO_ALIKES_PREREQUISITE_CHANGED: already applied, day looks not both ways, key changed, trigger exists, or RLS off; stop';
  end if;
end
$$;

create function private.app_photo_alikes_one_way() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.app_photo_alikes b
      where b.workspace_id = new.workspace_id and b.source = new.other_source and b.item_key = new.other_key
        and b.kind = new.kind and b.other_source = new.source and b.other_key = new.item_key) then
    return null;
  end if;
  return new;
end
$$;
revoke all on function private.app_photo_alikes_one_way() from public, anon, authenticated, service_role;
create trigger app_photo_alikes_one_way before insert on public.app_photo_alikes
  for each row execute function private.app_photo_alikes_one_way();

do $$
declare v_total bigint; v_drop bigint; v_gone bigint; v_after bigint; v_left bigint; v_guard text;
begin
  lock table public.app_photo_alikes in share row exclusive mode;
  v_guard := pg_catalog.md5(
       (select string_agg(p.polname || ':' || p.polcmd::text || ':' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ':' || p.polroles::text, ',' order by p.polname) from pg_catalog.pg_policy p where p.polrelid = 'public.app_photo_alikes'::regclass)
       || (select c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_catalog.pg_class c where c.oid = 'public.app_photo_alikes'::regclass)
       || (select string_agg(x.attname || coalesce(x.attacl::text, ''), ',' order by x.attnum) from pg_catalog.pg_attribute x where x.attrelid = 'public.app_photo_alikes'::regclass and x.attnum > 0 and not x.attisdropped));
  select count(*) into v_total from public.app_photo_alikes;
  select count(*) into v_drop from public.app_photo_alikes a
   where exists (select 1 from public.app_photo_alikes b where b.workspace_id = a.workspace_id and b.source = a.other_source and b.item_key = a.other_key and b.kind = a.kind and b.other_source = a.source and b.other_key = a.item_key
     and (b.created_at, b.source, b.item_key) > (a.created_at, a.source, a.item_key));
  -- 지울 수는 많아야 절반이다(짝마다 한 줄).
  if v_total > 400000 or v_drop * 2 > v_total then
    raise exception 'PHOTO_ALIKES_COUNT_UNEXPECTED: rows %, to delete %; stop', v_total, v_drop;
  end if;
  delete from public.app_photo_alikes a using public.app_photo_alikes b
   where b.workspace_id = a.workspace_id and b.source = a.other_source and b.item_key = a.other_key and b.kind = a.kind and b.other_source = a.source and b.other_key = a.item_key
     and (b.created_at, b.source, b.item_key) > (a.created_at, a.source, a.item_key);
  get diagnostics v_gone = row_count;
  select count(*) into v_after from public.app_photo_alikes;
  select count(*) into v_left from public.app_photo_alikes a join public.app_photo_alikes b on b.workspace_id = a.workspace_id and b.source = a.other_source and b.item_key = a.other_key and b.kind = a.kind and b.other_source = a.source and b.other_key = a.item_key;
  if v_gone <> v_drop or v_after <> v_total - v_drop or v_left <> 0
     or v_guard is distinct from pg_catalog.md5(
       (select string_agg(p.polname || ':' || p.polcmd::text || ':' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ':' || p.polroles::text, ',' order by p.polname) from pg_catalog.pg_policy p where p.polrelid = 'public.app_photo_alikes'::regclass)
       || (select c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_catalog.pg_class c where c.oid = 'public.app_photo_alikes'::regclass)
       || (select string_agg(x.attname || coalesce(x.attacl::text, ''), ',' order by x.attnum) from pg_catalog.pg_attribute x where x.attrelid = 'public.app_photo_alikes'::regclass and x.attnum > 0 and not x.attisdropped)) then
    raise exception 'PHOTO_ALIKES_POSTCHECK_FAILED: expected %, deleted %, left %; stop', v_drop, v_gone, v_left;
  end if;
end
$$;
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270101011000', 'photo_alikes_one_way', array['DBSIZE130 #3646: keep one row per similar-photo pair in app_photo_alikes (before-insert trigger skips the reverse pair, delete existing reverse duplicates); no table, column, index, policy, RLS or privilege change']);
commit;
