begin;
-- 요청(파일 화면의 큰 폴더가 느림): 큰 드라이브 폴더의 첫 쪽(app_cloud_list_page)을 가볍게. 답의 모양·차례·개수·판·줄 지문·권한은 글자까지 그대로다.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지. 순서: DB만(화면·서버 함수 변경 없음).
--
-- 지금(20270102000000 뒤): 판과 개수를 내려고 그 폴더의 모든 줄을 표에서 읽는다. 줄 15,700개가 표에 흩어져 있으면 쪽 4천여 개를 하나씩 읽는다(운영 처음 4.0초).
-- 무엇:
--  1) 새 작은 표 app_cloud_folder_sums: 폴더마다 한 줄(폴더·그 밖의 파일·사진·잠긴 줄의 수와 줄 지문의 합). 큰 폴더도 한 줄만 읽으면 된다.
--  2) 트리거 셋(넣기·고치기·지우기, 문장마다 한 번) app_cloud_items → private.app_cloud_folder_sums_keep(): 그 문장이 바꾼 줄만 더하고 뺀다. 줄 쓰기와 한 트랜잭션이라 함께 남거나 함께 취소된다.
--  3) 색인 app_cloud_items_in_idx(list_at, item_id): 별표·업무 자료가 '이 폴더에 있는 줄인지'를 표를 읽지 않고 안다.
--     색인 app_documents_live_file_idx(workspace_id, file_id, id): 휴지통 아닌 자료의 파일 목록을 표를 읽지 않고 안다.
--  4) app_cloud_list_page의 1)·2)번(개수·판)만 새로 쓴다. 3)·4)번(줄 고르기·답 만들기)은 그대로다. 견주는 기준 app_cloud_list_page_plain도 그대로 둔다.
--     별표·업무 자료 표시는 합에 넣지 않고 부를 때마다 그 줄만 온전한 지문으로 바꿔 더한다(표시가 붙고 떨어지는 즉시 판이 달라지는 지금 뜻 그대로).
--  5) private.app_cloud_folder_sums_check(고침 여부): 합과 실제 줄이 다른 폴더의 수를 센다(0이어야 한다). true면 실제 줄로 다시 맞춘다. SQL로만 부른다.
-- 권한: 새 표는 RLS 켬, 화면 역할은 app_cloud_items와 같은 조건(주인의 작업공간 줄만)으로 읽기만. anon·PUBLIC·service_role 권한 없음.
--   트리거 함수만 SECURITY DEFINER(search_path 빈칸, 누구에게도 실행권 없음) — 서버 역할에 새 표 쓰기 권한을 주지 않으려고. 트리거가 부를 때만 돌고 인자가 없다.
--   목록 함수는 SECURITY INVOKER·authenticated만 그대로. 기존 표의 정책·RLS·권한은 건드리지 않는다.
-- 잠금·시간: 기존 표를 다시 쓰지 않는다(app_cloud_items·app_documents에 alter table 없음 → workflow의 표 통째 백업도 없다).
--   적용하는 동안 app_cloud_items의 쓰기만 기다린다(읽기 = 목록 열기는 기다리지 않는다). 로컬 줄 105,000에 0.3초, 디스크를 느리게(1초에 1,000번 읽기) 하고 캐시를 비운 채 0.8초.
--   색인은 CONCURRENTLY로 만들 수 없다(workflow는 begin…commit 한 묶음으로만 돈다).
-- 크기: 줄 10만·폴더 3,500개에 약 8MB(색인 6.8 + 0.4, 새 표 0.9). 줄 어림값이 200,000을 넘으면 멈춘다(20MB 안쪽).
-- 통계: ANALYZE는 workflow 규칙이 받지 않아 넣지 않았다. 새 읽기는 통계가 비어 있어도 같은 길로 가게 썼고(고유 색인 한 줄·줄마다 limit 1) 시험이 통계를 지운 채로도 읽는 양을 본다.
-- 안 하는 것: 기존 줄 값·칸·색인·정책·표 권한·다른 함수 변경 없음.
-- 짝: docs/20270105000000_cloud_folder_sums.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270105000000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20270102000000' and name = 'cloud_list_fast') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_cloud_list_page(text,text,text,boolean,integer,integer,text,text)')
           and not prosecdef and provolatile = 's' and proconfig = array['search_path=""'] and md5(prosrc) = 'd2ea02c5befbba81a60cf877b97e294e') <> 1
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.app_cloud_list_page_plain(text,text,text,boolean,integer,integer,text,text)')) is distinct from '7f17e0947dcdcff85e0fbbb4e75babe7'
     or (select count(*) from pg_attribute where attrelid = 'public.app_cloud_items'::regclass and attname in ('list_mark', 'list_at', 'list_grp', 'list_key') and attgenerated = 's' and not attisdropped) <> 4
     or (select count(*) from pg_attribute where attrelid = 'public.app_documents'::regclass and attname = 'deleted_at' and not attisdropped) <> 1
     or to_regprocedure('private.app_my_owner_workspaces()') is null
     or to_regclass('public.app_cloud_folder_sums') is not null
     or to_regclass('public.app_cloud_items_in_idx') is not null
     or to_regclass('public.app_documents_live_file_idx') is not null
     or exists (select 1 from pg_proc where pronamespace = 'private'::regnamespace and proname in ('app_cloud_folder_sums_keep', 'app_cloud_folder_sums_check'))
     or exists (select 1 from pg_trigger where tgrelid = 'public.app_cloud_items'::regclass and tgname like 'app\_cloud\_folder\_sums\_%')
     or exists (select 1 from pg_class where oid in ('public.app_cloud_items'::regclass, 'public.app_cloud_stars'::regclass, 'public.app_documents'::regclass) and not relrowsecurity)
     or (select reltuples from pg_class where oid = 'public.app_cloud_items'::regclass) > 200000 then
    raise exception 'CLOUD_FOLDER_SUMS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_cloud_folder_sums (
  workspace_id uuid not null,
  source text not null,
  parent_id text not null,
  folders integer not null,
  others integer not null,
  images integer not null,
  locked integer not null,
  mark_sum numeric not null,
  primary key (workspace_id, source, parent_id)
) with (fillfactor = 70);
alter table public.app_cloud_folder_sums enable row level security;
revoke all on table public.app_cloud_folder_sums from public, anon, authenticated, service_role;
create policy cloud_folder_sums_owner_read on public.app_cloud_folder_sums for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
grant select on table public.app_cloud_folder_sums to authenticated;

