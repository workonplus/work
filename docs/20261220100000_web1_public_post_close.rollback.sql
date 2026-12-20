begin;
-- 20261220100000_web1_public_post_close의 짝 되돌리기(SQL Editor 새 쿼리 창, 폰 경로 C — 승인형 workflow는 anon 실행권 부여를 받지 않는다). 거둔 실행권을 앞 상태로 돌린다.
-- 이 파일은 로그인 없는 읽기를 다시 여는 것이므로 사용자가 공개 글을 다시 열기로 정했을 때만 실행한다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261220100000' and name = 'web1_public_post_close') <> 1
     or (select count(*) from pg_proc where oid = to_regprocedure('public.app_public_post(text)') and md5(pg_get_functiondef(oid)) = '5b5577eba2fb6d44f336b912b0a26abe') <> 1 then
    raise exception 'WEB1_PUBLIC_POST_CLOSE_ROLLBACK_BLOCKED: migration record or function differs';
  end if;
end
$$;

grant execute on function public.app_public_post(text) to anon, authenticated;
delete from supabase_migrations.schema_migrations where version = '20261220100000' and name = 'web1_public_post_close';
commit;
