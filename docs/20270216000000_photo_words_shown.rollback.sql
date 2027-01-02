begin;
-- 20270216000000_photo_words_shown의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 두 함수를 전 본문으로 다시 정의하고 새 함수 하나를 지운다). 새 쿼리 창(+)에서 실행한다.
-- 되돌리는 것: 찾기는 모든 자동 말을 다시 쓰고, 트리거는 새 결과를 겹침 무시로 둔다. 화면은 이 함수가 없으면 전처럼 모든 말을 보인다(app/photo-words.js).
-- 되돌리지 않는 것: 그사이 새 모델 결과로 바뀐 줄의 label·점수(낱말·사진은 같다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270216000000' and name = 'photo_words_shown') <> 1
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_word_shown(public.app_photo_words)') and md5(p.prosrc) = 'dcb406b18ef35d75643aab1fa0fae362' and not p.prosecdef and p.provolatile = 'i' and p.proconfig is null and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))
     or not ((select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
         (p.oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)') and md5(p.prosrc) = '77f3364d7b3c245b464b5c049344e95c' and not p.prosecdef and p.provolatile = 's' and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])=')
         or (p.oid = to_regprocedure('private.app_photo_words_auto_fix()') and md5(p.prosrc) = '3d21bddd7e740767e834bf442521433b' and p.prosecdef and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))) = 2) then
    raise exception 'PHOTO_WORDS_SHOWN_ROLLBACK_BLOCKED: record or functions differ; stop';
  end if;
end
$$;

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
           and x.word_key ~>=~ q.w and x.word_key ~<~ q.hi and x.word_key like q.p || '%'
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
  w text;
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
  if not found then
    return new;
  end if;
  if fix.to_word is not null then
    w := fix.to_word;
    if exists (select 1 from public.app_photo_words p
                where p.workspace_id = new.workspace_id and p.source = new.source and p.item_key = new.item_key
                  and pg_catalog.lower(p.word) = pg_catalog.lower(w)) then
      return null;
    end if;
    new.word := w;
    return new;
  end if;
  if fix.hides >= 3 then
    return null;
  end if;
  return new;
end
$$;

revoke all on function public.app_photo_find(text[], date, date, integer) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_find(text[], date, date, integer) to authenticated;
revoke all on function private.app_photo_words_auto_fix() from public, anon, authenticated, service_role;

drop function public.app_photo_word_shown(public.app_photo_words);

do $$
begin
  if not ((select count(*) from pg_proc p where p.proconfig = array['search_path=""'] and (
         (p.oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)') and md5(p.prosrc) = '29c36ca240502926b9fb08c070dc44d5' and not p.prosecdef and p.provolatile = 's' and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])=')
         or (p.oid = to_regprocedure('private.app_photo_words_auto_fix()') and md5(p.prosrc) = 'fe87888b27f7cb3f62bbd9d53ebfffca' and p.prosecdef and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))) = 2)
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_photo_word_shown') then
    raise exception 'PHOTO_WORDS_SHOWN_ROLLBACK_POSTCHECK_FAILED; stop';
  end if;
end
$$;

delete from supabase_migrations.schema_migrations where version = '20270216000000' and name = 'photo_words_shown';
commit;
