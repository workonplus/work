begin;
-- 옛 공개 홈페이지(Web1, 2026-11-10 삭제)가 로그인 없이 글을 읽던 함수 public.app_public_post(text)의 실행권을 거둔다(2026-12-20 사용자 결정).
--   - anon·authenticated·PUBLIC이 더는 부를 수 없다. service_role·소유자 실행권, 함수 원문, 글 자료는 그대로.
--   - 쓰는 곳 없음: 앱·공유 페이지·Edge Function·다른 DB 함수에서 부르지 않음.
-- 안 하는 것: 함수 삭제, 표·칸·정책·RLS·자료 변경, 권한 넓히기, rtw_* 객체.
-- 짝: docs/20261220100000_web1_public_post_close.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220100000')
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_public_post(text)') and md5(pg_get_functiondef(oid)) = '5b5577eba2fb6d44f336b912b0a26abe') <> 1
     or not has_function_privilege('anon', to_regprocedure('public.app_public_post(text)'), 'execute') then
    raise exception 'WEB1_PUBLIC_POST_CLOSE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

revoke execute on function public.app_public_post(text) from public, anon, authenticated;

do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('public.app_public_post(text)') and md5(pg_get_functiondef(oid)) = '5b5577eba2fb6d44f336b912b0a26abe') <> 1
     or has_function_privilege('anon', to_regprocedure('public.app_public_post(text)'), 'execute')
     or has_function_privilege('authenticated', to_regprocedure('public.app_public_post(text)'), 'execute') then
    raise exception 'WEB1_PUBLIC_POST_CLOSE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261220100000', 'web1_public_post_close', array['execute on public.app_public_post(text) revoked from public, anon and authenticated; function body and rows unchanged']);
commit;
