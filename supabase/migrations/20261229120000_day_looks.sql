begin;
-- 옷장 코디 달력의 '데일리룩 후보'(요청 #5215, 설계 docs/design/wardrobe-looks.md): 옷차림이 보이는 사진이 있는 날과 그 사진을 답하는 읽기 함수 하나.
-- 앞 단계: 20261130150000_photo_words·20261209010000_photo_find_fast·20261211230000_photo_looks(없으면 멈춤).
-- 무엇: 새 함수 public.app_day_looks(p_from date, p_to date, p_photos boolean) — 읽기만. 새 표·칸·색인·정책·트리거·DEFINER 함수 없음, 기존 자료 변경 없음.
--   재료 = 이미 있는 사진 찾는 말 표(app_photo_words: 폰 앱이 사진마다 단 자동 낱말 + 사람이 단 낱말)와 닮은 사진 표(app_photo_alikes의 생김새 줄). 새로 AI를 부르지 않고, 얼굴 표·얼굴 줄(kind 'face')은 읽지 않는다.
--   후보(rank 큰 것이 더 확실):
--     3 = '입은 옷' 말이 붙은 사진(그날 입은 옷으로 고른 사진, 같은 원드라이브 사진에 옮겨 적은 표시, 사람이 직접 단 말)
--     2 = '거울 셀카' / 거울·탈의실·엘리베이터가 보이고 옷 낱말 또는 전신·셀카·서 있는 사람이 함께 붙은 사진
--     1 = '전신'이나 '셀카'에 옷 낱말이 둘 이상 / 거울·전신·셀카·서 있는 사람이 보이고 전에 고른 데일리룩 사진과 생김새가 닮은(0.85 이상) 사진
--   뺀다: 여러 사람(단체·가족 사진 등), 마네킹·옷가게·쇼윈도·화면 캡처, '입은 옷' 말을 사람이 지운 사진(폰 사진과 그 원드라이브 사본 어느 쪽에서 지웠든).
--   답 {days: {'YYYY-MM-DD': 장수}} — p_photos가 참이면 photos: [{s 출처, k 사진 열쇠, d 날, r rank, l 같은 원드라이브 사진에 이미 옮겨 적었나}] 300장까지. 낱말·제목·사진·점수는 답하지 않는다.
--   날짜 = 찾는 말 줄의 찍은 날(한국 시간, 폰 앱이 적음). 날짜를 모르는 줄은 안 나온다. 한 번에 400일까지.
-- 권한: SECURITY INVOKER·STABLE·search_path 빈칸·authenticated만 실행. 생활 기능('life')이 없는 계정은 자료를 읽기 전에 거절. 두 표의 주인 RLS가 그대로 걸린다.
-- 되돌리기: docs/20261229120000_day_looks.rollback.sql(SQL Editor 전용 — 함수와 기록 1행만 지운다).
-- 짝: docs/20261229120000_day_looks.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229120000')
     or (select count(*) from supabase_migrations.schema_migrations where (version, name) in (('20261130150000', 'photo_words'), ('20261209010000', 'photo_find_fast'), ('20261211230000', 'photo_looks'))) <> 3
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.proname = 'app_day_looks')
     or not exists (select 1 from pg_proc where oid = to_regprocedure('public.app_my_features()') and prosecdef and prorettype = 'text[]'::regtype
           and has_function_privilege('authenticated', oid, 'execute'))
     or to_regclass('public.app_photo_words_key_idx') is null
     or not has_table_privilege('authenticated', to_regclass('public.app_workspace_members'), 'select')
     or (select count(*) from pg_class where relrowsecurity and oid in (to_regclass('public.app_photo_words'), to_regclass('public.app_photo_alikes'))) <> 2 then
    raise exception 'DAY_LOOKS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_day_looks(p_from date, p_to date, p_photos boolean)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  -- 낱말은 app/photo-labels/ko-dict.tsv(폰 앱의 자동 낱말 사전)의 대표 낱말 그대로다(시험이 대조).
  c_mark constant text := '입은 옷';
  c_mirror constant text[] := array['전신 거울', '거울', '욕실 거울', '탈의실', '엘리베이터'];
  c_body constant text[] := array['전신', '셀카'];
  c_weak constant text[] := array['서 있는 사람'];
  c_clothes constant text[] := array['티셔츠', '긴팔티', '셔츠', '와이셔츠', '블라우스', '니트', '스웨터', '카디건', '후드티', '맨투맨', '조끼', '민소매', '폴로셔츠', '터틀넥', '집업', '플리스',
    '패딩', '롱패딩', '패딩조끼', '점퍼', '바람막이', '재킷', '블레이저', '정장', '양복', '코트', '트렌치코트', '외투', '가죽재킷', '청재킷', '청바지', '바지', '반바지', '치마', '미니스커트', '롱스커트', '주름치마',
    '레깅스', '슬랙스', '면바지', '트레이닝바지', '조거팬츠', '카고바지', '멜빵바지', '칠부바지', '점프수트', '원피스', '운동복', '트레이닝복', '스웨트셔츠', '가죽바지', '트위드재킷', '오버롤', '스키니진', '와이드팬츠',
    '플레어스커트', '랩스커트', '파카', '기모 바지', '신발', '운동화', '구두', '로퍼', '부츠', '모자', '야구모자', '비니', '목도리'];
  c_not constant text[] := array['단체', '사람들', '단체 사진', '가족 사진', '관중', '회의하는 사람들', '줄 선 사람들', '둘이', '마네킹', '마네킹 진열', '옷가게', '쇼윈도', '화면 캡처'];
  v_ws uuid[];
  v_out jsonb;