-- 줄을 쓴 문장마다 한 번: 그 문장이 바꾼 줄만 폴더별로 셈해 더하고 뺀다. 바뀐 것이 없으면(본 시각만 고친 줄) 합을 쓰지도 기다리지도 않는다.
-- 합을 고치는 동안(문장 끝 ~ commit)만 서로 차례를 기다린다: 한 upsert가 넣기·고치기 트리거를 따로 돌려 폴더를 두 번에 나눠 잡으므로, 이것이 없으면 두 문장이 서로 물린다(시험으로 확인).
create function private.app_cloud_folder_sums_keep()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_moves public.app_cloud_folder_sums[];
begin
  if tg_op = 'INSERT' then
    select pg_catalog.array_agg(row(q.workspace_id, q.source, q.parent_id, q.folders, q.others, q.images, q.locked, q.mark_sum)::public.app_cloud_folder_sums) into v_moves
      from (select n.workspace_id, n.source, coalesce(n.parent_id, '') as parent_id, pg_catalog.count(*) filter (where n.list_grp = 0) as folders, pg_catalog.count(*) filter (where n.list_grp = 1) as others,
                   pg_catalog.count(*) filter (where n.list_grp = 2) as images, pg_catalog.count(*) filter (where n.list_grp = 3) as locked, pg_catalog.sum(n.list_mark) as mark_sum
              from new_rows n where not n.trashed group by 1, 2, 3) q;
  elsif tg_op = 'UPDATE' then
    select pg_catalog.array_agg(row(q.workspace_id, q.source, q.parent_id, q.folders, q.others, q.images, q.locked, q.mark_sum)::public.app_cloud_folder_sums) into v_moves
      from (select c.workspace_id, c.source, c.parent_id, coalesce(pg_catalog.sum(c.d) filter (where c.list_grp = 0), 0) as folders, coalesce(pg_catalog.sum(c.d) filter (where c.list_grp = 1), 0) as others,
                   coalesce(pg_catalog.sum(c.d) filter (where c.list_grp = 2), 0) as images, coalesce(pg_catalog.sum(c.d) filter (where c.list_grp = 3), 0) as locked, pg_catalog.sum(c.d * c.list_mark::numeric) as mark_sum
              from (select n.workspace_id, n.source, coalesce(n.parent_id, '') as parent_id, n.list_grp, n.list_mark, 1 as d from new_rows n where not n.trashed
                    union all
                    select o.workspace_id, o.source, coalesce(o.parent_id, ''), o.list_grp, o.list_mark, -1 from old_rows o where not o.trashed) c
             group by 1, 2, 3) q
     where q.folders <> 0 or q.others <> 0 or q.images <> 0 or q.locked <> 0 or q.mark_sum <> 0;
  else
    select pg_catalog.array_agg(row(q.workspace_id, q.source, q.parent_id, - q.folders, - q.others, - q.images, - q.locked, - q.mark_sum)::public.app_cloud_folder_sums) into v_moves
      from (select o.workspace_id, o.source, coalesce(o.parent_id, '') as parent_id, pg_catalog.count(*) filter (where o.list_grp = 0) as folders, pg_catalog.count(*) filter (where o.list_grp = 1) as others,
                   pg_catalog.count(*) filter (where o.list_grp = 2) as images, pg_catalog.count(*) filter (where o.list_grp = 3) as locked, pg_catalog.sum(o.list_mark) as mark_sum
              from old_rows o where not o.trashed group by 1, 2, 3) q;
  end if;
  if v_moves is null then
    return null;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('app_cloud_folder_sums', 0));
  insert into public.app_cloud_folder_sums as s (workspace_id, source, parent_id, folders, others, images, locked, mark_sum)
  select m.workspace_id, m.source, m.parent_id, m.folders, m.others, m.images, m.locked, m.mark_sum from pg_catalog.unnest(v_moves) m
  on conflict (workspace_id, source, parent_id) do update
    set folders = s.folders + excluded.folders, others = s.others + excluded.others, images = s.images + excluded.images, locked = s.locked + excluded.locked,
        mark_sum = s.mark_sum + excluded.mark_sum
    where s.workspace_id = excluded.workspace_id;
  -- 줄이 하나도 남지 않은 폴더의 합 줄은 지운다(작업공간이 통째로 지워질 때도 남는 것이 없다).
  delete from public.app_cloud_folder_sums s
   using pg_catalog.unnest(v_moves) m
   where s.workspace_id = m.workspace_id and s.source = m.source and s.parent_id = m.parent_id
     and s.folders = 0 and s.others = 0 and s.images = 0 and s.locked = 0 and s.mark_sum = 0;
  return null;
