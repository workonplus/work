begin;
-- 20270221000000_photo_descs의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 찾기를 앞 원문(20270217000000)으로 돌리고 새 표·함수 둘과 기록 1행을 지운다. 새 쿼리 창(+)에서 실행한다.
-- 쓴 설명이 한 줄이라도 있으면 멈춘다(사용자 글이다). 글은 남기고 찾기만 급히 앞 모양으로 돌릴 때는 아래 create or replace function … $$; 한 덩어리만 begin;·commit; 사이에 넣어 실행한다.
-- 화면은 표가 없으면 전처럼 구글 드라이브 사진에만 설명을 보인다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not ((select count(*) from supabase_migrations.schema_migrations where version = '20270221000000' and name = 'photo_descs') = 1) or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)') and md5(p.prosrc) = 'd97db46191f0b64cfaaa953ebd9e7447' and not p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])=')) then
    raise exception 'PHOTO_DESCS_ROLLBACK_BLOCKED: migration record or function differs';
  end if;
  if exists (select 1 from public.app_photo_descs) then
    raise exception 'PHOTO_DESCS_ROLLBACK_BLOCKED: descriptions saved; decide them first';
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
revoke all on function public.app_photo_find(text[], date, date, integer) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_find(text[], date, date, integer) to authenticated;
drop function public.app_photo_desc_save(jsonb);
drop function private.app_photo_desc_drive(text[], date[]);
drop table public.app_photo_descs;
delete from supabase_migrations.schema_migrations where version = '20270221000000' and name = 'photo_descs';
commit;
