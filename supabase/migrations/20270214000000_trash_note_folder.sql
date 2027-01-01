begin;
-- SEC-기능PIN잠금(이슈 5595, 설계 docs/design/feature-pin-lock.md 7절): 휴지통 목록의 노트 줄에 그 노트의 폴더 두 칸(folder_id·folder)을 더한다.
-- 까닭: 휴지통 노트는 숨김 정책으로 화면이 읽을 수 없어, 잠근 폴더의 노트인지 화면이 알 길이 이 목록뿐이다. 칸이 없으면 화면은 노트 잠금이 걸려 있는 동안 지운 노트를 모두 가린다.
--  1) public.app_trash_list(text)를 저장소 마지막 원문(20261218100000)에서 같은 서명·같은 권한으로 교체한다. 달라지는 것은 종류 'note' 줄의 끝 두 칸뿐이다.
-- 그대로인 것: 주인 확인(private.app_is_workspace_owner), security definer, 빈 search_path, 실행권(authenticated만), 다른 종류의 줄, 되살리기·영구 삭제 함수, 표·정책·행.
-- 짝 파일: docs/20270214000000_trash_note_folder.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270214000000')
     or not ((select count(*) from supabase_migrations.schema_migrations where version='20261218100000' and name='document_trash_db')=1)
     or not ((select count(*) from pg_attribute where attrelid=to_regclass('public.app_notes') and not attisdropped and attname in ('id','workspace_id','kind','title','raw_text','metadata','attachments','occurred_at','deleted_at'))=9 and (select atttypid::regtype::text from pg_attribute where attrelid=to_regclass('public.app_notes') and attname='metadata')='jsonb')
     or to_regprocedure('private.app_is_workspace_owner(uuid)') is null
     -- 교체하는 함수가 저장소의 마지막 원문·권한 그대로여야 한다.
     or not ((select count(*) from pg_proc where oid=to_regprocedure('public.app_trash_list(text)') and prosecdef and provolatile='s' and proconfig=array['search_path=""'] and md5(prosrc)='94017055beec012a65080d0960b4e8bd')=1)
     or not (has_function_privilege('authenticated',to_regprocedure('public.app_trash_list(text)'),'execute') and not has_function_privilege('anon',to_regprocedure('public.app_trash_list(text)'),'execute') and not has_function_privilege('service_role',to_regprocedure('public.app_trash_list(text)'),'execute') and not exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where p.oid=to_regprocedure('public.app_trash_list(text)') and x.grantee=0)) then
    raise exception 'TRASH_NOTE_FOLDER_PREREQUISITE_CHANGED: schema differs; stop';
  end if;
end
$$;

