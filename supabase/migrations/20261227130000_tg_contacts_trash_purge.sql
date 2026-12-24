begin;
-- TGSEND2-주소록휴지통(요청 #4636 남은 일, 설계 docs/design/tg-send-2.md 3.3절 'deleted_at — 지우기는 휴지통(30일)'): 텔레그램 주소록 휴지통에 들어간 지
-- 30일이 지난 줄을 하루 한 번 저절로 영구 삭제한다. 지금까지는 화면 휴지통에 넣기·복구만 있고 비우는 길이 없어 계속 쌓였다.
-- 하는 것: ① 함수 private.app_tg_contacts_trash_purge() 1개(SECURITY INVOKER, search_path '', 어떤 API 역할에도 실행권 없음 — 예약만 부른다).
--            public.app_tg_contacts에서 deleted_at < now() - 30일인 줄만, 한 번에 500줄까지(나머지는 다음 날) 지우고 지운 수만 돌려준다(이름·아이디 없음).
--            휴지통에 없는 줄(deleted_at is null)·30일이 안 된 줄은 건드리지 않는다. 이 표를 가리키는 외래키는 없다(보낸 기록의 contact_id는 값만 — 보낸 기록은 그대로 남는다).
--          ② 예약 1개 'web2_tg_contacts_purge'(UTC '37 19 * * *' = 서울 04:37, 다른 예약 13·27분과 겹치지 않음) = select private.app_tg_contacts_trash_purge()
--          ③ schema_migrations 기록 1행.
-- 안 하는 것: 표·칸·정책·RLS·표 권한·기존 함수·트리거·다른 예약 변경, anon·PUBLIC 권한, 확장 켜기·끄기, rtw 객체, cron.timezone 변경, 보낸 기록·초안·세션 지우기.
-- 백업: 이 파일은 줄을 지우지 않는다(함수·예약만 더함). 적용 전 확인에서 '이미 30일이 지난 휴지통 줄'이 하나라도 있으면 멈춘다 — 그러니 첫 정리는 빈손이다.
--       (주소록 휴지통은 2026-12-18에 생겼다. 2027-01-17 뒤에 적용하면 이 확인에 걸릴 수 있다 — 그때는 그 줄을 사람이 복구하거나 그대로 지울지 정한 뒤 다시 적용.)
-- 적용: 승인형 DB workflow(apply·dry-run)가 받는다(함수 1개 + cron 예약 1개). 되돌리기(rollback)는 SQL Editor(폰 경로 C) — 승인형 rollback 모드는 cron 문을 받지 않는다.
-- 짝: docs/20261227130000_tg_contacts_trash_purge.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227130000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261217140000' and name = 'tg_send_2_db') <> 1
     or to_regnamespace('private') is null
     or to_regprocedure('private.app_tg_contacts_trash_purge()') is not null
     or to_regprocedure('cron.schedule(text,text,text)') is null
     or to_regclass('cron.job') is null
     or coalesce(current_setting('cron.timezone', true), '') not in ('GMT', 'UTC', 'Etc/UTC')
     or exists (select 1 from cron.job where jobname = 'web2_tg_contacts_purge')
     or to_regclass('public.app_tg_contacts') is null
     or (select count(*) from pg_attribute where attrelid = to_regclass('public.app_tg_contacts') and attname in ('deleted_at', 'updated_at')
           and atttypid = 'timestamptz'::regtype and not attisdropped) <> 2
     -- 이 표를 가리키는 외래키가 생겼으면(지우기가 딸린 줄을 건드리게 되면) 멈춘다.
     or exists (select 1 from pg_constraint where contype = 'f' and confrelid = to_regclass('public.app_tg_contacts')) then
    raise exception 'TG_CONTACTS_PURGE_PREREQUISITE_CHANGED: already applied, function or job exists, pg_cron or the contacts table differs; stop';
  end if;
  if exists (select 1 from public.app_tg_contacts where deleted_at < now() - interval '30 days') then
    raise exception 'TG_CONTACTS_PURGE_OLD_ROWS_PRESENT: trashed rows already past 30 days; decide on them first; stop';
  end if;
end
$$;

create function private.app_tg_contacts_trash_purge()
returns integer
language plpgsql
security invoker
set search_path = ''
as $purge$
declare
  v_n integer;
begin
  delete from public.app_tg_contacts c
   where c.id in (select x.id from public.app_tg_contacts x
                   where x.deleted_at is not null and x.deleted_at < pg_catalog.now() - interval '30 days'
                     -- deleted_at은 화면(기기 시각)이 넣는다. 기기 날짜가 틀려도 서버 시각(updated_at, 바뀔 때마다 트리거가 올림)으로 30일이 지나야 지운다.
                     and x.updated_at < pg_catalog.now() - interval '30 days'
                   order by x.deleted_at, x.id limit 500 for update skip locked);
  get diagnostics v_n = row_count;
  return v_n;
end
$purge$;
revoke all on function private.app_tg_contacts_trash_purge() from public, anon, authenticated, service_role;

select cron.schedule('web2_tg_contacts_purge', '37 19 * * *', $cmd$select private.app_tg_contacts_trash_purge()$cmd$);

do $$
begin
  if (select count(*) from cron.job where jobname = 'web2_tg_contacts_purge') <> 1
     or not exists (select 1 from cron.job where jobname = 'web2_tg_contacts_purge' and schedule = '37 19 * * *' and active
                      and command = $cmd$select private.app_tg_contacts_trash_purge()$cmd$)
     or (select count(*) from pg_proc where oid = to_regprocedure('private.app_tg_contacts_trash_purge()') and not prosecdef
           and proconfig = array['search_path=""'] and coalesce(proacl::text, '') !~ '(^|[{,])=') <> 1
     or has_function_privilege('anon', 'private.app_tg_contacts_trash_purge()', 'execute')
     or has_function_privilege('authenticated', 'private.app_tg_contacts_trash_purge()', 'execute')
     or has_function_privilege('service_role', 'private.app_tg_contacts_trash_purge()', 'execute') then
    raise exception 'TG_CONTACTS_PURGE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227130000', 'tg_contacts_trash_purge', array['TGSEND2 #4636: create private.app_tg_contacts_trash_purge() (security invoker, no API-role execute) deleting app_tg_contacts rows trashed more than 30 days ago (500 a run), and one cron job web2_tg_contacts_purge 37 19 * * * UTC; tables, policies, privileges and other jobs unchanged; stops if rows already past 30 days']);
commit;
