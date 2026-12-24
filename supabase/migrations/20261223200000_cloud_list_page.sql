begin;
-- 요청(드라이브 사진 폴더 1,000개): 드라이브 폴더 목록을 보이는 만큼 이어 받기. #5023 본문의 'DB 제안' ①·②.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 화면과 DB는 어느 쪽이 먼저여도 된다. 화면이 먼저면 이 함수가 없다는 답을 받고 지금 길(app_cloud_list, 앞 5,000개)로 읽는다. DB가 먼저면 부르는 곳이 없다.
--
-- 무엇(읽기 함수 둘을 더하기만):
--  1) app_cloud_list_page: 한 폴더의 [어디부터·몇 줄] + 전체 개수 + 폴더 판(지문). 차례는 '폴더 → 그 밖의 파일 → 사진 → 잠긴 줄' 안에서 고른 정렬(이름·바뀐 날·크기·종류).
--     p_stamp가 지금 판과 같으면 다시 열기는 {same}만, 다르면 p_known(화면이 가진 줄 지문들)과 견주어 바뀐 줄·없어진 줄만 준다.
--  2) app_cloud_names_in: 받을 폴더에 같은 이름(대소문자 무시, '이름 (2)' 번호 붙은 것 포함)이 있는지. 폴더를 통째로 받지 않고 묻는다.
-- 권한: app_cloud_list와 같다 — SECURITY INVOKER(기존 정책: 주인의 작업공간 줄만), 실행은 authenticated만, anon·PUBLIC·service_role 없음.
-- 안 하는 것: 표·칸·정책·기존 함수(app_cloud_list 포함)·자료 변경 없음. 색인도 더하지 않는다(있는 app_cloud_items_parent_idx로 충분 — 2만 줄로 잰 값은 summary·PR 본문).
-- 짝: docs/20261223200000_cloud_list_page.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223200000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261102160000' and name = 'cloud_files_index') <> 1
     or to_regprocedure('public.app_cloud_list(text,text)') is null
     or to_regclass('public.app_cloud_items_parent_idx') is null
     or not exists (select 1 from pg_collation where collname = 'unicode' and collnamespace = 'pg_catalog'::regnamespace)
     or exists (select 1 from pg_class where oid in ('public.app_cloud_items'::regclass, 'public.app_cloud_stars'::regclass, 'public.app_documents'::regclass) and not relrowsecurity)
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_cloud_list_page', 'app_cloud_names_in')) then
    raise exception 'CLOUD_LIST_PAGE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- p_known: 화면이 가진 줄 지문(줄마다 10글자)을 쉼표로 이은 글. 지문은 이 함수가 준 h 그대로.