create or replace function public.app_trash_list(p_kind text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_kind = 'project' then
    return coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'kind', 'project',
               'id', s.id,
               'workspace_id', s.workspace_id,
               'name', s.name,
               'parent_id', s.parent_id,
               'deleted_at', s.deleted_at,
               'child_count', (select pg_catalog.count(*) from public.app_spaces c
                                where c.deleted_root_id = s.id and c.id <> s.id),
               'parent_in_trash', coalesce((select p.deleted_at is not null from public.app_spaces p where p.id = s.parent_id), false))
             order by s.deleted_at desc, s.id)
      from public.app_spaces s
      where s.deleted_at is not null
        and s.deleted_root_id = s.id
        and private.app_is_workspace_owner(s.workspace_id)
    ), '[]'::jsonb);
  elsif p_kind = 'organization' then
    return coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'kind', 'organization',
               'id', o.id,
               'workspace_id', o.workspace_id,
               'name', o.name,
               'deleted_at', o.deleted_at)
             order by o.deleted_at desc, o.id)
      from public.app_suborganizations o
      where o.deleted_at is not null
        and private.app_is_workspace_owner(o.workspace_id)
    ), '[]'::jsonb);
  elsif p_kind = 'report' then
    return coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'kind', 'report',
               'id', m.id,
               'workspace_id', m.workspace_id,
               'title', m.title,
               'series_name', m.series_name,
               'round_no', m.round_no,
               'meeting_at', m.meeting_at,
               'activity_kind', m.activity_kind,
               'deleted_at', m.deleted_at)
             order by m.deleted_at desc, m.id)
      from public.app_meetings m
      where m.deleted_at is not null
        and private.app_is_workspace_owner(m.workspace_id)
    ), '[]'::jsonb);
  elsif p_kind = 'library_folder' then
    return coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'kind', 'library_folder',
               'id', f.id,
               'workspace_id', f.workspace_id,
               'name', f.name,
               'project_id', f.project_id,
               'project_name', (select sp.name from public.app_spaces sp where sp.id = f.project_id),
               'parent_id', f.parent_id,
               'deleted_at', f.deleted_at,
               'child_count', (select pg_catalog.count(*) from public.app_library_folders c
                                where c.deleted_root_id = f.id and c.id <> f.id),
               'file_count', (select pg_catalog.count(*) from public.app_library_folder_items i
                               join public.app_library_folders c on c.id = i.folder_id
                              where c.deleted_root_id = f.id),
               'parent_in_trash', coalesce((select p.deleted_at is not null from public.app_library_folders p where p.id = f.parent_id), false))
             order by f.deleted_at desc, f.id)
      from public.app_library_folders f
      where f.deleted_at is not null
        and f.deleted_root_id = f.id
        and private.app_is_workspace_owner(f.workspace_id)
    ), '[]'::jsonb);
  elsif p_kind = 'note' then
    -- 노트·업데이트(app_notes 종류 basket·note): 휴지통 행 전부. 본문 앞부분만 미리보기로 준다(소유자 본인에게만).
    return coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'kind', 'note',
               'id', n.id,
               'workspace_id', n.workspace_id,
               'note_kind', n.kind,
               'title', n.title,
               'preview', pg_catalog.left(pg_catalog.regexp_replace(n.raw_text, '\s+', ' ', 'g'), 80),
               'occurred_at', n.occurred_at,
               'deleted_at', n.deleted_at,
               'file_count', case when pg_catalog.jsonb_typeof(n.attachments) = 'array' then pg_catalog.jsonb_array_length(n.attachments) else 0 end,
               'link_count', (select pg_catalog.count(*) from public.app_record_links l where l.note_id = n.id),
               'folder_id', n.metadata -> 'folder_id',
               'folder', n.metadata -> 'folder')
             order by n.deleted_at desc, n.id)
      from public.app_notes n
      where n.deleted_at is not null
        and private.app_is_workspace_owner(n.workspace_id)
    ), '[]'::jsonb);
  elsif p_kind = 'share_page' then
    -- 공유 페이지: 휴지통 행 전부. status는 휴지통에 있는 동안 'archived'로 닫혀 있고(공개 링크가 열리지 않음), 넣기 전 상태는 deleted_status에 있다.
    return coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'kind', 'share_page',
               'id', g.id,
               'workspace_id', g.workspace_id,
               'title', g.title,
               'prev_status', g.deleted_status,
               'deleted_at', g.deleted_at,
               'file_count', (select pg_catalog.count(*) from public.app_share_page_media m where m.page_id = g.id),
               'link_count', (select pg_catalog.count(*) from public.app_share_page_links l where l.page_id = g.id))
             order by g.deleted_at desc, g.id)
      from public.app_share_pages g
      where g.deleted_at is not null
        and private.app_is_workspace_owner(g.workspace_id)
    ), '[]'::jsonb);
  elsif p_kind = 'org_record' then
    -- 조직 기록·조직 메모·조직 타임라인(세 표 묶음, 20261208200000): 휴지통 행 전부. 줄마다 어느 표인지(table), 조직 이름, 조직이 휴지통이면 parent_in_trash.
    -- 본문은 앞부분만 미리보기로 준다(소유자 본인에게만). 주인 확인은 그 기록이 달린 조직의 작업공간으로 한다(세 표의 소유자 정책과 같은 기준).
    return coalesce((
      select pg_catalog.jsonb_agg(r.j order by r.deleted_at desc, r.id)
      from (
        select u.id, u.deleted_at, pg_catalog.jsonb_build_object(
                 'kind', 'org_record',
                 'id', u.id,
                 'workspace_id', o.workspace_id,
                 'table', 'update',
                 'organization_id', u.organization_id,
                 'organization_name', o.name,
                 'title', ''::text,
                 'preview', pg_catalog.left(pg_catalog.regexp_replace(coalesce(u.raw_text, ''), '\s+', ' ', 'g'), 80),
                 'occurred_at', u.occurred_at,
                 'deleted_at', u.deleted_at,
                 'parent_in_trash', o.deleted_at is not null) as j
          from public.app_suborganization_updates u
          join public.app_suborganizations o on o.id = u.organization_id
         where u.deleted_at is not null
           and private.app_is_workspace_owner(o.workspace_id)
        union all
        select s.id, s.deleted_at, pg_catalog.jsonb_build_object(
                 'kind', 'org_record',
                 'id', s.id,
                 'workspace_id', o.workspace_id,
                 'table', 'memo',
                 'organization_id', s.organization_id,
                 'organization_name', o.name,
                 'title', coalesce(s.title, ''),
                 'preview', pg_catalog.left(pg_catalog.regexp_replace(coalesce(s.body, ''), '\s+', ' ', 'g'), 80),
                 'occurred_at', null::timestamptz,
                 'deleted_at', s.deleted_at,
                 'parent_in_trash', o.deleted_at is not null)
          from public.app_suborganization_status_items s
          join public.app_suborganizations o on o.id = s.organization_id
         where s.deleted_at is not null
           and private.app_is_workspace_owner(o.workspace_id)
        union all
        select t.id, t.deleted_at, pg_catalog.jsonb_build_object(
                 'kind', 'org_record',
                 'id', t.id,
                 'workspace_id', o.workspace_id,
                 'table', 'timeline',
                 'organization_id', t.organization_id,
                 'organization_name', o.name,
                 'title', coalesce(t.title, ''),
                 'preview', pg_catalog.left(pg_catalog.regexp_replace(coalesce(t.summary, ''), '\s+', ' ', 'g'), 80),
                 'occurred_at', t.event_date,
                 'deleted_at', t.deleted_at,
                 'parent_in_trash', o.deleted_at is not null)
          from public.app_suborganization_timeline t
          join public.app_suborganizations o on o.id = t.organization_id
         where t.deleted_at is not null
           and private.app_is_workspace_owner(o.workspace_id)
      ) r
    ), '[]'::jsonb);
  elsif p_kind = 'project_record' then
    -- 사업 기록 줄·진행 기록·진행상황(세 표 묶음, 20261212003000): 휴지통 행 전부. 줄마다 어느 표인지(table = record·progress·workstream), 사업영역 이름, 사업영역이 휴지통이면 parent_in_trash.
    -- 본문은 앞부분만 미리보기로 준다(소유자 본인에게만). 주인 확인은 그 기록이 달린 사업영역(app_spaces)의 작업공간으로 한다.
    return coalesce((
      select pg_catalog.jsonb_agg(r.j order by r.deleted_at desc, r.id)
      from (
        select b.id, b.deleted_at, pg_catalog.jsonb_build_object(
                 'kind', 'project_record',
                 'id', b.id,
                 'workspace_id', s.workspace_id,
                 'table', 'record',
                 'project_id', b.space_id,
                 'project_name', s.name,
                 'title', ''::text,
                 'preview', pg_catalog.left(pg_catalog.regexp_replace(coalesce(b.body, ''), '\s+', ' ', 'g'), 80),
                 'occurred_at', b.day,
                 'deleted_at', b.deleted_at,
                 'parent_in_trash', s.deleted_at is not null) as j
          from public.app_business_records b
          join public.app_spaces s on s.id = b.space_id and s.workspace_id = b.workspace_id
         where b.deleted_at is not null
           and private.app_is_workspace_owner(s.workspace_id)
        union all
        select u.id, u.deleted_at, pg_catalog.jsonb_build_object(
                 'kind', 'project_record',
                 'id', u.id,
                 'workspace_id', s.workspace_id,
                 'table', 'progress',
                 'project_id', u.project_id,
                 'project_name', s.name,
                 'title', ''::text,
                 'preview', pg_catalog.left(pg_catalog.regexp_replace(coalesce(u.summary, ''), '\s+', ' ', 'g'), 80),
                 'occurred_at', u.effective_on,
                 'deleted_at', u.deleted_at,
                 'parent_in_trash', s.deleted_at is not null)
          from public.app_project_progress_updates u
          join public.app_spaces s on s.id = u.project_id
         where u.deleted_at is not null
           and private.app_is_workspace_owner(s.workspace_id)
        union all
        select w.id, w.deleted_at, pg_catalog.jsonb_build_object(
                 'kind', 'project_record',
                 'id', w.id,
                 'workspace_id', s.workspace_id,
                 'table', 'workstream',
                 'project_id', w.project_id,
                 'project_name', s.name,
                 'title', coalesce(w.title, ''),
                 'preview', ''::text,
                 'occurred_at', null::date,
                 'deleted_at', w.deleted_at,
                 'parent_in_trash', s.deleted_at is not null)
          from public.app_project_workstreams w
          join public.app_spaces s on s.id = w.project_id
         where w.deleted_at is not null
           and private.app_is_workspace_owner(s.workspace_id)
      ) r
    ), '[]'::jsonb);
  elsif p_kind = 'repeat_track' then
    -- 꾸준히 항목(app_repeat_tracks, 20261213030000): 이름·모양·지운 날 + 함께 숨은 '했음' 날 수(child_count, 영구 삭제 확인 글에 씀).
    return coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'kind', 'repeat_track',
               'id', t.id,
               'workspace_id', t.workspace_id,
               'name', t.name,
               'shape', t.shape,
               'deleted_at', t.deleted_at,
               'child_count', (select pg_catalog.count(*) from public.app_repeat_checks c where c.track_id = t.id))
             order by t.deleted_at desc, t.id)
      from public.app_repeat_tracks t
      where t.deleted_at is not null
        and private.app_is_workspace_owner(t.workspace_id)
    ), '[]'::jsonb);
  elsif p_kind = 'reading' then
    -- 저장한 글(app_reading_items, 20261213100000): 휴지통 행 전부. 제목·매체·주소만 준다(본문 사본은 주지 않음, 소유자 본인에게만).
    return coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'kind', 'reading',
               'id', r.id,
               'workspace_id', r.workspace_id,
               'title', coalesce(r.title, ''),
               'site', coalesce(r.site, ''),
               'url', r.url,
               'saved_at', r.saved_at,
               'deleted_at', r.deleted_at)
             order by r.deleted_at desc, r.id)
      from public.app_reading_items r
      where r.deleted_at is not null
        and private.app_is_workspace_owner(r.workspace_id)
    ), '[]'::jsonb);
  elsif p_kind = 'bargaining_case' then
    -- 교섭 건(app_bargaining_cases, 20261217160000): 교섭 기능이 켜진 작업공간의 주인만. 건 이름·연도·구분과 지운 시각만 준다(요구·결과 요약 글은 주지 않음).
    return coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'kind', 'bargaining_case',
               'id', b.id,
               'workspace_id', b.workspace_id,
               'title', b.title,
               'year', b.year,
               'case_kind', b.kind,
               'deleted_at', b.deleted_at)
             order by b.deleted_at desc, b.id)
      from public.app_bargaining_cases b
      where b.deleted_at is not null
        and private.app_is_workspace_owner(b.workspace_id)
        and private.app_workspace_has_feature(b.workspace_id, 'bargaining')
    ), '[]'::jsonb);
  elsif p_kind = 'document' then
    -- 자료실 자료(app_documents, 20261218100000): 휴지통 행 전부. 제목·파일 이름·파일이 있는지·지운 시각만 준다(본문 글자·설명·Drive 주소는 주지 않음, 소유자 본인에게만).
    return coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'kind', 'document',
               'id', d.id,
               'workspace_id', d.workspace_id,
               'title', coalesce(d.title, ''),
               'file_name', coalesce(d.file_name, ''),
               'has_file', d.file_id is not null,
               'deleted_at', d.deleted_at)
             order by d.deleted_at desc, d.id)
      from public.app_documents d
      where d.deleted_at is not null
        and private.app_is_workspace_owner(d.workspace_id)
    ), '[]'::jsonb);
  end if;
  raise exception using errcode = '22023', message = 'TRASH_KIND_UNKNOWN';
end
$$;
revoke all on function public.app_trash_list(text) from public, anon, service_role;
grant execute on function public.app_trash_list(text) to authenticated;

do $$
begin
  if not ((select count(*) from pg_proc where oid=to_regprocedure('public.app_trash_list(text)') and prosecdef and provolatile='s' and proconfig=array['search_path=""'] and md5(prosrc)='5149d7207397134b4d3e83a97abe8586')=1)
     or not (has_function_privilege('authenticated',to_regprocedure('public.app_trash_list(text)'),'execute') and not has_function_privilege('anon',to_regprocedure('public.app_trash_list(text)'),'execute') and not has_function_privilege('service_role',to_regprocedure('public.app_trash_list(text)'),'execute') and not exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where p.oid=to_regprocedure('public.app_trash_list(text)') and x.grantee=0)) then
    raise exception 'TRASH_NOTE_FOLDER_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270214000000', 'trash_note_folder', array['SEC note folder lock (issue 5595): app_trash_list replaced from 20261218100000 with the same signature, owner check and grants; note rows also return folder_id and folder from the note metadata.']);
commit;