end
$$;

-- 어긋남 스스로 확인: 합과 실제 줄이 다른 폴더의 수(0이어야 한다). true로 부르면 쓰기를 잠깐 막고 실제 줄로 다시 맞춘 뒤, 고치기 전에 다르던 수를 준다. SQL로만(화면·서버 역할 실행권 없음).
create function private.app_cloud_folder_sums_check(p_fix boolean)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bad bigint;
begin
  if p_fix then
    lock table public.app_cloud_items in share row exclusive mode;
  end if;
  select pg_catalog.count(*) into v_bad
    from (select i.workspace_id, i.source, coalesce(i.parent_id, '') as parent_id, pg_catalog.count(*) filter (where i.list_grp = 0) as folders, pg_catalog.count(*) filter (where i.list_grp = 1) as others,
                 pg_catalog.count(*) filter (where i.list_grp = 2) as images, pg_catalog.count(*) filter (where i.list_grp = 3) as locked, pg_catalog.sum(i.list_mark) as mark_sum
            from public.app_cloud_items i where not i.trashed group by 1, 2, 3) r
    full join public.app_cloud_folder_sums s on s.workspace_id = r.workspace_id and s.source = r.source and s.parent_id = r.parent_id
   where (r.folders, r.others, r.images, r.locked, r.mark_sum) is distinct from (s.folders::bigint, s.others::bigint, s.images::bigint, s.locked::bigint, s.mark_sum);
  if p_fix and v_bad > 0 then
    delete from public.app_cloud_folder_sums s where s.parent_id is not null;
    insert into public.app_cloud_folder_sums (workspace_id, source, parent_id, folders, others, images, locked, mark_sum)
    select i.workspace_id, i.source, coalesce(i.parent_id, ''), pg_catalog.count(*) filter (where i.list_grp = 0), pg_catalog.count(*) filter (where i.list_grp = 1),
           pg_catalog.count(*) filter (where i.list_grp = 2), pg_catalog.count(*) filter (where i.list_grp = 3), pg_catalog.sum(i.list_mark)
      from public.app_cloud_items i where not i.trashed group by 1, 2, 3;
  end if;
  return v_bad;
end
$$;

-- 여기부터 끝(commit)까지 이 표의 쓰기만 기다린다. 읽기(목록 열기)는 기다리지 않는다.
lock table public.app_cloud_items in share row exclusive mode;

insert into public.app_cloud_folder_sums (workspace_id, source, parent_id, folders, others, images, locked, mark_sum)
select i.workspace_id, i.source, coalesce(i.parent_id, ''), pg_catalog.count(*) filter (where i.list_grp = 0), pg_catalog.count(*) filter (where i.list_grp = 1),
       pg_catalog.count(*) filter (where i.list_grp = 2), pg_catalog.count(*) filter (where i.list_grp = 3), pg_catalog.sum(i.list_mark)
  from public.app_cloud_items i where not i.trashed group by 1, 2, 3 order by 1, 2, 3;

create trigger app_cloud_folder_sums_ins after insert on public.app_cloud_items
  referencing new table as new_rows for each statement execute function private.app_cloud_folder_sums_keep();
create trigger app_cloud_folder_sums_upd after update on public.app_cloud_items
  referencing old table as old_rows new table as new_rows for each statement execute function private.app_cloud_folder_sums_keep();
create trigger app_cloud_folder_sums_del after delete on public.app_cloud_items
  referencing old table as old_rows for each statement execute function private.app_cloud_folder_sums_keep();

create index app_cloud_items_in_idx on public.app_cloud_items (list_at, item_id) where not trashed;
create index app_documents_live_file_idx on public.app_documents (workspace_id, file_id, id) where file_id is not null and deleted_at is null;