-- 답: {stamp, n:{folders, files, images, locked}, size: 이 답이 다룬 창의 줄 수, rows:[...]} + 상황에 따라
--   same = 판이 같다(줄 없음) · changed = 이어 받기인데 판이 바뀌었다(줄 없음, 화면이 p_known으로 다시 묻는다) · gone = 창에서 없어진 지문들.
--   p_known을 준 답의 줄에는 at(창 안 자리)이 붙는다.
create function public.app_cloud_list_page(p_source text, p_parent_id text, p_sort text, p_desc boolean, p_offset integer, p_limit integer, p_stamp text, p_known text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  if p_source is null or p_source not in ('od', 'gd') or p_sort is null or p_sort not in ('name', 'modified', 'size', 'kind') or p_desc is null then
    raise exception using errcode = '22023', message = 'CLOUD_PAGE_BAD_REQUEST';
  end if;
  if p_offset is null or p_offset < 0 or p_limit is null or p_limit < 1 or p_limit > 200000 or (p_known is null and p_limit > 5000)
     or (p_known is not null and (p_offset <> 0 or pg_catalog.length(p_known) > 2200000 or p_known ~ '[^0-9a-f,]')) then
    raise exception using errcode = '22023', message = 'CLOUD_PAGE_BAD_WINDOW';
  end if;

  with found as materialized (
    select i.workspace_id, i.item_id, i.name, i.is_folder, i.mime, i.size_bytes, i.modified_at, i.hash
      from public.app_cloud_items i
     where i.source = p_source and p_parent_id is not null and i.parent_id = p_parent_id and not i.trashed
    union all
    select i.workspace_id, i.item_id, i.name, i.is_folder, i.mime, i.size_bytes, i.modified_at, i.hash
      from public.app_cloud_items i
     where i.source = p_source and p_parent_id is null and i.parent_id is null and not i.trashed
  ),
  -- 종류는 화면 files-model.mjs kindOf와 같은 규칙(구글 문서류 → 확장자 → mime 앞부분). 숫자 = 종류 이름의 가나다 차례(KIND 이름, 한글 먼저).
  typed as (
    select f.*, case
        when f.is_folder then 0
        when pg_catalog.lower(coalesce(f.mime, '')) like 'application/vnd.google-apps.%' then 1
        else case (case when pg_catalog.strpos(f.name, '.') > 0 then pg_catalog.lower(pg_catalog.split_part(f.name, '.', -1)) end)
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
            when pg_catalog.lower(f.mime) = 'application/pdf' then 13
            when pg_catalog.lower(f.mime) like 'image/%' then 5
            when pg_catalog.lower(f.mime) like 'video/%' then 3
            when pg_catalog.lower(f.mime) like 'audio/%' then 6
            when pg_catalog.lower(f.mime) like 'text/%' then 2
            else 10 end
        end end as kind
      from found f
  ),
  -- 묶음(grp): 0 폴더 · 1 그 밖의 파일 · 2 사진(화면이 [사진 n]으로 모으는 줄) · 3 잠긴 줄(화면 isLockedItem — 목록에 안 보임).
  -- 줄 지문(h)은 화면에 보이는 칸 전부. 별표·업무 자료 표시도 들어가 그것만 바뀌어도 판이 달라진다.
  docs as materialized (
    select distinct on (x.workspace_id, x.file_id) x.workspace_id, x.file_id, x.id from public.app_documents x
     where p_source = 'gd' and x.file_id = any (array(select f.item_id from found f where not f.is_folder))
     order by x.workspace_id, x.file_id, x.id
  ),
  marked as materialized (
    select t.*, s.item_id is not null as starred, d.id as doc,
      case when t.is_folder then 0 when p_source = 'od' and coalesce(t.mime, '') = '' and coalesce(t.size_bytes, 0) = 0 then 3 when t.kind = 5 then 2 else 1 end as grp,
      pg_catalog.hashtextextended(pg_catalog.concat(t.item_id, '|', t.is_folder, '|', t.mime, '|', t.size_bytes, '|', extract(epoch from t.modified_at), '|', t.hash, '|', s.item_id is not null, '|', d.id, '|', t.name), 0) as mark
      from typed t
      left join public.app_cloud_stars s on s.workspace_id = t.workspace_id and s.source = p_source and s.item_id = t.item_id
      left join docs d on d.workspace_id = t.workspace_id and d.file_id = t.item_id
  ),
  total as (
    select pg_catalog.count(*) as n, pg_catalog.count(*) filter (where grp = 0) as folders, pg_catalog.count(*) filter (where grp in (1, 2)) as files,
           pg_catalog.count(*) filter (where grp = 2) as images, pg_catalog.count(*) filter (where grp = 3) as locked,
           pg_catalog.count(*)::text || '.' || pg_catalog.right(pg_catalog.md5(coalesce(pg_catalog.sum(mark), 0)::text), 16) as stamp
      from marked
  ),
  -- 묶음 경계(b1·b2·b3 = 사진 아닌 파일·사진·잠긴 줄이 시작하는 자리)로 이번 창에 걸리는 묶음만 차례를 계산한다(사진 2만 장 폴더도 첫 쪽은 폴더·문서만 셈한다).
  plan as (
    select p.*, case when p_offset < p.b1 then 0 when p_offset < p.b2 then 1 when p_offset < p.b3 then 2 else 3 end as g_from,
           case when p_offset + p.lim <= p.b1 then 0 when p_offset + p.lim <= p.b2 then 1 when p_offset + p.lim <= p.b3 then 2 else 3 end as g_to,
           p_offset - case when p_offset < p.b1 then 0 when p_offset < p.b2 then p.b1 when p_offset < p.b3 then p.b2 else p.b3 end as skip
      from (
        select t.*, t.folders as b1, t.folders + t.files - t.images as b2, t.folders + t.files as b3,
           -- 첫 쪽은 폴더를 모두 담는다(나무·정한 폴더 차례가 폴더 전부를 본다). 폴더가 2,000개를 넘으면 거기까지.
           case when p_offset = 0 then greatest(p_limit, least(t.folders, 2000)) else p_limit end as lim,
           case when p_known is not null then case when t.stamp is not distinct from p_stamp then 'same' else 'delta' end
                when p_offset > 0 and t.stamp is distinct from p_stamp then 'changed' else 'rows' end as mode
      from total t) p
  ),
  -- 이름 차례: 숫자는 크기로(가짜 2 < 가짜 10 — 숫자 앞에 0을 채워 20자리로), 글자는 화면과 같은 한국어 차례(한글이 로마자보다 먼저). 같으면 id.
  --   차례 규칙은 PostgreSQL에 늘 있는 unicode(ICU 기본 — 로마자가 한글보다 먼저)라, 로마자 a~z만 한글 뒤에 오는 글자(주음 26자, 화면에 안 나감)로 바꿔 견준다.
  --   숫자 뭉치 앞뒤에 가름 글자(chr(1))를 넣고 잘라 짝수째 조각(숫자)만 채운다. 정규식 두 번으로 채우면 2만 줄에 0.5초가 걸렸다.
  keyed as materialized (
    select m.*, (select pg_catalog.string_agg(case when c.o % 2 = 0 and pg_catalog.length(c.x) < 20 then pg_catalog.lpad(c.x, 20, '0') else c.x end, '' order by c.o)
        from pg_catalog.unnest(pg_catalog.string_to_array(pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(m.name), 'abcdefghijklmnopqrstuvwxyz', 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄚㄛㄜㄝㄞ'), '([0-9]+)', pg_catalog.chr(1) || '\1' || pg_catalog.chr(1), 'g'), pg_catalog.chr(1))) with ordinality c(x, o)) collate unicode as nat,
      case p_sort when 'modified' then coalesce(extract(epoch from m.modified_at), 0)::numeric when 'size' then coalesce(m.size_bytes, -1)::numeric when 'kind' then m.kind::numeric end as val
      from marked m
     where (select mode from plan) in ('rows', 'delta') and m.grp between (select g_from from plan) and (select g_to from plan)
  ),
  picked as (
    select k.* from keyed k
     order by k.grp, case when not p_desc then k.val end, case when p_desc then k.val end desc,
       case when p_sort <> 'name' or not p_desc then k.nat end, case when p_sort = 'name' and p_desc then k.nat end desc,
       case when p_sort <> 'name' or not p_desc then k.item_id end collate ucs_basic, case when p_sort = 'name' and p_desc then k.item_id end collate ucs_basic desc
     offset (select skip from plan) limit (select lim from plan)
  ),
  win as materialized (
    select p.*, pg_catalog.right('0000000000' || pg_catalog.to_hex(p.mark), 10) as h,
      (pg_catalog.row_number() over () - 1)::integer as at
      from picked p
  ),
  -- 견주기는 not in(지문은 비지 않음) — DB가 한 번에 묶어 찾는다. not exists로 쓰면 줄 수 추정이 1이라 5,000 × 5,000번 견주어 1초가 넘었다.
  known as materialized (
    select distinct g.h from pg_catalog.string_to_table(p_known, ',') g(h)
     where p_known is not null and (select mode from plan) = 'delta'
  )
  select pg_catalog.jsonb_build_object('stamp', pl.stamp, 'n', pg_catalog.jsonb_build_object('folders', pl.folders, 'files', pl.files, 'images', pl.images, 'locked', pl.locked))
      || case pl.mode when 'same' then '{"same": true}'::jsonb when 'changed' then '{"changed": true}'::jsonb
         else pg_catalog.jsonb_build_object('size', (select pg_catalog.count(*) from win),
           'rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('item_id', w.item_id, 'name', w.name,
               'is_folder', case when w.is_folder then true end, 'mime', w.mime, 'size_bytes', w.size_bytes, 'modified_at', w.modified_at, 'hash', w.hash,
               'starred', case when w.starred then true end, 'library_doc_id', w.doc, 'h', w.h, 'at', case when pl.mode = 'delta' then w.at end)) order by w.at)
             from win w where pl.mode = 'rows' or w.h not in (select k.h from known k)), '[]'::jsonb)) end
      || case when pl.mode = 'delta' then pg_catalog.jsonb_build_object('gone', coalesce((select pg_catalog.jsonb_agg(k.h) from known k
             where k.h not in (select w.h from win w)), '[]'::jsonb)) else '{}'::jsonb end
    into v_out
    from plan pl;
  return v_out;
