begin;
-- PHOTO-사람 작은 저장(요청 #5404 2번): 얼굴 숫자값은 일할 때만 두고, 얼굴 줄 수에 상한을 둔다. 설계 docs/design/photo-people-small.md.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 20261224210000_photo_people_keep_faces 뒤. 폰 앱 새 판(이 함수 둘을 부름)보다 먼저. 옛 앱은 이 함수를 부르지 않아 그대로 돈다.
-- 무엇:
--  1) app_photo_people_known(p_ver, p_sig, p_full): 폰이 견줄 기준 얼굴 숫자값을 한 번에 준다. 폰이 가진 표시(sig)와 같으면 '같음' 한 줄만 준다(나가는 데이터 줄이기).
--     사람마다 30개까지(내가 맞다고 한 얼굴이 있으면 그것만, 없으면 폰이 넣은 얼굴 — 앞과 같은 규칙), 이름 없는 묶음은 p_full일 때만 6개까지·모두 6,000개까지.
--     need = 숫자값이 비어 폰이 사진에서 다시 만들어야 할 얼굴(자리 없는 얼굴, 기준이 5개가 안 되는 사람의 얼굴).
--  2) app_photo_people_trim(p_scan): 사람마다 30개·묶음마다 6개를 넘는 숫자값을 비우고, 얼굴 줄이 20,000개를 넘으면 임시 줄(이름 없는 작은 묶음 → 묻는 중 → 큰 묶음)부터 지운다.
--     지우지 않는 것: 사람이 정해진 얼굴(auto·me), 안 모음(ignored), '아님' 짝이 있는 얼굴, 숨긴 묶음. ★옛 모양(128바이트보다 긴) 숫자값은 비우지도 지우지도 않는다 — 있던 자료는 짝이 되는 다음 migration(20270113001000)을 커맨드센터가 적용한 뒤에만 이 규칙에 든다.
--  3) app_photo_people_scan: 사진을 어디까지 훑었나와 버린 까닭별 개수(숫자만, 작업공간·출처마다 한 줄).
-- 권한(보안 규칙 3절): 새 표는 RLS 켬·정책 하나(authenticated, 읽기·지우기 = 주인, 넣기·고치기 = 주인 + photo_people). anon·PUBLIC·service_role 없음.
--   함수 둘 다 SECURITY INVOKER(표 권한·정책이 그대로 걸림)·search_path ''·authenticated만 실행. 있던 표의 정책·권한·칸·제약은 그대로.
-- 안 하는 것: 있는 줄 고치기·지우기(적용 자체는 자료를 바꾸지 않는다), rtw_* 객체.
-- 짝 파일: docs/20270113000000_photo_people_small.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270113000000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261224210000' and name = 'photo_people_keep_faces') <> 1
     or to_regclass('public.app_photo_people_scan') is not null
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_photo_people_known', 'app_photo_people_trim'))
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_is_workspace_owner(uuid)') and prosecdef)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef and proretset)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or (select count(*) from pg_class where oid in (to_regclass('public.app_photo_people'), to_regclass('public.app_photo_clusters'), to_regclass('public.app_photo_faces'), to_regclass('public.app_photo_face_nots')) and relrowsecurity) <> 4 then
    raise exception 'PHOTO_PEOPLE_SMALL_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_photo_people_scan (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  source text not null,
  scan integer not null,
  seen integer not null,
  total integer not null,
  with_face integer not null,
  kept integer not null,
  small integer not null,
  turned integer not null,
  no_eyes integer not null,
  low_res integer not null,
  over_max integer not null,
  failed integer not null,
  updated_at timestamptz not null default now(),
  constraint app_photo_people_scan_pkey primary key (workspace_id, source),
  constraint app_photo_people_scan_source_check check (source in ('phone', 'onedrive', 'gdrive')),
  constraint app_photo_people_scan_count_check check (0 <= all (array[scan, seen, total, with_face, kept, small, turned, no_eyes, low_res, over_max, failed]))
);
alter table public.app_photo_people_scan enable row level security;
revoke all on table public.app_photo_people_scan from public, anon, authenticated, service_role;
grant select, delete on table public.app_photo_people_scan to authenticated;
grant insert (workspace_id, source, scan, seen, total, with_face, kept, small, turned, no_eyes, low_res, over_max, failed, updated_at) on table public.app_photo_people_scan to authenticated;
grant update (scan, seen, total, with_face, kept, small, turned, no_eyes, low_res, over_max, failed, updated_at) on table public.app_photo_people_scan to authenticated;
create policy photo_people_scan_owner_all on public.app_photo_people_scan for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'photo_people'));

