begin;
-- 노트 링크 공유에 형광펜·댓글을 함께 보일지 고르는 칸 둘과, 받는 화면용 읽기 함수 하나(요청 5543번, 설계 docs/design/note-publish.md 6절).
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 무엇:
--  ① 짝 표 public.app_note_share_pages에 칸 둘: share_highlights · share_comments (boolean not null default false).
--     이미 있는 짝(이미 보낸 링크)은 모두 false가 된다 — 주인이 켜기 전에는 지금과 똑같이 글만 보인다.
--     authenticated는 이 두 칸만 고칠 수 있다(기존 주인 정책 note_share_pages_owner_all이 그대로 막는다: 내 작업공간의 내 노트·내 페이지 짝만).
--     짝을 다른 노트·페이지로 옮기는 고치기 권한은 여전히 없다. 읽기는 기존 표 읽기 권한 그대로(주인만).
--  ② public.app_note_share_marks(p_page uuid) → jsonb: 공개 읽기 Edge(share-page-read, service_role)만 부른다.
--     그 페이지의 짝이 있고, 짝의 노트가 같은 작업공간의 살아 있는 노트(kind note·휴지통 아님·보관 아님)이고, 페이지가 같은 작업공간의 게시 중 페이지일 때만,
--     **켜 둔 쪽만** 돌려준다: 형광펜 = 고른 글·앞뒤 글·색(그 노트 본문에 칠한 것, 새 것 먼저 500개까지), 댓글 = 글·고른 글(그 노트에 단 것, 쓴 차례 500개까지).
--     둘 다 꺼져 있거나 조건이 하나라도 다르면 null(행 없음). 꺼진 쪽은 열쇠 자체가 없다(개수·있음도 알 수 없다).
--     행 번호·작업공간·사용자·시각·댓글 종류·제목 사본·연결·다른 글의 표시는 돌려주지 않는다.
--     SECURITY DEFINER·빈 search_path·STABLE(쓰기 없음). 실행은 service_role만 — anon·PUBLIC·authenticated 실행권 없음.
-- 안 하는 것: 형광펜 표(app_news_highlights)·댓글 표(app_memos)·노트 표의 권한·정책·RLS·행 변경(service_role에 그 표들 읽기 권한을 주지 않는다),
--   기존 정책 변경, anon·PUBLIC 권한, rtw_*.
-- 짝: docs/20270204000000_note_share_marks.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270204000000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261124230000' and name = 'note_share_pages') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261125030000' and name = 'memos') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261209230000' and name = 'news_highlights_part') <> 1
     or to_regclass('public.app_note_share_pages') is null
     or exists (select 1 from pg_attribute where attrelid = to_regclass('public.app_note_share_pages') and not attisdropped
                  and attname in ('share_highlights', 'share_comments'))
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_note_share_pages') and not attisdropped
           and attname in ('workspace_id', 'page_id', 'note_id')) <> 3
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_note_share_pages'))
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_note_share_pages')) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_note_share_pages')
           and polname = 'note_share_pages_owner_all' and polroles = array['authenticated'::regrole]::oid[]) <> 1
     or has_any_column_privilege('authenticated', 'public.app_note_share_pages', 'update')
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_news_highlights') and not attisdropped
           and attname in ('id', 'workspace_id', 'source_type', 'source_id', 'source_part', 'quote', 'quote_prefix', 'quote_suffix', 'mark_color', 'created_at')) <> 10
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_memos') and not attisdropped
           and attname in ('id', 'workspace_id', 'target_type', 'target_id', 'body', 'quote', 'created_at')) <> 7
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_notes') and not attisdropped
           and attname in ('id', 'workspace_id', 'kind', 'deleted_at', 'archived_at')) <> 5
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_share_pages') and not attisdropped
           and attname in ('id', 'workspace_id', 'status', 'deleted_at')) <> 4
     or has_any_column_privilege('service_role', 'public.app_news_highlights', 'select')
     or has_any_column_privilege('service_role', 'public.app_memos', 'select')
     or to_regprocedure('public.app_note_share_marks(uuid)') is not null then
    raise exception 'NOTE_SHARE_MARKS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_note_share_pages add column share_highlights boolean not null default false;
