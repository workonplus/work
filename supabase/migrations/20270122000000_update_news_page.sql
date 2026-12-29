begin;
-- 업데이트 화면(2026-12-30 사용자 요청 "지난 것까지 다, 찾기, 분류"): 최근 200개까지만 나오던 업데이트 소식을 이어서 끝까지 읽고, 모든 소식에서 찾고, 분류로 거른다.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 웹과 앞뒤 상관없다. 옛 화면이 부르는 app_update_news_list()는 그대로 두고, 새 화면은 이 함수가 아직 없으면 옛 목록으로 보인다.
--
-- 무엇:
--  1) app_update_news에 칸 area(화면 분류, 비어 있으면 '그 밖'). 표 권한·정책·RLS 그대로(API 역할 권한 없음).
--  2) private.app_update_news_area_sync(묶음): 배포가 보낸 기록 묶음의 area를 그 기록에서 나간 소식에 옮긴다(파일 이름으로 가림, 달라진 줄만).
--     가르는 규칙은 저장소 app/update-news-areas.mjs 한 곳이고 DB는 받은 값만 옮긴다. 손으로 보낸 소식(파일 이름 없음)은 비어 있을 때만 첫 기록 버전으로 맞춘다.
--  3) public.app_release_notes_put 같은 서명·같은 검사로 다시: 자동 보내기 뒤에 2)를 부르고, 돌려주는 값에 area(바뀐 줄 수)를 더한다.
--     규칙을 고치면 다음 배포에서 지난 소식의 분류도 맞춰진다. 저장된 묶음에 area가 이미 있으면 이 파일이 지난 소식을 한 번 채우고, 없으면 다음 배포가 채운다.
--  4) public.app_update_news_page(찾는 글, 분류, 마지막으로 받은 때, 그 번호): 보이는 소식 40개씩, 보낸 때와 번호로 이어 받는다(같은 때 여럿이어도 빠지거나 겹치지 않음).
--     보이는 범위는 목록 함수와 같다(시작 날짜 이후·거두지 않은 것). 찾기는 제목과 줄 글에서 띄어쓰기·대소문자를 가리지 않고, 낱말이 모두 든 소식만.
--     글자 그대로 견준다(strpos) — %·_·\를 특별한 글자로 읽지 않는다. 기록 이름·보낸 사람·분류 칸은 돌려주지 않는다.
-- 권한: 새 공개 함수 실행권은 authenticated만. anon·PUBLIC·service_role 없음. app_release_notes_put은 지금처럼 service_role만.
-- 안 하는 것: 기존 목록·읽음·운영자 함수, 시작 날짜, 정책·표 권한, 다른 표, rtw_* 객체 변경.
-- 짝: docs/20270122000000_update_news_page.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270122000000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261123150000' and name = 'update_news_auto') <> 1
     or to_regclass('public.app_update_news') is null
     or to_regclass('public.app_update_news_start') is null
     or to_regclass('public.app_release_notes') is null
     or exists (select 1 from pg_attribute where attrelid = to_regclass('public.app_update_news') and attname = 'area' and not attisdropped)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('public.app_release_notes_put(jsonb,text)')
         and prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = '79064f2ea75a984db2d375950900235a')
     or to_regprocedure('private.app_update_news_auto(jsonb,jsonb)') is null
     or to_regprocedure('private.app_update_news_area_sync(jsonb)') is not null
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_update_news_page') then
    raise exception 'UPDATE_NEWS_PAGE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 1) 분류 칸.
alter table public.app_update_news add column area text;
alter table public.app_update_news
  add constraint app_update_news_area check (area is null or area ~ '^[a-z]{2,12}$');