begin
  -- 생활 기능이 있는 작업공간의 주인만. 없으면 무엇을 물었든 같은 거절(자료를 읽기 전에).
  if not ('life' = any (public.app_my_features())) then
    raise exception using errcode = '42501', message = 'DAY_LOOKS_NOT_ALLOWED';
  end if;
  if p_from is null or p_to is null or p_photos is null or p_to < p_from or p_to - p_from > 400 then
    raise exception using errcode = '22023', message = 'DAY_LOOKS_INPUT_INVALID';
  end if;
  select coalesce(pg_catalog.array_agg(wm.workspace_id), '{}'::uuid[]) into v_ws
    from public.app_workspace_members wm
   where wm.user_id = auth.uid() and wm.role = 'owner';

  with seed as (
    -- 옷차림일 수 있는 사진만 색인(작업공간, 낱말)으로 고른다.
    select w.workspace_id, w.source, w.item_key, pg_catalog.min(w.taken_day) as d,
           pg_catalog.bool_or(w.word_key = c_mark) as mark, pg_catalog.bool_or(w.word_key = '거울 셀카') as selfie,
           pg_catalog.bool_or(w.word_key = any (c_mirror)) as mirror, pg_catalog.bool_or(w.word_key = any (c_body)) as body, pg_catalog.bool_or(w.word_key = any (c_weak)) as weak,
           pg_catalog.max(w.label) filter (where w.word_key = c_mark and w.source = 'onedrive' and w.label like 'ms:%') as twin
      from public.app_photo_words w
     where w.workspace_id = any (v_ws) and w.hidden_at is null and w.word_key = any (array[c_mark, '거울 셀카'] || c_mirror || c_body || c_weak)
       and w.taken_day between p_from and p_to
     group by w.workspace_id, w.source, w.item_key
  ), judged as (
    select s.*, x.clothes, x.other, x.refused
      from seed s cross join lateral (
        select pg_catalog.count(*) filter (where w.word = any (c_clothes) and w.hidden_at is null) as clothes,
               pg_catalog.count(*) filter (where w.word = any (c_not) and w.hidden_at is null) > 0 as other,
               pg_catalog.count(*) filter (where w.word = c_mark and w.hidden_at is not null) > 0 as refused
          from public.app_photo_words w
         where w.workspace_id = s.workspace_id and w.source = s.source and w.item_key = s.item_key) x
  ), marks as (
    -- 같은 원드라이브 사진에 옮겨 적은 표시(사람이 지운 것도 본다).
    select w.workspace_id, w.label as phone_key, pg_catalog.bool_or(w.hidden_at is not null) as refused
      from public.app_photo_words w
     where w.workspace_id = any (v_ws) and w.source = 'onedrive' and w.word = c_mark and w.label like 'ms:%'
     group by w.workspace_id, w.label
  ), ranked as (
    select j.workspace_id, j.source, j.item_key, j.d, j.twin, (m.phone_key is not null) as linked,
           case when j.mark then 3
                when j.other then 0
                when j.selfie or (j.mirror and (j.clothes > 0 or j.body or j.weak)) then 2
                when j.body and j.clothes >= 2 then 1
                when j.source = 'phone' and exists (
                  select 1 from public.app_photo_alikes a
                   where a.workspace_id = j.workspace_id and a.source = j.source and a.item_key = j.item_key and a.kind = 'look' and a.score >= 0.85
                     and (exists (select 1 from public.app_photo_words w where w.workspace_id = a.workspace_id and w.source = a.other_source and w.item_key = a.other_key and w.word = c_mark and w.hidden_at is null)
                       or exists (select 1 from marks k where a.other_source = 'phone' and k.phone_key = a.other_key and k.workspace_id = a.workspace_id and not k.refused))) then 1
                else 0 end as r
      from judged j left join marks m on j.source = 'phone' and m.workspace_id = j.workspace_id and m.phone_key = j.item_key
     where not j.refused and not coalesce(m.refused, false)
  ), pick as (
    -- 폰 사진과 그 원드라이브 사본은 한 장으로 센다.
    select k.*, coalesce(k.twin, k.item_key) as photo from ranked k where k.r > 0
  )
  select pg_catalog.jsonb_build_object('days', coalesce((select pg_catalog.jsonb_object_agg(z.d, z.n) from (select p.d, pg_catalog.count(distinct p.photo) as n from pick p group by p.d) z), '{}'::jsonb))
         || case when p_photos then pg_catalog.jsonb_build_object('photos', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('s', q.source, 'k', q.item_key, 'd', q.d, 'r', q.r, 'l', q.linked) order by q.d desc, q.r desc, q.source, q.item_key)
              from (select * from pick order by d desc, r desc, source, item_key limit 300) q), '[]'::jsonb)) else '{}'::jsonb end
    into v_out;
  return v_out;
end
$$;
revoke all on function public.app_day_looks(date, date, boolean) from public, anon, authenticated, service_role;
grant execute on function public.app_day_looks(date, date, boolean) to authenticated;

-- 사후 확인: 다르면 전체 취소.
do $$
begin
  if not exists (select 1 from pg_proc where oid = to_regprocedure('public.app_day_looks(date,date,boolean)') and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
         and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
         and not has_function_privilege('service_role', oid, 'execute') and proacl::text !~ '(^|[{,])=') then
    raise exception 'DAY_LOOKS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229120000', 'day_looks', array['WARDROBE #5215: app_day_looks(date,date,boolean) SECURITY INVOKER stable read — days and photo keys that look like outfit photos, from existing photo words and look-alike rows, operator feature life only, no AI, no face rows']);
commit;
