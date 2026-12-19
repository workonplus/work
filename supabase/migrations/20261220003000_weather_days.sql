begin;
-- 옷장 [코디]의 오늘 날씨(요청 #4756, 설계 docs/design/wardrobe.md 4-4 (2)(3)·docs/design/wardrobe-weather.md): 격자(5km 칸)마다 오늘부터 사흘 예보를 담는 새 표 하나와, 내 지역의 오늘·내일만 돌려주는 함수 하나.
--   - 표에는 사람 정보가 없다(누가 어느 지역인지 모른다). 지역은 이미 있는 옷장 보기 설정(table_view.wardrobe.region)에서 부른 사람 것만 읽는다.
--   - 표는 RLS 켬 + 정책 없음 + authenticated 권한 없음. 화면은 함수로만 읽고, 쓰기는 Edge weather-feed(service_role)만.
-- 안 하는 것: 기존 표·정책·함수·권한 변경, anon·PUBLIC 권한, cron 예약, rtw_* 객체.
-- 짝: docs/20261220003000_weather_days.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220003000')
     or to_regclass('public.app_weather_days') is not null
     or to_regprocedure('public.app_weather_today()') is not null
     or to_regclass('public.app_note_folders') is null
     or not exists (select 1 from pg_attribute where attrelid = to_regclass('public.app_note_folders') and attname = 'table_view' and not attisdropped)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef) then
    raise exception 'WEATHER_DAYS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_weather_days (
  grid text not null,
  day date not null,
  tmin numeric(4, 1) not null,
  tmax numeric(4, 1) not null,
  feel_min numeric(4, 1),
  pop smallint,
  rain_mm numeric(6, 1),
  wind_max numeric(5, 1),
  sky text not null,
  ptype text not null default '',
  source text not null,
  fetched_at timestamptz not null default now(),
  constraint app_weather_days_pkey primary key (grid, day),
  constraint app_weather_days_grid_check check (grid ~ '^[0-9]{1,3},[0-9]{1,3}$'),
  constraint app_weather_days_temp_check check (tmin between -60 and 60 and tmax between -60 and 60 and (feel_min is null or feel_min between -90 and 70)),
  constraint app_weather_days_wet_check check ((pop is null or pop between 0 and 100) and (rain_mm is null or rain_mm >= 0) and (wind_max is null or wind_max >= 0)),
  constraint app_weather_days_word_check check (sky in ('맑음', '구름', '흐림') and ptype in ('', '비', '눈', '비눈') and source in ('kma', 'open_meteo'))
);

alter table public.app_weather_days enable row level security;
revoke all on table public.app_weather_days from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.app_weather_days to service_role;

-- 내 옷장 지역의 오늘·내일(서울 날짜). 지역을 안 정했으면 region = null. fresh = 오늘 줄을 오늘 받았는가(하루에 한 번만 새로 받게).
create function public.app_weather_today()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select f.table_view -> 'wardrobe' ->> 'region' as region
      from public.app_note_folders f
     where f.workspace_id = any (array(select private.app_my_owner_workspaces()))
       and f.table_view ->> 'life' = 'wardrobe'
     limit 1
  ), now_day as (
    select (pg_catalog.now() at time zone 'Asia/Seoul')::date as today
  ), rows as (
    select w.*
      from me, now_day n, public.app_weather_days w
     where w.grid = pg_catalog.split_part(me.region, ' ', 1)
       and w.day between n.today and n.today + 1
  )
  select pg_catalog.jsonb_build_object(
    'region', (select region from me),
    'fresh', exists (select 1 from rows r, now_day n where r.day = n.today and (r.fetched_at at time zone 'Asia/Seoul')::date = n.today),
    'days', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'day', r.day, 'tmin', r.tmin, 'tmax', r.tmax, 'feel', r.feel_min, 'pop', r.pop, 'rain', r.rain_mm, 'wind', r.wind_max, 'sky', r.sky, 'wet', r.ptype, 'source', r.source) order by r.day) from rows r), '[]'::jsonb))
$$;
revoke all on function public.app_weather_today() from public, anon, authenticated, service_role;
grant execute on function public.app_weather_today() to authenticated;

-- 사후 확인: 어긋나면 전체 취소.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.app_weather_days'::regclass)
     or exists (select 1 from pg_policy where polrelid = 'public.app_weather_days'::regclass)
     or has_table_privilege('anon', 'public.app_weather_days', 'select,insert,update,delete,truncate,references,trigger')
     or has_table_privilege('authenticated', 'public.app_weather_days', 'select,insert,update,delete,truncate,references,trigger')
     or not has_function_privilege('authenticated', 'public.app_weather_today()', 'execute')
     or has_function_privilege('anon', 'public.app_weather_today()', 'execute')
     or has_function_privilege('service_role', 'public.app_weather_today()', 'execute')
     or (select count(*) from pg_proc where oid = 'public.app_weather_today()'::regprocedure and prosecdef and proconfig = array['search_path=""']) <> 1 then
    raise exception 'WEATHER_DAYS_POSTCONDITION_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261220003000', 'weather_days', array['new table public.app_weather_days (grid forecast, no personal data, RLS on, no policy, service_role only) and public.app_weather_today() (definer, empty search_path, caller region only, authenticated only)']);
commit;