create or replace function public.app_cloud_list_page(p_source text, p_parent_id text, p_sort text, p_desc boolean, p_offset integer, p_limit integer, p_stamp text, p_known text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_mine uuid[];
  v_ws uuid;
  v_at bigint;
  v_stars text[];
  -- 맨 위(부모 없음)는 빈 글자 자리로 본다. 빈 글자로 물은 것은 예전처럼 아무 줄도 아니다(부모 id는 빈칸을 못 가진다).
  v_parent text := case when p_parent_id is null then '' when p_parent_id = '' then ' ' else p_parent_id end;
  v_n bigint; v_folders bigint; v_files bigint; v_images bigint; v_locked bigint;
  v_sum numeric; v_fix numeric;
  v_stamp text; v_mode text; v_lim bigint;
  v_start bigint[]; v_count bigint[];
  v_off bigint; v_take bigint;
  v_rows jsonb[] := '{}'; v_part jsonb[];
  v_out jsonb;
begin
  if p_source is null or p_source not in ('od', 'gd') or p_sort is null or p_sort not in ('name', 'modified', 'size', 'kind') or p_desc is null then
    raise exception using errcode = '22023', message = 'CLOUD_PAGE_BAD_REQUEST';
  end if;
  if p_offset is null or p_offset < 0 or p_limit is null or p_limit < 1 or p_limit > 200000 or (p_known is null and p_limit > 5000)
     or (p_known is not null and (p_offset <> 0 or pg_catalog.length(p_known) > 2200000 or p_known ~ '[^0-9a-f,]')) then
    raise exception using errcode = '22023', message = 'CLOUD_PAGE_BAD_WINDOW';
  end if;

  -- 읽는 줄은 정책(주인의 작업공간)이 그대로 가른다. 여기서는 색인을 차례대로 읽으려고 그 작업공간 하나를 값으로 집는다.
  v_mine := array(select private.app_my_owner_workspaces());
  if pg_catalog.cardinality(v_mine) > 1 then
    -- 주인인 작업공간이 둘 이상이면(지금 규칙으로는 없다) 예전 계산 그대로.
    return public.app_cloud_list_page_plain(p_source, p_parent_id, p_sort, p_desc, p_offset, p_limit, p_stamp, p_known);
  end if;
  v_ws := v_mine[1];
  -- 폴더 자리(list_at) = 작업공간·출처·부모를 한 숫자로 줄인 것. 숫자가 우연히 겹칠 수 있어 진짜 칸도 줄마다 견준다.
  -- 그 견주기를 case 한 덩어리로 쓴 까닭: 조건 셋으로 쓰면 DB가 '거의 한 줄'로 어림해 큰 폴더에서 차례 색인 대신 통째 정렬을 고른다(잰 값은 summary·PR 본문).
  v_at := pg_catalog.hashtextextended(v_ws::text || '|' || p_source || '|' || v_parent, 0);

  v_stars := array(select s.item_id from public.app_cloud_stars s where s.workspace_id = v_ws and s.source = p_source);

  -- 1) 전체 개수와 판의 바탕 합: 줄을 쓸 때 트리거가 맞춰 둔 폴더 합 한 줄(app_cloud_folder_sums)을 읽는다. 폴더가 커도 한 줄이다.
  --    같은 질의의 같은 시점 자료라 줄과 합이 어긋나 보이지 않는다(줄 쓰기와 합 고치기가 한 트랜잭션).
  select f.folders + f.others + f.images + f.locked, f.folders, f.others + f.images, f.images, f.locked, f.mark_sum
    into v_n, v_folders, v_files, v_images, v_locked, v_sum
    from public.app_cloud_folder_sums f
   where f.workspace_id = v_ws and f.source = p_source and f.parent_id = v_parent;
  if v_n is null or v_n <= 0 then
    -- 합 줄이 없으면 빈 폴더다. 그래도 믿지 않고 그 폴더의 줄을 직접 센다(빈 폴더면 색인 한 번이고, 합이 빠졌더라도 목록이 비어 보이지 않는다).
    select pg_catalog.count(*), pg_catalog.count(*) filter (where i.list_grp = 0), pg_catalog.count(*) filter (where i.list_grp in (1, 2)),
           pg_catalog.count(*) filter (where i.list_grp = 2), pg_catalog.count(*) filter (where i.list_grp = 3), coalesce(pg_catalog.sum(i.list_mark), 0)
      into v_n, v_folders, v_files, v_images, v_locked, v_sum
      from public.app_cloud_items i
     where i.list_at = v_at and not i.trashed and (case when i.workspace_id = v_ws and i.source = p_source and (case when i.parent_id is null then '' else i.parent_id end) = v_parent then true else false end);
  end if;

  -- 2) 별표·업무 자료 표시(구글만)가 붙은 줄은 지문이 다르다: 그 줄만 온전한 지문과의 차이를 더한다. 그래서 판은 예전 계산과 글자까지 같다.
  --    표시 쪽에서 하나씩 이 폴더에 있는지 색인(app_cloud_items_in_idx)으로 묻는다 — 없으면 색인에서 끝나 표를 읽지 않는다.
  --    lateral … limit 1로 쓴 까닭: DB가 '폴더 줄을 다 읽어 맞대기'를 고르지 못하게 한다(통계가 비었거나 값 없이 짠 계획이어도 같은 길).
  v_fix := 0;
  if v_n > 0 and pg_catalog.cardinality(v_stars) > 0 then
    select coalesce(pg_catalog.sum(pg_catalog.hashtextextended(pg_catalog.concat(h.item_id, '|', h.is_folder, '|', h.mime, '|', h.size_bytes, '|', extract(epoch from h.modified_at), '|', h.hash, '|', true, '|',
             (select x.id from public.app_documents x where p_source = 'gd' and not h.is_folder and x.workspace_id = v_ws and x.file_id = h.item_id order by x.id limit 1), '|', h.name), 0)::numeric - h.list_mark), 0)
      into v_fix
      from pg_catalog.unnest(v_stars) u(x)
     cross join lateral (
            select i.item_id, i.name, i.is_folder, i.mime, i.size_bytes, i.modified_at, i.hash, i.list_mark
              from public.app_cloud_items i
             where i.list_at = v_at and i.item_id = u.x and not i.trashed and (case when i.workspace_id = v_ws and i.source = p_source and (case when i.parent_id is null then '' else i.parent_id end) = v_parent then true else false end)
             limit 1) h;
  end if;
  if p_source = 'gd' and v_n > 200 then
    -- 큰 폴더: 자료 쪽에서(자료 목록은 색인 app_documents_live_file_idx 차례로).
    select v_fix + coalesce(pg_catalog.sum(pg_catalog.hashtextextended(pg_catalog.concat(h.item_id, '|', h.is_folder, '|', h.mime, '|', h.size_bytes, '|', extract(epoch from h.modified_at), '|', h.hash, '|', false, '|', q.id, '|', h.name), 0)::numeric - h.list_mark), 0)
      into v_fix
      from (select distinct on (x.file_id) x.file_id, x.id
              from public.app_documents x
             where x.workspace_id = v_ws and x.file_id is not null
             order by x.file_id, x.id) q
     cross join lateral (
            select i.item_id, i.name, i.is_folder, i.mime, i.size_bytes, i.modified_at, i.hash, i.list_mark
              from public.app_cloud_items i
             where i.list_at = v_at and i.item_id = q.file_id and not i.trashed and (case when i.workspace_id = v_ws and i.source = 'gd' and (case when i.parent_id is null then '' else i.parent_id end) = v_parent then true else false end)
             limit 1) h
     where not h.is_folder and h.item_id not in (select u.x from pg_catalog.unnest(v_stars) u(x));
  elsif p_source = 'gd' and v_n > 0 then
    -- 작은 폴더(한 쪽에 다 담기는 크기): 어차피 읽을 줄이라 폴더 줄 쪽에서.
    select v_fix + coalesce(pg_catalog.sum(pg_catalog.hashtextextended(pg_catalog.concat(h.item_id, '|', h.is_folder, '|', h.mime, '|', h.size_bytes, '|', extract(epoch from h.modified_at), '|', h.hash, '|', false, '|', d.id, '|', h.name), 0)::numeric - h.list_mark), 0)
      into v_fix
      from public.app_cloud_items h
     cross join lateral (select x.id from public.app_documents x where x.workspace_id = v_ws and x.file_id = h.item_id order by x.id limit 1) d
     where h.list_at = v_at and not h.trashed and (case when h.workspace_id = v_ws and h.source = 'gd' and (case when h.parent_id is null then '' else h.parent_id end) = v_parent then true else false end)
       and not h.is_folder and h.item_id not in (select u.x from pg_catalog.unnest(v_stars) u(x));
  end if;

  v_stamp := v_n::text || '.' || pg_catalog.right(pg_catalog.md5((v_sum + v_fix)::text), 16);
  -- 첫 쪽은 폴더를 모두 담는다(나무·정한 폴더 차례가 폴더 전부를 본다). 폴더가 2,000개를 넘으면 거기까지.
  v_lim := case when p_offset = 0 then greatest(p_limit, least(v_folders, 2000)) else p_limit end;
  v_mode := case when p_known is not null then case when v_stamp is not distinct from p_stamp then 'same' else 'delta' end
                 when p_offset > 0 and v_stamp is distinct from p_stamp then 'changed' else 'rows' end;

  -- 3) 창에 걸리는 묶음만, 묶음마다 필요한 자리만 읽는다.
  --    차례: 묶음(폴더 → 그 밖의 파일 → 사진 → 잠긴 줄) 안에서 고른 정렬, 같으면 이름 차례(list_key), 그래도 같으면 id.
  if v_mode in ('rows', 'delta') then
    v_start := array[0, v_folders, v_folders + v_files - v_images, v_folders + v_files];
    v_count := array[v_folders, v_files - v_images, v_images, v_locked];
    for g in 0..3 loop
      v_off := greatest(p_offset - v_start[g + 1], 0);
      v_take := least(v_start[g + 1] + v_count[g + 1], p_offset + v_lim) - greatest(v_start[g + 1], p_offset);
      continue when v_take <= 0;
      if p_sort = 'name' and p_desc then
        -- 이름 거꾸로: 이름 차례 색인을 뒤에서부터 필요한 만큼만.
        select coalesce(pg_catalog.array_agg(q.j order by q.rn), '{}') into v_part
          from (
            select t.rn, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('item_id', t.item_id, 'name', t.name,
                'is_folder', case when t.is_folder then true end, 'mime', t.mime, 'size_bytes', t.size_bytes, 'modified_at', t.modified_at, 'hash', t.hash,
                'starred', case when t.starred then true end, 'library_doc_id', d.id,
                'h', pg_catalog.right('0000000000' || pg_catalog.to_hex(case when not t.starred and d.id is null then t.list_mark else
                  pg_catalog.hashtextextended(pg_catalog.concat(t.item_id, '|', t.is_folder, '|', t.mime, '|', t.size_bytes, '|', extract(epoch from t.modified_at), '|', t.hash, '|', t.starred, '|', d.id, '|', t.name), 0) end), 10))) as j
              from (
                select p.*, pg_catalog.row_number() over () as rn, p.item_id in (select u.x from pg_catalog.unnest(v_stars) u(x)) as starred
                  from (
                    select i.workspace_id, i.item_id, i.name, i.is_folder, i.mime, i.size_bytes, i.modified_at, i.hash, i.list_mark
                      from public.app_cloud_items i
                     where i.list_at = v_at and not i.trashed and (case when i.workspace_id = v_ws and i.source = p_source and (case when i.parent_id is null then '' else i.parent_id end) = v_parent then true else false end) and i.list_grp = g
                     order by i.list_key desc, i.item_id collate ucs_basic desc
                    offset v_off limit v_take
                  ) p
              ) t
              left join lateral (select x.id from public.app_documents x
                                  where p_source = 'gd' and not t.is_folder and x.workspace_id = t.workspace_id and x.file_id = t.item_id
                                  order by x.id limit 1) d on true
          ) q;
      elsif p_sort = 'name' or (p_sort = 'kind' and g in (0, 2)) then
        -- 이름 차례: 색인을 앞에서부터 필요한 만큼만. 종류 정렬의 폴더·사진 묶음은 종류가 하나뿐이라 이름 차례와 같다.
        select coalesce(pg_catalog.array_agg(q.j order by q.rn), '{}') into v_part
          from (
            select t.rn, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('item_id', t.item_id, 'name', t.name,
                'is_folder', case when t.is_folder then true end, 'mime', t.mime, 'size_bytes', t.size_bytes, 'modified_at', t.modified_at, 'hash', t.hash,
                'starred', case when t.starred then true end, 'library_doc_id', d.id,
                'h', pg_catalog.right('0000000000' || pg_catalog.to_hex(case when not t.starred and d.id is null then t.list_mark else
                  pg_catalog.hashtextextended(pg_catalog.concat(t.item_id, '|', t.is_folder, '|', t.mime, '|', t.size_bytes, '|', extract(epoch from t.modified_at), '|', t.hash, '|', t.starred, '|', d.id, '|', t.name), 0) end), 10))) as j
              from (
                select p.*, pg_catalog.row_number() over () as rn, p.item_id in (select u.x from pg_catalog.unnest(v_stars) u(x)) as starred
                  from (
                    select i.workspace_id, i.item_id, i.name, i.is_folder, i.mime, i.size_bytes, i.modified_at, i.hash, i.list_mark
                      from public.app_cloud_items i
                     where i.list_at = v_at and not i.trashed and (case when i.workspace_id = v_ws and i.source = p_source and (case when i.parent_id is null then '' else i.parent_id end) = v_parent then true else false end) and i.list_grp = g
                     order by i.list_key, i.item_id collate ucs_basic
                    offset v_off limit v_take
                  ) p
              ) t
              left join lateral (select x.id from public.app_documents x
                                  where p_source = 'gd' and not t.is_folder and x.workspace_id = t.workspace_id and x.file_id = t.item_id
                                  order by x.id limit 1) d on true
          ) q;
      else
        -- 바뀐 날·크기·종류: 이 묶음의 줄을 값으로 견주어 필요한 만큼만 고른다. 거꾸로는 값의 부호를 뒤집는다(이름 차례·id는 늘 앞에서부터 — 예전과 같다). 종류는 예전과 같은 규칙으로 여기서 계산한다.
        select coalesce(pg_catalog.array_agg(q.j order by q.rn), '{}') into v_part
          from (
            select t.rn, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('item_id', t.item_id, 'name', t.name,
                'is_folder', case when t.is_folder then true end, 'mime', t.mime, 'size_bytes', t.size_bytes, 'modified_at', t.modified_at, 'hash', t.hash,
                'starred', case when t.starred then true end, 'library_doc_id', d.id,
                'h', pg_catalog.right('0000000000' || pg_catalog.to_hex(case when not t.starred and d.id is null then t.list_mark else
                  pg_catalog.hashtextextended(pg_catalog.concat(t.item_id, '|', t.is_folder, '|', t.mime, '|', t.size_bytes, '|', extract(epoch from t.modified_at), '|', t.hash, '|', t.starred, '|', d.id, '|', t.name), 0) end), 10))) as j
              from (
                select p.*, pg_catalog.row_number() over () as rn, p.item_id in (select u.x from pg_catalog.unnest(v_stars) u(x)) as starred
                  from (
                    select q.workspace_id, q.item_id, q.name, q.is_folder, q.mime, q.size_bytes, q.modified_at, q.hash, q.list_mark
                      from (select i.workspace_id, i.item_id, i.name, i.is_folder, i.mime, i.size_bytes, i.modified_at, i.hash, i.list_mark, i.list_key,
                                   case p_sort when 'modified' then coalesce(extract(epoch from i.modified_at), 0)::numeric when 'size' then coalesce(i.size_bytes, -1)::numeric else (case
                                when i.is_folder then 0
                                when pg_catalog.lower(coalesce(i.mime, '')) like 'application/vnd.google-apps.%' then 1
                                else case (case when pg_catalog.strpos(i.name, '.') > 0 then pg_catalog.lower(pg_catalog.split_part(i.name, '.', -1)) end)
                                  when 'txt' then 2 when 'md' then 2 when 'log' then 2 when 'json' then 2 when 'xml' then 2
                                  when 'mp4' then 3 when 'mov' then 3 when 'm4v' then 3 when 'webm' then 3 when 'avi' then 3 when 'mkv' then 3
                                  when 'ppt' then 4 when 'pptx' then 4 when 'pps' then 4 when 'ppsx' then 4 when 'odp' then 4
                                  when 'jpg' then 5 when 'jpeg' then 5 when 'png' then 5 when 'gif' then 5 when 'webp' then 5 when 'heic' then 5 when 'heif' then 5 when 'bmp' then 5
                                  when 'mp3' then 6 when 'm4a' then 6 when 'wav' then 6 when 'aac' then 6 when 'ogg' then 6 when 'flac' then 6 when 'amr' then 6
                                  when 'zip' then 7 when '7z' then 7 when 'rar' then 7 when 'gz' then 7 when 'alz' then 7 when 'egg' then 7
                                  when 'doc' then 8 when 'docx' then 8 when 'dot' then 8 when 'dotx' then 8 when 'dotm' then 8 when 'odt' then 8 when 'rtf' then 8
                                  when 'html' then 9 when 'htm' then 9
                                  when 'xls' then 11 when 'xlsx' then 11 when 'xlsm' then 11 when 'ods' then 11 when 'csv' then 11
                                  when 'hwp' then 12 when 'hwpx' then 12
                                  when 'pdf' then 13
                                  else case
                                    when pg_catalog.lower(i.mime) = 'application/pdf' then 13
                                    when pg_catalog.lower(i.mime) like 'image/%' then 5
                                    when pg_catalog.lower(i.mime) like 'video/%' then 3
                                    when pg_catalog.lower(i.mime) like 'audio/%' then 6
                                    when pg_catalog.lower(i.mime) like 'text/%' then 2
                                    else 10 end
                                end end)::numeric end as v
                              from public.app_cloud_items i
                             where i.list_at = v_at and not i.trashed and (case when i.workspace_id = v_ws and i.source = p_source and (case when i.parent_id is null then '' else i.parent_id end) = v_parent then true else false end) and i.list_grp = g) q
                     order by case when p_desc then - q.v else q.v end, q.list_key, q.item_id collate ucs_basic
                    offset v_off limit v_take
                  ) p
              ) t
              left join lateral (select x.id from public.app_documents x
                                  where p_source = 'gd' and not t.is_folder and x.workspace_id = t.workspace_id and x.file_id = t.item_id
                                  order by x.id limit 1) d on true
          ) q;
      end if;
      v_rows := v_rows || v_part;
    end loop;
  end if;

  -- 4) 답의 모양은 예전과 같다. 견주기는 not in(지문은 비지 않음).
  with win as materialized (
    select u.j, u.j ->> 'h' as h, (u.o - 1)::integer as at from pg_catalog.unnest(v_rows) with ordinality u(j, o)
  ),
  known as materialized (
    select distinct k.h from pg_catalog.string_to_table(p_known, ',') k(h)
     where p_known is not null and v_mode = 'delta'
  )
  select pg_catalog.jsonb_build_object('stamp', v_stamp, 'n', pg_catalog.jsonb_build_object('folders', v_folders, 'files', v_files, 'images', v_images, 'locked', v_locked))
      || case v_mode when 'same' then '{"same": true}'::jsonb when 'changed' then '{"changed": true}'::jsonb
         else pg_catalog.jsonb_build_object('size', (select pg_catalog.count(*) from win),
           'rows', coalesce((select pg_catalog.jsonb_agg(case when v_mode = 'delta' then w.j || pg_catalog.jsonb_build_object('at', w.at) else w.j end order by w.at)
             from win w where v_mode = 'rows' or w.h not in (select k.h from known k)), '[]'::jsonb)) end
      || case when v_mode = 'delta' then pg_catalog.jsonb_build_object('gone', coalesce((select pg_catalog.jsonb_agg(k.h) from known k
             where k.h not in (select w.h from win w)), '[]'::jsonb)) else '{}'::jsonb end
    into v_out;
  return v_out;