-- 2) 묶음의 분류를 소식으로 옮기기(서버 안에서만).
create function private.app_update_news_area_sync(p_notes jsonb)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_notes is null or pg_catalog.jsonb_typeof(p_notes -> 'notes') is distinct from 'array' then
    return 0;
  end if;
  update public.app_update_news u set area = x.area
    from (with n as materialized (
            select e ->> 'file' as file, e ->> 'v' as v, e ->> 'date' as day, e ->> 'area' as area
              from pg_catalog.jsonb_array_elements(p_notes -> 'notes') e
             where (e ->> 'area') ~ '^[a-z]{2,12}$')
          select t.id, n.area from public.app_update_news t join n on n.file = t.source_files[1]
          union all
          (select distinct on (t.id) t.id, n.area from public.app_update_news t join n on n.v = t.sources[1]
            where cardinality(t.source_files) = 0 and t.area is null
            order by t.id, n.day desc)) x
   where u.id = x.id and u.area is distinct from x.area;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

-- 3) 묶음 저장(같은 서명·같은 검사) + 자동 보내기 + 분류 옮기기.
create or replace function public.app_release_notes_put(p_notes jsonb, p_commit text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_auto integer;
  v_area integer;
begin
  if p_notes is null or pg_catalog.jsonb_typeof(p_notes) <> 'object' or (p_notes ->> 'schema') is distinct from '1'
     or pg_catalog.jsonb_typeof(p_notes -> 'notes') <> 'array'
     or pg_catalog.jsonb_array_length(p_notes -> 'notes') > 20000
     or pg_catalog.octet_length(p_notes::text) > 8000000 then
    raise exception using errcode = '22023', message = 'RELEASE_NOTES_SHAPE';
  end if;
  if p_commit is null or p_commit !~ '^[0-9a-f]{40}$' then
    raise exception using errcode = '22023', message = 'RELEASE_NOTES_COMMIT';
  end if;
  select r.notes into v_old from public.app_release_notes r where r.id = 1 for update;
  insert into public.app_release_notes (id, notes, commit_sha, updated_at)
  values (1, p_notes, p_commit, pg_catalog.now())
  on conflict (id) do update set notes = excluded.notes, commit_sha = excluded.commit_sha, updated_at = excluded.updated_at
    where public.app_release_notes.id = 1;
  v_auto := private.app_update_news_auto(v_old, p_notes);
  v_area := private.app_update_news_area_sync(p_notes);
  return pg_catalog.jsonb_build_object('ok', true, 'count', pg_catalog.jsonb_array_length(p_notes -> 'notes'), 'auto', v_auto, 'area', v_area);
end
$$;

-- 지난 소식 한 번 채우기: 저장된 묶음에 area가 있을 때만 채워진다.
update public.app_update_news u set area = x.area
  from (with n as materialized (
          select e ->> 'file' as file, e ->> 'v' as v, e ->> 'date' as day, e ->> 'area' as area
            from pg_catalog.jsonb_array_elements(coalesce((select r.notes -> 'notes' from public.app_release_notes r where r.id = 1), '[]'::jsonb)) e
           where (e ->> 'area') ~ '^[a-z]{2,12}$')
        select t.id, n.area from public.app_update_news t join n on n.file = t.source_files[1]
        union all
        (select distinct on (t.id) t.id, n.area from public.app_update_news t join n on n.v = t.sources[1]
          where cardinality(t.source_files) = 0 and t.area is null
          order by t.id, n.day desc)) x
 where u.id = x.id and u.area is distinct from x.area;

-- 4) 이어 받기 · 찾기 · 분류.
create function public.app_update_news_page(p_query text default null, p_area text default null,
  p_before_at timestamptz default null, p_before_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_size constant integer := 40;
  v_words text[];
  v_rows jsonb;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if (p_area is not null and p_area !~ '^[a-z]{2,12}$') or (p_before_at is null) <> (p_before_id is null) then
    raise exception using errcode = '22023', message = 'UPDATE_NEWS_PAGE';
  end if;
  select coalesce(pg_catalog.array_agg(w), '{}'::text[]) into v_words
    from (select w from pg_catalog.regexp_split_to_table(pg_catalog.lower(pg_catalog.left(coalesce(p_query, ''), 100)), '\s+') w
           where w <> '' limit 6) s;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', n.id, 'title', n.title, 'lines', pg_catalog.to_jsonb(n.lines),
           'sent_at', n.sent_at, 'edited_at', n.edited_at) order by n.sent_at desc, n.id desc), '[]'::jsonb) into v_rows
    from (select u.id, u.title, u.lines, u.sent_at, u.edited_at from public.app_update_news u
           where u.withdrawn_at is null
             and u.sent_at >= (select (s.start_on::timestamp at time zone 'Asia/Seoul') from public.app_update_news_start s where s.id = 1)
             and (p_before_at is null or (u.sent_at, u.id) < (p_before_at, p_before_id))
             and (p_area is null or coalesce(u.area, 'etc') = p_area)
             and not exists (select 1 from pg_catalog.unnest(v_words) w
                   where pg_catalog.strpos(pg_catalog.replace(pg_catalog.lower(coalesce(u.title, '') || E'\n' || pg_catalog.array_to_string(u.lines, E'\n')), ' ', ''), w) = 0)
           order by u.sent_at desc, u.id desc
           limit v_size + 1) n;
  return pg_catalog.jsonb_build_object('items', case when pg_catalog.jsonb_array_length(v_rows) > v_size then v_rows - v_size else v_rows end,
    'more', pg_catalog.jsonb_array_length(v_rows) > v_size);
