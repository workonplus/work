begin;
-- 20270206000000_news_highlights_underline의 짝 되돌리기(SQL Editor 새 쿼리 창, 폰 경로 C). 공유 함수를 20270204000000 원문으로 되돌리고, 모양 칸(그 검사·칸 권한 포함)과 이번 기록 1행을 지운다.
-- 밑줄 줄이 하나라도 있으면 멈춘다: 칸을 지우면 그 줄이 모두 형광펜으로 바뀌어 어느 줄이 밑줄이었는지 되살릴 수 없다. 먼저 화면을 이전 판으로 되돌리면(그때는 밑줄이 형광펜으로 보인다) 이 되돌리기는 급하지 않다.
-- 화면·Edge를 먼저 되돌리지 않아도 깨지지 않는다: 칸이 없으면 새 화면은 밑줄만 '아직 쓸 수 없어요'로 안내하고, Edge는 모양이 없으면 칠하기로 본다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.app_news_highlights in access exclusive mode;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270206000000' and name = 'news_highlights_underline') <> 1 then
    raise exception 'NEWS_HIGHLIGHTS_UNDERLINE_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from public.app_news_highlights where mark_style is not null) then
    raise exception 'NEWS_HIGHLIGHTS_UNDERLINE_ROLLBACK_BLOCKED: underline rows exist; keep the column';
  end if;
end
$$;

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

alter table public.app_news_highlights drop column mark_style;
delete from supabase_migrations.schema_migrations where version = '20270206000000' and name = 'news_highlights_underline';
commit;