end
$$;

revoke all on function private.app_cloud_folder_sums_keep() from public, anon, authenticated, service_role;
revoke all on function private.app_cloud_folder_sums_check(boolean) from public, anon, authenticated, service_role;
revoke all on function public.app_cloud_list_page(text, text, text, boolean, integer, integer, text, text) from public, anon, authenticated, service_role;
grant execute on function public.app_cloud_list_page(text, text, text, boolean, integer, integer, text, text) to authenticated;

do $$
begin
  if exists (select 1
               from (select i.workspace_id, i.source, coalesce(i.parent_id, '') as parent_id, count(*) filter (where i.list_grp = 0) as folders, count(*) filter (where i.list_grp = 1) as others,
                            count(*) filter (where i.list_grp = 2) as images, count(*) filter (where i.list_grp = 3) as locked, sum(i.list_mark) as mark_sum
                       from public.app_cloud_items i where not i.trashed group by 1, 2, 3) r
               full join public.app_cloud_folder_sums s on s.workspace_id = r.workspace_id and s.source = r.source and s.parent_id = r.parent_id
              where (r.folders, r.others, r.images, r.locked, r.mark_sum) is distinct from (s.folders::bigint, s.others::bigint, s.images::bigint, s.locked::bigint, s.mark_sum)) then
    raise exception 'CLOUD_FOLDER_SUMS_MISMATCH; stop';
  end if;
  if (select count(*) from pg_proc where oid = to_regprocedure('public.app_cloud_list_page(text,text,text,boolean,integer,integer,text,text)')
        and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
        and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute') and proacl::text !~ '(^|[{,])=') <> 1
     or (select count(*) from pg_proc where oid in (to_regprocedure('private.app_cloud_folder_sums_keep()'), to_regprocedure('private.app_cloud_folder_sums_check(boolean)'))
        and proconfig = array['search_path=""'] and not has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute') and proacl::text !~ '(^|[{,])=') <> 2
     or (select count(*) from pg_trigger where tgrelid = 'public.app_cloud_items'::regclass and tgenabled = 'O'
        and tgfoid = to_regprocedure('private.app_cloud_folder_sums_keep()')) <> 3
     or not (select relrowsecurity from pg_class where oid = 'public.app_cloud_folder_sums'::regclass)
     or (select count(*) from pg_policy where polrelid = 'public.app_cloud_folder_sums'::regclass and polcmd = 'r') <> 1
     or (select count(*) from pg_policy where polrelid = 'public.app_cloud_folder_sums'::regclass) <> 1
     or not has_table_privilege('authenticated', 'public.app_cloud_folder_sums', 'select')
     or has_table_privilege('authenticated', 'public.app_cloud_folder_sums', 'insert, update, delete, truncate')
     or has_table_privilege('anon', 'public.app_cloud_folder_sums', 'select, insert, update, delete, truncate')
     or has_table_privilege('service_role', 'public.app_cloud_folder_sums', 'select, insert, update, delete, truncate')
     or (select count(*) from pg_index where indexrelid in (to_regclass('public.app_cloud_items_in_idx'), to_regclass('public.app_documents_live_file_idx')) and indisvalid) <> 2 then
    raise exception 'CLOUD_FOLDER_SUMS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270105000000', 'cloud_folder_sums', array['large drive folders open without reading every row: new table app_cloud_folder_sums (one row per folder: counts per group and sum of stored row marks; RLS on, owner read only, no anon/PUBLIC/service_role), three statement triggers on app_cloud_items keep it (private.app_cloud_folder_sums_keep, SECURITY DEFINER, empty search_path, no execute grants), indexes app_cloud_items_in_idx and app_documents_live_file_idx, app_cloud_list_page reads the sums for counts and stamp (same name, arguments, answer, stamps and grants), private.app_cloud_folder_sums_check(boolean) counts or repairs differences (SQL only); no change to existing tables, policies, RLS, grants or row values']);
commit;