end
$$;

-- 받을 폴더의 이름 가운데 p_names와 같은 이름(대소문자 무시)과 거기에 번호만 붙은 이름('이름 (2).pdf'). 다른 이름은 주지 않는다.
create function public.app_cloud_names_in(p_source text, p_parent_id text, p_names text[])
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_source is null or p_source not in ('od', 'gd') or p_names is null or pg_catalog.cardinality(p_names) > 1000 then
    raise exception using errcode = '22023', message = 'CLOUD_NAMES_BAD_REQUEST';
  end if;
  return (
    with ask as materialized (
      select distinct pg_catalog.regexp_replace(pg_catalog.lower(x), ' [(][0-9]{1,4}[)]([.][^.]*)?$', '\1') as base from pg_catalog.unnest(p_names) x where x is not null
    ),
    here as (
      select i.name from public.app_cloud_items i
       where i.source = p_source and p_parent_id is not null and i.parent_id = p_parent_id and not i.trashed
      union all
      select i.name from public.app_cloud_items i
       where i.source = p_source and p_parent_id is null and i.parent_id is null and not i.trashed
    )
    select coalesce(pg_catalog.jsonb_agg(distinct h.name), '[]'::jsonb) from here h
     where pg_catalog.regexp_replace(pg_catalog.lower(h.name), ' [(][0-9]{1,4}[)]([.][^.]*)?$', '\1') in (select base from ask)
  );
end
$$;

revoke all on function public.app_cloud_list_page(text, text, text, boolean, integer, integer, text, text) from public, anon, authenticated, service_role;
revoke all on function public.app_cloud_names_in(text, text, text[]) from public, anon, authenticated, service_role;
grant execute on function public.app_cloud_list_page(text, text, text, boolean, integer, integer, text, text) to authenticated;
grant execute on function public.app_cloud_names_in(text, text, text[]) to authenticated;

do $$
begin
  if (select count(*) from pg_proc where oid in (to_regprocedure('public.app_cloud_list_page(text,text,text,boolean,integer,integer,text,text)'), to_regprocedure('public.app_cloud_names_in(text,text,text[])'))
        and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
        and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute') and proacl::text !~ '(^|[{,])=') <> 2
     or to_regprocedure('public.app_cloud_list(text,text)') is null then
    raise exception 'CLOUD_LIST_PAGE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261223200000', 'cloud_list_page', array['drive folder paging: new SECURITY INVOKER read functions app_cloud_list_page (window + totals + stamp + delta against known row marks) and app_cloud_names_in (same-name check); authenticated only, no anon/PUBLIC/service_role; no table, policy, index or existing function change']);
commit;
