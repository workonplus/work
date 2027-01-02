begin;
-- 이슈 #5626 '사진 자동 찾는 말 품질 올리기': 믿을 수 없는 자동 말을 찾기와 화면에서 쓰지 않는다. 설계 docs/design/photo-clip-words.md 15절.
-- 까닭: 옛 인식기(label 'mlkit:')가 붙인 말이 그대로 남아 있고, 지금 모델(label 'clip:')은 점수가 아주 낮은 말과 사진으로 알 수 없는 말까지 붙여 왔다.
-- 무엇:
--  1) 새 함수 public.app_photo_word_shown(찾는 말 줄) -> boolean: 그 줄을 쓸지 정하는 규칙 한 곳.
--     사람이 붙인 말(origin me)은 늘 쓴다. 자동 말은 'mlkit:' 줄, 점수 0.01 미만인 'clip:' 줄, 빼는 낱말(223개 — app/photo-labels/ko-dict-off.tsv와 같음, 시험이 대조)의 'clip:' 줄을 쓰지 않는다.
--     사진 속 글자에서 읽은 말(ocr:)·다른 자리에서 온 말(ms:·gd:·wear:)은 그대로 쓴다. 줄을 지우거나 바꾸지 않아, 함수만 되돌리면 전과 같다.
--     질의 안에 풀려 들어가야(inline) 23만 줄에서도 빠르다 — 그래서 set search_path를 붙이지 않고, 대신 본문의 이름을 모두 pg_catalog 것만 쓴다. 표·자료를 읽지 않는다.
--  2) app_photo_find: 낱말로 거를 때 위 함수를 함께 본다(그 한 줄만 더함). 날짜로만 찾을 때·앨범 이름·입력 검사·순서·상한은 그대로.
--  3) private.app_photo_words_auto_fix(넣기 전 트리거 함수): 새 모델이 옛 인식기와 같은 말을 내면 그 줄의 label·점수를 새 것으로 바꾼다(전에는 겹침 무시로 새 결과가 버려졌다).
--     사람이 지운 말·내 말로 바꾼 말은 그대로 건드리지 않는다. 고친 말 짝·자주 지운 말 규칙도 그대로.
-- 안 하는 것: 표·칸·색인·정책·RLS·표 권한·기존 줄 변경 없음, 데일리룩 후보(app_day_looks)·사람 이름과 낱말로 함께 찾기(app_photo_people_find — 다른 작업이 다시 만드는 중) 변경 없음, rtw 객체 없음.
-- 권한: 새 함수와 찾기는 authenticated만(INVOKER, 주인 RLS 그대로), 트리거 함수는 실행권 없음 그대로.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 짝: docs/20270216000000_photo_words_shown.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270216000000')
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_photo_word_shown')
     or not ((select relrowsecurity from pg_class where oid = to_regclass('public.app_photo_words')) and (select count(*) from pg_policy where polrelid = to_regclass('public.app_photo_words')) = 1
         and (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_photo_words') and tgenabled = 'O' and tgname in ('app_photo_words_auto_fix', 'app_photo_words_hide_count')) = 2)
     or not ((select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
         (p.oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)') and md5(p.prosrc) = '29c36ca240502926b9fb08c070dc44d5' and not p.prosecdef and p.provolatile = 's' and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])=')
         or (p.oid = to_regprocedure('private.app_photo_words_auto_fix()') and md5(p.prosrc) = 'fe87888b27f7cb3f62bbd9d53ebfffca' and p.prosecdef and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))) = 2) then
    raise exception 'PHOTO_WORDS_SHOWN_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_photo_word_shown(w public.app_photo_words) returns boolean
