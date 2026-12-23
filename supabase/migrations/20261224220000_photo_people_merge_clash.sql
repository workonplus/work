begin;
-- PHOTO-사람 ②-3(요청 #3652 ③ 앞 단계, #5039 검토 3-1): 두 사람을 합칠 때 "그 사람 맞나요?"이면서 '그 사람 아님'이 되는 얼굴을 자리 없는 얼굴로 돌린다.
-- 설계 docs/design/photo-people-db-fix.md 2-3절. 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 20261224210000_photo_people_keep_faces 뒤. 이 함수를 부르는 화면·앱이 아직 없다.
-- 무엇: 함수 둘의 본문만 바꾼다(이름·인자·반환·권한 그대로).
--  1) app_photo_people_merge: 묻는 중인 얼굴에 두 사람 중 하나라도 '아님'이 있으면 묻는 사람을 비운다. '아님' 짝은 그대로 남는다. 돌린 얼굴 번호를 되돌릴 값(free_from·free_to)에 더한다.
--  2) app_photo_people_unmerge: 그 얼굴이 아직 자리 없는 얼굴이면 원래 묻던 사람으로 돌려놓는다. 옛 모양의 되돌릴 값(두 칸 없음)도 받는다.
-- 권한: SECURITY INVOKER·search_path ''·authenticated만 실행 그대로. 안 하는 것: 표·칸·정책·자료 변경.
-- 짝 파일: docs/20261224220000_photo_people_merge_clash.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261224220000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261224210000' and name = 'photo_people_keep_faces') <> 1
     or (select count(*) from pg_proc where oid in (to_regprocedure('public.app_photo_people_merge(uuid,uuid)'), to_regprocedure('public.app_photo_people_unmerge(jsonb)'))
         and not prosecdef and proconfig = array['search_path=""'] and prosrc ~ 'from_nots' and prosrc !~ 'free_from') <> 2 then
    raise exception 'PHOTO_PEOPLE_MERGE_CLASH_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create or replace function public.app_photo_people_merge(p_from uuid, p_to uuid) returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_name text;
  v_undo jsonb;
  v_free_from uuid[];
  v_free_to uuid[];
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception using errcode = '22023', message = 'PHOTO_PEOPLE_MERGE_BAD_REQUEST';
  end if;
  perform 1 from public.app_photo_people where id in (p_from, p_to) order by id for update;
  select workspace_id, name into v_ws, v_name from public.app_photo_people where id = p_from;
  if v_ws is null or not exists (select 1 from public.app_photo_people where id = p_to and workspace_id = v_ws) then
    raise exception using errcode = 'P0002', message = 'PHOTO_PEOPLE_MERGE_GONE';
  end if;
  -- 엇갈릴 얼굴: 둘 중 한 사람인지 묻는 중인데 둘 중 한 사람에게 '아님'이 있는 얼굴. 합치면 "그 사람 맞나요?"이면서 '그 사람 아님'이 된다.
  v_free_from := array(select f.id from public.app_photo_faces f where f.workspace_id = v_ws and f.cand_person_id = p_from
    and exists (select 1 from public.app_photo_face_nots n where n.workspace_id = v_ws and n.face_id = f.id and n.person_id in (p_from, p_to)));
  v_free_to := array(select f.id from public.app_photo_faces f where f.workspace_id = v_ws and f.cand_person_id = p_to
    and exists (select 1 from public.app_photo_face_nots n where n.workspace_id = v_ws and n.face_id = f.id and n.person_id in (p_from, p_to)));
  select jsonb_build_object('ws', v_ws, 'from', p_from, 'to', p_to, 'name', v_name,
      'faces', (select coalesce(jsonb_agg(f.id), '[]'::jsonb) from public.app_photo_faces f where f.workspace_id = v_ws and f.person_id = p_from),
      'cands', (select coalesce(jsonb_agg(f.id), '[]'::jsonb) from public.app_photo_faces f where f.workspace_id = v_ws and f.cand_person_id = p_from and not (f.id = any (v_free_from))),
      'free_from', to_jsonb(v_free_from), 'free_to', to_jsonb(v_free_to),
      'from_nots', (select coalesce(jsonb_agg(n.face_id), '[]'::jsonb) from public.app_photo_face_nots n where n.workspace_id = v_ws and n.person_id = p_from),
      'to_nots', (select coalesce(jsonb_agg(n.face_id), '[]'::jsonb) from public.app_photo_face_nots n where n.workspace_id = v_ws and n.person_id = p_to))
    into v_undo;
  update public.app_photo_faces set person_id = p_to where workspace_id = v_ws and person_id = p_from;
  -- '아님'이 이긴다: 엇갈릴 얼굴은 묻지 않고 자리 없는 얼굴로 돌린다(폰이 다음 묶기 때 다시 견준다).
  update public.app_photo_faces set cand_person_id = null where workspace_id = v_ws and id = any (v_free_from || v_free_to);
  update public.app_photo_faces set cand_person_id = p_to where workspace_id = v_ws and cand_person_id = p_from;
  insert into public.app_photo_face_nots (workspace_id, face_id, person_id)
    select v_ws, n.face_id, p_to from public.app_photo_face_nots n where n.workspace_id = v_ws and n.person_id = p_from
    on conflict do nothing;
  -- 같은 사람이라고 정했으니, 이제 p_to에 든 얼굴의 'p_to 아님' 짝은 맞지 않는다.
  delete from public.app_photo_face_nots n using public.app_photo_faces f
   where n.workspace_id = v_ws and n.person_id = p_to and f.workspace_id = v_ws and f.id = n.face_id and f.person_id = p_to;
  delete from public.app_photo_people where id = p_from and workspace_id = v_ws;
  if not found then
    raise exception using errcode = 'P0002', message = 'PHOTO_PEOPLE_MERGE_GONE';
  end if;
  return v_undo;
