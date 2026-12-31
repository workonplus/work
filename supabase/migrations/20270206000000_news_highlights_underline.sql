begin;
-- 진짜 밑줄(요청 5559번): 형광펜 줄에 모양 칸 하나를 더한다. 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 무엇:
--  ① public.app_news_highlights.mark_style (text, 비움 가능). 비움 = 칠하기(지금까지의 모든 줄 그대로), 'underline' = 글자 아래 선. 'underline'은 형광 줄(mark_kind 'highlight')에만 쓸 수 있다(검사 하나).
--     authenticated는 이 칸만 넣고 고칠 수 있다(칸 권한 둘). 기존 주인 정책 news_highlights_owner_all이 그대로 막는다.
--  ② public.app_note_share_marks(uuid): 켜 둔 형광펜을 돌려줄 때 밑줄 줄에만 'style' 열쇠를 더한다(칠하기 줄의 답은 지금과 같다). 서명·조건·실행권(service_role만)은 그대로.
-- 왜 mark_kind 검사를 넓히지 않고 새 칸인가:
--  · 칠하기 ↔ 밑줄을 바꿀 때 줄 번호가 그대로여야 연결·'다시 안 보기'·날짜가 끊기지 않는다. 그러려면 모양 칸 고치기 권한이 필요한데, 이미 있는 칸 mark_kind의 권한을 넓히는 것은
--    승인형 DB workflow가 거절한다(grant-existing). 이번 파일이 만든 칸에만 주는 권한은 받는다.
--  · 지우고 다시 넣기는 두 요청 사이에 끊기면 줄이 사라지거나 둘이 되고, 줄 번호·만든 날짜가 바뀌어 고르지 않았다.
--  · 옛 화면·되돌린 화면은 이 칸을 모르므로 밑줄을 형광펜으로 보일 뿐 깨지지 않는다. 기존 검사 app_news_highlights_mark_check는 글자 그대로 둔다.
-- 안 하는 것: 기존 행·정책·RLS·기존 칸 권한·트리거 변경, anon·PUBLIC·service_role 표 권한, rtw_*.
-- 짝: docs/20270206000000_news_highlights_underline.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270206000000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261208170000' and name = 'news_highlights_eight_colors') <> 1
     or (select count(*) from supabase_migrations.schema_migrations where version = '20270204000000' and name = 'note_share_marks') <> 1
     or to_regclass('public.app_news_highlights') is null
     or exists (select 1 from pg_attribute where attrelid = to_regclass('public.app_news_highlights') and attname = 'mark_style' and not attisdropped)
     or exists (select 1 from pg_constraint where connamespace = 'public'::regnamespace and conname = 'app_news_highlights_style_check')
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_news_highlights') and conname = 'app_news_highlights_mark_check' and contype = 'c' and convalidated) <> 1
     or (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_news_highlights') and not tgisinternal) <> 0
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights')) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights') and polname = 'news_highlights_owner_all'
           and polcmd = '*' and polroles = array['authenticated'::regrole]::oid[]) <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_news_highlights'))
     or has_any_column_privilege('anon', 'public.app_news_highlights', 'select,insert,update,references')
     or has_any_column_privilege('service_role', 'public.app_news_highlights', 'select,insert,update,references')
     or has_column_privilege('authenticated', 'public.app_news_highlights', 'mark_kind', 'update')
     or has_column_privilege('authenticated', 'public.app_news_highlights', 'quote', 'update')
     or has_column_privilege('authenticated', 'public.app_news_highlights', 'source_id', 'update')
     or has_column_privilege('authenticated', 'public.app_news_highlights', 'workspace_id', 'update')
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.app_note_share_marks(uuid)')) is distinct from '4f885ba1173108cda3d430779ac6eaf9' then
    raise exception 'NEWS_HIGHLIGHTS_UNDERLINE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_news_highlights add column mark_style text;
alter table public.app_news_highlights add constraint app_news_highlights_style_check check (
  mark_style is null or (mark_style = 'underline' and mark_kind is not null and mark_kind = 'highlight'));
-- (mark_kind is not null을 따로 둔다: 비운 값과의 비교는 '모름'이 되어 check를 통과하므로)
grant insert (mark_style), update (mark_style) on table public.app_news_highlights to authenticated;

create or replace function public.app_note_share_marks(p_page uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'highlights', case when sp.share_highlights then (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'quote', h.quote, 'prefix', h.quote_prefix, 'suffix', h.quote_suffix, 'color', coalesce(h.mark_color, 'yellow'), 'style', h.mark_style)
               order by h.created_at desc, h.id desc), '[]'::jsonb)
        from (select x.id, x.quote, x.quote_prefix, x.quote_suffix, x.mark_color, x.mark_style, x.created_at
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

-- 사후 확인: 새 칸은 비움 가능·기본값 없음·주인 넣기·고치기만, 정책·RLS·다른 권한은 그대로, 함수는 같은 서명·service_role만. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_attribute where attrelid = 'public.app_news_highlights'::regclass and attname = 'mark_style' and atttypid = 'text'::regtype and not attnotnull and not atthasdef) <> 1
     or not has_column_privilege('authenticated', 'public.app_news_highlights', 'mark_style', 'insert')
     or not has_column_privilege('authenticated', 'public.app_news_highlights', 'mark_style', 'update')
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights')) <> 1
     or (select count(*) from pg_policy where polrelid = to_regclass('public.app_news_highlights') and polname = 'news_highlights_owner_all'
           and polcmd = '*' and polroles = array['authenticated'::regrole]::oid[]) <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_news_highlights'))
     or has_any_column_privilege('anon', 'public.app_news_highlights', 'select,insert,update,references')
     or has_any_column_privilege('service_role', 'public.app_news_highlights', 'select,insert,update,references')
     or has_column_privilege('authenticated', 'public.app_news_highlights', 'mark_kind', 'update')
     or has_column_privilege('authenticated', 'public.app_news_highlights', 'quote', 'update')
     or has_column_privilege('authenticated', 'public.app_news_highlights', 'source_id', 'update')
     or has_column_privilege('authenticated', 'public.app_news_highlights', 'workspace_id', 'update')
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_note_share_marks(uuid)')
           and prosecdef and provolatile = 's' and proconfig = array['search_path=""'] and md5(prosrc) = 'cc2121b855bc7ebcf9f3fd65c05aeb4b') <> 1
     or has_function_privilege('anon', 'public.app_note_share_marks(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.app_note_share_marks(uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.app_note_share_marks(uuid)', 'execute') then
    raise exception 'NEWS_HIGHLIGHTS_UNDERLINE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270206000000', 'news_highlights_underline', array['app_news_highlights gains nullable mark_style (underline, highlight rows only) with insert and update column grants for authenticated; app_note_share_marks(uuid) returns style for underline rows, same signature and service_role execute only; no policy, existing grant or row changes']);
commit;
