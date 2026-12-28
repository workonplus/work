-- TGSEND2 텔레그램 연락처를 하루 한 번 저절로 주소록에: 예약(pg_cron). 설계 docs/design/tg-send-2.md 3.7절.
-- 앞 단계: 20270107000000_tg_contacts_auto 적용, Edge tg-send 배포(action=contacts-tick 길).
--
-- ★ SQL Editor(폰 경로 C) 전용 ★ 예약 명령 안에 Edge 주소 호출(net.http_post)과 금고 읽기가 있어 승인형 DB workflow가 거절한다
--   (docs/ops-db-workflow.md 거절 목록 cron-command). 20261226010100_tgb_alert_cron과 같은 길.
-- 조각 하나(begin … commit). 새 쿼리 창(+)에 붙여 넣고 첫 줄·마지막 줄 commit;·대상 프로젝트를 확인한 뒤 실행한다.
--
-- ★ 사람이 넣을 비밀값 없음 ★ 이 조각이 DB 안에서 무작위 값(16진 64자)을 만들어 금고 이름 web2_tg_contacts_tick에 넣고, 지문(SHA-256)만 public.app_cron_keys에 적는다
--   (20261106070000_feed_cron_schedule 조각 ②와 같은 방식). 다른 예약의 열쇠를 같이 쓰지 않는 까닭: 한 열쇠로 이 일 하나만 열리게.
--   운영 프로젝트 주소는 이미 있는 금고 이름 web2_feed_project_url을 같이 쓴다. 값은 어디에도 찍지 않는다.
-- 예약: web2_tg_contacts_auto_tick '8,18,28,38,48,58 * * * *' — 10분마다:
--   1) 차례인 작업공간이 있는지 DB 안에서 먼저 본다(private.app_tg_contacts_auto_next). 없으면 아무것도 부르지 않는다 — 하루에 한 번, 새로 연결했을 때 한 번만 있다.
--   2) 있으면 POST {프로젝트 주소}/functions/v1/tg-send?action=contacts-tick, 머리글 X-Tg-Contacts-Tick = 금고 값. 몸통은 빈 객체(사람·작업공간 정보 없음).
-- 안 하는 것: 표·칸·정책·권한·함수 변경, 다른 금고 값·지문·예약 변경, 확장 켜기·끄기, rtw 객체.
-- 짝: docs/20270107001000_tg_contacts_auto_cron.{precheck,snapshot,postcheck,rollback}.sql, .summary.md

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
declare
  v_key text;
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270107001000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20270107000000' and name = 'tg_contacts_auto') <> 1
     or to_regprocedure('private.app_tg_contacts_auto_next()') is null
     or to_regprocedure('cron.schedule(text,text,text)') is null
     or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null
     or to_regprocedure('vault.create_secret(text,text,text,uuid)') is null
     or to_regprocedure('extensions.gen_random_bytes(integer)') is null
     or to_regclass('vault.decrypted_secrets') is null or to_regclass('public.app_cron_keys') is null
     or exists (select 1 from cron.job where jobname = 'web2_tg_contacts_auto_tick')
     or exists (select 1 from vault.decrypted_secrets where name = 'web2_tg_contacts_tick')
     or exists (select 1 from public.app_cron_keys where name = 'web2_tg_contacts_tick')
     or (select count(*) from vault.decrypted_secrets where name = 'web2_feed_project_url' and decrypted_secret ~ '^https://[a-z0-9]{20}\.supabase\.co$') <> 1 then
    raise exception 'TG_CONTACTS_AUTO_CRON_PREREQUISITE_CHANGED: apply 20270107000000 first, or the job or key already exists; stop';
  end if;
  -- 값은 이 블록 밖으로 나가지 않는다(select·notice로 돌려주지 않음).
  v_key := encode(extensions.gen_random_bytes(32), 'hex');
  perform vault.create_secret(v_key, 'web2_tg_contacts_tick', 'Web2 Telegram contacts tick key; fingerprint in public.app_cron_keys');
  insert into public.app_cron_keys (name, secret_sha256) values ('web2_tg_contacts_tick', encode(pg_catalog.sha256(convert_to(v_key, 'UTF8')), 'hex'));
  v_key := null;
end
$$;

select cron.schedule('web2_tg_contacts_auto_tick', '8,18,28,38,48,58 * * * *', $cmd$
do $tick$
declare
  v_key text;
  v_base text;
begin
  -- 차례인 작업공간이 없으면 Edge를 부르지 않는다.
  if private.app_tg_contacts_auto_next() is null then
    return;
  end if;
  select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'web2_tg_contacts_tick' limit 1;
  select s.decrypted_secret into v_base from vault.decrypted_secrets s where s.name = 'web2_feed_project_url' limit 1;
  if v_key is null or length(v_key) < 32 or v_base is null or v_base !~ '^https://[a-z0-9]{20}\.supabase\.co$' then
    return;
  end if;
  perform net.http_post(
    url := v_base || '/functions/v1/tg-send?action=contacts-tick',
    body := '{}'::jsonb,
    params := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Tg-Contacts-Tick', v_key),
    timeout_milliseconds := 150000);
end
$tick$;
$cmd$);

do $$
begin
  if (select count(*) from cron.job where jobname = 'web2_tg_contacts_auto_tick' and schedule = '8,18,28,38,48,58 * * * *' and active) <> 1
     or (select count(*) from vault.decrypted_secrets s join public.app_cron_keys k on k.name = s.name
                     where s.name = 'web2_tg_contacts_tick' and length(s.decrypted_secret) = 64
                       and k.secret_sha256 = encode(pg_catalog.sha256(convert_to(s.decrypted_secret, 'UTF8')), 'hex')) <> 1
     or not (not exists (select 1 from cron.job j, vault.decrypted_secrets s
                 where j.jobname = 'web2_tg_contacts_auto_tick' and s.name in ('web2_tg_contacts_tick', 'web2_feed_project_url') and position(s.decrypted_secret in j.command) > 0)) then
    raise exception 'TG_CONTACTS_AUTO_CRON_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270107001000', 'tg_contacts_auto_cron', array['TGSEND2 (SQL Editor only): make a random key inside the database (vault name web2_tg_contacts_tick, only its SHA-256 in app_cron_keys) and schedule cron job web2_tg_contacts_auto_tick every 10 minutes: if private.app_tg_contacts_auto_next() is null do nothing, else net.http_post to the tg-send Edge function contacts-tick path with that key in the X-Tg-Contacts-Tick header (value never in the job text); no table, policy, grant or function change']);
commit;