end
$$;
revoke all on function public.app_photo_people_merge(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_merge(uuid, uuid) to authenticated;

create or replace function public.app_photo_people_unmerge(p_undo jsonb) returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_ws uuid := (p_undo ->> 'ws')::uuid;
  v_from uuid := (p_undo ->> 'from')::uuid;
  v_to uuid := (p_undo ->> 'to')::uuid;
  v_faces uuid[];
  v_cands uuid[];
  v_free_from uuid[];
  v_free_to uuid[];
  v_from_nots uuid[];
  v_to_nots uuid[];
begin
  if v_ws is null or v_from is null or v_to is null or v_from = v_to
     or jsonb_typeof(p_undo -> 'faces') is distinct from 'array' or jsonb_typeof(p_undo -> 'cands') is distinct from 'array'
     or jsonb_typeof(p_undo -> 'from_nots') is distinct from 'array' or jsonb_typeof(p_undo -> 'to_nots') is distinct from 'array' then
    raise exception using errcode = '22023', message = 'PHOTO_PEOPLE_MERGE_BAD_REQUEST';
  end if;
  -- 번호 묶음은 배열로 바꿔 견준다(in (select …)로 쓰면 얼굴 5,000개를 되돌리는 데 15초가 걸렸다).
  v_faces := array(select x::uuid from jsonb_array_elements_text(p_undo -> 'faces') x);
  v_cands := array(select x::uuid from jsonb_array_elements_text(p_undo -> 'cands') x);
  v_free_from := array(select x::uuid from jsonb_array_elements_text(coalesce(p_undo -> 'free_from', '[]'::jsonb)) x);
  v_free_to := array(select x::uuid from jsonb_array_elements_text(coalesce(p_undo -> 'free_to', '[]'::jsonb)) x);
  v_from_nots := array(select x::uuid from jsonb_array_elements_text(p_undo -> 'from_nots') x);
  v_to_nots := array(select x::uuid from jsonb_array_elements_text(p_undo -> 'to_nots') x);
  perform 1 from public.app_photo_people where id = v_to and workspace_id = v_ws for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'PHOTO_PEOPLE_MERGE_GONE';
  end if;
  insert into public.app_photo_people (id, workspace_id, name) values (v_from, v_ws, p_undo ->> 'name');
  update public.app_photo_faces set person_id = v_from where workspace_id = v_ws and person_id = v_to
    and id = any (v_faces);
  update public.app_photo_faces set cand_person_id = v_from where workspace_id = v_ws and cand_person_id = v_to
    and id = any (v_cands);
  -- 합치며 자리 없는 얼굴로 돌린 것은 아직 자리가 없을 때만 다시 묻는 얼굴로(그사이 폰이 묶었거나 사용자가 정했으면 그대로).
  update public.app_photo_faces set cand_person_id = v_from where workspace_id = v_ws and state = 'pending' and cand_person_id is null and id = any (v_free_from);
  update public.app_photo_faces set cand_person_id = v_to where workspace_id = v_ws and state = 'pending' and cand_person_id is null and id = any (v_free_to);
  delete from public.app_photo_face_nots where workspace_id = v_ws and person_id = v_to
    and face_id = any (v_from_nots) and not (face_id = any (v_to_nots));
  -- 지금 그 사람에 들어 있는 얼굴에는 '그 사람 아님'을 되살리지 않는다.
  insert into public.app_photo_face_nots (workspace_id, face_id, person_id)
    select v_ws, f.id, k.person from (
        select x as face, v_from as person from unnest(v_from_nots) x
        union all select x, v_to from unnest(v_to_nots) x) k
      join public.app_photo_faces f on f.id = k.face and f.workspace_id = v_ws and f.person_id is distinct from k.person
    on conflict do nothing;
end
$$;
revoke all on function public.app_photo_people_unmerge(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_people_unmerge(jsonb) to authenticated;

do $$
begin
  if (select count(*) from pg_proc p where p.oid in ('public.app_photo_people_merge(uuid,uuid)'::regprocedure, 'public.app_photo_people_unmerge(jsonb)'::regprocedure)
        and not p.prosecdef and p.proconfig = array['search_path=""'] and p.prosrc ~ 'free_from'
        and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')) <> 2 then
    raise exception 'PHOTO_PEOPLE_MERGE_CLASH_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261224220000', 'photo_people_merge_clash', array['PHOTO-people 2-3: app_photo_people_merge frees asked faces that carry a not for either person (free_from/free_to in the undo value); app_photo_people_unmerge restores them while still free. Same signatures and grants, security invoker']);
commit;