end
$$;

revoke all on function private.app_update_news_area_sync(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.app_release_notes_put(jsonb, text) from public, anon, authenticated, service_role;
grant execute on function public.app_release_notes_put(jsonb, text) to service_role;
revoke all on function public.app_update_news_page(text, text, timestamptz, uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_update_news_page(text, text, timestamptz, uuid) to authenticated;

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.app_update_news'::regclass)
     or exists (select 1 from pg_policy where polrelid = 'public.app_update_news'::regclass)
     or has_table_privilege('anon', 'public.app_update_news', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('authenticated', 'public.app_update_news', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('service_role', 'public.app_update_news', 'select,insert,update,delete,truncate,references,trigger')
     or (select count(*) from pg_proc where oid in (to_regprocedure('private.app_update_news_area_sync(jsonb)'),
           to_regprocedure('public.app_release_notes_put(jsonb,text)'), to_regprocedure('public.app_update_news_page(text,text,timestamptz,uuid)'))
           and prosecdef and proconfig = array['search_path=""']) <> 3
     or has_function_privilege('anon', 'private.app_update_news_area_sync(jsonb)', 'execute')
     or has_function_privilege('authenticated', 'private.app_update_news_area_sync(jsonb)', 'execute')
     or has_function_privilege('service_role', 'private.app_update_news_area_sync(jsonb)', 'execute')
     or has_function_privilege('anon', 'public.app_release_notes_put(jsonb,text)', 'execute')
     or has_function_privilege('authenticated', 'public.app_release_notes_put(jsonb,text)', 'execute')
     or not has_function_privilege('service_role', 'public.app_release_notes_put(jsonb,text)', 'execute')
     or has_function_privilege('anon', 'public.app_update_news_page(text,text,timestamptz,uuid)', 'execute')
     or has_function_privilege('service_role', 'public.app_update_news_page(text,text,timestamptz,uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.app_update_news_page(text,text,timestamptz,uuid)', 'execute') then
    raise exception 'UPDATE_NEWS_PAGE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270122000000', 'update_news_page', array['UPDATE news paging, search and area: app_update_news.area text (no privilege or policy change); private.app_update_news_area_sync(jsonb) (no API execute) copies the area of each release note in the stored bundle to the news made from it; app_release_notes_put same signature and checks, calls it after auto-send; past news filled once from the stored bundle; app_update_news_page(text,text,timestamptz,uuid) for authenticated: visible news only (operator start date, not withdrawn), 40 per page after (sent_at, id), literal search, area filter']);
commit;