language sql
immutable
security invoker
as $$
  select w.origin = 'me' or not coalesce(w.label like 'mlkit:%' or (w.label like 'clip:%' and (w.score < 0.01 or pg_catalog.split_part(w.label, ':', 3) = any (array[
    'weather-0044','weather-0045','weather-0050','weather-0051','weather-0052','weather-0053','weather-0054','weather-0055','weather-0043','weather-0040','weather-0007','weather-0010',
    'weather-0018','weather-0019','event-0092','scene-0199','weather-0021','food-0002','food-0003','food-0004','food-0005','food-0006','food-0007','scene-0004','scene-0005','scene-0006',
    'scene-0240','scene-0258','scene-0257','scene-0259','scene-0260','scene-0261','scene-0262','scene-0263','scene-0264','scene-0265','scene-0266','scene-0267','scene-0268','scene-0269',
    'scene-0270','scene-0272','person-0009','scene-0312','scene-0313','scene-0245','scene-0243','scene-0244','event-0180','scene-0242','event-0164','scene-0246','event-0045','event-0016',
    'animal-0037','animal-0038','scene-0332','scene-0330','scene-0333','scene-0334','scene-0326','scene-0327','scene-0328','scene-0315','scene-0339','scene-0340','scene-0341','scene-0343',
    'person-0005','person-0007','person-0006','event-0002','event-0019','event-0020','event-0021','event-0022','event-0018','event-0028','event-0029','event-0030','event-0031','event-0036',
    'event-0044','event-0047','event-0048','event-0049','event-0050','event-0051','event-0052','event-0053','event-0054','event-0057','event-0059','event-0060','event-0061','event-0062',
    'event-0063','event-0076','event-0083','event-0081','event-0084','event-0085','event-0086','event-0087','event-0088','event-0038','event-0096','event-0123','event-0147','event-0148',
    'event-0149','event-0152','event-0153','event-0155','event-0156','event-0157','sport-0161','event-0160','event-0161','event-0163','event-0165','event-0166','event-0167','event-0168',
    'event-0173','event-0172','event-0174','event-0175','event-0176','event-0177','event-0178','event-0179','event-0181','event-0183','event-0184','event-0185','scene-0029','scene-0030',
    'scene-0031','scene-0034','scene-0247','scene-0248','scene-0249','scene-0250','scene-0251','scene-0252','scene-0253','scene-0045','scene-0047','scene-0048','scene-0115','scene-0116',
    'scene-0113','scene-0112','scene-0109','scene-0276','scene-0275','scene-0278','scene-0279','scene-0346','scene-0349','scene-0172','scene-0171','scene-0169','scene-0170','scene-0178',
    'scene-0152','scene-0165','food-0986','food-0975','food-1005','food-1006','food-0962','object-0712','object-0713','place-0167','place-0168','place-0169','place-0170','place-0197',
    'place-0230','place-0229','place-0207','place-0208','place-0199','place-0209','place-0211','place-0213','place-0214','place-0328','place-0329','place-0330','place-0331','place-0332',
    'place-0333','place-0334','place-0215','place-0158','place-0396','place-0287','place-0288','place-0252','place-0407','place-0289','place-0420','place-0421','place-0423','place-0378',
    'color-0054','color-0055','color-0056','color-0057','color-0068','color-0026','color-0028','color-0033','color-0029','color-0030','color-0075','color-0074','color-0071','weather-0020',
    'scene-0290']))), false)
$$;
revoke all on function public.app_photo_word_shown(public.app_photo_words) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_word_shown(public.app_photo_words) to authenticated;

create or replace function public.app_photo_find(p_words text[], p_from date, p_to date, p_limit integer)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_words text[];
  v_n integer;
  v_limit integer := coalesce(p_limit, 2000);
  v_ws uuid[];
  v_out jsonb;
begin
  if auth.uid() is null then
    raise exception 'PHOTO_FIND_LOGIN_REQUIRED' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_words), 0) > 10
     or exists (select 1 from unnest(p_words) x where x is null or char_length(btrim(x)) > 30 or x ~ '[[:cntrl:]]')
     or v_limit < 1 or v_limit > 2000
     or (p_from is not null and p_to is not null and p_from > p_to) then
    raise exception 'PHOTO_FIND_INPUT_INVALID' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct lower(btrim(x))), '{}'::text[]) into v_words
    from unnest(p_words) x where btrim(x) <> '';
  v_n := cardinality(v_words);
  if v_n = 0 and p_from is null and p_to is null then
    raise exception 'PHOTO_FIND_INPUT_INVALID' using errcode = '22023';
  end if;
  -- 부른 사람이 주인인 작업공간(자기 줄만 읽힌다). 없으면 빈 결과.
  select coalesce(array_agg(wm.workspace_id), '{}'::uuid[]) into v_ws
    from public.app_workspace_members wm
   where wm.user_id = auth.uid() and wm.role = 'owner';

  with q as (
    select x as w, x || chr(1114111) as hi, replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') as p from unnest(v_words) x
  ), hits as (
    -- 낱말마다 그 낱말로 시작하는 줄만 색인으로 읽는다(lateral + offset 0: 낱말마다 따로 돌게 해, 묶어 둔 계획(generic plan)에서도 표를 통째로 읽지 않게).
    select pw.source, pw.item_key, pw.taken_day, q.w, 'word' as why
      from q cross join lateral (
        select x.source, x.item_key, x.taken_day from public.app_photo_words x
         where x.workspace_id = any(v_ws) and x.hidden_at is null
           and x.word_key ~>=~ q.w and x.word_key ~<~ q.hi and x.word_key like q.p || '%' and public.app_photo_word_shown(x)
        offset 0) pw
    union all
    select ti.source, ti.item_key, ti.taken_day, q.w, 'album'
      from public.app_photo_tags tg join q on lower(tg.name) like '%' || q.p || '%'
      join public.app_photo_tag_items ti on ti.tag_id = tg.id and ti.workspace_id = tg.workspace_id
     where tg.workspace_id = any(v_ws)
    union all
    select pw.source, pw.item_key, pw.taken_day, null, 'date'
      from public.app_photo_words pw where v_n = 0 and pw.workspace_id = any(v_ws) and pw.hidden_at is null
    union all
    select ti.source, ti.item_key, ti.taken_day, null, 'date'
      from public.app_photo_tag_items ti where v_n = 0 and ti.workspace_id = any(v_ws)
  ), photos as (
    select h.source, h.item_key, max(h.taken_day) as d,
           case when bool_or(h.why = 'word') then 'word' when bool_or(h.why = 'album') then 'album' else 'date' end as why
      from hits h
     group by h.source, h.item_key
    having count(distinct h.w) = v_n
  ), picked as (
    select * from photos ph
     where (p_from is null or ph.d >= p_from) and (p_to is null or ph.d <= p_to)
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('s', z.source, 'k', z.item_key, 'd', z.d, 'w', z.why)
                                        order by z.d desc nulls last, z.source, z.item_key)
                         from (select * from picked order by d desc nulls last, source, item_key limit v_limit) z), '[]'::jsonb),
    'more', (select count(*) from picked) > v_limit)
    into v_out;
  return v_out;
