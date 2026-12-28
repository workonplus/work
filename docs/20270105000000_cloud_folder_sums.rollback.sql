begin;
-- 20270105000000_cloud_folder_sums의 짝 되돌리기. SQL Editor 새 쿼리 창(+)에서 통째로 실행한다.
-- 무엇: app_cloud_list_page를 앞 판(20270102000000) 본문 그대로 되돌리고, 트리거 셋·함수 둘·새 표·새 색인 둘·기록 1행을 지운다.
-- 순서: 화면·서버는 그대로 두어도 된다(함수 이름·인자·답이 같다). 되돌린 뒤에는 큰 폴더가 다시 예전 속도로 열린다. 새 표에는 다시 셀 수 있는 값만 있어 잃는 자료가 없다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270105000000' and name = 'cloud_folder_sums') <> 1 then
    raise exception 'CLOUD_FOLDER_SUMS_NOT_APPLIED; stop';
  end if;
end
$$;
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

  -- 1) 전체 개수와 판: 줄을 쓸 때 계산해 둔 묶음(list_grp)·줄 지문(list_mark)을 더하기만 한다.
  --    별표가 붙은 줄(몇 줄뿐)은 지문이 다르다: 그 줄만 온전한 지문을 여기서 다시 계산한다. 그래서 판은 예전 계산과 글자까지 같다.
  select pg_catalog.count(*), pg_catalog.count(*) filter (where i.list_grp = 0), pg_catalog.count(*) filter (where i.list_grp in (1, 2)),
         pg_catalog.count(*) filter (where i.list_grp = 2), pg_catalog.count(*) filter (where i.list_grp = 3),
         coalesce(pg_catalog.sum(case when i.item_id in (select u.x from pg_catalog.unnest(v_stars) u(x))
                                      then pg_catalog.hashtextextended(pg_catalog.concat(pg_catalog.concat(i.item_id, '|', i.is_folder, '|', i.mime, '|', i.size_bytes, '|', extract(epoch from i.modified_at), '|', i.hash, '|'), true, '|', null::uuid, '|', i.name), 0)
                                      else i.list_mark end), 0)
    into v_n, v_folders, v_files, v_images, v_locked, v_sum
    from public.app_cloud_items i
   where i.list_at = v_at and not i.trashed and (case when i.workspace_id = v_ws and i.source = p_source and (case when i.parent_id is null then '' else i.parent_id end) = v_parent then true else false end);

  -- 2) 업무 자료 표시(구글만)가 붙은 줄도 지문이 다르다: 그 줄만 온전한 지문과의 차이를 더한다.
  --    작은 폴더면 폴더 줄 쪽에서, 큰 폴더면 자료 쪽에서 찾는다(어느 쪽이든 줄마다 색인 한 번).
  v_fix := 0;
  if p_source = 'gd' then
    with dc as materialized (
      select q.item_id, q.name, q.list_mark, q.pre, q.doc
        from (select i.item_id, i.name, i.list_mark, pg_catalog.concat(i.item_id, '|', i.is_folder, '|', i.mime, '|', i.size_bytes, '|', extract(epoch from i.modified_at), '|', i.hash, '|') as pre,
                     (select x.id from public.app_documents x where x.workspace_id = v_ws and x.file_id = i.item_id order by x.id limit 1) as doc
                from public.app_cloud_items i
               where v_n <= 2000 and i.list_at = v_at and not i.trashed and (case when i.workspace_id = v_ws and i.source = p_source and (case when i.parent_id is null then '' else i.parent_id end) = v_parent then true else false end) and not i.is_folder) q
       where q.doc is not null
      union all
      select i.item_id, i.name, i.list_mark, i.pre, q.id
        from (select distinct on (x.file_id) x.file_id, x.id
                from public.app_documents x
               where v_n > 2000 and x.workspace_id = v_ws and x.file_id is not null
               order by x.file_id, x.id) q
       cross join lateral (
              select i.item_id, i.name, i.list_mark, pg_catalog.concat(i.item_id, '|', i.is_folder, '|', i.mime, '|', i.size_bytes, '|', extract(epoch from i.modified_at), '|', i.hash, '|') as pre
                from public.app_cloud_items i
               where i.workspace_id = v_ws and i.source = 'gd' and i.item_id = q.file_id
                 and (case when i.parent_id is null then '' else i.parent_id end) = v_parent and not i.trashed and not i.is_folder) i
    )
    select coalesce(pg_catalog.sum(
        pg_catalog.hashtextextended(pg_catalog.concat(e.pre, e.starred, '|', e.doc, '|', e.name), 0)::numeric
        - (case when e.starred then pg_catalog.hashtextextended(pg_catalog.concat(e.pre, true, '|', null::uuid, '|', e.name), 0) else e.list_mark end)::numeric), 0)
      into v_fix
      from (select dc.*, dc.item_id in (select u.x from pg_catalog.unnest(v_stars) u(x)) as starred from dc) e;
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
drop trigger if exists app_cloud_folder_sums_ins on public.app_cloud_items;
drop trigger if exists app_cloud_folder_sums_upd on public.app_cloud_items;
drop trigger if exists app_cloud_folder_sums_del on public.app_cloud_items;
drop function if exists private.app_cloud_folder_sums_keep();
drop function if exists private.app_cloud_folder_sums_check(boolean);
drop table if exists public.app_cloud_folder_sums;
drop index if exists public.app_cloud_items_in_idx;
drop index if exists public.app_documents_live_file_idx;
delete from supabase_migrations.schema_migrations where version = '20270105000000' and name = 'cloud_folder_sums';
commit;
