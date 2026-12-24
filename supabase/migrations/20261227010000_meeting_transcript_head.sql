begin;
-- 사업 보고 목록이 회의록 전문을 받지 않게 하는 읽기 칸(요청 #4954, 나가는 데이터 줄이기 09, 설계 docs/design/egress/09-body-with-list.md 가-3).
-- 지금: 시각을 직접 고르지 않은 사업 보고는 결과 글의 앞 40줄에서 시각을 읽는데(app/meeting-when.js), 그러려고 목록이 그 줄들의 전문(transcript_text)을 통째로 받는다.
--
-- 무엇: 함수 하나만 더한다. public.app_meetings_transcript_head(사업 보고 줄) = 전문의 앞 6,000자(전문이 없으면 null).
--   PostgREST에서 계산 칸으로 고른다(select=id,h:app_meetings_transcript_head). 앱 짝은 app/report-list-read.js(앞부분이 모자란 줄만 전문을 받는다).
-- 권한: SECURITY INVOKER·STABLE·search_path 빈칸. PUBLIC·anon·service_role 실행권 회수 뒤 authenticated에만 부여.
--   부른 사람의 RLS와 표 권한이 그대로 걸린다(남의 줄·휴지통 줄은 읽히지 않는다). 전문을 읽을 수 있는 사람만 앞부분을 읽는다.
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·표 권한·행 변경.
-- 짝: docs/20261227010000_meeting_transcript_head.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227010000')
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_meetings_transcript_head')
     or (select count(*) from pg_class c where c.oid = to_regclass('public.app_meetings') and c.relkind = 'r' and c.relrowsecurity
          and has_table_privilege('authenticated', c.oid, 'select')) <> 1
     or (select count(*) from pg_attribute a where a.attrelid = to_regclass('public.app_meetings') and a.attname = 'transcript_text'
          and a.atttypid = 'text'::regtype and not a.attisdropped) <> 1
     or exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.app_meetings') and a.attname = 'app_meetings_transcript_head') then
    raise exception 'MEETING_TRANSCRIPT_HEAD_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function public.app_meetings_transcript_head(t public.app_meetings) returns text
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.left(t.transcript_text, 6000) $$;

revoke all on function public.app_meetings_transcript_head(public.app_meetings) from public, anon, authenticated, service_role;
grant execute on function public.app_meetings_transcript_head(public.app_meetings) to authenticated;

-- 사후 확인: INVOKER·STABLE·search_path 빈칸·authenticated만 실행. 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_meetings_transcript_head'
        and not prosecdef and provolatile = 's' and proconfig = array['search_path=""']
        and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute')
        and coalesce(proacl::text, '=X') !~ '(^|[{,])(anon|service_role)?=') <> 1
     or (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_meetings_transcript_head') <> 1 then
    raise exception 'MEETING_TRANSCRIPT_HEAD_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227010000', 'meeting_transcript_head', array['Meeting list reads the head of the result text instead of the whole text (request 4954): one computed-column function public.app_meetings_transcript_head(app_meetings row) = first 6000 characters of transcript_text. STABLE, SECURITY INVOKER, empty search_path, execute for authenticated only. No table, column, index, table grant, policy, RLS, trigger or row change.']);
commit;