-- 답: {sig, same:true} 또는 {sig, people:[{id, me, y:[해…], v:[base64…]}], live:[묶음 번호 앞 8글자…], need:[{id, k, b, p}]} + p_full이면 clusters:[{id, v:[…]}].
create function public.app_photo_people_known(p_ver text, p_sig text, p_full boolean) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_ws uuid[];
  v_sig text;
  v_out jsonb;
begin
  if p_ver is null or char_length(p_ver) > 60 then
    raise exception 'PHOTO_PEOPLE_KNOWN_INPUT_INVALID' using errcode = '22023';
  end if;
  select coalesce(array_agg(wm.workspace_id), '{}'::uuid[]) into v_ws from public.app_workspace_members wm where wm.user_id = auth.uid() and wm.role = 'owner';
  -- 표시: 화면(사용자)이 바꾼 것만 담는다 — 사람 줄, 숨긴 묶음, 내가 정한 얼굴, '아님' 짝. 폰이 스스로 더한 얼굴은 폰의 사본이 이미 안다.
  select md5(coalesce((select string_agg(p.id::text, ',' order by p.id) from public.app_photo_people p where p.workspace_id = any (v_ws)), '')
      || '|' || coalesce((select string_agg(c.id::text, ',' order by c.id) from public.app_photo_clusters c where c.workspace_id = any (v_ws) and c.hidden_at is not null), '')
      || '|' || coalesce((select string_agg(f.id::text || f.person_id::text, ',' order by f.id) from public.app_photo_faces f where f.workspace_id = any (v_ws) and f.state = 'me'), '')
      || '|' || (select count(*)::text || ':' || coalesce(max(extract(epoch from n.created_at))::text, '') from public.app_photo_face_nots n where n.workspace_id = any (v_ws)))
    into v_sig;
  if not coalesce(p_full, false) and p_sig is not null and p_sig = v_sig then
    return jsonb_build_object('sig', v_sig, 'same', true);
  end if;

  with mine as materialized (
    select f.id, f.person_id, f.source, f.item_key, f.box, f.state = 'me' as me, f.embedding, coalesce(f.quality, 0) as q, coalesce(extract(year from f.taken_day), 0)::integer as y
      from public.app_photo_faces f where f.workspace_id = any (v_ws) and f.state in ('auto', 'me') and f.model_ver = p_ver
  ), has as (
    select m.person_id, coalesce(bool_or(m.me) filter (where m.embedding is not null), false) as mine,
           count(*) filter (where m.embedding is not null and m.me) as mv, count(*) filter (where m.embedding is not null) as av, bool_or(m.me) as any_me
      from mine m group by m.person_id
  ), byyear as (
    select m.*, h.mine, row_number() over (partition by m.person_id, m.y order by m.q desc, m.id) as n
      from mine m join has h on h.person_id = m.person_id where m.embedding is not null and (m.me or not h.mine)
  ), reps as (
    select b.*, row_number() over (partition by b.person_id order by b.n, b.q desc, b.id) as r from byyear b
  ), lack as (
    select m.id, m.item_key, m.box, m.person_id, row_number() over (partition by m.person_id order by m.q desc, m.id) as r
      from mine m join has h on h.person_id = m.person_id
     where m.embedding is null and m.source = 'phone' and ((h.any_me and m.me and h.mv < 5) or (not h.any_me and h.av < 5))
  )
  select jsonb_build_object('sig', v_sig,
    'people', (select coalesce(jsonb_agg(z.x), '[]'::jsonb) from (
        select jsonb_build_object('id', r.person_id, 'me', bool_or(r.me), 'y', jsonb_agg(r.y order by r.r), 'v', jsonb_agg(replace(encode(r.embedding, 'base64'), chr(10), '') order by r.r)) as x
          from reps r where r.r <= 30 group by r.person_id) z),
    'live', (select coalesce(jsonb_agg(left(c.id::text, 8)), '[]'::jsonb) from public.app_photo_clusters c where c.workspace_id = any (v_ws) and c.hidden_at is null),
    'need', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'k', z.item_key, 'b', to_jsonb(z.box), 'p', z.person_id)), '[]'::jsonb) from (
        select a.* from (select f.id, f.item_key, f.box, null::uuid as person_id from public.app_photo_faces f
           where f.workspace_id = any (v_ws) and f.state in ('pending', 'cluster') and f.person_id is null and f.cluster_id is null and f.cand_person_id is null
             and f.embedding is null and f.source = 'phone' and f.model_ver = p_ver order by f.created_at, f.id limit 100) a
        union all select l.id, l.item_key, l.box, l.person_id from lack l where l.r <= 5) z))
    into v_out;
  if coalesce(p_full, false) then
    v_out := v_out || jsonb_build_object('clusters', (select coalesce(jsonb_agg(z.x), '[]'::jsonb) from (
      select jsonb_build_object('id', k.cluster_id, 'v', jsonb_agg(replace(encode(k.embedding, 'base64'), chr(10), '') order by k.r)) as x from (
        select w.* from (
          select f.cluster_id, f.embedding, f.created_at, row_number() over (partition by f.cluster_id order by coalesce(f.quality, 0) desc, f.id) as r
            from public.app_photo_faces f join public.app_photo_clusters c on c.id = f.cluster_id and c.hidden_at is null
           where f.workspace_id = any (v_ws) and f.state = 'cluster' and f.model_ver = p_ver and f.embedding is not null) w
         where w.r <= 6 order by w.r, w.created_at desc limit 6000) k
       group by k.cluster_id) z));
  end if;
  return v_out;
