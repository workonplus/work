begin;
-- 20261229060000_ties_similar의 짝 되돌리기(SQL Editor·폰 경로 C 전용: 함수 삭제·정책 바꾸기는 승인형 workflow rollback 모드 대상 아님). 새 쿼리 창(+)에서 실행한다.
-- 하는 일: 비슷한 기록 함수를 지우고, 추천에서 뺀 기록 표의 검사·정책을 앞 판(검사 20261211091000, 정책 20261220070100)으로 돌리고 기록 1행을 지운다.
-- 사업 보고 제안을 거절한 줄('meeting')이 있으면 멈춘다(그 줄을 버릴지는 사람이 정한다).
-- 되돌린 뒤 화면: [비슷한 것 찾기]를 누르면 '찾지 못했어요' 한 줄만 나온다. 다른 연결 기능은 그대로다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_note_related_hidden in share row exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229060000' and name = 'ties_similar') <> 1 then
    raise exception 'TIES_SIMILAR_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from public.app_note_related_hidden where target_kind = 'meeting') then
    raise exception 'TIES_SIMILAR_ROLLBACK_BLOCKED: meeting rows exist';
  end if;
end
$$;

drop function public.app_ties_similar(text, text);
alter table public.app_note_related_hidden drop constraint app_note_related_hidden_kind_check;
alter table public.app_note_related_hidden add constraint app_note_related_hidden_kind_check check (target_kind in ('note', 'document'));
drop policy note_related_hidden_owner_all on public.app_note_related_hidden;
create policy note_related_hidden_owner_all on public.app_note_related_hidden for all to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (
    private.app_is_workspace_owner(workspace_id)
    and exists (
      select 1 from public.app_notes n
      where n.id = note_id and n.workspace_id = app_note_related_hidden.workspace_id and n.kind = 'note')
    and (
      (target_kind = 'note' and exists (
        select 1 from public.app_notes n
        where n.id = target_id and n.workspace_id = app_note_related_hidden.workspace_id and n.kind = 'note'))
      or (target_kind = 'document' and exists (
        select 1 from public.app_documents d
        where d.id = target_id and d.workspace_id = app_note_related_hidden.workspace_id))));

delete from supabase_migrations.schema_migrations where version = '20261229060000' and name = 'ties_similar';
commit;
