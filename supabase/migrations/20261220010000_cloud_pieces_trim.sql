begin;
-- DBSIZE130(요청 #3646 'DB 용량 정리'): 파일 목록 사본(app_cloud_items)에서 텔레그램 자동 수집 조각(글 하나 = 파일 하나)의 줄을 지운다.
-- 조각 = 구글 파일 + 이름이 숫자만인 .json + 64KB 이하 + 바로 위 폴더 이름이 달(YYYY-MM)이고 그 위 폴더가 messages.
--   Edge cloud-files/pieces.mjs와 같은 규칙이다(tests/auth-handoff/cloud-pieces-trim-db.test.mjs가 대조).
-- 원본은 사용자 드라이브에 그대로 있다. 이 SQL은 드라이브를 부르지 않고, 사본 줄만 지운다. 사람이 만든 보통 .json은 남는다.
-- 안 하는 것: 표·칸·색인·정책·RLS·권한·함수·예약 변경 없음, 다른 표 자료 변경 없음, rtw 객체 없음.
-- ★ 먼저 Edge cloud-files를 이 규칙이 든 판으로 배포한다 ★ 옛 판이면 다음 맞추기가 지운 줄을 다시 넣는다(10분 안에 쓰인 조각이 있으면 멈춤).
-- ★ SQL Editor(폰 경로 C) 전용 ★ 승인형 DB workflow로 하면 적용 직전 표 사본이 수십 MB 새로 생겨 한도(500MB)를 넘는다.
--   사본이 없는 대신 되돌리기는 '다시 훑기'다(짝 rollback). 크기는 이 뒤 docs/ops/cloud-pieces-vacuum.sql 한 줄을 따로 실행해야 준다.
-- 짝: docs/20261220010000_cloud_pieces_trim.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '180s';
-- 폴더 줄과 글 줄을 하나씩 맞춰 보는 느린 길을 막는다(줄 수에 비례하게).
set local enable_nestloop = off;

do $$
declare
  v_pieces bigint; v_spaces bigint; v_recent bigint; v_starred bigint; v_docs bigint; v_jobs bigint;
  v_total bigint; v_after bigint; v_left bigint; v_gone bigint; v_guard text;
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220010000')
     or to_regclass('public.app_cloud_items') is null
     or to_regclass('public.app_cloud_stars') is null
     or to_regclass('public.app_cloud_jobs') is null
     or not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = to_regclass('public.app_cloud_items')) then
    raise exception 'CLOUD_PIECES_PREREQUISITE_CHANGED: already applied, table missing, or RLS off; stop';
  end if;
  -- 세는 동안과 지우는 동안 다른 쓰기가 끼지 않게(읽기는 된다).
  lock table public.app_cloud_items in share row exclusive mode;
  v_guard := pg_catalog.md5(
       (select string_agg(p.polname || ':' || p.polcmd::text || ':' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ':' || p.polroles::text, ',' order by p.polname) from pg_catalog.pg_policy p where p.polrelid = 'public.app_cloud_items'::regclass)
       || (select c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_catalog.pg_class c where c.oid = 'public.app_cloud_items'::regclass));
  with dirs as materialized (
    select m.workspace_id, m.item_id from public.app_cloud_items m
    join public.app_cloud_items h on h.workspace_id = m.workspace_id and h.source = 'gd' and h.item_id = m.parent_id and h.is_folder and h.name = 'messages'
    where m.source = 'gd' and m.is_folder and m.name ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
  )
  select count(*), count(distinct i.workspace_id), count(*) filter (where i.seen_at > now() - interval '10 minutes'),
         count(*) filter (where exists (select 1 from public.app_cloud_stars s where s.workspace_id = i.workspace_id and s.source = 'gd' and s.item_id = i.item_id)),
         count(*) filter (where exists (select 1 from public.app_documents d where d.workspace_id = i.workspace_id and d.file_id = i.item_id)),
         count(*) filter (where exists (select 1 from public.app_cloud_jobs j where j.workspace_id = i.workspace_id and j.src_source = 'gd' and j.src_id = i.item_id and j.status in ('queued', 'running', 'paused')))
    into v_pieces, v_spaces, v_recent, v_starred, v_docs, v_jobs
    from public.app_cloud_items i join dirs on dirs.workspace_id = i.workspace_id and dirs.item_id = i.parent_id
   where i.source = 'gd' and not i.is_folder and i.name ~ '^[0-9]{1,20}\.json$' and i.size_bytes between 0 and 65536;
  if v_pieces < 1 or v_pieces > 400000 or v_spaces <> 1 then
    raise exception 'CLOUD_PIECES_COUNT_UNEXPECTED: pieces %, workspaces %; stop', v_pieces, v_spaces;
  end if;
  if v_recent > 0 then
    raise exception 'CLOUD_PIECES_STILL_WRITTEN: % written in 10 minutes; deploy Edge cloud-files first; stop', v_recent;
  end if;
  if v_starred + v_docs + v_jobs > 0 then
    raise exception 'CLOUD_PIECES_IN_USE: starred %, library %, jobs %; stop', v_starred, v_docs, v_jobs;
  end if;
  select count(*) into v_total from public.app_cloud_items;

  with dirs as materialized (
    select m.workspace_id, m.item_id from public.app_cloud_items m
    join public.app_cloud_items h on h.workspace_id = m.workspace_id and h.source = 'gd' and h.item_id = m.parent_id and h.is_folder and h.name = 'messages'
    where m.source = 'gd' and m.is_folder and m.name ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
  )
  delete from public.app_cloud_items i using dirs
   where dirs.workspace_id = i.workspace_id and dirs.item_id = i.parent_id
     and i.source = 'gd' and not i.is_folder and i.name ~ '^[0-9]{1,20}\.json$' and i.size_bytes between 0 and 65536;
  get diagnostics v_gone = row_count;

  select count(*) into v_after from public.app_cloud_items;
  with dirs as materialized (
    select m.workspace_id, m.item_id from public.app_cloud_items m
    join public.app_cloud_items h on h.workspace_id = m.workspace_id and h.source = 'gd' and h.item_id = m.parent_id and h.is_folder and h.name = 'messages'
    where m.source = 'gd' and m.is_folder and m.name ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
  )
  select count(*) into v_left
    from public.app_cloud_items i join dirs on dirs.workspace_id = i.workspace_id and dirs.item_id = i.parent_id
   where i.source = 'gd' and not i.is_folder and i.name ~ '^[0-9]{1,20}\.json$' and i.size_bytes between 0 and 65536;
  if v_gone <> v_pieces or v_after <> v_total - v_pieces or v_left <> 0
     or v_guard is distinct from pg_catalog.md5(
       (select string_agg(p.polname || ':' || p.polcmd::text || ':' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ':' || p.polroles::text, ',' order by p.polname) from pg_catalog.pg_policy p where p.polrelid = 'public.app_cloud_items'::regclass)
       || (select c.relrowsecurity::text || coalesce(c.relacl::text, '') from pg_catalog.pg_class c where c.oid = 'public.app_cloud_items'::regclass)) then
    raise exception 'CLOUD_PIECES_POSTCHECK_FAILED: expected %, deleted %, left %; stop', v_pieces, v_gone, v_left;
  end if;
end
$$;
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261220010000', 'cloud_pieces_trim', array['DBSIZE130 #3646: delete auto-collected telegram piece rows (numeric .json up to 64KB under messages/YYYY-MM, gd) from the app_cloud_items list copy; Drive files untouched; no table, index, policy, RLS, privilege or function change']);
commit;