alter table public.app_note_share_pages add column share_comments boolean not null default false;
grant update (share_highlights, share_comments) on table public.app_note_share_pages to authenticated;

create function public.app_note_share_marks(p_page uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'highlights', case when sp.share_highlights then (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'quote', h.quote, 'prefix', h.quote_prefix, 'suffix', h.quote_suffix, 'color', coalesce(h.mark_color, 'yellow'))
               order by h.created_at desc, h.id desc), '[]'::jsonb)
        from (select x.id, x.quote, x.quote_prefix, x.quote_suffix, x.mark_color, x.created_at
                from public.app_news_highlights x
               where x.workspace_id = sp.workspace_id and x.source_type = 'note' and x.source_id = sp.note_id and x.source_part is null
               order by x.created_at desc, x.id desc
               limit 500) h) end,
    'comments', case when sp.share_comments then (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('body', m.body, 'quote', m.quote)
               order by m.created_at, m.id), '[]'::jsonb)
        from (select y.id, y.body, y.quote, y.created_at
                from public.app_memos y
               where y.workspace_id = sp.workspace_id and y.target_type = 'note' and y.target_id = sp.note_id
               order by y.created_at, y.id
               limit 500) m) end))
    from public.app_note_share_pages sp
    join public.app_notes n
      on n.id = sp.note_id and n.workspace_id = sp.workspace_id and n.kind = 'note' and n.deleted_at is null and n.archived_at is null
    join public.app_share_pages p
      on p.id = sp.page_id and p.workspace_id = sp.workspace_id and p.status = 'published' and p.deleted_at is null
   where sp.page_id = p_page and (sp.share_highlights or sp.share_comments)
$$;
revoke all on function public.app_note_share_marks(uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_note_share_marks(uuid) to service_role;

-- 사후 확인: 새 칸은 둘 다 false 기본·not null, 짝 표에 anon·PUBLIC 권한 없음, authenticated 고치기는 새 두 칸뿐, 정책은 그대로 하나,
-- service_role은 새 칸·형광펜 표·댓글 표를 직접 읽지 못한다. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
       where a.attrelid = 'public.app_note_share_pages'::regclass and a.attname in ('share_highlights', 'share_comments')
         and a.atttypid = 'boolean'::regtype and a.attnotnull and pg_get_expr(d.adbin, d.adrelid) = 'false') <> 2
     or exists (select 1 from pg_class where oid = 'public.app_note_share_pages'::regclass and relacl::text ~ '(^|[{,])(anon)?=')
     or exists (select 1 from pg_attribute where attrelid = 'public.app_note_share_pages'::regclass and attacl::text ~ '(^|[{,])(anon)?=')
     or (select count(*) from pg_attribute where attrelid = 'public.app_note_share_pages'::regclass and attnum > 0 and not attisdropped
           and has_column_privilege('authenticated', attrelid, attnum, 'update')) <> 2
     or has_column_privilege('service_role', 'public.app_note_share_pages', 'share_highlights', 'select')
     or has_column_privilege('service_role', 'public.app_note_share_pages', 'share_comments', 'select')
     or has_any_column_privilege('service_role', 'public.app_news_highlights', 'select')
     or has_any_column_privilege('service_role', 'public.app_memos', 'select')
     or (select count(*) from pg_policy where polrelid = 'public.app_note_share_pages'::regclass) <> 1
     or not (select relrowsecurity from pg_class where oid = 'public.app_note_share_pages'::regclass)
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_note_share_marks(uuid)')
           and prosecdef and provolatile = 's' and proconfig = array['search_path=""']) <> 1
     or has_function_privilege('anon', 'public.app_note_share_marks(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.app_note_share_marks(uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.app_note_share_marks(uuid)', 'execute') then
    raise exception 'NOTE_SHARE_MARKS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270204000000', 'note_share_marks', array['Note link share marks: app_note_share_pages gains share_highlights and share_comments (boolean, default false, authenticated update on these two columns only); new read-only SECURITY DEFINER function public.app_note_share_marks(uuid) returns the turned-on highlights and comments of one published note pair, empty search_path, service_role execute only; no other table grant, policy or row changed']);
commit;
