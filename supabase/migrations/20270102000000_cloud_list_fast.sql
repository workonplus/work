begin;
-- 요청(파일 화면의 폴더 목록이 느림): 드라이브 폴더 목록 읽기(app_cloud_list_page)를 가볍게. 답의 모양·차례·판·줄 지문은 글자까지 그대로다.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: DB만. 화면·서버 함수는 고치지 않는다(함수 이름·인자·답이 같다). 쓰는 쪽(폴더 맞추기)은 새 칸을 쓰지 않는다 — DB가 줄을 쓸 때 스스로 계산한다.
--
-- 지금: 폴더를 열 때마다 그 폴더의 모든 줄에서 종류·줄 지문·이름 차례 열쇠를 다시 계산하고 통째로 정렬한다(2만 줄 폴더 = 로컬 0.13초, 운영 1.3~2.8초).
-- 무엇:
--  1) app_cloud_items에 DB가 스스로 채우는 칸 넷(GENERATED ALWAYS … STORED — 줄의 다른 칸에서만 계산되어 어긋날 수 없다):
--     list_mark = 줄 지문(별표·업무 자료 표시가 없을 때의 값. 예전 계산과 같은 숫자) · list_at = 폴더 자리(작업공간·출처·부모를 한 숫자로) ·
--     list_grp = 묶음(0 폴더 · 1 그 밖의 파일 · 2 사진 · 3 잠긴 줄) · list_key = 이름 차례 열쇠(숫자는 크기로, 한글이 로마자보다 먼저).
--  2) 색인 app_cloud_items_list_idx(list_at, list_grp, list_key): 폴더의 줄을 이름 차례로 필요한 만큼만 읽는다.
--  3) 도우미 함수 app_cloud_name_key(이름 → 이름 차례 열쇠, IMMUTABLE): list_key 칸이 쓴다. 예전 함수 안의 계산과 같은 글자를 낸다.
--  4) app_cloud_list_page를 새 본문으로 바꾼다(이름·인자·답·권한 그대로). 예전 본문은 app_cloud_list_page_plain으로 그대로 남긴다:
--     주인인 작업공간이 둘 이상인 사람(지금 규칙으로는 없다)은 예전 계산으로 답하고, 시험이 두 함수의 답을 글자까지 견준다.
-- 권한: 세 함수 모두 SECURITY INVOKER·search_path 빈칸, PUBLIC·anon 실행 없음. app_cloud_list_page·_plain은 authenticated만(예전과 같다).
--   app_cloud_name_key는 authenticated와 service_role — 줄을 쓰는 서버(service_role)가 list_key를 계산할 때 이 함수를 실행하기 때문이다(글자만 받는 계산, 표를 읽지 않는다).
--   표 권한·정책·RLS는 건드리지 않는다. 새 칸은 표의 기존 정책(주인의 작업공간 줄만 읽기)·기존 권한(화면은 읽기만) 아래에 있다.
-- 잠금·시간: 칸을 더하면서 표를 한 번 다시 쓴다(줄 10만에 로컬 2초, 그동안 이 표 읽기·쓰기가 기다린다). 색인 만들기 0.2초. 운영은 이보다 느리므로 조용한 때 적용한다.
--   줄이 110,000을 넘으면 멈춘다(늘어나는 크기가 20MB를 넘는다 — 그때는 커맨드센터가 다시 정한다).
-- 크기: 줄 하나에 약 180바이트(칸 86 + 색인 96) — 줄 10만에 약 18MB. 표를 다시 쓰면서 기존 색인이 촘촘해져 실제로는 그보다 덜 늘 수 있다.
-- 주의(뒤 작업): app_cloud_name_key의 본문을 바꾸면 list_key 칸과 색인이 옛 값으로 남는다. 바꿔야 하면 칸을 지우고 다시 만든다.
-- 안 하는 것: 정책·RLS·표 권한·기존 칸·기존 색인·기존 줄 값·다른 함수(app_cloud_list·app_cloud_names_in 포함) 변경 없음.
-- 짝: docs/20270102000000_cloud_list_fast.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '180s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270102000000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261223200000' and name = 'cloud_list_page') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_cloud_list_page(text,text,text,boolean,integer,integer,text,text)')
           and not prosecdef and provolatile = 's' and proconfig = array['search_path=""'] and md5(prosrc) = '7f17e0947dcdcff85e0fbbb4e75babe7') <> 1
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_cloud_list_page_plain', 'app_cloud_name_key'))
     or to_regprocedure('private.app_my_owner_workspaces()') is null
     or to_regclass('public.app_cloud_items_list_idx') is not null
     or exists (select 1 from pg_attribute where attrelid = 'public.app_cloud_items'::regclass and attname in ('list_mark', 'list_at', 'list_grp', 'list_key'))
     or not exists (select 1 from pg_collation where collname = 'unicode' and collnamespace = 'pg_catalog'::regnamespace)
     or exists (select 1 from pg_class where oid in ('public.app_cloud_items'::regclass, 'public.app_cloud_stars'::regclass, 'public.app_documents'::regclass) and not relrowsecurity)
     or (select count(*) from public.app_cloud_items) > 110000 then
    raise exception 'CLOUD_LIST_FAST_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 이름 차례 열쇠: 숫자는 크기로(가짜 2 < 가짜 10 — 숫자 뭉치를 0으로 채워 20자리로), 로마자 a~z는 한글 뒤에 오는 글자로 바꾼다.
