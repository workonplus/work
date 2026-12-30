begin;
-- 자료 영구 삭제·30일 비우기·이전 파일 정리가 '이 파일을 할 일 첨부로 쓰나'를 물을 수 있게 하는 읽기 전용 함수 하나.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 왜: Edge document-actions·drive-summary는 지우기 전에 서버 키로 app_task_attachments를 읽는데, 이 표는 service_role 권한이 없다(20261022003000).
--   그래서 늘 거절되고 '확인하지 못함'으로 멈춰 지울 수 없었다. 표 권한을 넓히지 않고, 물은 파일 번호에만 답하는 좁은 길을 둔다.
-- 무엇: public.app_task_attachment_refs(p_workspace uuid, p_file_ids text[]) → (drive_file_id)
--   그 작업공간에서, 물은 파일 번호 가운데 할 일 첨부로 쓰는 것만. 할 일 번호·파일 이름·크기·시각은 돌려주지 않는다.
--   빈 답은 '아무도 안 쓴다'는 뜻이라, 물음이 잘못되면(빈 값·200개 넘음) 빈 답 대신 오류로 멈춘다(부른 쪽은 지우지 않음).
--   SECURITY DEFINER·빈 search_path·STABLE(쓰기 없음), service_role만 실행. 같은 모양: public.app_document_file_refs(uuid,text[]) — 그것은 로그인한 주인만.
-- 안 하는 것: 표·칸·행·정책·RLS·표 권한 변경, 기존 함수 변경, rtw_*.
-- 짝: docs/20270131003000_task_attachment_refs.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270131003000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261022003000' and name = 'task_attachments') <> 1
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_task_attachments') and not attisdropped
           and attname in ('workspace_id', 'drive_file_id')) <> 2
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_task_attachments'))
     or has_any_column_privilege('service_role', 'public.app_task_attachments', 'select')
     or to_regprocedure('public.app_task_attachment_refs(uuid,text[])') is not null then
    raise exception 'TASK_ATTACHMENT_REFS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_task_attachment_refs(p_workspace uuid, p_file_ids text[])
returns table (drive_file_id text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_workspace is null or p_file_ids is null or pg_catalog.cardinality(p_file_ids) not between 1 and 200
     or pg_catalog.array_position(p_file_ids, null) is not null then
    raise exception 'TASK_ATTACHMENT_REFS_ARGS' using errcode = '22023';
  end if;
  return query
    select a.drive_file_id from public.app_task_attachments a
     where a.workspace_id = p_workspace and a.drive_file_id = any (p_file_ids);
end
$$;
revoke all on function public.app_task_attachment_refs(uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function public.app_task_attachment_refs(uuid, text[]) to service_role;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270131003000', 'task_attachment_refs', array['Library purge fix: new read-only SECURITY DEFINER function public.app_task_attachment_refs(uuid, text[]) returns which of the asked Drive file ids are task attachments in one workspace, empty search_path, service_role execute only; no table grant, policy, column or row changed']);
commit;
