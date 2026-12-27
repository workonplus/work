begin;
-- 하루 기록 해시태그 DB(2026-12-25 사용자 결정, 규칙·화면은 app/diary-tags.mjs).
-- 무엇: 읽기 함수 둘. 하루 기록 글을 통째로 내려받지 않고 태그를 찾고 태그가 든 날 목록을 그리기 위한 것이다.
--   1) public.app_diary_tag_words(작업공간): 글에 '#'이 든 하루 기록마다 [날짜, '#'이 든 낱말들](공백으로 나눈 낱말만, 낱말 하나 200자까지).
--      무엇이 태그인지는 여기서 정하지 않는다 — 규칙은 화면의 순수 함수 한 곳(diary-tags.mjs)이고, 그 규칙은 공백으로 나눈 낱말 안에서만 판단하므로 결과가 글 전체로 볼 때와 같다.
--   2) public.app_diary_short_rows(작업공간, 날짜들): 그 날들의 목록 줄 — 글은 앞 두 줄만(줄마다 120자까지), 첨부 목록, 고정·별표·글 안 사진 표시.
-- 권한: 둘 다 SECURITY INVOKER·search_path 빈칸·STABLE·authenticated만 실행(PUBLIC·anon·service_role 없음). 표 RLS(주인만)를 그대로 지난다.
--   운영자 작업공간 기능(full_app)이 없으면 서버가 거절한다(AGENTS.md 5절). 휴지통(deleted_at) 기록은 뺀다.
--   표·칸·정책·RLS·트리거·표 권한·색인·자료 변경 없음. 찾는 범위는 한 작업공간의 하루 기록뿐이라 있는 색인(app_notes_kind_occurred_idx, app_notes_journal_day_unique)을 쓴다.
-- 되돌리기: docs/20261229140000_diary_tags.rollback.sql(SQL Editor 전용 — 함수 둘과 기록 1행만 지운다).
-- 짝: docs/20261229140000_diary_tags.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229140000')
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname in ('app_diary_tag_words', 'app_diary_short_rows'))
     or not has_function_privilege('authenticated', to_regprocedure('private.app_workspace_has_feature(uuid,text)'), 'execute')
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_notes') and not attisdropped
          and attname in ('id', 'workspace_id', 'kind', 'journal_day', 'raw_text', 'attachments', 'metadata', 'updated_at', 'deleted_at')) <> 9
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_notes'))
     or has_table_privilege('anon', 'public.app_notes', 'select,insert,update,delete') then
    raise exception 'DIARY_TAGS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_diary_tag_words(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not coalesce(private.app_workspace_has_feature(p_workspace_id, 'full_app'), false) then
    raise exception using errcode = '42501', message = 'DIARY_TAGS_NOT_ALLOWED';
  end if;
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(n.journal_day, w.words) order by n.journal_day desc), '[]'::jsonb)
      from public.app_notes n
      cross join lateral (
        select pg_catalog.jsonb_agg(distinct x.word) as words
          from (select pg_catalog.left(s.word, 200) as word from pg_catalog.regexp_split_to_table(n.raw_text, '\s+') as s(word)) x
         where x.word ~ '#[^\s#]'
      ) w
     where n.workspace_id = p_workspace_id and n.kind = 'diary' and n.deleted_at is null and n.journal_day is not null
       and pg_catalog.strpos(n.raw_text, '#') > 0 and w.words is not null
  );
end
$$;

create function public.app_diary_short_rows(p_workspace_id uuid, p_days date[])
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_days is null or pg_catalog.cardinality(p_days) > 5000 then
    raise exception using errcode = '22023', message = 'DIARY_TAGS_BAD_INPUT';
  end if;
  if not coalesce(private.app_workspace_has_feature(p_workspace_id, 'full_app'), false) then
    raise exception using errcode = '42501', message = 'DIARY_TAGS_NOT_ALLOWED';
  end if;
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', n.id, 'journal_day', n.journal_day, 'updated_at', n.updated_at, 'attachments', n.attachments,
             'metadata', pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('pinned_at', n.metadata -> 'pinned_at', 'starred_at', n.metadata -> 'starred_at', 'body_photos', n.metadata -> 'body_photos')),
             'raw_text', coalesce(h.head, '')) order by n.journal_day desc), '[]'::jsonb)
      from public.app_notes n
      cross join lateral (
        select pg_catalog.string_agg(l.line, E'\n' order by l.no) as head
          from (select pg_catalog.left(pg_catalog.btrim(x.line, E' \t\r'), 120) as line, x.no
                  from pg_catalog.regexp_split_to_table(n.raw_text, E'\n') with ordinality as x(line, no)
                 where x.line ~ '\S' order by x.no limit 2) l
      ) h
     where n.workspace_id = p_workspace_id and n.kind = 'diary' and n.deleted_at is null and n.journal_day = any (p_days)
  );
end
$$;

revoke all on function public.app_diary_tag_words(uuid) from public, anon, authenticated, service_role;
revoke all on function public.app_diary_short_rows(uuid, date[]) from public, anon, authenticated, service_role;
grant execute on function public.app_diary_tag_words(uuid) to authenticated;
grant execute on function public.app_diary_short_rows(uuid, date[]) to authenticated;

-- 사후 확인: 두 함수가 INVOKER·STABLE·search_path 빈칸·authenticated만 실행. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid in (to_regprocedure('public.app_diary_tag_words(uuid)'), to_regprocedure('public.app_diary_short_rows(uuid,date[])'))
           and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
           and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
           and not has_function_privilege('service_role', oid, 'execute')
           and coalesce(proacl::text, '') !~ '(^|[{,])(anon|service_role)?=') <> 2 then
    raise exception 'DIARY_TAGS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229140000', 'diary_tags', array['Diary tags: two read functions public.app_diary_tag_words(uuid) (per diary day, only the words that hold a # sign) and public.app_diary_short_rows(uuid,date[]) (list rows with the first two lines only). SECURITY INVOKER, stable, empty search_path, execute for authenticated only, full_app feature needed, trashed rows left out. No table, column, index, grant on tables, policy, RLS, trigger or row change.']);
commit;