-- 예전 함수(20261223200000) 안의 계산과 같은 글자를 낸다(숫자 뭉치 앞뒤에 가름 글자 chr(1)을 넣고 잘라 짝수째 조각만 채운다). 견줄 때는 collate unicode.
create function public.app_cloud_name_key(p_name text)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v_parts text[] := pg_catalog.string_to_array(pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(p_name), 'abcdefghijklmnopqrstuvwxyz', 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄚㄛㄜㄝㄞ'), '([0-9]+)', pg_catalog.chr(1) || '\1' || pg_catalog.chr(1), 'g'), pg_catalog.chr(1));
  v_out text;
begin
  for n in 1 .. coalesce(pg_catalog.array_length(v_parts, 1), 0) loop
    v_out := pg_catalog.concat(v_out, case when n % 2 = 0 and pg_catalog.length(v_parts[n]) < 20 then pg_catalog.lpad(v_parts[n], 20, '0') else v_parts[n] end);
  end loop;
  return v_out;
end
$$;

-- 예전 본문 그대로(20261223200000의 app_cloud_list_page — 이름만 다르다). 주인인 작업공간이 둘 이상일 때의 답이자, 시험이 새 함수와 견주는 기준.
create function public.app_cloud_list_page_plain(p_source text, p_parent_id text, p_sort text, p_desc boolean, p_offset integer, p_limit integer, p_stamp text, p_known text)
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

alter table public.app_cloud_items
  add column list_mark bigint generated always as (
    pg_catalog.hashtextextended(item_id || '|' || case when is_folder then 't' else 'f' end || '|' || coalesce(mime, '') || '|' || coalesce(size_bytes::text, '') || '|'
      || coalesce(extract(epoch from (modified_at at time zone 'UTC'))::text, '') || '|' || coalesce(hash, '') || '|f||' || name, 0)) stored,
  add column list_at bigint generated always as (
    pg_catalog.hashtextextended(workspace_id::text || '|' || source || '|' || coalesce(parent_id, ''), 0)) stored,
  add column list_grp smallint generated always as ((case
      when is_folder then 0
      when source = 'od' and coalesce(mime, '') = '' and coalesce(size_bytes, 0) = 0 then 3
      when (case
        when is_folder then 0
        when pg_catalog.lower(coalesce(mime, '')) like 'application/vnd.google-apps.%' then 1
        else case (case when pg_catalog.strpos(name, '.') > 0 then pg_catalog.lower(pg_catalog.split_part(name, '.', -1)) end)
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
            when pg_catalog.lower(mime) = 'application/pdf' then 13
            when pg_catalog.lower(mime) like 'image/%' then 5
            when pg_catalog.lower(mime) like 'video/%' then 3
            when pg_catalog.lower(mime) like 'audio/%' then 6
            when pg_catalog.lower(mime) like 'text/%' then 2
            else 10 end
        end end) = 5 then 2
      else 1 end)::smallint) stored,
  add column list_key text collate unicode generated always as (public.app_cloud_name_key(name)) stored;

create index app_cloud_items_list_idx on public.app_cloud_items (list_at, list_grp, list_key) where not trashed;

-- 운영의 모든 줄에서 새 칸의 줄 지문이 예전 계산과 같은 숫자인지 본다. 하나라도 다르면 전체 취소(판이 달라지는 길을 남기지 않는다).
do $$
begin
  if exists (select 1 from public.app_cloud_items i
              where i.list_mark is distinct from pg_catalog.hashtextextended(pg_catalog.concat(i.item_id, '|', i.is_folder, '|', i.mime, '|', i.size_bytes, '|', extract(epoch from i.modified_at), '|', i.hash, '|', false, '|', null::uuid, '|', i.name), 0)
                 or i.list_at is null or i.list_grp is null or i.list_key is null) then
    raise exception 'CLOUD_LIST_FAST_MARK_MISMATCH; stop';
  end if;
end
$$;

-- p_known: 화면이 가진 줄 지문(줄마다 10글자)을 쉼표로 이은 글. 지문은 이 함수가 준 h 그대로.
-- 답: {stamp, n:{folders, files, images, locked}, size: 이 답이 다룬 창의 줄 수, rows:[...]} + 상황에 따라
--   same = 판이 같다(줄 없음) · changed = 이어 받기인데 판이 바뀌었다(줄 없음, 화면이 p_known으로 다시 묻는다) · gone = 창에서 없어진 지문들.
--   p_known을 준 답의 줄에는 at(창 안 자리)이 붙는다.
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

revoke all on function public.app_cloud_name_key(text) from public, anon, authenticated, service_role;
revoke all on function public.app_cloud_list_page_plain(text, text, text, boolean, integer, integer, text, text) from public, anon, authenticated, service_role;
revoke all on function public.app_cloud_list_page(text, text, text, boolean, integer, integer, text, text) from public, anon, authenticated, service_role;
grant execute on function public.app_cloud_name_key(text) to authenticated, service_role;
grant execute on function public.app_cloud_list_page_plain(text, text, text, boolean, integer, integer, text, text) to authenticated;
grant execute on function public.app_cloud_list_page(text, text, text, boolean, integer, integer, text, text) to authenticated;

do $$
begin
  if (select count(*) from pg_proc where oid in (to_regprocedure('public.app_cloud_list_page(text,text,text,boolean,integer,integer,text,text)'), to_regprocedure('public.app_cloud_list_page_plain(text,text,text,boolean,integer,integer,text,text)'))
        and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
        and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute') and proacl::text !~ '(^|[{,])=') <> 2
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_cloud_name_key(text)')
        and not prosecdef and provolatile = 'i' and proconfig = array['search_path=""']
        and has_function_privilege('authenticated', oid, 'execute') and has_function_privilege('service_role', oid, 'execute')
        and not has_function_privilege('anon', oid, 'execute') and proacl::text !~ '(^|[{,])=') <> 1
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.app_cloud_list_page_plain(text,text,text,boolean,integer,integer,text,text)')) is distinct from '7f17e0947dcdcff85e0fbbb4e75babe7'
     or (select count(*) from pg_attribute where attrelid = 'public.app_cloud_items'::regclass and attname in ('list_mark', 'list_at', 'list_grp', 'list_key') and attgenerated = 's' and not attisdropped) <> 4
     or to_regclass('public.app_cloud_items_list_idx') is null
     or exists (select 1 from pg_class where oid = 'public.app_cloud_items'::regclass and not relrowsecurity)
     or has_table_privilege('anon', 'public.app_cloud_items', 'select')
     or has_table_privilege('authenticated', 'public.app_cloud_items', 'insert')
     or has_table_privilege('authenticated', 'public.app_cloud_items', 'update')
     or has_table_privilege('authenticated', 'public.app_cloud_items', 'delete') then
    raise exception 'CLOUD_LIST_FAST_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270102000000', 'cloud_list_fast', array['drive folder list made light: four GENERATED STORED columns on app_cloud_items (list_mark, list_at, list_grp, list_key), index app_cloud_items_list_idx, IMMUTABLE helper app_cloud_name_key (authenticated and service_role), app_cloud_list_page replaced with a body that reads the stored values and the index in order (same name, arguments, answer and stamps), earlier body kept as app_cloud_list_page_plain; SECURITY INVOKER, authenticated only for the two list functions, no anon/PUBLIC; no policy, RLS, table grant or existing row value change']);
commit;
