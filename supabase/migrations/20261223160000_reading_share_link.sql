begin;
-- 폰 공유로 저장한 글에 넣은 줄을 읽을 거리 기사에 잇기(요청 4992). 저장 칸을 하나로 줄여도 옛 '저장' 칸처럼 요약·시사점·번역으로 이어지게 한다.
-- 새 함수 하나: public.app_news_share_link(uuid, text, text, jsonb, uuid) — news-feed ?action=save_url에 reading(방금 넣은 줄 id)이 함께 왔을 때만 부른다.
--   기사 찾기·넣기·거절은 있는 app_news_user_save를 그대로 부른다(주소 거절 목록·주인 하나·텔레그램 스크랩 막기·표시 줄·보관 규칙이 한 곳).
--   그 함수는 줄을 주소 글자로 찾으므로, 공유한 주소와 기사 주소의 글자가 다르면(넘겨 간 주소·www 등) 새 줄을 만든다. 그 새 줄은 같은 거래 안에서 지우고
--   사람이 방금 넣은 그 줄에 연결만 채운다 — 한 번 공유 = 한 줄. 그 기사를 가리키는 줄이 전부터 있었으면 두 줄 다 그대로 두고 linked=false.
--   제목이 빈 줄이면 기사 제목(원문 제목, 없으면 같은 기사의 매체 RSS 제목 — Edge same-article)을, 사이트가 주소 이름뿐이면 매체 이름을 채운다.
-- 표·칸·정책·RLS·트리거·기존 함수·기존 행 변경 없음. SECURITY DEFINER·search_path 빈칸·service_role만 실행(PUBLIC·anon·authenticated 회수).
-- 짝: docs/20261223160000_reading_share_link.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223160000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261213100000' and name = 'reading_trash') <> 1
     or to_regprocedure('public.app_news_share_link(uuid,text,text,jsonb,uuid)') is not null
     or not exists (select 1 from pg_proc where oid = to_regprocedure('public.app_news_user_save(uuid,text,text,jsonb)')
         and prosecdef and proconfig = array['search_path=""'] and position('app_reading_keep_row' in prosrc) > 0) then
    raise exception 'READING_SHARE_LINK_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_news_share_link(p_workspace uuid, p_url text, p_url_key text, p_page jsonb, p_reading uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.app_reading_items%rowtype;
  v_out jsonb;
  v_article uuid;
  v_other uuid;
  v_new boolean;
  v_title text;
  v_site text;
begin
  if p_workspace is null or p_reading is null then
    raise exception using errcode = '22023', message = 'NEWSLINK_ARGS';
  end if;
  -- 그 작업공간의 살아 있는, 주소로 넣은 줄만.
  select r.* into v_row from public.app_reading_items r
   where r.id = p_reading and r.workspace_id = p_workspace and r.deleted_at is null and r.url is not null
   for update;
  if not found or v_row.outside_article_id is not null then
    raise exception using errcode = '22023', message = 'NEWSLINK_ROW';
  end if;
  -- 이미 이은 줄(답을 못 받아 다시 보낸 것): 그대로 알린다.
  if v_row.news_article_id is not null then
    return pg_catalog.jsonb_build_object('ok', true, 'found', true, 'created', false, 'article_id', v_row.news_article_id, 'linked', true);
  end if;

  v_out := public.app_news_user_save(p_workspace, p_url, p_url_key, p_page);
  if (v_out ->> 'found') is distinct from 'true' then
    return v_out;
  end if;
  v_article := (v_out ->> 'article_id')::uuid;
  v_other := (v_out ->> 'reading_id')::uuid;
  if v_other is distinct from p_reading then
    -- 방금 이 거래가 만든 줄인가(넣은 시각 = 거래 시각, 다른 거래의 줄은 xmin이 다르다).
    select r.xmin = pg_catalog.pg_current_xact_id()::xid and r.saved_at = pg_catalog.now() and r.news_article_id = v_article into v_new
      from public.app_reading_items r where r.id = v_other and r.workspace_id = p_workspace;
    if v_new is not true then
      return v_out || pg_catalog.jsonb_build_object('linked', false);
    end if;
    delete from public.app_reading_items r where r.id = v_other and r.workspace_id = p_workspace;
  end if;

  select nullif(pg_catalog.btrim(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(nullif(a.title_ko, ''), a.title, ''), '[[:cntrl:]]', ' ', 'g')), 500)), ''),
         nullif(pg_catalog.btrim(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(a.publisher, ''), '[[:cntrl:]]', ' ', 'g')), 120)), '')
    into v_title, v_site from public.app_news_articles a where a.id = v_article;
  update public.app_reading_items r
     set news_article_id = v_article,
         title = coalesce(r.title, v_title),
         site = case when v_site is not null and (r.site is null
                  or r.site = pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.substring(r.url, '^https?://([^/?#]+)')), '^www\.', '')) then v_site else r.site end,
         updated_at = pg_catalog.now()
   where r.id = p_reading and r.workspace_id = p_workspace;
  return v_out || pg_catalog.jsonb_build_object('reading_id', p_reading, 'linked', true);
end
$$;
revoke all on function public.app_news_share_link(uuid, text, text, jsonb, uuid) from public;
revoke all on function public.app_news_share_link(uuid, text, text, jsonb, uuid) from anon;
revoke all on function public.app_news_share_link(uuid, text, text, jsonb, uuid) from authenticated;
revoke all on function public.app_news_share_link(uuid, text, text, jsonb, uuid) from service_role;
grant execute on function public.app_news_share_link(uuid, text, text, jsonb, uuid) to service_role;

-- 마지막 확인: 어긋나면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('public.app_news_share_link(uuid,text,text,jsonb,uuid)') and prosecdef and proconfig = array['search_path=""']
        and has_function_privilege('service_role', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('authenticated', oid, 'execute') and coalesce(proacl::text, '') !~ '(^|[{,])=') <> 1 then
    raise exception 'READING_SHARE_LINK_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261223160000', 'reading_share_link', array['Phone share link (request 4992): new public.app_news_share_link(uuid,text,text,jsonb,uuid) SECURITY DEFINER, empty search_path, service_role only; reuses app_news_user_save and links the row just saved to its article. No table, policy, grant or row change.']);
commit;