end
$$;

create or replace function private.app_photo_words_auto_fix()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fix record;
  w text := new.word;
begin
  if new.origin is distinct from 'auto' or new.word is null or not private.app_is_workspace_owner(new.workspace_id) then
    return new;
  end if;
  if exists (select 1 from public.app_photo_words p
              where p.workspace_id = new.workspace_id and p.source = new.source and p.item_key = new.item_key
                and pg_catalog.lower(p.word) = pg_catalog.lower(new.word) and p.hidden_at is not null) then
    return null;
  end if;
  select x.to_word, x.hides into fix from public.app_photo_word_fixes x
   where x.workspace_id = new.workspace_id and x.from_word = pg_catalog.lower(new.word);
  if found and fix.to_word is not null then
    w := fix.to_word;
  elsif found and fix.hides >= 3 then
    return null;
  end if;
  -- 옛 인식기(mlkit)가 붙인 같은 말이 있으면 새 줄 대신 그 줄을 이번 인식 결과로 바꾼다(겹침 무시로 새 결과가 버려지지 않게).
  if new.label like 'clip:%' then
    update public.app_photo_words p set label = new.label, score = new.score, updated_at = pg_catalog.now()
     where p.workspace_id = new.workspace_id and p.source = new.source and p.item_key = new.item_key
       and pg_catalog.lower(p.word) = pg_catalog.lower(w) and p.origin = 'auto' and p.hidden_at is null and p.label like 'mlkit:%';
    if found then
      return null;
    end if;
  end if;
  if w is distinct from new.word then
    if exists (select 1 from public.app_photo_words p
                where p.workspace_id = new.workspace_id and p.source = new.source and p.item_key = new.item_key
                  and pg_catalog.lower(p.word) = pg_catalog.lower(w)) then
      return null;
    end if;
    new.word := w;
  end if;
  return new;
end
$$;

revoke all on function public.app_photo_find(text[], date, date, integer) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_find(text[], date, date, integer) to authenticated;
revoke all on function private.app_photo_words_auto_fix() from public, anon, authenticated, service_role;

do $$
begin
  if not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_word_shown(public.app_photo_words)') and md5(p.prosrc) = 'dcb406b18ef35d75643aab1fa0fae362' and not p.prosecdef and p.provolatile = 'i' and p.proconfig is null and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))
     or not ((select relrowsecurity from pg_class where oid = to_regclass('public.app_photo_words')) and (select count(*) from pg_policy where polrelid = to_regclass('public.app_photo_words')) = 1
         and (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_photo_words') and tgenabled = 'O' and tgname in ('app_photo_words_auto_fix', 'app_photo_words_hide_count')) = 2)
     or not ((select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
         (p.oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)') and md5(p.prosrc) = '77f3364d7b3c245b464b5c049344e95c' and not p.prosecdef and p.provolatile = 's' and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])=')
         or (p.oid = to_regprocedure('private.app_photo_words_auto_fix()') and md5(p.prosrc) = '3d21bddd7e740767e834bf442521433b' and p.prosecdef and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))) = 2) then
    raise exception 'PHOTO_WORDS_SHOWN_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270216000000', 'photo_words_shown', array['#5626: app_photo_word_shown(row) one rule for which auto photo words are used (no mlkit, clip score >= 0.01, listed words off); app_photo_find uses it; auto word trigger takes over an mlkit row when the new model says the same word; no table, column, index, policy, RLS or row change']);
commit;
