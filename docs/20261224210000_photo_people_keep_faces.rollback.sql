begin;
-- 20261224210000_photo_people_keep_faces의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 표 삭제라 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 이 표를 쓰는 화면·폰 앱이 나갔으면 그쪽을 먼저 되돌린다.
-- 얼굴 줄은 하나도 지우지 않는다: 자리 없는 얼굴 중 '아님' 짝이 있는 것은 옛 rejected로(짝이 여럿이면 가장 먼저 만든 하나만 남음 — 옛 모양은 한 사람만 기억),
-- 짝이 없는 것은 얼굴마다 새 묶음 하나를 만들어 넣는다. 사람·묶음에 든 얼굴의 '아님' 짝과 [안 모으기]를 누른 때는 옛 모양에 둘 곳이 없어 사라진다.
-- 20261224220000_photo_people_merge_clash가 적용돼 있으면 그 짝 rollback을 먼저 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_photo_people, public.app_photo_clusters, public.app_photo_faces, public.app_photo_face_nots in access exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261224210000' and name = 'photo_people_keep_faces') <> 1 then
    raise exception 'PHOTO_PEOPLE_KEEP_FACES_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261224220000') then
    raise exception 'PHOTO_PEOPLE_KEEP_FACES_ROLLBACK_BLOCKED: roll back 20261224220000 first';
  end if;
end
$$;

drop function public.app_photo_people_unmerge(jsonb);
drop function public.app_photo_people_merge(uuid, uuid);
alter table public.app_photo_faces drop constraint app_photo_faces_state_check;
update public.app_photo_faces f set state = 'rejected',
    cand_person_id = (select n.person_id from public.app_photo_face_nots n where n.face_id = f.id order by n.created_at, n.person_id limit 1)
 where f.state <> 'ignored' and f.person_id is null and f.cluster_id is null and f.cand_person_id is null
   and exists (select 1 from public.app_photo_face_nots n where n.face_id = f.id);
insert into public.app_photo_clusters (id, workspace_id)
  select f.id, f.workspace_id from public.app_photo_faces f
   where f.state <> 'ignored' and f.person_id is null and f.cluster_id is null and f.cand_person_id is null
  on conflict (id) do nothing; -- 앞선 되돌리기가 만든 묶음이 빈 채 남아 있으면 그것을 다시 쓴다
update public.app_photo_faces f set state = 'cluster', cluster_id = f.id
 where f.state <> 'ignored' and f.person_id is null and f.cluster_id is null and f.cand_person_id is null;

drop table public.app_photo_face_nots;
alter table public.app_photo_clusters drop column hidden_at;
alter table public.app_photo_faces drop constraint app_photo_faces_cand_fkey, drop constraint app_photo_faces_cluster_fkey, drop constraint app_photo_faces_ws_id_key;
alter table public.app_photo_faces
  add constraint app_photo_faces_cluster_fkey foreign key (workspace_id, cluster_id) references public.app_photo_clusters (workspace_id, id) on delete cascade,
  add constraint app_photo_faces_cand_fkey foreign key (workspace_id, cand_person_id) references public.app_photo_people (workspace_id, id) on delete cascade,
  add constraint app_photo_faces_state_check check (
    (state = 'cluster' and cluster_id is not null and person_id is null and cand_person_id is null)
    or (state in ('auto', 'me') and person_id is not null and cluster_id is null and cand_person_id is null)
    or (state = 'pending' and cand_person_id is not null and person_id is null and cluster_id is null)
    or (state = 'rejected' and cand_person_id is not null and person_id is null and cluster_id is null)
    or (state = 'ignored' and person_id is null and cluster_id is null and cand_person_id is null and embedding is null));
delete from supabase_migrations.schema_migrations where version = '20261224210000' and name = 'photo_people_keep_faces';
commit;