end
$$;
revoke all on function public.app_photo_people_known(text, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_known(text, text, boolean) to authenticated;

-- 답: {rows: 남은 얼굴 줄, emptied: 비운 숫자값, gone: 지운 임시 줄}. 숫자만.
create function public.app_photo_people_trim(p_scan jsonb) returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  c_rows constant integer := 20000;  -- 얼굴 줄 상한(작업공간마다)
  c_slack constant integer := 1000;  -- 넘으면 이만큼 더 비워, 실행마다 조금씩 지우지 않게
  c_temp constant integer := 1000;   -- 정해진 얼굴만으로 꽉 차도 남겨 둘 임시 줄
  v_ws uuid;
  v_emptied integer := 0;
  v_n integer := 0;
  v_rows integer;
  v_temp integer;
  v_gone integer := 0;
  v_nots uuid[];
  v_hidden uuid[];
  v_ids uuid[];
begin
  select wm.workspace_id into v_ws from public.app_workspace_members wm where wm.user_id = auth.uid() and wm.role = 'owner' order by wm.workspace_id limit 1;
  if v_ws is null then
    raise exception 'PHOTO_PEOPLE_TRIM_NO_WORKSPACE' using errcode = 'P0002';
  end if;

  -- 1. 사람마다 기준 얼굴 30개만(내가 정한 것 먼저, 해마다 고르게, 잘 나온 것부터). 옛 모양은 건드리지 않는다.
  with ranked as (
    select b.id, b.small, row_number() over (partition by b.person_id order by b.me desc, b.n, b.q desc, b.id) as r from (
      select f.id, f.person_id, f.state = 'me' as me, coalesce(f.quality, 0) as q, octet_length(f.embedding) <= 128 as small,
             row_number() over (partition by f.person_id, f.state, extract(year from f.taken_day) order by coalesce(f.quality, 0) desc, f.id) as n
        from public.app_photo_faces f where f.workspace_id = v_ws and f.state in ('auto', 'me') and f.embedding is not null) b)
  update public.app_photo_faces f set embedding = null from ranked k where f.id = k.id and f.workspace_id = v_ws and k.r > 30 and k.small;
  get diagnostics v_emptied = row_count;

  -- 2. 이름 없는 묶음마다 6개만.
  with ranked as (
    select f.id, octet_length(f.embedding) <= 128 as small, row_number() over (partition by f.cluster_id order by coalesce(f.quality, 0) desc, f.id) as r
      from public.app_photo_faces f where f.workspace_id = v_ws and f.state = 'cluster' and f.cluster_id is not null and f.embedding is not null)
  update public.app_photo_faces f set embedding = null from ranked k where f.id = k.id and f.workspace_id = v_ws and k.r > 6 and k.small;
  get diagnostics v_n = row_count;
  v_emptied := v_emptied + v_n;

  -- 3. 줄 상한: 넘으면 임시 줄부터 지운다. 사람이 정해진 얼굴·안 모음·'아님' 짝이 있는 얼굴·숨긴 묶음은 지우지 않는다.
  select count(*) into v_rows from public.app_photo_faces f where f.workspace_id = v_ws;
  if v_rows > c_rows then
    -- 번호 묶음은 배열로, 묶음 크기는 창 함수로 센다(같은 줄을 다시 이으면 임시 줄 6천 개에 7초가 걸렸다).
    v_nots := array(select n.face_id from public.app_photo_face_nots n where n.workspace_id = v_ws);
    v_hidden := array(select c.id from public.app_photo_clusters c where c.workspace_id = v_ws and c.hidden_at is not null);
    with temp as (
      select f.id, f.cluster_id, f.taken_day, f.created_at, dense_rank() over (partition by f.cluster_id order by f.source, f.item_key) as photo
        from public.app_photo_faces f
       where f.workspace_id = v_ws and f.state in ('cluster', 'pending') and (f.embedding is null or octet_length(f.embedding) <= 128)
         and f.id <> all (v_nots) and (f.cluster_id is null or f.cluster_id <> all (v_hidden))
    ), sized as (
      select t.id, t.cluster_id, case when t.cluster_id is null then null else max(t.photo) over g end as photos,
             case when t.cluster_id is null then t.taken_day else max(t.taken_day) over g end as day,
             case when t.cluster_id is null then t.created_at else max(t.created_at) over g end as made
        from temp t window g as (partition by t.cluster_id)
    ), ordered as (
      select s.id, row_number() over (order by
          case when s.photos < 3 then 0 when s.photos is null then 1 else 2 end,  -- 화면에 보이지 않는 작은 묶음 → 묻는 중 → 보이는 묶음
          s.made > now() - interval '1 day',                                     -- 방금 모으는 중인 것은 뒤로
          s.photos, s.day nulls first, s.cluster_id, s.id) as n, count(*) over () as all_n
        from sized s)
    select coalesce(array_agg(o.id), '{}'::uuid[]) into v_ids from ordered o where o.n <= least(v_rows - (c_rows - c_slack), o.all_n - c_temp);
    delete from public.app_photo_faces f where f.workspace_id = v_ws and f.id = any (v_ids);
    get diagnostics v_gone = row_count;
  end if;
  -- 얼굴이 하나도 없는 옛 묶음 줄(하루 지난 것만 — 폰이 막 만든 묶음은 얼굴이 곧 온다).
  v_ids := array(select distinct f.cluster_id from public.app_photo_faces f where f.workspace_id = v_ws and f.cluster_id is not null);
  delete from public.app_photo_clusters c where c.workspace_id = v_ws and c.hidden_at is null and c.created_at < now() - interval '1 day' and c.id <> all (v_ids);

  if p_scan is not null then
    insert into public.app_photo_people_scan as s (workspace_id, source, scan, seen, total, with_face, kept, small, turned, no_eyes, low_res, over_max, failed, updated_at)
    values (v_ws, coalesce(p_scan ->> 'source', 'phone'), (p_scan ->> 'scan')::integer, (p_scan ->> 'seen')::integer, (p_scan ->> 'total')::integer, (p_scan ->> 'with_face')::integer,
            (p_scan ->> 'kept')::integer, (p_scan ->> 'small')::integer, (p_scan ->> 'turned')::integer, (p_scan ->> 'no_eyes')::integer, (p_scan ->> 'low_res')::integer,
            (p_scan ->> 'over_max')::integer, (p_scan ->> 'failed')::integer, now())
    on conflict (workspace_id, source) do update set scan = excluded.scan, seen = excluded.seen, total = excluded.total, with_face = excluded.with_face, kept = excluded.kept,
      small = excluded.small, turned = excluded.turned, no_eyes = excluded.no_eyes, low_res = excluded.low_res, over_max = excluded.over_max, failed = excluded.failed, updated_at = excluded.updated_at
      where s.workspace_id = v_ws;
  end if;
  return jsonb_build_object('rows', v_rows - v_gone, 'emptied', v_emptied, 'gone', v_gone);
end
$$;
revoke all on function public.app_photo_people_trim(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_trim(jsonb) to authenticated;

do $$
begin
  if (select count(*) from pg_proc p where p.oid in ('public.app_photo_people_known(text,text,boolean)'::regprocedure, 'public.app_photo_people_trim(jsonb)'::regprocedure)
        and not p.prosecdef and p.proconfig = array['search_path=""']
        and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 2
     or not (select relrowsecurity from pg_class where oid = 'public.app_photo_people_scan'::regclass)
     or (select count(*) from pg_policy where polrelid = 'public.app_photo_people_scan'::regclass) <> 1
     or has_any_column_privilege('anon', 'public.app_photo_people_scan', 'select,insert,update') or has_any_column_privilege('service_role', 'public.app_photo_people_scan', 'select,insert,update')
     or has_table_privilege('anon', 'public.app_photo_people_scan', 'delete,truncate') or has_table_privilege('service_role', 'public.app_photo_people_scan', 'delete,truncate')
     or has_column_privilege('authenticated', 'public.app_photo_people_scan', 'workspace_id', 'update') then
    raise exception 'PHOTO_PEOPLE_SMALL_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270113000000', 'photo_people_small', array['PHOTO-people small store: app_photo_people_known(ver, sig, full) comparison vectors only when the screen changed something; app_photo_people_trim(scan) keeps 30 vectors per person, 6 per unnamed group and at most 20,000 face rows, never touching vectors longer than 128 bytes; app_photo_people_scan counts. security invoker, authenticated only']);
commit;
